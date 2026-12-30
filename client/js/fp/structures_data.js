// Yapı modellerinin hazırlanması: art/gorsel/fp_yapi.py'nin yazdığı paket (kuşbakışındaki modelin kendisi) → köşe dizileri,
// uzak kademe (aynı doku, az üçgen), temas gölgesi, yangın yerleri. structures.js bunu ayrı iş parçacığında çalıştırır (jobs.js); sonuç düz dizilerdir.
import { loadPack, loadBitmap } from './pack.js';
import { clamp, clamp01, hash } from './mathpool.js';
import { serve } from './jobs.js';

// ---------------------------------------------------------------- hazırlık

/** Köşenin malzeme kodu (aExt.w): sınıf × 8 + damar ekseni × 2 + örgü taş yüz mü. Sınıflar: art/fp/export_structs.py → SINIF */
const codeOf = (T, k) => T[k * 8] * 8 + Math.min(T[k * 8 + 1], 2) * 2 + (T[k * 8 + 2] ? 1 : 0);

/** Ham paket → köşe listesi: iki yüzlü parçaların arkası eklenir */
function readArrays(pack, name) {
  const { ext, top } = pack.meta, part = pack.get('part') || new Uint16Array(1e5), T = pack.get('prt') || new Uint8Array(8), pos = pack.get('pos'), nrm = pack.get('nrm'), ex = pack.get('ext'), uv = pack.get('uv'), src = pack.get('idx');
  const V = { p: [], n: [], e: [], u: [], k: [] };          // k: köşenin parçası
  const n = pos.length / 3;
  const P = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i++) P[i] = pos[i] / 32767 * ext;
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
    const k = part[t / 3], A = own(src[t], k), B = own(src[t + 1], k), C = own(src[t + 2], k);
    idx.push(A, B, C);
    if (T[k * 8 + 7]) idx.push(back(src[t], k), back(src[t + 2], k), back(src[t + 1], k));      // tek yüzlü sancak arkadan da görünsün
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
  out.par = new Uint16Array(m); for (let i = 0; i < m; i++) out.par[i] = Math.max(0, i < n ? owner[i] : V.k[i - n]); out.T = T;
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

/** Bayrak kumaşları: direğe bağlı kenarda 0, serbest uçta 1 (kumaş = kumaş pürüzü, 217) */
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

const ADIM = [0.006, 0.010, 0.015, 0.020, 0.026, 0.033, 0.041, 0.050, 0.062, 0.076, 0.092, 0.110];      // m: sırayla artan sapma payı; bütçe tutunca durulur
/** Uzak kademe: aynı doku, daha az üçgen. Köşe yalnız komşusu olan başka bir köşeye taşınır (doku yeri korunur) ve yüzeyden sapması payı aşamaz.
 *  Parça ya biçimini korur ya bütünüyle atılır; dalgalanan bezle direği hiç atılmaz. Yaprak ve ot seyrelir, kalanı o kadar büyür.
 *  butce: üçgen · enCok: sapma payının tavanı (m) · kartsiz: sarmaşık kartı çizilmez, duvardaki baskı yeter */
function sadelestir(A, butce, enCok, kartsiz) {
  const { idx, pos, uv, ext, wave, par, T, n: N } = A, NP = T.length / 8, bitki = (k) => T[k * 8 + 7] && !T[k * 8], W = new Uint32Array(idx.length), Y = new Uint32Array(idx.length);      // üçgen köşesi → öznitelik köşesi, yer köşesi
  let nt = 0, kart = false;
  for (let t = 0; t < idx.length; t += 3) if (kartsiz && ext[idx[t] * 4 + 3] === 5) kart = true; else { for (let j = 0; j < 3; j++) W[nt * 3 + j] = idx[t + j]; nt++; }
  // Parça içinde aynı yerdeki köşeler tek yerdir
  let cap = 1; while (cap < N * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1), yer = new Int32Array(N).fill(-1);
  for (let i = 0; i < nt * 3; i++) {
    const v = W[i], k = par[v], x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    if (yer[v] < 0) for (let h = (Math.imul(x * 65536, 73856093) ^ Math.imul(y * 65536, 19349663) ^ Math.imul(z * 65536, 83492791) ^ Math.imul(k, 2654435)) & (cap - 1); yer[v] < 0; h = (h + 1) & (cap - 1)) {
      const o = tab[h];
      if (o < 0) tab[h] = yer[v] = v; else if (par[o] === k && pos[o * 3] === x && pos[o * 3 + 1] === y && pos[o * 3 + 2] === z) yer[v] = o;
    }
    Y[i] = yer[v];
  }
  const bul = (u, i) => { while (u[i] !== i) i = u[i] = u[u[i]]; return i; };
  const kume = (V) => { const u = new Int32Array(N); for (let i = 0; i < N; i++) u[i] = i; for (let t = 0; t < nt * 3; t += 3) { u[bul(u, V[t])] = bul(u, V[t + 1]); u[bul(u, V[t + 1])] = bul(u, V[t + 2]); } for (let i = 0; i < N; i++) u[i] = bul(u, i); return u; };
  const ada = kume(W);                                    // kesintisiz döşenmiş doku yüzeyi
  // Yaprak: seyrelt, kalanı büyüt
  const buyut = new Float32Array(N), oz = new Float32Array(N * 4);
  {
    const yp = kume(Y), say = new Int32Array(N), yaprak = (t) => ext[W[t] * 4 + 3] === 5 || (bitki(par[W[t]]) && say[yp[Y[t]]] < 9);
    let top = 0, m = 0;
    for (let t = 0; t < nt * 3; t += 3) say[yp[Y[t]]]++;
    for (let t = 0; t < nt * 3; t += 3) if (yaprak(t)) top++;
    const pay = clamp((butce * 0.7 - (nt - top) * 0.3) / Math.max(1, top), 0.36, 1), s = Math.min(1.5, 1 / Math.sqrt(pay));
    if (pay < 0.95) {
      for (let t = 0; t < nt * 3; t += 3) {
        if (yaprak(t)) { const c = yp[Y[t]]; if (hash(c * 13 + 5) > pay) continue; for (let j = 0; j < 3; j++) { const v = Y[t + j]; buyut[v] = s; for (let i = 0; i < 3; i++) oz[c * 4 + i] += pos[v * 3 + i]; oz[c * 4 + 3]++; } }
        for (let j = 0; j < 3; j++) { W[m * 3 + j] = W[t + j]; Y[m * 3 + j] = Y[t + j]; }
        m++;
      }
      nt = m;
      for (let i = 0; i < N; i++) if (buyut[i]) { const c = yp[i]; if (c !== i) for (let k = 0; k < 4; k++) oz[i * 4 + k] = oz[c * 4 + k]; }
    }
  }
  // Parçanın boyu ve alanı; dalgalanan bez (2), değdiği direk (1) saklanır
  const kut = new Float32Array(NP * 6), alan0 = new Float32Array(NP), adet = new Int32Array(NP), sakla = new Uint8Array(NP), boy = new Float32Array(NP);
  for (let k = 0; k < NP; k++) for (let i = 0; i < 3; i++) { kut[k * 6 + i] = 1e9; kut[k * 6 + 3 + i] = -1e9; }
  for (let i = 0; i < nt * 3; i++) { const v = Y[i], k = par[v] * 6; for (let j = 0; j < 3; j++) { const p = pos[v * 3 + j]; if (p < kut[k + j]) kut[k + j] = p; if (p > kut[k + 3 + j]) kut[k + 3 + j] = p; } if (wave[W[i] * 4]) sakla[par[v]] = 2; }
  for (let k = 0; k < NP; k++) boy[k] = Math.hypot(kut[k * 6 + 3] - kut[k * 6], kut[k * 6 + 4] - kut[k * 6 + 1], kut[k * 6 + 5] - kut[k * 6 + 2]);
  // Köşenin değdiği düzlemlerin kareler toplamı (10 sayı; ağırlık yüzün köşedeki açısı, dik açı 1) ve ağırlığı
  const Q = new Float64Array(N * 11), duzlem = (v, a, b, c, d, w, g) => { v *= 11; Q[v] += w * a * a; Q[v + 1] += w * a * b; Q[v + 2] += w * a * c; Q[v + 3] += w * a * d; Q[v + 4] += w * b * b; Q[v + 5] += w * b * c; Q[v + 6] += w * b * d; Q[v + 7] += w * c * c; Q[v + 8] += w * c * d; Q[v + 9] += w * d * d; Q[v + 10] += g; };
  const bas = new Int32Array(N + 2), kom = new Int32Array(nt * 3);          // yer → üçgenleri
  const komsu = () => { bas.fill(0); for (let i = 0; i < nt * 3; i++) bas[Y[i] + 2]++; for (let i = 2; i < N + 2; i++) bas[i] += bas[i - 1]; for (let i = 0; i < nt * 3; i++) kom[bas[Y[i] + 1]++] = (i / 3 | 0) * 3; };
  /** a→b kenarının öteki yanında üçgen var mı; c: kendi üçüncü köşesi (iki yüzlü bezin kendi arkası komşu sayılmaz) */
  const karsi = (a, b, c = -1) => { for (let i = bas[b]; i < bas[b + 1]; i++) { const t = kom[i], j = Y[t] === b ? 0 : Y[t + 1] === b ? 1 : 2; if (Y[t + (j + 1) % 3] === a && Y[t + (j + 2) % 3] !== c) return true; } return false; };
  const acik = new Float32Array(NP);                      // açık kenarların boyu: duvara gömülü parçanın arkası yoktur
  const boyA = new Float32Array(N), dokuA = new Float32Array(N);      // adanın alanı, dokudaki alanı
  komsu();
  for (let t = 0; t < nt * 3; t += 3) {
    const a = Y[t] * 3, b = Y[t + 1] * 3, c = Y[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.sqrt(x * x + y * y + z * z), k = par[Y[t]];
    alan0[k] += l / 2; adet[k]++; boyA[ada[W[t]]] += l; dokuA[ada[W[t]]] += Math.abs((uv[W[t + 1] * 2] - uv[W[t] * 2]) * (uv[W[t + 2] * 2 + 1] - uv[W[t] * 2 + 1]) - (uv[W[t + 2] * 2] - uv[W[t] * 2]) * (uv[W[t + 1] * 2 + 1] - uv[W[t] * 2 + 1]));
    if (l < 1e-12) continue;
    x /= l; y /= l; z /= l;
    for (let i = 0; i < 3; i++) {
      const p = Y[t + i], q = Y[t + (i + 1) % 3], P = p * 3, R = q * 3, S = Y[t + (i + 2) % 3] * 3;
      const aci = Math.atan2(l, (pos[R] - pos[P]) * (pos[S] - pos[P]) + (pos[R + 1] - pos[P + 1]) * (pos[S + 1] - pos[P + 1]) + (pos[R + 2] - pos[P + 2]) * (pos[S + 2] - pos[P + 2])) * 0.6366;
      duzlem(p, x, y, z, -(x * pos[a] + y * pos[a + 1] + z * pos[a + 2]), aci, aci);
      if (karsi(p, q, S / 3)) continue;                          // açık kenar içeri çekilmesin
      const ex = pos[R] - pos[P], ey = pos[R + 1] - pos[P + 1], ez = pos[R + 2] - pos[P + 2], m = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, nx = (ey * z - ez * y) / m, ny = (ez * x - ex * z) / m, nz = (ex * y - ey * x) / m, d = -(nx * pos[P] + ny * pos[P + 1] + nz * pos[P + 2]);
      duzlem(p, nx, ny, nz, d, 1, 0); duzlem(q, nx, ny, nz, d, 1, 0); acik[k] += m;
    }
  }
  // Direk bayrağa değer; direğin dibindeki topuz ve ucu da (3) atılmaz, yoksa direk havada kalır
  for (const [kim, sinir, no] of [[2, 0.02, 1], [1, 0.008, 3]]) for (let k = 0; k < NP; k++) if (sakla[k] === kim) for (let q = 0; q < NP; q++) if (!sakla[q] && (T[q * 8] === 3 || T[q * 8] === 6) && (no === 1 ? alan0[q] < boy[q] * boy[q] * 0.6 : boy[q] < 0.42)) {
    let d = 0;
    for (let i = 0; i < 3; i++) d = Math.max(d, kut[k * 6 + i] - kut[q * 6 + 3 + i], kut[q * 6 + i] - kut[k * 6 + 3 + i]);
    if (d < sinir) sakla[q] = no;
  }
  const cam = (k) => T[k * 8] === 8, gomulu = (k) => acik[k] > boy[k] * 1.5 && sakla[k] !== 2 && !cam(k), pay = alan0.map((s, k) => Math.min(boy[k] > 0.8 && T[k * 8] !== 2 ? enCok * 0.4 : enCok, s / (boy[k] || 1) * (gomulu(k) ? 0.35 : 0.175)) * (sakla[k] === 2 ? 0.4 : 1));      // parçanın kendi payı: ortalama kalınlığının üçte ikisi (gömülü taşın yanları kapanıp önü kalabilir), iri çatı ve duvarda daha az, bayrakta en az
  const alan = alan0.slice(), kayma = new Float32Array(N), kilit = new Uint8Array(N), sira = new Float64Array(nt * 3), KA = new Int32Array(nt * 3), KB = new Int32Array(nt * 3);
  const mal = new Float32Array(nt * 3).fill(-1), yon = new Uint8Array(nt * 3), degisti = new Uint8Array(N);      // kenarın sapması ve yönü saklanır: yalnız çevresi değişince yeniden hesaplanır
  const kose = (t, v) => (Y[t] === v ? 0 : Y[t + 1] === v ? 1 : Y[t + 2] === v ? 2 : -1), olu = (t) => Y[t] === Y[t + 1] || Y[t + 1] === Y[t + 2] || Y[t] === Y[t + 2];
  /** w'nin b yerindeki eşi: aynı adada, dokuda en yakın köşe. Uzaksa (adanın dikişinin öteki yakası) eş sayılmaz: yoksa bütün doku araya sıkışır */
  const esi = (w, b) => {
    const u = uv[w * 2], v = uv[w * 2 + 1], p = yer[w] * 3, q = b * 3, S = 2.6 * dokuA[ada[w]] / (boyA[ada[w]] || 1) * ((pos[p] - pos[q]) ** 2 + (pos[p + 1] - pos[q + 1]) ** 2 + (pos[p + 2] - pos[q + 2]) ** 2);
    let e = -1, en = S;
    for (let i = bas[b]; i < bas[b + 1]; i++) { const t = kom[i], j = kose(t, b); if (j < 0) continue; const o = W[t + j], m = (uv[o * 2] - u) ** 2 + (uv[o * 2 + 1] - v) ** 2; if (ada[o] === ada[w] && m <= en) { en = m; e = o; } }
    return e;
  };
  /** b'de adasının köşesi olmayan yüz varsa doku o kadar kayar (m, önceki kaymalarla birlikte) */
  const kay = (a, b) => { for (let i = bas[a]; i < bas[a + 1]; i++) { const t = kom[i]; if (!olu(t) && kose(t, b) < 0 && esi(W[t + kose(t, a)], b) < 0) return kayma[a] + Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]); } return 0; };
  /** a, b'ye taşınırsa sapma (m): yüzeyden uzaklık + dokunun kayması (iri yüzeyde göze batar) + dalganın düzleşmesi */
  const sapma = (a, b) => {
    const k = par[a], o = a * 11, x = pos[b * 3], y = pos[b * 3 + 1], z = pos[b * 3 + 2];
    let m = Math.sqrt(Math.max(0, (Q[o] * x * x + Q[o + 4] * y * y + Q[o + 7] * z * z + 2 * (Q[o + 1] * x * y + Q[o + 2] * x * z + Q[o + 5] * y * z + Q[o + 3] * x + Q[o + 6] * y + Q[o + 8] * z) + Q[o + 9]) / Math.max(1, Q[o + 10] / 4)));
    if (m > pay[k]) return 9;
    m += kay(a, b) * (boy[k] > 0.8 && T[k * 8] !== 2 ? 1 : 0.5);
    if (sakla[k] === 2 && bas[a] < bas[a + 1] && bas[b] < bas[b + 1]) { const t = kom[bas[a]], s = kom[bas[b]]; m += Math.abs(wave[W[t + kose(t, a)] * 4] - wave[W[s + kose(s, b)] * 4]) * 0.0004; }
    return m > pay[k] ? 9 : m;
  };
  /** Taşı; yüz dönecekse ya da parça zayıflayacaksa (alanı dörtte birden çok azalırsa: ince direk yassılır) taşıma */
  const tasi = (a, b) => {
    const k = par[a], A3 = a * 3, B3 = b * 3;
    let d = 0;
    for (let i = bas[a]; i < bas[a + 1]; i++) {
      const t = kom[i];
      if (olu(t)) continue;
      const j = kose(t, a), p = Y[t + (j + 1) % 3], q = Y[t + (j + 2) % 3], P = p * 3, ex = pos[q * 3] - pos[P], ey = pos[q * 3 + 1] - pos[P + 1], ez = pos[q * 3 + 2] - pos[P + 2];
      let ux = pos[A3] - pos[P], uy = pos[A3 + 1] - pos[P + 1], uz = pos[A3 + 2] - pos[P + 2];
      const x0 = ey * uz - ez * uy, y0 = ez * ux - ex * uz, z0 = ex * uy - ey * ux, l0 = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
      if (p === b || q === b) { d -= l0 / 2; continue; }
      ux = pos[B3] - pos[P]; uy = pos[B3 + 1] - pos[P + 1]; uz = pos[B3 + 2] - pos[P + 2];
      const x1 = ey * uz - ez * uy, y1 = ez * ux - ex * uz, z1 = ex * uy - ey * ux, l1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
      if (x0 * x1 + y0 * y1 + z0 * z1 < 0.35 * l0 * l1) return;
      d += (l1 - l0) / 2;
    }
    if (alan[k] + d < alan0[k] * (sakla[k] === 2 || cam(k) ? 0.94 : gomulu(k) ? 0.45 : 0.73)) return;
    alan[k] += d; kayma[b] = Math.max(kayma[b], kay(a, b));
    for (let i = bas[b]; i < bas[b + 1]; i++) { const t = kom[i]; degisti[Y[t]] = degisti[Y[t + 1]] = degisti[Y[t + 2]] = 1; }
    for (let i = bas[a]; i < bas[a + 1]; i++) {
      const t = kom[i];
      degisti[Y[t]] = degisti[Y[t + 1]] = degisti[Y[t + 2]] = 1;
      if (olu(t)) continue;
      const j = kose(t, a), w = kose(t, b) < 0 ? esi(W[t + j], b) : -1;
      if (w >= 0) W[t + j] = w;
    }
    for (let i = bas[a]; i < bas[a + 1]; i++) { const t = kom[i]; if (!olu(t)) Y[t + kose(t, a)] = b; }        // hepsinin eşi bulunduktan sonra: arada ölen üçgenin köşesi eş sanılmasın
    for (let i = 0; i < 11; i++) Q[b * 11 + i] += Q[a * 11 + i];
    kilit[a] = kilit[b] = 1;
  };
  const atik = new Uint8Array(NP), topla = () => { let m = 0; for (let t = 0; t < nt * 3; t += 3) if (!olu(t) && !atik[par[Y[t]]]) { for (let j = 0; j < 3; j++) { W[m + j] = W[t + j]; Y[m + j] = Y[t + j]; mal[m + j] = mal[t + j]; yon[m + j] = yon[t + j]; } m += 3; } nt = m / 3; };
  // Parçanın atılacağı pay (m): boyu, alanı ve kalınlığı; pencere camı kalır (yoksa kulenin içinden gök görünür), yaprak seyreltildiği için kalır
  const onem = alan0.map((s, k) => Math.min(boy[k] / 2.2, Math.sqrt(s / 5), s / (boy[k] || 1) * 1.25)), kucuk = [];
  for (let k = 0; k < NP; k++) if (adet[k] && !sakla[k] && !cam(k) && !(bitki(k) && adet[k] < 9)) {
    if (kart && T[k * 8] === 3 && adet[k] >= 36 && alan0[k] < boy[k] * 0.17) atik[k] = 1;       // yaprağı çizilmeyen sarmaşığın dalı da çizilmez
    else kucuk.push(k);
  }
  topla();
  kucuk.sort((a, b) => onem[a] - onem[b]);
  for (const e of ADIM) {
    if (nt <= butce || e > enCok) break;
    for (let tur = 0; tur < 4 && nt > butce; tur++) {
      let n = 0;
      const once = nt;
      komsu(); kilit.fill(0);
      for (let t = 0; t < nt * 3; t += 3) for (let i = 0; i < 3; i++) {
        const a = Y[t + i], b = Y[t + (i + 1) % 3];
        if (mal[t + i] < 0 || degisti[a] || degisti[b]) {
          if (a > b && karsi(a, b)) mal[t + i] = 9;        // ortak kenar öteki üçgende sayılır
          else { const x = sapma(a, b), y = sapma(b, a); mal[t + i] = Math.min(x, y); yon[t + i] = x <= y ? 1 : 0; }
        }
        if (mal[t + i] > e) continue;
        KA[n] = yon[t + i] ? a : b; KB[n] = yon[t + i] ? b : a; sira[n] = Math.round(mal[t + i] * 1e6) * 1048576 + n; n++;
      }
      degisti.fill(0);
      sira.subarray(0, n).sort();
      for (let i = 0; i < n; i++) { const c = sira[i] % 1048576; if (!kilit[KA[c]] && !kilit[KB[c]]) tasi(KA[c], KB[c]); }
      topla();
      if (once - nt < once * 0.02) break;
    }
    if (nt <= butce) break;                               // küçük ya da görünmeyecek kadar ince parçalar, en küçükten başlayıp bütçeye dek
    adet.fill(0); for (let t = 0; t < nt; t++) adet[par[Y[t * 3]]]++;
    let kalan = nt;
    for (const k of kucuk) { if (onem[k] > e || kalan <= butce) break; if (!atik[k]) { atik[k] = 1; kalan -= adet[k]; } }
    topla();
  }
  // Kalan köşeler
  const cw = [], cy = [], I = new Uint16Array(nt * 3);
  tab.fill(-1);
  for (let i = 0; i < nt * 3; i++) for (let h = (Math.imul(W[i], 73856093) ^ Math.imul(Y[i], 19349663)) & (cap - 1); ; h = (h + 1) & (cap - 1)) {
    const o = tab[h];
    if (o < 0) { tab[h] = I[i] = cw.length; cw.push(W[i]); cy.push(Y[i]); break; }
    if (cw[o] === W[i] && cy[o] === Y[i]) { I[i] = o; break; }
  }
  const n = cw.length, out = { n, pos: new Float32Array(n * 3), nrm: new Int8Array(n * 4), ext: new Uint8Array(n * 4), uv: new Float32Array(n * 2), wave: new Uint8Array(n * 4), idx: I };
  for (let i = 0; i < n; i++) {
    const v = cw[i], p = cy[i], s = buyut[p], c = oz[p * 4 + 3];
    for (let k = 0; k < 3; k++) { const o = oz[p * 4 + k] / c, q = pos[p * 3 + k]; out.pos[i * 3 + k] = s ? o + (q - o) * s : q; }
    for (let k = 0; k < 4; k++) { out.nrm[i * 4 + k] = A.nrm[v * 4 + k]; out.ext[i * 4 + k] = ext[v * 4 + k]; out.wave[i * 4 + k] = wave[v * 4 + k]; }
    out.uv[i * 2] = uv[v * 2]; out.uv[i * 2 + 1] = uv[v * 2 + 1];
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

// Uzak kademenin üçgen bütçesi: kalelerde seviyeye göre, ötekinde tam modelin payı
const KALE = [2800, 3400, 4400, 5600, 7500], ESYA = /^([pky]_|totem|trap)/;
async function prepare(dir, name) {
  const pack = await loadPack(`${dir}${name}.kfp`), { top, rad, doku, ates, baca, kanat } = pack.meta, A = readArrays(pack, name), boy = Math.max(top, rad * 2), esya = ESYA.test(name), n = A.idx.length / 3;
  const lo = sadelestir(A, name.startsWith('tower') ? KALE[name.slice(6) - 1] : esya ? Math.max(120, n * 0.4) : clamp(n * 0.135, 900, 2800), clamp(boy * 0.05, 0.012, 0.11), !esya);
  delete A.par; delete A.T;
  return { hi: A, lo, burn: burnSpots(A, top), foot: footprint(A, rad + 0.5), top, rad, sheet: doku || name, fires: ates, chimney: baca, kanat };
}

/** { dir, names } → { ad: { hi, lo, burn, foot, top, rad, sheet, fires, chimney } ya da { fail } } · { detail: adres } → { data, size, layers } */
export async function build({ dir, names, detail: sheet }) {
  if (sheet) return detail(sheet);
  const out = {};
  for (const n of names) out[n] = await prepare(dir, n).catch((e) => ({ fail: String(e?.stack || e) }));
  return out;
}
serve(build);
