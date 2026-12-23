// Kahraman yetenekleri — oyuncunun doğru anda bastığı düğmeler.
// Tanımlar kahraman dosyasındadır (bkz. commander.js → abilities). Tür (type) başına davranış burada:
//   • 'warcry' : çevredeki dost askerler bir süre daha hızlı vurur
//   • 'breach' : kahraman seçilen yöne dalar, yolundaki düşmanlara bir kez vurur ve yana savurur
// Birim alanları: u.cryUntil (nara bitişi, sn) · u.dash { dx, dy, left, until, hit:Set } · u.staggerUntil

const cooldowns = (rec) => (rec.abilityAt || (rec.abilityAt = {}));

function abilityLeft(c, rec, id) {
  return Math.max(0, (rec?.abilityAt?.[id] || 0) - c.elapsed);
}

/** Yeteneği kullan. { ok, ability, cd } veya { error } döner. */
function useAbility(c, p, def, u, rec, id, { wx, wy } = {}) {
  const ab = def?.abilities?.[id];
  if (!ab) return { error: 'Bilinmeyen yetenek.' };
  if (!u) return { error: `${def.label} şu an savaş alanında değil.` };
  const left = abilityLeft(c, rec, id);
  if (left > 0) return { error: `${ab.label} ${Math.ceil(left)} sn sonra hazır.` };

  if (ab.type === 'warcry') {
    let count = 0;
    for (const o of c.units.values()) {
      if (o.hp <= 0 || o.teamId !== p.teamId || Math.hypot(o.wx - u.wx, o.wy - u.wy) > ab.radius) continue;
      o.cryUntil = c.elapsed + ab.dur;
      count++;
    }
    c._pushEvent({ type: 'warcry', ownerId: p.id, x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)), r: ab.radius, dur: ab.dur }, true);
    cooldowns(rec)[id] = c.elapsed + ab.cd;
    c.stats.add(p.id, 'abilities');
    c.hasBurst = true;
    return { ok: true, ability: id, cd: ab.cd, count };
  }

  if (ab.type === 'breach') {
    const tx = Number(wx), ty = Number(wy);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Dalış yönünü seç.' };
    const d = Math.hypot(tx - u.wx, ty - u.wy);
    if (d < 4) return { error: 'Biraz daha uzağa dokun.' };
    const dx = (tx - u.wx) / d, dy = (ty - u.wy) / d;
    c._clearUnitOrders(u);
    u.stance = 'aggressive';
    u.isGarrisoned = false;
    u.homeCampId = null;
    u.dash = { dx, dy, left: ab.range, until: c.elapsed + ab.range / ab.speed + 0.4, hit: new Set(), id };
    u.fx = dx; u.fy = dy;
    c._pushEvent({
      type: 'breach', ownerId: p.id, unitId: u.id,
      x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)), fx: Number(dx.toFixed(2)), fy: Number(dy.toFixed(2)),
    }, true);
    cooldowns(rec)[id] = c.elapsed + ab.cd;
    c.stats.add(p.id, 'abilities');
    c.hasBurst = true;
    return { ok: true, ability: id, cd: ab.cd };
  }
  return { error: 'Bilinmeyen yetenek.' };
}

/** Dalış hareketi (birim döngüsünden, normal yapay zekâdan önce). true = bu tik dalışla geçti. */
function tickDash(c, u, st, ab, dt) {
  const D = u.dash;
  if (!D) return false;
  const end = () => {
    u.dash = null;
    u.targetWx = u.wx; u.targetWy = u.wy;
    u.anchorWx = u.wx; u.anchorWy = u.wy;
    if (u.zoneId >= 0) u.assignedZoneId = u.zoneId;
    u.moveOrder = false;
    u.state = 'idle';
  };
  if (!ab || c.elapsed > D.until || D.left <= 0) { end(); return false; }

  // İnce adımlarla ilerle: dağ, su ve düşman duvarı dalışı durdurur
  u.moveOrder = true; // oyuncu emri: bölge sınırı serbest
  let go = Math.min(D.left, ab.speed * dt), stopped = false;
  while (go > 0.01) {
    const s = Math.min(8, go);
    const bx = u.wx, by = u.wy;
    if (!c._stepUnit(u, D.dx, D.dy, s, false) || Math.hypot(u.wx - bx, u.wy - by) < s * 0.4) { stopped = true; break; }
    go -= s; D.left -= s;
    const near = [];
    c.grid.query(u.wx, u.wy, ab.width + 12, near);
    for (const o of near) {
      if (D.hit.has(o.id) || o.hp <= 0 || !c.units.has(o.id) || !c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) continue;
      if (Math.hypot(o.wx - u.wx, o.wy - u.wy) > ab.width) continue;
      D.hit.add(o.id);
      c._applyUnitDamage(u, o, Math.round(st.dmg * ab.dmgMult), false, 'arrow', { charged: true });
      if (o.hp > 0) knock(c, u, o, D, ab);
    }
  }
  u.fx = D.dx; u.fy = D.dy;
  u.state = 'run';
  const z = c._zoneAt(u.wx, u.wy, u.zoneId);
  if (z >= 0) u.zoneId = z;
  if (stopped || D.left <= 0) end();
  c.hasBurst = true;
  return true;
}

/** Düşmanı dalış hattından yana savur (dağa, suya, duvara ya da komşu bölgeye itmez) */
function knock(c, u, o, D, ab) {
  const side = (o.wx - u.wx) * -D.dy + (o.wy - u.wy) * D.dx >= 0 ? 1 : -1;
  for (const k of [ab.knock, ab.knock * 0.5]) {
    const nx = o.wx + (-D.dy * side * 0.85 + D.dx * 0.5) * k;
    const ny = o.wy + (D.dx * side * 0.85 + D.dy * 0.5) * k;
    if (c._zoneAt(nx, ny, o.zoneId) !== o.zoneId) continue;
    if (c.nav.isTerrainBlocked(nx, ny, c.lakesFrozen) || c._findBlockingWall(o, nx, ny)) continue;
    o.wx = nx; o.wy = ny;
    break;
  }
  o.atkTimer = Math.max(o.atkTimer || 0, ab.stagger);
  o.staggerUntil = c.elapsed + ab.stagger;
}

/** Bot komutan: kalabalık çatışmada nara atar, karşısında küme varsa yarar */
function botAbilities(c, p, def, u, rec) {
  if (!u || u.dash || u.stance === 'retreat') return;
  let friends = 0;
  const foes = [];
  for (const o of c.units.values()) {
    if (o.hp <= 0) continue;
    const d = Math.hypot(o.wx - u.wx, o.wy - u.wy);
    if (d > 130) continue;
    if (o.ownerId === p.id) friends++;
    else if (o.ownerId !== 'wild' && o.zoneId === u.zoneId && c._isHostile(p.id, p.teamId, o.ownerId, o.teamId)) foes.push(o);
  }
  if (foes.length < 3 || u.state !== 'attack') return;
  for (const [id, ab] of Object.entries(def.abilities || {})) {
    if (abilityLeft(c, rec, id) > 0) continue;
    if (ab.type === 'warcry' && friends >= 5) { useAbility(c, p, def, u, rec, id); return; }
    if (ab.type === 'breach' && u.hp > u.maxHp * 0.4) {
      const mx = foes.reduce((s, o) => s + o.wx, 0) / foes.length, my = foes.reduce((s, o) => s + o.wy, 0) / foes.length;
      useAbility(c, p, def, u, rec, id, { wx: mx, wy: my });
      return;
    }
  }
}

module.exports = { useAbility, abilityLeft, tickDash, botAbilities };
