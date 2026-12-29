// Maçı istemcinin alacağı paketlerle kaydet: node kaydet.cjs <tohum> <oyuncu> <kahraman adı> <çıktı.json> a-b,c-d   (oyun sn aralıkları)
const fs = require('fs'), { kur } = require('./mac.cjs');
const [s, N, ad, cikti, ar] = process.argv.slice(2), P = ar.split(',').map((x) => x.split('-').map(Number));
const log = console.log; console.log = () => {};
const { c, tick: tik0 } = kur(+s, +N), SN = process.env.SAHNE ? require(require('path').resolve(process.env.SAHNE))(c) : null, tick = () => { SN?.adim(); tik0(); }, sok = { data: {}, conn: null }, out = { tohum: +s, bolum: [] }, ozet = []; if (SN) SN.z.log = (x) => ozet.push(x);
c._finishMatch = () => {};            // kale düşünce maç kapanmasın: yıkılış ve kutlama da kayda girsin
let al = null; const mute = { to: () => mute, in: () => mute, except: () => mute, emit: (e, p) => { if (al && e === 'continent:state') al.push(JSON.stringify(p)); } };
sok.emit = mute.emit;
const io = { to: () => mute, in: () => mute, emit() {}, sockets: { adapter: { rooms: { get: () => new Set(['x']) } }, sockets: new Map([['x', sok]]) } };
const kale = (p) => p.structures.find((x) => x.code === 99), eski = c.io; let ev = []; const push = c._pushEvent.bind(c);
c._pushEvent = (e, i) => { ev.push(e); return push(e, i); };
for (const [a, b] of P) {
  while (c.elapsed < a && c.status === 'running') tick();
  const ben = [...c.players.values()].find((p) => p.nickname === ad) || [...c.players.values()].find((p) => p.nickname === 'Fiyort Han'); if (!out.ben) { out.ben = ben.id; }
  al = null; c.pendingEvents.length = 0; const b0 = { a, init: null, paket: (al = []), zaman: [], durum: [] };
  b0.init = JSON.parse(JSON.stringify(c.getInitPayload(ben.id))); c.io = io; sok.data.netSeq = 0;
  while (c.elapsed < b && c.status === 'running') {
    ev = []; c.hasBurst = true; const n = al.length; tick(); if (SN) for (const p of c.players.values()) p.score ||= 0; if (al.length > n) { b0.zaman.push(+c.elapsed.toFixed(2)); b0.durum.push([...c.players.values()].flatMap((p) => { const k = kale(p); return [k ? Math.ceil(100 * k.hp / k.maxHp) : 0, [...c.units.values()].filter((q) => q.ownerId === p.id).length]; }).concat((() => { const u = [...c.units.values()].find((q) => q.ownerId === out.ben && q.kind === 'commander' && q.hp > 0); return [u ? Math.ceil(100 * u.hp / u.maxHp) : 0]; })())); }
    const h = (id) => [...c.units.values()].find((u) => u.ownerId === id && u.kind === 'commander' && u.hp > 0);
    const t = +c.elapsed.toFixed(1); for (const e of ev) if (!['proj', 'melee', 'spawn', 'death', 'bounty', 'windup', 'parry', 'block', 'arrowBlock', 'howl', 'charge'].includes(e.type)) ozet.push(`${t} ${e.type} ${e.code ?? e.ab ?? ''} ${c.players.get(e.o ?? e.ownerId)?.nickname ?? ''} @${Math.round(e.x)},${Math.round(e.y)}`);
    const d = ev.filter((e) => e.type === 'death').length; b0.olum = (b0.olum || 0) + d;
    if (Math.round(t * 10) % 20 === 0) { ozet.push(`${t} | ` + [...c.players.values()].map((p) => { const k = kale(p), u = h(p.id); return `${p.nickname}: kale ${k ? Math.round(100 * k.hp / k.maxHp) : 'X'} ordu ${[...c.units.values()].filter((q) => q.ownerId === p.id).length} kmt ${u ? `${Math.round(u.wx)},${Math.round(u.wy)} hp${Math.round(100 * u.hp / u.maxHp)} ${u.state}` : '-'}`; }).join(' | ') + ` ölüm ${b0.olum}`); b0.olum = 0; }
  }
  c.io = eski; al = null; out.bolum.push(b0);
}
fs.writeFileSync(cikti, JSON.stringify(out)); fs.writeFileSync(cikti + '.txt', ozet.join('\n'));
log('paket', out.bolum.map((b) => b.paket.length), (fs.statSync(cikti).size / 1e6).toFixed(1) + ' MB', [...c.players.values()].map((p) => `${p.nickname} ${p.color} ${p.id} kale@${kale(p) ? kale(p).gx + ',' + kale(p).gy : 'yok'}`));
