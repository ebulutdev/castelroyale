// Komutan gözü — kan: havada damla ve şerit, yerde leke ve göl. Kopan başı units.js çizer; burası boyundan akan kanı sürdürür.
//
// İki çizim çağrısı: damlalar ve lekeler. İkisi de halka tampondur: olay anında yuva yazılır, hareketi köşe gölgelendiricisi yaştan
// hesaplar. Damlanın yere düşeceği an ve yer önceden bellidir, lekesi o ana kurulur.
//   gore.wound(x, y, z, yönX, yönZ, güç)      darbe yeri; güç 0..1 (1 = öldürücü ağır vuruş)
//   gore.open(kayıt)                          başı kopan asker: boyun ~1,4 sn akar, altında göl büyür
// Doz (onaylanan "Tam") ve kapatma: gore_level.js. Az: baş kopmaz, kan üçte bir. Kapalı: hiçbiri.
import * as THREE from '../../vendor/three.module.js';
import { fp, on, MODE } from './state.js';
import { lx2x, ly2z } from './coords.js';
import { hypot } from './mathpool.js';
import { level, setLevel } from './gore_level.js';

const DROPS = 1400, STAINS = 160, FAR = 42, G = 9.81, JETS = 6;
const DOSE = [0, 0.34, 1];
const BLEEDS = { soldier: 1, archer: 1, paladin: 1, knight: 1, commander: 0.8, wolf: 0.7, wolf_alpha: 0.8 };

const RS = new Int32Array([0x1b873593]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }

const DROP_V = /* glsl */`
attribute vec4 p0, v0, s0;               // konum+doğum · hız+ömür · yarıçap, uzama, tohum, şerit mi
uniform float uTime;
varying vec2 vQ; varying vec3 vS;
#include <fog_pars_vertex>
void main() {
  float age = uTime - p0.w;
  if (age < 0.0 || age >= v0.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = p0.xyz + v0.xyz * age, vel = v0.xyz; p.y -= ${(G / 2).toFixed(3)} * age * age; vel.y -= ${G.toFixed(2)} * age;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  vec3 d = mat3(viewMatrix) * vel; float sp = length(d); d /= max(sp, 1e-4);
  vec3 side = cross(d, normalize(mvPosition.xyz)); float sl = length(side); side = sl > 0.05 ? side / sl : vec3(1.0, 0.0, 0.0);
  float px = -mvPosition.z * 0.0011, r = max(s0.x, px), far = min(1.0, s0.x / px);      // pikselden ince damla titremesin: kalınlaşır, solar
  float len = r + min(sp, 4.5) * s0.y;
  mvPosition.xyz += d * position.y * len + side * position.x * r * (1.0 + 0.35 * s0.w);
  vQ = position.xy; vS = vec3(s0.z, s0.w, far * smoothstep(0.12, 0.45, -mvPosition.z));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const DROP_F = /* glsl */`
uniform vec3 uAmb, uSun;
varying vec2 vQ; varying vec3 vS;
#include <common>
#include <fog_pars_fragment>
float nz(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 91.7) * 4373.1), fract(sin((i + 1.0) * 91.7) * 4373.1), f); }
void main() {
  float w = 1.0;
  if (vS.y > 0.5) w = clamp(1.5 * nz(vQ.y * 5.2 + vS.x * 61.0) - 0.22, 0.0, 1.0);          // şerit: kalınlığı değişir, yer yer kopar
  if (w < 0.06) discard;
  float e = length(vec2(vQ.x / max(w, 0.05), vQ.y)), a = (1.0 - smoothstep(0.72, 1.0, e)) * vS.z;
  if (a < 0.02) discard;
  float nx = clamp(vQ.x / max(w, 0.05), -1.0, 1.0), rim = 1.0 - sqrt(max(0.0, 1.0 - nx * nx));
  vec3 c = vec3(0.150, 0.0060, 0.0045) * (uAmb + uSun * (0.55 + 0.45 * nx)) * (1.0 - 0.35 * rim);
  c += (uSun * 0.22 + uAmb * 0.05) * exp(-pow((nx - 0.38) * 5.0, 2.0)) * step(0.0, 0.8 - e);    // ıslak parlama
  gl_FragColor = vec4(c, a);
  #include <fog_fragment>
}`;

/** Leke: zemine yatık dörtgen; kenarı girintili, çevresinde sıçrama. Işığı, gölgeyi ve sisi olağan malzemeden alır */
function stainMaterial(time) {
  const m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, roughness: 0.3, metalness: 0, envMapIntensity: 0.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 a0, a1, a2; uniform float uTime; varying vec4 vSt; varying vec2 vSq;   // yer+doğum · normal xz, yarıçap, büyüme · açı, uzama, tohum, ömür`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
float sAge = uTime - a0.w, sGrow = clamp(sAge / a1.w, 0.0, 1.0); sGrow = 1.0 - (1.0 - sGrow) * (1.0 - sGrow);
vec3 sN = vec3(a1.x, sqrt(max(0.05, 1.0 - dot(a1.xy, a1.xy))), a1.y), objectNormal = sN;`)
      .replace('#include <begin_vertex>', /* glsl */`
vec3 sT = normalize(vec3(cos(a2.x), 0.0, sin(a2.x)) - sN * dot(vec3(cos(a2.x), 0.0, sin(a2.x)), sN)), sB = cross(sN, sT);
vSq = position.xy * 1.6; vSt = vec4(a2.z, sAge, 1.0 - smoothstep(a2.w * 0.8, a2.w, sAge), a1.z);
vec3 transformed = a0.xyz + sN * 0.006 + (sT * position.x * a2.y + sB * position.y) * a1.z * 1.6 * (0.35 + 0.65 * sGrow) * (sAge < 0.0 || sAge > a2.w ? 0.0 : 1.0);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying vec4 vSt; varying vec2 vSq; float sWet;
float sH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sN2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */`
{
  vec2 o = vec2(vSt.x * 57.0, vSt.x * 131.0); float r = length(vSq);
  float e = r - 0.62 - 0.42 * (sN2(vSq * 2.6 + o) - 0.5) - 0.20 * (sN2(vSq * 7.0 + o) - 0.5), w = max(fwidth(e), 0.015);
  float a = 1.0 - smoothstep(-w, w, e);
  float q = sN2(vSq * 11.0 + o.yx), far = smoothstep(1.55, 0.7, r); a = max(a, smoothstep(0.80, 0.84, q) * far * 0.9);      // çevreye sıçrayanlar
  a *= vSt.z; if (a < 0.02) discard;
  float dry = smoothstep(4.0, 26.0, vSt.y); sWet = (1.0 - dry) * smoothstep(0.02, -0.25, e);
  diffuseColor = vec4(mix(vec3(0.115, 0.0052, 0.0040), vec3(0.040, 0.0075, 0.0050), dry) * (0.8 + 0.4 * sN2(vSq * 5.0 + o)), a * mix(0.94, 0.80, dry));
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.82, 0.34, sWet);');
  };
  m.customProgramCacheKey = () => 'fpStain';
  return m;
}

/** Örnekli halka tampon; flush yalnız yeni yazılanı yükler */
function ring(material, cap, names, order) {
  const n = names.length * 4, geo = new THREE.InstancedBufferGeometry(), a = new Float32Array(cap * n).fill(-1e3);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const buf = new THREE.InstancedInterleavedBuffer(a, n).setUsage(THREE.DynamicDrawUsage);
  names.forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order;
  const r0 = { start: 0, count: 0 };
  let head = 0, from = cap, to = 0, until = -1;
  return {
    mesh, a,
    at(death) { const i = head; head = i + 1 === cap ? 0 : i + 1; if (i < from) from = i; if (i >= to) to = i + 1; if (death > until) until = death; return i * n; },
    flush(t) {
      const live = until > t;
      mesh.visible = live; geo.instanceCount = live ? cap : 0;
      if (to <= from) return;
      r0.start = from * n; r0.count = (to - from) * n; buf.updateRanges[0] = r0; buf.needsUpdate = true;
      from = cap; to = 0;
    },
    clear() { a.fill(-1e3); from = 0; to = cap; head = 0; until = -1; },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); },
  };
}

const time = { value: 0 }, amb = { value: new THREE.Color(0.4, 0.42, 0.48) }, sunC = { value: new THREE.Color(1, 0.95, 0.85) };
const up = { x: 0, y: 1, z: 0 }, tip = new Float32Array(6), white = new THREE.Color(1, 1, 1);
const jets = Array.from({ length: JETS }, () => ({ r: null, id: 0, t: 0, due: 0, dirX: 0, dirZ: 0 }));
let drops = null, stains = null, ctxRef = null, offs = [], T = 0, budget = 0;

const ground = (x, z) => (ctxRef.ground ? ctxRef.ground.height(x, z) : 0);

function stain(x, z, r, delay, grow, life, vx, vz) {
  const y = ground(x, z), o = stains.at(T + delay + life), a = stains.a, h = hypot(vx, vz);
  ctxRef.ground?.normal?.(x, z, up);
  a[o] = x; a[o + 1] = y + rnd() * 0.004; a[o + 2] = z; a[o + 3] = T + delay;
  a[o + 4] = up.x; a[o + 5] = up.z; a[o + 6] = r; a[o + 7] = grow;
  a[o + 8] = h > 0.2 ? Math.atan2(vz, vx) : rnd() * 6.283; a[o + 9] = 1 + Math.min(0.9, h * 0.3); a[o + 10] = rnd(); a[o + 11] = life;
}

/** Tek damla: yere değdiği anda biter; mark olasılığıyla lekesini bırakır */
function drop(x, y, z, vx, vy, vz, r, strip, mark, y0) {
  const fall = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0.01, y - y0))) / G, life = strip ? Math.min(fall, 0.20 + 0.16 * rnd()) : fall, o = drops.at(T + life), a = drops.a;
  a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = T; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life;
  a[o + 8] = r; a[o + 9] = strip ? 0.020 : 0.0045; a[o + 10] = rnd(); a[o + 11] = strip;
  if (rnd() < mark) stain(x + vx * fall, z + vz * fall, 0.016 + 0.040 * rnd() * rnd() + (strip ? 0.02 : 0), fall, 0.08, 50, vx, vz);
}

/** Yön (dx, dz): kanın sıçradığı yer yönü, birim uzunlukta */
function wound(x, y, z, dx, dz, power) {
  const lv = level(), k = DOSE[lv];
  if (!k || !drops) return;
  const d = hypot(x - ctxRef.camera.position.x, z - ctxRef.camera.position.z);
  if (d > FAR || budget <= 0) return;
  const n = Math.min(budget, Math.round((18 + 88 * power) * k * (d < 14 ? 1 : 0.45))), y0 = ground(x, z);
  budget -= n;
  for (let i = 0; i < n; i++) {
    const strip = i < n * 0.16 ? 1 : 0, mist = !strip && i > n * 0.55, v = (mist ? 1.5 : 1.0) * (0.5 + 1.5 * rnd()) * (0.8 + 0.7 * power), a = (rnd() - 0.5) * (mist ? 2.4 : 1.3), c = Math.cos(a), s = Math.sin(a);
    drop(x + (rnd() - 0.5) * 0.05, y + (rnd() - 0.5) * 0.08, z + (rnd() - 0.5) * 0.05, (dx * c - dz * s) * v, 0.3 + 1.5 * rnd(), (dx * s + dz * c) * v, strip ? 0.0030 + 0.0022 * rnd() : mist ? 0.0010 + 0.0010 * rnd() : 0.0018 + 0.0038 * rnd() * rnd(), strip, mist ? 0.02 : 0.12, y0);
  }
  if (power > 0.55) stain(x + dx * 0.35, z + dz * 0.35, (0.10 + 0.10 * power) * Math.sqrt(k), 0.45, 0.5, 60, dx, dz);
}

/** Başı kopan asker (units.js çağırır) */
function open(r, dirX, dirZ) {
  if (level() < 2 || !drops) return;
  let j = jets[0];
  for (let i = 1; i < JETS; i++) if (jets[i].t < j.t || !jets[i].r) j = jets[i];
  j.r = r; j.id = r.id; j.t = T; j.due = 0; j.dirX = dirX; j.dirZ = dirZ;
  if (ctxRef.units.neckAt(r, tip)) wound(tip[0], tip[1], tip[2], dirX, dirZ, 0.9);
}

/** Boyun şah damarı gibi atar: ilk an en güçlü, 0,4 sn'de bir kabarır */
function flow(j, dt) {
  const t = T - j.t, r = j.r;
  if (!r.dead || r.id !== j.id || t > 1.45) {
    if (r.dead && r.id === j.id && ctxRef.units.neckAt(r, tip)) stain(tip[0], tip[2], 0.20 + 0.05 * rnd(), 0, 5, 70, 0, 0);      // beden yere serildi: altında toplanan göl
    j.r = null; return;
  }
  if (!ctxRef.units.neckAt(r, tip) || r.dist > FAR) return;
  const beat = 0.62 + 0.38 * Math.cos((t - 0.05) * 15.7), fade = Math.exp(-t / 0.95);
  j.due += dt * 330 * beat * fade * (r.dist < 16 ? 1 : 0.4);
  const y0 = ground(tip[0], tip[2]);
  for (; j.due >= 1 && budget > 0; j.due--, budget--) {
    const q = rnd(), strip = q < 0.44 ? 1 : 0, mist = q > 0.72, a = rnd() * 6.283, e = (mist ? 0.75 : 0.34) * rnd(), v = 2.15 * beat * (0.35 + 0.65 * fade) * (0.65 + 0.5 * rnd());
    drop(tip[0] + Math.cos(a) * 0.012, tip[1], tip[2] + Math.sin(a) * 0.012, (tip[3] + Math.cos(a) * e) * v, (tip[4] + (rnd() - 0.5) * 0.3) * v, (tip[5] + Math.sin(a) * e) * v, strip ? 0.0052 + 0.0030 * rnd() : mist ? 0.0014 + 0.0012 * rnd() : 0.0026 + 0.0048 * rnd() * rnd(), strip, mist ? 0.02 : 0.10, y0);
  }
}

/** Kendi vuruşumuz: kan savuruşun gittiği yana sıçrar */
function onHit(h) {
  if (fp.mode === MODE.RTS || h.kind !== 'u') return;
  const u = ctxRef.units?.get(h.id), p = fp.p, d = hypot(h.x - p.x, h.z - p.z) || 1, nx = (h.x - p.x) / d, nz = (h.z - p.z) / d;
  const s = fp.c.swing === 2 ? 1 : fp.c.swing === 3 ? -1 : 0, x = nx * (s ? 0.45 : 1) - nz * s, z = nz * (s ? 0.45 : 1) + nx * s, l = hypot(x, z) || 1;
  wound(h.x - nx * 0.16, (h.y || ground(h.x, h.z) + 0.65), h.z - nz * 0.16, x / l, z / l, (h.kill ? 0.85 : h.heavy ? 0.5 : 0.22) * (BLEEDS[u?.kind] ?? 1));
}

function onEvent(ev) {
  if (fp.mode === MODE.RTS || !(ev.type === 'melee' || (ev.type === 'death' && ev.cause !== 'winter')) || !level()) return;
  const own = ev.type === 'melee' && ev.a === fp.heroId && ev.a != null;
  if (own) return;                                            // kendi vuruşumuz 'hit' ile gelir
  const x = lx2x(ev.x1 ?? ev.x), z = ly2z(ev.y1 ?? ev.y), far = hypot(x - fp.p.x, z - fp.p.z);
  if (far > 26 || (ev.type === 'melee' && rnd() > (ev.hv ? 1 : 0.4))) return;      // kalabalıkta her darbe kan saçmaz
  let dx, dz;
  if (ev.type === 'melee') { dx = x - lx2x(ev.x0); dz = z - ly2z(ev.y0); } else { dx = ev.kx || rnd() - 0.5; dz = ev.ky || rnd() - 0.5; }
  const l = hypot(dx, dz) || 1;
  wound(x, ground(x, z) + 0.6 + 0.2 * rnd(), z, dx / l, dz / l, (ev.type === 'death' ? 0.6 : ev.hv ? 0.4 : 0.12) * (BLEEDS[ev.kind] && ev.type === 'death' ? BLEEDS[ev.kind] : 1));
}

const gore = {
  name: 'gore', wound, open, level, setLevel,

  init(ctx) {
    ctxRef = ctx; ctx.gore = gore;
    drops = ring(new THREE.ShaderMaterial({ vertexShader: DROP_V, fragmentShader: DROP_F, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uAmb: amb, uSun: sunC }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true }), DROPS, ['p0', 'v0', 's0'], 6);
    stains = ring(stainMaterial(time), STAINS, ['a0', 'a1', 'a2'], 1);
    drops.mesh.name = 'kan'; stains.mesh.name = 'kan lekeleri'; stains.mesh.receiveShadow = true;
    ctx.root.add(drops.mesh, stains.mesh);
  },

  enter() { drops.clear(); stains.clear(); for (const j of jets) j.r = null; offs = [on('hit', onHit), on('event', onEvent)]; },

  update(ctx) {
    if (!drops) return;
    T += fp.dt; time.value = T;
    budget = ctx.quality.min ? 40 : ctx.quality.tier === 'eco' ? 90 : 220;      // bir karede en çok bu kadar yeni damla
    const e = fp.env, day = 1 - e.night;
    if (ctx.sun) sunC.value.copy(ctx.sun.color).multiplyScalar(0.32 * ctx.sun.intensity); else sunC.value.copy(white).multiplyScalar(day);
    amb.value.setRGB(0.10 + 0.55 * day, 0.12 + 0.58 * day, 0.18 + 0.62 * day);
    for (let i = 0; i < JETS; i++) if (jets[i].r) flow(jets[i], fp.dt);
    drops.flush(T); stains.flush(T);
  },

  exit() { for (const f of offs) f(); offs = []; },
  dispose(ctx) { gore.exit(); drops?.dispose(); stains?.dispose(); drops = stains = null; for (const j of jets) j.r = null; if (ctx.gore === gore) ctx.gore = null; },
};

export default gore;
