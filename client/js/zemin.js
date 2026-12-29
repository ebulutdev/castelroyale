// Kıta zemininin çizimi. Taban mevsim, geçiş mevsimi ve gece TEK gölgelendiricide karışır; hücre başına bir dörtgen:
//   • Her piksel bir kez boyanır: karolar üst üste binmez, yarı saydam katmanda dikiş çizgisi ("katlanmış kağıt") çıkmaz.
//   • Keskin karosu gelmemiş katman kendi genel bakışından okunur: karışım oranı her karede doğrudur, mevsim gidip gelmez.
//   • Mevsim zemini bütün haritada birlikte döner; yalnız yeri değişen ağaç ve kaya sırayla, tek hamlede yer değiştirir.
//   • Karoya pişmiş durgun su, canlı yüzeyle (su.js) değişir: kaya, köpük ve kıyı gölgesi karodan kalır.
//   • Gelişen bölgenin otu yeşerir (imar haritası: scene/canli.js, doku birimi 10). Yalnız gündüz zemininin ot pikseli değişir.
//   • Eskiden aynı ekran beş kez boyanıyordu (genel bakış, karo, geçiş, gece genel bakışı, gece karosu).
import { store } from './store.js';
import { WORLD_SCALE } from './scene/base.js';
import { SU, KARO_SU, suKaynak, suAl, M_X, M_Y } from './su.js';
import { imar, YESER, MEVSIM_YESIL } from './scene/canli.js';

const BENEK_EN = 1000 * WORLD_SCALE;      // benek deseninin dünyadaki eni
const FARK_GOZ = 240;                     // iki mevsimin renk farkı bu irilikteki gözlerde ortalanır (ağaçtan iri, bölgeden ufak)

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
  vB = vec4(0.84 * b.x - 0.54 * b.y, 0.54 * b.x + 0.84 * b.y, aM);
  ${[['G', g], ['X', x], ['N', n]].map(([k, v]) => (v ? `v${k}u = aM * u${k}u.xy + u${k}u.zw;${f ? ` v${k}a = aM * u${k}a.xy + u${k}a.zw;` : ''}` : '')).join('\n  ')}
}`;

const oku = (k, i, f) => (f ? `mix(texture2D(t${k}a, v${k}a), texture2D(t${k}u, v${k}u), uF.${'xyz'[i]})` : `texture2D(t${k}u, v${k}u)`);

const FS = (g, x, n, f, su = true, yes = true) => `
precision highp float;
varying vec4 vB;
uniform sampler2D tBenek, tFark;
uniform vec3 uF;
uniform float uW, uTers, uGece;
${su ? `uniform vec2 uSuDunya;${SU}` : ''}
${yes && g ? `uniform sampler2D tImar; uniform float uYesil;${YESER}` : ''}
${[['G', g], ['X', x], ['N', n]].map(([k, v]) => (v ? `uniform sampler2D t${k}u; varying vec2 v${k}u;${f ? ` uniform sampler2D t${k}a; varying vec2 v${k}a;` : ''}` : '')).join('\n')}
void main() {
  ${g ? `vec4 c = ${oku('G', 0, f)};` : ''}
  ${x ? `
  // Zeminin rengi bütün haritada birlikte döner. İki görüntüde ağaçların yeri farklıdır; onlar da öyle karışsaydı geçiş boyunca
  // çift görünürlerdi. Bölgesel renk farkından (tFark) ayrı düşen piksel, benek deseninin sırası gelince birden değişir ve o
  // anki zemin rengine göre tonlanır: silinen ağacın yerinde iz kalmaz.
  vec4 y = ${oku('X', 1, f)};
  float w = abs(uTers - uW), e = 0.3 + 0.4 * texture2D(tBenek, vB.xy).r;
  vec3 fark = texture2D(tFark, vB.zw).rgb * 2.0 - 1.0, ayri = y.rgb - c.rgb - fark;
  float nesne = clamp((abs(dot(ayri, vec3(0.35, 0.45, 0.2))) - 0.07) * 9.0, 0.0, 1.0);
  float a = mix(c.a, y.a, w);
  c = vec4(clamp(c.rgb + w * fark + mix(w, abs(uTers - smoothstep(e - 0.05, e + 0.05, uW)), nesne) * ayri, 0.0, a), a);` : ''}
  ${yes && g ? `if (uYesil > 0.0 && c.a > 0.02) { float im = texture2D(tImar, vB.zw).r * uYesil; if (im > 0.01) c.rgb = yeser(c.rgb / c.a, im) * c.a; }` : ''}
  ${n ? (g ? `c = mix(c, ${oku('N', 2, f)}, uGece);` : `vec4 c = ${oku('N', 2, f)};`) : ''}
  ${su ? KARO_SU : ''}
  gl_FragColor = c;
}`;

// İki genel bakışın bölgesel renk farkı (0,5 = fark yok): göz başına 12×12 örnek, göz eninin 2,4 katına yayılır
const FARK_VS = `
attribute vec2 aM;
varying vec2 v;
void main() { v = aM; gl_Position = vec4(aM * 2.0 - 1.0, 0.0, 1.0); }`;
const FARK_FS = `
precision highp float;
varying vec2 v;
uniform sampler2D tGu, tXu;
uniform vec2 uGoz;
void main() {
  vec3 t = vec3(0.0);
  float k = 0.0;
  for (int i = 0; i < 12; i++) for (int j = 0; j < 12; j++) {
    vec2 q = (vec2(float(i), float(j)) - 5.5) / 6.0;
    float g = (1.0 - abs(q.x)) * (1.0 - abs(q.y));
    t += g * (texture2D(tXu, v + q * 1.2 * uGoz).rgb - texture2D(tGu, v + q * 1.2 * uGoz).rgb);
    k += g;
  }
  gl_FragColor = vec4(t / k * 0.5 + 0.5, 1.0);
}`;

/** Kurulan biçimler: [katman bitleri, ara doku]. Açılışta işçi aynı kaynakları önden derler (js/acilis.js → isit), burada sürücü önbelleğinden gelir */
const BICIMLER = [1, 3, 5, 7, 4].flatMap((k) => [[k, 0], [k, 8]]);
export const agirKaynaklar = () => BICIMLER.map(([k, f]) => [VS(k & 1, k & 2, k & 4, f), FS(k & 1, k & 2, k & 4, f), ['aM']]).concat([[FARK_VS, FARK_FS, ['aM']], suKaynak()]);

const ADLAR = ['Gu', 'Ga', 'Xu', 'Xa', 'Nu', 'Na'];      // doku birimi = sıra; benek = 6, renk farkı = 7, su = 8 ve 9, imar = 10

export class Zemin {
  constructor(renderer) {
    this.R = renderer;
    this.su = suAl(renderer);
    this.imarVar = renderer.gl.getParameter(renderer.gl.MAX_TEXTURE_IMAGE_UNITS) >= 11;      // birim yetmezse yalnız yeşerme kapanır
    this.imarTex = null; this.imarSurum = -1; this.imarW = 0; this.imarH = 0;
    this.izgara = null;
    this.vbo = null;
    this.benek = null;
    this.fark = null;                     // { tex, fb, w, h, g, x }: g ve x genel bakışlarının renk farkı
    this.F = new Float32Array(3);
    this.bagli = [null, null, null, null, null, null];    // birimlere bağlı dokular (yalnız bir çizim boyunca)
    this._kur = () => this._programlar();
    this._programlar();
    renderer.on('restorewebgl', this._kur);
  }

  /** Bütün biçimler baştan derlenmeye verilir, sonucu ilk kullanımda sorulur: maç ortasında derleme beklenmez */
  _programlar() {
    const gl = this.R.gl;
    this.vbo = this.fark = this.imarTex = null;
    this.prog = [];
    const kur = (vs, fs) => {
      const p = gl.createProgram();
      for (const [tur, kod] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(tur);
        gl.shaderSource(s, kod);
        gl.compileShader(s);
        gl.attachShader(p, s);
        gl.deleteShader(s);
      }
      gl.bindAttribLocation(p, 0, 'aM');
      gl.linkProgram(p);
      return p;
    };
    for (const [k, f] of BICIMLER) this.prog[k + f] = { p: kur(VS(k & 1, k & 2, k & 4, f), FS(k & 1, k & 2, k & 4, f, !!this.su, this.imarVar)), u: null };
    this.farkProg = kur(FARK_VS, FARK_FS);
  }

  _program(k) {
    const g = this.prog[k], gl = this.R.gl;
    gl.useProgram(g.p);
    if (!g.u) {
      if (!gl.getProgramParameter(g.p, gl.LINK_STATUS)) throw new Error(`zemin gölgelendiricisi: ${gl.getProgramInfoLog(g.p)}`);
      g.u = {};
      for (const ad of ['uK', 'uBenekK', 'uW', 'uTers', 'uGece', 'uF', 'uYesil']) g.u[ad] = gl.getUniformLocation(g.p, ad);
      g.u.yer = ADLAR.map((ad) => gl.getUniformLocation(g.p, `u${ad}`));
      ADLAR.forEach((ad, i) => gl.uniform1i(gl.getUniformLocation(g.p, `t${ad}`), i));
      gl.uniform1i(gl.getUniformLocation(g.p, 'tBenek'), 6);
      gl.uniform1i(gl.getUniformLocation(g.p, 'tFark'), 7);
      if (g.u.uYesil) gl.uniform1i(gl.getUniformLocation(g.p, 'tImar'), 10);
      if (this.su) { g.u.su = this.su.yerler(g.p); g.u.uSuDunya = gl.getUniformLocation(g.p, 'uSuDunya'); }
    }
    return g.u;
  }

  /** Mevsim geçişinin benek deseni: 128×128, değerleri eşit dağılmış (oran 0,3 iken alanın %30'u geçmiştir) */
  benekKoy(veri, n) {
    const gl = this.R.gl;
    this.benek = this.R.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.REPEAT, gl.REPEAT, gl.LUMINANCE, veri, n, n, false, true, false);
  }

  /** g → x geçişinin renk farkı dokusu: geçiş başına bir kez çizilir. Köşe tamponu bağlı olmalı; n = bütün haritanın dörtgeni */
  _farkKur(g, x, n, W, H) {
    const { gl } = this.R;
    let f = this.fark;
    if (f && f.g === g && f.x === x) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, f.tex); return; }
    const w = Math.max(8, Math.round(W / FARK_GOZ)), h = Math.max(8, Math.round(H / FARK_GOZ));
    if (!f || f.w !== w || f.h !== h) {
      this._farkSil();
      f = this.fark = { tex: gl.createTexture(), fb: gl.createFramebuffer(), w, h, g: null, x: null };
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, f.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [ad, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, ad, v);
    }
    f.g = g; f.x = x;
    const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING), kesik = gl.isEnabled(gl.SCISSOR_TEST), karis = gl.isEnabled(gl.BLEND);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null);      // çizilen doku aynı anda okunur görünmesin
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.webGLTexture);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, x.webGLTexture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    const p = this.farkProg;
    gl.useProgram(p);
    gl.uniform1i(gl.getUniformLocation(p, 'tGu'), 0);
    gl.uniform1i(gl.getUniformLocation(p, 'tXu'), 1);
    gl.uniform2f(gl.getUniformLocation(p, 'uGoz'), 1 / w, 1 / h);
    gl.drawArrays(gl.TRIANGLES, n * 6, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, this.R.width, this.R.height);
    if (kesik) gl.enable(gl.SCISSOR_TEST);
    if (karis) gl.enable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, f.tex);
  }

  _farkSil() {
    if (!this.fark) return;
    this.R.gl.deleteFramebuffer(this.fark.fb);
    this.R.gl.deleteTexture(this.fark.tex);
    this.fark = null;
  }

  /** Yeşermenin o anki gücü (mevsim geçişiyle birlikte değişir); harita dokusu yalnız içeriği değişince yüklenir */
  _imarBagla(gl, A) {
    if (!this.imarVar) return 0;
    const I = imar, s = A.scene;
    gl.activeTexture(gl.TEXTURE10);
    if (!this.imarTex) {          // harita kurulana kadar tek siyah nokta: boş birim okunmaz
      gl.bindTexture(gl.TEXTURE_2D, this.imarTex = gl.createTexture());
      for (const [ad, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, ad, v);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array(4));
      this.imarSurum = -1; this.imarW = 0;
    } else gl.bindTexture(gl.TEXTURE_2D, this.imarTex);
    if (!I.veri || I.kita !== store.continent) return 0;
    const m = MEVSIM_YESIL[s.activeMapSeason] ?? 0, guc = A.kat[1].tab ? m + ((MEVSIM_YESIL[s.blendMapSeason] ?? m) - m) * A.kat[1].a : m;
    if (guc > 0 && this.imarSurum !== I.surum) {
      this.imarSurum = I.surum;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      if (this.imarW === I.w && this.imarH === I.h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, I.w, I.h, gl.LUMINANCE, gl.UNSIGNED_BYTE, I.veri);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, this.imarW = I.w, this.imarH = I.h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, I.veri);
    }
    return guc;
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
    if (K[1].tab) {
      this._farkKur(K[0].tab.K[0][0].tex, K[1].tab.K[0][0].tex, iz.n, W, H);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.benek.webGLTexture);
    }
    this.su?.dokuBagla();
    const yesil = K[0].tab ? this._imarBagla(gl, A) : 0;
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
          gl.uniform1f(u.uW, A.ters ? 1 - K[1].a : K[1].a);
          gl.uniform1f(u.uTers, A.ters ? 1 : 0);
        }
        if (K[2].tab) gl.uniform1f(u.uGece, K[2].a);
        if (u.uYesil) gl.uniform1f(u.uYesil, yesil);
        if (u.su) { this.su.yaz(u.su, this.su.hazir); gl.uniform2f(u.uSuDunya, W / M_X, H / M_Y); }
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
    gl.deleteProgram(this.farkProg);
    this._farkSil();
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.imarTex) gl.deleteTexture(this.imarTex);
    if (this.benek) R.deleteTexture(this.benek);
    this.vbo = this.benek = this.imarTex = null;
  }
}
