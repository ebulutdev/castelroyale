#!/usr/bin/env node
// Blender kıta render'ı için geometri dosyası üretir (art/world/continent.py bunu okur).
//
//   node scripts/dump_continent_geo.js --players 6        → art/_tmp/continent_geo_m6.json
//   node scripts/dump_continent_geo.js --players 8        → art/_tmp/continent_geo_m8_check.json (yalnız kontrol)
//
// 8 kişilik haritanın kendi dosyası (art/_tmp/continent_geo.json) mevcut render'ların kaynağıdır;
// bu script onun üzerine YAZMAZ, yalnız birebir aynı olduğunu doğrular.
const fs = require('fs');
const path = require('path');
const { generateContinent, getLayout } = require('../server/worldgen');

const hi = process.argv.indexOf('--map');
if (hi >= 0) {                                    // havuzdaki çeşit: node scripts/dump_continent_geo.js --map m6b
  const m = require('../server/map_pool.json').find((x) => x.id === process.argv[hi + 1]);
  if (!m) { console.error(`map_pool.json içinde yok: ${process.argv[hi + 1]}`); process.exit(1); }
  const dir = path.join(__dirname, '..', 'art', '_tmp');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `continent_geo_${m.id}.json`), JSON.stringify(generateContinent(m.seed, m.players, { mapId: m.id, stil: m.stil })));
  console.log(`${m.id}: seed ${m.seed}, stil ${m.stil}`);
  process.exit(0);
}
const i = process.argv.indexOf('--players');
const players = Number(i >= 0 ? process.argv[i + 1] : 6);
const L = getLayout(players);
if (L.players !== players) {
  console.error(`desteklenmeyen oyuncu sayısı: ${players}`);
  process.exit(1);
}
const outDir = path.join(__dirname, '..', 'art', '_tmp');
fs.mkdirSync(outDir, { recursive: true });
const geo = generateContinent(L.seed, players);

if (players === 8) {
  const ref = path.join(outDir, 'continent_geo.json');
  const { players: _p, mapId: _m, ...legacy } = geo;
  if (fs.existsSync(ref)) {
    const same = fs.readFileSync(ref, 'utf8').trim() === JSON.stringify(legacy).trim()
      || JSON.stringify(JSON.parse(fs.readFileSync(ref, 'utf8'))) === JSON.stringify(legacy);
    console.log(same ? 'm8: continent_geo.json birebir aynı ✓' : 'm8: continent_geo.json FARKLI ✗');
    process.exit(same ? 0 : 1);
  }
  console.log('m8: art/_tmp/continent_geo.json yok; 8 kişilik dosyaya dokunulmadı');
  process.exit(0);
}

const out = path.join(outDir, `continent_geo_${L.mapId}.json`);
fs.writeFileSync(out, JSON.stringify(geo));
console.log(`${L.mapId}: seed ${geo.seed}, ${geo.zones.length} bölge, ${geo.worldW}×${geo.worldH} → ${out}`);
