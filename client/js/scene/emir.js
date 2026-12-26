// Kuşbakışında emir ve hamle gösterimi: verilen emrin nereye, kime, hangi düzende gideceği; toplanma sancağı; emrin alındığını gösteren kısa tepki.
// combat.js → kit kurar; sil() kare başında, ciz(dt) kare sonunda çağrılır. Karede bellek ayırmaz.
//   Girdi: S.ghostSlots, S.ghostArcs (spawnFormationPreview yazar), S.focusTargetFx, S.formAim (select.js yazar), halka() (spawnRipple).
import { store, IS_MOBILE } from '../store.js';
import { computeTacticalSlots } from '../tactics.js';
import { SlotPool } from '../worldfx.js';
import { WORLD_SCALE, ISO_ELLIPSE, FORM_ISO_Y, HERO_KINDS } from './base.js';

const col = new Map();
const colorInt = (c) => { let v = col.get(c); if (v === undefined) col.set(c, (v = parseInt(c.slice(1), 16) || 0xffffff)); return v; };
const HALKA = IS_MOBILE ? 20 : 40;

export class Emir {
  constructor(scene) {
    this.scene = scene;
    this.halkalar = new SlotPool(HALKA, () => ({ x: 0, y: 0, r: 0, col: 0, t: 0, dur: 0 }));
  }

  sil() {}

  /** Emir ve olay nişanı */
  halka(x, y, renk) { const s = this.halkalar.take(); s.x = x; s.y = y; s.r = 62; s.col = renk; s.t = 0; s.dur = 0.48; }

  ciz(dtSec) {
    const S = this.scene, g = S._fxKit.g, cam = S.cameras.main, camZoom = cam.zoom, time = S.time.now, v = cam.worldView;
    if (store.mode === 'playing' && camZoom >= 0.16) rallyPennant(g, time, camZoom);
    if (this.halkalar.count) for (let i = 0; i < HALKA; i++) {
      const s = this.halkalar.items[i];
      if (!s.live) continue;
      s.t += dtSec;
      if (s.t >= s.dur) { this.halkalar.drop(s); continue; }
      if (s.x + s.r < v.x || s.x - s.r > v.right || s.y + s.r < v.y || s.y - s.r > v.bottom) continue;
      const p = s.t / s.dur, w = 28 + p * 96;
      g.lineStyle(3.6 * (1 - p), s.col, (1 - p) * 0.88).strokeEllipse(s.x, s.y, w, w * ISO_ELLIPSE);
    }
    if (S.focusTargetFx) {
      const f = S.focusTargetFx;
      f.t += dtSec;
      if (f.t >= f.dur) {
        S.focusTargetFx = null;
      } else {
        if (f.kind === 'unit') {
          const liveU = S.unitSprites.get(f.id);
          if (liveU && liveU.spr.visible) { f.wx = liveU.curX; f.wy = liveU.curY; }
        }
        const fade = Math.min(1, (1 - f.t / f.dur) * 1.6);
        const pulse = 0.5 + 0.5 * Math.sin(f.t * 14);
        const invZ = Phaser.Math.Clamp(1 / camZoom, 0.9, 2.3);
        const rw = (f.r + pulse * 6) * 2;
        const rh = rw * ISO_ELLIPSE;
        g.fillStyle(0xff4d42, 0.10 * fade).fillEllipse(f.wx, f.wy + 2, rw, rh);
        g.lineStyle(2.4 * invZ, 0xff4d42, 0.92 * fade).strokeEllipse(f.wx, f.wy + 2, rw, rh);
        g.lineStyle(1.5 * invZ, 0xfcd34d, 0.85 * fade).strokeEllipse(f.wx, f.wy + 2, rw * 0.64, rh * 0.64);
        // Tepeden inen keskin odak V-oku (sıfır ◆ elmas, sıfır emoji!)
        const bob = Math.sin(f.t * 12) * 5;
        const tipY = f.wy - f.topOff + bob;
        const aw = 9 * invZ, ah = 10 * invZ;
        g.lineStyle(3.2 * invZ, 0x070d14, 0.65 * fade);
        g.beginPath();
        g.moveTo(f.wx - aw, tipY - ah);
        g.lineTo(f.wx, tipY);
        g.lineTo(f.wx + aw, tipY - ah);
        g.strokePath();
        g.lineStyle(2.2 * invZ, 0xff6b58, 0.96 * fade);
        g.beginPath();
        g.moveTo(f.wx - aw, tipY - ah);
        g.lineTo(f.wx, tipY);
        g.lineTo(f.wx + aw, tipY - ah);
        g.strokePath();
      }
    }

    // 0 ms anlık yönlü izometrik V-okları (chevrons) ve ön cephe yayı (900 ms yumuşak sönümlü)
    for (let i = S.ghostArcs.length - 1; i >= 0; i--) {
      const ga = S.ghostArcs[i];
      ga.t += dtSec;
      if (ga.t >= ga.dur) { S.ghostArcs.splice(i, 1); continue; }
      const p = ga.t / ga.dur;
      const a = (1 - p) * (1 - p * 0.35);
      frontArc(g, ga, a);
    }
    for (let i = S.ghostSlots.length - 1; i >= 0; i--) {
      const gs = S.ghostSlots[i];
      gs.t += dtSec;
      if (gs.t >= gs.dur) { S.ghostSlots.splice(i, 1); continue; }
      const p = gs.t / gs.dur;
      const a = (1 - p) * (1 - p * 0.38);
      const sc = 0.88 + Math.sin(Math.min(1, p * 4.2) * Math.PI * 0.5) * 0.12;
      directionalSlot(g, gs, a, sc);
    }

    // Canlı Cephe Açısı Döndürme (>185 ms basılı tut + sürükle veya sağ tık + sürükle)
    if (S.formAim && store.selectedUnitIds.size > 0) {
      const selList = S._getSelectedUnitSprites();
      if (selList.length > 0) {
        const liveSlots = computeTacticalSlots(selList, S.formAim.wx, S.formAim.wy, S.formAim.fx, S.formAim.fy, { scale: WORLD_SCALE });
        if (liveSlots.arcInfo) frontArc(g, liveSlots.arcInfo, 0.96);
        for (const ls of liveSlots) directionalSlot(g, ls, 0.95, 1.0);
        if (S.formAim.aimed) {
          const ax1 = S.formAim.wx + S.formAim.fx * 95;
          const ay1 = S.formAim.wy + S.formAim.fy * 95 * FORM_ISO_Y;
          g.lineStyle(2.2, 0xe5c168, 0.65).lineBetween(S.formAim.wx, S.formAim.wy, ax1, ay1);
        }
      }
    }
  }

  temizle() { this.halkalar.clear(); }

  birak() {}
}

/** Yönlü izometrik mevzi elipsi + bakış açısını gösteren V-oku (chevron) */
function directionalSlot(g, gs, a, sc = 1.0) {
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
}

/** Ön hattın önünde fırçalanmış altın cephe yayı ve merkez hücum oku */
function frontArc(g, arc, a) {
  const { cx, cy, fx, fy, frontDep, halfW } = arc, rightX = -fy, rightY = fx;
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
}

/** Kraliyet Toplanma Meydanı Sancağı (Rally Pennant) — izometrik taban + dalgalanan hanedan flaması */
function rallyPennant(g, time, camZoom) {
  const me = store.players?.[store.myPlayerId];
  if (!me || !Number.isFinite(me.rallyWx) || !Number.isFinite(me.rallyWy) || (me.rallyWx === 0 && me.rallyWy === 0)) return;
  const rx = me.rallyWx * WORLD_SCALE;
  const ry = me.rallyWy * WORLD_SCALE;
  const fx = Number.isFinite(me.rallyFx) ? me.rallyFx : 0;
  const fy = Number.isFinite(me.rallyFy) ? me.rallyFy : 1;
  const kCol = colorInt(me.color || '#3b82f6');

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

/** BlitzScene'e karışan çağrılar */
export const emirMixin = {
  spawnRipple(wx, wy, color = 0xf0c563) { this._fxTakim().emir.halka(wx, wy, color); },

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
};
