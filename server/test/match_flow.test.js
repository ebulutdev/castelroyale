// Komutan yetenekleri, saldırı uyarısı, final çarpanı, maç özeti, sandık/görev/görünüm kalıcılığı.
// node --test server/test/match_flow.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS } = require('../blitz');
const { createDb } = require('../db');
const Rewards = require('../rewards');

function makeWorld(db = { claimMatchReward: () => ({ profile: null }) }) {
  const sent = [];
  const io = { sockets: { sockets: new Map() }, to() { return { emit(e, p) { sent.push([e, p]); } }; }, emit() {} };
  const blitz = new BlitzManager(io, db);
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1);
  c.wolfDens.length = 0;
  c.elapsed = 100;
  c.pendingEvents.length = 0;
  const hero = (p) => [...c.units.values()].find((u) => u.ownerId === p.id && u.kind === 'commander');
  return { c, A, B, sent, hero, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); } };
}
const near = (c, p, kind, u, dx, dy) => c._createUnit({ ownerId: p.id, teamId: p.teamId, kind, wx: u.wx + dx, wy: u.wy + dy });

test('Savaş Narası: yakındaki dost askerler daha sık vurur, bekleme süresi işler', () => {
  const w = makeWorld(); const { c, A, hero } = w;
  const h = hero(A);
  const s = near(c, A, 'soldier', h, 20, 0);
  const st = UNIT_STATS.soldier;
  assert.strictEqual(c._atkCd(s, st), st.atkCd);
  const r = c.handleHeroAbility(A.id, { ability: 'warcry' });
  assert.ok(r.ok, r.error);
  assert.ok(c._atkCd(s, st) < st.atkCd);
  assert.ok(c.handleHeroAbility(A.id, { ability: 'warcry' }).error, 'bekleme süresinde kullanılamaz');
  c.elapsed += 7;
  assert.strictEqual(c._atkCd(s, st), st.atkCd, 'etki sona ermeli');
  c.elapsed += 40;
  assert.ok(c.handleHeroAbility(A.id, { ability: 'warcry' }).ok);
  w.done();
});

test('Yarma Hücumu: komutan ileri atılır, yoldaki düşmana bir kez vurur, dağa girmez', () => {
  const w = makeWorld(); const { c, A, B, hero } = w;
  const h = hero(A);
  for (const u of [...c.units.values()]) if (u !== h) c.units.delete(u.id);
  let dir = null;
  for (let k = 0; k < 32 && !dir; k++) {
    const a = k * Math.PI / 16;
    let ok = true;
    for (let d = 8; d <= 150 && ok; d += 8) if (c.nav.isTerrainBlocked(h.wx + Math.cos(a) * d, h.wy + Math.sin(a) * d, false) || c._zoneAt(h.wx + Math.cos(a) * d, h.wy + Math.sin(a) * d) !== h.zoneId) ok = false;
    if (ok) dir = a;
  }
  assert.ok(dir !== null, 'açık yön bulunmalı');
  const e = near(c, B, 'paladin', h, Math.cos(dir) * 60, Math.sin(dir) * 60);
  const x = h.wx, y = h.wy, hp = e.hp;
  let hits = 0;
  const o = c._applyUnitDamage.bind(c);
  c._applyUnitDamage = (a, t, ...r) => { if (a === h && t === e && h.dash) hits++; return o(a, t, ...r); };
  assert.ok(c.handleHeroAbility(A.id, { ability: 'breach', wx: h.wx + Math.cos(dir) * 100, wy: h.wy + Math.sin(dir) * 100 }).ok);
  for (let t = 0; t < 1; t += 0.1) { c.elapsed += 0.1; c._tickUnits(0.1); }
  assert.ok(Math.hypot(h.wx - x, h.wy - y) > 90, 'ileri atılmalı');
  assert.strictEqual(hits, 1, 'dalışta tek vuruş');
  assert.ok(e.hp < hp);
  assert.strictEqual(h.dash, null);
  assert.ok(!c.nav.isTerrainBlocked(h.wx, h.wy, false));
  w.done();
});

test('ölü komutan yetenek kullanamaz; geçersiz istek hata döner', () => {
  const w = makeWorld(); const { c, A, hero } = w;
  assert.ok(c.handleHeroAbility(A.id, { ability: 'yok' }).error);
  assert.ok(c.handleHeroAbility(A.id, { ability: 'breach' }).error, 'yön olmadan dalınmaz');
  c.units.delete(hero(A).id);
  assert.ok(c.handleHeroAbility(A.id, { ability: 'warcry' }).error);
  w.done();
});

test('toprağına vurulan oyuncu seyrek aralıkla uyarılır', () => {
  const w = makeWorld(); const { c, A, B, hero } = w;
  const v = near(c, A, 'soldier', hero(A), 10, 0), a = near(c, B, 'soldier', hero(A), 20, 0);
  for (let i = 0; i < 5; i++) c._applyUnitDamage(a, v, 5);
  const ev = c.pendingEvents.filter((e) => e.type === 'underAttack');
  assert.strictEqual(ev.length, 1);
  assert.strictEqual(ev[0].ownerId, A.id);
  assert.strictEqual(ev[0].by, B.id);
  w.done();
});

test('müttefik botun toprağına vurulunca insan oyuncuya haber gider, müttefiksiz botunki yollanmaz', () => {
  const w = makeWorld(); const { c, A, B, hero } = w;
  const hit = () => { c.stats.alertAt.clear(); c.pendingEvents.length = 0; c._applyUnitDamage(near(c, A, 'soldier', hero(B), 20, 0), near(c, B, 'soldier', hero(B), 10, 0), 5); return c.pendingEvents.filter((e) => e.type === 'underAttack').length; };
  B.isBot = true;
  assert.strictEqual(hit(), 0);
  const C = c._createPlayerEntity({ id: 'pC', token: 'tok_pC', nickname: 'pC', color: '#00ff00', isBot: false, slotIndex: 2 });
  C.teamId = B.teamId;
  assert.strictEqual(hit(), 1);
  w.done();
});

test('yıkılan kalenin olayı sahibini ve yıkanı taşır, olay kuyruğu doluyken de yollanır', () => {
  const w = makeWorld(); const { c, A, B, hero } = w;
  const fort = B.structures.find((s) => s.code === 99);
  const C = c._createPlayerEntity({ id: 'pC', token: 'tok_pC', nickname: 'pC', color: '#00ff00', isBot: false, slotIndex: 2 });
  C.teamId = B.teamId;
  while (c.pendingEvents.length < 80) c.pendingEvents.push({ type: 'melee' });
  c._applyStructureDamage(hero(A), B, fort, 1e6);
  const ev = c.pendingEvents.filter((e) => e.type === 'structDestroyed');
  assert.deepStrictEqual(ev.map((e) => [e.code, e.o, e.by, e.allies]), [[99, B.id, A.id, [C.id]]]);
  w.done();
});

test('öldürme puanı kalıcıdır, finalde fethedilen bölge iki kat sayılır', () => {
  const w = makeWorld(); const { c, A, B, hero } = w;
  const v = near(c, B, 'soldier', hero(A), 10, 0), k = near(c, A, 'soldier', hero(A), 20, 0);
  c._applyUnitDamage(k, v, 9999);
  assert.ok(A.battleScore > 0);
  c.stats.trackZones(c);
  const zs = c.continent.zones.filter((z) => !z.isSpawn && c.zoneOwners[z.id] === null && z.biome !== 'rune' && z.biome !== 'mine' && z.biome !== 'lake_fish');
  c._recalcPlayerStats(A); const s0 = A.score;
  c.zoneOwners[zs[0].id] = A.id; c.stats.trackZones(c); c._recalcPlayerStats(A); const s1 = A.score;
  c.finaleActive = true;
  c.zoneOwners[zs[1].id] = A.id; c.stats.trackZones(c); c._recalcPlayerStats(A); const s2 = A.score;
  assert.strictEqual(s1 - s0, 90);
  assert.strictEqual(s2 - s1, 180);
  c.zoneOwners[zs[1].id] = null; c.stats.trackZones(c);
  assert.strictEqual(c.finaleZones.has(zs[1].id), false);
  assert.strictEqual(c.stats.of(A.id).zones, 2);
  w.done();
});

test('maç sonu: sıra ödülleri kademeli, özet ve görev ilerlemesi yazılır', () => {
  const calls = [];
  const w = makeWorld({ claimMatchReward: (r) => { calls.push(r); return { profile: null }; }, applyQuestStats: (t, s) => calls.push([t, s]) });
  const { c, sent } = w;
  const t = [1, 2, 3, 4, 8].map((r) => c._rewardForRank(r, 8).trophyDelta);
  assert.deepStrictEqual(t, [30, 22, 17, 12, 12]);
  assert.strictEqual(c._rewardForRank(2, 2).trophyDelta, 12);
  c._finishMatch();
  const end = sent.find(([e]) => e === 'continent:ended')[1];
  assert.ok(end.summary.stats.pA && Array.isArray(end.summary.history));
  assert.ok(calls.some((x) => Array.isArray(x) && x[1].matches === 1));
  w.done();
});

test('hazine: sandık bir kez açılır, görev bir kez ödenir, görünüm satın alınıp takılır', () => {
  const d = createDb(':memory:');
  const tk = d.getOrCreateProfile('tok_h', 'Hazine').token;
  d.claimMatchReward({ matchId: 'm1', token: tk, rank: 1, trophyDelta: 30, goldDelta: 150, chestRarity: 'gold' });
  let T = d.getTreasury(tk);
  assert.strictEqual(T.chests.length, 1);
  const g0 = T.gold;
  const r = d.openChest(tk, T.chests[0].id, () => 0);
  assert.ok(r.ok && r.gold >= 120 && r.item);
  assert.ok(d.openChest(tk, T.chests[0].id).error, 'ikinci kez açılamaz');
  T = d.getTreasury(tk);
  assert.strictEqual(T.gold, g0 + r.gold);
  assert.strictEqual(T.quests.length, 3);
  const q = T.quests[0];
  assert.ok(d.claimQuest(tk, q.id).error, 'bitmeden ödül yok');
  d.applyQuestStats(tk, { [Rewards.QUESTS[q.id].stat]: 9999 });
  assert.ok(d.claimQuest(tk, q.id).ok);
  assert.ok(d.claimQuest(tk, q.id).error, 'iki kez alınamaz');
  assert.ok(d.buyCosmetic(tk, 'constructor').error);
  const other = T.cosmetics.find((x) => !x.owned && x.type === 'ring' && x.rarity === 'wood');
  assert.ok(d.buyCosmetic(tk, other.id).ok);
  assert.ok(d.equipCosmetic(tk, other.id).equipped);
  assert.strictEqual(d.getEquipped(tk).ring, other.color);
  assert.ok(d.openChest('baska', 'x').error);
  d.close();
});

test('maç sonu yayını kimsenin giriş anahtarını taşımaz', () => {
  const w = makeWorld({ claimMatchReward: ({ token }) => ({ profile: { token, nickname: 'x' } }) });
  w.c._finishMatch();
  const end = w.sent.find(([e]) => e === 'continent:ended')[1];
  assert.strictEqual(end.rewardsByPlayer.pA.rank > 0, true);
  assert.ok(!/tok_p|"token"/.test(JSON.stringify(end)));
  w.done();
});

test('oyuncu kimliği jetondan türemez: aynı harflerle başlayan iki jeton iki ayrı oyuncudur', () => {
  const c = new BlitzManager({ sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} }, {}).createContinent({ seed: 254052, lobbyId: 'l', opts: { botFill: false } });
  clearTimeout(c._timer);
  c.status = 'deploy';
  c.startFromLobby([{ token: 'ayniharfler_1', nickname: 'a', slotIndex: 0 }, { token: 'ayniharfler_2', nickname: 'b', slotIndex: 1 }]);
  const a = c.tokenToPlayerId.get('ayniharfler_1'), b = c.tokenToPlayerId.get('ayniharfler_2');
  assert.ok(a && b && a !== b && c.players.size === 2);
  assert.ok(!a.includes('ayni'));
  c.destroy();
});
