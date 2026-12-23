// Komutan gözü: kar, yağmur, uçuşan yaprak / polen, gece ateşböceği.
// Tek örnekli ağ: her parçacık kameranın çevresindeki kutuda sarmalanır, hareketin tamamı köşe gölgelendiricisindedir.
// İşlemci yalnız iki kayma vektörünü ilerletir. İlk uA parçacık yağış (kar ya da yağmur), kalanı ortam (yaprak, polen, ateşböceği).
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { clamp01, damp, rng } from './mathpool.js';
import { atmo, ATMO } from './sky.js';

const COUNT = { high: [5200, 700], balanced: [2600, 380], eco: [900, 140] };   // [yağış, ortam]
const SNOW = 0, RAIN = 1, LEAF = 2, POLLEN = 3, FIREFLY = 4;
const BOX = [[24, 13, 24], [17, 11, 17], [30, 8, 30], [22, 6, 22], [40, 2.6, 40]];

const VERT = /* glsl */`
attribute vec4 aSeed;                             // xyz: kutudaki yer, w: kişilik (0..1)
uniform vec3 uDrift[4], uBox[2], uVel, uRight; uniform vec2 uKind, uAmount; uniform vec4 uRes4;
uniform float uTime, uGround;
varying vec2 vUv; varying vec4 vInfo; varying vec3 vRay;
void main() {
  bool fall = aSeed.w >= 0.0; float k = fall ? uKind.x : uKind.y, id = abs(aSeed.w), t = uTime;
  vec3 box = fall ? uBox[0] : uBox[1], drift = fract(id * 7.13) < 0.5 ? uDrift[fall ? 0 : 2] : uDrift[fall ? 1 : 3];
  float amount = fall ? uAmount.x : uAmount.y;
  vec3 wob = vec3(sin(t * (0.7 + id) + id * 90.0), 0.35 * sin(t * (1.1 + id * 0.7) + id * 40.0), cos(t * (0.6 + id * 1.2) + id * 70.0));
  vec3 p = aSeed.xyz * box + drift + wob * (k == 1.0 ? 0.0 : k == 0.0 ? 0.22 : k == 4.0 ? 0.9 : 0.5);
  vec3 c = vec3(cameraPosition.x, k == 4.0 ? uGround + box.y * 0.5 + 0.05 : cameraPosition.y + (k == 1.0 ? 1.0 : 0.6), cameraPosition.z);
  vec3 rel = mod(p - c, box) - box * 0.5;         // hep kameranın çevresinde
  vec3 w = c + rel;
  vec3 ray = w - cameraPosition; float dist = length(ray);
  float size = k == 0.0 ? 0.014 + 0.024 * id * id : k == 1.0 ? 0.0055 : k == 2.0 ? 0.045 + 0.035 * id : k == 3.0 ? 0.011 + 0.008 * id : 0.05;
  size = max(size, dist * uRes4.x * (k == 1.0 ? 0.65 : 1.1));   // bir pikselden ince olursa titrer
  float thin = clamp((k == 1.0 ? 0.0055 : 0.02) / size, 0.25, 1.0);
  vec3 vis = 1.0 - smoothstep(box * 0.38, box * 0.5, abs(rel));
  float a = vis.x * vis.y * vis.z * smoothstep(0.25, k == 1.0 ? 1.1 : 0.9, dist) * step(fract(id * 31.7), amount) * mix(1.0, thin, 0.8);
  vec3 view = ray / max(dist, 0.001), X, Y;
  if (k == 1.0) { Y = normalize(uVel); X = normalize(cross(view, Y)); X *= size; Y *= 0.20 + 0.16 * id; }   // hız boyunca çizgi
  else if (k == 2.0) {                            // yaprak döne döne düşer
    float s1 = t * (1.4 + id * 2.0) + id * 60.0, s2 = t * (0.9 + id) + id * 30.0;
    X = vec3(cos(s1), sin(s1) * sin(s2), sin(s1) * cos(s2)) * size; Y = vec3(0.0, cos(s2), -sin(s2)) * size * 0.62;
  } else { X = uRight * size; Y = normalize(cross(uRight, view)) * size; }
  vUv = position.xy; vInfo = vec4(k, id, a, dist); vRay = ray + X * position.x + Y * position.y;
  gl_Position = a > 0.002 ? projectionMatrix * viewMatrix * vec4(cameraPosition + vRay, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAG = /* glsl */`
${ATMO}
varying vec2 vUv; varying vec4 vInfo; varying vec3 vRay;
void main() {
  float k = vInfo.x, id = vInfo.y, a = vInfo.z, r = length(vUv);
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
  else {                                           // ateşböceği: yavaş yanıp sönen çekirdek ve hale; yalnız ışık ekler
    float glow = pow(0.5 + 0.5 * sin(uTime * (0.7 + id * 0.9) + id * 200.0), 3.0) * a;
    gl_FragColor = vec4(vec3(0.62, 1.0, 0.22) * glow * (2.6 * smoothstep(0.32, 0.0, r) + 0.28 * pow(max(1.0 - r, 0.0), 2.0)), 0.0);
    return;
  }
  gl_FragColor = vec4(mix(c, fpHaze(v), fpFogAmount(vRay)) * a, a);
}`;

const drift = [0, 1, 2, 3].map(() => new THREE.Vector3()), box = [new THREE.Vector3(), new THREE.Vector3()];
const kind = new THREE.Vector2(SNOW, POLLEN), amount = new THREE.Vector2();
let mesh, uni, version = -1;

function setKind(slot, k) {
  if (slot) kind.y = k; else kind.x = k;
  box[slot].fromArray(BOX[k]);
}

function move(v, b, x, y, z, dt) {
  v.x = (v.x + x * dt) % b.x; v.y = (v.y + y * dt) % b.y; v.z = (v.z + z * dt) % b.z;
}

function applyQuality(ctx) {
  version = ctx.quality.version;
  const [a, b] = COUNT[ctx.quality.tier] || COUNT.high, g = mesh.geometry, s = g.getAttribute('aSeed'), rnd = rng(8);
  for (let i = 0; i < a + b; i++) s.setXYZW(i, rnd(), rnd(), rnd(), (rnd() * 0.998 + 0.001) * (i < a ? 1 : -1));
  s.needsUpdate = true;
  g.instanceCount = a + b;
}

/** Hangi parçacık, ne kadar: tür yalnız öncekinin miktarı sıfırlanınca değişir */
function choose(dt) {
  const e = fp.env;
  const pre = e.rain > e.snow * 0.5 ? RAIN : SNOW, preWant = clamp01(pre === RAIN ? e.rain : e.snow);
  const night = e.night > 0.55, s = e.season;
  const amb = night ? FIREFLY : s === 'autumn' || s === 'frost' ? LEAF : POLLEN;
  const dry = 1 - clamp01(e.rain * 1.6);
  const ambWant = night ? (s === 'spring' || s === 'summer' ? 0.85 : s === 'autumn' ? 0.35 : 0) * dry
    : s === 'autumn' ? 0.8 : s === 'frost' ? 0.25 : s === 'winter' ? 0 : 0.7 * dry * (1 - e.night);
  if (pre !== kind.x && amount.x < 0.02) setKind(0, pre);
  if (amb !== kind.y && amount.y < 0.02) setKind(1, amb);
  amount.x = damp(amount.x, pre === kind.x ? preWant : 0, 1.2, dt);
  amount.y = damp(amount.y, amb === kind.y ? ambWant : 0, 1.0, dt);
  mesh.visible = amount.x > 0.004 || amount.y > 0.004;
}

function step(ctx, dt) {
  choose(dt);
  const w = fp.env.wind, x = 0.80, z = 0.60, m = ctx.camera.matrixWorld.elements;      // rüzgâr yönü bulutlarla aynı yana
  const rain = kind.x === RAIN, vy = rain ? -11 : -(0.75 + w * 0.5), vh = rain ? 1.2 + w * 3.5 : 0.35 + w * 2.6;
  uni.uVel.value.set(-x * vh, vy, -z * vh);
  move(drift[0], box[0], -x * vh, vy, -z * vh, dt);
  move(drift[1], box[0], -x * vh * 0.8, vy * 0.72, -z * vh * 0.8, dt);
  const ay = kind.y === LEAF ? -0.55 : kind.y === POLLEN ? 0.03 : 0, ah = kind.y === LEAF ? 0.5 + w * 2.4 : kind.y === POLLEN ? 0.08 + w * 0.5 : 0.04;
  move(drift[2], box[1], -x * ah, ay, -z * ah, dt);
  move(drift[3], box[1], -x * ah * 0.7, ay * 0.75, -z * ah * 0.7, dt);
  uni.uRight.value.set(m[0], m[1], m[2]);
  uni.uGround.value = damp(uni.uGround.value, fp.p.y, 3, dt);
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
    };
    mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.name = 'fpWeather';
    mesh.frustumCulled = false;
    mesh.renderOrder = 50;
    ctx.root.add(mesh);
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
    ctx.root.remove(mesh);
    mesh.geometry.dispose(); mesh.material.dispose();
    mesh = uni = null;
  },
};
