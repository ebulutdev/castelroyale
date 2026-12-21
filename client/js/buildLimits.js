// Bölge başına yapı türü sınırı (sunucudaki BlitzContinent._zoneTypeLimit ile birebir aynı kural):
//  • Ana Kale bölgesi: kamp türü başına maxPerZone + Atlı/Okçu toplam maxBarracksPerZone; kuleler sınırsız.
//  • Karakol bölgesi: her yapı türünden (kışla, hizmet kampı, savunma kulesi) Karakol seviyesi kadar
//    (Sv.1 → 1, Sv.2 → 2 …). Duvarlar (1..2) sınırsız.
import { store } from './store.js';

const TOWER_LABELS = { 3: 'Okçu Kulesi', 4: 'Ateş Kulesi', 5: 'Çift Kule', 6: 'Mancınık' };

function labelOf(code) {
  if (code >= 3 && code <= 6) return store.config?.tiers?.[code]?.label || TOWER_LABELS[code] || 'Kule';
  return store.config?.camps?.[code]?.label || 'Yapı';
}

/** null (sınırsız) ya da { max, have, outpostLv, label, barracksTotal? } */
export function zoneTypeLimit(playerId, zid, code) {
  if (zid === undefined || zid === null || zid < 0) return null;
  const isTower = code >= 3 && code <= 6;
  const isCampType = code >= 11 && code <= 16;
  if (!isTower && !isCampType) return null;
  // Savunma kuleleri Karakol seviyesine bağlı değildir: sahip olunan her bölgeye sınırsız eklenebilir
  if (isTower) return null;
  const mine = (store.structures || []).filter((s) => s.ownerId === playerId && s.zoneId === zid && s.hp > 0);
  const have = mine.filter((s) => s.code === code).length;
  const label = labelOf(code);
  const hasCastle = mine.some((s) => s.code === 99);
  if (!hasCastle) {
    const op = mine.find((s) => s.code === 17);
    if (!op) return null;
    const lv = Math.max(1, Math.min(5, op.level || 1));
    return { max: lv * (store.config?.outpostBuildPerTypePerLvl || 1), have, outpostLv: lv, label };
  }
  if (isTower) return null;
  const lim = { max: store.config?.camps?.[code]?.maxPerZone || 2, have, outpostLv: 0, label };
  if (code === 11 || code === 12) {
    lim.barracksMax = store.config?.maxBarracksPerZone || 2;
    lim.barracksHave = mine.filter((s) => s.code === 11 || s.code === 12).length;
  }
  return lim;
}

/** Sınır doluysa oyuncuya gösterilecek açıklayıcı uyarı; değilse null */
export function zoneLimitMessage(playerId, zid, code) {
  const lim = zoneTypeLimit(playerId, zid, code);
  if (!lim) return null;
  if (lim.barracksMax && lim.barracksHave >= lim.barracksMax) {
    return `Kale bölgesinde en fazla ${lim.barracksMax} kışla (Atlı + Okçu toplam) olabilir. Mevcut kışlayı yükseltebilirsin.`;
  }
  if (lim.have < lim.max) return null;
  if (lim.outpostLv > 0) {
    return lim.outpostLv >= 5
      ? `Sv.5 Karakol bölgesinde en fazla ${lim.max} ${lim.label} olabilir (${lim.have}/${lim.max}). Mevcut yapıları yükseltebilirsin.`
      : `Sv.${lim.outpostLv} Karakol bu bölgede her yapıdan ${lim.max} tane izin verir (${lim.label} ${lim.have}/${lim.max}). Bir tane daha için Karakolu Sv.${lim.outpostLv + 1}${lim.outpostLv + 1 === 2 ? "'ye" : "'e"} yükselt.`;
  }
  return `Bu bölgede en fazla ${lim.max} ${lim.label} olabilir.`;
}

/** Yerleştirme önizlemesinin üstüne sığan kısa etiket (uzun açıklama tıklayınca uyarı olarak gösterilir) */
export function zoneLimitShort(playerId, zid, code) {
  const lim = zoneTypeLimit(playerId, zid, code);
  if (!lim) return null;
  if (lim.barracksMax && lim.barracksHave >= lim.barracksMax) return `Kışla sınırı ${lim.barracksHave}/${lim.barracksMax}`;
  if (lim.have < lim.max) return null;
  if (lim.outpostLv > 0 && lim.outpostLv < 5) return `Sınır ${lim.have}/${lim.max} · Karakolu Sv.${lim.outpostLv + 1} yap`;
  return `Sınır dolu ${lim.have}/${lim.max}`;
}
