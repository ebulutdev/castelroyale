// Otomatik sur kapısı: oyuncunun duvar ve kuleleri bölgesinin iki parçası arasında geçit bırakmadıysa hattaki bir yapı
// kapı olur. Kapıdan yalnız sahibinin takımı geçer; düşman için o yapı yine engeldir, geçmek için onu (ya da hattın başka
// bir yapısını) yıkması gerekir. navgrid.js → syncStructures her yapı değişiminde çağırır; sonuç st.gate'e yazılır.
//
// st.gate bitleri (snapshot 'gt' ile istemciye gider):
//   1 kapı · 2 kapının yanındaki kule (geçen dosta dar davranır) · 4 tek hücrelik geçidin yanındaki kule (herkese dar davranır)
const GATE = 1, BESIDE_GATE = 2, BESIDE_GAP = 4;

const GATE_SPACING = 95;    // aynı iki parça arasında kapılar en az bu kadar aralıklı (mantıksal birim): uzun hatta yol uzamasın
const MIN_ROOM = 8;         // bundan küçük boşluk (hücre) ayrı bir parça sayılmaz
const BAND = 3;             // bölge sınırının dışında bakılan şerit (hücre): "dışarısı"
const BESIDE = 20;          // kapıya / geçide bu kadar yakın kuleler dar davranır
const NARROW_R = 7;         // dar davranan kulenin itme yarıçapı

const D4X = [1, -1, 0, 0], D4Y = [0, 0, 1, -1];
const key = (gx, gy) => `${gx},${gy}`;

/** Bölgenin hücreleri ve çevresindeki BAND hücrelik şerit (arazi değişmez: bölge başına bir kez) */
function regionOf(nav, zid) {
  const cache = nav._gateRegions || (nav._gateRegions = new Map());
  let cells = cache.get(zid);
  if (cells) return cells;
  const { cols, rows, cellZone } = nav, seen = new Uint8Array(nav.size);
  cells = [];
  for (let i = 0; i < nav.size; i++) if (cellZone[i] === zid) { seen[i] = 1; cells.push(i); }
  for (let step = 0, from = 0; step < BAND; step++) {
    const end = cells.length;
    for (; from < end; from++) {
      const x = cells[from] % cols, y = (cells[from] / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + D4X[d], ny = y + D4Y[d], j = ny * cols + nx;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[j]) { seen[j] = 1; cells.push(j); }
      }
    }
  }
  cache.set(zid, cells = Int32Array.from(cells));
  return cells;
}

/**
 * Karşılıklı iki savunmanın arasında tek kare boşsa orası geçittir: 10 birimlik ızgara bu dar aralığı çoğu yerde kapalı
 * sayıyordu. Yıkılan duvarın ya da kulenin yeri de böyle açılır. Yol yalnız boş inşa karelerinden geçer: arkada ikinci kat
 * sur varsa delinmez.
 */
function openGaps(nav, defs) {
  const at = new Map(defs.map((d) => [key(d.st.gx, d.st.gy), d]));
  const { cols, rows, dyn, _soft: soft, _hard: hard } = nav, done = new Set(), [O, X, Y] = nav.isoBasis;
  const cellOf = (gx, gy) => nav.toCell(O.lx + X.lx * gx + Y.lx * gy, O.ly + X.ly * gx + Y.ly * gy).idx;
  const shut = (gx, gy) => { const i = cellOf(gx, gy); return at.has(key(gx, gy)) || hard[i] === 1 || nav._isStaticBlockedIdx(i, false); };
  const joined = ({ st }) => D4X.some((dx, k) => at.has(key(st.gx + dx, st.gy + D4Y[k])));

  /** Hücre MIN_ROOM hücrelik açık bir yere mi bağlı (iki gövdenin arasındaki kırıntı değil mi)? */
  const roomy = (i) => {
    if (dyn[i]) return false;
    const q = [i];
    for (let h = 0; h < q.length && q.length < MIN_ROOM; h++) {
      const x = q[h] % cols, y = (q[h] / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + D4X[d], ny = y + D4Y[d], j = ny * cols + nx;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !dyn[j] && !q.includes(j) && !nav._isStaticBlockedIdx(j, false)) q.push(j);
      }
    }
    return q.length >= MIN_ROOM;
  };
  /** (gx, gy) karesinden, (bx, by)'ye basmadan, açık yere varan kare yolu; yoksa null */
  const wayOut = (gx, gy, bx, by) => {
    if (shut(gx, gy)) return null;
    const q = [{ gx, gy, prev: null, n: 0 }], seen = new Set([key(gx, gy), key(bx, by)]);
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      if (roomy(cellOf(c.gx, c.gy))) { const way = []; for (let k = c; k; k = k.prev) way.push(k); return way; }
      if (c.n < 5) for (let d = 0; d < 4; d++) {
        const nx = c.gx + D4X[d], ny = c.gy + D4Y[d], k = key(nx, ny);
        if (!seen.has(k) && !shut(nx, ny)) { seen.add(k); q.push({ gx: nx, gy: ny, prev: c, n: c.n + 1 }); }
      }
    }
    return null;
  };
  const clear = (i) => { dyn[i] = 0; nav.wallTeam[i] = 0; soft[i] = 0; };
  /** İki kare ortası arasındaki çizginin değdiği hücreleri aç (kenardan bitişik) */
  const carve = (a, b) => {
    const x0 = O.lx + X.lx * a.gx + Y.lx * a.gy, y0 = O.ly + X.ly * a.gx + Y.ly * a.gy, x1 = O.lx + X.lx * b.gx + Y.lx * b.gy, y1 = O.ly + X.ly * b.gx + Y.ly * b.gy;
    let last = -1;
    for (let t = 0; t <= 40; t++) {
      const px = x0 + (x1 - x0) * t / 40, py = y0 + (y1 - y0) * t / 40, i = nav.toCell(px, py).idx;
      if (i === last) continue;
      if (last >= 0 && i % cols !== last % cols && ((i / cols) | 0) !== ((last / cols) | 0)) {      // köşeden geçti: çizgiye yakın olan yan hücre de açılır
        const s1 = ((last / cols) | 0) * cols + i % cols, s2 = ((i / cols) | 0) * cols + last % cols;
        const far = (k) => { const c = nav.cellCenter(k % cols, (k / cols) | 0); return Math.hypot(c.wx - px, c.wy - py); };
        clear(far(s1) < far(s2) ? s1 : s2);
      }
      clear(i); last = i;
    }
  };

  for (const d of defs) for (let k = 0; k < 4; k++) {
    const ex = d.st.gx + D4X[k], ey = d.st.gy + D4Y[k], ek = key(ex, ey);
    if (done.has(ek) || at.has(ek)) continue;
    done.add(ek);
    const [r, l, u, b] = [at.get(key(ex + 1, ey)), at.get(key(ex - 1, ey)), at.get(key(ex, ey + 1)), at.get(key(ex, ey - 1))];
    // [iki yandaki savunma, geçidin iki ağzı]. Çapraz komşular yalnız iki düz hattın ucuysa (köşesi yıkılmış sur) geçittir;
    // çapraz dizilmiş kule hattı kapalı sayılır
    for (const [p, q, a, c, corner] of [
      [r, l, [ex, ey + 1], [ex, ey - 1]], [u, b, [ex + 1, ey], [ex - 1, ey]],
      [r, u, [ex, ey], [ex + 1, ey + 1], true], [l, b, [ex, ey], [ex - 1, ey - 1], true],
    ]) {
      if (!p || !q || (corner ? !(joined(p) && joined(q)) : shut(ex, ey))) continue;
      const w1 = wayOut(a[0], a[1], corner ? c[0] : ex, corner ? c[1] : ey), w2 = w1 && wayOut(c[0], c[1], corner ? a[0] : ex, corner ? a[1] : ey);
      if (!w2) continue;
      const way = [...w1, ...(corner ? [] : [{ gx: ex, gy: ey }]), ...w2.reverse()];
      for (let i = 1; i < way.length; i++) carve(way[i - 1], way[i]);
      for (const s of [p, q]) if (s.st.code >= 3) s.st.gate |= BESIDE_GAP;
    }
  }
}

/** Bir takımın bir bölgedeki savunması neyi neyden ayırıyor; ayrılan her çift için kapılar. Dönen: [{ defs, cells }] */
function pickGates(nav, zid, team, defs) {
  const { cols, rows, dyn, _soft: soft, _hard: hard } = nav, region = regionOf(nav, zid);
  const label = nav._gateLabel || (nav._gateLabel = new Int32Array(nav.size));
  const IN = -1, WALL = -2;
  for (const i of region) {
    if (hard[i] || nav._isStaticBlockedIdx(i, false)) continue;
    if (!dyn[i]) label[i] = IN; else if (soft[i] && defs[soft[i] - 1].team === team) label[i] = WALL;
  }
  // 1) Açık parçalar
  let rooms = 0;
  const q = [];
  for (const s of region) {
    if (label[s] !== IN) continue;
    q.length = 0; q.push(s); label[s] = ++rooms;
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % cols, y = (q[h] / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + D4X[d], ny = y + D4Y[d], j = ny * cols + nx;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && label[j] === IN) { label[j] = rooms; q.push(j); }
      }
    }
    if (q.length < MIN_ROOM) for (const i of q) label[i] = WALL;    // aradaki kırıntı: hattın parçası
  }
  // 2) Tek yapıdan geçen yol: iki parçaya birden değen her savunma tek başına adaydır (yan yana iki kapı olmasın)
  const from = new Map(), wave = [], cand = [], ways = [];
  if (rooms > 1) {
    const own = new Map();
    for (const i of region) if (label[i] === WALL && soft[i]) { const l = own.get(soft[i]); if (l) l.push(i); else own.set(soft[i], [i]); }
    const near = (i, f) => { const x = i % cols, y = (i / cols) | 0; for (let d = 0; d < 4; d++) { const nx = x + D4X[d], ny = y + D4Y[d]; if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) f(ny * cols + nx); } };
    for (const [def, cells] of own) {
      const touch = new Map();                                  // parça → yapının ona değen hücreleri
      for (const i of cells) near(i, (j) => { if (label[j] > 0) { const l = touch.get(label[j]); if (l) l.push(i); else touch.set(label[j], [i]); } });
      const ids = [...touch.keys()].sort((m, n) => m - n);
      for (let m = 0; m < ids.length; m++) for (let n = m + 1; n < ids.length; n++) {
        const prev = new Map(touch.get(ids[m]).map((i) => [i, -1])), w = [...prev.keys()], goal = new Set(touch.get(ids[n]));
        let hit = -1;
        for (let h = 0; h < w.length && hit < 0; h++) {
          const i = w[h];
          if (goal.has(i)) hit = i;
          else near(i, (j) => { if (!prev.has(j) && label[j] === WALL && (soft[j] === def || !dyn[j])) { prev.set(j, i); w.push(j); } });
        }
        if (hit < 0) continue;
        const path = [];
        for (let i = hit; i >= 0; i = prev.get(i)) path.push(i);
        ways.push({ id: `${ids[m]}:${ids[n]}`, cells: path, list: [defs[def - 1]] });
      }
    }
  }
  // 3) Kalın hat: her parçadan savunmanın içine yayıl; iki yayılma değince aralarında kapı adayı var
  for (const i of region) if (label[i] > 0) wave.push(i);
  if (rooms > 1) for (let h = 0; h < wave.length; h++) {
    const i = wave[h], x = i % cols, y = (i / cols) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + D4X[d], ny = y + D4Y[d], j = ny * cols + nx;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (label[j] === WALL) { label[j] = label[i]; from.set(j, i); wave.push(j); }
      else if (label[j] > 0 && label[j] !== label[i] && i < j) cand.push([i, j]);
    }
  }
  const out = [], at = new Map(defs.filter((d) => d.team === team).map((d) => [key(d.st.gx, d.st.gy), d]));
  const pairs = new Map();
  const seen = new Set();
  for (const [a, b] of cand) {
    const cells = [], set = new Set();
    for (let i of [a, b]) for (; from.has(i); i = from.get(i)) { cells.push(i); if (soft[i]) set.add(defs[soft[i] - 1]); }
    if (set.size) ways.push({ id: `${Math.min(label[a], label[b])}:${Math.max(label[a], label[b])}`, cells, list: [...set] });
  }
  /** Yan yana duran iki yapının ortak kenarından geçen yol: ikisi aynı hattın komşusuysa (arka arkaya iki kat değilse) tek kapı yeter */
  const lone = (list, cells) => {
    if (list.length !== 2) return list;
    const [p, q] = list, dx = q.st.gx - p.st.gx, dy = q.st.gy - p.st.gy;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return list;
    for (const { st } of list) if (at.has(key(st.gx + dy, st.gy + dx)) || at.has(key(st.gx - dy, st.gy - dx))) return list;
    const n = (d) => cells.reduce((m, i) => m + (soft[i] && defs[soft[i] - 1] === d ? 1 : 0), d.kept ? 100 : 0);
    return [n(q) > n(p) ? q : p];
  };
  for (const w of ways) {
    const { id, cells } = w, list = lone(w.list, cells);
    let score = cells.length * 10 + (w.list.length - 1) * 40, x = 0, y = 0, kept = true;
    for (const g of list) {
      const { gx, gy, code } = g.st;
      x += g.lx / list.length; y += g.ly / list.length;
      if (!g.kept) kept = false;
      score += code === 6 ? 14 : code >= 3 ? 6 : 0;            // önce duvar, sonra kule, en son mancınık
      if (!(at.has(key(gx + 1, gy)) && at.has(key(gx - 1, gy))) && !(at.has(key(gx, gy + 1)) && at.has(key(gx, gy - 1)))) score += 8;   // köşe değil düz hat
    }
    const same = id + list.map((g) => g.st.id).sort().join();
    if (kept) score -= 1000;                                    // var olan kapı yerinde kalır
    const c = { id, same, defs: list, cells, score, x, y };
    const best = pairs.get(same);
    if (!best) pairs.set(same, c); else if (score < best.score) pairs.set(same, c);
  }
  for (const c of [...pairs.values()].sort((m, n) => m.score - n.score || m.defs[0].st.id - n.defs[0].st.id)) {
    if (seen.has(c.id) && out.some((o) => o.id === c.id && Math.hypot(o.x - c.x, o.y - c.y) < GATE_SPACING)) continue;
    seen.add(c.id); out.push(c);
  }
  for (const i of region) label[i] = 0;
  return out;
}

/**
 * Yapılar damgalandıktan sonra: geçitleri aç, kapıları seç ve işaretle. defs: [{ st, team, lx, ly }] (kod 1..6).
 * mark(cell, st, team): hücreyi kapı olarak yazar. shut(cell): kapısı olan hattın kapı dışındaki hücresi.
 */
function apply(nav, defs, mark, shut) {
  nav.gateIds.clear();
  for (const d of defs) { d.kept = !!(d.st.gate & GATE); d.st.gate = 0; }
  if (!defs.length) return;
  openGaps(nav, defs);
  const groups = new Map();
  for (const d of defs) if (d.st.zoneId >= 0) groups.set(d.st.zoneId * 65536 + d.team, d);
  const gates = [];
  for (const d of groups.values()) {
    const found = pickGates(nav, d.st.zoneId, d.team, defs);
    if (!found.length) continue;
    gates.push(...found);
    for (const i of regionOf(nav, d.st.zoneId)) if (nav._soft[i] && defs[nav._soft[i] - 1].team === d.team) shut(i);
  }
  for (const g of gates) {
    for (const d of g.defs) { d.st.gate |= GATE; nav.gateIds.add(d.st.id); }
    for (const i of g.cells) if (nav._soft[i]) mark(i, defs[nav._soft[i] - 1].st, g.defs[0].team);
  }
  for (const g of gates) for (const d of defs) {
    if (d.st.code >= 3 && !(d.st.gate & GATE) && d.team === g.defs[0].team && g.defs.some((o) => Math.hypot(o.lx - d.lx, o.ly - d.ly) < BESIDE)) d.st.gate |= BESIDE_GATE;
  }
}

module.exports = { apply, GATE, BESIDE_GATE, BESIDE_GAP, NARROW_R };
