// Kuşbakışının anlık çizim ve havuz altyapısı. Karede ve olayda bellek ayırmaz.
//   • QuadGfx  – Phaser.Graphics'in yerine geçer (aynı çağrılar). Graphics her karede yolu yeniden üçgenler ve komut başına
//                nesne üretir (yoğun savaşta ~9 MB/kare); bu, üçgenleri kendi dizisine bir kez yazar, çizerken yalnız kopyalar.
//                clear() çağrılmadıkça içerik durur: duran çizimde (kıyı, sınır) karede hiç hesap yapılmaz.
//                Ek olarak yazı, ok ve yumuşak ışık: text(), sprite(), glow(). Hepsi tek dokudan, tek çizim çağrısında.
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
