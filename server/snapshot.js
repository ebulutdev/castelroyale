// Yayın katmanı: istemciye giden bütün maç verisi burada kurulur (blitz.js install ile sınıfa ekler; "this" maçtır).
// Ağ ayarları (tik, yayın sıklığı, fark paketi) server/net_config.js'tedir.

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
        out.push({
          id: u.id,
          o: u.ownerId,
          t: u.kind,
          x: Number(u.wx.toFixed(1)),
          y: Number(u.wy.toFixed(1)),
          hp: Math.ceil(u.hp),
          mhp: u.maxHp,
          s: (u.trappedUntil || 0) > this.elapsed ? 'trapped' : u.hurtUntil > this.elapsed ? 'hurt' : u.state,
          fx: Number(u.fx.toFixed(2)),
          fy: Number(u.fy.toFixed(2)),
          sq: u.squad || 0,
          st: u.stance === 'defensive' ? 'd' : u.stance === 'retreat' ? 'r' : 'a',
          fm: u.forceMove ? 1 : 0,
          wk: u.winterSick ? 1 : 0,
          hs: u.regenState || 0,
          vl: u.vetLvl || 1,
          z: u.zoneId,
          ...(u.hero ? { hr: 1 } : null),
          ...((u.cryUntil || 0) > this.elapsed ? { cr: 1 } : null),
          ...(u.ctl ? Heroes.controlFields(this, u) : null),
        });
      }
      return out;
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

    _broadcastState(dtMs) {
      const srvTs = Date.now();
      const players = {};
      const structures = [];
      const econMult = this.season === 'summer' ? 2.0 : this.season === 'winter' ? 0.85 : 1.0;

      for (const p of this.players.values()) {
        const rates = this._computeRates(p);
        p.army = this._countPlayerUnits(p.id);
        const outposts = p.structures.filter((s) => s.code === 17 && s.hp > 0).length;
        players[p.id] = {
          ...this._publicPlayerSummary(p),
          gold: Math.floor(p.gold), food: Math.floor(p.food), wood: Math.floor(p.wood),
          storageCap: getStorageCap(p.castleLvl),
          starving: !!p.starving,
          outpostCount: outposts,
          rates: { gold: Number(rates.gold.toFixed(1)), food: Number(rates.food.toFixed(1)), wood: Number(rates.wood.toFixed(1)) },
          scoutLvl: p.scoutLvl,
          scoutRangeKm: BLITZ_CONFIG.scoutRangeKm[p.scoutLvl] || 3,
          castleUpgradingLeft: p.castleUpgradingUntil > this.elapsed ? Number((p.castleUpgradingUntil - this.elapsed).toFixed(1)) : 0,
        };
        for (const s of p.structures) {
          const sv = {
            id: s.id, zoneId: s.zoneId, gx: s.gx, gy: s.gy, code: s.code, kind: s.kind,
            level: s.level, hp: Math.ceil(s.hp), maxHp: s.maxHp, ownerId: p.id,
          };
          // Devam eden yükseltme: [hedefSeviye|hedefKademe, kalanSn (oyun sn), toplamSn]
          if (s.upg) {
            sv.ug = [s.upg.toLv || s.upg.toCode, Number(Math.max(0, s.upg.until - this.elapsed).toFixed(1)), s.upg.dur];
          }
          if (s.selfHeal) sv.sh = 1; // karakol kendini onarıyor (istemci sıcak onarım parıltısı gösterir)
          structures.push(sv);
        }
      }

      const events = this.pendingEvents.length ? this.pendingEvents.splice(0, this.pendingEvents.length) : [];

      this.io.to(this.roomName).emit('continent:state', {
        continentId: this.id, srvTs, dtMs, status: this.status,
        elapsed: Number(this.elapsed.toFixed(2)),
        timeLeft: Math.max(0, Number((this.cfg.matchDur - this.elapsed).toFixed(1))),
        peaceLeft: Math.max(0, Number((this.cfg.peaceDur - this.elapsed).toFixed(1))),
        finale: this.finaleActive ? 1 : 0,
        season: this.season, seasonProgress: Number(this.seasonProgress.toFixed(3)),
        lakesFrozen: this.lakesFrozen, stormRing: this.stormRing, leaderId: this.leaderId,
        slots: this.slots, zoneOwners: this.zoneOwners, contestedZones: [...this.contestedZones],
        players, structures, units: this._serializeUnits(), wolfDens: this._serializeWolfDens(),
        alliances: this._serializeAlliances(),
        allianceProposals: this._serializeAllianceProposals(),
        events,
      });
    },
  };
  for (const k of Object.keys(methods)) Object.defineProperty(proto, k, { value: methods[k], writable: true, configurable: true });
}

module.exports = { install };
