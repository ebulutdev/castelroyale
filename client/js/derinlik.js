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

export const UZAK_M = 32;                     // kıyı uzaklığı kanalı: 1 = UZAK_M metre ve ötesi

/**
 * Her su hücresinin en yakın karaya uzaklığı (m, en çok UZAK_M); kara 0. İki geçişli Chamfer: ileri ve geri birer tarama, hücre başına
 * 16 komşu (yandaki, çapraz, at hamlesi). Gerçek uzaklıktan en çok %3 sapar, 701 × 626 ızgarada ~5 ms sürer. ara(): her 48 satırda bir beklenir, uzun iş dilimlenir.
 */
export async function kiyiUzakligi(H, M, ara = turn) {
  const { cols, rows, hScale } = M, n = cols * rows, wet = M.waterY * hScale, d = new Float32Array(n);
  const x = (M.x1 - M.x0) / (cols - 1), z = (M.z1 - M.z0) / (rows - 1), c = Math.hypot(x, z), x2 = Math.hypot(2 * x, z), z2 = Math.hypot(x, 2 * z);
  for (let i = 0; i < n; i++) d[i] = H[i] < wet ? UZAK_M : 0;
  // yon: 1 sol üstten sağ alta, -1 tersi. Kenardaki iki sıra komşusuz kalan yönleri atlar
  const tara = (r, yon) => {
    const ust = -yon * cols, y = yon > 0 ? r : rows - 1 - r, bir = r > 0, iki = r > 1;
    for (let s = 0; s < cols; s++) {
      const q = yon > 0 ? s : cols - 1 - s, i = y * cols + q;
      let v = d[i];
      if (v === 0) continue;
      const g1 = s > 0, g2 = s > 1, i1 = s < cols - 1, i2 = s < cols - 2;
      if (g1) v = Math.min(v, d[i - yon] + x);
      if (bir) {
        const u = i + ust;
        v = Math.min(v, d[u] + z);
        if (g1) v = Math.min(v, d[u - yon] + c);
        if (i1) v = Math.min(v, d[u + yon] + c);
        if (g2) v = Math.min(v, d[u - 2 * yon] + x2);
        if (i2) v = Math.min(v, d[u + 2 * yon] + x2);
        if (iki) {
          if (g1) v = Math.min(v, d[u + ust - yon] + z2);
          if (i1) v = Math.min(v, d[u + ust + yon] + z2);
        }
      }
      d[i] = v;
    }
  };
  for (const yon of [1, -1]) for (let r = 0; r < rows; r++) { if (r % 48 === 0) await ara(); tara(r, yon); }
  return d;
}
