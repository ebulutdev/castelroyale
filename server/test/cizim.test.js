// Kuşbakışı çizimi (client/js/scene/gpu.js): bütünüyle ekran dışında kalan resim çizilmez, ucu görünen çizilir.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('yalnız bütünüyle ekran dışında kalan resim elenir', async () => {
  const { disarda } = await import(pathToFileURL(path.join(__dirname, '../../client/js/scene/gpu.js')));
  // 100 × 200'lük resim, dayanak noktası alt orta; ekran (0, 0)-(1000, 500)
  const bak = (ek) => disarda({ type: 'Image', _rotation: 0, scrollFactorX: 1, scrollFactorY: 1, _alpha: 1, _scaleX: 1, _scaleY: 1, _displayOriginX: 50, _displayOriginY: 200, x: 500, y: 300, frame: { data: { sourceSize: { w: 100, h: 200 } } }, ...ek }, 0, 0, 1000, 500);
  assert.strictEqual(bak({}), false);
  assert.strictEqual(bak({ x: -49 }), false, 'sağ ucu ekranda');
  assert.strictEqual(bak({ x: -51 }), true);
  assert.strictEqual(bak({ y: 699 }), false, 'tepesi ekranda: ayağı aşağıda kalan kule çizilir');
  assert.strictEqual(bak({ y: 701 }), true);
  assert.strictEqual(bak({ x: 1040, _scaleX: 0.5 }), true, 'ölçek hesaba katılır');
  assert.strictEqual(bak({ y: 701, _rotation: Math.PI }), false, 'dönük resim ekrana uzanabilir');
  assert.strictEqual(bak({ x: 5000, _rotation: 1 }), true);
  assert.strictEqual(bak({ x: 5000, scrollFactorX: 0 }), false, 'ekrana sabit resim elenmez');
  assert.strictEqual(bak({ x: 5000, type: 'Graphics' }), false);
});
