// Su derinliği: haritanın yükseklik ızgarasından (map_*.kfp). Komutan gözü (fp/water.js) ve kuşbakışı (su.js) aynı kıyıyı, aynı sığlığı okur.
import { turn } from './fp/jobs.js';

export const TOP = -0.2, SPAN = 2.2;          // derinlik dokusu: 1 = TOP metre, 0 = TOP - SPAN

/** { data: RGBA (r: zemin yüksekliği, g: açık deniz payı — kenarı yumuşak, b ve a: akış, 128 = durgun), seaMask } */
export async function derinlik(H, M) {
  const { cols, rows, hScale } = M, n = cols * rows, wet = M.waterY * hScale, data = new Uint8Array(n * 4);
  const seaMask = new Uint8Array(n), stack = new Int32Array(n);
  let top = 0;
  stack[top++] = 0; seaMask[0] = 1;                          // köşe her haritada açık denizdir: taşkın doldurma
  while (top) {
    const i = stack[--top], x = i % cols;
    if (x > 0 && !seaMask[i - 1] && H[i - 1] < wet) { seaMask[i - 1] = 1; stack[top++] = i - 1; }
    if (x < cols - 1 && !seaMask[i + 1] && H[i + 1] < wet) { seaMask[i + 1] = 1; stack[top++] = i + 1; }
    if (i >= cols && !seaMask[i - cols] && H[i - cols] < wet) { seaMask[i - cols] = 1; stack[top++] = i - cols; }
    if (i < n - cols && !seaMask[i + cols] && H[i + cols] < wet) { seaMask[i + cols] = 1; stack[top++] = i + cols; }
  }
  await turn();                                              // hazırlık kuşbakışını takmasın
  // İki yönlü tarama: deniz maskesi kıyıdan içeri ~6 hücrede söner (nehir ağzında sert sınır olmaz)
  const m = new Uint8Array(n), fall = 42;
  for (let i = 0; i < n; i++) m[i] = seaMask[i] ? 255 : Math.max(0, (i % cols ? m[i - 1] : 0) - fall, (i >= cols ? m[i - cols] : 0) - fall);
  for (let i = n - 1; i >= 0; i--) m[i] = Math.max(m[i], ((i + 1) % cols ? m[i + 1] : 0) - fall, (i < n - cols ? m[i + cols] : 0) - fall);
  await turn();
  for (let i = 0; i < n; i++) {
    data[i * 4] = Math.max(0, Math.min(255, Math.round(((H[i] / hScale - TOP) / SPAN + 1) * 255)));
    data[i * 4 + 1] = m[i];
    data[i * 4 + 2] = data[i * 4 + 3] = 128;
  }
  return { data, seaMask };
}
