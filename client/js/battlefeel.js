// Vuruş hissi: donma, sıcak parıltı, geri tepme (eğilme, sıçrama), yönlü kamera itmesi, vuranın vuruş karesinde durması.
//   • heavyHit – ağır vuruş (hücum, komutan): vuran öne yüklenir, vurulan geri yatar, aralarından kıvılcım ve toprak çıkar. Kimin vurduğu yönden bellidir.
//   • tepki    – yetenek çarpması ya da geçen dalga: birimin görseli kısa süre eğilir / sıçrar. Yalnız çizim konumu oynar, oyun konumuna dokunmaz.
//   • adimTozu – ayak basışı (scene.js → _adimFx): koşan birliğin ardında birleşen alçak toz, kalkışta ve frende püskürme.
//   • carpisma – sıradan kılıç darbesinin değdiği yerde kısa çakış, iri kıvılcım ve toz.
//   • kameraVur – yönü olan, hızla sönen itme; piksel cinsinden, her yakınlıkta aynı. Zamanın işlevidir: kare hızından bağımsız.
// Kalabalık savaşta ekran titremesin diye hepsi seyrekleştirilmiştir. "Hareketi azalt" açıkken donma, parlama, itme yoktur. Karede ve olayda bellek ayırmaz.
import { SlotPool, FX, YZ } from './worldfx.js';
import { store, IS_MOBILE } from './store.js';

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

// ---------------------------------------------------------------- ayak basışı ve darbe tozu

// Yetenek efektlerinin katmanlarına yazılır (FxGfx: alt = askerlerin altı, ust = üstü): ek çizim çağrısı yok. Gölgelendirici karda tozu kara çevirir.
const TOZ_CAP = IS_MOBILE ? 44 : 260, KESEK_CAP = IS_MOBILE ? 12 : 56, DARBE_CAP = IS_MOBILE ? 8 : 30;
const tozlar = new SlotPool(TOZ_CAP, () => ({ x: 0.5, y: 0.5, vx: 0.5, vy: 0.5, r: 0.5, a: 0.5, t: 0.5, dur: 0.5, kare: -1, on: false, ayna: false }));
const kesekler = new SlotPool(KESEK_CAP, () => ({ x: 0.5, y: 0.5, z: 0.5, vx: 0.5, vy: 0.5, vz: 0.5, s: 0.5, t: 0.5, tur: 0 }));
const darbeler = new SlotPool(DARBE_CAP, () => ({ x: 0.5, y: 0.5, ang: 0.5, t: 0.5, toh: 0, kiv: 0 }));
const KARE_X = 74, KARE_Y = 46, kareler = new Int16Array(1024).fill(-1);      // aynı karede az önce kalkan toz varsa yenisi açılmaz, o büyür: sıra tek bulut sürükler
const ADIM = { n: 0, tavan: 60, cap: TOZ_CAP, zoom: 0.5, islak: false, k: null };
const RS = new Int32Array([0x51f15e37]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }
const ATLI = { knight: 1, commander: 1 };

// Sayılar yazmaçtan geçer (kesirli değiştirge bellek ayırır): x, y, vx, vy, boy, saydamlık, ömür
const Q = new Float64Array(7);
function tozKoy(no) {
  if (tozlar.count >= ADIM.cap) {                                 // kademenin payı dolu: en eskisi yerini verir
    let e = null; for (let i = 0; i < tozlar.cap; i++) { const s = tozlar.items[i]; if (s.live && (!e || s.t / s.dur > e.t / e.dur)) e = s; }
    if (e) tozlar.drop(e);
  }
  const s = tozlar.take();
  s.x = Q[0]; s.y = Q[1]; s.vx = Q[2]; s.vy = Q[3]; s.r = Q[4]; s.a = Q[5]; s.t = 0; s.dur = Q[6]; s.kare = no; s.ayna = rnd() < 0.5; s.on = rnd() < 0.3;
  if (no >= 0) kareler[no & 1023] = (tozlar._next || tozlar.cap) - 1;
}

function kesekKoy() {
  const s = kesekler.take();
  s.x = Q[0]; s.y = Q[1]; s.z = 2; s.vx = Q[2]; s.vy = Q[3]; s.vz = 95 + 85 * rnd(); s.s = Q[4]; s.t = 0; s.tur = rnd() * 3 | 0;
}

/** scene.js: ayak yere bastı. u: birim kaydı · ayak 0 sol, 1 sağ · guc 0..1 (1 = fren) */
function adimTozu(u, ayak, guc) {
  const A = ADIM;
  if (!A.k || A.cap === 0 || guc < 0.3 || A.n >= A.tavan || u.disi || !u.spr.visible) return;
  const now = this.time.now, kalkis = guc > 0.45 && now - (u.adimAn || 0) > 650, fren = guc > 0.96 && u.animName !== 'run' && u.animName !== 'trot', at = ATLI[u.kind] === 1, kurt = u.kind === 'wolf' || u.kind === 'wolf_alpha';
  u.adimAn = now;
  let dx = u.targetX - u.curX, dy = u.targetY - u.curY; const l = Math.sqrt(dx * dx + dy * dy);
  if (l > 0.5) { u.adimX = dx /= l; u.adimY = dy /= l; } else { dx = u.adimX || 0; dy = u.adimY || 0; }     // duran asker son yönünü korur
  const x = u.curX + dy * (ayak ? -6 : 6) - dx * 5, y = u.curY + 3 + (ayak ? 2 : -1), iri = at ? 1.45 : kurt ? 0.7 : u.kind === 'paladin' ? 1.12 : 1;
  if (A.k.yetenek.kiyi.su(x, y)) return;                          // köprü ve sığ su: toz kalkmaz
  const sonuk = A.islak ? 0.5 : 1;
  A.n++;
  if (fren || kalkis) {                                           // frende ayağın önüne, kalkışta arkasına püskürür
    const y0 = fren ? 1 : -1;
    const kay = at && fren ? 1 : 0, n = kay ? 4 : 2;               // at frende arka toynakları üstünde ~0,75 m kayar: toz iz boyunca uzar
    for (let i = 0; i < n; i++) {
      const g = kay * (i / 3 - 0.75) * 52;
      Q[0] = x + dx * g + (rnd() - 0.5) * 12; Q[1] = y + dy * g * 0.7 + (rnd() - 0.5) * 6; Q[2] = dx * y0 * (26 + 26 * rnd()) + (rnd() - 0.5) * 26; Q[3] = dy * y0 * 18; Q[4] = (0.36 + 0.14 * rnd()) * iri; Q[5] = 0.72 * sonuk; Q[6] = 0.55 + 0.25 * rnd();
      tozKoy(-1);
    }
    if (A.zoom > 0.34) for (let i = kay ? 5 : at ? 3 : 1 + (rnd() < 0.5 ? 1 : 0); i > 0; i--) {
      Q[0] = x + (rnd() - 0.5) * 22; Q[1] = y + (rnd() - 0.5) * 9; Q[2] = dx * y0 * 55 + (rnd() - 0.5) * 70; Q[3] = dy * y0 * 34 + (rnd() - 0.5) * 34; Q[4] = (0.11 + 0.10 * rnd()) * iri; kesekKoy();
    }
    return;
  }
  const kx = Math.floor(x / KARE_X), ky = Math.floor(y / KARE_Y), no = ((kx * 73856093) ^ (ky * 19349663)) & 0xfffff, i = kareler[no & 1023];
  const s = i >= 0 ? tozlar.items[i] : null;
  if (s && s.live && s.kare === no && s.t < 0.24) { s.r = Math.min(0.95, s.r + 0.055 * iri); s.a = Math.min(0.85, s.a + 0.07 * sonuk); s.x += (x - s.x) * 0.25; s.y += (y - s.y) * 0.25; return; }
  Q[0] = x; Q[1] = y; Q[2] = -dx * 6 + (rnd() - 0.5) * 8; Q[3] = -dy * 4; Q[4] = (0.26 + 0.16 * guc) * iri; Q[5] = (0.24 + 0.36 * guc) * sonuk; Q[6] = 0.6 + 0.5 * guc * rnd() + 0.2 * guc;
  tozKoy(no);
  if (at && A.zoom > 0.34 && guc > 0.55 && rnd() < 0.3) { Q[2] = -dx * 60 + (rnd() - 0.5) * 50; Q[3] = -dy * 34; Q[4] = 0.13 + 0.12 * rnd(); kesekKoy(); }
}

/** Kademe ve yakınlık: kaç toz yaşar. En altta kapalı */
function adimAyar(scene) {
  const A = ADIM, t = scene.power?.tier, pay = t === 'min' ? 0 : t === 'eco' ? 0.28 : t === 'balanced' ? 0.6 : 1;
  A.k = scene._fxKit; A.zoom = scene.cameras.main.zoom; A.n = 0; A.islak = store.weather === 'rain';
  A.cap = A.zoom < (IS_MOBILE ? 0.3 : 0.17) ? 0 : TOZ_CAP * pay | 0; A.tavan = IS_MOBILE ? 8 : 60 * pay | 0;
}

/** Yeni doğan sıradan savuruşların değdiği yer (combat.js → slashes). Ağır vuruşunkini `carpma` çizer */
function darbeTopla(k) {
  const L = k.slashes;
  if (!L.count || ADIM.cap === 0) return;
  const her = L.count > 34 ? 3 : L.count > 16 ? 2 : 1;
  for (let i = 0; i < L.cap; i++) {
    const h = L.items[i];
    if (!h.live || h.t || h.wolf || h.agir || h.toh % her) continue;
    const s = darbeler.take();
    s.x = h.x + Math.cos(h.ang) * h.l * 0.82; s.y = h.y + Math.sin(h.ang) * h.l * 0.82; s.ang = h.ang; s.t = 0; s.toh = h.toh; s.kiv = h.toh % 3 === 0 ? 1 : her > 1 ? 2 : 4;      // üç darbeden biri kalkana ya da kumaşa değer: kıvılcımı az, tozu çok
  }
}

function tozCiz(k, dt) {
  const Y = k.yetenek, D = Y.doku, hazir = D.hazir, v = Y.view, x0 = v.x - 90, x1 = v.right + 90, y0 = v.y - 90, y1 = v.bottom + 90, boy = Math.min(1.7, Math.max(1, 0.46 / ADIM.zoom)), renk = ADIM.islak ? 0xa08a70 : 0xffffff, ot = ((Y.ot >> 1) & 0x7f7f7f) + ((Y.ot >> 3) & 0x1f1f1f);      // küçük topakta açık ot benek gibi parlar: koyu tutulur
  if (tozlar.count) for (let i = 0; i < tozlar.cap; i++) {
    const s = tozlar.items[i];
    if (!s.live) continue;
    if ((s.t += dt) >= s.dur) { tozlar.drop(s); continue; }
    const f = Math.max(0, 1 - 3.2 * dt); s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= f; s.vy *= f;
    if (!hazir || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    const p = s.t / s.dur, a = s.a * Math.min(1, p * 9) * Math.min(1, (1 - p) * 1.9);
    YZ[0] = a; YZ[1] = 0; YZ[2] = 0.05 + 0.24 * p * p; YZ[3] = 1 + 9.2 * p; YZ[4] = s.x; YZ[5] = s.y; YZ[6] = s.r * boy * (0.72 + 0.7 * Math.sqrt(p)); YZ[7] = 0.62; YZ[8] = 0;
    Y.alt.boya(renk, FX.TOZ).klipB(D.klip.toz_puf, s.ayna, false);
    if (s.on) {                                                   // bir kısmı ayağın önünden de geçer: asker tozun içinde koşar
      YZ[0] = a * 0.5; YZ[2] = 0.08 + 0.3 * p * p; YZ[3] = 1 + 9.2 * p; YZ[4] = s.x; YZ[5] = s.y + 5; YZ[6] = s.r * boy * 0.62 * (0.7 + 0.6 * p); YZ[7] = 0.5; YZ[8] = 0;
      Y.ust.boya(renk, FX.TOZ).klipB(D.klip.toz_puf, !s.ayna, false);
    }
  }
  if (kesekler.count) for (let i = 0; i < kesekler.cap; i++) {
    const s = kesekler.items[i];
    if (!s.live) continue;
    if ((s.t += dt) > 0.9) { kesekler.drop(s); continue; }
    if (s.z > 0) { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vz -= 620 * dt; if (s.z < 0) s.z = 0; }
    if (!hazir) continue;
    YZ[0] = Math.min(1, (0.9 - s.t) * 4); YZ[1] = 0; YZ[2] = s.z > 0 ? 1 : 0; YZ[3] = 0; YZ[4] = s.x; YZ[5] = s.y - s.z; YZ[6] = s.s * boy; YZ[7] = 1; YZ[8] = 0;
    (s.z > 8 ? Y.ust : Y.alt).boya(ot, FX.KABART).dikB(s.tur === 1 ? D.klip.topak2 : D.klip.topak0, s.z > 0 ? (s.t * 14 | 0) & 7 : s.tur, false);
  }
  if (darbeler.count) for (let i = 0; i < darbeler.cap; i++) {
    const s = darbeler.items[i];
    if (!s.live) continue;
    const t = s.t += dt;
    if (t >= 0.42) { darbeler.drop(s); continue; }
    if (!hazir || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    const C = Math.cos(s.ang), S = Math.sin(s.ang), g = Y.ust, p = t / 0.42, cok = s.kiv > 1;
    // Darbenin tozu: kalkandan ve kumaştan, vuruş yönünde
    YZ[0] = (cok ? 0.42 : 0.72) * Math.min(1, p * 10) * (1 - p); YZ[1] = 0; YZ[2] = 0.06 + 0.3 * p * p; YZ[3] = 2 + 8 * p; YZ[4] = s.x + C * (4 + 22 * p); YZ[5] = s.y + S * (4 + 14 * p) + 6; YZ[6] = (0.24 + 0.16 * p) * boy; YZ[7] = 0.7; YZ[8] = 0;
    g.boya(renk, FX.TOZ).klipB(D.klip.toz_puf, C < 0, false);
    if (cok && t < 0.07) { YZ[0] = 0.62 * (1 - t / 0.07); YZ[1] = YZ[2] = YZ[3] = 0; YZ[4] = s.x; YZ[5] = s.y; YZ[6] = 23 * boy; YZ[7] = 17 * boy; YZ[8] = 0; g.boya(0xffeccb, FX.LEKE).elipsB(); }
    if (t < 0.24 && ADIM.zoom > 0.24) for (let j = 0; j < s.kiv; j++) {   // iri kıvılcım: namlunun kaydığı yana, sönerken düşer
      const h = ((s.toh + j * 7) * 0.7548) % 1, w = ((s.toh * 5 + j) * 0.5698) % 1, b = s.ang + (h < 0.5 ? -1 : 1) * (0.35 + 0.9 * w), hz = 150 + 210 * h, u = t / (0.15 + 0.09 * w);
      if (u >= 1) continue;
      const X = Math.cos(b) * hz, Z = Math.sin(b) * hz * 0.7 - 60 * w, k0 = 0.062 * (1 - 0.65 * u);
      YZ[0] = 1 - u * u; YZ[1] = 1.8 - 1.2 * u; YZ[2] = YZ[3] = 0; YZ[4] = s.x + X * t; YZ[5] = s.y + Z * t + 260 * t * t; YZ[6] = X * k0; YZ[7] = (Z + 520 * t) * k0; YZ[8] = 5.4 * boy;
      g.boya(0xffffff, FX.KIVIL).kivilB();
    }
  }
}

/** Karenin sonunda bir kez (yetenekfx.js → ciz) */
export function hisTik(scene, dt) {
  const now = scene.time.now;
  if (scene._adimFx !== adimTozu) scene._adimFx = adimTozu;
  adimAyar(scene);
  if (ADIM.k) { darbeTopla(ADIM.k); if (tozlar.count || kesekler.count || darbeler.count) tozCiz(ADIM.k, dt); }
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
  tozlar.clear(); kesekler.clear(); darbeler.clear(); kareler.fill(-1); ADIM.k = null;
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
