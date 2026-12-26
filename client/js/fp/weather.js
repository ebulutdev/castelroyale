// Komutan gözü: kar ve tipi, yağmur, uçuşan yaprak / polen, savrulan kar, gece ateşböceği.
// Tek örnekli ağ: her parçacık kameranın çevresindeki kutuda sarmalanır, hareketin tamamı köşe gölgelendiricisindedir.
// İşlemci yalnız iki kayma vektörünü ilerletir. İlk uA parçacık yağış (kar ya da yağmur), kalanı ortam (yaprak, polen, savrulan kar, ateşböceği).
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { clamp01, damp, rng } from './mathpool.js';
import { atmo, ATMO } from './sky.js';
import { WIND_X, WIND_Z } from '../weather.js';

const COUNT = { high: [5200, 900], balanced: [2600, 380], eco: [900, 140], min: [420, 60] };   // [yağış, ortam]
const SNOW = 0, RAIN = 1, LEAF = 2, POLLEN = 3, FIREFLY = 4, DRIFT = 5, SPLASH = 6;    // DRIFT: tipide yerden savrulan kar perdesi, SPLASH: yağmurun yerde ve suda açtığı halka
const BOX = [[24, 13, 24], [17, 11, 17], [30, 8, 30], [22, 6, 22], [40, 2.6, 40], [44, 2.4, 44], [15, 1, 15]];

const VERT = /* glsl */`
attribute vec4 aSeed;                             // xyz: kutudaki yer, w: kişilik (0..1)
uniform sampler2D uNoise; uniform vec2 uFlow;
uniform vec3 uDrift[4], uBox[2], uVel, uRight; uniform vec2 uKind, uAmount; uniform vec4 uRes4;
uniform float uTime, uGround, uStorm; uniform sampler2D uHeight; uniform vec4 uHMap; uniform float uWaterY;
varying vec2 vUv; varying vec4 vInfo; varying vec3 vRay;
void main() {
  bool fall = aSeed.w >= 0.0; float k = fall ? uKind.x : uKind.y, id = abs(aSeed.w), t = uTime;
  vec3 box = fall ? uBox[0] : uBox[1], drift = fract(id * 7.13) < 0.5 ? uDrift[fall ? 0 : 2] : uDrift[fall ? 1 : 3];
  float amount = fall ? uAmount.x : uAmount.y;
  vec3 wob = vec3(sin(t * (0.7 + id) + id * 90.0), 0.35 * sin(t * (1.1 + id * 0.7) + id * 40.0), cos(t * (0.6 + id * 1.2) + id * 70.0));
  bool ring = k == 6.0; float yas = 0.0;
  vec3 p = aSeed.xyz * box + drift + wob * (k == 1.0 || k == 5.0 ? 0.0 : k == 0.0 ? 0.22 : k == 4.0 ? 0.9 : 0.5);
  if (ring) {                                     // her ömründe başka yere düşer
    float q = t * (1.7 + id) + id * 53.0, no = floor(q); yas = q - no;
    p = vec3(aSeed.x + fract(sin(no * 12.9898 + id * 78.233) * 43758.5453), 0.0, aSeed.z + fract(sin(no * 39.346 + id * 11.135) * 24634.6345)) * box;
  }
  vec3 c = vec3(cameraPosition.x, k >= 4.0 ? uGround + box.y * 0.5 + 0.05 : cameraPosition.y + (k == 1.0 ? 1.0 : 0.6), cameraPosition.z);
  vec3 rel = mod(p - c, box) - box * 0.5;         // hep kameranın çevresinde
  // Yaprakların çoğu yere yakın, esintinin önünde akar; dışarıda kalan azı yukarıdan döne döne düşer
  bool low = k == 2.0 && fract(id * 3.7) < 0.62;
  if (low) { float up = rel.y / box.y + 0.5; rel.y = uGround + 0.06 + up * up * 1.7 - c.y; }
  vec3 w = c + rel;
  float suda = 0.0;                               // damla suda halka açar, toprakta küçük bir taç sıçratır
  if (ring) { float h = texture2D(uHeight, (w.xz - uHMap.xy) * uHMap.zw).r; suda = step(h, uWaterY); w.y = max(h, uWaterY) + 0.014; }
  vec3 ray = w - cameraPosition; float dist = length(ray);
  float size = k == 0.0 ? (0.014 + 0.024 * id * id) * (1.0 + 0.35 * uStorm) : k == 1.0 ? 0.0036 : k == 2.0 ? 0.050 + 0.045 * id * id : k == 3.0 ? 0.011 + 0.008 * id : k == 5.0 ? 0.32 + 0.40 * id : ring ? 0.012 + (0.026 + 0.034 * id) * sqrt(yas) : 0.05;
  size = max(size, dist * uRes4.x * (k == 1.0 ? 0.95 : 1.1));   // bir pikselden ince olursa titrer
  float thin = clamp((k == 1.0 ? 0.0036 : 0.02) / size, 0.25, 1.0);
  vec3 vis = 1.0 - smoothstep(box * 0.38, box * 0.5, abs(rel));
  float a = vis.x * vis.y * vis.z * smoothstep(k == 1.0 ? 0.7 : 0.25, k == 1.0 ? 2.6 : 0.9, dist) * step(fract(id * 31.7), amount) * mix(1.0, thin, 0.8);
  if (k == 0.0) a *= mix(1.0, smoothstep(0.9, 3.2, dist), uStorm);  // tipide burnunun dibindeki iri çizgiler görüşü kesmesin
  float gust = texture2D(uNoise, w.xz * 0.021 - uFlow * t).r;       // esinti cephesi: yaprak ve savrulan kar öbek öbek gelir
  if (low) a *= smoothstep(0.42, 0.60, gust);
  if (k == 5.0) a = vis.x * vis.z * smoothstep(1.2, 5.0, dist) * step(fract(id * 31.7), amount) * smoothstep(0.30, 0.62, gust) * amount;
  if (ring) a = vis.x * vis.z * smoothstep(0.5, 1.4, dist) * step(fract(id * 31.7), amount) * (1.0 - yas) * (1.0 - yas);
  vec3 view = ray / max(dist, 0.001), X, Y;
  if (ring && suda < 0.5) { size = 0.016 + 0.030 * sqrt(yas) * (0.6 + 0.8 * id); X = uRight * size * 1.3; Y = vec3(0.0, size, 0.0); ray.y += size; }
  else if (ring) { X = vec3(size, 0.0, 0.0); Y = vec3(0.0, 0.0, size); }
  else if (k == 1.0) { Y = normalize(uVel); X = normalize(cross(view, Y)); X *= size; Y *= 0.20 + 0.16 * id; }   // hız boyunca çizgi
  else if (k == 0.0 && uStorm > 0.01) {           // tipide tane rüzgâr boyunca uzar; yakındaki daha çok
    Y = normalize(uVel); X = normalize(cross(view, Y)) * size; Y *= size * (1.0 + uStorm * (2.0 + 5.0 * id) * smoothstep(14.0, 2.0, dist));
  }
  else if (k == 5.0) { X = vec3(uVel.x, 0.0, uVel.z) / max(length(uVel.xz), 0.01) * size * 3.4; Y = vec3(0.0, size * 0.85, 0.0); }
  else if (k == 2.0) {                            // yaprak döne döne düşer
    float s1 = t * (1.4 + id * 2.0) + id * 60.0, s2 = t * (0.9 + id) + id * 30.0;
    X = vec3(cos(s1), sin(s1) * sin(s2), sin(s1) * cos(s2)) * size; Y = vec3(0.0, cos(s2), -sin(s2)) * size * 0.62;
  } else { X = uRight * size; Y = normalize(cross(uRight, view)) * size; }
  vUv = position.xy; vInfo = vec4(k, ring && suda < 0.5 ? id - 1.0 : id, a, ring ? yas : dist); vRay = ray + X * position.x + Y * position.y;
  gl_Position = a > 0.002 ? projectionMatrix * viewMatrix * vec4(cameraPosition + vRay, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAG = /* glsl */`
${ATMO}
varying vec2 vUv; varying vec4 vInfo; varying vec3 vRay;
void main() {
  float k = floor(vInfo.x + 0.5), id = vInfo.y, a = vInfo.z, r = length(vUv);
  vec3 v = normalize(vRay), lit = uAmbient * 1.1 + uLight * 0.55;
  float back = pow(max(dot(v, uLightDir), 0.0), 6.0);        // ışığa bakınca parlayan ince zerre
  vec3 c;
  if (k == 0.0) { a *= smoothstep(1.0, 0.25, r) * 0.9; c = vec3(0.92, 0.95, 1.0) * (lit + uLight * back * 1.2); }
  else if (k == 1.0) { a *= (1.0 - abs(vUv.x)) * smoothstep(1.0, 0.5, abs(vUv.y)) * 0.42; c = mix(fpHaze(v), vec3(1.0), 0.18) * (0.75 + 0.35 * dot(uAmbient, vec3(0.33))) + uLight * back * 0.6; }
  else if (k == 2.0) {
    float leaf = abs(vUv.y) - 0.85 * (1.0 - vUv.x * vUv.x) * (0.75 + 0.25 * vUv.x);
    a *= smoothstep(0.06, -0.06, leaf);
    c = mix(mix(vec3(0.42, 0.085, 0.012), vec3(0.60, 0.27, 0.02), fract(id * 13.0)), vec3(0.24, 0.10, 0.03), step(0.75, fract(id * 5.0)));
    c *= (lit * 1.2 + uLight * back) * (0.8 + 0.2 * smoothstep(0.0, 0.12, abs(vUv.y)));
  }
  else if (k == 3.0) { a *= smoothstep(1.0, 0.1, r) * 0.55; c = vec3(1.0, 0.93, 0.68) * (lit * 0.8 + uLight * back * 3.0); }
  else if (k == 5.0) {                             // savrulan kar: telli, kenarı yumuşak perde
    float n = texture2D(uNoise, vec2(vUv.x * 0.16 + id * 9.0 - uTime * 0.10, vUv.y * 0.22 + id * 5.0)).r * 0.65 + texture2D(uNoise, vec2(vUv.x * 0.5 - uTime * 0.3, vUv.y * 0.6 + id)).b * 0.5;
    a *= smoothstep(1.0, 0.15, r) * smoothstep(0.42, 0.85, n) * 0.55;
    c = vec3(0.90, 0.94, 1.0) * lit + uLight * back * 0.5;
  }
  else if (k == 6.0 && id < 0.0) {                 // toprakta: dışa savrulan damlacıklardan bir taç
    vec2 q = vec2(vUv.x, vUv.y * 0.5 + 0.5); float rr = length(q), an = atan(q.y, q.x);
    float tac = smoothstep(0.17, 0.0, abs(rr - 0.22 - 0.62 * vInfo.w)) * smoothstep(0.1, 0.9, cos(an * 9.0 + id * 40.0)), dip = smoothstep(0.38, 0.0, rr) * (1.0 - vInfo.w);
    a *= clamp(tac * 0.62 + dip * 0.5, 0.0, 1.0); c = mix(fpHaze(v), vec3(1.0), 0.2) * (0.55 + 0.6 * dot(uAmbient, vec3(0.33))) + uLight * 0.25;
  }
  else if (k == 6.0) {                             // damla halkası: genişledikçe incelen parlak çember, ilk anda ortada sıçrayan su
    float e = mix(0.30, 0.10, vInfo.w), halka = smoothstep(e, 0.0, abs(r - 0.80)), sicra = smoothstep(0.42, 0.0, r) * smoothstep(0.30, 0.0, vInfo.w);
    a *= clamp(halka * 0.26 + sicra * 0.75, 0.0, 1.0); c = mix(fpHaze(v), vec3(1.0), 0.25) * (0.55 + 0.6 * dot(uAmbient, vec3(0.33))) + uLight * 0.25;
  }
  else {                                           // ateşböceği: yavaş yanıp sönen çekirdek ve hale; yalnız ışık ekler
    float glow = pow(0.5 + 0.5 * sin(uTime * (0.7 + id * 0.9) + id * 200.0), 3.0) * a;
    gl_FragColor = vec4(vec3(0.62, 1.0, 0.22) * glow * (2.6 * smoothstep(0.32, 0.0, r) + 0.28 * pow(max(1.0 - r, 0.0), 2.0)), 0.0);
    return;
  }
  gl_FragColor = vec4(mix(c, fpHaze(v), fpFogAmount(vRay)) * a, a);
}`;

// Yağmur perdesi: kameranın çevresinde iç içe üç koni. Yakın damlalar parçacıktır; onların ardındaki derinliği ve hamleyle gelen
// yoğunluğu bu verir. Her konide sütun sütun düşen teller; önündeki her şey örter, ardındaki örtülür.
const PERDE_R = [7, 15, 30], PERDE_N = [150, 230, 330];
const PERDE_VERT = /* glsl */`
attribute vec3 aKat;                              // kat, sütun sayısı, yarıçap
uniform vec3 uVel; varying vec4 vS; varying vec3 vRay;
void main() {
  vec3 p = position; p.xz += uVel.xz / uVel.y * p.y;   // rüzgâr yönüne yatık
  vS = vec4(uv.x * aKat.y, position.y, aKat.x, uv.y); vRay = p;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
}`;
const PERDE_FRAG = /* glsl */`
${ATMO}
uniform vec3 uVel; uniform float uPerde; uniform vec4 uFlash;
varying vec4 vS; varying vec3 vRay;
float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float kat = floor(vS.z + 0.5), i = floor(vS.x), h = h1(vec2(i, kat + 3.0)), L = 2.6 + kat * 1.5;
  float y = (vS.y - uVel.y * uTime * (0.86 + 0.28 * h)) / L + h * 41.0, r = floor(y), f = y - r, q = h1(vec2(i + 0.5, mod(r, 997.0) + kat * 7.0));
  float px = fwidth(vS.x), w = max(0.020, px * 0.85), boy = 0.30 + 0.26 * q;
  float tel = smoothstep(w, 0.0, abs(vS.x - i - 0.12 - 0.76 * q)) * smoothstep(0.0, 0.10, f) * smoothstep(boy, boy * 0.45, f) * min(1.0, 0.030 / w + 0.35);
  // Hamle: yağmur dalga dalga koyulaşır
  float hamle = texture2D(uNoise, vec2(vS.x / 330.0 + kat * 0.31 + uTime * 0.013, vS.y * 0.012 + uTime * 0.05)).r;
  float a = tel * step(h1(vec2(i + 0.2, r + 9.0)), uPerde * (0.42 + 1.1 * smoothstep(0.32, 0.66, hamle))) * smoothstep(0.0, 0.14, vS.w) * smoothstep(1.0, 0.72, vS.w);
  a *= (kat == 0.0 ? 0.20 : kat == 1.0 ? 0.24 : 0.26) * smoothstep(0.0, 0.25, uPerde);
  if (a < 0.003) discard;
  vec3 v = normalize(vRay), c = mix(fpHaze(v), vec3(dot(fpHaze(v), vec3(0.33))), 0.3) * 1.35 + uAmbient * 0.12 + vec3(0.45, 0.58, 1.0) * uFlash.w * 0.55;
  gl_FragColor = vec4(c * a, a);
}`;
/** Üç koni tek ağda; dıştaki önce çizilir */
function perdeAgi() {
  const S = 40, pos = [], uv = [], kat = [], idx = [];
  for (const k of [2, 1, 0]) {
    const R = PERDE_R[k], o = pos.length / 3;
    for (let j = 0; j < 4; j++) for (let i = 0; i <= S; i++) {
      const v = j / 3, a = (i / S) * Math.PI * 2, r = R * (1 - 0.62 * v * v);
      pos.push(Math.cos(a) * r, (-0.35 + 1.75 * v) * R, Math.sin(a) * r); uv.push(i / S, v); kat.push(k, PERDE_N[k], R);
    }
    for (let j = 0; j < 3; j++) for (let i = 0; i < S; i++) { const a = o + j * (S + 1) + i, b = a + S + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aKat', new THREE.Float32BufferAttribute(kat, 3));
  g.setIndex(idx);
  return g;
}

const drift = [0, 1, 2, 3].map(() => new THREE.Vector3()), box = [new THREE.Vector3(), new THREE.Vector3()];
const kind = new THREE.Vector2(SNOW, POLLEN), amount = new THREE.Vector2();
let mesh, perde, uni, version = -1;

function setKind(slot, k) {
  if (slot) kind.y = k; else kind.x = k;
  box[slot].fromArray(BOX[k]);
}

function move(v, b, x, y, z, dt) {
  v.x = (v.x + x * dt) % b.x; v.y = (v.y + y * dt) % b.y; v.z = (v.z + z * dt) % b.z;
}

function applyQuality(ctx) {
  version = ctx.quality.version;
  perde.geometry.setDrawRange(ctx.quality.tier === 'eco' ? 720 : 0, Infinity);       // zayıf kademede yalnız orta ve yakın koni
  const [a, b] = COUNT[ctx.quality.min ? 'min' : ctx.quality.tier] || COUNT.high, g = mesh.geometry;
  if (g.instanceCount === a + b) return;            // yalnız ayrıntı uzaklığı değişti: tampon yeniden yazılmaz
  const s = g.getAttribute('aSeed'), rnd = rng(8);
  for (let i = 0; i < a + b; i++) s.setXYZW(i, rnd(), rnd(), rnd(), (rnd() * 0.998 + 0.001) * (i < a ? 1 : -1));
  s.needsUpdate = true;
  g.instanceCount = a + b;
}

/** Hangi parçacık, ne kadar: tür yalnız öncekinin miktarı sıfırlanınca değişir */
function choose(dt) {
  const e = fp.env;
  const pre = e.rain > e.snow * 0.5 ? RAIN : SNOW, preWant = clamp01(pre === RAIN ? e.rain : e.snow);
  const night = e.night > 0.55, s = e.season;
  const amb = e.rain > 0.15 ? SPLASH : night && s !== 'winter' ? FIREFLY : s === 'autumn' || s === 'frost' ? LEAF : s === 'winter' ? DRIFT : POLLEN;
  const dry = 1 - clamp01(e.rain * 1.6);
  const ambWant = amb === SPLASH ? clamp01(e.rain * 1.1) : s === 'winter' ? clamp01(0.10 + e.storm * 0.9) * clamp01(e.cover * 1.5)
    : night ? (s === 'spring' || s === 'summer' ? 0.85 : s === 'autumn' ? 0.35 : 0) * dry
    : s === 'autumn' ? 1 : s === 'frost' ? 0.35 : 0.7 * dry * (1 - e.night);
  if (pre !== kind.x && amount.x < 0.02) setKind(0, pre);
  if (amb !== kind.y && amount.y < 0.02) setKind(1, amb);
  amount.x = damp(amount.x, pre === kind.x ? preWant : 0, 1.2, dt);
  amount.y = damp(amount.y, amb === kind.y ? ambWant : 0, 1.0, dt);
  mesh.visible = amount.x > 0.004 || amount.y > 0.004;
}

function step(ctx, dt) {
  choose(dt);
  const w = fp.env.wind, st = fp.env.storm, x = WIND_X, z = WIND_Z, m = ctx.camera.matrixWorld.elements;
  const rain = kind.x === RAIN, vy = rain ? -11 : -(0.75 + w * 0.5 + st * 0.8), vh = rain ? 1.2 + w * 3.5 : 0.35 + w * 2.6 + st * 5.5;
  uni.uStorm.value = st;
  uni.uPerde.value = rain ? amount.x : 0;
  perde.visible = uni.uPerde.value > 0.02 && !ctx.quality.min;
  uni.uVel.value.set(x * vh, vy, z * vh);
  move(drift[0], box[0], x * vh, vy, z * vh, dt);
  move(drift[1], box[0], x * vh * 0.8, vy * 0.72, z * vh * 0.8, dt);
  // Damla halkası sürüklenmez: yeri her ömürde baştan seçilir
  if (kind.y === SPLASH) { drift[2].set(0, 0, 0); drift[3].set(0, 0, 0); }
  const ay = kind.y === LEAF ? -0.55 : kind.y === POLLEN ? 0.03 : 0, ah = kind.y === DRIFT ? 1.5 + st * 6.5 : kind.y === LEAF ? 0.7 + w * 3.2 : kind.y === POLLEN ? 0.08 + w * 0.5 : kind.y === SPLASH ? 0 : 0.04;
  move(drift[2], box[1], x * ah, ay, z * ah, dt);
  move(drift[3], box[1], x * ah * 0.7, ay * 0.75, z * ah * 0.7, dt);
  uni.uRight.value.set(m[0], m[1], m[2]);
  uni.uGround.value = damp(uni.uGround.value, fp.p.y, 3, dt);
  if (!uni.uHeight.value && ctx.ground?.heightTex) { uni.uHeight.value = ctx.ground.heightTex; uni.uHMap.value.copy(ctx.ground.heightMap); uni.uWaterY.value = ctx.ground.waterY; }
  uni.uRes4.value.x = 1 / (ctx.uRes.value.y * ctx.camera.projectionMatrix.elements[5]);    // 1 m uzakta yarım pikselin boyu
}

export default {
  name: 'weather',

  init(ctx) {
    const g = new THREE.InstancedBufferGeometry(), max = COUNT.high[0] + COUNT.high[1];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
    uni = {
      ...atmo, uDrift: { value: drift }, uBox: { value: box }, uKind: { value: kind }, uAmount: { value: amount },
      uVel: { value: new THREE.Vector3(0, -1, 0) }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uRes4: { value: new THREE.Vector4(0.001, 0, 0, 0) }, uGround: { value: 0 },
      uHeight: { value: null }, uHMap: { value: new THREE.Vector4(0, 0, 1, 1) }, uWaterY: { value: -9 },
      uPerde: { value: 0 }, uStorm: { value: 0 }, uFlow: { value: new THREE.Vector2(WIND_X * 0.045, WIND_Z * 0.045) },
    };
    mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.name = 'fpWeather';
    mesh.frustumCulled = false;
    mesh.renderOrder = 50;
    perde = new THREE.Mesh(perdeAgi(), new THREE.ShaderMaterial({
      vertexShader: PERDE_VERT, fragmentShader: PERDE_FRAG, uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    perde.name = 'fpYagmurPerdesi';
    perde.frustumCulled = false;
    perde.renderOrder = 49;
    ctx.root.add(perde, mesh);
    applyQuality(ctx);
    setKind(0, SNOW); setKind(1, POLLEN);
  },

  enter(ctx) {
    amount.set(0, 0);
    step(ctx, 1e3);                     // tür otursun
    step(ctx, 1e3);                     // miktar otursun
  },

  onSeason() {},                        // choose() mevsimi her karede izler

  update(ctx) {
    if (version !== ctx.quality.version) applyQuality(ctx);
    step(ctx, fp.dt);
  },

  dispose(ctx) {
    ctx.root.remove(perde, mesh);
    for (const m of [mesh, perde]) { m.geometry.dispose(); m.material.dispose(); }
    mesh = perde = uni = null;
  },
};
