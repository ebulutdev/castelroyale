// Komutan gözü bitki örtüsü: haritanın ağaç/kaya/köprü ağı + yaprak kümeleri + çimen, çiçek ve yaprak döküntüsü.
//
//  * Ağaç ağı 24 m'lik parçalara bölünür; parçalar aynı köşe ve dizin tamponunu paylaşır, yalnız drawRange'leri ayrıdır.
//  * Yakın ağaçların düz yüzeylerine örnekli iğne/yaprak kümeleri oturur; uzaklaştıkça küçülüp ağın içine çekilir.
//  * Çimen: hücre ağı (binlerce sap, tek geometri) görünen hücreler için örneklenir. Üç ayrıntı halkası birbirine
//    sapları kısaltarak geçer. Yer, renk ve yoğunluk ekran kartında haritadan okunur: işlemci karede yalnız hücre listesini yazar.
//  * Diziler flora_data.js'te ayrı iş parçacığında hesaplanır. Mevsim değişince eski ve yeni görünüm zeminle aynı sürede
//    birbirine geçer: çimen iki haritanın karışımını okur, ağaçlar teker teker değişir.
//  * Ezilme: kameranın çevresinde sarmalanan 48 m'lik küçük doku; birimler ve at basar, saplar yavaşça doğrulur.
import { fp, MODE } from './state.js';
import { loadPack } from './pack.js';
import { LX, LY, grid2x, grid2z, lx2x, ly2z } from './coords.js';
import { hypot, clamp, damp, lerp } from './mathpool.js';
import { compute, turn, nextFrame } from './jobs.js';
import { WIND_X, WIND_Z } from '../weather.js';
import { RINGS, heightAt, stampMask } from './flora_data.js';
import { cevre } from './yerlesim.js';
import { YESER } from '../scene/canli.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href;
const TRAMPLE = 128, TRAMPLE_M = 48, TEXEL = TRAMPLE_M / TRAMPLE;
const FADE_SEC = 9;             // mevsim geçişi (ground.js ile aynı)

// Mevsim görünümü. h: boy, dens: sıklık, tint: sapın zemin renginden ne kadar ayrıldığı (tipK oranında tip rengine kayar),
// dry: saman sarısı yama oranı, flower/litter: çiçek ve yere düşmüş yaprak sıklığı, pal: onların renkleri (sRGB)
const LOOK = {
  spring: { h: 0.18, dens: 1, tip: '#93bf45', tipK: 0.28, dry: 0.04, flower: 0.5, litter: 0, pal: ['#f4f1e2', '#f0c63a', '#b58fd8', '#e77f8f'] },
  summer: { h: 0.205, dens: 1, tip: '#b3bd4c', tipK: 0.32, dry: 0.3, flower: 0.3, litter: 0, pal: ['#f2cf45', '#9a74c4', '#f3efe0', '#d9573c'] },
  autumn: { h: 0.18, dens: 0.85, tip: '#cfa04a', tipK: 0.42, dry: 0.55, flower: 0, litter: 1, pal: ['#cf6a1a', '#dba02c', '#a8341a', '#94602a'] },
  frost: { h: 0.15, dens: 0.62, tip: '#cdd3c4', tipK: 0.5, dry: 0.35, flower: 0, litter: 0.3, pal: ['#7a5226', '#8d6632', '#66401d', '#a08258'] },
  winter: { h: 0.165, dens: 0.30, tip: '#e9eef2', tipK: 0.55, dry: 1, flower: 0, litter: 0, pal: ['#7a5226', '#8d6632', '#66401d', '#a08258'] },
};

const MAX_CELLS = 192;

// Yapının çevresinde çimen bitmeyen yarıçap (m), koda göre
const clearRadius = (code) => (code === 99 ? 2.1 : code < 3 ? 0.55 : code < 11 ? 0.75 : code < 15 ? 1.6 : code === 16 ? 2 : code === 17 ? 1.7 : 1.3);

let THREE = null;
let ctxRef = null, group = null, map = null;   // map: { meta, H }
let look = null, prev = null;   // bu mevsimin ve kaybolmakta olan mevsimin GPU nesneleri: { season, trees, tint, mask, ... }
let fade = 1;                   // prev -> look
let building = 0;               // mevsim kurulumu sırası (yarım kalan kendini bırakır)
let rings = [], mats = null, noiseTex = null, leafTex = null, rockTex = null, trample = null, cardGeo = null;
let tierVersion = -1, cardFar = 0, ringScale = 1;
let structKey = 0;

// Bütün bitki gölgelendiricilerinin paylaştığı değerler (nesneler bir kez kurulur, yalnız value değişir)
const U = {
  uT: { value: 0 }, uWind: { value: null }, uNoise: { value: null },
  uHeight: { value: null }, uHeightK: { value: null }, uMapK: { value: null }, uTintA: { value: null }, uTintB: { value: null }, uMaskA: { value: null }, uMaskB: { value: null }, uMix: { value: 1 },
  uTrample: { value: null }, uFoot: { value: null }, uPix: { value: 0.002 },
  uH: { value: 0.17 }, uDens: { value: 1 }, uTip: { value: null }, uTipK: { value: 0.3 }, uDry: { value: 0 }, uFlower: { value: 0 }, uLitter: { value: 0 }, uPal: { value: null },
  uQ: { value: 1 }, uSnow: { value: 0 }, uCardFar: { value: 40 }, uRock: { value: null },
  uWear: { value: null }, uZoneMap: { value: null }, uYesil: { value: 0 },      // ground.js'in imar kanalı; doku ve konum init'te bağlanır
};

// lush: soluk pişmiş yeşili göz hizasında derinleştirir. stone: mavimsi kayayı griye çeker (gölgede gök mavisi zaten biner)
const SRGB = /* glsl */`
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 lush(vec3 c) {
  c *= mix(vec3(1.0), vec3(1.06, 1.0, 0.74), smoothstep(1.1, 1.6, c.g / max(c.b, 0.001)));
  return max(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 1.14), 0.0) * 0.68;
}
vec3 under(vec3 c, float cover) {      // yaprak kümelerinin altındaki gövde: koyu; karlı çamda koyu yeşil
  float snowy = smoothstep(0.7, 0.85, min(c.r, min(c.g, c.b)) / max(max(c.r, max(c.g, c.b)), 0.001));
  return mix(lush(c) * mix(1.0, 0.36, cover), vec3(0.045, 0.075, 0.055), snowy * cover * 0.85);
}
vec3 stone(vec3 c) { return mix(c, dot(c, vec3(0.3, 0.6, 0.1)) * vec3(1.1, 1.0, 0.88), 0.85 * smoothstep(1.02, 1.2, c.b / max(c.r, 0.001))); }
`;

// ---------------------------------------------------------------- gölgelendiriciler

// Rüzgâr: dalga dalga gelen esinti (gürültü dokusu rüzgâr yönünde kayar) + yerinde titreşim
const WIND = /* glsl */`
uniform float uT; uniform vec3 uWind; uniform sampler2D uNoise;
float gustAt(vec2 p) {      // esinti cephesi: rüzgâra dik uzanan, onunla ~3 m/sn ilerleyen kuşaklar
  return texture2D(uNoise, vec2(dot(p, uWind.xy) * 0.030 - uT * 0.095, dot(p, vec2(-uWind.y, uWind.x)) * 0.013)).r;
}
`;

/** Lambert ışığına ince yaprak davranışı ekler: gölgeye yumuşak geçiş ve güneşe karşı bakınca içinden parlama. vThin: 0..1 */
function leafLight(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>',
    THREE.ShaderChunk.lights_lambert_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', /* glsl */`
    float glow = pow( saturate( dot( geometryViewDir, - directLight.direction ) ), 5.0 );
    vec3 irradiance = ( mix( dotNL, dotNL * 0.72 + 0.2, vThin ) + vThin * glow * 1.1 ) * directLight.color;`));
}

const GRASS_VERT = /* glsl */`
attribute vec4 aRoot;   // hücre içi x, z (0..1), sap boyunca t, yan (-1..1)
attribute vec4 aRand;   // yön, sıra (0..1), tohum, tür (0 sap, 1 çiçek, 2 düşmüş yaprak)
attribute vec2 aSize;   // boy, en
attribute vec4 aCell;   // köşe x, z, çeyrek dönüş, tohum
uniform sampler2D uHeight, uTintA, uTintB, uMaskA, uMaskB, uTrample; uniform float uMix;
uniform vec4 uHeightK, uMapK, uRing; uniform vec2 uFoot; uniform float uCell, uWide;
uniform float uSnow, uPix, uH, uDens, uTipK, uDry, uFlower, uLitter, uQ, uYesil; uniform vec3 uTip, uPal[4];
uniform sampler2D uWear; uniform vec4 uZoneMap;
varying vec3 vTint; varying float vThin;
${WIND}${YESER}
vec2 hv(vec2 w) { return texture2D(uHeight, (w - uHeightK.xy) * uHeightK.zw).rg; }     // x metre, y kaya/çakıl örtüsü
float hAt(vec2 w) { return hv(w).x; }
vec3 gN; vec3 gP;
void grass() {
  gN = vec3(0.0, 1.0, 0.0); gP = vec3(0.0, -99.0, 0.0); vTint = vec3(0.0); vThin = 0.0;
  vec2 q = aRoot.xy - 0.5;
  float c = aCell.z < 0.5 ? 1.0 : aCell.z > 1.5 && aCell.z < 2.5 ? -1.0 : 0.0, s = c != 0.0 ? 0.0 : aCell.z < 1.5 ? 1.0 : -1.0;   // çeyrek dönüş
  vec2 w = aCell.xy + (vec2(c * q.x - s * q.y, s * q.x + c * q.y) + 0.5) * uCell;
  float kind = aRand.w, seed = fract(aRand.z + aCell.w), dist = distance(vec3(w.x, cameraPosition.y - 1.0, w.y), cameraPosition);
  vec2 far2 = w - cameraPosition.xz;
  float ring = smoothstep(uRing.x, uRing.y, dist) * (1.0 - smoothstep(uRing.z, uRing.w, dist));
  if (ring <= 0.0) return;
  vec2 mapUv = (w - uMapK.xy) * uMapK.zw, mask = mix(texture2D(uMaskA, mapUv).rg, texture2D(uMaskB, mapUv).rg, uMix);
  vec4 patch4 = texture2D(uNoise, w * 0.037);              // geniş öbekler: sıklık, boy, kuruluk
  float im = texture2D(uWear, (w - uZoneMap.xy) * uZoneMap.zw).g, cic = 0.16 * smoothstep(0.34, 0.62, im);      // imar: gelişen bölgede ot boylanır, kademe 3'ten sonra çiçek artar
  float field = kind < 0.5 ? uDens * smoothstep(0.02, 0.6, mask.r) * (0.45 + 0.8 * patch4.g)
    : kind < 1.5 ? uFlower * (1.0 + 2.5 * cic) * smoothstep(0.5, 0.95, mask.r) * smoothstep(0.52 - cic, 0.72 - cic, texture2D(uNoise, w * 0.013 + 0.37).b)
    : uLitter * mask.r * max(mask.g * 1.6, smoothstep(0.45, 0.75, patch4.b) * 0.55);
  // Karın içinden yalnız sık öbekler çıkar; arası bembeyaz kalır
  if (kind < 0.5) field *= mix(1.0, 2.6 * smoothstep(0.50, 0.68, patch4.r * 0.5 + texture2D(uNoise, w * 0.17).g * 0.5), uSnow);
  float grow = smoothstep(0.0, 0.12, field * ring - aRand.y * uQ);
  if (grow <= 0.0) return;

  vec2 hr = hv(w);
  grow *= 1.0 - smoothstep(0.16, 0.46, hr.y + (patch4.a - 0.5) * 0.2);
  if (grow <= 0.0) return;
  float h0 = hr.x, e = 0.45;
  gN = normalize(vec3(h0 - hAt(w + vec2(e, 0.0)), e, h0 - hAt(w + vec2(0.0, e))));
  vec3 ground = mix(texture2D(uTintA, mapUv).rgb, texture2D(uTintB, mapUv).rgb, uMix);
  float a = aRand.x + aCell.w * 6.283;
  vec2 dir = vec2(cos(a), sin(a)), across = vec2(-dir.y, dir.x);

  if (kind > 1.5) {                                        // yere yapışık yaprak
    vec2 o = dir * position.x + across * position.z;
    gP = vec3(w.x, h0 + 0.012 + position.y + seed * 0.015, w.y) + vec3(o.x, -dot(gN.xz, o) / gN.y, o.y) * grow;
    vTint = uPal[int(seed * 3.99)] * (0.7 + 0.5 * fract(seed * 17.0));
    vThin = 0.3;
    gN = normalize(gN + vec3(dir.x, 0.0, dir.y) * 0.35);
    return;
  }

  float t = aRoot.z, flower = step(0.5, kind);
  float H = uH * aSize.x * (0.55 + 0.75 * patch4.r) * (0.72 + 0.5 * fract(seed * 7.3)) * (1.0 + 0.35 * mask.g) * mix(grow, 1.0, flower * 0.5) * (1.0 + 0.25 * im * (1.0 - uSnow));
  float gust = gustAt(w), sway = uWind.z * (0.06 + 1.55 * gust * gust * gust + 0.25 * gust);
  vec2 lean = dir * (0.16 + 0.42 * fract(seed * 3.7)) * (1.0 - 0.6 * flower);
  lean += uWind.xy * sway + across * sin(uT * (2.6 + seed * 2.0) + seed * 40.0 + w.x) * 0.07 * (0.35 + uWind.z);
  vec2 cam = w - uFoot;                                    // ezilme penceresi: kenarında söner
  float inside = 1.0 - smoothstep(18.0, 23.0, max(abs(cam.x), abs(cam.y)));
  if (inside > 0.0) {
    vec3 tr = texture2D(uTrample, w / ${TRAMPLE_M.toFixed(1)}).rgb;
    float press = tr.b * inside;
    lean = mix(lean, (tr.rg * 2.0 - 1.0) * 1.35 + dir * 0.25, press);
    H *= 1.0 - 0.62 * press;
  }
  float bend = min(1.0, dot(lean, lean));
  vec2 out2 = lean * H * t * t;
  vec3 root = vec3(w.x, h0 - 0.012, w.y);
  vec3 p = root + vec3(out2.x, H * t * (1.0 - 0.34 * bend * t), out2.y);

  float thick = max(0.0085 * aSize.y * uWide, dist * uPix) * (0.75 + 0.5 * fract(seed * 11.0));
  vec2 view = normalize(far2 + 1e-4), right = vec2(-view.y, view.x);
  vec2 flat2 = normalize(across + right * (dot(across, right) < 0.0 ? -0.55 : 0.55));   // yandan bakınca kaybolmasın
  p.xz += flat2 * aRoot.w * thick * mix(1.0, grow, flower);
  if (flower > 0.5 && dot(position, position) > 0.0) p += (vec3(dir.x, 0.0, dir.y) * position.x + vec3(across.x, 0.0, across.y) * position.z + vec3(lean.x * 0.3, 1.0, lean.y * 0.3) * position.y) * grow;
  gP = p;

  // Renk: dipte zemin rengi (gölgede), uca doğru açılır; uzakta zemine karışır
  float blend = smoothstep(18.0, 70.0, dist);
  float dry = uDry * smoothstep(0.35, 0.75, patch4.b + (fract(seed * 5.1) - 0.5) * 0.5);
  vec3 base = mix(ground, vec3(dot(ground, vec3(0.3, 0.6, 0.1))) * vec3(1.35, 1.06, 0.52), dry * 0.75);
  vec3 tip = mix(base * 1.45, uTip * (0.55 + 0.9 * dot(ground, vec3(0.3, 0.6, 0.1)) + 0.12), uTipK);
  vec3 blade = mix(base * mix(0.42, 0.8, blend), mix(tip, base * 1.12, blend * 0.7), smoothstep(0.0, 1.0, t));
  blade *= 0.86 + 0.3 * fract(seed * 23.0) + 0.55 * (gust - 0.45) * uWind.z * t;          // yatan sap açık yüzünü döner: esinti çayırda dalga dalga görünür
  blade = yeserDogrusal(blade, im * uYesil);
  blade = mix(blade, vec3(0.74, 0.79, 0.86), uSnow * smoothstep(0.25, 0.95, t + (fract(seed * 9.7) - 0.5) * 0.7) * 0.85);   // uçta kar
  vTint = blade;
  vThin = 0.25 + 0.75 * t;
  if (flower > 0.5 && dot(position, position) > 0.0) {
    int k = int(fract(seed * 2.0 + texture2D(uNoise, w * 0.006).g * 3.0) * 3.99);
    vTint = aSize.y < 0.5 ? vec3(0.75, 0.42, 0.05) : uPal[k] * (0.8 + 0.3 * fract(seed * 31.0));
  }
  gN = normalize(gN * 1.25 + vec3(dir.x, 0.0, dir.y) * 0.3 * (1.0 - blend) + vec3(lean.x, 0.0, lean.y) * 0.25);
}
`;

const TREE_VERT = /* glsl */`
attribute vec4 aLeaf;   // salınım ağırlığı, evre, yaprak mı, üstünde yaprak kümesi var mı (0 yok; 0,5..1: var, dalın dibinden ucuna)
uniform float uCardFar;
varying vec3 vRest; varying float vLeaf, vThin, vPhase; varying vec2 vKaba;      // vKaba: yaprak kümesi olmayan yüzeyin payı, dalın ucu
${WIND}
vec3 sway(vec3 p) {
  float g = gustAt(p.xz), ph = aLeaf.y * 6.283;
  float a = aLeaf.x * uWind.z * (0.03 + 0.13 * g + 0.025 * sin(uT * 1.7 + ph));
  p.xz += uWind.xy * a + vec2(-uWind.y, uWind.x) * aLeaf.x * uWind.z * 0.02 * sin(uT * 1.3 + ph * 1.7);
  p.y += aLeaf.z * aLeaf.x * uWind.z * 0.012 * sin(uT * 5.0 + p.x * 9.0 + p.z * 7.0);
  return p;
}
`;

const CARD_VERT = /* glsl */`
attribute vec3 iPos; attribute vec4 iDir, iNrm, iCol;   // iDir.w ağacın evresi, iNrm.w boy, iCol.a tür (0 iğne, 1 yaprak)
uniform float uCardFar; varying vec2 vCard; varying vec3 vTint; varying float vThin, vPhase;
${WIND}${SRGB}
`;

// Mevsim geçişi: ağaçlar teker teker döner (vPhase: ağacın sırası), dönen ağaç piksel piksel çözülür. Eski ve yeni birbirini tamamlar.
const KEEP = /* glsl */`
{ float k = vPhase * 0.86 + 0.14 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (k < uKeep.x || k >= uKeep.y) discard; }
`;

const DETAIL = /* glsl */`
{ // Yakından bakınca düz yüzeyde doku: yaprakta iğne kümeleri, kabukta dikey çizgi, taşta benek
  vec3 an = abs(normalize(cross(dFdx(vRest), dFdy(vRest))));
  vec2 uvD = an.y > max(an.x, an.z) ? vRest.xz : an.x > an.z ? vRest.zy : vRest.xy;
  vec4 d1 = texture2D(uNoise, uvD * vec2(0.55, vLeaf > 0.5 ? 0.38 : 0.55)), d2 = texture2D(uNoise, uvD * (vLeaf > 0.5 ? vec2(2.6, 1.5) : vec2(1.9, 1.2)));
  float near = 1.0 - smoothstep(14.0, 60.0, vViewPosition.z);
  float d = (d1.a - 0.5) * 0.7 + (d2.a - 0.5) * 0.9 * near;
  diffuseColor.rgb *= 1.0 + d * (vLeaf > 0.5 ? 0.75 : 0.5);
  float rock = vLeaf > 0.5 ? 0.0 : 1.0 - smoothstep(1.2, 1.7, diffuseColor.r / max(diffuseColor.b, 0.001));   // kahverengi = ahşap
  if (rock > 0.0) diffuseColor.rgb *= mix(1.0, 0.1 + texture2D(uRock, uvD * 0.3).r * 1.8, rock);
  if (vLeaf < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.86, 0.55), smoothstep(0.55, 0.8, d1.g) * 0.45 * an.y);
}
`;

// Yaprak kümesi çizilmeyen (uzak ya da zayıf kademe) ağaç: düz yüzey öbek öbek koyulaşır, dal uçları ve dış çizgi diş diş olur
const KABA = /* glsl */`
if (vKaba.x > 0.01) {
  vec3 qn = abs(cross(dFdx(vRest), dFdy(vRest)));
  vec2 uvK = qn.y > max(qn.x, qn.z) ? vRest.xz : qn.x > qn.z ? vRest.zy : vRest.xy;
  float igne = step(0.004, vKaba.y);
  vec3 k1 = texture2D(uNoise, uvK * mix(vec2(0.85), vec2(1.5, 0.55), igne)).rgb, k2 = texture2D(uNoise, uvK * mix(vec2(2.1), vec2(3.4, 1.3), igne) + 0.37).rgb;
  float obek = smoothstep(mix(0.4, 0.34, igne), mix(0.6, 0.68, igne), k1.b * 0.5 + k2.g * 0.5), dis = clamp((0.6 * k2.r + 0.4 * k1.g - 0.5) * 3.0 + 0.5, 0.0, 1.0);
  float bak = dot(normalize(vNormal), normalize(vViewPosition));
  if (vKaba.x > 0.5 && (vKaba.y > 0.80 + 0.25 * dis || bak < mix(-1.1, 0.44 * dis - 0.06, smoothstep(10.0, 16.0, vViewPosition.z)))) discard;      // yakında alttan bakılan tepe delinmesin
  vec3 ham = diffuseColor.rgb;
  float kar = smoothstep(0.62, 0.8, min(ham.r, min(ham.g, ham.b)) / max(max(ham.r, max(ham.g, ham.b)), 0.001));       // karlı çam: öbeklerin arası koyu yeşil
  vec3 dip = mix(ham * mix(vec3(0.30, 0.38, 0.34), vec3(0.42, 0.48, 0.44), igne), vec3(0.045, 0.075, 0.055), kar * 0.85), uc = ham * mix(vec3(1.08, 1.02, 0.88), vec3(1.4), kar);
  diffuseColor.rgb = mix(ham, mix(dip, uc, obek), vKaba.x);
}
`;

/** Göze yaklaşan ağaç açılır: gövde piksel piksel, yaprak yüzeyi yaprak iriliğinde deliklerle. Yaprak kümeleri köşe
 *  gölgelendiricisinde teker teker çekilir. Böylece ağacın içinden geçerken önü görünür. */
const CLOSE = /* glsl */`
if (vViewPosition.z < 3.6) {
  bool soft = vLeaf > 0.5 || vColor.b > 0.42;             // kışın dalın üstündeki kar kümesi de
  float gap, nokta = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (soft && vKaba.x > 0.5) gap = nokta * 1.01;          // yaprak kümesi çizilmeyen ağaç: iri delikler havada kırıntı bırakıyordu
  else if (soft) {
    vec3 q = abs(cross(dFdx(vRest), dFdy(vRest)));
    gap = (texture2D(uNoise, (q.y > max(q.x, q.z) ? vRest.xz : q.x > q.z ? vRest.zy : vRest.xy) * 1.3).a - 0.22) * 1.8;
  } else gap = nokta;
  if (gap > (soft ? smoothstep(vKaba.x > 0.5 ? 2.6 : 2.0, 3.6, vViewPosition.z) : smoothstep(0.3, 1.2, vViewPosition.z))) discard;
}
`;

/** Bir mevsimin ağaç ve yaprak malzemesi; geçişte iki takım aynı anda çizilir */
function makeTreeSet() {
  const keep = new THREE.Vector2(0, 1);
  const tree = new THREE.MeshLambertMaterial({ vertexColors: true });
  tree.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uKeep: { value: keep } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${TREE_VERT}${SRGB}`)
      .replace('#include <color_vertex>', 'float dEye = distance(position, cameraPosition); vec3 baked = lin(color); float kume = step(0.25, aLeaf.w), uzak = smoothstep(uCardFar * 0.62, uCardFar, dEye); vKaba = vec2(aLeaf.z * mix(1.0, uzak, kume), kume * max(0.0, aLeaf.w * 2.0 - 1.0)); vColor = vec4(aLeaf.z > 0.5 ? under(baked, kume * (1.0 - uzak) * smoothstep(2.2, 4.2, dEye)) : stone(baked), 1.0);')
      .replace('#include <begin_vertex>', 'vec3 transformed = sway(position); vRest = position; vLeaf = aLeaf.z; vThin = aLeaf.z * 0.45; vPhase = aLeaf.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise, uRock; uniform vec2 uKeep; varying vec3 vRest; varying float vLeaf, vThin, vPhase; varying vec2 vKaba;')
      .replace('#include <color_fragment>', `${KEEP}${CLOSE}#include <color_fragment>\n${DETAIL}${KABA}`);
    leafLight(sh);
  };
  tree.customProgramCacheKey = () => 'fpTree';
  const card = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.32, alphaToCoverage: true });
  card.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uLeafTex: { value: leafTex }, uKeep: { value: keep } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${CARD_VERT}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(iNrm.xyz);')
      .replace('#include <begin_vertex>', /* glsl */`
        float ph = fract(dot(iPos, vec3(3.1, 7.7, 5.3))) * 6.283, g = gustAt(iPos.xz), dC = distance(iPos, cameraPosition);
        float size = iNrm.w * (1.0 - smoothstep(uCardFar * 0.72, uCardFar, dC)) * smoothstep(0.75, 1.35, dC - 1.15 * fract(ph * 7.0));
        vec3 d = normalize(iDir.xyz), side = normalize(cross(d, iNrm.xyz) + 0.55 * sin(ph * 3.0) * iNrm.xyz);
        d = normalize(d + vec3(uWind.x, 0.12 * sin(uT * 4.0 + ph * 5.0), uWind.y) * uWind.z * (0.08 + 0.3 * g) + side * 0.07 * uWind.z * sin(uT * 3.1 + ph * 9.0));
        vec3 transformed = iPos + (d * position.y + side * position.x + iNrm.xyz * position.z) * size;
        vCard = vec2((position.x + 0.5 + iCol.a) * 0.5, position.y);
        vTint = lush(lin(iCol.rgb)) * mix(0.38, 1.14, position.y);
        vThin = 0.75; vPhase = iDir.w;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex; uniform vec2 uKeep; varying vec2 vCard; varying vec3 vTint; varying float vThin, vPhase;')
      .replace('#include <color_fragment>', `${KEEP}vec4 leaf = texture2D(uLeafTex, vCard); diffuseColor.rgb = vTint * leaf.r * 1.65; diffuseColor.a = leaf.a;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    leafLight(sh);
  };
  card.customProgramCacheKey = () => 'fpCard';
  const depth = new THREE.MeshDepthMaterial();          // gölge de ağaçla birlikte sallanır
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uKeep: { value: keep } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${TREE_VERT}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = sway(position); vPhase = aLeaf.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uKeep; varying float vPhase;').replace('#include <map_fragment>', KEEP);
  };
  depth.customProgramCacheKey = () => 'fpTreeDepth';
  return { tree, card, depth, keep };
}

function makeMaterials() {
  const grass = RINGS.map((r) => {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const own = { uRing: { value: new THREE.Vector4() }, uCell: { value: r.cell }, uWide: { value: r.w } };
    m.userData.ring = own.uRing.value;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, own);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${GRASS_VERT}`)
        .replace('#include <beginnormal_vertex>', 'grass(); vec3 objectNormal = gN;')
        .replace('#include <begin_vertex>', 'vec3 transformed = gP;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vThin;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      leafLight(sh);
    };
    m.customProgramCacheKey = () => 'fpGrass';
    return m;
  });
  return { grass, sets: [makeTreeSet(), makeTreeSet()] };
}

// ---------------------------------------------------------------- dokular

/** { data, w, h } → doku */
function dataTexture({ data, w, h }, format, mips) {
  const t = new THREE.DataTexture(data, w, h, format);
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = !!mips;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Dağlarla aynı kaya dokusu: ground_detail.webp'in 3. satırının ilk karesi (r = parlaklık oranı) */
async function loadRock() {
  const blob = await (await fetch(`${DIR}ground_detail.webp`)).blob(), S = 1024;
  const t = new THREE.Texture(await createImageBitmap(blob, 0, 2 * S, S, S, { resizeWidth: S / 2, resizeHeight: S / 2, colorSpaceConversion: 'none' }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.flipY = false; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Dünya -> doku katsayıları; yükseklik dokusunun ilk örneği ilk texelin ortasıdır */
function mapUniforms() {
  const { meta: M } = map, dx = (M.x1 - M.x0) / (M.cols - 1), dz = (M.z1 - M.z0) / (M.rows - 1);
  U.uHeightK.value = new THREE.Vector4(M.x0 - dx / 2, M.z0 - dz / 2, 1 / (dx * M.cols), 1 / (dz * M.rows));
  U.uMapK.value = new THREE.Vector4(M.x0, M.z0, 1 / (M.x1 - M.x0), 1 / (M.z1 - M.z0));
}

/** Yapıların ve kurt inlerinin altındaki çimeni sil. Yalnız yapı listesi değişince çalışır. */
function stampStructures(L, st) {
  const { mask, base, mw, mh } = L, d = mask.image.data, M = map.meta;
  d.set(base);
  for (const s of st.structures || []) {
    const c = s.code, o = c >= 11 && c <= 17 ? 0.5 : 0;      // 2×2 kampların merkezi
    stampMask(M, d, mw, mh, grid2x(s.gx + o, s.gy + o), grid2z(s.gx + o, s.gy + o), clearRadius(c), c === 99 ? 1.4 : 0.6, 0, -1);
  }
  for (const w of st.wolfDens || []) stampMask(M, d, mw, mh, lx2x(w.wx), ly2z(w.wy), 2, 1.5, 0, -1);
  for (const e of cevre(ctxRef, st).liste) if (e.ad[0] === 'y' && e.ad !== 'y_iz' && !e.ad.startsWith('y_ot')) stampMask(M, d, mw, mh, e.x, e.z, 0.42, 0.55, 0, -1);      // patika ve döşeme
  mask.needsUpdate = true;
}

// ---------------------------------------------------------------- ağlar

function freeArray() { this.array = null; }
/** Ekran kartına yüklenince ana bellekteki kopyası bırakılan tampon */
const gpuOnly = (a) => a.onUpload(freeArray);

/** Ağaç parçaları: hepsi aynı köşe ve dizin tamponunu paylaşır */
function makeTrees(T, set) {
  const A = {
    position: gpuOnly(new THREE.BufferAttribute(T.pos, 3)), normal: gpuOnly(new THREE.BufferAttribute(T.nrm, 3, true)),
    color: gpuOnly(new THREE.BufferAttribute(T.col, 3, true)), aLeaf: gpuOnly(new THREE.BufferAttribute(T.leaf, 4, true)),
  }, index = gpuOnly(new THREE.BufferAttribute(T.idx, 1)), root = new THREE.Group();
  root.name = 'fpTrees';
  const add = (g, material) => {
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    root.add(m);
    return m;
  };
  const chunks = T.chunks.map((c) => {
    const g = new THREE.BufferGeometry();
    for (const k in A) g.setAttribute(k, A[k]);
    g.setIndex(index);
    g.setDrawRange(c.from, c.count);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, c.y, c.z), c.r);
    const mesh = add(g, set.tree);
    mesh.castShadow = true;
    mesh.customDepthMaterial = set.depth;
    if (!c.cards) return { mesh, cards: null, x: c.x, z: c.z, r: c.r };
    const cg = new THREE.InstancedBufferGeometry(), inst = (a, n, norm) => gpuOnly(new THREE.InstancedBufferAttribute(a, n, norm));
    cg.setIndex(cardGeo.index);
    cg.setAttribute('position', cardGeo.attributes.position);
    cg.setAttribute('normal', cardGeo.attributes.position);   // gölgelendirici iNrm okur; ad three'nin düz gölgelemeye geçmemesi için var
    cg.setAttribute('iPos', inst(c.cards.pos, 3));
    cg.setAttribute('iDir', inst(c.cards.dir, 4, true));
    cg.setAttribute('iNrm', inst(c.cards.nrm, 4, true));
    cg.setAttribute('iCol', inst(c.cards.col, 4, true));
    cg.instanceCount = c.cards.pos.length / 3;
    cg.boundingSphere = g.boundingSphere;
    return { mesh, cards: add(cg, set.card), x: c.x, z: c.z, r: c.r };
  });
  return { root, chunks, buffers: Object.values(A) };
}

/** Çimen halkası; d: flora_data.js makeRing çıktısı */
function makeRing(def, d, material) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
  g.setAttribute('normal', g.attributes.position);           // gerçek yönü gölgelendirici hesaplar (ad, düz gölgelemeyi önler)
  g.setAttribute('aRoot', new THREE.BufferAttribute(d.root, 4));
  g.setAttribute('aRand', new THREE.BufferAttribute(d.rand, 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(d.size, 2));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CELLS * 4), 4);
  cells.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aCell', cells);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return { def, mesh, geo: g, cells, ends: d.ends, out: def.out1 };
}

/** Görünen çimen hücrelerini yaz. Kamera modülü sonra güncellendiği için bu karenin yönü fp.p'den hesaplanır. */
function placeCells(cam) {
  const M = map.meta, p = fp.p, diving = fp.mode !== MODE.FPS;
  const px = diving ? cam.position.x : p.x, pz = diving ? cam.position.z : p.z, py = diving ? cam.position.y : p.y + p.eye;
  // Yatay görüş kaması: eğik bakışta köşe ışınları açılır
  const ty = Math.tan((cam.fov + 8) * Math.PI / 360), a = Math.abs(p.pitch), ahead = Math.cos(a) - ty * Math.sin(a);
  const half = diving || ahead < 0.12 ? Math.PI : Math.atan((ty * cam.aspect) / ahead) + 0.05;
  const all = half > 1.45, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), cosH = Math.cos(half), sinH = Math.sin(half);
  for (let n = 0; n < rings.length; n++) {
    const R = rings[n], c = R.def.cell, arr = R.cells.array, cr = c * 0.72, out = R.out, inn = R.def.in0 * ringScale;
    let k = 0;
    const high = py - heightAt(map, px, pz);
    if (high < out) {
      const i0 = Math.floor((px - out) / c), i1 = Math.floor((px + out) / c), j0 = Math.floor((pz - out) / c), j1 = Math.floor((pz + out) / c);
      for (let j = j0; j <= j1 && k < MAX_CELLS; j++) for (let i = i0; i <= i1 && k < MAX_CELLS; i++) {
        const dx = (i + 0.5) * c - px, dz = (j + 0.5) * c - pz, d2 = dx * dx + dz * dz;
        if (d2 > (out + cr) * (out + cr) || (inn > cr && d2 < (inn - cr) * (inn - cr))) continue;
        if (!all) {                                          // kama dışı: iki kenar düzleminden de uzaklık
          const f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx);
          if (s * cosH - f * sinH > cr) continue;
        }
        if (!meadow((i * c - M.x0) / 4, (j * c - M.z0) / 4, c / 4)) continue;
        const h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0, o = k++ * 4;
        arr[o] = i * c; arr[o + 1] = j * c; arr[o + 2] = h & 3; arr[o + 3] = ((h >>> 3) & 255) / 256;
      }
    }
    R.geo.instanceCount = k;
    R.mesh.visible = k > 0;
    if (k) { R.cells.clearUpdateRanges(); R.cells.addUpdateRange(0, k * 4); R.cells.needsUpdate = true; }
  }
}

function meadow(x, z, n) {
  const { any, cw, ch } = look, old = prev?.any, i0 = Math.max(0, Math.floor(x)), j0 = Math.max(0, Math.floor(z)), i1 = Math.min(cw - 1, x + n), j1 = Math.min(ch - 1, z + n);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (any[j * cw + i] || (old && old[j * cw + i])) return true;
  return false;
}

// ---- Ezilme

const wrap = (i) => ((i % TRAMPLE) + TRAMPLE) % TRAMPLE;
let footX = 0, footZ = 0;       // pencerenin ortası (texel)

/** Pencere kayınca yeni giren satır ve sütunlar temizlenir (sarmalanan dokuda eski iz kalmasın) */
function moveWindow(x, z) {
  const d = trample.image.data, nx = Math.round(x / TEXEL), nz = Math.round(z / TEXEL), H = TRAMPLE / 2;
  if (Math.abs(nx - footX) >= TRAMPLE || Math.abs(nz - footZ) >= TRAMPLE) { for (let i = 0; i < d.length; i += 4) d[i + 2] = 0; }
  else {
    for (let c = Math.min(nx, footX); c < Math.max(nx, footX); c++) { const i = wrap(c + H); for (let j = 0; j < TRAMPLE; j++) d[(j * TRAMPLE + i) * 4 + 2] = 0; }
    for (let c = Math.min(nz, footZ); c < Math.max(nz, footZ); c++) { const j = wrap(c + H); for (let i = 0; i < TRAMPLE; i++) d[(j * TRAMPLE + i) * 4 + 2] = 0; }
  }
  footX = nx; footZ = nz;
}

/** (x, z)'de r yarıçaplı ayak: sapları dışa ve gidiş yönüne (fx, fz) yatırır. Ondalık bağımsız değişken her çağrıda bellek ayırır: FOOT'tan okunur */
const FOOT = new Float64Array(6);   // x, z, yarıçap, fx, fz, hız
function press() {
  const x = FOOT[0], z = FOOT[1], r = FOOT[2], fx = FOOT[3], fz = FOOT[4], gain = FOOT[5];
  if (Math.abs(x / TEXEL - footX) > TRAMPLE / 2 - 4 || Math.abs(z / TEXEL - footZ) > TRAMPLE / 2 - 4) return;
  const d = trample.image.data, R = r * 1.5;
  const i0 = Math.floor((x - R) / TEXEL), i1 = Math.ceil((x + R) / TEXEL), j0 = Math.floor((z - R) / TEXEL), j1 = Math.ceil((z + R) / TEXEL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = (i + 0.5) * TEXEL - x, dz = (j + 0.5) * TEXEL - z, l = Math.sqrt(dx * dx + dz * dz);
    if (l >= R) continue;
    const want = 255 * Math.min(1, (R - l) / (R - r * 0.6)), k = (wrap(j) * TRAMPLE + wrap(i)) * 4;
    if (d[k + 2] >= want) continue;
    const ox = (l > 0.01 ? dx / l : 0) * 0.75 + fx * 0.6, oz = (l > 0.01 ? dz / l : 0) * 0.75 + fz * 0.6;
    d[k] += (clamp(ox, -1, 1) * 127 + 128 - d[k]) * gain;
    d[k + 1] += (clamp(oz, -1, 1) * 127 + 128 - d[k + 1]) * gain;
    d[k + 2] += Math.max(1, (want - d[k + 2]) * gain);
  }
}

/** Çimeni ezen yakın askerler. Yerleri yalnız paketle değişir: her karede bütün orduyu taramak yerine pakette bir kez toplanır */
const near = new Float32Array(96 * 5);
let nearN = 0;
function collectNear(units) {
  const hx = fp.p.x * LX, hz = fp.p.z * LY;
  nearN = 0;
  if (units) for (let i = 0; i < units.length && nearN < 96; i++) {
    const u = units[i], dx = u.x - hx, dz = u.y - hz;
    if (dx > 24 * LX || dx < -24 * LX || dz > 24 * LY || dz < -24 * LY || u.id === fp.heroId) continue;
    const o = nearN++ * 5, moving = u.s === 'walk' || u.s === 'run' ? 1 : 0.2;
    near[o] = u.x / LX; near[o + 1] = u.y / LY; near[o + 2] = u.t === 'knight' || u.t === 'commander' || u.t === 'wolf_alpha' ? 0.5 : 0.3;
    near[o + 3] = u.fx * moving; near[o + 4] = u.fy * moving;
  }
}

let recover = 0;
function updateTrample() {
  const d = trample.image.data, p = fp.p, gain = Math.min(1, fp.dt * 16);
  moveWindow(p.x, p.z);
  recover += fp.dt * (58 - 47 * U.uSnow.value);              // tam ezik ot ~4,5 sn'de doğrulur; kardaki iz ~20 sn kalır
  const back = recover | 0;
  if (back) { recover -= back; for (let i = 2; i < d.length; i += 4) if (d[i]) d[i] = d[i] > back ? d[i] - back : 0; }
  FOOT[5] = gain;
  for (let i = 0, o = 0; i < nearN; i++, o += 5) {
    FOOT[0] = near[o]; FOOT[1] = near[o + 1]; FOOT[2] = near[o + 2]; FOOT[3] = near[o + 3]; FOOT[4] = near[o + 4];
    press();
  }
  const v = p.speed > 0.3 ? 1 / p.speed : 0;
  FOOT[0] = p.x; FOOT[1] = p.z; FOOT[2] = 0.55 - 0.2 * U.uSnow.value; FOOT[3] = p.vx * v; FOOT[4] = p.vz * v; FOOT[5] = Math.min(1, fp.dt * 24);
  press();
  U.uFoot.value.set(p.x, p.z);
  trample.needsUpdate = true;
}

// ---------------------------------------------------------------- mevsim ve kalite

function makeLook({ season, ground: G, trees }) {
  const set = look && mats.sets[0] === look.set ? mats.sets[1] : mats.sets[0];
  const tint = dataTexture(G.tint, THREE.RGBAFormat);
  tint.colorSpace = THREE.SRGBColorSpace;
  tint.onUpdate = () => { tint.image.data = null; tint.onUpdate = null; };   // ekran kartına geçti
  return { ...G, season, set, list: trees.list, tint, mask: dataTexture({ data: G.base.slice(), w: G.mw, h: G.mh }, THREE.RGFormat), trees: makeTrees(trees, set) };
}

/** Yeni mevsimin tampon ve dokularını kare kare yükle: hepsi tek karede belirgin takılma yapar */
async function upload(L, ctx) {
  const R = ctx.renderer, scene = new THREE.Scene(), cam = new THREE.Camera(), g = new THREE.BufferGeometry(), target = new THREE.WebGLRenderTarget(1, 1);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false }));   // çizilmez; three yalnız tamponunu yükler
  mesh.frustumCulled = false;
  g.boundingSphere = new THREE.Sphere();
  scene.add(mesh);
  L.up = g;                    // hiç çizilmeyen görünümün tamponlarını da dropLook bırakabilsin
  let n = 0;
  try {
    for (const x of [L.tint, L.mask, ...L.trees.buffers]) {
      await nextFrame();
      if (!group) return;
      if (x.isTexture) { R.initTexture(x); continue; }
      g.setAttribute('b' + n++, x);
      const old = R.getRenderTarget();
      R.setRenderTarget(target); R.render(scene, cam); R.setRenderTarget(old);
    }
  } finally { target.dispose(); mesh.material.dispose(); }
}

/** Görünümü değiştir: oyuncu içerideyse yavaşça, değilse hemen */
function useLook(next, ctx) {
  endFade();
  prev = look; look = next;
  group.add(next.trees.root);
  structKey = 0;
  stampStructures(next, ctx.state || {});
  map.meta.trees.splice(0, Infinity, ...next.list);         // çarpışma (motion.js) aynı diziyi okur: kışın ağaçların yeri değişir
  U.uTintB.value = next.tint; U.uMaskB.value = next.mask;
  U.uTintA.value = (prev || next).tint; U.uMaskA.value = (prev || next).mask;
  if (prev && fp.mode === MODE.FPS) setFade(0); else endFade();
}

function setFade(k) {
  fade = k;
  const a = LOOK[(prev || look).season], b = LOOK[look.season], t = clamp(k * 1.25 - 0.1, 0, 1);
  U.uMix.value = k;
  U.uH.value = lerp(a.h, b.h, k); U.uDens.value = lerp(a.dens, b.dens, k); U.uTipK.value = lerp(a.tipK, b.tipK, k); U.uDry.value = lerp(a.dry, b.dry, k);
  U.uFlower.value = lerp(a.flower, b.flower, k); U.uLitter.value = lerp(a.litter, b.litter, k);
  U.uTip.value.lerpVectors(a.tipC, b.tipC, k);
  for (let i = 0; i < 4; i++) U.uPal.value[i].lerpVectors(a.palC[i], b.palC[i], k);
  look.set.keep.set(0, prev ? t : 1);
  if (prev) prev.set.keep.set(t, 1);
}

function endFade() {
  if (!look) return;
  setFade(1);
  if (prev) { U.uTintA.value = look.tint; U.uMaskA.value = look.mask; dropLook(prev); prev = null; }
  look.set.keep.set(0, 1);
}

function dropLook(L) {
  L.tint.dispose(); L.mask.dispose(); L.up?.dispose();
  for (const c of L.trees.chunks) { c.mesh.geometry.dispose(); c.cards?.geometry.dispose(); }
  L.trees.root.removeFromParent();
}

/** Uzak ağaç parçalarını kapat */
function cullTrees(list, cx, cz, far) {
  for (let i = 0; i < list.length; i++) {
    const c = list[i], d = hypot(c.x - cx, c.z - cz) - c.r;
    c.mesh.visible = d < far;
    if (c.cards) c.cards.visible = cardFar > 0 && d < cardFar;
  }
}

function applyTier(ctx) {
  const q = ctx.quality;
  tierVersion = q.version;
  const dens = 0.2 + 0.8 * q.grass;
  ringScale = 0.55 + 0.45 * q.grass;
  U.uQ.value = 1 / dens;
  for (const R of rings) {
    const r = R.def;
    R.mesh.material.userData.ring.set(r.in0 * ringScale, r.in1 * ringScale, r.out0 * ringScale, r.out1 * ringScale);
    R.out = r.out1 * ringScale;
    R.geo.setDrawRange(0, R.ends[Math.min(R.ends.length, Math.ceil(R.ends.length * dens)) - 1]);
  }
}

export default {
  name: 'flora',

  async init(ctx) {
    ctxRef = ctx;
    THREE = ctx.THREE;
    group = new THREE.Group();
    group.name = 'fpFlora';
    ctx.root.add(group);
    const mapId = ctx.store.mapId || 'm8', season = ctx.season;
    const [pack, data, rock] = await Promise.all([loadPack(`${DIR}map_${mapId}.kfp`), compute('./flora_data.js', { dir: DIR, mapId, season, first: true }), loadRock()]);
    map = { meta: pack.meta, H: pack.get('height') };
    U.uWind.value = new THREE.Vector3(WIND_X, WIND_Z, 0.3);
    U.uFoot.value = new THREE.Vector2();
    U.uTip.value = new THREE.Vector3();
    U.uPal.value = [0, 1, 2, 3].map(() => new THREE.Vector3());
    const linear = (hex) => new THREE.Vector3().setFromColor(new THREE.Color(hex));
    for (const L of Object.values(LOOK)) { L.tipC = linear(L.tip); L.palC = L.pal.map(linear); }
    await turn();
    mapUniforms();
    U.uHeight.value = ctx.ground.heightTex; U.uWear.value = ctx.ground.wear.value; U.uZoneMap.value = ctx.ground.wearMap.value;
    U.uRock.value = rockTex = rock;
    U.uNoise.value = noiseTex = dataTexture(data.base.noise, THREE.RGBAFormat, true);
    noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
    leafTex = dataTexture(data.base.leaves, THREE.RGBAFormat, true);
    leafTex.anisotropy = 4;
    trample = new THREE.DataTexture(new Uint8Array(TRAMPLE * TRAMPLE * 4).fill(0), TRAMPLE, TRAMPLE, THREE.RGBAFormat);
    trample.wrapS = trample.wrapT = THREE.RepeatWrapping;
    trample.minFilter = trample.magFilter = THREE.LinearFilter;
    trample.needsUpdate = true;
    U.uTrample.value = trample;
    if (ctx.ground.tracks) { ctx.ground.tracks.value = trample; ctx.ground.foot.value = U.uFoot.value; }   // zemin de aynı izi gösterir
    mats = makeMaterials();
    // Ortadan hafif kırık yaprak düzlemi: yandan bakınca da kalınlığı var
    cardGeo = new THREE.BufferGeometry();
    cardGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0, 0, 0.12, 0.5, 0, 0, -0.5, 1, -0.12, 0, 1, 0.02, 0.5, 1, -0.12]), 3));
    cardGeo.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
    rings = RINGS.map((r, i) => makeRing(r, data.base.rings[i], mats.grass[i]));
    for (const R of rings) group.add(R.mesh);
    await turn();
    building++;
    useLook(makeLook(data), ctx);
    applyTier(ctx);
    if (season !== ctx.season) this.onSeason(ctx);           // kurarken mevsim değişti
  },

  /** Yeni mevsim arka planda hazırlanır, sonra eskisiyle yer değiştirir */
  async onSeason(ctx) {
    const id = ++building, stale = () => id !== building || !group;
    try {
      const data = await compute('./flora_data.js', { dir: DIR, mapId: map.meta.mapId, season: ctx.season });
      if (stale()) return;
      endFade();
      const next = makeLook(data);
      await upload(next, ctx);
      if (stale()) dropLook(next); else useLook(next, ctx);
    } catch (e) { console.warn('[fp] flora mevsimi', e); }
  },

  enter() {
    endFade();
    const d = trample.image.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = 128; d[i + 2] = 0; }
    footX = Math.round(fp.p.x / TEXEL); footZ = Math.round(fp.p.z / TEXEL);
  },

  onState(st) {
    if (!look) return;
    collectNear(st.units);
    let k = st.structures.length;
    for (let i = 0; i < st.structures.length; i++) { const s = st.structures[i]; k = (Math.imul(k, 31) + s.id * 7 + s.code + (s.level || 1) * 131 + (s.zoneId || 0) * 1013) | 0; }
    if (k !== structKey) { structKey = k; stampStructures(look, st); if (prev) stampStructures(prev, st); }
  },

  update(ctx) {
    if (!look) return;
    if (tierVersion !== ctx.quality.version) applyTier(ctx);
    if (prev) { setFade(Math.min(1, fade + fp.dt / FADE_SEC)); if (fade === 1) endFade(); }
    const cam = ctx.camera, w = U.uWind.value;
    w.z = damp(w.z, 0.25 + 0.95 * fp.env.wind, 0.8, fp.dt);
    U.uSnow.value = fp.env.cover || 0; U.uYesil.value = ctx.ground.yesil.value;
    U.uT.value += fp.dt * (0.7 + 0.6 * w.z);                 // zaman birikir: rüzgâr değişince saplar sıçramaz
    U.uPix.value = Math.tan(cam.fov * Math.PI / 360) / Math.max(1, ctx.uRes.value.y) * 1.1;
    updateTrample();
    placeCells(cam);
    // Dalışta kamera yüksekken görüş uzar
    cardFar = ctx.quality.kartDist; U.uCardFar.value = Math.max(1, cardFar);      // oynarken yavaşça kayar: her karede okunur
    const cx = cam.position.x, cz = cam.position.z, far = ctx.quality.drawDist + Math.max(0, cam.position.y - 3) * 6;
    cullTrees(look.trees.chunks, cx, cz, far);
    if (prev) cullTrees(prev.trees.chunks, cx, cz, far);
  },

  dispose() {
    building++;
    for (const L of [prev, look]) if (L) dropLook(L);
    look = prev = null;
    for (const R of rings) R.geo.dispose();
    rings = [];
    if (mats) { mats.grass.forEach((m) => m.dispose()); for (const t of mats.sets) { t.tree.dispose(); t.card.dispose(); t.depth.dispose(); } }
    rockTex?.image.close();
    for (const t of [noiseTex, leafTex, rockTex, trample]) t?.dispose();
    cardGeo?.dispose();
    group?.removeFromParent();
    group = mats = map = trample = noiseTex = leafTex = rockTex = cardGeo = null;
  },
};
