// Kuşbakışında yetenek nişanı: basılı yeteneğin nereye, kime, ne yapacağını gösteren önizleme (ışık alan katman: kabartma.js).
// combat.js → kit kurar; sil() kare başında, ciz(dt) kare sonunda (birimlerin yeni yeri belli olduktan sonra) çağrılır. Karede bellek ayırmaz.
import { store, IS_MOBILE } from '../store.js';
import { COLORS } from '../fp/ability_contract.js';
import { LX, LY } from '../fp/coords.js';
import { WORLD_SCALE } from './base.js';

const cfg = (id) => store.config?.heroAbilities?.commander?.[id];

export class Nisan {
  constructor(scene) { this.scene = scene; }

  /** Kare başı: katmanlar boşaltılır */
  sil() {}

  ciz(dt) { if (store.abilityAim) { const k = this.scene._fxKit; drawAim(this.scene, k.yetenek.nisan() || k.g); } }

  /** Maç değişti ya da göz moduna geçildi: süren her şey atılır */
  temizle() {}

  birak() {}
}

// ---------------------------------------------------------------- nişan önizlemesi (dünya pikseli = mantıksal × worldScale)

export const hostile = (o) => o === 'wild' || (o !== store.myPlayerId && store.players?.[o]?.teamId !== store.players?.[store.myPlayerId]?.teamId);
const hit = { x: 0, y: 0, r: 0, on: false };
/** Sunucunun seçeceği hedef (abilities.js → targetAt ile aynı kural): noktaya en yakın düşman birim, yapı ya da in */
function snap(scene, x, y, pick) {
  const S = WORLD_SCALE;
  let best = pick * S;
  hit.x = x; hit.y = y; hit.r = 0; hit.on = false;
  const take = (px, py, body, r) => {
    const gap = Math.max(0, Math.hypot(px - x, py - y) - body * S);
    if (gap >= best && !(gap === 0 && !hit.on)) return;
    best = gap; hit.x = px; hit.y = py; hit.r = r * S; hit.on = true;
  };
  for (const u of scene.unitSprites.values()) if (hostile(u.ownerId)) take(u.curX, u.curY, store.unitStats?.[u.kind]?.rad || 7, 11);
  for (const s of store.structures || []) {
    if (!hostile(s.ownerId)) continue;
    const o = s.code >= 11 && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o, r = s.code === 99 ? 23 : o ? 15.5 : 9.5;
    take((gx - gy) * Math.SQRT1_2 * LX * S, (gx + gy) * Math.SQRT1_2 * LY * S, r, r + 5);
  }
  for (const d of store.wolfDens || []) if (!d.dead) take(d.wx * S, d.wy * S, 22, 27);
  return hit;
}

/** Mızrağın saplanacağı uzaklık (m; abilities.js → laneEnd ile aynı: ilk düşman yapısı ya da in). (x, y) mantıksal, (mx, my) metre uzayında yön */
function laneStop(x, y, mx, my, range) {
  const X = x / LX, Y = y / LY, q = Math.SQRT1_2, G = (X + Y) * q, H = (Y - X) * q, dg = (mx + my) * q, dh = (my - mx) * q;
  let best = range;
  for (const s of store.structures || []) {
    if (!hostile(s.ownerId)) continue;
    const lo = s.code === 99 ? 1.5 : 0.5, hi = s.code === 99 || s.code >= 11 ? 1.5 : 0.5;     // kale 3×3, kamp 2×2, ötekiler tek hücre
    const a = (s.gx - lo - G) / dg, b = (s.gx + hi - G) / dg, c = (s.gy - lo - H) / dh, d = (s.gy + hi - H) / dh;
    const from = Math.max(Math.min(a, b), Math.min(c, d)), to = Math.min(Math.max(a, b), Math.max(c, d));
    if (to >= Math.max(0, from) && from < best) best = Math.max(0, from);
  }
  for (const n of store.wolfDens || []) {
    if (n.dead) continue;
    for (let m = 0.25; m < best; m += 0.25) if (Math.hypot(x + mx * m * LX - n.wx, y + my * m * LY - n.wy) < 22) best = m;
  }
  return best;
}

/** Nişan alınan yeteneğin önizlemesi. scene: BlitzScene, g: dünya koordinatlı çizim (QuadGfx) */
function drawAim(scene, g) {
  const ab = cfg(store.abilityAim);
  let h = null;
  for (const u of scene.unitSprites.values()) if (u.heroic && u.ownerId === store.myPlayerId) { h = u; break; }
  if (!ab || !h) return;
  const S = WORLD_SCALE, cam = scene.cameras.main, inv = Math.max(1, Math.min(4, 1 / cam.zoom));
  const p = scene.input.activePointer, wp = cam.getWorldPoint(p.x, p.y);
  const vx = wp.x - h.curX, vy = wp.y - h.curY;

  if (ab.aim === 'dir') {                                   // menzil halkası ve imlece doğru, vurulacak alanın kendisi
    const X = LX * S, Y = LY * S, col = COLORS.gold, l = Math.hypot(vx / X, vy / Y) || 1, mx = vx / X / l, my = vy / Y / l;      // metre uzayında yön
    g.lineStyle(1.6 * inv, col, 0.55).strokeEllipse(h.curX, h.curY, ab.rangeM * X * 2, ab.rangeM * Y * 2);
    if (IS_MOBILE) return;                                  // dokunmada imleç yoktur
    const len = ab.blastM ? laneStop(h.curX / S, h.curY / S, mx, my, ab.rangeM) : ab.rangeM, ex = h.curX + mx * len * X, ey = h.curY + my * len * Y;
    // Yarma: komutanın geçtiği yolun iki yanı (width, mantıksal). Mızrak: ince hat (widthM: hattın her yanına) ve uçta patlama (blastM)
    const d = Math.hypot(ex - h.curX, ey - h.curY) || 1, w = ab.width ? ab.width * S : 0;
    const ox = ab.widthM ? -my * ab.widthM * X : -(ey - h.curY) / d * w, oy = ab.widthM ? mx * ab.widthM * Y : (ex - h.curX) / d * w;
    g.fillStyle(col, 0.18).fillTriangle(h.curX + ox, h.curY + oy, ex + ox, ey + oy, ex - ox, ey - oy).fillTriangle(h.curX + ox, h.curY + oy, ex - ox, ey - oy, h.curX - ox, h.curY - oy);
    g.lineStyle(2.2 * inv, col, 0.9).lineBetween(h.curX + ox, h.curY + oy, ex + ox, ey + oy).lineBetween(h.curX - ox, h.curY - oy, ex - ox, ey - oy);
    if (ab.blastM) {
      g.fillStyle(COLORS.bolt, 0.16).fillEllipse(ex, ey, ab.blastM * X * 2, ab.blastM * Y * 2);
      g.lineStyle(2.4 * inv, COLORS.bolt, 0.95).strokeEllipse(ex, ey, ab.blastM * X * 2, ab.blastM * Y * 2);
    } else g.fillStyle(col, 0.18).fillEllipse(ex, ey, w * 2, w * 2).lineStyle(2.2 * inv, col, 0.9).strokeCircle(ex, ey, w);
    return;
  }

  const R = ab.range * S, d = Math.hypot(vx, vy) || 1, dx = vx / d, dy = vy / d;
  // Boru: sesi duyan askerler işaretlenir, imleç hedefe yapışır
  const hear = ab.radius * S;
  g.lineStyle(1.3 * inv, 0xead7ad, 0.35).strokeCircle(h.curX, h.curY, R);
  g.lineStyle(1.6 * inv, 0xfcd34d, 0.6).strokeCircle(h.curX, h.curY, hear);
  g.lineStyle(1.8 * inv, 0xfcd34d, 0.9);
  for (const u of scene.unitSprites.values()) {
    if (u.ownerId !== store.myPlayerId || u.heroic || Math.hypot(u.curX - h.curX, u.curY - h.curY) > hear) continue;
    g.strokeEllipse(u.curX, u.curY, 74, 52);
  }
  if (IS_MOBILE) return;
  const far = Math.min(d, R), T = snap(scene, h.curX + dx * far, h.curY + dy * far, ab.pick), col = T.on ? 0xef6a4c : 0xfcd34d;
  const l = Math.hypot(T.x - h.curX, T.y - h.curY) || 1, ux = (T.x - h.curX) / l, uy = (T.y - h.curY) / l, end = Math.max(0, l - T.r);
  const ex = h.curX + ux * end, ey = h.curY + uy * end, a = 13 * inv;
  g.lineStyle(2.4 * inv, col, 0.9).lineBetween(h.curX, h.curY, ex, ey);
  g.fillStyle(col, 0.95).fillTriangle(ex, ey, ex - ux * a - uy * a * 0.6, ey - uy * a + ux * a * 0.6, ex - ux * a + uy * a * 0.6, ey - uy * a - ux * a * 0.6);
  if (T.on) g.lineStyle(2.6 * inv, col, 0.95).strokeEllipse(T.x, T.y, T.r * 2, T.r * 1.42);
}
