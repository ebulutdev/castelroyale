// Komutan gözü — ağ senkronu. Oyuncunun tahmin edilen konumunu sunucuya bildirir (continent:heroInput), sunucunun
// yanıtıyla (paketteki x, y, stm, pn) tahmini yumuşakça uzlaştırır. Yönetme isteğini (possess) index.js yollar.
//
// Uzlaştırma: sunucu "pn numaralı girdini işledim, komutan şurada" der. Halkada o girdiyle bildirilen konum durur;
// ikisinin farkı ağ gecikmesinden bağımsız GERÇEK sapmadır (duvar, sersemleme, yarma dalışı, uzun takılma).
// Düzeltmenin her parçası halkaya da işlenir: yoldaki eski paketler aynı sapmayı bir daha düzelttirmez.
// Sunucu az önce geçtiğimiz yolun üstündeyse (paketler toplu geldi, yarma dalışına bir tik geç başladı) yanlış yerde
// değil yalnız geridedir: hız payıyla kendisi yetişir, oyuncu geri çekilmez.
import { fp, MODE } from './state.js';
import { LX, LY, lx2x, ly2z, angDiff } from './coords.js';
import { hypot } from './mathpool.js';
import { bindSocket } from '../netState.js';

const MOVE_MS = 50, IDLE_MS = 200;      // değişirken en çok 20 Hz, değişmezken 5 Hz (sunucu 1,5 sn sessizlikte durdurur)
const EPS_M = 0.02, EPS_YAW = 0.006;    // bundan küçük değişiklik "değişmedi" sayılır
const RING = 128;                       // 20 Hz'de 6 sn'lik geçmiş
const DEAD_M = 0.12;                    // yuvarlama ve tik kayması: düzeltme gerekmez
const SNAP_M = 8;                       // yumuşatılamayacak kadar uzak: doğrudan taşı
const GLIDE_M = 1.1;                    // bir pakette kapatılan en büyük parça
const LATE_M = 2.5, LATE_PACKETS = 20;  // yol üstünde bu kadar gerilik, bu kadar paket (2 sn) hoş görülür
const APART_M = 1;                      // bu kadar sapma 2 sn kapanmıyorsa araya engel girmiştir: süzülerek yetişilemez, doğrudan taşı
const STM_DEAD = 3;                     // sunucu tam sayı ve en çok bir tik eski dayanıklılık yollar

const seq = new Int32Array(RING);
const rx = new Float64Array(RING), rz = new Float64Array(RING), rs = new Float64Array(RING), rt = new Float64Array(RING);
const msg = { n: 0, x: 0, y: 0, fx: 0, fy: 1, r: 0, b: 0, s: 0, a: 0 };   // bağlıyken emit eşzamanlı kodlar: yük yeniden kullanılır

let motion = null, live = false, n = 0;
let sentAt = 0, nextAt = 0, sx = 0, sz = 0, syaw = 0;
let late = 0, apart = 0, lastPn = 0;
let stSeq = 0, stAt = 0;                 // elimizdeki son paketin sırası ve geldiği an: sunucu ekrandaki dünyanın yaşını bundan bilir

/** Ölçüm: rtt ms (tik beklemesi dahil), err m (son sapma), maxErr, sent (paket), corrections, snaps */
const stats = { rtt: 0, err: 0, maxErr: 0, sent: 0, corrections: 0, snaps: 0 };

const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;

function send(ctx, urgent) {
  const p = fp.p, i = ++n % RING;
  const fx = -Math.sin(p.yaw) * LX, fy = -Math.cos(p.yaw) * LY, d = hypot(fx, fy);
  msg.n = n;
  msg.x = r1(p.x * LX); msg.y = r1(p.z * LY);
  msg.fx = r3(fx / d); msg.fy = r3(fy / d);
  msg.r = p.run ? 1 : 0; msg.b = fp.c.block ? 1 : 0;
  msg.s = stSeq; msg.a = Math.round(performance.now() - stAt);
  seq[i] = n; rx[i] = sx = p.x; rz[i] = sz = p.z; rs[i] = p.stamina; rt[i] = sentAt = fp.now;
  syaw = p.yaw;
  // Hat tıkalıyken bayat konum birikmesin (volatile); kalkan değişimi ise mutlaka ulaşsın
  const s = ctx.socket;
  (urgent ? s : s.volatile).emit('continent:heroInput', msg);
  stats.sent++;
}

/** Sapmanın bir bölümünü tahmine uygula ve geçmişe işle */
function correct(ex, ez, snap) {
  if (motion?.reconcile) motion.reconcile(ex, ez, snap);
  else { fp.p.x += ex; fp.p.z += ez; }
  for (let i = 0; i < RING; i++) { rx[i] += ex; rz[i] += ez; }
  stats.corrections++;
}

/** Sunucunun konumu, i. girdiden geriye LATE_M'lik yolumuzun üstünde mi? */
function onPath(i, x, z) {
  for (let k = 0, len = 0; k < RING && len < LATE_M; k++) {
    const j = (i - k + RING) % RING, q = (j - 1 + RING) % RING;
    if (seq[q] !== seq[j] - 1 || !seq[q]) return false;
    const dx = rx[q] - rx[j], dz = rz[q] - rz[j], l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((x - rx[j]) * dx + (z - rz[j]) * dz) / l2)) : 0;
    if (hypot(rx[j] + dx * t - x, rz[j] + dz * t - z) < DEAD_M * 2) return true;
    len += Math.sqrt(l2);
  }
  return false;
}

/** Sunucu i. girdiyi işlediğinde (x, z)'deydi: gerçek sapmayı yumuşakça kapat */
function place(i, x, z) {
  const ex = x - rx[i], ez = z - rz[i], d = hypot(ex, ez);
  stats.err = d;
  if (d > stats.maxErr) stats.maxErr = d;
  if (d <= DEAD_M * 2) apart = 0;
  if (d <= DEAD_M) late = 0;
  else if (late < LATE_PACKETS && onPath(i, x, z)) late++;
  else if (d > SNAP_M || (++apart > LATE_PACKETS && d > APART_M)) { correct(ex, ez, true); stats.snaps++; apart = 0; }
  else {
    // Paket başına (10 Hz) kapanan pay: küçük sapma görünmez, büyüğü koşu hızında bir süzülmedir
    const k = Math.min(d < 0.5 ? 0.15 : d < 2 ? 0.25 : 0.4, GLIDE_M / d);
    correct(ex * k, ez * k, false);
  }
}

export default {
  name: 'net',
  stats,

  init(ctx) { bindSocket(ctx.socket); },

  enter(ctx) {
    motion = null;
    for (let i = 0; i < ctx.modules.length; i++) if (ctx.modules[i].name === 'motion') motion = ctx.modules[i];
    live = false;
    n = nextAt = late = apart = lastPn = 0;
    seq.fill(0);
    stats.rtt = stats.err = stats.maxErr = stats.sent = stats.corrections = stats.snaps = 0;
    msg.b = msg.r = 0;
  },

  onState(st) {
    if (st.seq !== stSeq) { stSeq = st.seq; stAt = performance.now(); }   // giriş ve ısınma eski paketi yeniden gösterir
    let h = null;
    for (let i = 0; i < st.units.length; i++) if (st.units[i].id === fp.heroId) { h = st.units[i]; break; }
    if (!h?.fp) return;
    live = true;                                  // sunucu yönetimi verdi: girdi akışı başlar
    const i = h.pn % RING;
    // İşlenen yeni girdi yoksa kıyaslanacak bir şey de yok: ilk girdi yolda, önceki girişten kalma paket ya da
    // sunucu yarma dalışını sürüyor (o sırada pn ilerlemez, konum ilerler)
    if (h.pn === lastPn || seq[i] !== h.pn) return;
    lastPn = h.pn;

    stats.rtt += (performance.now() - rt[i] - stats.rtt) * (stats.rtt ? 0.1 : 1);

    place(i, lx2x(h.x), ly2z(h.y));

    const es = h.stm - rs[i];
    if (Math.abs(es) > STM_DEAD) {
      const p = fp.p, v = Math.max(0, Math.min(p.staminaMax, p.stamina + es * 0.3)), ds = v - p.stamina;
      p.stamina = v;
      for (let j = 0; j < RING; j++) rs[j] += ds;
    }
  },

  update(ctx) {
    if (!live || fp.mode === MODE.RTS || !ctx.socket?.connected) return;
    const p = fp.p, now = fp.now;
    if ((fp.c.block ? 1 : 0) !== msg.b) {
      nextAt = now + MOVE_MS;
      return send(ctx, true);
    }
    if (now < nextAt) return;
    const moved = Math.abs(p.x - sx) > EPS_M || Math.abs(p.z - sz) > EPS_M || Math.abs(angDiff(p.yaw, syaw)) > EPS_YAW
      || (p.run ? 1 : 0) !== msg.r;
    if (!moved && now - sentAt < IDLE_MS) return;
    // Kare adımı 50 ms'nin katı olmasa da ortalama 20 Hz tutsun: artan süre sonrakine sayılır
    nextAt = Math.max(nextAt + MOVE_MS, now + MOVE_MS / 2);
    send(ctx, false);
  },
};
