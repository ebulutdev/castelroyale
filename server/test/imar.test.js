// Bölgenin imar kademesi (client/js/imar.js): yolların, çimin ve bina çevresinin baktığı tek sayı.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const yukle = () => import(pathToFileURL(path.join(__dirname, '../../client/js/imar.js')));
const y = (code, level, zoneId = 1, ownerId = 'a') => ({ code, level, zoneId, ownerId });

test('imar: merkez ve öteki binalar yükseldikçe kademe artar', async () => {
  const { imarHesapla } = await yukle();
  const bak = (S, puan, kademe) => { const z = imarHesapla(S).get(1); assert.strictEqual(+z.puan.toFixed(2), puan); assert.strictEqual(z.kademe, kademe); };
  bak([y(99, 1), y(15, 1)], 0.13, 1);
  bak([y(17, 3), y(11, 2), y(12, 3)], 0.45, 3);
  bak([y(17, 4), y(11, 4), y(13, 4)], 0.65, 4);
  bak([y(99, 5), y(11, 5), y(12, 5), y(14, 5)], 1, 5);
  let once = 0;
  for (let lv = 1; lv <= 5; lv++) { const p = imarHesapla([y(17, lv), y(11, lv), y(12, lv)]).get(1).puan; assert.ok(p > once); once = p; }
});

test('imar: sınır değerleri', async () => {
  const { imarHesapla, kademe, seviye, yolKademe } = await yukle();
  assert.strictEqual(imarHesapla([]).size, 0);
  assert.strictEqual(imarHesapla([y(1, 1), y(2, 1)]).size, 0, 'yalnız suru olan bölge gelişmiş sayılmaz');
  assert.strictEqual(imarHesapla([{ code: 11, level: 3, ownerId: 'a' }]).size, 0, 'bölgesi bilinmeyen yapı sayılmaz');
  assert.deepStrictEqual([kademe(-1), kademe(0), kademe(1), kademe(9)], [1, 1, 5, 5]);
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6].map((c) => seviye({ code: c })), [0, 0, 2, 3, 4, 4]);
  assert.deepStrictEqual([seviye({ code: 11 }), seviye({ code: 17, level: 9 }), seviye({ code: 99, level: 5 })], [1, 5, 5]);
  assert.deepStrictEqual([yolKademe(y(99, 1), y(11, 1)), yolKademe(y(99, 5), y(11, 1)), yolKademe(y(17, 5), y(11, 5)), yolKademe(y(1), y(2))], [1, 3, 5, 1]);
  // Kule yağmuru bölgeyi tek başına son kademeye çıkaramaz; bölgeler birbirine karışmaz
  const Z = imarHesapla([...Array.from({ length: 80 }, () => y(6)), y(17, 2, 2, 'b')]);
  assert.ok(Z.get(1).kademe < 4);
  assert.strictEqual(Z.get(2).ownerId, 'b');
});
