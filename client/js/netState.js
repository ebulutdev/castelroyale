// Sunucudan gelen maç paketini (continent:state) store'a işler. Paket biçimi server/snapshot.js'in başındadır:
// tam paket bütün durumu, fark paketi yalnız bir öncekine göre değişenleri taşır. İkisi de aynı TAM duruma (S) açılır.
//
// Birim, yapı ve oyuncu nesneleri paketler arasında kimliğini korur ve yerinde güncellenir; dizi, üyesi değişince yenidir
// (eski diziyi saklayan, silineni onda bulur). Eski değeriyle karşılaştıracak olan değeri kopyalar, nesneyi saklamaz.
import { store } from './store.js';

const SPLIT = 2 ** 26;                  // maske 32 biti aşabilir: iki parçada okunur
const unitById = new Map(), structById = new Map();
const upg = [];                         // yükseltmesi sürenler: { s, ug } (ug[1] ve ugEnd her pakette tazelenir)
const NONE = [];
let S = null, unitKeys = null, structKeys = null, line = null, askedAt = 0;
let players = {};                       // asıllar: main.js (slotUpdated) store.players kabına kendi nesnesini koyabilir

/** Kalan süre: sunucudaki hesabın aynısı (snapshot.js → upgLeft) */
const left = (until, elapsed) => Math.max(0, Math.round((until - elapsed) * 10) / 10 + 0);

/** Alanı düşen nesnenin yenisi: delete nesneyi yavaş sözlüğe çevirir */
function without(o, key) {
  const n = {};
  for (const k in o) if (k !== key) n[k] = o[k];
  return n;
}

function track(s) {
  const ug = s.ug;
  for (let i = 0; i < upg.length; i++) if (upg[i].s.id === s.id) { if (ug) { upg[i].s = s; upg[i].ug = ug; } else upg.splice(i, 1); return; }
  if (ug) upg.push({ s, ug });
}

/** a: [id, maske, değer…] dizisini nesnelere uygula; bilinmeyen kimlik listenin sonuna eklenir */
function patch(a, keys, byId, list) {
  for (let i = 0; i < a.length;) {
    const id = a[i++], mask = a[i++];
    let o = byId.get(id), swap = false;
    if (!o) { byId.set(id, (o = { id })); list.push(o); }
    const was = o;
    for (let part = 0, bits = mask % SPLIT; part < 2; part++, bits = Math.floor(mask / SPLIT)) {
      for (let k = part * 26; bits; k++, bits >>= 1) {
        if (!(bits & 1)) continue;
        const v = a[i++];
        if (v === null) { o = without(o, keys[k]); if (keys[k] === 'ug') o = without(o, 'ugEnd'); swap = true; }
        else o[keys[k]] = v;
        if (keys[k] === 'ug') { track(o); swap = true; }
      }
    }
    if (swap && o !== was) {
      byId.set(id, o);
      list[list.indexOf(was)] = o;
      for (let j = 0; j < upg.length; j++) if (upg[j].s === was) upg[j].s = o;
    }
  }
}

function drop(ids, byId) {
  for (let i = 0; i < ids.length; i++) {
    const o = byId.get(ids[i]);
    byId.delete(ids[i]);
    for (let j = 0; o && j < upg.length; j++) if (upg[j].s === o) { upg.splice(j, 1); break; }
  }
}
const kept = (list, byId) => list.filter((o) => byId.get(o.id) === o);

function openFull(st) {
  S = {
    ...st, contestedZones: st.contestedZones || [], structures: st.structures || [], units: st.units || [],
    wolfDens: st.wolfDens || [], alliances: st.alliances || [], allianceProposals: st.allianceProposals || [], players: {},
  };
  delete S.full; delete S.uk; delete S.sk;
  unitKeys = st.uk; structKeys = st.sk;
  players = st.players || {};
  unitById.clear(); structById.clear(); upg.length = 0;
  for (const u of S.units) unitById.set(u.id, u);
  for (const s of S.structures) { structById.set(s.id, s); if (s.ug) track(s); }
}

/** Fark paketini S'ye uygula. false = sonuç sunucununkini tutmuyor */
function applyDelta(st) {
  S.seq = st.seq; S.srvTs = st.srvTs; S.dtMs = st.dtMs;
  for (const k in st) if (k in S && k !== 'events') S[k] = st[k];   // kısa adlı fark alanları (u, s, p…) S'de yoktur

  if (st.ur) { drop(st.ur, unitById); S.units = kept(S.units, unitById); }
  if (st.u) {
    if (unitById.size < st.nu) S.units = S.units.slice();      // yeni birim var: dizi de yenilenir
    patch(st.u, unitKeys, unitById, S.units);
  }

  if (st.sr) drop(st.sr, structById);
  if (st.sr || st.sa) S.structures = st.sr ? kept(S.structures, structById) : S.structures.slice();
  if (st.s) patch(st.s, structKeys, structById, S.structures);
  if (st.sa) for (let i = 0; i < st.sa.length; i += 2) {
    const s = st.sa[i + 1];
    S.structures.splice(st.sa[i], 0, s);
    structById.set(s.id, s);
    if (s.ug) track(s);
  }

  if (st.pr) for (const id of st.pr) delete players[id];
  if (st.p) for (const id in st.p) {
    const p = players[id] || (players[id] = {}), d = st.p[id];
    for (const k in d) p[k] = d[k];
  }
  if (st.nd !== undefined || st.wd) S.wolfDens = S.wolfDens.slice(0, st.nd ?? S.wolfDens.length);
  if (st.wd) for (let i = 0; i < st.wd.length; i += 2) S.wolfDens[st.wd[i]] = st.wd[i + 1];
  return S.units.length === st.nu && unitById.size === st.nu && S.structures.length === st.ns && structById.size === st.ns;
}

/** Tam paket isteğinin gideceği soket (receiveState'e de verilebilir) */
export function bindSocket(socket) { line = socket; }

/** Taban kaçtı ya da durum tutmadı: tam paket iste (gelene kadar ekrandaki son durum kalır) */
function resync(socket) {
  S = null;
  const now = performance.now();
  if (!socket || now - askedAt < 500) return;
  askedAt = now;
  socket.emit('continent:resync');
}

/** Paketi çöz ve store'a yaz. Dönen: tam durum (bütün alanlar dolu) ya da başka maça aitse / tabanı eksikse null. */
export function receiveState(st, socket = line) {
  if (st.continentId !== store.continentId) return null;
  if (st.base === undefined) openFull(st);
  else if (!S || S.continentId !== st.continentId || S.seq !== st.base) {
    if (S && S.continentId === st.continentId && st.seq <= S.seq) return null;   // yinelenen eski paket
    resync(socket);
    return null;
  } else if (!applyDelta(st)) { resync(socket); return null; }

  S.events = st.events || NONE;
  // Oyuncu kabı her pakette asıllarıyla tazelenir: aradaki olaylar kabı değiştirmiş olabilir
  for (const id in S.players) if (!players[id]) delete S.players[id];
  for (const id in players) if (S.players[id] !== players[id]) S.players[id] = players[id];

  store.lastSrvTs = st.srvTs || Date.now();
  store.lastDtMs = st.dtMs || 300;
  store.status = S.status; store.elapsed = S.elapsed; store.timeLeft = S.timeLeft; store.peaceLeft = S.peaceLeft;
  store.season = S.season; store.seasonProgress = S.seasonProgress; store.lakesFrozen = S.lakesFrozen;
  store.stormRing = S.stormRing; store.leaderId = S.leaderId; store.slots = S.slots;
  store.zoneOwners = S.zoneOwners; store.contestedZones = S.contestedZones; store.gates = S.gates;
  store.players = S.players; store.structures = S.structures;
  store.units = S.units; store.wolfDens = S.wolfDens;
  store.alliances = S.alliances;
  store.finale = !!S.finale;
  store.allianceProposals = S.allianceProposals;
  // Devam eden yükseltmelerin yerel bitiş zamanı (oyun hızına göre gerçek saniye): sayaçlar buna göre akar
  const nowMs = performance.now(), ts = Math.max(0.1, store.timeScale || 1);
  for (let i = 0; i < upg.length; i++) {
    const { s, ug } = upg[i];
    s.ug = ug;                                      // main.js yerel sayacı yazmış olabilir
    ug[1] = left(ug[3], S.elapsed);
    s.ugEnd = nowMs + (ug[1] / ts) * 1000;
  }
  return S;
}
