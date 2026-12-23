// Kule İttifakı — Sıfır-Judder VSync Bölenli Enerji Tasarrufu & 3 Grafik Profili Yöneticisi
import { IS_MOBILE } from './store.js';

const RING_SIZE = 90;
const PROFILE_KEY = 'kule_gfx_profile';

export function getSavedProfile() {
  try {
    const v = localStorage.getItem(PROFILE_KEY);
    if (v === 'high' || v === 'balanced' || v === 'eco') return v;
  } catch {}
  return IS_MOBILE ? 'balanced' : 'high';
}

export class PowerManager {
  constructor(game, opts = {}) {
    this.game = game;
    this.profile = opts.profile || getSavedProfile();
    this.adaptiveIdle = opts.adaptiveIdle ?? IS_MOBILE;
    this.activeUntil = performance.now() + 4500;
    this.inBattle = false;
    this.hasInertia = false;

    this._rawSamples = [];
    this.nativeHz = 60;
    this.idleDivisor = 2;
    this._tickMod = 0;
    this._accumDt = 0;
    this._isIdleNow = false;
    this._installed = false;

    this.tier = this.profile;
    this.force30 = this.profile === 'eco';
    this.normalMaps = this.profile !== 'eco';
    this.snowScale = this.profile === 'high' ? 1.0 : this.profile === 'balanced' ? 0.68 : 0.4;
    this.wispEnabled = this.profile !== 'eco';
    this.maxGroundTorches = this.profile === 'high' ? 12 : this.profile === 'balanced' ? 6 : 3;
    this.foliageStep = this.profile === 'high' ? 1 : this.profile === 'balanced' ? 2 : 4;

    this._renderTimes = new Float32Array(RING_SIZE);
    this._rtIdx = 0;
    this._rtCount = 0;
    this._lowStreak = 0;
    this._lastEval = performance.now();
    this._lastRenderStamp = performance.now();
    this.renderedFps = this.force30 ? 30 : 60;

    this._frameDrawCalls = 0;
    this.lastDrawCalls = 0;
    this._listeners = [];

    this._installVisibility();
    this._installInputWake();
    this._tryInstallLoopHook();
  }

  /** Aboneliği bırakan işlevi döner */
  onTierChange(fn) {
    this._listeners.push(fn);
    fn(this._tierConfig());
    return () => { const i = this._listeners.indexOf(fn); if (i >= 0) this._listeners.splice(i, 1); };
  }

  _tierConfig() {
    return {
      profile: this.profile,
      tier: this.tier,
      force30: this.force30,
      normalMaps: this.normalMaps,
      snowScale: this.snowScale,
      wispEnabled: this.wispEnabled,
      maxGroundTorches: this.maxGroundTorches,
      foliageStep: this.foliageStep,
    };
  }

  setProfile(next) {
    if (next !== 'high' && next !== 'balanced' && next !== 'eco') return;
    this.profile = next;
    try { localStorage.setItem(PROFILE_KEY, next); } catch {}
    this._setTier(next, true);
  }

  _setTier(next, manual = false) {
    if (next === this.tier && !manual) return;
    this.tier = next;
    if (next === 'high') {
      this.force30 = false; this.normalMaps = true; this.snowScale = 1.0; this.wispEnabled = true;
      this.maxGroundTorches = IS_MOBILE ? 6 : 12; this.foliageStep = IS_MOBILE ? 2 : 1;
    } else if (next === 'balanced') {
      this.force30 = false; this.normalMaps = true; this.snowScale = 0.68; this.wispEnabled = true;
      this.maxGroundTorches = IS_MOBILE ? 4 : 8; this.foliageStep = IS_MOBILE ? 3 : 2;
    } else {
      this.force30 = true; this.normalMaps = false; this.snowScale = 0.4; this.wispEnabled = false;
      this.maxGroundTorches = 3; this.foliageStep = 4;
    }
    const cfg = this._tierConfig();
    for (let i = 0; i < this._listeners.length; i++) this._listeners[i](cfg);
  }

  markActive(holdMs = 2400) {
    const until = performance.now() + holdMs;
    if (until > this.activeUntil) this.activeUntil = until;
    if (this._isIdleNow && !this.force30) { this._isIdleNow = false; this._tickMod = 0; }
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
    const hz = Math.round(1000 / Math.max(4, sorted[12]));
    if (hz >= 105) { this.nativeHz = 120; this.idleDivisor = 4; }
    else if (hz >= 80) { this.nativeHz = 90; this.idleDivisor = 3; }
    else { this.nativeHz = 60; this.idleDivisor = 2; }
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
    this.renderedFps = Math.round(1000 / Math.max(1, sum / this._rtCount));
    if (!this._isIdleNow && !this.force30 && IS_MOBILE) {
      if (this.renderedFps < 38) {
        if (++this._lowStreak >= 3) {
          this._lowStreak = 0;
          if (this.tier === 'high') this._setTier('balanced');
          else if (this.tier === 'balanced' && this.renderedFps < 30) this._setTier('eco');
        }
      } else this._lowStreak = 0;
    }
  }

  _tryInstallLoopHook() {
    const attach = () => {
      if (this._installed) return;
      const loop = this.game?.loop;
      if (!loop || typeof loop.callback !== 'function') return;
      this._installed = true;
      const origCb = loop.callback;

      const gl = this.game.renderer?.gl;
      if (gl && !gl._crCounted) {
        gl._crCounted = true;
        const origDA = gl.drawArrays.bind(gl);
        const origDE = gl.drawElements.bind(gl);
        gl.drawArrays = (...a) => { this._frameDrawCalls++; return origDA(...a); };
        gl.drawElements = (...a) => { this._frameDrawCalls++; return origDE(...a); };
        this.game.events.on('postrender', () => { this.lastDrawCalls = this._frameDrawCalls; this._frameDrawCalls = 0; });
      }

      loop.callback = (time, delta) => {
        if (document.hidden) return;
        this._detectNativeHz(loop.rawDelta);
        const now = performance.now();
        const wantDiv = this.force30 || (this.adaptiveIdle && !this.inBattle && !this.hasInertia && now > this.activeUntil);
        this._isIdleNow = wantDiv;
        this._accumDt += delta;
        if (wantDiv) {
          this._tickMod = (this._tickMod + 1) % this.idleDivisor;
          if (this._tickMod !== 0) return;
        } else {
          this._tickMod = 0;
        }
        const stepDt = Math.min(50, Math.max(1, this._accumDt));
        this._accumDt = 0;
        this._recordRender(now);
        origCb(time, stepDt);
      };

      if (typeof window !== 'undefined') {
        window.__perf = {
          snapshot: () => ({
            profile: this.profile, mode: this._isIdleNow ? '30fps' : '60fps', tier: this.tier,
            force30: this.force30, normalMaps: this.normalMaps, nativeHz: this.nativeHz,
            renderedFps: this.renderedFps, drawCalls: this.lastDrawCalls,
          }),
          setProfile: (p) => this.setProfile(p),
          wake: () => this.markActive(3000),
        };
      }
    };
    if (this.game?.loop?.callback) attach();
    else this.game?.events?.once('ready', attach);
  }

  _installVisibility() {
    this._onVis = () => {
      const loop = this.game?.loop;
      if (!loop) return;
      if (document.hidden) { this._accumDt = 0; loop.sleep(); }
      else { this._accumDt = 0; this._tickMod = 0; loop.wake(); loop.resetDelta(); this.markActive(2000); }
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
