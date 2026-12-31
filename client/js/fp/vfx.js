// Komutan gözü — yetenek gösterimlerinin yönetmeni (docs/YETENEK_SOZLESMESI.md §7-9, docs/GOSTERIM_3.md). Tarifler vfx_data.js'te.
// Çizim: vfx_mat.js (zemin izi, yıldırım, toz, alev) + vfx_esya.js (gerçek eşya: kalkan, mızrak, sancak, taş, levha). Uzun süren iki iş ayrıdır:
//   vfx_kalkan.js  Kalkan Duvarı      vfx_isaret.js  nişan hattı, sınır, mühür ve kimin etkilendiği (nara, boru, sancak)
//
// 'strike' ve 'castCancel' olaylarının TEK yayıcısıdır:
//   strike { id, x, z, fx, fz, r }: KENDİ vuruşumuz oynadı. An = max(basış + wind, sunucunun olayı); mızrakta bırakıştan önce olmaz.
//     x, z: etkinin merkezi (mızrakta saplandığı yer), fx, fz: metre uzayında birim yön, r: yarıçap (m). Nesne yeniden kullanılır.
//   castCancel { id }: kendi hazırlığımız kesildi (sunucunun castEnd'i ya da ölüm).
// Onay gecikirse el tepede bekler (APEX_HOLD), sonra hafif toz kalkar; vuruş ve çatlak ancak onay gelince oynar. Ret, iptal, ölüm
// ve moddan çıkış hazırlığın görüntüsünü siler: hayalet çatlak kalmaz.
//
// Karede ve olayda nesne yaratılmaz: gösterimler (SHOWS) sabit yuvalardır, çizene tek `o` nesnesi verilir.
// vfx_mat.js yoksa ya da kurulamadıysa görüntü çizilmez ama zamanlama ve olaylar aynen işler.
import { fp, MODE, on, emit } from './state.js';
import { LX, LY, lx2x, ly2z } from './coords.js';
import { hypot, clamp01, smoothstep, scratch } from './mathpool.js';
import * as kalkan from './vfx_kalkan.js';
import * as isaret from './vfx_isaret.js';
import { clothTone } from './units_mat.js';
import { loadPack, loadTexture } from './pack.js';
import { store } from '../store.js';
import { HERO, IDS, APEX_HOLD, COLORS } from './ability_contract.js';
import { compile, COLS, W, OPS, GROUND, AIR, SMOKE, PROP, LIFE } from './vfx_data.js';
import { fxStop, fxShake, fxRumble, fxKick, fxSlam, fxSparks, fxChips, fxBlades, fxEmbers, fxAdim } from './juice.js';

const FAR = 90;                 // m: ötesindeki yetenek çizilmez (ulti 1,4 katı)
const GIVE_UP = 2000;           // ms: vuruş anından bu kadar sonra da onay yoksa basış unutulur (geç gelen olay yine oynar)
const STD_WAIT = 700;           // ms: sancak olayı bu sürede gelmezse `std` alanından sessizce kurulur
const N_SHOW = 20, N_SLOT = 40, N_ID = 24, N_STD = 8;
const DENS = { high: 1, balanced: 0.75, eco: 0.45 };
const FOREVER = 1e9;
const FIRE_NEAR = 1.9;          // m: gözden bu kadar yakına alev konmaz; iri dilde pay boyuyla artar
const WAKE = 1500;              // ms: naranın parıltısı bu süre güçlü, sonra zayıf ışıltı
const GRASS_HOLD = 1500;        // ms: dalga geçtikten sonra ot bu süre yatık kalır, sonra flora.js doğrultur
const PUFF = 1.45;              // atlastaki duman ve toz öbeği karenin yarısını kaplar: tarifteki boy gözle görülen boydur

const { v: [v1, v2, v3] } = scratch('vfx');
const IDX = {};                 // kimlik → sıra
for (let i = 0; i < IDS.length; i++) IDX[IDS[i]] = i;
const WARCRY = IDX.warcry, SHIELD = IDX.shieldwall, RALLY = IDX.rally, BREACH = IDX.breach, SPEAR = IDX.spear, BANNER = IDX.banner, DOOM = IDX.doom;

// Tarif tablosunun sütunları ve tür sınırları
const c = (n) => COLS.indexOf(n);
const cT = c('t'), cOP = c('op'), cN = c('n'), cR = c('r'), cBAND = c('band'), cM = c('m'), cLEN = c('len'), cSIZE = c('size'), cLIFE = c('life'), cDUR = c('dur'),
  cH = c('h'), cFWD = c('fwd'), cOUT = c('out'), cUP = c('up'), cSPREAD = c('spread'), cWALL = c('wall'), cTAN = c('tan'), cAT = c('at'), cCOLOR = c('color'), cHEAT = c('heat'), cGLOW = c('glow'), cK = c('k'),
  cMUST = c('must'), cHOLD = c('hold'), cFOL = c('fol');
const AIR0 = GROUND.length, SMOKE0 = AIR0 + AIR.length, PROP0 = SMOKE0 + SMOKE.length, EXTRA0 = PROP0 + PROP.length;
const op = (n) => OPS.indexOf(n);
const oROCK = op('rock'), oFIRE = op('fire'), oDUST = op('dust'), oSOIL = op('soil'), oSTREAK = op('streak'), oFLASH = op('flash'), oSHOCK = op('shock'), oSHAKE = op('shake'), oRUMBLE = op('rumble'), oKICK = op('kick'), oSPARKS = op('sparks'), oCHIPS = op('chips'),
  oDARKEN = op('darken'), oGRASS = op('grass'), oGLINT = op('glint'), oWALL = op('wall'), oFLOW = op('flow'), oWAKE = op('wake'), oCRACKLE = op('crackle'), oTIP = op('tip'), oPLANT = op('plant'), oLIGHT = op('light'), oSLAM = op('slam'), oBLADES = op('blades'), oEMBERS = op('embers'), oTOUCH = op('touch'), oBREATH = op('breath'), oGLEAM = op('gleam'), oSLAB = op('slab'), oFLAG = op('flag'), oSTOP = op('stop'), oGOK = op('gok');

let table = null, from = null, count = null;
let ctx = null, mat = null, E = null, offs = [], textures = [];
let calm = null, parmak = null, fresh = true;  // fresh: moda yeni girildi, ilk paket dikili sancakları hemen kurar

// Vuruşların ve sınırların ortak, yeniden kullanılan nesneleri
const o = { x: 0.1, y: 0.1, z: 0.1, r: 0.1, len: 0.1, fx: 0.1, fz: 0.1, vx: 0.1, vy: 0.1, vz: 0.1, size: 0.1, life: 0.1, delay: 0.1, color: 0, heat: 0.1, glow: 0.1, k: 0.1, seed: 0.1 };
const strikeEv = { id: '', x: 0.1, z: 0.1, fx: 0.1, fz: 0.1, r: 0.1 }, cancelEv = { id: '' };
const near = [];

// Math.random bellek ayırır
const RS = new Int32Array([0x1d872b41]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }

// ---------------------------------------------------------------- yuvalar

/** Olayın metreye çevrilmiş kopyası */
const makeInfo = () => ({ unitId: -1, ownerId: null, ti: -1, x: 0.1, z: 0.1, fx: 0.1, fz: -0.9, tx: 0.1, tz: 0.1, r: 0.1, len: 0.1, dur: 0.1, rm: new Float64Array(3) });
const got = IDS.map(makeInfo), tmp = makeInfo();

// Kendi basışlarımız, yetenek başına bir
const P = {
  on: new Uint8Array(8), fresh: new Uint8Array(8), have: new Uint8Array(8), dust: new Uint8Array(8),
  at: new Float64Array(8), wind: new Float64Array(8), rel: new Float64Array(8), show: new Int32Array(8).fill(-1),
};

const SHOWS = Array.from({ length: N_SHOW }, (_, n) => ({
  n, on: false, id: 0, feel: false, own: false, full: true, flashed: false, unitId: -1, ownerId: null, ti: -1,
  t0: 0.1, step: 0, end: 0, scale: 0.1, dur: 0.1, x: 0.1, y: 0.1, z: 0.1, fx: 0.1, fz: 0.1, tx: 0.1, ty: 0.1, tz: 0.1, r: 0.1, len: 0.1, rm: new Float64Array(3),
  dark: 0.1, glintTill: 0.1, flowTill: 0.1, wakeTill: 0.1, touchR: 0.1, touchLife: 0.1, crackTill: 0.1, tipTill: 0.1, grassTill: 0.1, grassR: 0.1, grassLife: 0.1, next: 0.1,
  color: 0, turn: 0,
  // Çizdiği uzun ömürlü parçalar: yuva, bitiş (ms), tablodaki satırı (birimi ya da hedefi izleyenler; -1 = durur), vuruşta kalkar mı
  nSlot: 0, slot: new Int32Array(N_SLOT), slotEnd: new Float64Array(N_SLOT), slotRow: new Int32Array(N_SLOT), slotHold: new Uint8Array(N_SLOT),
  // Etkilenen askerler (nara parıltısı, kalkanlar, boru izleri)
  nId: 0, ids: new Int32Array(N_ID), key: new Float64Array(N_ID),
}));

/** Tehlike sınırının ölçüleri (vfx_isaret.js'e verilir) */
const TELE = { unitId: -1, x: 0.1, z: 0.1, r: 0.1, len: 0.1, fx: 0.1, fz: 0.1 };
const kazik = new Int32Array(8);

// Dikili sancaklar, sahibine göre
const STDS = Array.from({ length: N_STD }, () => ({ owner: null, until: -1.5, seen: 0.1, at: 0.1, show: -1 }));

// Ekran: parlama, kararma, hava bükülmesi
const V = { flash: 0.1, flashEnd: 0.1, fade: 0.1, shock: 0.1, shockAt: 0.1, shockLife: 0.1, sx: 0.1, sy: 0.1, sz: 0.1, sr: 0.1, cy: 0.1, own: false, dirty: false, still: -0.5, dens: 0.9 };

// ---------------------------------------------------------------- küçük yardımcılar

const height = (x, z) => (ctx.ground ? ctx.ground.height(x, z) : 0);
const speedUp = () => store.timeScale || 1;
const cfgOf = (i) => store.config?.heroAbilities?.[HERO]?.[IDS[i]];
const unit = (id) => (ctx.units && id >= 0 ? ctx.units.get(id) : null);

/** Sahibin rengi, 0xrrggbb */
function teamColor(ownerId) {
  const css = store.players?.[ownerId]?.color;
  const n = typeof css === 'string' && css[0] === '#' && css.length === 7 ? parseInt(css.slice(1), 16) : NaN;
  return n >= 0 ? n : COLORS.gold;
}

/** Krallığın kumaş tonu (doğrusal), units_mat.js ile aynı */
const S8 = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
function ton(ownerId, out) {
  const n = teamColor(ownerId);
  out.r = S8(n >> 16 & 255); out.g = S8(n >> 8 & 255); out.b = S8(n & 255);
  return clothTone(out);
}

/** Kimliğin üçüncü sekizlisi eşyayı gösterir (vfx_esya.js), öteki vfx_mat.js yuvasıdır */
const sondur = (slot) => { if ((slot >> 8 & 255) === 3) E?.kapat(slot); else mat?.kill(slot); };

function isFoe(ownerId) {
  if (ownerId === store.myPlayerId) return false;
  const all = store.players, mine = all?.[store.myPlayerId]?.teamId, his = all?.[ownerId]?.teamId;
  return !(his && his === mine);
}

/** Mantıksal birim yön → I.fx, I.fz (metre uzayında birim) */
function setDir(I, fx, fy) {
  const x = fx / LX, z = fy / LY, l = hypot(x, z);
  if (l > 1e-6) { I.fx = x / l; I.fz = z / l; }
}

/** Sunucu olayını I'ya kopyalar */
function readEvent(I, ev, i) {
  const own = ev.unitId === fp.heroId, r = own ? null : unit(ev.unitId), yaw = own ? fp.p.yaw : r ? r.yaw : 0, c = cfgOf(i), ts = speedUp();
  I.unitId = ev.unitId; I.ownerId = ev.ownerId; I.ti = ev.tk === 'u' ? ev.ti : -1;
  I.x = lx2x(ev.x); I.z = ly2z(ev.y);
  I.fx = -Math.sin(yaw); I.fz = -Math.cos(yaw);
  if (ev.fx || ev.fy) setDir(I, ev.fx, ev.fy);
  // Komutanı izleyen etkiler öngörülen yerden çıkar; yere vuranlar sunucunun vurduğu yerde kalır
  if (own && (i === WARCRY || i === SHIELD || i === RALLY || i === BREACH)) { I.x = fp.p.x; I.z = fp.p.z; }
  I.rm.fill(0);
  if (i === DOOM) { const m = ev.rm || c?.radiiM; for (let k = 0; k < 3; k++) I.rm[k] = m?.[k] || 3.5 * (k + 1); I.r = I.rm[2]; }
  else I.r = ev.rm > 0 ? ev.rm : ev.r > 0 ? lx2x(ev.r) : 2;
  I.tx = I.x; I.tz = I.z; I.len = 0; I.dur = (ev.dur || c?.dur || 0) / ts;
  if (Number.isFinite(ev.tx)) { I.tx = lx2x(ev.tx); I.tz = ly2z(ev.ty); I.len = hypot(I.tx - I.x, I.tz - I.z); }
  if (i === BREACH) { I.len = c?.rangeM || 13; I.dur = I.len / (c?.speedM || 26) / ts; I.r = 1; }
  if (i === SPEAR && I.len > 0.5) { I.fx = (I.tx - I.x) / I.len; I.fz = (I.tz - I.z) / I.len; }
}

// ---------------------------------------------------------------- gösterim yuvası

/** Çizilen parçaları kaldır; all değilse yalnız vuruşa kadar duranları */
function release(S, all) {
  let k = 0;
  for (let j = 0; j < S.nSlot; j++) {
    if (fp.now >= S.slotEnd[j]) continue;                      // ömrü bitti: yuvası başkasının olmuş olabilir
    if (all || S.slotHold[j]) { sondur(S.slot[j]); continue; }
    S.slot[k] = S.slot[j]; S.slotEnd[k] = S.slotEnd[j]; S.slotRow[k] = S.slotRow[j]; S.slotHold[k++] = S.slotHold[j];
  }
  S.nSlot = k;
}

function endShow(n, all) {
  if (n < 0) return;
  const S = SHOWS[n];
  if (!S.on) return;
  release(S, all);
  S.on = false;
}

function kept(S, slot, life, row, hold) {
  if (!(slot >= 0)) return;
  let j = 0;
  while (j < S.nSlot && S.slotEnd[j] > fp.now) j++;            // ömrü bitenin yerine
  if (j >= N_SLOT) return;
  if (j === S.nSlot) S.nSlot++;
  S.slot[j] = slot; S.slotEnd[j] = fp.now + life * 1000; S.slotRow[j] = row; S.slotHold[j] = hold;
}

const distTo = (x, z) => hypot(x - fp.p.x, z - fp.p.z);

/** Yeni gösterim: info'nun kopyası. feel: hazırlık (scale = hazırlık süresi), değilse vuruş. Çizilmeyecek kadar uzaksa null */
function begin(i, info, feel, at, wind) {
  const own = info.unitId === fp.heroId, d = distTo(info.x, info.z), dT = distTo(info.tx, info.tz);
  if (!own && Math.min(d, dT) > (i === DOOM ? FAR * 1.4 : FAR)) return null;
  let S = null;
  for (let j = 0; j < N_SHOW; j++) if (!SHOWS[j].on) { S = SHOWS[j]; break; }
  if (!S) {                                                    // dolu: en eski, sancak olmayan vuruş gider
    for (let j = 0; j < N_SHOW; j++) { const q = SHOWS[j]; if (q.id !== BANNER && !(q.own && q.feel) && (!S || q.t0 < S.t0)) S = q; }
    if (!S) return null;
    endShow(S.n, false);
  }
  S.on = true; S.id = i; S.feel = feel; S.own = own; S.unitId = info.unitId; S.ownerId = info.ownerId; S.ti = info.ti;
  S.t0 = at; S.step = 0; S.end = at; S.scale = feel ? wind : 1; S.dur = feel ? wind : info.dur;
  S.x = info.x; S.z = info.z; S.y = height(S.x, S.z); S.fx = info.fx; S.fz = info.fz; S.tx = info.tx; S.tz = info.tz; S.ty = height(S.tx, S.tz);
  S.r = info.r; S.len = info.len; S.rm.set(info.rm);
  S.dark = S.glintTill = S.flowTill = S.wakeTill = S.crackTill = S.tipTill = S.grassTill = S.next = 0;
  S.touchR = S.touchLife = 0; S.nSlot = S.nId = 0; S.flashed = false; S.turn = 0; S.color = 0;
  S.full = own || Math.min(d, dT) < 45;
  if (i === DOOM && !feel) rankDoom(S);
  return S;
}

/** Aynı anda çok ultide tam gösterim yalnız en yakın 2'sine */
function rankDoom(S) {
  for (;;) {
    let n = 0, far = null, farD = -1;
    for (let j = 0; j < N_SHOW; j++) {
      const q = SHOWS[j];
      if (!q.on || q.feel || q.id !== DOOM || !q.full || (q !== S && fp.now - q.t0 > 2500)) continue;
      n++;
      const d = q.own ? 0 : distTo(q.x, q.z);
      if (d > farD) { farD = d; far = q; }
    }
    if (n <= 2) return;
    far.full = false;
  }
}

// ---------------------------------------------------------------- tarif adımı

/** Uzaklıkla sönme: kendi ayağımızın dibinde 1 */
function closeness(S, atTarget) {
  if (S.own && !atTarget) return 1;
  const d = atTarget ? distTo(S.tx, S.tz) : distTo(S.x, S.z), k = clamp01(1 - d / (12 + S.r * 2.4));
  return k * k;
}

/** Parça sayısı: kademe, uzaklık ve tam gösterim payı; tarifte sayı varsa en az 1 */
function many(S, n, x, z) {
  const d = distTo(x, z);
  return Math.max(1, Math.round(n * V.dens * (S.full ? 1 : 0.3) * (d < 18 ? 1 : d < 40 ? 0.6 : 0.3)));
}

function clearO() {
  o.vx = o.vy = o.vz = 0; o.delay = 0; o.size = 1; o.r = 1; o.len = 0; o.heat = 0; o.glow = 0; o.k = 1; o.color = 0; o.life = 1;
  o.seed = rnd();
}
/** Tozun rengi: kar örtüsünde ak, yoksa türün kendi rengi (0) */
const dustColor = () => (fp.env.snow > 0.4 ? 0xe4ebf3 : 0);
/** Tarifteki renk; 1 (DUST) güneş vuran tozdur, karda aklaşır */
const tone = (c) => (c === 1 ? (fp.env.snow > 0.4 ? 0xe4ebf3 : 0xb8a588) : c);
/** Fışkıran toprağın rengi: kar örtüsünde kara karışık boz */
const soilColor = () => (fp.env.snow > 0.4 ? 0x9a958f : 0);

function play(S, a) {
  const T = table, no = T[a + cOP] | 0, must = T[a + cMUST];
  if (!S.full && !must) return;
  const target = T[a + cAT] === 1, band = T[a + cBAND] | 0;
  const base = band ? S.rm[band - 1] : S.r, R = T[a + cR] ? base * T[a + cR] : T[a + cM];
  const life = T[a + cDUR] ? S.dur * T[a + cDUR] : T[a + cLIFE];
  const cx = (target ? S.tx : S.x) + S.fx * T[a + cFWD], cz = (target ? S.tz : S.z) + S.fz * T[a + cFWD];
  if (no >= EXTRA0) return extra(S, a, no, target, life, cx, cz, R);
  if (!mat) return;
  const gy = height(cx, cz);
  if (no === oSLAB) return slabs(S, a, cx, cz, R, life);
  if ((no >= SMOKE0 && no < PROP0) || no === oROCK) return cloud(S, a, no, cx, gy, cz, R, life);
  clearO();
  o.x = cx; o.y = gy + T[a + cH]; o.z = cz; o.r = R; o.len = T[a + cLEN] ? S.len * T[a + cLEN] : T[a + cSIZE]; o.fx = S.fx; o.fz = S.fz;
  o.size = T[a + cSIZE] || R; o.life = life; o.color = tone(T[a + cCOLOR]); o.heat = T[a + cHEAT]; o.glow = T[a + cGLOW]; o.k = T[a + cK];
  if (no === oSTREAK && S.own) fromHand(S);
  const slot = no < AIR0 ? mat.ground(OPS[no], o) : no < SMOKE0 ? mat.air(OPS[no], o) : E ? E.mizrak(o) : -1;
  kept(S, slot, life, T[a + cFOL] || (target && S.ti >= 0) ? a : -1, T[a + cHOLD]);
}

/** Kendi mızrağımızın izi: göz hizasından çıksa ucundan bakılır ve görünmez; sağ elin yanından hedefe gider */
function fromHand(S) {
  o.x -= S.fz * 0.55; o.z += S.fx * 0.55; o.y -= 0.25;         // sağ = (-fz, fx)
  const dx = S.tx - o.x, dz = S.tz - o.z, l = hypot(dx, dz) || 1;
  o.fx = dx / l; o.fz = dz / l; o.len = l;
}

const near3 = (a, b) => hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * n parça: r × spread halkasından dışa (out) ve yukarı (up). Göze uzak olandan yakına doğru dizilir: saydam parçalar yazılış
 * sırasıyla çizilir, öndeki alev arkadakinin üstüne binsin.
 */
function cloud(S, a, no, cx, gy, cz, R, life) {
  const T = table, n = many(S, T[a + cN], cx, cz), ring = R * T[a + cSPREAD], out = T[a + cOUT], up = T[a + cUP], prop = no === oROCK, foot = no === oFIRE || no === oSOIL;
  const size = T[a + cSIZE] * (prop || foot ? 1 : PUFF), wall = T[a + cWALL], tan = T[a + cTAN], eye = ctx.camera.position, far = Math.atan2(cz - eye.z, cx - eye.x) + (rnd() - 0.5) * 6.283 / n;
  clearO();
  o.color = tone(T[a + cCOLOR]) || (no === oDUST ? dustColor() : no === oSOIL ? soilColor() : 0); o.heat = T[a + cHEAT]; o.glow = T[a + cGLOW]; o.k = T[a + cK];
  for (let i = 0; i < n; i++) {
    const g = far + ((i & 1 ? 1 : -1) * ((i + 1) >> 1) + (rnd() - 0.5) * (wall ? 0.4 : 0.9)) / n * 6.283, s = Math.sin(g), co = Math.cos(g);
    const q = ring * (wall ? 0.94 + rnd() * 0.12 : 0.7 + rnd() * 0.45), v = out * (0.6 + rnd() * 0.8), w = tan * (0.3 + rnd()), big = foot ? 0.62 + rnd() * rnd() * 1.05 : prop ? 0.45 + rnd() * rnd() * 1.6 : 0.7 + rnd() * 0.65;
    o.x = cx + co * q; o.z = cz + s * q; o.y = height(o.x, o.z) + T[a + cH];
    o.size = size * big; o.r = o.size;
    if (foot && near3(o, eye) < Math.max(FIRE_NEAR, o.size * 1.15)) continue;                      // göz dibindeki levha ekranı kaplardı
    o.vx = co * v - s * w; o.vz = s * v + co * w; o.vy = up * (0.5 + rnd());
    o.fx = co; o.fz = s;
    o.life = life * (0.75 + rnd() * 0.45); o.seed = rnd(); o.delay = foot ? rnd() * 0.09 : 0;      // diller aynı anda kalkmaz
    if (prop) { E?.tas(o); if (big > 0.8 || rnd() < 0.35) plume(); } else mat.smoke(OPS[no], o);
  }
}

/** Yerden fırlayan kırık toprak levhaları: halka boyunca dışa bakar, korla parlar, sonra yerine çöker */
function slabs(S, a, cx, cz, R, life) {
  if (!E) return;
  const T = table, n = Math.min(16, Math.max(5, many(S, T[a + cN], cx, cz))), ring = R * T[a + cSPREAD], turn = rnd() * 6.283, e = ctx.camera.position;
  for (let i = 0; i < n; i++) {
    clearO();
    const g = turn + (i + (rnd() - 0.5) * 0.6) / n * 6.283, q = ring * (0.92 + rnd() * 0.16);
    o.fx = Math.sin(g); o.fz = Math.cos(g); o.x = cx + o.fx * q; o.z = cz + o.fz * q; o.y = height(o.x, o.z);
    if (hypot(o.x - e.x, o.z - e.z) < 1.5) continue;                       // göz dibinde levha görüşü kapatır
    o.size = T[a + cSIZE] * (0.7 + rnd() * 0.6); o.life = life * (0.8 + rnd() * 0.4); o.heat = T[a + cHEAT]; o.len = 0.30 + rnd() * 0.45; o.delay = rnd() * 0.05; o.seed = rnd();
    kept(S, E.levha(o), o.life, -1, 0);
  }
}

const Q = { x: 0.1, y: 0.1, z: 0.1, vx: 0.1, vy: 0.1, vz: 0.1, size: 0.1, heat: 0.1, life: 0.1, color: 0 };
/** Uçan taşın ardında bıraktığı toz ve düştüğü yerde kalkan öbek: yolu baştan bellidir, parçalar gecikmeyle şimdiden atılır */
function plume() {
  Q.x = o.x; Q.y = o.y; Q.z = o.z; Q.vx = o.vx; Q.vy = o.vy; Q.vz = o.vz; Q.size = o.size; Q.heat = o.heat; Q.life = o.life; Q.color = o.color;
  const fl = o.y - 0.1, t1 = (o.vy + Math.sqrt(o.vy * o.vy + 2)) / 9.8, n = V.dens > 0.9 ? 3 : V.dens > 0.5 ? 2 : 0;
  o.heat = 0; o.k = 0.42; o.color = dustColor();
  for (let i = 0; i < n; i++) {
    const t = t1 * (0.12 + 0.24 * i);
    o.x = Q.x + Q.vx * t; o.z = Q.z + Q.vz * t; o.y = Q.y + Q.vy * t - 4.9 * t * t; o.vx = Q.vx * 0.35; o.vz = Q.vz * 0.35; o.vy = 0.1;
    o.size = o.r = (0.16 + Q.size * 1.5) * PUFF * (1 - i * 0.18); o.life = 0.55 + rnd() * 0.3; o.delay = t; o.seed = rnd();
    mat.smoke('dust', o);
  }
  o.x = Q.x + Q.vx * t1; o.z = Q.z + Q.vz * t1; o.y = Math.max(fl, height(o.x, o.z)) + 0.05; o.vx = Q.vx * 0.2; o.vz = Q.vz * 0.2; o.vy = 0.45;
  o.size = o.r = (0.22 + Q.size * 1.9) * PUFF; o.life = 0.8 + rnd() * 0.4; o.delay = t1; o.k = 0.62; o.seed = rnd();
  mat.smoke('dust', o);
  o.heat = Q.heat; o.k = 1; o.color = Q.color; o.delay = 0;
}

function extra(S, a, no, target, life, cx, cz, R) {
  const T = table, k = T[a + cK], till = fp.now + life * 1000;
  switch (no) {
    case oFLASH: {
      const q = k * closeness(S, target) * (calm?.matches ? 0.3 : 1) * (T[a + cAT] ? 1 - 0.4 * fp.env.snow : 1);      // karda çevre zaten ak
      if (S.flashed || q < 0.04) return;
      S.flashed = true;
      if (q > V.flash || fp.now >= V.flashEnd) V.flash = q;
      V.flashEnd = fp.now + LIFE.flash * 1000;
      return;
    }
    case oSHOCK: {
      const q = k * closeness(S, target);
      if (q < 0.08 || calm?.matches || ctx.quality?.tier === 'eco' || ctx.quality?.min) return;
      V.shock = q; V.shockAt = fp.now; V.shockLife = life * 1000; V.sx = cx; V.sz = cz; V.sy = height(cx, cz) + 0.8; V.own = S.own && !target; V.cy = T[a + cH] || 0.4;
      V.sr = V.own ? R || 1.05 : Math.min(1.05, R / Math.max(1, distTo(cx, cz)) * ctx.camera.projectionMatrix.elements[5] * 0.5);     // uzaktaki patlama ekranı değil kendi çevresini büker
      return;
    }
    case oSHAKE: { const q = k * closeness(S, target); if (q > 0.02) fxShake(q); return; }
    case oSLAM: { const q = k * closeness(S, target); if (q > 0.02) fxSlam(q); return; }
    case oRUMBLE: { const q = k * closeness(S, target); if (q > 0.02) fxRumble(q, life); return; }
    case oKICK: if (S.own) fxKick(T[a + cUP], T[a + cOUT] * (calm?.matches ? 0.25 : 1)); return;
    case oSPARKS: fxSparks('steel', cx, height(cx, cz) + T[a + cH], cz, S.fx * 0.3, T[a + cUP], S.fz * 0.3, S.full ? T[a + cN] : 4, T[a + cSIZE]); return;
    case oCHIPS: {
      const y = height(cx, cz) + T[a + cH], turn = rnd() * 6.283;
      for (let i = 0; i < 4; i++) { const g = turn + i * 1.571; fxChips(cx + Math.cos(g) * 0.7, y, cz + Math.sin(g) * 0.7, Math.cos(g), Math.sin(g), T[a + cN] / 4, T[a + cSIZE], k * 2); }
      return;
    }
    case oLIGHT: glow(cx, height(cx, cz) + T[a + cH], cz, T[a + cAT] ? k * Math.max(0.16, Math.min(1, distTo(cx, cz) / 11)) : k, T[a + cSIZE], life, T[a + cCOLOR], S.fx * T[a + cOUT], S.fz * T[a + cOUT], S.own); return;
    case oBLADES: fxBlades(cx, cz, R * T[a + cSPREAD], T[a + cOUT], T[a + cUP], S.full ? T[a + cN] : 6); return;
    case oTOUCH: gather(S, N_ID, false); S.color = T[a + cCOLOR]; S.touchR = R; S.touchLife = life * 1000; S.key.fill(0); break;
    case oBREATH: breath(S, a, life); return;
    case oGLEAM: if (S.own) gleam(T[a + cSIZE], life, T[a + cCOLOR]); return;
    case oEMBERS: fxEmbers(cx, cz, R * T[a + cSPREAD], T[a + cUP], S.full ? T[a + cN] : 6); return;
    case oDARKEN: S.dark = S.own ? k : Math.min(0.35, k) * clamp01(1.3 - distTo(S.x, S.z) / 40); return;     // başkasınınki kırmızı sınırı soldurmasın
    case oGRASS: S.grassR = R; S.grassLife = life * 1000; S.grassTill = till + GRASS_HOLD; if (S.grassTill > S.end) S.end = S.grassTill; return;
    case oGLINT: if (!S.nId) gather(S, N_ID, false); S.color = T[a + cCOLOR]; S.glintTill = till; break;
    case oFLOW: gather(S, N_ID, true); S.color = T[a + cCOLOR]; S.flowTill = till; isaret.boru(S.ownerId, S.tx, S.tz, S.dur); break;
    case oFLAG: flag(S, life, R); break;
    case oSTOP: if (S.own || closeness(S, target) > 0.5) fxStop(k); return;
    case oWAKE: S.color = T[a + cCOLOR]; S.wakeTill = till; break;
    case oCRACKLE: S.color = T[a + cCOLOR]; S.crackTill = till; break;
    case oTIP: S.color = T[a + cCOLOR]; S.tipTill = FOREVER * 1e3; return;       // vuruşa ya da vazgeçmeye kadar
    case oGOK: gokten(S, life, T[a + cCOLOR]); return;
    case oWALL: S.dur = life; if (E && mat) kalkan.kur(S); break;
    case oPLANT: plant(S, life); break;
  }
  if (till > S.end) S.end = till;
}

/** Ağızdan (nara) ya da borudan çıkan soluk: bakış yönünde fırlayıp dağılan buğu */
function breath(S, a, life) {
  if (!mat) return;
  const T = table, n = Math.max(2, Math.round(T[a + cN] * V.dens)), e = ctx.camera.position, x = S.own ? e.x : S.x, z = S.own ? e.z : S.z, y = S.own ? e.y - 0.12 : S.y + 2.3;
  clearO();
  o.color = 0xd2d2cc; o.k = T[a + cK]; o.heat = -0.25;
  for (let i = 0; i < n; i++) {
    const f = 1.5 + rnd() * 0.5, v = T[a + cOUT] * (0.45 + 0.75 * i / n);
    o.x = x + S.fx * f + (rnd() - 0.5) * 0.16; o.z = z + S.fz * f + (rnd() - 0.5) * 0.16; o.y = y + (rnd() - 0.5) * 0.14;
    o.vx = S.fx * v + (rnd() - 0.5) * 1.6; o.vz = S.fz * v + (rnd() - 0.5) * 1.6; o.vy = 0.2 + rnd() * 0.7;
    o.size = o.r = T[a + cSIZE] * (0.7 + rnd() * 0.7); o.life = life * (0.7 + rnd() * 0.5); o.seed = rnd();
    mat.smoke('smoke', o);
  }
}

/** Kendi kalkanımızın kenarında kısa çelik parıltısı */
function gleam(size, life, color) {
  if (!mat) return;
  ctx.camera.getWorldDirection(v2);
  v3.set(-v2.z, 0, v2.x).normalize();
  clearO();
  for (let i = 0; i < 2; i++) {
    v1.copy(ctx.camera.position).addScaledVector(v2, 0.72).addScaledVector(v3, i ? 0.16 : -0.20);
    o.x = v1.x; o.y = v1.y + (i ? 0.02 : 0.10); o.z = v1.z; o.r = o.size = size * (i ? 0.6 : 1); o.len = 1; o.life = life; o.delay = i * 0.07; o.color = color; o.heat = 1; o.k = 1; o.seed = rnd();
    mat.air('glint', o);
  }
}

/** Silahın ucunda göz kırpan çelik: kol boyu yukarıda, göze biraz yakın */
function weaponGlint(r, size, color) {
  const e = ctx.camera.position, dx = e.x - r.x, dz = e.z - r.z, d = hypot(dx, dz) || 1;
  clearO();
  o.x = r.x + dx / d * 0.35 - Math.sin(r.yaw) * 0.2; o.z = r.z + dz / d * 0.35 - Math.cos(r.yaw) * 0.2; o.y = r.y + r.h * (0.80 + rnd() * 0.25);
  o.r = o.size = size; o.len = 1; o.life = 0.30; o.color = color; o.heat = 1.1;
  mat.air('glint', o);
}

/** Dalga askere değdi: ardında ılık ışık (gövdesi örter, kenarı parlar), silahında kıvılcım */
function touched(r, S) {
  const e = ctx.camera.position, dx = r.x - e.x, dz = r.z - e.z, d = hypot(dx, dz) || 1;
  fxSparks('spark', r.x, r.y + r.h * 0.6, r.z, S.fx * 0.3, 0.9, S.fz * 0.3, 9, 2.6);
  if (!mat) return;
  clearO();
  o.x = r.x + dx / d * 0.42; o.z = r.z + dz / d * 0.42; o.y = r.y - 0.05; o.r = o.size = r.h * 0.36; o.len = r.h * 1.3; o.life = 0.75; o.color = S.color; o.heat = 1.5;
  mat.air('halo', o);
  weaponGlint(r, 0.34, 0xffe2b0);
}

/** Dalganın o anki yarıçapının içine giren askerler; key 0 = henüz değmedi */
function tickTouch(S) {
  const t = (fp.now - S.t0) / S.touchLife;
  if (t >= 1) { S.touchLife = 0; return; }
  const R = S.touchR * (1 - (1 - t) * (1 - t)), R2 = R * R;
  for (let i = 0; i < S.nId; i++) {
    if (S.key[i]) continue;
    const r = unit(S.ids[i]);
    if (!r) { S.key[i] = 1; continue; }
    const dx = r.x - S.x, dz = r.z - S.z;
    if (dx * dx + dz * dz > R2) continue;
    S.key[i] = 1; touched(r, S);
  }
}

const WX = 0.865, WZ = 0.503;  // rüzgârın yönü (vfx_mat.js → uWind)
const TON = { r: 0.1, g: 0.1, b: 0.1 };
const DIREK = { cx: 1e9, cz: 1e9, x: 0.1, z: 0.1, fx: 0.1, fz: 0.1 };      // son dikilen sancak: alanın ortası, direğin yeri ve yönü
/** Sancak: ortada büyük direk, etki alanının çevresinde krallığın küçük flamaları. Halka çizilmez: sınırı kazıklar gösterir */
function plant(S, life) {
  if (!E || !(life > 0)) return;
  clearO(); ton(S.ownerId, TON);
  o.x = S.x; o.z = S.z; o.y = S.y; o.fx = -S.fx; o.fz = -S.fz; o.life = life; o.heat = 0.55; o.size = 1;
  // Direk atın içinde değil, önünde ve solda durur (sağ elde mızrak var): bez görüşü kapatmaz, arması bakana döner. Göze yeniden girilince aynı yerde bulunur
  const e = ctx.camera.position, eski = S.step >= FOREVER;
  if (eski && Math.abs(DIREK.cx - S.x) + Math.abs(DIREK.cz - S.z) < 0.6) { o.x = DIREK.x; o.z = DIREK.z; o.fx = DIREK.fx; o.fz = DIREK.fz; }
  else if (!eski || distTo(S.x, S.z) < 5) {
    const fx = eski ? -Math.sin(fp.p.yaw) : S.fx, fz = eski ? -Math.cos(fp.p.yaw) : S.fz;
    o.x += fx * 4.3 + fz * 2.5; o.z += fz * 4.3 - fx * 2.5; o.fx = -fx; o.fz = -fz;
    DIREK.cx = S.x; DIREK.cz = S.z; DIREK.x = o.x; DIREK.z = o.z; DIREK.fx = o.fx; DIREK.fz = o.fz;
  } else { const dx = e.x - o.x, dz = e.z - o.z, l = hypot(dx, dz) || 1; o.fx = dx / l; o.fz = dz / l; }
  o.y = height(o.x, o.z);
  let id = E.sancak(o);
  E.boyaId(id, TON); kept(S, id, life, -1, 0);
  const n = isaret.kaziklar(S.x, S.z, S.r, TON, life, S.step >= FOREVER, kazik);
  for (let i = 0; i < n; i++) kept(S, kazik[i], life, -1, 0);
}

/** Borunun gösterdiği yer: toprağa saplanan krallık sancağı, dibinde kor yarıklı levhalar */
function flag(S, life, R) {
  if (!E || S.ti >= 0) return;                                 // hedef bir birimse onu mühür gösterir
  clearO(); ton(S.ownerId, TON);
  const dx = S.x - S.tx, dz = S.z - S.tz, l = hypot(dx, dz) || 1, far = distTo(S.tx, S.tz);
  o.x = S.tx; o.z = S.tz; o.y = S.ty; o.fx = dx / l; o.fz = dz / l; o.life = life; o.heat = 1; o.size = 0.95 + Math.min(0.55, far * 0.018);
  const id = E.sancak(o);
  E.boyaId(id, TON); kept(S, id, life, -1, 0);
}

/** Etki alanındaki askerler (sahibin takımı; mine: yalnız kendi askerleri) → S.ids */
function gather(S, max, mine) {
  S.nId = 0;
  if (!ctx.units?.near) return;
  const n = ctx.units.near(S.x, S.z, S.r * LX / LY, near), foe = isFoe(S.ownerId);      // yarıçap mantıksal birimdedir: yerde elips
  for (let i = 0; i < n && S.nId < max; i++) {
    const r = near[i], dx = r.x - S.x, dz = (r.z - S.z) * LY / LX;
    if (r.id === S.unitId || r.kind === 'wolf' || r.kind === 'wolf_alpha' || dx * dx + dz * dz > S.r * S.r) continue;
    if (mine || foe ? r.owner !== S.ownerId : r.rel === 2) continue;
    S.ids[S.nId++] = r.id;
  }
}

// ---------------------------------------------------------------- çevreye vuran ışık

// Yeni ışık eklenmez (bütün malzemeler yeniden derlenirdi): structures.js'in en uzaktaki ateş ışıkları kısa süre ödünç alınır.
// structures her karede bizden önce yazar; bırakınca eski yerine döner, o da kendi söndürmesiyle geri alır.
const N_GLOW = 2;
const GLOWS = Array.from({ length: N_GLOW }, () => ({ on: false, own: false, L: null, no: 0, fall0: 0.1, x: 0.1, y: 0.1, z: 0.1, vx: 0.1, vz: 0.1, x0: 0.1, y0: 0.1, z0: 0.1, far0: 0.1, k: 0.1, at: 0.1, life: 0.1, warm: false, seed: 0.1 }));
let lamps = null;

function findLamps() {
  const L = ctx.scene.getObjectByName('fpStructures')?.children.filter((q) => q.isPointLight) || [];
  lamps = L;
  for (let i = 0; i < N_GLOW; i++) GLOWS[i].L = null;
  for (let i = 0; i < Math.min(N_GLOW, L.length >> 1); i++) { GLOWS[i].L = L[L.length - 1 - i]; GLOWS[i].no = L.length - 1 - i; }
}

function glow(x, y, z, k, far, life, color, vx, vz, own) {
  if (distTo(x, z) > 45 || ctx.quality?.min) return;
  if (!lamps) findLamps();
  let q = null;
  for (let i = 0; i < N_GLOW; i++) { const g = GLOWS[i]; if (g.L && (own || !g.on || !g.own) && (!q || (q.on && (!g.on || g.at + g.life < q.at + q.life)))) q = g; }
  if (!q) return;
  const L = q.L;
  if (!q.on) { q.x0 = L.position.x; q.y0 = L.position.y; q.z0 = L.position.z; q.far0 = L.distance; q.fall0 = L.decay; }
  q.on = true; q.own = own; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vz = vz; q.k = k; q.at = fp.now; q.life = life * 1000; q.warm = (color & 255) < 120; q.seed = rnd() * 100;
  L.color.setHex(color); L.distance = far; L.decay = 0.9;      // yayvan sönüş: dibindeki asker ve ağaç yanmaz, halkanın çevresi aydınlanır
}

function dropGlow(q) {
  const L = q.L;
  q.on = false;
  L.position.set(q.x0, q.y0, q.z0); L.color.setHex(0xffa45c); L.distance = q.far0; L.decay = q.fall0; L.intensity = 0;
}

function tickGlows() {
  const A = ctx.post?.ates;
  for (let i = 0; i < N_GLOW; i++) {
    const q = GLOWS[i];
    if (!q.on) continue;
    const t = (fp.now - q.at) / q.life;
    if (t >= 1) { dropGlow(q); continue; }
    // Hızlı parlar, alevle birlikte titreyerek söner. Gece göz karanlığa alışıktır: aynı güç patlardı
    const rise = Math.min(1, (fp.now - q.at) / 45), beat = q.warm ? 0.80 + 0.28 * Math.sin(fp.now * 0.031 + q.seed) * Math.sin(fp.now * 0.0173 + q.seed * 2) : 1, night = fp.env.night, L = q.L;
    if (q.vx || q.vz) { const go = fp.dt * (1 - t); q.x += q.vx * go; q.z += q.vz * go; }
    L.position.set(q.x, q.y, q.z);
    L.intensity = q.k * rise * (q.life < 250 ? 1 - t * t * t : Math.pow(1 - t, q.warm ? 1.3 : 2)) * beat * (9 - 5.6 * night) * (1 - 0.55 * fp.env.snow);      // kar ışığı geri verir
    if (A && q.no < 8) { const j = q.no * 4; A[j] = q.x; A[j + 1] = q.y; A[j + 2] = q.z; A[j + 3] = q.warm ? L.intensity * 0.2 : 0; }
  }
}

// ---------------------------------------------------------------- süren etkiler

/** Bu kare bir parça atılacak mı: aralık ms, kademeyle seyrekleşir */
function due(S, ms) {
  if (fp.now < S.next) return false;
  S.next = fp.now + ms / V.dens * (S.full ? 1 : 2.5);
  return true;
}

function tickSustained(S) {
  const now = fp.now;
  if (S.touchLife > 0) tickTouch(S);
  if (S.grassTill > now) pressGrass(S);
  if (S.glintTill > now && S.nId && due(S, now - S.t0 < WAKE ? 18 : 120)) {      // silahlarda altın parıltı
    const r = unit(S.ids[S.turn++ % S.nId]);
    if (r) {
      fxSparks('spark', r.x - Math.sin(r.yaw) * 0.25, r.y + r.h * 0.95, r.z - Math.cos(r.yaw) * 0.25, 0, 1, 0, 2, 0.9);
    }
  }
  if (S.flowTill > now && S.nId && mat && due(S, 45)) {        // çağrılan askerin silahı parlar; kimin çağrıldığını sırtındaki flama söyler
    const r = S.turn < S.nId ? unit(S.ids[S.turn]) : null;
    S.turn++;
    if (r) { weaponGlint(r, 0.42, 0xffe6ba); fxSparks('spark', r.x, r.y + r.h * 0.9, r.z, 0, 1, 0, 3, 1.2); }
  }
  if (S.wakeTill > 0) { if (!S.turn) ram(S); if (S.wakeTill > now) { if (due(S, 30)) wake(S); } else S.wakeTill = 0; }
  if (S.crackTill > now && due(S, 55)) {
    fxSparks('steel', S.tx, S.ty + 0.35 + rnd() * 0.7, S.tz, rnd() - 0.5, 0.8, rnd() - 0.5, 4, 3.2);
    if (mat && rnd() < 0.5) {
      clearO();
      o.x = S.tx + (rnd() - 0.5) * 0.5; o.z = S.tz + (rnd() - 0.5) * 0.5; o.y = S.ty; o.r = 0.05; o.size = o.len = 1.1; o.life = 0.08; o.color = S.color; o.heat = 1; o.glow = 0.8; o.k = 0.7;
      mat.air('bolt', o);
    }
  }
  if (S.tipTill > now && due(S, 85)) charge(S);
}

/** Başkasının yarması dibimizden geçerken tozu alçak, seyrek ve kısadır: önümüzdeki askerleri örtmez. 0 dipte, 1 on iki metre ötede */
const tozPayi = (S, x, z) => (S.own ? 1 : clamp01((distTo(x, z) - 2) / 10));

/** Yarma: nalların söktüğü toprak, iki yandan arkaya akan ot ve ardında kalın toz */
function wake(S) {
  if (!mat) return;
  where(S);
  const px = -S.fz, pz = S.fx, lead = S.own ? 4.5 : 0;                      // sağ · 26 m/sn'de kendi tozumuzu görmek için parçalar önümüzden kalkar
  clearO();
  o.color = tone(1); o.heat = -0.28;
  for (let i = 0; i < 4; i++) {
    const side = i === 3 ? 0 : i === 2 ? (rnd() < 0.5 ? -1 : 1) : i ? 1 : -1, q = side * (0.6 + lead * 0.17 + rnd() * 0.9), f = side ? lead + 1.2 + rnd() * 4 : -0.6 - rnd();       // iki yanda önden, biri arkada
    o.x = v1.x + px * q + S.fx * f; o.z = v1.z + pz * q + S.fz * f; o.y = height(o.x, o.z) + 0.15;
    o.vx = px * side * (1.8 + rnd() * 1.6) + S.fx * (side ? 2.2 : -1.2); o.vz = pz * side * (1.8 + rnd() * 1.6) + S.fz * (side ? 2.2 : -1.2); o.vy = 0.8 + rnd() * 0.9;
    o.size = o.r = ((side ? 1.0 : 1.1) + rnd() * 0.8) * PUFF; o.life = side && S.own ? 0.5 + rnd() * 0.35 : 0.8 + rnd() * 0.6; o.k = side ? 1.15 : 1.1; o.seed = rnd();
    const u = tozPayi(S, o.x, o.z); o.k *= 0.40 + 0.60 * u; o.size = o.r *= 0.68 + 0.32 * u; o.vy *= 0.45 + 0.55 * u; o.life *= 0.62 + 0.38 * u;
    mat.smoke('dust', o);
  }
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, w = 1.5 + rnd() * 0.7;
    clearO();
    o.color = soilColor(); o.x = v1.x + px * side * w + S.fx * (lead + 2.5 + rnd() * 1.5); o.z = v1.z + pz * side * w + S.fz * (lead + 2.5 + rnd() * 1.5); o.y = height(o.x, o.z); o.vx = px * side * 2 + S.fx * 6; o.vz = pz * side * 2 + S.fz * 6;
    o.size = o.r = 1.4 + rnd() * 1.1; o.life = 0.48 + rnd() * 0.2; o.k = 1.5; o.seed = rnd();
    mat.smoke('soil', o);
  }
  if (!S.own) fxBlades(v1.x + S.fx * 0.6, v1.z + S.fz * 0.6, 0.8, 2.4, 3.2, S.full ? 7 : 2);      // kendimizinki juice.js → updateRider
}

/** Yarmanın çarpışması: ilk düşmana değdiği ya da hattın bittiği an tek toprak patlaması */
function ram(S) {
  where(S);
  const x = v1.x + S.fx * 1.7, z = v1.z + S.fz * 1.7, foe = isFoe(S.ownerId), end = fp.now >= S.wakeTill - 40;
  let hit = false;
  if (ctx.units?.near) for (let i = ctx.units.near(x, z, 1.7, near) - 1; i >= 0; i--) if (near[i].id !== S.unitId && (near[i].rel === 2) !== foe) { hit = true; break; }
  if (!hit && !end) return;
  S.turn = 1;
  const p = hit ? 1 : 0.6, cx = v1.x + S.fx * 3.2, cz = v1.z + S.fz * 3.2, q = p * closeness(S, false);
  if (q > 0.02) { fxShake(0.42 * q); fxSlam(0.4 * q); fxRumble(0.45 * q, 0.35); }
  glow(cx, height(cx, cz) + 0.8, cz, 0.55 * p, 9, 0.28, 0xffd8a0, 0, 0, S.own);
  if (hit && S.own) fxStop(0.055);
  fxSparks('spark', cx, height(cx, cz) + 0.9, cz, S.fx * 0.6, 0.6, S.fz * 0.6, hit ? 22 : 6, 4.6);
  fxBlades(cx, cz, 0.9, 5.5, 4.6, S.full ? Math.round(44 * p) : 6);
  if (!mat) return;
  const n = Math.max(3, Math.round(9 * p * V.dens)), m = Math.max(4, Math.round(13 * p * V.dens));
  clearO();
  o.color = soilColor(); o.heat = -0.35; o.k = 1.6;
  for (let i = 0; i < n; i++) {
    const g = (i + rnd() * 0.7) / n * 6.283, r = 0.4 + rnd() * 1.1, co = Math.cos(g), si = Math.sin(g);
    o.x = cx + co * r; o.z = cz + si * r; o.y = height(o.x, o.z); o.vx = co * 2.4 + S.fx * 3.5; o.vz = si * 2.4 + S.fz * 3.5; o.size = o.r = (1.7 + rnd() * 1.5) * (0.6 + 0.4 * p); o.life = 0.75 + rnd() * 0.35; o.delay = rnd() * 0.05; o.seed = rnd();
    mat.smoke('soil', o);
  }
  clearO();
  const u = tozPayi(S, cx, cz);
  o.color = tone(1); o.heat = -0.5; o.k = 1.2 * (0.38 + 0.62 * u);
  for (let i = 0; i < m; i++) {
    const g = (i + rnd() * 0.7) / m * 6.283, co = Math.cos(g), si = Math.sin(g), v = 3 + rnd() * 3;
    o.x = cx + co * 0.7; o.z = cz + si * 0.7; o.y = height(o.x, o.z) + 0.3; o.vx = co * v + S.fx * 2.5; o.vz = si * v + S.fz * 2.5; o.vy = (1 + rnd() * 1.6) * (0.4 + 0.6 * u); o.size = o.r = (1.0 + rnd() * 0.7) * PUFF * (0.66 + 0.34 * u); o.life = (1 + rnd() * 0.6) * (0.55 + 0.45 * u); o.seed = rnd();
    mat.smoke('dust', o);
  }
}

/** Mızrak ucunda toplanan yıldırım (nişan boyunca ve ultinin şaha kalkışında) */
function charge(S) {
  tipOf(S);
  fxSparks('steel', v1.x, v1.y, v1.z, rnd() - 0.5, 0.5, rnd() - 0.5, 2, 1.4);
  if (!mat) return;
  clearO();
  o.x = v1.x; o.y = v1.y - 0.14; o.z = v1.z; o.r = 0.05; o.size = o.len = 0.36; o.life = 0.1; o.color = S.color; o.heat = 1; o.glow = 0.8; o.k = 0.7;
  kept(S, mat.air('bolt', o), 0.1, -1, 1);
}

/**
 * Ulti toplanırken gök mızrağa iner: ince, dallı bir yıldırım kaldırılan mızrağın ucunda biter, ikincisi önde uzağa düşer; sapta kıvılcım gezer.
 * Kendi ucumuz gözden bir iki metre ötededir: şimşek orada kalın bir direk gibi görünmesin diye uzaklıkla inceltilir.
 */
function gokten(S, life, color) {
  tipOf(S);
  if (S.own) { Z.till = Math.max(Z.till, fp.now + 420); Z.next = 0; Z.color = color; }
  fxSparks('steel', v1.x, v1.y, v1.z, 0, 0.5, 0, 14, 3.2);
  if (!mat) return;
  const d = near3(v1, ctx.camera.position);
  clearO();
  o.x = v1.x; o.y = v1.y; o.z = v1.z; o.r = Math.min(0.34, 0.016 + d * 0.020); o.size = o.len = 15; o.life = life; o.color = color; o.heat = 1; o.glow = 1;
  kept(S, mat.air('bolt', o), life, -1, 0);
  if (!S.own) return;
  o.x = S.x + S.fx * 13 - S.fz * 4.5; o.z = S.z + S.fz * 13 + S.fx * 4.5; o.y = height(o.x, o.z); o.r = 0.42; o.size = o.len = 19; o.delay = 0.05; o.seed = rnd();
  kept(S, mat.air('bolt', o), life + 0.05, -1, 0);
}

// Gök Mızrağı deldiğinin çok ötesine saplanır: bize değdiğinde patlaması çoğu kez arkamızda kalır ve görülmezdi. Değdiği an
// yıldırım önümüze de düşer, sonra kısa süre eldeki mızrakta gezer.
const JOLT = 650;              // ms: vurulduktan sonra mızrakta gezen kıvılcım
const Z = { till: 0.1, next: 0.1, color: 0 };

function jolt(I) {
  if (fp.p.dead || !isFoe(I.ownerId)) return;
  // Vurdu mu: sunucudaki yerimize göre (öngörülen yer bir adım önde olabilir)
  let px = fp.p.x, pz = fp.p.z;
  const all = ctx.state?.units;
  if (all) for (let i = 0; i < all.length; i++) if (all[i].id === fp.heroId) { px = lx2x(all[i].x); pz = ly2z(all[i].y); break; }
  const dx = px - I.x, dz = pz - I.z, t = dx * I.fx + dz * I.fz, lane = t >= 0 && t <= I.len && Math.abs(dx * I.fz - dz * I.fx) <= (cfgOf(SPEAR)?.widthM || 0.9);
  if (!lane && hypot(px - I.tx, pz - I.tz) > I.r) return;
  Z.till = fp.now + JOLT; Z.next = 0; Z.color = COLORS.bolt;
  const soft = calm?.matches ? 0.3 : 1;
  fxShake(0.45); fxSlam(0.3); fxRumble(0.6, 0.45);
  // Bakış (vx, vz) ile hattın açısı: önden gelende atana doğru, arkadan gelende gidiş yönünde, yandan gelende baktığımız yerde
  const vx = -Math.sin(fp.p.yaw), vz = -Math.cos(fp.p.yaw), dot = vx * I.fx + vz * I.fz, ex = I.tx - fp.p.x, ez = I.tz - fp.p.z, end = hypot(ex, ez);
  if (end > 2.6 && end < 18 && ex * vx + ez * vz > end * 0.75) return;      // patlama zaten gözümüzün önünde
  let gx = vx * (1 - Math.abs(dot)) + I.fx * dot, gz = vz * (1 - Math.abs(dot)) + I.fz * dot;
  const l = hypot(gx, gz) || 1;
  gx /= l; gz /= l;
  const x = fp.p.x + gx * 4 + gz * 0.5, z = fp.p.z + gz * 4 - gx * 0.5, y = height(x, z);      // biraz solda: sağda eldeki mızrak durur
  if (0.5 * soft > V.flash || fp.now >= V.flashEnd) V.flash = 0.5 * soft;
  V.flashEnd = fp.now + LIFE.flash * 1000;
  glow(x, y + 2, z, 3, 20, 0.2, 0xb4d0ff, 0, 0, true);
  fxSparks('steel', x, y + 0.5, z, 0, 1, 0, 26, 6);
  if (!mat) return;
  clearO();
  o.x = x; o.y = y; o.z = z; o.r = 0.5; o.size = o.len = 10; o.life = 0.36; o.color = Z.color; o.heat = 1.7; o.glow = 1; o.fx = gx; o.fz = gz;
  mat.air('bolt', o);
  o.y = y + 0.08; o.r = 1.5; o.len = 0; o.size = 0.26; o.life = 0.42; o.heat = 1.4;
  mat.air('arc', o);
}

/** Vurulduktan sonra eldeki mızrakta gezen yıldırım */
function tickJolt() {
  if (Z.till <= fp.now || fp.now < Z.next) return;
  if (fp.p.dead) { Z.till = 0; return; }
  Z.next = fp.now + 60 / V.dens;
  const tip = lance();
  if (!tip) return;
  const e = ctx.camera.position, f = 0.35 + rnd() * 0.6;                      // gözle uç arasında, sapın üstünde bir yer
  const x = e.x + (tip.x - e.x) * f, y = e.y + (tip.y - e.y) * f, z = e.z + (tip.z - e.z) * f;
  fxSparks('steel', x, y, z, rnd() - 0.5, 0.4, rnd() - 0.5, 3, 1.8);
  if (!mat) return;
  clearO();
  o.x = x; o.y = y - 0.2; o.z = z; o.r = 0.05; o.size = o.len = 0.45; o.life = 0.09; o.color = Z.color; o.heat = 1; o.glow = 0.8; o.k = 0.8 * (Z.till - fp.now) / JOLT + 0.2;
  mat.air('bolt', o);
}

/** Eldeki mızrağın ucu (viewmodel.js, dünya konumu); modül yoksa null */
function lance() {
  const m = ctx.modules;
  if (m) for (let i = 0; i < m.length; i++) if (m[i].name === 'viewmodel') return m[i].tip || null;
  return null;
}

/** Mızrak ucunun yeri → v1: gözde eldeki mızrağın ucu, başkasında omuz üstü */
function tipOf(S) {
  if (S.own) {
    const tip = lance();
    if (tip) { v1.copy(tip); return; }
    ctx.camera.getWorldDirection(v2);
    v3.set(-v2.z, 0, v2.x).normalize();
    v1.copy(ctx.camera.position).addScaledVector(v2, 1.7).addScaledVector(v3, 0.42);
    v1.y += 0.34;
    return;
  }
  where(S);
  v1.x -= S.fz * 0.35; v1.z += S.fx * 0.35; v1.y = height(v1.x, v1.z) + 2.1;
}

/** Gösterimin sahibi şu an nerede → v1.x, v1.z */
function where(S) {
  if (S.own) { v1.x = fp.p.x; v1.z = fp.p.z; return; }
  const r = unit(S.unitId);
  if (r) { S.x = r.x; S.z = r.z; }
  v1.x = S.x; v1.z = S.z;
}

/** İzleyen parçalar: birimle giden (rüzgâr konisi, ultinin yıldırımı) ve hedefle yürüyen (borunun sütunu, halkası) */
function tickSlots(S) {
  const T = table;
  for (let j = 0; j < S.nSlot; j++) {
    const a = S.slotRow[j];
    if (a < 0 || fp.now >= S.slotEnd[j]) continue;
    if (T[a + cAT]) { if (S.ti < 0) continue; v1.x = S.tx; v1.z = S.tz; } else where(S);
    o.x = v1.x + S.fx * T[a + cFWD]; o.z = v1.z + S.fz * T[a + cFWD]; o.y = height(o.x, o.z) + T[a + cH];
    o.fx = S.fx; o.fz = S.fz; o.r = T[a + cM]; o.size = T[a + cSIZE] || o.r; o.len = T[a + cSIZE]; o.color = T[a + cCOLOR]; o.heat = T[a + cHEAT]; o.glow = T[a + cGLOW]; o.k = T[a + cK];
    mat.move(S.slot[j], o);
  }
}

/**
 * Nara dalgası otu yatırır: flora.js'in ezilme dokusuna (zeminin de okuduğu ctx.ground.tracks) genişleyen halka basılır.
 * Doğrulmayı ve ekran kartına yüklemeyi flora.js zaten yapar. Dokunun sarmalı ve penceresi flora.js → press ile aynıdır.
 */
const GRID = 128, TEXEL = 48 / GRID;
function pressGrass(S) {
  const img = ctx.ground?.tracks?.value?.image, foot = ctx.ground?.foot?.value, d = img?.data;
  if (!foot || !d || img.width !== GRID) return;
  const t = Math.min(1, 1 + (GRASS_HOLD - S.grassTill + fp.now) / S.grassLife), R = S.grassR * (1 - (1 - t) * (1 - t)), r0 = t < 1 ? Math.max(0, R - 1.6) : 0, H = GRID / 2 - 4;
  const fx = Math.round(foot.x / TEXEL), fz = Math.round(foot.y / TEXEL);
  const i0 = Math.max(fx - H, Math.floor((S.x - R) / TEXEL)), i1 = Math.min(fx + H, Math.ceil((S.x + R) / TEXEL));
  const j0 = Math.max(fz - H, Math.floor((S.z - R) / TEXEL)), j1 = Math.min(fz + H, Math.ceil((S.z + R) / TEXEL));
  const hard = t < 1 ? 240 : 205, RR = R * R, rr = r0 * r0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = (i + 0.5) * TEXEL - S.x, dz = (j + 0.5) * TEXEL - S.z, l2 = dx * dx + dz * dz;
    if (l2 > RR || l2 < rr) continue;
    const l = Math.sqrt(l2) || 1, k = ((j & (GRID - 1)) * GRID + (i & (GRID - 1))) * 4;
    if (d[k + 2] >= hard) continue;
    d[k] = 128 + dx / l * 118; d[k + 1] = 128 + dz / l * 118; d[k + 2] = hard;
  }
}

// ---------------------------------------------------------------- tehlike sınırı

/** Birimin sınırı kalkar. vuruldu: vuruş oldu, mühürler parlayıp kırılır; değilse vazgeçildi */
const clearTele = (unitId, vuruldu) => isaret.kapat(unitId, vuruldu);

function addTele(ev, i) {
  if (i === BANNER) return;                                    // vurmaz: alanını dikilen flamalar gösterir
  const x = lx2x(ev.x), z = ly2z(ev.y), q = TELE;
  if (!mat || !E || distTo(x, z) > FAR) return;
  q.unitId = ev.unitId; q.x = x; q.z = z; q.fx = 0; q.fz = -1;
  if (ev.fx || ev.fy) setDir(q, ev.fx, ev.fy);
  q.len = ev.lm > 0 ? ev.lm : 0; q.r = ev.rm || 4;
  isaret.sinir(q, i, isFoe(ev.ownerId), ev.ms || 0);
}

// ---------------------------------------------------------------- olaylar

function forget(i, all) {
  P.on[i] = P.have[i] = P.fresh[i] = 0;
  endShow(P.show[i], all);
  P.show[i] = -1;
}

/** Basıldığı kare: his update'te başlar (fp.c.cast o zaman kesin doludur) */
function onAbility(e) {
  const i = IDX[e.id];
  if (i === undefined || fp.mode === MODE.RTS) return;
  forget(i, true);
  P.on[i] = P.fresh[i] = 1; P.dust[i] = 0;
}

function onDenied(_, id) {
  const i = id ? IDX[id] : undefined;
  if (i === undefined || !P.on[i]) return;
  forget(i, true);
  clearTele(fp.heroId, false);
}

function onThrow(e) { const i = IDX[e.id]; if (i !== undefined) P.rel[i] = fp.now; }

/** Kendi hazırlığımız kesildi */
function cancelOwn(i) {
  if (P.on[i] && P.have[i]) return;                            // vuruş sunucuda çoktan oldu: oynasın
  forget(i, true);
  clearTele(fp.heroId, false);
  cancelEv.id = IDS[i];
  emit('castCancel', cancelEv);
}

function onEvent(ev) {
  if (fp.mode === MODE.RTS) return;
  if (ev.type === 'arrowBlock' || ev.type === 'proj' || ev.type === 'melee') { kalkan.olay(ev); return; }
  if (ev.type === 'death') { onDeath(ev); return; }
  if (ev.type === 'cast' || ev.type === 'castEnd') {
    const i = IDX[ev.ab], own = ev.unitId === fp.heroId;
    if (i === undefined) return;
    if (ev.type === 'cast') {
      addTele(ev, i);
      if (own) return;
      readEvent(tmp, ev, i);
      dropFeel(ev.unitId, true);
      begin(i, tmp, true, fp.now, Math.max(0.05, (ev.ms || 0) / 1000));
    } else if (own) cancelOwn(i);
    else { clearTele(ev.unitId, false); dropFeel(ev.unitId, true); }
    return;
  }
  const i = IDX[ev.type];
  if (i === undefined || ev.unitId === undefined || !Number.isFinite(ev.x)) return;
  if (ev.unitId === fp.heroId) {
    readEvent(got[i], ev, i);
    if (!P.on[i]) { P.on[i] = 1; P.fresh[i] = 0; P.at[i] = P.rel[i] = fp.now; P.wind[i] = 0; P.show[i] = -1; }      // basışı görmedik (kuşbakışından verildi)
    P.have[i] = 1;
    return;
  }
  dropFeel(ev.unitId, false);
  clearTele(ev.unitId, true);
  readEvent(tmp, ev, i);
  strikeShow(i, tmp);
  if (i === SPEAR) jolt(tmp);
}

/** Ölenin hazırlığı ve sınırı kalkar; ultinin henüz yarılmamış halkaları çizilmez (sunucu da vurmaz) */
function onDeath(ev) {
  if (ev.id === undefined || ev.id === fp.heroId) return;
  clearTele(ev.id, false);
  for (let j = 0; j < N_SHOW; j++) {
    const S = SHOWS[j];
    if (!S.on || S.unitId !== ev.id) continue;
    if (S.feel) endShow(j, true); else if (S.id === DOOM) S.step = FOREVER;
  }
}

function dropFeel(unitId, all) {
  for (let j = 0; j < N_SHOW; j++) if (SHOWS[j].on && SHOWS[j].feel && SHOWS[j].unitId === unitId) endShow(j, all);
}

function strikeShow(i, info) {
  if (i === SHIELD || i === WARCRY) stopSame(i, info.unitId);
  const S = begin(i, info, false, fp.now, 0);
  if (i === BANNER) bindStd(info.ownerId, S);
}

/** Aynı komutanın süren aynı etkisi yenisine yer açar (kalkanlar üst üste binmesin) */
function stopSame(i, unitId) {
  for (let j = 0; j < N_SHOW; j++) if (SHOWS[j].on && !SHOWS[j].feel && SHOWS[j].id === i && SHOWS[j].unitId === unitId) endShow(j, true);
}

// ---------------------------------------------------------------- dikili sancak (std)

function stdOf(ownerId) {
  let empty = null;
  for (let j = 0; j < N_STD; j++) { if (STDS[j].owner === ownerId) return STDS[j]; if (!STDS[j].owner && !empty) empty = STDS[j]; }
  if (empty) { empty.owner = ownerId; empty.until = -1; empty.show = -1; }
  return empty;
}

/** Olaydan dikilen sancak */
function bindStd(ownerId, S) {
  const q = stdOf(ownerId);
  if (!q) return;
  if (q.show >= 0 && (!S || q.show !== S.n)) closeStd(q);
  q.show = S ? S.n : -1; q.at = fp.now;
}

function closeStd(q) {
  if (q.show >= 0 && SHOWS[q.show].on && SHOWS[q.show].id === BANNER && SHOWS[q.show].ownerId === q.owner) endShow(q.show, true);
  q.show = -1;
}

/** Pakette dikili görünen sancak: olayı gördüysek o zaten çizer; görmediysek (maça ya da göze sonradan girildi) sessizce kurulur */
function syncStds(st) {
  for (const pid in st.players) {
    const s = st.players[pid].heroes?.[HERO]?.std;
    let q = null;
    if (!s) {
      for (let j = 0; j < N_STD; j++) if (STDS[j].owner === pid) q = STDS[j];
      if (q && q.show >= 0 && fp.now - q.at > 1500) closeStd(q);           // süresi bitti ya da kaldırıldı
      if (q && q.show < 0) q.until = -1;
      continue;
    }
    if (!(q = stdOf(pid))) continue;
    if (q.until !== s.until) {
      const known = q.show >= 0 && SHOWS[q.show].on && fp.now - q.at < 1500;
      q.until = s.until; q.seen = fp.now;
      if (!known) closeStd(q);
    }
    if (q.show >= 0 && !SHOWS[q.show].on) q.show = -1;
    const left = (s.until - st.elapsed) / speedUp();
    if (q.show >= 0 || left < 0.3 || (!fresh && fp.now - q.seen < STD_WAIT) || (P.on[BANNER] && pid === store.myPlayerId)) continue;
    tmp.unitId = -2; tmp.ownerId = pid; tmp.ti = -1;
    tmp.x = tmp.tx = lx2x(s.x); tmp.z = tmp.tz = ly2z(s.y); tmp.fx = 0; tmp.fz = -1; tmp.r = s.r; tmp.len = 0; tmp.dur = left; tmp.rm.fill(0);
    const S = begin(BANNER, tmp, false, fp.now, 0);
    if (!S) continue;                                                      // uzakta: yaklaşınca sonraki pakette yeniden denenir
    S.step = FOREVER;                                                      // dikiliş tarifi oynamaz, yalnız sancak ve halka
    S.end = fp.now + left * 1000;
    plant(S, left);
    q.show = S.n; q.at = fp.now;
  }
  fresh = false;
}

// ---------------------------------------------------------------- kendi vuruşumuz

function startFeel(i) {
  const C = fp.c.cast, mine = C.id === IDS[i], w = mine ? C.wind : (cfgOf(i)?.wind || 0) / speedUp();
  P.fresh[i] = 0;
  P.at[i] = mine ? C.at : fp.now; P.wind[i] = w * 1000; P.rel[i] = P.at[i];
  tmp.unitId = fp.heroId; tmp.ownerId = store.myPlayerId; tmp.ti = -1; tmp.x = tmp.tx = fp.p.x; tmp.z = tmp.tz = fp.p.z;
  tmp.fx = -Math.sin(fp.p.yaw); tmp.fz = -Math.cos(fp.p.yaw); tmp.r = 1; tmp.len = 0; tmp.dur = w; tmp.rm.fill(0);
  const S = begin(i, tmp, true, P.at[i], Math.max(0.05, w));
  P.show[i] = S ? S.n : -1;
}

function strikeOwn(i) {
  const g = got[i], C = fp.c.cast;
  endShow(P.show[i], false);
  P.show[i] = -1; P.on[i] = P.have[i] = 0;
  clearTele(fp.heroId, true);
  if (i === WARCRY || i === SHIELD || i === RALLY || i === BREACH) { g.x = fp.p.x; g.z = fp.p.z; if (i === WARCRY || i === SHIELD) { g.tx = g.x; g.tz = g.z; } }
  if (C.id === IDS[i]) C.struck = true;
  strikeEv.id = IDS[i]; strikeEv.x = i === SPEAR ? g.tx : g.x; strikeEv.z = i === SPEAR ? g.tz : g.z; strikeEv.fx = g.fx; strikeEv.fz = g.fz; strikeEv.r = g.r;
  emit('strike', strikeEv);
  strikeShow(i, g);
}

function tickOwn() {
  const C = fp.c.cast, now = fp.now;
  if (fp.p.dead) { for (let i = 0; i < 8; i++) if (P.on[i] && !P.have[i]) cancelOwn(i); }
  for (let i = 0; i < 8; i++) {
    if (!P.on[i]) continue;
    if (P.fresh[i]) startFeel(i);
    const aiming = C.id === IDS[i] && C.aiming;
    if (aiming) P.rel[i] = now;
    const ready = P.have[i] && aiming ? P.at[i] + P.wind[i] : Math.max(P.at[i] + P.wind[i], P.rel[i]);
    if (P.have[i]) { if (now >= ready) strikeOwn(i); continue; }
    if (aiming || now < ready + APEX_HOLD * 1000) continue;
    if (!P.dust[i]) {                                          // el onaysız iniyor: hafif toz
      P.dust[i] = 1;
      lateDust();
    }
    if (now > ready + GIVE_UP) { forget(i, true); clearTele(fp.heroId, false); }
  }
}

function lateDust() {
  if (!mat) return;
  clearO();
  o.color = dustColor();
  const n = Math.max(2, Math.round(5 * V.dens)), y = height(fp.p.x, fp.p.z);
  for (let i = 0; i < n; i++) {
    const g = rnd() * 6.283;
    o.x = fp.p.x + Math.cos(g) * 0.9; o.z = fp.p.z + Math.sin(g) * 0.9; o.y = y + 0.1; o.vx = Math.cos(g) * 0.8; o.vz = Math.sin(g) * 0.8; o.vy = 0.35;
    o.size = o.r = 0.45; o.life = 0.9; o.k = 0.5; o.seed = rnd();
    mat.smoke('dust', o);
  }
}

// ---------------------------------------------------------------- kare

function tickShows() {
  let dark = 0;
  for (let n = 0; n < N_SHOW; n++) {
    const S = SHOWS[n];
    if (!S.on) continue;
    const row = S.id * 2 + (S.feel ? 0 : 1), last = count[row], t = (fp.now - S.t0) / 1000 / S.scale;
    if (S.feel && S.own) { S.x = S.tx = fp.p.x; S.z = S.tz = fp.p.z; S.fx = -Math.sin(fp.p.yaw); S.fz = -Math.cos(fp.p.yaw); }
    while (S.step < last) {
      const a = (from[row] + S.step) * W;
      if (table[a + cT] > t) break;
      S.step++;
      play(S, a);
    }
    if (S.ti >= 0) followTarget(S);
    tickSustained(S);
    if (S.nSlot && mat) tickSlots(S);
    if (S.dark > dark) dark = S.dark;
    // Hazırlığı vuruş ya da iptal bitirir; kaybolursa (olay gelmedi) süresinden 1,2 sn sonra kendisi kalkar
    if (S.feel ? !S.own && fp.now > S.t0 + S.scale * 1000 + 1200 : S.step >= last && fp.now >= S.end) endShow(n, S.feel);
  }
  return dark;
}

/** Boru bir birime yolladıysa hedef onunla yürür; ölürse olduğu yerde kalır */
function followTarget(S) {
  const r = unit(S.ti);
  if (!r) { S.ti = -1; return; }
  S.tx = r.x; S.tz = r.z; S.ty = r.y;
  if (S.id === RALLY && S.flowTill > 0) { isaret.damgala(S.ti, isFoe(S.ownerId)); isaret.boru(S.ownerId, r.x, r.z, Math.max(0, S.dur - (fp.now - S.t0) / 1000)); }
}

function tickScreen(dark) {
  const post = ctx.post, now = fp.now;
  if (!post || (!V.dirty && dark === 0 && V.fade === 0 && V.shock === 0 && now >= V.flashEnd)) return;      // boş karede hesap ve ayırma yok
  const lit = now < V.flashEnd;
  if (V.fade !== dark) {
    if (lit && dark === 0) V.fade = Math.min(V.fade, 0.3);        // vuruşta renk birden geri gelir: ilk kor dalgası soluk kalmasın
    V.fade += (dark - V.fade) * (1 - Math.exp(-(dark > V.fade ? 3.2 : 14) * fp.dt));
    if (Math.abs(V.fade - dark) < 0.004) V.fade = dark;
  } else if (!lit && V.shock === 0 && V.still === dark) return;      // kısma yerine oturdu, başka oynayan yok: alanlar zaten doğru
  V.still = lit || V.shock > 0 || V.fade !== dark ? -1 : dark;
  const flash = lit ? V.flash * (V.flashEnd - now) / (LIFE.flash * 1000) : 0, t = V.shock > 0 ? (now - V.shockAt) / V.shockLife : 1;
  if (t >= 1) V.shock = 0;
  if (!flash && !V.fade && !V.shock && !V.dirty) return;       // hepsi sönük: alanlara dokunulmaz
  V.dirty = flash > 0 || V.fade > 0 || V.shock > 0;
  post.flash = flash; post.fade = V.fade;
  if (V.shock > 0) {
    post.shockR = 0.02 + V.sr * (1 - (1 - t) * (1 - t));
    post.shock = V.shock * (1 - t);
    if (V.own) { post.shockX = 0.5; post.shockY = V.cy; }
    else {
      v1.set(V.sx, V.sy, V.sz).project(ctx.camera);
      if (v1.z > 1 || v1.x < -1.6 || v1.x > 1.6) { V.shock = 0; post.shock = 0; } else { post.shockX = v1.x * 0.5 + 0.5; post.shockY = v1.y * 0.5 + 0.5; }
    }
  } else { post.shock = 0; post.shockR = 0; }
}

function reset() {
  for (let n = 0; n < N_SHOW; n++) { const S = SHOWS[n]; S.on = false; S.nSlot = S.nId = 0; }
  kalkan.temizle(); isaret.temizle();
  for (let j = 0; j < N_STD; j++) { STDS[j].owner = null; STDS[j].show = -1; STDS[j].until = -1; }
  P.on.fill(0); P.have.fill(0); P.fresh.fill(0); P.show.fill(-1);
  for (let i = 0; i < N_GLOW; i++) if (GLOWS[i].on) dropGlow(GLOWS[i]);
  lamps = null;
  V.flash = V.flashEnd = V.fade = V.shock = 0; V.dirty = false; V.still = -1;
  Z.till = Z.next = 0;
  fresh = true;
  mat?.killAll(); E?.temizle();
  if (ctx?.post) { ctx.post.flash = ctx.post.fade = ctx.post.shock = ctx.post.shockR = 0; }
}

// ---------------------------------------------------------------- askerin savuruş izi (çağıran: units.js → ctx.vfx.savur)

const IZ_YUVA = 64, IZ_ARA = 0.007, IZ_KOPUK = 0.09, IZ_SICRAMA = 2.6;     // sn: en sık örnek · bu kadar susan iz yeniden başlar · m²: uç bir örnekte bundan çok gitmişse iz koparılır
// Yuva: son üç an (uç xyz, dip xyz), en yenisi başta
const izKim = new Int32Array(IZ_YUVA).fill(-1), izSay = new Uint8Array(IZ_YUVA), izAn = new Float64Array(IZ_YUVA * 2), izGuc = new Float32Array(IZ_YUVA), izYer = new Float32Array(IZ_YUVA * 18), izTeg = new Float32Array(IZ_YUVA * 3);       // izTeg: son dilimin bitiş teğeti
const izM = new Float32Array(6), izZ = new Float64Array(6), izK = { boy: 0.15, uzak: 18.5 };

/** Kademe: iz ne kadar yaşar, kaç metreye kadar çizilir. En altta hiç yok, telefonda yalnız dibimizdekiler */
function izAyar(q) {
  const dok = parmak?.matches;
  izK.boy = q?.min ? 0 : q?.tier === 'eco' ? 0.09 : q?.tier === 'balanced' ? 0.12 : 0.15;
  izK.uzak = q?.tier === 'eco' ? 7 : dok ? 8 : q?.tier === 'balanced' ? 14 : 18.5;
}

function savur(r, uc, hiz) {
  if (!mat || fp.mode === MODE.RTS || izK.boy === 0 || r.dist > izK.uzak) return;
  const t = (fp.now - mat.saat[1]) / 1000, guc = smoothstep(0.28, 0.8, hiz), id = r.id;
  let n = -1, eski = 0;
  for (let i = 0; i < IZ_YUVA; i++) { if (izKim[i] === id) { n = i; break; } if (izAn[i * 2] < izAn[eski * 2]) eski = i; }
  if (n < 0) { if (guc <= 0) return; n = eski; izKim[n] = id; izSay[n] = 0; }
  const a = n * 18, gecen = t - izAn[n * 2];
  if (izSay[n] && gecen < IZ_ARA && gecen >= 0) return;
  if (gecen > IZ_KOPUK || gecen < 0) izSay[n] = 0;
  const ux = uc[3], uy = uc[4], uz = uc[5];
  if (izSay[n]) { const dx = ux - izYer[a], dy = uy - izYer[a + 1], dz = uz - izYer[a + 2]; if (dx * dx + dy * dy + dz * dz > IZ_SICRAMA) izSay[n] = 0; }
  izYer.copyWithin(a + 6, a, a + 12);
  izYer[a] = ux; izYer[a + 1] = uy; izYer[a + 2] = uz; izYer[a + 3] = uc[0]; izYer[a + 4] = uc[1]; izYer[a + 5] = uc[2];
  const say = izSay[n] = Math.min(3, izSay[n] + 1), once = izGuc[n];
  izZ[0] = izAn[n * 2]; izZ[1] = t; izZ[2] = say > 2 ? once : 0; izZ[3] = guc;
  const dt0 = izAn[n * 2] - izAn[n * 2 + 1]; izAn[n * 2 + 1] = izAn[n * 2]; izAn[n * 2] = t; izGuc[n] = guc;
  if (say < 2) return;
  // Uç yolu eğridir: her dilim öncekinin bittiği teğetle başlar, köşe kalmaz. Kare süreleri eşit değilse teğet ölçeklenir
  const k = say > 2 && dt0 > 0 ? Math.min(1.5, gecen / dt0) : 0;
  for (let j = 0; j < 3; j++) {
    const son = izYer[a + 6 + j], d = izYer[a + j] - son, e = k ? (son - izYer[a + 12 + j]) * k : d, m = d * 1.5 - e * 0.5;
    izM[j] = k ? izTeg[n * 3 + j] * k : d; izM[3 + j] = izTeg[n * 3 + j] = m;
  }
  if (guc < 0.02 && once < 0.02) return;
  izZ[4] = izK.boy; izZ[5] = id * 0.37 % 7;
  mat.izle(izYer, a, izYer, a + 6, izM, izZ);
}

const quiet = (is) => is.catch((e) => { console.warn('[fp] vfx varlığı yok, yedekle çizilecek:', e?.message || e); return null; });

export default {
  name: 'vfx',
  /** Geliştirme ve ölçüm için: süren gösterim ve sınır sayısı, düşman mızrağının yıldırımı, çizim çağrısı */
  get stats() {
    let shows = 0;
    for (let n = 0; n < N_SHOW; n++) shows += SHOWS[n].on ? 1 : 0;
    return { shows, ...isaret.durum(), kalkan: kalkan.durum(), esya: E ? E.say : -1, jolt: Z.till > fp.now, calls: (mat ? mat.calls : 0) + (E ? E.calls : 0), mat: !!mat };
  },

  async init(c) {
    ctx = c;
    c.vfx = { adim: fxAdim, savur };                      // units.js ayak basışını ve savrulan silahın ucunu buradan bildirir
    parmak = typeof window !== 'undefined' ? window.matchMedia?.('(pointer: coarse)') : null;
    calm = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
    ({ table, from, count } = compile());
    const yol = 'assets/fp/vfx_esya', [atlas, crack, paket, base, nrm, orm, maske] = await Promise.all([
      quiet(loadTexture('assets/fp/vfx_atlas.webp')), quiet(loadTexture('assets/fp/vfx_crack.webp')), quiet(loadPack(`${yol}.kfp`)),
      quiet(loadTexture(`${yol}_base.webp`)), quiet(loadTexture(`${yol}_nrm.webp`)), quiet(loadTexture(`${yol}_orm.webp`)), quiet(loadTexture(`${yol}_maske.webp`)),
    ]);
    textures = [atlas, crack];
    try {
      const { createFx } = await import('./vfx_mat.js');
      mat = await createFx(c, { atlas, crack });
      if (mat.group && !mat.group.parent) c.root.add(mat.group);
    } catch (e) { mat = null; console.warn('[fp] vfx_mat kurulamadı, yetenekler görüntüsüz:', e?.stack || e); }
    try {
      const { createEsya } = await import('./vfx_esya.js');
      E = paket && base && nrm && orm && maske ? await createEsya(c, { paket, base, nrm, orm, maske }) : null;
    } catch (e) { E = null; console.warn('[fp] vfx_esya kurulamadı, yetenek eşyası çizilmez:', e?.stack || e); }
    kalkan.baslat(c, mat, E, ton); isaret.baslat(c, mat, E, ton);
  },

  /** Her tür bir kez gizli çizilir: gölgelendiriciler ve dokular ilk yetenekten önce ekran kartında hazır olur (provada çizilir) */
  async warm() { mat?.show(true); E?.goster(true); },

  enter() {
    mat?.show(false); E?.goster(false);
    reset();
    offs = [on('ability', onAbility), on('abilityThrow', onThrow), on('denied', onDenied), on('event', onEvent)];
  },

  onState(st) { if (fp.mode !== MODE.RTS && offs.length) { syncStds(st); isaret.paket(st); kalkan.paket(st); } },

  update(c) {
    ctx = c;
    if (fp.mode !== MODE.RTS) {
      const q = c.quality;
      V.dens = q?.min ? 0.25 : DENS[q?.tier] || 1;
      izAyar(q);
      tickOwn();
      tickScreen(tickShows());
      tickJolt();
      tickGlows();
      isaret.guncelle();
      kalkan.guncelle();
      E?.update();
    }
    E?.gonder();
    mat?.update(c);
  },

  exit() {
    for (let i = 0; i < offs.length; i++) offs[i]();
    offs = [];
    reset();
  },

  dispose() {
    reset();
    mat?.dispose(); E?.dispose();
    mat = E = null;
    kalkan.baslat(ctx, null, null, ton); isaret.baslat(ctx, null, null, ton);
    for (const t of textures) t?.dispose();
    textures = [];
  },
};
