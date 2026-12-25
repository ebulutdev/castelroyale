// Vuruş hissi parça atlası: ayrı iş parçacığında, işlemcide çizilir. Ana iş parçacığında ekran kartıyla çizilince geçişli
// dolguların ilk derlemesi kuşbakışını maç başında 70-100 ms donduruyordu.
import { serve } from './jobs.js';

export const T_SOFT = 0, T_PUFF = 1, T_PUFF2 = 2, T_FLAME = 3, T_STREAK = 4, T_STAR = 5, T_RING = 6;

/** Parça karoları (4×2, 128 px). Beyaz çizilir; rengi örnek verir. Duman öbekleri üstten aydınlık. */
function drawParts(g) {
  const Z = 128;
  const blob = (x, y, r, l, a) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(${l},${l},${l},${a})`); q.addColorStop(0.5, `rgba(${l},${l},${l},${a * 0.55})`); q.addColorStop(1, `rgba(${l},${l},${l},0)`);
    g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const cell = (n, fn) => { g.save(); g.translate((n % 4) * Z, Math.floor(n / 4) * Z); g.beginPath(); g.rect(1, 1, Z - 2, Z - 2); g.clip(); fn(); g.restore(); };
  cell(T_SOFT, () => { blob(64, 64, 62, 255, 0.85); blob(64, 64, 26, 255, 1); });
  let n = 7;
  const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (const t of [T_PUFF, T_PUFF2]) cell(t, () => {
    for (let i = 0; i < 46; i++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * 36, x = 64 + Math.cos(a) * q, y = 64 + Math.sin(a) * q, s = 12 + r() * 16;
      blob(x, y, Math.min(s, 62 - q), 175 + Math.round((1 - y / Z) * 80), 0.34);
    }
  });
  cell(T_FLAME, () => {                      // yumuşak kenarlı, eğri dil
    blob(64, 82, 44, 255, 0.3);
    for (let i = 0; i < 34; i++) { const k = i / 33; blob(64 + Math.sin(k * 5.2 + 0.6) * 9 * k + (r() - 0.5) * 40 * (1 - k), 90 - k * 74, 32 - k * 24, 255, 0.15); }
  });
  cell(T_STREAK, () => { g.scale(0.32, 1); g.translate(136, 0); blob(64, 64, 62, 255, 0.9); blob(64, 64, 34, 255, 1); });
  cell(T_STAR, () => {
    for (const [sx, sy] of [[1, 0.05], [0.05, 1]]) { g.save(); g.translate(64, 64); g.rotate(0.35); g.scale(sx, sy); blob(0, 0, 62, 255, 1); blob(0, 0, 40, 255, 1); g.restore(); }
    blob(64, 64, 18, 255, 0.9);
  });
  cell(T_RING, () => {
    const q = g.createRadialGradient(64, 64, 34, 64, 64, 62);
    q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.6, 'rgba(255,255,255,.12)'); q.addColorStop(0.86, 'rgba(255,255,255,.95)'); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q; g.fillRect(0, 0, Z, Z);
  });
}

/** () → { px } (512×256 RGBA) */
export function build() {
  const g = new OffscreenCanvas(512, 256).getContext('2d', { willReadFrequently: true });
  drawParts(g);
  return { px: g.getImageData(0, 0, 512, 256).data };
}
serve(build);
