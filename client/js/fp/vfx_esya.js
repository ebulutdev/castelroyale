// Komutan gözü — yetenek eşyaları: kalkan, mızrak ucu, mühür, flama, sancak, kırık toprak, taş, saplanan ok. Hepsi gerçek ağdır (art/fp/export_vfx_esya.py →
// vfx_esya.kfp + tek atlas): opaktır, güneşi ve gölgeyi alır, gölge düşürür. Bütün parçalar tek toplu ağdır (BatchedMesh): görüntüde ve gölgede birer çizim.
//
// İki düzey:
//   yuva  al(parça) → no; yer ve duruş ortak K nesnesine yazılır, yaz(no); boya(no, renk); birak(no). vfx_kalkan.js ve vfx_isaret.js bunu kullanır.
//   oyuncu (kendi başına yaşayan parça) tas · ok · mizrak · sancak · kazik · levha(o): savrulan taş, seken ok, saplanan mızrak, dikilen direk, yerden fırlayan
//          toprak levhası. Kimlik döner; kapat(kimlik) toprağa batırır. o: { x, y, z, vx, vy, vz, fx, fz, size, life, delay, heat, len, seed }.
// Karede ve olayda bellek ayırmaz: dizi, tek K nesnesi, önceden açılmış örnekler.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { slicer } from './jobs.js';

export const PARCA = ['kalkan', 'buyuk', 'ok', 'uc', 'nal', 'muhur', 'levha0', 'levha1', 'levha2', 'obek', 'flama', 'sancak', 'mizrak', 'tas0', 'tas1', 'tas2'];
const NO = {}; PARCA.forEach((a, i) => { NO[a] = i; });
export const P = Object.freeze({ kalkan: NO.kalkan, buyuk: NO.buyuk, ok: NO.ok, uc: NO.uc, nal: NO.nal, muhur: NO.muhur, levha: NO.levha0, obek: NO.obek, flama: NO.flama, sancak: NO.sancak, mizrak: NO.mizrak, tas: NO.tas0 });
const CAP = 224, ACT = 104, COL = 24, G = 9.8;
/** Yazılacak yer ve duruş: yaw +Z'yi (sin, cos) yönüne çevirir, pitch öne yatırır. isi: kızaran yerlerin sıcaklığı (kalkanda isiKalkan ile kurulur) */
export const K = { x: 0.1, y: 0.1, z: 0.1, yaw: 0.1, pitch: 0.1, roll: 0.1, sx: 1.1, sy: 1.1, sz: 1.1, isi: 0.1 };

const RS = new Int32Array([0x51f15eed]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }

const uzun = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/** Kalkanın ısı kodu: kalan süre 0..1, vuruş parlaması 0..1, rakip mi */
export function isiKalkan(kalan, vurus, foe) {
  const a = Math.floor(Math.min(1, vurus) * 15) + (kalan < 0 ? 0 : kalan > 0.996 ? 0.996 : kalan);
  K.isi = foe ? -a - 0.0005 : a;
}

// oyuncunun sütunları
const T0 = 0, LIFE = 1, X = 2, Y = 3, Z = 4, VX = 5, VY = 6, VZ = 7, YAW = 8, PIT = 9, ROL = 10, WX = 11, WY = 12, WZ = 13, BOY = 14, HEAT = 15, FL = 16, SEED = 17, FLY = 18, EX = 19, EY = 20, EZ = 21, PX = 22, PZ = 23;
const TAS = 1, OK = 2, MIZRAK = 3, SANCAK = 4, KAZIK = 5, LEVHA = 6;
const SINK = 0.45;              // sn: bitişte toprağa batma

const VERT_BAS = /* glsl */`#include <begin_vertex>
vEk = ek;
if (ek.x > 0.0) {                                          // kumaş: direkten uca büyüyen iki dalga
  float f = batchingMatrix[3].x * 1.7 + batchingMatrix[3].z * 1.3, a = dot(transformed, vec3(0.7, 2.6, 5.2));
  transformed += objectNormal * ek.x * uRuz.y * (0.10 + 0.115 * sin(a - uRuz.x * 6.6 + f) + 0.045 * sin(a * 2.3 - uRuz.x * 11.0 + f * 2.0));
  transformed.y += ek.x * uRuz.y * 0.05 * sin(uRuz.x * 3.1 + f);
}`;
const FRAG_BAS = /* glsl */`#include <common>
uniform vec4 uEnvP, uRuz;                                  // uEnvP: gece, kar, ıslak, ekran soldurması
 uniform sampler2D uMaske; varying vec3 vWp; varying vec4 vEk; vec4 eM;
float pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pH(i), pH(i + vec2(1, 0)), f.x), mix(pH(i + vec2(0, 1)), pH(i + vec2(1)), f.x), f.y); }
vec3 kor(float h) { h = max(h, 0.0); return h * (vec3(1.10, 0.150, 0.012) + h * (vec3(1.0, 0.40, 0.045) + h * vec3(0.35, 0.42, 0.22))); }
vec3 diri(vec3 e) { return max(e * (1.0 + 1.2 * uEnvP.w) - dot(e, vec3(0.2126, 0.7152, 0.0722)) * 1.4 * uEnvP.w, 0.0); }      // dünya solarken (post.fade) kor solmaz`;
const FRAG_ISI = /* glsl */`#include <emissivemap_fragment>
{
  float a = abs(vColor.a), ns = pN(vWp.xz * 7.0 + vec2(vWp.y * 5.0, -uRuz.x * 1.6)), gece = uEnvP.x;
  vec3 V = normalize(vViewPosition); float kiyi = pow(1.0 - abs(dot(normal, V)), 3.0);
  if (vEk.z > 0.5) {                                       // kalkan: kalan süre tunç kenarın ısısından okunur, ısı tepeden dibe iner
    float sv = fract(a), vur = floor(a) / 15.0, dolu = (1.0 - smoothstep(sv - 0.05, sv + 0.02, vEk.y)) * step(0.004, sv), hat = exp(-pow((vEk.y - sv) * 16.0, 2.0)) * step(0.02, sv) * step(sv, 0.99);
    bool rakip = vColor.a < 0.0;
    vec3 c = rakip ? mix(vec3(1.0, 0.055, 0.010), vec3(1.0, 0.26, 0.04), ns) : mix(vec3(1.0, 0.30, 0.045), vec3(1.0, 0.52, 0.13), ns);
    totalEmissiveRadiance += c * eM.g * (dolu * (0.46 + 0.28 * ns) + hat * 1.1) * mix(1.0, 0.62, gece);
    totalEmissiveRadiance += (vec3(1.0, 0.74, 0.42) * (0.10 + 0.55 * eM.g) + vec3(0.30, 0.26, 0.20) * metalnessFactor) * vur * vur;
    totalEmissiveRadiance += diffuseColor.rgb * (0.05 * eM.r + 0.085 * (1.0 - 0.7 * gece)) * vec3(1.0, 0.93, 0.80);      // güneşe sırtını veren yüz de okunur (yerden seken ışık)
  } else {
    totalEmissiveRadiance += diri(kor(eM.g * a * (0.72 + 0.56 * ns))) * mix(1.0, 0.70, gece);
    totalEmissiveRadiance += diffuseColor.rgb * eM.r * (0.06 + 0.10 * gece);
  }
  totalEmissiveRadiance *= mix(vec3(1.0), vec3(1.0, 0.74, 0.50), gece);                              // gece gözü rengi soldurur: kor doygun kalsın
  totalEmissiveRadiance += diffuseColor.rgb * gece * (0.045 + 0.10 * kiyi);                        // gece biçim büsbütün kararmasın
}`;

function patch(m, U) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uEnvP = U.uEnvP; s.uniforms.uRuz = U.uRuz; s.uniforms.uMaske = U.uMaske;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ek; uniform vec4 uRuz; varying vec3 vWp; varying vec4 vEk;')
      .replace('#include <begin_vertex>', VERT_BAS)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (batchingMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_BAS)
      .replace('#include <color_fragment>', /* glsl */`eM = texture2D(uMaske, vMapUv);
diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 3.8 * vColor.rgb, vec3(0.92)), eM.r);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  float up = dot(normal, viewMatrix[1].xyz), n = pN(vWp.xz * 9.0 + vWp.y * 5.0), kar = uEnvP.y * smoothstep(0.42, 0.78, up + (n - 0.5) * 0.5) * (1.0 - min(1.0, eM.g * abs(vColor.a) * step(vEk.z, 0.5)));
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.30 * uEnvP.z * (1.0 - metalnessFactor)), vec3(0.74, 0.79, 0.86), kar);
  roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.5, uEnvP.z * 0.8), 0.86, kar); metalnessFactor *= 1.0 - kar;
  roughnessFactor = max(roughnessFactor, vEk.z > 0.5 ? 0.50 : 0.40);      // yalayan güneş kuşakta beyaz çizgi yakmasın
}`)
      .replace('#include <emissivemap_fragment>', FRAG_ISI);
  };
  m.customProgramCacheKey = () => 'fpEsya';
  return m;
}

/** Paket dizisi → ağ (props.js ile aynı) */
function geometry(pack, ad) {
  const p = pack.get(`${ad}.pos`), g = new THREE.BufferGeometry(), V = new Float32Array(p.length), k = pack.meta.parts[ad].ext / 32767;
  for (let i = 0; i < p.length; i++) V[i] = p[i] * k;
  g.setAttribute('position', new THREE.BufferAttribute(V, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pack.get(`${ad}.nrm`), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(pack.get(`${ad}.uv`), 2, true));
  g.setAttribute('ek', new THREE.BufferAttribute(pack.get(`${ad}.ek`), 4, true));
  g.setIndex(new THREE.BufferAttribute(pack.get(`${ad}.idx`), 1));
  return g;
}

/** Ön yüzde okun saplanabileceği yerler: (x, y, z) üçlüleri; üçgen ağırlıkları, kenar ve tepe hariç */
function yuzNoktalari(g, en, boy) {
  const p = g.getAttribute('position').array, I = g.index.array, out = [];
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz), x = (p[a] + p[b] + p[c]) / 3, y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, z = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    if (nz > l * 0.75 && l > 2e-4 && Math.abs(x) < en * 0.36 && y > boy * 0.30 && y < boy * 0.86 && z > 0) out.push(x, y, z);
  }
  return new Float32Array(out.length ? out : [0, boy * 0.6, 0.05]);
}

/** load: { paket, base, nrm, orm, maske } */
export async function createEsya(ctx, load) {
  const step = slicer(), { paket, base, nrm, orm, maske } = load, boyu = PARCA.map((a) => paket.meta.parts[a].boy || 1);
  base.colorSpace = THREE.SRGBColorSpace;
  for (const t of [base, nrm, orm, maske]) { t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  const U = { uEnvP: { value: new THREE.Vector4() }, uRuz: { value: new THREE.Vector4(0, 0.6, 0, 0) }, uMaske: { value: maske } };
  const mat = patch(new THREE.MeshStandardMaterial({ map: base, normalMap: nrm, roughnessMap: orm, metalnessMap: orm, aoMap: orm, side: THREE.DoubleSide, metalness: 1, roughness: 1, envMapIntensity: 1 }), U);
  mat.maskeTex = maske;                                     // ısıtma dokuyu buradan bulur
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  let V = 0, I = 0;
  for (const a of PARCA) { V += paket.meta.parts[a].verts; I += paket.meta.parts[a].tris * 3; }
  const batch = new THREE.BatchedMesh(CAP, V, I, mat), geo = new Int32Array(PARCA.length), yuz = [];
  batch.name = 'yetenek eşyası'; batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = false;
  batch.castShadow = batch.receiveShadow = true; batch.customDepthMaterial = depth; batch.matrixAutoUpdate = false; batch.visible = false;
  for (let i = 0; i < PARCA.length; i++) {
    const g = geometry(paket, PARCA[i]);
    geo[i] = batch.addGeometry(g);
    if (i < 2) yuz.push(yuzNoktalari(g, paket.meta.parts[PARCA[i]].en || 0.6, boyu[i]));
    g.dispose();
    await step();
  }
  const v4 = new THREE.Vector4(0.3, 0.3, 0.3, 0);
  for (let i = 0; i < CAP; i++) { batch.addInstance(geo[0]); batch.setColorAt(i, v4); batch.setVisibleAt(i, false); }
  const M = batch._matricesTexture, MD = M.image.data, C = batch._colorsTexture, CD = C.image.data;
  MD.fill(0);
  ctx.son?.gezen.push(batch);
  ctx.root.add(batch);

  const dolu = new Uint8Array(CAP), parca = new Uint8Array(CAP);
  let say = 0, kirli = false, asagi = 0;

  // ---- yuva

  /** Boş yuva; hepsi doluysa -1 */
  function al(p) {
    for (let k = 0; k < CAP; k++) {
      const i = asagi + k < CAP ? asagi + k : asagi + k - CAP;
      if (dolu[i]) continue;
      dolu[i] = 1; parca[i] = p; asagi = i + 1 < CAP ? i + 1 : 0; say++;
      batch.setGeometryIdAt(i, geo[p]); batch.setVisibleAt(i, true);
      MD.fill(0, i * 16, i * 16 + 16); CD[i * 4] = CD[i * 4 + 1] = CD[i * 4 + 2] = 0.3; CD[i * 4 + 3] = 0;
      kirli = true;
      return i;
    }
    return -1;
  }
  function birak(i) { if (i < 0 || !dolu[i]) return; dolu[i] = 0; say--; batch.setVisibleAt(i, false); kirli = true; }
  function boya(i, renk) { if (i < 0) return; const o = i * 4; CD[o] = renk.r; CD[o + 1] = renk.g; CD[o + 2] = renk.b; kirli = true; }

  /** K'daki yer, duruş, ölçek ve ısı */
  function yaz(i) {
    if (i < 0) return;
    const o = i * 16, cy = Math.cos(K.yaw), sy = Math.sin(K.yaw), cx = Math.cos(K.pitch), sx = Math.sin(K.pitch), cz = Math.cos(K.roll), sz = Math.sin(K.roll);
    MD[o] = (cy * cz + sy * sx * sz) * K.sx; MD[o + 1] = cx * sz * K.sx; MD[o + 2] = (cy * sx * sz - sy * cz) * K.sx;
    MD[o + 4] = (sy * sx * cz - cy * sz) * K.sy; MD[o + 5] = cx * cz * K.sy; MD[o + 6] = (sy * sz + cy * sx * cz) * K.sy;
    MD[o + 8] = sy * cx * K.sz; MD[o + 9] = -sx * K.sz; MD[o + 10] = cy * cx * K.sz;
    MD[o + 12] = K.x; MD[o + 13] = K.y; MD[o + 14] = K.z; MD[o + 15] = 1;
    CD[i * 4 + 3] = K.isi; kirli = true;
  }
  /** K'yı ana yuvanın yerel uzayında yazar (kalkandaki ok). Ana ölçeği ok boyunu bozmasın diye yalnız yerde kullanılır */
  function bagla(i, ana) {
    if (i < 0 || ana < 0) return;
    const a = ana * 16, x = K.x, y = K.y, z = K.z, o = i * 16;
    yaz(i);
    const lx = 1 / (uzun(MD[a], MD[a + 1], MD[a + 2]) || 1), ly = 1 / (uzun(MD[a + 4], MD[a + 5], MD[a + 6]) || 1), lz = 1 / (uzun(MD[a + 8], MD[a + 9], MD[a + 10]) || 1);
    for (let c = 0; c < 12; c += 4) {
      const p = MD[o + c] * lx, q = MD[o + c + 1] * ly, r = MD[o + c + 2] * lz;
      MD[o + c] = MD[a] * p + MD[a + 4] * q + MD[a + 8] * r; MD[o + c + 1] = MD[a + 1] * p + MD[a + 5] * q + MD[a + 9] * r; MD[o + c + 2] = MD[a + 2] * p + MD[a + 6] * q + MD[a + 10] * r;
    }
    MD[o + 12] = MD[a] * x + MD[a + 4] * y + MD[a + 8] * z + MD[a + 12]; MD[o + 13] = MD[a + 1] * x + MD[a + 5] * y + MD[a + 9] * z + MD[a + 13]; MD[o + 14] = MD[a + 2] * x + MD[a + 6] * y + MD[a + 10] * z + MD[a + 14];
  }

  // ---- kendi başına yaşayan parçalar

  const D = new Float64Array(ACT * COL), tur = new Uint8Array(ACT), yuva = new Int16Array(ACT).fill(-1), gen = new Uint16Array(ACT), hal = new Uint8Array(ACT);
  const yer = (x, z) => (ctx.ground?.height ? ctx.ground.height(x, z) : 0);
  let canli = 0;

  function bitir(k) { if (!tur[k]) return; birak(yuva[k]); yuva[k] = -1; tur[k] = 0; canli--; }

  function ac(t, p, o) {
    let k = -1, en = Infinity;
    for (let i = 0; i < ACT; i++) {
      if (!tur[i]) { k = i; break; }
      if (tur[i] !== TAS && tur[i] !== OK) continue;        // yer yoksa en eski taş gider
      const son = D[i * COL + T0] + D[i * COL + LIFE] * 1000;
      if (son < en) { en = son; k = i; }
    }
    if (k < 0) return -1;
    bitir(k);
    const s = al(p);
    if (s < 0) return -1;
    tur[k] = t; yuva[k] = s; gen[k] = gen[k] % 8000 + 1; hal[k] = 0; canli++;
    const d = k * COL;
    D[d + T0] = fp.now + (o.delay || 0) * 1000; D[d + LIFE] = Math.max(0.1, o.life || 1); D[d + X] = o.x; D[d + Y] = o.y || 0; D[d + Z] = o.z; D[d + VX] = o.vx || 0; D[d + VY] = o.vy || 0; D[d + VZ] = o.vz || 0;
    D[d + BOY] = o.size || 1; D[d + HEAT] = o.heat || 0; D[d + SEED] = o.seed === undefined ? rnd() : o.seed - Math.floor(o.seed);
    D[d + YAW] = Math.atan2(o.fx || 0, o.fz || 1e-6); D[d + PIT] = D[d + ROL] = D[d + WX] = D[d + WY] = D[d + WZ] = D[d + FLY] = 0; D[d + FL] = -1e3;
    return k;
  }
  const kimlik = (k) => (k < 0 ? -1 : gen[k] * 65536 + 3 * 256 + k);

  /** Savrulan taş: heat = kaç sn kor kalır */
  function tas(o) {
    const k = ac(TAS, P.tas + (rnd() * 3 | 0), o); if (k < 0) return -1;
    const d = k * COL;
    D[d + YAW] = rnd() * 6.283; D[d + PIT] = rnd() * 6.283; D[d + ROL] = rnd() * 6.283; D[d + WX] = (rnd() - 0.5) * 16; D[d + WY] = (rnd() - 0.5) * 9; D[d + WZ] = (rnd() - 0.5) * 16;
    return kimlik(k);
  }
  /** Kalkandan seken ok */
  function ok(o) {
    const k = ac(OK, P.ok, o); if (k < 0) return -1;
    const d = k * COL;
    D[d + YAW] = rnd() * 6.283; D[d + PIT] = 1.4; D[d + WX] = 14 + rnd() * 12; D[d + WY] = (rnd() - 0.5) * 10; D[d + WZ] = (rnd() - 0.5) * 8;
    return kimlik(k);
  }
  /** Fırlatılmış mızrak: uçar (len yolu, v hızıyla), saplanır, titrer */
  function mizrak(o) {
    const k = ac(MIZRAK, P.mizrak, o); if (k < 0) return -1;
    const d = k * COL, v = Math.sqrt(D[d + VX] * D[d + VX] + D[d + VY] * D[d + VY] + D[d + VZ] * D[d + VZ]);
    if (v > 0.01 && o.len > 0) { D[d + FLY] = o.len / v; D[d + YAW] = Math.atan2(D[d + VX], D[d + VZ]); }
    return kimlik(k);
  }
  function direk(t, p, o) { const k = ac(t, p, o); return kimlik(k); }
  const sancak = (o) => direk(SANCAK, P.sancak, o), kazik = (o) => direk(KAZIK, P.flama, o);
  /** Yerden fırlayan kırık toprak: fx, fz dışarı bakar, heat = kor (1 kızgın), len = yana yatma */
  function levha(o) {
    const k = ac(LEVHA, P.levha + (rnd() * 3 | 0), o); if (k < 0) return -1;
    D[k * COL + PIT] = o.len || 0.35; D[k * COL + ROL] = (rnd() - 0.5) * 0.3;
    return kimlik(k);
  }
  const bul = (id) => { const k = id & 255; return id >= 0 && (id >> 8 & 255) === 3 && k < ACT && tur[k] && gen[k] === id >> 16 ? k : -1; };
  /** Süresinden önce toprağa batar */
  function kapat(id) { const k = bul(id); if (k < 0) return; const d = k * COL, son = (fp.now - D[d + T0]) / 1000 + SINK; if (son < D[d + LIFE]) D[d + LIFE] = Math.max(0.01, son); }
  function boyaId(id, renk) { const k = bul(id); if (k >= 0) boya(yuva[k], renk); }

  function oynat(dt) {
    const e = ctx.camera.position;
    for (let k = 0; k < ACT; k++) {
      const t = tur[k]; if (!t) continue;
      const d = k * COL, s = yuva[k], age = (fp.now - D[d + T0]) / 1000, life = D[d + LIFE], B = D[d + BOY];
      if (age >= life) { bitir(k); continue; }
      if (age < 0) continue;                                // daha görünmedi: ölçeği sıfır
      const son = life - age < SINK ? 1 - (life - age) / SINK : 0;
      if (t === TAS || t === OK) {
        if (hal[k] < 3) {
          D[d + VY] -= G * dt; D[d + X] += D[d + VX] * dt; D[d + Y] += D[d + VY] * dt; D[d + Z] += D[d + VZ] * dt;
          D[d + PIT] += D[d + WX] * dt; D[d + YAW] += D[d + WY] * dt; D[d + ROL] += D[d + WZ] * dt;
          const pay = t === TAS ? B * 0.30 : 0.02, y = yer(D[d + X], D[d + Z]) + pay;
          if (D[d + Y] < y && D[d + VY] < 0) {              // seker: enerjisi üçte bire iner, üçüncüde yatar
            D[d + Y] = y; hal[k]++;
            const f = hal[k] < 3 && D[d + VY] < -1.1 ? 0.34 : 0;
            if (!f) { hal[k] = 3; D[d + PIT] = t === OK ? 1.52 : Math.round(D[d + PIT] / 1.5708) * 1.5708; D[d + ROL] *= t === OK ? 0 : 1; }
            D[d + VY] *= -f; D[d + VX] *= 0.55; D[d + VZ] *= 0.55; D[d + WX] *= 0.5; D[d + WY] *= 0.5; D[d + WZ] *= 0.5;
          }
        }
        const dx = D[d + X] - e.x, dy = D[d + Y] - e.y, dz = D[d + Z] - e.z, yakin = Math.sqrt(dx * dx + dy * dy + dz * dz), k1 = Math.min(1, Math.max(0, (yakin - 0.5) / 1.1)) * Math.min(1, age / 0.05);      // göz dibinden geçen taş ekranı kapatmasın
        K.x = D[d + X]; K.y = D[d + Y] - son * (B * 0.7 + 0.04); K.z = D[d + Z]; K.yaw = D[d + YAW]; K.pitch = D[d + PIT]; K.roll = D[d + ROL]; K.sx = K.sy = K.sz = Math.max(0.001, t === TAS ? B * k1 : 0.9 * k1);
        K.isi = D[d + HEAT] > 0 ? Math.max(0, 1 - age / D[d + HEAT]) * 1.1 : 0;
      } else if (t === MIZRAK) {
        const u = Math.min(age, D[d + FLY]), h = age - D[d + FLY], tit = h > 0 ? Math.exp(-h * 5.5) * Math.sin(h * 62) * 0.085 : 0, hiz = Math.sqrt(D[d + VX] * D[d + VX] + D[d + VZ] * D[d + VZ]);
        const egim = h < 0 && hiz > 0.1 ? Math.atan2(hiz, -D[d + VY]) : 0.90;
        K.x = D[d + X] + D[d + VX] * u; K.y = D[d + Y] + D[d + VY] * u - (h > 0 ? 0.22 : 0) - son * 1.9 * B; K.z = D[d + Z] + D[d + VZ] * u;
        K.yaw = D[d + YAW]; K.pitch = -egim + tit; K.roll = tit * 0.6; K.sx = K.sy = K.sz = B; K.isi = h > 0 ? Math.max(0.12, 1.5 * Math.exp(-h * 0.7)) : 1.4;
      } else if (t === SANCAK || t === KAZIK) {
        // Yukarıdan iner, dibine kadar girer, yalpalayıp durur
        const DUS = t === SANCAK ? 0.11 : 0.09, p = Math.min(1, age / DUS), h = Math.max(0, age - DUS), y = Math.exp(-h * 4.2), w = t === SANCAK ? 11 : 17;
        K.x = D[d + X]; K.y = D[d + Y] + (1 - p * p) * (t === SANCAK ? 2.4 : 1.1) - son * son * boyu[parca[s]] * B * 1.05; K.z = D[d + Z];
        K.yaw = D[d + YAW]; K.pitch = 0.17 * y * Math.sin(h * w) + (D[d + SEED] - 0.5) * 0.10; K.roll = 0.12 * y * Math.sin(h * w * 0.83 + 1) + (D[d + SEED] * 7 % 1 - 0.5) * 0.10;
        const b = B * (0.35 + 0.65 * p); K.sx = K.sz = b; K.sy = b; K.isi = D[d + HEAT] * (1 - son);
      } else {
        const p = Math.min(1, age / 0.13), ust = p < 1 ? 1 - (1 - p) * (1 - p) : 1 + 0.10 * Math.exp(-(age - 0.13) * 9) * Math.cos((age - 0.13) * 26), b = boyu[parca[s]] * B;
        K.x = D[d + X]; K.y = D[d + Y] + b * (0.46 - 1.7 * (1 - ust)) - son * son * b * 1.7; K.z = D[d + Z]; K.yaw = D[d + YAW]; K.pitch = D[d + PIT] * (0.4 + 0.6 * p); K.roll = D[d + ROL]; K.sx = K.sy = K.sz = B;
        K.isi = D[d + HEAT] * (0.25 + 0.75 * Math.exp(-age * 1.1)) * (1 - son);
      }
      yaz(s);
    }
  }

  // ---- kare

  /** Yer ve duruşları yazan herkesten sonra çağrılır */
  function gonder() {
    batch.visible = say > 0;
    if (!kirli) return;
    kirli = false; M.needsUpdate = true; C.needsUpdate = true;
  }
  function update() {
    if (canli) oynat(Math.min(0.05, fp.dt));
    if (say) { const e = fp.env; U.uEnvP.value.set(e.night, e.snow, e.wet ?? e.rain, ctx.post?.fade || 0); U.uRuz.value.x = (fp.now / 1000) % 3600; U.uRuz.value.y = 0.55 + 0.75 * e.wind; }
  }
  function temizle() { for (let k = 0; k < ACT; k++) bitir(k); for (let i = 0; i < CAP; i++) birak(i); gonder(); }
  /** Isıtma: her parçadan bir tane, kameranın önünde nokta kadar */
  function goster(ac) {
    temizle();
    if (!ac) return;
    const e = ctx.camera.matrixWorld.elements;
    for (let p = 0; p < PARCA.length; p++) { const i = al(p); K.x = e[12] - e[8] * 3; K.y = e[13] - e[9] * 3; K.z = e[14] - e[10] * 3; K.yaw = K.pitch = K.roll = 0; K.sx = K.sy = K.sz = 0.002; K.isi = 0; yaz(i); }
    update(); gonder();
  }
  function dispose() {
    const g = ctx.son?.gezen, j = g ? g.indexOf(batch) : -1;
    if (j >= 0) g.splice(j, 1);
    batch.removeFromParent(); batch.dispose(); mat.dispose(); depth.dispose();
    for (const t of [base, nrm, orm, maske]) t.dispose();
  }

  return { al, birak, boya, yaz, bagla, tas, ok, mizrak, sancak, kazik, levha, kapat, boyaId, update, gonder, temizle, goster, dispose, yuz, boyu, batch, get say() { return say; }, get calls() { return batch.visible ? 1 : 0; } };
}
