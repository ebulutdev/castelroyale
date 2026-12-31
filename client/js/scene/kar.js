// Yapılara mevsim: kar, ayrı nesne olarak çizilmez; kar resmi (<ad>_kar, art/gorsel/kus_paket.py) yapının dokusuna ekran kartında
// karılır. Çizilen nesne ve paket sayısı kışın da aynı kalır. Kar miktarı haritanın kış geçişiyle birlikte süzülür (world.js).
import { store } from '../store.js';
import { dokuyuTazele, queueSpriteMips } from './base.js';

const BASAMAK = 8;           // kar bu kadar adımda biner
const ERIME = 3;             // erirken bu kadar basamakta bir
const BAK_MS = 250;          // haritada hangi dokuların çizildiğine bu aralıkla bakılır
const PIKSEL_KARE = 1 << 19; // işlenen dokunun her bu kadar pikseli için bir kare dinlenilir: 2048'lik doku 8 kare
const VS = 'attribute vec2 p; varying vec2 uv; void main() { uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
// a → b miktarına geçiş: örtü m ise eldeki resmin üstüne f = (b − a)·m / (1 − a·m) payıyla kar; ilk hâli saklamak gerekmez
const FS = `precision highp float; varying vec2 uv; uniform sampler2D t; uniform float a, b;
void main() { vec4 k = texture2D(t, uv); float m = min(k.a, 0.995), f = clamp((b - a) * m / (1.0 - a * m), 0.0, 1.0);
  gl_FragColor = vec4(k.rgb / max(k.a, 0.004) * f, f); }`;

export class KarOrtu {
  constructor(sahne) {
    this.s = sahne;
    this.adlar = Object.keys(store.manifest?.sprites || {}).filter((k) => k.endsWith('_kar')).map((k) => k.slice(0, -4));
    this.kaynak = (k) => (k === 'cevre' ? store.manifest.cevre?.kar : store.manifest.sprites[k + '_kar']?.file);
    this.resim = (k) => (k === 'cevre' ? store.manifest.cevre.file : store.manifest.sprites[k].file);
    if (store.manifest?.cevre?.kar) this.adlar.push('cevre');
    this.var = new Map();     // ad → dokudaki kar basamağı
    this.durum = 0;           // 0 kar resimleri yok · 1 iniyor · 2 hazır
    this.i = 0; this.bekle = 0; this.prog = null;
    this.kullanilan = new Set(); this.bakti = -1e9;      // haritada şu an çizilen dokular
    this.bit = new Map();     // eriyen yapının karsız resmi: arka planda çözülür (null: çözülüyor)
    const g = sahne.game, son = () => this.adim(), yeni = () => this.yeniden();
    g.events.on('postrender', son);
    g.renderer.on?.('restorewebgl', yeni);
    sahne.events.once('shutdown', () => { g.events.off('postrender', son); g.renderer.off?.('restorewebgl', yeni); this.birak(); });
  }

  /** Ekran kartı bağlantısı yenilendi: dokular ilk hâlleriyle geri yazılıyor (acilis.js), küçük boylar ve kar yeniden kurulur */
  yeniden() {
    this.prog = null; this.var.clear(); this.bit.clear();
    for (const t of Object.values(this.s.textures.list)) { const w = t.source?.[0]?.glTexture; if (w) w.mipW = 0; }
    this.s.time.delayedCall(4000, () => queueSpriteMips(this.s.game));
  }

  birak() {
    const gl = this.s.game.renderer?.gl;
    if (gl && this.prog) { gl.deleteProgram(this.prog); gl.deleteBuffer(this.buf); gl.deleteFramebuffer(this.fb); }
    this.prog = null;
  }

  /** Eldeki dokuların kar resimleri. Kapı resmi sonradan inince yeniden çağrılır; kış değilse bir şey yapmaz */
  indir(ilk = false) {
    if (!ilk && this.durum === 0) return;
    if (ilk) this.durum = 1;
    const T = this.s.textures, L = new Phaser.Loader.LoaderPlugin(this.s);
    for (const k of this.adlar) if (T.exists(k) && !T.exists(k + '_kar')) L.image(k + '_kar', this.kaynak(k));
    L.once('complete', () => { if (ilk) this.durum = 2; });
    L.start();
  }

  /** Haritada çizilen dokular ve eşya atlasları */
  bak() {
    const now = performance.now();
    if (now - this.bakti < BAK_MS) return;
    this.bakti = now;
    const S = this.kullanilan, L = this.s.children.list;
    S.clear(); S.add('cevre'); S.add('sus');
    for (let i = 0; i < L.length; i++) { const t = L[i].texture; if (t) S.add(t.key); }
  }

  /** Çizim bittikten sonra, karede en çok bir doku. Haritada çizilmeyen doku işlenmez; yeni kurulan yapınınki sırası gelince tek adımda karlanır */
  adim() {
    if (!this.s.sanatHazir || this.s._fpAsleep || this.bekle-- > 0) return;
    this.bekle = 0;
    const kis = this.s._winterFactorVisual || 0, hedef = Math.round(kis * BASAMAK);
    if (this.durum !== 2) { if (hedef > 0 && this.durum === 0) this.indir(true); return; }
    const R = this.s.game.renderer, gl = R.gl;
    if (!gl || gl.isContextLost()) { this.var.clear(); return; }
    if (hedef === 0 && this.bosalt()) return;
    this.bak();
    for (let n = this.adlar.length; n > 0; n--) {
      const k = this.adlar[this.i = (this.i + 1) % this.adlar.length], once = this.var.get(k) || 0;
      if (once === hedef || (hedef > once && !this.kullanilan.has(k))) continue;
      const src = this.s.textures.get(k)?.source[0], w = src?.glTexture;
      if (!w?.mipW || !this.s.textures.exists(k + '_kar')) continue;       // küçük boyları henüz kurulmadı
      if (hedef < once) {
        // Eriyor: ilk resmi yeniden yüklemek pahalı, birkaç büyük adımda iner
        if (hedef > 0 && once - hedef < ERIME) continue;
        const b = this.bit.get(k);
        if (b === undefined) { this.bit.set(k, null); fetch(this.resim(k)).then((r) => r.blob()).then((r) => createImageBitmap(r, { premultiplyAlpha: 'premultiply' })).then((q) => this.bit.set(k, q), () => this.bit.delete(k)); }
        if (!b) continue;
        this.bit.delete(k);
        dokuyuTazele(this.s.game, k, b);
        b.close?.();
      }
      if (hedef > 0) this.sur(R, gl, src.glTexture, this.s.textures.get(k + '_kar').source[0].glTexture, (hedef < once ? 0 : once) / BASAMAK, hedef / BASAMAK);
      this.var.set(k, hedef);
      this.bekle = Math.max(1, Math.round(w.mipW * w.mipH / PIKSEL_KARE));
      return;
    }
  }

  /** Kar kalktı ve her yapı karsız resmine döndü: kar resimleri ekran kartından bırakılır (karede bir doku); gelecek kışta tarayıcı önbelleğinden yeniden okunur */
  bosalt() {
    for (const v of this.var.values()) if (v) return false;
    if (this.bit.size) return false;
    for (const k of this.adlar) if (this.s.textures.exists(k + '_kar')) { this.s.textures.remove(k + '_kar'); return true; }
    this.durum = 0;
    return true;
  }

  sur(R, gl, w, kar, a, b) {
    const P = R.pipelines, makas = gl.isEnabled(gl.SCISSOR_TEST);
    P.clear();
    if (!this.prog) {
      const d = (tur, src) => { const s = gl.createShader(tur); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      this.prog = gl.createProgram();
      gl.attachShader(this.prog, d(gl.VERTEX_SHADER, VS)); gl.attachShader(this.prog, d(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(this.prog);
      this.u = { t: gl.getUniformLocation(this.prog, 't'), a: gl.getUniformLocation(this.prog, 'a'), b: gl.getUniformLocation(this.prog, 'b'), p: gl.getAttribLocation(this.prog, 'p') };
      this.buf = gl.createBuffer(); this.fb = gl.createFramebuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, w.webGLTexture, 0);
    gl.viewport(0, 0, w.mipW, w.mipH);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(this.u.p);
    gl.vertexAttribPointer(this.u.p, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, kar.webGLTexture);
    gl.uniform1i(this.u.t, 0); gl.uniform1f(this.u.a, a); gl.uniform1f(this.u.b, b);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, w.webGLTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (makas) gl.enable(gl.SCISSOR_TEST);
    P.rebind();
  }
}
