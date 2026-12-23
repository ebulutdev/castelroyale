// Komutan çubuğu (#heroBar): can, yeniden doğuş sayacı ve iki yetenek düğmesi (F: nara, G: yarma).
import { store } from './store.js';
import { sfx, unlockAudio } from './sfx.js';

const $ = (id) => document.getElementById(id);
const KIND = 'commander';
let deps = null;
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
  if (h.ab?.[id] > 0) { sfx.deny?.(); return deps.toast(`${ab.label} ${h.ab[id]} sn sonra hazır`); }
  if (ab.type !== 'breach') return cast(id);
  if (quick && store.scene) {
    const p = store.scene.input.activePointer;
    const w = store.scene.cameras.main.getWorldPoint(p.x, p.y);
    return cast(id, w.x / deps.worldScale, w.y / deps.worldScale);
  }
  if (cancelAim()) return;
  deps.beforeAim();
  store.abilityAim = id;
  updateHeroBar();
  deps.toast('Dalış yönüne dokun', { dur: 2600 });
}

function cast(id, wx, wy) {
  store.abilityAim = null;
  deps.socket()?.emit('continent:heroAbility', { ability: id, wx, wy }, (res) => {
    if (res?.error) { sfx.deny?.(); deps.toast(res.error); }
    else { store.haptic('medium'); const h = mine(); if (h?.ab) h.ab[id] = Math.ceil(res.cd); }
    updateHeroBar();
  });
}

export function updateHeroBar() {
  const bar = $('heroBar');
  if (!bar) return;
  const h = mine();
  const out = store.mode !== 'playing' || !h || store.players?.[store.myPlayerId]?.eliminated;
  bar.classList.toggle('hidden', !!out);
  if (out) { store.abilityAim = null; return; }
  if (!h.alive && store.abilityAim) store.abilityAim = null;
  const u = heroUnit();
  const face = $('hbHero');
  face.classList.toggle('dead', !h.alive);
  face.style.setProperty('--hp', String(u ? Math.max(0, Math.min(1, u.hp / Math.max(1, u.mhp))) : 0));
  setNum(face, h.alive ? '' : String(h.respawnLeft ?? ''));
  for (const b of bar.querySelectorAll('[data-ability]')) {
    const id = b.dataset.ability, ab = cfg(id), left = h.ab?.[id] || 0;
    b.classList.toggle('cooling', left > 0 || !h.alive);
    b.classList.toggle('aiming', store.abilityAim === id);
    b.style.setProperty('--cd', String(ab ? Math.min(1, left / ab.cd) : 0));
    setNum(b, left > 0 ? String(left) : '');
  }
}
