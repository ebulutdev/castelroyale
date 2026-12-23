// Sunucudan gelen maç paketini (continent:state) store'a işler. Paket biçimi server/snapshot.js ile ortaktır.
import { store } from './store.js';

/** Paketi çöz ve store'a yaz. Dönen: tam durum (bütün alanlar dolu) ya da başka maça aitse null. */
export function receiveState(st) {
  if (st.continentId !== store.continentId) return null;
  store.lastSrvTs = st.srvTs || Date.now();
  store.lastDtMs = st.dtMs || 300;
  store.status = st.status; store.elapsed = st.elapsed; store.timeLeft = st.timeLeft; store.peaceLeft = st.peaceLeft;
  store.season = st.season; store.seasonProgress = st.seasonProgress; store.lakesFrozen = st.lakesFrozen;
  store.stormRing = st.stormRing; store.leaderId = st.leaderId; store.slots = st.slots;
  store.zoneOwners = st.zoneOwners; store.contestedZones = st.contestedZones || [];
  store.players = st.players || {}; store.structures = st.structures || [];
  store.units = st.units || []; store.wolfDens = st.wolfDens || [];
  store.alliances = st.alliances || [];
  store.finale = !!st.finale;
  store.allianceProposals = st.allianceProposals || [];
  // Devam eden yükseltmelerin yerel bitiş zamanı (oyun hızına göre gerçek saniye): sayaçlar buna göre akar
  const nowMs = performance.now(), ts = Math.max(0.1, store.timeScale || 1);
  for (const s of store.structures) {
    if (s.ug) s.ugEnd = nowMs + (Number(s.ug[1]) / ts) * 1000;
  }
  return st;
}
