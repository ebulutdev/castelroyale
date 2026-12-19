// Kule İttifakı — Gece / Gündüz döngüsü ve meşale ışıklandırması
//
// • Her mevsimde bir gece yaşanır. Gece penceresi, mevsim çapraz geçişinin (harita karosu blend'i) DIŞINDA
//   seçilir; böylece gece katmanı tek bir Blender gece render'ı ('<mevsim>_n', ay ışıklı) ile örtülür.
// • Zemin: gündüz Blender render'ı → gece Blender render'ı yumuşak çapraz geçiş (mapTiles.js 'n' katmanı).
// • Sahne geneli: tüm dünya (birlik, bina, sis, bulut) tek bir MULTIPLY renk katmanıyla loşlaşır;
//   alacakaranlık ve şafakta sıcak altın/kızıl ton, gece soğuk ay mavisi.
// • Meşaleler: ışık havuzları dst·(1 + ışık) karışımıyla çizilir. Yani ışık düz turuncu boya değildir;
//   alttaki render'ın kabartmasını, çim dokusunu ve gölgelerini çarpanla aydınlatır (gerçekçi yansıma).
// • Atlı birliklerin elinde gece meşalesi; savunma kuleleri, kale ve kamp meşaleleri etrafı aydınlatır.
// • Alınmamış (sahipsiz) bölgeler gece daha karanlık gösterilir.

import { store, IS_MOBILE } from './store.js';

const WORLD_SCALE = 5;
const OVERLAY_DEPTH = 4880;   // birlik/yapı/sis/bulutların üstü, oyun içi arayüzün (≥4990) altı
const LIGHT_DEPTH = 4885;
const FLAME_DEPTH = 4890;
const UNCLAIMED_DEPTH = 3.95; // zemin karolarının hemen üstü, sınır çizgilerinin altı
// Mobilde ekran dolum hızı (fill-rate) sınırlı: daha az ışık havuzu, hava parıltısı yok
const MAX_LIGHTS = IS_MOBILE ? 16 : 72;
const USE_HAZE = !IS_MOBILE;

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

/** Mevsim ilerlemesinden (0..1) gece oranı: alacakaranlık → gece → şafak */
export function nightFromSeason(season, p) {
  // Mevsim çapraz geçişi ilk 3 mevsimde p>0.42'de başlar; kışta p<0.65'te biter.
  // Gece pencereleri bu aralıkların dışında kalır (gece karosu tek mevsim).
  const win = season === 'winter'
    ? { d0: 0.67, d1: 0.75, n1: 0.89, e1: 0.985 }
    : { d0: 0.04, d1: 0.12, n1: 0.29, e1: 0.39 };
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
  const stops = [
    [0.00, [255, 200, 132], 0.70],
    [0.10, [255, 186, 112], 0.60],
    [0.24, [255, 162, 86], 0.43],
    [0.42, [244, 134, 64], 0.26],
    [0.62, [222, 106, 46], 0.12],
    [0.82, [200, 86, 36], 0.04],
    [1.00, [180, 70, 30], 0.0],
  ];
  for (const [o, [r, gg, b], a] of stops) g.addColorStop(o, `rgba(${r},${gg},${b},${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  scene.textures.addCanvas('dn_light', c);
}

function makeFlameTexture(scene) {
  if (scene.textures.exists('dn_flame')) return;
  const W = 32, H = 64;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // Sap (koyu ahşap)
  ctx.fillStyle = 'rgba(70,44,24,1)';
  ctx.fillRect(W / 2 - 1.5, H * 0.56, 3, H * 0.44);
  // Alev: damla biçimli, iç sarı-beyaz çekirdek
  const flame = (scale, col) => {
    ctx.beginPath();
    const cx = W / 2, base = H * 0.60, top = H * (0.60 - 0.52 * scale), wR = 9 * scale;
    ctx.moveTo(cx, top);
    ctx.bezierCurveTo(cx + wR * 0.6, base - (base - top) * 0.55, cx + wR, base - 4, cx, base);
    ctx.bezierCurveTo(cx - wR, base - 4, cx - wR * 0.6, base - (base - top) * 0.55, cx, top);
    ctx.fillStyle = col;
    ctx.fill();
  };
  flame(1.0, 'rgba(232,84,22,0.92)');
  flame(0.74, 'rgba(255,160,40,0.96)');
  flame(0.46, 'rgba(255,236,170,1)');
  scene.textures.addCanvas('dn_flame', c);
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
    makeFlameTexture(scene);

    const r = scene.renderer;
    if (r && r.gl && typeof r.addBlendMode === 'function') {
      const gl = r.gl;
      // sonuç = ışık·hedef + hedef = hedef·(1 + ışık): alttaki render'ın kabartmasını çarpanla aydınlatır
      this._blendIdx = r.addBlendMode([gl.DST_COLOR, gl.ONE], gl.FUNC_ADD);
    }

    this.overlay = scene.add.rectangle(0, 0, 16, 16, 0xffffff, 1)
      .setOrigin(0, 0).setDepth(OVERLAY_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    this.unclaimedGfx = scene.add.graphics().setDepth(UNCLAIMED_DEPTH).setVisible(false);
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

  _overlayColor(hasNightTiles) {
    const n = this.night, d = this.dusk;
    // Gece render'ı zaten ay ışıklı ve koyu: sahne çarpanı daha hafif; yoksa gündüz render'ı daha çok karartılır
    const N = hasNightTiles ? [0.60, 0.66, 0.86] : [0.34, 0.40, 0.64];
    const D = [1.0, 0.76, 0.56];
    const ch = (i) => lerp(1, N[i], n) * lerp(1, D[i], d * 0.6);
    const to255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    return (to255(ch(0)) << 16) | (to255(ch(1)) << 8) | to255(ch(2));
  }

  _redrawUnclaimed() {
    const S = this.scene;
    const c = store.continent;
    const owners = store.zoneOwners || [];
    const sig = `${owners.join(',')}|${c?.zones?.length || 0}`;
    if (sig === this._unclaimedSig) return;
    this._unclaimedSig = sig;
    const g = this.unclaimedGfx;
    g.clear();
    if (!c?.zones) return;
    for (let zi = 0; zi < c.zones.length; zi++) {
      const z = c.zones[zi];
      if (!z?.poly || z.poly.length < 3) continue;
      if (owners[zi] !== null && owners[zi] !== undefined) continue;
      g.fillStyle(0x02050c, 1);
      g.beginPath();
      g.moveTo(z.poly[0][0] * WORLD_SCALE, z.poly[0][1] * WORLD_SCALE);
      for (let i = 1; i < z.poly.length; i++) g.lineTo(z.poly[i][0] * WORLD_SCALE, z.poly[i][1] * WORLD_SCALE);
      g.closePath();
      g.fillPath();
    }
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
  update(time, dtSec, mapSeason) {
    const S = this.scene;
    const cam = S.cameras.main;
    const n = this.night;
    const hasNight = this.hasNightTiles(mapSeason);
    const active = n > 0.003 || this.dusk > 0.003;

    // 1) Sahne çarpanı (gece mavisi / alacakaranlık altını)
    if (active) {
      const v = cam.worldView;
      const m = 64 / cam.zoom;
      this.overlay.setPosition(v.x - m, v.y - m).setSize(v.width + 2 * m, v.height + 2 * m)
        .setFillStyle(this._overlayColor(hasNight), 1).setVisible(true);
    } else if (this.overlay.visible) {
      this.overlay.setVisible(false);
    }

    // 2) Sahipsiz bölgeler gece daha karanlık
    if (n > 0.01) {
      this._redrawUnclaimed();
      this.unclaimedGfx.setVisible(true).setAlpha(0.42 * n);
    } else if (this.unclaimedGfx.visible) {
      this.unclaimedGfx.setVisible(false);
    }

    // 3) Işık kaynakları: yapı meşaleleri + atlı meşaleleri
    const lightA = smooth((n - 0.08) / 0.7);
    const v = cam.worldView;
    const pad = 420;
    const inView = (x, y) => x > v.x - pad && x < v.right + pad && y > v.y - pad && y < v.bottom + pad;
    const srcs = [];
    if (lightA > 0.002) {
      for (const tg of S.torchGlows || []) {
        const spr = tg.spr;
        if (!spr?.active || !spr.visible) continue;
        if (!inView(spr.x, spr.y)) continue;
        const big = tg.baseScale >= 1.0;
        srcs.push({ x: spr.x, y: spr.y + 70, r: big ? 700 : 520, ph: tg.phase });
      }
    }

    // Atlı meşaleleri (alev sprite'ı + ışık)
    const flameA = smooth((n - 0.05) / 0.45);
    const seen = new Set();
    if (S.unitSprites) {
      for (const u of S.unitSprites.values()) {
        if (u.kind !== 'knight') continue;
        const vis = flameA > 0.01 && u.spr?.visible && u.hp > 0 && inView(u.curX, u.curY);
        let f = this.flames.get(u.id);
        if (!vis) {
          if (f?.visible) f.setVisible(false);
          continue;
        }
        seen.add(u.id);
        if (!f || !f.active) {
          f = S.add.image(0, 0, 'dn_flame').setOrigin(0.5, 0.86).setDepth(FLAME_DEPTH).setBlendMode(Phaser.BlendModes.SCREEN);
          this.flames.set(u.id, f);
        }
        const h = u.spr.displayHeight || 60;
        const side = u.flip ? -1 : 1;
        const fx = u.curX + side * h * 0.20;
        const fy = u.curY - h * 0.50;
        const fl = 0.86 + 0.10 * Math.sin(time * 0.021 + u.id * 1.7) + 0.06 * Math.sin(time * 0.047 + u.id);
        f.setPosition(fx, fy).setScale(Math.max(0.32, h / 170) * fl, Math.max(0.32, h / 170) * (0.9 + 0.2 * fl))
          .setAlpha(flameA).setVisible(true);
        if (lightA > 0.002) srcs.push({ x: fx, y: fy + h * 0.42, r: 360, ph: u.id * 0.37 });
      }
    }
    for (const [id, f] of this.flames) {
      if (!seen.has(id)) {
        if (!S.unitSprites?.has(id)) { f.destroy(); this.flames.delete(id); }
        else if (f.visible) f.setVisible(false);
      }
    }

    // En yakın MAX_LIGHTS kaynak (ekran merkezine göre)
    if (srcs.length > MAX_LIGHTS) {
      const cx = v.centerX, cy = v.centerY;
      srcs.sort((a, b) => ((a.x - cx) ** 2 + (a.y - cy) ** 2) - ((b.x - cx) ** 2 + (b.y - cy) ** 2));
      srcs.length = MAX_LIGHTS;
    }
    for (let i = 0; i < srcs.length; i++) {
      const s = srcs[i];
      const L = this._light(i);
      const fl = 0.93 + 0.05 * Math.sin(time * 0.013 + s.ph * 3.1) + 0.03 * Math.sin(time * 0.031 + s.ph * 7.3);
      const sc = (s.r * 2 * fl) / 256;
      // İzometrik zemin: ışık havuzu yatayda geniş, dikeyde basık (zemine düşen elips)
      L.boost.setPosition(s.x, s.y).setScale(sc, sc * 0.62).setAlpha(lightA * 0.85 * fl).setVisible(true);
      if (USE_HAZE) L.haze.setPosition(s.x, s.y - s.r * 0.08).setScale(sc * 0.55, sc * 0.42).setAlpha(lightA * 0.06 * fl).setVisible(true);
    }
    for (let i = srcs.length; i < this.lights.length; i++) {
      const L = this.lights[i];
      if (L.boost.visible) { L.boost.setVisible(false); L.haze.setVisible(false); }
    }

    // Yapı meşale alevleri gece daha parlak
    S._torchNightBoost = lightA;
  }

  destroy() {
    for (const f of this.flames.values()) f.destroy();
    this.flames.clear();
    for (const L of this.lights) { L.boost.destroy(); L.haze.destroy(); }
    this.lights = [];
    this.overlay?.destroy();
    this.unclaimedGfx?.destroy();
  }
}
