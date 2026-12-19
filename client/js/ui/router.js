// Ekran yığını. Kural: maç içinde yığın BOŞTUR (clear) ve geri tuşu uygulamayı asla kapatmaz,
// oyun içi menüyü açar (main.js/lobbyUi.js). Ana ekran yığının tabanıdır ve tek başına pop edilemez.
const stack = [];

export const Router = {
  push(screen, props) {
    stack.at(-1)?.hide?.();
    const s = screen.create(props);
    stack.push(s);
    s.show?.();
    return s;
  },
  pop() {
    if (stack.length <= 1) return false;
    stack.pop().destroy?.();
    stack.at(-1)?.show?.();
    return true;
  },
  replace(screen, props) {
    stack.pop()?.destroy?.();
    return this.push(screen, props);
  },
  reset(screen, props) {
    this.clear();
    return this.push(screen, props);
  },
  /** Yığını tamamen boşaltır (maç başlarken). Boş yığında geri tuşu pop/quit yapmaz. */
  clear() {
    while (stack.length) stack.pop().destroy?.();
  },
  /** Belirli bir ekran tipine kadar geri sar (o ekran kalır) */
  popTo(screen) {
    while (stack.length > 1 && stack.at(-1).type !== screen.type) stack.pop().destroy?.();
    stack.at(-1)?.show?.();
  },
  top() { return stack.at(-1) || null; },
  has(screen) { return stack.some((s) => s.type === screen.type); },
  get size() { return stack.length; },
};
