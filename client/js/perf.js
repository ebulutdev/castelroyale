// Kule İttifakı — Sıfır-Judder VSync Bölenli Enerji Tasarrufu & Termal Koruma Yöneticisi
// Mimari:
//   • Phaser TimeStep.step() her VSync'te bozulmadan çalışır (lastTime / smoothDelta / deltaHistory ASLA bozulmaz!).
//   • Yalnız loop.callback (game.step) sarmalanır:
//       - Aktif mod (dokunma, kaydırma, atalet, inşa, savaş, 2.4 sn etkileşim penceresi): tam 1:1 native VSync (60/90/120Hz).
//       - Sakin mobil bekleme (idle): tam sayı VSync böleni (60Hz→2, 90Hz→3, 120Hz→4 = pürüzsüz sabit 30 FPS, 0 judder!).
//       - Arka plan (document.hidden): loop.sleep() → %0 GPU/CPU pil tüketimi, dönüşte sıfır dt sıçraması!
//   • Otomatik Termal Kademe Ölçekleyici ('high' → 'balanced' → 'eco'): 0-GC halka tampon ile kare süresi izler.
import { IS_MOBILE } from './store.js';

const RING_SIZE = 90;

export class PowerManager {
  constructor(game, opts = {}) {
    this.game = game;
    this.adaptiveIdle = opts.adaptiveIdle ?? IS_MOBILE;
    this.activeUntil = performance.now() + 4500;
    this.inBattle = false;
    this.hasInertia = false;

    // Native ekran yenileme hızı ölçümü (60Hz / 90Hz / 120Hz) → tam sayı VSync böleni
    this._rawSamples = [];
    this.nativeHz = 60;
    this.idleDivisor = 2; // 60Hz → 30 FPS; 90Hz → 30 FPS (3); 120Hz → 30 FPS (4)
    this._tickMod = 0;
    this._accumDt = 0;
    this._isIdleNow = false;
    this._installed = false;

    // 0-GC termal/FPS kalite kademesi ('high' | 'balanced' | 'eco')
    this.tier = 'high';
    this.snowScale = 1.0;
    this.wispEnabled = true;
    this.maxGroundTorches = IS_MOBILE ? 6 : 12;
    this.foliageStep = IS_MOBILE ? 2 : 1;

    this._renderTimes = new Float32Array(RING_SIZE);
    this._rtIdx = 0;
    this._rtCount = 0;
    this._lowStreak = 0;
    this._highStreak = 0;
    this._lastEval = performance.now();
    this._lastRenderStamp = performance.now();
    this.renderedFps = 60;

    // Canlı WebGL draw-call telemetrisi
    this._frameDrawCalls = 0;
    this.lastDrawCalls = 0;
    this._listeners = [];

    this._installVisibility();
    this._installInputWake();
    this._tryInstallLoopHook();
  }

  /** Termal kademe değişince dinleyen sistemlere (ClimateController, Foliage vb.) bildirir. */
  onTierChange(fn) {
    this._listeners.push(fn);
    fn(this._tierConfig());
  }

  _tierConfig() {
    return {
      tier: this.tier,
      snowScale: this.snowScale,
      wispEnabled: this.wispEnabled,
      maxGroundTorches: this.maxGroundTorches,
      foliageStep: this.foliageStep,
    };
  }

  _setTier(next) {
    if (next === this.tier) return;
    this.tier = next;
    if (next === 'high') {
      this.snowScale = 1.0;
      this.wispEnabled = true;
      this.maxGroundTorches = IS_MOBILE ? 6 : 12;
      this.foliageStep = IS_MOBILE ? 2 : 1;
    } else if (next === 'balanced') {
      this.snowScale = 0.68;
      this.wispEnabled = true;
      this.maxGroundTorches = IS_MOBILE ? 4 : 8;
      this.foliageStep = IS_MOBILE ? 3 : 2;
    } else {
      this.snowScale = 0.42;
      this.wispEnabled = false;
      this.maxGroundTorches = IS_MOBILE ? 3 : 6;
      this.foliageStep = IS_MOBILE ? 4 : 2;
    }
    const cfg = this._tierConfig();
    for (let i = 0; i < this._listeners.length; i++) this._listeners[i](cfg);
  }

  /** Kullanıcı etkileşiminde ilk karede gecikmesiz 1:1 native FPS'ye uyandırır. */
  markActive(holdMs = 2400) {
    const until = performance.now() + holdMs;
    if (until > this.activeUntil) this.activeUntil = until;
    if (this._isIdleNow) {
      this._isIdleNow = false;
      this._tickMod = 0;
    }
  }

  setState({ inBattle, hasInertia } = {}) {
    if (inBattle !== undefined) this.inBattle = !!inBattle;
    if (hasInertia !== undefined) this.hasInertia = !!hasInertia;
  }

  _detectNativeHz(rawDt) {
    if (this._rawSamples.length >= 24 || rawDt < 4 || rawDt > 35) return;
    this._rawSamples.push(rawDt);
    if (this._rawSamples.length < 24) return;
    const sorted = [...this._rawSamples].sort((a, b) => a - b);
    const med = sorted[12];
    const hz = Math.round(1000 / Math.max(4, med));
    if (hz >= 105) {
      this.nativeHz = 120;
      this.idleDivisor = 4; // 120 / 4 = sabit 30.0 FPS (ProMotion sıfır judder!)
    } else if (hz >= 80) {
      this.nativeHz = 90;
      this.idleDivisor = 3; // 90 / 3 = sabit 30.0 FPS
    } else {
      this.nativeHz = 60;
      this.idleDivisor = 2; // 60 / 2 = sabit 30.0 FPS
    }
  }

  _recordRender(now) {
    const dt = now - this._lastRenderStamp;
    this._lastRenderStamp = now;
    if (dt > 2 && dt < 250) {
      this._renderTimes[this._rtIdx] = dt;
      this._rtIdx = (this._rtIdx + 1) % RING_SIZE;
      if (this._rtCount < RING_SIZE) this._rtCount++;
    }
    if (now - this._lastEval < 1000 || this._rtCount < 15) return;
    this._lastEval = now;

    let sum = 0;
    for (let i = 0; i < this._rtCount; i++) sum += this._renderTimes[i];
    const avgMs = sum / this._rtCount;
    this.renderedFps = Math.round(1000 / Math.max(1, avgMs));

    // Yalnız aktif moddayken termal düşüş değerlendir (boşta 30 FPS'yi kasma sanma!)
    if (!this._isIdleNow && IS_MOBILE) {
      if (this.renderedFps < 40) {
        this._lowStreak++;
        this._highStreak = 0;
        if (this._lowStreak >= 3) {
          this._lowStreak = 0;
          if (this.tier === 'high') this._setTier('balanced');
          else if (this.tier === 'balanced' && this.renderedFps < 32) this._setTier('eco');
        }
      } else if (this.renderedFps >= 54) {
        this._highStreak++;
        this._lowStreak = 0;
        if (this._highStreak >= 10) {
          this._highStreak = 0;
          if (this.tier === 'eco') this._setTier('balanced');
          else if (this.tier === 'balanced') this._setTier('high');
        }
      } else {
        this._lowStreak = 0;
      }
    }
  }

  _tryInstallLoopHook() {
    const attach = () => {
      if (this._installed) return;
      const loop = this.game?.loop;
      if (!loop || typeof loop.callback !== 'function') return;
      this._installed = true;
      const origCb = loop.callback;

      // Hafif WebGL draw-call telemetri sayacı (kare sonu POST_RENDER'da anlık değer okunur)
      const gl = this.game.renderer?.gl;
      if (gl && !gl._crCounted) {
        gl._crCounted = true;
        const origDA = gl.drawArrays.bind(gl);
        const origDE = gl.drawElements.bind(gl);
        gl.drawArrays = (...a) => { this._frameDrawCalls++; return origDA(...a); };
        gl.drawElements = (...a) => { this._frameDrawCalls++; return origDE(...a); };
        this.game.events.on('postrender', () => {
          this.lastDrawCalls = this._frameDrawCalls;
          this._frameDrawCalls = 0;
        });
      }

      loop.callback = (time, delta) => {
        if (document.hidden) return;
        this._detectNativeHz(loop.rawDelta);
        const now = performance.now();
        const wantIdle = this.adaptiveIdle && !this.inBattle && !this.hasInertia && now > this.activeUntil;
        this._isIdleNow = wantIdle;
        this._accumDt += delta;

        if (wantIdle) {
          this._tickMod = (this._tickMod + 1) % this.idleDivisor;
          if (this._tickMod !== 0) return; // VSync tam böleni: sıfır GPU/CPU işi!
        } else {
          this._tickMod = 0;
        }

        // Biriken delta güvenle 50ms ile tavanlanır → tween ve animasyonlarda sıfır sıçrama!
        const stepDt = Math.min(50, Math.max(1, this._accumDt));
        this._accumDt = 0;
        this._recordRender(now);
        origCb(time, stepDt);
      };

      // Canlı hata ayıklama / performans doğrulama telemetrisi
      if (typeof window !== 'undefined') {
        window.__perf = {
          snapshot: () => ({
            mode: this._isIdleNow ? 'idle' : 'active',
            tier: this.tier,
            nativeHz: this.nativeHz,
            divisor: this._isIdleNow ? this.idleDivisor : 1,
            renderedFps: this.renderedFps,
            drawCalls: this.lastDrawCalls,
            adaptiveIdle: this.adaptiveIdle,
            snowScale: this.snowScale,
            wispEnabled: this.wispEnabled,
            maxGroundTorches: this.maxGroundTorches,
            activeRafLoops: 1,
          }),
          setAdaptiveIdle: (v) => { this.adaptiveIdle = !!v; this._tickMod = 0; },
          forceIdle: () => { this.activeUntil = 0; this.inBattle = false; this.hasInertia = false; },
          wake: () => this.markActive(3000),
        };
        // Yalnızca ?perfLog=1 ile açıldığında konsola aktif & boşta telemetri özeti yazar (normal oyunda 0 etki)
        if (typeof location !== 'undefined' && location.search.includes('perfLog=1')) {
          this.adaptiveIdle = true;
          this.activeUntil = performance.now() + 2600;
          setTimeout(() => console.info('[PERF_ACTIVE]', JSON.stringify(window.__perf.snapshot())), 1800);
          setTimeout(() => console.info('[PERF_IDLE]', JSON.stringify(window.__perf.snapshot())), 5400);
        }
      }
    };

    if (this.game?.loop?.callback) attach();
    else this.game?.events?.once('ready', attach);
  }

  _installVisibility() {
    this._onVis = () => {
      const loop = this.game?.loop;
      if (!loop) return;
      if (document.hidden) {
        this._accumDt = 0;
        loop.sleep();
      } else {
        this._accumDt = 0;
        this._tickMod = 0;
        loop.wake();
        loop.resetDelta();
        this.markActive(2000);
      }
    };
    document.addEventListener('visibilitychange', this._onVis);
  }

  _installInputWake() {
    this._onWake = () => this.markActive(2400);
    window.addEventListener('pointerdown', this._onWake, { passive: true });
    window.addEventListener('pointermove', this._onWake, { passive: true });
    window.addEventListener('touchstart', this._onWake, { passive: true });
    window.addEventListener('wheel', this._onWake, { passive: true });
  }

  destroy() {
    document.removeEventListener('visibilitychange', this._onVis);
    window.removeEventListener('pointerdown', this._onWake);
    window.removeEventListener('pointermove', this._onWake);
    window.removeEventListener('touchstart', this._onWake);
    window.removeEventListener('wheel', this._onWake);
  }
}
