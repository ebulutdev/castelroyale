// Komutan gözü: vuruş tespiti (sunucu). Koni, görüş hattı ve en yakın yapı burada; hasar fp_combat.js'tedir.
// Birimler c.grid (uzamsal ızgara) üzerinden aranır. A = saldırı satırı { reach (m), cone (derece) }, ölçüler yer metresidir.
const Control = require('./control');

const BODY_PAD = 0.4;     // hedef gövdesinin yarıçapı (m)
const RAD = Math.PI / 180;
const buf = [], cands = [];
/** blitz.js structExclRadius ile aynı (mantıksal birim) */
const structRadius = (code) => (code === 99 ? 23 : code >= 11 ? 15.5 : 9.5);
/** blitz.js structLogicalCenter ile aynı */
const structCenter = (s) => {
  const o = s.code >= 11 && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o;
  return [(gx - gy) * Math.SQRT1_2 * Control.LX, (gx + gy) * Math.SQRT1_2 * Control.LY];
};

const occAt = (c, x, z) => c.cellOcc.get(`${Math.round((x + z) * Math.SQRT1_2)},${Math.round((z - x) * Math.SQRT1_2)}`);

/** (wx, wy) → (tx, ty) arasında yapı var mı? Uçların durduğu hücre ve hedefin kendisi sayılmaz. */
function lineClear(c, wx, wy, tx, ty, targetId = null) {
  const x0 = wx / Control.LX, z0 = wy / Control.LY, dx = tx / Control.LX - x0, dz = ty / Control.LY - z0;
  const n = Math.ceil(Math.hypot(dx, dz) / 0.2);
  const from = occAt(c, x0, z0)?.structId, to = targetId ?? occAt(c, x0 + dx, z0 + dz)?.structId;
  for (let i = 1; i < n; i++) {
    const o = occAt(c, x0 + dx * i / n, z0 + dz * i / n);
    if (o && o.structId !== from && o.structId !== to) return false;
  }
  return true;
}

/** Koni içindeyse sıralama puanı (nişana ve göze yakın olan küçük), değilse -1. radius: hedefin mantıksal yarıçapı (yapılar) */
function coneScore(A, u, ox, oy, tx, ty, radius) {
  const dx = (tx - ox) / Control.LX, dz = (ty - oy) / Control.LY, d = Math.hypot(dx, dz);
  if (d < 0.3) return 0;
  const body = radius ? d * Math.min(1, radius / Math.hypot(tx - ox, ty - oy)) : BODY_PAD;
  if (d - body > A.reach) return -1;
  const cos = (dx * u.fx / Control.LX + dz * u.fy / Control.LY) / (d * Control.ground(u.fx, u.fy));
  const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
  if (ang > A.cone * RAD / 2 + Math.asin(Math.min(1, body / d))) return -1;
  return Math.max(0, d - body) + ang * 1.2;
}

/** Koni içindeki düşman birimler, nişana yakınlık sırasıyla: [{ o, s }]. Dizi yeniden kullanılır, saklama. */
function unitsInCone(c, u, A, ox, oy) {
  cands.length = 0;
  c.grid.query(ox, oy, (A.reach + BODY_PAD) * Control.LX, buf);
  for (const o of buf) {
    if (o.hp <= 0 || !c.units.has(o.id) || !c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) continue;
    const s = coneScore(A, u, ox, oy, o.wx, o.wy, 0);
    if (s >= 0 && lineClear(c, ox, oy, o.wx, o.wy)) cands.push({ o, s });
  }
  buf.length = 0;
  return cands.sort((a, b) => a.s - b.s);
}

/** Konideki en yakın düşman yapı ya da in: { owner, st } | { den } (+ x, y, radius) */
function nearestStructure(c, u, A, ox, oy) {
  let best = null, bestS = Infinity;
  const reach = (A.reach + 3) * Control.LX;          // kale yarıçapı payıyla kaba eleme
  for (const p of c.players.values()) {
    if (p.eliminatedAt || !c._isHostile(u.ownerId, u.teamId, p.id, p.teamId)) continue;
    for (const st of p.structures) {
      if (st.hp <= 0) continue;
      const [x, y] = structCenter(st);
      if (Math.abs(x - ox) > reach || Math.abs(y - oy) > reach) continue;
      const radius = structRadius(st.code), s = coneScore(A, u, ox, oy, x, y, radius);
      if (s >= 0 && s < bestS && lineClear(c, ox, oy, x, y, st.id)) { bestS = s; best = { owner: p, st, x, y, radius }; }
    }
  }
  for (const den of c.wolfDens) {
    if (den.destroyed || den.hp <= 0) continue;
    const s = coneScore(A, u, ox, oy, den.denWx, den.denWy, 22);
    if (s >= 0 && s < bestS && lineClear(c, ox, oy, den.denWx, den.denWy)) { bestS = s; best = { den, x: den.denWx, y: den.denWy, radius: 22 }; }
  }
  return best;
}

module.exports = { BODY_PAD, lineClear, coneScore, unitsInCone, nearestStructure, structCenter, structRadius };
