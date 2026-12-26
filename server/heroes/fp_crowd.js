// Komutan gözü: yönetilen komutanı saran kalabalık. Hasara ve menzile dokunmaz; kimin nerede duracağını ve sıranın kimde
// olduğunu belirler, vuruşu blitz.js'in olağan yapay zekâsı yapar (atkTimer'ı burası kurar).
//  * jeton: aynı anda en çok 1-3 yakın dövüşçü saldırır, darbeler arka arkaya iner; ötekiler sırasını bekler,
//  * yarım ay: bekleyenler komutanın çevresinde sıra sıra yer tutar, kıpırdar, kanada yürür, boşalan yeri doldurur,
//  * okçular geride durur, yaklaşılınca çekilir, sırayla atar,
//  * hazırlık: 'windup' olayı darbeden ms kadar önce gider, darbe tam o tikte iner (istemci silahı ona göre kaldırır; savuşturma payı),
//  * vurulan geri sendeler, birkaçı birden vurulursa çember açılır ve yeniden kurulur,
//  * komutanın sınır ötesinden vurduğu asker birkaç saniye çizgiyi geçip karşılık verir, sonra yerine döner,
//  * dostlar atın yolundan yana çekilir; düşman safını yararken at yavaşlar.
// Olay: windup { unitId, targetId, ms }   ms: darbeye kalan gerçek süre; 0 = saldırı bozuldu
// Yer ölçüsü metredir (Control.LX, LY); yalnız dostların çekilmesi ve gövde itmesi blitz.js ayrıştırmasının ölçüsündedir (ISO_Y).
const Control = require('./control');

const { LX, LY } = Control;
const ISO_Y = 0.82;            // blitz.js FORM_ISO_Y
const CONFIG = {
  radius: 100,                 // ilgilenilen çevre (mantıksal)
  yieldAhead: 60, yieldPad: 4, yieldSpeed: 60,      // dost: önündeki koridor, boşluk payı, çekilme hızı (birim/sn)
  drag: 0.1, dragMax: 3,       // önünde temas eden her düşman hızı bu oranda keser (en çok 3)

  take: 6.6,                   // bu uzaklıktan sonra (m) saldıranı bu dosya yürütür; ötesinde yol bulma blitz'indir
  ring: 3.0, rowGap: 1.25,     // ilk sıranın uzaklığı, sıra arası (m)
  room: 1.35,                  // sırada iki kişi arası (m)
  arc: 1.65,                   // yarım ayın yarı açısı (rad)
  spread: 0.75,                // az kişiyken iki kişi arasındaki en geniş açı
  turn: 0.45,                  // yarım ayın komutanın baktığı yöne dönme hızı (rad/sn)
  walk: 1.25,                  // yer değiştirirken yürüyüş (m/sn)
  tokens: [2, 6],              // bu sayıya kadar 1 ve 2 kişi birden saldırır, fazlasında 3
  gap: 0.3,                    // iki darbe arası en az (sn)
  pace: 1.35, paceMin: 1.1,    // bir darbeye düşen ortalama süre: az kişi → kalabalık (sn; ağır vuranda uzar)
  windup: { soldier: 0.5, paladin: 0.7, knight: 0.6, wolf: 0.4, wolf_alpha: 0.5, archer: 0.6, commander: 0.6 },
  bow: { near: 5, pace: 1.9, paceMin: 0.9, most: 5 },      // okçu: bundan yakına düşünce çekilir (m); iki ok arası (sn); most: fazlası başka hedefe döner
  flinch: 2.4, scatter: 4, scatterSec: 1.1,         // vurulanın sendeleme hızı (m/sn); ikisi birden vurulunca açılma hızı ve süresi
  revenge: 4,                  // sınır ötesinden vurulan bu kadar saniye çizgiyi geçebilir
};

const buf = [], foes = [], bows = [], wait = [], row = [], slots = [];
const TAU = Math.PI * 2;
const WAIT = 0, GO = 1, WIND = 2, BACK = 3;         // o._fpPhase
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - TAU * Math.round(a / TAU);

/** Dizi içi sıralama: birkaç eleman, neredeyse sıralı; kapanış ve ayırma yok */
function sortBy(list, key) {
  for (let i = 1; i < list.length; i++) {
    const u = list[i];
    let j = i - 1;
    for (; j >= 0 && list[j][key] > u[key]; j--) list[j + 1] = list[j];
    list[j + 1] = u;
  }
}

/** İtme: arazi ve bölge sınırını blitz denetler, duvarın içine de itilmez */
function nudge(c, o, dx, dy) {
  if (dx * dx + dy * dy < 0.01 || c._findBlockingWall(o, o.wx + dx, o.wy + dy)) return;
  c._nudgeUnit(o, dx, dy);
}

/** o okçusu için yönetilen komutan h dolu mu: fazlalık sayıldıysa ya da dışarıdan geliyorsa ve yer yoksa */
const crowded = (c, o, h, isCurrent) => (isCurrent ? o._fpSpare >= c._unitTick - 1 : (h.fpCrowd?.bows || 0) >= CONFIG.bow.most);

const crowdOf = (u) => u.fpCrowd || (u.fpCrowd = { mid: 0, on: -9, next: 0, left: 0, debt: 0, land: -9, open: 0, arrow: 0, bows: 0 });

// ---------------------------------------------------------------- çevre

function aroundHero(c, u, dt) {
  const stats = c.unitStats, hr = stats[u.kind].rad, el = c.elapsed, K = crowdOf(u);
  const mx = u.wx - (u._preWx ?? u.wx), my = (u.wy - (u._preWy ?? u.wy)) / ISO_Y, moved = Math.hypot(mx, my);
  const dirX = moved > 0.01 ? mx / moved : 0, dirY = moved > 0.01 ? my / moved : 0, moving = moved / dt > 14;
  const hx = u.wx / LX, hz = u.wy / LY;
  let contacts = 0, hurt = 0;
  foes.length = bows.length = 0;

  c.grid.query(u.wx, u.wy, CONFIG.radius, buf);
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i];
    o._fpOwn = false;
    if (o === u || o.hp <= 0 || o.ctl || o.dash || o.cast || !c.units.has(o.id)) continue;      // yetenek hazırlığındaki komutan yerinde durur
    const st = stats[o.kind] || stats.soldier, x = o.wx - u.wx, y = (o.wy - u.wy) / ISO_Y, d = Math.hypot(x, y);
    if (d > CONFIG.radius) continue;
    if (!c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) {
      if (moving && o.state !== 'attack') giveWay(c, o, x, y, dirX, dirY, hr + st.rad + CONFIG.yieldPad, dt);
      continue;
    }
    if (moving && d < (hr + st.rad) * 1.15 && x * dirX + y * dirY > d * 0.3) contacts++;
    const struck = o.lastAttackerId === u.id && o.hurtUntil > el && o._fpHurt !== o.hurtUntil;
    if (struck) avenge(c, u, o);
    if ((o.trappedUntil || 0) > el) continue;
    const mine = o._fpBack && o._fpBack.hero === u && !o._fpBack.home;
    if (mine) { o.lastAttackerId = u.id; o.provokedUntil = Math.max(o.provokedUntil || 0, el + dt * 2); }      // menzile girince yapay zekâ vurabilsin
    const after = o.ownerId === 'wild' ? (o.engagedTargetId === u.id || (d < 70 && o.state === 'run' && o.wolfRole !== 'retreat')) : o._tgtId === u.id || (mine && !o._tgtId);
    const stun = (o.staggerUntil || 0) > el;
    if (!after && !(stun && o._fpT >= c._unitTick - 1)) {
      if (!o._tgtId && !o.engagedTargetId && d < 60) o.atkTimer = Math.max(o.atkTimer || 0, dt * 1.5);      // komutanı yeni görecek: ilk vuruşu da sırayla
      continue;
    }

    // Yer: tikin başındaki konum. Yapay zekânın bu tikteki adımı ve ayrıştırma yok sayılır, adımı burası atar.
    // Sersemleyen adım atmaz ama bu tikte savrulmuş olabilir (yarma, yer sarsma): o olduğu yerden sayılır
    o._fpFromX = stun ? o.wx : o._preWx ?? o.wx; o._fpFromY = stun ? o.wy : o._preWy ?? o.wy;
    const px = o._fpFromX / LX - hx, pz = o._fpFromY / LY - hz, dist = Math.sqrt(px * px + pz * pz);
    if (!(o._fpT >= c._unitTick - 1)) {
      o._fpPhase = WAIT; o._fpAt = 0; o._fpRow = 9; o._fpWalk = true; o._fpStuck = 0; o._fpFree = 0;
      o._fpLast = el - (o.id * 0.6180339887 % 1) * 3;                                     // sıra: kim önce saldıracak
      o._fpVx = (o.wx - (o._preWx ?? o.wx)) / LX / dt; o._fpVz = (o.wy - (o._preWy ?? o.wy)) / LY / dt;
    }
    o._fpT = c._unitTick;
    o._fpX = px; o._fpZ = pz; o._fpD = dist; o._fpAng = Math.atan2(pz, px); o._fpStun = stun; o._fpHit = struck; o._fpBody = st.rad / 13;
    if (struck) {
      o._fpHurt = o.hurtUntil; hurt++;
      // Hafif birliğin hazırlığı bozulur; zırhlı ve atlı darbeyi yutar
      if (o._fpPhase === WIND && o._fpAt - el > 0.15 && (stun || st.ranged || o.kind === 'soldier' || o.kind === 'wolf')) drop(c, u, o, K);
      if (st.ranged) nudge(c, o, px / dist * 3.2, pz / dist * 3.2 * ISO_Y); else push(o, CONFIG.flinch);
    }
    if (stun && o._fpPhase !== WAIT) drop(c, u, o, K);
    if (st.ranged) { bows.push(o); continue; }
    if (dist > CONFIG.take + (o._fpRow < 9 ? 1 : 0) || o._fpFree > el) {                  // yolda ya da engelin ardında: yolunu blitz bulur
      if (o._fpPhase !== WAIT) drop(c, u, o, K);
      o.atkTimer = Math.max(o.atkTimer || 0, dt * 1.5);
      if (o.state === 'attack') o.state = 'idle';
      o._fpRow = 9;
      o._fpVx = (o.wx / LX - hx - px) / dt; o._fpVz = (o.wy / LY - hz - pz) / dt;
      continue;
    }
    o._fpOwn = true;
    foes.push(o);
  }
  // Hız borcu: control.js'in hız kredisi eksiye düşünce sonraki tik o oranda kısa yürünür
  if (contacts) u.ctl.credit = u.ctl.credit * 0.5 - dt * CONFIG.drag * Math.min(CONFIG.dragMax, contacts);

  // Bir savuruş birkaç kişiyi birden vurdu: yakındakiler de geri açılır, çember sonra yeniden kurulur
  if (hurt >= 2) {
    K.open = el + CONFIG.scatterSec; K.next = Math.max(K.next, el + 0.6);
    for (let i = 0; i < foes.length; i++) if (foes[i]._fpD < 4.2 && foes[i]._fpPhase !== WIND) push(foes[i], foes[i]._fpHit ? CONFIG.scatter : CONFIG.scatter * 0.6);
  }
  if (foes.length) surround(c, u, K, hr, dt);
  // Okçular sırayla atar: fazlası boş beklemesin (hedefi blitz.js seçer → crowded)
  K.bows = bows.length;
  for (let i = CONFIG.bow.most; i < bows.length; i++) bows[i]._fpSpare = c._unitTick;
  if (bows.length) archers(c, u, K, dt);

  // At kalabalığa hızla girince ayrıştırma yetişemez: içinde kalan dışına çıkarılır
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i], need = (hr + (stats[o.kind] || stats.soldier).rad) * 0.92;
    if (o === u || o.hp <= 0 || o.ctl || o.cast) continue;
    let x = o.wx - u.wx, y = (o.wy - u.wy) / ISO_Y, d = Math.hypot(x, y);
    if (d >= need) continue;
    if (d < 0.1) { x = o.id & 1 ? 1 : -1; y = 0; d = 1; }
    nudge(c, o, x / d * (need - d), y / d * (need - d) * ISO_Y);
  }
}

/** Komutandan dışa savrulma (hız; kendiliğinden söner) */
function push(o, v) {
  const d = o._fpD || 1;
  o._fpVx = o._fpX / d * v; o._fpVz = o._fpZ / d * v;
}

/** Jetonu bırak; hazırlıktaysa istemciye "bozuldu" */
function drop(c, u, o, K) {
  if (o._fpPhase === WIND) {
    c._pushEvent({ type: 'windup', unitId: o.id, targetId: u.id, ms: 0 }, true);
    K.next = Math.min(K.next, c.elapsed + 0.5);
  }
  o._fpPhase = WAIT; o._fpLast = c.elapsed;
}

/** Hazırlık başlar: darbe tam tik sınırına, öteki darbelerden en az gap uzağa oturur */
function windUp(c, u, o, K, dt) {
  const at = Math.max(c.elapsed + (CONFIG.windup[o.kind] || 0.5), o._fpBow ? 0 : K.land + CONFIG.gap);
  o._fpPhase = WIND;
  o._fpAt = c.elapsed + Math.ceil((at - c.elapsed) / dt - 0.01) * dt;
  if (!o._fpBow) K.land = o._fpAt;
  o._fpLast = o._fpAt;
  c._pushEvent({ type: 'windup', unitId: o.id, targetId: u.id, ms: Math.round((o._fpAt - c.elapsed) / c.timeScale * 1000) }, true);
}

/** Vuruş anını blitz'in sayacına yazar: sayaç tam _fpAt tikinde biter. false = darbe anı geçti (indi ya da boşa gitti) */
function aim(c, o, dt) {
  const n = Math.round((o._fpAt - c.elapsed) / dt);
  if (n < 1) return false;
  o.atkTimer = (n - 0.5) * dt;
  return true;
}

// ---------------------------------------------------------------- yakın dövüşçüler

/** Komutanın ayağından, o yönde vurabileceği uzaklık (m) */
function strikeRange(st, hr, ang) {
  const ca = Math.cos(ang) * LX, sa = Math.sin(ang) * LY, body = (hr + st.rad) * 1.03 / Math.hypot(ca, sa / ISO_Y);
  return Math.max(body, Math.min(st.range * 0.9 / Math.hypot(ca, sa), body + 0.3));
}

function surround(c, u, K, hr, dt) {
  const stats = c.unitStats, el = c.elapsed, n = foes.length, k = u.ctl;
  let cx = 0, cz = 0, busy = 0;
  wait.length = 0;
  for (let i = 0; i < n; i++) {
    const o = foes[i];
    cx += Math.cos(o._fpAng); cz += Math.sin(o._fpAng);
    if (o._fpPhase === GO || o._fpPhase === WIND) busy++;
    else if (!o._fpStun) wait.push(o);
    // Ön sıradaki yerini kolay kaptırmaz
    o._fpKey = o._fpD + (o._fpRow < 9 ? o._fpRow * 0.9 : 1.8);
  }
  // Yarım ayın ortası: geldikleri yönde kurulur, ağır ağır komutanın baktığı yöne döner
  if (el - K.on > 2) K.mid = Math.atan2(cz, cx);
  K.on = el;
  const look = Math.atan2(k.fy / LY, k.fx / LX);
  K.mid = wrap(K.mid + clamp(wrap(look - K.mid), -CONFIG.turn * dt, CONFIG.turn * dt));

  sortBy(wait, '_fpKey');
  const open = K.open > el ? (K.open - el) / CONFIG.scatterSec : 0;
  for (let r = 0, at = 0; at < wait.length && r < 6; r++) at += seat(c, u, K, r, at, CONFIG.ring + r * CONFIG.rowGap + open * 1.1);

  grant(c, u, K, busy);

  for (let i = 0; i < n; i++) steer(c, u, foes[i], K, stats[foes[i].kind] || stats.soldier, hr, dt);
  apart(u, n, hr, dt);
  for (let i = 0; i < n; i++) settle(c, u, foes[i], stats[foes[i].kind] || stats.soldier, dt);
}

/** Bir sırayı oturt: boş (arazi, yapı, sınır dışı olmayan) yerler ortadan iki yana aranır, açı sırasıyla paylaştırılır. Dönen: oturan sayısı */
function seat(c, u, K, r, at, radius) {
  const left = wait.length - at, least = CONFIG.room / radius, fits = 1 + 2 * Math.floor(CONFIG.arc / least), want = Math.min(left, fits);
  const step = want > 1 ? clamp(2 * CONFIG.arc / (want - 1), least, CONFIG.spread) : 0;
  // Sıra bir yana, sonra öbür yana kayar: kanada yürür, yerinde donmaz
  const mid = K.mid + Math.sin(c.elapsed * 0.33 + r * 2.1 + u.id) * 0.3 + (want & 1 ? 0 : step / 2);
  slots.length = 0;
  for (let i = 0; slots.length < want && i <= fits + 4; i++) {
    const off = (i & 1 ? (i + 1) / 2 : -i / 2) * (step || least), x = u.wx + Math.cos(mid + off) * radius * LX, y = u.wy + Math.sin(mid + off) * radius * LY;
    if (c.nav.isTerrainBlocked(x, y, c.lakesFrozen) || c.nav.isSolidAt(x, y) || (u.zoneId >= 0 && c._zoneAt(x, y, u.zoneId) !== u.zoneId)) continue;
    let j = slots.length;
    for (; j > 0 && slots[j - 1] > off; j--) slots[j] = slots[j - 1];
    slots[j] = off;
  }
  row.length = 0;
  for (let i = 0; i < slots.length; i++) {
    const o = wait[at + i];
    o._fpRel = wrap(o._fpAng - mid);
    row.push(o);
  }
  sortBy(row, '_fpRel');
  for (let i = 0; i < row.length; i++) { row[i]._fpRow = r; row[i]._fpTo = mid + slots[i]; row[i]._fpR = radius + Math.sin(c.elapsed * 0.7 + row[i].id) * 0.18; }
  if (r === 5) for (let i = at + slots.length; i < wait.length; i++) { const o = wait[i]; o._fpRow = r; o._fpTo = o._fpAng; o._fpR = Math.max(o._fpD, radius); }
  return slots.length;
}

/** Sıradaki saldırgana jeton: en çok bekleyen, önde duran, ötekilerden ayrı yönden gelen */
function grant(c, u, K, busy) {
  const n = foes.length, el = c.elapsed, T = CONFIG.tokens, most = n <= T[0] ? 1 : n <= T[1] ? 2 : 3;
  if (el < K.next || busy >= most) return;
  const look = Math.atan2(u.ctl.fy / LY, u.ctl.fx / LX);
  let best = null, bs = -1e9;
  for (let i = 0; i < wait.length; i++) {
    const o = wait[i];
    if (o._fpPhase !== WAIT || o._fpD > CONFIG.ring + 1.3 || o.hurtUntil > el) continue;
    let s = Math.min(6, el - o._fpLast) - o._fpD * 1.2 + (o.hero ? 3 : 0);
    if (Math.abs(wrap(o._fpAng - look)) > 1.9) s -= 2;                    // arkadan saldırı seyrek
    for (let j = 0; j < n; j++) if (foes[j]._fpPhase === GO || foes[j]._fpPhase === WIND) { const a = Math.abs(wrap(o._fpAng - foes[j]._fpAng)); if (a < 0.7) s -= 3 * (1 - a / 0.7); }
    if (s > bs) { bs = s; best = o; }
  }
  if (!best) return;
  best._fpPhase = GO; best._fpAt = el + 1.6;
  // Dalga: 1-3 saldırı peş peşe, sonra nefes payı. Ortalama hız sayıya ve vuranın ağırlığına bağlı
  if (K.left <= 0) { K.left = 1 + Math.floor(Math.random() * most); K.debt = 0; }
  const st = c.unitStats[best.kind] || c.unitStats.soldier;
  K.left--;
  K.debt += (CONFIG.pace + (CONFIG.paceMin - CONFIG.pace) * clamp((n - 3) / 15, 0, 1)) * (best.hero ? 1.5 : clamp(st.dmg / 15, 0.8, 2.2));
  if (K.left > 0) K.next = el + 0.35; else { K.next = el + Math.max(0.5, K.debt); K.debt = 0; }
}

/** İstenen hıza yumuşakça geç. Halkada komutanın içinden değil çevresinden yürünür: açı ve uzaklık ayrı ayrı kapanır */
function steer(c, u, o, K, st, hr, dt) {
  const el = c.elapsed, top = st.speed / 11.4, d = o._fpD || 0.01, near = strikeRange(st, hr, o._fpAng);
  let vr = 0, vt = 0;                          // dışa, yana (m/sn)
  if (o._fpPhase === GO) {
    if (d <= near + 0.85) windUp(c, u, o, K, dt);
    else if (el > o._fpAt) { o._fpPhase = WAIT; o._fpLast = el - 1; } else vr = -Math.min(top * 0.95, 4.4);
  } else if (o._fpPhase === WIND && el >= o._fpAt - 1e-6) { o._fpPhase = BACK; o._fpAt = el + 0.35; o.atkTimer = Math.max(o.atkTimer || 0, 0.35); }
  if (o._fpPhase === WIND) vr = clamp((near - d) * 5, -2.8, 2);           // vururken adım atar; komutan kaçarsa boşa gider
  else if (o._fpPhase === BACK && el >= o._fpAt) o._fpPhase = WAIT;

  if (o._fpPhase === WAIT && !o._fpStun) {
    const dr = o._fpR - d, da = wrap(o._fpTo - o._fpAng), err = Math.hypot(dr, da * d);
    // Yerini alınca durur, yer epey kayınca yürür: sürekli titremez
    if (err > 0.55 || d < o._fpR * 0.72) o._fpWalk = true; else if (err < 0.14) o._fpWalk = false;
    if (o._fpWalk) {
      const v = err > 2.2 || d > 5.2 ? top * 0.9 : clamp(err * 1.6, CONFIG.walk, 2.6);
      vr = clamp(dr * 2.4, -v, Math.min(top * 0.6, 2.9)); vt = clamp(da * d * 2.4, -v, v);
      const w = Math.hypot(vr, vt);
      if (w > v && dr < 0.6) { vr *= v / w; vt *= v / w; }
    }
  }
  const ca = o._fpX / d, sa = o._fpZ / d, f = Math.min(1, dt * (o.hurtUntil > el || o._fpStun || K.open - el > 0.7 ? 4.5 : 8));     // savrulan bir süre kayar
  o._fpVx += (ca * vr - sa * vt - o._fpVx) * f; o._fpVz += (sa * vr + ca * vt - o._fpVz) * f;
}

/** Yan yana duranların arası: önce yumuşak itme, adımdan sonra kesin sınır */
function apart(u, n, hr, dt) {
  const hx = u.wx / LX, hz = u.wy / LY;
  for (let i = 0; i < n; i++) { const o = foes[i]; o._fpX += o._fpVx * dt; o._fpZ += o._fpVz * dt; }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      const a = foes[i], ra = a._fpBody;
      for (let j = i + 1; j < n; j++) {
        const b = foes[j], need = (ra + b._fpBody) * (pass ? 0.84 : 1);
        let x = b._fpX - a._fpX, z = b._fpZ - a._fpZ, d = x * x + z * z;
        if (d >= need * need) continue;
        d = Math.sqrt(d);
        if (d < 0.02) { x = Math.cos(a.id); z = Math.sin(a.id); d = 1; }
        const m = pass ? (need - d) * 0.5 : Math.min((need - d) * 0.5, 2.2 * dt);
        // Vuran yerini korur, bekleyen açılır
        const w = a._fpPhase === WIND ? (b._fpPhase === WIND ? 1 : 0.4) : b._fpPhase === WIND ? 1.6 : 1;
        x *= m / d; z *= m / d;
        a._fpX -= x * w; a._fpZ -= z * w; b._fpX += x * (2 - w); b._fpZ += z * (2 - w);
      }
    }
  }
  // Bu dosyanın yürütmediği komşular (okçu, başkasıyla savaşan, komutanın dostu): yalnız yürüyen çekilir
  for (let j = 0; j < buf.length; j++) {
    const b = buf[j];
    if (b._fpOwn || b === u || b.hp <= 0) continue;
    const bx = b.wx / LX - hx, bz = b.wy / LY - hz;
    for (let i = 0; i < n; i++) {
      const a = foes[i], x = a._fpX - bx, z = a._fpZ - bz, d2 = x * x + z * z;
      if (d2 >= 0.9 || d2 < 1e-4) continue;
      const d = Math.sqrt(d2), m = Math.min(0.95 - d, 0.35) / d;
      a._fpX += x * m; a._fpZ += z * m;
    }
  }
}

/** Adımı uygula: tik başındaki yerden yeni yere; arazi, sınır, duvar ve yapı denetlenir. Yüzü komutana dönük */
function settle(c, u, o, st, dt) {
  const el = c.elapsed, x0 = o._fpFromX, y0 = o._fpFromY, dx = u.wx + o._fpX * LX - x0, dy = u.wy + o._fpZ * LY - y0, want = Math.hypot(dx, dy);
  const wild = o.wx, wildY = o.wy, order = o.moveOrder;
  o.wx = x0; o.wy = y0;
  if (o._fpBack) o.moveOrder = true;                        // sınırı geçme izni (_nudgeUnit)
  if (want > 0.15) {
    if (!c.nav.isSolidAt(x0 + dx, y0 + dy) || c.nav.isSolidAt(x0, y0)) nudge(c, o, dx, dy);
    else if (!c.nav.isSolidAt(x0 + dx, y0)) nudge(c, o, dx, 0);
    else if (!c.nav.isSolidAt(x0, y0 + dy)) nudge(c, o, 0, dy);
  }
  o.moveOrder = order;
  const went = Math.hypot(o.wx - x0, o.wy - y0);
  if (want > 1 && went < want * 0.3) {                      // engele dayandı: bir süre yolunu blitz bulsun
    o._fpVx *= 0.3; o._fpVz *= 0.3;
    if (++o._fpStuck >= 5) { o._fpStuck = 0; o._fpFree = el + 1.2; o.wx = wild; o.wy = wildY; if (o._fpPhase === GO) o._fpPhase = WAIT; }
  } else o._fpStuck = 0;

  if (o._fpStun) return;
  const x = u.wx - o.wx, y = u.wy - o.wy, d = Math.hypot(x, y);
  if (d > 0.1) { o.fx = x / d; o.fy = y / d; }
  if (o._fpPhase === WIND) {
    if (aim(c, o, dt)) o.state = 'attack';
    return;
  }
  o.atkTimer = Math.max(o.atkTimer || 0, dt * 1.5);         // sırası gelmeden vuramaz
  if (o._fpD < 4.6) o.chaseNoHitTime = 0;                   // sıra bekliyor, kaçırmış sayılmaz: komutanı bırakıp gitmez
  // Yürüyüş eşiği finalizeMotionTick'inki: altında kalan zaten duruyor sayılır
  o.state = went > st.speed * dt * 0.2 ? (went > 65 * dt ? 'run' : 'walk') : o._fpPhase === BACK ? 'attack' : 'idle';
}

// ---------------------------------------------------------------- okçular

/** Okçular: dibine girilince geri çekilir, sırayla yay gerer */
function archers(c, u, K, dt) {
  const el = c.elapsed, B = CONFIG.bow, st = c.unitStats.archer;
  let best = null, wait0 = -1;
  for (let i = 0; i < bows.length; i++) {
    const o = bows[i];
    if (o._fpStun) continue;
    o._fpBow = true;
    if (o._fpPhase === WIND) {
      if (aim(c, o, dt)) continue;
      o._fpPhase = WAIT;
    }
    if (o._fpD < B.near) {
      const x = o.wx, y = o.wy, d = o._fpD || 1, v = (st.speed / 11.4) * 0.6 * dt;
      nudge(c, o, o._fpX / d * v * LX, o._fpZ / d * v * LY);
      const went = Math.hypot(o.wx - x, o.wy - y);
      if (went > st.speed * dt * 0.2) { o.state = 'walk'; o.chaseNoHitTime = 0; o.atkTimer = Math.max(o.atkTimer || 0, dt * 1.5); if (o._fpD < 3.4) continue; }     // köşeye sıkışan ya da payı olan yine atar
    }
    o.atkTimer = Math.max(o.atkTimer || 0, dt * 1.5);
    if (o.state === 'attack') o.state = 'idle';             // atmadan yay germesin
    if (el - o._fpLast <= wait0 || el - o._fpLast < 0.9 || Math.hypot(o.wx - u.wx, o.wy - u.wy) > st.range) continue;
    wait0 = el - o._fpLast; best = o;
  }
  if (!best || el < K.arrow) return;
  windUp(c, u, best, K, dt);
  aim(c, best, dt);
  best.state = 'attack';
  K.arrow = el + B.pace + (B.paceMin - B.pace) * clamp((bows.length - 1) / 9, 0, 1);
}

// ---------------------------------------------------------------- sınır ötesi karşılık

/** Komutan sınırın öbür yanından vurdu: emirsiz asker revenge saniye çizgiyi geçebilir (yalnız yönetilen komutana) */
function avenge(c, u, o) {
  const b = o._fpBack;
  if (b) { b.until = c.elapsed + CONFIG.revenge; b.hero = u; if (b.home) { b.home = false; o.moveOrder = o.forceMove = false; } return; }
  if (o.ownerId === 'wild' || o.hero || o.zoneId < 0 || u.zoneId === o.zoneId || u.zoneId === o.assignedZoneId) return;
  if (o.moveOrder || o.forceMove || o.manualTarget || o.stance === 'retreat') return;
  o._fpBack = { until: c.elapsed + CONFIG.revenge, hero: u, home: false, seq: o.cmdSeq, x: o.anchorWx, y: o.anchorWy };
  (c.fpAway || (c.fpAway = [])).push(o);
}

/** Süresi dolan yerine döner; o sırada emir alan emrine bakar */
function comeHome(c) {
  const L = c.fpAway;
  for (let i = L.length - 1; i >= 0; i--) {
    const o = L[i], b = o._fpBack;
    const gone = o.hp <= 0 || !c.units.has(o.id) || o.cmdSeq !== b.seq || o.manualTarget || (b.home && !o.forceMove);
    if (!gone && (b.home || (c.elapsed < b.until && b.hero.ctl && b.hero.hp > 0))) continue;
    if (gone || (o.zoneId === o.assignedZoneId && Math.hypot(b.x - o.wx, b.y - o.wy) < 14)) { o._fpBack = null; L[i] = L[L.length - 1]; L.pop(); continue; }
    b.home = true;
    o.targetWx = o.anchorWx = b.x; o.targetWy = o.anchorWy = b.y;
    o.moveOrder = o.forceMove = true;                       // dönüşte oyalanmasın
    o.path = null; o.pathIdx = 0; o.engagedTargetId = null;
  }
}

// ---------------------------------------------------------------- dostlar

/** Dost: atın gideceği koridorun dışına yana çekilir; yakındaki daha çabuk */
function giveWay(c, o, x, y, dirX, dirY, clear, dt) {
  const along = x * dirX + y * dirY, side = dirX * y - dirY * x;
  if (along < -4 || along > CONFIG.yieldAhead || Math.abs(side) >= clear) return;
  const s = Math.abs(side) > 0.5 ? Math.sign(side) : o.id & 1 ? 1 : -1;
  const step = Math.min(clear - Math.abs(side), CONFIG.yieldSpeed * dt * (1 - 0.6 * Math.max(0, along) / CONFIG.yieldAhead));
  nudge(c, o, -dirY * s * step, dirX * s * step * ISO_Y);
  if (o.state === 'idle') o.state = 'walk';           // kuşbakışında da kayarak değil yürüyerek çekilsin
}

/** Her tik bir kez: birim döngüsü ve ayrışmadan sonra, finalizeMotionTick'ten önce. Yönetilen komutan yoksa bedavadır. */
function tick(c, dt) {
  if (c.fpAway && c.fpAway.length) comeHome(c);
  if (!c.fpHeroes.size) return;
  for (const u of Control.controlled(c)) aroundHero(c, u, dt);
  buf.length = foes.length = bows.length = wait.length = row.length = 0;
}

module.exports = { CONFIG, tick, crowded };
