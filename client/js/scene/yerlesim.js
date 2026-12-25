// Yapıların çevresi (cevre.js'in seçtiği toprak, patika, eşya): kuşbakışı çizimi. BlitzScene'in parçası: buradaki "this" sahnedir.
import { store } from '../store.js';
import { iso, TW2, TH2 } from '../iso.js';
import { yerlesim } from '../cevre.js';
import { FX_YER, FX_ZEMIN, WORLD_SCALE, ckey } from './base.js';

export const YER_DERIN = 8;            // zemin resminin (2) üstünde, sınır çizgilerinin (10, 14) altında
const YAKIN = 0.13;                    // bu yakınlığın altında çizilmez; o basamağa gelmeden gölgelendirici söndürür (base.js uYer)
const BEKLE = 260;                     // ms: arka arkaya kurulan surlar için liste her seferinde yeniden çıkarılmaz

export default {
  /** Yapılar değişti: listeyi az sonra yenile */
  _cevreIste() { this._cevreAn = performance.now() + (this._cevre?.size ? BEKLE : 0); },

  /** Her karede: bekleyen yenileme ve yakınlığa göre görünürlük */
  _cevreAdim() {
    this._kaleSaydam(performance.now());
    const C = this._cevre || (this._cevre = new Map()), F = store.manifest?.cevre?.f;
    if (!F || !this.hasTeamShader || !this.textures.exists('cevre')) return;
    if (this._cevreAn && performance.now() >= this._cevreAn) { this._cevreAn = 0; this._cevreKur(C, F); }
    const cam = this.cameras.main, v = cam.worldView, ac = cam.zoom >= YAKIN, g = this._cevreGor || (this._cevreGor = { ac: false, x0: 0, x1: 0, y0: 0, y1: 0 });
    if (ac === g.ac && (!ac || (v.x >= g.x0 && v.right <= g.x1 && v.y >= g.y0 && v.bottom <= g.y1 && g.x1 - g.x0 < v.width * 1.5 + 480)) && !g.yeni) return;
    const px = 160 + v.width * 0.08, py = 160 + v.height * 0.08;
    g.ac = ac; g.yeni = false; g.x0 = v.x - px; g.x1 = v.right + px; g.y0 = v.y - py; g.y1 = v.bottom + py;
    for (const o of C.values()) { const gor = ac && o.x >= g.x0 && o.x <= g.x1 && o.y >= g.y0 && o.y <= g.y1; if (o.visible !== gor) o.setVisible(gor); }
  },

  /** Kalenin arkasında birim varsa gövde yarı saydam olur: asker kulelerin ardında kaybolmaz (saniyede üç kez bakılır) */
  _kaleSaydam(an) {
    if (an < (this._saydamAn || 0)) return;
    this._saydamAn = an + 330;
    const v = this.cameras.main.worldView, yakin = this.cameras.main.zoom > 0.22;
    for (const st of store.structures || []) {
      if (st.code !== 99) continue;
      const img = this._cellObjs.get(ckey(st.gx, st.gy))?.objs?.[0];
      if (!img?.active || img._cokuyor) continue;
      let ort = false;
      if (yakin && img.visible && img.x > v.x - 200 && img.x < v.right + 200 && img.y > v.y - 100 && img.y < v.bottom + 520) {
        const tepe = this._yapiOlcu(99, st.level).tepe * 0.92;
        for (const u of this.unitSprites.values()) {
          const dy = img.y - u.curY;
          if (dy > 74 && dy < tepe && Math.abs(u.curX - img.x) < 92) { ort = true; break; }
        }
      }
      if (ort === !!img._saydam) continue;
      img._saydam = ort;
      this.tweens.add({ targets: img, alpha: ort ? 0.58 : 1, duration: 260 });
    }
  },

  _cevreKur(C, F) {
    const engel = (gx, gy) => { const p = iso(gx, gy); return this._isTerrainBlocked(p.x, p.y); };
    const kal = new Set(), ilk = C.size === 0;
    const inler = (store.wolfDens || []).map((d) => { const u = d.wx * WORLD_SCALE / TW2, v = d.wy * WORLD_SCALE / TH2; return { id: d.z, gx: (u + v) / 2, gy: (v - u) / 2 }; });
    // İnin üstüne kurulan yapı (karakol): structures.js harabeyi kaldırır
    this._inUstu = new Set(inler.filter((n) => (store.structures || []).some((s) => Math.hypot(s.gx - n.gx, s.gy - n.gy) < 2.6)).map((n) => n.id));
    const bolge = (gx, gy) => { const p = iso(gx, gy); return this.hitTestZone(p.x, p.y); };
    for (const e of yerlesim(store.structures || [], engel, inler, bolge)) {
      const key = `${e.ad}:${e.gx.toFixed(2)},${e.gy.toFixed(2)}`;
      if (kal.has(key) || !F[e.ad]) continue;
      kal.add(key);
      if (C.has(key)) continue;
      const p = iso(e.gx, e.gy), yer = e.ad[0] === 'y', o = this._cevreResim(e.ad, p.x, p.y, yer ? YER_DERIN : 1000 + (e.gx + e.gy) * 10 + 1.5, e.f).setVisible(false);
      this._applyFx(o, yer ? null : e.ownerId, yer ? FX_ZEMIN : FX_YER);
      C.set(key, o);
      if (!ilk && !this._fpAsleep) { o.setAlpha(0); this.tweens.add({ targets: o, alpha: 1, duration: 500 }); }
    }
    for (const [key, o] of C) {
      if (kal.has(key)) continue;
      C.delete(key);
      if (!o.visible || this._fpAsleep) { this.tweens.killTweensOf(o); o.destroy(); continue; }
      this.tweens.killTweensOf(o);
      this.tweens.add({ targets: o, alpha: 0, duration: 500, onComplete: () => o.destroy() });
    }
    if (this._cevreGor) this._cevreGor.yeni = true;
  },

  /** Çevre atlasından tek parça; dayandığı nokta (x, y) */
  _cevreResim(ad, x, y, depth, flip = false) {
    const C = store.manifest.cevre, f = C.f[ad], tex = this.textures.get('cevre');
    if (!tex.has(ad)) tex.add(ad, 0, f[0], f[1], f[2], f[3]);
    return this.add.image(x, y, 'cevre', ad).setOrigin((flip ? f[2] - f[4] : f[4]) / f[2], f[5] / f[3]).setScale(1 / C.k).setFlipX(flip).setDepth(depth);
  },

  _cevreTemizle() {
    for (const o of this._cevre?.values() || []) { this.tweens.killTweensOf(o); o.destroy(); }
    this._cevre?.clear();
    this._cevreAn = 0;
  },
};
