// Kahraman sistemi (Baş Komutan): node --test server/test/heroes.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS } = require('../blitz');
const Heroes = require('../heroes');
const { computeArmyUpkeep } = require('../economy_config');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const A = c._createPlayerEntity({ id: 'pA', token: 'tok_pA', nickname: 'pA', color: '#ff0000', isBot: false, slotIndex: 0 });
  c.status = 'running';
  return { blitz, c, A, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}

const heroesOf = (c, pid, kind = 'commander') => [...c.units.values()].filter((u) => u.ownerId === pid && u.kind === kind);

test('kayıt defteri: komutan kayıtlı, istatistik taban birimin 3 katı', () => {
  assert.ok(Heroes.isHeroKind('commander'));
  assert.ok(!Heroes.isHeroKind('knight'));
  const st = UNIT_STATS.commander;
  assert.strictEqual(st.hp, UNIT_STATS.knight.hp * 3);
  assert.strictEqual(st.dmg, UNIT_STATS.knight.dmg * 3);
  assert.ok(st.rad > UNIT_STATS.knight.rad, 'komutan daha iri');
  assert.strictEqual(st.food, 0);
  assert.throws(() => Heroes.registerHero({ kind: 'commander', baseKind: 'knight', power: 2 }), /zaten kayıtlı/);
  assert.throws(() => Heroes.registerHero({ kind: 'x_bad', baseKind: 'knight', power: 0 }), /power/);
});

test('seviye çarpanı ve yeniden doğma süresi kale seviyesiyle ölçeklenir', () => {
  const def = Heroes.getHeroDef('commander');
  assert.strictEqual(Heroes.heroLevelMult(def, 1), 1);
  assert.ok(Heroes.heroLevelMult(def, 5) > Heroes.heroLevelMult(def, 3));
  assert.ok(Heroes.heroRespawnSec(def, 5) < Heroes.heroRespawnSec(def, 1));
  assert.ok(Heroes.heroRespawnSec(def, 99) >= def.respawn.minSec);
});

test('her oyuncu tam 1 komutanla başlar; ordu sınırına ve iaşeye sayılmaz', () => {
  const { c, A, done } = makeWorld();
  try {
    const B = c._createPlayerEntity({ id: 'pB', token: 'tok_pB', nickname: 'pB', color: '#00ff00', isBot: true, slotIndex: 1 });
    assert.strictEqual(heroesOf(c, 'pA').length, 1);
    assert.strictEqual(heroesOf(c, 'pB').length, 1);
    const h = heroesOf(c, 'pA')[0];
    assert.strictEqual(h.hero, true);
    assert.strictEqual(h.maxHp, UNIT_STATS.commander.hp);
    const all = [...c.units.values()].filter((u) => u.ownerId === 'pA');
    assert.strictEqual(A.army, all.length - 1, 'komutan ordu sayısına girmez');
    assert.strictEqual(computeArmyUpkeep(all, 1), computeArmyUpkeep(all.filter((u) => !u.hero), 1));
    for (let i = 0; i < 30; i++) c._tick();
    assert.strictEqual(heroesOf(c, 'pA').length, 1, 'tik sırasında ikinci komutan doğmaz');
    assert.strictEqual(heroesOf(c, 'pB').length, 1);
    const sum = c._publicPlayerSummary(A);
    assert.strictEqual(sum.heroes.commander.alive, 1);
    assert.strictEqual(sum.heroes.commander.unitId, h.id);
    const ser = c._serializeUnits().find((s) => s.id === h.id);
    assert.strictEqual(ser.t, 'commander');
    assert.strictEqual(ser.hr, 1);
  } finally { done(); }
});

test('komutan ölünce sayaç başlar ve süre dolunca Ana Kaleden yeniden doğar', () => {
  const { c, A, done } = makeWorld();
  try {
    const h = heroesOf(c, 'pA')[0];
    const enemy = c._createUnit({ ownerId: 'wild', teamId: 'wild', kind: 'wolf', wx: h.wx + 5, wy: h.wy });
    h.hp = 1;
    c._applyUnitDamage(enemy, h, 999);
    c.units.delete(enemy.id);
    assert.ok(!c.units.has(h.id), 'ölü komutan silindi');
    c._tick();
    const rec = A.heroes.commander;
    assert.strictEqual(rec.unitId, null);
    assert.strictEqual(rec.deaths, 1);
    const wait = rec.respawnAt - c.elapsed;
    assert.ok(wait > 0 && wait <= Heroes.heroRespawnSec(Heroes.getHeroDef('commander'), A.castleLvl) + 0.01);
    assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.alive, 0);
    assert.ok(c._publicPlayerSummary(A).heroes.commander.respawnLeft > 0);
    assert.strictEqual(heroesOf(c, 'pA').length, 0);
    c.elapsed = rec.respawnAt + 0.01;
    c._tick();
    const again = heroesOf(c, 'pA');
    assert.strictEqual(again.length, 1, 'yeniden doğdu');
    assert.notStrictEqual(again[0].id, h.id);
    assert.strictEqual(A.heroes.commander.unitId, again[0].id);
    assert.strictEqual(again[0].hp, again[0].maxHp);
  } finally { done(); }
});

test('Ana Kale yükseltmesi yaşayan komutanı güçlendirir, can oranını korur', () => {
  const { c, A, done } = makeWorld();
  try {
    const h = heroesOf(c, 'pA')[0];
    const castle = A.structures.find((s) => s.code === 99);
    h.hp = Math.round(h.maxHp / 2);
    const hp0 = h.maxHp;
    castle.upg = { toLv: 3, until: 0 };
    c._completeUpgrade(A, castle);
    assert.strictEqual(A.castleLvl, 3);
    const mult = Heroes.heroLevelMult(Heroes.getHeroDef('commander'), 3);
    assert.strictEqual(h.maxHp, Math.round(hp0 * mult));
    assert.strictEqual(h.dmgMult, mult);
    assert.strictEqual(h.vetLvl, 3);
    assert.ok(Math.abs(h.hp / h.maxHp - 0.5) < 0.01);
    // Sonraki yükseltmede birikim yok: çarpan tabana göre hesaplanır
    castle.upg = { toLv: 4, until: 0 };
    c._completeUpgrade(A, castle);
    assert.strictEqual(h.maxHp, Math.round(hp0 * Heroes.heroLevelMult(Heroes.getHeroDef('commander'), 4)));
    // Yükseltmeden sonra doğan komutan da yeni seviyeyle gelir
    c.units.delete(h.id);
    c._tick();
    c.elapsed = A.heroes.commander.respawnAt + 0.01;
    c._tick();
    const h2 = heroesOf(c, 'pA')[0];
    assert.strictEqual(h2.maxHp, Math.round(UNIT_STATS.commander.hp * Heroes.heroLevelMult(Heroes.getHeroDef('commander'), 4)));
  } finally { done(); }
});

test('elenen oyuncunun komutanı yeniden doğmaz', () => {
  const { c, A, done } = makeWorld();
  try {
    const h = heroesOf(c, 'pA')[0];
    c.units.delete(h.id);
    A.eliminatedAt = c.elapsed;
    A.structures.find((s) => s.code === 99).hp = 0;
    c.elapsed += 1000;
    c._tick();
    assert.strictEqual(heroesOf(c, 'pA').length, 0);
    assert.strictEqual(Heroes.spawnHero(c, A, 'commander'), null);
  } finally { done(); }
});
