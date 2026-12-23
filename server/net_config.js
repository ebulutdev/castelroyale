// Ağ ve tik ayarları (AGENTS_CONTRACT.md → NetworkTickConfig). blitz.js ve snapshot.js buradan okur.
module.exports = {
  tickMs: 100,                // simülasyon adımı
  calmBroadcastTicks: 3,      // savaş yokken kaç tikte bir yayın
  combatBroadcastTicks: 1,    // savaşta kaç tikte bir yayın
};
