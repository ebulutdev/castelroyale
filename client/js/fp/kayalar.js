// Komutan gözü — arazinin iri parçaları: dağ ve kıyı kayaları, yamaç taşları, kütükler; bölge süsleri (dikilitaş halkası, altın damarı,
// çapulcu ocağı, kuyu, köprü). Kuşbakışındaki haritayı çizen modelin kendisidir (art/gorsel/doga.py), aynı yerlerde durur.
//
// Yerler harita paketindedir (map_<harita>.kfp meta: kaya, ozel; art/fp/export_map.py yazar), ağlar ve ortak doku doga_set.kfp +
// doga_base|nrm.webp (art/gorsel/fp_yapi.py → fp_doga.py). Hepsi tek toplu ağ: görüntü ve gölge için birer çizim çağrısı.
// Çarpışma: motion_data.js aynı ağlardan dışbükey engel çıkarır. ctx.dogaAtes: yanan ocak ve mangallar (structures.js çizer).
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { loadPack, loadTexture } from './pack.js';
import { slicer } from './jobs.js';
import cull from './cull.js';
import { cevre, kalkti } from './yerlesim.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href, R2 = Math.SQRT1_2;
// Süsün ateşleri, modelin kendi ekseninde (Blender x, y, z) ve boyu
const ATES = { goblin: [[0, 0, 0.10, 0.44]], kopru: [[-1.86, -0.85, 0.93, 0.13], [-1.86, 0.85, 0.93, 0.13], [1.86, -0.85, 0.93, 0.13], [1.86, 0.85, 0.93, 0.13]] };
const UZAK = { dag: 1.5, kaya: 0.7, kutuk: 0.5, kuyu: 0.9 };          // görüş uzaklığının kaç katına dek çizilir (yoksa 1.3)

const PARLAK = { kaya: 1.8, kutuk: 1.35 };       // küçük taşın dokusu dipte kaldığından koyu pişer: dağ kayasıyla aynı aydınlığa çıkar
const GOBEK = [0, -0.70, 1.532], MIL = new THREE.Vector3(-R2, 0, -R2), HIZ = 1.18;          // değirmen: mil ucu (Blender ekseni), dönüş ekseni, rad/sn (kuşbakışıyla aynı hız)
const SUS = /^(rune|damar|goblin|kuyu|degirmen|kanat)/;                    // üstüne yapı kurulunca kalkar

const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), Q4 = new THREE.Quaternion(), BIR = new THREE.Vector3(1, 1, 1);
let batch = null, mat = null, depth = null, maps = [], items = [], seen = null, life = 0, sonV = -1, cx = null, kanat = [];
const U = { uEnvK: { value: new THREE.Vector4() } };

function geometry(pack, pre, ext) {
  const p = pack.get(`${pre}.pos`), g = new THREE.BufferGeometry(), P = new Float32Array(p.length), k = ext / 32767;
  for (let i = 0; i < p.length; i++) P[i] = p[i] * k;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pack.get(`${pre}.nrm`), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(pack.get(`${pre}.uv`), 2, true));
  g.setIndex(new THREE.BufferAttribute(pack.get(`${pre}.idx`), 1));
  return g;
}

/** Nesne uzayında pişmiş normal; yakında ince taş dokusu; kar yukarı bakan yüzde, yağmurda koyu ve parlak; rün ve kor ışır, altın metaldir */
function patch(m, nrm) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uEnvK = U.uEnvK; s.uniforms.uNrmK = { value: nrm };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWk, vNk; varying mat3 vMk; varying float vTk;')
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
vWk = (batchingMatrix * vec4(transformed, 1.0)).xyz; vNk = normal;
{ vec3 k = vec3(dot(batchingMatrix[0].xyz, batchingMatrix[0].xyz), dot(batchingMatrix[1].xyz, batchingMatrix[1].xyz), dot(batchingMatrix[2].xyz, batchingMatrix[2].xyz));
  vMk = mat3(batchingMatrix[0].xyz / k.x, batchingMatrix[1].xyz / k.y, batchingMatrix[2].xyz / k.z); vTk = fract(batchingMatrix[3].x * 0.37 + batchingMatrix[3].z * 0.73); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
uniform vec4 uEnvK; uniform sampler2D uNrmK; varying vec3 vWk, vNk; varying mat3 vMk; varying float vTk;
float kH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float kN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kH(i), kH(i + vec3(1,0,0)), f.x), mix(kH(i + vec3(0,1,0)), kH(i + vec3(1,1,0)), f.x), f.y), mix(mix(kH(i + vec3(0,0,1)), kH(i + vec3(1,0,1)), f.x), mix(kH(i + vec3(0,1,1)), kH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float kIsik, kAltin, kKar; vec3 kNrm;`)
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
{
  vec3 g = normalize(vNk), n = texture2D(uNrmK, vMapUv).xyz * 2.0 - 1.0; n = normalize(n + g * 0.05); if (dot(n, g) < -0.1) n = -n;
  kNrm = normalize(vMk * n);
  vec3 c = diffuseColor.rgb;
  float kor = smoothstep(0.45, 0.7, c.r) * smoothstep(0.30, 0.18, c.b / max(c.r, 0.001)) * smoothstep(0.55, 0.40, c.g / max(c.r, 0.001)), run = smoothstep(0.35, 0.6, c.b) * smoothstep(0.45, 0.25, c.r / max(c.b, 0.001));
  kIsik = max(kor, run);
  kAltin = (1.0 - kIsik) * smoothstep(0.16, 0.30, c.r) * smoothstep(0.42, 0.26, c.b / max(c.r, 0.001)) * smoothstep(0.50, 0.58, c.g / max(c.r, 0.001));
  float uz = length(vViewPosition), yak = 1.0 - smoothstep(6.0, 16.0, uz);
  if (yak > 0.0) {                         // dokunun bittiği yerde taşın kendi pürüzü
    float a = kN(vWk * 26.0), b = kN(vWk * 71.0 + 3.0), e = 0.012;
    c *= 1.0 + yak * ((a - 0.5) * 0.34 + (b - 0.5) * 0.30) * (1.0 - kIsik);
    vec3 q = vec3(kN((vWk + vec3(e, 0, 0)) * 26.0), kN((vWk + vec3(0, e, 0)) * 26.0), kN((vWk + vec3(0, 0, e)) * 26.0)) - a;
    kNrm = normalize(kNrm - (q - kNrm * dot(q, kNrm)) * 1.1 * yak * (1.0 - kIsik));
  }
  c *= 0.90 + 0.20 * vTk;
  c = min(c * vColor.rgb, vec3(1.0));      // taşın kuşbakışındaki tonu (kopya başına)
  float p = kN(vWk * vec3(5.0, 7.0, 5.0)) * 0.6 + kN(vWk * 15.0) * 0.4;
  kKar = uEnvK.y * smoothstep(0.32, 0.70, kNrm.y + (p - 0.5) * 0.55) * (1.0 - kIsik);
  c = mix(c * (1.0 - 0.34 * uEnvK.z), vec3(0.76, 0.81, 0.88), kKar);
  diffuseColor.rgb = c;
}`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.92, 0.55, uEnvK.z * 0.7), 0.32, kAltin); roughnessFactor = mix(roughnessFactor, 0.86, kKar);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.75 * kAltin * (1.0 - kKar);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * kNrm);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * (kIsik * (0.9 + 2.6 * uEnvK.x) * (0.85 + 0.15 * sin(uEnvK.w * 1.7 + vWk.x)) + kAltin * 0.10 + 0.03 * uEnvK.x);');
  };
  m.customProgramCacheKey = () => 'fpKayalar';
  return m;
}

const kayalar = {
  name: 'kayalar',

  async init(ctx) {
    const my = ++life, map = await loadPack(`${DIR}map_${ctx.store.mapId || 'm8'}.kfp`), L = [...(map.meta.kaya || []), ...(map.meta.ozel || [])];
    cx = ctx;
    for (const [ad, x, z, y, don] of map.meta.ozel || []) if (ad === 'degirmen_0') {          // dönen kanat ayrı ağdır: göbeği külahın önünde
      const u = R2 * (GOBEK[1] - GOBEK[0]), w = R2 * (GOBEK[0] + GOBEK[1]), C = Math.cos(don), S = Math.sin(don);
      L.push(['kanat_0', x + u * C + w * S, z - u * S + w * C, y + GOBEK[2], don]);
    }
    if (!L.length) return;
    const [pack, base, nrm] = await Promise.all([loadPack(`${DIR}doga_set.kfp`), loadTexture(`${DIR}doga_base.webp`, ctx.quality.gTier), loadTexture(`${DIR}doga_nrm.webp`, ctx.quality.gTier)]);
    maps = [base, nrm];
    if (my !== life) return kayalar.dispose(ctx);
    base.colorSpace = THREE.SRGBColorSpace;
    for (const t of maps) t.anisotropy = (ctx.quality.gTier ?? ctx.quality.tier) === 'high' ? 8 : 4;
    const parts = pack.meta.parts, breathe = slicer(), use = new Map(), list = L.filter((r) => parts[r[0]]);
    let V = 0, I = 0;
    for (const r of list) if (!use.has(r[0])) { const p = parts[r[0]]; use.set(r[0], null); V += p.hi.verts + p.lo.verts; I += (p.hi.tris + p.lo.tris) * 3; }
    mat = patch(new THREE.MeshStandardMaterial({ map: base, roughness: 1, metalness: 0 }), nrm);
    depth = new THREE.MeshDepthMaterial();
    batch = new THREE.BatchedMesh(list.length, V, I, mat);
    batch.name = 'kayalar'; batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = false;
    batch.castShadow = batch.receiveShadow = true; batch.customDepthMaterial = depth; batch.matrixAutoUpdate = false;
    for (const k of use.keys()) {
      const p = parts[k], g = ['hi', 'lo'].map((l) => { const a = geometry(pack, `${k}.${l}`, p[l].ext), i = batch.addGeometry(a); a.dispose(); return i; });
      use.set(k, { hi: g[0], lo: g[1], r: p.r, top: p.top, low: p.low });
      await breathe();
      if (my !== life) return kayalar.dispose(ctx);
    }
    seen = cull.set(list.length);
    items = []; ctx.dogaAtes = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), renk = new THREE.Color(), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (const [ad, x, z, y, don, sx = 1, sy = 1, sz = 1, ton = 1] of list) {
      const p = use.get(ad), i = batch.addInstance(p.hi), tur = ad.slice(0, ad.lastIndexOf('_')), R = p.r * Math.max(sx, sz), h = p.top * sy, taban = Math.max(p.low * sy, -0.4);
      batch.setColorAt(i, renk.setScalar(ton * (PARLAK[tur] || 1)));
      batch.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(UP, don), s.set(sx, sy, sz)));
      seen.put(i, x, y + (h + taban) / 2, z, Math.hypot(R, (h - taban) / 2) * 1.15 + 0.2, y + h, R, UZAK[tur] ?? 1.3);
      const it = { i, p, lod: 1, on: true, near: 9 + 9 * Math.min(2, R), sus: SUS.test(ad), x, z, gizli: false };
      items.push(it);
      if (tur === 'kanat') kanat.push({ it, y, q0: q.clone() });
      for (const [a, b, c, f] of ATES[tur] || []) {
        const u = R2 * (b - a), w = R2 * (a + b), C = Math.cos(don), S = Math.sin(don);
        ctx.dogaAtes.push([x + u * C + w * S, y + c, z - u * S + w * C, f, ctx.dogaAtes.length * 0.31, it]);
      }
    }
    batch.computeBoundingSphere();
    ctx.root.add(batch);
    kayalar.update(ctx);
  },

  onState(st) {
    if (!batch) return;
    const v = cevre(cx, st).v;
    if (v === sonV) return;
    sonV = v;
    for (const it of items) if (it.sus) it.gizli = kalkti(it.x, it.z);
  },

  update(ctx) {
    if (!batch) return;
    for (const k of kanat) if (k.it.on) batch.setMatrixAt(k.it.i, M4.compose(V3.set(k.it.x, k.y, k.it.z), Q4.setFromAxisAngle(MIL, fp.now * 0.001 * HIZ).premultiply(k.q0), BIR));
    const e = fp.env;
    U.uEnvK.value.set(e.night, Math.max(e.snow, e.cover || 0), e.wet || 0, fp.now * 0.001 % 1000);
    cull.test(ctx, seen, items.length, ctx.quality.drawDist);
    const yak = (ctx.quality.yapiDist ?? ctx.quality.unitHiDist * 1.5) / 30;
    for (let k = 0; k < items.length; k++) {
      const it = items[k], on = seen.vis[it.i] === 1 && !it.gizli;
      if (on !== it.on) { it.on = on; batch.setVisibleAt(it.i, on); }
      if (!on) continue;
      const lod = seen.dist[it.i] < it.near * yak * (it.lod ? 1.08 : 1) ? 1 : 0;
      if (lod !== it.lod) { it.lod = lod; batch.setGeometryIdAt(it.i, lod ? it.p.hi : it.p.lo); }
    }
  },

  dispose(ctx) {
    life++;
    batch?.removeFromParent(); batch?.dispose(); mat?.dispose(); depth?.dispose();
    for (const t of maps) t.dispose();
    batch = mat = depth = seen = null; maps = []; items = []; kanat = []; sonV = -1; cx = null;
    ctx.dogaAtes = null;
  },

  /** Denetim için */
  stats() { let on = 0, hi = 0; for (const it of items) if (it.on) { on++; hi += it.lod; } return { items: items.length, on, hi }; },
};

export default kayalar;
