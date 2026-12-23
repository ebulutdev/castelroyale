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

const Abilities = require('./abilities');
const Control = require('./control');
const FpCombat = require('./fp_combat');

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
      // Yetenek bekleme süreleri (sn): { warcry: 0, breach: 12 }
      ab: Object.fromEntries(Object.keys(HERO_DEFS[kind].abilities || {}).map((id) => [id, Math.ceil(Abilities.abilityLeft(c, rec, id))])),
    };
  }
  return out;
}

/** Oyuncu yetenek düğmesine bastı. Yük istemcidendir: tür adı yalnız kayıtlı bir metinse kabul edilir */
function useHeroAbility(c, p, { kind = 'commander', ability, wx, wy } = {}) {
  if (typeof kind !== 'string' || !isHeroKind(kind)) return { error: 'Kahraman bulunamadı.' };
  const def = HERO_DEFS[kind];
  return Abilities.useAbility(c, p, def, _liveHeroUnit(c, p, kind), _heroRec(p, kind), ability, { wx, wy });
}

/** Dalıştaki kahramanı ilerletir; true dönerse birimin olağan yapay zekâsı bu tik atlanır */
function tickHeroDash(c, u, st, dt) {
  return u.dash ? Abilities.tickDash(c, u, st, HERO_DEFS[u.kind]?.abilities?.[u.dash.id], dt) : false;
}

// ---- Komutan gözü (control.js, fp_combat.js) ----
const FP_KIND = 'commander';

/** Oyuncu komutanının gözüne geçti (on) ya da çıktı */
function possessHero(c, p, on) {
  if (on) return Control.possess(c, p, _liveHeroUnit(c, p, FP_KIND));
  releaseHero(c, p);
  return { ok: true };
}
/** Yönetimi bırak (çıkış, kopma, ayrılma, maç sonu); yönetilmiyorsa etkisiz */
function releaseHero(c, p) {
  Control.release(c, _liveHeroUnit(c, p, FP_KIND));
}
/** Oyuncunun şu an sürdüğü komutan ya da null */
function controlledHero(c, p) {
  const u = _liveHeroUnit(c, p, FP_KIND);
  return u?.ctl ? u : null;
}
/** İstemcinin öngörü değerleri (init → config.heroControl) */
const heroControlConfig = (unitStats, radius) => ({ ...Control.controlConfig(unitStats[FP_KIND], radius), combat: FpCombat.CONFIG });

/** Bot ve bağlantısı kopan oyuncu adına yetenek kullanımı */
function botUseAbilities(c, p) {
  for (const kind of heroKinds()) Abilities.botAbilities(c, p, HERO_DEFS[kind], _liveHeroUnit(c, p, kind), _heroRec(p, kind));
}

// ---- Süreli etkilerin çarpanları (blitz.js her birim için sorar: tek alan karşılaştırması, ayırma yok) ----
const tune = (type) => Object.values(HERO_DEFS).flatMap((d) => Object.values(d.abilities || {})).find((a) => a.type === type) || {};
const CRY = tune('warcry'), WALL = tune('shieldwall'), RALLY = tune('rally');
/** Nara etkisindeki askerin saldırı hızı çarpanı */
const CRY_ATK_SPEED = Math.max(1, CRY.atkSpeed || 1);
const CRY_MOVE = CRY.moveSpeed || 1, WALL_MOVE = WALL.moveSpeed || 1, RALLY_MOVE = RALLY.moveSpeed || 1;
const WALL_DMG = WALL.dmgTaken ?? 1, WALL_ARROW = WALL.arrowTaken ?? WALL_DMG;

/** Boruyla verilen emir hâlâ geçerli mi: süresi dolmadı ve asker başka emir almadı */
const isRallied = (c, u) => u.ralUntil > c.elapsed && u.ralSeq === u.cmdSeq;

/** Yürüyüş hızı çarpanı: nara ve boru hızlandırır (üst üste binmez, güçlüsü sayılır), kalkan duvarı yavaşlatır.
 *  Gözle sürülen komutana uygulanmaz: hızı istemci de öngörür (control.js → tickControl). */
function moveMult(c, u) {
  const now = c.elapsed;
  let m = u.cryUntil > now ? CRY_MOVE : 1;
  if (RALLY_MOVE > m && isRallied(c, u)) m = RALLY_MOVE;
  return u.wallUntil > now ? m * WALL_MOVE : m;
}

/** Kalkan duvarındaki birimin aldığı hasar; ok kalkanda kalırsa istemciye bildirilir */
function wallDamage(c, u, dmg, isRanged) {
  if (!(u.wallUntil > c.elapsed)) return dmg;
  if (isRanged) c._pushEvent({ type: 'arrowBlock', unitId: u.id, x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)) });
  return Math.max(1, Math.round(dmg * (isRanged ? WALL_ARROW : WALL_DMG)));
}

/** İstemci arayüzü için yetenek tanımları: { commander: { warcry: {...}, breach: {...} } } */
const abilityConfig = () => Object.fromEntries(heroKinds().map((k) => [k, HERO_DEFS[k].abilities || {}]));

module.exports = {
  useHeroAbility,
  tickHeroDash,
  possessHero,
  releaseHero,
  controlledHero,
  heroControlConfig,
  heroInput: Control.heroInput,
  tickControl: Control.tickControl,
  controlFields: Control.controlFields,
  botUseAbilities,
  abilityConfig,
  isRallied,
  moveMult,
  wallDamage,
  CRY_ATK_SPEED,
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
