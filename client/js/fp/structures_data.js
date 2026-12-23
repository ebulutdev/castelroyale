// Yapı modelleri: elle ölçülmüş ek veri (kaynak: art/world/blitz_structures.py ve modellerin kendisi) ve modelin hazırlanması.
// structures.js hazırlığı ayrı iş parçacığında çalıştırır (jobs.js); sonuç düz dizilerdir.
// 2B oyunun modelleri yalnız kameraya bakan yüzlerde bitmişti; birinci şahısta görünen boşluklar burada tamamlanır.
import { loadPack, loadBitmap } from './pack.js';
import { clamp01 } from './mathpool.js';
import { serve } from './jobs.js';

const R2 = Math.SQRT1_2;

/** Çatı altı boşluğu. Izgara eksenlerinde: gövde kutusu [x0, y0, x1, y1, üstü], çatı [orta y, alt z, yarı derinlik, yükseklik] */
const ATTIC = {
  scout_2: [[-0.55, -0.55, 0.55, 0.55, 1.65, 0, 1.68, 0.66, 0.58]],
  scout_3: [[-0.52, -0.52, 0.52, 0.52, 1.85, 0, 1.88, 0.64, 0.62], [-1.05, -0.38, -0.5, 0.42, 0.72, 0.02, 0.70, 0.48, 0.36]],
  lumber_1: [[-0.78, -0.62, 0.12, 0.32, 0.78, -0.15, 0.76, 0.56, 0.48]],
  lumber_2: [[-0.82, -0.66, 0.14, 0.34, 0.92, -0.16, 0.90, 0.62, 0.52]],
  lumber_3: [[-0.86, -0.68, 0.18, 0.36, 1.05, -0.16, 1.04, 0.66, 0.58]],
  lumber_4: [[-0.88, -0.72, 0.20, 0.38, 1.24, -0.17, 1.24, 0.68, 0.60]],
  lumber_5: [[-0.86, -0.70, 0.18, 0.36, 1.54, -0.17, 1.52, 0.70, 0.64]],
};

/** Eksik direkler (ızgara eksenlerinde): [x, y, alt, üst, yarı kalınlık]. scout_1'in çatısı havada duruyordu */
const POSTS = {
  scout_1: [[-0.42, -0.42, 1.34, 1.87, 0.045], [0.42, -0.42, 1.34, 1.87, 0.045], [-0.42, 0.42, 1.34, 1.87, 0.045], [0.42, 0.42, 1.34, 1.87, 0.045]],
  // Korkuluk meşalelerinin sapları (alevler aşağıda, FIRES)
  def_archer: [[-0.417, 0.417, 1.6, 1.93, 0.02], [0.424, -0.424, 1.6, 1.93, 0.02]], def_double: [[-0.438, 0.438, 2.25, 2.63, 0.02], [0.424, -0.424, 2.25, 2.63, 0.02]],
  def_catapult: [[-0.467, 0.467, 1.6, 1.91, 0.02], [0.453, -0.453, 1.6, 1.91, 0.02]],
};

/** Ateşler (model metresi): [x, y, z, alev boyu, modelden çıkarılacak meşale küresinin yarıçapı] */
export const FIRES = {
  tower_1: [[-1.3, 0.33, 0.33, 0.3, 0]], tower_2: [[-1.3, 0.33, 0.33, 0.3, 0]], tower_3: [[-1.3, 0.33, 0.33, 0.3, 0]],
  tower_4: [[-1.3, 0.33, 0.33, 0.3, 0], [-0.33, 0.33, 1.3, 0.3, 0]], tower_5: [[-1.3, 0.33, 0.33, 0.3, 0], [-0.33, 0.33, 1.3, 0.3, 0]],
  camp_knight_5: [[-0.93, 0.28, 0.01, 0.28, 0], [-0.01, 0.28, 0.93, 0.28, 0]],
  camp_cook_1: [[-0.46, 0.1, 0.6, 0.24, 0]], camp_cook_2: [[0.05, 0.08, 0.53, 0.24, 0]], camp_cook_3: [[0.05, 0.08, 0.53, 0.24, 0]],
  camp_cook_4: [[0.05, 0.08, 0.54, 0.24, 0]], camp_cook_5: [[0.02, 0.08, 0.53, 0.24, 0], [0.11, 0.27, 0.86, 0.26, 0]],
  scout_4: [[0, 2.2, 0, 0.62, 0.43]], scout_5: [[0, 1.84, 0.6, 0.26, 0.12], [-0.6, 1.84, 0, 0.26, 0.12]],
  lumber_2: [[-0.86, 0.72, -0.3, 0.22, 0.12]], lumber_3: [[-0.93, 0.79, -0.32, 0.22, 0.12]],
  lumber_4: [[-0.94, 0.87, -0.29, 0.22, 0.12], [-0.19, 0.87, 0.48, 0.22, 0.12]], lumber_5: [[-0.96, 0.93, -0.29, 0.22, 0.12], [-0.19, 0.93, 0.51, 0.22, 0.12]],
  outpost_1: [[0, 0.5, 0.75, 0.3, 0.15]], outpost_2: [[-0.21, 0.68, 0.48, 0.3, 0.15], [0.21, 0.68, 0.48, 0.3, 0.15]],
  outpost_3: [[-0.1, 0.96, 0.69, 0.26, 0.12], [0.1, 0.96, 0.69, 0.26, 0.12]], outpost_4: [[-0.1, 1.06, 0.74, 0.26, 0.12], [0.1, 1.06, 0.74, 0.26, 0.12]],
  outpost_5: [[-0.19, 1.16, 0.78, 0.28, 0.14], [0.19, 1.16, 0.78, 0.28, 0.14], [0.43, 0.7, 0.9, 0.26, 0.13], [0.9, 0.7, 0.44, 0.26, 0.13]],
  // Savunma kuleleri: 2B'deki korkuluk meşaleleri (scene.js TOWER_TORCH_MOUNTS) + def_fire'ın mangalı
  def_archer: [[-0.59, 1.92, 0, 0.24, 0], [0.6, 1.92, 0, 0.24, 0]], def_double: [[-0.62, 2.62, 0, 0.24, 0], [0.6, 2.62, 0, 0.24, 0]],
  def_catapult: [[-0.66, 1.9, 0, 0.24, 0], [0.64, 1.9, 0, 0.24, 0]], def_fire: [[0, 1.6, -0.31, 0.42, 0], [0.12, 1.7, 0.58, 0.16, 0.14]],
};

/** Tüten bacaların ağzı (model metresi) */
export const CHIMNEYS = {
  camp_cook_1: [-0.12, 1.48, -0.83], camp_cook_2: [0.02, 1.63, -0.97], camp_cook_3: [0, 1.87, -0.97], camp_cook_4: [0, 2.11, -0.97], camp_cook_5: [0, 2.35, -0.99],
  camp_mine_5: [0.71, 2.32, -0.11], lumber_5: [0.283, 2.28, -0.354],
  tower_1: [0.69, 4.23, 0.06], tower_2: [0.69, 4.47, 0.06], tower_3: [0.69, 4.71, 0.06], tower_4: [0.69, 6.03, 0.06], tower_5: [0.69, 6.27, 0.06],
};

// ---------------------------------------------------------------- hazırlık

/** Köşenin malzeme kodu (aExt.w): sınıf × 8 + damar ekseni × 2 + örgü taş yüz mü. Sınıflar: art/fp/export_structs.py → SINIF */
const codeOf = (T, k) => T[k * 8] * 8 + Math.min(T[k * 8 + 1], 2) * 2 + (T[k * 8 + 2] ? 1 : 0);

/** Ham paket → köşe listesi; kaynakta kameradan görünmediği için boş kalan yerler tamamlanır */
function readArrays(pack, name) {
  const { ext, top } = pack.meta, part = pack.get('part') || new Uint16Array(1e5), T = pack.get('prt') || new Uint8Array(8), pos = pack.get('pos'), nrm = pack.get('nrm'), ex = pack.get('ext'), uv = pack.get('uv'), src = pack.get('idx');
  const V = { p: [], n: [], e: [], u: [], k: [] };          // k: köşenin parçası
  const n = pos.length / 3;
  const fires = FIRES[name] || [];
  const P = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i++) P[i] = pos[i] / 32767 * ext;
  // İnin düz çamur tabanı zeminin altına iner: kenarını eriten saydamlık dışa aktarımda yok, keskin koyu bir daire kalıyordu
  if (name.startsWith('den')) for (let i = 1; i < P.length; i += 3) if (Math.abs(P[i] - 0.005) < 0.0025) P[i] = -0.4;
  const idx = [], owner = new Int32Array(n).fill(-1), twins = new Map();
  /** İki parçanın paylaştığı köşe ikilenir: malzeme ve kopma bilgisi üçgen boyunca tek olmalı */
  const own = (v, k) => {
    if (owner[v] < 0) owner[v] = k;
    if (owner[v] === k) return v;
    const key = v * 65536 + k;
    let w = twins.get(key);
    if (w === undefined) {
      twins.set(key, (w = n + V.k.length));
      V.p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); V.n.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
      V.u.push(uv[v * 2] / 65535, uv[v * 2 + 1] / 65535); V.e.push(ex[v * 4], ex[v * 4 + 1], ex[v * 4 + 2], codeOf(T, k)); V.k.push(k);
    }
    return w;
  };
  const backs = new Map();
  const back = (v, k) => {
    let w = backs.get(v);
    if (w === undefined) {
      backs.set(v, (w = n + V.k.length));
      V.p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); V.n.push(-nrm[v * 3], -nrm[v * 3 + 1], -nrm[v * 3 + 2]);
      V.u.push(uv[v * 2] / 65535, uv[v * 2 + 1] / 65535); V.e.push(ex[v * 4], ex[v * 4 + 1], ex[v * 4 + 2], codeOf(T, k)); V.k.push(k);
    }
    return w;
  };
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t] * 3, b = src[t + 1] * 3, c = src[t + 2] * 3;
    if (name.startsWith('trap')) {                       // toprak pedi: 3B'de arazi zaten var
      if (Math.max(P[a + 1], P[b + 1], P[c + 1]) < 0.028) continue;
    }
    if (ex[src[t] * 4] < 77) {                           // meşale küresi yerine canlı alev çizilir
      const x = (P[a] + P[b] + P[c]) / 3, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
      let cut = false;
      for (const f of fires) if (f[4] && Math.hypot(x - f[0], y - f[1] - f[4] * 0.55, z - f[2]) < f[4]) cut = true;
      if (cut) continue;
    }
    const k = part[t / 3], A = own(src[t], k), B = own(src[t + 1], k), C = own(src[t + 2], k);
    idx.push(A, B, C);
    if (T[k * 8] === 5) idx.push(back(src[t], k), back(src[t + 2], k), back(src[t + 1], k));      // tek yüzlü sancak arkadan da görünsün
  }
  const quad = (pts, normal, uvs, code) => {
    const o = n + V.p.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const [gx, gy, h] = pts[i];
      V.p.push((gx - gy) * R2, h, (gx + gy) * R2);
      V.n.push((normal[0] - normal[1]) * R2 * 127, normal[2] * 127, (normal[0] + normal[1]) * R2 * 127);
      V.u.push(uvs[i][0], uvs[i][1]); V.e.push(0, 215, 0, code); V.k.push(-1);
    }
    // Sarım yönü normale uysun
    const [A, B, C] = pts, e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const d = (e1[1] * e2[2] - e1[2] * e2[1]) * normal[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * normal[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * normal[2];
    for (let i = 1; i < pts.length - 1; i++) d > 0 ? idx.push(o, o + i, o + i + 1) : idx.push(o, o + i + 1, o + i);
  };
  /** Kutunun içinde kalan en geniş düz yüzün doku bölgesi: { u, v, r } iç çember */
  const wallUv = (x0, y0, x1, y1, z0, z1) => {
    let best = { u: 0.5, v: 0.5, r: 0, code: 0 };
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      if (a >= n || ex[a * 4 + 2] || ex[a * 4] || Math.abs(nrm[a * 3 + 1]) > 30) continue;
      let inside = true;
      for (const k of [a, b, c]) {
        const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], gx = (x + z) * R2, gy = (z - x) * R2;
        if (gx < x0 - 0.02 || gx > x1 + 0.02 || gy < y0 - 0.02 || gy > y1 + 0.02 || y < z0 - 0.02 || y > z1 + 0.02) inside = false;
      }
      if (!inside) continue;
      const q = [a, b, c].map((k) => [uv[k * 2] / 65535, uv[k * 2 + 1] / 65535]);
      const l = [Math.hypot(q[1][0] - q[2][0], q[1][1] - q[2][1]), Math.hypot(q[0][0] - q[2][0], q[0][1] - q[2][1]), Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1])];
      const s = l[0] + l[1] + l[2], area = Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0])) / 2;
      const r = s ? 2 * area / s : 0;
      if (r > best.r) best = { r, code: codeOf(T, owner[a]), u: (l[0] * q[0][0] + l[1] * q[1][0] + l[2] * q[2][0]) / s, v: (l[0] * q[0][1] + l[1] * q[1][1] + l[2] * q[2][1]) / s };
    }
    return best;
  };
  for (const [x0, y0, x1, y1, zt, cy, z0, hd, h] of ATTIC[name] || []) {       // çatı altı boşluğu: üçgen duvarlar ve saçak arası
    const w = wallUv(x0, y0, x1, y1, 0, zt), roof = (y) => z0 + h * (1 - Math.abs(y - cy) / hd) - 0.025;
    const mid = (zt + z0 + h) / 2, half = Math.max((y1 - y0) / 2, (z0 + h - zt) / 2) * 1.1;
    const map = (s, t) => [w.u + s / half * w.r * 0.7, w.v + (t - mid) / half * w.r * 0.7];
    for (const [x, nx] of [[x0, -1], [x1, 1]]) {
      const pts = [[x, y0, zt], [x, y1, zt], [x, y1, roof(y1)], [x, cy, roof(cy)], [x, y0, roof(y0)]];
      quad(pts, [nx, 0, 0], pts.map((p) => map(p[1] - (y0 + y1) / 2, p[2])), w.code);
    }
    for (const [y, ny] of [[y0, -1], [y1, 1]]) {
      const pts = [[x0, y, zt], [x1, y, zt], [x1, y, roof(y)], [x0, y, roof(y)]];
      quad(pts, [0, ny, 0], pts.map((p) => map((p[0] - (x0 + x1) / 2) * 0.8, p[2])), w.code);
    }
  }
  for (const [x, y, z0, z1, r] of POSTS[name] || []) {                          // eksik direkler
    const w = wallUv(-0.5, -0.5, 0.5, 0.5, 0, 1.45), c = [[-r, -r], [r, -r], [r, r], [-r, r]];
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = c[k], [bx, by] = c[(k + 1) % 4], d = r * 2;
      quad([[x + ax, y + ay, z0], [x + bx, y + by, z0], [x + bx, y + by, z1], [x + ax, y + ay, z1]], [(ax + bx) / d, (ay + by) / d, 0],
        [[w.u - w.r * 0.5, w.v - w.r * 0.5], [w.u + w.r * 0.5, w.v - w.r * 0.5], [w.u + w.r * 0.5, w.v + w.r * 0.5], [w.u - w.r * 0.5, w.v + w.r * 0.5]], 26);            // dik damarlı ahşap
    }
  }
  const m = n + V.p.length / 3;
  const out = { n: m, pos: new Float32Array(m * 3), nrm: new Int8Array(m * 4), ext: new Uint8Array(m * 4), uv: new Float32Array(m * 2), idx: m > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
  out.pos.set(P); out.pos.set(V.p, n * 3);
  out.ext.set(ex); out.ext.set(V.e, n * 4);
  for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) out.nrm[i * 4 + k] = i < n ? nrm[i * 3 + k] : V.n[(i - n) * 3 + k];
  for (let i = 0; i < m; i++) if (!out.nrm[i * 4] && !out.nrm[i * 4 + 1] && !out.nrm[i * 4 + 2]) out.nrm[i * 4 + 1] = 127;   // sıfır normal = NaN renk
  for (let i = 0; i < n * 2; i++) out.uv[i] = uv[i] / 65535;
  out.uv.set(V.u, n * 2);
  out.wave = waveWeights(out, name);
  for (let i = 0; i < n; i++) out.ext[i * 4 + 3] = owner[i] < 0 ? 0 : codeOf(T, owner[i]);
  // Dalga ağırlığının yanına: küçük parçanın taban yüksekliği (m × 255/8; büyük gövdede 0), kopma sırası, tohumu
  for (let i = 0; i < m; i++) {
    const k = i < n ? owner[i] : V.k[i - n];
    if (k < 0) continue;
    const lo = T[k * 8 + 3] / 255 * top, hi = T[k * 8 + 4] / 255 * top;
    out.wave[i * 4 + 1] = lo > 0.12 && hi - lo < 0.9 && !T[k * 8 + 2] ? Math.min(255, lo * 255 / 8) : 0;
    out.wave[i * 4 + 2] = T[k * 8 + 5]; out.wave[i * 4 + 3] = T[k * 8 + 6];
  }
  return out;
}

/** Bayrak kumaşları: direğe bağlı kenarda 0, serbest uçta 1 (kumaş = takım maskesi + kumaş pürüzü) */
function waveWeights(A, name) {
  const w = new Uint8Array(A.n * 4);
  const cloth = [];
  for (let i = 0; i < A.n; i++) if (A.ext[i * 4 + 2] && A.ext[i * 4 + 1] === 217) cloth.push(i);
  if (!cloth.length) return w;
  // Birbirine 9 cm'den yakın kumaş köşeleri aynı parçadır
  const left = new Set(cloth);
  while (left.size) {
    const part = [left.values().next().value];
    left.delete(part[0]);
    for (let k = 0; k < part.length; k++) {
      const a = part[k] * 3;
      for (const j of left) {
        const dx = A.pos[a] - A.pos[j * 3], dy = A.pos[a + 1] - A.pos[j * 3 + 1], dz = A.pos[a + 2] - A.pos[j * 3 + 2];
        if (dx * dx + dy * dy + dz * dz < 0.0081) { part.push(j); left.delete(j); }
      }
    }
    // Yataydaki uzun ve ince ekseni bul
    let cx = 0, cz = 0, y0 = Infinity, y1 = -Infinity;
    for (const i of part) { cx += A.pos[i * 3]; cz += A.pos[i * 3 + 2]; y0 = Math.min(y0, A.pos[i * 3 + 1]); y1 = Math.max(y1, A.pos[i * 3 + 1]); }
    cx /= part.length; cz /= part.length;
    let xx = 0, xz = 0, zz = 0;
    for (const i of part) { const x = A.pos[i * 3] - cx, z = A.pos[i * 3 + 2] - cz; xx += x * x; xz += x * z; zz += z * z; }
    const th = 0.5 * Math.atan2(2 * xz, xx - zz), ux = Math.cos(th), uz = Math.sin(th);
    let s0 = Infinity, s1 = -Infinity, d1 = 0;
    for (const i of part) {
      const x = A.pos[i * 3] - cx, z = A.pos[i * 3 + 2] - cz, s = x * ux + z * uz;
      s0 = Math.min(s0, s); s1 = Math.max(s1, s); d1 = Math.max(d1, Math.abs(-x * uz + z * ux));
    }
    const long = s1 - s0, tall = y1 - y0;
    if (part.length < 6 || d1 > long * 0.3) continue;                     // başlık, cübbe: bayrak değil
    if (name.startsWith('outpost') && tall > 1) {                          // karakolun uzun sancağı: üstten asılı
      for (const i of part) { const t = (y1 - A.pos[i * 3 + 1]) / tall; w[i * 4] = Math.round(255 * t * t); }
      continue;
    }
    if (long < tall * 0.9 || long < 0.12) continue;                        // duvara asılı arma: kıpırdamaz
    // Direk hangi uçta: kumaş olmayan köşelere yakın olan uç
    let n0 = 0, n1 = 0;
    for (let i = 0; i < A.n; i++) {
      if (A.ext[i * 4 + 2]) continue;
      const y = A.pos[i * 3 + 1]; if (y < y0 - 0.25 || y > y1 + 0.15) continue;
      const x = A.pos[i * 3] - cx, z = A.pos[i * 3 + 2] - cz, s = x * ux + z * uz;
      if (Math.abs(-x * uz + z * ux) > 0.08) continue;
      if (Math.abs(s - s0) < 0.06) n0++;
      if (Math.abs(s - s1) < 0.06) n1++;
    }
    for (const i of part) {
      let t = ((A.pos[i * 3] - cx) * ux + (A.pos[i * 3 + 2] - cz) * uz - s0) / long;
      if (n1 > n0) t = 1 - t;
      w[i * 4] = Math.round(150 * clamp01(t) ** 1.3);
    }
  }
  return w;
}

/** Ağır hasarda alevlerin çıkacağı 4 nokta: gövdenin dışa bakan dik yüzlerinde, birbirinden uzak. [x, y, z] × 4 */
function burnSpots(A, top) {
  const c = [];
  for (let t = 0; t < A.idx.length; t += 3) {
    const [a, b, d] = [A.idx[t] * 3, A.idx[t + 1] * 3, A.idx[t + 2] * 3], P = A.pos;
    const y = (P[a + 1] + P[b + 1] + P[d + 1]) / 3;
    if (y < top * 0.15 || y > top * 0.55) continue;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    const x = (P[a] + P[b] + P[d]) / 3, z = (P[a + 2] + P[b + 2] + P[d + 2]) / 3;
    if (l > 0.012 && Math.abs(ny) < l * 0.3 && nx * x + nz * z > l * 0.1) c.push([x + nx / l * 0.07, y - 0.1, z + nz / l * 0.07, l]);
  }
  c.sort((a, b) => b[3] - a[3]);
  c.length = Math.min(c.length, 60);
  const out = c.splice(0, 1);
  while (c.length && out.length < 4) {                    // seçilenlere en uzak aday
    let k = 0, far = -1;
    c.forEach((q, i) => { const d = Math.min(...out.map((o) => Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]))); if (d > far) { far = d; k = i; } });
    out.push(c.splice(k, 1)[0]);
  }
  return out;
}

/** Uzak kademe: köşeler ızgarada birleştirilir, renk dokudan köşeye pişirilir (~%10 üçgen, dokusuz tek malzeme) */
function decimate(A, size, texels, tw) {
  const cell = Math.min(size / 24, 0.115), posOf = new Map(), vertOf = new Map(), remap = new Int32Array(A.n);
  const P = [], N = [], C = [], E = [], W = [], count = [], pc = [], px = [], idx = [];
  for (let i = 0; i < A.n; i++) {
    const x = A.pos[i * 3], y = A.pos[i * 3 + 1], z = A.pos[i * 3 + 2];
    const key = (Math.round(x / cell) + 64) + (Math.round(y / cell) + 64) * 256 + (Math.round(z / cell) + 64) * 65536;
    let p = posOf.get(key);
    if (p === undefined) { posOf.set(key, (p = pc.length)); pc.push(0); px.push(0, 0, 0); }
    pc[p]++; px[p * 3] += x; px[p * 3 + 1] += y; px[p * 3 + 2] += z;
    const nx = A.nrm[i * 4], ny = A.nrm[i * 4 + 1], nz = A.nrm[i * 4 + 2], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const face = ay >= ax && ay >= az ? (ny > 0 ? 0 : 1) : ax >= az ? (nx > 0 ? 2 : 3) : (nz > 0 ? 4 : 5);
    const vk = p * 12 + face * 2 + (A.ext[i * 4 + 2] ? 1 : 0);
    let v = vertOf.get(vk);
    if (v === undefined) { vertOf.set(vk, (v = count.length)); count.push(0); P.push(p); N.push(0, 0, 0); C.push(0, 0, 0); E.push(0, 0, 0, 0); W.push(0); }
    count[v]++;
    N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz;
    const t = (Math.min(tw - 1, Math.max(0, Math.floor(A.uv[i * 2 + 1] * tw))) * tw + Math.min(tw - 1, Math.max(0, Math.floor(A.uv[i * 2] * tw)))) * 4;
    for (let k = 0; k < 3; k++) C[v * 3 + k] += texels[t + k];
    for (let k = 0; k < 4; k++) E[v * 4 + k] += A.ext[i * 4 + k];
    W[v] += A.wave[i * 4];
    remap[i] = v;
  }
  for (let t = 0; t < A.idx.length; t += 3) {
    const a = remap[A.idx[t]], b = remap[A.idx[t + 1]], c = remap[A.idx[t + 2]];
    if (P[a] !== P[b] && P[b] !== P[c] && P[a] !== P[c]) idx.push(a, b, c);
  }
  const n = count.length, out = { n, pos: new Float32Array(n * 3), nrm: new Int8Array(n * 4), ext: new Uint8Array(n * 4), col: new Uint8Array(n * 4), wave: new Uint8Array(n * 4), idx: new Uint16Array(idx) };
  for (let v = 0; v < n; v++) {
    const p = P[v];
    if (Math.abs(N[v * 3]) + Math.abs(N[v * 3 + 1]) + Math.abs(N[v * 3 + 2]) < 1) N[v * 3 + 1] = 1;   // sıfır normal = NaN renk
    const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
    for (let k = 0; k < 3; k++) {
      out.pos[v * 3 + k] = px[p * 3 + k] / pc[p];
      out.nrm[v * 4 + k] = N[v * 3 + k] / l * 127;
      out.col[v * 4 + k] = C[v * 3 + k] / count[v];
    }
    for (let k = 0; k < 3; k++) out.ext[v * 4 + k] = E[v * 4 + k] / count[v];
    out.wave[v * 4] = W[v] / count[v];
  }
  return out;
}

const FOOT = 64;
/** Yapının yere oturduğu iz: [dar temas karartısı, geniş gölgeleme] × 64². Kare, merkezden ±half metre */
function footprint(A, half) {
  const S = FOOT, px = half * 2 / S, a = new Float32Array(S * S), b = new Float32Array(S * S), P = A.pos;
  for (let t = 0; t < A.idx.length; t += 3) {
    const i = A.idx[t] * 3, j = A.idx[t + 1] * 3, k = A.idx[t + 2] * 3;
    if (Math.min(P[i + 1], P[j + 1], P[k + 1]) > 1.1 || Math.max(P[i + 1], P[j + 1], P[k + 1]) < -0.3) continue;
    const n = Math.min(40, 1 + Math.ceil(Math.max(Math.hypot(P[j] - P[i], P[j + 2] - P[i + 2]), Math.hypot(P[k] - P[i], P[k + 2] - P[i + 2]), Math.hypot(P[k] - P[j], P[k + 2] - P[j + 2]), Math.abs(P[j + 1] - P[i + 1]) * 0.5, Math.abs(P[k + 1] - P[i + 1]) * 0.5) / px * 1.5));
    for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
      const s = u / n, w = v / n, q = 1 - s - w, y = q * P[i + 1] + s * P[j + 1] + w * P[k + 1];
      const x = Math.floor((q * P[i] + s * P[j] + w * P[k] + half) / px), z = Math.floor((q * P[i + 2] + s * P[j + 2] + w * P[k + 2] + half) / px);
      if (y > 1.1 || x < 0 || z < 0 || x >= S || z >= S) continue;
      const o = z * S + x;
      a[o] = Math.max(a[o], 1 - y / 0.16); b[o] = Math.max(b[o], 1 - y / 1.1);
    }
  }
  const tmp = new Float32Array(S * S);
  const blur = (f, m) => {                                // üç kutu geçişi ≈ Gauss
    const r = Math.max(1, Math.round(m / px));
    for (let pass = 0; pass < 3; pass++) for (const [d, e] of [[1, S], [S, 1]]) {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let c = 0; for (let k = -r; k <= r; k++) if (x + k >= 0 && x + k < S) c += f[y * e + (x + k) * d]; tmp[y * e + x * d] = c / (2 * r + 1); }
      f.set(tmp);
    }
  };
  blur(a, 0.07); blur(b, 0.24);
  const out = new Uint8Array(S * S * 2);
  for (let i = 0; i < S * S; i++) { out[i * 2] = clamp01(a[i] * 1.5) * 255; out[i * 2 + 1] = clamp01(b[i] * 1.25) * 255; }
  return out;
}

/** Döşenen yakın ayrıntı: gri yaprak (sol yükseklik, sağ renk çarpanı) → katman başına [normal u, normal v, renk çarpanı, yükseklik] */
const SLOPE = [11, 13, 8, 8, 4.5, 6, 8, 15];
async function detail(url) {
  const bmp = await loadBitmap(url), S = bmp.width / 2, layers = bmp.height / S, g = new OffscreenCanvas(S * 2, S).getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(S * S * 4 * layers);
  for (let l = 0; l < layers; l++) {
    g.drawImage(bmp, 0, -l * S);
    const px = g.getImageData(0, 0, S * 2, S).data, H = (x, y) => px[((y & (S - 1)) * S * 2 + (x & (S - 1))) * 4] / 255, k = SLOPE[l] * S / 512;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const nx = (H(x - 1, y) - H(x + 1, y)) * k, ny = (H(x, y - 1) - H(x, y + 1)) * k, q = 1 / Math.sqrt(nx * nx + ny * ny + 1), o = ((l * S + y) * S + x) * 4;
      data[o] = (nx * q * 0.5 + 0.5) * 255; data[o + 1] = (ny * q * 0.5 + 0.5) * 255;
      data[o + 2] = px[(y * S * 2 + x + S) * 4]; data[o + 3] = px[(y * S * 2 + x) * 4];
    }
  }
  bmp.close();
  return { data, size: S, layers };
}

async function prepare(dir, name) {
  const [pack, bmp] = await Promise.all([loadPack(`${dir}${name}.kfp`), loadBitmap(`${dir}${name}.webp`, { imageOrientation: 'flipY', ...(name.startsWith('wall') ? {} : { resizeWidth: 512, resizeHeight: 512, resizeQuality: 'medium' }) })]);
  const { top, rad } = pack.meta, A = readArrays(pack, name), tw = bmp.width, g = new OffscreenCanvas(tw, tw).getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0); bmp.close();
  return { hi: A, lo: decimate(A, Math.max(top, rad * 2), g.getImageData(0, 0, tw, tw).data, tw), burn: burnSpots(A, top), foot: footprint(A, rad + 0.5), top, rad };
}

/** { dir, names } → { ad: { hi, lo, burn, foot, top, rad } ya da { fail } } · { detail: adres } → { data, size, layers } */
export async function build({ dir, names, detail: sheet }) {
  if (sheet) return detail(sheet);
  const out = {};
  for (const n of names) out[n] = await prepare(dir, n).catch((e) => ({ fail: String(e?.stack || e) }));
  return out;
}
serve(build);
