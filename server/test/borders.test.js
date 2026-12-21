// Sınır çizgisi kuralları: emirsiz asker bölgesinde kalır, komşu bölgedekine kendi kafasına göre saldırmaz.
// node --test server/test/borders.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, zoneAtLogical } = require('../blitz');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0);
  const B = mk('pB', 1);
  c.units.clear();
  c.wolfDens.length = 0;
  c.elapsed = 100;
  return { c, A, B, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}

const open = (c, x, y, zid) => zoneAtLogical(c.continent, x, y) === zid && !c.nav.isTerrainBlocked(x, y, false);

/** Ortak sınırı açık arazide olan iki bölge: sınır noktası + A'dan B'ye bakan birim vektör */
function openBorder(c, depth = 75) {
  for (const e of c.continent.edges) {
    if (e.zoneB < 0) continue;
    const za = c.continent.zones[e.zoneA], zb = c.continent.zones[e.zoneB];
    if (za.isSpawn || zb.isSpawn) continue;
    for (let i = 0; i < e.path.length - 1; i++) {
      const [x0, y0] = e.path[i], [x1, y1] = e.path[i + 1];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      let nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
      if (zoneAtLogical(c.continent, mx + nx * 15, my + ny * 15) !== e.zoneB) { nx = -nx; ny = -ny; }
      let ok = true;
      for (let d = 6; d <= depth && ok; d += 6) for (const s of [-24, 0, 24]) {
        const ox = -ny * s, oy = nx * s;
        if (!open(c, mx + nx * d + ox, my + ny * d + oy, e.zoneB) || !open(c, mx - nx * d + ox, my - ny * d + oy, e.zoneA)) { ok = false; break; }
      }
      if (ok) return { a: e.zoneA, b: e.zoneB, mx, my, nx, ny };
    }
  }
  throw new Error('açık sınır bulunamadı');
}

function spawn(c, p, kind, x, y, stance = 'defensive') {
  const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind, wx: x, wy: y, squad: 0 });
  Object.assign(u, { stance, anchorWx: x, anchorWy: y, targetWx: x, targetWy: y, moveOrder: false, forceMove: false, assignedZoneId: u.zoneId });
  return u;
}
const run = (c, sec, each) => { for (let t = 0; t < sec; t += 0.05) { c.elapsed += 0.05; c._tickUnits(0.05); each?.(); } };
const at = (b, d, side = 0) => [b.mx + b.nx * d - b.ny * side, b.my + b.ny * d + b.nx * side];

for (const kind of ['soldier', 'paladin', 'knight', 'archer']) {
  for (const stance of ['defensive', 'aggressive']) {
    test(`emirsiz ${kind} (${stance}) sınırın öbür yanındaki düşmana saldırmaz ve geçmez`, () => {
      const w = makeWorld();
      const { c, A, B } = w;
      const b = openBorder(c);
      c.zoneOwners[b.a] = A.id; c.zoneOwners[b.b] = B.id;
      const ua = [-20, 0, 20].map((s) => spawn(c, A, kind, ...at(b, -10, s), stance));
      const ub = [-20, 0, 20].map((s) => spawn(c, B, kind, ...at(b, 10, s), stance));
      run(c, 8, () => {
        for (const u of ua) assert.strictEqual(zoneAtLogical(c.continent, u.wx, u.wy), b.a, 'A sınırı geçmemeli');
        for (const u of ub) assert.strictEqual(zoneAtLogical(c.continent, u.wx, u.wy), b.b, 'B sınırı geçmemeli');
      });
      for (const u of [...ua, ...ub]) assert.strictEqual(u.hp, u.maxHp, 'kimse kendiliğinden vurmamalı');
      w.done();
    });
  }
}

test('kendi bölgesine giren düşmana saldırır', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const b = openBorder(c);
  c.zoneOwners[b.a] = A.id; c.zoneOwners[b.b] = B.id;
  const u = spawn(c, A, 'soldier', ...at(b, -60));
  const e = spawn(c, B, 'soldier', ...at(b, -20));
  run(c, 6);
  assert.ok(e.hp < e.maxHp, 'bölgeye giren düşman vurulmalı');
  assert.strictEqual(u.zoneId, b.a);
  w.done();
});

test('sınır ötesinden vurulan okçu menzilindeyse karşılık verir ama bölgesinden çıkmaz', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const b = openBorder(c);
  c.zoneOwners[b.a] = A.id; c.zoneOwners[b.b] = B.id;
  const u = spawn(c, A, 'archer', ...at(b, -20));
  const e = spawn(c, B, 'archer', ...at(b, 20));
  c._applyUnitDamage(e, u, 5, true);
  run(c, 1.5, () => assert.strictEqual(zoneAtLogical(c.continent, u.wx, u.wy), b.a));
  assert.ok(e.hp < e.maxHp, 'karşılık vermeli');
  w.done();
});

test('komşudaki düşman başka yere vuruyorsa karışılmaz, benim bölgeme vuruyorsa menzildeki okçu karşılık verir', () => {
  const { canAcquireEnemyUnit } = require('../unit_mechanics');
  const u = { kind: 'archer', wx: 0, wy: 0, anchorWx: 0, anchorWy: 0, zoneId: 1, assignedZoneId: 1, stance: 'defensive' };
  const e = { id: 9, wx: 50, wy: 0, zoneId: 2, state: 'attack', _hitZone: 3 };
  const ctx = { elapsed: 10, homeAlarm: true, zoneBattle: true, zoneOwners: [] };
  assert.strictEqual(canAcquireEnemyUnit(u, e, { range: 96, aggro: 112, ranged: true }, ctx), false);
  e._hitZone = 1;
  assert.strictEqual(canAcquireEnemyUnit(u, e, { range: 96, aggro: 112, ranged: true }, ctx), true);
});

test('kalabalık itişmesi emirsiz askeri sınırın öbür yanına taşırmaz', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const b = openBorder(c);
  c.zoneOwners[b.a] = A.id; c.zoneOwners[b.b] = B.id;
  const us = [];
  for (let i = 0; i < 24; i++) us.push(spawn(c, A, 'soldier', ...at(b, -4 - (i % 4) * 3, ((i / 4) | 0) * 4 - 10)));
  run(c, 6, () => { for (const u of us) assert.strictEqual(zoneAtLogical(c.continent, u.wx, u.wy), b.a, 'itilerek sınırı aşmamalı'); });
  w.done();
});

test('oyuncu emriyle sınır geçilir ve oradaki düşmana saldırılır', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const b = openBorder(c);
  c.zoneOwners[b.a] = A.id; c.zoneOwners[b.b] = B.id;
  const u = spawn(c, A, 'soldier', ...at(b, -30));
  const e = spawn(c, B, 'soldier', ...at(b, 60));
  const [wx, wy] = at(b, 45);
  const r = c.handleCommandUnits(A.id, { unitIds: [u.id], wx, wy });
  assert.ok(!r?.error, r?.error);
  run(c, 8);
  assert.strictEqual(u.assignedZoneId, b.b);
  assert.ok(e.hp < e.maxHp, 'emirle gidilen bölgede savaşmalı');
  w.done();
});
