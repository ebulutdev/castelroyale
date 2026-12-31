// Kule İttifakı — Gece / Gündüz döngüsü ve meşale ışıklandırması
//
// • Maç başına en fazla 3 gece: ilkbahar tamamen gündüzdür; yaz, sonbahar ve kışta birer uzun gece yaşanır. Gece penceresi, mevsim çapraz geçişinin (harita karosu blend'i) DIŞINDA
//   seçilir; böylece gece katmanı tek bir Blender gece render'ı ('<mevsim>_n', ay ışıklı) ile örtülür.
// • Zemin: gündüz Blender render'ı → gece Blender render'ı yumuşak çapraz geçiş (mapTiles.js 'n' katmanı).
// • IŞIK HARİTASI (lightmap): gece ışığı düşük çözünürlüklü tek bir RenderTexture'da toplanır:
//     ortam (ay mavisi / alacakaranlık altını) → sahipsiz bölge karanlığı (bulanık maske) → birlik gölgeleri
//     → sıcak meşale ışıkları (ADD). Doku sahnenin üstüne MULTIPLY ile uygulanır: zemin, birlik, bina, sis
//     hepsi AYNI ışıkla aydınlanır. Işık en fazla gündüz parlaklığına çıkar → üst üste binen ışıklar beyaza yanmaz.
// • GECE PERDESİ: sis bulutları, kenar karartması ve meşale çevresindeki sıcak hava ikinci bir küçük dokuda birleşir,
//     ekrana tek dörtgenle basılır. Tek tek çizilince gece, ekranı gündüzden 5-6 kez fazla boyuyordu.
// • Sayılar kademeden gelir (perf.js → power.q: lights, lightDiv, shadows, fogSprites).
// • Sprite'lar gündüz ışığında render edildiği için gece çarpanı (takım shader'ı uNightMul + diğerlerine ton)
//   onları ay ışıklı gece zeminiyle aynı seviyeye indirir: karanlıkta "parlayan" asker/kamp/kaya kalmaz.
// • Atlı birliklerin elinde gece meşalesi; savunma kuleleri, kale ve kamp meşaleleri etrafı aydınlatır.
// • Alınmamış (sahipsiz) bölgeler gece daha karanlık gösterilir.

import { store, IS_MOBILE, TUVAL } from './store.js';
import { compute } from './fp/jobs.js';
import { Isik } from './scene/gpu.js';
import { duskAt, overcastAt, flashAt } from './weather.js';

const WORLD_SCALE = 5;
const OVERLAY_DEPTH = 4880;   // birlik/yapı/bulutların üstü, oyun içi arayüzün (≥4990) altı
const VEIL_DEPTH = 4882;      // sis + kenar karartması + sıcak hava
// Kademe tablosu (power.q) yokken geçerli değerler
const MAX_LIGHTS = IS_MOBILE ? 24 : 96;
const LM_DIV = IS_MOBILE ? 3 : 2;        // ışık haritası çözünürlük böleni (ekran / LM_DIV)
const MAX_SHADOWS = IS_MOBILE ? 0 : 140; // ışığa göre düşen birlik gölgeleri
const SHADOW_MIN_ZOOM = 0.16;            // daha uzakta gölge ekranda 5 pikselin altında kalır
// Gece sprite çarpanı ≈ Blender gece zemini / gündüz zemini (soğuk ay ışığı)
const NIGHT_SPRITE_MUL = [0.50, 0.55, 0.72];
// Sprite gece tonu uygulanmayacak dokular (kendi ışığını yayan alev/meşale)
const SELF_LIT = new Set(['torch_held', 'torch_flame', 'dn_torch', 'torch_glow', 'dn_light']);
const USE_HAZE = !IS_MOBILE;
const HALE_MIN_ZOOM = 0.12;             // daha uzakta atlı meşalesinin halesi ekranda 5 pikselin altında, görünmez; dokusu paketi böler
// Işık haritası görünümün her yanından bu oranda taşar: düşük kademede her karede yenilenmez, arada kayan kameranın
// kenarında karartılmamış parlak şerit kalmaz
const LM_PAD = 0.1;

// Atlı binicinin kılıçsız (dizgin) eli: manifest kaynak px (kare 301×240, ayak çapası 106,169) cinsinden çapaya göre.
// Aynalamada x işareti çevrilir. Değerler unit_knight_* karelerinden ölçüldü.
const HAND_OFFSETS = {
  front: [22, -70],
  back: [15, -72],
  side: [10, -70],
  down: [-19, -66],
  up: [22, -72],
};
const FACE = { f: 'front', b: 'back', s: 'side', d: 'down', u: 'up' };   // kare adının ilk harfi → yön
const TORCH_FRAMES = 6;
const TORCH_W = 40, TORCH_H = 96;
const TORCH_GRIP_Y = 0.78;          // sapın tutulduğu nokta (dokuda)
const TORCH_FLAME_H = TORCH_H * 0.50; // tutamaktan alev merkezine
const HELD_FRAMES = Array.from({ length: 20 }, (_, i) => 't_' + i);

// Gece sisi: adanın çevresindeki denizde kıyıyı saran halka + karanın üstünde birkaç ince tül
const FOG_RING = 18, FOG_INNER = 5, FOG_BASE = (3100 * WORLD_SCALE * 0.34) / 512;
const FOG_KEYS = ['night_fog_0', 'night_fog_1', 'night_fog_2'];
const VIGN = 128;                     // kenar karartması dokusunun kenarı; ışık haritası gibi görünümden LM_PAD kadar taşar

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

/** Kare başına yeniden doldurulan ışık listesi: nesneler bir kez kurulur */
function havuz() {
  const l = { n: 0, a: [] };
  l.ekle = (x, y, r) => {
    const o = l.a[l.n] || (l.a[l.n] = { x: 0, y: 0, r: 0, n: 0, ph: 0, gain: 0, kind: '', d: 0 });
    l.n++;
    o.x = x; o.y = y; o.r = r; o.n = 1;
    return o;
  };
  return l;
}

// Kümeleme ızgarası: ışık yalnız kendi ve komşu gözlerdekilerle karşılaştırılır
const GOZ = 1024;
const gozBas = new Int16Array(GOZ);
let gozSon = new Int16Array(512);
const gozOf = (cx, cy) => ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0) & (GOZ - 1);

/** Yakın ışıkları yerinde birleştirir (üst üste binen meşaleler tek geniş ışık olur); yutulan ışığın n'i 0 kalır */
function kumele(list, mergeR, maxR, kind) {
  const arr = list.a, n = list.n, m2 = mergeR * mergeR, hx = 1 / mergeR, hy = 1.4 / mergeR;
  if (gozSon.length < n) gozSon = new Int16Array(n * 2);
  gozBas.fill(-1);
  for (let i = n - 1; i >= 0; i--) {              // tersten: her gözde küçük sıra numarası önde
    const a = arr[i], g = gozOf(Math.floor(a.x * hx), Math.floor(a.y * hy));
    gozSon[i] = gozBas[g]; gozBas[g] = i;
  }
  for (let i = 0; i < n; i++) {
    const a = arr[i];
    if (!a.n) continue;
    const cx = Math.floor(a.x * hx), cy = Math.floor(a.y * hy);
    for (let k = 0; k < 9; k++) {
      for (let j = gozBas[gozOf(cx + (k % 3) - 1, cy + ((k / 3) | 0) - 1)]; j >= 0; j = gozSon[j]) {
        const b = arr[j];
        if (j <= i || !b.n || (a.x - b.x) ** 2 + ((a.y - b.y) * 1.4) ** 2 >= m2) continue;
        const tn = a.n + b.n;
        a.x = (a.x * a.n + b.x * b.n) / tn; a.y = (a.y * a.n + b.y * b.n) / tn;
        a.r = Math.max(a.r, b.r); a.n = tn; b.n = 0;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const c = arr[i];
    if (!c.n) continue;
    c.r = Math.min(maxR, c.r * (1 + 0.38 * Math.sqrt(c.n - 1)));
    c.ph = (c.x + c.y) * 0.001; c.gain = Math.min(1.15, 0.85 + 0.1 * Math.sqrt(c.n)); c.kind = kind;
  }
}
const yakinOnce = (a, b) => a.d - b.d;
const SICAK = { unit: 0xff8a3a, top: 0xff9a48, struct: 0xff9442, rune: 0x5c9dff };

/** Mevsim ilerlemesinden (0..1) gece oranı: alacakaranlık → gece → şafak */
export function nightFromSeason(season, p) {
  // Maç başına en fazla 3 gece (yaz, sonbahar, kış); ilkbahar hep gündüz (yağmurlu loşluğu weather.js → duskAt).
  // Mevsim çapraz geçişi yaz/sonbaharda p>0.42'de başlar, kışta p<0.65'te biter;
  // gece pencereleri bu aralıkların dışında kalır (gece karosu tek mevsim). Geçişler uzun ve yavaş.
  if (season === 'spring') return 0;
  const win = season === 'winter'
    ? { d0: 0.645, d1: 0.72, n1: 1.01, e1: 1.02 }   // kış gecesi maç sonuna dek sürer (final gece)
    : { d0: 0.0, d1: 0.075, n1: 0.35, e1: 0.418 };
  if (p < win.d0 || p > win.e1) return 0;
  if (p < win.d1) return smooth((p - win.d0) / (win.d1 - win.d0));
  if (p <= win.n1) return 1;
  return 1 - smooth((p - win.n1) / (win.e1 - win.n1));
}

function makeLightTexture(scene) {
  if (scene.textures.exists('dn_light')) return;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d', TUVAL);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  // Ters kare yasasına yakın yumuşak düşüş (merkez sıcak sarı → kenar kızıl → 0)
  // Gauss benzeri pürüzsüz düşüş: merkezde sıcak, kenara doğru 16 kademede sönerek karanlığa karışır (halka/kesik kenar yok)
  for (let i = 0; i <= 16; i++) {
    const o = i / 16;
    const a = 0.68 * Math.exp(-o * o * 4.2) * (1 - o * o);
    const r = Math.round(255 - 70 * o), gg = Math.round(198 - 122 * o), b = Math.round(130 - 96 * o);
    g.addColorStop(o, `rgba(${r},${gg},${b},${a.toFixed(4)})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  scene.textures.addCanvas('dn_light', c);
}

/** Işık haritası damgası: beyaz, Gauss benzeri yumuşak düşüş (renk her ışığın tonundan gelir) */
function makeLightmapTextures(scene) {
  if (!scene.textures.exists('dn_lm')) {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d', TUVAL);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    for (let i = 0; i <= 24; i++) {
      const o = i / 24;
      // ters kare + pencere: merkezde dolgun, kenara doğru uzun ve yumuşak kuyruk
      const a = (1 / (1 + 9 * o * o)) * (1 - o * o) ** 2;
      g.addColorStop(o, `rgba(255,255,255,${a.toFixed(4)})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    scene.textures.addCanvas('dn_lm', c);
  }
  if (!scene.textures.exists('dn_shadow')) {
    const W = 128, H = 64;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d', TUVAL);
    ctx.translate(W / 2, H / 2);
    ctx.scale(1, H / W);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, W / 2);
    g.addColorStop(0, 'rgba(0,0,6,0.85)');
    g.addColorStop(0.45, 'rgba(0,0,6,0.5)');
    g.addColorStop(1, 'rgba(0,0,6,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, W / 2, 0, Math.PI * 2); ctx.fill();
    scene.textures.addCanvas('dn_shadow', c);
  }
  if (!scene.textures.exists('dn_vign')) {
    const c = document.createElement('canvas');
    c.width = c.height = VIGN;
    const ctx = c.getContext('2d', TUVAL), m = VIGN / 2, u = VIGN / (1 + 2 * LM_PAD);     // u: görünümün dokudaki kenarı
    const g = ctx.createRadialGradient(m, m, u * 0.18, m, m, u * 0.72);
    g.addColorStop(0, 'rgba(4,7,18,0)');
    g.addColorStop(0.45, 'rgba(4,7,18,0.10)');
    g.addColorStop(0.75, 'rgba(4,7,18,0.42)');
    g.addColorStop(1, 'rgba(3,5,14,0.80)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIGN, VIGN);
    scene.textures.addCanvas('dn_vign', c);
  }
}

/** Sis bulutları: yer, boy ve hız tohumdan gelir, her açılışta aynıdır. Çizim sırası derinlik sırasıdır. */
function sisKur() {
  const l = [];
  let seed = 4242;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < FOG_RING + FOG_INNER; i++) {
    const inner = i >= FOG_RING;
    l.push({
      inner, key: FOG_KEYS[i % 3], d: inner ? 0 : 1 + rnd(), ayna: rnd() < 0.5 ? -1 : 1,
      th: inner ? rnd() * Math.PI * 2 : (i / FOG_RING) * Math.PI * 2 + (rnd() - 0.5) * 0.25,
      rr: inner ? 0.08 + rnd() * 0.24 : 0.41 + rnd() * 0.11,        // elips yarıçap oranı (halka kıyıyı sarar)
      w: inner ? 0.26 + rnd() * 0.12 : 0.72 + rnd() * 0.28,        // görünürlük ağırlığı
      sc: FOG_BASE * (inner ? 1.25 + rnd() * 0.5 : 0.85 + rnd() * 0.55),
      om: (0.0035 + rnd() * 0.003) * (inner ? 0.6 : 1),            // yörünge hızı (rad/sn)
      ph: rnd() * Math.PI * 2, no: i,
    });
  }
  return l.sort((a, b) => a.d - b.d);
}

/** Sap + demir kafes + bez sargı + 6 kare canlı alev: tek dokuda yatay şerit */
function makeTorchTexture(scene) {
  if (scene.textures.exists('dn_torch')) return;
  const W = TORCH_W, H = TORCH_H, N = TORCH_FRAMES;
  const c = document.createElement('canvas');
  c.width = W * N; c.height = H;
  const ctx = c.getContext('2d', TUVAL);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let f = 0; f < N; f++) {
    const ox = f * W, cx = ox + W / 2;
    // Ahşap sap (hafif konik, yan ışıklı)
    const sg = ctx.createLinearGradient(cx - 3, 0, cx + 3, 0);
    sg.addColorStop(0, '#2a180c'); sg.addColorStop(0.45, '#6b4426'); sg.addColorStop(1, '#3a2312');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(cx - 2.6, H * 0.50); ctx.lineTo(cx + 2.6, H * 0.50); ctx.lineTo(cx + 2.0, H * 0.99); ctx.lineTo(cx - 2.0, H * 0.99);
    ctx.closePath(); ctx.fill();
    // Bez sargı + demir kafes (alevin oturduğu baş)
    ctx.fillStyle = '#3b2a1c';
    ctx.fillRect(cx - 4.2, H * 0.44, 8.4, H * 0.08);
    ctx.strokeStyle = '#1b1410'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(cx - 4.6, H * (0.45 + i * 0.03)); ctx.lineTo(cx + 4.6, H * (0.45 + i * 0.03)); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,150,60,0.55)'; // korlu sargı
    ctx.fillRect(cx - 3.6, H * 0.43, 7.2, 2.2);
    // Alev: üç katman, her karede farklı kıvrım (kökü sargıya oturur, kopuk durmaz)
    const base = H * 0.455;
    const sway = (rnd() - 0.5) * 5;
    const tall = 0.86 + rnd() * 0.24;
    const layer = (scale, inner, outer, a) => {
      const top = base - H * 0.40 * tall * scale;
      const wR = 9.5 * scale;
      const tipX = cx + sway * scale;
      const g = ctx.createLinearGradient(0, top, 0, base);
      g.addColorStop(0, outer.replace('A', String(0)));
      g.addColorStop(0.35, outer.replace('A', String(a * 0.85)));
      g.addColorStop(1, inner.replace('A', String(a)));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(tipX, top);
      ctx.bezierCurveTo(tipX + wR * 0.5, top + (base - top) * 0.35, cx + wR * 1.05, base - (base - top) * 0.28, cx + wR * 0.35, base + 1);
      ctx.quadraticCurveTo(cx, base + 3, cx - wR * 0.35, base + 1);
      ctx.bezierCurveTo(cx - wR * 1.05, base - (base - top) * 0.28, tipX - wR * 0.5, top + (base - top) * 0.35, tipX, top);
      ctx.fill();
    };
    ctx.globalCompositeOperation = 'source-over';
    layer(1.0, 'rgba(255,120,30,A)', 'rgba(200,50,10,A)', 0.92);
    ctx.globalCompositeOperation = 'lighter';
    layer(0.72, 'rgba(255,190,70,A)', 'rgba(255,120,30,A)', 0.85);
    layer(0.42, 'rgba(255,248,210,A)', 'rgba(255,200,90,A)', 0.95);
    // Kıvılcım
    ctx.fillStyle = 'rgba(255,210,120,0.9)';
    for (let i = 0; i < 2; i++) ctx.fillRect(cx + (rnd() - 0.5) * 12, base - H * (0.30 + rnd() * 0.16), 1.4, 1.4);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = scene.textures.addCanvas('dn_torch', c);
  for (let f = 0; f < N; f++) { tex.add(f, 0, f * W, 0, W, H); tex.add('alev_' + f, 0, f * W, 0, W, H * 0.455); }      // alev_: sapsız, yapının kendi demirine oturur
}

export class DayNight {
  constructor(scene) {
    this.scene = scene;
    this.night = 0;          // görsel (süzülmüş) gece oranı
    this.dusk = 0;
    this.gloom = 0;          // yağmur bulutunun loşluğu ve kapalı gök (weather.js), süzülmüş
    this.over = 0;
    this.flash = 0;          // şimşek ışığı
    this.flames = new Map(); // unit id -> { torch, halo }
    this._ucOwners = null; this._ucJob = null; this._uc = null;   // sahipsiz toprak maskesi
    this.isik = new Isik();
    this._yapi = havuz(); this._tepe = havuz(); this._soguk = havuz(); this._birim = havuz();
    this._src = { n: 0, a: [] };                                  // bu karede çizilecek ışıklar (havuzlardaki nesneler)
    this._glows = null;                                           // yapı ışıkları hangi meşale listesinden kümelendi
    this._v = { x: 0, y: 0, width: 0, height: 0, right: 0, bottom: 0 };          // ışık haritasının dünyadaki yeri
    this._cam = { x: 0, y: 0, width: 0, height: 0 };                             // bu karedeki görünüm
    this.spriteMul = [1, 1, 1];

    makeLightTexture(scene);
    makeTorchTexture(scene);
    makeLightmapTextures(scene);
    this.lm = null;           // ışık haritası RenderTexture (ilk gece karesinde kurulur)
    this.veil = null;         // gece perdesi RenderTexture
    this._lmW = 0; this._lmH = 0; this._yas = Infinity; this._cizim = 0;
    this._sis = sisKur();
    // Ton yönetimi: yönetilen nesneler, yeni eklenenler, sıradaki tarama dilimi
    this._ton = []; this._yeni = []; this._tara = 0; this._tamTara = true;
    this._onEklendi = (o) => { if (this._yeni.length < 600) this._yeni.push(o); else this._tamTara = true; };
    scene.events.on('addedtoscene', this._onEklendi);
    // Gece karosu ağırlığı (0..1): 'gece karosu var/yok' ikili anahtarı yerine süzülür → sahne çarpanı ve
    // sprite tonu ani sıçramaz (gece karosu mevsimi değişince / manifest geç gelince renk patlaması olmaz)
    this.nightTileW = null;
    this._lmOk = !!(scene.renderer && scene.renderer.gl);
  }

  /** Mevsim durumundan hedef gece oranını hesapla ve yumuşakça süz */
  step(dtSec) {
    const season = store.season || 'spring';
    const p = Math.min(1, Math.max(0, Number(store.seasonProgress) || 0));
    const forced = this.scene._forceNight;
    const target = Number.isFinite(forced) ? forced : nightFromSeason(season, p);
    // Kare hızından bağımsız üstel süzülme (~2.5 sn zaman sabiti): sunucu ilerleme sıçramalarında bile soft
    const k = 1 - Math.exp(-dtSec / 2.5);
    this.night += (target - this.night) * k;
    if (Math.abs(target - this.night) < 0.0005) this.night = target;
    // Alacakaranlık / şafak: geçişin ortasında en güçlü sıcak ton
    this.dusk = 4 * this.night * (1 - this.night);
    const live = store.mode === 'playing' || store.mode === 'landing';
    this.gloom += ((live ? duskAt(season, p) : 0) - this.gloom) * k;
    this.over += ((live ? overcastAt(season, p) : 0) - this.over) * k;
    this.flash = live ? flashAt(season, p, store.elapsed).k : 0;
    return this.night;
  }

  /** Gece zemin katmanı ('<mevsim>_n') mevcut mu? */
  hasNightTiles(season) {
    return !!store.continent3d?.nights?.[season];
  }

  /** Sahnenin çarpanı (0xRRGGBB). Gece render'ı zaten koyu: çarpan hafif; yoksa gündüz render'ı daha çok karartılır. */
  _overlayColor(w) {
    const n = this.night, d = this.dusk * 0.6;
    const o = this.over * (1 - n), k = this.gloom * (1 - n), f = this.flash * 0.8;      // kapalı gök soğutur, yağmur bulutu karartır, şimşek açar
    const kis = this.scene.nightMapSeason === 'winter' ? 0 : 1;                          // karın gecesi zaten aydınlık; çayırınki ay ışığını tutar
    const r = lerp(lerp(1, lerp(0.34, 0.60 + 0.16 * kis, w), n) * lerp(1, 0.79, o) * lerp(1, 0.56, k), 1, f);
    const g = lerp(lerp(1, lerp(0.40, 0.66 + 0.17 * kis, w), n) * lerp(1, 0.76, d) * lerp(1, 0.85, o) * lerp(1, 0.65, k), 1, f);
    const b = lerp(lerp(1, lerp(0.64, 0.86 + 0.14 * kis, w), n) * lerp(1, 0.56, d) * lerp(1, 0.92, o) * lerp(1, 0.82, k), 1, f);
    return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
  }

  /** Sahiplik değiştiyse karanlık maskesini ayrı iş parçacığında yeniden çizdir; hazır olana kadar eskisi durur */
  _redrawUnclaimed() {
    const zones = store.continent?.zones, owners = store.zoneOwners;
    if (!zones?.length || this._ucJob) return;
    const last = this._ucOwners;
    let same = last && last.zones === zones;
    for (let i = 0; same && i < zones.length; i++) same = last[i] === (owners?.[i] ?? null);
    if (same) return;
    const now = this._ucOwners = zones.map((_, i) => owners?.[i] ?? null);
    now.zones = zones;
    // Dünya sınırları (bölge çokgenlerinden)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const z of zones) for (const [x, y] of z?.poly || []) {
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
    }
    const PAD = 120; // kıta birimi: kıyı dışına taşan yumuşak kenar için pay
    x0 -= PAD; y0 -= PAD; x1 += PAD; y1 += PAD;
    // 1 doku pikseli = UNIT kıta birimi (5 dünya px · UNIT). Düşük çözünürlük + bulanıklık = geniş yumuşak geçiş
    const UNIT = 6, w = Math.ceil((x1 - x0) / UNIT), h = Math.ceil((y1 - y0) / UNIT);
    const polys = [];
    for (let zi = 0; zi < zones.length; zi++) {
      const poly = zones[zi]?.poly;
      if (now[zi] !== null || !poly || poly.length < 3) continue;
      const p = new Float32Array(poly.length * 2);
      for (let i = 0; i < poly.length; i++) { p[i * 2] = (poly[i][0] - x0) / UNIT; p[i * 2 + 1] = (poly[i][1] - y0) / UNIT; }
      polys.push(p);
    }
    const job = this._ucJob = compute('../unclaimed_data.js', { polys, w, h, blur: 13 }).then(({ image }) => {
      if (this._ucJob !== job) { image.close(); return; }        // gece katmanı bu arada kapandı
      this._ucJob = null;
      const T = this.scene.textures;
      let tex = T.exists('dn_unclaimed') ? T.get('dn_unclaimed') : null;
      if (tex && (tex.width !== w || tex.height !== h)) { T.remove('dn_unclaimed'); tex = null; }
      if (!tex) tex = T.createCanvas('dn_unclaimed', w, h);
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(image, 0, 0);
      image.close();
      tex.refresh();
      this._uc = { x: x0 * WORLD_SCALE, y: y0 * WORLD_SCALE, w: (x1 - x0) * WORLD_SCALE, h: (y1 - y0) * WORLD_SCALE };
    }).catch((e) => { if (this._ucJob === job) this._ucJob = null; console.warn('Gece maskesi:', e.message); });
  }

  /** Işık haritası ve perde dokularını ekran boyutuna ve kademeye göre kur / yeniden boyutlandır */
  _ensureLightmap(cam) {
    const div = this.scene.power?.q?.lightDiv ?? LM_DIV, k = 1 + 2 * LM_PAD;
    const W = Math.max(64, Math.ceil((cam.width * k) / div)), H = Math.max(64, Math.ceil((cam.height * k) / div));
    if (this.lm && this._lmW === W && this._lmH === H) return this.lm;
    this.lm?.destroy(); this.veil?.destroy();
    const add = this.scene.add;
    this.lm = add.renderTexture(0, 0, W, H).setOrigin(0, 0).setDepth(OVERLAY_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    // Sis ve kenar karartması ışıktan da yumuşaktır: bir kademe daha küçük doku yeter
    this.veil = add.renderTexture(0, 0, Math.max(64, Math.ceil((W * div) / (div + 1))), Math.max(64, Math.ceil((H * div) / (div + 1))))
      .setOrigin(0, 0).setDepth(VEIL_DEPTH).setVisible(false);
    this._lmW = W; this._lmH = H; this._yas = Infinity;
    return this.lm;
  }

  /** Gece tonu uygulanabilecek nesne mi (zemin/arayüz, takım shader'ı, ADD hale ve kendi ışığını yayanlar hariç) */
  _nightTintable(o) {
    if ((o.type !== 'Image' && o.type !== 'Sprite') || !o.setTint || !o.active) return false;
    if (o._depth < 4 || o._depth >= OVERLAY_DEPTH) return false;               // zemin karoları / arayüz
    if (o.pipeline?.name === 'TeamColor') return false;                       // uniform ile
    if (o._blendMode !== 0) return false; // ADD haleler
    return !SELF_LIT.has(o.texture?.key);
  }

  /** Nesneyi gece çarpanıyla boya; başka bir sistem tonu değiştirdiyse (hasar parlaması, seçim, iklim) onu yeni taban say */
  _boya(o, mul) {
    const cur = o.tintTopLeft;
    if (cur !== o._nmApplied) o._nmBase = cur;
    const b = o._nmBase;
    const t = (Math.round(((b >> 16) & 255) * mul[0]) << 16) | (Math.round(((b >> 8) & 255) * mul[1]) << 8) | Math.round((b & 255) * mul[2]);
    if (t !== cur) o.setTint(t);
    o._nmApplied = t;
  }

  /** Yönetimden çıkar; tabanı geri yükle (tonu bu arada başkası değiştirmediyse) */
  _birak(o) {
    if (o.scene && o.tintTopLeft === o._nmApplied && o._nmApplied !== o._nmBase) o.setTint(o._nmBase);
    o._nmApplied = o._nmBase = undefined;
  }

  _dene(o, mul) {
    if (o._nmApplied !== undefined || !this._nightTintable(o)) return;
    this._boya(o, mul);
    this._ton.push(o);
  }

  /**
   * Sprite'lara gece çarpanı: takım shader'ı uniform ile, diğerleri (kurt, tarafsız kamp, kaya, dekor) ton ile.
   * Yönetilen nesneler HER karede denetlenir: başka bir sistem (kurt ini her senkronda setTint, çimen öbeği iklim tonu,
   * hasar parlaması) tonu gündüz değerine yazarsa aynı karede yeniden karartılır; tonu değişmeyene dokunulmaz.
   * Yeni nesne eklendiği karede, kipi ya da derinliği sonradan değişen ise 12 kareye yayılan taramayla bulunur.
   */
  _applySpriteNight(mul) {
    const S = this.scene, ton = this._ton, yeni = this._yeni;
    const nm = S.game?.renderer?.pipelines?.get?.('TeamColor')?.nightMul;
    if (nm) { nm[0] = mul[0]; nm[1] = mul[1]; nm[2] = mul[2]; }
    if (mul[0] > 0.995 && mul[1] > 0.995 && mul[2] > 0.995) {
      for (let i = 0; i < ton.length; i++) this._birak(ton[i]);
      ton.length = yeni.length = 0;
      this._tamTara = true;
      return;
    }
    const anahtar = (Math.round(mul[0] * 1023) << 20) | (Math.round(mul[1] * 1023) << 10) | Math.round(mul[2] * 1023);
    const ayni = anahtar === this._tonKey;
    this._tonKey = anahtar;
    for (let i = ton.length - 1; i >= 0; i--) {
      const o = ton[i];
      if (o.scene && o.active) {
        if (!ayni || o.tintTopLeft !== o._nmApplied) this._boya(o, mul);
        continue;
      }
      this._birak(o);
      ton[i] = ton[ton.length - 1]; ton.pop();
    }
    const l = S.children.list;
    if (this._tamTara) {
      this._tamTara = false;
      for (let i = 0; i < l.length; i++) this._dene(l[i], mul);
    } else {
      for (let i = 0; i < yeni.length; i++) if (yeni[i].scene) this._dene(yeni[i], mul);
      const son = Math.min(l.length, this._tara + Math.ceil(l.length / 12));
      for (let i = this._tara; i < son; i++) {
        const o = l[i];
        if (o._nmApplied === undefined) this._dene(o, mul);
        else if (!this._nightTintable(o)) {            // ADD'e geçti ya da arayüz derinliğine çıktı
          this._birak(o);
          const k = ton.indexOf(o);
          if (k >= 0) { ton[k] = ton[ton.length - 1]; ton.pop(); }
        }
      }
      this._tara = son >= l.length ? 0 : son;
    }
    yeni.length = 0;
  }

  /**
   * @param time   ms
   * @param dtSec  saniye
   * @param mapSeason gece katmanı için etkin harita mevsimi
   */
  update(time, dtSec, mapSeason) {
    const S = this.scene;
    const n = this.night;
    // Gece karosu ağırlığını süz (ilk karede anında otur; sonra ~0.8 sn zaman sabiti)
    const wT = this.hasNightTiles(mapSeason) ? 1 : 0;
    if (this.nightTileW === null) this.nightTileW = wT;
    else {
      this.nightTileW += (wT - this.nightTileW) * (1 - Math.exp(-Math.max(0, dtSec) / 0.8));
      if (Math.abs(wT - this.nightTileW) < 0.002) this.nightTileW = wT;
    }
    // 0) Sprite gece çarpanı (gece zemini zaten karanlık render edildi; sprite'lar ona eşitlenir).
    //    Okyanusun gece karosu yok: sahne onu da bu çarpanla karartır.
    const sm = n * this.nightTileW, mul = this.spriteMul;
    for (let i = 0; i < 3; i++) mul[i] = lerp(1, NIGHT_SPRITE_MUL[i], sm);
    this._applySpriteNight(mul);

    // Çekişmeli bölge vurgusu gece katmanının üstünde çizilir: gece onu da kıs
    if (S.overlayGfx) S.overlayGfx.setAlpha(1 - 0.62 * n);

    if (!this._lmOk || (n <= 0.003 && this.dusk <= 0.003 && this.over <= 0.01 && this.gloom <= 0.01)) {
      if (this.lm?.visible) { this.lm.setVisible(false); this.veil.setVisible(false); }
      this._yas = Infinity;
      this._hideTorches();
      S._torchNightBoost = 0;
      return;
    }
    const lightA = smooth((Math.max(n, 0.44 * this.gloom) - 0.06) / 0.6);
    S._torchNightBoost = lightA;
    const cam = S.cameras.main, c = this._cam, v = this._v;
    c.width = cam.width / cam.zoom; c.height = cam.height / cam.zoom;
    c.x = cam.scrollX + cam.width * 0.5 - c.width * 0.5; c.y = cam.scrollY + cam.height * 0.5 - c.height * 0.5;
    this._updateKnightTorches(time, dtSec, n, lightA);

    // Kademeye göre 2-5 karede bir yenilenir; dünyaya çakılı ve taşmalı olduğu için arada kayan
    // kamerada yerinde durur. Görünüm dokunun dışına çıkarsa beklenmez.
    const lm = this._ensureLightmap(cam), her = Math.max(2, (S.power?.q?.lightDiv ?? LM_DIV) - 1);
    if (++this._yas < (this.flash > 0.02 ? 1 : her) && c.x >= v.x && c.y >= v.y && c.x + c.width <= v.right && c.y + c.height <= v.bottom) return;
    this._yas = 0; this._cizim++;
    v.x = c.x - c.width * LM_PAD; v.y = c.y - c.height * LM_PAD;
    v.width = c.width * (1 + 2 * LM_PAD); v.height = c.height * (1 + 2 * LM_PAD);
    v.right = v.x + v.width; v.bottom = v.y + v.height;
    lm.setPosition(v.x, v.y).setDisplaySize(v.width, v.height).setVisible(true);
    this.veil.setPosition(v.x, v.y).setDisplaySize(v.width, v.height).setVisible(true);
    this._isiklar(lightA);
    this._birimBosalt();
    this._isikHaritasi(time, n, lightA, cam.zoom);
    this._perde(time, n, lightA, cam.zoom);
  }

  /**
   * lm ve veil geçen kareden bir doku biriminde bağlı kalmış olabilir: son paket az birim kullandıysa üsttekiler tazelenmez.
   * Kart aynı dokuyu hem okuyan hem yazan çizimi atlar (GL_INVALID_OPERATION), harita o karede ışıksız kalırdı.
   */
  _birimBosalt() {
    const R = this.scene.renderer, gl = R.gl, bos = R.whiteTexture?.webGLTexture || null;
    for (let i = 0; i < R.maxTextures; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, bos); }
    const hat = R.pipelines.current;
    if (hat?.activeTextures) hat.activeTextures.length = 0;       // Phaser'ın bağlı doku kaydı da sıfırlanır
  }

  /** Bu karede çizilecek ışıklar: yapılarınki meşale listesi değişince bir kez kümelenir, atlılarınki her çizimde */
  _isiklar(lightA) {
    const { _yapi: yapi, _tepe: tepe, _birim: birim, _soguk: soguk, _src: src } = this;
    src.n = 0;
    if (lightA <= 0.002) return;
    const glows = this.scene.torchGlows;
    if (glows && (glows !== this._glows || glows.length !== this._glowN)) {
      this._glows = glows; this._glowN = glows.length;
      yapi.n = tepe.n = soguk.n = 0;
      for (let i = 0; i < glows.length; i++) {
        const tg = glows[i], spr = tg.spr;
        if (!spr?.active) continue;
        if (!tg.small) { yapi.ekle(spr.x, spr.y + 60, tg.baseScale >= 1.0 ? 760 : 560); continue; }
        if (tg.pool) (tg.pool.soguk ? soguk : yapi).ekle(tg.pool.x, tg.pool.y, tg.pool.r || 560);
        if (tg.top) tepe.ekle(tg.top.x, tg.top.y, 190);
      }
      kumele(yapi, 260, 1000, 'struct');
      kumele(tepe, 60, 320, 'top'); kumele(soguk, 60, 700, 'rune');
    }
    kumele(birim, 150, 620, 'unit');
    this._sec(birim); this._sec(yapi); this._sec(tepe); this._sec(soguk);

    // Üst sınır: ekranın ortasına yakın olan kalır (küçük tepe alevleri en son). Sınırdaki ışık sönerek girip çıkar.
    const max = this.scene.power?.q?.lights ?? MAX_LIGHTS, a = src.a;
    if (src.n <= max) return;
    const cx = this._cam.x + this._cam.width * 0.5, cy = this._cam.y + this._cam.height * 0.5;
    a.length = src.n;                             // dizinin eski kuyruğu sıralamaya karışmasın
    for (let i = 0; i < src.n; i++) { const o = a[i]; o.d = ((o.x - cx) ** 2 + (o.y - cy) ** 2) * (o.kind === 'top' ? 9 : 1); }
    a.sort(yakinOnce);
    const sinir = Math.sqrt(a[max].d) || 1;
    src.n = max;
    for (let i = 0; i < max; i++) a[i].solma = Math.min(1, (1 - Math.sqrt(a[i].d) / sinir) * 6);
  }

  /** Listenin görünen ışıklarını çizim listesine ekle */
  _sec(list) {
    const src = this._src;
    for (let i = 0; i < list.n; i++) {
      const o = list.a[i];
      if (!o.n || !this._inView(o.x, o.y, o.r)) continue;
      o.solma = 1;
      src.a[src.n++] = o;
    }
  }

  /** Işık haritası: hepsi tek pakette (scene/gpu.js Isik) */
  _isikHaritasi(time, n, lightA, zoom) {
    const S = this.scene, T = S.textures, { isik, _v: v, _src: src } = this;
    const kx = this._lmW / v.width, ky = this._lmH / v.height;
    isik.basla(this.lm, this._overlayColor(this.nightTileW));

    // Sahipsiz (ışıksız, sessiz) topraklar: bulanık kenarlı derin karanlık (birlikler dahil her şeyi karartır)
    if (n > 0.01) {
      this._redrawUnclaimed();
      const uc = this._uc;
      if (uc) {
        const hw = uc.w * kx * 0.5, hh = uc.h * ky * 0.5;
        isik.damga(T.getFrame('dn_unclaimed'), (uc.x - v.x) * kx + hw, (uc.y - v.y) * ky + hh, hw, hh, 1, 0,
          0xffffff, Math.min(0.28, 0.28 * smooth(n) + 0.05 * this.dusk), false);      // silüet her yerde okunur kalsın
      }
    }

    // Birlik gölgeleri: en yakın ışığın TERS yönüne uzanan yumuşak temas gölgesi. Birim ışığını 6 çizimde bir yeniden arar.
    const maxG = S.power?.q?.shadows ?? MAX_SHADOWS;
    if (maxG > 0 && lightA > 0.05 && zoom >= SHADOW_MIN_ZOOM && src.n && S.unitSprites) {
      const golge = T.getFrame('dn_shadow'), tur = this._cizim;
      let cnt = 0;
      for (const u of S.unitSprites.values()) {
        if (cnt >= maxG) break;
        if (!u.spr?.visible || u.hp <= 0 || !this._inView(u.curX, u.curY, 60)) continue;
        if (u._gr === undefined || (tur + u.id) % 6 === 0) {
          let bd = Infinity;
          for (let i = 0; i < src.n; i++) {
            const L = src.a[i], d2 = (u.curX - L.x) ** 2 + ((u.curY - L.y) * 1.6) ** 2;
            if (d2 < bd) { bd = d2; u._gx = L.x; u._gy = L.y; u._gr = L.r; }
          }
        }
        const ax = u.curX - u._gx, ay = u.curY - u._gy, d = Math.sqrt(ax * ax + ay * ay * 2.56), rr = u._gr;
        if (d > rr * 0.85 || d < 14) continue;
        const at = u.kind === 'knight', dx = ax / d, dy = ay / d, ey = dy * 0.6, eh = Math.sqrt(dx * dx + ey * ey) || 1;
        const len = (at ? 60 : 40) * (0.7 + 0.8 * (d / rr));
        isik.damga(golge, (u.curX + dx * len * 0.5 - v.x) * kx, (u.curY + dy * len * 0.32 - v.y) * ky,
          len * kx * 0.65, (at ? 22 : 15) * ky * 0.8, dx / eh, ey / eh, 0xffffff, 0.55 * (1 - d / (rr * 0.85)) * lightA, false);
        cnt++;
      }
    }

    // Sıcak meşale ışıkları (ADD): ambiyansa EKLENİR; doygunluğa (beyaz plato, sert kenar) varmaması için orta şiddette
    const doku = T.getFrame('dn_lm');
    for (let i = 0; i < src.n; i++) {
      const o = src.a[i];
      const fl = 0.92 + 0.05 * Math.sin(time * 0.013 + o.ph * 3.1) + 0.03 * Math.sin(time * 0.037 + o.ph * 7.3);
      isik.damga(doku, (o.x - v.x) * kx, (o.y - v.y) * ky, o.r * fl * kx, o.r * fl * 0.66 * ky, 1, 0, SICAK[o.kind],
        Math.min(0.8, lightA * (o.kind === 'top' ? 0.38 : o.kind === 'unit' ? 0.52 : 0.6) * o.gain * fl) * o.solma, true);
    }
    isik.bitir();
  }

  /** Gece perdesi: sis bulutları → kenar karartması → yapı ışıklarının çevresindeki sıcak hava. Saydam zemine, tek pakette. */
  _perde(time, n, lightA, zoom) {
    const S = this.scene, T = S.textures, { isik, veil, _v: v, _src: src } = this;
    const kx = veil.width / v.width, ky = veil.height / v.height;
    isik.basla(veil, 0);
    if (isik.h) { const gl = S.renderer.gl; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } else veil.clear();
    const nA = smooth(n), open = 1 - nA, t = time * 0.001;
    // Gece çökerken sis dışarıdan kıyıya toplanır, şafakta genişleyip incelir; zoom yaklaştıkça sürekli incelir (oyunu kapatmaz)
    const adet = Math.min(this._sis.length, S.power?.q?.fogSprites ?? 24), sis = this._sis;
    const zf = 0.62 * nA * (1 - 0.65 * Math.min(1, Math.max(0, (zoom - 0.10) / 0.45))) * Math.min(1.35, Math.sqrt(sis.length / Math.max(1, adet)));
    for (let i = 0; i < sis.length; i++) {
      const f = sis[i];
      if ((f.no * adet) % sis.length >= adet) continue;           // az bulutta da halka eşit aralıklı kalır
      const a = Math.min(0.75, zf * f.w * (0.88 + 0.12 * Math.sin(t * 0.21 + f.ph)));
      const frame = a > 0.004 ? T.getFrame(f.key) : null;
      if (!frame) continue;
      const r = f.rr * (1 + (f.inner ? 0.6 : 0.32) * open) + 0.012 * Math.sin(t * 0.13 + f.ph), th = f.th + f.om * t;
      const sc = f.sc * (1 + 0.45 * open) * (0.97 + 0.03 * Math.sin(t * 0.17 + f.ph * 1.7)), hw = 256 * sc, hh = 118 * sc;
      const x = S.tacticalW * (0.5 + Math.cos(th) * r), y = S.tacticalH * (0.5 + Math.sin(th) * r);
      if (x + hw < v.x || x - hw > v.right || y + hh * 1.3 < v.y || y - hh * 1.3 > v.bottom) continue;
      isik.damga(frame, (x - v.x) * kx, (y - v.y) * ky, hw * kx * f.ayna, hh * ky, 1, 0.06 * f.ayna * Math.sin(t * 0.05 + f.ph), 0xffffff, a, false);
    }
    isik.damga(T.getFrame('dn_vign'), veil.width * 0.5, veil.height * 0.5, veil.width * 0.5, veil.height * 0.5, 1, 0, 0xffffff, 0.85 * nA, false);
    if (USE_HAZE) {
      const doku = T.getFrame('dn_light');
      for (let i = 0, li = 0; i < src.n && li < 24; i++) {
        const o = src.a[i];
        if (o.kind !== 'struct') continue;                          // atlı kümelerinde yok: göze batan hale olmaz
        isik.damga(doku, (o.x - v.x) * kx, (o.y - o.r * 0.1 - v.y) * ky, o.r * 0.5 * kx, o.r * 0.38 * ky, 1, 0, 0xffffff, lightA * 0.045 * o.solma, true);
        li++;
      }
    }
    isik.bitir();
  }

  /** Işık haritası alanına r payıyla değiyor mu */
  _inView(x, y, r) {
    const v = this._v;
    return x > v.x - r && x < v.right + r && y > v.y - r && y < v.bottom + r;
  }

  _hideTorches() {
    if (!this.flames.size) return;
    for (const [id, t] of this.flames) {
      if (!this.scene.unitSprites?.has(id)) { t.torch.destroy(); t.halo.destroy(); this.flames.delete(id); }   // ölen atlının meşalesi gündüz de bırakılır
      else if (t.torch.visible) { t.torch.setVisible(false); t.halo.setVisible(false); }
    }
  }

  /** Blender'dan çıkarılan el konumu, kare adıyla bir kez çözülür (yoksa null) */
  _elKonumu(ad) {
    const m = this._eller || (this._eller = new Map());
    let e = m.get(ad);
    if (e === undefined) m.set(ad, e = this._hand?.[FACE[ad[0]]]?.[ad.slice(2)] || null);
    return e;
  }

  /** Atlı meşaleleri: Blender meşalesi, Blender'dan çıkarılan kare kare el izine kilitli. Işık noktalarını _birim'e yazar. */
  _updateKnightTorches(time, dtSec, n, lightA) {
    const S = this.scene, birim = this._birim;
    birim.n = 0;
    const flameA = smooth((n - 0.05) / 0.4);
    const th = store.manifest?.fx?.torch_held;
    const useHeld = !!th && S.textures.exists('torch_held');
    if (this._hand === undefined) this._hand = S.cache?.json?.get?.('knight_hand')?.knight || null;
    if (!S.unitSprites) return;
    let sahipli = 0;
    for (const u of S.unitSprites.values()) {
      if (u.kind !== 'knight') continue;
      const vis = flameA > 0.01 && u.spr?.visible && u.hp > 0;      // görünürlüğü sahne ekrana göre ayıklar
      let t = this.flames.get(u.id);
      if (t) sahipli++;
      if (!vis) {
        if (t?.torch.visible) { t.torch.setVisible(false); t.halo.setVisible(false); }
        continue;
      }
      if (!t || !t.torch.active) {
        const torch = useHeld
          ? S.add.image(0, 0, 'torch_held', 't_0').setOrigin(th.ax / th.fw, th.ay / th.fh)
          : S.add.image(0, 0, 'dn_torch', 0).setOrigin(0.5, TORCH_GRIP_Y);
        const halo = S.add.image(0, 0, 'dn_light').setBlendMode(Phaser.BlendModes.ADD);
        if (!t) sahipli++;
        t = { torch, halo, frame: Math.floor(Math.random() * 20), ft: Math.random(), anim: '', kosar: false };
        this.flames.set(u.id, t);
      }
      if (u.disi) {                                                 // ekranın dışında: yalnız ışığı içeri düşebilir
        if (t.torch.visible) { t.torch.setVisible(false); t.halo.setVisible(false); }
        if (lightA > 0.002) birim.ekle(u.curX, u.curY + 6, 270);
        continue;
      }
      const sc = u.spr.scaleY || 0.625;
      const side = u.flip ? -1 : 1;
      // Kare kare el konumu (Blender izdüşümü); yoksa yön başına sabit ofset
      const fname = u.spr.frame?.name, hp = typeof fname === 'string' ? this._elKonumu(fname) : null;
      const off = hp || HAND_OFFSETS[u.face] || HAND_OFFSETS.front;
      const hx = u.curX + side * off[0] * sc, hy = u.curY + off[1] * sc;
      const front = hp ? hp[2] === 1 : !(u.face === 'up' || u.face === 'back');
      if (t.anim !== u.animKey) { t.anim = u.animKey; t.kosar = !!u.animKey && (u.animKey.includes('_run_') || u.animKey.includes('_walk_')); }
      const lean = t.kosar ? -side * 0.14 : side * 0.04 * Math.sin(time * 0.003 + u.id);
      t.ft += dtSec * (18 + (u.id % 5));
      if (t.ft >= 1) {
        const k = Math.floor(t.ft);
        t.frame = (t.frame + k) % (useHeld ? 20 : TORCH_FRAMES); t.ft -= k;
        t.torch.setFrame(useHeld ? HELD_FRAMES[t.frame] : t.frame);
      }
      const tsc = useHeld ? 1 / th.k : sc * 0.86;
      t.torch.setPosition(hx, hy).setScale(tsc).setRotation(lean)
        .setDepth(u.spr.depth + (front ? 0.2 : -0.2)).setAlpha(flameA).setVisible(true);
      const flameH = useHeld ? (th.ay - th.flameY) * tsc : TORCH_FLAME_H * tsc;
      const fx = hx + Math.sin(lean) * flameH, fy = hy - Math.cos(lean) * flameH;
      // Alevin hemen çevresinde küçük, kısık sıcak hale (ışığın asıl etkisi ışık haritasında)
      t.halo.setPosition(fx, fy).setScale(0.16 * (0.92 + 0.08 * Math.sin(time * 0.021 + u.id)))
        .setDepth(t.torch.depth + 0.01).setAlpha(flameA * 0.10).setVisible(USE_HAZE && S.cameras.main.zoom >= HALE_MIN_ZOOM);
      if (lightA > 0.002) birim.ekle(fx, u.curY + 6, 270);
    }
    if (this.flames.size > sahipli) for (const [id, t] of this.flames) if (!S.unitSprites.has(id)) { t.torch.destroy(); t.halo.destroy(); this.flames.delete(id); }
  }

  destroy() {
    for (const t of this.flames.values()) { t.torch.destroy(); t.halo.destroy(); }
    this.flames.clear();
    this.scene.events.off('addedtoscene', this._onEklendi);
    this._ton.length = this._yeni.length = 0;
    this._ucJob = null;
    this.lm?.destroy();
    this.veil?.destroy();
  }
}
