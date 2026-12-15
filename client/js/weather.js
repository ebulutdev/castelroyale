// Kule İttifakı — Sıfır-GC GPU Dostu Derinlikli (Parallax) Hava Olayları Motoru
// Konum: Oyun dünyası (z-index: 1) ile HUD/Kart arayüzü (z-index: 8+) arasında (z-index: 4, pointer-events: none).
// Mobil optimizasyon:
//   • Mobilde 1× DPR (4× daha az piksel doldurma & WebView kompozit yükü)
//   • Kare başına 0 createRadialGradient() (önceden çizilmiş offscreen damga dokuları)
//   • Katman bazlı tekil beginPath()/stroke()/fill() gruplaması + açık havada boş kare atlama
import { IS_MOBILE } from './store.js';

const MAX_RAIN = IS_MOBILE ? 130 : 280;
const MAX_SPLASH = IS_MOBILE ? 26 : 56;
const MAX_SNOW = IS_MOBILE ? 115 : 240;
const MAX_LEAF = IS_MOBILE ? 28 : 52;
const MAX_POLLEN = IS_MOBILE ? 22 : 44;
const MAX_DRIFT = IS_MOBILE ? 5 : 12;

export class WeatherOverlay {
  constructor(canvas, frostEl) {
    this.canvas = canvas;
    this.frostEl = frostEl;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.w = 720;
    this.h = 1280;
    this.dpr = IS_MOBILE ? 1 : Math.min(1.5, window.devicePixelRatio || 1);

    // Hedef ve yumuşatılmış hava yoğunlukları (0..1)
    this.mode = 'clear';
    this.windX = -0.25;
    this.snowDepth = 0;
    this.rainAmt = 0;
    this.stormAmt = 0;
    this.snowAmt = 0;
    this.blizAmt = 0;
    this.leafAmt = 0;
    this.pollenAmt = 0;
    this._wasActive = false;
    this._lastFrostStr = '';

    // Sıfır-GC önceden ayrılmış TypedArray havuzları
    this.rX = new Float32Array(MAX_RAIN);
    this.rY = new Float32Array(MAX_RAIN);
    this.rZ = new Float32Array(MAX_RAIN);
    this.rL = new Float32Array(MAX_RAIN);

    this.spX = new Float32Array(MAX_SPLASH);
    this.spY = new Float32Array(MAX_SPLASH);
    this.spT = new Float32Array(MAX_SPLASH);
    this.spD = new Float32Array(MAX_SPLASH);
    this.spR = new Float32Array(MAX_SPLASH);

    this.snX = new Float32Array(MAX_SNOW);
    this.snY = new Float32Array(MAX_SNOW);
    this.snZ = new Float32Array(MAX_SNOW); // 0=uzak toz, 1=orta, 2=yakın büyük flu kar
    this.snP = new Float32Array(MAX_SNOW);
    this.snS = new Float32Array(MAX_SNOW);

    this.lfX = new Float32Array(MAX_LEAF);
    this.lfY = new Float32Array(MAX_LEAF);
    this.lfA = new Float32Array(MAX_LEAF);
    this.lfV = new Float32Array(MAX_LEAF);
    this.lfC = new Uint8Array(MAX_LEAF);
    this.lfS = new Float32Array(MAX_LEAF);

    this.plX = new Float32Array(MAX_POLLEN);
    this.plY = new Float32Array(MAX_POLLEN);
    this.plP = new Float32Array(MAX_POLLEN);
    this.plS = new Float32Array(MAX_POLLEN);

    this.drX = new Float32Array(MAX_DRIFT);
    this.drY = new Float32Array(MAX_DRIFT);
    this.drW = new Float32Array(MAX_DRIFT);
    this.drS = new Float32Array(MAX_DRIFT);

    this._makeStamps();
    this._initPools();
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize, { passive: true });
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.canvas.parentElement);
    }

    this._lastT = performance.now();
    this._raf = requestAnimationFrame((t) => this._loop(t));
  }

  /** Tek seferlik offscreen damga dokuları: her karede 50+ createRadialGradient() maliyetini sıfırlar! */
  _makeStamps() {
    // 1) Yakın bokeh kar tanesi (48×48)
    const b = document.createElement('canvas');
    b.width = 48;
    b.height = 48;
    const bc = b.getContext('2d');
    const bg = bc.createRadialGradient(24, 24, 3, 24, 24, 23);
    bg.addColorStop(0, 'rgba(246,251,255,1)');
    bg.addColorStop(0.55, 'rgba(232,244,255,0.55)');
    bg.addColorStop(1, 'rgba(220,238,255,0)');
    bc.fillStyle = bg;
    bc.fillRect(0, 0, 48, 48);
    this._bokehStamp = b;

    // 2) Tipi kar dumanı şeridi (160×36)
    const d = document.createElement('canvas');
    d.width = 160;
    d.height = 36;
    const dc = d.getContext('2d');
    dc.save();
    dc.translate(80, 18);
    dc.scale(1, 36 / 160);
    const dg = dc.createRadialGradient(0, 0, 4, 0, 0, 78);
    dg.addColorStop(0, 'rgba(226,240,255,1)');
    dg.addColorStop(0.55, 'rgba(220,236,255,0.42)');
    dg.addColorStop(1, 'rgba(220,236,255,0)');
    dc.fillStyle = dg;
    dc.beginPath();
    dc.arc(0, 0, 78, 0, Math.PI * 2);
    dc.fill();
    dc.restore();
    this._driftStamp = d;

    // 3) Yaz altın polen parıltısı (32×32)
    const p = document.createElement('canvas');
    p.width = 32;
    p.height = 32;
    const pc = p.getContext('2d');
    const pg = pc.createRadialGradient(16, 16, 1, 16, 16, 15);
    pg.addColorStop(0, 'rgba(255,246,196,1)');
    pg.addColorStop(0.45, 'rgba(255,224,124,0.45)');
    pg.addColorStop(1, 'rgba(255,212,96,0)');
    pc.fillStyle = pg;
    pc.fillRect(0, 0, 32, 32);
    this._pollenStamp = p;
  }

  _initPools() {
    for (let i = 0; i < MAX_RAIN; i++) {
      this.rX[i] = Math.random();
      this.rY[i] = Math.random();
      this.rZ[i] = 0.35 + Math.random() * 0.65;
      this.rL[i] = 14 + Math.random() * 20;
    }
    for (let i = 0; i < MAX_SPLASH; i++) {
      this.spX[i] = Math.random();
      this.spY[i] = 0.12 + Math.random() * 0.80;
      this.spT[i] = Math.random();
      this.spD[i] = 0.28 + Math.random() * 0.24;
      this.spR[i] = 5 + Math.random() * 7;
    }
    for (let i = 0; i < MAX_SNOW; i++) {
      this.snX[i] = Math.random();
      this.snY[i] = Math.random();
      const r = Math.random();
      this.snZ[i] = r < 0.46 ? 0 : (r < 0.85 ? 1 : 2);
      this.snP[i] = Math.random() * 6.283;
      this.snS[i] = 0.72 + Math.random() * 0.56;
    }
    for (let i = 0; i < MAX_LEAF; i++) {
      this.lfX[i] = Math.random();
      this.lfY[i] = Math.random();
      this.lfA[i] = Math.random() * 6.283;
      this.lfV[i] = 0.65 + Math.random() * 0.75;
      this.lfC[i] = i % 4;
      this.lfS[i] = 4.5 + Math.random() * 4.5;
    }
    for (let i = 0; i < MAX_POLLEN; i++) {
      this.plX[i] = Math.random();
      this.plY[i] = Math.random();
      this.plP[i] = Math.random() * 6.283;
      this.plS[i] = 1.6 + Math.random() * 2.2;
    }
    for (let i = 0; i < MAX_DRIFT; i++) {
      this.drX[i] = Math.random();
      this.drY[i] = 0.08 + Math.random() * 0.84;
      this.drW[i] = 160 + Math.random() * 220;
      this.drS[i] = 0.65 + Math.random() * 0.7;
    }
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect?.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect?.height || window.innerHeight));
    this.w = w;
    this.h = h;
    this.dpr = IS_MOBILE ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setClimate(cl) {
    if (!cl) return;
    this.mode = cl.weather || 'clear';
    this.windX = cl.windX ?? -0.25;
    this.snowDepth = cl.snow ?? 0;
  }

  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastT) * 0.001));
    this._lastT = now;
    if (!document.hidden) this._step(now * 0.001, dt);
    this._raf = requestAnimationFrame((t) => this._loop(t));
  }

  _step(t, dt) {
    const k = Math.min(1, dt * 1.45);
    const m = this.mode;
    this.rainAmt   += (((m === 'rain' || m === 'storm') ? 1 : 0) - this.rainAmt) * k;
    this.stormAmt  += ((m === 'storm' ? 1 : 0) - this.stormAmt) * k;
    this.snowAmt   += (((m === 'snow' || m === 'blizzard') ? 1 : 0) - this.snowAmt) * k;
    this.blizAmt   += ((m === 'blizzard' ? 1 : 0) - this.blizAmt) * k;
    this.leafAmt   += ((m === 'leaves' ? 1 : 0) - this.leafAmt) * k;
    this.pollenAmt += ((m === 'pollen' ? 1 : 0) - this.pollenAmt) * k;

    // Kenar buzlanma çerçevesi: yalnız değer gerçekten değişince DOM'a yaz!
    if (this.frostEl) {
      const frostOp = Math.min(0.75, this.snowDepth * 0.34 + this.blizAmt * 0.42);
      const nextStr = frostOp < 0.01 ? '0' : frostOp.toFixed(2);
      if (nextStr !== this._lastFrostStr) {
        this._lastFrostStr = nextStr;
        this.frostEl.style.opacity = nextStr;
      }
    }

    const anyActive =
      this.rainAmt > 0.015 ||
      this.blizAmt > 0.02 ||
      this.snowAmt > 0.015 ||
      this.leafAmt > 0.015 ||
      this.pollenAmt > 0.015;

    const ctx = this.ctx;
    const W = this.w;
    const H = this.h;
    if (!anyActive) {
      if (this._wasActive) {
        ctx.clearRect(0, 0, W, H);
        this._wasActive = false;
      }
      return;
    }
    this._wasActive = true;
    ctx.clearRect(0, 0, W, H);

    // 1) YAĞMUR & FIRTINA (2 gruplanmış derinlik geçişi: 320 draw yerine 2 stroke!)
    if (this.rainAmt > 0.015) {
      const count = Math.round((MAX_RAIN * 0.48 + MAX_RAIN * 0.52 * this.stormAmt) * this.rainAmt);
      const wx = this.windX * (220 + 260 * this.stormAmt);
      const wy = 680 + 380 * this.stormAmt;
      const slope = wx / wy;
      const lenScale = 1 + 0.35 * this.stormAmt;
      const invW = 1 / W;
      const invH = 1 / H;

      for (let i = 0; i < count; i++) {
        const z = this.rZ[i];
        let x = this.rX[i] * W + wx * z * dt;
        let y = this.rY[i] * H + wy * z * dt;
        if (y > H + 40) { y = -20 - Math.random() * 40; x = Math.random() * (W + 240) - 120; }
        if (x < -80) x += W + 160;
        if (x > W + 80) x -= W + 160;
        this.rX[i] = x * invW;
        this.rY[i] = y * invH;
      }

      ctx.lineCap = 'round';
      // Uzak yağmur katmanı
      ctx.strokeStyle = `rgba(196,222,248,${(0.24 * this.rainAmt).toFixed(2)})`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const z = this.rZ[i];
        if (z >= 0.68) continue;
        const x = this.rX[i] * W;
        const y = this.rY[i] * H;
        const len = this.rL[i] * (0.7 + 0.65 * z) * lenScale;
        ctx.moveTo(x, y);
        ctx.lineTo(x + slope * len, y + len);
      }
      ctx.stroke();

      // Yakın yağmur katmanı
      ctx.strokeStyle = `rgba(210,232,252,${(0.40 * this.rainAmt).toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const z = this.rZ[i];
        if (z < 0.68) continue;
        const x = this.rX[i] * W;
        const y = this.rY[i] * H;
        const len = this.rL[i] * (0.7 + 0.65 * z) * lenScale;
        ctx.moveTo(x, y);
        ctx.lineTo(x + slope * len, y + len);
      }
      ctx.stroke();

      // Zeminde izometrik su sıçrama halkaları (tekil gruplanmış stroke!)
      const spN = Math.round((MAX_SPLASH * 0.5 + MAX_SPLASH * 0.5 * this.stormAmt) * this.rainAmt);
      ctx.strokeStyle = `rgba(210,235,255,${(0.26 * this.rainAmt).toFixed(2)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < spN; i++) {
        this.spT[i] += dt / this.spD[i];
        if (this.spT[i] >= 1) {
          this.spT[i] = 0;
          this.spX[i] = 0.04 + Math.random() * 0.92;
          this.spY[i] = 0.14 + Math.random() * 0.76;
          this.spR[i] = 5 + Math.random() * 7;
        }
        const p = this.spT[i];
        const rx = this.spR[i] * (0.35 + p * 1.15);
        const ry = rx * 0.48;
        const sx = this.spX[i] * W;
        const sy = this.spY[i] * H;
        ctx.moveTo(sx + rx, sy);
        ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
    }

    // 2) TİPİ KAR DUMANI ŞERİTLERİ (önceden çizilmiş damga — 0 createRadialGradient!)
    if (this.blizAmt > 0.02) {
      const spd = 290 + 180 * Math.abs(this.windX);
      const dir = Math.sign(this.windX || -1);
      ctx.save();
      ctx.globalAlpha = 0.12 * this.blizAmt;
      for (let i = 0; i < MAX_DRIFT; i++) {
        let x = this.drX[i] * (W + 400) - 200 + dir * spd * this.drS[i] * dt;
        let y = this.drY[i] * H + 42 * this.drS[i] * dt;
        if (x < -280) x = W + 240;
        if (x > W + 280) x = -240;
        if (y > H + 60) y = -40;
        this.drX[i] = (x + 200) / (W + 400);
        this.drY[i] = y / H;
        const rw = this.drW[i];
        const rh = 24 + (i % 3) * 12;
        ctx.drawImage(this._driftStamp, x - rw * 0.5, y - rh, rw, rh * 2);
      }
      ctx.restore();
    }

    // 3) 3 DERİNLİK KATMANLI LAPA LAPA KAR & TİPİ (gruplanmış tekil geçiş + bokeh damgası!)
    if (this.snowAmt > 0.015) {
      const count = Math.round((MAX_SNOW * 0.62 + MAX_SNOW * 0.38 * this.blizAmt) * this.snowAmt);
      const blizFall = 1 + 1.25 * this.blizAmt;
      const blizDrift = 1 + 1.15 * this.blizAmt;
      const swayScale = 1 - 0.55 * this.blizAmt;
      const invW = 1 / W;
      const invH = 1 / H;

      for (let i = 0; i < count; i++) {
        const layer = this.snZ[i];
        const s = this.snS[i];
        const fall = (layer === 0 ? 52 : layer === 1 ? 95 : 152) * s * blizFall;
        const drift = this.windX * (layer === 0 ? 48 : layer === 1 ? 105 : 175) * blizDrift;
        const sway = Math.sin(t * (1.2 + layer * 0.5) + this.snP[i]) * (layer === 0 ? 14 : layer === 1 ? 26 : 42) * swayScale;
        let x = this.snX[i] * W + (drift + sway) * dt;
        let y = this.snY[i] * H + fall * dt;
        if (y > H + 20) { y = -16; x = Math.random() * W; }
        if (x < -24) x += W + 48;
        if (x > W + 24) x -= W + 48;
        this.snX[i] = x * invW;
        this.snY[i] = y * invH;
      }

      // Katman 0: Uzak ince kar tozu (hızlı fillRect)
      ctx.fillStyle = `rgba(238,247,255,${(0.45 * this.snowAmt).toFixed(2)})`;
      for (let i = 0; i < count; i++) {
        if (this.snZ[i] !== 0) continue;
        const d = 2.6 * this.snS[i];
        ctx.fillRect(this.snX[i] * W - d * 0.5, this.snY[i] * H - d * 0.5, d, d);
      }

      // Katman 1: Orta net kar taneleri (tipide tekil gruplanmış çizgi, karda tekil gruplanmış daire)
      if (this.blizAmt > 0.35) {
        const dxBase = this.windX * 105 * blizDrift * 0.032;
        const dyBase = 95 * blizFall * 0.032;
        ctx.strokeStyle = `rgba(236,246,255,${(0.62 * this.snowAmt).toFixed(2)})`;
        ctx.lineWidth = 2.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (this.snZ[i] !== 1) continue;
          const x = this.snX[i] * W;
          const y = this.snY[i] * H;
          const s = this.snS[i];
          ctx.moveTo(x, y);
          ctx.lineTo(x + dxBase, y + dyBase * s);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(240,248,255,${(0.74 * this.snowAmt).toFixed(2)})`;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (this.snZ[i] !== 1) continue;
          const x = this.snX[i] * W;
          const y = this.snY[i] * H;
          const rad = 2.55 * this.snS[i];
          ctx.moveTo(x + rad, y);
          ctx.arc(x, y, rad, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      // Katman 2: Kameraya yakın büyük flu bokeh kar taneleri (önceden çizilmiş damga!)
      ctx.globalAlpha = 0.38 * this.snowAmt;
      for (let i = 0; i < count; i++) {
        if (this.snZ[i] !== 2) continue;
        const rad = 5.0 * this.snS[i];
        ctx.drawImage(this._bokehStamp, this.snX[i] * W - rad, this.snY[i] * H - rad, rad * 2, rad * 2);
      }
      ctx.globalAlpha = 1;
    }

    // 4) SONBAHAR RÜZGÂR YAPRAKLARI
    if (this.leafAmt > 0.015) {
      const PAL = ['#d4521e', '#e58e26', '#b8321a', '#e8b93c'];
      const count = Math.round(MAX_LEAF * this.leafAmt);
      ctx.globalAlpha = 0.78 * this.leafAmt;
      for (let i = 0; i < count; i++) {
        const v = this.lfV[i];
        let x = this.lfX[i] * W + (this.windX * 92 + Math.sin(t * 1.9 + i) * 34) * v * dt;
        let y = this.lfY[i] * H + (56 + Math.cos(t * 2.3 + i) * 14) * v * dt;
        if (y > H + 18) { y = -14; x = Math.random() * W; }
        if (x < -18) x += W + 36;
        if (x > W + 18) x -= W + 36;
        this.lfX[i] = x / W;
        this.lfY[i] = y / H;
        this.lfA[i] += (2.1 + v * 1.6) * dt;

        const sz = this.lfS[i];
        const flip = Math.cos(this.lfA[i] * 1.4);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(this.lfA[i]);
        ctx.scale(1, 0.35 + Math.abs(flip) * 0.65);
        ctx.fillStyle = PAL[this.lfC[i]];
        ctx.beginPath();
        ctx.ellipse(0, 0, sz, sz * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // 5) YAZ ALTIN POLEN & ATEŞBÖCEKLERİ (önceden çizilmiş damga — 0 createRadialGradient!)
    if (this.pollenAmt > 0.015) {
      const count = Math.round(MAX_POLLEN * this.pollenAmt);
      for (let i = 0; i < count; i++) {
        const ph = this.plP[i];
        let x = this.plX[i] * W + (18 + Math.sin(t * 0.9 + ph) * 20) * dt;
        let y = this.plY[i] * H + (-14 + Math.cos(t * 1.2 + ph) * 12) * dt;
        if (y < -12) y = H + 10;
        if (x > W + 12) x = -10;
        this.plX[i] = x / W;
        this.plY[i] = y / H;
        const pulse = 0.45 + 0.55 * Math.sin(t * 2.6 + ph * 2);
        const rad = this.plS[i] * (0.85 + 0.35 * pulse) * 2.4;
        ctx.globalAlpha = 0.54 * pulse * this.pollenAmt;
        ctx.drawImage(this._pollenStamp, x - rad, y - rad, rad * 2, rad * 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    if (this._ro) this._ro.disconnect();
  }
}
