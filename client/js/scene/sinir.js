// Bölge sınırının biçimi: bölgelerin kenar yolları (sunucudan, hiç değişmez) → krallığın topraklarını saran yumuşak halkalar.
// Yalnız çizim içindir; bölge seçimi, yol bulma ve sahiplik eski köşeli kenarlarla çalışır.
//   kenarlar(kita, OLCEK)  her kenar eşit aralıklı noktalara bölünür: iki komşu aynı noktaları kullanır, çizgileri hep eşlik eder
//   halkalar(kenar, benim) toprağın çevresi, toprak hep solda: [{ P: [x, y…], E: [kenar no…], delik }]
//   parcala(halka, tur)    türü aynı olan ardışık dilimler → çizgi ağının yolu { n, k, ic, pay, x0…y1, tur, no }
const ARA = 80;            // dünya pikseli: yumuşatmanın nokta aralığı
const TUR = 2;             // [1 2 1] süzgecinin tekrarı: köşe yaklaşık bir asker boyu yuvarlanır
const DILIM = 40;          // bir parçadaki en çok nokta: ekran dışındaki dilim çizilmez

export function icinde(x, y, poly) {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ic = !ic;
  }
  return ic;
}

/** Yolu eşit aralıklı noktalara böler; uçlar yerinde kalır, ters yönden bölünse de aynı noktalar çıkar */
function bol(yol, olcek) {
  let boy = 0;
  const m = [0];
  for (let i = 1; i < yol.length; i++) m.push(boy += Math.hypot(yol[i][0] - yol[i - 1][0], yol[i][1] - yol[i - 1][1]) * olcek);
  const n = Math.max(1, Math.round(boy / ARA)), P = [];
  for (let i = 0, j = 1; i <= n; i++) {
    const s = (boy * i) / n;
    while (j < yol.length - 1 && m[j] < s) j++;
    const t = m[j] > m[j - 1] ? (s - m[j - 1]) / (m[j] - m[j - 1]) : 0;
    P.push((yol[j - 1][0] + (yol[j][0] - yol[j - 1][0]) * t) * olcek, (yol[j - 1][1] + (yol[j][1] - yol[j - 1][1]) * t) * olcek);
  }
  return P;
}

export function kenarlar(kita, olcek) {
  const kose = new Map(), out = [];
  const no = (p) => { const k = `${Math.round(p[0])},${Math.round(p[1])}`; let v = kose.get(k); if (v === undefined) kose.set(k, v = kose.size); return v; };
  for (const e of kita.edges) {
    const yol = e.path;
    if (!(yol?.length > 1)) continue;
    // A bölgesi yolun solunda mı: orta parçanın iki yanına bakılır
    const i = yol.length >> 1, [ax, ay] = yol[i - 1], [bx, by] = yol[i], l = Math.hypot(bx - ax, by - ay) || 1;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = (-(by - ay) / l) * 1.5, ny = ((bx - ax) / l) * 1.5, A = kita.zones[e.zoneA].poly;
    out.push({ a: e.zoneA, b: e.zoneB, P: bol(yol, olcek), u0: no(yol[0]), u1: no(yol[yol.length - 1]), sol: icinde(mx + nx, my + ny, A) || !icinde(mx - nx, my - ny, A) });
  }
  return out;
}

/** Süzgeç + bir kez köşe kesme. E: nokta başına, o noktadan sonraki parçanın kenar numarası */
function yumusat(P, E, kapali) {
  for (let t = 0; t < TUR; t++) {
    const n = P.length / 2, Q = P.slice();
    for (let i = kapali ? 0 : 1; i < (kapali ? n : n - 1); i++) {
      const a = ((i + n - 1) % n) * 2, b = ((i + 1) % n) * 2;
      Q[i * 2] = (P[a] + 2 * P[i * 2] + P[b]) / 4; Q[i * 2 + 1] = (P[a + 1] + 2 * P[i * 2 + 1] + P[b + 1]) / 4;
    }
    P = Q;
  }
  const n = P.length / 2, Q = [], F = [];
  if (!kapali) { Q.push(P[0], P[1]); F.push(E[0]); }
  for (let i = 0; i < (kapali ? n : n - 1); i++) {
    const a = i * 2, b = ((i + 1) % n) * 2, x = P[b] - P[a], y = P[b + 1] - P[a + 1];
    Q.push(P[a] + x / 4, P[a + 1] + y / 4, P[a] + (x * 3) / 4, P[a + 1] + (y * 3) / 4); F.push(E[i], E[i]);
  }
  if (!kapali) { Q.push(P[P.length - 2], P[P.length - 1]); F.push(E[n - 2]); }
  return { P: Q, E: F };
}

/** Kapalı ya da açık çokgen [[x, y]…] → yumuşak nokta dizisi [x, y…] */
export function yumusakPoly(poly, olcek) {
  const P = bol([...poly, poly[0]], olcek);
  P.length -= 2;
  return P.length < 8 ? P : yumusat(P, new Array(P.length / 2).fill(0), true).P;
}

/** benim(bölge no) → doğruysa toprak bizim. Uçları ucuna eklenen kenarlardan kapalı halkalar */
export function halkalar(kenar, benim) {
  const bas = new Map(), sira = [];
  for (let i = 0; i < kenar.length; i++) {
    const e = kenar[i], a = benim(e.a), b = e.b >= 0 && benim(e.b);
    if (a === b) continue;
    const ileri = a === e.sol, y = { i, ileri, u0: ileri ? e.u0 : e.u1, u1: ileri ? e.u1 : e.u0, z: a ? e.a : e.b, var: true };
    sira.push(y);
    const L = bas.get(y.u0); if (L) L.push(y); else bas.set(y.u0, [y]);
  }
  const out = [];
  for (const ilk of sira) {
    if (!ilk.var) continue;
    let P = [], E = [], y = ilk;
    while (y) {
      y.var = false;
      const q = kenar[y.i].P, n = q.length / 2;
      for (let j = 0; j < n - 1; j++) { const o = (y.ileri ? j : n - 1 - j) * 2; P.push(q[o], q[o + 1]); E.push(y.i); }
      if (y.u1 === ilk.u0) break;
      // Yalnız köşeden değen iki toprak: aynı bölgenin kenarıyla sürer, halka kendini kesmez
      const L = bas.get(y.u1) || [], z = y.z;
      y = L.find((o) => o.var && o.z === z) || L.find((o) => o.var);
    }
    if (E.length < 4) continue;
    ({ P, E } = yumusat(P, E, true));
    let alan = 0;
    for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n; alan += P[i] * P[j + 1] - P[j] * P[i + 1]; }
    out.push({ P, E, alan });
  }
  return out;
}

const ISIMA = 300;         // toprak ışımasının en geniş hâli, dünya pikseli
/** Her noktadan içeri ne kadar gidilebilir: karşıdan gelen ışımayla ortada buluşana kadar (köşede ve dar boyunda üst üste binmez) */
function pay(P) {
  const n = P.length / 2, d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 2, a = ((i + n - 1) % n) * 2, b = ((i + 1) % n) * 2, x = P[o], y = P[o + 1], tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
    let en = ISIMA;
    for (let j = 0; j < n; j++) {
      const ux = P[j * 2] - x, uy = P[j * 2 + 1] - y, ic = ux * nx + uy * ny;
      if (ic > 1) { const r = (ux * ux + uy * uy) / (2 * ic); if (r < en) en = r; }
    }
    d[i] = en;
  }
  return d;
}

/** Çizgi ağının yolu. ic: noktadan içeri (sola) birim yön; pay: o noktada ışımanın en çok varacağı yer */
function yol(P, bas, son, kapali, boy0, D) {
  const N = P.length / 2, n = son - bas + 1, k = new Float32Array(n * 5), ic = new Float32Array(n * 3), pay = D && new Float32Array(n);
  const y = { n, k, ic, pay, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, boy: boy0 };
  for (let j = 0; j < n; j++) {
    const i = bas + j, o = (i % N) * 2, a = kapali ? ((i + N - 1) % N) * 2 : Math.max(0, i - 1) * 2, b = kapali ? ((i + 1) % N) * 2 : Math.min(N - 1, i + 1) * 2;
    const px = P[o], py = P[o + 1], ux = px - P[a], uy = py - P[a + 1], vx = P[b] - px, vy = P[b + 1] - py, ul = Math.hypot(ux, uy) || 1, vl = Math.hypot(vx, vy) || 1;
    let nx = -(uy / ul + vy / vl), ny = ux / ul + vx / vl;
    const l = Math.hypot(nx, ny) || 1, uz = Math.min(1.35, 2 / l);
    nx /= l; ny /= l;
    k[j * 5] = px; k[j * 5 + 1] = py; k[j * 5 + 2] = nx * uz; k[j * 5 + 3] = ny * uz; k[j * 5 + 4] = y.boy;
    ic[j * 3] = nx * uz; ic[j * 3 + 1] = ny * uz; ic[j * 3 + 2] = 1e4;
    if (D) pay[j] = D[i % N];
    if (j < n - 1) y.boy += vl;
    if (px < y.x0) y.x0 = px; if (px > y.x1) y.x1 = px;
    if (py < y.y0) y.y0 = py; if (py > y.y1) y.y1 = py;
  }
  return y;
}

/** tur(kenar no) → tür. Tek türlü halka da dilimlenir */
export function parcala(h, tur) {
  const { P, E } = h, N = E.length, T = E.map(tur), D = pay(P), out = [];
  let bas = 0;
  while (bas < N && T[bas] === T[(bas + N - 1) % N]) bas++;          // türün değiştiği yerden başla: dilim halkanın dikişinde bölünmez
  if (bas === N) bas = 0;
  for (let i = bas, boy = 0; i < bas + N;) {
    const t = T[i % N], e = E[i % N];
    let j = i;
    while (j < bas + N && T[j % N] === t && j - i < DILIM && (t !== 'ortak' || E[j % N] === e)) j++;
    const y = yol(P, i, j, true, boy, D);
    y.tur = t; y.no = e; boy = y.boy; out.push(y); i = j;
  }
  return out;
}

/** Tek kenarın yumuşak yolu; uçları yerinde kalır (sahipsiz ve iç sınırlar) */
export function kenarYolu(e) {
  const n = e.P.length / 2;
  if (n < 3) return yol(e.P, 0, n - 1, false, 0);
  const { P } = yumusat(e.P, new Array(n).fill(0), false);
  return yol(P, 0, P.length / 2 - 1, false, 0);
}

/** Halkaların içi, üçgen listesi (earcut: Phaser.Geom.Polygon.Earcut). Delik, kendisini saran halkadan oyulur */
export function doldur(H, earcut) {
  const art = [], dis = H.filter((h) => h.alan > 0).map((h) => ({ h, poly: null, delik: [] }));
  for (const d of H) if (d.alan <= 0) {
    let en = null;
    for (const o of dis) { o.poly ||= Array.from({ length: o.h.P.length / 2 }, (_, i) => [o.h.P[i * 2], o.h.P[i * 2 + 1]]); if (icinde(d.P[0], d.P[1], o.poly) && (!en || o.h.alan < en.h.alan)) en = o; }
    en?.delik.push(d);
  }
  for (const o of dis) {
    const P = o.h.P.slice(), bas = [];
    for (const d of o.delik) { bas.push(P.length / 2); for (const v of d.P) P.push(v); }
    for (const i of earcut(P, bas.length ? bas : null)) art.push(P[i * 2], P[i * 2 + 1]);
  }
  return Float32Array.from(art);
}
