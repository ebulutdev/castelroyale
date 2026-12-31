// Komutan gözü: WebGL2 sahnesi, kalite profili, uyarlamalı çözünürlük, gölge güneşi, son işlem ve kare ölçer.
//
// Çizim yolu her profilde aynıdır: sahne -> HDR hedef (doğrusal renk) -> tek tam ekran geçişi (ACES + sRGB) -> tuval.
//  * Çözünürlük değişince tuval ya da doku yeniden KURULMAZ; HDR hedefin yalnız bir köşesine çizilir (takılma olmaz).
//  * Ton eşleme son geçiştedir: malzemede toneMapped / colorspace ile uğraşma, doğrusal renk yaz. 1'den parlak değer bloom'a girer.
//  * gl_PointSize ya da gl_FragCoord kullanan gölgelendirici: uniforms.uRes = stage.uRes (gerçek çizim boyutu, piksel).
//  * Güneş: stage.sun (tek gölge veren ışık). sky.js yalnız stage.sunDir (güneşe doğru birim yön), sun.color, sun.intensity yazar.
//  * Kalite: stage.quality hep aynı nesnedir; değişince quality.version artar. İki eksen vardır (perf.js): g ekran kartı, c işlemci.
//    quality.tier üç değerlidir ('high' | 'balanced' | 'eco'); en alt kademede 'eco' kalır ve quality.min = true olur.
//    quality.gTier yalnız ekran kartı ekseni: model ve doku ayrıntısı bunu ve unitHiDist, unitFarDist, yapiDist, kartDist (m) değerlerini okur; bu dördü her karede okunmalı, oynarken yavaşça kayar.
//  * En yüksek kademede (GPU[0].son) son.js'in katmanları eklenir: temas gölgesi, 60 m'ye uzak gölge, hava ışığı. stage.son.ayar ile kapatılabilir.
//    stage.post'taki ao, huzme, alev (ateş pusu), ates (8 × x y z güç), alan ve odak (dalışta alan derinliği) ile golge, isik, kont, siyah (renk eğrisi) onlarındır.
//  * Son işlem ayarı: stage.post = { vignette, saturation, bloom, blur (0..1 hız bulanıklığı), hurt (0..1 kızıl kenar),
//    flash (0..1 darbe parlaması), fade (0..1 renk solması ve kararma), shock (0..1 hava bükülmesinin gücü, 0 = kapalı),
//    shockR (halkanın yarıçapı, ekran BOYUNUN oranı: ortadan köşeye ~1), shockX, shockY (merkez, 0..1; sol alt köşe 0,0: ndc * 0.5 + 0.5) }.
//    shock yalnız 'high' ve 'balanced'da çizilir ve ekran kartı bütçeyi aşınca kendiliğinden kapanır (stage.shockOn).
import * as THREE from '../../vendor/three.module.js';
import { store } from '../store.js';
import { TIERS, getSavedProfile } from '../perf.js';
import { fp } from './state.js';
import { hypot, clamp } from './mathpool.js';
import { nextFrame, slicer } from './jobs.js';
import { seritle } from './pack.js';
import { createSon, SON, sis as fpSis } from './son.js';

// Ekran kartı ekseni. px: çizilecek en çok piksel; out: tuvalin en çok pikseli (altında son geçiş de sade); radius: gölge kutusunun yarı eni (m)
const GPU = [
  { px: 3.7e6,  out: 1e9,   samples: 4, bloom: true,  shadowSize: 2048, radius: 30, minScale: 0.6, son: true },
  { px: 2.1e6,  out: 1e9,   samples: 2, bloom: false, shadowSize: 1024, radius: 22, minScale: 0.6 },
  { px: 1.0e6,  out: 2.1e6, samples: 0, bloom: false, shadowSize: 0,    radius: 0,  minScale: 0.65 },
  { px: 0.42e6, out: 0.42e6, samples: 0, bloom: false, shadowSize: 0,   radius: 0,  minScale: 0.6 },
];
// İki eksenin kötüsü: ne kadar çok şeyin toplanıp çizildiği (ikisini de yorar). every: gölge kaç karede bir yenilenir (calm: kamera dururken);
// shadowDist: gerçek gölge veren birliklerin sınırı (sonrası yer dairesi)
const WORLD = [
  { every: 1, calm: 2, grass: 1,    drawDist: 170, shadowDist: 27 },
  { every: 2, calm: 3, grass: 0.55, drawDist: 120, shadowDist: 19 },
  { every: 4, calm: 6, grass: 0.2,  drawDist: 80,  shadowDist: 11 },
  { every: 6, calm: 9, grass: 0.06, drawDist: 58,  shadowDist: 7 },
];
// Model ayrıntısı yalnız ekran kartı eksenindedir: aynı örnek sayısı başka ağla çizilir, işlemciye yükü yoktur. Metre:
// unitHiDist en ayrıntılı birlik, unitFarDist sonrası sade birlik; yapiDist sonrası sade yapı; kartDist ağaçta yaprak kartlarının sınırı
const MODEL = [
  { unitHiDist: 30, unitFarDist: 80, yapiDist: 30, kartDist: 46 },
  { unitHiDist: 14, unitFarDist: 30, yapiDist: 24, kartDist: 30 },
  { unitHiDist: 9,  unitFarDist: 24, yapiDist: 18, kartDist: 16 },
  { unitHiDist: 6,  unitFarDist: 18, yapiDist: 14, kartDist: 0 },
];
// Hafifleme bunların altına indiremez (kademenin kendi değeri daha küçükse o geçerlidir): sade model yakında göze batar
const MODEL_MIN = { unitHiDist: 6, unitFarDist: 18, yapiDist: 14, kartDist: 14 };
// Kademe içi hafifleme (en çok 3 adım): gölgelendirici çeşidi değişmez, takılma olmaz
const RELIEF = { max: 3, grass: 0.55, dist: 0.85, units: 0.8 };
const MODEL_AD = Object.keys(MODEL_MIN);
const STEP = 0.08;             // uyarlamalı çözünürlüğün tek adımı
const RING = 512;

// Gölge kutusunun kenarı sert bir çizgi gibi kesilmesin: son %15'te yumuşakça söner (yalnız ilk = PCF getShadow)
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  'return mix( 1.0, shadow, shadowIntensity );',
  'vec2 fpEdge = abs( shadowCoord.xy * 2.0 - 1.0 );\n\t\t\tshadow = mix( shadow, 1.0, smoothstep( 0.85, 1.0, max( fpEdge.x, fpEdge.y ) ) );\n\t\t\treturn mix( 1.0, shadow, shadowIntensity );')
  // Örnekler her pikselde başka açıyla dönüyordu (interleavedGradientNoise): kareler arası birleştirme olmadığından gölge kenarında, düz taşta ince çizgi deseni bırakıyordu
  .replace('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '0.6');

// ---- Tam ekran geçişleri ----
const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

// Parlak bölge çıkarma + küçültme (4 çift doğrusal örnek) ve büyütme (çadır süzgeci)
const DOWN = /* glsl */`
uniform sampler2D tex; uniform vec2 px, uvMax; uniform float cut; varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(tex, min(vUv * uvMax + o * px, uvMax - px * 0.5)).rgb; }
void main() {
  vec3 c = (s(vec2(-1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0))) * 0.25;
  if (!(dot(c, c) < 1e8)) c = vec3(0.0);            // tek bozuk piksel (NaN) bloom'da leke olmasın
  float l = max(c.r, max(c.g, c.b));
  if (cut > 0.0) c *= smoothstep(cut, cut * 2.5, l) * min(1.0, 6.0 / max(l, 1e-4));
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = /* glsl */`
uniform sampler2D tex; uniform vec2 px; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tex, vUv).rgb * 4.0;
  c += (texture2D(tex, vUv + vec2(px.x, 0.0)).rgb + texture2D(tex, vUv - vec2(px.x, 0.0)).rgb + texture2D(tex, vUv + vec2(0.0, px.y)).rgb + texture2D(tex, vUv - vec2(0.0, px.y)).rgb) * 2.0;
  c += texture2D(tex, vUv + px).rgb + texture2D(tex, vUv - px).rgb + texture2D(tex, vUv + vec2(px.x, -px.y)).rgb + texture2D(tex, vUv + vec2(-px.x, px.y)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;
const FINAL = /* glsl */`
#ifdef SON
${SON}
#endif
uniform vec3 golgeRenk, isikRenk; uniform vec2 egri;            // renk eğrisi: gölge ve ışık tonu, kontrast, en koyu ton
uniform sampler2D tex, bloomTex; uniform vec2 px, uvMax; varying vec2 vUv;
uniform float vignette, saturation, bloom, blur, hurt, sharpen, aspect, seed, dim; uniform vec2 flash;   // flash: güç, gece payı
uniform vec4 shock;                         // güç, yarıçap (ekran boyu), merkez
vec3 s(vec2 uv) { return texture2D(tex, clamp(uv, px * 0.5, uvMax - px * 0.5)).rgb; }
void main() {
  vec2 uv = vUv * uvMax;
  #ifndef LITE
  if (shock.x > 0.0) {                      // hava bükülmesi: örnekleme yeri halka boyunca içe-dışa kayar, ek okuma yok
    vec2 o = (vUv - shock.zw) * vec2(aspect, 1.0);
    float r0 = length(o), b = (r0 - shock.y) / (0.045 + 0.09 * shock.y);
    uv -= o / max(r0, 1e-3) * vec2(1.0 / aspect, 1.0) * uvMax * (0.042 * shock.x * smoothstep(0.0, 0.25, shock.y) * (1.0 - 1.2 * b) * exp(-b * b));
  }
  #endif
  vec3 c = s(uv);
  #ifndef LITE
  // Kenar keskinliği; sonuç komşuların aralığını aşmaz (hale oluşmaz)
  vec3 n = s(uv + vec2(0.0, px.y)), e = s(uv + vec2(px.x, 0.0)), w = s(uv - vec2(px.x, 0.0)), d = s(uv - vec2(0.0, px.y));
  vec3 lo = min(c, min(min(n, d), min(e, w))), hi = max(c, max(max(n, d), max(e, w)));
  #ifdef SON
    float z = derin(texelFetch(dep, ivec2(min(uv * vec2(textureSize(dep, 0)), boy - 1.0)), 0).r), uzak = smoothstep(30.0, 110.0, z);
    c = mix(c, clamp(c, min(min(n, d), min(e, w)), max(max(n, d), max(e, w))), uzak);      // uzakta tek piksellik kıpırtı söner
    c = clamp(c + (c - (n + e + w + d) * 0.25) * sharpen * (1.0 - 0.75 * uzak), lo, hi);
    if (alan.x > 0.001) {                   // dalışta alan derinliği: odağın önü ve arkası yumuşar
      float r = alan.x * 0.011 * smoothstep(0.12, 0.9, abs(z - alan.y) / max(min(z, alan.y), 0.5));
      for (int i = 1; i < 11; i++) { float a = float(i) * 2.39996, q = r * sqrt(float(i) * 0.1); c += s(uv + vec2(cos(a), sin(a) * aspect) * q * uvMax); }
      c /= 11.0;
    }
  #else
  c = clamp(c + (c - (n + e + w + d) * 0.25) * sharpen, lo, hi);
  #endif
  #endif
  if (blur > 0.001) {                       // dalışta merkezden dışa hız bulanıklığı
    vec2 dir = (vec2(0.5) - vUv) * uvMax * blur * 0.16;
    for (int i = 1; i < 9; i++) c += s(uv + dir * (float(i) - 0.5 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) / 8.0);
    c /= 9.0;
  }
  #ifdef SON
    if (aoGuc > 0.0) c *= mix(1.0, golge(uv, z), aoGuc * (1.0 - 0.45 * smoothstep(0.18, 0.9, dot(c, vec3(0.2126, 0.7152, 0.0722)))));     // doğrudan ışık alan yer daha az kararır
    c += texture2D(havaTex, vUv * havaUst).rgb;
  #endif
  #ifndef LITE
    c += texture2D(bloomTex, vUv).rgb * bloom;
  #endif
  if (flash.x > 0.0) c = c * (1.0 + 1.5 * flash.x) + vec3(1.0, 0.9, 0.74) * (0.6 * flash.x * flash.x * (1.0 - 0.65 * flash.y) * mix(1.0, smoothstep(0.0, 0.7, dot(c, vec3(0.2126, 0.7152, 0.0722))), 0.55 + 0.45 * flash.y));   // pozlama sıçraması: ton eşlemeden önce, ılık; gece karanlık yer karanlık kalır
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  c = gl_FragColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0.0), mix(vec3(l), c, saturation));
  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), egri.x);
  c = egri.y + c * mix(golgeRenk, isikRenk, smoothstep(0.0, 0.55, l)) * (1.0 - egri.y);       // siyah ezilmez; tonlar havaya göre (sky.js)
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, aspect, 0.35), 1.0);
  float r = dot(q, q);
  c *= (1.0 - vignette * smoothstep(0.12, 0.62, r)) * dim;
  c = mix(c, vec3(0.17, 0.006, 0.004), hurt * smoothstep(0.08, 0.5, r) * 0.8);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;   // gökte bant izi olmasın
}`;

/**
 * { THREE, renderer, scene, root, camera, canvas, hudRoot, quality, sun, sunDir, post, uRes, stats,
 *   prewarm(), compiled(), readyToDraw(ms), begin(), render(), resize(), show(), hide(), dispose(), onContextLost }
 * begin(): isteğe bağlı; kare döngüsünün başında çağrılırsa stats.cpu bütün modüllerin süresini ölçer.
 */
export function createStage({ hudParent }) {
  const power = store.scene?.power;
  const canvas = document.createElement('canvas');
  canvas.id = 'fpCanvas';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;visibility:hidden;touch-action:none';
  const hudRoot = document.createElement('div');
  hudRoot.id = 'fpHud';
  hudRoot.style.cssText = 'position:absolute;inset:0;pointer-events:none;visibility:hidden;overflow:hidden';
  hudParent.append(canvas, hudRoot);

  // Kenar yumuşatma HDR hedefin çoklu örneklemesinden gelir; tuvalin kendisi düz (derinlik ve MSAA belleği harcanmaz)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const gl = renderer.getContext();

  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.name = 'fpRoot';
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.06, 400);
  camera.rotation.order = 'YXZ';
  scene.add(root, camera);

  const sun = new THREE.DirectionalLight(0xfff1d8, 3);
  sun.name = 'fpSun';
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3(-0.45, 0.72, 0.52).normalize();

  const quality = { tier: '', gTier: '', min: false, pixelRatio: 1, shadows: true, shadowSize: 0, grass: 1, drawDist: 0, unitHiDist: 0, unitFarDist: 0, yapiDist: 0, kartDist: 0, shadowDist: 0, version: 0 };
  const post = { vignette: 0.34, saturation: 1.08, bloom: 0.55, blur: 0, hurt: 0, flash: 0, fade: 0, shock: 0, shockR: 0, shockX: 0.5, shockY: 0.5 };
  Object.assign(post, { ao: 0.9, huzme: 0, alev: 0, ates: new Float32Array(32), alan: 0, odak: 10,
    golge: new THREE.Vector3(0.965, 0.99, 1.05), isik: new THREE.Vector3(1.025, 1, 0.965), kont: 0, siyah: 0 });
  const uRes = { value: new THREE.Vector2(1, 1) };
  const stats = createStats(hudParent, renderer);

  // ---- Hedefler ve geçişler ----
  const target = (type, format, samples = 0, depthBuffer = false) =>
    new THREE.WebGLRenderTarget(4, 4, { type, format, samples, depthBuffer, generateMipmaps: false, resolveDepthBuffer: false });
  // R11G11B10F: HDR'ın yarı bellek ve bant genişliği (saydamlık kanalı gerekmiyor)
  const hdr = target(THREE.UnsignedInt101111Type, THREE.RGBFormat, 0, true);
  hdr.scissorTest = true;
  const bloomRt = [0, 1, 2].map(() => target(THREE.UnsignedInt101111Type, THREE.RGBFormat));
  const down = pass(DOWN, { tex: { value: null }, px: { value: new THREE.Vector2() }, uvMax: { value: new THREE.Vector2(1, 1) }, cut: { value: 0 } });
  const up = pass(UP, { tex: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending });
  const final = pass(FINAL, {
    tex: { value: hdr.texture }, bloomTex: { value: bloomRt[0].texture }, px: { value: new THREE.Vector2() }, uvMax: { value: new THREE.Vector2() },
    vignette: { value: 0 }, saturation: { value: 1 }, bloom: { value: 0 }, blur: { value: 0 }, hurt: { value: 0 }, sharpen: { value: 0 }, aspect: { value: 1 }, seed: { value: 0 },
    flash: { value: new THREE.Vector2() }, dim: { value: 1 }, shock: { value: new THREE.Vector4(0, 0, 0.5, 0.5) },
  });
  Object.assign(final.uniforms, { golgeRenk: { value: post.golge }, isikRenk: { value: post.isik }, egri: { value: new THREE.Vector2() } });
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const lite = pass(FINAL, final.uniforms, { defines: { LITE: 1 } });   // en alt kademe: keskinleştirme ve parlama okuması yok
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri, final);
  quad.frustumCulled = false;
  const quadCam = new THREE.Camera();
  const depthMat = new THREE.MeshDepthMaterial();
  const blit = (material, rt) => { quad.material = material; renderer.setRenderTarget(rt); renderer.render(quad, quadCam); };
  const son = createSon({ renderer, camera, sun, sunDir, post, blit });
  const finalSon = pass(FINAL, Object.assign({}, final.uniforms, son.u), { defines: { SON: 1 } });
  const derinlik = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);

  let prof = GPU[0], world = WORLD[0], model = MODEL[0], gLevel = 0, cLevel = 0;
  let visible = false, firstFrame = false, lost = false, sizeDirty = true, warming = false, prewarmed = false;
  let relief = 0, incelik = 0, shadowAge = 0;   // hafifleme adımı (dünya, model); son gölgeden beri geçen kare
  const varis = { ...MODEL[0] };                // model mesafelerinin varacağı değerler
  const shadowEye = new Float32Array(6);        // son gölgenin çizildiği kamera: konum + bakış
  let scale = 1, w = 1, h = 1, frame = 0;        // scale: uyarlamalı oran; w, h: gerçek çizim boyutu
  let keepPx = 0;                               // kademe değişiminde korunacak piksel sayısı

  function applyViewport() {
    w = Math.max(2, Math.round(hdr.width * scale));
    h = Math.max(2, Math.round(hdr.height * scale));
    hdr.viewport.set(0, 0, w, h);
    hdr.scissor.set(0, 0, w, h);
    uRes.value.set(w, h);
    son.alan(w, h);
    final.uniforms.px.value.set(1 / hdr.width, 1 / hdr.height);
    final.uniforms.uvMax.value.set(w / hdr.width, h / hdr.height);
    final.uniforms.sharpen.value = 0.35 + (1 - w / renderer.domElement.width) * 0.9;   // küçük çizilen kare biraz daha keskinleştirilir
    quality.pixelRatio = w / Math.max(1, hudParent.clientWidth);
    stats.scale = scale; stats.w = w; stats.h = h;
  }

  function resize() {
    sizeDirty = false;
    const cw = Math.max(1, hudParent.clientWidth), ch = Math.max(1, hudParent.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const full = cw * dpr * ch * dpr, o = Math.min(1, Math.sqrt(prof.out / full));
    const W = Math.round(cw * dpr * o), H = Math.round(ch * dpr * o);
    if (canvas.width !== W || canvas.height !== H) renderer.setSize(W, H, false);
    const k = Math.min(1, Math.sqrt(prof.px / (W * H)));
    const rw = Math.max(4, Math.round(W * k)), rh = Math.max(4, Math.round(H * k));
    if (hdr.samples !== prof.samples || !!hdr.depthTexture !== !!prof.son) {
      hdr.dispose(); hdr.samples = prof.samples;
      hdr.depthTexture = prof.son ? derinlik : null; hdr.resolveDepthBuffer = !!prof.son;       // derinlik yalnız son.js okuyacaksa çözülür
    }
    hdr.setSize(rw, rh);
    son.boyut(rw, rh);
    if (keepPx) { scale = clamp(Math.sqrt(keepPx / (rw * rh)), prof.minScale, 1); keepPx = 0; }
    bloomRt.forEach((rt, i) => rt.setSize(prof.bloom ? Math.max(1, rw >> (i + 2)) : 1, prof.bloom ? Math.max(1, rh >> (i + 2)) : 1));
    final.uniforms.bloomTex.value = prof.bloom ? bloomRt[0].texture : black;
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    final.uniforms.aspect.value = cw / ch;
    applyViewport();
  }

  /** Mesafe, çimen ve model ayrıntısı: kademenin değerleri × hafifleme. Model adımı (m) yalnız ekran kartı zorlanınca büyür */
  function applyRelief(n, m) {
    relief = n; incelik = m;
    const d = RELIEF.dist ** n, u = RELIEF.units ** m;
    quality.grass = world.grass * RELIEF.grass ** n; quality.drawDist = world.drawDist * d;
    for (const k of MODEL_AD) { varis[k] = Math.max(Math.min(model[k], MODEL_MIN[k]), model[k] * u); if (!visible) quality[k] = varis[k]; }
    quality.shadowDist = prof.shadowSize ? world.shadowDist * d : 0;
    quality.version++;
  }

  /** Oynarken model mesafeleri yeni değerine birkaç saniyede kayar: bütün sahne aynı karede başka modele geçmez. version değişmez, her karede okunur */
  function kaydir(dt) {
    for (let i = 0; i < MODEL_AD.length; i++) {
      const k = MODEL_AD[i], a = quality[k], b = varis[k];
      if (a !== b) quality[k] = Math.abs(b - a) < 0.1 ? b : a + (b - a) * (1 - Math.exp(-dt * (b < a ? 3 : 1.2)));
    }
  }

  /** Düzeyleri uygula. Çizilen piksel sayısı sıçramasın diye çözünürlük oranı yeni kademeye çevrilir (keep). */
  function applyLevels(g, c, keep = false) {
    const x = Math.max(g, c);
    keepPx = keep ? w * h : 0;
    gLevel = g; cLevel = c;
    prof = GPU[g]; world = WORLD[x]; model = MODEL[g];
    quality.tier = TIERS[Math.min(2, x)]; quality.min = x > 2; quality.gTier = TIERS[Math.min(2, g)];
    quality.shadows = prof.shadowSize > 0;
    quality.shadowSize = prof.shadowSize;
    applyRelief(0, 0);
    renderer.shadowMap.enabled = sun.castShadow = quality.shadows;
    if (quality.shadows && sun.shadow.mapSize.x !== prof.shadowSize) {
      sun.shadow.mapSize.set(prof.shadowSize, prof.shadowSize);
      sun.shadow.map?.dispose(); sun.shadow.map = null;              // three boyu yalnız harita yokken okur
      shadowR = 0;
    }
    if (!lost) son.kur(!!prof.son);
    scale = 1;
    tuner.settle(); gpu.drop();
    sizeDirty = true;
  }

  /**
   * Düzey değiştir. Gölge açılıp kapanınca bütün malzemelerin gölgelendiricisi değişir: oynarken yeni çeşit önce arka planda
   * derlenir, hazır olunca geçilir (savaşın ortasında saniyelik donma olmaz). Gizliyken ısıtma yeniden yapılır.
   * Kademeyle kendi #define'ı değişen malzeme bunu önceden bildirir: material.userData.tierDefines = (tier) => ({ ADIM: 4 }).
   */
  let wanted = null;
  async function setLevels(g, c, keep) {
    if (g === gLevel && c === cLevel && !wanted) return;
    const shadows = GPU[g].shadowSize > 0, tier = TIERS[Math.min(2, Math.max(g, c))];
    if (!visible || !prewarmed || lost) { wanted = null; applyLevels(g, c, keep); warmAgain(); return; }
    const mine = wanted = { g, c };
    if (keep && (g > gLevel || c > cLevel)) {      // inerken: derleme sürerken hemen hafifle
      if (g > gLevel) scale = prof.minScale;
      applyRelief(RELIEF.max, g > gLevel ? RELIEF.max : incelik); applyViewport();
    }
    // Kare zaten yüzlerce ms ise dilim de büyür: yoksa geçiş onlarca kare sürerdi
    const breathe = slicer(clamp(stats.p50 * 0.25, 4, 150)), done = new Set();
    for (const o of drawables()) {
      const key = matKey(o);
      if (done.has(key)) continue;
      done.add(key);
      const on = quality.shadows;
      const m = o.material, extra = m.userData?.tierDefines?.(tier), own = m.defines;
      if (shadows === on && !extra) continue;
      renderer.shadowMap.enabled = sun.castShadow = shadows;          // yalnız bu eşzamanlı satırlar boyunca
      if (extra) { m.defines = { ...own, ...extra }; m.needsUpdate = true; }
      renderer.setRenderTarget(hdr);
      renderer.compile({ traverse: (f) => f(o), traverseVisible() {} }, camera, scene);
      renderer.setRenderTarget(null);
      if (extra) { m.defines = own; m.needsUpdate = true; }
      renderer.shadowMap.enabled = sun.castShadow = on;
      await breathe();
      if (wanted !== mine || lost) return;
    }
    if (GPU[g].son && !prof.son) compileQuads(GPU[g]);               // üst kademenin tam ekran geçişleri de ilk karesinden önce
    await compiled();
    if (wanted !== mine) return;
    wanted = null;
    if (!lost) applyLevels(g, c, keep);
  }

  let warmTimer = 0;
  /** Otomatik kademe kuşbakışı zorlandığı için değişti: ısıtma onu daha da yormasın, kademe oturunca yapılsın */
  function warmAgain() {
    if (!prewarmed && !warming) return;
    warmed = new WeakSet();
    cold = true;
    clearTimeout(warmTimer);
    warmTimer = setTimeout(() => { if (!visible) prewarm(); }, power?.auto ? 6000 : 300);   // göze girildiyse gerekenler ilk karede yüklendi
  }

  // ---- Gölge kamerası: bakılan alanı izler, texel ızgarasına oturur (kenarlar yürürken titremez) ----
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), at = new THREE.Vector3(), UP_Y = new THREE.Vector3(0, 1, 0);
  let shadowR = 0;
  function placeSun() {
    const m = camera.matrixWorld.elements;
    const cy = m[13];
    const fx = -m[8], fy = -m[9], fz = -m[10], fl = hypot(fx, fz) || 1e-3;
    // Dalışta kamera yüksekten bakar: kutu iki kademe büyür
    const R = prof.radius * (cy > 26 ? 4 : cy > 10 ? 2 : 1);
    const reach = fy < 0 ? Math.min(R * 0.62, (cy * fl) / -fy) : R * 0.62;
    at.set(m[12] + (fx / fl) * reach, 0, m[14] + (fz / fl) * reach);
    ax.crossVectors(UP_Y, sunDir).normalize();
    ay.crossVectors(sunDir, ax);
    const texel = (2 * R) / prof.shadowSize;
    const dx = at.dot(ax), dy = at.dot(ay);
    at.addScaledVector(ax, Math.round(dx / texel) * texel - dx).addScaledVector(ay, Math.round(dy / texel) * texel - dy);
    sun.target.position.copy(at);
    sun.position.copy(at).addScaledVector(sunDir, R * 2);
    if (shadowR !== R) {
      shadowR = R;
      const c = sun.shadow.camera;
      c.left = c.bottom = -R; c.right = c.top = R; c.near = 0.5; c.far = R * 4;
      c.updateProjectionMatrix();
    }
  }

  /**
   * three gölge geçişinde bütün ağlara TEK derinlik malzemesi kullanır; örnekli ve düz ağ peş peşe gelince her karede
   * programını yeniden arar (~15 KB çöp + işlemci). Her ağ çeşidine kendi derinlik malzemesini veriyoruz.
   * Aynı sebeple modüller de bir malzemeyi örnekli ve düz ağ arasında PAYLAŞTIRMAMALI.
   */
  const depthMats = new Map();
  function splitDepthMaterials() {
    if (!quality.shadows) return;
    scene.traverse((o) => {
      const m = o.material;
      if (!o.castShadow || !m || o.customDepthMaterial || Array.isArray(m) || m.alphaTest > 0 || m.alphaToCoverage || m.displacementMap) return;
      const a = o.geometry.attributes;
      const key = `${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}|${!!o.isBatchedMesh}|${a.color?.itemSize === 4}|${!!a.tangent}`;
      if (!depthMats.has(key)) depthMats.set(key, new THREE.MeshDepthMaterial());
      o.customDepthMaterial = depthMats.get(key);
    });
  }

  /** Bu karede gölge yenilensin mi: kamera oynuyorsa sık, duruyorsa seyrek */
  function shadowDue() {
    const m = camera.matrixWorld.elements, e = shadowEye;
    const dx = m[12] - e[0], dy = m[13] - e[1], dz = m[14] - e[2], fx = m[8] - e[3], fy = m[9] - e[4], fz = m[10] - e[5];
    const calm = dx * dx + dy * dy + dz * dz < 0.0004 && fx * fx + fy * fy + fz * fz < 0.0002;
    if (++shadowAge < (calm ? world.calm : world.every) + relief) return false;
    e[0] = m[12]; e[1] = m[13]; e[2] = m[14]; e[3] = m[8]; e[4] = m[9]; e[5] = m[10];
    shadowAge = 0;
    return true;
  }

  // ---- Uyarlamalı çözünürlük ----
  const tuner = createTuner({
    get g() { return gLevel; }, get c() { return cLevel; }, get relief() { return relief; },
    get scale() { return scale; }, get minScale() { return prof.minScale; },
    get strong() { return !!power?.strong; },
    get bekliyor() { return !!wanted; },
    setScale(s) { scale = clamp(s, prof.minScale, 1); applyViewport(); },
    /** kart: yük ekran kartında (model ayrıntısı da iner; işlemciye faydası yoktur) */
    lighten(kart) { applyRelief(relief + 1, incelik + (kart ? 1 : 0)); },
    ease() { applyRelief(relief - 1, Math.max(0, incelik - 1)); },
    /** Uzun süre rahat: oynarken bir kademe çık (yeni çeşitler arka planda derlenir) */
    raise(dg, dc) {
      if (!power?.gezer || wanted) return false;
      const g = Math.max(Math.min(gLevel, power.enUst), gLevel - dg), c = Math.max(Math.min(cLevel, power.enUst), cLevel - dc);
      if (g === gLevel && c === cLevel) return false;
      setLevels(g, c, true);
      power.saveFpLevels(g, c);
      return true;
    },
    /** Otomatik kademe açıksa düzey iner; oyuncu kademeyi sabitlediyse yalnız çözünürlük ve hafifleme oynar */
    drop(dg, dc) {
      const hi = power && !power.auto && power.choice !== 'eco' ? -1 : 3;
      const g = Math.min(hi, gLevel + dg), c = Math.min(hi, cLevel + dc);
      if (wanted || g < gLevel || (g === gLevel && c === cLevel)) return false;
      setLevels(g, c, true);
      power?.saveFpLevels(g, c);
      return true;
    },
  });
  const gpu = createGpuTimer(gl);

  const shockOn = () => quality.tier !== 'eco' && !tuner.tight;

  let golgeV = -1;
  function draw() {
    if (sizeDirty) resize();
    if (visible) kaydir(fp.dt);
    if (golgeV !== quality.version) { golgeV = quality.version; splitDepthMaterials(); }   // kademeyle gölge vermeye başlayan ağ (zemin)
    renderer.info.reset();
    camera.updateMatrixWorld();
    if (quality.shadows && shadowDue()) { placeSun(); renderer.shadowMap.needsUpdate = true; }
    frame++;
    son.once(fpSis);
    renderer.setRenderTarget(hdr);
    renderer.render(scene, camera);
    if (son.acik) { renderer.autoClear = false; son.sonra(derinlik); renderer.autoClear = true; }

    if (prof.bloom) {
      const d = down.uniforms, u = up.uniforms;
      d.tex.value = hdr.texture; d.px.value.copy(final.uniforms.px.value); d.uvMax.value.copy(final.uniforms.uvMax.value); d.cut.value = 0.9;
      blit(down, bloomRt[0]);
      d.uvMax.value.set(1, 1); d.cut.value = 0;
      for (let i = 1; i < 3; i++) { d.tex.value = bloomRt[i - 1].texture; d.px.value.set(1 / bloomRt[i - 1].width, 1 / bloomRt[i - 1].height); blit(down, bloomRt[i]); }
      renderer.autoClear = false;
      for (let i = 2; i > 0; i--) { u.tex.value = bloomRt[i].texture; u.px.value.set(1 / bloomRt[i].width, 1 / bloomRt[i].height); blit(up, bloomRt[i - 1]); }
      renderer.autoClear = true;
    }
    const f = final.uniforms;
    f.vignette.value = post.vignette; f.saturation.value = post.saturation * (1 - 0.8 * post.fade); f.bloom.value = post.bloom / 3; f.blur.value = post.blur; f.hurt.value = post.hurt;
    f.seed.value = frame % 61;
    f.egri.value.set(post.kont, post.siyah);
    f.flash.value.x = post.flash; f.flash.value.y = fp.env.night; f.dim.value = 1 - 0.3 * post.fade;
    f.shock.value.set(shockOn() ? post.shock : 0, post.shockR, post.shockX, post.shockY);
    blit(son.acik ? finalSon : gLevel > 2 ? lite : final, null);
  }

  // ---- Isıtma: ilk girişte takılma olmasın ----
  function drawables() {
    const out = [];
    scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) out.push(o); });
    return out;
  }
  /** Örnekli / iskeletli ağ aynı malzemenin ayrı bir gölgelendirici çeşididir */
  const matKey = (o) => `${[].concat(o.material).map((m) => m.uuid)}|${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}|${o.receiveShadow}|${o.castShadow ? o.customDepthMaterial?.uuid || 1 : 0}`;
  function compileQuads(p = prof) {
    for (const [m, rt] of [[final, null], [lite, null], [down, bloomRt[0]], [up, bloomRt[0]], ...son.gecisler(!!p.son), ...(p.son ? [[finalSon, null]] : [])]) {
      if (lost || (rt && !p.bloom)) continue;
      quad.material = m;
      renderer.setRenderTarget(rt);
      renderer.compile(quad, quadCam);
    }
    renderer.setRenderTarget(null);
  }
  function compileOne(o) {
    renderer.setRenderTarget(hdr);                 // ton eşlemesiz, doğrusal çeşit derlensin
    const one = { traverse: (f) => f(o), traverseVisible() {} };
    renderer.compile(one, camera, scene);
    if (quality.shadows && o.castShadow) {         // gölge geçişinin derinlik çeşidi
      // three gölge geçişinde malzemeyi böyle kurar (getDepthMaterial: sis yok, gölge yüzü, doku); aynısı değilse ilk gölge eşzamanlı yeniden derlenir, oyun ~0,8 sn donar
      const own = o.material, sis = scene.fog, d = o.customDepthMaterial || depthMat;
      scene.fog = null;
      try {
        for (const m of [].concat(own)) {
          d.side = m.shadowSide ?? [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][m.side];
          d.map = m.map; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest;
          o.material = d; renderer.compile(one, camera, scene);
        }
      } finally { o.material = own; scene.fog = sis; }
    }
    renderer.setRenderTarget(null);
  }

  let cold = false, queue = null, since = 0;
  /**
   * Kademe yeni değişti, ısıtma daha başlamadan göze girildi: eksik gölgelendiriciler ilk çizimden önce arka planda derlenir
   * (ilk çizim onları beklerken ekran 1-2,5 sn donuyordu). Giriş hazırlığı karede bir çağırır; true: çizilebilir.
   */
  function readyToDraw(ms) {
    if (!cold || lost) return true;
    const t0 = performance.now();
    if (!queue) {
      since = t0;
      if (sizeDirty) resize();
      splitDepthMaterials();
      compileQuads();
      queue = [...new Map(drawables().map((o) => [matKey(o), o])).values()];
    }
    while (queue.length) {
      if (performance.now() - t0 > ms) return false;
      compileOne(queue.pop());
    }
    for (const p of renderer.info.programs) {
      if (p.usedTimes < 1 || t0 - since > 5000) continue;
      if (!p.isReady() || performance.now() - t0 > ms) return false;
      p.getUniforms();
    }
    queue = null; cold = false;
    return true;
  }

  let warmed = new WeakSet(), again = false;     // mevsim değişince yalnız yeni ağlar ısıtılır
  /** Bütün doku, gölgelendirici ve ağları, oyunun karesini ~5 ms'den fazla tutmayan dilimlerle ekran kartına yükler. */
  async function prewarm() {
    if (warming) { again = true; return; }           // ısıtırken kademe ya da mevsim değişti: bitince bir kez daha
    warming = true;
    power?.preparing(20000);
    if (sizeDirty) resize();
    splitDepthMaterials();
    const breathe = slicer(), objs = drawables(), mats = new Map(), texs = new Set();
    const addTex = (v) => { if (v?.isTexture && !v.isRenderTargetTexture) texs.add(v); };
    for (const o of objs) {
      mats.set(matKey(o), o);
      for (const m of [].concat(o.material)) {
        for (const k in m) addTex(m[k]);
        for (const k in m.uniforms) [].concat(m.uniforms[k].value).forEach(addTex);
      }
    }
    addTex(scene.background); addTex(scene.environment);
    for (const t of texs) {
      if (!lost && (t.image?.width || t.isDataTexture)) { if (visible) renderer.initTexture(t); else await seritle(renderer, t, () => !lost); }
      await breathe();
    }
    compileQuads();
    for (const o of mats.values()) {
      if (lost) break;
      compileOne(o);
      await breathe();
    }
    await compiled();
    for (const o of objs) {
      if (lost || !o.parent || warmed.has(o)) continue;
      warmDraw(o, objs);
      warmed.add(o);
      await breathe();
    }
    if (!lost && !visible) draw();                   // gizli tuvale bir tam kare: hedefler ve son geçiş hazır
    await gpuIdle();
    warming = false;
    prewarmed = true;
    cold = again;
    power?.preparing(0);
    if (again) { again = false; prewarm(); }
  }

  /** Derlenen gölgelendiriciler hazır olana dek oyunu tutmadan bekler; ilk kullanım bedelini (uniform sorgusu) de burada öder */
  async function compiled() {
    const breathe = slicer();
    for (const p of [...renderer.info.programs]) {
      while (!lost && p.usedTimes > 0 && !p.isReady()) await nextFrame();
      if (lost) return;
      if (p.usedTimes > 0) p.getUniforms();
      await breathe();
    }
    await gpuIdle();
  }

  /** Ekran kartı sıradaki işi (yükleme, derleme) bitirene kadar bekler; iş ilk savaş karesine kalmaz */
  async function gpuIdle() {
    if (lost) return;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    for (let i = 0; !lost && i < 200 && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await nextFrame();
    gl.deleteSync(fence);
  }

  /** Tek ağı, görünmez ya da boş havuz bile olsa, küçük bir köşeye çizer; sonra her şeyi eski haline getirir (eşzamanlı). */
  function warmDraw(o, objs) {
    const masks = objs.map((x) => x.layers.mask);
    const hidden = [];
    const g = o.geometry, cull = o.frustumCulled, count = o.count, inst = g?.instanceCount, range = g?.drawRange.count;
    for (const x of objs) x.layers.mask = 0;
    for (let p = o; p; p = p.parent) if (!p.visible) { hidden.push(p); p.visible = true; }
    o.layers.mask = camera.layers.mask;
    o.frustumCulled = false;
    if (count === 0) o.count = 1;
    if (inst === 0) g.instanceCount = 1;
    if (range === 0) g.drawRange.count = 3;
    camera.updateMatrixWorld();
    if (quality.shadows) { placeSun(); renderer.shadowMap.needsUpdate = true; }
    hdr.viewport.set(0, 0, 32, 32); hdr.scissor.set(0, 0, 32, 32);
    try {
      renderer.setRenderTarget(hdr);
      renderer.render(scene, camera);
    } finally {
      objs.forEach((x, i) => { x.layers.mask = masks[i]; });
      for (const p of hidden) p.visible = false;
      o.frustumCulled = cull;
      if (count === 0) o.count = 0;
      if (inst === 0) g.instanceCount = 0;
      if (range === 0) g.drawRange.count = 0;
      applyViewport();
      renderer.setRenderTarget(null);
    }
  }

  const markSize = () => { sizeDirty = true; };
  const ro = new ResizeObserver(markSize);
  ro.observe(hudParent);
  window.addEventListener('resize', markSize);        // tarayıcı yakınlaştırması dpr'yi değiştirir

  const onLost = () => { lost = true; gpu.reset(); stage.onContextLost?.(); };   // preventDefault'u three çağırır
  const onRestored = () => { lost = false; shadowR = 0; warmed = new WeakSet(); sizeDirty = true; gpu.reset(); son.kur(!!prof.son); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  let cpu0 = 0;
  const stage = {
    THREE, renderer, scene, root, camera, canvas, hudRoot, quality, sun, sunDir, post, uRes, stats, son,
    onContextLost: null,
    get visible() { return visible; },
    get lost() { return lost; },
    get shockOn() { return shockOn(); },
    prewarm, compiled, readyToDraw, resize,

    begin() { cpu0 = performance.now(); },

    render() {
      if (!visible || lost) return;
      const t0 = performance.now();
      gpu.begin();
      draw();
      gpu.end();
      const now = performance.now();
      if (firstFrame) { firstFrame = false; canvas.style.visibility = 'visible'; }   // önceki girişten kalan kare görünmez
      if (!document.hidden) {
        const cpu = now - (cpu0 || t0), dt = stats.frame(now, cpu, now - t0, gpu.ms);
        if (dt > 0) tuner.sample(dt, cpu, gpu);
      }
      cpu0 = 0;
    },

    show() {
      if (visible) return;
      visible = true; firstFrame = true;
      Object.assign(quality, varis);
      hudRoot.style.visibility = 'visible';
      splitDepthMaterials();
      stats.resume(); tuner.reset(); gpu.drop(); shadowAge = 99;   // ilk karede gölge taze olsun
    },

    /** Eşzamanlı ve ucuz: tuval yıkılmaz, yalnız görünmez olur; render() bundan sonra hiçbir şey çizmez. */
    hide() {
      if (visible && tuner.roomy && power?.auto) {               // bu giriş baştan sona rahattı: sonraki giriş bir kademe yukarıdan
        const g = Math.max(power.tierLevels[0], gLevel - 1), c = Math.max(power.tierLevels[1], cLevel - 1);
        if (g < gLevel || c < cLevel) { power.saveFpLevels(g, c); setTimeout(() => { if (!visible && !lost) setLevels(g, c); }, 1500); }
      }
      visible = false; queue = null;
      canvas.style.visibility = hudRoot.style.visibility = 'hidden';
      canvas.style.opacity = '';
      post.blur = post.hurt = post.flash = post.fade = post.shock = post.shockR = 0;
      post.shockX = post.shockY = 0.5;
    },

    dispose() {
      stage.hide();
      lost = true;
      clearTimeout(warmTimer);
      offTier?.();
      ro.disconnect();
      window.removeEventListener('resize', markSize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      hdr.dispose(); bloomRt.forEach((rt) => rt.dispose());
      son.dispose(); derinlik.dispose(); finalSon.dispose();
      sun.dispose(); tri.dispose(); down.dispose(); up.dispose(); final.dispose(); lite.dispose(); black.dispose(); depthMat.dispose(); depthMats.forEach((m) => m.dispose());
      renderer.dispose();
      if (!gl.isContextLost()) renderer.forceContextLoss();   // tarayıcının bağlam sınırına takılmayalım
      stats.dispose();
      canvas.remove(); hudRoot.remove();
    },
  };

  power?.preparing(20000);                                     // modüller kuruluyor: kuşbakışının işlemci yükü ölçüsüz sayılsın
  // Düzeyler güç yöneticisinden gelir (perf.js). Oynarken otomatik kademeye yalnız buradaki ayarlayıcı karar verir;
  // oyuncunun elle seçimi hemen uygulanır.
  let first = true;
  const offTier = power?.onTierChange(() => {
    if (visible && power.auto) return;
    const [g, c] = power.fpLevels();
    if (first) applyLevels(g, c); else setLevels(g, c);
    first = false;
  });
  if (!power) { const i = TIERS.indexOf(getSavedProfile()); applyLevels(i, i); }
  stage.setTier = (tier) => { const i = Math.max(0, TIERS.indexOf(tier)); applyLevels(i, i); };
  return stage;
}

/**
 * Uyarlamalı kalite. Pencere pencere ölçer, darboğazı ayırır:
 *  * Ekran kartı ağırsa çözünürlük iner; en altta da yetmiyorsa kademe (gölge, kenar yumuşatma, parlama). Yük bütçenin katlarıysa
 *    adım adım inmeden kademe düşer.
 *  * İşlemci ağırsa önce hafifleme (çimen, uzaklık, birlik ayrıntısı), sonra kademe.
 *  * Uzun süre rahat geçerse önce hafifleme geri alınır, sonra bir kademe çıkılır (önce işlemci). Çıkış tutmazsa hemen geri inilir ve
 *    sonraki deneme dört kat geç yapılır.
 *  * Küçültmenin işe yarayıp yaramadığı denetlenir: süre kısalmadıysa yük pikselde değildir (üçgen sayısı, başka program), eski
 *    çözünürlüğe dönülür ve hafifletilir. Ekran kartı süresi ölçülemiyorsa 3 adım beklenir: dikey eşitlemede tek adım çoğu
 *    zaman bir sonraki yenilemeye yetişmez.
 * Tek uzun kare (derleme, çöp toplama, sekme) sayılmaz; art arda uzun kareler sayılır. Büyütme yavaş ve isteksizdir.
 */
function createTuner(o) {
  let n = 0, sum = 0, miss = 0, cpuSum = 0, long = 0;
  let over = 0, under = 0, floor = 0, busy = 0;        // üst üste: ağır, rahat, en altta ağır, işlemcisi ağır pencere
  let refresh = 1000, clock = 0, holdUntil = 0, wait = 10000;
  let from = 0, fromCost = 0, steps = 0, grew = false;  // süren küçültme denemesi
  let fill = true;                                     // çözünürlük işe yarıyor mu
  let calm = 0, rough = 0;                             // girişten beri rahat ve zor geçen süre
  let tight = false;                                   // ekran kartı bütçeyi aşıyor: hava bükülmesi çizilmez
  let rahat = 0, gerek = 25000, cikis = null, sonCikis = -1e9;    // aralıksız rahat süre, çıkış için gereken; izlenen çıkış
  const dus = (dg, dc) => {
    if (!o.drop(dg, dc)) return false;
    if (clock - sonCikis < 180000) gerek = Math.min(1800000, gerek * 2);     // çıkılan kademe savaşta tutmadı
    return true;
  };
  const change = (s) => { over = under = 0; o.setScale(s); };
  const clear = () => { n = sum = miss = cpuSum = 0; };
  return {
    /** Giriş boyunca en üst çözünürlükte, hafifletmeden ve bol payla oynandı mı */
    get roomy() { return calm > gerek && rough === 0 && o.scale > 0.99 && o.relief === 0; },
    get tight() { return tight; },
    /** Kademe değişti: süren hesabı bırak */
    settle() { clear(); long = over = under = floor = busy = from = rahat = 0; grew = false; fill = true; rough++; },
    reset() { this.settle(); calm = rough = 0; tight = false; cikis = null; },
    sample(dt, cpu, gpu) {
      if (dt > 250) { if (++long < 2) return; } else long = 0;
      // En alt kademede hedef 30 kare: 60 için görüntüyü daha da ezmek oyunu okunmaz yapar
      const base = o.g > 2 || o.c > 2 ? 30 : 16.7, budget = base > 20 ? base : clamp(refresh, 8.3, base);
      n++; sum += Math.min(dt, 1000); cpuSum += cpu;
      if (dt > budget * 1.4) miss++;
      if (sum < 700 || n < (sum < 1500 ? 12 : 3)) return;
      const span = sum, avg = sum / n, missed = miss / n, cpuAvg = cpuSum / n, ms = gpu.take(), s = o.scale, atFloor = s <= o.minScale + 0.01;
      clock += span; clear();
      refresh = Math.min(refresh, avg);                      // görülen en hızlı pencere = ekranın yenileme süresi

      const known = ms > 0, load = ms / budget, heavy = ms / base;
      const cpuBound = missed > 0.3 && cpuAvg > avg * 0.45 && (!known || cpuAvg > ms);
      const slow = known ? load > 0.9 : missed > 0.25 && !cpuBound;
      tight = slow || (tight && (known ? load > 0.75 : missed > 0.1));   // sınırda açılıp kapanmasın
      const next = (s + STEP) / s;
      const idle = !cpuBound && (known ? load * next * next < 0.62 : missed < 0.04);
      over = !slow ? 0 : over + (load > 1.3 || avg > budget * 1.6 ? 2 : 1);   // ağır yükte beklemeden iner
      under = idle ? under + 1 : 0;
      busy = cpuBound ? busy + 1 : 0;
      if (under > 1) grew = false;                           // büyütülen çözünürlük tutuyor
      const iyi = missed < 0.06 && cpuAvg < 7 && (!known || ms < 7);
      if (iyi) { calm += span; rahat += span; } else if (slow || cpuBound) { rough++; rahat = 0; }

      if (o.bekliyor) { if (cikis) cikis.an = clock; }                // yeni kademe daha derleniyor
      else if (cikis && clock - cikis.an > 40000) cikis = null;       // tuttu
      else if (cikis && (busy > 1 || over > 1)) {                     // tutmadı: geri in, bir daha uzun süre deneme
        const e = cikis;
        cikis = null; rahat = 0; gerek = Math.min(1800000, gerek * 4);
        if (e.dg || e.dc ? o.drop(e.dg, e.dc) : o.relief < RELIEF.max && (o.lighten(over > 1), true)) return;
      } else if (iyi && o.relief > 0 && rahat > gerek * 0.4) { rahat = 0; cikis = { an: clock, dg: 0, dc: 0 }; o.ease(); return; }
      else if (iyi && o.relief === 0 && s > 0.99 && rahat > gerek && avg < Math.max(22, refresh * 1.15)) {
        const hedef = clamp(refresh, 8.3, 16.7) * 0.8;               // üst kademenin yükü de rahat sığmalı
        const dc = o.c > 0 && cpuAvg * 1.35 < hedef && (!known || ms * 1.4 < hedef) ? 1 : 0, dg = !dc && o.g > 0 && (known ? ms * 1.8 < hedef : missed < 0.02) ? 1 : 0;
        if ((dc || dg) && o.raise(dg, dc)) { rahat = 0; cikis = { an: clock, dg, dc }; sonCikis = clock; return; }
      }

      // Yük bütçenin katları: çözünürlükle kapanmaz. Güçlü kartta bu başka bir programın işidir, kademeye dokunma
      if (known && heavy > 2 && over >= 2 && !o.strong && dus(heavy > 9 ? 3 : heavy > 4 ? 2 : 1, 0)) return;
      if (busy >= (o.strong ? 6 : 2)) {
        busy = 0;
        if (o.relief < RELIEF.max && avg < 40) o.lighten(false); else if (!dus(0, 1) && o.relief < RELIEF.max) o.lighten(false);
        return;
      }
      const cost = known ? ms : avg, cut = from ? 1 - (s / from) ** 2 : 0;      // cut: denemede atılan piksel payı
      if (from && (!slow || cost < fromCost * (known ? 1 - cut * 0.35 : 0.94))) from = 0;          // küçültme işe yaradı
      else if (from && (steps >= (known ? 2 : 3) || atFloor)) {                                      // yaramadı
        holdUntil = clock + (wait = Math.min(120000, wait * 2)); change(o.g > 2 ? Math.min(from, 0.8) : from); from = 0; fill = !known;
        if (o.relief < RELIEF.max) o.lighten(true);
        return;
      }
      if (!known && grew && over) { holdUntil = clock + (wait = Math.min(120000, wait * 2)); grew = false; change(s - STEP); return; }   // büyütme tutmadı
      if (!known && clock < holdUntil) return;
      floor = over && (atFloor || !fill) && (!known || ms > base * 0.9) ? floor + 1 : 0;
      if (floor >= (o.strong ? 8 : 2)) { floor = 0; if (dus(1, 0)) return; if (o.relief < RELIEF.max) o.lighten(true); return; }
      if (over >= (o.strong ? 4 : 2) && !atFloor && fill) {
        if (!from) { from = s; fromCost = cost; steps = 0; }
        steps++; grew = false;
        change(known && load > 1.3 ? Math.min(s - STEP, s * Math.sqrt(0.85 / load)) : s - STEP);
      } else if (under >= 4 && s < 0.99) { grew = true; change(s + STEP); }
    },
  };
}

/** EXT_disjoint_timer_query ile kare başına GPU süresi (ms, yumuşatılmış). Destek yoksa ms hep 0. */
function createGpuTimer(gl) {
  const N = 6;
  let ext = null, q = [], busy = new Uint8Array(N), head = 0, tail = 0, open = false;
  let sum = 0, cnt = 0, peak = 0;
  const t = {
    ms: 0,
    /** Son çağrıdan beri ortalama (en uzun tek kare hariç); ölçülemediyse 0 */
    take() {
      const v = cnt > 3 ? (sum - peak) / (cnt - 1) : cnt ? sum / cnt : 0;
      sum = cnt = peak = 0;
      return v;
    },
    /** Bekleyen ölçümler eski ayara ait: sonuçlarını sayma */
    drop() { for (let i = 0; i < N; i++) if (busy[i]) busy[i] = 2; sum = cnt = peak = t.ms = 0; },
    reset() { ext = gl.isContextLost() ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2'); q = []; busy.fill(0); head = tail = 0; open = false; t.ms = 0; },
    begin() {
      if (!ext) return;
      while (busy[tail] && gl.getQueryParameter(q[tail], gl.QUERY_RESULT_AVAILABLE)) {
        const v = gl.getQueryParameter(q[tail], gl.QUERY_RESULT) / 1e6, ok = busy[tail] === 1 && !gl.getParameter(ext.GPU_DISJOINT_EXT);
        if (ok) { sum += v; cnt++; if (v > peak) peak = v; }
        // Tek tük sıçrama (başka programın araya girmesi) ortalamayı kaldırmasın
        if (ok) t.ms = t.ms ? t.ms + (Math.min(v, t.ms * 1.5 + 0.5) - t.ms) * 0.15 : v;
        busy[tail] = 0; tail = (tail + 1) % N;
      }
      if (busy[head]) return;                                 // hepsi beklemede: bu kareyi ölçme
      if (!q[head]) q[head] = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q[head]);
      open = true;
    },
    end() {
      if (!open) return;
      open = false;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      busy[head] = 1; head = (head + 1) % N;
    },
  };
  t.reset();
  return t;
}

/** Kare ölçer. window.__fpStats hep vardır; ?fpstat=1 küçük bir gösterge de açar. */
function createStats(parent, renderer) {
  const times = new Float32Array(RING), cpus = new Float32Array(RING), sorted = new Float32Array(RING);
  let head = 0, len = 0, last = 0, shownAt = 0, sinceReset = 0, el = null;
  const pick = (src, a, b, c) => {
    for (let i = 0; i < len; i++) sorted[i] = src[i];
    for (let i = len; i < RING; i++) sorted[i] = Infinity;
    sorted.sort();
    stats[a] = sorted[(len * 0.5) | 0]; stats[b] = sorted[(len * 0.95) | 0];
    if (c) stats[c] = sorted[Math.min(len - 1, (len * 0.99) | 0)];
  };
  if (new URLSearchParams(location.search).get('fpstat') === '1') {
    el = document.createElement('pre');
    el.id = 'fpStat';
    el.style.cssText = 'position:absolute;left:8px;top:8px;z-index:9999;margin:0;padding:6px 9px;pointer-events:none;font:11px/1.45 ui-monospace,Consolas,monospace;color:#d8f5c8;background:rgba(8,12,16,.72);border-radius:4px';
    parent.append(el);
  }
  const stats = {
    frames: 0, fps: 0, p50: 0, p95: 0, p99: 0, max: 0,   // kare aralığı, ms (max: reset'ten beri)
    cpu50: 0, cpu95: 0, cpuRender: 0,                    // döngü süresi (begin -> render sonu) ve yalnız render, ms
    gpu: 0, calls: 0, tris: 0, geometries: 0, textures: 0, programs: 0, heapMB: 0, scale: 1, w: 0, h: 0,
    reset() { head = len = last = sinceReset = 0; stats.frames = stats.max = 0; },
    resume() { last = 0; },

    /** Önceki kareden bu yana geçen süreyi (ms) döner */
    frame(now, cpu, cpuRender, gpuMs) {
      const dt = last ? now - last : 0;
      last = now;
      const r = renderer.info.render;
      stats.calls = r.calls; stats.tris = r.triangles; stats.gpu = gpuMs; stats.cpuRender = cpuRender;
      stats.frames++;
      if (dt === 0) return 0;
      if (dt > 1000) return dt;                          // arka plan molası: istatistiğe girmez
      times[head] = dt; cpus[head] = cpu;
      head = (head + 1) % RING; if (len < RING) len++;
      if (dt > stats.max) stats.max = dt;
      if (now - shownAt > 500 && len > 5) {
        shownAt = now;
        pick(times, 'p50', 'p95', 'p99'); pick(cpus, 'cpu50', 'cpu95');
        stats.fps = Math.round(1000 / stats.p50);
        const mem = renderer.info.memory;
        stats.geometries = mem.geometries; stats.textures = mem.textures; stats.programs = renderer.info.programs.length;
        stats.heapMB = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
        if (el) el.textContent = `kare  p50 ${stats.p50.toFixed(1)}  p95 ${stats.p95.toFixed(1)}  p99 ${stats.p99.toFixed(1)}  max ${stats.max.toFixed(0)} ms (${stats.fps})\n`
          + `cpu   ${stats.cpu50.toFixed(2)} / p95 ${stats.cpu95.toFixed(2)}   gpu ${gpuMs.toFixed(2)} ms\n`
          + `çizim ${stats.calls}   üçgen ${(stats.tris / 1000).toFixed(0)}k   ${stats.w}×${stats.h} (${Math.round(stats.scale * 100)}%)\n`
          + `bellek ${stats.heapMB.toFixed(0)} MB   ağ ${stats.geometries}   doku ${stats.textures}   program ${stats.programs}`;
      }
      return dt;
    },
    dispose() { el?.remove(); if (window.__fpStats === stats) delete window.__fpStats; },
  };
  window.__fpStats = stats;
  return stats;
}
