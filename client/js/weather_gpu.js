// Kule İttifakı — Tek-Döngülü GPU WebGL 4 Mevsim Hava & Yumuşak Kar Motoru
// Özellikler:
//   • Tek 512×384 Blender Cycles OptiX atlası ('snow_atlas') → tüm kar, tipi sisi, yağmur, yaprak ve polen = 1 WebGL MultiPipeline draw-call!
//   • İkinci 60Hz requestAnimationFrame döngüsü ve ikinci tam ekran Canvas2D yüklemesi SIFIR!
//   • 3 derinlik katmanlı kamera-bağlı 3B paralaks + kamera ışınlanma koruması (|camDx| > 180 ise paralaks 0).
//   • Sıkı mobil overdraw koruması: tipide en fazla 6 (masaüstü 10) dikey bantlara dağıtılmış yumuşak Cycles sis şeridi.
//   • İkincil kameralar (topCam / split) konteyneri otomatik ignore eder; scale resize'da sınırlar dinamik güncellenir.
import { IS_MOBILE } from './store.js';

const MAX_SNOW = IS_MOBILE ? 92 : 175;
const MAX_WISP = IS_MOBILE ? 6 : 14;
const MAX_RAIN = IS_MOBILE ? 130 : 380;
const MAX_SPLASH = IS_MOBILE ? 30 : 96;
const MAX_LEAF = IS_MOBILE ? 26 : 64;
const MAX_POLLEN = IS_MOBILE ? 18 : 34;

const LEAF_TINTS = [0xd85522, 0xe89228, 0xbc361c, 0xe8bc3e];
const SNOW_FRAMES = ['flake_0', 'flake_1', 'flake_soft', 'flake_bokeh'];

export class GpuWeatherLayer {
  constructor(scene) {
    this.scene = scene;
    this.w = scene.scale.width || 720;
    this.h = scene.scale.height || 1280;
    this.ready = scene.textures.exists('snow_atlas');

    // Yumuşatılmış miktarlar (0..1) ve hedefleri
    this.want = null;
    this.windX = 0.34;
    this.rainAmt = 0;
    this.snowAmt = 0;
    this.blizAmt = 0;
    this.leafAmt = 0;
    this.pollenAmt = 0;
    this._syncedOnce = false;
    this._containerVisible = false;
    this._acik = new Uint16Array(6);       // havuz başına görünen tane. Uint8 olamaz: 350 damla 94 sanılıyor, yağmur dinince fazlası ekranda donup kalıyordu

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
      this.wsScaleX[i] = (IS_MOBILE ? 0.82 : 1.7) + Math.random() * 0.36;
      this.wsScaleY[i] = (IS_MOBILE ? 0.46 : 0.56) + Math.random() * 0.22;
      spr.setScale(this.wsScaleX[i], this.wsScaleY[i]);
      spr.setTint(0xe4f2ff);
      this.wispSprites.push(spr);
    }

    // 3) Yumuşak yağmur damlaları
    for (let i = 0; i < MAX_RAIN; i++) {
      const z = 0.38 + Math.random() * 0.62;
      this.rnZ[i] = z;
      this.rnLen[i] = 0.34 + z * z * 0.52;                    // yakın damla uzun, uzaktaki kısa: derinlik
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

  /** Havuzun ilk n tanesi görünür kalır. Yalnız değişen aralığa dokunulur: boştaki havuz karede gezilmez. */
  _goster(k, list, n) {
    const o = this._acik[k];
    for (let i = n; i < o; i++) list[i].setVisible(false);
    for (let i = o; i < n; i++) list[i].setVisible(true);
    this._acik[k] = n;
  }

  /** cl: { rain, storm, snow, leaves, pollen } hedef miktarlar (0..1). İlk çağrıda hemen oturur: kışın ortasında açılınca kar beklemez. */
  setClimate(cl) {
    this.want = cl;
    if (this._syncedOnce) return;
    this._syncedOnce = true;
    this.rainAmt = cl.rain; this.snowAmt = cl.snow; this.blizAmt = cl.storm; this.leafAmt = cl.leaves; this.pollenAmt = cl.pollen;
  }

  /** alpha: bütün katmanın görünürlüğü (uzak bakış, gece), qScale: kaliteye göre tane oranı, cakma: şimşek ışığı (0..1) */
  update(timeMs, dt, alpha = 1, qScale = 1, cakma = 0) {
    const k = Math.min(1, dt * 1.45), w = this.want;
    this.rainAmt += (w.rain - this.rainAmt) * k;
    this.snowAmt += (w.snow - this.snowAmt) * k;
    this.blizAmt += (w.storm - this.blizAmt) * k;
    this.leafAmt += (w.leaves - this.leafAmt) * k;
    this.pollenAmt += (w.pollen - this.pollenAmt) * k;
    this.windX = 0.34 + 0.9 * this.blizAmt + 0.2 * this.rainAmt;     // hep +X: bulutlar ve komutan gözündeki rüzgârla aynı yana

    if (!this.ready) return;

    const anyActive = alpha > 0.01 && (
      this.rainAmt > 0.015 ||
      this.blizAmt > 0.02 ||
      this.snowAmt > 0.015 ||
      this.leafAmt > 0.015 ||
      this.pollenAmt > 0.015);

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
    this.container.setAlpha(alpha);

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

    const W = this.w;
    const H = this.h;
    const t = timeMs * 0.001;
    // Şimşek: soğuk ışık bütün görüşe eklenir (gölgeli gece karosu tek başına açılamaz)
    if (cakma > 0.01 && !this.cakma) {
      this.cakma = this.scene.add.image(0, 0, '__WHITE').setOrigin(0).setTint(0x9db9ff).setBlendMode(Phaser.BlendModes.ADD);
      this.container.addAt(this.cakma, 0);
    }
    if (this.cakma) this.cakma.setVisible(cakma > 0.01).setPosition(-8, -8).setDisplaySize(W + 16, H + 16).setAlpha(0.20 * cakma);
    // Organik çift harmonikli rüzgâr hamlesi (gust)
    const gust = 1.0 + 0.26 * Math.sin(t * 0.62) + 0.12 * Math.sin(t * 1.67);

    // 1) 3 KATMANLI CYCLES KAR & BOKEH (sert çizgi/kare SIFIR!)
    const snActive = this.snowAmt > 0.015
      ? Math.min(MAX_SNOW, Math.round((MAX_SNOW * 0.58 + MAX_SNOW * 0.42 * this.blizAmt) * this.snowAmt * qScale))
      : 0;
    const blizFall = 1.0 + 0.85 * this.blizAmt;
    const blizDrift = 1.0 + 1.05 * this.blizAmt;
    const swayScale = 1.0 - 0.42 * this.blizAmt;
    const blizRot = Math.atan2(88 * blizFall, this.windX * 94 * blizDrift);
    this._goster(0, this.snowSprites, snActive);
    for (let i = 0; i < snActive; i++) {
      const spr = this.snowSprites[i];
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
      if (layer === 0 || this.blizAmt <= 0.02) spr.rotation += this.snSpin[i] * dt;
      // Tipide orta taneler rüzgârla hafif uzar (kürdan çizgi değil, yumuşak hareket hissi)
      if (layer > 0 && this.blizAmt > 0.02) {
        const sc = this.snScale[i];
        spr.rotation = blizRot;
        spr.setScale(sc * (1 + (layer === 1 ? 1.5 : 0.8) * this.blizAmt), sc * (1 - 0.25 * this.blizAmt));
      }
      spr.alpha = this.snBaseAlpha[i] * this.snowAmt;
    }

    // 2) HACİMSEL SİS ŞERİTLERİ: tipide kar dumanı, sağanakta savrulan ince yağmur perdesi (dikey bantlara dağıtılmış)
    const perde = Math.max(this.blizAmt, 0.42 * this.rainAmt);
    const wsActive = (qScale > 0.5 && perde > 0.02)
      ? Math.min(MAX_WISP, Math.max(2, Math.round(MAX_WISP * qScale)))
      : 0;
    const wsBaseSpd = (210 + 145 * Math.abs(this.windX)) * gust;
    const wsDir = Math.sign(this.windX || -1);
    this._goster(1, this.wispSprites, wsActive);
    for (let i = 0; i < wsActive; i++) {
      const spr = this.wispSprites[i];
      let x = spr.x + wsDir * wsBaseSpd * this.wsSpd[i] * dt - camDx * 0.45;
      const bandY = this.wsBand[i] * H * 1.3 - H * 0.3 + (x / W) * H * 0.33 + Math.sin(t * 0.55 + i * 1.9) * 26;   // rüzgâr ekranda sağ aşağı eser
      spr.rotation = 0.32;
      if (x < -220) x = W + 200;
      else if (x > W + 220) x = -200;
      spr.x = x;
      spr.y = bandY;
      spr.alpha = (IS_MOBILE ? 0.13 : 0.24) * perde;
    }

    // 3) YAĞMUR & FIRTINA + SU SIÇRAMA HALKALARI
    const rnActive = this.rainAmt > 0.015
      ? Math.min(MAX_RAIN, Math.round(MAX_RAIN * Math.sqrt(this.rainAmt) * qScale))
      : 0;
    const rWx = this.windX * 330;
    const rWy = 860;
    const rainRot = Math.atan2(-rWx, rWy);
    this._goster(2, this.rainSprites, rnActive);
    for (let i = 0; i < rnActive; i++) {
      const spr = this.rainSprites[i];
      const z = this.rnZ[i];
      let x = spr.x + rWx * z * dt - camDx * (0.4 + 0.5 * z);
      let y = spr.y + rWy * z * dt - camDy * (0.4 + 0.5 * z);
      if (y > H + 48) { y = -30 - Math.random() * 40; x = Math.random() * (W + 180) - 90; }
      if (x < -80) x += W + 160;
      else if (x > W + 80) x -= W + 160;
      spr.x = x;
      spr.y = y;
      spr.rotation = rainRot;
      spr.alpha = (0.20 + 0.42 * z) * Math.sqrt(this.rainAmt);
    }

    const spActive = this.rainAmt > 0.015
      ? Math.min(MAX_SPLASH, Math.round(MAX_SPLASH * this.rainAmt * qScale))
      : 0;
    this._goster(3, this.splashSprites, spActive);
    for (let i = 0; i < spActive; i++) {
      const spr = this.splashSprites[i];
      this.spT[i] += dt / this.spD[i];
      if (this.spT[i] >= 1) {
        this.spT[i] = 0;
        spr.x = (0.04 + Math.random() * 0.92) * W;
        spr.y = (0.14 + Math.random() * 0.76) * H;
      }
      const p = this.spT[i];
      const sc = this.spS[i] * (0.35 + p * 1.15);
      spr.setScale(sc, sc);
      spr.alpha = (1 - p) * 0.46 * this.rainAmt;
    }

    // 4) 3B SONBAHAR YAPRAKLARI
    const lfActive = this.leafAmt > 0.015 ? Math.min(MAX_LEAF, Math.round(MAX_LEAF * this.leafAmt * qScale)) : 0;
    this._goster(4, this.leafSprites, lfActive);
    for (let i = 0; i < lfActive; i++) {
      const spr = this.leafSprites[i];
      const v = this.lfV[i];
      let x = spr.x + (this.windX * 340 * gust + Math.sin(t * 1.9 + i) * 34) * v * dt - camDx * 0.55;
      let y = spr.y + (62 * gust + Math.cos(t * 2.3 + i) * 26) * v * dt - camDy * 0.55;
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
    this._goster(5, this.pollenSprites, plActive);
    for (let i = 0; i < plActive; i++) {
      const spr = this.pollenSprites[i];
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
