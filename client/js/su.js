// Kuşbakışının suyu: deniz, göl, nehir. Dalga dokusu (art/gorsel/deniz.py) ve derinlik haritası komutan gözüyle ortaktır.
//  * Karolara pişmiş su düz ve duruktur: zemin.js, karonun su rengindeki pikselini buradaki canlı yüzeyle değiştirir. Kaya, köpük, kıyı gölgesi karodan kalır.
//  * Karonun bittiği açık denizi deniz.js aynı işlevle boyar: arada sınır görünmez.
//  * Hava, mevsim ve gece weather.js'ten: yağmurda kurşuni ve halkalı, fırtınada köpüklü, gece ay pırıltılı. Donan göl karodaki buzdur.
import { store } from './store.js';
import { WIND_X, WIND_Z, rainAt, overcastAt, stormAt, seasonMix } from './weather.js';
import { loadPack } from './fp/kfp.js';
import { turn } from './fp/jobs.js';
import { derinlik, kiyiUzakligi, TOP, SPAN, UZAK_M } from './derinlik.js';

export const M_X = 67.88, M_Y = 48;      // 1 m'nin dünyadaki eni ve boyu (px)
const TABAN = -0.85;                     // su düzeyi (m): ekranda M_Y kadar aşağı kayar
const EN = [16, 6.7, 61];                // üç dalga katmanının dünyadaki eni (m)
const HIZ = [0.62, 0.95, 1.25];          // m/sn
// Uzak bakışın iki dalga takımı. 61 m'lik katman kıta boyunda göllerden iri görünür; kamera uzaklaşırken yerini bunlara bırakır.
const EN_U = [15.25, 12.8], HIZ_U = [0.85, 1.0];

export const SU = `
uniform sampler2D tDalga, tDerin;
uniform vec4 uSuMap, uSuA, uSuB;         // A: pikselin boyu (m), yağmur, rüzgâr, saat (sn) · B: gece, kapalı gök, donmuş göl, ayrıntı (<0: su çizilmez)
uniform vec4 uSuK, uSuL;                 // dalga katmanlarının kayması; L.zw: kıyı dalgasının evresi
uniform vec4 uSuD, uSuU;                 // uzak dalgaların kayması · uzak bakış payı (0: yakın, bugünkü su), yavaş genlik evresi, 1/ekran eni, 1/ekran boyu
uniform vec3 uSig, uDerin, uGok;
uniform vec3 uUzak[4];                   // uzak bakışın renkleri: kıyı suyu, orta su, açık deniz, göl kıyısı (su.js → guncelle)
vec2 suDamla(vec2 p, float t, float guc) {
  vec2 i = floor(p), f = p - i, h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5453);
  float q = t * (0.9 + 0.5 * h.x) + h.y * 7.0, y = fract(q); vec2 o = 0.3 + 0.4 * fract(h * 17.0 + floor(q) * 0.618), d = f - o; float r = length(d), w = r - y * 0.30;
  return d / max(r, 0.02) * sin(w * 40.0) * exp(-w * w * 420.0) * (1.0 - y) * step(h.x * 0.6, guc);
}
// m: yer (x, z metre), der: derinlik (m), acik: açık deniz payı, kiyi: derinlik dokusundaki yer ve kıyıya uzaklık kanalı, golge: karoya pişmiş kaya gölgesi
vec3 suYuzu(vec2 m, float der, float acik, vec3 kiyi, float golge) {
  float px = uSuA.x, yag = uSuA.y, ruz = uSuA.z, gece = uSuB.x;
  float yakin = 1.0 - smoothstep(0.05, 0.16, px), cok = 1.0 - smoothstep(0.016, 0.050, px), uzak = smoothstep(0.03, 0.12, px);
  float sik = uSuU.x, uzk = 0.0, derine = 0.0, open = acik * smoothstep(0.1, 1.1, der), kisma = 0.42 + 0.58 * open;
  vec4 a = texture2D(tDalga, m / ${EN[0].toFixed(1)} + uSuK.xy), c = vec4(0.5, 0.5, 0.0, 0.5);
  if (sik < 0.999) c = texture2D(tDalga, m / ${EN[2].toFixed(1)} + uSuL.xy);
  vec2 n = (a.xy - 0.5) * mix(mix(0.55, 1.0, yakin), 0.55, sik) + (c.xy - 0.5) * (0.45 + 0.75 * uzak) * (1.0 - sik);
  float dantel = a.a;
  if (sik > 0.001) {                     // uzak bakış: sık dalga, çapraz eşi ve 90-120 m'lik yavaş genlik (döşeme tekrarı seçilmez)
    vec4 d = texture2D(tDalga, vec2(0.927 * m.x + 0.375 * m.y, 0.927 * m.y - 0.375 * m.x) / ${EN_U[0].toFixed(1)} + uSuD.xy);
    vec2 u = d.xy - 0.5; u = vec2(0.927 * u.x - 0.375 * u.y, 0.375 * u.x + 0.927 * u.y);
    float gen = 0.0;
    if (uSuB.w > 0.5) {                  // zayıf kademede tek takım, sabit genlik
      vec2 e = texture2D(tDalga, vec2(0.788 * m.x - 0.616 * m.y, 0.788 * m.y + 0.616 * m.x) / ${EN_U[1].toFixed(1)} + uSuD.zw).xy - 0.5;
      u = u * 0.86 + vec2(0.788 * e.x + 0.616 * e.y, 0.788 * e.y - 0.616 * e.x) * 0.66;
      gen = sin(dot(m, vec2(0.053, 0.029)) + uSuU.y) + sin(dot(m, vec2(-0.031, 0.042)) - uSuU.y + 1.7) + sin(dot(m, vec2(0.017, -0.066)) + 4.1);
    }
    n += u * (1.33 + 0.12 * gen) * sik;
    c.b = mix(c.b, d.b, sik);
    if (der < 0.85) {                    // kıyı köpüğü uzakta dantelle değil yumuşak bir desenle kıvrılır ve kopar: ne noktalanır ne düz halka olur
      float dal = sin(dot(m, vec2(0.92, 0.55)) + 1.8 * sin(dot(m, vec2(-0.41, 0.73)))) + 0.6 * sin(dot(m, vec2(-1.7, 1.3)) + 1.5 * sin(dot(m, vec2(1.1, 0.8))));
      c.a = mix(c.a, 0.33 + 0.04 * gen + 0.13 * sin(dot(m, vec2(0.31, 0.22))) * sin(dot(m, vec2(-0.19, 0.35))) + 0.10 * dal, sik);
    }
    // Kıyıya uzaklık (m; ızgaranın dışına taşan boy eklenir). Dalga kıyıda söner, 6 m açıkta tam değerini alır, kıtadan uzaklaştıkça yatışır. Göl küçük dalgalıdır
    uzk = kiyi.z * ${UZAK_M.toFixed(1)} + length(max(abs(kiyi.xy - 0.5) - 0.5, 0.0) / uSuMap.zw);
    derine = smoothstep(4.0, 30.0, uzk);
    kisma = mix(kisma, mix(0.36 * smoothstep(-0.5, 3.0, uzk), smoothstep(0.0, 6.0, uzk) * (1.0 - 0.18 * derine), acik), sik);
  }
  if (uSuB.w > 0.5 && px < 0.16 && sik < 0.999) {       // ikinci dalga takımı: ilkine çapraz, daha sık
    vec4 b = texture2D(tDalga, vec2(0.80 * m.x + 0.60 * m.y, 0.80 * m.y - 0.60 * m.x) / ${EN[1].toFixed(1)} + uSuK.zw);
    vec2 s = b.xy - 0.5; n += vec2(0.80 * s.x - 0.60 * s.y, 0.60 * s.x + 0.80 * s.y) * 0.62 * yakin * (1.0 - sik);
    dantel = mix(dantel, b.a, 0.55 * (1.0 - sik));
  }
  n *= kisma * mix(0.62 + 0.75 * ruz, 0.77 + 0.25 * ruz + 0.65 * max(ruz - 0.4, 0.0), sik);      // uzakta sakin havanın esintisi az, fırtına tam görünür
  if (yag > 0.02 && cok > 0.0) n += (suDamla(m * 1.7, uSuA.w, yag) + suDamla(m * 2.5 + 4.3, uSuA.w * 1.13, yag)) * 0.20 * cok;
  vec3 N = normalize(vec3(-n.x, 1.0, -n.y));
  vec3 col = uDerin;
  if (sik < 0.999) col = mix(mix(uSig * vec3(0.52, 0.60, 0.50), uDerin * vec3(1.0, 0.86, 0.72), smoothstep(0.0, 0.80, der)), mix(uSig, uDerin, smoothstep(0.0, 1.45, der)), acik);      // göl ve nehir: koyu, yosuna çalan su
  if (sik > 0.001) {                     // uzak bakışın rengi kıyıya uzaklıktan: sığ su yumuşakça derine, 30 m'de lacivert arduvaza iner; göl aynı suyun kıyıya yakın hâli
    vec3 s = mix(mix(uUzak[0], uUzak[1], smoothstep(-0.5, 6.0, uzk)), uUzak[2], derine);
    // Kenar karartması: yalnız açık denizde, yalnız uzak bakışta; kıtanın üstüne düşmez
    if (uSuB.w > 0.5) { vec2 ek = gl_FragCoord.xy * uSuU.zw - 0.5; s *= 1.0 - 0.14 * smoothstep(0.17, 0.46, dot(ek, ek)) * smoothstep(2.0, 14.0, uzk); }
    col = mix(col, mix(mix(uUzak[3], uUzak[1], smoothstep(0.0, 2.4, uzk)), s, acik), sik);
  }
  float isik = dot(N, vec3(-0.499, 0.669, -0.549)) / 0.669;                                          // ışık sol üstten, gölgeler sağ alta: karolarla aynı
  col *= mix(1.0, isik, 0.85);
  col += uSig * 0.30 * (1.0 - 0.75 * sik) * smoothstep(0.02, 0.30, -n.y * 0.8 + n.x * 0.6) * open;                         // sırtından ışık geçen dalga
  float F = 0.05 + 0.95 * pow(1.0 - max(dot(N, vec3(0.0, 0.7071, 0.7071)), 0.0), 3.2);
  col = mix(col, uGok, min(F * mix(1.5, 1.9, sik * (1.0 - acik)), 0.55));
  col *= mix(1.0, golge, 1.0 - 0.6 * uSuB.y);
  float par = pow(max(dot(N, vec3(-0.298, 0.953, 0.047)), 0.0), mix(240.0, 90.0, uzak));             // güneş (gece ay) pırıltısı: yalnız uygun eğimdeki dalgada
  float pul = smoothstep(0.42, 0.80, dantel);
  col += mix(vec3(1.0, 0.94, 0.78) * 0.62, vec3(0.62, 0.74, 1.0) * 0.40, gece) * par * mix(0.45, pul * 1.8, yakin) * (1.0 - 0.94 * uSuB.y) * golge * mix(0.35 + 0.65 * open, mix(0.55, 0.38, acik) * uSuB.w, sik);
  // Köpük: kıyıya yürüyen çizgiler, su kenarı, rüzgârda beyazlanan dalga başları
  float cizgi = 0.0, kenar = 0.0;
  if (der < 0.85) {
    float evre = der * 10.5 + uSuL.z + c.a * 6.0;
    cizgi = pow(0.5 + 0.5 * sin(evre), 9.0 + 7.0 * sik) * smoothstep(0.85, 0.12, der) * mix(0.25, 1.0, acik) * smoothstep(0.30, 0.62, c.a + 0.12);
    kenar = smoothstep(mix(0.07, 0.20, acik) * (0.80 + 0.35 * sin(uSuL.w + c.a * 14.0)), 0.0, der) * mix(0.42, 1.0, acik);
  }
  float bas = (a.b * 0.9 + c.b * uzak * mix(0.8, 2.0, sik)) * open * smoothstep(0.30, 0.62, ruz) * (1.0 - 0.50 * sik);
  float kopuk = clamp(max(max(cizgi * 0.85, kenar), bas) * smoothstep(0.34, 0.66, mix(dantel, 0.56, uzak) + kenar * 0.25), 0.0, 1.0);
  return mix(col, mix(vec3(0.80, 0.88, 0.90), vec3(0.42, 0.53, 0.70), gece) * mix(1.0, 0.80, uSuB.y), kopuk * 0.85);
}`;

const ACIK_VS = `
precision highp float;
attribute vec2 aM;
uniform vec4 uKam;
varying vec2 vM;
void main() { vM = (aM - uKam.zw) / uKam.xy; gl_Position = vec4(aM, 0.0, 1.0); }`;
const ACIK_FS = `
precision highp float;
varying vec2 vM;
${SU}
void main() {
  vec2 uv = (vM - uSuMap.xy) * uSuMap.zw;
  vec4 g = texture2D(tDerin, uv);
  float der = ${(TABAN - TOP + SPAN).toFixed(3)} - g.r * ${SPAN.toFixed(3)};
  gl_FragColor = vec4(suYuzu(vM, max(der, 0.9), max(g.g, step(0.0, -der)), vec3(uv, g.b), 1.0), 1.0);
}`;
/** Açılışta işçi önden derler (js/acilis.js → isit) */
export const suKaynak = () => [ACIK_VS, ACIK_FS, ['aM']];

// Mevsimin suyu: sığ, derin, yansıyan gök (ilkbahar, yaz, sonbahar, kırağı, kış); kapalı gök ve gece bunların üstüne gelir
const RENK = [
  [0.20, 0.45, 0.46, 0.050, 0.205, 0.290, 0.50, 0.66, 0.78], [0.18, 0.48, 0.50, 0.040, 0.210, 0.320, 0.52, 0.71, 0.86], [0.24, 0.40, 0.40, 0.065, 0.185, 0.245, 0.56, 0.62, 0.66],
  [0.27, 0.42, 0.46, 0.065, 0.180, 0.250, 0.58, 0.66, 0.72], [0.32, 0.47, 0.55, 0.080, 0.205, 0.290, 0.66, 0.74, 0.82],
];
const KAPALI = [0.23, 0.33, 0.36, 0.070, 0.145, 0.185, 0.47, 0.54, 0.60], GECE = [0.44, 0.56, 0.70, 0.52, 0.58, 0.68, 0.54, 0.64, 0.80];
const ADLAR = ['uSuMap', 'uSuA', 'uSuB', 'uSuK', 'uSuL', 'uSuD', 'uSuU', 'uSig', 'uDerin', 'uGok', 'uUzak'];
const ORTA = [0.80, 0.83, 0.845], ACIKDENIZ = [0.765, 0.80, 0.87], YOSUN = [0.67, 0.69, 0.53];
const yumusak = (a, b, dt, hiz) => a + (b - a) * (1 - Math.exp(-dt * hiz));
const bir = (v) => v - Math.floor(v);
export const gecis = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Ekran kartı başına bir tane (al): zemin.js ve deniz.js paylaşır */
export class Su {
  constructor(R) {
    this.R = R;
    this.harita = null;                  // yüklenen (ya da yüklenmekte olan) haritanın adı
    this.map = new Float32Array([0, 0, 1e-6, 1e-6]);
    this.A = new Float32Array(4); this.B = new Float32Array([0, 0, 0, 1]); this.K = new Float32Array(4); this.L = new Float32Array(4);
    this.D = new Float32Array(4); this.U = new Float32Array(4);
    this.renk = new Float32Array(9); this.uzakRenk = new Float32Array(12);
    this.w5 = new Float32Array(5); this.hedef = new Float32Array(5);
    this.ruz = 0.3; this.t = 0; this.kay = new Float64Array(10); this.oturdu = false;
    this._kur = () => { const h = this.harita; this.harita = null; this.dalga = this.der = this.prog = null; this._dokular(); if (h) this.haritaAl(h); };
    this._dokular();
    R.on('restorewebgl', this._kur);
    R.once?.('destroy', () => R.off('restorewebgl', this._kur));
  }

  _doku(w, h, veri, doseme) {
    const { gl } = this.R, t = gl.createTexture(), once = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (veri instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, veri); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, veri);
    const sar = doseme ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    if (doseme && w > 1) { gl.generateMipmap(gl.TEXTURE_2D); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
    for (const [ad, v] of [[gl.TEXTURE_MIN_FILTER, doseme && w > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, sar], [gl.TEXTURE_WRAP_T, sar]]) gl.texParameteri(gl.TEXTURE_2D, ad, v);
    gl.bindTexture(gl.TEXTURE_2D, once);
    return t;
  }

  /** Dalga dokusu inene dek düz yüzey, harita inene dek açık deniz */
  _dokular() {
    this.hazir = false;
    this.dalga = this._doku(1, 1, new Uint8Array([128, 128, 0, 120]), true);
    this.der = this._doku(1, 1, new Uint8Array([0, 255, 255, 128]), false);
    this.map.set([0, 0, 1e-6, 1e-6]);
    fetch('assets/fx/dalga.webp').then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then((b) => { this.R.gl.deleteTexture(this.dalga); this.dalga = this._doku(b.width, b.height, b, true); b.close(); })
      .catch((e) => console.warn('dalga dokusu:', e.message));
  }

  /** Haritanın derinliği: komutan gözünün de okuduğu paketten (ikinci kez indirilmez) */
  async haritaAl(ad) {
    if (this.harita === ad) return;
    this.harita = ad; this.hazir = false;
    this.map.set([0, 0, 1e-6, 1e-6]);                  // yenisi gelene dek her yer köşe noktasını okur (açık deniz): eski haritanın kıyısı görünmesin
    try {
      const p = await loadPack(`assets/fp/map_${ad}.kfp`), M = p.meta, H = p.get('height'), { data } = await derinlik(H, M);
      if (this.harita !== ad) return;
      // b kanalı kuşbakışında boştur: kıyıya uzaklık. Dizi bu çağrının kendi kopyasıdır, komutan gözü akışını kendi kopyasına yazar
      const uzk = await kiyiUzakligi(H, M);
      await turn();
      if (this.harita !== ad) return;
      for (let i = 0; i < uzk.length; i++) data[i * 4 + 2] = Math.round(uzk[i] * (255 / UZAK_M));
      const w = ((M.x1 - M.x0) * M.cols) / (M.cols - 1), h = ((M.z1 - M.z0) * M.rows) / (M.rows - 1);      // örnek noktaları texel ortasında
      this.R.gl.deleteTexture(this.der);
      this.der = this._doku(M.cols, M.rows, data, false);
      this.map.set([M.x0 - w / M.cols / 2, M.z0 - h / M.rows / 2, 1 / w, 1 / h]);
      this.hazir = true;
    } catch (e) {
      console.warn('su derinliği:', e.message);
      setTimeout(() => { if (this.harita === ad && !this.hazir) this.harita = null; }, 5000);      // guncelle() yeniden ister
    }
  }

  /** Karede bir: hava, mevsim, dalganın kayması. night: 0..1, metrePx: ekran pikselinin boyu (m), uzak: uzak bakış payı 0..1 (deniz.js) */
  guncelle(t, night, metrePx, ayrinti, uzak = 0) {
    const dt = this.oturdu ? Math.min(0.1, Math.max(0, t - this.t)) : 1e3, p = Math.min(1, Math.max(0, Number(store.seasonProgress) || 0)), s = store.season || 'spring', { w5, renk, kay } = this;
    const canli = store.mode === 'playing' || store.mode === 'landing';
    this.t = t; this.oturdu = true;
    seasonMix(s, p, this.hedef);
    for (let i = 0; i < 5; i++) w5[i] = yumusak(w5[i], this.hedef[i], dt, 0.8);
    const yag = canli ? rainAt(s, p) : 0, firtina = canli ? stormAt(s, p) : 0, kapali = canli ? Math.max(overcastAt(s, p) * 0.9, firtina) : 0;
    const A = this.A, B = this.B;
    A[0] = metrePx; A[1] = yumusak(A[1], yag, dt, 0.35); A[3] = t % 512;
    this.ruz = yumusak(this.ruz, 0.30 + 0.09 * Math.sin(t * 0.21) + 0.30 * yag + 0.45 * firtina + 0.12 * night * kapali, dt, 0.5); A[2] = this.ruz;
    B[0] = night; B[1] = yumusak(B[1], kapali, dt, 0.35); B[2] = yumusak(B[2], store.lakesFrozen ? 1 : 0, dt, 1.4); B[3] = ayrinti;
    for (let i = 0; i < 9; i++) {
      let v = 0;
      for (let j = 0; j < 5; j++) v += RENK[j][i] * w5[j];
      renk[i] = (v + (KAPALI[i] - v) * 0.85 * B[1]) * (1 + (GECE[i] - 1) * night);
    }
    const { gl } = this.R, U = this.U;
    U[0] = uzak; U[1] = (t * 0.035) % (Math.PI * 2); U[2] = 1 / gl.drawingBufferWidth; U[3] = 1 / gl.drawingBufferHeight;
    // Uzak bakışın renkleri mevsimin suyundan: doygunluğu kısılmış, kıtadan koyu. Karanlık suda (gece, fırtına) biraz açılır: kapkara olmasın
    const Z = this.uzakRenk, gri = renk[3] * 0.2126 + renk[4] * 0.7152 + renk[5] * 0.0722, griS = (renk[0] + renk[1] + renk[2]) / 3, ac = Math.min(1.18, Math.max(1, 0.176 / Math.max(0.05, gri)));
    for (let i = 0; i < 3; i++) {
      const s = renk[i], r = renk[3 + i];
      Z[i] = (s + (griS - s) * 0.24) * 0.78 * ac;
      Z[3 + i] = (gri + (r - gri) * 0.62) * ORTA[i] * ac;
      Z[6 + i] = (gri + (r - gri) * 0.58) * ACIKDENIZ[i] * ac;
      Z[9 + i] = (s + (renk[1] * YOSUN[i] - s) * 0.45) * 0.60 * ac;
    }
    // Desen kaymanın tersine yürür: dalgalar rüzgârla aynı yana gider
    const d = dt > 1 ? 0 : dt * (0.75 + 0.8 * this.ruz);
    kay[0] = bir(kay[0] - (d * HIZ[0] * WIND_X) / EN[0]); kay[1] = bir(kay[1] - (d * HIZ[0] * WIND_Z) / EN[0]);
    kay[2] = bir(kay[2] - (d * HIZ[1] * 0.97) / EN[1]); kay[3] = bir(kay[3] + (d * HIZ[1] * 0.24) / EN[1]);
    kay[4] = bir(kay[4] - (d * HIZ[2] * WIND_X) / EN[2]); kay[5] = bir(kay[5] - (d * HIZ[2] * WIND_Z) / EN[2]);
    for (let i = 0; i < 2; i++) { const o = 6 + i * 2, m = (d * HIZ_U[i]) / EN_U[i]; kay[o] = bir(kay[o] - m * WIND_X); kay[o + 1] = bir(kay[o + 1] - m * WIND_Z); }
    this.D.set(kay.subarray(6));
    this.K[0] = kay[0]; this.K[1] = kay[1]; this.K[2] = kay[2]; this.K[3] = kay[3]; this.L[0] = kay[4]; this.L[1] = kay[5];
    this.L[2] = (t * 0.85) % (Math.PI * 2); this.L[3] = (t * 0.9) % (Math.PI * 2);
  }

  /** Programın su değişkenlerinin yerleri; dokular 8 ve 9. birimde durur */
  yerler(p) {
    const { gl } = this.R, y = ADLAR.map((ad) => gl.getUniformLocation(p, ad));
    gl.uniform1i(gl.getUniformLocation(p, 'tDalga'), 8);
    gl.uniform1i(gl.getUniformLocation(p, 'tDerin'), 9);
    return y;
  }

  /** Bağlı programa değerleri yaz. acik: harita inmeden karodaki suya dokunulmaz */
  yaz(y, acik = true) {
    const { gl } = this.R, r = this.renk, b3 = this.B[3];
    if (!acik) this.B[3] = -1;
    [this.map, this.A, this.B, this.K, this.L, this.D, this.U].forEach((v, i) => gl.uniform4fv(y[i], v));
    for (let i = 0; i < 3; i++) gl.uniform3f(y[7 + i], r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
    gl.uniform3fv(y[10], this.uzakRenk);
    this.B[3] = b3;
  }

  dokuBagla() {
    const { gl } = this.R;
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.dalga);
    gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, this.der);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Karonun altındaki açık deniz: ekranı kaplayan tek üçgen */
  ciz(camera) {
    const { R } = this, { gl } = R;
    R.pipelines.clear();
    if (!this.prog) {
      const p = gl.createProgram();
      for (const [tur, kod] of [[gl.VERTEX_SHADER, ACIK_VS], [gl.FRAGMENT_SHADER, ACIK_FS]]) { const s = gl.createShader(tur); gl.shaderSource(s, kod); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); }
      gl.bindAttribLocation(p, 0, 'aM');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`deniz gölgelendiricisi: ${gl.getProgramInfoLog(p)}`);
      gl.useProgram(p);
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      this.prog = { p, y: this.yerler(p), kam: gl.getUniformLocation(p, 'uKam') };
    }
    gl.useProgram(this.prog.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    // Ekran (-1..1) = metre × xy + zw
    const m = camera.matrix, kx = 2 / R.projectionWidth, ky = -2 / R.projectionHeight;
    gl.uniform4f(this.prog.kam, m.a * M_X * kx, m.d * M_Y * ky, (m.e - m.a * camera.scrollX) * kx - 1, (m.f - m.d * (camera.scrollY + TABAN * M_Y)) * ky + 1);
    this.dokuBagla();
    this.yaz(this.prog.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    R.currentProgram = null;
  }
}

const olan = new WeakMap();
/** Bu ekran kartının suyu; doku birimi yetmezse null (karodaki su kalır) */
export function suAl(R) {
  if (!R?.gl) return null;
  if (!olan.has(R)) olan.set(R, R.gl.getParameter(R.gl.MAX_TEXTURE_IMAGE_UNITS) >= 10 ? new Su(R) : null);
  return olan.get(R);
}

/** Karo gölgelendiricisine eklenen parça: c (önceden çarpılmış renk), aM (haritadaki yer 0..1), uSuDunya (haritanın eni, boyu: m) */
export const KARO_SU = `
  if (uSuB.w > -0.5 && c.a > 0.02) {
    vec2 m = vB.zw * uSuDunya + vec2(0.0, ${TABAN.toFixed(2)});
    vec2 uv = (m - uSuMap.xy) * uSuMap.zw;
    vec4 g = texture2D(tDerin, uv);
    float der = ${(TABAN - TOP + SPAN).toFixed(3)} - g.r * ${SPAN.toFixed(3)};
    if (der > -0.35) {
      vec3 h = c.rgb / c.a; float mx = max(max(h.r, h.g), h.b);
      float k = smoothstep(0.32, 0.47, (h.b - h.r) / max(mx, 0.04)) * smoothstep(-0.35, -0.08, der) * (1.0 - uSuB.z * (1.0 - g.g));
      if (k > 0.004) {
        float golge = mix(1.0, 0.40 + 0.60 * smoothstep(0.24, 0.47, mx / mix(1.0, 0.72, uSuB.x)), 1.0 - smoothstep(0.45, 1.3, der));
        float A = mix(c.a, 1.0, k);
        c = vec4(mix(h, suYuzu(m, max(der, 0.0), g.g, vec3(uv, g.b), golge), k) * A, A);
      }
    }
  }`;
