// Baş kopması (server/heroes/behead.js): node --test server/test/death_cut.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager } = require('../blitz');
const { beheads, CHANCE } = require('../heroes/behead');

function world(fn) {
  const io = { sockets: { sockets: new Map() }, to: () => ({ emit() {} }), emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  c._createPlayerEntity({ id: 'pA', token: 'tA', nickname: 'pA', color: '#ff0000', isBot: false, slotIndex: 0 });
  c._createPlayerEntity({ id: 'pB', token: 'tB', nickname: 'pB', color: '#00ff00', isBot: false, slotIndex: 4 });
  c.status = 'running'; c.botsSpawned = true;
  const hero = [...c.units.values()].find((u) => u.ownerId === 'pA' && u.kind === 'commander');
  const make = (kind, ownerId, x = 12) => c._createUnit({ ownerId, teamId: ownerId, kind, wx: hero.wx + x, wy: hero.wy });
  /** n düşmanı öldürür, kaç başın koptuğunu ve ölüm olaylarını döner */
  const kill = (n, by, kind, args = []) => {
    const from = c.pendingEvents.length;
    for (let i = 0; i < n; i++) c._applyUnitDamage(by, make(kind, 'pB'), 1e6, ...args);
    const ev = c.pendingEvents.slice(from).filter((e) => e.type === 'death');
    assert.strictEqual(ev.length, n);
    return ev.filter((e) => e.cut).length;
  };
  try { fn({ c, hero, make, kill }); } finally { blitz.continents?.clear?.(); }
}

test('savuran öldürücü darbe piyadenin başını ara sıra koparır, oran CHANCE kadardır', () => world(({ hero, kill }) => {
  const N = 600, near = (n, p) => assert.ok(Math.abs(n / N - p) < 0.06, `${n}/${N}, beklenen ${p}`);
  near(kill(N, hero, 'soldier', [false, 'arrow', { blow: 'sweep' }]), CHANCE.sweep);
  near(kill(N, hero, 'archer', [false, 'arrow', { blow: 'strong' }]), CHANCE.strong);
}));

test('saplama, ok, kış, atlı ve kurt: baş kopmaz', () => world(({ c, hero, make, kill }) => {
  hero.ctl = {};                                                         // yönetilen komutan, savurmayan darbe
  assert.strictEqual(kill(200, hero, 'soldier'), 0);
  delete hero.ctl;
  assert.strictEqual(kill(200, hero, 'soldier', [true]), 0);
  assert.strictEqual(kill(200, make('soldier', 'pA'), 'soldier'), 0);    // sıradan er
  assert.strictEqual(kill(200, null, 'soldier'), 0);
  for (const k of ['knight', 'wolf']) assert.strictEqual(kill(200, hero, k, [false, 'arrow', { blow: 'strong' }]), 0);
  assert.ok(kill(200, make('knight', 'pA'), 'paladin', [false, 'arrow', { charged: true }]) > 20);    // atlı hücumu koparabilir
}));

test('sağ kalanın başı kopmaz; karar aynı birim için hep aynıdır ve hasarı değiştirmez', () => world(({ c, hero, make }) => {
  for (let i = 0; i < 100; i++) {
    const u = make('soldier', 'pB'), hp = u.hp;
    const a = c._applyUnitDamage(hero, u, 1, false, 'arrow', { blow: 'strong' }), v = make('soldier', 'pB'), b = c._applyUnitDamage(hero, v, 1);
    assert.strictEqual(a, b); assert.ok(u.hp < hp && !u.beheaded);
    const dead = { id: u.id, kind: 'soldier', hp: 0 };
    assert.strictEqual(beheads(dead, 'strong'), beheads({ ...dead }, 'strong'));
    assert.strictEqual(beheads(dead, ''), false);
  }
}));
