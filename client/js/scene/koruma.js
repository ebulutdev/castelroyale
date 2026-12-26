// Kuşbakışında yetenek etkisindeki askerler: kalkan duvarı (u.wall), nara (u.cry), boru (u.ral), sancak şifası. Etki sürdüğü sürece görünür, bitince söner.
// combat.js → kit kurar; sil() kare başında, ciz(dt) kare sonunda çağrılır; olay(ev) her savaş olayında (true: başkası işlemesin). Karede bellek ayırmaz.
import { WORLD_SCALE, ISO_ELLIPSE } from './base.js';

export class Koruma {
  constructor(scene) {
    this.scene = scene;
    this.duvar = false;           // true: kalkan duvarını bu modül çizer, yetenekfx.js'in eski çizimi susar
  }

  sil() {}

  /** Olaylar: 'shieldwall' { unitId, ownerId, x, y, r, dur } · 'arrowBlock' { unitId, x, y } · 'melee' { a, v, x0, y0, x1, y1, hv } (kurban duvardaysa vuruş kalkanda kalır) */
  olay(ev) {
    if (ev.type === 'arrowBlock') { this.scene.spawnBurst(ev.x * WORLD_SCALE, ev.y * WORLD_SCALE - 24, 0xffe4a0, 3); return true; }
    return false;
  }

  ciz(dt) {
    const S = this.scene, g = S._fxKit.g, time = S.time.now;
    if (S.cameras.main.zoom < 0.16) return;
    for (const u of S.unitSprites.values()) if (u.cry && u.spr.visible) g.lineStyle(2, 0xfbbf24, 0.4 + 0.3 * Math.sin(time * 0.012 + u.id)).strokeEllipse(u.curX, u.curY + 2, 36, 36 * ISO_ELLIPSE);
  }

  temizle() {}

  birak() {}
}
