// Kule İttifakı — Sürekli Çok Oyunculu Voronoi Kıta Sunucu Motoru
// • Gerçek bireysel birlik simülasyonu: Kılıçlı, Okçu (uzaktan ok), Atlı (en hızlı), Ağır Şövalye (dayanıklı, bir tık yavaş), Yabani Kurt!
// • Bina bazlı gerçek asker üretimi: Ana Kale (Kılıçlı + Şövalye), Atlı Kışlası (Atlı), Okçu Kampı (Okçu)
// • Boş/tarafsız arazilerde devriye gezen Yabani Kurt sürüleri — giren her askere (dost/düşman) karşılıklı saldırı!
// • RTS kutu seçim / bölük komuta desteği (continent:commandUnits, continent:stopUnits, continent:assignSquad)
// • Savunma kuleleri, ok/ateş/mancınık atışları, yapı yıkımı ve bölge fethi

const crypto = require('crypto');
const { generateContinent, distanceKm } = require('./worldgen');
const { KINGDOM_COLORS } = require('./db');

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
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
function zoneAtLogical(continent, lx, ly) {
  const zones = continent.zones;
  let b0 = -1, d0 = Infinity, b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const d2cur = (lx - z.cx) ** 2 + (ly - z.cy) ** 2;
    if (d2cur < d0) { b2 = b1; d2 = d1; b1 = b0; d1 = d0; b0 = i; d0 = d2cur; }
    else if (d2cur < d1) { b2 = b1; d2 = d1; b1 = i; d1 = d2cur; }
    else if (d2cur < d2) { b2 = i; d2 = d2cur; }
  }
  for (const id of [b0, b1, b2]) if (id >= 0 && pointInPoly(lx, ly, zones[id].poly)) return id;
  return -1;
}
function zoneAtIso(continent, gx, gy) {
  const { lx, ly } = isoToLogical(gx, gy);
  return zoneAtLogical(continent, lx, ly);
}

// 1v1 ile birebir kademeli savunma bedelleri (Altın + Odun)
const TIERS = [
  null,
  { name: 'wood',     label: 'Ahşap Duvar',  gold: 2,  wood: 4,  hp: 180 },
  { name: 'stone',    label: 'Taş Duvar',    gold: 4,  wood: 4,  hp: 460 },
  { name: 'archer',   label: 'Okçu Kulesi',  gold: 8,  wood: 6,  hp: 460, range: 155, dmg: 16, cd: 1.00, proj: 'arrow' },
  { name: 'fire',     label: 'Ateş Kulesi',  gold: 10, wood: 8,  hp: 520, range: 160, dmg: 22, cd: 1.05, proj: 'fire' },
  { name: 'double',   label: 'Çifte Kule',   gold: 14, wood: 10, hp: 660, range: 168, dmg: 26, cd: 0.72, proj: 'arrow' },
  { name: 'catapult', label: 'Mancınık',     gold: 18, wood: 14, hp: 780, range: 198, dmg: 36, cd: 2.00, proj: 'rock', splash: 32 },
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
    }
    return { gold, wood };
  }
  return spentTier(st.code);
}
function calcStructRefund(st) {
  const sp = calcStructSpent(st);
  return { gold: Math.floor(sp.gold * 0.5), wood: Math.floor(sp.wood * 0.5) };
}

// 2×2 Kamplar (kod >= 11)
const CAMPS = {
  11: { kind: 'knight',  label: 'Atlı Kışlası',   role: 'Atlı üretir',    gold: 36, wood: 30, hp: 700, armyCap: 8,  trainKind: 'knight', trainSec: 5.4, maxPerZone: 2 },
  12: { kind: 'archer',  label: 'Okçu Kampı',     role: 'Okçu üretir',    gold: 28, wood: 26, hp: 550, armyCap: 6,  trainKind: 'archer', trainSec: 4.6, maxPerZone: 2 },
  13: { kind: 'mine',    label: 'Maden Ocağı',    role: '+Altın üretir',  gold: 16, wood: 22, hp: 500, rateGold: 3.6, maxPerZone: 2 },
  14: { kind: 'cook',    label: 'Aşçı Kampı',     role: '+Yemek & hız',   gold: 16, wood: 18, hp: 500, rateFood: 4.2, maxPerZone: 2 },
  15: { kind: 'scout',   label: 'İzci Kulesi',    role: 'Görüş menzili',  gold: 28, wood: 24, hp: 480, maxLevel: 5,  maxPerZone: 2 },
  16: { kind: 'lumber',  label: 'Oduncu Kampı',   role: '+Odun üretir',   gold: 18, wood: 12, hp: 480, rateWood: 3.6, maxPerZone: 2 },
  17: { kind: 'outpost', label: 'Sınır Karakolu', role: 'Bölge fetheder', gold: 50, wood: 55, hp: 680, maxPerZone: 1 },
};
const isCamp = (code) => code >= 11;
const campCells = (gx, gy) => [[gx, gy], [gx + 1, gy], [gx, gy + 1], [gx + 1, gy + 1]];
const ckey = (gx, gy) => `${gx},${gy}`;

// Her birlik türüne özgü hız, menzil, can, hasar ve savaş rolü (mantıksal dünya birimi/sn)
// • Atlı (knight)  : EN HIZLI (94) — hızlı akın & kuşatma
// • Kurt (wolf)    : Hızlı vahşi avcı (78) — boş arazilerde sürü halinde devriye & saldırı
// • Okçu (archer)  : Çevik (62) + UZAKTAN VURUŞ (menzil 150) — ok fırlatır
// • Kılıçlı (soldier): Dengeli kılıç-kalkan piyadesi (55)
// • Şövalye (paladin): Ağır zırhlı, bir tık daha yavaş (44) ama en yüksek can ve vuruş gücü!
const UNIT_STATS = {
  knight:  { label: 'Atlı',    speed: 94, range: 25,  aggro: 132, hp: 165, dmg: 19, atkCd: 0.85, food: 3, ranged: false },
  archer:  { label: 'Okçu',    speed: 62, range: 150, aggro: 175, hp: 92,  dmg: 15, atkCd: 0.98, food: 2, ranged: true  },
  soldier: { label: 'Kılıçlı', speed: 55, range: 22,  aggro: 122, hp: 150, dmg: 14, atkCd: 0.88, food: 1, ranged: false },
  paladin: { label: 'Şövalye', speed: 44, range: 24,  aggro: 122, hp: 260, dmg: 26, atkCd: 1.05, food: 3, ranged: false },
  wolf:    { label: 'Kurt',    speed: 78, range: 22,  aggro: 138, hp: 120, dmg: 15, atkCd: 0.85, food: 0, ranged: false },
};
const KIND_ORDER = { paladin: 0, soldier: 1, knight: 2, archer: 3 };

const BLITZ_CONFIG = {
  tickMs: 100,
  calmBroadcastTicks: 3,
  combatBroadcastTicks: 1,
  matchDur: 720,
  seasonDur: 180,
  peaceDur: 60,
  botFillDelay: 5,
  graceAiSec: 90,
  timeScale: Math.max(0.5, Number(process.env.TIME_SCALE) || 1),
  startGold: 300,
  startFood: 80,
  startWood: 260,
  maxZonesByCastle: [0, 2, 4, 6, 9, 12],
  armyCapByCastle: [0, 24, 34, 48, 62, 80],
  regimentsByCastle: [0, 2, 2, 3, 3, 4],
  castleUpgradeCost: [
    null, null,
    { gold: 120, wood: 140, dur: 15 },
    { gold: 240, wood: 260, dur: 25 },
    { gold: 420, wood: 440, dur: 35 },
    { gold: 680, wood: 700, dur: 45 },
  ],
  scoutRangeKm: [0, 3, 6, 10, 14, 99],
  tiers: TIERS,
  camps: CAMPS,
  unitStats: UNIT_STATS,
};

const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
function makeInviteCode() {
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

class BlitzContinent {
  constructor({ id, seed, inviteCode, league = 1, timeScale = BLITZ_CONFIG.timeScale, io, dbStore, onArchive }) {
    this.id = id;
    this.seed = seed;
    this.inviteCode = inviteCode;
    this.league = league;
    this.timeScale = timeScale;
    this.io = io;
    this.dbStore = dbStore;
    this.onArchive = onArchive;

    this.continent = generateContinent(seed);
    this.roomName = `continent:${id}`;

    this.slots = new Array(8).fill(null);
    this.zoneOwners = new Array(this.continent.zones.length).fill(null);
    this.contestedZones = new Set();

    // Tüm kıta boyunca dolu izometrik hücre haritası: 'gx,gy' -> { ownerId, anchorKey, code, structId }
    this.cellOcc = new Map();

    this.players = new Map();
    this.tokenToPlayerId = new Map();
    this.units = new Map();       // unitId -> Unit
    this.wolfDens = [];           // [{ zoneId, denWx, denWy, maxWolves, respawnTimer, howlCd }]
    this.pendingEvents = [];      // stemciye gönderilecek efekt/savaş olayları

    this.nextStructId = 1;
    this.nextUnitId = 1;

    this.status = 'open';
    this.elapsed = 0;
    this.botsSpawned = false;
    this.tickCount = 0;
    this.hasBurst = false;
    this.season = 'spring';
    this.seasonProgress = 0;
    this.stormRing = 0;
    this.lakesFrozen = false;
    this.leaderId = null;

    this._initWolfDens();
    this._timer = setInterval(() => this._tick(), BLITZ_CONFIG.tickMs);
  }

  _pushEvent(ev) {
    if (this.pendingEvents.length < 72) this.pendingEvents.push(ev);
  }

  _isHostile(ownerA, teamA, ownerB, teamB) {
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
      if (chosen.size >= 11) break;
      chosen.add(z.id);
    }

    for (const zid of chosen) {
      const z = zones[zid];
      const maxWolves = z.ring === 'core' || z.biome === 'goblin' ? 4 : 3;
      const den = {
        zoneId: zid,
        denWx: z.cx,
        denWy: z.cy,
        maxWolves,
        respawnTimer: 0,
        howlCd: 0,
      };
      this.wolfDens.push(den);
      this._spawnWolfPack(den);
    }
  }

  _spawnWolfPack(den) {
    for (let i = 0; i < den.maxWolves; i++) {
      const ang = (i / den.maxWolves) * Math.PI * 2 + (den.zoneId * 0.7);
      const rad = 22 + (i % 2) * 14;
      let wx = den.denWx + Math.cos(ang) * rad;
      let wy = den.denWy + Math.sin(ang) * rad * 0.8;
      if (zoneAtLogical(this.continent, wx, wy) !== den.zoneId) {
        wx = den.denWx;
        wy = den.denWy;
      }
      this._createUnit({
        ownerId: 'wild',
        teamId: 'wild',
        kind: 'wolf',
        wx,
        wy,
        denZoneId: den.zoneId,
        denWx: den.denWx,
        denWy: den.denWy,
      });
    }
  }

  _createUnit({ ownerId, teamId, kind, wx, wy, squad = 0, denZoneId = null, denWx = 0, denWy = 0 }) {
    const st = UNIT_STATS[kind] || UNIT_STATS.soldier;
    const zid = zoneAtLogical(this.continent, wx, wy);
    const u = {
      id: this.nextUnitId++,
      ownerId,
      teamId,
      kind,
      wx,
      wy,
      targetWx: wx,
      targetWy: wy,
      moveOrder: false,
      attackMove: true,
      targetUnitId: null,
      targetStructId: null,
      squad,
      hp: st.hp,
      maxHp: st.hp,
      atkTimer: Math.random() * 0.25,
      hurtUntil: 0,
      state: 'idle',
      fx: 0,
      fy: 1,
      zoneId: zid,
      denZoneId,
      denWx,
      denWy,
      patrolTimer: 1.5 + Math.random() * 3.5,
      alerted: false,
    };
    this.units.set(u.id, u);
    return u;
  }

  _countPlayerUnits(playerId) {
    let n = 0;
    for (const u of this.units.values()) if (u.ownerId === playerId) n++;
    return n;
  }

  _pickSpawnPoint(gx, gy, radiusIso = 2.4, zoneId = -1) {
    // Binanın önünde çakışmayan temiz bir doğma noktası bul
    for (let attempt = 0; attempt < 16; attempt++) {
      const ang = Math.PI * 0.22 + attempt * 0.62;
      const r = radiusIso + Math.floor(attempt / 6) * 0.9;
      const sx = gx + Math.cos(ang) * r;
      const sy = gy + Math.sin(ang) * r;
      const { lx, ly } = isoToLogical(sx, sy);
      const z = zoneAtLogical(this.continent, lx, ly);
      if (z < 0) continue;
      if (zoneId >= 0 && z !== zoneId && attempt < 10) continue;
      let crowded = false;
      for (const u of this.units.values()) {
        if ((u.wx - lx) ** 2 + (u.wy - ly) ** 2 < 14 * 14) { crowded = true; break; }
      }
      if (!crowded) return { wx: lx, wy: ly };
    }
    const { lx, ly } = isoToLogical(gx + 0.5, gy + radiusIso);
    return { wx: lx, wy: ly };
  }

  canAcceptNewPlayer() {
    if (this.status === 'ended') return false;
    if (this.elapsed >= BLITZ_CONFIG.peaceDur) return false;
    return this.slots.some((s) => {
      if (s === null) return true;
      const p = this.players.get(s);
      return p && p.isBot;
    });
  }

  hasEmptySlot() {
    return this.slots.some((s) => s === null);
  }

  _pickUniqueColor(preferred) {
    const used = new Set([...this.players.values()].map((p) => p.color));
    if (preferred && !used.has(preferred)) return preferred;
    for (const c of KINGDOM_COLORS) if (!used.has(c)) return c;
    return KINGDOM_COLORS[this.players.size % KINGDOM_COLORS.length];
  }

  _occupyCastleFootprint(ownerId, cgx, cgy, structId) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        this.cellOcc.set(ckey(cgx + dx, cgy + dy), { ownerId, anchorKey: ckey(cgx, cgy), code: 99, structId });
      }
    }
  }

  _occupyStruct(st, ownerId) {
    const ak = ckey(st.gx, st.gy);
    if (st.code === 99) {
      this._occupyCastleFootprint(ownerId, st.gx, st.gy, st.id);
    } else if (isCamp(st.code)) {
      for (const [cx, cy] of campCells(st.gx, st.gy)) {
        this.cellOcc.set(ckey(cx, cy), { ownerId, anchorKey: ak, code: st.code, structId: st.id });
      }
    } else {
      this.cellOcc.set(ak, { ownerId, anchorKey: ak, code: st.code, structId: st.id });
    }
  }

  _freeStruct(st) {
    if (st.code === 99) {
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) this.cellOcc.delete(ckey(st.gx + dx, st.gy + dy));
    } else if (isCamp(st.code)) {
      for (const [cx, cy] of campCells(st.gx, st.gy)) this.cellOcc.delete(ckey(cx, cy));
    } else {
      this.cellOcc.delete(ckey(st.gx, st.gy));
    }
  }

  _removePlayerEntity(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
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

    const castleSt = {
      id: this.nextStructId++,
      zoneId,
      gx: centerIso.gx,
      gy: centerIso.gy,
      code: 99,
      kind: 'castle',
      level: 1,
      hp: 1500,
      maxHp: 1500,
      _trainAcc: 0.4,
      _eliteAcc: 0.25,
      _atkTimer: 0,
    };

    const p = {
      id, token, nickname,
      color: this._pickUniqueColor(color),
      isBot: !!isBot,
      slotIndex,
      homeZoneId: zoneId,
      castleGx: centerIso.gx,
      castleGy: centerIso.gy,
      teamId: teamId || id,
      castleLvl: 1,
      castleUpgradingUntil: 0,
      gold: BLITZ_CONFIG.startGold,
      food: BLITZ_CONFIG.startFood,
      wood: BLITZ_CONFIG.startWood,
      army: 0,
      armyCap: BLITZ_CONFIG.armyCapByCastle[1],
      scoutLvl: 1,
      score: 100,
      structures: [castleSt],
      socketId: null,
      connected: !isBot,
      disconnectedAt: null,
      graceAiActive: false,
      eliminatedAt: null,
      rewardClaimed: false,
      _botNextAct: 4 + Math.random() * 5,
      _botRaidCd: 18 + Math.random() * 14,
    };

    this.slots[slotIndex] = id;
    this.zoneOwners[zoneId] = id;
    this._occupyStruct(castleSt, id);

    // Başlangıç taş duvarları
    const starterWalls = [
      [centerIso.gx - 3, centerIso.gy - 1, 2],
      [centerIso.gx - 3, centerIso.gy, 2],
      [centerIso.gx + 3, centerIso.gy - 1, 2],
      [centerIso.gx + 3, centerIso.gy, 2],
    ];
    for (const [wgx, wgy, tier] of starterWalls) {
      if (!this.cellOcc.has(ckey(wgx, wgy)) && zoneAtIso(this.continent, wgx, wgy) === zoneId) {
        const wst = {
          id: this.nextStructId++, zoneId, gx: wgx, gy: wgy, code: tier, kind: TIERS[tier].name,
          level: 1, hp: TIERS[tier].hp, maxHp: TIERS[tier].hp, _atkTimer: 0,
        };
        p.structures.push(wst);
        this._occupyStruct(wst, id);
      }
    }

    // Başlangıç İzci Kulesi (2×2)
    const scGx = centerIso.gx + 2, scGy = centerIso.gy - 4;
    if (campCells(scGx, scGy).every(([cx, cy]) => !this.cellOcc.has(ckey(cx, cy)) && zoneAtIso(this.continent, cx, cy) === zoneId)) {
      const sst = { id: this.nextStructId++, zoneId, gx: scGx, gy: scGy, code: 15, kind: 'scout', level: 1, hp: 480, maxHp: 480, _atkTimer: 0 };
      p.structures.push(sst);
      this._occupyStruct(sst, id);
    }

    // Başlangıç birlikleri: bölük düzeninde 4 Kılıçlı + 2 Okçu + 2 Atlı + 1 Ağır Şövalye!
    const starterRoster = [
      { kind: 'soldier', dx: -32, dy: 44, sq: 1 },
      { kind: 'soldier', dx: -14, dy: 48, sq: 1 },
      { kind: 'soldier', dx: 14,  dy: 48, sq: 1 },
      { kind: 'soldier', dx: 32,  dy: 44, sq: 1 },
      { kind: 'paladin', dx: 0,   dy: 36, sq: 1 },
      { kind: 'archer',  dx: -24, dy: 64, sq: 2 },
      { kind: 'archer',  dx: 24,  dy: 64, sq: 2 },
      { kind: 'knight',  dx: -54, dy: 34, sq: 3 },
      { kind: 'knight',  dx: 54,  dy: 34, sq: 3 },
    ];
    for (const s of starterRoster) {
      let wx = z.cx + s.dx;
      let wy = z.cy + s.dy;
      if (zoneAtLogical(this.continent, wx, wy) !== zoneId) {
        wx = z.cx + s.dx * 0.45;
        wy = z.cy + s.dy * 0.45;
      }
      this._createUnit({ ownerId: id, teamId: p.teamId, kind: s.kind, wx, wy, squad: s.sq });
    }

    this.players.set(id, p);
    if (token) this.tokenToPlayerId.set(token, id);
    this._recalcPlayerStats(p);
    return p;
  }

  claimSlot({ socket, profile, slotIndex = null, quick = false, friendToken = null }) {
    if (this.status === 'ended') return { error: 'Bu kıta tamamlandı.' };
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
      if (!Number.isInteger(idx) || idx < 0 || idx >= 8) return { error: 'Geçersiz kıyı yuvası.' };
      const occId = this.slots[idx];
      if (occId !== null) {
        const occP = this.players.get(occId);
        if (occP && occP.isBot && this.elapsed < BLITZ_CONFIG.peaceDur) {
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

    const pid = `p_${profile.token.slice(0, 10)}`;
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
    for (let i = 0; i < 8; i++) {
      if (this.slots[i] === null) empty.push(i);
      else if (this.players.get(this.slots[i])?.isBot) botSlots.push(i);
    }
    const pool = empty.length ? empty : (this.elapsed < BLITZ_CONFIG.peaceDur ? botSlots : []);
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
      for (let i = 0; i < 8; i++) {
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
    const unitCost = spentTier(t);
    let built = 0;

    for (const cell of cells.slice(0, 64)) {
      if (!Array.isArray(cell) || cell.length < 2) continue;
      const gx = Math.round(Number(cell[0]));
      const gy = Math.round(Number(cell[1]));
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
      if (p.gold < unitCost.gold || p.wood < unitCost.wood) break;
      const k = ckey(gx, gy);
      if (this.cellOcc.has(k)) continue;
      const zid = zoneAtIso(this.continent, gx, gy);
      if (zid < 0 || this.zoneOwners[zid] !== p.id) continue;

      p.gold -= unitCost.gold;
      p.wood -= unitCost.wood;
      const st = {
        id: this.nextStructId++,
        zoneId: zid,
        gx, gy,
        code: t,
        kind: TIERS[t].name,
        level: 1,
        hp: TIERS[t].hp,
        maxHp: TIERS[t].hp,
        _atkTimer: 0,
      };
      p.structures.push(st);
      this._occupyStruct(st, p.id);
      built++;
    }

    if (built === 0) return { error: 'Bu hücrelere inşa edilemedi (kendi toprağında boş yer ve yeterli kaynak gerekli).' };
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    return { ok: true, built, tier: t };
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

    // 17: Sınır Karakolu -> komşu tarafsız Voronoi bölgeyi ele geçirir
    if (cCode === 17) {
      const z = this.continent.zones[centerZone];
      if (this.zoneOwners[centerZone] !== null) return { error: 'Bu bölge zaten bir krallığa ait.' };
      if (z.isSpawn && this.elapsed < BLITZ_CONFIG.peaceDur) return { error: 'Boş kıyı yuvaları ilk 60 sn korumalı.' };
      const ownedCount = this.zoneOwners.filter((o) => o === p.id).length;
      const maxZones = BLITZ_CONFIG.maxZonesByCastle[p.castleLvl] || 2;
      if (ownedCount >= maxZones) return { error: `Azami ${maxZones} bölge! Ana Kaleyi yükselt.` };
      const touchesMine = z.neighbors.some((nid) => this.zoneOwners[nid] === p.id);
      if (!touchesMine) return { error: 'Yalnız kendi sınırına komşu tarafsız bölgelere Karakol kurabilirsin.' };
      // Bölgede vahşi kurt yaşıyorsa önce temizlenmesi gerekir!
      const wildAlive = [...this.units.values()].some((u) => u.ownerId === 'wild' && u.zoneId === centerZone);
      if (wildAlive) return { error: 'Bu bölgede yabani kurtlar var! Önce askerlerinle kurtları temizle.' };
      if (p.gold < cfg.gold || p.wood < cfg.wood) return { error: `Gerekli: ${cfg.gold} Altın, ${cfg.wood} Odun.` };

      p.gold -= cfg.gold;
      p.wood -= cfg.wood;
      this.zoneOwners[centerZone] = p.id;
      const st = {
        id: this.nextStructId++, zoneId: centerZone, gx: ax, gy: ay, code: 17, kind: 'outpost',
        level: 1, hp: cfg.hp, maxHp: cfg.hp, _atkTimer: 0,
      };
      p.structures.push(st);
      this._occupyStruct(st, p.id);
      this._recalcPlayerStats(p);
      this.hasBurst = true;
      return { ok: true, zoneId: centerZone, code: 17, captured: true };
    }

    // Normal 2×2 kamplar (11..16)
    for (const [cx, cy] of footprint) {
      const zid = zoneAtIso(this.continent, cx, cy);
      if (zid < 0 || this.zoneOwners[zid] !== p.id) return { error: 'Kampın tamamı kendi toprağında olmalı!' };
    }

    const sameInZone = p.structures.filter((s) => s.zoneId === centerZone && s.code === cCode).length;
    if (sameInZone >= cfg.maxPerZone) return { error: `Bu bölgede en fazla ${cfg.maxPerZone} ${cfg.label} olabilir.` };
    if (p.gold < cfg.gold || p.wood < cfg.wood) return { error: `Gerekli: ${cfg.gold} Altın, ${cfg.wood} Odun.` };

    p.gold -= cfg.gold;
    p.wood -= cfg.wood;
    const st = {
      id: this.nextStructId++,
      zoneId: centerZone,
      gx: ax, gy: ay,
      code: cCode,
      kind: cfg.kind,
      level: 1,
      hp: cfg.hp,
      maxHp: cfg.hp,
      // Kışla kampları (Atlı/Okçu) kurulduğu an ilk birliğini hızla (~1.5 sn içinde) çıkarsın!
      _trainAcc: cfg.trainKind ? 0.72 : 0,
      _atkTimer: 0,
    };
    p.structures.push(st);
    this._occupyStruct(st, p.id);
    if (cCode === 15) p.scoutLvl = Math.max(p.scoutLvl, 1);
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

    if (st.code === 15) {
      if (st.level >= 5) return { error: 'İzci Kulesi zaten Sv.5 (MAX).' };
      const next = st.level + 1;
      const gCost = Math.round(CAMPS[15].gold * next * 1.1);
      const wCost = Math.round(CAMPS[15].wood * next * 1.1);
      if (p.gold < gCost || p.wood < wCost) return { error: `İzci Sv.${next} için ${gCost}A · ${wCost}O gerekli.` };
      p.gold -= gCost; p.wood -= wCost;
      st.level = next;
      st.maxHp = 480 + next * 120; st.hp = st.maxHp;
      p.scoutLvl = Math.max(p.scoutLvl, next);
      this._recalcPlayerStats(p);
      this.hasBurst = true;
      return { ok: true, label: `İzci Kulesi Sv.${next}`, level: next };
    }

    if (!isCamp(st.code)) {
      if (st.code >= MAX_TIER) return { error: 'En yüksek savunma kademesi (Mancınık)!' };
      const next = st.code + 1;
      const cost = TIERS[next];
      if (p.gold < cost.gold || p.wood < cost.wood) return { error: `${cost.label} için ${cost.gold}A · ${cost.wood}O gerekli.` };
      p.gold -= cost.gold; p.wood -= cost.wood;
      st.code = next;
      st.kind = cost.name;
      st.hp = cost.hp; st.maxHp = cost.hp;
      this._occupyStruct(st, p.id);
      this._recalcPlayerStats(p);
      this.hasBurst = true;
      return { ok: true, label: cost.label, tier: next };
    }
    return { error: 'Bu kamp yükseltilemez.' };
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

  /** RTS Birlik / Bölük Hareket & Saldırı Emri */
  handleCommandUnits(playerId, { unitIds, wx, wy, targetUnitId = null, targetStructId = null }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };

    let list = [];
    if (Array.isArray(unitIds) && unitIds.length) {
      for (const id of unitIds) {
        const u = this.units.get(Number(id));
        if (u && u.ownerId === playerId) list.push(u);
      }
    } else {
      for (const u of this.units.values()) if (u.ownerId === playerId) list.push(u);
    }
    if (!list.length) return { error: 'Seçili birlik bulunamadı.' };

    // 1) Doğrudan düşman birliğe veya yabani kurda saldırı emri
    if (targetUnitId !== null && targetUnitId !== undefined) {
      const tgt = this.units.get(Number(targetUnitId));
      if (tgt && this._isHostile(p.id, p.teamId, tgt.ownerId, tgt.teamId)) {
        for (const u of list) {
          u.targetUnitId = tgt.id;
          u.targetStructId = null;
          u.targetWx = tgt.wx;
          u.targetWy = tgt.wy;
          u.moveOrder = true;
          u.attackMove = true;
        }
        this.hasBurst = true;
        return { ok: true, count: list.length, mode: 'attackUnit', targetId: tgt.id };
      }
    }

    // 2) Doğrudan düşman yapısına saldırı emri
    if (targetStructId !== null && targetStructId !== undefined) {
      const found = this._findStructureById(Number(targetStructId));
      if (found && this._isHostile(p.id, p.teamId, found.owner.id, found.owner.teamId)) {
        const { lx, ly } = isCamp(found.st.code)
          ? isoToLogical(found.st.gx + 0.5, found.st.gy + 0.5)
          : isoToLogical(found.st.gx, found.st.gy);
        for (const u of list) {
          u.targetUnitId = null;
          u.targetStructId = found.st.id;
          u.targetWx = lx;
          u.targetWy = ly;
          u.moveOrder = true;
          u.attackMove = true;
        }
        this.hasBurst = true;
        return { ok: true, count: list.length, mode: 'attackStruct', targetId: found.st.id };
      }
    }

    // 3) Konuma taktiksel saf düzeninde yürüyüş / saldırı yürüyüşü
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Geçersiz hedef.' };
    const cx = Math.max(80, Math.min(this.continent.worldW - 80, tx));
    const cy = Math.max(80, Math.min(this.continent.worldH - 80, ty));

    // Hedefin yakınında düşman/kurt var mı ya da düşman/tarafsız arazi mi?
    const destZid = zoneAtLogical(this.continent, cx, cy);
    const destOwner = destZid >= 0 ? this.zoneOwners[destZid] : null;
    let hostileNearDest = false;
    for (const other of this.units.values()) {
      if (this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) {
        if ((other.wx - cx) ** 2 + (other.wy - cy) ** 2 < 120 * 120) { hostileNearDest = true; break; }
      }
    }
    const isAttackMove = destOwner !== p.id || hostileNearDest;

    // Seçili birliğin merkezini bul → yürüyüş açısına göre ön safta Şövalye/Kılıçlı, yanlarda Atlı, arkada Okçu diz!
    let mx = 0, my = 0;
    for (const u of list) { mx += u.wx; my += u.wy; }
    mx /= list.length; my /= list.length;
    const ang = Math.atan2(cy - my, cx - mx);
    const fwdX = Math.cos(ang), fwdY = Math.sin(ang);
    const rightX = -fwdY, rightY = fwdX;

    list.sort((a, b) => (KIND_ORDER[a.kind] ?? 1) - (KIND_ORDER[b.kind] ?? 1) || a.id - b.id);
    const n = list.length;
    const cols = Math.min(n, Math.max(2, Math.ceil(Math.sqrt(n * 1.6))));
    const rows = Math.ceil(n / cols);
    const spacing = 17;

    list.forEach((u, i) => {
      const r = Math.floor(i / cols);
      const inRow = r === rows - 1 ? n - r * cols : cols;
      const c = (i % cols) - (inRow - 1) / 2;
      const d = (rows - 1) / 2 - r; // ilk sıralar önde (+fwd), okçular arkada (-fwd)
      let gxPos = cx + rightX * (c * spacing) + fwdX * (d * spacing);
      let gyPos = cy + rightY * (c * spacing) + fwdY * (d * spacing);
      if (zoneAtLogical(this.continent, gxPos, gyPos) < 0) {
        gxPos = cx; gyPos = cy;
      }
      u.targetUnitId = null;
      u.targetStructId = null;
      u.targetWx = gxPos;
      u.targetWy = gyPos;
      u.moveOrder = true;
      u.attackMove = isAttackMove;
    });

    this.hasBurst = true;
    return { ok: true, count: list.length, mode: isAttackMove ? 'attackMove' : 'move', targetWx: cx, targetWy: cy };
  }

  handleStopUnits(playerId, { unitIds }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt) return { error: 'Geçersiz oyuncu.' };
    let count = 0;
    const idSet = Array.isArray(unitIds) && unitIds.length ? new Set(unitIds.map(Number)) : null;
    for (const u of this.units.values()) {
      if (u.ownerId !== playerId) continue;
      if (idSet && !idSet.has(u.id)) continue;
      u.targetWx = u.wx;
      u.targetWy = u.wy;
      u.targetUnitId = null;
      u.targetStructId = null;
      u.moveOrder = false;
      u.attackMove = true;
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
    if (p.castleUpgradingUntil > this.elapsed) return { error: 'Ana Kale yükseltmesi sürüyor.' };
    const nextLvl = p.castleLvl + 1;
    const cost = BLITZ_CONFIG.castleUpgradeCost[nextLvl];
    if (p.gold < cost.gold || p.wood < cost.wood) return { error: `Kale Sv.${nextLvl} için ${cost.gold}A · ${cost.wood}O gerekli.` };
    p.gold -= cost.gold; p.wood -= cost.wood;
    p.castleUpgradingUntil = this.elapsed + cost.dur;
    this.hasBurst = true;
    return { ok: true, targetLevel: nextLvl, label: `Ana Kale Sv.${nextLvl}` };
  }

  handleSetStance(playerId, { stance }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt) return { error: 'Geçersiz oyuncu.' };
    if (!['attack', 'defend', 'retreat'].includes(stance)) return { error: 'Geçersiz duruş.' };
    return { ok: true, stance };
  }

  _findStructureById(structId) {
    for (const p of this.players.values()) {
      for (const st of p.structures) {
        if (st.id === structId) return { owner: p, st };
      }
    }
    return null;
  }

  _recalcPlayerStats(p) {
    const ownedZones = [];
    for (let i = 0; i < this.zoneOwners.length; i++) if (this.zoneOwners[i] === p.id) ownedZones.push(i);
    const kCount = p.structures.filter((s) => s.code === 11).length;
    const aCount = p.structures.filter((s) => s.code === 12).length;
    p.army = this._countPlayerUnits(p.id);
    p.armyCap = (BLITZ_CONFIG.armyCapByCastle[p.castleLvl] || 24) + kCount * 8 + aCount * 6;
    let zoneScore = 0;
    for (const zid of ownedZones) {
      const b = this.continent.zones[zid].biome;
      zoneScore += b === 'rune' ? 160 : b === 'mine' || b === 'lake_fish' ? 120 : 90;
    }
    const structScore = p.structures.reduce((acc, s) => acc + (s.code === 99 ? s.level * 110 : isCamp(s.code) ? 35 : s.code * 12), 0);
    p.score = Math.round(zoneScore + structScore + p.army * 6);
  }

  _tick() {
    if (this.status === 'ended') return;
    const dt = (BLITZ_CONFIG.tickMs / 1000) * this.timeScale;
    this.tickCount++;

    if (this.status === 'running') {
      this.elapsed += dt;
      if (!this.botsSpawned && this.elapsed >= BLITZ_CONFIG.botFillDelay) this._fillRemainingWithBots();

      const seasonIdx = Math.min(3, Math.floor(this.elapsed / BLITZ_CONFIG.seasonDur));
      this.season = SEASONS[seasonIdx];
      this.seasonProgress = (this.elapsed % BLITZ_CONFIG.seasonDur) / BLITZ_CONFIG.seasonDur;
      this.stormRing = this.season === 'autumn' ? (this.seasonProgress > 0.5 ? 1 : 0) : this.season === 'winter' ? 1 : 0;
      this.lakesFrozen = this.season === 'winter';

      const econMult = this.season === 'summer' ? 2.0 : this.season === 'winter' ? 0.85 : 1.0;

      // 1) Ekonomi & bina bazlı gerçek asker üretimi
      for (const p of this.players.values()) {
        if (p.eliminatedAt) continue;

        if (p.castleUpgradingUntil > 0 && this.elapsed >= p.castleUpgradingUntil) {
          p.castleUpgradingUntil = 0;
          p.castleLvl = Math.min(5, p.castleLvl + 1);
          const castle = p.structures.find((s) => s.code === 99);
          if (castle) { castle.level = p.castleLvl; castle.maxHp = 1500 + (p.castleLvl - 1) * 450; castle.hp = castle.maxHp; }
          this._recalcPlayerStats(p);
          this.hasBurst = true;
        }

        const rates = this._computeRates(p, econMult);
        p.gold = Math.min(9999, p.gold + rates.gold * dt);
        p.food = Math.min(9999, p.food + rates.food * dt);
        p.wood = Math.min(9999, p.wood + rates.wood * dt);

        // Aşçı kampı sayısı asker eğitimini %12 hızlandırır!
        const cookCount = p.structures.filter((s) => s.code === 14).length;
        const trainSpeedMult = 1 + cookCount * 0.12;
        p.army = this._countPlayerUnits(p.id);

        for (const st of p.structures) {
          if (p.army >= p.armyCap) break;

          // Ana Kale: Kılıçlı Kalkanlı Asker + periyodik Ağır Şövalye!
          if (st.code === 99) {
            const soldierSec = 5.2 / (1 + (st.level - 1) * 0.18);
            st._trainAcc = (st._trainAcc || 0) + (dt * trainSpeedMult) / soldierSec;
            if (st._trainAcc >= 1) {
              if (p.food >= UNIT_STATS.soldier.food && p.army < p.armyCap) {
                st._trainAcc -= 1;
                p.food -= UNIT_STATS.soldier.food;
                const pt = this._pickSpawnPoint(st.gx, st.gy, 2.7, st.zoneId);
                this._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'soldier', wx: pt.wx, wy: pt.wy, squad: 1 });
                p.army++;
                this._pushEvent({ type: 'spawn', kind: 'soldier', ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)) });
                this.hasBurst = true;
              } else {
                st._trainAcc = 0.99;
              }
            }

            const paladinSec = 14.0 / (1 + (st.level - 1) * 0.15);
            st._eliteAcc = (st._eliteAcc || 0) + (dt * trainSpeedMult) / paladinSec;
            if (st._eliteAcc >= 1) {
              if (p.food >= UNIT_STATS.paladin.food && p.army < p.armyCap) {
                st._eliteAcc -= 1;
                p.food -= UNIT_STATS.paladin.food;
                const pt = this._pickSpawnPoint(st.gx, st.gy, 2.9, st.zoneId);
                this._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'paladin', wx: pt.wx, wy: pt.wy, squad: 1 });
                p.army++;
                this._pushEvent({ type: 'spawn', kind: 'paladin', ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)) });
                this.hasBurst = true;
              } else {
                st._eliteAcc = 0.99;
              }
            }
          } else if (st.code === 11 || st.code === 12) {
            // Atlı Kışlası (11) -> Atlı (knight), Okçu Kampı (12) -> Okçu (archer)
            const cfg = CAMPS[st.code];
            const uKind = cfg.trainKind;
            const uCost = UNIT_STATS[uKind].food;
            st._trainAcc = (st._trainAcc || 0) + (dt * trainSpeedMult) / cfg.trainSec;
            if (st._trainAcc >= 1) {
              if (p.food >= uCost && p.army < p.armyCap) {
                st._trainAcc -= 1;
                p.food -= uCost;
                const pt = this._pickSpawnPoint(st.gx + 0.5, st.gy + 0.5, 2.2, st.zoneId);
                const autoSq = uKind === 'archer' ? 2 : 3;
                this._createUnit({ ownerId: p.id, teamId: p.teamId, kind: uKind, wx: pt.wx, wy: pt.wy, squad: autoSq });
                p.army++;
                this._pushEvent({ type: 'spawn', kind: uKind, ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)) });
                this.hasBurst = true;
              } else {
                st._trainAcc = 0.99;
              }
            }
          }
        }

        if (p.isBot || p.graceAiActive) {
          p._botNextAct -= dt;
          if (p._botNextAct <= 0) {
            p._botNextAct = p.isBot ? 5.5 + Math.random() * 4.5 : 9;
            this._runBotStep(p, p.graceAiActive);
          }
        }
      }

      // 2) Kurt inleri yeniden doğma ve devriye/saldırı simülasyonu
      this._tickWolfDens(dt);

      // 3) Tüm bireysel birliklerin hareketi, sürü ayrışması ve gerçek zamanlı savaş
      this._tickUnits(dt);

      // 4) Savunma kuleleri ve Ana Kalelerin düşman birliklere atışı
      this._tickTowers(dt);

      // 5) Puan ve liderlik hesabı
      if (this.tickCount % 10 === 0) {
        let topScore = -1, topId = null;
        for (const p of this.players.values()) {
          if (p.eliminatedAt) continue;
          this._recalcPlayerStats(p);
          if (p.score > topScore) { topScore = p.score; topId = p.id; }
        }
        this.leaderId = topId;
      }

      if (this.elapsed >= BLITZ_CONFIG.matchDur) {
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

  _tickWolfDens(dt) {
    for (const den of this.wolfDens) {
      if (den.howlCd > 0) den.howlCd = Math.max(0, den.howlCd - dt);
      // Bölge bir krallık tarafından fethedildiyse kurt yeniden doğmaz
      if (this.zoneOwners[den.zoneId] !== null) continue;
      let alive = 0;
      for (const u of this.units.values()) {
        if (u.ownerId === 'wild' && u.denZoneId === den.zoneId) alive++;
      }
      if (alive === 0) {
        den.respawnTimer += dt;
        if (den.respawnTimer >= 55) {
          den.respawnTimer = 0;
          this._spawnWolfPack(den);
          this.hasBurst = true;
        }
      } else {
        den.respawnTimer = 0;
      }
    }
  }

  _applyUnitDamage(attacker, target, dmg, isRanged = false, projKind = 'arrow') {
    if (!target || target.hp <= 0) return;
    target.hp -= dmg;
    target.hurtUntil = this.elapsed + 0.25;
    this.hasBurst = true;

    if (isRanged && attacker) {
      this._pushEvent({
        type: 'proj',
        kind: projKind,
        x0: Number(attacker.wx.toFixed(1)),
        y0: Number(attacker.wy.toFixed(1)),
        x1: Number(target.wx.toFixed(1)),
        y1: Number(target.wy.toFixed(1)),
        o: attacker.ownerId,
      });
    } else if (attacker) {
      this._pushEvent({
        type: 'melee',
        kind: attacker.kind,
        x0: Number(attacker.wx.toFixed(1)),
        y0: Number(attacker.wy.toFixed(1)),
        x1: Number(target.wx.toFixed(1)),
        y1: Number(target.wy.toFixed(1)),
        o: attacker.ownerId,
      });
    }

    if (target.hp <= 0) {
      this._pushEvent({
        type: 'death',
        kind: target.kind,
        o: target.ownerId,
        x: Number(target.wx.toFixed(1)),
        y: Number(target.wy.toFixed(1)),
      });
      // Kurt avlama ödülü!
      if (target.ownerId === 'wild' && attacker && attacker.ownerId && attacker.ownerId !== 'wild') {
        const killer = this.players.get(attacker.ownerId);
        if (killer && !killer.eliminatedAt) {
          killer.gold = Math.min(9999, killer.gold + 14);
          killer.food = Math.min(9999, killer.food + 10);
          killer.score += 15;
          this._pushEvent({
            type: 'bounty',
            ownerId: killer.id,
            x: Number(target.wx.toFixed(1)),
            y: Number(target.wy.toFixed(1)),
            gold: 14,
            food: 10,
          });
        }
      }
      this.units.delete(target.id);
    }
  }

  _applyStructureDamage(attacker, owner, st, dmg, isRanged = false) {
    if (!st || st.hp <= 0) return;
    st.hp -= dmg;
    this.hasBurst = true;
    const sp = isCamp(st.code) ? isoToLogical(st.gx + 0.5, st.gy + 0.5) : isoToLogical(st.gx, st.gy);
    if (isRanged && attacker) {
      this._pushEvent({
        type: 'proj', kind: 'arrow',
        x0: Number(attacker.wx.toFixed(1)), y0: Number(attacker.wy.toFixed(1)),
        x1: Number(sp.lx.toFixed(1)), y1: Number(sp.ly.toFixed(1)),
        o: attacker.ownerId,
      });
    } else if (attacker) {
      this._pushEvent({
        type: 'melee', kind: attacker.kind,
        x0: Number(attacker.wx.toFixed(1)), y0: Number(attacker.wy.toFixed(1)),
        x1: Number(sp.lx.toFixed(1)), y1: Number(sp.ly.toFixed(1)),
        o: attacker.ownerId,
      });
    }

    if (st.hp <= 0) {
      const idx = owner.structures.findIndex((x) => x.id === st.id);
      if (idx >= 0) owner.structures.splice(idx, 1);
      this._freeStruct(st);
      this._pushEvent({
        type: 'structDestroyed',
        code: st.code,
        x: Number(sp.lx.toFixed(1)),
        y: Number(sp.ly.toFixed(1)),
      });

      const killer = attacker ? this.players.get(attacker.ownerId) : null;
      if (killer && !killer.eliminatedAt) {
        killer.gold = Math.min(9999, killer.gold + (st.code === 99 ? 120 : 18));
        killer.score += (st.code === 99 ? 200 : 30);
      }

      // Sınır karakolu yıkılırsa bölge tarafsız olur (veya saldıranın sınır hakkı varsa ele geçirir)
      if (st.code === 17) {
        this.zoneOwners[st.zoneId] = null;
      } else if (st.code === 99) {
        // Ana Kale yıkıldı → rakip elendi!
        owner.eliminatedAt = this.elapsed;
        for (let zi = 0; zi < this.zoneOwners.length; zi++) {
          if (this.zoneOwners[zi] === owner.id) this.zoneOwners[zi] = null;
        }
        if (killer && !killer.eliminatedAt) {
          const owned = this.zoneOwners.filter((o) => o === killer.id).length;
          const maxZ = BLITZ_CONFIG.maxZonesByCastle[killer.castleLvl] || 2;
          if (owned < maxZ) this.zoneOwners[st.zoneId] = killer.id;
        }
        // Elenen oyuncunun kalan birliklerini dağıt
        for (const [uid, u] of this.units.entries()) {
          if (u.ownerId === owner.id) this.units.delete(uid);
        }
      }
      this._recalcPlayerStats(owner);
      if (killer) this._recalcPlayerStats(killer);
    }
  }

  _tickUnits(dt) {
    this.contestedZones.clear();
    const allUnits = [...this.units.values()];

    // Hızlı kurt sürüsü alarm haritası: bir bölgede veya in yakınında yabancı asker varsa tüm kurt sürüsü uyansın!
    const denIntruder = new Map();
    for (const den of this.wolfDens) {
      let bestU = null, bestD2 = Infinity;
      for (const u of allUnits) {
        if (u.ownerId === 'wild' || u.hp <= 0) continue;
        const d2 = (u.wx - den.denWx) ** 2 + (u.wy - den.denWy) ** 2;
        if (u.zoneId === den.zoneId || d2 <= 145 * 145) {
          if (d2 < bestD2) { bestD2 = d2; bestU = u; }
        }
      }
      if (bestU) denIntruder.set(den.zoneId, bestU);
    }

    for (const u of allUnits) {
      if (!this.units.has(u.id) || u.hp <= 0) continue;
      const st = UNIT_STATS[u.kind] || UNIT_STATS.soldier;
      if (u.atkTimer > 0) u.atkTimer = Math.max(0, u.atkTimer - dt);

      // Mevcut bölgeyi güncelle
      const curZ = zoneAtLogical(this.continent, u.wx, u.wy);
      if (curZ >= 0) u.zoneId = curZ;

      // ---- A) YABANİ KURT YAPAY ZEKASI ----
      if (u.ownerId === 'wild') {
        const den = this.wolfDens.find((d) => d.zoneId === u.denZoneId);
        // Önce kendi etrafında ya da bölgesinde düşman (herhangi bir oyuncu/bot askeri) ara
        let target = null;
        let bestD2 = st.aggro * st.aggro;
        for (const other of allUnits) {
          if (other.ownerId === 'wild' || other.hp <= 0 || !this.units.has(other.id)) continue;
          const d2 = (other.wx - u.wx) ** 2 + (other.wy - u.wy) ** 2;
          const inDenZone = other.zoneId === u.denZoneId;
          if ((d2 < bestD2) || (inDenZone && d2 < 240 * 240 && (!target || d2 < bestD2))) {
            bestD2 = d2;
            target = other;
          }
        }
        if (!target && denIntruder.has(u.denZoneId)) {
          const intr = denIntruder.get(u.denZoneId);
          if (intr && this.units.has(intr.id) && intr.hp > 0) target = intr;
        }

        // İninden çok uzaklaşmasın (leash: 245 mantıksal px)
        const distFromDen = Math.hypot(u.wx - u.denWx, u.wy - u.denWy);
        if (target && distFromDen > 245 && target.zoneId !== u.denZoneId) {
          target = null;
        }

        if (target) {
          if (!u.alerted) {
            u.alerted = true;
            if (den && den.howlCd <= 0) {
              den.howlCd = 8;
              this._pushEvent({ type: 'howl', x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)) });
            }
          }
          if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
          const dx = target.wx - u.wx, dy = target.wy - u.wy;
          const d = Math.hypot(dx, dy);
          if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
          if (d <= st.range) {
            u.state = 'attack';
            if (u.atkTimer <= 0) {
              u.atkTimer = st.atkCd;
              this._applyUnitDamage(u, target, st.dmg, false);
            }
          } else {
            this._stepUnit(u, dx / d, dy / d, Math.min(d - st.range * 0.65, st.speed * dt));
            u.state = 'run';
          }
        } else {
          u.alerted = false;
          // Yavaşça can yenile & in çevresinde devriye gez
          if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 5 * dt);
          u.patrolTimer -= dt;
          const dToPatrol = Math.hypot(u.targetWx - u.wx, u.targetWy - u.wy);
          if (u.patrolTimer <= 0 || dToPatrol < 5) {
            u.patrolTimer = 2.8 + Math.random() * 4.2;
            const ang = Math.random() * Math.PI * 2;
            const rad = 18 + Math.random() * 58;
            const px = u.denWx + Math.cos(ang) * rad;
            const py = u.denWy + Math.sin(ang) * rad * 0.85;
            if (zoneAtLogical(this.continent, px, py) === u.denZoneId) {
              u.targetWx = px; u.targetWy = py;
            } else {
              u.targetWx = u.denWx; u.targetWy = u.denWy;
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
        }
        continue;
      }

      // ---- B) OYUNCU / BOT ASKERİ YAPAY ZEKASI ----
      let enemyUnit = null;
      if (u.targetUnitId !== null) {
        const t = this.units.get(u.targetUnitId);
        if (t && t.hp > 0 && this._isHostile(u.ownerId, u.teamId, t.ownerId, t.teamId)) {
          enemyUnit = t;
        } else {
          u.targetUnitId = null;
        }
      }

      // Otomatik düşman / kurt tespiti: saldırı yürüyüşünde, beklemede veya düşman/kurt bölgesinde!
      const inEnemyOrWildZone = u.zoneId >= 0 && this.zoneOwners[u.zoneId] !== u.ownerId;
      const shouldScan = !enemyUnit && (!u.moveOrder || u.attackMove || inEnemyOrWildZone);
      if (shouldScan) {
        let bestD2 = st.aggro * st.aggro;
        for (const other of allUnits) {
          if (other.hp <= 0 || !this.units.has(other.id)) continue;
          if (!this._isHostile(u.ownerId, u.teamId, other.ownerId, other.teamId)) continue;
          const d2 = (other.wx - u.wx) ** 2 + (other.wy - u.wy) ** 2;
          // Aynı bölgedeki kurtlara ve düşmanlara biraz daha geniş algılama
          const bonusR = (other.zoneId === u.zoneId && u.zoneId >= 0) ? Math.max(st.aggro, 165) : st.aggro;
          if (d2 <= bonusR * bonusR && d2 < bestD2) {
            bestD2 = d2;
            enemyUnit = other;
          }
        }
      }

      if (enemyUnit) {
        if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
        const dx = enemyUnit.wx - u.wx, dy = enemyUnit.wy - u.wy;
        const d = Math.hypot(dx, dy);
        if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
        if (d <= st.range) {
          u.state = 'attack';
          if (u.atkTimer <= 0) {
            u.atkTimer = st.atkCd;
            this._applyUnitDamage(u, enemyUnit, st.dmg, st.ranged, 'arrow');
          }
        } else {
          const step = Math.min(Math.max(0, d - st.range * 0.85), st.speed * dt);
          this._stepUnit(u, dx / d, dy / d, step);
          u.state = st.speed >= 70 ? 'run' : 'walk';
        }
        continue;
      }

      // Düşman yapı hedefi (açık tıklanmışsa veya düşman bölgesinde menzildeyse)
      let enemyStruct = null;
      if (u.targetStructId !== null) {
        const found = this._findStructureById(u.targetStructId);
        if (found && found.st.hp > 0 && this._isHostile(u.ownerId, u.teamId, found.owner.id, found.owner.teamId)) {
          enemyStruct = found;
        } else {
          u.targetStructId = null;
        }
      } else if (shouldScan && u.zoneId >= 0) {
        const zOwnerId = this.zoneOwners[u.zoneId];
        if (zOwnerId && zOwnerId !== u.ownerId) {
          const zOwner = this.players.get(zOwnerId);
          if (zOwner && this._isHostile(u.ownerId, u.teamId, zOwner.id, zOwner.teamId)) {
            let bestD2 = Math.max(st.aggro, 145) ** 2;
            for (const s of zOwner.structures) {
              if (s.hp <= 0) continue;
              const sp = isCamp(s.code) ? isoToLogical(s.gx + 0.5, s.gy + 0.5) : isoToLogical(s.gx, s.gy);
              const d2 = (sp.lx - u.wx) ** 2 + (sp.ly - u.wy) ** 2;
              if (d2 < bestD2) { bestD2 = d2; enemyStruct = { owner: zOwner, st: s, lx: sp.lx, ly: sp.ly }; }
            }
          }
        }
      }

      if (enemyStruct) {
        const s = enemyStruct.st;
        const sp = enemyStruct.lx !== undefined
          ? { lx: enemyStruct.lx, ly: enemyStruct.ly }
          : (isCamp(s.code) ? isoToLogical(s.gx + 0.5, s.gy + 0.5) : isoToLogical(s.gx, s.gy));
        const structPad = s.code === 99 ? 26 : isCamp(s.code) ? 18 : 11;
        const effRange = st.range + structPad;
        if (u.zoneId >= 0) this.contestedZones.add(u.zoneId);
        const dx = sp.lx - u.wx, dy = sp.ly - u.wy;
        const d = Math.hypot(dx, dy);
        if (d > 0.1) { u.fx = dx / d; u.fy = dy / d; }
        if (d <= effRange) {
          u.state = 'attack';
          if (u.atkTimer <= 0) {
            u.atkTimer = st.atkCd;
            this._applyStructureDamage(u, enemyStruct.owner, s, st.dmg, st.ranged);
          }
        } else {
          const step = Math.min(Math.max(0, d - effRange * 0.85), st.speed * dt);
          this._stepUnit(u, dx / d, dy / d, step);
          u.state = st.speed >= 70 ? 'run' : 'walk';
        }
        continue;
      }

      // Normal yürüyüş emri
      const dx = u.targetWx - u.wx, dy = u.targetWy - u.wy;
      const d = Math.hypot(dx, dy);
      if (d > 3.5) {
        u.fx = dx / d; u.fy = dy / d;
        this._stepUnit(u, dx / d, dy / d, Math.min(d, st.speed * dt));
        u.state = st.speed >= 65 ? 'run' : 'walk';
      } else {
        u.moveOrder = false;
        u.state = 'idle';
      }
    }

    // Yumuşak birim ayrıştırma (askerler tek pikselde üst üste binmesin!)
    const alive = [...this.units.values()];
    const minSep = 12.5;
    const minSep2 = minSep * minSep;
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        const dx = b.wx - a.wx;
        const dy = b.wy - a.wy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minSep2 || d2 < 1e-4) continue;
        const d = Math.sqrt(d2);
        const push = (minSep - d) * 0.24;
        const nx = (dx / d) * push, ny = (dy / d) * push;
        if (zoneAtLogical(this.continent, a.wx - nx, a.wy - ny) >= 0) { a.wx -= nx; a.wy -= ny; }
        if (zoneAtLogical(this.continent, b.wx + nx, b.wy + ny) >= 0) { b.wx += nx; b.wy += ny; }
      }
    }
  }

  _stepUnit(u, ux, uy, step) {
    if (step <= 0.01) return;
    const nx = Math.max(40, Math.min(this.continent.worldW - 40, u.wx + ux * step));
    const ny = Math.max(40, Math.min(this.continent.worldH - 40, u.wy + uy * step));
    if (zoneAtLogical(this.continent, nx, ny) >= 0) {
      u.wx = nx; u.wy = ny;
      this.hasBurst = true;
    } else {
      // Kıyı kenarında kayarak ilerle
      if (zoneAtLogical(this.continent, nx, u.wy) >= 0) { u.wx = nx; this.hasBurst = true; }
      else if (zoneAtLogical(this.continent, u.wx, ny) >= 0) { u.wy = ny; this.hasBurst = true; }
    }
  }

  _tickTowers(dt) {
    const alive = [...this.units.values()];
    if (!alive.length) return;
    for (const p of this.players.values()) {
      if (p.eliminatedAt) continue;
      for (const st of p.structures) {
        if (st.hp <= 0) continue;
        let range = 0, dmg = 0, cd = 1.0, proj = 'arrow', splash = 0;
        if (st.code === 99) {
          range = 175; dmg = 22 + st.level * 5; cd = 1.0; proj = 'arrow';
        } else if (st.code >= 3 && st.code <= 6) {
          const td = TIERS[st.code];
          range = td.range; dmg = td.dmg; cd = td.cd; proj = td.proj; splash = td.splash || 0;
        } else {
          continue;
        }

        if (st._atkTimer > 0) { st._atkTimer = Math.max(0, st._atkTimer - dt); continue; }
        const sp = isoToLogical(st.gx, st.gy);
        let best = null, bestD2 = range * range;
        for (const u of alive) {
          if (u.hp <= 0 || !this.units.has(u.id)) continue;
          if (!this._isHostile(p.id, p.teamId, u.ownerId, u.teamId)) continue;
          const d2 = (u.wx - sp.lx) ** 2 + (u.wy - sp.ly) ** 2;
          if (d2 < bestD2) { bestD2 = d2; best = u; }
        }
        if (!best) continue;
        st._atkTimer = cd;
        const fakeAttacker = { ownerId: p.id, teamId: p.teamId, wx: sp.lx, wy: sp.ly, kind: 'tower' };
        this._applyUnitDamage(fakeAttacker, best, dmg, true, proj);
        if (splash > 0) {
          const s2 = splash * splash;
          for (const other of alive) {
            if (other.id === best.id || other.hp <= 0 || !this.units.has(other.id)) continue;
            if (!this._isHostile(p.id, p.teamId, other.ownerId, other.teamId)) continue;
            if ((other.wx - best.wx) ** 2 + (other.wy - best.wy) ** 2 <= s2) {
              this._applyUnitDamage(fakeAttacker, other, Math.round(dmg * 0.65), false);
            }
          }
        }
      }
    }
  }

  _computeRates(p, econMult) {
    let gold = 1.8, food = 2.2, wood = 1.8;
    for (const s of p.structures) {
      const b = this.continent.zones[s.zoneId]?.biome;
      if (s.code === 13) gold += CAMPS[13].rateGold * (b === 'mine' ? 1.5 : 1.0);
      else if (s.code === 16) wood += CAMPS[16].rateWood * (b === 'forest' ? 1.5 : 1.0);
      else if (s.code === 14) food += CAMPS[14].rateFood * (b === 'fertile' || b === 'lake_fish' ? 1.5 : 1.0);
    }
    return { gold: gold * econMult, food: food * econMult, wood: wood * econMult };
  }

  _fillRemainingWithBots() {
    this.botsSpawned = true;
    for (let s = 0; s < 8; s++) {
      if (this.slots[s] !== null) continue;
      const bot = this._createPlayerEntity({
        id: `bot_${this.id.slice(0, 6)}_${s}`,
        token: null,
        nickname: BOT_NAMES[s % BOT_NAMES.length],
        color: KINGDOM_COLORS[(s * 2 + 1) % KINGDOM_COLORS.length],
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

  _runBotStep(p, defensiveOnly) {
    const cgx = p.castleGx, cgy = p.castleGy;
    const tryCamp = (code, spots) => {
      if (p.structures.some((s) => s.zoneId === p.homeZoneId && s.code === code)) return false;
      for (const [dx, dy] of spots) {
        const res = this.handleBuildCamp(p.id, { code, gx: cgx + dx, gy: cgy + dy });
        if (res.ok) return true;
      }
      return false;
    };
    if (tryCamp(16, [[-4, 2], [2, 2], [-4, -4]])) return;
    if (tryCamp(14, [[-2, 3], [3, -2], [-3, -4]])) return;
    if (tryCamp(13, [[3, 1], [-5, 0], [1, 3]])) return;
    if (tryCamp(12, [[-5, -3], [4, -3], [-2, -5]])) return;
    if (tryCamp(11, [[4, 2], [-5, 2], [2, 4]])) return;
    if (defensiveOnly) return;

    // Kale çevresine duvar/okçu kulesi
    const wallCells = [[cgx - 3, cgy - 2], [cgx - 2, cgy - 3], [cgx - 1, cgy - 3], [cgx, cgy - 3], [cgx + 1, cgy - 3]];
    const freeWalls = wallCells.filter(([x, y]) => !this.cellOcc.has(ckey(x, y)) && zoneAtIso(this.continent, x, y) === p.homeZoneId);
    if (freeWalls.length >= 2 && p.gold >= 30 && p.wood >= 30) {
      this.handleBuildBatch(p.id, { tier: 2, cells: freeWalls.slice(0, 3) });
      return;
    }

    // Bot ordusu güçlenince yakın kurt inine veya rakip sınıra keşif/akın yollar!
    p._botRaidCd = (p._botRaidCd ?? 20) - 5.5;
    if (p._botRaidCd <= 0 && this.elapsed >= 22) {
      const myUnits = [...this.units.values()].filter((u) => u.ownerId === p.id);
      if (myUnits.length >= 9) {
        p._botRaidCd = 26 + Math.random() * 18;
        const homeZ = this.continent.zones[p.homeZoneId];
        // Önce komşu kurt ini varsa temizlemeye yolla
        const wolfNb = homeZ.neighbors.find((nid) => this.wolfDens.some((d) => d.zoneId === nid && this.zoneOwners[nid] === null));
        const targetZid = wolfNb ?? homeZ.neighbors[Math.floor(Math.random() * homeZ.neighbors.length)];
        if (targetZid !== undefined) {
          const tz = this.continent.zones[targetZid];
          const raidIds = myUnits.slice(0, Math.min(5, myUnits.length - 4)).map((u) => u.id);
          this.handleCommandUnits(p.id, { unitIds: raidIds, wx: tz.cx, wy: tz.cy });
          return;
        }
      }
    }

    // Barış sonrası komşu temiz bölgeye Karakol atar
    if (this.elapsed >= BLITZ_CONFIG.peaceDur && p.gold >= 55 && p.wood >= 60) {
      const z = this.continent.zones[p.homeZoneId];
      const cand = z.neighbors.find((nid) => this.zoneOwners[nid] === null && !this.continent.zones[nid].isSpawn);
      if (cand !== undefined) {
        const cz = this.continent.zones[cand];
        const ci = worldToIso(cz.cx * WORLD_SCALE, cz.cy * WORLD_SCALE);
        this.handleBuildCamp(p.id, { code: 17, gx: ci.gx, gy: ci.gy });
      }
    }
  }

  _finishMatch() {
    this.status = 'ended';
    clearInterval(this._timer);
    const standings = [...this.players.values()].map((p) => ({
      id: p.id, token: p.token, nickname: p.nickname, color: p.color, isBot: p.isBot,
      score: p.score, zones: this.zoneOwners.filter((o) => o === p.id).length,
    })).sort((a, b) => b.score - a.score);
    const rewardsByPlayer = {};
    for (let i = 0; i < standings.length; i++) {
      const p = this.players.get(standings[i].id);
      if (!p || p.isBot || p.rewardClaimed) continue;
      const rw = i === 0 ? { trophyDelta: 30, goldDelta: 150, chestRarity: 'gold' } : { trophyDelta: 12, goldDelta: 60, chestRarity: 'wood' };
      const res = this.dbStore.claimMatchReward({ matchId: this.id, token: p.token, rank: i + 1, ...rw });
      p.rewardClaimed = true;
      rewardsByPlayer[p.id] = { rank: i + 1, ...rw, profile: res.profile };
    }
    this.io.to(this.roomName).emit('continent:ended', { continentId: this.id, standings, rewardsByPlayer });
  }

  _publicPlayerSummary(p) {
    return {
      id: p.id, nickname: p.nickname, color: p.color, isBot: p.isBot,
      slotIndex: p.slotIndex, homeZoneId: p.homeZoneId, teamId: p.teamId,
      castleLvl: p.castleLvl, score: p.score, army: p.army, armyCap: p.armyCap,
      connected: p.connected, graceAiActive: p.graceAiActive, eliminated: !!p.eliminatedAt,
    };
  }

  _serializeWolfDens() {
    return this.wolfDens.map((d) => {
      let alive = 0;
      for (const u of this.units.values()) if (u.ownerId === 'wild' && u.denZoneId === d.zoneId) alive++;
      return { z: d.zoneId, wx: d.denWx, wy: d.denWy, alive };
    });
  }

  _serializeUnits() {
    const out = [];
    for (const u of this.units.values()) {
      out.push({
        id: u.id,
        o: u.ownerId,
        t: u.kind,
        x: Number(u.wx.toFixed(1)),
        y: Number(u.wy.toFixed(1)),
        hp: Math.ceil(u.hp),
        mhp: u.maxHp,
        s: u.hurtUntil > this.elapsed ? 'hurt' : u.state,
        fx: Number(u.fx.toFixed(2)),
        fy: Number(u.fy.toFixed(2)),
        sq: u.squad || 0,
        z: u.zoneId,
      });
    }
    return out;
  }

  getInitPayload(viewerPlayerId = null) {
    const players = {};
    for (const p of this.players.values()) players[p.id] = this._publicPlayerSummary(p);
    return {
      continentId: this.id, inviteCode: this.inviteCode, league: this.league, timeScale: this.timeScale,
      status: this.status, elapsed: Number(this.elapsed.toFixed(2)), matchDur: BLITZ_CONFIG.matchDur,
      seasonDur: BLITZ_CONFIG.seasonDur, peaceDur: BLITZ_CONFIG.peaceDur, season: this.season,
      seasonProgress: Number(this.seasonProgress.toFixed(3)), lakesFrozen: this.lakesFrozen,
      stormRing: this.stormRing, leaderId: this.leaderId, continent: this.continent,
      slots: this.slots, zoneOwners: this.zoneOwners, contestedZones: [...this.contestedZones],
      players, units: this._serializeUnits(), wolfDens: this._serializeWolfDens(),
      myPlayerId: viewerPlayerId,
      config: {
        tiers: TIERS,
        camps: CAMPS,
        unitStats: UNIT_STATS,
        castleUpgradeCost: BLITZ_CONFIG.castleUpgradeCost,
        maxZonesByCastle: BLITZ_CONFIG.maxZonesByCastle,
        scoutRangeKm: BLITZ_CONFIG.scoutRangeKm,
      },
    };
  }

  _broadcastState(dtMs) {
    const srvTs = Date.now();
    const players = {};
    const structures = [];
    const econMult = this.season === 'summer' ? 2.0 : this.season === 'winter' ? 0.85 : 1.0;

    for (const p of this.players.values()) {
      const rates = this._computeRates(p, econMult);
      p.army = this._countPlayerUnits(p.id);
      players[p.id] = {
        ...this._publicPlayerSummary(p),
        gold: Math.floor(p.gold), food: Math.floor(p.food), wood: Math.floor(p.wood),
        rates: { gold: Number(rates.gold.toFixed(1)), food: Number(rates.food.toFixed(1)), wood: Number(rates.wood.toFixed(1)) },
        scoutLvl: p.scoutLvl,
        scoutRangeKm: BLITZ_CONFIG.scoutRangeKm[p.scoutLvl] || 3,
        castleUpgradingLeft: p.castleUpgradingUntil > this.elapsed ? Number((p.castleUpgradingUntil - this.elapsed).toFixed(1)) : 0,
      };
      for (const s of p.structures) {
        structures.push({
          id: s.id, zoneId: s.zoneId, gx: s.gx, gy: s.gy, code: s.code, kind: s.kind,
          level: s.level, hp: Math.ceil(s.hp), maxHp: s.maxHp, ownerId: p.id,
        });
      }
    }

    const events = this.pendingEvents.length ? this.pendingEvents.splice(0, this.pendingEvents.length) : [];

    this.io.to(this.roomName).emit('continent:state', {
      continentId: this.id, srvTs, dtMs, status: this.status,
      elapsed: Number(this.elapsed.toFixed(2)),
      timeLeft: Math.max(0, Number((BLITZ_CONFIG.matchDur - this.elapsed).toFixed(1))),
      peaceLeft: Math.max(0, Number((BLITZ_CONFIG.peaceDur - this.elapsed).toFixed(1))),
      season: this.season, seasonProgress: Number(this.seasonProgress.toFixed(3)),
      lakesFrozen: this.lakesFrozen, stormRing: this.stormRing, leaderId: this.leaderId,
      slots: this.slots, zoneOwners: this.zoneOwners, contestedZones: [...this.contestedZones],
      players, structures, units: this._serializeUnits(), wolfDens: this._serializeWolfDens(), events,
    });
  }

  destroy() { clearInterval(this._timer); }
}

class BlitzManager {
  constructor(io, dbStore) {
    this.io = io;
    this.dbStore = dbStore;
    this.continents = new Map();
    this.byInvite = new Map();
  }

  createContinent({ league = 1, seed = null } = {}) {
    const id = `c_${crypto.randomBytes(4).toString('hex')}`;
    const finalSeed = seed ?? 254052;
    let inviteCode = makeInviteCode();
    while (this.byInvite.has(inviteCode)) inviteCode = makeInviteCode();
    const c = new BlitzContinent({ id, seed: finalSeed, inviteCode, league, io: this.io, dbStore: this.dbStore });
    this.continents.set(id, c);
    this.byInvite.set(inviteCode, id);
    return c;
  }

  findActiveMatchForToken(token) {
    for (const c of this.continents.values()) {
      if (c.status === 'ended') continue;
      const pid = c.tokenToPlayerId.get(token);
      if (pid) {
        const p = c.players.get(pid);
        if (p && !p.eliminatedAt) return { continent: c, player: p };
      }
    }
    return null;
  }

  findOrCreateOpenContinent({ inviteCode = null, league = 1 } = {}) {
    if (inviteCode) {
      const code = String(inviteCode).trim().toUpperCase();
      const cid = this.byInvite.get(code);
      if (cid) { const c = this.continents.get(cid); if (c && c.status !== 'ended') return c; }
    }
    for (const c of this.continents.values()) if (c.canAcceptNewPlayer() && c.league === league) return c;
    return this.createContinent({ league });
  }
}

module.exports = { BlitzManager, BlitzContinent, BLITZ_CONFIG, TIERS, CAMPS, UNIT_STATS, spentTier, isoToWorld, worldToIso };
