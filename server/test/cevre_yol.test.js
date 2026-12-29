// Binalar arası yollar (client/js/cevre.js): yeni bina, yıkım, seviye ya da bölge devri başka bir yolu kıpırdatmaz.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const yukle = () => import(pathToFileURL(path.join(__dirname, '../../client/js/cevre.js')));

const KAMP = [11, 12, 13, 14, 15, 16, 17], KULE = [3, 4, 5, 6], acik = () => false;
const rastgele = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const yer = (e) => `${e.gx.toFixed(3)},${e.gy.toFixed(3)}`;
const en = (b) => (b.code === 99 ? [-1, 1] : b.code >= 11 ? [0, 1] : [0, 0]);
const ustunde = (e, b) => { const [p, q] = en(b), x = Math.round(e.gx) - b.gx, y = Math.round(e.gy) - b.gy; return x >= p && x <= q && y >= p && y <= q; };

/** Yol parçaları: yer → parça. Kale kapısının taşı ve tek yapının kendi zemini girmez */
function yollar(yerlesim, S, engel = acik, bellek = null) {
  const kapi = new Set(S.filter((s) => s.code === 99).flatMap((s) => [2, 3].map((y) => yer({ gx: s.gx, gy: s.gy + y - 0.1 }))));
  return new Map(yerlesim(S, engel, [], null, [], null, bellek).filter((e) => e.ad.startsWith('y_y') && !kapi.has(yer(e))).map((e) => [yer(e), e]));
}
/** İki komşu bölge (1 kale, 2 karakol), n yeni yapı */
function kur(r, n) {
  const S = [{ id: 1, code: 99, gx: 0, gy: 0, ownerId: 'a', zoneId: 1, level: 1 }, { id: 2, code: 17, gx: 19, gy: 0, ownerId: 'b', zoneId: 2, level: 1 }];
  for (let i = 0; i < n; i++) {
    const z = 1 + (i & 1); let x, y, t = 0;
    do { x = Math.round((r() - 0.5) * 16) + (z === 1 ? 0 : 19); y = Math.round((r() - 0.5) * 16); } while (S.some((b) => Math.hypot(b.gx - x, b.gy - y) < 3) && ++t < 60);
    S.push({ id: i + 3, code: r() < 0.6 ? KAMP[(r() * 7) | 0] : KULE[(r() * 4) | 0], gx: x, gy: y, ownerId: z === 1 ? 'a' : 'b', zoneId: z, level: 1 + ((r() * 5) | 0) });
  }
  return S;
}

test('yol: yeni bina eski yolu silmez, yalnız altında kalan parça kalkar', async () => {
  const { yerlesim } = await yukle(), r = rastgele(7); let eklenen = 0;
  for (let m = 0; m < 300; m++) {
    const S = kur(r, 10); let P = yollar(yerlesim, S.slice(0, 2));
    for (let n = 3; n <= S.length; n++) {
      const Q = yollar(yerlesim, S.slice(0, n)), b = S[n - 1];
      for (const [k, e] of P) if (!Q.has(k)) assert.ok(ustunde(e, b), `maç ${m}, ${n}. yapı eski yolu sildi`);
      if (Q.size > P.size) eklenen++;
      P = Q;
    }
  }
  assert.ok(eklenen > 2000, `yeni yapıların çoğu yola bağlanmalı (${eklenen}/3000)`);
});

test('yol: bölge el değiştirince iç yollar yerinde kalır; yarım devir de bozmaz', async () => {
  const { yerlesim } = await yukle(), r = rastgele(11);
  for (let m = 0; m < 200; m++) {
    const S = kur(r, 10), P = yollar(yerlesim, S);
    const tam = yollar(yerlesim, S.map((s) => ({ ...s, ownerId: 'a' }))), yarim = yollar(yerlesim, S.map((s) => (s.zoneId === 2 && s.id % 3 ? { ...s, ownerId: 'a' } : s)));
    for (const k of P.keys()) { assert.ok(tam.has(k), 'tam devir'); assert.ok(yarim.has(k), 'yarım devir'); }
  }
});

test('yol: yıkım yalnız yıkılan binaya bağlı yolları değiştirir', async () => {
  const { yerlesim } = await yukle(), r = rastgele(23); let kopan = 0;
  // Bellekteki her kayıt bir yoldur: "yol:<eski id>:x:y:<yeni id>:x:y"
  const baglar = (S) => { const B = new Map(); yollar(yerlesim, S, acik, B); return new Map([...B].filter(([k]) => k.startsWith('yol:'))); };
  for (let m = 0; m < 200; m++) {
    const S = kur(r, 9), D = S[2 + ((r() * 9) | 0)], P = baglar(S), Q = baglar(S.filter((s) => s !== D));
    for (const [k, L] of P) {
      const u = k.split(':');
      if (u[1] === String(D.id) || u[4] === String(D.id)) { kopan++; assert.ok(!Q.has(k)); } else assert.deepStrictEqual(Q.get(k), L, `yıkılan ${D.id}, bozulan ${k}`);
    }
  }
  assert.ok(kopan > 200);
});

test('yol: seviye artınca parçanın yeri değil, kademesi değişir', async () => {
  const { yerlesim, parcaAdi } = await yukle(), S = kur(rastgele(5), 8);
  const P = yollar(yerlesim, S.map((s) => ({ ...s, level: 1 }))), Q = yollar(yerlesim, S.map((s) => ({ ...s, level: 5 })));
  assert.deepStrictEqual([...P.keys()], [...Q.keys()]);
  let artan = 0;
  for (const [k, e] of P) { const y = Q.get(k); assert.ok(y.k >= e.k); if (y.k > e.k) { artan++; assert.notStrictEqual(y.ad, e.ad); } }
  assert.ok(artan > 0);
  // Resmi inmemiş kademe eski parçayla çizilir
  for (const e of P.values()) { assert.match(parcaAdi(e, {}), /^y_(a|b|c|tas|tas2)$/); assert.strictEqual(parcaAdi(e, { [e.ad]: 1 }), e.ad); }
});

test('yol: göl araya girince çevresinden dolanır, kapalı vadide çıkmaz, arama sınırlıdır', async () => {
  const { yerlesim } = await yukle();
  const S = [{ id: 1, code: 17, gx: 0, gy: 0, ownerId: 'a', zoneId: 1, level: 3 }, { id: 2, code: 11, gx: 14, gy: 0, ownerId: 'a', zoneId: 1, level: 3 }];
  const gol = (x, y) => Math.hypot(x - 7.5, y - 0.5) < 4.2, P = [...yollar(yerlesim, S, gol).values()];
  assert.ok(P.length > 18, `dolanan yol düz yoldan uzundur (${P.length})`);
  for (const e of P) assert.ok(!gol(Math.round(e.gx), Math.round(e.gy)), 'yol suya girdi');
  for (let i = 1; i < P.length; i++) assert.ok(Math.hypot(P[i].gx - P[i - 1].gx, P[i].gy - P[i - 1].gy) < 1.1, 'yolda boşluk var');
  let sorgu = 0;
  const duvar = (x) => { sorgu++; return x >= 6 && x <= 8; };
  assert.strictEqual(yollar(yerlesim, S, duvar).size, 0);
  // En yakın eskiye dağdan varılamıyorsa gidilebilen bir sonrakine bağlanır
  const U = [S[0], { ...S[1], id: 3, gx: 14, gy: 9 }, { ...S[1], id: 5, gx: 3, gy: 9 }], Y = yollar(yerlesim, U, (x) => x >= 9 && x <= 11);
  assert.ok(Y.size > 5 && [...Y.values()].every((e) => e.gx < 9));
  assert.ok(sorgu < 12000, `arama sınırlı kalmalı (${sorgu} sorgu)`);
});

test('yol: bellek sonucu değiştirmez, yıkılanı unutur; başka haritanın belleği karışmaz', async () => {
  const { yerlesim } = await yukle(), S = kur(rastgele(31), 10), gol = (x, y) => Math.hypot(x - 9, y) < 2.5, B = new Map();
  const cikti = (e, b) => JSON.stringify(yerlesim(S, e, [], null, [], null, b));
  const ilk = cikti(gol, B), say = [...B.keys()].filter((k) => k.startsWith('yol:')).length;
  assert.strictEqual(cikti(gol, B), ilk);
  assert.strictEqual(cikti(gol, null), ilk);
  yerlesim(S.slice(0, 5), gol, [], null, [], null, B);
  const kalan = [...B.keys()].filter((k) => k.startsWith('yol:')).length;
  assert.ok(kalan < say && kalan > 0);
  // Yeni maçta aynı id ve yerler, başka arazi: sahne yeni bellek verir (scene/yerlesim.js → _cevreSabit)
  assert.notStrictEqual(cikti(acik, new Map()), ilk);
});

test('çevre: gelişen bölgede bitki artar, yolun ve kapının önü açık kalır', async () => {
  const { yerlesim } = await yukle(), S = kur(rastgele(3), 8), esya = (L) => yerlesim(L, acik, [], null, [], null).filter((e) => e.ownerId !== undefined);
  const az = esya(S.map((s) => ({ ...s, level: 1 }))), cok = esya(S.map((s) => ({ ...s, level: 5 })));
  assert.ok(cok.length > az.length + 8, `${az.length} → ${cok.length}`);
  const yol = new Set([...yollar(yerlesim, S).values()].map((e) => `${Math.round(e.gx)},${Math.round(e.gy)}`));
  for (const e of cok) assert.ok(!yol.has(`${Math.round(e.gx)},${Math.round(e.gy)}`), `${e.ad} yolun üstünde`);
  for (const s of S) assert.ok(cok.filter((e) => e.ad === 'p_fidan' && Math.hypot(e.gx - s.gx, e.gy - s.gy) < 3).length <= S.length);
  for (const e of cok) assert.ok(!(Math.abs(Math.round(e.gx)) < 2 && Math.round(e.gy) >= 2 && Math.round(e.gy) <= 3), 'kale kapısının önü kapalı');
});
