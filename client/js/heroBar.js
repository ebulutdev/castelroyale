// Komutan çubuğu (#heroBar): can, yeniden doğuş sayacı ve yetenekler: 5 temel, 2 taktik, 1 ulti (tuşlar: fp/ability_contract.js → RTS_KEYS).
// Ulti beklemeyle değil savaştıkça dolar (players[].heroes.commander.ult). Telefonda her zaman, klavyede çevre boşsa ikinci basış ister.
// Yetenek ayarı sunucudan gelir (config.heroAbilities). ab.aim olan yetenek nişan ister: düğmeyle basınca haritaya dokunulur,
// tuşla basınca imlecin gösterdiği yer sayılır. Nişan sürerken önizlemeyi drawAim çizer (scene/combat.js → _drawAbilityAim çağırır).
// Düğmenin üstüne gelince ya da uzun basınca görev kartı açılır ve store.abilityHint o yeteneğin adını taşır (haritadaki önizleme: scene/nisan.js).
// Etkisi süren yetenek kendi düğmesinin yanından kayış çıkarır: kalan süre ve etkilenen sayısı (etki.js). Görünüş: css/takim.css
import { store, IS_MOBILE } from './store.js';
import { sfx, unlockAudio } from './sfx.js';
import { ULT, ULT_MAX } from './fp/ability_contract.js';
import { LX, LY } from './fp/coords.js';
import { hostile } from './scene/nisan.js';
import { takimBoya } from './takim.js';
import { SAYAC, ETKI, kalan } from './etki.js';
import { kartAc, kartKapa, kartCanli, kartta } from './gorevKart.js';

const $ = (id) => document.getElementById(id);
const KIND = 'commander';
const BAS = IS_MOBILE ? 'dokun' : 'tıkla';
const AIM_HINT = { dir: `Yönü göster: haritaya ${BAS}`, target: `Hedefe ${BAS}: düşman, yapı ya da yer` };
const UST_MS = 130, UZUN_MS = 340;  // görev kartı: imleç bu kadar durunca, parmak bu kadar basınca
const ARM_MS = 2600;                // ultinin ikinci basışı için süre
let deps = null;
let armedAt = -1e9;                 // ultiye ilk basış anı
let warmed = null;                  // efektleri ısıtılmış sahne
let btns = null;                    // yetenek düğmeleri ve son yazılan değerleri: DOM'a yalnız değişen yazılır
let levha = null;                   // nişan levhasının parçaları
let kartT = 0, uzunBasildi = false;
let nisanda = null, kayisli = false, canQ = -1, canHal = '';
const cfg = (id) => store.config?.heroAbilities?.[KIND]?.[id];
const mine = () => store.players?.[store.myPlayerId]?.heroes?.[KIND];
/** Sayacı yalnız değişince yaz: aynı yazıyı yeniden atamak da DOM'u kirletir */
function setNum(el, v) { const n = el.querySelector('.hb-num'); if (n.textContent !== v) n.textContent = v; }
const heroUnit = () => (store.units || []).find((u) => u.o === store.myPlayerId && u.t === KIND);

export function setupHeroBar(d) {
  deps = d;
  const bar = $('heroBar');
  if (!bar) return;
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation(); b.blur?.();
    if (uzunBasildi) { uzunBasildi = false; return; }        // uzun basış kartı okumak içindi
    if (b.dataset.ability) pressAbility(b.dataset.ability);
    else focusHero();
  });
  btns = [...bar.querySelectorAll('[data-ability]')].map((el) => {
    const k = el.querySelector('.hb-kayis');
    return { el, id: el.dataset.ability, num: el.querySelector('.hb-num'), kor: el.querySelector('.md.s'), kayis: k && { say: k.children[0], sn: k.children[1], cubuk: k.children[2], q: -1, s: -1, n: -1 }, suren: false, cooling: null, aiming: null, cd: null, text: null, ult: null };
  });
  kartBagla();
  const l = $('nisanLevha');
  if (l) {
    levha = { el: l, ad: l.querySelector('b'), yazi: l.querySelector('p span') };
    l.addEventListener('pointerdown', (e) => e.stopPropagation());
    l.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); e.currentTarget.blur(); cancelAim(); });
  }
  addEventListener('resize', ustYer);
  store.castAbility = cast;
  store.cancelAbilityAim = cancelAim;
}

// ---------------------------------------------------------------- görev kartı

function kartBagla() {
  for (const b of btns) {
    b.el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') bekle(b, UST_MS); });
    b.el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' || !uzunBasildi) kapat(); });
    b.el.addEventListener('focus', () => { if (b.el.matches(':focus-visible')) bekle(b, 0); });
    b.el.addEventListener('blur', kapat);
    b.el.addEventListener('pointerdown', (e) => { uzunBasildi = false; if (e.pointerType !== 'mouse') bekle(b, UZUN_MS, true); });
    for (const t of ['pointerup', 'pointercancel']) b.el.addEventListener(t, (e) => { if (e.pointerType !== 'mouse') kapat(); });
    b.el.addEventListener('contextmenu', (e) => e.preventDefault());     // telefonda uzun basış menü açmasın
  }
}

function bekle(b, ms, dokunma = false) {
  clearTimeout(kartT);
  // Kart zaten açıkken komşu düğmeye geçiş beklemez
  kartT = setTimeout(() => {
    if (store.abilityAim || !kartAc(b.id, { dugme: b.el, kenar: $('heroBar'), tus: b.el.querySelector('kbd').textContent })) return;
    if (dokunma) { uzunBasildi = true; store.haptic?.('light'); }
    store.abilityHint = b.id;
    kartCanli(true);
    ustYer();
  }, kartta() ? 0 : ms);
}

function kapat() {
  clearTimeout(kartT);
  if (store.abilityHint) store.abilityHint = null;
  if (!kartta()) return;
  kartKapa();
  ustYer();
}

const HABER = 86;                   // haber şeridinin üç satırı (px)
/** Üst ortadaki yazıların yeri: uyarı ve haber nişan levhasının altına iner, haber görev kartının yanındaki boşluğa kayar.
 *  Yalnız levha, kart ya da ekran değişince ölçülür */
function ustYer() {
  const n = $('news'), t = $('toast');
  if (!n || !t) return;
  const lev = nisanda && levha ? Math.max(0, levha.el.offsetTop + levha.el.offsetHeight - t.offsetTop + 4) : 0;
  t.style.setProperty('--lev', `${lev}px`); n.style.setProperty('--lev', `${lev}px`);
  let nx = 0, nw = 0;
  const k = kartta() && $('gorevKart'), ust = n.offsetTop;
  if (k) {
    const en = innerWidth, x0 = k.offsetLeft, x1 = x0 + k.offsetWidth, orta = en / 2;
    if (k.offsetTop < ust + HABER && k.offsetTop + k.offsetHeight > ust && x0 < orta + 150 && x1 > orta - 150) {
      const a = $('heroBar').getBoundingClientRect().right + 10, d = ($('warbandRail')?.getBoundingClientRect().left || en) - 10, sol = x0 - 14 - a, sag = d - x1 - 14;
      nw = Math.max(sol, sag);
      if (nw >= 200) nx = Math.round((sol > sag ? a + sol / 2 : d - sag / 2) - orta);
      else { nw = 0; k.style.top = `${ust + HABER}px`; }              // dikey telefon: yanda yer yok, kart haberin altından başlar
    }
  }
  n.style.setProperty('--nx', `${nx}px`);
  if (nw) n.style.setProperty('--nw', `${Math.round(nw)}px`); else n.style.removeProperty('--nw');
}

/** Nişan levhası, basılı düğme ve kart tek yerden: nişan başlayınca kart kapanır, levha iner */
function nisanYaz() {
  const id = store.abilityAim || null;
  if (nisanda === id) return;
  nisanda = id;
  $('app')?.classList.toggle('nisanda', !!id);
  if (!levha) return;
  if (id) {
    const ab = cfg(id);
    kapat();
    levha.el.dataset.ability = id; levha.ad.textContent = ab?.label || ''; levha.yazi.textContent = AIM_HINT[ab?.aim] || `Haritada bir yere ${BAS}`;
  }
  levha.el.classList.toggle('on', !!id);
  ustYer();
}

function focusHero() {
  const u = heroUnit();
  if (!u) return deps.toast('Baş Komutan şu an savaş alanında değil');
  store.selectedUnitIds.clear();
  store.selectedUnitIds.add(u.id);
  sfx.select?.();
  deps.refreshSelection();
  store.scene?.panToLogical?.(u.x, u.y);
}

export function cancelAim() {
  if (!store.abilityAim) return false;
  store.abilityAim = null;
  updateHeroBar();
  return true;
}

/** Basışın karşılığı aynı karede: madalyon çöker ve bir an kızarır. Sunucunun yanıtı beklenmez */
function bas(id) {
  const b = btns?.find((o) => o.id === id);
  if (!b) return;
  b.el.animate([{ transform: 'translateY(3px) scale(.84)' }, { transform: 'translateY(2px) scale(.88)', offset: 0.35 }, { transform: 'scale(1.05)', offset: 0.7 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  if (id !== ULT) b.kor.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 480, easing: 'ease-out' });
}
/** Basılamıyor: madalyon sarsılır */
function olmaz(id) {
  btns?.find((o) => o.id === id)?.el.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 220 });
  sfx.deny?.();
}

/** quick: klavyeden basıldığında yön imlecin gösterdiği yerdir */
export function pressAbility(id, { quick = false } = {}) {
  const ab = cfg(id), h = mine();
  if (!ab || !h) return;
  unlockAudio();
  if (!h.alive) { olmaz(id); return deps.toast(`Baş Komutan ${h.respawnLeft || 0} sn sonra dönecek`); }
  if (id === ULT && !ultReady(ab, h)) return;
  if (h.ab?.[id] > 0) { olmaz(id); return deps.toast(`${ab.label} ${h.ab[id]} sn sonra hazır`); }
  if (!ab.aim) return cast(id);
  if (quick && store.scene) {
    const p = store.scene.input.activePointer;
    const w = store.scene.cameras.main.getWorldPoint(p.x, p.y);
    return cast(id, w.x / deps.worldScale, w.y / deps.worldScale);
  }
  const same = store.abilityAim === id;
  if (cancelAim() && same) return;                 // aynı düğmeye ikinci basış vazgeçer, başka düğme nişanı değiştirir
  deps.beforeAim();
  store.abilityAim = id;
  sfx.select?.();
  updateHeroBar();
}

/** Ulti dolu mu, bilerek mi basıldı? Değilse kısa bilgi verir */
function ultReady(ab, h) {
  const full = ab.ult || ULT_MAX, pct = Math.floor((h.ult || 0) / full * 100);
  if (pct < 100) { olmaz(ULT); deps.toast(`${ab.label} %${pct} dolu`); return false; }
  const now = performance.now(), foe = foeNear(ab.radiiM?.[ab.radiiM.length - 1] || 10);
  if ((foe && !IS_MOBILE) || now - armedAt < ARM_MS) { armedAt = -1e9; return true; }
  armedAt = now;
  setTimeout(updateHeroBar, ARM_MS + 30);
  deps.toast(foe ? `${ab.label}: bir kez daha dokun` : `Yakında düşman yok. Yine de vurmak için bir daha ${IS_MOBILE ? 'dokun' : 'bas'}`, { dur: ARM_MS });
  updateHeroBar();
  return false;
}

/** Komutanın çevresindeki m metrelik yer dairesinde düşman birim, yapı ya da in var mı */
function foeNear(m) {
  const u = heroUnit();
  if (!u) return false;
  const inside = (x, y, pad) => Math.hypot((x - u.x) / LX, (y - u.y) / LY) <= m + pad;
  for (const o of store.units || []) if (hostile(o.o) && inside(o.x, o.y, 0)) return true;
  for (const s of store.structures || []) {
    if (!hostile(s.ownerId)) continue;
    const o = s.code >= 11 && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o;
    if (inside((gx - gy) * Math.SQRT1_2 * LX, (gx + gy) * Math.SQRT1_2 * LY, 1)) return true;
  }
  for (const d of store.wolfDens || []) if (!d.dead && inside(d.wx, d.wy, 1.5)) return true;
  return false;
}

function cast(id, wx, wy) {
  store.abilityAim = null;
  bas(id);
  deps.socket()?.emit('continent:heroAbility', { ability: id, wx, wy }, (res) => {
    if (res?.error) { olmaz(id); deps.toast(res.error); }
    else if (res?.ok) {
      store.haptic('medium');
      const h = mine();
      if (h?.ab && res.cd > 0) h.ab[id] = Math.ceil(res.cd);
      if (id === 'rally' && res.count) deps.toast(`${res.count} asker hücuma kalktı`, { dur: 1800 });
    }
    updateHeroBar();
  });
}

export function updateHeroBar() {
  const bar = $('heroBar');
  if (!bar) return;
  const h = mine();
  const out = store.mode !== 'playing' || !h || store.players?.[store.myPlayerId]?.eliminated;
  bar.classList.toggle('hidden', !!out);
  if (out) { store.abilityAim = null; warmed = null; kapat(); nisanYaz(); return; }
  takimBoya(store.players[store.myPlayerId].color);
  if (store.scene && warmed !== store.scene) { warmed = store.scene; warmed._warmAbilityFx?.(); }
  if (!h.alive && store.abilityAim) store.abilityAim = null;
  nisanYaz();
  const u = heroUnit();
  const face = $('hbHero');
  const can = u ? Math.max(0, Math.min(1, u.hp / Math.max(1, u.mhp))) : 0, q = Math.round(can * 60), hal = !h.alive ? 'dead' : can < 0.28 ? 'son' : can < 0.55 ? 'az' : '';
  if (canQ !== q) { canQ = q; face.style.setProperty('--hp', String(q / 60)); }
  if (canHal !== hal) { if (canHal) face.classList.remove(canHal); if (hal) face.classList.add(hal); canHal = hal; }
  setNum(face, h.alive ? '' : String(h.respawnLeft ?? ''));
  kartCanli();
  let kayis = false;
  const armed = performance.now() - armedAt < ARM_MS;
  for (const b of btns) {
    const ab = cfg(b.id), left = h.ab?.[b.id] || 0, cooling = left > 0 || !h.alive, aiming = store.abilityAim === b.id || (armed && b.id === ULT);
    const cd = left > 0 && ab?.cd ? Math.min(1, left / ab.cd) : 0;
    if (b.cooling !== cooling) {
      if (b.cooling && !cooling) hazir(b);
      b.cooling = cooling; b.el.classList.toggle('cooling', cooling);
    }
    if (b.kayis) kayis = kayisYaz(b) || kayis;
    if (b.aiming !== aiming) { b.aiming = aiming; b.el.classList.toggle('aiming', aiming); }
    if (b.cd !== cd) { b.cd = cd; b.el.style.setProperty('--cd', String(cd)); }
    let text = left > 0 ? String(left) : '';
    if (b.id === ULT) {
      const pct = Math.min(100, Math.floor((h.ult || 0) / (ab?.ult || ULT_MAX) * 100));
      if (b.ult !== pct) { b.ult = pct; b.el.style.setProperty('--ult', String(pct / 100)); b.el.classList.toggle('full', pct >= 100); }
      if (pct < 100) text = `%${pct}`;
    }
    if (b.text !== text) { b.text = text; b.num.textContent = text; }
  }
  if (kayisli !== kayis) { kayisli = kayis; bar.classList.toggle('kayisli', kayis); }
}

/** Bekleme bitti: madalyon bir kez kızarıp söner */
function hazir(b) {
  b.kor.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 950, easing: 'ease-out' });
  b.el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.3 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
}

/** Süren etki: kayışın demiri kısalır, sayı değişince yazılır. → kayış dışarıda mı */
function kayisYaz(b) {
  const e = ETKI[b.id], k = b.kayis, on = e.on;
  if (b.suren !== on) { b.suren = on; b.el.classList.toggle('suren', on); if (on) k.q = k.s = k.n = -1; }
  if (!on) return false;
  const left = kalan(e), q = Math.round(Math.min(1, left / e.sure) * 100), s = Math.ceil(left);
  if (k.q !== q) { k.q = q; k.cubuk.style.setProperty('--kal', String(q / 100)); }
  if (k.s !== s) { k.s = s; k.sn.textContent = `${s} sn`; }
  if (k.n !== e.say) { k.n = e.say; k.say.textContent = `${e.say} ${SAYAC[b.id]}`; }
  return true;
}
