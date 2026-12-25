// Kuşbakışı kronik hataları: takılan / hiç varmayan asker, dağılan karma ordu, dağınık orduya emrin maliyeti,
// ölen ya da el değiştiren hedefte emrin bitmesi, varınca titreme. node --test server/test/rts_bugs.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, isoToLogical, worldToIso, zoneAtLogical } = require('../blitz');
const { CELL } = require('../navgrid');

function makeWorld({ players = 8 } = {}) {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ players, opts: { botFill: false } });
  clearTimeout(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1);
  c.units.clear();
  c.wolfDens.length = 0;
  c.nav.markDirty();
  c.elapsed = 100;
  return { c, A, B, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}
const KINDS = ['soldier', 'paladin', 'archer', 'knight'];
function spawn(c, p, kind, x, y) {
  const n = c.nav.findNearestWalkable(x, y, false);
  const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind, wx: n.wx, wy: n.wy, squad: 0 });
  Object.assign(u, { stance: 'defensive', anchorWx: n.wx, anchorWy: n.wy, targetWx: n.wx, targetWy: n.wy, moveOrder: false, forceMove: false, assignedZoneId: u.zoneId });
  return u;
}
const army = (c, p, n, x, y) => Array.from({ length: n }, (_, i) => spawn(c, p, KINDS[i % 4], x + (i % 6) * 13 - 32, y + ((i / 6) | 0) * 13 - 26));
const run = (c, sec, each) => { for (let t = 0; t < sec; t += 0.1) { c.elapsed += 0.1; c._tickUnits(0.1); if (each?.(t) === false) return t; } return sec; };
const ids = (us) => us.map((u) => u.id);
/** Verilen noktanın iso hücresine yapı koyar (kural denetimi yok) */
function put(c, p, code, gx, gy, hp = 500) {
  const lp = isoToLogical(gx, gy);
  const st = { id: c.nextStructId++, zoneId: zoneAtLogical(c.continent, lp.lx, lp.ly), gx, gy, code, kind: 'x', level: 1, hp, maxHp: hp, _atkTimer: 0 };
  p.structures.push(st);
  c._occupyStruct(st, p.id);
  c.nav.markDirty();
  return st;
}
/** Çevresi en az r birim açık, kalesiz bölgedeki nokta */
function plain(c, r) {
  for (const z of c.continent.zones) {
    if (z.isSpawn || c.zoneOwners[z.id]) continue;
    for (let y = z.cy - 120; y <= z.cy + 120; y += 20) for (let x = z.cx - 120; x <= z.cx + 120; x += 20) {
      let ok = true;
      for (let dy = -r; dy <= r && ok; dy += CELL) for (let dx = -r; dx <= r && ok; dx += CELL) if (dx * dx + dy * dy <= r * r) ok = zoneAtLogical(c.continent, x + dx, y + dy) === z.id && !c.nav.isTerrainBlocked(x + dx, y + dy, false);
      if (ok) return { x, y, zid: z.id };
    }
  }
  throw new Error('açık alan yok');
}

test('dağınık 44 birliğe emir: küme başına tek arama, tik bütçesi aşılmaz, kimse rotasız kalmaz', () => {
  const w = makeWorld(); const { c, A } = w;
  const zs = c.continent.zones.filter((z) => z.biome !== 'lake_fish');
  const us = Array.from({ length: 44 }, (_, i) => { const z = zs[(i * 5) % zs.length]; return spawn(c, A, KINDS[i % 4], z.cx + (i % 3) * 14, z.cy); });
  let calls = 0; const f = c.nav.findPath.bind(c.nav); c.nav.findPath = (...a) => { calls++; return f(...a); };
  const dest = zs[3];
  c.handleCommandUnits(A.id, { unitIds: ids(us), wx: dest.cx, wy: dest.cy, forceMove: true });
  assert.ok(c.nav.work < 60000 + c.nav.size, `tek emirde açılan hücre ${c.nav.work}`);
  // Süre değil iş sınanır: duvar saati, makine doluyken (paralel testler) doğru kodda da sınırı aşıyordu
  assert.ok(us.some((u) => u._pathJob), 'bütçeyi aşan kümeler sıraya girmeli');
  let most = 0;
  run(c, 2, () => { most = Math.max(most, c.nav.work); });
  assert.ok(most < 60000 + c.nav.size * 2, `tek tikte açılan hücre ${most}`);
  for (const u of us) if (u.moveOrder) assert.ok(!u._pathJob && u.path && u.path.length, `${u.kind} ${u.id} rotasız`);
  assert.ok(calls < 44 * 3, `${calls} arama`);
  w.done();
});

test('bitişik binaların arasına ve dibine verilen emir biter: hiçbir asker sonsuza dek "yürüyor" kalmaz', () => {
  const w = makeWorld(); const { c, A } = w;
  const { x, y } = plain(c, 110);
  const g = worldToIso(x * 5, y * 5);
  for (const [dx, dy] of [[0, 0], [3, 0], [0, 3], [3, 3], [-3, 0], [0, -3]]) put(c, A, 13, g.gx + dx, g.gy + dy);
  const us = army(c, A, 24, x - 95, y + 60);
  for (const [ox, oy] of [[8, 8], [30, -20], [-20, 12]]) {
    c.handleCommandUnits(A.id, { unitIds: ids(us), wx: x + ox, wy: y + oy, forceMove: true });
    for (const u of us) assert.ok(!c.nav.isSolidAt(u.targetWx, u.targetWy), 'yuva bina gövdesinde');
    run(c, 16);
    assert.deepStrictEqual(us.filter((u) => u.moveOrder).map((u) => `${u.kind} ${(u.wx - x).toFixed(0)},${(u.wy - y).toFixed(0)}`), []);
  }
  w.done();
});

test('tek hücrelik sur kapısı: 24 kişilik karma ordu kapalı surdan dışarı süzülür, kimse 5 sn yerinde saymaz', () => {
  const w = makeWorld(); const { c, A } = w;
  const { x, y } = plain(c, 130);
  const g = worldToIso(x * 5, y * 5), R = 5;
  for (let i = -R; i <= R; i++) for (const [a, b] of [[i, -R], [i, R], [-R, i], [R, i]]) {
    if ((a === R && b === 0) || c.cellOcc.has(`${g.gx + a},${g.gy + b}`)) continue; // kapı
    put(c, A, 1, g.gx + a, g.gy + b);
  }
  const us = army(c, A, 24, x, y);
  const out = isoToLogical(g.gx + R + 6, g.gy);
  c.handleCommandUnits(A.id, { unitIds: ids(us), wx: out.lx, wy: out.ly, forceMove: true });
  const at = new Map(us.map((u) => [u.id, { x: u.wx, y: u.wy, t: 0 }])); const stuck = [];
  const t = run(c, 40, (now) => {
    for (const u of us) {
      if (!u.moveOrder) continue;
      const s = at.get(u.id);
      if ((s.t += 0.1) < 5) continue;
      if (Math.hypot(u.wx - s.x, u.wy - s.y) < CELL) stuck.push(`${u.kind} t=${now.toFixed(0)}`);
      s.x = u.wx; s.y = u.wy; s.t = 0;
    }
    return us.some((u) => u.moveOrder);
  });
  assert.deepStrictEqual(stuck, []);
  assert.ok(t < 30, `ordu ${t.toFixed(0)} sn'de çıkabildi`);
  w.done();
});

test('dağ içindeki kapalı açıklığa düşen asker kurtulur, oraya tıklanan emir dışarı yuvarlanır', () => {
  const w = makeWorld(); const { c, A } = w; const N = c.nav;
  let hole = null;
  for (let i = 0; i < N.size && !hole; i++) {
    if (N._isStaticBlockedIdx(i, false) || N.cellZone[i] < 0) continue;
    const p = N.cellCenter(i % N.cols, (i / N.cols) | 0);
    if (N.pocketExit(p.wx, p.wy, false)) hole = p;
  }
  assert.ok(hole, 'haritada kapalı cep bekleniyordu');
  const zs = c.continent.zones.filter((z) => z.biome !== 'lake_fish').sort((a, b) => Math.hypot(a.cx - hole.wx, a.cy - hole.wy) - Math.hypot(b.cx - hole.wx, b.cy - hole.wy));
  const u = spawn(c, A, 'soldier', zs[0].cx, zs[0].cy);
  u.wx = hole.wx; u.wy = hole.wy; u.zoneId = zoneAtLogical(c.continent, u.wx, u.wy);
  c.handleCommandUnits(A.id, { unitIds: [u.id], wx: zs[0].cx, wy: zs[0].cy, forceMove: true });
  run(c, 40, () => u.moveOrder);
  assert.ok(Math.hypot(u.wx - zs[0].cx, u.wy - zs[0].cy) < 60, 'cepten çıkıp hedefe varmalı');
  const r = c.handleCommandUnits(A.id, { unitIds: [u.id], wx: hole.wx, wy: hole.wy, forceMove: true });
  assert.ok(!N.pocketExit(r.targetWx, r.targetWy, false), 'emir hedefi cebin dışında olmalı');
  w.done();
});

test('kapalı düşman suruna zorla yürüyüş: ordu surun önünde durur, emir biter', () => {
  const w = makeWorld(); const { c, A, B } = w;
  const { x, y } = plain(c, 130);
  const g = worldToIso(x * 5, y * 5), R = 4;
  for (let i = -R; i <= R; i++) for (const [a, b] of [[i, -R], [i, R], [-R, i], [R, i]]) if (!c.cellOcc.has(`${g.gx + a},${g.gy + b}`)) put(c, B, 2, g.gx + a, g.gy + b);
  const us = army(c, A, 12, x - 100, y - 40);
  c.handleCommandUnits(A.id, { unitIds: ids(us), wx: x, wy: y, forceMove: true });
  run(c, 25);
  assert.deepStrictEqual(us.filter((u) => u.moveOrder).map((u) => `${u.kind} ${u.wx.toFixed(0)},${u.wy.toFixed(0)}`), []);
  w.done();
});

test('karma ordu yürürken dağılmaz: okçu ve atlı şövalyeyi ardında bırakmaz', () => {
  const w = makeWorld(); const { c, A } = w;
  const zs = c.continent.zones.filter((z) => z.biome !== 'lake_fish');
  let a = zs[0], b = zs[1], far = 0;
  for (const p of zs) for (const q of zs) { const d = Math.hypot(p.cx - q.cx, p.cy - q.cy); if (d > far && d < 1500) { far = d; a = p; b = q; } }
  const us = army(c, A, 24, a.cx, a.cy);
  c.handleCommandUnits(A.id, { unitIds: ids(us), wx: b.cx, wy: b.cy });
  const left = (u) => { let d = 0, px = u.wx, py = u.wy; for (let i = u.pathIdx; i < (u.path || []).length; i++) { d += Math.hypot(u.path[i].wx - px, u.path[i].wy - py); px = u.path[i].wx; py = u.path[i].wy; } return d; };
  const spread = [];
  run(c, 60, (t) => {
    const l = us.map(left).sort((p, q) => p - q);
    if (l[0] < 200) return false;
    if (t > 8) spread.push(l[Math.floor(l.length * 0.9)] - l[Math.floor(l.length * 0.1)]);
    return true;
  });
  const avg = spread.reduce((s, v) => s + v, 0) / spread.length;
  assert.ok(spread.length > 50 && avg < 130, `kalan yol farkı ortalama ${avg.toFixed(0)}`); // eskiden ~200
  w.done();
});

test('hedef ölünce / yıkılınca / el değiştirince emir düzgün biter: ölü hedefe bağlı ya da asılı asker kalmaz', () => {
  const w = makeWorld(); const { c, A, B } = w;
  const { x, y } = plain(c, 120);
  const check = (us, what) => {
    run(c, 25);
    for (const u of us) {
      if (!c.units.has(u.id)) continue;
      assert.ok(!u.manualTarget && u.targetUnitId === null && u.targetStructId === null && !u.moveOrder, `${what}: ${u.kind} manuel=${u.manualTarget} yürüyor=${u.moveOrder}`);
      assert.notStrictEqual(u.state, 'attack', `${what}: boşluğa vuruyor`);
    }
  };
  // 1) Yürürken ölen düşman birlik
  let us = army(c, A, 8, x - 60, y);
  const foe = spawn(c, B, 'paladin', x + 90, y); foe.maxHp = foe.hp = 9000;
  assert.strictEqual(c.handleCommandUnits(A.id, { unitIds: ids(us), targetUnitId: foe.id }).mode, 'attackUnit');
  run(c, 1);
  c._applyUnitDamage(null, foe, 1e6);
  assert.ok(!c.units.has(foe.id));
  check(us, 'ölen birim');
  for (const u of us) c.units.delete(u.id);
  // 2) Saldırı sürerken yıkılan kule
  const g = worldToIso(x * 5, y * 5);
  const tower = put(c, B, 3, g.gx, g.gy, 9000);
  us = army(c, A, 8, x - 60, y);
  assert.strictEqual(c.handleCommandUnits(A.id, { unitIds: ids(us), targetStructId: tower.id }).mode, 'attackStruct');
  run(c, 8);
  assert.ok(us.some((u) => u.state === 'attack'), 'kuleye vurulmalı');
  c._applyStructureDamage(us[0], B, tower, 1e6);
  check(us, 'yıkılan kule');
  // 3) Saldırılırken dost ele geçen kule
  const t2 = put(c, B, 3, g.gx, g.gy, 9000);
  c.handleCommandUnits(A.id, { unitIds: ids(us), targetStructId: t2.id });
  run(c, 6);
  assert.ok(c._transferZoneStructures(t2.zoneId, A) > 0);
  const hp = t2.hp;
  check(us, 'el değiştiren kule');
  assert.strictEqual(t2.hp, hp, 'kendi kulesine vurmamalı');
  w.done();
});

test('varan ordu titremez: yerine oturan asker ileri geri kıpırdamaz', () => {
  const w = makeWorld(); const { c, A } = w; const N = c.nav;
  // Dağ eteğindeki dar açıklık: yuvaların çoğu yerinden kayar, askerler sıkışık durur
  let spot = null, best = 99;
  for (const z of c.continent.zones) {
    if (z.isSpawn || z.biome === 'lake_fish') continue;
    for (let y = z.cy - 100; y <= z.cy + 100; y += 20) for (let x = z.cx - 100; x <= z.cx + 100; x += 20) {
      if (N.isTerrainBlocked(x, y, false) || N.pocketExit(x, y, false)) continue;
      let free = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (!N.isTerrainBlocked(x + dx * CELL, y + dy * CELL, false)) free++;
      if (free >= 22 && free < best) { best = free; spot = { x, y }; }
    }
  }
  const us = army(c, A, 32, spot.x + 30, spot.y + 30);
  c.handleCommandUnits(A.id, { unitIds: ids(us), wx: spot.x, wy: spot.y, forceMove: true });
  run(c, 30, () => us.some((u) => u.moveOrder));
  run(c, 4);
  const road = new Map(us.map((u) => [u.id, 0]));
  let prev = us.map((u) => [u.wx, u.wy]);
  run(c, 5, () => { us.forEach((u, i) => { road.set(u.id, road.get(u.id) + Math.hypot(u.wx - prev[i][0], u.wy - prev[i][1])); }); prev = us.map((u) => [u.wx, u.wy]); });
  const worst = Math.max(...road.values());
  assert.ok(worst < 12, `duran asker 5 sn'de ${worst.toFixed(0)} birim kıpırdadı`);
  w.done();
});

test('A* maliyet ızgarası hücre kuralıyla aynıdır ve sur örülünce yenilenir', () => {
  const w = makeWorld(); const { c, A, B } = w; const N = c.nav;
  const { x, y } = plain(c, 60);
  const g = worldToIso(x * 5, y * 5);
  const same = () => {
    run(c, 0.1);
    for (const p of [A, B]) for (const breach of [false, true]) {
      const t = N._teamIdx(p.teamId), grid = N._costGrid(t, false, breach, false);
      for (let i = 0; i < N.size; i++) if (grid[i] !== N._cellCost(i, t, false, breach, false, -1, -1)) return false;
    }
    return true;
  };
  assert.ok(same());
  const before = N.findPath(x - 50, y, x + 50, y, { teamId: B.teamId, allowBreach: false }).length;
  for (let i = -3; i <= 3; i++) put(c, A, 2, g.gx + i, g.gy - i);
  for (let i = -3; i <= 3; i++) put(c, A, 2, g.gx + i + 1, g.gy - i);
  assert.ok(same(), 'sur sonrası ızgara eski kaldı');
  assert.ok(N.findPath(x, y - 50, x, y + 50, { teamId: B.teamId, allowBreach: false }).length >= before);
  w.done();
});

test('surun içindeki hedefe koşan kalabalık haritayı bir kez tarar; sur yıkılınca yol yenilenir', () => {
  const w = makeWorld(); const { c, A, B } = w; const N = c.nav;
  const { x, y } = plain(c, 110);
  const g = worldToIso(x * 5, y * 5), ring = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (Math.max(Math.abs(i), Math.abs(j)) === 3) ring.push(put(c, A, 2, g.gx + i, g.gy + j));
  run(c, 0.1);
  const from = Array.from({ length: 40 }, (_, i) => ({ x: x + Math.cos(i / 6.4) * (80 + i % 3 * 10), y: y + Math.sin(i / 6.4) * (80 + i % 3 * 10) }));
  const go = (breach) => { N.work = 0; return from.map((q) => N.findPath(q.x, q.y, x, y, { teamId: B.teamId, allowBreach: breach, maxExpansions: 45000 }).at(-1)); };
  const off = (p) => Math.hypot(p.wx - x, p.wy - y);

  assert.ok(go(true).every((p) => off(p) < 1), 'gedik açabilen asker hedefe varmalı');
  assert.ok(N.work < N.size, `${from.length} asker ${N.work} hücre açtı (harita ${N.size})`);
  const ends = go(false);                       // gedik yasak: yol yok, herkes surun dibinde aynı yakınlığa gider
  assert.ok(N.work < N.size, `kapalı hedefte ${from.length} asker ${N.work} hücre açtı`);
  assert.ok(ends.every((p) => off(p) > 10 && off(p) < 60), `surun dibi yerine ${ends.map((p) => off(p).toFixed(0))}`);
  // Sur kalkınca saklanan yol kullanılmaz
  for (const s of ring) s.hp = 0;
  A.structures = A.structures.filter((s) => s.hp > 0);
  N.markDirty(); run(c, 0.1);
  assert.ok(go(false).every((p) => off(p) < 1), 'sur yıkıldı ama eski yol kullanıldı');
  w.done();
});

test('İnşa: istemciye giden engel maskesi sunucu kararıyla aynı, kayaya taşan kamp reddedilir', () => {
  const w = makeWorld({ players: 3 }); const { c, A } = w; const N = c.nav;
  const g = c.getInitPayload(null).terrainGrid;
  assert.ok(g?.blocked && g.mountain && g.lake, 'maske pakette yok');
  const bits = Buffer.from(g.blocked, 'base64');
  let diff = 0;
  for (let cy = 0; cy < g.rows; cy++) for (let cx = 0; cx < g.cols; cx++) {
    const i = cy * g.cols + cx;
    if (!!((bits[i >> 3] >> (7 - (i & 7))) & 1) !== !!N.isTerrainBlocked((cx + 0.5) * CELL, (cy + 0.5) * CELL, false)) diff++;
  }
  assert.strictEqual(diff, 0);

  // Ortası açık, köşesi kayada olan kamp yeri: önizleme zaten kırmızıydı, sunucu da artık kabul etmiyor
  const open = (gx, gy) => { const q = isoToLogical(gx, gy); return !N.isTerrainBlocked(q.lx, q.ly, false); };
  let tried = 0;
  for (const z of c.continent.zones) {
    const o = worldToIso(z.cx * 5, z.cy * 5);
    c.zoneOwners[z.id] = A.id;
    if (!A.structures.some((s) => s.zoneId === z.id)) put(c, A, 17, o.gx, o.gy);
    for (let x = -12; x <= 12; x++) for (let y = -12; y <= 12; y++) {
      const gx = o.gx + x, gy = o.gy + y, cells = [[gx, gy], [gx + 1, gy], [gx, gy + 1], [gx + 1, gy + 1]];
      if (!open(gx + 0.5, gy + 0.5) || cells.every((q) => open(...q))) continue;
      A.gold = A.wood = A.food = 9000; tried++;
      assert.ok(c.handleBuildCamp(A.id, { code: 14, gx, gy }).error, `${gx},${gy} kayaya taşıyor ama kabul edildi`);
    }
  }
  assert.ok(tried > 10, `yalnız ${tried} yer denendi`);
  w.done();
});

test('Kalenin itme merkezi kendi hücresidir: çevresindeki asker her yanda aynı uzaklıkta durur', () => {
  const w = makeWorld(), { c, A } = w;
  const k = A.structures.find((s) => s.code === 99), m = isoToLogical(k.gx, k.gy);
  A.structures = [k];                                  // yalnız kale: komşu kamp ya da sur itmesin
  c.nav.markDirty();
  const far = [];
  for (let i = 0; i < 8; i++) {
    c.units.clear();
    const a = (i * Math.PI) / 4, u = c._createUnit({ ownerId: A.id, teamId: A.teamId, kind: 'soldier', wx: m.lx, wy: m.ly, squad: 0 });
    // Kendi kalesi: emirsiz, tam kalenin üstünde; itme onu kenara çıkarır
    Object.assign(u, { wx: m.lx + Math.cos(a) * 14, wy: m.ly + Math.sin(a) * 14, stance: 'defensive', moveOrder: false, forceMove: false });
    for (const f of ['anchor', 'target']) { u[`${f}Wx`] = u.wx; u[`${f}Wy`] = u.wy; }
    c.grid.clear(); c.grid.insert(u);
    for (let t = 0; t < 12; t++) c._resolveStructurePush([]);
    far.push(Math.hypot(u.wx - m.lx, u.wy - m.ly));
  }
  assert.ok(Math.max(...far) - Math.min(...far) < 1.5, `uzaklıklar eşit değil: ${far.map((d) => d.toFixed(1))}`);
  w.done();
});

test('Birim ve yapı nesneleri maç boyunca tek biçimde kalır: sonradan alan eklenmez (tik 2,4 kat yavaşlıyordu)', () => {
  const blitz = new BlitzManager({ sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} }, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ players: 3 });
  clearTimeout(c._timer);
  c.status = 'running';
  const shape = { birim: null, yapı: null };
  const look = (kind, o) => { const k = Object.keys(o).join(); shape[kind] ??= k; assert.strictEqual(k, shape[kind], `${kind} başka biçimde: yeni alanı blitz.js → _createUnit / newStruct içinde de aç`); };
  while (c.elapsed < 170 && c.status === 'running') {
    c._tick();
    if (c.tickCount % 50) continue;
    for (const u of c.units.values()) look('birim', u);
    for (const p of c.players.values()) for (const s of p.structures) look('yapı', s);
  }
  assert.ok(c.units.size > 20 && shape['yapı']);
  for (const cc of blitz.continents.values()) cc.destroy();
});
