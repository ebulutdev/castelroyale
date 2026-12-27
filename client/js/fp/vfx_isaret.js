// Komutan gözü — yeteneklerin gerçek nesneden işaretleri (docs/GOSTERIM_3.md). vfx.js çağırır, eşyayı vfx_esya.js çizer:
//   hat     mızrak nişanı: yerde yarılmış toprak yol, üstünde hedefe akan dövme mızrak uçları, saplanacağı yerde kor yarıklı toprak halkası.
//           Yarma: aynı yolun üstünde akan hücum okları. Rakibinki kızgın demirdendir.
//   halka   yere vuran yeteneğin sınırı: çepeçevre toprağı kaldıran levhalar (rakipte kızıl kor)
//   mühür   vurulacak her birimin tepesinde kızgın damga; vuruşta parlar ve kırılır
//   etki    kimin etkilendiği dostun kendisinden okunur: nara kor gibi ısınan omuz ve silah, boru sırtta hedefe dönük flama,
//           sancak ayaktan omuza tırmanan ve askerin ardında yükselen altın ışık (gövdenin ısısı units_mat.js → sicak, sütun ve toprak vfx_mat.js → 'sifa')
//   sancak  alanın çevresinde krallık flamaları
// Karede ve olayda bellek ayırmaz. 'isaret' { tur: 'nisan' | 'muhur' | 'birak' | 'vazgec', x, y, z, k } yayar (ses).
import { fp, MODE, emit } from './state.js';
import { LX, LY, lx2x, ly2z, grid2x, grid2z } from './coords.js';
import { store } from '../store.js';
import { P, K } from './vfx_esya.js';
import { sicak, SICAK_EN } from './units_mat.js';
import { nisan } from './skills.js';
import { HERO, IDS } from './ability_contract.js';
import { fxSparks } from './juice.js';

// ---- ayar (m, sn)
const UC_ARA = 1.55, UC_HIZ = 5.2, UC_BAS = 2.1;           // mızrak uçları: sıra aralığı, akış hızı, gözden ilk uzaklık
const NAL_ARA = 1.9, NAL_HIZ = 9.5, NAL_BAS = 4.0;         // hücum okları; ilki atımızın başının ötesinde doğar
const SIFA_N = 16, SIFA_UZ = 46;                           // aynı anda ışık sütunu olan asker ve en uzağı (m); ötesi yalnız gövdesinden okunur
const LEVHA_N = 11;                                        // saplanma yerindeki levha
const HAT = 6, UC = 42, LV = 18, MU = 26, ET = 72, SN = 6, KAZ = 8;
const ACIL = 0.13, KAPAN = 0.16;                           // hattın belirmesi ve kapanması
const R12 = Math.SQRT1_2;

const HATLAR = Array.from({ length: HAT }, () => ({
  tur: 0, unitId: -1, own: false, foe: false, faz: 0, ac: 0.1, x: 0.1, z: 0.1, fx: 0.1, fz: -0.9, len: 0.1, w: 0.1, r: 0.1, bit: 0.1, t0: 0.1, ak: 0.1, ex: 0.1, ez: 0.1, hiz: 0.1, yuk: 0.1, sicak: 0.1, dolu: 0.1,
  yol: -1, catlak: -1, uc: new Int16Array(UC).fill(-1), lv: new Int16Array(LV).fill(-1), tohum: 0.1, vur: 0.1, gx: 0.1, gz: 0.1, hedefli: false, kes: 0.1,
}));
const MIZRAK = 1, YARMA = 2, HALKA = 3;
const mId = new Int32Array(MU).fill(-1), mS = new Int16Array(MU).fill(-1), mG = new Uint8Array(MU), mF = new Uint8Array(MU), MD = new Float64Array(MU * 6);        // zarf, hız, parlama, x, z, y
const eId = new Int32Array(ET).fill(-1), eS = new Int16Array(ET).fill(-1), eB = new Uint8Array(ET), ED = new Float64Array(ET * 6);      // istek bitleri 1 nara, 2 boru, 4 sancak · zarflar, yön, sıradaki parça
const SAN = Array.from({ length: SN }, () => ({ on: false, x: 0.1, z: 0.1, r: 0.1, takim: null, owner: null }));
const BORU = Array.from({ length: 6 }, () => ({ owner: null, x: 0.1, z: 0.1, till: 0.1 }));
const eH = new Int32Array(ET).fill(-1), eZ = new Int32Array(ET).fill(-1), boyun = new Float32Array(6);      // şifa sütunu ve toprağı
let sicN = 0, etkiN = 0, enAz = 0, sifN = 0;

const near = [], o = { x: 0.1, y: 0.1, z: 0.1, r: 0.1, len: 0.1, fx: 0.1, fz: 0.1, vx: 0.1, vy: 0.1, vz: 0.1, size: 0.1, life: 0.1, delay: 0.1, color: 0, heat: 0.1, glow: 0.1, k: 0.1, seed: 0.1 };
const ses = { tur: '', x: 0.1, y: 0.1, z: 0.1, k: 0.1 }, SON = { m: 0.1, x: 0.1, z: 0.1, yapi: null }, tonR = { r: 0.1, g: 0.1, b: 0.1 };
const aday = new Array(24).fill(null), adR = new Float32Array(24);
let ctx = null, mat = null, E = null, ton = null;

const RS = new Int32Array([0x7c3a11d5]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }
const yer = (x, z) => (ctx.ground?.height ? ctx.ground.height(x, z) : 0);
const dost = (a) => store.players?.[a]?.teamId ?? a;
const cfg = (i) => store.config?.heroAbilities?.[HERO]?.[IDS[i]];
const SPEAR = IDS.indexOf('spear'), BREACH = IDS.indexOf('breach');
const birim = (id) => (ctx.units && id >= 0 ? ctx.units.get(id) : null);

export function baslat(c, m, esya, tonla) { ctx = c; mat = m; E = esya; ton = tonla; }

function yay(tur, x, z, k) { ses.tur = tur; ses.x = x; ses.z = z; ses.y = yer(x, z) + 0.4; ses.k = k; emit('isaret', ses); }

function temizO() { o.vx = o.vy = o.vz = o.delay = o.heat = o.glow = o.len = 0; o.size = o.r = o.k = o.life = 1; o.color = 0; o.seed = rnd(); }

// ---------------------------------------------------------------- hattın sonu

/** Yapının bastığı hücreler: kale 3×3, kamp 2×2, öteki tek (sunucudaki cellOcc) */
function hucrede(s, gx, gy) {
  const a = gx - s.gx, b = gy - s.gy;
  return s.code === 99 ? a >= -1 && a <= 1 && b >= -1 && b <= 1 : s.code >= 11 && s.code <= 16 ? a >= 0 && a <= 1 && b >= 0 && b <= 1 : a === 0 && b === 0;
}

/** Mızrağın saplanacağı yer (server/heroes/abilities.js → laneEnd ile aynı kural): menzil sonu, dağ, düşman yapısı ya da in → SON */
function hatSonu(x, z, fx, fz, menzil) {
  const S = store.structures || [], D = store.wolfDens || [], T = dost(store.myPlayerId);
  let n = 0;
  for (let i = 0; i < S.length && n < 24; i++) {
    const s = S[i]; if (s.hp <= 0 || dost(s.ownerId) === T) continue;
    const dx = grid2x(s.gx, s.gy) - x, dz = grid2z(s.gx, s.gy) - z, a = dx * fx + dz * fz;
    if (a > -2.5 && a < menzil + 2.5 && Math.abs(dx * fz - dz * fx) < 3) { aday[n] = s; adR[n++] = 0; }
  }
  for (let i = 0; i < D.length && n < 24; i++) {
    const s = D[i]; if (s.dead) continue;
    const dx = lx2x(s.wx) - x, dz = ly2z(s.wy) - z, a = dx * fx + dz * fz;
    if (a > -3 && a < menzil + 3 && Math.abs(dx * fz - dz * fx) < 3.5) { aday[n] = s; adR[n++] = 22; }
  }
  SON.yapi = null;
  const G = ctx.ground;
  for (let m = 0.25; m <= menzil; m += 0.25) {
    const X = x + fx * m, Z = z + fz * m, gx = Math.round((X + Z) * R12), gy = Math.round((Z - X) * R12);
    for (let i = 0; i < n; i++) {
      const s = aday[i], in_ = adR[i] > 0 ? (s.wx - X * LX) * (s.wx - X * LX) + (s.wy - Z * LY) * (s.wy - Z * LY) < 484 : hucrede(s, gx, gy);
      if (in_) { SON.m = m; SON.x = X; SON.z = Z; SON.yapi = s; for (let k = 0; k < n; k++) aday[k] = null; return; }
    }
    if (G?.distance && G.distance(X, Z) < 0 && !(G.heightTex && yer(X, Z) < (G.waterY ?? -99) + 0.05)) { SON.m = Math.max(0.25, m - 0.25); SON.x = x + fx * SON.m; SON.z = z + fz * SON.m; for (let k = 0; k < n; k++) aday[k] = null; return; }
  }
  for (let k = 0; k < n; k++) aday[k] = null;
  SON.m = menzil; SON.x = x + fx * menzil; SON.z = z + fz * menzil;
}

// Son taramanın duruşu. Hat 80 adımda taranır: yer ve yön değişmediyse 120 ms'de bir (yapı yıkılabilir), değiştiyse en çok 30 ms'de bir
const TAR = new Float64Array(5);
function taranir(x, z, fx, fz) {
  const gec = fp.now - TAR[0], ayni = Math.abs(x - TAR[1]) + Math.abs(z - TAR[2]) < 0.02 && Math.abs(fx - TAR[3]) + Math.abs(fz - TAR[4]) < 0.002;
  if (gec >= 0 && gec < (ayni ? 120 : 30)) return false;
  TAR[0] = fp.now; TAR[1] = x; TAR[2] = z; TAR[3] = fx; TAR[4] = fz;
  return true;
}

// ---------------------------------------------------------------- hat

function bosHat() {
  for (let i = 0; i < HAT; i++) if (!HATLAR[i].tur) return HATLAR[i];
  return null;
}
function hatBul(unitId, own) { for (let i = 0; i < HAT; i++) { const h = HATLAR[i]; if (h.tur && h.unitId === unitId && h.own === own && h.faz < 3) return h; } return null; }

function hatKur(tur, unitId, own, foe) {
  const h = bosHat(); if (!h) return null;
  h.tur = tur; h.unitId = unitId; h.own = own; h.foe = foe; h.faz = 1; h.ac = 0; h.t0 = fp.now; h.bit = 1e15; h.ak = 0; h.hiz = 0; h.yuk = 0; h.sicak = 0; h.dolu = 0; h.vur = 0; h.yol = h.catlak = -1; h.tohum = rnd(); h.gx = h.gz = 1e9; h.hedefli = false; h.kes = 0;
  h.len = 0; h.r = 0; h.w = 1;
  return h;
}

/** Sunucunun bildirdiği sınır. q: { unitId, x, z, fx, fz, len (0: çember), r } i: yetenek, ms: vuruşa kalan */
export function sinir(q, i, foe, ms) {
  if (!E || !mat) return;
  const own = q.unitId === fp.heroId;
  let h = hatBul(q.unitId, own);
  const tur = q.len > 0 ? (i === BREACH ? YARMA : MIZRAK) : HALKA;
  if (h && h.tur !== tur) { h.faz = 3; h.t0 = fp.now; h = null; }
  if (!h) h = hatKur(tur, q.unitId, own, foe);
  if (!h) return;
  h.x = q.x; h.z = q.z; h.fx = q.fx; h.fz = q.fz; h.len = q.len; h.faz = 2;
  h.w = tur === YARMA ? 1.75 : cfg(SPEAR)?.widthM || 0.9; h.r = tur === MIZRAK ? cfg(SPEAR)?.blastM || 2.6 : tur === HALKA ? q.r : 0;
  if (own && tur !== HALKA) { h.x = fp.p.x; h.z = fp.p.z; }
  h.ex = h.x + h.fx * h.len; h.ez = h.z + h.fz * h.len; h.dolu = fp.now; h.vur = fp.now + ms; h.bit = h.vur + (tur === YARMA ? 700 : 450);
}

/** Sınır kalktı; vuruldu: vuruş oldu (mühürler parlayıp kırılır), değilse vazgeçildi */
export function kapat(unitId, vuruldu) {
  for (let i = 0; i < HAT; i++) {
    const h = HATLAR[i];
    if (!h.tur || h.unitId !== unitId || h.faz > 2) continue;
    if (vuruldu && h.tur === YARMA) { h.bit = fp.now + 13 / 26 * 1000 + 120; h.vur = 0; h.kes = 1; if (h.own) muhurVur(h); continue; }      // yol hücum bitene kadar durur
    h.faz = vuruldu ? 4 : 3; h.t0 = fp.now;
    if (vuruldu) muhurVur(h);
    if (h.own) yay(vuruldu ? 'birak' : 'vazgec', h.ex, h.ez, 1);
  }
}

function hatBirak(h) {
  if (h.yol >= 0) mat.kill(h.yol); if (h.catlak >= 0) mat.kill(h.catlak);
  h.yol = h.catlak = -1;
  for (let k = 0; k < UC; k++) if (h.uc[k] >= 0) { E.birak(h.uc[k]); h.uc[k] = -1; }
  for (let k = 0; k < LV; k++) if (h.lv[k] >= 0) { E.birak(h.lv[k]); h.lv[k] = -1; }
  h.tur = 0;
}

/** Kendi nişanımız: mızrak omuzda ya da G basılı. Hat her kare bakışı izler, bırakınca yerinde kalır */
function kendiNisan() {
  const C = fp.c.cast, iz = fp.mode === MODE.FPS && !fp.p.dead, m = iz && C.id === 'spear' && C.aiming, y = iz && !m && nisan.yarma, tur = m ? MIZRAK : y ? YARMA : 0;
  let h = hatBul(fp.heroId, true);
  if (h && h.faz === 1 && h.tur !== tur) {
    // Bırakıldı: vuruşa ya da vazgeçmeye kadar durur
    const suren = (h.tur === MIZRAK && C.id === 'spear') || (h.tur === YARMA && C.id === 'breach');
    if (suren) { h.faz = 2; h.dolu = fp.now; h.vur = Math.max(fp.now, C.at + C.wind * 1000); h.bit = h.vur + 700; }
    else { h.faz = 3; h.t0 = fp.now; yay('vazgec', h.ex, h.ez, 1); }
    h = null;
  }
  if (!tur) return;
  if (!h || h.tur !== tur) { if (h) { h.faz = 3; h.t0 = fp.now; } h = hatKur(tur, fp.heroId, true, false); if (!h) return; yay('nisan', fp.p.x, fp.p.z, tur); }
  if (h.faz !== 1) return;
  const p = fp.p, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), A = cfg(m ? SPEAR : BREACH), menzil = A?.rangeM || (m ? 20 : 13);
  h.x = p.x; h.z = p.z; h.fx = fx; h.fz = fz;
  if (m) { if (taranir(p.x, p.z, fx, fz)) hatSonu(p.x, p.z, fx, fz, menzil); h.len = SON.m; h.hedefli = !!SON.yapi; } else { let l = menzil; const G = ctx.ground; if (G?.distance) for (let q = 1; q < menzil; q += 0.5) if (G.distance(p.x + fx * q, p.z + fz * q) < 0.1) { l = q; break; } h.len = l; h.hedefli = false; }
  h.w = m ? A?.widthM || 0.9 : 1.75; h.r = m ? A?.blastM || 2.6 : 0;
  h.ex = p.x + fx * h.len; h.ez = p.z + fz * h.len;
}

/** Bu birim bu hattın vuracağı yerde mi (yalnız vuranın düşmanları) */
function icinde(h, r) {
  const dx = r.x - h.x, dz = r.z - h.z;
  if (h.tur === HALKA) return dx * dx + dz * dz <= (h.r + r.r * 0.5) * (h.r + r.r * 0.5);
  const a = dx * h.fx + dz * h.fz;
  if (a >= 0 && a <= h.len && Math.abs(dx * h.fz - dz * h.fx) <= h.w) return true;
  if (h.r <= 0) return false;
  const ex = r.x - h.ex, ez = r.z - h.ez;
  return ex * ex + ez * ez <= h.r * h.r;
}

function muhurle(h) {
  const cx = h.tur === HALKA ? h.x : h.x + h.fx * h.len * 0.5, cz = h.tur === HALKA ? h.z : h.z + h.fz * h.len * 0.5, R = h.tur === HALKA ? h.r + 1 : h.len * 0.5 + h.r + 1;
  const n = ctx.units?.near ? ctx.units.near(cx, cz, R, near) : 0, T = h.own ? dost(store.myPlayerId) : dost(birim(h.unitId)?.owner);
  let say = 0;
  for (let i = 0; i < n; i++) {
    const r = near[i]; if (r.id === h.unitId || dost(r.owner) === T || !icinde(h, r)) continue;
    say++; damgala(r.id, h.foe);
  }
  return say;
}

/** Bu kare bu birimin tepesinde mühür dursun (her kare istenir) */
export function damgala(id, foe) {
  let bos = -1;
  for (let i = 0; i < MU; i++) { if (mId[i] === id) { if (mG[i] < 2) mG[i] = 1; return; } if (mId[i] < 0 && bos < 0) bos = i; }
  if (bos < 0) return;
  const s = E.al(P.muhur); if (s < 0) return;
  mId[bos] = id; mS[bos] = s; mG[bos] = 1; mF[bos] = foe ? 1 : 0; MD[bos * 6] = 0; MD[bos * 6 + 1] = 0; MD[bos * 6 + 2] = 1; MD[bos * 6 + 5] = 0;
  const r = birim(id);
  if (r && fp.now > enAz) { enAz = fp.now + 70; yay('muhur', r.x, r.z, foe ? 0.6 : 1); }
}

function muhurVur(h) { for (let i = 0; i < MU; i++) if (mId[i] >= 0 && mG[i]) { const r = birim(mId[i]); if (!r || icinde(h, r)) { mG[i] = 2; MD[i * 6 + 2] = 2.4; MD[i * 6 + 1] = fp.now; } } }

function muhurler(dt) {
  const e = ctx.camera.position;
  for (let i = 0; i < MU; i++) {
    if (mId[i] < 0) continue;
    const d = i * 6, r = birim(mId[i]), ist = mG[i];
    if (r) {                                                // miğferin üstü iskeletten: atlıda da eğilen askerde de başa binmez
      const ust = !r.dead && ctx.units.neckAt?.(r, boyun) ? Math.max(boyun[1] + 0.27, r.y + r.h * 0.8) : r.y + r.h * 1.1;
      MD[d + 3] = r.x; MD[d + 4] = r.z; MD[d + 5] = MD[d + 5] && Math.abs(ust - MD[d + 5]) < 3 ? MD[d + 5] + (ust - MD[d + 5]) * (1 - Math.exp(-9 * dt)) : ust;
    }
    let kir = 0;
    if (ist === 2) { kir = Math.min(1, (fp.now - MD[d + 1]) / 230); if (kir >= 1) { E.birak(mS[i]); mS[i] = -1; mId[i] = -1; mG[i] = 0; continue; } }
    else {
      MD[d] += ((ist && r ? 1 : 0) - MD[d]) * (1 - Math.exp(-(ist && r ? 17 : 13) * dt));
      if (!ist && MD[d] < 0.03) { E.birak(mS[i]); mS[i] = -1; mId[i] = -1; continue; }
      if (!r && !ist) MD[d] *= 0.9;
    }
    MD[d + 2] *= Math.exp(-7 * dt);
    const x = MD[d + 3], z = MD[d + 4], dx = e.x - x, dz = e.z - z, uz = Math.sqrt(dx * dx + dz * dz) || 1, v = ist === 2 ? 1 : MD[d], b = Math.min(2.1, 0.46 + uz * 0.056, Math.max(0.30, 0.10 + uz * 0.125));      // uzakta büyür: ekrandaki boyu az değişir; dibimizdekininki küçülür, yüzleri örtmez
    K.x = x; K.z = z; K.y = MD[d + 5] + 0.08 + 0.36 * b + (1 - v) * 0.55 + 0.025 * Math.sin(fp.now * 0.004 + i) + kir * 0.35;
    K.yaw = Math.atan2(dx, dz) + (1 - v) * 1.4 + (i & 1 ? 0.40 : -0.40) + 0.13 * Math.sin(fp.now * 0.0021 + i * 2); K.pitch = -0.08;      // hafif yan durur: levhanın kalınlığı görünür
    K.roll = kir * (i & 1 ? 0.9 : -0.9);
    const s = b * v * (1 + 0.45 * MD[d + 2] * (ist === 2 ? 0.4 : 0.5)) * (1 - kir * kir);
    K.sx = K.sy = K.sz = Math.max(0.001, s); K.isi = (0.74 + 0.14 * Math.sin(fp.now * 0.009 + i) + 1.1 * MD[d + 2]) * (1 - kir * 0.6);
    E.yaz(mS[i]);
    if (ist === 1) mG[i] = 0;                               // her kare yeniden istenir
  }
}

function hatlar(dt) {
  kendiNisan();
  const now = fp.now, e = ctx.camera.position;
  for (let n = 0; n < HAT; n++) {
    const h = HATLAR[n]; if (!h.tur) continue;
    if (h.faz === 2 && now > h.bit) { h.faz = 3; h.t0 = now; }
    if (h.faz >= 3) { h.ac -= dt / KAPAN; if (h.ac <= 0) { hatBirak(h); continue; } } else h.ac = Math.min(1, h.ac + dt / ACIL);
    const a = h.ac * (2 - h.ac), cember = h.tur === HALKA, cev = h.tur === YARMA;
    if (cember) { const r = h.own ? fp.p : birim(h.unitId); if (r && (h.own || !r.dead)) { const dx = r.x - h.x, dz = r.z - h.z; if (dx * dx + dz * dz < 9) { h.x = r.x; h.z = r.z; } } h.ex = h.x; h.ez = h.z; }
    const say = h.faz < 3 && !(cev && h.kes) ? muhurle(h) : 0;
    h.sicak += ((say || h.hedefli ? 1 : 0) - h.sicak) * (1 - Math.exp(-9 * dt));

    // Yerdeki iz
    const vade = h.vur > 0 ? Math.max(0, Math.min(1, (now - h.dolu) / Math.max(60, h.vur - h.dolu))) : 0;
    temizO();
    o.x = h.x + h.fx * (cember ? 0 : 1.0); o.z = h.z + h.fz * (cember ? 0 : 1.0); o.y = yer(h.x, h.z); o.r = h.w; o.len = Math.max(0.3, h.len - 1.0); if (cember) { o.r = h.r; o.len = 0; }
    o.fx = h.fx; o.fz = h.fz; o.k = Math.max(0.001, a); o.heat = 2 + vade; o.glow = h.sicak; o.life = 60; o.color = h.foe ? 0xff2a10 : 0xff8a2c;
    if (h.yol < 0) h.yol = mat.ground(cember ? (h.foe ? 'teleFoe' : 'teleFriend') : h.foe ? 'laneFoe' : 'laneFriend', o); else mat.move(h.yol, o);

    // Saplanacağı yer: kor yarıklı toprak
    if (h.r > 0 && !cember) {
      temizO(); o.x = h.ex; o.z = h.ez; o.y = yer(h.ex, h.ez); o.r = h.r * 1.02; o.k = Math.max(0.001, a * 0.95); o.heat = 60; o.glow = 1; o.life = 60; o.color = h.foe ? 0xff3010 : 0xff6a1e; o.seed = h.tohum; o.fx = h.fx; o.fz = h.fz;
      if (h.catlak < 0) h.catlak = mat.ground('crack', o); else mat.move(h.catlak, o);
    }
    if (h.r > 0) levhalar(h, a, e, vade);

    // Akan uçlar
    h.ak += (h.faz === 4 ? 46 : cev ? NAL_HIZ : UC_HIZ * (1 + 0.7 * h.sicak)) * dt;
    if (!cember) uclar(h, a, e, cev);
  }
}

function levhalar(h, a, e, vade) {
  const dt = Math.min(0.05, fp.dt), mx = h.ex - h.gx, mz = h.ez - h.gz, hiz = h.gx > 1e8 ? 0 : Math.sqrt(mx * mx + mz * mz) / Math.max(0.004, fp.dt);
  h.gx = h.ex; h.gz = h.ez; h.hiz += (hiz - h.hiz) * (1 - Math.exp(-14 * dt));
  const cember = h.tur === HALKA, ist = cember ? 1 : Math.max(0.30, 1 - h.hiz / 16);                 // nişan savrulurken toprak alçalır, durunca kabarır
  h.yuk += (ist - h.yuk) * (1 - Math.exp(-(ist > h.yuk ? 13 : 9) * dt));
  const n = cember ? Math.min(LV, Math.max(9, Math.round(h.r * 6.283 / 1.7))) : LEVHA_N, uz0 = Math.sqrt((h.ex - e.x) * (h.ex - e.x) + (h.ez - e.z) * (h.ez - e.z)), b0 = cember ? 0.95 : 0.60 + Math.min(0.5, uz0 * 0.022);
  for (let k = 0; k < n; k++) {
    if (h.lv[k] < 0) { h.lv[k] = E.al(P.levha + (k * 7 + (h.tohum * 9 | 0)) % 3); if (h.lv[k] < 0) return; }
    const q = h.tohum * 40 + k * 2.17, s1 = Math.sin(q * 12.9) * 0.5, s2 = Math.sin(q * 7.7) * 0.5, g = (k + s1 * 0.55) / n * 6.28318, R = h.r * (0.93 + s2 * 0.10), x = h.ex + Math.sin(g) * R, z = h.ez + Math.cos(g) * R;
    const dx = x - e.x, dz = z - e.z, goz = Math.sqrt(dx * dx + dz * dz), yak = Math.min(1, Math.max(0, (goz - 1.3) / 1.2)), b = b0 * (1 + s1 * 0.45) * yak, u = a * h.yuk * (0.86 + 0.14 * Math.sin(fp.now * 0.013 + k * 1.9) * (0.35 + vade));
    K.x = x; K.z = z; K.y = yer(x, z) + b * (0.10 - 0.52 * (1 - u)); K.yaw = g + s2 * 0.5; K.pitch = 0.42 + s1 * 0.35; K.roll = s2 * 0.5; K.sx = K.sz = Math.max(0.001, b * 1.12); K.sy = Math.max(0.001, b); K.isi = (h.foe ? 1.15 : 0.95) * a * (0.7 + 0.5 * h.sicak + 0.7 * vade);
    E.yaz(h.lv[k]);
  }
}

function uclar(h, a, e, cev) {
  const ara = cev ? NAL_ARA : UC_ARA, bas = cev ? (h.own ? NAL_BAS : 2.2) : UC_BAS, son = h.len - (cev ? 0.3 : 0.6), boy = Math.max(0.1, son - bas), sira = Math.min(cev ? 9 : 14, Math.ceil(boy / ara)), yan = cev ? 1 : 3, yaw = Math.atan2(h.fx, h.fz), px = h.fz, pz = -h.fx;
  const kayma = h.ak % ara, onde = h.tur === YARMA && h.kes ? (fp.p.x - h.x) * h.fx + (fp.p.z - h.z) * h.fz : -9;
  let j = 0;
  for (let i = 0; i < sira; i++) for (let w = 0; w < yan; w++, j++) {
    if (j >= UC) return;
    if (h.uc[j] < 0) { h.uc[j] = E.al(cev ? P.nal : P.uc); if (h.uc[j] < 0) return; if (!h.foe && cev) E.boya(h.uc[j], tonR); }
    let m = bas + i * ara + kayma - (w ? 0.52 : 0);
    const g = Math.min(1, Math.max(0, (m - bas + 0.35) / 0.9)) * Math.min(1, Math.max(0, (son - m) / 0.8)) * (m < onde + 1.2 ? 0 : 1), x = h.x + h.fx * m + (w ? (w === 1 ? -1 : 1) * h.w * 0.66 : 0) * px, z = h.z + h.fz * m + (w ? (w === 1 ? -1 : 1) * h.w * 0.66 : 0) * pz;
    const uz = Math.sqrt((x - e.x) * (x - e.x) + (z - e.z) * (z - e.z)), s = Math.max(0.001, (cev ? 0.96 + uz * 0.022 : (w ? 0.62 : 0.98) * (1 + uz * 0.030)) * a * (0.25 + 0.75 * g)), y = yer(x, z);
    // Arazinin eğimi: uç yokuşa yatar
    const eg = Math.atan2(yer(x + h.fx * 0.5, z + h.fz * 0.5) - y, 0.5);
    K.x = x; K.z = z; K.yaw = yaw; K.roll = 0; K.sx = K.sy = K.sz = s;
    if (cev) { K.y = y + 0.13 - (1 - g) * 0.35; K.pitch = -eg - 0.52; }
    else { K.y = y + 0.02 - (1 - g) * 0.45 * s; K.pitch = 1.571 - 0.56 - eg; }                       // yarı gömülü, ucu öne ve yukarı
    K.isi = h.foe ? 0.9 + 0.3 * h.sicak : (cev ? 0.80 : 0.30) + 0.85 * h.sicak * (0.6 + 0.4 * Math.sin(fp.now * 0.012 - m * 1.4)) + (h.faz === 4 ? 1.4 : 0);
    E.yaz(h.uc[j]);
  }
  for (; j < UC; j++) if (h.uc[j] >= 0) { E.birak(h.uc[j]); h.uc[j] = -1; }
}

// ---------------------------------------------------------------- kim etkilendi

/** Boru: bu krallığın çağrılan askerleri bu noktaya koşar */
export function boru(ownerId, x, z, sn) {
  let q = BORU[0];
  for (let i = 0; i < BORU.length; i++) { if (BORU[i].owner === ownerId) { q = BORU[i]; break; } if (BORU[i].till < q.till) q = BORU[i]; }
  q.owner = ownerId; q.x = x; q.z = z; q.till = fp.now + sn * 1000;
}

/** Her pakette: etkilenen birimler işaretlerinden okunur (cr nara, ral boru), sancağın altındakiler yerinden */
export function paket(st) {
  if (!E || !st.units) return;
  eB.fill(0);
  let n = 0;
  if (st.players) for (const pid in st.players) {
    const s = st.players[pid].heroes?.[HERO]?.std;
    if (!s || !(s.until > st.elapsed) || n >= SN) continue;
    const q = SAN[n++]; q.on = true; q.x = lx2x(s.x); q.z = ly2z(s.y); q.r = s.r; q.takim = dost(pid); q.owner = pid;
  }
  for (let i = n; i < SN; i++) SAN[i].on = false;
  for (let j = 0; j < st.units.length; j++) {
    const u = st.units[j]; if (u.id === fp.heroId) continue;
    let b = (u.cr ? 1 : 0) | (u.ral ? 2 : 0);
    for (let i = 0; i < n; i++) { const q = SAN[i], dx = lx2x(u.x) - q.x, dz = ly2z(u.y) - q.z; if (dx * dx + dz * dz <= q.r * q.r && dost(u.o) === q.takim) b |= 4; }
    if (b) etki(u.id, b);
  }
}

function etki(id, b) {
  let bos = -1;
  for (let i = 0; i < ET; i++) { if (eId[i] === id) { eB[i] = b; return; } if (eId[i] < 0 && bos < 0) bos = i; }
  if (bos < 0) return;
  const r = birim(id);
  if (!r || (r.x - fp.p.x) * (r.x - fp.p.x) + (r.z - fp.p.z) * (r.z - fp.p.z) > 70 * 70) return;
  eId[bos] = id; eB[bos] = b; eS[bos] = eH[bos] = eZ[bos] = -1; ED.fill(0, bos * 6, bos * 6 + 6); ED[bos * 6 + 3] = r.yaw + Math.PI; etkiN++;
}

/** Şifa: askerin gözden uzak yanında yükselen altın ışık ve dibinde ısınan toprak. v: şiddet 0..1, sıfırsa söner */
function sifa(i, r, v, uz, e) {
  if (v < 0.03 || uz > SIFA_UZ + (eH[i] >= 0 ? 4 : 0) || r.show === false || (eH[i] < 0 && sifN >= SIFA_N)) { if (eH[i] >= 0) { mat.kill(eH[i]); mat.kill(eZ[i]); eH[i] = eZ[i] = -1; } return; }
  sifN++;
  const atli = r.h > 1.3, k = 1 / Math.max(0.3, uz), ge = atli ? 0.62 : 0.34;
  temizO(); o.x = r.x + (r.x - e.x) * k * ge; o.z = r.z + (r.z - e.z) * k * ge; o.y = yer(o.x, o.z) - 0.05; o.r = atli ? 1.02 : 0.60; o.len = o.size = atli ? 2.9 : 1.95; o.k = v; o.heat = 1; o.life = 60; o.color = 0xffffff; o.seed = (i * 0.6180) % 1;
  if (eH[i] < 0) eH[i] = mat.air('sifa', o); else mat.move(eH[i], o);
  o.x = r.x; o.z = r.z; o.y = yer(r.x, r.z); o.r = atli ? 1.45 : 0.95; o.len = 0;
  if (eZ[i] < 0) eZ[i] = mat.ground('sifa', o); else mat.move(eZ[i], o);
}
function sifaBirak(i) { if (eH[i] >= 0 && mat) { mat.kill(eH[i]); mat.kill(eZ[i]); } eH[i] = eZ[i] = -1; }

function etkiler(dt) {
  sicN = 0; sifN = 0; sicak.t.value = fp.now * 0.001 % 512;
  const SV = sicak.v.value, now = fp.now, e = ctx.camera.position, gece = fp.env.night;
  if (etkiN) for (let i = 0; i < ET; i++) {
    if (eId[i] < 0) continue;
    const d = i * 6, r = birim(eId[i]), b = r ? eB[i] : 0;
    ED[d] += ((b & 1) - ED[d]) * (1 - Math.exp(-(b & 1 ? 9 : 5) * dt)); ED[d + 1] += ((b & 2 ? 1 : 0) - ED[d + 1]) * (1 - Math.exp(-(b & 2 ? 14 : 12) * dt)); ED[d + 2] += ((b & 4 ? 1 : 0) - ED[d + 2]) * (1 - Math.exp(-5 * dt));
    if (!r || (!b && ED[d] < 0.02 && ED[d + 1] < 0.03 && ED[d + 2] < 0.02)) { E.birak(eS[i]); eS[i] = -1; sifaBirak(i); eId[i] = -1; etkiN--; continue; }
    const uz = Math.sqrt((r.x - e.x) * (r.x - e.x) + (r.z - e.z) * (r.z - e.z));
    sifa(i, r, ED[d + 2], uz, e);
    // Gövdenin kendi ışıması: omuzda ve silahta kor (nara) ya da ayaktan omuza tırmanan altın ışık (sancak)
    if ((ED[d] > 0.02 || ED[d + 2] > 0.02) && sicN < SICAK_EN) {
      const q = sicN++ * 4, sif = ED[d + 2] > ED[d];
      SV[q] = r.x; SV[q + 1] = r.z; SV[q + 2] = Math.max(ED[d], ED[d + 2]) * (0.90 + 0.10 * Math.sin(now * 0.011 + i * 1.7)) * (1 - (sif ? 0.38 : 0.12) * gece); SV[q + 3] = (sif ? 2 : 0) + 0.999 * ((now * 0.00055 + i * 0.37) % 1);
    }
    // Nara: kızgın omuzdan kopan kısa kıvılcım ve buğu. Yer iskeletten okunur: atlıda da, koşanda da, kılıç kaldıranda da omuzun kendisidir
    if (ED[d] > 0.3 && uz < 24 && now > ED[d + 4] && mat && r.show !== false && !r.dead) {
      ED[d + 4] = now + 130 * (0.6 + rnd() * 0.8) * (ctx.quality?.tier === 'eco' ? 2.5 : 1) * (1 + uz * 0.05);
      if (ctx.units.neckAt?.(r, boyun)) {
        const s = rnd() < 0.5 ? -1 : 1, cy = Math.cos(r.yaw), sy = Math.sin(r.yaw), x = boyun[0] + cy * 0.13 * s, z = boyun[2] - sy * 0.13 * s, y = boyun[1] - 0.03;
        fxSparks('spark', x, y, z, sy * 0.5 + cy * 0.3 * s, 0.9, cy * 0.5 - sy * 0.3 * s, 2, 0.9);
        if (rnd() < 0.35) { temizO(); o.x = x; o.z = z; o.y = y + 0.02; o.size = o.r = 0.15 + rnd() * 0.08; o.vx = sy * 0.35; o.vz = cy * 0.35; o.vy = 0.55; o.life = 0.55 + rnd() * 0.25; o.heat = 0.55; o.k = 0.30 * ED[d]; o.color = 0x6a5e54; mat.smoke('smoke', o); }
      }
    }
    // Sırttaki flama hedefe uçar
    if (ED[d + 1] > 0.03) {
      if (eS[i] < 0) { eS[i] = E.al(P.flama); if (eS[i] >= 0) { ton(r.owner, tonR); E.boya(eS[i], tonR); } }
      let yon = r.yaw + Math.PI;
      for (let k = 0; k < BORU.length; k++) if (BORU[k].owner === r.owner && BORU[k].till > now) { const dx = BORU[k].x - r.x, dz = BORU[k].z - r.z; if (dx * dx + dz * dz > 1) yon = Math.atan2(dx, dz); }
      let f = yon - ED[d + 3]; while (f > Math.PI) f -= 6.28318; while (f < -Math.PI) f += 6.28318;
      ED[d + 3] += f * (1 - Math.exp(-8 * dt));
      const v = ED[d + 1], sy = Math.sin(r.yaw), cy = Math.cos(r.yaw), bs = 0.60 + Math.min(0.66, uz * 0.020);
      K.x = r.x + sy * 0.15; K.z = r.z + cy * 0.15; K.y = r.y + r.h * 0.38 - (1 - v) * 0.5; K.yaw = ED[d + 3]; K.pitch = -0.10 + 0.05 * Math.sin(now * 0.012 + i) * Math.min(1, r.speed || 0); K.roll = 0.05 * Math.sin(now * 0.009 + i * 2); K.sx = K.sz = Math.max(0.001, bs * v); K.sy = Math.max(0.001, bs * (0.3 + 0.7 * v)); K.isi = 0.35;
      E.yaz(eS[i]);
    } else if (eS[i] >= 0) { E.birak(eS[i]); eS[i] = -1; }
  }
  sicak.n.value = sicN;
}

/** Sancağın çevresindeki flamalar: dıştan dışa sırayla dikilir. Kimlikler `yaz`a (Int32Array) yazılır */
export function kaziklar(x, z, r, renk, sn, sessiz, cikti) {
  if (!E) return 0;
  for (let k = 0; k < KAZ; k++) {
    const g = (k + 0.5) / KAZ * 6.28318 + 0.2; temizO();
    o.x = x + Math.sin(g) * r; o.z = z + Math.cos(g) * r; o.y = yer(o.x, o.z) - 0.10; o.fx = 0.865; o.fz = 0.503; o.size = 0.82; o.life = sn; o.delay = sessiz ? 0 : 0.10 + k * 0.028; o.heat = 0.5; o.seed = rnd();
    const id = E.kazik(o); E.boyaId(id, renk); cikti[k] = id;
  }
  return KAZ;
}

// ---------------------------------------------------------------- kare

export function guncelle() {
  if (!E || !mat) return;
  const dt = Math.min(0.05, fp.dt);
  ton(store.myPlayerId, tonR);
  hatlar(dt); muhurler(dt); etkiler(dt);
}

export function temizle() {
  for (let i = 0; i < HAT; i++) if (HATLAR[i].tur && E && mat) hatBirak(HATLAR[i]);
  for (let i = 0; i < MU; i++) { if (mS[i] >= 0 && E) E.birak(mS[i]); mS[i] = -1; mId[i] = -1; mG[i] = 0; }
  for (let i = 0; i < ET; i++) { if (eS[i] >= 0 && E) E.birak(eS[i]); eS[i] = -1; sifaBirak(i); eId[i] = -1; }
  for (let i = 0; i < BORU.length; i++) { BORU[i].owner = null; BORU[i].till = 0; }
  etkiN = 0; sicN = 0; sicak.n.value = 0; enAz = 0;
}

export const durum = () => { let h = 0, m = 0; for (let i = 0; i < HAT; i++) h += HATLAR[i].tur ? 1 : 0; for (let i = 0; i < MU; i++) m += mId[i] >= 0 ? 1 : 0; return { hat: h, muhur: m, etki: etkiN }; };
