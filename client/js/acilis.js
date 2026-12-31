// Açılış: film → kahraman görsel → düğmeler, yükleme çubuğu, ekran kartını ısıtma, görüntüleri kareleri bekletmeden dokuya geçirme,
// boş zamanda sonraki dosyaları önden indirme. Phaser'dan önce çalışır; burada Phaser'a yalnız işlev içinde dokunulur.
import { store, IS_MOBILE, TUVAL } from './store.js';
import { oynatFx, birakFx } from './landingFx.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- işçi
let isci = null, sira = 0;
const bekleyen = new Map();
export function sor(is, veri, tasi) {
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

/** Isıtma bitti: işçinin bağlamı kapanır, işçi görüntü çözmeyi sürdürür */
export const isitmaBitti = () => isci?.postMessage({ is: 'birak' });

/** Phaser ekran kartı uyandıktan sonra çalışır. İndirme index.html'deki preload ile çoktan başlamıştır */
export async function phaserBetigi() {
  // Betik, WebGL var mı diye gerçek bir bağlam açıp bırakıyor; çöp toplayıcı onu silerken ana iş parçacığı ~140 ms bekliyordu.
  // Yanıtı işçi biliyor: betik koşarken o soruya boş nesne döner
  const T = HTMLCanvasElement.prototype, asil = T.getContext;
  if (store.kartAdi) T.getContext = function (tur, ...a) { return tur === 'webgl' ? {} : asil.call(this, tur, ...a); };
  try { await betik('vendor/phaser.min.js'); } finally { T.getContext = asil; }
}
/**
 * Sahnenin modülleri Phaser inerken iner: içe aktarma satırları okunup alt modüller de istenir (Phaser'dan sonra kademe kademe
 * istenince yavaş ağda ~0,7 sn sürüyordu). Çalıştırılmazlar, yalnız modül önbelleğine girerler
 */
const istenen = new Set();
export function modulIndir(yol) {
  const u = new URL(yol, import.meta.url).href;
  if (istenen.has(u)) return;
  istenen.add(u);
  const l = document.createElement('link');
  if (!l.relList?.supports?.('modulepreload')) return;
  l.rel = 'modulepreload'; l.href = u;
  l.onload = async () => {
    const metin = await fetch(u, { cache: 'force-cache' }).then((r) => r.text()).catch(() => '');
    for (const m of metin.matchAll(/^(?:import|export)\s[^'"]*?from\s*'(\.[^']+)'/gm)) modulIndir(new URL(m[1], u).href);
  };
  document.head.append(l);
}
/** Sonra istenecek görüntü ya da veri şimdiden önbelleğe iner (Phaser blob istediği için link preload eşleşmiyor) */
export function onYukle(yol) {
  if (yol) fetch(yol).then((r) => r.blob()).catch(() => {});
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
// birlik: birlik ve yapı görüntüleri · dosya: maçın dosyaları (efektler, oda önizlemeleri, komutanın gözü)
const PAY = { betik: 0.12, sahne: 0.08, harita: 0.18, kurulum: 0.04, birlik: 0.28, dosya: 0.3 };
const oldu = { betik: 0, sahne: 0, harita: 0, kurulum: 0, birlik: 0, dosya: 0 };
let gorunen = 0;
export function ilerle(ad, oran, yazi) {
  if (!(ad in oldu) || oran < oldu[ad]) return;
  oldu[ad] = Math.min(1, oran);
  let t = 0;
  for (const k in PAY) t += PAY[k] * oldu[k];
  if (yazi && $('yuklemeYazi')) $('yuklemeYazi').textContent = yazi;
  if (ad === 'betik' && oran >= 1) kahramanYukle();      // ağır betikler indi: hattı artık görsel kullanabilir
  if (t <= gorunen) return;
  gorunen = t;
  const pct = Math.round(t * 100);
  $('yuklemeYol')?.style.setProperty('--t', t.toFixed(3));
  $('yuklemeYol')?.setAttribute('aria-valuenow', String(pct));
  if ($('yuklemeYuzde')) $('yuklemeYuzde').textContent = `%${pct}`;
}

// ---------------------------------------------------------------- giriş sahnesi
// Film (index.html başlatır) yükleme boyunca bir kez oynar; son karesi kahraman görseldir. Akış:
//   ilk geliş      film sonuna dek sürer, tıklama ya da tuş geçer; yükleme bunu beklemez, arkada sürer
//   dönen oyuncu   yükleme bitince film neredeyse görsele bağlanır
//   filmsiz        az hareket isteği, yavaş ağ, zayıf kademe (geçen oturumdan, vg_sade = 2): doğrudan görsel
const G = window.__giris || {}, SADE = document.documentElement;
let film = null, kaynak = '', bekci = 0, yuklendi = false, yuklemeSonu = 0, acildi = false, gorselIsi = null, gorselAdres = '', birakan = 0, izleyen = false;

const sakla = (ad, v) => { try { localStorage.setItem(ad, v); } catch { /* gizli pencere */ } };

/** Oyuncu yer seçiminde ya da maçta: film onu örtmez */
const oyunda = () => { const c = $('app').classList; return c.contains('mode-playing') || c.contains('in-deploy'); };

function filmKur() {
  film = $('landingBattleBg');
  if (!film) { kahramanGoster(); return; }
  film.addEventListener('ended', filmBitti);
  film.lastElementChild?.addEventListener('error', filmBitti);           // hiçbir kaynak açılamadı
  document.addEventListener('visibilitychange', filmSekme);
  $('yukleme')?.addEventListener('click', filmBitti);
  addEventListener('keydown', filmTus);
  filmSekme();
  filmKadraj();
  // Bekçi: film ilerlemiyorsa (ağ, kod çözücü), sekme arka plandaysa ya da sefer başladıysa hazır oyun onu beklemez
  let yer = -1, durgun = 0;
  bekci = setInterval(() => {
    if (!yuklendi) return;
    if (document.hidden || oyunda()) return filmBitti();
    if (film.currentTime !== yer) { yer = film.currentTime; durgun = 0; } else if (++durgun > 4) filmBitti();
  }, 400);
}
/** Dik ekran filmin yalnız ortasını gösterir: son çekimde kadraj, sağda duran komutana kayar ve görselin kadrajında biter (index.html, giriş/kadraj) */
function filmKadraj() {
  if (!film) return;
  const t = film.currentTime - 194 / 24, k = Math.min(1, Math.max(0, t / 2.2));
  film.style.objectPosition = innerWidth > innerHeight || t < 0 ? '' : `${62 + 18 * k * k * (3 - 2 * k)}% 50%`;
  requestAnimationFrame(filmKadraj);
}
function filmSekme() {
  if (!film) return;
  if (document.hidden) film.pause();
  else if (!film.ended) film.play().catch((e) => { if (e.name === 'NotAllowedError') filmBitti(); });      // tarayıcı kendiliğinden oynatmıyor
}
function filmTus(e) {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(Shift|Control|Alt|Meta|CapsLock|F\d+)$/.test(e.key)) return;
  filmBitti();
}

/** Filmden görsele yumuşak geçiş: film o sırada oynamayı sürdürür, geçiş bitince bellekten kalkar */
function filmBitti() {
  if (!film) return;
  const v = film;
  kaynak = v.currentSrc;
  film = null;
  clearInterval(bekci);
  removeEventListener('keydown', filmTus);
  document.removeEventListener('visibilitychange', filmSekme);
  $('yukleme')?.classList.remove('gecilir');
  kahramanGoster().then(() => setTimeout(() => {
    v.pause(); v.replaceChildren(); v.removeAttribute('src'); v.load(); v.remove();
    $('girisIlk')?.remove();
  }, 1000));
  if (yuklendi) girisAc();
}

/** Görseli indirir ve çözer; yinelenen çağrı bedavadır */
function kahramanYukle() {
  const el = $('girisKahraman');
  if (!el) return Promise.resolve();
  return (gorselIsi ||= (async () => {
    if (!el.getAttribute('src')) el.src = gorselAdres || G.kahraman;
    await el.decode().catch(() => {});
  })());
}
const kahramanGoster = () => kahramanYukle().then(() => { $('landingBattleWrap')?.classList.add('kahramanli'); });

// Canlı atlı: görselin kendisi, 8 saniyelik döngüde (at nefes alır, iki yana bakar; eli ve sancağı oynar). İlk karesi görselle aynıdır,
// oynamaya başlayınca üstüne yumuşakça gelir. Zayıf kademede, az hareket isteyende, yavaş ağda ve veri tasarrufunda yalnız görsel durur.
const DONGU = [['giris_dongu.av1.mp4', 'video/mp4; codecs="av01.0.12M.10"'], ['giris_dongu.h264.mp4', 'video/mp4; codecs="avc1.640029"']];
function donguOynat(acik) {
  let v = $('girisCanli');
  if (!acik) { if (v && !v.paused) v.pause(); return; }
  if (!v) {
    if (!acildi || G.yavas || navigator.connection?.saveData) return;
    v = document.createElement('video');
    v.id = 'girisCanli'; v.muted = v.loop = v.playsInline = v.disablePictureInPicture = v.disableRemotePlayback = true; v.tabIndex = -1;
    for (const [ad, tur] of DONGU) { const s = document.createElement('source'); s.type = tur; s.src = `assets/video/${ad}`; v.append(s); }
    v.addEventListener('playing', () => v.classList.add('oynuyor'), { once: true });
    $('girisKahraman').after(v);
  }
  v.play().catch(() => {});                                  // oynatılamazsa görsel durur
}
function donguBirak() {
  const v = $('girisCanli');
  if (!v) return;
  v.pause(); v.replaceChildren(); v.removeAttribute('src'); v.load(); v.remove();
}

/** Maç başladı: görsel, tuval ve ışık bağlamı bellekten kalkar. Sıkışık dosyası (≤ 0,5 MB) elde kalır, dönüşte ağ beklenmez */
async function kahramanBirak() {
  birakFx();
  donguBirak();
  const el = $('girisKahraman');
  if (!el?.getAttribute('src')) return;
  if (!gorselAdres) try { gorselAdres = URL.createObjectURL(await (await fetch(el.currentSrc || el.src, { cache: 'force-cache' })).blob()); } catch { /* dönüşte ağdan gelir */ }
  if ($('app').classList.contains('giris-acik')) return;                 // bu arada dönüldü
  $('landingBattleWrap').classList.remove('kahramanli');
  el.removeAttribute('src');
  gorselIsi = null;
}

/** Maç bitti, giriş ya da salon birazdan gelecek: görsel önden çözülsün */
export function girisHazirla() { if (acildi) kahramanGoster(); }

/** Görsel ana ekranda, sunucu listesinde ve salonda görünür; yer seçiminde ve maçta harita görünür */
function sahneEsitle() {
  const app = $('app'), c = app.classList, panel = $('serverUi').classList.contains('active'), oyun = c.contains('mode-playing') && !panel;
  const acik = !oyun && !c.contains('in-deploy');
  if (acik !== c.contains('giris-acik')) c.toggle('giris-acik', acik);
  if (acik) { clearTimeout(birakan); birakan = 0; kahramanGoster(); }
  else if (oyun && !birakan) birakan = setTimeout(() => { if (!c.contains('giris-acik')) kahramanBirak(); }, 900);      // önce sönsün
  const sade = SADE.hasAttribute('data-sade') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (sade) { birakFx(); donguBirak(); } else { oynatFx(acik && !document.hidden); donguOynat(acik && !document.hidden); }
  // Görselin tam örttüğü harita boşuna çizilmesin; salonda çizilir: odanın haritası maç başlamadan ısınır
  store.scene?.ortulu?.(acik && !c.contains('in-lobby'));
  // Görünmeyen ekranın bitmeyen parıltısı da durur: maçta her karede yeniden biçem hesaplatıyordu
  for (const a of $('landingUi')?.getAnimations?.({ subtree: true }) || []) if (a.animationName) { if (acik && !panel) a.play(); else a.pause(); }
}
function izle() {
  if (izleyen) return;
  izleyen = true;
  const g = new MutationObserver(sahneEsitle), secim = { attributes: true, attributeFilter: ['class'] };
  g.observe($('app'), secim);
  g.observe($('serverUi'), secim);
  g.observe(SADE, { attributes: true, attributeFilter: ['data-sade'] });
  document.addEventListener('visibilitychange', sahneEsitle);
  sahneEsitle();
}

/** Kalite kademesi (perf.js). acik: süsler kapanır · filmsiz: sonraki açılışlarda film istenmez; ilk izleyiş yine de kesilmez */
export function sadeAyarla(acik, filmsiz) {
  SADE.toggleAttribute('data-sade', acik);
  sakla('vg_sade', filmsiz ? '2' : acik ? '1' : '0');
  if (filmsiz && G.gordu) filmBitti();
}

/** Düğmeler gelir, yükleme çubuğu gider */
function girisAc() {
  if (acildi) return;
  acildi = true;
  if (/\/acilis\./.test(kaynak)) sakla('vg_film', G.surum);
  const el = $('yukleme');
  el?.classList.add('bitti');
  $('app')?.classList.add('perde-acildi');
  izle();
  setTimeout(() => el?.remove(), 1100);
}

/** Harita hazır. Süren maça dönüldüyse giriş hiç gösterilmez */
export function perdeAc() {
  for (const k in PAY) ilerle(k, 1);
  yuklendi = true;
  yuklemeSonu = performance.now();
  if (film && !G.gordu && !document.hidden && !oyunda()) {
    if ($('yuklemeYazi')) $('yuklemeYazi').textContent = 'Her şey hazır';
    $('yukleme')?.classList.add('gecilir');
    return;
  }
  if (film) filmBitti(); else girisAc();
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
  const t0 = performance.now(), butce = document.hidden ? 50 : !yuklendi ? 14 : store.power?.q?.uploadMs ?? 6;      // açılışta filmi tarayıcı ayrı iş parçacığında oynatır: daha çok yazılabilir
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

// ---------------------------------------------------------------- önden indirme
// Girişte oyuncu düğmelere bakarken maçın dosyaları tek sıra, en düşük öncelikle önbelleğe iner. Ağ yavaşsa, veri tasarrufu açıksa ya da
// maç başladıysa durur. Sıra: oda önizlemeleri, kuşbakışı efektleri, komutanın gözü (yalnız masaüstü ve güçlü kademe; büyükten küçüğe).
const ISIT = {
  oda: 'continent_m6/spring_overview_s.webp continent_m3/spring_overview_s.webp continent_m2/spring_overview_s.webp',
  kus: 'fx/kus_madde.webp fx/kus_isik.webp fx/kus_yer.webp fx/kus_yer_n.webp fx/kab_koruma.webp fx/kab_koruma_n.webp fx/kab_nisan.webp fx/kab_nisan_n.webp fx/kab_emir.webp fx/kab_emir_n.webp',
  goz: 'fp/doga_nrm.webp fp/fp_rider.kfp fp/doga_base.webp fp/doga_set.kfp fp/unit_commander.kfp fp/prop_set.kfp fp/prop_nrm.webp fp/yama.webp fp/unit_knight.kfp fp/unit_soldier.kfp fp/unit_paladin.kfp fp/unit_archer.kfp fp/fp_rider_nrm.webp fp/unit_knight_nrm.webp fp/unit_commander_nrm.webp fp/prop_base.webp fp/unit_archer_nrm.webp fp/unit_soldier_nrm.webp',
};
/** Bu ana dek inen baytlardan hat hızı (Mbit/sn); her şey önbellekten geldiyse sonsuz */
function hatHizi(son = yuklemeSonu) {
  let bayt = 0;
  for (const e of performance.getEntriesByType('resource')) if (e.responseEnd <= son) bayt += e.transferSize || 0;
  return bayt < 1e6 ? Infinity : (bayt * 8) / 1000 / son;
}
const inen = new Set(), guclu = () => !IS_MOBILE && !SADE.hasAttribute('data-sade');
const ACILIS_MS = 25000;          // sayfanın açılışından bu yana: geçilirse giriş açılır, kalanı arkada sürer
/**
 * Maçta gereken her şey açılışta iner: birlik görüntüleri, efektler, komutanın gözünün betikleri ve dosyaları. Yavaş ağda ve süren
 * maça dönüşte beklenmez; o zaman eskisi gibi arkadan, sırayla gelirler. gozBetik: gözün modüllerini getiren işlev
 */
export async function hepsiniYukle(birlikler, gozBetik) {
  if (G.yavas || navigator.connection?.saveData || oyunda() || document.hidden || hatHizi(performance.now()) < 8) return;
  const bitis = new Promise((r) => setTimeout(r, Math.max(0, ACILIS_MS - performance.now())));
  let vakit = true;
  bitis.then(() => { vakit = false; });
  await Promise.race([bitis, (async () => {
    await birlikler();
    ilerle('birlik', 1, 'Donanım hazırlanıyor');
    // Efektlerin gölgelendiricileri işçide derlenir, takım burada kurulur: maça girerken ~0,55 sn'lik takılmaydı
    const s = store.scene, kaynak = s?._efektKaynaklari?.();
    if (kaynak) { await isit(kaynak); await kare(); s._warmAbilityFx(); await kare(); }
    const L = `${ISIT.kus} ${ISIT.oda} ${guclu() ? ISIT.goz : ''}`.trim().split(/\s+/), n = L.length;
    let i = 0, biten = 0;
    const al = async () => {
      while (vakit && i < n) {
        const ad = L[i++];
        if (i > n - 16 && guclu()) ilerle('dosya', biten / n, 'Komutan hazırlanıyor');
        try { const r = await fetch(`assets/${ad}`, { priority: 'low' }); await r.arrayBuffer(); if (r.ok) inen.add(ad); } catch { /* sonra yine istenir */ }
        ilerle('dosya', ++biten / (n + 1));
      }
    };
    await Promise.all([al(), al(), al(), al(), guclu() && gozBetik()]);
    ilerle('dosya', 1);
  })()]).catch(() => {});
}
export async function ondenIsit() {
  if (G.yavas || hatHizi() < 8 || !document.createElement('link').relList?.supports?.('prefetch')) return;
  for (const ad of `${ISIT.oda} ${ISIT.kus} ${guclu() ? ISIT.goz : ''}`.trim().split(/\s+/)) {
    if (inen.has(ad)) continue;
    while (document.hidden) await new Promise((r) => setTimeout(r, 1000));
    if ($('app').classList.contains('mode-playing') || navigator.connection?.saveData) return;
    await new Promise((ok) => {
      const l = document.createElement('link');
      l.rel = 'prefetch'; l.href = `assets/${ad}`;
      l.onload = l.onerror = () => { l.remove(); if (window.requestIdleCallback) requestIdleCallback(ok, { timeout: 1000 }); else setTimeout(ok, 50); };
      document.head.append(l);
    });
  }
}

filmKur();
