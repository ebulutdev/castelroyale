// Asker emirleri ve savaş davranışı: hizalama, geri çekilme, durma, kuşatma, duruşlar, okçu menzili.
// node --test server/test/unit_orders.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, zoneAtLogical, UNIT_STATS, computeTacticalSlots } = require('../blitz');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1);
  c.units.clear();
  c.wolfDens.length = 0;
  c.elapsed = 100;
  return { c, A, B, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}
const open = (c, x, y, zid) => zoneAtLogical(c.continent, x, y) === zid && !c.nav.isTerrainBlocked(x, y, false);
/** İçinde len uzunluğunda açık bir şerit bulunan tarafsız bölge; p(d, yan) şerit üzerindeki nokta */
function strip(c, len, w = 20) {
  for (const z of c.continent.zones) {
    if (z.isSpawn) continue;
    for (let k = 0; k < 24; k++) {
      const a = k * 0.1309;
      const p = (d, s = 0) => [z.cx + Math.cos(a) * (d - len / 2) - Math.sin(a) * s, z.cy + Math.sin(a) * (d - len / 2) + Math.cos(a) * s];
      let ok = true;
      for (let d = 0; d <= len && ok; d += 8) for (const s of [-w, 0, w]) if (!open(c, ...p(d, s), z.id)) { ok = false; break; }
      if (ok) return { zid: z.id, p };
    }
  }
  throw new Error('açık şerit yok');
}
function spawn(c, p, kind, x, y, stance = 'defensive') {
  const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind, wx: x, wy: y, squad: 0 });
  Object.assign(u, { stance, anchorWx: x, anchorWy: y, targetWx: x, targetWy: y, moveOrder: false, forceMove: false, assignedZoneId: u.zoneId });
  return u;
}
const run = (c, sec, each) => { for (let t = 0; t < sec; t += 0.1) { c.elapsed += 0.1; c._tickUnits(0.1); each?.(); } };

test('okçu arka sıradan ön hattın üstünden atabilir ama menzili kulelerden belirgin kısadır', () => {
  const units = [...Array(10).fill('soldier'), ...Array(10).fill('archer')].map((kind, i) => ({ id: i + 1, kind }));
  const s = computeTacticalSlots(units, 0, 0, 1, 0);
  const front = Math.max(...[...s.values()].map((v) => v.wx));
  for (const u of units) if (u.kind === 'archer') assert.ok(front + 16 - s.get(u.id).wx <= UNIT_STATS.archer.range, 'arka sıra ön hattın önüne yetişmeli');
  assert.ok(UNIT_STATS.archer.range <= 80);
});

test('hizala: ordu bulunduğu yerde dizilir, eve yollanmaz', () => {
  const w = makeWorld(); const { c, A } = w;
  const g = strip(c, 120);
  const us = [0, 1, 2, 3, 4].map((i) => spawn(c, A, i < 3 ? 'soldier' : 'archer', ...g.p(50 + i * 6)));
  const mx = us.reduce((s, u) => s + u.wx, 0) / 5, my = us.reduce((s, u) => s + u.wy, 0) / 5;
  const r = c.handleReformUnits(A.id, { unitIds: us.map((u) => u.id) });
  assert.ok(!r.error);
  for (const u of us) assert.ok(Math.hypot(u.targetWx - mx, u.targetWy - my) < 60, 'yuva ordunun yanında olmalı');
  w.done();
});

test('geri çekilen asker, kaleden yeni asker çıkınca geri dönüp savaşmaz ve eve bağlanır', () => {
  const w = makeWorld(); const { c, A } = w;
  const g = strip(c, 120);
  const us = [0, 1, 2].map((i) => spawn(c, A, 'soldier', ...g.p(40 + i * 14), 'aggressive'));
  c.handleSetStance(A.id, { unitIds: us.map((u) => u.id), stance: 'retreat' });
  c._assignGarrisonSlot(A, spawn(c, A, 'soldier', A.rallyWx, A.rallyWy));
  for (const u of us) {
    assert.strictEqual(u.forceMove, true, 'çekilme emri korunmalı');
    assert.strictEqual(u.stance, 'retreat');
    assert.strictEqual(u.assignedZoneId, A.homeZoneId, 'görev bölgesi güvenli üs olmalı');
  }
  w.done();
});

test('dur: birlik durduğu bölgeye bağlanır', () => {
  const w = makeWorld(); const { c, A, B } = w;
  const g = strip(c, 120);
  const u = spawn(c, A, 'soldier', ...g.p(50));
  const h = c.continent.zones[B.homeZoneId];
  c.handleCommandUnits(A.id, { unitIds: [u.id], wx: h.cx, wy: h.cy });
  c.handleStopUnits(A.id, { unitIds: [u.id] });
  assert.strictEqual(u.assignedZoneId, g.zid);
  w.done();
});

test('kendi bölgende düşman varken yürütülen asker savaşır; çift tık zorla yürütür', () => {
  const w = makeWorld(); const { c, A, B } = w;
  const g = strip(c, 220);
  c.zoneOwners[g.zid] = A.id;
  const u = spawn(c, A, 'soldier', ...g.p(4));
  spawn(c, B, 'soldier', ...g.p(60), 'aggressive');
  const [wx, wy] = g.p(214);
  assert.strictEqual(c.handleCommandUnits(A.id, { unitIds: [u.id], wx, wy }).mode, 'attackMove');
  assert.strictEqual(c.handleCommandUnits(A.id, { unitIds: [u.id], wx, wy, forceMove: true }).mode, 'forceMove');
  w.done();
});

test('okçu yaylımı yaralı hedefi yarım bırakıp yandakine geçmez', () => {
  const w = makeWorld(); const { c, A, B } = w;
  const g = strip(c, 120);
  for (let i = 0; i < 8; i++) spawn(c, A, 'archer', ...g.p(10, (i - 3.5) * 5)).atkTimer = 0;
  const e = spawn(c, B, 'soldier', ...g.p(58), 'aggressive');
  spawn(c, B, 'soldier', ...g.p(72), 'aggressive');
  e.hp = 90;
  run(c, 0.1);
  assert.ok(e.hp <= 0, `öndeki hedef ölmeliydi, kalan can ${e.hp}`);
  w.done();
});

test('savunma duruşu yabancı toprakta hattını tutar, hücum duruşu gider savaşır', () => {
  for (const [stance, moves] of [['defensive', false], ['aggressive', true]]) {
    const w = makeWorld(); const { c, A, B } = w;
    const g = strip(c, 200);
    const u = spawn(c, A, 'soldier', ...g.p(20), stance);
    spawn(c, B, 'paladin', ...g.p(170), 'defensive');
    const x = u.wx, y = u.wy;
    let far = 0;
    run(c, 6, () => { far = Math.max(far, Math.hypot(u.wx - x, u.wy - y)); });
    assert.strictEqual(far > 60, moves, `${stance}: ${far.toFixed(0)} birim ayrıldı`);
    w.done();
  }
});

test('kaçan atlının peşinden sürüklenen yaya kovalamayı bırakıp yerine döner', () => {
  const w = makeWorld(); const { c, A, B } = w;
  const g = strip(c, 200);
  const u = spawn(c, A, 'soldier', ...g.p(20), 'aggressive');
  const k = spawn(c, B, 'knight', ...g.p(90));
  const x = u.wx, y = u.wy;
  let far = 0, back = Infinity;
  for (let t = 0; t < 20; t += 0.1) {
    const a = Math.atan2(u.wy - k.wy, u.wx - k.wx);
    k.wx = u.wx - Math.cos(a) * 55; k.wy = u.wy - Math.sin(a) * 55; k.hp = k.maxHp; k.atkTimer = 9;
    c.elapsed += 0.1; c._tickUnits(0.1);
    const d = Math.hypot(u.wx - x, u.wy - y);
    far = Math.max(far, d);
    if (t > 6) back = Math.min(back, d);
  }
  assert.ok(far > 60, 'önce kovalamalı');
  assert.ok(back < 15, `yerine dönmeli, en yakın ${back.toFixed(0)}`);
  w.done();
});

test('formasyon yuvaları üst üste binmez', () => {
  const w = makeWorld(); const { c, A } = w;
  const us = [];
  for (let i = 0; i < 20; i++) us.push(spawn(c, A, i < 8 ? 'soldier' : i < 14 ? 'archer' : 'knight', A.rallyWx, A.rallyWy));
  for (const z of c.continent.zones.slice(0, 20)) {
    c.handleCommandUnits(A.id, { unitIds: us.map((u) => u.id), wx: z.cx + 60, wy: z.cy + 30 });
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      assert.ok(Math.hypot(us[i].targetWx - us[j].targetWx, us[i].targetWy - us[j].targetWy) > 8, `bölge ${z.id}: çakışan yuva`);
    }
  }
  w.done();
});

test('aynı asker emirde binlerce kez yazılsa da bir kez sayılır', () => {
  const w = makeWorld(); const { c, A } = w;
  const g = strip(c, 120), u = spawn(c, A, 'soldier', ...g.p(20)), [wx, wy] = g.p(100);
  const t0 = performance.now();
  const r = c.handleCommandUnits(A.id, { unitIds: Array(40000).fill(u.id), wx, wy });
  assert.ok(!r.error, r.error);
  assert.ok(performance.now() - t0 < 1000, 'sunucu kilitlenmedi');
  w.done();
});
