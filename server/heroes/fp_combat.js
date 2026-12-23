// Komutan gözü: saldırı, blok ve savuşturma — sunucu yetkisi (bkz. client/js/fp/SOZLESME.md §7).
// Bütün ölçüler yer metresidir (Control.ground); birim, yapı ve in hasarı blitz.js'in olağan yollarından geçer.
//
// Birim üstündeki savaş durumu (çıkıp girmek sıfırlamasın diye u.ctl'de değil):
//   u.fpAtk = { wall0, el0, readyAt, step, guardAt, parryAt, parryBlock, riposteUntil }
const Control = require('./control');
const { abilities: { warcry } } = require('./commander');

// Saldırı dengesi (istemciye config.heroControl.combat olarak gider). Süreler oyun saniyesi, reach metre, cone tam açı (derece).
//   hit: basıştan darbeye · dur: salınımın görünen süresi · max: en çok hedef · dmg: komutanın temel hasarının katı
//   shove: geri itme (m) · stagger: sersemletme (sn) · recover: sersemlikten sonra, vurmadan önce silahını kaldırma süresi (oyuncu görüp karşılasın)
const CONFIG = {
  swings: [
    { cd: 0.46, hit: 0.15, dur: 0.52, reach: 3.1, cone: 44, dmg: 0.68, stamina: 2, max: 1, stagger: 0, shove: 0 },      // itiş
    { cd: 0.5, hit: 0.18, dur: 0.58, reach: 2.7, cone: 116, dmg: 0.68, stamina: 3, max: 3, stagger: 0, shove: 0 },      // sağdan savuruş
    { cd: 0.8, hit: 0.3, dur: 0.86, reach: 2.9, cone: 160, dmg: 1.1, stamina: 5, max: 4, stagger: 0.25, shove: 0.35 },  // geniş ağır biçiş
  ],
  heavy: { cd: 1.15, hit: 0.36, dur: 1.1, reach: 3.3, cone: 70, dmg: 1.7, stamina: 24, max: 2, stagger: 0.8, recover: 0.35, shove: 1 },
  comboWindow: 0.6,       // bekleme bittikten sonra komboyu sürdürme payı
  falloff: 0.42,          // sıradaki her hedefe bir öncekinin bu katı
  tiredMult: 0.6,         // nefes yetmezse hafif vuruşun gücü (ağır saldırı hiç yapılamaz)
  struct: 0.7, castle: 0.5,    // yapı ve ine / Ana Kaleye hasar katı
  bodyPad: 0.4,           // hedef gövdesinin yarıçapı (m): menzile eklenir
  guard: 0.12,            // darbeden bu kadar sonra kalkan yeniden kalkar
  block: { arc: 140, reduce: 0.75, reduceRanged: 0.85, stamina: 4, perDmg: 0.35, tiredReduce: 0.35 },
  parry: { window: 0.25, stagger: 0.8, recover: 0.35, rearm: 0.6, riposte: 1.6, riposteSec: 2.5 },
};
const SLACK = 0.18;       // ağ titremesi payı; bir vuruş erken gelse de ortalama hız artmaz (readyAt birikir)
const BREATH_SLACK = 3;   // istemcinin öngördüğü nefes en çok bu kadar sapar (net.js STM_DEAD)
const AIM_LEAD = 1.2;     // istemcinin bildirdiği konum sunucununkinden en çok bu kadar (m) sayılır
const HERO_STAGGER_GAP = 2;   // rakip komutan arka arkaya sersemletilemez
const RAD = Math.PI / 180;

const buf = [], cands = [];
const r1 = (v) => Number(v.toFixed(1));
/** İstemciden gelen sayı: Number() ilkel değere çevrilemeyen nesnede ({toString:1}) fırlatır */
const num = (v) => (typeof v === 'number' ? v : NaN);
/** blitz.js structExclRadius ile aynı (mantıksal birim) */
const structRadius = (code) => (code === 99 ? 23 : code >= 11 ? 15.5 : 9.5);
/** blitz.js structLogicalCenter ile aynı */
const structCenter = (s) => {
  const o = s.code >= 11 && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o;
  return [(gx - gy) * Math.SQRT1_2 * Control.LX, (gx + gy) * Math.SQRT1_2 * Control.LY];
};

const fightState = (c, u) => u.fpAtk || (u.fpAtk = {
  wall0: performance.now(), el0: c.elapsed, readyAt: -9, step: 0, guardAt: 0, parryAt: -9, parryBlock: -1, riposteUntil: 0,
});
/** Saldırı saati: c.elapsed tik tik atlar ve gerçek saatten yavaştır; bekleme süresi ikisinin ilerisiyle ölçülür */
const clock = (c, F) => Math.max((performance.now() - F.wall0) / 1000 * c.timeScale, c.elapsed - F.el0);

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
  const body = radius ? d * Math.min(1, radius / Math.hypot(tx - ox, ty - oy)) : CONFIG.bodyPad;
  if (d - body > A.reach) return -1;
  const cos = (dx * u.fx / Control.LX + dz * u.fy / Control.LY) / (d * Control.ground(u.fx, u.fy));
  const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
  if (ang > A.cone * RAD / 2 + Math.asin(Math.min(1, body / d))) return -1;
  return Math.max(0, d - body) + ang * 1.2;
}

/** Vurulan birimi sersemlet ve geriye it (araziye, duvara ya da komşu bölgeye itmez) */
function stun(c, u, o, A) {
  if (!A.stagger) return;
  let sec = A.stagger;
  if (o.hero) {
    if (c.elapsed < (o.fpStunAt ?? -9) + HERO_STAGGER_GAP) return;
    o.fpStunAt = c.elapsed;
    sec *= 0.5;
  }
  o.staggerUntil = Math.max(o.staggerUntil || 0, c.elapsed + sec);
  o.atkTimer = Math.max(o.atkTimer || 0, sec + (A.recover || 0));
  const g = Control.ground(u.fx, u.fy), nx = o.wx + u.fx / g * A.shove, ny = o.wy + u.fy / g * A.shove;
  if (c._zoneAt(nx, ny, o.zoneId) !== o.zoneId || c.nav.isTerrainBlocked(nx, ny, c.lakesFrozen) || c._findBlockingWall(o, nx, ny)) return;
  o.wx = nx; o.wy = ny;
}

/**
 * continent:heroAttack. u.ctl vardır ve u canlıdır (blitz.js denetler). İstek darbe anında (gidiş süresi kadar önce) gelir.
 * payload: { n, step, heavy, x, y, fx, fy } -> { ok, step, hits: [{ k, id, dmg, kill, x, y }], cd, stamina } | { error }
 */
function attack(c, p, u, payload) {
  const k = u.ctl, F = fightState(c, u), heavy = !!payload.heavy, t = clock(c, F);
  if (u.dash) return { error: 'Yarma hücumu sürüyor.' };
  if ((u.staggerUntil || 0) > c.elapsed) return { error: 'Sersemledin.' };

  // Kombo sırasını sunucu tutar: atlanan ya da geciken adım baştan başlar
  const haste = (u.cryUntil || 0) > c.elapsed ? warcry.atkSpeed : 1;
  let step = heavy ? 4 : Math.max(1, Math.min(3, Math.floor(num(payload.step)) || 1));
  if (!heavy && step > 1 && (F.step !== step - 1 || t - CONFIG.swings[step - 1].hit / haste > F.readyAt + CONFIG.comboWindow + SLACK)) step = 1;
  const A = heavy ? CONFIG.heavy : CONFIG.swings[step - 1];
  const start = t - A.hit / haste;
  if (start < F.readyAt - SLACK) return { error: 'Henüz hazır değil.' };
  const lack = A.stamina - k.stamina, tired = !heavy && lack > 0;
  if (heavy && lack > BREATH_SLACK) return { error: 'Nefesin tükendi.' };

  const fx = num(payload.fx), fy = num(payload.fy), fl = Math.hypot(fx, fy);
  if (fl > 0.01 && fl < 1e6) { k.fx = u.fx = fx / fl; k.fy = u.fy = fy / fl; }
  F.readyAt = Math.max(start, F.readyAt) + A.cd / haste;
  F.step = heavy ? 0 : step;
  F.guardAt = c.elapsed + CONFIG.guard;
  k.swingUntil = c.elapsed + 0.4;
  u.atkTimer = Math.max(u.atkTimer || 0, A.cd);      // moddan çıkınca yapay zekâ bedava vurmasın
  Control.spendStamina(c, k, A.stamina);
  c.hasBurst = true;
  c._pushEvent({
    type: 'fpSwing', unitId: u.id, step, heavy: heavy ? 1 : 0, fx: Number(u.fx.toFixed(2)), fy: Number(u.fy.toFixed(2)),
    x: r1(u.wx), y: r1(u.wy),
  }, true);

  // Darbe istemcinin gördüğü yerden sayılır; uzak konum bildirimi kısalır, duvarın ötesine geçemez
  let ox = u.wx, oy = u.wy;
  const px = num(payload.x), py = num(payload.y), lead = Control.ground(px - ox, py - oy);
  if (lead > 0.01 && lead < 1e6) {
    const m = Math.min(1, AIM_LEAD / lead), ax = ox + (px - ox) * m, ay = oy + (py - oy) * m;
    if (lineClear(c, ox, oy, ax, ay)) { ox = ax; oy = ay; }
  }

  let power = c.unitStats[u.kind].dmg * A.dmg * (tired ? CONFIG.tiredMult : 1);
  if (F.riposteUntil > c.elapsed) { power *= CONFIG.parry.riposte; F.riposteUntil = 0; }
  const hits = [];

  cands.length = 0;
  c.grid.query(ox, oy, (A.reach + CONFIG.bodyPad) * Control.LX, buf);
  for (const o of buf) {
    if (o.hp <= 0 || !c.units.has(o.id) || !c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) continue;
    const s = coneScore(A, u, ox, oy, o.wx, o.wy, 0);
    if (s >= 0 && lineClear(c, ox, oy, o.wx, o.wy)) cands.push({ o, s });
  }
  cands.sort((a, b) => a.s - b.s);
  for (let i = 0, m = power; i < cands.length && i < A.max; i++, m *= CONFIG.falloff) {
    const o = cands[i].o, x = r1(o.wx), y = r1(o.wy);
    const dmg = c._applyUnitDamage(u, o, m);
    if (o.hp > 0) stun(c, u, o, A);
    hits.push({ k: 'u', id: o.id, dmg, kill: o.hp <= 0 ? 1 : 0, x, y });
  }

  const s = nearestStructure(c, u, A, ox, oy);
  if (s) hits.push(hitStructure(c, u, s, power, ox, oy));
  if (hits.length && u.zoneId >= 0) c.contestedZones.add(u.zoneId);
  cands.length = buf.length = 0;
  return { ok: true, step, hits, cd: Number((A.cd / haste).toFixed(3)), stamina: Math.round(k.stamina) };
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

function hitStructure(c, u, { owner, st, den, x, y, radius }, power, ox, oy) {
  const T = den || st, hp = T.hp;
  if (den) c._applyDenDamage(u, den, power * CONFIG.struct);
  else c._applyStructureDamage(u, owner, st, power * (st.code === 99 ? CONFIG.castle : CONFIG.struct));
  const f = Math.max(0, 1 - radius / (Math.hypot(x - ox, y - oy) || 1));      // darbe yeri: gövdenin bize bakan yüzü
  return { k: den ? 'd' : 's', id: den ? den.zoneId : st.id, dmg: Math.round(hp - Math.max(0, T.hp)), kill: T.hp <= 0 ? 1 : 0, x: r1(ox + (x - ox) * f), y: r1(oy + (y - oy) * f) };
}

/** Yönetilen komutana gelen hasar uygulanmadan hemen önce. Dönen sayı uygulanır (0 = tamamen karşılandı). */
function modifyIncoming(c, attacker, u, dmg, isRanged) {
  const k = u.ctl, F = fightState(c, u), { block: B, parry: P } = CONFIG, el = c.elapsed;
  if (!k.block || !attacker || el < F.guardAt || u.dash || (u.staggerUntil || 0) > el) return dmg;
  const dx = (attacker.wx - u.wx) / Control.LX, dz = (attacker.wy - u.wy) / Control.LY, d = Math.hypot(dx, dz);
  const cos = d < 0.3 ? 1 : (dx * k.fx / Control.LX + dz * k.fy / Control.LY) / (d * Control.ground(k.fx, k.fy));
  if (!(cos >= Math.cos(B.arc * RAD / 2))) return dmg;      // bozuk yön (NaN) kalkan sayılmaz

  // Savuşturma: kalkan yakın darbeden hemen önce kalktı (ok yalnız kalkanda kalır, yoksa kale oklarına karşı ölümsüz olunurdu).
  // rearm, tuşu titreterek sürekli savuşturmayı önler.
  if (!isRanged && el - k.blockAt <= P.window + 1e-6 && (F.parryBlock === k.blockAt || el - F.parryAt >= P.rearm)) {
    F.parryBlock = k.blockAt; F.parryAt = el;
    if (c.units.has(attacker.id)) {
      F.riposteUntil = el + P.riposteSec;
      const sec = attacker.hero ? P.stagger * 0.5 : P.stagger;
      attacker.staggerUntil = Math.max(attacker.staggerUntil || 0, el + sec);
      attacker.atkTimer = Math.max(attacker.atkTimer || 0, sec + P.recover);
    }
    c._pushEvent({ type: 'parry', unitId: u.id, attackerId: attacker.id ?? null, x: r1(u.wx), y: r1(u.wy) }, true);
    return 0;
  }
  const cost = B.stamina + dmg * B.perDmg, tired = k.stamina < cost;
  Control.spendStamina(c, k, cost);
  c._pushEvent({ type: 'block', unitId: u.id, x: r1(u.wx), y: r1(u.wy) }, true);
  return Math.max(1, Math.round(dmg * (1 - (tired ? B.tiredReduce : isRanged ? B.reduceRanged : B.reduce))));
}

module.exports = { CONFIG, attack, modifyIncoming };
