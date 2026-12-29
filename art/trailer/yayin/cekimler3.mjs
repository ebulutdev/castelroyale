// 3. video: karda son direniş (tohum 4002). V=3 ile çalışır.
import { hizAt, entegre } from './cekimler.mjs'; export { hizAt, entegre };
export const KAYIT = 'C:/Users/pc/kule-yayin/k4002.json';
export const ISIK = { gece: 0.2 };
const X = 13.5765, Z = 9.6, m = (x, y) => [x / X, y / Z];
const yum = (a, b, k) => { k = Math.min(1, Math.max(0, k)); return a + (b - a) * k * k * (3 - 2 * k); };
const don = ([cx, cz], r0, r1, a0, a1, h0, h1, by, S) => (v) => { const k = v / S, a = a0 + (a1 - a0) * k, r = yum(r0, r1, k); return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, y: h0 + (h1 - h0) * k, bx: cx, by, bz: cz }; };
const D = (...a) => `((v) => { const yum = ${yum}; return (${don})(...${JSON.stringify(a)})(v); })`;
// Kahramanı izleyen kamera: açı, uzaklık, yükseklik (yumuşatılmış hedef)
const izle = (a0, a1, r0, r1, h0, h1, S, by = 1.6) => `((v, Y, g) => { const k = v / ${S}, n = Y.bk ||= { x: g.x / ${X}, z: g.y / ${Z} }; n.x += (g.x / ${X} - n.x) * 0.2; n.z += (g.y / ${Z} - n.z) * 0.2; const a = ${a0} + (${a1} - ${a0}) * k, r = ${r0} + (${r1} - ${r0}) * k; return { x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r, y: ${h0} + (${h1} - ${h0}) * k, bx: n.x, by: ${by}, bz: n.z }; })`;
const kus = (x0, y0, z0, x1, y1, z1, S) => `((v) => { const k = v / ${S}; return { x: ${x0} + (${x1} - ${x0}) * k, y: ${y0} + (${y1} - ${y0}) * k, z: ${z0} + (${z1} - ${z0}) * k }; })`;
const T = 'Fırtına Oğuz', KALE = m(2611, 787);
export const CEKIM = [
  { ad: '01', tur: 'sine', sure: 2.6, darbe: [0.9, 664.7], hiz: [[0, 0.8], [0.9, 0.6], [1.2, 0.42]], fov: 64, sars: 0.7, kare: D(m(2438, 1012), 8, 6.8, 2.96, 3.2, 1.5, 1.9, 1.5, 2.6) },
  { ad: '02', tur: 'goz', sure: 2.4, t0: 665.9, hiz: 0.75, isin: 2, fov: 90, kare: () => null },
  { ad: '03', tur: 'sine', sure: 2.0, t0: 667.8, hiz: 0.6, isin: 1, fov: 60, kare: izle(4.0, 4.3, 5.4, 4.4, 1.1, 1.5, 2.0) },
  { ad: '04', tur: 'kus', sure: 1.4, t0: 669.05, hiz: 0.5, kare: kus(2502, 912, 1.4, 2535, 880, 1.8, 1.4) },
  { ad: '05', tur: 'goz', sure: 1.6, t0: 669.75, hiz: 0.4, isin: 3, fov: 88, kare: () => null },
  { ad: '06', tur: 'sine', sure: 3.4, darbe: [0.41, 670.4], hiz: [[0, 0.6], [0.41, 0.42]], fov: 62, sars: 1, kare: D(KALE, 13, 14, 5.47, 5.62, 1.6, 2.8, 3.0, 3.4) },
  { ad: '07', tur: 'kus', sure: 2.4, t0: 698, hiz: 0.5, kare: kus(2290, 635, 1.3, 2300, 640, 1.9, 2.4) },
  { ad: '08', tur: 'sine', sure: 2.2, darbe: [0.8, 699.3], hiz: 0.7, isin: 1, fov: 60, kare: izle(0.6, 0.9, 5.2, 4.2, 1.1, 1.5, 2.2) },
  { ad: '09', tur: 'goz', sure: 2.6, t0: 703, hiz: 0.75, isin: 3, fov: 90, kare: () => null },
  { ad: '10', tur: 'sine', sure: 2.2, darbe: [0.7, 706.9], hiz: 0.5, fov: 62, sars: 0.8, kare: D(m(2108, 757), 9, 8, 0.7, 0.95, 3.3, 3.5, 2.4, 2.2) },
  { ad: '11', tur: 'kus', sure: 2.4, t0: 708, hiz: 0.45, kare: kus(2180, 690, 1.3, 2200, 672, 1.9, 2.4) },
  { ad: '12', tur: 'goz', sure: 2.0, t0: 709.2, hiz: 0.4, isin: 3, fov: 88, kare: () => null },
  { ad: '13', tur: 'sine', sure: 1.8, darbe: [0.8, 710.1], hiz: 0.45, fov: 58, kare: D(m(2331, 842), 5.6, 4.9, 2.27, 2.5, 1.5, 1.6, 1.4, 1.8) },
  { ad: '14', tur: 'goz', sure: 3.4, darbe: [2.2, 711.4], hiz: [[0, 0.4], [1.6, 0.3], [2.2, 0.16], [3.4, 0.16]], isin: 3, fov: 92, kare: () => null },
  { ad: '15', tur: 'sine', sure: 2.4, darbe: [0.8, 711.4], hiz: 0.24, fov: 62, sars: 1, kare: D(m(2178, 688), 7.6, 6.6, 5.4, 5.75, 1.6, 2.2, 1.5, 2.4) },
  { ad: '16', tur: 'sine', ben: T, sure: 2.6, darbe: [0.7, 711.9], hiz: 0.34, fov: 56, kare: D(m(2165, 698), 5.2, 4.4, 2.3, 2.6, 1.0, 1.3, 1.3, 2.6) },
  { ad: '17', tur: 'sine', ben: T, sure: 2.8, t0: 716, hiz: 0.7, fov: 60, kare: D(m(2262, 640), 6.4, 5.2, 2.36, 2.6, 1.4, 1.8, 1.5, 2.8) },
];
let b = 0; for (const c of CEKIM) { c.bolum = 0; if (c.tur === 'kus') c.isik = { gece: 0.06 }; c.bas = +b.toFixed(3); b += c.sure; if (c.darbe) c.t0 = c.darbe[1] - entegre(c.hiz, c.darbe[0]); c.t0 = +c.t0.toFixed(3); }
export const SURE = +b.toFixed(3);


export const YAYIN = {
  cikti: 'vowguard_laststand_reels_1080x1920', ses: 'yayin3', modul: 'spiker3',
  soz: [['01', 1, 0.15], ['02', 3, 2.8], ['03', 2, 5.15], ['14', 4, 8.6], ['04', 4, 10.41], ['05', 4, 13.55], ['06', 1, 16.4], ['07', 1, 21.35], ['08', 4, 22.9], ['09', 2, 27.95], ['10', 3, 29.75], ['11', 2, 32.55], ['12', 3, 35.4], ['13', 3, 38.15]],
  taraf: [{ ad: 'Buzul Alper', i: 6, renk: '#00d4e8' }, { ad: 'Fiyort Han', i: 4, renk: '#ff4646' }], taraf2: { bas: 13.4, sag: { ad: 'Kuzeyli Kurt', i: 2, renk: '#ffd91a' } }, kmt: { i: 16, bas: 0 },
  sohbet: [[1.0, 'mossy', 'OHHH'], [2.4, 'dray', 'cyan is cooked'], [4.4, 'lumen', 'he just walks through them'], [6.6, 'ashwing', 'castle has 3% left'], [8.8, 'kestrel_9', 'GO GO GO'], [10.9, 'mossy', 'BOOOM'], [12.0, 'lumen', 'red is gone lol'], [14.2, 'dray', 'uh oh'], [15.2, 'ashwing', 'that is a lot of yellow'], [17.4, 'kestrel_9', 'banner up'], [19.6, 'mossy', 'he is going in alone'], [21.7, 'lumen', 'tower down'], [23.8, 'dray', 'WHERE IS HIS ARMY'], [25.6, 'ashwing', 'get out bro'], [28.4, 'kestrel_9', 'YELLOW COMMANDER DOWN'], [30.2, 'mossy', '6% HP'], [31.5, 'lumen', 'WHAT IS THIS MAN'], [33.6, 'dray', 'LEGEND'], [36.0, 'ashwing', 'nooo'], [37.2, 'kestrel_9', 'what a way to go'], [38.8, 'mossy', 'gg']],
  tekrar: ['15'], gecis: [32.4, 34.8], serit: '#0b8c9e', parla: [[0.9, 0.35], [10.41, 0.55], [31.2, 0.6]], son: [38.3, 'The last stand'], atla: [13.4, 14.7, '26 seconds later'],
  gum: [[0.9, -4], [10.41, 0], [21.3, -6], [28.0, -9], [31.2, 0], [33.2, -7], [35.5, -9]], yuksel: [[0.9, 0.8], [10.41, 1.7], [31.2, 2.4]], korna: [[13.6, -8], [16.6, -9]], zafer: 38.0,
  muzik: { vurus: 31.2, k: 40, kes: [[9.95, 10.39], [30.75, 31.18], [35.5, 36.5]] }, davul: [[2.6, 9.9, 1], [14.6, 30.7, 2], [32.5, 35.2, 1]],
};
