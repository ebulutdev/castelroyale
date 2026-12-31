// Savaş olayları ve geçici efektler (komutan yetenekleri: yetenekfx.js). BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, IS_MOBILE } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { TH2 } from '../iso.js';
import { sfx, battleSound } from '../sfx.js';
import { heavyHit, knockCorpse, tickCorpse } from '../battlefeel.js';
import { QuadGfx, SlotPool, FX, YZ, efektKaynak } from '../worldfx.js';
import { YetenekFx } from './yetenekfx.js';
import { kabKaynak } from './kabartma.js';
import { Nisan, EK as NISAN } from './nisan.js';
import { Emir, EK as EMIR } from './emir.js';
import { Koruma, EK as KORUMA } from './koruma.js';
import { WORLD_SCALE, UNIT_LABELS, KIND_SCALE, FX_UNIT, FX_HEAVY, FX_WILD } from './base.js';

// ---------------------------------------------------------------- geçici efektler
// Hepsi sabit boyutlu havuzdan (worldfx.js → SlotPool), hepsi tek QuadGfx katmanında: olay ve kare başına nesne üretilmez.
// Havuz doluysa en eskisi geri kullanılır. Ceset, Phaser sprite'ıdır: yok edilmez, gizlenir.
const CAP = IS_MOBILE ? { arrow: 90, slash: 40, spark: 120, text: 16, corpse: 28 } : { arrow: 220, slash: 110, spark: 340, text: 32, corpse: 72 };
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
    g: new QuadGfx(scene, 8501),                 // ok, iz, kıvılcım
    words: new QuadGfx(scene, 8950),             // yüzen yazı: her şeyin üstünde
    arrows: new SlotPool(CAP.arrow, () => ({ kind: 0, x0: 0, y0: 0, x1: 0, y1: 0, arc: 0, t: 0, dur: 0 })),        // kind 0 ok, 1 ateşli ok, 2 kaya
    slashes: new SlotPool(CAP.slash, () => ({ x: 0, y: 0, l: 0, ang: 0, wolf: false, agir: false, toh: 0, t: 0 })),
    sparks: new SlotPool(CAP.spark, () => ({ x: 0, y: 0, vx: 0, vy: 0, col: 0, r: 0, t: 0, dur: 0 })),
    texts: new SlotPool(CAP.text, () => ({ x: 0, y: 0, str: '', col: 0, t: 0 })),
    corpses: new SlotPool(CAP.corpse, () => ({ spr: null, t: 0, kx: 0, ky: 0, x0: 0, y0: 0 })),
    yetenek: new YetenekFx(scene),               // komutan yetenekleri: kendi iki katmanı ve dokuları (yetenekfx.js)
    koruma: new Koruma(scene),                   // etki altındaki askerler: kalkan, nara, boru, şifa
    emir: new Emir(scene),                       // emir ve hamle gösterimi, toplanma sancağı
    nisan: new Nisan(scene),                     // yetenek nişanı
    vurusNo: 0,                                  // savuruşun tohumu: her iz başka
    strikers: [],                                                                                                  // vuruş klibi darbeye kilitli birimler
  };
  const ev = scene.events, clear = () => { k.g.clear(); k.yetenek.silKare(); k.koruma.sil(); k.emir.sil(); k.nisan.sil(); }, tick = (_, delta) => { paceStrikes(k, scene.time.now); dropUnnamed(scene); drawFx(scene, k, Math.min(0.05, delta / 1000)); };
  // Çizim karenin sonunda: birimlerin yeni yeri belli olduktan sonra. Kare içinde nişan çizenler (sancak, mevzi) aynı katmana yazar
  ev.on('preupdate', clear); ev.on('postupdate', tick);
  ev.once('shutdown', () => { ev.off('preupdate', clear); ev.off('postupdate', tick); k.yetenek.birak(); k.koruma.birak(); k.emir.birak(); k.nisan.birak(); scene._fxKit = null; });
  return k;
}

function clearFx(k) {
  for (const p of [k.arrows, k.slashes, k.sparks, k.texts]) p.clear();
  for (const c of k.corpses.items) if (c.live) hideCorpse(k, c);
  k.yetenek.temizle(); k.koruma.temizle(); k.emir.temizle(); k.nisan.temizle();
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

/**
 * Kılıç savuruşu ve kurt pençesi: vuruş başına tek dörtgen (worldfx.js → FX.KILIC), yetenek efektlerinin üst katmanında; ek çizim çağrısı yok.
 * Olay darbe anında gelir: namlu ilk karede hedefin üstündedir, süpürüp geçer, izi incelerek söner. Savuruş hep yukarıdan iner, eğimi vuruştan vuruşa değişir.
 * Kalabalıkta iz soluklaşır, kıvılcım seyrelir: ekran parlamasın. Sayılar yazmaçtan geçer (YZ).
 */
const SAVUR = 0.105, SAVUR_SON = 0.26;
function savurmalar(k, zoom, small, dt, x0, x1, y0, y1) {
  const g = k.yetenek.ust, L = k.slashes, hazir = k.yetenek.doku.hazir, n = L.count, sik = n > 12 ? Math.max(0.55, 1 - (n - 12) * 0.012) : 1, kiv = zoom < 0.3 ? 0 : n > 34 ? 1 : n > 14 ? 2 : 4, boy = Math.min(1.5, Math.max(1, 0.42 / zoom));
  for (let i = 0; i < CAP.slash; i++) {
    const s = L.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= SAVUR_SON) { L.drop(s); continue; }
    if (!small || !hazir || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    const t = s.t, q = Math.min(1, t / SAVUR), p = 1 - (1 - q) * (1 - q), C = Math.cos(s.ang), S = Math.sin(s.ang), h = (s.toh * 0.618) % 1, ag = s.agir ? 1.28 : 1;
    YZ[0] = sik; YZ[2] = Math.max(0, (t - 0.075) / (SAVUR_SON - 0.075));
    if (s.wolf) {                                // pençe kurbanın gövdesinde açılır; vuruş yönüne çapraz
      const R = 31 * boy, b = s.ang + (h > 0.5 ? 0.75 : -0.75), c = Math.cos(b), d = Math.sin(b);
      YZ[3] = p; YZ[4] = s.x + C * s.l * 0.92; YZ[5] = s.y + S * s.l * 0.92; YZ[6] = c * R; YZ[7] = d * R; YZ[8] = -d * R * 0.86; YZ[9] = c * R * 0.86;
      g.kilicB(true, s.toh);
      continue;
    }
    const R = Math.min(56, Math.max(34, s.l * 0.55 + 18)) * boy * ag, yan = C < 0 ? -1 : 1, egim = 0.22 + 0.42 * h;
    YZ[3] = 0.40 + 0.60 * p; YZ[4] = s.x + C * s.l * 0.14; YZ[5] = s.y + S * s.l * 0.14;
    YZ[6] = C * R; YZ[7] = S * R; YZ[8] = -S * yan * R * 0.95; YZ[9] = (Math.abs(C) * 0.62 + egim) * R;
    g.kilicB(false, s.toh);
    if (s.agir || t > 0.2) continue;             // ağır vuruşun kıvılcımını yetenekfx.js → carpma çizer
    const kx = s.x + C * s.l * 0.80, ky = s.y + S * s.l * 0.80, u = t / 0.2;
    for (let j = 0; j < kiv; j++) {              // çeliğe değen namludan vuruş yönünde sıçrayan kıvılcım
      const v = ((s.toh + j * 5) * 0.7548) % 1, w = ((s.toh * 3 + j) * 0.5698) % 1, b = s.ang + (v - 0.5) * 1.9, hz = 120 + 190 * w, X = Math.cos(b) * hz, Y = Math.sin(b) * hz * 0.75 - 70 * v;
      YZ[0] = 0.95 * (1 - u * u); YZ[1] = 1.7 - 1.1 * u; YZ[2] = YZ[3] = 0; YZ[4] = kx + X * t; YZ[5] = ky + Y * t + 210 * t * t; YZ[6] = X * 0.055 * (1 - 0.6 * u); YZ[7] = (Y + 420 * t) * 0.055 * (1 - 0.6 * u); YZ[8] = 3.6 * boy;
      g.boya(0xffffff, FX.KIVIL).kivilB();
    }
  }
}

function drawFx(scene, k, dt) {
  const cam = scene.cameras.main, v = cam.worldView, g = k.g, x0 = v.x - 160, x1 = v.right + 160, y0 = v.y - 160, y1 = v.bottom + 160;
  const small = cam.zoom >= (IS_MOBILE ? 0.24 : 0.18);      // çok uzakta piksel altı kalan küçük efektler çizilmez

  k.yetenek.ciz(dt); k.koruma.ciz(dt); k.emir.ciz(dt); k.nisan.ciz(dt);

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

  if (k.slashes.count) savurmalar(k, cam.zoom, small, dt, x0, x1, y0, y1);

  if (k.sparks.count) for (let i = 0; i < CAP.spark; i++) {
    const s = k.sparks.items[i];
    if (!s.live) continue;
    s.t += dt;
    if (s.t >= s.dur) { k.sparks.drop(s); continue; }
    s.x += s.vx * dt; s.y += s.vy * dt; s.vy += FALL * dt;
    if (!small || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    const a = 1 - s.t / s.dur;
    g.lineStyle(s.r * 0.55 * a, s.col, a).lineBetween(s.x - s.vx * 0.05, s.y - s.vy * 0.05, s.x, s.y);      // uçan kıvılcım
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
  /** Efekt takımı ve yetenek dokuları ilk yetenekte değil maça girerken kurulur (heroBar.js) */
  _warmAbilityFx() { kit(this); },

  /** Efekt takımının gölgelendiricileri: açılışta ayrı iş parçacığında derlenir (acilis.js → isit), kurulurken önbellekten gelirler */
  _efektKaynaklari() {
    const R = this.renderer, U = Phaser.Renderer.WebGL?.Utils;
    return R?.gl ? [efektKaynak(), ...[EMIR, KORUMA, NISAN].map((e) => kabKaynak(e.glsl))].map(([vs, fs]) => [vs, U.parseFragmentShaderMaxTextures(fs, R.maxTextures)]) : null;
  },

  /** Efekt takımı (emir.js, nisan.js, koruma.js dışarıdan buradan ulaşır) */
  _fxTakim() { return kit(this); },

  handleCombatEvents(events) {
    if (this._fpAsleep) { this._fpNotify(events); return; }
    const cam = this.cameras.main, k = kit(this);
    view = cam.worldView;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      this._heroCast?.(ev);                                   // komutanın yetenek klibi (units.js)
      if (k.koruma.olay(ev)) continue;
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
        s.x = x0; s.y = y0; s.l = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)); s.ang = Math.atan2(y1 - y0, x1 - x0); s.wolf = isWolf; s.agir = false; s.toh = k.vurusNo = (k.vurusNo + 1) % 997; s.t = 0;
        strike(this, k, ev.a, ev.kind);
        if (inView(x1, y1)) {
          if (isWolf) this.spawnBurst(x1, y1, 0x7c1610, 4);           // kılıcın kıvılcımı savuruşla birlikte çizilir (savurmalar)
          if (isWolf) this._playSfxThrottled('wolfBite', 180);
          else battleSound('melee', near(x1, y1));
          if (ev.hv) heavyHit(this, ev);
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
      } else if (k.yetenek.olay(ev)) {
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
          k.yetenek.fetih(wx, wy);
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

  /** Uçuşan geçici efektleri at: dönüşte eski savaşın kalıntısı oynamasın */
  _clearTransientFx() {
    if (this._fxKit) clearFx(this._fxKit);
    this.raidAlerts.length = 0;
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
    this.formAim = null;
    for (const am of this.armyMarkers || []) am.cont.setVisible(false);
    for (const ub of this.upgradeBadges || []) ub.cont.setVisible(false);
    this._armyMarkerHits = [];
    this.torchGlows = [];
    this._kapilar = [];
    this.allOcc.clear();
    this.ownOcc.clear();
    this.ownHits = [];
    this.allHits = [];
    this._lastStructSig = '';
    this._cancelSelBox();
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
};
