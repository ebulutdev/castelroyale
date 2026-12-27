// Komutan gözü — Baş Komutanın sekiz yeteneği: tuş (fp.in.skill) → nişan → continent:heroAbility → yanıt.
// Kuralları sunucu koyar (server/heroes/abilities.js, docs/YETENEK_SOZLESMESI.md §4, §6); burada bekleme, kilit ve ulti göstergesi
// yalnız öngörülür ki tuş basıldığı karede yanıt versin.
//
// Yazdığı alanlar: fp.c.cd[kimlik] = kalan saniye · fp.c.cast (struck dışında) · fp.c.ult.
//   cast.wind ve cast.lock GERÇEK saniyedir (timeScale'e bölünmüş): vuruş at + wind·1000'de, kilidin sonu at + lock·1000'dedir.
//   cast.id, sunucunun geciken vuruş olayı sahibini bulsun diye kilitten sonra en çok GRACE_MS daha durur: kilide saatten bakılır.
// Yaydığı olaylar: 'ability' { id } basıldığı karede, sunucuyu beklemeden (mızrakta nişan başlar) · 'abilityThrow' { id: 'spear' } bırakınca ·
//   'denied' (neden, kimlik): kimlik, sunucu reddettiyse ya da mızraktan vazgeçildiyse (neden boş) doludur; o yeteneğin öngörülen
//   hareketi geri alınır. Yerel ret (bekleme, sersemlik, kilit) yalnız nedeni verir.
// Yarma: tuş basılı tutulursa hücum hattı görünür (nisan.yarma, çizen vfx_isaret.js), bırakınca hücum başlar; sağ tık ya da başka yetenek vazgeçirir.
//   Kısa dokunuşta fark edilmez: bırakıldığı karede atılır. Düğmeye tıklanırsa ya da imleç serbestse beklemeden atılır.
// Nişan: breach ve spear bakış yönüne; rally nişangâhın üstündeki düşman, yapı ya da ine, yoksa bakılan yere. Ötekiler nişansızdır.
import { fp, MODE, on, emit } from './state.js';
import { HERO, IDS, ULT, ULT_MAX, FP_KEYS } from './ability_contract.js';
import { aimLost } from './input.js';
import { LX, LY, lx2x, ly2z, grid2x, grid2z } from './coords.js';
import { clamp, hypot } from './mathpool.js';
import { store } from '../store.js';

const BUFFER_MS = 400;          // beklemenin ya da kilidin son anında (ya da sersemken) basılan tuş yutulmaz, hazır olunca işler
const HOLD_MS = 800;            // istekten sonra bu süre paketteki eski beklemeye bakılmaz
const GRACE_MS = 400;
const FAR_M = 400;              // yön noktasının uzaklığı: sunucudaki komutan 1 m geride de olsa yön sapmaz (menzil sunucuda rangeM)
const ULT_NEAR = 12, ULT_AGAIN = 1500;          // m: bu çevrede düşman yoksa ilk basış uyarır; ms: ikinci basış bu sürede atar
const UNIT_CONE = 0.12;         // rad: nişangâhın bu kadar yanındaki düşman da hedef sayılır
const STRUCT_CONE = 0.05;
const ANG_WEIGHT = 0.3, DIST_WEIGHT = 0.004;    // aday sırası: gövdenin dışında kalan açı + merkeze açı × 0,3 + uzaklık (m) × 0,004
const FORWARD = 0.7;            // ufka bakarken boru menzilin bu kadarına yollar

const cd = fp.c.cd ||= Object.fromEntries(IDS.map((id) => [id, 0]));
// Sayaç tam sayıdır (ms): ondalıklı sayıyı her kare fp.c.cd'ye yazmak bellek ayırırdı; oraya 0,25 sn'de bir yazılır
const endAt = new Int32Array(IDS.length), shown = new Int32Array(IDS.length), clock = new Float64Array(1);   // bitiş, yazılan çeyrek saniye, oyun hızında akan saat (ms)
const C = fp.c.cast;
const abilityEv = { id: '' }, throwEv = { id: 'spear' };
/** Yarma nişanı: tuş basılı (vfx_isaret.js ve audio.js okur) */
export const nisan = { yarma: false };
const YARMA_TUS = Object.keys(FP_KEYS).find((k) => FP_KEYS[k] === 'breach'), YARMA_EN = 4000;      // ms: bundan uzun basılı tutulan nişandan vazgeçilir
let birakN = 0, birakGor = 0, nisanAt = 0;                   // tuşun bırakılış sayısı, bu karede görülen
const aimAt = { x: 0, y: 0 };   // rally: mantıksal birim
const near = [];
let gen = 0;                    // girişte artar, eski yanıtlar yok sayılır
let want = '', wantAt = 0, holdUntil = 0, soon = 0, warnAt = -1e9;     // soon: reddin kalkmasına kalan ms
let castN = 0, refusedN = 0;    // kullanımın sırası; son reddedilen (mızrağın iki isteği bir kez reddedilir)
let offs = [];

const def = (id) => store.config?.heroAbilities?.[HERO]?.[id];

// ---------------------------------------------------------------- nişan

let bestS = 0;
/** Hedef adayı (metre, gövde yarıçapı): nişangâha en yakın olan aimAt'e yazılır */
function consider(x, z, body, cone, range) {
  const dx = x - fp.p.x, dz = z - fp.p.z, d = hypot(dx, dz);
  if (d < 0.5 || hypot(dx * LX, dz * LY) > range + body * LX) return;
  const cos = -(dx * Math.sin(fp.p.yaw) + dz * Math.cos(fp.p.yaw)) / d;
  const ang = Math.acos(clamp(cos, -1, 1)), off = Math.max(0, ang - Math.asin(Math.min(1, body / d)));
  const score = off + ang * ANG_WEIGHT + d * DIST_WEIGHT;
  if (off > cone || score >= bestS) return;
  bestS = score;
  aimAt.x = x * LX; aimAt.y = z * LY;
}

/** Hücum Borusu'nun gideceği yer → aimAt. Hangi birim ya da yapı olduğunu sunucu, noktaya en yakın düşmandan bulur */
function aimRally(ctx, ab) {
  const p = fp.p, sin = -Math.sin(p.yaw), cos = -Math.cos(p.yaw);
  bestS = Infinity;
  const n = ctx.units?.near ? ctx.units.near(p.x, p.z, ab.range / LY, near) : 0;
  for (let i = 0; i < n; i++) if (near[i].rel === 2) consider(near[i].x, near[i].z, 0.45, UNIT_CONE, ab.range);
  const S = store.structures || [], P = store.players, team = P?.[store.myPlayerId]?.teamId;
  for (let i = 0; i < S.length; i++) {
    const s = S[i], camp = s.code >= 11 && s.code !== 99 ? 0.5 : 0;
    if (s.hp <= 0 || !P?.[s.ownerId] || P[s.ownerId].teamId === team) continue;
    consider(grid2x(s.gx + camp, s.gy + camp), grid2z(s.gx + camp, s.gy + camp), s.code === 99 ? 1.7 : camp ? 1.15 : 0.7, STRUCT_CONE, ab.range);
  }
  const D = store.wolfDens || [];
  for (let i = 0; i < D.length; i++) if (!D[i].dead) consider(lx2x(D[i].wx), ly2z(D[i].wy), 1.6, STRUCT_CONE, ab.range);
  if (bestS < Infinity) return;
  // Hedef yok: bakışın yere değdiği nokta
  const far = ab.range / hypot(sin * LX, cos * LY);
  const d = p.pitch < -0.04 ? clamp(p.eye / Math.tan(-p.pitch), 5, far) : far * FORWARD;
  aimAt.x = (p.x + sin * d) * LX; aimAt.y = (p.z + cos * d) * LY;
}

// ---------------------------------------------------------------- kullanım

/** Kilidin bitmesine kalan ms (nişan kilit değildir) */
const lockLeft = () => (C.id && !C.aiming ? C.at + C.lock * 1000 - fp.now : 0);

/** Yerel ret nedeni; '' = kullanılabilir */
function refusal(id, ab) {
  const lock = lockLeft();
  soon = Math.max(cd[id] * 1000 / (store.timeScale || 1), fp.c.staggerUntil - fp.now, lock);
  if (cd[id] > 0) return `${ab.label} ${Math.ceil(cd[id])} sn sonra hazır`;
  if (ab.ult && fp.c.ult < ab.ult) { soon = Infinity; return `${ab.label} %${Math.floor(fp.c.ult / ab.ult * 100)} dolu`; }
  if (fp.now < fp.c.staggerUntil) return 'Sersemledin';
  if (lock > 0) return `${def(C.id)?.label || 'Yetenek'} sürüyor`;
  return '';
}

/** Ultinin boşa gitmemesi için: çevrede düşman birim, yapı ya da in var mı? */
function foeNear(ctx) {
  const p = fp.p, n = ctx.units?.near ? ctx.units.near(p.x, p.z, ULT_NEAR, near) : 0;
  for (let i = 0; i < n; i++) if (near[i].rel === 2 && !near[i].dead) return true;
  const S = store.structures || [], P = store.players, team = P?.[store.myPlayerId]?.teamId;
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (s.hp > 0 && P?.[s.ownerId] && P[s.ownerId].teamId !== team && hypot(grid2x(s.gx, s.gy) - p.x, grid2z(s.gx, s.gy) - p.z) < ULT_NEAR) return true;
  }
  const D = store.wolfDens || [];
  for (let i = 0; i < D.length; i++) if (!D[i].dead && hypot(lx2x(D[i].wx) - p.x, ly2z(D[i].wy) - p.z) < ULT_NEAR) return true;
  return false;
}

function begin(id, ab, aiming) {
  const ts = store.timeScale || 1;
  castN++;
  C.id = id; C.at = fp.now; C.wind = (ab.wind || 0) / ts; C.lock = (ab.castLock || 0) / ts;
  C.aiming = aiming; C.struck = false;
}

function clearCast() { C.id = ''; C.aiming = false; }

/** İstek yolla; ret gelirse öngörü geri alınır */
function send(ctx, id, msg) {
  const g = gen, n = castN;
  ctx.socket?.emit('continent:heroAbility', msg, (r) => {
    if (g !== gen || msg.phase === 'cancel') return;
    if (r?.ok) { if (r.cd !== undefined) setCd(id, r.cd); return; }
    if (n === refusedN) return;
    refusedN = n;
    if (n === castN) clearCast();
    setCd(id, served(id));                                   // sunucu saymadı: gerçek kalan süre
    holdUntil = 0;
    emit('denied', String(r?.error || 'Yetenek kullanılamadı').replace(/\.$/, ''), id);
  });
}

/** Bakış yönünde uzak nokta (yön metre uzayında) */
function aimDir(msg) {
  msg.wx = (fp.p.x - Math.sin(fp.p.yaw) * FAR_M) * LX;
  msg.wy = (fp.p.z - Math.cos(fp.p.yaw) * FAR_M) * LY;
  return msg;
}

/** Bekleme başlar; paketteki eski değere bir süre bakılmaz */
function setCd(id, sec) {
  const i = IDS.indexOf(id);
  cd[id] = sec;
  endAt[i] = clock[0] + sec * 1000; shown[i] = Math.ceil(sec * 4);
}
function cool(id, ab) { setCd(id, ab.cd); holdUntil = fp.now + HOLD_MS; }

function cast(ctx, id, ab) {
  if (C.aiming) cancelAim(ctx);
  begin(id, ab, id === 'spear');
  const msg = { ability: id };
  if (C.aiming) msg.phase = 'aim';
  else {
    if (ab.aim === 'target') { aimRally(ctx, ab); msg.wx = aimAt.x; msg.wy = aimAt.y; } else if (ab.aim === 'dir') aimDir(msg);
    cool(id, ab);
  }
  send(ctx, id, msg);
  abilityEv.id = id;
  emit('ability', abilityEv);
}

/** Tuş bırakıldı: mızrak bakılan yöne atılır. Erken bırakılan, kaldırış bitince çıkar; kilit atıştan sayılır */
function throwSpear(ctx) {
  const ab = def('spear');
  C.aiming = false;
  C.lock += Math.max(0, (fp.now - C.at) / 1000 - C.wind);
  cool('spear', ab);
  send(ctx, 'spear', aimDir({ ability: 'spear', phase: 'throw' }));
  emit('abilityThrow', throwEv);
}

/** Vazgeçildi: bekleme başlamaz, neden yazılmaz */
function cancelAim(ctx) {
  send(ctx, 'spear', { ability: 'spear', phase: 'cancel' });
  clearCast();
  emit('denied', '', 'spear');
}

function aimStep(ctx) {
  const max = (def('spear')?.holdMax || 4) * 1000 / (store.timeScale || 1);
  if (aimLost || !fp.in.active || fp.in.blockEdge || fp.p.dead || fp.now - C.at >= max) cancelAim(ctx);
  else if (!fp.in.aimHeld) throwSpear(ctx);
}

const onUp = (e) => { if (e.code === YARMA_TUS) birakN++; };

/** Yarma tuşu basılı: hat bakışı izler. Bırakınca hücum */
function yarmaStep(ctx) {
  const ab = def('breach'), no = ab ? refusal('breach', ab) : '?';
  if (!fp.in.active || fp.in.blockEdge || fp.p.dead || no || fp.now - nisanAt > YARMA_EN || (fp.in.skill && fp.in.skill !== 'breach')) { nisan.yarma = false; if (no && no !== '?') emit('denied', no); return; }
  if (birakN !== birakGor) { nisan.yarma = false; cast(ctx, 'breach', ab); }
}

/** Hazırlığımız sunucuda kesildi (ölüm, sersemletme): kısa bekleme paketle gelir */
function onEvent(e) {
  if (e.type !== 'castEnd' || e.unitId !== fp.heroId || e.ab !== C.id) return;
  clearCast();
  holdUntil = 0;
}

const mine = () => store.players?.[store.myPlayerId]?.heroes?.[HERO];
/** Sunucunun bildirdiği kalan süre (yukarı yuvarlanmış tam saniye) */
const served = (id) => mine()?.ab?.[id] | 0;

function sync(force) {
  const ult = clamp(mine()?.ult || 0, 0, ULT_MAX);
  if (fp.c.ult !== ult) fp.c.ult = ult;
  if (!force && fp.now < holdUntil) return;
  const t = clock[0] | 0;
  for (let i = 0; i < IDS.length; i++) {
    const id = IDS[i], v = served(id), ms = shown[i] ? endAt[i] - t : 0;
    if (force || (v ? v * 1000 - ms > 1500 || ms - v * 1000 > 500 : ms > 600)) setCd(id, v);      // yalnız belirgin sapma düzeltilir
  }
}

/** Sıradaki isteği dene: hazırsa kullan, az kaldıysa sakla, yoksa nedenini bildir */
function serve(ctx) {
  const id = want, ab = def(id);
  if (!ab || (C.aiming && id === 'spear')) { want = ''; return; }      // sunucu bu yeteneği tanımıyor; mızrak zaten omuzda
  const no = refusal(id, ab);
  if (no) {
    if (soon > BUFFER_MS || fp.now - wantAt > BUFFER_MS) { want = ''; emit('denied', no); }
    return;
  }
  want = '';
  if (id === ULT && fp.now - warnAt > ULT_AGAIN && !foeNear(ctx)) {
    warnAt = fp.now;
    emit('denied', 'Yakında düşman yok, yine bas');
    return;
  }
  if (id === 'breach' && fp.in.active && birakN === birakGor && fp.now - wantAt < 60) {      // tuş hâlâ basılı: önce hat
    if (C.aiming) cancelAim(ctx);
    nisan.yarma = true; nisanAt = fp.now;
    return;
  }
  cast(ctx, id, ab);
}

export default {
  name: 'skills',

  enter() {
    gen++;
    want = ''; holdUntil = 0; warnAt = -1e9;
    clearCast();
    nisan.yarma = false; birakGor = birakN;
    window.addEventListener('keyup', onUp, true);
    offs = [on('event', onEvent), () => window.removeEventListener('keyup', onUp, true)];
    sync(true);
  },

  onState() { if (fp.mode !== MODE.RTS) sync(false); },

  update(ctx) {
    clock[0] += fp.dt * 1000 * (store.timeScale || 1);
    const t = clock[0] | 0;
    for (let i = 0; i < IDS.length; i++) {
      if (shown[i] === 0) continue;
      const left = endAt[i] - t, quarter = left > 0 ? ((left + 249) / 250) | 0 : 0;
      if (quarter === shown[i]) continue;
      if (cd[IDS[i]] > 0) { shown[i] = quarter; cd[IDS[i]] = quarter / 4; } else shown[i] = 0;      // dışarıdan sıfırlandıysa öyle kalır
    }
    const left = lockLeft();
    if (C.id && !C.aiming && left <= 0 && (C.struck || left < -GRACE_MS)) clearCast();
    if (fp.mode !== MODE.FPS) { nisan.yarma = false; birakGor = birakN; return; }
    if (C.aiming) aimStep(ctx);
    if (nisan.yarma) yarmaStep(ctx);
    if (fp.in.skill) { want = fp.in.skill; wantAt = fp.now; }
    if (want && !(nisan.yarma && want === 'breach')) serve(ctx); else if (nisan.yarma) want = '';
    birakGor = birakN;
  },

  exit(ctx) {
    if (C.aiming) send(ctx, 'spear', { ability: 'spear', phase: 'cancel' });
    gen++;
    want = ''; nisan.yarma = false;
    clearCast();
    for (const off of offs) off();
    offs = [];
  },
};
