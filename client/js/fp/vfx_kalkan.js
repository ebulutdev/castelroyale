// Komutan gözü — Kalkan Duvarı. Korunan her askerin önüne opak bir kalkan, komutanın önüne üç armalı büyük kalkan dikilir (biçim ve kural kuşbakışındaki
// scene/koruma.js ile aynıdır): içten dışa yayılan dalgayla havaya kalkar ve yere vurur; tehdidin geldiği yöne bakar; yanaşık askerlerinki kenar kenara gelir;
// yürüyen asker kalkanını kaldırıp taşır. Ok saplanır ya da seker, darbede kalkan geri itilir, sarsılır ve ısınır. Kalan süre tunç kenarın ısısından okunur.
// Bitişte dıştan içe sökülüp askerin sırtına toplanır; askeri ölen kalkan devrilir.
//
// vfx.js çağırır: baslat(ctx, mat, esya) · kur(S) · olay(ev) · paket(st) · guncelle() · temizle(). Karede ve olayda bellek ayırmaz.
// 'kalkan' { tur: 'vur' | 'ok' | 'darbe' | 'sok', x, y, z, k, own } yayar: ses (audio.js) ve komutanın kendi kalkanındaki sarsıntı buradan gelir.
import { fp, emit } from './state.js';
import { LX, LY, lx2x, ly2z } from './coords.js';
import { store } from '../store.js';
import { ETKI, kalan } from '../etki.js';
import { HERO, IDS } from './ability_contract.js';
import { P, K, isiKalkan } from './vfx_esya.js';
import { fxSparks, fxShake, fxSlam, fxRumble, fxChips } from './juice.js';

// ---- ayar (m, sn)
const DALGA = 0.20;              // içten dışa yayılma
const KALDIR = 0.085, VUR = 0.15, SOK = 0.32, DEVIR = 0.42;
const PAY = 0.46;                // askerin gövdesinden kalkana
const EN = 1.06, BOY = 0.86;     // asker kalkanının ölçeği: göğse gelir, baş ve omuz açık kalır
const GEN = 0.66;                // bir kalkanın eni (m), ölçekli
const BUYUK = [[0, 2.35, 0.70], [-0.80, 2.05, 0.96], [0.80, 2.05, 0.96]];      // komutanın üç kalkanı: açı, uzaklık, boy. Ortadaki alçaktır: görüşün alt üçte biri
const OK_KAL = 4, OKLAR = 48;
const N = 80, GR = 8, BEK = 40, COL = 26;
const YER_UZAK = 26;             // m: ötesinde dipteki toprak öbeği çizilmez

const T = 0, X = 1, Z = 2, YAW = 3, HY = 4, PUSH = 5, VP = 6, SAL = 7, VS = 8, EG = 9, VE = 10, ISI = 11, TASI = 12, GE = 13, HG = 14, B = 15, Q = 16, OKT = 17, OKY = 18, KX = 19, KZ = 20, SEED = 21, VY = 22, DX = 23, DZ = 24, SIRA = 25;
const WALL = IDS.indexOf('shieldwall');
const BOS = 0, KALK = 1, DIK = 2, SOKUL = 3, DUS = 4;

const F = new Float64Array(N * COL), hal = new Uint8Array(N), tip = new Uint8Array(N), yan = new Uint8Array(N), kim = new Int32Array(N), grup = new Int8Array(N), slot = new Int16Array(N).fill(-1), obek = new Int16Array(N).fill(-1), seri = new Uint16Array(N), vurdu = new Uint8Array(N);
const DUV = Array.from({ length: GR }, () => ({ on: false, unitId: -1, ownerId: null, own: false, foe: false, t0: 0.1, till: 0.1, dur: 0.1, x: 0.1, z: 0.1, yaw: 0.1, r: 0.1, renk: { r: 0.1, g: 0.1, b: 0.1 }, bak: 0.1, sokuldu: false, vurN: 0, vurT: 0.1, belirsiz: false, yeni: 0.1 }));
// Paketteki korunanlar, krallık başına: kaç asker, komutanı kim, duvarı olmadan ne zamandır görülüyor
const GOR = Array.from({ length: GR }, () => ({ owner: null, n: 0, komutan: -1, x: 0.1, z: 0.1, t: 0.1 }));
// Kalkandaki oklar: hangi kalkan, yerel yeri ve duruşu
const oS = new Int16Array(OKLAR).fill(-1), oK = new Int16Array(OKLAR), oD = new Float32Array(OKLAR * 6);
let oBas = 0;
// Yoldaki darbeler
const bK = new Int16Array(BEK).fill(-1), bS = new Uint16Array(BEK), bT = new Float64Array(BEK), bY = new Float64Array(BEK), bO = new Uint8Array(BEK), bekle = new Int32Array(48);
let bekN = 0, canli = 0, enAz = 1;

const near = [], ev = { tur: '', x: 0.1, y: 0.1, z: 0.1, k: 0.1, own: false }, o = { x: 0.1, y: 0.1, z: 0.1, vx: 0.1, vy: 0.1, vz: 0.1, fx: 0.1, fz: 0.1, size: 0.1, r: 0.1, len: 0.1, life: 0.1, delay: 0.1, color: 0, heat: 0.1, glow: 0.1, k: 0.1, seed: 0.1 };
const W = { x: 0.1, z: 0.1, yaw: 0.1, h: 1.1, hiz: 0.1, var: false };
let ctx = null, mat = null, E = null, tonla = null;

const RS = new Int32Array([0x2b7e1516]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }
const sar = (a) => { while (a > Math.PI) a -= 6.283185307; while (a < -Math.PI) a += 6.283185307; return a; };
const yer = (x, z) => (ctx.ground?.height ? ctx.ground.height(x, z) : 0);
const uz = (x, z) => Math.sqrt((x - fp.p.x) * (x - fp.p.x) + (z - fp.p.z) * (z - fp.p.z));
const birim = (id) => (ctx.units && id >= 0 ? ctx.units.get(id) : null);
const toz = () => (fp.env.snow > 0.4 ? 0xe4ebf3 : 0xb8a588);
const dost = (a) => store.players?.[a]?.teamId ?? a;

/** ton(ownerId, çıktı): krallığın kumaş rengi (doğrusal) */
export function baslat(c, m, esya, ton) {
  ctx = c; mat = m; E = esya; tonla = ton;
}

function yay(tur, i, k, own) {
  const f = i * COL;
  ev.tur = tur; ev.x = F[f + X]; ev.z = F[f + Z]; ev.y = yer(ev.x, ev.z) + 0.5; ev.k = k; ev.own = own;
  emit('kalkan', ev);
}

// ---------------------------------------------------------------- kuruluş

function ac() {
  for (let i = 0; i < N; i++) if (hal[i] === BOS) return i;
  return -1;
}

function dik(g, id, t, b, q, gecikme) {
  const i = ac(); if (i < 0) return -1;
  const s = E.al(t ? P.buyuk : P.kalkan); if (s < 0) return -1;
  const f = i * COL;
  F.fill(0, f, f + COL);
  hal[i] = KALK; tip[i] = t; kim[i] = id; grup[i] = g; slot[i] = s; obek[i] = -1; seri[i] = seri[i] % 60000 + 1; vurdu[i] = 0; canli++;
  F[f + T] = fp.now + gecikme * 1000; F[f + YAW] = F[f + HY] = DUV[g].yaw; F[f + B] = b; F[f + Q] = q; F[f + SEED] = rnd(); F[f + GE] = F[f + HG] = 1; F[f + OKT] = 99; F[f + SIRA] = 1;
  E.boya(s, DUV[g].renk);
  return i;
}

function duvar(unitId) {
  for (let g = 0; g < GR; g++) if (DUV[g].on && DUV[g].unitId === unitId) return g;
  return -1;
}

/** Yeni duvar. S: vfx.js gösterimi { unitId, ownerId, own, x, z, fx, fz, r, dur (sn) } */
export function kur(S) {
  if (!E) return;
  let g = duvar(S.unitId);
  if (g < 0) for (let k = 0; k < GR; k++) if (!DUV[k].on) { g = k; break; }
  if (g < 0) return;
  const G = DUV[g], yeni = !G.on;
  G.on = true; G.unitId = S.unitId; G.ownerId = S.ownerId; G.own = S.own; G.foe = dost(S.ownerId) !== dost(store.myPlayerId);
  G.t0 = fp.now; G.dur = S.dur * 1000; G.till = fp.now + G.dur; G.x = S.x; G.z = S.z; G.r = S.r; G.sokuldu = false; G.vurN = 0; G.vurT = 0; G.belirsiz = false; G.yeni = 0;
  if (yeni) G.yaw = Math.atan2(S.fx, S.fz);
  tonla(S.ownerId, G.renk);
  tehdit(G, S.fx, S.fz); G.bak = fp.now;
  // Komutanın kendi üç kalkanı
  let kom = false;
  for (let i = 0; i < N; i++) if (hal[i] && hal[i] !== SOKUL && grup[i] === g) { F[i * COL + ISI] = 0.8; if (tip[i]) kom = true; }
  if (!kom) for (let k = 0; k < 3; k++) { const i = dik(g, S.unitId, 1, BUYUK[k][2] * (S.own ? 1 : 0.92), 0, k ? 0.045 : 0); if (i >= 0) yan[i] = k; }
  // Askerler: yakından uzağa
  const Q3 = ctx.quality, cok = Q3?.min ? 8 : Q3?.tier === 'eco' ? 14 : Q3?.tier === 'balanced' ? 24 : 34;
  if (!ctx.units?.near) return;
  const n = ctx.units.near(S.x, S.z, S.r * LX / LY, near), takim = dost(S.ownerId);
  let k = 0;
  for (let halka = 0; halka < 4 && k < cok; halka++) for (let i = 0; i < n && k < cok; i++) {
    const r = near[i], dx = r.x - S.x, dz = (r.z - S.z) * LY / LX, d = Math.sqrt(dx * dx + dz * dz) / S.r;
    if (d > 1 || Math.min(3, d * 4 | 0) !== halka || r.id === S.unitId || r.kind === 'wolf' || r.kind === 'wolf_alpha' || dost(r.owner) !== takim || uz(r.x, r.z) > 75) continue;
    k++;
    if (varMi(r.id)) continue;
    dik(g, r.id, 0, r.h > 1.3 ? BOY * 1.16 : BOY, d, d * DALGA + rnd() * 0.02);
  }
  hizala();
}

function varMi(id) { for (let i = 0; i < N; i++) if ((hal[i] === KALK || hal[i] === DIK) && kim[i] === id && !tip[i]) return true; return false; }

/** Kalkan çoktan dikili: kalkma, vuruş sesi ve sarsıntı yok */
function dikili(i) {
  if (i < 0) return;
  const f = i * COL; hal[i] = DIK; F[f + T] = fp.now - 2000;
  if (tip[i]) { yeri(kim[i]); F[f + YAW] = F[f + HY] = (DUV[grup[i]].own ? W.yaw : DUV[grup[i]].yaw) + BUYUK[yan[i]][0]; }
}

/** Duvar bizsiz kurulmuş (kuşbakışındayken açıldı, gözden çıkılıp dönüldü ya da uzaktan yaklaşıldı): kalan süresiyle, dikili hâlde kurulur */
function eskiKur(q, ms) {
  let g = -1;
  for (let k = 0; k < GR; k++) if (!DUV[k].on) { g = k; break; }
  if (g < 0) return;
  const G = DUV[g], now = fp.now, tam = (store.config?.heroAbilities?.[HERO]?.[IDS[WALL]]?.dur || 5) * 1000 / (store.timeScale || 1);
  G.on = true; G.unitId = q.komutan; G.ownerId = q.owner; G.own = q.komutan === fp.heroId; G.foe = dost(q.owner) !== dost(store.myPlayerId);
  G.belirsiz = ms <= 0; G.dur = tam; G.t0 = now - 5000; G.yeni = now; G.till = now + (ms > 0 ? ms : tam * 0.5); G.x = q.x; G.z = q.z; G.r = 1; G.sokuldu = false; G.vurN = 0; G.vurT = 0; G.yaw = 0;
  tonla(q.owner, G.renk);
  yeri(q.komutan); tehdit(G, W.var ? Math.sin(W.yaw) : 0, W.var ? Math.cos(W.yaw) : 1); G.bak = now;
  if (q.komutan >= 0 && W.var) for (let k = 0; k < 3; k++) { const i = dik(g, q.komutan, 1, BUYUK[k][2] * (G.own ? 1 : 0.92), 0, 0); if (i >= 0) { yan[i] = k; dikili(i); } }
}

/** Pakette 'sw' işaretli askerleri krallığına göre sayar; duvarı bizde olmayan krallığınkini kurar */
function gor(st) {
  const now = fp.now;
  for (let k = 0; k < GR; k++) GOR[k].n = 0;
  for (let j = 0; j < st.units.length; j++) {
    const u = st.units[j]; if (!u.sw) continue;
    const x = lx2x(u.x), z = ly2z(u.y); if (u.id !== fp.heroId && uz(x, z) > 60) continue;
    let q = null;
    for (let k = 0; k < GR; k++) { if (GOR[k].owner === u.o) { q = GOR[k]; break; } if (!q && GOR[k].owner === null) q = GOR[k]; }
    if (!q) continue;
    if (q.owner !== u.o) { q.owner = u.o; q.t = now; q.komutan = -1; }
    if (!q.n) { q.komutan = -1; q.x = x; q.z = z; }
    q.n++; if (u.hr) { q.komutan = u.id; q.x = x; q.z = z; }
  }
  for (let k = 0; k < GR; k++) {
    const q = GOR[k]; if (q.owner === null) continue;
    let G = null;
    for (let g = 0; g < GR && !G; g++) if (DUV[g].on && DUV[g].ownerId === q.owner) G = DUV[g];
    if (G) { q.t = now; if (G.belirsiz && !G.sokuldu) G.till = q.n ? now + G.dur * 0.5 : Math.min(G.till, now + 120); }
    if (!q.n) { q.owner = null; continue; }
    if (G) continue;
    // Bizim duvarın süresi etki izleyicisinde yazılı; başkasınınki bilinmez: işareti kalkana kadar durur. Bekleme: yeni basılan duvarın olayı paketten sonra işlenir
    const e = ETKI.shieldwall, biz = q.owner === store.myPlayerId && e.on, ms = biz ? kalan(e) / (store.timeScale || 1) * 1000 : 0;
    if (biz ? ms < 400 || (e.sure - kalan(e) < 1 && now - q.t < 350) : now - q.t < 350) continue;
    eskiKur(q, ms);
  }
}

/** Her pakette: korunan ama kalkanı görünmeyen asker kalkanıyla görünür (göze duvarın ortasında girildi ya da asker görüşe yeni girdi) */
export function paket(st) {
  if (!E || !st.units) return;
  gor(st);
  for (let j = 0; j < st.units.length; j++) {
    const u = st.units[j];
    if (!u.sw || u.id === fp.heroId || varMi(u.id)) continue;
    const r = birim(u.id);
    if (!r || uz(r.x, r.z) > 60) continue;
    let g = -1;
    for (let k = 0; k < GR; k++) if (DUV[k].on && DUV[k].ownerId === u.o && !DUV[k].sokuldu) { g = k; break; }
    if (g < 0 || u.id === DUV[g].unitId || fp.now - DUV[g].t0 < 700 || DUV[g].till - fp.now < 300) continue;
    const i = dik(g, u.id, 0, r.h > 1.3 ? BOY * 1.16 : BOY, 1, 0);
    if (i >= 0 && fp.now - DUV[g].yeni < 900) { F[i * COL + YAW] = F[i * COL + HY] = DUV[g].yaw; dikili(i); }
  }
}

/** Yönetilen ya da görünen birimin yeri, bakışı → W */
function yeri(id) {
  if (id === fp.heroId) { const p = fp.p; W.x = p.x; W.z = p.z; W.yaw = p.yaw + Math.PI; W.h = 1.5; W.hiz = Math.sqrt(p.vx * p.vx + p.vz * p.vz); W.var = !p.dead; return; }
  const r = birim(id);
  W.var = !!r;
  if (r) { W.x = r.x; W.z = r.z; W.yaw = r.yaw + Math.PI; W.h = r.h; W.hiz = r.speed || 0; }
}

/** Duvarın ortak yönü: yakındaki düşmanların ağırlıklı ortalaması, yoksa komutanın baktığı yön */
function tehdit(G, fx, fz) {
  const t = dost(G.ownerId), n = ctx.units?.near ? ctx.units.near(G.x, G.z, 18, near) : 0;
  let sx = 0, sz = 0;
  for (let i = 0; i < n; i++) {
    const r = near[i]; if (dost(r.owner) === t) continue;
    const dx = r.x - G.x, dz = r.z - G.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 0.05) continue;
    const w = 1 / (d * (d + 2)); sx += dx * w; sz += dz * w;
  }
  if (G.foe && fp.heroId >= 0) { const dx = fp.p.x - G.x, dz = fp.p.z - G.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 18 && d > 0.1) { sx += dx / (d * (d + 2)); sz += dz / (d * (d + 2)); } }
  if (sx || sz) G.yaw = Math.atan2(sx, sz); else if (fx || fz) G.yaw = Math.atan2(fx, fz);
}

/** Askerin yönü: dibindeki düşman, üstüne yağan ok, duvarın yönü */
function askerYonu(i, G) {
  const f = i * COL, t = dost(G.ownerId), n = ctx.units.near(F[f + X], F[f + Z], 9, near);
  let en = 9, ex = 0, ez = 0;
  for (let j = 0; j < n; j++) {
    const r = near[j]; if (dost(r.owner) === t) continue;
    const dx = r.x - W.x, dz = r.z - W.z, d = Math.sqrt(dx * dx + dz * dz); if (d < en && d > 0.05) { en = d; ex = dx / d; ez = dz / d; }
  }
  const w = en < 9 ? 1.6 / (1 + en * 0.45) : 0, k = fp.now - F[f + OKT] < 1600 && en > 2.4 ? 1.1 : 0;
  const x = ex * w + Math.sin(G.yaw) * 0.75 + Math.sin(F[f + OKY]) * k, z = ez * w + Math.cos(G.yaw) * 0.75 + Math.cos(F[f + OKY]) * k;
  F[f + HY] = Math.atan2(x, z);
}

/** Yanaşık kalkanlar hizalanır ve aralığı kapatacak kadar genişler */
function hizala() {
  for (let i = 0; i < N; i++) { const f = i * COL; F[f + KX] = F[f + KZ] = 0; F[f + HG] = 1; }
  for (let i = 0; i < N; i++) {
    if (!hal[i] || hal[i] > DIK || tip[i]) continue;
    const a = birim(kim[i]); if (!a) continue;
    for (let j = i + 1; j < N; j++) {
      if (!hal[j] || hal[j] > DIK || tip[j] || grup[j] !== grup[i]) continue;
      const b = birim(kim[j]); if (!b) continue;
      const dx = b.x - a.x, dz = b.z - a.z, fi = i * COL, fj = j * COL;
      if (dx * dx + dz * dz > 2.6 || Math.cos(F[fi + HY] - F[fj + HY]) < 0.7) continue;
      const y = F[fi + HY] + sar(F[fj + HY] - F[fi + HY]) * 0.5, s = Math.sin(y), c = Math.cos(y), ileri = dx * s + dz * c, u = dx * c - dz * s, au = Math.abs(u);
      if (au < 0.36 || au > 1.5 || Math.abs(ileri) > 0.7) continue;
      const k = Math.max(-0.24, Math.min(0.24, ileri * 0.5)), en = Math.min(1.42, Math.max(1, au / GEN));
      F[fi + KX] += s * k; F[fi + KZ] += c * k; F[fj + KX] -= s * k; F[fj + KZ] -= c * k;
      if (en > F[fi + HG]) F[fi + HG] = en; if (en > F[fj + HG]) F[fj + HG] = en;
      F[fi + HY] += sar(y - F[fi + HY]) * 0.35; F[fj + HY] += sar(y - F[fj + HY]) * 0.35;
    }
    const f = i * COL, l = Math.sqrt(F[f + KX] * F[f + KX] + F[f + KZ] * F[f + KZ]);
    if (l > 0.3) { F[f + KX] *= 0.3 / l; F[f + KZ] *= 0.3 / l; }
  }
}

// ---------------------------------------------------------------- olaylar

/** 'arrowBlock' { unitId } ve hemen ardından o okun 'proj'u · 'melee' { x0, y0, x1, y1, hv } */
export function olay(e) {
  if (!canli) return;
  if (e.type === 'arrowBlock') { if (bekN < 48) bekle[bekN++] = e.unitId; return; }
  if (e.type === 'proj') { if (bekN) mermi(e); return; }
  if (e.type === 'melee') darbe(e);
}

/** Bu birimin, gelen yöne en çok bakan dikili kalkanı */
function kalkani(id, yon) {
  let en = -2, k = -1;
  for (let i = 0; i < N; i++) {
    if (kim[i] !== id || (hal[i] !== DIK && hal[i] !== KALK)) continue;
    const c = tip[i] ? Math.cos(F[i * COL + YAW] - yon) : 1;
    if (c > en) { en = c; k = i; }
  }
  return k;
}

function siraya(k, yon, ok, sn) {
  for (let j = 0; j < BEK; j++) if (bK[j] < 0) { bK[j] = k; bS[j] = seri[k]; bT[j] = fp.now + sn * 1000; bY[j] = yon; bO[j] = ok; return; }
}

function mermi(e) {
  const x = lx2x(e.x1), z = ly2z(e.y1), dx = lx2x(e.x0) - x, dz = ly2z(e.y0) - z;
  for (let j = 0; j < bekN; j++) {
    const id = bekle[j];
    yeri(id);
    if (!W.var || Math.abs(W.x - x) > 2.2 || Math.abs(W.z - z) > 2.2) continue;
    bekle[j] = bekle[--bekN];
    const yon = Math.atan2(dx, dz), k = kalkani(id, yon);
    if (k >= 0) siraya(k, yon, 1, Math.min(0.8, Math.max(0.16, Math.sqrt(dx * dx + dz * dz) / 23)) - 0.015);      // uçuş süresi juice.js → launch ile aynı
    return;
  }
}

function darbe(e) {
  const x = lx2x(e.x1), z = ly2z(e.y1), yon = Math.atan2(lx2x(e.x0) - x, ly2z(e.y0) - z);
  let en = 0.9, id = -1;
  for (let i = 0; i < N; i++) {
    if (hal[i] !== DIK || (tip[i] && yan[i])) continue;
    yeri(kim[i]); if (!W.var) continue;
    const d = Math.sqrt((W.x - x) * (W.x - x) + (W.z - z) * (W.z - z)); if (d < en) { en = d; id = kim[i]; }
  }
  if (id < 0) return;
  const k = kalkani(id, yon);
  if (k >= 0) siraya(k, yon, e.hv ? 2 : 0, 0);
}

/** Kalkan karşıladı: ok 1, yakın vuruş 0, ağır vuruş 2 */
function karsila(i, yon, ok) {
  const f = i * COL, own = tip[i] === 1 && kim[i] === fp.heroId, g = ok === 2 ? 1.8 : ok ? 0.8 : 1.05, s = Math.sin(F[f + YAW]), c = Math.cos(F[f + YAW]), y = yer(F[f + X], F[f + Z]);
  F[f + VP] -= 2.7 * g; F[f + VE] -= 3.4 * g; F[f + VS] += (rnd() - 0.5) * 7 * g; F[f + ISI] = Math.min(1, F[f + ISI] + 0.45 + 0.35 * g);
  if (ok === 1) { F[f + OKT] = fp.now; F[f + OKY] = yon; }
  const N3 = E.yuz[tip[i]], j = (rnd() * N3.length / 3 | 0) * 3, b = F[f + B], lx = N3[j] * EN * F[f + GE] * (tip[i] ? b : 1), ly = N3[j + 1] * b, lz = N3[j + 2];
  const x = F[f + X] + c * lx + s * (lz + 0.04), z = F[f + Z] - s * lx + c * (lz + 0.04), h = y + ly;
  if (uz(x, z) < 45) fxSparks('steel', x, h, z, s * 0.75, 0.35, c * 0.75, ok === 1 ? 7 : ok ? 16 : 9, ok === 2 ? 5.5 : 4);
  if (ok === 2) fxChips(x, h, z, s, c, 4, 0.035, 1.6);
  if (own) { fxShake(0.10 + 0.14 * g); fxSlam(0.12 * g); fxRumble(0.18 * g, 0.12); }
  yay(ok === 1 ? 'ok' : 'darbe', i, g, own);
  if (ok !== 1) return;
  if (rnd() < 0.66) saplan(i, N3[j], N3[j + 1], N3[j + 2], yon);
  else {
    const a = Math.atan2(s, c) + (rnd() - 0.5) * 1.5, v = 2.2 + rnd() * 1.6;
    o.x = x; o.y = h + 0.05; o.z = z; o.vx = Math.sin(a) * v; o.vz = Math.cos(a) * v; o.vy = 2.6 + rnd() * 1.6; o.size = 1; o.life = 1.7; o.delay = 0; o.heat = 0; o.fx = s; o.fz = c; o.seed = rnd();
    E.ok(o);
  }
}

function saplan(i, lx, ly, lz, yon) {
  let n = 0, eski = -1, bos = -1;
  for (let k = 0; k < OKLAR; k++) { if (oS[k] < 0) { if (bos < 0) bos = k; } else if (oK[k] === i) { n++; if (eski < 0) eski = k; } }
  let k = bos;
  if (n >= OK_KAL || bos < 0) { k = eski >= 0 ? eski : oBas = (oBas + 1) % OKLAR; E.birak(oS[k]); }
  const s = E.al(P.ok); oS[k] = -1;
  if (s < 0) return;
  oS[k] = s; oK[k] = i;
  const q = k * 6, d = Math.max(-0.6, Math.min(0.6, sar(yon - F[i * COL + YAW])));
  oD[q] = lx; oD[q + 1] = ly; oD[q + 2] = lz - 0.03; oD[q + 3] = d + (rnd() - 0.5) * 0.3; oD[q + 4] = 1.30 + (rnd() - 0.5) * 0.35; oD[q + 5] = 0.95 + rnd() * 0.2;
}

function oklariBirak(i) { for (let k = 0; k < OKLAR; k++) if (oS[k] >= 0 && oK[k] === i) { E.birak(oS[k]); oS[k] = -1; } }

// ---------------------------------------------------------------- kare

/** Yere vurdu: toz, kıvılcım, kesek, ağırlık */
function yereVur(i, guc) {
  const f = i * COL, s = Math.sin(F[f + YAW]), c = Math.cos(F[f + YAW]), x = F[f + X], z = F[f + Z], y = yer(x, z), G = DUV[grup[i]], own = tip[i] === 1 && G.own, d = uz(x, z);
  F[f + VE] += 2.6 * guc; F[f + VS] += (rnd() - 0.5) * 3.5 * guc;
  if (own && guc > 0.7) { fxShake(yan[i] ? 0.10 : 0.26); fxSlam(yan[i] ? 0.10 : 0.34); fxRumble(0.35, 0.16); }
  if (guc > 0.7) { yay('vur', i, tip[i] ? 1.5 : 1, own); fxSparks('steel', x, y + 0.05, z, s * 0.4, 0.7, c * 0.4, tip[i] ? 9 : 5, 3.4); }
  if (d > 40 || !mat) return;
  const n = tip[i] ? 4 : d < 14 ? 3 : 1;
  o.fx = s; o.fz = c; o.color = toz(); o.heat = -0.5; o.glow = 0; o.len = 0; o.delay = 0;
  for (let k = 0; k < n; k++) {
    const w = n > 1 ? (k / (n - 1) - 0.5) * 0.7 * F[f + GE] : 0;
    o.x = x + c * w + s * 0.06; o.z = z - s * w + c * 0.06; o.y = y + 0.05; o.vx = s * (0.7 + rnd() * 0.7) + c * w * 2.2; o.vz = c * (0.7 + rnd() * 0.7) - s * w * 2.2; o.vy = 0.25 + rnd() * 0.3;
    o.size = o.r = (own ? 0.42 : 0.62) * (0.8 + rnd() * 0.5) * (0.6 + 0.4 * guc); o.life = 0.42 + rnd() * 0.25; o.k = own ? 0.55 : 0.8; o.seed = rnd();      // kısa ve alçak: duvarı örtmez
    mat.smoke('dust', o);
  }
  if (guc > 0.7 && d < 20) for (let k = tip[i] ? 3 : 2; k > 0; k--) {
    o.x = x + (rnd() - 0.5) * 0.5; o.z = z + (rnd() - 0.5) * 0.3; o.y = y + 0.06; o.vx = s * (0.8 + rnd()) + (rnd() - 0.5) * 1.6; o.vz = c * (0.8 + rnd()) + (rnd() - 0.5) * 1.6; o.vy = 1.3 + rnd() * 1.5; o.size = 0.05 + rnd() * 0.07; o.life = 1.2 + rnd() * 0.6; o.heat = 0; o.seed = rnd();
    E.tas(o);
  }
}

function kapan(i) {
  oklariBirak(i); E.birak(slot[i]); E.birak(obek[i]);
  slot[i] = obek[i] = -1; hal[i] = BOS; canli--;
}

/** Yay: kök x, hız v; dt sabitlenir */
function yayla(f, x, v, k, c, dt) { F[f + v] += (-k * F[f + x] - c * F[f + v]) * dt; F[f + x] += F[f + v] * dt; }

export function guncelle() {
  if (!canli || !E) { bekN = 0; return; }
  const now = fp.now, dt = Math.min(0.033, fp.dt), hizala_ = now > enAz;
  for (let j = 0; j < BEK; j++) if (bK[j] >= 0 && now >= bT[j]) { const i = bK[j]; bK[j] = -1; if (seri[i] === bS[j] && (hal[i] === DIK || hal[i] === KALK)) karsila(i, bY[j], bO[j]); }
  bekN = 0;                                                  // eşi gelmeyen ok bildirimi bu karede biter
  for (let g = 0; g < GR; g++) {
    const G = DUV[g]; if (!G.on) continue;
    yeri(G.unitId);
    if (W.var) { G.x = W.x; G.z = W.z; }
    if (now - G.bak > 350 && !G.sokuldu) { G.bak = now; tehdit(G, W.var ? Math.sin(W.yaw) : 0, W.var ? Math.cos(W.yaw) : 0); }
    if (!G.sokuldu && now >= G.till - 120) {                 // bitti: dıştan içe sökülür
      G.sokuldu = true;
      for (let i = 0; i < N; i++) if (grup[i] === g && (hal[i] === DIK || hal[i] === KALK)) { hal[i] = SOKUL; F[i * COL + T] = now + (1 - F[i * COL + Q]) * 160 * (tip[i] ? 1.3 : 1); }
      ev.tur = 'sok'; ev.x = G.x; ev.z = G.z; ev.y = yer(G.x, G.z) + 0.6; ev.k = 1; ev.own = G.own; emit('kalkan', ev);
    }
    let var_ = false;
    for (let i = 0; i < N && !var_; i++) var_ = hal[i] > 0 && grup[i] === g;
    if (!var_) G.on = false;
  }
  for (let i = 0; i < N; i++) if (hal[i]) kare(i, now, dt, hizala_);
  if (hizala_) { enAz = now + 300; hizala(); }
  for (let k = 0; k < OKLAR; k++) {
    if (oS[k] < 0) continue;
    const q = k * 6;
    K.x = oD[q]; K.y = oD[q + 1]; K.z = oD[q + 2]; K.yaw = oD[q + 3]; K.pitch = oD[q + 4]; K.roll = 0; K.sx = K.sy = K.sz = oD[q + 5]; K.isi = 0;
    E.bagla(oS[k], slot[oK[k]]);
  }
}

function kare(i, now, dt, sec) {
  const f = i * COL, G = DUV[grup[i]], t = (now - F[f + T]) / 1000, b = F[f + B];
  if (hal[i] === KALK && t < 0) return;                      // dalga daha ulaşmadı
  yeri(kim[i]);
  if (!W.var && hal[i] !== DUS && !(tip[i] && kim[i] === fp.heroId && !fp.p.dead)) {      // askeri düştü: kalkan sahipsiz devrilir
    if (hal[i] === SOKUL || hal[i] === KALK) { kapan(i); return; }
    hal[i] = DUS; F[f + T] = now; oklariBirak(i); return;
  }
  if (hal[i] === DUS) return dusen(i, t);
  if (sec && !tip[i] && (i + (now / 300 | 0)) % 2 === 0) askerYonu(i, G);

  // Hedef yer ve yön
  let hx, hz;
  if (tip[i]) {
    const A = BUYUK[yan[i]], own = G.own, yol = own ? W.yaw : G.yaw, w = F[f + HY] = yol + A[0] * (own ? 1 : 1.1);
    // Kendi kalkanlarımız bakışı ağırlıkla izler
    const fark = sar(w - F[f + YAW]); F[f + VY] += (fark * 170 - F[f + VY] * 23) * dt; F[f + YAW] += F[f + VY] * dt;
    const uzak = own ? A[1] : A[1] * 0.72; hx = W.x + Math.sin(F[f + YAW]) * uzak; hz = W.z + Math.cos(F[f + YAW]) * uzak;
    if (now < G.t0 + 150) { F[f + YAW] = w; F[f + VY] = 0; }

  } else {
    F[f + YAW] += sar(F[f + HY] - F[f + YAW]) * (1 - Math.exp(-7 * dt));
    const pay = PAY + (W.h > 1.3 ? 0.42 : 0); hx = W.x + Math.sin(F[f + YAW]) * pay + F[f + KX]; hz = W.z + Math.cos(F[f + YAW]) * pay + F[f + KZ];
  }
  if (!F[f + X] && !F[f + Z]) { F[f + X] = hx; F[f + Z] = hz; }
  const dx = hx - F[f + X], dz = hz - F[f + Z], d = Math.sqrt(dx * dx + dz * dz), tasi = F[f + TASI];
  // Yürüyor: kaldırılıp taşınır; durunca yeniden yere vurur
  const git = tip[i] ? d > 0.05 || W.hiz > 0.5 || Math.abs(F[f + VY]) > 0.5 : d > (tasi > 0.3 ? 0.03 : 0.17);
  F[f + TASI] += ((git ? 1 : 0) - tasi) * (1 - Math.exp(-(git ? 12 : 16) * dt));
  if (git || tasi > 0.02 || tip[i]) { const k = 1 - Math.exp(-(tip[i] ? 40 : 15) * dt); F[f + X] += dx * k; F[f + Z] += dz * k; }
  if (hal[i] === DIK && tasi > 0.35 && F[f + TASI] <= 0.35 && !git) { yereVur(i, 0.45); if (obek[i] >= 0) { E.birak(obek[i]); obek[i] = -1; } }
  F[f + GE] += (F[f + HG] - F[f + GE]) * (1 - Math.exp(-9 * dt));
  yayla(f, PUSH, VP, 380, 21, dt); yayla(f, SAL, VS, 230, 11, dt); yayla(f, EG, VE, 260, 13, dt);
  F[f + ISI] *= Math.exp(-5.5 * dt);

  // Duruş
  const ta = F[f + TASI], x = F[f + X], z = F[f + Z], sy = Math.sin(F[f + YAW]), cy = Math.cos(F[f + YAW]), y = yer(x, z), own = tip[i] && G.own;
  let yk = -0.035, eg = -0.11, ol = 1, geri = F[f + PUSH] * 0.55;
  if (hal[i] === KALK) {
    if (t < KALDIR) { const p = t / KALDIR, q = p * (2 - p); ol = 0.30 + 0.70 * q; yk = 0.06 + 0.32 * q; eg = -0.95 + 0.62 * q; geri -= 0.30 * (1 - q); }
    else if (t < VUR) { const p = (t - KALDIR) / (VUR - KALDIR); yk = 0.38 * (1 - p * p) - 0.035 * p; eg = -0.33 + 0.22 * p; }
    else { hal[i] = DIK; yereVur(i, 1); }
  } else if (hal[i] === SOKUL && t > 0) {
    const p = Math.min(1, t / SOK), q = p * p * (3 - 2 * p);
    yk += 0.42 * Math.sin(p * 2.4) * b; eg -= 0.95 * q; ol = 1 - 0.74 * q * q; geri -= (tip[i] ? 1.5 : PAY + 0.22) * q;
    if (p >= 1) { kapan(i); return; }
  }
  // Taşınan kalkan adımla hafifçe sallanır
  const adim = ta * Math.sin(now * 0.011 + F[f + SEED] * 6.28) * (own ? 0.35 : 1);
  K.x = x + sy * geri; K.z = z + cy * geri; K.y = y + yk + ta * (own ? 0.045 : 0.10) + adim * 0.025;
  K.yaw = F[f + YAW] + (F[f + SEED] - 0.5) * (tip[i] ? 0.04 : 0.12); K.pitch = eg + F[f + EG] * 0.5 - ta * 0.10; K.roll = (F[f + SEED] - 0.5) * 0.07 + F[f + SAL] * 0.35 + adim * 0.05;
  const sb = b * ol; K.sy = K.sz = sb; K.sx = (tip[i] ? b * 1.04 : EN * (b / BOY) * F[f + GE]) * ol;
  if (tip[i]) K.sx = Math.max(K.sx, 0.86 * ol);
  isiKalkan(hal[i] === SOKUL ? 0 : (G.till - now) / G.dur, F[f + ISI], G.foe);
  E.yaz(slot[i]);

  // Dipteki ezilmiş toprak
  const istek = hal[i] === DIK && ta < 0.35 && uz(x, z) < YER_UZAK;
  if (istek && obek[i] < 0) { obek[i] = E.al(P.obek); F[f + DX] = x; F[f + DZ] = z; F[f + SIRA] = now; }
  if (obek[i] < 0) return;
  if (!istek) { if (hal[i] !== DIK || ta > 0.6) { E.birak(obek[i]); obek[i] = -1; return; } }
  const yas = Math.min(1, (now - F[f + SIRA]) / 90), en = tip[i] ? b * 0.98 : 0.72 * F[f + GE];
  K.x = F[f + DX]; K.z = F[f + DZ]; K.y = yer(K.x, K.z) - 0.015 - 0.10 * Math.max(0, ta); K.yaw = F[f + YAW] + (F[f + SEED] - 0.5) * 0.5; K.pitch = K.roll = 0; K.sx = en * (0.5 + 0.5 * yas); K.sz = (tip[i] ? 0.46 : 0.42) * (0.5 + 0.5 * yas); K.sy = (tip[i] ? 0.55 : 0.62) * yas; K.isi = 0;
  E.yaz(obek[i]);
}

/** Sahipsiz kalkan öne devrilir, yatar, toprağa gömülür */
function dusen(i, t) {
  const f = i * COL, p = Math.min(1, t / DEVIR), x = F[f + X], z = F[f + Z], b = F[f + B];
  if (t > 2.2) { kapan(i); return; }
  if (p >= 1 && !vurdu[i]) { vurdu[i] = 1; yereVur(i, 0.6); if (obek[i] >= 0) { E.birak(obek[i]); obek[i] = -1; } }
  const sek = t > DEVIR ? Math.exp(-(t - DEVIR) * 9) * Math.abs(Math.sin((t - DEVIR) * 17)) * 0.13 : 0;
  K.x = x; K.z = z; K.y = yer(x, z) + 0.03 - Math.max(0, t - 1.7) * 0.35; K.yaw = F[f + YAW]; K.pitch = -0.11 + 1.60 * p * p - sek; K.roll = (F[f + SEED] - 0.5) * 0.3 * p; K.sy = K.sz = b; K.sx = tip[i] ? b * 1.04 : EN * (b / BOY) * F[f + GE];
  isiKalkan(0, 0, DUV[grup[i]].foe);
  E.yaz(slot[i]);
}

export function temizle() {
  for (let i = 0; i < N; i++) if (hal[i]) kapan(i);
  for (let k = 0; k < OKLAR; k++) { if (oS[k] >= 0 && E) E.birak(oS[k]); oS[k] = -1; }
  for (let g = 0; g < GR; g++) { DUV[g].on = false; GOR[g].owner = null; }
  bK.fill(-1); bekN = 0; canli = 0; enAz = 0;
}

export const durum = () => canli;
