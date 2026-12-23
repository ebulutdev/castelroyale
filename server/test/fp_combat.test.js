// Komutan gözü savaşı (server/heroes/fp_combat.js): node --test server/test/fp_combat.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS, zoneAtLogical } = require('../blitz');
const { CONFIG, modifyIncoming } = require('../heroes/fp_combat');

const LX = 13.5765, LY = 9.6;
const [S1, S2, S3] = CONFIG.swings;

/** Açık arazide, sağa bakan ve yönetilen komutan. foe(x, z): ondan x metre sağda, z metre aşağıda düşman */
function withWorld(fn, { teamB = 'pB' } = {}) {
  const io = { sockets: { sockets: new Map() }, to: () => ({ emit() {} }), emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  c.timeScale = 1;
  const A = c._createPlayerEntity({ id: 'pA', token: 'tA', nickname: 'pA', color: '#ff0000', isBot: false, slotIndex: 0 });
  const B = c._createPlayerEntity({ id: 'pB', token: 'tB', nickname: 'pB', color: '#00ff00', isBot: false, slotIndex: 4 });
  c.status = 'running'; c.botsSpawned = true;
  const hero = [...c.units.values()].find((u) => u.ownerId === 'pA' && u.kind === 'commander');
  for (const u of [...c.units.values()]) if (u !== hero) c.units.delete(u.id);
  c.players.get('pB').teamId = teamB;
  const z = c.continent.zones.find((q) => !q.isSpawn && !c.wolfDens.some((d) => d.zoneId === q.id)
    && Array.from({ length: 24 }, (_, a) => a * Math.PI / 12).every((a) => [30, 60, 90].every((r) => {
      const x = q.cx + Math.cos(a) * r, y = q.cy + Math.sin(a) * r;
      return !c.nav.isTerrainBlocked(x, y, false) && zoneAtLogical(c.continent, x, y) === q.id;
    })));
  // Hücre merkezine: yapı denemeleri tam hizalansın
  const g0 = [z.cx / LX, z.cy / LY], gx0 = Math.round((g0[0] + g0[1]) * Math.SQRT1_2), gy0 = Math.round((g0[1] - g0[0]) * Math.SQRT1_2);
  const home = [(gx0 - gy0) * Math.SQRT1_2 * LX, (gx0 + gy0) * Math.SQRT1_2 * LY];
  [hero.wx, hero.wy] = home; hero.zoneId = z.id;
  const regrid = () => { c.grid.clear(); for (const u of c.units.values()) c.grid.insert(u); };
  let n = 0;
  c.handlePossess('pA', { on: true });
  const w = {
    c, A, B, hero, home, regrid,
    foe(x, zz, kind = 'paladin', ownerId = 'pB') {
      const u = c._createUnit({ ownerId, teamId: ownerId === 'pB' ? teamB : ownerId, kind, wx: hero.wx + x * LX, wy: hero.wy + zz * LY });
      u.hp = u.maxHp = 5000;
      regrid();
      return u;
    },
    struct(x, zz, code, hp = 1000) {
      const a = (hero.wx / LX + x) * Math.SQRT1_2, b = (hero.wy / LY + zz) * Math.SQRT1_2;
      const st = { id: c.nextStructId++, zoneId: z.id, gx: Math.round(a + b), gy: Math.round(b - a), code, level: 1, hp, maxHp: hp, _atkTimer: 0 };
      B.structures.push(st);
      c.cellOcc.set(`${st.gx},${st.gy}`, { ownerId: 'pB', code, structId: st.id, gx: st.gx, gy: st.gy });
      return st;
    },
    hit: (p = {}) => c.handleHeroAttack('pA', { step: 1, x: hero.wx, y: hero.wy, fx: 1, fy: 0, ...p }),
    wait(sec) { c.elapsed += sec; hero.ctl.stamina = 100; },
    block(on = true) { c.handleHeroInput('pA', { n: ++n, x: hero.wx, y: hero.wy, fx: 1, fy: 0, r: 0, b: on ? 1 : 0 }); },
    events: (type) => c.pendingEvents.filter((e) => e.type === type),
  };
  try { fn(w); } finally { for (const cc of blitz.continents.values()) cc.destroy(); }
}

test('koni ve menzil: yer metriğinde ölçülür, gövde payı sayılır', () => withWorld((w) => {
  const far = S1.reach + CONFIG.bodyPad, a = (deg, d) => [Math.cos(deg * Math.PI / 180) * d, Math.sin(deg * Math.PI / 180) * d];
  const only = (x, z, step = 1) => {
    const f = w.foe(x, z); let r;
    for (let i = 1; i <= step; i++) { r = w.hit({ step: i }); w.wait(CONFIG.swings[i - 1].cd); }
    w.wait(3); w.c.units.delete(f.id);
    assert.ok(r.ok, r.error);
    return r.hits.length === 1;
  };
  assert.ok(only(far - 0.05, 0), 'menzil ucu');
  assert.ok(!only(far + 0.05, 0), 'menzil dışı');
  assert.ok(!only(-1.5, 0), 'arka');
  assert.ok(only(...a(28, 2)) && !only(...a(45, 2)), 'itiş konisi dar');
  assert.ok(only(...a(60, 2), 2) && !only(...a(85, 2), 2), 'savuruş');
  assert.ok(only(...a(-85, 2), 3) && !only(...a(110, 2), 3), 'geniş biçiş');
  // Aynı mantıksal uzaklık dikeyde daha uzaktır (9,6'ya karşı 13,58 birim/m)
  const f = w.foe(0, far - 0.05);
  assert.strictEqual(w.hit({ fx: 0, fy: 1 }).hits.length, 1, 'aşağı bakış');
  f.wy = w.hero.wy + (far + 0.05) * LY; w.wait(3);
  assert.strictEqual(w.hit({ fx: 0, fy: 1 }).hits.length, 0);
  // Köşegen bakış: mantıksal yön yer yönüne çevrilir
  f.wx = w.hero.wx + 2 * LX; f.wy = w.hero.wy + 2 * LY; w.wait(3);
  const d = Math.hypot(LX, LY);
  assert.strictEqual(w.hit({ fx: LX / d, fy: LY / d }).hits.length, 1, 'köşegen');
}));

test('kombo: üç adım, hasar ve bekleme; sıra ile oynanamaz, gecikince baştan', () => withWorld((w) => {
  const f = w.foe(1.6, 0), base = UNIT_STATS.commander.dmg * (w.hero.dmgMult || 1);
  const dmg = [];
  for (const [i, S] of CONFIG.swings.entries()) {
    const r = w.hit({ step: i + 1 });
    assert.strictEqual(r.step, i + 1);
    assert.strictEqual(r.cd, S.cd);
    assert.strictEqual(r.hits[0].dmg, Math.round(base * S.dmg));
    dmg.push(r.hits[0].dmg);
    w.wait(S.cd);
  }
  assert.strictEqual(5000 - f.hp, dmg.reduce((a, b) => a + b), 'can hasar kadar düştü');
  assert.strictEqual(w.hit({ step: 3 }).step, 1, 'doğrudan üçüncü vuruş yok');
  w.wait(S1.cd + CONFIG.comboWindow + 0.5);
  assert.strictEqual(w.hit({ step: 2 }).step, 1, 'pencere kapandı');
  w.wait(S1.cd);
  assert.strictEqual(w.hit({ step: 99 }).step, 1);
  assert.strictEqual(w.events('fpSwing').length, 6);
}));

test('hile: ardışık istek yağmuru saldırı hızını artırmaz; çıkıp girmek beklemeyi sıfırlamaz', () => withWorld((w) => {
  w.foe(1.6, 0);
  let ok = 0;
  for (let t = 0; t < 10; t += 0.02) { if (w.hit({ step: (ok % 3) + 1 }).ok) ok++; w.wait(0.02); }
  const per = S1.cd + S2.cd + S3.cd, most = Math.ceil((10 + 0.4) / per * 3);
  assert.ok(ok <= most && ok >= most - 3, `${ok} vuruş, sınır ${most}`);
  w.wait(3);
  assert.ok(w.hit({ heavy: true }).ok);
  w.c.handlePossess('pA', { on: false }); w.c.handlePossess('pA', { on: true });
  assert.ok(w.hit().error, 'yeniden giriş beklemeyi sıfırlamaz');
}));

test('hile: uzak konum bildirimi menzili uzatmaz, bozuk yük çökertmez', () => withWorld((w) => {
  const f = w.foe(12, 0);
  assert.strictEqual(w.hit({ x: f.wx - LX, y: f.wy }).hits.length, 0, 'uzak konum');
  f.wx = w.hero.wx + 4.2 * LX; w.regrid(); w.wait(2);
  assert.strictEqual(w.hit().hits.length, 0);
  w.wait(2);
  assert.strictEqual(w.hit({ x: w.hero.wx + LX, y: w.hero.wy }).hits.length, 1, 'gecikme payı kadar ileri');
  assert.ok(Math.abs(w.hero.wx - w.home[0]) < 0.01, 'komutan ışınlanmaz');
  for (const bad of [{ fx: NaN, fy: 'x' }, { fx: Infinity, fy: 0 }, { x: NaN, y: undefined }, { x: {}, y: [] }, { step: 'a' }, { step: -4 },
    ...['step', 'fx', 'x'].map((k) => ({ [k]: JSON.parse('{"toString":1,"valueOf":1}') })), { fx: 1.5e308, fy: -1.5e308 }]) {
    w.wait(2);
    assert.ok(w.hit(bad).ok, JSON.stringify(bad));
    assert.ok(Number.isFinite(w.hero.fx + w.hero.fy + w.hero.wx + w.hero.ctl.stamina));
  }
}));

test('çoklu hedef: en çok max birim, sırayla azalan hasar; öndeki ilk sırada', () => withWorld((w) => {
  const f = [w.foe(1.2, 0), w.foe(1.7, 0.5), w.foe(1.9, -0.9), w.foe(2.2, 1.2), w.foe(2.4, -1.6), w.foe(2.5, 0.1)];
  w.hit(); w.wait(S1.cd);
  w.hit({ step: 2 }); w.wait(S2.cd);
  const r = w.hit({ step: 3 });
  assert.strictEqual(r.hits.length, S3.max);
  assert.strictEqual(r.hits[0].id, f[0].id);
  for (let i = 1; i < r.hits.length; i++) assert.ok(Math.abs(r.hits[i].dmg / r.hits[i - 1].dmg - CONFIG.falloff) < 0.06);
}));

test('ağır saldırı: sersemletir ve iter, nefes ister; yorgunken hafif vuruş zayıflar', () => withWorld((w) => {
  const f = w.foe(1.6, 0), x0 = f.wx, base = UNIT_STATS.commander.dmg * (w.hero.dmgMult || 1);
  const r = w.hit({ heavy: true });
  assert.ok(r.ok && r.step === 4 && r.hits[0].dmg === Math.round(base * CONFIG.heavy.dmg));
  assert.ok(f.staggerUntil > w.c.elapsed && f.atkTimer >= CONFIG.heavy.stagger + CONFIG.heavy.recover);
  assert.ok(Math.abs((f.wx - x0) / LX - CONFIG.heavy.shove) < 0.05, `itme ${(f.wx - x0) / LX}`);
  assert.strictEqual(r.stamina, 100 - CONFIG.heavy.stamina);
  w.wait(2); w.hero.ctl.stamina = 1;
  assert.ok(w.hit({ heavy: true }).error, 'nefes yok');
  w.hero.ctl.stamina = CONFIG.heavy.stamina - 2;       // istemcinin nefesi en çok birkaç puan sapar: reddedilmez, zayıflamaz
  assert.strictEqual(w.hit({ heavy: true }).hits[0].dmg, Math.round(base * CONFIG.heavy.dmg));
  f.wx = x0; w.regrid(); w.wait(2); w.hero.ctl.stamina = 1;
  assert.strictEqual(w.hit().hits[0].dmg, Math.round(base * S1.dmg * CONFIG.tiredMult));
  // Sersemleyen komutan vuramaz
  w.wait(2); w.hero.staggerUntil = w.c.elapsed + 0.5;
  assert.ok(w.hit().error);
}));

test('duvar arkası vurulmaz, düşman duvarın kendisi vurulur', () => withWorld((w) => {
  const st = w.struct(1.4, 0, 2), f = w.foe(2.6, 0);
  const r = w.hit();
  assert.deepStrictEqual(r.hits.map((h) => h.k), ['s']);
  assert.strictEqual(r.hits[0].id, st.id);
  assert.strictEqual(f.hp, 5000);
  // Duvar kalkınca vurulur
  w.B.structures.pop(); w.c._freeStruct(st); w.wait(2);
  assert.deepStrictEqual(w.hit().hits.map((h) => h.id), [f.id]);
}));

test('blok: önden %75, arkadan tam; ok kalkanda; dayanıklılık yer, bitince korumaz', () => withWorld((w) => {
  const { c, hero } = w, front = w.foe(1.6, 0), back = w.foe(-1.6, 0);
  const take = (att, dmg, ranged = false) => modifyIncoming(c, att, hero, dmg, ranged);
  assert.strictEqual(take(front, 100), 100, 'kalkan inik');
  w.block(); w.wait(1);
  assert.strictEqual(take(front, 100), 25);
  assert.strictEqual(hero.ctl.stamina, 100 - CONFIG.block.stamina - 100 * CONFIG.block.perDmg);
  assert.strictEqual(take(back, 100), 100, 'arkadan');
  assert.strictEqual(take(front, 100, true), 15, 'ok');
  assert.strictEqual(take({ wx: hero.wx + 80, wy: hero.wy, kind: 'tower', ownerId: 'pB' }, 20, true), 3, 'kule oku');
  assert.ok(w.events('block').length === 3 && w.events('block')[0].unitId === hero.id);
  hero.ctl.stamina = 5;
  assert.strictEqual(take(front, 100), 65, 'nefes bitti');
  // Bozuk bakış yönü kalkanı her yana açmaz
  w.wait(1); [hero.ctl.fx, hero.ctl.fy] = [0, 0];
  assert.strictEqual(take(back, 100), 100, 'yön (0,0)');
  [hero.ctl.fx, hero.ctl.fy] = [1, 0];
  // Vururken kalkan inik sayılır
  w.wait(1); w.hit();
  assert.strictEqual(take(front, 100), 100, 'salınımda');
  w.wait(0.3);
  assert.strictEqual(take(front, 100), 25);
  // Gerçek hasar yolundan
  const h0 = hero.hp;
  c._applyUnitDamage(front, hero, 40);
  assert.strictEqual(h0 - hero.hp, 10);
}));

test('savuşturma: 0,25 sn içinde hasarsız, saldırgan sersemler, karşı vuruş güçlü; titretme işe yaramaz', () => withWorld((w) => {
  const { c, hero } = w, f = w.foe(1.6, 0), P = CONFIG.parry;
  w.block();
  w.wait(0.2);
  assert.strictEqual(modifyIncoming(c, f, hero, 100, false), 0);
  assert.strictEqual(hero.ctl.stamina, 100, 'savuşturma nefes yemez');
  assert.ok(Math.abs(f.staggerUntil - c.elapsed - P.stagger) < 1e-6 && f.atkTimer >= P.stagger + P.recover);
  const ev = w.events('parry')[0];
  assert.deepStrictEqual([ev.unitId, ev.attackerId], [hero.id, f.id]);
  assert.strictEqual(modifyIncoming(c, f, hero, 100, false), 0, 'aynı pencerede ikinci darbe de');
  const base = UNIT_STATS.commander.dmg * (hero.dmgMult || 1);
  assert.strictEqual(w.hit().hits[0].dmg, Math.round(base * S1.dmg * P.riposte));
  w.wait(S1.cd);
  assert.strictEqual(w.hit({ step: 2 }).hits[0].dmg, Math.round(base * S2.dmg), 'yalnız bir vuruş');
  // Ok savuşturulmaz, kalkanda kalır
  w.wait(2); w.block(false); w.block();
  assert.strictEqual(modifyIncoming(c, f, hero, 100, true), 15);
  // Geç kalan: blok
  w.wait(2); w.block(false); w.block(); w.wait(0.35);
  assert.strictEqual(modifyIncoming(c, f, hero, 100, false), 25);
  // Tuşu titretmek: rearm süresi dolmadan yeni savuşturma yok
  let parried = 0;
  for (let i = 0; i < 100; i++) { w.block(false); w.block(); w.wait(0.05); if (modifyIncoming(c, f, hero, 100, false) === 0) parried++; }
  assert.ok(parried <= 100 * 0.05 / P.rearm + 1, `${parried}/100`);
}));

test('ittifak: müttefike, onun yapısına ve kendi askerine vurulmaz', () => withWorld((w) => {
  const ally = w.foe(1.6, 0), own = w.foe(1.6, 0.3, 'soldier', 'pA'), st = w.struct(2.4, 0, 3);
  assert.deepStrictEqual(w.hit({ heavy: true }).hits, []);
  assert.deepStrictEqual([ally.hp, own.hp, st.hp], [5000, 5000, 1000]);
}, { teamB: 'pA' }));

test('yapı ve in hasarı: kendi yollarından, kale daha dayanıklı; yıkılan bildirilir', () => withWorld((w) => {
  const { c, hero } = w, base = UNIT_STATS.commander.dmg * (hero.dmgMult || 1);
  const tower = w.struct(2, 0, 3, 60);
  const r = w.hit();
  assert.deepStrictEqual([r.hits[0].k, r.hits[0].dmg], ['s', Math.round(base * S1.dmg * CONFIG.struct)]);
  w.wait(2); w.hit(); w.wait(2);
  const last = w.hit();
  assert.ok(last.hits[0].kill && !w.B.structures.includes(tower), JSON.stringify(last));
  assert.ok(w.events('structDestroyed').length === 1);
  // Kaleye
  const castle = w.B.structures.find((s) => s.code === 99), hp = castle.hp;
  const cx = (castle.gx - castle.gy) * Math.SQRT1_2 * LX, cy = (castle.gx + castle.gy) * Math.SQRT1_2 * LY;
  hero.wx = cx; hero.wy = cy + 33; w.wait(2);
  const k = w.hit({ fx: 0, fy: -1 });
  assert.deepStrictEqual([k.hits[0].k, k.hits[0].id, hp - castle.hp], ['s', castle.id, Math.round(base * S1.dmg * CONFIG.castle)]);
  // İn
  const den = c.wolfDens[0], dhp = den.hp;
  hero.wx = den.denWx - 32; hero.wy = den.denWy; w.wait(2);
  const d = w.hit();
  assert.deepStrictEqual([d.hits[0].k, d.hits[0].id], ['d', den.zoneId]);
  assert.ok(den.hp < dhp);
}));

test('nara saldırıyı hızlandırır; yarma sürerken vurulmaz', () => withWorld((w) => {
  w.foe(1.6, 0);
  assert.ok(w.c.handleHeroAbility('pA', { ability: 'warcry' }).ok);
  const r = w.hit();
  assert.ok(Math.abs(r.cd - S1.cd / 1.3) < 0.01, `bekleme ${r.cd}`);
  assert.ok(w.c.handleHeroAbility('pA', { ability: 'breach', wx: w.hero.wx + 100, wy: w.hero.wy }).ok);
  w.wait(1);
  assert.ok(w.hit().error);
}));
