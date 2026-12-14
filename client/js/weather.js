// Kule İttifakı — Sıfır-GC GPU Dostu Derinlikli (Parallax) Hava Olayları Motoru
// Konum: Oyun dünyası (z-index: 1) ile HUD/Kart arayüzü (z-index: 8+) arasında (z-index: 4, pointer-events: none).
// Desteklenen hava durumları:
//   • rain / storm  – 3 derinlik katmanlı rüzgâr açılı hız çizgileri + zeminde 45° izometrik su sıçrama halkaları
//   • snow          – 3 derinlik katmanlı sinüsoidal salınımlı kar taneleri (yakın flu bokeh / orta net / uzak toz)
//   • blizzard      – Şiddetli çapraz kar akışı + uçuşan kar dumanı şeritleri + yalnızca ekran kenarlarında zarif buzlanma
//   • leaves        – Rüzgârda süzülen ve dönen kızıl/kehribar/altın sonbahar yaprakları
//   • pollen        – Yaz gün ışığında süzülen sıcak altın polen / ateşböceği zerreleri

const MAX_RAIN = 320;
const MAX_SPLASH = 64;
const MAX_SNOW = 280;
const MAX_LEAF = 56;
const MAX_POLLEN = 48;
const MAX_DRIFT = 14;

export class WeatherOverlay {
  constructor(canvas, frostEl) {
    this.canvas = canvas;
    this.frostEl = frostEl;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.w = 720;
    this.h = 1280;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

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

    // Sıfır-GC önceden ayrılmış TypedArray havuzları (her karede 0 heap allocation!)
    this.rX = new Float32Array(MAX_RAIN);
    this.rY = new Float32Array(MAX_RAIN);
    this.rZ = new Float32Array(MAX_RAIN); // 0.35..1.0 derinlik katmanı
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
      // 3 gerçek derinlik katmanı: %46 uzak ince kar tozu, %39 orta net taneler, %15 yakın büyük flu bokeh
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
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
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
    this._step(now * 0.001, dt);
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

    // Kenar buzlanma çerçevesi (yalnızca en dış %12 kenarlar — ortadaki oyun alanı %100 açık!)
    if (this.frostEl) {
      const frostOp = Math.min(0.82, this.snowDepth * 0.36 + this.blizAmt * 0.48);
      this.frostEl.style.opacity = frostOp < 0.01 ? '0' : frostOp.toFixed(3);
    }

    const ctx = this.ctx;
    const W = this.w;
    const H = this.h;
    ctx.clearRect(0, 0, W, H);

    // 1) YAĞMUR & FIRTINA (rüzgâr açılı hız çizgileri + izometrik su sıçrama halkaları)
    if (this.rainAmt > 0.015) {
      const count = Math.round((150 + 170 * this.stormAmt) * this.rainAmt);
      const wx = this.windX * (220 + 260 * this.stormAmt);
      const wy = 680 + 380 * this.stormAmt;
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const z = this.rZ[i];
        let x = this.rX[i] * W + wx * z * dt;
        let y = this.rY[i] * H + wy * z * dt;
        if (y > H + 40) { y = -20 - Math.random() * 40; x = Math.random() * (W + 240) - 120; }
        if (x < -80) x += W + 160;
        if (x > W + 80) x -= W + 160;
        this.rX[i] = x / W;
        this.rY[i] = y / H;

        const len = this.rL[i] * (0.7 + 0.65 * z) * (1 + 0.35 * this.stormAmt);
        const dx = (wx / wy) * len;
        const al = (0.14 + 0.28 * z) * this.rainAmt;
        ctx.strokeStyle = `rgba(196,222,248,${al.toFixed(3)})`;
        ctx.lineWidth = 0.75 + 0.85 * z;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + len);
        ctx.stroke();
      }

      // Zemine ve kule çatılarına çarpan mikro izometrik su sıçrama halkaları
      const spN = Math.round((32 + 32 * this.stormAmt) * this.rainAmt);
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
        const al = (1 - p) * 0.36 * this.rainAmt;
        ctx.strokeStyle = `rgba(210,235,255,${al.toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(this.spX[i] * W, this.spY[i] * H, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 2) TİPİ KAR DUMANI ŞERİTLERİ (blizzard snowdrift mist)
    if (this.blizAmt > 0.02) {
      const spd = 290 + 180 * Math.abs(this.windX);
      for (let i = 0; i < MAX_DRIFT; i++) {
        let x = this.drX[i] * (W + 400) - 200 + Math.sign(this.windX || -1) * spd * this.drS[i] * dt;
        let y = this.drY[i] * H + 42 * this.drS[i] * dt;
        if (x < -280) x = W + 240;
        if (x > W + 280) x = -240;
        if (y > H + 60) y = -40;
        this.drX[i] = (x + 200) / (W + 400);
        this.drY[i] = y / H;
        const rw = this.drW[i];
        const rh = 24 + (i % 3) * 12;
        const g = ctx.createRadialGradient(x, y, 2, x, y, rw * 0.5);
        const al = 0.11 * this.blizAmt;
        g.addColorStop(0, `rgba(220,236,255,${al.toFixed(3)})`);
        g.addColorStop(1, 'rgba(220,236,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, rw * 0.5, rh, -0.18, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3) 3 DERİNLİK KATMANLI LAPA LAPA KAR & TİPİ
    if (this.snowAmt > 0.015) {
      const count = Math.round((175 + 105 * this.blizAmt) * this.snowAmt);
      for (let i = 0; i < count; i++) {
        const layer = this.snZ[i]; // 0=uzak, 1=orta, 2=yakın bokeh
        const s = this.snS[i];
        const fall = (layer === 0 ? 52 : layer === 1 ? 95 : 152) * s * (1 + 1.25 * this.blizAmt);
        const drift = this.windX * (layer === 0 ? 48 : layer === 1 ? 105 : 175) * (1 + 1.15 * this.blizAmt);
        const sway = Math.sin(t * (1.2 + layer * 0.5) + this.snP[i]) * (layer === 0 ? 14 : layer === 1 ? 26 : 42) * (1 - 0.55 * this.blizAmt);

        let x = this.snX[i] * W + (drift + sway) * dt;
        let y = this.snY[i] * H + fall * dt;
        if (y > H + 20) { y = -16; x = Math.random() * W; }
        if (x < -24) x += W + 48;
        if (x > W + 24) x -= W + 48;
        this.snX[i] = x / W;
        this.snY[i] = y / H;

        const rad = (layer === 0 ? 1.35 : layer === 1 ? 2.55 : 4.8) * s;
        const al = (layer === 0 ? 0.45 : layer === 1 ? 0.74 : 0.36) * this.snowAmt;
        if (layer === 2) {
          // Kameraya yakın büyük hafif flu (bokeh) kar tanesi
          const g = ctx.createRadialGradient(x, y, rad * 0.15, x, y, rad);
          g.addColorStop(0, `rgba(244,250,255,${al.toFixed(3)})`);
          g.addColorStop(1, 'rgba(220,238,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        } else if (this.blizAmt > 0.35 && layer === 1) {
          // Tipide hafif rüzgâr izli kar çizgisi
          ctx.strokeStyle = `rgba(235,246,255,${(al * 0.85).toFixed(3)})`;
          ctx.lineWidth = rad * 0.85;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + drift * 0.032, y + fall * 0.032);
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(238,247,255,${al.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 4) SONBAHAR RÜZGÂR YAPRAKLARI
    if (this.leafAmt > 0.015) {
      const PAL = ['#d4521e', '#e58e26', '#b8321a', '#e8b93c'];
      const count = Math.round(MAX_LEAF * this.leafAmt);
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
        ctx.globalAlpha = 0.78 * this.leafAmt;
        ctx.fillStyle = PAL[this.lfC[i]];
        ctx.beginPath();
        ctx.ellipse(0, 0, sz, sz * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // 5) YAZ ALTIN POLEN & ATEŞBÖCEKLERİ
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
        const rad = this.plS[i] * (0.85 + 0.35 * pulse);
        const al = 0.52 * pulse * this.pollenAmt;
        const g = ctx.createRadialGradient(x, y, 0.2, x, y, rad * 2.4);
        g.addColorStop(0, `rgba(255,244,186,${al.toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,212,96,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rad * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
  }
}
