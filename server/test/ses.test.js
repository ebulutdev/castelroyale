// Ses ayarları (client/js/sfx.js): düzeyler sınırlanır, saklanır, müziği sıfıra çekmek müziği kapatır.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const yol = pathToFileURL(path.join(__dirname, '../../client/js/sfx.js')).href;
function depo(ilk = {}) {
  const m = new Map(Object.entries(ilk));
  globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
  return m;
}

test('ses düzeyleri saklanır ve sınırlanır', async () => {
  const m = depo(), S = await import(`${yol}?a`);
  assert.deepStrictEqual(S.sesAyari(), { acik: true, genel: 1, muzik: 1, efekt: 1 }, 'ilk hâli oyunun kendi dengesi');
  S.setVolume('efekt', 0.4); S.setVolume('genel', 7); S.setVolume('yok', 0.2); S.setVolume('genel', 'x');
  assert.deepStrictEqual(JSON.parse(m.get('ki_ses')), { genel: 1, muzik: 1, efekt: 0.4 });
  S.setVolume('muzik', 0);
  assert.strictEqual(m.get('ki_music_off'), '1');
  S.setVolume('muzik', 0.5);
  assert.strictEqual(m.get('ki_music_off'), '0');
  S.setMuted(true);
  assert.deepStrictEqual(S.sesAyari(), { acik: false, genel: 1, muzik: 0.5, efekt: 0.4 });
});

test('saklanan ayar sonraki açılışta geri gelir, bozuk kayıt sesi bozmaz', async () => {
  depo({ ki_ses: '{"genel":0.3,"efekt":9,"muzik":"a"}', ki_audio_muted: '1' });
  assert.deepStrictEqual((await import(`${yol}?b`)).sesAyari(), { acik: false, genel: 0.3, muzik: 1, efekt: 1 });
  depo({ ki_ses: '{bozuk' });
  assert.deepStrictEqual((await import(`${yol}?c`)).sesAyari(), { acik: true, genel: 1, muzik: 1, efekt: 1 });
});
