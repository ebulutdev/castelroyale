// Komutan çubuğu (#heroBar): can, yeniden doğuş sayacı ve yetenekler: 5 temel, 2 taktik, 1 ulti (tuşlar: fp/ability_contract.js → RTS_KEYS).
// Ulti beklemeyle değil savaştıkça dolar (players[].heroes.commander.ult). Telefonda her zaman, klavyede çevre boşsa ikinci basış ister.
// Yetenek ayarı sunucudan gelir (config.heroAbilities). ab.aim olan yetenek nişan ister: düğmeyle basınca haritaya dokunulur,
// tuşla basınca imlecin gösterdiği yer sayılır. Nişan sürerken önizlemeyi drawAim çizer (scene/combat.js → _drawAbilityAim çağırır).
import { store, IS_MOBILE } from './store.js';
import { sfx, unlockAudio } from './sfx.js';
import { ULT, ULT_MAX } from './fp/ability_contract.js';
import { LX, LY } from './fp/coords.js';
import { hostile } from './scene/nisan.js';

const $ = (id) => document.getElementById(id);
const KIND = 'commander';
const AIM_HINT = { dir: 'Yönü göster: haritaya dokun', target: 'Hedefe dokun: düşman, yapı ya da gidilecek yer' };
const ARM_MS = 2600;                // ultinin ikinci basışı için süre
let deps = null;
let armedAt = -1e9;                 // ultiye ilk basış anı
let warmed = null;                  // efektleri ısıtılmış sahne
let btns = null;                    // yetenek düğmeleri ve son yazılan değerleri: DOM'a yalnız değişen yazılır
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
    if (b.dataset.ability) pressAbility(b.dataset.ability);
    else focusHero();
  });
  btns = [...bar.querySelectorAll('[data-ability]')].map((el) => ({ el, id: el.dataset.ability, num: el.querySelector('.hb-num'), cooling: null, aiming: null, cd: null, text: null, ult: null }));
  store.castAbility = cast;
  store.cancelAbilityAim = cancelAim;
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

/** quick: klavyeden basıldığında yön imlecin gösterdiği yerdir */
export function pressAbility(id, { quick = false } = {}) {
  const ab = cfg(id), h = mine();
  if (!ab || !h) return;
  unlockAudio();
  if (!h.alive) { sfx.deny?.(); return deps.toast(`Baş Komutan ${h.respawnLeft || 0} sn sonra dönecek`); }
  if (id === ULT && !ultReady(ab, h)) return;
  if (h.ab?.[id] > 0) { sfx.deny?.(); return deps.toast(`${ab.label} ${h.ab[id]} sn sonra hazır`); }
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
  updateHeroBar();
  deps.toast(AIM_HINT[ab.aim] || 'Haritada bir yere dokun', { dur: 2600 });
}

/** Ulti dolu mu, bilerek mi basıldı? Değilse kısa bilgi verir */
function ultReady(ab, h) {
  const full = ab.ult || ULT_MAX, pct = Math.floor((h.ult || 0) / full * 100);
  if (pct < 100) { sfx.deny?.(); deps.toast(`${ab.label} %${pct} dolu`); return false; }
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
  deps.socket()?.emit('continent:heroAbility', { ability: id, wx, wy }, (res) => {
    if (res?.error) { sfx.deny?.(); deps.toast(res.error); }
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
  if (out) { store.abilityAim = null; warmed = null; return; }
  if (store.scene && warmed !== store.scene) { warmed = store.scene; warmed._warmAbilityFx?.(); }
  if (!h.alive && store.abilityAim) store.abilityAim = null;
  const u = heroUnit();
  const face = $('hbHero');
  face.classList.toggle('dead', !h.alive);
  face.style.setProperty('--hp', String(u ? Math.max(0, Math.min(1, u.hp / Math.max(1, u.mhp))) : 0));
  setNum(face, h.alive ? '' : String(h.respawnLeft ?? ''));
  const armed = performance.now() - armedAt < ARM_MS;
  for (const b of btns) {
    const ab = cfg(b.id), left = h.ab?.[b.id] || 0, cooling = left > 0 || !h.alive, aiming = store.abilityAim === b.id || (armed && b.id === ULT);
    const cd = left > 0 && ab?.cd ? Math.min(1, left / ab.cd) : 0;
    if (b.cooling !== cooling) { b.cooling = cooling; b.el.classList.toggle('cooling', cooling); }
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
}
