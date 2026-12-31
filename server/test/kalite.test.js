// Kalite ölçümü (client/js/perf.js): harita örtülüyken çizilmeyen kareler cihazı güçlü göstermez. node --test server/test/kalite.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('harita örtülüyken ölçüm yeniden başlatılsa da kademe değerlendirilmez', async () => {
  const { PowerManager } = await import(pathToFileURL(path.join(__dirname, '../../client/js/perf.js')));
  const { store } = await import(pathToFileURL(path.join(__dirname, '../../client/js/store.js')));
  const p = Object.create(PowerManager.prototype);
  let yargi = 0;
  Object.assign(p, { _probe: { sum: 0, n: 0 }, _mode: store.mode, _capped: false, choice: 'auto', gpuMs: 0, _judge() { yargi++; } });
  const olc = () => { p._restart(0); let t = performance.now() + 1; for (let i = 0; i < 1200; i++) p._sample((t += 16.7), 16.7, 1); };
  p.askida = true; olc();
  assert.strictEqual(yargi, 0);
  p.askida = false; olc();
  assert.ok(yargi > 0, 'örtü kalkınca ölçüm sürer');
});
