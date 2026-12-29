// Yayın katmanı: istemciye giden bütün maç verisi burada kurulur (blitz.js install ile sınıfa ekler; "this" maçtır).
// Ağ ayarları (tik, yayın sıklığı, fark paketi) server/net_config.js'tedir.
//
// continent:state iki biçimdedir; ikisini de client/js/netState.js aynı tam duruma açar:
//   tam  { continentId, seq, full:1, uk, sk, elapsed, …, players, structures, units, wolfDens, …, events }
//        uk / sk: birim ve yapı alan adları (fark paketi alanları bu sırayla numaralar)
//   fark { continentId, seq, base, srvTs, dtMs, elapsed, …değişen düz alanlar…, nu, ns, events,
//          u: [id, maske, değer…, id, maske, …], ur: [silinen id…]          maske biti k = uk[k]; null = alan artık yok
//          s: [id, maske, değer…], sr: [silinen id…], sa: [yer, yapı, …]     yer: yeni dizideki sırası (artan)
//          p: { oyuncuId: { değişen alanlar } }, pr: [silinen id…], wd: [sıra, in, …] }
//        base = bir önceki yayının sırası. nu / ns: birim ve yapı sayısı (istemcinin sağlaması)
// Soketin elindeki sıra socket.data.netSeq'tedir: tutmuyorsa (yeni katıldı, yeniden bağlandı, hattı tıkandı, tabanı kaçırdı) tam paket alır.
const Control = require('./heroes/control');
const { isRallied } = require('./heroes');
const NET = require('./net_config');

const r1 = (v) => Math.round(v * 10) / 10 + 0;       // + 0: -0 olmasın
const r2 = (v) => Math.round(v * 100) / 100 + 0;

/** Birimin yayınlanan alanları (kısa adlar AGENTS_CONTRACT.md → UnitRenderState). undefined = alan pakette yok.
 *  Yeni alan yalnız buraya eklenir; istemci adları tam paketten öğrenir. Sık değişenler başta: maske kısa kalır. */
const UNIT_FIELDS = [
  ['x', (u) => r1(u.wx)],
  ['y', (u) => r1(u.wy)],
  ['fx', (u) => r2(u.fx)],
  ['fy', (u) => r2(u.fy)],
  ['hp', (u) => Math.ceil(u.hp)],
  ['s', (u, c) => ((u.trappedUntil || 0) > c.elapsed ? 'trapped' : u.flinchUntil > c.elapsed ? 'hurt' : u.state)],
  ['z', (u) => u.zoneId],
  ['o', (u) => u.ownerId],
  ['t', (u) => u.kind],
  ['mhp', (u) => u.maxHp],
  ['sq', (u) => u.squad || 0],
  ['st', (u) => (u.stance === 'defensive' ? 'd' : u.stance === 'retreat' ? 'r' : 'a')],
  ['fm', (u) => (u.forceMove ? 1 : 0)],
  ['wk', (u) => (u.winterSick ? 1 : 0)],
  ['hs', (u) => u.regenState || 0],
  ['vl', (u) => u.vetLvl || 1],
  ['hr', (u) => (u.hero ? 1 : undefined)],
  ['cr', (u, c) => ((u.cryUntil || 0) > c.elapsed ? 1 : undefined)],
  ['sw', (u, c) => (u.wallUntil > c.elapsed ? 1 : undefined)],          // kalkan duvarında (heroes/abilities.js)
  ['br', (u, c) => (u.braceUntil > c.elapsed ? 1 : undefined)],         // hücum karşılama duruşunda (braceUntil'i blitz.js yazar)
  ['ral', (u, c) => (isRallied(c, u) ? 1 : undefined)],                 // Hücum Borusu'nun emrinde
  ['fl', (u) => (u.followHero ? 1 : undefined)],                       // komutanı takip ediyor (heroes/fp_orders.js)
  ...Control.FIELDS.map(([k, f]) => [k, (u, c) => (u.ctl ? f(u, c) : undefined)]),
];

/** Yapının yayınlanan alanları. ug: süren yükseltme [hedefSeviye|hedefKademe, kalanSn (oyun sn), toplamSn, bitiş (oyun saati)] */
const STRUCT_FIELDS = [
  ['hp', (s) => Math.ceil(s.hp)],
  ['maxHp', (s) => s.maxHp],
  ['level', (s) => s.level],
  ['code', (s) => s.code],
  ['kind', (s) => s.kind],
  ['ownerId', (s, c, p) => p.id],
  ['zoneId', (s) => s.zoneId],
  ['gx', (s) => s.gx],
  ['gy', (s) => s.gy],
  ['sh', (s) => (s.selfHeal ? 1 : undefined)],   // bina kendini onarıyor (istemci sıcak onarım parıltısı gösterir)
  ['gt', (s) => s.gate || undefined],            // otomatik kapı bitleri (auto_gate.js)
];
const UG = STRUCT_FIELDS.length;                 // ug'nin maske biti: tablo dışıdır, geri sayım her pakette yeniden yollanmasın
const upgTarget = (s) => s.upg.toLv || s.upg.toCode;
/** Kalan süre: istemci aynı hesabı bitiş ve paketin elapsed'ıyla yapar (netState.js → left) */
const upgLeft = (until, elapsed) => Math.max(0, r1(until - elapsed));

const POW = Array.from({ length: 52 }, (_, i) => 2 ** i);   // maske 32 biti aşabilir: bit işlemi değil toplama
if (UNIT_FIELDS.length > POW.length) throw new Error('birim alanı sınırı aşıldı');
const UNIT_KEYS = UNIT_FIELDS.map((f) => f[0]), STRUCT_KEYS = [...STRUCT_FIELDS.map((f) => f[0]), 'ug'];

/** Düz veride derin eşitlik ve kopya (yayınlanan alanların bir bölümü canlı dizilerdir: slots, votes, banners…) */
function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  let n = 0;
  for (const k in a) { n++; if (!same(a[k], b[k])) return false; }
  for (const k in b) n--;
  return n === 0;
}
function copy(v) {
  if (!v || typeof v !== 'object') return v;
  const out = Array.isArray(v) ? [] : {};
  for (const k in v) out[k] = copy(v[k]);
  return out;
}

/** Varlık kaydını (son yollanan değerler) günceller; değişen alanları [id, maske, değer…] olarak out'a ekler */
function diffFields(rec, fields, e, c, p, out) {
  const v = rec.v, at = out.length;
  let mask = 0;
  for (let k = 0; k < fields.length; k++) {
    const x = fields[k][1](e, c, p);
    if (x === v[k]) continue;
    if (!mask) out.push(e.id, 0);
    mask += POW[k];
    out.push(v[k] = x);                            // undefined JSON dizisinde null olur
  }
  if (mask) out[at + 1] = mask;
  return at;
}

/** proto: BlitzContinent.prototype · K: blitz.js'in ortak sabitleri ve yardımcıları */
function install(proto, K) {
  const {
    BANNER_COST, BARRACKS_UPGRADES, BLITZ_CONFIG, CAMPS, ECONOMY_CONFIG, Heroes, MAX_ALLIANCE_MEMBERS,
    MAX_BARRACKS_PER_ZONE, MECHANICS_CONFIG, TIERS, TRAP_CONFIG, UNIT_STATS, UPGRADE_DUR, getStorageCap,
    structExclRadius,
  } = K;
  const methods = {
    _publicPlayerSummary(p) {
      const teamMembers = this._getTeamMembers(p.teamId);
      const allianceArmy = teamMembers.reduce((acc, m) => acc + this._countPlayerUnits(m.id), 0);
      return {
        id: p.id, nickname: p.nickname, color: p.color, isBot: p.isBot,
        doctrine: p.doctrine || 'balanced',
        slotIndex: p.slotIndex, homeZoneId: p.homeZoneId, teamId: p.teamId,
        allianceId: p.allianceId || null,
        allianceName: p.allianceName || null,
        allianceColor: p.allianceColor || null,
        allianceMembers: teamMembers.map((m) => m.id),
        allianceArmy,
        castleLvl: p.castleLvl, score: p.score, army: p.army, armyCap: p.armyCap,
        ring: p.cosmetics?.ring || null, title: p.cosmetics?.title || null,
        winterHearthCap: p.winterHearthCap || 8,
        winterStatus: p.winterStatus || 'warm',
        cookCount: p.cookCount || 0,
        rallyWx: Number.isFinite(p.rallyWx) ? Number(p.rallyWx.toFixed(1)) : 0,
        rallyWy: Number.isFinite(p.rallyWy) ? Number(p.rallyWy.toFixed(1)) : 0,
        rallyFx: Number((p.rallyFx || 1).toFixed(2)),
        rallyFy: Number((p.rallyFy || 0).toFixed(2)),
        rallyTerrain: p.rallyTerrain || 'land',
        banners: Array.isArray(p.banners) ? p.banners : [],
        traps: Array.isArray(p.traps) ? p.traps.map((t) => ({ id: t.id, wx: t.wx, wy: t.wy, zoneId: t.zoneId, armed: t.armed })) : [],
        outpostCount: p.structures.filter((s) => s.code === 17 && s.hp > 0).length,
        connected: p.connected, graceAiActive: p.graceAiActive, eliminated: !!p.eliminatedAt,
        heroes: Heroes.heroSummary(this, p),
      };
    },

    _serializeWolfDens() {
      return this.wolfDens.map((d) => {
        let alive = 0;
        let hasAlpha = 0;
        for (const u of this.units.values()) {
          if (u.ownerId === 'wild' && u.denZoneId === d.zoneId) {
            alive++;
            if (u.kind === 'wolf_alpha') hasAlpha = 1;
          }
        }
        return {
          z: d.zoneId,
          wx: Number(d.denWx.toFixed(1)),
          wy: Number(d.denWy.toFixed(1)),
          alive,
          hp: Math.ceil(d.hp),
          mhp: d.maxHp,
          dead: d.destroyed ? 1 : 0,
          hun: Math.round(d.hunger),
          rs: d.raidState,
          hasAlpha,
        };
      });
    },

    _serializeUnits() {
      const out = [];
      for (const u of this.units.values()) {
        const v = { id: u.id };
        for (let k = 0; k < UNIT_FIELDS.length; k++) {
          const x = UNIT_FIELDS[k][1](u, this);
          if (x !== undefined) v[UNIT_KEYS[k]] = x;
        }
        out.push(v);
      }
      return out;
    },

    _serializeStructure(s, p, elapsed) {
      const v = { id: s.id };
      for (let k = 0; k < STRUCT_FIELDS.length; k++) {
        const x = STRUCT_FIELDS[k][1](s, this, p);
        if (x !== undefined) v[STRUCT_KEYS[k]] = x;
      }
      if (s.upg) { const until = r2(s.upg.until); v.ug = [upgTarget(s), upgLeft(until, elapsed), s.upg.dur, until]; }
      return v;
    },

    getInitPayload(viewerPlayerId = null) {
      const players = {};
      for (const p of this.players.values()) players[p.id] = this._publicPlayerSummary(p);
      return {
        continentId: this.id, inviteCode: this.inviteCode, league: this.league, timeScale: this.timeScale,
        status: this.status, elapsed: Number(this.elapsed.toFixed(2)), matchDur: this.cfg.matchDur,
        seasonDur: BLITZ_CONFIG.seasonDur, peaceDur: this.cfg.peaceDur, tempo: this.cfg.tempo, lobbyId: this.lobbyId, season: this.season,
        seasonProgress: Number(this.seasonProgress.toFixed(3)), lakesFrozen: this.lakesFrozen,
        stormRing: this.stormRing, leaderId: this.leaderId, continent: this.continent,
        slots: this.slots, zoneOwners: this.zoneOwners, contestedZones: [...this.contestedZones],
        players, units: this._serializeUnits(), wolfDens: this._serializeWolfDens(),
        alliances: this._serializeAlliances(),
        allianceProposals: this._serializeAllianceProposals(),
        mountains: this.nav?.terrainGrid ? [] : (this.nav?.mountains || []),
        // Blender'dan piksel-doğru dağ/göl ızgarası (istemci inşa önizlemesi sunucuyla birebir aynı engeli görür)
        terrainGrid: this.nav?.terrainGrid?.raw || null,
        myPlayerId: viewerPlayerId,
        config: {
          tiers: TIERS,
          camps: CAMPS,
          unitStats: UNIT_STATS,
          heroAbilities: Heroes.abilityConfig(),
          heroControl: Heroes.heroControlConfig(UNIT_STATS, structExclRadius),
          maxAllianceMembers: MAX_ALLIANCE_MEMBERS,
          castleUpgradeCost: BLITZ_CONFIG.castleUpgradeCost,
          maxZonesByCastle: BLITZ_CONFIG.maxZonesByCastle,
          scoutRangeKm: BLITZ_CONFIG.scoutRangeKm,
          maxBarracksPerZone: MAX_BARRACKS_PER_ZONE, outpostBuildPerTypePerLvl: ECONOMY_CONFIG.OUTPOST_CONFIG.buildPerTypePerLvl,
          barracksUpgrades: BARRACKS_UPGRADES,
          winterHearthBase: BLITZ_CONFIG.winterHearthBase,
          winterHearthPerCastleLvl: BLITZ_CONFIG.winterHearthPerCastleLvl,
          winterHearthPerCook: BLITZ_CONFIG.winterHearthPerCook,
          economy: ECONOMY_CONFIG,
          mechanics: MECHANICS_CONFIG,
          upgradeDur: UPGRADE_DUR,
          bannerCost: BANNER_COST,
          trapCost: TRAP_CONFIG.cost,
          trapMaxPerZone: TRAP_CONFIG.maxPerZone,
        },
      };
    },

    /** Oyuncuların tam özeti (hazine, gelir, keşif dahil) */
    _serializePlayers() {
      const players = {};
      for (const p of this.players.values()) {
        const rates = this._computeRates(p);
        p.army = this._countPlayerUnits(p.id);
        players[p.id] = {
          ...this._publicPlayerSummary(p),
          gold: Math.floor(p.gold), food: Math.floor(p.food), wood: Math.floor(p.wood),
          storageCap: getStorageCap(p.castleLvl),
          starving: !!p.starving,
          rates: { gold: r1(rates.gold), food: r1(rates.food), wood: r1(rates.wood) },
          scoutLvl: p.scoutLvl,
          scoutRangeKm: BLITZ_CONFIG.scoutRangeKm[p.scoutLvl] || 3,
          castleUpgradingLeft: p.castleUpgradingUntil > this.elapsed ? r1(p.castleUpgradingUntil - this.elapsed) : 0,
        };
      }
      return players;
    },

    /** Maçın düz alanları ve küçük listeleri: değişen alan bütün olarak yollanır */
    _serializeMeta() {
      return {
        status: this.status,
        elapsed: r2(this.elapsed),
        timeLeft: Math.max(0, r1(this.cfg.matchDur - this.elapsed)),
        peaceLeft: Math.max(0, r1(this.cfg.peaceDur - this.elapsed)),
        finale: this.finaleActive ? 1 : 0,
        season: this.season, seasonProgress: Number(this.seasonProgress.toFixed(3)),
        lakesFrozen: this.lakesFrozen, stormRing: this.stormRing, leaderId: this.leaderId,
        slots: this.slots, zoneOwners: this.zoneOwners, contestedZones: [...this.contestedZones], gates: this._gateList(),
        alliances: this._serializeAlliances(),
        allianceProposals: this._serializeAllianceProposals(),
      };
    },

    /** O anki tam durum (istemcinin gördüğü biçim). players / meta verilirse yeniden hesaplanmaz */
    _fullState(players = this._serializePlayers(), meta = this._serializeMeta()) {
      const structures = [];
      for (const p of this.players.values()) for (const s of p.structures) structures.push(this._serializeStructure(s, p, meta.elapsed));
      return { continentId: this.id, ...meta, players, structures, units: this._serializeUnits(), wolfDens: this._serializeWolfDens() };
    },

    /** Son yayından bu yana değişenleri pkt'ye yazar ve yayın kaydını (N) bugüne getirir */
    _diffState(N, pkt, players, meta) {
      for (const k in meta) {
        if (same(meta[k], N.meta[k])) continue;
        N.meta[k] = copy(meta[k]);
        pkt[k] = meta[k];
      }
      pkt.elapsed = meta.elapsed;

      // Birimler: Map ekleme sırası korunur, yeni birim hep sona gelir
      const u = [], ur = [], stamp = ++N.stamp;
      for (const e of this.units.values()) {
        let rec = N.units.get(e.id);
        if (!rec) N.units.set(e.id, (rec = { v: new Array(UNIT_FIELDS.length).fill(undefined), stamp }));
        rec.stamp = stamp;
        diffFields(rec, UNIT_FIELDS, e, this, null, u);
      }
      if (N.units.size !== this.units.size) for (const [id, rec] of N.units) if (rec.stamp !== stamp) { N.units.delete(id); ur.push(id); }
      if (u.length) pkt.u = u;
      if (ur.length) pkt.ur = ur;
      pkt.nu = this.units.size;

      // Yapılar oyuncu oyuncu sıralanır: araya girenler yeriyle yollanır. Yeri geriye kayan (el değiştiren) silinip yeniden eklenir
      const s = [], sr = [], sa = [];
      let at = 0, last = -1;
      for (const p of this.players.values()) for (const e of p.structures) {
        let rec = N.structs.get(e.id);
        const moved = rec && rec.at < last;
        if (moved) sr.push(e.id);
        if (!rec || moved) {
          rec = { v: new Array(STRUCT_FIELDS.length), ug: 0, until: 0, at, stamp };
          N.structs.set(e.id, rec);
          rec.at = -1;                               // sıra karşılaştırmasına yeni eklenen katılmaz
          diffFields(rec, STRUCT_FIELDS, e, this, p, []);
          if (e.upg) { rec.ug = upgTarget(e); rec.until = r2(e.upg.until); }
          sa.push(at, this._serializeStructure(e, p, meta.elapsed));
        } else {
          last = rec.at;
          const i = diffFields(rec, STRUCT_FIELDS, e, this, p, s);
          const ug = e.upg ? upgTarget(e) : 0, until = e.upg ? r2(e.upg.until) : 0;
          if (ug !== rec.ug || until !== rec.until) {
            if (s.length === i) s.push(e.id, 0);
            s[i + 1] += POW[UG];
            s.push(ug ? [ug, 0, e.upg.dur, until] : null);
            rec.ug = ug; rec.until = until;
          }
        }
        rec.stamp = stamp; rec.next = at++;
      }
      if (N.structs.size !== at) for (const [id, rec] of N.structs) if (rec.stamp !== stamp) { N.structs.delete(id); sr.push(id); }
      for (const rec of N.structs.values()) rec.at = rec.next;
      if (s.length) pkt.s = s;
      if (sr.length) pkt.sr = sr;
      if (sa.length) pkt.sa = sa;
      pkt.ns = at;

      let p = null, pr = null;
      for (const id in players) {
        const now = players[id], old = N.players[id] || (N.players[id] = {});
        for (const k in now) {
          if (same(now[k], old[k])) continue;
          old[k] = copy(now[k]);
          ((p ||= {})[id] ||= {})[k] = now[k] === undefined ? null : now[k];
        }
      }
      for (const id in N.players) if (!(id in players)) { delete N.players[id]; (pr ||= []).push(id); }
      if (p) pkt.p = p;
      if (pr) pkt.pr = pr;

      const dens = this._serializeWolfDens(), wd = [];
      for (let i = 0; i < dens.length; i++) if (!same(dens[i], N.dens[i])) wd.push(i, (N.dens[i] = dens[i]));
      if (N.dens.length !== dens.length) { N.dens.length = dens.length; pkt.nd = dens.length; }
      if (wd.length) pkt.wd = wd;
    },

    /** seq numaralı paketin yola çıktığı an (performance.now) ya da NaN: komutanın gördüğü anı bulmak için (control.js) */
    _sentAt(seq) {
      const N = this._net;
      return N && seq > 0 && seq <= N.seq && seq > N.seq - N.wall.length ? N.wall[seq % N.wall.length] : NaN;
    },

    _broadcastState(dtMs) {
      if (this.fpHeroes.size) Control.recordPositions(this);
      const events = this.pendingEvents.length ? this.pendingEvents.splice(0, this.pendingEvents.length) : [];
      const io = this.io.sockets, rooms = NET.delta && io?.adapter?.rooms, room = rooms?.get(this.roomName);
      if (rooms && !room?.size) return;               // izleyen yok
      const players = this._serializePlayers(), meta = this._serializeMeta();
      const head = { continentId: this.id, seq: 0, srvTs: Date.now(), dtMs };
      const full = (seq) => ({ ...head, seq, full: 1, uk: UNIT_KEYS, sk: STRUCT_KEYS, ...this._fullState(players, meta), events });
      // Odadakiler bilinmiyorsa (sınama, ileri sarma) herkese tam paket; fark zinciri ilerlemez
      if (!rooms) { this.io.to(this.roomName).emit('continent:state', full(0)); return; }

      const N = this._net ||= {
        seq: 0, stamp: 0, wall: new Float64Array(64), meta: {}, units: new Map(), structs: new Map(), players: {}, dens: [],
      };
      const base = N.seq, seq = ++N.seq, skip = [], fresh = [];
      let ready = 0;
      for (const sid of room) {
        const s = io.sockets.get(sid), d = s?.data;
        if (!d) continue;
        // Hattı tıkalı istemciye bayat paket yığılmaz: açılınca tek tam paketle yetişir
        if ((s.conn?.writeBuffer?.length || 0) > NET.maxQueued) { d.netSeq = 0; skip.push(sid); continue; }
        if (base && d.netId === this.id && d.netSeq === base) ready++;
        else { fresh.push(s); skip.push(sid); d.netId = this.id; }
        d.netSeq = seq;
      }
      const pkt = { ...head, seq, base };
      this._diffState(N, pkt, players, meta);
      N.wall[seq % N.wall.length] = performance.now();
      if (events.length) pkt.events = events;
      if (ready) (skip.length ? this.io.to(this.roomName).except(skip) : this.io.to(this.roomName)).emit('continent:state', pkt);
      if (fresh.length) {
        const all = full(seq);
        for (const s of fresh) s.emit('continent:state', all);
      }
    },
  };
  for (const k of Object.keys(methods)) Object.defineProperty(proto, k, { value: methods[k], writable: true, configurable: true });
}

module.exports = { install, UNIT_KEYS, STRUCT_KEYS };
