// Komutan gözü — oyuncunun gördüğü gövde: at boynu, zırhlı kollar, mızrak, kalkan, dizginler ve flama.
// Model ve klipler: art/fp/export_viewmodel.py → assets/fp/fp_rider.kfp + fp_rider_{base,nrm,orm}.webp
//
//  * Ağ KAMERANIN çocuğudur. Kollar kamera uzayında durur (sarsıntı elde titreme yapmaz); at, dünyadaki yerinden kamera
//    uzayına çevrilir (aşağı bakınca boyun yerinde kalır). Kemikler her kare işlemcide birleşip tek uniform dizisiyle gider.
//  * Klipler ebeveyne göre dönüş + konumdur. Geçişte görünen pozla yeni hedefin farkı (hızıyla birlikte) yay gibi söner:
//    hangi pozdan hangisine geçilirse geçilsin sıçrama olmaz.
//  * Saldırı klibi fp.c.swingAt/swingHitAt'e oturur; fp.hitStop yalnız bu klibi tutar, sonra kaybedilen süre kapanır.
//  * Yetenek klibi (kind 'cast') fp.c.cast'ın saatiyle yürür: hazırlık vuruş anına oturur, onay gecikirse el gerilmenin tepesinde
//    en çok APEX_HOLD bekler, sonra yavaşça iner; 'strike' geldiği karede darbe pozuna geçer. Boru, sancak ve atılan mızrak
//    klibin başlığındaki horn / sancak / nolance aralığında görünür ya da kaybolur (ayrı kemikler, ölçekle).
//  * Ağırlık: vuruş karesinde klip STOP kadar takılı kalır (kalan süre sonra kapanır, denetim aynı anda döner), kollar kısa ve sert
//    titrer; mızrağın sapı ve atın yelesi ucun / başın ivmesiyle esner. At şaha kalkınca binicisiyle birlikte yükselir, dizgin gerilir.
//  * Derinlik: yakın parçalar kendi yakın düzlemiyle hep önde çizilir; mızrak 0,8 m'den ötede gerçek derinliğe geçer ki
//    ucu düşmana ve duvara gerçekten girsin.
//  * Aşınma: darbe çiziği, çamur ve kar dokuya değil gölgelendiricideki uWear'a yazılır (wear); modele yapışık durur.
//  * Yere düşen gölge komutanın dışarıdan görünen modelidir (unit_commander, yalnız gölge geçişinde çizilir).
//
// viewmodel.tip: mızrak ucunun dünya konumu (Vector3). fp.cam.bobX/bobY/bobRoll'un tek yazarı burasıdır.
import * as THREE from '../../vendor/three.module.js';
import { fp, MODE, on } from './state.js';
import { loadPack, loadTexture } from './pack.js';
import { clothTone } from './units_mat.js';
import { level } from './gore_level.js';
import { eyePose, FOV } from './camera.js';
import { CLIPS, APEX_HOLD, COLORS } from './ability_contract.js';
import { hypot, scratch, clamp, clamp01, damp, dampAngle, lerp, smoothstep, spring, noise1 } from './mathpool.js';

const S = 0.72;                               // modelin sahne ölçeği (export_viewmodel.py SCALE)
const SWINGS = [null, 'thrust', 'sweepR', 'sweepWide', 'heavy'];
const PEN = 4, PEN_SEG = 0.16 * S, PEN_H = 1 / 120;
const REIN = 7, REIN_STEP = 0.15 * S;
const LATE_MS = 220;                          // onaysız kalan el bu sürede iner
const AIMED = { [CLIPS.spear]: 1, [CLIPS.spearHold]: 1, [CLIPS.spearThrow]: 1, [CLIPS.breach]: 1 };       // kollar bakışı tam izler: uç nişanda
const THUD = { quake: 0.9, banner: 0.55, doom: 1.7, shieldwall: 0.35 };    // vuruşta kolların çöküşü
const STOP = { shieldwall: 45, quake: 45, banner: 40, doom: 80 }, STOP_CATCH = 110;                      // ms: darbe pozunda takılma ve bu gecikmenin kapanma süresi
const JOLT = { warcry: 0.5, shieldwall: 1.5, quake: 1.9, breach: 0.7, spear: 0.6, banner: 1.4, doom: 2.8 };        // rad/sn: vuruşta kolların titremesi
const REAR_RISE = 0.42;                       // m/rad: at şaha kalkınca göz ve at birlikte yükselir (nişan açısı değişmez)
const FLEX_MAX = 0.085, MANE_MAX = 0.085;     // m: sap ucunun ve yele ucunun en çok esnemesi
const SHADOW_SKIP = 2.2;                      // m: komutanın kendi gölge gövdesi görünüm modelini karartmasın
const TAU = Math.PI * 2;

const { v: [v1, v2, v3, X, Y, Z, P, O], q: [q1, q2, camQ, camQi], e: [euler] } = scratch('viewmodel');
euler.order = 'YXZ';

// ---------------------------------------------------------------- gölgelendirici

const VERT_PARS = /* glsl */`
attribute vec4 ext, skin;                     // ext: kemik, metal, pürüz (255 = plaka kenarı), takım · skin: ikinci kemik, ağırlığı, dalgalanma, kumaş parıltısı
uniform vec4 uBones[BONES * 3]; uniform float uExt, uTime, uSkip, uZoom; uniform vec2 uWave, uFlex; uniform vec3 uMane;
varying vec3 vCloth, vVmP; varying float vPart;         // vPart: + temrende dipten uca, - boynuzda ağızlıktan ağza
void vmSkin(out vec3 p, out vec3 n) {
  int a = int(ext.x) * 3, b = int(skin.x) * 3;
  float w = skin.y / 255.0;
  vec4 r0 = mix(uBones[a], uBones[b], w), r1 = mix(uBones[a + 1], uBones[b + 1], w), r2 = mix(uBones[a + 2], uBones[b + 2], w);
  vec4 q = vec4(position * uExt, 1.0);
  if (skin.z > 0.0) {                         // yele ve kumaş ucu: rüzgâr dalgası + adımda savrulma
    float f = skin.z / 255.0, k = q.z * 17.0 + q.y * 9.0 + q.x * 23.0;
    q.xyz += f * vec3(sin(uTime * 7.0 + k) * uWave.x, uWave.y + sin(uTime * 9.0 + k * 1.7) * uWave.x * 0.5, cos(uTime * 5.0 + k) * uWave.x * 0.4);
    if (ext.x < 6.5) q.xyz += f * uMane;      // atın yelesi: başın ivmesine geriden uyar
  }
  if (abs(ext.x - LANCE) < 0.5) { float d = (q.y - LANCE_Y) / LANCE_L; q.xz += uFlex * d * d; }       // sap tutuştan uca doğru esner
  vVmP = position * uExt;                     // iz ve leke modele yapışık durur
  vPart = abs(ext.x - LANCE) < 0.5 ? max(0.0, (vVmP.y - BLADE0) / BLADE_H) : abs(ext.x - HORN) < 0.5 && ext.y < 1.0 && ext.z < 150.0 ? min(-0.001, (vVmP.y - HORN0) / HORN_H) : 0.0;
  p = vec3(dot(r0, q), dot(r1, q), dot(r2, q));
  n = normalize(vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal) + 1e-9));      // sıfıra ölçeklenen eşyada tanımsız kalmasın
}
#include <common>`;

const VERT_DEPTH = /* glsl */`
#include <project_vertex>
gl_Position.xy *= uZoom;                      // koşuda açılan görüş açısı elleri küçültmesin
{
  float near = 0.5 * gl_Position.w - 0.03;    // kendi yakın düzlemi (2 cm); dünyadaki her şeyin önünde
  bool lance = abs(ext.x - LANCE) < 0.5 || ext.x >= PEN0 && ext.x < PEN0 + 4.0;
  gl_Position.z = lance ? mix(near, gl_Position.z, smoothstep(0.75, 1.1, gl_Position.w)) : near;
}`;

const FRAG_PARS = /* glsl */`
uniform vec3 uTeam, uTipC; uniform float uWet, uTime; uniform vec2 uTip; varying float vPart;       // uTip: mızrak ucunda parıltı, kıvılcım
uniform vec4 uWear; uniform vec2 uBlood;      // uWear: kar, çamur, darbe izi, gece · uBlood: temrende, eldiven ve kalkanda (0..1)
varying vec3 vCloth, vVmP;                                              // takım maskesi, kumaş parıltısı, plaka kenarı · dinlenme konumu
float vmHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vmNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vmHash(i), vmHash(i + vec3(1, 0, 0)), f.x), mix(vmHash(i + vec3(0, 1, 0)), vmHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(vmHash(i + vec3(0, 0, 1)), vmHash(i + vec3(1, 0, 1)), f.x), mix(vmHash(i + vec3(0, 1, 1)), vmHash(i + vec3(1)), f.x), f.y), f.z);
}
#include <common>`;

const FRAG_COLOR = /* glsl */`
#include <map_fragment>
bool vmHair = abs(vCloth.x - 0.5) < 0.1;                               // yele: ORM'nin metal kanalı tel maskesidir
if (vmHair && texture2D(metalnessMap, vMetalnessMapUv).b < 0.42) discard;
float vmTeam = vmHair ? 0.0 : vCloth.x;
{
  // Takım kumaşı ve boyası: dokunun mavisi × açıklığı → sahip rengi (altın işleme, tahta ve aşınma kendi renginde kalır).
  // Boya kenarındaki karışık tekseller bitişik açık bordürün açıklığını taşır: renk orada boyanınkini aşmaz, yoksa şeridin kenarı ışır
  float hi = max(diffuseColor.r, diffuseColor.g), blue = smoothstep(0.04, 0.32, (diffuseColor.b - hi) / max(diffuseColor.b, 0.004));
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  if (vPart < 0.0) {                          // öküz boynuzu: ağızlık yanı koyu, ağza doğru kemik rengi, boyuna damarlı
    float t = -vPart, g = vmNoise(vec3(vVmP.x * 210.0, vVmP.y * 14.0, vVmP.z * 210.0));
    diffuseColor.rgb = mix(vec3(0.045, 0.028, 0.020), vec3(0.50, 0.36, 0.20), smoothstep(0.25, 0.95, t + 0.35 * (g - 0.5))) * (0.72 + 0.45 * g);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(uTeam, vec3(dot(uTeam, vec3(0.2126, 0.7152, 0.0722))), 0.1) * min(lum / 0.115, mix(0.68, 1.7, smoothstep(0.85, 1.0, blue))), vmTeam * blue) * (1.0 - 0.3 * uWet) * (1.0 - 0.82 * vCloth.z);
}
float vmScar = 0.0, vmCover = 0.0, vmBlood = 0.0, vmDrop = 0.0;         // çizik · çamur ya da kar örtüsü · kan · yağmur damlası
{
  vec3 q = vVmP;
  float a = vmNoise(q * 24.0), b = vmNoise(q * 115.0), up = dot(normalize(vNormal), viewMatrix[1].xyz), mtl = vmHair ? 0.0 : texture2D(metalnessMap, vMetalnessMapUv).b;
  if (uWear.z > 0.01) {                                                 // aldığı darbeyle artan çizik ve ezik
    float zone = smoothstep(0.86 - 0.52 * uWear.z, 0.98 - 0.52 * uWear.z, a);
    vmScar = zone * smoothstep(0.76, 0.86, vmNoise(vec3(q.x * 34.0 + q.z * 22.0, (q.y - q.x * 0.55 + q.z * 0.35) * 430.0, 7.0)));
    diffuseColor.rgb *= 1.0 - 0.30 * zone * b;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.26, 0.17, 0.10), vec3(0.72, 0.73, 0.76), mtl), vmScar * 0.55);
  }
  float mud = uWear.y * smoothstep(0.54, 0.70, a * 0.55 + b * 0.45 + 0.20 * smoothstep(0.0, -0.6, q.y)) * 0.8;       // sıçrama: aşağıda sık
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.060, 0.038) * (0.7 + 0.6 * b), mud);
  float snow = uWear.x * smoothstep(0.76, 1.0, up + (a - 0.5) * 0.55 + (b - 0.5) * 0.55) * 0.80;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.86), snow);
  if (uBlood.x + uBlood.y > 0.01) {                                     // kan: temrenden sapa süzülür, eldivene ve kalkana sıçrar
    float tipK = smoothstep(1.02, 1.42, q.y), run = vmNoise(vec3(q.x * 150.0, q.y * 9.0, q.z * 150.0));
    float blade = tipK * smoothstep(1.02 - uBlood.x, 1.22 - uBlood.x, run * 0.5 + a * 0.2 + b * 0.3 + 0.35 * tipK);
    float dots = vmNoise(vec3(q.x * 170.0, q.y * 120.0, q.z * 95.0) + 9.0), spat = (1.0 - smoothstep(0.2, 0.5, q.y)) * smoothstep(0.90 - 0.24 * uBlood.y, 0.93 - 0.24 * uBlood.y, dots * 0.52 + vmNoise(q * 44.0 + 3.0) * 0.36 + a * 0.12);
    vmBlood = clamp(max(blade, spat) * (1.0 - snow), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.0050, 0.0036) * (0.55 + 0.75 * b), vmBlood * 0.93);
  }
  if (uWet > 0.05) {                                                    // yağmur: zırhın üstünde duran ve süzülen damla
    float bead = vmNoise(vec3(q.x * 260.0, q.y * 210.0, q.z * 260.0)), slide = vmNoise(vec3(q.x * 190.0, q.y * 190.0, q.z * 26.0 + uTime * 2.2));
    vmDrop = uWet * max(smoothstep(0.74, 0.82, bead), smoothstep(0.80, 0.86, slide));
    diffuseColor.rgb *= 1.0 - 0.25 * vmDrop;
  }
  vmCover = max(max(mud, snow), vmBlood);
}`;

// Mızrak ucu: dolu ulti hafif, hazırlık güçlü parlar; üstünde uca doğru koşan kıvılcım taneleri (ışık kaynağı yok)
const FRAG_TIP = /* glsl */`
if (vPart > 0.0 && uTip.x + uTip.y > 0.004) {
  float k = smoothstep(0.0, 0.85, vPart), n = vmNoise(vec3(vVmP.x * 70.0, vVmP.y * 42.0 - uTime * 5.0, vVmP.z * 70.0));
  float s = vmNoise(vec3(vVmP.x * 260.0 + uTime * 3.0, vVmP.y * 190.0 - uTime * 17.0, vVmP.z * 260.0));
  float heat = min(1.0, uTip.x * k * (0.9 + 0.9 * n));
  diffuseColor.rgb *= 1.0 - 0.85 * heat;      // kızgın çelik gökyüzünü yansıtmaz, kendi rengiyle parlar
  totalEmissiveRadiance += uTipC * (uTip.x * k * (0.35 + 1.9 * n * n) + uTip.y * k * smoothstep(0.78, 0.92, s) * 1.8);
}`;

const FRAG_SHEEN = /* glsl */`
{
  float rim = 1.0 - saturate(dot(normal, normalize(vViewPosition)));      // kadife ve kumaş: yandan bakınca açılan tüy
  outgoingLight += vCloth.y * rim * rim * rim * (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * 1.1;
}
#include <opaque_fragment>`;

const U = {
  uBones: { value: null }, uExt: { value: 1 }, uTime: { value: 0 }, uSkip: { value: 0 }, uZoom: { value: 1 },
  uTip: { value: new THREE.Vector2() }, uTipC: { value: new THREE.Color() },
  uWave: { value: new THREE.Vector2() }, uFlex: { value: new THREE.Vector2() }, uMane: { value: new THREE.Vector3() }, uTeam: { value: new THREE.Color() }, uWet: { value: 0 }, uWear: { value: new THREE.Vector4() }, uBlood: { value: new THREE.Vector2() },
};

function buildMaterial(base, nrm, orm) {
  const m = new THREE.MeshStandardMaterial({ map: base, normalMap: nrm, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, fog: false });
  m.defines = { ...m.defines, BONES: N, LANCE: `${B.lance}.0`, PEN0: `${B.pen0}.0`, HORN: `${B.horn}.0` };
  // Temrenin ve boynuzun dinlenme pozundaki boyu (sahne ölçeğinde)
  const y = (b) => piv[b * 3 + 1], f = (x) => x.toFixed(4);
  Object.assign(m.defines, { BLADE0: f(y(B.lance) + tipLocal.y - 0.55 * S), BLADE_H: f(0.55 * S), HORN0: f(y(B.horn) + 0.215 * S), HORN_H: f(0.49 * S), LANCE_Y: f(y(B.lance)), LANCE_L: f(tipLocal.y) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_PARS)
      .replace('#include <beginnormal_vertex>', 'vec3 vmP, objectNormal; vmSkin(vmP, objectNormal); vCloth = vec3(ext.w, skin.w, ext.z > 254.5 ? 255.0 : 0.0) / 255.0;')
      .replace('#include <begin_vertex>', 'vec3 transformed = vmP;')
      .replace('#include <project_vertex>', VERT_DEPTH)
      // Alıcı güneşe doğru kaydırılır: ağaç ve sur gölge düşürür, komutanın kendi gövdesi düşürmez
      .replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n\tvDirectionalShadowCoord[0].z -= uSkip;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_PARS)
      .replace('#include <map_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(0.23 + 0.35 * vCloth.z, roughnessFactor * (1.0 - 0.45 * uWet));\nroughnessFactor = mix(roughnessFactor + 0.12 * vmScar, 0.86 - 0.3 * uWet, vmCover);\nroughnessFactor = mix(mix(roughnessFactor, 0.30, vmBlood), 0.07, vmDrop);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vmHair ? 0.0 : 1.0 - vmCover;')
      // Ay ışığının dolgusu: mızrak sapı ve sahip rengi gece de seçilir
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWear.w * (0.022 + 0.07 * vmTeam);' + FRAG_TIP)
      // İnce plaka kenarında doku yönü tanımsızdır: kabartma uygulanırsa beyaz çizgi olarak parlar
      .replace('#include <normal_fragment_maps>', 'vec3 flatN = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, flatN, vCloth.z));')
      .replace('#include <opaque_fragment>', FRAG_SHEEN);
  };
  m.customProgramCacheKey = () => 'fpViewmodel';
  return m;
}

function buildGeometry(pack, level) {
  const get = (k) => pack.get(`fp_rider.${level}.${k}`), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(get('pos'), 3, true));
  g.setAttribute('normal', new THREE.BufferAttribute(get('nrm'), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(get('uv'), 2, true));
  g.setAttribute('ext', new THREE.BufferAttribute(get('ext'), 4));
  g.setAttribute('skin', new THREE.BufferAttribute(get('skin'), 4));
  g.setIndex(new THREE.BufferAttribute(get('idx'), 1));
  g.userData.ext = pack.meta.units.fp_rider[level].ext;
  return g;
}

// ---------------------------------------------------------------- iskelet ve klipler

let N = 0, NA = 0, B = {}, parent = [], piv = null, clips = {};   // N kemik; ilk NA'sı kliplerden, kalanı (flama, dizgin) hesapla gelir
let local = null;                             // kare × NA × 7: ebeveyne göre dönüş (xyzw) + konum
let UB = null, GQ = null, GP = null;          // uniform satırları; kamera uzayında kemik dönüşü ve konumu
let shown = null, last = null, off = null, vel = null, pose = null, tmpA = null, tmpB = null, rest = null;
const bit = [new THREE.Vector3(), new THREE.Vector3()], tipLocal = new THREE.Vector3();

/** Paketteki küresel matrisleri (eklem · dinlenme⁻¹) ebeveyne göre dönüş + konuma çevirir */
function buildClips(pack) {
  const u = pack.meta.units.fp_rider, A = pack.get('fp_rider.anim'), m = new THREE.Matrix4();
  N = u.bones.length; NA = u.animBones; clips = u.clips; parent = u.parents;
  B = Object.fromEntries(u.bones.map((b, i) => [b, i]));
  piv = new Float32Array(u.bones.flatMap((b) => u.pivots[b]));
  local = new Float32Array(u.frames * NA * 7);
  const q = Array.from({ length: NA }, () => new THREE.Quaternion()), p = Array.from({ length: NA }, () => new THREE.Vector3());
  for (let f = 0; f < u.frames; f++) for (let b = 0; b < NA; b++) {
    const o = (f * NA + b) * 12, r = parent[b];
    m.set(A[o], A[o + 1], A[o + 2], 0, A[o + 4], A[o + 5], A[o + 6], 0, A[o + 8], A[o + 9], A[o + 10], 0, 0, 0, 0, 1);
    q[b].setFromRotationMatrix(m);
    p[b].fromArray(piv, b * 3).applyMatrix4(m).add(v1.set(A[o + 3], A[o + 7], A[o + 11]));
    q1.copy(q[b]); v1.copy(p[b]);
    if (r >= 0) { q2.copy(q[r]).invert(); q1.premultiply(q2); v1.sub(p[r]).applyQuaternion(q2); }
    q1.toArray(local, (f * NA + b) * 7); v1.toArray(local, (f * NA + b) * 7 + 4);
  }
  bit[0].fromArray(u.bit[0]); bit[1].fromArray(u.bit[1]);
  tipLocal.fromArray(u.pivots.tip).sub(v1.fromArray(u.pivots.lance));
  const arr = () => new Float32Array(NA * 7);
  shown = arr(); last = arr(); off = arr(); vel = arr(); pose = arr(); tmpA = arr(); tmpB = arr(); rest = arr();
  sample('thrust', 0, rest);                  // her klibin çıkış pozu
  UB = new Float32Array(N * 12); GQ = new Float32Array(NA * 4); GP = new Float32Array(NA * 3);
  U.uBones.value = UB;
}

/** out = a → b, k ağırlığıyla (kemik from..to) */
function mix(a, ai, b, bi, k, out, from, to) {
  for (let i = from * 7; i < to * 7; i += 7) {
    const x = a[ai + i], y = a[ai + i + 1], z = a[ai + i + 2], w = a[ai + i + 3];
    const s = x * b[bi + i] + y * b[bi + i + 1] + z * b[bi + i + 2] + w * b[bi + i + 3] < 0 ? -k : k, j = 1 - k;
    out[i] = x * j + b[bi + i] * s; out[i + 1] = y * j + b[bi + i + 1] * s; out[i + 2] = z * j + b[bi + i + 2] * s; out[i + 3] = w * j + b[bi + i + 3] * s;
    for (let c = 4; c < 7; c++) out[i + c] = a[ai + i + c] * j + b[bi + i + c] * k;
    normalize(out, i);
  }
}

function normalize(a, i) {
  const l = 1 / (Math.sqrt(a[i] ** 2 + a[i + 1] ** 2 + a[i + 2] ** 2 + a[i + 3] ** 2) || 1);
  a[i] *= l; a[i + 1] *= l; a[i + 2] *= l; a[i + 3] *= l;
}

/** Klibin u (0..1) anındaki pozu */
function sample(name, u, out) {
  const c = clips[name], x = c.loop ? (u - Math.floor(u)) * c.n : clamp01(u) * (c.n - 1), i = Math.min(Math.floor(x), c.n - 1);
  mix(local, (c.at + i) * NA * 7, local, (c.at + (c.loop ? (i + 1) % c.n : Math.min(i + 1, c.n - 1))) * NA * 7, x - i, out, 0, NA);
}

/** out ∘= (rest → d) farkının k katı: klibin durağan pozdan sapmasını başka bir pozun üstüne ekler */
function addDelta(out, d, k, from, to) {
  for (let i = from * 7; i < to * 7; i += 7) {
    q1.set(-rest[i], -rest[i + 1], -rest[i + 2], rest[i + 3]);
    q2.set(d[i], d[i + 1], d[i + 2], d[i + 3]).premultiply(q1);
    if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
    q2.set(q2.x * k, q2.y * k, q2.z * k, 1 - (1 - q2.w) * k).normalize();
    q1.set(out[i], out[i + 1], out[i + 2], out[i + 3]).multiply(q2);
    out[i] = q1.x; out[i + 1] = q1.y; out[i + 2] = q1.z; out[i + 3] = q1.w;
    for (let c = 4; c < 7; c++) out[i + c] += (d[i + c] - rest[i + c]) * k;
  }
}

// ---------------------------------------------------------------- hareket durumu

const M = {
  act: '', kind: '', t: 0, t0: 0, th: 0, t1: 0,     // çalan klip; kind: swing | guard | free | cast (yetenek)
  cast: '', conf: false, struck: false, held: false, rate: 1, throwAt: 0,       // yetenek: kimliği, sunucu onayı, vuruş oynadı, tepede bekliyor, oyun hızı, sıradaki atış
  rear: 0, horn: 0, cloth: 0, lance: 1, tip: 0, spark: 0,                       // şaha kalkış (rad); boru, açılan sancak, eldeki mızrak (0..1); uç parıltısı
  u: 0, hold: 0, stop: 0, taut: 0, hurtT: 9, hurtK: 1, blend: 0, fresh: true, w: 14,
  scar: 0, mud: 0, snow: 0, hero: 0, blade: 0, spat: 0,      // gövdedeki iz: aldığı darbe, sıçrayan çamur, tutunan kar, temrendeki ve eldivendeki kan
  idle: 0, phase: 0, follow: 0, raise: 0, yaw: 0, droop: 0, tired: 0, slope: 0, lean: 0, back: 0, bobK: 1, duck: 0,
};
const sYaw = { x: 0, v: 0 }, sPitch = { x: 0, v: 0 }, sRoll = { x: 0, v: 0 }, sDrop = { x: 0, v: 0 }, sSlack = { x: 0, v: 0 };
const sJolt = { x: 0, v: 0 }, sTwist = { x: 0, v: 0 }, sFlexX = { x: 0, v: 0 }, sFlexZ = { x: 0, v: 0 }, sManeX = { x: 0, v: 0 }, sManeY = { x: 0, v: 0 }, sManeZ = { x: 0, v: 0 };
const SPRINGS = [sYaw, sPitch, sRoll, sDrop, sSlack, sJolt, sTwist, sFlexX, sFlexZ, sManeX, sManeY, sManeZ];
const tipWas = new Float64Array(6), headWas = new Float64Array(6);      // önceki karede kamera uzayında konum + hız
let whipLive = false;
const eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: FOV };
const pen = new Float64Array((PEN + 1) * 6);        // flama düğümleri (dünya): konum + hız
let penLive = false;

const MUD = { spring: 0.8, summer: 0.35, autumn: 1, frost: 0.5, winter: 0.2 };      // zeminin çamurluluğu

/** Darbe çizik bırakır (komutan yaşadıkça kalır); at sürdükçe çamur sıçrar; durana kar tutunur, dörtnalda dökülür */
function wear(gait, dt) {
  const e = fp.env;
  M.mud = damp(M.mud, Math.max(MUD[e.season] ?? 0.5, e.rain) * (gait > 0.2 ? 1 : 0.45), gait > 0.2 ? 0.02 + 0.03 * gait : 0.01, dt);
  M.snow = damp(M.snow, e.snow * (1 - 0.3 * Math.min(2, gait)), 0.18, dt);
  U.uWear.value.set(M.snow, M.mud, M.scar, e.night);
  const wash = 0.006 + 0.09 * e.rain;                 // kan kendiliğinden yavaş, yağmurda çabuk akar
  M.blade = Math.max(0, M.blade - wash * dt); M.spat = Math.max(0, M.spat - wash * 0.7 * dt);
  U.uBlood.value.set(M.blade, M.spat).multiplyScalar(level() / 2);
}
/** Vuruş ete girdi: temren kanlanır, yakın vuruşta eldivene de sıçrar */
function bloody(h) {
  if (h.kind !== 'u') return;
  M.blade = Math.min(1, M.blade + (h.kill ? 0.45 : h.heavy ? 0.30 : 0.16)); M.spat = Math.min(1, M.spat + (h.kill ? 0.20 : 0.06));
}
const scar = (k) => { M.scar = Math.min(1, M.scar + k); };

/** Klibe geç. rate: görünen pozdan yeni pozaki hızlanma (1/sn); büyük = çabuk */
function play(name, kind, rate) {
  M.act = name; M.kind = kind; M.t = 0; M.u = 0;
  if (kind !== 'cast') { M.cast = ''; M.throwAt = 0; }
  M.blend = 1; M.w = rate;
}

function onSwing(step) {
  const C = fp.c;
  play(SWINGS[step], 'swing', step === 1 ? 46 : 36);
  M.t0 = C.swingAt; M.th = C.swingHitAt; M.t1 = C.swingAt + C.swingDur; M.hold = 0;
}

// ---- yetenekler

/** Yetenek basıldı: hazırlık klibi basış anına ve hazırlık süresine oturur */
function onAbility(e) {
  const name = CLIPS[e.id], c = clips[name], K = fp.c.cast;
  if (!c) return;
  const clipWind = c.hit * c.dur, mine = K.id === e.id && K.wind > 0, wind = mine ? K.wind : clipWind;
  play(name, 'cast', 30);
  M.cast = e.id; M.conf = M.struck = M.held = false; M.throwAt = 0; M.hold = M.stop = 0;
  M.t0 = mine ? K.at : fp.now; M.th = M.t0 + wind * 1000;
  M.rate = clamp(clipWind / wind, 0.5, 4);          // hızlandırılmış maçta toparlanma da hızlanır
}

/** Mızrak bırakıldı: kaldırış bitmediyse bitince atılır */
function onThrow() {
  if (M.cast !== 'spear' || M.act === CLIPS.spearThrow) return;
  M.throwAt = Math.max(fp.now, M.th - clips[CLIPS.spearThrow].apex * clips[CLIPS.spearThrow].dur * 1000 / M.rate);
}

function startThrow() {
  const c = clips[CLIPS.spearThrow], rate = M.rate, conf = M.conf;
  play(CLIPS.spearThrow, 'cast', 34);
  M.throwAt = 0; M.struck = M.held = false; M.conf = conf; M.hold = 0;
  M.t0 = fp.now; M.th = fp.now + c.hit * c.dur * 1000 / rate;
}

/** Vuruş anı: el nerede olursa olsun darbe karesine oturur */
function onStrike(e) {
  if (e.id !== M.cast || M.struck) return;
  if (e.id === 'spear' && M.act !== CLIPS.spearThrow) startThrow();
  const h = clips[M.act].hit;
  M.stop = M.u <= h + 1e-4 ? (STOP[e.id] || 0) / M.rate : 0;
  if (M.u < h - 1e-4) { M.blend = 1; M.w = 75; M.u = h; M.th = fp.now; }
  else M.th = fp.now - (M.u - h) * clips[M.act].dur * 1000 / M.rate;            // onaysız inmişti: kaldığı yerden toparlanır
  M.struck = true; M.held = false;
  sDrop.v -= THUD[e.id] || 0;
  const j = (JOLT[e.id] || 0) * M.bobK;
  sJolt.v -= j; sTwist.v += j * 0.8;
}

/** Ret, vazgeçme ya da kesilme: el bulunduğu pozdan durağan hâline döner */
function dropCast(id) {
  if (id && id === M.cast) play('', '', 9);
}

function onOwnEvent(ev) {
  if (ev.type === M.cast && ev.unitId === fp.heroId) M.conf = true;           // sunucu saydı: tepede beklemeye gerek yok
}

function advanceCast(c, dt) {
  const now = fp.now;
  if (M.throwAt && now >= M.throwAt) { startThrow(); c = clips[M.act]; }
  if (M.act === CLIPS.spearHold) { M.t += dt; M.u = M.t / c.dur; return; }
  if (fp.hitStop > 0 && M.struck && now - M.th > M.stop) M.hold += dt * 1000;
  const h = c.hit, a = c.apex, x = (now - M.t0) / (M.th - M.t0), late = (now - M.th) - APEX_HOLD * 1000 + (h - a) / h * (M.th - M.t0);
  if (M.act === CLIPS.spear) {                                               // kaldırış: onay beklemez, omuzda bekleyişe bağlanır
    M.u = clamp01(x);
    if (x >= 1) { M.act = CLIPS.spearHold; M.t = 0; M.u = 0; M.blend = 1; M.w = 16; }
    return;
  }
  if (M.struck) {                                                            // darbede takılır, gecikme STOP_CATCH ile kapanır: klibin sonu kaymaz
    const el = now - M.th - M.hold, go = el < M.stop ? 0 : el - M.stop * Math.exp((M.stop - el) / STOP_CATCH);
    M.u = Math.max(M.u, h + Math.max(0, go) * M.rate / (c.dur * 1000));
  }
  else if (M.conf && M.u <= h) {
    if (M.held) { M.held = false; M.blend = 1; M.w = 70; }
    M.u = h * clamp01(x);
  } else if (h * x < a) M.u = h * Math.max(0, x);
  else if (late < 0) { M.u = a; M.held = true; }                              // gerilmenin tepesinde onay bekler
  else {                                                                     // onay gelmedi: yavaşça iner, sonra toparlanır
    const down = a < h ? LATE_MS : 0;
    M.held = false;
    M.u = late < down ? a + (h - a) * smoothstep(0, 1, late / down) : h + (late - down) * M.rate / (c.dur * 1000);
  }
  if (M.u > 0.93) play('', '', 9);
}

/** Boru, sancak, atılan mızrak ve uç parıltısı: klibin aralığından ölçeklere */
function items(dt) {
  const c = M.kind === 'cast' ? clips[M.act] : null, u = M.u, go = dt / 0.11;
  const horn = c?.horn && u >= c.horn[0] && u <= c.horn[1] ? 1 : 0, s = c?.sancak, away = c?.nolance && u >= c.nolance[0] && u <= c.nolance[1];
  M.horn = horn ? 1 : c?.horn ? 0 : Math.max(0, M.horn - go);                 // klip içinde el görünmezken alınır; yarıda kesilirse küçülüp gider
  const planted = M.struck && M.cast === 'banner';                            // sancak yere dikildi: elde çıplak mızrak kalır
  const cloth = s && !planted ? smoothstep(s[0], s[1], u) * (1 - smoothstep(s[2], s[3], u)) : 0;
  M.cloth = cloth >= M.cloth ? cloth : Math.max(cloth, M.cloth - (planted ? go * 2 : go));
  M.lance = away ? 0 : c?.nolance ? 1 : Math.min(1, M.lance + dt / 0.16);
  // Uç: ulti dolunca hafif ve titrek; mızrak ve ulti hazırlığında tepeye doğru güçlenir, vuruştan sonra söner
  const K = clips[M.act], doom = M.cast === 'doom', pre = K && !M.struck && (doom || M.cast === 'spear') ? (M.act === CLIPS.spearHold || M.act === CLIPS.spearThrow ? 1 : clamp01(M.u / K.hit)) : 0;
  const full = fp.c.ult >= 100 ? 0.55 + 0.18 * noise1(fp.now * 0.004, 3) : 0;
  M.tip = damp(M.tip, Math.max(full, pre * (doom ? 1.3 : 0.9)), pre ? 16 : 5, dt);
  M.spark = damp(M.spark, Math.max(full > 0 ? 0.55 : 0, pre * (doom ? 1.6 : 0.8)), pre ? 16 : 5, dt);
  U.uTip.value.set(M.tip * M.lance, M.spark * M.lance);
  U.uTipC.value.lerp(M.cast === 'spear' ? C_BOLT : C_EMBER, 1 - Math.exp(-10 * dt));
}
const C_BOLT = new THREE.Color(COLORS.bolt), C_EMBER = new THREE.Color(COLORS.ember).lerp(new THREE.Color(COLORS.gold), 0.12);

/** Çalan klibi ilerlet, bitince sıradakine geç */
function advance(dt) {
  const C = fp.c, c = clips[M.act];
  if (C.block && M.kind !== 'guard') play('blockIn', 'guard', 34);
  else if (!C.block && M.kind === 'guard' && !(M.act === 'parry' && M.u < 0.6)) play('', '', 13);
  else if (M.kind === 'cast') advanceCast(c, dt);
  else if (M.kind === 'swing') {
    const h = c.hit;
    if (fp.hitStop > 0) M.hold += dt * 1000;
    else M.hold = Math.max(0, M.hold - dt * 700);
    if (fp.now >= M.th) M.hold = Math.min(M.hold, fp.now - M.th);      // tam darbe pozunda donar, öncesinde değil
    const t = fp.now - M.hold;
    M.u = t < M.th ? h * clamp01((t - M.t0) / (M.th - M.t0)) : h + (1 - h) * clamp01((t - M.th) / (M.t1 - M.th));
    if (!C.swing && M.u < h) play('', '', 16);                        // aldatmaca: vuruş hiç gitmedi
    else if (M.u > 0.88) play('', '', 11);
  } else if (M.act) {
    M.t += fp.hitStop > 0 ? 0 : dt;
    M.u = M.t / c.dur;
    if (M.kind === 'guard' && M.act !== 'blockHold' && M.u >= 1) play('blockHold', 'guard', 14);
    else if (M.kind === 'free' && M.u > 0.92) play('', '', 9);
  }
}

/** Yürüyüş + çalan klip + yaralanma → hedef poz */
function target(motion, dt) {
  const g = motion?.gait ?? 0, stride = motion?.stride ?? 0;
  if (stride > 0 || fp.p.speed > 0.25) M.phase = stride;
  M.tired = damp(M.tired, smoothstep(0.35, 0.05, fp.p.stamina / fp.p.staminaMax), 1.5, dt);
  M.idle += dt / clips.idle.dur * (1 + M.tired * 1.6);
  sample('idle', M.idle, pose);
  if (g > 0.001) { sample('walk', M.phase + 0.275, tmpA); mix(pose, 0, tmpA, 0, clamp01(g), pose, 0, NA); }
  if (g > 1.001) { sample('gallop', M.phase + 0.5, tmpA); mix(pose, 0, tmpA, 0, clamp01(g - 1), pose, 0, NA); }
  if (M.act) {
    sample(M.act, M.u, tmpB);
    for (let i = B.uaR * 7; i < NA * 7; i++) pose[i] = tmpB[i];       // kollar klibin; at yürüyüşünü sürdürür, klip üstüne eklenir
    addDelta(pose, tmpB, 1, 0, B.uaR);
  }
  if (M.hurtT < 1) {
    M.hurtT += dt / clips.hurt.dur;
    sample('hurt', M.hurtT, tmpB);
    addDelta(pose, tmpB, M.hurtK * (M.kind === 'swing' || M.kind === 'cast' ? 0.45 : 1), 0, NA);
  }
}

/** Görünen poz = hedef + sönen fark. Klip değişince fark ve hızı yeniden kurulur. */
function settle(dt) {
  const n = NA * 7;
  if (M.fresh) { shown.set(pose); last.set(pose); off.fill(0); vel.fill(0); M.fresh = false; M.blend = 0; return; }
  if (M.blend) {
    M.blend = 0;
    for (let i = 0; i < n; i++) { vel[i] = dt > 0 ? clamp((shown[i] - last[i]) / dt, -12, 12) * 0.6 : 0; off[i] = shown[i] - pose[i]; }
    for (let i = 0; i < n; i += 7) {
      if (shown[i] * pose[i] + shown[i + 1] * pose[i + 1] + shown[i + 2] * pose[i + 2] + shown[i + 3] * pose[i + 3] < 0) for (let c = 0; c < 4; c++) { off[i + c] = -shown[i + c] - pose[i + c]; vel[i + c] = -vel[i + c]; }
    }
  }
  last.set(shown);
  const w = M.w, e = Math.exp(-w * dt);
  for (let i = 0; i < n; i++) {
    const j = vel[i] + w * off[i];
    off[i] = (off[i] + j * dt) * e;
    vel[i] = (vel[i] - w * j * dt) * e;
    shown[i] = pose[i] + off[i];
  }
  for (let i = 0; i < n; i += 7) normalize(shown, i);
}

// ---------------------------------------------------------------- kemik matrisleri (kamera uzayı)

/** Uniform satırları: eksenleri X, Y, Z olan ve dinlenme noktasını P'ye taşıyan dönüşüm. kz: z ekseninde esneme */
function writeBasis(b, kz) {
  const o = b * 12, px = piv[b * 3], py = piv[b * 3 + 1], pz = piv[b * 3 + 2];
  for (let r = 0; r < 3; r++) {
    const a = X.getComponent(r), c = Y.getComponent(r), d = Z.getComponent(r) * kz, i = o + r * 4;
    UB[i] = a; UB[i + 1] = c; UB[i + 2] = d; UB[i + 3] = P.getComponent(r) - (a * px + c * py + d * pz);
  }
}

const boneQ = (b, q) => q.fromArray(GQ, b * 4), boneP = (b, v) => v.fromArray(GP, b * 3);

/** Ebeveyn zinciri: kökler at (HQ, HP) ya da kol (AQ, AP) tabanına bağlanır */
const HQ = new THREE.Quaternion(), HP = new THREE.Vector3(), AQ = new THREE.Quaternion(), AP = new THREE.Vector3();
const duckQ = new THREE.Quaternion();         // aşağı bakınca ve yokuş çıkarken at boynunu indirir: nişan atın başının ardında kalmaz
function compose() {
  for (let b = 0; b < NA; b++) {
    const r = parent[b], i = b * 7;
    if (r >= 0) { boneQ(r, q2); boneP(r, v2); } else if (b === B.root) { q2.copy(HQ); v2.copy(HP); } else { q2.copy(AQ); v2.copy(AP); }
    q1.set(shown[i], shown[i + 1], shown[i + 2], shown[i + 3]);
    if (b === B.n1 || b === B.n2) q1.premultiply(duckQ);
    q1.premultiply(q2);
    P.set(shown[i + 4], shown[i + 5], shown[i + 6]).applyQuaternion(q2).add(v2);
    q1.toArray(GQ, b * 4); P.toArray(GP, b * 3);
    X.set(1, 0, 0).applyQuaternion(q1); Y.set(0, 1, 0).applyQuaternion(q1); Z.set(0, 0, 1).applyQuaternion(q1);
    writeBasis(b, 1);
  }
}

/** Kemiği ebeveynine göre dinlenme yerinde, k ölçeğiyle yazar; kz: z (sahnede y) boyunca ayrı ölçek, sway: kumaşın yana kayması, far: ebeveyne uzaklığın ölçeği */
function writeItem(b, r, k, kz, sway, far) {
  const o = b * 12, px = piv[b * 3], py = piv[b * 3 + 1], pz = piv[b * 3 + 2];
  boneQ(r, q1); boneP(r, P);
  if (b !== r) {
    v1.set(px - piv[r * 3], py - piv[r * 3 + 1], pz - piv[r * 3 + 2]).multiplyScalar(far);
    if (r === B.lance) bend(v1);
    P.add(v1.applyQuaternion(q1));
  }
  X.set(1, 0, 0).applyQuaternion(q1); Y.set(0, 1, 0).applyQuaternion(q1); Z.set(0, 0, 1).applyQuaternion(q1);
  if (sway) Y.addScaledVector(X, sway).addScaledVector(Z, sway * 0.6);
  for (let c = 0; c < 3; c++) {
    const i = o + c * 4, a = X.getComponent(c) * k, d = Y.getComponent(c) * kz, e = Z.getComponent(c) * k;
    UB[i] = a; UB[i + 1] = d; UB[i + 2] = e; UB[i + 3] = P.getComponent(c) - (a * px + d * py + e * pz);
  }
}

/** Mızrağın kendi uzayındaki nokta (tutuştan), sapın esnemesiyle kayar: gölgelendiricideki uFlex ile aynı eğri */
function bend(v) {
  const d = v.y / tipLocal.y, k = d * d;
  v.x += U.uFlex.value.x * k; v.z += U.uFlex.value.y * k;
  return v;
}

/** b'nin üstündeki noktanın (v1, kamera uzayı) bu karedeki hız değişimi → v2; ilk karede sıfır */
function jerk(was, dt) {
  v2.set((v1.x - was[0]) / dt, (v1.y - was[1]) / dt, (v1.z - was[2]) / dt);
  const vx = v2.x, vy = v2.y, vz = v2.z;
  v2.x -= was[3]; v2.y -= was[4]; v2.z -= was[5];
  was[0] = v1.x; was[1] = v1.y; was[2] = v1.z; was[3] = vx; was[4] = vy; was[5] = vz;
}
const soft = (x, m) => m * Math.tanh(x / m);

/** Sönen titreşimin kesin çözümü: mathpool.spring büyük adımda yüksek frekansı boğar, burada her kare hızında aynı titrer */
function ringOut(s, freq, damping, dt) {
  const w = freq * TAU, k = damping * w, wd = w * Math.sqrt(1 - damping * damping), e = Math.exp(-k * dt), c = Math.cos(wd * dt), n = Math.sin(wd * dt) / wd, x = s.x, v = s.v;
  s.x = e * (x * c + (v + k * x) * n);
  s.v = e * (v * c - (w * w * x + k * v) * n);
}

/** Sapın ve yelenin esnemesi: ucun / başın hızı değişince geride kalır, sonra kendi salınımıyla söner */
function whip(dt) {
  if (!(dt > 0)) return;
  const live = whipLive && dt < 0.1, g = (M.kind === 'cast' ? 0.24 : 0.07) * M.bobK;
  whipLive = true;
  boneP(B.lance, v1); boneQ(B.lance, q1);
  v1.add(v3.copy(tipLocal).applyQuaternion(q1));
  jerk(tipWas, dt);
  if (live && M.lance >= 1) { v2.applyQuaternion(q1.invert()); sFlexX.v -= v2.x * g; sFlexZ.v -= v2.z * g; }
  boneP(B.head, v1);
  jerk(headWas, dt);
  if (live) { v2.applyQuaternion(q1.copy(HQ).invert()); sManeX.v -= v2.x * 0.5; sManeY.v -= v2.y * 0.5; sManeZ.v -= v2.z * 0.5; }
  ringOut(sFlexX, 7.5, 0.13, dt); ringOut(sFlexZ, 8.5, 0.13, dt);
  ringOut(sManeX, 2.3, 0.3, dt); ringOut(sManeY, 2.6, 0.32, dt); ringOut(sManeZ, 2.0, 0.3, dt);
  U.uFlex.value.set(soft(sFlexX.x, FLEX_MAX), soft(sFlexZ.x, FLEX_MAX));
  U.uMane.value.set(soft(sManeX.x, MANE_MAX), Math.max(-0.03, soft(sManeY.x, MANE_MAX)), soft(sManeZ.x, MANE_MAX));
}

/** Yetenek eşyası ve elden çıkan mızrak (flamadan sonra) */
function writeItems() {
  writeItem(B.horn, B.haL, M.horn, M.horn, 0, 1);
  const on = M.cloth > 0.01 ? M.lance : 0;
  writeItem(B.sancak, B.lance, on, on * M.cloth, 0.05 * Math.sin(fp.now * 0.009) + clamp(sYaw.v * 0.12 + sRoll.v * 0.1, -0.2, 0.2), 1);
  if (M.lance >= 1) return;
  writeItem(B.lance, B.lance, M.lance, M.lance, 0, 1);
  for (let b = B.pen0; b < B.pen0 + PEN; b++) writeItem(b, B.lance, M.lance, M.lance, 0, M.lance);          // flama da tek noktaya toplanır
}

/** Dizgin: gem halkasından sol avuca */
function reins() {
  boneP(B.shield, O); boneQ(B.shield, q2);
  boneQ(B.head, q1); boneP(B.head, v3); v1.fromArray(piv, B.head * 3);
  for (let s = 0; s < 2; s++) {
    const side = s ? 1 : -1, first = s ? B.reinR0 : B.reinL0;
    // a: gem, d: avuç, b ve c: denetim noktaları (boynun yanından dolaşır)
    const a = v2.copy(bit[s]).sub(v1).applyQuaternion(q1).add(v3);
    const ax = a.x, ay = a.y, az = a.z, dx = O.x + side * 0.006, dy = O.y, dz = O.z;
    X.set(1, 0, 0).applyQuaternion(HQ); Y.set(0, 1, 0).applyQuaternion(HQ);
    // Boynun yanından dolaşır; sağdaki eli bulmadan önce yelenin üstünden geçer. Yalpada gevşeyip sallanır.
    // El hangi yandaysa öteki dizgin yelenin üstünden aşar (k); el yükseldikçe ilmek küçülür (kalkan vuruşunda havada kıvrılmasın).
    const ex = dx - v3.x, ey = dy - v3.y, ez = dz - v3.z, k = smoothstep(0.02, -0.08, side * (ex * X.x + ey * X.y + ez * X.z)), up = 1 - 0.75 * smoothstep(0.18, 0.3, ex * Y.x + ey * Y.y + ez * Y.z);
    const slack = sSlack.x * 0.02, w1 = side * lerp(0.085, 0.13, k), u1 = lerp(-0.035, (0.145 + M.duck * 0.45) * up, k) - slack, w2 = side * lerp(0.075, 0.1, k), u2 = lerp(0.02, 0.28 * up, k) - slack, tight = 1 - 0.6 * M.taut;
    const bx = lerp(ax, dx, 0.3) + (X.x * w1 + Y.x * u1) * tight, by = lerp(ay, dy, 0.3) + (X.y * w1 + Y.y * u1) * tight, bz = lerp(az, dz, 0.3) + (X.z * w1 + Y.z * u1) * tight;
    const cx = lerp(ax, dx, 0.72) + (X.x * w2 + Y.x * u2) * tight, cy = lerp(ay, dy, 0.72) + (X.y * w2 + Y.y * u2) * tight, cz = lerp(az, dz, 0.72) + (X.z * w2 + Y.z * u2) * tight;
    for (let i = 0; i < REIN; i++) {
      const t = i / (REIN - 1), u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
      P.set(ax * k0 + bx * k1 + cx * k2 + dx * k3, ay * k0 + by * k1 + cy * k2 + dy * k3, az * k0 + bz * k1 + cz * k2 + dz * k3);
      const e0 = 3 * u * u, e1 = 6 * u * t, e2 = 3 * t * t;
      Z.set(-(e0 * (bx - ax) + e1 * (cx - bx) + e2 * (dx - cx)), -(e0 * (by - ay) + e1 * (cy - by) + e2 * (dy - cy)), -(e0 * (bz - az) + e1 * (cz - bz) + e2 * (dz - cz)));
      const step = Z.length() / (REIN - 1) / REIN_STEP;
      Z.normalize();
      // Şeridin ince yüzü boyuna bakar, avuçta dikleşir
      Y.set(side * (1 - t) + 0.001, 0.45, 0).applyQuaternion(HQ);
      Y.addScaledVector(Z, -Y.dot(Z)).normalize();
      X.crossVectors(Y, Z);
      writeBasis(first + i, step);
    }
  }
}

/** Flama: mızrağa bağlı küçük kumaş zinciri; yer çekimi, rüzgâr ve atın hızıyla savrulur (dünya uzayı, sabit adım) */
function pennon(dt) {
  boneQ(B.lance, q1); boneP(B.lance, v1);
  bend(v2.set(0, piv[B.pen0 * 3 + 1] - piv[B.lance * 3 + 1], piv[B.pen0 * 3 + 2] - piv[B.lance * 3 + 2])).applyQuaternion(q1).add(v1);
  v2.applyQuaternion(camQ).add(O.set(eye.x, eye.y, eye.z));        // bağlantı noktası, dünyada
  if (!penLive || Math.abs(pen[0] - v2.x) + Math.abs(pen[2] - v2.z) > 3) {
    penLive = true;
    for (let i = 0; i <= PEN; i++) { const o = i * 6; pen[o] = v2.x + i * PEN_SEG * 0.6; pen[o + 1] = v2.y - i * PEN_SEG * 0.8; pen[o + 2] = v2.z; pen[o + 3] = pen[o + 4] = pen[o + 5] = 0; }
  }
  const steps = Math.min(6, Math.max(1, Math.round(dt / PEN_H))), h = dt / steps, x0 = pen[0], y0 = pen[1], z0 = pen[2];
  const w = 1.2 + fp.env.wind * 6, gust = 1 + 0.5 * noise1(fp.now * 0.0017, 5);
  for (let s = 1; s <= steps && h > 0; s++) {
    const k = s / steps;
    pen[0] = lerp(x0, v2.x, k); pen[1] = lerp(y0, v2.y, k); pen[2] = lerp(z0, v2.z, k);
    for (let i = 1; i <= PEN; i++) {
      const o = i * 6, q = o - 6, ph = fp.now * 0.011 - i * 1.3, f = Math.sin(ph) * w * 0.55, air = 11;
      const ox = pen[o], oy = pen[o + 1], oz = pen[o + 2];
      pen[o + 3] += (0.8 * w * gust - 0.6 * f - pen[o + 3]) * air * h;
      pen[o + 4] += (-0.75 - pen[o + 4]) * air * h + Math.cos(ph * 0.7) * w * 0.4 * h;
      pen[o + 5] += (0.6 * w * gust + 0.8 * f - pen[o + 5]) * air * h;
      let nx = ox + pen[o + 3] * h - pen[q], ny = oy + pen[o + 4] * h - pen[q + 1], nz = oz + pen[o + 5] * h - pen[q + 2];
      const l = PEN_SEG / (hypot(nx, ny, nz) || 1);
      nx = nx * l + pen[q]; ny = ny * l + pen[q + 1]; nz = nz * l + pen[q + 2];
      pen[o] = nx; pen[o + 1] = ny; pen[o + 2] = nz;
      pen[o + 3] = clamp((nx - ox) / h, -25, 25); pen[o + 4] = clamp((ny - oy) / h, -25, 25); pen[o + 5] = clamp((nz - oz) / h, -25, 25);
    }
  }
  v3.set(0, 1, 0).applyQuaternion(q1);                              // sapın yönü: kumaşın yüksekliği
  for (let i = 0; i < PEN; i++) {
    const o = i * 6;
    P.set(pen[o] - eye.x, pen[o + 1] - eye.y, pen[o + 2] - eye.z).applyQuaternion(camQi);
    Z.set(pen[o + 6] - pen[o], pen[o + 7] - pen[o + 1], pen[o + 8] - pen[o + 2]).applyQuaternion(camQi).normalize();
    Y.copy(v3).addScaledVector(Z, -v3.dot(Z));
    if (Y.lengthSq() < 0.02) Y.set(0, 0, 1).applyQuaternion(q1).addScaledVector(Z, -Y.dot(Z));
    Y.normalize();
    X.crossVectors(Y, Z);
    writeBasis(B.pen0 + i, 1);
  }
}

// ---------------------------------------------------------------- yere düşen gölge

const PROXY_VERT = /* glsl */`
#include <common>
attribute float bone; uniform sampler2D uTex; uniform vec4 uF; uniform vec3 uG; uniform float uExt;
vec4 row(float a, float b, float k, int c) { return mix(texelFetch(uTex, ivec2(c, int(a)), 0), texelFetch(uTex, ivec2(c, int(b)), 0), k); }
vec3 proxy() {
  int c = int(bone) * 3; vec4 q = vec4(position * uExt, 1.0);
  vec4 r0 = mix(row(uF.x, uF.y, uF.z, c), row(uG.x, uG.y, uG.z, c), uF.w), r1 = mix(row(uF.x, uF.y, uF.z, c + 1), row(uG.x, uG.y, uG.z, c + 1), uF.w), r2 = mix(row(uF.x, uF.y, uF.z, c + 2), row(uG.x, uG.y, uG.z, c + 2), uF.w);
  return vec3(dot(r0, q), dot(r1, q), dot(r2, q));
}`;
let proxy = null, pClips = null;
const PU = { uTex: { value: null }, uF: { value: new THREE.Vector4() }, uG: { value: new THREE.Vector3() }, uExt: { value: 1 } };

function buildProxy(pack) {
  const u = pack.meta.units.commander, get = (k) => pack.get(`commander.lo.${k}`), g = new THREE.BufferGeometry(), ext = get('ext');
  const bone = new Uint8Array(ext.length / 4);
  for (let i = 0; i < bone.length; i++) bone[i] = ext[i * 4];
  g.setAttribute('position', new THREE.BufferAttribute(get('pos'), 3, true));
  g.setAttribute('bone', new THREE.BufferAttribute(bone, 1));
  g.setIndex(new THREE.BufferAttribute(get('idx'), 1));
  const tex = new THREE.DataTexture(pack.get('commander.anim'), u.bones.length * 3, u.frames, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  PU.uTex.value = tex; PU.uExt.value = u.lo.ext;
  pClips = u.clips;
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, PU);
    s.vertexShader = s.vertexShader.replace('#include <common>', PROXY_VERT).replace('#include <begin_vertex>', 'vec3 transformed = proxy();');
  };
  depth.customProgramCacheKey = () => 'fpProxyDepth';
  // Ana geçişte hiçbir piksel çizmez
  const none = new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'void main() { discard; }', depthWrite: false, colorWrite: false });
  proxy = new THREE.Mesh(g, none);
  proxy.name = 'fpKomutanGölgesi';
  proxy.customDepthMaterial = depth;
  proxy.castShadow = true; proxy.frustumCulled = false;
  return proxy;
}

function frames(name, u, out) {
  const c = pClips[name], x = c.loop ? (u - Math.floor(u)) * c.n : clamp01(u) * (c.n - 1), i = Math.min(Math.floor(x), c.n - 1);
  out.x = c.at + i; out.y = c.at + (c.loop ? (i + 1) % c.n : Math.min(i + 1, c.n - 1)); out.z = x - i;
}

function updateProxy(g) {
  const F = PU.uF.value;
  proxy.position.set(fp.p.x, fp.p.y, fp.p.z);
  proxy.rotation.y = M.yaw;
  if (g < 1) frames('idle', M.idle * 3, F); else frames('walk', M.phase, F);
  if (M.kind === 'cast') { const h = clips[M.act].hit || 0, k = pClips.skill.hit; frames('skill', h >= 1 || !h ? k * 0.8 : M.u < h ? M.u / h * k : k + (M.u - h) / (1 - h) * (1 - k), PU.uG.value); F.w = damp(F.w, 1, 18, fp.dt); }
  else if (M.kind === 'swing') { const h = clips[M.act].hit; frames('attack', M.u < h ? M.u / h * 0.5 : 0.5 + (M.u - h) / (1 - h) * 0.5, PU.uG.value); F.w = damp(F.w, 1, 18, fp.dt); } else {
    if (g < 1) frames('walk', M.phase, PU.uG.value); else frames('run', M.phase, PU.uG.value);
    F.w = g < 1 ? g : g - 1;
  }
}

// ---------------------------------------------------------------- modül

let mesh = null, geo = {}, textures = [], quality = -1, offs = [], css = '', calm = null;

/** Ekran kartı kademesine göre ayrıntılı ya da hafif ağ. Normal dokusu hep takılıdır: takıp çıkarmak gölgelendiriciyi yeniden derletir (~200 ms) */
function applyQuality(ctx) {
  quality = ctx.quality.version;
  const g = (ctx.quality.gTier || ctx.quality.tier) === 'eco' ? geo.lo : geo.hi;
  mesh.geometry = g;
  U.uExt.value = g.userData.ext;
}

function bob(motion, dt) {
  const C = fp.cam, g = motion?.gait ?? 0, trot = g <= 1 ? g : 2 - g, run = Math.max(0, g - 1), a = TAU * M.phase, k = M.bobK;
  C.bobY = k * (trot * 0.012 * Math.sin(2 * a + 3.46) + run * 0.034 * Math.sin(a + 3.14));
  C.bobX = k * (trot * 0.007 * Math.sin(a) + run * 0.005 * Math.sin(a + 1));
  M.lean = damp(M.lean, clamp((motion?.lean ?? 0) * 0.016, -0.045, 0.045), 5, dt);
  // Şaha kalkış: göz atla birlikte yükselir ve hafifçe yana yatar; bakış açısına dokunulmaz
  M.rear = damp(M.rear, M.kind === 'cast' ? 2 * Math.asin(clamp(shown[0], -0.5, 0.5)) : 0, M.kind === 'cast' ? 32 : 9, dt);
  M.taut = damp(M.taut, smoothstep(0.05, 0.2, M.rear), 14, dt);
  C.bobY += k * REAR_RISE * M.rear;
  C.bobRoll = M.rear * k * -0.05 + M.lean * k + k * (trot * 0.0035 * Math.sin(a) + run * 0.004 * Math.sin(a + 0.6));
}

const viewmodel = {
  name: 'viewmodel',
  tip: new THREE.Vector3(),                   // mızrak ucu, dünya konumu (her kare güncel)

  async init(ctx) {
    const at = (f) => new URL(`../../assets/fp/${f}`, import.meta.url).href;
    const [pack, unit, ...maps] = await Promise.all([loadPack(at('fp_rider.kfp')), loadPack(at('unit_commander.kfp')), ...['base', 'nrm', 'orm'].map((k) => loadTexture(at(`fp_rider_${k}.webp`)))]);
    buildClips(pack);
    textures = maps;
    maps[0].colorSpace = THREE.SRGBColorSpace;
    for (const t of maps) t.anisotropy = (ctx.quality.gTier || ctx.quality.tier) === 'high' ? 8 : 4;
    geo = { hi: buildGeometry(pack, 'hi'), lo: buildGeometry(pack, 'lo') };
    mesh = new THREE.Mesh(geo.hi, buildMaterial(...maps));
    mesh.name = 'fpGövde';
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false;
    applyQuality(ctx);
    ctx.camera.add(mesh);
    ctx.root.add(buildProxy(unit)); ctx.son?.gezen.push(proxy);
    proxy.visible = false;
    calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.onState(null, ctx);
  },

  enter() {
    play('', '', 14);
    Object.assign(M, { hold: 0, stop: 0, taut: 0, hurtT: 9, fresh: true, phase: 0, follow: 0, raise: 0, yaw: fp.p.yaw, droop: 0, slope: 0, lean: 0, back: 0, tired: 0, duck: 0, bobK: calm.matches ? 0.3 : 1, cast: '', throwAt: 0, rear: 0, horn: 0, cloth: 0, lance: 1, tip: 0, spark: 0 });
    for (const s of SPRINGS) s.x = s.v = 0;
    penLive = whipLive = false;
    U.uFlex.value.set(0, 0); U.uMane.value.set(0, 0, 0);
    PU.uF.value.w = 0;
    if (M.hero !== fp.heroId) { M.hero = fp.heroId; M.scar = 0.08; M.mud = 0.3 * (MUD[fp.env.season] ?? 0.5); M.blade = M.spat = 0; }      // yeni doğan komutanın zırhı temizdir
    M.snow = fp.env.snow * 0.7;
    offs.push(
      on('swing', onSwing),
      on('hit', bloody),
      on('block', () => { play('blockHit', 'guard', 60); sDrop.v -= 0.5; scar(0.05); }),
      on('parry', () => { play('parry', 'guard', 55); scar(0.02); }),
      on('ability', onAbility), on('abilityThrow', onThrow), on('strike', onStrike), on('event', onOwnEvent),
      on('denied', (_, id) => dropCast(id)), on('castCancel', (e) => dropCast(e.id)),
      on('hurt', (e) => {
        const side = e.dirX * Math.cos(fp.p.yaw) - e.dirZ * Math.sin(fp.p.yaw);     // + sağdan geldi
        if (M.hurtT < 1) M.blend = 1;                 // önceki irkilme sürüyordu: baştan başlarken poz atlamasın
        M.hurtT = 0; M.hurtK = 0.7 + 0.5 * clamp01(e.dmg / fp.p.maxHp * 8);
        sRoll.v += side * 1.4; sYaw.v += side * 0.9;
        scar(0.03 + 0.8 * clamp01(e.dmg / fp.p.maxHp));
      }),
      on('step', (e) => { sDrop.v -= e.run ? 0.13 : 0.05; sSlack.v += e.run ? 1.6 : 0.7; }),
    );
  },

  onState(_, ctx) {
    const c = ctx.store.players?.[ctx.store.myPlayerId]?.color || '#2e86de';
    if (c !== css) { css = c; clothTone(U.uTeam.value.set(c)); }
  },

  update(ctx) {
    const p = fp.p, dt = fp.dt, motion = ctx.motion, cam = ctx.camera;
    if (quality !== ctx.quality.version) applyQuality(ctx);
    const fps = fp.mode === MODE.FPS;
    if (fps) eyePose(ctx, eye); else {          // dalış: kamera henüz yolda
      eye.x = cam.position.x; eye.y = cam.position.y; eye.z = cam.position.z;
      eye.yaw = cam.rotation.y; eye.pitch = cam.rotation.x; eye.roll = cam.rotation.z; eye.fov = cam.fov;
    }
    const near = fps || hypot(eye.x - p.x, eye.y - p.y - p.eye, eye.z - p.z) < 1.5;
    mesh.visible = near;
    proxy.visible = near && ctx.quality.shadows;
    if (!near) { M.yaw = p.yaw; return; }

    bob(motion, dt);
    advance(dt);
    items(dt);
    target(motion, dt);
    settle(dt);

    // At: dünyada, bakışı az gecikmeyle izler; yokuşta eyerin altında yunuslar, virajda yatar
    M.yaw = dampAngle(M.yaw, p.yaw, 16, dt);
    let turn = p.yaw - M.yaw;
    turn -= Math.round(turn / TAU) * TAU;
    turn = clamp(turn, -0.3, 0.3);
    M.yaw = p.yaw - turn;
    M.slope = damp(M.slope, clamp(Math.atan(motion?.slope ?? 0) * 0.5, -0.2, 0.2), 6, dt);
    camQ.setFromEuler(euler.set(eye.pitch, eye.yaw, eye.roll)); camQi.copy(camQ).invert();
    HQ.setFromEuler(euler.set(M.slope, M.yaw, M.lean * 1.6));
    v1.fromArray(piv, B.root * 3);                                    // dönüş merkezi eyer
    HP.copy(v1).applyQuaternion(HQ).negate().add(v1.applyQuaternion(q1.setFromEuler(euler.set(0, M.yaw, 0))));
    const c = fp.cam;                                                  // kapı kemerinin altında at da binicisiyle birlikte alçalır, ortaya kayar
    HP.x += p.x + c.kayX - eye.x; HP.y += p.y + p.eye - c.egil - eye.y + M.bobK * REAR_RISE * M.rear; HP.z += p.z + c.kayZ - eye.z;       // şaha kalkarken at binicisiyle yükselir
    HP.applyQuaternion(camQi); HQ.premultiply(camQi);

    const casting = M.kind === 'cast', aimed = M.act && M.kind !== 'free' && (!casting || AIMED[M.act]) ? 1 : 0;
    M.duck = damp(M.duck, clamp((-0.05 - p.pitch) * 0.42, 0, 0.22) + Math.max(0, M.slope) + (aimed ? 0.03 : 0), 7, dt);
    duckQ.set(-Math.sin(M.duck / 2), 0, 0, Math.cos(M.duck / 2));

    // Kollar: bakışın gerisinden gelir; dik bakışta (vuruş dışında) tam izlemez
    M.follow = damp(M.follow, aimed, 14, dt);
    M.raise = Math.min(1, M.raise + dt / 0.42);
    const stun = fp.now < fp.c.staggerUntil ? 1 : 0;
    M.droop = damp(M.droop, stun, stun ? 12 : 5, dt);
    M.back = damp(M.back, clamp((motion?.accel ?? 0) * 0.0022, -0.03, 0.03), 9, dt);
    const loose = 1 - (casting ? 0.25 : 0.6) * M.follow, up = 1 - M.raise, low = up * up * up;
    spring(sYaw, clamp(-fp.in.yawRate * 0.022, -0.12, 0.12) * loose, 2.6, 0.62, dt);
    spring(sPitch, clamp(-fp.in.pitchRate * 0.020, -0.09, 0.09) * loose, 2.8, 0.65, dt);
    spring(sRoll, clamp(fp.in.yawRate * 0.012, -0.07, 0.07) * loose, 2.2, 0.6, dt);
    spring(sDrop, 0, 3.4, 0.42, dt);
    spring(sSlack, 0, 2.6, 0.18, dt);
    ringOut(sJolt, 12, 0.15, dt); ringOut(sTwist, 9, 0.16, dt);
    const world = clamp(p.pitch * lerp(0.74, 1, M.follow), -1.0, 1.0);
    AQ.setFromEuler(euler.set(world - p.pitch + sPitch.x + sJolt.x - low * 0.5 - M.droop * 0.2, sYaw.x, sRoll.x + sTwist.x + M.lean * 0.8 + M.droop * 0.12));
    AP.set(-sYaw.x * 0.10, sDrop.x * 0.045 + sJolt.x * 0.22 - low * 0.34 - M.droop * 0.05 + M.tired * 0.004 * Math.sin(M.idle * TAU * 2), M.back + low * 0.08);

    compose();
    whip(dt);
    reins();
    pennon(dt);
    writeItems();

    const zoom = U.uZoom.value = fps ? Math.tan(eye.fov * Math.PI / 360) / Math.tan(FOV * Math.PI / 360) : 1;
    boneP(B.lance, v1); boneQ(B.lance, q1);
    v1.add(bend(v2.copy(tipLocal)).applyQuaternion(q1));
    v1.x *= zoom; v1.y *= zoom;
    this.tip.copy(v1).applyQuaternion(camQ);
    this.tip.x += eye.x; this.tip.y += eye.y; this.tip.z += eye.z;

    U.uTime.value = fp.now * 0.001 % 600;
    U.uWave.value.set(0.004 + fp.env.wind * 0.012 + (motion?.gait ?? 0) * 0.004, sDrop.x * 0.10);
    U.uWet.value = damp(U.uWet.value, clamp01(fp.env.rain * 1.3), 0.4, dt);
    wear(motion?.gait ?? 0, dt);
    const sc = ctx.sun.shadow.camera;
    U.uSkip.value = SHADOW_SKIP / (sc.far - sc.near);
    if (proxy.visible) updateProxy(motion?.gait ?? 0);
  },

  exit() {
    for (let i = 0; i < offs.length; i++) offs[i]();
    offs.length = 0;
    mesh.visible = proxy.visible = false;
    fp.cam.bobX = fp.cam.bobY = fp.cam.bobRoll = 0;
  },

  dispose() {
    for (const m of [mesh, proxy]) { m.removeFromParent(); m.material.dispose(); }
    geo.hi.dispose(); geo.lo.dispose(); proxy.geometry.dispose(); proxy.customDepthMaterial.dispose(); PU.uTex.value.dispose();
    for (const t of textures) t.dispose();
    mesh = proxy = local = null; textures = []; geo = {}; quality = -1;
  },
};
export default viewmodel;
