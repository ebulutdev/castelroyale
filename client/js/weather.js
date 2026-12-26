// Kule İttifakı — ortak hava. Kuşbakışı (scene/world.js, weather_gpu.js) ve komutan gözü (fp/sky, flora, weather, water)
// aynı rüzgârı, aynı bulut gölgesini ve aynı hava olayını buradan okur: mod değişince gölge de tipi de yerinde kalır.
// Hava oyun saatinden (mevsim, ilerleme) hesaplanır; bütün oyuncularda aynı anda yağar. Bellek ayırmaz.

/** Esintinin gittiği yön (dünya, birim): X = ekranda sağ, Z = ekranda aşağı */
export const WIND_X = 0.83, WIND_Z = 0.558;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (p, a, b, k) => smooth(a, a + k, p) * (1 - smooth(b - k, b, p));

const S5 = ['spring', 'summer', 'autumn', 'frost', 'winter'];
/** Mevsimlerin payı (out[5]: ilkbahar, yaz, sonbahar, kırağı, kış). scene.js _computeSoftSeasonState ile aynı geçiş eğrileri */
export function seasonMix(season, p, out) {
  out.fill(0);
  p = clamp01(p);
  const kis = season === 'winter', a = kis ? 3 : Math.max(0, S5.indexOf(season)), b = kis ? smooth(0, 0.65, p) : smooth(season === 'autumn' ? 0.42 : 0.45, 1, p);
  out[a] = 1 - b;
  if (a < 4) out[a + 1] = b;
}

// Maçın havası: ilkbahar açık → yağmurlu alacakaranlık · yaz ay gecesi → açık · sonbahar fırtınalı gece → kapalı gün, çisenti · kış tipi, açık gece

/** Yağmur (0..1) */
export function rainAt(season, p) {
  return season === 'spring' ? 0.85 * bump(p, 0.40, 0.68, 0.06) : season === 'autumn' ? Math.max(bump(p, 0.05, 0.38, 0.05), 0.42 * bump(p, 0.52, 0.78, 0.06)) : 0;
}

/** Kapalı gök (0..1): yağmurun önünde toplanır, ardında dağılır */
export function overcastAt(season, p) {
  return season === 'spring' ? bump(p, 0.33, 0.76, 0.09) : season === 'autumn' ? Math.max(bump(p, 0, 0.44, 0.05), 0.85 * bump(p, 0.40, 0.86, 0.08)) : 0;
}

/** Yağmur bulutunun gündüze çöken loşluğu (0..1). Gece değildir: gece karosu istemez, meşaleler yanar */
export function duskAt(season, p) {
  return season === 'spring' ? bump(p, 0.36, 0.73, 0.09) : 0;
}

const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const FLASH_SLOT = 9;                    // sn: her dilimde en çok bir çakma (saniyede üç parlamanın çok altında)
const rnd01 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
let saat0 = -1, saatT = 0;
/** Oyun saatinin kareler arasında akan hâli: sunucu saniyede birkaç kez bildirir */
function akan(elapsed) {
  const now = performance.now() / 1000;
  if (elapsed !== saat0) { saat0 = elapsed; saatT = now; }
  return elapsed + Math.min(0.6, now - saatT);
}

/** Uzak şimşek: .k ışık (0..1), .no kaçıncı çakma (yönü ve sesi bundan türer), .age çakmadan beri geçen sn (yoksa -1). Tek nesne döner, saklanmaz. */
export const cak = { k: 0, no: 0, age: -1 };          // sfx.js gök gürültüsü için son çakmayı buradan okur
export function flashAt(season, p, elapsed) {
  cak.k = 0; cak.age = -1;
  const guc = season === 'autumn' ? bump(p, 0.07, 0.36, 0.03) : 0;
  if (guc < 0.3) return cak;
  const t = akan(elapsed || 0), i = Math.floor(t / FLASH_SLOT), a = t - i * FLASH_SLOT - (0.5 + rnd01(i) * (FLASH_SLOT - 4));
  if (rnd01(i + 0.5) > 0.78 || a < 0) return cak;
  cak.no = i; cak.age = a;
  const iki = rnd01(i + 0.25) > 0.45 && a > 0.16 ? 0.62 * Math.exp(-(a - 0.16) * 7) : 0;         // kimi çakmanın ardı bir kez daha parlar
  cak.k = calm?.matches ? 0.25 * smooth(0, 0.4, a) * (1 - smooth(0.6, 1.6, a)) : guc * Math.min(1, a / 0.03) * Math.min(1, 0.95 * Math.exp(-a * 9) + iki);
  return cak;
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
