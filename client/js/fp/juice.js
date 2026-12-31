// Komutan gözü — vuruş hissi: parçacık, enkaz, mermi, mızrak izi, hasar yazısı ve kamera tepkisi (bkz. SOZLESME.md).
//
// En çok 5 çizim çağrısı; boş olan akış hiç çizilmez:
//   parts (duman, toz, kıvılcım, alev) · debris (zırh, taş, tahta, mancınık taşı) · arrows (uçan + saplanan ok)
//   text (hasar yazısı) · ribbon (mızrak izi + şok dalgası)
// İlk dördü halka tampondur: olay anında tek yuva yazılır, hareketi köşe gölgelendiricisi yaştan hesaplar. Yaşayan parça
// için karede ne işlemci harcanır ne bellek ayrılır.
// Yeteneklerin görüntüsü vfx.js'indir; parçacık ve kamera tepkisini buradan ister: fxShake, fxRumble, fxKick, fxSlam, fxSparks, fxPuffs, fxChips, fxBlades, fxEmbers.
// Askerin ayak basışını units.js ctx.vfx.adim ile bildirir (fxAdim).
import { fp, on, MODE } from './state.js';
import { lx2x, ly2z, grid2x, grid2z, LX, LY } from './coords.js';
import { hypot, Pool, clamp, clamp01, damp, lerp, smoothstep, spring, noise1, noise2 } from './mathpool.js';
import * as THREE from '../../vendor/three.module.js';
import { store } from '../store.js';
import { compute } from './jobs.js';
import { T_SOFT, T_PUFF, T_PUFF2, T_FLAME, T_STREAK, T_STAR, T_RING } from './juice_data.js';

const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const parmak = window.matchMedia?.('(pointer: coarse)');
const FAR = 75;                 // m: ötesindeki olay için efekt üretilmez
const G = 9.8;
// Math.random her çağrıda bellek ayırır (parça başına ~20 çağrı); bu üreteç ayırmaz
const RS = new Int32Array([0x2545f491]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }
const spread = (a) => (rnd() - 0.5) * 2 * a;

// ---- Doğrusal renkler ----
const C = {
  spark: [6.5, 3.4, 1.1], sparkEnd: [2.2, 0.35, 0.04], steel: [6.4, 4.2, 1.9], gold: [3.4, 2.1, 0.55], goldEnd: [1.1, 0.42, 0.05],
  flame: [2.7, 0.95, 0.13], flameEnd: [0.9, 0.09, 0.005], smoke: [0.085, 0.078, 0.072], smokeEnd: [0.2, 0.195, 0.19], wind: [1.5, 1.55, 1.65],
  frost: [0.55, 0.75, 0.95], stoneDust: [0.42, 0.38, 0.32], stone: [0.3, 0.285, 0.26], rock: [0.13, 0.13, 0.135], wood: [0.135, 0.082, 0.042],
  armor: [0.3, 0.32, 0.35], soil: [0.085, 0.056, 0.032], snow: [0.72, 0.77, 0.84],
  mud: [0.05, 0.036, 0.023], cloth: [0.2, 0.15, 0.1], drop: [0.3, 0.33, 0.36],
};
// Sökülen otun rengi (flora.js'in mevsim tonlarına yakın)
const BLADE = { spring: [0.085, 0.125, 0.026], summer: [0.13, 0.14, 0.036], autumn: [0.17, 0.115, 0.036], frost: [0.16, 0.15, 0.09], winter: [0.2, 0.17, 0.11] };
const DUST = { spring: [0.36, 0.29, 0.18], summer: [0.42, 0.33, 0.2], autumn: [0.37, 0.26, 0.15], frost: [0.6, 0.61, 0.62], winter: [0.82, 0.86, 0.92] };
// 1'in üstünde: ton eşlemeden sonra beyaz beyaz kalsın
const TXT = { hit: [2.6, 2.5, 2.3], heavy: [2.4, 1.25, 0.12], kill: [2.4, 0.42, 0.08], loot: [2.2, 1.5, 0.3] };

// ---- Parça türleri: ömür + rastgele pay (sn), ilk ve son boy (m), renkler, saydamlık, ışıma (1 = ışık, 0 = örten duman) ----
const kind = (tile, life, lifeVar, s0, s1, c0, c1, alpha, add, drag = 0, grav = 0, stretch = 0, turn = 0) => ({ tile, life, lifeVar, s0, s1, c0, c1, alpha, add, drag, grav, stretch, turn });
const K = {
  spark: kind(T_STREAK, 0.16, 0.3, 0.027, 0.008, C.spark, C.sparkEnd, 1, 1, 2.2, G, 0.028),
  steel: kind(T_STREAK, 0.16, 0.3, 0.027, 0.008, C.steel, C.sparkEnd, 1, 1, 2.2, G, 0.028),
  glow: kind(T_SOFT, 0.09, 0, 1, 1.5, C.gold, C.sparkEnd, 0.5, 1),
  star: kind(T_STAR, 0.07, 0.02, 0.9, 1.7, C.gold, C.gold, 0.9, 1, 0, 0, 0, 2),
  parryGlow: kind(T_SOFT, 0.13, 0, 1, 1.5, C.steel, C.sparkEnd, 0.22, 1),
  parryStar: kind(T_STAR, 0.11, 0, 0.9, 1.7, C.steel, C.steel, 0.9, 1, 0, 0, 0, 2),
  ring: kind(T_RING, 0.3, 0, 0.1, 1.05, C.steel, C.wind, 0.12, 1),
  dust: kind(T_PUFF, 0.65, 0.65, 0.28, 1.05, DUST.spring, DUST.spring, 0.38, 0, 2.1, 0, 0, 0.7),       // rengi mevsimle değişir
  // Ayak basışı: diz altında kalan küçük toz; bulut koşan sıranın ardında birleşir. Renkleri mevsimle değişir; uzama -1: yer tozu
  adim: kind(T_PUFF, 0.5, 0.45, 0.14, 0.66, DUST.spring, DUST.spring, 0.5, 0, 2.8, 0.15, -1, 0.9),
  bulut: kind(T_PUFF, 1.1, 1, 0.4, 1.6, DUST.spring, DUST.spring, 0.24, 0, 1.6, -0.12, -1, 0.35),
  damla: kind(T_STREAK, 0.2, 0.16, 0.013, 0.007, C.drop, C.drop, 0.55, 0, 0.6, G, 0.022),
  // Askerin askere vuruşu: kalkandan kalkan boya ve toz, kumaştan kalkan soluk toz
  kalkan: kind(T_PUFF, 0.32, 0.3, 0.1, 0.5, C.wood, C.stoneDust, 0.42, 0, 3.4, 0.4, 0, 0.8),
  kumas: kind(T_PUFF, 0.24, 0.2, 0.08, 0.32, C.cloth, C.stoneDust, 0.3, 0, 3.6, 0.6, 0, 0.8),
  carpis: kind(T_SOFT, 0.07, 0.02, 0.5, 0.75, C.steel, C.sparkEnd, 0.24, 1),
  stone: kind(T_PUFF, 0.65, 0.65, 0.28, 1.05, C.stoneDust, C.stoneDust, 0.36, 0, 2.1, 0, 0, 0.7),
  frost: kind(T_PUFF, 0.8, 0.6, 0.28, 1, C.frost, C.frost, 0.34, 0, 2.1, 0, 0, 0.7),
  cloud: kind(T_PUFF, 1.8, 1.6, 1, 3, C.stoneDust, C.stoneDust, 0.55, 0, 1.7, 0, 0, 0.4),              // yıkım bulutu
  smoke: kind(T_PUFF, 2.4, 1.8, 0.4, 1.7, C.smoke, C.smokeEnd, 0.4, 0, 0.25, 0, 0, 0.35),
  wisp: kind(T_PUFF2, 0.5, 0.25, 0.12, 0.45, C.smoke, C.smokeEnd, 0.28, 0, 1, 0, 0, 1),                // ateşli okun dumanı
  flame: kind(T_FLAME, 0.3, 0.45, 1.1, 0.45, C.flame, C.flameEnd, 0.42, 1, 0.8, 0, 0, 0.5),
  heat: kind(T_SOFT, 0.35, 0.2, 0.9, 1.1, C.flame, C.flameEnd, 0.1, 1),                                 // alevi saran sıcak ışıma
  ember: kind(T_SOFT, 1, 1, 0.035, 0.012, C.spark, C.sparkEnd, 1, 1, 0.4),
  mote: kind(T_SOFT, 0.8, 0.8, 0.075, 0.015, C.gold, C.goldEnd, 1, 1, 0.5),
  wind: kind(T_STREAK, 0.16, 0.12, 0.034, 0.02, C.steel, C.wind, 0.55, 0.9, 0, 0, 0.32),
};

// Ateş eden yapıların namlu yüksekliği ve yapıların yıkım ölçüsü (m): [yükseklik, yarıçap]
const MUZZLE = { 3: 2.2, 4: 2.0, 5: 3.0, 6: 2.3, 99: 4.2 };
const DIMS = { 1: [1, 0.45], 2: [0.9, 0.45], 3: [2.4, 0.7], 4: [2.2, 0.8], 5: [3.2, 1.1], 6: [2.4, 0.8], 11: [2, 1.4], 12: [2, 1.4], 13: [1.8, 1.4], 14: [1.9, 1.4], 15: [2.5, 0.9], 16: [1.7, 1.2], 17: [4.8, 1.3], 99: [5.2, 1.9] };
// Okun saplanabildiği dolu gövdeler: [yarıçap, en çok yükseklik] m, modellerden ölçüldü. Ötekilerin (okçu kulesi, kamp, bayrak) gövdesi açıktır
const SOLID = { 1: [0.06, 0.8], 2: [0.2, 0.8], 4: [0.42, 1], 5: [0.42, 1.5], 6: [0.46, 1.3], 99: [0.86, 1.7] };
const WOODEN = { 1: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 1, 16: 1 };

// ---------------------------------------------------------------- halka tamponlu örnek akışı

/** Bir örnekli ağ + tek iç içe tampon. at(ölüm) sıradaki yuvanın başlangıcını döner; flush yalnız yeni yazılanları yükler. */
class Stream {
  constructor(base, material, cap, fields, order) {
    let stride = 0;
    for (const f in fields) stride += fields[f];
    this.cap = cap; this.stride = stride; this.head = 0; this.fresh = 0; this.until = -1; this.sent = false;
    this.a = new Float32Array(cap * stride).fill(-1e3);         // çok eski doğum: ölü
    this.buf = new THREE.InstancedInterleavedBuffer(this.a, stride);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    this.buf.onUploadCallback = () => { this.sent = true; };
    this.r0 = { start: 0, count: 0 }; this.r1 = { start: 0, count: 0 };
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = base.index;
    for (const k in base.attributes) this.geo.setAttribute(k, base.attributes[k]);
    let o = 0;
    for (const f in fields) { this.geo.setAttribute(f, new THREE.InterleavedBufferAttribute(this.buf, fields[f], o)); o += fields[f]; }
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
  }

  at(death) {
    const i = this.head;
    this.head = i + 1 === this.cap ? 0 : i + 1;
    if (this.fresh < this.cap) this.fresh++;
    if (death > this.until) this.until = death;
    return i * this.stride;
  }

  flush(t) {
    const live = this.until > t, b = this.buf, n = this.stride;
    this.mesh.visible = live;
    this.geo.instanceCount = live ? this.cap : 0;
    if (!this.fresh) return;
    b.updateRanges.length = 0;                      // boş liste = tamamını yükle
    if (this.sent && this.fresh < this.cap) {
      const s = this.head - this.fresh;
      this.r0.start = Math.max(0, s) * n; this.r0.count = (this.head - Math.max(0, s)) * n;
      if (this.r0.count) b.updateRanges.push(this.r0);
      if (s < 0) { this.r1.start = (s + this.cap) * n; this.r1.count = -s * n; b.updateRanges.push(this.r1); }
    }
    b.needsUpdate = true;
    this.sent = false; this.fresh = 0;
  }

  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------- gölgelendiriciler

// Sis: sky.js'in değiştirdiği ortak three parçaları. Köşede mvPosition adı şart.
const FOG_V = '\n#include <fog_pars_vertex>\n', FOG_VM = 'vec4 mvPosition = mv;\n#include <fog_vertex>\n';
const FOG_F = /* glsl */`
#include <fog_pars_fragment>
vec3 fogged(vec3 c) {
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
  return gl_FragColor.rgb;
}`;
const DEAD = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;';

const PART_V = /* glsl */`
attribute vec4 p0, v0, c0, c1, s0, m0;   // konum+doğum · hız+ömür · renk+saydamlık · son renk+ışıma · boy, son boy, açı, dönüş · karo, sürtünme, çekim, uzama
uniform float uTime;
varying vec4 vCol; varying vec2 vUv; varying vec3 vN; varying float vAdd, vD, vYer;${FOG_V}
void main() {
  float age = uTime - p0.w, k = age / v0.w;
  if (k < 0.0 || k >= 1.0) { ${DEAD} }
  float drag = m0.y, e = exp(-drag * age), run = drag > 0.01 ? (1.0 - e) / drag : age;
  vec3 p = p0.xyz + v0.xyz * run; p.y -= 0.5 * m0.z * age * age;
  float grow = 1.0 - (1.0 - k) * (1.0 - k), size = mix(s0.x, s0.y, grow);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float near = c1.w < 0.5 ? smoothstep(0.5, 1.5, length(mv.xyz)) : 1.0;   // örten duman ve toz göze 1,5 m kala söner, 0,5 m'de atılır
  if (near <= 0.0) { ${DEAD} }
  vec2 q = position.xy;
  if (m0.w > 0.0) {                      // hız yönünde uzayan çizgi
    vec3 vel = v0.xyz * e; vel.y -= m0.z * age;
    vec3 d = mat3(viewMatrix) * vel; float sp = length(d); d /= max(sp, 1e-4);
    vec3 side = cross(d, normalize(mv.xyz)); side /= max(length(side), 0.05);
    mv.xyz += d * q.y * (size + sp * m0.w) + side * q.x * size;
  } else {
    float a = s0.z + s0.w * age, s = sin(a), c = cos(a);
    mv.xy += mat2(c, s, -s, c) * q * size;
  }
  gl_Position = projectionMatrix * mv;
  ${FOG_VM}
  float t = m0.x;
  vUv = (vec2(mod(t, 4.0), 1.0 - floor(t / 4.0)) + clamp(q + 0.5, 0.01, 0.99)) / vec2(4.0, 2.0);
  vAdd = c1.w;
  vN = vec3(q * 2.0, 0.6);
  vD = -mv.z;
  vYer = m0.w < 0.0 ? dot(viewMatrix[1].xyz, mv.xyz) + cameraPosition.y - p0.y + 0.1 : 9.0;   // yer tozu: pikselin yerden yüksekliği
  float fade = (1.0 - smoothstep(0.35, 1.0, k)) * mix(smoothstep(0.0, 0.1, k), 1.0, vAdd);
  fade *= near * smoothstep(0.1, 0.12 + min(size, 1.4) * 0.7, vD);   // göze giren duman ekranı kaplamasın
  vCol = vec4(mix(c0.rgb, c1.rgb, sqrt(k)), c0.a * fade);
}`;
const PART_F = /* glsl */`
uniform sampler2D uMap; uniform vec3 uAmb, uSunC, uSunV;
varying vec4 vCol; varying vec2 vUv; varying vec3 vN; varying float vAdd, vD, vYer;
${FOG_F}
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a * smoothstep(0.0, 0.34, vYer);            // toprağa giren kenar düz çizgi gibi kesilmez, yere doğru söner
  if (a < 0.003) discard;
  vec3 light = uAmb + uSunC * (0.22 + 0.6 * max(0.0, dot(normalize(vN), uSunV)));
  vec3 c = vCol.rgb * t.rgb;
  c = vAdd > 0.5 ? c * exp(-0.012 * vD) : fogged(c * light);
  gl_FragColor = vec4(c * a, a * (1.0 - vAdd));                     // önçarpımlı: ışıyan ve örten parça tek çağrıda
}`;

const LIT = /* glsl */`
uniform vec3 uAmb, uSunC, uSunDir;
vec3 lit(vec3 col, vec3 n, float metal, vec3 view) {
  float d = max(0.0, dot(n, uSunDir));
  vec3 h = normalize(uSunDir + view);
  return col * (uAmb * (0.8 + 0.2 * n.y) + uSunC * (d + 0.13)) + metal * uSunC * pow(max(0.0, dot(n, h)), 28.0) * 1.6;
}`;
const DEBRIS_V = /* glsl */`
attribute vec4 p0, v0, c0, s0, r0;       // konum+doğum · hız+ömür · renk+metal · ölçek+zemin · dönme ekseni+hız (eksi hız = mancınık taşı, sekmez)
uniform float uTime;
varying vec3 vCol, vN, vV; varying float vM;${FOG_V}
vec3 spin(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  float age = uTime - p0.w, k = age / v0.w, g = ${G.toFixed(1)};
  if (k < 0.0 || k >= 1.0) { ${DEAD} }
  float t1 = (v0.y + sqrt(max(0.0, v0.y * v0.y + 2.0 * g * (p0.y - s0.w)))) / g;
  float t = min(age, t1), up = 0.3 * (g * t1 - v0.y), t2 = 2.0 * up / g, u = clamp(age - t1, 0.0, t2);   // bir kez sek, sonra yerde kal
  vec3 p = p0.xyz + v0.xyz * t; p.y -= 0.5 * g * t * t;
  if (age > t1) { p.xz += v0.xz * 0.4 * u; p.y = s0.w + up * u - 0.5 * g * u * u; }
  float a = (t - t1 + (u - t2) * 0.7) * abs(r0.w), yaw = p0.x * 7.0;                                     // durduğunda açı 0: parça yere yatık kalır
  float shrink = r0.w < 0.0 ? 1.0 : 1.0 - smoothstep(0.8, 1.0, k);
  const vec3 Y = vec3(0.0, 1.0, 0.0);
  shrink *= smoothstep(0.3, 1.1, distance(cameraPosition, p));     // göze giren parça ekranı kapatmasın
  vec3 q = spin(spin(position * s0.xyz * shrink, r0.xyz, a), Y, yaw);
  p += q;
  vN = spin(spin(normalize(normal / s0.xyz), r0.xyz, a), Y, yaw);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  ${FOG_VM}
  vCol = c0.rgb; vM = c0.a; vV = normalize(cameraPosition - p);
}`;
const DEBRIS_F = /* glsl */`
varying vec3 vCol, vN, vV; varying float vM;
${LIT}
${FOG_F}
void main() { gl_FragColor = vec4(fogged(lit(vCol, normalize(vN), vM, vV)), 1.0); }`;

const ARROW_V = /* glsl */`
attribute vec4 a0, a1, a2;               // başlangıç+kalkış anı · varış+uçuş süresi · kavis, toplam ömür, ateşli, tohum
attribute vec4 tint;                     // renk + 1: uç
uniform float uTime;
varying vec3 vCol, vN, vV; varying float vM, vGlow;${FOG_V}
void main() {
  float age = uTime - a0.w;
  if (age < 0.0 || age >= a2.y) { ${DEAD} }
  float k = min(age / a1.w, 1.0), rest = max(0.0, age - a1.w);
  vec3 p = mix(a0.xyz, a1.xyz, k); p.y += a2.x * 4.0 * k * (1.0 - k);
  vec3 z = a1.xyz - a0.xyz; z.y += a2.x * 4.0 * (1.0 - 2.0 * k);
  z = normalize(z);
  vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), z) + vec3(1e-4, 0.0, 0.0));
  vec3 y = cross(z, x);
  z = normalize(z + x * sin(rest * 55.0 + a2.w) * 0.09 * exp(-rest * 7.0) * step(0.0001, rest));   // saplanınca titrer
  p.y -= smoothstep(a2.y - 1.5, a2.y, age) * 0.5 * step(0.0001, rest);                               // ömrü bitince toprağa gömülür
  vec4 c = viewMatrix * vec4(p, 1.0);
  float wide = clamp(-c.z * 0.085, 1.0, 5.0);                                                        // uzakta tek pikselin altına inmesin
  p += x * position.x * wide + y * position.y * wide + z * position.z * (0.4 + 0.4 * min(wide, 2.0));
  vN = x * normal.x + y * normal.y + z * normal.z;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  ${FOG_VM}
  vCol = tint.rgb; vM = tint.a; vV = normalize(cameraPosition - p);
  vGlow = a2.z * step(-0.12, position.z) * (1.0 - smoothstep(2.0, 5.0, rest));
}`;
const ARROW_F = /* glsl */`
varying vec3 vCol, vN, vV; varying float vM, vGlow;
${LIT}
${FOG_F}
void main() {
  vec3 n = normalize(gl_FrontFacing ? vN : -vN);
  gl_FragColor = vec4(fogged(lit(vCol, n, vM, vV) + vec3(5.0, 1.7, 0.25) * vGlow), 1.0);
}`;

const TEXT_V = /* glsl */`
attribute vec4 a0, a1, a2; attribute vec2 a3;   // konum+doğum · x, en, u, v (em) · renk+boy · ömür, yana kayma
uniform float uTime;
varying vec2 vUv; varying vec4 vCol;
void main() {
  float age = uTime - a0.w, k = age / a3.x;
  if (k < 0.0 || k >= 1.0) { ${DEAD} }
  vec4 mv = viewMatrix * vec4(a0.xyz, 1.0);
  float d = max(-mv.z, 0.5);
  float pop = k < 0.09 ? mix(0.4, 1.35, k / 0.09) : mix(1.35, 1.0, smoothstep(0.09, 0.22, k));
  float s = a2.w * pop * (0.06 + 0.055 * min(d, 30.0)), up = 1.0 - (1.0 - k) * (1.0 - k);
  mv.xy += vec2(a3.y * up + (a1.x + position.x * a1.y) * s, up * (0.35 + 0.05 * d) + position.y * s * 1.25);
  gl_Position = projectionMatrix * mv;
  vUv = vec2(a1.z + (position.x + 0.5) * a1.y, a1.w + (position.y + 0.5) * 1.25) * vec2(EM_U, EM_V);
  vCol = vec4(a2.rgb, 1.0 - smoothstep(0.62, 1.0, k));
}`;
const TEXT_F = /* glsl */`
uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb * t.r * 1.15 * a, a);
}`;
const RIB_V = 'attribute vec4 tint; varying vec4 vCol; varying float vD; void main() { vec4 mv = viewMatrix * vec4(position, 1.0); vD = -mv.z; vCol = tint; gl_Position = projectionMatrix * mv; }';
const RIB_F = 'uniform float uDim; varying vec4 vCol; varying float vD; void main() { gl_FragColor = vCol * uDim * exp(-0.012 * vD); }';

// ---------------------------------------------------------------- durum

const U = {                                 // bütün malzemelerin ortak değerleri
  uTime: { value: 0 }, uAmb: { value: new THREE.Color(0.35, 0.38, 0.42) }, uSunC: { value: new THREE.Color(1, 0.95, 0.85) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunV: { value: new THREE.Vector3(0, 1, 0) },
  uDim: { value: 1 },                       // gece iz ve dalga göz almasın
};
let ctx = null, parts, debris, arrows, text, ribbon, viewmodel = null, blurOn = false;
let baseGeos = [], textures = [], hemis = [], offs = [];
let dust = DUST.spring, blade = BLADE.spring;
const ARROWS = 220, stuckTo = new Array(ARROWS).fill(null);   // okun saplandığı (saplanacağı) yapının kimliği
let structs = null;
let budMelee = 0, budDust = 0, budDeath = 0; // paket başına efekt bütçesi
// Ondalıklı değerler tek nesnenin alanlarında: modül değişkeni olsalar her yazış bellek ayırırdı
const J = {
  T: 0, t0: 0,                              // efekt saati (sn): maç boyunca sürer, yeniden girişte sıfırlanmaz
  dens: 1,                                  // kaliteye göre parça yoğunluğu
  heroX: 0, heroZ: 0,                       // komutanın sunucudaki yeri (m)
  hitAt: -1, hitN: 0,                       // son vuruşumuzun anı ve o savuruşta kaç kişiye değdiği
  trauma: 0, rum: 0, rumFall: 0, rumAmp: 0,  // kısa sarsıntı · gümbürtünün gücü, saniyede sönüşü, yumuşatılmış hali
  blokN: 0, blokX: 0.1, blokZ: 0.1,         // kalkan duvarında kalacak ok (olay: arrowBlock, ardından proj)
  hurt: 0, fovRun: 0, fovDash: 0, dashUntil: 0, dashX: 0, dashZ: 0, dashAcc: 0, hoofAcc: 0, trailAcc: 0,
  gec: 0,                                   // sıradaki parçalar bu kadar sonra doğar (sn)
  adimN: 0, adimTavan: 30, adimUzak: 25, adimAn: -9.5, adimPay: 0.9,          // bu karede işlenen adım, kademenin tavanı ve uzaklığı · atın son adımı (sn) · parça payı
};
const sag = { x: 0, v: 0 }, kickP = { x: 0, v: 0 }, kickY = { x: 0, v: 0 }, kickR = { x: 0, v: 0 }, kickF = { x: 0, v: 0 };

const flying = new Pool(128, { x0: 1, y0: 1, z0: 1, x1: 1, y1: 1, z1: 1, arc: 1, kind: 1, on: 1 });   // kind 0 ok, 1 ateş, 2 taş · on 0 birim, 1 yapı, 2 yer, 3 komutanımız
const fires = new Pool(20, { x: 1, y: 1, z: 1, r: 1, h: 1, fire: 1, acc: 1, acc2: 1 });

const height = (x, z) => (ctx.ground ? ctx.ground.height(x, z) : 0);
const away = (x, z) => hypot(x - ctx.camera.position.x, z - ctx.camera.position.z);
/** Uzaklığa ve kaliteye göre parça sayısı */
const many = (n, d) => Math.max(1, Math.round(n * J.dens * (d < 18 ? 1 : d < 40 ? 0.6 : 0.3)));

// ---------------------------------------------------------------- üreticiler (hiçbiri bellek ayırmaz)

// Konum, hız ve ölçü yazmaçları: put → go → part. On küsur ondalıklı argüman geçirmek her çağrıda çöp üretirdi.
const q = new Float64Array(9);
const put = (x, y, z) => { q[0] = x; q[1] = y; q[2] = z; };
const go = (x, y, z) => { q[3] = x; q[4] = y; q[5] = z; };
const dim = (x, y, z) => { q[6] = x; q[7] = y; q[8] = z; };

function part(P, size) {
  const life = P.life + rnd() * P.lifeVar, t = J.T + J.gec, i = parts.at(t + life), a = parts.a, k = size * (P.lifeVar ? 0.75 + rnd() * 0.5 : 1);
  a[i] = q[0]; a[i + 1] = q[1]; a[i + 2] = q[2]; a[i + 3] = t;
  a[i + 4] = q[3]; a[i + 5] = q[4]; a[i + 6] = q[5]; a[i + 7] = life;
  a[i + 8] = P.c0[0]; a[i + 9] = P.c0[1]; a[i + 10] = P.c0[2]; a[i + 11] = P.alpha;
  a[i + 12] = P.c1[0]; a[i + 13] = P.c1[1]; a[i + 14] = P.c1[2]; a[i + 15] = P.add;
  a[i + 16] = P.s0 * k; a[i + 17] = P.s1 * k; a[i + 18] = P.tile === T_FLAME ? spread(0.35) : rnd() * 6.283; a[i + 19] = spread(P.turn);
  a[i + 20] = P.tile === T_PUFF && rnd() < 0.5 ? T_PUFF2 : P.tile; a[i + 21] = P.drag; a[i + 22] = P.grav; a[i + 23] = P.stretch;
}

function chunk(life, floor, col, metal, turn) {
  const t = J.T + J.gec, i = debris.at(t + life), a = debris.a;
  const ax = spread(1), ay = spread(1), az = spread(1), l = hypot(ax, ay, az) || 1, tone = 0.75 + rnd() * 0.5;
  a[i] = q[0]; a[i + 1] = q[1]; a[i + 2] = q[2]; a[i + 3] = t;
  a[i + 4] = q[3]; a[i + 5] = q[4]; a[i + 6] = q[5]; a[i + 7] = life;
  a[i + 8] = col[0] * tone; a[i + 9] = col[1] * tone; a[i + 10] = col[2] * tone; a[i + 11] = metal;
  a[i + 12] = q[6]; a[i + 13] = q[7]; a[i + 14] = q[8]; a[i + 15] = floor;
  a[i + 16] = ax / l; a[i + 17] = ay / l; a[i + 18] = az / l; a[i + 19] = turn;
}

/** (dx, dy, dz) yönüne koni halinde kıvılcım */
function sparks(P, x, y, z, dx, dy, dz, n, power) {
  for (let i = 0; i < n; i++) {
    const v = power * (0.35 + rnd() * 0.9);
    put(x + spread(0.04), y + spread(0.04), z + spread(0.04));
    go((dx + spread(0.75)) * v, (dy + spread(0.6) + 0.25) * v, (dz + spread(0.75)) * v);
    part(P, 1);
  }
}

/** Bir an süren parlama + yıldız */
function flash(x, y, z, size) {
  put(x, y, z); go(0, 0, 0);
  part(K.glow, size); part(K.star, size);
}

/** Dışa açılan toz öbeği; r: yayılma hızı */
function puffs(P, x, y, z, n, r, up, size) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), v = r * (0.4 + rnd() * 0.8);
    put(x + c * r * 0.15, y + rnd() * size * 0.14, z + s * r * 0.15); go(c * v, up * (0.4 + rnd()), s * v);
    part(P, size);
  }
}

/** Zırh parçası / küçük kırıntı */
function chips(x, y, z, dx, dz, n, col, metal, size, power) {
  const fl = height(x + dx * 0.6, z + dz * 0.6) + 0.02;
  for (let i = 0; i < n; i++) {
    const s = size * (0.5 + rnd());
    put(x, y, z); go((dx + spread(0.8)) * power, 1.2 + rnd() * 2.2, (dz + spread(0.8)) * power); dim(s, s * (0.18 + rnd() * 0.3), s * (0.5 + rnd() * 0.6));
    chunk(1.6 + rnd() * 1.4, fl, col, metal, 9 + rnd() * 14);
  }
}

function flame(size, up) {                  // konum put ile verilir
  go(spread(0.25), up * (0.6 + rnd() * 0.7), spread(0.25));
  part(K.flame, size);
}

function burn(x, y, z, r, h, fire, life) {
  const i = fires.spawn(life);
  fires.x[i] = x; fires.y[i] = y; fires.z[i] = z; fires.r[i] = r; fires.h[i] = h; fires.fire[i] = fire; fires.acc[i] = fires.acc2[i] = 0;
}

// ---- Yüzen yazı ----
const GLYPHS = '0123456789+AY', EM = 56, SHEET_W = 1024, SHEET_H = 80;
const gu = new Float32Array(GLYPHS.length), gw = new Float32Array(GLYPHS.length);   // atlastaki yer ve en (em)
const seq = new Uint8Array(16);
let seqN = 0;
function pushInt(n) {
  n = Math.min(99999, Math.max(0, Math.round(n)));
  let div = 1;
  while (n / div >= 10) div *= 10;
  for (; div >= 1; div /= 10) seq[seqN++] = Math.floor(n / div) % 10;
}
function writeText(x, y, z, size, col, life, sway) {
  let w = 0;
  for (let i = 0; i < seqN; i++) w += gw[seq[i]] * 0.86;
  let at = -w / 2;
  for (let i = 0; i < seqN; i++) {
    const g = seq[i], gW = gw[g], o = text.at(J.T + life), a = text.a;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = J.T;
    a[o + 4] = at + gW * 0.43; a[o + 5] = gW; a[o + 6] = gu[g]; a[o + 7] = 0.09;
    a[o + 8] = col[0]; a[o + 9] = col[1]; a[o + 10] = col[2]; a[o + 11] = size;
    a[o + 12] = life; a[o + 13] = sway;
    at += gW * 0.86;
  }
  seqN = 0;
}

// ---------------------------------------------------------------- vfx.js'in kapısı (docs/YETENEK_SOZLESMESI.md §8)
// Sayılar (n) burada kaliteye ve uzaklığa göre azalır: çağıran tam sayıyı verir. Modül kurulmadan ya da kuşbakışında çağrı boşa gider.

const live = () => parts && fp.mode !== MODE.RTS;

/** Kısa, sert sarsıntı: 0..1, birikir (tavan 0,85) */
/** Vuruşun ağırlığı: sahne kısa bir an donar (hareketi azalt açıkken donmaz) */
export function fxStop(sec) { if (live() && !calm?.matches) stop(sec); }
export function fxShake(k) { if (live()) shake(k); }

/** Derin, yavaş gümbürtü: güç 0..1, sn boyunca söner. Süren daha güçlüyse ona dokunmaz. Yalnız kamerayı oynatır, nişan yerinde kalır */
export function fxRumble(k, sec) {
  if (!live() || k <= J.rum) return;
  J.rum = Math.min(1, k); J.rumFall = J.rum / Math.max(0.1, sec);
}

/** Kamera tepmesi: pitch rad/sn (+ yukarı), fov derece/sn (+ genişler); yay kendi yerine döner */
export function fxKick(pitch, fov) {
  if (!live()) return;
  kickP.v += pitch; kickF.v += fov;
}

/** Darbenin ağırlığı, 0..1: gövde bir an çöker, bakış öne düşer, yay kaldırır. Yönü hep aynı: titreşim değil, tek hareket */
export function fxSlam(k) {
  if (!live()) return;
  sag.v -= 3.2 * k; kickP.v -= 0.55 * k;
}

/** Yerden sökülen ot ve toprak: halkanın (ring, m) çevresinden dışa (out) ve yukarı (up), m/sn. Karda kar topağı */
export function fxBlades(x, z, ring, out, up, n) {
  if (!live()) return;
  const d = away(x, z);
  if (d > FAR) return;
  const m = many(n, d), snow = fp.env.snow > 0.4;
  for (let i = 0; i < m; i++) {
    const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), r = ring * (0.6 + rnd() * 0.6), v = out * (0.35 + rnd() * 0.9), px = x + c * r, pz = z + s * r, g = height(px, pz), clod = rnd() < (snow ? 0.7 : 0.38);
    put(px, g + 0.06, pz); go(c * v + spread(0.5), up * (0.4 + rnd() * 0.9), s * v + spread(0.5));
    if (clod) { const b = 0.012 + rnd() * rnd() * 0.045; dim(b, b * (0.6 + rnd() * 0.4), b * (0.8 + rnd() * 0.5)); } else dim(0.004 + rnd() * 0.003, 0.002, 0.045 + rnd() * 0.06);
    chunk(1.3 + rnd() * 1.1, g + 0.015, clod ? (snow ? C.snow : C.soil) : blade, 0, 8 + rnd() * 12);
  }
}

/** Yanan yerden kalkıp savrulan korlar */
export function fxEmbers(x, z, ring, up, n) {
  if (!live()) return;
  const d = away(x, z);
  if (d > FAR) return;
  for (let i = many(n, d); i > 0; i--) {
    const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), r = ring * (0.7 + rnd() * 0.5), px = x + c * r, pz = z + s * r;
    put(px, height(px, pz) + 0.1 + rnd() * 0.5, pz); go(c * 0.5 + spread(0.7) + 0.3, up * (0.35 + rnd() * 0.9), s * 0.5 + spread(0.7));
    part(K.ember, 0.9);
  }
}

/** kind: 'spark' | 'steel'; (dx, dy, dz) yönüne koni, power m/sn */
export function fxSparks(kind, x, y, z, dx, dy, dz, n, power) {
  if (!live()) return;
  const d = away(x, z);
  if (d <= FAR) sparks(kind === 'steel' ? K.steel : K.spark, x, y, z, dx, dy, dz, many(n, d), power);
}

/** Gövdeyi saran, yavaşça yükselen altın zerreler */
export function fxMotes(x, y, z, r, n) {
  if (live() && away(x, z) <= FAR) motes(x, y, z, r, many(n, away(x, z)));
}

/** kind: 'dust' (mevsimin toprağı) | 'frost'; r: yayılma hızı m/sn */
export function fxPuffs(kind, x, y, z, n, r, up, size) {
  if (!live()) return;
  const d = away(x, z);
  if (d <= FAR) puffs(kind === 'frost' ? K.frost : K.dust, x, y, z, many(n, d), r, up, size);
}

/** Sıçrayan toprak parçası */
export function fxChips(x, y, z, dx, dz, n, size, power) {
  if (!live()) return;
  const d = away(x, z);
  if (d <= FAR) chips(x, y, z, dx, dz, many(n, d), C.soil, 0, size, power);
}

// ---------------------------------------------------------------- ayak basışı (çağıran: units.js → ctx.vfx.adim)

/** Atın son nalı ne zaman bastı: bildirim geliyorsa paketteki nal tozu susar, iki kez kalkmaz */
const nalli = (t) => t === 'knight' || t === 'commander';

/**
 * r: birim kaydı · ayak: 0 sol, 1 sağ · guc 0..1 (1 = fren). Kuru toprakta toz, otta kopan çim, ıslakta çamur ve su damlası, karda kar tozu.
 * Kare başına tavan var: doldukça uzaktaki düşer, dibimizdeki her zaman çizilir.
 */
export function fxAdim(r, ayak, guc) {
  if (!live() || J.adimTavan === 0 || guc <= 0) return;
  const at = nalli(r.kind), kurt = r.kind === 'wolf' || r.kind === 'wolf_alpha', x0 = r.x, z0 = r.z, d = away(x0, z0);
  if (at) J.adimAn = J.T;
  if (d > (at ? J.adimUzak * 1.4 : J.adimUzak)) return;
  const dolu = J.adimN / J.adimTavan;
  if (dolu >= 1.6 || (dolu >= 1 && d > 8) || (dolu > 0.5 && d > 16)) return;
  J.adimN++;
  const S = Math.sin(r.yaw), Co = Math.cos(r.yaw), yan = (ayak ? 1 : -1) * (at ? 0.13 : kurt ? 0.08 : 0.075), hz = r.speed, fren = guc > 0.96 && (r.clip === 'stop' || (!at && r.clip !== 'start')), kalk = r.clip === 'start', ileri = at ? 0.25 : Math.min(0.2, hz * 0.05) + (fren ? 0.1 : 0);
  const x = x0 - S * ileri + Co * yan, z = z0 - Co * ileri - S * yan, y = r.y, iri = at ? 1.9 : kurt ? 0.8 : r.kind === 'paladin' ? 1.2 : 1;
  const kar = fp.env.snow > 0.4 || ctx.season === 'winter', islak = !kar && fp.env.wet > 0.4, ciplak = !kar && noise2(x * 0.16, z * 0.16) > (ctx.season === 'spring' ? 0.66 : 0.52);      // çıplak toprak: audio.js → surface ile aynı yer
  const vx = r.vx, vz = r.vz, pay = J.adimPay * (d < 9 ? 1 : d < 17 ? 0.65 : 0.4);
  if (at && fren) { kayma(r, x, y, z, pay, kar, islak); return; }
  // Toz: koşarken geriye kalır, frende ayağın önüne yığılır
  let n = islak ? 0 : fren ? 3 : kalk ? 2 : guc > 0.55 ? 1 + (rnd() < pay * 0.7 ? 1 : 0) : rnd() < guc * 1.3 ? 1 : 0;
  if (n > 1 && pay < 0.5) n = 1;
  const boy = iri * (0.55 + 0.6 * guc) * (kar ? 1.1 : ciplak ? 1.05 : 0.8), it = fren ? 0.42 : kalk ? -0.3 : -0.06;
  const ust = ciplak || kar ? 0.04 : 0.13;                          // otun içinde kalmasın: toz yaprakların arasından çıkar
  for (; n > 0; n--) {
    put(x + spread(0.05), y + ust, z + spread(0.05)); go(vx * it + spread(0.35), (0.3 + rnd() * 0.55) * (0.5 + 0.5 * iri) * (0.5 + guc), vz * it + spread(0.35));
    part(K.adim, boy);
  }
  // Koşan sıranın ardında asılı kalan alçak bulut
  if (!islak && guc > 0.5 && rnd() < pay * (at ? 0.6 : fren ? 0.6 : 0.3) * (ciplak || kar ? 1.3 : 0.9)) {
    put(x + spread(0.12), y + 0.12 + ust, z + spread(0.12)); go(vx * 0.1 + fp.env.wind * 0.3, 0.14 + rnd() * 0.16, vz * 0.1);
    part(K.bulut, iri * (0.6 + 0.4 * guc));
  }
  if (islak) {                                                  // ıslakta toz kalkmaz: su sıçrar
    for (let i = (1 + guc * 3) * pay * (at ? 1.8 : 1) + rnd() | 0; i > 0; i--) { put(x + spread(0.05), y + 0.03, z + spread(0.05)); go(vx * 0.15 + spread(0.7), (0.7 + rnd() * 1.1) * (0.5 + guc * 0.6), vz * 0.15 + spread(0.7)); part(K.damla, iri > 1.5 ? 1.5 : 1); }
  }
  // Tabandan kopan parça: koşuda geriye, frende öne savrulur
  let k = (at ? 1.9 : kurt ? 0.4 : kalk || fren ? 1.5 : 0.75) * guc * guc * pay * (islak ? 1.3 : 1) + rnd() | 0;
  for (; k > 0; k--) {
    const ot = !kar && !ciplak && !at ? rnd() < 0.75 : !kar && !ciplak && rnd() < 0.4, g = fren ? 0.3 : -0.16 - rnd() * 0.12;
    put(x + spread(0.04), y + 0.03, z + spread(0.04)); go(vx * g + spread(0.6), (1 + rnd() * 1.3) * (at ? 1.5 : 1), vz * g + spread(0.6));
    if (ot) dim(0.004, 0.002, 0.026 + rnd() * 0.036); else { const b = (0.009 + rnd() * rnd() * 0.02) * (at ? 1.7 : 1); dim(b, b * 0.6, b * (0.8 + rnd() * 0.5)); }
    chunk(0.9 + rnd() * 0.8, y + 0.012, ot ? blade : kar ? C.snow : islak ? C.mud : C.soil, 0, 9 + rnd() * 12);
  }
}

/** Atın freni: arka toynaklar 0,75 m kayar. Toz ve kopan toprak iz boyunca, kayış ilerledikçe doğar */
const KAYMA = 0.75, KAYMA_SN = 0.24, C_KAR = C.snow, C_CAMUR = C.mud, C_TOPRAK = C.soil;
function kayma(r, x, y, z, pay, kar, islak) {
  const hz = hypot(r.vx, r.vz), S = hz > 0.4 ? r.vx / hz : -Math.sin(r.yaw), C = hz > 0.4 ? r.vz / hz : -Math.cos(r.yaw), n = Math.max(2, Math.round(7 * pay)), x0 = x - S * 0.75, z0 = z - C * 0.75;      // arka toynak gövdenin gerisinde basar
  for (let i = 0; i < n; i++) {
    const k = (i + rnd() * 0.6) / n, px = x0 + S * KAYMA * k, pz = z0 + C * KAYMA * k, g = (1 - 0.6 * k) * 2.1;
    J.gec = k * KAYMA_SN;
    if (!islak) {
      put(px + spread(0.05), y + 0.08, pz + spread(0.05)); go(S * g + spread(0.4), 0.3 + rnd() * 0.5, C * g + spread(0.4)); part(K.adim, 1.5 + 0.5 * k);
      if (i % 3 === 0) { put(px, y + 0.18, pz); go(S * g * 0.35, 0.18, C * g * 0.35); part(K.bulut, 1.5); }
    } else for (let j = 0; j < 2; j++) { put(px, y + 0.04, pz); go(S * g + spread(0.8), 0.8 + rnd() * 1.2, C * g + spread(0.8)); part(K.damla, 1.6); }
    for (let j = rnd() < 0.6 * pay ? 2 : 1; j > 0; j--) {       // toynağın önünde sürülen toprak öne ve yana saçılır
      const b = 0.012 + rnd() * rnd() * 0.034;
      put(px + spread(0.06), y + 0.04, pz + spread(0.06)); go(S * g * (0.7 + rnd() * 0.6) + spread(0.9), 0.9 + rnd() * 1.5, C * g * (0.7 + rnd() * 0.6) + spread(0.9)); dim(b, b * 0.6, b * (0.9 + rnd() * 0.6));
      chunk(1.1 + rnd() * 0.9, y + 0.012, kar ? C_KAR : islak ? C_CAMUR : C_TOPRAK, 0, 9 + rnd() * 12);
    }
  }
  J.gec = 0;
}

// ---------------------------------------------------------------- askerin askere darbesi

const CELIK = 0, KALKAN = 1, ET = 2, YAPI = 3, GUC = { soldier: 1, archer: 0.8, paladin: 1.4, knight: 1.6, commander: 1.7, wolf: 0.8, wolf_alpha: 1.2 }, yakinlar = [];

/** Neye vuruldu: olay kurbanı bildirmiyorsa vuruşun düştüğü yerdeki asker */
function neye(ev, x, z) {
  const U = ctx.units;
  let r = ev.v != null ? U?.get?.(ev.v) : null;
  if (!r && U?.near) { let en = 0.55; for (let i = U.near(x, z, 0.7, yakinlar) - 1; i >= 0; i--) { const q0 = yakinlar[i], dx = q0.x - x, dz = q0.z - z, m = dx * dx + dz * dz; if (q0.id !== ev.a && m < en) { en = m; r = q0; } yakinlar[i] = null; } }
  return r ? maddesi(r.kind) : ev.v != null || !U?.near ? CELIK : YAPI;
}
function maddesi(tur) {
  const z = rnd();
  return tur === 'soldier' ? (z < 0.6 ? KALKAN : z < 0.8 ? CELIK : ET) : tur === 'paladin' ? (z < 0.5 ? KALKAN : CELIK) : tur === 'knight' || tur === 'commander' ? (z < 0.8 ? CELIK : ET) : ET;
}

/** (x, y, z) darbe yeri · (nx, nz) kurbandan vurana · g darbenin ağırlığı. Kan burada değil, gore.js'te */
const N = { x: 0.1, z: 0.1 };
function darbe(madde, x, y, z, g, d) {
  const nx = N.x, nz = N.z, yan = rnd() < 0.5 ? 1 : -1, sx = -nz * yan, sz = nx * yan;            // kıvılcım namlunun kaydığı yana sıçrar
  if (madde === CELIK) {
    sparks(K.steel, x, y, z, sx * 0.75 + nx * 0.35, 0.35, sz * 0.75 + nz * 0.35, many(5 + 5 * g, d), 2.6 + 1.5 * g);
    put(x, y, z); go(0, 0, 0); part(K.carpis, 0.2 + 0.08 * g);
    if (rnd() < 0.3 * g) chips(x, y, z, sx, sz, 1, C.armor, 0.35, 0.013 * g, 1.3);
  } else if (madde === KALKAN) {
    puffs(K.kalkan, x, y, z, many(1.4 + g, d), 0.8 * g, 0.25, 0.75 + 0.35 * g);
    if (rnd() < 0.55) sparks(K.spark, x, y, z, sx * 0.7 + nx * 0.4, 0.3, sz * 0.7 + nz * 0.4, many(2 + 2 * g, d), 2.2 + g);
    if (rnd() < 0.45 * g) chips(x, y, z, nx, nz, many(1 + g * 0.7, d), C.wood, 0, 0.017 * g, 1.2);
  } else if (madde === ET) {
    puffs(K.kumas, x, y, z, many(1 + g * 0.6, d), 0.55 * g, 0.2, 0.7 + 0.3 * g);
    if (rnd() < 0.3 * g) chips(x, y, z, -nx, -nz, 1, C.cloth, 0, 0.02, 1);
  } else {
    puffs(K.stone, x, y, z, many(1 + g, d), 0.6, 0.25, 0.5 + 0.2 * g);
    sparks(K.spark, x, y, z, nx, 0.4, nz, many(2 + g, d), 2.4);
    if (rnd() < 0.5) chips(x, y, z, nx, nz, many(1.5, d), C.stone, 0, 0.026, 1.4);
  }
  // Ağır vuruş ayağın altındaki toprağı da kaldırır; dibimizde olursa gövdede duyulur (sarsıntı birikmez)
  if (g > 1.3 && madde !== YAPI) { puffs(K.adim, x - nx * 0.2, height(x, z) + 0.05, z - nz * 0.2, many(3, d), 1.1, 0.3, 1.5); }
  if (d < 4.5 && g > 1.2 && J.trauma < 0.14) J.trauma = Math.min(0.16, J.trauma + 0.09 * (1 - d / 4.5) * g);
}

// ---------------------------------------------------------------- savaş olayları (istemci öngörüsü)

/** Kamera sarsıntısı: 0..1 birikir, karesiyle uygulanır, kendi kendine söner */
const shake = (v) => { J.trauma = Math.min(0.85, J.trauma + v); };
const stop = (sec) => { if (sec > fp.hitStop) fp.hitStop = sec; };

function onHit(h) {
  if (fp.mode === MODE.RTS) return;
  if (J.T - J.hitAt > 0.12) { J.hitAt = J.T; J.hitN = 0; }
  const nth = J.hitN++, few = nth ? 0.5 : 1;                 // tek savuruş çok kişiye değerse sarsıntı ve parça katlanmasın
  const p = fp.p, d = hypot(h.x - p.x, h.z - p.z) || 1;
  const nx = (p.x - h.x) / d, nz = (p.z - h.z) / d;         // hedeften bize
  const big = h.heavy || fp.c.swing === 3;
  // Vuruş noktası hedefin bize bakan yüzü
  const x = h.x + nx * 0.22, z = h.z + nz * 0.22, y = Number.isFinite(h.y) && h.y ? h.y : height(h.x, h.z) + 0.8;
  if (h.kind === 'u') {
    const kim = ctx.units?.get?.(h.id), et = kim && maddesi(kim.kind) === ET;        // zırhsız gövdeden az kıvılcım, kumaş tozu çıkar
    sparks(K.spark, x, y, z, nx * 0.6, 0.3, nz * 0.6, many((big ? 20 : 11) * few * (et ? 0.35 : 1), 0), big ? 5.5 : 4);
    if (et) puffs(K.kumas, x, y, z, many(2, 0), 0.6, 0.2, 1.1);
    flash(x, y, z, (big ? 0.34 : 0.2) * (nth ? 0.7 : 1));
    chips(x, y, z, -nx, -nz, many((h.kill ? 8 : big ? 5 : 3) * few, 0), C.armor, 1, 0.032, 1.6);
    puffs(K.dust, x, y - 0.35, z, many(h.kill ? 5 : 2, 0), 0.7, 0.4, 0.75);
  } else {
    const wood = h.kind === 'd';
    sparks(K.spark, x, y, z, nx, 0.4, nz, many(8, 0), 4);
    chips(x, y, z, nx, nz, many(big ? 9 : 5, 0), wood ? C.wood : C.stone, 0, 0.07, 1.8);
    puffs(K.stone, x, y, z, many(3, 0), 0.8, 0.3, 0.85);
  }
  if (h.dmg > 0) {
    pushInt(h.dmg);
    writeText(x + spread(0.12), y + 0.35, z + spread(0.12), h.kill ? 1.35 : big ? 1.2 : 0.95, h.kill ? TXT.kill : big ? TXT.heavy : TXT.hit, h.kill ? 1.1 : 0.85, spread(0.25));
  }
  stop(h.heavy ? 0.08 : 0.045);
  if (nth) { shake(0.03); return; }
  shake(h.heavy ? 0.34 : h.kill ? 0.26 : 0.17);
  // Darbe yönü: savuruşun gittiği tarafa küçük bir çekiliş (1 dürtüş, 2 sağa, 3 sola, 4 dürtüş)
  const s = fp.c.swing;
  kickY.v += s === 2 ? -0.38 : s === 3 ? 0.5 : 0;
  kickP.v -= h.heavy ? 0.85 : 0.32;
}

function onHurt(h) {
  if (fp.mode === MODE.RTS) return;
  const share = clamp01((h.dmg || 10) / (fp.p.maxHp || 300));
  // Kalabalıkta art arda gelen küçük darbeler ekranı kızıla boğmasın, kamerayı durmadan sallamasın
  J.hurt = Math.min(1, Math.max(J.hurt, 0.34 + share * 5) + 0.05);
  shake(Math.max(0.03, 0.3 + share * 1.6 - J.trauma));
  // Kafa darbenin geldiği yönün tersine itilir (dir: saldırganın yönü)
  const l = hypot(h.dirX || 0, h.dirZ || 0) || 1, dx = (h.dirX || 0) / l, dz = (h.dirZ || 0) / l;
  const s = Math.sin(fp.p.yaw), c = Math.cos(fp.p.yaw), front = -dx * s - dz * c, right = dx * c - dz * s;
  const k = 0.7 + share * 3;
  kickP.v += front * 0.7 * k; kickR.v += right * 0.9 * k; kickY.v += right * 0.5 * k;
}

/** Olay konum taşımıyorsa kalkanın önü */
const S = { x: 0, y: 0, z: 0 };
function shieldSpot(e) {
  const p = fp.p, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  if (e && Number.isFinite(e.x) && Number.isFinite(e.z)) {
    const dx = e.x - p.x, dz = e.z - p.z, d = hypot(dx, dz) || 1, r = Math.min(d, 0.85);
    S.x = p.x + dx / d * r; S.z = p.z + dz / d * r;
    if (d < 0.3) { S.x = p.x + fx * 0.85; S.z = p.z + fz * 0.85; }
  } else { S.x = p.x + fx * 0.85; S.z = p.z + fz * 0.85; }
  S.y = p.y + p.eye - 0.08;                                 // kalkanın üst kenarı: altı görünüm modelinin arkasında kalır
}

function onBlock(e) {
  if (fp.mode === MODE.RTS) return;
  shieldSpot(e);
  const nx = S.x - fp.p.x, nz = S.z - fp.p.z;
  sparks(K.spark, S.x, S.y, S.z, nx, 0.35, nz, many(14, 0), 3.6);
  flash(S.x, S.y, S.z, 0.22);
  shake(0.2);
  kickP.v += 0.32;
}

function onParry(e) {
  if (fp.mode === MODE.RTS) return;
  shieldSpot(e);
  const nx = S.x - fp.p.x, nz = S.z - fp.p.z;
  sparks(K.steel, S.x, S.y, S.z, nx, 0.4, nz, many(34, 0), 6.5);
  put(S.x, S.y, S.z); go(0, 0, 0);
  part(K.parryGlow, 0.3); part(K.parryStar, 0.3); part(K.ring, 1);
  stop(0.11);
  shake(0.32);
  kickF.v -= calm?.matches ? 25 : 90;                       // görüş bir an daralıp açılır
}

function onAbility(a) {
  if (a.id === 'breach') startDash(-Math.sin(fp.p.yaw), -Math.cos(fp.p.yaw));
}

/** Sunucu yarmayı reddetti: at durdu, hız efekti de dursun */
function onDenied(_, id) { if (id === 'breach') J.dashUntil = 0; }

function onArmyOrder(o) {
  if (fp.mode === MODE.RTS) return;
  const x = Number.isFinite(o.x) ? lx2x(o.x) : fp.p.x;
  const z = Number.isFinite(o.y) ? ly2z(o.y) : fp.p.z;
  const d = away(x, z);
  if (d <= FAR) {
    const col = o.order === 'charge' ? C.flame : o.order === 'hold' ? C.steel : C.gold;
    wave(x, z, o.order === 'surround' ? 3.8 : 4.6, o.order === 'surround' ? 3.8 : 4.6, 0.75, col, 0.85);
    motes(x, height(x, z) + 0.15, z, 1.5, 16);
  }
  shake(0.14);
}

/** Yarmanın hız hissi: çizgiler, görüş açısı, bulanıklık. Tozu, izi ve sarsıntısı vfx.js'tedir */
function startDash(x, z) {
  if (J.T < J.dashUntil) return;
  const l = hypot(x, z) || 1, ab = store.config?.heroAbilities?.commander?.breach;
  J.dashX = x / l; J.dashZ = z / l;
  J.dashUntil = J.T + (ab?.speedM ? ab.rangeM / ab.speedM : 0.5) + 0.12;
}

// ---------------------------------------------------------------- sunucu olayları (yeteneklerinki vfx.js'te; burada yalnız kendi yarmamızın hızı)

/** Olay ondalıklı hesaba girmeden, tam sayıyla: kesinlikle FAR'dan uzakta mı (pay: okun uçuş boyu) */
const REACH_X = (FAR + 25) * LX | 0, REACH_Y = (FAR + 25) * LY | 0;
function tooFar(lx, ly) {
  const dx = (lx | 0) - (fp.p.x * LX | 0), dy = (ly | 0) - (fp.p.z * LY | 0);
  return dx > REACH_X || dx < -REACH_X || dy > REACH_Y || dy < -REACH_Y;
}

function onEvent(ev) {
  if (fp.mode === MODE.RTS) return;
  if ((ev.type === 'proj' || ev.type === 'melee') && tooFar(ev.x1, ev.y1)) return;
  switch (ev.type) {
    case 'proj': return launch(ev);
    case 'zoneChanged': case 'heroSpawn': case 'upgradeDone': case 'bounty': if (ev.ownerId !== store.myPlayerId) return; break;
    case 'melee': if ((ev.a === fp.heroId && ev.a != null) || budMelee <= 0) return; break;      // kendi vuruşumuz 'hit' ile gelir
    case 'block': case 'parry': case 'breach': if (ev.unitId === fp.heroId) { if (ev.type === 'breach') startDash(ev.fx / 13.5765, ev.fy / 9.6); return; } break;
  }
  if (ev.x === undefined && ev.x1 === undefined) return;
  const x = lx2x(ev.type === 'melee' ? ev.x1 : ev.x), z = ly2z(ev.type === 'melee' ? ev.y1 : ev.y), d = away(x, z);
  if (d > FAR) return;
  const y = height(x, z);
  switch (ev.type) {
    case 'melee': {
      if (d > 34 || budMelee-- <= 0) return;
      const ax = lx2x(ev.x0), az = ly2z(ev.y0), l = hypot(x - ax, z - az) || 1, nx = (ax - x) / l, nz = (az - z) / l;
      const hx = x + nx * Math.min(0.3, l * 0.4), hz = z + nz * Math.min(0.3, l * 0.4), hy = y + 0.55 + rnd() * 0.25;
      if (ev.kind === 'wolf' || ev.kind === 'wolf_alpha') puffs(K.dust, hx, hy - 0.3, hz, many(2, d), 0.6, 0.4, 0.5);
      else { N.x = nx; N.z = nz; darbe(neye(ev, x, z), hx, hy, hz, (GUC[ev.kind] || 1) * (ev.hv ? 1.25 : 1), d); }
      if (ev.hv) { flash(hx, hy, hz, 0.2); chips(hx, hy, hz, -nx, -nz, many(2, d), C.armor, 0.35, 0.02, 1.5); }
      return;
    }
    case 'death':
      if (budDeath-- <= 0) return;
      puffs(ev.cause === 'winter' ? K.frost : K.dust, x, y, z, many(5, d), 0.8, 0.35, 0.95);
      if (d < 30 && ev.o !== 'wild') chips(x, y + 0.6, z, ev.kx || spread(0.6), ev.ky || spread(0.6), many(4, d), C.armor, 1, 0.036, 1.3);
      return;
    case 'bounty':
      if (d > 30) return;
      seq[seqN++] = 10; pushInt(ev.gold); seq[seqN++] = 11;
      writeText(x, y + 1.7, z, 0.8, TXT.loot, 1.3, 0);
      return;
    case 'charge': puffs(K.dust, x, y, z, many(7, d), 1.4, 0.5, 1.1); sparks(K.spark, x, y + 0.7, z, 0, 0.5, 0, many(8, d), 4); return;
    case 'block': case 'parry':
      sparks(ev.type === 'parry' ? K.steel : K.spark, x, y + 0.9, z, spread(0.4), 0.5, spread(0.4), many(ev.type === 'parry' ? 18 : 9, d), 4);
      return;
    case 'arrowBlock': J.blokN = 1; J.blokX = x; J.blokZ = z; return;      // ok kalkan duvarında kaldı: hemen ardından gelen 'proj' oraya uçar (kıvılcımı vfx_kalkan.js)
    case 'trapSnap':
      sparks(K.spark, x, y + 0.2, z, 0, 0.8, 0, many(12, d), 3.5);
      chips(x, y + 0.1, z, 0, 0, many(6, d), C.soil, 0, 0.06, 1.6);
      puffs(K.dust, x, y, z, many(4, d), 0.9, 0.5, 0.8);
      return;
    case 'structDestroyed': collapse(x, y, z, d, DIMS[ev.code] || DIMS[3], ev.code !== 2 && ev.code !== 1, WOODEN[ev.code] ? C.wood : C.stone); return;
    case 'denDestroyed': collapse(x, y, z, d, DIMS[17], false, C.stone); motes(x, y, z, 1.4, 16); return;
    case 'zoneChanged': wave(x, z, 8, 8, 1.1, C.gold, 1); motes(x, y, z, 2.2, 26); return;
    case 'heroSpawn': wave(x, z, 3, 3, 0.8, C.gold, 1); motes(x, y, z, 0.7, 18); return;
    case 'upgradeDone': motes(x, y, z, 1.6, 22); return;
    case 'winterPoison': if (d < 30) puffs(K.frost, x, y + 0.6, z, 2, 0.3, 0.3, 0.6); return;
  }
}

/** Yükselen altın zerreler */
function motes(x, y, z, r, n) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, o = r * Math.sqrt(rnd());
    put(x + Math.cos(a) * o, y + rnd() * 0.4, z + Math.sin(a) * o); go(spread(0.15), 0.7 + rnd() * 1.1, spread(0.15));
    part(K.mote, 1);
  }
}

function collapse(x, y, z, d, size, burning, col) {
  const h = size[0], r = size[1], n = many(16 + r * 18, d);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, o = r * Math.sqrt(rnd()), c = Math.cos(a), s = Math.sin(a), v = 0.8 + rnd() * 2.6, plank = col === C.wood && rnd() < 0.88;
    const b = 0.07 + rnd() * 0.13 * (0.7 + r * 0.4), px = x + c * o, pz = z + s * o;
    put(px, y + 0.2 + rnd() * h * 0.9, pz); go(c * v, 0.5 + rnd() * 3.4, s * v);
    if (plank) dim(b * 0.35, b * 0.3, b * 3); else dim(b * (0.7 + rnd() * 0.6), b * (0.35 + rnd() * 0.6), b * (0.6 + rnd() * 0.8));
    chunk(7 + rnd() * 5, height(px + c * v * 0.7, pz + s * v * 0.7) + b * 0.3, rnd() < 0.3 ? C.wood : col, 0, 3 + rnd() * 9);
  }
  for (let i = 0, m = many(10 + r * 5, d); i < m; i++) {      // yıkılan gövdenin tozu: hem yana hem yukarı
    const a = rnd() * 6.283, v = 1.5 + rnd() * 2.2 * r;
    put(x + spread(r * 0.6), y + rnd() * h * 0.7, z + spread(r * 0.6)); go(Math.cos(a) * v, 0.3 + rnd(), Math.sin(a) * v);
    part(K.cloud, 0.5 + r * 0.45);
  }
  puffs(K.stone, x, y, z, many(8 + r * 6, d), 2.2 + r, 0.4, 1.5);                  // yere yayılan toz halkası
  burn(x, y + 0.1, z, r * 0.7, h * 0.35, burning ? 7 : 0, burning ? 15 : 5);
  shake(clamp(0.7 * (1 - d / 28), 0, 0.6) * Math.min(1, 0.4 + r * 0.35));
}

// ---- Mermiler ----

/** Bu konumda duran yapı (merkez eşleşmesi). aimed: sunucunun hedef merkezi, kamplarda ve kalede yarım hücre kayık; değilse ateş eden kulenin yeri */
function structAt(x, z, aimed) {
  const l = store.structures;
  for (let i = 0; i < l.length; i++) {
    const s = l[i], k = aimed && s.code >= 11 ? 0.5 : 0;
    if (Math.abs(grid2x(s.gx + k, s.gy + k) - x) < 0.05 && Math.abs(grid2z(s.gx + k, s.gy + k) - z) < 0.05) return s;
  }
  return null;
}

function launch(ev) {
  const type = ev.kind === 'rock' ? 2 : ev.kind === 'fire' ? 1 : 0;
  let x0 = lx2x(ev.x0), z0 = ly2z(ev.y0), x1 = lx2x(ev.x1), z1 = ly2z(ev.y1);
  if (Math.min(away(x0, z0), away(x1, z1)) > FAR) return;
  const from = structAt(x0, z0, false), to = structAt(x1, z1, true);
  if (to?.code === 99) z1 = grid2z(to.gx, to.gy);            // kale çizilirken kaydırılmaz
  let y0 = height(x0, z0) + (from ? MUZZLE[from.code] || 1.5 : 0.75), y1 = height(x1, z1), on = 0;
  let dx = x1 - x0, dz = z1 - z0, dist = hypot(dx, dz) || 1;
  const kalkanda = J.blokN > 0 && hypot(x1 - J.blokX, z1 - J.blokZ) < 2.2;      // 'arrowBlock' hemen önce geldi: ok gövdeye değil önündeki kalkana varır
  if (kalkanda) J.blokN--;
  const dur = type === 2 ? clamp(dist / 11, 0.45, 1.25) : clamp(dist / 23, 0.16, 0.8);
  const p = fp.p;
  if (hypot(x1 - J.heroX, z1 - J.heroZ) < 0.2) {             // komutanımıza geliyor: ok kalkanın önüne varır
    on = kalkanda ? 0 : 3; const pay = kalkanda ? 2.0 : 0.7; x1 = p.x + p.vx * dur - dx / dist * pay; z1 = p.z + p.vz * dur - dz / dist * pay; y1 = kalkanda ? height(x1, z1) + 0.55 : p.y + p.eye - 0.3;
  } else if (kalkanda) {
    x1 -= dx / dist * Math.min(0.5, dist * 0.4); z1 -= dz / dist * Math.min(0.5, dist * 0.4); y1 = height(x1, z1) + 0.5;
  } else if (to) {
    const body = SOLID[to.code], r = Math.min(body ? body[0] : (DIMS[to.code] || DIMS[3])[1] * (0.4 + rnd() * 0.5), dist * 0.6);
    on = body ? 1 : 2; x1 -= dx / dist * r; z1 -= dz / dist * r;       // açık gövdede ok yapının dibine, toprağa saplanır: havada asılı kalmasın
    y1 = height(x1, z1) + (body ? lerp(0.35, body[1], rnd()) : 0.02);
  } else if (type === 0 && rnd() < 0.4) {                     // bir kısmı ıskalayıp toprağa saplanır
    on = 2; const o = 0.3 + rnd() * 0.7; x1 += dx / dist * o + spread(0.35); z1 += dz / dist * o + spread(0.35); y1 = height(x1, z1) + 0.02;
  } else y1 += type === 2 ? 0.1 : 0.45 + rnd() * 0.3;
  dx = x1 - x0; dz = z1 - z0; dist = hypot(dx, dz) || 1;

  let arc;
  if (type === 2) {
    arc = G * dur * dur / 8;                                   // enkaz akışı gerçek çekimle uçar; aynı eğri
    put(x0, y0, z0); go(dx / dur, (y1 - y0) / dur + G * dur / 2, dz / dur); dim(0.22, 0.2, 0.23);
    chunk(dur, -1e3, C.rock, 0, -7);
  } else {
    arc = Math.min(dist * 0.11, 2.6);
    const life = dur + (on === 1 ? 9 : on === 2 ? 14 : 0), i = arrows.at(J.T + life), a = arrows.a;
    a[i] = x0; a[i + 1] = y0; a[i + 2] = z0; a[i + 3] = J.T; a[i + 4] = x1; a[i + 5] = y1; a[i + 6] = z1; a[i + 7] = dur;
    a[i + 8] = arc; a[i + 9] = life; a[i + 10] = type; a[i + 11] = rnd() * 6;
    stuckTo[i / arrows.stride] = on === 1 ? to.id : null;
  }
  const i = flying.spawn(dur);
  flying.x0[i] = x0; flying.y0[i] = y0; flying.z0[i] = z0; flying.x1[i] = x1; flying.y1[i] = y1; flying.z1[i] = z1;
  flying.arc[i] = arc; flying.kind[i] = type; flying.on[i] = on;
}

/** Yapısı yıkılan ok havada kalmaz: saplı olan enkazla birlikte yere düşer, yoldaki varınca kaybolur */
function dropStuck(list) {
  for (let k = 0; k < ARROWS; k++) {
    const id = stuckTo[k];
    if (id === null) continue;
    const i = k * arrows.stride, a = arrows.a, age = J.T - a[i + 3];
    const gone = age >= a[i + 9];
    let stands = false;
    if (!gone) { for (let j = 0; j < list.length && !stands; j++) stands = list[j].id === id; if (stands) continue; }
    stuckTo[k] = null;
    if (gone) continue;
    if (age < a[i + 7]) a[i + 9] = a[i + 7];
    else {
      const x = a[i + 4], z = a[i + 6];
      a[i + 9] = 0;
      put(x, a[i + 5], z); go(spread(0.9), 0.5 + rnd() * 1.4, spread(0.9)); dim(0.012, 0.012, 0.27);
      chunk(5 + rnd() * 4, height(x, z) + 0.02, C.wood, 0, 4 + rnd() * 7);
    }
    arrows.fresh = arrows.cap;               // eski yuva değişti: tamponun tamamı yüklensin
  }
}

/** Mermi vardı (Pool.update'in ölüm işlevi) */
function land(i) {
  const x = flying.x1[i], y = flying.y1[i], z = flying.z1[i], on = flying.on[i], d = away(x, z);
  const l = hypot(x - flying.x0[i], z - flying.z0[i]) || 1, nx = (flying.x0[i] - x) / l, nz = (flying.z0[i] - z) / l;
  if (flying.kind[i] === 2) {
    const g = height(x, z);
    chips(x, g + 0.1, z, 0, 0, many(12, d), C.rock, 0, 0.1, 2.8);
    chips(x, g + 0.1, z, 0, 0, many(12, d), C.soil, 0, 0.08, 2.4);
    puffs(K.dust, x, g, z, many(16, d), 3, 4.2, 1.7);          // toprak fıskiyesi + ağır bulut
    puffs(K.cloud, x, g + 0.1, z, many(10, d), 2.2, 2.6, 0.7);
    sparks(K.spark, x, g + 0.2, z, 0, 0.7, 0, many(8, d), 5);

    shake(clamp(0.55 * (1 - d / 16), 0, 0.5));
  } else if (flying.kind[i] === 1) {
    for (let k = 0, n = many(9, d); k < n; k++) { put(x + spread(0.15), y, z + spread(0.15)); flame(0.32, 1.2); }
    sparks(K.spark, x, y, z, nx * 0.5, 0.6, nz * 0.5, many(8, d), 3);
    if (d < 40 && on !== 3) burn(x, on === 1 ? y : height(x, z), z, 0.14, 0.1, 1.3, 2);
  } else if (d < 45) {
    if (on === 2) { puffs(K.dust, x, y, z, many(2, d), 0.35, 0.4, 0.42); chips(x, y, z, 0, 0, many(2, d), C.soil, 0, 0.03, 0.8); }
    else { sparks(K.spark, x, y, z, nx * 0.6, 0.3, nz * 0.6, many(4, d), 2.6); if (on === 1) puffs(K.stone, x, y, z, 1, 0.3, 0.2, 0.38); }
  }
}

// ---------------------------------------------------------------- şerit: mızrak izi + şok dalgası

const TRAIL = 20, SUB = 3, SEG = 60, WAVES = 5, ROWS = 5;
const TRAIL_V = (TRAIL - 1) * SUB + 1, WAVE_V = (SEG + 1) * ROWS, WAVE_AT = TRAIL_V * 3;   // iz enine 3 köşe: yumuşak dış kenar, uç, dip
const hist = new Float32Array(TRAIL * 8);   // uç xyz, dip xyz (komutana göre: iz atla birlikte gider), doğum, güç
let histN = 0;
const waves = new Pool(WAVES, { x: 1, z: 1, rx: 1, rz: 1, cr: 1, cg: 1, cb: 1, up: 1 });

function wave(x, z, rx, rz, dur, col, up) {
  const i = waves.spawn(dur);
  waves.x[i] = x; waves.z[i] = z; waves.rx[i] = rx; waves.rz[i] = rz; waves.up[i] = up;
  waves.cr[i] = col[0]; waves.cg[i] = col[1]; waves.cb[i] = col[2];
}

function buildRibbon() {
  const verts = WAVE_AT + WAVES * WAVE_V, idx = [];
  for (let i = 0; i < TRAIL_V - 1; i++) for (let r = 0; r < 2; r++) { const a = i * 3 + r, b = a + 3; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let w = 0; w < WAVES; w++) for (let r = 0; r < 4; r++) {
    if (r === 2) continue;                                      // 0-1-2 yerdeki halka, 3-4 yükselen perde
    for (let s = 0; s < SEG; s++) { const a = WAVE_AT + w * WAVE_V + s * ROWS + r, b = a + ROWS; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(verts * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const m = material(RIB_V, RIB_F, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 20; mesh.visible = false;
  return { mesh, pos: g.attributes.position, col: g.attributes.tint, live: false };
}

/** Mızrak ucunun son yerleri. Şerit göze dönüktür; gücü ucun hızından gelir: yalnız savuruşun hızlı yerinde görünür. */
function sampleTrail() {
  while (histN && J.T - hist[(histN - 1) * 8 + 6] > 0.17) histN--;
  const tip = viewmodel?.tip;
  if (!tip || !fp.c.swing || fp.dt <= 0) return;
  if (histN < 2 || J.T - hist[14] > 0.008) {                    // yüksek kare hızında geçmiş kısalmasın: yeni yuva en çok 120 Hz
    hist.copyWithin(8, 0, (TRAIL - 1) * 8);
    if (histN < TRAIL) histN++;
  }
  const p = fp.p, tx = tip.x - p.x, ty = tip.y - p.y, tz = tip.z - p.z, uy = ty - p.eye, dist = Math.sqrt(tx * tx + uy * uy + tz * tz);
  let bx = 0, by = -1, bz = 0, power = 0;
  if (histN > 1) {
    const vx = tx - hist[8], vy = ty - hist[9], vz = tz - hist[10];
    power = smoothstep(4, 15, Math.sqrt(vx * vx + vy * vy + vz * vz) / Math.max(1e-3, J.T - hist[14]));
    bx = uy * vz - tz * vy; by = tz * vx - tx * vz; bz = tx * vy - uy * vx;       // bakışa ve harekete dik
    // Yön önceki yuvayla aynı kalsın; ilk yuvada aşağı-sağ (mızrağın sapı oradadır)
    const px = histN > 2 ? hist[11] - hist[8] : Math.cos(p.yaw), py = histN > 2 ? hist[12] - hist[9] : -1, pz = histN > 2 ? hist[13] - hist[10] : -Math.sin(p.yaw);
    const l = Math.sqrt(bx * bx + by * by + bz * bz) * (bx * px + by * py + bz * pz < 0 ? -1 : 1);
    if (Math.abs(l) > 1e-4) { bx /= l; by /= l; bz /= l; } else { const m = Math.sqrt(px * px + py * py + pz * pz) || 1; bx = px / m; by = py / m; bz = pz / m; }
  }
  const w = (0.05 + dist * 0.055) * (fp.c.swing === 4 ? 1.5 : 1);
  if ((fp.c.swing === 1 || fp.c.swing === 4) && power > 0.4 && rnd() < fp.dt * 110) {       // dürtüşte iz göze dik gelir: yerine ucun çevresinde rüzgâr çizgisi
    const f = 5 / dist;
    put(tip.x + spread(0.16), tip.y + spread(0.16), tip.z + spread(0.16)); go(tx * f, uy * f, tz * f);
    part(K.wind, 0.8);
  }
  hist[0] = tx; hist[1] = ty; hist[2] = tz; hist[3] = tx + bx * w; hist[4] = ty + by * w; hist[5] = tz + bz * w; hist[6] = J.T; hist[7] = power;
}



const waveDrawn = new Uint8Array(WAVES), RIM = SEG / 2 + 1, rim = new Float32Array(WAVES * RIM);
/** Yere oturan halka (0-1-2) + yükselen perde (3-4). Yer yüksekliği halka boyunca SEG/2 noktada, iki karede bir okunur. */
function updateWave(w, P, L) {
  const on = waves.life[w] > 0;
  if (!on && !waveDrawn[w]) return;
  const read = waveDrawn[w] !== 1, o = w * RIM;
  waveDrawn[w] = !on ? 0 : read ? 1 : 2;          // 1: bu karede okundu, 2: öncekinin yüksekliği geçerli
  let v = WAVE_AT + w * WAVE_V;
  if (!on) { P.fill(0, v * 3, (v + WAVE_V) * 3); L.fill(0, v * 4, (v + WAVE_V) * 4); return; }
  const k = waves.age[w] / waves.life[w], e = 1 - (1 - k) * (1 - k) * (1 - k), al = (1 - k) * Math.sqrt(1 - k) * 0.27, band = 0.05 * (1 - k) + 0.015;
  const cx = waves.x[w], cz = waves.z[w], rx = waves.rx[w], rz = waves.rz[w], up = waves.up[w], step = 6.28319 / SEG, mid = height(cx, cz);
  if (read) for (let s = 0; s <= SEG; s += 2) rim[o + s / 2] = clamp(height(cx + Math.cos(s * step) * e * rx, cz + Math.sin(s * step) * e * rz), mid - 1.2, mid + 1.2);    // dağ yamacına tırmanmasın
  for (let s = 0; s <= SEG; s++) {
    const c = Math.cos(s * step), n = Math.sin(s * step), y = (rim[o + (s >> 1)] + rim[o + ((s + 1) >> 1)]) / 2 + 0.08;
    for (let r = 0; r < ROWS; r++, v++) {
      const m = r === 0 ? Math.max(0, e - band * 2) : r === 2 ? e + band * 0.35 : e;
      P[v * 3] = cx + c * m * rx; P[v * 3 + 1] = y + (r === 4 ? 1.1 * (1 - k) * up : 0); P[v * 3 + 2] = cz + n * m * rz;
      const f = r === 1 ? al : r === 3 ? al * 0.6 * up : 0;
      L[v * 4] = waves.cr[w] * f; L[v * 4 + 1] = waves.cg[w] * f; L[v * 4 + 2] = waves.cb[w] * f; L[v * 4 + 3] = f * 0.35;
    }
  }
}

function updateRibbon(dt) {
  waves.update(dt);
  sampleTrail();
  const live = waves.count > 0 || histN > 2;
  if (!live && !ribbon.live) return;
  ribbon.live = ribbon.mesh.visible = live;
  const P = ribbon.pos.array, L = ribbon.col.array;
  const heavy = fp.c.swing === 4, px = fp.p.x, py = fp.p.y, pz = fp.p.z;
  if (histN > 2) for (let i = 0; i < TRAIL_V; i++) {             // Catmull-Rom; çağrı yok ki ondalıklılar bellek ayırmasın
    const last = histN - 1, s = Math.min(last, (i / SUB) | 0), t = s < last ? (i % SUB) / SUB : 0, t2 = t * t, t3 = t2 * t;
    const a = Math.max(0, s - 1) * 8, b = s * 8, c = Math.min(last, s + 1) * 8, d = Math.min(last, s + 2) * 8;
    const wa = (2 * t2 - t - t3) / 2, wb = (2 - 5 * t2 + 3 * t3) / 2, wc = (t + 4 * t2 - 3 * t3) / 2, wd = (t3 - t2) / 2;
    const o = i * 9, v = i * 12 + 4, young = Math.max(0, 1 - (J.T - hist[b + 6] - (hist[c + 6] - hist[b + 6]) * t) / 0.17);
    for (let j = 0; j < 3; j++) {
      const top = hist[a + j] * wa + hist[b + j] * wb + hist[c + j] * wc + hist[d + j] * wd;
      const low = hist[a + 3 + j] * wa + hist[b + 3 + j] * wb + hist[c + 3 + j] * wc + hist[d + 3 + j] * wd;
      const wide = (low - top) * (0.25 + 0.75 * young), at = top + (j === 0 ? px : j === 1 ? py : pz);      // kuyruğa doğru incelir
      P[o + j] = at - wide * 0.16; P[o + 3 + j] = at; P[o + 6 + j] = at + wide;
    }
    const al = (hist[b + 7] + (hist[c + 7] - hist[b + 7]) * t) * young * young * Math.min(1, i / 5) * 0.42;      // mızrağın ucunda yumuşak başlar
    L[v] = al * (heavy ? 1.8 : 0.9); L[v + 1] = al * (heavy ? 1.15 : 1.02); L[v + 2] = al * (heavy ? 0.45 : 1.25); L[v + 3] = al * 0.2;
  } else L.fill(0, 0, WAVE_AT * 4);
  for (let w = 0; w < WAVES; w++) updateWave(w, P, L);
  ribbon.pos.needsUpdate = ribbon.col.needsUpdate = true;
}

// ---------------------------------------------------------------- süren efektler

function updateFires(dt) {
  if (!fires.count) return;
  fires.update(dt);
  for (let i = 0; i < fires.cap; i++) {
    if (fires.life[i] === 0) continue;
    const x = fires.x[i], y = fires.y[i], z = fires.z[i], r = fires.r[i], d = away(x, z), end = 1 - fires.age[i] / fires.life[i];
    if (d > FAR) continue;
    const lod = d < 25 ? 1 : 0.5;
    fires.acc[i] += dt * (2.5 + r * 3) * lod * J.dens * Math.min(1, end * 2.5);
    for (; fires.acc[i] >= 1; fires.acc[i]--) {
      put(x + spread(r), y + fires.h[i] * rnd() + 0.2, z + spread(r)); go(0.25 + fp.env.wind * 0.6 + spread(0.2), 0.9 + rnd() * 0.7, spread(0.25));
      part(K.smoke, 0.45 + r);
    }
    if (fires.age[i] > fires.fire[i]) continue;
    const heat = 1 - fires.age[i] / fires.fire[i];
    fires.acc2[i] += dt * (18 + r * 75) * lod * J.dens * (0.35 + heat);
    for (; fires.acc2[i] >= 1; fires.acc2[i]--) {                // diller dipten doğar, yükselirken ortaya toplanır
      const a = rnd() * 6.283, o = r * Math.sqrt(rnd()) * (0.45 + heat * 0.55), c = Math.cos(a), s = Math.sin(a);     // sönerken seyrelmez, küçülür
      put(x + c * o, y + 0.05 + rnd() * fires.h[i] * heat * 0.5, z + s * o);
      go(-c * o * 0.9, (1.2 + r * 0.7) * (0.6 + rnd() * 0.8) * (1.25 - o / r * 0.6), -s * o * 0.9);
      part(K.flame, (0.24 + r * 0.5) * (0.6 + heat * 0.4));
      if (rnd() < 0.14) part(K.heat, 0.7 + r * 1.5);
      if (rnd() < 0.18) { go(spread(0.6), 1.5 + rnd() * 1.6, spread(0.6)); part(K.ember, 1); }
    }
  }
}

/** Ateşli okun ve mancınık taşının havadaki izi */
function updateFlying(dt) {
  if (!flying.count) return;
  flying.update(dt, land);
  J.trailAcc += dt * 55;
  const n = Math.min(3, J.trailAcc | 0);
  if (!n) return;
  J.trailAcc -= n;
  for (let i = 0; i < flying.cap; i++) {
    if (flying.life[i] === 0 || flying.kind[i] === 0) continue;
    for (let j = 0; j < n; j++) {
      const k = clamp01((flying.age[i] - (j / n) * dt) / flying.life[i]);
      put(lerp(flying.x0[i], flying.x1[i], k), lerp(flying.y0[i], flying.y1[i], k) + flying.arc[i] * 4 * k * (1 - k), lerp(flying.z0[i], flying.z1[i], k));
      if (flying.kind[i] === 1) { flame(0.2, 0.3); if (j) continue; }
      go(0, 0.2, 0);
      part(flying.kind[i] === 1 ? K.wisp : K.stone, flying.kind[i] === 1 ? 1 : 0.42);
    }
  }
}

function updateRider(dt) {
  const p = fp.p, gy = p.y;
  if (fp.mode === MODE.FPS && p.speed > 1.5) {                 // atımızın nal tozu: arkada ve yanlarda
    J.hoofAcc += p.speed * dt * (p.run ? 1.9 : 1) * J.dens;
    for (; J.hoofAcc >= 1; J.hoofAcc--) {
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw), side = rnd() < 0.5 ? -0.24 : 0.24, back = rnd() * 0.9 - 0.3;
      const x = p.x + s * back + c * side, z = p.z + c * back - s * side;
      put(x, gy + 0.05, z); go(p.vx * 0.25 + spread(0.5), 0.35 + rnd() * 0.5, p.vz * 0.25 + spread(0.5));
      part(K.dust, p.run ? 0.85 : 0.5);
      if (p.run && rnd() < 0.3) { go(s * 1.2 + spread(0.7), 1.5 + rnd() * 1.4, c * 1.2 + spread(0.7)); dim(0.03, 0.02, 0.035); chunk(1.2, gy, C.soil, 0, 12); }
    }
  }
  if (J.T < J.dashUntil && !calm?.matches) {                   // yarma: önden sökülen toprak ve toz yanımızdan geçer
    J.dashAcc += dt * 210 * J.dens;
    const snow = fp.env.snow > 0.4;
    for (; J.dashAcc >= 1; J.dashAcc--) {
      const side = (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 1.7), f = 5 + rnd() * 6, x = p.x + J.dashX * f - J.dashZ * side, z = p.z + J.dashZ * f + J.dashX * side, g = height(x, z), v = 4 + rnd() * 6, w = Math.sign(side) * (0.6 + rnd() * 1.4), kind = rnd();
      put(x, g + 0.08, z); go(J.dashX * v - J.dashZ * w, 1.8 + rnd() * 3.2, J.dashZ * v + J.dashX * w);
      if (kind < 0.5) { dim(0.010, 0.003, 0.09 + rnd() * 0.12); chunk(1.2, g + 0.015, snow ? C.snow : blade, 0, 14); }
      else if (kind < 0.85) { const b = 0.026 + rnd() * rnd() * 0.095; dim(b, b * 0.7, b * 0.9); chunk(1.6, g + 0.015, snow ? C.snow : C.soil, 0, 12); }
      else { q[4] = 0.7 + rnd(); part(K.dust, 0.9); }
    }
  }
}

function updateCamera(dt) {
  const cam = fp.cam, soft = calm?.matches ? 1 / 3 : 1, p = fp.p, n = fp.now * 0.001, dash = J.T < J.dashUntil;
  if (fp.hitStop > 0) fp.hitStop = Math.max(0, fp.hitStop - dt);
  J.trauma = Math.max(0, J.trauma - dt * (1.35 + 2.6 * J.trauma));                 // sert darbe çabuk söner: titreşim uzarsa mide bulandırır
  const s = J.trauma * J.trauma * soft;
  cam.shakeX = cam.shakeY = cam.shakeZ = 0;
  let np = 0, ny = 0, nr = 0;
  if (s > 1e-4) {
    cam.shakeX = noise1(n * 21, 1) * 0.07 * s; cam.shakeY = noise1(n * 23, 2) * 0.06 * s; cam.shakeZ = noise1(n * 19, 3) * 0.05 * s;
    np = noise1(n * 17, 4) * 0.028 * s; ny = noise1(n * 18, 5) * 0.028 * s; nr = noise1(n * 15, 6) * 0.028 * s;
  }
  cam.shakeY += clamp(spring(sag, 0, 2.1, 0.62, dt), -0.13, 0.05) * soft;            // darbede çöküş
  // Gümbürtü: 2-4 Hz, gövdeden gelen ağır salınım; başlarken de sıçramaz
  J.rum = Math.max(0, J.rum - J.rumFall * dt);
  J.rumAmp = damp(J.rumAmp, J.rum * soft, 22, dt);
  if (J.rumAmp > 1e-3) {
    cam.shakeX += noise1(n * 4.1, 7) * 0.035 * J.rumAmp; cam.shakeY += noise1(n * 5.3, 8) * 0.075 * J.rumAmp;
    np += noise1(n * 4.7, 9) * 0.009 * J.rumAmp; nr += noise1(n * 3.7, 10) * 0.012 * J.rumAmp;
  }
  // Yaylar darbe hızıyla itilir, hafif taşıp oturur
  cam.kickPitch = clamp(spring(kickP, 0, 3.2, 0.55, dt) * soft, -0.09, 0.09) + np;
  cam.kickYaw = clamp(spring(kickY, 0, 3.2, 0.55, dt) * soft, -0.08, 0.08) + ny;
  cam.shakeRoll = clamp(spring(kickR, 0, 2.8, 0.5, dt) * soft, -0.1, 0.1) + nr;

  const top = (fp.cfg?.speed || 7.7) * (fp.cfg?.runMult || 1.55);
  J.fovRun = damp(J.fovRun, p.run ? 8 * smoothstep(0.45, 0.95, p.speed / top) : 0, p.run ? 4.5 : 6, dt);
  J.fovDash = damp(J.fovDash, dash ? 14 : 0, dash ? 16 : 5, dt);
  cam.fovAdd = (Math.max(J.fovRun, J.fovDash) + clamp(spring(kickF, 0, 3, 0.6, dt), -5, 6)) * (soft < 1 ? 0.35 : 1);

  // Hasar vinyeti: darbede yükselir; can azken hafif nabız
  J.hurt = Math.max(0, J.hurt - dt * 1.1);
  const low = p.maxHp > 1 ? smoothstep(0.35, 0.1, p.hp / p.maxHp) : 0;
  ctx.post.hurt = Math.min(1, J.hurt * (1.5 - 0.5 * J.hurt) + low * (0.32 + 0.1 * Math.sin(n * 5.5) * soft));
  if (fp.mode === MODE.FPS && (dash || blurOn)) {              // blur'u dalışta dive.js yazar; burada yalnız yarma
    ctx.post.blur = J.fovDash > 0.6 && soft === 1 ? J.fovDash / 14 * 0.17 : 0;
    blurOn = ctx.post.blur > 0;
  }
}

function updateLight() {
  const sun = ctx.sun, a = U.uAmb.value;
  U.uDim.value = 1 - 0.55 * fp.env.night;
  U.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  U.uSunDir.value.copy(ctx.sunDir);
  U.uSunV.value.copy(ctx.sunDir).transformDirection(ctx.camera.matrixWorldInverse);
  if (!hemis.length) return;
  a.setRGB(0, 0, 0);
  for (let i = 0; i < hemis.length; i++) {
    const h = hemis[i], k = h.intensity * 0.6, c = h.color, g = h.groundColor || c;
    a.r += (c.r * 0.7 + g.r * 0.3) * k; a.g += (c.g * 0.7 + g.g * 0.3) * k; a.b += (c.b * 0.7 + g.b * 0.3) * k;
  }
}

// ---------------------------------------------------------------- kurulum

function material(vertexShader, fragmentShader, extra = {}, map = null, solid = false) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms: { ...U, ...THREE.UniformsLib.fog, ...(map ? { uMap: { value: map } } : null) }, fog: true,
    transparent: !solid, premultipliedAlpha: true, depthWrite: solid, ...extra,
  });
}

function canvasTexture(w, h, draw, mip) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // İşlemcide çizilir: ekran kartında 2B çizimin ilk derlemesi kuşbakışını donduruyordu
  draw(c.getContext('2d', { willReadFrequently: true }));
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  textures.push(t);
  return t;
}

/** Yazı atlası: tek satır rakam */
function drawGlyphs(g) {
  g.font = `800 ${EM * 0.86}px Manrope, 'Segoe UI', sans-serif`;
  g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#120c06'; g.fillStyle = '#fff';
  for (let i = 0, x = 4; i < GLYPHS.length; i++) {
    const w = g.measureText(GLYPHS[i]).width + 10;
    g.strokeText(GLYPHS[i], x + 5, SHEET_H / 2); g.fillText(GLYPHS[i], x + 5, SHEET_H / 2);
    gu[i] = x / EM; gw[i] = w / EM;
    x += w + 4;
  }
}

function geometry(tris, extra) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  if (extra) g.setAttribute('tint', new THREE.Float32BufferAttribute(extra, 4));
  g.computeVertexNormals();
  baseGeos.push(g);
  return g;
}

/** Ok: ucu başlangıç noktasında, gövdesi -Z'ye uzanır (0,55 m) */
function arrowGeometry() {
  const p = [], c = [];
  const tri = (a, b, d, col, m) => { p.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) c.push(...col, m); };
  const quad = (a, b, d, e, col, m) => { tri(a, b, d, col, m); tri(a, d, e, col, m); };
  const ring = (r, z) => [0, 1, 2, 3].map((i) => [Math.cos(i * 1.5708) * r, Math.sin(i * 1.5708) * r, z]);
  const shaft = [0.17, 0.09, 0.04], steel = [0.38, 0.4, 0.44], feather = [0.62, 0.58, 0.5];
  const a = ring(0.008, -0.1), b = ring(0.008, -0.55), h = ring(0.024, -0.1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(b[i], b[j], a[j], a[i], shaft, 0);
    tri([0, 0, 0], h[i], h[j], steel, 1); tri([0, 0, -0.12], h[j], h[i], steel, 1);
  }
  for (const [x, y] of [[1, 0], [-0.5, 0.87], [-0.5, -0.87]]) quad([0, 0, -0.4], [x * 0.038, y * 0.038, -0.46], [x * 0.038, y * 0.038, -0.56], [0, 0, -0.53], feather, 0);
  return geometry(p, c);
}

/** Enkaz parçası: köşeleri oynatılmış kutu (birim boy) */
function chunkGeometry() {
  const g = new THREE.BoxGeometry(2, 2, 2).toNonIndexed(), p = g.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    const a = p[i], b = p[i + 1], c = p[i + 2], k = (a > 0 ? 1 : 0) + (b > 0 ? 2 : 0) + (c > 0 ? 4 : 0);
    p[i] = a * (0.62 + ((k * 37) % 11) * 0.038); p[i + 1] = b * (0.62 + ((k * 53) % 13) * 0.032); p[i + 2] = c * (0.62 + ((k * 71) % 7) * 0.06);
  }
  const out = geometry(Array.from(p));
  g.dispose();
  return out;
}

function readQuality() {
  J.dens = ctx.quality.tier === 'eco' ? 0.45 : ctx.quality.tier === 'balanced' ? 0.75 : 1;
  const q = ctx.quality, dok = parmak?.matches;
  J.adimTavan = q.min ? 0 : q.tier === 'eco' ? 6 : dok ? 8 : q.tier === 'balanced' ? 18 : 34;
  J.adimUzak = q.tier === 'eco' ? 9 : dok ? 10 : q.tier === 'balanced' ? 17 : 25;
  J.adimPay = q.tier === 'eco' || dok ? 0.35 : q.tier === 'balanced' ? 0.7 : 1;
}

export default {
  name: 'juice',

  async init(c) {
    ctx = c;
    J.t0 = performance.now();
    await Promise.race([document.fonts?.load(`800 ${EM}px Manrope`, GLYPHS).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.deleteAttribute('normal'); quad.deleteAttribute('uv');
    baseGeos.push(quad);
    const bol = !parmak?.matches;                          // adım tozu ve parçaları için pay
    const { px } = await compute('./juice_data.js', {});
    const sheet = canvasTexture(512, 256, (g) => g.putImageData(new ImageData(px, 512), 0, 0), true), glyphs = canvasTexture(SHEET_W, SHEET_H, drawGlyphs, true);
    parts = new Stream(quad, material(PART_V, PART_F, { side: THREE.DoubleSide }, sheet), bol ? 2600 : 1600, { p0: 4, v0: 4, c0: 4, c1: 4, s0: 4, m0: 4 }, 21);
    debris = new Stream(chunkGeometry(), material(DEBRIS_V, DEBRIS_F, {}, null, true), bol ? 560 : 320, { p0: 4, v0: 4, c0: 4, s0: 4, r0: 4 }, 0);
    arrows = new Stream(arrowGeometry(), material(ARROW_V, ARROW_F, { side: THREE.DoubleSide }, null, true), ARROWS, { a0: 4, a1: 4, a2: 4 }, 0);
    text = new Stream(quad, material(TEXT_V, TEXT_F, { depthTest: false, fog: false, defines: { EM_U: (EM / SHEET_W).toFixed(6), EM_V: (EM / SHEET_H).toFixed(6) } }, glyphs), 160, { a0: 4, a1: 4, a2: 4, a3: 2 }, 40);
    ribbon = buildRibbon();
    ctx.root.add(parts.mesh, debris.mesh, arrows.mesh, text.mesh, ribbon.mesh);
    readQuality();
  },

  enter() {
    fp.hitStop = J.trauma = J.rum = J.rumFall = J.rumAmp = J.hurt = J.fovRun = J.fovDash = J.dashUntil = J.dashAcc = J.hoofAcc = J.trailAcc = histN = 0;
    for (const k of [sag, kickP, kickY, kickR, kickF]) k.x = k.v = 0;
    flying.clear(); fires.clear(); waves.clear(); waveDrawn.fill(1);
    J.heroX = fp.p.x; J.heroZ = fp.p.z;
    structs = null;
    viewmodel = ctx.modules.find((m) => m.name === 'viewmodel') || null;
    hemis = [];
    ctx.scene.traverse((o) => { if (o.isHemisphereLight || o.isAmbientLight) hemis.push(o); });
    J.T = (performance.now() - J.t0) / 1000;
    offs = [on('hit', onHit), on('hurt', onHurt), on('block', onBlock), on('parry', onParry), on('ability', onAbility), on('denied', onDenied), on('armyOrder', onArmyOrder), on('event', onEvent)];
  },

  /** Paket başına bütçe + çevredeki süvarilerin nal tozu */
  onState(st) {
    budMelee = 14; budDeath = 10; budDust = 9;
    K.dust.c0 = K.dust.c1 = K.adim.c0 = K.adim.c1 = K.bulut.c0 = K.bulut.c1 = dust = DUST[ctx.season] || DUST.spring; blade = BLADE[ctx.season] || BLADE.spring;
    readQuality();
    if (fp.mode === MODE.RTS) return;
    if (store.structures !== structs) { structs = store.structures; dropStuck(structs); }
    const us = st.units;
    for (let i = 0; i < us.length; i++) {
      const u = us[i];
      if (u.id === fp.heroId) { J.heroX = lx2x(u.x); J.heroZ = ly2z(u.y); continue; }
      if (budDust <= 0 || (u.s !== 'run' && u.s !== 'walk') || (u.t !== 'knight' && u.t !== 'commander' && u.t !== 'wolf' && u.t !== 'wolf_alpha')) continue;
      if (J.T - J.adimAn < 1 && nalli(u.t)) continue;           // nalları units.js bildiriyor
      const x = lx2x(u.x), z = ly2z(u.y);
      if (away(x, z) > 28) continue;
      budDust--;
      put(x + spread(0.2), height(x, z) + 0.06, z + spread(0.2)); go(spread(0.4), 0.3 + rnd() * 0.4, spread(0.4));
      part(K.dust, 0.65);
    }
  },

  update() {
    const dt = fp.dt;
    U.uTime.value = J.T = (fp.now - J.t0) / 1000;
    updateFlying(dt);
    updateFires(dt);
    updateRider(dt);
    updateRibbon(dt);
    updateCamera(dt);
    updateLight();
    J.adimN = 0;
    parts.flush(J.T); debris.flush(J.T); arrows.flush(J.T); text.flush(J.T);
  },

  exit() {
    for (const off of offs) off();
    offs = [];
    const cam = fp.cam;
    cam.fovAdd = cam.shakeX = cam.shakeY = cam.shakeZ = cam.shakeRoll = cam.kickPitch = cam.kickYaw = fp.hitStop = 0;
    if (ctx.post) ctx.post.hurt = 0;
    blurOn = false;
  },

  dispose() {
    for (const s of [parts, debris, arrows, text]) s?.dispose();
    if (ribbon) { ribbon.mesh.removeFromParent(); ribbon.mesh.geometry.dispose(); ribbon.mesh.material.dispose(); }
    for (const t of textures) t.dispose();
    for (const g of baseGeos) g.dispose();
    textures = []; baseGeos = []; hemis = [];
    stuckTo.fill(null); structs = null;
    parts = debris = arrows = text = ribbon = null;
  },
};
