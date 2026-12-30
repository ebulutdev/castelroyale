// Komutan gözü: son görüntünün katmanları. renderer.js kurar ve sırayla çağırır; yalnız en yüksek ekran kartı kademesinde çalışır.
//
//  1. Uzak gölge: yakın gölge kutusunun dışında 60 m'ye kadar ikinci, seyrek yenilenen harita. Sahneye ikinci bir ışık EKLENMEZ
//     (ışık sayısı değişse bütün malzemeler yeniden derlenirdi): harita three'nin gölge çizicisine ayrıca çizdirilir, bütün sisli
//     malzemeler onu ortak uniform'dan okur. fpFog[2].z: gücü; 0 iken okunmaz, bu yüzden kademe değişince derleme yoktur.
//  2. Temas gölgesi (GTAO, yarım çözünürlük): zırh kıvrımı, ot dibi, taş derzi. Göz ellerinin kendi derinlik ölçeği çözülür.
//  3. Hava ışığı (çeyrek çözünürlük): sisin içinde güneş ve ay huzmesi (uzak gölge haritasıyla), ateşlerin çevresinde sıcak pus.
// Nokta ışıklar: menzili dışındaki piksel hesaplanmaz; sekiz ateş, üç ateşin bugünkü bedeline yakındır.
import * as THREE from '../../vendor/three.module.js';
import { hypot } from './mathpool.js';

const N = 2048, R = 64, ATES = 8;                     // uzak harita boyu (teksel) ve yarı eni (m); ateş ışığı sayısı
const uzakM = new Float32Array(16);
export const sis = new Float32Array(16);              // ortak sis dizisi (fpFog): sky.js yazar, [10] buradan
const bos = () => new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
const harita = bos();
harita.name = 'uzakGolge'; harita.format = THREE.DepthFormat; harita.compareFunction = THREE.LessEqualCompare;
harita.minFilter = harita.magFilter = THREE.LinearFilter;
harita.clone = function () { return this; };          // three malzeme başına uniform kopyalar: hepsi tek haritayı göstersin

const OKU = /* glsl */`
uniform highp sampler2DShadow fpUzakMap; uniform mat4 fpUzakM;`;
const UZAK = /* glsl */`${OKU}
float fpUzak(vec3 w) {                                // 1: güneş görüyor
  vec3 c = (fpUzakM * vec4(w, 1.0)).xyz; vec2 e = abs(c.xy * 2.0 - 1.0); float k = max(e.x, e.y);
  if (k > 0.99 || c.z > 1.0) return 1.0;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832; vec2 o = vec2(cos(a), sin(a)) * ${(1.35 / N).toFixed(7)};
  float s = texture(fpUzakMap, vec3(c.xy + o, c.z)) + texture(fpUzakMap, vec3(c.xy - o, c.z)) + texture(fpUzakMap, vec3(c.xy + vec2(o.y, -o.x) * 0.6, c.z)) + texture(fpUzakMap, vec3(c.xy - vec2(o.y, -o.x) * 0.6, c.z));
  return mix(s * 0.25, 1.0, smoothstep(0.84, 0.98, k));
}`;
const C = THREE.ShaderChunk;
C.lights_pars_begin = `#ifdef USE_FOG\n${UZAK}\n#endif\n${C.lights_pars_begin}`;
{
  const son = 'vDirectionalShadowCoord[ i ] ) : 1.0;', nokta = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  const a = C.lights_fragment_begin.indexOf(son) + son.length;
  let s = C.lights_fragment_begin.slice(0, a) + `
		#ifdef USE_FOG
		if ( fpFog[ 2 ].z > 0.0 && directLight.visible && receiveShadow ) {      // yakın kutunun söndüğü yerde uzak harita devralır
			vec2 fpE = abs( vDirectionalShadowCoord[ i ].xy * 2.0 - 1.0 ); float fpK = smoothstep( 0.85, 1.0, max( fpE.x, fpE.y ) );
			if ( fpK > 0.0 ) directLight.color *= mix( 1.0, fpUzak( vFogRay + cameraPosition + ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz * 0.14 ), fpK * fpFog[ 2 ].z );
		}
		#endif` + C.lights_fragment_begin.slice(a);
  const b = s.indexOf('RE_Direct( directLight', s.indexOf(nokta));
  C.lights_fragment_begin = s.slice(0, b) + 'if ( directLight.visible ) ' + s.slice(b);
}
const uMap = { value: harita }, uMat = { value: uzakM };
THREE.UniformsLib.fog.fpUzakMap = uMap; THREE.UniformsLib.fog.fpUzakM = uMat;
for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u.fogColor) { u.fpUzakMap = uMap; u.fpUzakM = uMat; } }

// ---- Geçişler ----
const VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Derinlikten göze uzaklık (m) ve görüş uzayında yer. Göz elleri dünyanın önüne sıkıştırılmıştır (viewmodel.js): gerçek uzaklığı geri çözülür */
export const DERIN = /* glsl */`
uniform highp sampler2D dep; uniform vec4 izd; uniform vec2 boy;      // izd: 1/P00, 1/P11, yakın, uzak düzlem · boy: çizilen boyut (piksel)
float derin(float z) {
  float n = z * 2.0 - 1.0, v = 2.0 * izd.z * izd.w / (izd.w + izd.z - n * (izd.w - izd.z));
  return v < 0.26 ? 0.03 / max(0.5 - n, 0.02) : v;
}`;
const AO = /* glsl */`${DERIN}
vec3 yer(vec2 p, float z) { return vec3(((p + 0.5) / boy * 2.0 - 1.0) * izd.xy * z, -z); }
vec3 al(vec2 p) { p = clamp(floor(p), vec2(0.0), boy - 1.0); return yer(p, derin(texelFetch(dep, ivec2(p), 0).r)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec2 P = floor(gl_FragCoord.xy) * 2.0; vec3 p = al(P); float z = -p.z;
  float cap = 0.80 * boy.y * 0.5 / (izd.y * z), c2 = min(cap, boy.y * 0.12);
  if (z > 58.0 || c2 < 2.5) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
  float r = 0.80 * c2 / cap;                          // ekranda sınırlanan yarıçapın dünyadaki karşılığı (m)
  vec3 l = p - al(P - vec2(2.0, 0.0)), q = al(P + vec2(2.0, 0.0)) - p, d = p - al(P - vec2(0.0, 2.0)), u = al(P + vec2(0.0, 2.0)) - p;
  vec3 nrm = normalize(cross(abs(l.z) < abs(q.z) ? l : q, abs(d.z) < abs(u.z) ? d : u)), V = normalize(-p);
  float g = ign(gl_FragCoord.xy), g2 = ign(gl_FragCoord.yx + 17.3), ao = 0.0;
  for (int s = 0; s < 2; s++) {
    float a = (float(s) + g) * 1.5707963; vec2 o = vec2(cos(a), sin(a));
    vec3 D = vec3(o, 0.0), oD = D - dot(D, V) * V, ax = normalize(cross(D, V)), pn = nrm - ax * dot(nrm, ax);
    float pl = max(length(pn), 1e-4), cn = clamp(dot(pn, V) / pl, 0.0, 1.0), n = sign(dot(oD, pn)) * acos(cn), h0 = -1.0, h1 = -1.0;
    for (int k = 0; k < 4; k++) {
      float t = (float(k) + g2) * 0.25; vec2 off = o * max(t * t * c2, 2.0 + float(k) * 1.5);
      vec3 A = al(P + off) - p, B = al(P - off) - p; float la = dot(A, A), lb = dot(B, B);
      h1 = max(h1, mix(-1.0, dot(A, V) / sqrt(la + 1e-6), clamp(1.0 - la / (r * r), 0.0, 1.0)));
      h0 = max(h0, mix(-1.0, dot(B, V) / sqrt(lb + 1e-6), clamp(1.0 - lb / (r * r), 0.0, 1.0)));
    }
    float a0 = n + max(-acos(h0) - n, -1.5707963), a1 = n + min(acos(h1) - n, 1.5707963), sn = sin(n);
    ao += pl * 0.25 * (2.0 * cn - cos(2.0 * a0 - n) - cos(2.0 * a1 - n) + 2.0 * (a0 + a1) * sn);
  }
  ao = clamp(ao * 0.5, 0.0, 1.0);
  gl_FragColor = vec4(mix(ao, 1.0, smoothstep(26.0, 58.0, z)), z, 0.0, 1.0);
}`;
// Derinliğe saygılı bulanıklık: iki yön, 7 örnek
const BUL = /* glsl */`
uniform sampler2D tex; uniform vec2 yon; uniform vec2 yari;
void main() {
  ivec2 P = ivec2(gl_FragCoord.xy); vec2 c = texelFetch(tex, P, 0).rg; float t = c.r, w = 1.0;
  for (int i = -3; i < 4; i++) {
    if (i == 0) continue;
    vec2 s = texelFetch(tex, ivec2(clamp(vec2(P) + yon * float(i), vec2(0.0), yari - 1.0)), 0).rg;
    float k = exp(-float(i * i) * 0.11 - abs(s.g - c.g) * 14.0 / (c.g + 0.4)); t += s.r * k; w += k;
  }
  gl_FragColor = vec4(t / w, c.g, 0.0, 1.0);
}`;
const HAVA = /* glsl */`${DERIN}${OKU}
uniform mat4 kam; uniform vec3 yon, renk, sis; uniform vec4 ates[${ATES}]; uniform vec2 alev;      // sis: yoğunluk, yükseklik sönümü, zemin · alev: ateş pusunun gücü, zaman
void main() {
  vec2 P = min(floor(gl_FragCoord.xy) * 4.0 + 1.0, boy - 1.0); vec3 v = vec3(((P + 0.5) / boy * 2.0 - 1.0) * izd.xy, -1.0), o = kam[3].xyz, c = vec3(0.0);
  float l = length(v), T = min(derin(texelFetch(dep, ivec2(P), 0).r) * l, 52.0); vec3 d = mat3(kam) * v / l;
  if (sis.x > 0.0) {
    float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), dt = T / 16.0, m = 1.38 - 1.18 * dot(d, yon), acc = 0.0;
    for (int i = 0; i < 16; i++) {
      vec3 w = o + d * (float(i) + g) * dt, s = (fpUzakM * vec4(w, 1.0)).xyz; vec2 e = abs(s.xy * 2.0 - 1.0);
      acc += (max(e.x, e.y) < 0.98 ? textureLod(fpUzakMap, s, 0.0) : 0.6) * exp(-sis.y * max(w.y - sis.z, 0.0));
    }
    c += renk * (acc * dt * sis.x * 0.65 / (m * sqrt(m)));
  }
  for (int i = 0; i < ${ATES}; i++) {                 // ışının ateşe yakın geçtiği boyun kapalı çözümü
    if (ates[i].w <= 0.0) continue;
    vec3 q = ates[i].xyz - o; float b = dot(d, q), h = sqrt(max(dot(q, q) - b * b, 0.0) + 0.16);
    c += vec3(1.0, 0.46, 0.15) * (ates[i].w * alev.x * (atan((T - b) / h) + atan(b / h)) / h * exp(-dot(q, q) * 0.0012 - h * 0.30));
  }
  gl_FragColor = vec4(min(c, vec3(4.0)), 1.0);
}`;
const HAVABUL = /* glsl */`
uniform sampler2D tex; uniform vec2 px, ust;
vec3 s(vec2 o) { return texture2D(tex, min(gl_FragCoord.xy * px + o * px, ust)).rgb; }
void main() {
  vec3 c = s(vec2(0.0)) * 2.0 + s(vec2(1.5, 0.5)) + s(vec2(-1.5, -0.5)) + s(vec2(0.5, -1.5)) + s(vec2(-0.5, 1.5)) + (s(vec2(2.5, 2.5)) + s(vec2(-2.5, 2.5)) + s(vec2(2.5, -2.5)) + s(vec2(-2.5, -2.5))) * 0.5;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

/** Son geçişe eklenen işlevler: SON tanımlıyken derinlik, temas gölgesi ve hava ışığı okunur (renderer.js FINAL) */
export const SON = /* glsl */`${DERIN}
uniform sampler2D aoTex, havaTex; uniform vec2 havaUst, alan; uniform float aoGuc;      // alan: dalıştaki alan derinliği (güç, odak m)
float golge(vec2 uv, float z) {
  vec2 h = uv * vec2(textureSize(dep, 0)) * 0.5 - 0.5, b = floor(h), f = h - b, son = ceil(boy * 0.5) - 1.0; float t = 0.0, w = 1e-4;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1)), a = texelFetch(aoTex, ivec2(clamp(b + o, vec2(0.0), son)), 0).rg, k = mix(1.0 - f, f, o);
    float g = (k.x * k.y + 0.02) / (0.02 + abs(a.g - z) / z); t += a.r * g; w += g;
  }
  return t / w;
}`;

const hedef = (type, format, depthBuffer = false) => new THREE.WebGLRenderTarget(4, 4, { type, format, depthBuffer, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

/** blit(malzeme, hedef): renderer.js'in tam ekran çizimi */
export function createSon({ renderer, camera, sun, sunDir, post, blit }) {
  const gecis = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const u = {                                           // geçişlerin paylaştığı değerler
    dep: { value: null }, izd: { value: new THREE.Vector4() }, boy: { value: new THREE.Vector2(4, 4) }, aoTex: { value: null }, havaTex: { value: null }, havaUst: { value: new THREE.Vector2(1, 1) },
    aoGuc: { value: 0 }, alan: { value: new THREE.Vector2() },
  };
  const ortak = { dep: u.dep, izd: u.izd, boy: u.boy };
  const aoRt = [0, 1].map(() => hedef(THREE.HalfFloatType, THREE.RGFormat)), havaRt = [0, 1].map(() => hedef(THREE.UnsignedInt101111Type, THREE.RGBFormat));
  const ao = gecis(AO, ortak), bul = gecis(BUL, { tex: { value: null }, yon: { value: new THREE.Vector2() }, yari: { value: new THREE.Vector2() } });
  const hava = gecis(HAVA, { ...ortak, fpUzakMap: uMap, fpUzakM: uMat, kam: { value: camera.matrixWorld }, yon: { value: sunDir }, renk: { value: new THREE.Color() }, sis: { value: new THREE.Vector3() },
    ates: { value: post.ates }, alev: { value: new THREE.Vector2() } });
  const havaBul = gecis(HAVABUL, { tex: { value: havaRt[0].texture }, px: { value: new THREE.Vector2() }, ust: { value: new THREE.Vector2() } });
  u.aoTex.value = aoRt[0].texture; u.havaTex.value = havaRt[1].texture;

  // ---- Uzak gölge ----
  const isik = new THREE.DirectionalLight(), golge = isik.shadow, liste = [isik];
  isik.name = 'fpUzakGunes';
  golge.mapSize.set(N, N);
  golge.map = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, generateMipmaps: false });
  golge.map.depthTexture = harita;
  { const c = golge.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = 0.5; c.far = R * 4; c.updateProjectionMatrix(); }
  golge.bias = 0;
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), at = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), son = new Float32Array(9);
  let acik = false, vakit = false, yas = 999, dolu = false;
  const gezen = [];                                     // her kare oynayan gölgeliler: seyrek yenilenen haritada geride kalırlar, çizilmezler
  const ciz = renderer.shadowMap.render;
  renderer.shadowMap.render = function (lights, scene, cam) {
    if (vakit) {
      const yakin = this.needsUpdate;
      vakit = false;
      for (const o of gezen) o.castShadow = false;
      this.needsUpdate = true;
      ciz.call(this, liste, scene, cam);
      for (const o of gezen) o.castShadow = true;
      this.needsUpdate = yakin;
      uzakM.set(golge.matrix.elements);
      dolu = true;
    }
    ciz.call(this, lights, scene, cam);
  };
  /** Oyuncu yürür ya da dönerken 6 karede bir, dururken 45 karede bir yenilenir */
  function uzakBak() {
    const m = camera.matrixWorld.elements, e = son;
    yas++;
    const git = Math.abs(m[12] - e[0]) + Math.abs(m[14] - e[1]) > 1.2 || Math.abs(m[8] - e[2]) + Math.abs(m[10] - e[3]) > 0.10;
    const gun = Math.abs(sunDir.x - e[4]) + Math.abs(sunDir.y - e[5]) + Math.abs(sunDir.z - e[6]) > 0.004;
    if (yas < 6 || !(git || gun || yas > 45)) return;
    e[0] = m[12]; e[1] = m[14]; e[2] = m[8]; e[3] = m[10]; e[4] = sunDir.x; e[5] = sunDir.y; e[6] = sunDir.z;
    yas = 0; vakit = true;
    const fl = hypot(m[8], m[10]) || 1e-3;
    at.set(m[12] - m[8] / fl * R * 0.62, 0, m[14] - m[10] / fl * R * 0.62);
    ax.crossVectors(UP, sunDir).normalize(); ay.crossVectors(sunDir, ax);
    const t = 2 * R / N, dx = at.dot(ax), dy = at.dot(ay);
    at.addScaledVector(ax, Math.round(dx / t) * t - dx).addScaledVector(ay, Math.round(dy / t) * t - dy);
    isik.target.position.copy(at); isik.position.copy(at).addScaledVector(sunDir, R * 2);
    isik.updateMatrixWorld(); isik.target.updateMatrixWorld();
  }

  const k = {
    u, gezen,
    /** Ölçüm ve karşılaştırma için: her katmanın çarpanı (0 kapalı) */
    ayar: { ao: 1, uzak: 1, hava: 1 },
    get acik() { return acik; },
    /** Kademe değişti (acik: en yüksek kademe) ya da ekran kartı bağlamı geri geldi */
    kur(on) {
      acik = on; dolu = false; yas = 999;
      const n = on ? N : 4;
      golge.map.setSize(n, n);
      renderer.initRenderTarget(golge.map);             // kapalıyken de geçerli bir derinlik dokusu bağlı olmalı
    },
    /** rw, rh: HDR hedefinin boyu */
    boyut(rw, rh) {
      const w2 = acik ? Math.ceil(rw / 2) : 4, h2 = acik ? Math.ceil(rh / 2) : 4, w4 = acik ? Math.ceil(rw / 4) : 4, h4 = acik ? Math.ceil(rh / 4) : 4;
      for (const r of aoRt) r.setSize(w2, h2);
      for (const r of havaRt) r.setSize(w4, h4);
    },
    /** w, h: gerçekten çizilen boyut (uyarlamalı çözünürlük) */
    alan(w, h) {
      u.boy.value.set(w, h);
      const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2), w4 = Math.ceil(w / 4), h4 = Math.ceil(h / 4);
      for (const r of aoRt) r.viewport.set(0, 0, w2, h2);
      for (const r of havaRt) r.viewport.set(0, 0, w4, h4);
      bul.uniforms.yari.value.set(w2, h2);
      const W = havaRt[0].width, H = havaRt[0].height;
      havaBul.uniforms.px.value.set(1 / W, 1 / H); havaBul.uniforms.ust.value.set((w4 - 0.5) / W, (h4 - 0.5) / H);
      u.havaUst.value.set(w4 / W, h4 / H);
    },
    /** Sahne çizilmeden önce: uzak gölgenin gücü ve gerekiyorsa yenilenmesi. sis: fpFog dizisi */
    once(sis) {
      const y = camera.matrixWorld.elements[13], alcak = y < 10 ? 1 : 0;
      if (acik && k.ayar.uzak && alcak) uzakBak();
      sis[10] = acik && dolu && alcak ? k.ayar.uzak : 0;
    },
    /** Sahne çizildikten sonra: temas gölgesi ve hava ışığı. dep: HDR hedefinin çözülmüş derinliği */
    sonra(dep) {
      const P = camera.projectionMatrix.elements;
      u.dep.value = dep;
      u.izd.value.set(1 / P[0], 1 / P[5], camera.near, camera.far);
      u.aoGuc.value = post.ao * k.ayar.ao;
      u.alan.value.set(post.alan, post.odak);
      if (u.aoGuc.value > 0) {
        blit(ao, aoRt[0]);
        const b = bul.uniforms;
        b.tex.value = aoRt[0].texture; b.yon.value.set(1, 0); blit(bul, aoRt[1]);
        b.tex.value = aoRt[1].texture; b.yon.value.set(0, 1); blit(bul, aoRt[0]);
      }
      const h = hava.uniforms;
      h.sis.value.set(dolu ? post.huzme * k.ayar.hava : 0, 0.16, camera.matrixWorld.elements[13] - 1.7);
      h.renk.value.copy(sun.color).multiplyScalar(sun.intensity);
      h.alev.value.x = post.alev * k.ayar.hava;
      blit(hava, havaRt[0]);
      blit(havaBul, havaRt[1]);
    },
    /** Isıtma: [malzeme, hedef] çiftleri; hep: üst kademeye çıkmadan önce, daha kapalıyken */
    gecisler: (hep = acik) => (hep ? [[ao, aoRt[0]], [bul, aoRt[1]], [hava, havaRt[0]], [havaBul, havaRt[1]]] : []),
    dispose() {
      renderer.shadowMap.render = ciz;
      for (const r of [...aoRt, ...havaRt, golge.map]) r.dispose();
      harita.dispose();
      for (const m of [ao, bul, hava, havaBul]) m.dispose();
    },
  };
  return k;
}
