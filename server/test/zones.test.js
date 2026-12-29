// Tarafsız bölge, karakol devri ve mancınık hedefleme kuralları: node --test server/test/zones.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, isoToLogical, worldToIso, zoneAtLogical } = require('../blitz');
const { COMBAT_MATH } = require('../unit_mechanics');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0);
  const B = mk('pB', 1);
  return { blitz, c, A, B, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}

// Mantıksal noktaya en yakın, verilen bölgede kalan, yürünebilir ve boş iso hücre
function cellNear(c, zid, lx, ly) {
  const g0 = worldToIso(lx * 5, ly * 5);
  let best = null, bestD = Infinity;
  for (let ox = -14; ox <= 14; ox++) for (let oy = -14; oy <= 14; oy++) {
    const gx = g0.gx + ox, gy = g0.gy + oy;
    if (c.cellOcc.has(`${gx},${gy}`)) continue;
    const lp = isoToLogical(gx, gy);
    if (zoneAtLogical(c.continent, lp.lx, lp.ly) !== zid || c.nav.isTerrainBlocked(lp.lx, lp.ly, false)) continue;
    const d = Math.hypot(lp.lx - lx, lp.ly - ly);
    if (d < bestD) { bestD = d; best = { gx, gy, lp }; }
  }
  return best;
}
function cellInZone(c, zid, dx = 0, dy = 0) {
  const z = c.continent.zones[zid];
  return cellNear(c, zid, z.cx + dx, z.cy + dy);
}

function addStruct(c, p, zid, code, cell, extra = {}) {
  const st = { id: c.nextStructId++, zoneId: zid, gx: cell.gx, gy: cell.gy, code, kind: 'x', level: 1, hp: 500, maxHp: 500, _atkTimer: 0, ...extra };
  p.structures.push(st);
  c._occupyStruct(st, p.id);
  return st;
}

function neutralZone(c) {
  return c.continent.zones.findIndex((z) => !z.isSpawn && z.biome !== 'lake_fish' && c.zoneOwners[z.id] === null && (z.neighbors || []).length >= 2);
}

test('menziller bir kademe kısaldı', () => {
  assert.strictEqual(COMBAT_MATH.TOWER_RANGES.archer, 118);
  assert.strictEqual(COMBAT_MATH.TOWER_RANGES.catapult, 162);
});

test('karakolu yıkılan bölgedeki kule pasif kalır, yeni karakolla tam devir olur', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const zid = neutralZone(c);
  assert.ok(zid >= 0);
  const z = c.continent.zones[zid];
  c.zoneOwners[zid] = B.id;
  const towerCell = cellInZone(c, zid);
  const tower = addStruct(c, B, zid, 3, towerCell);
  const camp = addStruct(c, B, zid, 13, cellInZone(c, zid, 30, 10));
  const enemy = c._createUnit({ ownerId: A.id, teamId: A.teamId, kind: 'soldier', wx: towerCell.lp.lx + 20, wy: towerCell.lp.ly, squad: 0 });
  c.grid.clear(); c.grid.insert(enemy);

  // Bölge B'nin: kule ateş eder
  const hp0 = enemy.hp;
  c._tickTowers(0.1);
  assert.ok(enemy.hp < hp0, 'sahipli bölgede kule ateş etmeli');

  // Karakol yıkıldı → tarafsız: kule ateş etmez
  c.zoneOwners[zid] = null;
  tower._atkTimer = 0;
  const hp1 = enemy.hp;
  for (let i = 0; i < 30; i++) c._tickTowers(0.1);
  assert.strictEqual(enemy.hp, hp1, 'tarafsız bölgede kule pasif olmalı');

  // A karakol kurar → bölgedeki tüm yapılar A'ya geçer
  c.zoneOwners[zid] = A.id;
  const moved = c._transferZoneStructures(zid, A);
  assert.strictEqual(moved, 2);
  assert.ok(A.structures.includes(tower) && A.structures.includes(camp));
  assert.ok(!B.structures.includes(tower) && !B.structures.includes(camp));
  // Hücre doluluğu da yeni sahipte
  const occ = [...c.cellOcc.values()].find((o) => o.structId === tower.id);
  assert.strictEqual(occ.ownerId, A.id);
  // Artık A'nın kulesi: A'nın askerine ateş etmez
  tower._atkTimer = 0;
  const hp2 = enemy.hp;
  for (let i = 0; i < 10; i++) c._tickTowers(0.1);
  assert.strictEqual(enemy.hp, hp2);
  assert.ok(z);
  w.done();
});

test('mancınık karşı bölgedeki askere vurmaz, karşı bölgedeki kuleye vurur', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  // Komşu iki bölge bul
  let za = -1, zb = -1;
  for (const z of c.continent.zones) {
    if (z.isSpawn || z.biome === 'lake_fish' || c.zoneOwners[z.id] !== null) continue;
    const nb = (z.neighbors || []).find((n) => { const q = c.continent.zones[n]; return q && !q.isSpawn && q.biome !== 'lake_fish' && c.zoneOwners[n] === null && Math.hypot(q.cx - z.cx, q.cy - z.cy) < 240; });
    if (nb !== undefined) { za = z.id; zb = nb; break; }
  }
  assert.ok(za >= 0 && zb >= 0);
  c.zoneOwners[za] = A.id;
  c.zoneOwners[zb] = B.id;
  const Z = c.continent.zones;
  // Mancınığı A bölgesinde, B'ye bakan kenara yakın kur
  const ax = Z[za].cx, ay = Z[za].cy, bx = Z[zb].cx, by = Z[zb].cy;
  let cat = null;
  for (let t = 0.45; t >= 0 && !cat; t -= 0.03) {
    const cell = cellInZone(c, za, (bx - ax) * t, (by - ay) * t);
    if (cell) cat = addStruct(c, A, za, 6, cell);
  }
  assert.ok(cat);
  const csp = isoToLogical(cat.gx, cat.gy);
  // B bölgesinde, menzil içinde bir B askeri
  let enemy = null;
  for (let r = 40; r <= 150 && !enemy; r += 5) {
    for (let k = 0; k < 24 && !enemy; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = csp.lx + Math.cos(a) * r, y = csp.ly + Math.sin(a) * r;
      const zz = zoneAtLogical(c.continent, x, y);
      if (zz === zb && !c.nav.isTerrainBlocked(x, y, false)) {
        enemy = c._createUnit({ ownerId: B.id, teamId: B.teamId, kind: 'soldier', wx: x, wy: y, squad: 0 });
      }
    }
  }
  assert.ok(enemy, 'menzilde karşı bölgede asker konumu bulunamadı');
  c.grid.clear(); c.grid.insert(enemy);
  const hp0 = enemy.hp;
  for (let i = 0; i < 40; i++) c._tickTowers(0.1);
  assert.strictEqual(enemy.hp, hp0, 'mancınık karşı bölgedeki askere vurmamalı');

  // Aynı yerin yakınına B kulesi kur → mancınık ona ateş etmeli
  // Mancınığa en yakın B bölgesi noktası (menzil içinde)
  let tower = null;
  for (let r = 40; r <= 140 && !tower; r += 6) {
    for (let k = 0; k < 24 && !tower; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = csp.lx + Math.cos(a) * r, y = csp.ly + Math.sin(a) * r;
      if (zoneAtLogical(c.continent, x, y) !== zb) continue;
      const cell = cellNear(c, zb, x, y);
      if (cell && Math.hypot(cell.lp.lx - csp.lx, cell.lp.ly - csp.ly) < 150) tower = addStruct(c, B, zb, 3, cell);
    }
  }
  assert.ok(tower);
  cat._atkTimer = 0;
  const thp = tower.hp;
  c._tickTowers(0.1);
  assert.ok(tower.hp < thp, 'mancınık karşı bölgedeki kuleye vurmalı');
  assert.strictEqual(enemy.hp, hp0);
  w.done();
});

test('mancınık kendi bölgesindeki askere normal vurur', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = A.id;
  const cell = cellInZone(c, zid);
  const cat = addStruct(c, A, zid, 6, cell);
  const csp = isoToLogical(cat.gx, cat.gy);
  const enemy = c._createUnit({ ownerId: B.id, teamId: B.teamId, kind: 'soldier', wx: csp.lx + 25, wy: csp.ly, squad: 0 });
  assert.strictEqual(enemy.zoneId, zid);
  c.grid.clear(); c.grid.insert(enemy);
  const hp0 = enemy.hp;
  c._tickTowers(0.1);
  assert.ok(enemy.hp < hp0);
  w.done();
});

test('tarafsız bölgedeki ekonomi binası, aşçı ve kışla sahibine katkı vermez', () => {
  const w = makeWorld();
  const { c, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  addStruct(c, B, zid, 13, cellInZone(c, zid));
  addStruct(c, B, zid, 14, cellInZone(c, zid, 30, 10));
  const brk = addStruct(c, B, zid, 11, cellInZone(c, zid, -30, -10));
  c._recalcPlayerStats(B);
  const owned = c._computeRates(B);
  const ownedCap = B.armyCap;
  const ownedHearth = B.winterHearthCap;

  // Karakol yıkıldı → bölge tarafsız
  c.zoneOwners[zid] = null;
  c._recalcPlayerStats(B);
  const neutral = c._computeRates(B);
  assert.ok(neutral.gold < owned.gold, 'tarafsız bölgedeki maden altın üretmemeli');
  assert.ok(B.armyCap < ownedCap, 'tarafsız bölgedeki kışla ordu sınırına katkı vermemeli');
  assert.ok(B.winterHearthCap < ownedHearth, 'tarafsız bölgedeki aşçı ocak vermemeli');

  // Kışla asker basmaz (sayaç dolu olsa bile); bölge geri alınınca basar
  const knights = () => [...c.units.values()].filter((u) => u.ownerId === B.id && u.kind === 'knight').length;
  c.status = 'running';
  const run = () => { for (let i = 0; i < 3; i++) { B.food = 9999; B.armyCap = 999; brk._trainAcc = 5; c._tick(); } };
  const k0 = knights(); // başlangıç ordusundaki atlılar
  run();
  assert.strictEqual(knights(), k0, 'tarafsız bölgedeki kışla asker basmamalı');
  c.zoneOwners[zid] = B.id;
  run();
  assert.ok(knights() > k0, 'sahipli bölgedeki kışla asker basmalı');
  w.done();
});

// Karakol yalnız temiz bölgeye dikilir: inin kurtları testte de önce gider
const clearZone = (c, zid) => { for (const [id, u] of c.units) if (u.zoneId === zid) c.units.delete(id); };
const unitAt = (c, p, cell) => c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'soldier', wx: cell.lp.lx, wy: cell.lp.ly, squad: 0 });

test('karakol canı yarının altına düşünce saldırı altında bile yarıya kadar kendini onarır', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  const op = addStruct(c, B, zid, 17, cellInZone(c, zid), { hp: 520, maxHp: 520 });
  assert.strictEqual(unitAt(c, A, cellInZone(c, zid, 30, 0)).zoneId, zid);
  op.hp = 400;                       // bölgede düşman var, yarının üstü: onarım yok
  c._tickStructSelfHeal(1);
  assert.strictEqual(op.hp, 400);
  op.hp = 100;                       // yarının altı: onarır
  c._tickStructSelfHeal(1);
  assert.ok(op.hp > 100 && op.selfHeal, 'yarının altında karakol kendini onarmalı');
  for (let i = 0; i < 200; i++) c._tickStructSelfHeal(1);
  assert.strictEqual(op.hp, 260, 'onarım yarı canda durmalı');
  w.done();
});

test('bölgede düşman yokken her bina bir dakikada dolar, düşman girince durur', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  clearZone(c, zid);
  // Karakol, kışla, maden, ahşap duvar, okçu kulesi
  const all = [17, 11, 13, 1, 3].map((code, i) => addStruct(c, B, zid, code, cellInZone(c, zid, i * 16 - 32, 0)));
  all.push(B.structures.find((s) => s.code === 99));
  unitAt(c, B, cellInZone(c, zid, 0, 30));                          // kendi askeri onarımı engellemez
  for (const st of all) st.hp = 1;
  for (let i = 0; i < 60; i++) c._tickStructSelfHeal(1);
  for (const st of all) assert.strictEqual(st.hp, st.maxHp, `yapı ${st.code} dolmalı`);
  c._tickStructSelfHeal(1);
  assert.ok(all.every((st) => !st.selfHeal), 'dolan bina onarımda görünmez');

  const foe = unitAt(c, A, cellInZone(c, zid, 0, 30));
  assert.strictEqual(foe.zoneId, zid);
  const barracks = all[1];
  barracks.hp = 100;
  c._tickStructSelfHeal(1);
  assert.ok(barracks.hp === 100 && !barracks.selfHeal, 'düşman bölgedeyken onarım durmalı');
  foe.teamId = A.teamId = B.teamId;                                 // müttefik engellemez
  c._tickStructSelfHeal(1);
  assert.ok(barracks.hp > 100 && barracks.selfHeal);
  w.done();
});

test('geliştirilen bina daha hızlı onarılır; isabet alan bina kısa süre bekler', () => {
  const w = makeWorld();
  const { c, A, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  clearZone(c, zid);
  const st = addStruct(c, B, zid, 11, cellInZone(c, zid), { hp: 1000, maxHp: 1000 });
  const gain = () => { st.hp = 500; c._tickStructSelfHeal(1); return st.hp - 500; };
  const camp = [1, 2, 3, 4, 5].map((lv) => { st.level = lv; return gain(); });
  st.level = 1;
  const tower = [1, 2, 3, 4, 5, 6].map((code) => { st.code = code; return gain(); });
  st.code = 11;
  for (const g of [camp, tower]) for (let i = 1; i < g.length; i++) assert.ok(g[i] > g[i - 1], g.join());

  // Komşu bölgeden dövülüyor: bölgede düşman yok ama son isabet taze
  c.elapsed = 100;
  c._applyStructureDamage({ ownerId: A.id, teamId: A.teamId, wx: 0, wy: 0, kind: 'tower', towerCode: 6 }, B, st, 36, true, 'rock');
  const hp = st.hp;
  c._tickStructSelfHeal(1);
  assert.strictEqual(st.hp, hp);
  c.elapsed = 103.1;
  c._tickStructSelfHeal(1);
  assert.ok(st.hp > hp, 'isabetler kesilince onarım başlamalı');
  w.done();
});

test('karakol bölgesindeki tüm kendi askerleri iyileşir', () => {
  const w = makeWorld();
  const { c, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  const cell = cellInZone(c, zid);
  addStruct(c, B, zid, 17, cell, { hp: 520, maxHp: 520 });
  // Karakoldan uzakta ama aynı bölgede bir asker
  const far = cellInZone(c, zid, 40, -20) || cell;
  const u = c._createUnit({ ownerId: B.id, teamId: B.teamId, kind: 'soldier', wx: far.lp.lx, wy: far.lp.ly, squad: 0 });
  assert.strictEqual(u.zoneId, zid);
  u.hp = u.maxHp * 0.4;
  c.elapsed = 100;
  const hp0 = u.hp;
  c._tickRallyRegen(1);
  assert.ok(u.hp > hp0 && u.regenState === 1, 'karakol bölgesinde asker iyileşmeli');
  w.done();
});

test('karakol bölgesinde her yapı türünden karakol seviyesi kadar kurulabilir', () => {
  const w = makeWorld();
  const { c, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  const op = addStruct(c, B, zid, 17, cellInZone(c, zid), { hp: 520, maxHp: 520, level: 1 });
  B.gold = 9999; B.wood = 9999; B.food = 9999;
  // Verilen yöne yakın, 2×2 ayak izi tamamen boş/yürünebilir ve bölge içinde kalan kamp köşesi
  const freeCamp = (dx, dy) => {
    const z = c.continent.zones[zid];
    for (let r = 0; r <= 60; r += 4) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const cell = cellNear(c, zid, z.cx + dx + Math.cos(a) * r, z.cy + dy + Math.sin(a) * r);
        if (!cell) continue;
        const fp = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([ox, oy]) => [cell.gx + ox, cell.gy + oy]);
        const ok = fp.every(([x, y]) => {
          if (c.cellOcc.has(`${x},${y}`)) return false;
          const lp = isoToLogical(x, y);
          return zoneAtLogical(c.continent, lp.lx, lp.ly) === zid && !c.nav.isTerrainBlocked(lp.lx, lp.ly, false);
        });
        const clp = isoToLogical(cell.gx + 0.5, cell.gy + 0.5);
        if (ok && zoneAtLogical(c.continent, clp.lx, clp.ly) === zid) return cell;
      }
    }
    return null;
  };
  const tryBuild = (code, dx, dy) => {
    const cell = freeCamp(dx, dy);
    assert.ok(cell, 'boş 2×2 alan bulunamadı');
    return c.handleBuildCamp(B.id, { code, gx: cell.gx, gy: cell.gy });
  };
  // Sv.1: her türden 1 (maden 1, kışla 1)
  assert.ok(tryBuild(13, 30, 0).ok, 'ilk maden kurulmalı');
  const r2 = tryBuild(13, -30, 0);
  assert.ok(r2.error && r2.limit && /Sv\.2/.test(r2.error), `ikinci maden Sv.1'de reddedilmeli: ${r2.error}`);
  assert.ok(tryBuild(11, 0, 30).ok, 'ilk atlı kışlası kurulmalı');
  assert.ok(tryBuild(12, 0, -30).ok, 'farklı türde okçu kışlası da kurulabilmeli');
  // Kuleler Karakol seviyesine bağlı değil: sınırsız
  assert.strictEqual(c._zoneLimitError(B, zid, 3), null);
  addStruct(c, B, zid, 3, cellInZone(c, zid, 20, 20));
  assert.strictEqual(c._zoneLimitError(B, zid, 3), null, 'kule sınırsız');
  assert.strictEqual(c._zoneLimitError(B, zid, 1), null, 'duvar sınırsız');
  // Karakol Sv.2 → her türden 2
  op.level = 2;
  assert.ok(tryBuild(13, -30, 0).ok, 'Sv.2 karakolla ikinci maden kurulmalı');
  assert.strictEqual(c._zoneLimitError(B, zid, 3), null);
  const r3 = tryBuild(13, -20, 30);
  assert.ok(r3.error && /Sv\.3/.test(r3.error), 'üçüncü maden Sv.2\'de reddedilmeli');
  w.done();
});

test('karakol seviyesi bölgedeki üretimi artırır', () => {
  const w = makeWorld();
  const { c, B } = w;
  const zid = neutralZone(c);
  c.zoneOwners[zid] = B.id;
  const op = addStruct(c, B, zid, 17, cellInZone(c, zid), { hp: 520, maxHp: 520, level: 1 });
  addStruct(c, B, zid, 13, cellInZone(c, zid, 30, 0));
  const g1 = c._computeRates(B).gold;
  op.level = 5;
  const g5 = c._computeRates(B).gold;
  assert.ok(g5 > g1, 'Sv.5 karakol bölgesinde altın üretimi artmalı');
  w.done();
});
