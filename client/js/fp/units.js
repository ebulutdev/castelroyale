// Komutan gözü: birlikler. Bütün askerler tür başına üç örnekli ağla (yakın, orta, uzak) çizilir; iskelet pozu
// ekran kartında, kemik matris dokusundan (satır = klip karesi, 3 teksel = 3×4 matris) okunur. Orta, uzak ve gölge ağları
// pakettedir: art/fp/birlik_uzak.py onları yakın ağdan türetir, aynı dokuyu giyerler (kurtta köşe rengi).
// Görünürlük cull.js'te. Poz tazeleme hızı uzaklığa bağlıdır (RATE).
//
// Hareket: kalkış ve duruş klipleri gerçekten alınan yolla ilerler (basan ayağın yolu klipten okunur: adimlar), yürüyüş evresi, bekleyiş ve duran
// askerin yönü birliğin ritmine uyar (../ritim.js), gövdenin yatması, bakışı ve darbe sarsıntısı kareye eklenir (ekler → i4). Paketinde start,
// stop, attackrun, block, hurt2, trot bulunmayan tür bunlarsız oynar. Ayak basışı ve savrulan silah ctx.vfx'e bildirilir (adim, savur).
//
// Öteki modüllere (ctx.units ya da import units from './units.js'):
//   units.near(x, z, r, out) -> n   out[0..n-1] = r metre içindeki canlı birimler (kendi komutanın hariç), ayırmasız, sırasız.
//   units.get(id) -> kayıt | null      units.screenHead(id) -> { x, y, visible, dist } (tuvale göre CSS pikseli; hep aynı nesne)
// Kayıt (yalnız oku, saklama): { id, kind, owner, rel (0 benim, 1 müttefik, 2 düşman), x, y, z (ayak, m), yaw (görünen yön), vx, vz, speed (m/sn),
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
import { ritimKur } from '../ritim.js';
import { patch, BLOB_VERT, BLOB_FRAG, PLATE_VERT, PLATE_FRAG, clothTone } from './units_mat.js';

const KINDS = ['soldier', 'archer', 'paladin', 'knight', 'commander', 'wolf', 'wolf_alpha'];
const HEIGHT = { soldier: 1.0, archer: 1.0, paladin: 1.08, knight: 1.45, commander: 2.05, wolf: 0.72, wolf_alpha: 0.95 };
const WIDTH = { soldier: 0.34, archer: 0.34, paladin: 0.4, knight: 0.55, commander: 0.75, wolf: 0.45, wolf_alpha: 0.55 };
const F = 20;                 // örnek başına float: [x y z yaw] [A0 A1 tA w] [B0 B1 tB parlama] [r g b kenar] [öne yatma, yana yatma, bakış, sarsıntı]
const CAP = 1024, CAP_LO = 360, CAP_FAR = 480, CAP_HI = 96, CAP_SHADOW = 160, CAP_MARK = 420;
// Aynı anda en çok bu kadar yakın ayrıntı (ekran kartının kademesine göre); aşılırsa yakın mesafesi kendiliğinden kısalır. EN: kesin sınır
const HI_BUDGET = { high: 64 }, HI_BUDGET_ALT = 26, HI_EN_ALT = 40;
const STRIDE = 1.5;           // koşuda bacak açısı büyütülür: gerçek hızda adım sıklığı doğal kalsın
const MAX_CADENCE = 4.2;      // çevrim/sn
const SNAP_MS = 170;          // hazırlıkta silah kalkıp bekler, darbeden bu kadar önce iner
const GUARD_D = 9;            // komutana bu kadar yakın düşman gardını alır (m)
const CHARGE_D = 16;          // koşan düşman bu yakınlıkta silahını kaldırır (m)
const EVRE_HIZ = 2.6;          // ritmin adım düzeltmesi (%6) göz bakışında bu kadar güçlü: kalabalıkta hızlar oynak
const ADIM_MS = 350;          // yürü, tempo, koş: art arda en erken bu kadar sonra değişir (hız dalgalanınca titremesin)
const KALK_SN = 0.24;         // kalkışta hızlanma süresi
const TUTUN = 0.3, TUTUN_YAKIN = 0.08;      // yerinde vuran asker sunucudaki yerinden bu kadar (m) uzaklaşmadan ayağını kaldırmaz; ikincisi komutanın dibindeki düşman
const LEAD_MS = 60;           // ileri kestirim bu kadar geriden gelir: duran birim az taşar
const CORPSE_SEC = 4.2, SINK_SEC = 1.3;
// Piyade ölüsü savaş alanında kalır: en çok bu kadar beden (yüksek, orta, düşük, çok düşük kademe), en çok LIE_SEC saniye
const LIE_MAX = [40, 26, 12, 0], LIE_SEC = 60;
const HEAD_R = 0.066, G = 9.81;      // kopan baş (miğferiyle) yarıçapı, m
const ENEMY = 2;
// Poz tazeleme aralığı (sn): 12 m'ye kadar her kare, sonra 30, 15 ve 8 Hz. Biriken süre pozla birlikte işlenir: yaklaşınca sıçramaz.
// En yüksek kademede sınırlar açılır. LERP_D: iki klip karesinin arası bu uzaklığa kadar yumuşatılır (m)
const RATE_D = [12, 35, 70], RATE_D_HI = [45, 90, 140], RATE_T = [0, 1 / 30, 1 / 15, 1 / 8], LERP_D = 60, LERP_D_HI = 170;
const EK_D = 34, EK_D_HI = 60;       // gövde ekleri (i4) bu uzaklıkta söner, m
const ADIM_D = 25, SAVUR_D = 18;     // efekt kancalarının uzaklığı, m
const NARA_SN = 0.9, BAK_MS = 6500, CESIT_MS = 11000;       // naranın birlikte yayılma süresi; bakınma ve bekleyiş çeşidi dilimleri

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
let now = 0, dt = 0, shadowEnd = 0, far = 0, lerpD = LERP_D, ekD = EK_D, rateD = RATE_D;
const ritim = ritimKur();
let ritimAt = 0;
const uc6 = new Float32Array(6);                 // savrulan silahın dibi ve ucu (ctx.vfx.savur)
const Y = new Float32Array(6);                   // bu karenin yay katsayıları: yatma ve bakış için [f, ww, det]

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

/** Dinlenme pozundaki noktalar: tabanlar (yerdeki köşelerin kemik başına ortası; [kemik, x, y, z, sağ mı]) ve silahın dibi, ucu */
function noktalar(pack, kind, u) {
  const pos = pack.get(`${kind}.lo.pos`), bnd = pack.get(`${kind}.lo.bnd`) || pack.get(`${kind}.lo.ext`), k = u.lo.ext / 32767, n = pos.length / 3, S = new Map(), silah = u.bones.indexOf('esyaR');
  const at = u.bones.includes('at'), taban = [], uc = [0, 0, 0], el = [0, 0, 0];
  let lo = 9, m = 0, uz = 0;
  for (let i = 0; i < n; i++) lo = Math.min(lo, pos[i * 3 + 1] * k);
  for (let i = 0; i < n; i++) {
    const b = bnd[i * 4], x = pos[i * 3] * k, y = pos[i * 3 + 1] * k, z = pos[i * 3 + 2] * k;
    if (b === silah && z > 0) { el[0] += x; el[1] += y; el[2] += z; m++; }       // kabza elin hemen gerisindedir
    if (y > lo + 0.05 || (at && !/^[fh][ht][LR]$/.test(u.bones[b]))) continue;       // atlıda yalnız toynaklar
    let s = S.get(b);
    if (!s) S.set(b, (s = [0, 0, 0, 0]));
    s[0]++; s[1] += x; s[2] += y; s[3] += z;
  }
  for (const [b, s] of S) if (s[0] > 12) taban.push([b, s[1] / s[0], s[2] / s[0], s[3] / s[0], s[1] > 0 ? 1 : 0]);
  if (silah < 0 || !m || kind === 'archer') return { taban, silah: null };
  for (let j = 0; j < 3; j++) el[j] /= m;
  for (let i = 0; i < n; i++) if (bnd[i * 4] === silah) { const d = Math.hypot(pos[i * 3] * k - el[0], pos[i * 3 + 1] * k - el[1], pos[i * 3 + 2] * k - el[2]); if (d > uz) { uz = d; for (let j = 0; j < 3; j++) uc[j] = pos[i * 3 + j] * k; } }
  return { taban, silah: { b: silah, uz, dip: el.map((v, j) => v + (uc[j] - v) * 0.3), uc } };
}

/** Klibe yazar: adimYol (kareler arasında basan ayağın geriye aldığı yol, çevrim başına m) ve ayağın yere değdiği yerler (basU 0..1, basA 0 sol 1 sağ) */
function adimlar(anim, B, clip, taban) {
  const n = clip.n, S = taban.length, son = clip.loop ? n : n - 1, y = [], z = [], yol = new Float32Array(n), basU = [], basA = [];
  for (let f = 0; f < n; f++) for (let j = 0; j < S; j++) {
    const o = ((clip.at + f) * B + taban[j][0]) * 12, [, a, b, c] = taban[j];
    y.push(anim[o + 4] * a + anim[o + 5] * b + anim[o + 6] * c + anim[o + 7]); z.push(anim[o + 8] * a + anim[o + 9] * b + anim[o + 10] * c + anim[o + 11]);
  }
  let once = 0;
  for (let f = 0; f < son; f++) {
    const g = (f + 1) % n;
    let lo = 9, v = 0;
    for (let j = 0; j < S; j++) { const h = Math.max(y[f * S + j], y[g * S + j]); if (h < lo) { lo = h; v = (z[g * S + j] - z[f * S + j]) * son; } }
    if (lo < 0.05) once = Math.max(0, v);              // hiçbir ayak basmıyorsa (koşuda uçuş) hız sürer
    yol[f] = once;
  }
  if (!clip.loop) yol[n - 1] = once;
  if (clip.yol > 0) { let t = 0; for (let f = 0; f < son; f++) t += yol[f] / son; if (t > 0.05) for (let f = 0; f < n; f++) yol[f] *= clamp(clip.yol / t, 0.8, 1.8); }      // paketin bildirdiği ilerleme (art/gorsel/klipler.py)
  for (let yan = 0; yan < 2; yan++) for (let grup = 0; grup < 2; grup++) {          // grup: atta ve kurtta ön ve arka ayak
    const J = taban.map((t, j) => j).filter((j) => taban[j][4] === yan && (taban[j][3] > 0.12 ? 1 : 0) === grup);
    if (!J.length) continue;
    const h = Array.from({ length: n }, (_, f) => Math.min(...J.map((j) => y[f * S + j]))), lo = Math.min(...h), hi = Math.max(...h), esik = lo + 0.004 + (hi - lo) * 0.16;
    if (hi - lo < 0.02) continue;
    for (let f = clip.loop ? 0 : 1, hava = 9; f < n; f++) {
      if (h[f] > esik) { hava++; continue; }
      if (h[(f + n - 1) % n] > esik && hava > 1) { basU.push(f / son); basA.push(yan); }
      hava = 0;
    }
  }
  clip.adimYol = yol; clip.basU = Float32Array.from(basU); clip.basA = Uint8Array.from(basA);
}

/** Duruş klibinin her karesinden sona kalan yol, m: sunucu askeri bir anda durdurur, ekranda alacağı yol kısadır; klip hep o yola uyan karesindedir */
function kalanYol(c) {
  const k = new Float32Array(c.n);
  for (let f = c.n - 2; f >= 0; f--) k[f] = k[f + 1] + c.adimYol[f] / (c.n - 1);
  return k;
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

/** Dokusuz ağ (kurdun orta, uzak ve gölge ağı): renk köşeden, köşe başına tek kemik */
function unitGeometry(pack, pre) {
  const { P, N, C } = packVerts(pack, pre), g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(pack.get(`${pre}.idx`), 1));
  g.setAttribute('aPos', new THREE.BufferAttribute(P, 4, true));
  g.setAttribute('aNrm', new THREE.BufferAttribute(N, 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true));
  return g;
}

/**
 * Pakette uzak ve gölge ağı yoksa (eski paket) orta ağdan türetilir: aynı kemiğin aynı küçük hücreye düşen köşeleri birleşir, çöken üçgenler atılır. Silah ince olduğundan hücresi yarımdır.
 * cell: hücre (m)
 */
function coarse(g, ext, cell, bones) {
  const P = g.attributes.aPos.array, N = g.attributes.aNrm.array, C = g.attributes.aCol.array, idx = g.index.array;
  const thin = /((wr|esya|kalkan)[LR]|^ok|^kiris)$/;      // silah kemikleri
  const cells = new Map(), of = new Int32Array(P.length / 4).fill(-1), sum = [], I = [], seenTri = new Set();
  const clusterOf = (i) => {
    if (of[i] >= 0) return of[i];
    const b = i * 4, name = bones[P[b + 3] & 255] || '', q = ext / 32767 / (thin.test(name) ? cell / 2 : cell);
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

/** Dokulu ağ: dört kemik ağırlığı ve doku koordinatı (export_infantry.py). aNrm.w: atın don rengini alma payı */
function skinGeometry(pack, pre) {
  const g = new THREE.BufferGeometry(), pos = pack.get(`${pre}.pos`), nrm = pack.get(`${pre}.nrm`), n = pos.length / 3, P = new Int16Array(n * 4), N = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { P[i * 4 + j] = pos[i * 3 + j]; N[i * 4 + j] = nrm[i * 3 + j]; }
  const don = pack.get(`${pre}.don`), kod = pack.get(`${pre}.kod`);       // kod: zırh çeşidi
  if (don) for (let i = 0; i < n; i++) N[i * 4 + 3] = don[i];
  if (kod) for (let i = 0; i < n; i++) P[i * 4 + 3] = kod[i] << 8;
  g.setIndex(new THREE.BufferAttribute(pack.get(`${pre}.idx`), 1));
  g.setAttribute('aPos', new THREE.BufferAttribute(P, 4, true));
  g.setAttribute('aNrm', new THREE.BufferAttribute(N, 4, true));
  const uv = pack.get(`${pre}.uv`);                 // gölge ağında yoktur
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('aBnd', new THREE.BufferAttribute(pack.get(`${pre}.bnd`), 4));
  g.setAttribute('aWgt', new THREE.BufferAttribute(pack.get(`${pre}.wgt`), 4, true));
  return g;
}

async function skinMaps(kind, gTier) {
  const [base, team, nrm, orm] = await Promise.all(['base', 'team', 'nrm', 'orm'].map((k) => loadTexture(`assets/fp/unit_${kind}_${k}.webp`, gTier)));
  base.colorSpace = THREE.SRGBColorSpace;
  team.format = THREE.RedFormat;
  for (const t of [base, team, nrm, orm]) t.anisotropy = 4;
  return { base, team, nrm, orm };
}

function packVerts(pack, pre) {
  const pos = pack.get(`${pre}.pos`), nrm = pack.get(`${pre}.nrm`), col = pack.get(`${pre}.col`), ext = pack.get(`${pre}.ext`), kod = pack.get(`${pre}.kod`);
  const n = pos.length / 3, P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint8Array(n * 4);
  for (let i = 0, a = 0, b = 0; i < n; i++, a += 3, b += 4) {
    P[b] = pos[a]; P[b + 1] = pos[a + 1]; P[b + 2] = pos[a + 2]; P[b + 3] = ext[b] + (kod ? kod[i] << 8 : 0);
    N[b] = nrm[a]; N[b + 1] = nrm[a + 1]; N[b + 2] = nrm[a + 2];
    if (!nrm[a] && !nrm[a + 1] && !nrm[a + 2]) N[b + 1] = 127;     // sıfır normal = NaN renk
    N[b + 3] = Math.max(1, ext[b + 2] >> 1) * (ext[b + 3] > 127 ? -1 : 1);     // pürüz; eksi = takım kumaşı
    C[b] = col[a]; C[b + 1] = col[a + 1]; C[b + 2] = col[a + 2]; C[b + 3] = ext[b + 1];
  }
  return { P, N, C };
}

/** Arma deseninin yeri (units_mat.js uArms): göğüs, at örtüsü ve kalkan */
function armsAt(pack, kind, u) {
  const pos = pack.get(`${kind}.lo.pos`), ext = pack.get(`${kind}.lo.ext`), b = u.bones.indexOf('kalkanL'), k = u.lo.ext / 32767, a = [9, 9, 9], z = [-9, -9, -9];
  for (let i = 0; i < pos.length / 3; i++) if (ext[i * 4] === b) for (let j = 0; j < 3; j++) { const v = pos[i * 3 + j] * k; a[j] = Math.min(a[j], v); z[j] = Math.max(z[j], v); }
  const y = u.neck[1] * 0.83, at = u.bones.indexOf('at');
  return [new THREE.Vector4(y, 6.5, y * 0.83, at < 0 ? 999 : at), z[0] < a[0] ? new THREE.Vector4() : new THREE.Vector4((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, (a[2] + z[2]) / 2, Math.hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]) / 2)];
}

async function loadKind(kind, root) {
  const pack = await loadPack(`assets/fp/unit_${kind}.kfp`), u = pack.meta.units[kind];
  const B = u.bones.length, rows = u.frames, anim = new Float32Array(pack.get(`${kind}.anim`)), clips = u.clips;
  let grow = 1;
  if (!u.skin) grow = widenStride(anim, u.bones, u.clips.run, STRIDE);      // yeni piyadenin koşusu gerçek ölçülüdür
  const { taban, silah } = noktalar(pack, kind, u);
  for (const k of ADIMLI) if (clips[k]) adimlar(anim, B, clips[k], taban);
  const yanEgim = (c) => { let e = 0; if (c) for (let f = 0; f < c.n; f++) e += anim[((c.at + f) * B + Math.max(3, u.bones.indexOf('spine2'))) * 12 + 1]; return e; };      // artı: yarada sağına devrilir
  // Tempo sınırı pakette yoksa hızların ortasıdır; koşu sınırı da tempoya yer açar
  const T = clips.trot && u.speed.trot ? u.speed : null, trotFrom = u.trotFrom || (T ? (T.walk + T.trot) / 2 : 0), runFrom = u.runFrom || u.speed.walk * 1.25;
  const tex = new THREE.DataTexture(anim, B * 3, rows, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const def = (defs[kind] = {
    kind, rim: kind.startsWith('wolf') ? -0.4 : -1, clips,   // rim: tüylü ağda kenar parlaması kısık
    tex, h: HEIGHT[kind], w: WIDTH[kind],
    itil: clips.attack_f ? Object.fromEntries(['attack', 'attack2', 'attack3'].filter((k) => clips[k + '_f']).map((k) => [k, { f: clips[k + '_f'], b: clips[k + '_b'], l: clips[k + '_l'], r: clips[k + '_r'] }])) : null,
    walkLen: u.speed.walk * clips.walk.dur, runLen: u.speed.run * grow * clips.run.dur,    // bir çevrimde alınan yol, m
    trotLen: T ? T.trot * clips.trot.dur : 0, trotFrom, runFrom: T && !u.trotFrom ? Math.max(runFrom, (T.trot + T.run) / 2) : runFrom,
    start: clips.start || null, stop: clips.stop || null, kosar: clips.attackrun || null,       // paketinde yoksa null: eski yol
    durYol: clips.stop ? kalanYol(clips.stop) : null, silah, at: u.bones.includes('at'), hurtSag: yanEgim(clips.hurt) >= yanEgim(clips.hurt2) ? 'hurt' : 'hurt2', hurtSol: yanEgim(clips.hurt) >= yanEgim(clips.hurt2) ? 'hurt2' : 'hurt',
    guard: kind.startsWith('wolf') ? false : true,
    skin: u.skin ? { head: u.head, neck: u.neck, headAt: u.headAt, don: kind === 'commander' ? 0.9 : -1, arms: armsAt(pack, kind, u), fur: !!u.fur } : null, foot: !!u.skin && !u.at,     // don: atın rengi (0..1; eksi: birim başına); foot: piyade (başı kopabilir, ölüsü kalır)
    maps: null, anim, bones: u.bones.length, neckB: u.bones.indexOf('neck'),
  });
  for (const k of ['run', 'charge']) if (clips[k]) clips[k].cevrim = def.runLen;
  if (def.trotLen) clips.trot.cevrim = def.trotLen;
  clips.walk.cevrim = def.walkLen;
  if (def.skin) def.maps = await skinMaps(kind, ctxRef.quality.gTier);
  for (const lod of ['hi', 'lo']) {
    await turn();                              // ağ işleri ayrı karelere: hazırlık kuşbakışını takmasın
    const ext = u[lod].ext;
    const M = def.maps, mapped = (id) => !!(M && pack.get(`${kind}.${id}.bnd`)), near = mapped(lod), dress = near ? { ...def.skin, maps: M } : def.skin;
    const mat = near
      ? patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: M.base, normalMap: M.nrm, roughnessMap: M.orm, metalnessMap: M.orm, aoMap: M.orm }), tex, ext, true, dress)
      : patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), tex, ext, true, dress);
    const mesh = (id) => (mapped(id) ? skinGeometry : unitGeometry)(pack, `${kind}.${id}`), geo = mesh(lod);
    const simple = (id, cell) => (pack.get(`${kind}.${id}.idx`) ? mesh(id) : coarse(geo, ext, cell * def.h, u.bones));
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
    add('far', simple('far', 0.085), CAP_FAR);
    await turn();
    // Gölge: bütün ayrıntı kademeleri için tür başına tek, sade çizim. Ana geçişte örneği 0'dır, yalnız gölge geçişinde çizilir
    const sh = add('shade', simple('shade', 0.05), CAP_SHADOW);
    sh.mesh.castShadow = true; sh.mesh.receiveShadow = false;
    ctxRef.son?.gezen.push(sh.mesh);
    sh.mesh.customDepthMaterial = shadeMaterial(tex, ext, dress);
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
  m.customProgramCacheKey = () => (skin?.maps ? 'fpUnitShadeSkin' : skin ? 'fpUnitShadeFoot' : 'fpUnitShade');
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
    atk: 'attack', vur: null, turn: 0, roar: 0, cry: 0, alt: 0, altAt: 0,          // sıradaki vuruş klibi, vuruş sayısı, nara (sn), hücum koşusunun bitişi (ms), bekleyiş çeşidi (sn) ve sıradaki anı (ms)
    dead: false, deadAt: 0, kx: 0, kz: 0, lod: 1, dist: 0, show: false, cast: 0,          // lod: 2 yakın, 1 orta, 0 uzak; cast: gölge 0..1
    goneAt: 0, lies: false, fall: 'death',          // bedenin gömülüp biteceği an; yerde kalanlardan mı; düşüş klibi
    sq: 0, grup: 0, hiz: 0, tempo: 0, adimAt: 0, kalk: -1, adim: '', duvar: false,        // müfreze, birliğin zaman payı (ms), sunucudaki hızı ve adım temposunun hızı (m/sn), yürüyüş türünün değiştiği an, kalkışın kalan süresi (sn; eksi: geride kalan yol kapanıyor), ritme bildirilen adım, kalkan duvarında
    blok: 0, yara: '', kosU: 0, kosE: -1, kosD: 500, vurA: 0, cesit: 0, ritimAd: '', evreD: 0, bekle: 0, dalga: 0, yonF: 0, sn: 0, cs: 1,                     // kalkanla karşılama (sn), yara klibi, koşarken savuruşun giriş yeri, zamanı, süresi (ms) ve bilinen darbeye kalan (ms; 0 yok), bekleyiş dilimi; ritimden okunanlar; yaw'ın sinüsü ve kosinüsü
    it: false, itY: 'f', itW: 0, yay: false,                         // itilirken vuruş: B yuvası adımlı klibin, yönü (f b l r) ve payı
    dX: 0, dZ: 0, dAt: -1e9, bak: 0, goz: 0, vF: 0, yawP: 0,                    // son darbenin itişi ve anı, baktığı birim (-1 komutan) ya da açı, yavaş izlenen ileri hız, önceki karenin yönü
    ek: new Float32Array(8),                                            // gövde ekleri: yatma, hızı, yana, hızı, bakış, hızı, sarsıntı, bakışın hedefi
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
  r.clip = ''; r.w = r.itW = 0; r.it = false; r.phase = r.rnd; r.hitAt = r.atkAt = -1e9; r.striking = r.dead = false; r.state = '';
  r.hurt = r.skill = r.prep = r.flash = r.barT = 0; r.lod = 1; r.dist = 0; r.show = false;
  r.cut = r.lies = false; r.fall = 'death';
  r.turn = Math.floor(r.rnd * 997); r.roar = r.cry = r.alt = 0; r.altAt = 0; nextSwing(r);
  r.ac = r.bc = null; r.acc = r.rnd * RATE_T[3]; r.snap = true;                              // pozlar aynı kareye yığılmasın
  r.hpGhost = u.mhp > 0 ? u.hp / u.mhp : 1;
  r.sq = -1; r.kalk = -1; r.hiz = r.blok = r.bak = r.goz = r.vF = r.cesit = r.yonF = r.evreD = 0; r.bekle = ritim.bekle(r.id); r.dalga = ritim.dalga(r.id); r.yara = r.adim = ''; r.duvar = false; r.kosE = -1; r.dAt = -1e9; r.yawP = r.yaw; r.ek.fill(0);
  r.y = r.gy = ground(r.x, r.z); r.gx = r.x; r.gz = r.z; r.slope = r.lift = 0;
  list.push(r);
  byId.set(u.id, r);
  return r;
}

/** Yerdeki (kx, kz) yönünde savrularak düşer; güç 0 ise olduğu yere yıkılır. cut: baş koptu (sunucu karar verir) */
function die(r, kx, kz, power, cut) {
  if (r.dead) return;
  const d = hypot(kx, kz), foot = r.def.foot, C = r.def.clips;
  r.dead = r.snap = true; r.deadAt = fp.now; r.ek.fill(0); r.adim = '';
  r.cut = foot && !!cut && level() === 2;
  if (r.cut) power *= 0.35;                             // başı kopan beden savrulmaz, olduğu yere çöker
  r.kx = d > 0.01 ? kx / d * power : 0; r.kz = d > 0.01 ? kz / d * power : 0;
  r.sx = r.x; r.sz = r.z; r.ex = r.ez = 0;
  r.fall = C.death2 && (r.cut || power <= 0) ? 'death2' : 'death';
  if (C.death4 && !r.cut) chooseFall(r, power);
  else if (power > 0 && !r.cut) r.sYaw = Math.atan2(r.kx, r.kz);     // darbenin geldiği yöne dönük savrulur
  r.flash = Math.max(r.flash, power > 0 ? 0.8 : 0.3);
  r.lies = foot && level() > 0 && lieMax() > 0;
  r.goneAt = r.deadAt + (r.lies ? LIE_SEC : CORPSE_SEC) * 1000;
  if (r.lies && ++lying > lieMax()) thin();
  if (r.cut) behead(r, d > 0.01 ? kx / d : Math.sin(r.yaw), d > 0.01 ? kz / d : Math.cos(r.yaw));
}

/** Darbe nereden geldiyse oraya düşer: önden sırtüstü, sağa doğru yanına, arkadan yüzüstü. Darbesiz ölüm (ok, ateş) birimden birime değişir */
function chooseFall(r, power) {
  if (power <= 0) { r.fall = r.rnd < 0.45 ? 'death2' : r.rnd < 0.75 ? 'death4' : 'death3'; return; }
  const s = Math.sin(r.yaw), k = Math.cos(r.yaw), ahead = (-s * r.kx - k * r.kz) / power, right = (k * r.kx - s * r.kz) / power;
  if (ahead > 0.55) { r.fall = 'death4'; r.sYaw = Math.atan2(-r.kx, -r.kz); }
  else if (right > 0.45 || (ahead < -0.55 && r.rnd > 0.72)) { r.fall = 'death3'; r.sYaw = Math.atan2(-r.kz, r.kx); }
  else { r.fall = 'death'; r.sYaw = Math.atan2(r.kx, r.kz); }
}

/** Sıradaki vuruş: klipler aynı uzunlukta ve aynı anda iner, sunucunun darbe anı değişmez. Yan yana duranlar farklı sıradan başlar */
const SWINGS = ['attack', 'attack2', 'attack', 'attack3', 'attack2', 'attack3'];
function nextSwing(r) {
  const C = r.def.clips, n = SWINGS[r.turn++ % SWINGS.length];
  r.atk = C[n] ? n : 'attack'; r.vur = C[r.atk];
}

/** Aynı müfreze aynı zaman payını alır: bekleyiş çeşidi ve bakınma birlikte başlar, içinde dalga dalga yayılır */
function grupla(r, sq) {
  let h = sq + 7;
  for (let i = 0; i < r.owner.length; i++) h = Math.imul(h, 31) + r.owner.charCodeAt(i) | 0;
  r.sq = sq; r.grup = Math.floor(hash(h) * 60000);
}

/** Darbenin itişi (yerde birim yön): gövde o yana savrulur, sarsılır; yara klibi yanını buradan seçer */
function darbe(r, dx, dz, guc) {
  const s = Math.sin(r.yaw), k = Math.cos(r.yaw), e = r.ek;
  r.dX = dx; r.dZ = dz; r.dAt = performance.now();
  if (guc > e[6]) e[6] = guc;
  e[1] = clamp(e[1] - (dx * s + dz * k) * guc * 2.2, -3, 3); e[3] = clamp(e[3] + (dx * k - dz * s) * guc * 2.2, -3, 3);
}

/** Yakın dövüş olayı kurbanın kimliğini taşımaz: sunucunun yazdığı yerdeki, saldırandan başkasının birimi */
function kurban(ev, x, z) {
  if (ev.v) return byId.get(ev.v);
  let best = null, bd = 0.8;
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q.dead || q.owner === ev.o) continue;
    const d = Math.abs(q.sx - x) + Math.abs(q.sz - z);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

function vuruldu(ev) {
  const x = lx2x(ev.x1), z = ly2z(ev.y1), dx = x - lx2x(ev.x0), dz = z - ly2z(ev.y0), d = hypot(dx, dz);
  if (Math.abs(x - fp.p.x) + Math.abs(z - fp.p.z) > 60 || d < 0.01) return;
  const q = kurban(ev, x, z);
  if (!q || q.dead) return;
  darbe(q, dx / d, dz / d, ev.hv ? 1 : 0.6);
  if (ev.a != null && !q.bak) q.bak = ev.a;
  if (q.duvar) blokla(q);
}

/** Darbe kalkanda kaldı. Savuruşu ve yarası süren bozulmaz */
function blokla(r) {
  const C = r.def.clips;
  if (!C.block || r.dead || r.striking || r.wind || r.hurt > 0 || r.speed > 0.8) return;
  if (r.blok < C.block.dur * 0.55) { r.blok = C.block.dur; r.snap = true; }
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
  if (!o) owners.set(id, (o = { r: 0.3, g: 0.3, b: 0.3, rel: ENEMY, row: -1, pat: 0, css: '', team: null }));
  return o;
}

/** Sahip renkleri, dost/düşman ilişkisi ve komutan adları; yalnız değişince iş yapar */
function syncOwners(st, store) {
  const mine = st.players[store.myPlayerId]?.teamId;
  let dirty = false, row = 0;
  for (const id in st.players) {
    const p = st.players[id], o = owner(id);
    if (o.css !== p.color) { o.css = p.color; clothTone(color.set(p.color), o); dirty = true; }
    o.rel = id === store.myPlayerId ? 0 : p.teamId && p.teamId === mine ? 1 : ENEMY;
    o.row = row < 8 ? row : -1; o.pat = row & 7;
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
    if (r.sq !== (u.sq || 0)) grupla(r, u.sq || 0);
    if (u.hp < r.hp && !isNew && r.ek[6] < 0.35) r.ek[6] = 0.35;
    r.hp = u.hp; r.mhp = u.mhp;
    if (!!u.sw !== r.duvar) { r.duvar = !!u.sw; if (r.duvar) blokla(r); }           // kalkanlar birlikte kalkar
    const x = lx2x(u.x), z = ly2z(u.y);
    if (!isNew && !still) {
      const moving = fresh && u.s !== 'idle' && u.s !== 'trapped';
      let vx = moving ? (x - r.sx) / span : 0, vz = moving ? (z - r.sz) / span : 0;
      const over = hypot(vx, vz) / r.top;                    // kalabalık itmesi hız sayılmaz, fark olarak yumuşakça erir
      if (over > 1) { vx /= over; vz /= over; }
      if (hypot(x - r.sx, z - r.sz) > 5 + 9 * span) { r.x = x; r.z = z; r.ex = r.ez = 0; r.gx = 1e9; }     // ışınlandı
      r.sx = x; r.sz = z; r.at = now;
      // Kalabalık itişi hızı paketten pakete oynatır: yürüyenin hızı süzülür, adım temposu ve gidiş yönü titremez (fark ex'te erir)
      if (r.hiz > 0.35 && vx * r.tvx + vz * r.tvz > 0) { const q = vx * vx + vz * vz < r.hiz * r.hiz * 0.6 ? 0.75 : 0.35; vx = r.tvx + (vx - r.tvx) * q; vz = r.tvz + (vz - r.tvz) * q; }      // yavaşlayan çabuk izlenir: ileri taşmaz
      // Yeni kestirim şu an görünen yerden başlar: fark kısa sürede erir, sıçrama olmaz
      // Kalkış: görünen asker KALK_SN içinde hızlanır, geride kalan yolu sonra usulca kapatır. Komutanın dibindeki düşman gerçek yerinden şaşmaz
      const hiz = hypot(vx, vz);
      if (r.hiz < 0.35 && hiz > r.def.runFrom * 0.8 && r.speed < 0.8 && r.def.start && !(r.rel === ENEMY && r.dist < GUARD_D)) r.kalk = KALK_SN;
      r.tvx = vx; r.tvz = vz; r.hiz = hiz;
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
function startHurt(r) { r.snap = true; r.yara = ''; r.blok = 0; r.hurt = r.def.clips.hurt.dur * 1.35; }

/** Ölen paketten düştüğü için byId'de yoktur */
function fallen(id) {
  for (let i = 0; i < list.length; i++) if (list[i].id === id && !list[i].dead) return list[i];
  return null;
}

/** Yaranın yanı: darbenin ittiği yana devrilen klip (olay paketten sonra işlendiğinden ilk karede seçilir) */
function yaraSec(r) {
  const D = r.def;
  r.yara = !D.clips.hurt2 ? 'hurt' : now - r.dAt > 500 ? (r.rnd * 97 + r.turn & 1 ? 'hurt' : 'hurt2') : r.dX * Math.cos(r.yaw) - r.dZ * Math.sin(r.yaw) > 0 ? D.hurtSag : D.hurtSol;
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
      if ((r = byId.get(ev.unitId))) blokla(r);
      if (!(r = byId.get(ev.attackerId)) || r.dead) break;
      r.wind = 0; r.hitAt = -1e9; startHurt(r);
      r.ex += Math.sin(r.yaw) * 0.22; r.ez += Math.cos(r.yaw) * 0.22;
      break;
    case 'block': case 'arrowBlock': if ((r = byId.get(ev.unitId))) { blokla(r); if (r.ek[6] < 0.4) r.ek[6] = 0.4; } break;
    case 'melee': r = byId.get(ev.a); if (r && r.kind === ev.kind) strike(r); vuruldu(ev); break;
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
      for (let i = 0; i < list.length; i++) {
        const q = list[i], C = q.def.clips;
        if (q.owner !== ev.ownerId || q.dead) continue;
        if (q.kind === 'commander') q.skill = C.skill.dur;
        else if (C.roar && q.dist < 60 && !(ev.type === 'shieldwall' && C.block)) { q.roar = C.roar.dur + 0.15 + q.dalga * NARA_SN; q.cry = performance.now() + 7000; }      // nara birliğin içinde yayılır, sonra silah havada koşar
      }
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
  darbe(r, dx / d, dz / d, h.heavy ? 1 : 0.75);
  if (h.kill) { die(r, dx, dz, h.heavy ? 2.6 : 1.7, h.cut); return; }
  startHurt(r);
  const k = (h.heavy ? 0.5 : 0.28) / d;             // geri sendeler, sonra yerini alır
  r.ex += dx * k; r.ez += dz * k;
}

// ---------------------------------------------------------------- kare

const GAIT = { walk: true, trot: true, run: true, charge: true }, KOSU = { trot: true, run: true, charge: true }, SAVURUS = { attack: true, attack2: true, attack3: true, attackrun: true };
const ADIMLI = ['walk', 'trot', 'run', 'charge', 'attackrun', 'start', 'stop'];
const BASMA = { walk: 0.3, trot: 0.55, run: 0.8, charge: 0.85, attackrun: 0.9, start: 0.9, stop: 1 };     // ayağın yere vuruş gücü
const FAST = 14;               // acil geçişte süren geçişin bitirilme hızı, 1/sn

const YERINDE = { attack: true, attack2: true, attack3: true };
const tersYumusak = (y) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp01(y)) / 3);          // w²(3 - 2w) = y

/**
 * Yerinde vururken kalabalığın ittiği asker: üst gövdesi aynı vuruşu sürdürür, ayakları itildiği yana adımlar. Adımlı klip (art/gorsel/klip_savas.py → adimda)
 * itis m/sn'lik kaymaya göredir; B yuvasında, gerçek kaymanın ona oranıyla karışır: basan ayak her hızda yerinde kalır.
 */
function itil(r, clip, sure) {
  const Y = r.def.itil?.[r.clip];
  if (!Y || r.w > 0 || r.dist > rateD[2]) return;               // klip geçişi sürüyor: yuva dolu
  const il = -(r.vx * r.sn + r.vz * r.cs), ya = r.vx * r.cs - r.vz * r.sn, k = r.itY;
  const pay = k === 'f' ? il : k === 'b' ? -il : k === 'r' ? ya : -ya, en = Math.max(Math.abs(il), Math.abs(ya));
  let hedef = pay * sure / (Y[k].itis * Y[k].dur * 1000);
  if (pay < en * 0.6) {                                          // itiş yön değiştirdi: önce ayaklar altına toplanır
    hedef = 0;
    if (r.itW < 0.06) { r.itW = 0; r.itY = Math.abs(il) > Math.abs(ya) ? il > 0 ? 'f' : 'b' : ya > 0 ? 'r' : 'l'; }
  }
  r.itW = damp(r.itW, clamp(hedef, 0, 1.2), pay < 0 ? 40 : 18, r.step);
  r.it = r.itW > 0.02;
  if (!r.it) return;
  const o = Y[r.itY].at - clip.at;
  r.B0 = r.A0 + o; r.B1 = r.A1 + o; r.tB = r.tA;
}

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
  if (r.itW > 0 && r.it) {
    if (YERINDE[name] && YERINDE[r.clip] && r.def.itil[name] && (r.was < 0.04 || r.was > 0.96)) { r.clip = name; r.ac = null; return true; }      // bütün vuruşlar aynı gardda başlar ve biter: adım bölünmez
    r.it = false; r.w = tersYumusak(r.itW); r.wk = urgent ? FAST : 8;         // adımlı bacaklar önce yerinde vuruşa söner
    r.bc = r.def.itil[r.clip]?.[r.itY] || null; r.b01 = r.was; r.bRate = r.rate; r.itW = 0;
  }
  if (r.clip && r.ac) {
    if (r.w > 0.15) { if (urgent && r.wk < FAST) r.wk = FAST; return false; }
    r.at01 = r.was;                                     // sönen klip kaldığı yerden sürer
    fadeFrom(r, blendSec);
  } else r.w = 0;
  // Bütün birlik aynı evreden kalkar, bekleyişe klibin başından döner: aradaki küçük farkı ritim kapatır. Koşarken savuruş koşunun bir çevrimidir
  if (GAIT[name]) { if (r.clip === 'attackrun') r.phase = r.at01; else if (!GAIT[r.clip]) r.phase = r.clip === 'start' ? 0 : r.clip ? 0.05 * r.rnd : r.rnd; } else r.phase = r.clip ? 0 : r.bekle;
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
  if (clip.cevrim) r.bRate = Math.min(MAX_CADENCE, r.speed / clip.cevrim);      // sönen koşunun ayakları da gövdeyle yavaşlar
  const phase = (r.b01 += r.bRate * step);
  let f = clip.loop ? (phase - Math.floor(phase)) * clip.n : clamp01(phase) * (clip.n - 1);
  if (f >= clip.n) f = 0;
  const i = Math.floor(f);
  r.B0 = clip.at + i;
  r.B1 = clip.at + (i + 1 < clip.n ? i + 1 : clip.loop ? 0 : i);
  r.tB = f - i;
}

/** Kalkış ve duruş, gerçekten alınan yolla ilerler: basan ayak yerde kalır. Yol kısaysa klip kendi hızının altına az iner, takılmaz */
function sur(r, clip) {
  const v = clip.adimYol[Math.min(clip.n - 1, Math.floor(clamp01(r.at01) * (clip.n - 1)))], du = r.step / clip.dur;
  r.at01 = Math.min(1, r.at01 + (v > 0.2 ? clamp(r.speed * r.step / v, du * 0.7, du * 3.5) : du * 1.6));
  setFrames(r, clip);
}

/** Duruş, gövdenin varacağı yere kalan yoldan okunur: yol kısaysa klibin sonundan girilir, ayak yerde kaymaz. En az yarı hızla biter */
function dur(r, giris) {
  const c = r.def.stop, L = r.def.durYol, e = Math.sqrt(r.ex * r.ex + r.ez * r.ez), du = r.step / c.dur;
  let f = 0;
  while (f < c.n - 1 && L[f + 1] >= e) f++;
  const u = (f + (f < c.n - 1 ? clamp01((L[f] - e) / (L[f] - L[f + 1] + 1e-6)) : 0)) / (c.n - 1);
  r.at01 = giris ? Math.min(0.8, u) : Math.min(1, r.at01 + clamp(u - r.at01, du * 0.5, du * 3.5));
  setFrames(r, c);
}

/** Bekleyiş birlikte solur: evre ortak saate en çok %35 hızlanıp yavaşlayarak yaklaşır */
function solu(r, clip) {
  const du = r.step / clip.dur, f = now / 1000 / clip.dur + r.bekle - r.phase, e = f - Math.floor(f + 0.5);
  r.phase += du + clamp(e * r.step * 0.9, -0.35 * du, 0.35 * du);
  r.at01 = r.phase;
  setFrames(r, clip);
}

/** Darbesini indirdi ve sunucu onu yürütmeye başladı: yerinde toparlanmayı beklerse ayakları metrelerce kayar */
function kopuyor(r) {
  const s = now - r.hitAt;
  return !!r.def.itil && r.striking && s > 40 && s < r.cd * 0.7 && (r.state === 'walk' || r.state === 'run') && r.hiz > r.def.runFrom * 0.5 && r.speed > 0.5;
}

/**
 * Bu vuruş koşarak mı iner: gövde baktığı yana koşuyor (itilen, yana kayan, geri çekilen koşmaz) ve darbe anında da koşuyor olacak.
 * Başlamış savuruşun türü bir kez değişir: koşan durursa yerinde vuruşa döner; yerinde vuran ancak darbesi indikten sonra koşuya geçer (kopuyor).
 */
function kosarak(r) {
  const D = r.def, K = r.clip === 'attackrun', v = -(r.vx * r.sn + r.vz * r.cs), es = D.runFrom * (K ? 0.6 : 0.8);
  if (!D.kosar || v < es || r.hiz < es || v < r.speed * (K ? 0.6 : 0.75) || (!kopuyor(r) && ((r.state !== 'attack' && r.wind === 0) || (r.striking && !K)))) return false;
  if (K || kopuyor(r)) return true;
  if (r.hiz < r.speed * 0.6) return false;                    // duruyor
  const q = byId.get(r.target), kala = r.hitAt > now ? r.hitAt - now : Math.max(0, r.hitAt + r.cd - now);
  if (!q || q.dead) return true;
  const yol = hypot(q.x - r.x, q.z - r.z) - (D.w + q.def.w) * 0.5;      // araya giren boşluk; hedefin yaklaşması da yolu kısaltır
  return yol > 4 || yol > v * Math.min(kala, 400) / 1000 * 0.6;
}

/**
 * Koşarken savuruş: bacaklar koşunun bir çevrimidir, u=0'da başlar. Süresi o anki adım temposundan gelir (sınırlı): darbe karesi yine sunucunun anındadır.
 * Darbe önceden biliniyorsa koşu evresi ona göre açılıp kapanır (yuru: r.vurA) ve klibe sıçramadan girilir; bilinmiyorsa kısa geçiş örter.
 * kala: darbeye kalan süre (ms; eksi: geçti)
 */
function kosarkenVur(r, clip, kala) {
  const u = clip.hit - kala / r.kosD;
  if (r.kosE < 0) { const p = r.phase - Math.floor(r.phase); r.kosE = u; r.kosU = kala < 110 ? u : p < 0.4 ? p : 0; }
  // Darbeden sonra bacaklar yine alınan yolla döner; koşuya çıkışta evre aynen sürer
  if (kala <= 0 && r.ac === clip && r.at01 >= clip.hit) r.at01 = Math.min(0.9999, r.at01 + r.step * clamp(r.speed / r.def.runLen, 0.45 / clip.dur, 1000 / r.kosD));
  else r.at01 = clamp(u < clip.hit && r.kosE < clip.hit - 0.01 ? r.kosU + (u - r.kosE) * (clip.hit - r.kosU) / (clip.hit - r.kosE) : u, 0, 0.9999);
  setFrames(r, clip);
}

/** Birikmiş süre (r.acc) kadar ilerletir: uzaktakiler seyrek poz değiştirir */
function animate(r) {
  const D = r.def, C = D.clips, step = r.acc;
  r.step = step; r.was = r.at01; r.acc = 0; r.snap = false; r.adim = '';      // kayıtta: kesirli değiştirge her çağrıda bellek ayırır
  if (r.w > 0) fadeOld(r);
  if (r.dead) { if (!setClip(r, r.fall, 0.09, true)) { keepClip(r); return; } r.at01 = (now - r.deadAt) / 1000 / C[r.fall].dur; setFrames(r, C[r.fall]); return; }
  if (r.hurt > 0) {
    r.hurt -= step;
    if (!r.yara) yaraSec(r);
    if (!setClip(r, r.yara, 0.06, true)) { keepClip(r); return; }
    r.at01 = 1 - r.hurt / (C.hurt.dur * 1.35);
    setFrames(r, C[r.yara]);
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

  if (r.roar > 0) {
    r.roar -= step;
    if (r.striking || r.state === 'attack' || r.speed > 0.6) r.roar = 0;
    else if (r.roar > 0 && r.roar <= C.roar.dur) { if (!setClip(r, 'roar', 0.14, true)) { keepClip(r); return; } r.at01 = 1 - r.roar / C.roar.dur; setFrames(r, C.roar); return; }
  }
  if (C.stun && r.state === 'hurt' && now - r.hurtAt > 260) {              // sersemlik: ayakta sallanır
    if (!setClip(r, 'stun', 0.16, true)) { keepClip(r); return; }
    r.phase += step / C.stun.dur * (0.9 + 0.2 * r.rnd); r.at01 = r.phase; setFrames(r, C.stun);
    return;
  }

  if (r.blok > 0) {
    r.blok -= step;
    if (r.striking || r.wind > 0) r.blok = 0;
    else if (r.blok > 0) { if (!setClip(r, 'block', 0.05, true)) { keepClip(r); return; } r.at01 = 1 - r.blok / C.block.dur; setFrames(r, C.block); return; }
  }

  // Vuruş çevrimi: darbe karesi olay anına, sonraki hazırlık bir sonraki darbeye oturur; arada gardını tutar
  const kosar = kosarak(r);
  if (!kosar && r.clip === 'attackrun' && r.striking && r.atk !== 'attack') { r.atk = 'attack'; r.vur = C.attack; }      // gövde durdu: aynı savuruş yerinde sürer
  const a = r.vur, sure = Math.min(a.dur * 1000, r.cd);
  let s = now - r.hitAt;
  r.vurA = 0;
  const kop = !kosar && kopuyor(r);          // dönerek ya da yana gidiyor: savuruş kısa kesilir, adıma geçer
  if (kosar && r.kosE < 0) r.kosD = clamp(1000 * D.runLen / r.speed, 400, D.kosar.dur * 1000);
  if (r.wind > 0 && kosar && s < 0) {                        // üstüne koşarak gelen: bacaklar durmaz, savuruş son anda başlar
    r.striking = -s < D.kosar.hit * r.kosD;
    if (r.striking) {
      if (!setClip(r, 'attackrun', 0.1, true)) { keepClip(r); return; }
      kosarkenVur(r, D.kosar, -s);
      return;
    }
    r.vurA = -s;
  } else if (r.wind > 0) {
    // Okunur hazırlık: silah kalkar, tepede bekler, son anda iner; darbe karesi sunucunun vurduğu ana oturur
    if (s < 0) {
      r.striking = true;
      if (!setClip(r, r.atk, 0.12, true)) { keepClip(r); return; }
      const top = a.hit * 0.62;
      if (s > -SNAP_MS) { const q = 1 + s / SNAP_MS; r.at01 = top + (a.hit - top) * q * q; }
      else { const q = clamp01((r.wind + s) / (r.wind - SNAP_MS + 1) * 1.5); r.at01 = top * q * (2 - q); }
      setFrames(r, a); itil(r, a, sure);
      return;
    }
    if (s >= (1 - a.hit) * sure) r.wind = 0;
  }
  if (r.state === 'attack' && s > r.cd * 1.4) { r.hitAt += r.cd; s -= r.cd; }
  const sn = kosar ? r.kosD : sure, ready = r.state === 'attack' && r.cd - s < a.hit * sn;
  // İtilen asker iki vuruş arasında gardında donup kaymaz: toparlanması sıradaki vuruşa kadar yayılır, ayakları adımlar
  r.yay = !kosar && !ready && !!D.itil?.[r.atk] && r.state === 'attack' && r.ac === a && r.was > 0.7 && r.was < 0.985 && (r.yay || r.speed > 0.25);
  const follow = !kop && (s < (1 - a.hit) * sn || r.yay);
  if (r.striking && !follow && !ready) nextSwing(r);          // savuruş bitti: sıradaki başka olur
  r.striking = follow || ready;
  if (!r.striking) { r.kosE = -1; if (kosar && r.state === 'attack' && r.vurA === 0) r.vurA = r.cd - s; }
  else if (kosar) {
    if (!setClip(r, 'attackrun', 0.1, true)) { keepClip(r); return; }
    kosarkenVur(r, D.kosar, follow ? -s : r.cd - s);
    return;
  }
  if (r.striking || (r.state === 'attack' && r.speed < 0.8)) {
    if (!setClip(r, r.atk, r.clip === 'attackrun' ? 0.11 : 0.14, true)) { keepClip(r); return; }
    r.at01 = r.yay ? Math.min(0.999, r.was + step * Math.min(1000 / sure, (1 - r.was) * 1000 / Math.max(50, r.cd - a.hit * sure - s))) : follow ? Math.max(0, a.hit + s / sure) : ready ? Math.min(1, a.hit - (r.cd - s) / sure) : 0;      // darbe gecikirse gardında bekler, başa sarmaz
    setFrames(r, a); itil(r, a, sure);
    return;
  }
  // Kalkış ve duruş: sunucunun gerçekten yürüttüğü asker için. Kalabalığın ittiği asker (hiz 0) eski yoldan bir iki adım atar
  const K = r.clip, yakin = r.dist < rateD[2], git = r.hiz > D.runFrom * 0.8;
  if (D.stop && yakin) {
    if (K === 'stop' && !git && r.at01 < 0.98) { dur(r, false); return; }
    if (r.hiz < 0.35 && r.state !== 'attack' && (KOSU[K] || (K === 'start' && r.at01 > 0.45)) && r.speed > 0.25) {
      if (!setClip(r, 'stop', 0.1)) { keepClip(r); return; }
      dur(r, true);
      return;
    }
  }
  if (D.start && yakin && git) {
    if (K === 'start' && r.at01 < 0.98) { sur(r, D.start); return; }
    if (K && !GAIT[K] && K !== 'start' && !SAVURUS[K] && !(K === 'stop' && r.at01 < 0.4) && (r.speed > 0.25 && r.speed < D.runFrom * 0.8 || K === 'stop') && -r.tvx * Math.sin(r.sYaw) - r.tvz * Math.cos(r.sYaw) > r.hiz * 0.6) {
      if (!setClip(r, 'start', 0.1)) { keepClip(r); return; }
      const c = D.start;
      let f = 0;
      while (f < c.n * 0.5 && c.adimYol[f] / c.dur < r.speed * 0.9) f++;           // gövde zaten kıpırdıyorsa klibe o hızdaki karesinden girer
      r.at01 = f / (c.n - 1); sur(r, c);
      return;
    }
  }
  if (K === 'stop' ? git : r.speed > (K === 'idle' ? 0.45 : 0.25)) {
    const at = git && (K === 'walk' || !GAIT[K]), hv = at || (git && r.kalk > -0.9) ? r.hiz : r.speed, gait = now - r.adimAt < ADIM_MS && GAIT[K] && !at ? (K === 'charge' ? 'run' : K) : hv > D.runFrom * (r.clip === 'run' ? 0.85 : 1) ? 'run' : D.trotLen && hv > D.trotFrom * (r.clip === 'trot' ? 0.85 : 1) ? 'trot' : 'walk', clip = gait === 'run' && C.charge && (now < r.cry || (r.rel === ENEMY && r.dist < CHARGE_D)) ? 'charge' : gait;      // hücum: silah havada
    if (!setClip(r, clip, K === 'start' || K === 'attackrun' ? 0.07 : 0.18)) { keepClip(r); return; }
    if (r.clip !== K) r.adimAt = now;
    // Yana adımda yön ileri geri titremesin: ancak belirgin geri (ya da ileri) gidişte değişir
    const ahead = -r.vx * r.sn - r.vz * r.cs;
    if (Math.abs(ahead) > r.speed * 0.35) r.dir = ahead < 0 ? -1 : 1;
    // Tempo hızı yavaş izler: itiş kakışta adım sıklığı titremez, birlik aynı tempoda kalır
    r.tempo = GAIT[K] ? r.tempo + (r.speed - r.tempo) * Math.min(1, 4 * step) : git ? r.hiz : r.speed;
    let du = Math.min(MAX_CADENCE, r.tempo / (gait === 'run' ? D.runLen : gait === 'trot' ? D.trotLen : D.walkLen)) * step;      // adım, gerçekten alınan yola bağlı
    if (r.vurA > 0 && r.vurA < 700 && r.dir > 0) {          // darbe yaklaşıyor: o anda evre 0,5 olsun
      const c = du / Math.max(step, 1e-3) * r.vurA / 1000, p = r.phase + c - 0.5;
      du *= clamp(1 - (p - Math.floor(p + 0.5)) / Math.max(c, 0.2), 0.75, 1.3);
    }
    r.phase += r.dir * du;
    r.adim = gait;
    if (r.dir > 0 && r.vurA === 0) {                       // birlik uygun adım: düzeltme adımın en çok altıda biri, ayak kaymaz
      r.phase += clamp(r.evreD * step * EVRE_HIZ, -du / 6, du / 6);
    }
    r.at01 = r.phase;
    setFrames(r, C[clip]);
    return;
  }
  // Komutanın karşısında sıra bekleyen düşman kılıcını indirmez: gardında hafifçe salınır
  if (D.guard && (r.duvar && C.guard || r.rel === ENEMY && r.dist < GUARD_D && r.state === 'idle')) {
    if (C.guard) {
      if (!setClip(r, 'guard', 0.2)) { keepClip(r); return; }
      solu(r, C.guard);
      return;
    }
    if (!setClip(r, 'attack', 0.2)) { keepClip(r); return; }
    r.at01 = 0.035 + 0.035 * Math.sin(now * 0.0024 + r.rnd * 6.3);
    setFrames(r, C.attack);
    return;
  }
  // Bekleyiş çeşidi (silahını omzuna vurur, bakınır): birliğin ortak diliminde, üç askerden birinde, dalga dalga bir kez oynar
  if (C.idle2 && !C.idle2.loop) {
    if (r.alt > 0) {
      r.alt -= step;
      if (!setClip(r, 'idle2', 0.25)) { keepClip(r); return; }
      r.at01 = Math.min(1, 1 - r.alt / C.idle2.dur); setFrames(r, C.idle2);
      return;
    }
    const c = Math.floor((now + r.grup - r.dalga * 5000) / CESIT_MS);
    if (c !== r.cesit) { if (r.cesit && (r.rnd * 7919 + c * 0.618) % 1 < 0.34) r.alt = C.idle2.dur; r.cesit = c; }
  }
  // Kurt ulur, yeri koklar; bekleyen at arada başını indirip otlar. Dilimler birimden birime kayık: yan yana duranlar aynı anda oynamaz
  const slot = Math.floor(D.at ? (now + r.grup) / 7000 + r.rnd * 0.8 : now / 7000 + r.rnd * 11), pick = (r.rnd * 911 + slot * 0.618) % 1;
  const idle = r.state === 'trapped' ? (C.trapped ? 'trapped' : 'hurt') : r.state === 'idle2' && C.howl ? 'howl'
    : C.sniff && pick < 0.45 ? 'sniff' : C.idle2?.loop && !C.howl && pick < 0.4 ? 'idle2' : 'idle';
  if (!setClip(r, idle, 0.22)) { keepClip(r); return; }
  if (idle === 'idle') { solu(r, C.idle); return; }
  r.phase += step / C[idle].dur * (0.9 + 0.2 * r.rnd);
  r.at01 = idle === 'hurt' ? 0.5 + 0.5 * Math.sin(now * 0.012 + r.rnd * 6) : r.phase;
  setFrames(r, C[idle]);
}

// ---------------------------------------------------------------- gövde ekleri ve efekt kancaları

/** En yakın tehdit ya da komutan: asker sırayla (0,8 sn'de bir) bakınır. r.bak: birim kimliği, -1 komutan, 0 kimse */
function bakin(r) {
  const foe = r.rel === ENEMY, px = fp.p.x - r.x, pz = fp.p.z - r.z, pd = px * px + pz * pz;
  let bd = foe ? Math.min(196, pd) : 196;
  r.bak = foe && pd < 196 ? -1 : 0;
  r.goz = ((r.rnd * 389 + Math.floor((now + r.grup) / 4100 + r.rnd) * 0.618) % 1 - 0.5) * 0.6;      // bakacak kimse yok: sağa sola bakınır
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (q.dead || (q.rel === ENEMY) === foe) continue;
    const dx = q.x - r.x, dz = q.z - r.z, d = dx * dx + dz * dz;
    if (d < bd) { bd = d; r.bak = q.id; }
  }
  if (r.bak || foe || pd > 170) return;
  // Tehdit yok: arada bir komutanına döner; birlikte dalga dalga
  const t = now + r.grup - r.dalga * 2600, k = Math.floor(t / BAK_MS);
  if (t - k * BAK_MS < 2900 && (r.rnd * 613 + k * 0.618) % 1 < 0.55) r.bak = -1;
}

/** İvmeden öne ve geriye, dönüşte içe yatma, bakış, darbe sarsıntısı: yayla yumuşar, sınırlı, uzakta söner (units_mat.js i4) */
function ekler(r) {
  const e = r.ek;
  if (r.dead || r.dist > ekD) { if (e[0] || e[2] || e[4] || e[6]) e.fill(0); r.vF = 0; r.yawP = r.yaw; return; }
  if ((fp.frame + r.id * 7) % 48 === 0) bakin(r);
  const v = -r.vx * r.sn - r.vz * r.cs, pay = r.dist < ekD * 0.7 ? 1 : 1 - smoothstep(ekD * 0.7, ekD, r.dist);
  r.vF += (v - r.vF) * Math.min(1, dt * 6);
  let don = r.yaw - r.yawP; don -= Math.floor(don / 6.2831853 + 0.5) * 6.2831853;
  r.yawP = r.yaw;
  const w = dt > 0 ? clamp(don / dt, -6, 6) : 0, agir = D_AT[+r.def.at], vur = r.striking ? 0.45 : 1;
  const one = clamp((v - r.vF) * 0.13 * agir, -0.2, 0.22) * vur * pay, yana = clamp(-v * w * 0.028 * agir, -0.17, 0.17) * vur * pay;
  // Bakış: dövüşen hedefine, duran en yakın tehdide ya da komutanına; dönerken baş gövdeden önce döner
  let ac = r.sYaw - r.yaw; ac -= Math.floor(ac / 6.2831853 + 0.5) * 6.2831853;
  if (r.speed < 0.6) {
    const q = r.bak > 0 ? byId.get(r.bak) : null;
    if (r.bak < 0 || (q && !q.dead)) {
      const dx = (q ? q.x : fp.p.x) - r.x, dz = (q ? q.z : fp.p.z) - r.z;
      ac = Math.atan2(-dx, -dz) - r.yaw; ac -= Math.floor(ac / 6.2831853 + 0.5) * 6.2831853;
      if (ac > 2.2 || ac < -2.2) ac = 0;                   // arkasındakine boynu yetmez
    } else if (r.state === 'idle') ac = r.goz;
  } else ac *= 0.7;
  e[7] = clamp(ac, -0.9, 0.9) * pay * (r.hurt > 0 || r.skill > 0 || r.blok > 0 ? 0.3 : r.striking ? 0.5 : 1);
  e[1] = (e[1] + Y[1] * (one - e[0])) * Y[2]; e[0] = clamp(e[0] + e[1] * dt, -0.3, 0.3);
  e[3] = (e[3] + Y[1] * (yana - e[2])) * Y[2]; e[2] = clamp(e[2] + e[3] * dt, -0.25, 0.25);
  e[5] = (e[5] + Y[4] * (e[7] - e[4])) * Y[5]; e[4] = clamp(e[4] + e[5] * dt, -0.9, 0.9);
  e[6] = e[6] > 0.01 ? e[6] * (1 - Math.min(1, dt * 6.5)) : 0;
}
const D_AT = [1, 0.55];              // atlı daha ağır yatar

/** Bu karede yere değen ayaklar */
function bas(r, fx) {
  const c = r.ac, U = c.basU, a = r.was, b = r.at01;
  if (!U || r.rate === 0 || r.w > 0.6) return;             // rate 0: klip bu karede değişti
  for (let i = 0; i < U.length; i++) {
    if (c.loop ? Math.floor(a - U[i]) === Math.floor(b - U[i]) : !(a < U[i] && b >= U[i])) continue;
    fx.adim(r, c.basA[i], BASMA[r.clip] * (r.clip === 'stop' ? 1 : clamp(0.55 + r.speed / 9, 0.55, 1)));
  }
}

/** Savrulan silahın dünyadaki dibi ve ucu (gölgelendiriciyle aynı hesap; neckAt gibi) ve ucun hızı (0..1) */
function savrul(r, fx) {
  const D = r.def, c = r.ac, W = D.silah;
  if (!W || !(c.hit > 0) || Math.abs(r.at01 - c.hit) > 0.34 || !(r.striking || r.skill > 0)) return;
  const a = D.anim, o = (r.A0 * D.bones + W.b) * 12, q = (r.A1 * D.bones + W.b) * 12, t = r.tA, s = Math.sin(r.yaw), k = Math.cos(r.yaw), g = Math.floor(r.rnd * 250) / 250;
  const bx = 1 + 0.1 * ((g * 3.77 + 0.4) % 1), by = 1 + 0.085 * ((g * 7.13 + 0.1) % 1), bz = 1 + 0.08 * ((g * 5.31 + 0.7) % 1);      // birimin ölçüsü (units_mat.js uSeed)
  let hiz = 0;
  for (let j = 0; j < 2; j++) {
    const p = j ? W.uc : W.dip, x = p[0], y = p[1], z = p[2];
    const ax = a[o] * x + a[o + 1] * y + a[o + 2] * z + a[o + 3], ay = a[o + 4] * x + a[o + 5] * y + a[o + 6] * z + a[o + 7], az = a[o + 8] * x + a[o + 9] * y + a[o + 10] * z + a[o + 11];
    const cx = a[q] * x + a[q + 1] * y + a[q + 2] * z + a[q + 3] - ax, cy = a[q + 4] * x + a[q + 5] * y + a[q + 6] * z + a[q + 7] - ay, cz = a[q + 8] * x + a[q + 9] * y + a[q + 10] * z + a[q + 11] - az;
    const X = (ax + cx * t) * bx, Z = (az + cz * t) * bz;
    uc6[j * 3] = r.x + k * X + s * Z; uc6[j * 3 + 1] = r.y + (ay + cy * t) * by; uc6[j * 3 + 2] = r.z + k * Z - s * X;
    if (j) hiz = Math.sqrt(cx * cx + cy * cy + cz * cz) * c.n * Math.abs(r.rate);
  }
  fx.savur(r, uc6, clamp01(hiz / (W.uz * 16)));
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
  let hizli = r.hiz > 0 ? (r.ex * r.ex + r.ez * r.ez < 0.36 ? -4 : -9) : -7;
  if (r.kalk > -0.9) {
    if (r.kalk > 0) { const q = r.kalk / KALK_SN * dt; r.ex -= r.tvx * q; r.ez -= r.tvz * q; }
    hizli = r.kalk > 0 ? -1 : r.hiz > 0 ? -2.6 : -5; r.kalk -= dt;
  }
  const t = Math.min(0.32, (now - r.at) / 1000 - LEAD_MS / 1000), ox = r.x, oz = r.z, e = hypot(r.ex, r.ez), tutun = r.def.itil !== null && (r.state === 'attack' || r.state === 'hurt') && r.clip !== 'attackrun';
  // Kalan fark üstel erir; büyük farkta hızı sınırlı (kayar gibi atılmasın). Durunca yavaşlayarak yerine varır; az ileri taşmış asker geri kaymaz, farkı usulca verir
  const k = e > 0.001 ? 1 - Math.min(1 - Math.exp((r.hiz === 0 && e < 0.5 && r.ex * r.sn + r.ez * r.cs < 0 ? -2.2 : hizli) * dt), Math.max(5, e * 3) * dt / e) : 0;
  if (tutun) {                            // kalabalığın titreten itişi süzülür: asker yere basar, arası açılınca yerine adımlayarak gelir
    const fx = r.sx - ox, fz = r.sz - oz, u = hypot(fx, fz), a = Math.max(0, u - (r.rel === ENEMY && r.dist < GUARD_D ? TUTUN_YAKIN : TUTUN)), v = u > 0.01 ? (Math.min(0.1, u) + a * (4 + 4 * a)) / u : 0, f = 1 - Math.exp(-12 * dt);
    r.vx += (fx * v - r.vx) * f; r.vz += (fz * v - r.vz) * f; r.speed = hypot(r.vx, r.vz);
    r.x = ox + r.vx * dt; r.z = oz + r.vz * dt;
    r.ex = r.x - r.sx - r.tvx * t; r.ez = r.z - r.sz - r.tvz * t;                // vuruş bitince kalan fark her zamanki gibi erir
  } else {
    r.ex *= k; r.ez *= k;
    r.x = r.sx + r.tvx * t + r.ex; r.z = r.sz + r.tvz * t + r.ez;
  }
  if (dt > 0 && !tutun) {
    const f = 1 - Math.exp(-14 * dt);
    r.vx += ((r.x - ox) / dt - r.vx) * f; r.vz += ((r.z - oz) / dt - r.vz) * f;
    r.speed = hypot(r.vx, r.vz);
  }
  let don = r.sYaw + r.yonF - r.yaw;
  if (r.hiz > 1.2 && r.wind === 0 && !r.striking) {          // koşan, gerçekten gittiği yana döner: yana kaymaz (geri çekilen dönmez)
    let a = Math.atan2(-r.tvx, -r.tvz) - r.sYaw; a -= Math.floor(a / 6.2831853 + 0.5) * 6.2831853;
    don += a * (1 - smoothstep(1.2, 1.7, Math.abs(a)));
  }
  don -= Math.floor(don / 6.2831853 + 0.5) * 6.2831853;      // elle: dampAngle'ın kesirli değiştirgeleri bellek ayırır
  let cevik = -11;
  if (tutun && !(r.rel === ENEMY && r.dist < GUARD_D)) { cevik = -6; don = Math.abs(don) < 0.12 ? 0 : don - Math.sign(don) * 0.12; }      // hedef değiştirip duran, olduğu yerde fırıldamaz
  r.yaw += don * (1 - Math.exp(cevik * dt)); r.sn = Math.sin(r.yaw); r.cs = Math.cos(r.yaw);        // duran asker birliğinin ortak yönüne bakar; dövüşen ve yürüyen kendi yönündedir
}

/** Canlı askerler birliğin ritmine bildirilir (saniyede ~20 kez; arası move'da yumuşar). Çıktı kayda yazılır: yonF, evreD, bekle, dalga */
function ritmeBildir() {
  if (now - ritimAt < 45 && now >= ritimAt) return;
  ritimAt = now;
  ritim.basla(now);
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.dead) continue;
    r.ritimAd = r.adim || (r.state === 'idle' && !r.striking && r.wind === 0 && r.hurt <= 0 && r.kind !== 'commander' && (r.duvar || r.clip !== 'guard') ? '' : 'mesgul');
    ritim.kayit(r);
  }
  ritim.bitir();
}

function write(r, set) {
  const o = set.n * F, a = set.data, c = r.own;
  a[o] = r.x; a[o + 1] = r.y; a[o + 2] = r.z; a[o + 3] = r.yaw;
  a[o + 4] = r.A0; a[o + 5] = r.A1; a[o + 6] = r.dist > lerpD ? 0 : r.tA; a[o + 7] = r.it ? r.itW : r.w * r.w * (3 - 2 * r.w);
  a[o + 8] = r.B0; a[o + 9] = r.B1; a[o + 10] = r.tB; a[o + 11] = set === r.def.shade ? r.cast - (r.cut ? 2 : 0) : (r.cut ? 514 : 2) + Math.floor(r.rnd * 250) + 0.99 * r.flash * r.flash;   // 2 + örnek tohumu (0..250) + darbe parlaması: units_mat.js ayırır
  a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = (r.dead ? 0 : r.rel === ENEMY ? r.def.rim : 0.55) + 4 * c.pat;      // kenar ışığı + 4 × arma deseni
  const e = r.ek; a[o + 16] = e[0]; a[o + 17] = e[2]; a[o + 18] = e[4]; a[o + 19] = e[6];
  set.n++;
}

/** Kopan baş: aynı ağın yalnız baş köşeleri (units_mat.js), ayrı çizim çağrısı açmaz */
function writeHead(r, set) {
  if (set.n >= set.cap) return;
  const o = set.n * F, a = set.data, h = r.hd, c = r.own;
  a[o] = h[0]; a[o + 1] = h[1] + Math.min(0, r.lift); a[o + 2] = h[2]; a[o + 3] = 0;
  a[o + 4] = h[6]; a[o + 5] = h[7]; a[o + 6] = h[8]; a[o + 7] = h[9];
  a[o + 8] = a[o + 9] = a[o + 10] = 0; a[o + 11] = set === r.def.shade ? r.cast - 4 : 1026 + Math.floor(r.rnd * 250);
  a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = 0; a[o + 16] = a[o + 17] = a[o + 18] = a[o + 19] = 0;
  set.n++;
}

function mark(r) {
  if (marks.n === marks.cap || !r.show) return;
  const sink = r.dead ? clamp01((r.goneAt - now) / 1000 / SINK_SEC) * (r.lies ? 0.6 : 1) : 1;
  const o = marks.n++ * 8, a = marks.data;
  a[o] = r.x; a[o + 1] = r.y + 0.035 + r.dist * 0.0012; a[o + 2] = r.z; a[o + 3] = r.def.w * 1.35;
  a[o + 4] = 0.01; a[o + 5] = 0.012; a[o + 6] = 0.02;
  a[o + 7] = (0.62 - 0.3 * r.cast) * sink * (1 - smoothstep(far * 0.35, far, r.dist));      // leke sisi bilmez: uzaktaki kalabalığın altında koyu kalmasın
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
  const near = Q.unitHiDist * hiScale, box = seen.data, ust = Q.tier === 'high', enCok = Q.gTier === 'high' ? CAP_HI : HI_EN_ALT, fx = ctx.vfx;
  rateD = ust ? RATE_D_HI : RATE_D; lerpD = ust ? LERP_D_HI : LERP_D; ekD = ust ? EK_D_HI : EK_D;
  for (let j = 0, h = 14.5, z = 0.8; j < 6; j += 3, h = 9.5, z = 1) { Y[j] = 1 + 2 * dt * z * h; Y[j + 1] = h * h * dt; Y[j + 2] = 1 / (Y[j] + dt * Y[j + 1]); }      // yay: açısal hız, sönüm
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
  ritmeBildir();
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
    if (r.show && (r.snap || !was || r.acc >= RATE_T[d < rateD[0] ? 0 : d < rateD[1] ? 1 : d < rateD[2] ? 2 : 3] - 0.004) || r.acc > RATE_T[3]) {
      animate(r);
      if (d < ADIM_D && r.show && fx && !r.dead) { if (fx.adim) bas(r, fx); if (d < SAVUR_D && fx.savur) savrul(r, fx); }
    }
    if (!r.show) continue;
    ekler(r);
    const D = r.def, hero = r.kind === 'commander';
    r.lod = d < near * (r.lod === 2 ? 1.1 : 1) * (hero || r.dead ? 0.6 : 1) && hi < enCok ? 2 : d > Q.unitFarDist * (r.lod === 0 ? 0.92 : 1) * (hero ? 1.6 : 1) ? 0 : 1;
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
  hiScale = clamp(hiScale + (hi > (HI_BUDGET[Q.gTier] || HI_BUDGET_ALT) ? -0.02 : 0.004), 0.35, 1);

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
