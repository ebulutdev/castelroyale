// Komutan çubuğu (#heroBar): can, yeniden doğuş sayacı ve beş yetenek düğmesi (tuşlar main.js'te: F H T Y G).
// Yetenek ayarı sunucudan gelir (config.heroAbilities). ab.aim olan yetenek nişan ister: düğmeyle basınca haritaya dokunulur,
// tuşla basınca imlecin gösterdiği yer sayılır. Nişan sürerken önizlemeyi drawAim çizer (scene/combat.js → _drawAbilityAim çağırır).
import { store, IS_MOBILE } from './store.js';
import { sfx, unlockAudio } from './sfx.js';

const $ = (id) => document.getElementById(id);
const KIND = 'commander';
const AIM_HINT = { dir: 'Dalış yönüne dokun', target: 'Hedefe dokun: düşman, yapı ya da gidilecek yer' };
const LX = 13.5765, LY = 9.6;       // 1 hücre = kaç mantıksal birim (fp/coords.js ile aynı)
let deps = null;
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
  btns = [...bar.querySelectorAll('[data-ability]')].map((el) => ({ el, id: el.dataset.ability, num: el.querySelector('.hb-num'), cooling: null, aiming: null, cd: null, text: null }));
  store.castAbility = cast;
  store.drawAbilityAim = drawAim;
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

function cast(id, wx, wy) {
  store.abilityAim = null;
  deps.socket()?.emit('continent:heroAbility', { ability: id, wx, wy }, (res) => {
    if (res?.error) { sfx.deny?.(); deps.toast(res.error); }
    else if (res?.ok) {
      store.haptic('medium');
      const h = mine();
      if (h?.ab) h.ab[id] = Math.ceil(res.cd);
      if (id === 'rally') deps.toast(`${res.count} asker hücuma kalktı`, { dur: 1800 });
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
  if (out) { store.abilityAim = null; return; }
  if (!h.alive && store.abilityAim) store.abilityAim = null;
  const u = heroUnit();
  const face = $('hbHero');
  face.classList.toggle('dead', !h.alive);
  face.style.setProperty('--hp', String(u ? Math.max(0, Math.min(1, u.hp / Math.max(1, u.mhp))) : 0));
  setNum(face, h.alive ? '' : String(h.respawnLeft ?? ''));
  for (const b of btns) {
    const ab = cfg(b.id), left = h.ab?.[b.id] || 0, cooling = left > 0 || !h.alive, aiming = store.abilityAim === b.id;
    const cd = ab ? Math.min(1, left / ab.cd) : 0;
    if (b.cooling !== cooling) { b.cooling = cooling; b.el.classList.toggle('cooling', cooling); }
    if (b.aiming !== aiming) { b.aiming = aiming; b.el.classList.toggle('aiming', aiming); }
    if (b.cd !== cd) { b.cd = cd; b.el.style.setProperty('--cd', String(cd)); }
    const text = left > 0 ? String(left) : '';
    if (b.text !== text) { b.text = text; b.num.textContent = text; }
  }
}

// ---------------------------------------------------------------- nişan önizlemesi (dünya pikseli = mantıksal × worldScale)

const hostile = (o) => o === 'wild' || (o !== store.myPlayerId && store.players?.[o]?.teamId !== store.players?.[store.myPlayerId]?.teamId);
const hit = { x: 0, y: 0, r: 0, on: false };
/** Sunucunun seçeceği hedef (abilities.js → targetAt ile aynı kural): noktaya en yakın düşman birim, yapı ya da in */
function snap(scene, x, y, pick) {
  const S = deps.worldScale;
  let best = pick * S;
  hit.x = x; hit.y = y; hit.r = 0; hit.on = false;
  const take = (px, py, body, r) => {
    const gap = Math.max(0, Math.hypot(px - x, py - y) - body * S);
    if (gap >= best && !(gap === 0 && !hit.on)) return;
    best = gap; hit.x = px; hit.y = py; hit.r = r * S; hit.on = true;
  };
  for (const u of scene.unitSprites.values()) if (hostile(u.ownerId)) take(u.curX, u.curY, store.unitStats?.[u.kind]?.rad || 7, 11);
  for (const s of store.structures || []) {
    if (!hostile(s.ownerId)) continue;
    const o = s.code >= 11 && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o, r = s.code === 99 ? 23 : o ? 15.5 : 9.5;
    take((gx - gy) * Math.SQRT1_2 * LX * S, (gx + gy) * Math.SQRT1_2 * LY * S, r, r + 5);
  }
  for (const d of store.wolfDens || []) if (!d.dead) take(d.wx * S, d.wy * S, 22, 27);
  return hit;
}

/** Nişan alınan yeteneğin önizlemesi. scene: BlitzScene, g: dünya koordinatlı çizim (QuadGfx) */
export function drawAim(scene, g) {
  const ab = cfg(store.abilityAim);
  let h = null;
  for (const u of scene.unitSprites.values()) if (u.heroic && u.ownerId === store.myPlayerId) { h = u; break; }
  if (!ab || !h) return;
  const S = deps.worldScale, cam = scene.cameras.main, inv = Math.max(1, Math.min(4, 1 / cam.zoom)), R = ab.range * S;
  const p = scene.input.activePointer, wp = cam.getWorldPoint(p.x, p.y);
  const d = Math.hypot(wp.x - h.curX, wp.y - h.curY) || 1, dx = (wp.x - h.curX) / d, dy = (wp.y - h.curY) / d;

  if (ab.aim === 'dir') {                                   // dalış: menzil halkası ve imlece doğru şerit
    g.lineStyle(1.6 * inv, 0xfcd34d, 0.55).strokeCircle(h.curX, h.curY, R);
    if (IS_MOBILE) return;
    const w = ab.width * S, ax = h.curX - dy * w, ay = h.curY + dx * w, bx = h.curX + dy * w, by = h.curY - dx * w;
    g.fillStyle(0xfcd34d, 0.18).fillTriangle(ax, ay, ax + dx * R, ay + dy * R, bx + dx * R, by + dy * R);
    g.fillTriangle(ax, ay, bx + dx * R, by + dy * R, bx, by);
    g.lineStyle(2.4 * inv, 0xfcd34d, 0.9).lineBetween(h.curX, h.curY, h.curX + dx * R, h.curY + dy * R);
    return;
  }

  // Boru: sesi duyan askerler işaretlenir, imleç hedefe yapışır
  const hear = ab.radius * S;
  g.lineStyle(1.3 * inv, 0xead7ad, 0.35).strokeCircle(h.curX, h.curY, R);
  g.lineStyle(1.6 * inv, 0xfcd34d, 0.6).strokeCircle(h.curX, h.curY, hear);
  g.lineStyle(1.8 * inv, 0xfcd34d, 0.9);
  for (const u of scene.unitSprites.values()) {
    if (u.ownerId !== store.myPlayerId || u.heroic || Math.hypot(u.curX - h.curX, u.curY - h.curY) > hear) continue;
    g.strokeEllipse(u.curX, u.curY, 74, 52);
  }
  if (IS_MOBILE) return;
  const far = Math.min(d, R), T = snap(scene, h.curX + dx * far, h.curY + dy * far, ab.pick), col = T.on ? 0xef6a4c : 0xfcd34d;
  const l = Math.hypot(T.x - h.curX, T.y - h.curY) || 1, ux = (T.x - h.curX) / l, uy = (T.y - h.curY) / l, end = Math.max(0, l - T.r);
  const ex = h.curX + ux * end, ey = h.curY + uy * end, a = 13 * inv;
  g.lineStyle(2.4 * inv, col, 0.9).lineBetween(h.curX, h.curY, ex, ey);
  g.fillStyle(col, 0.95).fillTriangle(ex, ey, ex - ux * a - uy * a * 0.6, ey - uy * a + ux * a * 0.6, ex - ux * a + uy * a * 0.6, ey - uy * a - ux * a * 0.6);
  if (T.on) g.lineStyle(2.6 * inv, col, 0.95).strokeEllipse(T.x, T.y, T.r * 2, T.r * 1.42);
}
