// Kıta haritası karo akışı (Blender 15360 px render → 3 seviye):
//   overview (masaüstü 4096 / mobil 2048) → mid 4×3 karo (7680 px) → hi 8×6 karo (15360 px)
// • Yalnız ekranda (ve küçük bir kenar payında) görünen karolar yüklenir; uzun süre kullanılmayan
//   karolar LRU ile GPU'dan atılır. Bütçe iki mevsimin (geçiş anında) TOPLAMI için geçerlidir.
// • Phaser'ın ortak Loader kuyruğu yerine kendi küçük kuyruğu: her karonun durumu (queued/loading/ready)
//   izlenir; artık gerekmeyen istek iptal edilir (bekleyen de, inen de), çözülmüş karo asla silinmez → yarış yok.
// • Karo fetch → createImageBitmap ile ana iş parçacığı dışında çözülür: dokuya geçişi ~3 ms (<img>'den 40-80 ms).
//   Çözülmüş kopya (~13 MB) yüklenince kapatılır; ekran kartı bağlantısı yenilenirse karo yeniden indirilir.
// • Karolar CONT_TILE_PAD px taşma payıyla gelir: çekirdek dikdörtgen birebir yerleşir, taşma komşunun
//   altında kalır → WebGL bilinear örneklemede karo dikişi görünmez.

import { store, IS_MOBILE, mapKey } from './store.js';

const MARGIN = 0.18;           // görünüm çevresinde önden yüklenen pay (görünüm boyutunun oranı)
const SWITCH = 1.15;           // alt seviye bu oranın üstünde büyütülüyorsa bir üst seviyeye geç
const EVICT_GRACE_MS = 2500;   // görünümden yeni çıkan karo hemen atılmaz (hızlı pan geri dönüşü)
const ABORT_MS = 700;           // bu kadar süredir istenmeyen inen karonun indirmesi kesilir
const RETRY_MS = 5000;          // indirilemeyen karo bundan sonra yeniden denenir
const DONUS_MS = 400;           // komutan gözünden dönüşte ekran kartı arayüzü yeniden çizer: o sırada doku yüklemek ~130 ms bekletiyordu
const FADE_MS = 260;           // yeni gelen keskin karo bulanık olanın üstünde yumuşakça belirir (pop yok)
const easeFade = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

export class ContinentTileStreamer {
  constructor(scene) {
    this.scene = scene;
    // Akış tek bir haritaya bağlıdır; harita değişince sahne bu nesneyi yok edip yenisini kurar
    this.mapId = store.mapId;
    this.meta = store.continent3d;
    this._ovLPrefix = mapKey('cont3d_ovL_', this.mapId);
    this.entries = new Map();   // texKey -> { state, url, img, lastUsed, prio }
    this.sprites = new Map();   // `${layer}|${texKey}` -> Phaser.Image
    this.maxConcurrent = IS_MOBILE ? 3 : 5;
    this.budget = IS_MOBILE ? 14 : 40;          // aynı anda GPU'da tutulan en fazla karo dokusu
    // Tam çözünürlüklü (hi) karo ayrı sınır: 1920×1652 RGBA ≈ 12.7 MB VRAM. Ekranda gereken karo asla atılmaz;
    // sınır yalnız görünümden çıkmış olanları LRU ile erken bırakır (mobil WebView VRAM'i şişmesin).
    this.hiBudget = IS_MOBILE ? 8 : 28;
    this.useBigOverview = !IS_MOBILE;
    this.active = 0;
    this.needed = new Set();
    this.readyTick = 0;
    // Ekran kartı belleği tavanı (bayt): bütçe sayıları tutsa da aşılırsa en eski görünmeyen karo gider
    this.maxBytes = (IS_MOBILE ? 110 : 460) * 1048576;
    this._son = new Float64Array(12);   // son yerleşimin girdileri: değişmediyse yerleşim yeniden hesaplanmaz
    this._sonAd = ['', '', ''];
    this._buyuk = new Map();     // mevsim -> büyük genel bakış anahtarı
    this._kucuk = new Map();     // mevsim -> küçük genel bakış anahtarı
    // GPU yükleme kuyruğu: çözülmüş görüntüler kare başına en fazla N adet dokuya çevrilir
    // (tek karede birkaç 1924×1656 doku yüklemek 10–30 ms takılma yapıyordu)
    this._yukle = [];
    this._uploadFrame = -1;
    this._sonCagri = this._bekle = 0;
    this._shownAt = new Map();   // sprite anahtarı -> görünür olduğu an (belirme geçişi)
    this._fading = new Set();
    this._fadeTick = 0;
    this._onRestore = () => this._geriYukle();
    scene.renderer?.on?.('restorewebgl', this._onRestore);
  }

  /** Belirme geçişindeki karoların alfasını ilerlet; biten olursa yerleşimi yeniden hesaplat */
  _stepFades(alphaOf) {
    if (!this._fading.size) return;
    const now = performance.now();
    for (const sk of [...this._fading]) {
      const spr = this.sprites.get(sk);
      const t0 = this._shownAt.get(sk);
      if (!spr || !spr.visible || t0 === undefined) { this._fading.delete(sk); continue; }
      const k = easeFade((now - t0) / FADE_MS);
      spr.setAlpha((alphaOf[sk[0]] ?? 1) * k);
      if (k >= 1) { this._fading.delete(sk); this._fadeTick++; }
    }
  }

  _isFading(sk) {
    return this._fading.has(sk) || !this._shownAt.has(sk);
  }

  /** Çözülmüş karolardan en çok birini ekran kartına yükle. Karede bir kez çalışır; sahne döngüsü ve update() çağırır. */
  drain() {
    const now = performance.now(), fp = this.scene._fpAsleep;
    if (!fp) {
      if (now - this._sonCagri > 1000) this._bekle = now + DONUS_MS;
      this._sonCagri = now;
    }
    if (!this._yukle.length || (!fp && now < this._bekle)) return;
    const frame = this.scene.game?.loop?.frame ?? 0;
    if (frame === this._uploadFrame && !fp) return;   // komutan gözünde oyun karesi ilerlemez
    this._uploadFrame = frame;
    for (let bitti = false; !bitti && this._yukle.length;) {
      const { key, e, img } = this._yukle.shift();
      if (!e.cancelled && this.entries.get(key) === e) {
        const T = this.scene.textures;
        if (!T.exists(key)) {
          T.addImage(key, img);
          const g = T.get(key).source[0].glTexture;
          if (g) g.pixels = null;             // kapanan kopyadan yeniden yükleme denenmesin (bkz. _geriYukle)
        }
        e.bytes = img.width * img.height * 4;
        e.state = 'ready';
        this.readyTick++;
        bitti = true;
      }
      if (this.scene.renderer?.gl) img.close();
    }
  }

  /** Ekran kartı bağlantısı yenilendi: eldeki karoların görüntüsünü yeniden indirip aynı dokulara yaz */
  _geriYukle() {
    for (const [key, e] of this.entries) {
      if (e.state !== 'ready') continue;
      this._cek(e.url).then((bmp) => {
        const g = !this._destroyed && this.entries.get(key) === e && this.scene.textures.exists(key) && this.scene.textures.get(key).source[0].glTexture;
        if (g) { g.update(bmp, bmp.width, bmp.height, g.flipY, g.wrapS, g.wrapT, g.minFilter, g.magFilter, g.format); g.pixels = null; }
        bmp.close();
      }).catch(() => {});
    }
  }

  async _cek(url, signal) {
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return createImageBitmap(await r.blob());
  }

  /** 'spring' → gündüz, 'spring_n' → aynı mevsimin ay ışıklı gece render'ı (meta.nights) */
  seasonMeta(season) {
    if (!season) return null;
    const c3d = this.meta;
    if (season.endsWith('_n')) return c3d?.nights?.[season.slice(0, -2)] || null;
    return c3d?.seasons?.[season] || null;
  }

  /** Overview doku anahtarı: masaüstünde büyük (4096) hazırsa onu, değilse önceden yüklü küçük olanı verir. */
  overviewKey(season) {
    const sm = this.seasonMeta(season);
    if (!sm) return null;
    let small = this._kucuk.get(season);
    if (!small) this._kucuk.set(season, (small = mapKey(`cont3d_ov_${season}`, this.mapId)));
    if (this.useBigOverview && sm.overviewSmall && sm.overview) {
      const big = this._buyukKey(season);
      const e = this.entries.get(big);
      if (e?.state === 'ready' && this.scene.textures.exists(big)) {
        e.lastUsed = performance.now();
        return big;
      }
      if (!e || e.state === 'failed') this._enqueue(big, sm.overview, -1);  // en yüksek öncelik
    }
    return this.scene.textures.exists(small) ? small : null;
  }

  _buyukKey(season) {
    let k = this._buyuk.get(season);
    if (!k) this._buyuk.set(season, (k = `${this._ovLPrefix}${season}`));
    return k;
  }

  _levels(season) {
    const sm = this.seasonMeta(season);
    if (!sm?.tiles?.length) return null;
    const hi = { name: 'h', fullW: sm.fullW, fullH: sm.fullH, tiles: sm.tiles };
    const mid = sm.mid?.tiles?.length ? { name: 'm', fullW: sm.mid.fullW, fullH: sm.mid.fullH, tiles: sm.mid.tiles } : null;
    return { hi, mid };
  }

  _rect(level, t) {
    const S = this.scene;
    const kx = S.tacticalW / level.fullW;
    const ky = S.tacticalH / level.fullH;
    const pl = t.pl ?? 0, pt = t.pt ?? 0, pr = t.pr ?? 0, pb = t.pb ?? 0;
    const legacy = t.pl === undefined ? 1.5 : 0;   // eski (taşmasız) karolar: eski +1.5 px örtüşme
    return {
      // çekirdek (görünürlük testi)
      x0: t.x * kx, y0: t.y * ky, x1: (t.x + t.w) * kx, y1: (t.y + t.h) * ky,
      // taşma dahil çizim dikdörtgeni
      dx: (t.x - pl) * kx, dy: (t.y - pt) * ky,
      dw: (t.w + pl + pr) * kx + legacy, dh: (t.h + pt + pb) * ky + legacy,
    };
  }

  /** hi karo → örtüştüğü mid karolar (mevsim meta'sı başına bir kez hesaplanır) */
  _midParents(lv) {
    this._parentCache = this._parentCache || new WeakMap();
    let m = this._parentCache.get(lv.hi.tiles);
    if (m) return m;
    m = new Map();
    const f = lv.mid.fullW / lv.hi.fullW;
    const g = lv.mid.fullH / lv.hi.fullH;
    for (const t of lv.hi.tiles) {
      const x0 = t.x * f, y0 = t.y * g, x1 = (t.x + t.w) * f, y1 = (t.y + t.h) * g;
      m.set(t, lv.mid.tiles.filter((mt) => mt.x < x1 - 0.5 && mt.x + mt.w > x0 + 0.5 && mt.y < y1 - 0.5 && mt.y + mt.h > y0 + 0.5));
    }
    this._parentCache.set(lv.hi.tiles, m);
    return m;
  }

  _texKey(season, level, t) {
    return mapKey(`ct_${season}_${level.name}_${t.r}_${t.c}`, this.mapId);
  }

  _enqueue(key, url, prio) {
    let e = this.entries.get(key);
    if (!e) {
      e = { state: 'queued', url, abort: null, bytes: 0, retryAt: 0, lastUsed: performance.now(), prio };
      this.entries.set(key, e);
    } else if (e.state === 'queued') {
      e.prio = Math.min(e.prio, prio);
    } else if (e.state === 'failed' && performance.now() > e.retryAt) e.state = 'queued';
    e.lastUsed = performance.now();
    return e;
  }

  _pump() {
    if (this.active >= this.maxConcurrent) return;
    let waiting = null;
    for (const [k, e] of this.entries) if (e.state === 'queued') (waiting ||= []).push([k, e]);
    if (!waiting) return;
    waiting.sort((a, b) => a[1].prio - b[1].prio);
    for (const [key, e] of waiting) {
      if (this.active >= this.maxConcurrent) break;
      // Kuyrukta beklerken gereksizleşen karo hiç başlatılmaz (overview anahtarları her zaman geçerli)
      if (!key.startsWith(this._ovLPrefix) && !this.needed.has(key)) {
        this.entries.delete(key);
        continue;
      }
      this._start(key, e);
    }
  }

  _start(key, e) {
    e.state = 'loading';
    this.active++;
    e.abort = new AbortController();
    this._cek(e.url, e.abort.signal).then((img) => this._geldi(key, e, img), () => this._geldi(key, e, null));
  }

  _geldi(key, e, img) {
    this.active = Math.max(0, this.active - 1);
    e.abort = null;
    if (e.cancelled || this.entries.get(key) !== e) img?.close();
    else if (img && this.scene.sys?.isActive() !== false) {
      // 'uploading': çözüldü, GPU'ya yüklenmeyi bekliyor (silinemez; yarış yok)
      e.state = 'uploading';
      this._yukle.push({ key, e, img });
    } else {
      img?.close();
      e.state = 'failed';
      e.retryAt = performance.now() + RETRY_MS;
    }
    if (!this._destroyed) this._pump();
  }

  /** Bütün hatlar doluyken inen ama artık istenmeyen karonun indirmesini kes: sıra gerekli olana geçsin */
  _iptal(now) {
    if (this.active < this.maxConcurrent) return;
    for (const [k, e] of this.entries) {
      if (e.state !== 'loading' || this.needed.has(k) || k.startsWith(this._ovLPrefix) || now - e.lastUsed < ABORT_MS) continue;
      e.cancelled = true;
      this.entries.delete(k);
      e.abort?.abort();
    }
  }

  _drop(key) {
    const e = this.entries.get(key);
    if (!e || e.state === 'loading' || e.state === 'uploading') return false;   // yüklenmekte olan karo silinmez (yarış yok)
    for (const [sk, spr] of this.sprites) {
      if (sk.endsWith(`|${key}`)) { spr.destroy(); this.sprites.delete(sk); this._shownAt.delete(sk); this._fading.delete(sk); }
    }
    if (e.state === 'ready' && this.scene.textures.exists(key)) this.scene.textures.remove(key);
    this.entries.delete(key);
    return true;
  }

  _evict(keepOverviews) {
    const now = performance.now();
    this._iptal(now);
    let resident = 0, bytes = 0;
    for (const [k, e] of this.entries) if (!k.startsWith(this._ovLPrefix) && (e.state === 'ready' || e.state === 'loading' || e.state === 'uploading')) resident++;
    // Büyük overview: yalnız etkin/geçiş mevsimleri tutulur
    for (const [k, e] of [...this.entries]) {
      if (k.startsWith(this._ovLPrefix) && !keepOverviews.has(k) && e.state !== 'loading' && e.state !== 'uploading') {
        // overviewImg hâlâ bu dokuyu gösteriyorsa önce küçük olana döndürülmüş olmalı
        const S = this.scene;
        if (S.overviewImg?.texture?.key === k || S.overviewBlendImg?.texture?.key === k) continue;
        this._drop(k);
      }
    }
    this._evictHi(now);
    for (const e of this.entries.values()) bytes += e.bytes;
    if (resident <= this.budget && bytes <= this.maxBytes) return;
    const cands = [];
    for (const [k, e] of this.entries) {
      if (k.startsWith(this._ovLPrefix) || this.needed.has(k)) continue;
      if (e.state !== 'ready') continue;
      cands.push([k, e]);
    }
    cands.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [k, e] of cands) {
      if (resident <= this.budget && bytes <= this.maxBytes) break;
      if (now - e.lastUsed < EVICT_GRACE_MS && resident <= this.budget * 1.25 && bytes <= this.maxBytes * 1.15) break;
      if (this._drop(k)) { resident--; bytes -= e.bytes; }
    }
  }

  _evictHi(now) {
    let hi = 0;
    const cands = [];
    for (const [k, e] of this.entries) {
      if (!k.includes('_h_') || k.startsWith(this._ovLPrefix)) continue;
      if (e.state === 'ready' || e.state === 'loading' || e.state === 'uploading') hi++;
      if (e.state === 'ready' && !this.needed.has(k)) cands.push([k, e]);
    }
    if (hi <= this.hiBudget) return;
    cands.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [k, e] of cands) {
      if (hi <= this.hiBudget) break;
      if (now - e.lastUsed < EVICT_GRACE_MS && hi <= this.hiBudget * 1.25) break;
      if (this._drop(k)) hi--;
    }
  }

  /** İmza alanı: değiştiyse yazar, 0 döner */
  _koy(i, v) {
    if (this._son[i] === v) return 1;
    this._son[i] = v;
    return 0;
  }

  /**
   * @param base     etkin mevsim (alfa 1)
   * @param blend    geçiş mevsimi (alfa a) veya null
   * @param a        geçiş alfası
   * @param night    gece katmanı anahtarı ('<mevsim>_n') veya null
   * @param nightA   gece katmanı alfası (0 gündüz … 1 tam gece; şafak/alacakaranlıkta yumuşak geçiş)
   */
  update(base, blend, a, night = null, nightA = 0) {
    const S = this.scene;
    const cam = S.cameras?.main;
    if (!cam || !S.tacticalW) return;
    this.drain();
    const view = cam.worldView;
    const dpr = (S.game?.canvas?.width && S.scale?.width) ? S.game.canvas.width / S.scale.width : 1;
    const ze = cam.zoom * dpr;
    const nightOn = !!(night && nightA > 0.002 && this.seasonMeta(night));
    // Tam gecede gündüz karoları tamamen örtülür: istenmez, bütçe gece karolarına kalır
    const dayOn = !(nightOn && nightA >= 0.995 && this._nightReady);
    const alphaOf = this._alfa || (this._alfa = { b: 1, x: 0, n: 0 });
    alphaOf.x = a; alphaOf.n = nightA;
    const xOn = dayOn && blend && blend !== base;

    // Yerleşimi belirleyen her şey; biri bile değişmediyse yalnız alfalar güncellenir
    const son = this._son, ad = this._sonAd;
    const same = this._koy(0, S.tacticalW) & this._koy(1, S.tacticalH) & this._koy(2, Math.round(view.x / 64)) & this._koy(3, Math.round(view.y / 64))
      & this._koy(4, Math.round(view.width / 64)) & this._koy(5, Math.round(view.height / 64)) & this._koy(6, Math.round(ze * 1000))
      & this._koy(7, this.readyTick) & this._koy(8, this._fadeTick) & this._koy(9, dayOn ? 1 : 0) & this._koy(10, xOn ? 1 : 0) & this._koy(11, nightOn ? 1 : 0);
    const adAyni = ad[0] === base && ad[1] === blend && ad[2] === night;
    ad[0] = base; ad[1] = blend; ad[2] = night;
    if (same && adAyni && son[0]) {
      if (this._fading.size) this._stepFades(alphaOf);
      // Yalnız alfa değişti: mevcut geçiş / gece karolarının saydamlığını güncelle
      for (const [sk, spr] of this.sprites) {
        if (!spr.visible || this._fading.has(sk)) continue;
        const id = sk[0];
        if (id !== 'b') spr.setAlpha(alphaOf[id] ?? 1);
      }
      // Kamera dururken de bekleme süresi dolan fazla karoları zamanlı olarak at (bütçe aşılı kalmasın)
      const now = performance.now();
      if (now - (this._lastEvict || 0) > 600) {
        this._lastEvict = now;
        this._evict(this._keepOv || (this._keepOv = new Set()));
      }
      this._pump();
      return;
    }
    const layers = [];
    if (dayOn) {
      layers.push({ id: 'b', season: base, alpha: 1, depth: 3 });
      if (xOn) layers.push({ id: 'x', season: blend, alpha: a, depth: 3.5 });
    }
    if (nightOn) layers.push({ id: 'n', season: night, alpha: nightA, depth: 3.7 });
    // Uzaklaşırken yeni (daha kaba) karo keskin olanın yerine geçer: belirme geçişi yapılmaz (bulanık yanıp sönme olmaz)
    const zoomingOut = this._lastZe !== undefined && ze < this._lastZe * 0.995;
    this._lastZe = ze;

    const mx = view.width * MARGIN, my = view.height * MARGIN;
    const vx0 = view.x - mx, vy0 = view.y - my, vx1 = view.right + mx, vy1 = view.bottom + my;
    const cx = view.centerX, cy = view.centerY;
    const show = new Set();
    this.needed = new Set();
    const keepOv = new Set();

    let nightTiles = 0, nightReadyTiles = 0;
    layers.forEach((L, li) => {
      if (this.useBigOverview) keepOv.add(`${this._ovLPrefix}${L.season}`);
      const lv = this._levels(L.season);
      if (!lv) return;
      const sm = this.seasonMeta(L.season);
      const ovDensity = (this.useBigOverview && sm.overviewSmall ? 4096 : 2048) / S.tacticalW;
      if (ze <= ovDensity * SWITCH) return;   // overview yeterli
      const midDensity = lv.mid ? lv.mid.fullW / S.tacticalW : 0;
      const useHi = !lv.mid || ze > midDensity * SWITCH;

      const visible = (level) => level.tiles.filter((t) => {
        if (t.empty || !t.file) return false;
        const r = this._rect(level, t);
        return r.x1 >= vx0 && r.x0 <= vx1 && r.y1 >= vy0 && r.y0 <= vy1;
      });
      const want = (level, t) => {
        const key = this._texKey(L.season, level, t);
        const r = this._rect(level, t);
        const d = Math.hypot((r.x0 + r.x1) / 2 - cx, (r.y0 + r.y1) / 2 - cy);
        this.needed.add(key);
        // Öncelik: gece geçişinde baskın katman önce yüklensin
        const pr = L.id === 'n' ? (nightA > 0.5 ? 0 : 2) : (L.id === 'b' ? (nightA > 0.5 ? 1 : 0) : 3);
        const e = this._enqueue(key, t.file, pr * 1e7 + d);
        if (L.id === 'n') { nightTiles++; if (e.state === 'ready') nightReadyTiles++; }
        return { key, e, r };
      };
      const display = (key, r) => show.add(JSON.stringify([L.id, key, r.dx, r.dy, r.dw, r.dh]));

      if (!useHi) {
        for (const t of visible(lv.mid)) {
          const w = want(lv.mid, t);
          if (w.e.state === 'ready') display(w.key, w.r);
        }
        return;
      }
      const his = visible(lv.hi);
      if (!lv.mid) {
        for (const t of his) {
          const w = want(lv.hi, t);
          if (w.e.state === 'ready') display(w.key, w.r);
        }
        return;
      }
      // hi seviyesi: mid ebeveyn(ler) piksel örtüşmesiyle bulunur (mid = hi görüntüsünün 2× küçültülmüşü).
      // 8 kişilikte (hi 8×6, mid 4×3) her mid tam 2×2 hi kapsar; küçük haritalarda (ör. m6 hi 7×5, mid 5×5)
      // bir hi karo iki mid karoya taşabilir → her iki ebeveynin grubuna da girer.
      // Bir ebeveynin çocuklarının hepsi hazırsa hi gösterilir, değilse yedek olarak mid gösterilir.
      const parentsOf = this._midParents(lv);
      const byParent = new Map();
      for (const t of his) {
        const w = want(lv.hi, t);
        for (const mt of parentsOf.get(t) || []) {
          if (!byParent.has(mt)) byParent.set(mt, []);
          byParent.get(mt).push(w);
        }
      }
      for (const [mt, kids] of byParent) {
        const mk = !mt.empty && mt.file ? this._texKey(L.season, lv.mid, mt) : null;
        const me = mk ? this.entries.get(mk) : null;
        if (kids.every((k) => k.e.state === 'ready')) {
          for (const k of kids) display(k.key, k.r);
          // Keskin karolar belirirken altındaki orta seviye karo da kalsın (arada bulanık overview görünmesin)
          if (kids.some((k) => this._isFading(`${L.id}|${k.key}`)) && me?.state === 'ready') {
            this.needed.add(mk);
            me.lastUsed = performance.now();
            display(mk, this._rect(lv.mid, mt));
          }
          continue;
        }
        if (me?.state === 'ready') {
          this.needed.add(mk);
          me.lastUsed = performance.now();
          display(mk, this._rect(lv.mid, mt));
        } else {
          for (const k of kids) if (k.e.state === 'ready') display(k.key, k.r);
        }
      }
    });

    // Sprite eşitle: gösterilecekleri oluştur/göster, diğerlerini gizle
    const shownKeys = new Set();
    const layerById = Object.fromEntries(layers.map((L) => [L.id, L]));
    for (const s of show) {
      const [lid, key, dx, dy, dw, dh] = JSON.parse(s);
      const L = layerById[lid];
      const sk = `${lid}|${key}`;
      shownKeys.add(sk);
      let spr = this.sprites.get(sk);
      if (!spr || !spr.active) {
        // Aynı doku başka katman kimliğiyle zaten ekrandaysa (mevsim sınırında taban 'b' ↔ geçiş 'x' yer değiştirir)
        // sprite'ı yeni kimliğe taşı: yeniden oluşturup 0'dan belirtmek tüm karoları bir an saydamlaştırıp
        // alttaki bulanık overview'u gösteriyordu (sınırda yanıp sönme).
        for (const olid of ['b', 'x', 'n']) {
          if (olid === lid) continue;
          const osk = `${olid}|${key}`;
          const ospr = this.sprites.get(osk);
          if (!ospr || !ospr.active || shownKeys.has(osk)) continue;
          this.sprites.delete(osk);
          this.sprites.set(sk, ospr);
          if (this._shownAt.has(osk)) { this._shownAt.set(sk, this._shownAt.get(osk)); this._shownAt.delete(osk); }
          if (this._fading.delete(osk)) this._fading.add(sk);
          spr = ospr;
          break;
        }
      }
      if (!spr || !spr.active) {
        if (!S.textures.exists(key)) continue;
        spr = S.add.image(dx, dy, key).setOrigin(0, 0);
        this.sprites.set(sk, spr);
      }
      const isHi = key.includes('_h_');
      const wasVisible = spr.visible && this._shownAt.has(sk);
      if (!wasVisible) {
        this._shownAt.set(sk, zoomingOut ? -1e9 : performance.now());
        if (!zoomingOut) this._fading.add(sk);
      }
      const fk = this._fading.has(sk) ? easeFade((performance.now() - this._shownAt.get(sk)) / FADE_MS) : 1;
      spr.setPosition(dx, dy).setDisplaySize(dw, dh)
        .setDepth(L.depth + (isHi ? 0.1 : 0))
        .setAlpha(L.alpha * fk).setVisible(true);
      const e = this.entries.get(key);
      if (e) e.lastUsed = performance.now();
    }
    for (const [sk, spr] of this.sprites) {
      if (!shownKeys.has(sk) && spr.visible) { spr.setVisible(false); this._shownAt.delete(sk); this._fading.delete(sk); }
    }
    // Gece katmanı görünümü tamamen kaplıyorsa (tüm karolar hazır) gündüz katmanı bırakılabilir
    this._nightReady = nightOn && nightTiles > 0 && nightReadyTiles === nightTiles;
    this._keepOv = keepOv;
    this._lastEvict = performance.now();
    this._evict(keepOv);
    this._pump();
  }

  destroy() {
    this._destroyed = true;
    this.scene.renderer?.off?.('restorewebgl', this._onRestore);
    for (const q of this._yukle) q.img.close();
    this._yukle.length = 0;
    for (const spr of this.sprites.values()) spr.destroy();
    this.sprites.clear();
    for (const [k, e] of this.entries) {
      if (e.state === 'loading' || e.state === 'uploading') { e.cancelled = true; e.abort?.abort(); }
      else if (e.state === 'ready' && this.scene.textures.exists(k)) this.scene.textures.remove(k);
    }
    this.entries.clear();
    this.needed.clear();
  }
}
