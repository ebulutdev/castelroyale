// Kule İttifakı — SAVAŞ SİSİ ve SINIR BOYU ZİNCİRLEME GÖZCÜ ROTALARI
//
// Rakip yarı saha 12 bulut parçasıyla örtülüdür: ekran hizalı 3 sütun × 4 satır (u = x − y yatay,
// v = x + y dikey; nehir v = 36). Koordinatlar oyuncunun bakış çerçevesindedir (rakip kulesi 7,7).
// İzci bulutun içine/üstüne girmez: köprüden geçer, çimenin bittiği sis sınırında durup gözetler,
// parça açılınca kampa dönmeden açık çimenin içinden bir sonraki kapalı parçanın sınırına geçer.
// Yürüyüş rotası yalnız açık parçalar ve köprülerden geçer (Dijkstra). İki komşu açık parça her zaman
// dışbükey bir dikdörtgen oluşturur; bu yüzden düz çizgiler kapalı bulutun üstüne basmaz.
const COLS = [[-24, -8], [-8, 8], [8, 24]];
const ROWS = [[-19.5, -6.5], [-6.5, 6], [6, 20.5], [20.5, 34.75]];

const PATCHES = [];
for (let r = 0; r < ROWS.length; r++) {
  for (let c = 0; c < COLS.length; c++) {
    const [u0, u1] = COLS[c];
    const [v0, v1] = ROWS[r];
    const uc = (u0 + u1) / 2;
    const vc = (v0 + v1) / 2;
    PATCHES.push({
      i: PATCHES.length, r, c, u0, u1, v0, v1, uc, vc,
      x: (uc + vc) / 2, y: (vc - uc) / 2,
    });
  }
}

const ORDER = [9, 11, 10, 6, 8, 3, 5, 0, 2, 1, 4, 7];
const TOWER_PATCH = 7;
const SHIFT = 22;

// Katman kilidi: 0 = nehir kıyısı ve kanatlar, 1 = kule arkası (4), 2 = rakip kulesi (7 - her zaman en son)
const GATE = { 9: 0, 11: 0, 10: 0, 6: 0, 8: 0, 3: 0, 5: 0, 0: 0, 2: 0, 1: 0, 4: 1, 7: 2 };

function uvToOwn(u, v) {
  return { x: (u + v) / 2 - SHIFT, y: (v - u) / 2 - SHIFT };
}
function ownToUv(pt) {
  return { u: pt.x - pt.y, v: pt.x + pt.y + 2 * SHIFT };
}
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Köprü düğümleri: Güney (kendi kıyımız) ve Kuzey (rakip kıyıda bulutun hemen önündeki çimen şeridi)
const BRIDGE_NODES = [
  { patch: 9, s: uvToOwn(-10, 38.8), n: uvToOwn(-10, 34.55) }, // Sol köprü -> Parça 9 sınırı
  { patch: 11, s: uvToOwn(10, 38.8), n: uvToOwn(10, 34.55) }, // Sağ köprü -> Parça 11 sınırı
];

function patchAtUv(u, v) {
  for (const p of PATCHES) if (u >= p.u0 && u < p.u1 && v >= p.v0 && v < p.v1) return p.i;
  return -1;
}

/** Bakış çerçevesindeki (x, y) noktasının parçası (yoksa -1). */
function patchAt(x, y) {
  return patchAtUv(x - y, x + y);
}

function orthoNeighbors(i) {
  const p = PATCHES[i];
  const out = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = p.r + dr;
    const nc = p.c + dc;
    if (nr >= 0 && nr < 4 && nc >= 0 && nc < 3) out.push(nr * 3 + nc);
  }
  return out;
}

/** Açık `src` parçasının içinden kapalı `target` parçasının sınırına bakan güvenli gözetleme noktası */
function borderVantage(srcIdx, targetIdx) {
  const s = PATCHES[srcIdx];
  const t = PATCHES[targetIdx];
  let u = t.uc;
  let v = t.vc;
  if (s.r === t.r + 1) v = t.v1 + 1.45; // Güneyden kuzeydeki buluta bakış
  else if (s.r === t.r - 1) v = t.v0 - 1.45; // Kuzeyden güneydeki buluta bakış
  else if (s.c === t.c - 1) u = t.u0 - 1.75; // Soldan sağdaki buluta bakış
  else if (s.c === t.c + 1) u = t.u1 + 1.75; // Sağdan soldaki buluta bakış
  return { stand: uvToOwn(u, v), lookAt: uvToOwn(t.uc, t.vc) };
}

/**
 * Sadece AÇIK parçalar ve köprüler üzerinden güvenli yürüyüş rotası (Dijkstra).
 * İzci asla kapalı bulutların üstünden geçmez.
 */
function safeRoute(fromPos, goalPos, goalHostPatch, openSet) {
  // Düğümler: 0..11 = açık parça merkezleri, 12=SolKuzey, 13=SolGüney, 14=SağKuzey, 15=SağGüney, 16=START, 17=GOAL
  const pts = new Array(18).fill(null);
  for (let i = 0; i < 12; i++) if (openSet.has(i)) pts[i] = uvToOwn(PATCHES[i].uc, PATCHES[i].vc);
  pts[12] = BRIDGE_NODES[0].n;
  pts[13] = BRIDGE_NODES[0].s;
  pts[14] = BRIDGE_NODES[1].n;
  pts[15] = BRIDGE_NODES[1].s;
  pts[16] = { x: fromPos.x, y: fromPos.y };
  pts[17] = { x: goalPos.x, y: goalPos.y };

  const adj = Array.from({ length: 18 }, () => []);
  const link = (a, b) => {
    if (!pts[a] || !pts[b]) return;
    const w = dist(pts[a], pts[b]);
    adj[a].push([b, w]);
    adj[b].push([a, w]);
  };

  // Açık komşu parçalar arası bağlantılar (+ 2x2 açık köşelerde çapraz geçiş)
  for (let i = 0; i < 12; i++) {
    if (!openSet.has(i)) continue;
    for (const nb of orthoNeighbors(i)) if (nb > i && openSet.has(nb)) link(i, nb);
    const p = PATCHES[i];
    for (const [dr, dc] of [[1, 1], [1, -1]]) {
      const nr = p.r + dr;
      const nc = p.c + dc;
      if (nr < 4 && nc >= 0 && nc < 3) {
        const diag = nr * 3 + nc;
        if (openSet.has(diag) && openSet.has(p.r * 3 + nc) && openSet.has(nr * 3 + p.c)) link(i, diag);
      }
    }
  }

  // Köprü bağlantıları
  link(12, 13);
  link(14, 15);
  link(13, 15);
  if (openSet.has(9)) link(9, 12);
  if (openSet.has(11)) link(11, 14);

  // START (16) bağlantısı
  const fUv = ownToUv(fromPos);
  let curP = -1;
  if (fUv.v > 35.4) {
    link(16, 13);
    link(16, 15); // Kendi yakamızdayız
  } else {
    curP = patchAtUv(fUv.u, fUv.v);
    if (curP >= 0 && openSet.has(curP)) {
      link(16, curP);
      // Komşu açık dikdörtgenlerin birleşimi dışbükeydir: merkeze geri dönmeden doğrudan geçebilir
      for (const nb of orthoNeighbors(curP)) if (openSet.has(nb)) link(16, nb);
    } else {
      link(16, dist(fromPos, pts[12]) < dist(fromPos, pts[14]) ? 12 : 14);
    }
  }

  // GOAL (17) bağlantısı
  if (goalHostPatch === 'bridge9') link(17, 12);
  else if (goalHostPatch === 'bridge11') link(17, 14);
  else if (goalHostPatch === 'own') {
    link(17, 13);
    link(17, 15);
    if (fUv.v > 35.4) link(16, 17); // zaten kendi kıyımızdaysak doğrudan kampa
  } else if (typeof goalHostPatch === 'number' && openSet.has(goalHostPatch)) {
    link(17, goalHostPatch);
    // Aynı veya bitişik açık parçadaysak ara merkeze uğramadan dümdüz sınıra yürü
    if (curP === goalHostPatch || (curP >= 0 && orthoNeighbors(curP).includes(goalHostPatch))) {
      link(16, 17);
    }
  }

  // Dijkstra en kısa rota
  const d = new Array(18).fill(Infinity);
  const prev = new Array(18).fill(-1);
  const vis = new Array(18).fill(false);
  d[16] = 0;
  for (let step = 0; step < 18; step++) {
    let u = -1;
    for (let i = 0; i < 18; i++) if (!vis[i] && d[i] < (u < 0 ? Infinity : d[u])) u = i;
    if (u < 0 || u === 17) break;
    vis[u] = true;
    for (const [v, w] of adj[u]) {
      if (d[u] + w < d[v]) {
        d[v] = d[u] + w;
        prev[v] = u;
      }
    }
  }
  if (!isFinite(d[17])) return null;

  const path = [];
  for (let cur = 17; cur !== -1; cur = prev[cur]) {
    const pt = pts[cur];
    if (!path.length || dist(path[path.length - 1], pt) > 0.15) path.push({ x: pt.x, y: pt.y });
  }
  path.reverse();
  return { path, totalDist: d[17] };
}

/**
 * İzci için sıradaki en yakın sınır hedefini ve güvenli yürüyüş rotasını seçer.
 * Kuleye dönmez; bulunduğu noktadan doğrudan komşu bulut sınırına zincirleme geçer.
 * Açık katman (GATE) meşgul parçalara bakılmaksızın TÜM kapalı parçalardan hesaplanır: başka izci kilidi
 * delip rakip kulesini erken açamaz. O katmanda boş hedef kalmadıysa izci aynı parçanın başka bir sınırına
 * gidip ortak gözetleme yapar (avoidPts: diğer izcilerin durduğu noktalar; üst üste binmesinler).
 */
function nextScoutPlan(fromPos, openSet, busySet, avoidPts = []) {
  let unlockedGate = Infinity;
  for (let i = 0; i < 12; i++) {
    if (!openSet.has(i) && GATE[i] < unlockedGate) unlockedGate = GATE[i];
  }
  if (!isFinite(unlockedGate)) return null;

  const crowd = (stand) => (avoidPts.some((ap) => dist(ap, stand) < 1.5) ? 25 : 0);
  const collect = (ignoreBusy) => {
    const list = [];
    for (let target = 0; target < 12; target++) {
      if (openSet.has(target) || GATE[target] !== unlockedGate) continue;
      if (!ignoreBusy && busySet.has(target)) continue;

      // 1) Köprü başından doğrudan gözetlenebilen kıyı parçaları (9 ve 11)
      for (const bn of BRIDGE_NODES) {
        if (bn.patch === target) {
          const p = PATCHES[target];
          const route = safeRoute(fromPos, bn.n, target === 9 ? 'bridge9' : 'bridge11', openSet);
          if (route) list.push({ target, lookAt: uvToOwn(p.uc, p.vc), path: route.path, totalDist: route.totalDist + crowd(bn.n) });
        }
      }
      // 2) Açık bir komşunun sınırından gözetlenebilen parçalar
      for (const src of orthoNeighbors(target)) {
        if (!openSet.has(src)) continue;
        const { stand, lookAt } = borderVantage(src, target);
        const route = safeRoute(fromPos, stand, src, openSet);
        if (route) list.push({ target, lookAt, path: route.path, totalDist: route.totalDist + crowd(stand) });
      }
    }
    return list;
  };

  // Önce boş hedef ara; kalmadıysa aynı katmandaki parçaya ortak gözetlemeye git
  let pool = collect(false);
  if (!pool.length) pool = collect(true);
  if (!pool.length) return null;

  pool.sort((x, y) => x.totalDist - y.totalDist);
  const best = pool[0];
  return { patch: best.target, path: best.path, lookAt: best.lookAt };
}

/** Tüm bulutlar açıldığında izciyi bulunduğu yerden köprü üzerinden kampa döndürür */
function homePath(fromPos, campPos, openSet) {
  const route = safeRoute(fromPos, campPos, 'own', openSet);
  return route ? route.path : [{ ...fromPos }, { ...campPos }];
}

module.exports = { PATCHES, ORDER, TOWER_PATCH, SHIFT, patchAt, nextScoutPlan, homePath };
