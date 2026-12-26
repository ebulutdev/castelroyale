// Yeteneklerin bağımsız denetimi: ağ gecikmesi (sanal saat ve sanal hat), bozulan mızrak sırası, kopma, rastgele sahnelerde kural taraması,
// küçük savaş dengesi. Hepsi belirlenimcidir: rastgelelik tohumlu, saat sahte. Gerçek soketli ölçüm: fp_net.test.js.
// node --test server/test/abilities_net_balance.test.js
const test = require('node:test');
const assert = require('node:assert');
const { performance } = require('node:perf_hooks');
const { BlitzManager } = require('../blitz');
const Heroes = require('../heroes');

const AB = Heroes.getHeroDef('commander').abilities, IDS = Object.keys(AB), HITS = ['quake', 'spear', 'doom', 'breach'];
const LX = 13.5765, LY = 9.6, TICK = 100;
const SPOT = { x: 600, y: 620 };                    // seed 254052: dağdan, sınırdan ve yapılardan uzak
const ground = (dx, dy) => Math.hypot(dx / LX, dy / LY);

let fake = 1e6, seed = 1;
const real = { now: performance.now, random: Math.random };
const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
test.before(() => { performance.now = () => fake; Math.random = rand; });
test.after(() => { performance.now = real.now; Math.random = real.random; });

const place = (c, u, x, y) => {
  u.wx = u.targetWx = u.anchorWx = x; u.wy = u.targetWy = u.anchorWy = y;
  u.zoneId = u.assignedZoneId = c._zoneAt(x, y); u.moveOrder = false; u.isGarrisoned = false; u.homeCampId = null; u.stance = 'aggressive';
};

/** Üç krallık (a, b, m), yalnız komutanlar; a'nınki düzlükte. Üretim ve bot kapalı */
function world(s, run) {
  seed = s;
  const M = new BlitzManager({ sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} }, { claimMatchReward: () => ({ profile: null }) });
  const c = M.createContinent({ seed: 254052, opts: { botFill: false } });
  clearTimeout(c._timer);
  try {
    const P = ['a', 'b', 'm'].map((id, i) => c._createPlayerEntity({ id, token: `t${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: i }));
    c.botsSpawned = true; c.status = 'running'; c.elapsed = 100; c.wolfDens.length = 0;
    for (const p of P) for (const st of p.structures) st._trainAcc = st._eliteAcc = -1e9;
    for (const u of [...c.units.values()]) if (!u.hero) c.units.delete(u.id);
    const hero = (p) => c.units.get(p.heroes.commander.unitId), rec = (p) => p.heroes.commander, log = [];
    const push = c._pushEvent.bind(c);
    c._pushEvent = (e, i) => { log.push({ ...e, at: fake }); return push(e, i); };
    place(c, hero(P[0]), SPOT.x, SPOT.y);
    const add = (p, kind, x, y, more) => { const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind, wx: x, wy: y }); place(c, u, x, y); return Object.assign(u, more); };
    const tick = (n = 1) => { for (let i = 0; i < n; i++) { fake += TICK; c._tick(); } };
    const use = (p, ability, more) => c.handleHeroAbility(p.id, { ability, ...more });
    return run({ c, P, hero, rec, log, add, tick, use, of: (type) => log.filter((e) => e.type === type) });
  } finally { for (const x of [...M.continents.values()]) x.destroy(); }
}
const DUMMY = { hp: 1e6, maxHp: 1e6, staggerUntil: 1e9 };

// ---------------------------------------------------------------- ağ

/** Sanal hat: istemci 20 Hz girdi yollar, paketler rtt/2 + titreme kadar gecikir, sıra korunur. Basıştan sonrasını ölçer */
function wire(id, rtt, jitter, { cheat = false, hold = 0 } = {}) {
  return world(rtt * 31 + jitter + id.length * 7 + hold, ({ c, P, hero, rec, log, add }) => {
    const [A, B] = P, h = hero(A), up = [], down = [];
    let lastUp = 0, lastDown = 0, seq = 0, seen = 0, seenAt = fake, n = 0;
    const sent = new Map();
    c._sentAt = (s) => sent.get(s) ?? NaN;
    const send = (f) => { lastUp = Math.max(lastUp, fake + rtt / 2 + rand() * jitter); up.push([lastUp, f]); };
    c.handlePossess('a', { on: true });
    const foe = add(B, 'soldier', h.wx + 3 * LX, h.wy, DUMMY);
    add(A, 'soldier', h.wx - 2 * LX, h.wy, DUMMY);      // boruyu duyacak asker
    rec(A).ult = 100;
    let hits = 0, pressed = 0, arrived = 0, struck = 0, ack = null;
    const dmg = c._applyUnitDamage.bind(c);
    c._applyUnitDamage = (at, o, ...r) => { if (at === h && o === foe) hits++; return dmg(at, o, ...r); };
    const T0 = fake, pressAt = T0 + 900 + Math.floor(rand() * 20) * 5;
    for (; fake < T0 + 900 + hold + 2200; fake += 5) {
      while (up.length && up[0][0] <= fake) up.shift()[1]();
      while (down.length && down[0][0] <= fake) { seen = down.shift()[1]; seenAt = fake; }
      const t = fake - T0;
      if (t % 50 === 0) { const m = { n: ++n, x: h.wx, y: h.wy, fx: 1, fy: 0, r: 0, b: 0, s: cheat ? 1 : seen, a: cheat ? 0 : fake - seenAt }; send(() => c.handleHeroInput('a', m)); }
      const to = { wx: h.wx + 300, wy: h.wy };
      if (!pressed && fake >= pressAt) {
        pressed = fake;
        send(() => { arrived = fake; const r = c.handleHeroAbility('a', { ability: id, ...to, ...(id === 'spear' ? { phase: 'aim' } : null) }); if (id !== 'spear') ack = r; });
        if (id === 'spear' && !hold) send(() => { ack = c.handleHeroAbility('a', { ability: id, phase: 'throw', ...to }); });
      }
      if (hold && pressed && fake === pressed + hold) send(() => { ack = c.handleHeroAbility('a', { ability: id, phase: 'throw', ...to }); });
      if (t % TICK === 0 && t) { c._tick(); sent.set(++seq, fake); lastDown = Math.max(lastDown, fake + rtt / 2 + rand() * jitter); down.push([lastDown, seq]); }
      const e = !struck && log.find((x) => x.type === id);
      if (e) struck = fake;
    }
    return { events: log.filter((x) => x.type === id).length, hits, ack, press: struck - pressed, server: struck - arrived, left: c._publicPlayerSummary(A).heroes.commander };
  });
}

test('ağ: 0-250 ms ve titremede tek istek tek vuruş; indirim 100 ms ve bir tiki aşmaz', () => {
  for (const [rtt, jitter] of [[0, 0], [80, 0], [150, 60], [250, 100]]) for (const id of IDS) {
    const r = wire(id, rtt, jitter), ad = `${id} ${rtt}+${jitter} ms`;
    assert.ok(r.ack?.ok, `${ad}: ${r.ack?.error}`);
    assert.strictEqual(r.events, 1, ad);
    assert.strictEqual(r.hits, HITS.includes(id) ? 1 : 0, `${ad} isabet`);
    if (AB[id].cd) assert.ok(r.left.ab[id] > AB[id].cd - 4, `${ad} bekleme ${r.left.ab[id]}`); else assert.ok(r.left.ult < 2, `${ad} puan ${r.left.ult}`);
    const wind = AB[id].wind * 1000;
    if (AB[id].instant) assert.ok(r.server <= 5, `${ad} anında işler: ${r.server}`);
    else assert.ok(r.server >= wind - 100 - TICK - 5 && r.server <= wind + TICK + jitter + 5, `${ad} varış→vuruş ${r.server}`);
  }
});

test('ağ: girdideki s ve a alanıyla oynamak indirimi 100 ms üstüne çıkarmaz', () => {
  for (const id of ['quake', 'banner', 'doom']) {
    const r = wire(id, 0, 0, { cheat: true });
    assert.ok(r.ack.ms >= AB[id].wind * 1000 - 100, `${id} ${r.ack.ms}`);
    assert.strictEqual(r.events, 1);
  }
  world(3, ({ c, hero, P, use }) => {
    c.handlePossess('a', { on: true });
    c._sentAt = () => fake - 1500;
    const h = hero(P[0]);
    [0, -1e9, 1e9, NaN, Infinity, -Infinity, '5', {}, null].forEach((a, i) => c.handleHeroInput('a', { n: i + 1, x: h.wx, y: h.wy, fx: 1, fy: 0, s: 1, a }));
    assert.ok(h.ctl.lag >= 0 && h.ctl.lag < 2000, `${h.ctl.lag}`);
    assert.strictEqual(use(P[0], 'quake').ms, 250);
  });
});

test('ağ: bekletilen mızrak bırakıldıktan 0,1 sn sonra çıkar (rakip hattı görür)', () => {
  for (const rtt of [0, 150]) { const r = wire('spear', rtt, 0, { hold: 1000 }); assert.deepStrictEqual([r.events, r.hits, r.ack.ms], [1, 1, 200]); assert.ok(r.press - 1000 - rtt / 2 >= 95 && r.press - 1000 - rtt / 2 <= 200 + 5, `${rtt}: ${r.press}`); }
});

test('mızrağın bozulan sırası: en çok bir atış, artık iş kalmaz', () => {
  const T = { wx: SPOT.x + 300, wy: SPOT.y }, aim = ['spear', { phase: 'aim' }], thr = ['spear', { phase: 'throw', ...T }], can = ['spear', { phase: 'cancel' }];
  for (const [ad, L, shots, cd] of [
    ['yalın', [aim, thr], 1, 30], ['atış nişandan önce', [thr, aim, can], 0, 0], ['çift atış', [aim, thr, thr], 1, 30], ['çift nişan', [aim, aim, thr], 1, 30],
    ['atıştan sonra vazgeç', [aim, thr, can], 1, 30], ['vazgeçip at', [aim, can, thr], 0, 0], ['nişansız', [thr, thr], 0, 0], ['nişan + nişansız istek', [aim, ['spear', T], can], 0, 0],
    ['araya başka yetenek', [aim, ['quake'], thr], 1, 30], ['kilitte saklanan atılır', [['warcry'], aim, thr], 1, 30], ['kilitte saklanan geri alınır', [['warcry'], aim, can], 0, 0],
    ['saklının üstüne başka istek', [['warcry'], aim, ['shieldwall'], thr], 0, 0], ['unutulan', [aim], 0, 0],
  ]) world(9, ({ c, P, use, tick, add, of, rec, hero }) => {
    c.handlePossess('a', { on: true });
    const foe = add(P[1], 'soldier', SPOT.x + 3 * LX, SPOT.y, DUMMY);
    let k = 0;
    const input = () => c.handleHeroInput('a', { n: ++k, x: SPOT.x, y: SPOT.y, fx: 1, fy: 0, r: 0, b: 0 });
    for (const [id, m] of L) use(P[0], id, m);
    for (let i = 0; i < 48; i++) { input(); tick(); if (i === 6) assert.ok(1e6 - foe.hp <= (shots ? 85 : 0), `${ad}: ${1e6 - foe.hp}`); }
    assert.strictEqual(of('spear').length, shots, ad);
    assert.strictEqual(rec(P[0]).abilityAt?.spear ? 30 : 0, cd, ad);
    assert.ok(!hero(P[0]).cast && !c.skillQ?.length && !rec(P[0]).next, `${ad}: artık iş`);
  });
});

test('kopma: kesinleşen vuruş bir kez iner, nişan ve saklı istek düşer; geri gelen yeniden kullanabilir', () => {
  for (const id of ['quake', 'banner', 'doom', 'spear']) for (const wait of [0, 1, 2]) world(11, ({ c, P, use, tick, of, rec, hero }) => {
    rec(P[0]).ult = 100;
    c.handlePossess('a', { on: true });
    assert.ok(use(P[0], id, id === 'spear' ? { phase: 'aim' } : null).ok);
    tick(wait);
    c.handleDisconnect('a');
    tick(3);
    c.attachSocket(P[0], { id: 'yeni', join() {}, data: {} });
    tick(15);
    assert.strictEqual(of(id).length, id === 'spear' ? 0 : 1, `${id} ${wait}`);
    assert.ok(!hero(P[0]).cast && !c.skillQ.length);
    if (id === 'doom') assert.ok(rec(P[0]).ult < 2);
    assert.ok(c.handlePossess('a', { on: true }).ok);
    assert.ok(use(P[0], 'warcry').ok);
  });
});

// ---------------------------------------------------------------- kurallar

test('yer dairesi: quake, doom ve sancak 24 yönde aynı uzaklıkta biter', () => {
  for (const [id, R] of [['quake', AB.quake.radius / LX], ['doom', 10], ['banner', AB.banner.radiusM]]) world(13, ({ c, P, use, tick, add, rec, hero }) => {
    rec(P[0]).ult = 100;
    const h = hero(P[0]), own = id === 'banner', at = (m) => Array.from({ length: 24 }, (_, i) => { const a = i * Math.PI / 12; return add(P[own ? 0 : 1], 'soldier', h.wx + Math.cos(a) * m * LX, h.wy + Math.sin(a) * m * LY, { ...DUMMY, hp: 5e5 }); });
    c.lakesFrozen = false;
    // Yalnız kuyruk: birimler yerinden oynamasın
    const inn = at(R - 0.05), out = at(R + 0.05);
    const step = () => { c.elapsed += 0.1; c.grid.clear(); for (const u of c.units.values()) c.grid.insert(u); Heroes.tickSkills(c, 0.1); };
    step(); assert.ok(use(P[0], id).ok);
    for (let i = 0; i < 20; i++) step();
    assert.ok(inn.every((u) => u.hp !== 5e5), `${id} içi`);
    assert.ok(out.every((u) => u.hp === 5e5), `${id} dışı`);
  });
});

test('rastgele sahneler: dost ateşi, çift isabet, uzun ya da sık sersemletme, takılan iş, bozuk sayı yok', () => {
  for (let q = 1; q <= 14; q++) world(q * 101, ({ c, P, hero, rec, log, add, tick }) => {
    const [A, B, M] = P, spots = [[SPOT.x, SPOT.y]];
    M.teamId = A.teamId; for (const u of c.units.values()) if (u.ownerId === 'm') u.teamId = A.teamId;
    if (q % 2) { c.elapsed = 600; c.lakesFrozen = true; }
    // Dağ kenarı, göl, sınır: haritanın rastgele bir yeri
    for (let i = 0; i < 300 && q > 3; i++) { const x = rand() * 2000 - 200, y = rand() * 1700 - 200; if (c._zoneAt(x, y, -1) >= 0 && !c.nav.isTerrainBlocked(x, y, c.lakesFrozen)) { spots[0] = [x, y]; break; } }
    const near = () => { for (let i = 0; i < 80; i++) { const x = spots[0][0] + (rand() - 0.5) * 18 * LX, y = spots[0][1] + (rand() - 0.5) * 18 * LY; if (c._zoneAt(x, y, -1) >= 0 && !c.nav.isTerrainBlocked(x, y, c.lakesFrozen)) return [x, y]; } return spots[0]; };
    for (const p of P) { place(c, hero(p), ...near()); rec(p).ult = 100; hero(p).hp = hero(p).maxHp = 3000; }
    for (let i = 0; i < 36; i++) add(P[i % 3], ['soldier', 'archer', 'paladin', 'knight'][i % 4], ...near());
    let inside = 0;
    const last = new Map(), undo = [], guard = (k) => { const g = Heroes[k]; Heroes[k] = (...a) => { inside++; try { return g(...a); } finally { inside--; } }; undo.push(() => { Heroes[k] = g; }); };
    ['tickSkills', 'tickHeroDash', 'useHeroAbility'].forEach(guard);
    const push = c._pushEvent;
    c._pushEvent = (e, i) => { if (HITS.includes(e.type)) last.set(e.unitId, { id: e.type, hit: new Set() }); return push(e, i); };
    const watch = (k, target, foe) => { const g = c[k].bind(c); c[k] = (...a) => { const L = inside && a[0]?.hero ? last.get(a[0].id) : null, o = target(a);
      if (L && o.hp > 0) { assert.ok(foe(a), `${L.id}: dosta vurdu`); assert.ok(!L.hit.has(o), `${L.id}: ikinci isabet`); L.hit.add(o); } return g(...a); }; };
    const hostile = (a, o, t) => c._isHostile(a.ownerId, a.teamId, o, t);
    watch('_applyUnitDamage', (a) => a[1], (a) => hostile(a[0], a[1].ownerId, a[1].teamId));
    watch('_applyStructureDamage', (a) => a[2], (a) => hostile(a[0], a[1].id, a[1].teamId));
    try {
      const late = [];
      for (let i = 0; i < 60; i++) {
        for (const p of P) {
          const h = hero(p);
          if (!h || rand() > 0.35) continue;
          const id = IDS[Math.floor(rand() * 8)], w = rand() * 6.283, m = { wx: h.wx + Math.cos(w) * 200, wy: h.wy + Math.sin(w) * 200 };
          if (id === 'doom') rec(p).ult = 100; else rec(p).abilityAt = {};
          if (id === 'spear' && rand() < 0.5) { late.push([i + 1 + Math.floor(rand() * 7), p.id, { ability: id, ...m, phase: rand() < 0.7 ? 'throw' : 'cancel' }]); m.phase = 'aim'; }
          c.handleHeroAbility(p.id, { ability: id, ...m });
        }
        for (const [k, p, m] of late) if (k === i) c.handleHeroAbility(p, m);
        if (q % 4 === 0 && i === 30) c._applyUnitDamage(null, hero(B), 1e7);
        const was = new Map(P.map((p) => [hero(p), hero(p)?.fpStunAt]));
        tick();
        for (const u of c.units.values()) {
          assert.ok(Number.isFinite(u.hp + u.wx + u.wy) && u.hp > 0 && u.hp <= u.maxHp + 1e-6, `${u.kind} ${u.hp} ${u.wx}`);
          if (!u.hero) continue;
          assert.ok(!(u.staggerUntil > c.elapsed + 0.8001), 'komutan en çok 0,8 sn sersemler');
          const t0 = was.get(u);
          if (t0 !== undefined && u.fpStunAt !== t0) assert.ok(u.fpStunAt - t0 >= 1.999, `sersemletme arası ${u.fpStunAt - t0}`);
          assert.ok(!u.cast || c.elapsed < u.cast.from + 5, 'takılan iş');
        }
      }
      assert.ok(log.some((e) => HITS.includes(e.type)), 'sahne boş geçmedi');
    } finally { undo.forEach((f) => f()); }
  });
});

test('hazırlık her tikte ölümle kesilir, elenme ve maç bitişi iş bırakmaz', () => {
  for (let k = 0; k < 10; k++) world(17, ({ c, P, hero, rec, use, tick, of }) => {
    rec(P[0]).ult = 100;
    assert.ok(use(P[0], 'doom').ok);
    tick(k);
    if (k % 3 === 0) c._applyUnitDamage(null, hero(P[0]), 1e7);
    else if (k % 3 === 1) c._applyStructureDamage(null, P[0], P[0].structures.find((s) => s.code === 99), 1e7);
    else c._finishMatch();
    tick(20);
    assert.strictEqual(of('doom').length, 0, `${k}`);
    assert.strictEqual(c.skillQ.length, 0);
    if (k % 3 === 0) assert.strictEqual(rec(P[0]).ult, 85);
  });
});

test('ittifak bozulunca sancak eski müttefiki korumaz', () => world(19, ({ c, P, use, tick, add }) => {
  P[2].teamId = P[0].teamId;
  const u = add(P[2], 'soldier', SPOT.x + 5, SPOT.y, DUMMY);
  assert.ok(use(P[0], 'banner').ok);
  tick(5);
  assert.strictEqual(Heroes.guardDamage(c, u, 100, false), 85);
  P[2].teamId = u.teamId = 'm';
  assert.strictEqual(Heroes.guardDamage(c, u, 100, false), 100);
}));

// ---------------------------------------------------------------- denge

/** Eş iki ordu; side temasta skill'i bir kez kullanır. Kalan can payı farkı */
function battle(s, skill, side, flip) {
  return world(s, ({ c, P, hero, rec, use, add }) => {
    const KIT = ['soldier', 'soldier', 'soldier', 'soldier', 'soldier', 'soldier', 'paladin', 'paladin', 'archer', 'archer', 'archer', 'archer', 'knight', 'knight'], two = P.slice(0, 2);
    const army = (p) => { let v = 0; for (const u of c.units.values()) if (u.ownerId === p.id) v += u.hp; return v; };
    two.forEach((p, k) => { const d = (k ^ flip) ? 1 : -1; place(c, hero(p), SPOT.x + d * 60, SPOT.y); KIT.forEach((kind, i) => add(p, kind, SPOT.x + d * (50 + Math.floor(i / 7) * 22) + rand() * 3, SPOT.y + ((i % 7) - 3) * 17 + rand() * 3)); });
    const full = two.map(army), h = hero(P[side]);
    let done = !skill;
    for (let i = 0; i < 500 && army(P[0]) > 0 && army(P[1]) > 0; i++) {
      for (const p of two) rec(p).respawnAt = 1e9;
      fake += TICK; c._tick();
      if (done || h.hp <= 0 || h.state !== 'attack') continue;
      if (skill === 'doom') rec(P[side]).ult = 100;
      let near = null, best = Infinity;
      for (const u of c.units.values()) { const d = ground(u.wx - h.wx, u.wy - h.wy); if (u.ownerId === P[1 - side].id && !u.hero && d < best) { best = d; near = u; } }
      if (near) done = !!use(P[side], skill, { wx: near.wx, wy: near.wy }).ok;
    }
    const left = two.map((p, k) => army(p) / full[k]);
    return left[side] - left[1 - side];
  });
}

test('denge: eş ordularda taraf üstünlüğü yok, her yetenek kullanana yarar, en çok ulti', () => {
  const mean = (skill, n = 12) => { let v = 0; for (let i = 0; i < n; i++) v += battle(500 + i, skill, i % 2, (i >> 1) % 2); return v / n; };
  const none = mean(null, 16), gain = Object.fromEntries(['warcry', 'quake', 'spear', 'banner', 'doom'].map((id) => [id, mean(id)]));
  assert.ok(Math.abs(none) < 0.25, `yeteneksiz ${none}`);
  for (const id in gain) assert.ok(gain[id] > none + 0.03, `${id} ${gain[id]}`);
  for (const id in gain) if (id !== 'doom') assert.ok(gain.doom > gain[id], `ulti ${gain.doom} <= ${id} ${gain[id]}`);
});

test('iki müttefik sancağının şifası toplanmaz; ulti atan savuşturulsa da sersemlemez', () => world(23, ({ c, P, use, tick, add, hero }) => {
  P[2].teamId = P[0].teamId;
  const h0 = hero(P[0]), h2 = hero(P[2]);
  h2.teamId = P[0].teamId; h2.wx = h0.wx + 10; h2.wy = h0.wy;
  const u = add(P[0], 'soldier', h0.wx + 5, h0.wy, DUMMY);
  assert.ok(use(P[0], 'banner').ok); assert.ok(use(P[2], 'banner').ok);
  tick(5);
  assert.strictEqual(c.banners.length, 2);
  u.hp = u.maxHp / 2;
  const before = u.hp; tick(10);
  assert.ok(Math.abs((u.hp - before) / u.maxHp - 0.02) < 0.004, `${(u.hp - before) / u.maxHp}`);
  h0.firmUntil = c.elapsed + 0.5;
  assert.strictEqual(require('../heroes/control').stagger(c, h0, 1), false);
}));
