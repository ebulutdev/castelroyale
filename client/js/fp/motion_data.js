// Komutan gözü hareketinin hesap işi: haritanın iri kayaları ve bölge süsleri (kayalar.js'in ağı) → dışbükey çarpışma çokgenleri.
// Kayalar sunucuda engel değildir; istemci göz ve at kayanın içinden geçmesin diye kendisi durur (sunucu istemcinin yolunu izler).
// motion.js bunu ayrı iş parçacığında çalıştırır (jobs.js).
import { loadPack } from './pack.js';
import { serve } from './jobs.js';

const LOW = 0.45, HIGH = 2.0;   // m: kayanın at gövdesi ile göz arasındaki dilimi
const TOP_MIN = 0.65;           // bundan alçak taşın üstünden geçilir
const KOSE = 0.7;               // rad: çokgenin iki komşu kenarı arasındaki en büyük dönüş
const WIDE_MIN = 0.35, TALL = 1.25;     // ince parça (direk, ot) yalnız göz hizasına çıkıyorsa engeldir: göldeki buz dikitleri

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

/** Parçanın ağı, bağlı öbeklere ayrılmış: aynı yerdeki köşeler (doku dikişinde ayrı durur) birleştirilir */
function bagli(K, ad) {
  const p = K.get(`${ad}.lo.pos`), idx = K.get(`${ad}.lo.idx`), k = K.meta.parts[ad].lo.ext / 32767, n = p.length / 3, P = new Float32Array(p.length), up = new Int32Array(n), seen = new Map();
  const find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < p.length; i++) P[i] = p[i] * k;
  for (let i = 0; i < n; i++) {
    const a = `${Math.round(P[i * 3] * 200)},${Math.round(P[i * 3 + 1] * 200)},${Math.round(P[i * 3 + 2] * 200)}`, j = seen.get(a);
    if (j === undefined) { seen.set(a, i); up[i] = i; } else up[i] = find(j);
  }
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); up[find(idx[i + 1])] = a; up[find(idx[i + 2])] = a; }
  const parts = new Map();
  for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]), l = parts.get(r); if (l) l.push(i); else parts.set(r, [i]); }
  return { P, idx, parts: [...parts.values()] };
}

/**
 * job: { map, doga } (paket adresleri: yerler haritada, ağlar doga_set.kfp'nin uzak kademesinde)
 * → rocks: Float32Array, kaya başına 6: merkez x, z, yarıçap, tepe y, ilk kenar, kenar sayısı · edges: kenar başına 3: dış normal x, z ve uzaklık
 */
export async function build({ map, doga }) {
  const [M, K] = await Promise.all([loadPack(map), loadPack(doga)]);
  const { cols, rows, x0, x1, z0, z1, hScale } = M.meta, H = M.get('height');
  const ground = (x, z) => {
    const u = Math.max(0, Math.min(cols - 1.001, ((x - x0) / (x1 - x0)) * (cols - 1))), v = Math.max(0, Math.min(rows - 1.001, ((z - z0) / (z1 - z0)) * (rows - 1)));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * cols + i;
    return ((H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + cols] * (1 - a) + H[k + cols + 1] * a) * b) / hScale;
  };

  const rocks = [], edges = [], agi = new Map();
  for (const [ad, x, z, y, don, sx = 1, sy = 1, sz = 1] of [...(M.meta.kaya || []), ...(M.meta.ozel || [])]) {
    if (ad.startsWith('kopru') || !K.meta.parts[ad]) continue;             // köprünün kendi parçaları engel değildir
    if (!agi.has(ad)) agi.set(ad, bagli(K, ad));
    const { P: Q, idx, parts } = agi.get(ad), pos = new Float32Array(Q.length), c = Math.cos(don), s = Math.sin(don);
    for (let i = 0; i < Q.length; i += 3) { const a = Q[i] * sx, b = Q[i + 2] * sz; pos[i] = x + a * c + b * s; pos[i + 1] = y + Q[i + 1] * sy; pos[i + 2] = z - a * s + b * c; }
    for (const tris of parts) kaya(tris, pos, idx);
  }
  return { rocks: Float32Array.from(rocks), edges: Float32Array.from(edges) };

  function kaya(tris, pos, idx) {
    let ax = 1e9, bx = -1e9, az = 1e9, bz = -1e9, topY = -1e9;
    for (const t of tris) for (let c = 0; c < 3; c++) {
      const p = idx[t + c] * 3;
      ax = Math.min(ax, pos[p]); bx = Math.max(bx, pos[p]); az = Math.min(az, pos[p + 2]); bz = Math.max(bz, pos[p + 2]); topY = Math.max(topY, pos[p + 1]);
    }
    const cx = (ax + bx) / 2, cz = (az + bz) / 2, r = Math.max(bx - ax, bz - az) / 2;
    if (topY < ground(cx, cz) + TOP_MIN - 0.4) return;
    // Üçgenlerin LOW–HIGH dilimine düşen köşeleri ve kesişimleri
    const P = [];
    let top = 0;
    for (const t of tris) for (let c = 0; c < 3; c++) {
      const a = idx[t + c] * 3, b = idx[t + ((c + 1) % 3)] * 3, ha = pos[a + 1] - ground(pos[a], pos[a + 2]), hb = pos[b + 1] - ground(pos[b], pos[b + 2]);
      top = Math.max(top, ha);
      if (ha >= LOW && ha <= HIGH) P.push([pos[a], pos[a + 2]]);
      for (const y of [LOW, HIGH]) if ((ha < y) !== (hb < y)) { const k = (y - ha) / (hb - ha); P.push([pos[a] + (pos[b] - pos[a]) * k, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * k]); }
    }
    if (top < (r < WIDE_MIN ? TALL : TOP_MIN) || P.length < 3) return;
    const h = hull(P), first = edges.length / 3, E = [];
    let rad = 0;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      rad = Math.max(rad, Math.hypot(a[0] - cx, a[1] - cz));
      if (l >= 0.004) E.push([dz / l, -dx / l, b]);
    }
    if (E.length < 3) return;
    // Kenarlar sınırsız doğrulardır: sivri köşede (ince çubuk, atlanan minik kenar) iki doğru uzakta kesişir ve parçanın ucundan
    // metrelerce süren görünmez bir duvar çıkardı. Köşe, ara yönlerle yuvarlanır
    for (let i = 0; i < E.length; i++) {
      const [nx, nz, v] = E[i], [mx, mz] = E[(i + 1) % E.length];
      let don = Math.atan2(nx * mz - nz * mx, nx * mx + nz * mz);
      if (don < -1e-3) don += 2 * Math.PI;
      for (let k = 0, n = Math.max(1, Math.ceil(don / KOSE)); k < n; k++) {
        const c = Math.cos((don * k) / n), s = Math.sin((don * k) / n), ex = nx * c - nz * s, ez = nx * s + nz * c;
        edges.push(ex, ez, ex * v[0] + ez * v[1]);
      }
    }
    const count = edges.length / 3 - first;
    rocks.push(cx, cz, rad, topY, first, count);
  }
}

serve(build);
