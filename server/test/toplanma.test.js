// Askerin kendi bölgesinde dizilmesi, savaştan sonra üssüne dönmesi ve bölgede tek karakol: node --test server/test/toplanma.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, isoToLogical, worldToIso, zoneAtLogical } = require('../blitz');

function kur() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer); c.status = 'running';
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1); mk('pC', 4);
  for (const d of c.wolfDens) d.destroyed = true;
  for (const u of [...c.units.values()]) if (u.ownerId === 'wild') c.units.delete(u.id);
  return {
    c, A, B, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); },
    kos(sec) { const end = c.elapsed + sec; while (c.elapsed < end) { for (const p of c.players.values()) p.food = p.wood = p.gold = 999; c._tick(); } },
    of: (p) => [...c.units.values()].filter((u) => u.ownerId === p.id && u.kind !== 'commander'),
    komsu: (p) => c.continent.zones[p.homeZoneId].neighbors.find((n) => c.zoneOwners[n] === null && c.continent.zones[n].biome !== 'lake_fish'),
  };
}
/** Ön tarafı bölge sınırına dayanan kışla yerleri: 34 birim önü komşu bölgeye düşer */
function sinirYerleri(c, enCok) {
  const out = [];
  for (const z of c.continent.zones) {
    if (z.isSpawn || z.biome === 'lake_fish' || c.zoneOwners[z.id]) continue;
    const g = worldToIso(z.cx * 5, z.cy * 5), a = c._getZoneFrontAngle(z.id);
    for (let ox = -24; ox <= 24 && out.length < enCok; ox += 3) for (let oy = -24; oy <= 24; oy += 3) {
      const gx = g.gx + ox, gy = g.gy + oy;
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([x, y]) => { const l = isoToLogical(gx + x, gy + y); return !c.cellOcc.has(`${gx + x},${gy + y}`) && zoneAtLogical(c.continent, l.lx, l.ly) === z.id && !c.nav.isTerrainBlocked(l.lx, l.ly, false); })) continue;
      const l = isoToLogical(gx + 0.5, gy + 0.5);
      if (zoneAtLogical(c.continent, l.lx + Math.cos(a) * 34, l.ly + Math.sin(a) * 34) === z.id) continue;
      out.push({ z: z.id, gx, gy }); break;
    }
  }
  return out;
}
function kisla(c, p, zid, gx, gy) {
  const st = { id: c.nextStructId++, zoneId: zid, gx, gy, code: 11, kind: 'knight', level: 1, hp: 700, maxHp: 700, _trainAcc: 0, _eliteAcc: 0, _atkTimer: 0, healAt: 0, gate: 0 };
  c.zoneOwners[zid] = p.id; p.structures.push(st); c._occupyStruct(st, p.id); c.nav.markDirty();
  return st;
}
function bas(c, p, st, n) {
  const d = c._pickSpawnDoor(st, p.id, p.teamId), us = [];
  for (let i = 0; i < n; i++) { const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'knight', wx: d.wx, wy: d.wy, squad: 3 }); c._assignLocalCampSlot(p, st, u); us.push(u); }
  return us;
}

test('sınıra dayalı kışlanın askerleri kendi bölgesinde dizilir', () => {
  const w = kur(), { c, A } = w, yer = sinirYerleri(c, 8);
  assert.ok(yer.length >= 4, `sınır yeri: ${yer.length}`);
  for (const { z, gx, gy } of yer) {
    const st = kisla(c, A, z, gx, gy), us = bas(c, A, st, 6);
    w.kos(15);
    for (const u of us) assert.strictEqual(zoneAtLogical(c.continent, u.wx, u.wy), z, `bölge ${z}, ${gx},${gy}`);
    for (const u of us) c.units.delete(u.id);
    A.structures.splice(A.structures.indexOf(st), 1); c._freeStruct(st); c.zoneOwners[z] = null; c.nav.markDirty();
  }
  w.done();
});

test('emir almamış garnizon askeri dövüşten sonra meydandaki yerine döner', () => {
  const w = kur(), { c, A } = w;
  w.kos(3);
  const u = w.of(A).find((q) => q.isGarrisoned), ev = c.continent.zones[A.homeZoneId];
  assert.ok(u);
  // Düşman, askerin gördüğü yerde belirir: asker kovalar, vurur, sonra dönmesi gerekir
  const uz = c.nav.findNearestWalkable(A.rallyWx + (ev.cx - A.rallyWx) * 0.8 + 60, A.rallyWy + (ev.cy - A.rallyWy) * 0.8 + 60, false, A.teamId, 12, A.homeZoneId);
  const e = c._createUnit({ ownerId: 'pB', teamId: w.B.teamId, kind: 'soldier', wx: uz.wx, wy: uz.wy, squad: 1 });
  e.isGarrisoned = false; e.homeCampId = null; e.hp = 60;
  let savasti = false; const end = c.elapsed + 30;
  while (c.elapsed < end) { c._tick(); if (w.of(A).some((q) => c._fighting(q))) savasti = true; }
  assert.ok(savasti && !c.units.has(e.id), 'dövüş oldu ve bitti');
  for (const q of w.of(A)) {
    assert.ok(q.isGarrisoned, 'garnizondan kopmadı');
    assert.ok(Math.hypot(q.wx - A.rallyWx, q.wy - A.rallyWy) < 75, `meydana uzaklık ${Math.hypot(q.wx - A.rallyWx, q.wy - A.rallyWy).toFixed(0)}`);
  }
  w.done();
});

test('oyuncunun gönderdiği asker emir yerinde kalır, eve çağrılmaz', () => {
  const w = kur(), { c, A } = w, zid = w.komsu(A), z = c.continent.zones[zid];
  const us = w.of(A);
  c.handleCommandUnits('pA', { unitIds: us.map((u) => u.id), wx: z.cx, wy: z.cy });
  w.kos(35);
  for (const u of us) assert.strictEqual(u.zoneId, zid);
  w.done();
});

test('bölgesi elden giden kışlanın askeri orada beklemez, Ana Kaleye döner', () => {
  const w = kur(), { c, A } = w, zid = w.komsu(A), z = c.continent.zones[zid], g = worldToIso(z.cx * 5, z.cy * 5);
  const st = kisla(c, A, zid, g.gx, g.gy), us = bas(c, A, st, 4);
  w.kos(8);
  c.zoneOwners[zid] = null;
  w.kos(40);
  for (const u of us) { assert.ok(u.isGarrisoned); assert.strictEqual(u.zoneId, A.homeZoneId); }
  w.done();
});

test('bölgede tek karakol olur; kalesi düşen oyuncunun karakolu ortadan kalkar', () => {
  const w = kur(), { c, A, B } = w, zid = w.komsu(A), z = c.continent.zones[zid], g = worldToIso(z.cx * 5, z.cy * 5);
  c.elapsed = 500;
  c.zoneOwners[z.neighbors.find((n) => n !== A.homeZoneId && c.zoneOwners[n] === null)] = B.id;
  const dik = (p) => {
    p.food = p.wood = p.gold = 9999;
    let r;
    for (let ox = -12; ox <= 12; ox++) for (let oy = -12; oy <= 12; oy++) {
      const l = isoToLogical(g.gx + ox + 0.5, g.gy + oy + 0.5);
      if (zoneAtLogical(c.continent, l.lx, l.ly) !== zid) continue;
      r = c.handleBuildCamp(p.id, { code: 17, gx: g.gx + ox, gy: g.gy + oy }); if (r.ok) return null;
    }
    return r.error;
  };
  const say = () => [...c.players.values()].flatMap((p) => p.structures.filter((s) => s.code === 17 && s.zoneId === zid).map(() => p.id));
  assert.strictEqual(dik(B), null);
  assert.ok(dik(B), 'aynı oyuncu ikinciyi kuramaz');
  assert.ok(dik(A), 'başkası da kuramaz');
  assert.deepStrictEqual(say(), ['pB']);
  const kale = B.structures.find((s) => s.code === 99); kale.hp = 1;
  c._applyStructureDamage({ ownerId: A.id, teamId: A.teamId, wx: 0, wy: 0, kind: 'paladin' }, B, kale, 500);
  assert.ok(B.eliminatedAt !== null);
  assert.deepStrictEqual(say(), [], 'kalesi düşenin karakolu kalkar');
  assert.strictEqual(dik(A), null);
  assert.deepStrictEqual(say(), ['pA']);
  w.done();
});

for (const [ad, emir] of [['dur', (c, unitIds) => c.handleStopUnits('pA', { unitIds })], ['savun', (c, unitIds) => c.handleSetStance('pA', { unitIds, stance: 'defensive' })]]) {
  test(`${ad}: dövüşmüş garnizon askeri olduğu yerde kalır, üssüne yürümez`, () => {
    const w = kur(), { c, A } = w, z = c.continent.zones[A.homeZoneId];
    w.kos(3);
    const us = w.of(A).filter((q) => q.isGarrisoned);
    assert.ok(us.length);
    // Askerler meydandan uzakta, dövüş az önce bitmiş
    const uz = c.nav.findNearestWalkable(A.rallyWx + (z.cx - A.rallyWx) * 0.8 + 60, A.rallyWy + (z.cy - A.rallyWy) * 0.8 + 60, false, A.teamId, 12, A.homeZoneId);
    us.forEach((u, i) => { u.wx = u.targetWx = u.anchorWx = uz.wx + (i % 3) * 9; u.wy = u.targetWy = u.anchorWy = uz.wy + Math.floor(i / 3) * 9; u.path = null; u.moveOrder = false; u.fightAt = c.elapsed; });
    assert.ok(Math.hypot(uz.wx - A.rallyWx, uz.wy - A.rallyWy) > 40, 'sınama meydandan uzak yer ister');
    assert.ok(!emir(c, us.map((u) => u.id)).error);
    const yer = us.map((u) => [u.wx, u.wy]);
    w.kos(20);
    us.forEach((u, i) => assert.ok(Math.hypot(u.wx - yer[i][0], u.wy - yer[i][1]) < 15, `kayma ${Math.hypot(u.wx - yer[i][0], u.wy - yer[i][1]).toFixed(0)}`));
    w.done();
  });
}
