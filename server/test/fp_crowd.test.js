// Komutan gözü, kalabalık: node --test server/test/fp_crowd.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, UNIT_STATS, zoneAtLogical } = require('../blitz');
const FpCrowd = require('../heroes/fp_crowd');

// Bölgeler, bot rastlantısı ve jeton dalgaları her koşuda aynı olsun
let rnd = 20251;
Math.random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;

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

const LX = 13.5765, LY = 9.6;
const metre = (a, b) => Math.hypot((a.wx - b.wx) / LX, (a.wy - b.wy) / LY);
const yon = (o, h) => Math.atan2((o.wy - h.wy) / LY, (o.wx - h.wx) / LX);
const fark = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Kalabalık tek yandan gelir; ticks boyunca komutan durur. Vuruşların ve hazırlıkların tikleri kaydedilir */
function siege(w, kinds, ticks, each) {
  const foes = kinds.map((k, i) => w.add('pB', k, w.z.cx + 80 + (i % 4) * 14, w.z.cy + (Math.floor(i / 4) - 1.5) * 13, { hp: 1e6, maxHp: 1e6 }));
  const hits = [], winds = [], push = w.c._pushEvent.bind(w.c);
  let tick = 0;
  w.c._pushEvent = (ev, imp) => {
    if (ev.type === 'melee' && ev.o === 'pB') hits.push(tick);
    if (ev.type === 'windup') winds.push({ ...ev, tick });
    push(ev, imp);
  };
  for (; tick < ticks; tick++) { w.drive(w.z.cx, w.z.cy); each?.(tick, foes); }
  return { foes, hits, winds };
}
const cok = (o) => Object.entries(o).flatMap(([k, n]) => Array(n).fill(k));
const KARMA = cok({ soldier: 9, paladin: 3, knight: 1, archer: 2 });

test('15 düşman, 60 sn: iç içe girmezler, aynı anda en çok 3 kişi saldırır, yarım ay kurarlar', () => {
  const w = makeWorld();
  try {
    w.possess();
    let close = 0, n = 0, busy = 0, side = 0, all = 0;
    const { hits } = siege(w, KARMA, 600, (t, foes) => {
      if (t < 30) return;
      n++;
      let min = 9, x = 0, z = 0;
      for (let i = 0; i < foes.length; i++) for (let j = i + 1; j < foes.length; j++) min = Math.min(min, metre(foes[i], foes[j]));
      if (min < 0.6) close++;
      busy = Math.max(busy, foes.filter((o) => o.kind !== 'archer' && (o._fpPhase === 1 || o._fpPhase === 2)).length);
      for (const o of foes) { x += Math.cos(yon(o, w.hero)); z += Math.sin(yon(o, w.hero)); }
      for (const o of foes) { all++; if (Math.abs(fark(yon(o, w.hero), Math.atan2(z, x))) < 1.95) side++; }
      if (t > 80) for (const o of foes) assert.ok(metre(o, w.hero) < 9, `komutanı bırakıp gitti: ${metre(o, w.hero)}`);
    });
    console.log(`  < 0,6 m: %${(100 * close / n).toFixed(1)}, aynı anda ${busy}, yarım ayda %${(100 * side / all).toFixed(0)}, vuruş ${hits.length}`);
    assert.ok(close / n < 0.03, `iç içe %${100 * close / n}`);
    assert.ok(busy >= 2 && busy <= 3, `aynı anda ${busy}`);
    assert.ok(side / all > 0.8, `yarım ayda %${100 * side / all}`);
    for (let i = 1; i < hits.length; i++) assert.ok(hits[i] - hits[i - 1] >= 2, 'iki darbe üst üste indi');
    assert.ok(hits.length > 25, `baskı kesilmez: ${hits.length}`);
  } finally { w.done(); }
});

test('hazırlık olayı darbeyle aynı anda biter; o anda kalkan savuşturur', () => {
  const w = makeWorld();
  try {
    w.possess();
    const { foes, hits, winds } = siege(w, cok({ soldier: 6, paladin: 2 }), 300);
    const due = winds.filter((e) => e.ms > 0).map((e) => e.tick + Math.round(e.ms / 100));
    assert.ok(hits.length > 8 && winds.every((e) => e.targetId === w.hero.id && (e.ms === 0 || e.ms >= 400)));
    for (const t of hits) assert.ok(due.includes(t), `habersiz vuruş: tik ${t}`);
    assert.ok(due.filter((t) => t < 300 && !hits.includes(t)).length <= 1, 'duran komutana inmeyen darbe');

    // Oyuncu darbeden 0,2 sn önce kalkan kaldırır
    let at = null, parry = 0, hp = 0;
    const push = w.c._pushEvent.bind(w.c);
    w.c._pushEvent = (ev, imp) => { if (ev.type === 'windup' && ev.ms) at = w.c.elapsed + ev.ms / 1000; if (ev.type === 'parry') parry++; push(ev, imp); };
    for (let i = 0; i < 150; i++) {
      const o = foes.find((q) => q._fpPhase === 2), left = at === null ? 9 : at - w.c.elapsed;
      const b = left < 0.25 && left > -0.05 ? 1 : 0;
      hp = w.hero.hp;
      w.drive(w.z.cx, w.z.cy, { b, fx: o ? o.wx - w.hero.wx : 1, fy: o ? o.wy - w.hero.wy : 0 });
    }
    assert.ok(parry >= 5, `savuşturma ${parry}`);
  } finally { w.done(); }
});

test('vurulan hafif askerin hazırlığı bozulur; birkaçı birden vurulunca çember açılır ve yeniden kurulur', () => {
  const w = makeWorld();
  try {
    w.possess();
    const { foes, winds } = siege(w, cok({ soldier: 10 }), 60), h = w.hero;
    for (let i = 0; i < 60 && !foes.some((o) => o._fpPhase === 2 && o._fpAt - w.c.elapsed > 0.25); i++) w.drive(w.z.cx, w.z.cy);
    const o = foes.find((q) => q._fpPhase === 2 && q._fpAt - w.c.elapsed > 0.25);
    w.c._applyUnitDamage(h, o, 5);
    w.drive(w.z.cx, w.z.cy);
    assert.ok(winds.some((e) => e.unitId === o.id && e.ms === 0) && o._fpPhase !== 2, 'hazırlık bozuldu');

    // Ortalama uzaklık, saldıranlar gidip geldiği için 1 sn üstünden
    const mean = () => foes.reduce((s, q) => s + metre(q, h), 0) / foes.length;
    const rest = () => { let s = 0; for (let i = 0; i < 10; i++) { w.drive(w.z.cx, w.z.cy); s += mean() / 10; } return s; };
    for (let i = 0; i < 20; i++) w.drive(w.z.cx, w.z.cy);
    const before = rest();
    for (const q of [...foes].sort((a, b) => metre(a, h) - metre(b, h)).slice(0, 4)) w.c._applyUnitDamage(h, q, 5);
    let far = 0;
    for (let i = 0; i < 8; i++) { w.drive(w.z.cx, w.z.cy); far = Math.max(far, mean()); }
    assert.ok(far > before + 0.25, `açıldı: ${before.toFixed(2)} → ${far.toFixed(2)} m`);
    for (let i = 0; i < 40; i++) w.drive(w.z.cx, w.z.cy);
    const after = rest();
    assert.ok(Math.abs(after - before) < 0.5, `yeniden kuruldu: ${before.toFixed(2)} → ${after.toFixed(2)} m`);
  } finally { w.done(); }
});

test('sersemletip savuran yetenek (yarma) çemberde geri alınmaz', () => {
  const w = makeWorld();
  try {
    w.possess();
    const { foes } = siege(w, cok({ soldier: 8 }), 60), h = w.hero, from = foes.map((o) => [o, metre(o, h)]);
    w.c.elapsed += 60;                                    // yetenek beklemesi
    h.fx = 0; h.fy = -1; w.drive(h.wx, h.wy, { fx: 1, fy: 0 });
    const x0 = h.wx, r = w.c.handleHeroAbility('pA', { ability: 'breach', wx: h.wx + 100, wy: h.wy });
    assert.ok(r.ok, r.error);
    let away = 0;
    for (let i = 0; i < 12; i++) {
      const at = foes.map((o) => [o.wx, o.wy, o.staggerUntil || 0]);
      w.c._tick();
      foes.forEach((o, k) => { if ((o.staggerUntil || 0) > at[k][2]) away = Math.max(away, Math.hypot(o.wx - at[k][0], o.wy - at[k][1])); });
    }
    assert.ok(h.wx - x0 > 40 && from.length === 8, 'yardı geçti');
    assert.ok(away > 8, `savruldu: ${away.toFixed(1)}`);
  } finally { w.done(); }
});

test('okçular geride durur, dibine girilince çekilir, sırayla atar', () => {
  const w = makeWorld();
  try {
    w.possess();
    const { foes } = siege(w, cok({ archer: 5 }), 50), h = w.hero, arrows = [];
    const near = () => foes.reduce((b, o) => (metre(o, h) < metre(b, h) ? o : b));
    const push = w.c._pushEvent.bind(w.c);
    let t = 0;
    w.c._pushEvent = (ev, imp) => { if (ev.type === 'proj') arrows.push(t); push(ev, imp); };
    const o = near();
    for (; t < 40; t++) w.drive(h.wx + (o.wx - h.wx) * 0.05, h.wy + (o.wy - h.wy) * 0.05);
    assert.ok(foes.filter((q) => metre(q, h) > 3.2).length >= 4, 'çekildiler');
    for (; t < 140; t++) w.drive(h.wx, h.wy);
    assert.ok(arrows.length >= 4 && new Set(arrows).size === arrows.length, `oklar tek tek: ${arrows}`);
  } finally { w.done(); }
});

test('okçu birliği yönetilen komutana kilitlenip boş beklemez: fazlası başka hedefe döner', () => {
  const w = makeWorld();
  try {
    w.possess();
    const h = w.hero;
    // Komutan okçulara dostlarından yakın ve canı az: hedef seçimi hep onu gösterir
    h.hp = h.maxHp * 0.3;
    for (let i = 0; i < 6; i++) w.add('pA', 'paladin', w.z.cx - 25, w.z.cy + (i - 2.5) * 14, { staggerUntil: 1e9, hp: 1e6, maxHp: 1e6 });
    let onHero = 0, n = 0, moves = 0;
    const last = new Map();
    const { foes } = siege(w, cok({ archer: 14 }), 150, (t, F) => {
      if (t < 50) return;
      n++;
      for (const o of F) { if (o._tgtId === h.id) onHero++; if (last.has(o.id) && last.get(o.id) !== o._tgtId) moves++; last.set(o.id, o._tgtId); }
    });
    const atis = foes.filter((o) => o._tgtId && o._tgtId !== h.id).length;
    console.log(`  komutanda ortalama ${(onHero / n).toFixed(1)} okçu, 10 sn'de ${moves} hedef değişimi`);
    assert.ok(onHero / n <= 7 && onHero / n >= 2, `komutanda ${onHero / n}`);
    assert.ok(atis >= 7, `başka hedefte ${atis}`);
    assert.ok(moves <= 25, `gidip geliyorlar: ${moves}`);
  } finally { w.done(); }
});

/** Açık arazide iki bölgenin sınırı: nokta ve a'dan b'ye bakan yön */
function border(c, depth = 60) {
  const open = (x, y, z) => zoneAtLogical(c.continent, x, y) === z && !c.nav.isTerrainBlocked(x, y, false);
  for (const e of c.continent.edges) {
    if (e.zoneB < 0 || c.continent.zones[e.zoneA].isSpawn || c.continent.zones[e.zoneB].isSpawn) continue;
    for (let i = 0; i < e.path.length - 1; i++) {
      const [x0, y0] = e.path[i], [x1, y1] = e.path[i + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      let nx = -(y1 - y0) / l, ny = (x1 - x0) / l, ok = true;
      if (zoneAtLogical(c.continent, mx + nx * 15, my + ny * 15) !== e.zoneB) { nx = -nx; ny = -ny; }
      for (let d = 6; d <= depth && ok; d += 6) for (const s of [-24, 0, 24]) {
        if (!open(mx + nx * d - ny * s, my + ny * d + nx * s, e.zoneB) || !open(mx - nx * d - ny * s, my - ny * d + nx * s, e.zoneA)) ok = false;
      }
      if (ok) return { a: e.zoneA, b: e.zoneB, mx, my, nx, ny };
    }
  }
  throw new Error('açık sınır yok');
}

test('sınır ötesinden vurulan asker birkaç saniye geçip karşılık verir, sonra yerine döner', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w, b = border(c), at = (d, s = 0) => [b.mx + b.nx * d - b.ny * s, b.my + b.ny * d + b.nx * s];
    const zone = (o) => zoneAtLogical(c.continent, o.wx, o.wy);
    c.zoneOwners[b.a] = 'pA'; c.zoneOwners[b.b] = 'pB';
    const place = (o, [x, y]) => Object.assign(o, { wx: x, wy: y, anchorWx: x, anchorWy: y, targetWx: x, targetWy: y, zoneId: zoneAtLogical(c.continent, x, y), stance: 'defensive', hp: 1e6, maxHp: 1e6 });
    place(hero, at(-22));
    const o = w.add('pB', 'soldier', 0, 0), pal = w.add('pB', 'soldier', 0, 0);
    for (const [q, s] of [[o, 0], [pal, 22]]) { place(q, at(12, s)); q.assignedZoneId = q.zoneId; }
    const home = [o.wx, o.wy];
    w.possess();
    for (let i = 0; i < 20; i++) w.drive(hero.wx, hero.wy);
    assert.strictEqual(hero.hp, 1e6, 'vurulmadan saldırmaz');

    c._applyUnitDamage(hero, o, 5);
    let over = 0, back = -1;
    for (let i = 0; i < 90; i++) {
      w.drive(hero.wx, hero.wy);
      if (zone(o) === b.a) over++;
      else if (over && back < 0) back = i;
      assert.strictEqual(zone(pal), b.b, 'vurulmayan arkadaşı geçmez');
    }
    assert.ok(hero.hp < 1e6, 'karşılık verdi');
    assert.ok(over > 5 && over < 55, `ötede ${over / 10} sn`);
    assert.ok(back > 0 && zone(o) === b.b && Math.hypot(o.wx - home[0], o.wy - home[1]) < 14 && !o.moveOrder && !o.forceMove, 'yerine döndü');
    assert.strictEqual(o._fpBack, null);

    // Kuşbakışında (komutan yönetilmiyorken) kural değişmez
    w.c.handlePossess('pA', { on: false });
    hero.stance = 'defensive';
    c._applyUnitDamage(hero, o, 5);
    for (let i = 0; i < 40; i++) { c._tick(); assert.strictEqual(zone(o), b.b); }
  } finally { w.done(); }
});

test('sınırı geçerken emir alan asker emrine bakar', () => {
  const w = makeWorld();
  try {
    const { c, hero } = w, b = border(c), at = (d) => [b.mx + b.nx * d, b.my + b.ny * d];
    const o = w.add('pB', 'soldier', ...at(12)), [hx, hy] = at(-24);
    hero.wx = hx; hero.wy = hy; hero.zoneId = b.a; o.assignedZoneId = o.zoneId = b.b; o.stance = 'defensive'; o.hp = o.maxHp = 1e6;
    w.possess();
    w.drive(hx, hy);
    c._applyUnitDamage(hero, o, 5);
    for (let i = 0; i < 8; i++) w.drive(hx, hy);
    assert.ok(o._fpBack);
    const [tx, ty] = at(50);
    c.handleCommandUnits('pB', { unitIds: [o.id], wx: tx, wy: ty, forceMove: true });
    for (let i = 0; i < 60; i++) w.drive(hx, hy);
    assert.ok(!o._fpBack && Math.hypot(o.wx - tx, o.wy - ty) < 25, `emre uydu: ${Math.hypot(o.wx - tx, o.wy - ty).toFixed(0)}`);
  } finally { w.done(); }
});

test('tek başına dalan komutan ortalama 25-45 sn dayanır', () => {
  const live = [];
  for (let s = 0; s < 3; s++) {
    const w = makeWorld();
    try {
      const { c, hero, z } = w;
      hero.hp = hero.maxHp = 540;                         // 1. seviye kale
      const foes = KARMA.map((k, i) => w.add('pB', k, z.cx + 80 + (i % 4) * 14, z.cy + (Math.floor(i / 4) - 1.5) * 13));
      w.possess();
      let t = 0, step = 1, next = 0;
      for (; t < 900 && hero.hp > 0; t++) {
        const o = foes.filter((q) => q.hp > 0).reduce((m, q) => (!m || metre(q, hero) < metre(m, hero) ? q : m), null);
        if (!o) break;
        const dx = o.wx - hero.wx, dy = o.wy - hero.wy, l = Math.hypot(dx, dy) || 1, d = metre(o, hero), b = t % 36 > 25 ? 1 : 0;
        w.drive(hero.wx + (d > 2.4 ? dx / l * 9 : 0), hero.wy + (d > 2.4 ? dy / l * 9 : 0), { fx: dx / l, fy: dy / l, b });
        if (!b && c.elapsed >= next && d < 3.2 && hero.hp > 0) {
          const r = c.handleHeroAttack('pA', { step, heavy: false, x: hero.wx, y: hero.wy, fx: dx / l, fy: dy / l });
          if (r.ok) { step = r.step % 3 + 1; next = c.elapsed + r.cd + 0.12; }
        }
      }
      live.push(t / 10);
    } finally { w.done(); }
  }
  const mean = live.reduce((a, b) => a + b) / live.length;
  console.log(`  dayanma: ${live.join(', ')} sn`);
  assert.ok(mean > 22 && mean < 50, `ortalama ${mean}`);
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
    assert.ok(gap < 4.6, `kurtlar yayıldı: boşluk ${(gap * 57.3).toFixed(0)}°`);      // yarım ay: en az ~100°'lik yay

    for (const o of wolves) c.units.delete(o.id);
    const far = c.continent.zones.find((q) => Math.hypot(q.cx - z.cx, q.cy - z.cy) > 500);
    for (let i = 0; i < 8; i++) w.add(i & 1 ? 'pA' : 'pB', 'soldier', far.cx + i * 9, far.cy);
    w.drive(z.cx, z.cy);
    before = snap();
    FpCrowd.tick(c, 0.1);
    assert.strictEqual(snap(), before, 'uzak savaşa dokunmaz');
  } finally { w.done(); }
});

test('maliyet: 60 kişilik kalabalıkta tik başına 0,4 ms altında', () => {
  const w = makeWorld();
  try {
    for (let i = 0; i < 60; i++) w.add(i % 3 ? 'pB' : 'pA', 'soldier', w.z.cx + Math.cos(i) * (25 + i), w.z.cy + Math.sin(i) * (25 + i), { hp: 1e6, maxHp: 1e6 });
    w.possess();
    for (let i = 0; i < 30; i++) w.drive(w.z.cx, w.z.cy);
    const t0 = performance.now();
    for (let i = 0; i < 400; i++) FpCrowd.tick(w.c, 0.1);
    const ms = (performance.now() - t0) / 400;
    console.log(`  60 birim: ${ms.toFixed(3)} ms/tik`);
    assert.ok(ms < 0.4, `${ms} ms`);
  } finally { w.done(); }
});
