// Doku yükü (client/js): göz dokuları kademeye göre küçülür, kar yalnız haritadaki dokulara işlenir, kapı resmi ilk kapıda iner.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const al = (f) => import(pathToFileURL(path.join(__dirname, '../../client/js', f)));

test('göz dokusu ekran kartı kademesine göre küçülür, küçük doku olduğu gibi kalır', async () => {
  const { dokuKenari } = await al('fp/resim.js');
  assert.deepStrictEqual(['high', 'balanced', 'eco', undefined].map((t) => dokuKenari(4096, t)), [4096, 2048, 1024, 4096]);
  assert.deepStrictEqual(['high', 'balanced', 'eco'].map((t) => dokuKenari(1536, t)), [1536, 1024, 512]);
  assert.deepStrictEqual(['high', 'balanced', 'eco'].map((t) => dokuKenari(512, t)), [512, 512, 512]);
});

test('kar yalnız haritada çizilen dokulara işlenir; sonradan kurulan yapının dokusu arkadan yetişir', async () => {
  const { KarOrtu } = await al('scene/kar.js');
  const doku = () => ({ source: [{ glTexture: { mipW: 64, mipH: 64 } }] }), T = { a: doku(), b: doku(), a_kar: doku(), b_kar: doku() };
  const k = Object.create(KarOrtu.prototype), islenen = [];
  Object.assign(k, {
    s: { sanatHazir: true, _winterFactorVisual: 1, game: { renderer: { gl: { isContextLost: () => false } } }, textures: { exists: (n) => n in T, get: (n) => T[n] }, children: { list: [{ texture: { key: 'a' } }] } },
    adlar: ['a', 'b'], var: new Map(), bit: new Map(), kullanilan: new Set(), bakti: -1e9, durum: 2, i: 0, bekle: 0,
    sur(R, gl, w) { islenen.push(w === T.a.source[0].glTexture ? 'a' : 'b'); },
  });
  for (let i = 0; i < 20; i++) k.adim();
  assert.deepStrictEqual(islenen, ['a']);
  k.s.children.list.push({ texture: { key: 'b' } }); k.bakti = -1e9;
  for (let i = 0; i < 20; i++) k.adim();
  assert.deepStrictEqual(islenen, ['a', 'b']);
});

test('kapı resmi ilk kapıda bir kez istenir; inince kapılı hücreler yeniden kurulur', async () => {
  const { store } = await al('store.js'), S = (await al('scene/structures.js')).default;
  const eski = [store.manifest, global.Phaser], ad = 'b_wood_kapi_gx', var_ = new Set(), istenen = [], isaret = [];
  let bitti = null;
  store.manifest = { sprites: Object.fromEntries(['', '_isik', '_safak'].map((e) => [ad + e, { file: ad + e }])) };
  global.Phaser = { Loader: { LoaderPlugin: class { image(k) { istenen.push(k); } once(_, f) { bitti = f; } start() {} } } };
  try {
    const s = { textures: { exists: (n) => var_.has(n) }, _cellObjs: new Map([['1,1', { sig: '1:blue:x:1:5::k' }], ['2,2', { sig: '1:blue:x:1:6::' }]]), _markCells: (k) => isaret.push(k) };
    assert.strictEqual(S._kapiHazir.call(s, ad), false);
    assert.strictEqual(S._kapiHazir.call(s, ad), false);
    assert.strictEqual(istenen.length, 3);
    var_.add(ad); bitti();
    assert.deepStrictEqual(isaret, ['1,1']);
    assert.strictEqual(S._kapiHazir.call(s, ad), true);
    assert.strictEqual(S._kapiHazir.call(s, 'olmayan'), true, 'resmi olmayan kapı bekletmez');
  } finally { [store.manifest, global.Phaser] = eski; }
});
