// Komutan gözü — yapılar: kaleler, kamplar, karakollar, kuleler, duvarlar, kurt inleri, totemler ve kendi kapanlarımız.
//
// Her model tek örnekli ağdır (yakın + uzak kademe). Kayıtlar store'dan 100 ms'de bir eşitlenir; her karede yalnız
// görünenler ağlara yazılır ve içerik değişmediyse ekran kartına hiçbir şey gönderilmez.
//
// Yakın görünüş: her köşe parçasının malzemesini ve damar yönünü bilir (kfp → part/prt); gölgelendirici ızgara eksenlerinde
// üç yönden döşenen ayrıntı katmanını (detail_struct.webp) mesafeyle eriterek ekler. Yapı yere şöyle oturur: taban köşeleri
// zeminin altına iner (duvarlar zemini izler), dipte toprak/kar karartısı, zeminde ayak izinden çıkan temas gölgesi.
// Hasar (giden can payı): %25 çatlak ve is · %50 kopan parçalar, moloz, duman · %75 yoğun kopma, alev. Onarılınca hepsi geri döner.
//
// Çarpışma (motion.js için), yalnız yapı eklenip çıkınca yeniden yazılır:
//   structures.colliders = { version, count, discs }   discs: Float32Array, yapı başına 4 değer: x, z, rx, rz (metre)
//   Yarıçaplar sunucunun komutanı ittiği dairelerdir (config.heroControl.push, mantıksal birim) → metrede elips.
//   Komutanın MERKEZİ elipsin dışında kalmalı (komutanın kendi yarıçapı eklenmiş haldedir). Yan yana duvarların
//   elipsleri birbirine biner, ayrıca duvar kutusu gerekmez.
//   Kendi ve müttefik duvarı listede YOKTUR (sunucudaki kural: control.js → moveOrder); sahip değişince liste yenilenir.
// Kapı: komutan kendi ya da müttefik duvarına yaklaşınca önündeki parçalar toprağa alçalır, geçince geri yükselir.
// Dalış (dive.js) için: structures.topAt(x, z, pay) → o noktadaki yapının tepe yüksekliği ya da -Infinity.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { lx2x, ly2z, grid2x, grid2z, LX, LY } from './coords.js';
import { loadBitmap, loadPack, seritle } from './pack.js';
import { compute, slicer, nextFrame } from './jobs.js';
import { hypot, clamp, clamp01, smoothstep, noise1, hash, scratch } from './mathpool.js';
import { cevre } from './yerlesim.js';
import { imar } from '../scene/canli.js';
import cull from './cull.js';
import { fpKaranlik } from './sky.js';

const DIR = new URL('../../assets/fp/struct_', import.meta.url).href;
const KIND = { 11: 'camp_knight', 12: 'camp_archer', 13: 'camp_mine', 14: 'camp_cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
const DEF = { 3: 'def_archer', 4: 'def_fire', 5: 'def_double', 6: 'def_catapult' };
const ARMS = [['px', 1, 0], ['nx', -1, 0], ['py', 0, 1], ['ny', 0, -1]];
const NEUTRAL = '#8c8a82';           // sahipsiz bölgede kalan yapı (scene.js _ownerColorInt ile aynı)
const DYING = 2.1;                   // sn, yıkılma
const GATE_R = 0.56, GATE_SEC = 0.5, GATE_HOLD = 900;       // m: gövdenin duvara en az yolu · sn: kapı kaç sn'lik yol önden açılır · ms: geçtikten sonra açık kalma
// Otomatik kapı: kanadın açıldığı açı (rad), açılma/kapanma hızı (1/sn), askerin uzaklığı (m), geçidin tepesi (m; art/gorsel/kale.py KG)
const KANAT_ACI = 1.50, KANAT_AC = 2.7, KANAT_KAPAT = 1.35, KANAT_R = 1.5, GECIT = { wall: 1.46, tower: 1.20 };
const yakin = [];                      // kapı başındaki askerler (units.near)
const FX_CAP = 512, BAR_CAP = 24, FOOT_CAP = 256, FOOT_LAYERS = 104, PILES = 24;
const TAN0 = Math.tan(36 * Math.PI / 180);   // 72° görüş: uzaklık eşikleri buna göredir, dar açıda ölçeklenir

const recs = new Map();              // yapı id -> kayıt
const all = [];                      // aynı kayıtlar düz listede: karede dolaşırken bellek ayrılmaz
const cells = new Map();             // duvar/kule hücresi -> kayıt
const models = new Map();            // ad -> model
const ready = [];                    // yüklenmiş modeller düz listede
const queue = [];                    // sonradan yüklenecek modeller
let ctx = null, group = null, busy = false, fresh = true, stamp = 0, uid = 0, life = 0;      // life: kapanınca artar, süren yükleme kendini bırakır
let depthMat = null, depthWall = null, fx = null, bars = null, lights = [], feet = null, footTex = null, rubble = null;
const colliders = { version: 0, count: 0, discs: new Float32Array(4 * 512) };
const U = { uTime: { value: 0 }, uGlow: { value: 1 }, uSnow: { value: 0 }, uWind: { value: 0.3 }, uNight: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) },
  uHeight: { value: null }, uHeightK: { value: new THREE.Vector4() }, uDet: { value: null }, uDetFar: { value: 0 } };
const { c: [col] } = scratch('structures');
const kart = (q) => q.gTier ?? q.tier;       // doku boyu, yakın ayrıntı ve ışık ekran kartının kademesine bakar; sayı ve sıklık kısan yerler tier'a
const CULL = { occlude: false };              // örtme yapıda kazandırmıyor: çizilen üçgen ölçülür biçimde azalmadı, kare başına ~0,2 ms tuttu (kale dibi, 3 tekrar)
let seen = cull.set(512, CULL), placed = false;      // görünürlük: all ile aynı sıra; yer ya da sıra değişince yeniden yazılır

// ---------------------------------------------------------------- malzeme

// Köşe hareketi: gölge geçişinde de aynıdır. aWave: bayrak dalgası, küçük parçanın tabanı, kopma sırası, tohumu
const MOVE_PARS = /* glsl */`
attribute vec4 aFx, aWave; uniform float uTime, uWind, uConf; uniform sampler2D uHeight; uniform vec4 uHeightK;
float groundAt(vec2 w) { return texture2D(uHeight, (w - uHeightK.xy) * uHeightK.zw).r; }
float sLow;`;
const MOVE = /* glsl */`
#include <begin_vertex>
if (aWave.x > 0.0) {
  float a = aFx.z * 40.0 + position.y * 3.2 + (position.x + position.z) * 4.0;
  transformed += normal * aWave.x * (0.05 + 0.09 * uWind) * (sin(uTime * (2.2 + uWind * 3.0) + a) + 0.5 * sin(uTime * 5.3 - a * 1.7));
}
sLow = 9.0;
{
  float sy = max(length(instanceMatrix[1].xyz), 0.001), b = aWave.y * 8.0;
  if (aFx.w > 0.0 && b > 0.0) {             // yıkılış: küçük parçalar gövdeden ayrılıp düşer, yerde kalır, sonra gömülür
    float t = max(0.0, aFx.w - 0.08 - aWave.w * 0.4), f = min(b, 4.9 * t * t / sy), a = aWave.w * 47.0;
    transformed.y += aFx.x / sy - f - max(0.0, aFx.w - 1.35 - 0.3 * aWave.w) * 0.7;
    transformed.xz += vec2(cos(a), sin(a)) * f * (0.10 + 0.35 * fract(aWave.w * 13.0));
  }
  #ifdef RUBBLE
  bool gone = aWave.z > aFx.y;
  #else
  bool gone = aFx.y >= 0.5 && aWave.z > 0.0 && aWave.z <= aFx.y * 1.5 - 0.5;   // %50'de ilk çeyrek, giderek hepsi
  #endif
  if (uHeightK.z > 0.0) {
    vec3 w = (instanceMatrix * vec4(transformed, 1.0)).xyz; float g = groundAt(w.xz);
    if (uConf > 0.5) {                      // duvar ve moloz zemini izler; aFx.x = gömülme (yıkılırken ve molozda)
      #ifdef RUBBLE
      float sink = aFx.x;
      #else
      float sink = aFx.w > 0.0 ? aFx.x : -aFx.w;       // eksi aFx.w: kapı gibi alçalan dost duvar (m)
      #endif
      transformed.y += (g - instanceMatrix[3].y - sink) / sy; sLow = position.y * sy + min(0.0, aFx.w);
    }
    else {
      sLow = w.y - g;
      if (position.y < 0.02 && normal.y < 0.5 && aFx.w <= 0.0) transformed.y -= clamp(sLow + 0.05, 0.0, 0.7) / sy;      // temel havada kalmaz
    }
  }
  if (gone) transformed = vec3(0.0);        // bütün köşeleri aynı noktada: çizilmez
}`;
const VERT_PARS = /* glsl */`
attribute vec4 aExt, aTeam;
#ifdef LOW
attribute vec3 aCol; varying vec3 vBase;
#endif
#ifdef DETAIL
varying vec3 vGrid, vGN; varying vec4 vMat;
#endif
${MOVE_PARS}
varying vec4 vExt, vTeam, vFx; varying vec3 vObj; varying float vUp, vLow; varying vec2 vRot;`;
const VERT_MAIN = /* glsl */`
${MOVE}
vExt = aExt; vTeam = aTeam; vFx = vec4(aFx.w > 0.0 ? 0.0 : aFx.x, aFx.yzw);
#ifdef RUBBLE
vFx = vec4(0.0);
#endif
 vObj = position; vUp = normal.y; vLow = sLow; vRot = normalize(instanceMatrix[0].xz);      // kapı kanadı menteşesinde döner: pişmiş normal de onunla
#ifdef LOW
vBase = aCol;
#endif
#ifdef DETAIL
{
  float code = floor(aExt.w * 255.0 + 0.5), cl = floor(code / 8.0), ax = floor((code - cl * 8.0) * 0.5), s = length(instanceMatrix[0].xyz);
  vGrid = vec3(position.x + position.z, position.y * 1.41421, position.z - position.x) * 0.70711 * s;      // ızgara eksenleri (duvarlar buna diktir)
  vGN = vec3(normal.x + normal.z, normal.y * 1.41421, normal.z - normal.x) * 0.70711;
  vMat = vec4(cl, ax, code - cl * 8.0 - ax * 2.0, aWave.w);
}
#endif`;
const FRAG_PARS = /* glsl */`
#ifdef LOW
varying vec3 vBase;
#endif
#ifdef DETAIL
precision highp sampler2DArray;
uniform sampler2DArray uDet; uniform float uDetFar; varying vec3 vGrid, vGN; varying vec4 vMat;
#endif
#ifdef RELIEF
uniform sampler2D uNrm; vec3 rN;
#endif
uniform float uGlow, uSnow, uNight; varying vec4 vExt, vTeam, vFx; varying vec3 vObj; varying float vUp, vLow; varying vec2 vRot;
vec3 don(vec3 v) { return vec3(vRot.x * v.x - vRot.y * v.z, v.y, vRot.y * v.x + vRot.x * v.z); }
float sGlow, sTeam, dRough = 0.0; vec3 dN = vec3(0.0);
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
#ifdef DETAIL
// Üç yönden döşeme; ağırlığı düşük yön örneklenmez (düz yüzde tek örnek). grain: v'nin izlediği eksen (0 gx, 1 yukarı, 2 gy; eksi = yok)
vec4 tri(float layer, vec3 P, vec3 px, vec3 py, vec3 w, float grain, inout vec3 dn) {
  vec4 o = vec4(0.0);
  if (w.x > 0.04) { vec4 t; if (abs(grain - 2.0) < 0.5) { t = textureGrad(uDet, vec3(P.yz, layer), px.yz, py.yz); dn.yz += (t.xy * 2.0 - 1.0) * w.x; } else { t = textureGrad(uDet, vec3(P.zy, layer), px.zy, py.zy); dn.zy += (t.xy * 2.0 - 1.0) * w.x; } o += t * w.x; }
  if (w.y > 0.04) { vec4 t; if (abs(grain) < 0.5) { t = textureGrad(uDet, vec3(P.zx, layer), px.zx, py.zx); dn.zx += (t.xy * 2.0 - 1.0) * w.y; } else { t = textureGrad(uDet, vec3(P.xz, layer), px.xz, py.xz); dn.xz += (t.xy * 2.0 - 1.0) * w.y; } o += t * w.y; }
  if (w.z > 0.04) { vec4 t; if (abs(grain) < 0.5) { t = textureGrad(uDet, vec3(P.yx, layer), px.yx, py.yx); dn.yx += (t.xy * 2.0 - 1.0) * w.z; } else { t = textureGrad(uDet, vec3(P.xy, layer), px.xy, py.xy); dn.xy += (t.xy * 2.0 - 1.0) * w.z; } o += t * w.z; }
  return o;
}
#endif`;
// Takım rengi: maske + mavi doku → parlaklığı korunup sahibin rengine çevrilir
const FRAG_MAIN = /* glsl */`
float gecit = floor(vTeam.w * 0.5 + 0.01);          // kapı kulesi: gövdede boydan boya geçit açılır (1: gx yönünde, 2: gy)
if (gecit > 0.5 && vObj.y < 1.2) {
  float en = abs(gecit < 1.5 ? vObj.z - vObj.x : vObj.x + vObj.z) * 0.70711, h = max(vObj.y - 0.95, 0.0);
  if (en * en + h * h < 0.0625) discard;
}
#ifdef LOW
diffuseColor.rgb = pow(max(vBase, 0.0), vec3(2.2));
#else
#include <map_fragment>
#endif
#ifdef RELIEF
{                                          // nesne uzayında pişmiş normal; kumaşın arka yüzünde terstir
  vec3 g = vec3((vGN.x - vGN.z) * 0.70711, vGN.y, (vGN.x + vGN.z) * 0.70711); rN = texture2D(uNrm, vMapUv).xyz * 2.0 - 1.0; rN = normalize(rN + g * 0.05); if (dot(rN, g) < -0.1) rN = -rN;
}
#define UP_ rN.y
#else
#define UP_ vUp
#endif
{
  vec3 c = diffuseColor.rgb;
  float blue = vExt.z * smoothstep(1.15, 1.6, c.b / max(max(c.r, c.g), 0.002));
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(mix(vec3(lum), c, vTeam.w - gecit * 2.0), mix(vTeam.rgb, vec3(dot(vTeam.rgb, vec3(0.2126, 0.7152, 0.0722))), 0.22) * min(lum / 0.165, 2.0), blue);
  sGlow = step(vExt.x, 0.3) * (1.0 - blue) * smoothstep(0.4, 0.65, c.r) * smoothstep(0.34, 0.24, c.b / max(c.r, 0.001)) * smoothstep(0.72, 0.6, c.g / max(c.r, 0.001));
  #ifdef DETAIL
  {
    float cl = floor(vMat.x + 0.5), far = length(vViewPosition), fade = 1.0 - smoothstep(uDetFar * 0.4, uDetFar, far);
    #ifndef LOW
    sGlow *= step(7.5, cl) * (vMat.w < 0.22 ? 0.12 : 0.75 + 0.4 * vMat.w);      // yalnız fener ve cam ışır (altın arma değil); bazı pencereler sönük
    #endif
    vec3 px = dFdx(vGrid), py = dFdy(vGrid), w = vGN * vGN; w *= w; w *= w; w *= step(0.06, w / max(w.x + w.y + w.z, 1e-5)); w /= max(w.x + w.y + w.z, 1e-5);
    if (fade > 0.0 && cl > 0.5 && cl < 7.5) {
      #ifdef RELIEF
      float brick = 0.0;                   // derz ve taş zaten dokuda pişmiş; ayrıntı yalnız yakında yüzeyin dokusunu verir
      #else
      float brick = vMat.z * step(cl, 2.5) * (1.0 - w.y);
      #endif
      // katman, 1 / döşeme boyu (m), kabartma, renk payı
      vec4 k = brick > 0.5 ? vec4(1.0, 0.80, 0.95, 0.95) : cl < 2.5 ? vec4(0.0, 1.35, 0.75, 0.85) : cl < 3.5 ? vec4(2.0, 1.7, 0.8, 0.75) : cl < 4.5 ? vec4(3.0, 1.6, 0.7, 0.8) : cl < 5.5 ? vec4(4.0, 2.4, 0.55, 0.8) : cl < 6.5 ? vec4(5.0, 2.2, 0.6, 0.8) : vec4(6.0, 0.9, 0.7, 0.9);
      vec4 t = tri(k.x, vGrid * k.y + (brick > 0.5 ? vec3(0.0) : vMat.w * vec3(7.3, 3.7, 5.1)), px * k.y, py * k.y, w, cl > 2.5 && cl < 3.5 ? floor(vMat.y + 0.5) : -1.0, dN);
      #ifdef RELIEF
      k.zw *= vec2(0.55, 0.45);
      #endif
      dN *= k.z * fade;
      c *= 1.0 + (t.z * 2.0 - 1.0) * k.w * fade;
      dRough = (0.5 - t.w) * 0.5 * fade;
    }
    if (vFx.y > 0.2 && cl > 0.5 && cl < 7.5 && abs(cl - 5.0) > 0.5 && far < 40.0) {       // çatlak: hasarla uzar ve genişler
      vec3 q = vec3(0.0); float wood = step(2.5, cl) * step(cl, 3.5);
      vec4 t = tri(7.0, vGrid * 0.62 + vFx.z * 7.0, px * 0.62, py * 0.62, w, -1.0, q);
      float grow = smoothstep(0.2, 0.85, vFx.y), open = smoothstep(0.75 - 0.5 * grow, 0.95 - 0.35 * grow, n3(vObj * 1.7 + vFx.z * 30.0) * 0.6 + t.z * 0.5);
      float ck = smoothstep(0.72, 0.30, t.w) * open * (1.0 - 0.75 * wood);
      c *= 1.0 - ck * 0.82; c *= 1.0 - 0.28 * open * t.z * (1.0 - wood);                    // kırık ağzı ve çevresindeki dökülme
      dN += q * open * (1.0 - 0.7 * wood); dRough += ck * 0.3;
    }
  }
  #endif
  if (vFx.y > 0.3) {                       // hasar: is ve yanık lekeleri
    float d = (vFx.y - 0.3) * 1.2, s = n3(vObj * 3.1 + vFx.z * 50.0) * 0.65 + n3(vObj * 9.0) * 0.35;
    float k = smoothstep(1.02 - d, 1.32 - d, s + 0.18);
    c = mix(c, c * vec3(0.18, 0.16, 0.14), k * 0.9); sGlow *= 1.0 - k;
  }
  sTeam = blue;                            // gölgede de takım rengi okunsun diye biraz ışır
  if (vLow < 0.6) {                        // dip: temas karartısı ve sıçramış toprak; kışın yığılan kar
    float n = n3(vObj * 6.0) * 0.6 + n3(vObj * 17.0) * 0.4, b = smoothstep(0.42, 0.0, vLow + (n - 0.5) * 0.28) * smoothstep(0.85, 0.3, vUp);
    c = mix(c, c * vec3(0.42, 0.37, 0.30) + vec3(0.010, 0.008, 0.004), b * 0.75 * (1.0 - 0.6 * uSnow));
    c = mix(c, vec3(0.74, 0.79, 0.86), uSnow * smoothstep(0.16, 0.05, vLow + (n - 0.5) * 0.22) * 0.9);
    sTeam *= 1.0 - b; dN *= 1.0 - 0.5 * b;
  }
  if (uSnow > 0.001) { float s = uSnow * smoothstep(0.35, 0.75, UP_ + (n3(vObj * 7.0) - 0.5) * 0.35) * (1.0 - sGlow); c = mix(c, vec3(0.80, 0.85, 0.92), s); dN *= 1.0 - 0.7 * s; }
  diffuseColor.rgb = c;
}
`;

/** conf: ağ zemini izler mi (duvar ve moloz); malzemeye özgü tek uniform */
function patchShader(sh) {
  Object.assign(sh.uniforms, U);
  sh.uniforms.uConf = { value: this.userData.conf || 0 };
  if (this.userData.nrm) sh.uniforms.uNrm = { value: this.userData.nrm };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', VERT_MAIN);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
    .replace('#include <map_fragment>', FRAG_MAIN)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vExt.y + dRough, 0.25, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vExt.x * 0.45;')
    .replace('#include <normal_fragment_maps>', `
#ifdef RELIEF
normal = mat3(viewMatrix) * don(rN);
#endif
normal = normalize(normal + mat3(viewMatrix) * don(vec3((dN.x - dN.z) * 0.70711, dN.y, (dN.x + dN.z) * 0.70711)));`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * (sGlow * uGlow * vec3(1.0, 0.80, 0.55) + vec3(sTeam * mix(0.22, 0.04, uNight))) + vec3(1.0, 0.62, 0.34) * vFx.x * 0.4;');
}
function patchDepth(sh) {
  Object.assign(sh.uniforms, U);
  sh.uniforms.uConf = { value: this.userData.conf || 0 };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${MOVE_PARS}`).replace('#include <begin_vertex>', MOVE);
}

function makeMaterial(map, conf, defs, nrm = null) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 });
  for (const k of defs) m.defines[k] = 1;
  if (nrm) m.defines.RELIEF = 1;
  m.userData.conf = conf; m.userData.nrm = nrm;
  m.onBeforeCompile = patchShader;
  return m;
}
function makeDepth(conf) {
  const m = new THREE.MeshDepthMaterial();
  m.userData.conf = conf;
  m.onBeforeCompile = patchDepth;
  return m;
}

// ---------------------------------------------------------------- model yükleme

function toGeometry(A) {
  const g = new THREE.BufferGeometry();
  const four = (arr) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(arr, 4), 3, 0, true);   // 3 + 1 bayt: hizalı
  g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
  g.setAttribute('normal', four(A.nrm));
  g.setAttribute('aExt', new THREE.BufferAttribute(A.ext, 4, true));
  g.setAttribute('aWave', new THREE.BufferAttribute(A.wave, 4, true));
  if (A.uv) g.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2)); else g.setAttribute('aCol', four(A.col));
  g.setIndex(new THREE.BufferAttribute(A.idx, 1));
  return g;
}

/** Bir kademenin örnekli ağı. ids: son karede yazılan kayıt sürümleri (değişmediyse yükleme yok) */
function makeMesh(geo, mat, cap, shadow, depth) {
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = shadow; mesh.receiveShadow = true;
  mesh.customDepthMaterial = depth;
  const team = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), fxa = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  team.setUsage(THREE.DynamicDrawUsage); fxa.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aTeam', team); geo.setAttribute('aFx', fxa);
  group.add(mesh);
  // Yükleme aralığı kalıcıdır: three her yüklemede silmesin (yeniden yazmak her karede bellek ayırırdı)
  const rm = { start: 0, count: 0 }, ra = { start: 0, count: 0 }, keep = (a, r) => { a.updateRanges.push(r); a.clearUpdateRanges = () => {}; };
  keep(mesh.instanceMatrix, rm); keep(team, ra); keep(fxa, ra);
  return { mesh, cap, n: 0, last: 0, dirty: false, ids: new Float64Array(cap), mat: mesh.instanceMatrix.array, team: team.array, fx: fxa.array, teamA: team, fxA: fxa, rm, ra };
}

function model(name) {
  let m = models.get(name);
  if (!m) models.set(name, (m = { name, ready: false, asked: false, top: 1, rad: 1, hi: null, lo: null, burn: [], fires: null, chimney: null, layer: -1 }));
  return m;
}

const sheets = new Map();            // doku adı -> { map, nrm }: surlar ve eşyalar aynı dokuyu paylaşır

/** Yapının dokusu (renk, kabartma); ekran kartına geçince ana bellekteki kopyası bırakılır */
async function loadSheet(name) {
  const { quality, renderer } = ctx, tier = kart(quality), size = tier === 'eco' ? 512 : tier === 'balanced' && /^(tower|esya|sur|kapi)/.test(name) ? 1024 : 0, id = life;
  const one = async (file, srgb) => {
    const get = () => loadBitmap(`${DIR}${file}.webp`, { imageOrientation: 'flipY', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' } : {}) }), bmp = await get().catch(get);
    if (id !== life) { bmp.close(); return null; }
    const t = new THREE.Texture(bmp);
    t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = tier === 'high' ? 8 : 4;
    t.onUpdate = () => { bmp.close(); t.onUpdate = null; };
    t.needsUpdate = true;
    await nextFrame();
    if (id === life) await seritle(renderer, t, () => id === life);
    if (id !== life) { t.dispose(); bmp.close(); return null; }
    return t;
  };
  const map = await one(name, true), nrm = await one(`${name}_n`, false);
  return map && nrm ? { map, nrm } : null;
}

/** Modelleri yükle: geometri ayrı iş parçacığında hazırlanır, dokular dilim dilim ekran kartına geçer */
async function loadModels(names) {
  const id = life, data = await compute('./structures_data.js', { dir: DIR, names }), breathe = slicer();
  for (let i = 0; i < names.length; i++) {
    const name = names[i], D = data[name];
    if (id !== life) return;                         // arada kapandı: sessizce bırak
    if (!D.fail && !sheets.has(D.sheet)) sheets.set(D.sheet, loadSheet(D.sheet));
    const S = D.fail ? null : await sheets.get(D.sheet).catch((e) => { D.fail = String(e); return null; });
    if (id !== life) return;
    if (!S) { sheets.delete(D.sheet); console.warn(`[fp] yapı modeli yüklenemedi: ${name}`, D.fail || 'doku'); continue; }
    const m = model(name), cap = /^(wall|def)/.test(name) ? 384 : /^[pky]_/.test(name) ? 128 : 64, wall = name.startsWith('wall');
    m.top = D.top; m.rad = D.rad; m.burn = D.burn; m.fires = D.fires; m.chimney = D.chimney; m.kanat = D.kanat;
    m.hi = makeMesh(toGeometry(D.hi), makeMaterial(S.map, wall ? 1 : 0, ['DETAIL'], S.nrm), cap, true, wall ? depthWall : depthMat);
    m.lo = makeMesh(toGeometry(D.lo), m.hi.mesh.material, cap, false, wall ? depthWall : depthMat);      // aynı doku ve gölgelendirici: geçişte ton değişmez
    if (ready.length < FOOT_LAYERS) {                       // ayak izi: temas gölgesinin katmanı
      m.layer = ready.length;
      footTex.image.data.set(D.foot, m.layer * D.foot.length);
      footTex.addLayerUpdate(m.layer); footTex.needsUpdate = true;
    }
    m.ready = true; ready.push(m);
    await breathe();
  }
}

/** Döşenen yakın ayrıntı katmanları; katman katman ekran kartına geçer */
async function loadDetail() {
  const id = life, tier = kart(ctx.quality), D = await compute('./structures_data.js', { detail: new URL('../../assets/fp/detail_struct.webp', import.meta.url).href });
  if (id !== life) return;
  const t = new THREE.DataArrayTexture(D.data, D.size, D.size, D.layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = Math.min(ctx.renderer.capabilities.getMaxAnisotropy(), tier === 'high' ? 8 : tier === 'balanced' ? 4 : 1);
  for (let l = 0; l < D.layers; l++) {
    await nextFrame();
    if (id !== life) return void t.dispose();
    t.addLayerUpdate(l); t.needsUpdate = true;
    ctx.renderer.initTexture(t);
  }
  t.image.data = null;
  U.uDet.value.dispose(); U.uDet.value = t;
}

/** Yıkıntı: yapının çevresine saçılan taş ya da kırık tahta (yarıçap 1; ölçek = yapının taban yarıçapı) */
function rubbleGeo(woody) {
  const pos = [], nrm = [], ext = [], colr = [], wave = [], idx = [], N = 34, e = new THREE.Euler(), q = new THREE.Quaternion(), c = [], n = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < 8; i++) c.push(new THREE.Vector3());
  for (let i = 0; i < N; i++) {
    const h = (k) => hash(i * 31 + k + (woody ? 977 : 0)), plank = h(0) < (woody ? 0.75 : 0.15), a = (i + h(1) * 0.8) / N * Math.PI * 2, r = i % 3 ? 0.78 + 0.55 * h(2) * h(3) : 0.2 + 0.6 * h(2);
    const sx = plank ? 0.12 + 0.16 * h(4) : 0.045 + 0.075 * h(4) * h(5), sy = plank ? 0.014 : sx * (0.55 + 0.35 * h(6)), sz = plank ? 0.028 + 0.012 * h(7) : sx * (0.7 + 0.4 * h(7));
    q.setFromEuler(e.set((h(8) - 0.5) * (plank ? 0.3 : 0.9), h(9) * 6.3, (h(10) - 0.5) * (plank ? 0.5 : 0.9)));
    for (let k = 0; k < 8; k++) c[k].set((k & 1 ? sx : -sx) * (1 - 0.3 * h(20 + k)), (k & 2 ? sy : -sy) * (1 - 0.3 * h(30 + k)), (k & 4 ? sz : -sz) * (1 - 0.3 * h(40 + k))).applyQuaternion(q).add(t.set(Math.cos(a) * r, sy * 0.55, Math.sin(a) * r));
    const tone = 0.8 + 0.4 * h(11), rgb = plank ? [96, 70, 46] : [112, 108, 101];
    for (const f of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) {
      const o = pos.length / 3;
      n.subVectors(c[f[1]], c[f[0]]).cross(t.subVectors(c[f[2]], c[f[0]])).normalize();
      for (const k of f) {
        pos.push(c[k].x, c[k].y, c[k].z); nrm.push(n.x * 127, n.y * 127, n.z * 127, 0); colr.push(rgb[0] * tone, rgb[1] * tone, rgb[2] * tone, 0);
        ext.push(0, 215, 0, plank ? 28 : 16); wave.push(0, 0, 122 + 130 * (i * 7 % N) / N, h(12) * 255);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  return toGeometry({ pos: new Float32Array(pos), nrm: new Int8Array(nrm), ext: new Uint8Array(ext), col: new Uint8Array(colr), wave: new Uint8Array(wave), idx: new Uint16Array(idx) });
}

/** Temas gölgesi: zemini izleyen ızgara; ayak izi katmanıyla zemini çarparak karartır */
function makeFeet() {
  footTex = new THREE.DataArrayTexture(new Uint8Array(64 * 64 * 2 * FOOT_LAYERS), 64, 64, FOOT_LAYERS);
  footTex.format = THREE.RGFormat; footTex.magFilter = footTex.minFilter = THREE.LinearFilter; footTex.unpackAlignment = 1; footTex.needsUpdate = true;
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], n = 10, w = n + 1;
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) pos.push(x / n * 2 - 1, 0, z / n * 2 - 1);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * w + x; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const at = [4, 1].map((k, i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(FOOT_CAP * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(i ? 'iStr' : 'iPos', a); return a; });
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uHeight: U.uHeight, uHeightK: U.uHeightK, uFootprint: { value: footTex } }, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: /* glsl */`
attribute vec4 iPos; attribute float iStr; uniform sampler2D uHeight; uniform vec4 uHeightK; varying vec3 vP; varying float vS;
void main() {
  vec2 w = iPos.xy + position.xz * iPos.z;
  vec4 mv = viewMatrix * vec4(w.x, texture2D(uHeight, (w - uHeightK.xy) * uHeightK.zw).r + 0.012, w.y, 1.0);
  float d = length(mv.xyz); vP = vec3(position.xz * 0.5 + 0.5, iPos.w); vS = iStr * (1.0 - smoothstep(24.0, 38.0, d));
  gl_Position = projectionMatrix * vec4(mv.xyz * (1.0 - 0.003 - 0.035 / max(d, 0.1)), 1.0);      // zemin ağının altında kalmasın
}`,
    fragmentShader: /* glsl */`
precision highp sampler2DArray; uniform sampler2DArray uFootprint; varying vec3 vP; varying float vS;
void main() {
  vec2 f = texture(uFootprint, vP).rg; float k = clamp(f.r * 0.60 + f.g * 0.50, 0.0, 0.85) * vS;
  if (k < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.30, 0.28, 0.26), k), 1.0);
}` }));
  mesh.frustumCulled = false; mesh.renderOrder = -2;
  group.add(mesh);
  return { g, mesh, a: at[0], b: at[1] };
}

/** Çevredeki yapıların temas gölgeleri (paket başına; yapı oynamaz) */
function buildFeet(now) {
  const a = feet.a.array, b = feet.b.array, { x: px, z: pz } = fp.p;
  let n = 0;
  for (let k = 0; k < all.length && n < FOOT_CAP - 5; k++) {
    const r = all[k], d = hypot(r.x - px, r.z - pz);
    if (d > (r.code === 1 || r.code === 2 ? 22 : r.esya ? 16 : 40)) continue;
    for (let i = 0; i < r.parts.length; i++) {
      const m = r.parts[i];
      if (!m.ready || m.layer < 0) continue;
      a[n * 4] = r.x; a[n * 4 + 1] = r.z; a[n * 4 + 2] = (m.rad + 0.5) * r.k; a[n * 4 + 3] = m.layer;
      b[n++] = r.dieAt ? 1 - clamp01((now - r.dieAt) / 1800) : i ? 0.7 : 1;
    }
  }
  feet.g.instanceCount = n; feet.mesh.visible = n > 0 && U.uHeightK.value.z > 0;
  feet.a.needsUpdate = feet.b.needsUpdate = true;
}

/** Yıkılan yapının geride bıraktığı moloz: sabit havuz, en eskisi yeniden kullanılır */
const piles = [];
for (let i = 0; i < PILES; i++) piles.push({ x: 0, y: 0, z: 0, f: 1, kind: 0, at: -1e9, seed: hash(i + 71), team: new Float32Array([0.5, 0.5, 0.5, 1]), dieAt: 0, damage: 1, uid: 0 });
let pileAt = 0, pilesEnd = 0;
const footOf = (r) => (r.push ? r.push / LX : r.r * 0.7);
const woody = (r) => (r.code === 1 || r.code === 3 || r.code === 12 || r.code === 16 || (r.code === 15 && r.level === 1) ? 1 : 0);
function leavePile(r, now) {
  const p = piles[pileAt++ % PILES];
  p.x = r.x; p.y = r.y; p.z = r.z; p.f = footOf(r) * (r.code <= 2 ? 0.8 : 0.95); p.kind = woody(r); p.at = now; p.uid = ++uid; pilesEnd = now + 19000;
}
/** Yeni yapı molozun üstüne kurulduysa moloz kalkar */
function clearPiles(r) {
  for (let i = 0; i < PILES; i++) { const p = piles[i]; if (hypot(p.x - r.x, p.z - r.z) < p.f + 0.3) p.at = -1e9; }
}

/** Oyun sürerken gereken modeller sırayla yüklenir */
async function drain() {
  if (busy) return;
  busy = true;
  while (queue.length) await loadModels(queue.splice(0)).catch((e) => console.warn('[fp] yapı modelleri', e));
  busy = false;
}

// ---------------------------------------------------------------- kayıtlar

const want = (name) => { const m = model(name); if (!m.asked) { m.asked = true; queue.push(name); } return m; };
const cellKey = (gx, gy) => (gx + 2048) * 4096 + gy + 2048;
const levelOf = (s) => clamp(s.level || 1, 1, 5);

function modelName(code, lv) {
  return code === 99 ? `tower_${lv}` : KIND[code] ? `${KIND[code]}_${lv}` : code === 1 ? 'wall_wood_post' : code === 2 ? 'wall_stone_post' : DEF[code];
}

/** Zeminin en alçak kenarına otur: eğimde bir köşesi havada kalmasın */
function groundY(x, z, r) {
  const g = ctx.ground;
  if (!g) return 0;
  const h = g.height(x, z);
  let lo = h;
  for (let i = 0; i < 4; i++) lo = Math.min(lo, g.height(x + (i < 2 ? r : -r) * 0.7, z + (i & 1 ? r : -r) * 0.7));
  return Math.max(lo, h - 0.3);
}

function newRec(id) {
  const r = {
    id, idx: recs.size, stamp: 0, uid: ++uid, code: -1, level: 0, gx: 0, gy: 0, owner: null, color: '', neutral: false, name: '',
    x: 0, y: 0, z: 0, k: 1, r: 1, top: 1, seed: hash(typeof id === 'number' ? id : 7), hp: 1, mhp: 1, shown: 1,
    hitAt: -1e9, hitPow: 0, flashAt: -1e9, popAt: -1e9, dieAt: 0, damage: 0, stage: 0, hi: false, burstAt: -1e9, team: new Float32Array([0.5, 0.5, 0.5, 1]), push: 0, parts: [], dist: 1e9, enemy: false,
    esya: 0,                                            // çevre eşyası: listenin hangi sürümünde vardı
    kapi: null, kapiYon: '', yol: 0,                    // otomatik kapının modeli (kanatların menteşeleri onda), baktığı yön, kulede gövdeye açılan geçit
    gt: 0, arms: 0, gate: 0, gateAt: -1e9, gateOn: -1e9,       // komşu kolları (bit), kapı açıklığı 0..1, açılmaya başladığı an, en son gerektiği an
  };
  recs.set(id, r); all.push(r); placed = false;
  return r;
}

function drop(k) { recs.delete(all[k].id); all.splice(k, 1); placed = false; }

const setPart = (r, i, name) => { r.parts[i] = want(name); };

/** Bu kareden itibaren kaydın görünüşü değişti: ağlara yeniden yazılsın */
const touch = (r) => { r.uid = ++uid; };

function place(r, name, x, z, k, push) {
  const m = want(name);
  r.name = name; r.x = x; r.z = z; r.k = k; r.push = push;
  r.parts.length = 0;
  r.parts.push(m);
  r.r = m.rad * k; r.top = m.top * k;
  r.y = groundY(x, z, Math.min(1, r.r)); placed = false;
  touch(r);
}

function setTeam(r, hex, sat) {
  col.set(hex);
  r.team[0] = col.r; r.team[1] = col.g; r.team[2] = col.b; r.team[3] = sat;
  touch(r);
}

function onState(st) {
  const { store } = ctx, now = performance.now(), zo = st.zoneOwners || [], me = store.myPlayerId, push = store.config?.heroControl?.push;
  const players = st.players, myTeam = players?.[me]?.teamId ?? me;
  let moved = false, walls = false;
  stamp++;
  const list = st.structures;
  for (let i = 0; i < list.length; i++) {
    const s = list[i], lv = levelOf(s);
    let r = recs.get(s.id);
    if (r && r.dieAt) r.dieAt = 0;
    if (!r) { r = newRec(s.id); r.hp = s.hp; if (!fresh) r.popAt = now; }
    r.stamp = stamp;
    if (r.code !== s.code || r.level !== lv || r.gx !== s.gx || r.gy !== s.gy) {
      const m = want(modelName(s.code, lv));
      if (m.ready || !r.parts.length || r.code !== s.code) {        // yeni kademenin modeli inene kadar eskisi durur
        if (!fresh && r.code === s.code) r.popAt = now;
        const c = KIND[s.code] ? 0.5 : 0, camp = c > 0;
        r.code = s.code; r.level = lv; r.gx = s.gx; r.gy = s.gy;
        place(r, m.name, grid2x(s.gx + c, s.gy + c), grid2z(s.gx + c, s.gy + c), 1,
          push ? (s.code === 99 ? push.castle : camp ? push.camp : s.code <= 2 ? push.wall : push.tower) : 15);
        moved = true; if (s.code <= 6) walls = true;
        clearPiles(r);
        if (lv < 5 && s.code > 6) want(modelName(s.code, lv + 1));
      }
    }
    r.zone = s.zoneId;
    const neutral = s.code !== 99 && s.zoneId >= 0 && zo.length > 0 && zo[s.zoneId] !== s.ownerId;
    const color = neutral ? NEUTRAL : players?.[s.ownerId]?.color || (s.ownerId === me ? '#2e86de' : '#e03c3c');
    if (r.color !== color || r.owner !== s.ownerId) { if (r.owner !== s.ownerId) walls = true; r.owner = s.ownerId; r.color = color; r.neutral = neutral; setTeam(r, color, neutral ? 0.45 : 1); }
    const enemy = (players?.[s.ownerId]?.teamId ?? s.ownerId) !== myTeam;
    if (enemy !== r.enemy) { r.enemy = enemy; if (s.code <= 6) moved = true; }      // dost duvarı engel değildir: el değiştirince liste yenilenir
    if ((s.gt | 0) !== r.gt) { r.gt = s.gt | 0; moved = walls = true; }             // otomatik kapı açıldı / kapandı
    setHp(r, s.hp, s.maxHp, now);
  }
  if (push?.narrow) narrow = push.narrow;

  const C = cevre(ctx, st);
  const sade = ctx.quality.tier === 'eco', cv = C.v * 2 + (sade ? 1 : 0);
  if (cv !== cevreV || fresh) syncItems(C, players, cv, sade);
  const dens = st.wolfDens;
  if (dens) for (let i = 0; i < dens.length; i++) if (!C.gizli.has(dens[i].z)) moved = syncDen(dens[i], now, push) || moved;
  const traps = players?.[me]?.traps;
  if (traps) for (let i = 0; i < traps.length; i++) {
    const t = traps[i], id = `t${t.id}`, name = t.armed ? 'trap' : 'trap_sprung';
    const r = recs.get(id) || newRec(id);
    r.stamp = stamp; r.dieAt = 0;
    if (r.name !== name) { place(r, name, lx2x(t.wx), ly2z(t.wy), 1, 0); r.code = 0; setTeam(r, NEUTRAL, 1); }
  }

  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (r.stamp === stamp || r.dieAt || (r.esya && r.esya === cevreV)) continue;
    moved = walls = true;
    if (fresh || r.code <= 0) drop(k--); else { r.dieAt = now; leavePile(r, now); }
  }
  if (walls || later) linkWalls();
  if (moved) writeColliders();
  if (queue.length) drain();
  fresh = false;
  buildFx(now);
  buildFeet(now);
}

function setHp(r, hp, mhp, now) {
  if (hp < r.hp - 0.5 && !fresh) {
    // Parlama ve titreme giden canın payı kadardır; kuşatmada her pakette yeniden başlamaz
    const pow = clamp((r.hp - hp) / mhp * 9, 0.12, 1);
    r.hitAt = now;
    if (now - r.flashAt > 420 || pow > r.hitPow * 1.5) { r.flashAt = now; r.hitPow = pow; }
  }
  r.hp = hp; r.mhp = mhp;
  // Giden can payı, 1/16 adımla: görünüm buna göre kademelenir, onarılınca geri döner
  const dmg = mhp > 0 ? Math.floor((1 - clamp01(hp / mhp)) * 16 + 0.001) / 16 : 0, stage = dmg >= 0.75 ? 3 : dmg >= 0.5 ? 2 : dmg >= 0.25 ? 1 : 0;
  if (stage > r.stage && stage > 1 && !fresh) r.burstAt = now;        // parça koptu: kısa toz
  r.stage = stage;
  if (dmg !== r.damage) { r.damage = dmg; touch(r); }
}

let cevreV = -1;          // listenin sürümü × 2 + sade mi: kademe değişince eşya yeniden eşlenir
/** Çevre eşyası (fıçı, araba, çalı, leş…): kuşbakışındaki listenin aynısı. Kaydı yalnız görüntüdür: kod 0, çarpışması yok */
function syncItems(C, players, cv, sade) {
  cevreV = cv;
  for (const e of C.liste) {
    if (e.ad[0] === 'y' && !e.ad.startsWith('y_ot')) continue;          // zemin yaması: yamalar.js
    if (sade && e.k > 1) continue;                                      // gelişen bölgenin ek bitkisi: en düşük kademede çizilmez
    const id = `${e.ad}:${e.x.toFixed(2)},${e.z.toFixed(2)}`;
    let r = recs.get(id);
    if (!r) { r = newRec(id); place(r, e.ad, e.x, e.z, 1, 0); r.seed = hash(r.idx * 7 + 3); r.code = 0; }
    r.esya = cevreV;
    const color = players?.[e.ownerId]?.color || NEUTRAL;
    if (r.color !== color) { r.color = color; setTeam(r, color, 1); }
  }
}

function syncDen(d, now, push) {
  const id = `d${d.z}`, name = d.dead ? 'den_ruined' : 'den';
  let r = recs.get(id), moved = false;
  if (!r) r = newRec(id);
  r.stamp = stamp;
  if (r.name !== name && (r.name === '' || want(name).ready)) {
    if (r.name && !fresh) r.popAt = now;
    place(r, name, lx2x(d.wx), ly2z(d.wy), 1, push ? (d.dead ? push.denRuined : push.den) : 24);
    r.code = -2; r.enemy = !d.dead; r.owner = 'wild'; r.color = '#d97706';
    setTeam(r, r.color, 1);
    want('den_ruined');
    moved = true;
  }
  setHp(r, d.dead ? 1 : d.hp, d.dead ? 1 : d.mhp || 1, now);
  // Sınır totemleri: inin çevresinde aynı bölgede kalan 3 sabit nokta (scene.js _makeDenTotems)
  if (!d.dead) for (let i = 0; i < 3; i++) {
    const tid = totemIds[i] + d.z;
    let t = recs.get(tid);
    if (!t) {
      t = newRec(tid);
      const a = (d.z * 2.399) % (Math.PI * 2) + i * (Math.PI * 2 / 3), sc = ctx.store.scene;
      for (const rr of [240, 190, 150]) {
        const wx = d.wx * 5 + Math.cos(a) * rr, wy = d.wy * 5 + Math.sin(a) * rr * 0.62, x = lx2x(wx / 5), z = ly2z(wy / 5);
        if ((sc?.hitTestZone && sc.hitTestZone(wx, wy) !== d.z) || ctx.ground?.blocked?.(x, z)) continue;
        place(t, 'totem', x, z, 1, 0);
        break;
      }
      t.code = 0;
      setTeam(t, NEUTRAL, 1);
    }
    t.stamp = stamp;
  }
  return moved;
}
const totemIds = ['k0_', 'k1_', 'k2_'];

let later = false;                   // istenen sur ayağı henüz inmedi: bağlama yeniden denenecek
/** Komşu duvar ve kuleler kollarla bağlanır */
function linkWalls() {
  cells.clear(); later = false;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (r.code >= 1 && r.code <= 6 && !r.dieAt) cells.set(cellKey(r.gx, r.gy), r);
  }
  for (const r of cells.values()) {
    const mat = r.code === 1 ? 'wood' : 'stone';
    let n = 1, x = 0, y = 0;
    r.arms = 0;
    for (let i = 0; i < ARMS.length; i++) {
      const A = ARMS[i], nb = cells.get(cellKey(r.gx + A[1], r.gy + A[2]));
      if (nb && nb.owner === r.owner) { r.arms |= 1 << i; if (A[1]) x++; else y++; }
    }
    const kapi = r.gt & 1 ? (y > x ? 'gx' : 'gy') : '', eskiYon = r.kapiYon;      // otomatik kapı hatta dik bakar (2B ile aynı); duvarda o yöndeki kolların yerini tutar
    for (let i = 0; i < ARMS.length; i++) if (r.arms & (1 << i) && !(kapi && isWall(r) && (kapi === 'gy') === (ARMS[i][1] !== 0))) setPart(r, n++, `wall_${mat}_${ARMS[i][0]}`);
    if (kapi && !isWall(r)) setPart(r, n++, `wall_tower2_gate_${kapi}`);
    r.kapi = kapi ? want(`wall_${isWall(r) ? mat : 'tower2'}_gate_${kapi}`) : null; r.kapiYon = kapi; r.yol = kapi && !isWall(r) ? (kapi === 'gx' ? 1 : 2) : 0;
    if (kapi) for (const k of 'lr') want(`wall_kanat_${isWall(r) ? mat : 'tower'}_${k}`);
    if (!kapi !== !eskiYon) r.gate = 0;                    // kapı ile alçalan duvar aynı sayıyı kullanır
    if (isWall(r)) {                          // taş ayak: düz gidişte payanda, uçta çatılı ayak, köşe ve kavşakta burç (2B ile aynı)
      const duz = r.arms === 3 || r.arms === 12, ad = kapi ? `wall_${mat}_gate_${kapi}` : r.code === 1 ? 'wall_wood_post' : duz ? 'wall_stone_ara' : r.arms & (r.arms - 1) ? 'wall_stone_burc' : 'wall_stone_post';
      if (r.parts[0].name !== ad) { const m = want(ad); if (m.ready || !r.parts[0].ready) { r.parts[0] = m; r.name = ad; r.r = m.rad; r.top = m.top; placed = false; } else later = true; }
    }
    if (r.parts.length !== n) r.parts.length = n;
    touch(r);
  }
}

const SLACK = 0.15;                  // mantıksal birim: bildirilen konum yuvarlanınca (0,1) sunucunun dairesine girmesin
const isWall = (r) => r.code === 1 || r.code === 2;
let narrow = 7;                      // kapının ve tek hücrelik geçidin yanındaki kule dar davranır (sunucu: auto_gate.js)
const solid = (r) => r.push > 0 && !r.dieAt && (r.enemy || !(isWall(r) || (r.gt & 1)));
const pushOf = (r) => (r.code >= 3 && r.code <= 6 && !(r.gt & 1) && ((r.gt & 4) || (!r.enemy && (r.gt & 2))) ? narrow : r.push);

function writeColliders() {
  let n = 0;
  for (let k = 0; k < all.length; k++) if (solid(all[k])) n++;
  if (n * 4 > colliders.discs.length) colliders.discs = new Float32Array(n * 6);
  const d = colliders.discs;
  n = 0;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (!solid(r)) continue;
    const R = pushOf(r) + SLACK;
    d[n] = r.x; d[n + 1] = r.z; d[n + 2] = R / LX; d[n + 3] = R / LY;
    n += 4;
  }
  colliders.count = n / 4;
  colliders.version++;
}

/** Noktadaki en yüksek yapı tepesi (pay: metre) */
function topAt(x, z, pad = 0) {
  let top = -Infinity;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (r.dieAt || r.code === 0 || r.gate > 0.5) continue;
    const dx = x - r.x, dz = z - r.z, R = Math.min(r.r, r.code === 99 ? 1.9 : 1.3) + pad;
    if (dx * dx + dz * dz < R * R) top = Math.max(top, r.y + r.top);
  }
  return top;
}

// ---------------------------------------------------------------- alev, duman, toz

const FX_VERT = /* glsl */`
attribute vec4 iPos, iDat; uniform float uTime, uWind; varying vec2 vUv; varying vec4 vD; varying float vA, vFogDepth;
float h1(float n) { return fract(sin(n * 78.233) * 43758.5453); }
void main() {
  float kind = iDat.x, seed = iDat.y, t = 0.0; vec3 p = iPos.xyz; vec2 q = position.xy, s = vec2(iPos.w);
  vA = iDat.w; vUv = q + 0.5;
  if (kind < 0.5) {                                   // alev: dipten yükselir, yana kaçar
    s *= iDat.z > 0.5 ? vec2(1.0, 1.9) : vec2(0.85, 1.3) * (0.92 + 0.16 * h1(floor(uTime * 9.0 + seed * 50.0)));
    q.y += 0.42;
  } else if (kind < 1.5) {                            // duman sütunu: dizi dizi yükselen bulutlar
    t = fract(uTime * (0.13 + 0.05 * h1(seed)) + seed);
    p += vec3((uWind * 1.6 + 0.25) * t * t * 1.5 + (h1(seed * 3.1) - 0.5) * 0.25, t * iDat.z, (h1(seed * 5.7) - 0.5) * 0.25 + sin(t * 5.0 + seed * 9.0) * 0.12);
    s *= 0.5 + 1.9 * t; vA *= smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t);
  } else if (kind > 2.5) {                            // yıkılma tozu: iDat.z = başlangıç
    t = (uTime - iDat.z) / (1.3 + h1(seed) * 1.1);
    float a = seed * 6.2832 * 7.0, k = 1.0 - exp(-3.2 * max(t, 0.0));
    p += vec3(cos(a), 0.0, sin(a)) * k * (0.7 + h1(seed * 9.0)) * iPos.w * 1.5; p.y += k * (0.25 + h1(seed * 4.0) * 0.9) * iPos.w;
    s *= 0.6 + 1.3 * k; vA *= t < 0.0 || t > 1.0 ? 0.0 : smoothstep(0.0, 0.06, t) * (1.0 - t);
  }
  vec4 mv;
  if (kind < 0.5) {                                   // dikey eksenli
    vec4 c = viewMatrix * vec4(p, 1.0); vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), r = normalize(cross(up, -normalize(c.xyz)));
    mv = vec4(c.xyz + r * q.x * s.x + up * q.y * s.y, 1.0);
  } else {
    float a = seed * 40.0 + t * 1.2 * (h1(seed) - 0.5), ca = cos(a), sa = sin(a);
    mv = viewMatrix * vec4(p, 1.0); mv.xyz -= normalize(mv.xyz) * (kind < 2.5 && kind > 1.5 ? 0.25 : 0.0);
    mv.xy += (kind > 1.5 && kind < 2.5 ? q : mat2(ca, sa, -sa, ca) * q) * s;
  }
  vD = iDat; vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
  if (kind < 0.5 && iDat.z > 0.5) {                     // duvardaki yangın: yalnız derinliği öne alınır ki duvar yarısını kesmesin
    vec4 f = projectionMatrix * vec4(mv.xyz * (1.0 - min(0.5, s.x * 0.65 / length(mv.xyz))), 1.0);
    gl_Position.z = f.z / f.w * gl_Position.w;
  }
  if (vA < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FX_FRAG = /* glsl */`
uniform float uTime, uNight; uniform vec3 uLight; varying vec2 vUv; varying vec4 vD; varying float vA, vFogDepth;
#ifdef USE_FOG
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear, fogFar;
  #endif
#endif
float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 c = vUv - 0.5; vec4 o;
  if (vD.x < 0.5) {
    float y = vUv.y, n = n2(vec2(vUv.x * 3.5 + vD.y * 30.0, y * 2.6 - uTime * 2.7)) * 0.65 + n2(vec2(vUv.x * 8.0, y * 6.0 - uTime * 4.6 + vD.y * 9.0)) * 0.35;
    float x = c.x + (n - 0.5) * 0.42 * y, w = 0.30 * pow(max(1.0 - y, 0.0), 0.62) * smoothstep(-0.06, 0.16, y);
    if (vD.z > 0.5) {                                 // yangın: yukarı akan gürültüyle aşınır, tepede dillere ayrılır
      float u = c.x * 2.0 / (1.0 - 0.45 * y), yy = y - 0.10 * u * u, m = n2(vec2(vUv.x * 5.0 + vD.y * 31.0, y * 2.6 - uTime * 2.6)) * 0.62 + n2(vec2(vUv.x * 12.0 - vD.y * 7.0, y * 6.0 - uTime * 4.4)) * 0.38;
      float d = (1.0 - u * u) * (1.12 - yy * 0.95) - m * (0.45 + yy * 1.0), g = smoothstep(0.0, 0.32, d) * smoothstep(0.02, 0.42, yy + (m - 0.5) * 0.25);
      vec3 b = mix(vec3(0.95, 0.10, 0.01), vec3(1.0, 0.42, 0.06), smoothstep(0.05, 0.35, d)); b = mix(b, vec3(1.0, 0.72, 0.24), smoothstep(0.35, 0.75, d));
      o = vec4(b * g * (1.0 - 0.1 * uNight), g * 0.7) * vA;
    } else {
    float f = smoothstep(w, w * 0.35, abs(x)) * smoothstep(1.0, 0.45, y + (n - 0.5) * 0.9), core = smoothstep(w * 0.62, 0.0, abs(x)) * (1.0 - y * 1.15);
    vec3 k = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.52, 0.10), smoothstep(0.05, 0.5, f)); k = mix(k, vec3(1.0, 0.74, 0.26), clamp(core, 0.0, 1.0) * 0.8);
    o = vec4(k * f * (1.15 + 0.75 * uNight), f * 0.85) * vA;
    }
  } else if (vD.x > 1.5 && vD.x < 2.5) {
    float r = max(0.0, 1.0 - length(c) * 2.0);
    o = vec4(vec3(1.0, 0.46, 0.14) * r * r * vA * (0.9 + 0.1 * sin(uTime * 11.0 + vD.y * 60.0)), 0.0);
  } else {
    float d = length(c) * 2.0, n = n2(c * 5.0 + vD.y * 40.0) * 0.6 + n2(c * 11.0 - vD.y * 20.0) * 0.4;
    float a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.7) * vA;
    vec3 k = vD.x > 2.5 ? vec3(0.34, 0.30, 0.25) : mix(vec3(0.42), vec3(0.075), step(1.0, vD.w));     // yoğun duman = yangın, kara
    o = vec4(k * uLight * (0.75 + 0.5 * vUv.y + 0.3 * n) * a, a);
  }
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      o *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      o *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  if (o.a + o.r < 0.003) discard;
  gl_FragColor = o;
}`;

function quadBatch(cap, names, vertexShader, fragmentShader, extra) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = names.map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
  g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...U }, vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...extra,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  group.add(mesh);
  return { g, mesh, a: at[0], b: at[1], n: 0, cap };
}

function addFx(kind, x, y, z, size, seed, c, strength) {
  if (fx.n >= FX_CAP) return;
  const i = fx.n++ * 4, a = fx.a.array, b = fx.b.array;
  a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = size;
  b[i] = kind; b[i + 1] = seed; b[i + 2] = c; b[i + 3] = strength;
}

const near = Array.from({ length: 8 }, () => ({ d: 0, x: 0, y: 0, z: 0, s: 0 }));   // oyuncuya en yakın ateşler (balanced: ilk üçü)

/** Sönmeyen ateş: dil, gece halesi; en yakınları çevresini aydınlatır */
function yanan(x, y, z, s, seed, night, px, pz) {
  addFx(0, x, y, z, s, seed, 0, 1);
  if (night > 0.05) addFx(2, x, y + s * 0.5, z, s * 3.0 + 0.4, seed, 0, 0.18 * night);
  aydinlat(x, y + 0.45, z, Math.min(1.6, 0.6 + s * 1.6), px, pz);
}

/** Ateşi en yakınlar sırasına sok (nesneler yer değiştirir, bellek ayrılmaz) */
function aydinlat(x, y, z, s, px, pz) {
  const q = (x - px) ** 2 + (z - pz) ** 2 - s * 4, L = near.length - 1;
  for (let k = 0; k <= L; k++) if (q < near[k].d) {
    const o = near[L];
    for (let j = L; j > k; j--) near[j] = near[j - 1];
    near[k] = o; o.d = q; o.x = x; o.y = y; o.z = z; o.s = s;
    break;
  }
}

/** Alev ve duman konumları 100 ms'de bir yazılır; hareketleri gölgelendiricidedir */
function buildFx(now) {
  const { x: px, z: pz } = fp.p, far = ctx.quality.tier === 'eco' ? 30 : 60, night = fpKaranlik();
  fx.n = 0;
  for (const n of near) { n.d = lights.length > 3 ? 34 * 34 : 16 * 16; n.s = 0; }
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    const m = r.parts[0], d = hypot(r.x - px, r.z - pz);
    if (!m?.ready || d > far * 1.6) continue;
    if (r.dieAt) {
      const n = r.code <= 2 ? 6 : 16, s = clamp(r.r * 0.75, 0.35, 1.5);
      for (let i = 0; i < n; i++) addFx(3, r.x, r.y + 0.1, r.z, s, hash(i * 13 + r.idx), (r.dieAt / 1000 + (i & 3) * 0.16) % 3600, 0.75);
      continue;
    }
    if (d < far && !(r.neutral && r.code !== 17) && r.name !== 'den_ruined') {
      const F = m.fires;
      if (F) for (let i = 0; i < F.length; i++) { const f = F[i]; yanan(r.x + f[0] * r.k, r.y + f[1] * r.k, r.z + f[2] * r.k, f[3] * r.k, r.seed + i * 0.37, night, px, pz); }
      const C = ctx.quality.tier !== 'eco' && imar.kademe(r.zone) >= 3 ? m.chimney : null;          // gelişen bölgenin bacası tüter (kuşbakışıyla aynı kural)
      if (C) for (let i = 0; i < 6; i++) addFx(1, r.x + C[0] * r.k, r.y + C[1] * r.k, r.z + C[2] * r.k, 0.46, r.seed + i / 6, 1.9, 0.86);
    }
    if (now - r.burstAt < 1900) for (let i = 0; i < 7; i++) addFx(3, r.x, r.y + r.top * 0.3, r.z, clamp(r.r * 0.55, 0.3, 1.1), hash(i * 17 + r.idx), r.burstAt / 1000 % 3600, 0.5);
    if (r.kapi?.ready && r.kapi !== m && d < far && !r.neutral) for (const f of r.kapi.fires || []) yanan(r.x + f[0], r.y + f[1], r.z + f[2], f[3], r.seed + f[0], night, px, pz);      // kule girişinin meşaleleri
    if (!r.kapi && now - r.gateAt < 1500) for (let i = 0; i < 4; i++) addFx(3, r.x + (hash(r.idx + i * 5) - 0.5) * 0.7, r.y + 0.04, r.z + (hash(r.idx * 3 + i) - 0.5) * 0.7, 0.3, hash(i * 11 + r.idx), r.gateAt / 1000 % 3600, 0.4);
    if (r.stage > 1 && r.code > 2) {                           // %50: ince duman · %75: kara duman ve alev
      const hot = r.stage > 2, n = hot ? 8 : 4, h = r.code === 17 ? 0.9 : r.top * 0.68, B = m.burn;
      for (let i = 0; i < n; i++) addFx(1, r.x + (hash(r.idx + i) - 0.5) * r.r * 0.8, r.y + h, r.z + (hash(r.idx * 3 + i) - 0.5) * r.r * 0.8, hot ? 0.75 : 0.55, r.seed + i / n, hot ? 3.2 : 2.4, hot ? 1.0 : 0.4);
      if (hot) for (let i = 0, k = Math.min(B.length, r.code <= 6 ? 2 : 4); i < k; i++) for (let j = 0; j < 3; j++) {      // her odakta üç küçük dil
        const x = r.x + (B[i][0] + (hash(i * 7 + j) - 0.5) * 0.22) * r.k, y = r.y + (B[i][1] + 0.05 * j) * r.k, z = r.z + (B[i][2] + (hash(i * 5 + j + 40) - 0.5) * 0.22) * r.k, s = (0.13 + 0.03 * r.top) * (1 - 0.22 * j);
        addFx(0, x, y, z, s, r.seed + i * 0.31 + j * 0.17, 1, 0.9);
        if (!j && night > 0.05) addFx(2, x, y + s * 0.5, z, s * 5, r.seed + i, 0, 0.22 * night);
        if (!i && !j) aydinlat(x, y + 0.3, z, 1.5, px, pz);          // yanan yapı da çevresini aydınlatır
      }
    }
  }
  for (const f of ctx.dogaAtes || []) if (!f[5].gizli && hypot(f[0] - px, f[2] - pz) < far) yanan(f[0], f[1], f[2], f[3], f[4], night, px, pz);      // çapulcu ocağı, köprü mangalları (kayalar.js)
  fx.g.instanceCount = fx.n;
  fx.a.needsUpdate = fx.b.needsUpdate = true;
}

/** Karanlıkta en yakın ateşler çevresini aydınlatır; kaynak değişince ışık sönüp yeni yerinde yanar */
function updateLights(dt) {
  const guc = fpKaranlik(), A = ctx.post.ates;
  for (let i = 0; i < lights.length; i++) {
    const L = lights[i], n = near[i], u = L.userData;
    const same = n.s > 0 && Math.abs(L.position.x - n.x) + Math.abs(L.position.z - n.z) < 0.05;
    // Yan yana ateşler birbirine eklenip yüzeyi beyazlatmasın
    let crowd = 1;
    for (let k = 0; k < lights.length; k++) { const q = near[k]; if (k !== i && q.s > 0 && Math.abs(q.x - n.x) + Math.abs(q.z - n.z) < 3) crowd += 0.7; }
    const goal = same ? n.s * guc / crowd : 0;
    u.v += clamp(goal - u.v, -dt * 5, dt * 3);
    if (!same && u.v < 0.02 && n.s > 0) L.position.set(n.x, n.y, n.z);
    L.intensity = u.v * 3.0 * (1 + 0.16 * noise1(fp.now * 0.011, i + 1));
    if (i < 8) { const o = i * 4; A[o] = L.position.x; A[o + 1] = L.position.y; A[o + 2] = L.position.z; A[o + 3] = L.intensity; }       // hava ışığı (son.js)
  }
}

// ---------------------------------------------------------------- can göstergesi

const BAR_VERT = /* glsl */`
attribute vec4 iPos, iDat; uniform float uAspect; varying vec2 vUv; varying vec4 vD; varying float vHp;
void main() {
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); float w = clamp(-mv.z * 0.09, 0.45, 1.6);
  mv.xy += position.xy * vec2(w, w * 0.22); vUv = position.xy + 0.5; vD = iDat; vHp = iPos.w;
  gl_Position = projectionMatrix * mv;
}`;
const BAR_FRAG = /* glsl */`
varying vec2 vUv; varying vec4 vD; varying float vHp;
void main() {
  vec2 p = vUv * vec2(1.0, 0.22); float px = fwidth(p.x), lv = floor(vD.a + 0.001), al = (vD.a - lv) / 0.98;
  if (p.y > 0.135) {                                    // kademe pulları: 1-5 küçük baklava, sahibin renginde
    vec2 g = vec2(p.x - 0.5 + (lv - 1.0) * 0.0425, p.y - 0.18); float i = clamp(floor(g.x / 0.085 + 0.5), 0.0, max(lv - 1.0, 0.0));
    float e = abs(g.x - i * 0.085) + abs(g.y), o = (1.0 - smoothstep(0.036 - px, 0.036 + px, e)) * step(0.5, lv) * al;
    if (o < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.006, 0.008, 0.012), mix(vD.rgb, vec3(1.0), 0.25), 1.0 - smoothstep(0.024 - px, 0.024 + px, e)) * o, o);
    return;
  }
  vec2 q = abs(p - vec2(0.5, 0.065)) - vec2(0.5, 0.065) + 0.022; float d = length(max(q, 0.0)) - 0.022;
  float a = 1.0 - smoothstep(-px, 0.0, d), in1 = 1.0 - smoothstep(-0.016 - px, -0.016, d);
  float x = (p.x - 0.09) / 0.89, lit = 1.0 - smoothstep(vHp, vHp + px * 1.5, x);
  float by = p.y / 0.13;
  vec3 hp = mix(mix(vec3(0.75, 0.05, 0.03), vec3(0.85, 0.42, 0.05), smoothstep(0.1, 0.45, vHp)), vec3(0.16, 0.55, 0.12), smoothstep(0.45, 0.8, vHp));
  vec3 c = mix(vec3(0.012, 0.016, 0.022), hp * (0.75 + 0.5 * by), lit * step(0.0, x));
  c = mix(c, vD.rgb, step(p.x, 0.078)); c = mix(vec3(0.006, 0.008, 0.012), c, in1);
  a *= al * mix(0.75, 0.95, in1);
  gl_FragColor = vec4(c * a, a);
}`;

function updateBars(cam) {
  const now = fp.now, a = bars.a.array, b = bars.b.array;
  let n = 0;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (r.code === 0 || r.dieAt || r.dist > 42 || !r.parts[0]?.ready) continue;
    if (r.code === -2 && !r.enemy) continue;
    const hurt = now - r.hitAt < 4000, f = clamp01(r.hp / r.mhp);
    r.shown += (f - r.shown) * Math.min(1, fp.dt * 9);
    const reach = hurt ? 40 : f < 0.995 ? 18 : r.enemy && r.code > 2 ? 9 : 0;      // sağlam düşman yapısı yalnız ona bakarken
    if (r.dist > reach || n >= BAR_CAP) continue;
    if (reach === 9 && (Math.sin(fp.p.yaw) * (cam.x - r.x) + Math.cos(fp.p.yaw) * (cam.z - r.z)) < 0.93 * hypot(cam.x - r.x, cam.z - r.z)) continue;
    // Yapının oyuncuya bakan yüzünde, göz hizasının biraz üstünde
    const dx = cam.x - r.x, dz = cam.z - r.z, d = hypot(dx, dz) || 1, R = Math.min(r.r, d * 0.6) + 0.12, i = n * 4;
    a[i] = r.x + dx / d * R; a[i + 2] = r.z + dz / d * R;
    a[i + 1] = Math.min(r.y + r.top + 0.25, Math.max(r.y, cam.y - 1.5) + 1.75 + d * 0.09);
    a[i + 3] = r.shown;
    b[i] = r.team[0]; b[i + 1] = r.team[1]; b[i + 2] = r.team[2]; b[i + 3] = 0.98 * smoothstep(reach, reach * 0.82, r.dist) * smoothstep(0.6, 1.6, d - r.r * 0.5) + (r.code > 6 ? r.level : 0);
    n++;
  }
  bars.g.instanceCount = n;
  bars.mesh.visible = n > 0;
  if (n) bars.a.needsUpdate = bars.b.needsUpdate = true;
}

// ---------------------------------------------------------------- kare

const heightK = new THREE.Vector4();     // dünya → yükseklik dokusu

/** İki doğru parçasının en kısa uzaklığının karesi (düzlemde) */
function pointSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? clamp01(((px - ax) * dx + (pz - az) * dz) / l) : 0, ex = ax + dx * t - px, ez = az + dz * t - pz;
  return ex * ex + ez * ez;
}
function segSeg(ax, az, bx, bz, cx, cz, dx, dz) {
  const s1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), s2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  const s3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), s4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  if (s1 * s2 < 0 && s3 * s4 < 0) return 0;
  return Math.min(pointSeg(ax, az, cx, cz, dx, dz), pointSeg(bx, bz, cx, cz, dx, dz), pointSeg(cx, cz, ax, az, bx, bz), pointSeg(dx, dz, ax, az, bx, bz));
}

const path = new Float64Array(5);        // komutanın yarım saniyelik yolu: x0, z0, x1, z1, hız

/** Dost duvarın kapısı: komutanın yolu parçaya değecekse alçal, geçip gidince yüksel */
function moveGate(r, now, dt) {
  const dx = r.x - path[0], dz = r.z - path[1], reach = 1.6 + path[4] * GATE_SEC;
  if (!r.enemy && dx * dx + dz * dz < reach * reach) {
    let d = pointSeg(r.x, r.z, path[0], path[1], path[2], path[3]);
    for (let i = 0; i < 4 && d > GATE_R * GATE_R; i++) if (r.arms & (1 << i)) {
      const a = ARMS[i], ex = r.x + (a[1] - a[2]) * 0.35355, ez = r.z + (a[1] + a[2]) * 0.35355;
      d = Math.min(d, segSeg(path[0], path[1], path[2], path[3], r.x, r.z, ex, ez));
    }
    if (d < (kapida ? 0.06 : GATE_R * GATE_R)) r.gateOn = now;
  }
  const want = now - r.gateOn < GATE_HOLD ? 1 : 0;
  if (r.gate === want) return;
  if (want && r.gate === 0) r.gateAt = now;
  r.gate = clamp01(r.gate + dt * (want ? Math.max(3.6, path[4] * 0.45) : -1.7));
  touch(r);
}

let kapida = false;                     // komutan bir kapının geçidinde: yanındaki sur alçalmaz

/** Otomatik kapı: komutan ya da sahibinin yürüyen askeri yaklaşınca kanatlar menteşesinde açılır, geçince kapanır */
function swingGate(r, now, dt) {
  const near = r.dist < 45;
  if (near && !r.enemy) {
    const reach = KANAT_R + path[4] * GATE_SEC;
    if (hypot(r.x - path[0], r.z - path[1]) < reach && pointSeg(r.x, r.z, path[0], path[1], path[2], path[3]) < 1.1) r.gateOn = now;
  }
  if (near && (fp.frame + r.idx) % 6 === 0 && ctx.units?.near) {
    const n = ctx.units.near(r.x, r.z, KANAT_R, yakin);
    for (let i = 0; i < n; i++) { const u = yakin[i]; if (u.speed > 0.25 && (u.owner === r.owner || (!r.enemy && u.rel < 2))) { r.gateOn = now; break; } }
  }
  const want = now - r.gateOn < GATE_HOLD * 0.6 ? 1 : 0;
  if (r.gate === want) return;
  r.gate = clamp01(r.gate + dt * (want ? Math.max(KANAT_AC, path[4] * 0.42) : -KANAT_KAPAT));
  touch(r);
}

/** Kanatlar: menteşe noktasında dikey eksende dönen örnekler */
function drawLeaves(r, hi, id, x, y, z, s, sy, flash, age) {
  const K = r.kapi.kanat, t = smoothstep(0, 1, r.gate), aci = KANAT_ACI * t * (1 + 0.05 * Math.sin(t * Math.PI));
  if (K) for (let i = 0; i < K.length; i++) {
    const k = K[i], m = models.get(k[0]), v = id < 0 ? id : id * 8 + i;
    if (!m?.ready) continue;
    const L = hi ? m.hi : m.lo;
    if (L.n >= L.cap) continue;
    if (L.ids[L.n] === v) { L.n++; continue; }
    const o = L.n * 16, a = k[3] + k[4] * aci, c = Math.cos(a), n = Math.sin(a), M = L.mat;
    writeInstance(L, r, v, x + k[1] * s, y, z + k[2] * s, s, sy, 0, flash, age);
    M[o] = s * c; M[o + 2] = -s * n; M[o + 8] = s * n; M[o + 10] = s * c;
  }
}

/** Atlı komutan kemerin altından eğilerek ve geçidin ortasından geçer (yalnız kamera) */
function duck(p, dt) {
  let en = 0, kx = 0, kz = 0;
  kapida = false;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (!r.kapi || r.dieAt || r.enemy || r.dist > 6) continue;
    const dx = p.x - r.x, dz = p.z - r.z, gx = r.kapiYon === 'gx', boy = Math.abs(gx ? dx + dz : dz - dx) * 0.70711, sap = (gx ? dz - dx : dx + dz) * 0.70711, yan = Math.abs(sap);
    if (yan < 0.55 && boy < 2) {
      kapida = true;
      const k = -sap * (1 - smoothstep(0.75, 1.7, boy)) * (1 - smoothstep(0.45, 0.55, yan)) * 0.70711;
      kx = gx ? -k : k; kz = k;
    }
    if (yan < 0.8) en = Math.max(en, (p.eye + 0.25 - GECIT[isWall(r) ? 'wall' : 'tower']) * (1 - smoothstep(0.55, 1.5, boy)));
  }
  const c = fp.cam;
  c.egil += (en - c.egil) * (1 - Math.exp(-dt * 11));
  if (c.egil < 0.002 && !en) c.egil = 0;
  const h = 1 - Math.exp(-dt * 14);
  c.kayX += (kx - c.kayX) * h; c.kayZ += (kz - c.kayZ) * h;
  if (!kapida && Math.abs(c.kayX) + Math.abs(c.kayZ) < 0.002) c.kayX = c.kayZ = 0;
}

/** Bir parçayı ağın sıradaki yuvasına yaz */
/** flash: darbe parlaması (yıkılırken ve molozda: gömülme, m) · age: yıkılıştan beri sn */
function writeInstance(L, r, id, x, y, z, s, sy, tilt, flash, age) {
  const i = L.n++;
  L.ids[i] = id; L.dirty = true;
  const m = L.mat, o = i * 16, q = i * 4;
  // Ölçek + (yıkılırken) X ekseninde eğilme
  const c = Math.cos(tilt), n = Math.sin(tilt);
  m[o] = s; m[o + 1] = m[o + 2] = m[o + 3] = 0;
  m[o + 4] = 0; m[o + 5] = sy * c; m[o + 6] = sy * n; m[o + 7] = 0;
  m[o + 8] = 0; m[o + 9] = -s * n; m[o + 10] = s * c; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
  L.team[q] = r.team[0]; L.team[q + 1] = r.team[1]; L.team[q + 2] = r.team[2]; L.team[q + 3] = r.team[3] + (yolEk ? r.yol * 2 : 0);
  L.fx[q] = flash; L.fx[q + 1] = r.damage; L.fx[q + 2] = r.seed; L.fx[q + 3] = age;
}

let yolEk = false;                       // yazılan parça kapı kulesinin gövdesi ya da sur kolu: geçit ondan oyulur

function flush(L, shadow) {
  if (L.n !== L.last || L.dirty) {
    L.last = L.mesh.count = L.n;
    L.mesh.visible = L.n > 0;
    if (L.dirty && L.n) {                                  // yalnız dolu yuvalar yüklenir
      const M = L.mesh.instanceMatrix;
      L.rm.count = L.n * 16; L.ra.count = L.n * 4;
      M.needsUpdate = L.teamA.needsUpdate = L.fxA.needsUpdate = true;
    }
  }
  L.mesh.castShadow = shadow;
  L.n = 0; L.dirty = false;
}

/** Görünürlük kaydı: küre (gölgesi kadraja düşenler için paylı), tepe, yatay yarı en, uzaklık çarpanı */
function placeCull() {
  if (all.length > seen.cap) seen = cull.set(all.length * 2, CULL);
  for (let k = 0; k < all.length; k++) {
    const r = all[k], h = r.top * 0.5;
    seen.put(k, r.x, r.y + h, r.z, h + r.r + 2, r.y + r.top + 0.3, r.r, r.code === 99 ? 1.6 : r.r < 0.8 ? 0.7 : 1);
  }
  placed = true;
}

const frameF = new Float64Array(2);      // [şimdi, yakın kademe uzaklığı]: kesirli sayı değiştirge olarak geçerse her çağrı bellek ayırır

/** Görünen bir yapıyı ağlarına yaz */
function draw(r) {
  const now = frameF[0], hiDist = frameF[1];
  let x = r.x, y = r.y, z = r.z, s = r.k, sy = r.k, tilt = 0, flash = 0, age = 0, id = r.uid;
  const hit = (now - r.flashAt) / 1000, pop = (now - r.popAt) / 1000;
  if (hit >= 0 && hit < 0.35) {                          // darbe: kısa parlama ve titreme
    const q = 1 - hit / 0.35, a = q * q * r.hitPow, j = r.code <= 2 ? 0.03 : 0.022;
    flash = a;
    x += Math.sin(hit * 95 + r.idx) * a * j; z += Math.cos(hit * 83) * a * j;
    id = -(++uid);
  }
  if (pop >= 0 && pop < 0.4) {                           // kurulma / yükselme: hafif taşan büyüme
    const t = pop / 0.4;
    s = sy = r.k * (0.82 + 0.18 * t + Math.sin(t * Math.PI) * 0.09);
    id = -(++uid);
  }
  if (r.dieAt && r.gate > 0.5 && !r.kapi) return;                    // toprağa alçalmışken yıkıldı: yalnız molozu kalır
  if (r.dieAt) {                                          // çökme: sarsılır, dayanağını yitirip hızlanarak gömülür; küçük parçaları gölgelendirici düşürür
    age = Math.max(0.001, (now - r.dieAt) / 1000);
    const t = clamp01((age - 0.15) / (DYING - 0.6)), e = t * t, q = (1 - t) * Math.min(1, age * 5);
    x += Math.sin(now * 0.07) * 0.028 * q; z += Math.cos(now * 0.083) * 0.028 * q;
    flash = e * (r.top + 0.3); y -= flash; tilt = (r.seed - 0.5) * 0.32 * e;
    id = -(++uid);
  }
  const hi = r.hi = r.dist < hiDist * clamp(0.35 + 0.28 * Math.max(r.top, r.r * 1.3), 0.6, 1.8) * (r.hi ? 1.08 : 1);      // büyük yapı daha uzakta geçer; sınırda git-gel olmaz
  for (let i = 0; i < r.parts.length; i++) {
    const m = r.parts[i], L = hi ? m.hi : m.lo, v = id < 0 ? id : id * 8 + i;
    if (!m.ready || L.n >= L.cap) continue;
    if (r.gate > 0 && !r.dieAt && !r.kapi) age = -(r.top + 0.12) * smoothstep(0, 1, r.gate * 1.25 - (i ? 0 : 0.25));       // önce kollar, ardından direk
    yolEk = r.yol > 0 && m !== r.kapi;
    if (L.ids[L.n] === v) L.n++; else writeInstance(L, r, v, x, y, z, s, sy, tilt, flash, age);      // yuvada zaten bu varsa dokunma
  }
  yolEk = false;
  if (r.kapi?.ready) drawLeaves(r, hi, id, x, y, z, s, sy, flash, age);
  if (r.stage > 1 && !r.dieAt && r.dist < 45) {          // dökülen parçaların molozu
    const L = rubble[woody(r)], v = r.uid * 8 + 7, f = footOf(r);
    if (L.n < L.cap) { if (L.ids[L.n] === v) L.n++; else writeInstance(L, r, v, r.x, r.y, r.z, f, f, 0, 0, 0); }
  }
}

function drawPiles() {
  const now = frameF[0];
  if (now > pilesEnd) return;
  for (let i = 0; i < PILES; i++) {
    const p = piles[i], t = (now - p.at) / 1000;
    if (t < 0.1 || t > 19) continue;
    const L = rubble[p.kind], sink = 0.35 * (1 - smoothstep(0.1, 0.9, t) + smoothstep(15, 19, t)), v = sink > 0 ? -(++uid) : p.uid * 8 + 7;
    if (L.n < L.cap) { if (L.ids[L.n] === v) L.n++; else writeInstance(L, p, v, p.x, p.y, p.z, p.f, p.f, 0, sink, 0); }
  }
}

function update() {
  const { camera, quality, sun } = ctx, now = fp.now, cam = camera.position, env = fp.env;
  U.uTime.value = now / 1000 % 3600;
  U.uDetFar.value = kart(quality) === 'high' ? 17 : kart(quality) === 'balanced' ? 11 : 5;
  if (ctx.ground?.heightTex && U.uHeight.value !== ctx.ground.heightTex) { U.uHeight.value = ctx.ground.heightTex; U.uHeightK.value.copy(heightK); }
  U.uNight.value = env.night; U.uSnow.value = Math.max(env.snow * 0.85, env.cover * 0.95);   // çatıda biriken kar yağış dinince hemen erimez
  U.uWind.value = env.wind;
  U.uGlow.value = (0.4 + 2.3 * env.night) * (1 + 0.1 * noise1(now * 0.008));
  // Dumanın aydınlığı: güneş ve gök ışığının kabaca toplamı
  U.uLight.value.copy(sun.color).multiplyScalar(sun.intensity * 0.22).addScalar(0.32 - 0.24 * env.night);

  const zoom = Math.tan(camera.fov * Math.PI / 360) / TAN0, hiDist = quality.yapiDist ?? quality.unitHiDist * 1.5;
  if (!placed) placeCull();
  frameF[0] = now; frameF[1] = hiDist;
  cull.test(ctx, seen, all.length, quality.drawDist / zoom);
  const vis = seen.vis, dist = seen.dist;
  const p = fp.p, ahead = p.speed > 0.4 ? GATE_SEC + 0.35 / p.speed : 0;
  path[0] = p.x; path[1] = p.z; path[2] = p.x + p.vx * ahead; path[3] = p.z + p.vz * ahead; path[4] = p.speed;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    r.dist = dist[k] * zoom;
    if (r.kapi) { if (!r.dieAt) swingGate(r, now, fp.dt); } else if (isWall(r) && !r.dieAt && (r.gate > 0 || !r.enemy)) moveGate(r, now, fp.dt);
    if (vis[k] && (!r.dieAt || now - r.dieAt < DYING * 1000)) draw(r);
  }
  for (let k = all.length - 1; k >= 0; k--) if (all[k].dieAt && now - all[k].dieAt > 3000) drop(k);      // tozu dağılana kadar kayıt durur
  duck(p, fp.dt);
  drawPiles();
  for (let i = 0; i < ready.length; i++) { const m = ready[i]; flush(m.hi, quality.shadows); flush(m.lo, false); }
  flush(rubble[0], false); flush(rubble[1], false);
  updateBars(cam);
  if (lights.length) updateLights(fp.dt);
}

// ---------------------------------------------------------------- modül

export default {
  name: 'structures',
  colliders,
  topAt,

  async init(c) {
    ctx = c; fresh = busy = true;
    group = new THREE.Group();
    group.name = 'fpStructures';
    depthMat = makeDepth(0); depthWall = makeDepth(1);
    U.uDet.value = new THREE.DataArrayTexture(new Uint8Array(4 * 8).fill(128), 1, 1, 8);      // ayrıntı inene kadar etkisiz katman
    U.uDet.value.needsUpdate = true;
    U.uHeight.value = null; U.uHeightK.value.set(0, 0, 0, 0);
    feet = makeFeet();
    rubble = [0, 1].map((k) => makeMesh(rubbleGeo(k), makeMaterial(null, 1, ['LOW', 'DETAIL', 'RUBBLE']), 64, false, depthMat));
    fx = quadBatch(FX_CAP, ['iPos', 'iDat'], FX_VERT, FX_FRAG, { side: THREE.DoubleSide });
    fx.mesh.renderOrder = 6;
    bars = quadBatch(BAR_CAP, ['iPos', 'iDat'], BAR_VERT, BAR_FRAG, { fog: false });
    bars.mesh.renderOrder = 9;
    lights = kart(ctx.quality) === 'eco' ? [] : near.slice(0, kart(ctx.quality) === 'high' ? 8 : 3).map(() => { const L = new THREE.PointLight(0xffa45c, 0, kart(ctx.quality) === 'high' ? 11 : 8, 1.8); L.userData.v = 0; group.add(L); return L; });
    ctx.root.add(group);
    // Şu an sahadaki modeller beklenir; sonraki kademeler (busy inince) oyun sürerken sıradan gelir
    if (ctx.state) onState(ctx.state);
    const need = new Set();
    for (const r of all) for (const m of r.parts) need.add(m.name);
    queue.push(...queue.splice(0).filter((n) => !need.has(n)));
    const [pack] = await Promise.all([loadPack(new URL(`../../assets/fp/map_${ctx.store.mapId}.kfp`, import.meta.url).href), loadModels([...need]), loadDetail()]);
    const M = pack.meta, dx = (M.x1 - M.x0) / (M.cols - 1), dz = (M.z1 - M.z0) / (M.rows - 1);
    heightK.set(M.x0 - dx / 2, M.z0 - dz / 2, 1 / (dx * M.cols), 1 / (dz * M.rows));
    busy = false;
    // Gerçek boyutlar modelle birlikte gelir: yerleşim yeniden hesaplanır
    recs.clear(); all.length = 0; cells.clear(); fresh = true;
    if (ctx.state) onState(ctx.state);
  },

  enter() { fresh = true; },
  onState,
  update,

  dispose() {
    life++;
    for (const m of models.values()) if (m.ready) {
      for (const L of [m.hi, m.lo]) { L.mesh.geometry.dispose(); L.mesh.dispose(); }
      m.hi.mesh.material.dispose();
    }
    for (const b of [fx, bars, feet]) { b.g.dispose(); b.mesh.material.dispose(); }
    for (const L of rubble) { L.mesh.geometry.dispose(); L.mesh.material.dispose(); L.mesh.dispose(); }
    depthMat.dispose(); depthWall.dispose(); footTex.dispose(); U.uDet.value?.dispose();
    U.uDet.value = U.uHeight.value = null; ready.length = 0;
    for (let i = 0; i < PILES; i++) piles[i].at = -1e9;
    for (const L of lights) L.dispose();
    for (const q of sheets.values()) q.then((S) => { S?.map.dispose(); S?.nrm?.dispose(); }, () => {});
    group.removeFromParent();
    sheets.clear(); cevreV = -1; models.clear(); recs.clear(); all.length = 0; cells.clear(); queue.length = 0;
    colliders.count = 0; colliders.version++;
  },
};
