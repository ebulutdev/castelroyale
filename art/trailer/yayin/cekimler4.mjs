// 4. video: tek komutan, tek düşman, tek kale (tohum 566). Kuşbakışı yok. V=4 ile çalışır.
import { hizAt, entegre } from './cekimler.mjs'; export { hizAt, entegre };
export const KAYIT = 'C:/Users/pc/kule-yayin/k566.json';
export const ISIK = { gece: 0.2 };
const X = 13.5765, Z = 9.6, m = (x, y) => [x / X, y / Z];
const yum = (a, b, k) => { k = Math.min(1, Math.max(0, k)); return a + (b - a) * k * k * (3 - 2 * k); };
const don = ([cx, cz], r0, r1, a0, a1, h0, h1, by, S) => (v) => { const k = v / S, a = a0 + (a1 - a0) * k, r = yum(r0, r1, k); return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, y: h0 + (h1 - h0) * k, bx: cx, by, bz: cz }; };
const D = (...a) => `((v) => { const yum = ${yum}; return (${don})(...${JSON.stringify(a)})(v); })`;
// Kahramanı izleyen kamera: açı, uzaklık, yükseklik (yumuşatılmış hedef)
const izle = (a0, a1, r0, r1, h0, h1, S, by = 1.6) => `((v, Y, g) => { const k = v / ${S}, n = Y.bk ||= { x: g.x / ${X}, z: g.y / ${Z} }; n.x += (g.x / ${X} - n.x) * 0.2; n.z += (g.y / ${Z} - n.z) * 0.2; const a = ${a0} + (${a1} - ${a0}) * k, r = ${r0} + (${r1} - ${r0}) * k; return { x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r, y: ${h0} + (${h1} - ${h0}) * k, bx: n.x, by: ${by}, bz: n.z }; })`;
const kus = (x0, y0, z0, x1, y1, z1, S) => `((v) => { const k = v / ${S}; return { x: ${x0} + (${x1} - ${x0}) * k, y: ${y0} + (${y1} - ${y0}) * k, z: ${z0} + (${z1} - ${z0}) * k }; })`;
export const CEKIM = [
  { ad: '01', tur: 'goz', sure: 2.6, darbe: [1.2, 229.1], hiz: [[0, 0.8], [1.0, 0.55], [1.4, 0.45], [2.2, 0.6]], isin: 3, fov: 88, kare: () => null },
  { ad: '02', tur: 'sine', sure: 3.0, t0: 230.0, hiz: 0.45, fov: 54, kare: D(m(828, 667), 6.2, 4.9, 6.3, 6.18, 1.4, 1.6, 1.5, 3.0) },
  { ad: '03', tur: 'goz', sure: 3.0, darbe: [1.4, 232.2], hiz: [[0, 0.5], [1.2, 0.35], [2.6, 0.5]], isin: 3, fov: 88, kare: () => null },
  { ad: '04', tur: 'sine', sure: 2.4, darbe: [1.0, 233.3], hiz: 0.35, fov: 50, kare: D(m(806, 652), 3.9, 3.4, 2.36, 2.6, 1.2, 1.4, 1.2, 2.4) },
  { ad: '05', tur: 'sine', sure: 2.6, darbe: [1.1, 237.5], hiz: 0.45, fov: 52, kare: D(m(831, 682), 4.6, 4.0, 2.2, 2.42, 1.4, 1.5, 1.5, 2.6) },
  { ad: '06', tur: 'goz', sure: 2.6, t0: 241.7, hiz: 0.65, isin: 3, fov: 88, kare: () => null },
  { ad: '07', tur: 'sine', sure: 2.4, t0: 243.5, hiz: 0.33, takip: [200], isin: 1, fov: 50, kare: izle(3.1, 3.35, 3.9, 3.4, 1.2, 1.4, 2.4, 1.3) },
  { ad: '08', tur: 'goz', sure: 3.8, darbe: [2.2, 245.4], hiz: [[0, 0.5], [1.5, 0.4], [2.2, 0.2], [3.8, 0.24]], isin: 3, fov: 90, kare: () => ({ yaw: -1.95, pitch: -0.07 }) },
  { ad: '09', tur: 'sine', sure: 2.6, darbe: [0.6, 246.1], hiz: 0.42, fov: 56, sars: 0.6, kare: D(m(503, 635), 7.5, 6.8, 3.85, 4.05, 1.6, 2.0, 2.0, 2.6) },
  { ad: '10', tur: 'sine', sure: 2.2, darbe: [0.9, 247.6], hiz: 0.4, fov: 50, kare: D(m(599, 606), 4.0, 3.5, 3.05, 3.3, 1.2, 1.4, 1.2, 2.2) },
  { ad: '11', tur: 'sine', sure: 2.6, t0: 256.4, hiz: 0.6, fov: 50, kare: izle(3.05, 3.3, 4.6, 3.8, 1.5, 1.7, 2.6, 1.9) },
  { ad: '12', tur: 'goz', sure: 2.6, t0: 260.1, hiz: 0.8, isin: 3, fov: 90, kare: () => null },
  { ad: '13', tur: 'sine', sure: 2.2, darbe: [0.8, 262.9], hiz: 0.38, fov: 56, sars: 0.8, kare: D(m(659, 737), 6.0, 5.4, 2.3, 2.5, 1.5, 1.8, 1.6, 2.2) },
  { ad: '14', tur: 'goz', sure: 2.6, darbe: [1.2, 265.0], hiz: 0.5, isin: 3, fov: 88, kare: () => null },
  { ad: '15', tur: 'sine', sure: 2.0, t0: 266.2, hiz: 0.5, takip: [136, 100], isin: 1, fov: 50, kare: izle(3.05, 3.3, 4.0, 3.5, 1.2, 1.4, 2.0, 1.3) },
  { ad: '16', tur: 'sine', sure: 3.4, darbe: [0.9, 268.3], hiz: [[0, 0.6], [0.8, 0.42], [3.4, 0.42]], fov: 60, sars: 1, kare: D(m(662, 781), 11, 12, 3.1, 3.22, 1.6, 2.4, 3.0, 3.4) },
  { ad: '17', tur: 'sine', sure: 2.4, t0: 270.2, hiz: 0.6, fov: 50, kare: izle(0.7, 0.95, 5.2, 4.2, 1.3, 1.6, 2.4, 1.9).replaceAll('* 0.2;', '* 0.6;') },
];
let b = 0; for (const c of CEKIM) { c.bolum = 0; if (c.tur === 'kus') c.isik = { gece: 0.06 }; c.bas = +b.toFixed(3); b += c.sure; if (c.darbe) c.t0 = c.darbe[1] - entegre(c.hiz, c.darbe[0]); c.t0 = +c.t0.toFixed(3); }
export const SURE = +b.toFixed(3);


export const YAYIN = {
  cikti: 'vowguard_threefights_reels_1080x1920', ses: 'yayin4', modul: 'spiker4',
  soz: [['01', 2, 0.35], ['02', 1, 2.65], ['03', 3, 5.85], ['04', 2, 8.75], ['05', 1, 12.1], ['06', 3, 14.85], ['07', 2, 18.95], ['08', 3, 20.8], ['09', 3, 22.8], ['10', 1, 27.25], ['11', 1, 30.3], ['12', 1, 33.2], ['13', 3, 36.6], ['14', 3, 40.1], ['15', 2, 43.0]],
  taraf: [{ ad: 'Kuzeyli Kurt', i: 2, renk: '#ffd91a' }, { ad: 'Demir Bey', i: 0, renk: '#2f73ff' }], kmt: { i: 4, bas: 0 },
  hedef: [[0.2, 3.0, '1 of 3', 'Beat the commander'], [14.0, 16.9, '2 of 3', 'Beat the army'], [27.4, 30.4, '3 of 3', 'Take the castle']],
  sohbet: [[1.4, 'mossy', 'tower gone already'], [4.0, 'lumen', 'commander vs commander'], [7.2, 'dray', 'ouch'], [9.6, 'kestrel_9', 'get him boys'], [12.4, 'ashwing', 'ONE DOWN'], [15.4, 'lumen', 'here they come'], [19.2, 'mossy', 'he is charging it'], [21.0, 'kestrel_9', 'BOOOM'], [21.8, 'dray', 'WHAT'], [24.0, 'ashwing', 'second tower gone'], [28.2, 'lumen', 'last one'], [31.0, 'mossy', 'GO GO GO'], [33.6, 'dray', 'right at the gate'], [36.8, 'kestrel_9', 'his health tho'], [38.4, 'ashwing', 'hurry hurry'], [40.4, 'mossy', 'CASTLE DOWN'], [41.4, 'lumen', 'YESSS'], [43.4, 'dray', '3 for 3']],
  tekrar: [], gecis: [], parla: [[1.2, 0.25], [20.8, 0.55], [33.2, 0.3], [40.1, 0.55]], son: [42.8, 'Yellow takes the castle'],
  gum: [[1.2, -5], [7.0, -4], [12.1, -9], [20.8, 0], [23.0, -6], [33.2, -2], [35.8, -8], [40.1, 0]], yuksel: [[1.2, 0.9], [20.8, 2.2], [33.2, 1.6], [40.1, 1.8]], korna: [[14.0, -10], [30.0, -9]], zafer: 42.2,
  muzik: { vurus: 40.1, k: 36, kes: [[20.3, 20.78], [27.1, 29.9, 0.45], [39.65, 40.08]] }, davul: [[2.6, 12.9, 1], [14.0, 20.2, 1], [21.0, 27.0, 2], [30.0, 39.6, 2], [41.0, 43.6, 1]],
};
