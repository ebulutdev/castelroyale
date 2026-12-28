// Emir gösteriminin yolu: ordunun hedefe hangi geçitten, hangi köprüden gideceği. Yalnız görüntü içindir; gerçek yolu sunucu çizer (server/navgrid.js).
// Izgara store.terrainGrid'den gelir (sunucunun son engel katmanı); bedeller onunkiyle aynıdır: engel kenarı 2,2 · sahipsiz bölge +0,6 · düşman bölgesi +20 (çıkılan ve varılan düşman bölgesi +2). Karakol kilidi de uygulanır (gates.js).
// Arama kareye bölünür: baslat() ile kurulur, adim(n) en çok n hücre açar. Diziler harita başına bir kez ayrılır.
import { store } from '../store.js';
import { WORLD_SCALE } from './base.js';
import { gateTable } from '../gates.js';

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], DU = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
export const YOL_NOKTA = 48;

export class Rota {
  constructor(scene) { this.scene = scene; this.tg = null; this.don = false; this.sira = 0; this.sahip = null; this.yigin = 0; this.ham = new Float32Array(YOL_NOKTA * 2); this.ara = new Float32Array(YOL_NOKTA * 2); this.gecen = new Set(); }

  /** Izgarayı hazırlar (maç başında ve göller donunca). Döner: kullanılabilir mi */
  kur() {
    const tg = store.terrainGrid;
    if (!tg?.blocked) return false;
    if (this.tg === tg && this.don === !!store.lakesFrozen) return true;
    const n = tg.cols * tg.rows, s = atob(tg.blocked), g = store.lakesFrozen && tg.lake ? atob(tg.lake) : '', B = this.tg === tg ? this.bedel : new Uint8Array(n), C = tg.cols;
    for (let i = 0; i < n; i++) B[i] = (s.charCodeAt(i >> 3) >> (7 - (i & 7)) & 1) && !(g && g.charCodeAt(i >> 3) >> (7 - (i & 7)) & 1) ? 0 : 1;
    for (let y = 1; y < tg.rows - 1; y++) for (let x = 1; x < C - 1; x++) {
      const i = y * C + x;
      if (B[i] && !(B[i - 1] && B[i + 1] && B[i - C] && B[i + C] && B[i - C - 1] && B[i - C + 1] && B[i + C - 1] && B[i + C + 1])) B[i] = 2;
    }
    if (this.tg !== tg) { this.g = new Float32Array(n); this.once = new Int32Array(n); this.gor = new Uint32Array(n); this.bitti = new Uint32Array(n); this.bolge = new Int16Array(n).fill(-2); this.yk = new Int32Array(n * 3); this.yf = new Float32Array(n * 3); this.sira = 0; }
    this.tg = tg; this.don = !!store.lakesFrozen; this.bedel = B;
    if (this.sahip) { this.sahip.bekler = true; this.sahip = null; }                   // süren arama yeni araziyle baştan başlar (emir.js → _yolSira)
    return true;
  }

  hucre(wx, wy) { const t = this.tg, x = Math.floor(wx / WORLD_SCALE / t.cell), y = Math.floor(wy / WORLD_SCALE / t.cell); return x < 0 || y < 0 || x >= t.cols || y >= t.rows ? -1 : y * t.cols + x; }

  /** Dünya pikselinde yürünemez yer mi (ızgara yoksa hayır) */
  kapali(wx, wy) { if (!this.tg) return false; const i = this.hucre(wx, wy); return i < 0 || !this.bedel[i]; }

  /** İki nokta arası engelsiz mi. pay: engel kenarından da geçmesin */
  acik(x0, y0, x1, y1, pay = false) {
    const t = this.tg; if (!t) return true;
    const h = t.cell * WORLD_SCALE, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / h * 2.2);
    for (let i = 1; i < n; i++) { const k = this.hucre(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); if (k < 0 || !this.bedel[k] || (pay && this.bedel[k] > 1)) return false; }
    return true;
  }

  /** Düz hat düşman toprağına (yolun zaten geçtiği bölgeler dışında) ve kilitli geçişe girmiyor mu */
  _temiz(x0, y0, x1, y1) {
    const h = this.tg.cell * WORLD_SCALE, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / h), G = gateTable(), N = store.continent?.zones?.length || 0, ZO = store.zoneOwners || []; let o = -1;
    for (let i = 0; i <= n; i++) {
      const k = this.hucre(x0 + (x1 - x0) * i / (n || 1), y0 + (y1 - y0) * i / (n || 1)), z = k < 0 ? -1 : this._bolge(k); if (z < 0 || z === o) continue;
      if ((G && o >= 0 && G[o * N + z]) || (!this.gecen.has(z) && this.scene._isHostileOwner(ZO[z]))) return false;
      o = z;
    }
    return true;
  }

  /** Yakındaki yürünür hücre (dağa tıklanınca etek) */
  _yakin(i) {
    if (i < 0) return -1; const C = this.tg.cols, R = this.tg.rows, X = i % C, Y = (i / C) | 0;
    if (this.bedel[i]) return i;
    for (let r = 1; r < 20; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) { const x = X + dx, y = Y + dy; if (x >= 0 && y >= 0 && x < C && y < R && this.bedel[y * C + x]) return y * C + x; }
    return -1;
  }

  /** is: { P, pn } dolduracak kayıt. Döner: true: yol hemen hazır (düz) */
  baslat(is, x0, y0, x1, y1) {
    is.P[0] = x0; is.P[1] = y0; is.P[2] = x1; is.P[3] = y1; is.pn = 2;
    if (!this.kur()) return true;
    this.zA = this._bolge(Math.max(0, this.hucre(x0, y0))); this.zB = this._bolge(Math.max(0, this.hucre(x1, y1))); this.gecen.clear(); this.gecen.add(this.zA).add(this.zB);
    if (this.acik(x0, y0, x1, y1) && this._temiz(x0, y0, x1, y1)) return true;
    const a = this._yakin(this.hucre(x0, y0)), b = this._yakin(this.hucre(x1, y1));
    if (a < 0 || b < 0 || a === b) return true;
    this.sahip = is; this.a = a; this.b = b; this.bx = b % this.tg.cols; this.by = (b / this.tg.cols) | 0; this.yigin = 0; this.acilan = 0; this.sira++;
    this.zA = this._bolge(a); this.zB = this._bolge(b); this.kilit = gateTable(); this.zn = store.continent?.zones?.length || 0;
    this.g[a] = 0; this.once[a] = -1; this.gor[a] = this.sira; this._it(a, 0);
    return false;
  }

  _bolge(i) { let z = this.bolge[i]; if (z === -2) { const h = this.tg.cell * WORLD_SCALE; z = this.bolge[i] = this.scene.hitTestZone((i % this.tg.cols + .5) * h, (((i / this.tg.cols) | 0) + .5) * h); } return z; }

  _it(i, f) { const K = this.yk, F = this.yf; let n = this.yigin++; while (n) { const p = (n - 1) >> 1; if (F[p] <= f) break; K[n] = K[p]; F[n] = F[p]; n = p; } K[n] = i; F[n] = f; }

  _cek() {
    const K = this.yk, F = this.yf, ilk = K[0], n = --this.yigin, k = K[n], f = F[n]; let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && F[c + 1] < F[c]) c++; if (F[c] >= f) break; K[i] = K[c]; F[i] = F[c]; i = c; }
    K[i] = k; F[i] = f; return ilk;
  }

  /** En çok n hücre açar; yol bitince (ya da bulunamayınca) işin P'sini yazar. Döner: süren arama yok */
  adim(n) {
    const is = this.sahip; if (!is) return true;
    const { g, once, gor, bitti, bedel, sira, kilit, zn } = this, ucuz = this.zA === this.zB ? 0 : 2, C = this.tg.cols, R = this.tg.rows, ZO = store.zoneOwners || [];
    while (n-- > 0 && this.yigin) {
      const i = this._cek();
      if (bitti[i] === sira) continue;
      bitti[i] = sira;
      if (i === this.b) { this._yaz(is); this.sahip = null; return true; }
      if (++this.acilan > 60000) break;
      const x = i % C, y = (i / C) | 0, zi = kilit ? this._bolge(i) : -1;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], ny = y + DY[d], j = ny * C + nx;
        if (nx < 0 || ny < 0 || nx >= C || ny >= R || bitti[j] === sira || !bedel[j] || (d > 3 && (!bedel[y * C + nx] || !bedel[ny * C + x]))) continue;
        const z = this._bolge(j); if (kilit && zi >= 0 && z >= 0 && z !== zi && kilit[zi * zn + z]) continue;
        const o = z < 0 ? store.myPlayerId : ZO[z], uc = z === this.zA || z === this.zB, ek = !o ? (uc ? 0 : .6) : this.scene._isHostileOwner(o) ? (uc ? ucuz : 20) : 0;
        const t = g[i] + DU[d] * ((bedel[j] > 1 ? 2.2 : 1) + ek);
        if (gor[j] === sira && t >= g[j]) continue;
        gor[j] = sira; g[j] = t; once[j] = i;
        const ax = Math.abs(nx - this.bx), ay = Math.abs(ny - this.by);
        if (this.yigin < this.yk.length) this._it(j, t + Math.max(ax, ay) + .4142 * Math.min(ax, ay));
      }
    }
    if (this.yigin && this.acilan <= 60000) return false;
    this.sahip = null; return true;                      // yol yok: düz hat kalır
  }

  /** Hücre zincirini gergin ipe çevirir, köşelerini yuvarlar */
  _yaz(is) {
    const h = this.tg.cell * WORLD_SCALE, C = this.tg.cols, H = this.ham, P = is.P, sx = P[0], sy = P[1], ex = P[2], ey = P[3]; let n = 0;
    const X = (i) => (i % C + .5) * h, Y = (i) => (((i / C) | 0) + .5) * h;
    for (let i = this.once[this.b]; i >= 0; i = this.once[i]) this.gecen.add(this._bolge(i));
    const gorur = (a, b, i, pay) => this.acik(a, b, X(i), Y(i), pay) && this._temiz(X(i), Y(i), a, b);
    H[0] = ex; H[1] = ey; n = 1;                         // sondan başa: çapadan görülen en uzak hücreye kadar atla
    for (let i = this.once[this.b], son = this.b, cx = ex, cy = ey; i >= 0 && n < 22; i = this.once[i]) { if (!gorur(cx, cy, i, true) && !(son === this.b && gorur(cx, cy, i, false))) { cx = H[n * 2] = X(son); cy = H[n * 2 + 1] = Y(son); n++; } son = i; }
    H[n * 2] = sx; H[n * 2 + 1] = sy; n++;
    for (let i = 0; i < n; i++) { P[i * 2] = H[(n - 1 - i) * 2]; P[i * 2 + 1] = H[(n - 1 - i) * 2 + 1]; }
    for (let tur = 0; tur < 2 && n * 2 <= YOL_NOKTA && n > 2; tur++) {      // Chaikin
      const Q = this.ara; let m = 0; Q[m++] = P[0]; Q[m++] = P[1];
      for (let i = 0; i < n - 1; i++) { const a = i * 2, l = i ? .25 : 0, r = i < n - 2 ? .75 : 1; if (l) { Q[m++] = P[a] + (P[a + 2] - P[a]) * l; Q[m++] = P[a + 1] + (P[a + 3] - P[a + 1]) * l; } if (r < 1) { Q[m++] = P[a] + (P[a + 2] - P[a]) * r; Q[m++] = P[a + 1] + (P[a + 3] - P[a + 1]) * r; } }
      Q[m++] = P[n * 2 - 2]; Q[m++] = P[n * 2 - 1]; n = m >> 1; P.set(Q);
    }
    is.pn = n;
  }
}
