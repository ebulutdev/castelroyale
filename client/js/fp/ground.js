// Komutan gözü — arazi: yükseklik, engel haritası, zemin ağı ve gölgelendiricisi. ctx.ground'u kurar.
//
//  * Ağ: tek örnekli çizim. Yakında 0,35 m'lik ızgara, uzakta dört ağaçla seyrekleşir; köşeler bir kaba kademeye
//    kayarak geçtiği için ne dikiş ne de sıçrama olur (CDLOD).
//  * Renk: haritanın mevsim dokusu (2B haritayla aynı renk). Göz hizasındaki ayrıntı ground_detail.webp'in altı
//    katmanından gelir (çim, toprak, kaya, kar, yaprak, çakıl; üretici: art/fp/make_ground.py) ve yalnız ORAN taşır.
//  * Sınır: yerde iki yanı sahibinin renginde çizgi, üstünde seyrek kazıklar (yandan bakışta çizgi incelir, flama okunur).
//  * Engel: sunucunun NavGrid ızgarası burada aynen kurulur (server/navgrid.js), üstüne gerçek su kıyısı eklenir;
//    işaretli uzaklık alanına çevrilir ki motion.js kare hücrelere takılmadan kaysın.
import * as THREE from '../../vendor/three.module.js';
import { store } from '../store.js';
import { fp, MODE } from './state.js';
import { LX, LY, grid2x, grid2z } from './coords.js';
import { loadPack } from './pack.js';
import { clamp, damp } from './mathpool.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href;
const CELL = 10;                                  // sunucu ızgarası (mantıksal birim)
const L_TO_M = 5 / (48 * Math.SQRT2);
const OCEAN = 1, MOUNTAIN = 2, LAKE = 4, RIVER = 8, BRIDGE = 16;
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const NONE = 255;
const WATER = -0.4;                               // zemin bunun altındaysa su kenarı: yürünmez
const ICE_Y = -0.82;
const ZT = 0.2;                                   // bölge dokusunun adımı (m)
const EDGE_MAX = 1.6;                             // sınır uzaklığı dokusu bu mesafede doyar (m)
const DECK = { len: 1.72, wide: 0.72, open: 0.95 };   // köprü tablası (art/world/continent.py _oriented_bridge)

const PATCH = 16, LEVELS = 6, MAX_NODES = 700;
const LOD0 = { high: 36, balanced: 26, eco: 19 };     // en ince ızgaranın yarıçapı (m); PATCH köşegeninin 2,3 katından küçük olamaz
const FADE_SEC = 9;                                   // mevsim geçişi

// Uzun hazırlık oyunun karesini tutmasın: ~6 ms'lik dilimler
let sliceAt = 0;
async function breathe() {
  if (performance.now() - sliceAt < 6) return;
  await new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(r)));
  sliceAt = performance.now();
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
async function buildNavFlags(cont, tg) {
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
    if (cx === 0) await breathe();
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
  if (grid) { relaxRim(f, cols, rows); await breathe(); openZones(f, cols, rows, cont.zones); }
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

/** block (1 = engel) -> işaretli uzaklık (m; + açık, - engel içi), basamakları yumuşatılmış */
async function signedField(block, cols, rows, sx, sz) {
  const n = cols * rows, BIG = 1e4, m = Math.max(cols, rows) + 1;
  const v = new Int32Array(m), z = new Float64Array(m + 1), tmp = new Float64Array(m);
  const run = async (want) => {
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = block[i] === want ? 0 : BIG;
    for (let y = 0; y < rows; y++) { edt1(d, y * cols, 1, cols, sx, v, z, tmp); if (!(y & 63)) await breathe(); }
    for (let x = 0; x < cols; x++) { edt1(d, x, cols, rows, sz, v, z, tmp); if (!(x & 63)) await breathe(); }
    return d;
  };
  const out = await run(1), inn = await run(0), half = (sx + sz) / 4;
  for (let i = 0; i < n; i++) out[i] = block[i] ? half - Math.sqrt(inn[i]) : Math.sqrt(out[i]) - half;
  for (let p = 0; p < 2; p++) {
    inn.set(out);
    for (let y = 1; y < rows - 1; y++) {
      for (let i = y * cols + 1, e = i + cols - 2; i < e; i++) out[i] = inn[i] * 0.25 + (inn[i - 1] + inn[i + 1] + inn[i - cols] + inn[i + cols]) * 0.125 + (inn[i - cols - 1] + inn[i - cols + 1] + inn[i + cols - 1] + inn[i + cols + 1]) * 0.0625;
      if (!(y & 127)) await breathe();
    }
  }
  return out;
}

// ------------------------------------------------------------------ gölgelendirici

const VERT_HEAD = /* glsl */`
uniform sampler2D uHeight; uniform vec4 uGrid; uniform vec2 uStep; uniform vec3 uEye; uniform float uLod0;
attribute vec4 aNode;                      // ızgara köşesi (x, z), adım (hücre), üst kademe gibi
varying vec3 vW; varying vec2 vGeo;
float gH(vec2 g) { return texelFetch(uHeight, ivec2(g + 0.5), 0).r; }
vec3 gP(vec2 g) { return vec3(uGrid.x + g.x * uStep.x, gH(g), uGrid.y + g.y * uStep.y); }
vec3 terrain() {
  // aNode.w = 1: bu düğüm bir üst kademenin ağıymış gibi davranır (köşeler çifter çifter üst üste biner)
  vec2 lim = uGrid.zw, i = floor(position.xz / (1.0 + aNode.w));
  float s = aNode.z * (1.0 + aNode.w);
  vec2 g = min(aNode.xy + i * s, lim), c = min(aNode.xy + (i - mod(i, 2.0)) * s, lim);
  vec3 p = gP(g);
  float k = clamp((distance(p, uEye) / (uLod0 * s) - 0.74) / 0.22, 0.0, 1.0);
  p = mix(p, gP(c), k);
  vGeo = (mix(g, c, k) + 0.5) / (lim + 1.0);
  return p;
}`;

const FRAG_HEAD = /* glsl */`
precision highp sampler2DArray;
uniform sampler2D uGeo, uMapA, uMapB, uEdge, uZone, uOwner, uWear; uniform sampler2DArray uDet;
uniform vec4 uMap, uZoneMap; uniform float uFade, uRain, uGlow;
varying vec3 vW; varying vec2 vGeo;
vec3 gN, gBase; float gRough, gAo; vec3 gGlow, gCol;
float gTile;                               // tekrar kırıcı seçim (0..8)
vec4 det(float l, vec2 uv, vec2 dx, vec2 dy) {
  float i = floor(gTile), f = smoothstep(0.35, 0.65, gTile - i);
  vec2 oa = fract(vec2(i, i + 0.5) * vec2(0.754877, 0.569840)), ob = fract(vec2(i + 1.0, i + 1.5) * vec2(0.754877, 0.569840));
  vec4 a = vec4(0.0), b = vec4(0.0);
  if (f < 0.99) a = textureGrad(uDet, vec3(uv + oa, l), dx, dy);
  if (f > 0.01) b = textureGrad(uDet, vec3(uv + ob, l), dx, dy);
  float k = clamp(f + (b.r - a.r) * 1.6 * f * (1.0 - f) * 4.0, 0.0, 1.0);        // yüksek olan öne çıkar
  return mix(a, b, f < 0.01 ? 0.0 : f > 0.99 ? 1.0 : k);
}
float ratio(float t) { return 4.0 * t * t; }
float cover(float s, float a, float b, float px) { return clamp((min(b, s + px * 0.5) - max(a, s - px * 0.5)) / px, 0.0, 1.0); }
void ground() {
  float dist = length(vW - cameraPosition);
  vec2 g = texture2D(uGeo, vGeo).xy * 2.0 - 1.0; vec4 geo = texture2D(uGeo, vGeo);
  g *= abs(g) * 4.0;                       // eğim (dy/dx, dy/dz), karekök kodlu
  vec3 base = normalize(vec3(-g.x, 1.0, -g.y));
  float slope = length(g);
  vec2 mu = (vW.xz - uMap.xy) * uMap.zw;
  vec3 m = texture2D(uMapA, mu).rgb;
  if (uFade > 0.0) m = mix(m, texture2D(uMapB, mu).rgb, uFade);

  // Büyük ölçekli kırılım: 1-14 m'lik tonlar (döşeme tekrarı ve düz boya görünümü olmasın)
  float n1 = clamp((texture(uDet, vec3(vW.xz * 0.071, 3.0)).g - 0.35) * 2.5, 0.0, 1.0);
  float n2 = clamp((texture(uDet, vec3(vW.zx * 0.0173 + 0.31, 3.0)).g - 0.35) * 2.5, 0.0, 1.0);
  float n3 = clamp((texture(uDet, vec3(vW.xz * 0.23 + 0.17, 3.0)).g - 0.35) * 2.5, 0.0, 1.0);
  gTile = n1 * 8.0;

  float L = dot(m, vec3(0.2126, 0.7152, 0.0722)), hi = max(m.r, max(m.g, m.b)), sat = (hi - min(m.r, min(m.g, m.b))) / max(hi, 1e-3);
  float white = smoothstep(0.17, 0.36, L) * (1.0 - smoothstep(0.24, 0.42, sat));
  float wear = texture2D(uWear, (vW.xz - uZoneMap.xy) * uZoneMap.zw).r;
  float wet = 1.0 - smoothstep(-0.72, -0.44, vW.y + (n3 - 0.5) * 0.16);
  // Katman ağırlıkları: x çim, y toprak, z kaya, w kar; p yaprak, çakıl
  vec4 w; vec2 p;
  float grey = (1.0 - smoothstep(0.16, 0.34, sat)) * (1.0 - smoothstep(0.2, 0.3, L));
  w.z = max(smoothstep(0.52, 0.88, slope + (n3 - 0.5) * 0.35), grey * 0.85 * smoothstep(0.06, 0.3, slope));
  w.w = white * (1.0 - smoothstep(0.9, 1.5, slope + (n3 - 0.5) * 0.5));
  w.z *= 1.0 - w.w;
  p.y = (1.0 - smoothstep(-0.36, -0.14, vW.y + (n3 - 0.5) * 0.2)) * (1.0 - w.z * 0.75);
  w.w *= 1.0 - p.y * 0.6;
  float rest = max(0.0, 1.0 - w.z - w.w - p.y);
  w.y = rest * clamp(max(wear * 1.25 - (1.0 - n3) * 0.45, smoothstep(0.66, 0.9, n1 * 0.62 + n3 * 0.45) * 0.62 + smoothstep(0.12, 0.5, slope) * 0.25), 0.0, 1.0);
  w.w = max(0.0, w.w - w.w * wear * 0.6);
  w.y = max(w.y, white * wear * 0.55 * rest);
  rest = max(0.0, rest - w.y);
  p.x = rest * smoothstep(1.02, 1.5, m.r / max(m.g, 1e-3));
  w.x = rest - p.x;

  vec4 h = vec4(0.0); vec2 q = vec2(0.0);  // katman yükseklikleri (karışımda üstte kalan)
  vec4 cg, cs, cr, cw, cl, cp; vec3 rN = vec3(0.0);
  vec2 dX = dFdx(vW.xz), dY = dFdy(vW.xz);
  if (w.x > 0.01) { cg = det(0.0, vW.xz * 0.78, dX * 0.78, dY * 0.78); h.x = cg.r; }
  if (w.y > 0.01) { cs = det(1.0, vW.xz * 0.40, dX * 0.40, dY * 0.40); h.y = cs.r; }
  if (w.w > 0.01) { cw = det(3.0, vW.xz * 0.36, dX * 0.36, dY * 0.36); h.w = cw.r; }
  if (p.x > 0.01) { cl = det(4.0, vW.xz * 0.80, dX * 0.80, dY * 0.80); q.x = cl.r; }
  if (p.y > 0.01) { cp = det(5.0, vW.xz * 0.62, dX * 0.62, dY * 0.62); q.y = cp.r; }
  if (w.z > 0.01) {                        // kaya: üç yönden izdüşüm, dik yüzeyde uzamaz
    vec3 a = pow(abs(base), vec3(5.0)); a /= a.x + a.y + a.z;
    vec3 W = vW * 0.30, Wx = dFdx(vW) * 0.30, Wy = dFdy(vW) * 0.30;
    cr = vec4(0.0);
    if (a.x > 0.05) { vec4 t = textureGrad(uDet, vec3(W.zy, 2.0), Wx.zy, Wy.zy); cr += t * a.x; rN += vec3(0.0, t.a - 0.5, t.b - 0.5) * a.x; }
    if (a.y > 0.05) { vec4 t = textureGrad(uDet, vec3(W.xz, 2.0), Wx.xz, Wy.xz); cr += t * a.y; rN += vec3(t.b - 0.5, 0.0, t.a - 0.5) * a.y; }
    if (a.z > 0.05) { vec4 t = textureGrad(uDet, vec3(W.xy, 2.0), Wx.xy, Wy.xy); cr += t * a.z; rN += vec3(t.b - 0.5, t.a - 0.5, 0.0) * a.z; }
    cr /= max(a.x * step(0.05, a.x) + a.y * step(0.05, a.y) + a.z * step(0.05, a.z), 1e-3);
    // Yakında ince ikinci ölçek (baskın yönden): burnunun dibindeki kaya bulanık kalmaz
    float nk = 1.0 - smoothstep(9.0, 22.0, dist);
    if (nk > 0.0) {
      bool ax = a.x > a.y && a.x > a.z, ay = !ax && a.y > a.z;
      vec2 fu = (ax ? W.zy : ay ? W.xz : W.xy) * 3.7, fx = (ax ? Wx.zy : ay ? Wx.xz : Wx.xy) * 3.7, fy = (ax ? Wy.zy : ay ? Wy.xz : Wy.xy) * 3.7;
      vec4 t = textureGrad(uDet, vec3(fu + 0.37, 2.0), fx, fy);
      vec2 b = (t.ba - 0.5) * 0.7 * nk;
      cr.r *= mix(1.0, 0.45 + 1.1 * t.r, nk);
      rN += ax ? vec3(0.0, b.y, b.x) : ay ? vec3(b.x, 0.0, b.y) : vec3(b, 0.0);
    }
    h.z = cr.r;
  }
  // Yükseklikle keskin karışım: çim toprağın üstünden, çakıl kumun arasından çıkar
  vec4 s = w + h * 0.55 * step(0.01, w); vec2 t = p + q * 0.55 * step(0.01, p);
  float top = max(max(max(s.x, s.y), max(s.z, s.w)), max(t.x, t.y)) - 0.22;
  s = max(s - top, 0.0) * step(0.01, w); t = max(t - top, 0.0) * step(0.01, p);
  float sum = 1.0 / (s.x + s.y + s.z + s.w + t.x + t.y);
  s *= sum; t *= sum;

  vec3 c = vec3(0.0), n = vec3(0.0); float ro = 0.0, lum = 0.0;
  float meso = 0.80 + 0.40 * mix(n1, n3, 0.45), big = 0.9 + 0.2 * n2;
  if (s.x > 0.0) {
    float v = ratio(cg.r); vec3 tint = mix(vec3(0.74, 0.96, 0.84), vec3(1.42, 1.08, 0.66), clamp(cg.g + (n1 - 0.5) * 0.35, 0.0, 1.0));
    c += s.x * m * v * tint * meso * big; n += s.x * 1.5 * vec3(cg.b - 0.5, 0.0, cg.a - 0.5); ro += s.x * 0.88; lum += s.x * v;
  }
  if (s.y > 0.0) {
    float v = ratio(cs.r); vec3 b = mix(vec3(0.155, 0.112, 0.070), L * vec3(1.35, 1.0, 0.68), 0.35);
    c += s.y * b * v * mix(vec3(0.88, 0.92, 1.0), vec3(1.16, 1.03, 0.84), cs.g) * (0.86 + 0.28 * n3); n += s.y * 1.7 * vec3(cs.b - 0.5, 0.0, cs.a - 0.5); ro += s.y * 0.93; lum += s.y * v;
  }
  if (s.z > 0.0) {
    float v = ratio(cr.r); vec3 b = mix(vec3(0.138, 0.127, 0.112), mix(vec3(L) * vec3(1.06, 1.0, 0.92), m, 0.40), 0.5);
    c += s.z * b * v * mix(vec3(0.90, 0.95, 1.06), vec3(1.14, 1.06, 0.84), cr.g) * (0.78 + 0.44 * n3) * big; n += s.z * 2.6 * rN; ro += s.z * 0.80; lum += s.z * v;
  }
  if (s.w > 0.0) {
    float v = ratio(cw.r);
    c += s.w * mix(m, vec3(L) * vec3(0.97, 1.0, 1.05), 0.4) * v * mix(vec3(0.90, 0.96, 1.06), vec3(1.03, 1.02, 1.0), cw.g) * (0.93 + 0.14 * n3); n += s.w * 1.5 * vec3(cw.b - 0.5, 0.0, cw.a - 0.5); ro += s.w * 0.62; lum += s.w;
  }
  if (t.x > 0.0) {
    float v = ratio(cl.r);
    c += t.x * m * v * mix(vec3(0.72, 0.74, 0.8), vec3(1.42, 0.98, 0.62), cl.g) * meso; n += t.x * 1.6 * vec3(cl.b - 0.5, 0.0, cl.a - 0.5); ro += t.x * 0.78; lum += t.x * v;
  }
  if (t.y > 0.0) {
    float v = ratio(cp.r); vec3 b = mix(vec3(0.165, 0.150, 0.125), vec3(L), 0.30);
    c += t.y * b * v * mix(vec3(0.86, 0.94, 1.06), vec3(1.18, 1.03, 0.82), cp.g); n += t.y * 1.8 * vec3(cp.b - 0.5, 0.0, cp.a - 0.5); ro += t.y * 0.74; lum += t.y * v;
  }

  // Bölge sınırı: ince hendek, iki yanında sahibinin renginde toz boya. Aynı sahibin iç sınırı yalnız soluk iz.
  gGlow = vec3(0.0);
  vec2 zu = (vW.xz - uZoneMap.xy) * uZoneMap.zw;
  if (texture2D(uEdge, zu).r * ${EDGE_MAX.toFixed(2)} < 1.3) {
    // Dört komşu hücrenin işaretli uzaklığı: çizgi hücre basamaklarına uymaz, düz akar
    vec2 zg = zu / (uZoneMap.zw * ${ZT.toFixed(2)}) - 0.5, zf = fract(zg);
    ivec2 zi = ivec2(floor(zg));
    vec2 id = texelFetch(uZone, ivec2(zg + 0.5), 0).rg;
    vec4 e4;
    for (int k = 0; k < 4; k++) {
      ivec2 q4 = zi + ivec2(k & 1, k >> 1);
      e4[k] = texelFetch(uEdge, q4, 0).r * (abs(texelFetch(uZone, q4, 0).r - id.g) < 0.002 ? -${EDGE_MAX.toFixed(2)} : ${EDGE_MAX.toFixed(2)});
    }
    float d = mix(mix(e4.x, e4.y, zf.x), mix(e4.z, e4.w, zf.x), zf.y);
    vec2 dn = vec2(mix(e4.y - e4.x, e4.w - e4.z, zf.y), mix(e4.z - e4.x, e4.w - e4.y, zf.x)) / ${ZT.toFixed(2)};
    float px = clamp(abs(dot(dn, dX)) + abs(dot(dn, dY)), 0.012, 0.8);        // pikselin çizgiye dik boyu
    if (d < 0.0) { id = id.gr; d = -d; }
    vec4 own = texture2D(uOwner, vec2(id.r * 0.99609375 + 0.001953125, 0.5)), oth = texture2D(uOwner, vec2(id.g * 0.99609375 + 0.001953125, 0.5));
    float keep = (1.0 - smoothstep(0.5, 0.95, slope)) * step(-0.5, vW.y) * (1.0 - smoothstep(0.7, 1.3, vW.y));   // dağın sırtına boya sürülmez
    float differ = step(0.02, dot(abs(own - oth), vec4(1.0)));
    float grit = smoothstep(0.50, 0.84, lum * 0.30 + textureGrad(uDet, vec3(vW.xz * 1.3, 5.0), dX * 1.3, dY * 1.3).r * 0.75);   // toz boya: otun, taşın tepesinde tutunur, arada dökülür
    float line = cover(d, -0.05, 0.05, px), band = cover(d, 0.07, 0.27 + px * 0.35, px);
    float wash = (1.0 - smoothstep(0.2, 1.2, d)) * 0.08;
    vec3 col = mix(vec3(0.42, 0.37, 0.27), own.rgb, own.a * mix(0.35, 1.0, differ));
    float a = mix(line * 0.16, max(band * mix(0.16, 0.78, grit), wash), differ) * keep * mix(0.45, 1.0, max(own.a, 1.0 - differ));
    c = mix(c, col * (0.34 + 0.46 * min(lum, 1.6)), a);
    c *= 1.0 - 0.62 * line * differ * keep;
    gGlow = col * a * differ * uGlow;
  }

  float damp_ = max(wet, uRain * (0.55 + 0.45 * n3) * (1.0 - s.w));
  c *= mix(1.0, 0.50, damp_); ro = mix(ro, mix(0.30, 0.55, clamp(lum - 0.4, 0.0, 1.0)), damp_ * (1.0 - s.w * 0.7));
  gAo = geo.b * mix(1.0, clamp(0.52 + 0.48 * lum, 0.45, 1.1), 1.0 - smoothstep(12.0, 40.0, dist));
  gBase = base; gN = normalize(base + n - base * dot(n, base));
  gRough = ro;
  gCol = c;
}`;

/** Malzemeye araziyi ekler; gölge geçişi de aynı köşe kodunu kullanır */
function patchShader(mat, uniforms, color) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = terrain(); vW = transformed;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    if (!color) return;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <map_fragment>', 'ground(); diffuseColor.rgb = gCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;')
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= gAo; reflectedLight.directDiffuse *= mix(1.0, gAo, 0.4);
        #if NUM_DIR_LIGHTS > 0
          float facing = smoothstep(-0.06, 0.10, dot((viewMatrix * vec4(gBase, 0.0)).xyz, directionalLights[0].direction));   // güneşe sırtı dönük yamaçta pürüz parlamasın
          reflectedLight.directDiffuse *= facing; reflectedLight.directSpecular *= facing;
        #endif`);
  };
  mat.customProgramCacheKey = () => `fpGround${color ? 1 : 0}`;
  return mat;
}

// ------------------------------------------------------------------ sınır kazıkları

const STAKE_GAP = 3.8;                     // iki kazık arası (m)
const STAKE_VERT = /* glsl */`
uniform sampler2D uOwner; uniform float uTime, uWind;
attribute vec4 aAt, aSide; attribute float aPart; attribute vec3 aCol;    // aAt: konum + yön; aSide: iki yanın bölgesi, boy, eğiklik
varying vec4 vPaint;
vec3 stake(vec3 v) {
  vec4 a = texture2D(uOwner, vec2(aSide.x * 0.99609375 + 0.001953125, 0.5)), b = texture2D(uOwner, vec2(aSide.y * 0.99609375 + 0.001953125, 0.5));
  vec4 own = aPart > 0.0 ? a : b;
  float show = step(0.02, dot(abs(a - b), vec4(1.0))) * (1.0 - smoothstep(58.0, 72.0, distance(aAt.xyz, cameraPosition)));
  vPaint = vec4(aPart == 0.0 ? aCol : own.rgb * aCol, aPart == 0.0 ? 0.0 : 1.0);
  if (aPart != 0.0) {
    float k = abs(v.x) * 3.0, w = uTime * (2.0 + uWind * 5.0) + aAt.x * 3.1 + aAt.z * 1.7;
    v.z += (sin(w - k * 2.6) * 0.045 + 0.05 * uWind) * k; v.y -= k * k * 0.03;
    v *= own.a;                              // sahipsiz yanda flama yok
  }
  v.xz += v.y * vec2(aSide.w, -aSide.w * 0.6);
  v *= show * aSide.z;
  return aAt.xyz + vec3(aAt.w * v.x + sqrt(1.0 - aAt.w * aAt.w) * v.z, v.y, -sqrt(1.0 - aAt.w * aAt.w) * v.x + aAt.w * v.z);
}`;

/** Kuşbakışındaki sınır çizgisinin göz hizasındaki eşi: iki yanında komşuların renginde küçük flama taşıyan kazıklar */
function buildStakes() {
  const at = [], side = [], up = {};
  for (const e of store.continent.edges) {
    if (e.zoneB < 0) continue;
    let next = STAKE_GAP * 0.5;
    for (let k = 0; k + 1 < e.path.length; k++) {
      const ax = e.path[k][0] / LX, az = e.path[k][1] / LY, dx = e.path[k + 1][0] / LX - ax, dz = e.path[k + 1][1] / LY - az, l = Math.hypot(dx, dz);
      for (; next < l; next += STAKE_GAP) {
        const x = ax + (dx * next) / l, z = az + (dz * next) / l, y = terrainY(x, z);
        if (y < -0.2 || y > 0.9 || ground.distance(x, z) < 0.25 || ground.normal(x, z, up).y < 0.85 || onDeck(x, z, 1.4)) continue;
        // Flamalar sınıra dik durur; +x yanı hangi bölgedeyse onun rengi
        let nx = -dz / l, nz = dx / l;
        if (nz > 0) { nx = -nx; nz = -nz; }  // yön (cos) tek başına yetsin: sin >= 0
        const a = zoneIndex(x + nx * 0.5, z + nz * 0.5), b = zoneIndex(x - nx * 0.5, z - nz * 0.5), r = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453, q = r - Math.floor(r);
        if (a === b) continue;
        at.push(x, y - 0.03, z, nx);
        side.push(a / 255, b / 255, 0.88 + q * 0.26, (q - 0.5) * 0.16);
      }
      next -= l;
    }
  }
  const pos = [], part = [], col = [], idx = [], nor = [];
  const quad = (p, c, w, n) => { const k = pos.length / 3; for (const v of p) { pos.push(...v); part.push(w); col.push(...c); nor.push(...n); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const R = 0.032, T = 0.7, wood = [0.13, 0.085, 0.05], cut = [0.34, 0.25, 0.16];
  for (let i = 0; i < 4; i++) {               // dört köşe kazık, ucu yontulmuş
    const c0 = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i], c1 = [[1, -1], [1, 1], [-1, 1], [-1, -1]][i], n = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i];
    quad([[c0[0] * R, 0, c0[1] * R], [c0[0] * R * 0.85, T, c0[1] * R * 0.85], [c1[0] * R * 0.85, T, c1[1] * R * 0.85], [c1[0] * R, 0, c1[1] * R]], wood, 0, n);
    quad([[c0[0] * R * 0.85, T, c0[1] * R * 0.85], [0, T + 0.09, 0], [0, T + 0.09, 0], [c1[0] * R * 0.85, T, c1[1] * R * 0.85]], cut, 0, [n[0] * 0.8, 0.6, n[2] * 0.8]);
  }
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) {   // üç dilimli, uca doğru daralan flama
    const x0 = s * (R + i * 0.105), x1 = s * (R + (i + 1) * 0.105), h0 = 0.098 - i * 0.026, h1 = 0.098 - (i + 1) * 0.026, y = T - 0.12, c = [1, 0.9, 0.8][i];
    quad([[x0, y - h0, 0], [x0, y + h0, 0], [x1, y + h1, 0], [x1, y - h1, 0]], [c, c, c], s, [0, 0.35, 0.94]);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array(side), 4));
  g.setIndex(idx);
  g.instanceCount = at.length / 4;
  const patch = (mat, color) => {
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uOwner: U.uOwner, uTime: U.uTime, uWind: U.uWind });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${STAKE_VERT}`).replace('#include <begin_vertex>', 'vec3 transformed = stake(position);')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(aAt.w * normal.x + sqrt(1.0 - aAt.w * aAt.w) * normal.z, normal.y, -sqrt(1.0 - aAt.w * aAt.w) * normal.x + aAt.w * normal.z);');
      if (color) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPaint;').replace('#include <map_fragment>', 'diffuseColor.rgb = vPaint.rgb;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vPaint.rgb * vPaint.a * 0.10;');
    };
    mat.customProgramCacheKey = () => `fpStake${color ? 1 : 0}`;
    return mat;
  };
  const m = new THREE.Mesh(g, patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), true));
  m.name = 'fpStakes';
  m.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), false);
  m.frustumCulled = false;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ modül durumu

let G = null;              // { meta, H, cols, rows, sx, sz, ... } bu haritanın verisi
let mesh = null, stakes = null, U = null, nodes = null, aNode = null, nCount = 0;
let texA = null, season = '', want = '', fading = 0, incoming = null;
let ownerTex = null, ownerNow = null, ownerWant = null, ownerKey = [], ownerMoving = false;
let wearTex = null, wearSig = -1;
let qVersion = -1;
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), box = new THREE.Box3(), tint = new THREE.Color();

const texture = (data, w, h, format, type, filter = THREE.LinearFilter) => {
  const t = new THREE.DataTexture(data, w, h, format, type);
  t.magFilter = t.minFilter = filter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

// ---- yükleme

async function buildField(ctx) {
  const pack = await loadPack(`${DIR}map_${store.mapId}.kfp`), M = pack.meta, raw = pack.get('height');
  const cols = M.cols, rows = M.rows, n = cols * rows, H = new Float32Array(n);
  for (let i = 0; i < n; i++) H[i] = raw[i] / M.hScale;
  const sx = (M.x1 - M.x0) / (cols - 1), sz = (M.z1 - M.z0) / (rows - 1);
  await breathe();
  const cont = store.continent, nav = await buildNavFlags(cont, store.terrainGrid);
  await breathe();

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
    if (!(zi & 7)) await breathe();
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
    await breathe();
  }

  const bridges = nav.bridges.map((b) => {
    // Tabla iki bölge merkezini birleştiren yönde (ızgara uzayında birim) uzanır
    const dx = (b.b.cx - b.a.cx) / LX, dz = (b.b.cy - b.a.cy) / LY, d = Math.hypot(dx, dz) || 1;
    return { x: b.lx / LX, z: b.ly / LY, ax: dx / d, az: dz / d };
  });
  G = { M, H, cols, rows, sx, sz, nav, zone, edge, zw, zh, bridges, open: null, ice: null, sea: null };

  // Yürünür / engelli örnekler: sunucu ızgarası + gerçek su kenarı (sunucunun göl maskesi 0,85 m kaymıştır)
  const blockA = new Uint8Array(n), blockB = new Uint8Array(n), sea = new Uint8Array(n), q = [];
  for (let y = 0, i = 0; y < rows; y++) {
    const z = M.z0 + y * sz;
    for (let x = 0; x < cols; x++, i++) {
      const X = M.x0 + x * sx, lx = X * LX, ly = z * LY, out = zoneIndex(X, z) === NONE;
      if (H[i] < WATER && out) { sea[i] = 1; q.push(i); }
      const c = nav.flags[clamp(Math.floor(ly / CELL), 0, nav.rows - 1) * nav.cols + clamp(Math.floor(lx / CELL), 0, nav.cols - 1)];
      const hard = out || lx < 44 || ly < 44 || lx > cont.worldW - 44 || ly > cont.worldH - 44 || (c & (OCEAN | MOUNTAIN)) !== 0;
      const deck = onDeck(X, z, DECK.open);
      blockB[i] = hard ? 1 : 0;
      blockA[i] = hard || (!deck && (H[i] < WATER || !isWalk(c))) ? 1 : 0;
    }
    if (!(y & 31)) await breathe();
  }
  for (let ring = 0, h = 0; ring < 5; ring++) for (const end = q.length; h < end; h++) {   // deniz, bölge kenarının ~1,5 m içine de girer
    const i = q[h];
    for (const j of [i - 1, i + 1, i - cols, i + cols]) if (H[j] < WATER && !sea[j]) { sea[j] = 1; q.push(j); }
  }
  for (let i = 0; i < n; i++) if (sea[i]) blockB[i] = 1;    // deniz donmaz
  G.sea = sea;
  G.open = await signedField(blockA, cols, rows, sx, sz);
  G.ice = await signedField(blockB, cols, rows, sx, sz);

  // Yükseklik (yarım hassasiyet) ve biçim dokusu: eğim (karekök kodlu), çukur gölgesi
  const half = new Uint16Array(n), geo = new Uint8Array(n * 4), toHalf = THREE.DataUtils.toHalfFloat;
  const at = (x, y) => H[clamp(y, 0, rows - 1) * cols + clamp(x, 0, cols - 1)];
  const enc = (s) => clamp(Math.sign(s) * Math.sqrt(Math.abs(s) / 4), -1, 1) * 127.5 + 127.5;
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      half[i] = toHalf(H[i]);
      const h = H[i];
      geo[i * 4] = enc((at(x + 1, y) - at(x - 1, y)) / (2 * sx));
      geo[i * 4 + 1] = enc((at(x, y + 1) - at(x, y - 1)) / (2 * sz));
      let occ = 0;
      for (let k = 2; k <= 8; k *= 2) occ += Math.max(0, (at(x + k, y) + at(x - k, y) + at(x, y + k) + at(x, y - k)) / 4 - h) / k;
      geo[i * 4 + 2] = 255 * clamp(1 - occ * 1.1, 0.35, 1);
      geo[i * 4 + 3] = 255;
    }
    if (!(y & 31)) await breathe();
  }
  G.heightTex = texture(half, cols, rows, THREE.RedFormat, THREE.HalfFloatType, THREE.NearestFilter);
  G.geoTex = texture(geo, cols, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  G.zoneTex = texture(zone, zw, zh, THREE.RGFormat, THREE.UnsignedByteType, THREE.NearestFilter);
  G.edgeTex = texture(edge, zw, zh, THREE.RedFormat, THREE.UnsignedByteType);

  // Dört ağacın düğüm yükseklik sınırları: kademe başına { w, h, lo, hi }
  G.tree = [];
  for (let l = 0; l < LEVELS; l++) {
    const span = PATCH << l, w = Math.ceil((cols - 1) / span), hh = Math.ceil((rows - 1) / span), lo = new Float32Array(w * hh).fill(1e9), hiY = new Float32Array(w * hh).fill(-1e9);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (l === 0) {
        for (let b = y * span; b <= Math.min(rows - 1, (y + 1) * span); b++) for (let a = x * span; a <= Math.min(cols - 1, (x + 1) * span); a++) { const v = H[b * cols + a]; if (v < lo[k]) lo[k] = v; if (v > hiY[k]) hiY[k] = v; }
      } else {
        const c = G.tree[l - 1];
        for (let b = y * 2; b < Math.min(c.h, y * 2 + 2); b++) for (let a = x * 2; a < Math.min(c.w, x * 2 + 2); a++) { lo[k] = Math.min(lo[k], c.lo[b * c.w + a]); hiY[k] = Math.max(hiY[k], c.hi[b * c.w + a]); }
      }
    }
    G.tree.push({ span, w, h: hh, lo, hi: hiY });
    await breathe();
  }
}

async function bitmap(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

/** Büyük renk dokusunu şerit şerit yükler: tek parça yükleme 20+ ms takılma yapar */
async function loadMap(ctx, name) {
  const bmp = await bitmap(`${DIR}map_${store.mapId}_${name}.webp`), W = bmp.width, HH = bmp.height;
  const src = new THREE.Texture(bmp), dst = new THREE.DataTexture(null, W, HH);
  src.flipY = false;
  src.colorSpace = dst.colorSpace = THREE.SRGBColorSpace;
  dst.magFilter = THREE.LinearFilter;
  dst.minFilter = THREE.LinearMipmapLinearFilter;
  dst.anisotropy = ctx.quality.tier === 'high' ? 8 : 4;
  dst.generateMipmaps = true;
  dst.source.dataReady = false;                       // yalnız yer ayır
  dst.needsUpdate = true;
  ctx.renderer.initTexture(dst);
  dst.generateMipmaps = false;
  const rect = new THREE.Box2(), pos = new THREE.Vector2(), S = 256;
  for (let y = 0; y < HH; y += S) {
    await new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(r)));
    if (!G) return dst;
    rect.min.set(0, y); rect.max.set(W, Math.min(HH, y + S)); pos.set(0, y);
    if (y + S >= HH) dst.generateMipmaps = true;      // son şeritten sonra küçük kademeler
    ctx.renderer.copyTextureToTexture(src, dst, rect, pos);
  }
  sliceAt = performance.now();
  src.dispose(); bmp.close();
  return dst;
}

/** ground_detail.webp → dizi doku: R parlaklık oranı, G ton, BA normal (yükseklikten) */
async function loadDetail(ctx) {
  const bmp = await bitmap(`${DIR}ground_detail.webp`), S = bmp.width / 3, L = bmp.height / S, N = ctx.quality.tier === 'eco' ? S / 2 : S;
  const out = new Uint8Array(N * N * 4 * L), cv = new OffscreenCanvas(N * 3, N), g = cv.getContext('2d', { willReadFrequently: true });
  const K = 380 * (S / 1024);
  for (let l = 0; l < L; l++) {
    g.drawImage(bmp, 0, l * S, S * 3, S, 0, 0, N * 3, N);
    await breathe();
    const px = g.getImageData(0, 0, N * 3, N).data, row = N * 12, o = l * N * N * 4;
    await breathe();
    for (let y = 0; y < N; y++) {
      const up = ((y + N - 1) % N) * row + 8 * N, dn = ((y + 1) % N) * row + 8 * N, me = y * row;
      for (let x = 0; x < N; x++) {
        const k = o + (y * N + x) * 4, a = me + x * 4, h = me + 8 * N;
        out[k] = px[a]; out[k + 1] = px[a + N * 4];
        out[k + 2] = clamp(127.5 + ((px[h + ((x + N - 1) % N) * 4] - px[h + ((x + 1) % N) * 4]) / 255) * K, 0, 255);
        out[k + 3] = clamp(127.5 + ((px[up + x * 4] - px[dn + x * 4]) / 255) * K, 0, 255);
      }
      if (!(y & 127)) await breathe();
    }
  }
  bmp.close();
  const t = new THREE.DataArrayTexture(out, N, N, L);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = Math.min(ctx.renderer.capabilities.getMaxAnisotropy(), ctx.quality.tier === 'high' ? 12 : ctx.quality.tier === 'balanced' ? 6 : 2);
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };   // 24 MB'lik kopya bellekte kalmasın
  return t;
}

// ------------------------------------------------------------------ sorgular (ctx.ground)

function zoneIndex(x, z) {
  const a = Math.floor(x / ZT), b = Math.floor(z / ZT);
  return a < 0 || b < 0 || a >= G.zw || b >= G.zh ? NONE : G.zone[(b * G.zw + a) * 2];
}

/** Köprü tablasının üstündeyse kemerin yüksekliği, değilse 0 */
function onDeck(x, z, wide) {
  for (let i = 0; i < G.bridges.length; i++) {
    const b = G.bridges[i], dx = x - b.x, dz = z - b.z, t = dx * b.ax + dz * b.az;
    if (Math.abs(t) < DECK.len && Math.abs(dx * b.az - dz * b.ax) < wide) return 0.114 + 0.26 * Math.cos((Math.PI * t) / 3.4);
  }
  return 0;
}

/** Çizilen en ince ağla aynı üçgenlerden yükseklik */
function terrainY(x, z) {
  const { M, H, cols, rows } = G;
  const u = clamp((x - M.x0) / G.sx, 0, cols - 1.001), v = clamp((z - M.z0) / G.sz, 0, rows - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * cols + i;
  return a + b < 1 ? H[k] + (H[k + 1] - H[k]) * a + (H[k + cols] - H[k]) * b
    : H[k + cols + 1] + (H[k + cols] - H[k + cols + 1]) * (1 - a) + (H[k + 1] - H[k + cols + 1]) * (1 - b);
}

const inland = (x, z) => {
  const i = clamp(Math.round((x - G.M.x0) / G.sx), 0, G.cols - 1), j = clamp(Math.round((z - G.M.z0) / G.sz), 0, G.rows - 1);
  return !G.sea[j * G.cols + i];
};

const ground = {
  /** Yürünebilir zemin yüksekliği (m): arazi, köprü tablası, donmuş göl */
  height(x, z) {
    const h = terrainY(x, z);
    if (h > -0.05) { const d = G.bridges.length ? onDeck(x, z, DECK.wide) : 0; return d > h ? d : h; }
    const d = onDeck(x, z, DECK.open);
    if (d) return d;
    for (let i = 0; i < G.bridges.length; i++) {      // sunucu, köprünün çevresindeki dairede birlikleri yürütür
      const b = G.bridges[i];
      if (((x - b.x) * LX) ** 2 + ((z - b.z) * LY) ** 2 < 784) return -0.05;
    }
    return store.lakesFrozen && h < ICE_Y && inland(x, z) ? ICE_Y : h;
  },
  /** Arazi engeline işaretli uzaklık (m): > 0 yürünür, < 0 engelin içi. Yumuşatılmıştır. */
  distance(x, z) {
    const { M, cols, rows } = G, f = store.lakesFrozen ? G.ice : G.open;
    const u = clamp((x - M.x0) / G.sx, 0, cols - 1.001), v = clamp((z - M.z0) / G.sz, 0, rows - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * cols + i;
    return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + cols] * (1 - a) + f[k + cols + 1] * a) * b;
  },
  blocked(x, z) { return ground.distance(x, z) < 0; },
  /** Yüzey normali; out: { x, y, z } */
  normal(x, z, out) {
    const e = 0.3, dx = (ground.height(x + e, z) - ground.height(x - e, z)) / (2 * e), dz = (ground.height(x, z + e) - ground.height(x, z - e)) / (2 * e);
    const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
    out.x = -dx * l; out.y = l; out.z = -dz * l;
    return out;
  },
};

// ------------------------------------------------------------------ sahiplik ve aşınma

/** Bölge sahibi değişince renk ~1 sn'de geçer */
function syncOwners() {
  const zones = store.continent.zones.length, own = store.zoneOwners || [];
  for (let i = 0; i < zones; i++) {
    const c = store.players?.[own[i]]?.color || '';
    if (ownerKey[i] === c) continue;
    ownerKey[i] = c;
    if (c) { tint.set(c); ownerWant[i * 4] = tint.r; ownerWant[i * 4 + 1] = tint.g; ownerWant[i * 4 + 2] = tint.b; }
    ownerWant[i * 4 + 3] = c ? 1 : 0;
    ownerMoving = true;
  }
}

function moveOwners(dt) {
  if (!ownerMoving) return;
  const px = ownerTex.image.data;
  ownerMoving = false;
  for (let i = 0; i < ownerNow.length; i++) {
    const w = ownerWant[i];
    let v = damp(ownerNow[i], w, 4, dt);
    if (Math.abs(v - w) < 0.003) v = w; else ownerMoving = true;
    ownerNow[i] = v; px[i] = v * 255 + 0.5;
  }
  ownerTex.needsUpdate = true;
}

/** Yapıların çevresi çiğnenmiş topraktır. Yalnız yapı listesi değişince yeniden basılır. */
function syncWear() {
  const list = store.structures || [];
  let sig = list.length;
  for (let i = 0; i < list.length; i++) sig = (Math.imul(sig, 31) + list[i].id * 7 + list[i].code) | 0;
  if (sig === wearSig) return;
  wearSig = sig;
  const { width: W, height: HH, data } = wearTex.image, k = G.zw * ZT / W;
  data.fill(0);
  for (let i = 0; i < list.length; i++) {
    const s = list[i], c = s.code, camp = c >= 11 && c <= 14;
    const o = camp ? 0.5 : 0, cx = grid2x(s.gx + o, s.gy + o) / k, cz = grid2z(s.gx + o, s.gy + o) / k;
    const r = (c === 99 ? 5 : camp ? 2.9 : c <= 2 ? 1.1 : 2) / k;
    for (let y = Math.max(0, Math.floor(cz - r)); y < Math.min(HH, cz + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cz) / r, v = 255 * clamp((1 - d) * 2.1, 0, c <= 2 ? 0.6 : 0.95), j = y * W + x;
      if (v > data[j]) data[j] = v;
    }
  }
  wearTex.needsUpdate = true;
}

// ------------------------------------------------------------------ kademe seçimi

let ex = 0, ey = 0, ez = 0, lod0 = 36;

function push(x, y, step, force) {
  if (nCount >= MAX_NODES) return;
  const i = nCount++ * 4;
  nodes[i] = x; nodes[i + 1] = y; nodes[i + 2] = step; nodes[i + 3] = force;
}

const nodeDist = (t, l, x, y) => {
  const span = t.span, k = y * t.w + x, { M, sx, sz } = G;
  const x0 = M.x0 + x * span * sx, z0 = M.z0 + y * span * sz;
  const dx = Math.max(x0 - ex, 0, ex - x0 - span * sx), dz = Math.max(z0 - ez, 0, ez - z0 - span * sz), dy = Math.max(t.lo[k] - ey, 0, ey - t.hi[k]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

function seen(t, x, y, d) {
  if (d < 12) return true;                    // arkadaki yakın tepe de gölge düşürür
  const k = y * t.w + x, { M, sx, sz } = G, s = t.span;
  box.min.set(M.x0 + x * s * sx, t.lo[k], M.z0 + y * s * sz);
  box.max.set(M.x0 + (x + 1) * s * sx, t.hi[k], M.z0 + (y + 1) * s * sz);
  return frustum.intersectsBox(box);
}

/** Düğüm bu kademenin menzilindeyse çizilir ve true döner; değilse alanı üst kademe kendi çözünürlüğünde kapatır */
function select(l, x, y) {
  const t = G.tree[l];
  if (x >= t.w || y >= t.h) return true;
  const d = nodeDist(t, l, x, y);
  if (l < LEVELS - 1 && d > lod0 * (1 << l)) return false;
  if (!seen(t, x, y, d)) return true;
  if (l === 0) { push(x * PATCH, y * PATCH, 1, 0); return true; }
  if (d > lod0 * (1 << (l - 1))) { push(x * t.span, y * t.span, 1 << l, 0); return true; }
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const cx = x * 2 + a, cy = y * 2 + b;
    if (!select(l - 1, cx, cy) && seen(G.tree[l - 1], cx, cy, 99)) push(cx * (t.span >> 1), cy * (t.span >> 1), 1 << (l - 1), 1);
  }
  return true;
}

function updateLod(ctx) {
  const cam = ctx.camera;
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements;
  ex = e[12]; ey = e[13]; ez = e[14];
  U.uEye.value.set(ex, ey, ez);
  frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  nCount = 0;
  const top = G.tree[LEVELS - 1];
  for (let y = 0; y < top.h; y++) for (let x = 0; x < top.w; x++) select(LEVELS - 1, x, y);
  mesh.geometry.instanceCount = nCount;
  aNode.needsUpdate = true;
}

// ------------------------------------------------------------------ mevsim

async function changeSeason(ctx) {
  want = ctx.season;
  if (incoming) return;                       // süren yükleme bitince son isteğe bakar
  while (G && want !== season) {
    incoming = want;
    let t = null;
    try { t = await loadMap(ctx, incoming); } catch (e) { console.warn('[fp] zemin mevsimi yüklenemedi', e); want = season; break; }
    if (!G) { t.dispose(); break; }
    U.uMapB.value = t;
    season = incoming;
    if (fp.mode === MODE.RTS) endFade();
    else { fading = 1e-4; while (G && fading > 0 && fp.mode !== MODE.RTS) await new Promise((r) => setTimeout(r, 200)); if (G && fading > 0) endFade(); }
  }
  incoming = null;
}

function endFade() {
  fading = 0;
  U.uFade.value = 0;
  if (U.uMapB.value === texA) return;
  texA.dispose();
  texA = U.uMapA.value = U.uMapB.value;
}

// ------------------------------------------------------------------ modül

export default {
  name: 'ground',

  async init(ctx) {
    sliceAt = performance.now();
    await buildField(ctx);
    const M = G.M;

    ownerNow = new Float32Array(256 * 4); ownerWant = new Float32Array(256 * 4); ownerKey = [];
    ownerTex = texture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.NearestFilter);
    const ww = Math.ceil(G.zw / 2), wh = Math.ceil(G.zh / 2);
    wearTex = texture(new Uint8Array(ww * wh), ww, wh, THREE.RedFormat, THREE.UnsignedByteType);
    wearSig = -1;

    season = want = ctx.season;
    const [detail, map] = await Promise.all([loadDetail(ctx), loadMap(ctx, season)]);
    texA = map;

    U = {
      uHeight: { value: G.heightTex }, uGeo: { value: G.geoTex }, uZone: { value: G.zoneTex }, uEdge: { value: G.edgeTex },
      uOwner: { value: ownerTex }, uWear: { value: wearTex }, uDet: { value: detail }, uMapA: { value: texA }, uMapB: { value: texA },
      uGrid: { value: new THREE.Vector4(M.x0, M.z0, G.cols - 1, G.rows - 1) }, uStep: { value: new THREE.Vector2(G.sx, G.sz) },
      uMap: { value: new THREE.Vector4(M.x0, M.z0, 1 / (M.x1 - M.x0), 1 / (M.z1 - M.z0)) },
      uZoneMap: { value: new THREE.Vector4(0, 0, 1 / (G.zw * ZT), 1 / (G.zh * ZT)) },
      uEye: { value: new THREE.Vector3() }, uLod0: { value: 36 }, uFade: { value: 0 }, uRain: { value: 0 }, uGlow: { value: 0.05 },
      uTime: { value: 0 }, uWind: { value: 0.3 },
    };

    // Tek yama: PATCH × PATCH kare; her düğüm bir örnek
    const geo = new THREE.InstancedBufferGeometry(), pos = [], idx = [], S = PATCH + 1;
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) pos.push(x, 0, z);
    for (let z = 0; z < PATCH; z++) for (let x = 0; x < PATCH; x++) { const a = z * S + x; idx.push(a, a + S, a + 1, a + 1, a + S, a + S + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    nodes = new Float32Array(MAX_NODES * 4);
    nodes.set([0, 0, 1, 0]);
    aNode = new THREE.InstancedBufferAttribute(nodes, 4);
    aNode.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aNode', aNode);
    geo.instanceCount = 1;

    mesh = new THREE.Mesh(geo, patchShader(new THREE.MeshStandardMaterial({ metalness: 0 }), U, true));
    mesh.name = 'fpGround';
    mesh.customDepthMaterial = patchShader(new THREE.MeshDepthMaterial(), U, false);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    stakes = buildStakes();
    mesh.castShadow = stakes.castShadow = ctx.quality.tier === 'high';     // gölge programı ısıtmada derlensin
    ctx.root.add(mesh, stakes);
    qVersion = -1;
    syncOwners(); ownerNow.set(ownerWant); moveOwners(1);
    ctx.ground = ground;
  },

  enter(ctx) { if (ctx.season !== want) changeSeason(ctx); },

  onSeason(ctx) { changeSeason(ctx); },

  onState() { syncOwners(); syncWear(); },

  update(ctx) {
    if (qVersion !== ctx.quality.version) {
      qVersion = ctx.quality.version;
      lod0 = U.uLod0.value = LOD0[ctx.quality.tier] || LOD0.high;
      mesh.castShadow = stakes.castShadow = ctx.quality.tier === 'high';
    }
    updateLod(ctx);
    moveOwners(fp.dt);
    U.uTime.value = fp.now / 1000; U.uWind.value = fp.env.wind;
    U.uRain.value = damp(U.uRain.value, fp.env.rain, 0.4, fp.dt);
    if (fading > 0) {
      fading += fp.dt / FADE_SEC;
      if (fading >= 1) endFade(); else U.uFade.value = fading * fading * (3 - 2 * fading);
    }
  },

  dispose() {
    if (!G) return;
    for (const m of [mesh, stakes]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial.dispose(); }
    if (U) for (const k in U) if (U[k].value?.isTexture) U[k].value.dispose();
    G = mesh = stakes = U = texA = ownerTex = wearTex = nodes = aNode = null;
    fading = 0;
  },
};
