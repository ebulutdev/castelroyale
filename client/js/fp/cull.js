// Komutan gözü — ortak görünürlük: görüş alanı + mesafe + örtme (tepe ve kalenin arkasında kalan). Karede bellek ayırmaz.
//
//   import cull from './cull.js';
//   const set = cull.set(512);                    // init'te bir kez. Seçenek: { frustum: false } görüş alanına bakma
//                                                 //   (gölgesi kadraja düşen nesne), { occlude: false } örtmeye bakma,
//                                                 //   { from: 30 } örtme bu uzaklıktan (m) sonra
//   set.put(i, x, y, z, r, top, w, k);            // yer değişince: küre merkezi (m), yarıçap; en üst noktanın yüksekliği (dünya),
//                                                 //   yatay yarı en (örtme), mesafe çarpanı (görüş uzaklığı × k)
//   cull.test(ctx, set, n, far);                  // her kare; bu karenin gözüne göre ilk n nesne
//   if (set.vis[i]) çiz;                          // 1 çiz, 0 çizme          set.dist[i]: göze uzaklık (m)
//
// Kurallar: * Her kare değişen yeri put yerine doğrudan set.data'ya yaz (nesne başına STRIDE sayı, put ile aynı sıra):
//             kesirli sayı değiştirgesi bellek ayırır.
//           * Örtme güvenli yandadır: örtücü olduğundan alçak ve dar sayılır; kuşku varsa nesne görünür.
//           * Görünen hemen açılır, örtülen HOLD kare üst üste örtülüyse kapanır; uzaklık sınırının %4 payı vardır: titreme olmaz.
//           * Kamera bu karede daha yazılmadı (modül sırası): görüş, oyuncunun bu kareki bakışından hesaplanır, hızlı dönüşte
//             kenardaki nesne bir kare geç gelmez.
//   set.seen, set.hidden: son test'te görüş alanındaki / örtülen sayısı        cull.occlusion = false: örtmeyi kapat (ölçüm için)
//
// Örtme nasıl: göz çevresi 256 dilime bölünür. Her dilimde ışın boyunca arazi ve kale çekirdeği örneklenip "bu uzaklığa kadar ufuk
// ne kadar yükseldi" saklanır (28 halka). Tepesi, önündeki ufkun altında kalan nesne görünmez. Dilim yalnız sorulduğunda ve sorulan
// uzaklığa kadar hesaplanır, oyuncu 0,2 m yer değiştirene kadar geçerlidir.
import { fp, MODE } from './state.js';
import { grid2x, grid2z } from './coords.js';
import { loadPack } from './pack.js';
import { eyePose } from './camera.js';

export const STRIDE = 8;                  // x y z r top w k (boş)
const HOLD = 10;                          // örtülen nesne kaç kare sonra kapanır
const BINS = 256, RINGS = 28, RING0 = 8, RING_K = 1.125;
const BIAS = 0.3;                         // arazi bu kadar alçak sayılır (m): uzak ağın kabalığı ve ağaçsız ufuk payı
const REACH = 190;                        // ışının boyu, m
const TAU = Math.PI * 2;
// Kalenin her yandan bakışta tamamen dolu görünen gövdesi: yarı en, yükseklik (m; ağlardan ölçüldü), kademe 1..5
const CORE = [[0.85, 2.8], [0.9, 2.8], [0.9, 3.2], [1.05, 3.6], [1.3, 3.6]];
const MAX_CORES = 16;

const ringD = new Float32Array(RINGS);
for (let k = 0, d = RING0; k < RINGS; k++, d *= RING_K) ringD[k] = d;
const ringAt = new Int8Array(REACH + 2);                // tam metre -> o uzaklığı aşmayan son halka
for (let m = 0; m < ringAt.length; m++) { let k = -1; while (k + 1 < RINGS && ringD[k + 1] <= m) k++; ringAt[m] = k; }

const horizon = new Float32Array(BINS * RINGS);         // dilim × halka: gözden ufka eğim (yükseklik / uzaklık)
const stamp = new Int32Array(BINS);                     // dilimin hesaplandığı göz yeri
const done = new Int8Array(BINS), reached = new Float32Array(BINS), mask = new Uint16Array(BINS);     // hesaplanan son halka, ışının ucu, önündeki kaleler
const core = new Float32Array(MAX_CORES * 4);           // kale: x, z, yarı en, tepe (dünya)
let cores = 0, eyeNo = 0, H = null, M = null, mapId = '', loading = '', lastState = null, lastFrame = -1;
let sx = 0, sz = 0, toM = 0;

// Bu karenin görüşü ve ufkun hesaplandığı göz
const V = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, cx: 0, sx: 0, cy: 0, sy: 0, occlude: false };
const E = { x: 1e9, y: 0, z: 0 };
const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 72 };

/** Yükseklik verisi zeminle ortak paketten okunur; gelene kadar örtme kapalıdır */
function needMap(ctx) {
  const id = ctx.store.mapId || 'm8';
  if (id === mapId || id === loading) return;
  loading = id; H = null; mapId = '';
  loadPack(new URL(`../../assets/fp/map_${id}.kfp`, import.meta.url).href).then((p) => {
    if (loading !== id) return;
    M = p.meta; H = p.get('height'); mapId = id; loading = ''; eyeNo++; lastState = null;
    sx = (M.cols - 1) / (M.x1 - M.x0); sz = (M.rows - 1) / (M.z1 - M.z0); toM = 1 / M.hScale;
  }).catch(() => {});                     // loading dolu kalır: her karede yeniden istenmez
}

/** Ayaktaki kaleler (paket değişince) */
function readCores(st) {
  lastState = st;
  const list = st?.structures;
  let n = 0;
  if (list && H) for (let i = 0; i < list.length && n < MAX_CORES; i++) {
    const s = list[i];
    if (s.code !== 99) continue;
    const c = CORE[Math.min(5, Math.max(1, s.level || 1)) - 1], x = grid2x(s.gx, s.gy), z = grid2z(s.gx, s.gy), o = n++ * 4;
    const iu = Math.round((x - M.x0) * sx), iv = Math.round((z - M.z0) * sz);
    const top = (iu >= 0 && iv >= 0 && iu < M.cols && iv < M.rows ? H[iv * M.cols + iu] * toM : 0) + c[1] - 0.2;
    if (core[o] !== Math.fround(x) || core[o + 1] !== Math.fround(z) || core[o + 3] !== Math.fround(top)) eyeNo++;
    core[o] = x; core[o + 1] = z; core[o + 2] = c[0] - 0.2; core[o + 3] = top;       // 0,2 m: göz bu kadar oynayana dek ufuk aynı kalır
  }
  if (n !== cores) { cores = n; eyeNo++; }
}

/** Karenin görüşünü kur; o karede ilk çağıran öder */
function frame(ctx) {
  if (lastFrame === fp.frame) return;
  lastFrame = fp.frame;
  const cam = ctx.camera;
  let tv, th, pad;
  if (fp.mode === MODE.FPS) {
    eyePose(ctx, pose);
    const cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch), cw = Math.cos(pose.yaw), sw = Math.sin(pose.yaw);
    V.x = pose.x; V.y = pose.y; V.z = pose.z;
    V.fx = -sw * cp; V.fy = sp; V.fz = -cw * cp;
    V.rx = cw; V.ry = 0; V.rz = -sw;
    V.ux = sw * sp; V.uy = cp; V.uz = cw * sp;
    tv = Math.tan(pose.fov * Math.PI / 360); th = tv * cam.aspect;
    pad = 0.04 + Math.abs(pose.roll);     // sarsıntı ve tepme bu kareden sonra eklenir
  } else {                                 // dalış: kamerayı dive.js yazar, bir kare geriden gelir
    cam.updateMatrixWorld();
    const m = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
    V.x = m[12]; V.y = m[13]; V.z = m[14];
    V.rx = m[0]; V.ry = m[1]; V.rz = m[2]; V.ux = m[4]; V.uy = m[5]; V.uz = m[6]; V.fx = -m[8]; V.fy = -m[9]; V.fz = -m[10];
    tv = 1 / p[5]; th = 1 / p[0]; pad = 0.14;
  }
  const av = Math.min(1.5, Math.atan(tv) + pad), ah = Math.min(1.5, Math.atan(th) + pad);
  V.cy = Math.cos(av); V.sy = Math.sin(av); V.cx = Math.cos(ah); V.sx = Math.sin(ah);

  needMap(ctx);
  if (ctx.state !== lastState && H) readCores(ctx.state);
  V.occlude = cull.occlusion && H !== null && fp.mode === MODE.FPS;
  const dx = V.x - E.x, dz = V.z - E.z;
  if (dx * dx + dz * dz > 0.04 || Math.abs(V.y - E.y) > 0.08) { E.x = V.x; E.y = V.y; E.z = V.z; eyeNo++; }
}

/** Dilimin ufkunu last halkasına kadar sürdür: yakından uzağa en dik eğim */
function march(b, last) {
  const a = (b + 0.5) / BINS * TAU - Math.PI, cx = Math.cos(a), cz = Math.sin(a), cols = M.cols, rows = M.rows;
  if (stamp[b] !== eyeNo) {
    stamp[b] = eyeNo; done[b] = -1; reached[b] = RING0 * 0.75; mask[b] = 0;
    for (let i = 0; i < cores; i++) {
      const c = i * 4, x = core[c] - E.x, z = core[c + 1] - E.z, along = x * cx + z * cz, w = core[c + 2];
      if (along > w + 1.5 && Math.abs(x * cz - z * cx) < w) mask[b] |= 1 << i;
    }
  }
  const u0 = (E.x - M.x0) * sx + 0.5, v0 = (E.z - M.z0) * sz + 0.5, du = cx * sx, dv = cz * sz, y0 = E.y + BIAS, o = b * RINGS;
  let k = done[b] + 1, d = reached[b], hi = k ? horizon[o + k - 1] : -9;
  for (; k <= last; k++) {
    const end = ringD[k];
    while (d <= end) {
      const u = Math.floor(u0 + du * d), v = Math.floor(v0 + dv * d);
      if (u < 0 || v < 0 || u >= cols || v >= rows) { d = 1e9; break; }
      const s = (H[v * cols + u] * toM - y0) / d;
      if (s > hi) hi = s;
      d += d < 20 ? 0.8 : d * 0.04;
    }
    for (let bits = mask[b], i = 0; bits; bits >>= 1, i++) {
      if (!(bits & 1)) continue;
      const c = i * 4, along = (core[c] - E.x) * cx + (core[c + 1] - E.z) * cz, w = core[c + 2];
      if (along + w > end) continue;
      const up = core[c + 3] - E.y, s = up / (up > 0 ? along : along + w);
      if (s > hi) hi = s;
    }
    horizon[o + k] = hi;
  }
  done[b] = last; reached[b] = d;
}

const cull = {
  occlusion: true,

  set(cap, { frustum = true, occlude = true, from = RING0 } = {}) {
    const data = new Float32Array(cap * STRIDE);
    return {
      cap, frustum, occlude, from: Math.max(from, RING0), seen: 0, hidden: 0, data, vis: new Uint8Array(cap), dist: new Float32Array(cap), held: new Uint8Array(cap),
      put(i, x, y, z, r, top = y + r, w = r, k = 1) {
        const o = i * STRIDE;
        data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = r; data[o + 4] = top; data[o + 5] = w; data[o + 6] = k;
      },
    };
  },

  test(ctx, set, n, far) {
    frame(ctx);
    const { data, vis, dist, held } = set, occ = set.occlude && V.occlude, from = set.from;
    const ex = V.x, ey = V.y, ez = V.z;
    let seen = 0, hidden = 0;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, x = data[o] - ex, y = data[o + 1] - ey, z = data[o + 2] - ez, r = data[o + 3];
      const d = Math.sqrt(x * x + y * y + z * z);
      dist[i] = d;
      if (d > far * data[o + 6] * (vis[i] ? 1.04 : 1)) { vis[i] = held[i] = 0; continue; }
      if (set.frustum && d > r) {
        // Dört yan düzlem; içe bakan dikey ≥ -r
        const f = x * V.fx + y * V.fy + z * V.fz, s = x * V.rx + y * V.ry + z * V.rz, u = x * V.ux + y * V.uy + z * V.uz;
        if (f < -r || f * V.sx - Math.abs(s) * V.cx < -r || f * V.sy - Math.abs(u) * V.cy < -r) { vis[i] = held[i] = 0; continue; }
      }
      seen++;
      vis[i] = 1;
      if (!occ) { held[i] = 0; continue; }

      const qx = data[o] - E.x, qz = data[o + 2] - E.z, q = Math.sqrt(qx * qx + qz * qz), w = data[o + 5], near = q - w;
      if (near < from || near > REACH) { held[i] = 0; continue; }
      const k = ringAt[near | 0], up = data[o + 4] - E.y, slope = up / (up > 0 ? near : q + w) + 0.004;
      const at = (Math.atan2(qz, qx) + Math.PI) / TAU * BINS, half = w / near / TAU * BINS;
      let b = Math.floor(at - half) - 1;
      const end = Math.floor(at + half) + 1;
      let covered = end - b < 40;
      for (; covered && b <= end; b++) {
        const j = b & (BINS - 1);
        if (stamp[j] !== eyeNo || done[j] < k) march(j, k);
        if (horizon[j * RINGS + k] <= slope) covered = false;
      }
      if (!covered) held[i] = 0;
      else if (held[i] < HOLD) held[i]++;
      else { vis[i] = 0; hidden++; }
    }
    set.seen = seen; set.hidden = hidden;
  },

  /** Maç bitti: yükseklik verisini bırak */
  release() { H = M = lastState = null; mapId = loading = ''; cores = 0; lastFrame = -1; E.x = 1e9; eyeNo++; },
};

export default cull;
