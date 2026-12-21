// Düzen profili: ekran boyutu + giriş türü → <html data-layout="desktop|handheld|phone">
export function pickLayout() {
  const w = innerWidth;
  const h = innerHeight;
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (Math.min(w, h) < 560 || (coarse && w < 760)) return 'phone';
  if (coarse || (w <= 1280 && h <= 800 && document.documentElement.dataset.input === 'gamepad')) return 'handheld';
  return 'desktop';
}
export function initLayout() {
  const apply = () => { document.documentElement.dataset.layout = pickLayout(); };
  apply();
  addEventListener('resize', apply, { passive: true });
  addEventListener('orientationchange', apply, { passive: true });
}
