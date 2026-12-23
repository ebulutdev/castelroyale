// Komutan gözü — yapılar: kaleler, kamplar, karakollar, kuleler, duvarlar, kurt inleri, totemler ve kendi kapanlarımız.
//
// Her model tek örnekli ağdır (yakın + uzak kademe). Kayıtlar store'dan 100 ms'de bir eşitlenir; her karede yalnız
// görünenler ağlara yazılır ve içerik değişmediyse ekran kartına hiçbir şey gönderilmez.
//
// Çarpışma (motion.js için), yalnız yapı eklenip çıkınca yeniden yazılır:
//   structures.colliders = { version, count, discs }   discs: Float32Array, yapı başına 4 değer: x, z, rx, rz (metre)
//   Yarıçaplar sunucunun komutanı ittiği dairelerdir (config.heroControl.push, mantıksal birim) → metrede elips.
//   Komutanın MERKEZİ elipsin dışında kalmalı (komutanın kendi yarıçapı eklenmiş haldedir). Yan yana duvarların
//   elipsleri birbirine biner, ayrıca duvar kutusu gerekmez.
// Dalış (dive.js) için: structures.topAt(x, z, pay) → o noktadaki yapının tepe yüksekliği ya da -Infinity.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { lx2x, ly2z, grid2x, grid2z, LX, LY } from './coords.js';
import { loadBitmap } from './pack.js';
import { compute, slicer } from './jobs.js';
import { hypot, clamp, clamp01, smoothstep, noise1, hash, scratch } from './mathpool.js';
import { FIRES, CHIMNEYS } from './structures_data.js';

const DIR = new URL('../../assets/fp/struct_', import.meta.url).href;
const KIND = { 11: 'camp_knight', 12: 'camp_archer', 13: 'camp_mine', 14: 'camp_cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
const DEF = { 3: 'def_archer', 4: 'def_fire', 5: 'def_double', 6: 'def_catapult' };
const ARMS = [['px', 1, 0], ['nx', -1, 0], ['py', 0, 1], ['ny', 0, -1]];
const NEUTRAL = '#8c8a82';           // sahipsiz bölgede kalan yapı (scene.js _ownerColorInt ile aynı)
const DYING = 1.5;                   // sn, yıkılma
const FX_CAP = 512, BAR_CAP = 24;
const TAN0 = Math.tan(36 * Math.PI / 180);   // 72° görüş: uzaklık eşikleri buna göredir, dar açıda ölçeklenir

const recs = new Map();              // yapı id -> kayıt
const all = [];                      // aynı kayıtlar düz listede: karede dolaşırken bellek ayrılmaz
const cells = new Map();             // duvar/kule hücresi -> kayıt
const models = new Map();            // ad -> model
const queue = [];                    // sonradan yüklenecek modeller
let ctx = null, group = null, busy = false, fresh = true, stamp = 0, uid = 0, life = 0;      // life: kapanınca artar, süren yükleme kendini bırakır
let depthMat = null, fx = null, bars = null, lights = [];
const colliders = { version: 0, count: 0, discs: new Float32Array(4 * 512) };
const U = { uTime: { value: 0 }, uGlow: { value: 1 }, uSnow: { value: 0 }, uWind: { value: 0.3 }, uNight: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } };
const { m: [vp], v: [bp], c: [col] } = scratch('structures');
const frustum = new THREE.Frustum(), ball = new THREE.Sphere();

// ---------------------------------------------------------------- malzeme

const VERT_PARS = /* glsl */`
attribute vec4 aExt, aTeam, aFx; attribute float aWave;
#ifdef LOW
attribute vec3 aCol; varying vec3 vBase;
#endif
uniform float uTime, uWind; varying vec4 vExt, vTeam, vFx; varying vec3 vObj; varying float vUp;`;
const VERT_MAIN = /* glsl */`
#include <begin_vertex>
vExt = aExt; vTeam = aTeam; vFx = aFx; vObj = position; vUp = normal.y;
#ifdef LOW
vBase = aCol;
#endif
if (aWave > 0.0) {
  float a = aFx.z * 40.0 + position.y * 3.2 + (position.x + position.z) * 4.0;
  transformed += normal * aWave * (0.05 + 0.09 * uWind) * (sin(uTime * (2.2 + uWind * 3.0) + a) + 0.5 * sin(uTime * 5.3 - a * 1.7));
}`;
const FRAG_PARS = /* glsl */`
#ifdef LOW
varying vec3 vBase;
#endif
uniform float uGlow, uSnow, uNight; varying vec4 vExt, vTeam, vFx; varying vec3 vObj; varying float vUp;
float sGlow, sTeam;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;
// Takım rengi: maske + mavi doku → parlaklığı korunup sahibin rengine çevrilir
const FRAG_MAIN = /* glsl */`
#ifdef LOW
diffuseColor.rgb = pow(max(vBase, 0.0), vec3(2.2));
#else
#include <map_fragment>
#endif
{
  vec3 c = diffuseColor.rgb;
  float blue = vExt.z * smoothstep(1.15, 1.6, c.b / max(max(c.r, c.g), 0.002));
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(mix(vec3(lum), c, vTeam.w), mix(vTeam.rgb, vec3(dot(vTeam.rgb, vec3(0.2126, 0.7152, 0.0722))), 0.22) * min(lum / 0.165, 2.0), blue);
  sGlow = step(vExt.x, 0.3) * (1.0 - blue) * smoothstep(0.4, 0.65, c.r) * smoothstep(0.34, 0.24, c.b / max(c.r, 0.001)) * smoothstep(0.72, 0.6, c.g / max(c.r, 0.001));
  if (vFx.y > 0.0) {                       // hasar: is ve yanık lekeleri
    float s = n3(vObj * 3.1 + vFx.z * 50.0) * 0.65 + n3(vObj * 9.0) * 0.35;
    float k = smoothstep(1.02 - vFx.y, 1.32 - vFx.y, s + 0.18);
    c = mix(c, c * vec3(0.18, 0.16, 0.14), k * 0.9); sGlow *= 1.0 - k;
  }
  sTeam = blue;                            // gölgede de takım rengi okunsun diye biraz ışır
  if (uSnow > 0.001) c = mix(c, vec3(0.80, 0.85, 0.92), uSnow * smoothstep(0.35, 0.75, vUp + (n3(vObj * 7.0) - 0.5) * 0.35) * (1.0 - sGlow));
  diffuseColor.rgb = c;
}`;

function patchShader(sh) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', VERT_MAIN);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
    .replace('#include <map_fragment>', FRAG_MAIN)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vExt.y, 0.3, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vExt.x * 0.45;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * (sGlow * uGlow + sTeam * mix(0.3, 0.04, uNight)) + vec3(1.0, 0.62, 0.34) * vFx.x * 0.4;');
}

function makeMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 });
  if (!map) m.defines.LOW = 1;
  m.onBeforeCompile = patchShader;
  return m;
}

// ---------------------------------------------------------------- model yükleme

function toGeometry(A) {
  const g = new THREE.BufferGeometry();
  const four = (arr) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(arr, 4), 3, 0, true);   // 3 + 1 bayt: hizalı
  g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
  g.setAttribute('normal', four(A.nrm));
  g.setAttribute('aExt', new THREE.BufferAttribute(A.ext, 4, true));
  g.setAttribute('aWave', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(A.wave, 4), 1, 0, true));
  if (A.uv) g.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2)); else g.setAttribute('aCol', four(A.col));
  g.setIndex(new THREE.BufferAttribute(A.idx, 1));
  return g;
}

/** Bir kademenin örnekli ağı. ids: son karede yazılan kayıt sürümleri (değişmediyse yükleme yok) */
function makeMesh(geo, mat, cap, shadow) {
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = shadow; mesh.receiveShadow = true;
  mesh.customDepthMaterial = depthMat;
  const team = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), fxa = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  team.setUsage(THREE.DynamicDrawUsage); fxa.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aTeam', team); geo.setAttribute('aFx', fxa);
  group.add(mesh);
  return { mesh, cap, n: 0, last: 0, dirty: false, ids: new Float64Array(cap), mat: mesh.instanceMatrix.array, team: team.array, fx: fxa.array, teamA: team, fxA: fxa };
}

let lowMat = null;

function model(name) {
  let m = models.get(name);
  if (!m) models.set(name, (m = { name, ready: false, asked: false, top: 1, rad: 1, hi: null, lo: null, tex: null, burn: [] }));
  return m;
}

/** Modelleri yükle: geometri ayrı iş parçacığında hazırlanır, dokular dilim dilim ekran kartına geçer */
async function loadModels(names) {
  const id = life, image = (n) => loadBitmap(`${DIR}${n}.webp`, { imageOrientation: 'flipY', ...(ctx.quality.tier === 'eco' && !n.startsWith('wall') ? { resizeWidth: 512, resizeHeight: 512, resizeQuality: 'medium' } : {}) });
  const [data, bmps] = await Promise.all([compute('./structures_data.js', { dir: DIR, names }), Promise.all(names.map((n) => image(n).catch(() => null)))]);
  const breathe = slicer();
  for (let i = 0; i < names.length; i++) {
    const name = names[i], bmp = bmps[i], D = data[name];
    if (id !== life || D.fail || !bmp) {             // arada kapandıysa sessizce bırak
      bmp?.close();
      if (id === life) console.warn(`[fp] yapı modeli yüklenemedi: ${name}`, D.fail || 'doku');
      continue;
    }
    const tex = new THREE.Texture(bmp), m = model(name);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ctx.quality.tier === 'high' ? 8 : 4;
    tex.onUpdate = () => { bmp.close(); tex.onUpdate = null; };       // ekran kartında: ana bellekteki kopya gerekmez
    tex.needsUpdate = true;
    ctx.renderer.initTexture(tex);
    const cap = /^(wall|def)/.test(name) ? 384 : 64;
    m.top = D.top; m.rad = D.rad; m.tex = tex; m.burn = D.burn;
    m.hi = makeMesh(toGeometry(D.hi), makeMaterial(tex), cap, true);
    m.lo = makeMesh(toGeometry(D.lo), lowMat, cap, false);
    m.ready = true;
    await breathe();
  }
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

/** 2B oyundaki ölçek × manifestteki birim ölçek (scene.js _composeStructures ile aynı katsayılar) */
function scaleOf(code, lv) {
  const B = ctx.store.manifest?.blitz_structures, grow = 1 + (lv - 1) * 0.025, sfx = lv > 1 ? `_lv${lv}` : '';
  if (code === 15) return 0.33 * grow * (B?.[`scout_tower_${lv}`]?.k ?? [0, 1.931, 1.763, 1.581, 1.926, 1.432][lv]);   // k'si olmayanlar sprite'tan ölçüldü
  if (code === 16) return (lv >= 5 ? 0.30 : lv >= 4 ? 0.31 : 0.32) * grow * (B?.[`c_lumber${sfx}`]?.k ?? 2.2);
  if (code === 17) return 0.32 * 1.3845 * 1.3 * grow;
  return 1;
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
    hitAt: -1e9, hitPow: 0, flashAt: -1e9, popAt: -1e9, dieAt: 0, damage: 0, team: new Float32Array([0.5, 0.5, 0.5, 1]), push: 0, parts: [], dist: 1e9, enemy: false,
  };
  recs.set(id, r); all.push(r);
  return r;
}

function drop(k) { recs.delete(all[k].id); all.splice(k, 1); }

const setPart = (r, i, name) => { r.parts[i] = want(name); };

/** Bu kareden itibaren kaydın görünüşü değişti: ağlara yeniden yazılsın */
const touch = (r) => { r.uid = ++uid; };

function place(r, name, x, z, k, push) {
  const m = want(name);
  r.name = name; r.x = x; r.z = z; r.k = k; r.push = push;
  r.parts.length = 0;
  r.parts.push(m);
  r.r = m.rad * k; r.top = m.top * k;
  r.y = groundY(x, z, Math.min(1, r.r));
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
        place(r, m.name, grid2x(s.gx + c, s.gy + c), grid2z(s.gx + c, s.gy + c), scaleOf(s.code, lv),
          push ? (s.code === 99 ? push.castle : camp ? push.camp : s.code <= 2 ? push.wall : push.tower) : 15);
        moved = true; if (s.code <= 6) walls = true;
        if (lv < 5 && s.code > 6) want(modelName(s.code, lv + 1));
      }
    }
    const neutral = s.code !== 99 && s.zoneId >= 0 && zo.length > 0 && zo[s.zoneId] !== s.ownerId;
    const color = neutral ? NEUTRAL : players?.[s.ownerId]?.color || (s.ownerId === me ? '#2e86de' : '#e03c3c');
    if (r.color !== color || r.owner !== s.ownerId) { if (r.owner !== s.ownerId) walls = true; r.owner = s.ownerId; r.color = color; r.neutral = neutral; setTeam(r, color, neutral ? 0.45 : 1); }
    r.enemy = (players?.[s.ownerId]?.teamId ?? s.ownerId) !== myTeam;
    setHp(r, s.hp, s.maxHp, now);
  }

  const dens = st.wolfDens;
  if (dens) for (let i = 0; i < dens.length; i++) moved = syncDen(dens[i], now, push) || moved;
  const traps = players?.[me]?.traps;
  if (traps) for (let i = 0; i < traps.length; i++) {
    const t = traps[i], id = `t${t.id}`, name = t.armed ? 'trap' : 'trap_sprung';
    const r = recs.get(id) || newRec(id);
    r.stamp = stamp; r.dieAt = 0;
    if (r.name !== name) { place(r, name, lx2x(t.wx), ly2z(t.wy), 0.701, 0); r.code = 0; setTeam(r, NEUTRAL, 1); }
  }

  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (r.stamp === stamp || r.dieAt) continue;
    moved = walls = true;
    if (fresh || r.code <= 0) drop(k--); else r.dieAt = now;
  }
  if (walls) linkWalls();
  if (moved) writeColliders();
  if (queue.length) drain();
  fresh = false;
  buildFx(now);
}

function setHp(r, hp, mhp, now) {
  if (hp < r.hp - 0.5 && !fresh) {
    // Parlama ve titreme giden canın payı kadardır; kuşatmada her pakette yeniden başlamaz
    const pow = clamp((r.hp - hp) / mhp * 9, 0.12, 1);
    r.hitAt = now;
    if (now - r.flashAt > 420 || pow > r.hitPow * 1.5) { r.flashAt = now; r.hitPow = pow; }
  }
  r.hp = hp; r.mhp = mhp;
  const f = mhp > 0 ? hp / mhp : 1, dmg = f > 0.7 ? 0 : Math.round((0.7 - f) / 0.7 * 12) / 12 * 0.85;
  if (dmg !== r.damage) { r.damage = dmg; touch(r); }
}

function syncDen(d, now, push) {
  const id = `d${d.z}`, name = d.dead ? 'den_ruined' : 'den';
  let r = recs.get(id), moved = false;
  if (!r) r = newRec(id);
  r.stamp = stamp;
  if (r.name !== name && (r.name === '' || want(name).ready)) {
    if (r.name && !fresh) r.popAt = now;
    place(r, name, lx2x(d.wx), ly2z(d.wy), 0.56 * 1.524 * (d.dead ? 0.96 : 1), push ? (d.dead ? push.denRuined : push.den) : 24);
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
        place(t, 'totem', x, z, 0.701, 0);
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

/** Komşu duvar ve kuleler kollarla bağlanır */
function linkWalls() {
  cells.clear();
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (r.code >= 1 && r.code <= 6 && !r.dieAt) cells.set(cellKey(r.gx, r.gy), r);
  }
  for (const r of cells.values()) {
    const mat = r.code === 1 ? 'wood' : 'stone';
    let n = 1;
    for (let i = 0; i < ARMS.length; i++) {
      const A = ARMS[i], nb = cells.get(cellKey(r.gx + A[1], r.gy + A[2]));
      if (nb && nb.owner === r.owner) setPart(r, n++, `wall_${mat}_${A[0]}`);
    }
    if (r.parts.length !== n) r.parts.length = n;
    touch(r);
  }
}

function writeColliders() {
  let n = 0;
  for (let k = 0; k < all.length; k++) if (all[k].push && !all[k].dieAt) n++;
  if (n * 4 > colliders.discs.length) colliders.discs = new Float32Array(n * 6);
  const d = colliders.discs;
  n = 0;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    if (!r.push || r.dieAt) continue;
    d[n] = r.x; d[n + 1] = r.z; d[n + 2] = r.push / LX; d[n + 3] = r.push / LY;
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
    if (r.dieAt || r.code === 0) continue;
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
    s *= iDat.z > 0.5 ? vec2(1.3, 1.7) : vec2(0.85, 1.3) * (0.92 + 0.16 * h1(floor(uTime * 9.0 + seed * 50.0)));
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
      float u = c.x * 2.0, yy = y - 0.22 * u * u, m = n2(vec2(vUv.x * 5.0 + vD.y * 31.0, y * 2.6 - uTime * 2.6)) * 0.62 + n2(vec2(vUv.x * 12.0 - vD.y * 7.0, y * 6.0 - uTime * 4.4)) * 0.38;
      float d = (1.0 - u * u) * (1.12 - yy * 0.95) - m * (0.45 + yy * 1.0), g = smoothstep(0.0, 0.32, d) * smoothstep(0.0, 0.16, yy);
      vec3 b = mix(vec3(0.95, 0.10, 0.01), vec3(1.0, 0.42, 0.06), smoothstep(0.05, 0.35, d)); b = mix(b, vec3(1.0, 0.72, 0.24), smoothstep(0.35, 0.75, d));
      o = vec4(b * g * (1.0 - 0.1 * uNight), g * 0.7) * vA;
    } else {
    float f = smoothstep(w, w * 0.35, abs(x)) * smoothstep(1.0, 0.45, y + (n - 0.5) * 0.9), core = smoothstep(w * 0.62, 0.0, abs(x)) * (1.0 - y * 1.15);
    vec3 k = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.52, 0.10), smoothstep(0.05, 0.5, f)); k = mix(k, vec3(1.0, 0.74, 0.26), clamp(core, 0.0, 1.0) * 0.8);
    o = vec4(k * f * (1.15 + 1.5 * uNight), f * 0.85) * vA;
    }
  } else if (vD.x > 1.5 && vD.x < 2.5) {
    float r = max(0.0, 1.0 - length(c) * 2.0);
    o = vec4(vec3(1.0, 0.46, 0.14) * r * r * vA * (0.9 + 0.1 * sin(uTime * 11.0 + vD.y * 60.0)), 0.0);
  } else {
    float d = length(c) * 2.0, n = n2(c * 5.0 + vD.y * 40.0) * 0.6 + n2(c * 11.0 - vD.y * 20.0) * 0.4;
    float a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.7) * vA;
    vec3 k = vD.x > 2.5 ? vec3(0.42, 0.36, 0.29) : mix(vec3(0.42), vec3(0.075), step(1.0, vD.w));     // yoğun duman = yangın, kara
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

const near = [0, 1, 2].map(() => ({ d: 0, x: 0, y: 0, z: 0, s: 0 }));   // oyuncuya en yakın ateşler

/** Alev ve duman konumları 100 ms'de bir yazılır; hareketleri gölgelendiricidedir */
function buildFx(now) {
  const { x: px, z: pz } = fp.p, far = ctx.quality.tier === 'eco' ? 30 : 60, night = U.uNight.value;
  fx.n = 0;
  for (const n of near) { n.d = 16 * 16; n.s = 0; }
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    const m = r.parts[0], d = hypot(r.x - px, r.z - pz);
    if (!m?.ready || d > far * 1.6) continue;
    if (r.dieAt) {
      const n = r.code <= 2 ? 6 : 16, s = clamp(r.r * 0.75, 0.35, 1.5);
      for (let i = 0; i < n; i++) addFx(3, r.x, r.y + 0.1, r.z, s, hash(i * 13 + r.idx), r.dieAt / 1000 % 3600, 0.75);
      continue;
    }
    if (d < far && !(r.neutral && r.code !== 17)) {
      const F = FIRES[r.name];
      if (F) for (let i = 0; i < F.length; i++) {
        const f = F[i], x = r.x + f[0] * r.k, y = r.y + f[1] * r.k, z = r.z + f[2] * r.k, s = f[3] * r.k, seed = r.seed + i * 0.37;
        addFx(0, x, y, z, s, seed, 0, 1);
        if (night > 0.05) addFx(2, x, y + s * 0.5, z, s * 3.4 + 0.5, seed, 0, 0.26 * night);
        const q = (x - px) ** 2 + (z - pz) ** 2 - s * 6;
        for (let k = 0; k < 3; k++) if (q < near[k].d) {
          for (let j = 2; j > k; j--) Object.assign(near[j], near[j - 1]);
          const o = near[k]; o.d = q; o.x = x; o.y = y + 0.25; o.z = z; o.s = Math.min(1.6, 0.6 + s * 1.6);
          break;
        }
      }
      const C = CHIMNEYS[r.name];
      if (C) for (let i = 0; i < 6; i++) addFx(1, r.x + C[0] * r.k, r.y + C[1] * r.k, r.z + C[2] * r.k, 0.42, r.seed + i / 6, 1.9, 0.32);
    }
    if (r.damage > 0.3 && r.code > 2) {                       // ağır hasar: kara duman, sonra alev
      const n = r.damage > 0.5 ? 9 : 5, h = r.code === 17 ? 0.9 : r.top * 0.68, B = m.burn;
      for (let i = 0; i < n; i++) addFx(1, r.x + (hash(r.idx + i) - 0.5) * r.r * 0.8, r.y + h, r.z + (hash(r.idx * 3 + i) - 0.5) * r.r * 0.8, 0.8, r.seed + i / n, 3.4, 1.0);
      if (r.damage > 0.5) for (let i = 0, k = r.code <= 6 ? 2 : 4; i < k && i < B.length; i++) addFx(0, r.x + B[i][0] * r.k, r.y + B[i][1] * r.k, r.z + B[i][2] * r.k, 0.36 + 0.09 * r.top, r.seed + i * 0.31, 1, 1);
    }
  }
  fx.g.instanceCount = fx.n;
  fx.a.needsUpdate = fx.b.needsUpdate = true;
}

/** Gece en yakın üç ateş çevresini aydınlatır; kaynak değişince ışık sönüp yeni yerinde yanar */
function updateLights(dt) {
  for (let i = 0; i < lights.length; i++) {
    const L = lights[i], n = near[i], u = L.userData;
    const same = n.s > 0 && Math.abs(L.position.x - n.x) + Math.abs(L.position.z - n.z) < 0.05;
    const goal = same ? n.s * U.uNight.value : 0;
    u.v += clamp(goal - u.v, -dt * 5, dt * 3);
    if (!same && u.v < 0.02 && n.s > 0) L.position.set(n.x, n.y, n.z);
    L.intensity = u.v * 5 * (1 + 0.16 * noise1(fp.now * 0.011, i + 1));
  }
}

// ---------------------------------------------------------------- can göstergesi

const BAR_VERT = /* glsl */`
attribute vec4 iPos, iDat; uniform float uAspect; varying vec2 vUv; varying vec4 vD; varying float vHp;
void main() {
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); float w = clamp(-mv.z * 0.09, 0.45, 1.6);
  mv.xy += position.xy * vec2(w, w * 0.13); vUv = position.xy + 0.5; vD = iDat; vHp = iPos.w;
  gl_Position = projectionMatrix * mv;
}`;
const BAR_FRAG = /* glsl */`
varying vec2 vUv; varying vec4 vD; varying float vHp;
void main() {
  vec2 p = vUv * vec2(1.0, 0.13); float px = fwidth(p.x);
  vec2 q = abs(p - vec2(0.5, 0.065)) - vec2(0.5, 0.065) + 0.022; float d = length(max(q, 0.0)) - 0.022;
  float a = 1.0 - smoothstep(-px, 0.0, d), in1 = 1.0 - smoothstep(-0.016 - px, -0.016, d);
  float x = (p.x - 0.09) / 0.89, lit = 1.0 - smoothstep(vHp, vHp + px * 1.5, x);
  vec3 hp = mix(mix(vec3(0.75, 0.05, 0.03), vec3(0.85, 0.42, 0.05), smoothstep(0.1, 0.45, vHp)), vec3(0.16, 0.55, 0.12), smoothstep(0.45, 0.8, vHp));
  vec3 c = mix(vec3(0.012, 0.016, 0.022), hp * (0.75 + 0.5 * vUv.y), lit * step(0.0, x));
  c = mix(c, vD.rgb, step(p.x, 0.078)); c = mix(vec3(0.006, 0.008, 0.012), c, in1);
  a *= vD.a * mix(0.75, 0.95, in1);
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
    b[i] = r.team[0]; b[i + 1] = r.team[1]; b[i + 2] = r.team[2]; b[i + 3] = smoothstep(reach, reach * 0.82, r.dist) * smoothstep(0.6, 1.6, d - r.r * 0.5);
    n++;
  }
  bars.g.instanceCount = n;
  bars.mesh.visible = n > 0;
  if (n) bars.a.needsUpdate = bars.b.needsUpdate = true;
}

// ---------------------------------------------------------------- kare

/** Bir parçayı ağın sıradaki yuvasına yaz */
function writeInstance(L, r, id, x, y, z, s, sy, tilt, flash) {
  const i = L.n++;
  L.ids[i] = id; L.dirty = true;
  const m = L.mat, o = i * 16, q = i * 4;
  // Ölçek + (yıkılırken) X ekseninde eğilme
  const c = Math.cos(tilt), n = Math.sin(tilt);
  m[o] = s; m[o + 1] = m[o + 2] = m[o + 3] = 0;
  m[o + 4] = 0; m[o + 5] = sy * c; m[o + 6] = sy * n; m[o + 7] = 0;
  m[o + 8] = 0; m[o + 9] = -s * n; m[o + 10] = s * c; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
  L.team[q] = r.team[0]; L.team[q + 1] = r.team[1]; L.team[q + 2] = r.team[2]; L.team[q + 3] = r.team[3];
  L.fx[q] = flash; L.fx[q + 1] = r.dieAt ? 0.9 : r.damage; L.fx[q + 2] = r.seed; L.fx[q + 3] = 0;
}

function flush(L, shadow) {
  if (L.n !== L.last || L.dirty) {
    L.last = L.mesh.count = L.n;
    L.mesh.visible = L.n > 0;
    if (L.dirty) L.mesh.instanceMatrix.needsUpdate = L.teamA.needsUpdate = L.fxA.needsUpdate = true;
  }
  L.mesh.castShadow = shadow;
  L.n = 0; L.dirty = false;
}

function update() {
  const { camera, quality, sun } = ctx, now = fp.now, cam = camera.position, env = fp.env;
  U.uTime.value = now / 1000 % 3600;
  U.uNight.value = env.night; U.uSnow.value = env.snow * 0.85; U.uWind.value = env.wind;
  U.uGlow.value = (0.9 + 3.4 * env.night) * (1 + 0.1 * noise1(now * 0.008));
  // Dumanın aydınlığı: güneş ve gök ışığının kabaca toplamı
  U.uLight.value.copy(sun.color).multiplyScalar(sun.intensity * 0.22).addScalar(0.32 - 0.24 * env.night);

  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(vp);
  const zoom = Math.tan(camera.fov * Math.PI / 360) / TAN0;
  const far = quality.drawDist, hiDist = quality.unitHiDist * 1.5;
  for (let k = 0; k < all.length; k++) {
    const r = all[k];
    const dx = r.x - cam.x, dy = r.y - cam.y, dz = r.z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) * zoom;
    r.dist = d;
    if (r.dieAt && now - r.dieAt > DYING * 1000) {
      if (now - r.dieAt > 2600) drop(k--);   // tozu dağılana kadar kayıt durur
      continue;
    }
    if (d > far * (r.code === 99 ? 1.6 : r.r < 0.8 ? 0.7 : 1)) continue;
    const h = r.top * 0.5;
    ball.center.set(r.x, r.y + h, r.z);
    ball.radius = h + r.r + 2 + d * 0.1;                  // pay: gölgesi görünenler ve bu kare dönen kamera
    if (!frustum.intersectsSphere(ball)) continue;

    let x = r.x, y = r.y, z = r.z, s = r.k, sy = r.k, tilt = 0, flash = 0, id = r.uid;
    const hit = (now - r.flashAt) / 1000, pop = (now - r.popAt) / 1000;
    if (hit >= 0 && hit < 0.35) {                          // darbe: kısa parlama ve titreme
      const a = (1 - hit / 0.35) ** 2 * r.hitPow, j = r.code <= 2 ? 0.03 : 0.022;
      flash = a;
      x += Math.sin(hit * 95 + r.idx) * a * j; z += Math.cos(hit * 83) * a * j;
      id = -(++uid);
    }
    if (pop >= 0 && pop < 0.4) {                           // kurulma / yükselme: hafif taşan büyüme
      const t = pop / 0.4;
      s = sy = r.k * (0.82 + 0.18 * t + Math.sin(t * Math.PI) * 0.09);
      id = -(++uid);
    }
    if (r.dieAt) {                                          // çökme: sarsılır, yatarak yere gömülür
      const t = clamp01((now - r.dieAt) / (DYING * 1000)), e = t * t;
      x += Math.sin(now * 0.07) * 0.05 * (1 - t); z += Math.cos(now * 0.083) * 0.05 * (1 - t);
      y -= e * (r.top * 0.8 + 0.3); sy = r.k * (1 - 0.35 * e); tilt = (r.seed - 0.5) * 0.7 * e;
      id = -(++uid);
    }
    const hi = d < hiDist * clamp(r.top * 0.45, 0.7, 1.7);
    for (let i = 0; i < r.parts.length; i++) {
      const m = r.parts[i], L = hi ? m.hi : m.lo, v = id < 0 ? id : id * 8 + i;
      if (!m.ready || L.n >= L.cap) continue;
      if (L.ids[L.n] === v) L.n++; else writeInstance(L, r, v, x, y, z, s, sy, tilt, flash);      // yuvada zaten bu varsa dokunma
    }
  }
  for (const m of models.values()) if (m.ready) { flush(m.hi, quality.shadows); flush(m.lo, false); }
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
    depthMat = new THREE.MeshDepthMaterial();
    lowMat = makeMaterial(null);
    fx = quadBatch(FX_CAP, ['iPos', 'iDat'], FX_VERT, FX_FRAG, { side: THREE.DoubleSide });
    fx.mesh.renderOrder = 6;
    bars = quadBatch(BAR_CAP, ['iPos', 'iDat'], BAR_VERT, BAR_FRAG, { fog: false });
    bars.mesh.renderOrder = 9;
    lights = ctx.quality.tier === 'eco' ? [] : near.map(() => { const L = new THREE.PointLight(0xff9238, 0, 9, 1.7); L.userData.v = 0; group.add(L); return L; });
    ctx.root.add(group);
    // Şu an sahadaki modeller beklenir; sonraki kademeler (busy inince) oyun sürerken sıradan gelir
    if (ctx.state) onState(ctx.state);
    const need = new Set();
    for (const r of all) for (const m of r.parts) need.add(m.name);
    queue.push(...queue.splice(0).filter((n) => !need.has(n)));
    await loadModels([...need]);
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
      m.hi.mesh.material.dispose(); m.tex.dispose();
    }
    for (const b of [fx, bars]) { b.g.dispose(); b.mesh.material.dispose(); }
    lowMat.dispose(); depthMat.dispose();
    for (const L of lights) L.dispose();
    group.removeFromParent();
    models.clear(); recs.clear(); all.length = 0; cells.clear(); queue.length = 0;
    colliders.count = 0; colliders.version++;
  },
};
