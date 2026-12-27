// Suyun yeri: kuşbakışı efektleri suya basmasın. Haritanın yükseklik ızgarasından (su.js ve komutan gözüyle aynı kıyı) hücre başına bir bayt.
// Ekrandaki sınırı gölgelendirici aynı derinlik dokusundan piksel piksel keser (worldfx.js → uSuMap); burası "bu noktada kara mı var" sorusunun yanıtıdır.
import { store } from '../store.js';
import { loadPack } from '../fp/kfp.js';
import { M_X, M_Y } from '../su.js';
import { YZ } from '../worldfx.js';

const TABAN = -0.85;                     // su düzeyi (m): ekranda M_Y kadar aşağı kayar (su.js ile aynı)

export class Kiyi {
  constructor() { this.ad = null; this.h = null; this.w = 0; this.b = 0; this.D = new Float64Array(4); }

  /** Karede bir çağrılır; harita değişmediyse iş yapmaz */
  al(ad) { if (ad && ad !== this.ad) this._yukle(ad); }

  async _yukle(ad) {
    this.ad = ad; this.h = null;
    try {
      const p = await loadPack(`assets/fp/map_${ad}.kfp`);
      if (this.ad !== ad) return;
      const M = p.meta, H = p.get('height'), w = M.cols, b = M.rows, n = w * b, su = M.waterY * M.hScale, h = new Uint8Array(n), yol = new Int32Array(n);
      for (let i = 0; i < n; i++) h[i] = H[i] < su ? 1 : 0;
      let ust = 0;                       // köşeden taşkın: 2 deniz (donmaz), 1 göl ve nehir
      if (h[0]) { h[0] = 2; yol[ust++] = 0; }
      while (ust) {
        const i = yol[--ust], x = i % w;
        if (x > 0 && h[i - 1] === 1) { h[i - 1] = 2; yol[ust++] = i - 1; }
        if (x < w - 1 && h[i + 1] === 1) { h[i + 1] = 2; yol[ust++] = i + 1; }
        if (i >= w && h[i - w] === 1) { h[i - w] = 2; yol[ust++] = i - w; }
        if (i < n - w && h[i + w] === 1) { h[i + w] = 2; yol[ust++] = i + w; }
      }
      const D = this.D;
      D[0] = M.x0; D[1] = M.z0; D[2] = (w - 1) / (M.x1 - M.x0); D[3] = (b - 1) / (M.z1 - M.z0);
      this.w = w; this.b = b; this.h = h;
    } catch (e) { console.warn('kıyı:', e.message); }
  }

  /** (x, y) dünya pikseli: 0 kara (ya da donmuş su), 1 su. Harita gelene dek her yer karadır */
  su(x, y) { YZ[4] = x; YZ[5] = y; return this.suB(); }

  /** su(YZ[4], YZ[5]) */
  suB() {
    const x = YZ[4], y = YZ[5], h = this.h, D = this.D;
    if (!h) return 0;
    const i = Math.round((x / M_X - D[0]) * D[2]), j = Math.round((y / M_Y + TABAN - D[1]) * D[3]);
    if (i < 0 || j < 0 || i >= this.w || j >= this.b) return 1;
    const v = h[j * this.w + i];
    return v === 2 || (v === 1 && !store.lakesFrozen) ? 1 : 0;
  }
}
