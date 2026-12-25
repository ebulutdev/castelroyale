// Komutan gözü, sunucu yarısı: node --test server/test/fp_control.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS, zoneAtLogical } = require('../blitz');
const Control = require('../heroes/control');

const LX = 13.5765, LY = 9.6;
const metres = (ax, ay, bx, by) => Math.hypot((bx - ax) / LX, (by - ay) / LY);
const BASE = UNIT_STATS.commander.speed / Math.sqrt(LX * LY);

function makeWorld({ timeScale = 1 } = {}) {
  const sent = [];
  const io = { sockets: { sockets: new Map() }, to() { return { emit(ev, p) { sent.push([ev, p]); } }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  c.timeScale = timeScale;
  const A = c._createPlayerEntity({ id: 'pA', token: 'tok_pA', nickname: 'pA', color: '#ff0000', isBot: false, slotIndex: 0 });
  c._createPlayerEntity({ id: 'pB', token: 'tok_pB', nickname: 'pB', color: '#00ff00', isBot: false, slotIndex: 4 });
  c.status = 'running'; c.botsSpawned = true;
  for (const u of [...c.units.values()]) if (u.ownerId === 'wild') c.units.delete(u.id);
  for (const d of c.wolfDens) d.destroyed = true;      // kurtlar ölçüme karışmasın
  const hero = [...c.units.values()].find((u) => u.ownerId === 'pA' && u.kind === 'commander');
  let n = 0;
  // Saat donuk: tickControl geciken tiki gerçek saatle telafi eder, yüklü makinede bir duraklama ölçülen yolu şişirirdi
  const real = performance.now, at = real.call(performance);
  performance.now = () => at;
  const w = {
    c, A, hero, sent,
    done: () => { performance.now = real; for (const cc of blitz.continents.values()) cc.destroy(); },
    place(x, y) { hero.wx = x; hero.wy = y; hero.zoneId = zoneAtLogical(c.continent, x, y); },
    /** Bir tik boyunca hedef (x, y) bildir ve simülasyonu ilerlet */
    drive(x, y, extra = {}) {
      const d = Math.hypot(x - hero.wx, y - hero.wy) || 1;
      c.handleHeroInput('pA', { n: ++n, x, y, fx: (x - hero.wx) / d, fy: (y - hero.wy) / d, r: 0, b: 0, ...extra });
      c._tick();
    },
  };
  return w;
}

/** Çevresinde verilen yarıçapta engel/yapı olmayan, karada bir nokta */
function openSpot(c, r) {
  const st = [];
  for (const p of c.players.values()) for (const s of p.structures) st.push([(s.gx - s.gy) * 9.6, (s.gx + s.gy) * 6.79]);
  for (const z of c.continent.zones) {
    let ok = true;
    for (let a = 0; a < 24 && ok; a++) for (let k = 0; k <= r && ok; k += 6) {
      const x = z.cx + Math.cos(a * Math.PI / 12) * k, y = z.cy + Math.sin(a * Math.PI / 12) * k;
      if (c.nav.isTerrainBlocked(x, y, false) || zoneAtLogical(c.continent, x, y) < 0) ok = false;
    }
    if (ok && !c.wolfDens.some((d) => d.zoneId === z.id) && z.id !== c.players.get('pA').homeZoneId && z.id !== c.players.get('pB').homeZoneId) return z;
  }
  throw new Error('açık alan yok');
}

test('possess: ack, durum alanları, yineleme ve bırakma', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    assert.ok(c.handleHeroAttack('pA', {}).error, 'yönetmeden saldırı yok');
    const r = c.handlePossess('pA', { on: true });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.unitId, hero.id);
    for (const k of ['x', 'y', 'fx', 'fy', 'stamina']) assert.ok(Number.isFinite(r[k]), k);
    assert.strictEqual(c.handlePossess('pA', { on: true }).ok, true, 'yinelenebilir');
    w.drive(hero.wx, hero.wy, { fx: 0, fy: -1, b: 1 });
    const s = c._serializeUnits().find((u) => u.id === hero.id);
    assert.deepStrictEqual([s.fp, s.bl, s.pn, s.stm, s.fy], [1, 1, 1, 100, -1]);
    c.handlePossess('pA', { on: false });
    assert.strictEqual(c._serializeUnits().find((u) => u.id === hero.id).fp, undefined);
    assert.ok(c.handlePossess('yok', { on: true }).error);
    const cfg = c.getInitPayload('pA').config.heroControl;
    assert.ok(Math.abs(cfg.speed - BASE) < 0.01 && cfg.runMult === 1.55 && cfg.combat.swings.length === 3 && cfg.push.castle > 0);
    c.units.delete(hero.id);
    assert.ok(c.handlePossess('pA', { on: true }).error, 'ölü komutan yönetilemez');
  } finally { w.done(); }
});

for (const timeScale of [1, 2]) {
  test(`hız sınırı: ışınlanma isteği hızla sınırlanır, koşu 1.55 kat, geri yavaş (timeScale ${timeScale})`, () => {
    const w = makeWorld({ timeScale });
    try {
      const { c, hero } = w;
      const z = openSpot(c, 150);
      const run = (dirX, dirY, extra) => {
        c.handlePossess('pA', { on: false }); hero.fpRest = null;
        w.place(z.cx, z.cy); c.handlePossess('pA', { on: true });
        for (let i = 0; i < 6 / timeScale; i++) w.drive(z.cx + dirX * 900, z.cy + dirY * 900, extra);
        return metres(z.cx, z.cy, hero.wx, hero.wy) / 0.6;
      };
      const right = run(1, 0), down = run(0, 1);
      assert.ok(Math.abs(right - BASE) < BASE * 0.08, `sağa ${right} ~ ${BASE}`);
      assert.ok(Math.abs(down - right) < right * 0.03, `yer ölçüsü her yönde aynı: ${down} / ${right}`);
      const sprint = run(1, 0, { r: 1 });
      assert.ok(Math.abs(sprint / right - 1.55) < 0.05, `koşu ${sprint / right}`);
      assert.ok(Math.abs(run(1, 0, { fx: -1, fy: 0 }) / right - Control.CONTROL.backMult) < 0.05, 'geri');
      assert.ok(Math.abs(run(1, 0, { fx: 0, fy: 1 }) / right - Control.CONTROL.sideMult) < 0.05, 'yan');
      assert.ok(Math.abs(run(1, 0, { b: 1, r: 1 }) / right - Control.CONTROL.blockMult) < 0.05, 'kalkanla');
    } finally { w.done(); }
  });
}

test('geciken paketler yakalanır ama ortalama hız aşılmaz', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openSpot(c, 150);
    w.place(z.cx - 60, z.cy); c.handlePossess('pA', { on: true });
    const x0 = hero.wx;
    // İstemci düzgün hızla yürüyor, paketler iki tikte bir geliyor
    for (let i = 1; i <= 12; i++) {
      const x = x0 + BASE * LX * 0.1 * i;
      if (i % 2 === 0) w.drive(x, z.cy); else c._tick();
      assert.ok((hero.wx - x0) / LX <= BASE * 1.04 * (0.1 * i) + 0.05, `tik ${i}`);
    }
    assert.ok(Math.abs(hero.wx - (x0 + BASE * LX * 1.2)) < 2, 'sunucu istemciye yetişti');
  } finally { w.done(); }
});

test('arazi ve yapı engeli: denize girilmez, kalenin içinden geçilmez', () => {
  const w = makeWorld();
  try {
    const { c, A, hero } = w;
    c.handlePossess('pA', { on: true });
    // Ana kaleye doğru yürü
    const castle = A.structures.find((s) => s.code === 99);
    const cx = (castle.gx - castle.gy) * LX * Math.SQRT1_2, cy = (castle.gx + castle.gy) * LY * Math.SQRT1_2;
    const push = c.getInitPayload('pA').config.heroControl.push.castle;
    let minD = Infinity;
    for (let i = 0; i < 40; i++) { w.drive(cx, cy); minD = Math.min(minD, Math.hypot(hero.wx - cx, hero.wy - cy)); }
    assert.ok(minD > push * 0.7 && minD < push * 1.6, `kaleye yaklaşma ${minD}, dışlama ${push}`);
    // Dört yöne uzun koşu: hiçbir an engelli hücrede değil
    let stopped = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let i = 0; i < 120; i++) {
        const bx = hero.wx, by = hero.wy;
        w.drive(hero.wx + dx * 200, hero.wy + dy * 200);
        assert.ok(!c.nav.isTerrainBlocked(hero.wx, hero.wy, c.lakesFrozen), 'engelli hücrede');
        if ((hero.wx - bx) * dx + (hero.wy - by) * dy < 0.5) stopped++;      // istenen yönde ilerleyemedi (engel boyunca kayabilir)
      }
    }
    assert.ok(stopped > 0, 'en az bir yerde engele dayandı');
  } finally { w.done(); }
});

test('düşman duvarı katı, kendi duvarı geçilir', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openSpot(c, 120);
    const g = (x, y) => { const a = x / (LX * Math.SQRT1_2), b = y / (LY * Math.SQRT1_2); return [Math.round((a + b) / 2), Math.round((b - a) / 2)]; };
    const pass = (ownerId) => {
      c.cellOcc.clear();
      const [gx, gy] = g(z.cx, z.cy);
      // Yürüyüşe (ekranda sağa) dik, kesintisiz duvar hattı
      for (let k = -6; k <= 6; k++) for (const o of [0, 1]) c.cellOcc.set(`${gx + k + o},${gy + k}`, { ownerId, code: 2, structId: 999, gx: gx + k + o, gy: gy + k });
      c.handlePossess('pA', { on: false });
      w.place(z.cx - 60, z.cy); c.handlePossess('pA', { on: true });
      for (let i = 0; i < 25; i++) w.drive(z.cx + 60, z.cy);
      return hero.wx > z.cx + 20;
    };
    assert.strictEqual(pass('pB'), false, 'düşman duvarı');
    assert.strictEqual(pass('pA'), true, 'kendi duvarı');
    assert.strictEqual(hero.breachStructId, null);
  } finally { w.done(); }
});

/** Yürüyüşe (ekranda sağa) dik, kesintisiz gerçek duvar hattı: c.cellOcc ile oyuncunun yapı listesi birlikte */
function wallLine(c, owner, cx, cy, half = 6) {
  const a = cx / (LX * Math.SQRT1_2), b = cy / (LY * Math.SQRT1_2), gx = Math.round((a + b) / 2), gy = Math.round((b - a) / 2), list = [];
  for (let k = -half; k <= half; k++) for (const o of [0, 1]) {
    const st = { id: c.nextStructId++, code: 2, level: 1, gx: gx + k + o, gy: gy + k, hp: 900, maxHp: 900, zoneId: -1, ownerId: owner.id };
    owner.structures.push(st); list.push(st);
    c.cellOcc.set(`${st.gx},${st.gy}`, { ownerId: owner.id, code: 2, structId: st.id, gx: st.gx, gy: st.gy });
  }
  return { list, x: (gx - gy) * LX * Math.SQRT1_2, y: (gx + gy) * LY * Math.SQRT1_2 };
}
/** En yakın duvar merkezine uzaklık (mantıksal) */
const wallGap = (hero, W) => Math.min(...W.list.map((s) => Math.hypot(hero.wx - (s.gx - s.gy) * LX * Math.SQRT1_2, hero.wy - (s.gx + s.gy) * LY * Math.SQRT1_2)));

test('dost duvar: komutan üstünden geçer, içinde durunca geri atılmaz; duvar düşmana geçince dışarı itilir ve kapanır', () => {
  const w = makeWorld();
  try {
    const { c, A, hero } = w, B = c.players.get('pB'), z = openSpot(c, 120), W = wallLine(c, B, z.cx, z.cy);
    const push = c.getInitPayload('pA').config.heroControl.push.wall;
    A.teamId = B.teamId = 'dost'; for (const u of c.units.values()) if (u.ownerId === 'pA' || u.ownerId === 'pB') u.teamId = 'dost';
    w.place(W.x - 60, W.y); c.handlePossess('pA', { on: true });
    for (let i = 0; i < 20 && hero.wx < W.x - 2; i++) w.drive(W.x, W.y);
    assert.ok(wallGap(hero, W) < 4, 'müttefik duvarının içinde');
    const x = hero.wx, y = hero.wy;
    for (let i = 0; i < 10; i++) w.drive(x, y, { fx: 1, fy: 0 });
    assert.ok(Math.hypot(hero.wx - x, hero.wy - y) < 1, 'duran komutan duvarın içinden atılmaz');
    for (let i = 0; i < 12; i++) w.drive(W.x + 60, W.y);
    assert.ok(hero.wx > W.x + 40, 'öte yana geçti');
    // İttifak biter: aynı duvar artık katıdır
    w.place(W.x + 3, W.y);
    B.teamId = 'rakip'; for (const u of c.units.values()) if (u.ownerId === 'pB') u.teamId = 'rakip';
    w.drive(hero.wx, hero.wy);
    assert.ok(metres(W.x + 3, W.y, hero.wx, hero.wy) < 1.8, `hattın ucuna savrulmadı (${metres(W.x + 3, W.y, hero.wx, hero.wy).toFixed(1)} m)`);
    assert.ok(wallGap(hero, W) > push - 0.2, `dışarı itildi (${wallGap(hero, W).toFixed(1)})`);
    const side = Math.sign(hero.wx - W.x);
    for (let i = 0; i < 20; i++) { w.drive(W.x - side * 60, W.y); assert.ok(wallGap(hero, W) > push - 1.5, 'düşman duvarına girilmez'); }
    assert.strictEqual(Math.sign(hero.wx - W.x), side, 'öte yana geçemedi');
  } finally { w.done(); }
});

test('düşman duvarının kenarında sunucu da kayar: istemcinin yolu izlenir, köşe kesilmez', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w, B = c.players.get('pB'), z = openSpot(c, 150), W = wallLine(c, B, z.cx, z.cy, 2);
    const push = c.getInitPayload('pA').config.heroControl.push.wall, ys = W.list.map((s) => (s.gx + s.gy) * LY * Math.SQRT1_2), top = Math.min(...ys) - push - 2;
    w.place(W.x - 45, W.y); c.handlePossess('pA', { on: true });
    // İstemci duvarın ucunu dolandı; hat takıldığı için bütün noktalar bir arada geliyor
    const pts = [[W.x - 45, top], [W.x + 45, top], [W.x + 45, W.y]], path = [];
    let px = W.x - 45, py = W.y;
    for (const [x, y] of pts) { const n = Math.ceil(metres(px, py, x, y) / (BASE * 0.05)); for (let i = 1; i <= n; i++) path.push([px + (x - px) * i / n, py + (y - py) * i / n]); px = x; py = y; }
    let n = 100, i = 0, far = 0;
    while (i < path.length) {
      for (let k = 0; k < 10; k++) c._tick();                              // 0,5 sn'lik takılma, ardından biriken paketler
      for (let k = 0; k < 10 && i < path.length; k++, i++) c.handleHeroInput('pA', { n: ++n, x: path[i][0], y: path[i][1], fx: 1, fy: 0, r: 0, b: 0 });
      c._tick(); c._tick();
      assert.ok(wallGap(hero, W) > push - 0.5, 'yol duvarı kesmedi');
      far = Math.max(far, metres(hero.wx, hero.wy, path[i - 1][0], path[i - 1][1]));
    }
    for (let k = 0; k < 6; k++) c._tick();
    assert.ok(metres(hero.wx, hero.wy, ...path.at(-1)) < 0.3, `yolun sonuna vardı (${metres(hero.wx, hero.wy, ...path.at(-1)).toFixed(2)} m)`);
  } finally { w.done(); }
});

test('donmuş göl çözülünce komutan suda kalmaz: en yakın karaya yürür, ışınlanmaz', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    let spot = null;
    c.lakesFrozen = true;
    for (let x = 60; x < c.continent.worldW - 60 && !spot; x += 7) for (let y = 60; y < c.continent.worldH - 60 && !spot; y += 7) if (c.nav.isFrozenWater(x, y, true) && c._zoneAt(x, y, -1) >= 0) spot = [x, y];
    assert.ok(spot, 'göl bulundu');
    w.place(...spot); c.handlePossess('pA', { on: true });
    c.lakesFrozen = false;
    let most = 0;
    for (let i = 0; i < 60 && c.nav.isTerrainBlocked(hero.wx, hero.wy, false); i++) { const x = hero.wx, y = hero.wy; w.drive(spot[0], spot[1]); c.lakesFrozen = false; most = Math.max(most, metres(x, y, hero.wx, hero.wy)); }
    assert.ok(!c.nav.isTerrainBlocked(hero.wx, hero.wy, false), 'karaya çıktı');
    assert.ok(most < BASE * 0.3, `bir tikte en çok ${most.toFixed(2)} m`);
  } finally { w.done(); }
});

test('dayanıklılık: koşunca iner, bitince yürür, dinlenince dolar; çıkıp girmek doldurmaz', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openSpot(c, 120);
    const S = Control.CONTROL.stamina;
    w.place(z.cx, z.cy); c.handlePossess('pA', { on: true });
    let t = 0;
    while (hero.ctl.stamina > 0 && t < 300) { const a = t++ * 0.12; w.drive(z.cx + Math.cos(a) * 80, z.cy + Math.sin(a) * 60, { r: 1 }); }
    assert.ok(Math.abs(t * 0.1 - S.max / S.run) < 1.5, `tükenme ${t * 0.1} sn`);
    const bx = hero.wx, by = hero.wy;
    const dir = bx > z.cx ? -1 : 1;
    w.drive(bx + dir * 300, by, { r: 1 });
    assert.ok(metres(bx, by, hero.wx, hero.wy) < BASE * 0.35, 'tükenince koşamaz');
    c.handlePossess('pA', { on: false });
    assert.ok(c.handlePossess('pA', { on: true }).stamina < 10, 'yeniden giriş doldurmaz');
    for (let i = 0; i < 70; i++) w.drive(hero.wx, hero.wy);
    assert.strictEqual(hero.ctl.stamina, S.max);
  } finally { w.done(); }
});

test('yapay zekâ ve RTS emirleri yönetilen komutana dokunmaz', () => {
  const w = makeWorld();
  try {
    const { c, A, hero } = w;
    const z = openSpot(c, 120);
    w.place(z.cx, z.cy);
    c.handleCommandUnits('pA', { unitIds: [hero.id], wx: z.cx + 300, wy: z.cy });
    c.handlePossess('pA', { on: true });
    const foe = c._createUnit({ ownerId: 'pB', teamId: 'pB', kind: 'paladin', wx: z.cx + 70, wy: z.cy });
    const orders = () => [
      c.handleCommandUnits('pA', { unitIds: [hero.id], wx: z.cx + 200, wy: z.cy }),
      c.handleSetStance('pA', { unitIds: [hero.id], stance: 'retreat' }),
      c.handleReformUnits('pA', { unitIds: [hero.id] }),
    ];
    for (const r of orders()) assert.ok(r.error);
    c.handleStopUnits('pA', { unitIds: [hero.id] });
    c._rebalanceGarrison(A, { snap: true });
    const hp0 = foe.hp;
    for (let i = 0; i < 30; i++) w.drive(z.cx, z.cy, { fx: 1, fy: 0 });
    assert.ok(Math.hypot(hero.wx - z.cx, hero.wy - z.cy) < 1, 'kendiliğinden yürümez, itilmez');
    assert.strictEqual(foe.hp, hp0, 'kendiliğinden vurmaz');
    assert.deepStrictEqual([hero.fx, hero.fy], [1, 0]);
    // Saldırı ve hasar kancaları
    foe.wx = z.cx + 14; foe.wy = z.cy; c._tick();
    const r = c.handleHeroAttack('pA', { step: 1, fx: 1, fy: 0 });
    assert.ok(r.ok && r.hits.length === 1 && r.hits[0].id === foe.id && foe.hp < hp0, JSON.stringify(r));
    assert.ok(c.handleHeroAttack('pA', { step: 2, fx: 1, fy: 0 }).error, 'bekleme süresi');
    const h0 = hero.hp;
    for (let i = 0; i < 20; i++) w.drive(z.cx, z.cy);
    assert.ok(hero.hp < h0, 'düşman komutana vurabilir');
  } finally { w.done(); }
});

test('bırakınca süreklilik: yer, yön, can aynı; eski emrine ya da kaleye dönmez', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openSpot(c, 120);
    c.handleCommandUnits('pA', { unitIds: [hero.id], wx: hero.wx + 200, wy: hero.wy });
    c.handlePossess('pA', { on: true });
    w.place(z.cx, z.cy); hero.hp = 200;
    for (let i = 0; i < 6; i++) w.drive(z.cx + 60, z.cy, { fx: 0.6, fy: -0.8 });
    const at = [hero.wx, hero.wy];
    c.handlePossess('pA', { on: false });
    assert.strictEqual(hero.ctl, null);
    for (let i = 0; i < 50; i++) c._tick();
    assert.ok(Math.hypot(hero.wx - at[0], hero.wy - at[1]) < 2, `kaydı: ${hero.wx - at[0]}, ${hero.wy - at[1]}`);
    assert.deepStrictEqual([hero.fx, hero.fy].map((v) => Number(v.toFixed(3))), [0.6, -0.8]);
    assert.ok(hero.hp >= 200 && hero.hp < 260);
    // Olağan RTS birimi: emir alır
    assert.ok(c.handleCommandUnits('pA', { unitIds: [hero.id], wx: z.cx - 40, wy: z.cy }).ok);
    for (let i = 0; i < 20; i++) c._tick();
    assert.ok(Math.hypot(hero.wx - at[0], hero.wy - at[1]) > 20, 'emirle yürür');
  } finally { w.done(); }
});

test('yarma dalışı yönetilirken: eski konum bildirimleri komutanı geri çekmez', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openSpot(c, 110);
    w.place(z.cx - 75, z.cy); c.handlePossess('pA', { on: true });
    const x0 = hero.wx;
    w.drive(x0, z.cy, { fx: 1, fy: 0 });
    assert.ok(c.handleHeroAbility('pA', { ability: 'breach', wx: x0 + 100, wy: z.cy }).ok);
    for (let i = 0; i < 8; i++) w.drive(x0, z.cy, { fx: 1, fy: 0 });
    assert.ok(!hero.dash && hero.wx - x0 > 120, `ilerledi ${hero.wx - x0}`);
  } finally { w.done(); }
});

test('kopma, ayrılma, yeniden bağlanma ve maç sonu yönetimi bırakır', () => {
  const w = makeWorld();
  try {
    const { c, A, hero, sent } = w;
    const on = () => { c.handlePossess('pA', { on: true }); assert.ok(hero.ctl); };
    on(); c.handleDisconnect('pA'); assert.strictEqual(hero.ctl, null, 'kopma');
    on(); c.attachSocket(A, { id: 's1', join() {}, data: {} }); assert.strictEqual(hero.ctl, null, 'yeniden bağlanma');
    on(); c.handleLeave('pA'); assert.strictEqual(hero.ctl, null, 'ayrılma');
    on(); c._finishMatch(); assert.strictEqual(hero.ctl, null, 'maç sonu');
    assert.strictEqual(c.fpHeroes.size, 0);
    assert.ok(c.handlePossess('pA', { on: true }).error, 'biten maçta girilemez');
    assert.ok(sent.some(([ev]) => ev === 'continent:ended'));
  } finally { w.done(); }
});

test('girdi kesilirse 1.5 sn sonra durur, 5 sn sonra bırakılır; eski ve bozuk paket yok sayılır', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w;
    const z = openSpot(c, 150);
    w.place(z.cx - 100, z.cy); c.handlePossess('pA', { on: true });
    c.handleHeroInput('pA', { n: 5, x: z.cx + 2000, y: z.cy, fx: 1, fy: 0, r: 0, b: 1 });
    c.handleHeroInput('pA', { n: 4, x: 0, y: 0, fx: -1, fy: 0 });          // eski sıra
    c.handleHeroInput('pA', { n: 6, x: NaN, y: 0, fx: 1, fy: 0 });         // bozuk
    c.handleHeroInput('pA', { n: 'a', x: {}, y: null });
    assert.deepStrictEqual([hero.ctl.n, hero.ctl.gx], [5, z.cx + 2000]);
    for (let i = 0; i < 10; i++) c._tick();
    const mid = hero.wx;
    assert.ok(mid > z.cx - 80, 'girdi tazeyken ilerler');
    for (let i = 0; i < 6; i++) c._tick();
    const stop = hero.wx;
    for (let i = 0; i < 20; i++) c._tick();
    assert.ok(hero.ctl && Math.abs(hero.wx - stop) < 0.5 && !hero.ctl.block, 'durdu, kalkan indi');
    for (let i = 0; i < 16; i++) c._tick();
    assert.ok(!hero.ctl, 'bırakıldı');
  } finally { w.done(); }
});

test('konum geçmişi: posAt geçmişteki yeri, seenAt oyuncunun ekranında gördüğü yeri verir', () => {
  const w = makeWorld();
  const real = performance.now;
  try {
    const { c, hero } = w, enemy = [...c.units.values()].find((u) => u.ownerId === 'pB' && u.kind === 'commander');
    const out = { x: 0, y: 0 };
    let now = 1000;
    performance.now = () => now;
    assert.deepStrictEqual({ ...Control.posAt(c, enemy, 200, out) }, { x: enemy.wx, y: enemy.wy }, 'kayıt yokken şimdiki yeri');
    assert.ok(c.handlePossess('pA', { on: true }).ok);
    // 100 ms'de 10 birim sağa giden düşman
    const x0 = enemy.wx, y0 = enemy.wy;
    for (let i = 1; i <= 12; i++) { enemy.wx = x0 + i * 10; now += 100; Control.recordPositions(c); }
    assert.ok(Math.abs(Control.posAt(c, enemy, 0, out).x - (x0 + 120)) < 1e-6);
    assert.ok(Math.abs(Control.posAt(c, enemy, 150, out).x - (x0 + 105)) < 1e-6, `ara değer ${out.x - x0}`);
    assert.strictEqual(out.y, y0);
    assert.ok(Math.abs(Control.posAt(c, enemy, 5000, out).x - (x0 + 50)) < 1e-6, 'geçmişten eskisi: en eski kayıt');
    // Yeni doğan birim: doğumundan öncesi yok
    const late = c._createUnit({ ownerId: 'pB', teamId: enemy.teamId, kind: 'soldier', wx: x0, wy: y0 });
    now += 100; Control.recordPositions(c);
    assert.strictEqual(Control.posAt(c, late, 400, out).x, late.wx);
    // Yönetilmeyen komutan için geri sarma yok; yönetilende gecikme + çizim payı, en çok maxRewindMs
    assert.strictEqual(Control.seenAt(c, enemy, enemy, out).x, enemy.wx);
    c._sentAt = () => now - 90;
    c.handleHeroInput('pA', { n: 1, x: hero.wx, y: hero.wy, fx: 1, fy: 0, s: 7, a: 40 });
    assert.ok(Math.abs(hero.ctl.lag - 50) < 1e-6, `gecikme ${hero.ctl.lag}`);
    assert.ok(Math.abs(Control.seenAt(c, hero, enemy, out).x - (x0 + 120 - 1)) < 1e-6, `50 + 60 ms önce: ${out.x - x0}`);
    hero.ctl.lag = 5000;
    assert.ok(Control.seenAt(c, hero, enemy, out).x >= x0 + 120 - 20 - 1e-6, 'geri sarma sınırlı');
    // Bozuk s / a ölçümü bozmaz
    hero.ctl.lag = 50; c._sentAt = () => NaN;
    c.handleHeroInput('pA', { n: 2, x: hero.wx, y: hero.wy, fx: 1, fy: 0, s: {}, a: 'x' });
    assert.strictEqual(hero.ctl.lag, 50);
  } finally { performance.now = real; w.done(); }
});
