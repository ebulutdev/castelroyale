// Kule İttifakı — ortak hava. Kuşbakışı (scene/world.js, weather_gpu.js) ve komutan gözü (fp/sky, flora, weather, water)
// aynı rüzgârı, aynı bulut gölgesini ve aynı hava olayını buradan okur: mod değişince gölge de tipi de yerinde kalır.
// Hava oyun saatinden (mevsim, ilerleme) hesaplanır; bütün oyuncularda aynı anda yağar. Bellek ayırmaz.

/** Esintinin gittiği yön (dünya, birim): X = ekranda sağ, Z = ekranda aşağı */
export const WIND_X = 0.83, WIND_Z = 0.558;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (p, a, b, k) => smooth(a, a + k, p) * (1 - smooth(b - k, b, p));

/** Yağmur (0..1): yalnız gündüz pencerelerinde */
export function rainAt(season, p) {
  return season === 'spring' ? 0.8 * bump(p, 0.40, 0.66, 0.05) : season === 'autumn' ? bump(p, 0.46, 0.72, 0.05) : 0;
}

/** Tipi (0..1): kışın üç dalga; aralarında hava açılır, ordular birbirini görür */
export function stormAt(season, p) {
  return season === 'winter' ? Math.max(0.85 * bump(p, 0.15, 0.32, 0.06), bump(p, 0.46, 0.63, 0.06), 0.8 * bump(p, 0.84, 0.97, 0.05)) : 0;
}

// ---------------------------------------------------------------- bulut gölgesi

export const SHADE_N = 128;              // döşenen desenin kenarı (örnek)
export const SHADE_M = 104;              // dünyadaki eni (m)
const SHADE_SPEED = 2.1;                 // m/sn
let field = null;

/** Döşenen bulut örtüsü (0..255). Değerler eşit dağılır: `v > 1 - k` gökyüzünün tam k kadarını örter. */
export function cloudField() {
  if (field) return field;
  const N = SHADE_N, v = new Float32Array(N * N);
  let seed = 221745;                     // 320 tohum içinden: döşenince satır ya da sütun boyunca yığılmayan desen
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  // Eğim gürültüsü, örgüsü dalgayla bükülür: değer gürültüsü ızgaraya dik, cetvelle çizilmiş gibi kenarlar veriyordu
  const T = (Math.PI * 2) / N, B = N * 0.045;
  for (const [cells, amp] of [[4, 1], [6, 0.6], [13, 0.32], [27, 0.16]]) {
    const gx = new Float32Array(cells * cells), gy = new Float32Array(cells * cells);
    for (let i = 0; i < gx.length; i++) { const a = rnd() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const kose = (i, j, dx, dy) => { const c = (j % cells) * cells + (i % cells); return gx[c] * dx + gy[c] * dy; };
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = ((x + N + B * (Math.sin(T * y + 0.8) + 0.6 * Math.sin(T * (2 * y + x) + 2.1))) / N) * cells;
      const w = ((y + N + B * (Math.sin(T * x + 3.7) + 0.6 * Math.sin(T * (2 * x - y) + 5.2))) / N) * cells;
      const i = u | 0, j = w | 0, p = u - i, q = w - j, a = smooth(0, 1, p), b = smooth(0, 1, q);
      v[k] += amp * ((kose(i, j, p, q) * (1 - a) + kose(i + 1, j, p - 1, q) * a) * (1 - b)
        + (kose(i, j + 1, p, q - 1) * (1 - a) + kose(i + 1, j + 1, p - 1, q - 1) * a) * b);
    }
  }
  const sorted = v.slice().sort();       // sıra → değer: örtü oranı kesin olsun
  field = new Uint8Array(N * N);
  for (let i = 0; i < v.length; i++) {
    let lo = 0, hi = sorted.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v[i]) lo = m + 1; else hi = m; }
    field[i] = (lo / (sorted.length - 1)) * 255;
  }
  return field;
}

/** Desenin o anki kayması (m, 0..SHADE_M). İki mod da aynı saati okur. axis: 0 = X, 1 = Z */
export function cloudOffset(axis) {
  return ((performance.now() / 1000) * SHADE_SPEED * (axis ? WIND_Z : WIND_X)) % SHADE_M;
}
