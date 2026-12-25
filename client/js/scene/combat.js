// Savaş olayları, geçici efektler ve yetenek nişanları. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, IS_MOBILE } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { TH2 } from '../iso.js';
import { sfx, battleSound } from '../sfx.js';
import { computeTacticalSlots } from '../tactics.js';
import { heavyHit, knockCorpse, tickCorpse } from '../battlefeel.js';
import { QuadGfx, SlotPool } from '../worldfx.js';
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
    words: new QuadGfx(scene, 8950),             // yüzen yazı: her şeyin üstünde
    arrows: new SlotPool(CAP.arrow, () => ({ kind: 0, x0: 0, y0: 0, x1: 0, y1: 0, arc: 0, t: 0, dur: 0 })),        // kind 0 ok, 1 ateşli ok, 2 kaya
    slashes: new SlotPool(CAP.slash, () => ({ x: 0, y: 0, ang: 0, wolf: false, t: 0 })),
    sparks: new SlotPool(CAP.spark, () => ({ x: 0, y: 0, vx: 0, vy: 0, col: 0, r: 0, t: 0, dur: 0 })),
    rings: new SlotPool(CAP.ring, () => ({ x: 0, y: 0, r: 0, col: 0, wave: false, t: 0, dur: 0 })),                 // wave: nara ve fetih dalgası
    texts: new SlotPool(CAP.text, () => ({ x: 0, y: 0, str: '', col: 0, t: 0 })),
    corpses: new SlotPool(CAP.corpse, () => ({ spr: null, t: 0, kx: 0, ky: 0, x0: 0, y0: 0 })),
    strikers: [],                                                                                                  // vuruş klibi darbeye kilitli birimler
  };
  const ev = scene.events, clear = () => { k.g.clear(); }, tick = (_, delta) => { paceStrikes(k, scene.time.now); dropUnnamed(scene); drawFx(scene, k, Math.min(0.05, delta / 1000)); };
  // Çizim karenin sonunda: birimlerin yeni yeri belli olduktan sonra. Kare içinde nişan çizenler (sancak, mevzi) aynı katmana yazar
  ev.on('preupdate', clear); ev.on('postupdate', tick);
  ev.once('shutdown', () => { ev.off('preupdate', clear); ev.off('postupdate', tick); scene._fxKit = null; });
  return k;
}

function clearFx(k) {
  for (const p of [k.arrows, k.slashes, k.sparks, k.rings, k.texts]) p.clear();
  for (const c of k.corpses.items) if (c.live) hideCorpse(k, c);
  k.g.clear(); k.words.clear();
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

  if (k.rings.count) for (let i = 0; i < CAP.ring; i++) {
    const s = k.rings.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) { k.rings.drop(s); continue; }
    if (s.x + s.r < x0 || s.x - s.r > x1 || s.y + s.r < y0 || s.y - s.r > y1) continue;
    const p = s.t / s.dur, w = s.wave ? s.r * 2 * (1 - (1 - p) * (1 - p)) : 28 + p * 96;
    g.lineStyle(s.wave ? 9 * (1 - p) + 2 : 3.6 * (1 - p), s.col, (1 - p) * (s.wave ? 0.75 : 0.88)).strokeEllipse(s.x, s.y, w, w * ISO_ELLIPSE);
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
          if (ev.type === 'heroDown') store.onToast?.(`${name} düştü! ${ev.respawnIn || 0} sn sonra Ana Kalede yeniden doğacak`, { dur: 3600 });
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
          if (rec && this.textures.exists('bs_wolf_trap_sprung')) { rec.key = 'bs_wolf_trap_sprung'; rec.img.setTexture(rec.key).setAlpha(1); }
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
      } else if (ev.type === 'warcry') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this._spawnWave(wx, wy, ev.r * WORLD_SCALE, 0.7);
          this._spawnFloatText(wx, wy - 84, 'Savaş Narası!', '#fde68a');
          this._playSfxThrottled('warcry', 600);
        }
      } else if (ev.type === 'breach') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 8, 0xd8c39a, 14);
          this.spawnRipple(wx, wy, 0xfde047);
          this._playSfxThrottled('attack', 350);
          const rec = this.unitSprites.get(ev.unitId);
          if (rec) rec.dustUntil = this.time.now + 550;
        }
      } else if (ev.type === 'arrowBlock') {
        this.spawnBurst(ev.x * WORLD_SCALE, ev.y * WORLD_SCALE - 24, 0xffe4a0, 3);
      } else if (ev.type === 'shieldwall' || ev.type === 'quake' || ev.type === 'rally') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE, quake = ev.type === 'quake';
        if (inView(wx, wy)) {
          this._spawnWave(wx, wy, ev.r * WORLD_SCALE, quake ? 0.45 : 0.7);
          this._spawnFloatText(wx, wy - 84, quake ? 'Yer Sarsan Darbe!' : ev.type === 'rally' ? 'Hücum!' : 'Kalkan Duvarı!', '#fde68a');
          if (quake) { this.spawnBurst(wx, wy - 8, 0xd8c39a, 26); this.cameras.main.shake(110, 0.002); }
          this._playSfxThrottled(quake ? 'crumble' : ev.type === 'rally' ? 'horn' : 'shield', 400);
        }
      } else if (ev.type === 'underAttack') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          this.raidAlerts.push({ x: wx, y: wy, t: 0, dur: 4.5 });
          // Oyuncu zaten oraya bakıyorsa yalnız haritadaki halka yeter
          const seen = cam.zoom >= 0.14 && wx > view.x && wx < view.right && wy > view.y && wy < view.bottom;
          if (!seen) store.onUnderAttack?.(ev);
        }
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

  _spawnWave(wx, wy, r, dur) {
    const s = kit(this).rings.take();
    s.x = wx; s.y = wy; s.r = r; s.col = 0xfcd34d; s.wave = true; s.t = 0; s.dur = dur;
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
    for (const d of this.wolfDenSprites.values()) { d.img.destroy(); for (const t of d.totems || []) t.destroy(); }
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
