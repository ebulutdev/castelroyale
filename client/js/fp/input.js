// Komutan gözü girdisi: fare kilidi, bakış, tuşlar ve düğmeler. Yazdığı alanlar: fp.in.* ve fp.p.yaw / fp.p.pitch.
// Olaylar yalnız biriktirir; hepsi karede bir kez update içinde uygulanır (attackEdge, blockEdge tam bir kare true kalır).
// fp.in.skill: bu karede basılan yetenek (ability_contract.js → IDS), yoksa ''. Okuyan skills.js.
//   Tuşlar FP_KEYS'ten, yan fare düğmeleri FP_MOUSE'tan. fp.in.aimHeld: mızrağın tuşu ya da düğmesi basılı.
//   aimLost: basılı mızrak bırakılmadı, elden alındı (odak, kilit, Tab): bir kare true, skills.js atmaz, vazgeçer.
// fp.in.orderEdge: bu karede basılan ordu emri; fp.in.filterCycleEdge: emri alacak sınıf değişsin;
//   fp.in.mapEdge: M, bütün harita açılsın / kapansın. Üçünü de hud.js okur.
// Tab (fp.in.tactical) fareyi serbest bırakır: arayüz düğmelerine tıklanır, bakış ve silah durur, yürüyüş ve tuşlar sürer.
// Dinleyiciler enter'da eklenir, exit'te kalkar; çıkışta basılı kalanların artığını kuşbakışından önce afterKey/afterMouse yutar.
import { fp, MODE } from './state.js';
import { FP_KEYS, FP_MOUSE } from './ability_contract.js';
import { clamp } from './mathpool.js';

const DEG = Math.PI / 180;
const PITCH_MIN = -65 * DEG, PITCH_MAX = 70 * DEG;
const BASE = 0.0021;            // hassasiyet 1 iken bir fare adımı kaç radyan
const SENS_KEY = 'kule_fp_sens';
const JUMP = 320;               // 16 ms'de bundan büyük adım insan eli değildir (kilit alınırken / odak dönerken sürücü sıçraması)
const RELOCK_MS = 1350;         // Chrome, ESC'den sonra ~1,25 sn yeni kilit vermez
const CALM_MS = 350;            // oyuncunun istemediği çıkıştan (ölüm…) sonra savrulan tıklamalar kuşbakışına işlemez

// Fiziksel tuş -> eylem (klavye düzeninden bağımsız)
const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const AIMED = 'spear';          // basılı tutularak nişan alınan tek yetenek
// Ordu emirleri yeteneklerin boş bıraktığı tuşlarda: C ve 1–7 (sayı takımı da olur). T: emri alacak sınıf
const ORDER = {
  KeyC: 'follow', Digit1: 'behind', Digit2: 'flank', Digit3: 'surround', Digit4: 'charge', Digit5: 'hold', Digit6: 'retreat', Digit7: 'reform',
  Numpad1: 'behind', Numpad2: 'flank', Numpad3: 'surround', Numpad4: 'charge', Numpad5: 'hold', Numpad6: 'retreat', Numpad7: 'reform',
};
const PASS = new Set(['F5', 'F11', 'F12']);     // tarayıcıya bırakılanlar; ötekiler (Ctrl+S, Ctrl+D, F3, Alt…) savaşı bölmesin

const down = new Set();         // basılı fiziksel tuşlar: W ve ↑ birlikteyken birini bırakmak yürüyüşü kesmez
let ctx = null;
let on = false;                 // dinleyiciler ekli
let locked = false, pending = false, free = false;   // free: tarayıcı kilidi hiç vermiyor, kilitsiz bakış
let cursor = false, dropped = false;                 // Tab imleci açık; kilidi biz bıraktık (ESC değil), haberi yolda
let raw = true;                 // unadjustedMovement destekleniyor
let rejects = 0, retry = 0, askedAt = 0, rejectAt = 0, openAt = 0;   // openAt: ESC'den sonra kilidin yeniden istenebileceği an
let dx = 0, dy = 0, lastMove = 0, ignoreUntil = 0;
let edgeA = false, edgeB = false, skill = '', skill2 = '';     // skill2: aynı karede basılan ikinci yetenek, sonraki kareye
let aimKey = '', aimBtn = 0, lost = false;                      // mızrağı omuzda tutan tuş (e.code) ve düğme (e.buttons biti)
let order = '', nextKind = false, mapKey = false;
let btn = 0, ctrl = false, wanted = false, calmUntil = 0;       // basılı fare düğmeleri; Ctrl basılı; çıkışı oyuncu istedi
fp.in.skill = '';
export let aimLost = false;
let sens = clamp(Number(read()) || 1, 0.2, 5);

function read() { try { return localStorage.getItem(SENS_KEY); } catch { return null; } }

function setSens(v) {
  sens = clamp(Math.round(v * 20) / 20, 0.2, 5);
  try { localStorage.setItem(SENS_KEY, sens); } catch { /* gizli pencere */ }
  ctx.toast(`Fare hassasiyeti: ${sens.toFixed(2).replace('.', ',')}`, { dur: 900 });
}

/** Omuzdaki mızrak elden alındı: tuşun bırakılması atış sayılmasın */
function dropAim() {
  if (aimKey || aimBtn || fp.in.aimHeld) lost = true;
  aimKey = ''; aimBtn = 0;
  fp.in.aimHeld = false;
}

/** Basılı kalan her şeyi bırak (odak kaybı, kilit kaybı, giriş ve çıkış) */
function release() {
  down.clear();
  dropAim();
  dx = dy = 0;
  edgeA = edgeB = false;
  skill = skill2 = order = '';
  nextKind = mapKey = cursor = false;
  const i = fp.in;
  i.skill = i.orderEdge = '';
  i.tactical = i.filterCycleEdge = i.mapEdge = false;
  i.active = i.run = i.attack = i.attackEdge = i.block = i.blockEdge = false;
  i.fwd = i.right = i.yawRate = i.pitchRate = 0;
}

// ---------------------------------------------------------------- fare kilidi

function unlock() { dropped = true; document.exitPointerLock(); }

/** Tab imlecini aç / kapat: komutan gözünden çıkmadan fare serbest kalır */
function setCursor(want) {
  if (!on || want === cursor || (want && fp.mode !== MODE.FPS)) return;
  cursor = fp.in.tactical = want;
  if (!want) document.activeElement?.blur?.();              // sahaya dönüldü: sohbet yazısı biter
  dx = dy = 0;
  edgeA = edgeB = fp.in.attack = fp.in.block = false;
  dropAim();
  clearTimeout(retry);
  ctx.canvas.style.cursor = !want && free ? 'none' : '';
  if (want) { if (locked) unlock(); }
  else if (!free) lock();                                   // kilidin bırakıldığı haberi yoldaysa onLockChange yeniden ister
}

function lock() {
  const now = performance.now();
  if (!on || locked || cursor || (pending && now - askedAt < RELOCK_MS)) return;      // yanıtsız kalan istek fareyi ölü bırakmaz
  clearTimeout(retry);
  if (now < openAt) { retry = setTimeout(lock, openAt - now); return; }     // tarayıcının yasak süresi: boşuna reddedilme
  pending = true; askedAt = now;
  const el = ctx.canvas;
  let p;
  // unadjustedMovement: işletim sisteminin fare ivmesi olmadan ham hareket
  try { p = raw ? el.requestPointerLock({ unadjustedMovement: true }) : el.requestPointerLock(); } catch { p = el.requestPointerLock(); }
  if (!p?.then) return;                                     // eski tarayıcı: sonuç yalnız olaylarla gelir
  p.catch((e) => {
    if (e?.name !== 'NotSupportedError' || !on) throw e;
    raw = false;
    return el.requestPointerLock();                         // ham hareket desteklenmiyor
  }).then(onGranted, onRefused);
}

function onGranted() {
  pending = false;
  if (!on) document.exitPointerLock();                      // kilit, çıkıştan sonra geldi
}

/** Söz vermeyen tarayıcıda çıkıştan sonra gelen kilit de bırakılır */
function onStray() {
  document.removeEventListener('pointerlockchange', onStray);
  if (!on && document.pointerLockElement) document.exitPointerLock();
}

function onRefused() {
  if (!pending) return;                                     // söz ve pointerlockerror aynı reddi iki kez bildirir
  pending = false;
  if (!on || locked) return;
  const now = performance.now();
  // Art arda tıklama tek ret sayılır: üç ayrı denemenin üçü de geri çevrildiyse tarayıcı kilidi gerçekten vermiyordur
  if (navigator.userActivation?.isActive !== false && now - rejectAt > RELOCK_MS * 0.9) { rejects++; rejectAt = now; }
  if (rejects >= 3) {
    free = true;                                            // gömülü pencere vb.: kilitsiz devam (her tıklama kilidi yeniden ister)
    ctx.canvas.style.cursor = 'none';
    return;
  }
  retry = setTimeout(lock, RELOCK_MS);                      // kendiliğinden yeniden dener; "tıkla" yazısı hud.js'te
}

function onLockChange() {
  const now = document.pointerLockElement === ctx.canvas;
  if (now === locked) return;
  locked = now;
  pending = false;
  if (locked) {
    if (cursor) return unlock();                            // istek yoldayken imleç yeniden açıldı
    rejects = 0; free = false;
    clearTimeout(retry);
    ctx.canvas.style.cursor = '';
    dx = dy = 0;
    ignoreUntil = performance.now() + 60;                   // kilit anında imleç merkeze taşınır
    return;
  }
  if (dropped) { dropped = false; if (!cursor) lock(); return; }
  release();
  // Pencere odaktayken kilidi yalnız ESC bırakır (tarayıcı tuşu sayfaya vermez). Odak kaybı guard.js'in işi.
  if (document.hasFocus() && !document.hidden) { openAt = performance.now() + RELOCK_MS; leave(); }
}

/** Oyuncunun istediği çıkış */
function leave() { wanted = true; ctx.exitFp('esc'); }

// ---------------------------------------------------------------- olaylar

const live = () => (locked || free) && !cursor;

/** Bırakılışı bildirilmeyen Shift (iki Shift birlikte basılıyken Windows'ta olur) koşuyu açık bırakmasın */
function shiftSeen(e) { if (!e.shiftKey && e.isTrusted) { down.delete('ShiftLeft'); down.delete('ShiftRight'); } }

function onMove(e) {
  btn = e.buttons;
  if (!live()) return;
  shiftSeen(e);
  // Pencere dışında bırakılan düğmenin mouseup'ı gelmez
  if (!(e.buttons & 1)) fp.in.attack = false;
  if (!(e.buttons & 2)) fp.in.block = false;
  if (!(e.buttons & aimBtn)) aimBtn = 0;
  const t = e.timeStamp, limit = JUMP * clamp((t - lastMove) / 16, 1, 5);
  lastMove = t;
  if (t < ignoreUntil || Math.abs(e.movementX) > limit || Math.abs(e.movementY) > limit) return;
  dx += e.movementX;
  dy += e.movementY;
}

function onDown(e) {
  btn = e.buttons;
  if (!live()) {
    if (e.button === 0 && e.target !== ctx.canvas) return;  // arayüz düğmesi: tıklama ona gider
    eat(e);
    if (e.button === 0) { if (cursor) setCursor(false); else lock(); }     // kilitleyen tıklama saldırı sayılmaz
    return;
  }
  eat(e);
  if (free && performance.now() - askedAt > RELOCK_MS) lock();
  if (e.button === 0) fp.in.attack = edgeA = true;
  else if (e.button === 2) fp.in.block = edgeB = true;
  else if (FP_MOUSE[e.button]) {
    pressSkill(FP_MOUSE[e.button]);
    if (FP_MOUSE[e.button] === AIMED) aimBtn = 1 << e.button;          // e.buttons: 3. düğme 8, 4. düğme 16
  }
}

function onUp(e) {
  btn = e.buttons;
  if (e.button === 0) fp.in.attack = false;
  else if (e.button === 2) fp.in.block = false;
  else if (1 << e.button === aimBtn) aimBtn = 0;
  if (live() || e.button) eat(e);                           // farenin geri/ileri düğmesi sayfadan çıkarmasın
}

/** Yetenek sıraya girer: tuş ya da çubuktaki yuvaya tıklama (hud.js) */
export function pressSkill(s) { if (!skill) skill = s; else if (s !== skill) skill2 = s; }

function onKey(e) {
  ctrl = e.ctrlKey || e.metaKey;
  if (e.code === 'Escape') { eat(e); leave(); return; }
  shiftSeen(e);
  // Ctrl, Alt ve Shift eylemi değiştirmez: parmağı Ctrl'e değen oyuncu durmaz, Ctrl+D yer imi açmaz (Ctrl+W/T/N engellenemez)
  const s = FP_KEYS[e.code];
  if (s) {
    eat(e);
    if (!e.repeat && !e.metaKey) { pressSkill(s); if (s === AIMED) aimKey = e.code; }
    return;
  }
  const o = ORDER[e.code];
  if (o || e.code === 'KeyT') {
    eat(e);
    if (e.repeat || e.metaKey) return;
    if (o) order = o; else nextKind = true;
    return;
  }
  if (e.code === 'KeyM') { eat(e); if (!e.repeat && !e.metaKey) mapKey = true; return; }
  if (e.code === 'Tab' && !ctrl && !e.altKey) { eat(e); if (!e.repeat) setCursor(!cursor); return; }
  if (MOVE.has(e.code)) { down.add(e.code); eat(e); return; }
  // [ ve ]: fiziksel yerinden (Türkçe düzende ğ ü) ya da yazdığı işaretten
  const d = e.key === '[' || e.code === 'BracketLeft' ? -1 : e.key === ']' || e.code === 'BracketRight' ? 1 : 0;
  if (d) { eat(e); setSens(sens * (1 + d * 0.1) + d * 0.01); return; }
  if (!PASS.has(e.code) && !(e.altKey && e.code === 'F4') && !(ctrl && e.shiftKey)) e.preventDefault();   // Ctrl+Shift: geliştirici araçları
  e.stopImmediatePropagation();                             // RTS kısayolları duymasın
}

/** Bırakma olayı durdurulmaz: tuş kuşbakışındayken basıldıysa oradaki dinleyici de bırakıldığını görmeli */
function onKeyUp(e) {
  ctrl = e.ctrlKey || e.metaKey;
  down.delete(e.code);
  if (e.code === aimKey) aimKey = '';
  shiftSeen(e);
  if (e.key === 'Meta') { down.clear(); aimKey = ''; }                       // macOS, Cmd basılıyken bırakılan tuşları bildirmez
}

/** Ctrl basılıyken W'ye basıldı: tarayıcı sekmeyi kapatmadan önce sorsun. F5 ve olağan kapatma sorulmaz. */
function onUnload(e) { if (ctrl) { e.preventDefault(); e.returnValue = ''; } }

function eat(e) { e.preventDefault(); e.stopImmediatePropagation(); }
/** Sohbet yazılırken (js/chat.js) fare serbest kalır, bitince savaşa dönülür. Tuşları sohbet kendisi tutar. Pencere değişince kutu odağını geri alır */
function onFocus(e) { if (e.target.tagName === 'INPUT' && document.hasFocus()) setCursor(e.type === 'focusin'); }
/** Tekerlek yalnız açık sohbet listesini kaydırır */
function onWheel(e) { if (!cursor || !e.target.closest?.('.sh-liste')) eat(e); }
function onHidden() { if (document.hidden) release(); }
function onBlur(e) { if (e.target === window) release(); }     // yakalama evresi: düğmelerin odak kaybı da buraya uğrar

// Çıkıştan sonra. Yalnız basılı tutulan son tuş yinelenir: yeni bir tuşa basılınca artık kalmamıştır
function afterKey(e) { if (e.repeat) eat(e); else window.removeEventListener('keydown', afterKey, true); }
/** İçeride basılmış düğmenin bırakılışı (ardından gelen click ve menü dahil) ile sakinlik süresindeki tıklamalar yutulur */
function afterMouse(e) {
  const now = performance.now(), up = e.type === 'pointerup' || e.type === 'mouseup';
  if (!up && now > calmUntil) { quiet(false); return; }     // ilk yeni basış (ya da Enter'ın tıklaması) kuşbakışınındır
  if (up) calmUntil = Math.max(calmUntil, now + 60);
  eat(e);
}
const AFTER = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick', 'contextmenu'];
function quiet(yes) { for (const t of AFTER) window[yes ? 'addEventListener' : 'removeEventListener'](t, afterMouse, OPT); }

const LISTENERS = [
  [document, 'pointerlockchange', onLockChange], [document, 'pointerlockerror', onRefused], [document, 'visibilitychange', onHidden],
  [window, 'mousemove', onMove], [window, 'mousedown', onDown], [window, 'mouseup', onUp],
  [window, 'keydown', onKey], [window, 'keyup', onKeyUp], [window, 'blur', onBlur],
  [window, 'contextmenu', eat], [window, 'wheel', onWheel], [document, 'focusin', onFocus], [document, 'focusout', onFocus], [window, 'beforeunload', onUnload],
];
const OPT = { capture: true, passive: false };

const held = (a, b) => (down.has(a) || down.has(b) ? 1 : 0);

export default {
  name: 'input',

  enter(c) {
    ctx = c;
    release();
    rejects = rejectAt = btn = 0;
    free = locked = ctrl = wanted = dropped = false;
    quiet(false);
    window.removeEventListener('keydown', afterKey, true);
    document.removeEventListener('pointerlockchange', onStray);
    document.activeElement?.blur?.();                       // odak göz düğmesinde kalırsa boşluk/enter onu tıklar
    if (!on) for (const [t, ev, fn] of LISTENERS) t.addEventListener(ev, fn, OPT);
    on = true;
    lock();                                                 // göz düğmesine basış hâlâ geçerli kullanıcı jestidir
  },

  update() {
    const i = fp.in, p = fp.p, playing = fp.mode === MODE.FPS && (cursor || live());
    i.active = playing;
    aimLost = lost; lost = false;
    if (!playing) {                                         // dalışta biriken bakış ve tıklama atılır, basılı tuşlar korunur
      dx = dy = 0;
      edgeA = edgeB = false;
      skill = skill2 = order = i.skill = i.orderEdge = '';
      nextKind = mapKey = i.filterCycleEdge = i.mapEdge = false;
      i.fwd = i.right = i.yawRate = i.pitchRate = 0;
      i.run = i.attackEdge = i.blockEdge = i.aimHeld = false;
      aimKey = ''; aimBtn = 0;
      return;
    }
    const k = BASE * sens, yaw = -dx * k;
    const pitch = clamp(p.pitch - dy * k, PITCH_MIN, PITCH_MAX);
    const f = fp.dt > 0 ? Math.min(1, fp.dt * 30) : 0;      // hız yalnız silah salınımı için hafif yumuşatılır, bakış ham kalır
    i.yawRate += (yaw / (fp.dt || 1) - i.yawRate) * f;
    i.pitchRate += ((pitch - p.pitch) / (fp.dt || 1) - i.pitchRate) * f;
    p.yaw += yaw;
    if (p.yaw > Math.PI) p.yaw -= Math.PI * 2; else if (p.yaw < -Math.PI) p.yaw += Math.PI * 2;
    p.pitch = pitch;
    dx = dy = 0;

    i.fwd = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    i.right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    i.run = held('ShiftLeft', 'ShiftRight') === 1;
    i.attackEdge = edgeA; i.blockEdge = edgeB;
    i.skill = skill; skill = skill2; skill2 = '';
    i.aimHeld = !!aimKey || aimBtn > 0;
    i.orderEdge = order; i.filterCycleEdge = nextKind; i.mapEdge = mapKey;
    order = '';
    edgeA = edgeB = nextKind = mapKey = false;
  },

  exit() {
    clearTimeout(retry);
    if (on) {
      for (const [t, ev, fn] of LISTENERS) t.removeEventListener(ev, fn, OPT);
      window.addEventListener('keydown', afterKey, true);
      calmUntil = wanted ? 0 : performance.now() + CALM_MS;
      if (btn || !wanted) quiet(true);
      if (pending) document.addEventListener('pointerlockchange', onStray);
    }
    on = false;
    locked = pending = free = dropped = false;
    if (ctx) ctx.canvas.style.cursor = '';
    release();
  },
};
