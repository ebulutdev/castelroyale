// Kule İttifakı — kalite kademeleri: tek sayı tablosu, ölçüme dayalı otomatik kademe, çizim çözünürlüğü ve 30 kare sınırı.
//
//   const pw = store.scene?.power;
//   pw.tier              'high' | 'balanced' | 'eco' | 'min' (iki eksenin kötüsü)
//   pw.q                 aşağıdaki TABLE'ın şu anki değerleri; kademe değişince AYNI nesne güncellenir. Yalnız okunur:
//                        const n = store.scene?.power?.q?.lights ?? MAX_LIGHTS;
//   pw.onTierChange(fn)  fn(pw) hemen ve her değişimde çağrılır; aboneliği bırakan işlevi döner
//   pw.setChoice(c)      oyuncunun seçimi: 'auto' | 'eco' (Düşük) | 'balanced' (Orta) | 'high' (Yüksek); saklanır, anında uygulanır
//   pw.setCap(on)        30 kare sınırı; saklanır
//
// Kademe iki eksende tutulur: g = ekran kartı, c = işlemci. Hangisi yetişemiyorsa yalnız onun sayıları iner.
import { store, IS_MOBILE } from './store.js';

export const TIERS = ['high', 'balanced', 'eco', 'min'];

/** Kademe başına sayılar — tek yer. ax: g ekran kartı, c işlemci, x ikisinin kötüsü */
const TABLE = {
  //            ax   high   balanced  eco    min
  lights:     ['x', 96,    60,       34,    18],      // gece ışığı üst sınırı
  shadows:    ['x', 140,   70,       24,    0],       // gece gölgesi üst sınırı
  hiTiles:    ['x', true,  true,     false, false],   // en keskin harita karosu
  lightDiv:   ['g', 2,     3,        4,     6],       // ışık haritası = ekran / lightDiv
  fogSprites: ['g', 24,    16,       10,    4],       // gece sis bulutu
  weather:    ['g', 1,     0.7,      0.45,  0.25],    // yağmur, kar, tipi yoğunluğu
  clouds:     ['g', true,  true,     false, false],   // kayan bulut gölgesi
  backdrop:   ['g', true,  false,    false, false],   // CSS backdrop-filter
  film:       ['g', true,  true,     false, false],   // açılış filmi (ilk gelişte her kademede oynar)
  res:        ['g', 1,     0.9,      0.75,  0.6],     // çizim çözünürlüğü / ekran
  birimZoom:  ['x', 0.11,  0.11,     0.15,  0.2],     // bu yakınlığın altında asker yerine ordu sancağı
  detayZoom:  ['x', 0,     0.15,     0.24,  0.32],    // altında kule meşalesi, küçük haleler ve asker gölgesi çizilmez (3-6 px)
  uploadMs:   ['c', 8,     6,        4,     3],       // kare başına dokuya yükleme bütçesi
  farAnim:    ['c', 1,     2,        3,     4],       // uzak birlik kaç karede bir canlanır
  uzakAdim:   ['c', 2,     2,        3,     3],       // uzak bakışta yön, can çubuğu ve meşale titremesi kaç karede bir yenilenir
};

const CHOICE_KEY = 'kule_gfx_profile', AUTO_KEY = 'kule_gfx_auto', CAP_KEY = 'kule_gfx_cap30';
const CAP_MS = 1000 / 30;
const MISS_MS = 24;            // 60 Hz'te kaçan kare; 144 Hz'te de 42 kare/sn'nin altı demektir
const WIN_MS = 800, WIN_N = 8; // karar penceresi: en az bu süre ve bu kadar kare
const HOLD_MS = 30000;         // bu kadar süre rahatsa bir kademe çıkar; çıkış tutmazsa bekleme 4 katına uzar

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

const valid = (c) => (c === 'high' || c === 'balanced' || c === 'eco' ? c : 'auto');

/** 'auto' | 'eco' | 'balanced' | 'high' */
export const getChoice = () => valid(read(CHOICE_KEY));
export const saveChoice = (c) => write(CHOICE_KEY, valid(c));

/** Oyun kurulmadan önce bilinen kademe */
export function getSavedProfile() {
  const v = getChoice();
  return v !== 'auto' ? v : IS_MOBILE ? 'balanced' : 'high';
}

/** Kart adından ilk tahmin: [kademe, güçlü mü]. Güçlü kartta ekran kartı kademesi inmeden çok daha uzun kanıt aranır. */
function guessGpu(name) {
  const s = name.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(s)) return [3, false];
  if (/rtx|gtx (10[678]|166)0|radeon rx [5-9]\d{3}|radeon pro|apple m\d|arc\(?t?m?\)? [ab]\d/.test(s)) return [0, true];
  if (/intel/.test(s) && /hd graphics|uhd graphics|gma/.test(s)) return [2, false];
  if (/iris|vega \d+ graphics|radeon(\(tm\))? (graphics|\d{3}m)|geforce (mx|gt )|mali|adreno|powervr/.test(s)) return [1, false];
  return [0, false];
}

/** EXT_disjoint_timer_query (WebGL1): birkaç karede bir ekran kartı süresi. Destek yoksa hiç sonuç vermez. */
class GpuProbe {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl?.getExtension?.('EXT_disjoint_timer_query') || null;
    this.q = [null, null, null, null];
    this.busy = [0, 0, 0, 0];
    this.i = 0; this.open = false; this.skip = 0;
    this.sum = this.n = 0;
  }

  begin() {
    const e = this.ext;
    if (!e || this.gl.isContextLost()) return;
    for (let i = 0; i < 4; i++) {
      if (!this.busy[i] || !e.getQueryObjectEXT(this.q[i], e.QUERY_RESULT_AVAILABLE_EXT)) continue;
      if (this.busy[i] === 1 && !this.gl.getParameter(e.GPU_DISJOINT_EXT)) { this.sum += e.getQueryObjectEXT(this.q[i], e.QUERY_RESULT_EXT) / 1e6; this.n++; }
      this.busy[i] = 0;
    }
    if (++this.skip < 3 || this.busy[this.i]) return;
    if (e.getQueryEXT(e.TIME_ELAPSED_EXT, e.CURRENT_QUERY_EXT)) return;   // başkası ölçüyor (ölçüm betikleri)
    this.skip = 0;
    e.beginQueryEXT(e.TIME_ELAPSED_EXT, this.q[this.i] || (this.q[this.i] = e.createQueryEXT()));
    this.open = true;
  }

  end() {
    if (!this.open) return;
    this.open = false;
    this.ext.endQueryEXT(this.ext.TIME_ELAPSED_EXT);
    this.busy[this.i] = 1;
    this.i = (this.i + 1) % 4;
  }

  /** Bekleyen ölçümler eski kademeye ait: sonuçları sayma */
  drop() { for (let i = 0; i < 4; i++) if (this.busy[i]) this.busy[i] = 2; this.sum = this.n = 0; }
}

/**
 * Tuvalin gerçek çözünürlüğünü küçültür; oyunun gördüğü boyut (kamera, girdi, arayüz) değişmez.
 * Phaser'ın ekrana çizerken verdiği viewport ve scissor k ile çarpılır. İlk kez küçültülene kadar hiçbir şeye dokunmaz.
 */
function createResScaler(game) {
  const R = game.renderer, gl = R?.gl;
  let k = 1, installed = false, bound = null;
  const vp = [0, 0, 0, 0], sc = [0, 0, 0, 0];
  let bind, view, cut;
  const emit = () => {
    if (bound || k === 1) { view(vp[0], vp[1], vp[2], vp[3]); cut(sc[0], sc[1], sc[2], sc[3]); return; }
    view(Math.round(vp[0] * k), Math.round(vp[1] * k), Math.round(vp[2] * k), Math.round(vp[3] * k));
    const x = Math.floor(sc[0] * k), y = Math.floor(sc[1] * k);
    cut(x, y, Math.ceil((sc[0] + sc[2]) * k) - x, Math.ceil((sc[1] + sc[3]) * k) - y);
  };
  const fit = () => {
    const w = Math.max(2, Math.round(R.width * k)), h = Math.max(2, Math.round(R.height * k));
    if (game.canvas.width !== w) game.canvas.width = w;
    if (game.canvas.height !== h) game.canvas.height = h;
  };
  const install = () => {
    installed = true;
    bind = gl.bindFramebuffer.bind(gl); view = gl.viewport.bind(gl); cut = gl.scissor.bind(gl);
    const a = gl.getParameter(gl.VIEWPORT), b = gl.getParameter(gl.SCISSOR_BOX);
    for (let i = 0; i < 4; i++) { vp[i] = a[i]; sc[i] = b[i]; }
    bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer = (t, f) => { const flip = !bound !== !f; bind(t, f); bound = f; if (flip) emit(); };
    gl.viewport = (x, y, w, h) => { vp[0] = x; vp[1] = y; vp[2] = w; vp[3] = h; if (bound || k === 1) view(x, y, w, h); else emit(); };
    gl.scissor = (x, y, w, h) => { sc[0] = x; sc[1] = y; sc[2] = w; sc[3] = h; if (bound || k === 1) cut(x, y, w, h); else emit(); };
    Object.defineProperty(gl, 'drawingBufferHeight', { configurable: true, get: () => R.height });   // Phaser scissor'ı buna göre çevirir
    game.scale.on('resize', fit);                 // Phaser tuvali tam boya getirdi: yeniden küçült
  };
  return (next) => {
    if (!gl || next === k) return;
    if (!installed) install();
    k = next;
    fit();
    emit();
  };
}

export class PowerManager {
  constructor(game) {
    this.game = game;
    this.q = {};
    this.tier = '';
    this.choice = getChoice();
    this.cap30 = (read(CAP_KEY) ?? (IS_MOBILE && this.choice === 'eco' ? '1' : '0')) === '1';
    this.adaptiveIdle = IS_MOBILE;          // el cihazında oyuncu dokunmuyorsa 30 kareye in (pil)
    this.activeUntil = performance.now() + 4500;
    this.hasInertia = false;
    this._listeners = [];

    // Kare zamanlaması
    this.nativeHz = 60;
    this._tick = 16.7;
    this._raw = new Float32Array(40);
    this._rawN = 0;
    this._next = 0;
    this._accumDt = 0;
    this._isIdleNow = this._capped = false;
    this._installed = false;

    // Ölçüm
    this.fps = 0; this.cpuMs = 0; this.gpuMs = 0;     // son pencerenin ortalamaları (gpuMs: ölçülemiyorsa 0)
    this._last = 0; this._mode = '';
    this._n = this._sum = this._cpu = this._miss = 0; this._min = Infinity;
    this._bad = 0; this._good = 0; this._need = HOLD_MS;
    this._raisedAt = -1e9; this._calib = 0;            // _calib: ilk ölçümlerin kalan süresi; o sırada çıkış çabuktur
    this._trial = null; this._prepUntil = 0;
    this._graceUntil = performance.now() + 1500;
    this.askida = false;                    // harita örtülü, çizilmiyor (scene.js → ortulu): kareler ölçülmez

    const gl = game.renderer?.gl;
    const info = store.kartAdi ? null : gl?.getExtension?.('WEBGL_debug_renderer_info');      // adı açılış işçisi söyler (js/acilis.js)
    this.gpuName = String(store.kartAdi || (info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || '');
    [this._guess, this.strong] = guessGpu(this.gpuName);
    this._probe = new GpuProbe(gl);
    game.renderer?.on?.('restorewebgl', () => { this._probe = new GpuProbe(gl); this.gpuMs = 0; this._restart(2000); });   // eski sorgular geçersiz
    this._setRes = createResScaler(game);
    this._g = this._c = this._fpG = this._fpC = 0;
    this._begin();

    this._installVisibility();
    this._installInputWake();
    this._tryInstallLoopHook();
  }

  /** Aboneliği bırakan işlevi döner */
  onTierChange(fn) {
    this._listeners.push(fn);
    fn(this);
    return () => { const i = this._listeners.indexOf(fn); if (i >= 0) this._listeners.splice(i, 1); };
  }

  /** Oyuncunun seçimi: saklanır, anında uygulanır */
  setChoice(c) {
    this.choice = valid(c);
    saveChoice(c);
    this._begin();
  }

  setCap(on) { this.cap30 = !!on; write(CAP_KEY, on ? '1' : '0'); this._restart(300); }

  /** Seçime göre başlangıç kademesi: elle seçilende sabit, otomatikte saklanan ölçüm ya da kart adından tahmin */
  _begin() {
    const manual = TIERS.indexOf(this.choice);
    let g = this._guess, c = 0;
    if (manual >= 0) { g = c = this._fpG = this._fpC = manual; }
    else {
      const cores = navigator.hardwareConcurrency || 8;
      c = cores <= 2 ? 2 : cores <= 4 ? 1 : 0;
      if (IS_MOBILE) { g = Math.max(g, 1); c = Math.max(c, 1); }
      const ilk = c;
      let s = null;
      try { s = JSON.parse(read(AUTO_KEY)); } catch {}
      // Güçlü kart hep en üstten başlar: geçen oturumda başka bir program yormuş olabilir. İşlemcinin kaydı da aynı sebeple şişmiş
      // olabilir: en çok bir kademe aşağıdan başlanır; gerçekten yavaşsa _judge birkaç saniyede yine indirir, göz modu da oradan başlar
      const ayni = s?.gpu === this.gpuName;
      if (ayni) c = this.strong && cores > 4 ? Math.min(s.c | 0, ilk + 1) : s.c | 0;
      if (ayni && !this.strong) { g = s.g | 0; this._fpG = s.fg | 0; this._fpC = s.fc | 0; }
      else { this._fpG = g; this._fpC = ilk; }
    }
    this._bad = this._good = 0; this._need = HOLD_MS; this._trial = null;
    this._calib = 15000;
    this._apply(g, c, true);
    this._restart(1500);
  }

  /** Otomatik kademenin gezebileceği aralık. Düşük seçen oyuncunun bilgisayarı yine de yetişemiyorsa bir kademe daha inilir. */
  get _lo() { return this.choice === 'auto' ? 0 : TIERS.indexOf(this.choice); }
  get _hi() { return this.choice === 'auto' || this.choice === 'eco' ? 3 : TIERS.indexOf(this.choice); }

  _apply(g, c, force = false) {
    const lo = this._lo, hi = this._hi;
    g = Math.min(hi, Math.max(lo, g)); c = Math.min(hi, Math.max(lo, c));
    if (!force && g === this._g && c === this._c) return false;
    this._g = g; this._c = c;
    const x = Math.max(g, c), q = this.q;
    this.tier = TIERS[x];
    for (const k in TABLE) { const r = TABLE[k]; q[k] = r[1 + (r[0] === 'g' ? g : r[0] === 'c' ? c : x)]; }
    if (IS_MOBILE) { q.lights = Math.min(q.lights, 24); q.lightDiv = Math.max(q.lightDiv, 3); q.shadows = 0; }
    this._probe.drop();
    for (let i = 0; i < this._listeners.length; i++) try { this._listeners[i](this); } catch (e) { console.warn('[kalite] dinleyici', e); }
    return true;
  }

  // ---- Göz modu: aynı eksenler, ayrı düzey (3B sahne kuşbakışından kat kat ağırdır) ----

  /** Kuşbakışının düzeyleri [g, c] */
  get tierLevels() { return [this._g, this._c]; }

  /** Göz modunun başlangıç düzeyleri [g, c]. Kuşbakışında ölçülen ekran kartı süresi ağırsa baştan aşağıdan başlar. */
  fpLevels() {
    if (this.choice !== 'auto' && this.choice !== 'eco') return [this._g, this._c];
    const full = this.gpuMs * 1.6 ** this._g;                         // en yüksek kademede tutacağı süre (yaklaşık)
    const byLoad = this.strong ? 0 : full > 22 ? 3 : full > 13 ? 2 : full > 6.5 ? 1 : 0;
    return [Math.max(this._g, this._fpG, byLoad), Math.max(this._c, this._fpC)];
  }

  /** Göz modu arka planda hazırlanıyor: ms boyunca işlemci yavaşlığı kademe düşürmez (ekran kartınınki düşürür); 0: bitti */
  preparing(ms) { this._prepUntil = performance.now() + ms; }

  saveFpLevels(g, c) { this._fpG = g; this._fpC = c; this._save(); }

  get auto() { return this.choice === 'auto'; }

  /** Kademe oynarken de değişebilir mi (elle Orta ve Yüksek seçilince sabittir); en üst sınırı enUst */
  get gezer() { return this.choice === 'auto' || this.choice === 'eco'; }
  get enUst() { return this._lo; }

  _save() {
    if (this.choice === 'auto') write(AUTO_KEY, JSON.stringify({ gpu: this.gpuName, g: this._g, c: this._c, fg: this._fpG, fc: this._fpC }));
  }

  // ---- Otomatik kademe ----

  /** Pencereyi sil; ms boyunca ölçme (yükleme, sekme dönüşü, kademe değişimi yavaşlık sayılmaz) */
  _restart(ms) {
    this._n = this._sum = this._cpu = this._miss = 0; this._min = Infinity;
    this._probe.sum = this._probe.n = 0;
    this._graceUntil = performance.now() + ms;
  }

  _sample(now, dt, cpu) {
    if (this.askida) return;
    if (dt > 1000) { this._restart(800); return; }                    // sekme, uyku ya da göz modu molası
    if (store.mode !== this._mode) { this._mode = store.mode; this._restart(1200); return; }
    if (now < this._graceUntil) return;
    this._n++; this._sum += dt; this._cpu += cpu;
    if (dt < this._min) this._min = dt;
    if (dt > (this._capped ? CAP_MS * 1.4 : MISS_MS)) this._miss++;
    if (this._sum < WIN_MS || this._n < WIN_N) return;
    const n = this._n, avg = this._sum / n, ms = this._sum, missed = this._miss / n, steady = this._min > avg * 0.8;
    const p = this._probe;
    this.fps = Math.round(1000 / avg); this.cpuMs = this._cpu / n;
    if (p.n) this.gpuMs = p.sum / p.n;                                // az kareli pencerede sonuç gelmeyebilir: son bilinen geçerlidir
    const gKnown = this.gpuMs > 0;
    this._restart(0);
    if (this._lo === this._hi) return;                                // elle seçilmiş sabit kademe
    this._judge(now, ms, avg, missed, steady, gKnown);
  }

  _judge(now, ms, avg, missed, steady, gKnown) {
    const cpu = this.cpuMs, gpu = this.gpuMs, ilk = this._calib > 0;
    this._calib -= ms;                                                 // yükleme süresi değil, ölçülen süre sayılır
    // Kart boştayken yük işlemcidedir: kartın adının güçlü olması orada bir şey söylemez, zayıf bilgisayar gibi hızlı inilir
    const islemci = gKnown && gpu < avg * 0.35 && (cpu > avg * 0.35 || cpu > 12), strong = this.strong && !islemci;
    // Tek takılma pencerenin çoğunu oluşturamaz: karelerin yarısına yakını kaçmalı. Yük bütçeye dayanmışsa dörtte biri yeter (işlemcide 10 ms: tarayıcının kendi işi de bir o kadar tutar)
    let slow = missed >= 0.45 || (!strong && missed >= 0.25 && (gpu > 15 || cpu > 10));
    // Kareler hep aynı aralıkta ve iki taraf da boşta: ekran 30 Hz ya da tarayıcı kısıyor, kalite düşürmek işe yaramaz
    if (slow && steady && gKnown && gpu < avg * 0.4 && cpu < avg * 0.4) slow = false;

    if (slow) {
      this._good = 0;
      if (now < this._prepUntil && !(gKnown && gpu > 14 && gpu > cpu)) return;
      const heavy = avg > 45;
      if ((this._bad += heavy && !strong ? 1.5 : 1) < (strong ? 12 : 3)) return;
      this._bad = 1;
      if (this._trial && avg > this._trial.avg * 0.94 && Math.max(this._g, this._c) >= 2) {
        // Ekran kartı süresi ölçülemiyor ve iki kademe inmek kareyi kısaltmadı: neden kalite değil, geri dön ve uzun süre dokunma
        const t = this._trial;
        this._trial = null; this._bad = -400; this._need = 600000;
        if (this._apply(t.g, t.c)) { this._save(); this._restart(800); }
        return;
      }
      const step = heavy && !strong ? 2 : 1;
      let g = this._g, c = this._c;
      if (gKnown && Math.max(gpu, cpu) > avg * 0.35) {
        if (gpu >= cpu || gpu > 14) g += step;
        if (cpu > gpu || cpu > 14) c += step;
      } else if (cpu > avg * 0.5 || (gKnown && gpu < 5)) c += step;      // kart boş: süre kare dışındaki işlemci işinde (paket, arayüz)
      else { if (g <= c) g += step; else c += step; if (!gKnown && !this._trial) this._trial = { g: this._g, c: this._c, avg }; }
      // En alt kademe görüntüden çok şey götürür: yalnız 30 kare/sn'nin altında
      if (avg < 33) { g = Math.min(g, Math.max(2, this._g)); c = Math.min(c, Math.max(2, this._c)); }
      if (now - this._raisedAt < 40000) this._need = Math.min(1800000, this._need * 4);   // yükseltme tutmadı
      this._calib = 0;
      if (!this._apply(g, c) && (gKnown || !this._apply(g + 1, c + 1))) return;   // eksen dipte; ölçülemiyorsa ötekini dene
      this._save();
      this._restart(600);
      return;
    }

    this._bad = Math.max(Math.min(this._bad, 0), this._bad - (strong ? 1 : islemci ? 0.15 : 0.34));      // işlemci yükü yakınlığa göre gelip gider: ara rahatlama kanıtı silmez
    if (this._g <= this._lo && this._c <= this._lo) return;
    // Bir üst kademenin yükü bile rahat sığmalı
    const gOk = this._g > this._lo && (gKnown ? gpu * 1.7 < 11 : missed < 0.04);
    const cOk = this._c > this._lo && cpu * 1.35 < 9;
    if (missed > 0.08 || !(gOk || cOk) || (gKnown && gpu > 12) || cpu > 10) { this._good = 0; return; }
    this._good += ms;
    if (this._good < (ilk ? 2400 : this.strong ? this._need * 0.5 : this._need)) return;
    this._good = 0;
    this._raisedAt = now;
    if (this._apply(this._g - (gOk ? 1 : 0), this._c - (cOk ? 1 : 0))) { this._save(); this._restart(800); }
  }

  // ---- Kare döngüsü ----

  markActive(holdMs = 2400) {
    const until = performance.now() + holdMs;
    if (until > this.activeUntil) this.activeUntil = until;
  }

  setState({ hasInertia } = {}) {
    if (hasInertia !== undefined) this.hasInertia = !!hasInertia;
  }

  /** Ekranın yenileme süresi: 40 karenin en hızlı beşte biri (yavaş makinede de doğru). Pencere başka ekrana taşınabilir. */
  _detectHz(dt) {
    if (dt < 2 || dt > 100) return;
    this._raw[this._rawN++] = dt;
    if (this._rawN < 40) return;
    this._rawN = 0;
    this._raw.sort();
    this._tick = this._raw[8];
    this.nativeHz = Math.round(1000 / this._tick);
  }

  _tryInstallLoopHook() {
    const attach = () => {
      if (this._installed) return;
      const loop = this.game?.loop;
      if (!loop || typeof loop.callback !== 'function') return;
      this._installed = true;
      const origCb = loop.callback;

      loop.callback = (time, delta) => {
        if (document.hidden) return;
        this._detectHz(loop.rawDelta);
        this._isIdleNow = this.adaptiveIdle && !this.hasInertia && time > this.activeUntil;
        const capped = this.cap30 || this._isIdleNow;
        this._accumDt += delta;
        if (capped) {
          // Ekran hızından bağımsız gerçek 30: vakti gelen kareye en yakın yenilemede çiz, hedefi gecikmeden değil plandan ilerlet
          if (time < this._next - this._tick * 0.5) return;
          this._next = time - this._next > CAP_MS ? time + CAP_MS : this._next + CAP_MS;
        } else this._next = time;
        if (capped !== this._capped) { this._capped = capped; this._restart(500); }
        const stepDt = Math.min(50, Math.max(1, this._accumDt));
        this._accumDt = 0;
        const dt = this._last ? time - this._last : 0;
        this._last = time;
        this._setRes(this.q.res);
        const t0 = performance.now();
        this._probe.begin();
        origCb(time, stepDt);
        this._probe.end();
        const t1 = performance.now();
        if (dt > 0) this._sample(t1, dt, t1 - t0);
      };

      window.__perf = {
        snapshot: () => ({
          choice: this.choice, tier: this.tier, g: this._g, c: this._c, strong: this.strong, gpuName: this.gpuName,
          mode: this._capped ? '30fps' : '60fps', nativeHz: this.nativeHz, renderedFps: this.fps, cpuMs: this.cpuMs, gpuMs: this.gpuMs, q: { ...this.q },
        }),
        setProfile: (p) => this.setChoice(p),
        setCap: (on) => this.setCap(on),
        wake: () => this.markActive(3000),
      };
    };
    if (this.game?.loop?.callback) attach();
    else this.game?.events?.once('ready', attach);
  }

  _installVisibility() {
    this._onVis = () => {
      const loop = this.game?.loop;
      if (!loop) return;
      this._accumDt = 0;
      if (document.hidden) loop.sleep();
      else { this._last = 0; this._restart(1500); loop.wake(); loop.resetDelta(); this.markActive(2000); }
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
}
