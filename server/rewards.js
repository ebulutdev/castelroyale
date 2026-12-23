// Kalıcı ilerleme: günlük görevler, sandık içeriği ve görünüm koleksiyonu.
// Kural: hiçbir ödül maç içi güç vermez; yalnız altın ve görünüm (komutan halkası, unvan).
const crypto = require('crypto');

// ---------------------------------------------------------------- görünümler
// ring  : Baş Komutan'ın ayağının altındaki halka (haritada herkes görür)
// title : sıralama ve maç sonu tablosunda adın yanındaki unvan
const COSMETICS = {
  ring_ember:   { type: 'ring',  label: 'Kor Halka',      rarity: 'wood',   color: '#f97316' },
  ring_frost:   { type: 'ring',  label: 'Buz Halka',      rarity: 'wood',   color: '#7dd3fc' },
  ring_forest:  { type: 'ring',  label: 'Orman Halkası',  rarity: 'silver', color: '#4ade80' },
  ring_violet:  { type: 'ring',  label: 'Alacakaranlık',  rarity: 'silver', color: '#c084fc' },
  ring_blood:   { type: 'ring',  label: 'Kan Yemini',     rarity: 'gold',   color: '#ef4444' },
  ring_sun:     { type: 'ring',  label: 'Güneş Tacı',     rarity: 'gold',   color: '#fde047' },
  title_wolf:   { type: 'title', label: 'Kurt Avcısı',    rarity: 'wood' },
  title_wall:   { type: 'title', label: 'Sur Bekçisi',    rarity: 'wood' },
  title_storm:  { type: 'title', label: 'Fırtına Süvarisi', rarity: 'silver' },
  title_winter: { type: 'title', label: 'Kış Lordu',      rarity: 'silver' },
  title_breaker:{ type: 'title', label: 'Kale Yıkan',     rarity: 'gold' },
  title_vow:    { type: 'title', label: 'Yemin Muhafızı', rarity: 'gold' },
};
const PRICE = { wood: 250, silver: 500, gold: 900 };

const CHESTS = {
  wood:   { gold: [30, 60],   itemChance: 0.35, pool: { wood: 80, silver: 18, gold: 2 } },
  silver: { gold: [60, 110],  itemChance: 0.60, pool: { wood: 45, silver: 45, gold: 10 } },
  gold:   { gold: [120, 200], itemChance: 1.00, pool: { wood: 20, silver: 45, gold: 35 } },
  royal:  { gold: [250, 400], itemChance: 1.00, pool: { wood: 0, silver: 40, gold: 60 } },
};

/** Sandık içeriği. Zaten sahip olunan parça çıkarsa fiyatının beşte biri kadar altına döner. */
function rollChest(rarity, owned, rnd = Math.random) {
  const ch = CHESTS[rarity] || CHESTS.wood;
  let gold = Math.round(ch.gold[0] + rnd() * (ch.gold[1] - ch.gold[0]));
  let item = null, duplicate = false;
  if (rnd() < ch.itemChance) {
    const total = Object.values(ch.pool).reduce((a, b) => a + b, 0);
    let r = rnd() * total, tier = 'wood';
    for (const [k, w] of Object.entries(ch.pool)) { if (w > 0) tier = k; r -= w; if (r < 0) break; }
    const ids = Object.keys(COSMETICS).filter((id) => COSMETICS[id].rarity === tier);
    item = ids[Math.min(ids.length - 1, Math.floor(rnd() * ids.length))];
    if (owned.has(item)) { duplicate = true; gold += Math.round(PRICE[tier] / 5); }
  }
  return { gold, item, duplicate };
}

// ---------------------------------------------------------------- günlük görevler
// stat: maç istatistiği (bkz. match_stats.js) + matches / top3
const QUESTS = {
  kills:     { stat: 'kills',       target: 40, gold: 80, label: '40 düşman askeri devir' },
  charge:    { stat: 'chargeKills', target: 8,  gold: 90, label: 'Atlı hücumuyla 8 düşman devir' },
  wolves:    { stat: 'wolves',      target: 10, gold: 70, label: '10 kurt avla' },
  den:       { stat: 'dens',        target: 1,  gold: 70, label: 'Bir kurt ini yık' },
  zones:     { stat: 'zones',       target: 3,  gold: 80, label: '3 bölge fethet' },
  structs:   { stat: 'structs',     target: 4,  gold: 80, label: '4 düşman yapısı yık' },
  abilities: { stat: 'abilities',   target: 5,  gold: 60, label: 'Komutan yeteneğini 5 kez kullan' },
  matches:   { stat: 'matches',     target: 2,  gold: 60, label: '2 maç tamamla' },
  top3:      { stat: 'top3',        target: 1,  gold: 90, label: 'Bir maçı ilk 3\'te bitir' },
};
const DAILY_COUNT = 3;

/** Oyuncunun o günkü görevleri: gün + anahtar karmasından; aynı gün hep aynı üçlü */
function dailyQuestIds(token, day) {
  return Object.keys(QUESTS)
    .map((id) => ({ id, h: crypto.createHash('sha1').update(`${day}|${token}|${id}`).digest('hex') }))
    .sort((a, b) => (a.h < b.h ? -1 : 1))
    .slice(0, DAILY_COUNT).map((x) => x.id);
}

module.exports = { COSMETICS, PRICE, CHESTS, QUESTS, DAILY_COUNT, rollChest, dailyQuestIds };
