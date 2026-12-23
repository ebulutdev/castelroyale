// Kuşbakışı çizimini hafifleten Phaser katmanı; görünüm değişmez, yalnız ana iş parçacığının işi azalır.
//   • Birleşik çizim hattı: sıradan sprite, takım renkli sprite ve parlama (ADD) aynı pakette gider. Eskiden her geçiş ayrı çizim
//     çağrısıydı: uzak bakışta meşale + asker + bina sırası 700 çağrı ediyordu.
//   • pisir(gfx): Phaser, Graphics komutlarını her karede yeniden üçgenler. Pişmiş çizimin üçgenleri komutlar değişene kadar
//     ekran kartında durur; karede yalnız kamera dizeyi yollanır.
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
  return Object.assign(hat, KOSE);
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

// ---------------------------------------------------------------- pişmiş çizim

const PISMIS_VS = `
#define SHADER_NAME PISMIS_VS
precision highp float;
uniform mat4 uProjectionMatrix;
uniform vec4 uDiz;
uniform vec2 uYer;
attribute vec2 inPosition;
attribute vec4 inTint;
varying vec4 outTint;
void main() {
  vec2 p = vec2(uDiz.x * inPosition.x + uDiz.z * inPosition.y, uDiz.y * inPosition.x + uDiz.w * inPosition.y) + uYer;
  gl_Position = uProjectionMatrix * vec4(p, 1.0, 1.0);
  outTint = inTint;
}`;
const PISMIS_FS = `
#define SHADER_NAME PISMIS_FS
precision mediump float;
uniform float uAlfa;
varying vec4 outTint;
void main() {
  float a = outTint.a * uAlfa;
  gl_FragColor = vec4(outTint.bgr * a, a);
}`;

/** Phaser'ın üçgenleyicisinin çıktısını toplar: hat gibi davranır ama ekrana değil dizilere yazar */
function toplayiciKur(hat, TransformMatrix) {
  const t = Object.create(hat);
  const birim = new TransformMatrix(), calc = new TransformMatrix();
  Object.assign(t, {
    calcMatrix: calc, polygonCache: [], firstQuad: [0, 0, 0, 0, 0], prevQuad: [0, 0, 0, 0, 0],
    fillTint: { TL: 0, TR: 0, BL: 0, BR: 0 }, strokeTint: { TL: 0, TR: 0, BL: 0, BR: 0 },
    f: new Float32Array(3 * 6 * 4096), u: null, n: 0, ox: 0, oy: 0,
  });
  t.u = new Uint32Array(t.f.buffer);
  t.yer = (k) => {
    if ((t.n + k) * 3 <= t.f.length) return;
    const f = new Float32Array(t.f.length * 2);
    f.set(t.f); t.f = f; t.u = new Uint32Array(f.buffer);
  };
  const kose = (x, y, c) => {
    if (!t.n) { t.ox = Math.round(x); t.oy = Math.round(y); }   // başlangıca göre saklanır: 32 bit kayan noktada piksel altı kayma olmaz
    const o = t.n++ * 3;
    t.f[o] = x - t.ox; t.f[o + 1] = y - t.oy; t.u[o + 2] = c;
  };
  t.batchQuad = (go, x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, tl, tr, bl, br) => {
    t.yer(6);
    kose(x0, y0, tl); kose(x1, y1, bl); kose(x2, y2, br); kose(x0, y0, tl); kose(x2, y2, br); kose(x3, y3, tr);
  };
  t.batchTri = (go, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, tl, tr, bl) => {
    t.yer(3);
    kose(x0, y0, tl); kose(x1, y1, tr); kose(x2, y2, bl);
  };
  const kam = { alpha: 1, scrollX: 0, scrollY: 0, matrix: birim, addToRenderList: bos };
  t.renderer = { pipelines: { set: () => t, preBatch: bos, postBatch: bos } };
  const kaynak = { type: 'Graphics', commandBuffer: null, pipeline: t, alpha: 1, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, scrollFactorX: 1, scrollFactorY: 1 };
  t.topla = (render, komut) => {
    t.n = 0;
    kaynak.commandBuffer = komut;
    render(t.renderer, kaynak, kam, null);
    kaynak.commandBuffer = null;
    return t.n;
  };
  return t;
}

let ortak = null;       // { R, hat, pismis, toplayici }

/**
 * Graphics'i pişmiş çizime çevir. Kullanımı değişmez (clear / lineStyle / strokePath …); komutlar değişmediği karelerde
 * üçgenleme de yükleme de yapılmaz. Her karede yeniden çizilen katmana kazancı yoktur.
 */
export function pisir(gfx) {
  if (!ortak || !gfx || gfx._pisik) return gfx;
  const { R } = ortak, proto = Object.getPrototypeOf(gfx);
  const b = gfx._pisik = { surum: 0, son: -1, uzun: -1, n: 0, ox: 0, oy: 0, tampon: null };
  gfx.clear = function () { b.surum++; return proto.clear.call(this); };
  gfx.renderWebGL = function (renderer, src, camera, parent) {
    const komut = src.commandBuffer;
    if (!komut.length) return;
    if (parent) { proto.renderWebGL.call(src, renderer, src, camera, parent); return; }
    const { pismis: p, toplayici: t } = ortak, gl = renderer.gl;
    camera.addToRenderList(src);
    const yeni = b.son !== b.surum || b.uzun !== komut.length;
    if (yeni) {
      b.n = t.topla(proto.renderWebGL, komut);
      b.ox = t.ox; b.oy = t.oy; b.son = b.surum; b.uzun = komut.length;
    }
    if (!b.n) return;
    renderer.pipelines.set(p, src);                      // önce: bekleyen paket kendi tamponuyla boşalsın
    if (!b.tampon) b.tampon = renderer.createVertexBuffer(12, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.tampon.webGLBuffer);
    p.activeBuffer = b.tampon;
    if (yeni) gl.bufferData(gl.ARRAY_BUFFER, t.f.subarray(0, b.n * 3), gl.STATIC_DRAW);
    p.currentShader.setAttribPointers();
    // kamera × nesne × başlangıç kayması (Phaser GetCalcMatrix ile aynı çarpım, çift duyarlıkta)
    const m = camera.matrix, c = Math.cos(src.rotation), s = Math.sin(src.rotation);
    const sa = c * src.scaleX, sb = s * src.scaleX, sc = -s * src.scaleY, sd = c * src.scaleY;
    const se = src.x - camera.scrollX * src.scrollFactorX + sa * b.ox + sc * b.oy;
    const sf = src.y - camera.scrollY * src.scrollFactorY + sb * b.ox + sd * b.oy;
    p.set4f('uDiz', m.a * sa + m.c * sb, m.b * sa + m.d * sb, m.a * sc + m.c * sd, m.b * sc + m.d * sd);
    p.set2f('uYer', m.a * se + m.c * sf + m.e, m.b * se + m.d * sf + m.f);
    p.set1f('uAlfa', camera.alpha * src.alpha);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  };
  const eski = () => { b.son = -1; };                    // ekran kartı bağlantısı geri gelince yeniden yükle
  R.on('restorewebgl', eski);
  gfx.once('destroy', () => {
    R.off('restorewebgl', eski);
    if (b.tampon) R.deleteBuffer(b.tampon);
    b.tampon = null;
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
    const pismis = P.add('Pismis', new Phaser.Renderer.WebGL.WebGLPipeline({
      game: scene.game, name: 'Pismis', batchSize: 1, vertShader: PISMIS_VS, fragShader: PISMIS_FS,
      attributes: [{ name: 'inPosition', size: 2 }, { name: 'inTint', size: 4, type: { enum: 0x1401, size: 1 }, normalized: true }],
    }));
    karisimKur(R, hat);
    P.setDefaultPipeline(hat);
    ortak = { R, hat, pismis, toplayici: toplayiciKur(hat, Phaser.GameObjects.Components.TransformMatrix) };
    return true;
  } catch (e) {
    console.warn('Birleşik çizim hattı kurulamadı:', e);
    return false;
  }
}
