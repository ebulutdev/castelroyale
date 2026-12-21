// Baş Komutan — her oyuncunun tek, eşsiz ağır süvari kahramanı.
// • Ana Kaleden doğar; ölürse kale seviyesine göre kısalan sürenin sonunda yine Ana Kaleden yeniden doğar.
// • Taban gücü Atlı'nın (knight) 3 katı can ve hasar; Ana Kale her seviye atladıkça daha da güçlenir.
// • Ordu sınırına sayılmaz, yemek tüketmez (iaşe 0); öldürene büyük ödül verir.
//
// Yeni bir kahraman eklemek için bu dosyayı örnek alıp server/heroes/ altına koy ve index.js içindeki HERO_FILES'a ekle.

module.exports = {
  kind: 'commander',
  label: 'Baş Komutan',
  // Taban birim: hız/menzil/saldırı aralığı buradan miras alınır, can ve hasar power ile çarpılır
  baseKind: 'knight',
  power: 3.0,
  // Kendi değerleri (verilmezse taban birimden gelir)
  stats: {
    speed: 88,        // Atlı (96) kadar çevik değil: ağır zırhlı at
    radMult: 1.3,     // daha iri gövde (çarpışma yarıçapı)
    rangeAdd: 4,      // uzun mızrak
    aggroAdd: 18,
    atkCd: 0.95,
  },
  // Ana Kale seviyesi başına ek can/hasar çarpanı (Sv.1 = 1.0, Sv.5 = 1.8)
  perCastleLevel: 0.20,
  // Yeniden doğma süresi (sn): Sv.1 45 sn → her kale seviyesi 6 sn kısaltır (Sv.5 21 sn)
  respawn: { baseSec: 45, perLevelSec: -6, minSec: 15 },
  // Bölük: 0 = bölüksüz (oyuncu dilerse I-III bölüğe atar)
  squad: 0,
  // İaşe ve ordu sınırı
  upkeep: 0,
  countsTowardArmy: false,
  // Öldürene ödül
  bounty: { gold: 60, food: 30, score: 80 },
};
