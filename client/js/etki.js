// Yeteneklerin sayısı ve süresi, iki bakışta ortak: görev kartının satırları (sunucu ayarından) ve sürmekte olan etkinin takibi.
// Takip olaylardan kurulur (main.js → etkiOlay, her paket); kare başına iş yoktur. Sayfa yenilenince ya da bağlantı kopup gelince olay
// kaçmıştır: süren etki askerin işaretinden (sw/ral/cr), yeteneğin beklemesinden ve sancağın bitişinden (std.until) geri kurulur (geriKur). Okuyanlar: heroBar.js (kayış), fp/hud.js (şerit), fp/eye.js.
import { store } from './store.js';
import { LX, LY } from './fp/coords.js';

const KIND = 'commander';
const cfg = (id) => store.config?.heroAbilities?.[KIND]?.[id];
const sayi = (v, k = 1) => (Math.round(v * 10 ** k) / 10 ** k).toString().replace('.', ',');
const yuzde = (v) => { const n = Math.round((v - 1) * 100); return `${n < 0 ? '−' : '+'}%${Math.abs(n)}`; };
const metre = (v) => `${sayi(v, v < 10 ? 1 : 0)} m`;

/** Yeteneğin adı (düğmede kısası), kartta tek cümlesi. Cümle sayı taşımaz: sayılar ayrı satırdadır ve ayardan gelir */
export const METIN = {
  warcry: 'Çevrendeki askerler kükrer: hızlı koşar, hızlı vururlar. Her devirdikleri düşman süreyi uzatır.',
  shieldwall: 'Çevrendeki askerler kalkanlarını dikip saf tutar. Oklar kalkanda kalır, darbeler hafifler.',
  quake: 'Yeri yarar: çevrendeki düşmanlar savrulur ve sersemler. Dibindekiler en ağırını yer.',
  rally: 'Çevrendeki askerler gösterdiğin hedefe hücum eder, ilk vuruşları ağır iner.',
  breach: 'Gösterdiğin yöne at sürersin; yolunda duran düşman havaya savrulur.',
  spear: 'Yıldırımlı mızrak gösterdiğin hattı deler, saplandığı yerde patlar.',
  banner: 'Sancağın dikildiği yerde dostların yaraları kapanır, daha az hasar alırlar.',
  doom: 'Yer üç dalgada yarılır. Ortadakiler en ağırını yer. Savaştıkça dolar.',
};

/** [değer, adı] ikilileri. Ayarda olmayan sayı yazılmaz */
export function sayilar(id) {
  const a = cfg(id), S = [];
  if (!a) return S;
  const ekle = (v, ad) => { if (v !== undefined && v !== null) S.push([v, ad]); };
  const var_ = (v, f) => (v === undefined ? undefined : f(v));
  const vurus = store.config.unitStats?.[KIND]?.dmg || 0, hasar = (k) => (vurus ? String(Math.round(vurus * k)) : `×${sayi(k)}`);
  switch (id) {
    case 'warcry': ekle(var_(a.atkSpeed, yuzde), 'vuruş hızı'); ekle(var_(a.moveSpeed, yuzde), 'yürüyüş'); ekle(var_(a.dur, (v) => `${sayi(v)} sn`), a.durMax ? `en çok ${sayi(a.durMax)}` : 'süre'); break;
    case 'shieldwall': ekle(var_(a.dmgTaken, yuzde), 'yakın vuruş'); ekle(var_(a.arrowTaken, yuzde), 'ok'); ekle(var_(a.dur, (v) => `${sayi(v)} sn`), 'süre'); break;
    case 'quake': ekle(var_(a.dmgMult, hasar), a.dmgOut ? `hasar, dışta ${hasar(a.dmgOut)}` : 'hasar'); ekle(var_(a.stagger, (v) => `${sayi(v)} sn`), 'sersem'); ekle(var_(a.struct, (v) => `%${Math.round(v * 100)}`), 'yapıya'); break;
    case 'rally': ekle(var_(a.firstHit, yuzde), 'ilk vuruş'); ekle(var_(a.moveSpeed, yuzde), 'koşu'); ekle(var_(a.dur, (v) => `${sayi(v)} sn`), 'süre'); break;
    case 'breach': ekle(var_(a.dmgMult, hasar), 'hasar'); ekle(var_(a.stagger, (v) => `${sayi(v)} sn`), 'sersem'); ekle(var_(a.rangeM, metre), 'atılış'); break;
    case 'spear': ekle(var_(a.dmg, String), 'hasar'); ekle(var_(a.blastDmg, String), 'patlama'); ekle(var_(a.rangeM, metre), 'menzil'); break;
    case 'banner': ekle(var_(a.heal, (v) => `+%${sayi(v * 100)}`), 'can, her sn'); ekle(var_(a.dmgTaken, yuzde), 'hasar'); ekle(var_(a.dur, (v) => `${sayi(v)} sn`), 'süre'); break;
    case 'doom': ekle(a.dmgMults?.map(hasar).join(' · '), 'hasar, içten dışa'); ekle(var_(a.staggers?.[0], (v) => `${sayi(v)} sn`), 'sersem'); break;
  }
  return S;
}

/** Etki alanı: { ad, m }. Yarıçaplı yetenekte daire, mızrakta saplandığı yerdeki patlama, yarmada açılan yolun eni */
export function alan(id) {
  const a = cfg(id);
  if (!a) return null;
  if (id === 'spear') return a.blastM ? { ad: 'Patlama eni', m: metre(a.blastM * 2) } : null;
  if (id === 'breach') return a.width ? { ad: 'Yolun eni', m: metre(a.width * 2 / LX) } : null;
  const m = a.radiusM || a.radiiM?.[a.radiiM.length - 1] || (a.radius ? a.radius / LX : 0);
  return m ? { ad: 'Yarıçap', m: metre(m) } : null;
}
export const bekleme = (id) => { const a = cfg(id); return !a ? '' : a.ult ? 'Dolunca' : `${a.cd} sn`; };

// ---------------------------------------------------------------- süren etkiler

const YENI = () => ({ bas: 0, bit: 0, sure: 1, say: 0, x: 0, y: 0, on: false, geri: false });
export const ETKI = { warcry: YENI(), shieldwall: YENI(), rally: YENI(), banner: YENI() };
export const SUREN = Object.keys(ETKI);
/** Şeritteki sayının adı: tekil/çoğul gerekmez. Dar kayışta kısası */
export const SAYAC = { warcry: 'asker coştu', shieldwall: 'darbe tutuldu', rally: 'asker hücumda', banner: 'asker iyileşiyor' };
export const SAYAC_KISA = { warcry: 'coştu', shieldwall: 'darbe', rally: 'hücumda', banner: 'iyileşiyor' };
/** Komutanımın son bağırışı (performans saati): göz düğmesi yazıyı örtmesin */
export const BAGIRIS = { at: -1e9 };
let oyun = null, paket = 0, kurulacak = 0;
const ISARET = { warcry: 'cr', shieldwall: 'sw', rally: 'ral' };

const dost = (o) => { const p = store.players, me = p?.[store.myPlayerId]; return o === store.myPlayerId || (!!me?.teamId && p[o]?.teamId === me.teamId); };
export const kalan = (e) => (e.on ? Math.max(0, e.bit - (store.elapsed || 0)) : 0);

/** Yeni bağlantı (main.js → applyContinentInit): bilinmeyen süren etkiler ilk paketlerden geri kurulur. Başka maçsa takip önce sıfırlanır */
export function etkiKur() { if (oyun !== store.continentId) { oyun = store.continentId; for (const id of SUREN) ETKI[id].on = false; } kurulacak = 4; }

/** Olayı görülmemiş ama süren etki. Yaşı beklemesinden: bekleme basınca başlar ve tam saniyeye yuvarlanıp gelir, ortası alınır */
function geriKur(id, h, t) {
  const s = ETKI[id], a = cfg(id);
  if (!a) return;
  if (id === 'banner') {
    const S = h.std;
    if (!S || S.until <= t) return;
    s.sure = a.dur; s.bit = S.until; s.bas = S.until - a.dur; s.x = S.x; s.y = S.y; s.say = 0; s.geri = false; s.on = true;
    return;
  }
  const n = isaretli(ISARET[id]), yas = a.cd - (h.ab?.[id] || 0) + 0.5;
  if (!n || yas > (a.durMax || a.dur) + 0.5) return;            // işaret var, bekleme eski: müttefikin duvarı ya da narası
  s.sure = a.dur; s.bas = t - yas; s.bit = Math.max(t + 0.3, s.bas + a.dur); s.say = id === 'shieldwall' ? 0 : n; s.geri = true; s.on = true;
}

/** main.js her pakette çağırır (iki bakışta da) */
export function etkiOlay(events) {
  const ben = store.myPlayerId, t = store.elapsed || 0;
  const duvar = ETKI.shieldwall;
  for (let i = 0; events && i < events.length; i++) {
    const e = events[i];
    if (e.type === 'arrowBlock') { if (duvar.on && benim(e.unitId)) duvar.say++; continue; }
    if (e.type === 'melee') { if (duvar.on && !dost(e.o) && duvarda(e)) duvar.say++; continue; }        // e.o: vuranın sahibi
    if (e.ownerId !== ben) continue;
    if (e.type === 'cast') { BAGIRIS.at = performance.now(); continue; }
    const s = ETKI[e.type];
    if (!s || !e.unitId) continue;
    BAGIRIS.at = performance.now();
    s.sure = e.dur || cfg(e.type)?.dur || 5; s.bas = t; s.bit = t + s.sure; s.say = e.count || 0; s.x = e.x; s.y = e.y; s.geri = false; s.on = true;
  }
  if (kurulacak) { kurulacak--; const h = store.players?.[ben]?.heroes?.[KIND]; if (h) for (const id of SUREN) if (!ETKI[id].on) geriKur(id, h, t); }
  const say = ++paket % 3 === 0;                 // asker sayısı üç pakette bir: çubuk her pakette kısalır, sayı bu kadar sık değişmez
  for (const id of SUREN) {
    const s = ETKI[id];
    if (!s.on) continue;
    if (say || !s.say) {
      if (id === 'warcry') { s.say = isaretli('cr'); if (s.say && t >= s.bit - 0.15 && t < s.bas + (cfg(id)?.durMax || s.sure)) s.bit = Math.min(s.bas + (cfg(id)?.durMax || s.sure), t + 0.5); }     // düşman devirdikçe uzar
      else if (id === 'rally') s.say = isaretli('ral') || s.say;
      else if (id === 'banner') s.say = yaninda(s.x, s.y, cfg(id)?.radiusM || 5);
    }
    if (s.geri) {                                // yarım saniyelik pay işaretle kapanır: işaret sönünce biter, sönmeden bitmez
      if (!isaretli(ISARET[id])) { s.on = false; continue; }
      if (t >= s.bit - 0.15 && id !== 'warcry') s.bit = t + 0.3;
    }
    if (t >= s.bit || (id === 'warcry' && t > s.bas + 0.6 && say && !s.say)) s.on = false;
  }
}

function benim(id) { const L = store.units; for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i].o === store.myPlayerId; return false; }
function isaretli(ad) { const L = store.units, me = store.myPlayerId; let n = 0; for (let i = 0; i < L.length; i++) if (L[i][ad] && L[i].o === me) n++; return n; }
/** Vuruşu yiyen, kalkan duvarındaki askerim mi. Ağır vuruşta hedef olayda yazar (v); ötekinde yerinden bulunur, pay koruma.js'teki 32 dünya pikselidir */
const PAY = 32 / 5;
function duvarda(e) {
  const L = store.units, me = store.myPlayerId;
  for (let i = 0; i < L.length; i++) {
    const u = L[i];
    if (!u.sw || u.o !== me) continue;
    if (e.v !== undefined) { if (u.id === e.v) return true; continue; }
    const dx = u.x - e.x1, dy = u.y - e.y1;
    if (dx * dx + dy * dy < PAY * PAY) return true;
  }
  return false;
}
function yaninda(x, y, m) {
  const L = store.units; let n = 0;
  for (let i = 0; i < L.length; i++) { const u = L[i], dx = (u.x - x) / LX, dy = (u.y - y) / LY; if (dx * dx + dy * dy <= m * m && dost(u.o)) n++; }
  return n;
}

const SALDIRI = new Set(['quake', 'doom', 'breach', 'spear']);
/** Şu an basılsa kaç asker etkilenir (kart açıkken, seyrek): dost yetenekte kendi askerlerin, saldırıda çevredeki düşman */
export function etkilenecek(id) {
  const a = cfg(id), komutan = store.units.find((u) => u.o === store.myPlayerId && u.t === KIND);
  if (!a || !komutan) return null;
  const m = a.radiusM || a.radiiM?.[a.radiiM.length - 1] || a.rangeM || a.radius / LX, bizim = !SALDIRI.has(id), L = store.units; let n = 0;
  for (let i = 0; i < L.length; i++) {
    const u = L[i], dx = (u.x - komutan.x) / LX, dy = (u.y - komutan.y) / LY;
    if ((bizim ? id !== 'rally' || u.id !== komutan.id : true) && dx * dx + dy * dy <= m * m && (bizim ? (id === 'rally' ? u.o === store.myPlayerId : dost(u.o)) : u.o !== store.myPlayerId && !dost(u.o))) n++;
  }
  return { n, bizim, ad: bizim ? 'askerin menzilde' : 'düşman menzilde' };
}
