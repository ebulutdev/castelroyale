// Komutan gözü — hareket motoru. fp.p'nin konum, hız ve dayanıklılığını yazar; bakış (yaw/pitch) input.js'indir.
//
// Sabit 1/120 sn'lik adımlarla yürür, çizilen konum iki adımın arasındadır: her kare hızında aynı yol, titreme yok.
// Hız sınırları sunucununkiyle aynıdır (fp.cfg = config.heroControl, store.timeScale). At ağırlığı yalnız YOLDADIR
// (hızlanma, savrulma, durma); bakış gecikmez.
//
// Öteki modüllere (import motion from './motion.js' ya da ctx.motion):
//   motion.reconcile(dx, dz, snap)  sunucu düzeltmesi: konuma eklenecek fark (m). Küçüğü ~0,2 sn'de sezdirmeden erir,
//                                   büyüğü hızlı kapanır; snap ya da 8 m'den uzaksa anında taşır.
//   motion.stride  0..1 yürüyüş çevrimi (tek çevrim = dört ayağın birer basışı), motion.gait  0 duruyor · 1 tırıs · 2 dörtnal (ara değerli)
//   motion.accel   ileri ivme (m/sn², yumuşatılmış), motion.lean  viraj (rad/sn × hız payı, + sola): gövde ve kamera yatması için
//   motion.slope   gidilen yöndeki eğim (dy/dx)
// Olaylar: step({ foot 0..3, run }), exhausted().
// ctx.collide(x, z, r, out) → out.x/out.z itilmiş konum, out.hit itildi mi, out.stuck hâlâ engelin içinde mi.
import { fp, MODE, on, emit } from './state.js';
import { LX, LY } from './coords.js';
import { loadPack } from './pack.js';
import { store } from '../store.js';
import structures from './structures.js';
import { hypot, clamp, clamp01, damp, lerp } from './mathpool.js';

const H = 1 / 120;
const BODY = 0.42;                  // atın çarpışma yarıçapı (m); yapı elipsleri komutanı zaten içerir
const TRUNK = 0.24;                 // ağacın itme yarıçapı (ölçek 1): gövde + alt dallar, göz yaprağın içine girmesin
const TREE_BODY = 0.28;             // ağaca karşı dar pay: iki gövde arası açık görünürken komutan orada çakılı kalmasın (sunucuda ağaç engeli yok)
const NEAR_M = 6;                   // karede bir ayıklanan engel çevresi
const ACCEL = 17, BRAKE = 24, COAST = 6.5;   // m/sn²
const GRIP_SLOW = 10, GRIP_FAST = 4.6;       // yana savrulmanın sönmesi (1/sn): hızlıyken geniş döner
const HILL = 0.42, HILL_MAX = 0.3;           // yokuşta yavaşlama
const DRAG = 0.1, DRAG_MAX = 3, TOUCH = 1.15, FLAT = 0.82;   // önünde temas eden her düşman (server/heroes/fp_crowd.js ile aynı ölçü)
const CADENCE = 1.0, CADENCE_V = 0.108;      // adım çevrimi/sn = CADENCE + hız × CADENCE_V
const BEATS_TROT = [0, 0.5], BEATS_GALLOP = [0, 0.17, 0.33, 0.5];

const cur = { x: 0, z: 0 }, prev = { x: 0, z: 0 }, out = { x: 0, z: 0, hit: false, stuck: false };
const fix = { x: 0, z: 0 };         // henüz uygulanmamış sunucu düzeltmesi
const stepEv = { foot: 0, run: false };
const crowd = [];                   // units.near çıktısı
const walls = new Float32Array(4 * 64);   // yakındaki engeller: x, z, rx, rz
let wallCount = 0, wallX = 1e9, wallZ = 1e9, wallVer = -1;
let trees = null, acc = 0, wroteX = NaN, wroteZ = NaN;
let restAt = 0, tired = false, lastStamina = 100, run = false;
let dashX = 0, dashZ = 0, dashUntil = 0, dashAt = 0;
let pushX = 0, pushZ = 0, drag = 0, yaw0 = 0, foot = 0, stagger = false, offs = [], ground = null;

// ---------------------------------------------------------------- çarpışma

function addWall(x, z, rx, rz, cx, cz) {
  if (wallCount >= 64 || Math.abs(x - cx) > NEAR_M + rx || Math.abs(z - cz) > NEAR_M + rz) return;
  const i = wallCount++ * 4;
  walls[i] = x; walls[i + 1] = z; walls[i + 2] = rx; walls[i + 3] = rz;
}

/** Çevredeki yapı ve ağaçları ayıkla; 2 m'den az kıpırdayınca yeniden aranmaz */
function gather(x, z) {
  const C = structures?.colliders;
  if (Math.abs(x - wallX) < 2 && Math.abs(z - wallZ) < 2 && (!C || C.version === wallVer)) return;
  wallX = x; wallZ = z; wallVer = C ? C.version : -1; wallCount = 0;
  if (C) for (let i = 0, d = C.discs; i < C.count * 4; i += 4) addWall(d[i], d[i + 1], d[i + 2], d[i + 3], x, z);
  if (trees) for (let i = 0; i < trees.length; i++) { const t = trees[i], r = TRUNK * t[2] + TREE_BODY; addWall(t[0], t[1], r, r, x, z); }
}

/** Konumu yapı, ağaç ve araziden dışarı iter (kayma buradan çıkar) */
function collide(x, z, r, o) {
  gather(x, z);
  const grow = r - BODY, x0 = x, z0 = z;
  let deep = false;
  for (let it = 0; it < 5; it++) {
    let moved = false;
    for (let i = 0; i < wallCount * 4; i += 4) {
      const rx = walls[i + 2] + grow, rz = walls[i + 3] + grow, dx = x - walls[i], dz = z - walls[i + 1];
      const u = dx / rx, v = dz / rz, d2 = u * u + v * v;
      if (d2 >= 0.9999) continue;
      const d = Math.sqrt(d2);
      if (d < 0.01) { z = walls[i + 1] + rz; moved = true; continue; }
      // Elipsin en yakın dış noktasına (yüzey normali boyunca) it
      const nx = u / rx, nz = v / rz, nl = hypot(nx, nz), s = ((1 - d) * Math.max(d, 0.2)) / nl;
      x += (nx / nl) * s; z += (nz / nl) * s;
      moved = true;
    }
    if (ground) {
      const d = ground.distance(x, z);
      if (d < r) {
        const e = 0.18, gx = ground.distance(x + e, z) - ground.distance(x - e, z), gz = ground.distance(x, z + e) - ground.distance(x, z - e), l = hypot(gx, gz);
        if (l > 1e-4) { const s = Math.min(0.5, r - d); x += (gx / l) * s; z += (gz / l) * s; moved = true; }
      }
    }
    deep = moved;
    if (!moved) break;
  }
  if (deep) {                       // yakınsamadı: gerçekten engelin içinde mi?
    deep = !!ground && ground.distance(x, z) < r * 0.5;
    for (let i = 0; !deep && i < wallCount * 4; i += 4) deep = ((x - walls[i]) / walls[i + 2]) ** 2 + ((z - walls[i + 1]) / walls[i + 3]) ** 2 < 0.94;
  }
  o.x = x; o.z = z; o.stuck = deep;
  o.hit = Math.abs(x - x0) + Math.abs(z - z0) > 1e-5;
  return o;
}

/** Yakındaki birlikler: yumuşak itme, düşman safında yavaşlama */
function sense(ctx) {
  pushX = pushZ = drag = 0;
  const n = ctx.units?.near?.(cur.x, cur.z, 2.2, crowd) || 0, p = fp.p;
  // Temas sunucunun ölçüsünde sayılır (mantıksal birim, dikeyi basık): yavaşlama iki yanda aynı anda başlar
  const lx = p.vx * LX, lz = (p.vz * LY) / FLAT, ll = hypot(lx, lz), hx = p.speed > 1 ? lx / ll : 0, hz = p.speed > 1 ? lz / ll : 0;
  for (let i = 0; i < n; i++) {
    const u = crowd[i], dx = cur.x - u.x, dz = cur.z - u.z, d = hypot(dx, dz) || 0.01, need = 0.5 + (u.r || 0.35);
    if (u.rel === 2) {
      const ux = dx * LX, uz = (dz * LY) / FLAT, ud = hypot(ux, uz), st = store.unitStats?.[u.kind];
      if (ud < (fp.cfg.rad + (st ? st.rad : 7)) * TOUCH && -(ux * hx + uz * hz) > ud * 0.3) drag++;
    }
    if (d >= need) continue;
    const k = Math.min(1, (need - d) / need) * 4.5;
    pushX += (dx / d) * k; pushZ += (dz / d) * k;
  }
  const l = hypot(pushX, pushZ);
  if (l > 2.2) { pushX *= 2.2 / l; pushZ *= 2.2 / l; }
  drag = 1 - DRAG * Math.min(DRAG_MAX, drag);
}

// ---------------------------------------------------------------- bir adım

function advance(C, ts) {
  const p = fp.p, I = fp.in, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  let vx = p.vx, vz = p.vz;
  const speed = hypot(vx, vz);
  const dashing = fp.now < dashUntil;
  let f = 0, r = 0;
  if (fp.mode === MODE.FPS && I.active && !stagger && !p.dead) { f = I.fwd; r = I.right; }
  const len = Math.min(1, hypot(f, r));

  if (dashing) { vx = dashX; vz = dashZ; run = false; } else if (len > 0.05) {
    const l = hypot(f, r), dx = (-sin * f + cos * r) / l, dz = (-cos * f - sin * r) / l, ahead = f / l;
    run = I.run && !tired && !fp.c.block && ahead > C.dirCos;
    const climb = clamp((ground ? ground.height(cur.x + dx * 0.7, cur.z + dz * 0.7) - ground.height(cur.x, cur.z) : 0) / 0.7 * HILL, 0, HILL_MAX);
    const want = C.speed * ts * len * (ahead > C.dirCos ? 1 : ahead < -C.dirCos ? C.backMult : C.sideMult)
      * (run ? C.runMult : 1) * (fp.c.block ? C.blockMult : 1) * (1 - climb) * drag;
    // İstenen yöndeki hız ivmeyle artar; yana kalan hız atın tutunması kadar sürer
    let along = vx * dx + vz * dz;
    const grip = Math.exp(-lerp(GRIP_SLOW, GRIP_FAST, clamp01(speed / 12)) * H), sx = (vx - dx * along) * grip, sz = (vz - dz * along) * grip;
    if (along < 0) along = Math.min(0, along + BRAKE * H);
    else if (along < want) along = Math.min(want, along + ACCEL * ts * (1.15 - 0.75 * along / (C.speed * C.runMult * ts)) * H);
    else along = Math.max(want, along - BRAKE * 0.6 * H);
    vx = dx * along + sx; vz = dz * along + sz;
    const v = hypot(vx, vz), cap = Math.max(want, speed - BRAKE * 0.6 * H);   // savrulma toplam hızı sınırın üstüne çıkarmaz
    if (v > cap && v > 0) { vx *= cap / v; vz *= cap / v; }
  } else {
    run = false;
    const k = Math.max(0, speed - (COAST + speed * (stagger ? 6 : 2.6)) * H) / (speed || 1);
    vx *= k; vz *= k;
  }

  const tx = cur.x + (vx + pushX) * H, tz = cur.z + (vz + pushZ) * H;
  collide(tx, tz, BODY, out);
  if (out.stuck && !collideFree) {                // köşeye sıkıştı: ilerleme, yerinde kal
    vx = vz = 0;
  } else {
    if (out.hit) {
      const nx = out.x - tx, nz = out.z - tz, l = hypot(nx, nz);
      if (l > 1e-6) {
        const vn = (vx * nx + vz * nz) / l;
        if (vn < 0) {
          vx -= (nx / l) * vn; vz -= (nz / l) * vn;
          const side = (vx * -nz + vz * nx) / l;  // ağaca ya da köşeye dümdüz gelince at kendiliğinden yana kayar
          if (Math.abs(side) < -vn * 0.3 && len > 0) { const s = (side < 0 ? -1 : 1) * -vn * 0.3 / l; vx += -nz * s; vz += nx * s; }
          if (dashing && -vn > 0.9 * hypot(dashX, dashZ)) dashUntil = 0;   // sunucu gibi: sıyırıyorsa kayarak sürer
        }
      }
    }
    cur.x = out.x; cur.z = out.z;
  }
  collideFree = out.stuck;                        // içeride başladıysa (doğma, sunucu düzeltmesi) çıkana kadar serbest
  p.vx = vx; p.vz = vz;

  const S = C.stamina;
  if (run && speed > 1) {
    p.stamina = Math.max(0, p.stamina - S.run * ts * H);
    restAt = fp.now + (S.regenDelay / ts) * 1000;
    if (p.stamina <= 0 && !tired) { tired = true; emit('exhausted'); }
  } else if (fp.now >= restAt) p.stamina = Math.min(p.staminaMax, p.stamina + S.regen * ts * H);
  if (tired && p.stamina >= S.recover) tired = false;
}
let collideFree = false;

/** Adım çevrimi: sıklık hızla artar; dörtnalda dört vuruş peş peşe, sonra havada kalış */
function gaitStep(dt, ts) {
  const v = fp.p.speed / ts, target = v < 0.25 ? 0 : v < 8.6 ? 1 : 2;
  motion.gait = damp(motion.gait, target, 6, dt);
  if (target === 0) { motion.stride = 0; foot = 0; return; }
  const beats = target === 2 ? BEATS_GALLOP : BEATS_TROT;
  let next = motion.stride + (CADENCE + v * CADENCE_V) * ts * dt;
  if (foot >= beats.length) foot = 0;
  for (let guard = 0; guard < 5; guard++) {
    // Sıradaki basış bu çevrimde mi, sonrakinde mi?
    const at = beats[foot] + (beats[foot] < motion.stride - 1e-6 || (foot === 0 && motion.stride > 0.5) ? 1 : 0);
    if (at > next) break;
    stepEv.foot = beats.length === 4 ? foot : foot * 2 + (stepEv.foot & 1 ? 0 : 1);
    stepEv.run = run;
    emit('step', stepEv);
    foot = (foot + 1) % beats.length;
    if (at >= 1) { next -= 1; motion.stride = 0; if (foot === 0) break; } else motion.stride = at + 1e-5;
  }
  motion.stride = next >= 1 ? next - 1 : next;
}

function onAbility(e) {
  if (e.id !== 'breach') return;
  const ab = store.config?.heroAbilities?.commander?.breach;
  if (!ab) return;
  // Sunucudaki dalışın aynısı: mantıksal birimde sabit hız, bakış yönünde
  const ts = store.timeScale || 1, fx = -Math.sin(fp.p.yaw) * LX, fy = -Math.cos(fp.p.yaw) * LY, k = (ab.speed * ts) / hypot(fx, fy);
  dashX = (fx * k) / LX; dashZ = (fy * k) / LY;
  dashAt = fp.now;
  dashUntil = fp.now + (ab.range / ab.speed / ts) * 1000;
}

// ---------------------------------------------------------------- modül

const motion = {
  name: 'motion',
  stride: 0, gait: 0, accel: 0, lean: 0, slope: 0,

  async init(ctx) {
    ctx.collide = collide;
    ctx.motion = motion;
    trees = (await loadPack(new URL(`../../assets/fp/map_${store.mapId}.kfp`, import.meta.url).href)).meta.trees;
  },

  enter(ctx) {
    ground = ctx.ground;
    acc = 0; wroteX = wroteZ = NaN;
    fix.x = fix.z = 0;
    dashUntil = 0; restAt = 0; run = stagger = collideFree = false;
    tired = fp.p.stamina < (fp.cfg?.stamina.recover ?? 22) && fp.p.stamina <= 0;
    lastStamina = fp.p.stamina;
    yaw0 = fp.p.yaw;
    wallX = wallZ = 1e9;
    foot = 0;
    motion.stride = motion.gait = motion.accel = motion.lean = motion.slope = 0;
    offs.push(on('ability', onAbility), on('denied', () => { if (fp.now - dashAt < 600) dashUntil = 0; }));
  },

  onState(st) {
    const us = st.units;
    for (let i = 0; i < us.length; i++) if (us[i].id === fp.heroId) { stagger = !!us[i].sg; return; }
  },

  reconcile(dx, dz, snap) {
    if (snap || dx * dx + dz * dz > 64) {
      cur.x += dx; cur.z += dz; prev.x += dx; prev.z += dz;
      fp.p.x = wroteX = wroteX + dx; fp.p.z = wroteZ = wroteZ + dz;
      fix.x = fix.z = 0;
    } else { fix.x += dx; fix.z += dz; }
  },

  update(ctx) {
    const p = fp.p, C = fp.cfg, dt = fp.dt, ts = store.timeScale || 1;
    if (!C) return;
    ground = ctx.ground;
    if (p.x !== wroteX || p.z !== wroteZ) { cur.x = prev.x = p.x; cur.z = prev.z = p.z; }   // giriş ya da dışarıdan taşıma
    if (p.stamina < lastStamina - 0.01) restAt = fp.now + (C.stamina.regenDelay / ts) * 1000;   // saldırı harcadı
    if (p.stamina <= 0) tired = true;

    if (fix.x || fix.z) {
      const d = hypot(fix.x, fix.z), k = d < 0.004 ? 1 : 1 - Math.exp(-(d > 1.2 ? 16 : 10) * dt), ax = fix.x * k, az = fix.z * k;
      cur.x += ax; cur.z += az; prev.x += ax; prev.z += az;
      fix.x -= ax; fix.z -= az;
    }
    sense(ctx);
    const v0 = p.speed;
    for (acc += dt; acc >= H; acc -= H) { prev.x = cur.x; prev.z = cur.z; advance(C, ts); }
    const a = acc / H;
    p.x = wroteX = lerp(prev.x, cur.x, a);
    p.z = wroteZ = lerp(prev.z, cur.z, a);
    p.speed = hypot(p.vx, p.vz);
    p.run = run && p.speed > 1;
    lastStamina = p.stamina;

    if (ground) {
      // Dört ayağın ortalaması: küçük tümsek kamerayı zıplatmaz
      const sx = -Math.sin(p.yaw) * 0.45, sz = -Math.cos(p.yaw) * 0.45, front = ground.height(p.x + sx, p.z + sz), rear = ground.height(p.x - sx, p.z - sz);
      const y = (front + rear) * 0.3 + ground.height(p.x, p.z) * 0.4;
      p.y = Math.abs(p.y - y) > 3 ? y : damp(p.y, y, 20, dt);
      motion.slope = damp(motion.slope, (front - rear) / 0.9, 10, dt);
    }
    if (dt > 0) {
      let dy = p.yaw - yaw0;
      dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      motion.lean = damp(motion.lean, clamp(dy / dt, -4, 4) * Math.min(1, p.speed / (C.speed * ts)), 7, dt);
      motion.accel = damp(motion.accel, (p.speed - v0) / dt, 8, dt);
      yaw0 = p.yaw;
      gaitStep(dt, ts);
    }
  },

  exit() {
    for (let i = 0; i < offs.length; i++) offs[i]();
    offs.length = 0;
  },

  dispose(ctx) {
    trees = ground = null;
    if (ctx.motion === motion) ctx.motion = null;
  },
};
export default motion;
