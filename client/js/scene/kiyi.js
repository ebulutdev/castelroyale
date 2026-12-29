// Suyun yeri: kuşbakışı efektleri suya basmasın. Haritanın yükseklik ızgarasından (su.js ve komutan gözüyle aynı kıyı) hücre başına bir bayt.
// Kayanın yeri de buradadır: karodaki kayalıklar harita paketindeki kaya listesiyle aynı yerdedir; ekranda kapladıkları yer aynı ızgaraya yazılır.
// Yarmanın yolu (yarmaYolu) sunucunun kuralıdır: kaya, su ve düşman duvarı durdurur.
// Ekrandaki sınırı gölgelendirici aynı derinlik dokusundan piksel piksel keser (worldfx.js → uSuMap); burası "bu noktada kara mı var" sorusunun yanıtıdır.
import { store } from '../store.js';
import { loadPack } from '../fp/kfp.js';
import { M_X, M_Y } from '../su.js';
import { YZ } from '../worldfx.js';
import { LX, LY } from '../fp/coords.js';
import { WORLD_SCALE } from './base.js';

const TABAN = -0.85;                     // su düzeyi (m): ekranda M_Y kadar aşağı kayar (su.js ile aynı)

const KOK2 = Math.SQRT1_2, ADIM = 8, TIK = 0.1, DUVAR = 129;                // TIK: sunucunun adımı, sn (net_config.js → tickMs) · DUVAR: sunucunun duvara yaklaşma payı, mantıksal birimin karesi (blitz.js → _findBlockingWall)
export const YOL_N = 24;                 // yarma yolunun aralık sayısı
const HAM = new Float64Array(400), son = { oran: 1, engel: false };

/** Kaya parçasının ölçüsü (doga_set.kfp → parts): yarıçap ve boy, m */
const olcu = (ad) => (ad.startsWith('kaya_') ? [0.50, 0.28] : ad.startsWith('dag_') ? [1.43, 0.90] : ad.startsWith('damar_') ? [2.3, 1.7] : null);

export class Kiyi {
  constructor() {
    this.ad = null; this.h = null; this.w = 0; this.b = 0; this.D = new Float64Array(4); this.k = null; this.T = null;
    this.tg = null; this.kapali = null; this.dag = null; this.gol = null;
  }

  /** Karede bir çağrılır; harita değişmediyse iş yapmaz */
  al(ad) { if (ad && ad !== this.ad) this._yukle(ad); }

  async _yukle(ad) {
    this.ad = ad; this.h = this.k = this.T = null;      // eski haritanın kıyısı ve kayaları yenisini beklerken etki kesmesin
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
      this._kayalar(M);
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

  /** Kayaların ekrandaki izi: k hücre başına 0..255, T toplam tablosu (kayaVar bir bakışta yanıtlar) */
  _kayalar(M) {
    const { w, b, D } = this, k = new Uint8Array(w * b), T = new Int32Array((w + 1) * (b + 1));
    for (const [ad, x, z, y, don, sx = 1, sy = 1, sz = 1] of [...(M.kaya || []), ...(M.ozel || [])]) {
      const O = olcu(ad);
      if (!O || O[0] * Math.max(sx, sz) < 0.4) continue;                     // çakıl boyundaki taş efekti kesmez
      const C = Math.cos(don), S = Math.sin(don), tepe = O[1] * sy, rx = O[0] * 0.90 * Math.sqrt(C * C * sx * sx + S * S * sz * sz), rz = O[0] * 0.80 * Math.sqrt(S * S * sx * sx + C * C * sz * sz) + 0.42 * tepe, m = z - y - 0.42 * tepe;      // 1 m yükseklik ekranda 1 m kuzeye kayar
      const i0 = Math.max(0, Math.floor((x - rx * 1.25 - D[0]) * D[2])), i1 = Math.min(w - 1, Math.ceil((x + rx * 1.25 - D[0]) * D[2])), j0 = Math.max(0, Math.floor((m - rz * 1.25 - D[1]) * D[3])), j1 = Math.min(b - 1, Math.ceil((m + rz * 1.25 - D[1]) * D[3]));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const a = (i / D[2] + D[0] - x) / rx, c = (j / D[3] + D[1] - m) / rz, v = (1.22 - Math.sqrt(a * a + c * c)) / 0.30 * 255;
        if (v > k[j * w + i]) k[j * w + i] = Math.min(255, v);
      }
    }
    for (let j = 0; j < b; j++) for (let i = 0, t = 0; i < w; i++) { if (k[j * w + i] > 20) t++; T[(j + 1) * (w + 1) + i + 1] = T[j * (w + 1) + i + 1] + t; }
    this.k = k; this.T = T;
  }

  /** Kaya payı 0..1 (yumuşak kenarlı); (YZ[4], YZ[5]) dünya pikseli */
  kayaB() {
    const k = this.k, D = this.D, w = this.w;
    if (!k) return 0;
    const u = (YZ[4] / M_X - D[0]) * D[2], v = (YZ[5] / M_Y - D[1]) * D[3], i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= w - 1 || j >= this.b - 1) return 0;
    const a = u - i, b = v - j, q = j * w + i;
    return ((k[q] * (1 - a) + k[q + 1] * a) * (1 - b) + (k[q + w] * (1 - a) + k[q + w + 1] * a) * b) / 255;
  }

  kaya(x, y) { YZ[4] = x; YZ[5] = y; return this.kayaB(); }

  /** Dikdörtgenin içinde kaya var mı (dünya pikseli) */
  kayaVar(x0, y0, x1, y1) {
    const T = this.T, D = this.D, w = this.w, b = this.b;
    if (!T) return false;
    const i0 = Math.max(0, Math.min(w, Math.floor((x0 / M_X - D[0]) * D[2]))), i1 = Math.max(0, Math.min(w, Math.ceil((x1 / M_X - D[0]) * D[2]) + 1)), j0 = Math.max(0, Math.min(b, Math.floor((y0 / M_Y - D[1]) * D[3]))), j1 = Math.max(0, Math.min(b, Math.ceil((y1 / M_Y - D[1]) * D[3]) + 1)), s = w + 1;
    return T[j1 * s + i1] - T[j0 * s + i1] - T[j1 * s + i0] + T[j0 * s + i0] > 0;
  }

  // ---- Yarmanın yolu ----

  _arazi() {
    const tg = store.terrainGrid;
    if (tg === this.tg) return;
    this.tg = tg; this.kapali = this.dag = this.gol = null;
    if (!tg) return;
    const ac = (b) => { if (!b) return null; const s = atob(b), o = new Uint8Array(tg.cols * tg.rows); for (let i = 0; i < o.length; i++) o[i] = (s.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1; return o; };
    this.dag = ac(tg.mountain); this.gol = ac(tg.lake); this.kapali = ac(tg.blocked);
  }

  /** Mantıksal (x, y) yürünür mü: dağ ve deniz her zaman, göl ve nehir donmadıkça kapalıdır (navgrid.js → isTerrainBlocked) */
  _acik(x, y) {
    const tg = this.tg;
    if (!tg) return true;
    const i = Math.max(0, Math.min(tg.rows - 1, Math.floor(y / tg.cell))) * tg.cols + Math.max(0, Math.min(tg.cols - 1, Math.floor(x / tg.cell)));
    if (this.kapali ? !this.kapali[i] : !this.dag?.[i] && !this.gol?.[i]) return true;
    return !!store.lakesFrozen && !this.dag?.[i] && (!!this.gol?.[i] || !this.su(x * WORLD_SCALE, y * WORLD_SCALE));
  }

  /** Yarmayı yapanın düşmanının duvarı (yapan rakipse bizimki) */
  _duvar(x, y, sahip) {
    const P = store.players, t = P?.[sahip]?.teamId;
    for (const s of store.structures || []) {
      if (s.code > 2 || s.ownerId === sahip || (t && P?.[s.ownerId]?.teamId === t)) continue;
      const a = x - (s.gx - s.gy) * KOK2 * LX, b = y - (s.gx + s.gy) * KOK2 * LY;
      if (a * a + b * b < DUVAR) return true;
    }
    return false;
  }

  /**
   * Komutanın dalışta izleyeceği yol (server/heroes/abilities.js → tickDash, blitz.js → _stepUnit; nişanın hesabı: nisan.js → dalis).
   * (x, y) dünya pikseli, (mx, my) metre uzayında yön, menzil m, hiz m/sn. P'ye YOL_N + 1 nokta (dünya pikseli) yazar: eşit süreyle dizilir. Dönen: oran (menzilin yürünen payı), engel (erken durdu)
   */
  yarmaYolu(P, x, y, mx, my, menzil, hiz, sahip) {
    this._arazi();
    const kx = mx * LX, ky = my * LY, k = Math.sqrt(kx * kx + ky * ky) || 1, ux = kx / k, uy = ky / k, tam = menzil * k, pay = hiz * k * TIK * (store.timeScale || 1);
    let X = x / WORLD_SCALE, Y = y / WORLD_SCALE, kal = tam, tik = 0, n = 1;
    HAM[0] = X; HAM[1] = Y; HAM[2] = 0; son.engel = false;
    while (kal > 0.01 && n < 130) {
      if (tik < 0.01) tik = pay;                          // sunucu her tikte kalan yolu ince adımlara böler: durduğu yer buna bağlıdır
      const s = Math.min(ADIM, kal, tik); let a = X + ux * s, b = Y + uy * s;
      if (this._duvar(a, b, sahip)) { son.engel = true; break; }
      if (!this._acik(a, b)) {
        if (this._acik(a, Y)) b = Y; else if (this._acik(X, b)) a = X; else { son.engel = true; break; }
        if (Math.sqrt((a - X) * (a - X) + (b - Y) * (b - Y)) < s * 0.4) { son.engel = true; break; }
      }
      X = a; Y = b; kal -= s; tik -= s; HAM[n * 3] = X; HAM[n * 3 + 1] = Y; HAM[n * 3 + 2] = tam - kal; n++;
    }
    const L = HAM[n * 3 - 1];
    for (let i = 0, j = 0; i <= YOL_N; i++) {
      const h = L * i / YOL_N;
      while (j < n - 2 && HAM[j * 3 + 5] < h) j++;
      const q = n < 2 ? 0 : Math.min(1, Math.max(0, (h - HAM[j * 3 + 2]) / (HAM[j * 3 + 5] - HAM[j * 3 + 2] || 1))), e = n < 2 ? 0 : 3;
      P[i * 2] = (HAM[j * 3] + (HAM[j * 3 + e] - HAM[j * 3]) * q) * WORLD_SCALE; P[i * 2 + 1] = (HAM[j * 3 + 1] + (HAM[j * 3 + 1 + e] - HAM[j * 3 + 1]) * q) * WORLD_SCALE;
    }
    son.oran = L / tam;
    return son;
  }
}
