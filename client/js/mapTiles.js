// Kıta haritası karo akışı (Blender 15360 px render → 4 seviye):
//   küçük genel bakış (2048) → büyük genel bakış (4096) → orta karo (7680 px) → keskin karo (15360 px)
// • Karar her karede bir kez, zemin çizilirken verilir: kamera son hâlindedir. update() yalnız mevsim ve geceyi not eder.
// • Harita hücrelere bölünür (orta ve keskin karoların bütün sınırları). Her hücre, her mevsim için elindeki en uygun
//   dokuyu gösterir ve değişince FADE_MS'de ona süzülür. Üçünün karışımını zemin.js tek geçişte çizer.
// • Yalnız ekranda (ve küçük bir kenar payında) görünen karolar yüklenir; kullanılmayan karo bütçe aşılınca en eskiden
//   başlayarak GPU'dan atılır. Küçük genel bakışlar atılmaz: hangi mevsime geçilirse geçilsin yedek zemin hazırdır.
// • İndirme ve çözme ayrı iş parçacığındadır (karo_isci.js). Karo şeritler hâlinde gelir, kare başına bütçe kadarı yüklenir.
// • Karolar CONT_TILE_PAD px taşma payıyla gelir: hücre yalnız çekirdeği çizer, pay süzgecin komşu pikseli içindir.

import { store, IS_MOBILE, mapKey } from './store.js';
import { SHADE_N } from './weather.js';
import { karoCoz, havaPisir, KARA_W, KARA_H } from './karo_isci.js';
import { Zemin } from './zemin.js';

const MARGIN = 0.18;           // görünüm çevresinde önden yüklenen pay (görünüm boyutunun oranı)
const SWITCH = 1.15;           // alt seviye bu oranın üstünde büyütülüyorsa bir üst seviyeye geç
const GERI = 1.02;             // …dönüş daha aşağıda: eşikte gidip gelen zoom seviyeyi çevirip durmaz
const EVICT_GRACE_MS = 2500;   // görünümden yeni çıkan karo hemen atılmaz (hızlı pan geri dönüşü)
const ABORT_MS = 700;          // bu kadar süredir istenmeyen inen karonun indirmesi kesilir
const RETRY_MS = 5000;         // indirilemeyen karo bundan sonra yeniden denenir
const DONUS_MS = 400;          // komutan gözünden dönüşte ekran kartı arayüzü yeniden çizer: o sırada doku yüklemek ~130 ms bekletiyordu
const FADE_MS = 260;           // hücrenin dokusu değişince eskisinden yenisine süzülme
const GIRIS_MS = 600;          // genel bakışı geç inen katman (bağlantı yavaş) birden değil bu sürede belirir
const YEDEK = 1e6;            // o an gösterilmeyen mevsimin genel bakışı: acelesi yok, kamera süzülürken yazılmaz, sonra karede bir şerit
const KARE_BAYT = 13e6;        // bir karede yüklenen en çok bayt: ekran kartı kuyruğu da tıkanmasın
const TAM_GECE = 0.995;        // gece bunun üstündeyken gündüz görünmez: istenmez de okunmaz da

const hazir = (K, s, i) => { const k = K[s] && K[s][i]; return !!k && k.tex !== null; };
const easeFade = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------- iş parçacığı

let isci = null, sonId = 0;
const bekleyen = new Map();      // iş no -> { ok, no }

function isciyeVer(url, id = ++sonId, kara = false) {
  return new Promise((ok, no) => {
    bekleyen.set(id, { ok, no });
    if (!isci) {
      isci = new Worker(new URL('./karo_isci.js', import.meta.url), { type: 'module' });
      isci.onmessage = ({ data: { id, v, hata } }) => { const b = bekleyen.get(id); bekleyen.delete(id); if (hata) b?.no(new Error(hata)); else b?.ok(v); };
      isci.onerror = (e) => {      // açılamadı: bekleyenler ve sonrakiler ana iş parçacığında çözülür
        console.warn('karo iş parçacığı:', e.message);
        isci.bozuk = true;
        for (const [k, b] of bekleyen) { bekleyen.delete(k); b.no(new Error('iş parçacığı')); }
      };
    }
    isci.postMessage({ id, url, kara });
  });
}

const adres = (url) => new URL(url, document.baseURI).href;
// Yüklenen şeridin belleği (karo başına ~14 MB) işçiye geri verilir: çöp toplama oyunun iş parçacığında olmaz
const geriVer = (s) => { if (isci && !isci.bozuk) isci.postMessage({ geri: s.buffer }, [s.buffer]); };
const karoIste = (url, id, kara) => (isci?.bozuk ? karoCoz(adres(url), null, kara) : isciyeVer(adres(url), id, kara).catch((e) => { if (isci.bozuk) return karoCoz(adres(url), null, kara); throw e; }));

/** Bulut gölgesi, gece sisi ve benek dokuları: { golge, sis: [3], benek } */
let hava = null;
export const havaDokulari = () => (hava ||= (isci?.bozuk ? havaPisir() : isciyeVer(null).catch(havaPisir)));

// ---------------------------------------------------------------- harita bilgisi

const BIRIM = new Float32Array([1, 1, 0, 0]);

/** Bir doku: durumu kendi üstündedir. d = harita (0..1) → doku koordinatı (ölçek, kayma); x, y = merkezi (0..1) */
const karoYap = (key, url, d, x, y) => ({
  key, url, d, x, y, state: 'bos', tex: null, dolan: null, serit: null, si: 0, satir: 0, w: 0, h: 0, bytes: 0, id: 0, prio: 0, retryAt: 0, lastUsed: 0, keskin: false, buyuk: false, kucuk: false, phaser: false,
});

export class ContinentTileStreamer {
  constructor(scene) {
    this.scene = scene;
    // Akış tek bir haritaya bağlıdır; harita değişince sahne bu nesneyi yok edip yenisini kurar
    this.mapId = store.mapId;
    this.meta = store.continent3d;
    this.entries = new Map();    // doku anahtarı -> karo (istenen ya da bellekte duran)
    this.needed = new Set();     // o anki görünümün istediği dokular
    this.kucukler = [];          // küçük genel bakışlar: atılmaz
    this.tablolar = new Map();   // mevsim ('winter', 'winter_n') -> karo tablosu | null
    this.izgara = null;
    this.maxConcurrent = IS_MOBILE ? 3 : 5;
    this.budget = IS_MOBILE ? 14 : 40;           // aynı anda GPU'da tutulan en fazla karo dokusu
    // Keskin karo ayrı sınır: 1920×1652 RGBA ≈ 12.7 MB VRAM. Ekranda gereken karo asla atılmaz;
    // sınır yalnız görünümden çıkmış olanları erken bırakır (mobil WebView VRAM'i şişmesin).
    this.hiBudget = IS_MOBILE ? 8 : 28;
    this.maxBytes = (IS_MOBILE ? 110 : 460) * 1048576;   // sayılar tutsa da aşılırsa en eski görünmeyen karo gider
    this.active = 0;
    this._yukle = [];            // çözülmüş, dokuya geçmeyi bekleyen karolar
    this._uploadFrame = -1;
    this._sonCagri = this._bekle = this._sonAt = this._sonrakiler = 0;
    this._fading = { size: 0 };  // o an süzülen hücre sayısı
    this._tur = 1;
    this._sev = 0;
    this._giren = { base: null, blend: null, a: 0, night: null, nightA: 0 };
    this._taban = null;
    this.ters = false;           // geçiş katmanı yeni gelen değil, sönen eski mevsim (world.js _seasonCarry)
    this.kat = [{ tab: null, a: 1 }, { tab: null, a: 0 }, { tab: null, a: 0 }];   // çizilecek katmanlar: taban, geçiş, gece
    this.tekParca = false; this.ilkHucre = 0;
    this.sprites = new Map();    // karo artık ayrı görüntü değildir; ölçüm betikleri bu alanı gezer
    const R = scene.renderer;
    this.zemin = R?.gl ? new Zemin(R) : null;
    this._kara = null;           // haritanın tam opak yerleri (KARA_W × KARA_H)
    this._sahip = null;
    this._ciz = (renderer, src, camera) => {
      camera.addToRenderList(src);
      this._yerles();
      if (this.izgara && (this.kat[0].tab || this.kat[2].tab)) this.zemin.ciz(this, camera, scene.tacticalW, scene.tacticalH);
    };
    this._onRestore = () => this._geriYukle();
    R?.on?.('restorewebgl', this._onRestore);
    if (this.zemin) havaDokulari().then((h) => { if (!this._destroyed) this.zemin.benekKoy(h.benek, SHADE_N); });
  }

  /** 'spring' → gündüz, 'spring_n' → aynı mevsimin ay ışıklı gece render'ı (meta.nights) */
  seasonMeta(season) {
    if (!season) return null;
    const c3d = this.meta;
    if (season.endsWith('_n')) return c3d?.nights?.[season.slice(0, -2)] || null;
    return c3d?.seasons?.[season] || null;
  }

  _levels(season) {
    const sm = this.seasonMeta(season);
    if (!sm?.tiles?.length) return null;
    const hi = { name: 'h', fullW: sm.fullW, fullH: sm.fullH, tiles: sm.tiles };
    const mid = sm.mid?.tiles?.length ? { name: 'm', fullW: sm.mid.fullW, fullH: sm.mid.fullH, tiles: sm.mid.tiles } : null;
    return { hi, mid };
  }

  /** Karonun dünyadaki çekirdek dikdörtgeni */
  _rect(level, t) {
    const kx = this.scene.tacticalW / level.fullW, ky = this.scene.tacticalH / level.fullH;
    return { x0: t.x * kx, y0: t.y * ky, x1: (t.x + t.w) * kx, y1: (t.y + t.h) * ky };
  }

  _texKey(season, level, t) {
    return mapKey(`ct_${season}_${level.name}_${t.r}_${t.c}`, this.mapId);
  }

  /** Hücreler: orta ve keskin karoların bütün sınırlarının ağı. Küçük haritalarda bir keskin karo iki orta karoya taşar. */
  _izgaraKur(lv) {
    const cizgi = (eksen, boy, tam) => {
      const v = [0, 1];
      for (const l of [lv?.hi, lv?.mid]) for (const t of l?.tiles || []) v.push(t[eksen] / l[tam], (t[eksen] + t[boy]) / l[tam]);
      return v.sort((a, b) => a - b).filter((q, i) => q >= 0 && q <= 1 && (!i || q - v[i - 1] > 1e-5));
    };
    const X = cizgi('x', 'w', 'fullW'), Y = cizgi('y', 'h', 'fullH'), n = (X.length - 1) * (Y.length - 1);
    const kutu = new Float64Array(n * 4), kose = new Float32Array((n + 1) * 12);
    for (let i = 0; i <= n; i++) {
      const c = i % (X.length - 1), r = Math.floor(i / (X.length - 1));
      const [x0, y0, x1, y1] = i === n ? [0, 0, 1, 1] : [X[c], Y[r], X[c + 1], Y[r + 1]];      // son dörtgen: bütün harita
      if (i < n) kutu.set([x0, y0, x1, y1], i * 4);
      kose.set([x0, y0, x0, y1, x1, y1, x0, y0, x1, y1, x1, y0], i * 12);
    }
    return { n, kutu, kose };
  }

  /** Mevsimin karo tablosu: K[seviye][hücre] = karo | null; en[seviye] = o seviyede bütün haritanın eni (px), 0: yok */
  _tablo(season) {
    if (!season) return null;
    let t = this.tablolar.get(season);
    if (t !== undefined) return t;
    this.tablolar.set(season, null);
    const sm = this.seasonMeta(season);
    if (!sm?.overview && !sm?.overviewSmall) return null;
    const lv = this._levels(season), iz = this.izgara || (this.izgara = this._izgaraKur(lv)), T = this.scene.textures;
    const kucuk = karoYap(mapKey(`cont3d_ov_${season}`, this.mapId), sm.overviewSmall || sm.overview, BIRIM, 0.5, 0.5);
    if (T.exists(kucuk.key)) { kucuk.tex = T.get(kucuk.key).source[0].glTexture; kucuk.state = 'ready'; kucuk.phaser = true; }
    else kucuk.state = 'queued';
    kucuk.kucuk = true;
    this.kucukler.push(kucuk);
    t = {
      K: [new Array(iz.n).fill(kucuk), null, null, null], en: [sm.overviewSmall ? 2048 : 4096, 0, 0, 0],
      cur: new Uint8Array(iz.n), alt: new Uint8Array(iz.n), t0: new Float64Array(iz.n), gor: new Int32Array(iz.n), giris: -1,
    };
    if (!IS_MOBILE && sm.overviewSmall && sm.overview) {
      const b = karoYap(mapKey(`cont3d_ovL_${season}`, this.mapId), sm.overview, BIRIM, 0.5, 0.5);
      b.buyuk = true;
      t.K[1] = new Array(iz.n).fill(b); t.en[1] = 4096;
    }
    for (const [s, l] of [[2, lv?.mid], [3, lv?.hi]]) {
      if (!l || l.fullW < 1.1 * Math.max(...t.en)) continue;     // m2'de orta karo büyük genel bakıştan iri değil: atlanır
      t.en[s] = l.fullW;
      const dizi = t.K[s] = new Array(iz.n).fill(null);
      for (const q of l.tiles) {
        if (q.empty || !q.file) continue;
        const pl = q.pl ?? 0, pt = q.pt ?? 0, w = q.w + pl + (q.pr ?? 0), h = q.h + pt + (q.pb ?? 0);
        const k = karoYap(this._texKey(season, l, q), q.file, new Float32Array([l.fullW / w, l.fullH / h, (pl - q.x) / w, (pt - q.y) / h]), (q.x + q.w / 2) / l.fullW, (q.y + q.h / 2) / l.fullH);
        k.keskin = s === 3;
        const x0 = q.x / l.fullW, x1 = (q.x + q.w) / l.fullW, y0 = q.y / l.fullH, y1 = (q.y + q.h) / l.fullH;
        for (let i = 0; i < iz.n; i++) {
          const cx = (iz.kutu[i * 4] + iz.kutu[i * 4 + 2]) / 2, cy = (iz.kutu[i * 4 + 1] + iz.kutu[i * 4 + 3]) / 2;
          if (cx > x0 && cx < x1 && cy > y0 && cy < y1) dizi[i] = k;
        }
      }
    }
    this.tablolar.set(season, t);
    return t;
  }

  // -------------------------------------------------------------- istek ve indirme

  /** Karo bu görünümde gerekiyor: yoksa sıraya girer. prio küçükse önce iner. */
  _iste(k, prio, now) {
    if (k.kucuk) k.prio = prio;
    else {
      if (k !== this.entries.get(k.key)) { this.entries.set(k.key, k); k.state = 'queued'; k.tex = null; }
      k.prio = this.needed.has(k.key) ? Math.min(k.prio, prio) : prio;
      this.needed.add(k.key);
    }
    if (k.state === 'failed' && now > k.retryAt) k.state = 'queued';
    k.lastUsed = now;
  }

  _birak(k) {
    if (k.tex && !k.phaser) this.scene.renderer.deleteTexture(k.tex);
    if (k.dolan) this.scene.renderer.deleteTexture(k.dolan);
    if (k.serit) for (let i = k.si; i < k.serit.length; i++) geriVer(k.serit[i]);
    k.tex = k.dolan = k.serit = null; k.state = 'bos'; k.bytes = 0;
    if (this.entries.get(k.key) === k) this.entries.delete(k.key);
  }

  _pump() {
    const suzul = this.scene.zoomingTween && !this.scene._fpAsleep;
    while (this.active < this.maxConcurrent && this._yukle.length < 6) {
      let en = null;
      for (const k of this.kucukler) if (k.state === 'queued' && !(suzul && k.prio >= YEDEK) && (!en || k.prio < en.prio)) en = k;
      for (const k of this.entries.values()) {
        if (k.state !== 'queued') continue;
        if (!this.needed.has(k.key)) this.entries.delete(k.key);     // kuyrukta beklerken gereksizleşti: hiç başlatılmaz
        else if (!en || k.prio < en.prio) en = k;
      }
      if (!en) return;
      this._start(en);
    }
  }

  _start(k) {
    k.state = 'loading';
    this.active++;
    const id = k.id = ++sonId;
    const bitti = (v) => {
      this.active--;
      if (this._destroyed || k.id !== id) { v?.serit.forEach(geriVer); return; }
      if (v?.kara) this._kara = v.kara;
      if (v) { k.state = 'uploading'; k.w = v.w; k.h = v.h; k.serit = v.serit; k.si = k.satir = 0; this._yukle.push(k); }
      else { k.state = 'failed'; k.retryAt = performance.now() + RETRY_MS; }
      this._pump();
    };
    karoIste(k.url, id, k.kucuk && !this._kara).then(bitti, () => bitti(null));
  }

  /** Bütün hatlar doluyken inen ama artık istenmeyen karonun indirmesini kes: sıra gerekli olana geçsin */
  _iptal(now) {
    if (this.active < this.maxConcurrent) return;
    for (const k of this.entries.values()) {
      if (k.state !== 'loading' || this.needed.has(k.key) || now - k.lastUsed < ABORT_MS) continue;
      isci?.postMessage({ id: k.id, birak: true });
      k.id = 0;
      this._birak(k);
    }
  }

  /** Çözülmüş karoların şeritlerini kare bütçesi kadar dokuya yaz. Karede bir kez, sahne döngüsünden. */
  drain() {
    const now = performance.now(), fp = this.scene._fpAsleep, Y = this._yukle, R = this.scene.renderer;
    if (!fp) {
      if (now - this._sonCagri > 1000) this._bekle = now + DONUS_MS;
      this._sonCagri = now;
    }
    if (!Y.length || !R?.gl || (!fp && now < this._bekle)) return;
    const frame = this.scene.game?.loop?.frame ?? 0;
    if (frame === this._uploadFrame && !fp) return;   // komutan gözünde oyun karesi ilerlemez
    this._uploadFrame = frame;
    // Kare zaten doluysa (kalabalık geç oyun, zayıf işlemci) karo daha küçük lokmalarla yazılır
    const dolu = (this.scene.power?.cpuMs || 0) > 9 ? 0.4 : 1, butce = Math.min(fp ? 3 : 99, (this.scene.power?.q?.uploadMs ?? (IS_MOBILE ? 3 : 6)) * dolu), gl = R.gl;
    gl.activeTexture(gl.TEXTURE0);
    const onceki = gl.getParameter(gl.TEXTURE_BINDING_2D), carp = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    let bayt = 0, adet = 0;
    do {
      let j = 0;                                      // yarım kalan önce biter; sonra en gerekli olan
      if (!Y[0].si) for (let i = 1; i < Y.length; i++) if (Y[i].prio < Y[j].prio) j = i;
      const k = Y[j], yedek = k.kucuk && k.prio >= YEDEK;
      // Maç başında bütün mevsimler aynı anda inip süzülmenin ortasında art arda yazılıyordu: ekran kartı kuyruğu doluyor, kare 90 ms bekliyordu
      if (yedek && (adet || (!fp && this.scene.zoomingTween))) break;
      if (j) { Y[j] = Y[0]; Y[0] = k; }
      if (!k.si && !k.kucuk && !this.needed.has(k.key) && now - k.lastUsed > ABORT_MS) { Y.shift(); this._birak(k); continue; }
      if (!k.dolan) k.dolan = R.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, null, k.w, k.h, true, true, false);
      const s = k.serit[k.si], sh = s.length / (4 * k.w);
      gl.bindTexture(gl.TEXTURE_2D, k.dolan.webGLTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);      // şerit zaten alfayla çarpılı (createTexture2D bu ayarı açar)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, k.satir, k.w, sh, gl.RGBA, gl.UNSIGNED_BYTE, s);
      k.satir += sh;
      bayt += s.length;
      geriVer(s);
      adet++;
      if (++k.si === k.serit.length) {
        Y.shift();
        k.tex = k.dolan; k.dolan = k.serit = null;
        k.bytes = k.w * k.h * 4;
        k.state = 'ready';
      }
    } while (Y.length && bayt < KARE_BAYT && (performance.now() - now) * (1 + 1 / Math.max(1, adet)) < butce);   // sıradaki şerit de bütçeye sığmalı
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, carp);
    gl.bindTexture(gl.TEXTURE_2D, onceki);
  }

  /** Ekran kartı bağlantısı yenilendi: Phaser boş dokuları geri kurar, içlerini doldurmak için karolar yeniden iner */
  _geriYukle() {
    for (const k of [...this.kucukler, ...this.entries.values()]) {
      if (k.phaser || (k.state !== 'ready' && k.state !== 'uploading')) continue;
      this._birak(k);
      if (k.kucuk) k.state = 'queued';
    }
    this._yukle.length = 0;
  }

  /** Bütçe aşıldıysa en eski görünmeyen karolar atılır */
  _at(now) {
    this._sonAt = now;
    this._iptal(now);
    const enCok = (this.scene.power?.q?.hiTiles ?? true) ? this.maxBytes : this.maxBytes / 2;      // keskin karo kapalıysa kart da zayıftır
    let sayi = 0, hi = 0, bayt = 0;
    for (const k of this.entries.values()) {
      if (k.buyuk && k.state === 'ready' && now - k.lastUsed > 20000) { this._birak(k); continue; }     // başka mevsimin büyük genel bakışı
      if (!k.buyuk && k.state !== 'queued' && k.state !== 'failed') { sayi++; if (k.keskin) hi++; }
      bayt += k.bytes;
    }
    for (;;) {
      const cokHi = hi > this.hiBudget, cok = sayi > this.budget || bayt > enCok;
      if (!cok && !cokHi) return;
      let en = null;
      for (const k of this.entries.values()) if (k.state === 'ready' && !this.needed.has(k.key) && (cok || k.keskin) && (!en || k.lastUsed < en.lastUsed)) en = k;
      if (!en || (now - en.lastUsed < EVICT_GRACE_MS && hi <= this.hiBudget * 1.25 && sayi <= this.budget * 1.25 && bayt <= enCok * 1.15)) return;
      if (!en.buyuk) { sayi--; if (en.keskin) hi--; }
      bayt -= en.bytes;
      this._birak(en);
    }
  }

  // -------------------------------------------------------------- yerleşim

  /**
   * @param base     etkin mevsim
   * @param blend    geçiş mevsimi (oranı a) veya null
   * @param night    gece katmanı anahtarı ('<mevsim>_n') veya null
   * @param nightA   gecenin oranı (0 gündüz … 1 tam gece)
   */
  update(base, blend, a, night = null, nightA = 0) {
    const g = this._giren, img = this.scene.overviewImg;
    g.base = base; g.blend = blend; g.a = a; g.night = night; g.nightA = nightA;
    if (this.zemin && img && img !== this._sahip) { this._sahip = img; img.renderWebGL = this._ciz; }     // zemini bu görüntünün sırasında çiz
    if (this.scene._fpAsleep) this._yerles();         // komutan gözündeyken çizim yok: dönülecek yerin karoları yine de hazır tutulur
  }

  /** Katmanın genel bakışı var mı; sonradan geldiyse yumuşakça girer (0..1) */
  _giris(t, now) {
    if (!t.K[0][0].tex) { t.giris = 0; return 0; }
    if (t.giris === 0) t.giris = now;
    return t.giris < 0 ? 1 : easeFade((now - t.giris) / GIRIS_MS);
  }

  /** Görünümün istediği seviye: 0 küçük, 1 büyük genel bakış, 2 orta, 3 keskin karo. px: ekranda bütün haritanın eni */
  _seviye(t, px) {
    const keskinVar = this.scene.power?.q?.hiTiles ?? true;
    let s = 0;
    for (let k = 1; k < 4; k++) {
      if (!t.en[k] || (k === 3 && !keskinVar)) continue;
      if (px <= t.en[s] * (k <= this._sev ? GERI : SWITCH)) break;
      s = k;
    }
    return (this._sev = s);
  }

  _yerles() {
    const S = this.scene, cam = S.cameras?.main, g = this._giren, now = performance.now(), W = S.tacticalW, H = S.tacticalH;
    if (!cam || !W || !g.base) return;
    const tur = ++this._tur, kb = this.kat[0], kx = this.kat[1], kn = this.kat[2], view = cam.worldView;
    this.needed.clear();
    // Katmanlar. Genel bakışı daha inmemiş mevsim gösterilemez: taban için son gösterilen mevsim durur
    const taban = this._tablo(g.base), gecis = g.blend && g.blend !== g.base ? this._tablo(g.blend) : null, gece = g.night ? this._tablo(g.night) : null;
    for (const t of this.kucukler) t.prio = YEDEK;
    if (taban) { this._iste(taban.K[0][0], -3e4, now); if (taban.K[0][0].tex) this._taban = taban; } else this._taban = null;
    if (gecis) this._iste(gecis.K[0][0], -2e4, now);
    if (gece) this._iste(gece.K[0][0], -2e4, now);
    kn.a = gece ? this._giris(gece, now) * g.nightA : 0;
    kn.tab = kn.a > 0.002 ? gece : null;
    kx.a = gecis && this.zemin?.benek ? this._giris(gecis, now) * g.a : 0;
    // Tam gecede gündüz karoları tamamen örtülür: istenmez, bütçe gece karolarına kalır
    const gunduz = kn.a < TAM_GECE;
    // Geçiş tamamsa (kışın son üçte biri) eski mevsim hiç görünmez; tabanın genel bakışı daha inmediyse de yenisi gösterilir
    const bitti = gecis && gecis.K[0][0].tex && ((kx.a > 0.998 && !this.ters) || !this._taban);
    kb.tab = !gunduz ? null : bitti ? gecis : this._taban;
    kx.tab = gunduz && kb.tab && kx.a > 0.002 && !bitti ? gecis : null;
    if (!gunduz) kn.a = 1;
    const asil = kb.tab || kn.tab;
    if (!asil) { this._pump(); return; }

    const dpr = (S.game?.canvas?.width && S.scale?.width) ? S.game.canvas.width / S.scale.width : 1;
    const sev = this._seviye(asil, cam.zoom * dpr * W);
    const vx0 = view.x / W, vy0 = view.y / H, vx1 = view.right / W, vy1 = view.bottom / H;
    const mx = (vx1 - vx0) * MARGIN, my = (vy1 - vy0) * MARGIN, cx = (vx0 + vx1) / 2, cy = (vy0 + vy1) / 2;
    const { n, kutu } = this.izgara;
    let suzulen = 0;
    for (let j = 0; j < 3; j++) {
      const t = this.kat[j].tab;
      if (!t) continue;
      // Öncelik: ekranda payı büyük olan katman ve ekranın ortasına yakın hücre önce iner
      const pay = j === 2 ? kn.a : (1 - kn.a) * (j ? (this.ters ? 1 - kx.a : kx.a) : kx.tab ? (this.ters ? kx.a : 1 - kx.a) : 1);
      const oncelik = (1 - pay) * 6000;
      if (sev && t.K[1]) this._iste(t.K[1][0], sev === 1 ? oncelik : 3e4, now);
      for (let i = 0, o = 0; i < n; i++, o += 4) {
        const x0 = kutu[o], y0 = kutu[o + 1], x1 = kutu[o + 2], y1 = kutu[o + 3];
        if (x1 < vx0 - mx || x0 > vx1 + mx || y1 < vy0 - my || y0 > vy1 + my) continue;
        let s = sev;
        while (s > 1 && !t.K[s]?.[i]) s--;            // boş karo (açık deniz): alt seviyeden okunur
        if (s === 1 && !t.K[1]) s = 0;
        const gorunur = x1 > vx0 && x0 < vx1 && y1 > vy0 && y0 < vy1;
        if (s > 1) {
          const k = t.K[s][i], dx = (k.x - cx) * W, dy = (k.y - cy) * H;
          this._iste(k, oncelik + Math.sqrt(dx * dx + dy * dy) + (gorunur ? 0 : 1e4), now);
        }
        if (gorunur) suzulen += this._hucre(t, i, s, now, tur);
      }
    }
    this._fading.size = suzulen;
    this._tekMi();
    if (now - this._sonAt > 400) this._at(now);
    if (now > this._bekle) this._hepsiniIste(now);
    this._pump();
  }

  /** Hücrenin göstereceği doku: istenen seviye hazır değilse eldeki daha keskini, o da yoksa daha kabası. Süzülüyorsa 1 döner. */
  _hucre(t, i, s, now, tur) {
    const K = t.K;
    let en = s;
    if (!hazir(K, en, i)) {
      en = 0;
      for (let k = s + 1; k < 4; k++) if (hazir(K, k, i)) { en = k; break; }
      if (!en) for (let k = s - 1; k > 0; k--) if (hazir(K, k, i)) { en = k; break; }
    }
    // Görünüme yeni giren (ya da dokusu elinden alınan) hücre beklemeden en iyisini gösterir
    if (t.gor[i] !== tur - 1 || !hazir(K, t.cur[i], i)) { t.cur[i] = t.alt[i] = en; t.t0[i] = -1e9; }
    else if (en !== t.cur[i] && now - t.t0[i] >= FADE_MS) { t.alt[i] = t.cur[i]; t.cur[i] = en; t.t0[i] = now; }
    t.gor[i] = tur;
    const suz = now - t.t0[i] < FADE_MS;
    if (!suz || !hazir(K, t.alt[i], i)) t.alt[i] = t.cur[i];      // komşu katman süzülürken de okunur: hep geçerli olmalı
    if (t.cur[i]) this._iste(K[t.cur[i]][i], 5e4, now);          // ekrandaki doku atılmasın
    if (t.alt[i] !== t.cur[i] && t.alt[i]) this._iste(K[t.alt[i]][i], 5e4, now);
    return suz ? 1 : 0;
  }

  /** Bütün görünen hücreler aynı genel bakışı gösteriyorsa bütün harita tek dörtgendir (uzak bakış) */
  _tekMi() {
    this.tekParca = false;
    if (this._fading.size) return;
    let ilk = -1;
    for (let i = 0; i < this.izgara.n; i++) {
      if (!this.gorunur(i)) continue;
      if (ilk < 0) ilk = i;
      for (let j = 0; j < 3; j++) { const t = this.kat[j].tab; if (t && (t.cur[i] > 1 || t.cur[i] !== t.cur[ilk])) return; }
    }
    this.ilkHucre = ilk;
    this.tekParca = ilk >= 0;
  }

  /** Bu dünya dikdörtgeninde deniz görünüyor mu? Görünmüyorsa altındaki iki tam ekran deniz katmanı boyanmaz. */
  denizVar(x0, y0, x1, y1) {
    const W = this.scene.tacticalW, H = this.scene.tacticalH, K = this._kara;
    if (!K || !(this.kat[0].tab || this.kat[2].tab)) return true;
    // İki göz pay: kamera bu kare içinde biraz daha kayabilir
    const c0 = Math.floor((x0 / W) * KARA_W) - 2, c1 = Math.floor((x1 / W) * KARA_W) + 2, r0 = Math.floor((y0 / H) * KARA_H) - 2, r1 = Math.floor((y1 / H) * KARA_H) + 2;
    if (c0 < 0 || r0 < 0 || c1 >= KARA_W || r1 >= KARA_H) return true;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!K[r * KARA_W + c]) return true;
    return false;
  }

  gorunur(i) {
    return (this.kat[0].tab || this.kat[2].tab).gor[i] === this._tur;
  }

  /** Hücrenin üç katmanının süzülme oranları F'ye; süzülen yoksa false */
  belirme(i, F) {
    let v = false;
    for (let j = 0; j < 3; j++) {
      const t = this.kat[j].tab, f = t ? easeFade((performance.now() - t.t0[i]) / FADE_MS) : 1;
      F[j] = f;
      if (f < 1) v = true;
    }
    return v;
  }

  /** Boş anda öteki mevsimlerin küçük genel bakışları da iner: geçiş başlarken beklenmez */
  _hepsiniIste(now) {
    if (this._sonrakiler || this.active || this._yukle.length) return;
    this._sonrakiler = now;
    for (const s of Object.keys(this.meta?.seasons || {})) this._tablo(s);
    for (const s of Object.keys(this.meta?.nights || {})) this._tablo(`${s}_n`);
  }

  destroy() {
    this._destroyed = true;
    this.scene.renderer?.off?.('restorewebgl', this._onRestore);
    if (this._sahip) delete this._sahip.renderWebGL;
    this._sahip = null;
    for (const k of [...this.entries.values(), ...this.kucukler]) { if (k.state === 'loading') isci?.postMessage({ id: k.id, birak: true }); this._birak(k); }
    this._yukle.length = 0;
    this.entries.clear();
    this.needed.clear();
    this.tablolar.clear();
    this.zemin?.destroy();
  }
}
