#!/usr/bin/env node
// Katmanlı haritalar (2/3/6 kişilik) için adil seed seçici + SVG önizleme.
//
//   node scripts/pick_map_seed.js --players 6 [--from 1 --count 4000] [--top 5] [--svg out_dir]
//   node scripts/pick_map_seed.js --players 6 --seed 1234 --svg out_dir     (tek seed raporu + önizleme)
//
// Doğrulamalar (hepsi geçmeli):
//   - tüm kara bölgeleri kapalı poligon (≥3 köşe), kara poligonları dünya sınırı içinde
//   - her kalenin komşularında forest + yiyecek (fertile/lake_fish) + mine var
//   - hiçbir iki kale doğrudan komşu değil, her kalenin en az 1 orta halka komşusu var
// Adalet puanı (küçük = iyi):
//   - kalelerin merkeze elips-normalize uzaklığı: hypot(dx/RX, dy/RY) → max/min oranı
//   - kale bölgesi alanları max/min oranı
//   - her kalenin en yakın rakip kaleye uzaklığı max/min oranı
const fs = require('fs');
const path = require('path');
const { generateContinent, getLayout } = require('../server/worldgen');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def;
}

const polyArea = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % p.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
};

function evaluate(seed, players, stil = 'klasik') {
  const L = getLayout(players);
  const c = generateContinent(seed, players, { stil });
  const errors = [];
  const byId = c.zones;
  for (const z of byId) {
    if (!z.poly || z.poly.length < 3) errors.push(`bölge ${z.id} açık poligon`);
    for (const [x, y] of z.poly) {
      if (x < 0 || y < 0 || x > c.worldW || y > c.worldH) { errors.push(`bölge ${z.id} dünya dışında`); break; }
    }
  }
  const spawnIds = c.spawnZoneIds;
  const spawnSet = new Set(spawnIds);
  for (const sid of spawnIds) {
    const nbs = byId[sid].neighbors.map((id) => byId[id]);
    if (!nbs.some((z) => z.biome === 'forest')) errors.push(`kale ${sid}: forest yok`);
    if (!nbs.some((z) => z.biome === 'fertile' || z.biome === 'lake_fish')) errors.push(`kale ${sid}: yiyecek yok`);
    if (!nbs.some((z) => z.biome === 'mine')) errors.push(`kale ${sid}: mine yok`);
    if (nbs.some((z) => spawnSet.has(z.id))) errors.push(`kale ${sid}: başka kaleye komşu`);
    if (!nbs.some((z) => z.ring === 'mid')) errors.push(`kale ${sid}: orta halka komşusu yok`);
  }
  // 8 kişilikteki biyom çeşitliliği küçük haritada da bulunmalı (goblin ini + rün taşı)
  for (const b of ['goblin', 'rune']) {
    if (!byId.some((z) => z.biome === b)) errors.push(`haritada ${b} yok`);
  }
  const cx = c.worldW / 2;
  const cy = c.worldH / 2;
  const spawns = spawnIds.map((id) => byId[id]);
  const nd = spawns.map((z) => Math.hypot((z.cx - cx) / L.rx, (z.cy - cy) / L.ry));
  const areas = spawns.map((z) => polyArea(z.poly));
  const nearest = spawns.map((a) => Math.min(...spawns.filter((b) => b !== a).map((b) => Math.hypot(a.cx - b.cx, a.cy - b.cy))));
  const ratio = (arr) => Math.max(...arr) / Math.min(...arr);
  const fair = { nd: ratio(nd), area: ratio(areas), nearest: ratio(nearest) };
  // Rakipler arası mesafe: düzgün n-gen kirişine (uzun eksen) oranı; kaleler kısa eksene sıkışmasın
  const idealChord = 2 * L.rx * Math.sin(Math.PI / players);
  fair.spread = Math.min(...nearest) / idealChord;
  const score = Math.log(fair.nd) * 2 + Math.log(fair.area) + Math.log(fair.nearest) - Math.log(Math.min(1, fair.spread)) * 2;
  const ringArea = {};
  for (const z of byId) (ringArea[z.ring] = ringArea[z.ring] || []).push(polyArea(z.poly));
  const ringMean = Object.fromEntries(Object.entries(ringArea).map(([k, v]) => [k, Math.round(v.reduce((a, b) => a + b, 0) / v.length / 1000)]));
  const land = Math.round(Object.values(ringArea).flat().reduce((a, b) => a + b, 0) / 1000);
  return { seed, continent: c, errors, fair, score, ringMean, land };
}

const BIOME_FILL = {
  plains: '#c9d48a', forest: '#4f7a3a', fertile: '#e3c46a', lake_fish: '#6aa6c9', mine: '#9a8c7a',
  rune: '#a58bd1', goblin: '#b9704f',
};

function toSvg(c) {
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c.worldW} ${c.worldH}" width="${c.worldW / 2}" height="${c.worldH / 2}">`);
  out.push(`<rect width="${c.worldW}" height="${c.worldH}" fill="#1d3b55"/>`);
  for (const z of c.zones) {
    const d = z.poly.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('') + 'Z';
    out.push(`<path d="${d}" fill="${BIOME_FILL[z.biome] || '#ccc'}" stroke="#222" stroke-width="3"/>`);
  }
  for (const [a, b] of c.roads) {
    const A = c.zones[a];
    const B = c.zones[b];
    out.push(`<line x1="${A.cx}" y1="${A.cy}" x2="${B.cx}" y2="${B.cy}" stroke="#7a5a3a" stroke-width="4" stroke-dasharray="10 8"/>`);
  }
  for (const e of c.edges) {
    if (e.kind !== 'river' && e.kind !== 'bridge') continue;
    const d = e.path.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('');
    out.push(`<path d="${d}" fill="none" stroke="#3b7fc4" stroke-width="7"/>`);
  }
  for (const z of c.zones) {
    const label = z.isSpawn ? `K${z.spawnSlot + 1}` : `${z.id}`;
    out.push(`<text x="${z.cx}" y="${z.cy}" font-size="${z.isSpawn ? 44 : 26}" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle" fill="${z.isSpawn ? '#b00' : '#222'}" font-weight="bold">${label}</text>`);
  }
  out.push('</svg>');
  return out.join('\n');
}

function main() {
  const players = Number(arg('players', 6));
  const L = getLayout(players);
  if (L.players !== players) {
    console.error(`desteklenmeyen oyuncu sayısı: ${players}`);
    process.exit(1);
  }
  const svgDir = arg('svg', null), stil = arg('stil', 'klasik');
  const one = arg('seed', null);
  let results;
  if (one !== null) {
    results = [evaluate(Number(one), players, stil)];
  } else {
    const from = Number(arg('from', 1));
    const count = Number(arg('count', 3000));
    results = [];
    for (let s = from; s < from + count; s++) {
      const r = evaluate(s, players, stil);
      if (!r.errors.length) results.push(r);
    }
    results.sort((a, b) => a.score - b.score);
    console.log(`${players} kişilik: ${count} adaydan ${results.length} tanesi tüm doğrulamaları geçti`);
    results = results.slice(0, Number(arg('top', 5)));
  }
  for (const r of results) {
    const f = r.fair;
    console.log(
      `seed ${r.seed}  puan ${r.score.toFixed(3)}  elipsUzaklık ${f.nd.toFixed(3)}  kaleAlanı ${f.area.toFixed(3)}  ` +
        `enYakınRakip ${f.nearest.toFixed(3)}  yayılım ${f.spread.toFixed(2)}  kara ${r.land}k  halka ort ${JSON.stringify(r.ringMean)}` +
        (r.errors.length ? `  HATA: ${r.errors.join('; ')}` : ''),
    );
  }
  if (svgDir && results.length) {
    fs.mkdirSync(svgDir, { recursive: true });
    const r = results[0];
    const file = path.join(svgDir, `${L.mapId}_seed${r.seed}.svg`);
    fs.writeFileSync(file, toSvg(r.continent));
    console.log(`önizleme: ${file}`);
  }
}

if (require.main === module) main();

module.exports = { evaluate, toSvg };
