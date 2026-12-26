// Komutan gözü: gökyüzü, ışık ve sis. fp.env'in tek yazarı.
//
//  * SİS bütün modüllerde ortaktır: three'nin fog_* parçaları burada, modül yüklenirken değiştirilir. fog: true olan her malzeme
//    (ShaderMaterial'da uniforms'a THREE.UniformsLib.fog eklenmeli) uzaklık + alçak zemin sisi alır; rengi bakılan yöndeki
//    ufkun rengidir, bu yüzden uzak nesne gökyüzüne karışır.
//  * Gölgelendirici yazan modül: ATMO (GLSL) + atmo (paylaşılan uniform nesneleri) → fpHaze(yön), fpFogAmount(ışın), fpSky(yön).
//    ATMO kullanan malzemede fog: false kalmalı (aynı işlevler iki kez tanımlanmasın).
//  * BULUT GÖLGESİ de ortaktır: fog: true olan ışıklı malzemede güneş ışığı fpShade dokusuyla kısılır (kuşbakışındaki gölgeyle aynı yer).
//  * Gece değeri kuşbakışıyla aynıdır (scene.dayNight.night, yoksa nightFromSeason).
//  * Ortam yansıması (scene.environment) yalnız ışık gözle görülür değişince, 7 kareye bölünerek yenilenir.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { clamp01, lerp, damp, smoothstep, noise1, fbm2 } from './mathpool.js';
import { nightFromSeason } from '../daynight.js';
import { WIND_X, WIND_Z, SHADE_N, SHADE_M, cloudField, cloudOffset, seasonMix, rainAt, stormAt, overcastAt, duskAt, flashAt } from '../weather.js';
import { store } from '../store.js';
import { loadPack } from './pack.js';
import { turn, nextFrame } from './jobs.js';
import { sis as fogData } from './son.js';

// ---------------------------------------------------------------- ortak sis (malzemeler derlenmeden önce)

// [0] ışık yönü, w: ışığa doğru parlama · [1] parlama rengi, w: yükseklik sönümü · [2] x: zemin sisi yoğunluğu, y: taban yüksekliği
// z: uzak gölgenin gücü (son.js yazar) · [3] bulut gölgesi: kayma x, z (m), eşik, koyuluk
const HAZE = /* glsl */`
uniform vec3 fogColor; uniform float fogDensity;
uniform vec4 fpFog[4];
vec3 fpHaze(vec3 d) {
  float m = max(dot(d, fpFog[0].xyz), 0.0);
  return mix(fogColor, fpFog[1].rgb, clamp(fpFog[0].w * (m * m * 0.45 + pow(m, 10.0) * 0.55), 0.0, 1.0));
}
// ray: kameradan noktaya. Uzaklık sisi + yere yakın yoğunlaşan alçak sis (üstel yoğunluğun kapalı çözümü)
float fpFogAmount(vec3 ray) {
  float l2 = dot(ray, ray), k = fpFog[1].w * ray.y;
  float low = fpFog[2].x * exp(-fpFog[1].w * (cameraPosition.y - fpFog[2].y)) * sqrt(l2) * (abs(k) > 0.001 ? (1.0 - exp(-k)) / k : 1.0);
  return 1.0 - exp(-fogDensity * fogDensity * l2 - low);
}`;
// Bulut gölgesi: 1 = açık güneş. w: dünya konumu
const SHADE = /* glsl */`
uniform sampler2D fpShade;
float fpSun(vec2 w) { return 1.0 - fpFog[3].w * smoothstep(fpFog[3].z - 0.13, fpFog[3].z + 0.13, texture2D(fpShade, (w - fpFog[3].xy) / ${SHADE_M.toFixed(1)}).r); }`;
const C = THREE.ShaderChunk;
C.lights_pars_begin = `#ifdef USE_FOG\n${SHADE}\n#endif\n${C.lights_pars_begin}`;
C.lights_fragment_begin = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
  '$&\n\t\t#ifdef USE_FOG\n\t\tdirectLight.color *= fpSun( vFogRay.xz + cameraPosition.xz );\n\t\t#endif');
C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying vec3 vFogRay;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\n\tvFogRay = mvPosition.xyz * mat3(viewMatrix);\n#endif';   // kameradan noktaya, dünya ekseninde
C.fog_pars_fragment = `#ifdef USE_FOG\n${HAZE}\nvarying vec3 vFogRay;\n#endif`;
C.fog_fragment = '#ifdef USE_FOG\n\tfloat fogFactor = fpFogAmount(vFogRay);\n\tgl_FragColor.rgb = mix(gl_FragColor.rgb, fpHaze(normalize(vFogRay)), fogFactor);\n#endif';
const fogUniform = { value: fogData };  // tiplenmiş dizi: three'nin uniform kopyaları aynı diziyi gösterir
const shadeTex = new THREE.DataTexture(cloudField(), SHADE_N, SHADE_N, THREE.RedFormat);
shadeTex.wrapS = shadeTex.wrapT = THREE.RepeatWrapping;
shadeTex.minFilter = shadeTex.magFilter = THREE.LinearFilter;
shadeTex.needsUpdate = true;
shadeTex.clone = function () { return this; };   // three malzeme başına uniform kopyalar: hepsi tek dokuyu göstersin
const shadeUniform = { value: shadeTex };
THREE.UniformsLib.fog.fpFog = fogUniform; THREE.UniformsLib.fog.fpShade = shadeUniform;
for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u.fogColor) { u.fpFog = fogUniform; u.fpShade = shadeUniform; } }

// ---------------------------------------------------------------- paylaşılan uniform'lar

fp.env.storm = fp.env.cover = 0;        // tipi ve biriken kar; ötekiler gibi yalnız burada yazılır
fp.env.wet = fp.env.over = fp.env.flash = fp.env.bolt = 0;      // ıslaklık (yağmurdan sonra ağır ağır kurur), kapalı gök, şimşek ışığı ve çakma sayısı
const fog = new THREE.FogExp2(0xffffff, 0.01);
const v3 = () => ({ value: new THREE.Vector3() }), col = () => ({ value: new THREE.Color() }), num = (v = 0) => ({ value: v });
export const atmo = {
  fogColor: { value: fog.color }, fogDensity: num(fog.density), fpFog: fogUniform, fpShade: shadeUniform,
  uZenith: col(), uLow: col(), uGlow: col(),       // gök tepesi, ufuk üstü, güneş çevresi parlaması
  uSunDir: v3(), uMoonDir: v3(),                   // gökteki daireler
  uLightDir: v3(), uLight: col(), uAmbient: col(), // yüzeye düşen ışık (renk × şiddet)
  uCloudLit: col(), uCloudDark: col(),
  uFlash: { value: new THREE.Vector4(1, 0, 0, 0) },  // şimşek: yönü, w: ışığı
  uYagis: num(),                                   // yağmur (0..1): gökteki yağmur perdesi
  uCover: num(), uNight: num(), uSnow: num(), uTime: num(), uWind: { value: new THREE.Vector2() },
  uNoise: { value: null },                         // döşenebilir gürültü: r iri küme, g ince ayrıntı, b tel bulut, a dalga yüksekliği
};
export const ATMO = /* glsl */`
${HAZE}
${SHADE}
uniform vec3 uZenith, uLow, uGlow, uSunDir, uMoonDir, uLightDir, uLight, uAmbient, uCloudLit, uCloudDark;
uniform float uCover, uNight, uSnow, uTime; uniform vec2 uWind; uniform sampler2D uNoise;
vec3 fpSky(vec3 d) {
  float y = max(d.y, 0.0), m = max(dot(d, uSunDir), 0.0);
  vec3 c = mix(uLow, uZenith, 1.0 - exp(-y * 2.7));
  c += uGlow * (0.16 * pow(m, 5.0) + 0.5 * pow(m, 60.0));
  return mix(c, fpHaze(d), exp(-y * 12.0));
}`;

/** Yağmur halkası (deniz, göl, birikinti): her hücrede ömrü boyunca genişleyen bir çember. Dönen: yüzeyin eğimi. guc: yağmur (0..1) */
export const DAMLA = /* glsl */`
vec2 damla(vec2 p, float t, float guc) {
  vec2 i = floor(p), f = p - i, h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5453);
  float q = t * (0.9 + 0.5 * h.x) + h.y * 7.0, y = fract(q); vec2 o = 0.3 + 0.4 * fract(h * 17.0 + floor(q) * 0.618), d = f - o; float r = length(d), w = r - y * 0.30;
  return d / max(r, 0.02) * sin(w * 60.0) * exp(-w * w * 700.0) * (1.0 - y) * step(h.x * 0.6, guc);
}`;

// ---------------------------------------------------------------- gürültü dokusu (ekran kartında bir kez pişer)

const FULL = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const NOISE = /* glsl */`
varying vec2 vUv;
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float vn(vec2 p, vec2 n) {                        // n hücrede bir döşenen değer gürültüsü
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define H(a, b) h2(mod(i + vec2(a, b), n)).x
  return mix(mix(H(0., 0.), H(1., 0.), f.x), mix(H(0., 1.), H(1., 1.), f.x), f.y);
}
float wo(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); float d = 1.0;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), r = g + h2(mod(i + g, n)) - f; d = min(d, dot(r, r)); }
  return 1.0 - sqrt(d);
}
void main() {
  float f = 0.0, a = 0.5, n = 5.0;
  for (int o = 0; o < 6; o++) { f += a * vn(vUv * n + float(o) * 7.0, vec2(n)); a *= 0.5; n *= 2.0; }
  float w = wo(vUv * 7.0, 7.0) * 0.6 + wo(vUv * 14.0, 14.0) * 0.28 + wo(vUv * 28.0, 28.0) * 0.12;
  float e = wo(vUv * 12.0, 12.0) * 0.5 + wo(vUv * 26.0, 26.0) * 0.3 + wo(vUv * 52.0, 52.0) * 0.2;
  float c = 0.0; a = 0.5; n = 4.0;
  for (int o = 0; o < 5; o++) { c += a * vn(vUv * vec2(n, n * 4.0) + float(o) * 3.0, vec2(n, n * 4.0)); a *= 0.55; n *= 2.0; }
  float s = 0.0; a = 0.5; n = 6.0;
  // Sırt yumuşatılır: keskin tepe suyun yüzünde koyu kontur çizerdi. Hedef yarım duyarlıklıdır: 8 bitte eğim basamak basamak olur
  for (int o = 0; o < 5; o++) { float q = vn(vUv * n + 11.0 * float(o), vec2(n)) * 2.0 - 1.0; s += a * (1.0 - sqrt(q * q + 0.03)); a *= 0.5; n *= 2.0; }
  gl_FragColor = vec4(clamp(f * 0.62 + w * 0.5 - 0.12, 0.0, 1.0), e, c, s);
}`;

const noiseTarget = () => new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
function noisePass() {
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: NOISE, depthTest: false, depthWrite: false }));
  m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- kubbe

const DOME_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w;                 // en uzak derinlik: önünde bir şey olan piksel hiç hesaplanmaz
}`;
const DOME = /* glsl */`
${ATMO}
varying vec3 vDir;
#ifndef ENV
uniform vec4 uFlash; uniform float uYagis;
float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 stars(vec3 d) {
  vec3 p = d * 95.0, i = floor(p), f = fract(p) - 0.5;
  float h = h3(i);
  if (h < 0.94) return vec3(0.0);
  float s = h3(i + 7.0), r = length(f - (vec3(h3(i + 1.0), h3(i + 2.0), h3(i + 3.0)) - 0.5) * 0.5);
  float tw = 0.72 + 0.28 * sin(uTime * (1.5 + s * 3.0) + h * 900.0);
  return mix(vec3(0.62, 0.75, 1.0), vec3(1.0, 0.86, 0.7), s * s) * smoothstep(0.24, 0.02, r) * (0.35 + 2.6 * pow(s, 5.0)) * tw;
}
// Yumuşak hacimli bulut: kalınlığı değişen bir katmanın içinde kısa yürüyüş. İri küme (bulanık mip) nerede bulut olduğunu,
// ince gürültü yalnız kenarın kıvrımını belirler; ışığa doğru bir örnek kendi gölgesini verir.
// Dönen: rgb = ışık (geçirgenlikle çarpılmış), a = geçirgenlik
vec4 clouds(vec3 d) {
  vec2 dir = d.xz / (max(d.y, 0.0) + 0.13), sun = uLightDir.xz * 0.03;
  float lod = clamp(log2(length(fwidth(dir)) * 52.0), 0.0, 6.0);          // döngüde türev alınmaz
  if (d.y < 0.015) return vec4(0.0, 0.0, 0.0, 1.0);
  float thr = mix(0.62, 0.36, uCover) - 0.14 * smoothstep(0.7, 1.0, uCover) - 0.10 * smoothstep(0.90, 1.0, uCover), T = 1.0, lit = 0.0, sum = 0.0;
  float jit = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
  for (int s = 0; s < CLOUD_STEPS; s++) {
    float h = (float(s) + jit) / float(CLOUD_STEPS);
    vec2 p = dir * (1.0 + h * 0.05) * 0.10 + uWind;
    float n = textureLod(uNoise, p, max(lod, 3.5)).r + (textureLod(uNoise, p * 2.6 + 0.37, lod + 1.4).r - 0.46) * 0.42
            + (textureLod(uNoise, p * 4.3 + uWind * 1.5 + h * 0.03, lod + 2.1).g - 0.5) * 0.17;
    float edge = thr + h * h * 0.16 + (1.0 - h) * (1.0 - h) * (1.0 - h) * 0.05;       // düz taban, kubbeli tepe
    float den = smoothstep(0.0, 0.16, n - edge);
    if (den > 0.0) {
      float sh = max(textureLod(uNoise, p + sun, max(lod, 3.0)).r - edge + 0.04, 0.0);
      float a = 1.0 - exp(-den * 9.0 / float(CLOUD_STEPS));
      lit += T * a * exp(-sh * 9.0) * (0.45 + 0.65 * h);
      sum += T * a;
      T *= 1.0 - a;
      if (T < 0.03) break;
    }
  }
  vec2 cp = d.xz / (d.y + 0.35) * 0.26 + uWind * 0.4;                       // yüksek tel bulut: yalnız kimi bölgede
  float ci = smoothstep(0.42, 0.80, texture2D(uNoise, cp).b) * smoothstep(0.42, 0.60, texture2D(uNoise, cp.yx * 0.45 + 0.6).r) * 0.13 * T;
  float m = max(dot(d, uLightDir), 0.0);
  vec3 c = uCloudDark * sum + uCloudLit * (lit + ci) * (1.0 + 1.6 * pow(m, 9.0) * T);
  float agir = smoothstep(0.74, 1.0, uCover) * (1.0 - 0.6 * uSnow);
  if (agir > 0.01) {                              // kapalı göğün karnı düz gri değildir: kabarık kümeler, altında hızlı giden yırtık alçak bulut
    float kab = textureLod(uNoise, dir * 0.085 + uWind * 1.2 + 0.2, max(lod, 2.6)).r * 0.68 + textureLod(uNoise, dir * 0.21 + uWind * 1.5, lod + 1.6).g * 0.32;
    c *= mix(1.0, mix(1.50, 0.56, smoothstep(0.36, 0.66, kab)), agir);
    float yirtik = smoothstep(0.50, 0.70, textureLod(uNoise, dir * 0.115 + uWind * 3.2 + 0.63, max(lod, 1.0) + 1.6).r + (textureLod(uNoise, dir * 0.42 + uWind * 3.6, lod + 2.4).g - 0.5) * 0.16);
    c = mix(c, uCloudDark * 0.52 * sum, yirtik * 0.46 * agir);
  }
  float a = sum + ci, fade = smoothstep(0.015, 0.20, d.y), low = smoothstep(0.0, 0.07, d.y);
  return vec4(mix(fpHaze(d) * a, c, fade) * low, 1.0 - a * low);
}
#endif
void main() {
  vec3 d = normalize(vDir), c = fpSky(d);
  #ifdef ENV                                      // yansıma haritası: bulut ortalaması + aşağıda yerden seken ışık
    c = mix(c, uCloudDark + uCloudLit * 0.35, uCover * 0.55 * smoothstep(0.05, 0.4, d.y));
    c = mix(c, uAmbient * uGround + uLight * uGround * max(uLightDir.y, 0.0) * 0.32, smoothstep(0.03, -0.12, d.y));
  #else
    vec4 cl = clouds(d);
    if (uNight > 0.01 && cl.a > 0.02) {             // kapalı bulutun arkasındaki yıldız ve ay hesaplanmaz
      float up = smoothstep(0.02, 0.35, d.y) * uNight;
      vec3 s = stars(d);
      float off = dot(d, vec3(0.6222, 0.3011, -0.7226));                // samanyolu: ince yapılı, ortası tozlu kuşak
      vec2 ku = vec2(dot(d, vec3(0.758, 0.0, 0.6525)), dot(d, vec3(0.1958, -0.9503, -0.2274))) * (1.0 + 1.5 * off);   // kuşağın kendi ekseninde: desen uzayıp akmaz
      float dust = textureLod(uNoise, ku * 0.55 + 0.2, 2.0).r * 0.66 + textureLod(uNoise, ku * 2.3 + 0.7, 0.6).r * 0.34;
      float band = exp(-off * off * 26.0) * smoothstep(0.36, 0.72, dust) * (1.0 - 0.55 * exp(-off * off * 260.0));
      c += (s * (1.0 + 1.5 * band) + vec3(0.060, 0.076, 0.120) * band) * up;
      float a = acos(clamp(dot(d, uMoonDir), -1.0, 1.0)), R = 0.040;
      vec3 e = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
      vec2 q = vec2(dot(d, e), dot(d, cross(e, uMoonDir))) / R;
      float disc = smoothstep(R, R * 0.95, a);
      float sea = textureLod(uNoise, q * 0.13 + 0.31, 0.0).r;
      vec3 moon = vec3(1.0, 0.96, 0.86) * mix(0.42, 1.15, smoothstep(0.36, 0.66, sea)) * (1.0 - 0.35 * dot(q, q)) * smoothstep(-1.15, 0.2, q.x * 0.8 + q.y * 0.4 + 0.25);
      c = mix(c, moon * 1.9, disc * uNight);
      c += vec3(0.42, 0.56, 0.95) * uNight * (0.20 * exp(-a * 9.0) + 0.30 * exp(-a * 32.0)) * (1.0 - disc);
    }
    float sa = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
    c += uGlow * 14.0 * smoothstep(0.030, 0.024, sa) * smoothstep(-0.02, 0.01, d.y);
    c = c * cl.a + cl.rgb;
    if (uYagis > 0.02 && d.y < 0.46) {              // uzak yağmur perdesi: bulutun karnından ufka inen, rüzgârla yatan teller
      float az = atan(d.z, d.x) * 0.1591549, y = max(d.y, 0.0);
      float tel = textureLod(uNoise, vec2(az * 6.0 + y * 0.42, y * 0.16 - uTime * 0.006), 2.2).r * 0.62 + textureLod(uNoise, vec2(az * 23.0 + y * 1.6, y * 0.30 - uTime * 0.02), 1.4).r * 0.38;
      c = mix(c, fpHaze(d) * 0.82, smoothstep(0.40, 0.66, tel) * smoothstep(0.46, 0.10, y) * smoothstep(-0.01, 0.05, d.y) * 0.72 * uYagis);
    }
    if (uFlash.w > 0.004) {                         // uzak şimşek: bulutu içinden aydınlatır; ilk anında ufka inen çatal
      float m = max(dot(d, uFlash.xyz), 0.0), n = textureLod(uNoise, d.xz / (max(d.y, 0.0) + 0.3) * 0.22 + uWind, 2.0).r;
      c += vec3(0.50, 0.62, 1.0) * uFlash.w * (0.10 + 0.50 * pow(m, 5.0) + 0.95 * pow(m, 40.0)) * mix(0.35, 1.35, smoothstep(0.35, 0.62, n)) * smoothstep(-0.05, 0.10, d.y);
      if (m > 0.86 && d.y > 0.0 && d.y < 0.46) {
        float az = d.x * uFlash.z - d.z * uFlash.x, y = d.y, s = uFlash.x * 3.7;
        float kok = (textureLod(uNoise, vec2(s, y * 0.9), 1.0).r - 0.5) * 0.16 + (textureLod(uNoise, vec2(s + 0.3, y * 4.0), 0.0).g - 0.5) * 0.030;
        float w = abs(az - kok), dal = abs(az - kok - (0.26 - y) * 0.45 - (textureLod(uNoise, vec2(s + 0.6, y * 3.1), 0.0).g - 0.5) * 0.05) + step(0.26, y) + step(y, 0.09), dal2 = abs(az - kok + (0.19 - y) * 0.62 - (textureLod(uNoise, vec2(s + 0.9, y * 3.7), 0.0).g - 0.5) * 0.05) + step(0.19, y) + step(y, 0.10);
        c += vec3(0.78, 0.86, 1.0) * smoothstep(0.35, 0.8, uFlash.w) * (5.0 * smoothstep(0.0032, 0.0008, w) + 0.0075 / (w + 0.007) + 2.2 * smoothstep(0.0019, 0.0005, dal) + 1.5 * smoothstep(0.0016, 0.0004, dal2)) * smoothstep(0.46, 0.30, y);
      }
    }
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- ufuktaki dağlar (denizin ötesinde, pusun içinden yükselir)

const RANGE_VERT = /* glsl */`
attribute vec3 nrm; varying vec3 vP, vN; varying float vH;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz - cameraPosition; vN = nrm; vH = position.y;
  gl_Position = projectionMatrix * viewMatrix * w;
  gl_Position.z = gl_Position.w * 0.99999;       // görüş uzaklığının ötesinde ama göğün önünde
}`;
const RANGE = /* glsl */`
${ATMO}
varying vec3 vP, vN; varying float vH;
uniform vec3 uForest;
void main() {
  vec3 d = normalize(vP), w = vP + cameraPosition;
  float t = texture2D(uNoise, w.xz * 0.0045 + w.y * 0.003).g, t2 = texture2D(uNoise, vec2(atan(w.z, w.x) * 9.0, w.y * 0.012)).a;
  vec3 n = normalize(vN + vec3(t - 0.5, 0.0, t2 - 0.5) * 1.3);
  float slope = n.y, line = mix(125.0, 8.0, uSnow) + (t - 0.5) * 60.0;
  vec3 c = mix(vec3(0.115, 0.115, 0.13) * (0.6 + t2 * 0.8), uForest * (0.6 + t * 0.7), smoothstep(0.35, 0.62, slope) * smoothstep(95.0, 35.0, vH));
  c = mix(c, vec3(0.78, 0.82, 0.90), smoothstep(line - 10.0, line + 14.0, vH) * smoothstep(0.22, 0.5, slope + 0.12));
  c *= uAmbient * (0.55 + 0.45 * n.y) + uLight * max(dot(n, uLightDir), 0.0);
  float far = smoothstep(700.0, 1500.0, length(w.xz));
  float f = mix(0.46, 0.76, far) + uCover * 0.10;
  f = mix(1.0, f, smoothstep(-6.0, 70.0, vH));   // etekler pusa gömülü
  gl_FragColor = vec4(mix(c, mix(fpHaze(d), fpSky(vec3(d.x, d.y + 0.05, d.z)), 0.35 * smoothstep(0.0, 90.0, vH)), min(f, 1.0)), 1.0);
}`;

function buildRange() {
  const N = 540, M = 26, R0 = 700, R1 = 1600;
  const pos = new Float32Array((N + 1) * M * 3), idx = new Uint32Array(N * (M - 1) * 6);
  for (let j = 0, k = 0; j < M; j++) for (let i = 0; i <= N; i++) {
    const a = ((i % N) / N) * Math.PI * 2, f = j / (M - 1), r = lerp(R0, R1, f);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, n = fbm2(x * 0.0034 + 40, z * 0.0034 + 40, 6);
    const ridge = 1 - Math.abs(n * 2 - 1);                               // sivri sırtlar
    const mass = smoothstep(0.36, 0.62, fbm2(Math.cos(a) * 1.9 + 9, Math.sin(a) * 1.9 + 9, 2));   // kimi yönde açık deniz
    const env = 0.30 * Math.exp(-(((f - 0.16) / 0.12) ** 2)) + 0.72 * Math.exp(-(((f - 0.5) / 0.15) ** 2)) + Math.exp(-(((f - 0.86) / 0.13) ** 2));
    pos[k++] = x; pos[k++] = -26 + env * (26 + (45 + 190 * ridge ** 2.4) * mass); pos[k++] = z;
  }
  for (let j = 0, k = 0; j < M - 1; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + N + 1;
    idx[k++] = a; idx[k++] = a + 1; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b + 1; idx[k++] = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.setAttribute('nrm', g.getAttribute('normal'));
  g.deleteAttribute('normal');
  return g;
}

// ---------------------------------------------------------------- renk düzeni

const c3 = (h) => new THREE.Color(h);
// Gündüz: gök tepesi, ufuk üstü, pus, güneş rengi/şiddeti/yüksekliği (derece), yerden seken renk, bulut örtüsü, sis çarpanı, zemin sisi
const DAY = [
  { zenith: c3('#2c6fcb'), low: c3('#86bfec'), haze: c3('#a3c6e2'), sun: c3('#fff0d4'), I: 3.5, el: 43, ground: c3('#5d7038'), cover: 0.46, fog: 0.95, mist: 0.0016, forest: c3('#3d5c33') },
  { zenith: c3('#1f62c4'), low: c3('#7db9ea'), haze: c3('#b0cce0'), sun: c3('#ffe8bd'), I: 3.9, el: 50, ground: c3('#6d7436'), cover: 0.34, fog: 0.85, mist: 0.0010, forest: c3('#465e30') },
  { zenith: c3('#3f74b4'), low: c3('#a5c3d4'), haze: c3('#d3bd9b'), sun: c3('#ffd193'), I: 3.6, el: 27, ground: c3('#7d6232'), cover: 0.50, fog: 1.05, mist: 0.0030, forest: c3('#76542a') },
  { zenith: c3('#4f739f'), low: c3('#8fabc4'), haze: c3('#a9b9c6'), sun: c3('#ffe2c0'), I: 2.9, el: 26, ground: c3('#6b6f62'), cover: 0.62, fog: 1.15, mist: 0.0040, forest: c3('#5a6152') },
  { zenith: c3('#5585bf'), low: c3('#93b8da'), haze: c3('#b2c8dc'), sun: c3('#fff0dc'), I: 2.9, el: 29, ground: c3('#aab8c8'), cover: 0.54, fog: 1.15, mist: 0.0030, forest: c3('#6d7f86') },
];
const DUSK = { zenith: c3('#284a78'), low: c3('#9f8c8e'), haze: c3('#9a8786'), sun: c3('#ff9a50'), glow: c3('#ff9648') };   // güneşin yanı turuncu, karşısı soğuk
// Gece karanlık değil mavidir: gök yerden hep açık kalır ki silüet okunsun
const NIGHT = { zenith: c3('#15284c'), low: c3('#2d4c78'), haze: c3('#3e608b'), moon: c3('#bccff5') };
const GRAY = c3('#8797a6'), DUSK_GRAY = c3('#647f95'), NIGHT_GRAY = c3('#3b4e67');          // kapalı göğün gündüzü, yağmurlu akşamı, gecesi

const w5 = new Float32Array(5), target5 = new Float32Array(5);
const day = { zenith: c3(0), low: c3(0), haze: c3(0), sun: c3(0), ground: c3(0), forest: c3(0) }, dayN = { I: 0, el: 0, cover: 0, fog: 0, mist: 0 };
const DAY_KEYS = Object.keys(day);
const tmp = c3(0);
const AZ_SUN = Math.atan2(0.52, -0.45), AZ_MOON = Math.atan2(-0.80, 0.50);

/** Yerdeki kar: kırağıda ince, kış boyunca kalınlaşır */
const coverTarget = () => clamp01(w5[4] + w5[3] * 0.22);
function nightTarget() {
  const s = store.scene, f = s?._forceNight, n = s?.dayNight?.night, p = clamp01(Number(store.seasonProgress) || 0);
  if (Number.isFinite(f)) return f;
  // Yağmur bulutunun loşluğu alacakaranlık ışığıdır (kuşbakışında ışık haritası karartır: daynight.js)
  return Math.max(Number.isFinite(n) ? n : nightFromSeason(store.season || 'spring', p), 0.31 * duskAt(store.season, p));
}

/** out = a·x + b·y + c·z */
function mix3(out, a, x, b, y, c, z) {
  return out.setRGB(a.r * x + b.r * y + c.r * z, a.g * x + b.g * y + c.g * z, a.b * x + b.b * y + c.b * z);
}
function dirTo(out, az, el) {
  const e = el * Math.PI / 180, c = Math.cos(e);
  return out.set(Math.cos(az) * c, Math.sin(e), Math.sin(az) * c);
}

let dome, range, hemi, noiseRt, cubeRt, cubeCam, envScene, pmrem, envRt = null, envMat, lite;
const FULL_FOG = 1.75 / 170;          // en yüksek kademenin mesafe sisi
let envStep = -1, qualityVersion = -1, tierFog = FULL_FOG;
let night = 0, rain = 0, storm = 0, cover = 0, overcast = 0;
const envKey = new Float32Array(8), envNow = new Float32Array(8);

/** Ateş ışığının gücü (0..1): gece tam, kapalı ve fırtınalı günde yarıya yakın */
export const fpKaranlik = () => Math.max(smoothstep(0.30, 0.85, night), 0.5 * clamp01(overcast * 0.6 + rain * 0.6));
const tmpV = new THREE.Vector3();

/** Bütün ışık ve gök renklerini anlık duruma göre yazar. Bellek ayırmaz. */
function paint(ctx) {
  const env = fp.env, U = atmo;
  for (let j = 0; j < DAY_KEYS.length; j++) {
    const k = DAY_KEYS[j], o = day[k];
    o.r = o.g = o.b = 0;                                    // çalışma uzayında toplanır; setRGB'nin dönüşümüne gerek yok
    for (let i = 0; i < 5; i++) { const c = DAY[i][k], w = w5[i]; o.r += c.r * w; o.g += c.g * w; o.b += c.b * w; }
  }
  for (const k in dayN) { let v = 0; for (let i = 0; i < 5; i++) v += DAY[i][k] * w5[i]; dayN[k] = v; }

  const n = night, wNight = smoothstep(0.45, 1, n), wDay = 1 - smoothstep(0, 0.42, n), wDusk = Math.max(0, 1 - wDay - wNight);
  const over = clamp01(Math.max(overcast * 0.80, rain * 0.95) + env.snow * 0.45 + storm * 0.30);          // kapalı hava
  const clear = 1 - over;

  mix3(U.uZenith.value, day.zenith, wDay, DUSK.zenith, wDusk, NIGHT.zenith, wNight);
  mix3(U.uLow.value, day.low, wDay, DUSK.low, wDusk, NIGHT.low, wNight);
  mix3(fog.color, day.haze, wDay, DUSK.haze, wDusk, NIGHT.haze, wNight);
  // Kapalı havada gök griye döner ve kararır
  mix3(tmp, GRAY, wDay, DUSK_GRAY, wDusk, NIGHT_GRAY, wNight);
  const gri = Math.min(1, over * 0.72 + rain * 0.26);
  U.uZenith.value.lerp(tmp, gri).multiplyScalar(1 - over * 0.12);
  U.uLow.value.lerp(tmp, Math.min(1, gri * 1.08));
  fog.color.lerp(tmp, gri);

  // Gökteki güneş alacakaranlıkta ufka iner, ay karşı yönden yükselir
  dirTo(U.uSunDir.value, AZ_SUN, lerp(dayN.el, -7, smoothstep(0, 0.55, n)));
  dirTo(U.uMoonDir.value, AZ_MOON, lerp(4, 25, smoothstep(0.45, 1, n)));
  const sunI = dayN.I * (1 - smoothstep(0.26, 0.5, n)) * (1 - over * 0.86), moonI = 1.65 * smoothstep(0.5, 0.85, n) * (1 - over * 0.5);
  const moon = n > 0.5;
  // Işık en çok 11° alçalır; altında gölgeler sonsuza uzar
  if (moon) dirTo(ctx.sunDir, AZ_MOON, 44); else dirTo(ctx.sunDir, AZ_SUN, Math.max(11, lerp(dayN.el, 6, smoothstep(0, 0.5, n))));
  ctx.sun.intensity = moon ? moonI : sunI;
  if (moon) ctx.sun.color.copy(NIGHT.moon); else ctx.sun.color.copy(day.sun).lerp(DUSK.sun, smoothstep(0.02, 0.34, n)).lerp(GRAY, Math.min(1, over * 0.62 + rain * 0.40));
  U.uLightDir.value.copy(ctx.sunDir);
  U.uLight.value.copy(ctx.sun.color).multiplyScalar(ctx.sun.intensity / Math.PI);

  // Güneş çevresi ve ufuk parlaması
  U.uGlow.value.copy(day.sun).lerp(DUSK.glow, smoothstep(0, 0.3, n)).multiplyScalar((1 - smoothstep(0.4, 0.62, n)) * clear * clear);
  const L = moon ? U.uMoonDir.value : U.uSunDir.value;
  fogData[0] = L.x; fogData[1] = L.y; fogData[2] = L.z;
  fogData[3] = (moon ? 0.35 * wNight : lerp(0.5, 0.95, smoothstep(0.05, 0.35, n)) * (1 - smoothstep(0.42, 0.5, n))) * clear * (1 - rain * 0.7);
  if (moon) tmp.copy(NIGHT.haze).multiplyScalar(2.1); else tmp.copy(day.haze).lerp(day.sun, 0.55).multiplyScalar(1.12).lerp(DUSK.glow, smoothstep(0, 0.3, n));
  fogData[4] = tmp.r; fogData[5] = tmp.g; fogData[6] = tmp.b;

  // Sis: yüksekten bakarken (dalış) incelir ki 2B haritadan geçiş kesintisiz olsun
  const cy = ctx.camera.position.y, high = 1 / (1 + Math.max(0, cy - 5) * 0.09);
  // Yağış görüşü her kademede aynıdır: düşük kademenin mesafe sisi zaten yakındır, tipi onu bir de çarpıp savaşı gizlemez
  fog.density = Math.max(tierFog, FULL_FOG * (1 + rain * 0.80 + env.snow * 0.45 + storm * 1.5)) * lerp(dayN.fog, 1.12, n) * high;
  U.fogDensity.value = fog.density;
  fogData[7] = 0.42;
  fogData[8] = (dayN.mist + 0.0045 * wDusk + 0.0040 * wNight + 0.004 * rain) * (1 + env.snow * 0.5) * high;
  fogData[9] = 0;
  // Bulut gölgesi yalnız ışığın yolu açıkken: kapalı havada ve gece söner
  fogData[12] = cloudOffset(0); fogData[13] = cloudOffset(1);
  fogData[14] = 1 - (0.10 + 0.52 * U.uCover.value); fogData[15] = lerp(0.62, 0.22, wNight) * (1 - over * 0.85);

  // Ortam ışığı: gökten gelen + yerden seken. Yansıma haritası (scene.environment) bunun üstüne biner.
  const amb = 0.80 * (1 + 0.55 * wDusk) * (1 + over * 0.35 + rain * 0.80) * (1 - w5[4] * 0.30);   // kar kendi zemininden zaten çok ışık alır
  hemi.color.copy(U.uLow.value).lerp(U.uZenith.value, 0.35);
  hemi.color.lerp(tmp.setScalar(hemi.color.g), 0.35);              // gölgeler lacivert değil, serin gri
  if (n > 0) hemi.color.lerp(tmp.setRGB(0.29, 0.37, 0.53), wNight * 0.8);
  hemi.groundColor.copy(day.ground).multiplyScalar(lerp(0.75, 0.22, n));
  hemi.intensity = amb;
  U.uAmbient.value.copy(hemi.color).multiplyScalar(amb * 0.75);
  ctx.scene.environmentIntensity = lerp(0.60, 1.2, wNight);
  // Son görüntünün renk eğrisi: açık gün, akşam, ay ve yağmur ayrı ayarlanır
  const P = ctx.post, yag = Math.max(rain, storm * 0.6);
  P.saturation = lerp(lerp(1.02, 0.98, wDusk), 0.72, wNight) - (0.16 * wDusk + 0.10 * wDay) * yag;      // göz ay ışığında rengi az seçer
  P.golge.set(0.95 - 0.02 * wDusk - 0.05 * wNight, 0.985 - 0.01 * wDusk, 1.05 + 0.04 * wDusk + 0.06 * wNight).lerp(tmpV.set(0.94, 1.0, 1.05), yag * 0.7);
  P.isik.set(1.03 + 0.03 * wDusk, 1.0, 0.955 - 0.04 * wDusk + 0.01 * wNight).lerp(tmpV.set(0.995, 1.0, 0.995), yag * 0.7);
  P.kont = 0.16 * wDay + 0.12 * wDusk + 0.04 * wNight + 0.06 * yag * (1 - wNight);
  P.siyah = 0.004 + 0.007 * wNight + 0.004 * yag;
  // Hava ışığı: güneşin yolu açıkken huzme; ateşin pusu karanlıkta ve yağmurda belirir
  P.huzme = (moon ? 0.0008 * wNight : lerp(0.0010, 0.0022, wDusk)) * clear * clear * high;
  P.alev = fpKaranlik() * (0.0120 + 0.0030 * rain) * high;

  U.uCloudLit.value.copy(ctx.sun.color).multiplyScalar(moon ? 0.16 * wNight : lerp(1.05, 1.15, wDusk) * (1 - smoothstep(0.34, 0.5, n)) * (1 - over * 0.74));
  // Yağmur bulutu ağır ve koyudur; karnı ufkun ışığını alır
  U.uCloudDark.value.copy(U.uLow.value).lerp(U.uZenith.value, 0.45).multiplyScalar(lerp(0.78, 0.6, n) * (1 - rain * 0.42 - overcast * 0.10)).lerp(fog.color, 0.25);
  U.uCover.value = clamp01(lerp(dayN.cover, dayN.cover * 0.75, wNight) + over * 0.66);
  U.uYagis.value = rain;
  U.uNight.value = wNight * (1 - over * 0.75);
  U.uSnow.value = w5[4] + w5[3] * 0.55 + w5[2] * 0.12;
  range.material.uniforms.uForest.value.copy(day.forest);

  // Şimşek: yer ve pus bir an soğuk ışıkla açılır
  const f = env.flash;
  if (f > 0.002) {
    hemi.intensity += 1.5 * f; hemi.color.lerp(tmp.setRGB(0.55, 0.68, 1.0), 0.6 * f);
    U.uAmbient.value.r += 0.24 * f; U.uAmbient.value.g += 0.30 * f; U.uAmbient.value.b += 0.42 * f;
    fog.color.r += 0.045 * f; fog.color.g += 0.060 * f; fog.color.b += 0.095 * f;
  }
  envMat.uniforms.uGround.value.copy(day.ground);
}

const GGX = 256, GGX_LITE = 32;       // three'nin süzmedeki örnek sayısı ve zayıf kademedeki karşılığı
/**
 * Süzmenin k. parçası. three bütün seviyeleri tek karede süzüyor, çok zayıf kart saniyede bir ~300 ms donuyordu: burada kareye
 * ağır seviyelerde (0-2) bir yüz, küçüklerde bir seviye düşer. Harita yerinde yenilenir; fark %5'i geçmediği için görünmez.
 * Zayıf kademe daha az örnek alır: örnek azaldıkça kaynağın daha küçük seviyesi okunur (lodBias), gürültü çıkmaz.
 * @returns {boolean} bitti mi
 */
function filterStep(ctx, k) {
  const size = pmrem._cubeSize, top = Math.log2(size) - 3, big = k < 18, lod = big ? (k / 6) | 0 : k - 15;
  const few = ctx.quality.tier === 'eco', wide = lod > top - 3, m = wide ? pmrem._integrationMaterial : few ? lite : pmrem._ggxMaterial;
  const rough = 1 - Math.sqrt(1 - lod / top), U = m.uniforms, cube = pmrem._cubeMapGenerator, R = ctx.renderer;
  U.envMap.value = pmrem._sourceTarget.texture;
  U.roughness.value = rough;
  if (!wide) U.lodBias.value = lod ? Math.log2(size) + 0.5 * Math.log2(6 / ((few ? GGX_LITE : GGX) * rough ** 4)) + 0.5 : 0;
  cube._boxMesh.material = m;
  envRt.viewport.set(0, 0, size >> lod, size >> lod);
  for (let f = big ? k % 6 : 0, end = big ? f + 1 : 6; f < end; f++) {
    R.setRenderTarget(envRt, f, lod);
    R.render(cube._boxMesh, cube._cubeCamera.children[f]);
  }
  R.setRenderTarget(null);
  envRt.viewport.set(0, 0, size, size);
  return lod >= top;
}

/** Yansıma haritası: 6 yüz + kaynak + süzme parçaları, kareye bir adım; step < 0 iken boşta */
function envTick(ctx) {
  envNow[0] = night; envNow[1] = rain; envNow[2] = fp.env.snow;
  for (let i = 0; i < 5; i++) envNow[3 + i] = w5[i];
  if (envStep < 0) {
    let d = 0;
    for (let i = 0; i < 8; i++) d = Math.max(d, Math.abs(envNow[i] - envKey[i]));
    if (d < 0.05) return;
    envKey.set(envNow);
    envStep = 0;
  }
  if (envStep < 6) {
    ctx.renderer.setRenderTarget(cubeRt, envStep);
    ctx.renderer.render(envScene, cubeCam.children[envStep]);
    ctx.renderer.setRenderTarget(null);
    envStep++;
  } else if (envStep === 6) {
    pmrem._cubeMapGenerator.fromTexture(cubeRt.texture, pmrem._sourceTarget);
    envStep++;
  } else envStep = filterStep(ctx, envStep - 7) ? -1 : envStep + 1;
}

const cloudSteps = (tier) => ({ CLOUD_STEPS: tier === 'high' ? 10 : tier === 'balanced' ? 7 : 4 });
function applyQuality(ctx) {
  qualityVersion = ctx.quality.version;
  // Görüş uzaklığının sonunda nesne bütünüyle pusta: sınırda "belirme" görünmez
  tierFog = 1.75 / ctx.quality.drawDist;
  const steps = cloudSteps(ctx.quality.tier).CLOUD_STEPS;
  if (dome.material.defines.CLOUD_STEPS !== steps) { dome.material.defines.CLOUD_STEPS = steps; dome.material.needsUpdate = true; }
}

/** Hedef değerlere yaklaş; dt = sonsuz ise hemen otur */
function settle(dt) {
  const prog = Number(store.seasonProgress) || 0;
  seasonMix(store.season || 'spring', prog, target5);
  for (let i = 0; i < 5; i++) w5[i] = damp(w5[i], target5[i], 0.8, dt);
  night = damp(night, nightTarget(), 1.2, dt);
  rain = damp(rain, rainAt(store.season, prog), 0.35, dt);
  storm = damp(storm, stormAt(store.season, prog), 0.35, dt);
  overcast = damp(overcast, overcastAt(store.season, prog), 0.35, dt);
  const env = fp.env, t = (store.elapsed || 0);
  env.over = overcast;
  env.wet = dt > 1e3 ? rain : env.wet < rain ? damp(env.wet, rain, 0.25, dt) : Math.max(rain, env.wet - dt / 60);
  const c = flashAt(store.season, prog, t), fl = atmo.uFlash.value;
  if (c.age >= 0 && env.bolt !== c.no) {            // yönü çakmanın sayısından: bütün oyuncularda aynı yerde
    env.bolt = c.no;
    const a = (c.no * 2.39996) % (Math.PI * 2);
    fl.set(Math.cos(a) * 0.994, 0.11, Math.sin(a) * 0.994, 0);
  }
  env.flash = fl.w = c.k;
  env.night = night;
  env.rain = rain;
  env.storm = storm;                    // tipi (0..1): rüzgâr yönlü yoğun kar, kısa görüş
  env.snow = damp(env.snow, clamp01((w5[4] * 0.95 + w5[3] * 0.30) * (0.72 + 0.28 * noise1(t / 23, 5)) + storm * 0.4), 0.5, dt);
  cover = damp(cover, coverTarget(), 0.25, dt);
  env.cover = cover;                    // yerde ve çatıda biriken kar (0..1)
  env.wind = damp(env.wind, 0.28 + 0.14 * noise1(t / 7, 2) + 0.10 * noise1(t / 2.3, 3) + rain * 0.25 + env.snow * 0.18 + storm * (0.42 + 0.16 * noise1(t / 3.1, 9)), 1.5, dt);
}

export default {
  name: 'sky',

  async init(ctx) {
    ctx.scene.fog = fog;
    noiseRt = noiseTarget();
    atmo.uNoise.value = noiseRt.texture;

    const ball = new THREE.IcosahedronGeometry(1, 3);
    dome = new THREE.Mesh(ball, new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader: DOME, uniforms: { ...atmo }, defines: { CLOUD_STEPS: 10 }, side: THREE.BackSide, depthWrite: false }));
    dome.material.userData.tierDefines = cloudSteps;      // renderer.js öteki kademenin çeşidini önceden derler
    dome.name = 'fpSky';
    dome.frustumCulled = false;
    dome.renderOrder = 1000;            // opakların en sonuncusu: yalnız boş kalan pikseller boyanır
    await turn();
    range = new THREE.Mesh(buildRange(), new THREE.ShaderMaterial({ vertexShader: RANGE_VERT, fragmentShader: RANGE, uniforms: { ...atmo, uForest: col() } }));
    range.name = 'fpRange';
    range.frustumCulled = false;
    range.renderOrder = 999;
    const { meta: M } = await loadPack(`assets/fp/map_${store.mapId}.kfp`);
    range.position.set((M.x0 + M.x1) / 2, M.waterY, (M.z0 + M.z1) / 2);
    hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
    ctx.root.add(range, dome, hemi);

    envScene = new THREE.Scene();
    envMat = new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader: DOME.replace('varying vec3 vDir;', 'varying vec3 vDir; uniform vec3 uGround;'), uniforms: { ...atmo, uGround: col() }, defines: { ENV: 1 }, side: THREE.BackSide, depthWrite: false, depthTest: false });
    const envDome = new THREE.Mesh(ball, envMat);
    envDome.frustumCulled = false;
    envScene.add(envDome);
    cubeRt = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: false });
    cubeCam = new THREE.CubeCamera(0.1, 10, cubeRt);

    applyQuality(ctx);
    settle(1e9);
    paint(ctx);
    await turn();

    // Gürültü ve yansıma pişirmesi iki geçiştir: ilkinde çizim yerine yalnız derleme istenir, gölgelendiriciler
    // hazır olunca gerçekten çizilir. Derlemeyi çizimde beklemek oyunu 150 ms tutuyordu.
    const R = ctx.renderer, draw = R.render, noise = noisePass(), cam = new THREE.Camera();
    pmrem = new THREE.PMREMGenerator(R);
    const bake = () => {
      R.setRenderTarget(noiseRt); R.render(noise, cam); R.setRenderTarget(null);
      cubeCam.update(R, envScene);
      envRt = pmrem.fromCubemap(cubeRt.texture, envRt);
    };
    R.render = R.compile;
    try { bake(); } finally { R.render = draw; }
    pmrem._ggxMaterial.uniforms.envMap.value = null;      // hedef dokusu kopyalanamaz; filterStep her parçada kendisi yazar
    lite = pmrem._ggxMaterial.clone();
    lite.fragmentShader = lite.fragmentShader.replace(`GGX_SAMPLES ${GGX}u`, `GGX_SAMPLES ${GGX_LITE}u`);
    pmrem._cubeMapGenerator._boxMesh.material = lite;
    R.setRenderTarget(envRt); R.compile(pmrem._cubeMapGenerator._boxMesh, cam); R.setRenderTarget(null);
    await ctx.stage.compiled();
    R.setRenderTarget(noiseRt); R.render(noise, cam); R.setRenderTarget(null);
    cubeCam.update(R, envScene);
    pmrem._cubeMapGenerator.fromTexture(cubeRt.texture, pmrem._sourceTarget);
    for (let k = 0, son = false; !son; k++) { await nextFrame(); son = filterStep(ctx, k); }     // zayıf kartta kuşbakışı takılmasın
    noise.geometry.dispose(); noise.material.dispose();
    ctx.scene.environment = envRt.texture;
    envKey[0] = night; envKey[1] = rain; envKey[2] = fp.env.snow; envKey.set(w5, 3);
  },

  enter(ctx) {
    settle(1e9);                        // kuşbakışında geçen süreyi atla
    paint(ctx);
  },

  onSeason(ctx) { fp.env.season = ctx.season; },

  update(ctx) {
    const dt = fp.dt, env = fp.env;
    if (qualityVersion !== ctx.quality.version) applyQuality(ctx);
    env.season = ctx.season;
    settle(dt);
    atmo.uTime.value = (atmo.uTime.value + dt) % 3600;
    const wv = atmo.uWind.value;
    // Desen kaymanın tersine yürür: bulutlar otla, karla, gölgeyle aynı yöne (WIND) gider
    const flow = dt * (0.0013 + env.wind * 0.0026);
    wv.x = (wv.x - flow * WIND_X) % 1000;
    wv.y = (wv.y - flow * WIND_Z) % 1000;
    paint(ctx);
    envTick(ctx);
  },

  dispose(ctx) {
    ctx.scene.fog = ctx.scene.environment = null;
    ctx.root.remove(range, dome, hemi);
    dome.geometry.dispose(); dome.material.dispose(); range.geometry.dispose(); range.material.dispose(); envMat.dispose();
    hemi.dispose(); noiseRt.dispose(); cubeRt.dispose(); envRt.dispose(); lite.dispose(); pmrem.dispose();
    atmo.uNoise.value = envRt = null;
    envStep = -1;
  },
};
