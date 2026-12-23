// Kahraman yetenekleri — oyuncunun doğru anda bastığı düğmeler. Kuşbakışı (heroBar.js) ve göz modu (fp/skills.js) aynı isteği yollar.
// Tanımlar kahraman dosyasındadır (bkz. commander.js → abilities). Tür (type) başına davranış burada:
//   • 'warcry'     : çevredeki dost askerler bir süre daha hızlı yürür ve vurur
//   • 'shieldwall' : çevredeki dostlar bir süre daha az hasar alır (oktan daha da az), yavaşlar
//   • 'quake'      : çevredeki düşmanlara hasar verir, dışarı savurur, sersemletir; yapıya az işler
//   • 'rally'      : çevredeki KENDİ askerlerin gösterilen düşmana, yapıya ya da ine kilitlenir; orada hedef yoksa o yöne ilerler
//   • 'breach'     : kahraman seçilen yöne dalar, yolundaki düşmanlara bir kez vurur ve yana savurur
// Birim alanları (sn, c.elapsed): u.cryUntil · u.wallUntil · u.ralUntil + u.ralSeq (borunun verdiği emir) · u.staggerUntil ·
//   u.dash { dx, dy, left, until, hit:Set }. Etkilerin çarpanları index.js → moveMult, wallDamage.
const { num, LX, LY } = require('./control');
const { structCenter, structRadius } = require('./hitscan');

const HERO_STAGGER_GAP = 2;     // rakip komutan arka arkaya sersemletilemez (fp_combat.js ile aynı kural ve alan: fpStunAt)
const DEN_RADIUS = 22;
const r1 = (v) => Number(v.toFixed(1)), r2 = (v) => Number(v.toFixed(2));
const buf = [];

const cooldowns = (rec) => (rec.abilityAt || (rec.abilityAt = {}));

function abilityLeft(c, rec, id) {
  return Math.max(0, (rec?.abilityAt?.[id] || 0) - c.elapsed);
}

/** Yeteneği kullan. { ok, ability, cd, count? } veya { error } döner. Yük istemciden gelir: hiçbir alanına güvenilmez. */
function useAbility(c, p, def, u, rec, id, { wx, wy } = {}) {
  const all = def?.abilities;
  const ab = typeof id === 'string' && all && Object.prototype.hasOwnProperty.call(all, id) ? all[id] : null;
  if (!ab || !USE[ab.type]) return { error: 'Bilinmeyen yetenek.' };
  if (!u) return { error: `${def.label} şu an savaş alanında değil.` };
  const left = abilityLeft(c, rec, id);
  if (left > 0) return { error: `${ab.label} ${Math.ceil(left)} sn sonra hazır.` };
  if ((u.staggerUntil || 0) > c.elapsed) return { error: `${def.label} sersemledi.` };

  const res = USE[ab.type](c, p, u, ab, id, num(wx), num(wy));
  if (res.error) return res;                     // reddedilen istek beklemeyi başlatmaz
  cooldowns(rec)[id] = c.elapsed + ab.cd;
  c.stats.add(p.id, 'abilities');
  c.hasBurst = true;
  return { ok: true, ability: id, cd: ab.cd, ...res };
}

/** Yetenek olayı (AGENTS_CONTRACT.md → SkillEvent) */
const announce = (c, p, u, type, more) => c._pushEvent({ type, ownerId: p.id, unitId: u.id, x: r1(u.wx), y: r1(u.wy), ...more }, true);

/** Çevredeki dostlara (müttefik dahil) süreli etki ver; etkilenen sayısını döner */
function bless(c, p, u, ab, field) {
  let count = 0;
  for (const o of c.units.values()) {
    if (o.hp <= 0 || o.teamId !== p.teamId || Math.hypot(o.wx - u.wx, o.wy - u.wy) > ab.radius) continue;
    o[field] = c.elapsed + ab.dur;
    count++;
  }
  return count;
}

const USE = {
  warcry(c, p, u, ab) {
    const count = bless(c, p, u, ab, 'cryUntil');
    announce(c, p, u, 'warcry', { r: ab.radius, dur: ab.dur });
    return { count };
  },

  shieldwall(c, p, u, ab) {
    const count = bless(c, p, u, ab, 'wallUntil');
    announce(c, p, u, 'shieldwall', { r: ab.radius, dur: ab.dur });
    return { count };
  },

  quake(c, p, u, ab) {
    if (u.dash) return { error: 'Yarma Hücumu sürüyor.' };
    announce(c, p, u, 'quake', { r: ab.radius });
    const dmg = c.unitStats[u.kind].dmg * ab.dmgMult;
    let count = 0;
    c.grid.query(u.wx, u.wy, ab.radius, buf);
    for (let i = 0; i < buf.length; i++) {
      const o = buf[i];
      if (o.hp <= 0 || !c.units.has(o.id) || !c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) continue;
      const d = flat(o.wx - u.wx, o.wy - u.wy);
      if (d > ab.radius) continue;
      c._applyUnitDamage(u, o, dmg);
      count++;
      if (o.hp > 0) blast(c, u, o, d, ab);
    }
    for (const q of c.players.values()) {
      if (q.eliminatedAt || !c._isHostile(u.ownerId, u.teamId, q.id, q.teamId)) continue;
      for (let i = q.structures.length - 1; i >= 0 && !q.eliminatedAt; i--) {     // sondan başa: yıkılan yapı listeden düşer; kale yıkılırsa krallık biter
        const s = q.structures[i];
        if (!s || s.hp <= 0) continue;
        const [x, y] = structCenter(s);
        if (flat(x - u.wx, y - u.wy) > ab.radius + structRadius(s.code)) continue;
        c._applyStructureDamage(u, q, s, dmg * ab.structMult);
        count++;
      }
    }
    for (const den of c.wolfDens) {
      if (den.destroyed || den.hp <= 0 || flat(den.denWx - u.wx, den.denWy - u.wy) > ab.radius + DEN_RADIUS) continue;
      c._applyDenDamage(u, den, dmg * ab.structMult);
      count++;
    }
    if (count && u.zoneId >= 0) c.contestedZones.add(u.zoneId);
    u.atkTimer = Math.max(u.atkTimer || 0, 0.4);      // darbenin kendisi de bir hamledir
    if (u.ctl) u.ctl.swingUntil = c.elapsed + 0.5;
    return { count };
  },

  rally(c, p, u, ab, _id, x, y) {
    let dx = x - u.wx, dy = y - u.wy, d = Math.hypot(dx, dy);
    if (!(d < 1e6)) return { error: 'Askerlerin gideceği yeri seç.' };
    if (d < 4) { dx = u.fx; dy = u.fy; d = 0.01; }    // kendine bastı: baktığı yöne
    const m = Math.hypot(dx, dy) || 1, far = Math.max(d < 4 ? ab.range * 0.4 : 0, Math.min(d, ab.range));
    x = u.wx + dx / m * far; y = u.wy + dy / m * far;

    // Yalnız oyuncunun kendi askerleri: müttefikin ordusuna emir verilmez
    const ids = [];
    for (const o of c.units.values()) {
      if (o === u || o.hp <= 0 || o.ownerId !== p.id || o.hero || o.ctl || Math.hypot(o.wx - u.wx, o.wy - u.wy) > ab.radius) continue;
      ids.push(o.id);
    }
    if (!ids.length) return { error: 'Boruyu duyacak asker yok.' };

    const T = targetAt(c, u, x, y, ab.pick);
    const order = { unitIds: ids, wx: x, wy: y };
    if (T.unit) order.targetUnitId = T.unit.id; else if (T.st) order.targetStructId = T.st.id; else if (T.den) order.targetDenZoneId = T.den.zoneId;
    const res = c.handleCommandUnits(p.id, order);
    if (res.error) return { error: res.error };
    for (const id of ids) {
      const o = c.units.get(id);
      o.ralUntil = c.elapsed + ab.dur;
      o.ralSeq = o.cmdSeq;
      // Boru hücum çağrısıdır: kendi toprağında boş yere yürürken de yoluna çıkanla dövüşür
      if (o.forceMove) { o.forceMove = false; o.attackMove = true; }
    }
    const l = Math.hypot(T.x - u.wx, T.y - u.wy) || 1;
    announce(c, p, u, 'rally', {
      r: ab.radius, dur: ab.dur, fx: r2((T.x - u.wx) / l), fy: r2((T.y - u.wy) / l),
      // tx, ty: gidilen yer · tk: 'u' birim, 's' yapı, 'd' in, '' boş yer · ti: hedefin kimliği
      tx: r1(T.x), ty: r1(T.y), tk: T.unit ? 'u' : T.st ? 's' : T.den ? 'd' : '', ti: T.unit?.id ?? T.st?.id ?? T.den?.zoneId ?? null,
    });
    return { count: ids.length };
  },

  breach(c, p, u, ab, id, tx, ty) {
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { error: 'Dalış yönünü seç.' };
    const d = Math.hypot(tx - u.wx, ty - u.wy);
    if (!(d < 1e6)) return { error: 'Dalış yönünü seç.' };
    if (d < 4) return { error: 'Biraz daha uzağa dokun.' };
    const dx = (tx - u.wx) / d, dy = (ty - u.wy) / d;
    c._clearUnitOrders(u);
    u.stance = 'aggressive';
    u.isGarrisoned = false;
    u.homeCampId = null;
    u.dash = { dx, dy, left: ab.range, until: c.elapsed + ab.range / ab.speed + 0.4, hit: new Set(), id };
    u.fx = dx; u.fy = dy;
    announce(c, p, u, 'breach', { fx: r2(dx), fy: r2(dy) });
    return {};
  },
};

/** Yerdeki uzaklık, yatay mantıksal birimle: darbe gözde tam daire, haritada basık elips görünür */
const flat = (dx, dy) => Math.hypot(dx, dy * LX / LY);

/** Nişan noktasına en yakın düşman: birim, yapı ya da kurt ini. Boşluk: gövdenin dışında kalan uzaklık, en çok pick */
const T = { x: 0, y: 0, unit: null, st: null, den: null };
function targetAt(c, u, x, y, pick) {
  T.x = x; T.y = y; T.unit = T.st = T.den = null;
  let best = pick;
  c.grid.query(x, y, pick + 12, buf);
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i];
    if (o.hp <= 0 || !c.units.has(o.id) || !c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) continue;
    const gap = Math.max(0, Math.hypot(o.wx - x, o.wy - y) - (c.unitStats[o.kind]?.rad || 7));
    if (gap < best || (gap === 0 && !T.unit)) { best = gap; T.unit = o; T.x = o.wx; T.y = o.wy; }
  }
  for (const q of c.players.values()) {
    if (q.eliminatedAt || !c._isHostile(u.ownerId, u.teamId, q.id, q.teamId)) continue;
    for (const s of q.structures) {
      if (s.hp <= 0) continue;
      const [sx, sy] = structCenter(s), gap = Math.max(0, Math.hypot(sx - x, sy - y) - structRadius(s.code));
      if (gap < best) { best = gap; T.unit = null; T.st = s; T.x = sx; T.y = sy; }
    }
  }
  for (const den of c.wolfDens) {
    if (den.destroyed || den.hp <= 0) continue;
    const gap = Math.max(0, Math.hypot(den.denWx - x, den.denWy - y) - DEN_RADIUS);
    if (gap < best) { best = gap; T.unit = T.st = null; T.den = den; T.x = den.denWx; T.y = den.denWy; }
  }
  return T;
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

/** Düşmanı it: önce tam, olmazsa yarı yol (dağa, suya, duvara ya da komşu bölgeye itmez) */
function shove(c, o, dx, dy) {
  for (let k = 1; k >= 0.5; k -= 0.5) {
    const nx = o.wx + dx * k, ny = o.wy + dy * k;
    if (c._zoneAt(nx, ny, o.zoneId) !== o.zoneId) continue;
    if (c.nav.isTerrainBlocked(nx, ny, c.lakesFrozen) || c._findBlockingWall(o, nx, ny)) continue;
    o.wx = nx; o.wy = ny;
    return;
  }
}

/** Düşmanı dalış hattından yana savur */
function knock(c, u, o, D, ab) {
  const side = (o.wx - u.wx) * -D.dy + (o.wy - u.wy) * D.dx >= 0 ? 1 : -1;
  shove(c, o, (-D.dy * side * 0.85 + D.dx * 0.5) * ab.knock, (D.dx * side * 0.85 + D.dy * 0.5) * ab.knock);
  o.atkTimer = Math.max(o.atkTimer || 0, ab.stagger);
  o.staggerUntil = c.elapsed + ab.stagger;
}

/** Yer sarsıntısı: düşmanı dışarı savur ve sersemlet; kenarda itme yarıya iner. Rakip komutan yarı süre sersemler */
function blast(c, u, o, d, ab) {
  const k = ab.knock * (1 - 0.5 * d / ab.radius);
  if (d > 0.5) shove(c, o, (o.wx - u.wx) / d * k, (o.wy - u.wy) / d * k);
  else shove(c, o, u.fx * k, u.fy * k);
  let sec = ab.stagger;
  if (o.hero) {
    if (c.elapsed < (o.fpStunAt ?? -9) + HERO_STAGGER_GAP) return;
    o.fpStunAt = c.elapsed;
    sec *= 0.5;
  }
  o.atkTimer = Math.max(o.atkTimer || 0, sec);
  o.staggerUntil = Math.max(o.staggerUntil || 0, c.elapsed + sec);
}

/** Bot komutan (ve kopan oyuncunun yerine): karar başına en çok bir yetenek, yalnız işe yarayacağı anda */
function botAbilities(c, p, def, u, rec) {
  if (!u || u.dash || u.stance === 'retreat' || (u.staggerUntil || 0) > c.elapsed) return;
  const all = def.abilities || {}, now = c.elapsed;
  const ready = (id) => all[id] && abilityLeft(c, rec, id) <= 0;
  const quakeR = all.quake ? all.quake.radius * 0.85 : 0;
  // hit: son saniyelerde darbe yiyen dost · idle: çatışma dibindeyken vuruşmayan dost · close: darbenin yetişeceği düşman
  let friends = 0, hit = 0, idle = 0, foes = 0, close = 0, mx = 0, my = 0, near = null, nearD = Infinity;
  for (const o of c.units.values()) {
    if (o.hp <= 0) continue;
    const d = Math.hypot(o.wx - u.wx, o.wy - u.wy);
    if (d > 130) continue;
    if (o.ownerId === p.id) {
      friends++;
      if ((o.provokedUntil || 0) > now) hit++;
      if (o !== u && o.state !== 'attack' && o.stance !== 'retreat') idle++;
    } else if (o.ownerId !== 'wild' && o.zoneId === u.zoneId && c._isHostile(p.id, p.teamId, o.ownerId, o.teamId)) {
      foes++; mx += o.wx; my += o.wy;
      if (flat(o.wx - u.wx, o.wy - u.wy) <= quakeR) close++;
      if (d < nearD) { nearD = d; near = o; }
    }
  }
  // Kalkan duvarı kule altında da işe yarar: karşıda asker olması gerekmez
  if (friends >= 5 && hit >= 3 && ready('shieldwall')) return useAbility(c, p, def, u, rec, 'shieldwall');
  if (foes < 3 || u.state !== 'attack') return undefined;
  if (close >= 3 && ready('quake')) return useAbility(c, p, def, u, rec, 'quake');
  if (friends >= 5 && ready('warcry')) return useAbility(c, p, def, u, rec, 'warcry');
  if (idle >= 4 && ready('rally')) return useAbility(c, p, def, u, rec, 'rally', { wx: near.wx, wy: near.wy });
  if (u.hp > u.maxHp * 0.4 && ready('breach')) return useAbility(c, p, def, u, rec, 'breach', { wx: mx / foes, wy: my / foes });
  return undefined;
}

module.exports = { useAbility, abilityLeft, tickDash, botAbilities };
