// Otomatik sur kapısı (server/auto_gate.js): node --test server/test/kapi.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager, isoToLogical, worldToIso, zoneAtLogical } = require('../blitz');

const R = 4;   // halkanın yarı eni (hücre)

function kur() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer); c.status = 'running';
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1);
  for (const u of [...c.units.values()]) if (u.kind !== 'commander') c.units.delete(u.id);
  // En açık tarafsız bölge: halkanın çevresi engelsiz
  let best = null;
  for (const z of c.continent.zones) {
    if (z.isSpawn || c.zoneOwners[z.id]) continue;
    const g = worldToIso(z.cx * 5, z.cy * 5);
    let n = 0;
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
      const l = isoToLogical(g.gx + i, g.gy + j);
      if (!c.nav.isTerrainBlocked(l.lx, l.ly, false) && zoneAtLogical(c.continent, l.lx, l.ly) === z.id) n++;
    }
    if (!best || n > best.n) best = { z, g, n };
  }
  const { z, g } = best;
  for (const d of c.wolfDens) if (d.zoneId === z.id) { d.destroyed = true; d.denWx = d.denWy = 60; }
  c.zoneOwners[z.id] = A.id;
  const w = {
    c, A, B, z, g, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); },
    add(code, i, j) {
      const st = { id: c.nextStructId++, zoneId: z.id, gx: g.gx + i, gy: g.gy + j, code, kind: 'x', level: 1, hp: 500, maxHp: 500, _atkTimer: 1e9, healAt: 0, gate: 0 };
      A.structures.push(st); c._occupyStruct(st, A.id); c.nav.markDirty(); return st;
    },
    del(st) { A.structures.splice(A.structures.indexOf(st), 1); c._freeStruct(st); c.nav.markDirty(); },
    halka(kod, r = R) { const S = []; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) S.push(w.add(kod[S.length % kod.length], i, j)); return S; },
    at(i, j) { const l = isoToLogical(g.gx + i, g.gy + j); return { wx: l.lx, wy: l.ly }; },
    icerde(u) { const k = worldToIso(u.wx * 5, u.wy * 5); return Math.max(Math.abs(k.gx - g.gx), Math.abs(k.gy - g.gy)) < R; },
    /** Takım, yapı kırmadan dışarıdan halkanın ortasına yürüyebiliyor mu? */
    acik(p) {
      c._tick();
      const nav = c.nav, cost = nav._costGrid(nav._teamIdx(p.teamId), false, false, false), s = w.at(R + 5, 0), t = w.at(0, 0);
      const q = [nav.toCell(s.wx, s.wy).idx], end = nav.toCell(t.wx, t.wy).idx, seen = new Set(q);
      for (let h = 0; h < q.length; h++) { if (q[h] === end) return true; for (const d of [1, -1, nav.cols, -nav.cols]) { const j = q[h] + d; if (!seen.has(j) && cost[j] > 0) { seen.add(j); q.push(j); } } }
      return false;
    },
    asker(p, at, n = 4) {
      return Array.from({ length: n }, (_, i) => { const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'soldier', wx: at.wx + (i % 2) * 6, wy: at.wy + (i >> 1) * 6, squad: 1 }); u.hp = u.maxHp = 1e6; return u; });
    },
    kos(sec, f) { const end = c.elapsed + sec; while (c.elapsed < end) { c._tick(); if (f()) return true; } return false; },
  };
  return w;
}
const kapilar = (w) => w.A.structures.filter((s) => s.gate & 1);

for (const [ad, kod] of [['duvar', [2]], ['kule', [3]], ['karışık', [1, 3, 2, 6]]]) {
  test(`${ad} halkası kapalıysa kapı olur: sahibi çıkar, düşman yapı yıkmadan giremez`, () => {
    const w = kur(), S = w.halka(kod);
    assert.ok(!w.acik(w.B), 'düşmana kapalı');
    assert.ok(kapilar(w).length >= 1, 'kapı var');
    assert.ok(w.acik(w.A), 'sahibine açık');

    const us = w.asker(w.A, w.at(0, 0)), hedef = w.at(-R - 5, 0);
    w.c.handleCommandUnits('pA', { unitIds: us.map((u) => u.id), ...hedef });
    assert.ok(w.kos(20, () => us.every((u) => !w.icerde(u))), 'kendi askeri dışarı çıktı');
    for (const u of us) w.c.units.delete(u.id);

    const n = w.A.structures.length, them = w.asker(w.B, w.at(R + 5, 0), 6);
    w.c.handleCommandUnits('pB', { unitIds: them.map((u) => u.id), ...w.at(0, 0) });
    let kacak = false;
    assert.ok(w.kos(40, () => { const yikildi = w.A.structures.length < n; if (!yikildi && them.some(w.icerde)) kacak = true; return yikildi || kacak; }), 'düşman bir yapıyı yıktı');
    assert.ok(!kacak, 'yıkmadan giren yok');
    assert.ok(w.acik(w.B), 'yıkılan yerden yol açıldı');
    assert.strictEqual(kapilar(w).length, 0, 'yol açılınca kapıya gerek kalmaz');
    assert.ok(S.length > 0);
    w.done();
  });
}

test('köşe dışındaki her savunma yıkılınca düşmana yol açılır', () => {
  const w = kur(), S = w.halka([2, 3]);
  for (const st of S) {
    if (Math.abs(st.gx - w.g.gx) === R && Math.abs(st.gy - w.g.gy) === R) continue;
    st.hp = 0; w.c.nav.markDirty();
    w.c.nav.syncStructures(w.c.players, w.c.wolfDens, (s) => isoToLogical(s.gx + (s.code > 6 && s.code !== 99 ? 0.5 : 0), s.gy + (s.code > 6 && s.code !== 99 ? 0.5 : 0)), (k) => (k === 99 ? 23 : k > 6 ? 15.5 : 9.5));
    const nav = w.c.nav, cost = nav._costGrid(nav._teamIdx(w.B.teamId), false, false, false), s = w.at(R + 5, 0), t = w.at(0, 0);
    const q = [nav.toCell(s.wx, s.wy).idx], end = nav.toCell(t.wx, t.wy).idx, seen = new Set(q);
    for (let h = 0; h < q.length && !seen.has(end); h++) for (const d of [1, -1, nav.cols, -nav.cols]) { const j = q[h] + d; if (!seen.has(j) && cost[j] > 0) { seen.add(j); q.push(j); } }
    assert.ok(seen.has(end), `${st.code}@${st.gx - w.g.gx},${st.gy - w.g.gy}`);
    st.hp = 500;
  }
  w.done();
});

test('oyuncu geçit bıraktıysa kapı oluşmaz; geçit kapanınca oluşur, yeri sonra değişmez', () => {
  const w = kur(), S = w.halka([2]), bos = S.find((s) => s.gx === w.g.gx + R && s.gy === w.g.gy);
  w.del(bos); w.c._tick();
  assert.strictEqual(kapilar(w).length, 0);
  assert.ok(w.acik(w.B), 'tek hücrelik geçit herkese açık');
  w.add(2, R, 0); w.c._tick();
  const ilk = kapilar(w).map((s) => s.id).sort();
  assert.ok(ilk.length >= 1);
  w.add(3, 0, 0); w.c._tick();
  assert.deepStrictEqual(kapilar(w).map((s) => s.id).sort(), ilk, 'başka yapı kurulunca kapı yer değiştirmez');
  w.done();
});

test('iki katlı surda tek katı yıkmak yetmez, sahibi iki kattan da geçer', () => {
  const w = kur(), ic = w.halka([2]), dis = w.halka([2], R + 1);
  assert.ok(w.acik(w.A) && !w.acik(w.B));
  w.del(dis.find((s) => s.gx === w.g.gx + R + 1 && s.gy === w.g.gy));
  assert.ok(!w.acik(w.B), 'iç kat hâlâ kapalı');
  assert.ok(w.acik(w.A));
  w.del(ic.find((s) => s.gx === w.g.gx + R && s.gy === w.g.gy));
  assert.ok(w.acik(w.B), 'iki kat da yıkılınca açık');
  w.done();
});

test('komutan gözü: kendi kapı kulesinden geçilir, düşmanınkinden geçilmez', () => {
  for (const [p, gecer] of [['pA', true], ['pB', false]]) {
    const w = kur(); w.halka([3]); w.c._tick();
    const k = kapilar(w)[0], i = k.gx - w.g.gx, j = k.gy - w.g.gy, X = Math.abs(i) === R;
    const dis = w.at(X ? i + Math.sign(i) * 3 : i, X ? j : j + Math.sign(j) * 3), ic = w.at(X ? i - Math.sign(i) * 3 : i, X ? j : j - Math.sign(j) * 3);
    const h = [...w.c.units.values()].find((u) => u.ownerId === p && u.kind === 'commander');
    h.hp = h.maxHp = 1e6; h.wx = dis.wx; h.wy = dis.wy; h.zoneId = w.z.id;
    w.c._tick();
    const r = w.c.handlePossess(p, { on: true });
    assert.ok(r.ok && h.ctl, JSON.stringify(r));
    let n = 0;
    const girdi = w.kos(6, () => { const d = Math.hypot(ic.wx - h.wx, ic.wy - h.wy) || 1; w.c.handleHeroInput(p, { n: ++n, x: ic.wx, y: ic.wy, fx: (ic.wx - h.wx) / d, fy: (ic.wy - h.wy) / d, r: 0, b: 0 }); return w.icerde(h); });
    assert.strictEqual(girdi, gecer, p);
    w.done();
  }
});

test('hatta yan yana iki kapı oluşmaz; her kapıdan asker geçer', () => {
  for (const [kod, r] of [[[3], 6], [[5], 7], [[2], 7]]) {
    const w = kur(); w.halka(kod, r); w.c._tick();
    const G = kapilar(w);
    for (const a of G) for (const b of G) assert.ok(a === b || Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy) > 1, `${kod} r=${r}: ${a.gx - w.g.gx},${a.gy - w.g.gy} yanında ikinci kapı`);
    for (const g of G) {
      const i = g.gx - w.g.gx, j = g.gy - w.g.gy, ex = Math.abs(i) === r ? Math.sign(i) : 0, ey = ex ? 0 : Math.sign(j);
      const dis = w.at(i + ex * 2.5, j + ey * 2.5);
      if (w.c.nav.isTerrainBlocked(dis.wx, dis.wy, false)) continue;
      const [u] = w.asker(w.A, w.at(i - ex * 2, j - ey * 2), 1);
      w.c.handleCommandUnits('pA', { unitIds: [u.id], ...dis, forceMove: true });
      assert.ok(w.kos(9, () => { const k = worldToIso(u.wx * 5, u.wy * 5); return Math.max(Math.abs(k.gx - w.g.gx), Math.abs(k.gy - w.g.gy)) > r; }), `${kod} r=${r}: ${i},${j} kapısından çıkamadı`);
      w.c.units.delete(u.id);
    }
    w.done();
  }
});
