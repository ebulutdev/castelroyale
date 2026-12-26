// Komutan gözü: saldırı, blok ve savuşturma — sunucu yetkisi (bkz. client/js/fp/SOZLESME.md §7).
// Bütün ölçüler yer metresidir (Control.ground); birim, yapı ve in hasarı blitz.js'in olağan yollarından geçer.
//
// Birim üstündeki savaş durumu (çıkıp girmek sıfırlamasın diye u.ctl'de değil):
//   u.fpAtk = { wall0, el0, readyAt, step, guardAt, parryAt, parryBlock, riposteUntil }
const Control = require('./control');
const { abilities: { warcry } } = require('./commander');
const { BODY_PAD, lineClear, unitsInCone, nearestStructure } = require('./hitscan');

// Saldırı dengesi (istemciye config.heroControl.combat olarak gider). Süreler oyun saniyesi, reach metre, cone tam açı (derece).
//   hit: basıştan darbeye · dur: salınımın görünen süresi · max: en çok hedef · dmg: komutanın temel hasarının katı
//   shove: geri itme (m) · stagger: sersemletme (sn) · recover: sersemlikten sonra, vurmadan önce silahını kaldırma süresi (oyuncu görüp karşılasın)
const CONFIG = {
  swings: [
    { cd: 0.46, hit: 0.15, dur: 0.52, reach: 3.1, cone: 44, dmg: 0.68, stamina: 2, max: 1, stagger: 0, shove: 0 },      // itiş
    { cd: 0.5, hit: 0.18, dur: 0.58, reach: 2.7, cone: 116, dmg: 0.68, stamina: 3, max: 3, stagger: 0, shove: 0 },      // sağa savuruş
    { cd: 0.8, hit: 0.3, dur: 0.86, reach: 2.9, cone: 160, dmg: 1.1, stamina: 5, max: 4, stagger: 0.25, shove: 0.35 },  // geniş ağır biçiş
  ],
  heavy: { cd: 1.15, hit: 0.36, dur: 1.1, reach: 3.3, cone: 70, dmg: 1.7, stamina: 24, max: 2, stagger: 0.8, recover: 0.35, shove: 1 },
  comboWindow: 0.6,       // bekleme bittikten sonra komboyu sürdürme payı
  falloff: 0.42,          // sıradaki her hedefe bir öncekinin bu katı
  tiredMult: 0.6,         // nefes yetmezse hafif vuruşun gücü (ağır saldırı hiç yapılamaz)
  struct: 0.7, castle: 0.5,    // yapı ve ine / Ana Kaleye hasar katı
  bodyPad: BODY_PAD,      // hedef gövdesinin yarıçapı (m): menzile eklenir
  guard: 0.12,            // darbeden bu kadar sonra kalkan yeniden kalkar
  block: { arc: 140, reduce: 0.75, reduceRanged: 0.85, stamina: 4, perDmg: 0.35, tiredReduce: 0.35 },
  parry: { window: 0.25, stagger: 0.8, recover: 0.35, rearm: 0.6, riposte: 1.6, riposteSec: 2.5 },
};
const SLACK = 0.18;       // ağ titremesi payı; bir vuruş erken gelse de ortalama hız artmaz (readyAt birikir)
const BREATH_SLACK = 3;   // istemcinin öngördüğü nefes en çok bu kadar sapar (net.js STM_DEAD)
const AIM_LEAD = 1.2;     // istemcinin bildirdiği konum sunucununkinden en çok bu kadar (m) sayılır
const FAR_BLOW = 6;       // m: bundan uzaktan gelen darbe (Gök Mızrağı, ultinin dış halkası) savuşturulamaz, kalkanda kalır
const ULT = { block: 0.5, parry: 2 };        // ulti puanı
const RAD = Math.PI / 180;

const r1 = (v) => Number(v.toFixed(1));
/** İstemciden gelen sayı: Number() ilkel değere çevrilemeyen nesnede ({toString:1}) fırlatır */
const num = (v) => (typeof v === 'number' ? v : NaN);
const fightState = (c, u) => u.fpAtk || (u.fpAtk = {
  wall0: performance.now(), el0: c.elapsed, readyAt: -9, step: 0, guardAt: 0, parryAt: -9, parryBlock: -1, riposteUntil: 0,
});
/** Saldırı saati: c.elapsed tik tik atlar ve gerçek saatten yavaştır; bekleme süresi ikisinin ilerisiyle ölçülür */
const clock = (c, F) => Math.max((performance.now() - F.wall0) / 1000 * c.timeScale, c.elapsed - F.el0);

/** Vurulan birimi sersemlet ve geriye it (araziye, duvara ya da komşu bölgeye itmez) */
function stun(c, u, o, A) {
  if (!Control.stagger(c, o, A.stagger, A.recover)) return;
  const g = Control.ground(u.fx, u.fy), nx = o.wx + u.fx / g * A.shove, ny = o.wy + u.fy / g * A.shove;
  if (c._zoneAt(nx, ny, o.zoneId) !== o.zoneId || c.nav.isTerrainBlocked(nx, ny, c.lakesFrozen) || c._findBlockingWall(o, nx, ny)) return;
  o.wx = nx; o.wy = ny;
}

/**
 * continent:heroAttack. u.ctl vardır ve u canlıdır (blitz.js denetler). İstek darbe anında (gidiş süresi kadar önce) gelir.
 * payload: { n, step, heavy, x, y, fx, fy } -> { ok, step, hits: [{ k, id, dmg, kill, x, y, cut? }], cd, stamina } | { error }
 */
function attack(c, p, u, payload) {
  const k = u.ctl, F = fightState(c, u), heavy = !!payload.heavy, t = clock(c, F);
  if (u.dash) return { error: 'Yarma hücumu sürüyor.' };
  if (u.cast || p.heroes?.[u.kind]?.next) return { error: 'Yetenek hazırlanıyor.' };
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
  let blow = step === 3 ? 'strong' : step === 2 ? 'sweep' : '';      // baş koparabilen darbe; saplamalar koparamaz (behead.js)
  if (F.riposteUntil > c.elapsed) { power *= CONFIG.parry.riposte; F.riposteUntil = 0; blow = 'strong'; }
  const hits = [];

  const cands = unitsInCone(c, u, A, ox, oy);
  for (let i = 0, m = power; i < cands.length && i < A.max; i++, m *= CONFIG.falloff) {
    const o = cands[i].o, x = r1(o.wx), y = r1(o.wy);
    const dmg = c._applyUnitDamage(u, o, m, false, 'arrow', { blow });
    if (o.ownerId !== 'wild') Control.fought(c, u);
    if (o.hp > 0) stun(c, u, o, A);
    hits.push({ k: 'u', id: o.id, dmg, kill: o.hp <= 0 ? 1 : 0, x, y, ...(o.beheaded ? { cut: 'head' } : null) });
  }

  const s = nearestStructure(c, u, A, ox, oy);
  if (s) hits.push(hitStructure(c, u, s, power, ox, oy));
  if (hits.length && u.zoneId >= 0) c.contestedZones.add(u.zoneId);
  cands.length = 0;
  return { ok: true, step, hits, cd: Number((A.cd / haste).toFixed(3)), stamina: Math.round(k.stamina) };
}

function hitStructure(c, u, { owner, st, den, x, y, radius }, power, ox, oy) {
  const T = den || st, hp = T.hp;
  if (den) c._applyDenDamage(u, den, power * CONFIG.struct);
  else { Control.fought(c, u); c._applyStructureDamage(u, owner, st, power * (st.code === 99 ? CONFIG.castle : CONFIG.struct)); }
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
  const foe = attacker.ownerId !== 'wild';                 // kurtlar ulti puanı vermez
  if (!isRanged && d <= FAR_BLOW && el - k.blockAt <= P.window + 1e-6 && (F.parryBlock === k.blockAt || el - F.parryAt >= P.rearm)) {
    F.parryBlock = k.blockAt; F.parryAt = el;
    if (c.units.has(attacker.id)) {
      F.riposteUntil = el + P.riposteSec;
      Control.stagger(c, attacker, P.stagger, P.recover);
    }
    if (foe) Control.gainUlt(c, u, ULT.parry);
    c._pushEvent({ type: 'parry', unitId: u.id, attackerId: attacker.id ?? null, x: r1(u.wx), y: r1(u.wy) }, true);
    return 0;
  }
  const cost = B.stamina + dmg * B.perDmg, tired = k.stamina < cost;
  Control.spendStamina(c, k, cost);
  if (foe) Control.gainUlt(c, u, ULT.block);
  c._pushEvent({ type: 'block', unitId: u.id, x: r1(u.wx), y: r1(u.wy) }, true);
  return Math.max(1, Math.round(dmg * (1 - (tired ? B.tiredReduce : isRanged ? B.reduceRanged : B.reduce))));
}

module.exports = { CONFIG, attack, modifyIncoming };
