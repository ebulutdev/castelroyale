// Komutan gözü — yapıların altındaki ezilmiş toprak, taş döşeme, patika ve pençe izleri.
// Resimler art/gorsel/fp_yama.py ile kuşbakışındaki modellerin tam tepeden çizimidir (yama.webp + yama_n.webp + yama.json).
// Hepsi tek örnekli ağdır (tek çizim çağrısı): zemini izleyen ızgaralar, zeminin üstüne saydam biner. Karda silinir, yağmurda koyulaşır.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { loadBitmap, loadPack } from './pack.js';
import { cevre, cevreSil } from './yerlesim.js';
import { atmo, DAMLA } from './sky.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href, EN_COK = 2048, N = 8, UZAK = 70;
const TASLI = /^(y_y|yer_kamp_|yer_tower_)[345]/;
let ctx = null, mesh = null, F = null, boyX = 1, boyY = 1, surum = -1, atY = null, atU = null, mat = null, tex = [], omur = 0, sonX = 1e9, sonZ = 1e9;
const U = { uHeight: { value: null }, uHeightK: { value: new THREE.Vector4() }, uNrm: { value: null }, uKar: { value: 0 }, uYagmur: { value: 0 }, uTime: atmo.uTime, uYagis: atmo.uYagis };

const VERT = /* glsl */`
attribute vec4 iYer, iUv; uniform sampler2D uHeight; uniform vec4 uHeightK; varying vec2 vYU; varying vec4 vYD; varying vec3 vYN, vYW;
float yh(vec2 w) { return texture2D(uHeight, (w - uHeightK.xy) * uHeightK.zw).r; }`;
const FRAG = /* glsl */`
uniform sampler2D uNrm; uniform float uKar, uYagmur; varying vec2 vYU; varying vec4 vYD; varying vec3 vYN, vYW; float yRough, ySu; uniform float uTime, uYagis;
${DAMLA}
float yh1(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float yn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(yh1(i), yh1(i + vec2(1, 0)), f.x), mix(yh1(i + vec2(0, 1)), yh1(i + vec2(1, 1)), f.x), f.y); }`;

function malzeme() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, transparent: true, depthWrite: false, map: tex[0] });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', `
vec2 yw = iYer.xy + position.xz * iYer.z; float y0 = yh(yw);
vec3 objectNormal = normalize(vec3(yh(yw - vec2(0.35, 0.0)) - yh(yw + vec2(0.35, 0.0)), 0.7, yh(yw - vec2(0.0, 0.35)) - yh(yw + vec2(0.0, 0.35))));
vYN = objectNormal; vYU = iUv.xy + (position.xz * 0.5 + 0.5) * iUv.zw; vYD = vec4(sign(iUv.z), abs(iYer.w), 0.0, step(iYer.w, 0.0)); vYW = vec3(yw.x, y0, yw.y);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(yw.x, y0 + 0.014, yw.y);')
      .replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); { float d = length(mvPosition.xyz); vYD.z = d;
gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.005 - 0.035 / max(d, 0.1)), 1.0); }`);        // zemin ağının altında kalmasın
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', `
vec4 yc = texture2D(map, vYU); float yk = yn(vYW.xz * 5.0) * 0.6 + yn(vYW.xz * 17.0) * 0.4;
float yderz = vYD.w > 0.5 && uYagmur > 0.01 ? smoothstep(0.30, 0.52, 1.0 - dot(yc.rgb, vec3(1.0)) / max(dot(texture2D(map, vYU, 4.0).rgb, vec3(1.0)), 0.01)) : 0.0;          // çevresinden koyu olan yer taşların arasıdır
yc.rgb *= 0.86 + 0.28 * yn(vYW.xz * 38.0) * (1.0 - smoothstep(4.0, 16.0, vYD.z)) + 0.14 * smoothstep(4.0, 16.0, vYD.z);
yc.rgb *= 1.0 - 0.15 * uYagmur; yRough = 0.95 - 0.45 * uYagmur;
// Birikinti: basılmış toprağın çukurunda, taş yolda derzde göğü yansıtan su; yağarken yüzü halkalanır
float ybol = yn(vYW.xz * 1.15 + 7.0) * 0.66 + yn(vYW.xz * 3.1) * 0.34;
ySu = uYagmur * mix(smoothstep(0.50, 0.58, ybol), 0.85 * smoothstep(0.34, 0.50, ybol) * yderz, vYD.w) * smoothstep(0.35, 0.75, yc.a) * smoothstep(0.95, 0.985, vYN.y);
yc.rgb = mix(yc.rgb, vec3(0.24, 0.27, 0.30), ySu); yRough = mix(yRough, 0.04, ySu);
float ykar = smoothstep(0.10, 0.75, uKar * 1.25 - yk * 0.45); yc.rgb = mix(yc.rgb, vec3(0.80, 0.85, 0.92), ykar * 0.6); yc.a *= (1.0 - 0.94 * ykar) * vYD.y * (1.0 - smoothstep(${(UZAK * 0.8).toFixed(1)}, ${UZAK.toFixed(1)}, vYD.z));
diffuseColor = vec4(yc.rgb * diffuse, yc.a); if (yc.a < 0.012) discard;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = yRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.55 * ySu;')          // sığ suyun aynası: dik bakışta da gök seçilsin
      .replace('#include <normal_fragment_maps>', '{ vec3 t = texture2D(uNrm, vYU).xyz * 2.0 - 1.0; normal = normalize(mat3(viewMatrix) * normalize(vYN * t.z + vec3(t.x * vYD.x, 0.0, t.y) * 1.25 * (1.0 - ySu))); if (ySu > 0.05) { vec2 dm = uYagis > 0.02 && vYD.z < 14.0 ? (damla(vYW.xz * 3.1, uTime, uYagis) + damla(vYW.xz * 4.3 + 2.7, uTime * 1.2, uYagis)) * 0.30 * smoothstep(14.0, 5.0, vYD.z) : vec2(0.0); normal = normalize(mix(normal, mat3(viewMatrix) * normalize(vec3(-dm.x, 1.0, -dm.y)), ySu)); } }');
  };
  return m;
}

/**
 * Yakındaki yamalar tampona: önce patikalar, üstüne yapıların kendi zemini.
 * Yer yetmezse yakından uzağa seçilir, uzaktaki eksilir. Çizim sırası her zaman listenin sırasıdır: yürürken üstteki taş alta geçmez.
 */
function yaz(C) {
  const { x: px, z: pz } = fp.p, Y = atY.array, V = atU.array, L = []; let n = 0;
  sonX = px; sonZ = pz;
  const bak = (e, guc) => {
    const d = (e.x - px) ** 2 + (e.z - pz) ** 2;
    if (F[e.ad] && d <= (UZAK + 14) ** 2) L.push({ e, guc, d, i: L.length });
  };
  for (const e of C.liste) if (e.ad[0] === 'y') bak(e, 0.92);
  for (const e of C.yer) bak(e, 1);
  if (L.length > EN_COK) { L.sort((a, b) => a.d - b.d); L.length = EN_COK; L.sort((a, b) => a.i - b.i); }
  for (const { e, guc } of L) {
    const f = F[e.ad], o = n++ * 4;
    Y[o] = e.x; Y[o + 1] = e.z; Y[o + 2] = f[3]; Y[o + 3] = TASLI.test(e.ad) ? -guc : guc;          // eksi: taş döşeme (birikinti derzde)
    const u0 = f[0] / boyX, v0 = 1 - f[1] / boyY, su = f[2] / boyX, sv = f[2] / boyY;          // doku ters yüklenir: üst satır v = 1
    V[o] = e.f ? u0 + su : u0; V[o + 1] = v0; V[o + 2] = e.f ? -su : su; V[o + 3] = -sv;
  }
  mesh.geometry.instanceCount = n; mesh.visible = n > 0;
  atY.needsUpdate = atU.needsUpdate = true;
}

export default {
  name: 'yamalar',

  async init(c) {
    ctx = c; const id = ++omur;
    const doku = async (ad, renk) => { const b = await loadBitmap(`${DIR}${ad}`, { imageOrientation: 'flipY' }), t = new THREE.Texture(b); t.flipY = false; t.premultiplyAlpha = false; if (renk) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = c.quality.tier === 'high' ? 8 : 4; t.onUpdate = () => { b.close(); t.onUpdate = null; }; t.needsUpdate = true; return t; };
    const [a, n, j, harita] = await Promise.all([doku('yama.webp', true), doku('yama_n.webp', false), fetch(`${DIR}yama.json`).then((r) => r.json()), loadPack(new URL(`map_${c.store.mapId}.kfp`, DIR).href)]);
    if (id !== omur) { a.dispose(); n.dispose(); return; }
    tex = [a, n]; F = j.f; boyX = j.boyX || j.boy; boyY = j.boyY || j.boy; U.uNrm.value = n;
    const M = harita.meta, dx = (M.x1 - M.x0) / (M.cols - 1), dz = (M.z1 - M.z0) / (M.rows - 1);
    U.uHeightK.value.set(M.x0 - dx / 2, M.z0 - dz / 2, 1 / (dx * M.cols), 1 / (dz * M.rows));
    const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], w = N + 1;
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) pos.push(x / N * 2 - 1, 0, z / N * 2 - 1);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const o = z * w + x; idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = 0;
    [atY, atU] = ['iYer', 'iUv'].map((k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(EN_COK * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); return q; });
    mat = malzeme(); mesh = new THREE.Mesh(g, mat);
    mesh.name = 'fpYamalar'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = -3; mesh.visible = false;
    c.root.add(mesh); surum = -1;
  },

  onState(st) {
    if (!mesh || !st) return;
    const C = cevre(ctx, st);
    if (C.v !== surum || Math.abs(fp.p.x - sonX) + Math.abs(fp.p.z - sonZ) > 8) { surum = C.v; yaz(C); }
  },

  update(c) {
    if (!mesh) return;
    if (c.ground?.heightTex) U.uHeight.value = c.ground.heightTex;
    U.uKar.value = Math.max(fp.env.snow * 0.85, fp.env.cover * 0.95) || 0; U.uYagmur.value = fp.env.wet || 0;
  },

  dispose() {
    omur++; cevreSil();
    if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mat.dispose(); }
    for (const t of tex) t.dispose();
    tex = []; mesh = mat = F = atY = atU = null; U.uNrm.value = U.uHeight.value = null; surum = -1;
  },
};
