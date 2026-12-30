// Açılış: yükleme çubuğu, ekran kartını ısıtma, görüntüleri kareleri bekletmeden dokuya geçirme.
// Phaser'dan önce çalışır; burada Phaser'a yalnız işlev içinde dokunulur.
import { store, TUVAL } from './store.js';
import { initLandingFx, syncLandingFx } from './landingFx.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- işçi
let isci = null, sira = 0;
const bekleyen = new Map();
function sor(is, veri, tasi) {
  return new Promise((ok, no) => {
    if (!isci) {
      isci = new Worker(new URL('./acilis_isci.js', import.meta.url));
      isci.onmessage = ({ data }) => {
        const b = bekleyen.get(data.id); bekleyen.delete(data.id);
        if (data.hata) b?.no(new Error(data.hata)); else b?.ok(data);
      };
      isci.onerror = () => { for (const b of bekleyen.values()) b.no(new Error('açılış işçisi çalışmadı')); bekleyen.clear(); };
    }
    const id = ++sira;
    bekleyen.set(id, { ok, no });
    isci.postMessage({ id, is, ...veri }, tasi || []);
  });
}

const sureli = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]).catch(() => null);

/**
 * Ekran kartı sürecini ayrı iş parçacığında uyandırır, verilen gölgelendiricileri derletir ve kuyruğu boşalana kadar bekler:
 * ana iş parçacığının ilk çağrısı böylece beklemez. En çok 2,5 sn sürer, hata vermez.
 */
export const isit = (kaynak = null) => sureli(sor('isit', { kaynak }).then((g) => { store.kartAdi = g.kart; }), 2500);

/** Phaser ekran kartı uyandıktan sonra çalışır. İndirme index.html'deki preload ile çoktan başlamıştır */
export async function phaserBetigi() {
  // Betik, WebGL var mı diye gerçek bir bağlam açıp bırakıyor; çöp toplayıcı onu silerken ana iş parçacığı ~140 ms bekliyordu.
  // Yanıtı işçi biliyor: betik koşarken o soruya boş nesne döner
  const T = HTMLCanvasElement.prototype, asil = T.getContext;
  if (store.kartAdi) T.getContext = function (tur, ...a) { return tur === 'webgl' ? {} : asil.call(this, tur, ...a); };
  try { await betik('vendor/phaser.min.js'); } finally { T.getContext = asil; }
}
const betik = (src) => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => no(new Error(`${src} inmedi`));
  document.head.append(s);
});

/** Perde ekranda (tarayıcının ilk boyaması ekran kartını ~150 ms meşgul eder). Görünmeyen sekmede boyama yoktur: beklenmez */
export const ilkBoya = () => (document.hidden ? Promise.resolve() : sureli(new Promise((ok) => {
  new PerformanceObserver((l, o) => { o.disconnect(); ok(); }).observe({ type: 'paint', buffered: true });
}), 1500));

/** Tarayıcı bir kare çizsin, sonra sürdür: art arda ağır adımlar tek uzun göreve birleşmez */
export const kare = () => new Promise((r) => {
  if (document.hidden) return setTimeout(r, 0);
  requestAnimationFrame(() => setTimeout(r, 0));
});

// ---------------------------------------------------------------- yükleme çubuğu: tamamlanan işin payı
const PAY = { betik: 0.25, sahne: 0.15, harita: 0.45, kurulum: 0.15 };
const oldu = { betik: 0, sahne: 0, harita: 0, kurulum: 0 };
let gorunen = 0;
export function ilerle(ad, oran, yazi) {
  if (!(ad in oldu) || oran < oldu[ad]) return;
  oldu[ad] = Math.min(1, oran);
  let t = 0;
  for (const k in PAY) t += PAY[k] * oldu[k];
  if (yazi && $('yuklemeYazi')) $('yuklemeYazi').textContent = yazi;
  if (t <= gorunen) return;
  gorunen = t;
  const pct = Math.round(t * 100);
  $('yuklemeCubuk')?.style.setProperty('transform', `scaleX(${t.toFixed(3)})`);
  $('yukleme')?.setAttribute('aria-valuenow', String(pct));
  if ($('yuklemeYuzde')) $('yuklemeYuzde').textContent = `%${pct}`;
}

let _bgWatch = false;
function syncLandingVideo() {
  const app = $('app'), vid = $('landingBattleBg'), srv = $('serverUi');
  if (app && vid) {
    const show = app.classList.contains('mode-landing')
      && !srv?.classList.contains('active')
      && !app.classList.contains('mode-playing')
      && !app.classList.contains('in-lobby')
      && !app.classList.contains('in-deploy');
    if (show) {
      if (vid.paused) vid.play().catch(() => {});
    } else if (!vid.paused) {
      vid.pause();
    }
    // Görünmeyen ekranın bitmeyen parıltısı da durur: maçta her karede yeniden biçem hesaplatıyordu
    for (const a of $('landingUi')?.getAnimations?.({ subtree: true }) || []) if (a.animationName) { if (show) a.play(); else a.pause(); }
  }
  syncLandingFx();
}

/** Harita hazır: iki kanatlı savaş perdesi ortadan iki yana açılır, savaş döngüsü ve Three.js kor atmosferi başlar */
export function perdeAc() {
  const el = $('yukleme'), app = $('app'), srv = $('serverUi');
  initLandingFx();
  if (app && !_bgWatch && typeof MutationObserver !== 'undefined') {
    _bgWatch = true;
    const obs = new MutationObserver(syncLandingVideo);
    obs.observe(app, { attributes: true, attributeFilter: ['class'] });
    if (srv) obs.observe(srv, { attributes: true, attributeFilter: ['class'] });
  }
  syncLandingVideo();
  if (!el || el.classList.contains('bitti')) {
    app?.classList.add('perde-acildi');
    return;
  }
  for (const k in PAY) ilerle(k, 1);
  // Çubuk %100'ü temizce doldursun, ardından iki kanatlı perde görkemle iki yana açılsın
  setTimeout(() => {
    el.classList.add('bitti');
    app?.classList.add('perde-acildi');
  }, 360);
  setTimeout(() => el.remove(), 1850);
}

export function perdeHata(yazi) {
  const el = $('yukleme');
  if (!el) return;
  el.classList.add('hata');
  if ($('yuklemeYazi')) $('yuklemeYazi').textContent = yazi;
}

// ---------------------------------------------------------------- görüntü → doku
// <img> dokuya geçerken ana iş parçacığında çözülüyordu: atlas başına 40-150 ms. Artık işçi çözer, burada kare başına
// bütçe kadar şerit yazılır.
const PARCA = 1 << 20;            // şerit: en çok bu kadar piksel (4 MB)
const kuyruk = [];                // sırayla koşan işler: bitince true döner
const adresler = new Map();       // doku → adres: ekran kartı bağlantısı yenilenince yeniden indirilir
let calisiyor = false;

function bosalt() {
  calisiyor = false;
  const t0 = performance.now(), butce = document.hidden ? 50 : store.power?.q?.uploadMs ?? 6;
  while (kuyruk.length) {
    if (kuyruk[0]()) kuyruk.shift();
    if (performance.now() - t0 >= butce) break;
  }
  calistir();
}
function calistir() {
  if (calisiyor || !kuyruk.length) return;
  calisiyor = true;
  if (document.hidden) setTimeout(bosalt, 30); else requestAnimationFrame(bosalt);
}
function sirala(is) { kuyruk.push(is); calistir(); }

/** Şeritleri dokuya sırayla yazan iş */
function yazar(doku, { boy, serit }, bitti) {
  let i = 0;
  return () => {
    const gl = doku.gl, b = serit[i];
    if (doku.webGLTexture && !gl.isContextLost()) {
      gl.activeTexture(gl.TEXTURE0);
      const once = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D, doku.webGLTexture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i * boy, gl.RGBA, gl.UNSIGNED_BYTE, b);
      gl.bindTexture(gl.TEXTURE_2D, once);
    }
    b.close();
    if (++i < serit.length) return false;
    bitti?.();
    return true;
  };
}

/** Phaser yükleyicisinin görüntü adımını değiştirir: load.image / atlas / spritesheet hepsi buradan geçer */
export function hizliGoruntu(P) {
  // Phaser'ın döşeme tuvalleri de işlemcide boyansın (bkz. TUVAL). WebGL tuvali ayrı işlevden (createWebGL) gelir
  const H = P.Display.Canvas.CanvasPool;
  for (const ad of ['create', 'create2D']) {
    const f = H[ad];
    H[ad] = (...a) => { const c = f(...a); c.getContext('2d', TUVAL); return c; };
  }
  const G = P.Loader.FileTypes.ImageFile.prototype, asil = G.onProcess;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return;
  G.onProcess = function () {
    const R = this.loader.systems.renderer, blob = this.xhrLoader?.response;
    if (!R?.gl || !(blob instanceof Blob)) { asil.call(this); return; }
    this.state = P.Loader.FILE_PROCESSING;
    const adres = this.src;
    sor('coz', { blob, parca: PARCA }).then((g) => {
      sirala(() => {
        const doku = R.createTextureFromSource(null, g.w, g.h, P.ScaleModes.LINEAR);
        adresler.set(doku, adres);
        kuyruk.splice(1, 0, yazar(doku, g, () => { this.data = doku; this.onProcessComplete(); }));
        return true;
      });
    }).catch(() => asil.call(this));      // işçi çözemedi: Phaser'ın kendi yolu
  };
}

/** Ekran kartı bağlantısı yenilendi: Phaser dokuları boş kurar, görüntüler yeniden indirilip aynı dokulara yazılır */
export function dokulariGeriYukle() {
  for (const [doku, adres] of adresler) {
    if (!doku.webGLTexture) { adresler.delete(doku); continue; }      // harita değişince silinmiş
    fetch(adres).then((r) => r.blob()).then((blob) => sor('coz', { blob, parca: PARCA })).then((g) => sirala(yazar(doku, g))).catch(() => {});
  }
}
