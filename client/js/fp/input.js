// Komutan gözü girdisi: fare kilidi, bakış, tuşlar ve düğmeler. Yazdığı alanlar: fp.in.* ve fp.p.yaw / fp.p.pitch.
// Olaylar yalnız biriktirir; hepsi karede bir kez update içinde uygulanır (attackEdge, blockEdge, warcryEdge,
// breachEdge tam bir kare true kalır). Dinleyiciler enter'da eklenir, exit'te kalkar.
import { fp, MODE } from './state.js';
import { clamp } from './mathpool.js';

const DEG = Math.PI / 180;
const PITCH_MIN = -65 * DEG, PITCH_MAX = 70 * DEG;
const BASE = 0.0021;            // hassasiyet 1 iken bir fare adımı kaç radyan
const SENS_KEY = 'kule_fp_sens';
const JUMP = 320;               // 16 ms'de bundan büyük adım insan eli değildir (kilit alınırken / odak dönerken sürücü sıçraması)
const RELOCK_MS = 1350;         // Chrome, ESC'den sonra ~1,25 sn yeni kilit vermez

// Fiziksel tuş -> eylem (klavye düzeninden bağımsız)
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', KeyF: 'warcry', KeyG: 'breach',
};
const ORDER_KEYS = {
  KeyQ: 'follow',
  Digit1: 'behind', Numpad1: 'behind',
  Digit2: 'flank', Numpad2: 'flank',
  Digit3: 'surround', Numpad3: 'surround',
  Digit4: 'charge', Numpad4: 'charge',
  Digit5: 'hold', Numpad5: 'hold',
  Digit6: 'retreat', Numpad6: 'retreat',
  KeyR: 'reform',
};
const SWALLOW = new Set(['Space', 'Tab', 'AltLeft', 'Slash', 'Quote', 'Backspace']);   // tarayıcının kaydırma/odak/arama tuşları

const down = new Set();         // basılı fiziksel tuşlar: W ve ↑ birlikteyken birini bırakmak yürüyüşü kesmez
let ctx = null;
let on = false;                 // dinleyiciler ekli
let locked = false, pending = false, free = false;   // free: tarayıcı kilidi hiç vermiyor, kilitsiz bakış
let tactical = false, unlockingForTactical = false;  // Tab ile açılan imleçli ordu komuta modu (FPS'den çıkmadan butonlara tıklama)
let rejects = 0, retry = 0;
let dx = 0, dy = 0, lastMove = 0, ignoreUntil = 0;
let edgeA = false, edgeB = false, edgeW = false, edgeG = false, edgeOrder = '', edgeFilter = false;
let sens = clamp(Number(read()) || 1, 0.2, 5);

function read() { try { return localStorage.getItem(SENS_KEY); } catch { return null; } }

function setSens(v) {
  sens = clamp(Math.round(v * 20) / 20, 0.2, 5);
  try { localStorage.setItem(SENS_KEY, sens); } catch { /* gizli pencere */ }
  ctx.toast(`Fare hassasiyeti: ${sens.toFixed(2).replace('.', ',')}`, { dur: 900 });
}

/** Basılı kalan her şeyi bırak (odak kaybı, kilit kaybı, giriş ve çıkış) */
function release() {
  down.clear();
  dx = dy = 0;
  edgeA = edgeB = edgeW = edgeG = edgeFilter = false;
  edgeOrder = '';
  const i = fp.in;
  i.active = i.tactical = i.run = i.attack = i.attackEdge = i.block = i.blockEdge = i.warcryEdge = i.breachEdge = i.filterCycleEdge = false;
  i.orderEdge = '';
  i.fwd = i.right = i.yawRate = i.pitchRate = 0;
}

function setTacticalCursor(want) {
  if (!on || fp.mode !== MODE.FPS) return;
  if (want && !tactical) {
    tactical = true;
    fp.in.tactical = true;
    fp.in.attack = fp.in.block = false;
    clearTimeout(retry);
    if (ctx) ctx.canvas.style.cursor = 'default';
    if (locked && document.pointerLockElement === ctx?.canvas) {
      unlockingForTactical = true;
      try { document.exitPointerLock(); } catch {}
    }
  } else if (!want && tactical) {
    tactical = false;
    unlockingForTactical = false;
    fp.in.tactical = false;
    if (free && ctx) ctx.canvas.style.cursor = 'none';
    else lock();
  }
}

// ---------------------------------------------------------------- fare kilidi

function lock() {
  if (!on || locked || pending) return;
  pending = true;
  clearTimeout(retry);
  const el = ctx.canvas;
  let p;
  // unadjustedMovement: işletim sisteminin fare ivmesi olmadan ham hareket
  try { p = el.requestPointerLock({ unadjustedMovement: true }); } catch { p = el.requestPointerLock(); }
  if (!p?.then) return;                                     // eski tarayıcı: sonuç yalnız olaylarla gelir
  p.catch((e) => {
    if (e?.name !== 'NotSupportedError') throw e;
    return el.requestPointerLock();                         // ham hareket desteklenmiyor
  }).then(onGranted, onRefused);
}

function onGranted() {
  pending = false;
  if (!on) document.exitPointerLock();                      // kilit, çıkıştan sonra geldi
}

function onRefused() {
  if (!pending) return;                                     // söz ve pointerlockerror aynı reddi iki kez bildirir
  pending = false;
  if (!on || locked) return;
  if (navigator.userActivation?.isActive !== false && ++rejects >= 3) {
    free = true;                                            // gömülü pencere vb.: kilitsiz devam
    ctx.canvas.style.cursor = 'none';
    return;
  }
  retry = setTimeout(lock, RELOCK_MS);                      // ESC'den hemen sonra yeniden girildiyse kendiliğinden kilitlenir; "tıkla" yazısı hud.js'te
}

function onLockChange() {
  const now = document.pointerLockElement === ctx.canvas;
  if (now === locked) return;
  locked = now;
  pending = false;
  if (locked) {
    tactical = false; unlockingForTactical = false; fp.in.tactical = false;
    if (ctx) ctx.canvas.style.cursor = '';
    rejects = 0; free = false;
    clearTimeout(retry);
    dx = dy = 0;
    ignoreUntil = performance.now() + 60;                   // kilit anında imleç merkeze taşınır
    return;
  }
  if (unlockingForTactical || tactical) {                   // Tab ile taktik komuta imleci açıldı: FPS modundan çıkılmaz!
    unlockingForTactical = false;
    fp.in.attack = fp.in.block = false;
    dx = dy = 0;
    return;
  }
  release();
  // Pencere odaktayken kilidi yalnız ESC bırakır (tarayıcı tuşu sayfaya vermez). Odak kaybı guard.js'in işi.
  if (document.hasFocus() && !document.hidden) ctx.exitFp('esc');
}

// ---------------------------------------------------------------- olaylar

const live = () => locked || free;

function onMove(e) {
  if (!live()) return;
  // Pencere dışında bırakılan düğmenin mouseup'ı gelmez
  if (!(e.buttons & 1)) fp.in.attack = false;
  if (!(e.buttons & 2)) fp.in.block = false;
  const t = e.timeStamp, limit = JUMP * clamp((t - lastMove) / 16, 1, 5);
  lastMove = t;
  if (t < ignoreUntil || Math.abs(e.movementX) > limit || Math.abs(e.movementY) > limit) return;
  dx += e.movementX;
  dy += e.movementY;
}

function onDown(e) {
  if (tactical || !live()) {
    if (e.target !== ctx.canvas) return;                    // arayüz düğmesi (ordu komuta butonları / çıkış): tıklama ona gider
    eat(e);
    if (e.button === 0) {
      if (tactical) setTacticalCursor(false);
      else lock();                                          // kilitleyen tıklama saldırı sayılmaz
    }
    return;
  }
  eat(e);
  if (e.button === 0) fp.in.attack = edgeA = true;
  else if (e.button === 2) fp.in.block = edgeB = true;
}

function onUp(e) {
  if (e.button === 0) fp.in.attack = false;
  else if (e.button === 2) fp.in.block = false;
  if (live()) eat(e);
}

function onKey(e) {
  if (e.code === 'Escape' || e.code === 'KeyE') {
    if (e.code === 'KeyE' && (e.repeat || e.ctrlKey || e.metaKey)) return;
    eat(e);
    ctx.exitFp(e.code === 'KeyE' ? 'tuş' : 'esc');
    return;
  }
  if (e.code === 'Tab' && !e.ctrlKey && !e.metaKey) {
    eat(e);
    if (!e.repeat && fp.mode === MODE.FPS) setTacticalCursor(!tactical);
    return;
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    const ord = ORDER_KEYS[e.code];
    if (ord) {
      if (!e.repeat) edgeOrder = ord;
      eat(e);
      return;
    }
    if (e.code === 'KeyT') {
      if (!e.repeat) edgeFilter = true;
      eat(e);
      return;
    }
  }
  const act = KEYS[e.code];
  if (act && !e.ctrlKey && !e.metaKey) {
    if (!e.repeat) { if (act === 'warcry') edgeW = true; else if (act === 'breach') edgeG = true; }
    down.add(e.code);
    eat(e);
    return;
  }
  // [ ve ]: fiziksel yerinden (Türkçe düzende ğ ü) ya da yazdığı işaretten
  const s = e.key === '[' || e.code === 'BracketLeft' ? -1 : e.key === ']' || e.code === 'BracketRight' ? 1 : 0;
  if (s) { eat(e); setSens(sens * (1 + s * 0.1) + s * 0.01); return; }
  if (SWALLOW.has(e.code)) e.preventDefault();
  e.stopImmediatePropagation();                             // RTS kısayolları duymasın; F5, F11, F12 tarayıcıda çalışır
}

/** Bırakma olayı durdurulmaz: tuş kuşbakışındayken basıldıysa oradaki dinleyici de bırakıldığını görmeli */
function onKeyUp(e) { down.delete(e.code); }

function eat(e) { e.preventDefault(); e.stopImmediatePropagation(); }
function onHidden() { if (document.hidden) release(); }

const LISTENERS = [
  [document, 'pointerlockchange', onLockChange], [document, 'pointerlockerror', onRefused], [document, 'visibilitychange', onHidden],
  [window, 'mousemove', onMove], [window, 'mousedown', onDown], [window, 'mouseup', onUp],
  [window, 'keydown', onKey], [window, 'keyup', onKeyUp], [window, 'blur', release],
  [window, 'contextmenu', eat], [window, 'wheel', eat],
];
const OPT = { capture: true, passive: false };

const held = (a, b) => (down.has(a) || down.has(b) ? 1 : 0);

export default {
  name: 'input',

  enter(c) {
    ctx = c;
    tactical = unlockingForTactical = false;
    release();
    rejects = 0; free = locked = false;
    document.activeElement?.blur?.();                       // odak göz düğmesinde kalırsa boşluk/enter onu tıklar
    if (!on) for (const [t, ev, fn] of LISTENERS) t.addEventListener(ev, fn, OPT);
    on = true;
    lock();                                                 // göz düğmesine basış hâlâ geçerli kullanıcı jestidir
  },

  update() {
    const i = fp.in, p = fp.p, lookLive = live() && !tactical, playing = fp.mode === MODE.FPS && (lookLive || tactical);
    i.active = playing;
    i.tactical = tactical && fp.mode === MODE.FPS;
    if (!playing) {                                         // dalışta biriken bakış ve tıklama atılır, basılı tuşlar korunur
      dx = dy = 0;
      edgeA = edgeB = edgeW = edgeG = edgeFilter = false;
      edgeOrder = '';
      i.fwd = i.right = i.yawRate = i.pitchRate = 0;
      i.run = i.attackEdge = i.blockEdge = i.warcryEdge = i.breachEdge = i.filterCycleEdge = false;
      i.orderEdge = '';
      return;
    }
    if (lookLive) {
      const k = BASE * sens, yaw = -dx * k;
      const pitch = clamp(p.pitch - dy * k, PITCH_MIN, PITCH_MAX);
      const f = fp.dt > 0 ? Math.min(1, fp.dt * 30) : 0;      // hız yalnız silah salınımı için hafif yumuşatılır, bakış ham kalır
      i.yawRate += (yaw / (fp.dt || 1) - i.yawRate) * f;
      i.pitchRate += ((pitch - p.pitch) / (fp.dt || 1) - i.pitchRate) * f;
      p.yaw += yaw;
      if (p.yaw > Math.PI) p.yaw -= Math.PI * 2; else if (p.yaw < -Math.PI) p.yaw += Math.PI * 2;
      p.pitch = pitch;
    } else {
      i.yawRate = i.pitchRate = 0;
    }
    dx = dy = 0;

    i.fwd = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    i.right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    i.run = held('ShiftLeft', 'ShiftRight') === 1;
    i.attackEdge = lookLive && edgeA; i.blockEdge = lookLive && edgeB;
    i.warcryEdge = edgeW; i.breachEdge = edgeG;
    i.orderEdge = edgeOrder; i.filterCycleEdge = edgeFilter;
    edgeA = edgeB = edgeW = edgeG = edgeFilter = false;
    edgeOrder = '';
  },

  exit() {
    clearTimeout(retry);
    if (on) for (const [t, ev, fn] of LISTENERS) t.removeEventListener(ev, fn, OPT);
    on = false;
    locked = pending = free = tactical = unlockingForTactical = false;
    if (ctx) ctx.canvas.style.cursor = '';
    release();
  },
};
