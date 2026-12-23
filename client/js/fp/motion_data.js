// Komutan gözü hareketinin hesap işi: haritanın iri kayaları (ağaç/kaya/köprü ağından) → dışbükey çarpışma çokgenleri.
// Kayalar sunucuda engel değildir; istemci göz ve at kayanın içinden geçmesin diye kendisi durur (sunucu istemcinin yolunu izler).
// motion.js bunu ayrı iş parçacığında çalıştırır (jobs.js).
import { loadPack } from './pack.js';
import { serve } from './jobs.js';

const LOW = 0.45, HIGH = 2.0;   // m: kayanın at gövdesi ile göz arasındaki dilimi
const TOP_MIN = 0.65;           // bundan alçak taşın üstünden geçilir
const WIDE_MIN = 0.35, TALL = 1.25;     // ince parça (direk, ot) yalnız göz hizasına çıkıyorsa engeldir: göldeki buz dikitleri
const BRIDGE = 3;               // m: köprünün kendi parçaları engel değildir

/** Noktaların dışbükey çevresi (saat yönünün tersi) */
function hull(P) {
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (L) => {
    const h = [];
    for (const p of L) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-4) h.pop(); h.push(p); }
    h.pop();
    return h;
  };
  return [...half(P), ...half(P.reverse())];
}

/**
 * job: { map, props (paket adresleri; ilkbahar ağı: ağaç listesi onundur, kayalar her mevsim aynı yerde), bridges: [[x, z]…] }
 * → rocks: Float32Array, kaya başına 6: merkez x, z, yarıçap, tepe y, ilk kenar, kenar sayısı · edges: kenar başına 3: dış normal x, z ve uzaklık
 */
export async function build({ map, props, bridges }) {
  const [M, K] = await Promise.all([loadPack(map), loadPack(props)]);
  const { cols, rows, x0, x1, z0, z1, hScale, trees } = M.meta, H = M.get('height'), pos = K.get('pos'), idx = K.get('idx'), n = pos.length / 3;
  const ground = (x, z) => {
    const u = Math.max(0, Math.min(cols - 1.001, ((x - x0) / (x1 - x0)) * (cols - 1))), v = Math.max(0, Math.min(rows - 1.001, ((z - z0) / (z1 - z0)) * (rows - 1)));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * cols + i;
    return ((H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + cols] * (1 - a) + H[k + cols + 1] * a) * b) / hScale;
  };

  // Bağlı parçalar: aynı yerdeki köşeler (düz gölgeli ağda ayrı ayrı durur) birleştirilir
  const up = new Int32Array(n), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos[i * 3] * 200) * 4e9 + Math.round(pos[i * 3 + 2] * 200) * 4e4 + Math.round(pos[i * 3 + 1] * 200), j = seen.get(k);
    if (j === undefined) { seen.set(k, i); up[i] = i; } else up[i] = find(j);
  }
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); up[find(idx[i + 1])] = a; up[find(idx[i + 2])] = a; }
  const parts = new Map();
  for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]), l = parts.get(r); if (l) l.push(i); else parts.set(r, [i]); }

  const rocks = [], edges = [];
  for (const tris of parts.values()) {
    let ax = 1e9, bx = -1e9, az = 1e9, bz = -1e9, topY = -1e9;
    for (const t of tris) for (let c = 0; c < 3; c++) {
      const p = idx[t + c] * 3;
      ax = Math.min(ax, pos[p]); bx = Math.max(bx, pos[p]); az = Math.min(az, pos[p + 2]); bz = Math.max(bz, pos[p + 2]); topY = Math.max(topY, pos[p + 1]);
    }
    const cx = (ax + bx) / 2, cz = (az + bz) / 2, r = Math.max(bx - ax, bz - az) / 2;
    if (topY < ground(cx, cz) + TOP_MIN - 0.4) continue;
    if (trees.some((t) => (t[0] - cx) ** 2 + (t[1] - cz) ** 2 < (0.5 * t[2]) ** 2) || bridges.some((b) => (b[0] - cx) ** 2 + (b[1] - cz) ** 2 < BRIDGE * BRIDGE)) continue;
    // Üçgenlerin LOW–HIGH dilimine düşen köşeleri ve kesişimleri
    const P = [];
    let top = 0;
    for (const t of tris) for (let c = 0; c < 3; c++) {
      const a = idx[t + c] * 3, b = idx[t + ((c + 1) % 3)] * 3, ha = pos[a + 1] - ground(pos[a], pos[a + 2]), hb = pos[b + 1] - ground(pos[b], pos[b + 2]);
      top = Math.max(top, ha);
      if (ha >= LOW && ha <= HIGH) P.push([pos[a], pos[a + 2]]);
      for (const y of [LOW, HIGH]) if ((ha < y) !== (hb < y)) { const k = (y - ha) / (hb - ha); P.push([pos[a] + (pos[b] - pos[a]) * k, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * k]); }
    }
    if (top < (r < WIDE_MIN ? TALL : TOP_MIN) || P.length < 3) continue;
    const h = hull(P), first = edges.length / 3;
    let rad = 0, count = 0;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      rad = Math.max(rad, Math.hypot(a[0] - cx, a[1] - cz));
      if (l < 0.004) continue;
      edges.push(dz / l, -dx / l, (dz * a[0] - dx * a[1]) / l);
      count++;
    }
    if (count < 3) { edges.length = first * 3; continue; }
    rocks.push(cx, cz, rad, topY, first, count);
  }
  return { rocks: Float32Array.from(rocks), edges: Float32Array.from(edges) };
}

serve(build);
