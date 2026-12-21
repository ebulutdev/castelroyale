// Kurt Kapanı kuralları: node --test server/test/traps.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, zoneAtLogical } = require('../blitz');
const { TRAP_CONFIG } = require('../economy_config');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const A = c._createPlayerEntity({ id: 'pA', token: 'tok_pA', nickname: 'pA', color: '#ff0000', isBot: false, slotIndex: 0 });
  return { blitz, c, A, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}

// Oyuncu bölgesinde yürünebilir, binalardan uzak bir nokta
function freeSpot(c, zid, skip = []) {
  const z = c.continent.zones[zid];
  for (let r = 30; r <= 160; r += 6) {
    for (let a = 0; a < Math.PI * 2; a += 0.3) {
      const x = z.cx + Math.cos(a) * r, y = z.cy + Math.sin(a) * r;
      if (zoneAtLogical(c.continent, x, y) !== zid || c.nav.isTerrainBlocked(x, y, false)) continue;
      if (c._minPlazaStructMargin(x, y) < 8) continue;
      if (skip.some((s) => Math.hypot(s.x - x, s.y - y) < 20)) continue;
      return { x, y };
    }
  }
  return null;
}

test('kapan: kendi bölgene kurulur, kaynak düşer, başkasının bölgesine kurulmaz', () => {
  const { c, A, done } = makeWorld();
  try {
    A.gold = 500; A.wood = 500;
    const zid = A.homeZoneId;
    const spot = freeSpot(c, zid);
    assert.ok(spot, 'boş nokta bulunmalı');
    const res = c.handlePlaceTrap('pA', { wx: spot.x, wy: spot.y });
    assert.ok(res.ok, res.error);
    assert.strictEqual(A.gold, 500 - TRAP_CONFIG.cost.gold);
    assert.strictEqual(A.wood, 500 - TRAP_CONFIG.cost.wood);
    // Aynı noktaya ikinci kapan yok
    assert.ok(c.handlePlaceTrap('pA', { wx: spot.x + 2, wy: spot.y }).error);
    // Sahipsiz bölge
    const foreign = c.continent.zones.findIndex((z, i) => c.zoneOwners[i] === null && z.biome !== 'lake_fish');
    const fz = c.continent.zones[foreign];
    assert.ok(c.handlePlaceTrap('pA', { wx: fz.cx, wy: fz.cy }).error);
    // Bölge sınırı
    const spots = [spot];
    for (let i = 1; i < TRAP_CONFIG.maxPerZone; i++) {
      const s2 = freeSpot(c, zid, spots);
      spots.push(s2);
      assert.ok(c.handlePlaceTrap('pA', { wx: s2.x, wy: s2.y }).ok);
    }
    const s5 = freeSpot(c, zid, spots);
    assert.match(c.handlePlaceTrap('pA', { wx: s5.x, wy: s5.y }).error, /en fazla/);
  } finally { done(); }
});

test('kapan: kurt basınca yaralanır (ölmez), kıstırılır; kapan yeniden kurulur', () => {
  const { c, A, done } = makeWorld();
  try {
    A.gold = 500; A.wood = 500;
    const zid = A.homeZoneId;
    const spot = freeSpot(c, zid);
    const { trap } = c.handlePlaceTrap('pA', { wx: spot.x, wy: spot.y });
    const wolf = [...c.units.values()].find((u) => u.ownerId === 'wild');
    assert.ok(wolf, 'haritada kurt olmalı');
    wolf.wx = trap.wx + 3; wolf.wy = trap.wy;
    wolf.hp = 30;
    assert.ok(c._springTrapOn(wolf));
    assert.strictEqual(wolf.hp, 1, 'kapan tek başına öldürmez');
    assert.ok(wolf.trappedUntil > c.elapsed);
    assert.strictEqual(A.traps[0].armed, false);
    assert.ok(c.pendingEvents.some((e) => e.type === 'trapSnap' && e.trapId === trap.id));
    // Kapanmış kapan ikinci kez tetiklenmez
    wolf.trappedUntil = 0;
    assert.ok(!c._springTrapOn(wolf));
    // Süre dolunca yeniden kurulur
    c.elapsed += TRAP_CONFIG.rearmSec + 0.1;
    c._tickTraps();
    assert.strictEqual(A.traps[0].armed, true);
    // Bölge elden çıkınca kapan sökülür
    c.zoneOwners[zid] = null;
    c._tickTraps();
    assert.strictEqual(A.traps.length, 0);
  } finally { done(); }
});
