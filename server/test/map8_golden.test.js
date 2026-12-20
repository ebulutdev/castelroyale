// 8 kişilik harita kilidi: generateContinent(254052) çıktısı (Blender karoları + engel ızgarası bununla üretildi)
// tek bir bayt bile değişmemeli. Hash, katmanlı (2/3/6/8) haritalar eklenmeden ÖNCEKİ koddan alındı.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { generateContinent } = require('../worldgen');

const sha = (o) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');

test('8 kişilik harita (seed 254052) birebir aynı', () => {
  const c = generateContinent(254052);
  const { players, mapId, ...legacy } = c; // yeni eklenen meta alanlar hariç
  assert.strictEqual(sha(legacy), '4f29e784976192deb2c01769e3a30767bbd494b971930caa52bd795ca8322fb0');
  assert.strictEqual(players, 8);
  assert.strictEqual(mapId, 'm8');
});

test('8 kişilik harita açık players=8 ile de aynı', () => {
  const { players, mapId, ...a } = generateContinent(254052, 8);
  assert.strictEqual(sha(a), '4f29e784976192deb2c01769e3a30767bbd494b971930caa52bd795ca8322fb0');
});

test('varsayılan seed (184920) de değişmedi', () => {
  const { players, mapId, ...a } = generateContinent();
  assert.strictEqual(sha(a), 'e5fa418d6213da94350bc8ce0bb5b3503110651332c1729e47ff1c75ee13d897');
});
