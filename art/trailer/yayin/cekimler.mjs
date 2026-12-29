// 40 sn'lik geri dönüş maçı (tohum 231, 2 krallık). bas/sure: videonun saniyesi. hiz: [[çekim sn, hız]…]; bitis verilirse t0 ondan geriye hesaplanır.
export const KAYIT = 'C:/Users/pc/kule-yayin/k231.json';
const LX = 13.5765, LY = 9.6, m = (x, y) => [x / LX, y / LY];
const yum = (a, b, k) => { k = Math.min(1, Math.max(0, k)); return a + (b - a) * k * k * (3 - 2 * k); };
/** Bir noktanın çevresinde dönen kamera (metre); a radyan, 0 = güney (+z) */
const don = ([cx, cz], r0, r1, a0, a1, h0, h1, by, S) => (v) => { const k = v / S, a = a0 + (a1 - a0) * k, r = yum(r0, r1, k); return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, y: h0 + (h1 - h0) * k, bx: cx, by, bz: cz }; };
const donKur = (...a) => `((v) => { const yum = ${yum}; return (${don})(...${JSON.stringify(a)})(v); })`;
const SARI = m(931, 238), DARBE = m(801, 370);
export const entegre = (h, S) => { if (typeof h === 'number') return h * S; let t = 0; for (let i = 0; i < Math.round(S * 60); i++) t += hizAt(h, i / 60) / 60; return t; };
export const hizAt = (h, v) => { if (typeof h === 'number') return h; const i = h.findIndex((q) => q[0] > v); if (i < 0) return h.at(-1)[1]; if (!i) return h[0][1]; const [a, x] = h[i - 1], [b, y] = h[i], k = (v - a) / (b - a), e = k * k * (3 - 2 * k); return x + (y - x) * e; };
export const CEKIM = [
  { ad: '01', tur: 'kus', bolum: 0, bas: 0, sure: 4.3, darbe: [1.75, 126.0], hiz: [[0, 1.2], [1.6, 1.2], [2.1, 0.45]], kare: (v) => ({ x: 650 + 20 * v / 4.3, y: 655 + 62 * v / 4.3, z: 1.95 - 0.6 * v / 4.3 }) },
  { ad: '02', tur: 'goz', bolum: 0, bas: 4.3, sure: 4.3, bitis: 130.82, hiz: [[0, 1.1], [0.8, 0.5], [1.5, 0.5], [2.1, 1.35], [3.3, 1.2], [3.8, 0.5]], fov: 86, isin: 0.2, kare: () => null },
  { ad: '03', tur: 'kus', bolum: 0, bas: 8.6, sure: 3.0, t0: 160.4, hiz: 1.15, kare: (v) => ({ x: 668, y: 760, z: 1.15 + 0.2 * v }) },
  { ad: '04', tur: 'kus', bolum: 1, bas: 11.6, sure: 1.9, t0: 265.6, hiz: 1.4, kare: (v) => ({ x: 1035, y: 420, z: 1.75 - 0.2 * v }) },
  { ad: '05', tur: 'sine', bolum: 1, bas: 13.5, sure: 1.9, t0: 294.6, hiz: 0.42, fov: 58, kare: (v, Y, g) => { const x = g.x / 13.5765, z = g.y / 9.6; return { x: x + 2.2 + v * 0.5, z: z - 6.4 + v * 0.4, y: 1.5, bx: x, by: 1.6, bz: z }; } },
  { ad: '06a', tur: 'goz', bolum: 1, bas: 15.4, sure: 1.8, t0: 297.5, hiz: 0.95, fov: 86, kare: (v, Y) => { const h = Y.konum(Y.rakip(Y.mt), Y.mt), g = Y.hedef; if (!h || !g) return null; const dx = h.x / 13.5765 - g.x, dz = h.y / 9.6 - g.z; return Math.hypot(dx, dz) > 0.8 ? { yaw: Math.atan2(-dx, -dz), pitch: -0.1 } : null; } },
  { ad: '06b', tur: 'sine', bolum: 1, bas: 17.2, sure: 2.4, darbe: [1.15, 301.3], hiz: [[0, 0.8], [0.9, 0.4], [2.4, 0.4]], fov: 60, kare: (v, Y, g) => { Y.rk ||= Y.rakip(Y.mt); const r = Y.konum(Y.rk, Y.mt - 0.06), X = 13.5765, Z = 9.6, cx = 985 / X + Math.sin(3.7) * 5.6, cz = 452 / Z + Math.cos(3.7) * 5.6, bx = (r.x * 0.75 + g.x * 0.25) / X, bz = (r.y * 0.75 + g.y * 0.25) / Z; const n = Y.bk ||= { x: bx, z: bz }; n.x += (bx - n.x) * 0.12; n.z += (bz - n.z) * 0.12; return { x: cx + v * 0.35, z: cz, y: 1.6, bx: n.x, by: 1.5, bz: n.z }; } },
  { ad: '07', tur: 'goz', bolum: 1, bas: 19.6, sure: 5.7, darbe: [2.35, 311.0], hiz: [[0, 0.75], [1.4, 0.75], [2.2, 0.32], [4.0, 0.3], [4.8, 1]], fov: 90, kare: () => ({ yaw: -1.25, pitch: -0.06 }) },
  { ad: '08', tur: 'sine', bolum: 1, bas: 25.3, sure: 2.7, darbe: [0.9, 311.0], hiz: 0.32, fov: 66, kare: donKur(DARBE, 8.2, 7.2, 0.12, 0.34, 2.0, 2.5, 1.5, 2.7) },
  { ad: '09', tur: 'goz', bolum: 1, bas: 28.0, sure: 2.0, t0: 312.6, hiz: 1.1, fov: 88, kare: () => null },
  { ad: '10', tur: 'sine', bolum: 1, bas: 30.0, sure: 2.2, t0: 316.5, hiz: 0.9, fov: 62, kare: donKur(SARI, 11, 9.8, 0.02, 0.24, 1.5, 2.0, 2.8, 2.2) },
  { ad: '11', tur: 'sine', bolum: 1, bas: 32.2, sure: 2.7, darbe: [0.75, 318.9], hiz: [[0, 0.9], [0.6, 0.5], [2.7, 0.42]], fov: 62, kare: donKur(SARI, 10.5, 12.5, 0.12, -0.03, 1.3, 2.6, 3.0, 2.7) },
  { ad: '12', tur: 'kus', bolum: 1, bas: 34.9, sure: 1.7, t0: 319.1, hiz: 0.6, kare: (v) => ({ x: 925, y: 238, z: 1.7 - 0.12 * v }) },
  { ad: '13', tur: 'sine', bolum: 1, bas: 36.6, sure: 3.4, t0: 320.2, hiz: 0.8, fov: 60, kare: (v, Y, g) => { const c = [g.x / 13.5765, g.y / 9.6]; const q = v / 3.4, f = -0.72 - 0.3 * q, r = 4.0 - 0.7 * q; return { x: c[0] + Math.sin(f) * r, z: c[1] + Math.cos(f) * r, y: 1.25 + 0.35 * q, bx: c[0], by: 1.45, bz: c[1] }; } },
];
for (const c of CEKIM) { if (c.bitis) c.t0 = c.bitis - entegre(c.hiz, c.sure); if (c.darbe) c.t0 = c.darbe[1] - entegre(c.hiz, c.darbe[0]); c.t0 = +c.t0.toFixed(3); }
export const SURE = 40;
export const YAYIN = {
  cikti: 'vowguard_comeback_reels_1080x1920', ses: 'yayin', modul: 'spiker',
  soz: [['01', 4, .10], ['02', 3, 4.45], ['03', 1, 8.75], ['04', 2, 11.95], ['05', 2, 15.5], ['06a', 3, 19.85], ['06b', 3, 21.98], ['07', 3, 26.15], ['08', 4, 28.15], ['09', 2, 33.0], ['10', 1, 36.75]],
  taraf: [{ ad: 'Demir Bey', i: 0, renk: '#2f73ff' }, { ad: 'Kuzeyli Kurt', i: 2, renk: '#ffd91a' }],
  sohbet: [[1.2, 'rook_77', 'its over'], [2.6, 'mira', 'zero soldiers??'], [5.4, 'tactix', '1v30 lol'], [8.0, 'knightowl', 'gg'], [10.2, 'zed9', 'gg go next'], [12.8, 'mira', 'WAIT'], [14.4, 'oldbanner', 'where did that army come from'], [18.6, 'rook_77', 'HE GOT HIM'], [20.6, 'knightowl', 'no way he does it'], [22.4, 'tactix', 'WHAT'], [22.9, 'mira', 'OMGGG'], [23.6, 'zed9', '15 at once'], [26.8, 'oldbanner', 'clip it'], [29.0, 'rook_77', 'GO GO GO'], [31.4, 'knightowl', 'castle is cracking'], [33.3, 'mira', 'NOOO WAY'], [33.8, 'tactix', 'I SAID GG AT 0:08'], [35.4, 'zed9', 'greatest comeback ever'], [37.6, 'rook_77', 'from ZERO'], [38.5, 'oldbanner', 'respect']],
  tekrar: ['08'], gecis: [25.3, 28.0], parla: [[21.95, .5], [32.95, .55]], son: [37.1, 'Demir Bey wins'], atla: [11.62, 12.95, '102 seconds later'],
  gum: [[21.95, -2], [26.2, -7], [32.95, -1]], yuksel: [[21.95, 1.9], [32.95, 1.5], [11.6, .8]], korna: [[2.6, -9], [11.62, -8]], zafer: 36.55, yagmur: 8.7,
  muzik: { gerilim: 11.6, vurus: 21.95, k: 24, kes: [[21.45, 21.93]] }, davul: [],
};
