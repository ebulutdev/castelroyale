// Komutan gözü — Baş Komutanın beş yeteneği: tuş (fp.in.skill) → nişan → continent:heroAbility → yanıt.
// Kuralları sunucu koyar (server/heroes/abilities.js); burada yalnız bekleme öngörülür ki tuş basıldığı karede yanıt versin.
//
// Yazdığı alan: fp.c.cd[kimlik] = kalan saniye, her kare (hud.js okur). fp.c.cdWarcry ve fp.c.cdBreach eski adlarıdır.
// Yaydığı olaylar: 'ability' { id } basıldığı karede, sunucuyu beklemeden · 'denied' (neden, kimlik): kimlik yalnız sunucu reddettiyse
//   doludur; o yeteneğin öngörülen hareketi (yarma dalışı) geri alınır. Yerel ret (bekleme, sersemlik) yalnız nedeni verir.
// Nişan: breach bakış yönüne; rally nişangâhın üstündeki düşman, yapı ya da ine, yoksa bakılan yere. Ötekiler nişansızdır.
// combat.js'ten sonra çalışır: aynı karede başka modül 'ability' yaydıysa yetenek zaten yollanmıştır, yinelenmez.
import { fp, MODE, on, emit } from './state.js';
import { LX, LY, lx2x, ly2z, grid2x, grid2z } from './coords.js';
import { clamp, hypot } from './mathpool.js';
import { store } from '../store.js';

const HERO = 'commander';
const IDS = ['warcry', 'shieldwall', 'quake', 'rally', 'breach'];
const BUFFER_MS = 400;          // beklemenin son anında (ya da sersemken) basılan tuş yutulmaz, hazır olunca işler
const HOLD_MS = 800;            // istekten sonra bu süre paketteki eski beklemeye bakılmaz
const UNIT_CONE = 0.12;         // rad: nişangâhın bu kadar yanındaki düşman da hedef sayılır
const STRUCT_CONE = 0.05;
const ANG_WEIGHT = 0.3, DIST_WEIGHT = 0.004;    // aday sırası: gövdenin dışında kalan açı + merkeze açı × 0,3 + uzaklık (m) × 0,004
const FORWARD = 0.7;            // ufka bakarken boru menzilin bu kadarına yollar

const cd = fp.c.cd ||= { warcry: 0, shieldwall: 0, quake: 0, rally: 0, breach: 0 };
const abilityEv = { id: '' };
const aimAt = { x: 0, y: 0 };   // rally: mantıksal birim
const near = [];
let gen = 0;                    // girişte artar, eski yanıtlar yok sayılır
let want = '', wantAt = 0, holdUntil = 0, dashUntil = 0, sentFrame = -1, sentId = '';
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

/** Yerel ret nedeni; '' = kullanılabilir */
function refusal(id, ab) {
  if (cd[id] > 0) return `${ab.label} ${Math.ceil(cd[id])} sn sonra hazır`;
  if (fp.now < fp.c.staggerUntil) return 'Sersemledin';
  if (fp.now < dashUntil && (id === 'quake' || id === 'breach')) return 'Yarma Hücumu sürüyor';
  return '';
}

function cast(ctx, id, ab) {
  const msg = { ability: id };
  if (ab.aim === 'target') { aimRally(ctx, ab); msg.wx = aimAt.x; msg.wy = aimAt.y; }
  else if (ab.aim === 'dir') {
    const fx = -Math.sin(fp.p.yaw) * LX, fy = -Math.cos(fp.p.yaw) * LY, k = ab.range / hypot(fx, fy);
    msg.wx = fp.p.x * LX + fx * k; msg.wy = fp.p.z * LY + fy * k;
  }
  const g = gen;
  ctx.socket?.emit('continent:heroAbility', msg, (r) => {
    if (g !== gen) return;
    if (r?.ok) { cd[id] = r.cd; return; }
    cd[id] = served(id);                                     // sunucu saymadı: gerçek kalan süre
    holdUntil = 0;
    if (id === 'breach') dashUntil = 0;
    emit('denied', String(r?.error || 'Yetenek kullanılamadı').replace(/\.$/, ''), id);
  });
  abilityEv.id = id;
  emit('ability', abilityEv);                                // bekleme onAbility'de kurulur
}

/** Yetenek yollandı (kim yolladıysa): bekleme başlar */
function onAbility(e) {
  const ab = def(e.id);
  if (!ab || !(e.id in cd)) return;
  cd[e.id] = ab.cd;
  sentFrame = fp.frame; sentId = e.id;
  holdUntil = fp.now + HOLD_MS;
  if (e.id === 'breach') dashUntil = fp.now + ab.range / ab.speed * 1000 / (store.timeScale || 1);
}

/** Sunucunun bildirdiği kalan süre (yukarı yuvarlanmış tam saniye) */
const served = (id) => store.players?.[store.myPlayerId]?.heroes?.[HERO]?.ab?.[id] || 0;

function sync(force) {
  if (!force && fp.now < holdUntil) return;
  for (let i = 0; i < IDS.length; i++) {
    const id = IDS[i], v = served(id);
    if (force || (v ? Math.abs(v - 0.5 - cd[id]) > 1 : cd[id] > 0.6)) cd[id] = v;      // yalnız belirgin sapma düzeltilir
  }
}

/** Eski adlar: hud.js ve combat.js cd'ye geçene kadar */
function mirror() { fp.c.cdWarcry = cd.warcry; fp.c.cdBreach = cd.breach; }

export default {
  name: 'skills',

  enter() {
    gen++;
    want = sentId = ''; sentFrame = -1; holdUntil = dashUntil = 0;
    offs = [on('ability', onAbility)];
    sync(true);
    mirror();
  },

  onState() { if (fp.mode !== MODE.RTS) sync(false); },

  update(ctx) {
    const step = fp.dt * (store.timeScale || 1);
    for (let i = 0; i < IDS.length; i++) if (cd[IDS[i]] > 0) cd[IDS[i]] = Math.max(0, cd[IDS[i]] - step);
    if (fp.mode === MODE.FPS) {
      const pressed = fp.in.skill;
      if (pressed && !(sentFrame === fp.frame && sentId === pressed)) { want = pressed; wantAt = fp.now; }
      if (want) {
        const id = want, ab = def(id), no = ab ? refusal(id, ab) : '';
        if (!ab) want = '';                                  // sunucu bu yeteneği tanımıyor
        else if (!no) { want = ''; cast(ctx, id, ab); }
        else {
          const soon = Math.max(cd[id] * 1000 / (store.timeScale || 1), fp.c.staggerUntil - fp.now, 0);
          if (soon > BUFFER_MS || fp.now - wantAt > BUFFER_MS) { want = ''; emit('denied', no); }
        }
      }
    }
    mirror();
  },

  exit() {
    gen++;
    want = '';
    for (const off of offs) off();
    offs = [];
  },
};
