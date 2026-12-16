// Kule İttifakı — Modüler 12-Dakikalık (720 sn) Blitz Ekonomi Motoru
// • 5 Kademeli (Sv.1..Sv.5) 3B Varlıklarla %100 Uyumlu Gelişim
// • Üçgen Kaynak Harcama Döngüsü:
//     - Altın + Odun  : Ana Kale, Ekonomi Binaları (13/14/16), İzci (15), Savunma Kuleleri (1..6)
//     - Yemek + Odun  : Sınır Karakolu (17) Kolonileşme & Yükseltme (+1 Esnek Genişleme 2x bedelli)
//     - Altın + Yemek : Kışla (11/12) Yükseltmeleri + Canlı Ordu Lojistik İaşesi (Upkeep)

const MAX_BUILDING_LEVEL = 5;
const MAX_ARMY_CAP = 48;

const START_RESOURCES = { gold: 120, food: 100, wood: 120 };

const CASTLE_LEVELS = [
  null,
  { lvl: 1, cost: null,                     dur: 0,  maxZones: 3,  storageCap: 600,  baseRates: { gold: 2.40, food: 2.40, wood: 1.92 }, baseArmy: 18, freeUpkeep: 12, hearthBase: 6  },
  { lvl: 2, cost: { gold: 110, wood: 120 }, dur: 10, maxZones: 5,  storageCap: 1000, baseRates: { gold: 3.00, food: 3.00, wood: 2.40 }, baseArmy: 24, freeUpkeep: 15, hearthBase: 8  },
  { lvl: 3, cost: { gold: 220, wood: 240 }, dur: 14, maxZones: 7,  storageCap: 1500, baseRates: { gold: 3.60, food: 3.60, wood: 2.88 }, baseArmy: 31, freeUpkeep: 18, hearthBase: 11 },
  { lvl: 4, cost: { gold: 360, wood: 390 }, dur: 18, maxZones: 9,  storageCap: 2200, baseRates: { gold: 4.20, food: 4.20, wood: 3.36 }, baseArmy: 38, freeUpkeep: 22, hearthBase: 14 },
  { lvl: 5, cost: { gold: 540, wood: 580 }, dur: 22, maxZones: 12, storageCap: 3000, baseRates: { gold: 4.80, food: 4.80, wood: 3.84 }, baseArmy: 44, freeUpkeep: 26, hearthBase: 18 },
];

const ECON_BUILDINGS = {
  buildCost: { gold: 35, wood: 35 },
  upgradeCost: [
    null, null,
    { gold: 55,  wood: 60,  dur: 6  },
    { gold: 90,  wood: 95,  dur: 9  },
    { gold: 140, wood: 150, dur: 12 },
    { gold: 210, wood: 220, dur: 15 },
  ],
  rates: {
    13: [0, 2.16, 3.72, 5.64, 8.04, 11.04], // Maden Ocağı (Altın/sn · ×2.4)
    16: [0, 2.16, 3.72, 5.64, 8.04, 11.04], // Oduncu Kampı (Odun/sn · ×2.4)
    14: [0, 2.52, 4.32, 6.48, 9.12, 12.36], // Aşçı Kampı (Yemek/sn · ×2.4)
  },
  cookHearth: [0, 6, 10, 15, 21, 28],
  cookTrainBonusPerBuilding: 0.08,
  cookTrainBonusCap: 0.32,
  sameZoneSecondMult: 0.65,
  biomeMult: 1.30,
};

const SEASON_ECON_MULT = {
  spring: { gold: 1.00, wood: 1.00, food: 1.00 },
  summer: { gold: 1.25, wood: 1.25, food: 1.25 },
  autumn: { gold: 1.05, wood: 1.05, food: 1.05 },
  winter: { gold: 0.95, wood: 0.85, food: 0.65, foodWarm: 0.85 },
};

const UPKEEP_PER_UNIT = {
  soldier: 0.07,
  archer:  0.10,
  knight:  0.14,
  paladin: 0.14,
};

const STARVATION_DEBUFF = 0.88; // Yemek 0 -> asker ölmez, -%12 hız/saldırı Erzak Yorgunluğu

const OUTPOST_CONFIG = {
  maxLevel: 5,
  hp: [0, 520, 680, 860, 1050, 1250],
  arrowDmg: [0, 0, 14, 18, 22, 26], // Sv.2+ kendi bölgesinde savunma oku atar
  arrowRange: 132,
  arrowCd: 1.15,
  localEconBonusPerLvl: 0.05, // +5%/sv o bölgedeki ekonomi binalarına yerel lojistik bonusu
  upgradeCost: [
    null, null,
    { food: 55,  wood: 50  },
    { food: 90,  wood: 85  },
    { food: 140, wood: 130 },
    { food: 210, wood: 195 },
  ],
};

const BARRACKS_ECONOMY = {
  maxLevel: 5,
  upgradeCost: [
    null, null,
    { gold: 60,  food: 55  },
    { gold: 100, food: 95  },
    { gold: 155, food: 150 },
    { gold: 230, food: 220 },
  ],
  statMult: [1, 1.00, 1.035, 1.07, 1.105, 1.14], // En fazla +%14 (kartopu yok)
  armyCapBonus: [0, 2, 3, 3, 4, 5],
  batch: [0, 1, 1, 1, 2, 2],
  trainSec: {
    11: [0, 11.0, 9.7, 8.5, 7.5, 6.6],
    12: [0, 9.2,  8.1, 7.1, 6.3, 5.5],
  },
};

const SCOUT_RANGE_KM = [0, 3.5, 6.0, 9.0, 12.5, 99];

const TOWER_TIER_COSTS = {
  1: { gold: 6,  wood: 10,  reqCastle: 1 }, // Ahşap Duvar
  2: { gold: 12, wood: 18,  reqCastle: 1 }, // Taş Duvar
  3: { gold: 28, wood: 30,  reqCastle: 1 }, // Okçu Kulesi
  4: { gold: 45, wood: 45,  reqCastle: 2 }, // Ateş Kulesi
  5: { gold: 65, wood: 65,  reqCastle: 2 }, // Çifte Kule
  6: { gold: 95, wood: 110, reqCastle: 3 }, // Mancınık
};

function getCastleInfo(castleLvl) {
  const lv = Math.max(1, Math.min(MAX_BUILDING_LEVEL, Math.floor(castleLvl) || 1));
  return CASTLE_LEVELS[lv];
}

function getStorageCap(castleLvl) {
  return getCastleInfo(castleLvl).storageCap;
}

function getMaxZones(castleLvl) {
  return getCastleInfo(castleLvl).maxZones;
}

function getMaxSideBuildingLevel(castleLvl) {
  return Math.min(MAX_BUILDING_LEVEL, (Math.floor(castleLvl) || 1) + 1);
}

/**
 * Sınır Karakolu (17) kurulum bedeli (Yemek + Odun).
 * Mevcut karakol sayısına (k) göre ölçeklenir; kale limitinin +1 üstü (overextension) 2x bedellidir.
 */
function getOutpostBuildCost(existingOutpostCount, ownedZoneCount, castleLvl) {
  const maxZones = getMaxZones(castleLvl);
  const k = Math.max(0, existingOutpostCount);
  const overextended = ownedZoneCount >= maxZones;
  const mult = overextended ? 2 : 1;
  return {
    food: (45 + 30 * k) * mult,
    wood: (40 + 25 * k) * mult,
    overextended,
    hardMaxZones: maxZones + 1,
  };
}

/**
 * Canlı Ordu Lojistik İaşesi (Yemek/sn):
 * Kale seviyesine göre ilk freeUpkeep asker ücretsiz; fazlası sınıfına göre yemek tüketir.
 */
function computeArmyUpkeep(units, castleLvl) {
  const free = getCastleInfo(castleLvl).freeUpkeep;
  if (!units || units.length <= free) return 0;
  // Önce ucuz (kılıçlı) birimler ücretsiz muhafız kontenjanını doldursun
  const sorted = units
    .map((u) => UPKEEP_PER_UNIT[u.kind] ?? 0.08)
    .sort((a, b) => a - b);
  let upkeep = 0;
  for (let i = free; i < sorted.length; i++) upkeep += sorted[i];
  return upkeep;
}

/**
 * Bir oyuncunun Kış Aş Ocağı (Hearth) kapasitesini hesaplar.
 */
function computeHearthCap(p) {
  const base = getCastleInfo(p.castleLvl).hearthBase;
  let cookCount = 0;
  let cookHearth = 0;
  for (const s of p.structures) {
    if (s.hp > 0 && s.code === 14) {
      cookCount++;
      const lv = Math.max(1, Math.min(MAX_BUILDING_LEVEL, s.level || 1));
      cookHearth += ECON_BUILDINGS.cookHearth[lv] || 6;
    }
  }
  return { cookCount, hearthCap: base + cookHearth };
}

/**
 * Bir oyuncunun brüt ve net (iaşe düşülmüş) saniyelik Altın / Yemek / Odun hızını hesaplar.
 * • Aynı bölgede 2. aynı tip ekonomi binası %65 verimle çalışır.
 * • Uzman biyom x1.30, Karakol Sv.1..5 yerel +5%/sv bonusu eklenir.
 */
function computeResourceRates(p, continent, season, playerUnits) {
  const cInfo = getCastleInfo(p.castleLvl);
  const sMult = SEASON_ECON_MULT[season] || SEASON_ECON_MULT.spring;
  const isWinter = season === 'winter';

  let gold = cInfo.baseRates.gold;
  let foodGross = cInfo.baseRates.food;
  let wood = cInfo.baseRates.wood;

  // Bölge bazlı karakol seviyesi (yerel +5%/sv lojistik bonusu)
  const outpostLvlByZone = new Map();
  for (const s of p.structures) {
    if (s.hp > 0 && s.code === 17) {
      outpostLvlByZone.set(s.zoneId, Math.max(1, Math.min(MAX_BUILDING_LEVEL, s.level || 1)));
    }
  }

  // Aynı bölgede aynı tip 2. bina azalan verimi (%65)
  const seenKey = new Map();
  for (const s of p.structures) {
    if (s.hp <= 0) continue;
    if (s.code !== 13 && s.code !== 14 && s.code !== 16) continue;
    const lv = Math.max(1, Math.min(MAX_BUILDING_LEVEL, s.level || 1));
    const baseRate = ECON_BUILDINGS.rates[s.code]?.[lv] || 0;
    const zBiome = continent.zones[s.zoneId]?.biome;
    const key = `${s.zoneId}:${s.code}`;
    const idxInZone = seenKey.get(key) || 0;
    seenKey.set(key, idxInZone + 1);
    const repeatMult = idxInZone === 0 ? 1.0 : ECON_BUILDINGS.sameZoneSecondMult;
    const outpostBonus = 1 + (outpostLvlByZone.get(s.zoneId) || 0) * OUTPOST_CONFIG.localEconBonusPerLvl;

    if (s.code === 13) {
      const bm = zBiome === 'mine' ? ECON_BUILDINGS.biomeMult : 1.0;
      gold += baseRate * bm * repeatMult * outpostBonus;
    } else if (s.code === 16) {
      const bm = zBiome === 'forest' ? ECON_BUILDINGS.biomeMult : 1.0;
      wood += baseRate * bm * repeatMult * outpostBonus;
    } else if (s.code === 14) {
      const bm = (zBiome === 'fertile' || zBiome === 'lake_fish') ? ECON_BUILDINGS.biomeMult : 1.0;
      foodGross += baseRate * bm * repeatMult * outpostBonus;
    }
  }

  const { hearthCap } = computeHearthCap(p);
  const armyCount = playerUnits ? playerUnits.length : (p.army || 0);
  const foodSeasonMult = isWinter
    ? (hearthCap >= armyCount ? sMult.foodWarm : sMult.food)
    : sMult.food;

  const grossGold = gold * sMult.gold;
  const grossWood = wood * sMult.wood;
  const grossFood = foodGross * foodSeasonMult;
  const upkeep = computeArmyUpkeep(playerUnits, p.castleLvl);
  const netFood = grossFood - upkeep;

  return {
    gold: grossGold,
    wood: grossWood,
    foodGross: grossFood,
    foodUpkeep: upkeep,
    food: netFood,
  };
}

/**
 * Bir yapının bir sonraki seviye yükseltme bilgisini döndürür (Maden/Aşçı/Oduncu/Karakol/Kışla/İzci/Kale).
 */
function getStructureUpgradeSpec(st, castleLvl) {
  if (!st) return null;
  const curLv = Math.max(1, st.level || 1);
  const nextLv = curLv + 1;

  if (st.code === 99) {
    if (curLv >= MAX_BUILDING_LEVEL) return null;
    const info = CASTLE_LEVELS[nextLv];
    return { nextLv, gold: info.cost.gold, wood: info.cost.wood, food: 0, dur: info.dur, reqCastle: curLv };
  }

  const capLv = getMaxSideBuildingLevel(castleLvl);
  if (curLv >= MAX_BUILDING_LEVEL) return null;

  if (st.code === 13 || st.code === 14 || st.code === 16) {
    const c = ECON_BUILDINGS.upgradeCost[nextLv];
    const curR = ECON_BUILDINGS.rates[st.code][curLv];
    const nextR = ECON_BUILDINGS.rates[st.code][nextLv];
    return {
      nextLv, gold: c.gold, wood: c.wood, food: 0, dur: c.dur,
      lockedByCastle: nextLv > capLv,
      reqCastle: Math.max(1, nextLv - 1),
      gainText: `+${curR.toFixed(2)}→+${nextR.toFixed(2)}/sn`,
    };
  }
  if (st.code === 17) {
    const c = OUTPOST_CONFIG.upgradeCost[nextLv];
    return {
      nextLv, gold: 0, wood: c.wood, food: c.food, dur: 0,
      lockedByCastle: nextLv > capLv,
      reqCastle: Math.max(1, nextLv - 1),
      gainText: `Ok ${OUTPOST_CONFIG.arrowDmg[nextLv]} · +%${nextLv * 5} verim`,
    };
  }
  if (st.code === 11 || st.code === 12) {
    const c = BARRACKS_ECONOMY.upgradeCost[nextLv];
    return {
      nextLv, gold: c.gold, wood: 0, food: c.food, dur: 0,
      lockedByCastle: nextLv > capLv,
      reqCastle: Math.max(1, nextLv - 1),
      gainText: `Eğitim ${BARRACKS_ECONOMY.trainSec[st.code][nextLv]}s`,
    };
  }
  if (st.code === 15) {
    return {
      nextLv,
      gold: Math.round(28 * nextLv * 1.1),
      wood: Math.round(24 * nextLv * 1.1),
      food: 0, dur: 0,
      lockedByCastle: nextLv > capLv,
      reqCastle: Math.max(1, nextLv - 1),
      gainText: `${SCOUT_RANGE_KM[nextLv]} km görüş`,
    };
  }
  return null;
}

const ECONOMY_CONFIG = {
  MAX_BUILDING_LEVEL,
  MAX_ARMY_CAP,
  START_RESOURCES,
  CASTLE_LEVELS,
  ECON_BUILDINGS,
  SEASON_ECON_MULT,
  UPKEEP_PER_UNIT,
  STARVATION_DEBUFF,
  OUTPOST_CONFIG,
  BARRACKS_ECONOMY,
  SCOUT_RANGE_KM,
  TOWER_TIER_COSTS,
};

module.exports = {
  ECONOMY_CONFIG,
  getCastleInfo,
  getStorageCap,
  getMaxZones,
  getMaxSideBuildingLevel,
  getOutpostBuildCost,
  computeArmyUpkeep,
  computeHearthCap,
  computeResourceRates,
  getStructureUpgradeSpec,
};
