// Kule İttifakı — Modüler Asker Mekaniği, Savaş Matematiği & Akış Fiziği Motoru
// • MECHANICS_CONFIG : Tek doğruluk kaynağı (istemciye config.mechanics olarak iletilir)
// • CombatMath       : Anti-sınıf hasar formülleri + Faz 4 kart uzmanlık modifiers kancası
// • ZoneSovereigntyAI: 4 durumlu Voronoi Bölge Egemenliği (R_bölge ≈ 150) karar motoru
// • SteeringAndCrowd : 12-yuvalı kuşatma halkası, kuyruk teslimiyeti ve fizik-sonrası net hareket denetimi

const MECHANICS_CONFIG = {
  REGION_RADIUS: 150,
  DEFENSIVE_LEASH: 60,
  TRANSIT_CORRIDOR_R: 42,
  TRANSIT_MAX_DETOUR: 48,
  PROVOKED_WINDOW_SEC: 2.0,
  HOME_ALARM_WINDOW_SEC: 5.0,
  ANTI_KITE_SEC: 2.8,
  // Hücum duruşu: yakın dövüşçü düşmana son koşuda bu çarpanla hızlanır (bu mesafenin içinde)
  ASSAULT_SPRINT_MULT: 1.10,
  ASSAULT_SPRINT_DIST: 90,
  // Karma orduda atlı, piyade temas kurduktan bu kadar sonra dalar (tek başına önden gidip erimez)
  CAVALRY_HOLD_SEC: 0.7,
  CAVALRY_HOLD_MAX_SEC: 5,
  // Yetişemediği düşmanı bırakan asker onu bu süre boyunca yeniden kovalamaz (menziline girerse yine vurur)
  KITE_IGNORE_SEC: 4,
  MANUAL_ANTI_KITE_SEC: 5.5,
  MANUAL_KITE_ENGAGE_DIST: 135,
  MANUAL_CHASE_MAX_DIST: 380,
  MANUAL_UNIT_REPATH_SHIFT: 32,
  MANUAL_UNIT_REPATH_CD: 0.6,
  QUEUE_YIELD_DIST: 52,
  QUEUE_YIELD_TICKS: 4,
  MIN_DISP_RATIO: 0.18,
  // Varış histerezisi: yuvaya 3.8 içinde varılır; varmış asker ancak 11'den fazla itilirse yeniden yürür
  // (arada yürümeden, 'idle' kalarak yavaşça yuvasına süzülür -> itiş/geri yürüyüş salınımı yok)
  ARRIVE_R: 3.8,
  RESETTLE_R: 11,
  SETTLE_SPEED: 16,
  // Temas menzili: bu mesafedeki düşman bölge/duruş/intikal kuralından bağımsız her zaman karşılık görür
  CONTACT_PAD: 12,
  // Saldırıya uğrayan asker (provoke) bölge sınırına bakmadan bu yarıçapta karşılık verir
  RETALIATE_R: 120,
  // Hedef yapışkanlığı: mevcut hedef yeni adaydan bu oranda daha kötü olmadıkça değiştirilmez
  TARGET_STICKY: 0.72,
  // Aynı hedefe yığılan yakın dövüşçü başına skor cezası (birim)
  CROWD_PENALTY: 14,
  // İntikal yolundaki birlik, aynı emirdeki dost çatışmadaysa bu yarıçaptaki düşmana yardıma koşar
  ASSIST_R: 150,

  ARMY_CAP_BY_CASTLE: [0, 18, 24, 31, 38, 44],
  BARRACKS_ARMY_BONUS: [0, 4, 6, 9, 12, 16],
  MAX_ARMY_CAP: null, // Üst sınır yok: her kışla ve kışla seviyesi kapasiteyi büyütür

  UNIT_RANGES: {
    paladin:    { range: 25, aggro: 78,  rad: 7.6, speed: 46 },
    soldier:    { range: 22, aggro: 82,  rad: 6.5, speed: 56 },
    knight:     { range: 26, aggro: 96,  rad: 8.6, speed: 96 },
    // Okçu: arka sıradan ön hattın üstünden atabilecek en kısa mesafe (72) + küçük pay. Komşu bölgenin içlerini dövemez.
    archer:     { range: 76, aggro: 92,  rad: 6.0, speed: 60 },
    wolf:       { range: 22, aggro: 130, rad: 7.0, speed: 80 },
    wolf_alpha: { range: 24, aggro: 145, rad: 8.4, speed: 84 },
  },

  TOWER_RANGES: {
    // Bir kademe kısaltıldı (−12): önceki 130 / 135 / 142 / 150 / 174
    archer:   118, // code 3
    fire:     123, // code 4
    double:   130, // code 5
    castle:   138, // code 99
    catapult: 162, // code 6
  },

  // Toplanma Sancağı & Satın Alınan Şifa Sancakları: kendi karasında ve Ana Kale bölgesinde yavaş yavaş can dolar (YEŞİL)
  RALLY_HEAL_RADIUS: 85,          // sancak merkezinden mantıksal birim (genişletilmiş şifa alanı)
  RALLY_HEAL_PCT_PER_SEC: 0.016,  // maksimum canın %1.6'sı / sn
  RALLY_HEAL_COMBAT_DELAY: 1.5,   // son hasardan sonra şifa için beklenen süre (sn)

  // Donmuş su (Kışta buz tutmuş göl/nehir) üstünde durmak: yavaş soğuk hasarı (KIRMIZI, düşen bar)
  ICE_COLD_GRACE_SEC: 2.5,        // buzdan geçen birim hemen zarar görmez; 2.5 sn'den uzun kalırsa yavaşça donar
  ICE_COLD_PCT_PER_SEC: 0.007,    // maksimum canın %0.7'si / sn (yavaşlatılmış)
  ICE_COLD_FLOOR_PCT: 0.10,       // soğuk tek başına öldürmez: can en fazla %10'a kadar düşer
};

// Kamp (kışla) seviyesi / kıdem (vetLvl 1..5) dengesi — indeks = vetLvl
const VET_BALANCE = {
  // Kule & Mancınık hasarı, hedefin kamp seviyesi yükseldikçe azalır (Sv.5'te -%32)
  TOWER_DMG_TAKEN: [1, 1.00, 0.92, 0.84, 0.76, 0.68],
  // Mancınık (code 6) kıdemlilere ek olarak daha az hasar verir (Sv.5'te toplam -%46)
  CATAPULT_EXTRA: [1, 1.00, 0.95, 0.90, 0.85, 0.80],
  // Tek bir kule/mancınık vuruşu kıdemli birimin maks canının şu oranını aşamaz (güvenlik sınırı; Sv.2+)
  TOWER_HIT_CAP_PCT: {
    default:  [1, 1, 0.17, 0.15, 0.13, 0.12],
    catapult: [1, 1, 0.26, 0.21, 0.18, 0.16],
  },
  // Okçuların yapılara karşı hasar çarpanı: Sv.1'de -%35, Sv.5'te diğer birliklerle eşit (1.0)
  ARCHER_STRUCT_MULT: [0.65, 0.65, 0.74, 0.83, 0.92, 1.00],
};

// ============================================================================
// 1. CombatMath — Modüler Hasar, Anti-Sınıf & Uzmanlık (modifiers) Kancası
// ============================================================================
const vetIdx = (u) => Math.max(1, Math.min(5, Math.floor(u?.vetLvl || 1)));

const CombatMath = {
  /** Kule/mancınık hasarını hedefin kamp seviyesine (vetLvl) göre dengeler. attacker.kind === 'tower' için. */
  scaleTowerDamage(attacker, target, dmg) {
    const vet = vetIdx(target);
    let m = VET_BALANCE.TOWER_DMG_TAKEN[vet];
    const isCatapult = attacker?.towerCode === 6;
    if (isCatapult) m *= VET_BALANCE.CATAPULT_EXTRA[vet];
    let out = dmg * m;
    if (vet >= 2 && target?.maxHp) {
      const capPct = (isCatapult ? VET_BALANCE.TOWER_HIT_CAP_PCT.catapult : VET_BALANCE.TOWER_HIT_CAP_PCT.default)[vet];
      out = Math.min(out, target.maxHp * capPct);
    }
    return Math.max(1, Math.round(out));
  },

  computeUnitDamage(attacker, target, rawDmg, { isRanged = false, charged = false, targetShield = false, modifiers = null } = {}) {
    let dmg = Number(rawDmg) || 1;
    const ak = attacker?.kind || '';
    const tk = target?.kind || '';

    // Kule & Mancınık atışları: kamp seviyesi yükselmiş birimler daha az hasar yer
    if (ak === 'tower') {
      dmg = CombatMath.scaleTowerDamage(attacker, target, dmg);
      if (isRanged && tk === 'paladin') dmg *= 0.70;
      if (isRanged && tk === 'soldier' && targetShield) dmg *= 0.85;
      if (isRanged && target?.stance === 'defensive') dmg *= 0.85;
      return Math.max(1, Math.round(dmg));
    }

    // Kıdem (vetLvl) ve gelecek kart uzmanlık çarpanı
    if (attacker && attacker.dmgMult && attacker.dmgMult !== 1) dmg *= attacker.dmgMult;
    if (modifiers?.dmgMult) dmg *= modifiers.dmgMult;

    // Anti-sınıf bonusları
    if (ak === 'knight') {
      if (charged) {
        const baseCharge = modifiers?.chargeMult || 1.55;
        dmg *= (tk === 'soldier' ? Math.min(baseCharge, 1.2) : baseCharge);
      }
      if (tk === 'archer') dmg *= 1.35;
    } else if (ak === 'archer') {
      if (tk === 'wolf' || tk === 'wolf_alpha' || tk === 'knight') dmg *= 1.25;
    }

    // Savunma azaltmaları
    if (isRanged) {
      if (tk === 'paladin') dmg *= 0.70;         // Şövalye: -%30 ok/kule hasarı
      if (tk === 'soldier' && targetShield) dmg *= 0.85; // Kılıçlı Kalkan Duvarı: -%15
      if (target?.stance === 'defensive') dmg *= 0.85;   // Mevzi Tut: -%15 menzilli hasar
    }

    if (modifiers?.armorPen && tk === 'paladin') dmg *= (1 + modifiers.armorPen);
    return Math.max(1, Math.round(dmg));
  },

  computeStructDamage(attacker, struct, rawDmg, { modifiers = null } = {}) {
    let dmg = Number(rawDmg) || 1;
    const ak = attacker?.kind || '';
    if (attacker && attacker.dmgMult && attacker.dmgMult !== 1) dmg *= attacker.dmgMult;
    if (modifiers?.structDmgMult) dmg *= modifiers.structDmgMult;
    if (ak === 'paladin') dmg *= 1.35;      // Şövalye: +%35 kuşatma hasarı
    else if (ak === 'archer') dmg *= VET_BALANCE.ARCHER_STRUCT_MULT[vetIdx(attacker)]; // Okçu: Sv.1 -%35 → Sv.5 eşit (1.0)
    return Math.max(1, Math.round(dmg));
  },

  /** Kurt İni kuşatma hasarı (yapılarla aynı eşitleme kuralı) */
  computeDenDamage(attacker, rawDmg) {
    let dmg = Number(rawDmg) || 1;
    const ak = attacker?.kind || '';
    if (attacker && attacker.dmgMult && attacker.dmgMult !== 1) dmg *= attacker.dmgMult;
    if (ak === 'paladin') dmg *= 1.35;
    else if (ak === 'archer') dmg *= VET_BALANCE.ARCHER_STRUCT_MULT[vetIdx(attacker)];
    return Math.max(1, Math.round(dmg));
  },

  computeArmyCap(castleLvl, structures = []) {
    const base = MECHANICS_CONFIG.ARMY_CAP_BY_CASTLE[Math.max(1, Math.min(5, castleLvl || 1))] || 18;
    let bonus = 0;
    for (const st of structures) {
      if (!st || st.hp <= 0) continue;
      if (st.code === 11 || st.code === 12) {
        const lv = Math.max(1, Math.min(5, st.level || 1));
        bonus += MECHANICS_CONFIG.BARRACKS_ARMY_BONUS[lv] || 2;
      }
    }
    return MECHANICS_CONFIG.MAX_ARMY_CAP ? Math.min(MECHANICS_CONFIG.MAX_ARMY_CAP, base + bonus) : (base + bonus);
  },
};

// ============================================================================
// 2. ZoneSovereigntyAI — 4 Durumlu Voronoi Bölge Egemenliği Karar Motoru
// ============================================================================
function getUnitAggroRadius(u, st) {
  if (!st) return 82;
  if (st.ranged || u.kind === 'archer') return st.aggro; // Okçuda aggressive x1.15 YOK!
  return u.stance === 'aggressive' ? Math.round(st.aggro * 1.15) : st.aggro;
}

function isUnitInTransit(u) {
  return Boolean(
    u &&
    u.moveOrder &&
    u.assignedZoneId !== null &&
    u.assignedZoneId !== undefined &&
    u.assignedZoneId >= 0 &&
    u.zoneId !== u.assignedZoneId
  );
}

function isZoneUnderHomeAlarm(u, elapsed, zoneAlarmUntil, zoneOwners) {
  if (!u || !zoneAlarmUntil || !zoneOwners) return false;
  const az = u.assignedZoneId;
  if (az === null || az === undefined || az < 0) return false;
  if (u.teamId && (zoneAlarmUntil.get(`team:${u.teamId}:${az}`) || 0) > elapsed) return true;
  if (zoneOwners[az] !== u.ownerId) return false;
  const until = zoneAlarmUntil.get(`${u.ownerId}:${az}`) || 0;
  return until > elapsed;
}

/**
 * Sınır çizgisi kuralı: asker yalnız atandığı ya da üzerinde durduğu bölgedeki düşmana kendiliğinden saldırır.
 * Çizginin öbür yanındaki düşman görmezden gelinir (elle verilen hedef emri bu kurala takılmaz).
 */
function isInOwnCombatZone(u, other) {
  if (u.zoneId >= 0 && other.zoneId === u.zoneId) return true;
  const az = u.assignedZoneId;
  if (az !== null && az !== undefined && az >= 0) return other.zoneId === az;
  return u.zoneId < 0;
}

/**
 * Sınır ötesi tek istisna: bana ya da bölgemdeki bir hedefe (_hitZone) o an saldıran düşman, yerimden kıpırdamadan
 * menzilimdeyse karşılık görür. Takip / sınır geçişi yoktur.
 */
function canReturnFireAcrossBorder(u, other, st, d, elapsed = 0) {
  if (d > st.range) return false;
  if ((u.provokedUntil || 0) > elapsed && u.lastAttackerId === other.id) return true;
  const hz = other._hitZone;
  return hz !== undefined && hz >= 0 && (hz === u.zoneId || hz === u.assignedZoneId);
}

function canAcquireEnemyUnit(u, other, st, { elapsed, homeAlarm, zoneBattle, zoneOwners, assist = null }) {
  if (!u || !other || !st) return false;
  const d = Math.hypot(other.wx - u.wx, other.wy - u.wy);
  const assignedZid = (u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0)
    ? u.assignedZoneId
    : u.zoneId;
  const inTransit = isUnitInTransit(u);
  const isProvoker = (u.provokedUntil || 0) > elapsed && u.lastAttackerId === other.id;

  // Sınır çizgisi: komşu bölgedeki düşmana kendiliğinden saldırılmaz (yalnız saldırana, menzildeyse karşılık)
  if (!isInOwnCombatZone(u, other)) return canReturnFireAcrossBorder(u, other, st, d, elapsed);

  // Az önce yetişemeyip bıraktığı hızlı düşmanın peşine hemen yeniden düşmez
  if (u._kiteIgnoreId === other.id && (u._kiteIgnoreUntil || 0) > elapsed && d > st.range) return false;

  // Temas: aynı bölgede dibindeki düşman her zaman karşılık görür
  // (Yoldaki okçunun uzun menzili temas sayılmaz; yoksa yol kenarındaki her düşman orduyu emrinden koparır.
  //  Varacağı bölgedeki düşmana ise sınıra gelir gelmez atış açar.)
  if (d <= st.range + MECHANICS_CONFIG.CONTACT_PAD && !(inTransit && st.ranged && other.zoneId !== assignedZid)) return true;

  if (inTransit) {
    if (d <= MECHANICS_CONFIG.TRANSIT_CORRIDOR_R) return true;
    if (isProvoker && d <= MECHANICS_CONFIG.TRANSIT_MAX_DETOUR) return true;
    if (assist && d <= MECHANICS_CONFIG.ASSIST_R && Math.hypot(other.wx - assist.x, other.wy - assist.y) <= MECHANICS_CONFIG.ASSIST_R) return true;
    return false;
  }

  // Menzilli birlik kendi bölgesinde menziline giren düşmana serbestçe atış yapar
  if (st.ranged && d <= st.range) return true;

  // Emirsiz/varmış asker kendisine vuran düşmana karşılık verir (bölge sınırında sessizce ölmez)
  if (isProvoker && d <= Math.max(MECHANICS_CONFIG.RETALIATE_R, st.range)) return true;

  // Bölgede savaş sürüyor: aynı bölgedeki her düşman meşru hedef (boş boş bekleme yok)
  if (zoneBattle) return true;

  if (u.stance === 'defensive') {
    if (homeAlarm) return true;
    const distFromAnchor = Math.hypot(other.wx - u.anchorWx, other.wy - u.anchorWy);
    if (distFromAnchor > MECHANICS_CONFIG.DEFENSIVE_LEASH + st.range) return false;
  }

  const aggroR = getUnitAggroRadius(u, st);
  const isHostileAssignedZone = assignedZid >= 0 && zoneOwners && zoneOwners[assignedZid] !== u.ownerId;
  const effectiveR = (u.stance === 'aggressive' && isHostileAssignedZone && u.zoneId === assignedZid)
    ? Math.max(aggroR, MECHANICS_CONFIG.REGION_RADIUS * 1.35)
    : aggroR;

  return d <= effectiveR;
}

function canChaseEnemyUnit(u, target, st, d, { homeAlarm, zones, elapsed = 0, assist = null } = {}) {
  if (!u || !target || !st) return false;
  const assignedZid = (u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0)
    ? u.assignedZoneId
    : u.zoneId;
  const isManualUnit = u.manualTarget === 'unit' && u.targetUnitId === target.id;
  const kiteLimit = isManualUnit ? MECHANICS_CONFIG.MANUAL_ANTI_KITE_SEC : MECHANICS_CONFIG.ANTI_KITE_SEC;

  if (!st.ranged && (u.chaseNoHitTime || 0) >= kiteLimit) return false;
  // Sınır çizgisinin öbür yanındaki düşman kovalanmaz (yalnız oyuncunun elle seçtiği hedef takip edilir)
  if (!isManualUnit && !isInOwnCombatZone(u, target)) return false;
  // Temas mesafesindeki düşman her durumda takip edilir (bir adım ötedeki rakibe sırtını dönme)
  if (d <= st.range + MECHANICS_CONFIG.CONTACT_PAD) return true;

  if (isManualUnit) {
    // Manuel birim odağı: ilk yaklaşmada (inTransit) silinmez; fakat tüm harita boyu kiting tuzağına düşmez!
    if (Number.isFinite(u.manualOriginWx) && Number.isFinite(u.manualOriginWy)) {
      const kiteDist = Math.hypot(target.wx - u.manualOriginWx, target.wy - u.manualOriginWy);
      if (kiteDist > MECHANICS_CONFIG.MANUAL_CHASE_MAX_DIST) return false;
    }
    if (assignedZid >= 0 && target.zoneId >= 0 && target.zoneId !== assignedZid) {
      const neighbors = zones?.[assignedZid]?.neighbors;
      const isDirectNeighbor = Array.isArray(neighbors) && neighbors.includes(target.zoneId);
      if (!isDirectNeighbor) return false;
    }
    return true;
  }

  const inTransit = isUnitInTransit(u);
  if (inTransit) {
    // Yoldaki birlik kovalamak için rotasındaki (bulunduğu / gittiği) bölgeler dışına sapmaz:
    // sınır ötesindeki devriye tüm orduyu komşu bölgeye çekemez.
    if (assist && d <= MECHANICS_CONFIG.ASSIST_R && Math.hypot(target.wx - assist.x, target.wy - assist.y) <= MECHANICS_CONFIG.ASSIST_R) return true;
    return d <= MECHANICS_CONFIG.TRANSIT_MAX_DETOUR;
  }
  const isProvoker = (u.provokedUntil || 0) > elapsed && u.lastAttackerId === target.id;
  if (isProvoker && d <= Math.max(MECHANICS_CONFIG.RETALIATE_R, st.range)) return true;
  if (u.stance === 'defensive' && !homeAlarm) {
    if (Math.hypot(u.wx - u.anchorWx, u.wy - u.anchorWy) > MECHANICS_CONFIG.DEFENSIVE_LEASH) return false;
  }
  return true;
}

function canAutoTargetStructure(u, st, sp, unitSt, { homeAlarm }) {
  if (!u || !st || !sp || !unitSt) return false;
  if (isUnitInTransit(u)) return false;
  const assignedZid = (u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0)
    ? u.assignedZoneId
    : u.zoneId;
  if (assignedZid < 0 || st.zoneId !== assignedZid) return false;
  if (u.stance === 'defensive' && !homeAlarm) {
    if (Math.hypot(sp.lx - u.anchorWx, sp.ly - u.anchorWy) > MECHANICS_CONFIG.DEFENSIVE_LEASH + unitSt.range) return false;
  }
  return true;
}

function canAutoTargetDen(u, den, unitSt, { homeAlarm }) {
  if (!u || !den || !unitSt) return false;
  if (isUnitInTransit(u)) return false;
  const assignedZid = (u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0)
    ? u.assignedZoneId
    : u.zoneId;
  if (assignedZid < 0 || den.zoneId !== assignedZid) return false;
  if (u.stance === 'defensive' && !homeAlarm) {
    if (Math.hypot(den.denWx - u.anchorWx, den.denWy - u.anchorWy) > MECHANICS_CONFIG.DEFENSIVE_LEASH + unitSt.range) return false;
  }
  return true;
}

function canStepIntoZone(u, nextZoneId) {
  if (!u || u.ownerId === 'wild') return true;
  // Oyuncu emri (yürüme, zorla yürüme, elle hedef) varsa sınır serbest
  if (u.moveOrder || u.forceMove || u.manualTarget) return true;
  if (nextZoneId === u.zoneId) return true;
  // Emirsiz birlik kendi bölgesinden çıkıp başka bölgede savaşmaz; yalnız atandığı bölgeye geri dönebilir
  const assignedZid = u.assignedZoneId;
  return assignedZid !== null && assignedZid !== undefined && assignedZid >= 0 && nextZoneId === assignedZid;
}

function updateAntiKite(u, target, st, targetSt, dt, landedHit, d = Infinity) {
  if (!u || !st || st.ranged) {
    if (u) u.chaseNoHitTime = 0;
    return false;
  }
  if (!target || landedHit) {
    u.chaseNoHitTime = 0;
    u._chaseTargetId = target ? target.id : null;
    return false;
  }
  if (u._chaseTargetId !== target.id) {
    u._chaseTargetId = target.id;
    u.chaseNoHitTime = 0;
    return false;
  }
  const isManualUnit = u.manualTarget === 'unit' && u.targetUnitId === target.id;
  const kiteLimit = isManualUnit ? MECHANICS_CONFIG.MANUAL_ANTI_KITE_SEC : MECHANICS_CONFIG.ANTI_KITE_SEC;
  // Manuel birim odağında uzaktan ilk yaklaşma yürüyüşünde (d > 135) anti-kite sayacı dolmaz!
  if (isManualUnit && d > MECHANICS_CONFIG.MANUAL_KITE_ENGAGE_DIST) {
    return false;
  }
  const mySpd = st.speed || 56;
  const tgtSpd = targetSt?.speed || 56;
  if (tgtSpd > mySpd) u.chaseNoHitTime = (u.chaseNoHitTime || 0) + dt;
  else u.chaseNoHitTime = Math.max(0, (u.chaseNoHitTime || 0) - dt * 0.5);
  return u.chaseNoHitTime >= kiteLimit;
}

/**
 * Stratejik hedef skoru (küçük = iyi). Saf en-yakın yerine:
 *  • Sınıf avantajı: Atlı okçuya, Okçu atlıya/kurda, Şövalye/Kılıçlı atlıya karşı öncelikli
 *  • Bitirici vuruş: canı az kalan düşman (ve okçuda overkill koruması dışarıda yapılır)
 *  • Tehdit: bize/dostumuza vuran düşman öne alınır
 *  • Yığılma cezası: aynı hedefe zaten çok yakın dövüşçü varsa diğer düşmana dağıl (kuşatma/kanat)
 *  • Yapışkanlık: mevcut hedefe bonus (her tik hedef değiştirip titreme yok)
 */
// Çarpan eklenir ya da küçülürse blitz.js → minTargetMult da güncellenir (hedef taraması yetmeyecek adayı ona göre atlar)
function scoreEnemyTarget(u, other, st, d, { load = 0, isCurrent = false, elapsed = 0 } = {}) {
  const ak = u.kind;
  const tk = other.kind;
  let mult = 1;
  if (ak === 'knight') {
    if (tk === 'archer') mult *= 0.55;
    else if (tk === 'paladin') mult *= 1.25;
  } else if (ak === 'archer') {
    if (tk === 'knight' || tk === 'wolf' || tk === 'wolf_alpha') mult *= 0.75;
    else if (tk === 'paladin') mult *= 1.3;
    // Okçu: menzil içindeki hedef yürümeden vurulur -> güçlü tercih
    if (d <= st.range) mult *= 0.6;
  } else if (ak === 'paladin' || ak === 'soldier') {
    if (tk === 'knight') mult *= 0.85;
    if (tk === 'archer' && d > 60) mult *= 1.15; // arkadaki okçu için ön safı delip geçme
  }
  const hpFrac = other.maxHp > 0 ? Math.max(0, other.hp) / other.maxHp : 1;
  mult *= 0.7 + 0.3 * hpFrac;
  if ((other.provokedUntil || 0) > elapsed - 1.5 && other.engagedTargetId) mult *= 0.9; // aktif savaşan düşman
  if (u.lastAttackerId === other.id && (u.provokedUntil || 0) > elapsed) mult *= 0.7;
  let score = (d + 8) * mult;
  if (!st.ranged) score += Math.max(0, load - 2) * MECHANICS_CONFIG.CROWD_PENALTY;
  if (isCurrent) score *= MECHANICS_CONFIG.TARGET_STICKY;
  return score;
}

const ZoneSovereigntyAI = {
  scoreEnemyTarget,
  getUnitAggroRadius,
  isUnitInTransit,
  isZoneUnderHomeAlarm,
  canAcquireEnemyUnit,
  canChaseEnemyUnit,
  canAutoTargetStructure,
  canAutoTargetDen,
  canStepIntoZone,
  updateAntiKite,
};

// ============================================================================
// 3. SteeringAndCrowd — Kuşatma Halkası, Kuyruk Teslimiyeti & Net Hareket Denetimi
// ============================================================================
/** Kalabalıkta yuvasına ulaşamayan asker durduğu yeri yeni mevzi kabul eder (dolu yuvaya sonsuz itiş yok) */
function settleInPlace(u) {
  u.moveOrder = false;
  u.path = null;
  u.pathIdx = 0;
  u._route = null;
  u.stuckTicks = 0;
  u.anchorWx = u.wx; u.anchorWy = u.wy;
  u.targetWx = u.wx; u.targetWy = u.wy;
  u.cmdGroupId = 0;
  u.groupSpeed = 0;
  u.state = 'idle';
}

const SteeringAndCrowd = {
  /**
   * Katı bina / kurt ini merkezi yerine dışındaki 12 açısal kuşatma yuvasından
   * (standoffR = exR + unitRange * 0.78) geçilebilir en yakın yuvayı döndürür.
   */
  computeStandoffSlot(unit, centerX, centerY, exR, unitRange, nav, lakesFrozen, teamId) {
    const standoffR = exR + Math.max(10, unitRange * 0.78);
    const tIdx = nav._teamIdx(teamId);
    const baseIdx = unit.id % 12;
    let best = null;
    let bestScore = Infinity;

    for (let k = 0; k < 12; k++) {
      const idx = (baseIdx + k) % 12;
      const ang = (idx / 12) * Math.PI * 2;
      const sx = centerX + Math.cos(ang) * standoffR;
      const sy = centerY + Math.sin(ang) * standoffR;
      const c = nav.toCell(sx, sy);
      const cost = nav._cellCost(c.idx, tIdx, lakesFrozen, false, false, -1, -1);
      if (cost <= 0) continue;
      // Birime yakın + kendi id yuvasına hafif tercih (tüm ordu aynı noktaya yığılmasın)
      const d = Math.hypot(sx - unit.wx, sy - unit.wy) + (k === 0 ? -6 : 0);
      if (d < bestScore) {
        bestScore = d;
        best = { wx: sx, wy: sy };
      }
    }
    if (best) return best;
    const near = nav.findNearestWalkable(centerX, centerY, lakesFrozen, teamId, 10);
    return { wx: near.wx, wy: near.wy };
  },

  /** Tick başında (tüm hareket, ayrıştırma ve bina itmeleri ÖNCESİ) gerçek pozisyonu kaydet */
  beginMotionTick(unitsMap) {
    for (const u of unitsMap.values()) {
      u._preWx = u.wx;
      u._preWy = u.wy;
    }
  },

  /**
   * Hareket + Separation + _resolveStructurePush TAMAMEN BİTTİKTEN SONRA net yer değiştirmeyi ölçer:
   * • netDisp < speed * dt * 0.18 => Moonwalk engeli: state = 'idle', runTime = 0, stuckTicks++
   * • stuckTicks >= 3 => u.path = null (yeni rota)
   * • Kuyruk Teslimiyeti (Queue Yielding): hedefe 52 birim içindeyken 4 tick ilerleyemeyen arka saf durur
   */
  finalizeMotionTick(unitsMap, unitStatsMap, dt) {
    for (const u of unitsMap.values()) {
      if (u.hp <= 0 || u._preWx === undefined) continue;
      const st = unitStatsMap[u.kind] || unitStatsMap.soldier;
      const netDisp = Math.hypot(u.wx - u._preWx, u.wy - u._preWy);

      if (u.state === 'walk' || u.state === 'run') {
        const minDisp = st.speed * dt * MECHANICS_CONFIG.MIN_DISP_RATIO;
        if (netDisp < minDisp) {
          u.state = 'idle';
          u.runTime = 0;
          u.stuckTicks = (u.stuckTicks || 0) + 1;
          if (u.stuckTicks >= 3) {
            u.path = null;
            u.pathIdx = 0;
          }
          // Kuyruk Teslimiyeti: Hedefe 52 birimden yakınken kalabalıkta takılan arka sıra itmeyi bırakır
          // (Manuel yapı/in odağında yakın dövüşçü sıkıştığında stuckTicks >= 3 ile Body-Block Valfi devreye gireceği için teslim olmaz!)
          const isManualSiege = u.manualTarget === 'struct' || u.manualTarget === 'den';
          if (!isManualSiege && u.ownerId !== 'wild' && u.moveOrder && u.stuckTicks >= MECHANICS_CONFIG.QUEUE_YIELD_TICKS) {
            const dGoal = Math.hypot((u.targetWx || u.wx) - u.wx, (u.targetWy || u.wy) - u.wy);
            if (dGoal <= MECHANICS_CONFIG.QUEUE_YIELD_DIST) settleInPlace(u);
          }
        } else {
          u.stuckTicks = 0;
          if (u.kind === 'knight' && u.state === 'run') {
            u.runTime = Math.min(3, (u.runTime || 0) + dt);
          }
        }
        // 1-saniyelik salınım (oscillation) kilidi: kalabalıkta sağa-sola titreyip net <4 birim ilerleyeni yakala!
        u._oscTimer = (u._oscTimer || 0) + dt;
        if (u._oscWx === undefined) { u._oscWx = u.wx; u._oscWy = u.wy; }
        if (u._oscTimer >= 1.0) {
          const oscDisp = Math.hypot(u.wx - u._oscWx, u.wy - u._oscWy);
          u._oscTimer = 0;
          u._oscWx = u.wx;
          u._oscWy = u.wy;
          if (oscDisp < 4.0) {
            u.state = 'idle';
            u.runTime = 0;
            u.path = null;
            u.pathIdx = 0;
            const isManualSiege = u.manualTarget === 'struct' || u.manualTarget === 'den';
            if (isManualSiege) {
              u.stuckTicks = Math.max(u.stuckTicks || 0, 3);
            } else if (u.ownerId !== 'wild' && u.moveOrder) {
              const dGoal = Math.hypot((u.targetWx || u.wx) - u.wx, (u.targetWy || u.wy) - u.wy);
              if (dGoal <= MECHANICS_CONFIG.QUEUE_YIELD_DIST + 16) settleInPlace(u);
            }
          }
        }
      } else {
        u.stuckTicks = 0;
        u._oscTimer = 0;
        u._oscWx = u.wx;
        u._oscWy = u.wy;
        if (u.kind === 'knight') u.runTime = 0;
      }
    }
  },
};

module.exports = {
  MECHANICS_CONFIG,
  VET_BALANCE,
  COMBAT_MATH: MECHANICS_CONFIG,
  CombatMath,
  ZoneSovereigntyAI,
  SteeringAndCrowd,
  getUnitAggroRadius,
  isUnitInTransit,
  isZoneUnderHomeAlarm,
  canAcquireEnemyUnit,
  canChaseEnemyUnit,
  canAutoTargetStructure,
  canAutoTargetDen,
  canStepIntoZone,
  updateAntiKite,
  scoreEnemyTarget,
  settleInPlace,
};
