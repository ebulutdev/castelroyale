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
//   motion.guide   0 yol oyuncunun · 1 at engeli dolanıyor · 2 engel boyunca yana süzülüyor
//   motion.rockTop(x, z, pay)  o noktadaki kayanın tepe yüksekliği (y) ya da -Infinity (dive.js)
// Olaylar: step({ foot 0..3, run }), exhausted().
// ctx.collide(x, z, r, out) → out.x/out.z itilmiş konum, out.hit itildi mi, out.stuck hâlâ engelin içinde mi.
import { fp, MODE, on, emit } from './state.js';
import { LX, LY } from './coords.js';
import { kalkti } from './yerlesim.js';
import { loadPack } from './pack.js';
import { compute } from './jobs.js';
import { store } from '../store.js';
import { gateTable, zoneLocked } from '../gates.js';
import structures from './structures.js';
import { hypot, clamp, clamp01, damp, lerp } from './mathpool.js';

const H = 1 / 120;
const BODY = 0.42;                  // atın çarpışma yarıçapı (m); yapı elipsleri komutanı zaten içerir
const TRUNK = 0.24;                 // ağacın itme yarıçapı (ölçek 1): gövde + alt dallar, göz yaprağın içine girmesin
const TREE_BODY = 0.28;             // ağaca karşı dar pay: iki gövde arası açık görünürken komutan orada çakılı kalmasın (sunucuda ağaç engeli yok)
const ROCK_BODY = 0.34;             // kaya yüzeyi ile göz arasındaki en az yol: yakın kesme düzlemi + kamera salınımı
const NEAR_M = 6;                   // karede bir ayıklanan engel çevresi
const FALL = 20, CLIMB = 9;         // 1/sn: göz yüksekliğinin zemine, dikey hızın yokuşa uyumu
const ACCEL = 17, BRAKE = 24, COAST = 6.5;   // m/sn²
const GRIP_SLOW = 10, GRIP_FAST = 4.6;       // yana savrulmanın sönmesi (1/sn): hızlıyken geniş döner
const HILL = 0.42, HILL_MAX = 0.3;           // yokuşta yavaşlama
const DRAG = 0.1, DRAG_MAX = 3, TOUCH = 1.15, FLAT = 0.82;   // önünde temas eden her düşman (server/heroes/fp_crowd.js ile aynı ölçü)
const MOUNT = 0.8, MOUNT_IN = 0.5;           // m: atlının gövde ekseninden itibaren yavaşlama başlar / tam durur (başı ve boynu göz hizasındadır)
const SHOVE_V = 2.6;                // m/sn: yolu tıkayan atlıların arasından zorlayarak geçme hızı
const SIDLE = 2.8, SIDLE_ACC = 45;           // ağaca ya da atlıya dümdüz gelen atın yana kayma hızı (m/sn) ve ivmesi
const SQUEEZE = 0.5;                // iki ağaç arasına sıkışınca ağaç payı bu orana iner: dallar yol verir, at çakılı kalmaz
const CADENCE = 1.0, CADENCE_V = 0.108;      // adım çevrimi/sn = CADENCE + hız × CADENCE_V
const OUT_V = 5;                    // m/sn: engelin içinde kalan komutan (üstüne dikilen yapı, eriyen buz) dışarı bu hızla süzülür, ışınlanmaz
const DASH_EASE = 2, DASH_END = 4;  // m: yarma menzilin son bölümünde yavaşlar; m/sn: tuş basılı değilse son hızı, menzil bitince durur
const TREE_DODGE = 0.14;            // m/adım: yarmada ağaca dümdüz gelen atın yana kaçışı
const PLANT_SEC = 0.15;             // sn: yerinde hazırlanan yetenekte at bu sürede durur (en çok 1 m); sunucu da aynı payı verir
// Kurtarma: tuş basılıyken ilerleyemeyen komutana yakın çevrede yol aranır (GRID² hücre), at o yoldan yumuşakça dolanır
const GRID = 41, CELL = 0.2, FINE = 0.1, MID = GRID >> 1, WAY = 200, CRUMBS = 24;      // FINE: geniş ızgaranın kaçırdığı dar yarık için
const HELP_AFTER = 0.18, HELP_SIDE = 0.26;    // sn: engelin arkasına yol varsa / yalnız yana gidilebiliyorsa bu kadar beklenir
const HELP_STUCK = 1.1, HELP_SIDE_V = 2.6;   // m/sn: bundan yavaşsa ilerlemiyor sayılır; yana süzülme hızı
const BEATS_TROT = [0, 0.5], BEATS_GALLOP = [0, 0.17, 0.33, 0.5];

const cur = { x: 0, z: 0 }, prev = { x: 0, z: 0 }, out = { x: 0, z: 0, hit: false, stuck: false };
const fix = { x: 0, z: 0 };         // henüz uygulanmamış sunucu düzeltmesi
const stepEv = { foot: 0, run: false };
const crowd = [];                   // units.near çıktısı
const WALLS = 160;
const walls = new Float32Array(4 * WALLS);   // yakındaki engeller: x, z, rx, rz
let wallCount = 0, wallX = 1e9, wallZ = 1e9, wallVer = -1;
let rocks = null, edges = null, rockCount = 0;      // motion_data.js
const nearRocks = new Int32Array(24), spot = { x: 0, z: 0 };
let rockEdge = 0, squeeze = 0, treesOnly = false;   // squeeze 0..1: ağaçlara sıkışma; treesOnly: son collide yalnız ağaca değdi
let cell = CELL;                    // yol aramasının o anki hücre boyu (m)
let shove = 0;                      // 0..1: atlılar ve askerler yolu tıkadı, at aralarından zorlayarak geçer (sunucuda kalabalık komutanı durdurmaz)
let trees = null, acc = 0, wroteX = NaN, wroteZ = NaN;
let restAt = 0, tired = false, lastStamina = 100, run = false;
let dashX = 0, dashZ = 0, dashV = 0, dashM = 0, dashUntil = 0;     // yarma: yön (birim), hız, kalan yol (m) ve en geç bitiş
let lastY = NaN, riseV = 0;         // zemin yüksekliği (önceki kare) ve değişim hızı
const mounts = new Float32Array(3 * 8);   // yakındaki atlılar: dışa doğru yön x, z ve sertlik 0..1
let mountCount = 0, around = 0;           // around: 2,2 m içindeki birlik sayısı
const gridCost = new Int16Array(GRID * GRID), gridFrom = new Int16Array(GRID * GRID), gridFree = new Uint8Array(GRID * GRID), queue = new Int16Array(4096);
const way = new Float32Array(2 * WAY), crumbs = new Float32Array(2 * CRUMBS), riders = new Float32Array(5 * 16);
let wayN = 0, wayI = 0, crumbN = 0, riderN = 0, hand = 0, sideways = false, tight = true;   // hand: dolanılan yan (±1); sideways: engelin arkasına yol yok; tight: dar yarıktan da geç
let helping = false, helpX = 0, helpZ = 0, hitX = 0, hitZ = 0, blocked = 0, goX = 0, goZ = 0, seenX = 0, seenZ = 0, calmAt = 0, askAt = 0;
let pushX = 0, pushZ = 0, drag = 0, yaw0 = 0, foot = 0, stagger = false, buried = false, offs = [], ground = null;
let stoodUntil = 0;                 // dalışı istemcinin engeli (kaya) kesti: o ana dek sunucunun dalış yönündeki düzeltmesi uygulanmaz
let dashOn = false, plant = 0, still = false, aimSpeed = 1;     // dashOn: dalış adımı atıldı, bitişi işlenecek; plant: hazırlık freninin ivmesi (m/sn²); still: yerinde hazırlık sürüyor; aimSpeed: mızrak omuzdayken yürüyüş çarpanı
let leaveX = NaN, leaveZ = NaN, inX = 0, inZ = 0;        // engelin içinden çıkılan yer; içeride kalınan yer
let okX = 1e9, okZ = 1e9, zone = -1, zoneFrom = -1, zoneOpen = -1, gateSaid = 0;      // karakol kilidi (border): son izinli yer, bölgeler, uyarının sırası
let srvX = 0, srvZ = 0, buriedAt = 0;   // sunucunun son bildirdiği yer (m); engelin içinde kalınan an

// ---------------------------------------------------------------- çarpışma

function addWall(x, z, rx, rz, cx, cz) {
  if (wallCount >= WALLS || Math.abs(x - cx) > NEAR_M + rx || Math.abs(z - cz) > NEAR_M + rz) return;
  const i = wallCount++ * 4;
  walls[i] = x; walls[i + 1] = z; walls[i + 2] = rx; walls[i + 3] = rz;
}

let propTrees = () => null;

/** Çevredeki yapı ve ağaçları ayıkla; 2 m'den az kıpırdayınca yeniden aranmaz */
function gather(x, z) {
  const C = structures?.colliders;
  if (Math.abs(x - wallX) < 2 && Math.abs(z - wallZ) < 2 && (!C || C.version === wallVer)) return;
  wallX = x; wallZ = z; wallVer = C ? C.version : -1; wallCount = 0;
  if (C) for (let i = 0, d = C.discs; i < C.count * 4; i += 4) addWall(d[i], d[i + 1], d[i + 2], d[i + 3], x, z);
  if (trees) for (let i = 0; i < trees.length; i++) { const t = trees[i], r = TRUNK * t[2] + TREE_BODY; addWall(t[0], t[1], r, r, x, z); }
  const H = propTrees();                  // asılı adam ağaçları (props.js): yarıçap gövdenindir
  if (H) for (let i = 0; i < H.length; i++) addWall(H[i][0], H[i][1], H[i][2] + 0.1, H[i][2] + 0.1, x, z);
  rockCount = 0;
  if (rocks) for (let i = 0; i < rocks.length && rockCount < nearRocks.length; i += 6) {
    const R = rocks[i + 2] + NEAR_M;
    if (Math.abs(rocks[i] - x) < R && Math.abs(rocks[i + 1] - z) < R && !kalkti(rocks[i], rocks[i + 1])) nearRocks[rockCount++] = i;
  }
}

/** Kayanın en yakın kenarı: bulunan kenar rockEdge'e yazılır, işaretli uzaklık döner (eksi = kayanın içi) */
function rockDist(i, x, z) {
  let best = -1e9;
  for (let e = rocks[i + 4] * 3, end = e + rocks[i + 5] * 3; e < end; e += 3) {
    const d = edges[e] * x + edges[e + 1] * z - edges[e + 2];
    if (d > best) { best = d; rockEdge = e; }
  }
  return best;
}

/**
 * İki yapının arasındaki köşe: sunucunun daireleri mantıksal birimde kesişir, kesişim noktası doğrudan bulunur. Sırayla itmek
 * dar köşede yavaş yakınsar; kalan birkaç santim içeride durmak sunucunun komutanı her tik dışarı atmasına yol açıyordu (0,7 m sapma).
 */
function corner(i, j, x, z) {
  const ra = walls[i + 2] * LX, rb = walls[j + 2] * LX;
  if (Math.abs(ra - walls[i + 3] * LY) > 0.1 || Math.abs(rb - walls[j + 3] * LY) > 0.1) return false;      // ağaç: metrede daire
  const ax = walls[i] * LX, az = walls[i + 1] * LY, dx = walls[j] * LX - ax, dz = walls[j + 1] * LY - az, l = hypot(dx, dz);
  const t = (l * l + ra * ra - rb * rb) / (2 * l), h2 = ra * ra - t * t;
  if (!(h2 > 0)) return false;
  const ux = dx / l, uz = dz / l, side = (z * LY - az) * ux - (x * LX - ax) * uz < 0 ? -1 : 1, h = side * (Math.sqrt(h2) + 0.03);
  spot.x = (ax + ux * t - uz * h) / LX; spot.z = (az + uz * t + ux * h) / LY;
  return true;
}

/** Noktada gövde engelden uzak mı? land, rock: arazi ve kaya payı (m); disc: elipsin karesel payı (1 = tam sınır) */
function clear(x, z, land, disc, rock) {
  if (ground && ground.distance(x, z) < land) return false;
  for (let i = 0; i < wallCount * 4; i += 4) {
    const k = walls[i + 2] === walls[i + 3] ? 1 - squeeze * (1 - SQUEEZE) : 1, u = (x - walls[i]) / (walls[i + 2] * k), v = (z - walls[i + 1]) / (walls[i + 3] * k);
    if (u * u + v * v < disc) return false;
  }
  for (let k = 0; k < rockCount; k++) if (rockDist(nearRocks[k], x, z) < rock) return false;
  return true;
}
const inside = (x, z) => !clear(x, z, BODY * 0.5, 0.985, ROCK_BODY * 0.7);

/** Konumu yapı, ağaç ve araziden dışarı iter (kayma buradan çıkar) */
function collide(x, z, r, o) {
  gather(x, z);
  const grow = r - BODY, x0 = x, z0 = z;
  let deep = false, one = -1, two = -1;            // son itilinen iki yapı
  treesOnly = true;
  for (let it = 0; it < 12; it++) {
    let moved = false;
    if (it % 4 === 3 && two >= 0 && !grow && corner(one, two, x, z)) { x = spot.x; z = spot.z; }
    for (let i = 0; i < wallCount * 4; i += 4) {
      const tree = walls[i + 2] === walls[i + 3], slim = tree ? 1 - squeeze * (1 - SQUEEZE) : 1;
      const rx = walls[i + 2] * slim + grow, rz = walls[i + 3] * slim + grow, dx = x - walls[i], dz = z - walls[i + 1];
      const u = dx / rx, v = dz / rz, d2 = u * u + v * v;
      if (d2 >= 0.9999) continue;
      if (!tree) treesOnly = false;
      const d = Math.sqrt(d2);
      if (d < 0.01) { z = walls[i + 1] + rz; moved = true; continue; }
      // Elipsin en yakın dış noktasına (yüzey normali boyunca) it
      const nx = u / rx, nz = v / rz, nl = hypot(nx, nz), s = ((1 - d) * Math.max(d, 0.2)) / nl;
      x += (nx / nl) * s; z += (nz / nl) * s;
      moved = true;
      if (i !== one) { two = one; one = i; }
    }
    for (let k = 0; k < rockCount; k++) {
      const need = ROCK_BODY + grow - rockDist(nearRocks[k], x, z);
      if (need > 1e-4) { x += edges[rockEdge] * need; z += edges[rockEdge + 1] * need; moved = true; treesOnly = false; }
    }
    if (ground) {
      const d = ground.distance(x, z);
      if (d < r) {
        const e = 0.18, gx = ground.distance(x + e, z) - ground.distance(x - e, z), gz = ground.distance(x, z + e) - ground.distance(x, z - e), l = hypot(gx, gz);
        if (l > 1e-4) { const s = Math.min(0.5, r - d); x += (gx / l) * s; z += (gz / l) * s; moved = true; treesOnly = false; }
      }
    }
    deep = moved;
    if (!moved) break;
  }
  if (deep) {                       // yakınsamadı: gerçekten engelin içinde mi?
    deep = !clear(x, z, r * 0.5, 0.985, ROCK_BODY * 0.7);
  }
  o.x = x; o.z = z; o.stuck = deep;
  o.hit = Math.abs(x - x0) + Math.abs(z - z0) > 1e-5;
  return o;
}

/**
 * Engelin içinden çıkılacak yer → spot: sunucu komutanı çoktan dışarı aldıysa orası (iki yan duvarın ayrı yanına çıkmasın),
 * yoksa en yakın boş nokta. Üst üste binen daireler (duvar hattı) sırayla itince çözüm içeride dönüp duruyordu.
 */
function wayOut(x, z) {
  if (hypot(srvX - x, srvZ - z) < 4 && clear(srvX, srvZ, BODY * 0.9, 0.98, ROCK_BODY)) { spot.x = srvX; spot.z = srvZ; return true; }
  if (fp.now - buriedAt < 200) { spot.x = x; spot.z = z; return true; }      // sunucunun çıktığı yer bir iki paket sonra gelir
  // Bulunan yer çıkana kadar değişmez: ortadaki komutan iki yanın arasında gidip gelmesin
  if (leaveX === leaveX && clear(leaveX, leaveZ, BODY, 1, ROCK_BODY)) { spot.x = leaveX; spot.z = leaveZ; return true; }
  // Sunucu çıktı ama orada istemcinin bir engeli (ağaç, kaya) var: aynı yana, onun yakınına çık
  const out2 = hypot(srvX - x, srvZ - z) < 4 && hypot(srvX - inX, srvZ - inZ) > 0.3, cx = out2 ? srvX : x, cz = out2 ? srvZ : z;
  for (let r = 0.1; r < 4; r += 0.15) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
    if (clear(px, pz, BODY, 1, ROCK_BODY)) { spot.x = leaveX = px; spot.z = leaveZ = pz; return true; }
  }
  return false;
}

/** Yakındaki birlikler: yumuşak itme, düşman safında yavaşlama */
function sense(ctx) {
  pushX = pushZ = drag = mountCount = 0;
  const n = around = ctx.units?.near?.(cur.x, cur.z, 2.2, crowd) || 0, p = fp.p;
  // Temas sunucunun ölçüsünde sayılır (mantıksal birim, dikeyi basık): yavaşlama iki yanda aynı anda başlar
  const lx = p.vx * LX, lz = (p.vz * LY) / FLAT, ll = hypot(lx, lz), hx = p.speed > 1 ? lx / ll : 0, hz = p.speed > 1 ? lz / ll : 0;
  for (let i = 0; i < n; i++) {
    const u = crowd[i], dx = cur.x - u.x, dz = cur.z - u.z, d = hypot(dx, dz) || 0.01, need = 0.5 + (u.r || 0.35);
    if (u.rel === 2) {
      const ux = dx * LX, uz = (dz * LY) / FLAT, ud = hypot(ux, uz), st = store.unitStats?.[u.kind];
      if (ud < (fp.cfg.rad + (st ? st.rad : 7)) * TOUCH && -(ux * hx + uz * hz) > ud * 0.3) drag++;
    }
    if (u.kind === 'commander' || u.kind === 'knight') mount(u, dx, dz);
    if (d >= need) continue;
    const k = Math.min(1, (need - d) / need) * 4.5;
    pushX += (dx / d) * k; pushZ += (dz / d) * k;
  }
  const l = hypot(pushX, pushZ);
  const ease = (l > 2.2 ? 2.2 / l : 1) * (1 - 0.85 * shove);
  pushX *= ease; pushZ *= ease;
  drag = 1 - DRAG * Math.min(DRAG_MAX, drag);
}

/** Atlının gövdesi bakış yönünde uzundur (sağrıdan başa): göz onun içinden geçmez, yanından kayar */
function mount(u, dx, dz) {
  const long = u.kind === 'commander' ? 0.9 : 0.65, fx = -Math.sin(u.yaw), fz = -Math.cos(u.yaw), t = clamp(dx * fx + dz * fz, -long * 0.8, long);
  const ex = dx - fx * t, ez = dz - fz * t, e = hypot(ex, ez);
  if (e >= MOUNT || mountCount >= 8) return;
  const i = mountCount++ * 3;
  mounts[i] = e > 0.01 ? ex / e : -fz; mounts[i + 1] = e > 0.01 ? ez / e : fx;
  mounts[i + 2] = clamp01((MOUNT - e) / (MOUNT - MOUNT_IN));
}

/** Atlılara doğru giden hızı kes; dümdüz gelince at yana kayar, üstümüze yürüyen atlı da bizi yana iter */
function slideMounts(vx, vz, moving) {
  for (let i = 0; i < mountCount * 3; i += 3) {
    const nx = mounts[i], nz = mounts[i + 1], k = mounts[i + 2], vn = vx * nx + vz * nz, over = (k >= 1 ? 1.5 * (1 - shove) : 0) - SHOVE_V * shove - vn, cut = over > 0 ? over * k : 0;
    const side = vz * nx - vx * nz, s = moving && !helping && vn < 0 && Math.abs(side) < SIDLE * k ? (side < 0 ? -SIDLE_ACC : SIDLE_ACC) * H : 0;
    vx += nx * cut - nz * s; vz += nz * cut + nx * s;
  }
  spot.x = vx; spot.z = vz;
}

// ---------------------------------------------------------------- kurtarma

/** Yol araması için: gövde sığıyor ve atlı yok. tight: engele sürtünen yer de sayılır (ızgara dar yarığı kaçırmasın) */
function open(x, z) {
  if (!clear(x, z, tight ? BODY * 0.8 : BODY, tight ? 0.9 : 1, tight ? ROCK_BODY * 0.8 : ROCK_BODY)) return false;
  const near = tight ? 0.22 : 0.36;
  for (let i = 0; i < riderN * 5; i += 5) {
    const dx = x - riders[i], dz = z - riders[i + 1], fx = riders[i + 2], fz = riders[i + 3], t = clamp(dx * fx + dz * fz, -riders[i + 4] * 0.8, riders[i + 4]);
    if ((dx - fx * t) ** 2 + (dz - fz * t) ** 2 < near) return false;
  }
  return true;
}

function gridOpen(c) {
  if (!gridFree[c]) gridFree[c] = open(cur.x + (c % GRID - MID) * cell, cur.z + ((c / GRID | 0) - MID) * cell) ? 1 : 2;
  return gridFree[c] === 1;
}

/** Çentiğin ağzına (ex, ez) düz çizgide, engele yalnız sürtünerek çıkılıyor mu? */
function slit(ex, ez) {
  for (let s = 0.2; s < 1; s += 0.2) if (!clear(cur.x + ex * s, cur.z + ez * s, BODY * 0.7, 0.88, ROCK_BODY * 0.7)) return false;
  return true;
}

/** Yol ara: önce son işe yarayan payla, sonra ötekiyle, en son sık ızgarayla */
function seek(ctx, wx, wz) {
  cell = CELL;
  if (findWay(ctx, wx, wz)) return true;
  tight = !tight;
  if (findWay(ctx, wx, wz)) return true;
  cell = FINE; tight = true;
  return findWay(ctx, wx, wz);
}

/** İstenen yönde (wx, wz) en çok ilerleten, az dolaşan ve az önce geçilmemiş yere yol bul → way. Yol yoksa false */
function findWay(ctx, wx, wz) {
  wallX = 1e9; gather(cur.x, cur.z);                       // önbellek 2 m bayat olabilir
  riderN = 0;
  const n = ctx.units?.near?.(cur.x, cur.z, 5, crowd) || 0;
  for (let i = 0; i < n && riderN < 16 && shove < 0.5; i++) {
    const u = crowd[i];
    if (u.kind !== 'commander' && u.kind !== 'knight') continue;
    const q = riderN++ * 5;
    riders[q] = u.x; riders[q + 1] = u.z; riders[q + 2] = -Math.sin(u.yaw); riders[q + 3] = -Math.cos(u.yaw); riders[q + 4] = u.kind === 'commander' ? 0.9 : 0.65;
  }
  const S1 = Math.round(cell * 100), S2 = Math.round(cell * 141);       // maliyet: cm
  gridFree.fill(0); gridCost.fill(32000);
  let head = 0, tail = 0;
  // Komutan engele dayalıdır: yakındaki ilk boş hücrelerden başla; dar bir çentiğin ucundaysa 1 m'ye kadar bak
  for (let R = 2; R <= 5 && !tail; R += 3) for (let j = MID - R; j <= MID + R; j++) for (let i = MID - R; i <= MID + R; i++) {
    const c = j * GRID + i, d = hypot(i - MID, j - MID);
    if (d < R + 0.3 && gridOpen(c) && (R === 2 || slit((i - MID) * cell, (j - MID) * cell))) { gridCost[c] = d * S1; gridFrom[c] = -1; queue[tail++] = c; }
  }
  while (head !== tail) {
    const c = queue[head++ & 4095], i = c % GRID, j = c / GRID | 0;
    head &= 4095;
    for (let k = 0; k < 8; k++) {
      const a = k < 4 ? (k & 1 ? 0 : k - 1) : (k & 1 ? 1 : -1), b = k < 4 ? (k & 1 ? k - 2 : 0) : (k < 6 ? 1 : -1), x = i + a, y = j + b;
      if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue;
      const q = y * GRID + x, g = gridCost[c] + (a && b ? S2 : S1);
      if (g >= gridCost[q] || !gridOpen(q) || (a && b && !(gridOpen(j * GRID + x) && gridOpen(y * GRID + i)))) continue;
      gridCost[q] = g; gridFrom[q] = c;
      queue[tail] = q; tail = (tail + 1) & 4095;
    }
  }
  let best = -1, top = -1e9, side = 0, adv = 0;
  for (let c = 0; c < GRID * GRID; c++) {
    if (gridCost[c] < 100 || gridCost[c] >= 32000) continue;
    const ex = (c % GRID - MID) * cell, ez = ((c / GRID | 0) - MID) * cell, ahead = ex * wx + ez * wz, lat = ez * wx - ex * wz;
    let v = ahead - gridCost[c] * 0.003 + hand * lat * 0.5;
    if (v <= top) continue;
    for (let i = 0; i < Math.min(crumbN, CRUMBS) * 2; i += 2) if ((cur.x + ex - crumbs[i]) ** 2 + (cur.z + ez - crumbs[i + 1]) ** 2 < 0.4) v -= 0.8;
    if (v > top) { top = v; best = c; side = lat; adv = ahead; }
  }
  if (best < 0) return false;
  if (Math.abs(side) > 0.3) hand = side < 0 ? -1 : 1;
  sideways = adv < 0.6;
  let len = 0;
  for (let c = best; c >= 0; c = gridFrom[c]) if (++len > WAY) return false;
  wayN = len; wayI = 0;
  for (let c = best; len > 0; c = gridFrom[c]) { len--; way[len * 2] = cur.x + (c % GRID - MID) * cell; way[len * 2 + 1] = cur.z + ((c / GRID | 0) - MID) * cell; }
  return true;
}

function dropCrumb() { const i = (crumbN++ % CRUMBS) * 2; crumbs[i] = cur.x; crumbs[i + 1] = cur.z; }

/** Karede bir: basılı tuşla ilerleyemeyen komutanı açık yola çevir. Işınlamaz, engelden geçirmez; yalnız yürüyüş yönünü değiştirir */
function help(ctx, dt, C, ts) {
  const I = fp.in, p = fp.p, l = fp.mode === MODE.FPS && I.active && !stagger && !p.dead ? hypot(I.fwd, I.right) : 0;
  const k = 1 - Math.exp(-13 * dt);
  goX += ((cur.x - seenX) / dt - goX) * k; goZ += ((cur.z - seenZ) / dt - goZ) * k;      // yönlü ortalama: yerinde titremek ilerlemek değildir
  seenX = cur.x; seenZ = cur.z;
  if (fp.c.swing || I.attack || fp.c.block) calmAt = fp.now + 900;      // savaşırken at yerini korur
  if (l < 0.05 || dashM > 0 || still || fp.now < calmAt) { helping = false; blocked = shove = 0; return; }
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), wx = (-sin * I.fwd + cos * I.right) / l, wz = (-cos * I.fwd - sin * I.right) / l;
  if (wx * helpX + wz * helpZ < 0.8) { helping = false; blocked = Math.min(blocked, HELP_AFTER * 0.5); hand = crumbN = 0; tight = true; helpX = wx; helpZ = wz; }      // oyuncu başka yöne döndü
  blocked = hypot(goX, goZ) < Math.min(HELP_STUCK, C.speed * ts * 0.3) ? blocked + dt : Math.max(0, blocked - dt * 2);
  shove = clamp01(shove + (blocked > 0.3 && around ? 5 : mountCount ? 0 : -1.5) * dt);

  if (helping) {
    // İlk takıldığı yeri geçti ve önü açık: yolu yeniden oyuncunundur
    if ((cur.x - hitX) * wx + (cur.z - hitZ) * wz > 0.15) {
      const was = tight; let s = 0;                      // durduğu yer de geniş payla boş olmalı: yoksa pay büyüyünce geri itilir
      tight = false;
      while (s < 1.3 && open(cur.x + wx * s, cur.z + wz * s)) s += 0.2;
      tight = was;
      if (s >= 1.3) { helping = false; blocked = 0; return; }
    }
    while (wayI < wayN && (way[wayI * 2] - cur.x) ** 2 + (way[wayI * 2 + 1] - cur.z) ** 2 < (cell < CELL ? 0.03 : 0.12)) { if (!(wayI & 1)) dropCrumb(); wayI++; }
    if (wayI < wayN && blocked < 0.45) return;
    if (wayI < wayN) tight = !tight;                       // bu yol yürünemedi: ötekiyle ara
    helping = seek(ctx, wx, wz);
    blocked = 0; askAt = fp.now + 400;
  } else if (blocked > HELP_AFTER && fp.now >= askAt) {
    askAt = fp.now + 200;
    if (!seek(ctx, wx, wz) || (sideways && blocked < HELP_SIDE)) return;
    if (!crumbN || (cur.x - hitX) * wx + (cur.z - hitZ) * wz > 0.8) { crumbN = 0; hitX = cur.x; hitZ = cur.z; }       // önceki engel geride kaldı
    dropCrumb();
    helping = true; blocked = 0;
  }
}

// ---------------------------------------------------------------- bir adım

/** out'a git; adım, hızın ve OUT_V'nin izin verdiğinden uzunsa süzülerek (ışınlanma olmaz) */
function glide(vx, vz, ts) {
  const mx = out.x - cur.x, mz = out.z - cur.z, l = hypot(mx, mz), most = Math.max(OUT_V * ts, hypot(vx, vz) * 1.3 + 1) * H, s = l > most ? most / l : 1;
  cur.x += mx * s; cur.z += mz * s;
}

function advance(C, ts) {
  const p = fp.p, I = fp.in, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  let vx = p.vx, vz = p.vz;
  const speed = hypot(vx, vz);
  const dashing = dashM > 0;
  let f = 0, r = 0;
  const aiming = fp.c.cast.aiming;
  if (fp.mode === MODE.FPS && I.active && !stagger && !p.dead && !still) { f = I.fwd; r = I.right; }
  const len = Math.min(1, hypot(f, r));
  const after = len > 0.05 ? C.speed * ts * (fp.c.block ? C.blockMult : I.run && !tired ? C.runMult : 1) : 0;      // dalıştan sonraki hız
  if (dashOn && !dashing) {                       // dalış bitti (menzil, engel, düzeltme ya da ret): hızı koşuya taşınmaz, tuş yoksa olduğu yerde durur
    dashOn = false;
    const k = Math.min(1, after / (speed || 1));
    vx *= k; vz *= k;
  }
  const push = helping ? 0.35 : 1;                // dolanırken kalabalık atı yoldan savurmaz
  let px = pushX * push, pz = pushZ * push;
  if (dashing || still) px = pz = 0;              // sunucu dalışta ve hazırlıkta itmez: iki yan aynı yerde kalsın

  if (dashing) {
    dashOn = true;
    // Tuş basılıysa sonunda dörtnala bağlanır, değilse tam menzilde durur; son adım menzili aşmaz
    const end = Math.max(DASH_END * ts, after);
    const v = Math.min(end + Math.max(0, dashV - end) * Math.min(1, dashM / DASH_EASE), dashM / H);
    vx = dashX * v; vz = dashZ * v; run = false;
    dashM -= v * H;
    if (dashM < 1e-6) dashM = 0;
  } else if (len > 0.05) {
    const l = hypot(f, r);
    let dx = (-sin * f + cos * r) / l, dz = (-cos * f - sin * r) / l, ahead = f / l, most = 1e9;
    if (helping && wayI < wayN) {                 // dolanma: yol üstünde biraz ilerideki noktaya
      const i = Math.min(wayI + (blocked > 0.1 ? 0 : 1), wayN - 1) * 2, gx = way[i] - cur.x, gz = way[i + 1] - cur.z, gl = hypot(gx, gz) || 1;
      dx = gx / gl; dz = gz / gl; ahead = -sin * dx - cos * dz; most = sideways ? HELP_SIDE_V * ts : C.speed * ts * 0.8;
    }
    run = I.run && !tired && !fp.c.block && !aiming && ahead > C.dirCos && !helping;
    const climb = clamp((ground ? ground.height(cur.x + dx * 0.7, cur.z + dz * 0.7) - ground.height(cur.x, cur.z) : 0) / 0.7 * HILL, 0, HILL_MAX);
    const want = Math.min(most, C.speed * ts * len * (ahead > C.dirCos ? 1 : ahead < -C.dirCos ? C.backMult : C.sideMult)
      * (run ? C.runMult : 1) * (fp.c.block ? C.blockMult : 1) * (aiming ? aimSpeed : 1) * (1 - climb) * drag);
    // İstenen yöndeki hız ivmeyle artar; yana kalan hız atın tutunması kadar sürer
    let along = vx * dx + vz * dz;
    const grip = Math.exp(-lerp(GRIP_SLOW, GRIP_FAST, clamp01(speed / 12)) * H), sx = (vx - dx * along) * grip, sz = (vz - dz * along) * grip;
    if (along < -1e-3) along = Math.min(0, along + BRAKE * H);      // 0 ile karşılaştırılmaz: yuvarlama artığı atı yerinde kilitliyordu
    else if (along < want) along = Math.min(want, along + ACCEL * ts * (1.15 - 0.75 * along / (C.speed * C.runMult * ts)) * H);
    else along = Math.max(want, along - BRAKE * 0.6 * H);
    vx = dx * along + sx; vz = dz * along + sz;
    const back = -(px * dx + pz * dz) - want * 0.4;         // kalabalık yavaşlatır ama tuşa basılıyken geri itip durduramaz
    if (back > 0) { px += dx * back; pz += dz * back; }
    const v = hypot(vx, vz), cap = Math.max(want, speed - BRAKE * 0.6 * H);   // savrulma toplam hızı sınırın üstüne çıkarmaz
    if (v > cap && v > 0) { vx *= cap / v; vz *= cap / v; }
  } else {
    run = false;
    const k = Math.max(0, speed - (still ? plant : COAST + speed * (stagger ? 6 : 2.6)) * H) / (speed || 1);
    vx *= k; vz *= k;
  }

  if (mountCount && !dashing) { slideMounts(vx, vz, len > 0); vx = spot.x; vz = spot.z; }      // yarma dalışı safı delip geçer
  const tx = cur.x + (vx + px) * H, tz = cur.z + (vz + pz) * H;
  collide(tx, tz, helping && tight ? BODY * 0.8 : BODY, out);      // dar yol hangi payla arandıysa (open) onunla yürünür
  if (out.stuck && !inside(tx, tz)) {             // iki engel arasında çözüm gidip geliyor ama yerin kendisi boş
    cur.x = tx; cur.z = tz;
  } else if (helping && wayI < wayN && (out.stuck || (blocked > 0.12 && !wayI))) {      // iki engelin arasına kısıldı: bulunan yolun ilk boş hücresine (en çok 0,5 m) yavaşça süzül
    const gx = way[wayI * 2] - cur.x, gz = way[wayI * 2 + 1] - cur.z, s = Math.min(1, 1.6 * H / (hypot(gx, gz) || 1));
    if (clear(cur.x + gx * s, cur.z + gz * s, BODY * 0.4, 0.8, ROCK_BODY * 0.4)) { cur.x += gx * s; cur.z += gz * s; }
    vx *= 0.8; vz *= 0.8;
  } else if (out.stuck && !inside(cur.x, cur.z)) {       // köşe: tek eksende kayılabiliyorsa kay, yoksa yerinde kal
    const ax = collide(tx, cur.z, BODY, out).stuck ? 0 : Math.abs(out.x - cur.x), bx = out.x, bz = out.z, az = collide(cur.x, tz, BODY, out).stuck ? 0 : Math.abs(out.z - cur.z);
    if (ax > az) { out.x = bx; out.z = bz; }
    if (ax > 0 || az > 0) glide(vx + px, vz + pz, ts);
    vx *= 0.8; vz *= 0.8;
  } else {
    if (out.hit) {
      const nx = out.x - tx, nz = out.z - tz, l = hypot(nx, nz);
      if (l > 1e-6) {
        const vn = (vx * nx + vz * nz) / l;
        if (vn < 0) {
          vx -= (nx / l) * vn; vz -= (nz / l) * vn;
          const side = (vx * -nz + vz * nx) / l;  // ağaca ya da köşeye dümdüz gelince at kendiliğinden yana kayar
          if (helping) { /* yön zaten yolun */ } else if (treesOnly && len > 0) {
            if (Math.abs(side) < SIDLE) { const s = (side < 0 ? -SIDLE_ACC : SIDLE_ACC) * H / l; vx += -nz * s; vz += nx * s; }
          } else if (Math.abs(side) < -vn * 0.3 && len > 0) { const s = (side < 0 ? -1 : 1) * -vn * 0.3 / l; vx += -nz * s; vz += nx * s; }
          if (dashing && treesOnly) {             // sunucuda ağaç yok, dalış orada sürer: at gövdenin yanından dolanır, yitirdiği yol menzilden düşülmez
            const s = side < 0 ? -TREE_DODGE : TREE_DODGE;
            out.x += (-nz / l) * s; out.z += (nx / l) * s;
            dashM += Math.max(0, dashV * H - ((out.x - cur.x) * dashX + (out.z - cur.z) * dashZ)) * 0.9;
          } else if (dashing && -vn > 0.9 * hypot(vx + (nx / l) * vn, vz + (nz / l) * vn)) { dashM = 0; stoodUntil = fp.now + 1200; }   // sunucu gibi: sıyırıyorsa kayarak sürer
        }
      }
    }
    // İçeride başladıysa (doğma, sunucu düzeltmesi, üstüne dikilen yapı) dışarı süzülür
    if (!buried) { buriedAt = fp.now; leaveX = NaN; inX = cur.x; inZ = cur.z; buried = (out.stuck || hypot(out.x - cur.x, out.z - cur.z) > 0.3) && !clear(cur.x, cur.z, BODY * 0.3, 0.88, ROCK_BODY * 0.4); }
    else if (clear(cur.x, cur.z, BODY * 0.95, 0.999, ROCK_BODY * 0.95)) buried = false;
    if (buried && wayOut(cur.x, cur.z)) { out.x = spot.x; out.z = spot.z; }
    glide(vx + px, vz + pz, ts);
  }
  squeeze = clamp01(squeeze + (len > 0 && treesOnly && (out.hit || out.stuck) && hypot(vx, vz) < 2 ? 3 : -1.5) * H);
  p.vx = vx; p.vz = vz;

  const S = C.stamina;
  if (run && speed > 1) {
    p.stamina = Math.max(0, p.stamina - S.run * ts * H);
    restAt = fp.now + (S.regenDelay / ts) * 1000;
    if (p.stamina <= 0 && !tired) { tired = true; emit('exhausted'); }
  } else if (fp.now >= restAt) p.stamina = Math.min(p.staminaMax, p.stamina + S.regen * ts * H);
  if (tired && p.stamina >= S.recover) tired = false;
}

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

const PLANTED = { quake: 'wind', banner: 'wind', doom: 'lock' };       // yerinde hazırlanan yetenek → süresini veren alan (fp.c.cast)

function onAbility(e) {
  const ab = store.config?.heroAbilities?.commander?.[e.id];
  if (!ab) return;
  if (PLANTED[e.id]) plant = fp.p.speed / (ab.brake || PLANT_SEC) * (store.timeScale || 1);
  else if (e.id === 'spear') aimSpeed = ab.aimSpeed || 1;
  else if (e.id === 'breach') {
    // Sunucudaki dalışın aynısı: yerde her yönde aynı menzil ve hız
    const ts = store.timeScale || 1;
    dashX = -Math.sin(fp.p.yaw); dashZ = -Math.cos(fp.p.yaw);
    dashM = ab.rangeM; dashV = ab.speedM * ts;
    dashUntil = fp.now + (ab.rangeM / ab.speedM / ts) * 2000;
  }
}

/** Yerinde hazırlık sürüyor mu? Sunucunun kuralıyla aynı: quake ve banner vuruşa, doom kilidin sonuna kadar */
function planted() {
  const K = fp.c.cast, f = PLANTED[K.id];
  return !!f && fp.now < K.at + K[f] * 1000;
}

/**
 * Karakol kilidi: ayaktaki düşman karakolunun arkasındaki bölgeye geçilmez (sunucu da orada durdurur; burada da durmazsa komutan geri
 * çekilirdi). At sınır boyunca kayar. Geldiği bölgeye ve son açık bölgesine dönüş serbesttir (server/blitz.js → _gated).
 */
function border(ctx) {
  const G = gateTable(), sc = store.scene;
  if (!sc?.hitTestZone) return;
  const at = (x, z) => sc.hitTestZone(x * LX * 5, z * LY * 5);
  if (!G || hypot(cur.x - okX, cur.z - okZ) > 6) {               // kilit yok ya da yeni giriş / ışınlanma
    if (G) { zone = at(cur.x, cur.z); zoneFrom = -1; if (zone >= 0 && !zoneLocked(zone)) zoneOpen = zone; } else zone = -1;
    okX = cur.x; okZ = cur.z;
    return;
  }
  const n = store.continent.zones.length, shut = (z) => z >= 0 && zone >= 0 && z !== zone && z !== zoneFrom && z !== zoneOpen && G[zone * n + z] === 1;
  let z = at(cur.x, cur.z);
  if (shut(z)) {
    const nx = cur.x, nz = cur.z;
    if (!shut(at(nx, okZ))) cur.z = okZ; else if (!shut(at(okX, nz))) cur.x = okX; else { cur.x = okX; cur.z = okZ; }
    prev.x = cur.x; prev.z = cur.z; fix.x = fix.z = 0; dashM = 0;
    if (cur.x !== nx) fp.p.vx = 0;
    if (cur.z !== nz) fp.p.vz = 0;
    if (fp.now > gateSaid) { gateSaid = fp.now + 6000; ctx.toast?.('Karakol düşmeden arkasına geçilmez', { dur: 2600 }); }
    z = at(cur.x, cur.z);
  }
  if (z >= 0 && z !== zone) { zoneFrom = zone; zone = z; }
  if (zone >= 0 && !zoneLocked(zone)) zoneOpen = zone;
  okX = cur.x; okZ = cur.z;
}

// ---------------------------------------------------------------- modül

const motion = {
  name: 'motion',
  stride: 0, gait: 0, accel: 0, lean: 0, slope: 0, guide: 0,

  async init(ctx) {
    ctx.collide = collide;
    propTrees = () => ctx.propTrees;
    ctx.motion = motion;
    const dir = new URL('../../assets/fp/', import.meta.url).href, map = `${dir}map_${store.mapId}.kfp`;
    trees = (await loadPack(map)).meta.trees;
    try { ({ rocks, edges } = await compute('./motion_data.js', { map, doga: `${dir}doga_set.kfp` })); } catch (e) { console.warn('[fp] kayalar engelsiz', e); }
  },

  rockTop(x, z, pad) {
    let top = -Infinity;
    if (rocks) for (let i = 0; i < rocks.length; i += 6) if (Math.abs(rocks[i] - x) < rocks[i + 2] + pad && Math.abs(rocks[i + 1] - z) < rocks[i + 2] + pad && rockDist(i, x, z) < pad) top = Math.max(top, rocks[i + 3]);
    return top;
  },

  enter(ctx) {
    ground = ctx.ground;
    acc = 0; wroteX = wroteZ = lastY = NaN;
    fix.x = fix.z = 0;
    dashM = plant = stoodUntil = restAt = squeeze = shove = blocked = calmAt = askAt = goX = goZ = hand = crumbN = 0; run = stagger = buried = helping = still = dashOn = false;
    tired = fp.p.stamina < (fp.cfg?.stamina.recover ?? 22) && fp.p.stamina <= 0;
    lastStamina = fp.p.stamina;
    yaw0 = fp.p.yaw;
    wallX = wallZ = okX = okZ = 1e9; zoneOpen = -1;
    foot = 0;
    motion.stride = motion.gait = motion.accel = motion.lean = motion.slope = 0;
    offs.push(on('ability', onAbility), on('denied', (_, id) => { if (id === 'breach') dashM = 0; }));
  },

  onState(st) {
    const us = st.units;
    for (let i = 0; i < us.length; i++) if (us[i].id === fp.heroId) { stagger = !!us[i].sg; srvX = us[i].x / LX; srvZ = us[i].y / LY; return; }
  },

  reconcile(dx, dz, snap) {
    // Yarma sürerken sunucu daha önde: aradaki yol zaten dalışın yoluydu, kalandan düşülür. Düşülmeyince iki kez gidiliyordu
    // (15,6 m'lik dalış 21,5 m sürüyordu). Belirgin gerideyse dalışı bir engel kesmiştir, burada da biter.
    const along = dx * dashX + dz * dashZ;
    if (!snap && along > 0 && fp.now < stoodUntil) { dx -= along * dashX; dz -= along * dashZ; }     // kaya sunucuda yok: komutan orada bize geri yürür
    if (dashM > 0) {
      if (along < -1) dashM = 0; else dashM = Math.max(0, dashM - Math.max(0, along));
    }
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
    if (p.x !== wroteX || p.z !== wroteZ) { cur.x = prev.x = p.x; cur.z = prev.z = seenZ = p.z; seenX = p.x; lastY = NaN; helping = false; crumbN = 0; }   // giriş ya da dışarıdan taşıma
    if (p.stamina < lastStamina - 0.01) restAt = fp.now + (C.stamina.regenDelay / ts) * 1000;   // saldırı harcadı
    if (p.stamina <= 0) tired = true;

    if (fp.now > dashUntil) dashM = 0;
    still = planted();
    if (fix.x || fix.z) {
      const d = hypot(fix.x, fix.z), k = d < 0.004 ? 1 : 1 - Math.exp(-(d > 1.2 ? 16 : 10) * dt), ax = fix.x * k, az = fix.z * k;
      cur.x += ax; cur.z += az; prev.x += ax; prev.z += az;
      fix.x -= ax; fix.z -= az;
    }
    sense(ctx);
    if (dt > 0) help(ctx, dt, C, ts);
    motion.guide = helping ? (sideways ? 2 : 1) : 0;
    const v0 = p.speed;
    for (acc += dt; acc >= H; acc -= H) { prev.x = cur.x; prev.z = cur.z; advance(C, ts); }
    border(ctx);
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
      // Yokuşun hızı da izlenir: yalnız konumu yumuşatmak koşarken yokuşta 0,6 m gömülmeye, inişte 0,3 m havada kalmaya yol açıyordu
      if (Math.abs(p.y - y) > 3 || lastY !== lastY) { if (Math.abs(p.y - y) > 0.3) p.y = y; riseV = 0; } else if (dt > 0) {
        riseV = damp(riseV, clamp((y - lastY) / dt, -9, 9), CLIMB, dt);
        p.y = damp(p.y + riseV * dt, y, FALL, dt);
      }
      lastY = y;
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
    trees = ground = rocks = edges = null;
    if (ctx.motion === motion) ctx.motion = null;
  },
};
export default motion;
