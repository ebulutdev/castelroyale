// Kule İttifakı — Sürekli Çok Oyunculu Voronoi Kıta Sunucu Motoru
// 1v1 İzometrik Izgara İnşa Sistemi Entegreli:
//   • 6 kademeli modüler duvar/savunma kulesi (1:Ahşap, 2:Taş, 3:Okçu, 4:Ateş, 5:Çifte, 6:Mancınık)
//   • Tek hamlede çoklu sıra/dikdörtgen yerleştirme (continent:buildBatch), tıkla-yükselt, uzun-bas-kaldır (tam iade!)
//   • 2x2 Kamplar (11:Atlı, 12:Okçu, 13:Maden, 14:Aşçı, 15:İzci Sv.1-5, 16:Oduncu, 17:Sınır Karakolu)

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
function zoneAtIso(continent, gx, gy) {
  const { lx, ly } = isoToLogical(gx, gy);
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

// 1v1 ile birebir kademeli savunma bedelleri (Altın + Odun)
// Yükseltme bedeli (kademe k-1 -> k): TIERS[k]
// Boş hücreye doğrudan koyma bedeli: 1..k toplamı (spentTier)
const TIERS = [
  null,
  { name: 'wood',     label: 'Ahşap Duvar',  gold: 2,  wood: 4,  hp: 150 },
  { name: 'stone',    label: 'Taş Duvar',    gold: 4,  wood: 4,  hp: 420 },
  { name: 'archer',   label: 'Okçu Kulesi',  gold: 8,  wood: 6,  hp: 420 },
  { name: 'fire',     label: 'Ateş Kulesi',  gold: 10, wood: 8,  hp: 480 },
  { name: 'double',   label: 'Çifte Kule',   gold: 14, wood: 10, hp: 620 },
  { name: 'catapult', label: 'Mancınık',     gold: 18, wood: 14, hp: 740 },
];
const MAX_TIER = 6;
function spentTier(tier) {
  let gold = 0, wood = 0;
  for (let i = 1; i <= tier; i++) { gold += TIERS[i].gold; wood += TIERS[i].wood; }
  return { gold, wood };
}

// 2×2 Kamplar (kod >= 11)
const CAMPS = {
  11: { kind: 'knight',  label: 'Atlı Kışlası',   gold: 36, wood: 30, hp: 700, armyCap: 8,  maxPerZone: 2 },
  12: { kind: 'archer',  label: 'Okçu Kampı',     gold: 28, wood: 26, hp: 550, armyCap: 6,  maxPerZone: 2 },
  13: { kind: 'mine',    label: 'Maden Ocağı',    gold: 16, wood: 22, hp: 500, rateGold: 3.4, maxPerZone: 2 },
  14: { kind: 'cook',    label: 'Aşçı Kampı',     gold: 16, wood: 18, hp: 500, rateFood: 3.4, maxPerZone: 2 },
  15: { kind: 'scout',   label: 'İzci Kulesi',    gold: 28, wood: 24, hp: 480, maxLevel: 5,  maxPerZone: 2 },
  16: { kind: 'lumber',  label: 'Oduncu Kampı',   gold: 18, wood: 12, hp: 480, rateWood: 3.4, maxPerZone: 2 },
  17: { kind: 'outpost', label: 'Sınır Karakolu', gold: 50, wood: 55, hp: 650, maxPerZone: 1 },
};
const isCamp = (code) => code >= 11;
const campCells = (gx, gy) => [[gx, gy], [gx + 1, gy], [gx, gy + 1], [gx + 1, gy + 1]];
const ckey = (gx, gy) => `${gx},${gy}`;

const BLITZ_CONFIG = {
  tickMs: 100,
  calmBroadcastTicks: 5,
  combatBroadcastTicks: 1,
  matchDur: 720,
  seasonDur: 180,
  peaceDur: 60,
  graceAiSec: 90,
  timeScale: Math.max(0.5, Number(process.env.TIME_SCALE) || 1),
  startGold: 300,
  startFood: 60,
  startWood: 260,
  maxZonesByCastle: [0, 2, 4, 6, 9, 12],
  armyCapByCastle: [0, 20, 30, 45, 60, 80],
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
    this.nextStructId = 1;
    this.nextRegId = 1;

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

    this._timer = setInterval(() => this._tick(), BLITZ_CONFIG.tickMs);
  }

  canAcceptNewPlayer() {
    if (this.status === 'ended') return false;
    if (this.elapsed >= BLITZ_CONFIG.peaceDur) return false;
    return this.slots.some((s) => s === null);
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

  _createPlayerEntity({ id, token, nickname, color, isBot, slotIndex, teamId = null }) {
    const zoneId = this.continent.spawnZoneIds[slotIndex];
    const z = this.continent.zones[zoneId];
    const centerIso = worldToIso(z.cx * WORLD_SCALE, z.cy * WORLD_SCALE);

    const castleSt = {
      id: this.nextStructId++,
      zoneId,
      gx: centerIso.gx,
      gy: centerIso.gy,
      code: 99, // Ana Kale
      kind: 'castle',
      level: 1,
      hp: 1500,
      maxHp: 1500,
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
      army: 6,
      armyCap: BLITZ_CONFIG.armyCapByCastle[1],
      scoutLvl: 1,
      score: 100,
      structures: [castleSt],
      regiments: [
        {
          id: this.nextRegId++,
          zoneId,
          wx: z.cx,
          wy: z.cy + 42,
          targetWx: z.cx,
          targetWy: z.cy + 42,
          targetZoneId: zoneId,
          stance: 'defend',
          units: 6,
          comp: { soldier: 4, archer: 1, knight: 1 },
        },
      ],
      socketId: null,
      connected: !isBot,
      disconnectedAt: null,
      graceAiActive: false,
      eliminatedAt: null,
      rewardClaimed: false,
      _trainAcc: 0,
      _botNextAct: 4 + Math.random() * 5,
    };

    this.slots[slotIndex] = id;
    this.zoneOwners[zoneId] = id;
    this._occupyStruct(castleSt, id);

    // 1v1'deki gibi başlangıçta kalenin iki yanında şık örnek taş duvar + 1 izci kulesi!
    const starterWalls = [
      [centerIso.gx - 3, centerIso.gy - 1, 2],
      [centerIso.gx - 3, centerIso.gy, 2],
      [centerIso.gx + 3, centerIso.gy - 1, 2],
      [centerIso.gx + 3, centerIso.gy, 2],
    ];
    for (const [wgx, wgy, tier] of starterWalls) {
      if (!this.cellOcc.has(ckey(wgx, wgy)) && zoneAtIso(this.continent, wgx, wgy) === zoneId) {
        const wst = { id: this.nextStructId++, zoneId, gx: wgx, gy: wgy, code: tier, kind: TIERS[tier].name, level: 1, hp: TIERS[tier].hp, maxHp: TIERS[tier].hp };
        p.structures.push(wst);
        this._occupyStruct(wst, id);
      }
    }

    // Başlangıç İzci Kulesi (2×2)
    const scGx = centerIso.gx + 2, scGy = centerIso.gy - 4;
    if (campCells(scGx, scGy).every(([cx, cy]) => !this.cellOcc.has(ckey(cx, cy)) && zoneAtIso(this.continent, cx, cy) === zoneId)) {
      const sst = { id: this.nextStructId++, zoneId, gx: scGx, gy: scGy, code: 15, kind: 'scout', level: 1, hp: 480, maxHp: 480 };
      p.structures.push(sst);
      this._occupyStruct(sst, id);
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
    if (quick || slotIndex === null || slotIndex === undefined) chosenSlot = this._pickAutoSlot(friendToken);
    else {
      const idx = Number(slotIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= 8) return { error: 'Geçersiz kıyı yuvası.' };
      if (this.slots[idx] !== null) return { error: 'Bu kıyı az önce doldu, başka bir boş kıyı seç.' };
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
    if (!this.hasEmptySlot()) this.botsSpawned = true;
    return { ok: true, reconnected: false, playerId: player.id, slotIndex: chosenSlot, zoneId: player.homeZoneId };
  }

  _pickAutoSlot(friendToken) {
    const empty = [];
    for (let i = 0; i < 8; i++) if (this.slots[i] === null) empty.push(i);
    if (!empty.length) return -1;
    if (friendToken && this.tokenToPlayerId.has(friendToken)) {
      const friend = this.players.get(this.tokenToPlayerId.get(friendToken));
      if (friend) {
        const fz = friend.homeZoneId;
        empty.sort((a, b) => distanceKm(this.continent, fz, this.continent.spawnZoneIds[a]) - distanceKm(this.continent, fz, this.continent.spawnZoneIds[b]));
        return empty[0];
      }
    }
    const occupiedZones = [];
    for (let i = 0; i < 8; i++) if (this.slots[i] !== null) occupiedZones.push(this.continent.spawnZoneIds[i]);
    if (!occupiedZones.length) return empty[Math.floor(Math.random() * empty.length)];
    let bestSlot = empty[0], bestMinDist = -1;
    for (const s of empty) {
      const sz = this.continent.spawnZoneIds[s];
      let minD = Infinity;
      for (const oz of occupiedZones) minD = Math.min(minD, distanceKm(this.continent, sz, oz));
      if (minD > bestMinDist) { bestMinDist = minD; bestSlot = s; }
    }
    return bestSlot;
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

  /**
   * 1v1 MANTIKLA ÇOKLU SIRA / DİKDÖRTGEN DUVAR & KULE YERLEŞTİRME!
   * payload: { tier: 1..6, cells: [[gx, gy], ...] }
   */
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

  /**
   * 1v1 MANTIKLA 2×2 KAMP & SINIR KARAKOLU YERLEŞTİRME!
   * payload: { code: 11..17, gx, gy }
   */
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

    // 17: Sınır Karakolu -> komşu tarafsız Voronoi bölgeyi ele geçirir!
    if (cCode === 17) {
      const z = this.continent.zones[centerZone];
      if (this.zoneOwners[centerZone] !== null) return { error: 'Bu bölge zaten bir krallığa ait.' };
      if (z.isSpawn && this.elapsed < BLITZ_CONFIG.peaceDur) return { error: 'Boş kıyı yuvaları ilk 60 sn korumalı.' };
      const ownedCount = this.zoneOwners.filter((o) => o === p.id).length;
      const maxZones = BLITZ_CONFIG.maxZonesByCastle[p.castleLvl] || 2;
      if (ownedCount >= maxZones) return { error: `Azami ${maxZones} bölge! Ana Kaleyi yükselt.` };
      const touchesMine = z.neighbors.some((nid) => this.zoneOwners[nid] === p.id);
      if (!touchesMine) return { error: 'Yalnız kendi sınırına komşu tarafsız bölgelere Karakol kurabilirsin.' };
      if (p.gold < cfg.gold || p.wood < cfg.wood) return { error: `Gerekli: ${cfg.gold} Altın, ${cfg.wood} Odun.` };

      p.gold -= cfg.gold;
      p.wood -= cfg.wood;
      this.zoneOwners[centerZone] = p.id;
      const st = { id: this.nextStructId++, zoneId: centerZone, gx: ax, gy: ay, code: 17, kind: 'outpost', level: 1, hp: cfg.hp, maxHp: cfg.hp };
      p.structures.push(st);
      this._occupyStruct(st, p.id);
      this._recalcPlayerStats(p);
      this.hasBurst = true;
      return { ok: true, zoneId: centerZone, code: 17, captured: true };
    }

    // Normal 2×2 kamplar (11..16): 4 hücrenin tamamı oyuncunun kendi toprağında olmalı
    for (const [cx, cy] of footprint) {
      const zid = zoneAtIso(this.continent, cx, cy);
      if (zid < 0 || this.zoneOwners[zid] !== p.id) return { error: 'Kampın tamamı kendi toprağında olmalı!' };
    }

    const sameInZone = p.structures.filter((s) => s.zoneId === centerZone && s.code === cCode).length;
    if (sameInZone >= cfg.maxPerZone) return { error: `Bu bölgede en fazla ${cfg.maxPerZone} ${cfg.label} olabilir.` };
    if (p.gold < cfg.gold || p.wood < cfg.wood) return { error: `Gerekli: ${cfg.gold} Altın, ${cfg.wood} Odun.` };

    p.gold -= cfg.gold;
    p.wood -= cfg.wood;
    const st = { id: this.nextStructId++, zoneId: centerZone, gx: ax, gy: ay, code: cCode, kind: cfg.kind, level: 1, hp: cfg.hp, maxHp: cfg.hp };
    p.structures.push(st);
    this._occupyStruct(st, p.id);
    if (cCode === 15) p.scoutLvl = Math.max(p.scoutLvl, 1);
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    return { ok: true, zoneId: centerZone, code: cCode };
  }

  /** 1v1 MANTIKLA DOKUN -> YÜKSELT (Duvar 1->6 veya İzci Kulesi Sv.1->5 veya Ana Kale Sv.1->5) */
  handleUpgradeCell(playerId, { gx, gy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Yükseltilemez.' };
    const occ = this.cellOcc.get(ckey(Math.round(gx), Math.round(gy)));
    if (!occ || occ.ownerId !== p.id) return { error: 'Burada senin yapın yok.' };
    const st = p.structures.find((s) => s.id === occ.structId);
    if (!st) return { error: 'Yapı bulunamadı.' };

    if (st.code === 99) return this.handleUpgradeCastle(playerId);

    // İzci Kulesi Sv.1 -> Sv.5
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

    // Savunma duvarı / kulesi (tier 1 -> 6)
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

  /** 1v1 MANTIKLA UZUN BAS -> KALDIR & TAM ALTIN/ODUN İADESİ! */
  handleRemoveCell(playerId, { gx, gy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Kaldırılamaz.' };
    const occ = this.cellOcc.get(ckey(Math.round(gx), Math.round(gy)));
    if (!occ || occ.ownerId !== p.id) return { error: 'Burada senin yapın yok.' };
    const idx = p.structures.findIndex((s) => s.id === occ.structId);
    if (idx < 0) return { error: 'Yapı bulunamadı.' };
    const st = p.structures[idx];
    if (st.code === 99 || st.code === 17) return { error: 'Ana Kale ve Sınır Karakolu kaldırılamaz.' };

    let refundG = 0, refundW = 0;
    if (isCamp(st.code)) {
      const cfg = CAMPS[st.code];
      refundG = cfg ? cfg.gold : 0;
      refundW = cfg ? cfg.wood : 0;
    } else {
      const sp = spentTier(st.code);
      refundG = sp.gold; refundW = sp.wood;
    }
    p.gold = Math.min(9999, p.gold + refundG);
    p.wood = Math.min(9999, p.wood + refundW);
    this._freeStruct(st);
    p.structures.splice(idx, 1);
    this._recalcPlayerStats(p);
    this.hasBurst = true;
    return { ok: true, refundG, refundW };
  }

  handleMoveRegiment(playerId, { regimentId, wx, wy }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt || this.status === 'ended') return { error: 'Geçersiz oyuncu.' };
    const reg = p.regiments.find((r) => r.id === Number(regimentId)) || p.regiments[0];
    if (!reg) return { error: 'Tabur bulunamadı.' };
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Geçersiz hedef.' };
    reg.targetWx = Math.max(80, Math.min(this.continent.worldW - 80, tx));
    reg.targetWy = Math.max(80, Math.min(this.continent.worldH - 80, ty));
    this.hasBurst = true;
    return { ok: true, regimentId: reg.id, targetWx: reg.targetWx, targetWy: reg.targetWy };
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

  handleSetStance(playerId, { regimentId, stance }) {
    const p = this.players.get(playerId);
    if (!p || p.eliminatedAt) return { error: 'Geçersiz oyuncu.' };
    if (!['attack', 'defend', 'retreat'].includes(stance)) return { error: 'Geçersiz duruş.' };
    const reg = p.regiments.find((r) => r.id === Number(regimentId)) || p.regiments[0];
    if (!reg) return { error: 'Tabur bulunamadı.' };
    reg.stance = stance;
    this.hasBurst = true;
    return { ok: true, regimentId: reg.id, stance };
  }

  _recalcPlayerStats(p) {
    const ownedZones = [];
    for (let i = 0; i < this.zoneOwners.length; i++) if (this.zoneOwners[i] === p.id) ownedZones.push(i);
    const kCount = p.structures.filter((s) => s.code === 11).length;
    const aCount = p.structures.filter((s) => s.code === 12).length;
    p.armyCap = (BLITZ_CONFIG.armyCapByCastle[p.castleLvl] || 20) + kCount * 8 + aCount * 6;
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
      if (!this.botsSpawned && this.elapsed >= BLITZ_CONFIG.peaceDur) this._fillRemainingWithBots();

      const seasonIdx = Math.min(3, Math.floor(this.elapsed / BLITZ_CONFIG.seasonDur));
      this.season = SEASONS[seasonIdx];
      this.seasonProgress = (this.elapsed % BLITZ_CONFIG.seasonDur) / BLITZ_CONFIG.seasonDur;
      this.stormRing = this.season === 'autumn' ? (this.seasonProgress > 0.5 ? 1 : 0) : this.season === 'winter' ? 1 : 0;
      this.lakesFrozen = this.season === 'winter';

      const econMult = this.season === 'summer' ? 2.0 : this.season === 'winter' ? 0.85 : 1.0;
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

        const kCount = p.structures.filter((s) => s.code === 11).length;
        const aCount = p.structures.filter((s) => s.code === 12).length;
        p._trainAcc += ((1 / 5.5) + kCount * (1 / 4.5) + aCount * (1 / 4.2)) * dt;
        while (p._trainAcc >= 1) {
          p._trainAcc -= 1;
          if (p.army < p.armyCap && p.food >= 2) {
            p.food -= 2; p.army += 1;
            const r0 = p.regiments[0];
            if (r0) {
              r0.units += 1;
              if (!r0.comp) r0.comp = { soldier: r0.units, archer: 0, knight: 0 };
              if (kCount > 0 && r0.units % 3 === 0) r0.comp.knight++;
              else if (aCount > 0 && r0.units % 2 === 0) r0.comp.archer++;
              else r0.comp.soldier++;
            }
          }
        }

        for (const r of p.regiments) {
          const dx = r.targetWx - r.wx, dy = r.targetWy - r.wy;
          const d = Math.hypot(dx, dy);
          if (d > 1.2) {
            const step = Math.min(d, (r.stance === 'retreat' ? 56 : 44) * dt);
            r.wx += (dx / d) * step;
            r.wy += (dy / d) * step;
            this.hasBurst = true;
          }
        }

        if (p.isBot || p.graceAiActive) {
          p._botNextAct -= dt;
          if (p._botNextAct <= 0) {
            p._botNextAct = p.isBot ? 6 + Math.random() * 5 : 10;
            this._runBotStep(p, p.graceAiActive);
          }
        }
      }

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

    const cadence = (this.contestedZones.size > 0 || this.hasBurst) ? BLITZ_CONFIG.combatBroadcastTicks : BLITZ_CONFIG.calmBroadcastTicks;
    if (this.tickCount % cadence === 0) {
      this.hasBurst = false;
      this._broadcastState(cadence * BLITZ_CONFIG.tickMs);
    }
  }

  _computeRates(p, econMult) {
    let gold = 1.8, food = 1.5, wood = 1.8;
    for (const s of p.structures) {
      const b = this.continent.zones[s.zoneId]?.biome;
      if (s.code === 13) gold += 3.4 * (b === 'mine' ? 1.5 : 1.0);
      else if (s.code === 16) wood += 3.4 * (b === 'forest' ? 1.5 : 1.0);
      else if (s.code === 14) food += 3.4 * (b === 'fertile' || b === 'lake_fish' ? 1.5 : 1.0);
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
    if (tryCamp(13, [[3, 1], [-5, 0], [1, 3]])) return;
    if (tryCamp(14, [[-2, 3], [3, -2], [-3, -4]])) return;
    if (defensiveOnly) return;

    // Bot kale çevresine taş duvar & okçu kulesi kurar
    const wallCells = [[cgx - 3, cgy - 2], [cgx - 2, cgy - 3], [cgx - 1, cgy - 3], [cgx, cgy - 3], [cgx + 1, cgy - 3]];
    const freeWalls = wallCells.filter(([x, y]) => !this.cellOcc.has(ckey(x, y)) && zoneAtIso(this.continent, x, y) === p.homeZoneId);
    if (freeWalls.length >= 2 && p.gold >= 30 && p.wood >= 30) {
      this.handleBuildBatch(p.id, { tier: 2, cells: freeWalls.slice(0, 3) });
      return;
    }
    // Barış sonrası komşu bölgeye Karakol atar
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
      connected: p.connected, graceAiActive: p.graceAiActive,
    };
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
      players, myPlayerId: viewerPlayerId,
      config: {
        tiers: TIERS,
        camps: CAMPS,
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
    const regiments = [];
    const econMult = this.season === 'summer' ? 2.0 : this.season === 'winter' ? 0.85 : 1.0;

    for (const p of this.players.values()) {
      const rates = this._computeRates(p, econMult);
      players[p.id] = {
        ...this._publicPlayerSummary(p),
        gold: Math.floor(p.gold), food: Math.floor(p.food), wood: Math.floor(p.wood),
        rates: { gold: Number(rates.gold.toFixed(1)), food: Number(rates.food.toFixed(1)), wood: Number(rates.wood.toFixed(1)) },
        scoutLvl: p.scoutLvl,
        scoutRangeKm: BLITZ_CONFIG.scoutRangeKm[p.scoutLvl] || 3,
        castleUpgradingLeft: p.castleUpgradingUntil > this.elapsed ? Number((p.castleUpgradingUntil - this.elapsed).toFixed(1)) : 0,
      };
      for (const s of p.structures) structures.push({ ...s, ownerId: p.id });
      for (const r of p.regiments) regiments.push({ ...r, ownerId: p.id });
    }

    this.io.to(this.roomName).emit('continent:state', {
      continentId: this.id, srvTs, dtMs, status: this.status,
      elapsed: Number(this.elapsed.toFixed(2)),
      timeLeft: Math.max(0, Number((BLITZ_CONFIG.matchDur - this.elapsed).toFixed(1))),
      peaceLeft: Math.max(0, Number((BLITZ_CONFIG.peaceDur - this.elapsed).toFixed(1))),
      season: this.season, seasonProgress: Number(this.seasonProgress.toFixed(3)),
      lakesFrozen: this.lakesFrozen, stormRing: this.stormRing, leaderId: this.leaderId,
      slots: this.slots, zoneOwners: this.zoneOwners, contestedZones: [...this.contestedZones],
      players, structures, regiments,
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

module.exports = { BlitzManager, BlitzContinent, BLITZ_CONFIG, TIERS, CAMPS, spentTier, isoToWorld, worldToIso };
