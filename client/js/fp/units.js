// Komutan gözü: birlikler. Bütün askerler tür başına iki örnekli ağla (yakın + uzak ayrıntı) çizilir; iskelet pozu
// ekran kartında, kemik matris dokusundan (satır = klip karesi, 3 teksel = 3×4 matris) okunur.
//
// Öteki modüllere (ctx.units ya da import units from './units.js'):
//   units.near(x, z, r, out) -> n   out[0..n-1] = r metre içindeki canlı birimler (kendi komutanın hariç), ayırmasız, sırasız.
//   units.get(id) -> kayıt | null      units.screenHead(id) -> { x, y, visible, dist } (tuvale göre CSS pikseli; hep aynı nesne)
// Kayıt (yalnız oku, saklama): { id, kind, owner, rel (0 benim, 1 müttefik, 2 düşman), x, y, z (ayak, m), yaw, vx, vz, speed (m/sn),
//   hp, mhp, r (gövde yarıçapı, m), h (boy, m), state (sunucudaki), atkAt (son vuruşunun indiği an, fp.now) }
import * as THREE from '../../vendor/three.module.js';
import { fp, on } from './state.js';
import { lx2x, ly2z, yawFromFacing, LX, LY } from './coords.js';
import { loadPack } from './pack.js';
import { hypot, clamp, clamp01, damp, dampAngle, hash, smoothstep } from './mathpool.js';

const KINDS = ['soldier', 'archer', 'paladin', 'knight', 'commander', 'wolf', 'wolf_alpha'];
const HEIGHT = { soldier: 1.0, archer: 1.0, paladin: 1.08, knight: 1.45, commander: 2.05, wolf: 0.72, wolf_alpha: 0.95 };
const WIDTH = { soldier: 0.34, archer: 0.34, paladin: 0.4, knight: 0.55, commander: 0.75, wolf: 0.45, wolf_alpha: 0.55 };
const F = 16;                 // örnek başına float: [x y z yaw] [A0 A1 tA w] [B0 B1 tB parlama] [r g b kenar]
const CAP_LO = 360, CAP_HI = 40, CAP_MARK = 420;
const HI_BUDGET = 26;         // aynı anda en çok bu kadar yakın ayrıntı; aşılırsa yakın mesafesi kendiliğinden kısalır
const STRIDE = 1.5;           // koşuda bacak açısı büyütülür: gerçek hızda adım sıklığı doğal kalsın
const MAX_CADENCE = 4.2;      // çevrim/sn
const LEAD_MS = 60;           // ileri kestirim bu kadar geriden gelir: duran birim az taşar
const CORPSE_SEC = 4.2, SINK_SEC = 1.3;
const ENEMY = 2;

// ---------------------------------------------------------------- gölgelendirici

const VERT_PARS = /* glsl */`
attribute vec4 aPos, aNrm, aCol, i0, i1, i2, i3;
uniform sampler2D uBones; uniform float uExt;
varying vec3 vUCol; varying vec4 vUFx; varying vec2 vUMat;
void boneRows(float fr, int b, out vec4 a, out vec4 c, out vec4 d) {
  ivec2 p = ivec2(b, int(fr));
  a = texelFetch(uBones, p, 0); c = texelFetch(uBones, p + ivec2(1, 0), 0); d = texelFetch(uBones, p + ivec2(2, 0), 0);
}
void pose(vec3 f, int b, out vec4 a, out vec4 c, out vec4 d) {
  boneRows(f.x, b, a, c, d);
  if (f.z > 0.0) { vec4 e, g, h; boneRows(f.y, b, e, g, h); a = mix(a, e, f.z); c = mix(c, g, f.z); d = mix(d, h, f.z); }
}
void unitSkin(out vec3 pos, out vec3 nrm) {
  int b = int(aPos.w * 32767.0 + 0.5) * 3;
  vec4 m0, m1, m2;
  pose(i1.xyz, b, m0, m1, m2);
  if (i1.w > 0.0) { vec4 n0, n1, n2; pose(i2.xyz, b, n0, n1, n2); m0 = mix(m0, n0, i1.w); m1 = mix(m1, n1, i1.w); m2 = mix(m2, n2, i1.w); }
  vec4 p = vec4(aPos.xyz * uExt, 1.0);
  vec3 q = vec3(dot(m0, p), dot(m1, p), dot(m2, p)), n = vec3(dot(m0.xyz, aNrm.xyz), dot(m1.xyz, aNrm.xyz), dot(m2.xyz, aNrm.xyz));
  float s = sin(i0.w), k = cos(i0.w);
  pos = vec3(k * q.x + s * q.z, q.y, k * q.z - s * q.x) + i0.xyz;
  nrm = vec3(k * n.x + s * n.z, n.y, k * n.z - s * n.x);
}
#include <common>`;
// Takım kumaşı (maske = aNrm.w'nin eksi işareti): dokunun açıklığı × sahip rengi
const VERT_COLOR = /* glsl */`
vec3 uPos, objectNormal; unitSkin(uPos, objectNormal);
vec3 uc = mix(pow((aCol.rgb + 0.055) / 1.055, vec3(2.4)), aCol.rgb / 12.92, vec3(lessThan(aCol.rgb, vec3(0.04045))));
if (aNrm.w < 0.0) uc = i3.rgb * min(1.7, dot(uc, vec3(0.2126, 0.7152, 0.0722)) / 0.121);
vUCol = uc; vUMat = vec2(abs(aNrm.w), aCol.w); vUFx = vec4(i2.w, i3.w, 0.0, 0.0);`;
const FRAG_RIM = /* glsl */`
#include <emissivemap_fragment>
{
  float ud = length(vViewPosition), rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  vec3 rc = vUFx.y < 0.0 ? vec3(1.0, 0.07, 0.03) : vec3(0.1, 0.5, 1.0);
  totalEmissiveRadiance += rc * abs(vUFx.y) * rim * rim * rim * mix(0.34, 0.95, smoothstep(5.0, 40.0, ud));
  totalEmissiveRadiance += vec3(1.0, 0.8, 0.58) * vUFx.x * (0.16 + 0.6 * rim);
}`;

function patch(mat, bones, ext, lit) {
  mat.boneTex = bones;           // prewarm dokuyu buradan bulur
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBones = { value: bones };
    s.uniforms.uExt = { value: ext };
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_PARS);
    if (lit) {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', VERT_COLOR).replace('#include <begin_vertex>', 'vec3 transformed = uPos;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', 'varying vec3 vUCol; varying vec4 vUFx; varying vec2 vUMat;\n#include <common>')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vUCol;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.38, vUMat.x);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vUMat.y * 0.35;')   // çevre haritası yok: tam metal kararır
        .replace('#include <emissivemap_fragment>', FRAG_RIM);
    } else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed, uN; unitSkin(transformed, uN);');
  };
  mat.customProgramCacheKey = () => (lit ? 'fpUnit' : 'fpUnitDepth');
  return mat;
}

// Yer gölgesi: yakında ince dayanak karartısı, gerçek gölgenin bittiği yerde tam gölge
const BLOB_VERT = /* glsl */`
attribute vec4 i0, i1; varying vec2 vP; varying vec4 vC;
void main() { vP = position.xz; vC = i1; gl_Position = projectionMatrix * viewMatrix * vec4(position * i0.w + i0.xyz, 1.0); }`;
const BLOB_FRAG = /* glsl */`
varying vec2 vP; varying vec4 vC;
void main() { float d = dot(vP, vP); if (d > 1.0) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - d) * (1.0 - d)); }`;

// Kameraya dönen levhalar: kind 0 can çubuğu, 1 düşman flaması (uzakta), 2 ad levhası
const PLATE_VERT = /* glsl */`
attribute vec4 i0, i1, i2; varying vec2 vQ; varying vec4 vA, vC; varying float vK;
void main() {
  vQ = position.xy; vA = i1; vC = i2; vK = i0.w;
  vec4 v = viewMatrix * vec4(i0.xyz, 1.0);
  float k = 0.3 - v.z * 0.075;                    // ekrandaki boyu uzaklıkla az değişir
  v.xy += position.xy * i1.xy * k + vec2(0.0, i0.w > 1.5 ? i1.y * 1.5 * k : 0.0);
  gl_Position = projectionMatrix * v;
}`;
const PLATE_FRAG = /* glsl */`
uniform sampler2D names; varying vec2 vQ; varying vec4 vA, vC; varying float vK;
void main() {
  if (vK > 1.5) {
    vec4 t = texture2D(names, vec2(vQ.x * 0.5 + 0.5, (vA.z + 0.5 - vQ.y * 0.5) / 8.0));
    if (t.a < 0.02) discard;
    gl_FragColor = vec4(pow(t.rgb / max(t.a, 0.001), vec3(2.2)), t.a * vC.a);
    return;
  }
  vec2 px = fwidth(vQ);
  if (vK > 0.5) {                                 // aşağı bakan küçük ok ucu
    float e = 1.0 - abs(vQ.x) - (0.5 - vQ.y * 0.5) , w = max(px.x, px.y);
    float a = smoothstep(0.0, w * 1.5, e), core = smoothstep(0.2, 0.2 + w * 1.5, e);
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.015), vC.rgb, core), a * vC.a);
    return;
  }
  vec2 b = (vec2(1.0) - abs(vQ)) / px;            // kenara piksel uzaklığı
  float edge = min(b.x, b.y), x = vQ.x * 0.5 + 0.5;
  vec3 c = vec3(0.012, 0.014, 0.018);
  if (edge > 1.5) c = x < vA.z ? vC.rgb * (0.75 + 0.35 * step(0.0, vQ.y)) : x < vA.w ? vec3(0.95, 0.85, 0.6) : vec3(0.04, 0.045, 0.055);
  gl_FragColor = vec4(c, vC.a * clamp(edge, 0.0, 1.0) * (edge > 1.5 ? 1.0 : 0.8));
}`;

// ---------------------------------------------------------------- durum

const defs = {};                   // tür -> { clips, tex, speed, hi, lo, … }
const list = [], free = [];        // birim kayıtları (canlı + düşen), boş kayıtlar
const byId = new Map(), owners = new Map();
let marks = null, plates = null, nameTex = null, nameCtx = null, nameRows = [];
let offs = [], hiScale = 1, packetNo = 0, lastElapsed = 0, lastPacketAt = 0;
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 1), head = new THREE.Vector3();
const color = new THREE.Color();
const screen = { x: 0, y: 0, visible: false, dist: 0 };
let ctxRef = null;

// Karenin değerleri modül düzeyinde: işlev değiştirgesi olan kesirli sayı (ve Math.hypot) her çağrıda bellek ayırır
let now = 0, dt = 0, shadowEnd = 0, far = 0;

const ground = (x, z) => (ctxRef.ground ? ctxRef.ground.height(x, z) : 0);

// ---------------------------------------------------------------- yükleme

/** Koşu klibinde bacakları kalçadan daha geniş aç, gövdeyi ayaklar yere değecek kadar indir. Yeni adım boyu oranını döner. */
function widenStride(anim, bones, clip, k) {
  const B = bones.length, chains = [];
  for (const [hip, ...rest] of [['hipR', 'knR', 'anR'], ['hipL', 'knL', 'anL'], ['h_fl', 'hk_fl'], ['h_fr', 'hk_fr'], ['h_bl', 'hk_bl'], ['h_br', 'hk_br'], ['w_fl', 'wk_fl'], ['w_fr', 'wk_fr'], ['w_bl', 'wk_bl'], ['w_br', 'wk_br']]) {
    if (bones.includes(hip)) chains.push([hip, ...rest].map((n) => bones.indexOf(n)));
  }
  const at = (f, b) => ((clip.at + f) * B + b) * 12;
  const low = (f) => Math.min(...chains.map((c) => anim[at(f, c.at(-1)) + 7]));
  const reach = (c) => { let a = 9, b = -9; for (let f = 0; f < clip.n; f++) { const z = anim[at(f, c.at(-1)) + 11]; a = Math.min(a, z); b = Math.max(b, z); } return b - a; };
  const lows = Array.from({ length: clip.n }, (_, f) => low(f)), before = chains.reduce((s, c) => s + reach(c), 0);
  for (const c of chains) {
    const ang = Array.from({ length: clip.n }, (_, f) => { const o = at(f, c[0]); return Math.atan2(anim[o + 9], anim[o + 10]); });
    const mean = ang.reduce((s, a) => s + a, 0) / clip.n;
    for (let f = 0; f < clip.n; f++) {
      const d = (ang[f] - mean) * (k - 1), s = Math.sin(d), q = Math.cos(d), h = at(f, c[0]), hy = anim[h + 7], hz = anim[h + 11];
      for (const b of c) {
        const o = at(f, b);
        for (let j = 0; j < 4; j++) {
          const y = anim[o + 4 + j] - (j === 3 ? hy : 0), z = anim[o + 8 + j] - (j === 3 ? hz : 0);
          anim[o + 4 + j] = q * y - s * z + (j === 3 ? hy : 0);
          anim[o + 8 + j] = s * y + q * z + (j === 3 ? hz : 0);
        }
      }
    }
  }
  for (let f = 0; f < clip.n; f++) { const dy = lows[f] - low(f); for (let b = 0; b < B; b++) anim[at(f, b) + 7] += dy; }
  return chains.reduce((s, c) => s + reach(c), 0) / before;
}

/** Örnek verisi: tek iç içe tampon; her karede yalnız kullanılan bölümü yüklenir */
function instanced(geometry, material, cap, floats) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geometry.index;
  for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * floats), floats, 1).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < floats / 4; i++) g.setAttribute(`i${i}`, new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  const range = { start: 0, count: 0 };
  return {
    mesh, data: buf.array, n: 0, cap,
    commit() {
      g.instanceCount = this.n;
      mesh.visible = this.n > 0;
      if (!this.n) return;
      range.count = this.n * floats;
      buf.updateRanges[0] = range;             // addUpdateRange her karede nesne ayırır; three yüklemeden sonra listeyi boşaltır
      buf.needsUpdate = true;
    },
  };
}

/** Ağ dizilerini gölgelendiricinin düzenine paketler. graft: { bone, from, scale }: o kemiğin parçası yakın ağdan alınır */
function unitGeometry(pack, pre, graft) {
  const parts = [{ pre, scale: graft ? graft.scale : 1, keep: (b) => !graft || b !== graft.bone }];
  if (graft) parts.push({ pre: graft.from, scale: 1, keep: (b) => b === graft.bone });
  const P = [], N = [], C = [], I = [];
  let base = 0;
  for (const part of parts) {
    const g = packVerts(pack, part.pre, part.scale), idx = pack.get(`${part.pre}.idx`);
    P.push(g.P); N.push(g.N); C.push(g.C);
    for (let i = 0; i < idx.length; i += 3) if (part.keep(g.P[idx[i] * 4 + 3])) I.push(idx[i] + base, idx[i + 1] + base, idx[i + 2] + base);
    base += g.P.length / 4;
  }
  const join = (l, T) => { const out = new T(base * 4); let o = 0; for (const a of l) { out.set(a, o); o += a.length; } return out; };
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(base > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
  g.setAttribute('aPos', new THREE.BufferAttribute(join(P, Int16Array), 4, true));
  g.setAttribute('aNrm', new THREE.BufferAttribute(join(N, Int8Array), 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(join(C, Uint8Array), 4, true));
  return g;
}

function packVerts(pack, pre, scale) {
  const pos = pack.get(`${pre}.pos`), nrm = pack.get(`${pre}.nrm`), col = pack.get(`${pre}.col`), ext = pack.get(`${pre}.ext`);
  const n = pos.length / 3, P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint8Array(n * 4);
  for (let i = 0, a = 0, b = 0; i < n; i++, a += 3, b += 4) {
    P[b] = pos[a] * scale; P[b + 1] = pos[a + 1] * scale; P[b + 2] = pos[a + 2] * scale; P[b + 3] = ext[b];
    N[b] = nrm[a]; N[b + 1] = nrm[a + 1]; N[b + 2] = nrm[a + 2];
    if (!nrm[a] && !nrm[a + 1] && !nrm[a + 2]) N[b + 1] = 127;     // sıfır normal = NaN renk
    N[b + 3] = Math.max(1, ext[b + 2] >> 1) * (ext[b + 3] > 127 ? -1 : 1);     // pürüz; eksi = takım kumaşı
    C[b] = col[a]; C[b + 1] = col[a + 1]; C[b + 2] = col[a + 2]; C[b + 3] = ext[b + 1];
  }
  return { P, N, C };
}

async function loadKind(kind, root) {
  const pack = await loadPack(`assets/fp/unit_${kind}.kfp`), u = pack.meta.units[kind];
  const anim = pack.get(`${kind}.anim`).slice(), B = u.bones.length;
  const grow = widenStride(anim, u.bones, u.clips.run, STRIDE);
  const tex = new THREE.DataTexture(anim, B * 3, u.frames, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const def = (defs[kind] = {
    kind, rim: kind.startsWith('wolf') ? -0.4 : -1, clips: u.clips,   // rim: tüylü ağda kenar parlaması kısık
    tex, h: HEIGHT[kind], w: WIDTH[kind],
    walkLen: u.speed.walk * u.clips.walk.dur, runLen: u.speed.run * grow * u.clips.run.dur,    // bir çevrimde alınan yol, m
    runFrom: u.speed.walk * 1.25,
  });
  for (const lod of ['hi', 'lo']) {
    // Komutanın uzak ağında mızrak sapı kaybolmuş: mızrak yakın ağdan gelir
    const graft = kind === 'commander' && lod === 'lo' ? { bone: u.bones.indexOf('r_wrR'), from: 'commander.hi', scale: u.lo.ext / u.hi.ext } : null;
    const ext = graft ? u.hi.ext : u[lod].ext;
    const mat = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), tex, ext, true);
    const m = (def[lod] = instanced(unitGeometry(pack, `${kind}.${lod}`, graft), mat, lod === 'hi' ? CAP_HI : CAP_LO, F));
    m.mesh.name = `birlik ${kind} ${lod}`;
    m.mesh.castShadow = m.mesh.receiveShadow = true;
    m.mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), tex, ext, false);
    m.casters = 0;                 // tamponun başındakiler gerçek gölge verir, gerisi yer dairesiyle yetinir
    m.mesh.onBeforeShadow = () => { if (m.n) m.mesh.geometry.instanceCount = m.casters; };     // n = 0: ısıtma çizimi
    m.mesh.onAfterShadow = () => { if (m.n) m.mesh.geometry.instanceCount = m.n; };
    root.add(m.mesh);
  }
}

// ---------------------------------------------------------------- birim kaydı

function makeRec() {
  return {
    id: 0, kind: '', owner: '', rel: 0, x: 0, y: 0, z: 0, yaw: 0, lift: 0, vx: 0, vz: 0, speed: 0, hp: 1, mhp: 1, r: 0, h: 1, state: '', atkAt: 0,
    def: null, own: null, seen: 0, rnd: 0, top: 9,                                    // top: inanılır en yüksek hız, m/sn
    sx: 0, sz: 0, sYaw: 0, tvx: 0, tvz: 0, at: 0, ex: 0, ez: 0,          // sunucu konumu, hızı, geldiği an; kapatılan konum farkı
    clip: '', phase: 0, A0: 0, A1: 0, tA: 0, B0: 0, B1: 0, tB: 0, w: 0, wk: 0, at01: 0,   // oynayan klip ve ondan önceki donuk poz
    hitAt: -1e9, hurtAt: 0, stunAt: 0, cd: 900, striking: false, hurt: 0, skill: 0, flash: 0, hpGhost: 1, barT: 0,
    dead: false, deadAt: 0, kx: 0, kz: 0, lod: 0, dist: 0, show: false, cast: false,
  };
}

function spawnRec(u) {
  const r = free.pop() || makeRec(), def = defs[u.t], st = ctxRef.store.unitStats?.[u.t];
  r.id = u.id; r.kind = u.t; r.def = def; r.rnd = hash(u.id);
  r.h = def.h; r.r = (st?.rad ?? 7) / 11.4;
  r.cd = (st?.atkCd ?? 0.9) * 1200;            // gerçek aralık tik yuvarlamasıyla uzar; strike() tam değeri öğrenir
  r.top = (st?.speed ?? 56) / LY * (u.t === 'commander' ? 1.7 : 1.2);
  r.x = r.sx = lx2x(u.x); r.z = r.sz = ly2z(u.y); r.yaw = r.sYaw = yawFromFacing(u.fx, u.fy);
  r.vx = r.vz = r.tvx = r.tvz = r.speed = r.ex = r.ez = 0;
  if (u.s === 'walk' || u.s === 'run') { r.tvx = u.fx * (st?.speed ?? 56) / LX; r.tvz = u.fy * (st?.speed ?? 56) / LY; }
  r.hurtAt = r.stunAt = 0;
  r.clip = ''; r.w = 0; r.phase = r.rnd; r.hitAt = r.atkAt = -1e9; r.striking = r.dead = false; r.state = '';
  r.hurt = r.skill = r.flash = r.barT = 0; r.lod = 0;
  r.hpGhost = u.mhp > 0 ? u.hp / u.mhp : 1;
  r.y = ground(r.x, r.z); r.lift = 0;
  list.push(r);
  byId.set(u.id, r);
  return r;
}

/** Yerdeki (kx, kz) yönünde savrularak düşer; güç 0 ise olduğu yere yıkılır */
function die(r, kx, kz, power) {
  if (r.dead) return;
  const d = hypot(kx, kz);
  r.dead = true; r.deadAt = fp.now;
  r.kx = d > 0.01 ? kx / d * power : 0; r.kz = d > 0.01 ? kz / d * power : 0;
  r.sx = r.x; r.sz = r.z; r.ex = r.ez = 0;
  if (power > 0) r.sYaw = Math.atan2(r.kx, r.kz);     // darbenin geldiği yöne dönük savrulur
  r.flash = Math.max(r.flash, power > 0 ? 0.8 : 0.3);
}

function owner(id) {
  let o = owners.get(id);
  if (!o) owners.set(id, (o = { r: 0.3, g: 0.3, b: 0.3, rel: ENEMY, row: -1, css: '', team: null }));
  return o;
}

/** Sahip renkleri, dost/düşman ilişkisi ve komutan adları; yalnız değişince iş yapar */
function syncOwners(st, store) {
  const mine = st.players[store.myPlayerId]?.teamId;
  let dirty = false, row = 0;
  for (const id in st.players) {
    const p = st.players[id], o = owner(id);
    if (o.css !== p.color) { o.css = p.color; color.set(p.color); o.r = color.r; o.g = color.g; o.b = color.b; dirty = true; }
    o.rel = id === store.myPlayerId ? 0 : p.teamId && p.teamId === mine ? 1 : ENEMY;
    o.row = row < 8 ? row : -1;
    if (nameRows[row] !== p.nickname) { nameRows[row] = p.nickname; dirty = true; }
    row++;
  }
  if (!dirty) return;
  const g = nameCtx;
  g.clearRect(0, 0, 512, 512);
  g.font = '600 38px Cinzel, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const id in st.players) {
    const o = owners.get(id);
    if (o.row < 0) continue;
    const y = o.row * 64 + 32, name = st.players[id].nickname || '', w = Math.min(420, g.measureText(name).width);
    g.fillStyle = 'rgba(8,11,16,.62)';
    g.beginPath(); g.roundRect(256 - w / 2 - 34, y - 26, w + 60, 52, 10); g.fill();
    g.fillStyle = o.css; g.fillRect(256 - w / 2 - 34, y - 26, 9, 52);
    g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 5;
    g.strokeText(name, 260, y + 1, 420);
    g.fillStyle = '#fff3d6'; g.fillText(name, 260, y + 1, 420);
  }
  nameTex.needsUpdate = true;
}

// ---------------------------------------------------------------- sunucu paketi ve olaylar

function onState(st, ctx) {
  const store = ctx.store, now = performance.now();
  syncOwners(st, store);
  packetNo++;
  // Paketler arası gerçek süre: oyun saati farkı / hız çarpanı (varış zamanı titrer, buna güvenilmez)
  const span = clamp((st.elapsed - lastElapsed) / (store.timeScale || 1), 0.05, 0.5), fresh = st.elapsed > lastElapsed && now - lastPacketAt < 1500;
  const still = st.elapsed === lastElapsed;
  lastElapsed = st.elapsed; lastPacketAt = now;
  for (let i = 0; i < st.units.length; i++) {
    const u = st.units[i];
    if (!defs[u.t] || (u.t === 'commander' && u.o === store.myPlayerId)) continue;
    let r = byId.get(u.id);
    const isNew = !r;
    if (isNew) r = spawnRec(u);
    r.seen = packetNo;
    if (r.dead) {                                     // öldü sandık ama sunucuda yaşıyor
      if (fp.now - r.deadAt < 700) continue;
      r.dead = false; r.clip = '';
    }
    const own = owner(u.o);
    r.owner = u.o; r.own = own; r.rel = own.rel;
    if (u.hp < r.hp && !isNew) { r.barT = 4; if (r.flash < 0.35) r.flash = 0.35; }
    r.hp = u.hp; r.mhp = u.mhp;
    const x = lx2x(u.x), z = ly2z(u.y);
    if (!isNew && !still) {
      const moving = fresh && u.s !== 'idle' && u.s !== 'trapped';
      let vx = moving ? (x - r.sx) / span : 0, vz = moving ? (z - r.sz) / span : 0;
      const over = hypot(vx, vz) / r.top;                    // kalabalık itmesi hız sayılmaz, fark olarak yumuşakça erir
      if (over > 1) { vx /= over; vz /= over; }
      if (hypot(x - r.sx, z - r.sz) > 5 + 9 * span) { r.x = x; r.z = z; r.ex = r.ez = 0; r.y = ground(x, z); }     // ışınlandı
      r.sx = x; r.sz = z; r.at = now;
      // Yeni kestirim şu an görünen yerden başlar: fark kısa sürede erir, sıçrama olmaz
      r.tvx = vx; r.tvz = vz;
      r.ex = r.x - (x - vx * LEAD_MS / 1000); r.ez = r.z - (z - vz * LEAD_MS / 1000);
    } else if (isNew) r.at = now;
    r.sYaw = yawFromFacing(u.fx, u.fy);
    if (u.s !== r.state) {
      if (u.s === 'hurt') r.hurtAt = now;
      const stun = r.state === 'hurt' && now - r.hurtAt > 450;      // sersemlikten kalktı: sunucu da hazırlık payı verir (recover)
      if (stun) r.stunAt = now;
      if (u.s === 'attack' && (stun || now - r.hitAt > r.cd * 1.6)) r.hitAt = now - r.cd + strikeLead(r);      // vuruştan önce silahını kaldırır
      if (u.s === 'hurt' && r.hurt <= 0 && now - r.hitAt > r.cd * 1.2) startHurt(r);
      r.state = u.s;
    }
  }
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.seen === packetNo || r.seen < 0) continue;
    r.seen = -packetNo;                                // pakette yok: öldü; olay gelirse savrulma yönü ondan alınır
    byId.delete(r.id);
  }
}

const strikeLead = (r) => { const a = r.def.clips.attack; return Math.min(a.dur * 1000, r.cd) * a.hit; };
function startHurt(r) { r.hurt = r.def.clips.hurt.dur * 1.35; r.clip = r.clip === 'hurt' ? '' : r.clip; }

/** Olaylarda birim kimliği yok: aynı tür ve sahipten, olayın yerine en yakın kayıt */
function closest(kind, own, lx, ly, max, gone) {
  const x = lx2x(lx), z = ly2z(ly);
  let best = null, bd = max * max;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.kind !== kind || r.owner !== own || (gone ? r.seen !== -packetNo || r.dead : r.seen !== packetNo)) continue;
    const d = (r.sx - x) ** 2 + (r.sz - z) ** 2;
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

function strike(r) {
  const now = performance.now(), since = now - r.hitAt, gap = now - r.atkAt;
  if (r.stunAt < r.atkAt && gap > r.cd * 0.6 && gap < r.cd * 1.6 && gap > 300) r.cd += (gap - r.cd) * 0.5;     // gerçek vuruş aralığı (tik yuvarlaması, nara)
  r.hitAt = now + (r.striking || Math.abs(since) < 120 ? 0 : 60);        // hazırlıksız yakalandıysa silah 60 ms'de iner
  r.atkAt = now;
}

function onEvent(ev) {
  let r;
  switch (ev.type) {
    case 'melee': r = closest(ev.kind, ev.o, ev.x0, ev.y0, 1.6, false); if (r) strike(r); break;
    case 'proj': if (ev.kind === 'arrow' && (r = closest('archer', ev.o, ev.x0, ev.y0, 0.9, false))) strike(r); break;
    case 'death':
      if ((r = closest(ev.kind, ev.o, ev.x, ev.y, 3, true))) die(r, (ev.kx || 0) / LX, (ev.ky || 0) / LY, ev.kx || ev.ky ? 1.5 : 0);
      break;
    case 'fpSwing': if ((r = byId.get(ev.unitId))) strike(r); break;
    case 'warcry':
      for (let i = 0; i < list.length; i++) if (list[i].kind === 'commander' && list[i].owner === ev.ownerId && !list[i].dead) list[i].skill = list[i].def.clips.skill.dur;
      break;
  }
}

/** Komutanın kendi vuruşu: paket beklemeden tepki */
function onHit(h) {
  if (h.kind !== 'u') return;
  const r = byId.get(h.id);
  if (!r || r.dead) return;
  const dx = r.x - fp.p.x, dz = r.z - fp.p.z, d = hypot(dx, dz) || 1;
  r.hp = Math.max(0, r.hp - (h.dmg || 0));
  r.barT = 4; r.flash = 1;
  if (h.kill) { die(r, dx, dz, h.heavy ? 2.6 : 1.7); return; }
  startHurt(r);
  const k = (h.heavy ? 0.5 : 0.28) / d;             // geri sendeler, sonra yerini alır
  r.ex += dx * k; r.ez += dz * k;
}

// ---------------------------------------------------------------- kare

function setClip(r, name, blendSec) {
  if (r.clip === name) return;
  const loco = (name === 'walk' || name === 'run') && (r.clip === 'walk' || r.clip === 'run');
  if (r.clip) { r.B0 = r.A0; r.B1 = r.A1; r.tB = r.tA; r.w = 1; r.wk = 1 / blendSec; } else r.w = 0;
  if (!loco) r.phase = name === 'idle' || name === 'walk' || name === 'run' ? r.rnd : 0;
  r.clip = name;
}

/** r.at01 (klip içindeki yer, 0..1) -> doku satırları. Kare n'den sonra döngüde 0'a, tek atımlıkta sona bağlanır */
function setFrames(r, clip) {
  const phase = r.at01;
  let f = clip.loop ? (phase - Math.floor(phase)) * clip.n : clamp01(phase) * (clip.n - 1);
  if (f >= clip.n) f = 0;
  const i = Math.floor(f);
  r.A0 = clip.at + i;
  r.A1 = clip.at + (i + 1 < clip.n ? i + 1 : clip.loop ? 0 : i);
  r.tA = f - i;
}

/** every: kaç karede bir çağrıldığı (uzaktakiler seyrek poz değiştirir) */
function animate(r, every) {
  const D = r.def, C = D.clips, step = dt * every;
  if (r.w > 0) r.w = Math.max(0, r.w - step * r.wk);
  if (r.dead) { setClip(r, 'death', 0.09); r.at01 = (now - r.deadAt) / 1000 / C.death.dur; setFrames(r, C.death); return; }
  if (r.hurt > 0) {
    r.hurt -= step;
    setClip(r, 'hurt', 0.06);
    r.at01 = 1 - r.hurt / (C.hurt.dur * 1.35);
    setFrames(r, C.hurt);
    return;
  }
  if (r.skill > 0) { r.skill -= step; setClip(r, 'skill', 0.12); r.at01 = 1 - r.skill / C.skill.dur; setFrames(r, C.skill); return; }

  // Vuruş çevrimi: darbe karesi olay anına, sonraki hazırlık bir sonraki darbeye oturur; arada gardını tutar
  const a = C.attack, dur = Math.min(a.dur * 1000, r.cd);
  let s = now - r.hitAt;
  if (r.state === 'attack' && s > r.cd * 1.4) { r.hitAt += r.cd; s -= r.cd; }
  const follow = s < (1 - a.hit) * dur, ready = r.state === 'attack' && r.cd - s < a.hit * dur;
  r.striking = follow || ready;
  if (r.striking || (r.state === 'attack' && r.speed < 0.8)) {
    setClip(r, 'attack', 0.1);
    r.at01 = follow ? Math.max(0, a.hit + s / dur) : ready ? a.hit - (r.cd - s) / dur : 0;
    setFrames(r, a);
    return;
  }
  if (r.speed > (r.clip === 'idle' ? 0.45 : 0.25)) {
    const run = r.speed > D.runFrom * (r.clip === 'run' ? 0.85 : 1);
    setClip(r, run ? 'run' : 'walk', 0.16);
    const back = -r.vx * Math.sin(r.yaw) - r.vz * Math.cos(r.yaw) < 0 ? -1 : 1;
    r.phase += back * Math.min(MAX_CADENCE, r.speed / (run ? D.runLen : D.walkLen)) * step;      // adım, gerçekten alınan yola bağlı
    r.at01 = r.phase;
    setFrames(r, run ? C.run : C.walk);
    return;
  }
  const idle = r.state === 'idle2' && C.idle2 ? 'idle2' : r.state === 'trapped' ? 'hurt' : 'idle';
  setClip(r, idle, 0.2);
  r.phase += step / C[idle].dur * (0.9 + 0.2 * r.rnd);
  r.at01 = idle === 'hurt' ? 0.5 + 0.5 * Math.sin(now * 0.012 + r.rnd * 6) : r.phase;
  setFrames(r, C[idle]);
}

function move(r) {
  if (r.dead) {
    const t = (now - r.deadAt) / 1000, e = 1 - Math.exp(-t * 5);
    r.x = r.sx + r.kx * e; r.z = r.sz + r.kz * e;
    const hop = Math.abs(r.kx) + Math.abs(r.kz) > 0 && t < 0.4 ? Math.sin(t / 0.4 * Math.PI) * 0.22 : 0;
    r.lift = hop - Math.max(0, t - CORPSE_SEC + SINK_SEC) / SINK_SEC * 0.7;
    r.yaw = dampAngle(r.yaw, r.sYaw, 14, dt);
    r.speed = 0;
    return;
  }
  const t = Math.min(0.32, (now - r.at) / 1000 - LEAD_MS / 1000), ox = r.x, oz = r.z, e = hypot(r.ex, r.ez);
  // Kalan fark üstel erir; büyük farkta hızı sınırlı (kayar gibi atılmasın)
  const k = e > 0.001 ? 1 - Math.min(1 - Math.exp(-9 * dt), Math.max(5, e * 3) * dt / e) : 0;
  r.ex *= k; r.ez *= k;
  r.x = r.sx + r.tvx * t + r.ex; r.z = r.sz + r.tvz * t + r.ez;
  if (dt > 0) {
    const f = 1 - Math.exp(-14 * dt);
    r.vx += ((r.x - ox) / dt - r.vx) * f; r.vz += ((r.z - oz) / dt - r.vz) * f;
    r.speed = hypot(r.vx, r.vz);
  }
  r.yaw = dampAngle(r.yaw, r.sYaw, 11, dt);
}

function write(r, set) {
  const o = set.n * F, a = set.data, c = r.own;
  a[o] = r.x; a[o + 1] = r.y; a[o + 2] = r.z; a[o + 3] = r.yaw;
  a[o + 4] = r.A0; a[o + 5] = r.A1; a[o + 6] = r.dist > 60 ? 0 : r.tA; a[o + 7] = r.w;
  a[o + 8] = r.B0; a[o + 9] = r.B1; a[o + 10] = r.tB; a[o + 11] = r.flash * r.flash;
  a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = r.dead ? 0 : r.rel === ENEMY ? r.def.rim : 0.55;
  set.n++;
}

function mark(r) {
  if (marks.n === marks.cap || !r.show) return;
  const real = shadowEnd > 0 ? 1 - smoothstep(shadowEnd * 0.8, shadowEnd, r.dist) : 0;
  const sink = r.dead ? clamp01((CORPSE_SEC - (now - r.deadAt) / 1000) / SINK_SEC) : 1;
  const o = marks.n++ * 8, a = marks.data;
  a[o] = r.x; a[o + 1] = r.y + 0.035 + r.dist * 0.0012; a[o + 2] = r.z; a[o + 3] = r.def.w * 1.35;
  a[o + 4] = 0.01; a[o + 5] = 0.012; a[o + 6] = 0.02;
  a[o + 7] = (0.62 - 0.3 * real) * sink * (1 - smoothstep(far * 0.7, far, r.dist));
}

function plate(kind, r, up, w, h, a, b, cr, cg, cb, alpha) {
  if (plates.n === plates.cap) return;
  const o = plates.n++ * 12, d = plates.data;
  d[o] = r.x; d[o + 1] = r.y + r.h + up; d[o + 2] = r.z; d[o + 3] = kind;
  d[o + 4] = w; d[o + 5] = h; d[o + 6] = a; d[o + 7] = b;
  d[o + 8] = cr; d[o + 9] = cg; d[o + 10] = cb; d[o + 11] = alpha;
}

function label(r) {
  if (r.barT > 0) r.barT -= dt;
  const hp = clamp01(r.hp / r.mhp);
  r.hpGhost = r.hpGhost < hp ? hp : damp(r.hpGhost, hp, 3.5, dt);
  const hero = r.kind === 'commander', foe = r.rel === ENEMY, d = r.dist;
  // Can çubuğu: yaralı ya da az önce vurulmuş yakındakiler; komutanlarda hep
  let bar = 1 - smoothstep(hero ? 38 : foe ? 15 : 9, hero ? 46 : foe ? 19 : 12, d);
  if (!hero && r.barT <= 0) bar *= hp < 0.995 ? 0.75 : 0;
  if (bar > 0.02) {
    if (foe) plate(0, r, 0.2, hero ? 0.55 : 0.27, hero ? 0.034 : 0.026, hp, r.hpGhost, 0.62, 0.035, 0.02, bar);
    else plate(0, r, 0.2, hero ? 0.55 : 0.27, hero ? 0.034 : 0.026, hp, r.hpGhost, 0.07, 0.36, 0.11, bar);
  }
  if (hero && bar > 0.02 && r.own.row >= 0) plate(2, r, 0.2, 1.2, 0.15, r.own.row, 0, 1, 1, 1, bar);
  // Can çubuğu görünmeyen düşmanın üstünde küçük kızıl flama: hangi kümenin düşman olduğu bir bakışta okunur
  if (foe && !hero) {
    const m = (1 - clamp01(bar * 2)) * (1 - smoothstep(70, 95, d));
    if (m > 0.02) plate(1, r, 0.28, 0.07, 0.06, 0, 0, 0.95, 0.05, 0.02, m * 0.85);
  }
}

function update(ctx) {
  const Q = ctx.quality, cam = ctx.camera, cp = cam.position;
  now = fp.now; dt = fp.dt;
  cam.updateMatrixWorld();
  frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  shadowEnd = Q.shadows ? (Q.shadowSize >= 2048 ? 27 : 19) : 0;
  far = Q.drawDist;
  const near = Q.unitHiDist * hiScale;
  let hi = 0;
  marks.n = plates.n = 0;

  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (r.seen < 0 && !r.dead) die(r, 0, 0, 0);         // ölüm olayı gelmedi (olay sınırı, elenme): sessizce düşer
    if (r.dead && now - r.deadAt > CORPSE_SEC * 1000) {
      if (byId.get(r.id) === r) byId.delete(r.id);
      list[i] = list[list.length - 1]; list.pop();
      free.push(r);
      continue;
    }
    if (r.flash > 0) r.flash = Math.max(0, r.flash - dt * 6);
    move(r);
    const dx = r.x - cp.x, dy = r.y - cp.y, dz = r.z - cp.z, d = (r.dist = Math.sqrt(dx * dx + dy * dy + dz * dz));
    const c = sphere.center;
    c.x = r.x; c.y = r.y + 0.7; c.z = r.z;
    sphere.radius = d < 35 ? 3.4 : 2;                   // kamera bu kareden sonra oynar; yakındakinin gölgesi kadraja girebilir
    r.show = d < far && frustum.intersectsSphere(sphere);
    if (r.show || (fp.frame + r.id) % 8 === 0) r.y = ground(r.x, r.z) + r.lift;      // görünmeyenin yüksekliği seyrek tazelenir
    // Uzaktaki her karede değil, seyrek poz değiştirir; görünmeyen yalnız zamanını tutar
    const every = d < 35 ? 1 : d < 70 ? 2 : 4;
    if (every === 1 || (fp.frame + r.id) % every === 0) animate(r, every);
    if (!r.show) continue;
    r.lod = d < near * (r.lod ? 1.1 : 1) * (r.kind === 'commander' ? 0.6 : 1) && hi < CAP_HI ? 1 : 0;
    hi += r.lod;
    r.cast = d < shadowEnd;
    mark(r);
    if (!r.dead) label(r);
  }
  hiScale = clamp(hiScale + (hi > HI_BUDGET ? -0.02 : 0.004), 0.35, 1);

  for (let k = 0; k < KINDS.length; k++) { const D = defs[KINDS[k]]; if (D) D.hi.n = D.lo.n = 0; }
  // Gölge verenler tamponun başına: gölge geçişi yalnız onları çizer
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r.show || r.cast === (pass === 1)) continue;
      const s = r.lod ? r.def.hi : r.def.lo;
      if (s.n < s.cap) write(r, s);
    }
    if (pass === 0) for (let k = 0; k < KINDS.length; k++) { const D = defs[KINDS[k]]; if (D) { D.hi.casters = D.hi.n; D.lo.casters = D.lo.n; } }
  }
  for (let k = 0; k < KINDS.length; k++) { const D = defs[KINDS[k]]; if (D) { D.hi.commit(); D.lo.commit(); } }
  marks.commit(); plates.commit();
}

// ---------------------------------------------------------------- modül

const units = {
  name: 'units',

  async init(ctx) {
    ctxRef = ctx;
    ctx.units = units;
    await Promise.all(KINDS.map((k) => loadKind(k, ctx.root)));

    const flat = new THREE.BufferGeometry();
    flat.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    flat.setIndex([0, 1, 2, 0, 2, 3]);
    marks = instanced(flat, new THREE.ShaderMaterial({ vertexShader: BLOB_VERT, fragmentShader: BLOB_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), CAP_MARK, 8);
    marks.mesh.name = 'birlik gölgeleri'; marks.mesh.renderOrder = 1;

    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    nameCtx = cv.getContext('2d');
    nameTex = new THREE.CanvasTexture(cv);
    nameTex.flipY = false; nameTex.premultiplyAlpha = true;
    nameRows = [];
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    plates = instanced(quad, new THREE.ShaderMaterial({ vertexShader: PLATE_VERT, fragmentShader: PLATE_FRAG, uniforms: { names: { value: nameTex } }, transparent: true, depthWrite: false }), CAP_MARK, 12);
    plates.mesh.name = 'birlik levhaları'; plates.mesh.renderOrder = 20;
    ctx.root.add(marks.mesh, plates.mesh);
  },

  enter() {
    clearUnits();
    offs = [on('event', onEvent), on('hit', onHit)];
  },

  onState,
  update,

  exit() {
    for (const off of offs) off();
    offs = [];
  },

  dispose(ctx) {
    this.exit();
    clearUnits();
    owners.clear();
    for (const k in defs) {
      const D = defs[k];
      D.tex.dispose();
      for (const s of [D.hi, D.lo]) { s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh.customDepthMaterial.dispose(); s.mesh.removeFromParent(); }
      delete defs[k];
    }
    for (const s of [marks, plates]) { s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.mesh.removeFromParent(); }
    nameTex.dispose();
    marks = plates = nameTex = nameCtx = null;
    free.length = 0;
    if (ctx.units === units) ctx.units = null;
  },

  near(x, z, r, out) {
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (u.dead || u.seen < 0) continue;
      const dx = u.x - x, dz = u.z - z;
      if (dx * dx + dz * dz <= r * r) out[n++] = u;
    }
    out.length = n;
    return n;
  },

  get(id) { const r = byId.get(id); return r && !r.dead ? r : null; },

  screenHead(id) {
    const r = byId.get(id), cam = ctxRef.camera, el = ctxRef.canvas;
    screen.visible = false;
    if (!r || r.dead) return screen;
    head.set(r.x, r.y + r.h + 0.15, r.z);
    screen.dist = head.distanceTo(cam.position);
    head.project(cam);
    screen.x = (head.x * 0.5 + 0.5) * el.clientWidth; screen.y = (0.5 - head.y * 0.5) * el.clientHeight;
    screen.visible = head.z < 1 && Math.abs(head.x) < 1 && Math.abs(head.y) < 1;
    return screen;
  },

  /** Denetim için: çizilen birim sayıları */
  stats() {
    let hi = 0, lo = 0;
    for (const k in defs) { hi += defs[k].hi.n; lo += defs[k].lo.n; }
    return { units: list.length, hi, lo, plates: plates.n, hiScale };
  },
};

function clearUnits() {
  for (let i = 0; i < list.length; i++) free.push(list[i]);
  list.length = 0;
  byId.clear();
  lastElapsed = 0;
}

export default units;
