// Haritadaki ağaç, kaya ve köprülerin yerde ve (kuşbakışında) arkalarında örttüğü alan; ölülerin ve asılı adamların yerleri
// → client/assets/fp/bitki_<harita>.json
//   node scripts/bitki.mjs [m2 m3 …]     (önce art/fp/export_map.py, sonra scripts/place_props.js: yerleri onlar yazar)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import havuz from '../server/map_pool.js';

const FP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/assets/fp'), ADIM = 0.5, PAY = 0.3;
const yol = (id, ad) => path.join(havuz.fpKlasoru(id), ad);
const meta = (p) => { const b = fs.readFileSync(p), n = b.readUInt32LE(4); return JSON.parse(b.toString('utf8', 8, 8 + n)); };
const parts = meta(path.join(FP, 'doga_set.kfp')).parts;

for (const id of process.argv.length > 2 ? process.argv.slice(2) : ['m2', 'm3', 'm6', 'm8']) {
  const M = meta(yol(id, `map_${id}.kfp`)), cols = Math.ceil((M.x1 - M.x0) / ADIM), rows = Math.ceil((M.z1 - M.z0) / ADIM), b = new Uint8Array((cols * rows + 7) >> 3);
  // Kameranın eğimi 45°: h boyundaki cisim ekranda arkasındaki h metrelik yeri örter
  const koy = (x, z, r, h) => {
    const i0 = Math.max(0, Math.floor((x - r - PAY - M.x0) / ADIM)), i1 = Math.min(cols - 1, Math.floor((x + r + PAY - M.x0) / ADIM));
    const j0 = Math.max(0, Math.floor((z - r - h - PAY - M.z0) / ADIM)), j1 = Math.min(rows - 1, Math.floor((z + r + PAY - M.z0) / ADIM));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * cols + i; b[k >> 3] |= 1 << (k & 7); }
  };
  for (const [x, z, s] of M.trees) koy(x, z, 0.36 * s, 1.35 * s);
  for (const [ad, x, z, , , sx, sy, sz] of M.kaya) { const p = parts[ad]; if (p) koy(x, z, p.r * Math.max(sx, sz) * 0.8, p.top * sy * 0.8); }
  for (const [ad, x, z] of M.ozel) if (ad.startsWith('kopru')) koy(x, z, 1.6, 0.4);
  const olu = [], R2 = Math.SQRT1_2, yer = (x, z) => [+((x + z) * R2).toFixed(2), +((z - x) * R2).toFixed(2)];
  for (const [ad, x, z, don] of JSON.parse(fs.readFileSync(yol(id, `set_${id}.json`), 'utf8')).items) {
    if (ad === 'kuru_agac') koy(x, z, 0.5, 2.4);
    if (ad === 'kuru_agac' || ad.startsWith('olu_')) olu.push([`${ad === 'kuru_agac' ? 'asili' : ad}_${Math.round(don / 45) % 8}`, ...yer(x, z)]);
    else if (ad === 'devrik_araba' || ad === 'barikat') koy(x, z, 0.9, 0.3);
  }
  const n = b.reduce((t, v) => { while (v) { t += v & 1; v >>= 1; } return t; }, 0);
  fs.writeFileSync(yol(id, `bitki_${id}.json`), JSON.stringify({ x0: M.x0, z0: M.z0, adim: ADIM, cols, rows, b64: Buffer.from(b).toString('base64'), olu }));
  console.log(id, `${cols}×${rows}`, `dolu %${(n / (cols * rows) * 100).toFixed(1)}`);
}
