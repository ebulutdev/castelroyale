// Kule İttifakı — Tek-Döngülü GPU WebGL 4 Mevsim Hava & Yumuşak Kar Motoru
// Özellikler:
//   • Tek 512×384 Blender Cycles OptiX atlası ('snow_atlas') → tüm kar, tipi sisi, yağmur, yaprak ve polen = 1 WebGL MultiPipeline draw-call!
//   • İkinci 60Hz requestAnimationFrame döngüsü ve ikinci tam ekran Canvas2D yüklemesi SIFIR!
//   • 3 derinlik katmanlı kamera-bağlı 3B paralaks + kamera ışınlanma koruması (|camDx| > 180 ise paralaks 0).
//   • Sıkı mobil overdraw koruması: tipide en fazla 6 (masaüstü 10) dikey bantlara dağıtılmış yumuşak Cycles sis şeridi.
//   • İkincil kameralar (topCam / split) konteyneri otomatik ignore eder; scale resize'da sınırlar dinamik güncellenir.
import { IS_MOBILE } from './store.js';

const MAX_SNOW = IS_MOBILE ? 92 : 175;
const MAX_WISP = IS_MOBILE ? 6 : 10;
const MAX_RAIN = IS_MOBILE ? 76 : 150;
const MAX_SPLASH = IS_MOBILE ? 18 : 34;
const MAX_LEAF = IS_MOBILE ? 22 : 42;
const MAX_POLLEN = IS_MOBILE ? 18 : 34;

const LEAF_TINTS = [0xd85522, 0xe89228, 0xbc361c, 0xe8bc3e];
const SNOW_FRAMES = ['flake_0', 'flake_1', 'flake_soft', 'flake_bokeh'];

export class GpuWeatherLayer {
  constructor(scene, frostEl = null) {
    this.scene = scene;
    this.frostEl = frostEl || (typeof document !== 'undefined' ? document.getElementById('frostVignette') : null);
    this.w = scene.scale.width || 720;
    this.h = scene.scale.height || 1280;
    this.ready = scene.textures.exists('snow_atlas');

    // İklim durumları
    this.mode = 'clear';
    this.windX = -0.25;
    this.snowDepth = 0;
    this.rainAmt = 0;
    this.stormAmt = 0;
    this.snowAmt = 0;
    this.blizAmt = 0;
    this.leafAmt = 0;
    this.pollenAmt = 0;
    this._syncedOnce = false;
    this._lastFrostStr = '';
    this._containerVisible = false;

    // Kamera 3B paralaks takibi (ışınlanma korumalı)
    this._hasCam = false;
    this._lastCamX = 0;
    this._lastCamY = 0;

    // Tüm hava parçacıkları tek scrollFactor(0) konteynerinde (depth 9500, ikincil kameralarca ignore edilir)
    this.container = scene.add.container(0, 0).setDepth(9500).setScrollFactor(0).setVisible(false);
    this.snowSprites = [];
    this.wispSprites = [];
    this.rainSprites = [];
    this.splashSprites = [];
    this.leafSprites = [];
    this.pollenSprites = [];

    // Sıfır-GC TypedArray fizik havuzları
    this.snLayer = new Uint8Array(MAX_SNOW);
    this.snPhase = new Float32Array(MAX_SNOW);
    this.snScale = new Float32Array(MAX_SNOW);
    this.snSpin = new Float32Array(MAX_SNOW);
    this.snBaseAlpha = new Float32Array(MAX_SNOW);

    this.wsSpd = new Float32Array(MAX_WISP);
    this.wsBand = new Float32Array(MAX_WISP);
    this.wsScaleX = new Float32Array(MAX_WISP);
    this.wsScaleY = new Float32Array(MAX_WISP);

    this.rnZ = new Float32Array(MAX_RAIN);
    this.rnLen = new Float32Array(MAX_RAIN);

    this.spT = new Float32Array(MAX_SPLASH);
    this.spD = new Float32Array(MAX_SPLASH);
    this.spS = new Float32Array(MAX_SPLASH);

    this.lfA = new Float32Array(MAX_LEAF);
    this.lfV = new Float32Array(MAX_LEAF);
    this.lfS = new Float32Array(MAX_LEAF);

    this.plP = new Float32Array(MAX_POLLEN);
    this.plS = new Float32Array(MAX_POLLEN);

    if (this.ready) this._buildPools();

    this._onResize = (gameSize) => {
      if (!gameSize) return;
      this.resize(gameSize.width, gameSize.height);
    };
    scene.scale.on('resize', this._onResize);
  }

  /** İkincil kameraların (topCam / bölünmüş ekran) hava katmanını ikinci kez çizmesini engeller. */
  ignoreOn(cam) {
    if (cam && this.container) cam.ignore(this.container);
  }

  resize(w, h) {
    const nw = Math.max(1, Math.round(w || this.scene.scale.width || 720));
    const nh = Math.max(1, Math.round(h || this.scene.scale.height || 1280));
    if (nw === this.w && nh === this.h) return;
    const sx = nw / Math.max(1, this.w);
    const sy = nh / Math.max(1, this.h);
    this.w = nw;
    this.h = nh;
    // Mevcut parçacıkları yeni tuval sınırlarına orantılı taşı (ekran yarısında kesilme SIFIR!)
    for (const list of [this.snowSprites, this.wispSprites, this.rainSprites, this.splashSprites, this.leafSprites, this.pollenSprites]) {
      for (let i = 0; i < list.length; i++) {
        list[i].x *= sx;
        list[i].y *= sy;
      }
    }
  }

  _buildPools() {
    const W = this.w;
    const H = this.h;
    const add = (frame) => {
      const img = this.scene.add.image(Math.random() * W, Math.random() * H, 'snow_atlas', frame)
        .setVisible(false);
      this.container.add(img);
      return img;
    };

    // 1) 3 derinlik katmanlı Cycles kar & bokeh taneleri
    for (let i = 0; i < MAX_SNOW; i++) {
      const r = Math.random();
      const layer = r < 0.42 ? 0 : (r < 0.84 ? 1 : 2);
      this.snLayer[i] = layer;
      this.snPhase[i] = Math.random() * 6.283;
      const frame = layer === 0
        ? (Math.random() < 0.55 ? 'flake_soft' : 'flake_1')
        : (layer === 1
          ? (Math.random() < 0.55 ? 'flake_0' : 'flake_1')
          : (Math.random() < 0.62 ? 'flake_bokeh' : 'flake_soft'));
      const sc = layer === 0
        ? (0.048 + Math.random() * 0.036)
        : (layer === 1
          ? (0.095 + Math.random() * 0.068)
          : (0.19 + Math.random() * 0.14));
      this.snScale[i] = sc;
      this.snSpin[i] = (Math.random() - 0.5) * (layer === 1 ? 1.55 : 0.75);
      this.snBaseAlpha[i] = layer === 0 ? 0.48 : (layer === 1 ? 0.78 : 0.36);

      const spr = add(frame);
      spr.setScale(sc);
      if (layer === 0) spr.setTint(0xe4f1ff);
      else if (layer === 2) spr.setTint(0xf2f8ff);
      this.snowSprites.push(spr);
    }

    // 2) Hacimsel tipi kar dumanı şeritleri (dikey bantlara yayılmış — mobil overdraw sıkı sınırlı!)
    for (let i = 0; i < MAX_WISP; i++) {
      const frame = (i & 1) ? 'wisp_1' : 'wisp_0';
      const spr = add(frame);
      const bandY = ((i + 0.5) / MAX_WISP) * H;
      spr.y = bandY;
      this.wsBand[i] = (i + 0.5) / MAX_WISP;
      this.wsSpd[i] = 0.75 + Math.random() * 0.55;
      // Orta boy kontrollü şerit: 256×128 dokunun ~0.85..1.18 katı (tam ekran overdraw yapmaz!)
      this.wsScaleX[i] = (IS_MOBILE ? 0.82 : 1.02) + Math.random() * 0.36;
      this.wsScaleY[i] = (IS_MOBILE ? 0.46 : 0.56) + Math.random() * 0.22;
      spr.setScale(this.wsScaleX[i], this.wsScaleY[i]);
      spr.setTint(0xe4f2ff);
      this.wispSprites.push(spr);
    }

    // 3) Yumuşak yağmur damlaları
    for (let i = 0; i < MAX_RAIN; i++) {
      const z = 0.38 + Math.random() * 0.62;
      this.rnZ[i] = z;
      this.rnLen[i] = 0.26 + z * 0.28;
      const spr = add('rain_0');
      spr.setScale(0.11 + z * 0.08, this.rnLen[i]);
      this.rainSprites.push(spr);
    }

    // 4) İzometrik yağmur sıçrama halkaları
    for (let i = 0; i < MAX_SPLASH; i++) {
      this.spT[i] = Math.random();
      this.spD[i] = 0.28 + Math.random() * 0.24;
      this.spS[i] = 0.14 + Math.random() * 0.14;
      const spr = add('splash_0');
      spr.y = (0.14 + Math.random() * 0.76) * H;
      this.splashSprites.push(spr);
    }

    // 5) 3B Sonbahar yaprakları
    for (let i = 0; i < MAX_LEAF; i++) {
      this.lfA[i] = Math.random() * 6.283;
      this.lfV[i] = 0.65 + Math.random() * 0.75;
      this.lfS[i] = 0.085 + Math.random() * 0.075;
      const spr = add('leaf_0');
      spr.setTint(LEAF_TINTS[i % LEAF_TINTS.length]);
      spr.setScale(this.lfS[i]);
      this.leafSprites.push(spr);
    }

    // 6) Yaz altın polen & ateşböcekleri
    for (let i = 0; i < MAX_POLLEN; i++) {
      this.plP[i] = Math.random() * 6.283;
      this.plS[i] = 0.055 + Math.random() * 0.065;
      const spr = add('pollen_0');
      spr.setTint(0xffe696);
      spr.setScale(this.plS[i]);
      this.pollenSprites.push(spr);
    }
  }

  setClimate(cl) {
    if (!cl) return;
    this.mode = cl.weather || 'clear';
    this.windX = cl.windX ?? -0.25;
    this.snowDepth = cl.snow ?? 0;
    // İlk pakette mevcut havayı doğrudan başlat (ör. kışın/tipinin ortasında açılınca gecikme olmasın)
    if (!this._syncedOnce) {
      this._syncedOnce = true;
      const m = this.mode;
      this.rainAmt = (m === 'rain' || m === 'storm') ? 1 : 0;
      this.stormAmt = m === 'storm' ? 1 : 0;
      this.snowAmt = (m === 'snow' || m === 'blizzard') ? 1 : 0;
      this.blizAmt = m === 'blizzard' ? 1 : 0;
      this.leafAmt = m === 'leaves' ? 1 : 0;
      this.pollenAmt = m === 'pollen' ? 1 : 0;
    }
  }

  update(timeMs, dt, opts = null) {
    const k = Math.min(1, dt * 1.45);
    const m = this.mode;
    this.rainAmt   += (((m === 'rain' || m === 'storm') ? 1 : 0) - this.rainAmt) * k;
    this.stormAmt  += ((m === 'storm' ? 1 : 0) - this.stormAmt) * k;
    this.snowAmt   += (((m === 'snow' || m === 'blizzard') ? 1 : 0) - this.snowAmt) * k;
    this.blizAmt   += ((m === 'blizzard' ? 1 : 0) - this.blizAmt) * k;
    this.leafAmt   += ((m === 'leaves' ? 1 : 0) - this.leafAmt) * k;
    this.pollenAmt += ((m === 'pollen' ? 1 : 0) - this.pollenAmt) * k;

    // Kenar buzlanma çerçevesi (yalnız değer değişince DOM'a yaz)
    if (this.frostEl) {
      const frostOp = Math.min(0.62, this.snowDepth * 0.28 + this.blizAmt * 0.34);
      const nextStr = frostOp < 0.01 ? '0' : frostOp.toFixed(2);
      if (nextStr !== this._lastFrostStr) {
        this._lastFrostStr = nextStr;
        this.frostEl.style.opacity = nextStr;
      }
    }

    if (!this.ready) return;

    const anyActive =
      this.rainAmt > 0.015 ||
      this.blizAmt > 0.02 ||
      this.snowAmt > 0.015 ||
      this.leafAmt > 0.015 ||
      this.pollenAmt > 0.015;

    if (!anyActive) {
      if (this._containerVisible) {
        this._containerVisible = false;
        this.container.setVisible(false);
      }
      this._hasCam = false;
      return;
    }
    if (!this._containerVisible) {
      this._containerVisible = true;
      this.container.setVisible(true);
    }

    // Kamera 3B paralaks deltası + zoom-bağımsız tam ekran hizalama + ışınlanma koruması!
    const cam = this.scene.cameras?.main;
    let camDx = 0;
    let camDy = 0;
    if (cam) {
      const z = Math.max(0.1, cam.zoom || 1);
      const cw = cam.width || this.w;
      const ch = cam.height || this.h;
      if (cw !== this.w || ch !== this.h) this.resize(cw, ch);
      // scrollFactor(0) konteyneri kamera yakınlaştırmasından (zoom) bağımsız 1:1 ekran pikseline kilitler
      this.container.setPosition(cw * 0.5 * (1 - 1 / z), ch * 0.5 * (1 - 1 / z));
      this.container.setScale(1 / z);
      if (this._hasCam) {
        camDx = (cam.scrollX - this._lastCamX) * z;
        camDy = (cam.scrollY - this._lastCamY) * z;
        if (Math.abs(camDx) > 180 || Math.abs(camDy) > 180) {
          camDx = 0;
          camDy = 0;
        }
      }
      this._lastCamX = cam.scrollX;
      this._lastCamY = cam.scrollY;
      this._hasCam = true;
    }

    const qScale = opts?.snowScale ?? 1.0;
    const allowWisp = opts?.wispEnabled !== false;
    const W = this.w;
    const H = this.h;
    const t = timeMs * 0.001;
    // Organik çift harmonikli rüzgâr hamlesi (gust)
    const gust = 1.0 + 0.26 * Math.sin(t * 0.62) + 0.12 * Math.sin(t * 1.67);

    // 1) 3 KATMANLI CYCLES KAR & BOKEH (sert çizgi/kare SIFIR!)
    const snActive = this.snowAmt > 0.015
      ? Math.min(MAX_SNOW, Math.round((MAX_SNOW * 0.58 + MAX_SNOW * 0.42 * this.blizAmt) * this.snowAmt * qScale))
      : 0;
    const blizFall = 1.0 + 0.85 * this.blizAmt;
    const blizDrift = 1.0 + 1.05 * this.blizAmt;
    const swayScale = 1.0 - 0.42 * this.blizAmt;
    for (let i = 0; i < MAX_SNOW; i++) {
      const spr = this.snowSprites[i];
      if (i >= snActive) {
        if (spr.visible) spr.setVisible(false);
        continue;
      }
      if (!spr.visible) spr.setVisible(true);
      const layer = this.snLayer[i];
      const par = layer === 0 ? 0.26 : (layer === 1 ? 0.62 : 1.14);
      const fallSpd = (layer === 0 ? 48 : (layer === 1 ? 88 : 136)) * blizFall;
      const driftSpd = this.windX * (layer === 0 ? 44 : (layer === 1 ? 94 : 155)) * blizDrift * gust;
      const sway = Math.sin(t * (1.15 + layer * 0.48) + this.snPhase[i]) * (layer === 0 ? 15 : (layer === 1 ? 28 : 42)) * swayScale;

      let x = spr.x + (driftSpd + sway) * dt - camDx * par;
      let y = spr.y + fallSpd * dt - camDy * par;
      if (y > H + 38) { y = -28; x = Math.random() * W; }
      else if (y < -42) { y += H + 76; }
      if (x < -42) x += W + 84;
      else if (x > W + 42) x -= W + 84;

      spr.x = x;
      spr.y = y;
      spr.rotation += this.snSpin[i] * dt;
      // Tipide orta taneler rüzgârla hafif uzar (kürdan çizgi değil, yumuşak hareket hissi)
      if (layer === 1) {
        const sc = this.snScale[i];
        spr.setScale(sc * (1 + 0.18 * this.blizAmt), sc);
      }
      spr.alpha = this.snBaseAlpha[i] * this.snowAmt;
    }

    // 2) HACİMSEL TİPİ SİS ŞERİTLERİ (dikey bantlara dağıtılmış, sıkı overdraw sınırlı!)
    const wsActive = (allowWisp && this.blizAmt > 0.02)
      ? Math.min(MAX_WISP, Math.max(2, Math.round(MAX_WISP * qScale)))
      : 0;
    const wsBaseSpd = (210 + 145 * Math.abs(this.windX)) * gust;
    const wsDir = Math.sign(this.windX || -1);
    for (let i = 0; i < MAX_WISP; i++) {
      const spr = this.wispSprites[i];
      if (i >= wsActive) {
        if (spr.visible) spr.setVisible(false);
        continue;
      }
      if (!spr.visible) spr.setVisible(true);
      let x = spr.x + wsDir * wsBaseSpd * this.wsSpd[i] * dt - camDx * 0.45;
      const bandY = this.wsBand[i] * H + Math.sin(t * 0.55 + i * 1.9) * 26;
      if (x < -220) x = W + 200;
      else if (x > W + 220) x = -200;
      spr.x = x;
      spr.y = bandY;
      spr.alpha = (IS_MOBILE ? 0.115 : 0.14) * this.blizAmt;
    }

    // 3) YAĞMUR & FIRTINA + SU SIÇRAMA HALKALARI
    const rnActive = this.rainAmt > 0.015
      ? Math.min(MAX_RAIN, Math.round((MAX_RAIN * 0.48 + MAX_RAIN * 0.52 * this.stormAmt) * this.rainAmt * qScale))
      : 0;
    const rWx = this.windX * (210 + 240 * this.stormAmt);
    const rWy = 660 + 340 * this.stormAmt;
    const rainRot = Math.atan2(-rWx, rWy);
    for (let i = 0; i < MAX_RAIN; i++) {
      const spr = this.rainSprites[i];
      if (i >= rnActive) {
        if (spr.visible) spr.setVisible(false);
        continue;
      }
      if (!spr.visible) spr.setVisible(true);
      const z = this.rnZ[i];
      let x = spr.x + rWx * z * dt - camDx * (0.4 + 0.5 * z);
      let y = spr.y + rWy * z * dt - camDy * (0.4 + 0.5 * z);
      if (y > H + 48) { y = -30 - Math.random() * 40; x = Math.random() * (W + 180) - 90; }
      if (x < -80) x += W + 160;
      else if (x > W + 80) x -= W + 160;
      spr.x = x;
      spr.y = y;
      spr.rotation = rainRot;
      spr.alpha = (0.22 + 0.24 * z) * this.rainAmt;
    }

    const spActive = this.rainAmt > 0.015
      ? Math.min(MAX_SPLASH, Math.round((MAX_SPLASH * 0.5 + MAX_SPLASH * 0.5 * this.stormAmt) * this.rainAmt * qScale))
      : 0;
    for (let i = 0; i < MAX_SPLASH; i++) {
      const spr = this.splashSprites[i];
      if (i >= spActive) {
        if (spr.visible) spr.setVisible(false);
        continue;
      }
      if (!spr.visible) spr.setVisible(true);
      this.spT[i] += dt / this.spD[i];
      if (this.spT[i] >= 1) {
        this.spT[i] = 0;
        spr.x = (0.04 + Math.random() * 0.92) * W;
        spr.y = (0.14 + Math.random() * 0.76) * H;
      }
      const p = this.spT[i];
      const sc = this.spS[i] * (0.35 + p * 1.15);
      spr.setScale(sc, sc);
      spr.alpha = (1 - p) * 0.34 * this.rainAmt;
    }

    // 4) 3B SONBAHAR YAPRAKLARI
    const lfActive = this.leafAmt > 0.015 ? Math.min(MAX_LEAF, Math.round(MAX_LEAF * this.leafAmt * qScale)) : 0;
    for (let i = 0; i < MAX_LEAF; i++) {
      const spr = this.leafSprites[i];
      if (i >= lfActive) {
        if (spr.visible) spr.setVisible(false);
        continue;
      }
      if (!spr.visible) spr.setVisible(true);
      const v = this.lfV[i];
      let x = spr.x + (this.windX * 92 + Math.sin(t * 1.9 + i) * 34) * v * dt - camDx * 0.55;
      let y = spr.y + (56 + Math.cos(t * 2.3 + i) * 14) * v * dt - camDy * 0.55;
      if (y > H + 24) { y = -18; x = Math.random() * W; }
      if (x < -24) x += W + 48;
      else if (x > W + 24) x -= W + 48;
      this.lfA[i] += (2.1 + v * 1.6) * dt;
      spr.x = x;
      spr.y = y;
      spr.rotation = this.lfA[i];
      const s = this.lfS[i];
      spr.setScale(s, s * (0.38 + Math.abs(Math.cos(this.lfA[i] * 1.4)) * 0.62));
      spr.alpha = 0.80 * this.leafAmt;
    }

    // 5) YAZ ALTIN POLEN & ATEŞBÖCEKLERİ
    const plActive = this.pollenAmt > 0.015 ? Math.min(MAX_POLLEN, Math.round(MAX_POLLEN * this.pollenAmt * qScale)) : 0;
    for (let i = 0; i < MAX_POLLEN; i++) {
      const spr = this.pollenSprites[i];
      if (i >= plActive) {
        if (spr.visible) spr.setVisible(false);
        continue;
      }
      if (!spr.visible) spr.setVisible(true);
      const ph = this.plP[i];
      let x = spr.x + (18 + Math.sin(t * 0.9 + ph) * 20) * dt - camDx * 0.40;
      let y = spr.y + (-14 + Math.cos(t * 1.2 + ph) * 12) * dt - camDy * 0.40;
      if (y < -18) y = H + 14;
      if (x > W + 18) x = -14;
      const pulse = 0.45 + 0.55 * Math.sin(t * 2.6 + ph * 2);
      spr.x = x;
      spr.y = y;
      spr.setScale(this.plS[i] * (0.85 + 0.35 * pulse));
      spr.alpha = 0.56 * pulse * this.pollenAmt;
    }
  }

  destroy() {
    if (this._onResize) this.scene.scale.off('resize', this._onResize);
    if (this.container) this.container.destroy(true);
  }
}
