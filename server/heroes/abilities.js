// Kahraman yetenekleri — oyuncunun doğru anda bastığı düğmeler. Kuşbakışı (heroBar.js) ve göz modu (fp/skills.js) aynı isteği yollar.
// Sayılar kahraman dosyasındadır (commander.js → abilities), kurallar docs/YETENEK_SOZLESMESI.md §3-§6. Tür (type) başına davranış burada:
//   anında (instant): istek gelir gelmez işler
//   • 'warcry'     : çevredeki dostlar bir süre daha hızlı yürür ve vurur; etkidekiler düşman devirdikçe uzar
//   • 'shieldwall' : çevredeki dostlar bir süre daha az hasar alır (oktan daha da az), yavaşlar
//   • 'rally'      : çevredeki KENDİ askerlerin gösterilen düşmana, yapıya ya da ine kilitlenir; ilk vuruşları ağırdır
//   • 'breach'     : kahraman seçilen yöne dalar, yolundaki düşmanlara bir kez vurur ve yana savurur
//   hazırlıklı: 'cast' olayı gider (rakibin tehlike sınırı), vuruş kuyruktan (tickSkills) gelir
//   • 'quake'      : çevredeki düşmanlara hasar verir, dışarı savurur, sersemletir; yapıya az işler
//   • 'spear'      : basılı tutunca omuzda bekler (phase 'aim'), bırakınca hattı deler, saplandığı yerde patlar
//   • 'banner'     : dikildiği yerin çevresinde dostlar iyileşir ve az hasar alır
//   • 'doom'       : ulti; içten dışa üç dalga
//
// İş J (c.skillQ'da; vuruşa kadar u.cast de odur):
//   { id, ab, p, rec, u, from, at, firm, still, room, aiming, fp, D, wave, x, y, hit:Set, off }
//   firm: sersemletilemez, itilemez · still: yerinde durur (room: ayağın yetişmesi için kalan yol, m → control.js) · off: iptal
// Kayıt alanları (p.heroes[tür]): abilityAt, lockUntil, lockId, next (saklı istek), ult, fightAt, cry, std (dikili sancak).
// Birim alanları (sn, c.elapsed): u.cryUntil · u.wallUntil + u.wallBy · u.ralUntil + u.ralSeq + u.ralHit · u.staggerUntil · u.stdBy ·
//   u.dash { dx, dy, v, left, until, hit:Set, id }. Etkilerin çarpanları index.js → moveMult, guardDamage, strikeMult.
const Control = require('./control');
const { structCenter, structRadius } = require('./hitscan');

const { num, LX, LY, ground, stagger, fought } = Control;
const DEN_RADIUS = 22;
const CUT_CD = 5;               // hazırlığı kesilen yeteneğin beklemesi (sn)
const BUFFER = 0.4;             // kilidin son bu kadarında gelen istek saklanır (sn)
const LEAD_MIN = 0.05, LEAD_MAX = 0.1;        // hazırlıktan düşülen gecikme payı (gerçek sn); tik yuvarlaması rakibin uyarısından ayrıca en çok 0,1 sn yer
const THROW_WARN = 0.2;         // omuzda bekletilen mızrak bırakılışın tikinden bu kadar sonra uçar (gerçekte 0,1-0,2 sn): 'cast' vuruştan önceki pakette gitsin
const HOLD_GRACE = 0.5;         // nişan süresi dolunca istemcinin 'cancel' ya da 'throw'u için pay
const CATCH_UP = 2.5;           // m: hazırlıkta istemcinin bildirdiği yere yetişme payı (at 0,15 sn'de durur, paketler gecikir)
const FIGHT_SEC = 4, FIGHT_ULT = 0.25;
const PAD = 14;                 // ızgara sorgusuna pay: birimler tik içinde kaymış olabilir
const EPS = 1e-6;
const r1 = (v) => Number(v.toFixed(1)), r2 = (v) => Number(v.toFixed(2));
const buf = [];
let ultBlow = false;            // ulti vuruyor: devirdikleri yeni ultiyi doldurmaz

const cooldowns = (rec) => (rec.abilityAt || (rec.abilityAt = {}));

function abilityLeft(c, rec, id) {
  return Math.max(0, (rec?.abilityAt?.[id] || 0) - c.elapsed);
}

const foe = (c, u, o) => o.hp > 0 && c.units.has(o.id) && c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId);
const ms = (c, sec) => Math.max(0, Math.round(sec / c.timeScale * 1000));
/** Hazırlığın sunucudaki süresi: oyuncunun gecikmesi düşülür (yalnız gözle sürülen komutanda ölçülür) */
const windLeft = (c, u, ab) => Math.max(0, (ab.wind || 0) - Math.min(LEAD_MAX, (u.ctl ? u.ctl.lag / 1000 : 0) + LEAD_MIN) * c.timeScale);

/** Yetenek olayı (sözleşme §6) */
const announce = (c, p, u, type, more) => c._pushEvent({ type, ownerId: p.id, unitId: u.id, x: r1(u.wx), y: r1(u.wy), ...more }, true);

// ---------------------------------------------------------------- istek

/** Yeteneği kullan. { ok, ability, cd, ms } ya da { error } döner. Yük istemciden gelir: hiçbir alanına güvenilmez. */
function useAbility(c, p, def, u, rec, id, { wx, wy, phase } = {}) {
  const all = def?.abilities;
  const ab = typeof id === 'string' && all && Object.prototype.hasOwnProperty.call(all, id) ? all[id] : null;
  if (!ab || !(ab.instant ? NOW[ab.type] : STRIKE[ab.type])) return { error: 'Bilinmeyen yetenek.' };
  if (!u) return { error: `${def.label} şu an savaş alanında değil.` };
  const x = num(wx), y = num(wy);
  let aim = false;
  if (ab.holdMax && phase !== undefined && phase !== null) {
    if (phase === 'cancel') return cancelAim(u, rec, id);
    if (phase === 'throw') return throwAim(c, u, rec, id, ab, x, y);
    if (phase !== 'aim') return { error: 'Geçersiz istek.' };
    aim = true;
  }

  const left = abilityLeft(c, rec, id);
  if (left > 0) return { error: `${ab.label} ${Math.ceil(left)} sn sonra hazır.` };
  if (ab.ult && (rec.ult || 0) < ab.ult - EPS) return { error: `${ab.label} %${ultPoints(rec)} dolu.` };
  if ((u.staggerUntil || 0) > c.elapsed) return { error: `${def.label} sersemledi.` };

  const J = u.cast;
  if (J && J.aiming && aim && J.id === id) return { ok: true, ability: id, hold: 1 };          // yinelenen istek süreyi uzatmaz
  const lock = J ? (J.aiming ? Infinity : Math.max(rec.lockUntil - c.elapsed, J.at - c.elapsed, EPS * 2)) : rec.lockId === id ? 0 : (rec.lockUntil || 0) - c.elapsed;      // kilit başka yetenekleredir
  if (lock > EPS) {
    if (lock > BUFFER + EPS) return { error: `${all[J ? J.id : rec.lockId]?.label || 'Yetenek'} sürüyor.` };
    if (ab.aim && !aim && !Number.isFinite(x + y)) return { error: 'Yönünü seç.' };
    rec.next = { id, u, wx: x, wy: y, phase: aim ? 'aim' : undefined };
    return { ok: true, ability: id, ...(aim ? { hold: 1 } : { cd: ab.cd, ms: ms(c, lock + (ab.instant ? 0 : windLeft(c, u, ab))) }) };
  }
  if (u.dash) return { error: 'Yarma Hücumu sürüyor.' };
  rec.next = null;                               // yeni istek saklıyı düşürür

  if (ab.instant) {
    const res = NOW[ab.type](c, p, u, ab, id, x, y, rec);
    if (res.error) return res;                   // reddedilen istek beklemeyi başlatmaz
    commit(c, p, u, rec, id, ab, c.elapsed + ab.castLock);
    return { ok: true, ability: id, cd: ab.cd, ms: 0, ...res };
  }

  const D = ab.aim === 'dir' && !aim ? direction(u, x, y) : null;
  if (D?.error) return D;
  const job = u.cast = {
    id, ab, p, rec, u, from: c.elapsed, at: c.elapsed + windLeft(c, u, ab), firm: !!ab.unstoppable, still: !ab.aim, room: CATCH_UP,
    aiming: aim, fp: !!u.ctl, D: null, wave: 0, x: 0, y: 0, hit: null, off: false,
    fx: u.fx, fy: u.fy, v: u.state === 'run' || u.state === 'walk' ? c.unitStats[u.kind].speed : 0,
  };
  (c.skillQ || (c.skillQ = [])).push(job);
  if (aim) return { ok: true, ability: id, hold: 1 };
  return begin(c, job, D);
}

/** Hazırlık kesinleşti: bekleme ve kilit başlar, rakip tehlike sınırını görür */
function begin(c, J, D) {
  const { id, ab, p, rec, u } = J;
  J.aiming = false; J.D = D;
  // Mızrak omuzda beklediyse kilit atıştan sayılır
  commit(c, p, u, rec, id, ab, Math.max(J.from + ab.wind, c.elapsed) + ab.castLock - ab.wind);
  const wait = Math.max(0, J.at - c.elapsed), more = { ab: id, fx: r2(D ? D.ux : u.fx), fy: r2(D ? D.uy : u.fy), ms: ms(c, wait), rm: reach(ab) };
  if (D) more.lm = r2(laneEnd(c, u, D, ab.rangeM).m);
  announce(c, p, u, 'cast', more);
  if (wait <= EPS) { strike(c, J, 0); if (J.wave < 0) J.off = true; }
  return { ok: true, ability: id, cd: ab.cd, ms: more.ms };
}

const reach = (ab) => (ab.radiiM ? ab.radiiM[ab.radiiM.length - 1] : ab.radiusM ?? ab.blastM ?? r2(ab.radius / LX));

function commit(c, p, u, rec, id, ab, lockUntil) {
  cooldowns(rec)[id] = c.elapsed + ab.cd;
  rec.lockUntil = lockUntil; rec.lockId = id;
  c.stats.add(p.id, 'abilities');
  c.hasBurst = true;
}

/** Mızrak bırakıldı */
function throwAim(c, u, rec, id, ab, x, y) {
  const J = u.cast, N = rec.next;
  const waiting = !J?.aiming && N && N.id === id && N.phase === 'aim' && N.u === u;      // nişan isteği daha kilidin açılmasını bekliyor
  if (!waiting && !(J?.aiming && J.id === id)) return { error: 'Önce nişan al.' };
  if ((u.staggerUntil || 0) > c.elapsed) return { error: 'Sersemledin.' };
  const D = direction(u, x, y);
  if (D.error) return D;
  if (waiting) {
    N.phase = undefined; N.wx = x; N.wy = y;
    return { ok: true, ability: id, cd: ab.cd, ms: ms(c, Math.max(0, rec.lockUntil - c.elapsed) + windLeft(c, u, ab)) };
  }
  J.at = Math.max(J.from + windLeft(c, u, ab), c.elapsed + THROW_WARN * c.timeScale);
  return begin(c, J, D);
}

/** Mızraktan vazgeçildi: bekleme başlamaz */
function cancelAim(u, rec, id) {
  if (rec.next?.id === id) rec.next = null;
  if (u.cast?.aiming) drop(u.cast);
  else if (u.cast?.id === id) return { error: 'Mızrak elden çıktı.' };
  return { ok: true, ability: id };
}

function drop(J) {
  J.off = true;
  if (J.u.cast === J) J.u.cast = null;
}

/** Yön yer ölçüsünde birim vektördür (mx, my); k: o yönde 1 m kaç mantıksal birim; ux, uy: mantıksal uzayda birim vektör */
function direction(u, x, y) {
  const dx = (x - u.wx) / LX, dy = (y - u.wy) / LY, d = Math.hypot(dx, dy);
  if (!(d < 1e5)) return { error: 'Yönünü seç.' };
  if (d < 0.3) return { error: 'Biraz daha uzağa dokun.' };
  const mx = dx / d, my = dy / d, k = Math.hypot(mx * LX, my * LY);
  return { mx, my, k, ux: mx * LX / k, uy: my * LY / k };
}

// ---------------------------------------------------------------- anında işleyenler

/** Çevredeki dostlara (müttefik dahil) süreli etki ver; etkilenenleri döner */
function bless(c, p, u, ab, field) {
  const list = [];
  for (const o of c.units.values()) {
    if (o.hp <= 0 || o.teamId !== p.teamId || Math.hypot(o.wx - u.wx, o.wy - u.wy) > ab.radius) continue;
    o[field] = c.elapsed + ab.dur;
    list.push(o);
  }
  return list;
}

const NOW = {
  warcry(c, p, u, ab, _id, _x, _y, rec) {
    const list = bless(c, p, u, ab, 'cryUntil');
    rec.cry = { until: c.elapsed + ab.dur, max: c.elapsed + ab.durMax, add: ab.killSec, units: new Set(list) };
    announce(c, p, u, 'warcry', { r: ab.radius, dur: ab.dur });
    return { count: list.length };
  },

  shieldwall(c, p, u, ab, _id, _x, _y, rec) {
    const list = bless(c, p, u, ab, 'wallUntil'), by = { rec, left: 10 };       // left: bu duvardan alınabilecek ulti puanı
    for (const o of list) o.wallBy = by;
    announce(c, p, u, 'shieldwall', { r: ab.radius, dur: ab.dur });
    return { count: list.length };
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
      o.ralHit = 1;                                    // ilk vuruş ağırdır (index.js → strikeMult harcar)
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

  breach(c, p, u, ab, id, x, y) {
    const D = direction(u, x, y);
    if (D.error) return D;
    c._clearUnitOrders(u);
    u.stance = 'aggressive';
    u.isGarrisoned = false;
    u.homeCampId = null;
    u.dash = { dx: D.ux, dy: D.uy, v: ab.speedM * D.k, left: ab.rangeM * D.k, until: c.elapsed + ab.rangeM / ab.speedM + 0.4, hit: new Set(), id };
    u.fx = D.ux; u.fy = D.uy;
    announce(c, p, u, 'breach', { fx: r2(D.ux), fy: r2(D.uy) });
    return {};
  },
};

/** Nişan noktasına en yakın düşman: birim, yapı ya da kurt ini. Boşluk: gövdenin dışında kalan uzaklık, en çok pick */
const T = { x: 0, y: 0, unit: null, st: null, den: null };
function targetAt(c, u, x, y, pick) {
  T.x = x; T.y = y; T.unit = T.st = T.den = null;
  let best = pick;
  c.grid.query(x, y, pick + 12, buf);
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i];
    if (!foe(c, u, o)) continue;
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

// ---------------------------------------------------------------- vuruşlar

/** Dönen true: işin dalgası sürüyor */
const STRIKE = {
  quake(c, J) {
    const { u, p, ab } = J, dmg = c.unitStats[u.kind].dmg, R = ab.radius / LX, inner = ab.radiusIn / LX;
    announce(c, p, u, 'quake', { r: ab.radius });
    pound(c, J, u.wx, u.wy, R, (d) => dmg * (d <= inner ? ab.dmgMult : ab.dmgOut), dmg * ab.dmgMult * ab.struct, ab.stagger, ab.knock);
  },

  banner(c, J) {
    const { u, p, rec, ab } = J;
    const S = rec.std = { x: r1(u.wx), y: r1(u.wy), r: ab.radiusM, until: c.elapsed + ab.dur, p, heal: ab.heal };
    (c.banners || (c.banners = [])).push(S);
    announce(c, p, u, 'banner', { rm: ab.radiusM, dur: ab.dur });
  },

  spear(c, J) {
    const { u, p, ab, D } = J, E = laneEnd(c, u, D, ab.rangeM), list = [];
    announce(c, p, u, 'spear', { fx: r2(D.ux), fy: r2(D.uy), tx: r1(E.x), ty: r1(E.y), rm: ab.blastM });
    // Hat: önce yakındaki, deldikçe azalarak
    c.grid.query((u.wx + E.x) / 2, (u.wy + E.y) / 2, (E.m / 2 + ab.blastM) * LX + PAD, buf);
    for (let i = 0; i < buf.length; i++) {
      const o = buf[i];
      if (!foe(c, u, o)) continue;
      const dx = (o.wx - u.wx) / LX, dy = (o.wy - u.wy) / LY, t = dx * D.mx + dy * D.my;
      const lane = t >= 0 && t <= E.m && Math.abs(dx * D.my - dy * D.mx) <= ab.widthM, burst = ground(o.wx - E.x, o.wy - E.y) <= ab.blastM;
      if (lane || burst) list.push({ o, t, lane, burst });
    }
    list.sort((a, b) => a.t - b.t);
    let dmg = ab.dmg;
    for (const { o, lane, burst } of list) {
      // Tek isabet: hat ve patlamadan yüksek olanı. isCleave: hasar sabit kalır (kale seviyesi, zırh çarpanı işlemez)
      const hit = Math.max(lane ? dmg : 0, burst ? ab.blastDmg : 0);
      if (lane) dmg = Math.max(ab.dmgMin, dmg * ab.pierce);
      hurt(c, u, o, hit, true);
      if (o.hp > 0) stagger(c, o, ab.stagger);
    }
    // Yapı ve in: saplandığı 85, patlamanın yetiştiği 48 üstünden
    const fixed = ab.struct / (u.dmgMult || 1);
    buildings(c, J, E.x, E.y, ab.blastM, (s) => (s === E.on ? ab.dmg : ab.blastDmg) * fixed);
    swing(c, u);
  },

  doom(c, J, dt) {
    const { u, p, rec, ab } = J, k = J.wave;
    if (!k) {
      rec.ult = 0;
      J.at = c.elapsed; J.x = u.wx; J.y = u.wy;
      u.firmUntil = c.elapsed + 3 * ab.step;          // dalgalar inerken de sersemletilemez (savuşturulsa bile)
      announce(c, p, u, 'doom', { rm: ab.radiiM });
    } else if (c.elapsed < J.at + k * ab.step - dt / 2) return true;       // en yakın tikte
    const dmg = c.unitStats[u.kind].dmg * ab.dmgMults[k];
    ultBlow = true;
    try { pound(c, J, J.x, J.y, ab.radiiM[k], () => dmg, dmg * ab.struct, ab.staggers[k], 0); } finally { ultBlow = false; }
    return ++J.wave < ab.radiiM.length;
  },
};

/** Hazırlık bitti, vur. Dalgası kalan iş kuyrukta sürer (J.wave > 0), bitenin J.wave'i -1 olur */
function strike(c, J, dt) {
  if (J.u.cast === J) J.u.cast = null;
  if (!STRIKE[J.ab.type](c, J, dt)) J.wave = -1;
  c.hasBurst = true;
}

function swing(c, u) {
  u.atkTimer = Math.max(u.atkTimer || 0, 0.4);        // darbenin kendisi de bir hamledir
  if (u.ctl) u.ctl.swingUntil = c.elapsed + 0.5;
}

function hurt(c, u, o, dmg, fixed) {
  if (o.ownerId !== 'wild') fought(c, u);
  c._applyUnitDamage(u, o, dmg, false, 'arrow', fixed ? { isCleave: true } : undefined);
}

/** Daire vuruşu: (x, y)'den R metre içindeki, bu yetenekten henüz darbe yememiş her düşmana bir kez */
function pound(c, J, x, y, R, dmgAt, structDmg, sec, knock) {
  const u = J.u, hit = J.hit || (J.hit = new Set());
  let any = false;
  c.grid.query(x, y, R * LX + PAD, buf);
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i];
    if (hit.has(o) || !foe(c, u, o)) continue;
    const d = ground(o.wx - x, o.wy - y);
    if (d > R) continue;
    hit.add(o); any = true;
    hurt(c, u, o, dmgAt(d), false);
    if (o.hp > 0) blast(c, u, o, x, y, d, R, sec, knock);
  }
  if (buildings(c, J, x, y, R, () => structDmg)) any = true;
  if (any && u.zoneId >= 0) c.contestedZones.add(u.zoneId);
  swing(c, u);
}

/** Dairenin değdiği düşman yapılar ve inler, yetenek başına bir kez */
function buildings(c, J, x, y, R, dmgOf) {
  const u = J.u, hit = J.hit || (J.hit = new Set()), flat = (dx, dy) => ground(dx, dy) * LX;
  let any = false;
  for (const q of c.players.values()) {
    if (q.eliminatedAt || !c._isHostile(u.ownerId, u.teamId, q.id, q.teamId)) continue;
    for (let i = q.structures.length - 1; i >= 0 && !q.eliminatedAt; i--) {     // sondan başa: yıkılan yapı listeden düşer; kale yıkılırsa krallık biter
      const s = q.structures[i];
      if (!s || s.hp <= 0 || hit.has(s)) continue;
      const [sx, sy] = structCenter(s);
      if (flat(sx - x, sy - y) > R * LX + structRadius(s.code)) continue;
      hit.add(s); any = true;
      fought(c, u);
      c._applyStructureDamage(u, q, s, dmgOf(s));
    }
  }
  for (const den of c.wolfDens) {
    if (den.destroyed || den.hp <= 0 || hit.has(den) || flat(den.denWx - x, den.denWy - y) > R * LX + DEN_RADIUS) continue;
    hit.add(den); any = true;
    c._applyDenDamage(u, den, dmgOf(den));
  }
  return any;
}

/** Yer sarsıntısı: düşmanı dışarı savur ve sersemlet; kenarda itme yarıya iner */
function blast(c, u, o, x, y, d, R, sec, knock) {
  if (knock) {
    const k = knock * (1 - 0.5 * d / R), l = Math.hypot((o.wx - x), (o.wy - y) * LX / LY);
    if (l > 0.5) shove(c, o, (o.wx - x) / l * k, (o.wy - y) / l * k); else shove(c, o, u.fx * k, u.fy * k);
  }
  stagger(c, o, sec);
}

/** Mızrağın saplandığı yer: menzilin sonu, dağ, düşman yapısı ya da in → { m, x, y, on }. Dost yapının ve suyun üstünden geçer */
function laneEnd(c, u, D, range) {
  const at = (m) => ({ m, x: u.wx + D.mx * m * LX, y: u.wy + D.my * m * LY, on: null });
  for (let m = 0.25; m <= range; m += 0.25) {
    const E = at(m), X = E.x / LX, Y = E.y / LY;
    const s = c.cellOcc.get(`${Math.round((X + Y) * Math.SQRT1_2)},${Math.round((Y - X) * Math.SQRT1_2)}`);
    const q = s && c.players.get(s.ownerId);
    if (q && c._isHostile(u.ownerId, u.teamId, q.id, q.teamId)) { E.on = q.structures.find((t) => t.id === s.structId) || null; return E; }
    if (c.nav.isTerrainBlocked(E.x, E.y, true)) return at(m - 0.25);
    for (const den of c.wolfDens) if (!den.destroyed && den.hp > 0 && Math.hypot(den.denWx - E.x, den.denWy - E.y) < DEN_RADIUS) { E.on = den; return E; }
  }
  return at(range);
}

/** Düşmanı it: önce tam, olmazsa yarı yol (dağa, suya, duvara ya da komşu bölgeye itmez) */
function shove(c, o, dx, dy) {
  if (o.cast?.firm) return;
  for (let k = 1; k >= 0.5; k -= 0.5) {
    const nx = o.wx + dx * k, ny = o.wy + dy * k;
    if (c._zoneAt(nx, ny, o.zoneId) !== o.zoneId) continue;
    if (c.nav.isTerrainBlocked(nx, ny, c.lakesFrozen) || c._findBlockingWall(o, nx, ny)) continue;
    o.wx = nx; o.wy = ny;
    return;
  }
}

// ---------------------------------------------------------------- tik

/** Hazırlık kesildi (ölüm ya da sersemletme) */
function interrupt(c, J, why) {
  drop(J);
  if (J.ab.cd) cooldowns(J.rec)[J.id] = c.elapsed + CUT_CD;
  J.rec.lockUntil = Math.min(J.rec.lockUntil || 0, c.elapsed);
  c._pushEvent({ type: 'castEnd', unitId: J.u.id, ab: J.id, why }, true);
}

/** Kuyruktaki işi bir tik ilerlet; true = sürüyor */
function stepJob(c, J, dt) {
  if (J.off) return false;
  const u = J.u, dead = u.hp <= 0 || c.units.get(u.id) !== u;
  if (J.wave > 0) {                                  // kalan dalgalar; komutan öldüyse söner
    if (dead) return false;
    strike(c, J, dt);
    return J.wave > 0;
  }
  if (dead) { interrupt(c, J, 'dead'); return false; }
  if (!J.firm && (u.staggerUntil || 0) > c.elapsed) { interrupt(c, J, 'stun'); return false; }
  if (J.aiming) {
    // Gözden çıktı, koptu ya da bırakmayı unuttu: mızrak iner, bekleme başlamaz
    if ((J.fp && !u.ctl) || c.elapsed > J.from + J.ab.holdMax + HOLD_GRACE) { drop(J); return false; }
    return true;
  }
  if (c.elapsed < J.at - EPS) return true;
  strike(c, J, dt);
  return J.wave > 0;
}

/** Her tik bir kez, birim döngüsünden önce */
function tickSkills(c, dt, defs) {
  if (c.status === 'ended') { clearSkills(c); return; }
  const Q = c.skillQ;
  if (Q && Q.length) {
    let n = 0;
    for (let i = 0; i < Q.length; i++) { const J = Q[i]; if (stepJob(c, J, dt)) Q[n++] = J; }
    if (Q.length > n) Q.length = n;
  }
  if (c.banners && c.banners.length) tickBanners(c, dt);
  for (const p of c.players.values()) {
    if (p.eliminatedAt || !p.heroes) continue;
    for (const kind in p.heroes) {
      const rec = p.heroes[kind], u = rec.unitId == null ? null : c.units.get(rec.unitId);
      if (!u || u.hp <= 0) { rec.next = null; continue; }
      const N = rec.next;
      if (N && !u.cast && c.elapsed >= rec.lockUntil - EPS) {
        rec.next = null;
        if (N.u === u) useAbility(c, p, defs[kind], u, rec, N.id, N);
      }
      if (inFight(c, u)) rec.fightAt = c.elapsed;
      if (rec.fightAt !== undefined && c.elapsed - rec.fightAt <= FIGHT_SEC) Control.gainUlt(c, u, FIGHT_ULT * dt);
    }
  }
}

/** Komutan bu tikte vuruldu ya da (kendi başına) vuruyor mu? Kurtlar sayılmaz; göz modunun vuruşunu fp_combat.js bildirir */
function inFight(c, u) {
  if (u.hurtUntil > c.elapsed) {
    const a = c.units.get(u.lastAttackerId);
    if (!a || a.ownerId !== 'wild') return true;
  }
  if (u.ctl || u.cast || u.state !== 'attack') return false;
  const id = u.engagedTargetId;                       // eksi: yapı
  return id < 0 || (id > 0 && (c.units.get(id)?.ownerId ?? 'wild') !== 'wild');
}

const inside = (S, u) => ground(u.wx - S.x, u.wy - S.y) <= S.r;

/** Dikili sancaklar: alanındaki dostlar iyileşir, stdBy ile korunur (index.js → guardDamage) */
function tickBanners(c, dt) {
  const L = c.banners;
  for (let k = L.length - 1; k >= 0; k--) {
    const S = L[k];
    if (c.elapsed >= S.until || S.p.eliminatedAt) { S.until = Math.min(S.until, c.elapsed); L[k] = L[L.length - 1]; L.pop(); continue; }
    c.grid.query(S.x, S.y, S.r * LX + PAD, buf);
    for (let i = 0; i < buf.length; i++) {
      const o = buf[i];
      if (o.hp <= 0 || o.teamId !== S.p.teamId || !inside(S, o) || !c.units.has(o.id)) continue;
      o.stdBy = S;
      if (o.stdHealAt === c.elapsed) continue;          // iki sancağın şifası toplanmaz
      o.stdHealAt = c.elapsed;
      if (o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * S.heal * dt);
    }
  }
}

/** Kuşbakışı komutanı hazırlıkta yerinde durur (doom'da brake sn yavaşlar). true = bu tikin yapay zekâsı atlanır */
function tickCast(c, u, _st, dt) {
  const J = u.cast;
  if (!J || J.aiming || u.ctl) return false;
  if (J.D) { u.fx = J.D.ux; u.fy = J.D.uy; }
  u.state = J.firm ? 'attack' : 'idle';
  u.runTime = 0;
  const brake = J.ab.brake || 0, t = c.elapsed - J.from - dt / 2;
  if (J.v && t < brake) {
    c._stepUnit(u, J.fx, J.fy, J.v * (1 - Math.max(0, t) / brake) * dt, false);
    const z = c._zoneAt(u.wx, u.wy, u.zoneId);
    if (z >= 0) u.zoneId = z;
  }
  return true;
}

/** Oyuncu komutanı bıraktı ya da koptu: omuzdaki mızrak iner, saklı istek silinir. Kesinleşmiş vuruş (en çok 1 sn) sürer */
function dropPending(u, rec) {
  if (rec) rec.next = null;
  if (u?.cast?.aiming) drop(u.cast);
}

/** Bütün işleri ve sancakları sil (maç sonu) */
function clearSkills(c) {
  if (c.skillQ) { for (const J of c.skillQ) drop(J); c.skillQ.length = 0; }
  if (c.banners) c.banners.length = 0;
}

/** Nara uzaması: etkisindeki asker düşman devirdi */
function extendCry(c, attacker) {
  if (!(attacker.cryUntil > c.elapsed)) return;
  for (const p of c.players.values()) {
    if (p.teamId !== attacker.teamId || !p.heroes) continue;
    for (const kind in p.heroes) {
      const Y = p.heroes[kind].cry;
      if (!Y || Y.until <= c.elapsed || Y.until >= Y.max || !Y.units.has(attacker)) continue;
      Y.until = Math.min(Y.max, Y.until + Y.add);
      for (const o of Y.units) if (o.hp > 0 && o.cryUntil < Y.until) o.cryUntil = Y.until;
    }
  }
}

const ultPoints = (rec) => Math.floor(Math.min(100, rec?.ult || 0) + EPS);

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
    // Dalışta tickControl çalışmadı: geçen süre yürüme payı sayılırsa komutan menzili aşıp kayar
    if (u.ctl) { u.ctl.wall = performance.now(); u.ctl.late = 0; }
  };
  if (!ab || c.elapsed > D.until || D.left <= 0.01) { end(); return false; }

  // İnce adımlarla ilerle: dağ, su ve düşman duvarı dalışı durdurur
  u.moveOrder = true; // oyuncu emri: bölge sınırı serbest
  let go = Math.min(D.left, D.v * dt), stopped = false;
  while (go > 0.01) {
    const s = Math.min(8, go);
    const bx = u.wx, by = u.wy;
    if (!c._stepUnit(u, D.dx, D.dy, s, false) || Math.hypot(u.wx - bx, u.wy - by) < s * 0.4) { stopped = true; break; }
    go -= s; D.left -= s;
    c.grid.query(u.wx, u.wy, ab.width + 12, buf);
    for (let i = 0; i < buf.length; i++) {
      const o = buf[i];
      if (D.hit.has(o.id) || !foe(c, u, o)) continue;
      if (Math.hypot(o.wx - u.wx, o.wy - u.wy) > ab.width) continue;
      D.hit.add(o.id);
      if (o.ownerId !== 'wild') fought(c, u);
      c._applyUnitDamage(u, o, Math.round(st.dmg * ab.dmgMult), false, 'arrow', { charged: true });
      if (o.hp > 0) knock(c, u, o, D, ab);
    }
  }
  u.fx = D.dx; u.fy = D.dy;
  u.state = 'run';
  const z = c._zoneAt(u.wx, u.wy, u.zoneId);
  if (z >= 0) u.zoneId = z;
  if (stopped || D.left <= 0.01) end();
  c.hasBurst = true;
  return true;
}

/** Düşmanı dalış hattından yana savur */
function knock(c, u, o, D, ab) {
  const side = (o.wx - u.wx) * -D.dy + (o.wy - u.wy) * D.dx >= 0 ? 1 : -1;
  shove(c, o, (-D.dy * side * 0.85 + D.dx * 0.5) * ab.knock, (D.dx * side * 0.85 + D.dy * 0.5) * ab.knock);
  stagger(c, o, ab.stagger);
}

// ---------------------------------------------------------------- bot

const foes = [];
/** Bot komutan (ve kopan oyuncunun yerine): karar başına en çok bir yetenek, yalnız işe yarayacağı anda */
function botAbilities(c, p, def, u, rec) {
  if (!u || u.dash || u.cast || u.stance === 'retreat' || (u.staggerUntil || 0) > c.elapsed || (rec.lockUntil || 0) > c.elapsed) return undefined;
  const all = def.abilities || {}, now = c.elapsed;
  const ready = (id) => all[id] && abilityLeft(c, rec, id) <= 0;
  const use = (id, to) => useAbility(c, p, def, u, rec, id, to);
  const quakeR = all.quake ? all.quake.radius / LX * 0.85 : 0, stdR = all.banner ? all.banner.radiusM : 0;
  // hit: son saniyelerde darbe yiyen dost · idle: çatışma dibindeyken vuruşmayan dost · close: darbenin yetişeceği düşman ·
  // under: sancağın altında kalacak dost · ring: 7 m içindeki düşman
  let friends = 0, hit = 0, idle = 0, close = 0, under = 0, ring = 0, mx = 0, my = 0, near = null, nearD = Infinity;
  foes.length = 0;
  for (const o of c.units.values()) {
    if (o.hp <= 0) continue;
    const dx = o.wx - u.wx, dy = o.wy - u.wy, d = Math.hypot(dx, dy);
    if (d > 130) continue;
    if (o.ownerId === p.id) {
      friends++;
      if (ground(dx, dy) <= stdR) under++;
      if ((o.provokedUntil || 0) > now) hit++;
      if (o !== u && o.state !== 'attack' && o.stance !== 'retreat') idle++;
    } else if (o.ownerId !== 'wild' && c._isHostile(p.id, p.teamId, o.ownerId, o.teamId)) {
      if (ground(dx, dy) <= 7) ring++;
      if (o.zoneId !== u.zoneId) continue;
      foes.push(o); mx += o.wx; my += o.wy;
      if (ground(dx, dy) <= quakeR) close++;
      if (d < nearD) { nearD = d; near = o; }
    }
  }
  if (ring >= 5 && all.doom && (rec.ult || 0) >= all.doom.ult - EPS) return use('doom');
  // Kalkan duvarı ve sancak kule altında da işe yarar: karşıda asker olması gerekmez
  if (friends >= 5 && hit >= 3 && ready('shieldwall')) return use('shieldwall');
  if (friends >= 6 && hit >= 3 && under >= 4 && ready('banner')) return use('banner');
  if (foes.length < 3 || u.state !== 'attack') return undefined;
  if (close >= 3 && ready('quake')) return use('quake');
  if (friends >= 5 && ready('warcry')) return use('warcry');
  if (ready('spear')) { const to = bestLane(u, all.spear); if (to) return use('spear', { wx: to.wx, wy: to.wy }); }
  if (idle >= 4 && ready('rally')) return use('rally', { wx: near.wx, wy: near.wy });
  if (u.hp > u.maxHp * 0.4 && ready('breach')) return use('breach', { wx: mx / foes.length, wy: my / foes.length });
  return undefined;
}

/** Mızrak için en kalabalık hat: en az 2 düşman delinmeli (okçu yeğlenir). En çok 16 yön denenir */
function bestLane(u, ab) {
  let best = null, top = 0;
  for (let i = 0; i < foes.length && i < 16; i++) {
    const D = direction(u, foes[i].wx, foes[i].wy);
    if (D.error) continue;
    let n = 0, score = 0;
    for (const o of foes) {
      const dx = (o.wx - u.wx) / LX, dy = (o.wy - u.wy) / LY, t = dx * D.mx + dy * D.my;
      if (t < 0 || t > ab.rangeM || Math.abs(dx * D.my - dy * D.mx) > ab.widthM) continue;
      n++; score += o.kind === 'archer' ? 1.5 : 1;
    }
    if (n >= 2 && score > top) { top = score; best = foes[i]; }
  }
  return best;
}

module.exports = { useAbility, abilityLeft, tickDash, tickSkills, tickCast, botAbilities, dropPending, clearSkills, extendCry, ultPoints, inside, isUltBlow: () => ultBlow };
