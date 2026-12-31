// Kuşbakışının ışık alan çizim katmanı: nişan, emir, sancak, kalkan gibi OYUN İŞARETLERİ düz renk değil, güneş ve gölge alan nesne gibi durur.
//   • KabSayfa – bir ajanın / konunun doku sayfası: assets/fx/kab_<ad>.webp (renk), kab_<ad>_n.webp (RG dünya normali, B metal ve ışıma), kab_<ad>.json.
//                Pişiren: art/fx/kabartma.py. Maç başlayınca arka planda iner; hazir olana kadar katman boştur, hata vermez.
//   • KabGfx   – katman. Karede bir kez doldurulur (clear + çizim çağrıları), tek çizim çağrısında gider. Karede ve olayda bellek ayırmaz.
// Yer düzlemi metredir: 1 m = MX piksel yatay, MY dikey; havada 1 m yukarı = MY. yön: metre uzayında radyan, 0 = +x (ekran sağı), artı yön ekranda aşağı.
//
//   const sayfa = kabSayfa(scene, 'nisan'), g = new KabGfx(scene, 80.6, sayfa);
//   g.clear(); kabIsik(scene, g, false);
//   g.renk(0xffffff, 1).tur(KAB.ESYA).yerde(sayfa.k.ok_ucu, x, y, 1.2, yon);           // yere yatan parça
//   g.renk(0x000000, .5).tur(KAB.GOLGE).golge(sayfa.k.flama, x, y, 1); g.renk(renk, 1).tur(KAB.TAKIM).dik(sayfa.k.flama, x, y, 1);   // dikilen nesne ve gölgesi
import { store } from '../store.js';
import { LX, LY } from '../fp/coords.js';
import { WORLD_SCALE } from './base.js';

export const MX = LX * WORLD_SCALE, MY = LY * WORLD_SCALE;
/**
 * ESYA  ışık alan parça, renk çarpılır · TAKIM: yalnız gri yerler boyanır (altın kenar altın kalır) · GOLGE: biçimin yumuşak gölgesi (renk ve saydamlık çağırandan)
 * ISIK  toplamalı ışıma (dokunun rengi × renk) · LEKE: dokusuz yumuşak elips; isi 0 = örter (gölge, ezik), 1 = ışık
 * OYUK  dokusuz: yere oyulmuş halka/yay, ışığı oluk gibi alır (elips() ile; yon, yay, dolgu parametreleri) · 8 ve üstü: katmanın kendi gölgelendirici parçası (ek)
 */
export const KAB = Object.freeze({ ESYA: 0, TAKIM: 1, GOLGE: 2, ISIK: 3, LEKE: 4, OYUK: 5 });
/** Güneşin yönü (x sağ, y aşağı, z yukarı) ve 1 m yükseğin yerdeki gölge kayması (m) */
export const GUNES = Object.freeze([-0.607, 0.231, 0.760]), GOLGE_X = 0.80, GOLGE_Y = -0.30;

const STEP = 8;                                // köşe: x, y · u, v · yön (cos, sin), biçim, ek · ısı, çözülme, p, q · renk · boş
const VS = `
#define SHADER_NAME KABARTMA_VS
precision highp float;
uniform mat4 uProjectionMatrix;
uniform vec3 uKam;                   // ekran → dünya: kayma, 1/yakınlık
attribute vec2 inPosition;
attribute vec2 inTexCoord;
attribute vec4 inEks;
attribute vec4 inAyar;
attribute vec4 inTint;
attribute vec4 inEk;
varying vec2 vUv;
varying vec4 vEks;
varying vec4 vAyar;
varying vec4 vRenk;
varying vec4 vEk;
varying vec3 vYer;
void main() {
  gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
  vYer = vec3((inPosition - uKam.xy) * uKam.z, uKam.z);
  vUv = inTexCoord; vEks = vec4(inEks.xy * 2.0 - 1.0, floor(inEks.z * 255.0 + 0.5), inEks.w); vAyar = inAyar; vRenk = inTint.bgra; vEk = inEk;
}`;
/** ek: 'if (bicim < 8.5) { … c = …; }' biçiminde ek dallar (8, 9, 10…). Elde: doku(uv), nrm(uv), isikla(renk, normal, metal), gurultu(p), zaman, bicim, vUv, vYer, vAyar, vEk, vRenk */
const FS = (ek) => `
#define SHADER_NAME KABARTMA_FS
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uMainSampler[2];   // 0 renk (öndeki alfa çarpılmış), 1 normal + metal/ışıma
uniform vec4 uOrtam;                 // gece ve hava çarpanı; w: kar
uniform vec4 uGun;                   // güneşin payı, gök payı, zaman, ışığın örtücülüğü
varying vec2 vUv;
varying vec4 vEks;                   // cos, sin (yer parçasının dönüşü), biçim, ek (1/255: ayna)
varying vec4 vAyar;                  // ısı (0..2), çözülme (0..1), p, q
varying vec4 vRenk;
varying vec4 vEk;                    // çağıranın dört baytı (0..1)
varying vec3 vYer;
#define zaman uGun.z
const vec3 GUNES = vec3(-0.607, 0.231, 0.760);
float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gurultu(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + 1.0), f.x), f.y); }
vec4 doku(vec2 uv) { return texture2D(uMainSampler[0], uv); }
/** xyz: dünya normali (parçanın dönüşü uygulanmış), w: 0..1 metal, 1..2 ışıma */
vec4 nrm(vec2 uv) {
  vec3 t = texture2D(uMainSampler[1], uv).rgb; vec2 n = t.rg * 2.0 - 1.0;
  if (vEks.w > 0.002) n.x = -n.x;
  float z = sqrt(max(0.02, 1.0 - dot(n, n)));
  return vec4(vEks.x * n.x - vEks.y * n.y, vEks.y * n.x + vEks.x * n.y, z, t.b * 2.0);
}
vec3 isikla(vec3 renk, vec3 n, float metal) {
  float d = max(0.0, dot(n, GUNES)), y = max(0.0, dot(n, normalize(GUNES + vec3(0.0, 0.707, 0.707))));
  vec3 gok = mix(vec3(0.62, 0.58, 0.50), vec3(0.86, 0.94, 1.08), n.z * 0.5 + 0.5) * uGun.y;                       // alttan toprak, üstten gök
  vec3 r = renk * (gok + vec3(1.0, 0.95, 0.85) * d * uGun.x);
  r += (0.12 + metal) * pow(y, mix(14.0, 44.0, metal)) * uGun.x * mix(vec3(0.7), renk * 1.6 + 0.25, metal) * 0.9;
  return r * uOrtam.rgb;
}
void main() {
  float bicim = vEks.z, isi = vAyar.x * 2.0, a = vRenk.a;
  vec4 c = vec4(0.0);
  if (bicim < 1.5) {
    vec4 t = doku(vUv), n = nrm(vUv);
    vec3 r = t.rgb / max(t.a, 0.004);
    vec3 b = vRenk.rgb;
    if (bicim > 0.5) { float mx = max(r.r, max(r.g, r.b)), mn = min(r.r, min(r.g, r.b)); b = mix(vRenk.rgb, vec3(1.0), smoothstep(0.10, 0.26, (mx - mn) / max(mx, 0.02))); }
    vec3 s = isikla(r * b, n.xyz, clamp(n.w, 0.0, 1.0)) + r * b * max(0.0, n.w - 1.0) * isi;
    float al = t.a;
    if (vAyar.y > 0.002) {             // çözülme: kenarı korla yanarak dağılır ya da belirir
      float g = gurultu(vYer.xy * 0.11) * 0.65 + gurultu(vYer.xy * 0.31) * 0.35, k = vAyar.y * 1.2;
      al *= smoothstep(k - 0.2, k, g); s += vec3(1.0, 0.5, 0.15) * (1.0 - smoothstep(k, k + 0.12, g)) * 0.7;
    }
    c = vec4(min(s, vec3(1.0)) * al, al) * a;
  } else if (bicim < 2.5) {
    float t = texture2D(uMainSampler[0], vUv, 1.6 + isi).a;
    c = vec4(vRenk.rgb * t, t) * a;
  } else if (bicim < 3.5) {
    vec3 r = doku(vUv).rgb * vRenk.rgb * max(isi, 0.0);
    c = vec4(r, max(r.r, max(r.g, r.b)) * uGun.w) * a;
  } else if (bicim < 4.5) {            // vUv −1..1. p: kenar sertliği
    float d = length(vUv), f = 1.0 - smoothstep(vAyar.z * 0.9, 1.0, d); f = mix(f * f, f, vAyar.z) * a;
    float m = max(vRenk.r, max(vRenk.g, vRenk.b));
    c = vec4(vRenk.rgb * f, mix(f, m * f * uGun.w, clamp(isi, 0.0, 1.0)));
  } else if (bicim < 5.5) {            // yere oyulmuş halka. yön: yayın ortası, p: yayın yarı açıklığı / π (1: tam halka), q: oluğun yarı eni / yarıçap, ek.x: iç dolgu, ek.y: kesik sayısı / 255
    float d = length(vUv); vec2 u = vUv / max(d, 1e-4);
    float ac = acos(clamp(dot(u, vEks.xy), -1.0, 1.0)) / 3.14159265, yay = vAyar.z >= 0.995 ? 1.0 : 1.0 - smoothstep(vAyar.z * 0.45, vAyar.z, ac);
    float en = max(vAyar.w * 0.25, 0.002), e = (d - 1.0 + en * 1.4) / en;
    float dis = vEk.y * 255.0; if (dis > 0.5) { float s = fract(atan(vUv.y, vUv.x) / 6.2831853 * dis); yay *= smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.70, 0.76, s)); }
    float kat = (gurultu(vYer.xy * 0.16) - 0.5) * 0.5;
    e += kat; float cukur = (1.0 - smoothstep(0.55, 1.0, abs(e))) * yay;
    vec3 n = normalize(vec3(u * -e * 0.9, 0.62));           // oluğun iki yamacı: biri gölgede, biri güneşte
    float gun = dot(n, GUNES) - 0.45;
    vec3 r = vec3(0.12, 0.085, 0.055) * uOrtam.rgb;
    float ort = cukur * 0.78;
    vec3 par = (vRenk.rgb * (0.55 + 0.45 * uOrtam.rgb)) * max(0.0, gun) * 2.2 * cukur + vRenk.rgb * isi * cukur * (1.0 - smoothstep(0.0, 0.8, abs(e)));
    float ic = vEk.x * smoothstep(0.35, 1.0, d) * (1.0 - smoothstep(1.0 - en, 1.0, d)) * yay;
    c = vec4(r * ort + par + vRenk.rgb * ic * 0.6, max(ort, max(ic * 0.55, max(par.r, par.g) * uGun.w))) * a;
  }
  ${ek ? 'else ' + ek : ''}
  if (c.a + c.r + c.g + c.b < 0.004) discard;
  gl_FragColor = c;
}`;

export const kabKaynak = (ek) => [VS, FS(ek)];         // açılışta işçi derlesin (combat.js → _efektKaynaklari)
function hatti(scene, ad, ek) {
  const P = scene.renderer.pipelines, isim = 'Kabartma' + ad;
  if (P.has(isim)) return P.get(isim);
  const bayt = { size: 4, type: { enum: 0x1401, size: 1 }, normalized: true };
  return P.add(isim, new Phaser.Renderer.WebGL.Pipelines.MultiPipeline({
    game: scene.game, name: isim, batchSize: 1024, vertShader: VS, fragShader: FS(ek),
    attributes: [{ name: 'inPosition', size: 2 }, { name: 'inTexCoord', size: 2 }, { name: 'inEks', ...bayt }, { name: 'inAyar', ...bayt }, { name: 'inTint', ...bayt }, { name: 'inEk', ...bayt }],
  }));
}

// ---------------------------------------------------------------- doku sayfası

const YOL = 'assets/fx/kab_', SERIT = 256;
const BOS = Object.freeze({ bos: true, n: 1, uv: new Float32Array(4), w: 0, h: 0, ax: 0, ay: 0, k: 1, en: 0, boy: 0, fps: 12, dik: false });
const kareBekle = () => new Promise((ok) => requestAnimationFrame(ok));
const us2 = (n) => 2 ** Math.ceil(Math.log2(n));
const alRaw = async (y) => { const r = await fetch(y); if (!r.ok) throw new Error(`${y}: ${r.status}`); return r; };

/** Aynı sahnede aynı ad tek sayfadır; sahne kapanınca kendisi bırakılır */
export function kabSayfa(scene, ad) {
  const M = scene._kabSayfa || (scene._kabSayfa = new Map());
  if (!M.has(ad)) {
    const s = new KabSayfa(scene, ad); M.set(ad, s);
    scene.events.once('shutdown', () => { s.birak(); M.delete(ad); });
  }
  return M.get(ad);
}

export class KabSayfa {
  constructor(scene, ad) {
    this.R = scene.renderer; this.ad = ad; this.tex = [null, null]; this.hazir = false; this.bitti = !this.R.gl; this.json = null;
    /** k[ad]: { n, uv (kare başına 4), w, h (kare, dünya pikseli), ax, ay (kare içi çapa, dünya pikseli), en, boy (m), fps, dik }. Sayfada olmayan ad görünmez parçadır */
    this.k = new Proxy({}, { get: (o, p) => o[p] || BOS });
    if (this.bitti) return;
    this._geri = () => { this.hazir = false; this._yukle(); };
    this.R.on('restorewebgl', this._geri);
    this._yukle();
  }

  async _yukle() {
    try {
      const j = this.json = await (await alRaw(`${YOL}${this.ad}.json`)).json(), W = us2(j.w), H = us2(j.h);
      await this._doku(0, await alRaw(`${YOL}${this.ad}.webp`), true, W, H); await this._doku(1, await alRaw(`${YOL}${this.ad}_n.webp`), false, W, H);
      if (this.bitti) return;
      for (const ad in j.k) {
        const c = j.k[ad], n = c.n || 1, uv = new Float32Array(n * 4), k = MX / c.ppm;
        for (let i = 0; i < n; i++) { const x = c.x + (i % (c.cols || 1)) * c.w, y = c.y + Math.floor(i / (c.cols || 1)) * c.h; uv[i * 4] = (x + .5) / W; uv[i * 4 + 1] = (y + .5) / H; uv[i * 4 + 2] = (x + c.w - .5) / W; uv[i * 4 + 3] = (y + c.h - .5) / H; }
        this.k[ad] = { bos: false, n, uv, w: c.w * k, h: c.h * k, ax: c.ax * k, ay: c.ay * k, k, en: c.w / c.ppm, boy: c.h / c.ppm, fps: c.fps || 12, dik: !!c.dik };
      }
      this.hazir = true;
    } catch (e) { if (!this.bitti) console.warn('kabartma dokusu:', e.message); }
  }

  async _doku(no, r, carp, W, H) {
    const ayar = { premultiplyAlpha: carp ? 'premultiply' : 'none', colorSpaceConversion: 'none' }, b = await createImageBitmap(await r.blob(), ayar), { gl } = this.R;
    if (this.bitti) { b.close(); return; }
    this.tex[no] = this.tex[no] || this.R.createTexture2D(0, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, null, W, H, false);
    for (let y = 0; y < b.height; y += SERIT) {           // ekran kartına kare başına bir şerit: takılma yok
      const s = await createImageBitmap(b, 0, y, b.width, Math.min(SERIT, b.height - y), ayar);
      await kareBekle();
      if (!this.bitti) this._bagla(no, () => { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RGBA, gl.UNSIGNED_BYTE, s); });
      s.close();
    }
    b.close();
    if (!this.bitti) this._bagla(no, () => gl.generateMipmap(gl.TEXTURE_2D));
  }

  _bagla(no, is) { const { gl } = this.R, once = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.bindTexture(gl.TEXTURE_2D, this.tex[no].webGLTexture); is(); gl.bindTexture(gl.TEXTURE_2D, once); }

  birak() {
    this.bitti = true; this.hazir = false;
    if (this._geri) this.R.off('restorewebgl', this._geri);
    for (let i = 0; i < 2; i++) if (this.tex[i]) { this.R.deleteTexture(this.tex[i]); this.tex[i] = null; }
  }
}

// ---------------------------------------------------------------- katman

/** Phaser.GameObjects.Graphics. Bu dosya Phaser inmeden de okunur (heroBar.js → nisan.js): üst sınıfa ilk katman kurulurken bağlanır */
function Base(scene) { const G = Phaser.GameObjects.Graphics; if (Object.getPrototypeOf(Base.prototype) !== G.prototype) Object.setPrototypeOf(Base.prototype, G.prototype); return Reflect.construct(G, [scene], new.target); }
// Karede bellek ayrılmasın: ondalık sayı, derleyicinin gövdesine katmadığı bir çağrıya verilince ayrı bir nesne olur. Parça işlevleri sayılarını buraya bırakıp çağırır
/** Sıcak döngüde çağıran da böyle yapar: Q[0..]'a yazar, sonu Q ile biten işlevi çağırır (renkQ, turQ, _dikQ, _golgeQ, _yerdeQ, _elipsQ) */
export const Q = new Float64Array(12);
const SIRA = new Uint8Array([0, 1, 2, 0, 2, 3]), DUZ = (128 << 8) | 255, DUZ_AYNA = DUZ | (1 << 24);
const b8 = (v) => (v < 0 ? 0 : v > 1 ? 255 : (v * 255) & 255);
const tint = (rgb, a) => ((b8(a) << 24) | rgb) >>> 0;

export class KabGfx extends Base {
  /** ek: { ad, glsl } verilirse katman kendi gölgelendirici dallarını (biçim 8+) taşır */
  constructor(scene, depth, sayfa, ek = null) {
    super(scene);
    this.sayfa = sayfa; this.n = 0; this.V = null;
    this.ortam = new Float32Array([1, 1, 1, 0]); this.gun = new Float32Array([0.85, 0.55, 0, 0.35]);
    this.C = new Uint32Array(6);               // renk, ikinci uç rengi, yön+biçim, ayar, ek, boş
    this._b = 0; this._e = 0; this._cos = 1; this._sin = 0;
    if (scene.renderer.gl) { this.hat = hatti(scene, ek?.ad || '', ek?.glsl || ''); this.alloc(768); }
    this.setDepth(depth);
    scene.add.existing(this);
  }

  alloc(cap) { const V = new Float32Array(cap * STEP); if (this.V) V.set(this.V); this.V = V; this.T = new Uint32Array(V.buffer); this.cap = cap; }

  clear() { if (!this.V) return super.clear(); this.n = 0; return this; }

  /** Renk ve saydamlık; a1: parçanın ikinci ucu (hat, yol) farklı saydamlıktadır */
  renk(rgb, a = 1, a1 = a) { this.C[0] = tint(rgb, a); this.C[1] = tint(rgb, a1); return this; }

  /** Biçim (KAB ya da 8+), ısı 0..2 (ışıyan yerlerin gücü), çözülme 0..1, p ve q: biçimin kendi değerleri 0..1 */
  tur(bicim, isi = 0, coz = 0, p = 0, q = 0) { this._b = bicim; this.C[3] = ((b8(q) << 24) | (b8(p) << 16) | (b8(coz) << 8) | b8(isi / 2)) >>> 0; return this; }

  /** Q[0] saydamlık */
  renkQ(rgb) { this.C[0] = this.C[1] = ((b8(Q[0]) << 24) | rgb) >>> 0; return this; }

  /** Q[0] ısı, Q[1] çözülme, Q[2] p, Q[3] q */
  turQ(bicim) { this._b = bicim; this.C[3] = ((b8(Q[3]) << 24) | (b8(Q[2]) << 16) | (b8(Q[1]) << 8) | b8(Q[0] / 2)) >>> 0; return this; }

  /** Gölgelendiriciye giden dört serbest bayt (0..1); sıfırlamak için ek() */
  ek(a = 0, b = 0, c = 0, d = 0) { this.C[4] = ((b8(d) << 24) | (b8(c) << 16) | (b8(b) << 8) | b8(a)) >>> 0; return this; }

  /** ek'in yalnız ilk baytı: Q[0] */
  ekQ() { this.C[4] = b8(Q[0]); return this; }

  _eks(c, s, ayna) { this.C[2] = (((ayna ? 1 : 0) << 24) | (this._b << 16) | (((s * 0.5 + 0.5) * 255 + 0.5 & 255) << 8) | ((c * 0.5 + 0.5) * 255 + 0.5 & 255)) >>> 0; }

  /** a-b-c-d çevre sırası; a, d birinci uç · b, c ikinci uç */
  _dort(ax, ay, bx, by, cx, cy, dx, dy, u0, v0, u1, v1) {
    Q[0] = ax; Q[1] = ay; Q[2] = bx; Q[3] = by; Q[4] = cx; Q[5] = cy; Q[6] = dx; Q[7] = dy; Q[8] = u0; Q[9] = v0; Q[10] = u1; Q[11] = v1;
    return this._dortQ();
  }

  /** Q'daki dört köşeyi (a-b-c, a-c-d) diziye yazar */
  _dortQ() {
    if (this.n + 6 > this.cap) this.alloc(this.cap * 2);
    const V = this.V, T = this.T, C = this.C; let o = this.n * STEP;
    for (let i = 0; i < 6; i++, o += STEP) {
      const k = SIRA[i], uc = k === 1 || k === 2;
      V[o] = Q[k * 2]; V[o + 1] = Q[k * 2 + 1]; V[o + 2] = Q[uc ? 10 : 8]; V[o + 3] = Q[k > 1 ? 11 : 9];
      T[o + 4] = C[2]; T[o + 5] = C[3]; T[o + 6] = C[uc ? 1 : 0]; T[o + 7] = C[4];
    }
    this.n += 6; return this;
  }

  _k(x, y, u, v, uc) {
    const o = this.n++ * STEP, V = this.V, T = this.T, C = this.C;
    V[o] = x; V[o + 1] = y; V[o + 2] = u; V[o + 3] = v; T[o + 4] = C[2]; T[o + 5] = C[3]; T[o + 6] = C[uc]; T[o + 7] = C[4];
  }

  /** Yere yatan parça: çapası (x, y)'de, yon'e dönük (dokunun sağı yöne bakar). boy: boyuna, en: enine çarpan */
  yerde(k, x, y, boy = 1, yon = 0, en = boy, kare = 0) { Q[0] = x; Q[1] = y; Q[2] = boy; Q[3] = yon; Q[4] = en; return this._yerdeQ(k, kare | 0); }

  /** Q: x, y, boy, yon, en */
  _yerdeQ(k, kare) {
    if (k.bos) return this;
    const x = Q[0], y = Q[1], boy = Q[2], en = Q[4], c = Math.cos(Q[3]), s = Math.sin(Q[3]), l = -k.ax * boy / MX, r = l + k.en * boy, t = -k.ay * en / MX, b = t + k.boy * en, e = (kare < k.n ? kare : k.n - 1) * 4, U = k.uv;
    this.C[2] = ((this._b << 16) | (((s * 0.5 + 0.5) * 255 + 0.5 & 255) << 8) | ((c * 0.5 + 0.5) * 255 + 0.5 & 255)) >>> 0;
    Q[0] = x + (c * l - s * t) * MX; Q[1] = y + (s * l + c * t) * MY; Q[2] = x + (c * r - s * t) * MX; Q[3] = y + (s * r + c * t) * MY;
    Q[4] = x + (c * r - s * b) * MX; Q[5] = y + (s * r + c * b) * MY; Q[6] = x + (c * l - s * b) * MX; Q[7] = y + (s * l + c * b) * MY;
    Q[8] = U[e]; Q[9] = U[e + 1]; Q[10] = U[e + 2]; Q[11] = U[e + 3];
    return this._dortQ();
  }

  /** Dikilen nesne (45° bakışla pişmiş), dibi (x, y)'de. kare: klip karesi; ayna: sağ-sol çevrilir */
  dik(k, x, y, boy = 1, kare = 0, ayna = false, sy = 1) { Q[0] = x; Q[1] = y; Q[2] = boy; Q[3] = sy; return this._dikQ(k, kare | 0, ayna); }

  /** Q: x, y, boy, sy */
  _dikQ(k, kare, ayna) {
    if (k.bos) return this;
    const e = (kare < k.n ? kare : k.n - 1) * 4, U = k.uv, boy = Q[2], h = boy * Q[3], l = Q[0] - (ayna ? k.w - k.ax : k.ax) * boy, r = l + k.w * boy, t = Q[1] - k.ay * h, b = t + k.h * h;
    this.C[2] = ((ayna ? DUZ_AYNA : DUZ) | (this._b << 16)) >>> 0;
    Q[0] = l; Q[1] = t; Q[2] = r; Q[3] = t; Q[4] = r; Q[5] = b; Q[6] = l; Q[7] = b;
    Q[8] = U[ayna ? e + 2 : e]; Q[9] = U[e + 1]; Q[10] = U[ayna ? e : e + 2]; Q[11] = U[e + 3];
    return this._dortQ();
  }

  /** Dikilen nesnenin yere düşen gölgesi (tur(KAB.GOLGE) ile). Güneş soldan: gölge sağa ve hafif yukarı yatar */
  golge(k, x, y, boy = 1, kare = 0, ayna = false, uzun = 1) { Q[0] = x; Q[1] = y; Q[2] = boy; Q[3] = uzun; return this._golgeQ(k, kare | 0, ayna); }

  /** Q: x, y, boy, uzun */
  _golgeQ(k, kare, ayna) {
    if (k.bos) return this;
    const e = (kare < k.n ? kare : k.n - 1) * 4, U = k.uv, x = Q[0], y = Q[1], boy = Q[2], l = (ayna ? k.w - k.ax : k.ax) * -boy, r = l + k.w * boy, h = k.ay * boy * Q[3], a = (k.h - k.ay) * boy * 0.4;
    const gx = GOLGE_X * h * (MX / MY), gy = GOLGE_Y * h;
    this.C[2] = ((ayna ? DUZ_AYNA : DUZ) | (this._b << 16)) >>> 0;
    Q[0] = x + l + gx; Q[1] = y + gy; Q[2] = x + r + gx; Q[3] = y + gy; Q[4] = x + r; Q[5] = y + a; Q[6] = x + l; Q[7] = y + a;
    Q[8] = U[ayna ? e + 2 : e]; Q[9] = U[e + 1]; Q[10] = U[ayna ? e : e + 2]; Q[11] = U[e + 3];
    return this._dortQ();
  }

  /** Dokusuz elips: LEKE, OYUK ya da kendi biçimin (uv −1..1, yerde rx metre yarıçap). yon: OYUK'ta yayın ortası */
  elips(x, y, rm, yon = 0, em = rm) { Q[0] = x; Q[1] = y; Q[2] = rm; Q[3] = yon; Q[4] = em; return this._elipsQ(); }

  /** Q: x, y, rm, yon, em */
  _elipsQ() {
    const x = Q[0], y = Q[1], rx = Q[2] * MX, ry = Q[4] * MY, c = Math.cos(Q[3]), s = Math.sin(Q[3]);
    this.C[2] = ((this._b << 16) | (((s * 0.5 + 0.5) * 255 + 0.5 & 255) << 8) | ((c * 0.5 + 0.5) * 255 + 0.5 & 255)) >>> 0;
    Q[0] = x - rx; Q[1] = y - ry; Q[2] = x + rx; Q[3] = y - ry; Q[4] = x + rx; Q[5] = y + ry; Q[6] = x - rx; Q[7] = y + ry; Q[8] = Q[9] = -1; Q[10] = Q[11] = 1;
    return this._dortQ();
  }

  /**
   * Yolda akan desen: P [x0, y0, x1, y1, …] dünya pikseli, n nokta. k'nin kareleri boyuna aralik (m) ile dizilir, faz (0..1) akıtır; her parça yola göre döner.
   * a0, a1: baştaki ve sondaki saydamlık. Çağrıdan önce renk(rgb) ve tur() verilir. Döner: çizilen parça sayısı
   */
  yol(k, P, n, boy = 1, aralik = 1, faz = 0, a0 = 1, a1 = 1, pay = 0) {
    if (k.bos || n < 2) return 0;
    let top = 0; for (let i = 2; i < n * 2; i += 2) top += Math.hypot((P[i] - P[i - 2]) / MX, (P[i + 1] - P[i - 1]) / MY);
    const son = top - pay, rgb = this.C[0] & 0xffffff; let say = 0, seg = 2, gec = 0, L = 0;
    for (let d = ((faz % 1) + 1) % 1 * aralik + pay; d <= son && say < 160; d += aralik) {
      for (;;) { L = Math.hypot((P[seg] - P[seg - 2]) / MX, (P[seg + 1] - P[seg - 1]) / MY); if (gec + L >= d || seg >= n * 2 - 2) break; gec += L; seg += 2; }
      const q = L ? (d - gec) / L : 0, x = P[seg - 2] + (P[seg] - P[seg - 2]) * q, y = P[seg - 1] + (P[seg + 1] - P[seg - 1]) * q, w = d / top, uc = Math.min(1, (d - pay) / (aralik * 1.2), (son - d) / (aralik * 0.8));
      this.C[0] = this.C[1] = tint(rgb, (a0 + (a1 - a0) * w) * Math.max(0, uc));
      this.yerde(k, x, y, boy, Math.atan2((P[seg + 1] - P[seg - 1]) / MY, (P[seg] - P[seg - 2]) / MX)); say++;
    }
    return say;
  }

  renderCanvas() {}

  renderWebGL(renderer, src, camera, parentMatrix) {
    const D = src.sayfa;
    if (!src.n || !src.V || !D.hazir) return;
    const pipe = renderer.pipelines.set(src.hat, src);
    if (pipe.vertexCount) pipe.flush();
    const o = src.ortam, G = src.gun, m = Phaser.GameObjects.GetCalcMatrix(src, camera, parentMatrix).calc.matrix;
    const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], V = src.V, T = src.T, end = src.n * STEP;
    pipe.set4f('uOrtam', o[0], o[1], o[2], o[3]); pipe.set4f('uGun', G[0], G[1], G[2], G[3]); pipe.set3f('uKam', e, f, 1 / a);
    for (let i = 0; i < end;) {
      if (pipe.vertexCapacity - pipe.vertexCount < 6) pipe.flush();
      pipe.setTexture2D(D.tex[0]); pipe.setTexture2D(D.tex[1]);
      const room = pipe.vertexCapacity - pipe.vertexCount, stop = Math.min(end, i + (room - room % 6) * STEP), F = pipe.vertexViewF32, U = pipe.vertexViewU32;
      let q = pipe.vertexCount * STEP;
      for (; i < stop; i += STEP, q += STEP) {
        const x = V[i], y = V[i + 1];
        F[q] = x * a + y * c + e; F[q + 1] = x * b + y * d + f; F[q + 2] = V[i + 2]; F[q + 3] = V[i + 3];
        U[q + 4] = T[i + 4]; U[q + 5] = T[i + 5]; U[q + 6] = T[i + 6]; U[q + 7] = T[i + 7];
      }
      pipe.vertexCount = q / STEP;
      pipe.currentBatch.count = pipe.vertexCount - pipe.currentBatch.start;
    }
  }
}

/** Katmanın ışığı: mevsim, gece, kar. ust: gece perdesinin (derinlik 4880) üstündeki katman karanlığı kendi taşır */
export function kabIsik(scene, g, ust) {
  const dn = scene.dayNight, m = dn?.spriteMul, O = g.ortam, G = g.gun, n = dn?.night || 0, kar = Math.min(1, Math.max(0, scene._winterFactorVisual || 0));
  O[0] = m ? m[0] : 1; O[1] = m ? m[1] : 1; O[2] = m ? m[2] : 1; O[3] = kar;
  if (ust) { const c = dn?.lm?.visible ? dn._overlayColor(dn.nightTileW ?? 1) : 0xffffff, k = 1 + 0.3 * n; O[0] *= (c >> 16 & 255) / 255 * k; O[1] *= (c >> 8 & 255) / 255 * k; O[2] *= (c & 255) / 255 * k; }
  G[0] = 0.85 - 0.45 * n - (store.weather === 'rain' ? 0.2 : 0); G[1] = 0.55 + 0.2 * n; G[2] = scene.time.now * 0.001 % 1000;
  G[3] = 0.35 + 0.4 * kar * (1 - 0.6 * n);                 // ışıma karda ve açık zeminde de okunur: örterek parlar
}
