// Kuşbakışının suyu: deniz, göl, nehir. Dalga dokusu (art/gorsel/deniz.py) ve derinlik haritası komutan gözüyle ortaktır.
//  * Karolara pişmiş su düz ve duruktur: zemin.js, karonun su rengindeki pikselini buradaki canlı yüzeyle değiştirir. Kaya, köpük, kıyı gölgesi karodan kalır.
//  * Karonun bittiği açık denizi deniz.js aynı işlevle boyar: arada sınır görünmez.
//  * Hava, mevsim ve gece weather.js'ten: yağmurda kurşuni ve halkalı, fırtınada köpüklü, gece ay pırıltılı. Donan göl karodaki buzdur.
import { store } from './store.js';
import { WIND_X, WIND_Z, rainAt, overcastAt, stormAt, seasonMix } from './weather.js';
import { loadPack } from './fp/kfp.js';
import { derinlik, TOP, SPAN } from './derinlik.js';

export const M_X = 67.88, M_Y = 48;      // 1 m'nin dünyadaki eni ve boyu (px)
const TABAN = -0.85;                     // su düzeyi (m): ekranda M_Y kadar aşağı kayar
const EN = [16, 6.7, 61];                // üç dalga katmanının dünyadaki eni (m)
const HIZ = [0.62, 0.95, 1.25];          // m/sn

export const SU = `
uniform sampler2D tDalga, tDerin;
uniform vec4 uSuMap, uSuA, uSuB;         // A: pikselin boyu (m), yağmur, rüzgâr, saat (sn) · B: gece, kapalı gök, donmuş göl, ayrıntı (<0: su çizilmez)
uniform vec4 uSuK, uSuL;                 // dalga katmanlarının kayması; L.zw: kıyı dalgasının evresi
uniform vec3 uSig, uDerin, uGok;
vec2 suDamla(vec2 p, float t, float guc) {
  vec2 i = floor(p), f = p - i, h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5453);
  float q = t * (0.9 + 0.5 * h.x) + h.y * 7.0, y = fract(q); vec2 o = 0.3 + 0.4 * fract(h * 17.0 + floor(q) * 0.618), d = f - o; float r = length(d), w = r - y * 0.30;
  return d / max(r, 0.02) * sin(w * 40.0) * exp(-w * w * 420.0) * (1.0 - y) * step(h.x * 0.6, guc);
}
// m: yer (x, z metre), der: derinlik (m), acik: açık deniz payı, golge: karoya pişmiş kaya gölgesi
vec3 suYuzu(vec2 m, float der, float acik, float golge) {
  float px = uSuA.x, yag = uSuA.y, ruz = uSuA.z, gece = uSuB.x;
  float yakin = 1.0 - smoothstep(0.05, 0.16, px), cok = 1.0 - smoothstep(0.016, 0.050, px), uzak = smoothstep(0.03, 0.12, px);
  vec4 a = texture2D(tDalga, m / ${EN[0].toFixed(1)} + uSuK.xy), c = texture2D(tDalga, m / ${EN[2].toFixed(1)} + uSuL.xy);
  vec2 n = (a.xy - 0.5) * mix(0.55, 1.0, yakin) + (c.xy - 0.5) * (0.45 + 0.75 * uzak);
  float dantel = a.a;
  if (uSuB.w > 0.5 && px < 0.16) {       // ikinci dalga takımı: ilkine çapraz, daha sık
    vec4 b = texture2D(tDalga, vec2(0.80 * m.x + 0.60 * m.y, 0.80 * m.y - 0.60 * m.x) / ${EN[1].toFixed(1)} + uSuK.zw);
    vec2 s = b.xy - 0.5; n += vec2(0.80 * s.x - 0.60 * s.y, 0.60 * s.x + 0.80 * s.y) * 0.62 * yakin;
    dantel = mix(dantel, b.a, 0.55);
  }
  float open = acik * smoothstep(0.1, 1.1, der);
  n *= (0.42 + 0.58 * open) * (0.62 + 0.75 * ruz);
  if (yag > 0.02 && cok > 0.0) n += (suDamla(m * 1.7, uSuA.w, yag) + suDamla(m * 2.5 + 4.3, uSuA.w * 1.13, yag)) * 0.20 * cok;
  vec3 N = normalize(vec3(-n.x, 1.0, -n.y));
  vec3 col = mix(uSig, uDerin, smoothstep(0.0, 1.45, der));
  col = mix(mix(uSig * vec3(0.52, 0.60, 0.50), uDerin * vec3(1.0, 0.86, 0.72), smoothstep(0.0, 0.80, der)), col, acik);      // göl ve nehir: koyu, yosuna çalan su
  float isik = dot(N, vec3(-0.499, 0.669, -0.549)) / 0.669;                                          // ışık sol üstten, gölgeler sağ alta: karolarla aynı
  col *= mix(1.0, isik, 0.85);
  col += uSig * 0.30 * smoothstep(0.02, 0.30, -n.y * 0.8 + n.x * 0.6) * open;                         // sırtından ışık geçen dalga
  float F = 0.05 + 0.95 * pow(1.0 - max(dot(N, vec3(0.0, 0.7071, 0.7071)), 0.0), 3.2);
  col = mix(col, uGok, min(F * 1.5, 0.55));
  col *= mix(1.0, golge, 1.0 - 0.6 * uSuB.y);
  float par = pow(max(dot(N, vec3(-0.298, 0.953, 0.047)), 0.0), mix(240.0, 90.0, uzak));             // güneş (gece ay) pırıltısı: yalnız uygun eğimdeki dalgada
  float pul = smoothstep(0.42, 0.80, dantel);
  col += mix(vec3(1.0, 0.94, 0.78) * 0.62, vec3(0.62, 0.74, 1.0) * 0.40, gece) * par * mix(0.45, pul * 1.8, yakin) * (1.0 - 0.94 * uSuB.y) * golge * (0.35 + 0.65 * open);
  // Köpük: kıyıya yürüyen çizgiler, su kenarı, rüzgârda beyazlanan dalga başları
  float evre = der * 10.5 + uSuL.z + c.a * 6.0;
  float cizgi = pow(0.5 + 0.5 * sin(evre), 9.0) * smoothstep(0.85, 0.12, der) * mix(0.25, 1.0, acik) * smoothstep(0.30, 0.62, c.a + 0.12);
  float kenar = smoothstep(mix(0.07, 0.20, acik) * (0.80 + 0.35 * sin(uSuL.w + c.a * 14.0)), 0.0, der) * mix(0.42, 1.0, acik);
  float bas = (a.b * 0.9 + c.b * uzak * 0.8) * open * smoothstep(0.30, 0.62, ruz);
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
  vec4 g = texture2D(tDerin, (vM - uSuMap.xy) * uSuMap.zw);
  float der = ${(TABAN - TOP + SPAN).toFixed(3)} - g.r * ${SPAN.toFixed(3)};
  gl_FragColor = vec4(suYuzu(vM, max(der, 0.9), max(g.g, step(0.0, -der)), 1.0), 1.0);
}`;
/** Açılışta işçi önden derler (js/acilis.js → isit) */
export const suKaynak = () => [ACIK_VS, ACIK_FS, ['aM']];

// Mevsimin suyu: sığ, derin, yansıyan gök (ilkbahar, yaz, sonbahar, kırağı, kış); kapalı gök ve gece bunların üstüne gelir
const RENK = [
  [0.20, 0.45, 0.46, 0.050, 0.205, 0.290, 0.50, 0.66, 0.78], [0.18, 0.48, 0.50, 0.040, 0.210, 0.320, 0.52, 0.71, 0.86], [0.24, 0.40, 0.40, 0.065, 0.185, 0.245, 0.56, 0.62, 0.66],
  [0.27, 0.42, 0.46, 0.065, 0.180, 0.250, 0.58, 0.66, 0.72], [0.32, 0.47, 0.55, 0.080, 0.205, 0.290, 0.66, 0.74, 0.82],
];
const KAPALI = [0.23, 0.33, 0.36, 0.070, 0.145, 0.185, 0.47, 0.54, 0.60], GECE = [0.44, 0.56, 0.70, 0.52, 0.58, 0.68, 0.54, 0.64, 0.80];
const ADLAR = ['uSuMap', 'uSuA', 'uSuB', 'uSuK', 'uSuL', 'uSig', 'uDerin', 'uGok'];
const yumusak = (a, b, dt, hiz) => a + (b - a) * (1 - Math.exp(-dt * hiz));
const bir = (v) => v - Math.floor(v);

/** Ekran kartı başına bir tane (al): zemin.js ve deniz.js paylaşır */
export class Su {
  constructor(R) {
    this.R = R;
    this.harita = null;                  // yüklenen (ya da yüklenmekte olan) haritanın adı
    this.map = new Float32Array([0, 0, 1e-6, 1e-6]);
    this.A = new Float32Array(4); this.B = new Float32Array([0, 0, 0, 1]); this.K = new Float32Array(4); this.L = new Float32Array(4);
    this.renk = new Float32Array(9);
    this.w5 = new Float32Array(5); this.hedef = new Float32Array(5);
    this.ruz = 0.3; this.t = 0; this.kay = new Float64Array(6); this.oturdu = false;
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
    this.der = this._doku(1, 1, new Uint8Array([0, 255, 128, 128]), false);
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
      const p = await loadPack(`assets/fp/map_${ad}.kfp`), M = p.meta, { data } = await derinlik(p.get('height'), M);
      if (this.harita !== ad) return;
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

  /** Karede bir: hava, mevsim, dalganın kayması. night: 0..1, metrePx: ekran pikselinin boyu (m) */
  guncelle(t, night, metrePx, ayrinti) {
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
    // Desen kaymanın tersine yürür: dalgalar rüzgârla aynı yana gider
    const d = dt > 1 ? 0 : dt * (0.75 + 0.8 * this.ruz);
    kay[0] = bir(kay[0] - (d * HIZ[0] * WIND_X) / EN[0]); kay[1] = bir(kay[1] - (d * HIZ[0] * WIND_Z) / EN[0]);
    kay[2] = bir(kay[2] - (d * HIZ[1] * 0.97) / EN[1]); kay[3] = bir(kay[3] + (d * HIZ[1] * 0.24) / EN[1]);
    kay[4] = bir(kay[4] - (d * HIZ[2] * WIND_X) / EN[2]); kay[5] = bir(kay[5] - (d * HIZ[2] * WIND_Z) / EN[2]);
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
    [this.map, this.A, this.B, this.K, this.L].forEach((v, i) => gl.uniform4fv(y[i], v));
    for (let i = 0; i < 3; i++) gl.uniform3f(y[5 + i], r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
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
    vec4 g = texture2D(tDerin, (m - uSuMap.xy) * uSuMap.zw);
    float der = ${(TABAN - TOP + SPAN).toFixed(3)} - g.r * ${SPAN.toFixed(3)};
    if (der > -0.35) {
      vec3 h = c.rgb / c.a; float mx = max(max(h.r, h.g), h.b);
      float k = smoothstep(0.32, 0.47, (h.b - h.r) / max(mx, 0.04)) * smoothstep(-0.35, -0.08, der) * (1.0 - uSuB.z * (1.0 - g.g));
      if (k > 0.004) {
        float golge = mix(1.0, 0.40 + 0.60 * smoothstep(0.24, 0.47, mx / mix(1.0, 0.72, uSuB.x)), 1.0 - smoothstep(0.45, 1.3, der));
        float A = mix(c.a, 1.0, k);
        c = vec4(mix(h, suYuzu(m, max(der, 0.0), g.g, golge), k) * A, A);
      }
    }
  }`;
