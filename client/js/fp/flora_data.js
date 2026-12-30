// Komutan gözü bitki örtüsünün hesap işi: dokular, çimen geometrisi, çayır maskesi, ağaç parçaları ve yaprak kümeleri.
// flora.js bunu ayrı iş parçacığında çalıştırır (jobs.js); sonuç düz dizilerdir, oyunun iş parçacığı onları yalnız
// ekran kartına yükler. Böylece ne ön yükleme ne de maç içindeki mevsim değişimi kare düşürür.
import { Vector3, Box3, Sphere } from '../../vendor/three.module.js';
import { loadPack } from './pack.js';
import { hypot, clamp, rng, smoothstep } from './mathpool.js';
import { serve } from './jobs.js';

const CHUNK = 24;               // m, ağaç parçası
const MAP_W = 1024;             // çimenin okuduğu zemin rengi dokusu
const MASK_W = 768;             // yoğunluk maskesi (R: çayır, G: ağaç dibi)
const LEAF = 0.55;              // yaprak kümesinin boyu (m, ağaç ölçeği 1 iken yarısı)

// Çimen halkaları: cell hücre eni (m), [in0,in1] belirme, [out0,out1] kaybolma uzaklığı, n: m² başına sap, w: sap eni çarpanı, weeds: m² başına geniş yapraklı ot ve başak
export const RINGS = [
  { cell: 4, in0: -2, in1: -1, out0: 9, out1: 14, n: 400, segs: 2, w: 0.92, flowers: 4.5, litter: 24, petals: 5, weeds: 1.6 },
  { cell: 8, in0: 9, in1: 14, out0: 26, out1: 36, n: 84, segs: 1, w: 2.1, flowers: 2.4, litter: 9, petals: 0, weeds: 1 },
  { cell: 16, in0: 26, in1: 36, out0: 56, out1: 76, n: 15, segs: 1, w: 5.5, flowers: 0, litter: 0, petals: 0, weeds: 0 },
];

// ---------------------------------------------------------------- dokular

/** Kenarları birleşen 256² gürültü: rgb = geniş/orta öbek, a = ince benek */
function makeNoise() {
  const N = 256, d = new Uint8Array(N * N * 4), rnd = rng(77);
  const layer = (cells) => {
    const g = Float32Array.from({ length: cells * cells }, rnd), at = (x, y) => g[(y % cells) * cells + (x % cells)];
    return (u, v) => {
      const x = u * cells, y = v * cells, i = x | 0, j = y | 0, fx = x - i, fy = y - j, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy);
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const chan = [[4, 9, 21], [5, 12, 26], [6, 13, 30], [32, 64, 128]].map((c) => c.map(layer));
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 4; c++) {
    const [p, q, r] = chan[c], v = p(x / N, y / N) * 0.55 + q(x / N, y / N) * 0.3 + r(x / N, y / N) * 0.15;
    d[k++] = clamp((v - 0.5) * 1.55 + 0.5, 0, 1) * 255;
  }
  return { data: d, w: N, h: N };
}

/** Yaprak dokusu: solda iğne yapraklı dal, sağda geniş yapraklı sürgün. r = parlaklık, a = biçim */
function makeLeaves() {
  const S = 256, cv = new OffscreenCanvas(S * 2, S);
  const g = cv.getContext('2d', { willReadFrequently: true }), rnd = rng(5);
  const tone = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
  g.lineCap = 'round';
  // Dip altta (v = 0): kanvas satırı S - y
  const line = (x0, y0, x1, y1, w, v) => { g.strokeStyle = tone(v); g.lineWidth = w; g.beginPath(); g.moveTo(x0, S - y0); g.lineTo(x1, S - y1); g.stroke(); };
  // İki yanı iğneli dalcık; a: yönü (0 yukarı), uca doğru açılır
  const twig = (x, y, a, len, needle, v) => {
    const ux = Math.sin(a), uy = Math.cos(a), n = len / 5.6;
    line(x, y, x + ux * len, y + uy * len, 3, 62);
    for (let i = 1; i <= n; i++) for (const side of [-1, 1]) {
      const t = i / n, b = a + side * (0.8 - 0.35 * t + (rnd() - 0.5) * 0.25), l = needle * (1 - 0.45 * t) * (0.85 + rnd() * 0.3), px = x + ux * len * t, py = y + uy * len * t;
      line(px, py, px + Math.sin(b) * l, py + Math.cos(b) * l, 2.6, v * (0.72 + 0.28 * t) + rnd() * 34);
    }
  };
  for (let i = 0; i < 6; i++) {                             // köknar dalı: aralıklı, uca doğru kısalan karşılıklı dalcıklar
    const t = i / 6, y = 14 + t * 178, l = 96 * (1 - t * 0.68) * (i ? 1 : 0.75);
    for (const side of [-1, 1]) twig(128, y + side * 7, side * (0.86 - t * 0.2 + rnd() * 0.12), l * (0.88 + rnd() * 0.24), 17, 135 + t * 45);
  }
  twig(128, 0, 0, 240, 17, 170);
  const leaf = (x, y, a, l, v) => {
    g.save(); g.translate(S + x, S - y); g.rotate(a);
    for (const side of [-1, 1]) {                           // iki yarısı farklı tonda: orta damardan kıvrık
      g.fillStyle = tone(side < 0 ? v : v * 0.8);
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(side * l * 0.5, -l * 0.25, side * l * 0.32, -l * 0.75, 0, -l); g.fill();
    }
    g.restore();
  };
  const sprig = (x, y, a, len, n) => {
    const ux = Math.sin(a), uy = Math.cos(a);
    line(S + x, y, S + x + ux * len, y + uy * len, 3.5, 70);
    for (let i = 0; i < n; i++) { const t = (i + 1) / n, side = i % 2 ? 1 : -1; leaf(x + ux * len * t, y + uy * len * t, a + (i === n - 1 ? 0 : side * (0.95 + rnd() * 0.35)), 40 + rnd() * 16, 130 + t * 60 + rnd() * 45); }
  };
  sprig(128, 40, -0.95, 78, 5); sprig(128, 40, 0.95, 78, 5); sprig(128, 84, -0.6, 76, 5); sprig(128, 84, 0.6, 76, 5);
  sprig(128, 2, 0, 190, 9);
  // Saydam yerlerin rengi doldurulur: mip kademelerinde kenarlar kararmasın
  const px = g.getImageData(0, 0, S * 2, S).data, out = new Uint8Array(px.length);
  for (let y = 0; y < S; y++) for (let x = 0; x < S * 2; x++) {
    const s = (y * S * 2 + x) * 4, o = ((S - 1 - y) * S * 2 + x) * 4, a = px[s + 3];
    out[o] = out[o + 1] = out[o + 2] = a > 40 ? px[s] : 145;
    out[o + 3] = a;
  }
  return { data: out, w: S * 2, h: S };
}

// ---------------------------------------------------------------- zemin

/** Arazi yüksekliği (m); köprü ve yapı katılmaz. map: { meta, H } */
export function heightAt(map, x, z) {
  const { meta: M, H } = map;
  const u = clamp((x - M.x0) / (M.x1 - M.x0) * (M.cols - 1), 0, M.cols - 1.001), v = clamp((z - M.z0) / (M.z1 - M.z0) * (M.rows - 1), 0, M.rows - 1.001);
  const i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * M.cols + i;
  return ((H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fz) + (H[k + M.cols] * (1 - fx) + H[k + M.cols + 1] * fx) * fz) / M.hScale;
}

/** Maskeye yumuşak kenarlı daire: sign 1 yükseltir, -1 siler */
export function stampMask(M, d, mw, mh, x, z, r, soft, chan, sign) {
  const kx = mw / (M.x1 - M.x0), kz = mh / (M.z1 - M.z0), R = r + soft;
  const i0 = Math.max(0, ((x - R - M.x0) * kx) | 0), i1 = Math.min(mw - 1, ((x + R - M.x0) * kx) | 0);
  const j0 = Math.max(0, ((z - R - M.z0) * kz) | 0), j1 = Math.min(mh - 1, ((z + R - M.z0) * kz) | 0);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const l = hypot(M.x0 + (i + 0.5) / kx - x, M.z0 + (j + 0.5) / kz - z);
    if (l >= R) continue;
    const a = 1 - smoothstep(r, R, l), k = (j * mw + i) * 2 + chan;
    d[k] = sign > 0 ? Math.max(d[k], a * 255) : d[k] * (1 - a);
  }
}

/** Zemin görüntüsünden çimen rengi ve çayır maskesi */
async function readGround(map, dir, season, trees) {
  const M = map.meta, k = (M.z1 - M.z0) / (M.x1 - M.x0);
  const blob = await (await fetch(`${dir}map_${M.mapId}_${season}.webp`)).blob();
  const w = MAP_W, h = Math.round(MAP_W * k);
  const bmp = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const px = g.getImageData(0, 0, w, h).data;

  const mw = MASK_W, mh = Math.round(MASK_W * k), base = new Uint8Array(mw * mh * 2);
  const sx = (M.x1 - M.x0) / mw, sz = (M.z1 - M.z0) / mh, rnd = 0.35;
  for (let j = 0; j < mh; j++) {
    for (let i = 0; i < mw; i++) {
      const x = M.x0 + (i + 0.5) * sx, z = M.z0 + (j + 0.5) * sz, y = heightAt(map, x, z);
      if (y < -0.62) continue;
      const slope = hypot(heightAt(map, x + rnd, z) - y, heightAt(map, x, z + rnd) - y) / rnd;
      const o = (((j + 0.5) / mh * h | 0) * w + ((i + 0.5) / mw * w | 0)) * 4, r = px[o], gr = px[o + 1], b = px[o + 2], mx = Math.max(r, gr, b, 1);
      const sat = (mx - Math.min(r, gr, b)) / mx, lum = (r + gr + b) / 765;
      // Kaya gri, çayır doygundur; kırağıda ve kışta kar birikintisi (çok parlak) çimeni örter
      const cover = season === 'winter' ? 1 - 0.75 * smoothstep(0.8, 0.9, lum) : season === 'frost' ? 1 - smoothstep(0.5, 0.68, lum) : smoothstep(0.27, 0.42, sat);
      base[(j * mw + i) * 2] = 255 * cover * (1 - smoothstep(0.42, 0.85, slope)) * smoothstep(-0.55, -0.25, y);
    }
  }
  const stamp = (x, z, r, soft, chan, sign) => stampMask(M, base, mw, mh, x, z, r, soft, chan, sign);
  for (const [x, z, s] of trees) { stamp(x, z, 0.9 * s, 1.1, 1, 1); stamp(x, z, 0.1 * s, 0.12, 0, -1); }
  // Hücre ayıklama için kaba özet: 4 m'lik karede hiç çayır yoksa çimen hücresi çizilmez
  const cw = Math.ceil((M.x1 - M.x0) / 4) + 1, ch = Math.ceil((M.z1 - M.z0) / 4) + 1, any = new Uint8Array(cw * ch);
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) if (base[(j * mw + i) * 2] > 8) any[((j * sz) / 4 | 0) * cw + ((i * sx) / 4 | 0)] = 1;
  return { tint: { data: new Uint8Array(px.buffer), w, h }, base, mw, mh, any, cw, ch };
}

// ---------------------------------------------------------------- ağaçlar

/** Bağlı yüzey öbekleri: her köşenin ait olduğu öbeğin kökü */
function components(n, idx) {
  const p = new Int32Array(n);
  for (let i = 0; i < n; i++) p[i] = i;
  const root = (x) => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; };
  for (let i = 0; i < idx.length; i += 3) { const a = root(idx[i]); p[root(idx[i + 1])] = a; p[root(idx[i + 2])] = a; }
  for (let i = 0; i < n; i++) p[i] = root(i);
  return p;
}

/** Mevsimin ağaçları [x, z, ölçek]: gövdelerin toprağa gömülü altıgen tabanından bulunur. Paketteki hazır liste
 *  ilkbaharındır; kış ağında ağaçlar başka yerdedir. */
function findTrees(pos, nrm, comp) {
  const at = new Map(), out = [];
  for (let i = 0; i < comp.length; i++) if (nrm[i * 3 + 1] < -114) { const l = at.get(comp[i]); if (l) l.push(i); else at.set(comp[i], [i]); }
  for (const l of at.values()) {
    if (l.length !== 6) continue;
    let x = 0, z = 0, r = 0, lo = 99, hi = -99;
    for (const i of l) { x += pos[i * 3] / 6; z += pos[i * 3 + 2] / 6; lo = Math.min(lo, pos[i * 3 + 1]); hi = Math.max(hi, pos[i * 3 + 1]); }
    for (const i of l) r += hypot(pos[i * 3] - x, pos[i * 3 + 2] - z) / 6;
    if (r > 0.09 && r < 0.26 && hi - lo < 0.12) out.push([x, z, r / 0.096]);
  }
  return out;
}

function buildTrees(map, pack, season) {
  const M = map.meta, pos = pack.get('pos'), nrm = pack.get('nrm'), col = pack.get('col'), idx = pack.get('idx'), n = pos.length / 3, tris = idx.length / 3;
  const comp = components(n, idx), list = findTrees(pos, nrm, comp);

  // En yakın ağaç: 2 m'lik kovalarla
  const bucket = new Map(), key = (x, z) => ((x + 64) >> 1) * 4096 + ((z + 64) >> 1);
  list.forEach(([x, z], t) => { const k = key(x, z); if (bucket.has(k)) bucket.get(k).push(t); else bucket.set(k, [t]); });
  const treeOf = (x, z) => {
    let best = -1, bd = 1;
    for (let i = -2; i <= 2; i += 2) for (let j = -2; j <= 2; j += 2) for (const t of bucket.get(key(x + i, z + j)) || []) {
      const d = hypot(list[t][0] - x, list[t][1] - z) / (0.75 * list[t][2]);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  };
  const ground = Float32Array.from(list, ([x, z]) => heightAt(map, x, z)), low = new Float32Array(list.length).fill(9);

  // Öbek ölçüleri: köşe sayısı, en alçak nokta, gövdeden en uzak nokta, ortalama yer
  const cn = new Uint16Array(n), cMin = new Float32Array(n).fill(99), cMax = new Float32Array(n).fill(-99), cR = new Float32Array(n), cx = new Float32Array(n), cz = new Float32Array(n);
  for (let i = 0; i < n; i++) { const c = comp[i], y = pos[i * 3 + 1]; cn[c]++; cx[c] += pos[i * 3]; cz[c] += pos[i * 3 + 2]; if (y < cMin[c]) cMin[c] = y; if (y > cMax[c]) cMax[c] = y; }
  const cTree = new Int16Array(n).fill(-1), leafy = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (comp[i] === i) cTree[i] = treeOf(cx[i] / cn[i], cz[i] / cn[i]);
  for (let i = 0; i < n; i++) { const c = comp[i], t = cTree[c]; if (t >= 0) cR[c] = Math.max(cR[c], hypot(pos[i * 3] - list[t][0], pos[i * 3 + 2] - list[t][1])); }
  for (let c = 0; c < n; c++) {
    const t = cTree[c];
    if (comp[c] !== c) continue;
    if (t < 0) {                                             // ağaç listesinde olmayan çalı ve sazlık: belirgin yeşil
      leafy[c] = col[c * 3 + 1] > col[c * 3] * 1.12 && col[c * 3 + 1] > col[c * 3 + 2] * 1.12 && cMax[c] - heightAt(map, pos[c * 3], pos[c * 3 + 2]) < 1.2 ? 1 : 0;
      continue;
    }
    const s = list[t][2], y = (cMin[c] - ground[t]) / s;
    leafy[c] = cn[c] !== 4 && ((cR[c] > 0.15 * s && y > 0.2) || y > 0.72) && cMax[c] - cMin[c] > 0.03 * s ? 1 : 0;
    if (leafy[c] && y < low[t]) low[t] = y;
  }
  const pines = low.map((y) => (y < 0.42 ? 1 : 0));
  if (season === 'winter') for (let c = 0; c < n; c++) if (cTree[c] >= 0 && !pines[cTree[c]]) leafy[c] = 0;   // çıplak daldaki kar kümesi

  const leaf = new Uint8Array(n * 4), phase = (x, z) => (Math.round(x * 4) * 37 + Math.round(z * 4) * 91) & 255;   // aynı yerdeki ağaç her mevsimde aynı evrede
  for (let i = 0; i < n; i++) {
    const c = comp[i], t = cTree[c];
    leaf[i * 4 + 1] = t >= 0 ? phase(list[t][0], list[t][1]) : phase(cx[c] / cn[c], cz[c] / cn[c]);
    if (!leafy[c]) continue;
    const y = pos[i * 3 + 1], up = t >= 0 ? (y - ground[t]) / list[t][2] : (y - heightAt(map, pos[i * 3], pos[i * 3 + 2])) * 1.3;
    leaf[i * 4] = clamp((up - 0.25) / 1.15, 0, 1) ** 1.3 * 255;
    leaf[i * 4 + 2] = 255; leaf[i * 4 + 3] = t >= 0 ? 255 : 0;
  }

  // Üçgenleri parçalara dağıt: tek dizin tamponu, parça parça sıralı
  const nx = Math.ceil((M.x1 - M.x0) / CHUNK), nz = Math.ceil((M.z1 - M.z0) / CHUNK), count = new Uint32Array(nx * nz + 1), of = new Uint16Array(tris);
  for (let f = 0; f < tris; f++) {
    // Ağaç ikiye bölünmesin: öbeğin değil, ağacın yerine bakılır
    const c = comp[idx[f * 3]], t = cTree[c], x = t >= 0 ? list[t][0] : cx[c] / cn[c], z = t >= 0 ? list[t][1] : cz[c] / cn[c];
    of[f] = clamp(((z - M.z0) / CHUNK) | 0, 0, nz - 1) * nx + clamp(((x - M.x0) / CHUNK) | 0, 0, nx - 1);
    count[of[f] + 1]++;
  }
  for (let i = 0; i < nx * nz; i++) count[i + 1] += count[i];
  const sorted = new Uint32Array(idx.length), at = count.slice();
  for (let f = 0; f < tris; f++) { const o = at[of[f]]++ * 3; sorted[o] = idx[f * 3]; sorted[o + 1] = idx[f * 3 + 1]; sorted[o + 2] = idx[f * 3 + 2]; }

  const chunks = [];
  const rnd = rng(911), box = new Box3(), v = new Vector3();
  const slope = new Vector3(), nn = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), mid = new Vector3(), e3 = new Vector3();
  for (let c = 0; c < nx * nz; c++) {
    const from = count[c] * 3, to = count[c + 1] * 3;
    if (from === to) continue;
    box.makeEmpty();
    for (let i = from; i < to; i++) box.expandByPoint(v.fromArray(pos, sorted[i] * 3));
    box.expandByScalar(0.3);
    const ball = box.getBoundingSphere(new Sphere());

    // Yaprak kümeleri: yaprak yüzeylerine alanla orantılı serpilir
    const P = [], D = [], N = [], C = [];
    for (let f = from; f < to; f += 3) {
      const a = sorted[f], co = comp[a], t = cTree[co];
      if (!leafy[co] || t < 0) continue;
      const s = list[t][2], pine = pines[t];
      const pa = v.fromArray(pos, a * 3); mid.copy(pa);
      e1.fromArray(pos, sorted[f + 1] * 3); mid.add(e1); e1.sub(pa);
      e2.fromArray(pos, sorted[f + 2] * 3); mid.add(e2); e2.sub(pa);
      mid.multiplyScalar(1 / 3);
      nn.crossVectors(e1, e2);
      const area = nn.length() / 2;
      nn.normalize();
      if (nn.y < (pine ? -0.35 : -0.85)) continue;           // alttaki karanlık yüzler
      const dens = pine ? 74 : 120;
      let k = area * dens;
      for (k = Math.floor(k) + (rnd() < k % 1 ? 1 : 0); k > 0; k--) {
        let r1 = rnd(), r2 = rnd();
        if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
        P.push(pa.x + e1.x * r1 + e2.x * r2 - nn.x * 0.02, pa.y + e1.y * r1 + e2.y * r2 - nn.y * 0.02, pa.z + e1.z * r1 + e2.z * r2 - nn.z * 0.02);
        const ox = P.at(-3) - list[t][0], oz = P.at(-1) - list[t][1], ol = hypot(ox, oz) || 1;
        if (pine) slope.set(ox / ol, -0.4 - rnd() * 1.5, oz / ol).addScaledVector(nn, 0.3);   // kimi dal dışa uzanır (kenar çizgisi), kimi yüzeye yatar (önden kapatır)
        else slope.copy(nn).multiplyScalar(0.55).add(e1.set(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5).multiplyScalar(1.5));
        if (!pine) e1.fromArray(pos, sorted[f + 1] * 3).sub(pa);
        slope.x += (rnd() - 0.5) * 0.5; slope.y += (rnd() - 0.5) * 0.35; slope.z += (rnd() - 0.5) * 0.5;
        slope.normalize();
        const size = LEAF * 0.5 * s * (pine ? 0.58 : 0.44) * (0.7 + rnd() * 0.6);
        if (pine) {                                            // yüzey boyunca yukarı kaydır: tepe de örtülsün
          e3.copy(slope).addScaledVector(nn, -slope.dot(nn)).multiplyScalar(-0.35 * size).addScaledVector(nn, 0.03);
          for (let q = 0; q < 3; q++) P[P.length - 3 + q] += e3.getComponent(q);
        }
        D.push(slope.x * 127, slope.y * 127, slope.z * 127, leaf[a * 4 + 1] >> 1);
        const nx2 = nn.x + ox / ol * 0.5, ny2 = nn.y + 0.45, nz2 = nn.z + oz / ol * 0.5, nl = hypot(nx2, ny2, nz2);
        N.push(nx2 / nl * 127, ny2 / nl * 127, nz2 / nl * 127, clamp(size, 0.05, 1) * 127);
        const b = 0.86 + rnd() * 0.34, w = (rnd() - 0.5) * 0.1;
        C.push(clamp(col[a * 3] * (b + w), 0, 255), clamp(col[a * 3 + 1] * b, 0, 255), clamp(col[a * 3 + 2] * (b - w), 0, 255), pine ? 0 : 255);
      }
    }
    chunks.push({
      from, count: to - from, x: ball.center.x, y: ball.center.y, z: ball.center.z, r: ball.radius,
      cards: P.length ? { pos: new Float32Array(P), dir: new Int8Array(D), nrm: new Int8Array(N), col: new Uint8Array(C) } : null,
    });
  }
  return { list, pos: pos.slice(), ...shade(), leaf, idx: sorted, chunks };

  /** Yaprak kümesi çizilmeyen ağaç düz koni gibi durmasın: dal dipleri ve alt yüzler koyu, uçlar açık; yönler taca doğru yumuşar;
   *  her ağacın tonu biraz başka. Dal ucu leaf'in 4. kanalına yazılır (128: dip, 255: uç). */
  function shade() {
    const N = nrm.slice(), C = col.slice(), T = list.length, top = new Float32Array(T).fill(-99), mid = new Float32Array(T), mn = new Uint32Array(T);
    for (let i = 0; i < n; i++) { const t = cTree[comp[i]]; if (t < 0 || !leafy[comp[i]]) continue; const y = pos[i * 3 + 1]; if (y > top[t]) top[t] = y; mid[t] += y; mn[t]++; }
    for (let i = 0; i < n; i++) {
      const c = comp[i], t = cTree[c];
      if (t < 0 || !leafy[c]) continue;
      const o = i * 3, s = list[t][2], pine = pines[t], fx = nrm[o] / 127, fy = nrm[o + 1] / 127, fz = nrm[o + 2] / 127;
      const dx = pos[o] - list[t][0], dz = pos[o + 2] - list[t][1], r = hypot(dx, dz) || 1, cy = mid[t] / mn[t], up = clamp((pos[o + 1] - ground[t]) / Math.max(0.1, top[t] - ground[t]), 0, 1);
      const rim = pine ? clamp((r / Math.max(cR[c], 0.02 * s) - 0.12) / 0.88, 0, 1) : 0, ton = leaf[i * 4 + 1] / 255, alt = fy < -0.15 ? 0.6 : 1;
      let vx, vy, vz;
      if (pine) { vx = dx / r; vy = 0.45; vz = dz / r; } else { const dy = pos[o + 1] - cy, l = hypot(r, dy) || 1; vx = dx / l; vy = dy / l + 0.2; vz = dz / l; }
      const a = pine ? 0.7 : 0.55, b = fy < -0.15 ? 0.25 : 1 - a * 0.35, x = fx * a + vx * b, y = fy * a + vy * b, z = fz * a + vz * b, l = Math.sqrt(x * x + y * y + z * z) || 1;
      N[o] = x / l * 127; N[o + 1] = y / l * 127; N[o + 2] = z / l * 127;
      const k = (pine ? 0.56 + 0.56 * rim : 0.7 + 0.42 * up) * (0.86 + 0.16 * up) * alt * (0.9 + 0.2 * ((ton * 7.3) % 1));
      C[o] = clamp(col[o] * k * (0.95 + 0.14 * ton), 0, 255); C[o + 1] = clamp(col[o + 1] * k, 0, 255); C[o + 2] = clamp(col[o + 2] * k * (1.04 - 0.14 * ton), 0, 255);
      leaf[i * 4 + 3] = 128 + 127 * rim;
    }
    return { nrm: N, col: C };
  }
}

// ---------------------------------------------------------------- çimen

/** Bir hücrelik çimen: sapları sıraya (rank) göre dizer, böylece kalite düşünce drawRange kısaltmak yeter */
function makeRing(r, i) {
  const rnd = rng(1000 + i), items = [], area = r.cell * r.cell;
  const push = (it) => { it.rank = rnd(); items.push(it); };
  for (let k = Math.round(area * r.n / 6); k > 0; k--) {     // altışar saplık kümeler
    const x = rnd(), z = rnd(), a0 = rnd() * 6.283, tall = 0.8 + rnd() * 0.5;
    for (let b = 0; b < 6; b++) {
      const a = a0 + b * 1.05 + rnd() * 0.6, d = (0.02 + rnd() * 0.15) * (i + 1) / r.cell;
      push({ kind: 0, x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, a, seed: rnd(), h: tall * (0.7 + rnd() * 0.6), w: 0.75 + rnd() * 0.6 + (rnd() < 0.05 ? 1.1 : 0) });
    }
  }
  for (let k = Math.round(area * r.weeds); k > 0; k--) {     // yere yakın geniş yapraklı ot ve otun üstüne çıkan başak
    const x = rnd(), z = rnd(), a0 = rnd() * 6.283, h = 0.5 + rnd() * 0.35, w = 2.6 + rnd() * 1.4;
    for (let b = 0; b < 6; b++) push({ kind: 0, x: x + Math.cos(a0 + b * 1.05) * 0.03 / r.cell, z: z + Math.sin(a0 + b * 1.05) * 0.03 / r.cell, a: a0 + b * 1.05, seed: 0.85 + rnd() * 0.14, h: h * (0.8 + rnd() * 0.4), w });
    for (let b = 0; b < 3; b++) push({ kind: 0, x: x + (rnd() - 0.5) * 0.3 / r.cell, z: z + 0.2 / r.cell + rnd() * 0.3 / r.cell, a: rnd() * 6.283, seed: rnd(), h: 1.9 + rnd() * 0.7, w: 0.5, ear: true });
  }
  for (let k = Math.round(area * r.flowers); k > 0; k--) push({ kind: 1, x: rnd(), z: rnd(), a: rnd() * 6.283, seed: rnd(), h: 1.35 + rnd() * 0.5, w: 0.55, size: 0.026 + rnd() * 0.014 });
  for (let k = Math.round(area * r.litter); k > 0; k--) push({ kind: 2, x: rnd(), z: rnd(), a: rnd() * 6.283, seed: rnd(), h: 1, w: 1, size: (0.032 + rnd() * 0.032) * (i ? 1.4 : 1) });
  items.sort((p, q) => p.rank - q.rank);

  const O = [], R = [], D = [], S = [], I = [], ends = [];
  const vert = (it, t, side, ox = 0, oy = 0, oz = 0, w = it.w) => { O.push(ox, oy, oz); R.push(it.x, it.z, t, side); D.push(it.a, it.rank, it.seed, it.kind); S.push(it.h, w); return O.length / 3 - 1; };
  for (const it of items) {
    if (it.kind < 2) {
      let l = vert(it, 0, -1), q = vert(it, 0, 1);
      for (let s = 1; s < r.segs; s++) { const t = s / r.segs, l2 = vert(it, t, -0.78), q2 = vert(it, t, 0.78); I.push(l, q, q2, l, q2, l2); l = l2; q = q2; }
      if (it.ear) {                                          // başak: uçta mekik biçimi
        const m = vert(it, 0.78, 0, 0, 0, 0), l2 = vert(it, 0.88, -1, 0, 0, 0, 1.9), q2 = vert(it, 0.88, 1, 0, 0, 0, 1.9);
        I.push(l, q, m, m, q2, l2, l2, q2, vert(it, 1, 0));
      } else I.push(l, q, vert(it, 1, 0));
    }
    if (it.kind === 1) {
      const n = r.petals, s = it.size * (n ? 1 : 1.5);
      if (n) {
        const c = vert(it, 1, 0, 0, 0.004, 0, 0.1);          // en < 0,5: çiçeğin sarı göbeği
        for (let p = 0; p < n; p++) {
          const a = p / n * 6.283, pt = (b, d, y) => vert(it, 1, 0, Math.cos(a + b) * d * s, y * s, Math.sin(a + b) * d * s, 1);
          const u = pt(-0.5, 0.62, 0.16), m = pt(0, 1, 0.3), v = pt(0.5, 0.62, 0.16);
          I.push(c, u, m, c, m, v);
        }
      } else {
        const q = [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([x, z]) => vert(it, 1, 0, x * s, 0.2 * s, z * s, 1));
        I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      }
    } else if (it.kind === 2) {
      const s = it.size, q = [[-1, 0, 0.15], [0, -0.5, 0], [1, 0, 0.35], [0, 0.5, 0.1]].map(([x, z, y]) => vert(it, 0, 0, x * s, y * s, z * s, 1));
      I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
    ends.push(I.length);
  }
  return {
    position: new Float32Array(O), root: new Float32Array(R), rand: new Float32Array(D), size: new Float32Array(S),
    index: new (O.length / 3 > 65535 ? Uint32Array : Uint16Array)(I), ends: new Uint32Array(ends),
  };
}

// ---------------------------------------------------------------- iş parçacığı

/** { dir, mapId, season, first } → mevsimin dizileri; first: mevsimden bağımsız parçalar da istenir */
export async function build({ dir, mapId, season, first }) {
  const pack = await loadPack(`${dir}map_${mapId}.kfp`), map = { meta: pack.meta, H: pack.get('height') };
  const trees = buildTrees(map, await loadPack(`${dir}map_${mapId}_${season}.kfp`), season), ground = await readGround(map, dir, season, trees.list);
  return { season, ground, trees, base: first ? { noise: makeNoise(), leaves: makeLeaves(), rings: RINGS.map(makeRing) } : null };
}

serve(build);
