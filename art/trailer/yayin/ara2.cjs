// En yoğun 60 sn'yi ara: node ara2.cjs <oyuncu> <tohum1> <tohum2> — kale düşüşü, komutan ölümü, yetenek ve can kaybı yoğunluğu
const { kur } = require('./mac.cjs'); const [N, A, B] = process.argv.slice(2).map(Number); const log = console.log; console.log = () => {}; const t0 = process.hrtime.bigint();
for (let s = A; s < B && Number(process.hrtime.bigint() - t0) < 75e9; s++) {
  const { c, tick } = kur(s, N), O = [], push = c._pushEvent.bind(c), ad = (i) => c.players.get(i)?.nickname;
  const kale = {}; c._finishMatch = () => {};
  c._pushEvent = (e, i) => { const t = +c.elapsed.toFixed(1);
    if (e.type === 'death') O.push([t, 1]); else if (e.type === 'heroDown' && e.kind === 'commander') O.push([t, 8, 'komutan düştü ' + ad(e.ownerId)]);
    else if (e.type === 'structDestroyed') O.push([t, e.code === 99 ? 30 : 3, e.code === 99 ? `KALE ${ad(e.o)} ← ${ad(e.by)} @${Math.round(e.x)},${Math.round(e.y)} kazananın kalesi ${kale[e.by]}% (en az ${kale['m' + e.by]}%)` : null]);
    else if (e.type === 'cast' && ['doom', 'quake', 'spear'].includes(e.ab)) O.push([t, e.ab === 'doom' ? 10 : 4, e.ab === 'doom' ? 'KIYAMET ' + ad(e.ownerId) : null]); return push(e, i); };
  let n = 0; while (c.elapsed < 720 && n++ < 7300 && c.status === 'running') { tick(); if (n % 10 === 0) { for (const p of c.players.values()) { const k = p.structures.find((x) => x.code === 99); if (k) { const v = Math.round(100 * k.hp / k.maxHp); kale[p.id] = v; if (c.elapsed > 60) kale['m' + p.id] = Math.min(kale['m' + p.id] ?? 100, v); } } if (c.elapsed > 80 && [...c.players.values()].filter((p) => p.structures.some((x) => x.code === 99)).length <= 1) { for (let q = 0; q < 30; q++) tick(); break; } } }
  let en = [0]; for (const [t] of O) { const w = O.filter((o) => o[0] >= t && o[0] < t + 60), p = w.reduce((a, o) => a + o[1], 0); if (p > en[0]) en = [p, t, w]; }
  if (en[0]) log(JSON.stringify({ N, s, puan: en[0], t: en[1], olum: en[2].filter((o) => o[1] === 1).length, an: en[2].filter((o) => o[2]).map((o) => o[0] + ' ' + o[2]) }));
}
log(JSON.stringify({ bitti: [N, A, B] }));
