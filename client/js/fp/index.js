// Komutan gözü — giriş kapısı: durum makinesi, modül yükleyici ve tek kare döngüsü (bkz. SOZLESME.md §4-5).
//
//   RTS_MODE → enterFp() → ENTERING_FPS → ctx.arrive() [dive.js iniş bitince çağırır] → COMMANDER_FPS_MODE → exitFp() → RTS_MODE
//
// Modüllerin bilmesi gerekenler:
//  * ctx = renderer.js'in sahnesi (THREE, renderer, scene, root, camera, canvas, hudRoot, quality, sun, sunDir, post, uRes, stats…)
//      + { store, socket, toast, stage, layer, season, state, ground, collide, pools, modules }
//      + { progress (yükleme 0..1), arrive(), enterFp(), exitFp(sebep), canEnterFp(), preloadFp() }.
//  * ctx.season: zemin/bitki varlığının mevsimi (spring|summer|autumn|frost|winter; 2B haritanın 5 duraklı geçişiyle uyumlu).
//    Değişince: modülde onSeason(ctx) varsa hemen çağrılır (çapraz geçiş yapabilir); yoksa ground, flora ve water
//    kuşbakışına dönülünce dispose + init edilir.
//  * ctx.state: son continent:state paketi. init sıra ile değil aynı anda çalışır; yalnız ground'un init'i ötekilerden önce BİTER.
//  * Isıtma için modüllerin onState'i yükleme sonunda bir kez, enter'dan önce çağrılır; ardından varsa warm(ctx).
//  * fp.now = karenin zaman damgası (performance.now() ile aynı saat, ama ondan birkaç ms geri olabilir: farkı 0'a kıs).
//  * eye.js ötekilerden önce, setupFp'te yüklenir: init'inde sahne (THREE, renderer…) YOKTUR. Kuşbakışında her Phaser
//    karesinde eye.updateRts(ctx) çağrılır.
import { fp, MODE, emit } from './state.js';
import { performExit, FP_CLASS } from './exit.js';
import { lx2x, ly2z, yawFromFacing } from './coords.js';
import { clearPacks } from './pack.js';
import { slicer, turn, kamerayiBekle } from './jobs.js';
import { store, IS_MOBILE } from '../store.js';

const HERO = 'commander';
const BEFORE_RENDER = ['guard', 'input', 'motion', 'combat', 'skills', 'net', 'ground', 'sky', 'water', 'weather', 'flora', 'yamalar', 'kayalar', 'structures', 'props', 'canli', 'units', 'vfx', 'viewmodel', 'juice', 'gore', 'dive', 'camera'];
const AFTER_RENDER = ['hud', 'eye', 'audio'];
const NAMES = [...BEFORE_RENDER, ...AFTER_RENDER];
const REINIT_ON_SEASON = ['ground', 'flora', 'water'];
const DIVE_MAX_MS = 2500, DIVE_MAX_FRAMES = 30;   // dive.js takılırsa oyuncu dalışta kalmasın (ilk çizimden sayılır, ikisi birden aşılınca)
const STEP_MS = 6;              // giriş hazırlığının bir karede tuttuğu süre
const BIRAK_MS = { high: 300000, balanced: 120000, eco: 90000 };   // bu kadar süre istenmeyen sahne ekran kartından bırakılır (kademeye göre)
const DRAW_MAX_MS = 1500;       // ilk kare ekran kartında bu sürede bitmezse beklenmez
// Provada çalışanlar: yalnız görüntü kuran, oyuna ve sunucuya dokunmayan modüller
const REHEARSE = ['ground', 'sky', 'water', 'weather', 'flora', 'yamalar', 'kayalar', 'structures', 'props', 'canli', 'units', 'vfx', 'gore'];
const MAX_ERRORS = 120;         // art arda bu kadar hata veren modül maç sonuna kadar susturulur

let deps = {};
let stage = null;
let job = null;                 // süren ya da bitmiş yükleme (Promise<boolean>)
let closing = Promise.resolve(); // önceki maçın kapanışı; yeni yükleme bunu bekler
let gen = 0;                    // maç bitince artar: yarım yükleme kendini bırakır
let ready = false, progress = 0, waiting = false;   // waiting: düğmeye basıldı, hazır olunca girilecek
let retryAt = 0;                // yükleme bozulduysa bundan önce yeniden denenmez
let raf = 0, lastT = 0;
let istek = 0;                  // sahnenin en son istendiği an (komutan seçili ya da gözden çıkıldı)
let steps = [], step = 0;       // giriş adımları (relist kurar) ve sıradaki adım
let fence = null, drawnAt = 0, dived = 0;   // ilk karenin ekran kartındaki bitişini haber veren işaret; ilk karenin çizildiği an; ondan sonraki kare sayısı
const mods = new Map();         // ad -> modül (bu maçta init'i başarılı olanlar)
const stale = new Set();        // mevsimi eskiyen, kuşbakışında yenilenecek modüller
const errors = new Map();       // modül adı -> art arda hata sayısı
const warned = new Set();
let pre = [], post = [];        // çizimden önce / sonra güncellenenler

const ctx = {
  store, modules: [], entered: 0, ground: null, collide: null, pools: {}, stage: null, layer: null, season: 'spring', state: null,
  get socket() { return deps.socket?.() || null; },
  get progress() { return progress; },
  toast: (msg, opt) => deps.toast?.(msg, opt),
  get waiting() { return waiting; },
  get fpYuklu() { return job !== null; },
  arrive, enterFp, exitFp, canEnterFp, preloadFp,
  forgetFp() { waiting = false; },     // hazırlanırken komutan bırakıldı: hazır olunca dalınmasın
};

// ---------------------------------------------------------------- dışarıya açık

/** { socket: () => socket, toast, onExit(sebep), only: [modül adları] (geliştirme), afterInput(ctx) (geliştirme) } */
export function setupFp(d) {
  deps = d;
  ctx.layer = document.createElement('div');
  ctx.layer.id = 'fpLayer';
  // RTS arayüzünün (#gameHud, 20) üstünde; bildirim (#toast, 50) ve maç sonu (#endModal, 70) onun da üstünde
  ctx.layer.style.cssText = 'position:absolute;inset:0;z-index:30;overflow:hidden;pointer-events:none';
  document.getElementById('app').append(ctx.layer);
  importModule('eye').then(async (eye) => {
    if (!eye) return;
    await eye.init?.(ctx);
    mods.set('eye', eye);
    relist();
    window.game?.events?.on('poststep', () => { if (fp.mode === MODE.RTS) { call(eye, 'updateRts'); bosaBirak(); } });
  }).catch((e) => warn('eye', 'init', e));
  window.__fpCtx = ctx;         // geliştirme: konsoldan bakmak için
}

// Hazırlık, kayan ya da yakınlaşan kuşbakışını bekler; oyuncu düğmeye basıp bekliyorsa beklemez (jobs.js)
let camX = 0, camY = 0, camZ = 0;
kamerayiBekle(() => {
  const c = fp.mode === MODE.RTS && !waiting && window.game?.scene?.scenes[0]?.cameras?.main;
  if (!c) return false;
  const moved = Math.abs(c.scrollX - camX) + Math.abs(c.scrollY - camY) > 0.01 || c.zoom !== camZ;
  camX = c.scrollX; camY = c.scrollY; camZ = c.zoom;
  return moved;
});

export const isFpActive = () => fp.mode !== MODE.RTS;

/** Oyuncunun sahadaki komutanı ya da null */
export function myHero() {
  const us = store.units || [];
  for (let i = 0; i < us.length; i++) if (us[i].t === HERO && us[i].o === store.myPlayerId) return us[i];
  return null;
}

/** Kontroller fare + klavyedir: dokunmatik cihazda açılmaz */
export function canEnterFp() {
  return fp.mode === MODE.RTS && !IS_MOBILE && store.mode === 'playing' && store.status !== 'ended' && !!myHero();
}

/** Kuşbakışında uzun süre istenmeyen sahne bellekte tutulmaz; komutan yeniden seçilince baştan iner (dosyalar tarayıcı önbelleğinde) */
function bosaBirak() {
  if (ready && !waiting && performance.now() - istek > (BIRAK_MS[ctx.quality?.gTier] || BIRAK_MS.high)) teardown();
}

/** Arka planda yükle ve ısıt. Komutan tek başına seçilince ya da göz düğmesine gelinince çağrılır (eye.js); yinelenen çağrı bedavadır. */
export function preloadFp() {
  istek = performance.now();
  if (job) return job;
  if (IS_MOBILE || store.mode !== 'playing' || performance.now() < retryAt) return Promise.resolve(false);
  const id = gen;
  progress = 0;
  const mine = closing.then(() => load(id)).catch((e) => {
    console.error('[fp] yüklenemedi', e);
    if (id === gen) { retryAt = performance.now() + 20000; teardown(); }
    return false;
  });
  return (job = mine);
}

/** Göz düğmesi. Hazır değilse (ilerlemeyi düğme gösterir) hazır olunca, komutan hâlâ seçiliyse, kendiliğinden dalar. */
export function enterFp() {
  if (!canEnterFp()) return false;
  if (ready) { begin(); return true; }
  if (waiting) return false;
  waiting = true;
  preloadFp().then((ok) => {
    const wanted = waiting && store.selectedUnitIds.has(myHero()?.id);
    waiting = false;
    if (!ok) return ctx.toast('Komutan gözü bu cihazda açılamadı', { dur: 2600 });
    if (wanted && ready && canEnterFp()) begin();
  });
  return false;
}

/** Kuşbakışına dönüşün TEK kapısı; eşzamanlıdır, aynı karede biter. Zaten kuşbakışındaysa etkisiz. */
export function exitFp(why = '') {
  waiting = false;
  if (!performExit(ctx, why)) return false;
  cancelAnimationFrame(raf);
  dropFence();
  stage?.hide();
  fp.heroId = null;
  istek = performance.now();
  deps.onExit?.(why);
  if (stale.size) refreshStale();
  return true;
}

/** Maç bitti ya da başka maça geçildi: çık ve bütün GPU belleğini bırak */
export function closeFp(why = 'maç sonu') {
  exitFp(why);
  if (job) teardown();
  ctx.state = null;
}

/** Her continent:state paketinden sonra (store güncellendikten sonra) main.js çağırır */
export function fpState(st) {
  ctx.state = st;
  const s = mapSeason();
  if (s !== ctx.season) { ctx.season = s; if (job) seasonChanged(); }
  if (fp.mode === MODE.RTS) return;
  const h = myHero();
  if (!h || h.id !== fp.heroId) { exitFp('ölüm'); return; }
  fp.p.hp = h.hp; fp.p.maxHp = h.mhp;
  if (step < steps.length) return;             // giriş hazırlığı sürüyor: modüller son paketi kendi adımlarında alır
  for (const m of ctx.modules) call(m, 'onState', st);
  const evs = st.events;
  if (evs) for (let i = 0; i < evs.length && fp.mode !== MODE.RTS; i++) {
    try { emit('event', evs[i]); } catch (e) { warn('olay', evs[i].type, e); }
  }
}

// ---------------------------------------------------------------- durum makinesi

function begin() {
  const h = myHero(), p = fp.p;
  fp.mode = MODE.ENTERING;
  fp.modeAt = performance.now();
  fp.heroId = h.id;
  fp.cfg = store.config?.heroControl || null;
  fp.hitStop = 0;
  p.x = lx2x(h.x); p.z = ly2z(h.y);
  p.y = ctx.ground ? ctx.ground.height(p.x, p.z) : 0;
  p.vx = p.vz = p.speed = 0;
  p.yaw = yawFromFacing(h.fx, h.fy); p.pitch = 0;
  p.eye = fp.cfg?.eye ?? 1.5;
  p.run = p.dead = false;
  p.stamina = p.staminaMax = fp.cfg?.stamina?.max ?? 100;
  p.hp = h.hp; p.maxHp = h.mhp;

  store.scene?.fpSleep?.();                    // önce: dalış, duran kuşbakışı kamerasını okur
  document.getElementById('app').classList.add(FP_CLASS);
  ctx.canvas.style.display = ctx.hudRoot.style.display = '';
  errors.clear();
  ctx.entered = step = drawnAt = dived = 0;
  fp.now = fp.modeAt; fp.dt = 1 / 60;
  prepare();

  const at = fp.modeAt;
  ctx.socket?.emit('continent:possess', { on: true }, (r) => {
    if (fp.mode === MODE.RTS || fp.modeAt < at) return;     // bu arada çıkıldı
    if (!r?.ok) { ctx.toast(r?.error || 'Komutan yönetilemiyor'); exitFp('ret'); return; }
    p.stamina = r.stamina;
    if (fp.mode === MODE.ENTERING) { p.x = lx2x(r.x); p.z = ly2z(r.y); }
  });
  lastT = 0;
  raf = requestAnimationFrame(frame);
}

/**
 * Giriş hazırlığı: her modülün enter'ı, ilk paketi ve ilk güncellemesi, sonra ilk çizim. Bir kareye sığmayan adım sonrakine
 * kalır; o sırada ekranda kuşbakışının son karesi durur. Sıra modül sırasıdır: guard ve input ilk karede bağlanır, ESC
 * baştan çalışır. false dönen adım sonraki karede yeniden sorulur. Dönen: bitti mi.
 */
function prepare() {
  const t0 = performance.now();
  do {
    if (steps[step]() === false) return false;
    if (fp.mode === MODE.RTS) return false;
    step++;
  } while (step < steps.length && performance.now() - t0 < STEP_MS);
  return step >= steps.length;
}

function buildSteps() {
  const each = (list, fn) => list.map((m) => () => call(m, fn));
  steps = [
    () => stage.show(),
    ...ctx.modules.map((m) => () => { ctx.entered++; call(m, 'enter'); }),
    () => emit('mode', MODE.ENTERING, MODE.RTS),
    ...ctx.modules.map((m) => () => { if (ctx.state) call(m, 'onState', ctx.state); }),
    ...each(pre, 'update'),
    () => stage.readyToDraw(STEP_MS),
    () => { stage.render(); dropFence(); const gl = ctx.renderer.getContext(); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); drawnAt = performance.now(); },
    ...each(post, 'update'),
    // Dalış, ilk kare gerçekten çizilince başlar: ekran kartı yavaşsa solma ondan önce bitip görüntü sıçramasın
    () => {
      const gl = ctx.renderer.getContext(), ms = performance.now() - drawnAt;
      if (fence && !stage.lost && ms < DRAW_MAX_MS && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
      dropFence();
      ctx.firstDrawMs = ms;
    },
  ];
}

function dropFence() {
  if (fence && stage && !stage.lost) ctx.renderer.getContext().deleteSync(fence);
  fence = null;
}

/** Dalış bitti: kamera komutanın gözünde, oyun girdisi açılır */
function arrive() {
  if (fp.mode !== MODE.ENTERING) return;
  fp.mode = MODE.FPS;
  fp.modeAt = performance.now();
  emit('mode', MODE.FPS, MODE.ENTERING);
}

function frame(t) {
  if (fp.mode === MODE.RTS) return;
  raf = requestAnimationFrame(frame);
  stage.begin();
  fp.dt = lastT ? Math.min(0.05, Math.max(0, (t - lastT) / 1000)) : 1 / 60;
  lastT = t;
  fp.now = t;
  fp.frame++;
  if (step < steps.length && !prepare()) return;
  if (fp.mode === MODE.ENTERING && (!mods.has('dive') || ++dived > DIVE_MAX_FRAMES && t - drawnAt > DIVE_MAX_MS)) arrive();
  for (let i = 0; i < pre.length; i++) {
    call(pre[i], 'update');
    if (fp.mode === MODE.RTS) return;          // modül çıkışı istedi
  }
  if (!mods.has('camera') && fp.mode === MODE.FPS) {
    ctx.camera.position.set(fp.p.x, fp.p.y + fp.p.eye, fp.p.z);
    ctx.camera.rotation.set(fp.p.pitch, fp.p.yaw, 0);
  }
  stage.render();
  for (let i = 0; i < post.length; i++) {
    call(post[i], 'update');
    if (fp.mode === MODE.RTS) return;
  }
}

// ---------------------------------------------------------------- yükleme

async function importModule(name) {
  if (deps.only && !deps.only.includes(name)) return null;
  try {
    const m = (await import(`./${name}.js`)).default;
    if (!m) throw new Error('varsayılan export yok');
    if (m.name !== name) m.name = name;
    return m;
  } catch (e) { warn(name, 'yükleme', e); return null; }
}

/** Gözün bütün betikleri açılışta iner ve bir kez çalışır (three.js ~2 MB): maçın ilk saniyelerine kalmaz. Sahne kurulmaz, bellek ayrılmaz */
export async function modulleriGetir() {
  await import('./renderer.js').catch(() => {});
  for (const ad of NAMES) { await turn(); await import(`./${ad}.js`).catch(() => {}); }
}

async function load(id) {
  const alive = () => id === gen;
  const { createStage } = await import('./renderer.js');
  if (!alive()) return false;
  stage = createStage({ hudParent: ctx.layer });
  stage.onContextLost = () => {
    if (exitFp('ekran kartı')) ctx.toast('Ekran kartı bağlantısı koptu, kuşbakışına dönüldü', { dur: 3200 });
    retryAt = performance.now() + 3000;
    teardown();                                 // sonraki istekte baştan kurulur
  };
  stage.canvas.style.pointerEvents = 'auto';
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors(stage));
  ctx.stage = stage;
  ctx.season = mapSeason();
  progress = 0.05;

  const found = (await Promise.all(NAMES.filter((n) => n !== 'eye').map(importModule))).filter(Boolean);
  progress = 0.15;
  const step = 0.7 / Math.max(1, found.length);
  const start = async (m) => {
    if (!alive()) return;
    let ok = await init(m);
    if (!ok && alive()) {                       // geçici indirme / çözme hatası: temizleyip bir kez daha dene
      call(m, 'dispose');
      ok = await init(m);
    }
    if (ok) mods.set(m.name, m); else if (m.name === 'ground') throw new Error('zemin kurulamadı');
    progress += step;
  };
  const ground = found.find((m) => m.name === 'ground'), ilk = ctx.season;
  if (ground) await start(ground);
  const jobs = [], breathe = slicer();
  for (const m of found) if (m !== ground) { jobs.push(start(m)); await breathe(); }   // hepsi aynı görevde başlarsa kare düşer
  await Promise.all(jobs);
  if (!alive()) return false;
  relist();
  if (ctx.season !== ilk) seasonChanged();      // yüklerken mevsim döndü: kurulmuş modüller haberi almadı
  await warm();
  if (!alive()) return false;
  progress = 1;
  ready = true;
  istek = performance.now();
  if (stale.size) refreshStale();               // yüklerken mevsim değişti
  return true;
}

/** Son paketle nesneleri kur, sonra doku ve gölgelendiricileri ekran kartına yükle */
async function warm() {
  const breathe = slicer();
  if (ctx.state) for (const m of ctx.modules) if (m.name !== 'eye') { call(m, 'onState', ctx.state); await breathe(); }
  await turn();                                 // ilk doku yüklemesi, modüllerin kurulumuyla aynı kareye düşmesin
  await stage.prewarm();
  for (const m of ctx.modules) if (m.warm) try { await turn(); await m.warm(ctx); } catch (e) { warn(m.name, 'warm', e); }
  await rehearse();
}

/**
 * Prova: görüntü modülleri komutanın bulunduğu yerde birkaç kez güncellenir, gizli tuvale kuşbakışı ve göz bakışından birer
 * kare çizilir. İlk çalıştırmanın derleme ve ilk çizimin yükleme bedeli düğmeye basmadan önce, dilim dilim ödenir.
 */
async function rehearse() {
  const h = myHero(), id = gen, cam = ctx.camera, p = fp.p;
  if (!h || fp.mode !== MODE.RTS || !ctx.ground) return;
  p.x = lx2x(h.x); p.z = ly2z(h.y); p.y = ctx.ground.height(p.x, p.z);
  const yaw = yawFromFacing(h.fx, h.fy);
  for (let i = 0; i < 6; i++) {
    for (const name of REHEARSE) {
      if (i && waiting) break;                  // oyuncu bekliyor: bir tur yeter
      await turn();
      if (id !== gen || fp.mode !== MODE.RTS) return;
      const m = mods.get(name);
      fp.now = performance.now(); fp.dt = 1 / 60;
      if (i & 1) { cam.position.set(p.x, p.y + 1.5, p.z); cam.rotation.set(0, yaw, 0); }
      else { cam.position.set(p.x, p.y + 28, p.z + 28); cam.rotation.set(-Math.PI / 4, 0, 0); }
      cam.updateMatrixWorld();
      if (m?.update) call(m, 'update');
    }
    if (i > 1 || !stage || stage.lost) continue;
    await turn();
    if (id !== gen || fp.mode !== MODE.RTS) return;
    const t0 = performance.now();
    ctx.canvas.style.display = 'none';
    stage.show(); stage.render(); stage.hide();
    ctx.canvas.style.display = '';
    await stage.compiled();
    if (performance.now() - t0 > 250) return;   // ekran kartı çok zayıf: ikinci çizim kuşbakışını takıltmasın
  }
}

async function init(m) {
  try { await m.init?.(ctx); return true; } catch (e) { warn(m.name, 'init', e); return false; }
}

/** Modül listelerini kare sırasında yeniden kur */
function relist() {
  const pick = (names) => names.map((n) => mods.get(n)).filter(Boolean);
  ctx.modules = pick(NAMES);
  pre = pick(BEFORE_RENDER).filter((m) => m.update);
  if (deps.afterInput) pre.splice(pick(['guard', 'input']).filter((m) => m.update).length, 0, { name: 'geliştirme', update: deps.afterInput });
  post = pick(AFTER_RENDER).filter((m) => m.update);
  buildSteps();
}

/** Modüllerin geride bıraktığı ne varsa: sahnedeki her geometri, malzeme, doku ve örnek tamponu. İki kez bırakmak zararsızdır. */
function supur(kok) {
  const doku = (v) => { if (v?.isTexture) v.dispose(); };
  kok.traverse((o) => {
    o.geometry?.dispose();
    o.skeleton?.dispose();
    if (o.isInstancedMesh || o.isBatchedMesh || o.isLight) o.dispose?.();
    for (const m of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat()) {
      if (!m) continue;
      for (const k in m) doku(m[k]);
      for (const k in m.uniforms) doku(m.uniforms[k]?.value);
      m.dispose();
    }
  });
  doku(kok.background); doku(kok.environment);
  kok.clear();
}

/** GPU belleğini bırak. Süren yükleme varsa onun durmasını bekler; eye yaşamayı sürdürür. */
function teardown() {
  gen++;
  ready = false;
  const running = job;
  job = null;
  closing = Promise.resolve(running).catch(() => {}).then(() => {
    // call() çok hata vermiş modülü atlar; bırakma atlanmaz, yoksa eski haritanın mesh'leri yeni maça kalır
    for (const [name, m] of mods) if (name !== 'eye') { try { m.dispose?.(ctx); } catch (e) { warn(name, 'dispose', e); } mods.delete(name); }
    relist();
    stale.clear(); errors.clear();
    ctx.ground = ctx.collide = null; ctx.pools = {};
    if (stage) { supur(stage.scene); ctx.kalan = { ...stage.renderer.info.memory }; }      // kalan: hata ayıklama (__fpCtx.kalan), maçtan maça artmamalı
    stage?.dispose();
    stage = ctx.stage = null;
    clearPacks();
  });
}

// ---------------------------------------------------------------- mevsim

/** 2B haritanın 5 duraklı geçişinde şu an baskın olan görünüm (scene.js _computeSoftSeasonState ile aynı duraklar) */
function mapSeason() {
  const s = store.season || 'spring', p = Number(store.seasonProgress) || 0;
  if (s === 'spring') return p > 0.725 ? 'summer' : 'spring';
  if (s === 'summer') return p > 0.725 ? 'autumn' : 'summer';
  if (s === 'autumn') return p > 0.71 ? 'frost' : 'autumn';
  return p > 0.325 ? 'winter' : 'frost';
}

function seasonChanged() {
  for (const m of ctx.modules) {
    if (m.onSeason) call(m, 'onSeason');
    else if (REINIT_ON_SEASON.includes(m.name)) stale.add(m);
  }
  if (stale.size && fp.mode === MODE.RTS) refreshStale();
}

/** Mevsimi eskiyen modülleri kuşbakışındayken yeniden kur; bitene kadar giriş bekler */
function refreshStale() {
  if (!ready) return;             // süren iş bitince bakar
  const id = gen;
  ready = false;
  progress = 0.5;
  job = (async () => {
    while (stale.size && id === gen) {
      const list = [...stale];
      stale.clear();
      for (const m of list) {
        call(m, 'dispose');
        if (!(await init(m))) mods.delete(m.name);
        if (id !== gen) return false;
      }
      relist();
      await warm();
    }
    return (ready = id === gen);
  })();
}

// ---------------------------------------------------------------- yardımcılar

/** Bir modülün hatası ötekileri ve oyunu durdurmaz */
function call(m, fn, arg) {
  if (!m[fn]) return;
  const n = errors.get(m.name);
  if (n > MAX_ERRORS) return;
  try {
    if (arg === undefined) m[fn](ctx); else m[fn](arg, ctx);
    if (n && fn === 'update') errors.delete(m.name);
  } catch (e) {
    errors.set(m.name, (n || 0) + 1);
    warn(m.name, fn, e);
  }
}

function warn(name, what, e) {
  const k = `${name}.${what}`;
  if (warned.has(k)) return;
  warned.add(k);
  console.warn(`[fp] ${k} atlandı:`, e?.stack || e);
}
