// Kıta haritası karo akışı (Blender 15360 px render → 3 seviye):
//   overview (masaüstü 4096 / mobil 2048) → mid 4×3 karo (7680 px) → hi 8×6 karo (15360 px)
// • Yalnız ekranda (ve küçük bir kenar payında) görünen karolar yüklenir; uzun süre kullanılmayan
//   karolar LRU ile GPU'dan atılır. Bütçe iki mevsimin (geçiş anında) TOPLAMI için geçerlidir.
// • Phaser'ın ortak Loader kuyruğu yerine kendi küçük kuyruğu: her karonun durumu (queued/loading/ready)
//   izlenir; artık gerekmeyen bekleyen istek iptal edilir, yüklenmekte olan karo asla silinmez → yarış yok.
// • Karolar CONT_TILE_PAD px taşma payıyla gelir: çekirdek dikdörtgen birebir yerleşir, taşma komşunun
//   altında kalır → WebGL bilinear örneklemede karo dikişi görünmez.

import { store, IS_MOBILE } from './store.js';

const MARGIN = 0.18;           // görünüm çevresinde önden yüklenen pay (görünüm boyutunun oranı)
const SWITCH = 1.15;           // alt seviye bu oranın üstünde büyütülüyorsa bir üst seviyeye geç
const EVICT_GRACE_MS = 2500;   // görünümden yeni çıkan karo hemen atılmaz (hızlı pan geri dönüşü)
const FADE_MS = 260;           // yeni gelen keskin karo bulanık olanın üstünde yumuşakça belirir (pop yok)
const easeFade = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

export class ContinentTileStreamer {
  constructor(scene) {
    this.scene = scene;
    this.entries = new Map();   // texKey -> { state, url, img, lastUsed, prio }
    this.sprites = new Map();   // `${layer}|${texKey}` -> Phaser.Image
    this.maxConcurrent = IS_MOBILE ? 3 : 5;
    this.budget = IS_MOBILE ? 14 : 40;          // aynı anda GPU'da tutulan en fazla karo dokusu
    this.useBigOverview = !IS_MOBILE;
    this.active = 0;
    this.needed = new Set();
    this.readyTick = 0;
    this._sig = '';
    this._layers = [];
    // GPU yükleme kuyruğu: çözülmüş görüntüler kare başına en fazla N adet dokuya çevrilir
    // (tek karede birkaç 1924×1656 doku yüklemek 10–30 ms takılma yapıyordu)
    this._uploadQ = [];
    this._uploadFrame = -1;
    this.uploadsPerFrame = 1;
    this._shownAt = new Map();   // sprite anahtarı -> görünür olduğu an (belirme geçişi)
    this._fading = new Set();
    this._fadeTick = 0;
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

  /** Kuyruktaki çözülmüş karoları, bu karenin bütçesi kadar GPU'ya yükle */
  _drainUploads() {
    if (!this._uploadQ.length) return;
    const frame = this.scene.game?.loop?.frame ?? 0;
    if (frame === this._uploadFrame) return;
    this._uploadFrame = frame;
    let n = 0;
    while (this._uploadQ.length && n < this.uploadsPerFrame) {
      const { key, e, img } = this._uploadQ.shift();
      if (e.cancelled || this.entries.get(key) !== e) continue;
      if (!this.scene.textures.exists(key)) this.scene.textures.addImage(key, img);
      e.state = 'ready';
      this.readyTick++;
      n++;
    }
  }

  /** 'spring' → gündüz, 'spring_n' → aynı mevsimin ay ışıklı gece render'ı (meta.nights) */
  seasonMeta(season) {
    if (!season) return null;
    const c3d = store.continent3d;
    if (season.endsWith('_n')) return c3d?.nights?.[season.slice(0, -2)] || null;
    return c3d?.seasons?.[season] || null;
  }

  /** Overview doku anahtarı: masaüstünde büyük (4096) hazırsa onu, değilse önceden yüklü küçük olanı verir. */
  overviewKey(season) {
    const sm = this.seasonMeta(season);
    if (!sm) return null;
    const small = `cont3d_ov_${season}`;
    if (this.useBigOverview && sm.overviewSmall && sm.overview) {
      const big = `cont3d_ovL_${season}`;
      const e = this.entries.get(big);
      if (e?.state === 'ready' && this.scene.textures.exists(big)) {
        e.lastUsed = performance.now();
        return big;
      }
      if (!e) this._enqueue(big, sm.overview, -1);  // en yüksek öncelik
    }
    return this.scene.textures.exists(small) ? small : null;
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

  _texKey(season, level, t) {
    return `ct_${season}_${level.name}_${t.r}_${t.c}`;
  }

  _enqueue(key, url, prio) {
    let e = this.entries.get(key);
    if (!e) {
      e = { state: 'queued', url, img: null, lastUsed: performance.now(), prio };
      this.entries.set(key, e);
    } else if (e.state === 'queued') {
      e.prio = Math.min(e.prio, prio);
    }
    e.lastUsed = performance.now();
    return e;
  }

  _pump() {
    if (this.active >= this.maxConcurrent) return;
    const waiting = [];
    for (const [k, e] of this.entries) if (e.state === 'queued') waiting.push([k, e]);
    if (!waiting.length) return;
    waiting.sort((a, b) => a[1].prio - b[1].prio);
    for (const [key, e] of waiting) {
      if (this.active >= this.maxConcurrent) break;
      // Kuyrukta beklerken gereksizleşen karo hiç başlatılmaz (overview anahtarları her zaman geçerli)
      if (!key.startsWith('cont3d_ovL_') && !this.needed.has(key)) {
        this.entries.delete(key);
        continue;
      }
      this._start(key, e);
    }
  }

  _start(key, e) {
    e.state = 'loading';
    this.active++;
    const img = new Image();
    img.decoding = 'async';
    e.img = img;
    let settled = false;
    const done = (ok) => {
      if (settled) return;   // decode() ve onerror ikisi birden tetiklenebilir
      settled = true;
      this.active = Math.max(0, this.active - 1);
      e.img = null;
      if (e.cancelled || this.entries.get(key) !== e) { this._pump(); return; }
      if (ok && this.scene.sys?.isActive() !== false) {
        // 'uploading': çözüldü, GPU'ya yüklenmeyi bekliyor (silinemez; yarış yok)
        e.state = 'uploading';
        this._uploadQ.push({ key, e, img });
      } else {
        e.state = 'failed';
      }
      this._pump();
    };
    img.onerror = () => done(false);
    img.src = e.url;
    // WebP çözümü ana iş parçacığı dışında: decode() bitince yükleme kuyruğuna girer
    if (typeof img.decode === 'function') img.decode().then(() => done(true), () => done(false));
    else img.onload = () => done(true);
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
    let resident = 0;
    for (const [k, e] of this.entries) if (!k.startsWith('cont3d_ovL_') && (e.state === 'ready' || e.state === 'loading' || e.state === 'uploading')) resident++;
    // Büyük overview: yalnız etkin/geçiş mevsimleri tutulur
    for (const [k, e] of [...this.entries]) {
      if (k.startsWith('cont3d_ovL_') && !keepOverviews.has(k) && e.state !== 'loading' && e.state !== 'uploading') {
        // overviewImg hâlâ bu dokuyu gösteriyorsa önce küçük olana döndürülmüş olmalı
        const S = this.scene;
        if (S.overviewImg?.texture?.key === k || S.overviewBlendImg?.texture?.key === k) continue;
        this._drop(k);
      }
    }
    if (resident <= this.budget) return;
    const cands = [];
    for (const [k, e] of this.entries) {
      if (k.startsWith('cont3d_ovL_') || this.needed.has(k)) continue;
      if (e.state !== 'ready') continue;
      cands.push([k, e]);
    }
    cands.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [k, e] of cands) {
      if (resident <= this.budget) break;
      if (now - e.lastUsed < EVICT_GRACE_MS && resident <= this.budget * 1.25) break;
      if (this._drop(k)) resident--;
    }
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
    this._drainUploads();
    const view = cam.worldView;
    const dpr = (S.game?.canvas?.width && S.scale?.width) ? S.game.canvas.width / S.scale.width : 1;
    const ze = cam.zoom * dpr;
    const nightOn = !!(night && nightA > 0.002 && this.seasonMeta(night));
    // Tam gecede gündüz karoları tamamen örtülür: istenmez, bütçe gece karolarına kalır
    const dayOn = !(nightOn && nightA >= 0.995 && this._nightReady);
    const layers = [];
    if (dayOn) {
      layers.push({ id: 'b', season: base, alpha: 1, depth: 3 });
      if (blend && blend !== base) layers.push({ id: 'x', season: blend, alpha: a, depth: 3.5 });
    }
    if (nightOn) layers.push({ id: 'n', season: night, alpha: nightA, depth: 3.7 });
    const alphaOf = { b: 1, x: a, n: nightA };

    const sig = `${S.tacticalW}x${S.tacticalH}|${layers.map((L) => L.id + L.season).join(',')}|${Math.round(view.x / 64)}|${Math.round(view.y / 64)}|${Math.round(view.width / 64)}|${Math.round(view.height / 64)}|${ze.toFixed(3)}|${this.readyTick}|${this._fadeTick}`;
    if (sig === this._sig) {
      this._stepFades(alphaOf);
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
        this._evict(this._keepOv || new Set());
      }
      this._pump();
      return;
    }
    this._sig = sig;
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
      if (this.useBigOverview) keepOv.add(`cont3d_ovL_${L.season}`);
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
      // hi seviyesi: her mid karo 2×2 hi karoyu kapsar. Çocukların hepsi hazırsa hi gösterilir,
      // değilse yedek olarak mid gösterilir (geçiş katmanında çift saydamlık olmaz).
      const byParent = new Map();
      for (const t of his) {
        const pk = `${t.r >> 1}_${t.c >> 1}`;
        if (!byParent.has(pk)) byParent.set(pk, []);
        byParent.get(pk).push(want(lv.hi, t));
      }
      for (const [pk, kids] of byParent) {
        const [pr, pc] = pk.split('_').map(Number);
        if (kids.every((k) => k.e.state === 'ready')) {
          for (const k of kids) display(k.key, k.r);
          // Keskin karolar belirirken altındaki orta seviye karo da kalsın (arada bulanık overview görünmesin)
          if (kids.some((k) => this._isFading(`${L.id}|${k.key}`))) {
            const mt0 = lv.mid.tiles.find((t) => t.r === pr && t.c === pc);
            const mk = mt0 && !mt0.empty && mt0.file ? this._texKey(L.season, lv.mid, mt0) : null;
            const me = mk ? this.entries.get(mk) : null;
            if (me?.state === 'ready') {
              this.needed.add(mk);
              me.lastUsed = performance.now();
              display(mk, this._rect(lv.mid, mt0));
            }
          }
          continue;
        }
        const mt = lv.mid.tiles.find((t) => t.r === pr && t.c === pc);
        const mEnt = mt && !mt.empty && mt.file ? this.entries.get(this._texKey(L.season, lv.mid, mt)) : null;
        if (mEnt?.state === 'ready') {
          const r = this._rect(lv.mid, mt);
          this.needed.add(this._texKey(L.season, lv.mid, mt));
          mEnt.lastUsed = performance.now();
          display(this._texKey(L.season, lv.mid, mt), r);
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
    for (const spr of this.sprites.values()) spr.destroy();
    this.sprites.clear();
    for (const [k, e] of this.entries) {
      if (e.state === 'loading' || e.state === 'uploading') e.cancelled = true;
      else if (e.state === 'ready' && this.scene.textures.exists(k)) this.scene.textures.remove(k);
    }
    this.entries.clear();
  }
}
