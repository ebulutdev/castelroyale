// Savaş alanı parçalarının yerleri → client/assets/fp/set_<harita>.json (aynı harita her zaman aynı sonuç)
//   node scripts/place_props.js [--out=klasör]
// Kurallar: küçük parça engel değildir. Büyük parça (araba, barikat, tekne) yalnız sunucuda zaten kapalı olan hücreye konur.
// Başlangıç bölgeleri, köprüler, yollar ve bölge ortaları (yapı yerleri) açık kalır. Asılı adam ağacı öteki ağaçlar gibidir:
// yalnız istemcide, komutanın gövdesine karşı katıdır (props.js → ctx.propTrees, motion.js).
const fs = require('fs'), path = require('path');
const { getLayout, generateContinent, MAP_SIZES, mulberry32 } = require('../server/worldgen');
const { fpKlasoru } = require('../server/map_pool');
const { NavGrid } = require('../server/navgrid');
const LX = 13.5765, LY = 9.6, S = 0.571;                 // S: gerçek ölçü → oyun (1,75 m'lik asker oyunda 1 m)

// Köşe tanımları: [parça, x, z, dönüş°, (ölçek), (y payı)]; metre (gerçek ölçü), kendi çerçevesinde. '+' ile başlayan: büyük parça
const KOSE = {
  asili: [['kuru_agac', 0, 0, 0], ['karga', 2.1, 2.3, 40], ['karga', -1.4, 1.9, 200], ['olu_yuzustu', 3.4, 2.6, 118], ['yer_kilic', 4.4, 3.4, 24], ['ok_kumesi', -1.9, 3.1, 10], ['ok_kumesi', 4.6, -1.1, 80], ['kafa_cenesiz', 1.2, 3.8, 160], ['uyluk', 1.7, 3.5, 35], ['kirik_mizrak', -3.2, -1.4, 140], ['kirik_kalkan', 2.6, 4.4, 40]],
  kemik: [['kafes', 0, 0, 20], ['kafa_tam', -.95, .75, 200], ['kafa_kirik', 1.15, .85, 150], ['uyluk', -.5, -.65, 58], ['uyluk', .95, -.55, -24], ['kaval', .35, 1.15, 100], ['pazu', -1.35, -.2, 10], ['omurga_parca', 1.7, .1, 70], ['legen_kemigi', -.15, -1.3, 0], ['kafes_eksik', 2.3, 1.7, 130], ['kafa_cenesiz', -2.0, 1.4, 230], ['karga', .1, .55, 118], ['mizrak', -1.9, -1.2, 60], ['kirik_kalkan', -2.5, .3, 120]],
  savas: [['olu_sirtustu', 0, 0, -62], ['olu_yan', 2.9, 1.2, 20], ['yer_kalkan', 1.2, .9, 30], ['yer_kilic', -.9, .8, 74], ['ok_kumesi', 1.5, -1.3, 70], ['ok_kumesi', -1.7, -.7, 150], ['sancak', 3.6, -.9, -14], ['kirik_mizrak', -2.4, 1.1, 40], ['mizrak', .6, 2.3, 200], ['karga', -.7, 1.5, 20]],
  araba: [['+devrik_araba', 0, 0, 60], ['kirik_cark', 2.2, 1.6, 30], ['saman', -2.3, 1.2, 0], ['varil', 1.1, 2.7, 0], ['balya', 2.0, 2.9, 25], ['olu_yuzustu', -.9, 3.0, 200], ['ok_kumesi', .3, 2.4, 40], ['kafa_tam', 2.9, .4, 160]],
  barikat: [['+barikat', 0, 0, 0], ['+barikat', 3.2, .5, 12], ['ok_kumesi', .8, 1.7, 10], ['olu_yuzustu', 2.3, 2.1, 80], ['yer_kalkan', 3.5, 2.6, 10], ['mizrak', -1.6, 1.3, 20], ['kirik_mizrak', 4.9, 1.5, 140]],
  kiyi: [['+yelkenli', 0, 0, 0], ['varil', 1.2, 3.4, 0], ['varil', 2.0, 3.0, 40], ['balya', -1.0, 3.5, 25], ['halat_kangal', -.1, 3.9, 200], ['kafa_tam', 2.9, 4.1, 190], ['uyluk', 2.4, 4.4, 60]],
  enkaz: [['+kirik_tekne', 0, 0, 0], ['kafes', 1.6, 3.0, 20], ['kafa_kirik', .8, 3.4, 170], ['kaval', 2.4, 3.3, 40], ['varil', -1.6, 3.0, 10], ['halat_kangal', -.6, 3.5, 60], ['karga', 1.2, 2.6, 118]],
  zirhli: [['zirhli_iskelet', 0, 0, 0], ['yer_kilic', 1.05, .35, 20], ['yer_kalkan', -1.0, .5, 60], ['karga', .75, -.75, 150], ['ok_tek', -.25, .15, 30], ['kirik_mizrak', -1.9, -.5, 70]],
};
const OZEL_R = { rune: 2.6, goblin: 2.6, damar: 2.0, kuyu: 0.6, degirmen: 1.1, kopru: 2.2 };
const IZ = ['ok_kumesi', 'ok_kumesi', 'kafa_cenesiz', 'mizrak', 'kirik_kalkan', 'kirik_mizrak', 'kirik_cark', 'yer_migfer', 'uyluk'];          // arada tek tük iz

/** Harita paketinden zemin yüksekliği (m); x, z oyun metresi */
function heights(id) {
  const b = fs.readFileSync(path.join(fpKlasoru(id), `map_${id}.kfp`)), n = b.readUInt32LE(4), M = JSON.parse(b.toString('utf8', 8, 8 + n)), at = 8 + n + M.arrays.height[1];
  const h = (x, z) => { const i = Math.max(0, Math.min(M.cols - 1, Math.round((x - M.x0) / (M.x1 - M.x0) * (M.cols - 1)))), j = Math.max(0, Math.min(M.rows - 1, Math.round((z - M.z0) / (M.z1 - M.z0) * (M.rows - 1)))); return b.readInt16LE(at + (j * M.cols + i) * 2) / M.hScale; };
  return { h, water: M.waterY, trees: M.trees || [], ozel: M.ozel || [], kaya: M.kaya || [] };
}

function build(n, v = null) {
  const L = v || { id: `m${n}`, seed: getLayout(n).seed, stil: 'klasik' }, c = generateContinent(L.seed, n, { mapId: L.id, stil: L.stil }), R = mulberry32(L.seed * 7 + n), roads = [];
  const at = (x, y) => { for (const z of c.zones) if (inside(z.poly, x, y)) return z.id; return -1; };
  const nav = new NavGrid(c, (_, x, y) => at(x, y)), blocked = (x, y) => (nav.terrain[nav.toCell(x, y).idx] & ~16) !== 0;
  const FL = nav.constructor && require('../server/navgrid'), ocean = (x, y) => (nav.terrain[nav.toCell(x, y).idx] & FL.FLAG_OCEAN) !== 0, wet = (x, y) => (nav.terrain[nav.toCell(x, y).idx] & (FL.FLAG_OCEAN | FL.FLAG_LAKE | FL.FLAG_RIVER)) !== 0;
  const zones = c.zones, m = (x, y, a, b) => Math.hypot((x - a) / LX, (y - b) / LY);               // oyun metresi
  for (const [a, b] of c.roads || []) roads.push([zones[a].cx, zones[a].cy, zones[b].cx, zones[b].cy]);
  const roadD = (x, y) => { let d = 1e9; for (const [ax, ay, bx, by] of roads) { const vx = (bx - ax) / LX, vy = (by - ay) / LY, wx = (x - ax) / LX, wy = (y - ay) / LY, t = Math.max(0, Math.min(1, (vx * wx + vy * wy) / (vx * vx + vy * vy || 1))); d = Math.min(d, Math.hypot(wx - vx * t, wy - vy * t)); } return d; };
  const T = heights(L.id), H = (x, y) => T.h(x / LX, y / LY);
  /** Çevresindeki en büyük yükseklik farkı (m) */
  const rough = (x, y, r) => { let a = 9, b = -9; for (let i = 0; i < 8; i++) { const h = H(x + Math.cos(i * .785) * r * LX, y + Math.sin(i * .785) * r * LY); a = Math.min(a, h); b = Math.max(b, h); } return b - a; };
  const items = [], corners = [], trees = [], put = (name, x, y, rot, s, dy) => items.push([name.replace('+', ''), +(x / LX).toFixed(2), +(y / LY).toFixed(2), Math.round(((rot % 360) + 360) % 360), ...(s && s !== 1 || dy ? [s || 1] : []), ...(dy ? [dy] : [])]);
  const free = (x, y, pad) => {                                                                       // küçük parça: karada, düz, yol dışı, yapı yerinden uzak
    const z = at(x, y); if (z < 0 || blocked(x, y)) return false;
    if (m(x, y, zones[z].cx, zones[z].cy) < (zones[z].isSpawn ? 9 : 4.6) + pad) return false;
    if (nav.bridges.some((b) => m(x, y, b.lx, b.ly) < 4 + pad)) return false;
    const X = x / LX, Z = y / LY;                                                                       // bölge süsü (dikilitaş, damar, ocak, değirmen) ve kayalar
    if (T.ozel.some(([ad, a, b]) => Math.hypot(a - X, b - Z) < OZEL_R[ad.split('_')[0]] + 0.4 + pad)) return false;
    if (T.kaya.some(([ad, a, b, , , sx, , sz]) => Math.abs(a - X) < 3 && Math.hypot(a - X, b - Z) < 0.55 * Math.max(sx, sz) + pad)) return false;
    return roadD(x, y) > 0.7 + pad * .4;
  };
  const place = (kind, x, y, rot, z) => {
    const a = rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a); let k = 0;
    for (const [name, px, pz, r, s, dy] of KOSE[kind]) {
      const X = x + (px * ca + pz * sa) * S * LX, Y = y + (-px * sa + pz * ca) * S * LY, big = name[0] === '+';
      if (big ? !blocked(X, Y) || nav.bridges.some((b) => m(X, Y, b.lx, b.ly) < 4) : !free(X, Y, 0)) { if (big) return false; continue; }
      const don = r + rot + (big ? 0 : (R() - .5) * 24);
      put(name, X, Y, name === 'kuru_agac' || name.startsWith('olu_') ? Math.round(don / 45) * 45 : don, s, dy); k++;          // kuşbakışında ölü ve asılı adam 8 yönlü resimdir (kus.py sus=olu)
    }
    if (kind === 'asili') trees.push([+(x / LX).toFixed(2), +(y / LY).toFixed(2)]);
    corners.push({ kind, x, y, rot, zone: z, n: k }); return true;
  };
  const order = zones.slice().sort((a, b) => (a.isSpawn - b.isSpawn) || a.id - b.id); let asili = 0; const asiliMax = { 2: 2, 3: 3, 6: 4, 8: 5 }[n], say = {};
  for (const z of order) {
    if (z.isSpawn) continue;
    const want = []; const coast = z.ring === 'coast';
    if (coast) want.push(R() < .5 ? 'kiyi' : 'enkaz', 'kiyi', 'enkaz');
    const kara = ['savas', 'kemik', 'zirhli', 'araba', 'barikat'].sort(() => R() - .5).sort((a, b) => (say[a] || 0) - (say[b] || 0)); if (asili < asiliMax && !coast) want.unshift('asili'); else if (asili < asiliMax && say.kiyi + say.enkaz > 2) want.unshift('asili');
    want.push(...kara); let done = 0, max = 1;
    for (const kind of want) {
      if (done >= max) break;
      const buyuk = KOSE[kind].filter((q) => q[0][0] === '+'); let ok = false;
      for (let t = 0; t < 2600 && !ok; t++) {
        const a = R() * 6.283, d = 5.5 + R() * 8.5, x = z.cx + Math.cos(a) * d * LX, y = z.cy + Math.sin(a) * d * LY, rot = R() * 360;
        if (corners.some((q) => m(x, y, q.x, q.y) < (kind === q.kind ? 16 : 8)) || (kind === 'asili' && corners.some((q) => q.kind === 'asili' && m(x, y, q.x, q.y) < 28))) continue;
        if (buyuk.length) {
          if (!blocked(x, y) || (kind === 'kiyi' || kind === 'enkaz') !== ocean(x, y)) continue;
          // karaya bakan yön: küçük parçalar yürünebilir yana düşer
          let best = -1, br = 0; for (let r = 0; r < 360; r += 15) { const q = r * Math.PI / 180; let k = 0; for (const e of [2.4, 3.2, 4.2]) if (free(x + Math.sin(q) * e * S * LX, y + Math.cos(q) * e * S * LY, 0)) k++; if (k > best) { best = k; br = r; } }
          if (best < 2) continue;
          if (kind === 'kiyi' || kind === 'enkaz') { if (Math.abs(H(x, y) - T.water - .12) > .34 || rough(x, y, 1) > .75) continue; }
          else if (rough(x, y, .9) > .42) continue;                                                // dağın tepesine değil, düz eteğine
          if (kind !== 'kiyi' && kind !== 'enkaz' && wet(x, y)) continue;
          const keep = items.length; ok = place(kind, x, y, br, z.id); if (!ok) items.length = keep;
        } else if (rough(x, y, 1.2) < .5 && free(x, y, kind === 'asili' ? 1.2 : .5) && at(x, y) === z.id) {
          const l = KOSE[kind].filter(([, px, pz]) => { const q = rot * Math.PI / 180; return free(x + (px * Math.cos(q) + pz * Math.sin(q)) * S * LX, y + (-px * Math.sin(q) + pz * Math.cos(q)) * S * LY, 0); }).length;
          if (l >= KOSE[kind].length * .85 && (kind !== 'asili' || (roadD(x, y) < 5 && T.trees.every((q) => Math.hypot(q[0] - x / LX, q[1] - y / LY) > 3.6 && Math.hypot(q[0] - x / LX, q[1] - y / LY) > q[2] + 1.4)))) ok = place(kind, x, y, rot, z.id);
        }
      }
      if (ok) { say[kind] = (say[kind] || 0) + 1; if (kind === 'asili') asili++; done++; }
    }
    for (let t = 0, k = 0; t < 60 && k < 2; t++) { const a = R() * 6.283, d = 5 + R() * 9, x = z.cx + Math.cos(a) * d * LX, y = z.cy + Math.sin(a) * d * LY; if (free(x, y, .1) && at(x, y) === z.id && !corners.some((q) => m(x, y, q.x, q.y) < 4)) { put(IZ[Math.floor(R() * IZ.length)], x, y, R() * 360); k++; } }
  }
  return { id: L.id, c, nav, items, corners, trees, say, roads };
}
function inside(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [d, e] = p[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; }

if (require.main === module) {
  const out = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
  const tek = (process.argv.find((a) => a.startsWith('--map=')) || '').slice(6), v = tek && require('../server/map_pool.json').find((x) => x.id === tek);
  for (const n of v ? [v.players] : MAP_SIZES) {
    const r = build(n, v || null), f = path.join(out || fpKlasoru(r.id), `set_${r.id}.json`);
    fs.writeFileSync(f, JSON.stringify({ map: r.id, scale: S, trees: r.trees, items: r.items }));
    console.log(r.id, 'köşe', r.corners.length, JSON.stringify(r.say), 'parça', r.items.length, 'asılı', r.trees.length, (fs.statSync(f).size / 1024).toFixed(1) + ' KB');
  }
}
module.exports = { build, KOSE, S };
