// Komutan gözü: yönetilen komutanın çevresindeki kalabalık. Hasara, menzile ve başka savaşlara dokunmaz; yalnız
// komutanın dibindeki birimleri kaydırır:
//  * dostlar atın yolundan önceden yana çekilir (savaşan dost yerini bırakmaz),
//  * komutana saldıranlar tek noktaya yığılmaz: ön sıra çevresine yayılır, sığmayanlar bir adım geride sıra bekler ve gezinir,
//  * saldıranlar aynı anda değil arka arkaya vurur; yeni varan önce silahını kaldırır (savuşturmaya zaman),
//  * vurulan geri sendeler; düşman safını yararken at yavaşlar.
// Uzaklıklar blitz.js'teki ayrıştırmanın ölçüsündedir: mantıksal birim, dikey FORM_ISO_Y ile basık.
const Control = require('./control');

const ISO_Y = 0.82;            // blitz.js FORM_ISO_Y
const CONFIG = {
  radius: 100,                 // ilgilenilen çevre
  yieldAhead: 60, yieldPad: 4, yieldSpeed: 60,      // dost: önündeki koridor, boşluk payı, çekilme hızı (birim/sn)
  spread: 0.95,                // ön sırada iki düşman arasında istenen en geniş açı (rad): 3 kişi yay, 7 kişi tam halka olur
  spreadSpeed: 26, prowlSpeed: 13,
  waitGap: 21,                 // bekleyen halkanın ön sıraya uzaklığı
  windup: [0.12, 0.42],        // varışta ilk vuruştan önceki süre (sn; birime göre)
  flinch: 3.2,
  drag: 0.1, dragMax: 3,       // önünde temas eden her düşman hızı bu oranda keser (en çok 3)
};

const buf = [], foes = [], front = [], wait = [];
const TAU = Math.PI * 2;
const lead = (id) => CONFIG.windup[0] + ((id * 0.6180339887) % 1) * (CONFIG.windup[1] - CONFIG.windup[0]);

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

/** Komşularıyla arasını açan yay hareketi: _fpShift = istenen açı kayması */
function spreadOut(list, ring, most) {
  const n = list.length;
  for (let i = 0; i < n; i++) list[i]._fpShift = 0;
  if (n < 2) return;
  sortBy(list, '_fpAng');
  const even = TAU / n;
  for (let i = 0; i < n; i++) {
    const a = list[i], b = list[(i + 1) % n];
    const need = (a._fpRad + b._fpRad) / ring, want = Math.max(Math.min(even, most), Math.min(need, even));
    let gap = b._fpAng - a._fpAng;
    if (i === n - 1) gap += TAU;
    if (gap < want) { a._fpShift -= (want - gap) / 2; b._fpShift += (want - gap) / 2; }
  }
}

function aroundHero(c, u, dt) {
  const stats = c.unitStats, hr = stats[u.kind].rad;
  const mx = u.wx - (u._preWx ?? u.wx), my = (u.wy - (u._preWy ?? u.wy)) / ISO_Y, moved = Math.hypot(mx, my);
  const dirX = moved > 0.01 ? mx / moved : 0, dirY = moved > 0.01 ? my / moved : 0, moving = moved / dt > 14;
  let contacts = 0;
  foes.length = front.length = wait.length = 0;

  c.grid.query(u.wx, u.wy, CONFIG.radius, buf);
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i];
    if (o === u || o.hp <= 0 || o.ctl || o.dash || !c.units.has(o.id)) continue;
    const st = stats[o.kind] || stats.soldier, x = o.wx - u.wx, y = (o.wy - u.wy) / ISO_Y, d = Math.hypot(x, y);
    if (d > CONFIG.radius) continue;
    if (!c._isHostile(u.ownerId, u.teamId, o.ownerId, o.teamId)) {
      if (moving && o.state !== 'attack') giveWay(c, o, x, y, dirX, dirY, hr + st.rad + CONFIG.yieldPad, dt);
      continue;
    }
    if (moving && d < (hr + st.rad) * 1.15 && x * dirX + y * dirY > d * 0.3) contacts++;
    if (st.ranged || (o.staggerUntil || 0) > c.elapsed || (o.trappedUntil || 0) > c.elapsed) continue;
    const after = o.ownerId === 'wild' ? (o.engagedTargetId === u.id || (d < 70 && o.state === 'run' && o.wolfRole !== 'retreat')) : o._tgtId === u.id;
    if (!after) continue;
    o._fpAng = Math.atan2(y, x); o._fpD = d; o._fpRad = st.rad;
    o._fpKey = d - (o.engagedTargetId === u.id ? 7 : 0);          // vuruşan yerini kolay kolay kaptırmaz
    foes.push(o);
  }
  // Hız borcu: control.js'in hız kredisi eksiye düşünce sonraki tik o oranda kısa yürünür
  if (contacts) u.ctl.credit = u.ctl.credit * 0.5 - dt * CONFIG.drag * Math.min(CONFIG.dragMax, contacts);
  if (foes.length) surround(c, u, hr, dt);

  // At kalabalığa hızla girince ayrıştırma yetişemez: içinde kalan dışına çıkarılır
  for (let i = 0; i < buf.length; i++) {
    const o = buf[i], need = (hr + (stats[o.kind] || stats.soldier).rad) * 0.92;
    if (o === u || o.hp <= 0 || o.ctl) continue;
    let x = o.wx - u.wx, y = (o.wy - u.wy) / ISO_Y, d = Math.hypot(x, y);
    if (d >= need) continue;
    if (d < 0.1) { x = o.id & 1 ? 1 : -1; y = 0; d = 1; }
    nudge(c, o, x / d * (need - d), y / d * (need - d) * ISO_Y);
  }
}

/** Komutana saldıranlar: ön sıra çevresine yayılır ve sırayla vurur, sığmayan geride gezinir */
function surround(c, u, hr, dt) {
  const stats = c.unitStats;
  // Ön sıra: halkaya omuz omuza kaç kişi sığarsa. Sığmayan sıra bekler
  sortBy(foes, '_fpKey');
  const ring = hr + 6.5;
  let used = 0;
  for (let i = 0; i < foes.length; i++) {
    const o = foes[i], width = 2 * o._fpRad / ring;
    if (wait.length === 0 && used + width <= TAU) { used += width; front.push(o); } else wait.push(o);
  }

  spreadOut(front, ring, CONFIG.spread);
  for (let i = 0; i < front.length; i++) {
    const o = front[i];
    if (o.state !== 'attack') o.atkTimer = Math.max(o.atkTimer || 0, lead(o.id));       // koşarken biriken bekleme bedava ilk vuruş olmasın
    if (o._fpD > ring * 2.4) continue;                                                   // henüz yolda
    // Vuruşan daha ağır kayar: silahını indirirken yerde kaymasın
    slide(c, u, o, o._fpShift, CONFIG.spreadSpeed * (o.state === 'attack' ? 0.55 : 1) * dt, 0);
    if (o.lastAttackerId === u.id && o.hurtUntil > c.elapsed && o._fpHurt !== o.hurtUntil) {
      o._fpHurt = o.hurtUntil;
      nudge(c, o, Math.cos(o._fpAng) * CONFIG.flinch, Math.sin(o._fpAng) * CONFIG.flinch * ISO_Y);
    }
  }

  if (!wait.length) return;
  const outer = ring + CONFIG.waitGap;
  spreadOut(wait, outer, 0.6);
  for (let i = 0; i < wait.length; i++) {
    const o = wait[i];
    o.atkTimer = Math.max(o.atkTimer || 0, lead(o.id));
    if (o._fpD > outer * 1.5) continue;
    o.chaseNoHitTime = 0;                 // sıra bekliyor, kaçırmış sayılmaz: komutanı bırakıp gitmez
    const out = Math.min(Math.max(0, outer - o._fpD), (stats[o.kind] || stats.soldier).speed * dt * 1.3 + 1);
    const turn = o._fpShift + (o.id & 1 ? 1 : -1) * CONFIG.prowlSpeed * dt / outer;       // boşluk arar gibi gezinir
    const x0 = o.wx, y0 = o.wy;
    slide(c, u, o, turn, CONFIG.prowlSpeed * 1.4 * dt, out);
    if (Math.hypot(o.wx - x0, o.wy - y0) > 0.5) o.state = 'walk';
  }
}

/** Komutanın çevresinde kay: en çok most birim yay + out birim dışa; yüzü komutana dönük kalır */
function slide(c, u, o, turn, most, out) {
  const arc = Math.max(-most, Math.min(most, turn * o._fpD)), ca = Math.cos(o._fpAng), sa = Math.sin(o._fpAng);
  nudge(c, o, ca * out - sa * arc, (sa * out + ca * arc) * ISO_Y);
  const x = u.wx - o.wx, y = u.wy - o.wy, d = Math.hypot(x, y);
  if (d > 0.1) { o.fx = x / d; o.fy = y / d; }
}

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
  if (!c.fpHeroes.size) return;
  for (const u of Control.controlled(c)) aroundHero(c, u, dt);
  buf.length = foes.length = front.length = wait.length = 0;
}

module.exports = { CONFIG, tick };
