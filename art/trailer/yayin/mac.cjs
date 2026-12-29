// Botlu maçı sunucusuz, tohumlu ve hızlı oynatır. Dönen: { c, tick(), kare } — aynı tohum aynı maçı verir.
const path = require('path'), S = path.join(__dirname, '../../../server');
function tohumla(n) { let a = n >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
exports.kur = (seed, players) => {
  tohumla(seed);
  let saat = 1e6; Date.now = () => 1.7e12 + saat; performance.now = () => saat;
  const { BlitzManager } = require(path.join(S, 'blitz'));
  const st = global.setTimeout; global.setTimeout = () => 0;            // kendi saati çalışmasın
  const mute = { to: () => mute, in: () => mute, except: () => mute, emit: () => {} }, m = new BlitzManager(mute, null);
  const c = m.createContinent({ league: 1, players, seed: null, opts: {} }); global.setTimeout = st;
  if (c.status === 'open') c.status = 'running';
  return { c, tick() { saat += 100; c._tick(); } };
};
