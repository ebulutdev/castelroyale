// Savaş olayları, geçici efektler ve yetenek nişanları. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, IS_MOBILE, TUVAL } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { TH2 } from '../iso.js';
import { sfx, battleSound } from '../sfx.js';
import { computeTacticalSlots } from '../tactics.js';
import { heavyHit, knockCorpse, tickCorpse } from '../battlefeel.js';
import { QuadGfx, SlotPool } from '../worldfx.js';
import { LX, LY } from '../fp/coords.js';
import { COLORS, DOOM_STEP } from '../fp/ability_contract.js';
import { WORLD_SCALE, ISO_ELLIPSE, FORM_ISO_Y, UNIT_LABELS, HERO_KINDS, KIND_SCALE, FX_UNIT, FX_HEAVY, FX_WILD } from './base.js';

// ---------------------------------------------------------------- geçici efektler
// Hepsi sabit boyutlu havuzdan (worldfx.js → SlotPool), hepsi tek QuadGfx katmanında: olay ve kare başına nesne üretilmez.
// Havuz doluysa en eskisi geri kullanılır. Ceset, Phaser sprite'ıdır: yok edilmez, gizlenir.
const CAP = IS_MOBILE ? { arrow: 90, slash: 40, spark: 120, ring: 20, text: 16, corpse: 28 } : { arrow: 220, slash: 110, spark: 340, ring: 40, text: 32, corpse: 72 };
const FALL = 240;               // kıvılcımın düşüş ivmesi (px/sn²)
const CORPSE_SEC = 4, CORPSE_FADE = 1.2;
const PAD = 240;                // görüş payı: olayın işlenmesi için
const col = new Map();          // '#rrggbb' → sayı
const colorInt = (c) => { let v = col.get(c); if (v === undefined) col.set(c, (v = parseInt(c.slice(1), 16) || 0xffffff)); return v; };

let view = null;                // olaylar işlenirken kameranın gördüğü yer
const inView = (wx, wy) => wx >= view.x - PAD && wx <= view.right + PAD && wy >= view.y - PAD && wy <= view.bottom + PAD;
/** Ses yakınlığı: ekran merkezine yakın 1, ekran kenarında ~0.35, ekran dışında 0 (duyulmaz) */
function near(wx, wy) {
  const d = Math.max(Math.abs(wx - view.centerX) / (view.width * 0.5 + 1), Math.abs(wy - view.centerY) / (view.height * 0.5 + 1));
  return d > 1.15 ? 0 : Math.max(0.3, 1 - 0.6 * d);
}

/** Sahnenin efekt takımı; ilk istekte kurulur, sahne kapanınca birlikte gider */
function kit(scene) {
  if (scene._fxKit) return scene._fxKit;
  const k = scene._fxKit = {
    g: new QuadGfx(scene, 8501),                 // ok, iz, kıvılcım, halka, nişan
    low: new QuadGfx(scene, 80),                 // yer izleri: birim gölgesinin (82) ve yapıların altında
    words: new QuadGfx(scene, 8950),             // yüzen yazı: her şeyin üstünde
    arrows: new SlotPool(CAP.arrow, () => ({ kind: 0, x0: 0, y0: 0, x1: 0, y1: 0, arc: 0, t: 0, dur: 0 })),        // kind 0 ok, 1 ateşli ok, 2 kaya
    slashes: new SlotPool(CAP.slash, () => ({ x: 0, y: 0, ang: 0, wolf: false, t: 0 })),
    sparks: new SlotPool(CAP.spark, () => ({ x: 0, y: 0, vx: 0, vy: 0, col: 0, r: 0, t: 0, dur: 0 })),
    rings: new SlotPool(CAP.ring, () => ({ x: 0, y: 0, r: 0, col: 0, wave: false, t: 0, dur: 0 })),                 // wave: nara ve fetih dalgası; t < 0: henüz başlamadı
    texts: new SlotPool(CAP.text, () => ({ x: 0, y: 0, str: '', col: 0, t: 0 })),
    corpses: new SlotPool(CAP.corpse, () => ({ spr: null, t: 0, kx: 0, ky: 0, x0: 0, y0: 0 })),
    casts: new SlotPool(12, () => ({ unitId: 0, ab: '', foe: false, x: 0, y: 0, mx: 0, my: 0, r: 0, l: 0, w: 0, t: 0, dur: 0, out: 0 })),   // hazırlık sınırı; out > 0: sönüyor
    cracks: new SlotPool(8, () => ({ x: 0, y: 0, r0: 0, r1: 0, r2: 0, n: 0, wave: 0, seed: 0, t: 0, dur: 0, k: 1, iz: null, kor: null })),   // yer darbesi: n dalga; k: üstüne yenisi binen iz soluklaşır
    dashes: new SlotPool(8, () => ({ spear: false, x: 0, y: 0, tx: 0, ty: 0, r: 0, w: 0, seed: 0, t: 0, dur: 0 })), // mızrak ya da yarma hattı
    marks: new SlotPool(8, () => ({ wall: false, x: 0, y: 0, r: 0, t: 0, dur: 0 })),                                // duvar kalkanları ya da borunun hedefi
    strikers: [],                                                                                                  // vuruş klibi darbeye kilitli birimler
  };
  const ev = scene.events, clear = () => { k.g.clear(); k.low.clear(); }, tick = (_, delta) => { paceStrikes(k, scene.time.now); dropUnnamed(scene); drawFx(scene, k, Math.min(0.05, delta / 1000)); };
  // Çizim karenin sonunda: birimlerin yeni yeri belli olduktan sonra. Kare içinde nişan çizenler (sancak, mevzi) aynı katmana yazar
  ev.on('preupdate', clear); ev.on('postupdate', tick);
  ev.once('shutdown', () => { ev.off('preupdate', clear); ev.off('postupdate', tick); scene._fxKit = null; });
  askCrack(scene);
  return k;
}

function clearFx(k) {
  for (const p of [k.arrows, k.slashes, k.sparks, k.rings, k.texts, k.casts, k.cracks, k.dashes, k.marks]) p.clear();
  for (const c of k.corpses.items) if (c.live) hideCorpse(k, c);
  for (const c of k.cracks.items) hideCrack(c);
  k.g.clear(); k.low.clear(); k.words.clear();
  k.strikers.length = 0;
}

function hideCorpse(k, c) {
  k.corpses.drop(c);
  c.spr.anims.stop();
  c.spr.setVisible(false).setActive(false);
}

// ---------------------------------------------------------------- vuruş klibi ↔ darbe

/**
 * Darbe olayı: saldıranın klibi vuruş karesine oturur, sonraki turu gerçek vuruş aralığında tamamlar.
 * (Klip 0,71 sn, vuruş aralığı 0,9 sn: kendi hâlinde dönen klipte can, kılıç arkadayken düşüyor, ok yay gerilmeden çıkıyordu.)
 */
function strike(scene, k, id, kind) {
  const u = scene.unitSprites.get(id);
  if (!u || u.kind !== kind) return;                 // kule ya da görünmeyen birim
  const now = scene.time.now, gap = now - u.atkAt, cd = (store.unitStats?.[kind]?.atkCd || 0.9) * 1000 / (store.timeScale || 1);
  u.atkAt = now;
  if (!u.atkGap) u.atkGap = cd * 1.05;                                                      // tik yuvarlaması aralığı biraz uzatır
  if (gap > cd * 0.6 && gap < cd * 1.6) u.atkGap += (gap - u.atkGap) * 0.25;               // olay paketle gelir, titrer: yumuşatılır
  if (!k.strikers.includes(u)) { k.strikers.push(u); u.atkOn = false; }
  if (u.animName !== 'attack' || !u.spr.visible) return;
  const a = u.spr.anims, n = a.currentAnim.frames.length, hit = hitFrame(u, n);
  let e = (a.currentFrame.index - 1 - hit) / n;
  e -= Math.round(e);                                // + klip önde, − geride (tur)
  if (Math.abs(e) > 0.25) { a.setCurrentFrame(a.currentAnim.frames[hit]); e = 0; }
  u.atkTs = Phaser.Math.Clamp((1 - e * 0.6) * a.currentAnim.duration / u.atkGap, 0.45, 2.2);
}
const hitFrame = (u, n) => store.manifest.units[u.uKey]?.anims?.attack?.hit ?? n >> 1;

/** scene.js her karede vuruş klibini hız 1'e döndürür; kare sonunda birimin kendi hızı yazılır */
function paceStrikes(k, now) {
  const l = k.strikers;
  for (let i = l.length - 1; i >= 0; i--) {
    const u = l[i];
    if (u.spr._rec !== u || now - u.atkAt > 2500) { l[i] = l[l.length - 1]; l.length--; u.atkGap = 0; continue; }
    const on = u.animName === 'attack' && u.spr.visible, a = u.spr.anims;
    if (on && !u.atkOn) {                            // yara ya da yürüyüşten vuruşa döndü: klip baştan değil, sıradaki darbeye yetişecek kareden
      const F = a.currentAnim.frames, n = F.length, p = hitFrame(u, n) / n - (u.atkAt + u.atkGap - now) / u.atkGap;
      a.setCurrentFrame(F[Math.floor((p - Math.floor(p)) * n) % n]);
      u.atkTs = Phaser.Math.Clamp(a.currentAnim.duration / u.atkGap, 0.45, 2.2);
    }
    u.atkOn = on;
    if (on && a.timeScale === 1) a.timeScale = u.atkTs;
  }
}

function drawFx(scene, k, dt) {
  const cam = scene.cameras.main, v = cam.worldView, g = k.g, x0 = v.x - 160, x1 = v.right + 160, y0 = v.y - 160, y1 = v.bottom + 160;
  const small = cam.zoom >= (IS_MOBILE ? 0.24 : 0.18);      // çok uzakta piksel altı kalan küçük efektler çizilmez

  drawAbilities(scene, k, dt, small);

  if (k.rings.count) for (let i = 0; i < CAP.ring; i++) {
    const s = k.rings.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) { k.rings.drop(s); continue; }
    if (s.t < 0 || s.x + s.r < x0 || s.x - s.r > x1 || s.y + s.r < y0 || s.y - s.r > y1) continue;
    const p = s.t / s.dur, w = s.wave ? s.r * 2 * (1 - (1 - p) * (1 - p)) : 28 + p * 96;
    g.lineStyle(s.wave ? 9 * (1 - p) + 2 : 3.6 * (1 - p), s.col, (1 - p) * (s.wave ? 0.75 : 0.88)).strokeEllipse(s.x, s.y, w, w * (s.wave ? GROUND : ISO_ELLIPSE));
  }

  if (k.arrows.count) for (let i = 0; i < CAP.arrow; i++) {
    const s = k.arrows.items[i];
    if (!s.live) continue;
    s.t += dt;
    const p = Math.min(1, s.t / s.dur), dx = s.x1 - s.x0, dy = s.y1 - s.y0;
    const x = s.x0 + dx * p, y = s.y0 + dy * p - Math.sin(p * Math.PI) * s.arc;
    if (small && x > x0 && x < x1 && y > y0 && y < y1) {
      if (s.kind === 2) {
        g.fillStyle(0x8f969e, 0.85).fillCircle(x, y, 11.2);
        g.fillStyle(0x3a3d42, 1).fillCircle(x, y, 9);
      } else {
        const q = Math.max(0, p - 0.08), px = s.x0 + dx * q, py = s.y0 + dy * q - Math.sin(q * Math.PI) * s.arc;
        const ang = Math.atan2(y - py, x - px), len = s.kind ? 32 : 27;
        g.lineStyle(2.5, s.kind ? 0xff7b24 : 0xfff4d4, 0.4).lineBetween(px, py, x - Math.cos(ang) * len, y - Math.sin(ang) * len);   // rüzgâr izi
        if (s.kind) g.fillStyle(0xff8a30, 0.5).glow(x, y, 34, 34);
        g.fillStyle(0xffffff, 1).sprite(s.kind ? 'fire' : 'arrow', x, y, ang, len);
      }
    }
    if (s.t >= s.dur) {
      k.arrows.drop(s);
      scene.spawnBurst(s.x1, s.y1, s.kind === 1 ? 0xff8c28 : s.kind === 2 ? 0xb8a484 : 0xffe4a0, s.kind === 2 ? 12 : 4);
    }
  }

  if (k.slashes.count) for (let i = 0; i < CAP.slash; i++) {
    const s = k.slashes.items[i];
    if (!s.live) continue;
    s.t += dt;
    const p = s.t / 0.22, a = 1 - p, r = 18 + p * 20;
    if (p >= 1) { k.slashes.drop(s); continue; }
    if (!small || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    if (s.wolf) {                                // üç pençe çizgisi
      const c = Math.cos(s.ang), n = Math.sin(s.ang);
      g.lineStyle(3.5 * a, 0xff453a, a * 0.92);
      for (let o = -10; o <= 10; o += 10) g.lineBetween(s.x - n * o - c * r, s.y + c * o - n * r, s.x - n * o + c * r, s.y + c * o + n * r);
    } else {                                     // uçları incelen hilal
      g.fillStyle(0xfff4d6, a * 0.92);
      let ax = 0, ay = 0, bx = 0, by = 0;
      for (let j = 0; j <= 9; j++) {
        const b = s.ang - 1 + j / 4.5, w = 2.3 * a * Math.sin(j / 9 * Math.PI) + 0.2, c = Math.cos(b), n = Math.sin(b);
        const cx = s.x + c * (r + w), cy = s.y + n * (r + w), ex = s.x + c * (r - w), ey = s.y + n * (r - w);
        if (j) { g.fillTriangle(ax, ay, cx, cy, ex, ey); g.fillTriangle(ax, ay, ex, ey, bx, by); }
        ax = cx; ay = cy; bx = ex; by = ey;
      }
    }
  }

  if (k.sparks.count) for (let i = 0; i < CAP.spark; i++) {
    const s = k.sparks.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) { k.sparks.drop(s); continue; }
    s.x += s.vx * dt; s.y += s.vy * dt; s.vy += FALL * dt;
    if (!small || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    const a = 1 - s.t / s.dur;
    g.fillStyle(s.col, a).fillCircle(s.x, s.y, s.r * a * 1.1);
  }

  if (k.corpses.count) for (let i = 0; i < CAP.corpse; i++) {
    const c = k.corpses.items[i];
    if (!c.live) continue;
    c.t += dt;
    if (c.t >= CORPSE_SEC) { hideCorpse(k, c); continue; }
    tickCorpse(c);
    if (c.t > CORPSE_SEC - CORPSE_FADE) c.spr.setAlpha((CORPSE_SEC - c.t) / CORPSE_FADE);
  }

  if (k.words.n || k.texts.count) {
    k.words.clear();
    for (let i = 0; i < CAP.text; i++) {
      const s = k.texts.items[i];
      if (!s.live) continue;
      s.t += dt;
      s.y -= 34 * dt;
      const p = s.t / 1.35;
      if (p >= 1) { k.texts.drop(s); continue; }
      if (s.x > x0 && s.x < x1 && s.y > y0 && s.y < y1) k.words.fillStyle(s.col, p > 0.55 ? 1 - (p - 0.55) / 0.45 : 1).text(s.str, s.x, s.y, 20);
    }
  }
}

// ---------------------------------------------------------------- komutan yetenekleri
// Yerdeki daire haritada basık elipstir: 1 m = MX yatay, MY dikey piksel. Bütün sınırlar sunucunun vurduğu alandır.
const MX = LX * WORLD_SCALE, MY = LY * WORLD_SCALE, GROUND = LY / LX;
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const DUST = 0xb59b74, SOOT = 0x140c08, INK = 0x070d14;
const abCfg = (id) => store.config?.heroAbilities?.commander?.[id];
const rnd = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (p) => 1 - (1 - p) * (1 - p);
function hostileTo(ownerId) {
  if (ownerId === store.myPlayerId) return false;
  const t = store.players?.[store.myPlayerId]?.teamId;
  return !t || store.players?.[ownerId]?.teamId !== t;
}
function shake(scene, ms, power) { scene.cameras.main.shake(ms, calm?.matches ? power / 3 : power); }

/** Hattın metre uzayındaki yönü (olaydaki fx, fy mantıksal birim vektördür) */
const dir = { x: 0, y: 0 };
function metreDir(fx, fy) {
  const x = (fx || 0) / LX, y = (fy || 0) / LY, l = Math.sqrt(x * x + y * y);
  dir.x = l ? x / l : 0; dir.y = l ? y / l : 1;
  return dir;
}

/** Düşman sınırının içe dönük dişi: (x, y) kenarda, (tx, ty) kenar boyunca yarım taban, (nx, ny) içeri */
const tooth = (g, x, y, tx, ty, nx, ny) => g.fillTriangle(x - tx, y - ty, x + tx, y + ty, x + nx, y + ny);

function drawCast(g, low, s, inv, small) {
  const col = s.foe ? COLORS.foe : COLORS.gold, p = clamp01(s.t / s.dur), a = (s.out ? 1 - s.out / 0.16 : 1) * Math.min(1, 0.4 + s.t / 0.12);
  const rx = s.r * MX, ry = s.r * MY;
  if (!s.l) {                                       // halka: dolgu merkezden sınıra ms boyunca dolar
    low.fillStyle(col, 0.1 * a).fillEllipse(s.x, s.y, rx * 2, ry * 2);
    low.fillStyle(col, 0.2 * a).fillEllipse(s.x, s.y, rx * 2 * p, ry * 2 * p);
    if (s.ab === 'doom' && small) {
      const R = abCfg('doom')?.radiiM;
      low.lineStyle(1.6 * inv, col, 0.5 * a);
      if (R) for (let i = 0; i < R.length - 1; i++) low.strokeEllipse(s.x, s.y, R[i] * MX * 2, R[i] * MY * 2);
    }
    g.lineStyle(5 * inv, INK, 0.35 * a).strokeEllipse(s.x, s.y, rx * 2, ry * 2);
    g.lineStyle(2.6 * inv, col, 0.95 * a).strokeEllipse(s.x, s.y, rx * 2, ry * 2);
    if (!s.foe) return;
    g.fillStyle(col, 0.85 * a);
    const n = small ? Math.round(12 + s.r * 2.4) : 12, d = Math.min(0.62, s.r * 0.13), half = Math.min(d * 0.55, Math.PI * s.r / n * 0.7);
    for (let i = 0; i < n; i++) {
      const b = i / n * Math.PI * 2, c = Math.cos(b), q = Math.sin(b);
      tooth(g, s.x + c * rx, s.y + q * ry, -q * half * MX, c * half * MY, -c * d * MX, -q * d * MY);
    }
    return;
  }
  // hat: her yana w metre, ucunda patlama halkası
  const h = s.w, ex = s.x + s.mx * s.l * MX, ey = s.y + s.my * s.l * MY, ox = -s.my * h * MX, oy = s.mx * h * MY;
  const px = s.x + (ex - s.x) * p, py = s.y + (ey - s.y) * p;
  low.fillStyle(col, 0.12 * a).fillTriangle(s.x + ox, s.y + oy, ex + ox, ey + oy, ex - ox, ey - oy).fillTriangle(s.x + ox, s.y + oy, ex - ox, ey - oy, s.x - ox, s.y - oy);
  low.fillStyle(col, 0.26 * a).fillTriangle(s.x + ox, s.y + oy, px + ox, py + oy, px - ox, py - oy).fillTriangle(s.x + ox, s.y + oy, px - ox, py - oy, s.x - ox, s.y - oy);
  g.lineStyle(2.2 * inv, col, 0.92 * a).lineBetween(s.x + ox, s.y + oy, ex + ox, ey + oy).lineBetween(s.x - ox, s.y - oy, ex - ox, ey - oy);
  if (rx) { low.fillStyle(col, 0.12 * a).fillEllipse(ex, ey, rx * 2, ry * 2); g.lineStyle(2.2 * inv, col, 0.85 * a).strokeEllipse(ex, ey, rx * 2, ry * 2); }
  if (!s.foe) return;
  g.fillStyle(col, 0.85 * a);
  const n = small ? Math.round(s.l) : 6, t = 0.16, d = h * 0.55;
  for (let i = 1; i < n; i++) {
    const cx = s.x + (ex - s.x) * i / n, cy = s.y + (ey - s.y) * i / n;
    for (let o = -1; o <= 1; o += 2) tooth(g, cx + ox * o, cy + oy * o, s.mx * t * MX, s.my * t * MY, s.my * d * o * MX, -s.mx * d * o * MY);
  }
}

const crackR = (s, i) => (i <= 0 ? s.r0 : i === 1 ? s.r1 : s.r2);

// Çatlak dokusu göz moduyla ortaktır (vfx_crack.webp: R derinlik, B yanık). İki kareye boyanır: 'iz' koyu yarık ve is, 'kor' yarığın dibi.
const CRACK = 'fx_crack', CRACK_PX = 512, HOT = 0.35, COOL = 2;      // HOT: parlak süre, COOL: korun söndüğü an (sn)
let crackAsked = false;
function askCrack(scene) {
  if (crackAsked) return;
  crackAsked = true;
  const img = new Image(), tm = scene.textures;
  img.onload = () => {
    const N = CRACK_PX, c = document.createElement('canvas'), q = c.getContext('2d', TUVAL);
    c.width = N * 2; c.height = N;
    q.drawImage(img, 0, 0, N, N);
    const D = q.getImageData(0, 0, N * 2, N), d = D.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N * 2 + x) * 4, e = i + N * 4, deep = d[i] / 255, burn = d[i + 2] / 255;
      const rim = clamp01((256 - Math.sqrt((x - 256) * (x - 256) + (y - 256) * (y - 256))) / 26);       // dış yarıçapı aşmaz
      const cut = clamp01((deep - 0.12) / 0.5), core = clamp01((deep - 0.4) / 0.5), soot = burn * 0.5;
      // Yarığın içi koyu, çevresi yanık toprak
      d[i] = 58 - 42 * cut; d[i + 1] = 40 - 30 * cut; d[i + 2] = 26 - 19 * cut; d[i + 3] = 255 * rim * (cut * 0.92 + soot * (1 - cut));
      d[e] = d[e + 1] = d[e + 2] = 255; d[e + 3] = 255 * rim * core;
    }
    q.putImageData(D, 0, 0);
    if (tm.exists(CRACK)) return;
    const t = tm.addCanvas(CRACK, c);
    t.add('iz', 0, 0, 0, N, N); t.add('kor', 0, N, 0, N, N);
  };
  img.src = 'assets/fp/vfx_crack.webp';                               // gelmezse yalnız dalga ve toz çizilir
}

function hideCrack(s) { if (s.iz) { s.iz.setVisible(false); s.kor.setVisible(false); } }

/** İki renk arası (0..1), bellek ayırmadan */
function mix(a, b, p) {
  const r = (a >> 16) + ((b >> 16) - (a >> 16)) * p, g = (a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * p, l = (a & 255) + ((b & 255) - (a & 255)) * p;
  return (r & 255) << 16 | (g & 255) << 8 | (l & 255);
}

/** Üst üste binen izlerde koyuluk birikmesin: üstüne her yeni darbe gelen iz belirgin soluklaşır */
function settleCracks(k, dt) {
  for (let i = 0; i < k.cracks.cap; i++) {
    const s = k.cracks.items[i];
    if (!s.live) continue;
    let to = 1;
    for (let j = 0; j < k.cracks.cap; j++) {
      const o = k.cracks.items[j];
      if (o === s || !o.live || o.t > s.t || (o.t === s.t && j < i)) continue;
      const R = (crackR(s, s.n - 1) + crackR(o, o.n - 1)) * 0.75, dx = (o.x - s.x) / MX, dy = (o.y - s.y) / MY;
      if (dx * dx + dy * dy < R * R) to *= 0.42;
    }
    s.k += (to - s.k) * Math.min(1, dt * 11);
  }
}

/** Yer darbesi: halka halka açılan dalga, içi korlu toprak yarığı, is ve toz. İlk 0,35 sn parlak, 2 sn'de soğur, sonra soluk iz. */
function drawCrack(scene, g, low, s, inv, small) {
  let open = 0;
  for (let i = 0; i < s.n; i++) {
    const t = s.t - i * DOOM_STEP;
    if (t < 0) break;
    const r = crackR(s, i), from = i ? crackR(s, i - 1) : 0;
    open = from + (r - from) * ease(clamp01(t / 0.17));
    if (s.wave <= i) {                                // dalganın ilk karesi: toz, kıvılcım, sarsıntı
      s.wave = i + 1;
      const n = small ? 5 + i * 3 : 0;
      for (let j = 0; j < n; j++) {
        const b = (j + rnd(s.seed, i * 9 + j)) / n * Math.PI * 2, m = r * 0.8;
        scene.spawnBurst(s.x + Math.cos(b) * m * MX, s.y + Math.sin(b) * m * MY - 6, j & 1 ? DUST : COLORS.ember, 4);
      }
      if (s.n > 1 && view && inView(s.x, s.y)) shake(scene, 170, 0.0042 - i * 0.0011);
    }
  }
  const last = crackR(s, s.n - 1), hot = clamp01(1 - s.t / COOL), end = 1 - clamp01((s.t - s.dur + 1.5) / 1.5);
  if (!s.iz && scene.textures.exists(CRACK)) {
    s.iz = scene.add.image(0, 0, CRACK, 'iz').setDepth(79);
    s.kor = scene.add.image(0, 0, CRACK, 'kor').setDepth(79.5).setBlendMode(Phaser.BlendModes.ADD);
  }
  if (s.iz) {
    const H = CRACK_PX / 2, h = H * (open >= last ? 1 : open / last * 0.82), kx = last * MX / H, ky = last * MY / H, fx = s.seed % 2 < 1, fy = s.seed % 4 < 2;
    // Yarık dalgayla birlikte açılır: dokunun yalnız dalganın vardığı kadarı görünür
    s.iz.setVisible(true).setPosition(s.x, s.y).setScale(kx, ky).setFlip(fx, fy).setCrop(H - h, H - h, h * 2, h * 2).setAlpha((0.62 + 0.34 * hot) * end * s.k);
    s.kor.setVisible(hot > 0);
    if (hot > 0) {
      const q = s.t < HOT ? 1 : Math.pow(hot / (1 - HOT / COOL), 1.4);
      s.kor.setPosition(s.x, s.y).setScale(kx, ky).setFlip(fx, fy).setCrop(H - h, H - h, h * 2, h * 2)
        .setTint(s.t < HOT ? mix(0xffe9b8, 0xff9a3a, s.t / HOT) : mix(0xc22a08, 0xff9a3a, q)).setAlpha(q * Math.sqrt(s.k));
    }
  }
  if (hot > 0 && small) low.fillStyle(COLORS.ember, 0.34 * hot * hot * s.k).glow(s.x, s.y, s.r0 * MX * 1.9, s.r0 * MY * 1.9);

  for (let i = 0; i < s.n; i++) {
    const t = s.t - i * DOOM_STEP;
    if (t < 0) break;
    const r = crackR(s, i), from = i ? crackR(s, i - 1) : 0;
    if (t < 0.45) {                                   // dalga cephesi: sınıra varır ve söner
      const m = from + (r - from) * ease(clamp01(t / 0.17)), q = 1 - t / 0.45;
      g.lineStyle((14 * q + 2) * inv, COLORS.ember, 0.5 * q * (0.25 + 0.75 * s.k)).strokeEllipse(s.x, s.y, m * MX * 2, m * MY * 2);
      g.lineStyle((5 * q + 1) * inv, i ? COLORS.gold : 0xfff1cf, 0.95 * q * (0.25 + 0.75 * s.k)).strokeEllipse(s.x, s.y, m * MX * 2, m * MY * 2);
    }
    if (small && t < 1.5) {                           // halkadan kalkan toz
      const q = t / 1.5, n = 14 + i * 6, size = (120 + r * 12) * (0.45 + 0.8 * ease(q));
      g.fillStyle(0xc9b28a, 0.62 * s.k * (1 - q) * Math.min(1, t / 0.08));
      for (let j = 0; j < n; j++) {
        const b = (j + rnd(s.seed, j + i * 31)) / n * Math.PI * 2, m = r * (0.7 + 0.25 * rnd(s.seed, j * 3 + i) + 0.1 * q), z = size * (0.7 + 0.6 * rnd(s.seed, j + 60));
        g.glow(s.x + Math.cos(b) * m * MX, s.y + Math.sin(b) * m * MY - 46 * q - z * 0.2, z, z * 0.8);
      }
    }
  }
  if (s.t < 0.3) g.fillStyle(0xffe2a8, 0.95 * (1 - s.t / 0.3)).glow(s.x, s.y - 8, s.r0 * MX * 2, s.r0 * MY * 2);
}

/** Yıldırım: iki uç arasında kırık çizgi; 50 ms'de bir biçim değiştirir */
function bolt(g, x0, y0, x1, y1, seed, w, c, a, amp) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.sqrt(dx * dx + dy * dy) || 1, n = 11;
  let x = x0, y = y0;
  g.lineStyle(w, c, a);
  for (let i = 1; i <= n; i++) {
    const o = i === n ? 0 : (rnd(seed, i) - 0.5) * 2 * amp, nx = x0 + dx * i / n - dy / l * o, ny = y0 + dy * i / n + dx / l * o;
    g.lineBetween(x, y, nx, ny);
    x = nx; y = ny;
  }
}

function drawDash(g, low, s, inv, small) {
  const dx = s.tx - s.x, dy = s.ty - s.y;
  if (!s.spear) {                                     // yarma: altın iz komutanla koşar, arkasında toz kalır
    const p = s.t / 0.5, l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l * s.w, ny = dx / l * s.w;
    if (p < 1.5) {
      const h = Math.min(1, p), b = clamp01(p - 0.45), a = Math.min(1, (1.5 - p) * 2), hx = s.x + dx * h, hy = s.y + dy * h, bx = s.x + dx * b, by = s.y + dy * b;
      const tx = dx / l * s.w * 1.1, ty = dy / l * s.w * 1.1;                  // uç: komutanın önündeki mızrak ağzı
      low.fillStyle(COLORS.gold, 0.24 * a).fillTriangle(bx + nx * 0.5, by + ny * 0.5, hx + nx, hy + ny, hx - nx, hy - ny).fillTriangle(bx + nx * 0.5, by + ny * 0.5, hx - nx, hy - ny, bx - nx * 0.5, by - ny * 0.5);
      g.fillStyle(0xfff1cf, 0.6 * a).fillTriangle(hx + nx, hy + ny, hx + tx, hy + ty, hx + tx * 0.45, hy + ty * 0.45).fillTriangle(hx - nx, hy - ny, hx + tx, hy + ty, hx + tx * 0.45, hy + ty * 0.45);
      low.lineStyle(3 * inv, COLORS.gold, 0.8 * a);
      for (let o = -1; o <= 1; o += 2) low.lineBetween(bx + nx * 0.5 * o, by + ny * 0.5 * o, hx + nx * o, hy + ny * o);
    }
    if (small) for (let i = 0; i < 9; i++) {
      const q = (s.t - i / 9 * 0.5) / 0.9;
      if (q <= 0 || q >= 1) continue;
      const o = (rnd(s.seed, i) - 0.5) * 1.3, z = 70 + 90 * q;
      g.fillStyle(DUST, 0.36 * (1 - q)).glow(s.x + dx * i / 9 + nx * o, s.y + dy * i / 9 + ny * o - 14 * q, z, z * 0.7);
    }
    return;
  }
  const a = 1 - clamp01((s.t - s.dur + 0.8) / 0.8), rx = s.r * MX, ry = s.r * MY;
  low.fillStyle(SOOT, 0.55 * a).glow(s.tx, s.ty, rx * 1.7, ry * 1.7);
  if (s.t < 0.4) {
    const q = 1 - s.t / 0.4, k = s.seed + Math.floor(s.t / 0.05), hx = s.x, hy = s.y - 62;
    bolt(g, hx, hy, s.tx, s.ty - 8, k, 13 * inv, COLORS.steel, 0.28 * q, 16);
    bolt(g, hx, hy, s.tx, s.ty - 8, k, 5 * inv, COLORS.bolt, 0.8 * q, 16);
    bolt(g, hx, hy, s.tx, s.ty - 8, k, 2 * inv, 0xffffff, q, 16);
    if (small) for (let i = 0; i < 6; i++) {          // patlamanın yere yayılan kolları
      const b = (i + rnd(k, i + 20)) / 6 * Math.PI * 2;
      bolt(g, s.tx, s.ty, s.tx + Math.cos(b) * rx, s.ty + Math.sin(b) * ry, k + i, 2.4 * inv, COLORS.bolt, 0.9 * q, 12);
    }
    g.fillStyle(0xffffff, 0.8 * q).glow(s.tx, s.ty - 10, rx * 1.7, ry * 1.7);
  }
  if (s.t < 0.5) {
    const q = 1 - s.t / 0.5, m = ease(clamp01(s.t / 0.16));
    g.lineStyle((8 * q + 1.5) * inv, COLORS.bolt, 0.9 * q).strokeEllipse(s.tx, s.ty, rx * 2 * m, ry * 2 * m);
  }
  if (!small) return;
  // saplı kalan mızrak: geldiği yöne yatık
  const l = Math.sqrt(dx * dx + dy * dy) || 1, bx = s.tx - dx / l * 34, by = s.ty - dy / l * 16 - 62;
  g.lineStyle(6, INK, 0.55 * a).lineBetween(s.tx + 1, s.ty + 1, bx + 1, by + 1);
  g.lineStyle(3.4, 0x9a7146, a).lineBetween(s.tx, s.ty, bx, by);
  if (s.t < 1.2) g.fillStyle(COLORS.bolt, 0.6 * (1 - s.t / 1.2)).glow(s.tx, s.ty - 16, 70, 60);
}

function drawMark(g, low, s, inv, small) {
  const p = s.t / s.dur, rx = s.r * WORLD_SCALE, ry = rx * GROUND;
  if (s.wall) {                                       // çelik mavisi halka, üstünde yerden kalkan kalkanlar
    const up = ease(clamp01(s.t / 0.16)), a = 1 - clamp01((p - 0.5) / 0.5);
    low.lineStyle(3.4 * inv, COLORS.steel, 0.9 * a).strokeEllipse(s.x, s.y, rx * 2 * up, ry * 2 * up);
    if (!small) return;
    for (let i = 0; i < 18; i++) {
      const b = i / 18 * Math.PI * 2, x = s.x + Math.cos(b) * rx * up, y = s.y + Math.sin(b) * ry * up, h = 58 * up, w = 24, m = y - h * 0.42;
      g.fillStyle(0x24405f, 0.8 * a).fillTriangle(x - w, y - h, x, y - h, x - w, m).fillTriangle(x, y - h, x, m, x - w, m).fillTriangle(x - w, m, x, m, x, y);
      g.fillStyle(COLORS.steel, 0.8 * a).fillTriangle(x + w, y - h, x, y - h, x + w, m).fillTriangle(x, y - h, x, m, x + w, m).fillTriangle(x + w, m, x, m, x, y);
      g.lineStyle(2.4, 0xe6f1ff, 0.9 * a).lineBetween(x - w, y - h, x + w, y - h).lineBetween(x + w, y - h, x + w, m).lineBetween(x + w, m, x, y).lineBetween(x, y, x - w, m).lineBetween(x - w, m, x - w, y - h);
    }
    return;
  }
  // borunun hedefi: daralan altın halka ve yere inen ok
  const a = 1 - clamp01((p - 0.6) / 0.4), k = 1 + 0.9 * (1 - ease(clamp01(s.t / 0.25))) + 0.05 * Math.sin(s.t * 12), y = s.y - 78 - 7 * Math.sin(s.t * 9), w = 15 * inv;
  low.lineStyle(5 * inv, INK, 0.4 * a).strokeEllipse(s.x, s.y, rx * 2 * k, ry * 2 * k);
  low.lineStyle(2.8 * inv, COLORS.gold, 0.95 * a).strokeEllipse(s.x, s.y, rx * 2 * k, ry * 2 * k);
  g.fillStyle(INK, 0.5 * a).fillTriangle(s.x - w - 3, y - w - 2, s.x + w + 3, y - w - 2, s.x, y + w * 0.7 + 4);
  g.fillStyle(COLORS.gold, 0.97 * a).fillTriangle(s.x - w, y - w, s.x + w, y - w, s.x, y + w * 0.7);
}

/** Dikili sancak oyuncunun özetinden okunur (heroes.commander.std): sonradan katılan da görür */
function drawStandards(g, low, now, inv, small, x0, x1, y0, y1) {
  for (const id in store.players) {
    const pl = store.players[id], st = pl.heroes?.commander?.std;
    if (!st || !(st.until > store.elapsed)) continue;
    const x = st.x * WORLD_SCALE, y = st.y * WORLD_SCALE, rx = st.r * MX, ry = st.r * MY;
    if (x + rx < x0 || x - rx > x1 || y + ry < y0 || y - 200 > y1) continue;
    const col = colorInt(pl.color || '#3b82f6'), left = st.until - store.elapsed, a = Math.min(1, 0.35 + left * 0.65), pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
    low.fillStyle(col, (0.1 + 0.03 * pulse) * a).fillEllipse(x, y, rx * 2, ry * 2);
    low.lineStyle(6 * inv, INK, 0.35 * a).strokeEllipse(x, y, rx * 2, ry * 2);
    low.lineStyle(3.4 * inv, col, 0.95 * a).strokeEllipse(x, y, rx * 2, ry * 2);
    if (hostileTo(id)) {
      low.fillStyle(COLORS.foe, 0.8 * a);
      for (let i = 0; i < 18; i++) { const b = i / 18 * Math.PI * 2, c = Math.cos(b), q = Math.sin(b); tooth(low, x + c * rx, y + q * ry, -q * 0.24 * MX, c * 0.24 * MY, -c * 0.42 * MX, -q * 0.42 * MY); }
    } else low.lineStyle(1.3 * inv, COLORS.gold, 0.55 * a).strokeEllipse(x, y, rx * 1.94, ry * 1.94);
    const s = Math.min(2.2, Math.max(1, inv * 0.8)), h = 118 * s, wave = small ? Math.sin(now * 0.0052) * 5 : 0;
    low.fillStyle(INK, 0.4 * a).fillEllipse(x, y + 2, 40 * s, 40 * s * GROUND);
    g.lineStyle(7 * s, INK, 0.6 * a).lineBetween(x + 1, y + 1, x + 1, y - h);
    g.lineStyle(4 * s, 0xc79a55, a).lineBetween(x, y, x, y - h);
    flag(g, x + 2 * s, y - h + 4 * s, 58 * s, 40 * s, wave, col, 2 * s, 0xf2d68a);
    g.fillStyle(0xfff0be, a).fillTriangle(x, y - h - 16 * s, x - 6 * s, y - h + 2, x + 6 * s, y - h + 2);
  }
}

function drawAbilities(scene, k, dt, small) {
  const v = scene.cameras.main.worldView, g = k.g, inv = Math.max(1, Math.min(4, 0.8 / scene.cameras.main.zoom));
  const x0 = v.x - 80, x1 = v.right + 80, y0 = v.y - 80, y1 = v.bottom + 80;
  if (k.cracks.count) settleCracks(k, dt);
  if (k.cracks.count) for (let i = 0; i < k.cracks.cap; i++) {
    const s = k.cracks.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) { k.cracks.drop(s); hideCrack(s); continue; }
    const r = crackR(s, s.n - 1);
    if (s.x + r * MX < x0 || s.x - r * MX > x1 || s.y + r * MY < y0 || s.y - r * MY > y1) { hideCrack(s); continue; }
    view = v;
    drawCrack(scene, g, k.low, s, inv, small);
  }
  if (store.mode === 'playing') drawStandards(g, k.low, scene.time.now, inv, small, x0, x1, y0, y1);
  if (k.casts.count) for (let i = 0; i < k.casts.cap; i++) {
    const s = k.casts.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.out || s.t > s.dur + 0.25) s.out += dt;          // vuruş olayı gecikirse sınır kısa süre dolu bekler
    if (s.out >= 0.16) { k.casts.drop(s); continue; }
    if (!s.l) {                                            // ulti frenlerken komutan biraz kayar: sınır onunla gelir
      const u = scene.unitSprites.get(s.unitId), q = Math.min(1, dt * 9);
      if (u && !s.out) { s.x += (u.targetX - s.x) * q; s.y += (u.targetY - s.y) * q; }
    }
    const m = (s.l + s.r) * MX;
    if (s.x + m > x0 && s.x - m < x1 && s.y + m > y0 && s.y - m < y1) drawCast(g, k.low, s, inv, small);
  }
  if (k.dashes.count) for (let i = 0; i < k.dashes.cap; i++) {
    const s = k.dashes.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) k.dashes.drop(s); else drawDash(g, k.low, s, inv, small);
  }
  if (k.marks.count) for (let i = 0; i < k.marks.cap; i++) {
    const s = k.marks.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) k.marks.drop(s); else drawMark(g, k.low, s, inv, small);
  }
}

/** Vuruş geldi ya da kesildi: birimin sınırı söner */
function endCast(k, unitId, ab) {
  if (k.casts.count) for (let i = 0; i < k.casts.cap; i++) { const s = k.casts.items[i]; if (s.live && !s.out && s.unitId === unitId && s.ab === ab) s.out = 0.001; }
}

function crackAt(k, x, y, n, r0, r1, r2, dur) {
  const s = k.cracks.take();
  s.x = x; s.y = y; s.n = n; s.r0 = r0; s.r1 = r1; s.r2 = r2; s.wave = 0; s.seed = (x * 0.13 + y * 0.37) % 97; s.t = 0; s.dur = dur; s.k = 1;
}

function markAt(k, wall, x, y, r, dur) {
  const s = k.marks.take();
  s.wall = wall; s.x = x; s.y = y; s.r = r; s.t = 0; s.dur = dur;
}

function dashAt(k, spear, x, y, tx, ty, r, w, dur) {
  const s = k.dashes.take();
  s.spear = spear; s.x = x; s.y = y; s.tx = tx; s.ty = ty; s.r = r; s.w = w; s.seed = (x * 0.17 + ty * 0.31) % 89; s.t = 0; s.dur = dur;
}

const SHOUT = { warcry: 'Aslan Narası!', shieldwall: 'Kalkan Duvarı!', quake: 'Yer Sarsan Darbe!', rally: 'Hücum!', breach: 'Yarma!', spear: 'Gök Mızrağı!', banner: 'Sancak Dikildi!', doom: 'Kıyamet Darbesi!' };

/** Yetenek olayları. Bizden değilse false döner */
function abilityEvent(scene, k, ev) {
  const ab = ev.type;
  if (ab === 'castEnd') {
    endCast(k, ev.unitId, ev.ab);
    const u = scene.unitSprites.get(ev.unitId);
    if (u && ev.why === 'stun' && inView(u.curX, u.curY)) scene._spawnFloatText(u.curX, u.curY - 84, 'Kesildi!', '#cbd5e1');
    return true;
  }
  if (ab !== 'cast' && !SHOUT[ab]) return false;
  const x = ev.x * WORLD_SCALE, y = ev.y * WORLD_SCALE, foe = hostileTo(ev.ownerId);
  if (ab === 'cast') {
    const c = abCfg(ev.ab), s = k.casts.take(), d = metreDir(ev.fx, ev.fy);
    endCast(k, ev.unitId, ev.ab);
    s.unitId = ev.unitId; s.ab = ev.ab; s.foe = foe; s.x = x; s.y = y; s.mx = d.x; s.my = d.y;
    s.r = ev.rm || 0; s.l = ev.lm || 0; s.w = c?.widthM || 0.9; s.t = 0; s.dur = Math.max(0.05, (ev.ms || 0) / 1000); s.out = 0;
    if (ev.ab === 'doom') {
      if (foe) store.onFoeUlt?.(ev);
      if (inView(x, y)) {
        scene._spawnFloatText(x, y - 96, SHOUT.doom, foe ? '#ff8a72' : '#fde68a');
        scene._playSfxThrottled('doomCharge', 900);
      }
    }
    return true;
  }
  endCast(k, ev.unitId, ab);
  if (!inView(x, y) && !(ab === 'spear' && inView(ev.tx * WORLD_SCALE, ev.ty * WORLD_SCALE))) return true;
  if (ab !== 'doom') scene._spawnFloatText(x, y - 84, SHOUT[ab], foe ? '#ffb4a2' : '#fde68a');      // ultinin adı hazırlıkta çıktı
  switch (ab) {
    case 'warcry':                                    // art arda iki altın ses dalgası
      scene._spawnWave(x, y, ev.r * WORLD_SCALE, 0.7, COLORS.gold);
      scene._spawnWave(x, y, ev.r * WORLD_SCALE * 0.86, 0.7, 0xfff1cf, 0.14);
      scene.spawnBurst(x, y - 40, COLORS.gold, 12);
      scene._playSfxThrottled('warcry', 600);
      break;
    case 'shieldwall':
      markAt(k, true, x, y, ev.r, 1.1);
      scene.spawnBurst(x, y - 20, COLORS.steel, 12);
      scene._playSfxThrottled('shield', 400);
      break;
    case 'quake':
      crackAt(k, x, y, 1, ev.r / LX, 0, 0, 3);
      scene.spawnBurst(x, y - 8, COLORS.ember, 14);
      scene.spawnBurst(x, y - 8, DUST, 14);
      shake(scene, 110, 0.002);
      scene._playSfxThrottled('crumble', 400);
      break;
    case 'rally':
      scene._spawnWave(x, y, ev.r * WORLD_SCALE, 0.7, COLORS.gold);
      if (Number.isFinite(ev.tx)) markAt(k, false, ev.tx * WORLD_SCALE, ev.ty * WORLD_SCALE, 14, 1.8);
      scene._playSfxThrottled('horn', 400);
      break;
    case 'breach': {
      const c = abCfg('breach'), d = metreDir(ev.fx, ev.fy), l = c?.rangeM || 13, rec = scene.unitSprites.get(ev.unitId);
      dashAt(k, false, x, y, x + d.x * l * MX, y + d.y * l * MY, 0, (c?.width || 22) * WORLD_SCALE, 1.5);
      scene.spawnBurst(x, y - 8, DUST, 14);
      if (rec) rec.dustUntil = scene.time.now + 550;
      scene._playSfxThrottled('attack', 350);
      break;
    }
    case 'spear': {
      const tx = ev.tx * WORLD_SCALE, ty = ev.ty * WORLD_SCALE;
      dashAt(k, true, x, y, tx, ty, ev.rm || 2.6, 0, 2.6);
      scene.spawnBurst(tx, ty - 10, COLORS.bolt, 14);
      scene.spawnBurst(tx, ty - 6, DUST, 8);
      shake(scene, 80, 0.0014);
      scene._playSfxThrottled('spear', 200);
      break;
    }
    case 'banner':
      scene._spawnWave(x, y, (ev.rm || 5) * MX, 0.55, colorInt(store.players?.[ev.ownerId]?.color || '#fcd34d'));
      scene.spawnBurst(x, y - 6, DUST, 14);
      scene.spawnBurst(x, y - 30, COLORS.gold, 8);
      scene._playSfxThrottled('banner', 400);
      break;
    case 'doom':
      crackAt(k, x, y, 3, ev.rm?.[0] || 3.5, ev.rm?.[1] || 7, ev.rm?.[2] || 10, 5);
      scene.spawnBurst(x, y - 14, 0xfff1cf, 18);
      scene.spawnBurst(x, y - 8, COLORS.ember, 18);
      scene._playSfxThrottled('doom', 400);
      break;
  }
  return true;
}

/** Kırlangıç kuyruklu flama: gölge, kumaş, kenar. (x, y) direğe bağlı üst köşe */
function flag(g, x, y, w, h, wave, color, line, edge) {
  const ax = x + w, ay = y + h * 0.226 + wave * 0.7, bx = x + w * 0.75, by = y + h * 0.548 + wave * 0.5, cy = y + h * 0.87 + wave;
  for (let pass = 0; pass < 2; pass++) {
    const o = pass ? 0 : 1.5, u = pass ? 0 : 1.7;
    if (pass) g.fillStyle(color, 0.94); else g.fillStyle(0x070d14, 0.45);
    g.fillTriangle(x + o, y + u, ax + o, ay + u, bx + o, by + u);
    g.fillTriangle(x + o, y + u, bx + o, by + u, ax + o, cy + u);
    g.fillTriangle(x + o, y + u, ax + o, cy + u, x + o, y + h + u);
  }
  g.lineStyle(line, edge, 0.93).beginPath();
  g.moveTo(x, y); g.lineTo(ax, ay); g.lineTo(bx, by); g.lineTo(ax, cy); g.lineTo(x, y + h);
  g.closePath(); g.strokePath();
}

/** Ölen birimin yerine düşen beden */
/** Bu pakette silinen birimin son hâli (units.js → _gone); listeden çıkar */
function lastPose(scene, id) {
  const gone = scene._gone;
  for (let i = 0; gone && i < gone.length; i++) {
    const u = gone[i];
    if (u.id !== id) continue;
    gone[i] = gone[gone.length - 1]; gone.length--;
    return u;
  }
  return null;
}

/** Ölüm olayı gelmeden silinenler (elenen oyuncunun ordusu) bir anda yok olmaz, oldukları yere düşer */
const NAMELESS = { id: 0, kind: '', o: '', kx: 0, ky: 0 };
function dropUnnamed(scene) {
  const gone = scene._gone;
  if (!gone || !gone.length) return;
  if (scene._goneOld) { gone.length = 0; return; }
  view = scene.cameras.main.worldView;
  while (gone.length) {
    const u = gone[gone.length - 1];
    if (!u.spr || !inView(u.curX, u.curY)) { gone.length--; continue; }
    NAMELESS.id = u.id; NAMELESS.kind = u.kind; NAMELESS.o = u.ownerId;
    dropCorpse(scene, NAMELESS, u.curX, u.curY);
    if (gone[gone.length - 1] === u) gone.length--;          // görseli yok: beden de yok
  }
}

function dropCorpse(scene, ev, wx, wy) {
  const key = scene._resolveUnitKey(ev.kind, ev.o), um = store.manifest?.units?.[key], tex = 'u_' + key;
  if (!um || !scene.textures.exists(tex)) return;
  const u = lastPose(scene, ev.id);
  if (u) { wx = u.curX; wy = u.curY; }
  const c = kit(scene).corpses.take(), frame = UnitArt.firstFrame(key), anim = UnitArt.key(key, 'death', u ? u.face : 'front');
  if (!c.spr) c.spr = scene.add.sprite(wx, wy, tex, frame);
  const sp = c.spr;
  sp.anims.stop();
  sp.setTexture(tex, frame).setPosition(wx, wy).setOrigin(um.ax / um.fw, um.ay / um.fh).setScale((u ? u.baseSc : (KIND_SCALE[ev.kind] || 1) / (um.k || 1.8)) * (scene._unitLodK || 1))
    .setAlpha(1).setVisible(true).setActive(true).setDepth(990 + (wy / TH2) * 10);
  sp._ox = undefined;                    // havuzdaki görsel: orijin yeni türün
  UnitArt.flip(sp, u ? u.flip : false);
  if (scene.hasTeamShader) scene._applyFx(sp, ev.o, u ? u.fxCode : ev.o === 'wild' ? FX_WILD : (ev.kind === 'paladin' ? FX_HEAVY : FX_UNIT) + 0.5);
  if (anim) { sp.anims.timeScale = 1; sp.play(anim); sp.anims.repeatCounter = 0; }
  c.t = 0; c.x0 = wx; c.y0 = wy;
  knockCorpse(c, ev);
}

export default {
  /** Efekt takımı ve çatlak dokusu ilk yetenekte değil maça girerken kurulur (heroBar.js) */
  _warmAbilityFx() { kit(this); },

  handleCombatEvents(events) {
    if (this._fpAsleep) { this._fpNotify(events); return; }
    const cam = this.cameras.main, k = kit(this);
    view = cam.worldView;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'proj') {
        const x0 = ev.x0 * WORLD_SCALE, y0 = ev.y0 * WORLD_SCALE - 34;
        const x1 = ev.x1 * WORLD_SCALE, y1 = ev.y1 * WORLD_SCALE - 22;
        const dist = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)), rock = ev.kind === 'rock', s = k.arrows.take();
        s.kind = rock ? 2 : ev.kind === 'fire' ? 1 : 0;
        s.x0 = x0; s.y0 = y0; s.x1 = x1; s.y1 = y1; s.t = 0;
        s.dur = Phaser.Math.Clamp(dist / (rock ? 950 : 1850), 0.18, 0.52);
        s.arc = Math.min(rock ? 220 : 135, dist * (rock ? 0.34 : 0.20));
        if (!rock) battleSound('arrow', Math.max(near(x0, y0), near(x1, y1) * 0.8));
        if (ev.a) strike(this, k, ev.a, 'archer');
      } else if (ev.type === 'melee') {
        const x0 = ev.x0 * WORLD_SCALE, y0 = ev.y0 * WORLD_SCALE - 24;
        const x1 = ev.x1 * WORLD_SCALE, y1 = ev.y1 * WORLD_SCALE - 24;
        const isWolf = ev.kind === 'wolf' || ev.kind === 'wolf_alpha', s = k.slashes.take();
        s.x = (x0 + x1) * 0.5; s.y = (y0 + y1) * 0.5; s.ang = Math.atan2(y1 - y0, x1 - x0); s.wolf = isWolf; s.t = 0;
        strike(this, k, ev.a, ev.kind);
        if (inView(x1, y1)) {
          this.spawnBurst(x1, y1, isWolf ? 0xd93838 : 0xffe4a0, isWolf ? 5 : 4);
          if (isWolf) this._playSfxThrottled('wolfBite', 180);
          else battleSound('melee', near(x1, y1));
          if (ev.hv) { this.spawnBurst(x1, y1, 0xffffff, 5); heavyHit(this, ev); }
        }
      } else if (ev.type === 'death') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 18, ev.cause === 'winter' ? 0x84cc16 : 0x9c1212, 10);
          dropCorpse(this, ev, wx, wy);
        }
      } else if (ev.type === 'winterPoison') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 20, ev.severe ? 0x84cc16 : 0x38bdf8, 5);
          if (ev.ownerId === store.myPlayerId) {
            this._spawnFloatText(wx, wy - 56, ev.severe ? 'Açlık & Zehir!' : 'Donma!', ev.severe ? '#bef264' : '#7dd3fc');
          }
        }
      } else if (ev.type === 'spawn') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          if (inView(wx, wy)) {
            this.spawnBurst(wx, wy - 10, 0xf2cf78, 7);
            this._spawnFloatText(wx, wy - 54, `+1 ${UNIT_LABELS[ev.kind] || 'Asker'}`, '#a7f3d0');
            this._playSfxThrottled('spawn', 400);
          }
        }
      } else if (ev.type === 'heroSpawn' || ev.type === 'heroDown') {
        if (ev.ownerId === store.myPlayerId) {
          const name = UNIT_LABELS[ev.kind] || 'Kahraman';
          if (ev.type === 'heroDown') store.onHeroDown?.(name, ev.respawnIn || 0);
          else {
            const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
            if (inView(wx, wy)) {
              this.spawnBurst(wx, wy - 14, 0xfcd34d, 14);
              this._spawnFloatText(wx, wy - 70, name, '#fde68a');
            }
            this._playSfxThrottled('spawn', 400);
          }
        }
      } else if (ev.type === 'bounty') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          const lbl = ev.alpha ? `Alfa Avı! +${ev.gold}A · +${ev.food}Y` : `+${ev.gold}A · +${ev.food}Y`;
          this._spawnFloatText(wx, wy - 64, lbl, ev.alpha ? '#fcd34d' : '#fde68a');
          this.spawnBurst(wx, wy - 20, ev.alpha ? 0xf97316 : 0xf5d068, ev.alpha ? 16 : 10);
          sfx.coin?.();
        }
      } else if (ev.type === 'howl') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnRipple(wx, wy, ev.alpha ? 0xef4444 : 0xf97316);
          this._spawnFloatText(wx, wy - 62, ev.alpha ? 'Alfa Uluması!' : 'Kurt Saldırısı!', '#fdba74');
          this._playSfxThrottled(ev.alpha ? 'wolfPackHowl' : 'wolfHowl', 2400);
        }
      } else if (ev.type === 'trapSnap') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        const mine = ev.ownerId === store.myPlayerId;
        if (mine) {
          const rec = this.trapSprites.get(ev.trapId);
          if (rec) { this._kapanKapat(rec); rec.img.setAlpha(1); }
        }
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 10, 0xcbd5e1, 9);
          this.spawnBurst(wx, wy - 14, 0xb91c1c, 7);
          this.spawnRipple(wx, wy, 0xd8b47c);
          this._spawnFloatText(wx, wy - 52, ev.alpha ? 'Alfa Kapanda!' : 'Kapan!', '#fca5a5');
          this._playSfxThrottled('wolfBite', 120);
          if (mine) this.cameras.main.shake(90, 0.0016);
        }
      } else if (ev.type === 'wolfRaid') {
        const tx = ev.x * WORLD_SCALE, ty = ev.y * WORLD_SCALE;
        const dx = ev.denWx * WORLD_SCALE, dy = ev.denWy * WORLD_SCALE;
        this.raidAlerts.push({ x: tx, y: ty, t: 0, dur: 5.5 });
        this.raidAlerts.push({ x: dx, y: dy, t: 0, dur: 4.0 });
        if (ev.targetPlayerId === store.myPlayerId) {
          this._playSfxThrottled('wolfPackHowl', 3000);
          store.onWolfRaid?.(ev);
        } else if (inView(dx, dy) || inView(tx, ty)) {
          this._playSfxThrottled('wolfPackHowl', 3500);
        }
      } else if (ev.type === 'denDestroyed') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        this.spawnBurst(wx, wy - 28, 0x9ca3af, 20);
        this.spawnBurst(wx, wy - 22, 0xf5d068, 12);
        this.spawnRipple(wx, wy, 0xf2cf78);
        if (inView(wx, wy)) {
          this.cameras.main.shake(160, 0.0032);
          sfx.denCollapse?.();
        }
        if (ev.ownerId === store.myPlayerId) {
          this._spawnFloatText(wx, wy - 76, `Kurt İni Yıkıldı! +${ev.gold}A · +${ev.food}Y`, '#fde68a');
          if (!inView(wx, wy)) sfx.denCollapse?.();
        }
      } else if (ev.type === 'charge') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnRipple(wx, wy, 0xfde047);
          this.spawnBurst(wx, wy - 18, 0xfef08a, 10);
          this._playSfxThrottled('warcry', 5000);
        }
      } else if (ev.type === 'structDestroyed') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 26, 0xd8b47c, 16);
          this.cameras.main.shake(120, 0.0025);
          this._playSfxThrottled('crumble', 350);
        }
        store.onStructFall?.(ev);
      } else if (ev.type === 'arrowBlock') {
        this.spawnBurst(ev.x * WORLD_SCALE, ev.y * WORLD_SCALE - 24, 0xffe4a0, 3);
      } else if (abilityEvent(this, k, ev)) {
        continue;
      } else if (ev.type === 'underAttack') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          this.raidAlerts.push({ x: wx, y: wy, t: 0, dur: 4.5 });
          // Oyuncu zaten oraya bakıyorsa haber sessiz verilir
          const seen = cam.zoom >= 0.14 && wx > view.x && wx < view.right && wy > view.y && wy < view.bottom;
          store.onUnderAttack?.(ev, !seen);
        } else store.onUnderAttack?.(ev);
      } else if (ev.type === 'zoneChanged') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (ev.ownerId === store.myPlayerId && inView(wx, wy)) {
          this._spawnWave(wx, wy, 420, 0.9);
          this.spawnBurst(wx, wy - 20, 0xf5d068, 22);
          this._spawnFloatText(wx, wy - 90, ev.dbl ? 'Bölge fethedildi! Çift puan' : 'Bölge fethedildi!', '#fde68a');
        }
        store.onZoneChanged?.(ev);
      } else if (ev.type === 'finale') {
        store.onFinale?.(ev);
      } else if (ev.type === 'upgradeDone') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 26, 0xf2cf78, 14);
          this.spawnRipple(wx, wy, 0xf5d482);
        }
        if (ev.ownerId === store.myPlayerId) {
          const lbl = ev.toLv ? `Sv.${ev.toLv} Hazır!` : 'Yükseltildi!';
          this._spawnFloatText(wx, wy - 76, lbl, '#fde68a');
          (sfx.upgrade || sfx.build)?.();
        }
      } else if (
        ev.type === 'allianceProposed' ||
        ev.type === 'allianceFormed' ||
        ev.type === 'allianceBroken' ||
        ev.type === 'allianceRejected'
      ) {
        this.redrawBorders(true);
        this._syncSlotLabels();
        store.onDiplomacyEvent?.(ev);
      }
    }
  },

  _spawnFloatText(wx, wy, text, color = '#ffefc2') {
    const s = kit(this).texts.take();
    s.x = wx; s.y = wy; s.str = text; s.col = colorInt(color); s.t = 0;
  },

  /** Yerde açılan dalga; late: kaç sn sonra başlasın */
  _spawnWave(wx, wy, r, dur, color = 0xfcd34d, late = 0) {
    const s = kit(this).rings.take();
    s.x = wx; s.y = wy; s.r = r; s.col = color; s.wave = true; s.t = -late; s.dur = dur;
  },

  /** Uçuşan geçici efektleri at: dönüşte eski savaşın kalıntısı oynamasın */
  _clearTransientFx() {
    if (this._fxKit) clearFx(this._fxKit);
    this.raidAlerts.length = this.ghostSlots.length = this.ghostArcs.length = 0;
    this.focusTargetFx = null;
  },

  _clearDynamicSprites() {
    for (const o of this.structObjs) o.destroy();
    this.structObjs = [];
    this._cevreTemizle();
    this._cellObjs = new Map();
    this._structRec = new Map();
    this._structQ = null;
    for (const o of this._falling || []) { this.tweens.killTweensOf(o); o.destroy(); }
    this._falling?.clear();
    for (const b of this.structBadges) b.destroy();
    this.structBadges = [];
    for (const w of this.structWorkers) w.destroy();
    this.structWorkers = [];
    this._clearGhost();
    for (const u of this.unitSprites.values()) {
      this._freeUnitSprites(u);
    }
    this.unitSprites.clear();
    for (const d of this.wolfDenSprites.values()) this._denSil(d);
    this.wolfDenSprites.clear();
    for (const t of this.trapSprites.values()) t.img.destroy();
    this.trapSprites.clear();
    this.raidAlerts = [];
    if (this._fxKit) clearFx(this._fxKit);
    this.ghostSlots = [];
    this.ghostArcs = [];
    this.focusTargetFx = null;
    this.formAim = null;
    for (const am of this.armyMarkers || []) am.cont.setVisible(false);
    for (const ub of this.upgradeBadges || []) ub.cont.setVisible(false);
    this._armyMarkerHits = [];
    this.torchGlows = [];
    this.allOcc.clear();
    this.ownOcc.clear();
    this.ownHits = [];
    this.allHits = [];
    this._lastStructSig = '';
    this._cancelSelBox();
  },

  spawnRipple(wx, wy, color = 0xf0c563) {
    const s = kit(this).rings.take();
    s.x = wx; s.y = wy; s.r = 62; s.col = color; s.wave = false; s.t = 0; s.dur = 0.48;
  },

  spawnBurst(wx, wy, color = 0xd8b47c, count = 8) {
    // Ekran dışındaki kıvılcımlar hiç üretilmez; mobilde ve kalabalık savaşta parçacık sayısı sınırlı
    const v = this.cameras.main.worldView;
    if (wx < v.x - 200 || wx > v.right + 200 || wy < v.y - 200 || wy > v.bottom + 200) return;
    const pool = kit(this).sparks;
    if (IS_MOBILE) count = Math.ceil(count / 2);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 35 + Math.random() * 85;
      const s = pool.take();
      s.x = wx; s.y = wy; s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp - 40; s.col = color; s.t = 0; s.dur = 0.35 + Math.random() * 0.2; s.r = 3 + Math.random() * 3;
    }
  },

  spawnFormationPreview(wx, wy, fx, fy, { tight = false, dur = 0.90 } = {}) {
    const selList = this._getSelectedUnitSprites();
    if (!selList.length) return;
    const slots = computeTacticalSlots(selList, wx, wy, fx, fy, { tight, scale: WORLD_SCALE });
    this.ghostSlots = slots.map((s) => ({
      wx: s.wx, wy: s.wy, kind: s.kind, role: s.role, fx: s.fx, fy: s.fy, t: 0, dur,
    }));
    if (slots.arcInfo) {
      this.ghostArcs.push({ ...slots.arcInfo, t: 0, dur });
    }
  },

  /** Nişan alınan komutan yeteneğinin önizlemesi (heroBar.js → drawAim) */
  _drawAbilityAim() { store.drawAbilityAim?.(this, kit(this).g); },

  /** Yönlü izometrik mevzi elipsi + bakış açısını gösteren V-oku (chevron) */
  _drawDirectionalSlot(g, gs, a, sc = 1.0) {
    g = kit(this).g;
    const roleCol = gs.role === 'command' ? 0xfff0b0 : gs.role === 'back' ? 0x9ec5e8 : gs.role === 'flank' ? 0xe89b48 : 0xe5c168;
    const isBig = gs.kind === 'knight' || gs.kind === 'paladin' || HERO_KINDS.has(gs.kind);
    const rw = (HERO_KINDS.has(gs.kind) ? 46 : isBig ? 36 : 28) * sc;
    const rh = rw * ISO_ELLIPSE;
    g.fillStyle(roleCol, a * 0.13).fillEllipse(gs.wx, gs.wy, rw, rh);
    g.lineStyle(2.4, 0x070d14, a * 0.45).strokeEllipse(gs.wx, gs.wy + 1, rw + 1, rh + 1);
    g.lineStyle(1.6, roleCol, a * 0.78).strokeEllipse(gs.wx, gs.wy, rw, rh);

    const fx = gs.fx || 0, fy = gs.fy || 1;
    const rx = -fy, ry = fx;
    const chL = (isBig ? 10.5 : 8.6) * sc;
    const chW = (isBig ? 9.0 : 7.4) * sc;
    const tipX = gs.wx + fx * chL;
    const tipY = gs.wy + fy * chL * ISO_ELLIPSE;
    const lX = gs.wx + (-fx * chL * 0.46 - rx * chW);
    const lY = gs.wy + (-fy * chL * 0.46 - ry * chW) * ISO_ELLIPSE;
    const rX = gs.wx + (-fx * chL * 0.46 + rx * chW);
    const rY = gs.wy + (-fy * chL * 0.46 + ry * chW) * ISO_ELLIPSE;

    g.lineStyle(3.2, 0x070d14, a * 0.56);
    g.beginPath(); g.moveTo(lX, lY + 1); g.lineTo(tipX, tipY + 1); g.lineTo(rX, rY + 1); g.strokePath();
    g.lineStyle(2.0, roleCol, a * 0.96);
    g.beginPath(); g.moveTo(lX, lY); g.lineTo(tipX, tipY); g.lineTo(rX, rY); g.strokePath();
  },

  /** Ön hattın önünde fırçalanmış altın cephe yayı ve merkez hücum oku */
  _drawFrontArc(g, arc, a) {
    const { cx, cy, fx, fy, frontDep, halfW } = arc, rightX = -fy, rightY = fx;
    g = kit(this).g;
    for (let pass = 0; pass < 2; pass++) {              // koyu gölge, sonra altın çizgi
      if (pass) g.lineStyle(2.1, 0xe5c168, a * 0.92); else g.lineStyle(3.8, 0x070d14, a * 0.48);
      g.beginPath();
      for (let s = 0; s <= 12; s++) {
        const t = -1 + s / 6, lat = t * halfW, dep = frontDep + (1 - t * t) * 18;
        const x = cx + rightX * lat + fx * dep, y = cy + (rightY * lat + fy * dep) * FORM_ISO_Y + (pass ? 0 : 1.5);
        if (s) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.strokePath();
    }
    const mx = cx + fx * (frontDep + 18), my = cy + fy * (frontDep + 18) * FORM_ISO_Y;
    const tipX = mx + fx * 12, tipY = my + fy * 12 * ISO_ELLIPSE;
    const w1X = mx + (-fx * 4 - rightX * 8.5), w1Y = my + (-fy * 4 - rightY * 8.5) * ISO_ELLIPSE;
    const w2X = mx + (-fx * 4 + rightX * 8.5), w2Y = my + (-fy * 4 + rightY * 8.5) * ISO_ELLIPSE;
    g.lineStyle(2.2, 0xfff0c2, a * 0.96);
    g.beginPath(); g.moveTo(w1X, w1Y); g.lineTo(tipX, tipY); g.lineTo(w2X, w2Y); g.strokePath();
  },

  /** Kraliyet Toplanma Meydanı Sancağı (Rally Pennant) — izometrik taban + dalgalanan hanedan flaması */
  _drawRallyPennant(g, time, camZoom) {
    const me = store.players?.[store.myPlayerId];
    if (!me || !Number.isFinite(me.rallyWx) || !Number.isFinite(me.rallyWy) || (me.rallyWx === 0 && me.rallyWy === 0)) return;
    const rx = me.rallyWx * WORLD_SCALE;
    const ry = me.rallyWy * WORLD_SCALE;
    const fx = Number.isFinite(me.rallyFx) ? me.rallyFx : 0;
    const fy = Number.isFinite(me.rallyFy) ? me.rallyFy : 1;
    const kCol = colorInt(me.color || '#3b82f6');
    g = kit(this).g;

    let castleSelected = false;
    if (store.selectedStructIds.size === 1) for (const s of store.structures) if (s.code === 99 && s.ownerId === store.myPlayerId && store.selectedStructIds.has(s.id)) castleSelected = true;
    const activePulse = store.rallyPlacementMode || castleSelected;
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.005);

    // Şifa artık halka ile değil, sancağın bölgesinin tamamında geçerli ve sancak/karakolun sıcak ışığıyla hissettirilir.
    // Yalnız buz üstünde kırmızı soğuk uyarısı kalır (tehlike bilgisi).
    const healRadWorld = (store.config?.mechanics?.RALLY_HEAL_RADIUS || 85) * WORLD_SCALE;
    const isIce = me.rallyTerrain === 'ice';
    if (isIce) {
      const auraAlpha = activePulse ? (0.09 + pulse * 0.05) : (0.045 + pulse * 0.025);
      const strokeAlpha = activePulse ? (0.48 + pulse * 0.22) : (0.24 + pulse * 0.12);
      g.fillStyle(0xef4444, auraAlpha).fillEllipse(rx, ry, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
      g.lineStyle(1.8, 0xef4444, strokeAlpha).strokeEllipse(rx, ry, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
    } else {
      // Sıcak altın ışık havuzu (katmanlı, kenarsız; halka çizgisi yok)
      for (let li = 0; li < 3; li++) {
        const rr = (30 + li * 14) * (1 + 0.05 * pulse);
        g.fillStyle(0xffc46b, (0.07 - li * 0.02) * (0.8 + 0.4 * pulse)).fillEllipse(rx, ry, rr * 2, rr * 2 * ISO_ELLIPSE);
      }
    }

    if (activePulse) {
      const aw = 68 + pulse * 14;
      g.fillStyle(0xe5c168, 0.10 + pulse * 0.08).fillEllipse(rx, ry, aw, aw * ISO_ELLIPSE);
      g.lineStyle(2.0, 0xf5d482, 0.55 + pulse * 0.35).strokeEllipse(rx, ry, aw, aw * ISO_ELLIPSE);
    }

    // İzometrik bronz/altın zemin kaidesi + cephe V-oku
    const bw = 34, bh = bw * ISO_ELLIPSE;
    g.fillStyle(0x09111a, 0.46).fillEllipse(rx, ry + 1.5, bw + 4, bh + 3);
    g.fillStyle(0xe5c168, 0.18).fillEllipse(rx, ry, bw, bh);
    g.lineStyle(2.0, 0xe5c168, 0.88).strokeEllipse(rx, ry, bw, bh);
    const rgtX = -fy, rgtY = fx;
    const tipX = rx + fx * 15, tipY = ry + fy * 15 * ISO_ELLIPSE;
    const lX = rx + fx * 6 - rgtX * 8, lY = ry + (fy * 6 - rgtY * 8) * ISO_ELLIPSE;
    const rX = rx + fx * 6 + rgtX * 8, rY = ry + (fy * 6 + rgtY * 8) * ISO_ELLIPSE;
    g.lineStyle(1.9, 0xfff0c2, 0.90);
    g.beginPath(); g.moveTo(lX, lY); g.lineTo(tipX, tipY); g.lineTo(rX, rY); g.strokePath();

    // Sancak direği + altın mızrak tepesi + dalgalanan krallık kırlangıç flaması
    const poleH = 44;
    const wave = Math.sin(time * 0.0048) * 3.2;
    g.lineStyle(4.0, 0x070d14, 0.65).lineBetween(rx + 1, ry + 1, rx + 1, ry - poleH + 1);
    g.lineStyle(2.4, 0xd8b46c, 0.96).lineBetween(rx, ry, rx, ry - poleH);

    const fyTop = ry - poleH + 2;
    flag(g, rx + 1, fyTop, 24, 15.5, wave, kCol, 1.3, 0xf2d68a);

    // Altın mızrak başlığı
    g.fillStyle(0xfff0be, 0.98);
    g.fillTriangle(rx, ry - poleH - 7, rx - 3.4, ry - poleH + 1, rx + 3.4, ry - poleH + 1);

    // Satın alınmış ek Şifa Sancakları (birden fazla bölgede şifa alanı!)
    const banners = Array.isArray(me.banners) ? me.banners : [];
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      if (!Number.isFinite(b.wx) || !Number.isFinite(b.wy)) continue;
      const bx = b.wx * WORLD_SCALE;
      const by = b.wy * WORLD_SCALE;
      const bIce = b.terrain === 'ice';
      if (bIce) {
        g.fillStyle(0xef4444, 0.045 + pulse * 0.025).fillEllipse(bx, by, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
        g.lineStyle(1.7, 0xef4444, 0.26 + pulse * 0.14).strokeEllipse(bx, by, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
      } else {
        const bp = 0.5 + 0.5 * Math.sin(time * 0.0018 + i * 1.3);
        for (let li = 0; li < 3; li++) {
          const rr = (24 + li * 12) * (1 + 0.05 * bp);
          g.fillStyle(0xffc46b, (0.07 - li * 0.02) * (0.8 + 0.4 * bp)).fillEllipse(bx, by, rr * 2, rr * 2 * ISO_ELLIPSE);
        }
      }
      const bbw = 26, bbh = bbw * ISO_ELLIPSE;
      g.fillStyle(0x09111a, 0.44).fillEllipse(bx, by + 1.5, bbw + 3, bbh + 2);
      g.fillStyle(0xe5c168, 0.20).fillEllipse(bx, by, bbw, bbh);
      g.lineStyle(1.8, 0xe5c168, 0.90).strokeEllipse(bx, by, bbw, bbh);
      const bPole = 38;
      const bWave = Math.sin(time * 0.005 + i * 1.7) * 2.8;
      g.lineStyle(3.4, 0x070d14, 0.65).lineBetween(bx + 1, by + 1, bx + 1, by - bPole + 1);
      g.lineStyle(2.1, 0xd8b46c, 0.96).lineBetween(bx, by, bx, by - bPole);
      const bTop = by - bPole + 2;
      flag(g, bx + 1, bTop, 21, 13.5, bWave, kCol, 1.2, 0xf2d68a);
      g.fillStyle(0xfff0be, 0.98).fillTriangle(bx, by - bPole - 6, bx - 3, by - bPole + 1, bx + 3, by - bPole + 1);
    }
  },
};
