// İlk maç rehberi (#guideCard): üç küçük adım, istenince atlanır. Yalnız hiç maç bitirmemiş oyuncuya görünür.
import { store } from './store.js';
import { sfx } from './sfx.js';

const KEY = 'kule_guide_done';
const $ = (id) => document.getElementById(id);
const OUTPOST = 17;
const me = () => store.players?.[store.myPlayerId];
const myOutposts = () => (store.structures || []).filter((s) => s.ownerId === store.myPlayerId && s.code === OUTPOST).length;

function nearestDen() {
  const h = store.continent?.zones?.[me()?.homeZoneId];
  if (!h) return null;
  return (store.wolfDens || []).filter((d) => !d.dead && d.hp > 0)
    .sort((a, b) => Math.hypot(a.wx - h.cx, a.wy - h.cy) - Math.hypot(b.wx - h.cx, b.wy - h.cy))[0] || null;
}
const STEPS = [
  { txt: 'Askerlerini seç: birine dokun ya da SEÇ ile kutu çiz.', done: () => store.selectedUnitIds.size > 0,
    show: () => { const h = store.continent?.zones?.[me()?.homeZoneId]; if (h) store.scene?.panToLogical?.(h.cx, h.cy); } },
  { txt: 'Seçiliyken bir kurt inine dokun: yıkarsan altın ve yemek kazanırsın.', done: () => store.guideAttacked,
    show: () => { const d = nearestDen(); if (d) store.scene?.panToLogical?.(d.wx, d.wy); } },
  { txt: 'Karakol kartını seçip boş bir komşu bölgeye kur: bölge senin olur.', done: () => myOutposts() > base,
    show: null },
];
let step = -1, base = 0, last = null;

const finished = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const markDone = () => { try { localStorage.setItem(KEY, '1'); } catch { /* yok */ } };

export function setupGuide() {
  $('guideSkip')?.addEventListener('click', () => { markDone(); hide(); });
  $('guideShow')?.addEventListener('click', () => STEPS[step]?.show?.());
  $('guideCard')?.addEventListener('pointerdown', (e) => e.stopPropagation());
}
const hide = () => { step = -1; last = null; $('guideCard')?.classList.add('hidden'); };

/** Maça girişte bir kez */
export function startGuide() {
  if (finished() || (store.profile?.matches_played || 0) > 0) return hide();
  step = 0; base = myOutposts(); store.guideAttacked = false;
}

/** HUD her yenilendiğinde */
export function updateGuide() {
  if (step < 0) return;
  if (store.mode !== 'playing' || me()?.eliminated) return hide();
  while (step < STEPS.length && STEPS[step].done()) { step++; if (step < STEPS.length) sfx.coin?.(); }
  if (step >= STEPS.length) { markDone(); hide(); store.onToast('Hazırsın! Bölge sayın arttıkça puanın artar.', { dur: 4200 }); return; }
  if (last === step) return;
  last = step;
  $('guideStep').textContent = `${step + 1}/${STEPS.length}`;
  $('guideText').textContent = STEPS[step].txt;
  $('guideShow').classList.toggle('hidden', !STEPS[step].show);
  $('guideCard').classList.remove('hidden');
}
