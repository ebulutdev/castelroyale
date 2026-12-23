// Komutan gözü — savaşın istemci yarısı. Basıldığı karede salınım başlar; vuruşu sunucu sayar (server/heroes/fp_combat.js).
//
//   basış → swing olayı → istek (darbeden gidiş-dönüş süresi kadar önce, taze nişanla) → darbe karesi → hit / kill / miss
//
// Yanıt darbe karesine yetişmezse yerel öngörü hit olayını o karede verir; yanıt gelince yalnız eksik kalanlar ve
// ölümler bildirilir. Denge değerleri fp.cfg.combat (sunucunun CONFIG'i); süreler nara ve timeScale ile kısalır.
//
// Kurallar: basış BUFFER_MS boyunca tutulur, basılı tutmak komboyu sürdürür · kalkan açıkken basış = ağır saldırı ·
// istek gitmeden kalkan kaldırmak hafif vuruşu iptal eder (aldatmaca) · darbeden guard sn sonra kalkan yeniden kalkar.
import { fp, MODE, emit } from './state.js';
import { LX, LY, lx2x, ly2z } from './coords.js';
import { hypot } from './mathpool.js';
import { store } from '../store.js';

const BUFFER_MS = 350;
const EARLY_MS = 50;        // yanıt ve ölüm paketi darbe karesine yetişsin diye fazladan öne alma
const SLOTS = 4;            // aynı anda yolda olabilecek vuruş
const AIM_WEIGHT = 1.2;     // aday sırası: metre + bu × açı (sunucuyla aynı)
const HERO = 'commander';

// Yoldaki vuruşlar. at: darbe anı; pred: öngörüyle bildirilen birimler
const slots = Array.from({ length: SLOTS }, () => ({ live: false, n: 0, step: 0, at: 0, sentAt: 0, shown: false, heavy: false, res: null, pred: new Int32Array(8), preds: 0 }));
const req = { n: 0, step: 1, heavy: false, x: 0, y: 0, fx: 0, fy: 0 };
// Olay yükleri yeniden kullanılır (SOZLESME §6)
const hitEv = { kind: 'u', id: 0, dmg: 0, kill: 0, x: 0, y: 0, z: 0, heavy: false }, killEv = { id: 0, kind: 'u' };
const hurtEv = { dmg: 0, dirX: 0, dirZ: 0 }, blockEv = { x: 0, y: 0, z: 0 }, parryEv = { attackerId: null, x: 0, y: 0, z: 0 }, abilityEv = { id: '' };
const near = [];                    // units.near çıktısı
const candI = new Int32Array(8), candX = new Float64Array(8), candZ = new Float64Array(8), candS = new Float64Array(8);
const NONE = { ok: false };
const CD = { warcry: 'cdWarcry', breach: 'cdBreach' };

let gen = 0, n = 0;                 // gen: girişte artar, eski yanıtlar yok sayılır
let lastStep = 0, heavyNow = false, sendAt = 0, sent = false, guardAt = 0, bufferAt = -1e9, dashUntil = 0;
let rtt = 60, hp = 0, haste = 1, riposteUntil = 0, tiredAt = 0, cdHold = 0, stm = 0;      // stm: sunucunun son bildirdiği nefes (kalkanda harcananı istemci öngörmez)

const cfg = () => fp.cfg?.combat;
const speed = () => haste * (store.timeScale || 1);
const spec = (K, step) => (step === 4 ? K.heavy : K.swings[step - 1]);

function facing() {
  const x = -Math.sin(fp.p.yaw) * LX, y = -Math.cos(fp.p.yaw) * LY, d = hypot(x, y);
  req.fx = x / d; req.fy = y / d;
}

// ---------------------------------------------------------------- salınım

function startSwing(K, step) {
  const C = fp.c, A = spec(K, step), k = 1000 / speed();
  C.swing = step;
  C.swingAt = fp.now;
  C.swingDur = A.dur * k;
  C.swingHitAt = fp.now + A.hit * k;
  C.readyAt = fp.now + A.cd * k;
  C.block = false;
  guardAt = C.swingHitAt + K.guard * k;
  sendAt = Math.max(fp.now, C.swingHitAt - rtt - EARLY_MS);
  sent = false;
  heavyNow = step === 4 || fp.now < riposteUntil;
  lastStep = step === 4 ? 0 : step;
  bufferAt = -1e9;
  if (fp.p.stamina < A.stamina) exhausted();
  emit('swing', step);
}

/** Salınımı kes. İstek gitmişse sunucu vuruşu saymıştır: yanıtı yine işlenir */
function cancelSwing() {
  fp.c.swing = 0;
  sent = true;
}

function exhausted() {
  if (fp.now - tiredAt < 1500) return;
  tiredAt = fp.now;
  emit('exhausted');
}

function send(ctx, K) {
  const C = fp.c, p = fp.p, A = spec(K, C.swing);
  sent = true;
  if (fp.now < riposteUntil) riposteUntil = 0;
  p.stamina = Math.max(0, p.stamina - A.stamina);
  let s = slots[0];
  for (let i = 1; i < SLOTS; i++) if (!slots[i].live || (s.live && slots[i].n < s.n)) s = slots[i];
  s.live = true; s.shown = false; s.res = null; s.preds = 0;
  s.n = req.n = ++n; s.step = req.step = C.swing; s.heavy = heavyNow; s.at = C.swingHitAt; s.sentAt = performance.now();
  req.heavy = C.swing === 4;
  req.x = Math.round(p.x * LX * 10) / 10; req.y = Math.round(p.z * LY * 10) / 10;
  facing();
  const g = gen, id = n;
  ctx.socket?.emit('continent:heroAttack', req, (r) => {
    if (g !== gen || s.n !== id) return;
    rtt += (Math.min(400, performance.now() - s.sentAt) - rtt) * 0.3;
    s.res = r || NONE;
  });
}

// ---------------------------------------------------------------- vuruş sonucu

function hostile(o) {
  const me = store.myPlayerId;
  if (!o || o === me) return false;
  if (o === 'wild') return true;
  const P = store.players;
  return P?.[o]?.teamId !== P?.[me]?.teamId;
}

const groundY = (ctx, x, z) => (ctx.ground ? ctx.ground.height(x, z) : 0);

function tellHit(ctx, s, kind, id, dmg, kill, x, z) {
  hitEv.kind = kind; hitEv.id = id; hitEv.dmg = dmg; hitEv.kill = kill; hitEv.heavy = s.heavy;
  hitEv.x = x; hitEv.z = z; hitEv.y = groundY(ctx, x, z) + (kind === 'u' ? 0.65 : 1);
  emit('hit', hitEv);
}
function tellKill(kind, id) { killEv.id = id; killEv.kind = kind; emit('kill', killEv); }

/** Konideki düşman birimleri sunucunun sırasıyla cand* dizilerine yazar, sayısını döner */
function aim(ctx, K, A) {
  const p = fp.p, half = A.cone * Math.PI / 360, far = A.reach + K.bodyPad, seen = ctx.units;   // seen: ekrandaki (ara değerli) yerler
  const total = seen ? seen.near(p.x, p.z, far, near) : store.units.length;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  let count = 0;
  for (let i = 0; i < total; i++) {
    const u = seen ? near[i] : store.units[i];
    if (u.hp <= 0 || !(seen ? u.rel === 2 : hostile(u.o))) continue;
    const x = seen ? u.x : lx2x(u.x), z = seen ? u.z : ly2z(u.y), dx = x - p.x, dz = z - p.z, d = hypot(dx, dz);
    if (d > far) continue;
    let score = 0;
    if (d >= 0.3) {
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d)));
      if (ang > half + Math.asin(Math.min(1, K.bodyPad / d))) continue;
      score = Math.max(0, d - K.bodyPad) + ang * AIM_WEIGHT;
    }
    // Araya sokarak sırala; yalnız en iyi A.max aday tutulur
    if (count === A.max && score >= candS[count - 1]) continue;
    let j = count < A.max ? count++ : count - 1;
    for (; j > 0 && candS[j - 1] > score; j--) { candS[j] = candS[j - 1]; candI[j] = candI[j - 1]; candX[j] = candX[j - 1]; candZ[j] = candZ[j - 1]; }
    candS[j] = score; candI[j] = u.id; candX[j] = x; candZ[j] = z;
  }
  return count;
}

/** Yanıt darbe karesine yetişmedi: bıçağın önündekileri şimdi bildir */
function predict(ctx, K, s) {
  const A = spec(K, s.step), c = aim(ctx, K, A), st = store.unitStats?.[HERO];
  let dmg = (st?.dmg || 60) * (fp.p.maxHp / (st?.hp || fp.p.maxHp)) * A.dmg * (s.heavy && s.step !== 4 ? K.parry.riposte : 1);
  for (let i = 0; i < c; i++, dmg *= K.falloff) {
    s.pred[s.preds++] = candI[i];
    tellHit(ctx, s, 'u', candI[i], Math.round(dmg), 0, candX[i], candZ[i]);
  }
}

function wasPredicted(s, id) {
  for (let i = 0; i < s.preds; i++) if (s.pred[i] === id) return true;
  return false;
}

function finish(ctx, s) {
  const r = s.res, C = fp.c;
  s.live = false; s.res = null;
  if (!r.ok) {                                          // sunucu saymadı: sıra ve bekleme yeniden kurulur
    lastStep = 0;
    C.readyAt = Math.max(C.readyAt, fp.now + 150);
    return;
  }
  if (s.n === n && lastStep) lastStep = r.step;         // sunucu komboyu baştan başlattıysa uy
  const hits = r.hits;
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i], u = h.k === 'u' ? ctx.units?.get(h.id) : null;      // efekt ekranda görünen yere düşsün
    if (!wasPredicted(s, h.id)) tellHit(ctx, s, h.k, h.id, h.dmg, h.kill, u ? u.x : lx2x(h.x), u ? u.z : ly2z(h.y));
    if (h.kill) tellKill(h.k, h.id);
  }
  if (!hits.length && !s.preds) emit('miss');
}

// ---------------------------------------------------------------- yetenekler

function ability(ctx, id) {
  const C = fp.c, ab = store.config?.heroAbilities?.[HERO]?.[id], key = CD[id];
  if (!ab) return;
  if (C[key] > 0) { emit('denied', `${ab.label} ${Math.ceil(C[key])} sn sonra hazır`); return; }
  const msg = { ability: id };
  if (id === 'breach') {                                // yön = bakış
    facing();
    msg.wx = fp.p.x * LX + req.fx * ab.range; msg.wy = fp.p.z * LY + req.fy * ab.range;
    cancelSwing();
    C.block = false;
    dashUntil = fp.now + ab.range / ab.speed * 1000 / (store.timeScale || 1);
    C.readyAt = Math.max(C.readyAt, dashUntil);
  }
  C[key] = ab.cd;
  cdHold = fp.now + 800;
  const g = gen;
  ctx.socket?.emit('continent:heroAbility', msg, (r) => {
    if (g !== gen) return;
    if (r?.error) { C[key] = 0; cdHold = 0; if (id === 'breach') dashUntil = 0; emit('denied', r.error); } else if (r?.cd) C[key] = r.cd;
  });
  abilityEv.id = id;
  emit('ability', abilityEv);
}

/** Sunucu kalan süreyi yukarı yuvarlanmış tam saniye yollar: yalnız belirgin sapma düzeltilir */
function syncCooldowns(force) {
  const ab = store.players?.[store.myPlayerId]?.heroes?.[HERO]?.ab, C = fp.c;
  if (!ab || (!force && fp.now < cdHold)) return;
  if (force || Math.abs(ab.warcry - 0.5 - C.cdWarcry) > 1) C.cdWarcry = ab.warcry || 0;
  if (force || Math.abs(ab.breach - 0.5 - C.cdBreach) > 1) C.cdBreach = ab.breach || 0;
}

// ---------------------------------------------------------------- gelen darbeler

/** Bu pakette bana değen darbelerin ortalama yönünü hurtEv'e yazar (saldırgana doğru, birim); darbe sayısını döner */
function hurtFrom(evs, h) {
  let sx = 0, sz = 0, count = 0;
  for (let i = 0; evs && i < evs.length; i++) {
    const e = evs[i];
    if ((e.type !== 'melee' && e.type !== 'proj') || Math.abs(e.x1 - h.x) > 14 || Math.abs(e.y1 - h.y) > 10 || !hostile(e.o)) continue;
    const dx = lx2x(e.x0 - h.x), dz = ly2z(e.y0 - h.y), d = hypot(dx, dz) || 1;
    sx += dx / d; sz += dz / d; count++;
  }
  const d = hypot(sx, sz) || 1;
  hurtEv.dirX = sx / d; hurtEv.dirZ = sz / d;
  return count;
}

function shieldPoint(ev) {
  const p = fp.p;
  ev.x = p.x - Math.sin(p.yaw) * 0.7; ev.z = p.z - Math.cos(p.yaw) * 0.7; ev.y = p.y + p.eye - 0.25;
}

/** Blok ve savuşturma olayları; kalkanda kalan darbe sayısını döner */
function readEvents(evs) {
  let held = 0;
  for (let i = 0; evs && i < evs.length; i++) {
    const e = evs[i];
    if (e.unitId !== fp.heroId) continue;
    if (e.type === 'block') { held++; shieldPoint(blockEv); emit('block', blockEv); } else if (e.type === 'parry') {
      held++;
      fp.c.parryAt = performance.now();
      if (e.attackerId !== null) riposteUntil = fp.c.parryAt + (cfg()?.parry.riposteSec || 0) * 1000 / (store.timeScale || 1);
      parryEv.attackerId = e.attackerId;
      shieldPoint(parryEv);
      emit('parry', parryEv);
    }
  }
  return held;
}

// ---------------------------------------------------------------- modül

function reset() {
  const C = fp.c;
  gen++; n = 0;
  C.swing = 0; C.swingAt = C.swingDur = C.swingHitAt = C.blockAt = C.parryAt = C.staggerUntil = C.readyAt = 0;
  C.block = false;
  lastStep = 0; sent = true; guardAt = dashUntil = riposteUntil = tiredAt = cdHold = 0; bufferAt = -1e9; haste = 1;
  for (let i = 0; i < SLOTS; i++) { slots[i].live = false; slots[i].res = null; slots[i].n = 0; }
}

export default {
  name: 'combat',

  enter() {
    reset();
    hp = fp.p.hp; stm = fp.p.stamina;
    syncCooldowns(true);
  },

  onState(st) {
    const C = fp.c;
    let h = null;
    for (let i = 0; i < st.units.length; i++) if (st.units[i].id === fp.heroId) { h = st.units[i]; break; }
    if (!h || fp.mode === MODE.RTS) return;
    haste = h.cr ? store.config?.heroAbilities?.[HERO]?.warcry?.atkSpeed || 1 : 1;
    if (h.sg) {
      if (performance.now() >= C.staggerUntil) cancelSwing();
      C.staggerUntil = performance.now() + 160;         // paket geldikçe uzar
    }
    if (h.stm !== undefined) stm = h.stm;
    const held = readEvents(st.events);
    // Açlık ve soğuk "darbe" değildir; bütün darbeler kalkanda kaldıysa yaralanma da sayılmaz
    if (h.hp < hp && h.s === 'hurt' && (hurtFrom(st.events, h) || held + 1) > held) {
      hurtEv.dmg = hp - h.hp;
      emit('hurt', hurtEv);
    }
    hp = h.hp;
    syncCooldowns(false);
  },

  update(ctx) {
    const C = fp.c, I = fp.in, K = cfg(), now = fp.now;
    if (!K) return;
    const ts = store.timeScale || 1;
    if (C.cdWarcry > 0) C.cdWarcry = Math.max(0, C.cdWarcry - fp.dt * ts);
    if (C.cdBreach > 0) C.cdBreach = Math.max(0, C.cdBreach - fp.dt * ts);

    if (fp.mode === MODE.FPS) act(ctx, C, I, K, now);

    if (C.swing && !sent && now >= sendAt) send(ctx, K);
    for (let i = 0; i < SLOTS; i++) {
      const s = slots[i];
      if (!s.live || now < s.at) continue;
      if (s.res) finish(ctx, s);
      else if (!s.shown) { s.shown = true; predict(ctx, K, s); }
      else if (now - s.at > 3000) s.live = false;       // yanıt hiç gelmedi
    }
    if (C.swing && now >= C.swingAt + C.swingDur) C.swing = 0;
  },

  exit() { reset(); hp = 0; },
};

/** Girdiyi kurallara göre eyleme çevir */
function act(ctx, C, I, K, now) {
  if (I.warcryEdge) ability(ctx, 'warcry');
  if (I.attackEdge) bufferAt = now;
  if (now < C.staggerUntil) { C.block = false; bufferAt = -1e9; return; }
  if (I.breachEdge) ability(ctx, 'breach');
  if (now < dashUntil) { C.block = false; return; }

  const guard = I.block || I.blockEdge;
  if (I.blockEdge && C.swing && C.swing < 4 && !sent) {  // aldatmaca: vuruş hiç gitmedi
    cancelSwing();
    lastStep--;
    C.readyAt = now + 120;
    guardAt = 0;
  }
  const up = guard && now >= guardAt;
  if (up && !C.block) C.blockAt = now;
  C.block = up;

  if (now < C.readyAt) return;
  const pressed = now - bufferAt < BUFFER_MS;
  if (guard) {
    if (!pressed || !C.block) return;
    if (Math.min(fp.p.stamina, stm) < K.heavy.stamina) { bufferAt = -1e9; exhausted(); return; }
    startSwing(K, 4);
  } else if (pressed || I.attack) {
    startSwing(K, lastStep > 0 && lastStep < 3 && now <= C.readyAt + K.comboWindow * 1000 / speed() ? lastStep + 1 : 1);
  }
}
