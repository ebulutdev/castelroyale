// Kuşbakışı çizimini hafifleten Phaser katmanı; görünüm değişmez, yalnız ana iş parçacığının işi azalır.
//   • Birleşik çizim hattı: sıradan sprite, takım renkli sprite ve parlama (ADD) aynı pakette gider. Eskiden her geçiş ayrı çizim
//     çağrısıydı: uzak bakışta meşale + asker + bina sırası 700 çağrı ediyordu.
//   • pisir(gfx): sınır çizgilerinin ağı ekran kartında durur; karede yalnız kamera ve yakınlık yollanır, kalınlığı gölgelendirici bulur.
//   • Isik: gece ışık damgalarının hepsi tek çizimle ışık haritasına basılır.
//   • Sıralama ve ayıklama tek geçişte, yalnız görünen nesneler için.
import { TEAM_COLOR_FS, createTeamColorPipeline } from './base.js';

// Köşe başına çizim türü (inTintEffect) = Phaser ya da takım kodu (base.js FX_*, 0..15,99) + 20 takım hattı + 64 parlama
const EK_ADD = 64, EK_TAKIM = 20;
const NORMAL = 0, ADD = 1;

/** Takım gölgelendiricisi (base.js ne yazdıysa) + Phaser'ın çoklu doku gölgelendiricisi tek kaynakta */
function birlesikKaynak(takim) {
  const i = takim.indexOf('void main() {');
  if (i < 0) throw new Error('takım gölgelendiricisi tanınmadı');
  const govde = takim.slice(i).replace('void main() {', 'void takim() {').replace(/outTintEffect/g, 'tur').replace(/gl_FragColor/g, 'renk');
  return `${takim.slice(0, i)}
float tur;
vec4 renk;
${govde}
#undef texture2D
void coklu() {
  vec4 texture;
  %forloop%
  vec4 texel = vec4(outTint.bgr * outTint.a, outTint.a);
  renk = texture * texel;
  if (tur > 1.5) renk = texel;
  else if (tur > 0.5) renk.rgb = mix(texture.rgb, outTint.bgr * outTint.a, texture.a);
}
void main() {
  tur = outTintEffect;
  bool ekle = tur > 63.5;
  if (ekle) tur -= 64.0;
  if (tur > 19.5) { tur -= 20.0; takim(); } else coklu();
  // Parlama: alfa 0 çıkınca (ONE, 1 - alfa) karışımı toplama olur; karışım kipi değişmez, paket bölünmez
  if (ekle) renk.a = 0.0;
  gl_FragColor = renk;
}`;
}

/** base.js'in takım hattını birleşik hatta çevirir: kendi uniform'larını (gece, zaman, kenar) kendisi yazmayı sürdürür */
function birlesikKur(game, Utils) {
  const hat = createTeamColorPipeline(game);
  hat.config.fragShader = Utils.parseFragmentShaderMaxTextures(birlesikKaynak(TEAM_COLOR_FS), game.renderer.maxTextures);
  hat.ek = 0;                         // o an çizilen nesnenin tür eki
  hat.batchSprite = hizliSprite(hat.batchSprite);
  return Object.assign(hat, KOSE);
}

/**
 * Dönmemiş, kırpılmamış, efektsiz sprite'ın dört köşesi doğrudan hesaplanır (Phaser: sprite başına üç dizey, ~20 erişim işlevi).
 * Uzak bakışta 2000+ sprite vardı. Ötekiler Phaser'ın yolundan gider. Alanlar "_" iledir: erişim işlevi çağrılmaz.
 */
function hizliSprite(asil) {
  return function (o, cam, parent) {
    const m = cam.matrix.matrix, f = o.frame, dr = f.data;
    if (parent || o.isCropped || o._rotation !== 0 || o.hasPostPipeline || cam.roundPixels || cam.renderRoundPixels || m[1] !== 0 || m[2] !== 0) { asil.call(this, o, cam, parent); return; }
    if (this.manager.current !== this || this.currentShader !== this.shaders[0] || this._kare !== this.game.loop.frame) { this._kare = this.game.loop.frame; this.manager.set(this, o); }
    const w = dr.cut.w, h = dr.cut.h, ox = o._displayOriginX, oy = o._displayOriginY;
    let x0 = f.x - ox, y0 = f.y - oy, sx = o._scaleX, sy = o._scaleY;
    if (o.flipX) { if (!f.customPivot) x0 += 2 * ox - dr.sourceSize.w; sx = -sx; }
    if (o.flipY) { if (!f.customPivot) y0 += 2 * oy - dr.sourceSize.h; sy = -sy; }
    sx *= m[0]; sy *= m[3];
    const tx = (o.x - cam.scrollX * o.scrollFactorX) * m[0] + m[4], ty = (o.y - cam.scrollY * o.scrollFactorY) * m[3] + m[5];
    const l = x0 * sx + tx, r = (x0 + w) * sx + tx, t = y0 * sy + ty, b = (y0 + h) * sy + ty, a = cam._alpha * 255;
    const c0 = (((o._alphaTL * a) & 255) << 24 | o.tintTopLeft) >>> 0, c1 = (((o._alphaTR * a) & 255) << 24 | o.tintTopRight) >>> 0;
    const c2 = (((o._alphaBL * a) & 255) << 24 | o.tintBottomLeft) >>> 0, c3 = (((o._alphaBR * a) & 255) << 24 | o.tintBottomRight) >>> 0;
    if (this.vertexCount + 6 > this.vertexCapacity) this.flush();
    const doku = f.source.glTexture, unit = this.pushBatch(doku);
    this.batchQuad(o, l, t, l, b, r, b, r, t, f.u0, f.v0, f.u1, f.v1, c0, c1, c2, c3, o.tintFill, doku, unit);
  };
}

/** Phaser'ın dörtgen ve üçgen yazıcıları; tek fark tür eki */
const KOSE = {
  batchQuad(go, x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, tTL, tTR, tBL, tBR, tur, texture, unit) {
    if (unit === undefined) unit = this.currentUnit;
    let flushed = false;
    if (this.vertexCount + 6 > this.vertexCapacity) { this.flush(); flushed = true; }
    if (!this.currentBatch) unit = this.setTexture2D(texture);
    const F = this.vertexViewF32, U = this.vertexViewU32, e = +tur + this.ek;
    let o = this.vertexCount * 7;
    F[o] = x0; F[o + 1] = y0; F[o + 2] = u0; F[o + 3] = v0; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tTL; o += 7;
    F[o] = x1; F[o + 1] = y1; F[o + 2] = u0; F[o + 3] = v1; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tBL; o += 7;
    F[o] = x2; F[o + 1] = y2; F[o + 2] = u1; F[o + 3] = v1; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tBR; o += 7;
    F[o] = x0; F[o + 1] = y0; F[o + 2] = u0; F[o + 3] = v0; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tTL; o += 7;
    F[o] = x2; F[o + 1] = y2; F[o + 2] = u1; F[o + 3] = v1; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tBR; o += 7;
    F[o] = x3; F[o + 1] = y3; F[o + 2] = u1; F[o + 3] = v0; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tTR;
    this.vertexCount += 6;
    this.currentBatch.count = this.vertexCount - this.currentBatch.start;
    return flushed;
  },

  batchTri(go, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, tTL, tTR, tBL, tur, texture, unit) {
    if (unit === undefined) unit = this.currentUnit;
    let flushed = false;
    if (this.vertexCount + 3 > this.vertexCapacity) { this.flush(); flushed = true; }
    if (!this.currentBatch) unit = this.setTexture2D(texture);
    const F = this.vertexViewF32, U = this.vertexViewU32, e = +tur + this.ek;
    let o = this.vertexCount * 7;
    F[o] = x0; F[o + 1] = y0; F[o + 2] = u0; F[o + 3] = v0; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tTL; o += 7;
    F[o] = x1; F[o + 1] = y1; F[o + 2] = u0; F[o + 3] = v1; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tTR; o += 7;
    F[o] = x2; F[o + 1] = y2; F[o + 2] = u1; F[o + 3] = v1; F[o + 4] = unit; F[o + 5] = e; U[o + 6] = tBL;
    this.vertexCount += 3;
    this.currentBatch.count = this.vertexCount - this.currentBatch.start;
    return flushed;
  },
};

const bos = () => {};

/** 'TeamColor' adıyla görünen kapı: aynı hatta, köşeleri takım türüyle işaretleyerek çizer */
function takimKapisi(hat) {
  const k = Object.create(hat);
  k.batchSprite = (o, cam, parent) => {
    const e = hat.ek;
    hat.ek = e + EK_TAKIM;
    hat.batchSprite(o, cam, parent);
    hat.ek = e;
  };
  k.batchTexture = (...a) => {
    const e = hat.ek;
    hat.ek = e + EK_TAKIM;
    hat.batchTexture(...a);
    hat.ek = e;
  };
  // Yaşam döngüsü asıl hattındır: iki kez çalışmasın
  for (const f of ['resize', 'onPreRender', 'onRender', 'onPostRender', 'rebind', 'restoreContext', 'destroy', 'boot', 'setProjectionMatrix']) k[f] = bos;
  return k;
}

/**
 * Karışım kipi: NORMAL ↔ ADD geçişi birleşik hatta kip değiştirmez, köşe türünü değiştirir. Başka hat (kar, nehir, yardımcı)
 * araya girerse gerçek kip o an ayarlanır.
 */
function karisimKur(R, hat) {
  const P = R.pipelines, asil = R.setBlendMode, set = P.set, util = P.setUtility;
  let gl = R.currentBlendMode;        // ekran kartındaki gerçek kip
  const uygula = (id) => { const m = R.currentBlendMode; asil.call(R, id, true); gl = id; R.currentBlendMode = m; };
  R.setBlendMode = (id, force = false) => {
    if (id === -1) return false;      // SKIP_CHECK: kapsayıcı kipini çocukları belirler
    if (force || (id !== NORMAL && id !== ADD)) {
      const d = asil.call(R, id, force);
      if (d) gl = id;
      hat.ek = 0;
      return d;
    }
    if (id === R.currentBlendMode) return false;
    if (gl !== NORMAL) uygula(NORMAL);
    R.currentBlendMode = id;
    hat.ek = id === ADD ? EK_ADD : 0;
    return true;
  };
  P.set = (p, go, shader) => {
    if (p === hat) {
      if (gl === ADD) uygula(NORMAL);
      const ek = R.currentBlendMode === ADD ? EK_ADD : 0;
      if ((hat.ek & EK_ADD) !== ek) hat.ek = (hat.ek & ~EK_ADD) + ek;
    } else if (!p.isPostFX && R.currentBlendMode === ADD && gl !== ADD) uygula(ADD);
    return set.call(P, p, go, shader);
  };
  P.setUtility = (shader) => {
    if (R.currentBlendMode === ADD && gl !== ADD) uygula(ADD);
    return util.call(P, shader);
  };
}

// ---------------------------------------------------------------- çizgi ağı

// Haritadaki çizgiler ekranda sabit kalınlıktadır. Kalınlık, içe kayma ve saydamlık köşe gölgelendiricisinde o karenin
// yakınlığından hesaplanır: ağ yalnız içerik (siyasi durum) değişince kurulur, yakınlaşırken ve kayarken kurulmaz.
// Çizgi birimi: yakınlık 1'in altındayken 1 ekran pikseli.
// Köşe: yer 2 · dikme 2 · en (sabit, oranla artan) 2 · yan, boy 2 · iç kayma x, y, birim başına pay 3 · renk 4 bayt · oranla artan saydamlık 1
const KOSE_BOY = 13;
const AG_VS = `
#define SHADER_NAME AG_VS
precision highp float;
uniform mat4 uProjectionMatrix;
uniform vec4 uDiz;
uniform vec2 uYer;
uniform vec3 uBirim;
attribute vec2 inPosition;
attribute vec2 inDik;
attribute vec2 inEn;
attribute vec2 inIz;
attribute vec3 inIc;
attribute vec4 inTint;
attribute float inEk;
varying vec4 vRenk;
varying vec3 vIz;
void main() {
  float en = inEn.x + inEn.y * uBirim.y;
  float dis = en + abs(inIz.x) * uBirim.z;
  vec2 q = inPosition + inDik * (dis * uBirim.x) + inIc.xy * min(1.0, inIc.z * uBirim.x);
  vec2 p = vec2(uDiz.x * q.x + uDiz.z * q.y, uDiz.y * q.x + uDiz.w * q.y) + uYer;
  vRenk = vec4(inTint.bgr, inTint.a + inEk * uBirim.y);
  vIz = vec3(inIz.x * dis, inIz.x == 0.0 ? 1.0e6 : en, inIz.y);
  gl_Position = vRenk.a > 0.003 ? uProjectionMatrix * vec4(p, 1.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const AG_FS = `
#define SHADER_NAME AG_FS
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec4 uKesik;
uniform vec2 uSon;
varying vec4 vRenk;
varying vec3 vIz;
float kesik(float d) {
  float l = uKesik.x * d;
  return clamp((0.5 * l - abs(mod(vIz.z + 0.5 * (d - l), d) - 0.5 * d)) / uKesik.w + 0.5, 0.0, 1.0);
}
float sec(float i) { return fract(sin(mod(i, 512.0) * 12.9898) * 43758.5453); }
float ses(float x) { float i = floor(x), f = fract(x); return mix(sec(i), sec(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float en = vIz.y, k = 1.0;
  vec3 c = vRenk.rgb;
  if (vIz.z < -1.5) {      // elle çekilmiş çizgi: kalınlığı ve boyası yol boyunca oynar, içe bakan kenarı ışık alır
    float u = (-2.0 - vIz.z) / (uKesik.y * 5.0);
    float n = mix(ses(u), ses(0.5 * u), uKesik.z), m = mix(ses(u * 6.3 + 31.0), ses(u * 3.15 + 31.0), uKesik.z);
    en *= 0.70 + 0.24 * n + 0.06 * m;
    k = 0.84 + 0.16 * m;
    c = min(c * (1.0 + 0.30 * clamp(vIz.x / en, -1.0, 1.0)) + 0.05 * max(vIz.x / en, 0.0), 1.0);
  }
  float a = min(vRenk.a, 1.0) * uSon.x * k * clamp((en - abs(vIz.x)) / uSon.y + 0.5, 0.0, 1.0);
  if (vIz.z >= 0.0) a *= mix(kesik(uKesik.y), kesik(2.0 * uKesik.y), uKesik.z);
  gl_FragColor = vec4(c * a, a);
}`;

/** Çizgi birimi, dünya pikseli olarak */
const birim = (yakinlik) => Math.min(44, Math.max(1.2, 1 / yakinlik));
const CEMBER = Array.from({ length: 17 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);

/**
 * Çizgi, dolgu ve küçük daire biriktirir: bosalt() → renk(...) + dolgu(...) × N → cizgi / daire / halka × N.
 * Dolguların hepsi önce gelir. Çizginin yolu: { n, k: [x, y, dikme x, dikme y, boy] × n, x0, y0, x1, y1 }.
 */
class CizgiAgi {
  constructor() {
    this.f = new Float32Array(KOSE_BOY * 2048); this.u = new Uint32Array(this.f.buffer);
    this.parca = new Int32Array(2 * 256); this.kutu = new Float32Array(4 * 256);
    this.c = 0; this.ek = 0;
    this.oran = null;                 // (yakınlık) → 0..1: uzak bakışta artan en ve saydamlık
    this.acik = 11; this.donem = 18;  // kesik çizginin dolu boyu ve dönemi, çizgi birimi
    this.bosalt();
  }

  bosalt() { this.n = this.nDolgu = this.nParca = 0; this.ox = this.oy = NaN; this.yeni = true; }

  renk(rgb, saydamlik, ek = 0) { this.c = ((rgb & 0xffffff) | (Math.round(saydamlik * 255) << 24)) >>> 0; this.ek = ek; }

  _yer(k) {
    if ((this.n + k) * KOSE_BOY <= this.f.length) return;
    const f = new Float32Array(Math.max(this.f.length * 2, (this.n + k) * KOSE_BOY));
    f.set(this.f); this.f = f; this.u = new Uint32Array(f.buffer);
  }

  _kose(x, y, dx, dy, en, enEk, yan, boy, ix, iy, ip) {
    if (this.ox !== this.ox) { this.ox = Math.round(x); this.oy = Math.round(y); }   // başlangıca göre: 32 bitte piksel altı kayma olmaz
    const f = this.f, o = this.n++ * KOSE_BOY;
    f[o] = x - this.ox; f[o + 1] = y - this.oy; f[o + 2] = dx; f[o + 3] = dy; f[o + 4] = en; f[o + 5] = enEk;
    f[o + 6] = yan; f[o + 7] = boy; f[o + 8] = ix; f[o + 9] = iy; f[o + 10] = ip; this.u[o + 11] = this.c; f[o + 12] = this.ek;
  }

  /** ucgen: köşe dizisi [x, y] × 3 × N */
  dolgu(ucgen) {
    this._yer(ucgen.length / 2);
    for (let i = 0; i < ucgen.length; i += 2) this._kose(ucgen[i], ucgen[i + 1], 0, 0, 0, 0, 0, -1, 0, 0, 0);
    this.nDolgu = this.n;
  }

  _parca(ilk, x0, y0, x1, y1) {
    const i = this.nParca++;
    if (i * 2 >= this.parca.length) {
      const p = new Int32Array(this.parca.length * 2), k = new Float32Array(this.kutu.length * 2);
      p.set(this.parca); k.set(this.kutu); this.parca = p; this.kutu = k;
    }
    this.parca[i * 2] = ilk; this.parca[i * 2 + 1] = this.n - ilk;
    const o = i * 4, k = this.kutu;
    k[o] = x0; k[o + 1] = y0; k[o + 2] = x1; k[o + 3] = y1;
  }

  /**
   * en + enEk × oran kalınlığında çizgi. ic verilirse her nokta [birim x, birim y, en çok] yönünde pay birim (sinir dünya pikselini
   * geçmeden) içeri kayar. uc: uçları yarım en kadar uzat (birleşen iki kenar arasında çentik kalmasın).
   * kesikli: false düz, true kesik, 2 elle çekilmiş (kalınlığı oynayan) çizgi.
   */
  cizgi(yol, en, enEk, ic = null, pay = 0, sinir = 0, kesikli = false, uc = false) {
    const { n, k } = yol, ilk = this.n, y = en / 2, ye = enEk / 2;
    this._yer(n * 2 + 2);
    for (let i = 0; i < n; i++) {
      const o = i * 5, nx = k[o + 2], ny = k[o + 3], t = uc ? (i === 0 ? -1 : i === n - 1 ? 1 : 0) : 0, boy = kesikli === 2 ? -2 - k[o + 4] : kesikli ? k[o + 4] : -1;
      const tx = ny * t, ty = -nx * t;                    // teğet = dikmenin çeyrek dönüşü
      let ix = 0, iy = 0, ip = 0;
      if (ic) { const s = Math.min(sinir, ic[i * 3 + 2]); if (s > 0) { ix = ic[i * 3] * s; iy = ic[i * 3 + 1] * s; ip = pay / s; } }
      if (i === 0) this._kose(k[o], k[o + 1], nx + tx, ny + ty, y, ye, 1, boy, ix, iy, ip);
      this._kose(k[o], k[o + 1], nx + tx, ny + ty, y, ye, 1, boy, ix, iy, ip);
      this._kose(k[o], k[o + 1], tx - nx, ty - ny, y, ye, -1, boy, ix, iy, ip);
      if (i === n - 1) this._kose(k[o], k[o + 1], tx - nx, ty - ny, y, ye, -1, boy, ix, iy, ip);
    }
    this._parca(ilk, yol.x0, yol.y0, yol.x1, yol.y1);
  }

  /** İçe doğru sönen ışıma: yoldan p0 … p1 birim içeride, saydamlığı a0 → a1 (ek: uzak bakışta artan). yol.pay: noktanın üst sınırı */
  isima(yol, rgb, p0, p1, a0, a1, ek0, ek1) {
    const { n, k, ic, pay } = yol, ilk = this.n;
    this._yer(n * 2 + 2);
    for (let i = 0; i < n; i++) {
      const o = i * 5, z = 1 / pay[i], ix = ic[i * 3] * pay[i], iy = ic[i * 3 + 1] * pay[i];
      this.renk(rgb, Math.max(a0, 0.012), ek0);         // sıfır saydam köşe gölgelendiricide atılır: üçgen bozulmasın
      if (i === 0) this._kose(k[o], k[o + 1], 0, 0, 0, 0, 0, -1, ix, iy, p0 * z);
      this._kose(k[o], k[o + 1], 0, 0, 0, 0, 0, -1, ix, iy, p0 * z);
      this.renk(rgb, Math.max(a1, 0.012), ek1);
      this._kose(k[o], k[o + 1], 0, 0, 0, 0, 0, -1, ix, iy, p1 * z);
      if (i === n - 1) this._kose(k[o], k[o + 1], 0, 0, 0, 0, 0, -1, ix, iy, p1 * z);
    }
    this._parca(ilk, yol.x0, yol.y0, yol.x1, yol.y1);
  }

  /** Dolu daire (bas = 0, son = 16) ya da dilim; r çizgi birimi, basik: dikey sıkışma */
  daire(x, y, r, basik = 1, bas = 0, son = 16) {
    const ilk = this.n;
    this._yer(son - bas + 3);
    for (let i = 0, a = bas, b = son; a <= b; i++) {      // iki uçtan ortaya: dışbükey çokgenin şeridi
      const c = CEMBER[(i % 2 ? b-- : a++) % 16], ek = i === 0 || a > b;
      this._kose(x, y, c[0], c[1] * basik, r, 0, 0, -1, 0, 0, 0);
      if (ek) this._kose(x, y, c[0], c[1] * basik, r, 0, 0, -1, 0, 0, 0);
    }
    this._parca(ilk, x, y, x, y);
  }

  halka(x, y, r, en, basik = 1) {
    const ilk = this.n;
    this._yer(36);
    for (let i = 0; i <= 16; i++) {
      const c = CEMBER[i];
      if (i === 0) this._kose(x, y, c[0], c[1] * basik, r - en / 2, 0, 0, -1, 0, 0, 0);
      this._kose(x, y, c[0], c[1] * basik, r - en / 2, 0, 0, -1, 0, 0, 0);
      this._kose(x, y, c[0], c[1] * basik, r + en / 2, 0, 0, -1, 0, 0, 0);
      if (i === 16) this._kose(x, y, c[0], c[1] * basik, r + en / 2, 0, 0, -1, 0, 0, 0);
    }
    this._parca(ilk, x, y, x, y);
  }

  /** Yalnız ekrana değen parçalar; ekran kartında art arda duranlar tek çizimde birleşir */
  ciz(gl, v, px, oran) {
    if (oran > 0.004 && this.nDolgu) gl.drawArrays(gl.TRIANGLES, 0, this.nDolgu);
    const { parca, kutu, nParca } = this, pay = 44 * px;   // en geniş çizgi + içe kayan ışıma
    const x0 = v.x - pay, y0 = v.y - pay, x1 = v.right + pay, y1 = v.bottom + pay;
    let bas = -1, son = 0;
    for (let i = 0, o = 0; i < nParca; i++, o += 4) {
      if (kutu[o] > x1 || kutu[o + 2] < x0 || kutu[o + 1] > y1 || kutu[o + 3] < y0) continue;
      const ilk = parca[i * 2], adet = parca[i * 2 + 1];
      if (bas >= 0 && ilk - son > 200) { gl.drawArrays(gl.TRIANGLE_STRIP, bas, son - bas); bas = -1; }
      if (bas < 0) bas = ilk;
      son = ilk + adet;
    }
    if (bas >= 0) gl.drawArrays(gl.TRIANGLE_STRIP, bas, son - bas);
  }

  /** Birleşik hat kurulamadıysa: aynı ağ işlemcide genişletilip Graphics komutlarına yazılır (kesik çizgi soluk düz çizgi olur) */
  yedek(g, px, oran) {
    const { f, u } = this, X = [0, 0, 0], Y = [0, 0, 0];
    const ucgen = (i) => {
      for (let j = 0; j < 3; j++) {
        const o = (i + j) * KOSE_BOY, e = (f[o + 4] + f[o + 5] * oran) * px, k = Math.min(1, f[o + 10] * px);
        X[j] = f[o] + this.ox + f[o + 2] * e + f[o + 8] * k; Y[j] = f[o + 1] + this.oy + f[o + 3] * e + f[o + 9] * k;
      }
      const o = i * KOSE_BOY, c = u[o + 11], a = Math.min(1, (c >>> 24) / 255 + f[o + 12] * oran) * (f[o + 7] >= 0 ? 0.6 : 1);
      if (a > 0.003) g.fillStyle(c & 0xffffff, a).fillTriangle(X[0], Y[0], X[1], Y[1], X[2], Y[2]);
    };
    g.clear();
    for (let i = 0; i < this.nDolgu; i += 3) ucgen(i);
    for (let i = 0; i < this.nParca; i++) for (let j = 1, b = this.parca[i * 2]; j < this.parca[i * 2 + 1] - 3; j++) ucgen(b + j);
  }
}

let ortak = null;       // { R, hat, agHat }

/** Graphics'e çizgi ağı takar: g.ag. Ağ, nesnenin kendi derinliğinde çizilir. */
export function pisir(gfx) {
  if (!gfx || gfx.ag) return gfx;
  const ag = gfx.ag = new CizgiAgi(), proto = Object.getPrototypeOf(gfx);
  if (!ortak) {
    let son = 0;
    const kur = (kamera) => {
      if (!ag.yeni && Math.abs(Math.log(kamera.zoom / son)) < 0.08) return;
      ag.yeni = false; son = kamera.zoom;
      ag.yedek(gfx, birim(son), ag.oran ? ag.oran(son) : 0);
    };
    for (const ad of ['renderWebGL', 'renderCanvas']) gfx[ad] = function (r, src, kamera, ...ek) { kur(kamera); proto[ad].call(this, r, src, kamera, ...ek); };
    return gfx;
  }
  const { R, agHat: p } = ortak, gl = R.gl;
  let tampon = null;
  gfx.renderWebGL = function (renderer, src, camera) {
    if (!ag.n) return;
    camera.addToRenderList(src);
    renderer.pipelines.set(p, src);                      // önce: bekleyen paket kendi tamponuyla boşalsın
    if (!tampon) tampon = renderer.createVertexBuffer(KOSE_BOY * 4, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, tampon.webGLBuffer);
    p.activeBuffer = tampon;
    if (ag.yeni) { ag.yeni = false; gl.bufferData(gl.ARRAY_BUFFER, ag.f.subarray(0, ag.n * KOSE_BOY), gl.STATIC_DRAW); }
    p.currentShader.setAttribPointers();
    const m = camera.matrix, z = camera.zoom, px = birim(z), oran = ag.oran ? ag.oran(z) : 0;
    const x = ag.ox - camera.scrollX, y = ag.oy - camera.scrollY;
    p.set4f('uDiz', m.a, m.b, m.c, m.d);
    p.set2f('uYer', m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
    p.set3f('uBirim', px, oran, 1 / (z * px));
    // Kesik çizginin dönemi yakınlaşırken akmaz: dünyada sabittir, yakınlık iki katına çıkınca yarılanır
    const kat = Math.log2(px), tam = Math.floor(kat), g = Math.min(1, Math.max(0, (kat - tam - 0.88) / 0.12));
    p.set4f('uKesik', ag.acik / ag.donem, 1.4 * ag.donem * 2 ** tam, g * g * (3 - 2 * g), 1 / z);
    p.set2f('uSon', camera.alpha * src.alpha, 1 / (z * px));
    ag.ciz(gl, camera.worldView, px, oran);
  };
  const eski = () => { ag.yeni = true; };                // ekran kartı bağlantısı geri gelince yeniden yükle
  R.on('restorewebgl', eski);
  gfx.once('destroy', () => {
    R.off('restorewebgl', eski);
    if (tampon) R.deleteBuffer(tampon);
    tampon = null;
  });
  return gfx;
}

// ---------------------------------------------------------------- ışık damgaları

/** Işık haritasına damga basar: basla(rt, renk) → damga(...) × N → bitir(). Hepsi tek pakettir. */
export class Isik {
  /** rt: RenderTexture; önce bütün yüzey renk ile (0xRRGGBB) doldurulur */
  basla(rt, renk) {
    if (!ortak) { this.rt = rt; rt.clear(); rt.fill(renk, 1); return; }      // birleşik hat kurulamadı: Phaser'ın kendi damgası
    const { R, hat } = ortak, h = rt.texture.renderTarget, gl = R.gl;
    R.setBlendMode(NORMAL);
    h.bind(true);
    gl.clearColor((renk >> 16 & 255) / 255, (renk >> 8 & 255) / 255, (renk & 255) / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    R.pipelines.set(hat);
    this.h = h;
    this.kx = R.projectionWidth / h.width; this.ky = R.projectionHeight / h.height; this.H = h.height;
    rt.texture.dirty = true;
  }

  /** frame'i (cx, cy) merkezine, yarı boyları hw × hh, açısı (cos, sin) olacak biçimde basar; add: toplayarak */
  damga(frame, cx, cy, hw, hh, cos, sin, renk, alfa, add) {
    if (!ortak) {
      this.rt.stamp(frame.texture.key, frame.name, cx, cy, { scaleX: (2 * hw) / frame.width, scaleY: (2 * hh) / frame.height, rotation: Math.atan2(sin, cos), alpha: alfa, tint: renk, blendMode: add ? ADD : NORMAL });
      return;
    }
    const { hat } = ortak, { kx, ky, H } = this;
    const c = ((renk & 0xffffff) | ((alfa * 255 | 0) << 24)) >>> 0;
    const ax = hw * cos, ay = hw * sin, bx = -hh * sin, by = hh * cos;
    if (hat.vertexCount + 6 > hat.vertexCapacity) hat.flush();
    const unit = hat.setTexture2D(frame.glTexture);
    // Yüzey baş aşağı saklanır: y terslenir
    hat.batchQuad(null, (cx - ax - bx) * kx, (H - (cy - ay - by)) * ky, (cx - ax + bx) * kx, (H - (cy - ay + by)) * ky,
      (cx + ax + bx) * kx, (H - (cy + ay + by)) * ky, (cx + ax - bx) * kx, (H - (cy + ay - by)) * ky,
      frame.u0, frame.v0, frame.u1, frame.v1, c, c, c, c, add ? EK_ADD : 0, frame.glTexture, unit);
  }

  bitir() { if (ortak) { this.h.unbind(true); this.h = null; } }
}

// ---------------------------------------------------------------- liste işleri

const derinlik = (a, b) => a._depth - b._depth;
let yerler = new Int32Array(4096), derin = new Float64Array(4096);

/**
 * Görünen çocuklar, derinlik sırasında: her karede aynı dizi. Phaser'da bütün listenin (2000+, çoğu ekran dışı) her karede
 * sıralanması ve süzülmesi ayrı iki geçişti. Burada yalnız görünenler ekleme sıralamasıyla dizilir ve listedeki kendi yerlerine
 * sıralı geri yazılır: liste hep neredeyse sıralı kalır, eşit derinlikte eski sıra korunur.
 */
function gorunenler(cocuk, camera) {
  const out = this._gorunen || (this._gorunen = []);
  if (yerler.length < cocuk.length) { yerler = new Int32Array(cocuk.length * 2); derin = new Float64Array(cocuk.length * 2); }
  let n = 0, kaydi = 0;
  for (let i = 0; i < cocuk.length; i++) {
    const o = cocuk[i];
    if (o.renderFlags !== 15 || !o.willRender(camera)) continue;      // gizli nesnenin renderFlags'i 15 değildir
    const d = o._depth;
    yerler[n] = i;
    let j = n++;
    if (kaydi < 30000) while (j > 0 && derin[j - 1] > d) { out[j] = out[j - 1]; derin[j] = derin[j - 1]; j--; kaydi++; }
    out[j] = o; derin[j] = d;
  }
  out.length = n;
  if (kaydi >= 30000) out.sort(derinlik);                              // toplu ekleme: baştan sırala
  if (kaydi) for (let k = 0; k < n; k++) cocuk[yerler[k]] = out[k];
  return out;
}

/** Ekran dışındaki sonsuz döngülü sprite'ın karesi ilerletilmez; bir kerelik animasyonlar (bitiş olayı) sürer */
function guncelle(time, delta) {
  const l = this._active;
  for (let i = 0, n = l.length; i < n; i++) {
    const o = l[i];
    if (!o.active || (!o.visible && o.type === 'Sprite' && o.anims.currentAnim?.repeat === -1)) continue;
    o.preUpdate(time, delta);
  }
}

/** Sahne kurulurken, ilk nesneden önce bir kez. WebGL yoksa false: her şey Phaser'ın kendi yoluyla çalışır. */
export function hizlandir(scene) {
  const R = scene.renderer, P = R?.pipelines, G = window.Phaser?.Renderer?.WebGL?.Pipelines;
  scene.children.depthSort = bos;                                      // sıralama görünenler süzülürken yapılır
  scene.cameras.getVisibleChildren = gorunenler;
  const up = scene.sys.updateList;
  up.sceneUpdate = guncelle;
  scene.events.off('update', Object.getPrototypeOf(up).sceneUpdate, up).off('update', guncelle, up).on('update', guncelle, up);
  if (!R?.gl || !G?.MultiPipeline) return false;
  if (ortak?.R === R) return true;
  try {
    const hat = P.add('Birlesik', birlesikKur(scene.game, Phaser.Renderer.WebGL.Utils));
    P.add('TeamColor', takimKapisi(hat));
    const agHat = P.add('CizgiAgi', new Phaser.Renderer.WebGL.WebGLPipeline({
      game: scene.game, name: 'CizgiAgi', batchSize: 1, vertShader: AG_VS, fragShader: AG_FS,
      attributes: [{ name: 'inPosition', size: 2 }, { name: 'inDik', size: 2 }, { name: 'inEn', size: 2 }, { name: 'inIz', size: 2 }, { name: 'inIc', size: 3 },
        { name: 'inTint', size: 4, type: { enum: 0x1401, size: 1 }, normalized: true }, { name: 'inEk', size: 1 }],
    }));
    karisimKur(R, hat);
    P.setDefaultPipeline(hat);
    ortak = { R, hat, agHat };
    return true;
  } catch (e) {
    console.warn('Birleşik çizim hattı kurulamadı:', e);
    return false;
  }
}

/** Derlemesi uzun süren kaynaklar: açılışta işçi önden derler (js/acilis.js → isit), hizlandir aynılarını sürücü önbelleğinden alır */
export function agirKaynaklar(R) {
  const vs = R?.pipelines?.get?.('MultiPipeline')?.config?.vertShader, U = window.Phaser.Renderer.WebGL.Utils;
  return vs ? [[vs, U.parseFragmentShaderMaxTextures(birlesikKaynak(TEAM_COLOR_FS), R.maxTextures)]] : null;
}
