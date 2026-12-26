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
  // Oyuncunun kullandığı yetenekler (davranışlar: abilities.js; sayılar ve kurallar: docs/YETENEK_SOZLESMESI.md §4).
  // İstemciye olduğu gibi gider (config.heroAbilities). Süreler sn; adı M ile biten uzaklıklar yer metresi, ötekiler mantıksal birim.
  //   wind: hazırlık (basıştan vuruşa) · castLock: başka yetenek bu süre başlamaz · instant: hazırlık yalnız görüntüdür, etki hemen işler
  //   unstoppable: hazırlıkta sersemletilemez, itilemez · telegraph: rakibin gördüğü tehlike sınırı ('ring' daire, 'lane' hat)
  //   aim: nişan ister ('dir' yön, 'target' hedef ya da yer); range, rangeM: nişanın menzili · ult: harcadığı ulti puanı
  // Denge:
  //   • warcry: 4,5 sn; etkisindekiler düşman devirdikçe 0,5 sn uzar, en çok 7,5 sn.
  //   • shieldwall: %35 az yakın hasar 5 sn'de ~1,75 sn'lik düşman vuruşunu siler, nara da 4,5-7,5 sn'de 1,4-2,3 sn'lik vuruş kazandırır.
  //     Oku daha çok keser ama yavaşlatır: kule altında tutunmak için, kovalamak için değil. Beklemesi bu yüzden naradan uzun.
  //   • quake: vuruş başına yarmadan az (1,0 / 1,4) ama dört yana; dış halkada %70. Sersemletme uzun, bekleme de uzun. Yapıya %35.
  //   • rally: kısa bir koşu ve bir kez ağır vuruş verir; bekleme en kısa.
  //   • spear: hasarı sabittir, kale seviyesiyle büyümez; nişan alırken yavaş yürünür, sersemletme keser.
  //   • banner: yerinden oynamaz, yıkılmaz; azaltması kalkan duvarıyla çarpılmaz, güçlüsü sayılır.
  //   • doom: beklemesi yok, puanla dolar; 1,1 sn'lik hazırlığı herkes görür. Bir hedef yalnız bir dalgadan darbe yer.
  abilities: {
    warcry: {
      type: 'warcry', label: 'Aslan Narası', desc: 'Yakındaki dostlar 4,5 sn hızlı yürür ve vurur; düşman devirdikçe uzar.',
      cd: 40, wind: 0.2, castLock: 0.35, instant: true, dur: 4.5, killSec: 0.5, durMax: 7.5, radius: 130, atkSpeed: 1.30, moveSpeed: 1.15,
    },
    shieldwall: {
      type: 'shieldwall', label: 'Kalkan Duvarı', desc: 'Yakındaki dostlar 5 sn boyunca daha az hasar alır, okları keser; yavaş yürürler.',
      cd: 45, wind: 0.15, castLock: 0.3, instant: true, dur: 5, radius: 130, dmgTaken: 0.65, arrowTaken: 0.40, moveSpeed: 0.70,
    },
    quake: {
      type: 'quake', label: 'Yer Sarsan Darbe', desc: 'Çevredeki düşmanlara vurur, savurur ve sersemletir; dibindekiler daha ağır yer.',
      cd: 34, wind: 0.35, castLock: 0.55, unstoppable: true, telegraph: 'ring',
      radius: 62, radiusIn: 31.2, dmgMult: 1.0, dmgOut: 0.7, struct: 0.35, knock: 14, stagger: 1.0,   // radius yerde dairedir: 62 / 13,58 = 4,6 m
    },
    rally: {
      type: 'rally', label: 'Hücum Borusu', desc: 'Yakındaki askerlerin gösterdiğin hedefe hücum eder, ilk vuruşları ağır olur.',
      cd: 22, wind: 0.25, castLock: 0.4, instant: true, dur: 5, firstHit: 1.35, radius: 160, aim: 'target', range: 320, width: 10, pick: 30, moveSpeed: 1.20,   // pick: hedefi yakalama payı
    },
    breach: {
      type: 'breach', label: 'Yarma Hücumu', desc: 'Seçtiğin yöne dalar, yolundaki düşmanları savurur.',
      cd: 28, wind: 0.1, castLock: 0.6, instant: true, aim: 'dir', rangeM: 13, speedM: 26, width: 22, dmgMult: 1.4, knock: 16, stagger: 0.7,
    },
    spear: {
      type: 'spear', label: 'Gök Mızrağı', desc: 'Mızrak seçtiğin yöndeki hattı deler, saplandığı yerde patlar.',
      cd: 30, wind: 0.3, castLock: 0.45, aim: 'dir', telegraph: 'lane', rangeM: 20, widthM: 0.9,      // widthM: hattın ortasından iki yana
      dmg: 85, pierce: 0.8, dmgMin: 45, blastM: 2.6, blastDmg: 48, stagger: 0.6, struct: 0.15, holdMax: 4, aimSpeed: 0.5,
    },
    banner: {
      type: 'banner', label: 'Sancak', desc: 'Dikildiği yerde dostlar 10 sn iyileşir ve daha az hasar alır.',
      cd: 60, wind: 0.3, castLock: 0.5, radiusM: 5, dur: 10, heal: 0.02, dmgTaken: 0.85,              // heal: en yüksek canın bu kadarı / sn
    },
    doom: {
      type: 'doom', label: 'Kıyamet Darbesi', desc: 'Yeri yaran üç dalga: ortadakiler en ağırını yer. Savaştıkça dolar.',
      cd: 0, ult: 100, wind: 1.1, castLock: 1.5, unstoppable: true, telegraph: 'ring', brake: 0.15,
      radiiM: [3.5, 7, 10], dmgMults: [2.2, 1.4, 0.8], staggers: [1.6, 1.2, 0.8], struct: 0.8, step: 0.17,
    },
  },
  // Öldürene ödül
  bounty: { gold: 60, food: 30, score: 80 },
};
