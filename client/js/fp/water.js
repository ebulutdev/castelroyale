// Komutan gözü: deniz, göl, nehir (y = waterY) ve kışın donan iç sular.
//  * Tek disk kamerayla gezer ve ufka uzanır; derinlik haritanın yükseklik ızgarasından okunur (kıyı rengi, köpük, dalga boyu).
//  * Yansıma: gök + bulut + arazinin yükseklik ızgarasında kısa yürüyüş (kıyı ve dağlar suya düşer). Nehir kendi yatağı boyunca akar.
//  * Işık, sis ve yansıyan gök sky.js'ten gelir (atmo). Su kendi sisini hesaplar: fog: false.
//  * Buz ayrı ağdır: iç su hücrelerinin üstünde, gölge alan sıradan malzeme. store.lakesFrozen olunca yükselip suyu örter.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { damp } from './mathpool.js';
import { loadPack, loadTexture } from './pack.js';
import { turn } from './jobs.js';
import { atmo, ATMO } from './sky.js';
import { store } from '../store.js';
import { LX, LY } from './coords.js';

const TOP = -0.2, SPAN = 2.2;          // derinlik dokusu: 1 = TOP metre, 0 = TOP - SPAN
const ICE_Y = 0.006;                   // buz üstü, su düzeyine göre

const VERT = /* glsl */`
uniform sampler2D uDepth; uniform vec4 uMap; uniform float uTime, uWaterY, uWind01;
varying vec3 vW; varying float vSwell;
void main() {
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 g = texture2D(uDepth, (w.xz - uMap.xy) * uMap.zw).rg;
  float deep = clamp((uWaterY - (g.r * ${SPAN.toFixed(2)} + ${(TOP - SPAN).toFixed(2)})) / 1.1, 0.0, 1.0), t = uTime;
  // Açıkta kabaran, kıyıda sakinleşen dalga; iç sularda neredeyse düz
  float s = sin(w.x * 0.55 + w.z * 0.22 + t * 1.15) * 0.45 + sin(w.x * -0.31 + w.z * 0.73 + t * 1.45) * 0.33 + sin(w.x * 1.15 - w.z * 0.9 + t * 2.1) * 0.16;
  float lap = sin(t * 0.75 + w.x * 0.11 + w.z * 0.09) * 0.03;
  vSwell = s * deep * g.g;
  w.y = uWaterY + lap * g.g + vSwell * (0.055 + 0.07 * uWind01) + s * 0.004;
  vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */`
${ATMO}
uniform sampler2D uDepth; uniform vec4 uMap; uniform float uWaterY, uWind01; uniform vec3 uDeep, uShallow;
uniform sampler2D uHeight, uMapColor; uniform float uRainW;
varying vec3 vW; varying float vSwell;
vec2 slope(vec2 p, float e) {                    // dalga yüksekliğinin eğimi (doku tekrar eder, uzakta kendiliğinden düzleşir)
  float h = texture2D(uNoise, p).a;
  return vec2(texture2D(uNoise, p + vec2(e, 0.0)).a - h, texture2D(uNoise, p + vec2(0.0, e)).a - h) / e;
}
// Yağmur halkası: her hücrede ömrü boyunca genişleyen bir çember; dönen: eğim
vec2 damla(vec2 p, float t) {
  vec2 i = floor(p), f = p - i, h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5453);
  float q = t * (0.9 + 0.5 * h.x) + h.y * 7.0, y = fract(q); vec2 o = 0.3 + 0.4 * fract(h * 17.0 + floor(q) * 0.618), d = f - o; float r = length(d), w = r - y * 0.30;
  return d / max(r, 0.02) * sin(w * 60.0) * exp(-w * w * 700.0) * (1.0 - y) * step(h.x * 0.6, uRainW);
}
#if REFLECT_STEPS > 0
/** Yansıyan ışın araziye değerse rengi (a: değme payı) */
vec4 bank(vec3 r) {
  float s = 0.7, hit = 0.0; vec2 at = vW.xz;
  for (int i = 0; i < REFLECT_STEPS; i++) {
    vec2 p = vW.xz + r.xz * s;
    float over = texture2D(uHeight, (p - uMap.xy) * uMap.zw).r - (vW.y + r.y * s), k = smoothstep(0.0, 0.10 + s * 0.05, over);
    if (k > hit) { hit = k; at = p; }
    if (hit > 0.98) break;
    s *= 1.75;
  }
  if (hit <= 0.0) return vec4(0.0);
  vec2 uv = (at - uMap.xy) * uMap.zw;
  return vec4(texture2D(uMapColor, uv).rgb * (uAmbient * 0.85 + uLight * 0.30), hit * smoothstep(0.0, 0.02, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y))));
}
#endif
void main() {
  vec3 ray = vW - cameraPosition; float dist = length(ray); vec3 v = ray / dist;
  vec2 uv = (vW.xz - uMap.xy) * uMap.zw, q = abs(uv - 0.5);
  vec4 g = texture2D(uDepth, uv);
  float out01 = step(0.5, max(q.x, q.y));
  float depth = mix(vW.y - (g.r * ${SPAN.toFixed(2)} + ${(TOP - SPAN).toFixed(2)}), 1.6, out01), sea = mix(g.g, 1.0, out01);
  if (depth < 0.0) discard;
  float t = uTime, open = sea * smoothstep(0.15, 1.1, depth);

  // Üç ölçekte akan küçük dalgalar
  vec2 n = slope(vW.xz * 0.065 + vec2(t * 0.010, t * 0.006), 0.004) * 0.024
         + slope(vW.xz * 0.21 + vec2(-t * 0.017, t * 0.021), 0.006) * 0.014
         + slope(vW.xz * 0.83 + vec2(t * 0.05, -t * 0.035), 0.012) * 0.010 * smoothstep(34.0, 6.0, dist);
  // Akıntı: desen yatak boyunca kayar; iki evre birbirine geçer ki uzayıp yırtılmasın
  vec2 flow = (g.ba * 2.0 - 1.0) * (1.0 - out01); float fl = length(flow), run = 0.0;
  if (fl > 0.08) {
    float p0 = fract(t * 0.42), p1 = fract(t * 0.42 + 0.5), m = abs(1.0 - 2.0 * p0);
    vec2 q0 = vW.xz - flow * p0 * 1.5, q1 = vW.xz - flow * p1 * 1.5 + 3.7;
    n = n * (1.0 - 0.6 * fl) + mix(slope(q0 * 0.31, 0.008), slope(q1 * 0.31, 0.008), m) * 0.016 * fl;
    vec2 side = vec2(-flow.y, flow.x) / fl, al = flow / fl;
    vec2 u0 = vec2(dot(q0, side) * 1.25, dot(q0, al) * 0.17), u1 = vec2(dot(q1, side) * 1.25, dot(q1, al) * 0.17);
    run = smoothstep(0.60, 0.86, mix(texture2D(uNoise, u0).g, texture2D(uNoise, u1).g, m)) * fl;                       // akıntı boyunca uzayan köpük telleri
  }
  n *= (0.35 + 0.65 * max(open, fl * 0.8)) * (0.75 + 0.6 * uWind01) * mix(1.0, 0.35, smoothstep(15.0, 150.0, dist));
  if (uRainW > 0.02 && dist < 30.0) n += (damla(vW.xz * 1.9, t) + damla(vW.xz * 2.7 + 4.3, t * 1.13)) * 0.16 * smoothstep(30.0, 8.0, dist);
  vec3 N = normalize(vec3(-n.x, 1.0, -n.y));

  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, -v), 0.0, 1.0), 5.0);
  F *= mix(1.0, 0.62, smoothstep(20.0, 160.0, dist));             // uzak dalgaların bakan yüzleri göğü tam yansıtmaz
  vec3 r = reflect(v, N); r.y = abs(r.y);
  vec3 sky = fpSky(r);
  float cl = smoothstep(mix(0.70, 0.32, uCover), mix(0.95, 0.60, uCover), texture2D(uNoise, r.xz / (r.y + 0.10) * 0.13 + uWind).r);
  sky = mix(sky, uCloudDark + uCloudLit * 0.55, cl * 0.75 * smoothstep(0.03, 0.25, r.y));

  #if REFLECT_STEPS > 0
    if (dist < 130.0) { vec4 b = bank(r); sky = mix(sky, b.rgb, b.a * smoothstep(130.0, 90.0, dist)); }
  #endif

  // Suyun kendi rengi: kırılan ışının suda aldığı yol uzadıkça zemini örter (yatık bakışta kıyı da derin görünür)
  float path = depth / max(-refract(v, N, 0.75).y, 0.35);
  float a = 1.0 - exp(-path * mix(2.5, 1.9, sea));
  a = mix(a, 1.0, smoothstep(0.85, 1.3, depth));
  vec3 sunL = uLight * fpSun(vW.xz);                              // bulut gölgesi suda da gezer
  vec3 lum = uAmbient * 1.15 + sunL * (0.35 + 0.65 * max(uLightDir.y, 0.0));
  vec3 body = mix(uShallow, uDeep, smoothstep(0.05, 1.15, depth)) * lum;
  body = mix(body, dot(body, vec3(0.3, 0.6, 0.1)) * vec3(0.55, 1.02, 0.98), 0.5 * fl);                               // akarsu toprak taşır: denizden daha donuk, yeşile çalar
  body *= 1.0 - 0.30 * uRainW;                                    // yağmur altında su kurşuni ve koyudur
  body *= mix(0.50 + 0.62 * texture2D(uNoise, vW.xz * 0.045 + n * 0.6 + t * 0.002).r, 1.0, sea);                     // durgun su daha koyu, bulut gibi dalgalı tonlu
  body += uShallow * sunL * max(vSwell, 0.0) * 0.45 * pow(max(dot(vec3(v.x, 0.0, v.z), vec3(uLightDir.x, 0.0, uLightDir.z)), 0.0), 2.0);   // dalga sırtından geçen ışık

  // Köpük: kıyıya yürüyen ince çizgiler, su kenarı ve açıktaki seyrek dalga başları
  float f1 = texture2D(uNoise, vW.xz * 0.31 + vec2(t * 0.012, -t * 0.009)).g, f2 = texture2D(uNoise, vW.xz * 1.13 - vec2(t * 0.02, 0.0)).g;
  float lace = f1 * 0.55 + f2 * 0.45, patchy = texture2D(uNoise, vW.xz * 0.035 + 0.3).r;
  float phase = depth * 15.0 + t * 0.85 + patchy * 6.0;
  float line = pow(0.5 + 0.5 * sin(phase), 14.0) * smoothstep(0.80, 0.10, depth) * smoothstep(0.38, 0.62, patchy) * mix(0.35, 1.0, sea);
  float rim = smoothstep(mix(0.075, 0.17, sea) * (0.75 + 0.35 * sin(t * 0.9 + patchy * 14.0)), 0.0, depth);
  float cap = smoothstep(0.55, 1.0, vSwell + (patchy - 0.5) * 0.9) * open * (0.25 + 0.75 * uWind01);
  float foam = clamp(max(max(line * 0.95, rim * 1.1), max(cap * 0.8, run * 0.42)) * smoothstep(0.40, 0.66, lace + rim * 0.20 + line * 0.06), 0.0, 1.0) * smoothstep(170.0, 40.0, dist);

  // Işık yolu: yakında kıvılcım, uzakta yumuşak şerit
  vec3 hv = normalize(uLightDir - v);
  float nh = max(dot(normalize(vec3(-n.x * 1.5, 1.0, -n.y * 1.5)), hv), 0.0), pw = mix(420.0, 90.0, smoothstep(5.0, 120.0, dist));
  vec3 spec = sunL * pow(nh, pw) * pw * 0.05 * (0.3 + 0.7 * F);
  spec = min(spec, vec3(mix(6.0, 0.36 - 0.26 * fl, uNight)));                 // gece ay yolu parlar ama göz almaz
  float ca = texture2D(uNoise, vW.xz * 0.42 + n * 2.0 + t * 0.013).a * texture2D(uNoise, vW.zx * 0.36 - n * 2.0 - t * 0.011).a;

  vec3 c = mix(body * a, sky, F);
  c += sunL * smoothstep(0.40, 0.62, ca) * exp(-path * 2.6) * (1.0 - F) * 0.10 * smoothstep(26.0, 6.0, dist);        // sığda dibe düşen ışık ağı
  float A = 1.0 - (1.0 - a) * (1.0 - F);
  vec3 white = vec3(0.86, 0.91, 0.94) * (uAmbient + sunL * (0.35 + 0.65 * max(uLightDir.y, 0.0)));
  c = mix(c, white, foam * 0.88) + spec * (1.0 - foam);
  A = mix(A, 1.0, foam * 0.88);
  float fogF = fpFogAmount(ray);
  gl_FragColor = vec4(mix(c, fpHaze(v) * A, fogF), A);
}`;

const c3 = (h) => new THREE.Color(h);
const TINT = {
  spring: [c3('#0d4a5c'), c3('#3c9a94')], summer: [c3('#0a4a66'), c3('#37a3a4')], autumn: [c3('#17414c'), c3('#55857a')],
  frost: [c3('#1b3f50'), c3('#5b8590')], winter: [c3('#1f4358'), c3('#7ba3b3')],
};

let sea, ice, depthTex, iceK = 0;

/** Nehirlerin akış yönü (b, a). Kollar hep güneye akar: birleşme yerinde iki su karşı karşıya gelmez. */
function stampFlow(data, M, edges) {
  const { cols, rows, x0, x1, z0, z1 } = M, dx = (x1 - x0) / (cols - 1), dz = (z1 - z0) / (rows - 1), R = 2.6;
  for (const e of edges || []) {
    if (e.kind !== 'river' && e.kind !== 'bridge') continue;
    const p = e.path, down = Math.sign(((p[p.length - 1][0] - p[0][0]) / LX) * 0.3 + (p[p.length - 1][1] - p[0][1]) / LY) || 1;
    for (let k = 0; k + 1 < p.length; k++) {
      const ax = p[k][0] / LX, az = p[k][1] / LY, ex = p[k + 1][0] / LX - ax, ez = p[k + 1][1] / LY - az, l2 = ex * ex + ez * ez || 1e-6, l = Math.sqrt(l2) * down;
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + ex) - R - x0) / dx)), i1 = Math.min(cols - 1, Math.ceil((Math.max(ax, ax + ex) + R - x0) / dx));
      const j0 = Math.max(0, Math.floor((Math.min(az, az + ez) - R - z0) / dz)), j1 = Math.min(rows - 1, Math.ceil((Math.max(az, az + ez) + R - z0) / dz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + i * dx - ax, pz = z0 + j * dz - az, t = Math.max(0, Math.min(1, (px * ex + pz * ez) / l2)), d = Math.sqrt((px - ex * t) ** 2 + (pz - ez * t) ** 2);
        const w = Math.max(0, Math.min(1, (R - d) / 1.2)) * (1 - 0.35 * Math.min(1, d)), o = (j * cols + i) * 4 + 2;       // ortada hızlı, kıyıda yavaş
        const vx = (data[o] - 128) / 127, vz = (data[o + 1] - 128) / 127;
        if (w * w <= vx * vx + vz * vz) continue;
        data[o] = 128 + 127 * w * ex / l; data[o + 1] = 128 + 127 * w * ez / l;
      }
    }
  }
}

/** Yükseklik ızgarasından derinlik (r) ve açık deniz maskesi (g, kenarları yumuşak) */
async function buildDepth(H, M, edges) {
  const { cols, rows, hScale } = M, n = cols * rows, wet = M.waterY * hScale, data = new Uint8Array(n * 4);
  const seaMask = new Uint8Array(n), stack = new Int32Array(n);
  let top = 0;
  stack[top++] = 0; seaMask[0] = 1;                          // köşe her haritada açık denizdir: taşkın doldurma
  while (top) {
    const i = stack[--top], x = i % cols;
    if (x > 0 && !seaMask[i - 1] && H[i - 1] < wet) { seaMask[i - 1] = 1; stack[top++] = i - 1; }
    if (x < cols - 1 && !seaMask[i + 1] && H[i + 1] < wet) { seaMask[i + 1] = 1; stack[top++] = i + 1; }
    if (i >= cols && !seaMask[i - cols] && H[i - cols] < wet) { seaMask[i - cols] = 1; stack[top++] = i - cols; }
    if (i < n - cols && !seaMask[i + cols] && H[i + cols] < wet) { seaMask[i + cols] = 1; stack[top++] = i + cols; }
  }
  await turn();                                              // hazırlık kuşbakışını takmasın
  // İki yönlü tarama: deniz maskesi kıyıdan içeri ~6 hücrede söner (nehir ağzında sert sınır olmaz)
  const m = new Uint8Array(n), fall = 42;
  for (let i = 0; i < n; i++) m[i] = seaMask[i] ? 255 : Math.max(0, (i % cols ? m[i - 1] : 0) - fall, (i >= cols ? m[i - cols] : 0) - fall);
  for (let i = n - 1; i >= 0; i--) m[i] = Math.max(m[i], ((i + 1) % cols ? m[i + 1] : 0) - fall, (i < n - cols ? m[i + cols] : 0) - fall);
  await turn();
  for (let i = 0; i < n; i++) {
    data[i * 4] = Math.max(0, Math.min(255, Math.round(((H[i] / hScale - TOP) / SPAN + 1) * 255)));
    data[i * 4 + 1] = m[i];
    data[i * 4 + 2] = data[i * 4 + 3] = 128;
  }
  stampFlow(data, M, edges);
  const t = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return { tex: t, seaMask };
}

/** Kamera çevresinde sıkılaşan disk; dalga için yakında sık, ufukta seyrek */
function buildDisk() {
  const N = 128, M = 84, R = 390, pos = new Float32Array((N * M + 1) * 3), idx = [];
  for (let j = 0; j < M; j++) {
    const r = 0.5 + j * 0.32 + (R - 27) * ((j + 1) / M) ** 5;
    for (let i = 0; i < N; i++) { const a = ((i + (j % 2) * 0.5) / N) * Math.PI * 2, k = (j * N + i + 1) * 3; pos[k] = Math.cos(a) * r; pos[k + 2] = Math.sin(a) * r; }
  }
  for (let i = 0; i < N; i++) idx.push(0, 1 + ((i + 1) % N), 1 + i);
  for (let j = 0; j < M - 1; j++) for (let i = 0; i < N; i++) {
    const a = 1 + j * N + i, b = 1 + j * N + (i + 1) % N, c = a + N, d = b + N;
    if (j % 2) idx.push(a, b, d, a, d, c); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** İç su hücreleri: 3'er ızgara adımlı kareler, kıyıya bir adım taşar (kenarı arazi örter) */
function buildIce(H, M, seaMask) {
  const { cols, rows, x0, x1, z0, z1, hScale, waterY } = M, dx = (x1 - x0) / (cols - 1), dz = (z1 - z0) / (rows - 1), S = 3, wet = waterY * hScale;
  const pos = [], edges = [], idx = [], at = new Map();
  const lake = (cx, cz) => {
    for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) { const k = (cz * S + j) * cols + cx * S + i; if (H[k] < wet && !seaMask[k]) return true; }
    return false;
  };
  const vert = (cx, cz) => {
    const key = cz * cols + cx;
    let v = at.get(key);
    if (v === undefined) {
      at.set(key, (v = pos.length / 3));
      const k = cz * S * cols + cx * S;
      pos.push(x0 + cx * S * dx, 0, z0 + cz * S * dz);
      edges.push(1 - Math.min(1, Math.max(0, waterY - H[k] / hScale) / 0.7));                                    // kıyıya yakın buz karlı
    }
    return v;
  };
  for (let cz = 0; cz < Math.floor((rows - 1) / S); cz++) for (let cx = 0; cx < Math.floor((cols - 1) / S); cx++) {
    if (!lake(cx, cz)) continue;
    const a = vert(cx, cz), b = vert(cx + 1, cz), c = vert(cx, cz + 1), d = vert(cx + 1, cz + 1);
    idx.push(a, c, b, b, c, d);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry(), n = pos.length / 3;
  const uv = new Float32Array(n * 2), nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { uv[i * 2] = pos[i * 3] / 5.5; uv[i * 2 + 1] = pos[i * 3 + 2] / 5.5; nrm[i * 3 + 1] = 1; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(edges), 1));
  g.setIndex(idx);
  return g;
}

async function iceMaterial(waterY) {
  const [map, normalMap] = await Promise.all(['ice_frozen', 'ice_frozen_n'].map((n) => loadTexture(`assets/biomes/${n}.webp`)));
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.2, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = atmo.uNoise; s.uniforms.uIceY = { value: waterY };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge; vXZ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vEdge; varying vec2 vXZ; uniform sampler2D uNoise; uniform float uIceY; float fpSnow;
      float plate(vec2 p) {                                      // en yakın iki hücre merkezine uzaklık farkı: kenarda 0
        vec2 c = floor(p), f = p - c; float a = 9.0, b = 9.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(i, j), h = c + g, o = fract(sin(vec2(dot(h, vec2(127.1, 311.7)), dot(h, vec2(269.5, 183.3)))) * 43758.5453), d = g + o - f; float l = dot(d, d);
          if (l < a) { b = a; a = l; } else if (l < b) b = l;
        }
        return sqrt(b) - sqrt(a);
      }`)
      // Rüzgârın sürdüğü kar örtüsü: kıyıda dolu, ortada yama yama
      .replace('#include <map_fragment>', `#include <map_fragment>
        fpSnow = smoothstep(0.45, 0.60, texture2D(uNoise, vXZ * vec2(0.075, 0.115)).r * 0.62 + texture2D(uNoise, vXZ * 0.31).g * 0.28 + vEdge * vEdge * 0.36);
        vec3 toEye = cameraPosition - vec3(vXZ.x, uIceY, vXZ.y); float far = length(toEye);
        vec2 deep = vXZ - toEye.xz / max(toEye.y, 0.6) * 0.16;                      // yüzeyin altında kalan çatlak: göz oynadıkça kayar
        // Çatlak: levha sınırları (hücre kenarı). Kalınlığı uzakta piksel kadar kalır, titremez
        float w = 0.014 + far * 0.0016;
        vec2 wob = (texture2D(uNoise, vXZ * 0.13).rg - 0.5) * 0.5;
        float crack = 1.0 - smoothstep(0.0, w, plate(vXZ * 0.34 + wob)), under = 1.0 - smoothstep(0.0, w * 3.0, plate(deep * 0.62 + wob + 7.3));
        float cloudy = texture2D(uNoise, deep * 0.16).g;                            // donmuş hava kabarcığı bulutları
        vec3 body = mix(vec3(0.016, 0.058, 0.086), vec3(0.055, 0.125, 0.160), smoothstep(0.35, 0.75, cloudy)) * (0.55 + diffuseColor.g * 0.75);
        body += under * vec3(0.030, 0.055, 0.064) + crack * vec3(0.30, 0.35, 0.38) * (1.0 - smoothstep(18.0, 60.0, far) * 0.7);
        diffuseColor.rgb = mix(body, vec3(1.06, 1.13, 1.22), fpSnow);`)               // karşı kıyının karıyla aynı parlaklık: gölgede de kar kalsın
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + 0.08, 0.92, fpSnow);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.4; material.specularF90 *= 0.4;');   // mat kış buzu: gök yansıması çatlakları örtmesin
  };
  return m;
}

function tint(ctx, k) {
  const [d, s] = TINT[ctx.season] || TINT.spring, u = sea.material.uniforms;
  u.uDeep.value.lerp(d, k); u.uShallow.value.lerp(s, k);
}

/** Kıyı yansıması: zemin hazır olunca ve kaliteye göre açılır */
const REFLECT = { high: 7, balanced: 4, eco: 0 };
const reflect = (tier) => ({ REFLECT_STEPS: sea.material.uniforms.uHeight.value ? REFLECT[tier] ?? 7 : 0 });
let version = -1;
function applyQuality(ctx) {
  const m = sea.material, u = m.uniforms;
  version = ctx.quality.version;
  if (ctx.ground?.heightTex) { u.uHeight.value = ctx.ground.heightTex; u.uMapColor = ctx.ground.mapColor; }
  const steps = reflect(ctx.quality.tier).REFLECT_STEPS;
  if (m.defines.REFLECT_STEPS !== steps) { m.defines.REFLECT_STEPS = steps; m.needsUpdate = true; }
}

function place(ctx, dt) {
  if (version !== ctx.quality.version) applyQuality(ctx);
  const p = ctx.camera.position, M = sea.userData.waterY;
  sea.position.set(Math.round(p.x), 0, Math.round(p.z));
  sea.material.uniforms.uWind01.value = fp.env.wind; sea.material.uniforms.uRainW.value = fp.env.rain;
  tint(ctx, 1 - Math.exp(-0.6 * dt));
  if (!ice) return;
  iceK = damp(iceK, store.lakesFrozen ? 1 : 0, 1.4, dt);
  ice.visible = iceK > 0.01;
  ice.position.y = M + ICE_Y - (1 - iceK) * 0.22;           // alttan yükselerek suyu örter
}

export default {
  name: 'water',

  async init(ctx) {
    const pack = await loadPack(`assets/fp/map_${store.mapId}.kfp`), M = pack.meta, H = pack.get('height');
    await turn();
    const d = await buildDepth(H, M, store.continent?.edges);
    await turn();
    depthTex = d.tex;
    const w = (M.x1 - M.x0) * M.cols / (M.cols - 1), h = (M.z1 - M.z0) * M.rows / (M.rows - 1);      // örnek noktaları texel ortasında
    const mat = new THREE.ShaderMaterial({
      defines: { REFLECT_STEPS: 0 },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...atmo, uDepth: { value: depthTex }, uMap: { value: new THREE.Vector4(M.x0 - w / M.cols / 2, M.z0 - h / M.rows / 2, 1 / w, 1 / h) },
        uWaterY: { value: M.waterY }, uWind01: { value: 0.3 }, uRainW: { value: 0 }, uDeep: { value: c3(0) }, uShallow: { value: c3(0) },
        uHeight: { value: null }, uMapColor: { value: null } },
    });
    sea = new THREE.Mesh(buildDisk(), mat);
    sea.name = 'fpWater';
    mat.userData.tierDefines = reflect;                     // renderer.js öteki kademenin çeşidini önceden derler
    sea.userData.waterY = M.waterY;
    sea.frustumCulled = false;
    sea.renderOrder = -10;                                  // saydamların ilki: parçacık ve izler suyun üstüne çizilir
    ctx.root.add(sea);
    await turn();
    const g = buildIce(H, M, d.seaMask);
    if (g) {
      ice = new THREE.Mesh(g, await iceMaterial(M.waterY));
      ice.name = 'fpIce';
      ice.receiveShadow = true;
      ctx.root.add(ice);
    }
    version = -1;
    this.enter(ctx);
  },

  enter(ctx) { place(ctx, 1e9); },
  onSeason() {},                                             // renk update'te kendiliğinden yumuşakça geçer
  update(ctx) { place(ctx, fp.dt); },

  dispose(ctx) {
    ctx.root.remove(sea);
    sea.geometry.dispose(); sea.material.dispose(); depthTex.dispose();
    if (ice) { ctx.root.remove(ice); ice.geometry.dispose(); ice.material.map.dispose(); ice.material.normalMap.dispose(); ice.material.dispose(); }
    sea = ice = depthTex = null;
  },
};
