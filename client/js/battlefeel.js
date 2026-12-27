// Vuruş hissi: donma, sıcak parıltı, geri tepme (eğilme, sıçrama), yönlü kamera itmesi, vuranın vuruş karesinde durması.
//   • heavyHit – ağır vuruş (hücum, komutan): vuran öne yüklenir, vurulan geri yatar, aralarından kıvılcım ve toprak çıkar. Kimin vurduğu yönden bellidir.
//   • tepki    – yetenek çarpması ya da geçen dalga: birimin görseli kısa süre eğilir / sıçrar. Yalnız çizim konumu oynar, oyun konumuna dokunmaz.
//   • kameraVur – yönü olan, hızla sönen itme; piksel cinsinden, her yakınlıkta aynı. Zamanın işlevidir: kare hızından bağımsız.
// Kalabalık savaşta ekran titremesin diye hepsi seyrekleştirilmiştir. "Hareketi azalt" açıkken donma, parlama, itme yoktur. Karede ve olayda bellek ayırmaz.
import { SlotPool } from './worldfx.js';

const FREEZE_MS = 70;
const FLASH_MS = 80;
const MAX_PER_SEC = 8;
const KNOCK_PX = 34;
const KNOCK_SEC = 0.28;
const sakin = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
let winT = 0, winN = 0, shakeAt = 0;

// ---------------------------------------------------------------- geri tepme

const tepkiler = new SlotPool(72, () => ({ u: null, spr: null, gec: 0, t: 0, dur: 0, egim: 0, kx: 0, ky: 0, zip: 0, don: 0, parla: 0 }));

/**
 * u: birim kaydı · gec: kaç sn sonra başlar · dur: sn · egim: en büyük yatma (radyan, artı = sağa) · kx, ky: itilme (piksel) · zip: sıçrama (piksel)
 * don: başlarken donma (ms) · parla: sıcak parıltı (ms). Aynı birimin eski tepkisi bırakılır.
 */
export function tepki(u, gec, dur, egim, kx, ky, zip, don = 0, parla = 0) {
  if (sakin?.matches || !u.spr.visible) return;
  for (let i = 0; i < tepkiler.cap; i++) { const o = tepkiler.items[i]; if (o.live && o.u === u && (gec <= 0 || o.gec > 0)) birakTepki(o); }
  const s = tepkiler.take();
  if (s.spr && s.spr !== u.spr) s.spr.rotation = 0;               // dolu havuzda üstüne yazılan birim eğik kalmasın
  s.u = u; s.spr = u.spr; s.gec = gec; s.t = 0; s.dur = dur; s.egim = egim; s.kx = kx; s.ky = ky; s.zip = zip; s.don = don; s.parla = parla;
}

function birakTepki(s) { s.spr.rotation = 0; s.u = s.spr = null; tepkiler.drop(s); }

/**
 * Vuruş parıltısı: birim bir kez kendi renginde, bir kez de üstüne yarı saydam sıcak ışıkla çizilir; zırhı ve kumaşı altından okunur.
 * Aynı doku ve hatta gider: ek çizim çağrısı açmaz. Süresi sprite'tadır; görsel başka birime geçse de kendiliğinden biter.
 */
const PARLA = 0xffe2b4, PARLA_PAY = 0.62;
function parlat(u, now, ms) {
  const s = u.spr;
  if (!s.visible) return;
  if (s.renderWebGL !== parlakCiz) { s._asilCiz = s.renderWebGL; s.renderWebGL = parlakCiz; }
  s._parlaSon = now + ms; s._parlaSur = ms;
}

function parlakCiz(R, s, cam, ust) {
  s._asilCiz(R, s, cam, ust);
  const k = (s._parlaSon - s.scene.time.now) / s._parlaSur;
  if (!(k > 0)) { s.renderWebGL = s._asilCiz; return; }
  const f = s.tintFill, a = s.tintTopLeft, b = s.tintTopRight, c = s.tintBottomLeft, d = s.tintBottomRight, A = s._alphaTL, B = s._alphaTR, C = s._alphaBL, D = s._alphaBR, g = PARLA_PAY * (0.45 + 0.55 * Math.min(1, k));
  s.tintFill = 1; s.tintTopLeft = s.tintTopRight = s.tintBottomLeft = s.tintBottomRight = PARLA;
  s._alphaTL = A * g; s._alphaTR = B * g; s._alphaBL = C * g; s._alphaBR = D * g;
  s._asilCiz(R, s, cam, ust);
  s.tintFill = f; s.tintTopLeft = a; s.tintTopRight = b; s.tintBottomLeft = c; s.tintBottomRight = d; s._alphaTL = A; s._alphaTR = B; s._alphaBL = C; s._alphaBR = D;
}

function tepkiTik(now, dt) {
  if (!tepkiler.count) return;
  for (let i = 0; i < tepkiler.cap; i++) {
    const s = tepkiler.items[i];
    if (!s.live) continue;
    const u = s.u;
    if (s.spr._rec !== u) { birakTepki(s); continue; }            // görsel başka birime geçti
    if (s.gec > 0) {
      if ((s.gec -= dt) > 0) continue;
      if (s.don) u.freezeUntil = now + s.don;
      if (s.parla) parlat(u, now, s.parla);
    } else if (!s.t && (s.don || s.parla)) { if (s.don) u.freezeUntil = now + s.don; if (s.parla) parlat(u, now, s.parla); }
    s.t += now < (u.freezeUntil || 0) ? dt * 0.12 : dt;           // donarken vuruş pozunda kalır
    const p = s.t / s.dur;
    if (p >= 1) { birakTepki(s); continue; }
    const g = Math.min(1, s.t / 0.022) * Math.exp(-p * 3.6) * (1 - p), z = p < 0.62 ? Math.sin(p / 0.62 * Math.PI) : 0.22 * Math.sin((p - 0.62) / 0.38 * Math.PI);
    s.spr.rotation = s.egim * g * Math.cos(p * 7.5);
    s.spr.x += s.kx * g; s.spr.y += s.ky * g - s.zip * z;         // scene.js konumu her karede baştan yazar
  }
}

// ---------------------------------------------------------------- kamera

const KAM = { t: 1, dur: 0, guc: 0, x: 0, y: 0 };

/** guc: ekran pikseli · (dx, dy): itme yönü (0, 0: aşağı) · dur: sn. Süren daha güçlü itmeyi bozmaz */
export function kameraVur(scene, guc, dx = 0, dy = 0, dur = 0.26) {
  if (sakin?.matches) return;
  if (KAM.t < KAM.dur && KAM.guc * (1 - KAM.t / KAM.dur) > guc) return;
  const l = Math.sqrt(dx * dx + dy * dy);
  KAM.t = 0; KAM.dur = dur; KAM.guc = guc; KAM.x = l ? dx / l : 0; KAM.y = l ? dy / l : 1;
  const c = scene.cameras.main;
  if (!c.shakeEffect.isRunning) c.shake(dur * 1000 + 40, 1e-7);
}

function kameraTik(scene, dt) {
  if (KAM.t >= KAM.dur) return;
  const p = KAM.t / KAM.dur, c = scene.cameras.main, E = c.shakeEffect;
  KAM.t += dt;
  if (!E.isRunning) c.shake((KAM.dur - KAM.t) * 1000 + 40, 1e-7);
  // Yönünde sert bir itme ve geri dönüş, dikine küçük titreme
  const s = Math.exp(-p * 4.2) * (1 - p), a = KAM.guc * s * Math.cos(p * 11), b = KAM.guc * 0.42 * s * Math.sin(p * 23 + 0.6);
  E._offsetX += (KAM.x * a - KAM.y * b) / c.zoom; E._offsetY += (KAM.y * a + KAM.x * b) / c.zoom;
}

// ---------------------------------------------------------------- vuranın vuruş karesi

const tutulan = Array.from({ length: 4 }, () => ({ u: null, son: 0 }));

/** Komutanın yetenek klibi vuruş karesinde ms kadar durur (klip units.js → heroClips'te ilerler) */
export function vurusTut(scene, u, ms) {
  if (!u || sakin?.matches) return;
  const now = scene.time.now;
  let s = tutulan[0];
  for (let i = 0; i < 4; i++) if (tutulan[i].u === u || tutulan[i].son < s.son) { s = tutulan[i]; if (s.u === u) break; }
  s.u = u; s.son = now + ms;
  u.freezeUntil = s.son;
}

/** Karenin sonunda bir kez (yetenekfx.js → ciz) */
export function hisTik(scene, dt) {
  const now = scene.time.now;
  tepkiTik(now, dt);
  kameraTik(scene, dt);
  for (let i = 0; i < 4; i++) {
    const s = tutulan[i];
    if (!s.u) continue;
    if (now >= s.son) { s.u = null; s.son = 0; } else if (s.u.cast && s.u.cast.post > 1) s.u.cast.post = 1;
  }
}

/** Sahne kapanırken / maç yenilenirken: hiçbir birim eğik kalmaz */
export function hisSil() {
  for (let i = 0; i < tepkiler.cap; i++) if (tepkiler.items[i].live) birakTepki(tepkiler.items[i]);
  for (let i = 0; i < 4; i++) { tutulan[i].u = null; tutulan[i].son = 0; }
  KAM.t = KAM.dur = 0;
}

// ---------------------------------------------------------------- ağır vuruş

/** Az önce doğan savuruş ağırdır: namlunun izi büyür, kıvılcımını `carpma` çizer */
function agirSavur(k) {
  const h = k.slashes.items[(k.slashes._next - 1 + k.slashes.cap) % k.slashes.cap];
  if (h.live && !h.t && !h.wolf) h.agir = true;
}

/** ev: { a: saldıran, v: kurban } — ikisi de ekrandaki birim kayıtlarıysa uygulanır */
export function heavyHit(scene, ev) {
  if (scene.cameras.main.zoom < 0.2) return;
  const now = scene.time.now;
  if (now - winT > 1000) { winT = now; winN = 0; }
  if (++winN > MAX_PER_SEC) return;
  const atk = scene.unitSprites.get(ev.a), vic = scene.unitSprites.get(ev.v), hero = !!atk?.heroic, don = sakin?.matches ? 0 : hero ? FREEZE_MS + 15 : FREEZE_MS;
  let dx = 0, dy = 0;
  if (atk && vic) { dx = vic.curX - atk.curX; dy = (vic.curY - atk.curY) * 1.4; const l = Math.sqrt(dx * dx + dy * dy) || 1; dx /= l; dy /= l; }
  const g = hero ? 1.5 : 1;
  if (atk) { atk.freezeUntil = now + don; if (!atk.cast) tepki(atk, 0, 0.34, dx * 0.10, dx * 7, dy * 5, 0, don); }
  if (vic) {
    vic.freezeUntil = now + don;
    tepki(vic, 0, 0.42, (Math.abs(dx) > 0.15 ? Math.sign(dx) : 1) * 0.24 * g, dx * 9 * g, dy * 6 * g, 5 * g, don, FLASH_MS);
    if (vic.spr.visible && scene._fxKit) { agirSavur(scene._fxKit); scene._fxKit.yetenek.carpma(vic.curX, vic.curY, dx, dy, hero); }
  }
  if (hero && now - shakeAt > 450) { shakeAt = now; kameraVur(scene, 2.6, dx, dy, 0.2); scene._playSfxThrottled('heavy', 450); }
}

/** Her karede birim başına: true = birim bu karede donuk */
export function tickUnitFeel(scene, u, now) { return now < (u.freezeUntil || 0); }

export function knockCorpse(cp, ev) {
  if (sakin?.matches || !(ev.kx || ev.ky)) { cp.kx = cp.ky = 0; return; }     // beden havuzdan gelir: eskisinin savrulması kalmasın
  cp.kx = (ev.kx || 0) * KNOCK_PX; cp.ky = (ev.ky || 0) * KNOCK_PX * 0.82;
  cp.x0 = cp.spr.x; cp.y0 = cp.spr.y;
}

export function tickCorpse(cp) {
  if (!(cp.kx || cp.ky) || cp.t > KNOCK_SEC + 0.1) return;
  const p = Math.min(1, cp.t / KNOCK_SEC), e = 1 - (1 - p) * (1 - p);
  cp.spr.setPosition(cp.x0 + cp.kx * e, cp.y0 + cp.ky * e - Math.sin(p * Math.PI) * 8);
}
