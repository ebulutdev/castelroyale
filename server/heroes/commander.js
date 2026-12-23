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
  // Oyuncunun kullandığı yetenekler (davranışlar: abilities.js) — süreler sn, uzaklıklar mantıksal birim.
  // İstemciye olduğu gibi gider (config.heroAbilities). aim: nişan ister ('dir' yön, 'target' hedef ya da yer); range: nişanın menzili.
  // Ölçü warcry ve breach'tir; ötekiler onlara denk tutuldu:
  //   • shieldwall: %35 az yakın hasar 5 sn'de ~1,75 sn'lik düşman vuruşunu siler, nara da 6 sn'de 1,8 sn'lik vuruş kazandırır.
  //     Oku daha çok keser ama yavaşlatır: kule altında tutunmak için, kovalamak için değil. Beklemesi bu yüzden naradan uzun.
  //   • quake: vuruş başına yarmadan az (1,0 / 1,4) ama dört yana; sersemletme uzun, bekleme de uzun. Yapıya %35.
  //   • rally: hasarı yok, kısa bir koşu verir; bekleme en kısa. Ordu zaten emir alabildiği için gücü zamanlamasındadır.
  abilities: {
    warcry: {
      type: 'warcry', label: 'Savaş Narası', desc: 'Yakındaki dostlar 6 sn boyunca daha hızlı yürür ve vurur.',
      cd: 40, dur: 6, radius: 130, atkSpeed: 1.30, moveSpeed: 1.15,
    },
    shieldwall: {
      type: 'shieldwall', label: 'Kalkan Duvarı', desc: 'Yakındaki dostlar 5 sn boyunca daha az hasar alır, okları keser; yavaş yürürler.',
      cd: 45, dur: 5, radius: 130, dmgTaken: 0.65, arrowTaken: 0.40, moveSpeed: 0.70,
    },
    quake: {
      type: 'quake', label: 'Yer Sarsan Darbe', desc: 'Çevredeki düşmanlara vurur, savurur ve kısa süre sersemletir.',
      cd: 34, radius: 62, dmgMult: 1.0, structMult: 0.35, knock: 14, stagger: 1.0,   // radius yerde dairedir: 62 / 13,58 = 4,6 m
    },
    rally: {
      type: 'rally', label: 'Hücum Borusu', desc: 'Yakındaki askerlerin gösterdiğin hedefe hücum eder; hedef yoksa o yöne ilerler.',
      cd: 22, dur: 5, radius: 160, aim: 'target', range: 320, width: 10, pick: 30, moveSpeed: 1.20,   // pick: hedefi yakalama payı
    },
    breach: {
      type: 'breach', label: 'Yarma Hücumu', desc: 'Seçtiğin yöne dalar, yolundaki düşmanları savurur.',
      cd: 28, aim: 'dir', range: 150, speed: 300, width: 22, dmgMult: 1.4, knock: 16, stagger: 0.7,
    },
  },
  // Öldürene ödül
  bounty: { gold: 60, food: 30, score: 80 },
};
