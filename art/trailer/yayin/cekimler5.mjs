// 5. video: "They came." Sabah toplanan ordu, gece baskını, son anda yetişen müttefikler. V=5. Savaş: sahne5.cjs (tohum 4002)
import { hizAt, entegre } from './cekimler.mjs'; export { hizAt, entegre };
export const KAYIT = 'C:/Users/pc/kule-yayin/k5.json';
export const ISIK = { gece: 0.3 };
const X = 13.5765, Z = 9.6;
const yum = (a, b, k) => { k = Math.min(1, Math.max(0, k)); return a + (b - a) * k * k * (3 - 2 * k); };
// Sabit iki nokta arasında kayan kamera: [x, z, yükseklik] → bakılan [x, z, yükseklik]
const yolF = (A, B, H, J, S) => (v) => { const k = Math.min(1, v / S), q = (a, b) => a + (b - a) * k; return { x: q(A[0], B[0]), z: q(A[1], B[1]), y: q(A[2], B[2]), bx: q(H[0], J[0]), bz: q(H[1], J[1]), by: q(H[2], J[2]) }; };
const yol = (...a) => `((v) => (${yolF})(...${JSON.stringify(a)})(v))`;
// Hareketliyi izleyen kamera: açı, uzaklık, yükseklik
const izle = (a0, a1, r0, r1, h0, h1, S, by = 1.6, k = 0.25) => `((v, Y, g) => { const k = v / ${S}, n = Y.bk ||= { x: g.x / ${X}, z: g.y / ${Z} }; n.x += (g.x / ${X} - n.x) * ${k}; n.z += (g.y / ${Z} - n.z) * ${k}; const a = ${a0} + (${a1} - ${a0}) * k, r = ${r0} + (${r1} - ${r0}) * k; return { x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r, y: ${h0} + (${h1} - ${h0}) * k, bx: n.x, by: ${by}, bz: n.z }; })`;
const kus = (x0, y0, z0, x1, y1, z1, S) => `((v) => { const k = v / ${S}; return { x: ${x0 * X} + (${(x1 - x0) * X}) * k, y: ${y0 * Z} + (${(y1 - y0) * Z}) * k, z: ${z0} + (${z1} - ${z0}) * k }; })`;
export const CEKIM = [
  // Kanca: gece, sur dibi
  { ad: '01', tur: 'sine', ben: 'Aldric', sure: 4.4, t0: 316.9, hiz: 0.3, gece: [0.95, 0.95], fov: 52, kare: izle(3.3, 3.5, 3.5, 2.9, 1.6, 1.7, 4.4, 1.6) },
  // Sabah
  { ad: '02', tur: 'sine', ben: 'Varek', sure: 3.2, t0: 264.4, hiz: 0.7, gece: [0.3, 0.27], fov: 46, kare: yol([155.6, 56.6, 1.3], [154.3, 55.3, 1.3], [149.5, 53.2, 1.1], [149.0, 52.0, 1.1], 3.2) },
  { ad: '03', tur: 'sine', ben: 'Varek', sure: 2.8, t0: 268.4, hiz: 0.45, gece: [0.27, 0.25], fov: 50, kare: izle(1.9, 1.6, 5.4, 4.4, 1.2, 1.4, 2.8, 2.0) },
  { ad: '04', tur: 'sine', ben: 'Varek', sure: 3.0, t0: 270.2, hiz: 0.5, gece: [0.24, 0.22], takip: [1053, 1055, 1057], isin: 1, fov: 52, kare: izle(1.3, 1.2, 5.6, 5.3, 0.8, 0.9, 3.0, 1.2) },
  { ad: '05', tur: 'sine', ben: 'Varek', sure: 2.8, t0: 273.2, hiz: 0.8, gece: [0.24, 0.26], fov: 58, kare: yol([171, 58.5, 2.2], [173, 58, 3.4], [173, 48, 1.2], [177, 48, 1.2], 2.8) },
  { ad: '06', tur: 'goz', ben: 'Aldric', sure: 2.6, t0: 281, hiz: 0.8, gece: [0.32, 0.36], isin: 3, fov: 74, kare: () => ({ yaw: 0.3, pitch: -0.02 }) },
  // Bekleyiş
  { ad: '07', tur: 'sine', ben: 'Varek', sure: 4.2, t0: 285, hiz: 1.6, gece: [0.4, 1.15], fov: 44, kare: yol([188.6, 64, 1.3], [187.2, 63, 1.4], [184.5, 55, 0.9], [184.5, 55, 0.9], 4.2) },
  { ad: '08', tur: 'sine', ben: 'Aldric', sure: 2.8, t0: 289, hiz: 0.7, gece: [0.95, 0.95], fov: 46, kare: yol([191.7, 72.2, 1.55], [191.2, 72.7, 1.5], [190.4, 75.6, 1.4], [190.0, 75.6, 1.4], 2.8) },
  // Baskın
  { ad: '09', tur: 'sine', ben: 'Varek', sure: 2.2, darbe: [0.9, 294.1], hiz: 0.6, gece: [0.95, 0.95], fov: 46, kare: izle(0.6, 0.35, 4.6, 3.6, 1.5, 1.7, 2.2, 1.0) },
  { ad: '10', tur: 'sine', ben: 'Varek', sure: 2.6, t0: 297.0, hiz: 0.55, gece: [0.95, 0.95], takip: [1054, 1055, 1056], isin: 1, fov: 56, kare: izle(0.1, 0.35, 6.0, 5.0, 0.8, 1.0, 2.6, 1.3) },
  { ad: '11', tur: 'goz', ben: 'Aldric', sure: 2.4, t0: 298.7, hiz: 0.55, gece: [0.95, 0.95], isin: 3, fov: 86, kare: () => null },
  { ad: '12', tur: 'sine', ben: 'Varek', sure: 2.2, t0: 303.4, hiz: 0.5, gece: [0.95, 0.95], fov: 46, kare: yol([194.6, 63.6, 1.3], [194.2, 64.8, 1.4], [188.5, 66.0, 1.3], [188.5, 66.8, 1.3], 2.2) },
  { ad: '13', tur: 'sine', ben: 'Varek', sure: 2.6, darbe: [0.9, 309.3], hiz: 0.4, gece: [0.95, 0.95], fov: 54, sars: 0.9, kare: izle(4.4, 4.7, 6.6, 5.8, 1.4, 1.7, 2.6, 1.8) },
  { ad: '14', tur: 'sine', ben: 'Varek', sure: 2.6, t0: 313.5, hiz: 0.5, gece: [0.95, 0.95], fov: 60, kare: yol([185.5, 91.5, 1.5], [187.5, 92, 1.8], [191, 82, 3.6], [191.5, 82, 3.6], 2.6) },
  { ad: '15', tur: 'goz', ben: 'Aldric', sure: 3.0, t0: 316.6, hiz: 0.35, gece: [0.95, 0.95], isin: 3, fov: 84, kare: () => null },
  // Yetişenler
  { ad: '16', tur: 'kus', ben: 'Aldric', sure: 5.6, t0: 313.7, hiz: 0.95, gece: [0.9, 0.9], kare: kus(175, 93, 0.36, 177, 86, 0.43, 5.6) },
  { ad: '17', tur: 'sine', ben: 'Maren', sure: 2.8, t0: 317.4, hiz: 0.55, gece: [0.95, 0.9], fov: 50, kare: izle(1.1, 0.8, 5.4, 4.4, 0.8, 1.0, 2.8, 1.2, 0.5) },
  { ad: '18', tur: 'sine', ben: 'Rowan', sure: 2.4, t0: 319.6, hiz: 0.5, gece: [0.9, 0.9], takip: [1284, 1296, 1314], isin: 1, fov: 50, kare: izle(4.4, 4.2, 6.2, 5.4, 0.9, 1.1, 2.4, 1.1, 0.5) },
  { ad: '19', tur: 'goz', ben: 'Maren', sure: 3.2, darbe: [2.2, 321.65], hiz: [[0, 0.6], [1.6, 0.45], [2.2, 0.22], [3.2, 0.25]], gece: [0.9, 0.86], isin: 3, fov: 90, kare: () => null },
  { ad: '20', tur: 'sine', ben: 'Maren', sure: 2.8, darbe: [0.7, 321.7], hiz: 0.3, gece: [0.86, 0.84], fov: 56, sars: 1.2, kare: izle(5.3, 5.7, 7.6, 6.4, 1.5, 1.9, 2.8, 1.6) },
  { ad: '21', tur: 'sine', ben: 'Varek', sure: 2.6, t0: 323.0, hiz: 0.5, gece: [0.8, 0.76], fov: 52, kare: izle(4.2, 4.5, 5.6, 5.0, 1.3, 1.5, 2.6, 1.9, 0.5) },
  { ad: '22', tur: 'sine', ben: 'Varek', sure: 2.8, t0: 326.9, hiz: 0.6, gece: [0.66, 0.58], takip: [1067, 1069, 1071], isin: 1, fov: 50, kare: izle(1.9, 1.75, 4.0, 5.4, 1.1, 1.4, 2.8, 0.9, 0.5) },
  // Şafak
  { ad: '23', tur: 'sine', ben: 'Aldric', sure: 3.4, t0: 340.6, hiz: 0.5, gece: [0.46, 0.34], fov: 36, kare: yol([187.6, 66.8, 2.8], [189.0, 66.8, 2.7], [192.2, 72.6, 0.8], [192.4, 72.6, 0.8], 3.4) },
  { ad: '24', tur: 'sine', ben: 'Aldric', sure: 6.4, t0: 343, hiz: 0.7, gece: [0.34, 0.2], fov: 60, kare: yol([184, 63, 1.8], [182, 60, 5.2], [192, 78, 3.5], [192, 79, 5.0], 6.4) },
];
let b = 0; for (const c of CEKIM) { c.bolum = 0; c.isik = { gece: c.gece[0] }; c.bas = +b.toFixed(3); b += c.sure; if (c.darbe) c.t0 = c.darbe[1] - entegre(c.hiz, c.darbe[0]); c.t0 = +c.t0.toFixed(3); }
export const SURE = +b.toFixed(3);
export const YAYIN = {
  cikti: 'vowguard_theycame_reels_1080x1920', ses: 'yayin5', modul: 'spiker5', sinema: true,
  soz: [['01', 1, 0.2], ['02', 2, 4.8], ['03', 3, 10.8], ['04', 3, 15.5], ['05', 2, 19.5], ['06', 3, 23.95], ['07', 3, 28.1], ['08', 3, 36.3], ['09', 2, 40.9], ['10', 2, 42.7], ['11', 2, 46.5], ['12', 1, 50.0], ['13', 1, 54.5], ['14', 2, 60.8], ['15', 2, 65.9], ['16', 3, 69.9]],
  taraf: [], sohbet: [], tekrar: [], gecis: [], son: [1e9, ''],
  kart: [[4.6, 7.2, 'Morning'], [18.9, 21.6, 'Nightfall'], [65.8, 68.0, 'Dawn']], bitis: [72.0, 'Who would come for you?', 'Vowguard'],
  harita: { ad: '16', birlik: [{ ad: 'Maren', alt: '40 riders', renk: '#ffe03a' }, { ad: 'Rowan', alt: '46 soldiers', renk: '#ffffff' }], hedef: { x: 192.3, z: 80, ad: 'Aldric', alt: 'under attack', renk: '#5b9bff' } },
  parla: [[36.1, 0.3], [56.4, 0.6]], gum: [[36.1, -4], [56.4, 0]], yuksel: [[28.0, 1.6], [56.4, 2.2]], korna: [[25.4, -8], [45.7, -4], [49.0, -8]], zafer: 1e9,
  muzik: { vurus: 56.4, k: 36, gerilim: 45.6, kes: [[0, 4.3, 0.55], [40.3, 45.5, 0.22], [55.95, 56.36, 0.15], [65.2, 75.4, 0.75]] },
  davul: [[10.4, 18.6, 1], [28.0, 40.2, 2], [49.0, 55.9, 2], [57.4, 65.2, 1]],
  savas: [[0, 4.4, -20], [28.0, 43.0, -13], [54.0, 65.0, -14]], ruzgar: [[4.3, 28.2, -21], [43.2, 49.2, -20], [65.0, 75.4, -22]], adim: [[10.4, 16.0, 'yuru'], [28.2, 30.6, 'kos'], [49.0, 56.2, 'at'], [62.6, 65.6, 'kos']],
};
