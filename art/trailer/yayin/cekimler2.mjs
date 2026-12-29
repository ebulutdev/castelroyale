// 2. video: 8 krallıklı intikam baskını (tohum 4203). V=2 ile çalışır.
import { hizAt, entegre } from './cekimler.mjs'; export { hizAt, entegre };
export const KAYIT = 'C:/Users/pc/kule-yayin/k4203.json';
export const ISIK = { gece: 0.24 };
const X = 13.5765, Z = 9.6, m = (x, y) => [x / X, y / Z];
const yum = (a, b, k) => { k = Math.min(1, Math.max(0, k)); return a + (b - a) * k * k * (3 - 2 * k); };
const don = ([cx, cz], r0, r1, a0, a1, h0, h1, by, S) => (v) => { const k = v / S, a = a0 + (a1 - a0) * k, r = yum(r0, r1, k); return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, y: h0 + (h1 - h0) * k, bx: cx, by, bz: cz }; };
const D = (...a) => `((v) => { const yum = ${yum}; return (${don})(...${JSON.stringify(a)})(v); })`;
// Kahramanı izleyen kamera: açı, uzaklık, yükseklik (yumuşatılmış hedef)
const izle = (a0, a1, r0, r1, h0, h1, S, by = 1.6) => `((v, Y, g) => { const k = v / ${S}, n = Y.bk ||= { x: g.x / ${X}, z: g.y / ${Z} }; n.x += (g.x / ${X} - n.x) * 0.2; n.z += (g.y / ${Z} - n.z) * 0.2; const a = ${a0} + (${a1} - ${a0}) * k, r = ${r0} + (${r1} - ${r0}) * k; return { x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r, y: ${h0} + (${h1} - ${h0}) * k, bx: n.x, by: ${by}, bz: n.z }; })`;
const kus = (x0, y0, z0, x1, y1, z1, S) => `((v) => { const k = v / ${S}; return { x: ${x0} + (${x1} - ${x0}) * k, y: ${y0} + (${y1} - ${y0}) * k, z: ${z0} + (${z1} - ${z0}) * k }; })`;
const MAVI = m(1315, 401), T = 'Demir Bey';
export const CEKIM = [
  { ad: '01', tur: 'sine', ben: T, sure: 2.6, darbe: [0.8, 438], hiz: [[0, 0.8], [0.7, 0.8], [1.0, 0.38]], fov: 64, sars: 1, kare: D(m(1128, 478), 8, 7.2, 3.95, 4.15, 1.9, 2.3, 1.4, 2.6) },
  { ad: '04', tur: 'kus', sure: 1.2, t0: 443.2, hiz: 1, kare: kus(700, 690, 1.3, 690, 676, 1.7, 1.2) },
  { ad: '02', tur: 'kus', sure: 1.0, t0: 447.2, hiz: 1, kare: kus(1821, 1633, 1.5, 1815, 1625, 1.75, 1) },
  { ad: '03', tur: 'sine', ben: T, sure: 1.0, t0: 449.8, hiz: 0.8, fov: 64, kare: D(m(1818, 1635), 8, 7.4, 3.12, 3.3, 1.8, 1.8, 1.6, 1) },
  { ad: '05', tur: 'sine', sure: 2.8, t0: 457.4, hiz: 0.8, isin: 1.0, fov: 60, kare: izle(4.0, 4.25, 5.5, 4.4, 1.1, 1.5, 2.8) },
  { ad: '06', tur: 'goz', sure: 2.8, t0: 460.5, hiz: 0.93, isin: 3, fov: 90, kare: () => null },
  { ad: '07', tur: 'goz', sure: 4.6, darbe: [2.4, 464.2], hiz: [[0, 0.7], [1.5, 0.7], [2.2, 0.3], [3.7, 0.26], [4.4, 0.8]], fov: 90, kare: () => ({ yaw: -0.8, pitch: -0.07 }) },
  { ad: '08', tur: 'sine', sure: 2.4, darbe: [0.7, 464.2], hiz: 0.3, fov: 64, sars: 1, kare: D(m(1091, 515), 8.5, 7.4, 3.0, 3.35, 2.2, 2.8, 1.5, 2.4) },
  { ad: '09', tur: 'sine', sure: 2.0, darbe: [0.8, 464.7], hiz: 0.45, fov: 58, kare: D(m(1450, 432), 5.4, 4.6, 2.35, 2.55, 1.5, 1.6, 1.4, 2) },
  { ad: '10', tur: 'sine', sure: 2.2, t0: 466.4, hiz: 0.8, fov: 62, kare: izle(5.5, 5.75, 5.2, 4.2, 1.1, 1.4, 2.2) },
  { ad: '11', tur: 'goz', sure: 3.0, darbe: [1.2, 470.1], hiz: [[0, 0.9], [1.0, 0.6], [1.4, 0.45], [2.4, 1]], fov: 88, kare: () => null },
  { ad: '12', tur: 'sine', sure: 2.0, darbe: [0.6, 472], hiz: 0.55, fov: 62, sars: 0.6, kare: D(m(1306, 425), 7, 6, 0, 0.25, 1.6, 1.9, 1.5, 2) },
  { ad: '13', tur: 'kus', sure: 2.2, t0: 474, hiz: 1.1, kare: kus(1335, 455, 1.35, 1328, 435, 1.75, 2.2) },
  { ad: '14', tur: 'goz', sure: 2.6, darbe: [1.6, 480.6], hiz: [[0, 0.85], [1.1, 0.8], [1.6, 0.4]], fov: 88, kare: () => null },
  { ad: '15', tur: 'sine', sure: 3.2, darbe: [0.7, 481], hiz: [[0, 0.8], [0.6, 0.45], [3.2, 0.42]], fov: 62, sars: 1, kare: D(MAVI, 12, 13, -0.68, -0.84, 1.6, 2.8, 3.0, 3.2) },
  { ad: '16', tur: 'kus', sure: 1.4, t0: 482.4, hiz: 0.8, kare: kus(1300, 430, 1.75, 1290, 440, 1.5, 1.4) },
  { ad: '17', tur: 'sine', sure: 3.6, t0: 484.2, hiz: 0.7, fov: 58, kare: izle(5.45, 5.95, 5.0, 3.8, 1.2, 1.5, 3.4) },
];
let b = 0; for (const c of CEKIM) { c.bolum = 0; if (c.tur === 'kus') c.isik = { gece: 0.06 }; c.bas = +b.toFixed(3); b += c.sure; if (c.darbe) c.t0 = c.darbe[1] - entegre(c.hiz, c.darbe[0]); c.t0 = +c.t0.toFixed(3); }
export const SURE = +b.toFixed(3);

export const YAYIN = {
  cikti: 'vowguard_revenge_reels_1080x1920', ses: 'yayin2', modul: 'spiker2',
  soz: [['01', 1, 0.1], ['02', 1, 2.95], ['03', 1, 5.95], ['04', 1, 9.0], ['05', 4, 12.0], ['06', 3, 13.84], ['07', 1, 18.6], ['08', 4, 20.75], ['09', 1, 23.85], ['10', 4, 27.65], ['11', 1, 30.0], ['12', 3, 33.12], ['13', 4, 37.35]],
  taraf: [{ ad: 'Taşyürek', i: 14, renk: '#ff6ed4' }, { ad: 'Demir Bey', i: 0, renk: '#2f73ff' }], kmt: { i: 16, bas: 5.8 },
  sohbet: [[0.9, 'ashwing', 'RIP pink'], [2.2, 'mossy', 'that was brutal'], [3.8, 'kestrel_9', 'who is even winning'], [6.6, 'lumen', 'PINK IS BACK'], [8.4, 'ashwing', 'alone vs a castle lol'], [10.2, 'dray', 'he is not stopping'], [12.6, 'mossy', 'no no no'], [14.1, 'kestrel_9', 'WHAT'], [14.7, 'lumen', '15 KILLS'], [15.4, 'dray', 'REVENGE'], [19.4, 'ashwing', 'both down??'], [21.4, 'mossy', 'GO GO GO'], [24.3, 'lumen', 'right in the wall'], [28.4, 'kestrel_9', 'yellow smells blood'], [30.4, 'dray', 'HE HAS NO HP'], [31.8, 'ashwing', 'RUN'], [33.4, 'mossy', 'CASTLE DOWN'], [34.2, 'lumen', 'NO WAYYY'], [36.4, 'kestrel_9', 'how is he alive'], [38.3, 'dray', '13%'], [39.2, 'ashwing', 'best siege ever']],
  tekrar: ['08'], gecis: [16.0, 18.4], serit: '#c2338f', parla: [[0.8, 0.35], [13.8, 0.6], [33.1, 0.55]], son: [38.0, 'Taşyürek takes the castle'],
  gum: [[0.8, -5], [13.8, -1], [16.7, -7], [23.8, -8], [26.2, -10], [31.4, -8], [33.1, 0]], yuksel: [[0.8, 0.7], [13.8, 2.2], [33.1, 1.6]], korna: [[5.8, -8], [20.4, -11]], zafer: 36.9,
  muzik: { vurus: 13.8, k: 42, kes: [[13.25, 13.78], [32.75, 33.06]] }, davul: [[5.8, 13.2, 1], [14.52, 32.7, 2], [34.5, 39.2, 1]],
};
