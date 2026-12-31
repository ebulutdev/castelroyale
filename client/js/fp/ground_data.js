// Komutan gözü arazisinin hesap işi: engel ızgarası, uzaklık alanları, bölge dokuları, düğüm ağacı ve zemin ayrıntı dokusu.
// ground.js bunu ayrı iş parçacığında çalıştırır (jobs.js); sonuç düz dizilerdir.
import { DataUtils } from '../../vendor/three.module.js';
import { LX, LY } from './coords.js';
import { loadPack, loadBitmap } from './pack.js';
import { clamp } from './mathpool.js';
import { serve } from './jobs.js';

export const PATCH = 16, LEVELS = 6;              // arazi ağının dört ağacı: düğüm eni (kare), kademe sayısı
export const ZT = 0.2;                            // bölge dokusunun adımı (m)
export const EDGE_MAX = 1.6;                      // sınır uzaklığı dokusu bu mesafede doyar (m)
export const DECK = { len: 1.72, wide: 0.72, open: 0.95 };   // köprü tablası (art/world/continent.py _oriented_bridge)
const NONE = 255;                                 // bölge dışı
const CELL = 10;                                  // sunucu ızgarası (mantıksal birim)
const L_TO_M = 5 / (48 * Math.SQRT2);
const OCEAN = 1, MOUNTAIN = 2, LAKE = 4, RIVER = 8, BRIDGE = 16;
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const WATER = -0.4;                               // zemin bunun altındaysa su kenarı: yürünmez

// ------------------------------------------------------------------ iki tarafın da kullandığı sorgular (G: buildField çıktısı)

export function zoneIndex(G, x, z) {
  const a = Math.floor(x / ZT), b = Math.floor(z / ZT);
  return a < 0 || b < 0 || a >= G.zw || b >= G.zh ? NONE : G.zone[(b * G.zw + a) * 2];
}

/** Köprü tablasının üstündeyse kemerin yüksekliği, değilse 0 */
export function onDeck(G, x, z, wide) {
  for (let i = 0; i < G.bridges.length; i++) {
    const b = G.bridges[i], dx = x - b.x, dz = z - b.z, t = dx * b.ax + dz * b.az;
    if (Math.abs(t) < DECK.len && Math.abs(dx * b.az - dz * b.ax) < wide) return 0.114 + 0.26 * Math.cos((Math.PI * t) / 3.4);
  }
  return 0;
}

// ------------------------------------------------------------------ sunucuyla aynı engel ızgarası

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** server/blitz.js zoneAtLogical: en yakın üç bölge merkezinden içinde olunan */
function zoneAt(zones, x, y) {
  let b0 = -1, d0 = Infinity, b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
  for (let i = 0; i < zones.length; i++) {
    const d = (x - zones[i].cx) ** 2 + (y - zones[i].cy) ** 2;
    if (d < d0) { b2 = b1; d2 = d1; b1 = b0; d1 = d0; b0 = i; d0 = d; } else if (d < d1) { b2 = b1; d2 = d1; b1 = i; d1 = d; } else if (d < d2) { b2 = i; d2 = d; }
  }
  if (b0 >= 0 && inPoly(x, y, zones[b0].poly)) return b0;
  if (b1 >= 0 && inPoly(x, y, zones[b1].poly)) return b1;
  return b2 >= 0 && inPoly(x, y, zones[b2].poly) ? b2 : -1;
}

/** NavGrid._bakeStaticTerrain'in (Blender ızgaralı yol) birebir karşılığı. { cols, rows, flags, bridges } */
function buildNavFlags(cont, tg) {
  const cols = Math.ceil(cont.worldW / CELL), rows = Math.ceil(cont.worldH / CELL), size = cols * rows;
  const f = new Uint8Array(size), bridges = [], segs = [];
  const grid = tg && tg.cols === cols && tg.rows === rows;
  const bits = (b64) => { const s = atob(b64), o = new Uint8Array(size); for (let i = 0; i < size; i++) o[i] = (s.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1; return o; };
  const mtn = grid && bits(tg.mountain), lake = grid && bits(tg.lake);
  for (const e of cont.edges) {
    if (e.kind !== 'river' && e.kind !== 'bridge') continue;
    const p = e.path;
    for (let i = 0; i < p.length - 1; i++) segs.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]]);
    if (e.kind === 'bridge') { const m = p[Math.floor(p.length / 2)]; bridges.push({ lx: m[0], ly: m[1], a: cont.zones[e.zoneA], b: cont.zones[e.zoneB] }); }
  }
  const riv2 = (1.02 / L_TO_M) ** 2;
  for (let i = 0; i < size; i++) {
    const cx = i % cols, x = (cx + 0.5) * CELL, y = (((i / cols) | 0) + 0.5) * CELL;
    if (zoneAt(cont.zones, x, y) < 0) { f[i] = OCEAN; continue; }
    if (grid) { if (lake[i]) f[i] |= LAKE; if (mtn[i]) f[i] |= MOUNTAIN; }
    if (!(f[i] & LAKE)) for (const [ax, ay, bx, by] of segs) {
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 > 1e-6 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
      if ((x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 < riv2) { f[i] |= RIVER; break; }
    }
  }
  for (const b of bridges) for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const i = cy * cols + cx;
    if (!(f[i] & OCEAN) && ((cx + 0.5) * CELL - b.lx) ** 2 + ((cy + 0.5) * CELL - b.ly) ** 2 <= 784) f[i] = (f[i] & ~(RIVER | MOUNTAIN)) | BRIDGE;
  }
  if (grid) { relaxRim(f, cols, rows); openZones(f, cols, rows, cont.zones); }
  return { cols, rows, flags: f, bridges };
}

const isWalk = (t) => !(t & (OCEAN | MOUNTAIN)) && (!(t & (LAKE | RIVER)) || !!(t & BRIDGE));

/** NavGrid._relaxMountainRim: kalın sırtların dış bir hücresi yürünür */
function relaxRim(f, cols, rows) {
  const depth = new Uint8Array(f.length), q = [];
  const isM = (i) => (f[i] & MOUNTAIN) !== 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (isM(i) && (x === 0 || y === 0 || x === cols - 1 || y === rows - 1 || D8.some(([a, b]) => !isM((y + b) * cols + x + a)))) { depth[i] = 1; q.push(i); }
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % cols, y = (i / cols) | 0;
    for (const [a, b] of D8) {
      const nx = x + a, ny = y + b, j = ny * cols + nx;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || !isM(j) || depth[j]) continue;
      depth[j] = depth[i] + 1; q.push(j);
    }
  }
  const open = [];
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    if (depth[y * cols + x] !== 1) continue;
    let thick = false;
    for (let b = -2; b <= 2 && !thick; b++) for (let a = -2; a <= 2; a++) {
      const xx = x + a, yy = y + b;
      if (xx >= 0 && yy >= 0 && xx < cols && yy < rows && depth[yy * cols + xx] >= 3) { thick = true; break; }
    }
    if (thick) open.push(y * cols + x);
  }
  for (const i of open) {
    const free = (j) => isWalk(f[j]);
    const n = free(i - cols), e = free(i + 1), s = free(i + cols), w = free(i - 1);
    const links = (n && e && free(i - cols + 1)) + (e && s && free(i + cols + 1)) + (s && w && free(i + cols - 1)) + (w && n && free(i - cols - 1));
    const cnt = n + e + s + w;
    if (cnt === 0 || (cnt === 4 ? Math.max(1, cnt - links) : cnt - links) > 1) continue;
    f[i] &= ~MOUNTAIN;
  }
}

/** NavGrid._ensureZonesReachable: dağla kapanan bölgeye geçit açar */
function openZones(f, cols, rows, zones) {
  const D4 = [1, 0, -1, 0, 0, 1, 0, -1];
  for (let pass = 0; pass < 12; pass++) {
    const lab = new Int32Array(f.length).fill(-1), sizes = [], q = new Int32Array(f.length);
    for (let s = 0; s < f.length; s++) {
      if (lab[s] !== -1 || !isWalk(f[s])) continue;
      let h = 0, t = 0;
      q[t++] = s; lab[s] = sizes.length;
      while (h < t) {
        const i = q[h++], x = i % cols, y = (i / cols) | 0;
        for (let k = 0; k < 8; k += 2) {
          const nx = x + D4[k], ny = y + D4[k + 1], j = ny * cols + nx;
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && lab[j] === -1 && isWalk(f[j])) { lab[j] = sizes.length; q[t++] = j; }
        }
      }
      sizes.push(t);
    }
    if (!sizes.length) return;
    let main = 0, cut = -1;
    for (let k = 1; k < sizes.length; k++) if (sizes[k] > sizes[main]) main = k;
    for (const z of zones) {
      if (z.biome === 'lake_fish') continue;
      const i = clamp(Math.floor(z.cy / CELL), 0, rows - 1) * cols + clamp(Math.floor(z.cx / CELL), 0, cols - 1);
      if (isWalk(f[i]) && lab[i] !== main) { cut = lab[i]; break; }
    }
    if (cut < 0) return;
    const prev = new Int32Array(f.length).fill(-2);
    let h = 0, t = 0, hit = -1;
    for (let i = 0; i < f.length; i++) if (lab[i] === cut) { prev[i] = -1; q[t++] = i; }
    while (h < t && hit < 0) {
      const i = q[h++], x = i % cols, y = (i / cols) | 0;
      for (let k = 0; k < 8; k += 2) {
        const nx = x + D4[k], ny = y + D4[k + 1], j = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || prev[j] !== -2) continue;
        if (lab[j] === main) { prev[j] = i; hit = j; break; }
        if (!(f[j] & MOUNTAIN) || (f[j] & OCEAN)) continue;
        prev[j] = i; q[t++] = j;
      }
    }
    if (hit < 0) return;
    for (let i = prev[hit]; i >= 0 && prev[i] !== -1; i = prev[i]) {
      const x = i % cols, y = (i / cols) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const xx = x + a, yy = y + b;
        if (xx >= 0 && yy >= 0 && xx < cols && yy < rows) f[yy * cols + xx] &= ~MOUNTAIN;
      }
    }
  }
}

// ------------------------------------------------------------------ uzaklık alanı

/** Bir satırın kesin uzaklık dönüşümü (Felzenszwalb). f: kareler, s: örnek adımı (m) */
function edt1(f, at, stride, n, s, v, z, tmp) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let i = 0; i < n; i++) tmp[i] = f[at + i * stride];
  for (let q = 1; q < n; q++) {
    let c;
    do { c = ((tmp[q] + (q * s) ** 2) - (tmp[v[k]] + (v[k] * s) ** 2)) / (2 * s * s * (q - v[k])); } while (c <= z[k] && --k >= 0);
    k++; v[k] = q; z[k] = c; z[k + 1] = Infinity;
  }
  for (let q = 0, j = 0; q < n; q++) {
    while (z[j + 1] < q) j++;
    f[at + q * stride] = ((q - v[j]) * s) ** 2 + tmp[v[j]];
  }
}

const GOVDE = 0.42, BOGAZ = 1.7;                  // m: motion.js → BODY; bundan dar aralık boğaz sayılır
/**
 * Dar geçitler: sunucu birliği bir nokta olarak yürütür, tek hücrelik (~0,7 m) aralıktan ordu geçer. Atın gövde payı ve alanın
 * yumuşatılması o aralığı kapatıyordu. Boğazdaki noktalarda pay düşülür: komutanın ortası sunucuda yürünen her yere girebilir
 * (kayaların kendi çarpışması ayrıca sürer). → [[nokta, uzaklık]]
 */
function bogazlar(block, ham, cols, rows, sx, sz) {
  const dar = new Uint8Array(block.length), L = [], yon = [[1, 0], [0, 1], [1, 1], [1, -1]].map(([a, b]) => [a, b, Math.hypot(a * sx, b * sz)]);
  const duvar = (x, y, a, b, l) => { for (let k = 1; k * l <= BOGAZ; k++) { const p = x + a * k, q = y + b * k; if (p < 0 || q < 0 || p >= cols || q >= rows) return 1e9; if (block[q * cols + p]) return k * l; } return 1e9; };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (block[i] || ham[i] >= BOGAZ / 2) continue;
    for (const [a, b, l] of yon) if (duvar(x, y, a, b, l) + duvar(x, y, -a, -b, l) - l < BOGAZ) { dar[i] = 1; break; }
  }
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {      // boğazın ağzı da: alan orada yarıda kesilmesin
    const i = y * cols + x;
    if (!block[i] && (dar[i] || dar[i - 1] || dar[i + 1] || dar[i - cols] || dar[i + cols])) L.push([i, ham[i] + GOVDE - 0.02]);
  }
  return L;
}

/** block (1 = engel) -> işaretli uzaklık (m; + açık, - engel içi), basamakları yumuşatılmış */
export function signedField(block, cols, rows, sx, sz, gecit = false) {
  const n = cols * rows, BIG = 1e4, m = Math.max(cols, rows) + 1;
  const v = new Int32Array(m), z = new Float64Array(m + 1), tmp = new Float64Array(m);
  const run = (want) => {
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = block[i] === want ? 0 : BIG;
    for (let y = 0; y < rows; y++) { edt1(d, y * cols, 1, cols, sx, v, z, tmp); }
    for (let x = 0; x < cols; x++) { edt1(d, x, cols, rows, sz, v, z, tmp); }
    return d;
  };
  const out = run(1), inn = run(0), half = (sx + sz) / 4;
  for (let i = 0; i < n; i++) out[i] = block[i] ? half - Math.sqrt(inn[i]) : Math.sqrt(out[i]) - half;
  const dar = gecit ? bogazlar(block, out, cols, rows, sx, sz) : [];
  for (let p = 0; p < 2; p++) {
    inn.set(out);
    for (let y = 1; y < rows - 1; y++) {
      for (let i = y * cols + 1, e = i + cols - 2; i < e; i++) out[i] = inn[i] * 0.25 + (inn[i - 1] + inn[i + 1] + inn[i - cols] + inn[i + cols]) * 0.125 + (inn[i - cols - 1] + inn[i - cols + 1] + inn[i + cols - 1] + inn[i + cols + 1]) * 0.0625;
    }
  }
  for (const [i, v] of dar) if (v > out[i]) out[i] = v;
  return out;
}

// ------------------------------------------------------------------ sunucu engeli görünür olsun

/** 0..1 yumuşak değer gürültüsü */
function lump(x, z) {
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const h = (p, q) => { const t = Math.sin(p * 127.1 + q * 311.7) * 43758.5453; return t - Math.floor(t); };
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

/** Sunucuda dağ sayılan ama düz çimen görünen etekler alçak kayalığa yükseltilir; göl ve nehrin yürünmeyen kuru kıyısı
 *  çakıllanır. kind: 1 dağ, 2 su. Dönen örtü: 0..0,5 çakıl, 0,5..1 kaya (çimen de buna bakar). H yerinde değişir. */
function dressBlocked(H, kind, cols, rows, sx, sz) {
  const n = cols * rows, tmp = new Float32Array(n), low = new Float32Array(n), R = 5, veil = new Uint8Array(n);
  const rock = signedField(kind.map((k) => (k === 1 ? 1 : 0)), cols, rows, sx, sz), wet = signedField(kind.map((k) => (k === 2 ? 1 : 0)), cols, rows, sx, sz);
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {     // çevredeki en alçak zemin (~1,7 m)
    let m = 1e9;
    for (let a = Math.max(0, x - R); a <= Math.min(cols - 1, x + R); a++) m = Math.min(m, H[y * cols + a]);
    tmp[i] = m;
  }
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
    let m = 1e9;
    for (let b = Math.max(0, y - R); b <= Math.min(rows - 1, y + R); b++) m = Math.min(m, tmp[b * cols + x]);
    low[i] = Math.max(m, -0.15);
  }
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
    const d = -rock[i];
    if (d > -0.12) {
      const X = x * sx, Z = y * sz, t = clamp((d + 0.12) / 0.62, 0, 1), rise = t * t * (3 - 2 * t);
      const top = low[i] + rise * (0.42 + 0.48 * lump(X * 1.15, Z * 1.15) + 0.26 * lump(X * 2.7 + 9, Z * 2.7));
      const need = clamp((top - H[i]) / 0.18, 0, 1);         // zaten yüksek kayaya dokunulmaz
      if (top > H[i]) H[i] = top;
      veil[i] = need * rise > 0.02 ? 128 + 127 * Math.min(1, need * rise * 2.2) : 0;
    }
    if (!veil[i] && wet[i] < 0.15 && H[i] > -0.42) veil[i] = 124 * clamp((0.15 - wet[i]) / 0.45, 0, 1);
  }
  return veil;
}

// ------------------------------------------------------------------ alan

/** cont: store.continent, grid: store.terrainGrid. Dönen: ground.js'in G nesnesi (M dışında) */
async function buildField({ dir, mapId, cont, grid }) {
  const pack = await loadPack(`${dir}map_${mapId}.kfp`), M = pack.meta, raw = pack.get('height');
  const cols = M.cols, rows = M.rows, n = cols * rows, H = new Float32Array(n);
  for (let i = 0; i < n; i++) H[i] = raw[i] / M.hScale;
  const sx = (M.x1 - M.x0) / (cols - 1), sz = (M.z1 - M.z0) / (rows - 1);
  const nav = buildNavFlags(cont, grid);

  // Bölge numarası ve sınıra uzaklık dokusu
  const zw = Math.ceil(cont.worldW / LX / ZT), zh = Math.ceil(cont.worldH / LY / ZT);
  const zone = new Uint8Array(zw * zh * 2).fill(NONE), edge = new Uint8Array(zw * zh).fill(255);
  const xs = [];
  for (let zi = 0; zi < cont.zones.length; zi++) {          // tarama çizgisiyle çokgen doldurma
    const poly = cont.zones[zi].poly;
    for (let y = 0; y < zh; y++) {
      const wy = (y + 0.5) * ZT * LY;
      xs.length = 0;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a[1] > wy) !== (b[1] > wy)) xs.push((a[0] + ((b[0] - a[0]) * (wy - a[1])) / (b[1] - a[1])) / LX / ZT - 0.5);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= xs[k + 1] && x < zw; x++) zone[(y * zw + x) * 2] = zi;
    }
  }
  const R = Math.ceil(EDGE_MAX / ZT);
  for (const e of cont.edges) {
    if (e.zoneB < 0) continue;
    for (let k = 0; k + 1 < e.path.length; k++) {
      const ax = e.path[k][0] / LX, az = e.path[k][1] / LY, dx = e.path[k + 1][0] / LX - ax, dz = e.path[k + 1][1] / LY - az, l2 = dx * dx + dz * dz || 1e-6;
      const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) / ZT) - R), x1 = Math.min(zw - 1, Math.ceil(Math.max(ax, ax + dx) / ZT) + R);
      const y0 = Math.max(0, Math.floor(Math.min(az, az + dz) / ZT) - R), y1 = Math.min(zh - 1, Math.ceil(Math.max(az, az + dz) / ZT) + R);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5) * ZT - ax, pz = (y + 0.5) * ZT - az, t = clamp((px * dx + pz * dz) / l2, 0, 1), i = y * zw + x;
        const d = (Math.hypot(px - dx * t, pz - dz * t) / EDGE_MAX) * 255;
        if (d < edge[i]) { edge[i] = d; zone[i * 2 + 1] = zone[i * 2] === e.zoneA ? e.zoneB : e.zoneA; }
      }
    }
  }

  const bridges = nav.bridges.map((b) => {
    // Tabla iki bölge merkezini birleştiren yönde (ızgara uzayında birim) uzanır
    const dx = (b.b.cx - b.a.cx) / LX, dz = (b.b.cy - b.a.cy) / LY, d = Math.hypot(dx, dz) || 1;
    return { x: b.lx / LX, z: b.ly / LY, ax: dx / d, az: dz / d };
  });
  const F = { H, cols, rows, sx, sz, zone, edge, zw, zh, bridges };

  // Yürünür / engelli örnekler: sunucu ızgarası + gerçek su kenarı (sunucunun göl maskesi 0,85 m kaymıştır)
  const blockA = new Uint8Array(n), blockB = new Uint8Array(n), sea = new Uint8Array(n), kind = new Uint8Array(n), q = [];
  for (let y = 0, i = 0; y < rows; y++) {
    const z = M.z0 + y * sz;
    for (let x = 0; x < cols; x++, i++) {
      const X = M.x0 + x * sx, lx = X * LX, ly = z * LY, out = zoneIndex(F, X, z) === NONE;
      if (H[i] < WATER && out) { sea[i] = 1; q.push(i); }
      const c = nav.flags[clamp(Math.floor(ly / CELL), 0, nav.rows - 1) * nav.cols + clamp(Math.floor(lx / CELL), 0, nav.cols - 1)];
      const hard = out || lx < 44 || ly < 44 || lx > cont.worldW - 44 || ly > cont.worldH - 44 || (c & (OCEAN | MOUNTAIN)) !== 0;
      const deck = onDeck(F, X, z, DECK.open);
      if (!out && !deck) kind[i] = c & MOUNTAIN ? 1 : !isWalk(c) && H[i] >= WATER ? 2 : 0;
      blockB[i] = hard ? 1 : 0;
      blockA[i] = hard || (!deck && (H[i] < WATER || !isWalk(c))) ? 1 : 0;
    }
  }
  for (let ring = 0, h = 0; ring < 5; ring++) for (const end = q.length; h < end; h++) {   // deniz, bölge kenarının ~1,5 m içine de girer
    const i = q[h];
    for (const j of [i - 1, i + 1, i - cols, i + cols]) if (H[j] < WATER && !sea[j]) { sea[j] = 1; q.push(j); }
  }
  for (let i = 0; i < n; i++) if (sea[i]) blockB[i] = 1;    // deniz donmaz
  F.sea = sea;
  F.open = signedField(blockA, cols, rows, sx, sz, true);
  F.ice = signedField(blockB, cols, rows, sx, sz, true);

  const veil = dressBlocked(H, kind, cols, rows, sx, sz);

  // Yükseklik + engel örtüsü (yarım hassasiyet) ve biçim dokusu: eğim (karekök kodlu), çukur gölgesi
  const half = new Uint16Array(n * 2), geo = new Uint8Array(n * 4);
  const at = (x, y) => H[clamp(y, 0, rows - 1) * cols + clamp(x, 0, cols - 1)];
  const enc = (s) => clamp(Math.sign(s) * Math.sqrt(Math.abs(s) / 4), -1, 1) * 127.5 + 127.5;
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      half[i * 2] = DataUtils.toHalfFloat(H[i]); half[i * 2 + 1] = DataUtils.toHalfFloat(veil[i] / 255);
      const h = H[i];
      geo[i * 4] = enc((at(x + 1, y) - at(x - 1, y)) / (2 * sx));
      geo[i * 4 + 1] = enc((at(x, y + 1) - at(x, y - 1)) / (2 * sz));
      let occ = 0;
      for (let k = 2; k <= 8; k *= 2) occ += Math.max(0, (at(x + k, y) + at(x - k, y) + at(x, y + k) + at(x, y - k)) / 4 - h) / k;
      geo[i * 4 + 2] = 255 * clamp(1 - occ * 1.1, 0.35, 1);
      geo[i * 4 + 3] = veil[i];
    }
  }
  F.half = half; F.geo = geo;

  // Dört ağacın düğüm yükseklik sınırları: kademe başına { w, h, lo, hi }
  F.tree = [];
  for (let l = 0; l < LEVELS; l++) {
    const span = PATCH << l, w = Math.ceil((cols - 1) / span), hh = Math.ceil((rows - 1) / span), lo = new Float32Array(w * hh).fill(1e9), hiY = new Float32Array(w * hh).fill(-1e9);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (l === 0) {
        for (let b = y * span; b <= Math.min(rows - 1, (y + 1) * span); b++) for (let a = x * span; a <= Math.min(cols - 1, (x + 1) * span); a++) { const v = H[b * cols + a]; if (v < lo[k]) lo[k] = v; if (v > hiY[k]) hiY[k] = v; }
      } else {
        const c = F.tree[l - 1];
        for (let b = y * 2; b < Math.min(c.h, y * 2 + 2); b++) for (let a = x * 2; a < Math.min(c.w, x * 2 + 2); a++) { lo[k] = Math.min(lo[k], c.lo[b * c.w + a]); hiY[k] = Math.max(hiY[k], c.hi[b * c.w + a]); }
      }
    }
    F.tree.push({ span, w, h: hh, lo, hi: hiY });
  }
  return F;
}

// ------------------------------------------------------------------ ayrıntı dokusu

/** ground_detail.webp → altı katman: R parlaklık oranı, G ton, BA normal (yükseklikten) */
async function buildDetail({ dir, eco }) {
  const bmp = await loadBitmap(`${dir}ground_detail.webp`), S = bmp.width / 3, L = bmp.height / S, N = eco ? S / 2 : S;
  const out = new Uint8Array(N * N * 4 * L), g = new OffscreenCanvas(N * 3, N).getContext('2d', { willReadFrequently: true });
  const K = 380 * (S / 1024);
  for (let l = 0; l < L; l++) {
    g.drawImage(bmp, 0, l * S, S * 3, S, 0, 0, N * 3, N);
    const px = g.getImageData(0, 0, N * 3, N).data, row = N * 12, o = l * N * N * 4;
    for (let y = 0; y < N; y++) {
      const up = ((y + N - 1) % N) * row + 8 * N, dn = ((y + 1) % N) * row + 8 * N, me = y * row;
      for (let x = 0; x < N; x++) {
        const k = o + (y * N + x) * 4, a = me + x * 4, h = me + 8 * N;
        out[k] = px[a]; out[k + 1] = px[a + N * 4];
        out[k + 2] = clamp(127.5 + ((px[h + ((x + N - 1) % N) * 4] - px[h + ((x + 1) % N) * 4]) / 255) * K, 0, 255);
        out[k + 3] = clamp(127.5 + ((px[up + x * 4] - px[dn + x * 4]) / 255) * K, 0, 255);
      }
    }
  }
  bmp.close();
  return { data: out, size: N, layers: L };
}

// ------------------------------------------------------------------ iş parçacığı

/** { part: 'field' | 'detail', dir, ... } */
export const build = (job) => (job.part === 'field' ? buildField(job) : buildDetail(job));
serve(build);
