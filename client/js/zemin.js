// Kıta zemininin çizimi. Taban mevsim, geçiş mevsimi ve gece TEK gölgelendiricide karışır; hücre başına bir dörtgen:
//   • Her piksel bir kez boyanır: karolar üst üste binmez, yarı saydam katmanda dikiş çizgisi ("katlanmış kağıt") çıkmaz.
//   • Keskin karosu gelmemiş katman kendi genel bakışından okunur: karışım oranı her karede doğrudur, mevsim gidip gelmez.
//   • Eskiden aynı ekran beş kez boyanıyordu (genel bakış, karo, geçiş, gece genel bakışı, gece karosu).
import { WORLD_SCALE } from './scene/base.js';

const BENEK_EN = 1000 * WORLD_SCALE;      // benek deseninin dünyadaki eni
const YUMUSAK = 0.10;                     // benek kenarının yumuşaklığı (karışım oranı cinsinden)

const VS = (g, x, n, f) => `
precision highp float;
attribute vec2 aM;
uniform vec4 uK;
uniform vec2 uBenekK;
varying vec4 vB;
${[['G', g], ['X', x], ['N', n]].map(([k, v]) => (v ? `uniform vec4 u${k}u; varying vec2 v${k}u;${f ? ` uniform vec4 u${k}a; varying vec2 v${k}a;` : ''}` : '')).join('\n')}
void main() {
  gl_Position = vec4(aM * uK.xy + uK.zw, 0.0, 1.0);
  vec2 b = aM * uBenekK;                  // döndürülür: desenin ağ yönü ekranın yatay ve dikeyine denk gelmesin
  vB = vec4(0.84 * b.x - 0.54 * b.y, 0.54 * b.x + 0.84 * b.y, 3.1 * b.x + 4.9 * b.y, 3.1 * b.y - 4.9 * b.x);
  ${[['G', g], ['X', x], ['N', n]].map(([k, v]) => (v ? `v${k}u = aM * u${k}u.xy + u${k}u.zw;${f ? ` v${k}a = aM * u${k}a.xy + u${k}a.zw;` : ''}` : '')).join('\n  ')}
}`;

const oku = (k, i, f) => (f ? `mix(texture2D(t${k}a, v${k}a), texture2D(t${k}u, v${k}u), uF.${'xyz'[i]})` : `texture2D(t${k}u, v${k}u)`);

const FS = (g, x, n, f) => `
precision highp float;
varying vec4 vB;
uniform sampler2D tBenek;
uniform vec3 uF;
uniform float uW, uTers, uGece;
${[['G', g], ['X', x], ['N', n]].map(([k, v]) => (v ? `uniform sampler2D t${k}u; varying vec2 v${k}u;${f ? ` uniform sampler2D t${k}a; varying vec2 v${k}a;` : ''}` : '')).join('\n')}
void main() {
  ${g ? `vec4 c = ${oku('G', 0, f)};` : ''}
  ${x ? `
  // Mevsim yer yer ilerler: benek deseni sırası gelen yeri yeni mevsime geçirir. Bütün harita aynı anda yarı saydam
  // karışsaydı iki görüntüde yeri farklı olan ağaçlar çift görünürdü. Görüntüler ayrıştıkça (ağaç, kaya) geçiş keskinleşir.
  vec4 y = ${oku('X', 1, f)};
  float e = 0.72 * texture2D(tBenek, vB.xy).r + 0.28 * texture2D(tBenek, vB.zw).r;
  float s = mix(${YUMUSAK.toFixed(3)}, 0.02, clamp((abs(dot(y.rgb - c.rgb, vec3(0.35, 0.45, 0.2))) - 0.06) * 6.0, 0.0, 1.0));
  c = mix(c, y, abs(uTers - smoothstep(e - s, e + s, uW)));` : ''}
  ${n ? (g ? `c = mix(c, ${oku('N', 2, f)}, uGece);` : `vec4 c = ${oku('N', 2, f)};`) : ''}
  gl_FragColor = c;
}`;

/** Kurulan biçimler: [katman bitleri, ara doku]. Açılışta işçi aynı kaynakları önden derler (js/acilis.js → isit), burada sürücü önbelleğinden gelir */
const BICIMLER = [1, 3, 5, 7, 4].flatMap((k) => [[k, 0], [k, 8]]);
export const agirKaynaklar = () => BICIMLER.map(([k, f]) => [VS(k & 1, k & 2, k & 4, f), FS(k & 1, k & 2, k & 4, f), ['aM']]);

const ADLAR = ['Gu', 'Ga', 'Xu', 'Xa', 'Nu', 'Na'];      // doku birimi = sıra; benek = 6

export class Zemin {
  constructor(renderer) {
    this.R = renderer;
    this.izgara = null;
    this.vbo = null;
    this.benek = null;
    this.F = new Float32Array(3);
    this.bagli = [null, null, null, null, null, null];    // birimlere bağlı dokular (yalnız bir çizim boyunca)
    this._kur = () => this._programlar();
    this._programlar();
    renderer.on('restorewebgl', this._kur);
  }

  /** Bütün biçimler baştan derlenmeye verilir, sonucu ilk kullanımda sorulur: maç ortasında derleme beklenmez */
  _programlar() {
    const gl = this.R.gl;
    this.vbo = null;
    this.prog = [];
    for (const [k, f] of BICIMLER) {
      const p = gl.createProgram();
      for (const [tur, kod] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
        const s = gl.createShader(tur);
        gl.shaderSource(s, kod(k & 1, k & 2, k & 4, f));
        gl.compileShader(s);
        gl.attachShader(p, s);
        gl.deleteShader(s);
      }
      gl.bindAttribLocation(p, 0, 'aM');
      gl.linkProgram(p);
      this.prog[k + f] = { p, u: null };
    }
  }

  _program(k) {
    const g = this.prog[k], gl = this.R.gl;
    gl.useProgram(g.p);
    if (!g.u) {
      if (!gl.getProgramParameter(g.p, gl.LINK_STATUS)) throw new Error(`zemin gölgelendiricisi: ${gl.getProgramInfoLog(g.p)}`);
      g.u = {};
      for (const ad of ['uK', 'uBenekK', 'uW', 'uTers', 'uGece', 'uF']) g.u[ad] = gl.getUniformLocation(g.p, ad);
      g.u.yer = ADLAR.map((ad) => gl.getUniformLocation(g.p, `u${ad}`));
      ADLAR.forEach((ad, i) => gl.uniform1i(gl.getUniformLocation(g.p, `t${ad}`), i));
      gl.uniform1i(gl.getUniformLocation(g.p, 'tBenek'), 6);
    }
    return g.u;
  }

  /** Mevsim geçişinin benek deseni: 128×128, değerleri eşit dağılmış (oran 0,3 iken alanın %30'u geçmiştir) */
  benekKoy(veri, n) {
    const gl = this.R.gl;
    this.benek = this.R.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.REPEAT, gl.REPEAT, gl.LUMINANCE, veri, n, n, false, true, false);
  }

  _izgaraKoy(iz) {
    const gl = this.R.gl;
    if (!this.vbo) this.vbo = gl.createBuffer(); else if (this.izgara === iz) { gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); return; }
    this.izgara = iz;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, iz.kose, gl.STATIC_DRAW);
  }

  /**
   * A: ContinentTileStreamer (yerleşimi hesaplanmış). Hücreler ortak köşe kullanır → aralarında boşluk da üst üste binme de olmaz.
   * Bütün görünen hücreler aynı genel bakışı gösteriyorsa tek dörtgen yeter.
   */
  ciz(A, camera, W, H) {
    const { R } = this, { gl } = R, K = A.kat, iz = A.izgara;
    R.pipelines.clear();                          // bekleyen paket boşalır; sonraki nesne kendi hattını baştan bağlar
    this._izgaraKoy(iz);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const m = camera.matrix, kx = 2 / R.projectionWidth, ky = -2 / R.projectionHeight;
    const ax = m.a * W * kx, ay = m.d * H * ky;
    const bx = (m.e - m.a * camera.scrollX) * kx - 1, by = (m.f - m.d * camera.scrollY) * ky + 1;
    const tur = (K[0].tab ? 1 : 0) + (K[1].tab ? 2 : 0) + (K[2].tab ? 4 : 0);
    this.bagli.fill(null);
    if (K[1].tab) { gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.benek.webGLTexture); }
    let son = -1, u = null;
    for (let i = A.tekParca ? iz.n : 0; i <= iz.n; i++) {
      if (i === iz.n ? !A.tekParca : !A.gorunur(i)) continue;
      const h = i === iz.n ? A.ilkHucre : i, f = A.belirme(h, this.F);
      const k = tur + (f ? 8 : 0);
      if (k !== son) {
        son = k;
        u = this._program(k);
        gl.uniform4f(u.uK, ax, ay, bx, by);
        if (K[1].tab) {
          gl.uniform2f(u.uBenekK, W / BENEK_EN, H / BENEK_EN);
          // Oran 0 ve 1'de hiçbir yer arada kalmasın diye benek kenarı kadar taşırılır
          gl.uniform1f(u.uW, (A.ters ? 1 - K[1].a : K[1].a) * (1 + 2 * YUMUSAK) - YUMUSAK);
          gl.uniform1f(u.uTers, A.ters ? 1 : 0);
        }
        if (K[2].tab) gl.uniform1f(u.uGece, K[2].a);
      }
      if (f) gl.uniform3fv(u.uF, this.F);
      for (let j = 0; j < 3; j++) {
        const t = K[j].tab;
        if (!t) continue;
        this._bagla(gl, u, j * 2, t.K[t.cur[h]][h]);
        if (f) this._bagla(gl, u, j * 2 + 1, t.K[t.alt[h]][h]);
      }
      gl.drawArrays(gl.TRIANGLES, i * 6, 6);
    }
    R.currentProgram = null;
  }

  _bagla(gl, u, b, karo) {
    if (this.bagli[b] !== karo.tex) {
      this.bagli[b] = karo.tex;
      gl.activeTexture(gl.TEXTURE0 + b);
      gl.bindTexture(gl.TEXTURE_2D, karo.tex.webGLTexture);
    }
    gl.uniform4fv(u.yer[b], karo.d);
  }

  destroy() {
    const { R } = this, { gl } = R;
    R.off('restorewebgl', this._kur);
    for (const g of this.prog) if (g) gl.deleteProgram(g.p);
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.benek) R.deleteTexture(this.benek);
    this.vbo = this.benek = null;
  }
}
