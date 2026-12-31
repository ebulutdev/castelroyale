// Komutan gözü — savaş alanı: asılı adam ağacı, kemikler, ölüler, devrik arabalar, kıyıdaki tekneler, saplanmış oklar.
//
// Yerler scripts/place_props.js ile üretilir (set_<harita>.json), parçalar art/fp/export_props.py ile (prop_set.kfp + tek atlas).
// Bütün parçalar tek toplu ağdır (BatchedMesh): görüntü ve gölge için birer çizim çağrısı. Görünürlük ve ayrıntı cull.js'in
// uzaklığına göre yalnız değişince yazılır; duran sahnede ekran kartına hiçbir şey gitmez (sallanan ipler dışında).
//
// Hiçbiri engel değildir (sunucu bilmez), tek istisna: ctx.propTrees = [[x, z, yarıçap]…] asılı adam ağaçlarının gövdesi; öteki
// ağaçlar gibi yalnız komutanın gövdesine karşı katıdır (motion.js okur). Arabalar ve tekneler zaten kapalı hücrededir.
// Kan ayarı "Kapalı" iken ölüler çizilmez, ağaçta boş ip sallanır (gore.js → level).
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { loadPack, loadTexture } from './pack.js';
import { slicer } from './jobs.js';
import { damp } from './mathpool.js';
import { level } from './gore_level.js';
import cull from './cull.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href, RAD = Math.PI / 180;
const TILT = new Set(['olu_yuzustu', 'olu_sirtustu', 'olu_yan', 'yer_kilic', 'yer_kalkan', 'kirik_kalkan', 'uyluk', 'kaval', 'pazu', 'omurga_parca', 'legen_kemigi', 'zirhli_iskelet', 'devrik_araba', 'barikat', 'saman', 'balya', 'varil', 'halat_kangal', 'kirik_cark']);   // eğime yatanlar
const BODY = /^(olu_|asili)/;
const SINK = { olu_yuzustu: 0.012, olu_sirtustu: 0.012, olu_yan: 0.012, kirik_cark: 0.02, uyluk: 0.012, kaval: 0.012, pazu: 0.012, omurga_parca: 0.01, legen_kemigi: 0.03, kafa_tam: 0.012, kafa_cenesiz: 0.02, kafa_kirik: 0.02, kafes: 0.02, kafes_eksik: 0.03, yelkenli: 0.10, kirik_tekne: 0.10, saman: 0.02 };
// Yerde yatan uzun kemik ve omurga kaynakta diktir: yatırılır (x ekseni çevresinde, derece) ve yarı kalınlığı kadar kaldırılır (m)
const LAY = { uyluk: [90, 0.018], kaval: [90, 0.014], pazu: [90, 0.013], omurga_parca: [82, 0.025], kafes: [74, 0.075], kafes_eksik: [80, 0.07], legen_kemigi: [58, 0.03], kafa_cenesiz: [-14, 0], kafa_kirik: [-10, 0], kirik_cark: [83, 0.03] };
const FAR = 0.95, ROPE = 0.0115, ROPE_LEN = 1.55;       // ROPE_LEN: gerçek metre (sahnedeki ip boyu)

let batch = null, mat = null, depth = null, seen = null, n = 0, maps = [];
let items = [], hangers = [], id = '', shown = -1, grey = null, life = 0;
const U = { uEnvP: { value: new THREE.Vector4() } };
const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), eu = new THREE.Euler();

/** Paket dizisi → ağ (kesirli konuma açılır: BatchedMesh bütün parçaları aynı biçimde ister) */
function geometry(pack, pre, ext) {
  const p = pack.get(`${pre}.pos`), g = new THREE.BufferGeometry(), P = new Float32Array(p.length), k = ext / 32767;
  for (let i = 0; i < p.length; i++) P[i] = p[i] * k;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pack.get(`${pre}.nrm`), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(pack.get(`${pre}.uv`), 2, true));
  g.setIndex(new THREE.BufferAttribute(pack.get(`${pre}.idx`), 1));
  return g;
}

/** İp: üstü 0'da, aşağı doğru; rengi atlastaki halattan bir noktadan alır */
function rope(pack, sides) {
  const uv = pack.get('halat_kangal.hi.uv'), pos = pack.get('halat_kangal.hi.pos');
  let best = 0;                                          // kangalın en üst noktası: gölgede kalmamış lif
  for (let i = 1; i < pos.length / 3; i++) if (pos[i * 3 + 1] > pos[best * 3 + 1]) best = i;
  const P = [], N = [], T = [], I = [], rows = 14, len = ROPE_LEN * pack.meta.scale;
  for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
    const a = i / sides * 2 * Math.PI + j * 0.9, c = Math.cos(a), s = Math.sin(a), r = ROPE * (1 + 0.16 * Math.cos(3 * a));
    P.push(c * r, 0.03 - j / (rows - 1) * (len + 0.03), s * r); N.push(c * 127, 0, s * 127); T.push(uv[best * 2], uv[best * 2 + 1]);
    if (j) { const b = j * sides, k = (i + 1) % sides; I.push(b - sides + i, b + k, b + i, b - sides + i, b - sides + k, b + k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(T), 2, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1));
  return g;
}

/** Kar yukarı bakan yüzde birikir, yağmur koyulaştırıp parlatır */
function patch(m) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uEnvP = U.uEnvP;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (batchingMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
uniform vec4 uEnvP; varying vec3 vWp;
float pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pH(i), pH(i + vec2(1, 0)), f.x), mix(pH(i + vec2(0, 1)), pH(i + vec2(1)), f.x), f.y); }
float pSnow;`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  float up = dot(normal, viewMatrix[1].xyz), n = pN(vWp.xz * 9.0 + vWp.y * 5.0);
  pSnow = uEnvP.y * smoothstep(0.42, 0.78, up + (n - 0.5) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.30 * uEnvP.z * (1.0 - metalnessFactor)), vec3(0.74, 0.79, 0.86), pSnow);
  roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.5, uEnvP.z * 0.8), 0.86, pSnow); metalnessFactor *= 1.0 - pSnow;
}`)
      // Gece: kemik ve deri ay ışığında büsbütün kararmasın
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uEnvP.x * 0.035;');
  };
  m.customProgramCacheKey = () => 'fpProps';
  return m;
}

/** Parçanın duruşu: yer, dönüş, eğime yatma, gömülme */
function pose(ctx, it, out) {
  const G = ctx.ground, [name, x, z, rot, s = 1, dy = 0] = it.src, lay = LAY[name];
  q0.setFromAxisAngle(UP, rot * RAD);
  if (lay) q0.multiply(q1.setFromAxisAngle(X, lay[0] * RAD));
  if (TILT.has(name)) { G.normal(x, z, v1); q0.premultiply(q1.setFromUnitVectors(UP, v1)); }
  it.y = G.height(x, z) - (SINK[name] || 0) + (lay ? lay[1] : 0) + dy;
  return out.compose(v0.set(x, it.y, z), q0, one.clone().setScalar(s));
}

const props = {
  name: 'props',

  async init(ctx) {
    const my = ++life;
    id = ctx.store.mapId || 'm8';
    const r = await fetch(`${DIR}set_${id}.json`);
    if (!r.ok) throw new Error(`set_${id}: ${r.status}`);
    const [set, pack, base, nrm, orm] = await Promise.all([r.json(), loadPack(`${DIR}prop_set.kfp`), ...['base', 'nrm', 'orm'].map((k) => loadTexture(`${DIR}prop_${k}.webp`, ctx.quality.gTier))]);
    maps = [base, nrm, orm];
    if (my !== life) return props.dispose(ctx);
    const parts = pack.meta.parts, breathe = slicer(), use = new Map(), S = pack.meta.scale;
    const known = set.items.filter((it) => parts[it[0]]);
    for (const it of known) use.set(it[0], null);
    if (set.trees.length) use.set('asili', null);
    let V = 0, I = 0;
    for (const k of use.keys()) { const p = parts[k]; V += p.hi.verts + p.lo.verts; I += (p.hi.tris + p.lo.tris) * 3; }
    base.colorSpace = THREE.SRGBColorSpace;
    for (const t of maps) { t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
    mat = patch(new THREE.MeshStandardMaterial({ map: base, normalMap: nrm, roughnessMap: orm, metalnessMap: orm, aoMap: orm, side: THREE.DoubleSide, metalness: 1, roughness: 1 }));
    depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    n = known.length + set.trees.length * 2;
    batch = new THREE.BatchedMesh(n, V + 2 * 14 * 8, I + 2 * 14 * 8 * 6, mat);
    batch.name = 'savaş alanı'; batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = false;
    batch.castShadow = batch.receiveShadow = true; batch.customDepthMaterial = depth; batch.matrixAutoUpdate = false;
    for (const k of use.keys()) {
      const p = parts[k], g = ['hi', 'lo'].map((l) => { const a = geometry(pack, `${k}.${l}`, p[l].ext), i = batch.addGeometry(a); a.dispose(); return i; });
      use.set(k, { hi: g[0], lo: g[1], r: p.r, top: p.top, low: p.low, az: p.lo.tris < 30 });          // az: sade ağı biçimini yitirmiş (saman): tam model çok daha uzağa kalır
      await breathe();
    }
    const line = rope(pack, 7), ropeId = batch.addGeometry(line);
    line.dispose();
    seen = cull.set(n);
    items = []; hangers = []; ctx.propTrees = [];
    const add = (src, name, part) => { const i = batch.addInstance(part.hi), it = { i, src, name, part, lod: 1, on: true, body: BODY.test(name), y: 0 }; items.push(it); return it; };
    for (const src of known) {
      const it = add(src, src[0], use.get(src[0]));
      batch.setMatrixAt(it.i, pose(ctx, it, m4));
      if (src[0] === 'kuru_agac') {
        // Düğüm noktası ağaçla döner; ip ve figür oradan sarkaç gibi sallanır
        const h = pack.meta.hang, a = src[3] * RAD, c = Math.cos(a), s = Math.sin(a), x = src[1] + h[0] * c + h[2] * s, z = src[2] - h[0] * s + h[2] * c, y = it.y + h[1], b = pack.meta.neck;
        const line = add(['ip', x, z, 0], 'ip', { hi: ropeId, lo: ropeId, r: 0.2, top: 0, low: -ROPE_LEN * S }), man = add(['asili', x, z, 0], 'asili', use.get('asili'));
        // Figürün sarkaçtaki yeri: boynu ilmiğe oturur
        const local = new THREE.Matrix4().makeTranslation(0, -ROPE_LEN * S, 0).multiply(new THREE.Matrix4().makeRotationY(200 * RAD)).multiply(new THREE.Matrix4().makeTranslation(-b[0] + 0.03 * S, -b[1] - 0.115 * S, -b[2] + 0.055 * S));
        line.y = man.y = y;
        hangers.push({ x, y, z, line, man, local, yaw: a + 0.24, t: x * 1.7 + z, sway: 1 });
        ctx.propTrees.push([src[1], src[2], 0.40]);
      }
    }
    for (const it of items) {
      const p = it.part, hang = it.name === 'ip' || it.name === 'asili', r = Math.max(0.12, p.r) + (hang ? 0.4 : 0), h = hang ? 1.2 : Math.max(0.1, p.top);
      const big = Math.max(p.r, p.top), k = big > 1.6 ? 1.2 : big > 0.7 ? 0.62 : big > 0.34 ? 0.42 : 0.24;      // küçük parça uzakta zaten bir iki pikseldir
      it.near = (5 + 7 * Math.min(1.8, big)) * (p.az ? 3 : 1);
      seen.put(it.i, it.src[1], hang ? it.y - 1.1 : it.y + h / 2, it.src[2], Math.hypot(r, h / 2) + 0.1, it.y + h + 0.05, r, k * FAR);
    }
    batch.computeBoundingSphere();
    ctx.root.add(batch);
    ctx.props = props;
    shown = -1;
    props.update(ctx);
  },

  /** Toplu ağ hazır; ip ve görünürlük ilk karede yazılır */
  enter() { shown = -1; },

  update(ctx) {
    if (!batch) return;
    const e = fp.env, u = U.uEnvP.value, lv = level(), blood = lv !== 0;
    u.set(e.night, e.snow, e.wet, 0);
    cull.test(ctx, seen, n, ctx.quality.drawDist);
    const near = (ctx.quality.yapiDist ?? ctx.quality.unitHiDist * 1.5) / 30, all = shown !== lv;
    shown = lv;
    for (let k = 0; k < items.length; k++) {
      const it = items[k], on = seen.vis[it.i] === 1 && (blood || !it.body);
      if (on !== it.on || all) { it.on = on; batch.setVisibleAt(it.i, on); }
      if (!on) continue;
      const d = seen.dist[it.i], lod = d < it.near * near * (it.lod ? 1.08 : 1) ? 1 : 0;
      if (lod !== it.lod) { it.lod = lod; batch.setGeometryIdAt(it.i, lod ? it.part.hi : it.part.lo); }
    }
    for (let k = 0; k < hangers.length; k++) {
      const h = hangers[k];
      if (!h.line.on && !h.man.on) continue;
      h.t += fp.dt; h.sway = damp(h.sway, 0.55 + 1.6 * e.wind, 0.6, fp.dt);
      const a = h.sway * RAD, w = h.t * 2.05;            // 1,1 m'lik ipin kendi salınımı
      eu.set(a * (1.3 + 1.9 * Math.sin(w + 0.7)), h.yaw + a * 7 * Math.sin(w * 0.42), a * (1.6 + 2.6 * Math.sin(w)), 'YXZ');
      m4.makeRotationFromEuler(eu).setPosition(h.x, h.y, h.z);
      batch.setMatrixAt(h.line.i, m4);
      if (h.man.on) batch.setMatrixAt(h.man.i, m4.multiply(h.local));
    }
  },

  dispose(ctx) {
    life++;
    batch?.removeFromParent(); batch?.dispose(); mat?.dispose(); depth?.dispose();
    for (const t of maps) t.dispose();
    batch = mat = depth = seen = null; maps = []; items = []; hangers = []; n = 0;
    if (ctx.props === props) ctx.props = null;
    ctx.propTrees = null;
  },

  /** Denetim için */
  stats() { let on = 0, hi = 0; for (const it of items) if (it.on) { on++; hi += it.lod; } return { items: items.length, on, hi, asili: hangers.length }; },
};

export default props;
