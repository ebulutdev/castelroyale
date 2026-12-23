// Komutan gözü (FPS) Ordu Komutası testleri: node --test server/test/fp_orders.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, zoneAtLogical } = require('../blitz');

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  const A = c._createPlayerEntity({ id: 'pA', token: 'tok_pA', nickname: 'pA', color: '#155dff', isBot: false, slotIndex: 0 });
  const B = c._createPlayerEntity({ id: 'pB', token: 'tok_pB', nickname: 'pB', color: '#e11422', isBot: false, slotIndex: 4 });
  c.status = 'running'; c.botsSpawned = true;
  for (const u of [...c.units.values()]) if (u.ownerId === 'wild') c.units.delete(u.id);
  for (const d of c.wolfDens) d.destroyed = true;
  const hero = [...c.units.values()].find((u) => u.ownerId === 'pA' && u.kind === 'commander');
  return {
    c, A, B, hero,
    done: () => { for (const cc of blitz.continents.values()) cc.destroy(); },
  };
}

function openZone(c) {
  for (const z of c.continent.zones) {
    let ok = true;
    for (let a = 0; a < 16 && ok; a++) {
      for (let r = 0; r <= 120 && ok; r += 12) {
        const x = z.cx + Math.cos((a * Math.PI) / 8) * r, y = z.cy + Math.sin((a * Math.PI) / 8) * r;
        if (c.nav.isTerrainBlocked(x, y, false) || zoneAtLogical(c.continent, x, y) < 0) ok = false;
      }
    }
    if (ok && z.id !== c.players.get('pA').homeZoneId && z.id !== c.players.get('pB').homeZoneId) return z;
  }
  return c.continent.zones[0];
}

test('behind (Arkama Diz): komutan kendi sürülmesini bozmadan askerleri arkasına dizer', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openZone(c);
    hero.wx = z.cx; hero.wy = z.cy; hero.fx = 1; hero.fy = 0;
    c.handlePossess('pA', { on: true });

    const s1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'soldier', wx: z.cx - 220, wy: z.cy + 80 });
    const s2 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'paladin', wx: z.cx - 200, wy: z.cy - 60 });
    const a1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'archer', wx: z.cx - 240, wy: z.cy });
    const k1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'knight', wx: z.cx - 260, wy: z.cy + 40 });

    const army = [...c.units.values()].filter((u) => u.ownerId === 'pA' && !u.hero);
    const res = c.handleHeroOrder('pA', { order: 'behind', filter: 'all', x: z.cx, y: z.cy, fx: 1, fy: 0 });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.count, army.length);
    assert.ok(hero.ctl, 'komutan hâlâ FPS yönetiminde kalır');

    // Tüm askerlerin hedefi komutanın arkasında (-X tarafında) olmalı ve okçu piyadeden daha geride durmalı
    for (const u of [s1, s2, a1, k1]) {
      assert.ok(u.moveOrder, `${u.kind} yürüyüş emri aldı`);
      assert.ok(u.targetWx < z.cx - 10, `${u.kind} komutanın arkasında (${u.targetWx} < ${z.cx})`);
    }
    assert.ok(a1.targetWx < s2.targetWx, 'okçu, ön sıra şövalyenin arkasında yer alır');
  } finally { w.done(); }
});

test('flank (Yanıma Diz) ve surround (Yanıma Çağır): sol-sağ koridoru ve çember yuvaları çakışmaz', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openZone(c);
    hero.wx = z.cx; hero.wy = z.cy; hero.fx = 0; hero.fy = -1;
    c.handlePossess('pA', { on: true });
    for (let i = 0; i < 6; i++) {
      c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: i % 2 ? 'soldier' : 'archer', wx: z.cx + i * 15, wy: z.cy + 140 });
    }
    const army = [...c.units.values()].filter((u) => u.ownerId === 'pA' && !u.hero);

    // Flank: bakış (0, -1) iken sol-sağ X eksenidir; komutanın ön koridoru (|targetWx - z.cx| < 14) boş kalmalı
    const rf = c.handleHeroOrder('pA', { order: 'flank', filter: 'all', x: z.cx, y: z.cy, fx: 0, fy: -1 });
    assert.strictEqual(rf.ok, true);
    let leftSide = 0, rightSide = 0;
    for (const u of army) {
      if (u.targetWx < z.cx - 12) leftSide++;
      if (u.targetWx > z.cx + 12) rightSide++;
    }
    assert.ok(leftSide >= 2 && rightSide >= 2, `iki kanada dengeli dağıldı (${leftSide} sol, ${rightSide} sağ)`);

    // Surround: tüm askerler komutanın etrafına (~18..75 birim yarıçapına) toplanır
    const rs = c.handleHeroOrder('pA', { order: 'surround', filter: 'all', x: z.cx, y: z.cy, fx: 0, fy: -1 });
    assert.strictEqual(rs.ok, true);
    for (const u of army) {
      const d = Math.hypot(u.targetWx - z.cx, u.targetWy - z.cy);
      assert.ok(d >= 14 && d <= 95, `çember mesafesi makul: ${d}`);
    }
  } finally { w.done(); }
});

test('charge (Hücum), sınıf süzgeci (filter) ve hold / retreat emirleri', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openZone(c);
    hero.wx = z.cx; hero.wy = z.cy;
    c.handlePossess('pA', { on: true });

    const arc1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'archer', wx: z.cx - 30, wy: z.cy });
    const cav1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'knight', wx: z.cx - 35, wy: z.cy + 20 });
    const foe = c._createUnit({ ownerId: 'pB', teamId: 'pB', kind: 'paladin', wx: z.cx + 120, wy: z.cy });

    // Yalnızca Atlı (cavalry) süzgeciyle nişan alınan düşmana hücum emri
    const allCavalry = [...c.units.values()].filter((u) => u.ownerId === 'pA' && u.kind === 'knight');
    const rCav = c.handleHeroOrder('pA', { order: 'charge', filter: 'cavalry', x: z.cx, y: z.cy, fx: 1, fy: 0 });
    assert.strictEqual(rCav.ok, true);
    assert.strictEqual(rCav.count, allCavalry.length);
    assert.strictEqual(rCav.mode, 'attackUnit');
    assert.strictEqual(rCav.targetId, foe.id);
    assert.strictEqual(cav1.targetUnitId, foe.id);
    assert.notStrictEqual(arc1.targetUnitId, foe.id, 'okçu atlı filtresinden etkilenmez');

    // Düşman olmayan yöne (sola: -1, 0) tüm orduyla hücum -> ileri taarruz yürüyüşü
    const rMarch = c.handleHeroOrder('pA', { order: 'charge', filter: 'all', x: z.cx, y: z.cy, fx: -1, fy: 0 });
    assert.strictEqual(rMarch.ok, true);
    assert.strictEqual(rMarch.mode, 'attackMove');
    assert.strictEqual(arc1.stance, 'aggressive');

    // Mevzi Tut (hold) -> durur ve defensive olur
    const rHold = c.handleHeroOrder('pA', { order: 'hold', filter: 'all', x: z.cx, y: z.cy, fx: -1, fy: 0 });
    assert.strictEqual(rHold.ok, true);
    assert.strictEqual(arc1.stance, 'defensive');
    assert.strictEqual(arc1.moveOrder, false);

    // Üsse Çekil (retreat) -> kaleye doğru forceMove
    const rRet = c.handleHeroOrder('pA', { order: 'retreat', filter: 'all', x: z.cx, y: z.cy, fx: -1, fy: 0 });
    assert.strictEqual(rRet.ok, true);
    assert.strictEqual(arc1.stance, 'retreat');
    assert.strictEqual(arc1.forceMove, true);
  } finally { w.done(); }
});

test('follow (Beni Takip Et): komutan hareket ettikçe ordu sürekli peşinden gelir, yeni doğanlar katılır, tekrar basınca kapanır', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openZone(c);
    hero.wx = z.cx - 80; hero.wy = z.cy; hero.fx = 1; hero.fy = 0;
    c.handlePossess('pA', { on: true });

    const s1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'soldier', wx: z.cx - 130, wy: z.cy + 10 });
    const k1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'knight', wx: z.cx - 135, wy: z.cy - 10 });

    // 1) Takip başlat -> tüm askerler followHero=true ve serileştirmede fl:1 alır
    const rOn = c.handleHeroOrder('pA', { order: 'follow', filter: 'all', x: hero.wx, y: hero.wy, fx: 1, fy: 0 });
    assert.strictEqual(rOn.ok, true);
    assert.strictEqual(rOn.following, true);
    assert.strictEqual(s1.followHero, true);
    assert.strictEqual(k1.followHero, true);
    assert.strictEqual(c._serializeUnits().find((u) => u.id === s1.id).fl, 1);

    const startS1X = s1.wx, startK1X = k1.wx;

    // 2) Komutan sağa doğru (+X yönünde) 180 birim at sürer -> askerlerin hedefi ve konumu komutanla birlikte sağa kayar!
    let seq = 0;
    for (let t = 0; t < 24; t++) {
      c.handleHeroInput('pA', { n: ++seq, x: z.cx + 100, y: z.cy, fx: 1, fy: 0, r: 1, b: 0 });
      c._tick();
    }
    assert.ok(hero.wx > z.cx + 60, `komutan ilerledi: ${hero.wx}`);
    assert.ok(s1.wx > startS1X + 70, `piyade komutanı takip edip ilerledi (${startS1X} -> ${s1.wx})`);
    assert.ok(k1.wx > startK1X + 95, `atlı komutanı takip edip ilerledi (${startK1X} -> ${k1.wx})`);

    // 3) Yeni bir okçu doğduysa (followHero=false), tekrar 'follow' basınca takibi kapatmaz, yeni okçuyu da takibe katar!
    const newArc = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'archer', wx: z.cx - 120, wy: z.cy });
    assert.ok(!newArc.followHero);
    const rAdd = c.handleHeroOrder('pA', { order: 'follow', filter: 'all', x: hero.wx, y: hero.wy, fx: 1, fy: 0 });
    assert.strictEqual(rAdd.following, true);
    assert.strictEqual(newArc.followHero, true, 'yeni doğan asker takibe katıldı');

    // 4) Herkes zaten takipteyken tekrar 'follow' basınca takip temizce kapanır (toggle off)
    const rOff = c.handleHeroOrder('pA', { order: 'follow', filter: 'all', x: hero.wx, y: hero.wy, fx: 1, fy: 0 });
    assert.strictEqual(rOff.ok, true);
    assert.strictEqual(rOff.following, false);
    assert.strictEqual(s1.followHero, false);
    assert.strictEqual(k1.followHero, false);
    assert.strictEqual(c._serializeUnits().find((u) => u.id === s1.id).fl, undefined);

    // 5) Tekrar açıp başka bir emir (ör. RTS yürüme ya da FPS hold) verildiğinde takip düşer
    assert.strictEqual(c.handleHeroOrder('pA', { order: 'follow', filter: 'cavalry', x: hero.wx, y: hero.wy, fx: 1, fy: 0 }).following, true);
    assert.strictEqual(k1.followHero, true);
    assert.strictEqual(s1.followHero, false, 'yalnız atlı filtresi takibe girdi');
    c.handleCommandUnits('pA', { unitIds: [k1.id], wx: z.cx - 50, wy: z.cy });
    assert.strictEqual(k1.followHero, false, 'manuel RTS emri takibi iptal eder');
  } finally { w.done(); }
});

test('son emir geçerlidir: ordu emri borunun koşusunu, boru da takibi bitirir', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openZone(c);
    hero.wx = z.cx; hero.wy = z.cy; hero.fx = 1; hero.fy = 0;
    c.handlePossess('pA', { on: true });
    for (const u of [...c.units.values()]) if (u.ownerId === 'pA' && !u.hero) c.units.delete(u.id);
    const s1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'soldier', wx: z.cx - 40, wy: z.cy });
    const a1 = c._createUnit({ ownerId: 'pA', teamId: 'pA', kind: 'archer', wx: z.cx - 40, wy: z.cy + 20 });
    const seen = (u) => c._serializeUnits().find((v) => v.id === u.id);
    const rally = () => {
      if (w.A.heroes.commander.abilityAt) w.A.heroes.commander.abilityAt.rally = 0;      // bekleme bu denemenin konusu değil
      const r = c.handleHeroAbility('pA', { ability: 'rally', wx: z.cx + 100, wy: z.cy });
      assert.ok(r.ok, r.error);
    };

    for (const order of ['behind', 'charge', 'hold', 'retreat', 'reform', 'follow']) {
      rally();
      assert.strictEqual(seen(s1).ral, 1, 'boru çalındı');
      assert.ok(c.handleHeroOrder('pA', { order, filter: 'infantry', x: hero.wx, y: hero.wy, fx: 1, fy: 0 }).ok, order);
      assert.strictEqual(seen(s1).ral, undefined, `${order} borunun koşusunu bitirir`);
      assert.strictEqual(seen(a1).ral, 1, 'emri almayan sınıf boruya uymayı sürdürür');
    }

    assert.strictEqual(seen(s1).fl, 1, 'kılıçlı takipte');
    rally();
    assert.strictEqual(s1.followHero, false, 'boru takibi bitirir');
    assert.strictEqual(seen(s1).fl, undefined);
    assert.strictEqual(seen(s1).ral, 1);
  } finally { w.done(); }
});

test('bozuk yük, başkasının ordusu ve ölü komutan', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    c.handlePossess('pA', { on: true });
    for (const bad of [undefined, null, {}, { order: 5 }, { order: '__proto__' }, { order: ['hold'] }]) assert.ok(c.handleHeroOrder('pA', bad).error);
    // Sayı olmayan konum ve yön yok sayılır: komutanın kendi yeri ve yönü geçerlidir
    const r = c.handleHeroOrder('pA', { order: 'behind', filter: 'yok', x: 'a', y: {}, fx: NaN, fy: null });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.filter, 'all');
    for (const u of c.units.values()) {
      if (u.ownerId === 'pB') assert.ok(!u.followHero && !u.moveOrder, 'rakibin ordusu emir almaz');
      if (u.ownerId === 'pA') assert.ok(Number.isFinite(u.targetWx + u.targetWy), 'hedef sayıdır');
    }
    hero.hp = 0;
    assert.ok(c.handleHeroOrder('pA', { order: 'hold' }).error, 'ölü komutan emir veremez');
  } finally { w.done(); }
});
