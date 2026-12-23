// Komutan gözü: deniz, göl, nehir (y = waterY) ve kışın donan iç sular.
//  * Tek disk kamerayla gezer ve ufka uzanır; derinlik haritanın yükseklik ızgarasından okunur (kıyı rengi, köpük, dalga boyu).
//  * Işık, sis ve yansıyan gök sky.js'ten gelir (atmo). Su kendi sisini hesaplar: fog: false.
//  * Buz ayrı ağdır: iç su hücrelerinin üstünde, gölge alan sıradan malzeme. store.lakesFrozen olunca yükselip suyu örter.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { damp } from './mathpool.js';
import { loadPack, loadTexture } from './pack.js';
import { turn } from './jobs.js';
import { atmo, ATMO } from './sky.js';
import { store } from '../store.js';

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
varying vec3 vW; varying float vSwell;
vec2 slope(vec2 p, float e) {                    // dalga yüksekliğinin eğimi (doku tekrar eder, uzakta kendiliğinden düzleşir)
  float h = texture2D(uNoise, p).a;
  return vec2(texture2D(uNoise, p + vec2(e, 0.0)).a - h, texture2D(uNoise, p + vec2(0.0, e)).a - h) / e;
}
void main() {
  vec3 ray = vW - cameraPosition; float dist = length(ray); vec3 v = ray / dist;
  vec2 uv = (vW.xz - uMap.xy) * uMap.zw, q = abs(uv - 0.5);
  vec2 g = texture2D(uDepth, uv).rg;
  float out01 = step(0.5, max(q.x, q.y));
  float depth = mix(vW.y - (g.r * ${SPAN.toFixed(2)} + ${(TOP - SPAN).toFixed(2)}), 1.6, out01), sea = mix(g.g, 1.0, out01);
  if (depth < 0.0) discard;
  float t = uTime, open = sea * smoothstep(0.15, 1.1, depth);

  // Üç ölçekte akan küçük dalgalar
  vec2 n = slope(vW.xz * 0.065 + vec2(t * 0.010, t * 0.006), 0.004) * 0.024
         + slope(vW.xz * 0.21 + vec2(-t * 0.017, t * 0.021), 0.006) * 0.014
         + slope(vW.xz * 0.83 + vec2(t * 0.05, -t * 0.035), 0.012) * 0.010 * smoothstep(34.0, 6.0, dist);
  n *= (0.35 + 0.65 * open) * (0.75 + 0.6 * uWind01) * mix(1.0, 0.35, smoothstep(15.0, 150.0, dist));
  vec3 N = normalize(vec3(-n.x, 1.0, -n.y));

  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, -v), 0.0, 1.0), 5.0);
  F *= mix(1.0, 0.62, smoothstep(20.0, 160.0, dist));             // uzak dalgaların bakan yüzleri göğü tam yansıtmaz
  vec3 r = reflect(v, N); r.y = abs(r.y);
  vec3 sky = fpSky(r);
  float cl = smoothstep(mix(0.70, 0.32, uCover), mix(0.95, 0.60, uCover), texture2D(uNoise, r.xz / (r.y + 0.10) * 0.13 + uWind).r);
  sky = mix(sky, uCloudDark + uCloudLit * 0.55, cl * 0.75 * smoothstep(0.03, 0.25, r.y));

  // Suyun kendi rengi: derinleştikçe zemini örter
  float a = 1.0 - exp(-depth * mix(3.4, 2.5, sea));
  a = mix(a, 1.0, smoothstep(0.85, 1.3, depth));
  vec3 lum = uAmbient * 1.15 + uLight * (0.35 + 0.65 * max(uLightDir.y, 0.0));
  vec3 body = mix(uShallow, uDeep, smoothstep(0.05, 1.15, depth)) * lum;
  body *= mix(0.50 + 0.62 * texture2D(uNoise, vW.xz * 0.045 + n * 0.6 + t * 0.002).r, 1.0, sea);                     // durgun su daha koyu, bulut gibi dalgalı tonlu
  body += uShallow * uLight * max(vSwell, 0.0) * 0.45 * pow(max(dot(vec3(v.x, 0.0, v.z), vec3(uLightDir.x, 0.0, uLightDir.z)), 0.0), 2.0);   // dalga sırtından geçen ışık

  // Köpük: kıyıya yürüyen ince çizgiler, su kenarı ve açıktaki seyrek dalga başları
  float f1 = texture2D(uNoise, vW.xz * 0.31 + vec2(t * 0.012, -t * 0.009)).g, f2 = texture2D(uNoise, vW.xz * 1.13 - vec2(t * 0.02, 0.0)).g;
  float lace = f1 * 0.55 + f2 * 0.45, patchy = texture2D(uNoise, vW.xz * 0.035 + 0.3).r;
  float phase = depth * 15.0 + t * 0.85 + patchy * 6.0;
  float line = pow(0.5 + 0.5 * sin(phase), 14.0) * smoothstep(0.80, 0.10, depth) * smoothstep(0.38, 0.62, patchy) * sea;
  float rim = smoothstep(mix(0.05, 0.16, sea), 0.0, depth);
  float cap = smoothstep(0.55, 1.0, vSwell + (patchy - 0.5) * 0.9) * open * (0.25 + 0.75 * uWind01);
  float foam = clamp(max(max(line * 0.95, rim * 1.1), cap * 0.8) * smoothstep(0.40, 0.66, lace + rim * 0.20 + line * 0.06), 0.0, 1.0) * smoothstep(170.0, 40.0, dist);

  // Işık yolu: yakında kıvılcım, uzakta yumuşak şerit
  vec3 hv = normalize(uLightDir - v);
  float nh = max(dot(normalize(vec3(-n.x * 1.5, 1.0, -n.y * 1.5)), hv), 0.0), pw = mix(420.0, 90.0, smoothstep(5.0, 120.0, dist));
  vec3 spec = uLight * pow(nh, pw) * pw * 0.05 * (0.3 + 0.7 * F);

  vec3 c = mix(body * a, sky, F);
  float A = 1.0 - (1.0 - a) * (1.0 - F);
  vec3 white = vec3(0.86, 0.91, 0.94) * (uAmbient + uLight * (0.35 + 0.65 * max(uLightDir.y, 0.0)));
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

/** Yükseklik ızgarasından derinlik (r) ve açık deniz maskesi (g, kenarları yumuşak) */
function buildDepth(H, M) {
  const { cols, rows, hScale } = M, n = cols * rows, wet = M.waterY * hScale, data = new Uint8Array(n * 2);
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
  // İki yönlü tarama: deniz maskesi kıyıdan içeri ~6 hücrede söner (nehir ağzında sert sınır olmaz)
  const m = new Uint8Array(n), fall = 42;
  for (let i = 0; i < n; i++) m[i] = seaMask[i] ? 255 : Math.max(0, (i % cols ? m[i - 1] : 0) - fall, (i >= cols ? m[i - cols] : 0) - fall);
  for (let i = n - 1; i >= 0; i--) m[i] = Math.max(m[i], ((i + 1) % cols ? m[i + 1] : 0) - fall, (i < n - cols ? m[i + cols] : 0) - fall);
  for (let i = 0; i < n; i++) {
    data[i * 2] = Math.max(0, Math.min(255, Math.round(((H[i] / hScale - TOP) / SPAN + 1) * 255)));
    data[i * 2 + 1] = m[i];
  }
  const t = new THREE.DataTexture(data, cols, rows, THREE.RGFormat, THREE.UnsignedByteType);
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

async function iceMaterial() {
  const [map, normalMap] = await Promise.all(['ice_frozen', 'ice_frozen_n'].map((n) => loadTexture(`assets/biomes/${n}.webp`)));
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.2, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = atmo.uNoise;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge; vXZ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEdge; varying vec2 vXZ; uniform sampler2D uNoise; float fpSnow;')
      // Rüzgârın sürdüğü kar örtüsü: kıyıda dolu, ortada yama yama
      .replace('#include <map_fragment>', `#include <map_fragment>
        fpSnow = smoothstep(0.50, 0.66, texture2D(uNoise, vXZ * 0.055).r * 0.75 + texture2D(uNoise, vXZ * 0.31).g * 0.25 + vEdge * 0.34);
        float crack = smoothstep(0.86, 0.97, texture2D(uNoise, vXZ * 0.045 + 0.4).a);
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.62, 0.80, 0.92) + crack * 0.22, vec3(0.70, 0.76, 0.83), fpSnow);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + crack * 0.3, 0.92, fpSnow);');
  };
  return m;
}

function tint(ctx, k) {
  const [d, s] = TINT[ctx.season] || TINT.spring, u = sea.material.uniforms;
  u.uDeep.value.lerp(d, k); u.uShallow.value.lerp(s, k);
}

function place(ctx, dt) {
  const p = ctx.camera.position, M = sea.userData.waterY;
  sea.position.set(Math.round(p.x), 0, Math.round(p.z));
  sea.material.uniforms.uWind01.value = fp.env.wind;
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
    const d = buildDepth(H, M);
    await turn();
    depthTex = d.tex;
    const w = (M.x1 - M.x0) * M.cols / (M.cols - 1), h = (M.z1 - M.z0) * M.rows / (M.rows - 1);      // örnek noktaları texel ortasında
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...atmo, uDepth: { value: depthTex }, uMap: { value: new THREE.Vector4(M.x0 - w / M.cols / 2, M.z0 - h / M.rows / 2, 1 / w, 1 / h) },
        uWaterY: { value: M.waterY }, uWind01: { value: 0.3 }, uDeep: { value: c3(0) }, uShallow: { value: c3(0) } },
    });
    sea = new THREE.Mesh(buildDisk(), mat);
    sea.name = 'fpWater';
    sea.userData.waterY = M.waterY;
    sea.frustumCulled = false;
    sea.renderOrder = -10;                                  // saydamların ilki: parçacık ve izler suyun üstüne çizilir
    ctx.root.add(sea);
    const g = buildIce(H, M, d.seaMask);
    if (g) {
      ice = new THREE.Mesh(g, await iceMaterial());
      ice.name = 'fpIce';
      ice.receiveShadow = true;
      ctx.root.add(ice);
    }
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
