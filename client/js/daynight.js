// Kule İttifakı — Gece / Gündüz döngüsü ve meşale ışıklandırması
//
// • Maç başına en fazla 3 gece: ilkbahar tamamen gündüzdür; yaz, sonbahar ve kışta birer uzun gece yaşanır. Gece penceresi, mevsim çapraz geçişinin (harita karosu blend'i) DIŞINDA
//   seçilir; böylece gece katmanı tek bir Blender gece render'ı ('<mevsim>_n', ay ışıklı) ile örtülür.
// • Zemin: gündüz Blender render'ı → gece Blender render'ı yumuşak çapraz geçiş (mapTiles.js 'n' katmanı).
// • IŞIK HARİTASI (lightmap): gece ışığı yarım çözünürlüklü tek bir RenderTexture'da toplanır:
//     ortam (ay mavisi / alacakaranlık altını) → sahipsiz bölge karanlığı (bulanık maske) → birlik gölgeleri
//     → sıcak meşale ışıkları (ADD). Doku sahnenin üstüne MULTIPLY ile uygulanır: zemin, birlik, bina, sis
//     hepsi AYNI ışıkla aydınlanır. Işık en fazla gündüz parlaklığına çıkar → üst üste binen ışıklar beyaza yanmaz.
// • Sprite'lar gündüz ışığında render edildiği için gece çarpanı (takım shader'ı uNightMul + diğerlerine ton)
//   onları ay ışıklı gece zeminiyle aynı seviyeye indirir: karanlıkta "parlayan" asker/kamp/kaya kalmaz.
// • Atlı birliklerin elinde gece meşalesi; savunma kuleleri, kale ve kamp meşaleleri etrafı aydınlatır.
// • Alınmamış (sahipsiz) bölgeler gece daha karanlık gösterilir.

import { store, IS_MOBILE } from './store.js';

const WORLD_SCALE = 5;
const OVERLAY_DEPTH = 4880;   // birlik/yapı/sis/bulutların üstü, oyun içi arayüzün (≥4990) altı
const LIGHT_DEPTH = 4885;
const FLAME_DEPTH = 4890;
const UNCLAIMED_DEPTH = 3.95; // zemin karolarının hemen üstü, sınır çizgilerinin altı
// Mobilde ekran dolum hızı (fill-rate) sınırlı: daha az ışık havuzu, hava parıltısı yok
const MAX_LIGHTS = IS_MOBILE ? 24 : 96;
const LM_DIV = IS_MOBILE ? 3 : 2;        // ışık haritası çözünürlük böleni (ekran / LM_DIV)
const MAX_SHADOWS = IS_MOBILE ? 0 : 140; // ışığa göre düşen birlik gölgeleri
// Gece sprite çarpanı ≈ Blender gece zemini / gündüz zemini (soğuk ay ışığı)
const NIGHT_SPRITE_MUL = [0.50, 0.55, 0.72];
// Sprite gece tonu uygulanmayacak dokular (kendi ışığını yayan alev/meşale)
const SELF_LIT = new Set(['torch_held', 'torch_flame', 'dn_torch', 'torch_glow', 'dn_light', 'dn_lm', 'dn_shadow']);
const USE_HAZE = !IS_MOBILE;
// Işık haritası görünümün her yanından bu oranda taşar: kamera bu karede (kaydırma / zoom tween'i / takip)
// ışık haritası konumlandıktan sonra hareket etse bile ekran kenarında karartılmamış parlak şerit kalmaz
const LM_PAD = 0.15;

// Atlı binicinin kılıçsız (dizgin) eli: manifest kaynak px (kare 301×240, ayak çapası 106,169) cinsinden çapaya göre.
// Aynalamada x işareti çevrilir. Değerler unit_knight_* karelerinden ölçüldü.
const HAND_OFFSETS = {
  front: [22, -70],
  back: [15, -72],
  side: [10, -70],
  down: [-19, -66],
  up: [22, -72],
};
const TORCH_FRAMES = 6;
const TORCH_W = 40, TORCH_H = 96;
const TORCH_GRIP_Y = 0.78;          // sapın tutulduğu nokta (dokuda)
const TORCH_FLAME_H = TORCH_H * 0.50; // tutamaktan alev merkezine

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

/** Mevsim ilerlemesinden (0..1) gece oranı: alacakaranlık → gece → şafak */
export function nightFromSeason(season, p) {
  // Maç başına en fazla 3 gece (yaz, sonbahar, kış); ilkbahar hep gündüz.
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
  const ctx = c.getContext('2d');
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
    const ctx = c.getContext('2d');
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
    const ctx = c.getContext('2d');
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
}

/** Sap + demir kafes + bez sargı + 6 kare canlı alev: tek dokuda yatay şerit */
function makeTorchTexture(scene) {
  if (scene.textures.exists('dn_torch')) return;
  const W = TORCH_W, H = TORCH_H, N = TORCH_FRAMES;
  const c = document.createElement('canvas');
  c.width = W * N; c.height = H;
  const ctx = c.getContext('2d');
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
  for (let f = 0; f < N; f++) tex.add(f, 0, f * W, 0, W, H);
}

export class DayNight {
  constructor(scene) {
    this.scene = scene;
    this.night = 0;          // görsel (süzülmüş) gece oranı
    this.dusk = 0;
    this.lights = [];
    this.flames = new Map(); // unit id -> image
    this._unclaimedSig = '';
    this._blendIdx = null;

    makeLightTexture(scene);
    makeTorchTexture(scene);
    makeLightmapTextures(scene);
    this.lm = null;           // ışık haritası RenderTexture (ilk gece karesinde kurulur)
    this._lmW = 0; this._lmH = 0;
    this._tintTick = 0;
    // Gece karosu ağırlığı (0..1): 'gece karosu var/yok' ikili anahtarı yerine süzülür → sahne çarpanı ve
    // sprite tonu ani sıçramaz (gece karosu mevsimi değişince / manifest geç gelince renk patlaması olmaz)
    this.nightTileW = null;

    const r = scene.renderer;
    if (r && r.gl && typeof r.addBlendMode === 'function') {
      const gl = r.gl;
      // sonuç = ışık·hedef + hedef = hedef·(1 + ışık): alttaki render'ın kabartmasını çarpanla aydınlatır
      this._blendIdx = r.addBlendMode([gl.DST_COLOR, gl.ONE], gl.FUNC_ADD);
    }

    this.overlay = scene.add.rectangle(0, 0, 16, 16, 0xffffff, 1)
      .setOrigin(0, 0).setDepth(OVERLAY_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    // Canvas yedeği yoksa ışık haritası WebGL RenderTexture ile kurulur
    this._lmOk = !!(scene.renderer && scene.renderer.gl);
    // Sahipsiz karanlık: bulanıklaştırılmış düşük çözünürlüklü maske (kenarlar geniş ve yumuşak, keskin sınır yok)
    this.unclaimedGfx = null;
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
    return this.night;
  }

  /** Gece zemin katmanı ('<mevsim>_n') mevcut mu? */
  hasNightTiles(season) {
    return !!store.continent3d?.nights?.[season];
  }

  _overlayColor(nightTileW) {
    const n = this.night, d = this.dusk;
    // Gece render'ı zaten ay ışıklı ve koyu: sahne çarpanı daha hafif; yoksa gündüz render'ı daha çok karartılır.
    // İki durum arası ağırlıkla karışır (ikili anahtar yok → ani parlama/kararma yok)
    const NN = [0.60, 0.66, 0.86], ND = [0.34, 0.40, 0.64];
    const D = [1.0, 0.76, 0.56];
    const ch = (i) => lerp(1, lerp(ND[i], NN[i], nightTileW), n) * lerp(1, D[i], d * 0.6);
    const to255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    return (to255(ch(0)) << 16) | (to255(ch(1)) << 8) | to255(ch(2));
  }

  _redrawUnclaimed() {
    const S = this.scene;
    const c = store.continent;
    const owners = store.zoneOwners || [];
    const sig = `${owners.join(',')}|${c?.zones?.length || 0}`;
    if (sig === this._unclaimedSig && this.unclaimedGfx) return;
    this._unclaimedSig = sig;
    if (!c?.zones?.length) return;
    // Dünya sınırları (bölge çokgenlerinden)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const z of c.zones) for (const [x, y] of z?.poly || []) {
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
    }
    const PAD = 120; // kıta birimi: kıyı dışına taşan yumuşak kenar için pay
    x0 -= PAD; y0 -= PAD; x1 += PAD; y1 += PAD;
    // 1 doku pikseli = UNIT kıta birimi (5 dünya px · UNIT). Düşük çözünürlük + bulanıklık = geniş yumuşak geçiş
    const UNIT = 6;
    const w = Math.ceil((x1 - x0) / UNIT), hgt = Math.ceil((y1 - y0) / UNIT);
    const BLUR = 13; // doku pikseli ≈ 390 dünya px yumuşak kenar
    let tex = S.textures.exists('dn_unclaimed') ? S.textures.get('dn_unclaimed') : null;
    if (tex && (tex.width !== w || tex.height !== hgt)) { S.textures.remove('dn_unclaimed'); tex = null; }
    if (!tex) tex = S.textures.createCanvas('dn_unclaimed', w, hgt);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, w, hgt);
    // Çokgenleri ayrı bir kanvasa çiz, sonra bulanık kopyala
    const src = this._ucSrc || (this._ucSrc = document.createElement('canvas'));
    src.width = w; src.height = hgt;
    const sc = src.getContext('2d');
    sc.clearRect(0, 0, w, hgt);
    // Saf siyah yerine derin gece laciverti: ışık haritası çarpanında sahipsiz topraklar kara delik değil,
    // ay ışığı altında soluk mavi-gri kalır (üstünde sis tülleri süzülür)
    sc.fillStyle = '#0c1630';
    for (let zi = 0; zi < c.zones.length; zi++) {
      const z = c.zones[zi];
      if (!z?.poly || z.poly.length < 3) continue;
      if (owners[zi] !== null && owners[zi] !== undefined) continue;
      sc.beginPath();
      sc.moveTo((z.poly[0][0] - x0) / UNIT, (z.poly[0][1] - y0) / UNIT);
      for (let i = 1; i < z.poly.length; i++) sc.lineTo((z.poly[i][0] - x0) / UNIT, (z.poly[i][1] - y0) / UNIT);
      sc.closePath();
      sc.fill();
    }
    if ('filter' in ctx) {
      ctx.filter = `blur(${BLUR}px)`;
      ctx.drawImage(src, 0, 0);
      ctx.filter = 'none';
    } else {
      // filter desteklemeyen tarayıcı: küçült-büyüt (bilinear) ile yaklaşık bulanıklık
      const tiny = document.createElement('canvas');
      tiny.width = Math.max(1, Math.round(w / 8)); tiny.height = Math.max(1, Math.round(hgt / 8));
      const tc = tiny.getContext('2d');
      tc.imageSmoothingEnabled = true;
      tc.drawImage(src, 0, 0, tiny.width, tiny.height);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tiny, 0, 0, w, hgt);
    }
    // Siyah yerine çok koyu gece laciverti (zifiri ama ölü siyah değil)
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#01030a';
    ctx.fillRect(0, 0, w, hgt);
    ctx.globalCompositeOperation = 'source-over';
    tex.refresh();
    if (!this.unclaimedGfx) {
      this.unclaimedGfx = S.add.image(0, 0, 'dn_unclaimed').setOrigin(0, 0).setDepth(UNCLAIMED_DEPTH).setVisible(false);
    } else {
      this.unclaimedGfx.setTexture('dn_unclaimed');
    }
    this.unclaimedGfx.setPosition(x0 * WORLD_SCALE, y0 * WORLD_SCALE)
      .setDisplaySize((x1 - x0) * WORLD_SCALE, (y1 - y0) * WORLD_SCALE);
    this._uc = { x: x0 * WORLD_SCALE, y: y0 * WORLD_SCALE, w: (x1 - x0) * WORLD_SCALE, h: (y1 - y0) * WORLD_SCALE, tw: w, th: hgt };
  }

  _light(i) {
    let L = this.lights[i];
    if (!L) {
      const S = this.scene;
      const boost = S.add.image(0, 0, 'dn_light').setDepth(LIGHT_DEPTH).setVisible(false);
      if (this._blendIdx !== null) boost.setBlendMode(this._blendIdx);
      else boost.setBlendMode(Phaser.BlendModes.ADD);
      // Hafif havadaki sıcak ışıma (ADD): ışık kaynağının çevresindeki ince duman/hava parlaması
      const haze = S.add.image(0, 0, 'dn_light').setDepth(LIGHT_DEPTH + 1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      L = { boost, haze };
      this.lights[i] = L;
    }
    return L;
  }

  /**
   * @param time   ms
   * @param dtSec  saniye
   * @param mapSeason gece katmanı için etkin harita mevsimi
   */
  /** Işık haritası RenderTexture'ını ekran boyutuna göre kur / yeniden boyutlandır */
  _ensureLightmap(cam) {
    const W = Math.max(64, Math.ceil((cam.width * (1 + 2 * LM_PAD)) / LM_DIV));
    const H = Math.max(64, Math.ceil((cam.height * (1 + 2 * LM_PAD)) / LM_DIV));
    if (this.lm && this._lmW === W && this._lmH === H) return this.lm;
    if (this.lm) this.lm.destroy();
    this.lm = this.scene.add.renderTexture(0, 0, W, H).setOrigin(0, 0)
      .setDepth(OVERLAY_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    this._lmW = W; this._lmH = H;
    return this.lm;
  }

  /** Gece tonu uygulanabilecek nesne mi (zemin/arayüz, takım shader'ı, ADD hale ve kendi ışığını yayanlar hariç) */
  _nightTintable(o) {
    if ((o.type !== 'Image' && o.type !== 'Sprite') || !o.setTint || !o.active) return false;
    if (o.depth < 4 || o.depth >= OVERLAY_DEPTH) return false;               // zemin karoları / arayüz
    if (o.pipeline?.name === 'TeamColor') return false;                       // uniform ile
    if (o.blendMode !== 0 && o.blendMode !== Phaser.BlendModes.NORMAL) return false; // ADD haleler
    return !SELF_LIT.has(o.texture?.key);
  }

  /**
   * Sprite'lara gece çarpanı: takım shader'ı uniform ile, diğerleri (kurt, tarafsız kamp, kaya, dekor) ton ile.
   * Tonu yönetilen nesneler bir kümede tutulur ve HER karede denetlenir: başka bir sistem (kurt ini her senkronda
   * setTint, çimen öbeği iklim tonu, hasar parlaması) tonu gündüz değerine yazarsa aynı karede yeniden karartılır.
   * Eskiden yalnız her 12 karede bir taranıyordu → gece bu nesneler 11 kare parlak / 1 kare karanlık yanıp sönüyordu.
   */
  _applySpriteNight(mul) {
    const S = this.scene;
    const pipe = S.game?.renderer?.pipelines?.get?.('TeamColor');
    if (pipe?.nightMul) { pipe.nightMul[0] = mul[0]; pipe.nightMul[1] = mul[1]; pipe.nightMul[2] = mul[2]; }
    const mr = mul[0], mg = mul[1], mb = mul[2];
    const isDay = mr > 0.995 && mg > 0.995 && mb > 0.995;
    const managed = this._nmSet || (this._nmSet = new Set());
    if (isDay && !managed.size) return;
    // Tam tarama (yeni nesneleri yakalamak için) her 12 karede bir; arada yalnız yönetilen küme
    // Sahneye yeni nesne eklendiyse (birlik doğdu, yapı/ini kuruldu) aynı karede tara: gece yeni gelen sprite
    // 12 kareye kadar gündüz parlaklığında görünüp sonra kararıyordu
    const nChildren = S.children.list.length;
    const grew = nChildren !== this._nmChildN;
    this._nmChildN = nChildren;
    const fullScan = !isDay && (grew || (++this._tintTick % 12) === 0 || this._tintKey === undefined);
    this._tintKey = 1;
    const apply = (o) => {
      const cur = o.tintTopLeft;
      // Başka bir sistem tonu değiştirdiyse (hasar parlaması, seçim, iklim) onu yeni taban kabul et
      if (o._nmApplied !== undefined && cur !== o._nmApplied) o._nmBase = cur;
      if (o._nmBase === undefined) o._nmBase = cur;
      const b = o._nmBase;
      if (isDay) {
        // Gündüze dönüş: tabanı birebir geri yükle (çarpanın son kırıntısı tonda kalmasın)
        if (cur !== b) o.setTint(b);
        o._nmApplied = undefined; o._nmBase = undefined;
        managed.delete(o);
        return;
      }
      const t = (Math.round(((b >> 16) & 255) * mr) << 16) | (Math.round(((b >> 8) & 255) * mg) << 8) | Math.round((b & 255) * mb);
      if (t !== cur) o.setTint(t);
      o._nmApplied = t;
      managed.add(o);
    };
    for (const o of managed) {
      if (!o.scene || !o.active) { managed.delete(o); continue; }
      if (!this._nightTintable(o)) {
        // Artık uygun değil (ADD'e geçti, arayüz derinliğine çıktı): tonunu geri ver, yönetimden çıkar
        if (o._nmBase !== undefined && o.tintTopLeft === o._nmApplied) o.setTint(o._nmBase);
        o._nmApplied = undefined; o._nmBase = undefined;
        managed.delete(o);
        continue;
      }
      apply(o);
    }
    if (fullScan) {
      for (const o of S.children.list) {
        if (managed.has(o) || !this._nightTintable(o)) continue;
        apply(o);
      }
    }
  }

  /**
   * @param time   ms
   * @param dtSec  saniye
   * @param mapSeason gece katmanı için etkin harita mevsimi
   */
  update(time, dtSec, mapSeason) {
    const S = this.scene;
    const cam = S.cameras.main;
    const n = this.night;
    const hasNight = this.hasNightTiles(mapSeason);
    // Gece karosu ağırlığını süz (ilk karede anında otur; sonra ~0.8 sn zaman sabiti)
    const wT = hasNight ? 1 : 0;
    if (this.nightTileW === null) this.nightTileW = wT;
    else {
      this.nightTileW += (wT - this.nightTileW) * (1 - Math.exp(-Math.max(0, dtSec) / 0.8));
      if (Math.abs(wT - this.nightTileW) < 0.002) this.nightTileW = wT;
    }
    const ntw = this.nightTileW;
    const active = n > 0.003 || this.dusk > 0.003;
    const v0 = cam.worldView;
    // Taşmalı ışık haritası alanı (bkz. LM_PAD)
    const v = {
      x: v0.x - v0.width * LM_PAD, y: v0.y - v0.height * LM_PAD,
      width: v0.width * (1 + 2 * LM_PAD), height: v0.height * (1 + 2 * LM_PAD),
      centerX: v0.centerX, centerY: v0.centerY,
    };
    v.right = v.x + v.width; v.bottom = v.y + v.height;

    // 0) Sprite gece çarpanı (gece zemini zaten karanlık render edildi; sprite'lar ona eşitlenir)
    const sm = n * ntw;
    const spriteMul = NIGHT_SPRITE_MUL.map((c) => lerp(1, c, sm));
    // Okyanus gündüz dokusuyla çizilir (gece karosu yok): kara ile aynı oranda kararması için sahne bu çarpanı kullanır
    this.spriteMul = spriteMul;
    this._applySpriteNight(spriteMul);

    // Çekişmeli bölge vurgusu gece katmanının üstünde çizilir: gece onu da kıs
    if (S.overlayGfx) S.overlayGfx.setAlpha(1 - 0.62 * n);

    // Eski ayrı katmanlar kapalı (her şey ışık haritasında)
    if (this.overlay.visible) this.overlay.setVisible(false);
    if (this.unclaimedGfx?.visible) this.unclaimedGfx.setVisible(false);

    if (!active || !this._lmOk) {
      if (this.lm?.visible) this.lm.setVisible(false);
      this._hideTorches();
      S._torchNightBoost = 0;
      return;
    }

    // 1) Işık kaynaklarını topla
    const lightA = smooth((n - 0.06) / 0.6);
    const pad = 480;
    const inView = (x, y) => x > v.x - pad && x < v.right + pad && y > v.y - pad && y < v.bottom + pad;
    const srcs = [];
    const structLights = [];
    const topLights = [];
    if (lightA > 0.002) {
      for (const tg of S.torchGlows || []) {
        const spr = tg.spr;
        if (!spr?.active || !spr.visible) continue;
        if (tg.small) {
          if (tg.pool && inView(tg.pool.x, tg.pool.y)) structLights.push({ x: tg.pool.x, y: tg.pool.y, r: tg.pool.r });
          if (tg.top && inView(tg.top.x, tg.top.y)) topLights.push({ x: tg.top.x, y: tg.top.y, r: 190 });
          continue;
        }
        if (!inView(spr.x, spr.y)) continue;
        const big = tg.baseScale >= 1.0;
        structLights.push({ x: spr.x, y: spr.y + 60, r: big ? 760 : 560 });
      }
    }
    const unitLights = this._updateKnightTorches(time, dtSec, n, lightA, inView);

    const cluster = (list, mergeR, baseR, maxR, kind) => {
      const arr = list.map((L) => ({ x: L.x, y: L.y, r: L.r || baseR, n: 1 }));
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        if (!a.n) continue;
        for (let j = i + 1; j < arr.length; j++) {
          const b = arr[j];
          if (!b.n) continue;
          if ((a.x - b.x) ** 2 + ((a.y - b.y) * 1.4) ** 2 < mergeR * mergeR) {
            const tn = a.n + b.n;
            a.x = (a.x * a.n + b.x * b.n) / tn; a.y = (a.y * a.n + b.y * b.n) / tn;
            a.r = Math.max(a.r, b.r); a.n = tn; b.n = 0;
          }
        }
      }
      for (const c of arr) {
        if (!c.n) continue;
        const r = Math.min(maxR, c.r * (1 + 0.38 * Math.sqrt(c.n - 1)));
        srcs.push({ x: c.x, y: c.y, r, ph: (c.x + c.y) * 0.001, gain: Math.min(1.15, 0.85 + 0.1 * Math.sqrt(c.n)), kind });
      }
    };
    if (unitLights.length) cluster(unitLights.length > 400 ? unitLights.slice(0, 400) : unitLights, 150, 270, 620, 'unit');
    if (structLights.length) cluster(structLights, 260, 560, 1000, 'struct');
    if (topLights.length) cluster(topLights, 60, 190, 320, 'top');
    if (srcs.length > MAX_LIGHTS) {
      const cx = v.centerX, cy = v.centerY;
      srcs.sort((a, b) => ((a.x - cx) ** 2 + (a.y - cy) ** 2) - ((b.x - cx) ** 2 + (b.y - cy) ** 2));
      srcs.length = MAX_LIGHTS;
    }

    // 2) Işık haritasını çiz
    const lm = this._ensureLightmap(cam);
    const kx = this._lmW / v.width, ky = this._lmH / v.height;
    lm.setPosition(v.x, v.y).setDisplaySize(v.width, v.height).setVisible(true);
    lm.clear();
    lm.fill(this._overlayColor(ntw), 1);

    // 2a) Sahipsiz (ışıksız, sessiz) topraklar: bulanık kenarlı derin karanlık (birlikler dahil her şeyi karartır)
    if (n > 0.01) {
      this._redrawUnclaimed();
      const uc = this._uc;
      if (uc) {
        const dark = Math.min(0.80, 0.80 * smooth(n) + 0.05 * this.dusk);
        lm.stamp('dn_unclaimed', undefined, (uc.x - v.x) * kx, (uc.y - v.y) * ky,
          { originX: 0, originY: 0, scaleX: (uc.w * kx) / uc.tw, scaleY: (uc.h * ky) / uc.th, alpha: dark });
      }
    }

    // 2b) Birlik gölgeleri: en yakın ışığın TERS yönüne uzanan yumuşak temas gölgesi (ışık havuzlarının içinde)
    if (MAX_SHADOWS > 0 && lightA > 0.05 && srcs.length && S.unitSprites) {
      let cnt = 0;
      for (const u of S.unitSprites.values()) {
        if (cnt >= MAX_SHADOWS) break;
        if (!u.spr?.visible || u.hp <= 0 || !inView(u.curX, u.curY)) continue;
        let best = null, bd = Infinity;
        for (const L of srcs) {
          const d2 = (u.curX - L.x) ** 2 + ((u.curY - L.y) * 1.6) ** 2;
          if (d2 < bd) { bd = d2; best = L; }
        }
        if (!best) continue;
        const d = Math.sqrt(bd);
        if (d > best.r * 0.85 || d < 14) continue;
        const w = 1 - d / (best.r * 0.85);
        const dx = (u.curX - best.x) / d, dy = (u.curY - best.y) / d;
        const len = (u.kind === 'knight' ? 60 : 40) * (0.7 + 0.8 * (d / best.r));
        lm.stamp('dn_shadow', undefined, (u.curX + dx * len * 0.5 - v.x) * kx, (u.curY + dy * len * 0.32 - v.y) * ky, {
          scaleX: (len * kx) / 128 * 1.3, scaleY: ((u.kind === 'knight' ? 22 : 15) * ky) / 64 * 1.6,
          angle: Math.atan2(dy * 0.6, dx) * 57.2958, alpha: 0.55 * w * lightA,
        });
        cnt++;
      }
    }

    // 2c) Sıcak meşale ışıkları (ADD): ortamın üstüne eklenir, en fazla gündüz parlaklığına doyar
    // Işık rengi ambiyansa EKLENİR: doygunluğa (beyaz plato, sert kenar) varmaması için orta şiddette, sıcak turuncu
    const warm = (k) => (k === 'unit' ? 0xff8a3a : k === 'top' ? 0xff9a48 : 0xff9442);
    for (const s2 of srcs) {
      const fl = 0.92 + 0.05 * Math.sin(time * 0.013 + s2.ph * 3.1) + 0.03 * Math.sin(time * 0.037 + s2.ph * 7.3);
      const r = s2.r * fl;
      lm.stamp('dn_lm', undefined, (s2.x - v.x) * kx, (s2.y - v.y) * ky, {
        scaleX: (r * 2 * kx) / 256, scaleY: (r * 2 * 0.66 * ky) / 256,
        alpha: Math.min(0.8, lightA * (s2.kind === 'top' ? 0.38 : s2.kind === 'unit' ? 0.52 : 0.6) * s2.gain * fl),
        tint: warm(s2.kind), blendMode: Phaser.BlendModes.ADD,
      });
    }

    // 3) Havada çok hafif sıcak ışıma (yalnız yapı ışıkları; atlı kümelerinde YOK → göze batan hale olmaz)
    let li = 0;
    if (USE_HAZE) {
      for (const s2 of srcs) {
        if (s2.kind !== 'struct' || li >= 24) continue;
        const L = this._light(li++);
        const sc = (s2.r * 2) / 256;
        L.haze.setPosition(s2.x, s2.y - s2.r * 0.1).setScale(sc * 0.5, sc * 0.38).setAlpha(lightA * 0.045).setVisible(true);
        if (L.boost.visible) L.boost.setVisible(false);
      }
    }
    for (let i = li; i < this.lights.length; i++) {
      const L = this.lights[i];
      if (L.haze.visible || L.boost.visible) { L.boost.setVisible(false); L.haze.setVisible(false); }
    }

    S._torchNightBoost = lightA;
  }

  _hideTorches() {
    for (const t of this.flames.values()) if (t.torch.visible) { t.torch.setVisible(false); t.halo.setVisible(false); }
    for (const L of this.lights) { L.boost.setVisible(false); L.haze.setVisible(false); }
  }

  /** Atlı meşaleleri: Blender meşalesi, Blender'dan çıkarılan kare kare el izine kilitli. Işık noktalarını döndürür. */
  _updateKnightTorches(time, dtSec, n, lightA, inView) {
    const S = this.scene;
    const flameA = smooth((n - 0.05) / 0.4);
    const th = store.manifest?.fx?.torch_held;
    const useHeld = !!th && S.textures.exists('torch_held');
    if (this._hand === undefined) this._hand = S.cache?.json?.get?.('knight_hand')?.knight || null;
    const HAND = this._hand;
    const FACE = { f: 'front', b: 'back', s: 'side', d: 'down', u: 'up' };
    const seen = new Set();
    const lights = [];
    if (!S.unitSprites) return lights;
    for (const u of S.unitSprites.values()) {
      if (u.kind !== 'knight') continue;
      const vis = flameA > 0.01 && u.spr?.visible && u.hp > 0 && inView(u.curX, u.curY);
      let t = this.flames.get(u.id);
      if (!vis) {
        if (t?.torch.visible) { t.torch.setVisible(false); t.halo.setVisible(false); }
        continue;
      }
      seen.add(u.id);
      if (!t || !t.torch.active) {
        const torch = useHeld
          ? S.add.image(0, 0, 'torch_held', 't_0').setOrigin(th.ax / th.fw, th.ay / th.fh)
          : S.add.image(0, 0, 'dn_torch', 0).setOrigin(0.5, TORCH_GRIP_Y);
        const halo = S.add.image(0, 0, 'dn_light').setBlendMode(Phaser.BlendModes.ADD);
        t = { torch, halo, frame: Math.floor(Math.random() * 20), ft: Math.random(), held: useHeld };
        this.flames.set(u.id, t);
      }
      const sc = u.spr.scaleY || 0.625;
      const side = u.flip ? -1 : 1;
      // Kare kare el konumu (Blender izdüşümü); yoksa yön başına sabit ofset
      let hx, hy, front = !(u.face === 'up' || u.face === 'back');
      const fname = u.spr.frame?.name;
      const hp = HAND && typeof fname === 'string' ? HAND[FACE[fname[0]]]?.[fname.slice(2)] : null;
      if (hp) {
        hx = u.curX + side * hp[0] * sc;
        hy = u.curY + hp[1] * sc;
        front = hp[2] === 1;
      } else {
        const off = HAND_OFFSETS[u.face] || HAND_OFFSETS.front;
        hx = u.curX + side * off[0] * sc;
        hy = u.curY + off[1] * sc;
      }
      const moving = u.animKey?.includes('_run_') || u.animKey?.includes('_walk_');
      const lean = moving ? -side * 0.14 : side * 0.04 * Math.sin(time * 0.003 + u.id);
      const fps = 18 + (u.id % 5);
      t.ft += dtSec * fps;
      const nf = useHeld ? 20 : TORCH_FRAMES;
      if (t.ft >= 1) { t.frame = (t.frame + Math.floor(t.ft)) % nf; t.ft -= Math.floor(t.ft); t.torch.setFrame(useHeld ? `t_${t.frame}` : t.frame); }
      const tsc = useHeld ? 1 / th.k : sc * 0.86;
      t.torch.setPosition(hx, hy).setScale(tsc).setRotation(lean)
        .setDepth(u.spr.depth + (front ? 0.2 : -0.2)).setAlpha(flameA).setVisible(true);
      const flameH = useHeld ? (th.ay - th.flameY) * tsc : TORCH_FLAME_H * tsc;
      const fx = hx + Math.sin(lean) * flameH, fy = hy - Math.cos(lean) * flameH;
      // Alevin hemen çevresinde küçük, kısık sıcak hale (ışığın asıl etkisi ışık haritasında)
      t.halo.setPosition(fx, fy).setScale(0.16 * (0.92 + 0.08 * Math.sin(time * 0.021 + u.id)))
        .setDepth(t.torch.depth + 0.01).setAlpha(flameA * 0.10).setVisible(USE_HAZE);
      if (lightA > 0.002) lights.push({ x: fx, y: u.curY + 6 });
    }
    for (const [id, t] of this.flames) {
      if (!seen.has(id)) {
        if (!S.unitSprites?.has(id)) { t.torch.destroy(); t.halo.destroy(); this.flames.delete(id); }
        else if (t.torch.visible) { t.torch.setVisible(false); t.halo.setVisible(false); }
      }
    }
    return lights;
  }

  destroy() {
    for (const t of this.flames.values()) { t.torch.destroy(); t.halo.destroy(); }
    this.flames.clear();
    for (const L of this.lights) { L.boost.destroy(); L.haze.destroy(); }
    this.lights = [];
    this.overlay?.destroy();
    this.unclaimedGfx?.destroy();
    this.lm?.destroy();
  }
}
