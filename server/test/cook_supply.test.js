// Aşçı Kampı: seviye başına 12 asker doyurur; 10 × Sv.1 = 5 × Sv.2 = 2 × Sv.5 = 120 asker.
// node --test server/test/cook_supply.test.js
const test = require('node:test');
const assert = require('node:assert');
const { ECONOMY_CONFIG, computeHearthCap, computeResourceRates, getStructureUpgradeSpec } = require('../economy_config');

const KINDS = ['soldier', 'archer', 'knight', 'paladin'];
/** n aşçı (Sv.lv) ikişer ikişer sahipli bölgelere; kale seviyesi castle */
const realm = (n, lv, castle) => ({ id: 'p', castleLvl: castle, structures: Array.from({ length: n }, (_, i) => ({ code: 14, level: lv, hp: 500, zoneId: i >> 1 })) });
const land = { zones: Array.from({ length: 20 }, () => ({ biome: 'plains' })) }, owners = Array(20).fill('p');
const army = (n) => Array.from({ length: n }, (_, i) => ({ kind: KINDS[i % 4] }));

test('120 askere 10 aşçı yeter; seviye arttıkça bina sayısı aynı oranda azalır', () => {
  const H = ECONOMY_CONFIG.ECON_BUILDINGS.cookHearth, R = ECONOMY_CONFIG.ECON_BUILDINGS.rates[14];
  for (let lv = 1; lv <= 5; lv++) { assert.strictEqual(H[lv], 12 * lv); assert.ok(Math.abs(R[lv] - R[1] * lv) < 1e-9); }
  for (const [n, lv, castle, size] of [[10, 1, 1, 120], [5, 2, 1, 120], [4, 3, 2, 144], [3, 4, 3, 144], [2, 5, 4, 120], [12, 1, 2, 150], [3, 5, 4, 180]]) {
    const p = realm(n, lv, castle);
    assert.ok(computeHearthCap(p, owners).hearthCap >= size, `${n} × Sv.${lv} ocak ${size} askere yetmeli`);
    for (const season of ['spring', 'summer', 'autumn', 'winter']) {
      const r = computeResourceRates(p, land, season, army(size), owners);
      assert.ok(r.food > 0, `${n} × Sv.${lv}, ${size} asker, ${season}: net yemek ${r.food.toFixed(1)}`);
    }
  }
});

test('ocak sınırı yine vardır: aşçısız ya da az aşçılı büyük ordu kışı çıkaramaz', () => {
  assert.ok(computeHearthCap(realm(0, 1, 5), owners).hearthCap < 20);
  assert.ok(computeHearthCap(realm(6, 1, 3), owners).hearthCap < 120);
  assert.strictEqual(getStructureUpgradeSpec({ code: 14, level: 1 }, 1).gainText, '12→24 asker');
});
