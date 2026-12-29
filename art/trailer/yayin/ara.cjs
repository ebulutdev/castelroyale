// Geri dönüş maçı ara: node ara.cjs <oyuncu> <ilk tohum> <son> — kale düşüren tarafın önceden ne kadar geride kaldığını yazar
const { kur } = require('./mac.cjs'); const [N, A, B] = process.argv.slice(2).map(Number);
const log = console.log; console.log = () => {};
const t00 = process.hrtime.bigint();
for (let s = A; s < B && Number(process.hrtime.bigint() - t00) < 100e9; s++) {
  const { c, tick } = kur(s, N), H = {}, dead = []; let orjPush = c._pushEvent.bind(c);
  const kale = (p) => p.structures.find((x) => x.code === 99);
  const anlik = () => { const cnt = {}; for (const u of c.units.values()) if (u.hp > 0) cnt[u.ownerId] = (cnt[u.ownerId] || 0) + 1; for (const p of c.players.values()) { const k = kale(p); (H[p.id] ||= []).push([c.elapsed, k ? k.hp / k.maxHp : 0, cnt[p.id] || 0, p.score]); } };
  c._pushEvent = (e, i) => {
    if (e.type === 'death') dead.push([c.elapsed, e.x, e.y]);
    if (e.type === 'structDestroyed' && e.code === 99 && e.by && c.players.has(e.by)) {
      const K = H[e.by], O = H[e.o]; let en = 1, enT = 0, kmin = 1, kT = 0;
      for (let i = 0; i < K.length; i++) { if (K[i][0] < 120) continue; const r = (K[i][2] + 3) / (O[i][2] + 3); if (r < en) { en = r; enT = K[i][0]; } if (K[i][1] < kmin) { kmin = K[i][1]; kT = K[i][0]; } }
      const hero = [...c.units.values()].find((u) => u.ownerId === e.by && u.kind === 'commander' && u.hp > 0), yak = (r, o) => [...c.units.values()].filter((u) => u.ownerId === o && Math.hypot(u.wx - e.x, u.wy - e.y) < r).length;
      const ol = dead.filter((d) => d[0] > c.elapsed - 40 && Math.hypot(d[1] - e.x, d[2] - e.y) < 260).length;
      log(JSON.stringify({ N, s, T: +c.elapsed.toFixed(1), season: c.season, by: c.players.get(e.by).nickname, o: c.players.get(e.o).nickname, orduOran: +en.toFixed(2), enT: Math.round(enT), kaleMin: +kmin.toFixed(2), kT: Math.round(kT), ordu: [K.at(-1)[2], O.at(-1)[2]], olum40: ol, saldiran: yak(200, e.by), savunan: yak(200, e.o), kahraman: hero ? Math.round(Math.hypot(hero.wx - e.x, hero.wy - e.y)) : null }));
    }
    return orjPush(e, i);
  };
  let n = 0; while (c.status === 'running' && n < 7300) { tick(); if (n++ % 10 === 0) anlik(); }
}
log(JSON.stringify({ bitti: [N, A, B], sn: Number(process.hrtime.bigint() - t00) / 1e9 }));
