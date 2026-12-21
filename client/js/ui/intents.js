// Ortak niyet katmanı: ekranlar yalnız niyet dinler (back / confirm / ready), hangi aygıttan geldiğini bilmez.
// Klavye + basit gamepad (A=confirm, B=back, X=ready). Tam Steam Deck odak gezinmesi Aşama 7'de eklenecek.
const bus = new EventTarget();
export const Intents = {
  emit(name, detail) { bus.dispatchEvent(new CustomEvent(name, { detail })); },
  on(name, fn) { const h = (e) => fn(e.detail); bus.addEventListener(name, h); return () => bus.removeEventListener(name, h); },
};

let lastInput = 'pointer';
function setInput(kind) {
  if (lastInput === kind) return;
  lastInput = kind;
  document.documentElement.dataset.input = kind;
}
export const currentInput = () => lastInput;

export function initIntents() {
  document.documentElement.dataset.input = matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer';
  lastInput = document.documentElement.dataset.input;
  window.addEventListener('pointerdown', (e) => setInput(e.pointerType === 'touch' ? 'touch' : 'pointer'), { passive: true, capture: true });
  window.addEventListener('keydown', (e) => {
    setInput('pointer');
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (e.key === 'Escape') { if (typing) document.activeElement.blur(); Intents.emit('back', { source: 'key' }); }
    else if (!typing && e.key.toLowerCase() === 'f') Intents.emit('ready', { source: 'key' });
  });
  // Gamepad: kenar tetiklemeli düğme okuma (rAF)
  const prev = new Map();
  const poll = () => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const map = { 0: 'confirm', 1: 'back', 2: 'ready' };
      for (const [bi, intent] of Object.entries(map)) {
        const pressed = !!gp.buttons[bi]?.pressed;
        const key = `${gp.index}:${bi}`;
        if (pressed && !prev.get(key)) {
          setInput('gamepad');
          if (intent === 'confirm' && document.activeElement && document.activeElement !== document.body) document.activeElement.click?.();
          else Intents.emit(intent, { source: 'gamepad' });
        }
        prev.set(key, pressed);
      }
    }
    requestAnimationFrame(poll);
  };
  window.addEventListener('gamepadconnected', () => { setInput('gamepad'); }, { once: false });
  requestAnimationFrame(poll);
}
