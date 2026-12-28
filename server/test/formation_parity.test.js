// Ekrandaki formasyon önizlemesi sunucunun dizdiği yuvalarla aynı olmalı.
// node --test server/test/formation_parity.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { computeTacticalSlots, computeMarchSlots } = require('../blitz');

test('önizleme ile sunucu yuvaları birebir aynı', async () => {
  const C = await import(pathToFileURL(path.join(__dirname, '../../client/js/tactics.js')).href);
  const kinds = ['soldier', 'paladin', 'archer', 'knight', 'commander'];
  let n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const units = [];
    for (let i = 0; i < 1 + (seed * 7) % 45; i++) units.push({ id: 100 + ((i * 37 + seed) % 211), kind: kinds[(i * i + seed * i + (i >> 1)) % (i === 3 ? 5 : 4)] });
    const uniq = [...new Map(units.map((u) => [u.id, u])).values()];
    const a = seed * 0.7, tight = seed % 2 === 0;
    const s = computeTacticalSlots(uniq, 10, 20, Math.cos(a), Math.sin(a), { tight });
    const c = C.computeTacticalSlots(uniq, 50, 100, Math.cos(a), Math.sin(a), { tight, scale: 5 });
    assert.strictEqual(c.length, s.size);
    for (const o of c) {
      const w = s.get(o.id);
      assert.ok(Math.abs(o.wx - w.wx * 5) < 1e-6 && Math.abs(o.wy - w.wy * 5) < 1e-6 && o.role === w.role, `seed ${seed} birim ${o.id}`);
      n++;
    }
  }
  assert.ok(n > 500);
});

test('yürüyüş önizlemesi ile sunucunun yuvaları aynı', async () => {
  const C = await import(pathToFileURL(path.join(__dirname, '../../client/js/tactics.js')).href);
  for (let seed = 1; seed <= 40; seed++) {
    const units = [];
    for (let i = 0; i < 1 + (seed * 11) % 150; i++) units.push({ id: 100 + i * 3 + seed, kind: 'soldier', wx: 400 + ((i * 37 + seed * 5) % 211), wy: 300 + ((i * 53 + seed) % 173) + (i % 17 === 5 ? 900 : 0) });
    const s = computeMarchSlots(units, 1000, 700);
    const c = C.computeMarchSlots(units.map((u) => ({ id: u.id, kind: u.kind, curX: u.wx * 5, curY: u.wy * 5 })), 5000, 3500, 1, 0.4, { scale: 5 });
    assert.strictEqual(c.length, s.size);
    for (const o of c) { const w = s.get(o.id); assert.ok(Math.abs(o.wx - w.wx * 5) < 1e-6 && Math.abs(o.wy - w.wy * 5) < 1e-6, `seed ${seed} birim ${o.id}`); }
  }
});
