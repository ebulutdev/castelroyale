// Komutan gözü: WebGL2 sahnesi, kalite profili, uyarlamalı çözünürlük, gölge güneşi, son işlem ve kare ölçer.
//
// Çizim yolu her profilde aynıdır: sahne -> HDR hedef (doğrusal renk) -> tek tam ekran geçişi (ACES + sRGB) -> tuval.
//  * Çözünürlük değişince tuval ya da doku yeniden KURULMAZ; HDR hedefin yalnız bir köşesine çizilir (takılma olmaz).
//  * Ton eşleme son geçiştedir: malzemede toneMapped / colorspace ile uğraşma, doğrusal renk yaz. 1'den parlak değer bloom'a girer.
//  * gl_PointSize ya da gl_FragCoord kullanan gölgelendirici: uniforms.uRes = stage.uRes (gerçek çizim boyutu, piksel).
//  * Güneş: stage.sun (tek gölge veren ışık). sky.js yalnız stage.sunDir (güneşe doğru birim yön), sun.color, sun.intensity yazar.
//  * Kalite: stage.quality hep aynı nesnedir; değişince quality.version artar.
//  * Son işlem ayarı: stage.post = { vignette, saturation, bloom, blur (0..1 hız bulanıklığı), hurt (0..1 kızıl kenar) }.
import * as THREE from '../../vendor/three.module.js';
import { store } from '../store.js';
import { getSavedProfile } from '../perf.js';
import { hypot, clamp } from './mathpool.js';
import { nextFrame, slicer } from './jobs.js';

const PROFILES = {
  // px: çizilecek en çok piksel; every: gölge kaç karede bir yenilenir (calm: kamera dururken); radius: gölge kutusunun yarı eni (m)
  // unitFarDist: birlikler bu mesafeden sonra sade ağla; shadowDist: gerçek gölge veren birliklerin sınırı (sonrası yer dairesi)
  high:     { px: 3.7e6, samples: 4, bloom: true,  shadowSize: 2048, radius: 30, every: 1, calm: 2, minScale: 0.6,  grass: 1,    drawDist: 170, unitHiDist: 20, unitFarDist: 42, shadowDist: 27 },
  balanced: { px: 2.1e6, samples: 2, bloom: false, shadowSize: 1024, radius: 22, every: 2, calm: 3, minScale: 0.55, grass: 0.55, drawDist: 120, unitHiDist: 12, unitFarDist: 28, shadowDist: 19 },
  eco:      { px: 1.0e6, samples: 0, bloom: false, shadowSize: 0,    radius: 0,  every: 1, calm: 1, minScale: 0.5,  grass: 0.2,  drawDist: 80,  unitHiDist: 7,  unitFarDist: 15, shadowDist: 0 },
};
// Çözünürlük en alta indiği halde yetişemeyen makinede kademe içi hafifleme (en çok 3 adım): gölgelendirici çeşidi değişmez, takılma olmaz
const RELIEF = { max: 3, grass: 0.55, dist: 0.85, units: 0.8 };
const STEP = 0.08;             // uyarlamalı çözünürlüğün tek adımı
const WINDOW_MS = 700;         // karar penceresi
const RING = 512;

// Gölge kutusunun kenarı sert bir çizgi gibi kesilmesin: son %15'te yumuşakça söner (yalnız ilk = PCF getShadow)
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  'return mix( 1.0, shadow, shadowIntensity );',
  'vec2 fpEdge = abs( shadowCoord.xy * 2.0 - 1.0 );\n\t\t\tshadow = mix( shadow, 1.0, smoothstep( 0.85, 1.0, max( fpEdge.x, fpEdge.y ) ) );\n\t\t\treturn mix( 1.0, shadow, shadowIntensity );');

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
uniform sampler2D tex, bloomTex; uniform vec2 px, uvMax; varying vec2 vUv;
uniform float vignette, saturation, bloom, blur, hurt, sharpen, aspect, seed;
vec3 s(vec2 uv) { return texture2D(tex, clamp(uv, px * 0.5, uvMax - px * 0.5)).rgb; }
void main() {
  vec2 uv = vUv * uvMax;
  vec3 c = s(uv);
  // Kenar keskinliği; sonuç komşuların aralığını aşmaz (hale oluşmaz)
  vec3 n = s(uv + vec2(0.0, px.y)), e = s(uv + vec2(px.x, 0.0)), w = s(uv - vec2(px.x, 0.0)), d = s(uv - vec2(0.0, px.y));
  vec3 lo = min(c, min(min(n, d), min(e, w))), hi = max(c, max(max(n, d), max(e, w)));
  c = clamp(c + (c - (n + e + w + d) * 0.25) * sharpen, lo, hi);
  if (blur > 0.001) {                       // dalışta merkezden dışa hız bulanıklığı
    vec2 dir = (vec2(0.5) - vUv) * uvMax * blur * 0.16;
    for (int i = 1; i < 9; i++) c += s(uv + dir * (float(i) - 0.5 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) / 8.0);
    c /= 9.0;
  }
  #ifdef BLOOM
    c += texture2D(bloomTex, vUv).rgb * bloom;
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  c = gl_FragColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0.0), mix(vec3(l), c, saturation));
  c *= mix(vec3(0.965, 0.99, 1.05), vec3(1.025, 1.0, 0.965), smoothstep(0.0, 0.55, l));   // gölge serin, ışık ılık
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, aspect, 0.35), 1.0);
  float r = dot(q, q);
  c *= 1.0 - vignette * smoothstep(0.12, 0.62, r);
  c = mix(c, vec3(0.17, 0.006, 0.004), hurt * smoothstep(0.08, 0.5, r) * 0.8);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;   // gökte bant izi olmasın
}`;

/**
 * { THREE, renderer, scene, root, camera, canvas, hudRoot, quality, sun, sunDir, post, uRes, stats,
 *   prewarm(), compiled(), begin(), render(), resize(), show(), hide(), dispose(), onContextLost }
 * begin(): isteğe bağlı; kare döngüsünün başında çağrılırsa stats.cpu bütün modüllerin süresini ölçer.
 */
export function createStage({ hudParent }) {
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

  const quality = { tier: '', pixelRatio: 1, shadows: true, shadowSize: 0, grass: 1, drawDist: 0, unitHiDist: 0, unitFarDist: 0, shadowDist: 0, version: 0 };
  const post = { vignette: 0.34, saturation: 1.08, bloom: 0.55, blur: 0, hurt: 0 };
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
  });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri, final);
  quad.frustumCulled = false;
  const quadCam = new THREE.Camera();
  const depthMat = new THREE.MeshDepthMaterial();
  const blit = (material, rt) => { quad.material = material; renderer.setRenderTarget(rt); renderer.render(quad, quadCam); };

  let prof = PROFILES.high;
  let visible = false, firstFrame = false, lost = false, sizeDirty = true, warming = false;
  let relief = 0, shadowAge = 0;                // hafifleme adımı; son gölgeden beri geçen kare
  const shadowEye = new Float32Array(6);        // son gölgenin çizildiği kamera: konum + bakış
  let scale = 1, w = 1, h = 1, frame = 0;        // scale: uyarlamalı oran; w, h: gerçek çizim boyutu

  function applyViewport() {
    w = Math.max(2, Math.round(hdr.width * scale));
    h = Math.max(2, Math.round(hdr.height * scale));
    hdr.viewport.set(0, 0, w, h);
    hdr.scissor.set(0, 0, w, h);
    uRes.value.set(w, h);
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
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) renderer.setSize(W, H, false);
    const k = Math.min(1, Math.sqrt(prof.px / (W * H)));
    const rw = Math.max(4, Math.round(W * k)), rh = Math.max(4, Math.round(H * k));
    if (hdr.samples !== prof.samples) { hdr.dispose(); hdr.samples = prof.samples; }
    hdr.setSize(rw, rh);
    bloomRt.forEach((rt, i) => rt.setSize(prof.bloom ? Math.max(1, rw >> (i + 2)) : 1, prof.bloom ? Math.max(1, rh >> (i + 2)) : 1));
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    final.uniforms.aspect.value = cw / ch;
    applyViewport();
  }

  /** Mesafe, çimen ve birlik ayrıntısı: kademenin değerleri × hafifleme */
  function applyRelief(n) {
    relief = n;
    const d = RELIEF.dist ** n, u = RELIEF.units ** n;
    quality.grass = prof.grass * RELIEF.grass ** n; quality.drawDist = prof.drawDist * d;
    quality.unitHiDist = prof.unitHiDist * u; quality.unitFarDist = prof.unitFarDist * u; quality.shadowDist = prof.shadowDist * d;
    quality.version++;
  }

  function applyTier(tier) {
    prof = PROFILES[tier] || PROFILES.high;
    quality.tier = tier;
    quality.shadows = prof.shadowSize > 0;
    quality.shadowSize = prof.shadowSize;
    applyRelief(0);
    renderer.shadowMap.enabled = quality.shadows;
    sun.castShadow = quality.shadows;
    if (quality.shadows) sun.shadow.mapSize.set(prof.shadowSize, prof.shadowSize);
    if (!!final.defines.BLOOM !== prof.bloom) {
      if (prof.bloom) final.defines.BLOOM = 1; else delete final.defines.BLOOM;
      final.needsUpdate = true;
    }
    warmed = new WeakSet();
    scale = 1;
    tuner.reset();
    sizeDirty = true;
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
    if (++shadowAge < (calm ? prof.calm : prof.every) + relief) return false;
    e[0] = m[12]; e[1] = m[13]; e[2] = m[14]; e[3] = m[8]; e[4] = m[9]; e[5] = m[10];
    shadowAge = 0;
    return true;
  }

  // ---- Uyarlamalı çözünürlük ----
  const tuner = createTuner(() => prof.minScale, () => scale, (s) => { scale = s; applyViewport(); }, () => { if (relief < RELIEF.max) applyRelief(relief + 1); });
  const gpu = createGpuTimer(gl);

  function draw() {
    if (sizeDirty) resize();
    renderer.info.reset();
    camera.updateMatrixWorld();
    if (quality.shadows && shadowDue()) { placeSun(); renderer.shadowMap.needsUpdate = true; }
    frame++;
    renderer.setRenderTarget(hdr);
    renderer.render(scene, camera);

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
    f.vignette.value = post.vignette; f.saturation.value = post.saturation; f.bloom.value = post.bloom / 3; f.blur.value = post.blur; f.hurt.value = post.hurt;
    f.seed.value = frame % 61;
    blit(final, null);
  }

  // ---- Isıtma: ilk girişte takılma olmasın ----
  let warmed = new WeakSet();     // mevsim değişince yalnız yeni ağlar ısıtılır
  /** Bütün doku, gölgelendirici ve ağları, oyunun karesini ~5 ms'den fazla tutmayan dilimlerle ekran kartına yükler. */
  async function prewarm() {
    if (warming) return;
    warming = true;
    if (sizeDirty) resize();
    splitDepthMaterials();
    const breathe = slicer(), objs = [], mats = new Map(), texs = new Set();
    const addTex = (v) => { if (v?.isTexture && !v.isRenderTargetTexture) texs.add(v); };
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      objs.push(o);
      for (const m of [].concat(o.material)) {
        // Örnekli / iskeletli ağ aynı malzemenin ayrı bir gölgelendirici çeşididir
        mats.set(`${m.uuid}|${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}|${o.receiveShadow}`, o);
        for (const k in m) addTex(m[k]);
        for (const k in m.uniforms) [].concat(m.uniforms[k].value).forEach(addTex);
      }
    });
    addTex(scene.background); addTex(scene.environment);
    for (const t of texs) {
      if (!lost && (t.image?.width || t.isDataTexture)) renderer.initTexture(t);
      await breathe();
    }
    for (const [m, rt] of [[final, null], [down, bloomRt[0]], [up, bloomRt[0]]]) {
      if (lost || (rt && !prof.bloom)) continue;
      quad.material = m;
      renderer.setRenderTarget(rt);
      renderer.compile(quad, quadCam);
    }
    for (const o of mats.values()) {
      if (lost) break;
      renderer.setRenderTarget(hdr);                 // ton eşlemesiz, doğrusal çeşit derlensin
      const one = { traverse: (f) => f(o), traverseVisible() {} };
      renderer.compile(one, camera, scene);
      if (quality.shadows && o.castShadow) {         // gölge geçişinin derinlik çeşidi
        const own = o.material;
        o.material = o.customDepthMaterial || depthMat;
        renderer.compile(one, camera, scene);
        o.material = own;
      }
      renderer.setRenderTarget(null);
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
  const onRestored = () => { lost = false; shadowR = 0; warmed = new WeakSet(); sizeDirty = true; gpu.reset(); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  let cpu0 = 0;
  const stage = {
    THREE, renderer, scene, root, camera, canvas, hudRoot, quality, sun, sunDir, post, uRes, stats,
    onContextLost: null,
    get visible() { return visible; },
    get lost() { return lost; },
    prewarm, compiled, resize,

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
        const dt = stats.frame(now, now - (cpu0 || t0), now - t0, gpu.ms);
        if (dt > 0) tuner.sample(now, dt, gpu.ms);
      }
      cpu0 = 0;
    },

    show() {
      if (visible) return;
      visible = true; firstFrame = true;
      hudRoot.style.visibility = 'visible';
      splitDepthMaterials();
      stats.resume(); tuner.reset(); shadowAge = 99;            // ilk karede gölge taze olsun
    },

    /** Eşzamanlı ve ucuz: tuval yıkılmaz, yalnız görünmez olur; render() bundan sonra hiçbir şey çizmez. */
    hide() {
      visible = false;
      canvas.style.visibility = hudRoot.style.visibility = 'hidden';
      canvas.style.opacity = '';
      post.blur = post.hurt = 0;
    },

    dispose() {
      stage.hide();
      lost = true;
      offTier?.();
      ro.disconnect();
      window.removeEventListener('resize', markSize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      hdr.dispose(); bloomRt.forEach((rt) => rt.dispose());
      sun.dispose(); tri.dispose(); down.dispose(); up.dispose(); final.dispose(); depthMat.dispose(); depthMats.forEach((m) => m.dispose());
      renderer.dispose();
      if (!gl.isContextLost()) renderer.forceContextLoss();   // tarayıcının bağlam sınırına takılmayalım
      stats.dispose();
      canvas.remove(); hudRoot.remove();
    },
  };

  // Kalite, 2B oyunun güç yöneticisiyle aynı profili izler
  const power = store.scene?.power;
  const offTier = power?.onTierChange((c) => { if (c.tier !== quality.tier) applyTier(c.tier); });
  if (!power) applyTier(getSavedProfile());
  stage.setTier = applyTier;
  return stage;
}

/**
 * Çözünürlük ayarı. GPU süresi ölçülebiliyorsa ona bakar. Ölçülemiyorsa kaçan karelere bakar ve küçültmenin işe yarayıp
 * yaramadığını dener: 3 adımda kare süresi kısalmadıysa darboğaz ekran kartı değildir, eski çözünürlüğe döner ve bekler
 * (dikey eşitlemede tek adım çoğu zaman bir sonraki yenilemeye yetişmez, o yüzden 3). Büyütme hep yavaş ve isteksizdir.
 * Çözünürlük tek başına yetmiyorsa (en altta hâlâ ağır ya da darboğaz işlemcide) lighten() bir adım daha hafifletir.
 */
function createTuner(minScale, get, set, lighten) {
  let t0 = 0, n = 0, sum = 0, miss = 0, gpuSum = 0, over = 0, under = 0;
  let refresh = 1000, holdUntil = 0, wait = 10000;
  let from = 0, fromAvg = 0, steps = 0;      // süren küçültme denemesi: başlangıç ölçeği, kare süresi, adım
  let grew = false, floor = 0;               // floor: en alt çözünürlükte üst üste ağır pencere
  const change = (s) => { over = under = 0; set(clamp(s, minScale(), 1)); };
  return {
    reset() { t0 = n = sum = miss = gpuSum = over = under = from = floor = 0; grew = false; },
    sample(now, dt, gpuMs) {
      if (dt > 250) { this.reset(); return; }
      if (!t0) t0 = now;
      const budget = clamp(refresh, 8.3, 16.7);             // hedef: ekran hızı, en çok 120 en az 60 kare/sn
      n++; sum += dt; gpuSum += gpuMs;
      if (dt > budget * 1.4) miss++;
      if (now - t0 < WINDOW_MS || n < 12) return;
      const avg = sum / n, load = gpuSum / n / budget, missed = miss / n, s = get();
      t0 = now; n = sum = miss = gpuSum = 0;
      refresh = Math.min(refresh, avg);                      // görülen en hızlı pencere = ekranın yenileme süresi

      const known = load > 0;
      const slow = known ? load > 0.9 : missed > 0.25;
      const next = (s + STEP) / s;
      const idle = known ? load * next * next < 0.62 : missed < 0.04;
      over = !slow ? 0 : over + (load > 1.3 || avg > budget * 1.6 ? 2 : 1);   // ağır yükte beklemeden iner
      under = idle ? under + 1 : 0;
      if (under > 1) grew = false;                           // büyütülen çözünürlük tutuyor

      if (!known) {
        if (from && (!slow || avg < fromAvg * 0.94)) from = 0;                // küçültme işe yaradı
        else if (from && (steps >= 3 || s <= minScale() + 0.01)) {                   // yaramadı: darboğaz işlemci
          holdUntil = now + (wait = Math.min(120000, wait * 2)); change(from); from = 0; lighten(); return;
        }
        if (grew && over) { holdUntil = now + (wait = Math.min(120000, wait * 2)); grew = false; change(s - STEP); return; }   // büyütme tutmadı
        if (now < holdUntil) return;
      }
      floor = over && s <= minScale() + 0.01 ? floor + 1 : 0;
      if (floor >= 3) { floor = 0; lighten(); }
      if (over >= 2 && s > minScale() + 0.01) {
        if (!from) { from = s; fromAvg = avg; steps = 0; }
        steps++; grew = false; change(s - STEP);
      } else if (under >= 4 && s < 0.99) { grew = true; change(s + STEP); }
    },
  };
}

/** EXT_disjoint_timer_query ile kare başına GPU süresi (ms, yumuşatılmış). Destek yoksa ms hep 0. */
function createGpuTimer(gl) {
  const N = 6;
  let ext = null, q = [], busy = new Uint8Array(N), head = 0, tail = 0, open = false;
  const t = {
    ms: 0,
    reset() { ext = gl.isContextLost() ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2'); q = []; busy.fill(0); head = tail = 0; open = false; t.ms = 0; },
    begin() {
      if (!ext) return;
      while (busy[tail] && gl.getQueryParameter(q[tail], gl.QUERY_RESULT_AVAILABLE)) {
        const v = gl.getQueryParameter(q[tail], gl.QUERY_RESULT) / 1e6;
        // Tek tük sıçrama (başka programın araya girmesi) ortalamayı kaldırmasın
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) t.ms = t.ms ? t.ms + (Math.min(v, t.ms * 1.5 + 0.5) - t.ms) * 0.15 : v;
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
      if (dt === 0 || dt > 1000) return 0;               // ilk kare ya da arka plan molası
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
