// İttifak bozma kuralları: iki taraftan birinin askeri ötekinin toprağındayken bozulmaz, bozulunca 30 sn iki taraf da saldıramaz.
// node --test server/test/ittifak_bozma.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, worldToIso } = require('../blitz');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ players: 3, opts: { botFill: false } });
  clearTimeout(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1), C = mk('pC', 2);
  c.units.clear(); c.wolfDens.length = 0; c.elapsed = 100;
  return { c, A, B, C, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}
function ally(c, from, to) {
  assert.ok(c.handleProposeAlliance(from.id, { targetPlayerId: to.id }).ok);
  const prop = [...c.allianceProposals.values()][0];
  for (const v of [...prop.requiredVoters]) c.handleRespondAlliance(v, { proposalId: prop.id, accept: true });
  assert.strictEqual(from.teamId, to.teamId, 'ittifak kurulmalı');
}
function put(c, p, zid, n = 8) {
  const z = c.continent.zones[zid], out = [];
  for (let i = 0; i < n; i++) {
    const w = c.nav.findNearestWalkable(z.cx + (i % 4) * 16 - 24, z.cy + ((i / 4) | 0) * 16 + 30, false);
    const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'soldier', wx: w.wx, wy: w.wy });
    assert.strictEqual(u.zoneId, zid); out.push(u);
  }
  return out;
}
const castleOf = (p) => p.structures.find((s) => s.code === 99);
const run = (c, sec) => { for (let t = 0; t < sec - 1e-6; t += 0.1) { c.elapsed += 0.1; c._tickUnits(0.1); c._tickTowers(0.1); } };
const ids = (us) => us.map((u) => u.id);

test('müttefik toprağında asker varken ittifak bozulmaz, asker çekilince bozulur', () => {
  const w = makeWorld(), { c, A, B } = w;
  ally(c, A, B);
  const us = put(c, A, B.homeZoneId, 3);
  const r = c.handleBreakAlliance(A.id);
  assert.match(r.error, /3 askerini çek \(pB\)/);
  assert.strictEqual(A.teamId, B.teamId, 'ittifak sürmeli');
  for (const u of us) c.units.delete(u.id);
  put(c, A, A.homeZoneId, 3);
  assert.ok(c.handleBreakAlliance(A.id).ok);
  assert.notStrictEqual(A.teamId, B.teamId);
  w.done();
});

const ticks = (c, sec, stop) => { let t = 0; for (; t < sec - 1e-6; t += 0.1) { c.elapsed += 0.1; c._tickUnits(0.1); c._tickAlliances(0.1); if (stop?.()) break; } return t; };

test('ev sahibi ayrılınca misafir askerler kendi ana kalesine döner, çıktıkları anda ittifak bozulur', () => {
  const w = makeWorld(), { c, A, B } = w;
  ally(c, A, B);
  const us = put(c, A, B.homeZoneId), r = c.handleBreakAlliance(B.id);
  assert.ok(r.pending && r.guests === 8, JSON.stringify(r));
  assert.strictEqual(A.teamId, B.teamId, 'askerler içerideyken ittifak sürer');
  // Durdurma emri dönüşü iptal etmez
  const t = ticks(c, 29, () => { c.handleSetStance(A.id, { unitIds: ids(us), stance: 'defensive' }); return A.teamId !== B.teamId; });
  assert.ok(t < 28, `yürüyerek çıkmalılar (${t.toFixed(1)} sn)`);
  assert.ok(us.every((u) => c.zoneOwners[u.zoneId] !== B.id && u.hp === u.maxHp));
  assert.ok(c._truceLeft(A.id, B.id) > 29);
  w.done();
});

test('süre dolunca içeride kalan asker kalesine alınır ve ittifak bozulur', () => {
  const w = makeWorld(), { c, A, B } = w;
  ally(c, A, B);
  const us = put(c, A, B.homeZoneId, 4);
  assert.ok(c.handleBreakAlliance(B.id).pending);
  const at = us.map((u) => [u.wx, u.wy]);
  for (let t = 0; t < 29.5; t += 0.1) { c.elapsed += 0.1; c._tickAlliances(0.1); us.forEach((u, i) => { [u.wx, u.wy] = at[i]; }); }
  assert.strictEqual(A.teamId, B.teamId);
  c.elapsed += 1; c._tickAlliances(0.1);
  assert.notStrictEqual(A.teamId, B.teamId);
  assert.ok(us.every((u) => u.zoneId === A.homeZoneId && c._zoneAt(u.wx, u.wy, -1) === A.homeZoneId));
  w.done();
});

test('üçlü ittifakta diğer ikisinin birbirindeki askeri, ayrılmak isteyeni tutmaz', () => {
  const w = makeWorld(), { c, A, B, C } = w;
  ally(c, A, B); ally(c, B, C);
  put(c, B, C.homeZoneId, 3);
  assert.ok(c.handleBreakAlliance(A.id).ok);
  w.done();
});

test('bozulunca 30 sn kimse hasar almaz ve saldırı emri geri çevrilir, sonra savaş başlar', () => {
  const w = makeWorld(), { c, A, B } = w, castle = castleOf(B);
  ally(c, A, B);
  assert.ok(c.handleBreakAlliance(B.id).ok);
  const guests = put(c, A, B.homeZoneId), guards = put(c, B, B.homeZoneId);
  for (const [p, us, cmd] of [[A, guests, { targetStructId: castle.id }], [A, guests, { targetUnitId: guards[0].id }], [B, guards, { targetUnitId: guests[0].id }]]) {
    assert.match(c.handleCommandUnits(p.id, { unitIds: ids(us), ...cmd }).error, /30 sn saldıramazsın/);
  }
  const hp = () => [...guests, ...guards, castle].reduce((s, o) => s + Math.max(0, o.hp), 0), hp0 = hp();
  c._applyUnitDamage(guests[0], guards[0], 50); c._applyStructureDamage(guests[0], B, castle, 50);
  run(c, 29);
  assert.strictEqual(hp(), hp0, 'yasak sürerken can eksilmemeli');
  run(c, 8);
  assert.ok(hp() < hp0, 'yasak bitince savaş başlamalı');
  assert.ok(c._isHostile(A.id, A.teamId, B.id, B.teamId));
  w.done();
});

test('saldırı yasağı karakol geçişini açmaz ve yalnız ayrılanla eski müttefikleri arasındadır', () => {
  const w = makeWorld(), { c, A, B, C } = w;
  ally(c, A, B); ally(c, B, C);
  const home = B.homeZoneId, n = c.continent.zones.length, links = c.nav.zoneLinks(false);
  const z = c.continent.zones.find((q) => links[home * n + q.id] && !q.isSpawn), p = c.nav.findNearestWalkable(z.cx, z.cy, false), g = worldToIso(p.wx * 5, p.wy * 5);
  const st = { id: c.nextStructId++, zoneId: z.id, code: 17, kind: 'outpost', level: 1, hp: 900, maxHp: 900, gx: g.gx, gy: g.gy, _trainAcc: 0, _eliteAcc: 0, _atkTimer: 0 };
  c.zoneOwners[z.id] = B.id; B.structures.push(st); c._occupyStruct(st, B.id); c.nav.markDirty();
  assert.ok(c.handleBreakAlliance(A.id).ok);
  assert.strictEqual(B.teamId, C.teamId, 'kalan ikili sürer');
  assert.ok(!c._isHostile(A.id, A.teamId, B.id, B.teamId) && !c._isHostile(A.id, A.teamId, C.id, C.teamId));
  assert.ok(c._isHostile(A.id, A.teamId, 'wild', 'wild'));
  c._turfStamp++;
  assert.strictEqual(c._turf({ ownerId: A.id, teamId: A.teamId }).gates[z.id * n + home], 1, 'karakol ayaktayken kaleye geçilmez');
  c.elapsed += 30.1;
  assert.ok(c._isHostile(A.id, A.teamId, B.id, B.teamId));
  c._tickAlliances(0.1);
  assert.strictEqual(c.truces.size, 0);
  w.done();
});
