// Komutan gözü, kalabalık: node --test server/test/fp_crowd.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS, zoneAtLogical } = require('../blitz');
const FpCrowd = require('../heroes/fp_crowd');

const ISO = 0.82;
const iso = (a, b) => Math.hypot(a.wx - b.wx, (a.wy - b.wy) / ISO);
const flat = (a, b) => Math.hypot(a.wx - b.wx, a.wy - b.wy);

function makeWorld() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer);
  for (const [id, slot, color] of [['pA', 0, '#ff0000'], ['pB', 4, '#00ff00']]) {
    c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color, isBot: false, slotIndex: slot });
  }
  c.status = 'running'; c.botsSpawned = true;
  const hero = [...c.units.values()].find((u) => u.ownerId === 'pA' && u.kind === 'commander');
  for (const u of [...c.units.values()]) if (u !== hero) c.units.delete(u.id);
  for (const d of c.wolfDens) d.destroyed = true;
  const z = openSpot(c, 130);
  hero.wx = z.cx; hero.wy = z.cy; hero.zoneId = z.id; hero.maxHp = hero.hp = 1e6;
  let n = 0;
  return {
    c, hero, z,
    done: () => { for (const cc of blitz.continents.values()) cc.destroy(); },
    possess: () => c.handlePossess('pA', { on: true }),
    add(ownerId, kind, x, y, extra) {
      const u = c._createUnit({ ownerId, teamId: ownerId === 'wild' ? 'wild' : c.players.get(ownerId).teamId, kind, wx: x, wy: y });
      return Object.assign(u, { stance: 'aggressive' }, extra);
    },
    drive(x, y, extra) {
      const d = Math.hypot(x - hero.wx, y - hero.wy) || 1;
      if (hero.ctl) c.handleHeroInput('pA', { n: ++n, x, y, fx: (x - hero.wx) / d, fy: (y - hero.wy) / d || 1, r: 0, b: 0, ...extra });
      c._tick();
    },
  };
}

function openSpot(c, r) {
  for (const z of c.continent.zones) {
    let ok = !c.wolfDens.some((d) => d.zoneId === z.id) && !['pA', 'pB'].some((p) => c.players.get(p).homeZoneId === z.id);
    for (let a = 0; a < 24 && ok; a++) for (let k = 0; k <= r && ok; k += 6) {
      const x = z.cx + Math.cos(a * Math.PI / 12) * k, y = z.cy + Math.sin(a * Math.PI / 12) * k;
      if (c.nav.isTerrainBlocked(x, y, false) || zoneAtLogical(c.continent, x, y) !== z.id && k < 90) ok = false;
    }
    if (ok) return z;
  }
  throw new Error('açık alan yok');
}

/** 16 kılıçlı tek yandan gelir; ticks boyunca vuruşların tikleri kaydedilir */
function siege(w, count = 16, ticks = 60) {
  const foes = [], hits = [];
  for (let i = 0; i < count; i++) foes.push(w.add('pB', 'soldier', w.z.cx + 70 + (i % 4) * 14, w.z.cy + (Math.floor(i / 4) - 1.5) * 13));
  const push = w.c._pushEvent.bind(w.c);
  let tick = 0;
  w.c._pushEvent = (ev, imp) => { if (ev.type === 'melee' && ev.kind === 'soldier') hits.push(tick); push(ev, imp); };
  for (; tick < ticks; tick++) w.drive(w.z.cx, w.z.cy);
  return { foes, hits };
}

test('kuşatma: düşman komutanın çevresine yayılır, sığmayan geride sıra bekler, kimse iç içe girmez', () => {
  const w = makeWorld();
  try {
    w.possess();
    const { foes } = siege(w), h = w.hero, need = UNIT_STATS.commander.rad + UNIT_STATS.soldier.rad;
    const front = foes.filter((o) => flat(o, h) <= UNIT_STATS.soldier.range + 8);
    assert.ok(front.length >= 6 && front.length <= 9, `ön sıra ${front.length}`);
    const ang = front.map((o) => Math.atan2((o.wy - h.wy) / ISO, o.wx - h.wx)).sort((a, b) => a - b);
    let gap = ang[0] + Math.PI * 2 - ang.at(-1);
    for (let i = 1; i < ang.length; i++) gap = Math.max(gap, ang[i] - ang[i - 1]);
    assert.ok(gap < 1.75, `en geniş boşluk ${(gap * 57.3).toFixed(0)}°`);
    for (const o of foes) {
      assert.ok(iso(o, h) > need * 0.85, `komutanın içinde: ${iso(o, h)}`);
      assert.ok(iso(o, h) < 75, `komutanı bırakıp gitti: ${iso(o, h)}`);
      for (const q of foes) if (q !== o) assert.ok(iso(o, q) > 13 * 0.7, `iç içe ${iso(o, q)}`);
    }
    const back = foes.filter((o) => !front.includes(o));
    assert.ok(back.length && back.every((o) => iso(o, h) > 27), 'bekleyen halka ayrı');
  } finally { w.done(); }
});

test('vuruşlar sırayla gelir ve toplam baskı kalabalık kuralsız haliyle aynı düzeyde kalır', () => {
  const run = (off, count) => {
    const w = makeWorld(), real = w.c.fpHeroes;
    try {
      w.possess();
      if (off) Object.defineProperty(real, 'size', { value: 0 });        // fp_crowd kendini boş sayar
      return siege(w, count, 80).hits;
    } finally { w.done(); }
  };
  // Ön sıraya sığan kalabalıkta (8) baskı aynı; daha kalabalıkta fazlası sıra beklediği için artış yavaşlar
  const on = run(false, 8), off = run(true, 8), many = run(false, 16);
  console.log(`  vuruş (8 sn): 8 kişi ${on.length} (kuralsız ${off.length}), 16 kişi ${many.length} (kuralsız ${run(true, 16).length})`);
  const peak = (l) => { const n = {}; for (const t of l) n[t] = (n[t] || 0) + 1; return Math.max(...Object.values(n)); };
  assert.ok(peak(on) <= 4, `aynı anda ${peak(on)} vuruş`);
  const ratio = on.length / off.length;
  assert.ok(ratio > 0.8 && ratio < 1.25 && many.length >= on.length * 0.95, `vuruş sayısı ${on.length} / ${off.length}`);
});

test('dostlar atın yolundan çekilir, sonra yerine döner', () => {
  const w = makeWorld();
  try {
    const { c, hero, z } = w;
    hero.wx = z.cx - 90;
    const pals = [];
    for (let i = 0; i < 12; i++) pals.push(w.add('pA', 'soldier', z.cx - 30 + (i % 4) * 15, z.cy + (Math.floor(i / 4) - 1) * 14, { stance: 'defensive' }));
    const home = pals.map((o) => [o.wx, o.wy]);
    w.possess();
    let early = false, close = Infinity;
    const x0 = hero.wx;
    for (let i = 0; i < 24; i++) {
      w.drive(Math.min(z.cx + 90, hero.wx + 20), z.cy);
      for (let k = 0; k < pals.length; k++) {
        const o = pals[k], d = iso(o, hero);
        close = Math.min(close, d);
        if (d > 26 && Math.abs(o.wy - home[k][1]) > 1.5) early = true;
      }
    }
    assert.ok(early, 'temastan önce çekildi');
    assert.ok(close > 17.7 * 0.8, `iç içe geçti: ${close}`);
    assert.ok(hero.wx - x0 > 160, `dostlar komutanı yavaşlatmaz: ${hero.wx - x0}`);
    for (let i = 0; i < 60; i++) w.drive(hero.wx, hero.wy);
    for (let k = 0; k < pals.length; k++) assert.ok(Math.hypot(pals[k].wx - home[k][0], pals[k].wy - home[k][1]) < 14, 'yerine döndü');
    assert.ok(pals.every((o) => o.state === 'idle'));
  } finally { w.done(); }
});

test('düşman safı atı yavaşlatır ama durdurmaz', () => {
  const dist = (foes) => {
    const w = makeWorld();
    try {
      const { hero, z } = w;
      hero.wx = z.cx - 80;
      for (let i = 0; i < foes; i++) w.add('pB', 'paladin', z.cx - 50 + (i % 6) * 14, z.cy + (Math.floor(i / 6) - 1) * 14, { hp: 1e6, maxHp: 1e6 });
      w.possess();
      const x0 = hero.wx;
      for (let i = 0; i < 16; i++) w.drive(hero.wx + 40, z.cy);
      return hero.wx - x0;
    } finally { w.done(); }
  };
  const free = dist(0), dense = dist(18);
  assert.ok(dense < free * 0.97 && dense > free * 0.55, `açıkta ${free.toFixed(0)}, saf içinde ${dense.toFixed(0)}`);
});

test('kurtlar da çevreler; komutan yönetilmiyorken ve uzaktaki savaşta hiçbir şey değişmez', () => {
  const w = makeWorld();
  try {
    const { c, hero, z } = w;
    const wolves = Array.from({ length: 5 }, (_, i) => w.add('wild', 'wolf', z.cx + 60, z.cy + i * 12 - 24, { denWx: z.cx, denWy: z.cy, denZoneId: z.id }));
    const snap = () => JSON.stringify([...c.units.values()].map((o) => [o.id, o.wx, o.wy, o.fx, o.fy, o.atkTimer, o.state]));
    for (let i = 0; i < 5; i++) c._tick();
    let before = snap();
    FpCrowd.tick(c, 0.1);
    assert.strictEqual(snap(), before, 'yönetilen komutan yok');
    w.possess();
    for (let i = 0; i < 45; i++) w.drive(z.cx, z.cy);
    const ang = wolves.map((o) => Math.atan2((o.wy - hero.wy) / ISO, o.wx - hero.wx)).sort((a, b) => a - b);
    let gap = ang[0] + Math.PI * 2 - ang.at(-1);
    for (let i = 1; i < ang.length; i++) gap = Math.max(gap, ang[i] - ang[i - 1]);
    assert.ok(gap < 3, `kurtlar yayıldı: boşluk ${(gap * 57.3).toFixed(0)}°`);

    for (const o of wolves) c.units.delete(o.id);
    const far = c.continent.zones.find((q) => Math.hypot(q.cx - z.cx, q.cy - z.cy) > 500);
    for (let i = 0; i < 8; i++) w.add(i & 1 ? 'pA' : 'pB', 'soldier', far.cx + i * 9, far.cy);
    w.drive(z.cx, z.cy);
    before = snap();
    FpCrowd.tick(c, 0.1);
    assert.strictEqual(snap(), before, 'uzak savaşa dokunmaz');
  } finally { w.done(); }
});

test('maliyet: 60 kişilik kalabalıkta tik başına 0,5 ms altında', () => {
  const w = makeWorld();
  try {
    for (let i = 0; i < 60; i++) w.add(i % 3 ? 'pB' : 'pA', 'soldier', w.z.cx + Math.cos(i) * (25 + i), w.z.cy + Math.sin(i) * (25 + i), { hp: 1e6, maxHp: 1e6 });
    w.possess();
    for (let i = 0; i < 30; i++) w.drive(w.z.cx, w.z.cy);
    const t0 = performance.now();
    for (let i = 0; i < 400; i++) FpCrowd.tick(w.c, 0.1);
    const ms = (performance.now() - t0) / 400;
    console.log(`  60 birim: ${ms.toFixed(3)} ms/tik`);
    assert.ok(ms < 0.5, `${ms} ms`);
  } finally { w.done(); }
});
