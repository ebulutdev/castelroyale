// Baş kopması: yalnız görüntüdür, hasarı ve sonucu değiştirmez. Kararı sunucu verir ki bütün oyuncular aynı sahneyi görsün.
//   death olayında ve komutan gözü yanıtının hits[] kaydında cut: 'head'
// Kural: yalnız piyade; yalnız savuran darbe (biçiş, hücum, karşı saldırı). Ok, saplama, kule, kış ve hafif vuruşta olmaz.
const FOOT = new Set(['soldier', 'archer', 'paladin']);
const CHANCE = { sweep: 0.16, strong: 0.28 };      // savuruş · ağır biçiş, karşı saldırı, atlı hücumu

/** Rastgelelik birim kimliğinden gelir: maçın kendi rastgele sayı akışına dokunmaz, aynı ölüm hep aynı sonucu verir */
function roll(id) {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** blow: 'sweep' | 'strong' | '' */
const beheads = (target, blow) => FOOT.has(target?.kind) && target.hp <= 0 && roll(target.id) < (CHANCE[blow] || 0);

module.exports = { beheads, CHANCE, FOOT };
