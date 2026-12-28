// Formasyon yuvaları (istemci önizlemesi). server/blitz.js → computeTacticalSlots ile aynı kural:
// biri değişirse diğeri de değişmeli; server/test/formation_parity.test.js ikisini karşılaştırır.
const FORM_ISO_Y = 0.82;
const BASE_KINDS = new Set(['archer', 'knight', 'soldier', 'paladin']);

/**
 * Yürüyüş yuvaları (server/blitz.js → computeMarchSlots ile aynı hesap): ordu şu anki duruşuyla hedefe kaydırılır. Birim yeri curX, curY.
 * Dönen dizinin biçimi computeTacticalSlots'unkiyle aynıdır.
 */
export function computeMarchSlots(units, cx, cy, fwdX, fwdY, { scale = 1 } = {}) {
  const l = Math.hypot(fwdX, fwdY) || 1, fx = fwdX / l, fy = fwdY / l, n = units.length, R = (60 + 14 * Math.sqrt(n)) * scale, out = [];
  let mx = 0, my = 0, core = null, best = Infinity;
  for (const u of units) { mx += u.curX / n; my += u.curY / n; }
  for (const u of units) { const d = Math.hypot(u.curX - mx, (u.curY - my) / FORM_ISO_Y); if (d < best) { best = d; core = u; } }
  let bx = 0, by = 0, k = 0, lat = 0, dep = 0;
  for (const u of units) if (Math.hypot(u.curX - core.curX, (u.curY - core.curY) / FORM_ISO_Y) <= 2 * R) { bx += u.curX; by += u.curY; k++; }
  bx /= k; by /= k;
  for (const u of units) {
    const dx = u.curX - bx, dy = u.curY - by, d = Math.hypot(dx, dy / FORM_ISO_Y), f = d > R ? (R / d) * (1 - 0.4 * ((u.id * 0.618) % 1)) : 1;
    out.push({ id: u.id, kind: u.kind, role: '', fx, fy, wx: cx + dx * f, wy: cy + dy * f });
    lat = Math.max(lat, Math.abs(dy * f / FORM_ISO_Y * fx - dx * f * fy)); dep = Math.max(dep, dx * f * fx + dy * f / FORM_ISO_Y * fy);
  }
  out.arcInfo = { cx, cy, fx, fy, frontDep: dep + 12 * scale, halfW: Math.max(38, lat + 18) };
  return out;
}

/** Yuva dizisi döner: { id, kind, role, wx, wy, fx, fy }; dizinin arcInfo alanı ön cephe yayı içindir. */
export function computeTacticalSlots(units, cx, cy, fwdX, fwdY, { tight = false, scale = 1 } = {}) {
  const fLen = Math.hypot(fwdX, fwdY) || 1;
  const fx = fwdX / fLen, fy = fwdY / fLen;
  const rightX = -fy, rightY = fx;
  const front = [], flanks = [], back = [], heroes = [];
  for (const u of units) {
    if (!BASE_KINDS.has(u.kind)) heroes.push(u);
    else if (u.kind === 'archer') back.push(u);
    else if (u.kind === 'knight') flanks.push(u);
    else front.push(u);
  }
  const byId = (a, b) => a.id - b.id;
  front.sort((a, b) => (a.kind === 'paladin' ? 0 : 1) - (b.kind === 'paladin' ? 0 : 1) || byId(a, b));
  back.sort(byId); flanks.sort(byId); heroes.sort(byId);

  const sp = (tight ? 15.5 : 16.5) * scale;
  const rowSp = 15.5 * scale;
  const knightSp = 19.5 * scale;
  const lineGap = (tight ? 4 : 6) * scale;

  const colsFor = (n) => (n <= 0 ? 0 : Math.min(n, Math.max(5, Math.ceil(Math.sqrt(n * 2.5)))));
  const layers = [];
  const addRows = (arr, role) => {
    const cols = colsFor(arr.length);
    for (let i = 0; i < arr.length; i += cols) {
      const row = [];
      arr.slice(i, i + cols).forEach((u, k) => (k % 2 === 0 ? row.push(u) : row.unshift(u)));
      layers.push({ row, role });
    }
  };
  addRows(heroes, 'command');
  addRows(front, 'front');
  addRows(back, 'back');

  const depths = [];
  let cursor = 0;
  layers.forEach((l, i) => {
    if (i > 0) cursor -= rowSp + (layers[i - 1].role !== l.role ? lineGap : 0);
    depths.push(cursor);
  });
  const shift = -cursor * 0.5;

  const out = [];
  let maxLat = sp * 0.6, coreCols = 0;
  const put = (u, role, lat, dep) => {
    maxLat = Math.max(maxLat, Math.abs(lat));
    out.push({
      id: u.id, kind: u.kind, role, fx, fy,
      wx: cx + rightX * lat + fx * dep,
      wy: cy + (rightY * lat + fy * dep) * FORM_ISO_Y,
    });
  };
  layers.forEach((l, i) => {
    coreCols = Math.max(coreCols, l.row.length);
    l.row.forEach((u, j) => put(u, l.role, (j - (l.row.length - 1) / 2) * sp, depths[i] + shift));
  });
  const lead = layers.length ? depths[0] + shift : 0;
  const wingBase = coreCols > 0 ? (coreCols - 1) * 0.5 * sp + knightSp : knightSp * 0.5;
  flanks.forEach((u, i) => {
    const rank = Math.floor(i / 2);
    put(u, 'flank', (i % 2 === 0 ? 1 : -1) * (wingBase + (rank % 2) * knightSp), lead - Math.floor(rank / 2) * knightSp);
  });
  out.arcInfo = { cx, cy, fx, fy, frontDep: lead + 12 * scale, halfW: Math.max(38, maxLat + 18) };
  return out;
}
