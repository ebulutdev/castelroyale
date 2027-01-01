// Kule İttifakı — Sürekli Çok Oyunculu Voronoi Kıta Sunucu Motoru
// • Gerçek bireysel birlik simülasyonu: Kılıçlı, Okçu (uzaktan ok), Atlı (en hızlı), Ağır Şövalye (dayanıklı, bir tık yavaş), Yabani Kurt!
// • Bina bazlı gerçek asker üretimi: Ana Kale (Kılıçlı + Şövalye), Atlı Kışlası (Atlı), Okçu Kampı (Okçu)
// • Boş/tarafsız arazilerde devriye gezen Yabani Kurt sürüleri — giren her askere (dost/düşman) karşılıklı saldırı!
// • RTS kutu seçim / bölük komuta desteği (continent:commandUnits, continent:stopUnits, continent:assignSquad)
// • Savunma kuleleri, ok/ateş/mancınık atışları, yapı yıkımı ve bölge fethi

const crypto = require('crypto');
const { generateContinent, distanceKm, getLayout } = require('./worldgen');
const { NavGrid } = require('./navgrid');
const AutoGate = require('./auto_gate');
const { KINGDOM_COLORS } = require('./db');
const {
  ECONOMY_CONFIG,
  BANNER_COST,
  TRAP_CONFIG,
  UPGRADE_DUR,
  getCastleInfo,
  getStorageCap,
  getMaxZones,
  getMaxSideBuildingLevel,
  getOutpostBuildCost,
  computeHearthCap,
  computeResourceRates,
  getStructureUpgradeSpec,
  UPKEEP_PER_UNIT,
} = require('./economy_config');
const { beheads } = require('./heroes/behead');
const Heroes = require('./heroes');
const FpCombat = require('./heroes/fp_combat');
const FpCrowd = require('./heroes/fp_crowd');
const FpOrders = require('./heroes/fp_orders');
const { MatchStats } = require('./match_stats');
const {
  MECHANICS_CONFIG,
  COMBAT_MATH,
  CombatMath,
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
} = require('./unit_mechanics');

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
// Kış süresi kısaltıldı (100 sn): İlkbahar 210 + Yaz 210 + Sonbahar 200 + Kış 100 = 720 sn
const SEASON_DURS = [210, 210, 200, 100];
/** scoreEnemyTarget'ın (yapışkanlık dışında) uzaklığa uygulayabileceği en küçük çarpan */
const minTargetMult = (k) => (k === 'knight' ? 0.55 : k === 'archer' ? 0.45 : k === 'paladin' || k === 'soldier' ? 0.85 : 1) * 0.7 * 0.9 * 0.7;

const KILL_BOUNTY = {
  soldier: { gold: 8,  food: 4,  score: 10 },
  archer:  { gold: 10, food: 5,  score: 12 },
  knight:  { gold: 16, food: 8,  score: 18 },
  paladin: { gold: 18, food: 10, score: 22 },
};
const MAX_ALLIANCE_MEMBERS = 3;
const ALLIANCE_PROPOSAL_TTL = 28; // sn
const ALLIANCE_RECALL_SEC = 30;   // ayrılan krallığın toprağındaki müttefik askerlerinin yürüyerek çıkma süresi; kalan kalesine alınır
const ALLIANCE_TRUCE_SEC = 30;    // ittifak bozulunca eski müttefikler bu süre birbirine saldıramaz
// İttifak sınırlarında krallığın kendi renginin yanında çizilecek yüksek kontrastlı 2. Pakt Sınır Renkleri
const ALLIANCE_PACTS = [
  { name: 'Zümrüt Paktı', color: '#2eff8b' }, // Krallıklarda yeşil olmadığı için tüm krallıklardan %100 ayrışır
  { name: 'Altın Pakt',   color: '#ffd166' },
  { name: 'Gümüş Pakt',   color: '#ffffff' },
  { name: 'Kuzey Paktı',  color: '#38f9d7' },
  { name: 'Şafak Paktı',  color: '#ff7597' },
  { name: 'Yıldız Paktı', color: '#b892ff' },
];
function hexToLab(hex) {
  const h = String(hex || '#ffffff').replace('#', '');
  const n = parseInt(h, 16) || 0xffffff;
  const lin = (c) => {
    const v = c / 255;
    return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
  };
  const r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
  const X = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const Y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const Z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function colorDeltaELab(hexA, hexB) {
  const a = hexToLab(hexA), b = hexToLab(hexB);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
const BOT_NAMES = [
  'Demir Bey',
  'Kuzeyli Kurt',
  'Fiyort Han',
  'Buzul Alper',
  'Gölge Tekin',
  'Kızıl Kaya',
  'Fırtına Oğuz',
  'Taşyürek',
];
function ROMAN_ALLIANCE(n) {
  const arr = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
  return arr[(Math.max(1, n) - 1) % arr.length];
}

// İstemciyle birebir izometrik projeksiyon sabitleri (manifest.proj ile aynı)
const WORLD_SCALE = 5;
const TW2 = 48;
const TH2 = 48 / Math.SQRT2; // ≈ 33.9411255

function isoToWorld(gx, gy) {
  return { wx: (gx - gy) * TW2, wy: (gx + gy) * TH2 };
}
function worldToIso(wx, wy) {
  return {
    gx: Math.round((wx / TW2 + wy / TH2) / 2),
    gy: Math.round((wy / TH2 - wx / TW2) / 2),
  };
}
function isoToLogical(gx, gy) {
  const { wx, wy } = isoToWorld(gx, gy);
  return { lx: wx / WORLD_SCALE, ly: wy / WORLD_SCALE };
}
function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const hit = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}
function _ensureZoneBounds(continent) {
  if (continent._boundsReady) return;
  for (const z of continent.zones) {
    const poly = z.poly;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let minEdgeD2 = Infinity;
    for (let i = 0, n = poly.length; i < n; i++) {
      const ax = poly[i][0], ay = poly[i][1];
      if (ax < minX) minX = ax;
      if (ax > maxX) maxX = ax;
      if (ay < minY) minY = ay;
      if (ay > maxY) maxY = ay;
      const bx = poly[(i + 1) % n][0], by = poly[(i + 1) % n][1];
      const ex = bx - ax, ey = by - ay;
      const el2 = ex * ex + ey * ey;
      const t = el2 > 1e-6 ? Math.max(0, Math.min(1, ((z.cx - ax) * ex + (z.cy - ay) * ey) / el2)) : 0;
      const px = ax + ex * t, py = ay + ey * t;
      const d2 = (z.cx - px) ** 2 + (z.cy - py) ** 2;
      if (d2 < minEdgeD2) minEdgeD2 = d2;
    }
    z._minX = minX; z._maxX = maxX; z._minY = minY; z._maxY = maxY;
    z._inR2 = pointInPoly(z.cx, z.cy, poly) ? minEdgeD2 * 0.96 : 0;
  }
  continent._boundsReady = true;
}

function _inZoneFast(z, lx, ly) {
  if (lx < z._minX || lx > z._maxX || ly < z._minY || ly > z._maxY) return false;
  if (z._inR2 > 0 && ((lx - z.cx) ** 2 + (ly - z.cy) ** 2) <= z._inR2) return true;
  return pointInPoly(lx, ly, z.poly);
}

function zoneAtLogical(continent, lx, ly, hintZid = -1) {
  _ensureZoneBounds(continent);
  const zones = continent.zones;
  if (hintZid >= 0 && hintZid < zones.length && _inZoneFast(zones[hintZid], lx, ly)) return hintZid;
  let b0 = -1, d0 = Infinity, b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const d2cur = (lx - z.cx) ** 2 + (ly - z.cy) ** 2;
    if (d2cur < d0) { b2 = b1; d2 = d1; b1 = b0; d1 = d0; b0 = i; d0 = d2cur; }
    else if (d2cur < d1) { b2 = b1; d2 = d1; b1 = i; d1 = d2cur; }
    else if (d2cur < d2) { b2 = i; d2 = d2cur; }
  }
  for (const id of [b0, b1, b2]) if (id >= 0 && _inZoneFast(zones[id], lx, ly)) return id;
  return -1;
}
function zoneAtIso(continent, gx, gy) {
  const { lx, ly } = isoToLogical(gx, gy);
  return zoneAtLogical(continent, lx, ly);
}

// 6'lı Savunma Teknoloji Evrim Ağacı (Maliyetler 5-Kademeli Blitz Depo Ölçeğinde)
const TIERS = [
  null,
  { name: 'wood',     label: 'Ahşap Duvar',  gold: ECONOMY_CONFIG.TOWER_TIER_COSTS[1].gold, wood: ECONOMY_CONFIG.TOWER_TIER_COSTS[1].wood, reqCastle: 1, hp: 180 },
  { name: 'stone',    label: 'Taş Duvar',    gold: ECONOMY_CONFIG.TOWER_TIER_COSTS[2].gold, wood: ECONOMY_CONFIG.TOWER_TIER_COSTS[2].wood, reqCastle: 1, hp: 460 },
  { name: 'archer',   label: 'Okçu Kulesi',  gold: ECONOMY_CONFIG.TOWER_TIER_COSTS[3].gold, wood: ECONOMY_CONFIG.TOWER_TIER_COSTS[3].wood, reqCastle: 1, hp: 460, range: COMBAT_MATH.TOWER_RANGES.archer,   dmg: 16, cd: 1.00, proj: 'arrow' },
  { name: 'fire',     label: 'Ateş Kulesi',  gold: ECONOMY_CONFIG.TOWER_TIER_COSTS[4].gold, wood: ECONOMY_CONFIG.TOWER_TIER_COSTS[4].wood, reqCastle: 2, hp: 520, range: COMBAT_MATH.TOWER_RANGES.fire,     dmg: 22, cd: 1.05, proj: 'fire' },
  { name: 'double',   label: 'Çifte Kule',   gold: ECONOMY_CONFIG.TOWER_TIER_COSTS[5].gold, wood: ECONOMY_CONFIG.TOWER_TIER_COSTS[5].wood, reqCastle: 2, hp: 660, range: COMBAT_MATH.TOWER_RANGES.double,   dmg: 26, cd: 0.72, proj: 'arrow' },
  { name: 'catapult', label: 'Mancınık',     gold: ECONOMY_CONFIG.TOWER_TIER_COSTS[6].gold, wood: ECONOMY_CONFIG.TOWER_TIER_COSTS[6].wood, reqCastle: 3, hp: 780, range: COMBAT_MATH.TOWER_RANGES.catapult, dmg: 36, cd: 2.00, proj: 'rock', splash: 32 },
];
const MAX_TIER = 6;
function spentTier(tier) {
  let gold = 0, wood = 0;
  for (let i = 1; i <= tier; i++) { gold += TIERS[i].gold; wood += TIERS[i].wood; }
  return { gold, wood };
}

/** İnşa edilen herhangi bir yapıya toplam harcanan kaynak ve %50 geri dönüşüm iadesi */
function calcStructSpent(st) {
  if (!st || st.code === 99 || st.code === 17) return { gold: 0, wood: 0 };
  if (isCamp(st.code)) {
    const cfg = CAMPS[st.code];
    let gold = cfg ? cfg.gold : 0;
    let wood = cfg ? cfg.wood : 0;
    if (st.code === 15 && st.level > 1) {
      for (let lv = 2; lv <= st.level; lv++) {
        gold += Math.round(CAMPS[15].gold * lv * 1.1);
        wood += Math.round(CAMPS[15].wood * lv * 1.1);
      }
    } else if (isBarracks(st.code) && st.level > 1) {
      const upg = BARRACKS_UPGRADES[st.code];
      for (let lv = 2; lv <= st.level; lv++) {
        const c = upg?.cost?.[lv];
        if (c) { gold += c.gold; wood += c.wood; }
      }
    }
    return { gold, wood };
  }
  return spentTier(st.code);
}
function calcStructRefund(st) {
  const sp = calcStructSpent(st);
  return { gold: Math.floor(sp.gold * 0.5), wood: Math.floor(sp.wood * 0.5) };
}

// Kışla Geliştirme (Sv.1 -> Sv.5 · Altın + Yemek): Hızlı eğitim, kapasite ve dengeli kıdem bonusu (maks +%14)
const MAX_BARRACKS_PER_ZONE = 2;
const BARRACKS_UPGRADES = {
  11: {
    maxLevel: ECONOMY_CONFIG.BARRACKS_ECONOMY.maxLevel,
    cost:     ECONOMY_CONFIG.BARRACKS_ECONOMY.upgradeCost,
    armyCap:  ECONOMY_CONFIG.BARRACKS_ECONOMY.armyCapBonus,
    trainSec: ECONOMY_CONFIG.BARRACKS_ECONOMY.trainSec[11],
    batch:    ECONOMY_CONFIG.BARRACKS_ECONOMY.batch,
    statMult: ECONOMY_CONFIG.BARRACKS_ECONOMY.statMult,
  },
  12: {
    maxLevel: ECONOMY_CONFIG.BARRACKS_ECONOMY.maxLevel,
    cost:     ECONOMY_CONFIG.BARRACKS_ECONOMY.upgradeCost,
    armyCap:  ECONOMY_CONFIG.BARRACKS_ECONOMY.armyCapBonus,
    trainSec: ECONOMY_CONFIG.BARRACKS_ECONOMY.trainSec[12],
    batch:    ECONOMY_CONFIG.BARRACKS_ECONOMY.batch,
    statMult: ECONOMY_CONFIG.BARRACKS_ECONOMY.statMult,
  },
};

// Her düşman krallığına otomatik atanan benzersiz ordu doktrini (başlangıç kadrosu + kışla/kule önceliği farklı!)
const BOT_DOCTRINES = {
  cavalry: {
    label: 'Süvari Akıncısı',
    barracksOrder: [11, 11, 12],
    starters: ['paladin', 'soldier', 'soldier', 'archer', 'archer', 'knight', 'knight', 'knight', 'knight'],
  },
  archery: {
    label: 'Okçu Yağmuru',
    barracksOrder: [12, 12, 11],
    starters: ['paladin', 'soldier', 'soldier', 'soldier', 'archer', 'archer', 'archer', 'archer', 'knight'],
  },
  ironclad: {
    label: 'Demir Şövalye',
    barracksOrder: [11, 12],
    starters: ['paladin', 'paladin', 'paladin', 'soldier', 'soldier', 'soldier', 'soldier', 'archer', 'knight'],
  },
  siege: {
    label: 'Kuşatma Ustası',
    barracksOrder: [12, 11],
    starters: ['paladin', 'paladin', 'soldier', 'soldier', 'soldier', 'archer', 'archer', 'knight', 'knight'],
  },
  balanced: {
    label: 'Kraliyet Muhafızı',
    barracksOrder: [12, 11],
    starters: ['paladin', 'soldier', 'soldier', 'soldier', 'soldier', 'archer', 'archer', 'knight', 'knight'],
  },
};
const DOCTRINE_KEYS = Object.keys(BOT_DOCTRINES);

// 2×2 Kamplar (kod >= 11) — 5-Kademeli Blitz Ekonomi Ölçeği
const CAMPS = {
  11: { kind: 'knight',  label: 'Atlı Kışlası',   role: 'Atlı · Sv.1-5',      gold: 42, wood: 36, hp: 700, armyCap: 4, trainKind: 'knight', trainSec: 11.0, maxLevel: 5, maxPerZone: 2 },
  12: { kind: 'archer',  label: 'Okçu Kampı',     role: 'Okçu · Sv.1-5',      gold: 34, wood: 32, hp: 550, armyCap: 4, trainKind: 'archer', trainSec: 9.2,  maxLevel: 5, maxPerZone: 2 },
  13: { kind: 'mine',    label: 'Maden Ocağı',    role: '+Altın · Sv.1-5',    gold: 35, wood: 35, hp: 500, rateGold: 0.90, maxLevel: 5, maxPerZone: 2 },
  14: { kind: 'cook',    label: 'Aşçı Kampı',     role: '12 asker doyurur · Sv.1-5', gold: 35, wood: 35, hp: 500, rateFood: 1.05, hearthCap: 12, maxLevel: 5, maxPerZone: 2 },
  15: { kind: 'scout',   label: 'İzci Kulesi',    role: 'Görüş · Sv.1-5',     gold: 28, wood: 24, hp: 480, maxLevel: 5, maxPerZone: 2 },
  16: { kind: 'lumber',  label: 'Oduncu Kampı',   role: '+Odun · Sv.1-5',     gold: 35, wood: 35, hp: 480, rateWood: 0.90, maxLevel: 5, maxPerZone: 2 },
  17: { kind: 'outpost', label: 'Sınır Karakolu', role: 'Bölge al · Sv.1-5',  gold: 0,  wood: 40, food: 45, hp: 520, maxLevel: 5, maxPerZone: 1 },
};
const isCamp = (code) => code >= 11;
const isBarracks = (code) => code === 11 || code === 12;
const campCells = (gx, gy) => [[gx, gy], [gx + 1, gy], [gx, gy + 1], [gx + 1, gy + 1]];
const ckey = (gx, gy) => `${gx},${gy}`;
function structExclRadius(code) {
  if (code === 99) return 23;
  if (isCamp(code)) return 15.5;
  return 9.5;
}
function structLogicalCenter(st) {
  // Kale (99) 3×3'tür: merkezi kendi hücresi. Yarım hücre kayma yalnız 2×2 yapılarda
  return isCamp(st.code) && st.code !== 99 ? isoToLogical(st.gx + 0.5, st.gy + 0.5) : isoToLogical(st.gx, st.gy);
}

/** Bütün yapılar aynı alanlarla, aynı sırada doğar (neden: _createUnit'teki not) */
function newStruct(id, zoneId, gx, gy, code, kind, hp, trainAcc = 0, eliteAcc = 0) {
  return { id, zoneId, gx, gy, code, kind, level: 1, hp, maxHp: hp, _trainAcc: trainAcc, _eliteAcc: eliteAcc, _atkTimer: 0, selfHeal: undefined, healAt: 0, gate: 0, upg: undefined };
}

// O(N) Uzamsal Izgara — ayrıştırma, düşman algılama ve kule hedefleme için
class SpatialGrid {
  constructor(cellSize = 80) {
    this.cs = cellSize;
    this.cells = new Map();
  }
  clear() {
    this.cells.clear();
  }
  _key(cx, cy) {
    return ((cx + 1024) << 12) | (cy + 1024);
  }
  insert(u) {
    const cx = Math.floor(u.wx / this.cs);
    const cy = Math.floor(u.wy / this.cs);
    const k = this._key(cx, cy);
    let arr = this.cells.get(k);
    if (!arr) { arr = []; this.cells.set(k, arr); }
    arr.push(u);
  }
  query(wx, wy, r, out = []) {
    out.length = 0;
    const x0 = Math.floor((wx - r) / this.cs), x1 = Math.floor((wx + r) / this.cs);
    const y0 = Math.floor((wy - r) / this.cs), y1 = Math.floor((wy + r) / this.cs);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = this.cells.get(this._key(cx, cy));
        if (arr) for (let i = 0; i < arr.length; i++) out.push(arr[i]);
      }
    }
    return out;
  }
}

// İzometrik perspektifte dikey uzamayı dengeleyen Y-ölçek katsayısı (formasyon & ayrıştırma uyumlu)
const FORM_ISO_Y = 0.82;

/**
 * Yürüyüş yuvaları: ordu o anda nasıl duruyorsa hedefe öyle kaydırılır; kimse sıraya girmek için geri ya da yana yürümez.
 * Ordudan çok uzakta kalmış askerler kendi yanlarından gövdenin kenarına katılır. İstemci önizlemesi (client/js/tactics.js) aynı hesabı yapar.
 */
function computeMarchSlots(units, cx, cy) {
  const n = units.length, out = new Map(), R = 60 + 14 * Math.sqrt(n);
  let mx = 0, my = 0, core = null, best = Infinity;
  for (const u of units) { mx += u.wx / n; my += u.wy / n; }
  for (const u of units) { const d = Math.hypot(u.wx - mx, (u.wy - my) / FORM_ISO_Y); if (d < best) { best = d; core = u; } }
  let bx = 0, by = 0, k = 0;
  for (const u of units) if (Math.hypot(u.wx - core.wx, (u.wy - core.wy) / FORM_ISO_Y) <= 2 * R) { bx += u.wx; by += u.wy; k++; }
  bx /= k; by /= k;
  for (const u of units) {
    const dx = u.wx - bx, dy = u.wy - by, d = Math.hypot(dx, dy / FORM_ISO_Y);
    const f = d > R ? (R / d) * (1 - 0.4 * ((u.id * 0.618) % 1)) : 1;
    out.set(u.id, { wx: cx + dx * f, wy: cy + dy * f });
  }
  return out;
}

// Sınıf Bazlı Otomatik Savaş & Toplanma Formasyonu (ön → arka):
//  1. Hat  : Ağır piyade komutanın hemen arkasında, en güçlüsü (Şövalye) ortada, Kılıçlılar iki yana doğru genişler (kalkan duvarı)
//  Komuta  : Baş Komutan / kahraman her zaman en önde, tam merkezde (ordunun başında yürür)
//  2. Hat  : Okçular komuta hattının arkasında, ortalanmış yaylım sırası
//  Kanatlar: Atlılar iki yanda, ön hatla aynı derinlikte (simetrik dağılır)
// Her satır merkezden dışa doğru doldurulur; yarım kalan sıra da ortalanır, böylece grup hep dengeli görünür.
function computeTacticalSlots(units, cx, cy, fwdX, fwdY, { tight = false } = {}) {
  const fLen = Math.hypot(fwdX, fwdY) || 1;
  const fx = fwdX / fLen, fy = fwdY / fLen;
  const rightX = -fy, rightY = fx;
  const BASE = new Set(['archer', 'knight', 'soldier', 'paladin']);
  const front = [], flanks = [], back = [], heroes = [];
  for (const u of units) {
    if (!BASE.has(u.kind)) heroes.push(u);
    else if (u.kind === 'archer') back.push(u);
    else if (u.kind === 'knight') flanks.push(u);
    else front.push(u);
  }
  // Ön hat: Şövalye önce (merkeze), sonra Kılıçlı
  front.sort((a, b) => (a.kind === 'paladin' ? 0 : 1) - (b.kind === 'paladin' ? 0 : 1) || a.id - b.id);
  back.sort((a, b) => a.id - b.id);
  flanks.sort((a, b) => a.id - b.id);
  heroes.sort((a, b) => a.id - b.id);

  // Sınıf taban yarıçaplarıyla çakışmasız sıkı aralıklar (sp > 2*paladin.rad=15.2, knightSp > 2*knight.rad=17.2)
  const sp = tight ? 15.5 : 16.5;
  const rowSp = 15.5;
  const knightSp = 19.5;
  const knightRowSp = 19.5;
  const lineGap = tight ? 4 : 6; // hatlar arası ek boşluk (rowSp üstüne)

  // Geniş ve sığ hat: 10 birlik → 5×2, 24 birlik → 8×3
  const colsFor = (n) => (n <= 0 ? 0 : Math.min(n, Math.max(5, Math.ceil(Math.sqrt(n * 2.5)))));
  // Sıraları ata: her sıra en fazla `cols` birim, merkezden dışa doğru (öncelik sırasına göre)
  const buildRows = (arr) => {
    const cols = colsFor(arr.length);
    const rows = [];
    for (let i = 0; i < arr.length; i += cols) {
      const chunk = arr.slice(i, i + cols);
      const ordered = [];
      chunk.forEach((u, idx) => (idx % 2 === 0 ? ordered.push(u) : ordered.unshift(u)));
      rows.push(ordered);
    }
    return rows;
  };
  const frontRows = buildRows(front);
  const backRows = buildRows(back);
  // Komutan/kahramanlar tek sırada ortalanır (çok kahramanda yana genişler)
  const heroRows = heroes.length ? buildRows(heroes) : [];

  const layers = [];
  heroRows.forEach((r) => layers.push({ row: r, role: 'command' })); // Baş Komutan her zaman en önde, merkezde
  frontRows.forEach((r) => layers.push({ row: r, role: 'front' }));
  backRows.forEach((r) => layers.push({ row: r, role: 'back' }));

  // Katman derinlikleri (öne +): ilk katman 0'da, her sonraki rowSp geriye; rol değişiminde lineGap eklenir
  const depths = [];
  let cursor = 0;
  layers.forEach((l, i) => {
    if (i > 0) cursor -= rowSp + (layers[i - 1].role !== l.role ? lineGap : 0);
    depths.push(cursor);
  });
  const totalSpan = layers.length ? -cursor : 0;
  const shift = totalSpan * 0.5; // bloğu merkez etrafında ortala

  const slots = new Map();
  layers.forEach((l, i) => {
    const dep = depths[i] + shift;
    const n = l.row.length;
    l.row.forEach((u, j) => {
      const lat = (j - (n - 1) / 2) * sp;
      slots.set(u.id, {
        wx: cx + rightX * lat + fx * dep,
        wy: cy + (rightY * lat + fy * dep) * FORM_ISO_Y,
        role: l.role,
        fx,
        fy,
      });
    });
  });

  // Atlılar: iki kanatta, ön hat derinliğinde simetrik
  let coreCols = 0;
  for (const l of layers) coreCols = Math.max(coreCols, l.row.length);
  const wingBase = coreCols > 0 ? ((coreCols - 1) * 0.5 * sp + knightSp) : (knightSp * 0.5);
  const flankStartDep = layers.length ? depths[0] + shift : 0;
  flanks.forEach((u, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2);
    const lat = side * (wingBase + (rank % 2) * knightSp);
    const dep = flankStartDep - Math.floor(rank / 2) * knightRowSp;
    slots.set(u.id, {
      wx: cx + rightX * lat + fx * dep,
      wy: cy + (rightY * lat + fy * dep) * FORM_ISO_Y,
      role: 'flank',
      fx,
      fy,
    });
  });
  return slots;
}

// Revize Taş-Kağıt-Makas (Anti-Sınıf) Birim İstatistikleri (taban basış rad değerleri sp > 2*rad uyumlu)
// • Atlı (knight)    : En hızlı (96), 1.1 sn koşu sonrası 1.55x Hücum, Okçuya +%35
// • Şövalye (paladin): Ağır tank (46), Ok/Kule -%30, %35 Cleave, Binalara +%35
// • Kılıçlı (soldier): Dengeli piyade (56), >=2 dost piyadeyle Kalkan Duvarı (Ok -%15, Hücum sönümleme)
// • Okçu (archer)    : Menzilli (76), Kurt/Atlı +%25, Yapıya -%35
// • Kurt (wolf)      : Hızlı sürü avcısı (80)
const UNIT_STATS = {
  knight:     { label: 'Atlı',      speed: 96, rad: 8.6, range: COMBAT_MATH.UNIT_RANGES.knight.range,  aggro: COMBAT_MATH.UNIT_RANGES.knight.aggro,  hp: 180, dmg: 20, atkCd: 0.85, food: 3, ranged: false },
  paladin:    { label: 'Şövalye',   speed: 46, rad: 7.6, range: COMBAT_MATH.UNIT_RANGES.paladin.range, aggro: COMBAT_MATH.UNIT_RANGES.paladin.aggro, hp: 290, dmg: 28, atkCd: 1.00, food: 3, ranged: false },
  soldier:    { label: 'Kılıçlı',   speed: 56, rad: 6.5, range: COMBAT_MATH.UNIT_RANGES.soldier.range, aggro: COMBAT_MATH.UNIT_RANGES.soldier.aggro, hp: 145, dmg: 14, atkCd: 0.90, food: 1, ranged: false },
  archer:     { label: 'Okçu',      speed: 60, rad: 6.0, range: COMBAT_MATH.UNIT_RANGES.archer.range,  aggro: COMBAT_MATH.UNIT_RANGES.archer.aggro,  hp: 90,  dmg: 16, atkCd: 0.96, food: 2, ranged: true  },
  wolf:       { label: 'Kurt',      speed: 80, rad: 7.0, range: 22,  aggro: 138, hp: 120, dmg: 15, atkCd: 0.85, food: 0, ranged: false },
  wolf_alpha: { label: 'Alfa Kurt', speed: 84, rad: 8.4, range: 24,  aggro: 152, hp: 225, dmg: 22, atkCd: 0.82, food: 0, ranged: false },
};
// Kahramanlar (server/heroes/): taban birimden türetilen istatistik, menzil, iaşe ve ödül satırları
Heroes.installHeroTables({ unitStats: UNIT_STATS, unitRanges: COMBAT_MATH.UNIT_RANGES, upkeep: UPKEEP_PER_UNIT, bounty: KILL_BOUNTY });

const BLITZ_CONFIG = {
  ...require('./net_config'),
  matchDur: 720,
  seasonDur: 180,
  peaceDur: 60,
  botFillDelay: 5,
  graceAiSec: 90,
  timeScale: Math.max(0.5, Number(process.env.TIME_SCALE) || 1),
  startGold: ECONOMY_CONFIG.START_RESOURCES.gold,
  startFood: ECONOMY_CONFIG.START_RESOURCES.food,
  startWood: ECONOMY_CONFIG.START_RESOURCES.wood,
  maxZonesByCastle: ECONOMY_CONFIG.CASTLE_LEVELS.map((c) => (c ? c.maxZones : 0)),
  armyCapByCastle: MECHANICS_CONFIG.ARMY_CAP_BY_CASTLE,
  maxArmyCap: MECHANICS_CONFIG.MAX_ARMY_CAP,
  regimentsByCastle: [0, 2, 2, 3, 3, 4],
  castleUpgradeCost: ECONOMY_CONFIG.CASTLE_LEVELS.map((c, i) => (c && c.cost ? { gold: c.cost.gold, wood: c.cost.wood, dur: UPGRADE_DUR.castle[i] } : null)),
  scoutRangeKm: ECONOMY_CONFIG.SCOUT_RANGE_KM,
  maxBarracksPerZone: MAX_BARRACKS_PER_ZONE, outpostBuildPerTypePerLvl: ECONOMY_CONFIG.OUTPOST_CONFIG.buildPerTypePerLvl,
  barracksUpgrades: BARRACKS_UPGRADES,
  winterHearthBase: 6,
  winterHearthPerCastleLvl: 2,
  winterHearthPerCook: 12,
  tiers: TIERS,
  camps: CAMPS,
  unitStats: UNIT_STATS,
  mechanics: MECHANICS_CONFIG,
  economy: ECONOMY_CONFIG,
};

const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
function makeInviteCode() {
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

// Öldürme / yıkım puanı kalıcıdır; asker öldürme payı küçük tutulur ki asıl puan toprak ve krallıktan gelsin
const KILL_SCORE_MULT = 0.3;
// Final: maçın son bölümü (12 dk'lık maçta 2 dk). Bu sürede fethedilen bölge iki kat puan verir.
const FINALE_SEC = 120;
/** Bir tikte emirlere ayrılan A* işi (açılan hücre). ~60 bin hücre ≈ 8-10 ms; fazlası sonraki tiklere kalır */
const PATH_WORK_PER_TICK = 60000;
/** Yuva ile bina arasında bırakılan pay: en iri birimin (atlı) bina itme yarıçapı 8.6 × 0.65 */
const SLOT_CLEAR = 5.6;
/** Yürüyen birim bu sürede bir hücreden (10) az ilerlediyse takılmış sayılır (_checkJam) */
const JAM_SEC = 2;
// Kapının açıldığı yer en az bu kadar hücre (10×10 birim) olmalı: sınırla bina arasındaki cebe asker basılmaz
const DOOR_ROOM = 40;
// Son dövüşünden bu kadar sn geçen asker üssünün önündeki yerine döner
const REGROUP_SEC = 2.5;
const YON_BEKLE = 0.8;      // sn: dövüşü biten asker birliğin yönüne dönmeden önce karşısına bakar
const YON_KOMSU = 24;       // aynı dizide sayılan iki asker arası (diziliş aralığı 15,5-19,5)

class BlitzContinent {
  constructor({ id, seed, inviteCode, league = 1, timeScale = BLITZ_CONFIG.timeScale, io, dbStore, onArchive, lobbyId = null, opts = {}, onEnded = null, players = 8, mapId = null, stil = 'klasik' }) {
    this.id = id;
    this.lobbyId = lobbyId;
    this.onEnded = onEnded;
    // Oda başına süre/tempo ayarı (lobi): mevsim ve barış süreleri maç süresine oranlı ölçeklenir.
    // tempo yalnız oyuncu ilerlemesine (üretim, inşa/yükseltme, eğitim) uygulanır; savaş/hareket hızı değişmez.
    const matchDur = Math.max(120, Number(opts.matchDur) || BLITZ_CONFIG.matchDur);
    const k = matchDur / BLITZ_CONFIG.matchDur;
    this.cfg = {
      matchDur,
      peaceDur: Math.round(BLITZ_CONFIG.peaceDur * k),
      seasonDurs: SEASON_DURS.map((d) => d * k),
      finaleDur: Math.round(FINALE_SEC * k),
      botFillDelay: BLITZ_CONFIG.botFillDelay,
      tempo: Math.max(0.5, Math.min(2, Number(opts.tempo) || 1)),
      botFill: opts.botFill !== false,
      botNames: Array.isArray(opts.botNames) ? opts.botNames.slice(0, 8).map((n) => String(n).slice(0, 18)) : [],
    };
    this.seed = seed;
    this.inviteCode = inviteCode;
    this.league = league;
    this.timeScale = timeScale;
    this.io = io;
    this.dbStore = dbStore;
    this.onArchive = onArchive;

    this.continent = generateContinent(seed, players, { mapId, stil });
    this.layout = getLayout(this.continent.players);
    this.roomName = `continent:${id}`;

    // Kıyı yuvası sayısı = haritanın oyuncu sayısı (2/3/6/8)
    this.maxSlots = this.continent.spawnZoneIds.length;
    this.slots = new Array(this.maxSlots).fill(null);
    this.zoneOwners = new Array(this.continent.zones.length).fill(null);
    this.contestedZones = new Set();

    // Tüm kıta boyunca dolu izometrik hücre haritası: 'gx,gy' -> { ownerId, anchorKey, code, structId }
    this.cellOcc = new Map();

    this.players = new Map();
    this.tokenToPlayerId = new Map();
    this.units = new Map();       // unitId -> Unit
    this.unitStats = UNIT_STATS;  // server/heroes/ modülleri için
    this.fpHeroes = new Set();    // oyuncusunun birinci şahıs sürdüğü komutanlar (heroes/control.js)
    this.grid = new SpatialGrid(80);
    this.nav = new NavGrid(this.continent, zoneAtLogical);
    this.wolfDens = [];           // [{ zoneId, denWx, denWy, maxWolves, respawnTimer, howlCd }]
    this.pendingEvents = [];      // istemciye gönderilecek efekt/savaş olayları

    this.nextStructId = 1;
    this.nextUnitId = 1;
    this.nextCmdGroupId = 1;
    this.nextCmdSeq = 1;          // her oyuncu emrine benzersiz kimlik (hedef ölünce aynı emirdekiler birlikte devam eder)
    this._corridorSeq = 0;        // yürüyüş kümesi kimliği (_paceGroups)
    this._pace = new Map();
    this._pathQueue = [];         // tik bütçesine sığmayan rota kümeleri (_assignGroupPaths)
    this._resumeBatch = new Map(); // manuel hedefi biten ve emir bölgesine devam edecek birlikler

    this.status = 'open';
    this.stats = new MatchStats();
    this.finaleActive = false;
    this.finaleZones = new Map(); // finalde fethedilen bölge -> sahibi (iki kat puan)
    this.elapsed = 0;
    this.botsSpawned = false;
    this.tickCount = 0;
    this._unitTick = 0;           // birlik tiki sayacı
    this.hasBurst = false;
    this.season = 'spring';
    this.seasonProgress = 0;
    this.stormRing = 0;
    this.lakesFrozen = false;
    this._turfs = new Map();       // takım -> sınır kuralları (_turf)
    this._turfStamp = 0;
    this.leaderId = null;
    this.zoneAlarmUntil = new Map();

    // İttifak & Oybirliği Diplomasi Durumu (maks 3 krallık / takım)
    this.alliances = new Map();         // allianceId -> { id, name, color, members: Set<playerId>, createdAt }
    this.allianceProposals = new Map(); // propId -> { id, senderId, targetId, requiredVoters, votes, createdAt, expiresAt, botVoteAt }
    this.allianceCooldowns = new Map(); // "idA:idB" -> expiresAtElapsed
    this.truces = new Map();            // "idA:idB" -> bittiği an (elapsed): ittifak sonrası saldırı yasağı
    this.nextAllianceId = 1;
    this.nextProposalId = 1;
    this._botDiplomacyCd = 26;

    this._initWolfDens();
    this._startClock();
  }

  /** Oyun saati gerçek zamanda akar: setInterval(100) Windows'ta ~108 ms sürer, geciken tik bir sonrakini öne çeker */
  _startClock() {
    const ms = BLITZ_CONFIG.tickMs;
    let due = performance.now() + ms;
    const run = () => {
      const now = performance.now();
      due = Math.max(due + ms, now - ms);          // uzun duraklamadan sonra en çok iki tik peş peşe
      this._timer = setTimeout(run, Math.max(1, due - now));
      this._tick();
    };
    this._timer = setTimeout(run, ms);
  }

  /** important: kalabalık savaşta olay sınırı dolsa da gönderilir (uyarı, fetih, yetenek, final) */
  _pushEvent(ev, important = false) {
    if (important || this.pendingEvents.length < 72) this.pendingEvents.push(ev);
  }

  _zoneAt(x, y, hint) {
    return zoneAtLogical(this.continent, x, y, hint);
  }

  /** Birimin tüm emir / hedef / rota bilgisini siler (konumu ve duruşu değişmez) */
  _clearUnitOrders(u) {
    u.followHero = false;
    u.manualTarget = null;
    u.breachStructId = null;
    u.bodyBlockUnitId = null;
    u.targetUnitId = null;
    u.targetStructId = null;
    u.targetDenZoneId = null;
    u.engagedTargetId = null;
    u.cmdGroupId = 0;
    u.groupSpeed = 0;
    u.cmdMixed = 0;
    u.forceMove = false;
    u.attackMove = true;
    u.path = null;
    u.pathIdx = 0;
    u._route = null;
  }

  /** Saldırı arası (sn): Savaş Narası etkisindeyken kısalır */
  _atkCd(u, st) {
    return (u.cryUntil || 0) > this.elapsed ? st.atkCd / Heroes.CRY_ATK_SPEED : st.atkCd;
  }

  handleHeroAbility(playerId, payload) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };
    return Heroes.useHeroAbility(this, p, payload || {});
  }

  // ---- Komutan gözü (birinci şahıs): server/heroes/control.js, fp_combat.js, fp_crowd.js ----
  handlePossess(playerId, { on } = {}) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || (on && this.status !== 'running')) return { error: 'Geçersiz oyuncu.' };
    return Heroes.possessHero(this, p, !!on);
  }

  handleHeroInput(playerId, payload) {
    const p = this.players.get(playerId);
    if (p && this.status === 'running') Heroes.heroInput(this, Heroes.controlledHero(this, p), payload || {});
  }

  handleHeroAttack(playerId, payload) {
    const p = this.players.get(playerId);
    const u = p && this.status === 'running' ? Heroes.controlledHero(this, p) : null;
    return u ? FpCombat.attack(this, p, u, payload || {}) : { error: 'Komutanı yönetmiyorsun.' };
  }

  computeTacticalSlots(units, cx, cy, fwdX, fwdY, opts) {
    return computeTacticalSlots(units, cx, cy, fwdX, fwdY, opts);
  }

  handleHeroOrder(playerId, payload) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status !== 'running') return { error: 'Aktif krallık bulunamadı.' };
    const hero = Heroes.controlledHero(this, p)
      || [...this.units.values()].find((u) => u.ownerId === p.id && u.kind === 'commander' && u.hp > 0);
    if (!hero) return { error: 'Baş Komutan şu an savaş alanında değil.' };
    return FpOrders.executeHeroOrder(this, p, hero, payload || {});
  }

  /** Birbirine saldırabilir mi: düşman ve aralarında ittifak sonrası saldırı yasağı yok */
  _isHostile(ownerA, teamA, ownerB, teamB) {
    return this._isFoe(ownerA, teamA, ownerB, teamB) && !(this.truces.size && this._truceLeft(ownerA, ownerB) > 0);
  }

  /** İttifak bozulduktan sonra iki krallığın birbirine saldıramayacağı kalan süre (sn, yoksa 0) */
  _truceLeft(ownerA, ownerB) {
    return Math.max(0, (this.truces.get(this._pairKey(ownerA, ownerB)) || 0) - this.elapsed);
  }

  /** Ayrı taraflar mı. Duvar, karakol geçişi ve toprak kuralları buna bakar: saldırı yasağı sürerken de kapalıdırlar */
  _isFoe(ownerA, teamA, ownerB, teamB) {
    if (!ownerA || !ownerB || ownerA === ownerB) return false;
    if (ownerA === 'wild' || ownerB === 'wild') return ownerA !== ownerB;
    return teamA !== teamB;
  }

  _initWolfDens() {
    const zones = this.continent.zones;
    const chosen = new Set();

    // 1) Her kıyı başlangıcına yakın en az 1 boş komşu arazide kurt sürüsü olsun (keşif/savaş hemen başlasın!)
    for (const sid of this.continent.spawnZoneIds) {
      const nbs = zones[sid].neighbors.filter((nid) => !zones[nid].isSpawn);
      if (nbs.some((nid) => chosen.has(nid))) continue;
      // Önce orman/goblin/plains tercih et
      const pick =
        nbs.find((nid) => zones[nid].biome === 'forest') ??
        nbs.find((nid) => zones[nid].biome === 'goblin') ??
        nbs.find((nid) => zones[nid].biome === 'plains') ??
        nbs[0];
      if (pick !== undefined) chosen.add(pick);
    }

    // 2) İç halkalarda ek vahşi kurt bölgeleri (orman, goblin ini, dağ/maden)
    const wildPool = zones
      .filter((z) => !z.isSpawn && !chosen.has(z.id) && ['forest', 'goblin', 'plains', 'mine'].includes(z.biome))
      .sort((a, b) => (a.biome === 'goblin' ? -1 : b.biome === 'goblin' ? 1 : a.id - b.id));
    for (const z of wildPool) {
      if (chosen.size >= this.layout.wolfDenCap) break;
      chosen.add(z.id);
    }

    for (const zid of chosen) {
      const z = zones[zid];
      const maxWolves = z.ring === 'core' || z.biome === 'goblin' ? 4 : 3;
      // Goblin bölgelerinde haritaya fırınlı kamp ateşi/kazıklarla (r≈26) çakışmayı önlemek için temiz ofset seç
      let denWx = z.cx, denWy = z.cy;
      if (z.biome === 'goblin') {
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + 0.45;
          const cx = z.cx + Math.cos(ang) * 54;
          const cy = z.cy + Math.sin(ang) * 44;
          if (zoneAtLogical(this.continent, cx, cy) === zid) {
            denWx = Number(cx.toFixed(1));
            denWy = Number(cy.toFixed(1));
            break;
          }
        }
      }
      const den = {
        zoneId: zid,
        denWx,
        denWy,
        hp: 450,
        maxHp: 450,
        destroyed: false,
        maxWolves,
        hunger: 16 + (zid % 5) * 4,
        raidState: 'idle',        // 'idle' | 'prowling_solo' | 'howling_gather' | 'raiding_pack' | 'retreating'
        raidTimer: 0,
        raidCooldown: 14 + (zid % 4) * 5,
        targetPlayerId: null,
        targetZoneId: -1,
        targetWx: denWx,
        targetWy: denWy,
        targetStructId: null,
        alphaId: null,
        raiderIds: new Set(),
        killsInRaid: 0,
        initialRaiders: 0,
        howlBuffUntil: 0,
        respawnTimer: 0,
        howlCd: 0,
      };
      this.wolfDens.push(den);
      this._spawnWolfPack(den);
    }
  }

  _spawnWolfPack(den) {
    if (den.destroyed) return;
    den.alphaId = null;
    for (let i = 0; i < den.maxWolves; i++) {
      const isAlpha = i === 0;
      // Mağara ağzının önünde (güney/ön yarım çember) temiz doğuş — kaya gövdesine gömülmez!
      const ang = (isAlpha ? 0.85 : (-0.35 + (i / Math.max(1, den.maxWolves - 1)) * Math.PI * 1.45)) + (den.zoneId * 0.17);
      const rad = isAlpha ? 32 : (36 + (i % 2) * 14);
      let wx = den.denWx + Math.cos(ang) * rad;
      let wy = den.denWy + Math.sin(ang) * rad * 0.85;
      if (zoneAtLogical(this.continent, wx, wy) !== den.zoneId) {
        wx = den.denWx + 26;
        wy = den.denWy + 20;
        if (zoneAtLogical(this.continent, wx, wy) !== den.zoneId) {
          wx = den.denWx;
          wy = den.denWy;
        }
      }
      const u = this._createUnit({
        ownerId: 'wild',
        teamId: 'wild',
        kind: isAlpha ? 'wolf_alpha' : 'wolf',
        wx,
        wy,
        denZoneId: den.zoneId,
        denWx: den.denWx,
        denWy: den.denWy,
      });
      if (isAlpha) den.alphaId = u.id;
    }
  }

  _createUnit({ ownerId, teamId, kind, wx, wy, squad = 0, denZoneId = null, denWx = 0, denWy = 0, fx = 0, fy = 1, vetLvl = 1, statMult = 1.0 }) {
    const st = UNIT_STATS[kind] || UNIT_STATS.soldier;
    const zid = zoneAtLogical(this.continent, wx, wy);
    const mult = Math.max(1.0, Number(statMult) || 1.0);
    const maxHp = Math.round(st.hp * mult);
    const u = {
      id: this.nextUnitId++,
      ownerId,
      teamId,
      kind,
      wx,
      wy,
      targetWx: wx,
      targetWy: wy,
      anchorWx: wx,
      anchorWy: wy,
      moveOrder: false,
      attackMove: true,
      forceMove: false,
      stance: ownerId === 'wild' ? 'aggressive' : 'defensive',
      assignedZoneId: zid,
      provokedUntil: 0,
      lastAttackerId: null,
      chaseNoHitTime: 0,
      _chaseTargetId: null,
      isGarrisoned: false,
      path: null,
      pathIdx: 0,
      repathCd: 0,
      stuckTicks: 0,
      cmdGroupId: 0,
      groupSpeed: 0,
      cmdDestWx: wx,
      cmdDestWy: wy,
      cmdFx: fx,
      cmdFy: fy,
      targetUnitId: null,
      targetStructId: null,
      targetDenZoneId: null,
      manualTarget: null,       // 'unit' | 'struct' | 'den' | null
      breachStructId: null,     // Yolu tıkayan geçici düşman duvarı (targetStructId asla ezilmez!)
      bodyBlockUnitId: null,    // Kule/İn kuşatmasında sıkışan yakın dövüşçünün bitişik engel hedefi
      manualOriginWx: wx,
      manualOriginWy: wy,
      engagedTargetId: null,
      wolfRole: 'idle',         // 'idle' | 'solo' | 'pack' | 'retreat'
      stoneBlockedTime: 0,
      howlBuffUntil: 0,
      runTime: 0,
      squad,
      hp: maxHp,
      maxHp,
      vetLvl: Math.max(1, Math.min(5, Math.floor(vetLvl) || 1)),
      dmgMult: mult,
      winterSick: false,
      atkTimer: Math.random() * 0.25,
      hurtUntil: 0, flinchUntil: 0,
      state: 'idle',
      fx,
      fy,
      zoneId: zid,
      _fromZid: -1,             // bir önceki bölgesi: oraya geri dönüş hep açıktır (_gated)
      _openZid: zid,            // en son durduğu, karakolla kilitli olmayan bölge
      denZoneId,
      denWx,
      denWy,
      patrolTimer: 1.5 + Math.random() * 3.5,
      alerted: false,
      // Sonradan yazılan bütün alanlar da doğuşta, aynı sırayla açılır (undefined = hiç yazılmamış). Yoksa her birim başka
      // biçimde bir nesne olur, V8 _tickUnits'i derleyip derleyip atar ve tik yorumlayıcıda kalır (300 birimde 113 biçim ölçüldü).
      hero: undefined, homeCampId: undefined, fightAt: undefined, regenState: undefined, iceTime: undefined,
      _yonTik: undefined, _yurFx: undefined, _yurFy: undefined, _cepheSeq: undefined,       // _faceTogether
      cmdSeq: undefined, cmdMixed: undefined, pace: undefined, followHero: undefined,
    };
    // Alanlar bilerek ayrı atanır: tek yazımda ~128 alanı aşan nesneyi V8 yavaş (sözlük) biçimde tutar, savaş tiki 2 katına çıkar. Yeni alanı buraya ekle
    u.staggerUntil = u.wallUntil = u.cryUntil = u.ralUntil = u.ralSeq = u.trappedUntil = undefined;
    u.cast = u.ralHit = u.wallBy = u.stdBy = u.stdHealAt = u.firmUntil = undefined;   // heroes/abilities.js: hazırlık, borunun ilk vuruşu, duvarı ve sancağı veren
    u.dash = u.ctl = u.fpAtk = u.fpStunAt = u.fpRest = u.fpCrowd = u._followState = undefined;
    u.posX = u.posY = u.posAt = u.posFrom = undefined;
    u._hitZone = u._tgtId = u._narrow = u._softUntil = u._pushTick = u._pushBy = undefined;
    u._preWx = u._preWy = u._jitN = u._jitX = u._jitY = undefined;
    u._oscTimer = u._oscWx = u._oscWy = u._settleStall = u._settleD = undefined;
    u._pathGoalWx = u._pathGoalWy = u._pathJob = u._corridor = u._rem = undefined;
    u._route = u._routeIdx = u._routeSlide = u._rejoinAt = u._rejoinCount = u._resumeSeq = undefined;
    u._jamSeq = u._jamX = u._jamY = u._jamT = u._jam = u._wallBlockTicks = undefined;
    u._contactSeq = u._contactAt = u._cavHoldSeq = u._cavHoldAt = u._kiteIgnoreId = u._kiteIgnoreUntil = undefined;
    // heroes/fp_crowd.js: komutan gözünün çevresindeki kalabalık
    u._fpPhase = u._fpKey = u._fpRel = u._fpT = u._fpD = u._fpAt = u._fpAng = undefined;
    u._fpLast = u._fpBack = u._fpX = u._fpZ = u._fpVx = u._fpVz = u._fpR = undefined;
    u._fpRow = u._fpTo = u._fpWalk = u._fpStuck = u._fpStun = u._fpFromX = u._fpFromY = undefined;
    u._fpFree = u._fpBow = u._fpOwn = u._fpHurt = u._fpHit = u._fpSpare = u._fpBody = undefined;
    this.units.set(u.id, u);
    return u;
  }

  _countPlayerUnits(playerId) {
    let n = 0;
    for (const u of this.units.values()) if (u.ownerId === playerId && Heroes.countsTowardArmy(u)) n++;
    return n;
  }

  /** Bölgenin okyanusa değil kara komşularına / kıta merkezine bakan cephe açısı */
  _getZoneFrontAngle(zoneId) {
    const z = this.continent.zones[zoneId];
    if (!z) return Math.PI * 0.5;
    let vx = 0, vy = 0;
    for (const nid of z.neighbors || []) {
      const nb = this.continent.zones[nid];
      if (!nb) continue;
      const dx = nb.cx - z.cx, dy = nb.cy - z.cy;
      const d = Math.hypot(dx, dy);
      if (d > 1) { vx += dx / d; vy += dy / d; }
    }
    if (Math.hypot(vx, vy) < 0.05) {
      vx = this.continent.worldW * 0.5 - z.cx;
      vy = this.continent.worldH * 0.5 - z.cy;
    }
    return Math.atan2(vy, vx);
  }

  /** Verilen koordinat herhangi bir katı binanın veya (dost/düşman) duvarın dışlama yarıçapı içinde mi? */
  _isInsideSolidStruct(wx, wy, ownerId, teamId, extraPad = 4) {
    for (const p of this.players.values()) {
      if (p.eliminatedAt) continue;
      for (const st of p.structures) {
        if (st.hp <= 0) continue;
        const sp = structLogicalCenter(st);
        const isWall = st.code === 1 || st.code === 2;
        const r = isWall ? (8.2 + Math.min(extraPad, 3.1)) : (structExclRadius(st.code) + extraPad);
        if ((wx - sp.lx) ** 2 + (wy - sp.ly) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  /** Binanın dışlama çemberinin hemen dışındaki temiz kapı çıkış noktası: önden başlayarak bölge içinde DOOR_ROOM hücrelik yere açılan ilk yön */
  _pickSpawnDoor(st, ownerId, teamId) {
    const sp = structLogicalCenter(st);
    const frontAng = this._getZoneFrontAngle(st.zoneId);
    const rOut = structExclRadius(st.code) + 9.5;
    const offsets = [0, 0.45, -0.45, 0.95, -0.95, 1.5, -1.5, 2.1, -2.1, 2.6, -2.6, Math.PI];
    let tight = null, room = 0;   // hiçbir yön geniş değilse en genişi
    for (const off of offsets) {
      const ang = frontAng + off;
      const lx = sp.lx + Math.cos(ang) * rOut;
      const ly = sp.ly + Math.sin(ang) * rOut;
      if (zoneAtLogical(this.continent, lx, ly) === st.zoneId && !this.nav.isTerrainBlocked(lx, ly, this.lakesFrozen) && !this._isInsideSolidStruct(lx, ly, ownerId, teamId, 2)) {
        const n = this.nav.zoneReach(lx, ly, st.zoneId, this.lakesFrozen, DOOR_ROOM).size;
        if (n >= DOOR_ROOM) return { wx: lx, wy: ly };
        if (n > room) { room = n; tight = { wx: lx, wy: ly }; }
      }
    }
    if (tight) return tight;
    // Çevresi sınır, dağ ya da binayla kapalı: önce kendi bölgesindeki en yakın açık hücre
    const own = this.nav.findNearestWalkable(sp.lx, sp.ly, this.lakesFrozen, teamId, 16, st.zoneId);
    if (zoneAtLogical(this.continent, own.wx, own.wy) === st.zoneId && !this.nav.isSolidAt(own.wx, own.wy)) return { wx: own.wx, wy: own.wy };
    const near = this.nav.findNearestWalkable(sp.lx + Math.cos(frontAng) * rOut, sp.ly + Math.sin(frontAng) * rOut, this.lakesFrozen, teamId, 10);
    return { wx: near.wx, wy: near.wy };
  }

  /** Kıyı, dağ, göl veya bina/duvar engeline denk gelen formasyon yuvasını tek piksele yığmadan merkeze kademeli geri çeker */
  _resolveValidSlotPos(cx, cy, slotWx, slotWy, ownerId, teamId, pad = 2, fallbackIdx = 0, taken = null, turf = null) {
    const TAKEN_MIN = 12.5;
    const free = (x, y) => {
      if (!taken || !taken.length) return true;
      for (let i = 0; i < taken.length; i++) {
        const dx = taken[i].wx - x, dy = (taken[i].wy - y) / FORM_ISO_Y;
        if (dx * dx + dy * dy < TAKEN_MIN * TAKEN_MIN) return false;
      }
      return true;
    };
    const centerZid = turf ? turf.zid : zoneAtLogical(this.continent, cx, cy);
    const isOkBase = (x, y) => {
      const zz = zoneAtLogical(this.continent, x, y);
      if (zz < 0 || (centerZid >= 0 && zz !== centerZid)) return false;
      if (turf && !turf.reach.has(this.nav.toCell(x, y).idx)) return false;
      return !this._slotBlocked(x, y, ownerId, teamId, pad);
    };
    const isOk = (x, y) => free(x, y) && isOkBase(x, y);
    const out = (pos) => { if (taken) taken.push(pos); return pos; };
    if (isOk(slotWx, slotWy)) return out({ wx: slotWx, wy: slotWy });
    // Engelli yuva: önce yuvanın kendi çevresinde boş bir nokta ara (merkeze çekip başka yuvanın üstüne yığma)
    for (let ring = 1; ring <= 3; ring++) {
      const r = ring * 9;
      for (let k = 0; k < 8; k++) {
        const ang = (fallbackIdx * 0.785398) + k * 0.785398;
        const tx = slotWx + Math.cos(ang) * r;
        const ty = slotWy + Math.sin(ang) * r * FORM_ISO_Y;
        if (isOk(tx, ty)) return out({ wx: tx, wy: ty });
      }
    }
    for (const t of [0.8, 0.6, 0.4, 0.2]) {
      const tx = cx + (slotWx - cx) * t;
      const ty = cy + (slotWy - cy) * t;
      if (isOk(tx, ty)) return out({ wx: tx, wy: ty });
    }
    for (let step = 1; step <= 24; step++) {
      const ang = (fallbackIdx * 0.785398) + step * 0.62;
      const r = 9 + step * 5.5;
      const tx = cx + Math.cos(ang) * r;
      const ty = cy + Math.sin(ang) * r * FORM_ISO_Y;
      if (isOk(tx, ty)) return out({ wx: tx, wy: ty });
    }
    if (turf) {
      // Çok sıkışık: bölgede kapıya en yakın boş hücre; hepsi doluysa sıkışır ama bölgeden çıkmaz
      const cells = [];
      for (const i of turf.reach) {
        const q = this.nav.cellCenter(i % this.nav.cols, (i / this.nav.cols) | 0);
        if (!isOkBase(q.wx, q.wy)) continue;
        if (free(q.wx, q.wy)) return out({ wx: q.wx, wy: q.wy });
        cells.push(q);
      }
      const q = cells.length ? cells[fallbackIdx % cells.length] : turf.door;
      return out({ wx: q.wx, wy: q.wy });
    }
    const near = this.nav.findNearestWalkable(cx, cy, this.lakesFrozen, teamId, 12);
    return out({ wx: near.wx, wy: near.wy });
  }

  /**
   * Nokta dizilişte yuva olamaz mı: dağ/su, bina, sur ya da in kayası. Payı bina itmesinin (_resolveStructurePush) en geniş
   * yarıçapıdır ve A* ızgarasına da sorulur; yoksa asker girilemeyen hücredeki yuvasına hiç varamaz, orada titrer.
   */
  _slotBlocked(x, y, ownerId, teamId, pad = 2) {
    if (this.nav.isTerrainBlocked(x, y, this.lakesFrozen) || this.nav.isSolidAt(x, y)) return true;
    for (const den of this.wolfDens) {
      const r = (den.destroyed ? 18 : 22) + SLOT_CLEAR;
      if ((x - den.denWx) ** 2 + (y - den.denWy) ** 2 < r * r) return true;
    }
    return this._isInsideSolidStruct(x, y, ownerId, teamId, Math.max(pad, SLOT_CLEAR));
  }

  /**
   * Tüm birliğin yuvalarını üst üste binmeyecek biçimde yerleştirir: önce yuvası boş olanlar yerini alır,
   * sonra dağa / binaya / sınır ötesine düşenler kalan boşluklara dağıtılır. Dönen: birim id -> { wx, wy }
   * Yuvalar (cx, cy)'nin bölgesinde kalır; turf (_musterTurf) verilirse o üssün bölgesinde ve kapısından yürünebilen yerde.
   */
  _resolveSlots(list, slots, cx, cy, ownerId, teamId, pad = 2, turf = null) {
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    const centerZid = turf ? turf.zid : zoneAtLogical(this.continent, cx, cy);
    const taken = turf?.busy ? turf.busy.slice() : [], out = new Map(), blocked = [];
    list.forEach((u, idx) => {
      const s = slots.get(u.id) || { wx: cx, wy: cy };
      const zz = zoneAtLogical(this.continent, s.wx, s.wy);
      const open = zz >= 0 && (centerZid < 0 || zz === centerZid)
        && !this._slotBlocked(s.wx, s.wy, ownerId, teamId, pad);
      if (open) out.set(u.id, this._resolveValidSlotPos(cx, cy, s.wx, s.wy, ownerId, teamId, pad, idx, taken, turf));
      else blocked.push([u, s, idx]);
    });
    for (const [u, s, idx] of blocked) out.set(u.id, this._resolveValidSlotPos(cx, cy, s.wx, s.wy, ownerId, teamId, pad, idx, taken, turf));
    return out;
  }

  /** Üssün dizilme alanı: kendi bölgesinin, kapısından bölge dışına çıkmadan yürünebilen kısmı */
  _musterTurf(st, ownerId, teamId) {
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    const door = this._pickSpawnDoor(st, ownerId, teamId);
    return { zid: st.zoneId, door, reach: this.nav.zoneReach(door.wx, door.wy, st.zoneId, this.lakesFrozen), busy: null };
  }

  /**
   * Üssün `dist` birim önünde dizilme merkezi. Orası sınırın ötesine, dağa ya da binaya geliyorsa alan içinde en çok yer
   * bulunan en yakın yön; hiçbiri olmuyorsa kapıya en yakın uygun hücre. Asker sayısına bakmaz: birlik büyüdükçe yer değiştirmez.
   */
  _musterSpot(turf, base, ang, dist, ownerId, teamId) {
    const ok = (x, y) => zoneAtLogical(this.continent, x, y) === turf.zid && turf.reach.has(this.nav.toCell(x, y).idx) && !this._slotBlocked(x, y, ownerId, teamId);
    let best = null;
    for (const r of [dist, dist + 12, dist + 24, dist - 8]) {
      for (const off of [0, 0.45, -0.45, 0.95, -0.95, 1.5, -1.5, 2.1, -2.1, Math.PI]) {
        const fx = Math.cos(ang + off), fy = Math.sin(ang + off), wx = base.lx + fx * r, wy = base.ly + fy * r;
        if (!ok(wx, wy)) continue;
        let room = 0;
        for (const lat of [-16, 0, 16]) for (const dep of [-12, 0, 12]) {
          if (ok(wx - fy * lat + fx * dep, wy + (fx * lat + fy * dep) * FORM_ISO_Y)) room++;
        }
        const score = room * 10 - Math.abs(off) * 6 - Math.abs(r - dist) * 0.3;
        if (!best || score > best.score) best = { score, wx, wy };
      }
    }
    if (best) return best;
    for (const i of turf.reach) {
      const q = this.nav.cellCenter(i % this.nav.cols, (i / this.nav.cols) | 0);
      if (ok(q.wx, q.wy)) return q;
    }
    return turf.door;
  }

  /** Belirtilen bölgede oyuncunun aktif Ana Kalesi (99) veya Sınır Karakolu (17) var mı? */
  _hasZoneAnchor(p, zid) {
    if (!p || zid < 0) return false;
    return p.structures.some((s) => s.zoneId === zid && (s.code === 99 || s.code === 17) && s.hp > 0);
  }

  /**
   * Bölge başına yapı türü sınırı.
   *  • Ana Kale bölgesi: eski kurallar (kamp türü başına maxPerZone + Atlı/Okçu toplam MAX_BARRACKS_PER_ZONE; kule sınırsız).
   *  • Karakol bölgesi: her yapı türünden (kışla, hizmet kampı, savunma kulesi) Karakol seviyesi kadar
   *    (Sv.1 → 1, Sv.2 → 2 …). Duvarlar (1..2) parça olduğu için sınırsız.
   * Dönen: null (sınırsız) ya da { max, have, outpostLv, label }
   */
  _zoneTypeLimit(p, zid, code) {
    if (!p || zid < 0) return null;
    const isTower = code >= 3 && code <= MAX_TIER;
    const isCampType = code >= 11 && code <= 16;
    if (!isTower && !isCampType) return null;
    // Savunma kuleleri Karakol seviyesine bağlı değildir: sahip olunan her bölgeye sınırsız eklenebilir
    if (isTower) return null;
    const hasCastle = p.structures.some((s) => s.zoneId === zid && s.code === 99 && s.hp > 0);
    // Yükselmekte olan (evrim sürecindeki) kule hedef türüyle sayılır
    const have = p.structures.filter((s) => s.zoneId === zid && s.hp > 0 && (s.upg?.toCode ? s.upg.toCode : s.code) === code).length;
    const label = isTower ? (TIERS[code]?.label || 'Kule') : (CAMPS[code]?.label || 'Yapı');
    if (!hasCastle) {
      const op = p.structures.find((s) => s.zoneId === zid && s.code === 17 && s.hp > 0);
      if (!op) return null;
      const lv = Math.max(1, Math.min(5, op.level || 1));
      return { max: lv * ECONOMY_CONFIG.OUTPOST_CONFIG.buildPerTypePerLvl, have, outpostLv: lv, label };
    }
    if (isTower) return null;
    return { max: CAMPS[code].maxPerZone, have, outpostLv: 0, label };
  }

  /** Sınır dolu ise oyuncuya gösterilecek açıklayıcı uyarı; değilse null */
  _zoneLimitError(p, zid, code) {
    const lim = this._zoneTypeLimit(p, zid, code);
    if (!lim || lim.have < lim.max) return null;
    if (lim.outpostLv > 0) {
      return lim.outpostLv >= 5
        ? `Sv.5 Karakol bölgesinde en fazla ${lim.max} ${lim.label} olabilir (${lim.have}/${lim.max}). Mevcut yapıları yükseltebilirsin.`
        : `Sv.${lim.outpostLv} Karakol bu bölgede her yapıdan ${lim.max} tane izin verir (${lim.label} ${lim.have}/${lim.max}). Bir tane daha için Karakolu Sv.${lim.outpostLv + 1}${lim.outpostLv + 1 === 2 ? "'ye" : "'e"} yükselt.`;
    }
    return `Bu bölgede en fazla ${lim.max} ${lim.label} olabilir.`;
  }

  /**
   * Yolun kaçınacağı bölgeler (navgrid.js → AVOID_COST): 1 düşman, 2 sahipsiz, 3 çıkılan / varılan düşman bölgesi.
   * 3 de cezalıdır: ordu hedef bölgeye uzak kenarından girip içini boydan boya geçmesin, kendi toprağından en yakın yere kadar gelsin.
   */
  _buildAvoidZones(ownerId, teamId, startZid, destZid) {
    if (!ownerId || ownerId === 'wild') return null;
    const n = this.continent.zones.length;
    const mask = new Uint8Array(n);
    let any = false;
    for (let zi = 0; zi < n; zi++) {
      const zo = this.zoneOwners[zi], end = zi === startZid || zi === destZid;
      if (zo === ownerId || (end && (!zo || startZid === destZid))) continue;
      if (!zo) {
        // Sahipsiz (tarafsız) bölge: kurt/vahşi risk -> kendi bölgelerinden dolanmak tercih edilir (hafif ceza)
        mask[zi] = 2;
        any = true;
        continue;
      }
      const op = this.players.get(zo);
      if (op && this._isFoe(ownerId, teamId, op.id, op.teamId)) {
        mask[zi] = end ? 3 : 1;
        any = true;
      }
    }
    return any ? mask : null;
  }

  /**
   * Takımın gözünden sınır kuralları (tik başına bir kez kurulur):
   *  foe[z] = 1: düşman toprağı.
   *  gates[a * n + b] = 1: a'daki düşman karakolu ayaktayken a'dan b'ye geçilmez. b, o düşmanın kalesine bir adım daha yakın bölgedir;
   *  yana, dışarıya ve dost toprağına geçiş serbesttir. Böylece karakollar düşmeden Ana Kale'ye koşulamaz.
   *  locked[a] = 1: a'dan içeriye kapalı geçiş var.
   */
  _turf(u) {
    let T = this._turfs.get(u.teamId);
    if (T && T.stamp === this._turfStamp) return T;
    const n = this.continent.zones.length, links = this.nav.zoneLinks(this.lakesFrozen);
    const foe = new Uint8Array(n), gates = new Uint8Array(n * n), locked = new Uint8Array(n), depths = new Map();
    let anyFoe = false, anyGate = false;
    for (let z = 0; z < n; z++) {
      const op = this.zoneOwners[z] ? this.players.get(this.zoneOwners[z]) : null;
      if (!op || !this._isFoe(u.ownerId, u.teamId, op.id, op.teamId)) continue;
      foe[z] = 1; anyFoe = true;
      if (!op.structures.some((s) => s.code === 17 && s.zoneId === z && s.hp > 0)) continue;
      let D = depths.get(op.teamId);
      if (!D) depths.set(op.teamId, D = this._castleDepth(op.teamId, links));
      for (let b = 0; b < n; b++) {
        if (!links[z * n + b] || D[b] >= D[z]) continue;
        const o = this.zoneOwners[b] ? this.players.get(this.zoneOwners[b]) : null;
        if (o && o.teamId === u.teamId) continue;
        gates[z * n + b] = 1; locked[z] = 1; anyGate = true;
      }
    }
    const eq = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    // Kural değişmediyse eski diziler kalır: ortak rota alanları (navgrid) yeniden taranmaz
    if (T && !!T.foe === anyFoe && !!T.gates === anyGate && (!anyFoe || eq(foe, T.foe)) && (!anyGate || eq(gates, T.gates))) { T.stamp = this._turfStamp; return T; }
    T = { stamp: this._turfStamp, foe: anyFoe ? foe : null, gates: anyGate ? gates : null, locked, exits: new Map() };
    this._turfs.set(u.teamId, T);
    return T;
  }

  /** Bölgelerin takımın en yakın kalesine karadan kaç bölge uzakta olduğu */
  _castleDepth(teamId, links) {
    const n = this.continent.zones.length, D = new Int16Array(n).fill(999), q = [];
    for (const p of this.players.values()) if (p.teamId === teamId && !p.eliminatedAt && p.homeZoneId >= 0) { D[p.homeZoneId] = 0; q.push(p.homeZoneId); }
    for (let h = 0; h < q.length; h++) for (let b = 0; b < n; b++) if (links[q[h] * n + b] && D[b] === 999) { D[b] = D[q[h]] + 1; q.push(b); }
    return D;
  }

  /** Kapalı geçişler, takım başına [a, b, a, b, …]: istemci yol çizgisinde ve komutan gözünde aynı kuralı uygular */
  _gateList() {
    this._turfStamp++;
    const out = {}, n = this.continent.zones.length;
    for (const p of this.players.values()) {
      if (p.eliminatedAt || out[p.teamId]) continue;
      const T = this._turf({ ownerId: p.id, teamId: p.teamId });
      if (!T.gates) continue;
      if (!T.list) { T.list = []; for (let i = 0; i < T.gates.length; i++) if (T.gates[i]) T.list.push((i / n) | 0, i % n); }
      out[p.teamId] = T.list;
    }
    return out;
  }

  /** Birim için o an kapalı geçişler: geldiği bölgeye ve son açık bölgesine dönüş her zaman serbesttir */
  _gatesFrom(u) {
    if (u.ownerId === 'wild') return null;
    const T = this._turf(u), z = u.zoneId, n = this.continent.zones.length;
    if (!T.gates || z < 0 || !T.locked[z]) return T.gates;
    const a = u._fromZid, b = u._openZid;
    if (!((a >= 0 && T.gates[z * n + a]) || (b >= 0 && T.gates[z * n + b]))) return T.gates;
    const key = (z * n + a + 1) * n + b + 1;
    let g = T.exits.get(key);
    if (!g) {
      g = T.gates.slice();
      if (a >= 0) g[z * n + a] = 0;
      if (b >= 0) g[z * n + b] = 0;
      T.exits.set(key, g);
    }
    return g;
  }

  /** Birim bulunduğu bölgeden nz'ye geçemez mi (önündeki karakol ayakta)? */
  _gated(u, nz) {
    if (u.ownerId === 'wild' || nz === u.zoneId || u.zoneId < 0 || nz < 0 || nz === u._fromZid || nz === u._openZid) return false;
    const G = this._turf(u).gates;
    return !!G && G[u.zoneId * this.continent.zones.length + nz] === 1;
  }

  _canEnter(u, nz) {
    return canStepIntoZone(u, nz) && !this._gated(u, nz);
  }

  /** Üssünün önünde toplanan asker mi (yürüyüş emri oyuncudan değildir): kendi bölgesinin içinde kalır */
  _musters(u) {
    return !!(u.homeCampId || u.isGarrisoned) && u.zoneId >= 0 && u.zoneId === u.assignedZoneId;
  }

  /** İtişme birimi nz'ye taşırabilir mi */
  _canPush(u, nz) {
    return (nz === u.zoneId || !this._musters(u)) && this._canEnter(u, nz);
  }

  /** Bu bölge dışındaki her yeri kaçınılacak sayan maske (_buildAvoidZones biçiminde) */
  _onlyZone(zid) {
    const all = this._onlyZones || (this._onlyZones = []);
    return all[zid] || (all[zid] = new Uint8Array(this.continent.zones.length).fill(1).fill(0, zid, zid + 1));
  }

  _setZone(u, z) {
    if (z >= 0 && z !== u.zoneId) { u._fromZid = u.zoneId; u.zoneId = z; }
    if (u.ownerId !== 'wild' && u.zoneId >= 0 && !this._turf(u).locked[u.zoneId]) u._openZid = u.zoneId;
  }

  /** Birim noktayı görüyor mu: arada engel, kapalı geçiş ya da düşman toprağı yok (ikisinin içinde bulunduğu bölge sayılmaz) */
  _seesPoint(u, x, y, rad) {
    const tIdx = this.nav._teamIdx(u.teamId);
    if (u.ownerId === 'wild') return this.nav.hasWideClearLine(u.wx, u.wy, x, y, rad, tIdx, this.lakesFrozen);
    let foe = this._turf(u).foe, free = -1;
    if (this._musters(u) && zoneAtLogical(this.continent, x, y) === u.zoneId) foe = this._onlyZone(u.zoneId);
    if (foe) {
      const z = zoneAtLogical(this.continent, x, y);
      if (z >= 0 && foe[z]) free = z;
      if (u.zoneId >= 0 && foe[u.zoneId] && free !== u.zoneId) {
        if (free < 0) free = u.zoneId;
        else if (Math.hypot(x - u.wx, y - u.wy) > 60) return false;
        else foe = null;
      }
    }
    return this.nav.hasWideClearLine(u.wx, u.wy, x, y, rad, tIdx, this.lakesFrozen, foe, free, this._gatesFrom(u));
  }

  /** Ordu hedefe ancak ayaktaki bir düşman karakolunun arkasına geçerek varabiliyorsa yolundaki ilk karakol; yoksa null */
  _gateOnWay(p, list, gx, gy) {
    this._turfStamp++;
    const lead = this._groupLead(list), gates = this._gatesFrom(lead);
    if (!gates) return null;
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    const nav = this.nav, n = this.continent.zones.length;
    const goal = nav.findNearestWalkable(gx, gy, this.lakesFrozen, p.teamId, 14);
    const cost = nav._costGrid(nav._teamIdx(p.teamId), this.lakesFrozen, true, false);
    if (nav.canReach(nav.toCell(lead.wx, lead.wy).idx, goal.idx, cost, gates)) return null;
    const avoidZones = this._buildAvoidZones(p.id, p.teamId, lead.zoneId, zoneAtLogical(this.continent, goal.wx, goal.wy));
    const pts = nav.findPath(lead.wx, lead.wy, goal.wx, goal.wy, { teamId: p.teamId, lakesFrozen: this.lakesFrozen, avoidZones, maxExpansions: 45000 });
    let px = lead.wx, py = lead.wy, pz = lead.zoneId;
    for (const pt of pts) {
      const k = Math.max(1, Math.ceil(Math.hypot(pt.wx - px, pt.wy - py) / 5));
      for (let i = 1; i <= k; i++) {
        const z = zoneAtLogical(this.continent, px + (pt.wx - px) * i / k, py + (pt.wy - py) * i / k, pz);
        if (z < 0 || z === pz) continue;
        if (pz >= 0 && gates[pz * n + z]) {
          const st = this.players.get(this.zoneOwners[pz])?.structures.find((q) => q.code === 17 && q.zoneId === pz && q.hp > 0);
          return st || null;
        }
        pz = z;
      }
      px = pt.wx; py = pt.wy;
    }
    return null;
  }

  /** Hedef ayaktaki karakolun arkasında: ordu önce o karakola yürür. Döner: emrin cevabı ya da null (yol açık) */
  _orderGate(p, list, gx, gy) {
    const st = this._gateOnWay(p, list, gx, gy);
    if (!st) return null;
    const c = structLogicalCenter(st);
    const r = this.handleCommandUnits(p.id, { unitIds: list.map((u) => u.id), targetStructId: st.id }, true);
    return r.error ? r : { ...r, blockedBy: { structId: st.id, zoneId: st.zoneId, wx: Number(c.lx.toFixed(1)), wy: Number(c.ly.toFixed(1)) } };
  }

  /** Tek birim için duvar, dağ, donmamış göl ve düşman bölgelerinin etrafından güvenli A* yolu hesaplar */
  _assignUnitPath(u, goalWx, goalWy, { allowBreach = true } = {}) {
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    const isWild = u.ownerId === 'wild';
    const startZid = zoneAtLogical(this.continent, u.wx, u.wy, u.zoneId);
    const destZid = zoneAtLogical(this.continent, goalWx, goalWy);
    const local = startZid === destZid && this._musters(u);   // komşu bölgeden kestirme yapmaz
    const avoidZones = isWild ? null : local ? this._onlyZone(startZid) : this._buildAvoidZones(u.ownerId, u.teamId, startZid, destZid);
    const pts = this.nav.findPath(u.wx, u.wy, goalWx, goalWy, {
      teamId: u.teamId,
      lakesFrozen: this.lakesFrozen,
      allowBreach: allowBreach && !u.forceMove,
      isWild,
      avoidZones,
      gates: this._gatesFrom(u),
      maxExpansions: avoidZones ? 45000 : 16000, // bölge cezalı arama daha çok hücre açar; yarım rota kalmasın
    });
    u.path = pts;
    u.pathIdx = 0;
    u._pathGoalWx = goalWx;
    u._pathGoalWy = goalWy;
    u.repathCd = 0.55 + Math.random() * 0.25;
    u.stuckTicks = 0;
  }

  /**
   * Orduya yürüyüş rotası: birbirine yakın askerler kümelenir (önderin 300 birim çevresi), her küme TEK ortak koridor izler.
   * Haritaya dağılmış orduda her askere ayrı A* çizmek tek tikte 100+ ms sürüyordu; şimdi küme başına bir arama yapılır,
   * tik bütçesini aşan kümeler birkaç tik içinde sırayla rotalanır (_pathQueue).
   */
  _assignGroupPaths(list, cx, cy, teamId, { allowBreach = true } = {}) {
    if (!list.length) return;
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    for (const u of list) { u._route = null; u._routeIdx = 0; u._rejoinAt = -1; u._rejoinCount = 0; u._routeSlide = 0; u._pathJob = null; u._jam = 0; u._corridor = 0; u.pace = 0; }

    if (list.length === 1) {
      const u = list[0];
      this._assignUnitPath(u, u.targetWx, u.targetWy, { allowBreach });
      return;
    }

    const FAR_FROM_GROUP = 300;
    const budget = this.nav.work + PATH_WORK_PER_TICK;
    let rest = list;
    while (rest.length) {
      const lead = this._groupLead(rest);
      const near = [], far = [];
      for (const u of rest) (u === lead || Math.hypot(u.wx - lead.wx, u.wy - lead.wy) <= FAR_FROM_GROUP ? near : far).push(u);
      if (rest === list || this.nav.work < budget) this._assignCorridor(near, lead, cx, cy, teamId, allowBreach);
      else {
        const job = { list: near, cx, cy, teamId, allowBreach };
        for (const u of near) { u.path = null; u.pathIdx = 0; u._pathJob = job; }
        this._pathQueue.push(job);
      }
      rest = far;
    }
  }

  /** Rota sırası: tik bütçesi yettikçe bekleyen kümelerin koridorunu çizer (arada yeni emir alan / ölen asker düşer) */
  _flushPathQueue() {
    while (this._pathQueue.length && this.nav.work < PATH_WORK_PER_TICK) {
      const job = this._pathQueue.shift();
      const list = job.list.filter((u) => u._pathJob === job && u.hp > 0 && u.moveOrder && this.units.has(u.id));
      for (const u of job.list) if (u._pathJob === job) u._pathJob = null;
      if (list.length) this._assignCorridor(list, this._groupLead(list), job.cx, job.cy, job.teamId, job.allowBreach);
    }
  }

  /** Koridorun başlayacağı asker: ağırlık merkezine en yakın, yürünebilir konumdaki (merkez dağın içine düşebilir) */
  _groupLead(list) {
    let mx = 0, my = 0;
    for (const u of list) { mx += u.wx; my += u.wy; }
    mx /= list.length; my /= list.length;
    let lead = null, leadD2 = Infinity;
    for (const u of list) {
      if (this.nav.isTerrainBlocked(u.wx, u.wy, this.lakesFrozen)) continue;
      const d2 = (u.wx - mx) ** 2 + (u.wy - my) ** 2;
      if (d2 < leadD2) { leadD2 = d2; lead = u; }
    }
    return lead || list[0];
  }

  /**
   * Küme için TEK ortak koridor (shared A*): rota önderden hedefe bir kez hesaplanır; herkes bu omurgaya katılıp aynı
   * kolu izler (dağın iki yanına bölünme yok). Askerin kendi alt rotası yalnız omurgayı hiç göremiyorsa (omurgaya
   * katılış) çizilir. Son adım kendi formasyon yuvası.
   */
  _assignCorridor(list, lead, cx, cy, teamId, allowBreach) {
    const id = ++this._corridorSeq;
    for (const u of list) u._corridor = id;
    if (list.length === 1) {
      this._assignUnitPath(lead, lead.targetWx, lead.targetWy, { allowBreach });
      return;
    }
    const tIdx = this.nav._teamIdx(teamId);
    const lf = this.lakesFrozen;
    const ownerId = list[0].ownerId;
    const startZid = zoneAtLogical(this.continent, lead.wx, lead.wy, lead.zoneId);
    const destZid = zoneAtLogical(this.continent, cx, cy);
    const avoidZones = this._buildAvoidZones(ownerId, teamId, startZid, destZid);
    const openEnds = avoidZones && avoidZones.map((v) => (v === 3 ? 0 : v)); // çıkış ve varış bölgesinin içinde düz yürünür
    const gates = this._gatesFrom(lead);
    const anyForce = list.every((u) => u.forceMove);
    const pathOpts = { teamId, lakesFrozen: lf, allowBreach: allowBreach && !anyForce, isWild: false, avoidZones, gates };

    const backbone = this.nav.findPath(lead.wx, lead.wy, cx, cy, { ...pathOpts, maxExpansions: 45000 });
    const corridor = [{ wx: lead.wx, wy: lead.wy }, ...backbone];
    const last = corridor.length - 1; // varış merkezi (gerekirse en yakın yürünebilir hücreye çekilmiş)
    const dest = corridor[last];
    // Koridoru göremeyen asker önderin çıkış noktasına geri yürümez: koridorun ~200 birim ilerisine bağlanır
    let gate = 0, gatePt = corridor[0];
    for (let run = 0; gate < last && run < 200; gate++) {
      const a = corridor[gate], b = corridor[gate + 1], len = Math.hypot(b.wx - a.wx, b.wy - a.wy);
      const k = len > 0 ? Math.min(1, (200 - run) / len) : 1;
      gatePt = { wx: a.wx + (b.wx - a.wx) * k, wy: a.wy + (b.wy - a.wy) * k };
      run += len;
      if (k < 1) break;
    }

    // Koridoru göremeyen askerler önderden uzağa doğru işlenir: önceki komşusunun çıkış yolunu görüyorsa onu izler
    const heads = [];
    const order = [...list].sort((a, b) => (a.wx - lead.wx) ** 2 + (a.wy - lead.wy) ** 2 - (b.wx - lead.wx) ** 2 - (b.wy - lead.wy) ** 2);
    for (const u of order) {
      const rad = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).rad || 7;
      const eye = Math.min(rad, 5.8); // A*'ın kendi payı: iri atlı, önünü gördüğü hâlde arkadaki noktaya dönmesin
      const slot = { wx: u.targetWx, wy: u.targetWy };
      const freeZone = avoidZones && u.zoneId >= 0 && avoidZones[u.zoneId] > 1 ? u.zoneId : -1; // içinde durduğu tarafsız ya da çıkış bölgesi
      const finish = (pts) => {
        u.path = pts;
        u.pathIdx = 0;
        u._route = pts;
        u._routeIdx = 0;
        u._pathGoalWx = slot.wx;
        u._pathGoalWy = slot.wy;
        u.repathCd = 0.8 + Math.random() * 0.3;
        u.stuckTicks = 0;
      };

      // Omurga düz bir hatsa (aradaki engelsiz) ve asker yuvasını görüyorsa doğrudan yürü
      if (last <= 1 && this.nav.hasWideClearLine(u.wx, u.wy, slot.wx, slot.wy, rad, tIdx, lf, openEnds, -1, gates)) {
        finish([slot]);
        continue;
      }
      // Omurgaya katılış: askerden engelsiz görülen EN İLERİ koridor noktası (kol değiştirme yok). Önderin durduğu yer (0)
      // katılış noktası değildir: öndeki atlılar oraya geri yürüyordu; hiçbirini görmeyen kendi yolundan ileriye bağlanır
      let join = last < 2 && u === lead ? 0 : -1;
      for (let j = last - 1; j >= 1; j--) {
        if (this.nav.hasWideClearLine(u.wx, u.wy, corridor[j].wx, corridor[j].wy, eye, tIdx, lf, avoidZones, freeZone, gates)) { join = j; break; }
      }
      let pts = null;
      if (join >= 0) {
        pts = corridor.slice(join, last);
      } else {
        // Duvarın/dağın öbür yanında kalmış asker koridora alt rotayla bağlanır: komşusunun alt rotası görünüyorsa oradan,
        // yoksa kendi alt rotasıyla
        for (const h of heads) {
          let j = h.length - 1;
          while (j >= 1 && !this.nav.hasWideClearLine(u.wx, u.wy, h[j].wx, h[j].wy, eye, tIdx, lf, avoidZones, freeZone, gates)) j--;
          if (j >= 1) { pts = h.slice(j); break; }
        }
        if (!pts) {
          const h = this.nav.findPath(u.wx, u.wy, gatePt.wx, gatePt.wy, pathOpts);
          heads.push([{ wx: u.wx, wy: u.wy }, ...h]);
          pts = h;
        }
        pts = pts.concat(corridor.slice(gate + 1, last));
      }
      // Kuyruk: son ortak noktadan kendi formasyon yuvasına
      const tail = pts.length ? pts[pts.length - 1] : { wx: u.wx, wy: u.wy };
      if (this.nav.hasWideClearLine(tail.wx, tail.wy, slot.wx, slot.wy, rad, tIdx, lf, openEnds, -1, gates)) {
        pts.push(slot);
      } else {
        pts.push(dest);
        if (this.nav.hasWideClearLine(dest.wx, dest.wy, slot.wx, slot.wy, rad, tIdx, lf, openEnds, -1, gates)) pts.push(slot);
        else pts.push(...this.nav.findPath(dest.wx, dest.wy, slot.wx, slot.wy, pathOpts));
      }
      finish(pts);
    }
  }

  /** Odak hedefi az kıpırdadıysa ortak koridorun yalnız son noktası kayar (tüm tabur ayrı ayrı yeni A* çizmez) */
  _slideRouteEnd(u, dist) {
    const r = u._route;
    if (!r || !r.length || !(dist > 0)) return;
    u._routeSlide = (u._routeSlide || 0) + dist;
    if (u._routeSlide > 90) return; // hedef gerçekten yer değiştirdi: olağan rota yenileme devreye girsin
    const old = r[r.length - 1], end = { wx: u.targetWx, wy: u.targetWy };
    if (u.path && u.path !== r && u.path[u.path.length - 1] === old) u.path[u.path.length - 1] = end;
    r[r.length - 1] = end;
    u._pathGoalWx = end.wx;
    u._pathGoalWy = end.wy;
  }

  /**
   * Takılan / rotası silinen asker tek başına yeni A* çizip dağın öbür koluna sapmasın: ortak koridora
   * (u._route) engelsiz gördüğü en ileri noktadan yeniden katılır. Koridor bu hedefe ait değilse false.
   */
  _rejoinRoute(u, goalX, goalY, allowBreach = true) {
    const r = u._route;
    if (!u.moveOrder || !r || r.length < 2) return false;
    const end = r[r.length - 1];
    if (Math.hypot(end.wx - goalX, end.wy - goalY) > 22) { u._route = null; return false; }
    // Aynı koridor noktasında üst üste takılıyorsa (ör. geçit sonradan duvarla kapandı) bireysel A*'a bırak
    if (u._rejoinAt === (u._routeIdx || 0)) {
      if ((u._rejoinCount = (u._rejoinCount || 0) + 1) > 3) return false;
    } else {
      u._rejoinAt = u._routeIdx || 0;
      u._rejoinCount = 1;
    }
    const rad = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).rad || 7;
    const from = Math.max(0, (u._routeIdx || 0) - 1);
    for (let j = r.length - 1; j >= from; j--) {
      if (this._seesPoint(u, r[j].wx, r[j].wy, rad * 0.7)) {
        u.path = r.slice(j);
        u.pathIdx = 0;
        u.repathCd = 0.6 + Math.random() * 0.25;
        u.stuckTicks = 0;
        return true;
      }
    }
    // Hiçbir noktayı görmüyorsa koridorun en yakın yerine (kırık çizginin üstüne) döner; en yakın düğüme dönmek uzun
    // düz parçada askeri yüzlerce birim geri yürütüyordu
    let bj = r.length - 1, bx = end.wx, by = end.wy, bd = Infinity;
    for (let j = from; j < r.length; j++) {
      const a = r[j], b = r[j + 1] || a, vx = b.wx - a.wx, vy = b.wy - a.wy, l2 = vx * vx + vy * vy;
      const k = l2 > 0 ? Math.max(0, Math.min(1, ((u.wx - a.wx) * vx + (u.wy - a.wy) * vy) / l2)) : 0;
      const px = a.wx + vx * k, py = a.wy + vy * k, d = Math.hypot(px - u.wx, py - u.wy);
      if (d < bd) { bd = d; bj = j; bx = px; by = py; }
    }
    const head = this.nav.findPath(u.wx, u.wy, bx, by, {
      teamId: u.teamId, lakesFrozen: this.lakesFrozen, allowBreach: allowBreach && !u.forceMove, isWild: false,
      avoidZones: this._buildAvoidZones(u.ownerId, u.teamId, u.zoneId, zoneAtLogical(this.continent, bx, by)), gates: this._gatesFrom(u),
    });
    u.path = head.concat(r.slice(bj + 1));
    u.pathIdx = 0;
    u.repathCd = 0.6 + Math.random() * 0.25;
    u.stuckTicks = 0;
    return true;
  }

  /** Birimi A* ara noktaları (u.path) üzerinden akıcı biçimde ilerletir; hedef kayınca veya takılınca otomatik yeniler */
  _stepAlongPath(u, goalX, goalY, stepDist, dt, { allowBreach = true, isWild = false } = {}) {
    const st = UNIT_STATS[u.kind] || UNIT_STATS.soldier;
    const tIdx = this.nav._teamIdx(u.teamId);
    if (u._pathJob) return false; // kümesinin koridoru sırada (birkaç tik)
    const goalShifted = Number.isFinite(u._pathGoalWx) && Math.hypot(goalX - u._pathGoalWx, goalY - u._pathGoalWy) > 22;

    if (!u.path || !u.path.length || (goalShifted && (u.repathCd || 0) <= 0.35)) {
      if (!isWild && this._rejoinRoute(u, goalX, goalY, allowBreach)) {
        // ortak koridora yeniden katıldı
      } else if (!this._seesPoint(u, goalX, goalY, st.rad || 7)) {
        this._assignUnitPath(u, goalX, goalY, { allowBreach });
      } else {
        u.path = [{ wx: goalX, wy: goalY }];
        u.pathIdx = 0;
        u._pathGoalWx = goalX;
        u._pathGoalWy = goalY;
      }
    }

    // Ulaşılan ara noktaları atla (yarıçap duyarlı geniş görüş hattı kontrolü!)
    while (u.path && u.pathIdx < u.path.length - 1) {
      const curWp = u.path[u.pathIdx];
      const d2Wp = (curWp.wx - u.wx) ** 2 + (curWp.wy - u.wy) ** 2;
      let passed = false;
      if (d2Wp < 6.5 * 6.5) {
        passed = true;
      } else if (d2Wp < 15 * 15 || (d2Wp < 42 * 42 && (u.id + this._unitTick) % 3 === 0)) {
        // Kalabalıkta herkes aynı köşe noktasına basmaya çalışıp tıkanmasın: sonrakini gören geçer
        const nxt = u.path[u.pathIdx + 1];
        passed = d2Wp < 15 * 15 ? this.nav.hasWideClearLine(u.wx, u.wy, nxt.wx, nxt.wy, Math.min(5.8, st.rad || 7), tIdx, this.lakesFrozen, null, -1, this._gatesFrom(u))
          : this._seesPoint(u, nxt.wx, nxt.wy, st.rad || 7);
      }
      if (!passed) break;
      u.pathIdx++;
      if (u._route) {
        const ri = u._route.indexOf(curWp);
        if (ri >= 0 && ri + 1 > (u._routeIdx || 0)) u._routeIdx = ri + 1;
      }
    }

    const wp = (u.path && u.pathIdx < u.path.length) ? u.path[u.pathIdx] : { wx: goalX, wy: goalY };
    const dx = wp.wx - u.wx, dy = wp.wy - u.wy;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return false;
    const ux = dx / d, uy = dy / d;
    u.fx = ux; u.fy = uy;
    const wantStep = Math.min(d, stepDist);

    // A* açık kapı bulduysa ara nokta duvar hücresinde değildir: köşe sürtünmesinde duvar kırmak yerine sıyrıl!
    // A* kapalı surda gedik rotası çizdiyse (wpIsBreach=true) ilk temasta doğrudan breachStructId kilitlenir.
    const wpIsBreach = !isWild && this.nav.isHostileWallAt(wp.wx, wp.wy, tIdx);

    let moved = isWild
      ? this._stepWildToward(u, ux, uy, wantStep, dt)
      : this._stepUnit(u, ux, uy, wantStep, wpIsBreach);

    if (!moved && !isWild) {
      if (!wpIsBreach) {
        // Açık kapı / köşe dönüşünde ±48° / ±90° teğet sıyrılma dene (breachStructId kirletmeden!)
        const baseAng = Math.atan2(uy, ux);
        const side = (u.id % 2 === 0) ? 1 : -1;
        for (const off of [side * 0.85, -side * 0.85, side * 1.57, -side * 1.57]) {
          const a = baseAng + off;
          if (this._stepUnit(u, Math.cos(a), Math.sin(a), stepDist * 0.82, false)) {
            u.fx = Math.cos(a); u.fy = Math.sin(a);
            moved = true;
            break;
          }
        }
      }
      if (!moved) {
        u._wallBlockTicks = (u._wallBlockTicks || 0) + 1;
        // Gerçekten geçilemeyen bir duvar önünde 3 tick sıkıştıysa (ör. kapı sonradan örüldüyse) gedik aç
        if (wpIsBreach || u._wallBlockTicks >= 3) {
          this._stepUnit(u, ux, uy, wantStep, true);
        }
      } else {
        u._wallBlockTicks = 0;
      }
    } else if (moved) {
      u._wallBlockTicks = 0;
    }

    // Yürünemez hücrede kalmış birim (doğduğu ya da itildiği yer) en yakın açık hücreye çıkar
    if (!moved && this.nav.isTerrainBlocked(u.wx, u.wy, this.lakesFrozen)) {
      const near = this.nav.findNearestWalkable(u.wx, u.wy, this.lakesFrozen, u.teamId);
      const nd = Math.hypot(near.wx - u.wx, near.wy - u.wy);
      if (nd > 0.1) {
        const k = Math.min(1, stepDist / nd);
        u.wx += (near.wx - u.wx) * k; u.wy += (near.wy - u.wy) * k;
        u.path = null; u._route = null;
        return true;
      }
    }

    // (Önü tam kapalı birim 'idle' sayılıp stuckTicks'i sıfırlanır; onu _wallBlockTicks yakalar)
    if (!moved && ((u.stuckTicks || 0) >= 2 || (u._wallBlockTicks || 0) >= 4) && (u.repathCd || 0) <= 0) {
      if (isWild || !this._rejoinRoute(u, goalX, goalY, allowBreach)) this._assignUnitPath(u, goalX, goalY, { allowBreach });
    }
    return moved;
  }

  /**
   * Yürüyüş emrindeki birim JAM_SEC boyunca bir hücre ilerleyemediyse: önce koridoru bırakıp bulunduğu yerden yeni rota
   * çizer ve kısa süre kalabalığın/bina köşesinin arasından sıyrılır (_softUntil). Dönen true: hedefe yol yok, olduğu
   * yer yeni mevzisidir (yürüyormuş gibi sonsuza dek beklemez).
   */
  _checkJam(u, goalX, goalY, dt) {
    if (u._jamX === undefined || u._jamSeq !== u.cmdSeq) { u._jamSeq = u.cmdSeq; u._jamX = u.wx; u._jamY = u.wy; u._jamT = 0; u._jam = 0; }
    if (u._pathJob) return false;
    u._jamT += dt;
    if (u._jamT < JAM_SEC) return false;
    const moved = Math.hypot(u.wx - u._jamX, u.wy - u._jamY);
    u._jamT = 0; u._jamX = u.wx; u._jamY = u.wy;
    if (moved >= 10) { u._jam = 0; return false; }
    u._jam++;
    const end = u.path && u.path.length ? u.path[u.path.length - 1] : null;
    const noWay = !!end && Math.hypot(end.wx - goalX, end.wy - goalY) > 9 && Math.hypot(end.wx - u.wx, end.wy - u.wy) < 12;
    // Binaların / dağın arasında kapalı cepte kaldıysa (etrafına inşa edildi, itildi) dışarı alınır
    const out = this.nav.pocketExit(u.wx, u.wy, this.lakesFrozen);
    if (out) { u.wx = out.wx; u.wy = out.wy; }
    else if (u._jam >= 2 && (noWay || Math.hypot(goalX - u.wx, goalY - u.wy) < 60)) return true;
    // İlk takılmada ortak koridora yeniden katılır (dağın öbür koluna sapmasın); sürerse kendi rotasını çizer
    if (u._jam > 1 || out || !this._rejoinRoute(u, goalX, goalY, !u.forceMove)) {
      this._assignUnitPath(u, goalX, goalY, { allowBreach: !u.forceMove });
      u._route = null;
    }
    u._softUntil = this.elapsed + JAM_SEC;
    return false;
  }

  /** Meydan konumu kendi duvarları dahil herhangi bir yapının ayak izine çok yakın mı? */
  _minPlazaStructMargin(wx, wy) {
    let minMargin = Infinity;
    for (const pl of this.players.values()) {
      if (pl.eliminatedAt) continue;
      for (const st of pl.structures) {
        if (st.hp <= 0) continue;
        const sp = structLogicalCenter(st);
        const margin = Math.hypot(wx - sp.lx, wy - sp.ly) - structExclRadius(st.code);
        if (margin < minMargin) minMargin = margin;
      }
    }
    for (const den of this.wolfDens) {
      const margin = Math.hypot(wx - den.denWx, wy - den.denWy) - (den.destroyed ? 18 : 22);
      if (margin < minMargin) minMargin = margin;
    }
    return minMargin;
  }

  /** Mevcut Toplanma Meydanı yeni inşa edilen bir kamp/kule/duvar tarafından daraltıldı mı? */
  _isPlazaCrowded(p, wx, wy, fx = 1, fy = 0) {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return true;
    const targetZone = p.rallyZoneId ?? p.homeZoneId;
    const zid = zoneAtLogical(this.continent, wx, wy);
    if (zid < 0 || this.zoneOwners[zid] !== p.id || zid !== targetZone) return true;
    // Kışın buz tutmuş göl üstü meydan olarak kullanılabilir (donma bölgesi!); su çözülünce meydan karaya kayar
    if (this.nav.isTerrainBlocked(wx, wy, this.lakesFrozen)) return true;
    // Merkezde en az 14 birim, yakın tabur çekirdeğinde en az 6.5 birim temiz bina mesafesi şart
    if (this._minPlazaStructMargin(wx, wy) < 14) return true;
    const rightX = -fy, rightY = fx;
    const probes = [[-16, 0], [16, 0], [0, 10], [0, -10]];
    for (const [lat, dep] of probes) {
      const px = wx + rightX * lat + fx * dep;
      const py = wy + (rightY * lat + fy * dep) * FORM_ISO_Y;
      if (zoneAtLogical(this.continent, px, py) < 0 || this.nav.isTerrainBlocked(px, py, this.lakesFrozen)) return true;
      if (this._minPlazaStructMargin(px, py) < 6.5) return true;
    }
    return false;
  }

  /** Ana Kale önünde binalarla çakışmayan en açık Kraliyet Toplanma Meydanı merkezini bulur */
  _findBestPlazaCenter(p, halfDepth = 16) {
    const z = this.continent.zones[p.homeZoneId];
    const castle = p.structures.find((s) => s.code === 99);
    const base = castle ? structLogicalCenter(castle) : { lx: z ? z.cx : this.continent.worldW / 2, ly: z ? z.cy : this.continent.worldH / 2 };
    const frontAng = this._getZoneFrontAngle(p.homeZoneId);

    const baseDist = Math.max(54, Math.round(35 + halfDepth));
    const dists = [baseDist, baseDist + 12, baseDist + 24, Math.max(48, baseDist - 6)];
    const angleOffs = [0, 0.30, -0.30, 0.60, -0.60, 0.92, -0.92, 1.26, -1.26, 1.62, -1.62, 2.05, -2.05, 2.55, -2.55, Math.PI];

    let best = null;
    for (const r of dists) {
      for (const aOff of angleOffs) {
        const ang = frontAng + aOff;
        const wx = base.lx + Math.cos(ang) * r;
        const wy = base.ly + Math.sin(ang) * r;
        if (zoneAtLogical(this.continent, wx, wy) !== p.homeZoneId) continue;
        if (this.nav.isTerrainBlocked(wx, wy, false)) continue;
        const centerMargin = this._minPlazaStructMargin(wx, wy);
        if (centerMargin < 12) continue;

        // Meydan kale arkasına kaydıysa sırtını kaleye dönüp dışarı baksın, öndeyse bölge cephesine baksın
        const faceAng = Math.abs(aOff) > 1.65 ? ang : frontAng;
        const fx = Math.cos(faceAng), fy = Math.sin(faceAng);
        const rightX = -fy, rightY = fx;

        let validSamples = 0;
        let minSampleMargin = centerMargin;
        for (const lat of [-24, 0, 24]) {
          for (const dep of [-14, 0, 14]) {
            const sx = wx + rightX * lat + fx * dep;
            const sy = wy + (rightY * lat + fy * dep) * FORM_ISO_Y;
            if (zoneAtLogical(this.continent, sx, sy) === p.homeZoneId && !this.nav.isTerrainBlocked(sx, sy, false)) {
              const m = this._minPlazaStructMargin(sx, sy);
              if (m >= 5) validSamples++;
              if (m < minSampleMargin) minSampleMargin = m;
            }
          }
        }

        const score = validSamples * 14
          + Math.min(28, centerMargin) * 1.15
          + Math.min(18, Math.max(-20, minSampleMargin)) * 1.4
          - Math.abs(aOff) * 16
          - Math.abs(r - baseDist) * 0.45;
        if (!best || score > best.score) {
          best = { score, wx, wy, fx, fy, zoneId: p.homeZoneId };
        }
      }
    }

    if (best) return best;
    const spot = castle
      ? this._musterSpot(this._musterTurf(castle, p.id, p.teamId), base, frontAng, baseDist, p.id, p.teamId)
      : { wx: base.lx, wy: base.ly };
    return {
      wx: spot.wx,
      wy: spot.wy,
      fx: Math.cos(frontAng),
      fy: Math.sin(frontAng),
      zoneId: p.homeZoneId,
    };
  }

  /** Garnizondaki tüm u.isGarrisoned === true askerleri Kraliyet Toplanma Meydanında sıkı 3-hat dikdörtgen tabura dizer */
  _rebalanceGarrison(p, { snap = false } = {}) {
    if (!p || p.eliminatedAt) return;
    const garrisonUnits = [];
    let frontCount = 0, backCount = 0;
    for (const u of this.units.values()) {
      // Geri çekilen asker yoldayken yeniden dizilmez: emri bozulup düşmana dönmesin
      if (u.ownerId === p.id && u.isGarrisoned && u.hp > 0 && u.stance !== 'retreat' && !this._fighting(u)) {
        garrisonUnits.push(u);
        if (u.kind === 'archer') backCount++;
        else if (u.kind !== 'knight') frontCount++;
      }
    }

    const estRows = (n) => (n > 0 ? Math.ceil(n / Math.max(5, Math.ceil(Math.sqrt(n * 2.5)))) : 0);
    const fRows = estRows(frontCount);
    const bRows = estRows(backCount);
    const halfDepth = ((fRows > 0 ? (fRows - 1) * 15.5 : 0) + (fRows > 0 && bRows > 0 ? 17.5 : 0) + (bRows > 0 ? (bRows - 1) * 15.5 : 0)) * 0.5;

    const castle = p.structures.find((s) => s.code === 99);
    const castlePt = castle ? structLogicalCenter(castle) : null;
    const minCastleDist = 33 + halfDepth;
    const tooCloseToCastle = !p.rallyCustom && castlePt && Number.isFinite(p.rallyWx)
      && Math.hypot(p.rallyWx - castlePt.lx, p.rallyWy - castlePt.ly) < minCastleDist - 2;

    if (this._isPlazaCrowded(p, p.rallyWx, p.rallyWy, p.rallyFx, p.rallyFy) || tooCloseToCastle) {
      const plaza = this._findBestPlazaCenter(p, halfDepth);
      p.rallyWx = plaza.wx;
      p.rallyWy = plaza.wy;
      p.rallyFx = plaza.fx;
      p.rallyFy = plaza.fy;
      p.rallyZoneId = plaza.zoneId;
      p.rallyCustom = false;
    }

    if (!garrisonUnits.length) return;
    const slots = computeTacticalSlots(garrisonUnits, p.rallyWx, p.rallyWy, p.rallyFx, p.rallyFy, { tight: true });
    const places = this._resolveSlots(garrisonUnits, slots, p.rallyWx, p.rallyWy, p.id, p.teamId, 2.2);
    garrisonUnits.forEach((u) => {
      const pos = places.get(u.id);
      u.assignedZoneId = p.rallyZoneId ?? p.homeZoneId;
      u.targetWx = pos.wx;
      u.targetWy = pos.wy;
      u.anchorWx = pos.wx;
      u.anchorWy = pos.wy;
      u.cmdDestWx = p.rallyWx;
      u.cmdDestWy = p.rallyWy;
      u.cmdFx = p.rallyFx;
      u.cmdFy = p.rallyFy;
      u.cmdGroupId = 0;
      u.groupSpeed = 0;
      if (snap) {
        u.wx = pos.wx;
        u.wy = pos.wy;
        u.fx = p.rallyFx;
        u.fy = p.rallyFy;
        u.moveOrder = false;
        u.attackMove = true;
        u.forceMove = false;
        u.state = 'idle';
        const nz = zoneAtLogical(this.continent, u.wx, u.wy);
        this._setZone(u, nz);
      } else if (Math.hypot(pos.wx - u.wx, pos.wy - u.wy) > 1.2) {
        u.moveOrder = true;
        u.attackMove = true;
        u.forceMove = false;
        this._assignUnitPath(u, pos.wx, pos.wy, { allowBreach: false });
      }
    });
  }

  _assignGarrisonSlot(p, u) {
    u.isGarrisoned = true;
    u.homeCampId = null;
    this._rebalanceGarrison(p, { snap: false });
  }

  /** Dış bölgedeki (karakol bölgesi) bir kışladan çıkan askeri Ana Kaleye yürütmek yerine o kışlanın önünde diz! */
  _assignLocalCampSlot(p, st, u) {
    if (!st || st.zoneId === p.homeZoneId) return this._assignGarrisonSlot(p, u);
    u.isGarrisoned = false;
    u.homeCampId = st.id;
    u.assignedZoneId = st.zoneId;
    this._lineUpCamp(p, st);
  }

  _lineUpCamp(p, st) {
    const sp = structLogicalCenter(st);
    const frontAng = this._getZoneFrontAngle(st.zoneId);
    const fx = Math.cos(frontAng), fy = Math.sin(frontAng);
    const turf = this._musterTurf(st, p.id, p.teamId);
    const { wx: rallyCx, wy: rallyCy } = this._musterSpot(turf, sp, frontAng, 34, p.id, p.teamId);

    const locals = [];
    turf.busy = [];   // aynı bölgedeki öbür kışlanın askerlerinin yerleri
    for (const other of this.units.values()) {
      if (other.ownerId !== p.id || other.hp <= 0 || !other.homeCampId || other.stance === 'retreat') continue;
      if (other.homeCampId !== st.id) {
        if (other.assignedZoneId === st.zoneId) turf.busy.push({ wx: other.anchorWx, wy: other.anchorWy });
      } else if (!other.targetUnitId && !other.targetStructId && !this._fighting(other)) locals.push(other);
    }
    if (!locals.length) return;
    const slots = computeTacticalSlots(locals, rallyCx, rallyCy, fx, fy, { tight: true });
    const places = this._resolveSlots(locals, slots, rallyCx, rallyCy, p.id, p.teamId, 2.0, turf);
    locals.forEach((lu) => {
      const pos = places.get(lu.id);
      lu.targetWx = pos.wx;
      lu.targetWy = pos.wy;
      lu.anchorWx = pos.wx;
      lu.anchorWy = pos.wy;
      lu.cmdDestWx = rallyCx;
      lu.cmdDestWy = rallyCy;
      lu.cmdFx = fx;
      lu.cmdFy = fy;
      if (Math.hypot(pos.wx - lu.wx, pos.wy - lu.wy) > 1.5) {
        lu.moveOrder = true;
        lu.attackMove = true;
        lu.forceMove = false;
        this._assignUnitPath(lu, pos.wx, pos.wy, { allowBreach: false });
      }
    });
  }

  _fighting(u) {
    return this.elapsed - u.fightAt < REGROUP_SEC;
  }

  /**
   * Saniyede bir: dövüşü biten garnizon ve kışla askerleri (oyuncu emri almamış olanlar) üssünün önünde yeniden dizilir.
   * Kışlası yıkılan ya da bölgesi elden giden asker sahipsiz bölgede beklemez, Ana Kale meydanına döner.
   */
  _tickRegroup() {
    const camps = new Map();   // kışla -> { p, st, busy, back }
    for (const p of this.players.values()) {
      if (p.eliminatedAt) continue;
      for (const st of p.structures) if (isBarracks(st.code) && st.hp > 0 && this.zoneOwners[st.zoneId] === p.id) camps.set(st.id, { p, st, busy: false, back: false });
    }
    const yard = new Map();    // oyuncu -> { busy, back }
    for (const u of this.units.values()) {
      if (u.hp <= 0 || u.ctl || !(u.isGarrisoned || u.homeCampId)) continue;
      const p = this.players.get(u.ownerId);
      if (!p || p.eliminatedAt) continue;
      const busy = this._fighting(u);
      let g = u.homeCampId ? camps.get(u.homeCampId) : null;
      if (!g || g.p !== p) {
        if (u.homeCampId) {
          if (busy) continue;
          u.homeCampId = null; u.isGarrisoned = true; u.fightAt = -Infinity;
        }
        g = yard.get(p);
        if (!g) yard.set(p, g = { busy: false, back: false });
      }
      // Arkadaşları hâlâ dövüşüyorsa kısa süre beklenir (dizi her saniye bozulmasın), toprağı dışında kalan beklemez
      if (busy) g.busy = true;
      else if (u.fightAt !== undefined) {
        g.back = true;
        if (this.elapsed - u.fightAt > REGROUP_SEC * 2 || !this._isFriendlyZone(u, u.zoneId)) g.now = true;
      }
    }
    const calm = (id, camp) => { for (const u of this.units.values()) if (u.ownerId === id && !this._fighting(u) && (camp ? u.homeCampId === camp : u.isGarrisoned)) u.fightAt = undefined; };
    for (const [p, g] of yard) if (g.now || (g.back && !g.busy)) { calm(p.id, 0); this._rebalanceGarrison(p); }
    for (const g of camps.values()) if (g.now || (g.back && !g.busy)) { calm(g.p.id, g.st.id); this._lineUpCamp(g.p, g.st); }
  }

  canAcceptNewPlayer() {
    if (this.status === 'ended') return false;
    if (this.elapsed >= this.cfg.peaceDur) return false;
    return this.slots.some((s) => {
      if (s === null) return true;
      const p = this.players.get(s);
      return p && p.isBot;
    });
  }

  _pickUniqueColor(preferred, slotIndex = -1) {
    const used = new Set([...this.players.values()].map((p) => String(p.color || '').toLowerCase()));
    const available = KINGDOM_COLORS.filter((c) => !used.has(c.toLowerCase()));
    if (!available.length) return KINGDOM_COLORS[this.players.size % KINGDOM_COLORS.length];

    // Komşu kıyı slotlarındaki (slot ± 1 ve slot ± 2) mevcut krallıklarla algısal kontrastı (CIELAB dE) en yüksek rengi seç
    const near1 = [], near2 = [];
    if (slotIndex >= 0) {
      for (const d of [-1, 1]) {
        const pid = this.slots[(slotIndex + d + 8) % 8];
        const np = pid ? this.players.get(pid) : null;
        if (np?.color) near1.push(np.color);
      }
      for (const d of [-2, 2]) {
        const pid = this.slots[(slotIndex + d + 8) % 8];
        const np = pid ? this.players.get(pid) : null;
        if (np?.color) near2.push(np.color);
      }
    }

    const prefNorm = preferred ? String(preferred).toLowerCase() : '';
    const prefMatch = available.find((c) => c.toLowerCase() === prefNorm);
    if (prefMatch) {
      let minN1 = Infinity;
      for (const nc of near1) minN1 = Math.min(minN1, colorDeltaELab(prefMatch, nc));
      if (minN1 >= 44) return prefMatch;
    }

    if (!near1.length && !near2.length) {
      if (slotIndex >= 0) {
        const ringPref = KINGDOM_COLORS[slotIndex % KINGDOM_COLORS.length];
        if (!used.has(ringPref.toLowerCase())) return ringPref;
      }
      return prefMatch || available[0];
    }

    let best = available[0], bestScore = -1;
    for (const cand of available) {
      let min1 = 120, min2 = 120;
      for (const nc of near1) min1 = Math.min(min1, colorDeltaELab(cand, nc));
      for (const nc of near2) min2 = Math.min(min2, colorDeltaELab(cand, nc));
      const ringBonus = (slotIndex >= 0 && cand.toLowerCase() === KINGDOM_COLORS[slotIndex % KINGDOM_COLORS.length].toLowerCase()) ? 6 : 0;
      const prefBonus = (prefMatch && cand === prefMatch) ? 8 : 0;
      const sc = min1 * 1.6 + min2 * 0.55 + ringBonus + prefBonus;
      if (sc > bestScore) {
        bestScore = sc;
        best = cand;
      }
    }
    return best;
  }

  _pickDistinctDoctrine() {
    const counts = {};
    for (const k of DOCTRINE_KEYS) counts[k] = 0;
    for (const p of this.players.values()) {
      if (p.isBot && p.doctrine && counts[p.doctrine] !== undefined) counts[p.doctrine]++;
    }
    let minC = Infinity;
    for (const k of DOCTRINE_KEYS) if (counts[k] < minC) minC = counts[k];
    const least = DOCTRINE_KEYS.filter((k) => counts[k] === minC);
    return least[Math.floor(Math.random() * least.length)] || 'balanced';
  }

  _occupyCastleFootprint(ownerId, cgx, cgy, structId) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        this.cellOcc.set(ckey(cgx + dx, cgy + dy), { ownerId, anchorKey: ckey(cgx, cgy), code: 99, structId, gx: cgx, gy: cgy });
      }
    }
  }

  _occupyStruct(st, ownerId) {
    const ak = ckey(st.gx, st.gy);
    if (st.code === 99) {
      this._occupyCastleFootprint(ownerId, st.gx, st.gy, st.id);
    } else if (isCamp(st.code)) {
      for (const [cx, cy] of campCells(st.gx, st.gy)) {
        this.cellOcc.set(ckey(cx, cy), { ownerId, anchorKey: ak, code: st.code, structId: st.id, gx: st.gx, gy: st.gy });
      }
    } else {
      this.cellOcc.set(ak, { ownerId, anchorKey: ak, code: st.code, structId: st.id, gx: st.gx, gy: st.gy });
    }
    this.nav?.markDirty();
  }

  _freeStruct(st) {
    if (st.code === 99) {
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) this.cellOcc.delete(ckey(st.gx + dx, st.gy + dy));
    } else if (isCamp(st.code)) {
      for (const [cx, cy] of campCells(st.gx, st.gy)) this.cellOcc.delete(ckey(cx, cy));
    } else {
      this.cellOcc.delete(ckey(st.gx, st.gy));
    }
    this.nav?.markDirty();
  }

  _removePlayerEntity(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    this._onPlayerEliminatedAllianceCleanup(p);
    for (const st of p.structures) this._freeStruct(st);
    for (const [uid, u] of this.units.entries()) {
      if (u.ownerId === playerId) this.units.delete(uid);
    }
    for (let i = 0; i < this.zoneOwners.length; i++) {
      if (this.zoneOwners[i] === playerId) this.zoneOwners[i] = null;
    }
    if (this.slots[p.slotIndex] === playerId) this.slots[p.slotIndex] = null;
    this.players.delete(playerId);
  }

  _createPlayerEntity({ id, token, nickname, color, isBot, slotIndex, teamId = null }) {
    const zoneId = this.continent.spawnZoneIds[slotIndex];
    const z = this.continent.zones[zoneId];
    const centerIso = worldToIso(z.cx * WORLD_SCALE, z.cy * WORLD_SCALE);

    const castleSt = newStruct(this.nextStructId++, zoneId, centerIso.gx, centerIso.gy, 99, 'castle', 1500, 0.4, 0.25);

    const doctrine = isBot ? this._pickDistinctDoctrine() : 'balanced';
    const p = {
      id, token, nickname,
      color: this._pickUniqueColor(isBot ? KINGDOM_COLORS[slotIndex % KINGDOM_COLORS.length] : color, slotIndex),
      isBot: !!isBot,
      doctrine,
      slotIndex,
      homeZoneId: zoneId,
      castleGx: centerIso.gx,
      castleGy: centerIso.gy,
      teamId: teamId || id,
      allianceId: null,
      allianceName: null,
      allianceColor: null,
      castleLvl: 1,
      castleUpgradingUntil: 0,
      gold: BLITZ_CONFIG.startGold,
      food: BLITZ_CONFIG.startFood,
      wood: BLITZ_CONFIG.startWood,
      army: 0,
      armyCap: BLITZ_CONFIG.armyCapByCastle[1],
      winterHearthCap: BLITZ_CONFIG.winterHearthBase + BLITZ_CONFIG.winterHearthPerCastleLvl,
      winterStatus: 'warm',
      cookCount: 0,
      _winterFxCd: 0,
      scoutLvl: 1,
      score: 100,
      battleScore: 0,
      cosmetics: (!isBot && token && this.dbStore?.getEquipped?.(token)) || null,
      structures: [castleSt],
      socketId: null,
      connected: !isBot,
      disconnectedAt: null,
      graceAiActive: false,
      eliminatedAt: null,
      rewardClaimed: false,
      rallyWx: NaN,
      rallyWy: NaN,
      rallyFx: 1,
      rallyFy: 0,
      rallyZoneId: zoneId,
      rallyCustom: false,
      _botNextAct: 4 + Math.random() * 5,
      _botRaidCd: 18 + Math.random() * 14,
    };

    this.slots[slotIndex] = id;
    this.zoneOwners[zoneId] = id;
    this._occupyStruct(castleSt, id);

    // Başlangıç İzci Kulesi (2×2) — otomatik savunma duvarları kaldırıldı; oyuncu kendi surunu istediği gibi kurar!
    const scGx = centerIso.gx + 2, scGy = centerIso.gy - 4;
    if (campCells(scGx, scGy).every(([cx, cy]) => !this.cellOcc.has(ckey(cx, cy)) && zoneAtIso(this.continent, cx, cy) === zoneId)) {
      const sst = newStruct(this.nextStructId++, zoneId, scGx, scGy, 15, 'scout', 480);
      p.structures.push(sst);
      this._occupyStruct(sst, id);
    }

    this.players.set(id, p);
    if (token) this.tokenToPlayerId.set(token, id);

    // Başlangıç birlikleri: İnsanlar dengeli kraliyet muhafızları; her düşman krallık doktrinine göre otomatik farklı kadro alır!
    const docCfg = BOT_DOCTRINES[doctrine] || BOT_DOCTRINES.balanced;
    const starterSpecs = docCfg.starters.map((kind) => ({
      kind,
      sq: kind === 'archer' ? 2 : kind === 'knight' ? 3 : 1,
    }));
    const initPlaza = this._findBestPlazaCenter(p, 16);
    p.rallyWx = initPlaza.wx;
    p.rallyWy = initPlaza.wy;
    p.rallyFx = initPlaza.fx;
    p.rallyFy = initPlaza.fy;
    p.rallyZoneId = initPlaza.zoneId;
    for (const s of starterSpecs) {
      const u = this._createUnit({ ownerId: id, teamId: p.teamId, kind: s.kind, wx: initPlaza.wx, wy: initPlaza.wy, squad: s.sq, fx: initPlaza.fx, fy: initPlaza.fy });
      u.isGarrisoned = true;
    }
    // Kahramanlar (Baş Komutan): Ana Kalede ordunun başında hazır
    Heroes.initPlayerHeroes(this, p);
    this._rebalanceGarrison(p, { snap: true });

    this._recalcPlayerStats(p);
    return p;
  }

  /** Oyuncu kimliği herkese yayınlanır: gizli jetondan türetilmez, rastgeledir */
  _yeniOyuncuId() {
    let id;
    do id = `p_${crypto.randomBytes(5).toString('hex')}`; while (this.players.has(id));
    return id;
  }

  claimSlot({ socket, profile, slotIndex = null, quick = false, friendToken = null }) {
    if (this.status === 'ended') return { error: 'Bu kıta tamamlandı.' };
    // Lobiye bağlı kıtalara (ve vitrin kıtasına) yalnız lobi akışıyla girilir
    if (this.lobbyId || this.status === 'deploy') return { error: 'Bu kıtaya sunucu salonundan katılmalısın.' };
    const existingId = this.tokenToPlayerId.get(profile.token);
    if (existingId && this.players.has(existingId)) {
      const existing = this.players.get(existingId);
      this.attachSocket(existing, socket);
      return { ok: true, reconnected: true, playerId: existing.id, slotIndex: existing.slotIndex };
    }

    let chosenSlot = -1;
    if (quick || slotIndex === null || slotIndex === undefined) {
      chosenSlot = this._pickAutoSlot(friendToken);
    } else {
      const idx = Number(slotIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= this.maxSlots) return { error: 'Geçersiz kıyı yuvası.' };
      const occId = this.slots[idx];
      if (occId !== null) {
        const occP = this.players.get(occId);
        if (occP && occP.isBot && this.elapsed < this.cfg.peaceDur) {
          this._removePlayerEntity(occId);
        } else {
          return { error: 'Bu kıyı az önce doldu, başka bir boş kıyı seç.' };
        }
      }
      chosenSlot = idx;
    }
    if (chosenSlot < 0) return { error: 'Kıtada boş kıyı kalmadı.' };

    let teamId = null;
    if (friendToken && this.tokenToPlayerId.has(friendToken)) {
      const friend = this.players.get(this.tokenToPlayerId.get(friendToken));
      if (friend) teamId = friend.teamId;
    }

    const pid = this._yeniOyuncuId();
    const player = this._createPlayerEntity({
      id: pid, token: profile.token, nickname: profile.nickname, color: profile.color_hex,
      isBot: false, slotIndex: chosenSlot, teamId,
    });
    this.attachSocket(player, socket);
    if (this.status === 'open') this.status = 'running';

    this.hasBurst = true;
    this.io.to(this.roomName).emit('continent:slotUpdated', {
      continentId: this.id, slotIndex: chosenSlot, zoneId: player.homeZoneId,
      player: this._publicPlayerSummary(player), zoneOwners: this.zoneOwners,
    });
    return { ok: true, reconnected: false, playerId: player.id, slotIndex: chosenSlot, zoneId: player.homeZoneId };
  }

  _pickAutoSlot(friendToken) {
    const empty = [];
    const botSlots = [];
    for (let i = 0; i < this.maxSlots; i++) {
      if (this.slots[i] === null) empty.push(i);
      else if (this.players.get(this.slots[i])?.isBot) botSlots.push(i);
    }
    const pool = empty.length ? empty : (this.elapsed < this.cfg.peaceDur ? botSlots : []);
    if (!pool.length) return -1;
    let pick = pool[0];
    if (friendToken && this.tokenToPlayerId.has(friendToken)) {
      const friend = this.players.get(this.tokenToPlayerId.get(friendToken));
      if (friend) {
        const fz = friend.homeZoneId;
        pool.sort((a, b) => distanceKm(this.continent, fz, this.continent.spawnZoneIds[a]) - distanceKm(this.continent, fz, this.continent.spawnZoneIds[b]));
        pick = pool[0];
      }
    } else {
      const occupiedZones = [];
      for (let i = 0; i < this.maxSlots; i++) {
        const pid = this.slots[i];
        if (pid !== null && !this.players.get(pid)?.isBot) occupiedZones.push(this.continent.spawnZoneIds[i]);
      }
      if (!occupiedZones.length) pick = pool[Math.floor(Math.random() * pool.length)];
      else {
        let bestMinDist = -1;
        for (const s of pool) {
          const sz = this.continent.spawnZoneIds[s];
          let minD = Infinity;
          for (const oz of occupiedZones) minD = Math.min(minD, distanceKm(this.continent, sz, oz));
          if (minD > bestMinDist) { bestMinDist = minD; pick = s; }
        }
      }
    }
    if (this.slots[pick] !== null) this._removePlayerEntity(this.slots[pick]);
    return pick;
  }

  attachSocket(player, socket) {
    Heroes.releaseHero(this, player); // yeni bağlantı hep kuşbakışında başlar
    player.socketId = socket.id;
    player.connected = true;
    player.disconnectedAt = null;
    player.graceAiActive = false;
    socket.join(this.roomName);
    socket.data.continentId = this.id;
    socket.data.playerId = player.id;
  }

  handleDisconnect(playerId) {
    const p = this.players.get(playerId);
    if (!p || p.isBot || this.status === 'ended') return;
    Heroes.releaseHero(this, p);
    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = Date.now();
    p.graceAiActive = true;
  }

  handleBuildBatch(playerId, { tier, cells }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'İnşa yapılamaz.' };
    const t = Math.max(1, Math.min(MAX_TIER, Math.floor(Number(tier) || 1)));
    if (!Array.isArray(cells) || !cells.length) return { error: 'Hücre seçilmedi.' };
    const reqC = TIERS[t]?.reqCastle || 1;
    if (p.castleLvl < reqC) return { error: `${TIERS[t].label} için Ana Kale Sv.${reqC} gerekli.` };
    const unitCost = TIERS[t];
    let built = 0;
    let limitErr = null;   // karakol seviyesi sınırına takılan ilk hücrenin açıklaması

    for (const cell of cells.slice(0, 96)) {
      if (!Array.isArray(cell) || cell.length < 2) continue;
      const gx = Math.round(Number(cell[0]));
      const gy = Math.round(Number(cell[1]));
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
      if (p.gold < unitCost.gold || p.wood < unitCost.wood) break;
      const k = ckey(gx, gy);
      const existingOcc = this.cellOcc.get(k);
      if (existingOcc) {
        // Kule sürüklerken (tier 3..6) mevcut kendi duvarının (code 1..2) üstünden geçilirse doğrudan burç kulesine yükselt!
        if (t >= 3 && existingOcc.ownerId === p.id && existingOcc.code >= 1 && existingOcc.code <= 2) {
          const exSt = p.structures.find((s) => s.id === existingOcc.structId);
          const convErr = exSt ? this._zoneLimitError(p, exSt.zoneId, t) : null;
          if (convErr) { limitErr = limitErr || convErr; continue; }
          if (exSt && !exSt.upg) {
            p.gold -= unitCost.gold;
            p.wood -= unitCost.wood;
            exSt.code = t;
            exSt.kind = TIERS[t].name;
            exSt.hp = TIERS[t].hp;
            exSt.maxHp = TIERS[t].hp;
            this._occupyStruct(exSt, p.id);
            built++;
          }
        }
        continue;
      }
      const zid = zoneAtIso(this.continent, gx, gy);
      if (zid < 0 || this.zoneOwners[zid] !== p.id || !this._hasZoneAnchor(p, zid)) continue;
      const lp = isoToLogical(gx, gy);
      if (this.nav.isTerrainBlocked(lp.lx, lp.ly, false)) continue;
      const cellLimErr = this._zoneLimitError(p, zid, t);
      if (cellLimErr) { limitErr = limitErr || cellLimErr; continue; }

      p.gold -= unitCost.gold;
      p.wood -= unitCost.wood;
      const st = newStruct(this.nextStructId++, zid, gx, gy, t, TIERS[t].name, TIERS[t].hp);
      p.structures.push(st);
      this._occupyStruct(st, p.id);
      built++;
    }

    if (built === 0) return { error: limitErr || 'Bu hücrelere inşa edilemedi (kendi toprağında boş yer ve yeterli kaynak gerekli).', limit: !!limitErr };
    this._rebalanceGarrison(p);
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    return { ok: true, built, tier: t, warning: limitErr || undefined };
  }

  handleBuildCamp(playerId, { code, gx, gy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'İnşa yapılamaz.' };
    const cCode = Number(code);
    const cfg = CAMPS[cCode];
    if (!cfg) return { error: 'Geçersiz kamp türü.' };
    const ax = Math.round(Number(gx));
    const ay = Math.round(Number(gy));
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) return { error: 'Geçersiz konum.' };

    const footprint = campCells(ax, ay);
    for (const [cx, cy] of footprint) {
      if (this.cellOcc.has(ckey(cx, cy))) return { error: '2×2 alan dolu!' };
    }

    const centerZone = zoneAtIso(this.continent, ax + 0.5, ay + 0.5);
    if (centerZone < 0) return { error: 'Denize inşa edilemez!' };
    const campPt = isoToLogical(ax + 0.5, ay + 0.5);
    const onRock = ([cx, cy]) => { const q = isoToLogical(cx, cy); return this.nav.isTerrainBlocked(q.lx, q.ly, false); };
    if (this.nav.isTerrainBlocked(campPt.lx, campPt.ly, false) || (cCode !== 17 && footprint.some(onRock))) return { error: 'Dağ veya göl üstüne inşa edilemez!' };

    // 17: Sınır Karakolu -> komşu tarafsız Voronoi bölgeyi Yemek + Odun ile fetheder (bölge/karakol sınırı YOK; yalnız düşmansız/temiz bölgeye kurulur!)
    if (cCode === 17) {
      const z = this.continent.zones[centerZone];
      if (this.zoneOwners[centerZone] !== null) return { error: 'Bu bölge zaten bir krallığa ait.' };
      if (p.structures.some((s) => s.code === 17 && s.zoneId === centerZone && s.hp > 0)) return { error: 'Bu bölgede zaten bir Karakolun var.' };
      for (const [cx, cy] of footprint) {
        if (zoneAtIso(this.continent, cx, cy) !== centerZone) {
          return { error: 'Karakolun tamamı hedef bölgenin içinde olmalı!' };
        }
        const fpt = isoToLogical(cx, cy);
        if (this.nav.isTerrainBlocked(fpt.lx, fpt.ly, false)) {
          return { error: 'Dağ veya göl üstüne karakol kurulamaz!' };
        }
      }
      if (z.isSpawn && this.elapsed < this.cfg.peaceDur) return { error: `Boş kıyı yuvaları ilk ${this.cfg.peaceDur} sn korumalı.` };
      const existingOutposts = p.structures.filter((s) => s.code === 17 && s.hp > 0).length;
      const opCost = getOutpostBuildCost(existingOutposts);
      const touchesMine = z.neighbors.some((nid) => this.zoneOwners[nid] === p.id);
      if (!touchesMine) return { error: 'Yalnız kendi sınırına komşu tarafsız bölgelere Karakol kurabilirsin.' };
      const activeDen = this.wolfDens.find((d) => d.zoneId === centerZone && !d.destroyed);
      if (activeDen) return { error: 'Bu bölgede aktif Kurt İni var! Önce askerlerinle Kurt İnini yık.' };
      // Bölgede herhangi bir rakip düşman askeri veya yabani kurt varsa karakol dikilemez!
      const hostileAlive = [...this.units.values()].some((u) => u.hp > 0 && u.zoneId === centerZone && this._isFoe(p.id, p.teamId, u.ownerId, u.teamId));
      if (hostileAlive) return { error: 'Bu bölgede düşman birlikleri var! Önce bölgeyi temizle.' };
      if (p.food < opCost.food || p.wood < opCost.wood) {
        return { error: `Gerekli: ${opCost.food} Yemek, ${opCost.wood} Odun.` };
      }

      p.food -= opCost.food;
      p.wood -= opCost.wood;
      this.zoneOwners[centerZone] = p.id;
      const hp1 = ECONOMY_CONFIG.OUTPOST_CONFIG.hp[1];
      const st = newStruct(this.nextStructId++, centerZone, ax, ay, 17, 'outpost', hp1);
      p.structures.push(st);
      this._occupyStruct(st, p.id);
      const transferred = this._transferZoneStructures(centerZone, p);
      this._recalcPlayerStats(p);
      this.hasBurst = true;
      return { ok: true, zoneId: centerZone, code: 17, captured: true, overextended: false, transferred };
    }

    // Normal 2×2 kamplar (11..16): yalnız kendi Ana Kalesi veya Sınır Karakolu bulunan bölgelere kurulabilir!
    for (const [cx, cy] of footprint) {
      const zid = zoneAtIso(this.continent, cx, cy);
      if (zid < 0 || this.zoneOwners[zid] !== p.id || !this._hasZoneAnchor(p, zid)) {
        return { error: 'Bu bölgede kendi Ana Kalen veya Sınır Karakolun olmadan yapı kurulamaz!' };
      }
    }

    // Ana Kale bölgesinde Atlı + Okçu toplam sınırı sürer; Karakol bölgesinde her tür Karakol seviyesi kadar
    const castleZone = p.structures.some((s) => s.zoneId === centerZone && s.code === 99 && s.hp > 0);
    if (isBarracks(cCode) && castleZone) {
      const totalBarracksInZone = p.structures.filter((s) => s.zoneId === centerZone && isBarracks(s.code)).length;
      if (totalBarracksInZone >= MAX_BARRACKS_PER_ZONE) {
        return { error: `Her bölgede en fazla ${MAX_BARRACKS_PER_ZONE} kışla (Atlı + Okçu toplam) kurulabilir! Mevcut kışlayı yükseltebilirsin.` };
      }
    }
    const limErr = this._zoneLimitError(p, centerZone, cCode);
    if (limErr) return { error: limErr, limit: true };
    if (p.gold < cfg.gold || p.wood < cfg.wood) return { error: `Gerekli: ${cfg.gold} Altın, ${cfg.wood} Odun.` };

    p.gold -= cfg.gold;
    p.wood -= cfg.wood;
    // Kışla kampları (Atlı/Okçu) kurulduğu an ilk birliğini hızla (~1.5 sn içinde) çıkarsın!
    const st = newStruct(this.nextStructId++, centerZone, ax, ay, cCode, cfg.kind, cfg.hp, cfg.trainKind ? 0.72 : 0);
    p.structures.push(st);
    this._occupyStruct(st, p.id);
    if (cCode === 15) p.scoutLvl = Math.max(p.scoutLvl, 1);
    this._rebalanceGarrison(p);
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    return { ok: true, zoneId: centerZone, code: cCode, label: cfg.label, role: cfg.role };
  }

  handleUpgradeCell(playerId, { gx, gy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Yükseltilemez.' };
    const occ = this.cellOcc.get(ckey(Math.round(gx), Math.round(gy)));
    if (!occ || occ.ownerId !== p.id) return { error: 'Burada senin yapın yok.' };
    const st = p.structures.find((s) => s.id === occ.structId);
    if (!st) return { error: 'Yapı bulunamadı.' };

    if (st.code === 99) return this.handleUpgradeCastle(playerId);

    // Zaten yükseltme sürüyorsa ikinci yükseltme (ve çifte kaynak harcaması) engellenir
    if (st.upg) {
      const left = Math.max(0, st.upg.until - this.elapsed);
      return { error: `Yükseltme sürüyor · ${Math.ceil(left)} sn kaldı.` };
    }

    // 2×2 Kamp & Karakol Yükseltmeleri (11, 12, 13, 14, 15, 16, 17 · Sv.1 -> Sv.5 · Kale+1 tavanlı!)
    if (isCamp(st.code)) {
      const cfg = CAMPS[st.code];
      const spec = getStructureUpgradeSpec(st, p.castleLvl);
      if (!spec) return { error: `${cfg?.label || 'Yapı'} zaten Sv.5 (MAX).` };
      if (spec.lockedByCastle) {
        return { error: `${cfg.label} Sv.${spec.nextLv} için Ana Kale Sv.${spec.reqCastle} gerekli.` };
      }
      if (p.gold < spec.gold || p.wood < spec.wood || p.food < spec.food) {
        const parts = [];
        if (spec.gold) parts.push(`${spec.gold} Altın`);
        if (spec.food) parts.push(`${spec.food} Yemek`);
        if (spec.wood) parts.push(`${spec.wood} Odun`);
        return { error: `Gerekli: ${parts.join(', ')}.` };
      }
      p.gold -= spec.gold;
      p.wood -= spec.wood;
      p.food -= spec.food;
      this._beginUpgrade(p, st, {
        toLv: spec.nextLv, dur: spec.dur,
        cost: { gold: spec.gold, wood: spec.wood, food: spec.food },
      });
      this.hasBurst = true;
      return { ok: true, label: `${cfg.label} Sv.${spec.nextLv}`, level: spec.nextLv, dur: spec.dur, pending: true };
    }

    // Savunma Duvar & Kuleleri (1..6 Evrim Ağacı + Kale Seviye Kilidi)
    if (!isCamp(st.code)) {
      if (st.code >= MAX_TIER) return { error: 'En yüksek savunma kademesi (Mancınık)!' };
      const next = st.code + 1;
      const cost = TIERS[next];
      const evoErr = next >= 3 ? this._zoneLimitError(p, st.zoneId, next) : null;
      if (evoErr) return { error: evoErr, limit: true };
      if (p.castleLvl < (cost.reqCastle || 1)) {
        return { error: `${cost.label} için Ana Kale Sv.${cost.reqCastle} gerekli.` };
      }
      if (p.gold < cost.gold || p.wood < cost.wood) return { error: `${cost.label} için ${cost.gold}A · ${cost.wood}O gerekli.` };
      p.gold -= cost.gold; p.wood -= cost.wood;
      const dur = UPGRADE_DUR.tier[next] || 2;
      this._beginUpgrade(p, st, { toCode: next, dur, cost: { gold: cost.gold, wood: cost.wood, food: 0 } });
      this.hasBurst = true;
      return { ok: true, label: cost.label, tier: next, dur, pending: true };
    }
    return { error: 'Bu yapı yükseltilemez.' };
  }

  /** Yükseltmeyi başlatır: kaynak zaten düşüldü; yapı sayaç dolana kadar mevcut seviyesiyle çalışmaya devam eder */
  _beginUpgrade(p, st, { toLv = null, toCode = null, dur = 2, cost = null }) {
    const effDur = (Number(dur) || 0) / this.cfg.tempo;
    st.upg = {
      toLv, toCode,
      dur: effDur,
      until: this.elapsed + effDur,
      cost: cost || { gold: 0, wood: 0, food: 0 },
    };
    if (st.code === 99) p.castleUpgradingUntil = st.upg.until;
  }

  /** Sayaç dolan yükseltmeyi uygular (seviye/kademe, can, kale limitleri) */
  _completeUpgrade(p, st) {
    const upg = st.upg;
    st.upg = null;
    if (!upg) return;

    if (st.code === 99) {
      p.castleUpgradingUntil = 0;
      p.castleLvl = upg.toLv;
      st.level = p.castleLvl;
      st.maxHp = 1500 + (p.castleLvl - 1) * 450;
      st.hp = st.maxHp;
      // Ana Kale gelişince kahramanlar da güçlenir
      Heroes.onCastleLevelUp(this, p);
    } else if (isCamp(st.code)) {
      const cfg = CAMPS[st.code];
      st.level = upg.toLv;
      if (st.code === 17) {
        st.maxHp = ECONOMY_CONFIG.OUTPOST_CONFIG.hp[upg.toLv] || st.maxHp + 180;
        st.hp = Math.min(st.maxHp, st.hp + 200);
      } else {
        st.maxHp = (cfg?.hp || 500) + (upg.toLv - 1) * 140;
        st.hp = Math.min(st.maxHp, st.hp + 140);
      }
      if (st.code === 15) p.scoutLvl = Math.max(p.scoutLvl, upg.toLv);
    } else if (upg.toCode) {
      const cost = TIERS[upg.toCode];
      st.code = upg.toCode;
      st.kind = cost.name;
      st.hp = cost.hp; st.maxHp = cost.hp;
      this._occupyStruct(st, p.id);
    }
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    this._pushEvent({
      type: 'upgradeDone', ownerId: p.id, structId: st.id, code: st.code, level: st.level || 1,
      x: Number(structLogicalCenter(st).lx.toFixed(1)), y: Number(structLogicalCenter(st).ly.toFixed(1)),
    });
  }

  /** Oyuncunun devam eden tüm yükseltmelerini sayaç dolunca tamamlar */
  _tickUpgrades(p) {
    for (const st of p.structures) {
      if (st.upg && this.elapsed >= st.upg.until) this._completeUpgrade(p, st);
    }
  }

  _removeStructsByIds(p, ids) {
    const idSet = new Set(ids.map(Number));
    let removed = 0, refundG = 0, refundW = 0;
    const removedItems = [];
    for (let i = p.structures.length - 1; i >= 0; i--) {
      const st = p.structures[i];
      if (!idSet.has(st.id)) continue;
      if (st.code === 99 || st.code === 17) continue;
      const rf = calcStructRefund(st);
      refundG += rf.gold;
      refundW += rf.wood;
      // Yükseltme sürerken geri dönüştürülürse bekleyen yükseltme bedelinin %50'si de iade edilir
      if (st.upg?.cost) {
        refundG += Math.floor((st.upg.cost.gold || 0) * 0.5);
        refundW += Math.floor((st.upg.cost.wood || 0) * 0.5);
        p.food = Math.min(getStorageCap(p.castleLvl), p.food + Math.floor((st.upg.cost.food || 0) * 0.5));
      }
      removedItems.push({ id: st.id, gx: st.gx, gy: st.gy, code: st.code });
      this._freeStruct(st);
      p.structures.splice(i, 1);
      removed++;
    }
    if (removed === 0) return { error: 'Kaldırılabilir yapı seçilmedi (Ana Kale ve Sınır Karakolu kaldırılamaz).' };

    p.gold = Math.min(9999, p.gold + refundG);
    p.wood = Math.min(9999, p.wood + refundW);
    const scouts = p.structures.filter((s) => s.code === 15);
    p.scoutLvl = scouts.length ? Math.max(...scouts.map((s) => s.level || 1)) : 1;
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    return { ok: true, removed, refundG, refundW, removedItems };
  }

  handleRemoveCell(playerId, { gx, gy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Kaldırılamaz.' };
    const occ = this.cellOcc.get(ckey(Math.round(gx), Math.round(gy)));
    if (!occ || occ.ownerId !== p.id) return { error: 'Burada senin yapın yok.' };
    const st = p.structures.find((s) => s.id === occ.structId);
    if (!st) return { error: 'Yapı bulunamadı.' };
    if (st.code === 99 || st.code === 17) return { error: 'Ana Kale ve Sınır Karakolu kaldırılamaz.' };
    return this._removeStructsByIds(p, [st.id]);
  }

  /** Tekli veya çoklu seçili yapıların %50 kaynak iadeli geri dönüşümü */
  handleRemoveBatch(playerId, { structIds }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Kaldırılamaz.' };
    if (!Array.isArray(structIds) || !structIds.length) return { error: 'Kaldırılacak yapı seçilmedi.' };
    return this._removeStructsByIds(p, structIds.slice(0, 128));
  }

  /** Kilitli manuel hedef öldüğünde/yıkıldığında veya menzilden koptuğunda birimi olduğu yerde serbest bırakır (geri yürümez!) */
  _releaseManualTarget(u, { resume = true, destWx = null, destWy = null } = {}) {
    const wasManual = u.manualTarget;
    u.manualTarget = null;
    u.breachStructId = null;
    u.bodyBlockUnitId = null;
    u.moveOrder = false;
    u.attackMove = true;
    u.anchorWx = u.wx;
    u.anchorWy = u.wy;
    u.targetWx = u.wx;
    u.targetWy = u.wy;
    u.cmdGroupId = 0;
    u.groupSpeed = 0;
    u.chaseNoHitTime = 0;
    u.path = null;
    u.pathIdx = 0;
    u._route = null;
    if (u.zoneId >= 0) u.assignedZoneId = u.zoneId;
    if (!resume || !wasManual || u.ownerId === 'wild' || u.hp <= 0) return;

    // Hedef öldü / yıkıldı / kaçtı: birlik olduğu yerde DONMAZ. Emrin verildiği bölgeye saldırarak ilerlemeye
    // devam eder; oraya zaten varmışsa bölgeyi tutup kalan düşmanlarla savaşır (yeni konum seçilene kadar).
    const dx = Number.isFinite(destWx) ? destWx : u.cmdDestWx;
    const dy = Number.isFinite(destWy) ? destWy : u.cmdDestWy;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const destZid = zoneAtLogical(this.continent, dx, dy);
    u.stance = 'aggressive';
    u.attackMove = true;
    u.forceMove = false;
    if (destZid >= 0) u.assignedZoneId = destZid;
    if (Math.hypot(dx - u.wx, dy - u.wy) <= 70 && (destZid < 0 || u.zoneId === destZid)) return;
    const key = u.cmdSeq ? `${u.ownerId}:${u.cmdSeq}` : `u${u.id}`;
    let b = this._resumeBatch.get(key);
    if (!b) { b = { ownerId: u.ownerId, teamId: u.teamId, units: [], sx: 0, sy: 0 }; this._resumeBatch.set(key, b); }
    u._resumeSeq = u.cmdSeq || 0;
    b.units.push(u);
    b.sx += dx; b.sy += dy;
  }

  /** Manuel hedefi biten birlikleri (aynı emir grubu birlikte) emir bölgesine duruş düzenini bozmadan yeniden yollar */
  _flushResumeBatch() {
    if (!this._resumeBatch.size) return;
    const batches = [...this._resumeBatch.values()];
    this._resumeBatch.clear();
    for (const b of batches) {
      const n = b.units.length;
      let cx = b.sx / n, cy = b.sy / n;
      // Arada yeni emir almış / ölmüş birlikleri ele (oyuncunun son emri her zaman önceliklidir)
      const list = b.units.filter((u) => this.units.has(u.id) && u.hp > 0 && !u.manualTarget && !u.moveOrder
        && (u.cmdSeq || 0) === (u._resumeSeq || 0));
      if (!list.length) continue;
      cx = Math.max(80, Math.min(this.continent.worldW - 80, cx));
      cy = Math.max(80, Math.min(this.continent.worldH - 80, cy));
      let mx = 0, my = 0;
      for (const u of list) { mx += u.wx; my += u.wy; }
      mx /= list.length; my /= list.length;
      if (this.nav.isTerrainBlocked(cx, cy, this.lakesFrozen)) {
        const near = this.nav.nearestWalkablePoint(cx, cy, this.lakesFrozen, b.teamId, mx, my);
        cx = near.wx; cy = near.wy;
      }
      if (this._gateOnWay(this.players.get(b.ownerId), list, cx, cy)) continue; // emir yeri karakolun arkasında kaldı: olduğu yeri tutar
      const dC = Math.hypot(cx - mx, cy - my);
      let fwdX = list[0].cmdFx || 1, fwdY = list[0].cmdFy || 0;
      if (dC > 40) { fwdX = (cx - mx) / dC; fwdY = (cy - my) / dC; }
      const fl = Math.hypot(fwdX, fwdY) || 1; fwdX /= fl; fwdY /= fl;
      const destZid = zoneAtLogical(this.continent, cx, cy);
      const { cmdGroupId, groupSpeed } = this._computeCohesiveMarch(list);
      const slots = computeMarchSlots(list, cx, cy);
      const places = this._resolveSlots(list, slots, cx, cy, b.ownerId, b.teamId, 2);
      const seq = this.nextCmdSeq++;
      list.forEach((u) => {
        const pos = places.get(u.id);
        u.cmdSeq = seq;
        u.assignedZoneId = destZid >= 0 ? destZid : u.zoneId;
        u.stance = 'aggressive';
        u.isGarrisoned = false;
        u.homeCampId = null;
        u.targetUnitId = null;
        u.targetStructId = null;
        u.targetDenZoneId = null;
        u.engagedTargetId = null;
        u.targetWx = pos.wx; u.targetWy = pos.wy;
        u.anchorWx = pos.wx; u.anchorWy = pos.wy;
        u.cmdDestWx = cx; u.cmdDestWy = cy;
        u.cmdFx = fwdX; u.cmdFy = fwdY;
        u.cmdGroupId = cmdGroupId;
        u.groupSpeed = groupSpeed;
        u.cmdMixed = groupSpeed;
        u.moveOrder = true;
        u.attackMove = true;
        u.forceMove = false;
      });
      this._assignGroupPaths(list, cx, cy, list[0].teamId, { allowBreach: true });
      this.hasBurst = true;
    }
  }

  /** Karışık orduda yürüyüş boyunca okçu ve atlıların tank şövalyeleri sollamaması için ortak tabur hızı üretir */
  _computeCohesiveMarch(list, exactSync = false) {
    let slowestSpeed = Infinity, fastestSpeed = 0;
    for (const u of list) {
      const sp = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).speed;
      if (sp < slowestSpeed) slowestSpeed = sp;
      if (sp > fastestSpeed) fastestSpeed = sp;
    }
    const isMixedSpeed = list.length > 1 && (fastestSpeed - slowestSpeed) > 5;
    return {
      cmdGroupId: isMixedSpeed ? this.nextCmdGroupId++ : 0,
      groupSpeed: isMixedSpeed ? (exactSync ? slowestSpeed : slowestSpeed * 1.15) : 0,
    };
  }

  /** Katı (SOLID) bina/in merkezi yerine orduya bakan yakın dövüş kuşatma noktasını (exR + 18) hesaplar */
  _computeSiegeApproach(list, centerX, centerY, exR, teamId) {
    let mx = 0, my = 0;
    for (const u of list) { mx += u.wx; my += u.wy; }
    mx /= list.length; my /= list.length;
    const dx = centerX - mx, dy = centerY - my;
    const d = Math.hypot(dx, dy);
    const fwdX = d > 1 ? dx / d : 1;
    const fwdY = d > 1 ? dy / d : 0;
    const standoffR = exR + 18;
    const rawX = centerX - fwdX * standoffR;
    const rawY = centerY - fwdY * standoffR;
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    const walk = this.nav.findNearestWalkable(rawX, rawY, this.lakesFrozen, teamId, 12);
    return { wx: walk.wx, wy: walk.wy, fwdX, fwdY, mx, my };
  }

  /** Bölge birimin kendi ya da müttefik toprağı mı? */
  _isFriendlyZone(u, zid) {
    const oid = zid >= 0 ? this.zoneOwners[zid] : null;
    if (!oid) return false;
    if (oid === u.ownerId) return true;
    const o = this.players.get(oid);
    return !!(o && o.teamId === u.teamId);
  }

  /**
   * Karma orduda atlı, önündeki piyade düşmana değene (+CAVALRY_HOLD_SEC) kadar tabur hızında bekler; sonra tam hızla dalar.
   * Piyade kalmadıysa ya da çok uzun sürerse beklemez.
   */
  _holdsCavalry(u, foot, dist) {
    if (u.kind !== 'knight' || !(u.cmdMixed > 0) || !u.cmdSeq || dist < 45) return false;
    const k = `${u.ownerId}:${u.cmdSeq}`;
    const contactAt = foot.get(k);
    if (contactAt === undefined) return false;
    if (contactAt >= 0) return this.elapsed - contactAt < COMBAT_MATH.CAVALRY_HOLD_SEC;
    if (u._cavHoldSeq !== u.cmdSeq) { u._cavHoldSeq = u.cmdSeq; u._cavHoldAt = this.elapsed; }
    return this.elapsed - u._cavHoldAt < COMBAT_MATH.CAVALRY_HOLD_MAX_SEC;
  }

  /** Senkron tabur hızı kilidi: hedefe >155 uzakta ve çatışma başlamamışken tankların sollanmasını önler */
  /**
   * Karma ordunun adımı: herkes kendi yuvasına aynı yolu kalmış olacak hızda yürür (yani dizilişini koruyarak).
   * Ölçü kümenin en ağır sınıfıdır: önden giden okçu/atlı yavaşlar, geride kalan kendi hızına kadar açılır.
   */
  _paceGroups(units) {
    const G = this._pace;
    G.clear();
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      u._rem = -1;
      if (!(u.cmdGroupId > 0) || !(u.groupSpeed > 0) || !u.moveOrder || u.hp <= 0 || !u.path || !u.path.length) continue;
      let rem = 0, px = u.wx, py = u.wy;
      for (let j = u.pathIdx; j < u.path.length; j++) { const p = u.path[j]; rem += Math.sqrt((p.wx - px) ** 2 + (p.wy - py) ** 2); px = p.wx; py = p.wy; }
      u._rem = rem;
      let g = G.get(u._corridor);
      if (!g) G.set(u._corridor, g = { min: Infinity, near: Infinity, sum: 0, n: 0 });
      g.min = Math.min(g.min, (UNIT_STATS[u.kind] || UNIT_STATS.soldier).speed);
      g.near = Math.min(g.near, rem);
    }
    if (!G.size) return;
    for (let i = 0; i < units.length; i++) {   // ölçü: en ağır sınıfın ortalaması (çok geride kalmış kopuklar sayılmaz)
      const u = units[i], g = u._rem >= 0 ? G.get(u._corridor) : null;
      if (g && u._rem < g.near + 300 && (UNIT_STATS[u.kind] || UNIT_STATS.soldier).speed < g.min + 1) { g.sum += u._rem; g.n++; }
    }
    for (let i = 0; i < units.length; i++) {
      const u = units[i], g = u._rem >= 0 ? G.get(u._corridor) : null;
      // Ağır sınıfın kendisi en çok %10 bekler: ordu, geride kalan bir iki asker için sürünmez
      if (g) u.pace = g.n ? g.min * Math.max((UNIT_STATS[u.kind] || UNIT_STATS.soldier).speed < g.min + 1 ? 0.9 : 0.7, Math.min(1.6, 1 + (u._rem - g.sum / g.n) / 80)) : 0;
    }
  }

  _effectiveApproachSpeed(u, st, distToGoal, engagedGroups) {
    let spd = st.speed * (u.winterSick ? 0.85 : 1.0);
    if (u.cmdGroupId > 0 && u.groupSpeed > 0 && !engagedGroups.has(u.cmdGroupId)) {
      if (distToGoal > 155) {
        spd = Math.min(spd, u.pace || u.groupSpeed);
      } else {
        u.cmdGroupId = 0;
        u.groupSpeed = 0;
      }
    }
    return spd * Heroes.moveMult(this, u);
  }

  /**
   * RTS Birlik / Bölük Hareket, Senkron Yürüyüş & Saldırı Emri. Ordu duruş düzenini bozmadan yürür; 3 hatlı saf yalnız oyuncu cephe
   * yönü verdiyse (fx, fy) kurulur. viaGate: emir zaten yolu kesen karakola çevrildi (_orderGate).
   */
  handleCommandUnits(playerId, { unitIds, wx, wy, fx = null, fy = null, targetUnitId = null, targetStructId = null, targetDenZoneId = null, forceMove = false }, viaGate = false) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };

    let list = [];
    if (Array.isArray(unitIds) && unitIds.length) {
      // Yinelenen kimlik tek sayılır: yuva dizilimi listenin karesiyle büyür, şişirilmiş liste sunucuyu kilitlemesin
      for (const id of new Set(unitIds.map(Number))) {
        const u = this.units.get(id);
        if (u && u.ownerId === playerId && !u.ctl) list.push(u);
      }
    } else {
      for (const u of this.units.values()) if (u.ownerId === playerId && !u.ctl) list.push(u);
    }
    if (!list.length) return { error: 'Seçili birlik bulunamadı.' };
    for (const u of list) u.followHero = false;
    const cmdSeq = this.nextCmdSeq++;

    // 1) Doğrudan düşman birliğe veya yabani kurda odak saldırı emri (manualTarget = 'unit')
    if (targetUnitId !== null && targetUnitId !== undefined) {
      const tgt = this.units.get(Number(targetUnitId));
      const truce = tgt ? this._truceLeft(p.id, tgt.ownerId) : 0;
      if (truce > 0) return { error: `İttifak yeni bozuldu: ${Math.ceil(truce)} sn saldıramazsın.` };
      if (tgt && this._isHostile(p.id, p.teamId, tgt.ownerId, tgt.teamId)) {
        const gate = viaGate ? null : this._orderGate(p, list, tgt.wx, tgt.wy);
        if (gate) return gate;
        const tgtZid = tgt.zoneId >= 0 ? tgt.zoneId : zoneAtLogical(this.continent, tgt.wx, tgt.wy);
        const { cmdGroupId, groupSpeed } = this._computeCohesiveMarch(list, true);
        let mx = 0, my = 0;
        for (const u of list) { mx += u.wx; my += u.wy; }
        mx /= list.length; my /= list.length;
        const dC = Math.hypot(tgt.wx - mx, tgt.wy - my);
        const fwdX = dC > 1 ? (tgt.wx - mx) / dC : 1;
        const fwdY = dC > 1 ? (tgt.wy - my) / dC : 0;
        const slots = computeMarchSlots(list, tgt.wx, tgt.wy);

        const places = dC > 155 ? this._resolveSlots(list, slots, tgt.wx, tgt.wy, p.id, p.teamId, 2) : null;
        list.forEach((u) => {
          const pos = places ? places.get(u.id) : { wx: tgt.wx, wy: tgt.wy };
          u.stance = 'aggressive';
          u.assignedZoneId = tgtZid >= 0 ? tgtZid : u.zoneId;
          u.chaseNoHitTime = 0;
          u.isGarrisoned = false;
          u.homeCampId = null;
          u.manualTarget = 'unit';
          // ÖNEMLİ: Tıklama anındaki HEDEF konumu kaydedilir (>380 uzaktaki düşmana ilk yaklaşmada düşmez!)
          u.manualOriginWx = tgt.wx;
          u.manualOriginWy = tgt.wy;
          u.breachStructId = null;
          u.bodyBlockUnitId = null;
          u.targetUnitId = tgt.id;
          u.targetStructId = null;
          u.targetDenZoneId = null;
          u.engagedTargetId = null;
          u.path = null;
          u.pathIdx = 0;
          u.stuckTicks = 0;
          u.targetWx = pos.wx;
          u.targetWy = pos.wy;
          u.anchorWx = tgt.wx;
          u.anchorWy = tgt.wy;
          u.cmdDestWx = tgt.wx;
          u.cmdDestWy = tgt.wy;
          u.cmdFx = fwdX;
          u.cmdFy = fwdY;
          u.cmdGroupId = cmdGroupId;
          u.cmdSeq = cmdSeq;
          u.groupSpeed = groupSpeed;
          u.cmdMixed = groupSpeed;
          u.moveOrder = true;
          u.attackMove = true;
          u.forceMove = false;
        });
        this._assignGroupPaths(list, tgt.wx, tgt.wy, p.teamId, { allowBreach: true });
        this.hasBurst = true;
        return { ok: true, count: list.length, mode: 'attackUnit', targetId: tgt.id };
      }
    }

    // 2) Doğrudan düşman yapısına / kulesine odak saldırı emri (manualTarget = 'struct')
    if (targetStructId !== null && targetStructId !== undefined) {
      const found = this._findStructureById(Number(targetStructId));
      const truce = found ? this._truceLeft(p.id, found.owner.id) : 0;
      if (truce > 0) return { error: `İttifak yeni bozuldu: ${Math.ceil(truce)} sn saldıramazsın.` };
      if (found && this._isHostile(p.id, p.teamId, found.owner.id, found.owner.teamId)) {
        const sp = structLogicalCenter(found.st);
        const stZid = found.st.zoneId >= 0 ? found.st.zoneId : zoneAtLogical(this.continent, sp.lx, sp.ly);
        const exR = structExclRadius(found.st.code);
        const appr = this._computeSiegeApproach(list, sp.lx, sp.ly, exR, p.teamId);
        const gate = viaGate ? null : this._orderGate(p, list, appr.wx, appr.wy);
        if (gate) return gate;
        const { cmdGroupId, groupSpeed } = this._computeCohesiveMarch(list, true);
        const dArmy = Math.hypot(sp.lx - appr.mx, sp.ly - appr.my);
        const slots = computeMarchSlots(list, appr.wx, appr.wy);

        const places = dArmy > 155 ? this._resolveSlots(list, slots, appr.wx, appr.wy, p.id, p.teamId, 2) : null;
        list.forEach((u) => {
          const pos = places ? places.get(u.id) : { wx: appr.wx, wy: appr.wy };
          u.stance = 'aggressive';
          u.assignedZoneId = stZid >= 0 ? stZid : u.zoneId;
          u.chaseNoHitTime = 0;
          u.isGarrisoned = false;
          u.homeCampId = null;
          u.manualTarget = 'struct';
          u.manualOriginWx = sp.lx;
          u.manualOriginWy = sp.ly;
          u.breachStructId = null;
          u.bodyBlockUnitId = null;
          u.targetUnitId = null;
          u.targetStructId = found.st.id;
          u.targetDenZoneId = null;
          u.engagedTargetId = null;
          u.path = null;
          u.pathIdx = 0;
          u.stuckTicks = 0;
          u.targetWx = pos.wx;
          u.targetWy = pos.wy;
          u.anchorWx = appr.wx;
          u.anchorWy = appr.wy;
          u.cmdDestWx = sp.lx;
          u.cmdDestWy = sp.ly;
          u.cmdFx = appr.fwdX;
          u.cmdFy = appr.fwdY;
          u.cmdGroupId = cmdGroupId;
          u.cmdSeq = cmdSeq;
          u.groupSpeed = groupSpeed;
          u.cmdMixed = groupSpeed;
          u.moveOrder = true;
          u.attackMove = false;
          u.forceMove = false;
        });
        this._assignGroupPaths(list, appr.wx, appr.wy, p.teamId, { allowBreach: true });
        this.hasBurst = true;
        return { ok: true, count: list.length, mode: 'attackStruct', targetId: found.st.id };
      }
    }

    // 2.5) Doğrudan aktif Kurt İnine odak kuşatma/yıkım emri (manualTarget = 'den')
    if (targetDenZoneId !== null && targetDenZoneId !== undefined) {
      const den = this.wolfDens.find((d) => d.zoneId === Number(targetDenZoneId) && !d.destroyed);
      if (den) {
        const appr = this._computeSiegeApproach(list, den.denWx, den.denWy, 22, p.teamId);
        const gate = viaGate ? null : this._orderGate(p, list, appr.wx, appr.wy);
        if (gate) return gate;
        const { cmdGroupId, groupSpeed } = this._computeCohesiveMarch(list, true);
        const dArmy = Math.hypot(den.denWx - appr.mx, den.denWy - appr.my);
        const slots = computeMarchSlots(list, appr.wx, appr.wy);

        const places = dArmy > 155 ? this._resolveSlots(list, slots, appr.wx, appr.wy, p.id, p.teamId, 2) : null;
        list.forEach((u) => {
          const pos = places ? places.get(u.id) : { wx: appr.wx, wy: appr.wy };
          u.stance = 'aggressive';
          u.assignedZoneId = den.zoneId;
          u.chaseNoHitTime = 0;
          u.isGarrisoned = false;
          u.homeCampId = null;
          u.manualTarget = 'den';
          u.manualOriginWx = den.denWx;
          u.manualOriginWy = den.denWy;
          u.breachStructId = null;
          u.bodyBlockUnitId = null;
          u.targetUnitId = null;
          u.targetStructId = null;
          u.targetDenZoneId = den.zoneId;
          u.engagedTargetId = null;
          u.path = null;
          u.pathIdx = 0;
          u.stuckTicks = 0;
          u.targetWx = pos.wx;
          u.targetWy = pos.wy;
          u.anchorWx = appr.wx;
          u.anchorWy = appr.wy;
          u.cmdDestWx = den.denWx;
          u.cmdDestWy = den.denWy;
          u.cmdFx = appr.fwdX;
          u.cmdFy = appr.fwdY;
          u.cmdGroupId = cmdGroupId;
          u.cmdSeq = cmdSeq;
          u.groupSpeed = groupSpeed;
          u.cmdMixed = groupSpeed;
          u.moveOrder = true;
          u.attackMove = false;
          u.forceMove = false;
        });
        this._assignGroupPaths(list, appr.wx, appr.wy, p.teamId, { allowBreach: true });
        this.hasBurst = true;
        return { ok: true, count: list.length, mode: 'attackDen', targetDenZoneId: den.zoneId };
      }
    }

    // 3) Konuma senkron yürüyüş / acil geri çekilme (A* en kısa yol!)
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Geçersiz hedef.' };
    let cx = Math.max(80, Math.min(this.continent.worldW - 80, tx));
    let cy = Math.max(80, Math.min(this.continent.worldH - 80, ty));
    if (this.nav.isTerrainBlocked(cx, cy, this.lakesFrozen)) {
      // Dağ/göl üstüne tıklama: emir iptal edilmez, grubun yakasındaki en yakın yürünebilir eteğe yuvarlanır
      let gx = 0, gy = 0;
      for (const u of list) { gx += u.wx; gy += u.wy; }
      const near = this.nav.nearestWalkablePoint(cx, cy, this.lakesFrozen, p.teamId, gx / list.length, gy / list.length);
      cx = near.wx; cy = near.wy;
    }
    // Dağ içindeki kapalı küçük açıklığa tıklama: ordu ulaşamayacağı noktaya yürümeye çalışmasın
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    const outside = this.nav.pocketExit(cx, cy, this.lakesFrozen);
    if (outside) { cx = outside.wx; cy = outside.wy; }
    const gate = viaGate ? null : this._orderGate(p, list, cx, cy);
    if (gate) return gate;

    const destZid = zoneAtLogical(this.continent, cx, cy);
    const destOwner = destZid >= 0 ? this.zoneOwners[destZid] : null;
    const destOwnerP = destOwner ? this.players.get(destOwner) : null;
    const isFriendlyDest = destOwner === p.id || !!(destOwnerP && destOwnerP.teamId === p.teamId);
    let hostileNearDest = false;
    for (const other of this.units.values()) {
      if (other.hp > 0 && this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) {
        // Kendi bölgende düşman varsa bölge "temiz" değildir: asker yürürken de savaşır (çift tık yine zorla yürütür)
        if ((destOwner === p.id && other.zoneId === destZid)
          || (other.wx - cx) ** 2 + (other.wy - cy) ** 2 < 115 * 115) { hostileNearDest = true; break; }
      }
    }
    // Kendi temiz bölgene tıklanırsa veya açık forceMove (çift tık) gelirse dövüşten çıkıp kesin hareket et!
    // Müttefik bölgesine tıklandığında ise saldırı yürüyüşüyle (müttefike dost, düşmana hazır!) takviye gidilir.
    const isForceMove = !!forceMove || (destOwner === p.id && !hostileNearDest);
    const isAttackMove = !isForceMove && (!isFriendlyDest || hostileNearDest || destOwner !== p.id);

    // Yürüyüş veya oyuncunun sürükleyerek verdiği cephe yön vektörü
    let mx = 0, my = 0;
    for (const u of list) { mx += u.wx; my += u.wy; }
    mx /= list.length; my /= list.length;
    let fwdX, fwdY;
    const inFx = Number(fx), inFy = Number(fy);
    const drawn = fx !== null && fy !== null && Number.isFinite(inFx) && Number.isFinite(inFy) && Math.hypot(inFx, inFy) > 0.1;
    if (drawn) {
      const fl = Math.hypot(inFx, inFy);
      fwdX = inFx / fl;
      fwdY = inFy / fl;
    } else {
      const dCenter = Math.hypot(cx - mx, cy - my);
      const ang = dCenter > 2 ? Math.atan2(cy - my, cx - mx) : this._getZoneFrontAngle(destZid >= 0 ? destZid : p.homeZoneId);
      fwdX = Math.cos(ang);
      fwdY = Math.sin(ang);
    }

    // Karışık grupta senkron tabur hızı (okçular tankları sollamasın!)
    let slowestSpeed = Infinity, fastestSpeed = 0;
    for (const u of list) {
      const sp = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).speed;
      if (sp < slowestSpeed) slowestSpeed = sp;
      if (sp > fastestSpeed) fastestSpeed = sp;
    }
    const isMixedSpeed = list.length > 1 && (fastestSpeed - slowestSpeed) > 5;
    const cmdGroupId = isMixedSpeed ? this.nextCmdGroupId++ : 0;
    const groupSpeed = isMixedSpeed ? slowestSpeed * 1.15 : 0;

    const slots = drawn ? computeTacticalSlots(list, cx, cy, fwdX, fwdY) : computeMarchSlots(list, cx, cy);
    const places = this._resolveSlots(list, slots, cx, cy, p.id, p.teamId, 2);

    list.forEach((u) => {
      const pos = places.get(u.id);
      u.assignedZoneId = destZid >= 0 ? destZid : u.zoneId;
      if (!forceMove) {
        u.stance = (destOwner === p.id) ? 'defensive' : 'aggressive';
      }
      u.chaseNoHitTime = 0;
      u.isGarrisoned = false;
      u.homeCampId = null;
      u.manualTarget = null;
      u.breachStructId = null;
      u.bodyBlockUnitId = null;
      u.targetUnitId = null;
      u.targetStructId = null;
      u.targetDenZoneId = null;
      u.engagedTargetId = null;
      u.targetWx = pos.wx;
      u.targetWy = pos.wy;
      u.anchorWx = pos.wx;
      u.anchorWy = pos.wy;
      u.cmdDestWx = cx;
      u.cmdDestWy = cy;
      u.cmdFx = fwdX;
      u.cmdFy = fwdY;
      u.cmdGroupId = cmdGroupId;
      u.cmdSeq = cmdSeq;
      u._cepheSeq = drawn ? cmdSeq : undefined;
      u.groupSpeed = groupSpeed;
      u.cmdMixed = groupSpeed;
      u.moveOrder = true;
      u.attackMove = isAttackMove;
      u.forceMove = isForceMove;
    });

    this._assignGroupPaths(list, cx, cy, p.teamId, { allowBreach: !isForceMove });

    this.hasBurst = true;
    return {
      ok: true,
      count: list.length,
      mode: isForceMove ? 'forceMove' : (isAttackMove ? 'attackMove' : 'move'),
      targetWx: cx,
      targetWy: cy,
      fx: Number(fwdX.toFixed(3)),
      fy: Number(fwdY.toFixed(3)),
    };
  }

  handleStopUnits(playerId, { unitIds }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt) return { error: 'Geçersiz oyuncu.' };
    let count = 0;
    const idSet = Array.isArray(unitIds) && unitIds.length ? new Set(unitIds.map(Number)) : null;
    for (const u of this.units.values()) {
      if (u.ownerId !== playerId || u.ctl) continue;
      if (idSet && !idSet.has(u.id)) continue;
      u.followHero = false;
      u.targetWx = u.wx;
      u.targetWy = u.wy;
      u.anchorWx = u.wx;
      u.anchorWy = u.wy;
      if (u.moveOrder && u.kind !== 'commander') { u.cmdFx = u.fx; u.cmdFy = u.fy; }   // yürüdüğü yöne bakar; birlik _faceTogether ile birleşir
      // Oyuncu emri almıştır: dövüş bitince üssüne çağrılmaz (_tickRegroup)
      u.isGarrisoned = false;
      u.homeCampId = null;
      u.fightAt = undefined;
      // Durduğu bölge yeni görev yeridir: orada savaşır ve kuşatır (eski hedef bölgeye bağlı kalmaz)
      if (u.zoneId >= 0) u.assignedZoneId = u.zoneId;
      u.path = null;
      u.pathIdx = 0;
      u._route = null;
      u.manualTarget = null;
      u.breachStructId = null;
      u.bodyBlockUnitId = null;
      u.targetUnitId = null;
      u.targetStructId = null;
      u.targetDenZoneId = null;
      u.engagedTargetId = null;
      u.cmdGroupId = 0;
      u.groupSpeed = 0;
      u.moveOrder = false;
      u.forceMove = false;
      u.attackMove = true;
      if (u.stance === 'retreat') u.stance = 'defensive';
      count++;
    }
    this.hasBurst = true;
    return { ok: true, count };
  }

  handleAssignSquad(playerId, { unitIds, squad }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt) return { error: 'Geçersiz oyuncu.' };
    const sq = Math.max(0, Math.min(3, Math.floor(Number(squad) || 0)));
    const idSet = new Set(Array.isArray(unitIds) ? unitIds.map(Number) : []);
    if (sq > 0) {
      for (const u of this.units.values()) {
        if (u.ownerId !== playerId) continue;
        if (idSet.has(u.id)) u.squad = sq;
        else if (u.squad === sq) u.squad = 0;
      }
    } else {
      for (const u of this.units.values()) {
        if (u.ownerId === playerId && idSet.has(u.id)) u.squad = 0;
      }
    }
    this.hasBurst = true;
    return { ok: true, squad: sq, count: idSet.size };
  }

  // Eski tek-tabur komutuyla geriye dönük uyumluluk
  handleMoveRegiment(playerId, { wx, wy }) {
    return this.handleCommandUnits(playerId, { wx, wy });
  }

  handleUpgradeCastle(playerId) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Yükseltilemez.' };
    if (p.castleLvl >= 5) return { error: 'Ana Kale zaten Sv.5 (MAX).' };
    const castle = p.structures.find((s) => s.code === 99);
    if (!castle) return { error: 'Ana Kale bulunamadı.' };
    if (castle.upg) {
      const left = Math.max(0, castle.upg.until - this.elapsed);
      return { error: `Kale yükseltmesi sürüyor · ${Math.ceil(left)} sn kaldı.` };
    }
    const nextLvl = p.castleLvl + 1;
    const cost = BLITZ_CONFIG.castleUpgradeCost[nextLvl];
    if (p.gold < cost.gold || p.wood < cost.wood) return { error: `Kale Sv.${nextLvl} için ${cost.gold}A · ${cost.wood}O gerekli.` };
    p.gold -= cost.gold; p.wood -= cost.wood;
    this._beginUpgrade(p, castle, {
      toLv: nextLvl, dur: cost.dur,
      cost: { gold: cost.gold, wood: cost.wood, food: 0 },
    });
    this.hasBurst = true;
    return { ok: true, level: nextLvl, targetLevel: nextLvl, dur: cost.dur, pending: true, label: `Ana Kale Sv.${nextLvl}` };
  }

  /** 3 Taktik Duruş (Hücum / Hat Tut / Geri Çekil) — sunucu otoriteli. toCastle: karakola değil Ana Kaleye çekilir */
  handleSetStance(playerId, { unitIds, stance }, toCastle = false) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };
    const alias = { attack: 'aggressive', defend: 'defensive' };
    const norm = alias[stance] || stance;
    if (!['aggressive', 'defensive', 'retreat'].includes(norm)) return { error: 'Geçersiz duruş.' };

    const idSet = Array.isArray(unitIds) && unitIds.length ? new Set(unitIds.map(Number)) : null;
    const list = [];
    for (const u of this.units.values()) {
      if (u.ownerId !== playerId || u.ctl) continue;
      if (idSet && !idSet.has(u.id)) continue;
      list.push(u);
    }
    if (!list.length) return { error: 'Seçili birlik bulunamadı.' };
    for (const u of list) u.followHero = false;

    if (norm === 'retreat') {
      // En yakın kendi Ana Kale / Sınır Karakoluna acil geri çekilme (+%12 hız, forceMove=true)
      const safeBases = p.structures.filter((s) => (s.code === 99 || (s.code === 17 && !toCastle)) && s.hp > 0);
      let mx = 0, my = 0;
      for (const u of list) { mx += u.wx; my += u.wy; }
      mx /= list.length; my /= list.length;

      let bestBase = safeBases[0] || null, bestD2 = Infinity;
      for (const b of safeBases) {
        const sp = structLogicalCenter(b);
        const d2 = (sp.lx - mx) ** 2 + (sp.ly - my) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestBase = b; }
      }
      const z = this.continent.zones[p.homeZoneId];
      const usePlaza = (!bestBase || bestBase.code === 99) && Number.isFinite(p.rallyWx);
      const basePt = bestBase ? structLogicalCenter(bestBase) : { lx: z ? z.cx : this.continent.worldW / 2, ly: z ? z.cy : this.continent.worldH / 2 };
      const frontAng = this._getZoneFrontAngle(bestBase ? bestBase.zoneId : p.homeZoneId);
      const turf = usePlaza || !bestBase ? null : this._musterTurf(bestBase, p.id, p.teamId);
      const spot = turf ? this._musterSpot(turf, basePt, frontAng, 52, p.id, p.teamId) : { wx: basePt.lx, wy: basePt.ly };
      const rCx = usePlaza ? p.rallyWx : spot.wx;
      const rCy = usePlaza ? p.rallyWy : spot.wy;
      const rFx = usePlaza ? p.rallyFx : Math.cos(frontAng);
      const rFy = usePlaza ? p.rallyFy : Math.sin(frontAng);
      const slots = computeTacticalSlots(list, rCx, rCy, rFx, rFy, { tight: true });
      const safeZid = zoneAtLogical(this.continent, rCx, rCy);

      const places = this._resolveSlots(list, slots, rCx, rCy, p.id, p.teamId, 2, turf);
      list.forEach((u) => {
        const pos = places.get(u.id);
        u.isGarrisoned = usePlaza;
        u.homeCampId = null;
        // Yeni yeri güvenli üs: eski bölgesine (düşmanın yanına) geri dönmesin
        if (safeZid >= 0) u.assignedZoneId = safeZid;
        u.stance = 'retreat';
        u.forceMove = true;
        u.attackMove = false;
        u.manualTarget = null;
        u.breachStructId = null;
        u.bodyBlockUnitId = null;
        u.targetUnitId = null;
        u.targetStructId = null;
        u.targetDenZoneId = null;
        u.engagedTargetId = null;
        u.cmdGroupId = 0;
        u.groupSpeed = 0;
        u.targetWx = pos.wx;
        u.targetWy = pos.wy;
        u.anchorWx = pos.wx;
        u.anchorWy = pos.wy;
        u.cmdFx = rFx;
        u.cmdFy = rFy;
        u.moveOrder = true;
      });
      this._assignGroupPaths(list, rCx, rCy, p.teamId, { allowBreach: false });
    } else if (norm === 'defensive') {
      for (const u of list) {
        u.stance = 'defensive';
        u.forceMove = false;
        u.attackMove = true;
        // Dövüşe girmiş üs askeri hattını burada tutar, üssüne çağrılmaz; meydanda bekleyen düzenini korur
        if (u.fightAt !== undefined) { u.isGarrisoned = false; u.homeCampId = null; u.fightAt = undefined; }
        // Elle verilmiş saldırı hedefine yürürken "savun" denirse olduğu yerde mevzi alır
        if (u.manualTarget) { u.moveOrder = false; u.targetWx = u.wx; u.targetWy = u.wy; if (u.zoneId >= 0) u.assignedZoneId = u.zoneId; }
        u.manualTarget = null;
        u.breachStructId = null;
        u.bodyBlockUnitId = null;
        u.targetUnitId = null;
        u.targetStructId = null;
        u.targetDenZoneId = null;
        if (!u.moveOrder) {
          u.anchorWx = u.wx;
          u.anchorWy = u.wy;
        }
      }
    } else {
      for (const u of list) {
        u.stance = 'aggressive';
        u.forceMove = false;
        u.attackMove = true;
      }
    }
    this.hasBurst = true;
    return { ok: true, stance: norm, count: list.length };
  }

  /** Ana Kale Toplanma Sancağını (Kraliyet Toplanma Meydanı) oyuncunun seçtiği kendi çayırına taşır */
  handleSetRallyPoint(playerId, { wx, wy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Geçersiz konum.' };
    const zid = zoneAtLogical(this.continent, tx, ty);
    if (zid < 0 || this.zoneOwners[zid] !== p.id) {
      return { error: 'Toplanma Sancağı yalnız kendi toprağına dikilebilir.' };
    }
    if (this._minPlazaStructMargin(tx, ty) < 11) {
      return { error: 'Bina yakınına sancak dikilemez; açık bir çayır noktası seç.' };
    }
    if (this.nav.isTerrainBlocked(tx, ty, this.lakesFrozen)) {
      return { error: 'Dağ veya erimiş göl üstüne sancak dikilemez.' };
    }
    const castle = p.structures.find((s) => s.code === 99);
    const base = castle ? structLogicalCenter(castle) : { lx: tx, ly: ty };
    const dCastle = Math.hypot(tx - base.lx, ty - base.ly);
    const ang = dCastle > 8 ? Math.atan2(ty - base.ly, tx - base.lx) : this._getZoneFrontAngle(zid);
    p.rallyWx = tx;
    p.rallyWy = ty;
    p.rallyFx = Math.cos(ang);
    p.rallyFy = Math.sin(ang);
    p.rallyZoneId = zid;
    p.rallyCustom = true;
    this._rebalanceGarrison(p, { snap: false });
    this.hasBurst = true;
    return {
      ok: true,
      rallyWx: Number(p.rallyWx.toFixed(1)),
      rallyWy: Number(p.rallyWy.toFixed(1)),
      rallyFx: Number(p.rallyFx.toFixed(3)),
      rallyFy: Number(p.rallyFy.toFixed(3)),
      rallyTerrain: this.nav.isFrozenWater(p.rallyWx, p.rallyWy, this.lakesFrozen) ? 'ice' : 'land',
    };
  }

  /** Ek Şifa Sancağı satın alır ve oyuncunun kendi karasındaki herhangi bir bölgeye diker (birden fazla sancak!) */
  handleBuyBanner(playerId, { wx, wy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Sancak dikilemez.' };
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Geçersiz konum.' };
    const zid = zoneAtLogical(this.continent, tx, ty);
    if (zid < 0 || this.zoneOwners[zid] !== p.id || !this._hasZoneAnchor(p, zid)) {
      return { error: 'Şifa Sancağı yalnız kendi Kalen veya Karakolun bulunan toprağa dikilebilir.' };
    }
    if (this.nav.isTerrainBlocked(tx, ty, false)) {
      return { error: 'Dağ veya göl üstüne sancak dikilemez; kara seç.' };
    }
    if (this._minPlazaStructMargin(tx, ty) < 8) {
      return { error: 'Bina üstüne sancak dikilemez; biraz daha açık bir yer seç.' };
    }
    if (!Array.isArray(p.banners)) p.banners = [];
    // Aynı noktaya kazara çift sancak basılmasını önle
    const minGap = 28;
    if (Number.isFinite(p.rallyWx) && Math.hypot(tx - p.rallyWx, ty - p.rallyWy) < minGap) {
      return { error: 'Ana Toplanma Sancağı zaten bu noktada!' };
    }
    for (const b of p.banners) {
      if (Math.hypot(tx - b.wx, ty - b.wy) < minGap) {
        return { error: 'Burada zaten bir Şifa Sancağı var.' };
      }
    }
    const cost = BANNER_COST;
    if (p.gold < cost.gold || p.wood < cost.wood || p.food < (cost.food || 0)) {
      return { error: `Şifa Sancağı için ${cost.gold} Altın, ${cost.wood} Odun gerekli.` };
    }
    p.gold -= cost.gold;
    p.wood -= cost.wood;
    if (cost.food) p.food -= cost.food;
    const banner = {
      id: (this.nextBannerId = (this.nextBannerId || 1) + 1),
      wx: Number(tx.toFixed(1)),
      wy: Number(ty.toFixed(1)),
      zoneId: zid,
      terrain: this.nav.isFrozenWater(tx, ty, this.lakesFrozen) ? 'ice' : 'land',
    };
    p.banners.push(banner);
    this.hasBurst = true;
    return { ok: true, banner, banners: p.banners };
  }

  /** Kurt Kapanı kurar: kendi bölgende (Kale/Karakol şartı yok), kara üstünde, bina dışında; bölge başına en fazla TRAP_CONFIG.maxPerZone */
  handlePlaceTrap(playerId, { wx, wy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Kapan kurulamaz.' };
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Geçersiz konum.' };
    const zid = zoneAtLogical(this.continent, tx, ty);
    if (zid < 0 || this.zoneOwners[zid] !== p.id) return { error: 'Kurt Kapanı yalnız kendi toprağına kurulabilir.' };
    if (this.nav.isTerrainBlocked(tx, ty, false) || this.nav.isFrozenWater(tx, ty, this.lakesFrozen)) {
      return { error: 'Kapan dağ, göl veya buz üstüne kurulamaz.' };
    }
    if (this._minPlazaStructMargin(tx, ty) < 5) return { error: 'Bina üstüne kapan kurulamaz.' };
    if (!Array.isArray(p.traps)) p.traps = [];
    const C = TRAP_CONFIG;
    if (p.traps.filter((t) => t.zoneId === zid).length >= C.maxPerZone) {
      return { error: `Bu bölgede en fazla ${C.maxPerZone} Kurt Kapanı olabilir.` };
    }
    if (p.traps.some((t) => Math.hypot(tx - t.wx, ty - t.wy) < C.minGap)) return { error: 'Burada zaten bir kapan var.' };
    if (p.gold < C.cost.gold || p.wood < C.cost.wood) {
      return { error: `Kurt Kapanı için ${C.cost.gold} Altın, ${C.cost.wood} Odun gerekli.` };
    }
    p.gold -= C.cost.gold;
    p.wood -= C.cost.wood;
    const trap = {
      id: (this.nextTrapId = (this.nextTrapId || 1) + 1),
      wx: Number(tx.toFixed(1)),
      wy: Number(ty.toFixed(1)),
      zoneId: zid,
      armed: true,
      rearmAt: 0,
    };
    p.traps.push(trap);
    this.hasBurst = true;
    return { ok: true, trap, traps: p.traps };
  }

  /** Kapanların yeniden kurulması + elden çıkan bölgelerdeki kapanların sökülmesi */
  _tickTraps() {
    for (const p of this.players.values()) {
      if (!Array.isArray(p.traps) || !p.traps.length) continue;
      for (let i = p.traps.length - 1; i >= 0; i--) {
        const t = p.traps[i];
        if (this.zoneOwners[t.zoneId] !== p.id) { p.traps.splice(i, 1); this.hasBurst = true; continue; }
        if (!t.armed && this.elapsed >= t.rearmAt) { t.armed = true; this.hasBurst = true; }
      }
    }
  }

  /** Yabani kurt kurulu bir kapana bastı mı? Bastıysa kapanı kapatır, kurdu yaralar ve kıstırır. */
  _springTrapOn(u) {
    const C = TRAP_CONFIG;
    const r2 = C.triggerR * C.triggerR;
    for (const p of this.players.values()) {
      if (!Array.isArray(p.traps)) continue;
      for (const t of p.traps) {
        if (!t.armed || (u.wx - t.wx) ** 2 + (u.wy - t.wy) ** 2 > r2) continue;
        t.armed = false;
        t.rearmAt = this.elapsed + C.rearmSec;
        u.hp = Math.max(1, u.hp - C.dmg);
        u.trappedUntil = this.elapsed + (u.kind === 'wolf_alpha' ? C.holdSecAlpha : C.holdSec);
        u.hurtUntil = u.flinchUntil = 0;
        u.engagedTargetId = null;
        u.wx = t.wx; u.wy = t.wy;
        this._pushEvent({ type: 'trapSnap', x: t.wx, y: t.wy, ownerId: p.id, trapId: t.id, alpha: u.kind === 'wolf_alpha' ? 1 : 0 });
        this.hasBurst = true;
        return true;
      }
    }
    return false;
  }

  /** Tek Tuş "Olduğu Yerde Saf Tut" (HİZALA / R kısayolu): dağınık askerleri mevcut merkezlerinde sıkı 3-hat tabura dizer */
  handleReformUnits(playerId, { unitIds } = {}) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };
    const idSet = Array.isArray(unitIds) && unitIds.length ? new Set(unitIds.map(Number)) : null;
    const list = [];
    for (const u of this.units.values()) {
      if (u.ownerId !== playerId || u.hp <= 0 || u.ctl) continue;
      if (idSet && !idSet.has(u.id)) continue;
      list.push(u);
    }
    if (!list.length) return { error: 'Hizalanacak birlik seçilmedi.' };
    for (const u of list) u.followHero = false;

    let mx = 0, my = 0;
    for (const u of list) { mx += u.wx; my += u.wy; }
    mx /= list.length; my /= list.length;

    // Ordu olduğu yerde hizalanır (toplanma sancağına geri yollanmaz)
    const cleanCenter = this._resolveValidSlotPos(mx, my, mx, my, p.id, p.teamId, 6, 0);
    mx = cleanCenter.wx;
    my = cleanCenter.wy;
    const zid = zoneAtLogical(this.continent, mx, my);

    // En yakın düşman / kurt tehdidi yönünü bul, yoksa bölge sınır cephesine dön
    let threatPt = null, bestD2 = 420 * 420;
    for (const other of this.units.values()) {
      if (other.hp <= 0 || !this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) continue;
      const d2 = (other.wx - mx) ** 2 + (other.wy - my) ** 2;
      if (d2 < bestD2) { bestD2 = d2; threatPt = { x: other.wx, y: other.wy }; }
    }
    if (!threatPt) {
      for (const den of this.wolfDens) {
        if (den.destroyed) continue;
        const d2 = (den.denWx - mx) ** 2 + (den.denWy - my) ** 2;
        if (d2 < bestD2) { bestD2 = d2; threatPt = { x: den.denWx, y: den.denWy }; }
      }
    }
    let fwdX, fwdY;
    if (threatPt && Math.hypot(threatPt.x - mx, threatPt.y - my) > 3) {
      const ang = Math.atan2(threatPt.y - my, threatPt.x - mx);
      fwdX = Math.cos(ang);
      fwdY = Math.sin(ang);
    } else {
      const ang = this._getZoneFrontAngle(zid >= 0 ? zid : p.homeZoneId);
      fwdX = Math.cos(ang);
      fwdY = Math.sin(ang);
    }

    const nearPlaza = Number.isFinite(p.rallyWx) && Math.hypot(mx - p.rallyWx, my - p.rallyWy) < 34;
    const slots = computeTacticalSlots(list, mx, my, fwdX, fwdY, { tight: true });
    const places = this._resolveSlots(list, slots, mx, my, p.id, p.teamId, 2.2);
    list.forEach((u) => {
      const pos = places.get(u.id);
      u.isGarrisoned = nearPlaza;
      if (u.stance === 'retreat') u.stance = 'defensive';
      u.manualTarget = null;
      u.breachStructId = null;
      u.bodyBlockUnitId = null;
      u.targetUnitId = null;
      u.targetStructId = null;
      u.targetDenZoneId = null;
      u.engagedTargetId = null;
      u.cmdGroupId = 0;
      u.groupSpeed = 0;
      u.targetWx = pos.wx;
      u.targetWy = pos.wy;
      u.anchorWx = pos.wx;
      u.anchorWy = pos.wy;
      u.cmdDestWx = mx;
      u.cmdDestWy = my;
      u.cmdFx = fwdX;
      u.cmdFy = fwdY;
      u.moveOrder = true;
      u.attackMove = true;
      u.forceMove = false;
    });
    this._assignGroupPaths(list, mx, my, p.teamId, { allowBreach: false });

    this.hasBurst = true;
    return {
      ok: true,
      count: list.length,
      cx: Number(mx.toFixed(1)),
      cy: Number(my.toFixed(1)),
      fx: Number(fwdX.toFixed(3)),
      fy: Number(fwdY.toFixed(3)),
    };
  }

  // ===========================================================================
  // İTTİFAK, EKİP OYBİRLİĞİ OYLAMASI & BOT DİPLOMASİ MOTORU (Maks 3 Krallık)
  // ===========================================================================

  _pairKey(idA, idB) {
    return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
  }

  /** Verilen teamId içindeki hayatta olan tüm krallıkları döndürür */
  _getTeamMembers(teamId) {
    const out = [];
    for (const p of this.players.values()) {
      if (!p.eliminatedAt && p.teamId === teamId) out.push(p);
    }
    return out;
  }

  /** Üye krallıkların kendi sınır renkleriyle en yüksek kontrastı veren boş Pakt ikincil rengini seçer */
  _pickDistinctAlliancePact(memberPlayers) {
    const usedColors = new Set([...this.alliances.values()].map((a) => a.color.toLowerCase()));
    const usedNames = new Set([...this.alliances.values()].map((a) => a.name));
    const memIds = new Set(memberPlayers.map((p) => p.id));
    const memColors = memberPlayers.map((p) => p.color).filter(Boolean);

    // İttifak bloğuna sınır komşusu olan diğer krallıkların renklerini de hesaba kat
    const neighborColors = [];
    for (const e of this.continent.edges) {
      if (e.zoneB < 0) continue;
      const oA = this.zoneOwners[e.zoneA], oB = this.zoneOwners[e.zoneB];
      if (!oA || !oB || oA === oB) continue;
      if (memIds.has(oA) && !memIds.has(oB)) {
        const np = this.players.get(oB);
        if (np?.color) neighborColors.push(np.color);
      } else if (memIds.has(oB) && !memIds.has(oA)) {
        const np = this.players.get(oA);
        if (np?.color) neighborColors.push(np.color);
      }
    }

    let best = ALLIANCE_PACTS[0];
    let bestScore = -1;
    for (const cand of ALLIANCE_PACTS) {
      let minMemDE = 120;
      for (const mc of memColors) minMemDE = Math.min(minMemDE, colorDeltaELab(cand.color, mc));
      let minNeighDE = 90;
      for (const nc of neighborColors) minNeighDE = Math.min(minNeighDE, colorDeltaELab(cand.color, nc));
      const unusedBonus = (!usedColors.has(cand.color.toLowerCase()) ? 240 : 0) + (!usedNames.has(cand.name) ? 60 : 0);
      const sc = minMemDE * 2.4 + minNeighDE * 0.75 + unusedBonus;
      if (sc > bestScore) {
        bestScore = sc;
        best = cand;
      }
    }
    const suffix = usedNames.has(best.name) ? ` ${ROMAN_ALLIANCE(this.nextAllianceId)}` : '';
    return { name: `${best.name}${suffix}`, color: best.color };
  }

  /** İki krallığın sınır komşusu veya yakın sınır (<= 2 Voronoi komşuluk adımı veya <= 5.2 km) olup olmadığını hesaplar */
  _arePlayersBorderNear(idA, idB) {
    const pA = this.players.get(idA);
    const pB = this.players.get(idB);
    if (!pA || !pB) return { near: false, directNeighbor: false, minHop: 99, distKm: 99 };

    const setA = new Set();
    const setB = new Set();
    for (let zi = 0; zi < this.zoneOwners.length; zi++) {
      if (this.zoneOwners[zi] === idA) setA.add(zi);
      else if (this.zoneOwners[zi] === idB) setB.add(zi);
    }
    let directNeighbor = false;
    let twoHop = false;
    for (const za of setA) {
      const nbs = this.continent.zones[za]?.neighbors || [];
      for (const nb of nbs) {
        if (setB.has(nb)) { directNeighbor = true; break; }
        const nbs2 = this.continent.zones[nb]?.neighbors || [];
        for (const nb2 of nbs2) {
          if (setB.has(nb2)) { twoHop = true; break; }
        }
      }
      if (directNeighbor) break;
    }
    const distKm = Number(distanceKm(this.continent, pA.homeZoneId, pB.homeZoneId).toFixed(1));
    const minHop = directNeighbor ? 1 : twoHop ? 2 : 3;
    return {
      near: directNeighbor || twoHop || distKm <= 5.2,
      directNeighbor,
      minHop,
      distKm,
    };
  }

  /** İttifak kurulduğunda müttefik orduların tüm birim teamId alanlarını senkronlar ve birbirlerine kilitli saldırıları anında keser */
  _disengageAlliedUnits(teamId) {
    for (const u of this.units.values()) {
      if (u.ownerId === 'wild') continue;
      const owner = this.players.get(u.ownerId);
      if (owner) u.teamId = owner.teamId;
    }
    for (const u of this.units.values()) {
      if (u.ownerId === 'wild' || u.teamId !== teamId) continue;
      if (u.targetUnitId !== null) {
        const tu = this.units.get(u.targetUnitId);
        if (tu && !this._isHostile(u.ownerId, u.teamId, tu.ownerId, tu.teamId)) {
          u.targetUnitId = null;
          if (u.manualTarget === 'unit') this._releaseManualTarget(u);
        }
      }
      if (u.bodyBlockUnitId !== null) {
        const bu = this.units.get(u.bodyBlockUnitId);
        if (bu && !this._isHostile(u.ownerId, u.teamId, bu.ownerId, bu.teamId)) {
          u.bodyBlockUnitId = null;
        }
      }
      if (u.targetStructId !== null) {
        const ts = this._findStructureById(u.targetStructId);
        if (ts && !this._isHostile(u.ownerId, u.teamId, ts.owner.id, ts.owner.teamId)) {
          u.targetStructId = null;
          if (u.manualTarget === 'struct') this._releaseManualTarget(u);
        }
      }
      if (u.breachStructId !== null) {
        const bs = this._findStructureById(u.breachStructId);
        if (bs && !this._isHostile(u.ownerId, u.teamId, bs.owner.id, bs.owner.teamId)) {
          u.breachStructId = null;
          u.path = null;
          u.pathIdx = 0;
        }
      }
      u.engagedTargetId = null;
    }
    this.nav.markDirty();
  }

  /** İttifak daveti gönderir; gönderen bir ittifaktaysa mevcut tüm müttefiklerin VE davet edilen tarafın oybirliği (✓/×) gerekir */
  handleProposeAlliance(senderId, { targetPlayerId } = {}) {
    const sender = this.players.get(senderId);
    const target = this.players.get(String(targetPlayerId || ''));
    if (!sender || sender.eliminatedAt || this.status === 'ended') return { error: 'İttifak teklifi gönderilemez.' };
    if (!target || target.eliminatedAt) return { error: 'Hedef krallık bulunamadı veya elendi.' };
    if (sender.id === target.id) return { error: 'Kendi krallığına davet gönderemezsin.' };
    if (sender.teamId === target.teamId) return { error: 'Bu krallık zaten müttefikin!' };

    const cdUntil = this.allianceCooldowns.get(this._pairKey(sender.id, target.id)) || 0;
    if (cdUntil > this.elapsed) {
      return { error: `Yeni teklif için ${Math.ceil(cdUntil - this.elapsed)} sn beklemelisin.` };
    }

    const teamA = this._getTeamMembers(sender.teamId);
    const teamB = this._getTeamMembers(target.teamId);
    if (teamA.length + teamB.length > MAX_ALLIANCE_MEMBERS) {
      return { error: `Bir ittifakta en fazla ${MAX_ALLIANCE_MEMBERS} krallık yer alabilir!` };
    }

    for (const prop of this.allianceProposals.values()) {
      const samePair = (prop.senderId === sender.id && prop.targetId === target.id)
        || (prop.senderId === target.id && prop.targetId === sender.id)
        || (this.players.get(prop.senderId)?.teamId === sender.teamId && this.players.get(prop.targetId)?.teamId === target.teamId)
        || (this.players.get(prop.senderId)?.teamId === target.teamId && this.players.get(prop.targetId)?.teamId === sender.teamId);
      if (samePair) {
        return { error: 'Bu krallıkla zaten bekleyen bir ittifak oylaması var.' };
      }
    }

    const requiredVoters = [];
    for (const m of teamA) {
      if (m.id !== sender.id && !requiredVoters.includes(m.id)) requiredVoters.push(m.id);
    }
    for (const m of teamB) {
      if (m.id !== sender.id && !requiredVoters.includes(m.id)) requiredVoters.push(m.id);
    }
    if (!requiredVoters.length) return { error: 'Onaylayacak krallık bulunamadı.' };

    const botVoteAt = {};
    for (const vid of requiredVoters) {
      const vp = this.players.get(vid);
      if (vp && (vp.isBot || vp.graceAiActive)) {
        botVoteAt[vid] = this.elapsed + 1.35 + Math.random() * 1.45;
      }
    }

    const prop = {
      id: this.nextProposalId++,
      senderId: sender.id,
      targetId: target.id,
      senderTeamIds: teamA.map((m) => m.id),
      targetTeamIds: teamB.map((m) => m.id),
      requiredVoters,
      votes: { [sender.id]: 'yes' },
      createdAt: this.elapsed,
      expiresAt: this.elapsed + ALLIANCE_PROPOSAL_TTL,
      botVoteAt,
    };
    this.allianceProposals.set(prop.id, prop);

    const jointArmy = [...teamA, ...teamB].reduce((acc, m) => acc + this._countPlayerUnits(m.id), 0);
    this._pushEvent({
      type: 'allianceProposed',
      proposalId: prop.id,
      senderId: sender.id,
      senderName: sender.nickname,
      targetId: target.id,
      targetName: target.nickname,
      requiredVoters,
      jointArmy,
    });
    this.hasBurst = true;
    return {
      ok: true,
      proposalId: prop.id,
      requiredCount: requiredVoters.length,
      jointArmy,
      targetArmy: this._countPlayerUnits(target.id),
    };
  }

  /** İttifak davetine veya ekip içi müttefik onayına yanıt verir (accept: true = Yeşil ✓, false = Çarpı ×) */
  handleRespondAlliance(voterId, { proposalId, accept } = {}) {
    const voter = this.players.get(voterId);
    if (!voter || voter.eliminatedAt || this.status === 'ended') return { error: 'Oylama yapılamaz.' };
    const prop = this.allianceProposals.get(Number(proposalId));
    if (!prop) return { error: 'Bu ittifak teklifinin süresi doldu veya sonuçlandı.' };
    if (!prop.requiredVoters.includes(voterId)) return { error: 'Bu oylamada oy hakkın yok.' };

    if (!accept) {
      this.allianceProposals.delete(prop.id);
      this.allianceCooldowns.set(this._pairKey(prop.senderId, prop.targetId), this.elapsed + 12);
      const sender = this.players.get(prop.senderId);
      const target = this.players.get(prop.targetId);
      this._pushEvent({
        type: 'allianceRejected',
        proposalId: prop.id,
        senderId: prop.senderId,
        senderName: sender?.nickname || 'Krallık',
        targetId: prop.targetId,
        targetName: target?.nickname || 'Krallık',
        rejecterId: voter.id,
        rejecterName: voter.nickname,
        involvedIds: [...new Set([prop.senderId, prop.targetId, ...prop.requiredVoters])],
      });
      this.hasBurst = true;
      return { ok: true, status: 'rejected' };
    }

    prop.votes[voterId] = 'yes';
    const allApproved = prop.requiredVoters.every((vid) => {
      const vp = this.players.get(vid);
      return !vp || vp.eliminatedAt || prop.votes[vid] === 'yes';
    });

    if (!allApproved) {
      this.hasBurst = true;
      return { ok: true, status: 'pending' };
    }

    return this._finalizeAllianceProposal(prop);
  }

  /** Tüm üyeler oybirliğiyle kabul ettiğinde ittifakı resmen kurar / genişletir (maks 3 üye) */
  _finalizeAllianceProposal(prop) {
    this.allianceProposals.delete(prop.id);
    const sender = this.players.get(prop.senderId);
    const target = this.players.get(prop.targetId);
    if (!sender || sender.eliminatedAt || !target || target.eliminatedAt) {
      return { error: 'Taraflardan biri elendiği için ittifak kurulamadı.' };
    }
    if (sender.teamId === target.teamId) {
      return { ok: true, status: 'already_allied' };
    }

    const teamA = this._getTeamMembers(sender.teamId);
    const teamB = this._getTeamMembers(target.teamId);
    const combined = [...teamA];
    for (const m of teamB) if (!combined.some((x) => x.id === m.id)) combined.push(m);

    if (combined.length > MAX_ALLIANCE_MEMBERS) {
      return { error: `İttifak kapasitesi aşıldı (en fazla ${MAX_ALLIANCE_MEMBERS} krallık).` };
    }

    // Mevcut bir ittifak varsa onu genişlet, yoksa yeni Pakt oluştur
    let aly = (sender.allianceId && this.alliances.get(sender.allianceId))
      || (target.allianceId && this.alliances.get(target.allianceId))
      || null;
    const isJoinExisting = !!aly;

    if (!aly) {
      const id = `aly_${this.nextAllianceId++}`;
      const pact = this._pickDistinctAlliancePact(combined);
      aly = {
        id,
        name: pact.name,
        color: pact.color,
        members: new Set(combined.map((m) => m.id)),
        createdAt: this.elapsed,
      };
      this.alliances.set(id, aly);
    } else {
      // İki ayrı 1-2 kişilik yapı birleşiyorsa eski diğer kaydı temizle
      for (const m of combined) {
        if (m.allianceId && m.allianceId !== aly.id) this.alliances.delete(m.allianceId);
        aly.members.add(m.id);
      }
    }

    for (const m of combined) {
      m.teamId = aly.id;
      m.allianceId = aly.id;
      m.allianceName = aly.name;
      m.allianceColor = aly.color;
    }

    this._disengageAlliedUnits(aly.id);

    // Artık 3 üyeyi aşacak veya aynı takım içinde kalmış bekleyen teklifleri temizle
    for (const [otherId, otherProp] of [...this.allianceProposals.entries()]) {
      const sP = this.players.get(otherProp.senderId);
      const tP = this.players.get(otherProp.targetId);
      if (!sP || !tP || sP.teamId === tP.teamId) {
        this.allianceProposals.delete(otherId);
        continue;
      }
      const cA = this._getTeamMembers(sP.teamId).length;
      const cB = this._getTeamMembers(tP.teamId).length;
      if (cA + cB > MAX_ALLIANCE_MEMBERS) {
        this.allianceProposals.delete(otherId);
      }
    }

    const memberIds = [...aly.members];
    const memberNames = memberIds.map((id) => this.players.get(id)?.nickname || 'Krallık');
    const jointArmy = memberIds.reduce((acc, id) => acc + this._countPlayerUnits(id), 0);

    // Kıtadaki HERKESE sağ tarafta ittifak kuruldu bildirimi gönder!
    this._pushEvent({
      type: 'allianceFormed',
      allianceId: aly.id,
      allianceName: aly.name,
      allianceColor: aly.color,
      senderId: sender.id,
      senderName: sender.nickname,
      targetId: target.id,
      targetName: target.nickname,
      joinedExisting: isJoinExisting ? 1 : 0,
      memberIds,
      memberNames,
      jointArmy,
    });
    this.hasBurst = true;
    return { ok: true, status: 'formed', allianceId: aly.id, allianceName: aly.name, allianceColor: aly.color, jointArmy };
  }

  /**
   * Üyelerden herhangi biri ittifakı bozabilir; eski müttefiklere ve tüm kıtaya sağ tarafta uyarı düşer.
   * Bozanın müttefik toprağında askeri varken bozulmaz. Müttefikin onun toprağında askeri varsa önce onlar kendi kalesine döner,
   * ittifak çıktıkları anda bozulur (_tickAllianceLeave); bozulunca iki taraf ALLIANCE_TRUCE_SEC boyunca birbirine saldıramaz.
   */
  handleBreakAlliance(playerId) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'İttifak bozulamaz.' };
    if (!p.allianceId || !this.alliances.has(p.allianceId)) {
      return { error: 'Aktif bir ittifakta değilsin.' };
    }

    const aly = this.alliances.get(p.allianceId);
    const { mine, host, guests } = this._breakBlockers(p, aly);
    if (mine) return { error: `Müttefik toprağındayken ittifak bozulamaz. Önce ${mine} askerini çek (${host?.nickname || 'Krallık'}).` };
    if (guests.length) {
      if (!p.allyLeaveAt) {
        p.allyLeaveAt = this.elapsed + ALLIANCE_RECALL_SEC;
        this._pushEvent({
          type: 'allianceLeaving', breakerId: p.id, breakerName: p.nickname, allianceName: aly.name,
          guestIds: [...new Set(guests.map((u) => u.ownerId))], guests: guests.length, sec: ALLIANCE_RECALL_SEC,
        });
        this.hasBurst = true;
      }
      this._recallGuests(guests);
      return { ok: true, pending: true, guests: guests.length, sec: Math.max(0, Math.ceil(p.allyLeaveAt - this.elapsed)) };
    }
    p.allyLeaveAt = 0;

    const formerMemberIds = [...aly.members];
    const pactName = aly.name;
    const pactColor = aly.color;

    aly.members.delete(p.id);
    p.teamId = p.id;
    p.allianceId = null;
    p.allianceName = null;
    p.allianceColor = null;
    for (const u of this.units.values()) {
      if (u.ownerId === p.id) {
        u.teamId = p.id;
        u.path = null;
        u.pathIdx = 0;
      }
    }

    // İlgili bekleyen tüm teklifleri iptal et
    for (const [pid, prop] of [...this.allianceProposals.entries()]) {
      if (prop.senderId === p.id || prop.targetId === p.id || prop.requiredVoters.includes(p.id)) {
        this.allianceProposals.delete(pid);
      }
    }

    let dissolved = false;
    if (aly.members.size <= 1) {
      dissolved = true;
      for (const remId of aly.members) {
        const rem = this.players.get(remId);
        if (rem) {
          rem.teamId = rem.id;
          rem.allianceId = null;
          rem.allianceName = null;
          rem.allianceColor = null;
          for (const u of this.units.values()) {
            if (u.ownerId === rem.id) {
              u.teamId = rem.id;
              u.path = null;
              u.pathIdx = 0;
            }
          }
        }
      }
      this.alliances.delete(aly.id);
    }

    for (const fid of formerMemberIds) {
      if (fid === p.id) continue;
      this.allianceCooldowns.set(this._pairKey(p.id, fid), this.elapsed + 24);
      this.truces.set(this._pairKey(p.id, fid), this.elapsed + ALLIANCE_TRUCE_SEC);
    }
    this.nav.markDirty();

    const remainingNames = [...aly.members].map((id) => this.players.get(id)?.nickname || 'Krallık');
    this._pushEvent({
      type: 'allianceBroken',
      breakerId: p.id,
      breakerName: p.nickname,
      allianceName: pactName,
      allianceColor: pactColor,
      formerMemberIds,
      remainingNames,
      dissolved: dissolved ? 1 : 0,
      truceSec: ALLIANCE_TRUCE_SEC,
    });
    this.hasBurst = true;
    return { ok: true, dissolved };
  }

  /** Ayrılmayı bekleten askerler: p'nin müttefik toprağındakileri (mine) ve müttefiklerin p'nin toprağındakileri (guests) */
  _breakBlockers(p, aly) {
    let mine = 0, host = null;
    const guests = [];
    for (const u of this.units.values()) {
      if (u.hp <= 0 || u.zoneId < 0 || !aly.members.has(u.ownerId)) continue;
      const zo = this.zoneOwners[u.zoneId];
      if (!zo || zo === u.ownerId || !aly.members.has(zo)) continue;
      if (u.ownerId === p.id) { mine++; host = host || this.players.get(zo); }
      else if (zo === p.id) guests.push(u);
    }
    return { mine, host, guests };
  }

  /** Misafir askerleri kendi Ana Kalesine yollar; zaten dönenlere dokunmaz. Oyuncunun sürdüğü komutan emir almaz, kendisi çıkar */
  _recallGuests(guests) {
    const byOwner = new Map();
    for (const u of guests) {
      if (u.ctl || (u.goingHome && u.stance === 'retreat' && u.moveOrder)) continue;
      if (!byOwner.has(u.ownerId)) byOwner.set(u.ownerId, []);
      byOwner.get(u.ownerId).push(u.id);
      u.goingHome = true;
    }
    for (const [pid, unitIds] of byOwner) this.handleSetStance(pid, { unitIds, stance: 'retreat' }, true);
  }

  /** Bekleyen ayrılmalar: misafir asker kalmayınca ittifak bozulur; süre dolunca hâlâ içeride olan kalesinin önüne alınır */
  _tickAllianceLeave() {
    for (const p of this.players.values()) {
      if (!p.allyLeaveAt) continue;
      const aly = !p.eliminatedAt && p.allianceId ? this.alliances.get(p.allianceId) : null;
      if (!aly) { p.allyLeaveAt = 0; continue; }
      const { mine, guests } = this._breakBlockers(p, aly);
      if (this.elapsed < p.allyLeaveAt) {
        if (guests.length) this._recallGuests(guests);
        else if (!mine) this.handleBreakAlliance(p.id);
        continue;
      }
      for (const u of guests) {
        const owner = this.players.get(u.ownerId), castle = owner?.structures.find((s) => s.code === 99 && s.hp > 0);
        if (!castle) continue;
        const pt = this._pickSpawnDoor(castle, owner.id, owner.teamId);
        u.wx = pt.wx; u.wy = pt.wy; u.path = null; u.pathIdx = 0;
        this._setZone(u, castle.zoneId);
        u.goingHome = false;
      }
      this._recallGuests(guests);           // kale önünde üst üste kalmasınlar, meydanda dizilsinler
      p.allyLeaveAt = 0;
      const r = this.handleBreakAlliance(p.id);
      // Bu arada kendi askeri müttefik toprağına girdiyse ayrılma düşer
      if (r.error) { this._pushEvent({ type: 'allianceLeaving', breakerId: p.id, cancelled: 1 }); this.hasBurst = true; }
    }
  }

  /** Elenen veya başlangıçta değiştirilen oyuncuyu aktif ittifak ve bekleyen oylamalardan hatasız düşürür */
  _onPlayerEliminatedAllianceCleanup(p) {
    if (!p) return;
    if (p.allianceId && this.alliances.has(p.allianceId)) {
      const aly = this.alliances.get(p.allianceId);
      aly.members.delete(p.id);
      p.teamId = p.id;
      p.allianceId = null;
      p.allianceName = null;
      p.allianceColor = null;
      if (aly.members.size <= 1) {
        for (const remId of aly.members) {
          const rem = this.players.get(remId);
          if (rem) {
            rem.teamId = rem.id;
            rem.allianceId = null;
            rem.allianceName = null;
            rem.allianceColor = null;
            for (const u of this.units.values()) if (u.ownerId === rem.id) u.teamId = rem.id;
          }
        }
        this.alliances.delete(aly.id);
      }
      this.nav?.markDirty();
    }
    for (const [propId, prop] of [...this.allianceProposals.entries()]) {
      if (prop.senderId === p.id || prop.targetId === p.id) {
        this.allianceProposals.delete(propId);
      } else if (prop.requiredVoters.includes(p.id)) {
        prop.requiredVoters = prop.requiredVoters.filter((id) => id !== p.id);
        if (prop.requiredVoters.length > 0 && prop.requiredVoters.every((vid) => prop.votes[vid] === 'yes')) {
          this._finalizeAllianceProposal(prop);
        } else if (prop.requiredVoters.length === 0) {
          this.allianceProposals.delete(propId);
        }
      }
    }
  }

  /** Botların gelen ittifak davetlerini ve ekip içi onaylarını değerlendirmesi */
  _evaluateBotAllianceVote(bot, prop) {
    const sender = this.players.get(prop.senderId);
    const target = this.players.get(prop.targetId);
    if (!sender || !target || sender.eliminatedAt || target.eliminatedAt) return false;

    // Ekip içi müttefik onayıysa (müttefikim 3. kişiyi davet etti): ihanet soğuması yoksa yüksek oranda onayla
    if (bot.teamId === sender.teamId && bot.id !== target.id) {
      const cd = this.allianceCooldowns.get(this._pairKey(bot.id, target.id)) || 0;
      return cd <= this.elapsed;
    }

    // Davet edilen taraf bot ise:
    // Gönderen şu an botun ana kalesine aktif saldırıyorsa reddet!
    const attackingBotHome = this.contestedZones.has(bot.homeZoneId) && [...this.units.values()].some(
      (u) => u.hp > 0 && u.zoneId === bot.homeZoneId && u.teamId === sender.teamId
    );
    if (attackingBotHome) return false;

    const prox = this._arePlayersBorderNear(sender.id, bot.id);
    // İnsan oyuncunun davetine (oynanış akıcılığı için) çok yüksek kabul; uzak ama barışçıl tekliflere de olumlu yaklaşım
    if (!sender.isBot) {
      if (prox.near) return true;
      return (bot.score <= sender.score * 1.65) || Math.random() < 0.80;
    }

    // Bot-Bot daveti: sınır komşusu ve güç dengesi mantıklıysa kabul et
    return prox.near && Math.random() < 0.82;
  }

  /** Süreli ittifak oylamalarını, bot oylarını ve botların kendi aralarındaki otonom ittifak diplomasisini yürütür */
  _tickAlliances(dt) {
    for (const [key, until] of this.truces) if (until <= this.elapsed) this.truces.delete(key);
    this._tickAllianceLeave();
    // 1) Bekleyen tekliflerin süre aşımı ve bot oy kararları
    for (const [propId, prop] of [...this.allianceProposals.entries()]) {
      if (this.elapsed >= prop.expiresAt) {
        this.allianceProposals.delete(propId);
        const sender = this.players.get(prop.senderId);
        const target = this.players.get(prop.targetId);
        this._pushEvent({
          type: 'allianceRejected',
          proposalId: prop.id,
          senderId: prop.senderId,
          senderName: sender?.nickname || 'Krallık',
          targetId: prop.targetId,
          targetName: target?.nickname || 'Krallık',
          rejecterId: null,
          rejecterName: 'Süre Doldu',
          expired: 1,
          involvedIds: [...new Set([prop.senderId, prop.targetId, ...prop.requiredVoters])],
        });
        this.hasBurst = true;
        continue;
      }
      for (const vid of [...prop.requiredVoters]) {
        if (prop.votes[vid]) continue;
        const vp = this.players.get(vid);
        if (!vp || vp.eliminatedAt) continue;
        if (vp.isBot || vp.graceAiActive) {
          const due = prop.botVoteAt?.[vid] ?? (this.elapsed + 1.5);
          if (this.elapsed >= due) {
            const yes = this._evaluateBotAllianceVote(vp, prop);
            this.handleRespondAlliance(vid, { proposalId: prop.id, accept: yes });
            break;
          }
        }
      }
    }

    // 2) Botların kendi aralarında (ve zaman zaman sınır komşusu insan oyuncuya!) otonom ittifak kurması / bozması
    this._botDiplomacyCd -= dt;
    if (this._botDiplomacyCd > 0 || this.elapsed < 26 || !this.botsSpawned) return;
    this._botDiplomacyCd = 24 + Math.random() * 14;

    const aliveList = [...this.players.values()].filter((p) => !p.eliminatedAt);
    if (aliveList.length < 4) return;

    // Nadir geç oyun bot pakt bozması: yalnızca İNSAN OLMAYAN bot-bot paktında, kıtada başka rakip neredeyse kalmadıysa
    const aliveTeams = new Set(aliveList.map((p) => p.teamId));
    if (this.elapsed > 360 && aliveTeams.size <= 2) {
      for (const aly of this.alliances.values()) {
        const mems = [...aly.members].map((id) => this.players.get(id)).filter((m) => m && !m.eliminatedAt);
        const allBots = mems.length >= 2 && mems.every((m) => m.isBot);
        if (allBots && (this.elapsed - aly.createdAt) > 95 && Math.random() < 0.35) {
          this.handleBreakAlliance(mems[0].id);
          return;
        }
      }
    }

    // Haritada aynı anda en fazla 3 aktif ittifak olsun ki kıta savaşı her zaman canlı kalsın
    if (this.alliances.size >= 3) return;

    const botCandidates = aliveList.filter((p) => p.isBot && this._getTeamMembers(p.teamId).length < MAX_ALLIANCE_MEMBERS);
    if (!botCandidates.length) return;
    const proposer = botCandidates[Math.floor(Math.random() * botCandidates.length)];
    const propTeam = this._getTeamMembers(proposer.teamId);

    // Sınır yakınındaki uygun komşuları puanla (#1 lidere karşı denge paktı tercih edilir)
    let bestPartner = null, bestSc = -Infinity;
    for (const cand of aliveList) {
      if (cand.id === proposer.id || cand.teamId === proposer.teamId) continue;
      const candTeam = this._getTeamMembers(cand.teamId);
      if (propTeam.length + candTeam.length > MAX_ALLIANCE_MEMBERS) continue;
      // Aynı anda tek insan oyuncuyu teklif yağmuruna tutma (bekleyen teklifi varsa geç)
      if (!cand.isBot) {
        const hasPendingForHuman = [...this.allianceProposals.values()].some(
          (pr) => pr.targetId === cand.id || pr.requiredVoters.includes(cand.id)
        );
        if (hasPendingForHuman) continue;
      }
      const cd = this.allianceCooldowns.get(this._pairKey(proposer.id, cand.id)) || 0;
      if (cd > this.elapsed) continue;
      const prox = this._arePlayersBorderNear(proposer.id, cand.id);
      if (!prox.near) continue;
      // Aktif savaşta oldukları kişiye hemen teklif atmasın
      const fightingNow = [...this.units.values()].some(
        (u) => u.hp > 0 && u.teamId === proposer.teamId && this.zoneOwners[u.zoneId] === cand.id
      );
      if (fightingNow) continue;

      let sc = (prox.directNeighbor ? 45 : 22) - prox.distKm * 2;
      if (cand.id !== this.leaderId && proposer.id !== this.leaderId) sc += 18; // Lidere karşı koalisyon!
      if (!cand.isBot) sc += 8; // Sınır komşusu oyuncuya anlamlı diplomasi daveti
      sc += Math.random() * 12;
      if (sc > bestSc) { bestSc = sc; bestPartner = cand; }
    }

    if (bestPartner) {
      this.handleProposeAlliance(proposer.id, { targetPlayerId: bestPartner.id });
    }
  }

  _serializeAlliances() {
    const out = [];
    for (const aly of this.alliances.values()) {
      const members = [...aly.members].filter((id) => {
        const p = this.players.get(id);
        return p && !p.eliminatedAt;
      });
      if (members.length >= 2) {
        const jointArmy = members.reduce((acc, id) => acc + this._countPlayerUnits(id), 0);
        out.push({ id: aly.id, name: aly.name, color: aly.color, members, jointArmy });
      }
    }
    return out;
  }

  _serializeAllianceProposals() {
    const out = [];
    for (const prop of this.allianceProposals.values()) {
      const sender = this.players.get(prop.senderId);
      const target = this.players.get(prop.targetId);
      if (!sender || !target || sender.eliminatedAt || target.eliminatedAt) continue;
      const teamA = this._getTeamMembers(sender.teamId);
      const teamB = this._getTeamMembers(target.teamId);
      const allInvolved = [...teamA];
      for (const m of teamB) if (!allInvolved.some((x) => x.id === m.id)) allInvolved.push(m);
      const jointArmy = allInvolved.reduce((acc, m) => acc + this._countPlayerUnits(m.id), 0);
      out.push({
        id: prop.id,
        senderId: prop.senderId,
        targetId: prop.targetId,
        requiredVoters: prop.requiredVoters,
        votes: prop.votes,
        expiresLeft: Math.max(0, Number((prop.expiresAt - this.elapsed).toFixed(1))),
        jointArmy,
        targetArmy: this._countPlayerUnits(target.id),
        senderArmy: this._countPlayerUnits(sender.id),
      });
    }
    return out;
  }

  _findStructureById(structId) {
    for (const p of this.players.values()) {
      for (const st of p.structures) {
        if (st.id === structId) return { owner: p, st };
      }
    }
    return null;
  }

  /** Oyuncunun Kış Aş Ocağı (Aşçı Kampı) besleme & ısıtma kapasitesini hesaplar */
  _computeWinterSupply(p) {
    let cookCount = 0;
    let biomeBonus = 0;
    for (const s of p.structures) {
      if (s.code === 14 && s.hp > 0) {
        cookCount++;
        const b = this.continent.zones[s.zoneId]?.biome;
        if (b === 'fertile' || b === 'lake_fish') biomeBonus += 2;
      }
    }
    return computeHearthCap(p, this.zoneOwners);
  }

  /**
   * Binalar kendini onarır:
   *  • Bölgesinde düşman yokken her bina tam cana kadar; hız seviyeyle (kule ve surda kademeyle) artar
   *  • Sınır Karakolu ayrıca canı yarının altındayken, saldırı altında olsa bile, yarıya kadar
   */
  _tickStructSelfHeal(dt) {
    const OC = ECONOMY_CONFIG.OUTPOST_CONFIG, SH = ECONOMY_CONFIG.STRUCT_SELF_HEAL;
    let present = null;   // bölge -> orada askeri bulunanlar; yalnız hasarlı bina varken kurulur
    for (const p of this.players.values()) {
      if (p.eliminatedAt) continue;
      for (const st of p.structures) {
        st.selfHeal = false;
        if (st.hp <= 0 || !st.maxHp || st.hp >= st.maxHp) continue;
        if (!present) {
          present = new Map();
          for (const u of this.units.values()) {
            if (u.hp <= 0) continue;
            const set = present.get(u.zoneId);
            if (set) set.add(u.ownerId); else present.set(u.zoneId, new Set([u.ownerId]));
          }
        }
        let calm = !(this.elapsed < st.healAt);
        if (calm) for (const id of present.get(st.zoneId) || []) {
          if (this._isFoe(p.id, p.teamId, id, this.players.get(id)?.teamId)) { calm = false; break; }
        }
        const half = st.maxHp * OC.selfHealBelowPct, urgent = st.code === 17 && st.hp < half;
        if (!calm && !urgent) continue;
        let rate = urgent ? OC.selfHealPctPerSec : 0;
        if (calm) {
          const lv = isCamp(st.code) ? st.level || 1 : st.code;
          rate = Math.max(rate, 1 / SH.fullSec[Math.min(lv, SH.fullSec.length - 1)]);
        } else this.hasBurst = true;   // sakin onarım olağan yayın hızında gider
        st.hp = Math.min(calm ? st.maxHp : half, st.hp + st.maxHp * rate * dt);
        st.selfHeal = true;
      }
    }
  }

  /**
   * Toplanma Sancağı + Satın Alınan Şifa Sancakları + Ana Kale Bölgesi şifası & donma bölgesi soğuk hasarı:
   *  • Kendi Ana Kale bölgesinde (karada), Ana Sancak veya satın alınan herhangi bir Şifa Sancağı yarıçapında (R=85)
   *    son 1.5 sn hasar almamış birim yavaş yavaş iyileşir                                                       -> u.regenState = 1 (YEŞİL)
   *  • Kışın donmuş göl/nehir (buz) üstünde 2.5 sn'den uzun duran birim yavaşça soğuktan can kaybeder            -> u.regenState = 2 (KIRMIZI)
   */
  _tickRallyRegen(dt) {
    const M = MECHANICS_CONFIG;
    const frozen = this.lakesFrozen;
    const R2 = M.RALLY_HEAL_RADIUS * M.RALLY_HEAL_RADIUS;

    const healZonesByTeam = new Map();
    const addHealZone = (teamId, zid) => {
      if (zid < 0 || !teamId) return;
      let set = healZonesByTeam.get(teamId);
      if (!set) { set = new Set(); healZonesByTeam.set(teamId, set); }
      set.add(zid);
    };
    for (const p of this.players.values()) {
      if (p.eliminatedAt) { p.rallyTerrain = 'land'; continue; }
      if (Number.isFinite(p.rallyWx)) {
        p.rallyTerrain = this.nav.isFrozenWater(p.rallyWx, p.rallyWy, frozen) ? 'ice' : 'land';
        if (p.rallyTerrain === 'land' && Number.isInteger(p.rallyZoneId) && this.zoneOwners[p.rallyZoneId] === p.id) {
          addHealZone(p.teamId, p.rallyZoneId);
        }
      } else {
        p.rallyTerrain = 'land';
      }
      if (Array.isArray(p.banners)) {
        // Sadece hâlâ oyuncuya ait bölgelerdeki sancaklar aktif kalsın; sancağın bulunduğu BÜTÜN bölgede (müttefiklere de!) şifa verir!
        for (let i = p.banners.length - 1; i >= 0; i--) {
          const b = p.banners[i];
          if (b.zoneId >= 0 && this.zoneOwners[b.zoneId] !== p.id) {
            p.banners.splice(i, 1);
            continue;
          }
          b.terrain = this.nav.isFrozenWater(b.wx, b.wy, frozen) ? 'ice' : 'land';
          if (b.terrain === 'land' && b.zoneId >= 0) addHealZone(p.teamId, b.zoneId);
        }
      }
      if (p.structures.some((s) => s.code === 99 && s.hp > 0)) addHealZone(p.teamId, p.homeZoneId);
      // Sınır Karakolu (sancak) dikili, sahibi elinde tutan bölgenin tamamı şifa bölgesidir
      for (const s of p.structures) {
        if (s.code === 17 && s.hp > 0 && s.zoneId >= 0 && this.zoneOwners[s.zoneId] === p.id) addHealZone(p.teamId, s.zoneId);
      }
    }

    for (const u of this.units.values()) {
      u.regenState = 0;
      if (u.hp <= 0 || u.ownerId === 'wild') continue;

      // 1) Donma bölgesi: buz üstünde oyalanma (yavaşlatılmış)
      if (frozen && this.nav.isFrozenWater(u.wx, u.wy, true)) {
        u.iceTime = (u.iceTime || 0) + dt;
        if (u.iceTime > M.ICE_COLD_GRACE_SEC) {
          const floor = u.maxHp * M.ICE_COLD_FLOOR_PCT;
          if (u.hp > floor) u.hp = Math.max(floor, u.hp - u.maxHp * M.ICE_COLD_PCT_PER_SEC * dt);
          u.regenState = 2;
          this.hasBurst = true;
        }
        continue;
      }
      u.iceTime = 0;

      // 2) Şifa alanı kontrolü (karada): Sancağın veya Ana Kalenin bulunduğu BÜTÜN bölgede can artar!
      // Kış soğuğu/açlığı (winterSick) etkisindeki birim donma durumunda kalır (KIRMIZI); aynı tick'te iyileşip yanıp sönmez!
      if (u.winterSick) {
        u.regenState = 2;
        continue;
      }
      if (u.hp >= u.maxHp) continue;
      const p = this.players.get(u.ownerId);
      if (!p || p.eliminatedAt || p.starving) continue;
      if (u.state === 'attack') continue;
      const lastHit = Math.max(u.hurtUntil || 0, u.provokedUntil || 0);
      if (this.elapsed < lastHit + M.RALLY_HEAL_COMBAT_DELAY) continue;

      const hz = healZonesByTeam.get(p.teamId);
      let inHealZone = !!(hz && u.zoneId >= 0 && hz.has(u.zoneId));
      if (!inHealZone && Number.isFinite(p.rallyWx)) {
        const dx = u.wx - p.rallyWx, dy = u.wy - p.rallyWy;
        if (dx * dx + dy * dy <= R2) inHealZone = true;
      }
      if (!inHealZone && Array.isArray(p.banners)) {
        for (let i = 0; i < p.banners.length; i++) {
          const b = p.banners[i];
          const dx = u.wx - b.wx, dy = u.wy - b.wy;
          if (dx * dx + dy * dy <= R2) { inHealZone = true; break; }
        }
      }
      if (!inHealZone) continue;

      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * M.RALLY_HEAL_PCT_PER_SEC * dt);
      if (u.maxHp - u.hp < 0.05) u.hp = u.maxHp;
      u.regenState = 1;
      this.hasBurst = true;
    }
  }

  /** Kış mevsiminde Aş Ocağı yeterliliğini kontrol eder; iaşe (yemek=0) asker ÖLDÜRMEZ, yalnız -%12 Erzak Yorgunluğu verir */
  _tickWinterSurvival(p, dt) {
    const { cookCount, hearthCap } = this._computeWinterSupply(p);
    p.cookCount = cookCount;
    p.winterHearthCap = hearthCap;

    // Kahramanlar (Baş Komutan) ocak kapasitesine sayılmaz ve kış soğuğundan etkilenmez
    const myUnits = [];
    for (const u of this.units.values()) {
      if (u.ownerId === p.id && u.hp > 0 && Heroes.countsTowardArmy(u)) myUnits.push(u);
    }

    if (this.season !== 'winter') {
      p.winterStatus = p.starving ? 'hungry' : 'warm';
      for (let i = 0; i < myUnits.length; i++) myUnits[i].winterSick = !!p.starving;
      return;
    }

    const overHearth = myUnits.length > hearthCap;
    if (!overHearth) {
      p.winterStatus = p.starving ? 'hungry' : 'warm';
      for (let i = 0; i < myUnits.length; i++) myUnits[i].winterSick = !!p.starving;
      return;
    }

    p.winterStatus = 'hungry';
    const dmgPerSec = 0.9; // Kış soğuğu can kaybı yumuşatıldı
    const hearths = p.structures
      .filter((s) => (s.code === 14 || s.code === 99) && s.hp > 0)
      .map((s) => structLogicalCenter(s));
    const scored = myUnits.map((u) => {
      let minD2 = Infinity;
      for (const h of hearths) {
        const d2 = (u.wx - h.lx) ** 2 + (u.wy - h.ly) ** 2;
        if (d2 < minD2) minD2 = d2;
      }
      return { u, minD2 };
    }).sort((a, b) => a.minD2 - b.minD2);
    const affected = [];
    for (let i = 0; i < scored.length; i++) {
      if (i < hearthCap) scored[i].u.winterSick = !!p.starving;
      else affected.push(scored[i].u);
    }

    p._winterFxCd = Math.max(0, (p._winterFxCd || 0) - dt);
    const emitFx = p._winterFxCd <= 0 && affected.length > 0;
    if (emitFx) p._winterFxCd = 2.4;

    const dmgTick = dmgPerSec * dt;
    let fxEmitted = 0;
    for (let i = 0; i < affected.length; i++) {
      const u = affected[i];
      u.winterSick = true;
      u.hp -= dmgTick;
      if (emitFx && fxEmitted < 4) {
        fxEmitted++;
        this._pushEvent({
          type: 'winterPoison', ownerId: p.id,
          x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)), severe: 0,
        });
      }
      if (u.hp <= 0) {
        this._pushEvent({
          type: 'death', id: u.id, kind: u.kind, o: u.ownerId, cause: 'winter',
          x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)),
        });
        this.units.delete(u.id);
        this.hasBurst = true;
      }
    }
    p.army = this._countPlayerUnits(p.id);
  }

  _recalcPlayerStats(p) {
    const ownedZones = [];
    for (let i = 0; i < this.zoneOwners.length; i++) if (this.zoneOwners[i] === p.id) ownedZones.push(i);
    const { cookCount, hearthCap } = this._computeWinterSupply(p);
    p.cookCount = cookCount;
    p.winterHearthCap = hearthCap;
    p.army = this._countPlayerUnits(p.id);
    // Tarafsız bölgede kalan kışlalar ordu sınırına katkı vermez
    p.armyCap = CombatMath.computeArmyCap(p.castleLvl, p.structures.filter((s) => s.zoneId < 0 || this.zoneOwners[s.zoneId] === p.id));
    let zoneScore = 0;
    for (const zid of ownedZones) {
      const b = this.continent.zones[zid].biome;
      const zs = b === 'rune' ? 160 : b === 'mine' || b === 'lake_fish' ? 120 : 90;
      zoneScore += this.finaleZones.get(zid) === p.id ? zs * 2 : zs;
    }
    const structScore = p.structures.reduce((acc, s) => acc + (s.code === 99 ? s.level * 110 : isBarracks(s.code) ? 35 + ((s.level || 1) - 1) * 32 : isCamp(s.code) ? 35 : s.code * 12), 0);
    p.score = Math.round(zoneScore + structScore + p.army * 6 + (p.battleScore || 0));
  }

  _tick() {
    if (this.status === 'ended' || this.status === 'deploy') return;
    const dt = (BLITZ_CONFIG.tickMs / 1000) * this.timeScale;
    this.tickCount++;

    if (this.status === 'running') {
      this.elapsed += dt;
      if (this.cfg.botFill && !this.botsSpawned && this.elapsed >= this.cfg.botFillDelay) this._fillRemainingWithBots();

      // Asimetrik mevsim süreleri: İlkbahar 210s · Yaz 210s · Sonbahar 200s · Kış 100s (kış daha kısa!)
      let accSeason = 0;
      let seasonIdx = SEASONS.length - 1;
      let seasonProg = 1;
      const sDurs = this.cfg.seasonDurs;
      for (let si = 0; si < sDurs.length; si++) {
        const sd = sDurs[si];
        if (this.elapsed < accSeason + sd || si === sDurs.length - 1) {
          seasonIdx = si;
          seasonProg = Math.max(0, Math.min(1, (this.elapsed - accSeason) / sd));
          break;
        }
        accSeason += sd;
      }
      this.season = SEASONS[seasonIdx];
      this.seasonProgress = seasonProg;
      this.stormRing = this.season === 'autumn' ? (this.seasonProgress > 0.5 ? 1 : 0) : this.season === 'winter' ? 1 : 0;
      const prevFrozen = this.lakesFrozen;
      this.lakesFrozen = this.season === 'winter';
      if (prevFrozen !== this.lakesFrozen) {
        for (const u of this.units.values()) {
          u.path = null;
          u.repathCd = 0;
        }
        // Kış bitip göller erirse buz üstündeki meydan karaya taşınır; donunca sancak/garnizon yeni zemine uyum sağlar
        for (const pl of this.players.values()) {
          if (!pl.eliminatedAt) this._rebalanceGarrison(pl, { snap: false });
        }
      }


      // 1) Ekonomi & bina bazlı gerçek asker üretimi
      for (const p of this.players.values()) {
        if (p.eliminatedAt) continue;

        // Devam eden bina yükseltmelerini (kale, kışla, kamp, kule evrimi) sayaç dolunca tamamla
        this._tickUpgrades(p);
        // Kahramanlar: ölen için yeniden doğma sayacı, süresi dolanı Ana Kaleden yeniden doğur
        Heroes.tickPlayerHeroes(this, p);

        const rates = this._computeRates(p);
        const cap = getStorageCap(p.castleLvl);
        // Tempo: kısa maçta pozitif gelir hızlanır; net negatif (aç ordu) akış ölçeklenmez
        const tg = this.cfg.tempo;
        const tr = (v) => (v > 0 ? v * tg : v);
        p.gold = Math.min(cap, Math.max(0, p.gold + tr(rates.gold) * dt));
        p.food = Math.min(cap, Math.max(0, p.food + tr(rates.food) * dt));
        p.wood = Math.min(cap, Math.max(0, p.wood + tr(rates.wood) * dt));
        p.starving = p.food <= 0.1;

        this._tickWinterSurvival(p, dt);

        // Aşçı kampı sayısı asker eğitimini +%8 hızlandırır (tavan +%32)
        const cookCount = p.cookCount || 0;
        const trainSpeedMult = 1 + Math.min(ECONOMY_CONFIG.ECON_BUILDINGS.cookTrainBonusCap, cookCount * ECONOMY_CONFIG.ECON_BUILDINGS.cookTrainBonusPerBuilding);
        p.army = this._countPlayerUnits(p.id);

        for (const st of p.structures) {
          if (p.army >= p.armyCap) break;

          // Ana Kale: Kılıçlı Kalkanlı Asker + periyodik Ağır Şövalye (temel üretim bir tık yavaşlatıldı; Kale Sv. ile hızlanır!)
          if (st.code === 99) {
            const soldierSec = 7.4 / (1 + (st.level - 1) * 0.22);
            st._trainAcc = (st._trainAcc || 0) + (dt * trainSpeedMult * this.cfg.tempo) / soldierSec;
            if (st._trainAcc >= 1) {
              if (p.food >= UNIT_STATS.soldier.food && p.army < p.armyCap) {
                st._trainAcc -= 1;
                p.food -= UNIT_STATS.soldier.food;
                const pt = this._pickSpawnDoor(st, p.id, p.teamId);
                const cMult = 1 + (st.level - 1) * 0.06;
                const u = this._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'soldier', wx: pt.wx, wy: pt.wy, squad: 1, vetLvl: st.level, statMult: cMult });
                this._assignGarrisonSlot(p, u);
                p.army++;
                this._pushEvent({ type: 'spawn', kind: 'soldier', ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)) });
                this.hasBurst = true;
              } else {
                st._trainAcc = 0.99;
              }
            }

            const paladinSec = 19.5 / (1 + (st.level - 1) * 0.20);
            st._eliteAcc = (st._eliteAcc || 0) + (dt * trainSpeedMult) / paladinSec;
            if (st._eliteAcc >= 1) {
              if (p.food >= UNIT_STATS.paladin.food && p.army < p.armyCap) {
                st._eliteAcc -= 1;
                p.food -= UNIT_STATS.paladin.food;
                const pt = this._pickSpawnDoor(st, p.id, p.teamId);
                const cMult = 1 + (st.level - 1) * 0.06;
                const u = this._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'paladin', wx: pt.wx, wy: pt.wy, squad: 1, vetLvl: st.level, statMult: cMult });
                this._assignGarrisonSlot(p, u);
                p.army++;
                this._pushEvent({ type: 'spawn', kind: 'paladin', ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)) });
                this.hasBurst = true;
              } else {
                st._eliteAcc = 0.99;
              }
            }
          } else if (isBarracks(st.code)) {
            // Tarafsız (karakolu yıkılmış) bölgedeki kışla asker basmaz; sayaç korunur, bölge geri alınınca kaldığı yerden sürer
            if (st.zoneId >= 0 && this.zoneOwners[st.zoneId] !== p.id) continue;
            // Atlı Kışlası (11) & Okçu Kampı (12): Sv.1 yavaş -> Sv.2..Sv.5 yükseldikçe hızlanır, 2-3'lü çıkar ve kıdem bonusu verir!
            const cfg = CAMPS[st.code];
            const upg = BARRACKS_UPGRADES[st.code];
            const lv = Math.min(upg?.maxLevel || 5, Math.max(1, st.level || 1));
            const uKind = cfg.trainKind;
            const uCost = UNIT_STATS[uKind].food;
            const trainSec = upg?.trainSec?.[lv] || cfg.trainSec;
            const batchMax = upg?.batch?.[lv] || 1;
            const statMult = upg?.statMult?.[lv] || 1.0;

            st._trainAcc = (st._trainAcc || 0) + (dt * trainSpeedMult) / trainSec;
            if (st._trainAcc >= 1) {
              if (p.food >= uCost && p.army < p.armyCap) {
                st._trainAcc -= 1;
                let spawned = 0;
                for (let bi = 0; bi < batchMax; bi++) {
                  if (p.food < uCost || p.army >= p.armyCap) break;
                  p.food -= uCost;
                  const pt = this._pickSpawnDoor(st, p.id, p.teamId);
                  const autoSq = uKind === 'archer' ? 2 : 3;
                  const u = this._createUnit({ ownerId: p.id, teamId: p.teamId, kind: uKind, wx: pt.wx, wy: pt.wy, squad: autoSq, vetLvl: lv, statMult });
                  if (st.zoneId !== p.homeZoneId) this._assignLocalCampSlot(p, st, u);
                  else this._assignGarrisonSlot(p, u);
                  p.army++;
                  spawned++;
                  this._pushEvent({ type: 'spawn', kind: uKind, ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)), vet: lv });
                }
                if (spawned > 0) this.hasBurst = true;
              } else {
                st._trainAcc = 0.99;
              }
            }
          }
        }

        if (p.isBot || p.graceAiActive) {
          p._botNextAct -= dt;
          if (p._botNextAct <= 0) {
            p._botNextAct = p.isBot ? (1.5 + Math.random() * 0.9) : 3.5;
            this._runBotStep(p, p.graceAiActive);
            Heroes.botUseAbilities(this, p);
          }
        }
      }

      // 2) Kurt inleri yeniden doğma ve devriye/saldırı simülasyonu
      this._tickWolfDens(dt);
      this._tickTraps();

      // 2.5) Yetenek kuyruğu: hazırlığı dolan vuruşlar, ulti dalgaları, sancak şifası, saklı istek
      Heroes.tickSkills(this, dt);

      // 3) Tüm bireysel birliklerin hareketi, sürü ayrışması ve gerçek zamanlı savaş
      FpOrders.tickFollow(this);
      this._tickUnits(dt);
      if (this.tickCount % 20 === 0) this._tickRegroup();

      // 3.5) Sancak şifası (kara = yeşil artış) & donma bölgesi soğuğu (buz = kırmızı azalış)
      this._tickRallyRegen(dt);
      this._tickStructSelfHeal(dt);

      // 4) Savunma kuleleri ve Ana Kalelerin düşman birliklere atışı
      this._tickTowers(dt);

      // 4.5) İttifak oylamaları, süre aşımı ve bot diplomasi motoru
      this._tickAlliances(dt);

      // 4.6) Final başlangıcı ve el değiştiren bölgeler
      if (!this.finaleActive && this.elapsed >= this.cfg.matchDur - this.cfg.finaleDur) {
        this.finaleActive = true;
        this._pushEvent({ type: 'finale', dur: this.cfg.finaleDur, leaderId: this.leaderId }, true);
      }
      this.stats.trackZones(this);

      // 5) Puan, liderlik ve kıta fetih zaferi hesabı
      if (this.tickCount % 10 === 0) {
        let topScore = -1, topId = null;
        const aliveTeams = new Set();
        let anyEliminated = false;
        for (const p of this.players.values()) {
          if (p.eliminatedAt) { anyEliminated = true; continue; }
          aliveTeams.add(p.teamId);
          this._recalcPlayerStats(p);
          if (p.score > topScore) { topScore = p.score; topId = p.id; }
        }
        this.leaderId = topId;
        this.stats.sample(this);
        // Kıtada hayatta kalan tüm krallıklar tek bir müttefik pakt altında birleşip tüm düşmanları elediyse maç zaferle tamamlanır!
        if (this.botsSpawned && this.elapsed >= BLITZ_CONFIG.peaceDur && anyEliminated && aliveTeams.size === 1) {
          this._finishMatch();
          return;
        }
      }

      if (this.elapsed >= this.cfg.matchDur) {
        this._finishMatch();
        return;
      }
    }

    const cadence = (this.contestedZones.size > 0 || this.hasBurst || this.pendingEvents.length > 0)
      ? BLITZ_CONFIG.combatBroadcastTicks
      : BLITZ_CONFIG.calmBroadcastTicks;
    if (this.tickCount % cadence === 0) {
      this.hasBurst = false;
      this._broadcastState(cadence * BLITZ_CONFIG.tickMs);
    }
  }

  /** Unreal-Tarzı EQS Utility Hedef Puanlayıcı: Aşçı/Oduncu/Maden kampları ve izole okçulara yüksek puan;
   *  yoğun savunmalı Ana Kale çekirdeğine ve kule kümelerine düşük puan verir. Kışın donan göl kenarlarından geçer! */
  _pickWolfRaidTarget(den, isPack = false) {
    const zDen = this.continent.zones[den.zoneId];
    if (!zDen) return null;

    // Aday hedef bölgeler: ine komşu krallık bölgeleri + Kışın donmuş göller üzerinden 2-atlamalı arka cepheler!
    const candZoneIds = new Set();
    for (const nid of zDen.neighbors) {
      if (this.zoneOwners[nid] !== null) candZoneIds.add(nid);
      if (this.lakesFrozen && this.continent.zones[nid]?.biome === 'lake_fish') {
        for (const nid2 of this.continent.zones[nid].neighbors) {
          if (nid2 !== den.zoneId && this.zoneOwners[nid2] !== null) candZoneIds.add(nid2);
        }
      }
    }
    if (candZoneIds.size === 0) return null;

    const dangerPenalty = (lx, ly, owner) => {
      let pen = 0;
      for (const s of owner.structures) {
        if (s.hp <= 0) continue;
        const sp = structLogicalCenter(s);
        const d2 = (sp.lx - lx) ** 2 + (sp.ly - ly) ** 2;
        if (d2 > 82 * 82) continue;
        if (s.code === 99) pen += 38;
        else if (s.code >= 3 && s.code <= 6) pen += 16;
      }
      const uBuf = [];
      this.grid.query(lx, ly, 78, uBuf);
      for (let i = 0; i < uBuf.length; i++) {
        const o = uBuf[i];
        if (o.ownerId !== owner.id || o.hp <= 0) continue;
        if (o.kind === 'paladin') pen += 11;
        else if (o.kind === 'soldier' || o.kind === 'knight') pen += 4;
      }
      return pen;
    };

    let best = null;
    for (const zid of candZoneIds) {
      const ownerId = this.zoneOwners[zid];
      const owner = this.players.get(ownerId);
      if (!owner || owner.eliminatedAt) continue;

      // 1) Savunmasız kaynak kamplarını puanla (Aşçı yemek kokusu en cazip!)
      for (const st of owner.structures) {
        if (st.zoneId !== zid || st.hp <= 0 || st.code === 1 || st.code === 2) continue;
        const sp = structLogicalCenter(st);
        const dist = Math.hypot(sp.lx - den.denWx, sp.ly - den.denWy);
        let base = 0;
        if (st.code === 14) base = 44;          // Aşçı Kampı (yemek kokusu!)
        else if (st.code === 16 || st.code === 13) base = 28; // Oduncu / Maden Kampı
        else if (st.code === 11 || st.code === 12) base = 20; // Kışla / Okçu Kampı
        else if (st.code === 17) base = 18;     // Sınır Karakolu
        else if (st.code === 99) base = -16;    // Ana Kale (çok aç olmadıkça uzak dur)
        else continue;
        const score = base - dangerPenalty(sp.lx, sp.ly, owner) - dist * 0.03;
        if (!best || score > best.score) {
          best = { score, ownerId, zoneId: zid, wx: sp.lx, wy: sp.ly, structId: st.id, unitId: null };
        }
      }

      // 2) İzole düşen okçu / askerleri puanla (yanında < 2 dost varsa kolay av!)
      for (const u of this.units.values()) {
        if (u.ownerId !== ownerId || u.zoneId !== zid || u.hp <= 0) continue;
        const nBuf = [];
        this.grid.query(u.wx, u.wy, 70, nBuf);
        let allies = 0;
        for (let i = 0; i < nBuf.length; i++) {
          if (nBuf[i].id !== u.id && nBuf[i].ownerId === ownerId && nBuf[i].hp > 0) allies++;
        }
        if (allies >= 3) continue;
        const dist = Math.hypot(u.wx - den.denWx, u.wy - den.denWy);
        const base = (u.kind === 'archer' ? 38 : 26) - allies * 8;
        const score = base - dangerPenalty(u.wx, u.wy, owner) * 0.65 - dist * 0.03;
        if (!best || score > best.score) {
          best = { score, ownerId, zoneId: zid, wx: u.wx, wy: u.wy, structId: null, unitId: u.id };
        }
      }
    }
    const minScore = isPack ? -68 : -32;
    return best && best.score > minScore ? best : null;
  }

  _startWolfRetreat(den, reason = 'done') {
    den.raidState = 'retreating';
    den.raidTimer = 0;
    den.raidCooldown = reason === 'alpha_dead' ? 58 : (44 + Math.random() * 18);
    for (const u of this.units.values()) {
      if (u.ownerId === 'wild' && u.denZoneId === den.zoneId) {
        u.wolfRole = 'retreat';
        u.targetStructId = null;
        u.engagedTargetId = null;
        u.stoneBlockedTime = 0;
      }
    }
    den.raiderIds.clear();
  }

  _tickWolfDens(dt) {
    const hungerRate = this.season === 'winter' ? 1.85 : this.season === 'summer' ? 0.85 : 1.20;
    const peaceActive = this.elapsed < this.cfg.peaceDur;

    for (const den of this.wolfDens) {
      if (den.howlCd > 0) den.howlCd = Math.max(0, den.howlCd - dt);
      if (den.raidCooldown > 0) den.raidCooldown = Math.max(0, den.raidCooldown - dt);
      if (den.destroyed || this.zoneOwners[den.zoneId] !== null) {
        if (den.raidState !== 'idle') den.raidState = 'idle';
        continue;
      }

      // Aktif sürü üyelerini topla
      const pack = [];
      let alphaUnit = null;
      for (const u of this.units.values()) {
        if (u.ownerId === 'wild' && u.denZoneId === den.zoneId && u.hp > 0) {
          pack.push(u);
          if (u.kind === 'wolf_alpha') alphaUnit = u;
        }
      }
      den.alphaId = alphaUnit ? alphaUnit.id : null;

      // Tüm sürü öldüyse 55 sn sonra yeniden doğ (in yıkılmadığı sürece!)
      if (pack.length === 0) {
        den.raidState = 'idle';
        den.raiderIds.clear();
        den.respawnTimer += dt;
        if (den.respawnTimer >= 55) {
          den.respawnTimer = 0;
          den.hunger = Math.min(45, den.hunger);
          this._spawnWolfPack(den);
          this.hasBurst = true;
        }
        continue;
      }
      den.respawnTimer = 0;

      // Açlık artışı (ilk 60 sn barış süresince 50'de tavan yapar -> oyuncu topraklarına baskın YOK!)
      const maxH = peaceActive ? 50 : 100;
      if (den.raidState === 'idle') {
        den.hunger = Math.min(maxH, den.hunger + hungerRate * dt);
      } else {
        den.raidTimer += dt;
      }

      // ---- BEHAVIOR TREE DURUM MAKİNESİ ----
      if (den.raidState === 'idle') {
        if (peaceActive || den.raidCooldown > 0) continue;

        // 1) TOPLU ALFA BASKINI (hunger >= 80 ve >= 3 kurt)
        if (den.hunger >= 80 && pack.length >= 3) {
          const tgt = this._pickWolfRaidTarget(den, true);
          if (tgt) {
            den.raidState = 'howling_gather';
            den.raidTimer = 0;
            den.targetPlayerId = tgt.ownerId;
            den.targetZoneId = tgt.zoneId;
            den.targetWx = tgt.wx;
            den.targetWy = tgt.wy;
            den.targetStructId = tgt.structId;
            den.killsInRaid = 0;
            den.raiderIds.clear();
            for (const w of pack) {
              w.wolfRole = 'pack';
              w.stoneBlockedTime = 0;
              w.howlBuffUntil = this.elapsed + 12.0;
              den.raiderIds.add(w.id);
            }
            den.initialRaiders = pack.length;
            den.howlBuffUntil = this.elapsed + 12.0;
            this._pushEvent({
              type: 'wolfRaid',
              mode: 'pack',
              zoneId: den.zoneId,
              targetPlayerId: tgt.ownerId,
              targetZoneId: tgt.zoneId,
              x: Number(tgt.wx.toFixed(1)),
              y: Number(tgt.wy.toFixed(1)),
              denWx: Number(den.denWx.toFixed(1)),
              denWy: Number(den.denWy.toFixed(1)),
              packSize: pack.length,
              hasAlpha: !!alphaUnit,
            });
            this.hasBurst = true;
          } else {
            den.raidCooldown = 14;
          }
        }
        // 2) TEKLİ / İKİLİ SIZMA AVI (hunger 55..79)
        else if (den.hunger >= 55 && den.hunger < 80) {
          const prowlers = pack.filter((w) => w.kind !== 'wolf_alpha');
          if (prowlers.length >= 1) {
            const tgt = this._pickWolfRaidTarget(den, false);
            if (tgt) {
              const pickCount = prowlers.length >= 3 ? 2 : 1;
              den.raidState = 'prowling_solo';
              den.raidTimer = 0;
              den.targetPlayerId = tgt.ownerId;
              den.targetZoneId = tgt.zoneId;
              den.targetWx = tgt.wx;
              den.targetWy = tgt.wy;
              den.targetStructId = tgt.structId;
              den.killsInRaid = 0;
              den.raiderIds.clear();
              for (let i = 0; i < pickCount; i++) {
                prowlers[i].wolfRole = 'solo';
                prowlers[i].stoneBlockedTime = 0;
                den.raiderIds.add(prowlers[i].id);
              }
              den.initialRaiders = pickCount;
              this.hasBurst = true;
            } else {
              den.raidCooldown = 12;
            }
          }
        }
      } else if (den.raidState === 'howling_gather') {
        // 3.5 sn Alfa uluması & sürü toplanması -> ardından koordineli baskın başlar!
        if (den.raidTimer >= 3.5) {
          den.raidState = 'raiding_pack';
          den.raidTimer = 0;
          this.hasBurst = true;
        }
      } else if (den.raidState === 'prowling_solo') {
        // Yaşayan sızma avcısı kalmadıysa, doyduysa veya 28 sn geçtiyse geri çekil
        let activeProwlers = 0;
        for (const w of pack) if (w.wolfRole === 'solo') activeProwlers++;
        if (activeProwlers === 0 || den.hunger <= 35 || den.killsInRaid >= 1 || den.raidTimer >= 28) {
          this._startWolfRetreat(den, 'solo_done');
        }
      } else if (den.raidState === 'raiding_pack') {
        let activeRaiders = 0;
        for (const w of pack) if (w.wolfRole === 'pack') activeRaiders++;
        const heavyLosses = den.initialRaiders > 0 && (activeRaiders / den.initialRaiders) < 0.42;
        if (activeRaiders === 0 || heavyLosses || den.hunger <= 20 || den.killsInRaid >= 2 || den.raidTimer >= 38) {
          this._startWolfRetreat(den, heavyLosses ? 'losses' : 'pack_done');
        }
      } else if (den.raidState === 'retreating') {
        // Tüm kurtlar ine yaklaşınca (<= 85 birim) veya 16 sn geçince normal devriyeye dön
        const allHome = pack.every((w) => Math.hypot(w.wx - den.denWx, w.wy - den.denWy) <= 85);
        if (allHome || den.raidTimer >= 16) {
          den.raidState = 'idle';
          den.raidTimer = 0;
          for (const w of pack) {
            w.wolfRole = 'idle';
            w.targetStructId = null;
          }
        }
      }
    }
  }

  /** Oyuncu askerlerinin aktif Kurt İnine (450 HP) kuşatma hasarı vermesi & in yıkım ödülü (+55A, +40Y, +60 Skor) */
  _applyDenDamage(attacker, den, rawDmg, isRanged = false) {
    if (!den || den.destroyed || den.hp <= 0) return;
    if (attacker && attacker.ralHit) rawDmg *= Heroes.strikeMult(this, attacker);
    const dmg = CombatMath.computeDenDamage(attacker, rawDmg);
    den.hp = Math.max(0, den.hp - dmg);
    this.hasBurst = true;

    if (isRanged && attacker) {
      this._pushEvent({
        type: 'proj', kind: 'arrow',
        x0: Number(attacker.wx.toFixed(1)), y0: Number(attacker.wy.toFixed(1)),
        x1: Number(den.denWx.toFixed(1)), y1: Number(den.denWy.toFixed(1)),
        o: attacker.ownerId, a: attacker.id,
      });
    } else if (attacker) {
      this._pushEvent({
        type: 'melee', kind: attacker.kind,
        x0: Number(attacker.wx.toFixed(1)), y0: Number(attacker.wy.toFixed(1)),
        x1: Number(den.denWx.toFixed(1)), y1: Number(den.denWy.toFixed(1)),
        o: attacker.ownerId, a: attacker.id,
      });
    }

    // İn saldırı altındaysa baskındaki/devriyedeki tüm sürü savunmaya çağrılır!
    if (den.raidState === 'howling_gather' || den.raidState === 'retreating') {
      den.raidState = 'idle';
      for (const w of this.units.values()) {
        if (w.ownerId === 'wild' && w.denZoneId === den.zoneId) w.wolfRole = 'idle';
      }
    }

    if (den.hp <= 0) {
      den.hp = 0;
      den.destroyed = true;
      den.raidState = 'idle';
      den.raiderIds.clear();
      this.nav?.markDirty();
      const killer = attacker ? this.players.get(attacker.ownerId) : null;
      if (killer && !killer.eliminatedAt) {
        killer.gold = Math.min(9999, killer.gold + 55);
        killer.food = Math.min(9999, killer.food + 40);
        killer.battleScore += 60;
        this.stats.add(killer.id, 'dens');
      }
      this._pushEvent({
        type: 'denDestroyed',
        zoneId: den.zoneId,
        ownerId: killer?.id || null,
        x: Number(den.denWx.toFixed(1)),
        y: Number(den.denWy.toFixed(1)),
        gold: 55,
        food: 40,
      });
      // İni hedefleyen tüm askerlerin hedefini temizle
      for (const u of this.units.values()) {
        if (u.targetDenZoneId === den.zoneId) u.targetDenZoneId = null;
      }
    }
  }

  /** Kılıçlı birim 26 birim çevresinde en az 2 dost piyade (soldier/paladin) ile Kalkan Duvarı kurar */
  _hasShieldWall(u, buf = []) {
    if (!u || u.kind !== 'soldier') return false;
    this.grid.query(u.wx, u.wy, 26, buf);
    let allies = 0;
    for (let i = 0; i < buf.length; i++) {
      const o = buf[i];
      if (o.id === u.id || o.hp <= 0 || o.ownerId !== u.ownerId) continue;
      if (o.kind !== 'soldier' && o.kind !== 'paladin') continue;
      if ((o.wx - u.wx) ** 2 + (o.wy - u.wy) ** 2 <= 26 * 26) {
        if (++allies >= 2) return true;
      }
    }
    return false;
  }

  /** Modüler CombatMath hasar hesaplayıcı (+ gelecek Faz 4 kart uzmanlık modifiers kancası) */
  _computeCombatDamage(attacker, target, baseDmg, isRanged = false, charged = false) {
    const targetShield = this._hasShieldWall(target);
    const atkOwner = attacker?.ownerId ? this.players.get(attacker.ownerId) : null;
    const modifiers = atkOwner?.cardModifiers?.[attacker?.kind] || null;
    let dmg = CombatMath.computeUnitDamage(attacker, target, baseDmg, { isRanged, charged, targetShield, modifiers });
    if (atkOwner?.starving) dmg = Math.max(1, Math.round(dmg * ECONOMY_CONFIG.STARVATION_DEBUFF));
    return dmg;
  }

  _applyUnitDamage(attacker, target, rawDmg, isRanged = false, projKind = 'arrow', { charged = false, isCleave = false, blow = '' } = {}) {
    if (!target || target.hp <= 0) return 0;
    if (attacker && this.truces.size && this._truceLeft(attacker.ownerId, target.ownerId) > 0) return 0;
    if (attacker && attacker.ralHit && !isCleave) rawDmg *= Heroes.strikeMult(this, attacker);    // Hücum Borusu'nun ilk vuruşu
    let dmg;
    if (isCleave) {
      // Mancınık sıçraması da kıdemli (kamp seviyesi yükselmiş) birimlere karşı dengelenir
      dmg = attacker?.kind === 'tower'
        ? CombatMath.scaleTowerDamage(attacker, target, rawDmg)
        : Math.max(1, Math.round(rawDmg));
    } else {
      dmg = this._computeCombatDamage(attacker, target, rawDmg, isRanged, charged);
    }
    if (target.wallUntil > this.elapsed || (target.stdBy && target.stdBy.until > this.elapsed)) dmg = Heroes.guardDamage(this, target, dmg, isRanged, attacker); // Kalkan Duvarı, Sancak
    if (target.ctl) dmg = FpCombat.modifyIncoming(this, attacker, target, dmg, isRanged); // kalkan / savuşturma
    target.hp -= dmg;
    if (dmg > 0) {
      target.hurtUntil = this.elapsed + 0.25;
      // İstemciye giden irkilme (snapshot.js) saniyede en çok ~1,4 kez: üst üste vurulan asker irkilme karesinde donup kalmasın
      if (this.elapsed > target.flinchUntil + 0.45) target.flinchUntil = target.hurtUntil;
    }
    target.provokedUntil = this.elapsed + COMBAT_MATH.PROVOKED_WINDOW_SEC;
    if (attacker && attacker.id) target.lastAttackerId = attacker.id;
    if (target.ownerId && target.ownerId !== 'wild' && target.zoneId >= 0) {
      const zOwnerId = this.zoneOwners[target.zoneId];
      const zOwner = zOwnerId ? this.players.get(zOwnerId) : null;
      if (zOwnerId === target.ownerId) {
        this.stats.onHomeHit(this, attacker, target.ownerId, target.zoneId, target.wx, target.wy);
        this.zoneAlarmUntil.set(`${target.ownerId}:${target.zoneId}`, this.elapsed + COMBAT_MATH.HOME_ALARM_WINDOW_SEC);
      }
      if (zOwner && zOwner.teamId === target.teamId) {
        this.zoneAlarmUntil.set(`team:${target.teamId}:${target.zoneId}`, this.elapsed + COMBAT_MATH.HOME_ALARM_WINDOW_SEC);
      }
    }
    this.hasBurst = true;

    if (charged && attacker) {
      this._pushEvent({
        type: 'charge',
        x: Number(target.wx.toFixed(1)),
        y: Number(target.wy.toFixed(1)),
        o: attacker.ownerId,
      });
    }

    if (isRanged && attacker) {
      this._pushEvent({
        type: 'proj',
        kind: projKind,
        x0: Number(attacker.wx.toFixed(1)),
        y0: Number(attacker.wy.toFixed(1)),
        x1: Number(target.wx.toFixed(1)),
        y1: Number(target.wy.toFixed(1)),
        o: attacker.ownerId, a: attacker.id,
      });
    } else if (attacker && !isCleave) {
      this._pushEvent({
        type: 'melee',
        kind: attacker.kind,
        x0: Number(attacker.wx.toFixed(1)),
        y0: Number(attacker.wy.toFixed(1)),
        x1: Number(target.wx.toFixed(1)),
        y1: Number(target.wy.toFixed(1)),
        o: attacker.ownerId, a: attacker.id,       // a: saldıran birim; istemci vuruş klibini darbeye oturtur
        // Ağır vuruş (hücum ya da kahraman): istemci bu iki birimi kısa süre dondurur
        ...(charged || attacker.hero ? { hv: 1, v: target.id } : null),
      });
    }

    if (target.hp <= 0) {
      const heavy = charged || !!attacker?.hero;
      const kd = heavy ? Math.hypot(target.wx - attacker.wx, target.wy - attacker.wy) || 1 : 1;
      // Yönetilen komutanın darbesini fp_combat.js bildirir (blow); ötekilerde yalnız atlı hücumu ve kahraman savuruşu sayılır
      const cut = !isRanged && beheads(target, blow || (attacker?.ctl ? '' : charged && attacker.kind === 'knight' ? 'strong' : attacker?.hero ? 'sweep' : ''));
      if (cut) target.beheaded = true;
      this._pushEvent({
        type: 'death',
        id: target.id,
        kind: target.kind,
        o: target.ownerId,
        x: Number(target.wx.toFixed(1)),
        y: Number(target.wy.toFixed(1)),
        // Ağır vuruşla ölen geriye savrulur (yön)
        ...(heavy ? { kx: Number(((target.wx - attacker.wx) / kd).toFixed(2)), ky: Number(((target.wy - attacker.wy) / kd).toFixed(2)) } : null),
        ...(cut ? { cut: 'head' } : null),       // yalnız görüntü (heroes/behead.js)
      }, true);                                  // olay tavanına takılırsa asker düşmeden yok olur
      this.stats.onUnitDeath(this, attacker, target, { charged });
      Heroes.onKill(this, attacker, target);
      if (target.ownerId === 'wild' && attacker && attacker.ownerId && attacker.ownerId !== 'wild') {
        const isAlpha = target.kind === 'wolf_alpha';
        const bGold = isAlpha ? 32 : 14;
        const bFood = isAlpha ? 25 : 10;
        const bScore = isAlpha ? 35 : 15;
        const killer = this.players.get(attacker.ownerId);
        if (killer && !killer.eliminatedAt) {
          killer.gold = Math.min(9999, killer.gold + bGold);
          killer.food = Math.min(9999, killer.food + bFood);
          killer.battleScore += bScore;
          this._pushEvent({
            type: 'bounty',
            ownerId: killer.id,
            x: Number(target.wx.toFixed(1)),
            y: Number(target.wy.toFixed(1)),
            gold: bGold,
            food: bFood,
            alpha: isAlpha ? 1 : 0,
          });
        }
        // Alfa Kurt baskın sırasında ölürse sürünün morali bozulup geri çekilir!
        if (isAlpha) {
          const den = this.wolfDens.find((d) => d.zoneId === target.denZoneId);
          if (den && (den.raidState === 'raiding_pack' || den.raidState === 'howling_gather')) {
            this._startWolfRetreat(den, 'alpha_dead');
          }
        }
      } else if (target.ownerId !== 'wild' && attacker && attacker.ownerId && attacker.ownerId !== 'wild' && attacker.ownerId !== target.ownerId) {
        // Öldürülen her düşman birliği için dengeli ganimet ödülü!
        const kb = KILL_BOUNTY[target.kind] || KILL_BOUNTY.soldier;
        const killer = this.players.get(attacker.ownerId);
        if (killer && !killer.eliminatedAt) {
          const sCap = getStorageCap(killer.castleLvl);
          killer.gold = Math.min(sCap, killer.gold + kb.gold);
          killer.food = Math.min(sCap, killer.food + kb.food);
          killer.battleScore += kb.score * KILL_SCORE_MULT;
          this._pushEvent({
            type: 'bounty',
            ownerId: killer.id,
            x: Number(target.wx.toFixed(1)),
            y: Number(target.wy.toFixed(1)),
            gold: kb.gold,
            food: kb.food,
            alpha: 0,
          });
        }
      } else if (attacker && attacker.ownerId === 'wild' && target.ownerId !== 'wild') {
        // Kurt avlandığında sürünün açlığı azalır!
        const den = this.wolfDens.find((d) => d.zoneId === attacker.denZoneId);
        if (den) {
          den.hunger = Math.max(0, den.hunger - 32);
          den.killsInRaid = (den.killsInRaid || 0) + 1;
        }
      }
      this.units.delete(target.id);
    }

    // Şövalye (paladin) ön 24 birimlik yayda en fazla 2 ek düşmana %35 Cleave alan hasarı vurur!
    if (!isCleave && !isRanged && attacker && attacker.kind === 'paladin') {
      const cleaveBuf = [];
      this.grid.query(attacker.wx, attacker.wy, 26, cleaveBuf);
      const cleaveDmg = Math.max(1, Math.round(dmg * 0.35));
      let hits = 0;
      for (let i = 0; i < cleaveBuf.length && hits < 2; i++) {
        const other = cleaveBuf[i];
        if (other.id === target.id || other.hp <= 0 || !this.units.has(other.id)) continue;
        if (!this._isHostile(attacker.ownerId, attacker.teamId, other.ownerId, other.teamId)) continue;
        const dx = other.wx - attacker.wx, dy = other.wy - attacker.wy;
        const d = Math.hypot(dx, dy);
        if (d > 24 || d < 0.01) continue;
        const dot = (dx * attacker.fx + dy * attacker.fy) / d;
        if (dot < 0.15) continue;
        this._applyUnitDamage(attacker, other, cleaveDmg, false, 'arrow', { isCleave: true });
        hits++;
      }
    }
    return dmg;
  }

  _applyStructureDamage(attacker, owner, st, rawDmg, isRanged = false, projKind = 'arrow') {
    if (!st || st.hp <= 0) return;
    if (attacker && owner && this.truces.size && this._truceLeft(attacker.ownerId, owner.id) > 0) return;
    if (attacker && attacker.ralHit) rawDmg *= Heroes.strikeMult(this, attacker);
    const atkOwner = attacker?.ownerId ? this.players.get(attacker.ownerId) : null;
    const modifiers = atkOwner?.cardModifiers?.[attacker?.kind] || null;
    const dmg = CombatMath.computeStructDamage(attacker, st, rawDmg, { modifiers });

    st.hp -= dmg;
    st.healAt = this.elapsed + ECONOMY_CONFIG.STRUCT_SELF_HEAL.hitDelaySec;
    if (owner && st.zoneId >= 0 && this.zoneOwners[st.zoneId] === owner.id) {
      this.zoneAlarmUntil.set(`${owner.id}:${st.zoneId}`, this.elapsed + COMBAT_MATH.HOME_ALARM_WINDOW_SEC);
    }
    this.hasBurst = true;
    const sp = structLogicalCenter(st);
    if (owner && st.zoneId >= 0) this.stats.onHomeHit(this, attacker, owner.id, st.zoneId, sp.lx, sp.ly, st.code === 99);
    if (isRanged && attacker) {
      this._pushEvent({
        type: 'proj', kind: projKind,
        x0: Number(attacker.wx.toFixed(1)), y0: Number(attacker.wy.toFixed(1)),
        x1: Number(sp.lx.toFixed(1)), y1: Number(sp.ly.toFixed(1)),
        o: attacker.ownerId, a: attacker.id,
      });
    } else if (attacker) {
      this._pushEvent({
        type: 'melee', kind: attacker.kind,
        x0: Number(attacker.wx.toFixed(1)), y0: Number(attacker.wy.toFixed(1)),
        x1: Number(sp.lx.toFixed(1)), y1: Number(sp.ly.toFixed(1)),
        o: attacker.ownerId, a: attacker.id,
      });
    }

    if (st.hp <= 0) {
      const idx = owner.structures.findIndex((x) => x.id === st.id);
      if (idx >= 0) owner.structures.splice(idx, 1);
      this._freeStruct(st);
      this._pushEvent({
        type: 'structDestroyed',
        code: st.code,
        o: owner.id, by: attacker?.ownerId || null,
        // Kale düşünce ittifak aynı tikte çözülür: istemci o anki müttefikleri buradan bilir
        ...(st.code === 99 ? { allies: [...this.players.values()].filter((p) => p !== owner && p.teamId === owner.teamId).map((p) => p.id) } : null),
        x: Number(sp.lx.toFixed(1)),
        y: Number(sp.ly.toFixed(1)),
      }, st.code === 99);

      const killer = attacker ? this.players.get(attacker.ownerId) : null;
      if (killer && !killer.eliminatedAt) {
        killer.gold = Math.min(9999, killer.gold + (st.code === 99 ? 120 : 18));
        killer.battleScore += (st.code === 99 ? 200 : 30);
        this.stats.add(killer.id, st.code === 99 ? 'castles' : 'structs');
      } else if (attacker && attacker.ownerId === 'wild') {
        // Kurtlar bir kampı yağmaladığında doyar!
        const den = this.wolfDens.find((d) => d.zoneId === attacker.denZoneId);
        if (den && isCamp(st.code)) {
          den.hunger = Math.max(0, den.hunger - 45);
          den.killsInRaid = (den.killsInRaid || 0) + 1;
        }
      }

      if (st.code === 17) {
        this.zoneOwners[st.zoneId] = null;
      } else if (st.code === 99) {
        owner.eliminatedAt = this.elapsed;
        this._onPlayerEliminatedAllianceCleanup(owner);
        for (let zi = 0; zi < this.zoneOwners.length; zi++) {
          if (this.zoneOwners[zi] === owner.id) this.zoneOwners[zi] = null;
        }
        // Düşman kalesi yıkılınca bölge tarafsız kalır; fetihçi oraya Karakol dikerek temizce sahiplenir!
        // Sahipsiz kalan bölgede eski karakol durmaz: yenisiyle birlikte iki karakol olurdu
        this._razeOutposts(owner);
        for (const [uid, u] of this.units.entries()) {
          if (u.ownerId === owner.id) this.units.delete(uid);
        }
      }
      this._recalcPlayerStats(owner);
      if (killer) this._recalcPlayerStats(killer);
    }
  }

  /** Çevredeki en uygun düşman (yoksa null). Ayrı yöntem: _tickUnits çok büyük, V8 sıcak döngüyü burada daha iyi derler */
  _scanEnemy(u, st, maxQueryR, qBuf, mechCtx, meleeLoad) {
    let enemyUnit = null;
    this.grid.query(u.wx, u.wy, maxQueryR, qBuf);

    let bestScore = Infinity;
    const curTgt = u._tgtId || null;
    const maxR2 = maxQueryR * maxQueryR, minMult = minTargetMult(u.kind);
    const hasZ = u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0;
    const farR2 = hasZ || u.zoneId >= 0 ? (st.range + 0.01) ** 2 : Infinity, zA = u.zoneId, zB = hasZ ? u.assignedZoneId : zA;      // canAcquireEnemyUnit → isInOwnCombatZone
    let skipR2 = Infinity;
    for (let i = 0; i < qBuf.length; i++) {
      const other = qBuf[i];
      if (other.ownerId === u.ownerId || other.teamId === u.teamId || other.hp <= 0) continue;
      const ox = other.wx - u.wx, oy = other.wy - u.wy, d2 = ox * ox + oy * oy;
      if (d2 > maxR2) continue;
      // Ucuz elemeler (sonuç aynı): öbür bölgedeki yalnız menzildeyse hedef olur; en iyi olası puanı bile yetmeyen atlanır
      if (d2 > farR2 && other.zoneId !== zA && other.zoneId !== zB) continue;
      if (other.id !== curTgt && d2 > skipR2) continue;
      if (!this._isHostile(u.ownerId, u.teamId, other.ownerId, other.teamId) || !this.units.has(other.id)) continue;
      if (!canAcquireEnemyUnit(u, other, st, mechCtx)) continue;
      // Stratejik skor: sınıf avantajı, bitirici vuruş, misilleme, yığılma cezası, hedef yapışkanlığı
      const isCur = curTgt === other.id;
      const load = (meleeLoad.get(other.id) || 0) - (isCur && !st.ranged ? 1 : 0);
      let sc = scoreEnemyTarget(u, other, st, Math.sqrt(d2), { load, isCurrent: isCur, elapsed: this.elapsed });
      if (other.ctl && st.ranged && FpCrowd.crowded(this, u, other, isCur)) sc *= 4; // başka hedefi olan okçu ona döner
      if (sc < bestScore) {
        bestScore = sc;
        enemyUnit = other;
        const far = sc / minMult - 8;
        skipR2 = far > 0 ? far * far * 1.0001 : 0;
      }
    }
    return enemyUnit;
  }

  _tickUnits(dt) {
    // Bir önceki tikte savaş olan bölgeler: o bölgedeki emirsiz birlikler boş durmaz, bölge içi düşmana yürür
    this._battleZones = new Set(this.contestedZones);
    this.contestedZones.clear();
    this.nav.syncStructures(this.players, this.wolfDens, structLogicalCenter, structExclRadius);
    this._unitTick++;
    this._turfStamp++;
    this.nav.work = 0;
    this._flushPathQueue();
    // Önceki tikte/komutlarda hedefi biten birlikler emir bölgelerine devam etsin
    this._flushResumeBatch();
    SteeringAndCrowd.beginMotionTick(this.units);
    const allUnits = [...this.units.values()];

    // Aynı bölgede birbirine düşman en az iki taraf varsa bölge savaş bölgesidir (kimse vurmadan da!):
    // aynı bölgede duran rakip birlikler birbirini görmezden gelip öylece beklemez.
    const zoneSides = new Map();
    // Yakın dövüş yük haritası (hedef başına kaç dövüşçü) & emir grubu başına çatışma noktası (intikaldekiler yardıma koşsun)
    const meleeLoad = new Map();
    const assistPts = new Map();
    // Emir grubu başına piyade: değer = ilk temas anı (sn), henüz temas yoksa -1
    const footContact = new Map();
    for (let i = 0; i < allUnits.length; i++) {
      const o = allUnits[i];
      if (o.hp <= 0) continue;
      // Şu an hangi bölgedeki hedefe vuruyor (sınır ötesi karşılık yalnız bölgeme vurana verilir)
      o._hitZone = -1;
      if (o.state === 'attack' && o.engagedTargetId) {
        if (o.engagedTargetId > 0) o._hitZone = this.units.get(o.engagedTargetId)?.zoneId ?? -1;
        else if (o.engagedTargetId > -100000) o._hitZone = this._findStructureById(-o.engagedTargetId)?.st.zoneId ?? -1;
      }
      if (o.zoneId >= 0) {
        const side = o.ownerId === 'wild' ? 'wild' : String(o.teamId);
        let set = zoneSides.get(o.zoneId);
        if (!set) { set = new Set(); zoneSides.set(o.zoneId, set); }
        set.add(side);
      }
      if (o.ownerId === 'wild') continue;
      if (o._tgtId && !(UNIT_STATS[o.kind] || UNIT_STATS.soldier).ranged) meleeLoad.set(o._tgtId, (meleeLoad.get(o._tgtId) || 0) + 1);
      if (o.cmdMixed > 0 && o.cmdSeq && (o.kind === 'soldier' || o.kind === 'paladin')) {
        if (o.state === 'attack' && o._contactSeq !== o.cmdSeq) { o._contactSeq = o.cmdSeq; o._contactAt = this.elapsed; }
        const k = `${o.ownerId}:${o.cmdSeq}`;
        const cur = footContact.get(k);
        const at = o._contactSeq === o.cmdSeq ? o._contactAt : -1;
        if (cur === undefined || (at >= 0 && (cur < 0 || at < cur))) footContact.set(k, at);
      }
      if (o.cmdSeq && o.state === 'attack' && o.engagedTargetId > 0) {
        const k = `${o.ownerId}:${o.cmdSeq}`;
        if (!assistPts.has(k)) assistPts.set(k, { x: o.wx, y: o.wy });
      }
    }
    for (const [zid, set] of zoneSides) if (set.size >= 2) this._battleZones.add(zid);

    // 1) O(N) SpatialGrid doldur
    this.grid.clear();
    for (let i = 0; i < allUnits.length; i++) {
      if (allUnits[i].hp > 0) this.grid.insert(allUnits[i]);
    }
    const qBuf = [];

    // 2) Kurt sürüsü alarm haritası (O(W) SpatialGrid sorgusu ile)
    const denIntruder = new Map();
    for (const den of this.wolfDens) {
      let bestU = null, bestD2 = Infinity;
      this.grid.query(den.denWx, den.denWy, 220, qBuf);
      for (let i = 0; i < qBuf.length; i++) {
        const u = qBuf[i];
        if (u.ownerId === 'wild' || u.hp <= 0) continue;
        const d2 = (u.wx - den.denWx) ** 2 + (u.wy - den.denWy) ** 2;
        if (u.zoneId === den.zoneId || d2 <= 145 * 145) {
          if (d2 < bestD2) { bestD2 = d2; bestU = u; }
        }
      }
      if (bestU) denIntruder.set(den.zoneId, bestU);
    }

    if (this._unitTick % 3 === 0) this._paceGroups(allUnits);

    // 3) Senkron yürüyüş (Cohesive March): çatışmaya giren grupların hız kilidini aç
    // (Geçen tik vuruşan gruplar baştan eklenir: sonuç birim sırasına bağlı kalmasın, saf birlikte açılsın)
    const engagedGroups = new Set();
    for (let i = 0; i < allUnits.length; i++) {
      if (allUnits[i].cmdGroupId > 0 && allUnits[i].state === 'attack') engagedGroups.add(allUnits[i].cmdGroupId);
    }

    for (let idx = 0; idx < allUnits.length; idx++) {
      const u = allUnits[idx];
      if (!this.units.has(u.id) || u.hp <= 0) continue;
      const st = UNIT_STATS[u.kind] || UNIT_STATS.soldier;
      if (u.atkTimer > 0) u.atkTimer = Math.max(0, u.atkTimer - dt);
      if (u.repathCd > 0) u.repathCd = Math.max(0, u.repathCd - dt);

      const curZ = zoneAtLogical(this.continent, u.wx, u.wy, u.zoneId);
      this._setZone(u, curZ);

      // ---- A) YABANİ KURT & ALFA SÜRÜ YAPAY ZEKASI (Unreal Behavior Tree + Pack Blackboard) ----
      if (u.ownerId === 'wild') {
        // 0) KURT KAPANI: kıstırılan kurt yerinde çırpınır; serbest kurt kurulu kapana basarsa kıstırılır
        if ((u.trappedUntil || 0) > this.elapsed || this._springTrapOn(u)) {
          u.state = 'trapped';
          continue;
        }
        if ((u.staggerUntil || 0) > this.elapsed) { u.state = 'hurt'; continue; }   // savuşturulan kurt sersemler
        const den = this.wolfDens.find((d) => d.zoneId === u.denZoneId);
        const raidState = den ? den.raidState : 'idle';
        const isHowlBuff = Math.max(u.howlBuffUntil || 0, den?.howlBuffUntil || 0) > this.elapsed;
        const effSpeed = st.speed * (isHowlBuff ? 1.15 : 1.0);
        const effAtkCd = st.atkCd * (isHowlBuff ? 0.87 : 1.0);
        const isRaider = (u.wolfRole === 'solo' || u.wolfRole === 'pack') && (raidState === 'prowling_solo' || raidState === 'raiding_pack');

        // 1) ALFA ULUMA & TOPLANMA EVRESİ (3.5 sn baskın ikazı)
        if (den && raidState === 'howling_gather' && u.wolfRole === 'pack') {
          if (u.kind === 'wolf_alpha' || den.alphaId === null) {
            const gdx = den.targetWx - u.wx, gdy = den.targetWy - u.wy;
            const gd = Math.hypot(gdx, gdy);
            if (gd > 0.1) { u.fx = gdx / gd; u.fy = gdy / gd; }
            u.state = 'idle2'; // Uluma animasyonu!
          } else {
            const dx = den.denWx - u.wx, dy = den.denWy - u.wy;
            const d = Math.hypot(dx, dy);
            if (d > 38) {
              u.fx = dx / d; u.fy = dy / d;
              this._stepUnit(u, dx / d, dy / d, Math.min(d - 28, effSpeed * 0.85 * dt));
              u.state = 'run';
            } else {
              u.state = 'idle';
            }
          }
          continue;
        }

        // 2) GERİ ÇEKİLME EVRESİ (doydu / yaralandı / sayıca ezildi / Alfa öldü)
        if (u.wolfRole === 'retreat' || raidState === 'retreating') {
          u.engagedTargetId = null;
          u.targetStructId = null;
          const dx = u.denWx - u.wx, dy = u.denWy - u.wy;
          const d = Math.hypot(dx, dy);
          if (d > 34) {
            u.fx = dx / d; u.fy = dy / d;
            this._stepWildToward(u, dx / d, dy / d, Math.min(d - 26, effSpeed * 1.10 * dt), dt);
            u.state = 'run';
          } else {
            if (u.wolfRole === 'retreat' && raidState !== 'retreating') u.wolfRole = 'idle';
            if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 6 * dt);
            u.state = 'idle';
          }
          continue;
        }

        // 3) TEKLİ AVCI HAYATTA KALMA ZEKÂSI: can < %35 veya 95 birimde >= 3 düşman varsa anında ine kaç!
        if (u.wolfRole === 'solo' && isRaider) {
          this.grid.query(u.wx, u.wy, 95, qBuf);
          let threats = 0;
          for (let i = 0; i < qBuf.length; i++) {
            const o = qBuf[i];
            if (o.ownerId !== 'wild' && o.hp > 0 && (o.wx - u.wx) ** 2 + (o.wy - u.wy) ** 2 <= 95 * 95) threats++;
          }
          if (u.hp < u.maxHp * 0.35 || threats >= 3) {
            u.wolfRole = 'retreat';
            u.targetStructId = null;
            u.engagedTargetId = null;
            continue;
          }
        }

        // 4) HEDEF TARAMASI (yakındaki düşman askerler + in savunması)
        let target = null;
        let bestD2 = Infinity;
        const wolfScanR = isRaider ? 165 : Math.max(st.aggro, 240);
        this.grid.query(u.wx, u.wy, wolfScanR, qBuf);
        for (let i = 0; i < qBuf.length; i++) {
          const other = qBuf[i];
          if (other.ownerId === 'wild' || other.hp <= 0 || !this.units.has(other.id)) continue;
          const d2 = (other.wx - u.wx) ** 2 + (other.wy - u.wy) ** 2;
          const maxR = isRaider ? 155 : (other.zoneId === u.denZoneId ? 240 : st.aggro);
          // Baskında okçulara ekstra öncelik (etkili mesafe bonusu)
          const effD2 = (isRaider && other.kind === 'archer') ? d2 * 0.65 : d2;
          if (d2 <= maxR * maxR && effD2 < bestD2) {
            bestD2 = effD2;
            target = other;
          }
        }
        if (!target && !isRaider && denIntruder.has(u.denZoneId)) {
          const intr = denIntruder.get(u.denZoneId);
          if (intr && this.units.has(intr.id) && intr.hp > 0) target = intr;
        }

        const distFromDen = Math.hypot(u.wx - u.denWx, u.wy - u.denWy);
        const maxLeash = isRaider ? 780 : 245;
        if (target && distFromDen > maxLeash && target.zoneId !== u.denZoneId) {
          target = null;
        }

        // 5) DÜŞMAN BİRİME KISKAÇ SALDIRISI
        if (target) {
          if (!u.alerted) {
            u.alerted = true;
            if (den && den.howlCd <= 0) {
              den.howlCd = 8;
              this._pushEvent({ type: 'howl', x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)), alpha: u.kind === 'wolf_alpha' ? 1 : 0 });
            }
          }
          if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
          const dx = target.wx - u.wx, dy = target.wy - u.wy;
          const d = Math.hypot(dx, dy);
          if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
          const atkRange = u.engagedTargetId === target.id ? st.range + 8 : st.range;
          if (d <= atkRange) {
            u.engagedTargetId = target.id;
            u.stoneBlockedTime = 0;
            u.state = 'attack';
            if (u.atkTimer <= 0) {
              u.atkTimer = effAtkCd;
              this._applyUnitDamage(u, target, st.dmg, false);
            }
          } else {
            u.engagedTargetId = null;
            const tgtSt = UNIT_STATS[target.kind] || UNIT_STATS.soldier;
            const slotAng = ((u.id % 8) / 8) * Math.PI * 2;
            const ringR = Math.min(st.range * 0.85, (st.rad + tgtSt.rad) * 0.95);
            const sx = target.wx + Math.cos(slotAng) * ringR;
            const sy = target.wy + Math.sin(slotAng) * ringR;
            const gdx = sx - u.wx, gdy = sy - u.wy;
            const gd = Math.hypot(gdx, gdy);
            const ux = gd > 2 ? gdx / gd : dx / d;
            const uy = gd > 2 ? gdy / gd : dy / d;
            this._stepWildToward(u, ux, uy, Math.min(Math.max(0, d - st.range * 0.55), effSpeed * dt), dt);
            u.state = 'run';
          }
          continue;
        }

        // 6) BASKIN HEDEFİNE / SAVUNMASIZ KAMPLARA & AHŞAP ÇİTLERE SALDIRI!
        if (isRaider && den) {
          let raidStruct = null;
          const sid = u.targetStructId ?? den.targetStructId;
          if (sid !== null && sid !== undefined) {
            const found = this._findStructureById(sid);
            // Kurtlar Taş Duvarlara (code 2) saldıramaz! Yalnız Ahşap Çit (1) ve kamplara/yapılara saldırır
            if (found && found.st.hp > 0 && found.st.code !== 2) {
              raidStruct = found;
            } else {
              u.targetStructId = null;
            }
          }
          if (raidStruct) {
            const s = raidStruct.st;
            const sp = structLogicalCenter(s);
            const structPad = s.code === 99 ? 26 : isCamp(s.code) ? 18 : 11;
            const effRange = st.range + structPad;
            const dx = sp.lx - u.wx, dy = sp.ly - u.wy;
            const d = Math.hypot(dx, dy);
            if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
            if (d <= effRange + 4) {
              u.stoneBlockedTime = 0;
              u.state = 'attack';
              if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
              if (u.atkTimer <= 0) {
                u.atkTimer = effAtkCd;
                this._applyStructureDamage(u, raidStruct.owner, s, st.dmg, false);
              }
            } else {
              if (d > 48) {
                this._stepAlongPath(u, sp.lx, sp.ly, Math.min(Math.max(0, d - effRange * 0.78), effSpeed * dt), dt, { allowBreach: true, isWild: true });
              } else {
                this._stepWildToward(u, dx / d, dy / d, Math.min(Math.max(0, d - effRange * 0.78), effSpeed * dt), dt);
              }
              u.state = 'run';
            }
          } else {
            // Hedef koordinata kıskaç açısıyla A* üzerinden göl/dağ/taş duvar etrafından ilerle
            const flankAng = ((u.id % 5) - 2) * 0.45;
            const gx = den.targetWx + Math.cos(flankAng) * 26;
            const gy = den.targetWy + Math.sin(flankAng) * 22;
            const dx = gx - u.wx, dy = gy - u.wy;
            const d = Math.hypot(dx, dy);
            if (d > 14) {
              this._stepAlongPath(u, gx, gy, Math.min(d, effSpeed * dt), dt, { allowBreach: true, isWild: true });
              u.state = 'run';
            } else {
              // Hedefte av kalmadı -> yakındaki başka savunmasız kamp yoksa ine çekil
              u.wolfRole = 'retreat';
              u.path = null;
            }
          }
          // Taş duvar tarafından > 3.5 sn tamamen engellendiyse geri çekil!
          if ((u.stoneBlockedTime || 0) >= 3.5) {
            u.wolfRole = 'retreat';
            u.stoneBlockedTime = 0;
          }
          continue;
        }

        // 7) NORMAL İN ÇEVRESİ DEVRİYESİ & İYİLEŞME
        u.alerted = false;
        u.engagedTargetId = null;
        u.targetStructId = null;
        u.stoneBlockedTime = 0;
        if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 5 * dt);
        u.patrolTimer -= dt;
        const dToPatrol = Math.hypot(u.targetWx - u.wx, u.targetWy - u.wy);
        if (u.patrolTimer <= 0 || dToPatrol < 5) {
          u.patrolTimer = 2.8 + Math.random() * 4.2;
          const ang = Math.random() * Math.PI * 2;
          const rad = 28 + Math.random() * 54;
          const px = u.denWx + Math.cos(ang) * rad;
          const py = u.denWy + Math.sin(ang) * rad * 0.85;
          if (zoneAtLogical(this.continent, px, py) === u.denZoneId) {
            u.targetWx = px; u.targetWy = py;
          } else {
            u.targetWx = u.denWx + 30; u.targetWy = u.denWy + 22;
          }
        }
        const dx = u.targetWx - u.wx, dy = u.targetWy - u.wy;
        const d = Math.hypot(dx, dy);
        if (d > 4) {
          u.fx = dx / d; u.fy = dy / d;
          this._stepUnit(u, dx / d, dy / d, Math.min(d, st.speed * 0.44 * dt));
          u.state = 'walk';
        } else {
          u.state = 'idle';
        }
        continue;
      }

      // Yarma Hücumu: dalıştaki kahraman bu tik yalnız ileri atılır
      if (u.dash && Heroes.tickHeroDash(this, u, st, dt)) continue;
      // Komutan gözü: birimi oyuncu sürüyor, yapay zekâ ve emirler atlanır
      if (u.ctl && Heroes.tickControl(this, u, st, dt)) continue;
      // Yetenek hazırlığı (kuşbakışı ve bot): komutan yerinde durur
      if (u.cast && Heroes.tickCast(this, u, st, dt)) continue;
      // Savrulan asker kısa süre sersemler
      if ((u.staggerUntil || 0) > this.elapsed) { u.state = 'hurt'; continue; }

      // ---- B) OYUNCU / BOT ASKERİ YAPAY ZEKASI (Voronoi Bölge Egemenliği + Focus Fire & Gedik Motoru) ----
      const isForceMove = !!u.forceMove;
      const isDefensive = u.stance === 'defensive';
      const isAggressive = u.stance === 'aggressive';
      const inTransit = isUnitInTransit(u);
      const ownZid = (u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0) ? u.assignedZoneId : u.zoneId;
      // Bölge savaşı: birim kendi bölgesinde, emirsiz (ya da saldırarak ilerle) ve bu bölgede çatışma sürüyor
      // (Emirsiz asker yuvası sınırın öbür yanına düşmüş olsa bile durduğu bölgedeki savaşa katılır)
      // Savunma duruşu yabancı topraktaysa hattını tutar: bölgenin öbür ucundaki savaşa koşmaz, yalnız tasma mesafesinde
      // dövüşür. (Kendi / müttefik toprağında bütün bölgeyi savunur.)
      const holdsLine = isDefensive && !this._isFriendlyZone(u, u.zoneId);
      const zoneBattle = !isForceMove && !inTransit && !holdsLine && (!u.moveOrder || u.attackMove)
        && u.zoneId >= 0 && (u.zoneId === ownZid || !u.moveOrder) && this._battleZones.has(u.zoneId);
      const homeAlarm = zoneBattle || (!holdsLine && isZoneUnderHomeAlarm(u, this.elapsed, this.zoneAlarmUntil, this.zoneOwners));
      // İntikaldeki birlik: aynı emirdeki dostları çatışmaya girdiyse onlara yardım eder (ordu parça parça erimez)
      const assist = (inTransit && !isForceMove && u.cmdSeq) ? (assistPts.get(`${u.ownerId}:${u.cmdSeq}`) || null) : null;
      const mechCtx = { elapsed: this.elapsed, homeAlarm, zoneBattle, zoneOwners: this.zoneOwners, zones: this.continent.zones, assist };

      // 0) Kilitli yapı / Kurt İni & geçici duvar gediği (breachStructId) ön çözümü
      let primaryStruct = null;
      let primaryDen = null;
      let breachStruct = null;

      if (!isForceMove) {
        if (u.manualTarget === 'struct') {
          const pFound = u.targetStructId !== null ? this._findStructureById(u.targetStructId) : null;
          if (pFound && pFound.st.hp > 0 && this._isHostile(u.ownerId, u.teamId, pFound.owner.id, pFound.owner.teamId)) {
            primaryStruct = pFound;
          } else {
            // Asıl hedef kule yıkıldı -> olduğu yerde mevzi tut / kalan hedeflere devam et (geri yürüme YOK!)
            u.targetStructId = null;
            this._releaseManualTarget(u);
          }
        } else if (u.manualTarget === 'den') {
          const dFound = u.targetDenZoneId !== null
            ? this.wolfDens.find((d) => d.zoneId === u.targetDenZoneId && !d.destroyed)
            : null;
          if (dFound) {
            primaryDen = dFound;
          } else {
            u.targetDenZoneId = null;
            this._releaseManualTarget(u);
          }
        }

        if (u.breachStructId !== null) {
          const bFound = this._findStructureById(u.breachStructId);
          if (bFound && bFound.st.hp > 0 && this._isHostile(u.ownerId, u.teamId, bFound.owner.id, bFound.owner.teamId)) {
            // İNCE DETAY #2: Asıl hedef kule veya Kurt İni zaten birimin kendi vuruş menzili içindeyse
            // (ör. menzilli Okçu duvarın arkasındaki Mancınığı vurabiliyorsa) duvara ok harcama, doğrudan asıl hedefi vur!
            let canHitPrimaryOverWall = false;
            if (primaryStruct) {
              const psp = structLogicalCenter(primaryStruct.st);
              const pPad = primaryStruct.st.code === 99 ? 26 : isCamp(primaryStruct.st.code) ? 18 : 11;
              if (Math.hypot(psp.lx - u.wx, psp.ly - u.wy) <= st.range + pPad) canHitPrimaryOverWall = true;
            } else if (primaryDen) {
              if (Math.hypot(primaryDen.denWx - u.wx, primaryDen.denWy - u.wy) <= st.range + 24) canHitPrimaryOverWall = true;
            }
            if (canHitPrimaryOverWall) {
              u.breachStructId = null;
            } else {
              breachStruct = bFound;
            }
          } else {
            // Duvar yıkıldı! Açılan gedikten asıl kuleye/ine anında yeni A* rotası çizilsin!
            u.breachStructId = null;
            u.path = null;
            u.pathIdx = 0;
          }
        }
      }

      const isManualSiegeActive = !isForceMove && (primaryStruct !== null || primaryDen !== null);

      // 1) Düşman birim taraması & Yakın Dövüş "Body-Block" Sıkışma Valfi
      let enemyUnit = null;
      let isBodyBlockSwing = false;

      if (!isForceMove) {
        if (u.targetUnitId !== null) {
          const isManualUnit = u.manualTarget === 'unit';
          const t = this.units.get(u.targetUnitId);
          if (t && t.hp > 0 && this._isHostile(u.ownerId, u.teamId, t.ownerId, t.teamId)) {
            const dTgt = Math.hypot(t.wx - u.wx, t.wy - u.wy);
            if (dTgt <= st.range || canChaseEnemyUnit(u, t, st, dTgt, mechCtx)) {
              enemyUnit = t;
              if (isManualUnit) {
                // Uzaktan yaklaşırken saf düzeni korunur: yuva, hedefle birlikte kayar. Yakında doğrudan hedefe.
                if (dTgt > 155) {
                  const sx = t.wx - u.cmdDestWx, sy = t.wy - u.cmdDestWy;
                  u.targetWx += sx;
                  u.targetWy += sy;
                  this._slideRouteEnd(u, Math.hypot(sx, sy));
                } else {
                  u.targetWx = t.wx;
                  u.targetWy = t.wy;
                }
                u.cmdDestWx = t.wx;
                u.cmdDestWy = t.wy;
                if (Number.isFinite(u._pathGoalWx)
                  && Math.hypot(u.targetWx - u._pathGoalWx, u.targetWy - u._pathGoalWy) > COMBAT_MATH.MANUAL_UNIT_REPATH_SHIFT
                  && (u.repathCd || 0) <= 0) {
                  this._assignUnitPath(u, u.targetWx, u.targetWy, { allowBreach: true });
                  u.repathCd = COMBAT_MATH.MANUAL_UNIT_REPATH_CD;
                }
              }
            } else {
              // Hedef kaçtı (kovalama sınırı): emir verilen bölgeye (tıklama anındaki konum) dön ve orayı al
              u.targetUnitId = null;
              if (isManualUnit) this._releaseManualTarget(u, { destWx: u.manualOriginWx, destWy: u.manualOriginWy });
              else u.chaseNoHitTime = 0;
            }
          } else {
            // Hedef öldü: son görüldüğü noktaya (cmdDest) saldırarak ilerlemeye devam
            u.targetUnitId = null;
            if (isManualUnit) this._releaseManualTarget(u);
            else u.chaseNoHitTime = 0;
          }
        }

        if (isManualSiegeActive) {
          // Kule veya Kurt İni odak emrinde normal aggro taraması KAPALI!
          // • Menzilli birimler (archer) hiçbir düşman askerine sapmaz, doğrudan kuleyi/ini vurur.
          // • Yakın dövüşçüler yalnız hedefe henüz menzili yetmiyorsa VE etten duvara fiziksel sıkıştıysa (stuckTicks >= 3)
          //   kovalamadan olduğu yerden bitişik (<= range + 10) engelleyiciye vurup koridor açar!
          if (st.ranged) {
            u.bodyBlockUnitId = null;
          } else {
            const activeSiegePt = breachStruct
              ? structLogicalCenter(breachStruct.st)
              : primaryStruct
                ? structLogicalCenter(primaryStruct.st)
                : { lx: primaryDen.denWx, ly: primaryDen.denWy };
            const activePad = breachStruct
              ? 11
              : primaryStruct
                ? (primaryStruct.st.code === 99 ? 26 : isCamp(primaryStruct.st.code) ? 18 : 11)
                : 24;
            const dSiege = Math.hypot(activeSiegePt.lx - u.wx, activeSiegePt.ly - u.wy);
            const effSiegeR = st.range + activePad + (u.engagedTargetId && u.engagedTargetId < 0 ? 6 : 0);

            if (dSiege <= effSiegeR) {
              u.bodyBlockUnitId = null;
            } else if ((u.stuckTicks || 0) >= 3 || u.bodyBlockUnitId !== null) {
              const valveR = st.range + 10;
              let blocker = null;
              if (u.bodyBlockUnitId !== null) {
                const curB = this.units.get(u.bodyBlockUnitId);
                if (curB && curB.hp > 0 && this._isHostile(u.ownerId, u.teamId, curB.ownerId, curB.teamId)
                  && Math.hypot(curB.wx - u.wx, curB.wy - u.wy) <= valveR) {
                  blocker = curB;
                } else {
                  u.bodyBlockUnitId = null;
                }
              }
              if (!blocker && (u.stuckTicks || 0) >= 3) {
                this.grid.query(u.wx, u.wy, valveR, qBuf);
                const sdx = activeSiegePt.lx - u.wx, sdy = activeSiegePt.ly - u.wy;
                const sd = Math.max(0.01, Math.hypot(sdx, sdy));
                let bestBD2 = valveR * valveR;
                for (let bi = 0; bi < qBuf.length; bi++) {
                  const cand = qBuf[bi];
                  if (cand.hp <= 0 || !this._isHostile(u.ownerId, u.teamId, cand.ownerId, cand.teamId)) continue;
                  const cdx = cand.wx - u.wx, cdy = cand.wy - u.wy;
                  const cd2 = cdx * cdx + cdy * cdy;
                  if (cd2 > bestBD2) continue;
                  const cd = Math.max(0.01, Math.sqrt(cd2));
                  const dot = (cdx * sdx + cdy * sdy) / (cd * sd);
                  // Ön yarı-kürede yolu tıkayan veya tam temas halindeki engelleyici
                  if (dot >= -0.25 || cd <= st.range + 4) {
                    bestBD2 = cd2;
                    blocker = cand;
                  }
                }
                if (blocker) u.bodyBlockUnitId = blocker.id;
              }
              if (blocker) {
                enemyUnit = blocker;
                isBodyBlockSwing = true;
              }
            }
          }
        } else {
          u.bodyBlockUnitId = null;
          const shouldScan = !enemyUnit && (!u.moveOrder || u.attackMove || inTransit);
          // (Savunma tasması canAcquireEnemyUnit içinde uygulanır; mevzisine dönen asker de dibindeki düşmana karşılık verir)
          if (shouldScan) {
            const baseAggro = getUnitAggroRadius(u, st);
            const assignedZid = (u.assignedZoneId !== null && u.assignedZoneId !== undefined && u.assignedZoneId >= 0) ? u.assignedZoneId : u.zoneId;
            const isHostileAssigned = assignedZid >= 0 && this.zoneOwners[assignedZid] !== u.ownerId;
            let maxQueryR = inTransit
              ? COMBAT_MATH.TRANSIT_MAX_DETOUR
              : zoneBattle
                ? Math.round(COMBAT_MATH.REGION_RADIUS * 1.9)
              : (isAggressive && isHostileAssigned && u.zoneId === assignedZid)
                ? Math.max(baseAggro, Math.round(COMBAT_MATH.REGION_RADIUS * 1.35))
                : Math.max(baseAggro, st.range);
            maxQueryR = Math.max(maxQueryR, st.range + COMBAT_MATH.CONTACT_PAD);
            if (assist) maxQueryR = Math.max(maxQueryR, COMBAT_MATH.ASSIST_R);
            if ((u.provokedUntil || 0) > this.elapsed) maxQueryR = Math.max(maxQueryR, COMBAT_MATH.RETALIATE_R);
            enemyUnit = this._scanEnemy(u, st, maxQueryR, qBuf, mechCtx, meleeLoad);
          }
        }
      }

      u._tgtId = enemyUnit ? enemyUnit.id : null;
      if (enemyUnit) {
        const dx = enemyUnit.wx - u.wx, dy = enemyUnit.wy - u.wy;
        const d = Math.hypot(dx, dy);
        const atkRange = isBodyBlockSwing
          ? (st.range + 10)
          : ((!st.ranged && u.engagedTargetId === enemyUnit.id) ? (st.range + 8) : st.range);
        const enemySt = UNIT_STATS[enemyUnit.kind] || UNIT_STATS.soldier;

        if (d <= atkRange) {
          u.fightAt = this.elapsed;
          if (u.cmdGroupId > 0) engagedGroups.add(u.cmdGroupId);
          if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
          if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
          u.engagedTargetId = enemyUnit.id;
          u.state = 'attack';
          updateAntiKite(u, enemyUnit, st, enemySt, dt, true, d);
          if (u.atkTimer <= 0) {
            u.atkTimer = this._atkCd(u, st);
            const charged = u.kind === 'knight' && u.runTime >= 1.1;
            this._applyUnitDamage(u, enemyUnit, st.dmg, st.ranged, 'arrow', { charged });
            if (isBodyBlockSwing && enemyUnit.hp <= 0) {
              u.bodyBlockUnitId = null;
            }
            u.runTime = 0;
          }
          continue;
        } else if (isBodyBlockSwing) {
          // Body-block valfindeki yakın dövüşçü ASLA engelleyiciyi kovalamaz -> koridor açıldı, doğrudan kuleye devam!
          u.bodyBlockUnitId = null;
        } else {
          // Hedef menzil dışında: sınır geçişi, defensive tasma, intikal sapması veya anti-kite kontrolü!
          const kiteTimedOut = updateAntiKite(u, enemyUnit, st, enemySt, dt, false, d);
          if (!kiteTimedOut && !this._gated(u, enemyUnit.zoneId) && canChaseEnemyUnit(u, enemyUnit, st, d, mechCtx)) {
            u.fightAt = this.elapsed;
            if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
            if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
            u.engagedTargetId = null;

            let ux = dx / d, uy = dy / d;
            if (!st.ranged) {
              // Geldiği taraftaki yaya yayıl (hedefin etrafında tur atıp öbür yanına koşma yok)
              const slotAng = Math.atan2(u.wy - enemyUnit.wy, u.wx - enemyUnit.wx) + ((u.id % 5) - 2) * 0.32;
              const ringR = Math.min(st.range * 0.85, (st.rad + enemySt.rad) * 0.96);
              const sx = enemyUnit.wx + Math.cos(slotAng) * ringR;
              const sy = enemyUnit.wy + Math.sin(slotAng) * ringR;
              const gdx = sx - u.wx, gdy = sy - u.wy;
              const gd = Math.hypot(gdx, gdy);
              if (gd > 2.5 && zoneAtLogical(this.continent, sx, sy) >= 0) {
                ux = gdx / gd; uy = gdy / gd;
              }
            }
            let approachSpd = this._effectiveApproachSpeed(u, st, d, engagedGroups);
            if (this._holdsCavalry(u, footContact, d)) approachSpd = Math.min(approachSpd, u.cmdMixed);
            else if (isAggressive && !st.ranged && d <= COMBAT_MATH.ASSAULT_SPRINT_DIST) approachSpd *= COMBAT_MATH.ASSAULT_SPRINT_MULT;
            const inFormationApproach = d > 155 && u.cmdGroupId > 0 && u.groupSpeed > 0 && !engagedGroups.has(u.cmdGroupId);
            const chaseGoalX = inFormationApproach ? u.targetWx : enemyUnit.wx;
            const chaseGoalY = inFormationApproach ? u.targetWy : enemyUnit.wy;
            const step = Math.min(Math.max(0, d - st.range * 0.72), approachSpd * dt);
            const tIdxU = this.nav._teamIdx(u.teamId);
            const clearDirect = !inFormationApproach && this.nav.hasWideClearLine(u.wx, u.wy, chaseGoalX, chaseGoalY, st.rad || 7, tIdxU, this.lakesFrozen, null, -1, this._gatesFrom(u));
            const moved = clearDirect
              ? this._stepUnit(u, ux, uy, step)
              : this._stepAlongPath(u, chaseGoalX, chaseGoalY, step, dt, { allowBreach: true, isWild: false });
            u.state = moved ? (approachSpd >= 65 ? 'run' : 'walk') : 'idle';
            continue;
          } else {
            // Sınırda dur / anti-kite takibi bırak -> olduğu yerde mevzi al veya rotaya düş
            u.engagedTargetId = null;
            if (u.manualTarget === 'unit') {
              u.targetUnitId = null;
              this._releaseManualTarget(u, { destWx: u.manualOriginWx, destWy: u.manualOriginWy });
            } else {
              u.targetUnitId = null;
              u.chaseNoHitTime = 0;
              if (kiteTimedOut) {
                u._kiteIgnoreId = enemyUnit.id;
                u._kiteIgnoreUntil = this.elapsed + COMBAT_MATH.KITE_IGNORE_SEC;
              }
            }
          }
        }
      }

      // 2) Düşman yapı hedefi (önce breachStruct duvar gediği, sonra primaryStruct / targetStructId, yoksa bölge içi otomatik!)
      let enemyStruct = null;
      if (!isForceMove) {
        if (breachStruct) {
          enemyStruct = breachStruct;
        } else if (primaryStruct) {
          enemyStruct = primaryStruct;
        } else if (u.targetStructId !== null) {
          const found = this._findStructureById(u.targetStructId);
          if (found && found.st.hp > 0 && this._isHostile(u.ownerId, u.teamId, found.owner.id, found.owner.teamId)) {
            enemyStruct = found;
          } else {
            u.targetStructId = null;
          }
        } else if (!isManualSiegeActive && !inTransit && (!u.moveOrder || u.attackMove) && ownZid >= 0 && u.zoneId === ownZid) {
          const zOwnerId = this.zoneOwners[ownZid];
          if (zOwnerId && zOwnerId !== u.ownerId) {
            const zOwner = this.players.get(zOwnerId);
            if (zOwner && this._isHostile(u.ownerId, u.teamId, zOwner.id, zOwner.teamId)) {
              // Düşman bölgesinde düşman askeri kalmadıysa emirsiz birlik boş durmaz: bölgedeki en yakın yapıya yürür
              // (Savunma duruşu kendi mevzisinden kopmaz.)
              let bestD2 = (!isDefensive || zoneBattle ? COMBAT_MATH.REGION_RADIUS * 2.2 : Math.max(st.aggro, 120)) ** 2;
              for (const s of zOwner.structures) {
                if (s.hp <= 0) continue;
                const sp = structLogicalCenter(s);
                if (!canAutoTargetStructure(u, s, sp, st, mechCtx)) continue;
                const d2 = (sp.lx - u.wx) ** 2 + (sp.ly - u.wy) ** 2;
                if (d2 < bestD2) { bestD2 = d2; enemyStruct = { owner: zOwner, st: s, lx: sp.lx, ly: sp.ly }; }
              }
            }
          }
        }
      }

      if (enemyStruct) {
        u.fightAt = this.elapsed;
        const s = enemyStruct.st;
        const sp = enemyStruct.lx !== undefined ? { lx: enemyStruct.lx, ly: enemyStruct.ly } : structLogicalCenter(s);
        const structPad = s.code === 99 ? 26 : isCamp(s.code) ? 18 : 11;
        const effRange = st.range + structPad;
        if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
        const dx = sp.lx - u.wx, dy = sp.ly - u.wy;
        const d = Math.hypot(dx, dy);
        if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
        const atkEff = (!st.ranged && u.engagedTargetId === -s.id) ? (effRange + 6) : effRange;
        if (d <= atkEff) {
          if (u.cmdGroupId > 0) engagedGroups.add(u.cmdGroupId);
          u.engagedTargetId = -s.id;
          u.state = 'attack';
          if (u.atkTimer <= 0) {
            u.atkTimer = this._atkCd(u, st);
            this._applyStructureDamage(u, enemyStruct.owner, s, st.dmg, st.ranged);
            if (s.hp <= 0) {
              if (u.breachStructId === s.id) {
                // Duvar gediği açıldı! Asıl targetStructId hiç bozulmadı; yeni rota için path sıfırla!
                u.breachStructId = null;
                u.path = null;
                u.pathIdx = 0;
              } else if (u.targetStructId === s.id) {
                u.targetStructId = null;
                if (u.manualTarget === 'struct') this._releaseManualTarget(u);
              }
            }
            u.runTime = 0;
          }
        } else {
          u.engagedTargetId = null;
          const exR = structExclRadius(s.code);
          const distToGroupDest = Math.hypot((u.cmdDestWx ?? sp.lx) - u.wx, (u.cmdDestWy ?? sp.ly) - u.wy);
          const approachSpd = this._effectiveApproachSpeed(u, st, distToGroupDest, engagedGroups);
          let goalPt;
          if (d > 140 && primaryStruct && breachStruct === null && Number.isFinite(u.targetWx) && Number.isFinite(u.targetWy)) {
            // Uzak yaklaşmada 3-hat formasyon yuvalarıyla ortak A* omurgasını koru (okçular tankların arkasında yürür!)
            goalPt = { wx: u.targetWx, wy: u.targetWy };
          } else {
            // <= 140 yaklaşıldığında kule çevresindeki 12 açısal kuşatma yuvasına sar
            goalPt = SteeringAndCrowd.computeStandoffSlot(u, sp.lx, sp.ly, exR, st.range, this.nav, this.lakesFrozen, u.teamId);
          }
          const step = Math.min(Math.max(0, d - effRange * 0.78), approachSpd * dt);
          const moved = this._stepAlongPath(u, goalPt.wx, goalPt.wy, step, dt, { allowBreach: true, isWild: false });
          u.state = moved ? (approachSpd >= 65 ? 'run' : 'walk') : 'idle';
        }
        continue;
      }

      // 2.5) Aktif Kurt İni Kuşatma Hedefi (doğrudan in tıklaması veya vahşi bölgede kurt kalmayınca otomatik yıkım!)
      let targetDen = null;
      if (!isForceMove) {
        if (primaryDen) {
          targetDen = primaryDen;
        } else if (u.targetDenZoneId !== null && u.targetDenZoneId !== undefined) {
          const dFound = this.wolfDens.find((d) => d.zoneId === u.targetDenZoneId && !d.destroyed);
          if (dFound) targetDen = dFound;
          else u.targetDenZoneId = null;
        } else if (!inTransit && u.assignedZoneId >= 0 && u.zoneId === u.assignedZoneId && this.zoneOwners[u.assignedZoneId] === null) {
          const localDen = this.wolfDens.find((d) => d.zoneId === u.assignedZoneId && !d.destroyed);
          if (localDen && canAutoTargetDen(u, localDen, st, mechCtx)) {
            const dd = Math.hypot(localDen.denWx - u.wx, localDen.denWy - u.wy);
            const scanDenR = isAggressive ? COMBAT_MATH.REGION_RADIUS * 2.2 : Math.max(st.aggro, 120);
            if (dd <= scanDenR) {
              targetDen = localDen;
            }
          }
        }
      }
      if (targetDen) {
        u.fightAt = this.elapsed;
        const denPad = 24;
        const effRange = st.range + denPad;
        if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
        const dx = targetDen.denWx - u.wx, dy = targetDen.denWy - u.wy;
        const d = Math.hypot(dx, dy);
        if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
        const atkEff = (!st.ranged && u.engagedTargetId === -(100000 + targetDen.zoneId)) ? (effRange + 6) : effRange;
        if (d <= atkEff) {
          if (u.cmdGroupId > 0) engagedGroups.add(u.cmdGroupId);
          u.engagedTargetId = -(100000 + targetDen.zoneId);
          u.state = 'attack';
          if (u.atkTimer <= 0) {
            u.atkTimer = this._atkCd(u, st);
            this._applyDenDamage(u, targetDen, st.dmg, st.ranged);
            if (targetDen.destroyed && u.manualTarget === 'den') {
              u.targetDenZoneId = null;
              this._releaseManualTarget(u);
            }
            u.runTime = 0;
          }
        } else {
          u.engagedTargetId = null;
          const distToGroupDest = Math.hypot((u.cmdDestWx ?? targetDen.denWx) - u.wx, (u.cmdDestWy ?? targetDen.denWy) - u.wy);
          const approachSpd = this._effectiveApproachSpeed(u, st, distToGroupDest, engagedGroups);
          const goalPt = (d > 140 && primaryDen && Number.isFinite(u.targetWx) && Number.isFinite(u.targetWy))
            ? { wx: u.targetWx, wy: u.targetWy }
            : SteeringAndCrowd.computeStandoffSlot(u, targetDen.denWx, targetDen.denWy, 22, st.range, this.nav, this.lakesFrozen, u.teamId);
          const step = Math.min(Math.max(0, d - effRange * 0.78), approachSpd * dt);
          const moved = this._stepAlongPath(u, goalPt.wx, goalPt.wy, step, dt, { allowBreach: true, isWild: false });
          u.state = moved ? (approachSpd >= 65 ? 'run' : 'walk') : 'idle';
        }
        continue;
      }

      // 3) A* Yürüyüş / Senkron Tabur Yürüyüşü / Hat Tut Mevziye Dönüş
      u.engagedTargetId = null;
      const goalX = (!u.moveOrder && isDefensive) ? u.anchorWx : u.targetWx;
      const goalY = (!u.moveOrder && isDefensive) ? u.anchorWy : u.targetWy;
      const dx = goalX - u.wx, dy = goalY - u.wy;
      const d = Math.hypot(dx, dy);

      // Zincirleme varış: yuvasına yaklaşmış asker, hedef yönünde önünde zaten durmuş aynı emirdeki takım
      // arkadaşına dayandıysa onun etrafında titreyip dolanmak yerine varmış sayılır (dolu hedefe sonsuz yürüme yok).
      let chainArrived = false;
      if (u.moveOrder && d > 3.8 && d < 26) {
        const radU = st.rad || 7;
        this.grid.query(u.wx, u.wy, 22, qBuf);
        for (let qi = 0; qi < qBuf.length; qi++) {
          const o = qBuf[qi];
          if (o === u || o.hp <= 0 || o.ownerId !== u.ownerId || o.moveOrder) continue;
          if (o.cmdDestWx !== u.cmdDestWx || o.cmdDestWy !== u.cmdDestWy) continue;
          const ox = o.wx - u.wx, oy = o.wy - u.wy;
          const od = Math.hypot(ox, oy);
          if (od > radU + ((UNIT_STATS[o.kind] || UNIT_STATS.soldier).rad || 7) + 3) continue;
          if (ox * dx + oy * dy > 0.35 * od * d) { chainArrived = true; break; }
        }
      }

      // Varış histerezisi: emirli asker 3.8'de varır; varmış asker ancak RESETTLE_R'den fazla kayarsa yeniden yürür
      const arriveR = u.moveOrder ? COMBAT_MATH.ARRIVE_R : COMBAT_MATH.RESETTLE_R;
      if (u.moveOrder && d > arriveR && !chainArrived && this._checkJam(u, goalX, goalY, dt)) chainArrived = true;
      if (d > arriveR && !chainArrived) {
        let moveSpeed = st.speed * (u.winterSick ? 0.85 : 1.0);
        if (isForceMove && u.stance === 'retreat') {
          moveSpeed = st.speed * 1.12; // Geri çekilme acil +%12 hız
        } else if (!isForceMove && u.cmdGroupId > 0 && u.groupSpeed > 0 && !engagedGroups.has(u.cmdGroupId)) {
          // Senkron Tabur Yürüyüşü: hedefe 155 birimden uzaktayken okçular/atlılar saf düzenini bozmaz!
          const distToGroupGoal = Math.hypot(u.cmdDestWx - u.wx, u.cmdDestWy - u.wy);
          if (distToGroupGoal > 155) {
            moveSpeed = Math.min(moveSpeed, u.pace || u.groupSpeed);
          } else {
            u.cmdGroupId = 0;
            u.groupSpeed = 0;
          }
        }
        moveSpeed *= Heroes.moveMult(this, u);
        const moved = this._stepAlongPath(u, goalX, goalY, Math.min(d, moveSpeed * dt), dt, { allowBreach: !isForceMove, isWild: false });
        u.state = moved ? (moveSpeed >= 65 ? 'run' : 'walk') : 'idle';
      } else {
        if (chainArrived) {
          // Yuva dolu: durduğu yer yeni mevzi (savunma duruşu dolu yuvaya geri yürümeye çalışmasın)
          u.anchorWx = u.wx; u.anchorWy = u.wy;
          u.targetWx = u.wx; u.targetWy = u.wy;
        }
        u.moveOrder = false;
        u.forceMove = false;
        u.path = null;
        u.pathIdx = 0;
        u._route = null;
        u.cmdGroupId = 0;
        u.groupSpeed = 0;
        u.runTime = 0;
        if (u.stance === 'retreat') u.stance = 'defensive';
        // Garnizon veya mevzi noktasında hafif kaymış askeri yürüme animasyonu/dönüş olmadan sessizce saf çizgisine oturt
        // Yerleşme kayması ilerleme sağlamıyorsa (yuva bina/kalabalık itme alanında) yuvayı durduğu yere sabitle:
        // itme <-> kayma arasında sonsuz 1 birimlik kıpırdama olmaz.
        if (!chainArrived && d > 0.45) {
          if (Number.isFinite(u._settleD) && d > u._settleD - 0.08) u._settleStall = (u._settleStall || 0) + 1;
          else u._settleStall = 0;
          u._settleD = d;
          if (u._settleStall >= 4) {
            u.anchorWx = u.wx; u.anchorWy = u.wy;
            u.targetWx = u.wx; u.targetWy = u.wy;
            u._settleStall = 0; u._settleD = NaN;
          }
        } else {
          u._settleStall = 0; u._settleD = NaN;
        }
        if (!chainArrived && d > (u.isGarrisoned ? 0.45 : 1.2) && (u._settleStall || 0) < 2) {
          const ease = Math.min(d * 0.4, (u.isGarrisoned ? 12 : COMBAT_MATH.SETTLE_SPEED) * dt);
          const ex = u.wx + (dx / d) * ease, ey = u.wy + (dy / d) * ease;
          const ez = zoneAtLogical(this.continent, ex, ey, u.zoneId);
          if (ez >= 0 && this._canEnter(u, ez) && !this.nav.isTerrainBlocked(ex, ey, this.lakesFrozen) && !this._findBlockingWall(u, ex, ey)) {
            u.wx = ex;
            u.wy = ey;
          }
        }
        if (Math.hypot(u.cmdFx || 0, u.cmdFy || 0) > 0.1 && (u.kind === 'commander' || !(this.elapsed - u.fightAt < YON_BEKLE))) {
          u.fx = u.cmdFx; u.fy = u.cmdFy;
        }
        u.state = 'idle';
      }
    }

    // 4) Aynı tick içinde öldürülen/yıkılan manuel odak veya duvar gediği hedeflerini tüm takım için anında serbest bırak
    const alive = [...this.units.values()];
    for (let i = 0; i < alive.length; i++) {
      const u = alive[i];
      if (u.ownerId === 'wild') continue;
      if (u.manualTarget === 'unit') {
        const tu = u.targetUnitId !== null ? this.units.get(u.targetUnitId) : null;
        if (!tu || tu.hp <= 0) {
          u.targetUnitId = null;
          this._releaseManualTarget(u);
        }
      } else if (u.manualTarget === 'struct') {
        const ts = u.targetStructId !== null ? this._findStructureById(u.targetStructId) : null;
        if (!ts || ts.st.hp <= 0) {
          u.targetStructId = null;
          this._releaseManualTarget(u);
        }
      } else if (u.manualTarget === 'den') {
        const td = u.targetDenZoneId !== null
          ? this.wolfDens.find((d) => d.zoneId === u.targetDenZoneId && !d.destroyed)
          : null;
        if (!td) {
          u.targetDenZoneId = null;
          this._releaseManualTarget(u);
        }
      }
      if (u.breachStructId !== null) {
        const tb = this._findStructureById(u.breachStructId);
        if (!tb || tb.st.hp <= 0) {
          u.breachStructId = null;
          u.path = null;
          u.pathIdx = 0;
        }
      }
    }

    // 5) 2 İterasyonlu O(N) Sınıf Yarıçaplı Ayrıştırma (SpatialGrid, 0.82 izometrik Y-metrik & %15/%85 Mevzi Kararlılığı)
    if (alive.length > 0) {
      for (let iter = 0; iter < 2; iter++) {
        this.grid.clear();
        for (let i = 0; i < alive.length; i++) this.grid.insert(alive[i]);

        // Dar geçit (dağ/su kenarına ≤2 hücre) bayrağı: burada yürüyen dostlar arası itişme yumuşar ki
        // yandakiler birbirini dağ duvarına bastırıp sıkışmasın; tek/çift sıra hâlinde süzülürler.
        if (iter === 0) {
          for (let i = 0; i < alive.length; i++) {
            const a = alive[i];
            a._narrow = this.nav.clearanceAt(a.wx, a.wy) <= 2;
          }
        }
        for (let i = 0; i < alive.length; i++) {
          const a = alive[i];
          const radA = (UNIT_STATS[a.kind] || UNIT_STATS.soldier).rad || 7;
          this.grid.query(a.wx, a.wy, 24, qBuf);
          for (let j = 0; j < qBuf.length; j++) {
            const b = qBuf[j];
            if (b.id <= a.id) continue;
            const radB = (UNIT_STATS[b.kind] || UNIT_STATS.soldier).rad || 7;
            const dx = b.wx - a.wx;
            const dyIso = (b.wy - a.wy) / FORM_ISO_Y;
            const d2 = dx * dx + dyIso * dyIso;
            if (d2 >= (radA + radB) * (radA + radB)) continue;      // minSep bundan büyük olamaz
            const softPass = a.teamId === b.teamId && (a._narrow || b._narrow)
              && (a.moveOrder || a.state === 'walk' || a.state === 'run')
              && (b.moveOrder || b.state === 'walk' || b.state === 'run');
            // Takılıp kalan yürüyen asker (_checkJam) kısa süre duran dostlarının arasından sıyrılır
            const slip = a.teamId === b.teamId && ((a.moveOrder && a._softUntil > this.elapsed) || (b.moveOrder && b._softUntil > this.elapsed));
            const minSep = (radA + radB) * (slip ? 0.35 : softPass ? 0.55 : 1);
            if (d2 >= minSep * minSep) continue;
            let d = Math.sqrt(d2);
            let ux, uy;
            if (d < 0.01) {
              const ang = ((a.id * 1.7 + b.id * 2.3) % 6.28);
              ux = Math.cos(ang); uy = Math.sin(ang); d = 0.01;
            } else {
              ux = dx / d; uy = dyIso / d;
            }
            // Mevzi Kararlılığı (Anchor Stiffness): yuvasında bekleyen dost asker %15, yanından yürüyen %85 itilir!
            const anchR2 = COMBAT_MATH.RESETTLE_R * COMBAT_MATH.RESETTLE_R;
            const aAnchored = !a.moveOrder && a.state === 'idle' && Number.isFinite(a.anchorWx)
              && ((a.wx - a.anchorWx) ** 2 + (a.wy - a.anchorWy) ** 2 < anchR2);
            const bAnchored = !b.moveOrder && b.state === 'idle' && Number.isFinite(b.anchorWx)
              && ((b.wx - b.anchorWx) ** 2 + (b.wy - b.anchorWy) ** 2 < anchR2);
            let wA = 0.5, wB = 0.5;
            if (a.teamId === b.teamId) {
              if (aAnchored && !bAnchored) { wA = 0.15; wB = 0.85; }
              else if (bAnchored && !aAnchored) { wA = 0.85; wB = 0.15; }
            }
            // Oyuncunun sürdüğü komutan itilmez (görüşü titremesin): kalabalık atın önünden açılır
            // Yetenek hazırlığındaki komutan da yerinden oynamaz (kuşbakışında da)
            if (a.ctl || a.cast) { wA = 0; wB = b.cast || (b.ctl && !a.ctl) ? 0 : 1; } else if (b.ctl || b.cast) { wA = 1; wB = 0; }
            const totalPush = (minSep - d) * 0.84;
            if (totalPush > 0.01) {
              let nxA = ux * totalPush * wA, nyA = uy * totalPush * wA * FORM_ISO_Y;
              let nxB = ux * totalPush * wB, nyB = uy * totalPush * wB * FORM_ISO_Y;
              // Yürüyen dost birim yuvasındaki askere tam karşıdan çarparsa kilitlenmek yerine yandan sıyrılsın!
              if (a.teamId === b.teamId && (aAnchored !== bAnchored)) {
                const mover = aAnchored ? b : a;
                const blocker = aAnchored ? a : b;
                const tx = -uy, ty = ux;
                const gdx = mover.targetWx - blocker.wx, gdy = (mover.targetWy - blocker.wy) / FORM_ISO_Y;
                const side = (gdx * tx + gdy * ty) >= 0 ? 1 : -1;
                const glide = Math.min(2.2, totalPush * 0.65) * side;
                if (aAnchored) {
                  nxB += tx * glide;
                  nyB += ty * glide * FORM_ISO_Y;
                } else {
                  nxA -= tx * glide;
                  nyA -= ty * glide * FORM_ISO_Y;
                }
              }
              // Duvar kaydırma: itme dağ/su hücresine düşüyorsa sıfırlamak yerine engele paralel bileşeni uygula
              this._nudgeUnit(a, -nxA, -nyA);
              this._nudgeUnit(b, nxB, nyB);
            }
          }
        }
        this._resolveStructurePush(qBuf);
      }
    }
    this._calmIdleJitter(alive);
    FpCrowd.tick(this, dt); // yönetilen komutanı saran kalabalık
    // 5) Fizik Sonrası Net Yer Değiştirme Denetimi (Moonwalk & Sahte Şarj %100 Engeli + Kuyruk Teslimiyeti!)
    SteeringAndCrowd.finalizeMotionTick(this.units, UNIT_STATS, dt);
    this._faceTogether(alive);
    this._flushResumeBatch();
  }

  /**
   * Bekleyen birlik tek yöne bakar (yalnız fx/fy ve cmdFx/cmdFy; konum, hedef ve hasar etkilenmez).
   * Sırada takılan asker yana sıyrılma denemesiyle sağa sola dönmez, yürüdüğü yöne bakar. Yan yana duran ama ayrı emirle
   * ya da ayrı kışladan gelmiş askerler çoğunluğun yönüne döner; oyuncunun çizdiği cephe (_cepheSeq) değişmez, komşusu ona uyar.
   */
  _faceTogether(alive) {
    const rests = (u) => u.state === 'idle' && !u.moveOrder && u.hp > 0 && u.ownerId !== 'wild' && u.kind !== 'commander'
      && !u.ctl && !u.followHero && !(this.elapsed - u.fightAt < YON_BEKLE);
    for (const u of alive) {
      if (u.ownerId === 'wild' || u.kind === 'commander' || u.ctl) continue;
      if (u.state === 'idle' && u.moveOrder && u._yurFx !== undefined && u.fightAt !== this.elapsed) { u.fx = u._yurFx; u.fy = u._yurFy; }
      else { u._yurFx = u.fx; u._yurFy = u.fy; }
    }
    if (this._unitTick % 10) return;
    const buf = [], sx = new Float64Array(16), sy = new Float64Array(16);
    for (const u0 of alive) {
      if (u0._yonTik === this._unitTick || !rests(u0)) continue;
      const g = [u0];
      u0._yonTik = this._unitTick;
      for (let i = 0; i < g.length; i++) {
        const a = g[i];
        this.grid.query(a.wx, a.wy, YON_KOMSU, buf);
        for (const b of buf) {
          if (b._yonTik === this._unitTick || b.ownerId !== a.ownerId || !rests(b)) continue;
          if (Math.hypot(b.wx - a.wx, (b.wy - a.wy) / FORM_ISO_Y) > YON_KOMSU) continue;
          b._yonTik = this._unitTick; g.push(b);
        }
      }
      if (g.length < 2) continue;
      const drawn = (u) => u._cepheSeq !== undefined && u._cepheSeq === u.cmdSeq && !u.isGarrisoned && !u.homeCampId;
      const fixed = g.some(drawn);
      sx.fill(0); sy.fill(0);
      for (const u of g) {
        if (fixed && !drawn(u)) continue;
        const l = Math.hypot(u.cmdFx || 0, u.cmdFy || 0);
        if (l < 0.1) continue;
        const k = Math.round(Math.atan2(u.cmdFy, u.cmdFx) / Math.PI * 8) & 15;
        sx[k] += u.cmdFx / l; sy[k] += u.cmdFy / l;
      }
      let best = 0, fx = 0, fy = 0;
      for (let k = 0; k < 16; k++) {
        const x = sx[k] + sx[(k + 1) & 15] + sx[(k + 15) & 15], y = sy[k] + sy[(k + 1) & 15] + sy[(k + 15) & 15], l = Math.hypot(x, y);
        if (l > best + 1e-6) { best = l; fx = x / l; fy = y / l; }
      }
      if (!best) continue;
      for (const u of g) if (!drawn(u) && (u.cmdFx || 0) * fx + (u.cmdFy || 0) * fy < 0.9998) { u.cmdFx = fx; u.cmdFy = fy; }
    }
  }

  /**
   * Yerinde duran sıkışık asker, ayrıştırma ile yuvasına oturma arasında her tik ileri geri kıpırdamasın: yönü bir önceki
   * kaymanın tersine dönen küçük itme uygulanmaz (yürüyen dostun büyük itmesi ve tek yönlü açılma sürer).
   */
  _calmIdleJitter(alive) {
    for (let i = 0; i < alive.length; i++) {
      const u = alive[i];
      if (u.state !== 'idle' || u.moveOrder || u.ctl || u._preWx === undefined) { u._jitN = 0; u._jitX = 0; u._jitY = 0; continue; }
      const mx = u.wx - u._preWx, my = u.wy - u._preWy, m2 = mx * mx + my * my;
      if (m2 < 1e-4 || m2 > 16) continue;
      if (mx * (u._jitX || 0) + my * (u._jitY || 0) < 0 && (u._jitN = (u._jitN || 0) + 1) <= 12) {
        u.wx = u._preWx; u.wy = u._preWy;
      } else { u._jitN = 0; u._jitX = mx; u._jitY = my; }
    }
  }

  /** Ayrıştırma itmesi: tam vektör engele çarparsa X / Y eksenine kayarak (wall-sliding) uygular */
  _nudgeUnit(u, nx, ny) {
    if (nx * nx + ny * ny <= 0.0004) return;
    // Emirsiz asker itişmeyle de sınır çizgisinin öbür yanına taşmaz
    const ok = (x, y) => {
      const nz = zoneAtLogical(this.continent, x, y, u.zoneId);
      return nz >= 0 && this._canPush(u, nz) && !this.nav.isTerrainBlocked(x, y, this.lakesFrozen);
    };
    if (ok(u.wx + nx, u.wy + ny)) { u.wx += nx; u.wy += ny; return; }
    if (Math.abs(nx) >= Math.abs(ny)) {
      if (ok(u.wx + nx, u.wy)) { u.wx += nx; return; }
      if (ok(u.wx, u.wy + ny)) { u.wy += ny; }
    } else {
      if (ok(u.wx, u.wy + ny)) { u.wy += ny; return; }
      if (ok(u.wx + nx, u.wy)) { u.wx += nx; }
    }
  }

  /** Tüm binalar (kale/kamp/kule) ve TÜM duvarlar (dost+düşman) için O(S) ayak izi dışlama itmesi */
  _resolveStructurePush(qBuf) {
    for (const p of this.players.values()) {
      if (p.eliminatedAt) continue;
      for (const st of p.structures) {
        if (st.hp <= 0) continue;
        const sp = structLogicalCenter(st);
        const exR = structExclRadius(st.code);
        const isWall = st.code === 1 || st.code === 2;
        this.grid.query(sp.lx, sp.ly, exR + 14, qBuf);
        for (let i = 0; i < qBuf.length; i++) {
          const u = qBuf[i];
          // Hareket halindeki dost veya müttefik birlik kendi/müttefik duvarından acil kapı geçişi yapıyorsa itip geri hapsetme;
          // duran (moveOrder=false) birimler asla duvarın üstünde dinlenmesin!
          const ours = u.teamId === p.teamId;
          if (isWall && ours && u.moveOrder) continue;
          if (!isWall && ours && (st.gate & AutoGate.GATE) && (u.moveOrder || u.state === 'walk' || u.state === 'run')) continue;
          const uRad = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).rad || 7;
          // Duvarlar (dost+düşman) herkese katı; 1-hücre kapı açıklığından (yarı genişlik 11.76) atlı bile rahat geçer (8.2+3.01=11.21)!
          const moving = u.moveOrder || u.state === 'walk' || u.state === 'run';
          // Dar aralık: A* iki bina arasındaki tek hücreyi açık sayar ama iki bina birden iterse asker orada kilitlenir.
          // Sıkışan yürüyen asker kısa süre yalnız A*'ın kapalı saydığı gövdeden itilir ve aradan geçer.
          const soft = !isWall && moving && !u.ctl && (u._softUntil || 0) > this.elapsed;
          const slim = !isWall && moving && ((st.gate & AutoGate.BESIDE_GAP) || (ours && (st.gate & AutoGate.BESIDE_GATE)));
          const minR = isWall ? (8.2 + uRad * 0.35) : slim ? AutoGate.NARROW_R : exR + (soft ? 1.6 : uRad * 0.65);
          const dx = u.wx - sp.lx, dy = u.wy - sp.ly;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minR * minR) continue;
          if (!isWall && moving) {
            if (u._pushTick === this._unitTick && u._pushBy !== st.id) u._softUntil = this.elapsed + 1.2;
            u._pushTick = this._unitTick; u._pushBy = st.id;
          }
          const d = Math.sqrt(d2);
          let ux = d > 0.01 ? dx / d : Math.cos(u.id * 1.3);
          let uy = d > 0.01 ? dy / d : Math.sin(u.id * 1.3);
          // Binaya radyal çarpan yürüyen asker her tik aynı noktaya geri itilip kilitlenmesin:
          // hedefine doğru bina çeperinde teğet kaydır (binanın etrafından dolanır)
          if (!isWall && !u.ctl && moving && Number.isFinite(u.targetWx)) {
            const gx = u.targetWx - sp.lx, gy = u.targetWy - sp.ly;
            const tnx = -uy, tny = ux;
            const side = (gx * tnx + gy * tny) >= 0 ? 1 : -1;
            const slide = Math.min(3.2, (minR - d) + 1.2) / Math.max(1, minR);
            const ax = ux + tnx * side * slide, ay = uy + tny * side * slide;
            const al = Math.hypot(ax, ay) || 1;
            ux = ax / al; uy = ay / al;
          }
          const tx = sp.lx + ux * minR;
          const ty = sp.ly + uy * minR;
          const pz = zoneAtLogical(this.continent, tx, ty, u.zoneId);
          if (pz >= 0 && this._canPush(u, pz) && !this.nav.isTerrainBlocked(tx, ty, this.lakesFrozen)) {
            u.wx = tx;
            u.wy = ty;
          }
        }
      }
    }

    // 3) Kurt İni kaya gövdesi dışlama itmesi (r = 22): ne asker ne kurt kaya kütlesinin içine gömülmez!
    for (const den of this.wolfDens) {
      const exR = den.destroyed ? 18 : 22;
      this.grid.query(den.denWx, den.denWy, exR + 14, qBuf);
      for (let i = 0; i < qBuf.length; i++) {
        const u = qBuf[i];
        const uRad = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).rad || 7;
        const minR = exR + uRad * 0.6;
        const dx = u.wx - den.denWx, dy = u.wy - den.denWy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minR * minR) continue;
        const d = Math.sqrt(d2);
        const ux = d > 0.01 ? dx / d : Math.cos(u.id * 1.7);
        const uy = d > 0.01 ? dy / d : Math.sin(u.id * 1.7);
        const tx = den.denWx + ux * minR;
        const ty = den.denWy + uy * minR;
        const pz = zoneAtLogical(this.continent, tx, ty, u.zoneId);
        if (pz >= 0 && this._canPush(u, pz) && !this.nav.isTerrainBlocked(tx, ty, this.lakesFrozen)) {
          u.wx = tx;
          u.wy = ty;
        }
      }
    }
  }

  /** Kurtların Taş Duvar (code 2) çevresinden dolanma manevrası: duvar keserse ±58°/±92° sapma dener, tam kapalıysa stoneBlockedTime biriktirir */
  _stepWildToward(u, ux, uy, step, dt) {
    if (this._stepUnit(u, ux, uy, step)) {
      u.stoneBlockedTime = Math.max(0, (u.stoneBlockedTime || 0) - dt * 1.5);
      return true;
    }
    // Eğer Ahşap Çit hedeflediyse (kemirmeye başladı) engellenmiş sayma
    if (u.targetStructId !== null) {
      const f = this._findStructureById(u.targetStructId);
      if (f && f.st.code === 1 && f.st.hp > 0) return false;
    }
    const baseAng = Math.atan2(uy, ux);
    const sidePref = (u.id % 2 === 0) ? 1 : -1;
    for (const off of [sidePref * 1.0, -sidePref * 1.0, sidePref * 1.55, -sidePref * 1.55]) {
      const a = baseAng + off;
      if (this._stepUnit(u, Math.cos(a), Math.sin(a), step * 0.85)) {
        u.fx = Math.cos(a); u.fy = Math.sin(a);
        u.stoneBlockedTime = (u.stoneBlockedTime || 0) + dt * 0.35;
        return true;
      }
    }
    u.stoneBlockedTime = (u.stoneBlockedTime || 0) + dt;
    return false;
  }

  /** Verilen noktada birimin yolunu kesen HERHANGİ BİR duvar (dost veya düşman, code 1/2) var mı? */
  _findBlockingWall(u, nx, ny) {
    const ci = worldToIso(nx * WORLD_SCALE, ny * WORLD_SCALE);
    const uRad = (UNIT_STATS[u.kind] || UNIT_STATS.soldier).rad || 7;
    const blockR2 = (8.2 + uRad * 0.35) ** 2;
    const checks = [
      [ci.gx, ci.gy],
      [ci.gx + 1, ci.gy], [ci.gx - 1, ci.gy], [ci.gx, ci.gy + 1], [ci.gx, ci.gy - 1],
      [ci.gx + 1, ci.gy - 1], [ci.gx - 1, ci.gy + 1], [ci.gx + 1, ci.gy + 1], [ci.gx - 1, ci.gy - 1],
    ];
    for (let i = 0; i < checks.length; i++) {
      const occ = this.cellOcc.get(ckey(checks[i][0], checks[i][1]));
      if (!occ) continue;
      const tower = occ.code !== 1 && occ.code !== 2;
      if (tower && !this.nav.gateIds.has(occ.structId)) continue;
      const wp = isoToLogical(occ.gx ?? checks[i][0], occ.gy ?? checks[i][1]);
      if ((nx - wp.lx) ** 2 + (ny - wp.ly) ** 2 < (tower ? (structExclRadius(occ.code) + uRad * 0.65) ** 2 : blockR2)) {
        const owner = this.players.get(occ.ownerId);
        const hostile = !!(owner && this._isFoe(u.ownerId, u.teamId, owner.id, owner.teamId));
        if (tower && !hostile) continue;   // kapı kulesi sahibine açıktır
        return { occ, hostile };
      }
    }
    return null;
  }

  _stepUnit(u, ux, uy, step, recordBreach = true) {
    if (step <= 0.01) return false;
    const nx = Math.max(40, Math.min(this.continent.worldW - 40, u.wx + ux * step));
    const ny = Math.max(40, Math.min(this.continent.worldH - 40, u.wy + uy * step));

    // Akıllı Dost Duvarı:
    //  • Düşman duvarı her zaman katıdır (saldırarak gedik açar; kurtlar yalnız Ahşap Çiti kırar).
    //  • Kendi/müttefik duvarı A* tarafından +10 acil kapı maliyetiyle seçildiyse hareketli dost birlik geçebilir (sur içi hapis = 0!).
    const wallHit = this._findBlockingWall(u, nx, ny);
    if (wallHit) {
      if (wallHit.hostile) {
        if (recordBreach && !u.forceMove) {
          if (u.ownerId === 'wild') {
            if (wallHit.occ.code === 1) u.targetStructId = wallHit.occ.structId;
          } else {
            // ÖNEMLİ: u.targetStructId ASLA ezilmez! Yalnızca geçici gedik hedefi u.breachStructId atanır.
            u.breachStructId = wallHit.occ.structId;
          }
        }
        return false;
      }
      // Dost duvar: yalnızca aktif hareket/savaş halindeyken geçit izni
      if (!u.moveOrder && !u.targetUnitId && !u.targetStructId && !u.targetDenZoneId) {
        return false;
      }
    }

    const canWalk = (x, y) => {
      const nz = zoneAtLogical(this.continent, x, y, u.zoneId);
      if (nz < 0) return false;
      if (!this._canEnter(u, nz)) return false;
      return !this.nav.isTerrainBlocked(x, y, this.lakesFrozen);
    };

    if (canWalk(nx, ny)) {
      u.wx = nx; u.wy = ny;
      this.hasBurst = true;
      return true;
    }
    // Kıyı / dağ / göl kenarında kayarak ilerle
    if (canWalk(nx, u.wy) && !this._findBlockingWall(u, nx, u.wy)) {
      u.wx = nx; this.hasBurst = true; return true;
    }
    if (canWalk(u.wx, ny) && !this._findBlockingWall(u, u.wx, ny)) {
      u.wy = ny; this.hasBurst = true; return true;
    }
    return false;
  }

  _tickTowers(dt) {
    if (this.units.size === 0) return;
    const tBuf = [];
    const sBuf = [];
    for (const p of this.players.values()) {
      if (p.eliminatedAt) continue;
      for (const st of p.structures) {
        if (st.hp <= 0) continue;
        let range = 0, dmg = 0, cd = 1.0, proj = 'arrow', splash = 0;
        if (st.code === 99) {
          range = COMBAT_MATH.TOWER_RANGES.castle; dmg = 22 + st.level * 5; cd = 1.0; proj = 'arrow';
        } else if (st.code === 17 && (st.level || 1) >= 2) {
          const lv = Math.min(5, st.level || 1);
          range = ECONOMY_CONFIG.OUTPOST_CONFIG.arrowRange;
          dmg = ECONOMY_CONFIG.OUTPOST_CONFIG.arrowDmg[lv] || 14;
          cd = ECONOMY_CONFIG.OUTPOST_CONFIG.arrowCd;
          proj = 'arrow';
        } else if (st.code >= 3 && st.code <= 6) {
          const td = TIERS[st.code];
          range = td.range; dmg = td.dmg; cd = td.cd; proj = td.proj; splash = td.splash || 0;
        } else {
          continue;
        }

        // Tarafsız bölge: karakolu yıkılmış (zoneOwners = null) ya da başkasına geçmiş bölgedeki kule pasif kalır,
        // yeni karakol dikilene kadar kimseyi rakip görüp ateş etmez.
        if (st.zoneId >= 0 && this.zoneOwners[st.zoneId] !== p.id) { st._atkTimer = 0; continue; }
        if (st._atkTimer > 0) { st._atkTimer = Math.max(0, st._atkTimer - dt); continue; }
        const sp = isoToLogical(st.gx, st.gy);
        // Mancınık: rakip ASKERE yalnız kendi bölgesinde vurur; komşu/karşı bölgede yalnız menzildeki yapıları döver
        const isCatapult = st.code === 6;
        this.grid.query(sp.lx, sp.ly, range, tBuf);
        let best = null, bestD2 = range * range;
        for (let i = 0; i < tBuf.length; i++) {
          const u = tBuf[i];
          if (u.hp <= 0 || !this.units.has(u.id)) continue;
          if (!this._isHostile(p.id, p.teamId, u.ownerId, u.teamId)) continue;
          if (isCatapult && u.zoneId !== st.zoneId) continue;
          const d2 = (u.wx - sp.lx) ** 2 + (u.wy - sp.ly) ** 2;
          if (d2 < bestD2) { bestD2 = d2; best = u; }
        }
        if (!best) {
          if (isCatapult) {
            const hit = this._findCatapultStructTarget(p, st, sp, range);
            if (hit) {
              st._atkTimer = cd;
              const fakeAttacker = { ownerId: p.id, teamId: p.teamId, wx: sp.lx, wy: sp.ly, kind: 'tower', towerCode: st.code };
              this._applyStructureDamage(fakeAttacker, hit.owner, hit.st, dmg, true, proj);
            }
          }
          continue;
        }
        st._atkTimer = cd;
        const fakeAttacker = { ownerId: p.id, teamId: p.teamId, wx: sp.lx, wy: sp.ly, kind: 'tower', towerCode: st.code };
        this._applyUnitDamage(fakeAttacker, best, dmg, true, proj);
        if (splash > 0) {
          const s2 = splash * splash;
          this.grid.query(best.wx, best.wy, splash, sBuf);
          for (let i = 0; i < sBuf.length; i++) {
            const other = sBuf[i];
            if (other.id === best.id || other.hp <= 0 || !this.units.has(other.id)) continue;
            if (!this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) continue;
            if (isCatapult && other.zoneId !== st.zoneId) continue;
            if ((other.wx - best.wx) ** 2 + (other.wy - best.wy) ** 2 <= s2) {
              this._applyUnitDamage(fakeAttacker, other, Math.round(dmg * 0.65), true, proj, { isCleave: true });
            }
          }
        }
      }
    }
  }

  /**
   * Mancınığın bölge dışı hedefi: menzildeki rakip yapı (önce kule/karakol/kale, sonra diğer binalar; duvarlar hariç).
   * Tarafsız bölgede pasif kalan (bölgesi sahibine ait olmayan) yapılar hedef alınmaz.
   */
  _findCatapultStructTarget(p, st, sp, range) {
    let best = null, bestScore = Infinity;
    const r2 = range * range;
    for (const op of this.players.values()) {
      if (op.id === p.id || op.eliminatedAt) continue;
      if (!this._isHostile(p.id, p.teamId, op.id, op.teamId)) continue;
      for (const os of op.structures) {
        if (os.hp <= 0 || os.code === 1 || os.code === 2) continue;
        if (os.zoneId === st.zoneId) continue; // kendi bölgesindeki yapılar normal kurallarla (askerler) çözülür
        if (os.zoneId >= 0 && this.zoneOwners[os.zoneId] !== op.id) continue;
        const osp = structLogicalCenter(os);
        const d2 = (osp.lx - sp.lx) ** 2 + (osp.ly - sp.ly) ** 2;
        if (d2 > r2) continue;
        const isDefense = (os.code >= 3 && os.code <= 6) || os.code === 17 || os.code === 99;
        const score = d2 + (isDefense ? 0 : 1e7);
        if (score < bestScore) { bestScore = score; best = { owner: op, st: os }; }
      }
    }
    return best;
  }

  /** Oyuncunun karakollarını (zoneId verilirse yalnız o bölgedekini) yıkar; bölge sahipliğine dokunmaz */
  _razeOutposts(owner, zoneId = -1) {
    for (let i = owner.structures.length - 1; i >= 0; i--) {
      const st = owner.structures[i];
      if (st.code !== 17 || (zoneId >= 0 && st.zoneId !== zoneId)) continue;
      owner.structures.splice(i, 1);
      this._freeStruct(st);
      const sp = structLogicalCenter(st);
      this._pushEvent({ type: 'structDestroyed', code: 17, o: owner.id, by: null, x: Number(sp.lx.toFixed(1)), y: Number(sp.ly.toFixed(1)) });
    }
  }

  /**
   * Karakol inşasıyla tam devir: bölgedeki (başka oyunculara ait) tüm binalar, kuleler, duvarlar ve kamplar
   * yeni karakol sahibine geçer. İstemci yapı imzası ownerId içerdiği için takım rengi bir sonraki karede yenilenir.
   */
  _transferZoneStructures(zoneId, newOwner) {
    const movedIds = new Set();
    const touched = new Set();
    for (const op of this.players.values()) {
      if (op.id === newOwner.id) continue;
      this._razeOutposts(op, zoneId);   // bölgede tek karakol: yenisi
      const keep = [];
      for (const os of op.structures) {
        if (os.zoneId === zoneId && os.hp > 0 && os.code !== 99) {
          this._freeStruct(os);
          newOwner.structures.push(os);
          this._occupyStruct(os, newOwner.id);
          os._atkTimer = 0;
          movedIds.add(os.id);
          touched.add(op);
        } else {
          keep.push(os);
        }
      }
      if (keep.length !== op.structures.length) {
        op.structures.length = 0;
        op.structures.push(...keep); // dizi referansı korunur
      }
    }
    if (!movedIds.size) return 0;
    for (const u of this.units.values()) {
      // Eski sahibin bu kamplara bağlı garnizonu çözülür
      if (u.ownerId !== newOwner.id && movedIds.has(u.homeCampId)) { u.homeCampId = null; u.isGarrisoned = true; u.fightAt = -Infinity; }
      // Artık dost olan yapıya saldıran / gedik açan birlikler hedefini bırakır
      if (!this._isHostile(u.ownerId, u.teamId, newOwner.id, newOwner.teamId)) {
        if (movedIds.has(u.targetStructId)) { u.targetStructId = null; if (u.manualTarget === 'struct') this._releaseManualTarget(u); }
        if (movedIds.has(u.breachStructId)) u.breachStructId = null;
      }
    }
    for (const op of touched) this._recalcPlayerStats(op);
    this._recalcPlayerStats(newOwner);
    this.nav?.markDirty();
    this.hasBurst = true;
    return movedIds.size;
  }

  _computeRates(p) {
    // Kahramanlar iaşe/ocak hesabına girmez (ordu sınırına sayılmadıkları gibi)
    const pUnits = [];
    for (const u of this.units.values()) {
      if (u.ownerId === p.id && u.hp > 0 && Heroes.countsTowardArmy(u)) pUnits.push(u);
    }
    return computeResourceRates(p, this.continent, this.season, pUnits, this.zoneOwners);
  }

  _fillRemainingWithBots() {
    this.botsSpawned = true;
    const lobbyBotNames = [...(this.cfg.botNames || [])]; // lobide görünen isimler kıtada da aynı kalır
    for (let s = 0; s < this.maxSlots; s++) {
      if (this.slots[s] !== null) continue;
      const bot = this._createPlayerEntity({
        id: `bot_${this.id.slice(0, 6)}_${s}`,
        token: null,
        nickname: lobbyBotNames.shift() || BOT_NAMES[s % BOT_NAMES.length],
        color: KINGDOM_COLORS[s % KINGDOM_COLORS.length],
        isBot: true,
        slotIndex: s,
      });
      this.io.to(this.roomName).emit('continent:slotUpdated', {
        continentId: this.id, slotIndex: s, zoneId: bot.homeZoneId,
        player: this._publicPlayerSummary(bot), zoneOwners: this.zoneOwners,
      });
    }
    this.hasBurst = true;
  }

  /** Bot için verilen bölgede dağ/göl ve kale kapı koridoruna girmeyen temiz 2×2 kamp noktası seçer */
  _botBuildCampInZone(p, zoneId, code, anchorSt) {
    const cfg = CAMPS[code];
    if (!cfg || p.gold < cfg.gold || p.wood < cfg.wood) return false;
    if (isBarracks(code) && p.structures.some((s) => s.zoneId === zoneId && s.code === 99 && s.hp > 0)) {
      const totalB = p.structures.filter((s) => s.zoneId === zoneId && isBarracks(s.code)).length;
      if (totalB >= MAX_BARRACKS_PER_ZONE) return false;
    }
    if (this._zoneLimitError(p, zoneId, code)) return false;

    const agx = anchorSt ? anchorSt.gx : p.castleGx;
    const agy = anchorSt ? anchorSt.gy : p.castleGy;
    const gateAng = (anchorSt && anchorSt.code === 99 && Number.isFinite(p.rallyWx))
      ? Math.atan2(p.rallyWy - structLogicalCenter(anchorSt).ly, p.rallyWx - structLogicalCenter(anchorSt).lx)
      : this._getZoneFrontAngle(zoneId);
    const aPt = anchorSt ? structLogicalCenter(anchorSt) : isoToLogical(agx, agy);

    // Kale/Karakol etrafında halka 4..8 mesafesinde açık çayır tara (kapı önü ve kale çekirdeğinden uzak!)
    let best = null;
    for (let r = 4; r <= 8; r += 2) {
      for (let ox = -r; ox <= r; ox += 2) {
        for (let oy = -r; oy <= r; oy += 2) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const gx = agx + ox, gy = agy + oy;
          const cells = campCells(gx, gy);
          if (cells.some(([cx, cy]) => this.cellOcc.has(ckey(cx, cy)) || zoneAtIso(this.continent, cx, cy) !== zoneId)) continue;
          const lp = isoToLogical(gx + 0.5, gy + 0.5);
          if (this.nav.isTerrainBlocked(lp.lx, lp.ly, false)) continue;
          if (cells.some(([cx, cy]) => { const q = isoToLogical(cx, cy); return this.nav.isTerrainBlocked(q.lx, q.ly, false); })) continue;
          // Ana Kale'nin Toplanma Meydanı çıkış koridorunu tıkama
          const ang = Math.atan2(lp.ly - aPt.ly, lp.lx - aPt.lx);
          let aDiff = Math.abs(ang - gateAng);
          if (aDiff > Math.PI) aDiff = Math.PI * 2 - aDiff;
          if (anchorSt?.code === 99 && aDiff < 0.70 && Math.hypot(lp.lx - aPt.lx, lp.ly - aPt.ly) < 88) continue;
          const score = 100 - r * 7 + aDiff * 14 - Math.random() * 6;
          if (!best || score > best.score) best = { gx, gy, score };
        }
      }
      if (best) break;
    }
    if (!best) return false;
    return !!this.handleBuildCamp(p.id, { code, gx: best.gx, gy: best.gy }).ok;
  }

  /** Ana Kale veya Sınır Karakolu etrafında GENİŞ KAPILI sur çemberi + Kule/Mancınık burçları kurar ve yükseltir */
  _botFortifyAnchor(p, anchorSt, isMainCastle) {
    const agx = anchorSt.gx, agy = anchorSt.gy;
    const aPt = structLogicalCenter(anchorSt);
    const gateAng = (isMainCastle && Number.isFinite(p.rallyWx))
      ? Math.atan2(p.rallyWy - aPt.ly, p.rallyWx - aPt.lx)
      : this._getZoneFrontAngle(anchorSt.zoneId);

    const ringR = isMainCastle ? 3 : 3;
    const perimeter = [];
    for (let dx = -ringR; dx <= ringR; dx++) {
      for (let dy = -ringR; dy <= ringR; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ringR) continue;
        const gx = agx + dx, gy = agy + dy;
        if (zoneAtIso(this.continent, gx, gy) !== anchorSt.zoneId) continue;
        const lp = isoToLogical(gx, gy);
        if (this.nav.isTerrainBlocked(lp.lx, lp.ly, false)) continue;
        const ang = Math.atan2(lp.ly - aPt.ly, lp.lx - aPt.lx);
        let diff = Math.abs(ang - gateAng);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        // KENDİ ORDUNUN RAHAT ÇIKMASI İÇİN ±40° (en az 2 hücre) REZERVE KALE KAPISI KORİDORU!
        if (diff < 0.70) continue;
        const isGateFlank = diff >= 0.70 && diff < 1.02;
        const isCorner = Math.abs(dx) === ringR && Math.abs(dy) === ringR;
        const isBastion = isGateFlank || isCorner;
        perimeter.push({ gx, gy, isBastion, isGateFlank, diff });
      }
    }
    if (!perimeter.length) return false;

    // Hedef savunma seviyesi: doğrudan TIERS[].reqCastle ve maliyetlerle %100 senkron!
    // Sv.1 -> Okçu (3) | Sv.2 -> Ateş (4) & Çifte (5) | Sv.3+ -> Mancınık (6)
    const maxTowerTier = !isMainCastle
      ? (p.castleLvl >= 4 ? 6 : p.castleLvl >= 2 ? 5 : 3)
      : (p.castleLvl >= 3 ? 6 : p.castleLvl >= 2 ? 5 : 3);
    const targetCatapults = isMainCastle
      ? (p.castleLvl >= 5 ? 4 : p.castleLvl >= 4 ? 3 : p.castleLvl >= 3 ? 2 : 0)
      : (p.castleLvl >= 4 ? 1 : 0);
    const zoneTowers = p.structures.filter((s) => s.zoneId === anchorSt.zoneId && s.code >= 3 && s.code <= 6 && s.hp > 0);
    const curTowers = zoneTowers.length;
    const curCatapults = zoneTowers.filter((s) => s.code === 6).length;

    const canAffordTier = (t) => {
      const cfg = TIERS[t];
      return !!cfg && p.castleLvl >= (cfg.reqCastle || 1) && p.gold >= cfg.gold && p.wood >= cfg.wood;
    };

    // En yüksek karşılanabilir kule seviyesini seç (Mancınık -> Çifte -> Ateş -> Okçu)
    const pickBestTowerTier = (allowCatapult) => {
      const candidates = [];
      if (allowCatapult && curCatapults < targetCatapults && maxTowerTier >= 6) candidates.push(6);
      if (maxTowerTier >= 5) candidates.push(5);
      if (maxTowerTier >= 4) candidates.push(4);
      candidates.push(3);
      for (const t of candidates) {
        if (canAffordTier(t)) return t;
      }
      return 0;
    };

    // Kale Sv.3+ iken ve zaten >=4 kulemiz varsa, hedef Mancınık sayısına ulaşana kadar odunu 45'te eritme -> Mancınık (110O) biriktir!
    const wantSaveForCatapult = isMainCastle && p.castleLvl >= 3 && curCatapults < targetCatapults && curTowers >= 4 && p.gold >= TIERS[6].gold;
    if (wantSaveForCatapult && !canAffordTier(6)) return false;

    // 1) Öncelik: Kapı yanları ve köşe burçlarına doğrudan Okçu / Ateş / Çifte / Mancınık Kulesi dik!
    // (Kaynak yetmiyorsa burç yuvasına duvar koyup yuvayı harcama!)
    const bastions = perimeter.filter((c) => c.isBastion).sort((a, b) => (b.isGateFlank ? 1 : 0) - (a.isGateFlank ? 1 : 0) || a.diff - b.diff);
    for (const c of bastions) {
      const occ = this.cellOcc.get(ckey(c.gx, c.gy));
      if (!occ) {
        const wantTier = pickBestTowerTier(true);
        if (wantTier >= 3) {
          const res = this.handleBuildBatch(p.id, { tier: wantTier, cells: [[c.gx, c.gy]] });
          if (res.ok) return true;
        }
      } else if (occ.ownerId === p.id && occ.code >= 1 && occ.code < maxTowerTier) {
        const nextTier = occ.code + 1;
        if (nextTier === 6 && curCatapults >= targetCatapults) continue;
        if (canAffordTier(nextTier)) {
          const res = this.handleUpgradeCell(p.id, { gx: c.gx, gy: c.gy });
          if (res.ok) return true;
        }
      }
    }

    // 2) İleri Burç Kuleleri & Mancınık Bataryası (Kale çevresinde dış halka 52..62 birim: toplam 6-8 kule + Mancınık!)
    const targetOuterTowers = isMainCastle ? (p.castleLvl >= 4 ? 8 : p.castleLvl >= 2 ? 6 : 4) : (p.castleLvl >= 3 ? 3 : 2);
    if (curTowers < targetOuterTowers || curCatapults < targetCatapults) {
      const wantOuter = (curCatapults < targetCatapults && canAffordTier(6)) ? 6 : pickBestTowerTier(true);
      if (wantOuter >= 3) {
        const outerAngs = [
          gateAng + 0.78, gateAng - 0.78,
          gateAng + 1.42, gateAng - 1.42,
          gateAng + 2.10, gateAng - 2.10,
          gateAng + 2.85,
        ];
        const dists = isMainCastle ? [54, 66] : [48];
        for (const dist of dists) {
          for (const a of outerAngs) {
            const lx = aPt.lx + Math.cos(a) * dist;
            const ly = aPt.ly + Math.sin(a) * dist;
            const ci = worldToIso(lx * WORLD_SCALE, ly * WORLD_SCALE);
            if (this.cellOcc.has(ckey(ci.gx, ci.gy)) || zoneAtIso(this.continent, ci.gx, ci.gy) !== anchorSt.zoneId) continue;
            if (this.nav.isTerrainBlocked(lx, ly, false)) continue;
            if (this.handleBuildBatch(p.id, { tier: wantOuter, cells: [[ci.gx, ci.gy]] }).ok) return true;
          }
        }
      }
    }

    // 3) Bölgedeki mevcut dış kuleleri de maxTowerTier'a yükselt (en yüksek kuleyi önce yükselt: Çifte -> Mancınık!)
    const upgradeableTower = zoneTowers
      .filter((s) => s.code < maxTowerTier && !(s.code + 1 === 6 && curCatapults >= targetCatapults))
      .sort((a, b) => b.code - a.code)[0];
    if (upgradeableTower && canAffordTier(upgradeableTower.code + 1)) {
      if (this.handleUpgradeCell(p.id, { gx: upgradeableTower.gx, gy: upgradeableTower.gy }).ok) return true;
    }

    // 4) En az 3 savunma kulesi kurulduktan sonra SADECE Ana Kale etrafına (veya kaynak çok bolsa karakola) çevre suru ör
    const allowWalls = isMainCastle ? (curTowers >= 3 && p.wood >= 60) : (curTowers >= 2 && p.castleLvl >= 3 && p.wood >= 160);
    if (allowWalls) {
      const wallSpots = perimeter.filter((c) => !c.isBastion && !this.cellOcc.has(ckey(c.gx, c.gy)));
      if (wallSpots.length > 0 && (canAffordTier(2) || canAffordTier(1))) {
        const tier = canAffordTier(2) ? 2 : 1;
        const cells = wallSpots.slice(0, 2).map((c) => [c.gx, c.gy]);
        const res = this.handleBuildBatch(p.id, { tier, cells });
        if (res.ok) return true;
      }

      // 5) Ahşap Çitleri Taş Duvara yükselt
      for (const c of perimeter) {
        const occ = this.cellOcc.get(ckey(c.gx, c.gy));
        if (!occ || occ.ownerId !== p.id) continue;
        if (occ.code === 1 && canAffordTier(2)) {
          if (this.handleUpgradeCell(p.id, { gx: c.gx, gy: c.gy }).ok) return true;
        }
      }
    }
    return false;
  }

  /** Bölgeye Sınır Karakolu (17) dikmek için göl/dağ dışı temiz 2×2 konum bulur */
  _botFindOutpostSpot(p, z) {
    const startPt = this.nav.findNearestWalkable(z.cx, z.cy, false, p.id, 16);
    const baseIso = worldToIso(startPt.wx * WORLD_SCALE, startPt.wy * WORLD_SCALE);
    for (let r = 0; r <= 6; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const gx = baseIso.gx + dx, gy = baseIso.gy + dy;
          const cells = campCells(gx, gy);
          if (cells.some(([cx, cy]) => this.cellOcc.has(ckey(cx, cy)) || zoneAtIso(this.continent, cx, cy) !== z.id)) continue;
          const lp = isoToLogical(gx + 0.5, gy + 0.5);
          if (this.nav.isTerrainBlocked(lp.lx, lp.ly, false)) continue;
          return { gx, gy };
        }
      }
    }
    return null;
  }

  /** Karma ordu seçim yardımcısı: ön hat (Şövalye+Kılıçlı), okçu ve atlıyı dengeli toplar */
  _botPickBalancedForce(units, desiredCount, minReserve = 4) {
    const avail = units.filter((u) => u.hp > u.maxHp * 0.42);
    const takeN = Math.min(desiredCount, Math.max(0, avail.length - minReserve));
    if (takeN <= 0) return [];
    const byK = { paladin: [], soldier: [], archer: [], knight: [] };
    for (const u of avail) (byK[u.kind] || byK.soldier).push(u);
    const picked = [];
    const order = ['paladin', 'soldier', 'archer', 'knight', 'soldier', 'archer'];
    let idx = 0;
    while (picked.length < takeN && idx < 80) {
      const k = order[idx++ % order.length];
      if (byK[k].length) picked.push(byK[k].shift());
      else {
        const any = ['soldier', 'archer', 'knight', 'paladin'].find((x) => byK[x].length);
        if (!any) break;
        picked.push(byK[any].shift());
      }
    }
    return picked;
  }

  _runBotStep(p, defensiveOnly) {
    const ownedZones = [];
    for (let i = 0; i < this.zoneOwners.length; i++) if (this.zoneOwners[i] === p.id) ownedZones.push(i);
    const ownedSet = new Set(ownedZones);
    const castle = p.structures.find((s) => s.code === 99 && s.hp > 0);
    if (!castle) return;

    const myUnits = [];
    for (const u of this.units.values()) if (u.ownerId === p.id && u.hp > 0) myUnits.push(u);

    // =========================================================================
    // FAZ 0 — AKTİF TOPRAK SAVUNMASI & YARALI BİRLİK ÇEKME (Her zaman 1. öncelik!)
    // =========================================================================
    let intruder = null, intruderScore = -Infinity;
    for (const other of this.units.values()) {
      if (other.hp <= 0 || !this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) continue;
      if (ownedSet.has(other.zoneId)) {
        const dCastle = Math.hypot(other.wx - structLogicalCenter(castle).lx, other.wy - structLogicalCenter(castle).ly);
        const sc = (other.zoneId === p.homeZoneId ? 200 : 100) - dCastle * 0.25;
        if (sc > intruderScore) { intruderScore = sc; intruder = other; }
      }
    }
    if (intruder && myUnits.length > 0) {
      const defenders = myUnits.filter((u) => ownedSet.has(u.zoneId) || !u.moveOrder);
      if (defenders.length > 0) {
        this.handleCommandUnits(p.id, { unitIds: defenders.map((u) => u.id), targetUnitId: intruder.id });
      }
    } else {
      // Savaş yokken dışarıda ağır yaralanan (<%26 can) askerleri Ana Kaleye geri çek
      const wounded = myUnits.filter((u) => !ownedSet.has(u.zoneId) && u.hp < u.maxHp * 0.26 && u.stance !== 'retreat');
      if (wounded.length > 0) {
        this.handleSetStance(p.id, { unitIds: wounded.map((u) => u.id), stance: 'retreat' });
      }
      // Müttefik Savunma Yardımı: kendi toprağımız güvendeyken bir müttefikin ana kalesi/bölgesi kuşatma altındaysa takviye birliği gönder!
      p._botAllyHelpCd = Math.max(0, (p._botAllyHelpCd || 0) - 2.0);
      if (p.allianceId && p._botAllyHelpCd <= 0 && myUnits.length >= 10) {
        let allyEnemy = null;
        for (const other of this.units.values()) {
          if (other.hp <= 0 || !this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) continue;
          const zOwnerId = other.zoneId >= 0 ? this.zoneOwners[other.zoneId] : null;
          const zOwner = zOwnerId ? this.players.get(zOwnerId) : null;
          if (zOwner && zOwner.id !== p.id && zOwner.teamId === p.teamId) {
            allyEnemy = other;
            break;
          }
        }
        if (allyEnemy) {
          const relief = this._botPickBalancedForce(myUnits, Math.min(8, Math.floor(myUnits.length * 0.45)), 5);
          if (relief.length >= 4) {
            p._botAllyHelpCd = 16;
            this.handleCommandUnits(p.id, { unitIds: relief.map((u) => u.id), targetUnitId: allyEnemy.id });
          }
        }
      }
    }

    // =========================================================================
    // FAZ 1 — ANA KALE YÜKSELTME (Lv.1 -> Lv.5: önce mevcut seviyenin kule & ekonomisini doldur!)
    // =========================================================================
    const econList = p.structures.filter((s) => s.code === 13 || s.code === 14 || s.code === 16);
    const econCamps = econList.length;
    const avgEconLv = econCamps ? econList.reduce((a, s) => a + (s.level || 1), 0) / econCamps : 1;
    const towerCount = p.structures.filter((s) => s.code >= 3 && s.code <= 6).length;
    const highTowers = p.structures.filter((s) => s.code >= 4 && s.code <= 6).length;
    const catCount = p.structures.filter((s) => s.code === 6).length;
    const maxZones = BLITZ_CONFIG.maxZonesByCastle[p.castleLvl] || 3;

    // Her Kale kademesinde önce o seviyenin kule/mancınık ve ekonomi gücünü oturt, sonra bir üst Kaleye çık!
    const readyForNextCastle =
      p.castleLvl === 1 ? (econCamps >= 3 && towerCount >= 3)
      : p.castleLvl === 2 ? (towerCount >= 4 && (highTowers >= 2 || avgEconLv >= 1.5))
      : p.castleLvl === 3 ? (towerCount >= 5 && catCount >= 1 && avgEconLv >= 2.0)
      : (towerCount >= 6 && catCount >= 2 && avgEconLv >= 2.5);

    let savingForCastle = false;
    let castleUpgraded = false;
    if (p.castleLvl < 5 && readyForNextCastle) {
      const nextCost = BLITZ_CONFIG.castleUpgradeCost[p.castleLvl + 1];
      if (nextCost) {
        if (p.gold >= nextCost.gold && p.wood >= nextCost.wood) {
          castleUpgraded = !!this.handleUpgradeCastle(p.id).ok;
        } else if (p.gold >= nextCost.gold * 0.90 || ownedZones.length >= maxZones) {
          savingForCastle = true;
        }
      }
    }

    // =========================================================================
    // FAZ 2 — EKONOMİ, ÜRETİM YÜKSELTME & DOKTRİNLİ KIŞLA (return ETMEZ -> FAZ 3 & 5 aç kalmaz!)
    // =========================================================================
    const needUrgentCatapult = p.castleLvl >= 3 && catCount < (p.castleLvl >= 4 ? 3 : 2) && p.gold >= TIERS[6].gold;
    if (!castleUpgraded && !savingForCastle && !needUrgentCatapult) {
      let didEcon = false;

      // 2.0) Sonbahar/Kış Aş Ocağı Koruması: Ordu kış ocağı sınırına yaklaştıysa önce Aşçı Kampı (14) kur!
      if ((this.season === 'winter' || (this.season === 'autumn' && this.seasonProgress > 0.35))
        && (myUnits.length >= (p.winterHearthCap || 8) - 4 || p.food < 45)) {
        for (const zid of ownedZones) {
          const anchor = p.structures.find((s) => s.zoneId === zid && (s.code === 99 || s.code === 17)) || castle;
          const cnt = p.structures.filter((s) => s.zoneId === zid && s.code === 14).length;
          if (cnt < 2 && this._botBuildCampInZone(p, zid, 14, anchor)) { didEcon = true; break; }
        }
      }

      // 2A) Ana Bölge çekirdek üretim: Oduncu(16), Aşçı(14), Maden(13) + Doktrine özgü 2 kışla!
      const doc = BOT_DOCTRINES[p.doctrine] || BOT_DOCTRINES.balanced;
      const docBarracks = doc.barracksOrder || [12, 11];
      if (!didEcon) {
        const homeBuildPlan = [16, 14, 13, docBarracks[0], docBarracks[1]];
        for (const code of homeBuildPlan) {
          if (isBarracks(code)) {
            const totB = p.structures.filter((s) => s.zoneId === p.homeZoneId && isBarracks(s.code)).length;
            if (totB < MAX_BARRACKS_PER_ZONE) {
              if (this._botBuildCampInZone(p, p.homeZoneId, code, castle)) { didEcon = true; break; }
            }
          } else if (!p.structures.some((s) => s.zoneId === p.homeZoneId && s.code === code)) {
            if (this._botBuildCampInZone(p, p.homeZoneId, code, castle)) { didEcon = true; break; }
          }
        }
      }

      // 2B) Feth edilen ek bölgelerde biyom bonusuna uygun kamplar (+%30 verim) + bölge başı maks 2 kışla!
      if (!didEcon) {
        for (const zid of ownedZones) {
          if (zid === p.homeZoneId) continue;
          const z = this.continent.zones[zid];
          const anchor = p.structures.find((s) => s.zoneId === zid && (s.code === 17 || s.code === 99)) || castle;
          const prio = z.biome === 'mine' ? [13, 13, docBarracks[0]]
            : z.biome === 'forest' ? [16, 16, docBarracks[0]]
            : (z.biome === 'fertile' || z.biome === 'lake_fish') ? [14, 14, docBarracks[0]]
            : [16, 13, docBarracks[0]];
          for (const code of prio) {
            const cnt = p.structures.filter((s) => s.zoneId === zid && s.code === code).length;
            const want = prio.filter((x) => x === code).length;
            if (cnt < want && this._botBuildCampInZone(p, zid, code, anchor)) { didEcon = true; break; }
          }
          if (didEcon) break;
        }
      }

      // 2C) Kışla, Ekonomi Binaları ve Karakol Geliştirme (Sv.1 -> Sv.5 · Kale+1 tavanlı!)
      // Öncelik: Oduncu (16) -> Maden (13) -> Aşçı (14) -> Kışla/Karakol (odun darboğazını kır!)
      if (!didEcon && (towerCount >= 2 || (p.gold >= 95 && p.wood >= 95))) {
        const targetSubLv = getMaxSideBuildingLevel(p.castleLvl);
        const upgPriority = (code) => (code === 16 ? 0 : code === 13 ? 1 : code === 14 ? 2 : 3);
        const upgCand = p.structures
          .filter((s) => (isBarracks(s.code) || s.code === 13 || s.code === 14 || s.code === 16 || s.code === 17) && (s.level || 1) < targetSubLv)
          .sort((a, b) => (a.level || 1) - (b.level || 1) || upgPriority(a.code) - upgPriority(b.code))[0];
        if (upgCand) {
          const spec = getStructureUpgradeSpec(upgCand, p.castleLvl);
          if (spec && !spec.lockedByCastle && p.gold >= spec.gold && p.wood >= spec.wood && p.food >= spec.food) {
            if (this.handleUpgradeCell(p.id, { gx: upgCand.gx, gy: upgCand.gy }).ok) didEcon = true;
          }
        }
      }

      // 2D) Ana bölgede 2. dalga ekonomi kampları (2x Oduncu, 2x Maden, 2x Aşçı)
      if (!didEcon && this.elapsed > 40 && towerCount >= 2) {
        for (const code of [16, 13, 14]) {
          const cnt = p.structures.filter((s) => s.zoneId === p.homeZoneId && s.code === code).length;
          if (cnt < 2 && p.gold >= 45 && p.wood >= 45) {
            if (this._botBuildCampInZone(p, p.homeZoneId, code, castle)) { didEcon = true; break; }
          }
        }
      }

      // 2E) İzci Kulesi (15) yükseltmesi
      if (!didEcon) {
        const scout = p.structures.find((s) => s.code === 15 && s.level < Math.min(5, p.castleLvl + 1));
        if (scout && p.gold >= 100 && p.wood >= 95 && this.elapsed > 90) {
          this.handleUpgradeCell(p.id, { gx: scout.gx, gy: scout.gy });
        }
      }
    }

    // =========================================================================
    // FAZ 3 — KALE & KARAKOL TAHKİMATI (Her tick çalışır! Okçu/Ateş/Çifte Kule + Mancınık + Sur)
    // =========================================================================
    if (!savingForCastle || towerCount < 3) {
      let fortified = this._botFortifyAnchor(p, castle, true);
      if (!fortified) {
        for (const st of p.structures) {
          if (st.code === 17 && st.hp > 0) {
            if (this._botFortifyAnchor(p, st, false)) { fortified = true; break; }
          }
        }
      }
      // Kaynak çok bolsa aynı tick'te 1 ek kule/yükseltme daha bas (yüksek geliri hızla savunmaya çevir!)
      if (fortified && p.gold >= 120 && p.wood >= 120) {
        this._botFortifyAnchor(p, castle, true);
      }
    }

    if (defensiveOnly) return;

    // =========================================================================
    // FAZ 4 — KURT İNİ TEMİZLEME & BÖLGE GENİŞLEMESİ (Sınır Karakolu 17)
    // =========================================================================
    const borderNeutrals = new Map();
    for (const zid of ownedZones) {
      const z = this.continent.zones[zid];
      for (const nid of z.neighbors || []) {
        if (this.zoneOwners[nid] !== null || borderNeutrals.has(nid)) continue;
        const nz = this.continent.zones[nid];
        if (!nz || (nz.isSpawn && this.elapsed < this.cfg.peaceDur)) continue;
        const hasDen = this.wolfDens.some((d) => d.zoneId === nid && !d.destroyed);
        const hasWild = [...this.units.values()].some((u) => u.ownerId === 'wild' && u.zoneId === nid && u.hp > 0);
        const bioVal = nz.biome === 'rune' ? 44 : nz.biome === 'mine' ? 36 : nz.biome === 'forest' ? 30 : (nz.biome === 'fertile' || nz.biome === 'lake_fish') ? 28 : 22;
        const score = bioVal + ((!hasDen && !hasWild) ? 35 : 0);
        borderNeutrals.set(nid, { z: nz, hasDen, hasWild, score });
      }
    }
    const neutralCands = [...borderNeutrals.values()].sort((a, b) => b.score - a.score);

    // 4A) Temiz komşu bölge varsa hemen Sınır Karakolu (17) dik (Yemek + Odun)!
    const existingOutposts = p.structures.filter((s) => s.code === 17 && s.hp > 0).length;
    const opCost = getOutpostBuildCost(existingOutposts);
    if (p.food >= opCost.food && p.wood >= opCost.wood) {
      const ready = neutralCands.find((c) => !c.hasDen && !c.hasWild);
      if (ready) {
        const spot = this._botFindOutpostSpot(p, ready.z);
        if (spot) this.handleBuildCamp(p.id, { code: 17, gx: spot.gx, gy: spot.gy });
      }
    }

    // 4B) Komşuda Kurt İni / Yabani Kurt varsa karma temizleme birliği gönder!
    p._botExpCd = Math.max(0, (p._botExpCd ?? 6) - 2.0);
    if (!intruder && p._botExpCd <= 0 && this.elapsed >= 12 && myUnits.length >= 6) {
      const denTarget = neutralCands.find((c) => c.hasDen || c.hasWild);
      if (denTarget) {
        const strike = this._botPickBalancedForce(myUnits, Math.min(10, myUnits.length - 3), 3);
        if (strike.length >= 4) {
          p._botExpCd = 12 + Math.random() * 6;
          const activeDen = this.wolfDens.find((d) => d.zoneId === denTarget.z.id && !d.destroyed);
          if (activeDen) {
            this.handleCommandUnits(p.id, { unitIds: strike.map((u) => u.id), targetDenZoneId: activeDen.zoneId });
          } else {
            this.handleCommandUnits(p.id, { unitIds: strike.map((u) => u.id), wx: denTarget.z.cx, wy: denTarget.z.cy });
          }
          return;
        }
      }
    }

    // =========================================================================
    // FAZ 5 — BARIŞ SONRASI KOORDİNELİ KARMA ORDU TAARRUZU (Post-Peace Warfare)
    // =========================================================================
    const raidStep = myUnits.length >= 28 ? 3.2 : 2.0;
    p._botRaidCd = Math.max(0, (p._botRaidCd ?? 10) - raidStep);
    if (!intruder && this.elapsed >= this.cfg.peaceDur && p._botRaidCd <= 0 && myUnits.length >= 9) {
      // Komşu düşman bölgelerini veya zayıf rakipleri tara
      let bestTarget = null, bestVal = -Infinity;
      for (const zid of ownedZones) {
        const z = this.continent.zones[zid];
        for (const nid of z.neighbors || []) {
          const nOwnerId = this.zoneOwners[nid];
          if (!nOwnerId || nOwnerId === p.id) continue;
          const nOwner = this.players.get(nOwnerId);
          if (!nOwner || nOwner.eliminatedAt || !this._isHostile(p.id, p.teamId, nOwner.id, nOwner.teamId)) continue;
          const nz = this.continent.zones[nid];
          // Karakol, kaynak kampı veya savunma kulesi olan sınır bölgeleri yüksek öncelikli!
          const enemyStruct = nOwner.structures.find((s) => s.zoneId === nid && s.hp > 0 && (s.code === 17 || isCamp(s.code)))
            || nOwner.structures.find((s) => s.zoneId === nid && s.hp > 0);
          const val = (nOwner.army < myUnits.length ? 55 : 22) + (nid !== nOwner.homeZoneId ? 35 : 15) - nOwner.castleLvl * 5;
          if (val > bestVal) {
            bestVal = val;
            bestTarget = enemyStruct ? { structId: enemyStruct.id } : { wx: nz.cx, wy: nz.cy };
          }
        }
      }
      // Henüz sınır komşusu düşman yoksa en yakın rakibin sınır bölgesine / kalesine ilerle
      if (!bestTarget && myUnits.length >= 13) {
        let minD = Infinity;
        for (const other of this.players.values()) {
          if (other.eliminatedAt || !this._isHostile(p.id, p.teamId, other.id, other.teamId)) continue;
          const oz = this.continent.zones[other.homeZoneId];
          const d = Math.hypot(oz.cx - structLogicalCenter(castle).lx, oz.cy - structLogicalCenter(castle).ly);
          if (d < minD) { minD = d; bestTarget = { wx: oz.cx, wy: oz.cy }; }
        }
      }

      if (bestTarget) {
        const assault = this._botPickBalancedForce(myUnits, Math.min(22, myUnits.length - 4), 4);
        if (assault.length >= 6) {
          p._botRaidCd = 12 + Math.random() * 8;
          const ids = assault.map((u) => u.id);
          if (bestTarget.structId) {
            this.handleCommandUnits(p.id, { unitIds: ids, targetStructId: bestTarget.structId });
          } else {
            this.handleCommandUnits(p.id, { unitIds: ids, wx: bestTarget.wx, wy: bestTarget.wy });
          }
        }
      }
    }
  }

  /** Sıraya göre ödül: en iyi üç sıra ayrı değerlidir, kimse eski taban ödülün (12 kupa) altına düşmez */
  _rewardForRank(rank, n) {
    if (rank === 1) return { trophyDelta: 30, goldDelta: 150, chestRarity: 'gold' };
    if (rank === 2 && n >= 3) return { trophyDelta: 22, goldDelta: 110, chestRarity: 'silver' };
    if (rank === 3 && n >= 5) return { trophyDelta: 17, goldDelta: 85, chestRarity: 'silver' };
    return { trophyDelta: 12, goldDelta: 60, chestRarity: 'wood' };
  }

  _finishMatch() {
    for (const p of this.players.values()) {
      Heroes.releaseHero(this, p);
      if (!p.eliminatedAt) this._recalcPlayerStats(p);
    }
    this.status = 'ended';
    Heroes.clearSkills(this);                 // yarıda kalan hazırlık ve sancak
    clearTimeout(this._timer);
    const standings = [...this.players.values()].map((p) => ({
      id: p.id, nickname: p.nickname, color: p.color, isBot: p.isBot,
      score: p.score, zones: this.zoneOwners.filter((o) => o === p.id).length, title: p.cosmetics?.title || null,
    })).sort((a, b) => b.score - a.score);
    const summary = this.stats.summary(this, standings);
    const rewardsByPlayer = {};
    for (let i = 0; i < standings.length; i++) {
      const p = this.players.get(standings[i].id);
      if (!p || p.isBot || p.rewardClaimed) continue;
      const rw = this._rewardForRank(i + 1, standings.length);
      try { this.dbStore.applyQuestStats?.(p.token, { ...this.stats.of(p.id), matches: 1, top3: i < 3 ? 1 : 0 }); } catch (e) { console.error('[blitz] görev', e); }
      this.dbStore.claimMatchReward({ matchId: this.id, token: p.token, rank: i + 1, ...rw });
      p.rewardClaimed = true;
      rewardsByPlayer[p.id] = { rank: i + 1, ...rw };      // herkese gider: profil ve jeton (giriş anahtarı) konmaz
    }
    this.io.to(this.roomName).emit('continent:ended', { continentId: this.id, standings, rewardsByPlayer, summary, lobbyId: this.lobbyId });
    try { this.onEnded?.(this); } catch (e) { console.error('[blitz] onEnded', e); }
  }

  /**
   * Lobi yer seçimi bitince TÜM krallıkları aynı anda kurar; saat sıfırdan başlar (herkes eşit).
   * assignments: [{ token, nickname, color, slotIndex }]
   */
  startFromLobby(assignments) {
    if (this.status !== 'deploy') return { error: 'Kıta yer seçimi durumunda değil.' };
    const created = [];
    for (const a of assignments) {
      const idx = Number(a.slotIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= this.maxSlots || this.slots[idx] !== null) continue;
      const existing = this.tokenToPlayerId.get(a.token);
      if (existing && this.players.has(existing)) continue;
      const p = this._createPlayerEntity({
        id: this._yeniOyuncuId(), token: a.token, nickname: a.nickname,
        color: a.color, isBot: false, slotIndex: idx,
      });
      p.connected = false; p.socketId = null; // socket'ler lobi tarafından attachSocket ile bağlanır
      created.push(p);
    }
    this.status = 'running';
    this.elapsed = 0;
    if (this.cfg.botFill) this._fillRemainingWithBots();
    else this.botsSpawned = true;
    this.hasBurst = true;
    return { ok: true, players: created };
  }

  /** _pickAutoSlot'un yan etkisiz hali: verilen rezervasyonlara (slotIndex -> doluysa truthy) göre rakiplere en uzak boş kıyı */
  pickFarthestFreeSlot(picks) {
    const free = [];
    const taken = [];
    for (let i = 0; i < this.maxSlots; i++) {
      if (picks[i] || this.slots[i] !== null) taken.push(this.continent.spawnZoneIds[i]);
      else free.push(i);
    }
    if (!free.length) return -1;
    if (!taken.length) return free[Math.floor(Math.random() * free.length)];
    let best = free[0];
    let bestD = -1;
    for (const s of free) {
      const sz = this.continent.spawnZoneIds[s];
      let minD = Infinity;
      for (const oz of taken) minD = Math.min(minD, distanceKm(this.continent, sz, oz));
      if (minD > bestD) { bestD = minD; best = s; }
    }
    return best;
  }

  /** Maçtan bilinçli ayrılma: krallık yok olmaz, bot (graceAi) yönetir; aynı token ile dönülebilir */
  handleLeave(playerId) {
    const p = this.players.get(playerId);
    if (!p || p.isBot || this.status === 'ended') return;
    Heroes.releaseHero(this, p);
    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = Date.now();
    p.graceAiActive = true;
    p.leftByChoice = true;
  }

  destroy() {
    clearTimeout(this._timer);
    this._timer = null;
    this.status = 'ended';
    this.units.clear();
    this.players.clear();
    this.tokenToPlayerId.clear();
    this.cellOcc.clear();
    this.pendingEvents.length = 0;
  }
}

// Yayın katmanı (oyuncu özeti, birlik/in dizileri, başlangıç yükü, tik yayını) ayrı dosyadadır
require('./snapshot').install(BlitzContinent.prototype, {
  BANNER_COST, BARRACKS_UPGRADES, BLITZ_CONFIG, CAMPS, ECONOMY_CONFIG, Heroes, MAX_ALLIANCE_MEMBERS, MAX_BARRACKS_PER_ZONE,
  MECHANICS_CONFIG, TIERS, TRAP_CONFIG, UNIT_STATS, UPGRADE_DUR, getStorageCap, structExclRadius,
});

class BlitzManager {
  constructor(io, dbStore) {
    this.io = io;
    this.dbStore = dbStore;
    this.continents = new Map();
    this.byInvite = new Map();
  }

  createContinent({ league = 1, seed = null, lobbyId = null, opts = {}, onEnded = null, players = 8, map = null } = {}) {
    const id = `c_${crypto.randomBytes(4).toString('hex')}`;
    const layout = getLayout(players);
    const finalSeed = seed ?? map?.seed ?? layout.seed; // 8 kişilik: 254052 (değişmedi)
    let inviteCode = makeInviteCode();
    while (this.byInvite.has(inviteCode)) inviteCode = makeInviteCode();
    const c = new BlitzContinent({
      id, seed: finalSeed, inviteCode, league, io: this.io, dbStore: this.dbStore, lobbyId, opts, players: layout.players,
      mapId: map?.id ?? null, stil: map?.stil ?? 'klasik',
      onEnded: (cc) => { try { onEnded?.(cc); } finally { this._scheduleDispose(cc); } },
    });
    this.continents.set(id, c);
    this.byInvite.set(inviteCode, id);
    return c;
  }

  /** Biten kıtayı bellekten tamamen kaldırır (timer + Map'ler). Lobiye bağlı kıtalar lobi tarafından da erken silinebilir. */
  disposeContinent(c) {
    if (!c) return;
    clearTimeout(c._disposeTimer);
    c.destroy();
    if (this.continents.get(c.id) === c) this.continents.delete(c.id);
    if (this.byInvite.get(c.inviteCode) === c.id) this.byInvite.delete(c.inviteCode);
  }

  _scheduleDispose(c) {
    // Sonuç ekranındaki oyuncular için 10 dk tutulur, sonra sızıntı olmasın diye silinir
    clearTimeout(c._disposeTimer);
    c._disposeTimer = setTimeout(() => this.disposeContinent(c), 10 * 60_000);
    c._disposeTimer.unref?.();
  }

  findActiveMatchForToken(token) {
    for (const c of this.continents.values()) {
      if (c.status === 'ended') continue;
      const pid = c.tokenToPlayerId.get(token);
      if (pid) {
        const p = c.players.get(pid);
        if (p && !p.eliminatedAt && !p.leftByChoice) return { continent: c, player: p };
      }
    }
    return null;
  }

  /** Ana ekran arka planı için tek, hiç ilerlemeyen vitrin kıtası (kimse katılamaz) */
  getShowcase() {
    if (this._showcase && this.continents.get(this._showcase.id) === this._showcase) return this._showcase;
    const c = this.createContinent({ lobbyId: '__showcase' });
    c.status = 'deploy';
    clearTimeout(c._timer);
    this._showcase = c;
    return c;
  }

}

module.exports = {
  BlitzManager, BlitzContinent, SpatialGrid, computeTacticalSlots, computeMarchSlots, FORM_ISO_Y,
  BLITZ_CONFIG, TIERS, CAMPS, BARRACKS_UPGRADES, MAX_BARRACKS_PER_ZONE, BOT_DOCTRINES,
  UNIT_STATS, spentTier, isoToWorld, worldToIso, isoToLogical, structExclRadius, zoneAtLogical,
};
