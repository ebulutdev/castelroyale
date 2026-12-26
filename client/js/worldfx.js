// Kuşbakışının anlık çizim ve havuz altyapısı. Karede ve olayda bellek ayırmaz.
//   • QuadGfx  – Phaser.Graphics'in yerine geçer (aynı çağrılar). Graphics her karede yolu yeniden üçgenler ve komut başına
//                nesne üretir (yoğun savaşta ~9 MB/kare); bu, üçgenleri kendi dizisine bir kez yazar, çizerken yalnız kopyalar.
//                clear() çağrılmadıkça içerik durur: duran çizimde (kıyı, sınır) karede hiç hesap yapılmaz.
//                Ek olarak yazı, ok ve yumuşak ışık: text(), sprite(), glow(). Hepsi tek dokudan, tek çizim çağrısında.
//   • FxGfx    – yetenek efektleri: iki doku sayfasındaki klipler (toz, duman, alev, şimşek…), iki kare arası yumuşak geçişle.
//                Madde ve ışık aynı pakette gider: ışıkta alfa küçülür, (ONE, 1 − alfa) karışımı toplamaya döner. Katman başına tek çizim çağrısı.
//   • SlotPool – sabit sayıda kalıcı nesne; doluysa en eskisi geri kullanılır (birinci şahıstaki eşi: fp/mathpool.js → Pool).

// ---------------------------------------------------------------- havuz

/**
 * const oklar = new SlotPool(160, () => ({ x: 0, y: 0, t: 0, dur: 0 }));   // alanların HEPSİ baştan yazılır: biçim değişmesin
 * const s = oklar.take(); s.x = …; s.t = 0;                               // boş yuva, yoksa en eskisi (s.live hâlâ true ise üstüne yazılıyor)
 * for (let i = 0; i < oklar.cap; i++) { const s = oklar.items[i]; if (!s.live) continue; … if (bitti) oklar.drop(s); }
 */
export class SlotPool {
  constructor(cap, make) {
    this.cap = cap;
    this.count = 0;            // yaşayan sayısı: 0 ise döngüye girme
    this.items = Array.from({ length: cap }, (_, i) => { const s = make(i); s.live = false; return s; });
    this._next = 0;
  }

  take() {
    const s = this.items[this._next];
    this._next = this._next + 1 === this.cap ? 0 : this._next + 1;
    if (!s.live) { s.live = true; this.count++; }
    return s;
  }

  drop(s) { if (s.live) { s.live = false; this.count--; } }

  clear() { for (let i = 0; i < this.cap; i++) this.items[i].live = false; this.count = 0; }
}

// ---------------------------------------------------------------- doku: beyaz, daire, ışık, ok, yazı

const SIZE = 512, DISC = 128, EM = 26, ROW = 36, KEY = 'fxquads';
const FONT = `800 ${EM}px Manrope, -apple-system, sans-serif`;
// Doku yerleri (piksel): x, y, en, boy
const CELL = { disc: [0, 0, DISC, DISC], glow: [DISC, 0, DISC, DISC], arrow: [256, 8, 96, 16], fire: [256, 32, 96, 16], white: [500, 4, 4, 4] };
const uv = (c) => [c[0] / SIZE, c[1] / SIZE, (c[0] + c[2]) / SIZE, (c[1] + c[3]) / SIZE];
const UV = {};
for (const k in CELL) UV[k] = new Float32Array(uv(CELL[k]));
const WU = 502 / SIZE, WV = 6 / SIZE;         // düz renk: beyaz karenin ortası
// Harf: sayfa kodu → sıra; ölçüler sıra × [u0, v0, u1, v1, en(em)]
const glyphOf = new Map(), glyphs = new Float32Array(256 * 5);
let pen = null, sheet = null;

function drawGlyph(code) {
  const g = sheet.context, ch = String.fromCharCode(code), w = Math.ceil(g.measureText(ch).width), full = w + 8;
  if (pen.x + full > SIZE) { pen.x = 0; pen.y += ROW; }
  if (pen.y + ROW > SIZE || glyphOf.size >= 256) { glyphOf.set(code, 0); return 0; }   // sayfa dolu: boşluk
  const i = glyphOf.size, o = i * 5;
  g.strokeText(ch, pen.x + 4, pen.y + ROW / 2);
  g.fillText(ch, pen.x + 4, pen.y + ROW / 2);
  glyphs[o] = pen.x / SIZE; glyphs[o + 1] = pen.y / SIZE; glyphs[o + 2] = (pen.x + full) / SIZE; glyphs[o + 3] = (pen.y + ROW) / SIZE; glyphs[o + 4] = w / EM;
  pen.x += full;
  glyphOf.set(code, i);
  return i;
}

function drawSheet() {
  const g = sheet.context;
  g.clearRect(0, 0, SIZE, SIZE);
  g.fillStyle = '#fff';
  g.fillRect(496, 0, 16, 16);
  g.beginPath(); g.arc(DISC / 2, DISC / 2, DISC / 2 - 2, 0, 7); g.fill();
  const r = g.createRadialGradient(DISC * 1.5, DISC / 2, 0, DISC * 1.5, DISC / 2, DISC / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(DISC, 0, DISC, DISC);
  // Ok: uç sağda. Tüy, gövde, demir uç (ateşli okta alev)
  for (const [y, tip, fire] of [[16, '#e8eef4', false], [40, '#ffb040', true]]) {
    g.fillStyle = '#d9cdb4';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(258, y + s * 6); g.lineTo(270, y + s * 6); g.lineTo(280, y); g.lineTo(264, y); g.fill(); }
    g.fillStyle = '#74492a'; g.fillRect(260, y - 1.8, 76, 3.6);
    g.fillStyle = tip;
    if (fire) { g.beginPath(); g.ellipse(340, y, 11, 6.5, 0, 0, 7); g.fill(); g.fillStyle = '#fff0c0'; g.beginPath(); g.ellipse(343, y, 6, 3.4, 0, 0, 7); g.fill(); }
    else { g.beginPath(); g.moveTo(351, y); g.lineTo(334, y - 5); g.lineTo(337, y); g.lineTo(334, y + 5); g.fill(); }
  }
  g.font = FONT; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#09121d'; g.fillStyle = '#fff';
  pen = { x: 0, y: DISC + 4 };
  const seen = glyphOf.size ? [...glyphOf.keys()] : [];
  glyphOf.clear();
  drawGlyph(32);
  for (const ch of '0123456789+-−·!.,:%/()’ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZabcçdefgğhıijklmnoöpqrsştuüvwxyz') if (!glyphOf.has(ch.charCodeAt(0))) drawGlyph(ch.charCodeAt(0));
  for (const c of seen) if (!glyphOf.has(c)) drawGlyph(c);
  sheet.refresh();
}

/** Ortak doku; sahne yeniden kurulsa da bir kez çizilir */
function useSheet(scene) {
  if (scene.textures.exists(KEY)) return;
  sheet = scene.textures.createCanvas(KEY, SIZE, SIZE);
  glyphOf.clear();
  drawSheet();
  // Yazı tipi sonradan gelirse harfler yeniden çizilir
  if (document.fonts && !document.fonts.check(FONT)) document.fonts.load(FONT).then((f) => { if (f.length && scene.textures.exists(KEY)) drawSheet(); }, () => {});
}

const glyphIndex = (code) => {
  const i = glyphOf.get(code);
  if (i !== undefined) return i;
  const n = drawGlyph(code);
  sheet.refresh();
  return n;
};

// ---------------------------------------------------------------- anlık çizim

const RING = 64, COS = new Float64Array(RING + 1), SIN = new Float64Array(RING + 1);
for (let i = 0; i <= RING; i++) { COS[i] = Math.cos(i / RING * Math.PI * 2); SIN[i] = Math.sin(i / RING * Math.PI * 2); }
const MAX_PATH = 1024;
const STEP = 5;                               // köşe: x, y, u, v, renk
const Base = Phaser.GameObjects.Graphics;
const tint = (rgb, a) => ((((a < 0 ? 0 : a > 1 ? 255 : a * 255) & 255) << 24) | rgb) >>> 0;

/**
 * const g = new QuadGfx(scene, 8500);        // sahneye kendisi eklenir
 * g.clear(); g.fillStyle(0xff0000, 0.5).fillRect(x, y, w, h);
 * Graphics'ten farkı: dönüşüm yığını (save/translate/rotate) ve degrade yok. WebGL yoksa kendiliğinden Graphics gibi çalışır.
 */
export class QuadGfx extends Base {
  constructor(scene, depth = 0) {
    super(scene);                             // kurucu fillStyle/lineStyle çağırır: this.V yokken üst sınıfa düşer
    this.quads = true;
    this.V = null;
    if (scene.renderer.gl) {
      useSheet(scene);
      this.alloc(1536);
      this.n = 0;                             // köşe sayısı
      this.col = new Uint32Array(2);          // dolgu, çizgi
      this.wid = new Float64Array([1]);       // çizgi kalınlığı (ondalıklı alan yazmak bellek ayırmasın)
      this.P = new Float32Array(MAX_PATH * 2);
      this.pn = 0;                            // yol noktası
      this.sub = new Int32Array(65);          // alt yolların başlangıçları
      this.sn = 0;
      this.closed = 0;                        // bit: kapatılmış alt yol
    }
    this.setDepth(depth);
    scene.add.existing(this);
  }

  alloc(cap) {
    const V = new Float32Array(cap * STEP);
    if (this.V) V.set(this.V);
    this.V = V; this.T = new Uint32Array(V.buffer); this.cap = cap;
  }

  /** k köşelik yer aç; ilk köşenin dizideki yerini döner */
  _room(k) {
    const at = this.n;
    this.n = at + k;
    if (this.n > this.cap) this.alloc(Math.max(this.cap * 2, this.n));
    return at * STEP;
  }

  clear() {
    if (!this.V) return super.clear();
    this.n = this.pn = this.sn = this.closed = 0;
    return this;
  }

  fillStyle(c, a = 1) {
    if (!this.V) return super.fillStyle(c, a);
    this.col[0] = tint(c, a);
    return this;
  }

  lineStyle(w, c, a = 1) {
    if (!this.V) return super.lineStyle(w, c, a);
    this.wid[0] = w; this.col[1] = tint(c, a);
    return this;
  }

  // ---- Temel parçalar (k: 0 dolgu, 1 çizgi rengi) ----

  _tri(ax, ay, bx, by, cx, cy, k) {
    const o = this._room(3), V = this.V, T = this.T, t = this.col[k];
    V[o] = ax; V[o + 1] = ay; V[o + 5] = bx; V[o + 6] = by; V[o + 10] = cx; V[o + 11] = cy;
    for (let i = o; i < o + 15; i += 5) { V[i + 2] = WU; V[i + 3] = WV; T[i + 4] = t; }
  }

  /** a-b-c-d sırayla çevre */
  _quad(ax, ay, bx, by, cx, cy, dx, dy, k) {
    const o = this._room(6), V = this.V, T = this.T, t = this.col[k];
    V[o] = V[o + 15] = ax; V[o + 1] = V[o + 16] = ay; V[o + 5] = bx; V[o + 6] = by;
    V[o + 10] = V[o + 20] = cx; V[o + 11] = V[o + 21] = cy; V[o + 25] = dx; V[o + 26] = dy;
    for (let i = o; i < o + 30; i += 5) { V[i + 2] = WU; V[i + 3] = WV; T[i + 4] = t; }
  }

  /** Dokulu dikdörtgen: merkez, yarı eksenler (hx, hy) ve (kx, ky) */
  _cell(c, x, y, hx, hy, kx, ky, k) {
    const o = this._room(6), V = this.V, T = this.T, t = this.col[k], u0 = c[0], v0 = c[1], u1 = c[2], v1 = c[3];
    V[o] = V[o + 15] = x - hx - kx; V[o + 1] = V[o + 16] = y - hy - ky; V[o + 2] = V[o + 17] = u0; V[o + 3] = V[o + 18] = v0;
    V[o + 5] = x + hx - kx; V[o + 6] = y + hy - ky; V[o + 7] = u1; V[o + 8] = v0;
    V[o + 10] = V[o + 20] = x + hx + kx; V[o + 11] = V[o + 21] = y + hy + ky; V[o + 12] = V[o + 22] = u1; V[o + 13] = V[o + 23] = v1;
    V[o + 25] = x - hx + kx; V[o + 26] = y - hy + ky; V[o + 27] = u0; V[o + 28] = v1;
    for (let i = o + 4; i < o + 30; i += 5) T[i] = t;
  }

  // ---- Graphics ile aynı çağrılar ----

  fillRect(x, y, w, h) {
    if (!this.V) return super.fillRect(x, y, w, h);
    this._quad(x, y, x + w, y, x + w, y + h, x, y + h, 0);
    return this;
  }

  strokeRect(x, y, w, h) {
    if (!this.V) return super.strokeRect(x, y, w, h);
    const e = this.wid[0] / 2, x1 = x + w, y1 = y + h;
    this._quad(x - e, y - e, x1 + e, y - e, x1 + e, y + e, x - e, y + e, 1);
    this._quad(x - e, y1 - e, x1 + e, y1 - e, x1 + e, y1 + e, x - e, y1 + e, 1);
    this._quad(x - e, y + e, x + e, y + e, x + e, y1 - e, x - e, y1 - e, 1);
    this._quad(x1 - e, y + e, x1 + e, y + e, x1 + e, y1 - e, x1 - e, y1 - e, 1);
    return this;
  }

  fillTriangle(ax, ay, bx, by, cx, cy) {
    if (!this.V) return super.fillTriangle(ax, ay, bx, by, cx, cy);
    this._tri(ax, ay, bx, by, cx, cy, 0);
    return this;
  }

  lineBetween(ax, ay, bx, by) {
    if (!this.V) return super.lineBetween(ax, ay, bx, by);
    const dx = bx - ax, dy = by - ay, k = this.wid[0] / 2 / (Math.sqrt(dx * dx + dy * dy) || 1), nx = -dy * k, ny = dx * k;
    this._quad(ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny, 1);
    return this;
  }

  fillCircle(x, y, r) {
    if (!this.V) return super.fillCircle(x, y, r);
    return this.fillEllipse(x, y, r * 2, r * 2);
  }

  fillEllipse(x, y, w, h, smoothness) {
    if (!this.V) return super.fillEllipse(x, y, w, h, smoothness);
    const rx = w / 2, ry = h / 2;
    if (rx < 110) { const k = DISC / (DISC - 4); this._cell(UV.disc, x, y, rx * k, 0, 0, ry * k, 0); return this; }
    for (let i = 0; i < RING; i += 2) this._tri(x, y, x + COS[i] * rx, y + SIN[i] * ry, x + COS[i + 2] * rx, y + SIN[i + 2] * ry, 0);   // çok büyükte doku kenarı bulanır
    return this;
  }

  strokeCircle(x, y, r) {
    if (!this.V) return super.strokeCircle(x, y, r);
    return this.strokeEllipse(x, y, r * 2, r * 2);
  }

  strokeEllipse(x, y, w, h, smoothness) {
    if (!this.V) return super.strokeEllipse(x, y, w, h, smoothness);
    const e = this.wid[0] / 2, ax = w / 2 + e, ay = h / 2 + e, bx = Math.max(0, w / 2 - e), by = Math.max(0, h / 2 - e), s = w > 240 ? 1 : 2;
    for (let i = 0; i < RING; i += s) {
      const c = COS[i], n = SIN[i], c1 = COS[i + s], n1 = SIN[i + s];
      this._quad(x + c * ax, y + n * ay, x + c1 * ax, y + n1 * ay, x + c1 * bx, y + n1 * by, x + c * bx, y + n * by, 1);
    }
    return this;
  }

  beginPath() {
    if (!this.V) return super.beginPath();
    this.pn = this.sn = this.closed = 0;
    return this;
  }

  moveTo(x, y) {
    if (!this.V) return super.moveTo(x, y);
    if (this.sn < 64) this.sub[this.sn++] = this.pn;
    return this.lineTo(x, y);
  }

  lineTo(x, y) {
    if (!this.V) return super.lineTo(x, y);
    if (!this.sn) this.sub[this.sn++] = 0;
    if (this.pn < MAX_PATH) { this.P[this.pn * 2] = x; this.P[this.pn * 2 + 1] = y; this.pn++; }
    return this;
  }

  arc(x, y, r, a0, a1, ccw = false, overshoot = 0) {
    if (!this.V) return super.arc(x, y, r, a0, a1, ccw, overshoot);
    let d = a1 - a0;
    if (ccw) { if (d < -Math.PI * 2) d = -Math.PI * 2; else if (d > 0) d = -Math.PI * 2 + d % (Math.PI * 2); }
    else if (d > Math.PI * 2) d = Math.PI * 2; else if (d < 0) d = Math.PI * 2 + d % (Math.PI * 2);
    const n = Math.max(2, Math.ceil(Math.abs(d) / 0.19));
    for (let i = 0; i <= n; i++) { const a = a0 + d * i / n; this.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    return this;
  }

  closePath() {
    if (!this.V) return super.closePath();
    if (this.sn && this.sn < 32) this.closed |= 1 << (this.sn - 1);
    return this;
  }

  strokePath() {
    if (!this.V) return super.strokePath();
    for (let s = 0; s < this.sn; s++) this._stroke(this.sub[s], s + 1 < this.sn ? this.sub[s + 1] : this.pn, s < 32 && (this.closed & (1 << s)) !== 0);
    return this;
  }

  fillPath() {
    if (!this.V) return super.fillPath();
    for (let s = 0; s < this.sn; s++) this._fill(this.sub[s], s + 1 < this.sn ? this.sub[s + 1] : this.pn);
    return this;
  }

  stroke() { return this.strokePath(); }
  fill() { return this.fillPath(); }

  /** Köşeleri birleşik (gönyeli) çizgi */
  _stroke(from, to, closed) {
    const P = this.P, w = this.wid[0] / 2;
    if (closed && to - from > 2 && P[from * 2] === P[to * 2 - 2] && P[from * 2 + 1] === P[to * 2 - 1]) to--;
    const n = to - from;
    if (n < 2) return;
    let lx = 0, ly = 0, rx = 0, ry = 0;
    for (let i = 0; i <= (closed ? n : n - 1); i++) {
      const j = (from + i % n) * 2, a = (from + (i === 0 ? (closed ? n - 1 : 0) : i - 1)) * 2, b = (from + (i >= n - 1 ? (closed ? (i + 1) % n : n - 1) : i + 1)) * 2;
      const x = P[j], y = P[j + 1];
      let ux = x - P[a], uy = y - P[a + 1], vx = P[b] - x, vy = P[b + 1] - y;
      const ul = Math.sqrt(ux * ux + uy * uy), vl = Math.sqrt(vx * vx + vy * vy);
      if (ul > 0) { ux /= ul; uy /= ul; } else if (vl > 0) { ux = vx / vl; uy = vy / vl; }
      if (vl > 0) { vx /= vl; vy /= vl; } else { vx = ux; vy = uy; }
      let nx = -(uy + vy), ny = ux + vx;
      const nl = Math.sqrt(nx * nx + ny * ny);
      if (nl < 1e-3) { nx = -uy; ny = ux; } else { nx /= nl; ny /= nl; }
      const m = w / Math.max(0.45, nx * -uy + ny * ux), ax = x + nx * m, ay = y + ny * m, bx = x - nx * m, by = y - ny * m;
      if (i) this._quad(lx, ly, ax, ay, bx, by, rx, ry, 1);
      lx = ax; ly = ay; rx = bx; ry = by;
    }
  }

  /** Dışbükeyse yelpaze; değilse kulak kesme (yalnız o zaman bellek ayırır, duran çizim içindir) */
  _fill(from, to) {
    const P = this.P, n = to - from;
    if (n < 3) return;
    let sign = 0, convex = true;
    for (let i = 0; i < n && convex; i++) {
      const a = (from + i) * 2, b = (from + (i + 1) % n) * 2, c = (from + (i + 2) % n) * 2;
      const z = (P[b] - P[a]) * (P[c + 1] - P[b + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[b]);
      if (Math.abs(z) < 1e-6) continue;
      if (!sign) sign = Math.sign(z); else if (Math.sign(z) !== sign) convex = false;
    }
    const f = from * 2;
    if (convex) { for (let i = 1; i < n - 1; i++) this._tri(P[f], P[f + 1], P[f + i * 2], P[f + i * 2 + 1], P[f + i * 2 + 2], P[f + i * 2 + 3], 0); return; }
    const t = Phaser.Geom.Polygon.Earcut(Array.from(P.subarray(f, to * 2)));
    for (let i = 0; i < t.length; i += 3) this._tri(P[f + t[i] * 2], P[f + t[i] * 2 + 1], P[f + t[i + 1] * 2], P[f + t[i + 1] * 2 + 1], P[f + t[i + 2] * 2], P[f + t[i + 2] * 2 + 1], 0);
  }

  _points(pts, end) {
    this.beginPath();
    for (let i = 0; i < end; i++) this.lineTo(pts[i].x, pts[i].y);
  }

  fillPoints(pts, closeShape, closePath, endIndex = pts.length) {
    if (!this.V) return super.fillPoints(pts, closeShape, closePath, endIndex);
    this._points(pts, endIndex);
    return this.fillPath();
  }

  strokePoints(pts, closeShape, closePath, endIndex = pts.length) {
    if (!this.V) return super.strokePoints(pts, closeShape, closePath, endIndex);
    this._points(pts, endIndex);
    if (closeShape || closePath) this.closePath();
    return this.strokePath();
  }

  // ---- Graphics'te olmayanlar (dolgu rengiyle) ----

  /** Kenarı yumuşak ışık lekesi */
  glow(x, y, w, h) {
    if (this.V) this._cell(UV.glow, x, y, w / 2, 0, 0, h / 2, 0);
    return this;
  }

  /** Dokudaki parça ('arrow' | 'fire'): (x, y) sağ ucu, ang yönü, len boyu. Beyaz dolguyla kendi renginde çizilir */
  sprite(name, x, y, ang, len) {
    if (!this.V) return this;
    const c = CELL[name], hx = Math.cos(ang) * len / 2, hy = Math.sin(ang) * len / 2, k = c[3] / c[2];
    this._cell(UV[name], x - hx, y - hy, hx, hy, -hy * k, hx * k, 0);
    return this;
  }

  /** Ortalanmış tek satır yazı; boy piksel (dünya birimi). Bilinmeyen harf ilk görüldüğünde dokuya eklenir */
  text(str, x, y, size) {
    if (!this.V) return this;
    let w = 0;
    for (let i = 0; i < str.length; i++) w += glyphs[glyphIndex(str.charCodeAt(i)) * 5 + 4];
    const k = size / EM, pad = 4 * k, hh = ROW / 2 * k;
    let at = x - w * size / 2;
    for (let i = 0; i < str.length; i++) {
      const g = glyphIndex(str.charCodeAt(i)) * 5, gw = glyphs[g + 4] * size;
      if (g) {
        const o = this._room(6), V = this.V, T = this.T, t = this.col[0], x0 = at - pad, x1 = at + gw + pad;
        V[o] = V[o + 15] = x0; V[o + 1] = V[o + 16] = y - hh; V[o + 2] = V[o + 17] = glyphs[g]; V[o + 3] = V[o + 18] = glyphs[g + 1];
        V[o + 5] = x1; V[o + 6] = y - hh; V[o + 7] = glyphs[g + 2]; V[o + 8] = glyphs[g + 1];
        V[o + 10] = V[o + 20] = x1; V[o + 11] = V[o + 21] = y + hh; V[o + 12] = V[o + 22] = glyphs[g + 2]; V[o + 13] = V[o + 23] = glyphs[g + 3];
        V[o + 25] = x0; V[o + 26] = y + hh; V[o + 27] = glyphs[g]; V[o + 28] = glyphs[g + 3];
        for (let j = o + 4; j < o + 30; j += 5) T[j] = t;
      }
      at += gw;
    }
    return this;
  }

  // ---- Çizim ----

  renderWebGL(renderer, src, camera, parentMatrix) {
    if (!src.V) return super.renderWebGL(renderer, src, camera, parentMatrix);
    if (!src.n) return;
    const pipe = renderer.pipelines.set(src.pipeline, src);
    renderer.pipelines.preBatch(src);
    const m = Phaser.GameObjects.GetCalcMatrix(src, camera, parentMatrix).calc.matrix, tex = sheet.source[0].glTexture, alpha = camera.alpha * src.alpha;
    const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], V = src.V, T = src.T, end = src.n * STEP;
    for (let i = 0; i < end;) {
      const room = pipe.vertexCapacity - pipe.vertexCount;
      if (room < 6) { pipe.flush(); continue; }
      const unit = pipe.setTexture2D(tex), stop = Math.min(end, i + (room - room % 6) * STEP), F = pipe.vertexViewF32, U = pipe.vertexViewU32;
      const from = pipe.vertexCount;
      let o = from * 7;                       // MultiPipeline köşesi: x, y, u, v, doku no, ton kipi, renk
      for (; i < stop; i += STEP, o += 7) {
        const x = V[i], y = V[i + 1];
        F[o] = x * a + y * c + e; F[o + 1] = x * b + y * d + f; F[o + 2] = V[i + 2]; F[o + 3] = V[i + 3];
        F[o + 4] = unit; F[o + 5] = 0;
        const t = T[i + 4];
        U[o + 6] = alpha === 1 ? t : (t & 0xffffff) | (((t >>> 24) * alpha) << 24);
      }
      pipe.vertexCount = o / 7;
      pipe.currentBatch.count = pipe.vertexCount - pipe.currentBatch.start;
    }
    renderer.pipelines.postBatch(src);
  }
}

// ---------------------------------------------------------------- dokulu efekt katmanı

/** Dörtgenin boyanma biçimi (gölgelendiricideki dal) */
export const FX = Object.freeze({ ESYA: 0, TOZ: 1, ISIK: 2, CATLAK: 3, KOR: 4, LEKE: 5, ALAN: 6, SINIR: 7, HAT: 8, DUZ: 9, ATES: 10 });

const FX_STEP = 8;                            // köşe: x, y · u, v · u2, v2 · ayar (4 bayt) · renk (4 bayt)
const FX_VS = `
#define SHADER_NAME EFEKT_VS
precision highp float;
uniform mat4 uProjectionMatrix;
uniform vec3 uKam;                   // ekran → dünya: kayma, 1/yakınlık
attribute vec2 inPosition;
attribute vec4 inUv;
attribute vec4 inAyar;
attribute vec4 inTint;
varying vec4 vUv;
varying vec4 vAyar;
varying vec4 vRenk;
varying vec3 vYer;
void main() {
  gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
  vYer = vec3((inPosition - uKam.xy) * uKam.z, uKam.z);
  vUv = inUv; vAyar = inAyar; vRenk = inTint.bgra;
}`;
const FX_FS = `
#define SHADER_NAME EFEKT_FS
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uMainSampler[3];   // 0 madde, 1 ışık, 2 çatlak
uniform vec4 uOrtam;                 // gece ve hava çarpanı; w: kar
uniform vec2 uIsik;                  // ışığın örtücülüğü (açık zeminde alev beyaza yanmasın), zaman
varying vec4 vUv;                    // iki karenin yeri (LEKE, ALAN: −1..1)
varying vec4 vAyar;                  // kareler arası geçiş, ısı (0..2), aşınma, biçim
varying vec4 vRenk;
varying vec3 vYer;                   // dünyadaki yeri; z: 1/yakınlık
uniform vec4 uKah0, uKah1, uKah2, uKah3;      // yetenek kullanan komutanların gövdesi: merkez, 1/yarı en, açıklık. Işık ve toz orada incelir, silueti okunur
float ac(vec4 k) { return 1.0 - k.w * (1.0 - smoothstep(0.55, 1.15, length((vYer.xy - k.xy) * k.z * vec2(1.0, 0.8)))); }
float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gurultu(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + 1.0), f.x), f.y); }
vec3 kizil(float h) { return mix(mix(vec3(0.42, 0.045, 0.0), vec3(1.0, 0.34, 0.06), smoothstep(0.05, 0.55, h)), vec3(1.0, 0.82, 0.5), smoothstep(0.6, 1.0, h)); }
void main() {
  float bicim = floor(vAyar.w * 255.0 + 0.5), isi = vAyar.y * 2.0, a = vRenk.a;
  vec4 c = vec4(0.0);
  if (bicim > 0.5 || vAyar.z > 0.99) a *= ac(uKah0) * ac(uKah1) * ac(uKah2) * ac(uKah3);      // eşya (kalkan, sancak) incelmez, savrulan taş incelir (aşınma 1)
  if (bicim < 1.5) {                 // madde: eşya ya da toz
    c = mix(texture2D(uMainSampler[0], vUv.xy), texture2D(uMainSampler[0], vUv.zw), vAyar.x);
    float asin0 = bicim < 0.5 ? 0.0 : vAyar.z * 0.9;                // eşya aşınmaz
    c *= smoothstep(asin0 - 0.04, asin0 + 0.26, c.a + 0.0001);
    float l = dot(c.rgb, vec3(0.3, 0.5, 0.2));
    vec3 r = c.rgb * vRenk.rgb;
    if (bicim < 0.5) r *= 1.18;
    else r = mix(r, min(vec3(c.a), l * vec3(1.42, 1.5, 1.6)), uOrtam.w * 0.72);          // karda kalkan toz kardır
    c = vec4(min(vec3(c.a) * 1.15, r * uOrtam.rgb + isi * vec3(1.0, 0.40, 0.09) * (0.12 * c.a + 0.95 * l)), c.a) * a;   // alevin yakınındaki toz alttan ısınır
  } else if (bicim < 2.5) {          // ışık. isi 2: alev — üst üste binince toplanıp beyaza yanmaz, öndeki dil arkadakini örter, koyu kenarı kalır
    vec3 r = mix(texture2D(uMainSampler[1], vUv.xy).rgb, texture2D(uMainSampler[1], vUv.zw).rgb, vAyar.x) * vRenk.rgb;
    r = max(vec3(0.0), r - vAyar.z);
    r.gb = max(r.gb, r.r * vec2(0.36, 0.05));                                                                  // sönen alev çiğ kırmızıya değil koyu turuncuya düşer
    float l = max(r.r, max(r.g, r.b)), k = vAyar.y;
    c = vec4(r, min(1.0, l * mix(uIsik.x, 1.3, k))) * a;
  } else if (bicim < 4.5) {          // yer yarığı: R derinlik, G merkezden açılma sırası, B yanık. x: açıklık
    vec3 t = texture2D(uMainSampler[2], vUv.xy).rgb;
    vec2 q = vUv.zw;
    float d = length(q), kenar = 1.0 - smoothstep(0.92, 1.0, d);
    float acik = smoothstep(vAyar.x + 0.03, vAyar.x - 0.05, mix(t.g, d, 0.45)) * kenar;
    float yarik = clamp((t.r - 0.12) / 0.5, 0.0, 1.0), oz = clamp((t.r - 0.3) / 0.55, 0.0, 1.0);
    float titre = 0.82 + 0.18 * sin(uIsik.y * 6.0 + q.x * 11.0 + q.y * 7.0);
    float h = clamp(isi, 0.0, 1.0) * titre;
    vec3 kor = kizil(h * (0.45 + 0.55 * oz)) * vRenk.rgb * (oz * smoothstep(0.0, 0.25, h) + 0.30 * yarik * h) * acik * (isi > 1.0 ? isi : 1.0);
    if (bicim > 3.5) c = vec4(kor, 0.0) * a;
    else {
      float ort = acik * (yarik * 0.93 + t.b * 0.55 * (1.0 - yarik));
      vec3 toprak = mix(vec3(0.21, 0.145, 0.095), vec3(0.055, 0.035, 0.022), yarik) * uOrtam.rgb;
      c = vec4(toprak * ort * (1.0 - 0.7 * oz * h) + kor, max(ort, max(kor.r, kor.g) * uIsik.x)) * a;
    }
  } else if (bicim < 5.5) {          // yere düşen ışık lekesi
    float d = dot(vUv.xy, vUv.xy), f = clamp(1.0 - d, 0.0, 1.0);
    f = f * f * (0.55 + 0.45 * f) * a;
    c = vec4(vRenk.rgb * f, max(vRenk.r, max(vRenk.g, vRenk.b)) * f * uIsik.x);
  } else if (bicim < 6.5) {          // tehlike alanı: sınıra doğru koyulaşan, benekli kızıllık. x: dolan kısım
    vec2 q = vUv.xy;
    float d = length(q), z = vUv.z;
    float n = sin(q.x * 9.0 + 2.1 * sin(q.y * 7.0 + z)) * sin(q.y * 11.0 + 1.7 * sin(q.x * 8.0 - z)) + 0.6 * sin(q.x * 23.0 + 2.3 * sin(q.y * 19.0 + z * 2.0)) * sin(q.y * 27.0 - q.x * 9.0);   // benek
    float dolu = smoothstep(vAyar.x + 0.10, vAyar.x - 0.30, d + 0.05 * n);
    float f = (0.10 + 0.42 * d * d * d + dolu * 0.30) * (0.82 + 0.30 * n) * (1.0 - smoothstep(0.97, 1.0, d)) * a;
    c = vec4(vRenk.rgb * f, f * 0.94);
  } else if (bicim < 7.5) {          // yere kazınmış sınır: toprak izi (madde) + içindeki kor (ışık)
    vec4 m = texture2D(uMainSampler[0], vUv.xy);
    vec3 k = texture2D(uMainSampler[1], vUv.zw).rgb;
    float l = max(k.r, max(k.g, k.b)) * isi;
    vec3 kor = vRenk.rgb * min(l, 1.0) + vec3(1.0, 0.62, 0.26) * max(0.0, l - 1.0) * 0.55;                   // en sıcak yeri ağarır, rengi soluklaşmaz
    c = vec4(m.rgb * vec3(0.66, 0.50, 0.36) * uOrtam.rgb * vAyar.x * (1.0 - 0.6 * min(l, 1.0)) + kor, max(m.a * vAyar.x, min(l, 1.0) * uIsik.x)) * a;
  } else if (bicim < 8.5) {          // tehlike hattı. vUv.x: boyuna 0..1, y: enine −1..1; x: dolan kısım
    float y = vUv.y * vUv.y, n = sin(vUv.x * 31.0 + 2.0 * sin(vUv.y * 4.0)) * sin(vUv.x * 53.0 + vUv.y * 5.0), dolu = smoothstep(vAyar.x + 0.04, vAyar.x - 0.16, vUv.x + 0.02 * n);
    float f = (0.10 + 0.34 * y + dolu * 0.34) * (0.85 + 0.25 * n) * (1.0 - smoothstep(0.88, 1.0, y)) * smoothstep(0.0, 0.06, vUv.x) * a;
    c = vec4(vRenk.rgb * f, f * 0.94);
  } else if (bicim < 9.5) c = vec4(vRenk.rgb, 1.0) * a;
  else {                             // ateş: sıcak çekirdek → turuncu → koyu kırmızı → is. isi: sıcaklık çarpanı (yaşlanan dil soğur)
    vec3 t = mix(texture2D(uMainSampler[1], vUv.xy).rgb, texture2D(uMainSampler[1], vUv.zw).rgb, vAyar.x);
    // Yükselen ince gürültü: büyütülen karede de alev küçük dillere bölünür, aralarından is görünür
    vec2 p = vec2(vYer.x, vYer.y + uIsik.y * 80.0) / max(1.0, 0.42 * vYer.z);
    float q = dot(t, vec3(0.42, 0.48, 0.10)), g = gurultu(p / vec2(17.0, 21.0)), n = g * 0.6 + gurultu(p / vec2(6.4, 8.0) + vec2(3.0 * g, 9.0)) * 0.4;
    float h = clamp(q * isi * (0.45 + 1.1 * n) - 0.16 * (1.0 - n) * (1.0 - q), 0.0, 1.1), ort = 1.0 - exp(-4.2 * max(0.0, q * (0.45 + 0.9 * n) - 0.02));
    ort *= mix(0.5, 1.0, smoothstep(0.0, 0.28, h));          // soğuyan kenar kontur çizmez, dağılır
    vec3 r = min(vec3(1.0), vec3(1.55, 0.92, 0.55) * vec3(pow(h, 0.85), pow(h, 1.75), pow(h, 4.2))) * (1.0 - exp(-7.0 * h)) + vec3(0.05, 0.03, 0.025) * uOrtam.rgb * (1.0 - smoothstep(0.0, 0.3, h));
    c = vec4(r * ort, ort) * a;
  }
  if (c.a + c.r + c.g + c.b < 0.004) discard;
  gl_FragColor = c;
}`;

/** Çizim hattı: gölgelendirici bir kez derlenir, sahne yeniden kurulsa da durur */
function efektHatti(scene) {
  const P = scene.renderer.pipelines;
  if (P.has('Efekt')) return P.get('Efekt');
  const bayt = { size: 4, type: { enum: 0x1401, size: 1 }, normalized: true };
  return P.add('Efekt', new Phaser.Renderer.WebGL.Pipelines.MultiPipeline({
    game: scene.game, name: 'Efekt', batchSize: 4096, vertShader: FX_VS, fragShader: FX_FS,
    attributes: [{ name: 'inPosition', size: 2 }, { name: 'inUv', size: 4 }, { name: 'inAyar', ...bayt }, { name: 'inTint', ...bayt }],
  }));
}

const FX_YOL = 'assets/fx/', SERIT = 256;
const KLIPLER = ['toz_halka', 'toz_puf', 'duman', 'tas', 'yanik', 'ezik', 'kumas', 'direk', 'mizrak', 'kalkan', 'sinir', 'alev', 'alev_halka', 'simsek', 'simsek_yer', 'sok', 'kor', 'sinir_isik'];
const BOS_KLIP = { n: 1, uv: new Float32Array(4), fps: 1, fw: 1, fh: 1, ax: 0, ay: 0, k: 1e-3, r: 1, h: 1 };     // sayfada olmayan klip görünmez
const kareBekle = () => new Promise((ok) => requestAnimationFrame(ok));
const us2 = (n) => 2 ** Math.ceil(Math.log2(n));

/**
 * Efekt sayfaları (kus_madde.webp, kus_isik.webp, kus_fx.json; docs/KUSBAKISI_EFEKT.md §3) ve göz modunun çatlak dokusu.
 * Arka planda iner, ekran kartına şerit şerit verilir. hazir olana kadar hiçbir şey çizilmez; gelmezse hata yok.
 * klip[ad]: { n, uv (kare başına 4 sayı), fw, fh, ax, ay, k (1 dokudaki pikselin dünya boyu), r, h (yatay yarıçap ve boy, m) }
 */
export class FxDoku {
  constructor(scene, metre, yarim) {
    this.R = scene.renderer; this.metre = metre; this.yarim = yarim;
    this.klip = null; this.tex = [null, null, null]; this.hazir = false; this.bitti = !this.R.gl;
    if (this.bitti) return;
    this._geri = () => { this.hazir = false; this._yukle(); };             // ekran kartı bağlantısı geri geldi: dokular boş kuruldu
    this.R.on('restorewebgl', this._geri);
    this._yukle();
  }

  async _yukle() {
    try {
      const al = async (y) => { const r = await fetch(y); if (!r.ok) throw new Error(`${y}: ${r.status}`); return r; };
      const bilgi = await (await al(FX_YOL + 'kus_fx.json')).json();
      const [a, b] = await Promise.all([this._sayfa(0, await al(FX_YOL + 'kus_madde.webp'), true), this._sayfa(1, await al(FX_YOL + 'kus_isik.webp'), false),
        this._sayfa(2, await al('assets/fp/vfx_crack.webp'), false)]);
      if (this.bitti) return;
      this.klip = {};
      for (const ad of KLIPLER) this.klip[ad] = BOS_KLIP;
      this._kes(bilgi.madde, a); this._kes(bilgi.isik, b);
      this.hazir = true;
    } catch (e) { if (!this.bitti) console.warn('yetenek dokusu:', e.message); }
  }

  async _sayfa(no, r, carp) {
    const blob = await r.blob(), ayar = { premultiplyAlpha: carp ? 'premultiply' : 'none', colorSpaceConversion: 'none' };
    let b = await createImageBitmap(blob, ayar);
    const w = b.width, h = b.height;
    if (this.yarim && no < 2) { const k = await createImageBitmap(b, { ...ayar, resizeWidth: w >> 1, resizeHeight: h >> 1, resizeQuality: 'medium' }).catch(() => null); if (k) { b.close(); b = k; } }
    const { gl } = this.R, W = us2(b.width), H = us2(b.height), oran = [w * W / b.width, h * H / b.height];   // sayfa pikseli → doku payı
    if (this.bitti) { b.close(); return oran; }
    this.tex[no] = this.tex[no] || this.R.createTexture2D(0, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, null, W, H, false);
    for (let y = 0; y < b.height; y += SERIT) {
      const s = await createImageBitmap(b, 0, y, b.width, Math.min(SERIT, b.height - y), { premultiplyAlpha: carp ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
      await kareBekle();
      if (!this.bitti) this._bagla(no, () => {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RGBA, gl.UNSIGNED_BYTE, s);
      });
      s.close();
    }
    b.close();
    if (!this.bitti) this._bagla(no, () => gl.generateMipmap(gl.TEXTURE_2D));
    return oran;
  }

  /** Phaser'ın bağlı doku kaydı bozulmasın: iş bitince eskisi geri bağlanır */
  _bagla(no, is) {
    const { gl } = this.R, once = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[no].webGLTexture);
    is();
    gl.bindTexture(gl.TEXTURE_2D, once);
  }

  _kes(sayfa, [W, H]) {
    for (const ad in sayfa?.clips) {
      const c = sayfa.clips[ad], uv = new Float32Array(c.n * 4), pay = 0.5;
      for (let i = 0; i < c.n; i++) {
        const x = c.x + (i % c.cols) * c.fw, y = c.y + Math.floor(i / c.cols) * c.fh;
        uv[i * 4] = (x + pay) / W; uv[i * 4 + 1] = (y + pay) / H; uv[i * 4 + 2] = (x + c.fw - pay) / W; uv[i * 4 + 3] = (y + c.fh - pay) / H;
      }
      this.klip[ad] = { n: c.n, uv, fps: c.fps || 12, fw: c.fw, fh: c.fh, ax: c.ax, ay: c.ay, k: this.metre / c.ppm, r: c.r || Math.min(c.ax, c.fw - c.ax) / c.ppm * 0.9, h: c.ay / c.ppm };
    }
  }

  birak() {
    this.bitti = true; this.hazir = false; this.klip = null;
    if (this._geri) this.R.off('restorewebgl', this._geri);
    for (let i = 0; i < 3; i++) if (this.tex[i]) { this.R.deleteTexture(this.tex[i]); this.tex[i] = null; }
  }
}

/**
 * const g = new FxGfx(scene, 80, dokular);
 * g.clear(); g.renk(0xffffff, 0.8).ayar(FX.TOZ, isi, asinma).klip(dokular.klip.toz_puf, 3.4, x, y, 1.2);
 * ortam: bu katmanın aldığı ışık (r, g, b çarpanı, kar 0..1); isik: ışığın örtücülüğü, zaman. Yazan: scene/yetenekfx.js
 */
export class FxGfx extends Base {
  constructor(scene, depth, doku) {
    super(scene);
    this.doku = doku; this.n = 0; this.V = null;
    this.ortam = new Float32Array([1, 1, 1, 0]); this.isik = new Float32Array([0.3, 0]);
    this.kah = new Float32Array(16); this.kahSil();
    this.C = new Uint32Array(3);              // renk, ikinci uç rengi, ayar
    if (scene.renderer.gl) { this.hat = efektHatti(scene); this.alloc(1536); }
    this.setDepth(depth);
    scene.add.existing(this);
  }

  alloc(cap) {
    const V = new Float32Array(cap * FX_STEP);
    if (this.V) V.set(this.V);
    this.V = V; this.T = new Uint32Array(V.buffer); this.cap = cap;
  }

  clear() { if (!this.V) return super.clear(); this.n = 0; return this; }

  kahSil() { const K = this.kah; for (let i = 0; i < 16; i += 4) { K[i] = K[i + 1] = -1e6; K[i + 2] = 1; K[i + 3] = 0; } }

  /** i. açıklık (0..3): merkezi (x, y), yarı eni rx piksel (boyu 1,25 katı) elipste eşya dışındaki her şey guc (0..1) kadar incelir */
  kahAc(i, x, y, rx, guc) { const K = this.kah; i *= 4; K[i] = x; K[i + 1] = y; K[i + 2] = 1 / rx; K[i + 3] = guc; }

  /** Renk ve saydamlık; a1 verilirse dörtgenin ikinci ucu (serit) farklı saydamlıktadır */
  renk(rgb, a, a1 = a) { this.C[0] = tint(rgb, a); this.C[1] = tint(rgb, a1); return this; }

  /** Biçim, ısı (0..2), aşınma (0..1), kareler arası geçiş ya da biçimin kendi değeri (0..1) */
  ayar(bicim, isi = 0, asinma = 0, x = 0) {
    this.C[2] = ((bicim << 24) | ((asinma < 0 ? 0 : asinma > 1 ? 255 : asinma * 255) << 16) | ((isi < 0 ? 0 : isi > 2 ? 255 : isi * 127.5) << 8) | (x < 0 ? 0 : x > 1 ? 255 : x * 255)) >>> 0;
    return this;
  }

  /** a-b-c-d çevre sırası: a, d birinci uç; b, c ikinci uç. İki kare yeri (u0 v0 u1 v1) */
  _dort(ax, ay, bx, by, cx, cy, dx, dy, u0, v0, u1, v1, p0, q0, p1, q1) {
    if (this.n + 6 > this.cap) this.alloc(this.cap * 2);
    let o = this.n * FX_STEP;
    const V = this.V, T = this.T, c0 = this.C[0], c1 = this.C[1], y = this.C[2];
    this.n += 6;
    V[o] = ax; V[o + 1] = ay; V[o + 2] = u0; V[o + 3] = v0; V[o + 4] = p0; V[o + 5] = q0; T[o + 6] = y; T[o + 7] = c0; o += 8;
    V[o] = bx; V[o + 1] = by; V[o + 2] = u1; V[o + 3] = v0; V[o + 4] = p1; V[o + 5] = q0; T[o + 6] = y; T[o + 7] = c1; o += 8;
    V[o] = cx; V[o + 1] = cy; V[o + 2] = u1; V[o + 3] = v1; V[o + 4] = p1; V[o + 5] = q1; T[o + 6] = y; T[o + 7] = c1; o += 8;
    V[o] = ax; V[o + 1] = ay; V[o + 2] = u0; V[o + 3] = v0; V[o + 4] = p0; V[o + 5] = q0; T[o + 6] = y; T[o + 7] = c0; o += 8;
    V[o] = cx; V[o + 1] = cy; V[o + 2] = u1; V[o + 3] = v1; V[o + 4] = p1; V[o + 5] = q1; T[o + 6] = y; T[o + 7] = c1; o += 8;
    V[o] = dx; V[o + 1] = dy; V[o + 2] = u0; V[o + 3] = v1; V[o + 4] = p0; V[o + 5] = q1; T[o + 6] = y; T[o + 7] = c0;
  }

  /** Klibin f. karesi (ondalık: iki kare harmanlanır). (x, y) yerdeki merkez, s boy çarpanı, sy dikey ek çarpan, don: dönüş (radyan) */
  klip(c, f, x, y, s, sy = 1, ayna = false, don = 0, dongu = false) {
    let i = Math.floor(f), m = f - i, j = i + 1;
    if (dongu) { i = ((i % c.n) + c.n) % c.n; j = (i + 1) % c.n; } else { if (i >= c.n - 1) { i = c.n - 1; m = 0; } else if (i < 0) { i = 0; m = 0; } j = Math.min(c.n - 1, i + 1); }
    this.C[2] = ((this.C[2] & 0xffffff00) | (m * 255)) >>> 0;
    const kx = c.k * s, ky = kx * sy, l = (ayna ? c.ax - c.fw : -c.ax) * kx, r = l + c.fw * kx, t = -c.ay * ky, b = t + c.fh * ky;
    const e = i * 4, g = j * 4, U = c.uv, u0 = ayna ? U[e + 2] : U[e], u1 = ayna ? U[e] : U[e + 2], p0 = ayna ? U[g + 2] : U[g], p1 = ayna ? U[g] : U[g + 2];
    if (!don) { this._dort(x + l, y + t, x + r, y + t, x + r, y + b, x + l, y + b, u0, U[e + 1], u1, U[e + 3], p0, U[g + 1], p1, U[g + 3]); return this; }
    const C = Math.cos(don), S = Math.sin(don);
    this._dort(x + l * C - t * S, y + l * S + t * C, x + r * C - t * S, y + r * S + t * C, x + r * C - b * S, y + r * S + b * C, x + l * C - b * S, y + l * S + b * C,
      u0, U[e + 1], u1, U[e + 3], p0, U[g + 1], p1, U[g + 3]);
    return this;
  }

  /** Dokusuz elips: LEKE ya da ALAN (−1..1) */
  elips(x, y, rx, ry, tohum = 0) {
    this._dort(x - rx, y - ry, x + rx, y - ry, x + rx, y + ry, x - rx, y + ry, -1, -1, 1, 1, tohum, tohum, tohum, tohum);
    return this;
  }

  /** Yer yarığı (vfx_crack.webp); ax, ay: ayna (±1) */
  yarik(x, y, rx, ry, ax = 1, ay = 1) {
    const u0 = ax > 0 ? 0.002 : 0.998, u1 = 1 - u0, v0 = ay > 0 ? 0.002 : 0.998, v1 = 1 - v0;
    this._dort(x - rx, y - ry, x + rx, y - ry, x + rx, y + ry, x - rx, y + ry, u0, v0, u1, v1, -1, -1, 1, 1);
    return this;
  }

  /** Şerit parçası: iki klibin (toprak izi, kor) u0..u1 aralığı; a ve d birinci uç */
  serit(c, d, u0, u1, ax, ay, bx, by, cx, cy, dx, dy) {
    const A = c.uv, B = d.uv, w = A[2] - A[0], z = B[2] - B[0];
    this._dort(ax, ay, bx, by, cx, cy, dx, dy, A[0] + w * u0, A[1], A[0] + w * u1, A[3], B[0] + z * u0, B[1], B[0] + z * u1, B[3]);
    return this;
  }

  /** Dört köşesi verilen düz ya da HAT dörtgeni: a-b birinci kenar boyunca (uv.x 0..1), a-d enine (uv.y −1..1) */
  alan(ax, ay, bx, by, cx, cy, dx, dy) { this._dort(ax, ay, bx, by, cx, cy, dx, dy, 0, -1, 1, 1, 0, 0, 0, 0); return this; }

  renderCanvas() {}

  renderWebGL(renderer, src, camera, parentMatrix) {
    const D = src.doku;
    if (!src.n || !src.V || !D.hazir) return;
    const pipe = renderer.pipelines.set(src.hat, src);
    if (pipe.vertexCount) pipe.flush();       // öteki katmanın ışığı farklıdır
    const o = src.ortam;
    pipe.set4f('uOrtam', o[0], o[1], o[2], o[3]); pipe.set2f('uIsik', src.isik[0], src.isik[1]);
    const m = Phaser.GameObjects.GetCalcMatrix(src, camera, parentMatrix).calc.matrix;
    const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], V = src.V, T = src.T, end = src.n * FX_STEP, H = src.kah;
    pipe.set3f('uKam', e, f, 1 / a);
    pipe.set4f('uKah0', H[0], H[1], H[2], H[3]); pipe.set4f('uKah1', H[4], H[5], H[6], H[7]); pipe.set4f('uKah2', H[8], H[9], H[10], H[11]); pipe.set4f('uKah3', H[12], H[13], H[14], H[15]);
    for (let i = 0; i < end;) {
      if (pipe.vertexCapacity - pipe.vertexCount < 6) pipe.flush();
      // Doku birimleri gölgelendiricide sabittir: her pakette aynı sırayla bağlanır
      pipe.setTexture2D(D.tex[0]); pipe.setTexture2D(D.tex[1]); pipe.setTexture2D(D.tex[2]);
      const room = pipe.vertexCapacity - pipe.vertexCount, stop = Math.min(end, i + (room - room % 6) * FX_STEP), F = pipe.vertexViewF32, U = pipe.vertexViewU32;
      let q = pipe.vertexCount * FX_STEP;
      for (; i < stop; i += FX_STEP, q += FX_STEP) {
        const x = V[i], y = V[i + 1];
        F[q] = x * a + y * c + e; F[q + 1] = x * b + y * d + f;
        F[q + 2] = V[i + 2]; F[q + 3] = V[i + 3]; F[q + 4] = V[i + 4]; F[q + 5] = V[i + 5]; U[q + 6] = T[i + 6]; U[q + 7] = T[i + 7];
      }
      pipe.vertexCount = q / FX_STEP;
      pipe.currentBatch.count = pipe.vertexCount - pipe.currentBatch.start;
    }
  }
}
