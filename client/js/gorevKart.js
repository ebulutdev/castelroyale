// Görev kartı: yeteneğin resmi, tek cümlesi, ayardan gelen sayıları. Kuşbakışında düğmenin sağında (heroBar.js), komutan gözünde
// Tab imleciyle yuvanın üstünde (fp/hud.js) açılır. Tek düğüm (#gorevKart, index.html) iki yere de taşınır. Görünüş: css/takim.css
import { store } from './store.js';
import { resimCiz } from './takim.js';
import { METIN, sayilar, alan, bekleme, etkilenecek } from './etki.js';

const cfg = (id) => store.config?.heroAbilities?.commander?.[id];
let K = null, evi = null, say = 0;
export const kartta = () => K?.id || null;

function kur() {
  const el = document.getElementById('gorevKart');
  if (!el) return false;
  const f = el.querySelector('footer');
  evi = [el.parentNode, el.nextSibling];
  K = { el, id: null, cv: el.querySelector('canvas'), ad: el.querySelector('header b'), tus: el.querySelector('kbd'), yazi: el.querySelector('p'), sayi: el.querySelector('ul'), alan: f.children[0], bek: f.children[1], say: f.children[2] };
  return true;
}

function ikili(el, ad, v) { el.textContent = v ? `${ad} ` : ''; if (v) { const b = document.createElement('b'); b.textContent = v; el.append(b); } }
function satir([v, ad]) { const li = document.createElement('li'), b = document.createElement('b'), i = document.createElement('i'); b.textContent = v; i.textContent = ad; li.append(b, i); return li; }

const ARA = 64;           // kart komutana bu kadar pikselden çok yaklaşmaz
function komutanYeri() {
  const u = store.units.find((v) => v.o === store.myPlayerId && v.t === 'commander');
  return u ? store.scene?.unitScreenPos?.(u.id) : null;
}

/** dugme: kartın yanında duracağı öğe · tus: tuşu · ust: true ise düğmenin üstünde açılır (komutan gözü) · kok: kartın içine konacağı öğe */
export function kartAc(id, { dugme, tus, kenar = dugme, ust = false, kok = null }) {
  const ab = cfg(id);
  if (!ab || !(K || kur())) return false;
  const yuva = kok || evi[0];
  if (K.el.parentNode !== yuva) yuva.append(K.el);
  if (K.id !== id) {
    K.id = id;
    K.ad.textContent = ab.label; K.tus.textContent = tus; K.yazi.textContent = METIN[id] || ab.desc || '';
    K.sayi.replaceChildren(...sayilar(id).map(satir));
    const a = alan(id);
    ikili(K.alan, a?.ad, a?.m); ikili(K.bek, ab.ult ? 'Hazır' : 'Bekleme', bekleme(id));
    K.say.textContent = ''; say = 0;
    resimCiz(K.cv, id);
  }
  // Yerleşim yalnız açılışta ölçülür; ekrandan taşmaz
  const r = dugme.getBoundingClientRect(), o = kenar.getBoundingClientRect(), y = yuva.getBoundingClientRect(), w = K.el.offsetWidth, h = K.el.offsetHeight;
  const kis = (v, en) => Math.round(Math.max(8, Math.min(en - 8, v)));
  let sol = kis((ust ? r.left + r.width / 2 - w / 2 : o.right + 14) - y.left, y.width - w), tepe = kis((ust ? r.top - h - 16 : r.top - 34) - y.top, y.height - h);
  // Kuşbakışında yerdeki önizleme komutanın çevresindedir: kart onu örtecekse dar ekranda altına (ya da üstüne), genişte yanına geçer
  const c = ust ? null : komutanYeri();
  if (c?.visible && c.x > sol - ARA && c.x < sol + w + ARA && c.y > tepe - ARA && c.y < tepe + h + ARA) {
    if (y.width >= 640) { if (c.x + ARA + w <= y.width - 8) sol = Math.round(c.x + ARA); }
    else if (c.y + ARA + h <= y.height - 8) tepe = Math.round(c.y + ARA);
    else if (c.y - ARA - 24 - h >= 8) tepe = Math.round(c.y - ARA - 24 - h);
  }
  K.el.style.left = `${sol}px`;
  K.el.style.top = `${tepe}px`;
  K.el.classList.add('on'); yuva.classList.add('kartli');
  return true;
}

export function kartKapa() {
  if (!K?.id) return;
  K.id = null; K.el.classList.remove('on'); K.el.parentNode.classList.remove('kartli');
}

/** Paketle çağrılır; kart açıkken üç pakette bir, şu an basılsa kaç askerin etkileneceği yenilenir */
export function kartCanli(hemen = false) {
  if (!K?.id || (!hemen && ++say % 3)) return;
  const e = etkilenecek(K.id), v = !e ? '' : e.n ? `${e.n} ${e.ad}` : `menzilde ${e.bizim ? 'asker' : 'düşman'} yok`;
  if (K.say.textContent !== v) { K.say.textContent = v; K.say.classList.toggle('dost', !!e?.bizim); }
}
