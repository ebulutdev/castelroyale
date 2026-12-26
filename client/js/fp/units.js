// Komutan gözü: birlikler. Bütün askerler tür başına üç örnekli ağla (yakın, orta, uzak) çizilir; iskelet pozu
// ekran kartında, kemik matris dokusundan (satır = klip karesi, 3 teksel = 3×4 matris) okunur. Uzak ağ ve gölge ağı
// orta ağdan yüklerken sadeleştirilir. Görünürlük cull.js'te. Poz tazeleme hızı uzaklığa bağlıdır (RATE).
//
// Öteki modüllere (ctx.units ya da import units from './units.js'):
//   units.near(x, z, r, out) -> n   out[0..n-1] = r metre içindeki canlı birimler (kendi komutanın hariç), ayırmasız, sırasız.
//   units.get(id) -> kayıt | null      units.screenHead(id) -> { x, y, visible, dist } (tuvale göre CSS pikseli; hep aynı nesne)
// Kayıt (yalnız oku, saklama): { id, kind, owner, rel (0 benim, 1 müttefik, 2 düşman), x, y, z (ayak, m), yaw, vx, vz, speed (m/sn),
//   hp, mhp, r (gövde yarıçapı, m), h (boy, m), state (sunucudaki), atkAt (son vuruşunun indiği an, fp.now),
//   wind (süren hazırlığın boyu, ms; 0 = yok), hitAt (hazırlık sürüyorsa darbenin ineceği an), target (kime vuracağı, birim kimliği) }
import * as THREE from '../../vendor/three.module.js';
import { fp, on } from './state.js';
import { lx2x, ly2z, yawFromFacing, LX, LY } from './coords.js';
import { loadPack, loadTexture } from './pack.js';
import { turn } from './jobs.js';
import { hypot, clamp, clamp01, damp, dampAngle, hash, smoothstep } from './mathpool.js';
import cull, { STRIDE as BOX } from './cull.js';
import { level } from './gore_level.js';
import { patch, BLOB_VERT, BLOB_FRAG, PLATE_VERT, PLATE_FRAG } from './units_mat.js';

const KINDS = ['soldier', 'archer', 'paladin', 'knight', 'commander', 'wolf', 'wolf_alpha'];
const HEIGHT = { soldier: 1.0, archer: 1.0, paladin: 1.08, knight: 1.45, commander: 2.05, wolf: 0.72, wolf_alpha: 0.95 };
const WIDTH = { soldier: 0.34, archer: 0.34, paladin: 0.4, knight: 0.55, commander: 0.75, wolf: 0.45, wolf_alpha: 0.55 };
const F = 16;                 // örnek başına float: [x y z yaw] [A0 A1 tA w] [B0 B1 tB parlama] [r g b kenar]
const CAP = 1024, CAP_LO = 360, CAP_FAR = 480, CAP_HI = 40, CAP_SHADOW = 160, CAP_MARK = 420;
const HI_BUDGET = 26;         // aynı anda en çok bu kadar yakın ayrıntı; aşılırsa yakın mesafesi kendiliğinden kısalır
const STRIDE = 1.5;           // koşuda bacak açısı büyütülür: gerçek hızda adım sıklığı doğal kalsın
const MAX_CADENCE = 4.2;      // çevrim/sn
// At dört ve tırıs klipleri koşudan türetilir: open = bacak açısı katı, air = havada kalma katı, len = bir çevrimde alınan yol (m)
const HORSE = {
  knight: { trot: { open: 0.9, air: 1.1, len: 1.3 }, run: { open: 1.35, air: 1.6, len: 2.4 }, trotFrom: 1.4, runFrom: 4.2 },
  commander: { walk: { open: 1, air: 1, len: 0.81 }, trot: { open: 0.6, air: 1.1, len: 1.7 }, run: { open: 1, air: 1.3, len: 2.9 }, trotFrom: 1.8, runFrom: 5 },
};
const SNAP_MS = 170;          // hazırlıkta silah kalkıp bekler, darbeden bu kadar önce iner
const GUARD_D = 9;            // komutana bu kadar yakın düşman gardını alır (m)
const LEAD_MS = 60;           // ileri kestirim bu kadar geriden gelir: duran birim az taşar
const CORPSE_SEC = 4.2, SINK_SEC = 1.3;
// Piyade ölüsü savaş alanında kalır: en çok bu kadar beden (yüksek, orta, düşük, çok düşük kademe), en çok LIE_SEC saniye
const LIE_MAX = [40, 26, 12, 0], LIE_SEC = 60;
const HEAD_R = 0.066, G = 9.81;      // kopan baş (miğferiyle) yarıçapı, m
const ENEMY = 2;
// Poz tazeleme aralığı (sn): 12 m'ye kadar her kare, sonra 30, 15 ve 8 Hz. Biriken süre pozla birlikte işlenir: yaklaşınca sıçramaz
const RATE_D = [12, 35, 70], RATE_T = [0, 1 / 30, 1 / 15, 1 / 8];

// ---------------------------------------------------------------- durum

const defs = {};                   // tür -> { clips, tex, speed, hi, lo, … }
const list = [], free = [];        // birim kayıtları (canlı + düşen), boş kayıtlar
const byId = new Map(), owners = new Map();
let marks = null, plates = null, nameTex = null, nameCtx = null, nameRows = [];
let offs = [], hiScale = 1, packetNo = 0, lastElapsed = 0, lastPacketAt = 0;
const seen = cull.set(CAP), head = new THREE.Vector3();
const color = new THREE.Color();
const screen = { x: 0, y: 0, visible: false, dist: 0 };
let ctxRef = null, lying = 0;      // lying: yerde kalan piyade ölüsü

// Karenin değerleri modül düzeyinde: işlev değiştirgesi olan kesirli sayı (ve Math.hypot) her çağrıda bellek ayırır
let now = 0, dt = 0, shadowEnd = 0, far = 0;

const ground = (x, z) => (ctxRef.ground ? ctxRef.ground.height(x, z) : 0);

// ---------------------------------------------------------------- yükleme

/** Koşu klibinde bacakları kalçadan daha geniş aç, gövdeyi ayaklar yere değecek kadar indir. Yeni adım boyu oranını döner. */
function widenStride(anim, bones, clip, k) {
  const B = bones.length, chains = [];
  for (const [hip, ...rest] of [['hipR', 'knR', 'anR'], ['hipL', 'knL', 'anL'], ['h_fl', 'hk_fl'], ['h_fr', 'hk_fr'], ['h_bl', 'hk_bl'], ['h_br', 'hk_br'], ['w_fl', 'wk_fl'], ['w_fr', 'wk_fr'], ['w_bl', 'wk_bl'], ['w_br', 'wk_br']]) {
    if (bones.includes(hip)) chains.push([hip, ...rest].map((n) => bones.indexOf(n)));
  }
  const at = (f, b) => ((clip.at + f) * B + b) * 12;
  const low = (f) => Math.min(...chains.map((c) => anim[at(f, c.at(-1)) + 7]));
  const reach = (c) => { let a = 9, b = -9; for (let f = 0; f < clip.n; f++) { const z = anim[at(f, c.at(-1)) + 11]; a = Math.min(a, z); b = Math.max(b, z); } return b - a; };
  const lows = Array.from({ length: clip.n }, (_, f) => low(f)), before = chains.reduce((s, c) => s + reach(c), 0);
  for (const c of chains) {
    const ang = Array.from({ length: clip.n }, (_, f) => { const o = at(f, c[0]); return Math.atan2(anim[o + 9], anim[o + 10]); });
    const mean = ang.reduce((s, a) => s + a, 0) / clip.n;
    for (let f = 0; f < clip.n; f++) {
      const d = (ang[f] - mean) * (k - 1), s = Math.sin(d), q = Math.cos(d), h = at(f, c[0]), hy = anim[h + 7], hz = anim[h + 11];
      for (const b of c) {
        const o = at(f, b);
        for (let j = 0; j < 4; j++) {
          const y = anim[o + 4 + j] - (j === 3 ? hy : 0), z = anim[o + 8 + j] - (j === 3 ? hz : 0);
          anim[o + 4 + j] = q * y - s * z + (j === 3 ? hy : 0);
          anim[o + 8 + j] = s * y + q * z + (j === 3 ? hz : 0);
        }
      }
    }
  }
  for (let f = 0; f < clip.n; f++) { const dy = lows[f] - low(f); for (let b = 0; b < B; b++) anim[at(f, b) + 7] += dy; }
  return chains.reduce((s, c) => s + reach(c), 0) / before;
}

const LEGS = ['fl', 'fr', 'bl', 'br'];
/**
 * Dörtnal: bacağın yere bastığı süre k kat kısalır, havadaki süresi uzar; hızlı at adımını sıklaştırmadan daha çok yol alır.
 * Bacaklar ayrı ayrı yeniden zamanlanır, kalçaya bağlı kalır. Dönen: bacak başına basma ortası, yarı süresi (kare) ve toynak ucu (kemikte)
 */
function gallop(pack, kind, anim, bones, clip, k) {
  const B = bones.length, n = clip.n, src = anim.slice(), pos = pack.get(`${kind}.lo.pos`), ext = pack.get(`${kind}.lo.ext`), scale = pack.meta.units[kind].lo.ext / 32767;
  const at = (f, b) => ((clip.at + (f % n + n) % n) * B + b) * 12;
  return LEGS.map((leg) => {
    const hip = bones.indexOf(`h_${leg}`), shin = bones.indexOf(`hk_${leg}`), P = [];
    for (let i = 0; i < pos.length / 3; i++) if (ext[i * 4] === shin) P.push([pos[i * 3] * scale, pos[i * 3 + 1] * scale, pos[i * 3 + 2] * scale]);
    const height = (p, f) => { const o = at(f, shin); return src[o + 4] * p[0] + src[o + 5] * p[1] + src[o + 6] * p[2] + src[o + 7]; };
    // Basma: toynak alçakta ve geriye gidiyor (öne savrulurken de yere yakın geçebilir)
    const depth = (p, f) => { const o = at(f, shin); return src[o + 8] * p[0] + src[o + 9] * p[1] + src[o + 10] * p[2] + src[o + 11]; };
    const y = Array.from({ length: n }, (_, f) => { const p = P.reduce((m, q) => (height(q, f) < height(m, f) ? q : m)); return depth(p, f + 1) > depth(p, f) ? height(p, f) : 9; });
    const low = Math.min(...y), down = (f) => y[(f % n + n) % n] < low + 0.045;
    let a = y.indexOf(low), z = a;
    while (down(a - 1) && z - a < n - 2) a--;
    while (down(z + 1) && z - a < n - 2) z++;
    const mid = (a + z) / 2, half = (z - a + 1) / 2, h = half / k, m = Math.round(mid);
    for (let f = 0; f < n; f++) {
      const rel = f - mid - n * Math.round((f - mid) / n), d = Math.abs(rel);
      const from = mid + Math.sign(rel) * (d <= h ? d * k : half + (d - h) * (n / 2 - half) / (n / 2 - h)), f0 = Math.floor(from), t = from - f0;
      for (const b of [shin, hip]) {
        const o = at(f, b), p = at(f0, b), q = at(f0 + 1, b), H = at(f, hip), h0 = at(f0, hip), h1 = at(f0 + 1, hip);
        for (let j = 0; j < 12; j++) anim[o + j] = src[p + j] * (1 - t) + src[q + j] * t + (j % 4 === 3 ? src[H + j] - src[h0 + j] * (1 - t) - src[h1 + j] * t : 0);
      }
    }
    const tip = P.filter((p) => height(p, m) < y[(m % n + n) % n] + 0.015), c = (j) => tip.reduce((s, p) => s + p[j], 0) / tip.length;
    return { hip, shin, mid, half: h, tip: [c(0), c(1), c(2)] };
  });
}

/** Basan toynak yerde sabit kalır: gövde bir çevrimde len metre ilerlerken toynak aynı hızla geriye gider. Basmayan toynak yerden kesilir (kalça ve diz açısı çözülür) */
function plant(anim, bones, clip, legs, len) {
  const B = bones.length, n = clip.n;
  const turn = (o, a, y0, z0, y1, z1) => {               // kemiği (y0, z0) çevresinde döndür, o noktayı (y1, z1)'e taşı
    const s = Math.sin(a), q = Math.cos(a);
    for (let j = 0; j < 4; j++) {
      const y = anim[o + 4 + j] - (j === 3 ? y0 : 0), z = anim[o + 8 + j] - (j === 3 ? z0 : 0);
      anim[o + 4 + j] = q * y - s * z + (j === 3 ? y1 : 0); anim[o + 8 + j] = s * y + q * z + (j === 3 ? z1 : 0);
    }
  };
  for (const { hip, shin, mid, half, tip } of legs) {
    const at = (f, b) => ((clip.at + (f % n + n) % n) * B + b) * 12;
    const z = (f) => { const o = at(f, shin); return anim[o + 8] * tip[0] + anim[o + 9] * tip[1] + anim[o + 10] * tip[2] + anim[o + 11]; };
    const Z = Array.from({ length: n }, (_, f) => z(f)), zAt = (f) => { const i = Math.floor(f), t = f - i; return Z[(i % n + n) % n] * (1 - t) + Z[((i + 1) % n + n) % n] * t; }, zm = zAt(mid);
    for (let f = 0; f < n; f++) {
      const rel = f - mid - n * Math.round((f - mid) / n), past = Math.abs(rel) - half, end = Math.sign(rel) * half;
      const oh = at(f, hip), ok = at(f, shin), hy = anim[oh + 7], hz = anim[oh + 11], ky = anim[ok + 7], kz = anim[ok + 11];
      const py = anim[ok + 4] * tip[0] + anim[ok + 5] * tip[1] + anim[ok + 6] * tip[2] + ky, pz = Z[f];
      const a = Math.hypot(ky - hy, kz - hz), b = Math.hypot(py - ky, pz - kz);
      const ty = (past <= 0 ? 0 : Math.max(py, 0.075 * Math.min(1, past / 1.5))) - hy;
      const tz = (past <= 0 ? zm + len * rel / n : pz + (zm + len * end / n - zAt(mid + end)) * Math.max(0, 1 - past / 3)) - hz;
      const d = Math.min(a + b - 0.004, Math.hypot(ty, tz)), to = Math.atan2(tz, ty), bend = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
      const side = (ky - hy) * (pz - hz) - (kz - hz) * (py - hy) > 0 ? -1 : 1, ka = to + side * bend;
      const wrap = (q) => q - 2 * Math.PI * Math.round(q / (2 * Math.PI));
      const h1 = wrap(ka - Math.atan2(kz - hz, ky - hy)), ny = Math.cos(ka) * a, nz = Math.sin(ka) * a;
      const s1 = wrap(Math.atan2(Math.sin(to) * d - nz, Math.cos(to) * d - ny) - Math.atan2(pz - kz, py - ky));
      turn(oh, h1, hy, hz, hy, hz);
      const s = Math.sin(h1), q = Math.cos(h1), y = ky - hy, x = kz - hz;
      turn(ok, s1, ky, kz, hy + q * y - s * x, hz + s * y + q * x);
    }
  }
}

/** Örnek verisi: tek iç içe tampon; her karede yalnız kullanılan bölümü yüklenir */
function instanced(geometry, material, cap, floats) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geometry.index;
  for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * floats), floats, 1).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < floats / 4; i++) g.setAttribute(`i${i}`, new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  const range = { start: 0, count: 0 };
  return {
    mesh, data: buf.array, n: 0, cap,
    commit() {
      g.instanceCount = this.n;
      mesh.visible = this.n > 0;
      if (!this.n) return;
      range.count = this.n * floats;
      buf.updateRanges[0] = range;             // addUpdateRange her karede nesne ayırır; three yüklemeden sonra listeyi boşaltır
      buf.needsUpdate = true;
    },
  };
}

/** Ağ dizilerini gölgelendiricinin düzenine paketler. graft: { bone, from, scale }: o kemiğin parçası yakın ağdan alınır */
function unitGeometry(pack, pre, graft) {
  const parts = [{ pre, scale: graft ? graft.scale : 1, keep: (b) => !graft || b !== graft.bone }];
  if (graft) parts.push({ pre: graft.from, scale: 1, keep: (b) => b === graft.bone });
  const P = [], N = [], C = [], I = [];
  let base = 0;
  for (const part of parts) {
    const g = packVerts(pack, part.pre, part.scale), idx = pack.get(`${part.pre}.idx`);
    P.push(g.P); N.push(g.N); C.push(g.C);
    for (let i = 0; i < idx.length; i += 3) if (part.keep(g.P[idx[i] * 4 + 3])) I.push(idx[i] + base, idx[i + 1] + base, idx[i + 2] + base);
    base += g.P.length / 4;
  }
  const join = (l, T) => { const out = new T(base * 4); let o = 0; for (const a of l) { out.set(a, o); o += a.length; } return out; };
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(base > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
  g.setAttribute('aPos', new THREE.BufferAttribute(join(P, Int16Array), 4, true));
  g.setAttribute('aNrm', new THREE.BufferAttribute(join(N, Int8Array), 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(join(C, Uint8Array), 4, true));
  return g;
}

/**
 * Uzak ağ: aynı kemiğin aynı küçük hücreye düşen köşeleri birleşir, çöken üçgenler atılır. Silah ince olduğundan hücresi yarımdır.
 * cell: hücre (m)
 */
function coarse(g, ext, cell, bones) {
  const P = g.attributes.aPos.array, N = g.attributes.aNrm.array, C = g.attributes.aCol.array, idx = g.index.array;
  const thin = /((wr|esya|kalkan)[LR]|^ok|^kiris)$/;      // silah kemikleri
  const cells = new Map(), of = new Int32Array(P.length / 4).fill(-1), sum = [], I = [], seenTri = new Set();
  const clusterOf = (i) => {
    if (of[i] >= 0) return of[i];
    const b = i * 4, name = bones[P[b + 3]] || '', q = ext / 32767 / (thin.test(name) ? cell / 2 : cell);
    const key = `${P[b + 3]}|${Math.floor(P[b] * q)}|${Math.floor(P[b + 1] * q)}|${Math.floor(P[b + 2] * q)}`;
    let c = cells.get(key);
    if (c === undefined) { cells.set(key, (c = sum.length)); sum.push(new Float64Array(12)); }
    const s = sum[c];
    s[0]++; s[1] += P[b]; s[2] += P[b + 1]; s[3] += P[b + 2]; s[4] = P[b + 3];
    s[5] += N[b]; s[6] += N[b + 1]; s[7] += N[b + 2]; s[8] += N[b + 3];
    s[9] += C[b]; s[10] += C[b + 1]; s[11] += C[b + 2];
    return (of[i] = c);
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = clusterOf(idx[i]), b = clusterOf(idx[i + 1]), c = clusterOf(idx[i + 2]);
    if (a === b || b === c || a === c) continue;
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c), key = (lo * 65536 + a + b + c - lo - hi) * 65536 + hi;
    if (seenTri.has(key)) continue;
    seenTri.add(key);
    I.push(a, b, c);
  }
  const n = sum.length, p = new Int16Array(n * 4), m = new Int8Array(n * 4), col = new Uint8Array(n * 4);
  sum.forEach((s, i) => {
    const o = i * 4, l = Math.hypot(s[5], s[6], s[7]);
    for (let j = 0; j < 3; j++) { p[o + j] = s[1 + j] / s[0]; m[o + j] = l > 1 ? s[5 + j] / l * 127 : j === 1 ? 127 : 0; col[o + j] = s[9 + j] / s[0]; }
    p[o + 3] = s[4];
    m[o + 3] = s[8] < 0 ? -100 : 100;        // kumaş mı (eksi işaret): çoğunluk; uzakta pürüz ayrımı görünmez
  });
  const out = new THREE.BufferGeometry();
  out.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1));
  out.setAttribute('aPos', new THREE.BufferAttribute(p, 4, true));
  out.setAttribute('aNrm', new THREE.BufferAttribute(m, 4, true));
  out.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true));
  return out;
}

/** Piyadenin yakın ağı: dört kemik ağırlığı ve doku koordinatı (export_infantry.py) */
function skinGeometry(pack, pre) {
  const g = new THREE.BufferGeometry(), pos = pack.get(`${pre}.pos`), nrm = pack.get(`${pre}.nrm`), n = pos.length / 3, P = new Int16Array(n * 4), N = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { P[i * 4 + j] = pos[i * 3 + j]; N[i * 4 + j] = nrm[i * 3 + j]; }
  g.setIndex(new THREE.BufferAttribute(pack.get(`${pre}.idx`), 1));
  g.setAttribute('aPos', new THREE.BufferAttribute(P, 4, true));
  g.setAttribute('aNrm', new THREE.BufferAttribute(N, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(pack.get(`${pre}.uv`), 2, true));
  g.setAttribute('aBnd', new THREE.BufferAttribute(pack.get(`${pre}.bnd`), 4));
  g.setAttribute('aWgt', new THREE.BufferAttribute(pack.get(`${pre}.wgt`), 4, true));
  return g;
}

async function skinMaps(kind) {
  const [base, team, nrm, orm] = await Promise.all(['base', 'team', 'nrm', 'orm'].map((k) => loadTexture(`assets/fp/unit_${kind}_${k}.webp`)));
  base.colorSpace = THREE.SRGBColorSpace;
  team.format = THREE.RedFormat;
  for (const t of [base, team, nrm, orm]) t.anisotropy = 4;
  return { base, team, nrm, orm };
}

function packVerts(pack, pre, scale) {
  const pos = pack.get(`${pre}.pos`), nrm = pack.get(`${pre}.nrm`), col = pack.get(`${pre}.col`), ext = pack.get(`${pre}.ext`);
  const n = pos.length / 3, P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint8Array(n * 4);
  for (let i = 0, a = 0, b = 0; i < n; i++, a += 3, b += 4) {
    P[b] = pos[a] * scale; P[b + 1] = pos[a + 1] * scale; P[b + 2] = pos[a + 2] * scale; P[b + 3] = ext[b];
    N[b] = nrm[a]; N[b + 1] = nrm[a + 1]; N[b + 2] = nrm[a + 2];
    if (!nrm[a] && !nrm[a + 1] && !nrm[a + 2]) N[b + 1] = 127;     // sıfır normal = NaN renk
    N[b + 3] = Math.max(1, ext[b + 2] >> 1) * (ext[b + 3] > 127 ? -1 : 1);     // pürüz; eksi = takım kumaşı
    C[b] = col[a]; C[b + 1] = col[a + 1]; C[b + 2] = col[a + 2]; C[b + 3] = ext[b + 1];
  }
  return { P, N, C };
}

async function loadKind(kind, root) {
  const pack = await loadPack(`assets/fp/unit_${kind}.kfp`), u = pack.meta.units[kind];
  const B = u.bones.length, H = HORSE[kind], src = pack.get(`${kind}.anim`), rows = u.frames + (H ? u.clips.run.n : 0);
  const anim = new Float32Array(rows * B * 12), clips = { ...u.clips };
  anim.set(src);
  let grow = 1;
  if (H) {                                     // tırıs, koşunun kopyasından; paketin kendi kaydına dokunulmaz
    const R = u.clips.run;
    clips.trot = { ...R, at: u.frames };
    anim.copyWithin(u.frames * B * 12, R.at * B * 12, (R.at + R.n) * B * 12);
    for (const g of ['walk', 'trot', 'run']) {
      if (!H[g]) continue;
      const legs = gallop(pack, kind, anim, u.bones, clips[g], H[g].air);
      widenStride(anim, u.bones, clips[g], H[g].open);
      plant(anim, u.bones, clips[g], legs, H[g].len);
    }
  } else if (!u.skin) grow = widenStride(anim, u.bones, u.clips.run, STRIDE);      // yeni piyadenin koşusu gerçek ölçülüdür
  const tex = new THREE.DataTexture(anim, B * 3, rows, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const def = (defs[kind] = {
    kind, rim: kind.startsWith('wolf') ? -0.4 : -1, clips,   // rim: tüylü ağda kenar parlaması kısık
    tex, h: HEIGHT[kind], w: WIDTH[kind],
    walkLen: u.speed.walk * u.clips.walk.dur, runLen: H ? H.run.len : u.speed.run * grow * u.clips.run.dur,    // bir çevrimde alınan yol, m
    trotLen: H ? H.trot.len : 0, trotFrom: H ? H.trotFrom : 0, runFrom: H ? H.runFrom : u.speed.walk * 1.25,
    guard: kind.startsWith('wolf') ? false : true,
    skin: u.skin ? { head: u.head, neck: u.neck, headAt: u.headAt } : null, maps: null, anim, bones: u.bones.length, neckB: u.bones.indexOf('neck'),
  });
  if (def.skin) def.maps = await skinMaps(kind);
  if (u.runFrom) def.runFrom = u.runFrom;
  for (const lod of ['hi', 'lo']) {
    await turn();                              // ağ işleri ayrı karelere: hazırlık kuşbakışını takmasın
    // Komutanın uzak ağında mızrak sapı kaybolmuş: mızrak yakın ağdan gelir
    const graft = kind === 'commander' && lod === 'lo' ? { bone: u.bones.indexOf('r_wrR'), from: 'commander.hi', scale: u.lo.ext / u.hi.ext } : null;
    const ext = graft ? u.hi.ext : u[lod].ext;
    const near = def.skin && lod === 'hi', M = def.maps;
    const mat = near
      ? patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: M.base, normalMap: M.nrm, roughnessMap: M.orm, metalnessMap: M.orm, aoMap: M.orm }), tex, ext, true, { ...def.skin, maps: M })
      : patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), tex, ext, true, def.skin);
    const geo = near ? skinGeometry(pack, `${kind}.hi`) : unitGeometry(pack, `${kind}.${lod}`, graft);
    const add = (id, g, cap) => {
      const m = (def[id] = instanced(g, mat, cap, F));
      m.mesh.name = `birlik ${kind} ${id}`;
      m.mesh.receiveShadow = true;
      root.add(m.mesh);
      return m;
    };
    add(lod, geo, lod === 'hi' ? CAP_HI : CAP_LO);
    if (lod === 'hi') continue;
    await turn();
    add('far', coarse(geo, ext, 0.085 * def.h, u.bones), CAP_FAR);
    await turn();
    // Gölge: bütün ayrıntı kademeleri için tür başına tek, sade çizim. Ana geçişte örneği 0'dır, yalnız gölge geçişinde çizilir
    const sh = add('shade', coarse(geo, ext, 0.05 * def.h, u.bones), CAP_SHADOW);
    sh.mesh.castShadow = true; sh.mesh.receiveShadow = false;
    sh.mesh.customDepthMaterial = shadeMaterial(tex, ext, def.skin);
    sh.mesh.onBeforeShadow = () => { sh.mesh.geometry.instanceCount = sh.n || 1; };           // n = 0: ısıtma çizimi
    sh.mesh.onAfterShadow = () => { sh.mesh.geometry.instanceCount = 0; };
  }
}

/** Gölge ağı hafifçe içe çekilir (sade yüz, asıl yüzün önüne taşıp leke yapmasın); i2.w: uzakta gölge yere yatıp daireye karışır */
function shadeMaterial(tex, ext, skin) {
  const m = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), tex, ext, false, skin), base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    base(s);
    s.vertexShader = s.vertexShader.replace('unitSkin(transformed, uN);', 'unitSkin(transformed, uN); transformed -= uN * 0.018; transformed = mix(i0.xyz, transformed, uCast);');
  };
  m.customProgramCacheKey = () => (skin ? 'fpUnitShadeFoot' : 'fpUnitShade');
  return m;
}

// ---------------------------------------------------------------- birim kaydı

function makeRec() {
  return {
    id: 0, kind: '', owner: '', rel: 0, x: 0, y: 0, z: 0, yaw: 0, lift: 0, vx: 0, vz: 0, speed: 0, hp: 1, mhp: 1, r: 0, h: 1, state: '', atkAt: 0,
    def: null, own: null, seen: 0, rnd: 0, top: 9,                                    // top: inanılır en yüksek hız, m/sn
    sx: 0, sz: 0, sYaw: 0, tvx: 0, tvz: 0, at: 0, ex: 0, ez: 0,          // sunucu konumu, hızı, geldiği an; kapatılan konum farkı
    clip: '', phase: 0, A0: 0, A1: 0, tA: 0, B0: 0, B1: 0, tB: 0, w: 0, wk: 0, at01: 0,   // oynayan klip (A) ve sönmekte olan önceki (B)
    ac: null, rate: 0, bc: null, b01: 0, bRate: 0,       // A ve B'nin klipleri, saniyede aldıkları yol: geçişte önceki klip de oynamayı sürdürür
    acc: 0, step: 0, was: 0, snap: true, gx: 0, gz: 0, gy: 0, slope: 0,              // son pozdan beri geçen süre; hemen poz iste; zeminin son okunduğu yer
    wind: 0, target: 0, dir: 1, hitAt: -1e9, hurtAt: 0, stunAt: 0, cd: 900, striking: false, hurt: 0, skill: 0, prep: 0, prepAt: 0, flash: 0, hpGhost: 1, barT: 0,
    dead: false, deadAt: 0, kx: 0, kz: 0, lod: 1, dist: 0, show: false, cast: 0,          // lod: 2 yakın, 1 orta, 0 uzak; cast: gölge 0..1
    goneAt: 0, lies: false, fall: 'death',          // bedenin gömülüp biteceği an; yerde kalanlardan mı; düşüş klibi
    cut: false, rest: false, hd: new Float32Array(13),      // başı koptu mu; baş durdu mu; başın yeri, hızı, dönüşü (kuaterniyon), dönme hızı
  };
}

function spawnRec(u) {
  const r = free.pop() || makeRec(), def = defs[u.t], st = ctxRef.store.unitStats?.[u.t];
  r.id = u.id; r.kind = u.t; r.def = def; r.rnd = hash(u.id);
  r.h = def.h; r.r = (st?.rad ?? 7) / 11.4;
  r.cd = (st?.atkCd ?? 0.9) * 1200;            // gerçek aralık tik yuvarlamasıyla uzar; strike() tam değeri öğrenir
  r.top = (st?.speed ?? 56) / LY * (u.t === 'commander' ? 1.7 : 1.2);
  r.x = r.sx = lx2x(u.x); r.z = r.sz = ly2z(u.y); r.yaw = r.sYaw = yawFromFacing(u.fx, u.fy);
  r.vx = r.vz = r.tvx = r.tvz = r.speed = r.ex = r.ez = 0;
  if (u.s === 'walk' || u.s === 'run') { r.tvx = u.fx * (st?.speed ?? 56) / LX; r.tvz = u.fy * (st?.speed ?? 56) / LY; }
  r.hurtAt = r.stunAt = 0;
  r.wind = r.target = 0; r.dir = 1;
  r.clip = ''; r.w = 0; r.phase = r.rnd; r.hitAt = r.atkAt = -1e9; r.striking = r.dead = false; r.state = '';
  r.hurt = r.skill = r.prep = r.flash = r.barT = 0; r.lod = 1; r.dist = 0; r.show = false;
  r.cut = r.lies = false; r.fall = 'death';
  r.ac = r.bc = null; r.acc = r.rnd * RATE_T[3]; r.snap = true;                              // pozlar aynı kareye yığılmasın
  r.hpGhost = u.mhp > 0 ? u.hp / u.mhp : 1;
  r.y = r.gy = ground(r.x, r.z); r.gx = r.x; r.gz = r.z; r.slope = r.lift = 0;
  list.push(r);
  byId.set(u.id, r);
  return r;
}

/** Yerdeki (kx, kz) yönünde savrularak düşer; güç 0 ise olduğu yere yıkılır. cut: baş koptu (sunucu karar verir) */
function die(r, kx, kz, power, cut) {
  if (r.dead) return;
  const d = hypot(kx, kz), foot = r.def.skin !== null, C = r.def.clips;
  r.dead = r.snap = true; r.deadAt = fp.now;
  r.cut = foot && !!cut && level() === 2;
  if (r.cut) power *= 0.35;                             // başı kopan beden savrulmaz, olduğu yere çöker
  r.kx = d > 0.01 ? kx / d * power : 0; r.kz = d > 0.01 ? kz / d * power : 0;
  r.sx = r.x; r.sz = r.z; r.ex = r.ez = 0;
  r.fall = C.death2 && (r.cut || power <= 0) ? 'death2' : 'death';
  if (power > 0 && !r.cut) r.sYaw = Math.atan2(r.kx, r.kz);     // darbenin geldiği yöne dönük savrulur
  r.flash = Math.max(r.flash, power > 0 ? 0.8 : 0.3);
  r.lies = foot && level() > 0 && lieMax() > 0;
  r.goneAt = r.deadAt + (r.lies ? LIE_SEC : CORPSE_SEC) * 1000;
  if (r.lies && ++lying > lieMax()) thin();
  if (r.cut) behead(r, d > 0.01 ? kx / d : Math.sin(r.yaw), d > 0.01 ? kz / d : Math.cos(r.yaw));
}

const lieMax = () => { const q = ctxRef.quality; return LIE_MAX[q.min ? 3 : q.tier === 'eco' ? 2 : q.tier === 'balanced' ? 1 : 0]; };

/** Yerdeki ölüler sınırı aştı: en eskisi toprağa karışır */
function thin() {
  let old = null;
  for (let i = 0; i < list.length; i++) { const r = list[i]; if (r.dead && r.lies && r.goneAt - now > SINK_SEC * 1000 && (!old || r.deadAt < old.deadAt)) old = r; }
  if (old) { old.lies = false; lying--; old.goneAt = Math.min(old.goneAt, Math.max(now, old.deadAt + 2500) + SINK_SEC * 1000); }
}

/** Boynun dünyadaki yeri ve ekseni: iskeletin o anki pozundan (gölgelendiriciyle aynı hesap). out: [x, y, z, yukarı x, y, z] */
function neckAt(r, out) {
  const D = r.def, a = D.anim, p = D.skin?.neck;
  if (!p || !r.ac) return false;
  const o = (Math.max(0, r.A0) * D.bones + D.neckB) * 12, q = (Math.max(0, r.A1) * D.bones + D.neckB) * 12, t = r.tA, s = Math.sin(r.yaw), k = Math.cos(r.yaw);
  const e = (i) => a[o + i] * (1 - t) + a[q + i] * t;
  const x = e(0) * p[0] + e(1) * p[1] + e(2) * p[2] + e(3), y = e(4) * p[0] + e(5) * p[1] + e(6) * p[2] + e(7), z = e(8) * p[0] + e(9) * p[1] + e(10) * p[2] + e(11);
  out[0] = r.x + k * x + s * z; out[1] = r.y + y; out[2] = r.z + k * z - s * x;
  out[3] = k * e(1) + s * e(9); out[4] = e(5); out[5] = k * e(9) - s * e(1);
  return true;
}

/** Baş, darbenin gittiği yana döne döne uçar; boyundan kan fışkırır (gore.js) */
const neck = new Float32Array(6);
function behead(r, dx, dz) {
  const h = r.hd, s = Math.sin(r.yaw / 2), a = r.rnd * 6.28, v = 0.8 + 0.7 * r.rnd;
  if (!neckAt(r, neck)) { neck[0] = r.x; neck[1] = r.y + r.def.skin.neck[1]; neck[2] = r.z; }
  h[0] = neck[0]; h[1] = neck[1] + 0.09; h[2] = neck[2];
  h[3] = dx * v + Math.cos(a) * 0.3; h[4] = 1.5 + 0.8 * r.rnd; h[5] = dz * v + Math.sin(a) * 0.3;
  h[6] = 0; h[7] = s; h[8] = 0; h[9] = Math.cos(r.yaw / 2);
  h[10] = dz * 9 + Math.cos(a) * 3; h[11] = (r.rnd - 0.5) * 8; h[12] = -dx * 9 + Math.sin(a) * 3;
  r.rest = false;
  ctxRef.gore?.open(r, dx, dz);
}

/** Küre gibi seker, yuvarlanır, sürtünmeyle durur */
function rollHead(r) {
  const h = r.hd, n = Math.min(4, Math.ceil(dt / 0.008)), e = dt / n;
  for (let i = 0; i < n; i++) {
    h[4] -= G * e; h[0] += h[3] * e; h[1] += h[4] * e; h[2] += h[5] * e;
    const w = hypot(h[10], h[11], h[12]), y = ground(h[0], h[2]) + HEAD_R;
    if (w > 1e-4) {                                    // dönüşü ilerlet
      const c = Math.cos(w * e / 2), s = Math.sin(w * e / 2) / w, ax = h[10] * s, ay = h[11] * s, az = h[12] * s, x = h[6], q = h[7], z = h[8], u = h[9];
      h[6] = c * x + ax * u + ay * z - az * q; h[7] = c * q + ay * u + az * x - ax * z; h[8] = c * z + az * u + ax * q - ay * x; h[9] = c * u - ax * x - ay * q - az * z;
    }
    if (h[1] > y) continue;
    h[1] = y;
    if (h[4] < 0) h[4] = h[4] < -0.35 ? -0.34 * h[4] : 0;
    const f = Math.min(1, 28 * e), k = Math.exp(-2.6 * e);
    h[10] += (h[5] / HEAD_R - h[10]) * f; h[11] -= h[11] * f; h[12] += (-h[3] / HEAD_R - h[12]) * f;
    h[3] *= k; h[5] *= k;
    if (Math.abs(h[3]) + Math.abs(h[5]) < 0.06 && h[4] === 0) { h[3] = h[5] = 0; r.rest = true; break; }
  }
  const l = 1 / Math.sqrt(h[6] * h[6] + h[7] * h[7] + h[8] * h[8] + h[9] * h[9]);
  h[6] *= l; h[7] *= l; h[8] *= l; h[9] *= l;
}

function owner(id) {
  let o = owners.get(id);
  if (!o) owners.set(id, (o = { r: 0.3, g: 0.3, b: 0.3, rel: ENEMY, row: -1, css: '', team: null }));
  return o;
}

/** Sahip renkleri, dost/düşman ilişkisi ve komutan adları; yalnız değişince iş yapar */
function syncOwners(st, store) {
  const mine = st.players[store.myPlayerId]?.teamId;
  let dirty = false, row = 0;
  for (const id in st.players) {
    const p = st.players[id], o = owner(id);
    if (o.css !== p.color) { o.css = p.color; color.set(p.color); o.r = color.r; o.g = color.g; o.b = color.b; dirty = true; }
    o.rel = id === store.myPlayerId ? 0 : p.teamId && p.teamId === mine ? 1 : ENEMY;
    o.row = row < 8 ? row : -1;
    if (nameRows[row] !== p.nickname) { nameRows[row] = p.nickname; dirty = true; }
    row++;
  }
  if (!dirty) return;
  const g = nameCtx;
  g.clearRect(0, 0, 512, 512);
  g.font = '600 38px Cinzel, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const id in st.players) {
    const o = owners.get(id);
    if (o.row < 0) continue;
    const y = o.row * 64 + 32, name = st.players[id].nickname || '', w = Math.min(420, g.measureText(name).width);
    g.fillStyle = 'rgba(8,11,16,.62)';
    g.beginPath(); g.roundRect(256 - w / 2 - 34, y - 26, w + 60, 52, 10); g.fill();
    g.fillStyle = o.css; g.fillRect(256 - w / 2 - 34, y - 26, 9, 52);
    g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 5;
    g.strokeText(name, 260, y + 1, 420);
    g.fillStyle = '#fff3d6'; g.fillText(name, 260, y + 1, 420);
  }
  nameTex.needsUpdate = true;
}

// ---------------------------------------------------------------- sunucu paketi ve olaylar

function onState(st, ctx) {
  const store = ctx.store, now = performance.now();
  syncOwners(st, store);
  packetNo++;
  // Paketler arası gerçek süre: oyun saati farkı / hız çarpanı (varış zamanı titrer, buna güvenilmez)
  const span = clamp((st.elapsed - lastElapsed) / (store.timeScale || 1), 0.05, 0.5), fresh = st.elapsed > lastElapsed && now - lastPacketAt < 1500;
  const still = st.elapsed === lastElapsed;
  lastElapsed = st.elapsed; lastPacketAt = now;
  for (let i = 0; i < st.units.length; i++) {
    const u = st.units[i];
    if (!defs[u.t] || (u.t === 'commander' && u.o === store.myPlayerId)) continue;
    let r = byId.get(u.id);
    const isNew = !r;
    if (isNew) r = spawnRec(u);
    r.seen = packetNo;
    if (r.dead) {                                     // öldü sandık ama sunucuda yaşıyor
      if (fp.now - r.deadAt < 700) continue;
      r.dead = r.cut = false; r.clip = '';
      if (r.lies) { r.lies = false; lying--; }
    }
    const own = owner(u.o);
    r.owner = u.o; r.own = own; r.rel = own.rel;
    if (u.hp < r.hp && !isNew) { r.barT = 4; if (r.flash < 0.35) r.flash = 0.35; }
    r.hp = u.hp; r.mhp = u.mhp;
    const x = lx2x(u.x), z = ly2z(u.y);
    if (!isNew && !still) {
      const moving = fresh && u.s !== 'idle' && u.s !== 'trapped';
      let vx = moving ? (x - r.sx) / span : 0, vz = moving ? (z - r.sz) / span : 0;
      const over = hypot(vx, vz) / r.top;                    // kalabalık itmesi hız sayılmaz, fark olarak yumuşakça erir
      if (over > 1) { vx /= over; vz /= over; }
      if (hypot(x - r.sx, z - r.sz) > 5 + 9 * span) { r.x = x; r.z = z; r.ex = r.ez = 0; r.gx = 1e9; }     // ışınlandı
      r.sx = x; r.sz = z; r.at = now;
      // Yeni kestirim şu an görünen yerden başlar: fark kısa sürede erir, sıçrama olmaz
      r.tvx = vx; r.tvz = vz;
      r.ex = r.x - (x - vx * LEAD_MS / 1000); r.ez = r.z - (z - vz * LEAD_MS / 1000);
    } else if (isNew) r.at = now;
    r.sYaw = yawFromFacing(u.fx, u.fy);
    if (u.s !== r.state) {
      if (u.s === 'hurt') r.hurtAt = now;
      const stun = r.state === 'hurt' && now - r.hurtAt > 450;      // sersemlikten kalktı: sunucu da hazırlık payı verir (recover)
      if (stun) r.stunAt = now;
      if (u.s === 'attack' && !r.wind && (stun || now - r.hitAt > r.cd * 1.6)) r.hitAt = now - r.cd + strikeLead(r);      // vuruştan önce silahını kaldırır
      if (u.s === 'hurt' && r.hurt <= 0 && now - r.hitAt > r.cd * 1.2) startHurt(r);
      r.state = u.s; r.snap = true;
    }
  }
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.seen === packetNo || r.seen < 0) continue;
    r.seen = -packetNo;                                // pakette yok: öldü; olay gelirse savrulma yönü ondan alınır
    byId.delete(r.id);
  }
}

const strikeLead = (r) => { const a = r.def.clips.attack; return Math.min(a.dur * 1000, r.cd) * a.hit; };
function startHurt(r) { r.snap = true; r.hurt = r.def.clips.hurt.dur * 1.35; }

/** Ölen paketten düştüğü için byId'de yoktur */
function fallen(id) {
  for (let i = 0; i < list.length; i++) if (list[i].id === id && !list[i].dead) return list[i];
  return null;
}

function strike(r) {
  const now = performance.now(), since = now - r.hitAt, gap = now - r.atkAt;
  if (r.stunAt < r.atkAt && gap > r.cd * 0.6 && gap < r.cd * 1.6 && gap > 300) r.cd += (gap - r.cd) * 0.5;     // gerçek vuruş aralığı (tik yuvarlaması, nara)
  // Hazırlığı bildirilen darbe zaten zamanında indi; hazırlıksız yakalandıysa silah 60 ms'de iner
  if (!r.wind || since < 0 || since > 180) r.hitAt = now + (r.striking || Math.abs(since) < 120 ? 0 : 60);
  r.atkAt = now; r.snap = true;
}

function onEvent(ev) {
  let r;
  switch (ev.type) {
    case 'windup':                                        // sunucu darbenin ineceği anı önceden bildirir (fp_crowd.js)
      if (!(r = byId.get(ev.unitId))) break;
      r.target = ev.targetId; r.snap = true;
      if (ev.ms > 0) { r.wind = ev.ms; r.hitAt = performance.now() + ev.ms; r.hurt = 0; }
      else if (r.wind) { r.wind = 0; r.hitAt = -1e9; }
      break;
    case 'parry':                                         // savuşturulan silahı geri savrulur
      if (!(r = byId.get(ev.attackerId)) || r.dead) break;
      r.wind = 0; r.hitAt = -1e9; startHurt(r);
      r.ex += Math.sin(r.yaw) * 0.22; r.ez += Math.cos(r.yaw) * 0.22;
      break;
    case 'melee': r = byId.get(ev.a); if (r && r.kind === ev.kind) strike(r); break;
    case 'proj': if (ev.kind === 'arrow' && (r = byId.get(ev.a)) && r.kind === 'archer') strike(r); break;
    case 'death':
      if ((r = fallen(ev.id))) die(r, (ev.kx || 0) / LX, (ev.ky || 0) / LY, ev.kx || ev.ky ? 1.5 : 0, ev.cut);
      break;
    case 'fpSwing': if ((r = byId.get(ev.unitId))) strike(r); break;
    // Komutan yeteneğinin hazırlığı: klip vuruş anına (ev.ms) oturur; vuruş olayı darbe karesine getirir, kesilince bırakır
    case 'cast':
      if (!(r = byId.get(ev.unitId)) || r.dead || !r.def.clips.skill) break;
      r.prep = Math.max(60, ev.ms || 0); r.prepAt = performance.now(); r.skill = r.def.clips.skill.dur; r.wind = 0; r.snap = true;
      break;
    case 'castEnd':
      if ((r = byId.get(ev.unitId)) && r.prep) { r.prep = r.skill = 0; r.snap = true; }
      break;
    case 'quake': case 'spear': case 'banner': case 'doom':
      if (!(r = byId.get(ev.unitId)) || r.dead || !r.def.clips.skill) break;
      r.prep = 0; r.skill = r.def.clips.skill.dur * (1 - r.def.clips.skill.hit); r.snap = true;
      break;
    case 'warcry': case 'shieldwall': case 'rally':
      for (let i = 0; i < list.length; i++) if (list[i].kind === 'commander' && list[i].owner === ev.ownerId && !list[i].dead) list[i].skill = list[i].def.clips.skill.dur;
      break;
  }
}

/** Komutanın kendi vuruşu: paket beklemeden tepki */
function onHit(h) {
  if (h.kind !== 'u') return;
  const r = byId.get(h.id);
  if (!r || r.dead) return;
  const dx = r.x - fp.p.x, dz = r.z - fp.p.z, d = hypot(dx, dz) || 1;
  r.hp = Math.max(0, r.hp - (h.dmg || 0));
  r.barT = 4; r.flash = 1;
  if (h.kill) { die(r, dx, dz, h.heavy ? 2.6 : 1.7, h.cut); return; }
  startHurt(r);
  const k = (h.heavy ? 0.5 : 0.28) / d;             // geri sendeler, sonra yerini alır
  r.ex += dx * k; r.ez += dz * k;
}

// ---------------------------------------------------------------- kare

const GAIT = { walk: true, trot: true, run: true };
const FAST = 14;               // acil geçişte süren geçişin bitirilme hızı, 1/sn

/** Ekrandaki poz sönmeye başlar (B), yenisi üstüne biner */
function fadeFrom(r, blendSec) {
  r.bc = r.ac; r.b01 = r.at01; r.bRate = r.rate; r.B0 = r.A0; r.B1 = r.A1; r.tB = r.tA;
  r.w = 1; r.wk = 1 / blendSec;
}

/**
 * Klip değiştir; önceki klip sönerken oynamayı sürdürür. Dönen false: önceki geçiş daha bitmedi, şimdiki klip oynasın (keepClip).
 * Yarıda kesilen geçiş poz sıçratır; o yüzden beklenir, acilse (vuruş, yara, ölüm) süren geçiş en çok ~60 ms'de bitirilir.
 */
function setClip(r, name, blendSec, urgent) {
  if (r.clip === name) return true;
  if (r.clip && r.ac) {
    if (r.w > 0.15) { if (urgent && r.wk < FAST) r.wk = FAST; return false; }
    r.at01 = r.was;                                     // sönen klip kaldığı yerden sürer
    fadeFrom(r, blendSec);
  } else r.w = 0;
  if (!(GAIT[name] && GAIT[r.clip])) r.phase = name === 'idle' || GAIT[name] ? r.rnd : 0;
  r.clip = name; r.ac = null;
  return true;
}

function keepClip(r) {
  r.at01 = r.was + r.rate * r.step;
  if (r.clip === 'idle' || GAIT[r.clip]) r.phase = r.at01;
  else if (r.at01 > 1) r.at01 = 1;                      // tek atımlık hareket başa sarmasın
  const rate = r.rate;
  setFrames(r, r.ac);
  r.rate = rate;
}

/** r.at01 (klip içindeki yer, 0..1) -> doku satırları. Kare n'den sonra döngüde 0'a, tek atımlıkta sona bağlanır */
function setFrames(r, clip) {
  const phase = r.at01, step = r.step;
  // Aynı klipte ileri geri atlama (darbe beklenenden erken indi, üst üste yara): kısa geçişle örtülür
  if (r.ac === clip && !clip.loop && r.w < 0.15 && Math.abs(phase - r.was) > 0.18) { r.at01 = r.was; r.rate = 0; fadeFrom(r, 0.08); r.at01 = phase; }
  r.rate = r.ac === clip && step > 0 ? (phase - r.was) / step : 0;
  r.ac = clip;
  let f = clip.loop ? (phase - Math.floor(phase)) * clip.n : clamp01(phase) * (clip.n - 1);
  if (f >= clip.n) f = 0;
  const i = Math.floor(f);
  r.A0 = clip.at + i;
  r.A1 = clip.at + (i + 1 < clip.n ? i + 1 : clip.loop ? 0 : i);
  r.tA = f - i;
}

/** Sönen klip kendi hızıyla sürer */
function fadeOld(r) {
  const step = r.step;
  r.w = Math.max(0, r.w - step * r.wk);
  const clip = r.bc;
  if (r.w === 0 || !clip || r.bRate === 0) return;
  const phase = (r.b01 += r.bRate * step);
  let f = clip.loop ? (phase - Math.floor(phase)) * clip.n : clamp01(phase) * (clip.n - 1);
  if (f >= clip.n) f = 0;
  const i = Math.floor(f);
  r.B0 = clip.at + i;
  r.B1 = clip.at + (i + 1 < clip.n ? i + 1 : clip.loop ? 0 : i);
  r.tB = f - i;
}

/** Birikmiş süre (r.acc) kadar ilerletir: uzaktakiler seyrek poz değiştirir */
function animate(r) {
  const D = r.def, C = D.clips, step = r.acc;
  r.step = step; r.was = r.at01; r.acc = 0; r.snap = false;      // kayıtta: kesirli değiştirge her çağrıda bellek ayırır
  if (r.w > 0) fadeOld(r);
  if (r.dead) { if (!setClip(r, r.fall, 0.09, true)) { keepClip(r); return; } r.at01 = (now - r.deadAt) / 1000 / C[r.fall].dur; setFrames(r, C[r.fall]); return; }
  if (r.hurt > 0) {
    r.hurt -= step;
    if (!setClip(r, 'hurt', 0.06, true)) { keepClip(r); return; }
    r.at01 = 1 - r.hurt / (C.hurt.dur * 1.35);
    setFrames(r, C.hurt);
    return;
  }
  if (r.prep > 0) {                                       // hazırlık: gerilir, son anda iner
    const q = clamp01((now - r.prepAt) / r.prep), K = C.skill;
    if (!setClip(r, 'skill', 0.12, true)) { keepClip(r); return; }
    r.at01 = K.hit * (q < 0.8 ? 0.72 * (1 - (1 - q / 0.8) ** 2) : 0.72 + 0.28 * ((q - 0.8) / 0.2) ** 2);
    if (now - r.prepAt > r.prep + 400) r.prep = 0;       // vuruş olayı gelmedi
    r.skill = K.dur * (1 - r.at01);
    setFrames(r, K);
    return;
  }
  if (r.skill > 0) { r.skill -= step; if (!setClip(r, 'skill', 0.12, true)) { keepClip(r); return; } r.at01 = 1 - r.skill / C.skill.dur; setFrames(r, C.skill); return; }

  // Vuruş çevrimi: darbe karesi olay anına, sonraki hazırlık bir sonraki darbeye oturur; arada gardını tutar
  const a = C.attack, dur = Math.min(a.dur * 1000, r.cd);
  let s = now - r.hitAt;
  if (r.wind > 0) {
    // Okunur hazırlık: silah kalkar, tepede bekler, son anda iner; darbe karesi sunucunun vurduğu ana oturur
    if (s < 0) {
      r.striking = true;
      if (!setClip(r, 'attack', 0.12, true)) { keepClip(r); return; }
      const top = a.hit * 0.62;
      if (s > -SNAP_MS) { const q = 1 + s / SNAP_MS; r.at01 = top + (a.hit - top) * q * q; }
      else { const q = clamp01((r.wind + s) / (r.wind - SNAP_MS + 1) * 1.5); r.at01 = top * q * (2 - q); }
      setFrames(r, a);
      return;
    }
    if (s >= (1 - a.hit) * dur) r.wind = 0;
  }
  if (r.state === 'attack' && s > r.cd * 1.4) { r.hitAt += r.cd; s -= r.cd; }
  const follow = s < (1 - a.hit) * dur, ready = r.state === 'attack' && r.cd - s < a.hit * dur;
  r.striking = follow || ready;
  if (r.striking || (r.state === 'attack' && r.speed < 0.8)) {
    if (!setClip(r, 'attack', 0.1, true)) { keepClip(r); return; }
    r.at01 = follow ? Math.max(0, a.hit + s / dur) : ready ? Math.min(1, a.hit - (r.cd - s) / dur) : 0;      // darbe gecikirse gardında bekler, başa sarmaz
    setFrames(r, a);
    return;
  }
  if (r.speed > (r.clip === 'idle' ? 0.45 : 0.25)) {
    const gait = r.speed > D.runFrom * (r.clip === 'run' ? 0.85 : 1) ? 'run' : D.trotLen && r.speed > D.trotFrom * (r.clip === 'trot' ? 0.85 : 1) ? 'trot' : 'walk';
    if (!setClip(r, gait, 0.18)) { keepClip(r); return; }
    // Yana adımda yön ileri geri titremesin: ancak belirgin geri (ya da ileri) gidişte değişir
    const ahead = -r.vx * Math.sin(r.yaw) - r.vz * Math.cos(r.yaw);
    if (Math.abs(ahead) > r.speed * 0.35) r.dir = ahead < 0 ? -1 : 1;
    r.phase += r.dir * Math.min(MAX_CADENCE, r.speed / (gait === 'run' ? D.runLen : gait === 'trot' ? D.trotLen : D.walkLen)) * step;      // adım, gerçekten alınan yola bağlı
    r.at01 = r.phase;
    setFrames(r, C[gait]);
    return;
  }
  // Komutanın karşısında sıra bekleyen düşman kılıcını indirmez: gardında hafifçe salınır
  if (D.guard && r.rel === ENEMY && r.dist < GUARD_D && r.state === 'idle') {
    if (!setClip(r, 'attack', 0.2)) { keepClip(r); return; }
    r.at01 = 0.035 + 0.035 * Math.sin(now * 0.0024 + r.rnd * 6.3);
    setFrames(r, a);
    return;
  }
  const idle = r.state === 'idle2' && C.idle2 ? 'idle2' : r.state === 'trapped' ? 'hurt' : 'idle';
  if (!setClip(r, idle, 0.22)) { keepClip(r); return; }
  r.phase += step / C[idle].dur * (0.9 + 0.2 * r.rnd);
  r.at01 = idle === 'hurt' ? 0.5 + 0.5 * Math.sin(now * 0.012 + r.rnd * 6) : r.phase;
  setFrames(r, C[idle]);
}

function move(r) {
  if (r.dead) {
    const t = (now - r.deadAt) / 1000, e = 1 - Math.exp(-t * 5);
    r.x = r.sx + r.kx * e; r.z = r.sz + r.kz * e;
    const hop = Math.abs(r.kx) + Math.abs(r.kz) > 0 && t < 0.4 ? Math.sin(t / 0.4 * Math.PI) * 0.22 : 0;
    r.lift = hop - Math.max(0, SINK_SEC - (r.goneAt - now) / 1000) / SINK_SEC * 0.7;
    r.yaw = dampAngle(r.yaw, r.sYaw, 14, dt);
    r.speed = 0;
    if (r.cut && !r.rest) rollHead(r);
    return;
  }
  const t = Math.min(0.32, (now - r.at) / 1000 - LEAD_MS / 1000), ox = r.x, oz = r.z, e = hypot(r.ex, r.ez);
  // Kalan fark üstel erir; büyük farkta hızı sınırlı (kayar gibi atılmasın)
  const k = e > 0.001 ? 1 - Math.min(1 - Math.exp(-9 * dt), Math.max(5, e * 3) * dt / e) : 0;
  r.ex *= k; r.ez *= k;
  r.x = r.sx + r.tvx * t + r.ex; r.z = r.sz + r.tvz * t + r.ez;
  if (dt > 0) {
    const f = 1 - Math.exp(-14 * dt);
    r.vx += ((r.x - ox) / dt - r.vx) * f; r.vz += ((r.z - oz) / dt - r.vz) * f;
    r.speed = hypot(r.vx, r.vz);
  }
  r.yaw = dampAngle(r.yaw, r.sYaw, 11, dt);
}

function write(r, set) {
  const o = set.n * F, a = set.data, c = r.own;
  a[o] = r.x; a[o + 1] = r.y; a[o + 2] = r.z; a[o + 3] = r.yaw;
  a[o + 4] = r.A0; a[o + 5] = r.A1; a[o + 6] = r.dist > 60 ? 0 : r.tA; a[o + 7] = r.w * r.w * (3 - 2 * r.w);
  a[o + 8] = r.B0; a[o + 9] = r.B1; a[o + 10] = r.tB; a[o + 11] = set === r.def.shade ? r.cast - (r.cut ? 2 : 0) : (r.cut ? 514 : 2) + Math.floor(r.rnd * 250) + 0.99 * r.flash * r.flash;   // 2 + örnek tohumu (0..250) + darbe parlaması: units_mat.js ayırır
  a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = r.dead ? 0 : r.rel === ENEMY ? r.def.rim : 0.55;
  set.n++;
}

/** Kopan baş: aynı ağın yalnız baş köşeleri (units_mat.js), ayrı çizim çağrısı açmaz */
function writeHead(r, set) {
  if (set.n >= set.cap) return;
  const o = set.n * F, a = set.data, h = r.hd, c = r.own;
  a[o] = h[0]; a[o + 1] = h[1] + Math.min(0, r.lift); a[o + 2] = h[2]; a[o + 3] = 0;
  a[o + 4] = h[6]; a[o + 5] = h[7]; a[o + 6] = h[8]; a[o + 7] = h[9];
  a[o + 8] = a[o + 9] = a[o + 10] = 0; a[o + 11] = set === r.def.shade ? r.cast - 4 : 1026 + Math.floor(r.rnd * 250);
  a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = 0;
  set.n++;
}

function mark(r) {
  if (marks.n === marks.cap || !r.show) return;
  const sink = r.dead ? clamp01((r.goneAt - now) / 1000 / SINK_SEC) * (r.lies ? 0.6 : 1) : 1;
  const o = marks.n++ * 8, a = marks.data;
  a[o] = r.x; a[o + 1] = r.y + 0.035 + r.dist * 0.0012; a[o + 2] = r.z; a[o + 3] = r.def.w * 1.35;
  a[o + 4] = 0.01; a[o + 5] = 0.012; a[o + 6] = 0.02;
  a[o + 7] = (0.62 - 0.3 * r.cast) * sink * (1 - smoothstep(far * 0.7, far, r.dist));
}

/** Levhanın yeri ve boyu; değer ve renkleri çağıran doldurur (kesirli değiştirge bellek ayırır). Dönen: dizideki yeri, doluysa -1 */
const WIDE = [0.27, 0.07, 0.55, 1.2], TALL = [0.026, 0.06, 0.034, 0.15], RISE = [0.2, 0.28, 0.2, 0.2], TYPE = [0, 1, 0, 2];      // can, flama, komutan canı, ad
function plate(size, r) {
  if (plates.n === plates.cap) return -1;
  const o = plates.n++ * 12, d = plates.data;
  d[o] = r.x; d[o + 1] = r.y + r.h + RISE[size]; d[o + 2] = r.z; d[o + 3] = TYPE[size];
  d[o + 4] = WIDE[size]; d[o + 5] = TALL[size];
  return o;
}

function label(r) {
  if (r.barT > 0) r.barT -= dt;
  const hp = clamp01(r.hp / r.mhp);
  r.hpGhost = r.hpGhost < hp ? hp : damp(r.hpGhost, hp, 3.5, dt);
  const hero = r.kind === 'commander', foe = r.rel === ENEMY, d = r.dist;
  // Can çubuğu: yaralı ya da az önce vurulmuş yakındakiler; komutanlarda hep
  let bar = 1 - smoothstep(hero ? 38 : foe ? 15 : 9, hero ? 46 : foe ? 19 : 12, d);
  if (!hero && r.barT <= 0) bar *= hp < 0.995 ? 0.75 : 0;
  const a = plates.data;
  if (bar > 0.02) {
    const o = plate(hero ? 2 : 0, r);
    if (o >= 0) { a[o + 6] = hp; a[o + 7] = r.hpGhost; a[o + 8] = foe ? 0.62 : 0.07; a[o + 9] = foe ? 0.035 : 0.36; a[o + 10] = foe ? 0.02 : 0.11; a[o + 11] = bar; }
  }
  if (hero && bar > 0.02 && r.own.row >= 0) {
    const o = plate(3, r);
    if (o >= 0) { a[o + 6] = r.own.row; a[o + 7] = 0; a[o + 8] = a[o + 9] = a[o + 10] = 1; a[o + 11] = bar; }
  }
  // Silahını kaldıran düşman: kısa kehribar ok, darbeye dek dolar (kalabalıkta kimin vuracağı seçilsin)
  if (r.wind > 0 && foe && now < r.hitAt && r.target === fp.heroId) {
    const o = plate(1, r), q = 1 - (r.hitAt - now) / r.wind;
    if (o >= 0) {
      a[o + 1] += 0.1; a[o + 4] *= 1.25 + 0.35 * q; a[o + 5] *= 1.25 + 0.35 * q; a[o + 6] = a[o + 7] = 0;
      a[o + 8] = 1; a[o + 9] = 0.42 - 0.3 * q; a[o + 10] = 0.03; a[o + 11] = Math.min(1, q * 5);
    }
    return;
  }
  // Can çubuğu görünmeyen düşmanın üstünde küçük kızıl flama: hangi kümenin düşman olduğu bir bakışta okunur
  if (foe && !hero) {
    const m = (1 - clamp01(bar * 2)) * (1 - smoothstep(70, 95, d));
    if (m > 0.02) {
      const o = plate(1, r);
      if (o >= 0) { a[o + 6] = a[o + 7] = 0; a[o + 8] = 0.95; a[o + 9] = 0.05; a[o + 10] = 0.02; a[o + 11] = m * 0.85; }
    }
  }
}

function update(ctx) {
  const Q = ctx.quality;
  now = fp.now; dt = fp.dt;
  shadowEnd = Q.shadows ? Q.shadowDist : 0;
  far = Q.drawDist;
  const near = Q.unitHiDist * hiScale, box = seen.data;
  marks.n = plates.n = 0;

  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (r.seen < 0 && !r.dead) die(r, 0, 0, 0, false);         // ölüm olayı gelmedi (olay sınırı, elenme): sessizce düşer
    if (r.dead && now > r.goneAt) {
      if (r.lies) { r.lies = false; lying--; }
      if (byId.get(r.id) === r) byId.delete(r.id);
      list[i] = list[list.length - 1]; list.pop();
      free.push(r);
      continue;
    }
    if (r.flash > 0) r.flash = Math.max(0, r.flash - dt * 6);
    move(r);
  }
  const n = Math.min(list.length, CAP);
  for (let i = 0; i < n; i++) {
    const r = list[i], o = i * BOX;
    // Zemin 2,5 cm'de (uzakta 10 ve 30 cm'de) bir okunur, arası son eğimle sürer; köprü ve buz için arada bir yine tazelenir
    const mx = r.x - r.gx, mz = r.z - r.gz, tol = r.show ? (r.dist < 12 ? 0.025 : r.dist < 35 ? 0.1 : 0.3) : 1;
    let went = Math.sqrt(mx * mx + mz * mz);
    if (went > tol || (fp.frame + r.id & 63) === 0) {
      const y = ground(r.x, r.z);
      r.slope = went > 0.01 && went < 0.6 ? clamp((y - r.gy) / went, -1, 1) : 0;
      r.gx = r.x; r.gz = r.z; r.gy = y; went = 0;
    }
    r.y = r.gy + r.slope * went + r.lift;
    box[o] = r.x; box[o + 1] = r.y + 0.7; box[o + 2] = r.z;
    box[o + 3] = r.dist < 35 ? 3.2 : 1.6;                // yakındakinin gölgesi kadraja girebilir
    box[o + 4] = r.y + r.h + 0.45; box[o + 5] = 0.6 + r.def.w; box[o + 6] = 1;       // örtme: silah ve can çubuğu payıyla
  }
  cull.test(ctx, seen, n, far);

  let hi = 0;
  for (let k = 0; k < KINDS.length; k++) { const D = defs[KINDS[k]]; if (D) D.hi.n = D.lo.n = D.far.n = D.shade.n = 0; }
  for (let i = 0; i < n; i++) {
    const r = list[i], d = (r.dist = seen.dist[i]), was = r.show;
    r.show = seen.vis[i] === 1;
    r.acc += dt;
    if (r.show && (r.snap || !was || r.acc >= RATE_T[d < RATE_D[0] ? 0 : d < RATE_D[1] ? 1 : d < RATE_D[2] ? 2 : 3] - 0.004) || r.acc > RATE_T[3]) animate(r);
    if (!r.show) continue;
    const D = r.def, hero = r.kind === 'commander';
    r.lod = d < near * (r.lod === 2 ? 1.1 : 1) * (hero || r.dead ? 0.6 : 1) && hi < CAP_HI ? 2 : d > Q.unitFarDist * (r.lod === 0 ? 0.92 : 1) * (hero ? 1.6 : 1) ? 0 : 1;
    if (r.lod === 2) hi++;
    const s = r.lod === 2 ? D.hi : r.lod === 1 ? D.lo : D.far;
    // Gerçek gölge sınıra yaklaşırken yere yatar, yer dairesi koyulaşır: kademe geçişi görünmez
    r.cast = d < shadowEnd ? 1 - smoothstep(shadowEnd * 0.72, shadowEnd, d) : 0;
    if (s.n < s.cap) write(r, s);
    if (r.cast > 0.02 && D.shade.n < CAP_SHADOW) write(r, D.shade);
    if (r.cut) { writeHead(r, s); if (r.cast > 0.02) writeHead(r, D.shade); }
    mark(r);
    if (!r.dead) label(r);
  }
  hiScale = clamp(hiScale + (hi > HI_BUDGET ? -0.02 : 0.004), 0.35, 1);

  for (let k = 0; k < KINDS.length; k++) {
    const D = defs[KINDS[k]];
    if (!D) continue;
    D.hi.commit(); D.lo.commit(); D.far.commit(); D.shade.commit();
    D.shade.mesh.geometry.instanceCount = 0;
  }
  marks.commit(); plates.commit();
}

// ---------------------------------------------------------------- modül

const units = {
  name: 'units',

  async init(ctx) {
    ctxRef = ctx;
    ctx.units = units;
    await Promise.all(KINDS.map((k) => loadKind(k, ctx.root)));

    const flat = new THREE.BufferGeometry();
    flat.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    flat.setIndex([0, 1, 2, 0, 2, 3]);
    marks = instanced(flat, new THREE.ShaderMaterial({ vertexShader: BLOB_VERT, fragmentShader: BLOB_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), CAP_MARK, 8);
    marks.mesh.name = 'birlik gölgeleri'; marks.mesh.renderOrder = 1;

    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    nameCtx = cv.getContext('2d');
    nameTex = new THREE.CanvasTexture(cv);
    nameTex.flipY = false; nameTex.premultiplyAlpha = true;
    nameRows = [];
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    plates = instanced(quad, new THREE.ShaderMaterial({ vertexShader: PLATE_VERT, fragmentShader: PLATE_FRAG, uniforms: { names: { value: nameTex } }, transparent: true, depthWrite: false }), CAP_MARK, 12);
    plates.mesh.name = 'birlik levhaları'; plates.mesh.renderOrder = 20;
    ctx.root.add(marks.mesh, plates.mesh);
  },

  enter() {
    clearUnits();
    offs = [on('event', onEvent), on('hit', onHit)];
  },

  onState,
  update,

  exit() {
    for (const off of offs) off();
    offs = [];
  },

  dispose(ctx) {
    this.exit();
    clearUnits();
    owners.clear();
    for (const k in defs) {
      const D = defs[k];
      D.tex.dispose();
      for (const m in D.maps) D.maps[m].dispose();
      for (const s of [D.hi, D.lo, D.far, D.shade]) { s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh.customDepthMaterial?.dispose(); s.mesh.removeFromParent(); }
      delete defs[k];
    }
    for (const s of [marks, plates]) { s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh.removeFromParent(); }
    nameTex.dispose();
    marks = plates = nameTex = nameCtx = null;
    free.length = 0;
    cull.release();
    if (ctx.units === units) ctx.units = null;
  },

  near(x, z, r, out) {
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (u.dead || u.seen < 0) continue;
      const dx = u.x - x, dz = u.z - z;
      if (dx * dx + dz * dz <= r * r) out[n++] = u;
    }
    out.length = n;
    return n;
  },

  get(id) { const r = byId.get(id); return r && !r.dead ? r : null; },
  neckAt,

  screenHead(id) {
    const r = byId.get(id), cam = ctxRef.camera, el = ctxRef.canvas;
    screen.visible = false;
    if (!r || r.dead) return screen;
    head.set(r.x, r.y + r.h + 0.15, r.z);
    screen.dist = head.distanceTo(cam.position);
    head.project(cam);
    screen.x = (head.x * 0.5 + 0.5) * el.clientWidth; screen.y = (0.5 - head.y * 0.5) * el.clientHeight;
    screen.visible = head.z < 1 && Math.abs(head.x) < 1 && Math.abs(head.y) < 1;
    return screen;
  },

  /** Denetim için: çizilen birim sayıları */
  stats() {
    let hi = 0, lo = 0, uzak = 0, golge = 0;
    for (const k in defs) { hi += defs[k].hi.n; lo += defs[k].lo.n; uzak += defs[k].far.n; golge += defs[k].shade.n; }
    return { units: list.length, hi, lo, far: uzak, shade: golge, lying, plates: plates.n, hiScale, hidden: seen.hidden };
  },
};

function clearUnits() {
  for (let i = 0; i < list.length; i++) free.push(list[i]);
  list.length = lying = 0;
  byId.clear();
  lastElapsed = 0;
}

export default units;
