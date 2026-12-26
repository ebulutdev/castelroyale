// Kan ayarı: 2 = Tam (kopma + kan), 1 = Az (kopma yok, az kan), 0 = Kapalı (kan, ölü beden ve asılı adam yok). Cihazda saklanır; ilk açılışta telefonda Az, bilgisayarda Tam.
const KEY = 'kule_kan', NAMES = ['kapali', 'az', 'tam'];
let now = -1;

export function level() {
  if (now < 0) { let v = null; try { v = localStorage.getItem(KEY); } catch { /* gizli pencere */ } now = NAMES.indexOf(v); if (now < 0) now = globalThis.matchMedia?.('(pointer: coarse)').matches ? 1 : 2; }
  return now;
}

export function setLevel(v) {
  now = Math.max(0, Math.min(2, v | 0));
  try { localStorage.setItem(KEY, NAMES[now]); } catch { /* gizli pencere */ }
  return now;
}
