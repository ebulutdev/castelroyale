// Baş Komutanın beş yeteneği: bekleme, alan, süre, dost/düşman ayrımı, ölü ve sersem komutan, bozuk yük, bot kullanımı.
// node --test server/test/skills.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, BlitzContinent, UNIT_STATS } = require('../blitz');
const Heroes = require('../heroes');
const { structCenter } = require('../heroes/hitscan');

const AB = Heroes.getHeroDef('commander').abilities;
const IDS = ['warcry', 'shieldwall', 'quake', 'rally', 'breach'];
// Hasar azaltma ve hız blitz.js'ten sorulur (Heroes.wallDamage, Heroes.moveMult); kanca yoksa o denemeler atlanır
const src = (m) => BlitzContinent.prototype[m].toString();
const NO_HOOK = src('_applyUnitDamage').includes('wallDamage') && src('_effectiveApproachSpeed').includes('moveMult') ? false : 'blitz.js kancası yok';

/** İki düşman krallık (A, B), A'nın müttefiki M; A'nın komutanı açık alanda, saat 100. sn */
function world(run) {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearTimeout(c._timer);
  try {
    const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
    const A = mk('pA', 0), B = mk('pB', 1), M = mk('pM', 2);
    M.teamId = A.teamId;
    c.status = 'running';
    c.elapsed = 100;
    c.wolfDens.length = 0;
    const heroOf = (p) => [...c.units.values()].find((u) => u.ownerId === p.id && u.kind === 'commander');
    const h = heroOf(A), foeHero = heroOf(B);
    // Yalnız komutanlar kalsın; A'nınki geniş bir düzlüğe alınır
    for (const u of [...c.units.values()]) if (!u.hero) c.units.delete(u.id);
    place(c, h, SPOT.x, SPOT.y);
    const add = (p, kind, dx, dy, more) => {
      const u = c._createUnit({ ownerId: p === 'wild' ? 'wild' : p.id, teamId: p === 'wild' ? 'wild' : p.teamId, kind, wx: h.wx + dx, wy: h.wy + dy });
      place(c, u, u.wx, u.wy);
      return Object.assign(u, more);
    };
    const cast = (ability, more, p = A) => { regrid(c); return c.handleHeroAbility(p.id, { ability, ...more }); };
    const events = (type) => c.pendingEvents.filter((e) => e.type === type);
    c.pendingEvents.length = 0;
    return run({ c, A, B, M, h, foeHero, add, cast, events, seen: (u) => c._serializeUnits().find((v) => v.id === u.id) });
  } finally { for (const cc of blitz.continents.values()) cc.destroy(); }
}
function place(c, u, x, y) {
  u.wx = u.targetWx = u.anchorWx = x; u.wy = u.targetWy = u.anchorWy = y;
  u.zoneId = c._zoneAt(x, y); u.assignedZoneId = u.zoneId; u.moveOrder = false; u.isGarrisoned = false;
}
function regrid(c) { c.grid.clear(); for (const u of c.units.values()) c.grid.insert(u); }
/** Bu haritada (seed 254052) dağdan, bölge sınırından (140) ve yapılardan (700+) uzak düzlük */
const SPOT = { x: 600, y: 620 };

test('ayar: beş yetenek istemciye tam gider', () => {
  const cfg = Heroes.abilityConfig().commander;
  assert.deepStrictEqual(Object.keys(cfg), IDS);
  for (const id of IDS) {
    assert.strictEqual(cfg[id].type, id);
    assert.ok(cfg[id].label && cfg[id].desc && cfg[id].cd > 0, id);
  }
  world(({ c, A }) => {
    assert.deepStrictEqual(Object.keys(c._publicPlayerSummary(A).heroes.commander.ab), IDS);
    assert.deepStrictEqual(c.getInitPayload(A.id).config.heroAbilities.commander, cfg);
  });
});

test('bekleme: her yetenek bir kez çalışır, süresi dolmadan geri çevrilir, dolunca yine çalışır', () => {
  for (const id of IDS) {
    world(({ c, A, h, add, cast }) => {
      add(A, 'soldier', 20, 0);
      const aim = () => ({ wx: h.wx + 60, wy: h.wy });
      const r = cast(id, aim());
      assert.ok(r.ok, `${id}: ${r.error}`);
      assert.strictEqual(r.ability, id);
      assert.strictEqual(r.cd, AB[id].cd);
      assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[id], AB[id].cd);
      h.dash = null;
      c.elapsed += AB[id].cd - 0.2;
      assert.match(cast(id, aim()).error, /1 sn sonra hazır/);
      for (const other of IDS) if (other !== id) assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[other], 0, `${id}, ${other} beklemesini etkilemez`);
      c.elapsed += 0.3;
      assert.ok(cast(id, aim()).ok, `${id} yeniden`);
    });
  }
});

test('ölü, sersem ya da elenmiş komutan yetenek kullanamaz; reddedilen istek beklemeyi başlatmaz', () => world(({ c, A, h, add, cast }) => {
  add(A, 'soldier', 20, 0);
  const aim = { wx: h.wx + 60, wy: h.wy };
  h.staggerUntil = c.elapsed + 0.5;
  for (const id of IDS) assert.match(cast(id, aim).error, /sersemledi/, id);
  h.staggerUntil = 0;
  for (const id of IDS) assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[id], 0, id);
  assert.ok(cast('warcry').ok);
  c.elapsed += 60;
  c._applyUnitDamage(null, h, 1e6);
  assert.ok(!c.units.has(h.id));
  c.pendingEvents.length = 0;
  for (const id of IDS) assert.match(cast(id, aim).error, /savaş alanında değil/, id);
  assert.strictEqual(c.pendingEvents.length, 0, 'reddedilen yetenek olay yayınlamaz');
  A.eliminatedAt = c.elapsed;
  for (const id of IDS) assert.ok(cast(id, aim).error, id);
}));

test('bozuk yük: hiçbir istek sunucuyu düşürmez, beklemeyi başlatmaz', () => world(({ c, A, add }) => {
  add(A, 'soldier', 20, 0);
  const evil = { toString: 1, valueOf: 1 };
  const junk = [undefined, null, 0, '', 'yok', 'constructor', '__proto__', 'toString', evil, [], ['warcry'], { type: 'warcry' }, NaN];
  for (const ability of junk) assert.ok(c.handleHeroAbility('pA', { ability }).error, String(typeof ability));
  for (const kind of [null, 'yok', 'constructor', '__proto__', evil, ['commander'], 7]) assert.ok(c.handleHeroAbility('pA', { kind, ability: 'warcry' }).error);
  for (const bad of [undefined, null, NaN, Infinity, -Infinity, 1e308, '50', {}, [], evil]) {
    for (const id of ['rally', 'breach']) {
      assert.ok(c.handleHeroAbility('pA', { ability: id, wx: bad, wy: 100 }).error, `${id} wx`);
      assert.ok(c.handleHeroAbility('pA', { ability: id, wx: 100, wy: bad }).error, `${id} wy`);
    }
  }
  for (const p of [undefined, null, {}]) assert.ok(c.handleHeroAbility('pA', p).error);
  assert.ok(c.handleHeroAbility('yok', { ability: 'warcry' }).error);
  for (const id of IDS) assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[id], 0, id);
  // Nişan istemeyenler fazladan gelen bozuk alana aldırmaz
  assert.ok(c.handleHeroAbility('pA', { ability: 'shieldwall', wx: evil, wy: evil }).ok);
}));

test('Savaş Narası: alandaki dost ve müttefik hızlanır, düşman ve uzaktaki etkilenmez', () => world(({ c, A, B, M, add, cast, events, seen }) => {
  const R = AB.warcry.radius, s = add(A, 'soldier', R - 10, 0), ally = add(M, 'soldier', 0, 40), far = add(A, 'soldier', R + 10, 0), foe = add(B, 'soldier', 0, -40);
  const r = cast('warcry');
  assert.strictEqual(r.count, 3, 'komutan + asker + müttefik');
  assert.deepStrictEqual([s, ally, far, foe].map((u) => Heroes.moveMult(c, u)), [AB.warcry.moveSpeed, AB.warcry.moveSpeed, 1, 1]);
  assert.strictEqual(seen(s).cr, 1);
  assert.strictEqual(seen(foe).cr, undefined);
  const e = events('warcry')[0];
  assert.deepStrictEqual([e.r, e.dur, e.ownerId], [R, AB.warcry.dur, 'pA']);
  c.elapsed += AB.warcry.dur + 0.01;
  assert.strictEqual(Heroes.moveMult(c, s), 1, 'etki biter');
  assert.strictEqual(seen(s).cr, undefined);
}));

test('Kalkan Duvarı: dostlar az hasar alır, ok daha az işler, yavaşlarlar; düşmana ve uzağa etkisi yok', () => world(({ c, A, B, M, h, add, cast, events, seen }) => {
  const W = AB.shieldwall, s = add(A, 'soldier', W.radius - 10, 0), ally = add(M, 'archer', 0, 40), far = add(A, 'soldier', W.radius + 10, 0), foe = add(B, 'soldier', 0, -40);
  assert.strictEqual(seen(s).sw, undefined);
  assert.strictEqual(cast('shieldwall').count, 3);
  assert.deepStrictEqual([s, ally, h, far, foe].map((u) => seen(u).sw), [1, 1, 1, undefined, undefined]);
  assert.strictEqual(Heroes.wallDamage(c, s, 100, false), Math.round(100 * W.dmgTaken));
  assert.strictEqual(Heroes.wallDamage(c, s, 100, true), Math.round(100 * W.arrowTaken));
  assert.strictEqual(events('arrowBlock').length, 1, 'yalnız ok bildirilir');
  assert.strictEqual(Heroes.wallDamage(c, s, 1, true), 1, 'hasar 1in altına inmez');
  assert.strictEqual(Heroes.wallDamage(c, far, 100, true), 100);
  assert.strictEqual(Heroes.wallDamage(c, foe, 100, false), 100);
  assert.strictEqual(Heroes.moveMult(c, s), W.moveSpeed);
  assert.deepStrictEqual([events('shieldwall')[0].r, events('shieldwall')[0].dur], [W.radius, W.dur]);
  c.elapsed += W.dur + 0.01;
  assert.strictEqual(Heroes.wallDamage(c, s, 100, true), 100, 'etki biter');
  assert.strictEqual(seen(s).sw, undefined);
}));

test('Kalkan Duvarı oyundaki hasar yolunda da geçerlidir', { skip: NO_HOOK }, () => world(({ c, A, B, add, cast }) => {
  const s = add(A, 'soldier', 20, 0), foe = add(B, 'knight', 40, 0);
  const hit = (ranged) => { s.hp = s.maxHp; return c._applyUnitDamage(foe, s, 40, ranged); };
  regrid(c);
  const melee = hit(false), arrow = hit(true);
  assert.ok(cast('shieldwall').ok);
  assert.strictEqual(hit(false), Math.round(melee * AB.shieldwall.dmgTaken));
  assert.strictEqual(hit(true), Math.round(arrow * AB.shieldwall.arrowTaken));
}));

test('nara ve kalkan duvarı yürüyüş hızını değiştirir', { skip: NO_HOOK }, () => {
  const walk = (id) => world(({ c, A, h, add, cast }) => {
    const s = add(A, 'soldier', 0, 0, { attackMove: true });
    place(c, s, h.wx - 70, h.wy + 60);                // komutanın gövdesi yolunda olmasın
    if (id) assert.ok(cast(id).ok);
    c.handleCommandUnits('pA', { unitIds: [s.id], wx: h.wx + 60, wy: h.wy + 60 });
    const x0 = s.wx;
    for (let i = 0; i < 10; i++) { c.elapsed += 0.1; c._tickUnits(0.1); }
    return s.wx - x0;
  });
  const base = walk(null);
  assert.ok(base > 45, `taban ${base}`);
  assert.ok(Math.abs(walk('warcry') / base - AB.warcry.moveSpeed) < 0.03);
  assert.ok(Math.abs(walk('shieldwall') / base - AB.shieldwall.moveSpeed) < 0.03);
});

test('Yer Sarsan Darbe: alandaki düşmana hasar, savurma, sersemletme; dosta ve uzağa dokunmaz', () => world(({ c, A, B, M, h, add, cast, events }) => {
  const Q = AB.quake, st = UNIT_STATS.commander;
  // Darbe yerde dairedir: dikeyde (haritada basık eksen) mantıksal menzil daha kısadır
  const inX = add(B, 'soldier', Q.radius - 4, 0), inY = add(B, 'soldier', 0, Q.radius * 0.6), wolf = add('wild', 'wolf', -20, 0);
  const outX = add(B, 'soldier', -(Q.radius + 6), 0), outY = add(B, 'soldier', 0, -(Q.radius * 0.8));
  const mine = add(A, 'soldier', 14, 14), ally = add(M, 'soldier', -14, 14);
  const hp = new Map([...c.units.values()].map((u) => [u.id, u.hp])), x0 = inX.wx;
  const r = cast('quake');
  assert.strictEqual(r.count, 3);
  for (const u of [inX, inY, wolf]) {
    assert.strictEqual(hp.get(u.id) - u.hp, Math.round(st.dmg * Q.dmgMult), u.kind);
    assert.ok(u.staggerUntil > c.elapsed && u.staggerUntil <= c.elapsed + Q.stagger, 'sersemledi');
    assert.ok(u.atkTimer >= Q.stagger, 'sersemken vuramaz');
  }
  assert.ok(inX.wx > x0 + 3 && inX.wx <= x0 + Q.knock, `dışa savruldu: ${inX.wx - x0}`);
  for (const u of [outX, outY, mine, ally, h]) { assert.strictEqual(u.hp, hp.get(u.id)); assert.ok(!(u.staggerUntil > c.elapsed)); }
  assert.strictEqual(events('quake')[0].r, Q.radius);
  assert.strictEqual(events('quake')[0].unitId, h.id);
}));

test('Yer Sarsan Darbe rakip komutanı yarı süre sersemletir, art arda sersemletmez; yarma sürerken yapılmaz', () => world(({ c, h, foeHero, cast }) => {
  place(c, foeHero, h.wx + 30, h.wy);
  assert.ok(cast('quake').ok);
  assert.ok(Math.abs(foeHero.staggerUntil - c.elapsed - AB.quake.stagger / 2) < 1e-9);
  foeHero.fpStunAt = c.elapsed + AB.quake.cd - 0.5;    // başka bir darbe az önce sersemletti
  c.elapsed += AB.quake.cd;
  const was = foeHero.staggerUntil;
  assert.ok(cast('quake').ok);
  assert.strictEqual(foeHero.staggerUntil, was);
  c.elapsed += AB.quake.cd;
  assert.ok(cast('breach', { wx: h.wx - 60, wy: h.wy }).ok);
  assert.match(cast('quake').error, /Yarma/);
}));

test('Yer Sarsan Darbe yapıya az işler, dost yapıya hiç işlemez', () => world(({ c, A, B, h, cast }) => {
  const foeTower = B.structures.find((s) => s.code === 99), own = A.structures.find((s) => s.code === 99);
  const [x, y] = structCenter(foeTower);
  place(c, h, x + 40, y);
  const before = foeTower.hp, ownHp = own.hp;
  assert.ok(cast('quake').count >= 1);
  const dealt = before - foeTower.hp;
  assert.strictEqual(dealt, Math.round(UNIT_STATS.commander.dmg * AB.quake.dmgMult * AB.quake.structMult));
  const [ox, oy] = structCenter(own);
  place(c, h, ox + 40, oy);
  c.elapsed += AB.quake.cd;
  cast('quake');
  assert.strictEqual(own.hp, ownHp);
}));

test('Hücum Borusu: yalnız kendi yakındaki askerlerin düşmana kilitlenir', () => world(({ c, A, B, M, h, add, cast, events, seen }) => {
  const R = AB.rally, near = add(A, 'soldier', -30, 0), near2 = add(A, 'archer', 0, 40), far = add(A, 'soldier', R.radius + 15, 0), ally = add(M, 'soldier', 20, 20);
  const foe = add(B, 'soldier', 100, 0), other = add(B, 'soldier', 0, -80);
  const r = cast('rally', { wx: foe.wx + 12, wy: foe.wy - 8 });      // nişan hedefin biraz yanında
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.count, 2);
  for (const u of [near, near2]) { assert.strictEqual(u.targetUnitId, foe.id); assert.strictEqual(u.manualTarget, 'unit'); assert.strictEqual(seen(u).ral, 1); }
  for (const u of [far, ally, h, other]) { assert.notStrictEqual(u.targetUnitId, foe.id); assert.strictEqual(seen(u).ral, undefined); }
  assert.strictEqual(Heroes.moveMult(c, near), R.moveSpeed);
  const e = events('rally')[0];
  assert.deepStrictEqual([e.tk, e.ti, e.r, e.dur], ['u', foe.id, R.radius, R.dur]);
  assert.ok(e.fx > 0.99);
  // Yeni emir boruyu bozar
  c.handleCommandUnits('pA', { unitIds: [near.id], wx: h.wx - 60, wy: h.wy });
  assert.strictEqual(seen(near).ral, undefined);
  assert.strictEqual(Heroes.moveMult(c, near), 1);
  c.elapsed += R.dur + 0.01;
  assert.strictEqual(seen(near2).ral, undefined, 'süre dolar');
  assert.strictEqual(near2.targetUnitId, foe.id, 'emir sürer');
}));

test('Hücum Borusu: yapı, kurt ini ve boş yer', () => {
  world(({ c, A, B, h, add, cast, events }) => {
    const castle = B.structures.find((s) => s.code === 99), [x, y] = structCenter(castle);
    place(c, h, x + 120, y);
    const s = add(A, 'soldier', 10, 0);
    assert.ok(cast('rally', { wx: x + 5, wy: y }).ok);
    assert.strictEqual(s.targetStructId, castle.id);
    assert.deepStrictEqual([events('rally')[0].tk, events('rally')[0].ti], ['s', castle.id]);
  });
  world(({ c, A, h, add, cast, events }) => {
    const den = { zoneId: h.zoneId, denWx: h.wx + 80, denWy: h.wy, hp: 500, maxHp: 500, destroyed: false, raidState: 'idle', raiderIds: new Set(), hunger: 0 };
    c.wolfDens.push(den);
    const s = add(A, 'soldier', 10, 0);
    assert.ok(cast('rally', { wx: h.wx + 90, wy: h.wy }).ok);
    assert.strictEqual(s.targetDenZoneId, den.zoneId);
    assert.strictEqual(events('rally')[0].tk, 'd');
  });
  world(({ c, A, h, add, cast, events }) => {
    const s = add(A, 'soldier', 10, 0);
    assert.ok(cast('rally', { wx: h.wx + 5000, wy: h.wy }).ok);
    const e = events('rally')[0];
    assert.strictEqual(e.tk, '');
    assert.ok(Math.abs(e.tx - h.wx - AB.rally.range) < 0.2, 'menzilden öteye emir verilmez');
    assert.ok(s.moveOrder && !s.forceMove && s.attackMove, 'saldırarak ilerler');
    assert.ok(s.targetWx > h.wx + 100, 'ileri yürür');
    c.elapsed += AB.rally.cd;
    h.fx = -1; h.fy = 0;
    assert.ok(cast('rally', { wx: h.wx, wy: h.wy }).ok, 'kendine basmak: baktığı yöne');
    assert.ok(events('rally')[1].tx < h.wx - 50);
  });
  world(({ A, h, cast, c }) => {
    assert.match(cast('rally', { wx: h.wx + 60, wy: h.wy }).error, /duyacak asker yok/);
    assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab.rally, 0);
  });
});

test('Yarma Hücumu: yoldaki düşmana bir kez vurur, dosta dokunmaz', () => world(({ c, A, B, h, add, cast }) => {
  const foe = add(B, 'paladin', 60, 0), mine = add(A, 'soldier', 40, 10), aside = add(B, 'soldier', 60, 70);
  const x0 = h.wx, hp = [foe.hp, mine.hp, aside.hp];
  assert.match(cast('breach', { wx: h.wx + 1, wy: h.wy }).error, /uzağa/);
  assert.ok(cast('breach', { wx: h.wx + 100, wy: h.wy }).ok);
  for (let i = 0; i < 8 && h.dash; i++) { c.elapsed += 0.1; Heroes.tickHeroDash(c, h, UNIT_STATS.commander, 0.1); }
  assert.ok(h.wx - x0 > AB.breach.range * 0.8);
  assert.strictEqual(hp[0] - foe.hp, Math.round(UNIT_STATS.commander.dmg * AB.breach.dmgMult));
  assert.strictEqual(mine.hp, hp[1]);
  assert.strictEqual(aside.hp, hp[2]);
}));

test('gözle sürülen komutan aynı yetenekleri kullanır; boru komutanın kendisine emir vermez', () => world(({ c, A, B, h, add, cast }) => {
  const s = add(A, 'soldier', -20, 0), foe = add(B, 'soldier', 40, 0);
  assert.ok(c.handlePossess('pA', { on: true }).ok);
  assert.ok(cast('rally', { wx: foe.wx, wy: foe.wy }).ok);
  assert.strictEqual(s.targetUnitId, foe.id);
  assert.strictEqual(h.targetUnitId, null);
  assert.ok(h.ctl);
  assert.ok(cast('quake').ok);
  assert.ok(h.ctl.swingUntil > c.elapsed, 'başkaları darbeyi görür');
}));

test('bot komutan her yeteneği uygun anda kullanır, boş yere kullanmaz', () => world(({ c, A, B, h, add }) => {
  const used = (id) => c._publicPlayerSummary(A).heroes.commander.ab[id] > 0;
  const step = () => { regrid(c); Heroes.botUseAbilities(c, A); h.dash = null; };
  for (let i = 0; i < 6; i++) add(A, 'soldier', -40 - i * 4, i * 8 - 20);
  step();
  assert.ok(!IDS.some(used), 'düşman yokken hiçbiri');
  for (let i = 0; i < 4; i++) add(B, 'soldier', 24, i * 9 - 14);
  h.state = 'attack';
  step(); assert.ok(used('quake'), 'dibinde küme: darbe');
  step(); assert.ok(used('warcry'), 'kalabalık çatışma: nara');
  step(); assert.ok(used('rally'), 'boşta asker: boru');
  assert.ok([...c.units.values()].filter((u) => u.ownerId === 'pA' && u.manualTarget === 'unit').length >= 4);
  step(); assert.ok(used('breach'), 'yarma');
  assert.ok(!used('shieldwall'));
  for (const u of c.units.values()) if (u.ownerId === 'pA') u.provokedUntil = c.elapsed + 2;
  step(); assert.ok(used('shieldwall'), 'ordu darbe yerken: kalkan duvarı');
}));
