#!/usr/bin/env node
// Dağlar dikildikten sonraki denetim: harita adil mi, ordu geçebiliyor mu, herkes üssünü kurabiliyor mu?
//   node scripts/harita_denetle.js [m8b …] [--eski] [--json]     (boş: havuzun hepsi · --eski: bugünkü dört harita, eşiklerin dayanağı)
// Ölçülen arazi oyunun kendi yol ızgarasıdır (server/navgrid.js): dağ, göl, nehir, köprü ve inşa kuralı sunucudakiyle aynıdır.
const { generateContinent, MAP_SIZES, getLayout } = require('../server/worldgen');
const { NavGrid, CELL, FLAG_LAKE, FLAG_RIVER, FLAG_BRIDGE } = require('../server/navgrid');
const { zoneAtLogical, isoToLogical, worldToIso, isoToWorld } = require('../server/blitz');
const { LISTE } = require('../server/map_pool');

// Eşikler bugünkü haritaların en kötü değerine göredir (--eski ile görülür)
const SINIR = {
  yuruyus: 1.4,       // en uzak / en yakın rakip yürüyüşü
  gecit: 3,           // her bölgeye ulaşan yolun en dar yeri (hücre; 1 hücre = 10 birim). Tek hücrelik geçitte ordu ve karakol kilidi tıkanır
  cikis: 2,           // kaleden geniş geçitle çıkılan komşu bölge: tek karakol oyuncuyu üssüne kilitlemesin
  kaleKamp: 10,       // kale bölgesine sığan 2×2 yapı: 2 kışla + 2 aşçı + 2 maden + 2 oduncu + 2 izci
  karakolKamp: 3,     // karakol bölgesine sığan 2×2 yapı: karakol + aşçı + bir bina
  alan: 1.65,         // oyuncular arasında maxAlan/minAlan
};
const oranla = (a) => { const lo = Math.min(...a), hi = Math.max(...a); return a.length && lo > 0 && Number.isFinite(hi) ? hi / lo : null; };

function denetle(m) {
  const c = generateContinent(m.seed, m.players, { mapId: m.id, stil: m.stil }), nav = new NavGrid(c, zoneAtLogical), hatalar = [];
  if (!nav.terrainGrid) return { hatalar: [`engel ızgarası yok ya da boyu tutmuyor (server/terrain_obstacles_${m.id}_${m.seed}.json)`] };
  const { cols, size, cellZone, staticDist: ara, terrain } = nav, Z = c.zones, sp = c.spawnZoneIds;
  const komsu = (i, f) => { const x = i % cols; if (x) f(i - 1); if (x < cols - 1) f(i + 1); if (i >= cols) f(i - cols); if (i + cols < size) f(i + cols); };
  /** Kaynaktan, en yakın engeli en az k hücre ötede olan hücrelerde yürüyüş uzaklıkları (-1 = ulaşılamaz) */
  const yay = (s, k) => { const D = new Int32Array(size).fill(-1), Q = [s]; D[s] = 0; for (let h = 0; h < Q.length; h++) komsu(Q[h], (j) => { if (D[j] < 0 && ara[j] >= k) { D[j] = D[Q[h]] + 1; Q.push(j); } }); return D; };
  /** Bölgenin ortasına en yakın, en az k aralıklı hücresi */
  const orta = (z, k) => { let b = -1, d = Infinity; for (let i = 0; i < size; i++) if (cellZone[i] === z.id && ara[i] >= k) { const q = Math.hypot((i % cols + 0.5) * CELL - z.cx, (((i / cols) | 0) + 0.5) * CELL - z.cy); if (q < d) { d = q; b = i; } } return b; };

  // 1) Su da dağ gibi kapalı: Blender'ın su çizdiği her hücre ve bütün nehirler yazın yürünemez, kışın buz olur (köprü hariç)
  let su = 0, acikSu = 0, dag = 0, kara = 0;
  for (let i = 0; i < size; i++) {
    if (cellZone[i] < 0) continue;
    kara++; dag += nav.terrainGrid.mountain[i] ? 1 : 0;
    if (!(terrain[i] & FLAG_BRIDGE) && (nav.terrainGrid.lake[i] || terrain[i] & (FLAG_LAKE | FLAG_RIVER))) { su++; if (!nav._isStaticBlockedIdx(i)) acikSu++; }
  }
  if (acikSu) hatalar.push(`${acikSu} su hücresi yürünebilir`);
  const golsuz = Z.filter((z) => z.biome === 'lake_fish' && !nav.terrainGrid.lake.some((v, i) => v && cellZone[i] === z.id)).map((z) => z.id);
  if (golsuz.length) hatalar.push(`göl bölgesinde su yok: ${golsuz}`);
  if (nav.passesCarved) hatalar.push(`oyun ${nav.passesCarved} geçidi dağın içinden açıyor (resimde dağ, oyunda yol)`);

  // 2) Ulaşım: her bölgeye yürünüyor mu, kaleler rakibe eşit uzak mı
  const merkez = Z.map((z) => orta(z, 1)), kapali = Z.filter((z) => merkez[z.id] < 0).map((z) => z.id);
  if (kapali.length) hatalar.push(`yürünecek yeri olmayan bölge: ${kapali}`);
  const D = sp.map((s) => (merkez[s] < 0 ? null : yay(merkez[s], 1)));
  const kopuk = D[0] ? Z.filter((z) => merkez[z.id] >= 0 && D[0][merkez[z.id]] < 0).map((z) => z.id) : [];
  if (kopuk.length) hatalar.push(`kaleden yürünemeyen bölge: ${kopuk}`);
  // Rakibine ulaşamayan kale: Math.min(...[]) Infinity döner ve oran NaN olurdu; açıkça hata yazılır
  const rakip = sp.map((s, i) => { const u = D[i] ? sp.filter((t) => t !== s && merkez[t] >= 0).map((t) => D[i][merkez[t]]).filter((v) => v > 0) : []; return u.length ? Math.min(...u) : null; });
  const yalniz = sp.filter((_, i) => rakip[i] === null);
  if (yalniz.length) hatalar.push(`hiçbir rakibe ulaşamayan kale bölgesi: ${yalniz}`);
  const yuruyus = yalniz.length ? null : oranla(rakip);
  if (!yalniz.length && !(yuruyus <= SINIR.yuruyus)) hatalar.push(`rakibe yürüyüş oranı ${yuruyus?.toFixed(2)} (en çok ${SINIR.yuruyus})`);

  // 3) Geçit genişliği: k aralıklı yolun en dar yeri 2k-1 hücredir
  const genis = (k) => { const b = sp.map((s) => orta(Z[s], k)).find((i) => i >= 0); if (b === undefined) return Z.map(() => false); const d = yay(b, k), v = new Uint8Array(Z.length); for (let i = 0; i < size; i++) if (d[i] >= 0 && cellZone[i] >= 0) v[cellZone[i]] = 1; return Z.map((z) => !!v[z.id]); };
  const G = [1, 2, 3, 4].map(genis), gecit = Z.map((z) => { let k = 0; while (k < 4 && G[k][z.id]) k++; return k ? 2 * k - 1 : 0; }), enDar = Math.min(...gecit);
  if (enDar < SINIR.gecit) hatalar.push(`yalnız ${enDar} hücrelik geçitle ulaşılan bölge: ${Z.filter((z) => gecit[z.id] < SINIR.gecit).map((z) => z.id)}`);
  const sinir = new Uint8Array(Z.length * Z.length);                    // komşu bölge çifti → aradaki en geniş geçidin aralığı
  for (let i = 0; i < size; i++) if (ara[i]) for (const j of [i % cols < cols - 1 ? i + 1 : i, i + cols < size ? i + cols : i]) {
    const a = cellZone[i], b = cellZone[j], k = Math.min(ara[i], ara[j]);
    if (a !== b && a >= 0 && b >= 0 && k > sinir[a * Z.length + b]) sinir[a * Z.length + b] = sinir[b * Z.length + a] = k;
  }
  const kg = (SINIR.gecit + 1) / 2, cikis = sp.map((s) => Z.filter((z) => sinir[s * Z.length + z.id] >= kg).length);
  let igne = 0, baglanti = 0; for (let a = 0; a < Z.length; a++) for (let b = a + 1; b < Z.length; b++) if (sinir[a * Z.length + b]) { baglanti++; if (sinir[a * Z.length + b] < kg) igne++; }
  if (Math.min(...cikis) < SINIR.cikis) hatalar.push(`tek karakolla kilitlenen kale bölgesi: ${sp.filter((_, i) => cikis[i] < SINIR.cikis)}`);

  // 4) Düz alan: sunucunun inşa kuralıyla (dört ayak da bölgede ve kayasız) üst üste binmeden sığan 2×2 yapılar; kaledeki 3×3 dolu
  const [kx, ky] = [c.worldW, c.worldH], olcek = isoToWorld(1, 0).wx / isoToLogical(1, 0).lx, kose = [[0, 0], [kx, 0], [0, ky], [kx, ky]].map(([x, y]) => worldToIso(x * olcek, y * olcek));
  const g0 = Math.floor(Math.min(...kose.map((k) => k.gx))), g1 = Math.ceil(Math.max(...kose.map((k) => k.gx))), h0 = Math.floor(Math.min(...kose.map((k) => k.gy))), h1 = Math.ceil(Math.max(...kose.map((k) => k.gy)));
  const W = g1 - g0 + 2, yer = new Int16Array(W * (h1 - h0 + 2)).fill(-1), at = (gx, gy) => (gy - h0) * W + gx - g0, kamp = Z.map(() => 0), alan = Z.map(() => 0);
  for (let gy = h0; gy <= h1; gy++) for (let gx = g0; gx <= g1; gx++) {
    const { lx, ly } = isoToLogical(gx, gy);
    if (lx < 0 || ly < 0 || lx >= kx || ly >= ky || nav.isTerrainBlocked(lx, ly)) continue;
    const z = zoneAtLogical(c, lx, ly); if (z >= 0) { yer[at(gx, gy)] = z; alan[z]++; }
  }
  for (const s of sp) { const k = worldToIso(Z[s].cx * olcek, Z[s].cy * olcek), x = Math.round(k.gx), y = Math.round(k.gy); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) yer[at(x + dx, y + dy)] = -1; }
  for (let gy = h0; gy <= h1; gy++) for (let gx = g0; gx <= g1; gx++) {
    const q = [at(gx, gy), at(gx + 1, gy), at(gx, gy + 1), at(gx + 1, gy + 1)], z = yer[q[0]], o = isoToLogical(gx + 0.5, gy + 0.5);
    if (z >= 0 && q.every((i) => yer[i] === z) && !nav.isTerrainBlocked(o.lx, o.ly)) { kamp[z]++; for (const i of q) yer[i] = -1; }
  }
  const kaleKamp = Math.min(...sp.map((s) => kamp[s])), dis = Z.filter((z) => !z.isSpawn), karakolKamp = Math.min(...dis.map((z) => kamp[z.id]));
  if (kaleKamp < SINIR.kaleKamp) hatalar.push(`kale bölgesine yalnız ${kaleKamp} yapı sığıyor (en az ${SINIR.kaleKamp}): ${sp.filter((s) => kamp[s] < SINIR.kaleKamp)}`);
  if (karakolKamp < SINIR.karakolKamp) hatalar.push(`karakol + aşçı + bina sığmayan bölge: ${dis.filter((z) => kamp[z.id] < SINIR.karakolKamp).map((z) => z.id)}`);
  // Oyuncu başına: kendi kale bölgesi ve oradan yürünen komşu (karakol) bölgeler
  const kaleAlan = oranla(sp.map((s) => alan[s])), karakolAlan = oranla(sp.map((s) => dis.filter((z) => sinir[s * Z.length + z.id]).reduce((t, z) => t + alan[z.id], 0)));
  for (const [ad, v] of [['kale', kaleAlan], ['karakol', karakolAlan]]) if (!(v <= SINIR.alan)) hatalar.push(`${ad} düz alanı maxAlan/minAlan ${v === null ? 'hesaplanamadı (alanı sıfır oyuncu var)' : v.toFixed(2)} (en çok ${SINIR.alan})`);
  return { hatalar, dag: (100 * dag) / kara, su: (100 * su) / kara, yuruyus, enDar, cikis: Math.min(...cikis), igne, baglanti, kaleKamp, karakolKamp, kaleAlan, karakolAlan };
}

const satir = (m, r) => {
  const s = (v, n = 2) => (typeof v === 'number' ? v.toFixed(n) : '-');
  return { harita: m.id, stil: m.stil, 'dağ %': s(r.dag, 1), 'su %': s(r.su, 1), 'yürüyüş oranı': s(r.yuruyus), 'en dar geçit': r.enDar ?? '-', 'kale çıkışı': r.cikis ?? '-', 'iğne sınır': r.igne === undefined ? '-' : `${r.igne}/${r.baglanti}`, 'kale yapı': r.kaleKamp ?? '-', 'karakol yapı': r.karakolKamp ?? '-', 'kale alan oranı': s(r.kaleAlan), 'karakol alan oranı': s(r.karakolAlan), sonuç: r.hatalar.length ? 'HATA' : 'tamam' };
};
module.exports = { denetle, satir, SINIR };

if (require.main === module) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const L = process.argv.includes('--eski') ? MAP_SIZES.map((n) => { const L0 = getLayout(n); return { id: L0.mapId, players: n, seed: L0.seed, stil: 'klasik' }; }) : LISTE;
  const yok = ids.filter((id) => !L.some((m) => m.id === id));
  if (yok.length) { console.error(`map_pool.json içinde yok: ${yok}`); process.exit(1); }
  const R = L.filter((m) => !ids.length || ids.includes(m.id)).map((m) => [m, denetle(m)]);
  if (process.argv.includes('--json')) console.log(JSON.stringify(R)); else console.table(Object.fromEntries(R.map(([m, r]) => { const { harita, ...k } = satir(m, r); return [harita, k]; })));
  for (const [m, r] of R) for (const h of r.hatalar) console.log(`${m.id}: ${h}`);
  process.exit(R.some(([, r]) => r.hatalar.length) ? 1 : 0);
}
