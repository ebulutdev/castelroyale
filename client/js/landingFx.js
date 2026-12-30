// Giriş görselinin canlılığı: çok hafif derinlik kayması (zaman ve fare), ölçülü kor ve ışık huzmesi.
// Kendi küçük WebGL'i vardır, three.js getirmez: 2,2 MB ilk yüklemeyi bekletiyordu. Yönetimi acilis.js'te; zayıf kademede hiç kurulmaz,
// görsel örtülünce durur, maça girilince birakFx tuvali ve bağlamı bellekten siler.
const KOR = 72;                 // uçuşan kor sayısı
const OLCEK = 0.6;              // tuval / ekran: huzme ve kor zaten yumuşak, tam boy yalnız bellek ve dolgu harcar
const PAY = 1.035;              // görsel kadrajdan bu kadar taşar: kayarken kenarı görünmez (index.html'deki .kadraj ile aynı)

// Çıkış rengi saydamlıksız (alfa 0): tuval arkasındaki görsele toplanır
const VS_HUZME = 'attribute vec2 p; varying vec2 v; void main() { v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
const FS_HUZME = `precision highp float;
varying vec2 v; uniform float t, oran, guc; uniform vec2 isik;
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f *= f * (3. - 2. * f); return mix(hash(vec2(i, 3.)), hash(vec2(i + 1., 3.)), f); }
void main() {
  vec2 d = (v - isik) * vec2(oran, 1.);
  float r = length(d), a = atan(d.y, d.x);
  float h = n1(a * 6. + t * .05) * .65 + n1(a * 14. - t * .08 + 40.) * .35;      // huzmeler: ışığın çevresinde ağır dönen, eşit olmayan dilimler
  h = smoothstep(.42, .95, h) * smoothstep(1.3, .15, r) * smoothstep(.05, .42, r) * smoothstep(.35, -.45, d.y / max(r, 1e-3));      // yere doğru iner, kaynağın çevresinde yıldız çizmez
  float hale = exp(-r * r * 9.) * (.82 + .18 * sin(t * .9) * sin(t * .37));
  vec3 c = vec3(1., .72, .42) * (h * .15 + hale * .12) * guc;
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 0.);
}`;
const VS_KOR = `attribute vec4 k; uniform float t, oran, boy; varying vec3 y; varying float s;
void main() {
  float hiz = .03 + k.z * .055, o = fract(k.y + t * hiz), f = k.w * 6.2831;      // k: x, evre, yakınlık, tohum
  vec2 q = vec2(k.x + sin(t * (.5 + k.w) + f + o * 5.) * .02 - o * (.10 + .12 * k.w), -.05 + o * (.62 + .5 * k.z));
  vec2 u = vec2(cos(t * (.5 + k.w) + f + o * 5.) * .02 * (.5 + k.w) - hiz * (.10 + .12 * k.w), hiz * (.62 + .5 * k.z));
  y = vec3(normalize(u * vec2(oran, 1.)), .35 + .65 * k.z);
  s = smoothstep(0., .12, o) * smoothstep(1., .45, o) * (.55 + .45 * sin(t * (5. + 7. * k.w) + f)) * smoothstep(.12, .5, q.x);
  gl_Position = vec4(q * 2. - 1., 0., 1.);
  gl_PointSize = boy * (.006 + .013 * k.z * k.z);
}`;
const FS_KOR = `precision mediump float; varying vec3 y; varying float s;
void main() {
  vec2 c = gl_PointCoord - .5; c.y = -c.y;
  float b = dot(c, y.xy), e = dot(c, vec2(-y.y, y.x)), g = exp(-(b * b * 22. + e * e * 190.));      // gidiş yönünde uzayan kıvılcım
  gl_FragColor = vec4(mix(vec3(.95, .30, .05), vec3(1., .86, .56), g * g) * g * s * y.z, 0.);
}`;

let fx = null;                  // { gl, tuval, … }: yalnız giriş görünürken yaşar
let kare = 0, t0 = 0, son = 0, hx = 0, hy = 0, x = 0, y = 0, kadraj = null, on = null;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [tur, k] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(tur); gl.shaderSource(s, k); gl.compileShader(s); gl.attachShader(p, s); }
  gl.bindAttribLocation(p, 0, vs === VS_KOR ? 'k' : 'p');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'gölgelendirici');
  return { p, u: (ad) => gl.getUniformLocation(p, ad) };
}

function boyutla() {
  if (!fx) return;
  const w = Math.max(2, Math.round(innerWidth * OLCEK)), h = Math.max(2, Math.round(innerHeight * OLCEK));
  if (fx.tuval.width !== w) fx.tuval.width = w;
  if (fx.tuval.height !== h) fx.tuval.height = h;
}

function kur() {
  const tuval = document.getElementById('landingFxCanvas');
  const gl = tuval?.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const huzme = program(gl, VS_HUZME, FS_HUZME), kor = program(gl, VS_KOR, FS_KOR);
  const dizi = (v) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); return b; };
  const ucgen = dizi([-1, -1, 3, -1, -1, 3]), v = [];
  for (let i = 0; i < KOR; i++) v.push(0.3 + Math.random() * 0.85, Math.random(), Math.random() ** 1.6, Math.random());
  const korlar = dizi(v);
  gl.enableVertexAttribArray(0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  const [ix, iy] = (document.getElementById('girisKahraman')?.dataset.isik || '0.7,0.7').split(',').map(Number);      // ışığın görseldeki yeri (sol alttan, 0..1)
  return { gl, tuval, ucgen, korlar, huzme, kor, ix, iy,
    ht: huzme.u('t'), ho: huzme.u('oran'), hg: huzme.u('guc'), hi: huzme.u('isik'), kt: kor.u('t'), ko: kor.u('oran'), kb: kor.u('boy') };
}

function ciz(simdi) {
  kare = requestAnimationFrame(ciz);
  const t = (simdi - t0) / 1000, dt = Math.min(0.1, (simdi - son) / 1000), giris = Math.min(1, t / 2.5), g = giris * giris * (3 - 2 * giris);      // hareket yavaşça başlar: filmin son karesiyle görsel çakışık kalır
  son = simdi;
  const a = 1 - Math.exp(-dt * 2.6);
  x += (hx - x) * a; y += (hy - y) * a;
  const kx = g * (Math.sin(t * 0.19) * 5 - x * 9), ky = g * (Math.sin(t * 0.13 + 1) * 3 - y * 5), z = PAY + g * 0.006 * Math.sin(t * 0.1);
  kadraj.style.transform = `translate3d(${kx.toFixed(2)}px, ${ky.toFixed(2)}px, 0) scale(${z.toFixed(4)})`;
  if (on) on.style.transform = `translate3d(${(kx * 1.3).toFixed(2)}px, ${(ky * 1.3).toFixed(2)}px, 0) scale(1.012)`;
  if (!fx || fx.gl.isContextLost()) return;
  const { gl, tuval } = fx, W = tuval.width, H = tuval.height, oran = W / H, gor = 16 / 9;
  // Görsel ekranı kaplar (object-fit: cover): ışığın ekrandaki yeri kırpılan paya göre
  const s = Math.max(1, gor / oran), ix = fx.ix * s - (oran <= 1 ? 0.8 : 0.5) * (s - 1), iy = 0.5 + (fx.iy - 0.5) * Math.max(1, oran / gor);
  gl.viewport(0, 0, W, H);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(fx.huzme.p);
  gl.bindBuffer(gl.ARRAY_BUFFER, fx.ucgen); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(fx.ht, t); gl.uniform1f(fx.ho, oran); gl.uniform1f(fx.hg, g); gl.uniform2f(fx.hi, ix + kx / innerWidth, iy - ky / innerHeight);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.useProgram(fx.kor.p);
  gl.bindBuffer(gl.ARRAY_BUFFER, fx.korlar); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.uniform1f(fx.kt, t + 40); gl.uniform1f(fx.ko, oran); gl.uniform1f(fx.kb, H);
  gl.drawArrays(gl.POINTS, 0, KOR);
}

const fare = (e) => { if (e.pointerType === 'touch') return; hx = (e.clientX / innerWidth - 0.5) * 2; hy = (e.clientY / innerHeight - 0.5) * 2; };

/** Görsel ekrandayken çalışır, örtülünce durur. İlk çağrı bağlamı kurar */
export function oynatFx(acik) {
  if (acik === !!kare) return;
  if (!acik) { cancelAnimationFrame(kare); kare = 0; removeEventListener('pointermove', fare); return; }
  kadraj = document.querySelector('#landingBattleWrap .kadraj'); on = document.getElementById('girisOn');
  if (!kadraj) return;
  if (!fx) { try { fx = kur(); } catch (e) { console.warn('[giriş] ışık katmanı kurulamadı', e); } boyutla(); addEventListener('resize', boyutla, { passive: true }); }
  if (!t0) t0 = performance.now(); else t0 += performance.now() - son;          // durduğu yerden sürer
  son = performance.now();
  addEventListener('pointermove', fare, { passive: true });
  kare = requestAnimationFrame(ciz);
}

/** Bağlam ve tuval bellekten: yerine boş bir tuval konur (kaybedilen bağlam aynı tuvalde yeniden kurulamaz) */
export function birakFx() {
  oynatFx(false);
  if (!fx) return;
  removeEventListener('resize', boyutla);
  const { gl, tuval } = fx, yeni = tuval.cloneNode(false);
  fx = null; t0 = 0;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  yeni.removeAttribute('width'); yeni.removeAttribute('height');
  tuval.width = tuval.height = 0;
  tuval.replaceWith(yeni);
}
