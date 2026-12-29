// Hava katmanı (client/js/weather_gpu.js): olay bitince tane ekranda kalmaz. En yüksek kalitede 256'dan çok damla yağar;
// görünen tane sayacı taşınca fazlası donup kalıyordu.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function sahne() {
  const resim = () => {
    const r = { x: 0, y: 0, visible: true, alpha: 1, rotation: 0 };
    for (const k of ['setScale', 'setTint', 'setAlpha', 'setPosition', 'setDepth', 'setScrollFactor']) r[k] = () => r;
    r.setVisible = (v) => { r.visible = v; return r; };
    r.add = () => r;
    return r;
  };
  return { scale: { width: 1873, height: 924, on() {}, off() {} }, textures: { exists: () => true }, add: { container: resim, image: resim }, cameras: {} };
}

test('hava: yağmur, kar ve yaprak dinince bütün taneler gizlenir', async () => {
  const { GpuWeatherLayer } = await import(pathToFileURL(path.join(__dirname, '../../client/js/weather_gpu.js')));
  const L = new GpuWeatherLayer(sahne()), acik = (list) => list.filter((s) => s.visible).length;
  const hava = (o) => ({ rain: 0, storm: 0, snow: 0, leaves: 0, pollen: 0, ...o });
  let t = 0;
  const yurut = (cl, sn) => { L.setClimate(cl); for (let i = 0; i < sn * 60; i++) L.update((t += 1000 / 60), 1 / 60); };
  yurut(hava({ rain: 1, snow: 1, storm: 1, leaves: 1 }), 5);
  assert.ok(acik(L.rainSprites) > 255, `sınama 255'ten çok damla ister: ${acik(L.rainSprites)}`);
  yurut(hava({ pollen: 0.7 }), 8);           // yaz: yalnız polen; katman açık kalır
  for (const ad of ['rainSprites', 'splashSprites', 'snowSprites', 'wispSprites', 'leafSprites']) assert.strictEqual(acik(L[ad]), 0, ad);
  assert.ok(acik(L.pollenSprites) > 0);
});
