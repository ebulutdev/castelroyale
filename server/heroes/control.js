// Komutan gözü (birinci şahıs) — yönetilen komutanın sunucu yarısı. Sunucu yetkilidir:
// istemci nerede olduğunu SÖYLER (heroInput), sunucu birimi oraya hız sınırı içinde yürütür (tickControl).
//
// Yönetim durumu birimin üstündedir; u.ctl varsa komutanı oyuncu sürer, yapay zekâ ve RTS emirleri ona dokunmaz:
//   u.ctl = { n, pn,            son gelen / işlenen girdi sırası
//             gx, gy, fx, fy,   istenen (en son bildirilen) konum ve bakış yönü (mantıksal)
//             path, at,         istemcinin geçtiği noktalar [x, y, …] ve sıradaki: önü kapalıysa komutan köşeyi onun yolundan döner
//             run, block, blockAt,   koşu isteği; kalkan ve kalktığı an (c.elapsed)
//             stamina, restAt, tired, dayanıklılık; toparlanmanın başlayacağı an; tükendi mi
//             credit, cap, idle, wall, late,   kullanılmamış yol payı ve üst sınırı; girdisiz süre; son tikin gerçek anı ve gecikmesi
//             side,             engelde son kayılan yan (±1)
//             swingUntil,       saldırı sürerken birimin 'attack' görünmesi (yazan: fp_combat.js)
//             lag }             oyuncunun gördüğü dünya kaç ms eski (seenAt)
// Yetenek hazırlığı (u.cast, abilities.js): still iken yalnız room kadar yol kalır, mızrak nişanında aimSpeed ile yürünür.
// Süreler oyun saatiyledir (c.elapsed, timeScale'li); yalnız stopSec/dropSec gerçek saniyedir.

const { maxRewindMs } = require('../net_config');
const { NARROW_R } = require('../auto_gate');

const LX = 13.5765, LY = 9.6;           // 1 m = kaç mantıksal birim (client/js/fp/coords.js ile aynı)
const ground = (dx, dy) => Math.hypot(dx / LX, dy / LY);

// Hareket dengesi. İstemci aynı değerlerle öngörür (init yükünde config.heroControl).
const CONTROL = {
  runMult: 1.55,
  sideMult: 0.8,          // yana
  backMult: 0.6,          // geriye
  dirCos: 0.35,           // hareket·bakış: üstü ileri, eksisinin altı geri, arası yan
  blockMult: 0.55,        // kalkan kalkıkken (koşulamaz)
  eye: 1.5,
  stamina: { max: 100, run: 13, regen: 20, regenDelay: 0.7, recover: 22 },  // recover: tükenince yeniden koşmak için gereken
  inputHz: 20,
  stopSec: 1.5,           // girdi gelmezse dur
  dropSec: 5,             // girdi gelmezse bırak
};
const SPEED_SLACK = 1.04;   // istemci/sunucu yuvarlama payı
const CREDIT_SEC = 0.3;     // geciken paketleri yakalama payı: ortalama hız sınırı aşılmaz
const STALL_SEC = 0.8;      // hat takılınca pay takılan süre kadar büyür (en çok bu): biriken yol yürünür, oyuncu geri çekilmez
const PATH_MAX = 24;        // izlenen en çok nokta (20 Hz'de 1,2 sn)
const TURN = [0.4, 0.85, 1.3];   // rad: önü kapalıyken denenen sapmalar (istemcinin engel boyunca kaymasının karşılığı)
const STEP = 6;             // ince adım (mantıksal): duvar atlanmasın
const HERO_STAGGER_GAP = 2, HERO_STAGGER_MAX = 0.8;   // sn: rakip komutan en çok bu kadar sersemler, arka arkaya sersemletilemez (fpStunAt)

/** Yerdeki temel hız (m/sn): RTS hızı mantıksal birimdedir ve ekranda yönden bağımsızdır; ortalaması alınır */
const baseSpeed = (st) => st.speed / Math.sqrt(LX * LY);

/** İstemciye giden hareket dengesi (saldırı dengesi fp_combat.js → CONFIG). radius(kod): yapının mantıksal dışlama yarıçapı */
function controlConfig(st, radius) {
  const pad = st.rad * 0.65;
  return {
    ...CONTROL,
    speed: Number(baseSpeed(st).toFixed(3)),
    rad: st.rad,
    // Sunucunun komutanı yapıların dışına ittiği yarıçaplar (MANTIKSAL birim, daire): istemci çarpışması bunlarla eşleşmeli
    push: {
      castle: Number((radius(99) + pad).toFixed(2)), camp: Number((radius(11) + pad).toFixed(2)), tower: Number((radius(3) + pad).toFixed(2)),
      wall: Number((8.2 + st.rad * 0.35).toFixed(2)), narrow: NARROW_R, den: Number((22 + st.rad * 0.6).toFixed(2)), denRuined: Number((18 + st.rad * 0.6).toFixed(2)),
    },
  };
}

/** Bu kıtada oyuncuların sürdüğü canlı komutanlar */
function controlled(c) {
  for (const u of c.fpHeroes) if (!u.ctl || u.hp <= 0 || !c.units.has(u.id)) c.fpHeroes.delete(u);
  return c.fpHeroes;
}

const spendStamina = (c, ctl, amount) => {
  ctl.stamina = Math.max(0, ctl.stamina - amount);
  ctl.restAt = c.elapsed + CONTROL.stamina.regenDelay;
  if (ctl.stamina <= 0) ctl.tired = true;
};

/** Sersemlet (sn; recover: sonrasında silahını kaldırma süresi). Komutan yarı süre sersemler; quake ve doom hazırlığında hiç. false = işlemedi */
function stagger(c, o, sec, recover = 0) {
  if (!(sec > 0) || o.cast?.firm || o.firmUntil > c.elapsed) return false;
  if (o.hero) {
    if (c.elapsed < (o.fpStunAt ?? -9) + HERO_STAGGER_GAP) return false;
    o.fpStunAt = c.elapsed;
    sec = Math.min(HERO_STAGGER_MAX, sec * 0.5);
  }
  o.staggerUntil = Math.max(o.staggerUntil || 0, c.elapsed + sec);
  o.atkTimer = Math.max(o.atkTimer || 0, sec + recover);
  return true;
}

const heroRec = (c, u) => c.players.get(u.ownerId)?.heroes?.[u.kind];
/** Komutanın ulti göstergesine puan ekle (0..100) */
function gainUlt(c, u, n) {
  const rec = heroRec(c, u);
  if (rec) rec.ult = Math.min(100, (rec.ult || 0) + n);
}
/** Komutan bir düşmana vurdu: savaşta sayılır (abilities.js → tickSkills) */
function fought(c, u) {
  const rec = heroRec(c, u);
  if (rec) rec.fightAt = c.elapsed;
}

/** Birimi durduğu yere sabitle: eski emirler, yuva ve rota silinir */
function settle(c, u) {
  c._clearUnitOrders(u);
  u.cmdSeq = c.nextCmdSeq++;
  u.isGarrisoned = false;
  u.homeCampId = null;
  u.moveOrder = false;
  u.runTime = 0;
  u.targetWx = u.anchorWx = u.cmdDestWx = u.wx;
  u.targetWy = u.anchorWy = u.cmdDestWy = u.wy;
  u.cmdFx = u.fx; u.cmdFy = u.fy;
  if (u.zoneId >= 0) u.assignedZoneId = u.zoneId;
}

const clearPath = (k) => { k.path.length = k.at = 0; };

function possess(c, p, u) {
  if (!u) return { error: 'Baş Komutan şu an savaş alanında değil.' };
  if (!u.ctl) {
    settle(c, u);
    // Çıkıp girmek dayanıklılığı doldurmaz: bırakıldığı andan beri dinlendiği kadar
    const S = CONTROL.stamina, rest = u.fpRest;
    const stamina = rest ? Math.min(S.max, rest.stamina + (c.elapsed - rest.at) * S.regen) : S.max;
    u.ctl = {
      n: 0, pn: 0, gx: u.wx, gy: u.wy, path: [], at: 0, side: 1, fx: u.fx, fy: u.fy, run: false, block: false, blockAt: 0,
      stamina, restAt: 0, tired: stamina < S.recover, credit: 0, cap: CREDIT_SEC, idle: 0, wall: performance.now(), late: 0, swingUntil: 0, lag: 0,
    };
    c.fpHeroes.add(u);
    c.hasBurst = true;
  } else { u.ctl.n = 0; u.ctl.idle = 0; clearPath(u.ctl); }   // yinelenen istek: istemcinin sıra sayacı baştan başlar
  return {
    ok: true, unitId: u.id, x: Number(u.wx.toFixed(1)), y: Number(u.wy.toFixed(1)),
    fx: Number(u.fx.toFixed(3)), fy: Number(u.fy.toFixed(3)), stamina: Math.round(u.ctl.stamina),
  };
}

/** Komutanı bırak: kaldığı yer, yön ve canla olağan RTS birimi olur */
function release(c, u) {
  if (!u?.ctl) return;
  u.fpRest = { stamina: u.ctl.stamina, at: c.elapsed };
  u.ctl = null;
  c.fpHeroes.delete(u);
  settle(c, u);
  if (u.stance === 'retreat') u.stance = 'defensive';
  u.state = 'idle';
  c.hasBurst = true;
}

/** Yalnız gerçek sayı: Number() bozuk nesnede fırlatır ve sunucuyu düşürür */
const num = (v) => (typeof v === 'number' ? v : NaN);

function heroInput(c, u, m) {
  const k = u?.ctl;
  if (!k) return;
  const n = num(m.n), x = num(m.x), y = num(m.y), fx = num(m.fx), fy = num(m.fy);
  if (!(n > k.n) || !Number.isFinite(n + x + y + fx + fy)) return;   // eski / bozuk paket
  if (k.idle > k.cap) k.cap = Math.min(STALL_SEC, k.idle);
  k.n = n; k.idle = 0;
  const fl = Math.hypot(fx, fy);
  if (fl > 0.01 && fl < 1e6) { k.fx = fx / fl; k.fy = fy / fl; }
  k.gx = x; k.gy = y;
  // Paketler sıralıdır. Dalış sürerken yalnız en son konum geçerlidir (istemci dalışı kendisi de sürer), yoksa yol noktalarıyla izlenir
  if (u.dash || k.path.length - k.at >= PATH_MAX * 2) { if (u.dash) clearPath(k); else k.at += 2; }
  k.path.push(x, y);
  k.run = !!m.r;
  const b = !!m.b;
  if (b && !k.block) k.blockAt = c.elapsed;
  k.block = b;
  // s: istemcinin elindeki son paketin sırası, a: o paketin geleli kaç ms olduğu → ekrandaki dünyanın yaşı
  const old = performance.now() - c._sentAt(num(m.s)) - num(m.a);
  if (old >= 0 && old < 2000) k.lag += (old - k.lag) * (k.lag ? 0.2 : 1);
}

// ---- Konum geçmişi (gecikme telafisi): oyuncu düşmanı ağ gecikmesi kadar eski yerinde görür ve oraya nişan alır.
// Biri komutan sürerken her yayında kaydedilir; birimin kendisinde durur, ölünce onunla gider.
const HIST = 8;               // 10 Hz'de 0,8 sn
const VIEW_LEAD = 60;         // istemci birimleri bu kadar geriden çizer (client/js/fp/units.js → LEAD_MS)

/** Tik sonunda bütün birimlerin konumunu geçmişe yaz (snapshot.js) */
function recordPositions(c) {
  const H = c.posHist || (c.posHist = { n: 0, t: new Float64Array(HIST) }), i = ++H.n % HIST;
  H.t[i] = performance.now();
  for (const u of c.units.values()) {
    if (!u.posX) { u.posX = new Float64Array(HIST); u.posY = new Float64Array(HIST); u.posAt = -1; }
    if (u.posAt !== H.n - 1) u.posFrom = H.n;       // yeni birim ya da kayda ara verildi: öncesi bilinmiyor
    u.posAt = H.n;
    u.posX[i] = u.wx; u.posY[i] = u.wy;
  }
}

/** Birimin msAgo önceki konumu (iki kayıt arasında doğrusal) → out.x, out.y. Geçmiş yoksa şimdiki yeri */
function posAt(c, u, msAgo, out) {
  out.x = u.wx; out.y = u.wy;
  const H = c.posHist;
  if (!H || !(msAgo > 0) || u.posAt !== H.n) return out;
  const t = performance.now() - msAgo;
  if (t >= H.t[H.n % HIST]) return out;
  const first = Math.max(u.posFrom, H.n - HIST + 1);
  let n = H.n - 1;
  while (n > first && H.t[n % HIST] > t) n--;
  if (n < first) n = first;
  const j = n % HIST, k = (n + 1) % HIST, f = n === H.n ? 0 : Math.max(0, (t - H.t[j]) / (H.t[k] - H.t[j] || 1));
  out.x = u.posX[j] + (f && (u.posX[k] - u.posX[j]) * f);
  out.y = u.posY[j] + (f && (u.posY[k] - u.posY[j]) * f);
  return out;
}

/** o biriminin, komutan u'yu süren oyuncunun ekranında durduğu yer → out.x, out.y. Yönetilmeyen komutanda şimdiki yeri */
const seenAt = (c, u, o, out) => posAt(c, o, u.ctl ? Math.min(maxRewindMs, u.ctl.lag + VIEW_LEAD) : 0, out);

/** Komutanın durduğu yerden (x, y)'ye düz çizgi düşman duvarı ve araziden geçmiyor mu? */
function sees(c, u, x, y) {
  const dx = x - u.wx, dy = y - u.wy, n = Math.min(24, Math.ceil(Math.hypot(dx, dy) / STEP));
  for (let i = 1; i <= n; i++) {
    const px = u.wx + dx * i / n, py = u.wy + dy * i / n;
    if (c.nav.isTerrainBlocked(px, py, c.lakesFrozen) || c._findBlockingWall(u, px, py)?.hostile) return false;
  }
  return true;
}

/** Hedefe bir ince adım; önü kapalıysa engel boyunca kayar. false = hiçbir yöne yol yok */
function step(c, u, k, dx, dy, s) {
  const d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, x = u.wx, y = u.wy;
  if (c._stepUnit(u, ux, uy, s, false) && (u.wx - x) * ux + (u.wy - y) * uy > s * 0.3) return true;
  u.wx = x; u.wy = y;
  for (let i = 0; i < TURN.length; i++) for (let j = 0; j < 2; j++) {
    const side = j ? -k.side : k.side, cos = Math.cos(TURN[i]), sin = Math.sin(TURN[i]) * side;
    if (c._stepUnit(u, ux * cos - uy * sin, uy * cos + ux * sin, s * cos, false)) { k.side = side; return true; }
  }
  return false;
}

/** Altındaki duvar düşmana geçti ya da üstüne duvar dikildi: en yakın boş yere çık. Olağan itme (_resolveStructurePush) üst üste
 *  binen dairelerden sırayla iterek komutanı bir tikte hattın ucuna kadar sürüklüyordu */
function leaveWall(c, u) {
  if (!c._findBlockingWall(u, u.wx, u.wy)?.hostile) return;
  for (let r = 2; r <= 30; r += 2) for (let i = 0; i < 16; i++) {
    const x = u.wx + Math.cos(i * Math.PI / 8) * r, y = u.wy + Math.sin(i * Math.PI / 8) * r;
    if (c._findBlockingWall(u, x, y)?.hostile || c.nav.isTerrainBlocked(x, y, c.lakesFrozen) || c._zoneAt(x, y, u.zoneId) < 0) continue;
    u.wx = x; u.wy = y;
    return;
  }
}

/** Zemin ayağının altında geçilmez olduysa (eriyen buz) en yakın karaya yürü. true = bu tik böyle geçti */
function escape(c, u, speed, dt) {
  if (!c.nav.isTerrainBlocked(u.wx, u.wy, c.lakesFrozen)) return false;
  const to = c.nav.findNearestWalkable(u.wx, u.wy, c.lakesFrozen, u.teamId, 40), dx = to.wx - u.wx, dy = to.wy - u.wy, m = ground(dx, dy), k = Math.min(1, speed * dt / (m || 1));
  u.wx += dx * k; u.wy += dy * k;
  clearPath(u.ctl);
  return true;
}

/** Birim döngüsünden: yönetilen komutanı bir tik ilerletir. false = yönetilmiyor, olağan yapay zekâ sürer */
function tickControl(c, u, st, dt) {
  const k = u.ctl;
  if (!k) return false;
  const S = CONTROL.stamina;
  // Tik geç geldiyse (yük, zamanlayıcı kayması) aradaki gerçek süre de yürünür: istemci gerçek zamanda koşuyor,
  // yoksa oyuncu geri çekilir
  const now = performance.now();
  k.late = Math.max(-0.03, Math.min(0.15, k.late + (now - k.wall) / 1000 * c.timeScale - dt));
  k.wall = now;
  if (k.late > 0) { dt += k.late; k.late = 0; }
  k.idle += dt / c.timeScale;
  if (k.idle >= CONTROL.dropSec) { release(c, u); return true; }
  if (k.idle >= CONTROL.stopSec) { k.gx = u.wx; k.gy = u.wy; clearPath(k); k.run = false; k.block = false; }
  k.pn = k.n;
  u.fx = k.fx; u.fy = k.fy;
  u.moveOrder = true;                // oyuncu sürüyor: bölge sınırı ve kendi duvarı serbest (_stepUnit)
  c.hasBurst = true;

  leaveWall(c, u);
  const staggered = (u.staggerUntil || 0) > c.elapsed;
  let dx = k.gx - u.wx, dy = k.gy - u.wy, left = ground(dx, dy);        // en son bildirilen yere
  // Bakışa göre yön: ileri / yan / geri
  const fl = ground(k.fx, k.fy) || 1;
  const cos = left > 0.02 ? (dx * k.fx / (LX * LX) + dy * k.fy / (LY * LY)) / (left * fl) : 1;
  const J = u.cast, still = !!J && J.still, aiming = !!J && J.aiming;
  const running = k.run && !k.tired && !k.block && !aiming && cos > CONTROL.dirCos;
  const mult = (cos > CONTROL.dirCos ? 1 : cos < -CONTROL.dirCos ? CONTROL.backMult : CONTROL.sideMult)
    * (running ? CONTROL.runMult : 1) * (k.block ? CONTROL.blockMult : 1) * (aiming ? J.ab.aimSpeed || 1 : 1);
  const speed = baseSpeed(st) * mult * SPEED_SLACK;

  k.credit = Math.min(k.cap * c.timeScale, k.credit + dt);
  k.cap = Math.max(CREDIT_SEC, k.cap - dt * 0.2);
  const x0 = u.wx, y0 = u.wy, P = k.path;
  if (!staggered && !escape(c, u, speed, dt)) {
    let budget = speed * k.credit, fails = 0;
    if (still) budget = Math.min(budget, J.room);
    // Görünen en son noktaya doğrudan: bayat noktaların peşinden gidilmez (düzeltilen istemci geri dönerken sunucu ilerlerdi)
    for (let i = P.length - 2; i > k.at; i -= 2) if (sees(c, u, P[i], P[i + 1])) { k.at = i; break; }
    while (budget > 0.01 && k.at < P.length) {
      dx = P[k.at] - u.wx; dy = P[k.at + 1] - u.wy; left = ground(dx, dy);
      if (left < 0.02) { k.at += 2; continue; }
      const s = Math.min(STEP, Math.hypot(dx, dy) * Math.min(1, budget / left)), bx = u.wx, by = u.wy;
      const ok = step(c, u, k, dx, dy, s), went = ground(u.wx - bx, u.wy - by);
      k.credit = Math.max(0, k.credit - went / speed);
      budget -= Math.max(went, s / LX * 0.2);
      if (ok && went >= s / LX * 0.25) continue;
      // Engele dayandı: sıradaki noktayı dene; sonuncusu durur, gelecek tikte yeniden denenir
      if (++fails > 3 || k.at + 2 >= P.length) break;
      k.at += 2;
    }
  }
  if (still) J.room = Math.max(0, J.room - ground(u.wx - x0, u.wy - y0));
  if (k.at >= P.length) clearPath(k);
  const z = c._zoneAt(u.wx, u.wy, u.zoneId);
  if (z >= 0) { c._setZone(u, z); u.assignedZoneId = z; }
  u.targetWx = u.anchorWx = u.wx; u.targetWy = u.anchorWy = u.wy;

  const v = Math.hypot(u.wx - x0, u.wy - y0) / dt;
  if (running && v > 8) spendStamina(c, k, S.run * dt);
  else if (c.elapsed >= k.restAt) k.stamina = Math.min(S.max, k.stamina + S.regen * dt);
  if (k.tired && k.stamina >= S.recover) k.tired = false;

  u.state = staggered ? 'hurt' : k.swingUntil > c.elapsed ? 'attack' : v > 65 ? 'run' : v > 8 ? 'walk' : 'idle';
  return true;
}

/** Yönetilen komutanın continent:state birim kaydındaki ek alanları [ad, değer(u, c)] (snapshot.js; undefined = yok).
 *  sg: sersemledi, bu sürede yürüyemez */
const FIELDS = [
  ['fp', () => 1],
  ['stm', (u) => Math.round(u.ctl.stamina)],
  ['pn', (u) => u.ctl.pn],
  ['bl', (u) => (u.ctl.block ? 1 : undefined)],
  ['sg', (u, c) => ((u.staggerUntil || 0) > c.elapsed ? 1 : undefined)],
];
const controlFields = (c, u) => Object.fromEntries(FIELDS.map(([k, f]) => [k, f(u, c)]).filter((x) => x[1] !== undefined));

module.exports = { num, CONTROL, LX, LY, ground, controlConfig, controlled, spendStamina, stagger, gainUlt, fought, possess, release, heroInput, tickControl, FIELDS, controlFields, recordPositions, posAt, seenAt };
