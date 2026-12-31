// Savaş takımının boyası: tunç madalyonlar (assets/ui/gosterim/takim.webp), birlik şeridinin askerleri (kadro.webp), görev kartının
// resimleri ve inşa destesinin yapıları. Kumaş yerleri maçın başında bir kez oyuncunun krallık rengine boyanır; sonrasında çalışan
// hiçbir şey yoktur. Kaynak: art/ui/gosterim.py (madalyon, asker, resim) · assets/cards ve assets/sprites (yapılar, mavi kumaşlı)
import { IS_MOBILE } from './store.js';
import { METIN } from './etki.js';
import { sor } from './acilis.js';

const DIZIN = 'assets/ui/gosterim/';
const SOLUK = 1.12;                  // kumaş açık gri pişti: rengin kendisi kadar canlı çıksın
let renk = '', sira = 0;
const adres = {};                    // CSS değişkeni → boyanmış sayfanın adresi
const resimler = new Map();          // ad → Promise<ImageBitmap | HTMLImageElement>
const boyali = new Map();            // yetenek → boyanmış tuval (en çok sekiz küçük resim)

function yukle(ad) {
  if (!resimler.has(ad)) {
    const im = new Image();
    im.src = `${DIZIN}${ad}.webp`;
    resimler.set(ad, im.decode().then(() => im, (e) => { resimler.delete(ad); throw e; }));
  }
  return resimler.get(ad);
}

function acik(css) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(css || '');
  if (!m) return css || '#4ca4ff';
  const c = m.slice(1).map((h) => parseInt(h, 16)), en = Math.max(...c, 1), k = Math.min(255 / en, SOLUK * Math.max(1, 150 / en));
  return `rgb(${c.map((v) => Math.round(v * k)).join(',')})`;
}

/** taban + maske → maskenin içi krallık renginde yeni tuval */
function boya(taban, maske, w, h) {
  const a = document.createElement('canvas'), b = document.createElement('canvas');
  a.width = b.width = w; a.height = b.height = h;
  const g = a.getContext('2d'), k = b.getContext('2d');
  k.drawImage(taban, 0, 0, w, h);
  k.globalCompositeOperation = 'multiply'; k.fillStyle = acik(renk); k.fillRect(0, 0, w, h);
  k.globalCompositeOperation = 'destination-in'; k.drawImage(maske, 0, 0, w, h); k.drawImage(taban, 0, 0, w, h);
  g.drawImage(taban, 0, 0, w, h); g.drawImage(b, 0, 0);
  b.width = b.height = 0;
  return a;
}

/** Boyanmış sayfayı CSS değişkenine takar; çözülmeden takılırsa düğmeler bir an boş kalırdı */
function sayfaBoya(ad, degisken, n) {
  const tam = (x) => new URL(`${DIZIN}${x}.webp`, document.baseURI).href;
  // Ayrı iş parçacığında boyanır; işçi yapamazsa (eski tarayıcı) burada
  return sor('boya', { taban: tam(ad), maske: tam(`${ad}_m`), renk: acik(renk) }).then((g) => URL.createObjectURL(g.blob))
    .catch(() => Promise.all([yukle(ad), yukle(`${ad}_m`)]).then(([t, m]) => adresle(boya(t, m, t.naturalWidth, t.naturalHeight)))).then((yeni) => {
    if (!yeni) return;
    const im = new Image();
    im.src = yeni;
    return im.decode().catch(() => {}).then(() => {
      if (n !== sira) return URL.revokeObjectURL(yeni);
      document.documentElement.style.setProperty(degisken, `url("${yeni}")`);
      if (adres[degisken]) URL.revokeObjectURL(adres[degisken]);
      adres[degisken] = yeni;
    });
  });
}
const adresle = (c) => new Promise((ok) => c.toBlob((b) => { c.width = c.height = 0; ok(b ? URL.createObjectURL(b) : ''); }));

/** Krallık rengi değişince (maç başı) takımı boya. CSS bunu var(--takim) ve var(--kadro) ile okur; hazır olana dek boyasızı görünür */
export function takimBoya(css) {
  if (!css || css === renk) return;
  renk = css; boyali.clear();
  const n = ++sira;
  sayfaBoya('takim', '--takim', n).catch(() => {}).then(() => sayfaBoya('kadro', '--kadro', n)).catch(() => {}).then(() => {
    if (n !== sira) return;
    bosta(() => yapiSirada(n, [...yapilar.keys()]));
    if (!IS_MOBILE) bosta(() => resimIsit(n, 0));
  });
}

// ---------------------------------------------------------------- yapılar: mavi pişmiş resim krallık rengine döner

const YAPI_EN = 240;                 // destede 92 piksel durur; iki kat çözünürlük yeter
const yapilar = new Map();           // mavi resmin adresi → boyanmış adresi ('' = henüz yok)
let dinle = null;
const MAVI = /_blue|wall_stone/;      // taş duvarın külahları da mavidir
const ADRES = /url\(['"]?([^'")]+)['"]?\)/g;

/** CSS arka planındaki mavi yapıların yerine boyanmışlarını koyar; boyanmamışsa kendisi kalır ve sıraya girer */
export const takimZemin = (bg) => bg.replace(ADRES, (hep, u) => { const b = takimAdres(u); return b === u ? hep : `url("${b}")`; });
export function takimAdres(u) {
  if (!MAVI.test(u)) return u;
  if (!yapilar.has(u)) { yapilar.set(u, ''); if (renk) { const n = sira; bosta(() => yapiSirada(n, [u])); } }
  return yapilar.get(u) || u;
}
/** Yeni boyanan yapı olunca çağrılır (inşa destesi ve gelişim kartı kendini yeniler) */
export function yapiDinle(fn) { dinle = fn; }

/** Boş anlarda birer birer: tek resim ~3 ms */
function yapiSirada(n, L, eski = []) {
  const u = L.shift();
  if (n !== sira) return;
  if (!u) { dinle?.(); return eski.forEach((x) => URL.revokeObjectURL(x)); }      // önce ekran yenisine geçer, sonra eskiler bırakılır
  const im = new Image();
  im.src = u;
  im.decode().then(() => adresle(yapiBoya(im))).then((y) => {
    if (n !== sira || !y) { if (y) URL.revokeObjectURL(y); return; }
    if (yapilar.get(u)) eski.push(yapilar.get(u));
    yapilar.set(u, y);
  }).catch(() => {}).then(() => bosta(() => yapiSirada(n, L, eski)));
}

const ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Haritadaki takım gölgelendiricisinin (scene/base.js, yapı dalı) aynısı: yalnız mavi kumaş, kiremit ve sancak döner; taş ve ahşap kalır */
function yapiBoya(im) {
  const k = Math.min(1, YAPI_EN / im.naturalWidth), c = document.createElement('canvas');
  c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
  const D = g.getImageData(0, 0, c.width, c.height), P = D.data, m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(renk);
  if (!m) return c;
  const [tr, tg, tb] = m.slice(1).map((h) => parseInt(h, 16) / 255), tV = Math.max(tr, tg, tb), tC = tV - Math.min(tr, tg, tb), tS = tV ? tC / tV : 0;
  const tH = !tC ? 0 : tV === tr ? ((tg - tb) / tC + 6) % 6 : tV === tg ? (tb - tr) / tC + 2 : (tr - tg) / tC + 4;
  const f = (n) => { const q = (n + tH) % 6; return Math.max(0, Math.min(1, q, 4 - q)); }, fr = f(5), fg = f(3), fb = f(1);      // hsv → rgb: v − v·s·f
  const doy = Math.max(0.04, Math.min(1.25, tS / 0.7)), par = 0.84 + 0.36 * tV;
  for (let i = 0; i < P.length; i += 4) {
    if (P[i + 3] < 2 || P[i + 2] <= P[i]) continue;
    const r = P[i] / 255, y = P[i + 1] / 255, b = P[i + 2] / 255, v = Math.max(r, y, b), d = v - Math.min(r, y, b);
    const h = (v === b ? (r - y) / d + 4 : (b - r) / d + 2) / 6, s = d / v;      // kırmızı en büyük olamaz (b > r)
    const isik = ss(0.26, 0.56, v), w = (1 - ss(0.085, 0.148, Math.abs(h - 0.605))) * ss(0.52 - 0.44 * isik, 0.72 - 0.51 * isik, s) * ss(0.025, 0.11, b - Math.max(r, y * 0.94)) * ss(0.05, 0.13, b - r);
    if (w <= 0) continue;
    const S = Math.min(0.9, s ** 0.68 * doy), V = Math.min(1, v * par);
    P[i] += ((V - V * S * fr) * 255 - P[i]) * w; P[i + 1] += ((V - V * S * fg) * 255 - P[i + 1]) * w; P[i + 2] += ((V - V * S * fb) * 255 - P[i + 2]) * w;
  }
  g.putImageData(D, 0, 0);
  return c;
}

function resim(id) {
  if (boyali.has(id)) return Promise.resolve(boyali.get(id));
  const n = sira;
  return Promise.all([yukle(`r_${id}`), yukle(`r_${id}_m`)]).then(([t, m]) => {
    if (n === sira && boyali.has(id)) return boyali.get(id);
    const c = boya(t, m, t.naturalWidth, t.naturalHeight);
    if (n === sira) boyali.set(id, c);
    return c;
  });
}

// Kart resimleri maç başında boş anlarda birer birer boyanır: ilk açılışta kare düşmesin (telefonda istenince)
const bosta = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 200);
const SIRA = Object.keys(METIN);
function resimIsit(n, i) {
  if (n !== sira || i >= SIRA.length) return;
  resim(SIRA[i]).catch(() => {}).then(() => bosta(() => resimIsit(n, i + 1)));
}

/** Görev kartının resmini tuvale çiz. Çizilene dek kart başka yeteneğe dönmüşse çizmez */
export function resimCiz(cv, id) {
  cv.dataset.id = id;
  const koy = (r) => { if (cv.dataset.id === id) cv.getContext('2d').drawImage(r, 0, 0, cv.width, cv.height); };
  if (boyali.has(id)) koy(boyali.get(id));
  else resim(id).then(koy, () => {});
}
