// Ağ ve tik ayarları (AGENTS_CONTRACT.md → NetworkTickConfig). blitz.js ve snapshot.js buradan okur.
module.exports = {
  tickMs: 100,                // simülasyon adımı
  calmBroadcastTicks: 3,      // savaş yokken kaç tikte bir yayın
  combatBroadcastTicks: 1,    // savaşta, harekette ya da biri komutan sürerken kaç tikte bir yayın
  delta: true,                // fark paketi (biçimi snapshot.js'in başında); false = hep tam paket
  maxQueued: 20,              // soketin gönderme kuyruğunda bundan çok paket birikirse yayın atlanır, hat açılınca tam paket gider
  maxRewindMs: 300,           // vuruş tespitinde en çok bu kadar geriye bakılır (control.js → seenAt)
};
