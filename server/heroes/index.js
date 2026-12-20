// Kahraman Sistemi — modüler, genişletilebilir kahraman birlikleri.
//
// Her kahraman server/heroes/<ad>.js içinde düz bir tanım nesnesidir (bkz. commander.js). Bu modül:
//   1) Tanımları doğrular ve kayıt defterine alır (HERO_DEFS),
//   2) Taban birimden türetilmiş birim istatistiklerini üretir (UNIT_STATS / UNIT_RANGES / iaşe / ödül tablolarına eklenir),
//   3) Oyun döngüsü kancalarını sağlar: oyuncu kurulumu, her tik ölüm/yeniden doğma, Ana Kale yükseltmesi, istemci özeti.
//
// Kancalar BlitzContinent örneği (c) üzerinden yalnızca şu metotları kullanır:
//   c._pickSpawnDoor(st, ownerId, teamId) · c._createUnit({...}) · c._assignGarrisonSlot(p, u) · c._pushEvent(ev)
//   ve alanlar c.units (Map), c.elapsed (sn), c.hasBurst.

const HERO_FILES = ['./commander'];

const HERO_DEFS = {};

function registerHero(def) {
  if (!def || typeof def.kind !== 'string' || !def.kind) throw new Error('Kahraman tanımı: kind gerekli');
  if (HERO_DEFS[def.kind]) throw new Error(`Kahraman zaten kayıtlı: ${def.kind}`);
  if (typeof def.baseKind !== 'string') throw new Error(`${def.kind}: baseKind gerekli`);
  if (!(Number(def.power) > 0)) throw new Error(`${def.kind}: power > 0 olmalı`);
  HERO_DEFS[def.kind] = Object.freeze({
    label: def.kind,
    stats: {},
    perCastleLevel: 0,
    respawn: { baseSec: 45, perLevelSec: 0, minSec: 10 },
    squad: 0,
    upkeep: 0,
    countsTowardArmy: false,
    bounty: { gold: 0, food: 0, score: 0 },
    ...def,
  });
  return HERO_DEFS[def.kind];
}

for (const f of HERO_FILES) registerHero(require(f));

const heroKinds = () => Object.keys(HERO_DEFS);
const isHeroKind = (kind) => Object.prototype.hasOwnProperty.call(HERO_DEFS, kind);
const getHeroDef = (kind) => HERO_DEFS[kind] || null;

/** Taban birim istatistiklerinden kahraman istatistiği (UNIT_STATS satırı) üretir. */
function buildHeroUnitStats(def, baseStats) {
  const b = baseStats[def.baseKind];
  if (!b) throw new Error(`${def.kind}: taban birim bulunamadı (${def.baseKind})`);
  const s = def.stats || {};
  return {
    label: def.label,
    speed: s.speed ?? b.speed,
    rad: Number(((b.rad || 7) * (s.radMult ?? 1)).toFixed(2)),
    range: b.range + (s.rangeAdd ?? 0),
    aggro: b.aggro + (s.aggroAdd ?? 0),
    hp: Math.round(b.hp * def.power),
    dmg: Math.round(b.dmg * def.power),
    atkCd: s.atkCd ?? b.atkCd,
    food: 0,
    ranged: !!b.ranged,
    hero: true,
  };
}

/**
 * Kayıtlı tüm kahramanları sunucu tablolarına ekler (blitz.js açılışında bir kez çağrılır).
 * unitStats: UNIT_STATS · unitRanges: COMBAT_MATH.UNIT_RANGES · upkeep: UPKEEP_PER_UNIT · bounty: KILL_BOUNTY
 */
function installHeroTables({ unitStats, unitRanges = null, upkeep = null, bounty = null }) {
  for (const def of Object.values(HERO_DEFS)) {
    const st = buildHeroUnitStats(def, unitStats);
    unitStats[def.kind] = st;
    if (unitRanges) unitRanges[def.kind] = { range: st.range, aggro: st.aggro, rad: st.rad, speed: st.speed };
    if (upkeep) upkeep[def.kind] = def.upkeep;
    if (bounty) bounty[def.kind] = { ...def.bounty };
  }
}

/** Ana Kale seviyesine göre kahraman güç çarpanı (can ve hasar). */
function heroLevelMult(def, castleLvl) {
  const lvl = Math.max(1, Math.floor(castleLvl) || 1);
  return 1 + (lvl - 1) * (def.perCastleLevel || 0);
}

/** Ana Kale seviyesine göre yeniden doğma süresi (sn). */
function heroRespawnSec(def, castleLvl) {
  const r = def.respawn || {};
  const lvl = Math.max(1, Math.floor(castleLvl) || 1);
  return Math.max(r.minSec ?? 0, (r.baseSec ?? 45) + (lvl - 1) * (r.perLevelSec ?? 0));
}

/** Ordu sınırı / iaşe / skor sayımına girer mi? */
function countsTowardArmy(u) {
  const def = u && HERO_DEFS[u.kind];
  return !def || !!def.countsTowardArmy;
}

const aliveCastle = (p) => p.structures.find((s) => s.code === 99 && s.hp > 0) || null;

function _heroRec(p, kind) {
  if (!p.heroes) p.heroes = {};
  if (!p.heroes[kind]) p.heroes[kind] = { unitId: null, respawnAt: 0, deaths: 0 };
  return p.heroes[kind];
}

function _liveHeroUnit(c, p, kind) {
  const rec = p.heroes && p.heroes[kind];
  if (!rec || rec.unitId == null) return null;
  const u = c.units.get(rec.unitId);
  return u && u.hp > 0 && u.ownerId === p.id && u.kind === kind ? u : null;
}

/** Kahramanı Ana Kale kapısında doğurur; kale yoksa/oyuncu elendiyse null. */
function spawnHero(c, p, kind) {
  const def = HERO_DEFS[kind];
  if (!def || p.eliminatedAt) return null;
  const castle = aliveCastle(p);
  if (!castle) return null;
  const rec = _heroRec(p, kind);
  const pt = c._pickSpawnDoor(castle, p.id, p.teamId);
  const u = c._createUnit({
    ownerId: p.id, teamId: p.teamId, kind, wx: pt.wx, wy: pt.wy, squad: def.squad,
    vetLvl: p.castleLvl, statMult: heroLevelMult(def, p.castleLvl),
  });
  u.hero = true;
  c._assignGarrisonSlot(p, u);
  rec.unitId = u.id;
  rec.respawnAt = 0;
  c._pushEvent({ type: 'heroSpawn', kind, ownerId: p.id, x: Number(pt.wx.toFixed(1)), y: Number(pt.wy.toFixed(1)) });
  c.hasBurst = true;
  return u;
}

/** Oyuncu kurulurken: tüm kahramanlarını Ana Kalede hazır et. */
function initPlayerHeroes(c, p) {
  p.heroes = {};
  for (const kind of heroKinds()) spawnHero(c, p, kind);
}

/** Her tik (oyuncu ekonomisi döngüsünde): ölen kahramana sayaç kur, süresi dolanı yeniden doğur. */
function tickPlayerHeroes(c, p) {
  if (p.eliminatedAt) return;
  for (const kind of heroKinds()) {
    const def = HERO_DEFS[kind];
    const rec = _heroRec(p, kind);
    if (_liveHeroUnit(c, p, kind)) continue;
    if (rec.unitId != null) {
      // Az önce öldü (birim haritadan silindi): yeniden doğma sayacını başlat
      rec.unitId = null;
      rec.deaths++;
      rec.respawnAt = c.elapsed + heroRespawnSec(def, p.castleLvl);
      c._pushEvent({ type: 'heroDown', kind, ownerId: p.id, respawnIn: Math.round(rec.respawnAt - c.elapsed) });
      c.hasBurst = true;
    } else if (c.elapsed >= rec.respawnAt) {
      spawnHero(c, p, kind);
    }
  }
}

/** Ana Kale yükseltmesi bitince: yaşayan kahramanları yeni seviyeye taşı (can oranı korunur). */
function onCastleLevelUp(c, p) {
  for (const kind of heroKinds()) {
    const u = _liveHeroUnit(c, p, kind);
    if (!u) continue;
    const def = HERO_DEFS[kind];
    const mult = heroLevelMult(def, p.castleLvl);
    const baseHp = Math.round(u.maxHp / (u.dmgMult || 1));
    const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
    u.dmgMult = mult;
    u.maxHp = Math.round(baseHp * mult);
    u.hp = Math.max(1, Math.round(ratio * u.maxHp));
    u.vetLvl = Math.max(1, Math.min(5, p.castleLvl));
  }
}

/** İstemciye giden oyuncu özeti: { kind: { alive, unitId, respawnLeft, lvl } } */
function heroSummary(c, p) {
  const out = {};
  for (const kind of heroKinds()) {
    const rec = p.heroes && p.heroes[kind];
    const u = _liveHeroUnit(c, p, kind);
    out[kind] = {
      alive: u ? 1 : 0,
      unitId: u ? u.id : null,
      respawnLeft: !u && rec ? Math.max(0, Math.ceil(rec.respawnAt - c.elapsed)) : 0,
      lvl: Math.max(1, Math.min(5, p.castleLvl || 1)),
    };
  }
  return out;
}

module.exports = {
  HERO_DEFS,
  registerHero,
  heroKinds,
  isHeroKind,
  getHeroDef,
  buildHeroUnitStats,
  installHeroTables,
  heroLevelMult,
  heroRespawnSec,
  countsTowardArmy,
  spawnHero,
  initPlayerHeroes,
  tickPlayerHeroes,
  onCastleLevelUp,
  heroSummary,
};
