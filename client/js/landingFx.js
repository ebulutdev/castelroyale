// İlk ekran (Landing) için Three.js WebGL atmosfer katmanı + sinematik derinlik paralaksı.
// Yalnızca #app.mode-landing açıkken çalışır; lobiye, konuşlanmaya veya maça geçildiğinde
// GPU/CPU tüketimini sıfıra indirerek otomatik durur.
import * as THREE from '../vendor/three.module.js';

const VERT_PARTICLE = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aHeat;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vHeat;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float t = uTime * (0.28 + aHeat * 0.34) + aPhase * 6.2831;
    // Yukarı yükselen kıvılcım + kıvrımlı rüzgâr salınımı
    p.y = mod(p.y + uTime * (0.32 + aHeat * 0.58) + 6.0, 12.0) - 6.0;
    p.x += sin(t * 0.9 + p.y * 0.65) * (0.38 + aHeat * 0.32) + uTime * (0.12 + aHeat * 0.14);
    p.x = mod(p.x + 11.0, 22.0) - 11.0;
    p.z += cos(t * 0.7 + aPhase * 9.0) * 0.35;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float depth = max(1.5, -mv.z);
    float pulse = 0.65 + 0.35 * sin(uTime * (2.6 + aHeat * 4.2) + aPhase * 19.0);
    float edgeFade = smoothstep(-5.8, -3.4, p.y) * smoothstep(5.9, 2.8, p.y);
    vHeat = aHeat;
    vAlpha = edgeFade * pulse * mix(0.28, 0.92, aHeat);
    gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / depth), 1.5, 42.0);
  }
`;

const FRAG_PARTICLE = /* glsl */ `
  varying float vHeat;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    // Yumuşak optik bokeh çekirdeği + sıcak dış hale
    float core = smoothstep(0.5, 0.04, d);
    float hot = pow(core, 2.6);
    vec3 ashCol = vec3(0.76, 0.78, 0.84);
    vec3 emberOuter = vec3(1.0, 0.36, 0.05);
    vec3 emberCore = vec3(1.0, 0.88, 0.54);
    vec3 col = mix(ashCol, mix(emberOuter, emberCore, hot), vHeat);
    float a = pow(core, mix(1.7, 1.45, vHeat)) * vAlpha;
    gl_FragColor = vec4(col, a);
  }
`;

const VERT_HAZE = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG_HAZE = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  varying vec2 vUv;

  void main() {
    // Üst sol alp ufkundan süzülen hafif sinematik altın ışık hüzmeleri
    vec2 p = vUv - vec2(0.18 + uPointer.x * 0.04, 1.05 - uPointer.y * 0.02);
    float ang = atan(p.y, p.x);
    float ray1 = pow(0.5 + 0.5 * sin(ang * 9.0 + uTime * 0.22), 3.0);
    float ray2 = pow(0.5 + 0.5 * sin(ang * 15.0 - uTime * 0.16 + 1.4), 4.0);
    float dist = length(p);
    float beam = (ray1 * 0.65 + ray2 * 0.35) * smoothstep(1.35, 0.12, dist) * smoothstep(0.0, 0.55, vUv.y);

    // Alt kenarda ateş sıcaklığı nefesi
    float botGlow = smoothstep(0.42, 0.0, vUv.y) * (0.045 + 0.015 * sin(uTime * 1.1));
    vec3 col = vec3(1.0, 0.82, 0.50) * beam * 0.085 + vec3(0.95, 0.36, 0.08) * botGlow;
    float alpha = clamp(beam * 0.095 + botGlow, 0.0, 0.18);
    gl_FragColor = vec4(col, alpha);
  }
`;

let state = null;

function shouldRun() {
  const app = document.getElementById('app');
  if (!app || document.hidden) return false;
  if (document.documentElement.hasAttribute('data-sade')) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const srvOpen = document.getElementById('serverUi')?.classList.contains('active');
  return (
    app.classList.contains('mode-landing') &&
    !srvOpen &&
    !app.classList.contains('mode-playing') &&
    !app.classList.contains('in-lobby') &&
    !app.classList.contains('in-deploy')
  );
}

function buildScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    powerPreference: 'low-power',
    depth: false,
    stencil: false,
  });
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 40);
  camera.position.set(0, 0, 9.5);

  // 1. Hafif altın ışık hüzmesi katmanı
  const hazeMat = new THREE.ShaderMaterial({
    vertexShader: VERT_HAZE,
    fragmentShader: FRAG_HAZE,
    uniforms: {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const hazeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), hazeMat);
  hazeMesh.frustumCulled = false;
  scene.add(hazeMesh);

  // 2. 3B derinlikli uçuşan savaş korları + atmosfer külleri
  const COUNT = 210;
  const pos = new Float32Array(COUNT * 3);
  const sizes = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  const heats = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const isEmber = i < 145;
    pos[i * 3] = (Math.random() - 0.5) * 21.0;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 11.5;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 8.0 + (isEmber ? 0.5 : -0.8);
    sizes[i] = isEmber ? 2.8 + Math.random() * 6.4 : 2.0 + Math.random() * 4.0;
    phases[i] = Math.random();
    heats[i] = isEmber ? 0.58 + Math.random() * 0.42 : Math.random() * 0.22;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aHeat', new THREE.BufferAttribute(heats, 1));

  const partMat = new THREE.ShaderMaterial({
    vertexShader: VERT_PARTICLE,
    fragmentShader: FRAG_PARTICLE,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, partMat);
  scene.add(points);

  const resize = () => {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    partMat.uniforms.uPixelRatio.value = dpr;
  };
  resize();

  return { renderer, scene, camera, hazeMat, partMat, resize };
}

export function initLandingFx() {
  if (state) {
    syncLandingFx();
    return;
  }
  const canvas = document.getElementById('landingFxCanvas');
  const wrap = document.getElementById('landingBattleWrap');
  const landing = document.getElementById('landingUi');
  if (!canvas || !wrap) return;

  let gfx = null;
  try {
    gfx = buildScene(canvas);
  } catch {
    return;
  }

  state = {
    ...gfx,
    canvas,
    wrap,
    landing,
    raf: 0,
    running: false,
    startTs: performance.now(),
    tx: 0,
    ty: 0,
    cx: 0,
    cy: 0,
  };

  const onMove = (e) => {
    if (!state || !state.running) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    state.tx = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
    state.ty = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
  };
  const onLeave = () => {
    if (!state) return;
    state.tx = 0;
    state.ty = 0;
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerleave', onLeave, { passive: true });
  window.addEventListener('resize', state.resize, { passive: true });
  document.addEventListener('visibilitychange', syncLandingFx);

  syncLandingFx();
}

function tick(now) {
  if (!state || !state.running) return;
  state.raf = requestAnimationFrame(tick);

  const t = (now - state.startTs) * 0.001;
  state.cx += (state.tx - state.cx) * 0.055;
  state.cy += (state.ty - state.cy) * 0.055;

  // 3B kamera paralaksı + hafif nefes hareketi
  state.camera.position.x = state.cx * 0.68 + Math.sin(t * 0.28) * 0.12;
  state.camera.position.y = -state.cy * 0.42 + Math.cos(t * 0.22) * 0.08;
  state.camera.lookAt(0, 0, 0);

  state.partMat.uniforms.uTime.value = t;
  state.hazeMat.uniforms.uTime.value = t;
  state.hazeMat.uniforms.uPointer.value.set(state.cx, state.cy);
  state.renderer.render(state.scene, state.camera);

  // Arka plan videosu + ön plan logo/arayüz için incelikli katman paralaksı
  state.wrap.style.setProperty('--bg-x', `${(-state.cx * 12).toFixed(2)}px`);
  state.wrap.style.setProperty('--bg-y', `${(-state.cy * 8).toFixed(2)}px`);
  if (state.landing) {
    state.landing.style.setProperty('--ui-px', `${(state.cx * 9).toFixed(2)}px`);
    state.landing.style.setProperty('--ui-py', `${(state.cy * 6).toFixed(2)}px`);
    state.landing.style.setProperty('--ui-rx', `${(-state.cy * 2.2).toFixed(2)}deg`);
    state.landing.style.setProperty('--ui-ry', `${(state.cx * 2.8).toFixed(2)}deg`);
  }
}

export function syncLandingFx() {
  if (!state) return;
  const active = shouldRun();
  if (active && !state.running) {
    state.running = true;
    state.canvas.style.opacity = '1';
    state.raf = requestAnimationFrame(tick);
  } else if (!active && state.running) {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.canvas.style.opacity = '0';
  }
}
