// Baş Komutanın sekiz yeteneği (docs/YETENEK_SOZLESMESI.md): bekleme, hazırlık, kilit, alan, süre, dost/düşman ayrımı, kesilme, ulti puanı,
// bozuk yük, bot kullanımı.
// node --test server/test/skills.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS } = require('../blitz');
const Heroes = require('../heroes');
const { structCenter } = require('../heroes/hitscan');

const AB = Heroes.getHeroDef('commander').abilities;
const IDS = ['warcry', 'shieldwall', 'quake', 'rally', 'breach', 'spear', 'banner', 'doom'];
const LX = 13.5765, LY = 9.6;
const DMG = UNIT_STATS.commander.dmg;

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
    /** Yalnız yetenek kuyruğu: n tik */
    const tick = (n = 1) => { for (let i = 0; i < n; i++) { c.elapsed += 0.1; regrid(c); Heroes.tickSkills(c, 0.1); } };
    /** Hazırlığı bitene kadar */
    const land = () => { for (let i = 0; i < 20 && h.cast; i++) tick(); assert.ok(!h.cast, 'vuruş indi'); };
    const rec = A.heroes.commander, cd = (id) => c._publicPlayerSummary(A).heroes.commander.ab[id];
    const cast = (ability, more, p = A) => { regrid(c); return c.handleHeroAbility(p.id, { ability, ...more }); };
    const events = (type) => c.pendingEvents.filter((e) => e.type === type);
    c.pendingEvents.length = 0;
    return run({ c, A, B, M, h, foeHero, add, cast, tick, land, rec, cd, events, seen: (u) => c._serializeUnits().find((v) => v.id === u.id) });
  } finally { for (const cc of blitz.continents.values()) cc.destroy(); }
}
function place(c, u, x, y) {
  u.wx = u.targetWx = u.anchorWx = x; u.wy = u.targetWy = u.anchorWy = y;
  u.zoneId = c._zoneAt(x, y); u.assignedZoneId = u.zoneId; u.moveOrder = false; u.isGarrisoned = false;
}
function regrid(c) { c.grid.clear(); for (const u of c.units.values()) c.grid.insert(u); }
/** Bu haritada (seed 254052) dağdan, bölge sınırından (140) ve yapılardan (700+) uzak düzlük */
const SPOT = { x: 600, y: 620 };

test('ayar: sekiz yetenek istemciye tam gider', () => {
  const cfg = Heroes.abilityConfig().commander;
  assert.deepStrictEqual(Object.keys(cfg), IDS);
  for (const id of IDS) {
    assert.strictEqual(cfg[id].type, id);
    assert.ok(cfg[id].label && cfg[id].desc && cfg[id].cd >= 0 && cfg[id].castLock >= cfg[id].wind, id);
  }
  world(({ c, A }) => {
    assert.deepStrictEqual(Object.keys(c._publicPlayerSummary(A).heroes.commander.ab), IDS);
    assert.deepStrictEqual(c.getInitPayload(A.id).config.heroAbilities.commander, cfg);
  });
});

test('bekleme: her yetenek bir kez çalışır, süresi dolmadan geri çevrilir, dolunca yine çalışır', () => {
  for (const id of IDS) {
    if (!AB[id].cd) continue;                          // ulti beklemeyle değil puanla
    world(({ c, A, h, add, cast, tick }) => {
      add(A, 'soldier', 20, 0);
      const aim = () => ({ wx: h.wx + 60, wy: h.wy });
      const r = cast(id, aim());
      assert.ok(r.ok, `${id}: ${r.error}`);
      assert.strictEqual(r.ability, id);
      assert.strictEqual(r.cd, AB[id].cd);
      assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[id], AB[id].cd);
      h.dash = null;
      tick(5);
      c.elapsed += AB[id].cd - 0.7;
      assert.match(cast(id, aim()).error, /1 sn sonra hazır/);
      for (const other of IDS) if (other !== id) assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[other], 0, `${id}, ${other} beklemesini etkilemez`);
      c.elapsed += 0.3;
      assert.ok(cast(id, aim()).ok, `${id} yeniden`);
    });
  }
});

test('ölü, sersem ya da elenmiş komutan yetenek kullanamaz; reddedilen istek beklemeyi başlatmaz', () => world(({ c, A, h, add, cast, rec }) => {
  rec.ult = 100;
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
    for (const id of ['rally', 'breach', 'spear']) {
      assert.ok(c.handleHeroAbility('pA', { ability: id, wx: bad, wy: 100 }).error, `${id} wx`);
      assert.ok(c.handleHeroAbility('pA', { ability: id, wx: 100, wy: bad }).error, `${id} wy`);
    }
  }
  for (const p of [undefined, null, {}]) assert.ok(c.handleHeroAbility('pA', p).error);
  assert.ok(c.handleHeroAbility('yok', { ability: 'warcry' }).error);
  for (const id of IDS) assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ab[id], 0, id);
  // Nişan istemeyenler fazladan gelen bozuk alana aldırmaz
  assert.ok(c.handleHeroAbility('pA', { ability: 'shieldwall', wx: evil, wy: evil, phase: evil }).ok);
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

test('Kalkan Duvarı oyundaki hasar yolunda da geçerlidir', () => world(({ c, A, B, add, cast }) => {
  const s = add(A, 'soldier', 20, 0), foe = add(B, 'knight', 40, 0);
  const hit = (ranged) => { s.hp = s.maxHp; return c._applyUnitDamage(foe, s, 40, ranged); };
  regrid(c);
  const melee = hit(false), arrow = hit(true);
  assert.ok(cast('shieldwall').ok);
  assert.strictEqual(hit(false), Math.round(melee * AB.shieldwall.dmgTaken));
  assert.strictEqual(hit(true), Math.round(arrow * AB.shieldwall.arrowTaken));
}));

test('nara ve kalkan duvarı yürüyüş hızını değiştirir', () => {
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

test('Yer Sarsan Darbe: hazırlıktan sonra alandaki düşmana hasar, savurma, sersemletme; dosta ve uzağa dokunmaz', () => world(({ c, A, B, M, h, add, cast, tick, events }) => {
  const Q = AB.quake, st = UNIT_STATS.commander;
  // Darbe yerde dairedir: dikeyde (haritada basık eksen) mantıksal menzil daha kısadır
  const inX = add(B, 'soldier', Q.radius - 4, 0), inY = add(B, 'soldier', 0, Q.radius * 0.6), wolf = add('wild', 'wolf', -20, 0);
  const outX = add(B, 'soldier', -(Q.radius + 6), 0), outY = add(B, 'soldier', 0, -(Q.radius * 0.8));
  const mine = add(A, 'soldier', 14, 14), ally = add(M, 'soldier', -14, 14);
  const hp = new Map([...c.units.values()].map((u) => [u.id, u.hp])), x0 = inX.wx;
  const r = cast('quake');
  assert.strictEqual(r.ms, 300, 'kuşbakışında yalnız 0,05 sn düşülür');
  const e = events('cast')[0];
  assert.deepStrictEqual([e.ab, e.ms, e.rm, e.unitId, e.ownerId], ['quake', 300, 4.57, h.id, 'pA']);
  tick(2);
  assert.ok([inX, inY, wolf].every((u) => u.hp === hp.get(u.id)), 'hazırlıkta vurmaz');
  assert.strictEqual(events('quake').length, 0);
  tick();
  for (const u of [inX, inY, wolf]) {
    assert.strictEqual(hp.get(u.id) - u.hp, Math.round(st.dmg * (u === wolf ? Q.dmgMult : Q.dmgOut)), `${u.kind}: dış halka ${Q.dmgOut}`);
    assert.ok(u.staggerUntil > c.elapsed && u.staggerUntil <= c.elapsed + Q.stagger, 'sersemledi');
    assert.ok(u.atkTimer >= Q.stagger, 'sersemken vuramaz');
  }
  assert.ok(inX.wx > x0 + 3 && inX.wx <= x0 + Q.knock, `dışa savruldu: ${inX.wx - x0}`);
  for (const u of [outX, outY, mine, ally, h]) { assert.strictEqual(u.hp, hp.get(u.id)); assert.ok(!(u.staggerUntil > c.elapsed)); }
  assert.strictEqual(events('quake')[0].r, Q.radius);
  assert.strictEqual(events('quake')[0].unitId, h.id);
}));

test('Yer Sarsan Darbe rakip komutanı yarı süre sersemletir, art arda sersemletmez; yarma sürerken yapılmaz', () => world(({ c, h, foeHero, cast, land }) => {
  place(c, foeHero, h.wx + 30, h.wy);
  assert.ok(cast('quake').ok); land();
  assert.ok(Math.abs(foeHero.staggerUntil - c.elapsed - AB.quake.stagger / 2) < 1e-9);
  foeHero.fpStunAt = c.elapsed + AB.quake.cd - 0.5;    // başka bir darbe az önce sersemletti
  c.elapsed += AB.quake.cd;
  const was = foeHero.staggerUntil;
  assert.ok(cast('quake').ok); land();
  assert.strictEqual(foeHero.staggerUntil, was);
  c.elapsed += AB.quake.cd;
  assert.ok(cast('breach', { wx: h.wx - 60, wy: h.wy }).ok);
  assert.match(cast('quake').error, /Yarma/);
}));

test('Yer Sarsan Darbe yapıya az işler, dost yapıya hiç işlemez', () => world(({ c, A, B, h, cast, land }) => {
  const foeTower = B.structures.find((s) => s.code === 99), own = A.structures.find((s) => s.code === 99);
  const [x, y] = structCenter(foeTower);
  place(c, h, x + 40, y);
  const before = foeTower.hp, ownHp = own.hp;
  assert.ok(cast('quake').ok); land();
  const dealt = before - foeTower.hp;
  assert.strictEqual(dealt, Math.round(UNIT_STATS.commander.dmg * AB.quake.dmgMult * AB.quake.struct));
  const [ox, oy] = structCenter(own);
  place(c, h, ox + 40, oy);
  c.elapsed += AB.quake.cd;
  assert.ok(cast('quake').ok); land();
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
  assert.ok(Math.abs((h.wx - x0) / LX - AB.breach.rangeM) < 0.1, `menzil ${(h.wx - x0) / LX} m`);
  assert.strictEqual(hp[0] - foe.hp, Math.round(UNIT_STATS.commander.dmg * AB.breach.dmgMult));
  assert.strictEqual(mine.hp, hp[1]);
  assert.strictEqual(aside.hp, hp[2]);
}));

test('gözle sürülen komutan aynı yetenekleri kullanır; boru komutanın kendisine emir vermez', () => world(({ c, A, B, h, add, cast, tick, land }) => {
  const s = add(A, 'soldier', -20, 0), foe = add(B, 'soldier', 40, 0);
  assert.ok(c.handlePossess('pA', { on: true }).ok);
  assert.ok(cast('rally', { wx: foe.wx, wy: foe.wy }).ok);
  assert.strictEqual(s.targetUnitId, foe.id);
  assert.strictEqual(h.targetUnitId, null);
  assert.ok(h.ctl);
  tick(4);
  assert.ok(cast('quake').ok); land();
  assert.ok(h.ctl.swingUntil > c.elapsed, 'başkaları darbeyi görür');
}));

test('bot komutan her yeteneği uygun anda kullanır, boş yere kullanmaz', () => world(({ c, A, B, h, add, tick, rec, events }) => {
  const used = (id) => c._publicPlayerSummary(A).heroes.commander.ab[id] > 0;
  const step = () => { regrid(c); Heroes.botUseAbilities(c, A); h.dash = null; tick(8); h.state = 'attack'; };
  for (let i = 0; i < 6; i++) add(A, 'soldier', -40 - i * 4, i * 8 - 20);
  step();
  assert.ok(!IDS.some(used), 'düşman yokken hiçbiri');
  for (let i = 0; i < 4; i++) add(B, 'soldier', 24, i * 9 - 14, { hp: 5000, maxHp: 5000 });
  add(B, 'archer', 108, 18, { hp: 5000, maxHp: 5000 });      // (24, 4)'ün ardında, ultinin uzağında
  h.state = 'attack';
  step(); assert.ok(used('quake'), 'dibinde küme: darbe');
  step(); assert.ok(used('warcry'), 'kalabalık çatışma: nara');
  step(); assert.ok(used('spear'), 'hatta iki düşman: mızrak');
  step(); assert.ok(used('rally'), 'boşta asker: boru');
  assert.ok([...c.units.values()].filter((u) => u.ownerId === 'pA' && u.manualTarget === 'unit').length >= 4);
  step(); assert.ok(used('breach'), 'yarma');
  assert.ok(!used('shieldwall') && !used('banner'));
  for (const u of c.units.values()) if (u.ownerId === 'pA') u.provokedUntil = c.elapsed + 2;
  step(); assert.ok(used('shieldwall'), 'ordu darbe yerken: kalkan duvarı');
  for (const u of c.units.values()) if (u.ownerId === 'pA') u.provokedUntil = c.elapsed + 2;
  step(); assert.ok(used('banner'), 'sonra sancak');
  rec.ult = 100;
  step(); assert.strictEqual(events('cast').filter((e) => e.ab === 'doom').length, 0, 'dört düşman ultiye değmez');
  for (let i = 0; i < 5; i++) place(c, add(B, 'soldier', 0, 0), h.wx + 30, h.wy + i * 6);
  step(); assert.strictEqual(events('cast').filter((e) => e.ab === 'doom').length, 1, 'yedi metrede beş düşman: ulti');
}));

// ---------------------------------------------------------------- hazırlık, kilit, yeni yetenekler

/** Komutandan metreyle (yer ölçüsü) uzaktaki düşman; canı bol */
const foeAt = (w, x, z, kind = 'soldier') => w.add(w.B, kind, x * LX, z * LY, { hp: 5000, maxHp: 5000 });
const lost = (u) => Math.round(u.maxHp - u.hp);

test('Aslan Narası: etkisindeki asker düşman devirdikçe uzar, üst sınırı aşmaz; kurt uzatmaz', () => world((w) => {
  const { c, A, B, h, add, cast } = w, W = AB.warcry, s = add(A, 'soldier', 20, 0), out = add(A, 'soldier', W.radius + 20, 0), t0 = c.elapsed;
  assert.ok(cast('warcry').ok);
  const kill = (by, p = B, kind = 'soldier') => c._applyUnitDamage(by, add(p, kind, 30, 0), 1e6);
  kill(s, 'wild', 'wolf'); kill(out);
  assert.ok(Math.abs(s.cryUntil - t0 - W.dur) < 1e-9, 'kurt ve etki dışındaki asker saymaz');
  kill(s);
  assert.ok(Math.abs(s.cryUntil - t0 - W.dur - W.killSec) < 1e-9);
  assert.strictEqual(h.cryUntil, s.cryUntil, 'bütün gruba');
  for (let i = 0; i < 20; i++) kill(s);
  assert.ok(Math.abs(s.cryUntil - t0 - W.durMax) < 1e-9);
}));

test('Hücum Borusu: ilk vuruş ağır, bir kez; yeni emir hakkı siler', () => world(({ c, A, B, h, add, cast }) => {
  const s = add(A, 'soldier', 20, 0), s2 = add(A, 'soldier', 20, 10), foe = add(B, 'paladin', 60, 0);
  assert.strictEqual(Heroes.strikeMult(c, s), 1);
  assert.ok(cast('rally', { wx: foe.wx, wy: foe.wy }).ok);
  assert.deepStrictEqual([Heroes.strikeMult(c, s), Heroes.strikeMult(c, s)], [AB.rally.firstHit, 1]);
  c.handleCommandUnits('pA', { unitIds: [s2.id], wx: h.wx - 60, wy: h.wy });
  assert.strictEqual(Heroes.strikeMult(c, s2), 1);
}));

test('Yarma Hücumu her yönde 13 m, yarım saniye', () => {
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1], [0.6, 0.8]]) world(({ c, h, cast }) => {
    place(c, h, SPOT.x, SPOT.y);
    const x0 = h.wx, y0 = h.wy;
    assert.ok(cast('breach', { wx: x0 + x * 100 * LX, wy: y0 + y * 100 * LY }).ok);
    let n = 0;
    while (h.dash && n < 20) { c.elapsed += 0.1; Heroes.tickHeroDash(c, h, UNIT_STATS.commander, 0.1); n++; }
    const dx = (h.wx - x0) / LX, dy = (h.wy - y0) / LY;
    assert.ok(Math.abs(Math.hypot(dx, dy) - 13) < 0.1, `${x},${y}: ${Math.hypot(dx, dy)} m`);
    assert.ok(dx * x + dy * y > 12.9, 'yön yer ölçüsünde');
    assert.strictEqual(n, 5);
  });
});

test('kilit: başka yetenek erken başlamaz, son 0,4 sn saklanır, en son istek geçerlidir', () => world(({ cast, tick, land, cd, events, h, rec }) => {
  rec.ult = 100;
  assert.ok(cast('doom').ok);                                   // kilit 1,5 sn
  tick(9);
  assert.match(cast('warcry').error, /Kıyamet Darbesi sürüyor/);
  assert.strictEqual(cd('warcry'), 0);
  tick(3);                                                      // 1,2: kalan 0,3
  assert.ok(!h.cast, 'vuruş indi, kilit sürüyor');
  assert.ok(cast('warcry').ok);
  const r = cast('shieldwall');
  assert.ok(r.ok && r.ms > 0);
  assert.deepStrictEqual([cd('warcry'), cd('shieldwall')], [0, 0]);
  tick(2);
  assert.strictEqual(events('shieldwall').length, 0);
  tick();
  assert.strictEqual(events('shieldwall').length, 1);
  assert.strictEqual(events('warcry').length, 0, 'tek yuva');
  land();
}));

test('gecikme indirimi: en çok 0,1 sn, yalnız gözle sürülende', () => {
  for (const [lag, ms] of [[0, 300], [80, 250], [150, 250], [250, 250]]) world(({ c, h, cast }) => {
    c.handlePossess('pA', { on: true });
    h.ctl.lag = lag;
    assert.strictEqual(cast('quake').ms, ms, `${lag} ms`);
  });
  world(({ c, cast }) => { c.timeScale = 2; assert.strictEqual(cast('quake').ms, Math.round((0.35 - 0.1) / 2 * 1000), 'gerçek süre'); });
});

test('hazırlıkta ölüm: vuruş inmez, 5 sn bekleme; kuyruk boşalır', () => {
  for (const id of ['quake', 'banner', 'spear']) world((w) => {
    const { c, h, cast, tick, cd, events } = w, foe = foeAt(w, 2, 0);
    assert.ok(cast(id, { wx: foe.wx, wy: foe.wy }).ok);
    c._applyUnitDamage(null, h, 1e6);
    tick();
    assert.deepStrictEqual(events('castEnd').map((e) => [e.unitId, e.ab, e.why]), [[h.id, id, 'dead']]);
    assert.strictEqual(cd(id), 5);
    tick(6);
    assert.strictEqual(lost(foe), 0);
    assert.strictEqual(events(id).length, 0);
    assert.strictEqual(c.skillQ.length, 0);
  });
});

test('sersemletme: mızrak ve sancağı keser; quake ve doom hazırlığında işlemez, itmez', () => {
  for (const id of ['banner', 'spear', 'quake', 'doom']) world((w) => {
    const { c, B, h, foeHero, cast, tick, cd, events, rec } = w, firm = !!AB[id].unstoppable;
    rec.ult = 100;
    place(c, foeHero, h.wx + 25, h.wy);
    assert.ok(cast('quake', null, B).ok);
    tick(2);                                                    // rakibin darbesi gelecek tikte
    assert.ok(cast(id, { wx: h.wx - 100, wy: h.wy }).ok);
    const x0 = h.wx;
    tick();
    assert.strictEqual(events('quake').length, 1);
    assert.strictEqual(h.staggerUntil > c.elapsed, !firm, id);
    assert.strictEqual(h.wx === x0, firm, 'itme');
    tick();
    assert.strictEqual(events('castEnd').length, firm ? 0 : 1);
    if (firm) assert.ok(h.cast); else assert.deepStrictEqual([events('castEnd')[0].why, cd(id), h.cast], ['stun', 5, null]);
    assert.strictEqual(rec.ult >= 100, true, 'ulti puanı vuruşa kadar durur');
  });
});

test('Gök Mızrağı: deler, azalır, uçta patlar; her hedefe tek isabet; kale seviyesiyle büyümez', () => {
  for (const mult of [1, 1.8]) world((w) => {
    const { h, cast, land, events, add, A } = w, S = AB.spear;
    h.dmgMult = mult;
    const at = (x, z) => foeAt(w, z, x);                        // aşağısı 20 m açık
    const row = [2, 4, 6, 8, 10].map((x) => at(x, 0)), side = at(5, 1.2), behind = at(-2, 0), past = at(23, 0);
    const tip = at(19.5, 0), near = at(20, 2.4), wide = at(20, 2.8), mine = add(A, 'soldier', 0, 3 * LY);
    const r = cast('spear', { wx: h.wx, wy: h.wy + 5 * LY });
    assert.ok(r.ok, r.error);
    const e = events('cast')[0];
    assert.deepStrictEqual([e.ab, e.fx, e.fy, e.lm, e.rm], ['spear', 0, 1, S.rangeM, S.blastM]);
    land();
    assert.deepStrictEqual(row.map(lost), [85, 68, 54, 45, 45]);
    assert.strictEqual(lost(tip), 48, 'hat 45, patlama 48: yüksek olanı');
    assert.strictEqual(lost(near), 48);
    assert.deepStrictEqual([side, behind, past, wide, mine].map(lost), [0, 0, 0, 0, 0]);
    assert.ok(row[0].staggerUntil > 100, 'sersemledi');
    assert.ok(Math.abs(events('spear')[0].ty - h.wy - S.rangeM * LY) < 0.2);
  });
});

test('Gök Mızrağı nişanı: bekler, atılır, vazgeçilir; sahte ve bozuk istek geri çevrilir', () => world((w) => {
  const { c, h, cast, tick, cd, events } = w, foe = foeAt(w, 3, 0), to = { wx: foe.wx, wy: foe.wy };
  c.handlePossess('pA', { on: true });
  assert.match(cast('spear', { phase: 'throw', ...to }).error, /nişan/);
  for (const phase of ['yok', 5, {}, NaN, ['aim'], '__proto__']) assert.ok(cast('spear', { phase, ...to }).error);
  assert.ok(!h.cast);
  assert.deepStrictEqual(cast('spear', { phase: 'aim' }), { ok: true, ability: 'spear', hold: 1 });
  const from = h.cast.from;
  tick(3);
  assert.strictEqual(cast('spear', { phase: 'aim' }).hold, 1);
  assert.strictEqual(h.cast.from, from, 'yinelenen nişan süreyi uzatmaz');
  assert.strictEqual(events('cast').length, 0, 'nişan rakibe görünmez');
  assert.match(cast('warcry').error, /Gök Mızrağı sürüyor/);
  assert.ok(cast('spear', { phase: 'cancel' }).ok);
  assert.deepStrictEqual([h.cast, cd('spear')], [null, 0]);
  tick();
  assert.strictEqual(c.skillQ.length, 0);
  // Erken bırakılan mızrak kaldırış bitince çıkar
  assert.ok(cast('spear', { phase: 'aim' }).ok);
  for (const bad of [NaN, Infinity, '5', undefined, 1e308]) assert.ok(cast('spear', { phase: 'throw', wx: bad, wy: foe.wy }).error);
  assert.ok(h.cast.aiming, 'bozuk atış nişanı bozmaz');
  assert.strictEqual(cast('spear', { phase: 'throw', ...to }).ms, 250);
  assert.ok(cast('spear', { phase: 'throw', ...to }).error, 'iki kez atılmaz');
  assert.ok(cast('spear', { phase: 'cancel' }).error, 'çıkan mızrak geri alınmaz');
  assert.strictEqual(lost(foe), 0);
  tick(3);
  assert.strictEqual(lost(foe), 85);
  assert.strictEqual(cd('spear'), 30);
  // Bekletilen mızrak bırakıldıktan 0,2 sn sonra çıkar: rakip hattı görür
  c.elapsed += 40;
  assert.ok(cast('spear', { phase: 'aim' }).ok);
  tick(10);
  assert.strictEqual(cast('spear', { phase: 'throw', ...to }).ms, 200);
  tick(2);
  assert.strictEqual(lost(foe), 170);
  tick();
  assert.strictEqual(lost(foe), 170);
  assert.strictEqual(c.skillQ.length, 0);
}));

test('nişanda unutulan, bırakılan ya da kopan komutanın mızrağı iner, bekleme başlamaz', () => {
  const start = (w) => { w.c.handlePossess('pA', { on: true }); assert.ok(w.cast('spear', { phase: 'aim' }).ok); };
  world((w) => { start(w); w.tick(46); assert.deepStrictEqual([w.h.cast, w.cd('spear'), w.c.skillQ.length], [null, 0, 0]); });
  world((w) => { start(w); w.c.handlePossess('pA', { on: false }); assert.deepStrictEqual([w.h.cast, w.cd('spear')], [null, 0]); });
  world((w) => { start(w); w.c.handleDisconnect('pA'); w.tick(); assert.deepStrictEqual([w.h.cast, w.cd('spear'), w.c.skillQ.length], [null, 0, 0]); });
  world((w) => { start(w); w.h.staggerUntil = w.c.elapsed + 0.5; w.tick(); assert.deepStrictEqual([w.h.cast, w.cd('spear')], [null, 5], 'nişanda sersemleyen'); });
  world((w) => { start(w); w.cast('quake'); w.c.status = 'ended'; Heroes.tickSkills(w.c, 0.1); assert.deepStrictEqual([w.h.cast, w.c.skillQ.length], [null, 0], 'maç bitti'); });
});

test('Gök Mızrağı düşman yapısında durur, yapıya bir kez az işler; dost yapının üstünden geçer', () => world(({ c, A, B, h, cast, land, events }) => {
  const castle = B.structures.find((s) => s.code === 99), own = A.structures.find((s) => s.code === 99);
  for (const [s, stops] of [[castle, true], [own, false]]) {
    const [x, y] = structCenter(s), hp = s.hp;
    place(c, h, x - 8 * LX, y);
    c.elapsed += 40;
    assert.ok(cast('spear', { wx: x, wy: y }).ok);
    land();
    const e = events('spear').at(-1), far = (e.tx - h.wx) / LX;
    if (stops) { assert.ok(far < 8, `durdu ${far}`); assert.strictEqual(hp - s.hp, Math.round(85 * AB.spear.struct)); } else { assert.ok(far > 9, `geçti ${far}`); assert.strictEqual(s.hp, hp); }
  }
}));

test('Sancak: alanındaki dost iyileşir ve korunur, çıkınca biter; duvarla çarpılmaz', () => world((w) => {
  const { c, A, M, h, add, cast, tick, land, events } = w, F = AB.banner;
  const hurt = (u) => Object.assign(u, { hp: 100, maxHp: 1000 });
  const s = hurt(add(A, 'soldier', 4.8 * LX, 0)), up = hurt(add(M, 'soldier', 0, 4.8 * LY)), out = hurt(add(A, 'soldier', 0, 5.2 * LY)), foe = hurt(foeAt(w, 1, 1));
  assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.std, null);
  assert.ok(cast('banner').ok);
  land();
  const S = c._publicPlayerSummary(A).heroes.commander.std;
  assert.deepStrictEqual([S.x, S.y, S.r, S.until], [h.wx, h.wy, F.radiusM, Number((c.elapsed + F.dur).toFixed(1))]);
  assert.deepStrictEqual([events('banner')[0].rm, events('banner')[0].dur], [F.radiusM, F.dur]);
  const hp0 = s.hp;
  tick(10);
  assert.ok(Math.abs(s.hp - hp0 - 1000 * F.heal) < 0.5, `1 sn'de ${s.hp - hp0}`);
  assert.ok(up.hp > 115 && out.hp === 100 && foe.hp === 100);
  assert.strictEqual(Heroes.guardDamage(c, s, 100, false), 85);
  assert.strictEqual(Heroes.guardDamage(c, out, 100, false), 100);
  assert.strictEqual(Heroes.guardDamage(c, foe, 100, false), 100);
  assert.ok(cast('shieldwall').ok);
  assert.deepStrictEqual([Heroes.guardDamage(c, s, 100, false), Heroes.guardDamage(c, s, 100, true)], [65, 40]);
  s.wallUntil = 0;
  s.wx += 3 * LX;
  assert.strictEqual(Heroes.guardDamage(c, s, 100, false), 100, 'alandan çıktı');
  c._applyUnitDamage(null, h, 1e6);
  tick(5);
  assert.ok(c._publicPlayerSummary(A).heroes.commander.std, 'komutan ölse de sancak durur');
  tick(90);
  assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.std, null);
  assert.strictEqual(c.banners.length, 0);
}));

test('Kıyamet Darbesi: üç halka tam daire, içten dışa; tek isabet; puan vuruşta sıfırlanır', () => world((w) => {
  const { c, h, foeHero, cast, tick, rec, events, A, add } = w, D = AB.doom, dir = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  assert.match(cast('doom').error, /%0 dolu/);
  rec.ult = 99.6;
  assert.match(cast('doom').error, /%99 dolu/);
  rec.ult = 100;
  const at = (m) => dir.map(([x, z]) => foeAt(w, x * m, z * m));
  const rings = [at(3.4), at(3.6), at(6.9), at(7.1), at(9.9), at(10.1)], mine = add(A, 'soldier', 20, 20);
  place(c, foeHero, h.wx + LX, h.wy); foeHero.hp = foeHero.maxHp = 5000;
  assert.strictEqual(cast('doom').ms, 1050);
  assert.strictEqual(events('cast')[0].rm, 10);
  tick(10);
  assert.strictEqual(rec.ult, 100);
  tick();
  assert.deepStrictEqual(events('doom')[0].rm, D.radiiM);
  assert.strictEqual(Math.floor(rec.ult), 0);
  const seen = () => rings.map((r) => new Set(r.map(lost))).map((s) => { assert.strictEqual(s.size, 1, 'dört yönde eşit'); return [...s][0]; });
  const [a, b, d] = D.dmgMults.map((m) => Math.round(DMG * m));
  assert.deepStrictEqual(seen(), [a, 0, 0, 0, 0, 0]);
  assert.ok(Math.abs(foeHero.staggerUntil - c.elapsed - 0.8) < 1e-9, 'komutan en çok 0,8 sn');
  tick(2);
  assert.deepStrictEqual(seen(), [a, b, b, 0, 0, 0]);
  tick(1);
  assert.deepStrictEqual(seen(), [a, b, b, d, d, 0]);
  tick(5);
  assert.deepStrictEqual(seen(), [a, b, b, d, d, 0]);
  assert.strictEqual(lost(mine), 0);
  assert.strictEqual(c.skillQ.length, 0);
  assert.match(cast('doom').error, /dolu/);
}));

test('hazırlıkta ölen ultiyi harcamaz, puan %15 düşer; ultinin öldürdükleri puan vermez', () => {
  world(({ c, A, h, cast, tick, rec }) => {
    rec.ult = 100;
    assert.ok(cast('doom').ok);
    tick(3);
    c._applyUnitDamage(null, h, 1e6);
    Heroes.tickPlayerHeroes(c, A);
    tick(15);
    assert.ok(Math.abs(rec.ult - 85) < 1e-9);
    assert.strictEqual(c.skillQ.length, 0);
  });
  world((w) => {
    const { cast, tick, rec, B, add } = w;
    for (let i = 0; i < 5; i++) add(B, 'soldier', 15 + i * 5, 0, { hp: 1 });
    rec.ult = 100;
    assert.ok(cast('doom').ok);
    tick(11);
    assert.ok(rec.ult < 0.1, `${rec.ult}`);
  });
});

test('ulti puanı: komutan, asker, yakındaki dost, duvar, savaş saniyesi; kurt puan vermez', () => world((w) => {
  const { c, A, B, M, h, foeHero, add, cast, tick, rec } = w;
  const got = (f) => { const v = rec.ult; f(); return Number((rec.ult - v).toFixed(3)); };
  const kill = (by, p = B, kind = 'soldier') => c._applyUnitDamage(by, add(p, kind, 10, 0), 1e6);
  const near = add(A, 'soldier', 10 * LX, 0), ally = add(M, 'soldier', 0, 14 * LY), far = add(A, 'soldier', 16 * LX, 0);
  assert.strictEqual(got(() => kill(h)), 2);
  assert.strictEqual(got(() => kill(near)), 0.5);
  assert.strictEqual(got(() => kill(ally)), 0.5);
  assert.strictEqual(got(() => kill(far)), 0);
  assert.strictEqual(got(() => { kill(h, 'wild', 'wolf'); kill(near, 'wild', 'wolf'); }), 0);
  assert.strictEqual(got(() => c._applyUnitDamage(h, foeHero, 1e6)), 12);
  // Duvar: darbe başına yarım, duvar başına en çok 10
  assert.ok(cast('shieldwall').ok);
  assert.strictEqual(got(() => Heroes.guardDamage(c, h, 10, false, { ownerId: 'wild' })), 0);
  assert.strictEqual(got(() => Heroes.guardDamage(c, h, 10, true)), 0.5);
  assert.strictEqual(got(() => { for (let i = 0; i < 60; i++) Heroes.guardDamage(c, h, 10, false); }), 9.5);
  // Savaş saniyesi: vurulduktan sonra 4 sn
  c.elapsed += 20;
  assert.strictEqual(got(() => tick(10)), 0, 'savaş yokken artmaz');
  const foe = add(B, 'soldier', 20, 0);
  c._applyUnitDamage(foe, h, 1);
  const g = got(() => tick(80));
  assert.ok(g > 1 && g < 1.2, `${g}`);
  const wolf = add('wild', 'wolf', 20, 0);
  assert.strictEqual(got(() => { c._applyUnitDamage(wolf, h, 1); tick(10); }), 0);
  rec.ult = 99.9;
  kill(h);
  assert.strictEqual(c._publicPlayerSummary(A).heroes.commander.ult, 100);
}));

test('hazırlıkta ayak: gözle sürülen komutan yerinde kalır, nişanda yavaşlar', () => {
  const ride = (id, more, n = 3) => world(({ c, h, cast, rec }) => {
    rec.ult = 100;
    c.handlePossess('pA', { on: true });
    let k = 0;
    const go = () => {
      c.handleHeroInput('pA', { n: ++k, x: h.wx + 60, y: h.wy, fx: 1, fy: 0, r: 0, b: 0 });
      h.ctl.wall = performance.now(); h.ctl.late = 0;
      c.elapsed += 0.1; regrid(c); Heroes.tickControl(c, h, UNIT_STATS.commander, 0.1);
    };
    for (let i = 0; i < 4; i++) go();
    if (id) assert.ok(cast(id, more).ok);
    const x0 = h.wx;
    for (let i = 0; i < n; i++) go();
    return (h.wx - x0) / LX;
  });
  const free = ride(null, null, 10), aim = ride('spear', { phase: 'aim' }, 10);
  assert.ok(Math.abs(aim / free - AB.spear.aimSpeed) < 0.05, `nişan ${aim} / ${free}`);
  for (const id of ['quake', 'banner', 'doom']) { const m = ride(id, null, 10); assert.ok(m <= 2.55, `${id} ${m} m`); }
});

test('kuşbakışı komutan hazırlıkta durur, sonra emrine döner', () => world(({ c, h, cast }) => {
  const run = (n) => { const x = h.wx; for (let i = 0; i < n; i++) { c.elapsed += 0.1; regrid(c); Heroes.tickSkills(c, 0.1); c._tickUnits(0.1); } return h.wx - x; };
  h.homeCampId = null;
  c.handleCommandUnits('pA', { unitIds: [h.id], wx: h.wx + 250, wy: h.wy });
  assert.ok(run(5) > 20, 'yürüyor');
  assert.ok(cast('quake').ok);
  assert.ok(Math.abs(run(2)) < 0.01, 'hazırlıkta yerinde');
  assert.ok(run(5) > 15, 'emir sürüyor');
}));
