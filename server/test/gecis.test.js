// Komutan gözünde geçişler: görünmez duvar yok, sunucunun açık saydığı dar boğaz gözde de açık.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const KOK = path.join(__dirname, '../..'), url = (y) => pathToFileURL(path.join(KOK, y)).href;

test('kaya çarpışması parçanın dışına taşmaz (sivri uçtan uzayan görünmez duvar)', async () => {
  const eski = globalThis.fetch;
  globalThis.self ??= globalThis;
  globalThis.location ??= { href: 'http://yerel/' };
  globalThis.fetch = async (u) => { const b = fs.readFileSync(new URL(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  try {
    const { build } = await import(url('client/js/fp/motion_data.js'));
    const { rocks, edges } = await build({ map: url('client/assets/fp/map_m2.kfp'), doga: url('client/assets/fp/doga_set.kfp') });
    assert.ok(rocks.length > 600);
    for (let i = 0; i < rocks.length; i += 6) {
      const [x, z, r, , e0, n] = rocks.subarray(i, i + 6);
      for (let k = 0; k < 48; k++) {                       // en uzak köşenin 0,6 m ötesinde her yön açık olmalı
        const a = (k / 48) * Math.PI * 2, px = x + Math.cos(a) * (r + 0.6), pz = z + Math.sin(a) * (r + 0.6);
        let d = -1e9;
        for (let e = e0 * 3; e < (e0 + n) * 3; e += 3) d = Math.max(d, edges[e] * px + edges[e + 1] * pz - edges[e + 2]);
        assert.ok(d > 0.34, `kaya ${i / 6} (${x.toFixed(1)}, ${z.toFixed(1)}) ${k}. yönde ${d.toFixed(2)}`);
      }
    }
  } finally { globalThis.fetch = eski; }
});

test('dar boğazda gövde payı yolu kapatmaz; geniş alanda duvar payı değişmez', async () => {
  const { signedField } = await import(url('client/js/fp/ground_data.js'));
  const C = 40, R = 40, S = 0.36, blok = new Uint8Array(C * R), orta = 18;
  for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) if (y >= 18 && y <= 22 && x !== orta && x !== orta + 1) blok[y * C + x] = 1;      // iki noktalık (~0,7 m) aralık
  const kapali = signedField(blok, C, R, S, S), acik = signedField(blok, C, R, S, S, true);
  for (let y = 14; y <= 26; y++) {
    assert.ok(Math.max(acik[y * C + orta], acik[y * C + orta + 1]) >= 0.42, `satır ${y} geçilmeli`);
    assert.ok(acik[y * C + 5] <= kapali[y * C + 5] + 1e-6, 'boğazdan uzakta değişiklik yok');
  }
  assert.ok(Math.max(kapali[20 * C + orta], kapali[20 * C + orta + 1]) < 0.42, 'boğaz payı olmadan kapalıydı');
  for (let i = 0; i < blok.length; i++) if (blok[i]) assert.ok(acik[i] < 0.42, 'duvarın içi hep kapalı');
});
