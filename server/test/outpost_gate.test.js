// Yürüyüş kuralları: karakol düşmeden arkasına geçilmez, ordu kendi toprağından gider, duruş düzenini bozmadan yürür.
// node --test server/test/outpost_gate.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, zoneAtLogical, worldToIso, computeMarchSlots } = require('../blitz');

function makeWorld(players = 2) {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ players, opts: { botFill: false } });
  clearTimeout(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1);
  c.units.clear(); c.wolfDens.length = 0; c.elapsed = 100;
  const n = c.continent.zones.length, links = c.nav.zoneLinks(false);
  const near = (z) => c.continent.zones.map((q) => q.id).filter((b) => links[z * n + b]);
  return { c, A, B, n, near, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}
/** Bölgeyi oyuncuya verir ve ortasına karakol koyar */
function outpost(c, p, zid) {
  const z = c.continent.zones[zid], w = c.nav.findNearestWalkable(z.cx, z.cy, false);
  const g = worldToIso(w.wx * 5, w.wy * 5);
  const st = { id: c.nextStructId++, zoneId: zid, code: 17, kind: 'outpost', level: 1, hp: 900, maxHp: 900, gx: g.gx, gy: g.gy, _trainAcc: 0, _eliteAcc: 0, _atkTimer: 0 };
  c.zoneOwners[zid] = p.id;
  p.structures.push(st); c._occupyStruct(st, p.id); c.nav.markDirty();
  return st;
}
function army(c, p, x, y, n = 12) {
  const K = ['soldier', 'knight', 'archer', 'paladin'], out = [];
  for (let i = 0; i < n; i++) { const w = c.nav.findNearestWalkable(x + (i % 4) * 18 - 27, y + ((i / 4) | 0) * 18 - 18, false); out.push(c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: K[i % 4], wx: w.wx, wy: w.wy })); }
  return out;
}
const run = (c, sec, each) => { for (let t = 0; t < sec; t += 0.1) { c.elapsed += 0.1; c._tickUnits(0.1); each?.(t); } };
const ids = (us) => us.map((u) => u.id);
/** B'nin kalesinin bütün komşularına karakol; ordu bunlardan birinin dış komşusunda */
function ring(w) {
  const { c, B, near } = w, home = B.homeZoneId, posts = new Map();
  for (const z of near(home)) if (!c.continent.zones[z].isSpawn) posts.set(z, outpost(c, B, z));
  const T = c._castleDepth(B.teamId, c.nav.zoneLinks(false));
  const from = c.continent.zones.find((z) => T[z.id] === 2 && !z.isSpawn && near(z.id).some((b) => posts.has(b)));
  return { home, posts, from };
}

test('karakollar ayaktayken kaleye verilen emir önce yoldaki karakola yürür, ordu kaleye giremez', () => {
  for (const players of [2, 3]) {
    const w = makeWorld(players), { c, A, B } = w, R = ring(w);
    const us = army(c, A, R.from.cx, R.from.cy), H = c.continent.zones[R.home], castle = B.structures.find((s) => s.code === 99);
    for (const cmd of [{ targetStructId: castle.id }, { wx: H.cx, wy: H.cy }, { wx: H.cx, wy: H.cy, forceMove: true }]) {
      const r = c.handleCommandUnits(A.id, { unitIds: ids(us), ...cmd });
      assert.ok(r.ok && r.blockedBy, `emir karakola çevrilmeli ${JSON.stringify(cmd)}`);
      const st = R.posts.get(r.blockedBy.zoneId);
      assert.strictEqual(r.blockedBy.structId, st.id);
      assert.ok(us.every((u) => u.targetStructId === st.id));
    }
    for (const st of R.posts.values()) st.hp = st.maxHp = 1e7;
    run(c, 40, () => { for (const u of us) assert.notStrictEqual(zoneAtLogical(c.continent, u.wx, u.wy), R.home, 'karakol ayaktayken kale bölgesine girildi'); });
    // Yol açılmadan elle itilse de geçemez
    const z = us[0].targetStructId && [...R.posts].find(([, s]) => s.id === us[0].targetStructId)[0];
    assert.ok(us.some((u) => u.zoneId === z), 'ordu karakolun bölgesine varmalı');
    w.done();
  }
});

test('karakol düşünce aynı emir kaleye gider', () => {
  const w = makeWorld(2), { c, A, B } = w, R = ring(w);
  const us = army(c, A, R.from.cx, R.from.cy), castle = B.structures.find((s) => s.code === 99);
  castle.hp = castle.maxHp = 1e7;
  const r = c.handleCommandUnits(A.id, { unitIds: ids(us), targetStructId: castle.id });
  c._applyStructureDamage(us[0], B, R.posts.get(r.blockedBy.zoneId), 1e6);
  assert.strictEqual(c.zoneOwners[r.blockedBy.zoneId], null);
  const r2 = c.handleCommandUnits(A.id, { unitIds: ids(us), targetStructId: castle.id });
  assert.ok(r2.ok && !r2.blockedBy, 'yol açıldı');
  let in_ = false;
  run(c, 60, () => { if (us.some((u) => u.zoneId === R.home)) in_ = true; });
  assert.ok(in_, 'ordu kale bölgesine girmeli');
  w.done();
});

test('karakolsuz komşu bölge açık geçittir: ordu oradan dolanır', () => {
  let tried = 0;
  for (const players of [2, 3, 6]) {
    const w = makeWorld(players), { c, A, B } = w, R = ring(w);
    for (const [gap, st] of R.posts) {
      if (tried >= 4) break;
      c.zoneOwners[gap] = null; B.structures.splice(B.structures.indexOf(st), 1); c.nav.markDirty();
      const us = army(c, A, c.continent.zones[gap].cx, c.continent.zones[gap].cy, 6), H = c.continent.zones[R.home];
      const r = c.handleCommandUnits(A.id, { unitIds: ids(us), wx: H.cx, wy: H.cy });
      assert.ok(r.ok && !r.blockedBy, 'boş bölgeden kaleye geçilir');
      for (const u of us) c.units.delete(u.id);
      c.zoneOwners[gap] = B.id; B.structures.push(st); c.nav.markDirty();
      tried++;
    }
    w.done();
  }
  assert.ok(tried > 0);
});

test('karakol bölgesinden geriye ve kendi toprağına dönüş serbest', () => {
  const w = makeWorld(3), { c, A } = w, R = ring(w);
  const us = army(c, A, R.from.cx, R.from.cy, 8);
  for (const st of R.posts.values()) st.hp = st.maxHp = 1e7;
  const H = c.continent.zones[R.home];
  c.handleCommandUnits(A.id, { unitIds: ids(us), wx: H.cx, wy: H.cy });
  run(c, 25);
  assert.ok(us.some((u) => R.posts.has(u.zoneId)));
  const back = c.handleCommandUnits(A.id, { unitIds: ids(us), wx: R.from.cx, wy: R.from.cy, forceMove: true });
  assert.ok(back.ok && !back.blockedBy);
  run(c, 40);
  assert.ok(us.every((u) => u.zoneId === R.from.id), 'hepsi çıkabilmeli');
  w.done();
});

test('ordu duruş düzenini bozmadan yürür; atlılar geri gitmez', () => {
  const units = [[0, 0], [30, 10], [-20, 40], [55, -35], [10, 70]].map(([x, y], i) => ({ id: i + 1, kind: i % 2 ? 'knight' : 'soldier', wx: 500 + x, wy: 400 + y }));
  const s = computeMarchSlots(units, 900, 700);
  for (const u of units) {
    assert.ok(Math.abs((s.get(u.id).wx - s.get(1).wx) - (u.wx - units[0].wx)) < 1e-6);
    assert.ok(Math.abs((s.get(u.id).wy - s.get(1).wy) - (u.wy - units[0].wy)) < 1e-6);
  }
  const w = makeWorld(3), { c, A } = w;
  // Açık arazide yön yön: herkes düz yürür, varışta duruş düzeni aynıdır
  let seen = 0;
  for (const z of c.continent.zones) for (let k = 0; k < 12 && seen < 8; k++) {
    if (z.isSpawn) continue;
    const a = k * 0.5236, ex = Math.cos(a), ey = Math.sin(a), at = (d, s) => [z.cx + ex * d - ey * s, z.cy + ey * d + ex * s];
    let clear = true;
    for (let d = -110; d <= 110 && clear; d += 7) for (const s of [-45, -20, 0, 20, 45]) { const [x, y] = at(d, s); if (zoneAtLogical(c.continent, x, y) !== z.id || c.nav.isTerrainBlocked(x, y, false)) { clear = false; break; } }
    if (!clear) continue;
    const us = army(c, A, ...at(-70, 0), 12), pos = new Map(us.map((u) => [u.id, [u.wx, u.wy]])); let back = 0;
    c.handleCommandUnits(A.id, { unitIds: ids(us), wx: at(70, 0)[0], wy: at(70, 0)[1], forceMove: true });
    if (us.every((u) => u.path.length === 1)) {
      seen++;
      run(c, 8, (t) => { for (const u of us) { const p = pos.get(u.id); if (t < 2) back = Math.max(back, (p[0] - u.wx) * ex + (p[1] - u.wy) * ey); p[0] = u.wx; p[1] = u.wy; } });
      assert.ok(back < 2, `geri adım ${back.toFixed(1)}`);
    }
    for (const u of us) c.units.delete(u.id);
  }
  assert.ok(seen > 0, 'açık alan bulunmalı');
  w.done();
});

test('rota düşman bölgesini kesmez: düşmansız yol varsa oradan', () => {
  const w = makeWorld(3), { c, A, B, near } = w;
  const zs = c.continent.zones.filter((z) => !z.isSpawn);
  let checked = 0;
  for (const mid of zs) {
    const nb = near(mid.id).filter((b) => !c.continent.zones[b].isSpawn);
    c.zoneOwners.fill(null); c.zoneOwners[A.homeZoneId] = A.id; c.zoneOwners[B.homeZoneId] = B.id; c.zoneOwners[mid.id] = B.id;
    for (const a of nb) for (const b of nb) {
      if (a >= b) continue;
      const s = c.nav.findNearestWalkable(c.continent.zones[a].cx, c.continent.zones[a].cy), d = c.nav.findNearestWalkable(c.continent.zones[b].cx, c.continent.zones[b].cy);
      const mask = c._buildAvoidZones(A.id, A.teamId, a, b);
      const block = new Uint8Array(w.n * w.n); for (let i = 0; i < w.n; i++) block[i * w.n + mid.id] = block[i * w.n + B.homeZoneId] = 1;
      const cost = c.nav._costGrid(c.nav._teamIdx(A.teamId), false, true, false);
      if (!c.nav.canReach(s.idx, d.idx, cost, block)) continue;
      let px = s.wx, py = s.wy, bad = 0, len = 0;
      for (const p of c.nav.findPath(px, py, d.wx, d.wy, { teamId: A.teamId, avoidZones: mask, maxExpansions: 45000 })) {
        const k = Math.ceil(Math.hypot(p.wx - px, p.wy - py) / 5) || 1;
        for (let i = 1; i <= k; i++) { len++; if (zoneAtLogical(c.continent, px + (p.wx - px) * i / k, py + (p.wy - py) * i / k) === mid.id) bad++; }
        px = p.wx; py = p.wy;
      }
      checked++;
      // Yalnız sınırın ucuna değen kısa bir köşe uzun dolanmadan ucuz olabilir
      assert.ok(bad * 5 < 45, `${a}->${b}: ${bad * 5} birim düşman toprağı (${len * 5})`);
    }
  }
  assert.ok(checked > 5);
  w.done();
});
