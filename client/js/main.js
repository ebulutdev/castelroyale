// Kule İttifakı — Dikey (9:16) Saf Northgard 3D Kıta & 1v1 Kart Yelpazesi Kontrolcüsü
import { SERVER_URL } from './config.js';
import { WORLD_SCALE } from './scene/base.js';
import { receiveState } from './netState.js';
import { store } from './store.js';
import { isit, ilkBoya, phaserBetigi, kare, ilerle, perdeAc, perdeHata, sadeAyarla, girisHazirla, ondenIsit, isitmaBitti, modulIndir, onYukle, hepsiniYukle } from './acilis.js';
import { sfx, unlockAudio } from './sfx.js';
import { LobbyUi } from './lobbyUi.js';
import { openQualityDialog } from './ui/kalite.js';
import { zoneTypeLimit, zoneLimitMessage } from './buildLimits.js';
import { setupHeroBar, updateHeroBar, pressAbility, cancelAim } from './heroBar.js';
import { etkiOlay, etkiKur } from './etki.js';
import { takimAdres, takimZemin, yapiDinle } from './takim.js';
import { RTS_KEYS as ABILITY_KEYS } from './fp/ability_contract.js';   // kuşbakışı; göz modunun tuşları fp/input.js
import { setupTreasury, refreshTreasury } from './treasury.js';
import { renderEndSummary } from './endSummary.js';
import { setupGuide, startGuide, updateGuide } from './guide.js';
import { newsAttack, newsFall, newsZone, newsWolves, newsHeroDown, newsDoom, newsFpOnly, newsState, clearNews } from './news.js';
import { bitkiYukle } from './bitki.js';
import { dropPacks } from './fp/kfp.js';

const $ = (id) => document.getElementById(id);
const app = $('app');

// Komutanın gözü three.js'i de getirir (2 MB): ilk ekranı bekletmesin diye kıta göründükten sonra iner (loadFp)
let fpMod = null, fpJob = null;
const loadFp = () => (fpJob ||= import('./fp/index.js').then((m) => {
  m.setupFp({ socket: () => socket, toast: showToast, onExit: () => { if (store.mode === 'playing') refreshRtsUi(); } });
  fpMod = m;
}).catch((e) => { fpJob = null; console.warn('[fp] inmedi:', e.message); }));
const isFpActive = () => !!fpMod?.isFpActive();
const exitFp = (why) => !!fpMod?.exitFp(why);
const closeFp = (why) => fpMod?.closeFp(why);
const TOKEN_KEY = 'kule_player_token';
const NICK_KEY = 'kule_player_nick';

const SEASON_LABELS = { spring: 'İlkbahar', summer: 'Yaz', autumn: 'Sonbahar', winter: 'Kış' };
const SEASON_SVGS = {
  spring: '<svg viewBox="0 0 20 20" fill="none"><path d="M10 17V9M10 10C10 6.5 13 4 16.5 4c0 3.8-2.5 6.5-6.5 6.5M10 12.5C10 9.5 7.2 7 3.8 7c0 3.2 2.4 5.5 6.2 5.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  summer: '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="3.6" stroke="currentColor" stroke-width="1.7"/><path d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M15.3 4.7l-1.6 1.6M6.3 13.7l-1.6 1.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  autumn: '<svg viewBox="0 0 20 20" fill="none"><path d="M10 17V6M10 3l2.2 3.8L16 6.2l-2.3 3.2L15 12l-5-1.2L5 12l1.3-2.6L4 6.2l3.8.6L10 3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  winter: '<svg viewBox="0 0 20 20" fill="none"><path d="M10 2.5v15M3.5 6.25l13 7.5M16.5 6.25l-13 7.5M8 4l2 2 2-2M8 16l2-2 2 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
let _lastSeasonSvg = '';
const KINDS = ['wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
const CAMP_KIND_MAP = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
const CARD_META = {
  11: { name: 'Atlı Kışla',  role: 'Atlı · Sv.1-5', r: 'e' },
  12: { name: 'Okçu Kampı',  role: 'Okçu · Sv.1-5', r: 'r' },
  16: { name: 'Oduncu',      role: '+Odun',         r: 'c' },
  13: { name: 'Maden',       role: '+Altın',        r: 'c' },
  14: { name: 'Aşçı',        role: '12 asker', r: 'c' },
  15: { name: 'İzci',        role: 'Görüş',         r: 'r' },
  17: { name: 'Karakol',     role: 'Bölge al',      r: 'l' },
  18: { name: 'Şifa Sancağı', role: '+Can Alanı',   r: 'r' },
  19: { name: 'Kurt Kapanı', role: 'Kurdu kıstırır', r: 'c' },
  1:  { name: 'Ahşap Duvar', role: '',            r: 'c' },
  2:  { name: 'Taş Duvar',   role: '',            r: 'c' },
  3:  { name: 'Okçu Kulesi', role: '',            r: 'r' },
  4:  { name: 'Ateş Kulesi', role: '',            r: 'r' },
  5:  { name: 'Çifte Kule',  role: '',            r: 'e' },
  6:  { name: 'Mancınık',    role: '',            r: 'l' },
};
const UNIT_KIND_LIST = ['all', 'soldier', 'archer', 'knight', 'paladin', 'commander'];
const ROMAN_SQ = { 1: 'I', 2: 'II', 3: 'III' };

// Kalın dolgulu ortaçağ vektör ve 3B oyun ikon seti
const UI_SVGS = {
  box: '<svg class="ui-svg-bold" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3.5 7.5V3.5h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4"/><circle cx="10" cy="10" r="2" fill="currentColor" stroke="none"/></svg>',
  recycle: '<img src="assets/icons/hammer.png" alt="" class="ui-ico-img">',
  swords: '<img src="assets/icons/swords.png" alt="" class="ui-ico-img">',
  shield: '<svg class="ui-svg-fill" viewBox="0 0 18 18" fill="currentColor"><path d="M9 2L14.6 4.2v4.6c0 3.7-2.4 6.2-5.6 7.4-3.2-1.2-5.6-3.7-5.6-7.4V4.2L9 2zm0 2.3L5.4 5.7v3.1c0 2.5 1.5 4.3 3.6 5.2 2.1-.9 3.6-2.7 3.6-5.2V5.7L9 4.3z"/></svg>',
  bow: '<svg class="ui-svg-fill" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5.5 3.2c4.8 1.6 6.7 5.2 5.2 11.6M5.5 3.2L11 14.8M3.2 9h11.3M12 6.6L14.6 9 12 11.4"/></svg>',
  horse: '<svg class="ui-svg-fill" viewBox="0 0 18 18" fill="currentColor"><path d="M4.2 15v-4.5l3.2-5 3.5-2.2 3.4 2.7-2 3-2.6-.3-1.4 2.2H13V15H4.2z"/></svg>',
  crown: '<svg class="ui-svg-fill" viewBox="0 0 18 18" fill="currentColor"><path d="M2.5 14h13l1-7.8-3.7 3L9 3.8 5.2 9.2l-3.7-3 1 7.8z"/></svg>',
  upgrade: '<img src="assets/icons/up.png" alt="" class="ui-ico-img">',
  clock: '<svg class="ui-svg uc-clock" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9.5" r="5.6"/><path d="M9 6.4v3.4l2.2 1.4M7 2.6h4"/></svg>',
  pennant: '<svg class="ui-svg-fill" viewBox="0 0 18 18" fill="currentColor"><path d="M4 2.5h2v13H4v-13zm2.8 1H15l-2.3 3.4L15 10.3H6.8V3.5z"/></svg>',
  alliance: '<svg class="ui-svg-fill" viewBox="0 0 20 20" fill="currentColor"><path d="M6.5 2.5L11 4.3v3.9c0 3-1.9 5.1-4.5 6.1C3.9 13.3 2 11.2 2 8.2V4.3l4.5-1.8zm7 2L18 6.3v3.9c0 3-1.9 5.1-4.5 6.1-2.6-1-4.5-3.1-4.5-6.1V6.3l4.5-1.8z"/></svg>',
  brokenShield: '<svg class="ui-svg-fill" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.2L16.2 4.7v4.9c0 4.1-2.6 6.8-6.2 8.2-3.6-1.4-6.2-4.1-6.2-8.2V4.7L10 2.2z"/><path d="M10.8 3.2L8.6 8.3l2.6 1.9-2 6.4"/></svg>',
  check: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 9.4l3.5 3.6L14.4 5.4"/></svg>',
  cross: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M4.8 4.8l8.4 8.4M13.2 4.8l-8.4 8.4"/></svg>',
};

const UNIT_KIND_META = {
  all:     { label: 'Tümü',    ico: UI_SVGS.swords },
  soldier: { label: 'Kılıçlı', ico: UI_SVGS.shield },
  archer:  { label: 'Okçu',    ico: UI_SVGS.bow },
  knight:  { label: 'Atlı',    ico: UI_SVGS.horse },
  paladin: { label: 'Şövalye', ico: UI_SVGS.crown },
  commander: { label: 'Komutan', ico: UI_SVGS.pennant },
};
const CATS = [
  { id: 'army', name: 'Kışla', tiers: [11, 12] },
  { id: 'eco', name: 'Hizmet', tiers: [16, 13, 14, 17, 18] },
  { id: 'def', name: 'Savunma', tiers: [1, 2, 3, 4, 5, 6, 19] },
];

export function toolCost(code) {
  if (code === 19) {
    const tc = store.config?.trapCost || { gold: 15, food: 0, wood: 20 };
    return { gold: tc.gold || 0, food: tc.food || 0, wood: tc.wood || 0 };
  }
  if (code === 18) {
    const bc = store.config?.bannerCost || { gold: 40, food: 0, wood: 30 };
    return { gold: bc.gold || 40, food: bc.food || 0, wood: bc.wood || 30 };
  }
  if (code === 17) {
    const me = store.players?.[store.myPlayerId];
    const k = typeof me?.outpostCount === 'number'
      ? me.outpostCount
      : (store.structures || []).filter((s) => s.ownerId === store.myPlayerId && s.code === 17 && s.hp > 0).length;
    return { gold: 0, food: Math.min(165, 45 + 20 * k), wood: Math.min(130, 40 + 15 * k) };
  }
  if (code >= 11) {
    const c = store.config?.camps?.[code];
    return c ? { gold: c.gold || 0, food: c.food || 0, wood: c.wood || 0 } : { gold: 35, food: 0, wood: 35 };
  }
  const t = store.config?.tiers?.[code];
  return t ? { gold: t.gold || 0, food: 0, wood: t.wood || 0 } : { gold: 6, food: 0, wood: 10 };
}

function getOrMakeToken() {
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) {
      t = 'tk_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(TOKEN_KEY, t);
    }
    return t;
  } catch { return 'tk_' + Math.random().toString(36).slice(2, 12); }
}
function getSavedNick() {
  try { return localStorage.getItem(NICK_KEY) || ''; } catch { return ''; }
}
function haptic(style = 'light') {
  try { window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'haptic', style })); } catch {}
}
store.haptic = haptic;

let toastTimer = null;
let toastClickAction = null;
function showToast(msg, { dur = 1800, onClick = null } = {}) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.pointerEvents = onClick ? 'auto' : '';
  el.style.cursor = onClick ? 'pointer' : '';
  toastClickAction = onClick;
  el.onclick = onClick ? () => { const fn = toastClickAction; toastClickAction = null; el.classList.remove('on'); fn?.(); } : null;
  el.classList.add('on');
  $('news')?.style.setProperty('--uy', `${el.offsetHeight + 11}px`);        // haber, kaç satır olursa olsun uyarının altına iner (style.css)
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('on');
    el.style.pointerEvents = '';
    el.onclick = null;
    toastClickAction = null;
  }, dur);
}
store.onToast = showToast;
// Oyun haberleri küçük şeritte (news.js); #toast oyuncunun yaptığına yanıt verir
store.onWolfRaid = newsWolves;
store.onUnderAttack = newsAttack;
store.onStructFall = newsFall;
store.onZoneChanged = newsZone;
store.onHeroDown = newsHeroDown;
store.onFoeUlt = newsDoom;
let finaleTimer = null;
store.onFinale = (ev) => {
  const el = $('finaleBanner');
  if (!el || store.mode !== 'playing') return;
  newsFpOnly(ev);
  const lead = store.players?.[ev.leaderId || store.leaderId];
  const min = Math.round((ev.dur / Math.max(0.1, store.timeScale || 1)) / 60);
  el.querySelector('b').textContent = min >= 1 ? `SON ${min} DAKİKA` : 'SON DÜZLÜK';
  el.querySelector('span').textContent = `Yeni fetihler çift puan${lead ? ` · Önde: ${lead.id === store.myPlayerId ? 'sen' : lead.nickname}` : ''}`;
  el.classList.remove('hidden');
  sfx.horn?.(); haptic('heavy');
  clearTimeout(finaleTimer);
  finaleTimer = setTimeout(() => el.classList.add('hidden'), 4500);
};

const cardEls = [];
let openCat = null;

function cardArt(tier, team = 'blue') {
  const M = store.manifest;
  if (!M) return { bg: '', wall: false };
  if (tier === 18) {
    return { bg: "url('assets/ui/banner_blue.webp')", wall: false };
  }
  if (tier === 19) {
    const f = M.sprites?.kurt_kapan?.file || '';
    return { bg: `url('${f}')`, wall: false };
  }
  if (tier >= 11) {
    const ck = `camp_${CAMP_KIND_MAP[tier]}_${team}`;
    const card = M.cards?.[ck];
    if (card?.file) return { bg: `url('${card.file}')`, wall: false };
    const sp = M.sprites?.[`kamp_${CAMP_KIND_MAP[tier]}_${team}_3`];
    return { bg: sp ? `url('${sp.file}')` : '', wall: false };
  }
  const kind = KINDS[tier - 1];
  const ck = tier <= 2 ? `wall_${kind}` : `tower_${kind}_${team}`;
  const card = M.cards?.[ck];
  if (card?.file) return { bg: `url('${card.file}')`, wall: false };
  const B = M.barriers;
  if (tier <= 2 && B?.walls?.[kind]) {
    return {
      bg: `url('${M.sprites[B.walls[kind].post].file}'), url('${M.sprites[B.walls[kind].arms.px].file}')`,
      wall: true,
    };
  }
  const tk = B?.towers?.[kind]?.[team];
  return { bg: tk && M.sprites?.[tk]?.file ? `url('${M.sprites[tk].file}')` : '', wall: false };
}

/**
 * Haritaya dokunuşun anlamını değiştiren kipler: nişan, yapı aracı ('arac'), yıkım, kutu seçimi, toplanma sancağı. Aynı anda yalnız biri
 * açıktır: her kip açılırken buradan geçer ve ötekileri kapatır. (Yıkımda kendi yapına dokunmak mızrak attırıyordu.)
 */
function kipAc(kip) {
  if (kip !== 'nisan') cancelAim();
  if (kip !== 'arac' && store.tool) setTool(0);
  if (kip !== 'kutu' && store.selectMode === 'box') { setSelectMode('pan'); store.scene?._cancelSelBox?.(); }
  if (kip !== 'sancak' && store.rallyPlacementMode) setRallyMode(false);
  if (kip !== 'yikim' && store.demolishMode) {
    if (kip === 'sancak') store.demolishMode = false;      // seçili kale elde kalır: sancak onundur
    else setDemolishMode(false);
  }
}

function setTool(t) {
  store.tool = Number(t) || 0;
  if (store.tool) kipAc('arac');
  for (const el of cardEls) el.classList.toggle('sel', Number(el.dataset.tier) === store.tool);
  const pal = $('palette');
  if (pal) {
    for (const c of pal.querySelectorAll('.cat')) {
      const cat = CATS.find((k) => k.id === c.dataset.cat);
      const has = !!cat && cat.tiers.includes(store.tool);
      c.classList.toggle('has', has);
      const pick = c.querySelector('.pick');
      if (pick) {
        const art = has ? cardArt(store.tool, 'blue') : { bg: '', wall: false };
        pick.style.backgroundImage = takimZemin(art.bg);
        pick.classList.toggle('wall', has && art.wall);
      }
    }
  }
  if (store.tool > 0) {
    if (store.selectedUnitIds.size > 0) {
      store.selectedUnitIds.clear();
      store.onSelectionChanged();
    }
    // Ana Kaleye zorla geri dönme! Oyuncunun baktığı yerde kal; yalnızca kıta geneli aşırı uzaktaysa (<0.10) olduğu yere yumuşak yakınlaş.
    if (store.scene && store.scene.cameras.main.zoom < 0.10) {
      store.scene.zoomAtFocus?.(0.20, 320);
    }
  }
  store.scene?.onToolChanged?.(store.tool);
}
store.setTool = setTool;

function openTray(id) {
  openCat = openCat === id ? null : id;
  const pal = $('palette');
  if (!pal) return;
  pal.classList.toggle('open', !!openCat);
  app.classList.toggle('tray', !!openCat);
  for (const c of pal.querySelectorAll('.cat')) c.classList.toggle('act', c.dataset.cat === openCat);
  for (const h of pal.querySelectorAll('.tray .hand')) h.classList.toggle('on', h.dataset.cat === openCat);
}
store.closeTray = () => {
  if (openCat) openTray(openCat);
};

/** Yapı resmi krallık renginde durur: boyanana dek mavisi görünür, boyanınca (takim.js) hepsi birden yenilenir */
function zeminKoy(el, bg) { el._zemin = bg; el.style.backgroundImage = takimZemin(bg); }
yapiDinle(() => {
  for (const el of document.querySelectorAll('#palette .art')) if (el._zemin) el.style.backgroundImage = takimZemin(el._zemin);
  const p = document.querySelector('#palette .cat.has .pick');
  if (p) p.style.backgroundImage = takimZemin(cardArt(store.tool, 'blue').bg);
  if (store.selectedStructIds.size) refreshDemolishUi();
});

function buildPalette() {
  const pal = $('palette');
  if (!pal || !store.manifest) return;
  pal.innerHTML = '';
  cardEls.length = 0;
  const stop = (el) => el.addEventListener('pointerdown', (ev) => ev.stopPropagation());

  const tray = document.createElement('div');
  tray.className = 'tray';
  stop(tray);

  const dock = document.createElement('div');
  dock.className = 'dock';

  for (const cat of CATS) {
    const hand = document.createElement('div');
    hand.className = 'hand';
    hand.dataset.cat = cat.id;
    const total = cat.tiers.length;
    hand.style.setProperty('--n', total);

    cat.tiers.forEach((tier, i) => {
      const meta = CARD_META[tier];
      const art = cardArt(tier, 'blue');
      const cost = toolCost(tier);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `card r-${meta.r}`;
      el.dataset.tier = String(tier);
      el.style.setProperty('--i', String(i));
      el.style.setProperty('--mid', String(i - (total - 1) / 2));
      el.innerHTML = `
        <div class="plate"><div class="bg"></div></div>
        <div class="art${art.wall ? ' wall' : ''}"></div>
        ${meta.role ? `<div class="role">${meta.role}</div>` : ''}
        <div class="name">${meta.name}</div>
        <div class="gem${tier === 17 ? ' food-gem' : ''}"><b>${tier === 17 ? (cost.food || 0) : (cost.gold || 0)}</b></div>
        <div class="wcost"><img src="assets/ui/ui_wood.webp" alt=""><span>${cost.wood}</span></div>
        <div class="lim"></div>`;
      zeminKoy(el.querySelector('.art'), art.bg);
      el._gemB = el.querySelector('.gem b');
      el._wcost = el.querySelector('.wcost span');
      el._limEl = el.querySelector('.lim');

      el.addEventListener('pointerdown', () => haptic('light'));
      el.addEventListener('click', () => {
        unlockAudio();
        el.blur?.();
        if (el.classList.contains('poor')) {
          haptic('heavy');
          sfx.deny?.();
          el.classList.remove('deny');
          void el.offsetWidth;
          el.classList.add('deny');
          // Bina sınırı yüzünden kapalıysa nedenini ve nasıl açılacağını söyle
          if (el._fullEverywhere && el._limMsg) showToast(el._limMsg, { dur: 3600 });
          return;
        }
        // Odaktaki bölgede sınır dolu: araç yine seçilir (başka bölgeye kurulabilir) ama uyarı verilir
        if (el.classList.contains('full') && el._limMsg && store.tool !== tier) showToast(el._limMsg, { dur: 3600 });
        haptic('medium');
        sfx.click?.();
        setTool(store.tool === tier ? 0 : tier);
        if (store.tool) openTray(openCat);
      });
      cardEls.push(el);
      hand.appendChild(el);
    });
    tray.appendChild(hand);

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cat c-' + cat.id;
    b.dataset.cat = cat.id;
    const repTier = cat.id === 'def' ? 3 : cat.id === 'eco' ? 13 : 11;
    const art = cardArt(repTier, 'blue');
    b.innerHTML = `<div class="medal"><div class="art"></div><div class="pick"></div></div><div class="label">${cat.name}</div>`;
    zeminKoy(b.querySelector('.art'), art.bg);
    b.addEventListener('pointerdown', () => haptic('light'));
    b.addEventListener('click', () => {
      unlockAudio();
      b.blur?.();
      const hasSelected = cat.tiers.includes(store.tool);
      if (hasSelected && !openCat) {
        sfx.click?.();
        setTool(0);
        return;
      }
      if (openCat !== cat.id) sfx.cardOpen?.();
      else sfx.click?.();
      openTray(cat.id);
    });
    stop(b);
    dock.appendChild(b);
  }
  pal.append(tray, dock);
  refreshCardStates();
}

// Kart durumunun son tam taraması: bölge sınırları (kart × bölge × yapı) pahalıdır, bunlar değişmedikçe yinelenmez
const cardScan = { at: 0, zone: -2, structs: -1, castle: -1, owned: -1 };
const focusZone = (me) => store.scene?.getFocusedZoneId?.() ?? store.selectedZoneId ?? me?.homeZoneId;

/** Paket başına: hazine değişir, yer sınırı değişmez. Yalnız "param yetiyor mu" yenilenir; tam tarama saniyede bir ya da değişince */
function refreshCardsLight(me, owned) {
  const S = cardScan;
  if (performance.now() - S.at > 1000 || focusZone(me) !== S.zone || (store.structures?.length || 0) !== S.structs || me.castleLvl !== S.castle || owned !== S.owned) {
    refreshCardStates();
    S.owned = owned;
    return;
  }
  for (let i = 0; i < cardEls.length; i++) {
    const el = cardEls[i], c = el._cost;
    if (c) setPoor(el, me.gold < c.gold || me.food < c.food || me.wood < c.wood || el._barred);
  }
}
function setPoor(el, v) { if (el._poor !== v) { el._poor = v; el.classList.toggle('poor', v); } }

function refreshCardStates() {
  const me = store.players[store.myPlayerId];
  const zid = focusZone(me);
  cardScan.at = performance.now(); cardScan.zone = zid; cardScan.structs = store.structures?.length || 0; cardScan.castle = me?.castleLvl;
  const myZoneIds = me
    ? store.zoneOwners.reduce((acc, o, idx) => { if (o === me.id) acc.push(idx); return acc; }, [])
    : [];
  for (const el of cardEls) {
    const tier = Number(el.dataset.tier);
    const cost = toolCost(tier);
    if (el._gemB) setText(el._gemB, tier === 17 ? (cost.food || 0) : (cost.gold || 0));
    if (el._wcost) setText(el._wcost, cost.wood || 0);
    if (!me) continue;

    let fullHere = false;
    let fullEverywhere = false;
    if (((tier >= 11 && tier <= 16) || (tier >= 3 && tier <= 6)) && zid !== undefined && zid !== null) {
      // Kale bölgesi eski sınırlar; Karakol bölgesinde her yapı türünden Karakol Sv. kadar (Sv.1 → 1 … Sv.5 → 5)
      const lim = zoneTypeLimit(me.id, zid, tier);
      fullHere = !!zoneLimitMessage(me.id, zid, tier);
      el._limMsg = fullHere ? zoneLimitMessage(me.id, zid, tier) : '';
      fullEverywhere = myZoneIds.length > 0 && myZoneIds.every((oz) => {
        const l = zoneTypeLimit(me.id, oz, tier);
        // Sınırsız bölge (kule için kale bölgesi) ya da Kale/Karakolu olmayan bölge "dolu" sayılmaz/sayılır
        const anchored = (store.structures || []).some((s) => s.ownerId === me.id && s.zoneId === oz && (s.code === 99 || s.code === 17) && s.hp > 0);
        if (!anchored) return true;
        return !!l && !!zoneLimitMessage(me.id, oz, tier);
      });
      // Kışla toplam sınırı (Atlı+Okçu) dolduysa sayaç da toplamı göstersin ki MAX ile tutarlı olsun
      const brkFull = !!(lim && lim.barracksMax && lim.barracksHave >= lim.barracksMax);
      if (el._limEl) setText(el._limEl, lim ? (brkFull ? `${lim.barracksHave}/${lim.barracksMax}` : `${lim.have}/${lim.max}`) : '');
    } else if (tier === 17) {
      // Sınır Karakolu üst sınırı kaldırıldı: temiz olan her komşu bölgeye kurulabilir
      fullHere = false;
      fullEverywhere = false;
      if (el._limEl) setText(el._limEl, myZoneIds.length);
    } else if (tier === 19) {
      const tCnt = Array.isArray(me.traps) ? me.traps.length : 0;
      fullHere = false;
      fullEverywhere = false;
      if (el._limEl) setText(el._limEl, tCnt > 0 ? tCnt : '');
    } else if (tier === 18) {
      const bCnt = Array.isArray(me.banners) ? me.banners.length : 0;
      fullHere = false;
      fullEverywhere = false;
      if (el._limEl) setText(el._limEl, bCnt > 0 ? `+${bCnt}` : '');
    } else if (el._limEl) {
      setText(el._limEl, '');
    }
    const reqCastle = (tier >= 1 && tier <= 6) ? (store.config?.tiers?.[tier]?.reqCastle || 1) : 1;
    const locked = (me.castleLvl || 1) < reqCastle;
    el._cost = cost; el._barred = locked || fullEverywhere;
    setPoor(el, me.gold < cost.gold || me.food < cost.food || me.wood < cost.wood || el._barred);
    el.classList.toggle('full', fullHere);
    // MAX rozeti: yalnızca sahip olunan TÜM bölgelerde artık inşa edilemiyorsa gösterilir
    el.classList.toggle('maxed', fullEverywhere);
    el._fullEverywhere = fullEverywhere;
    if (!fullHere) el._limMsg = '';
  }
}
store.refreshCardStates = refreshCardStates;

const wbTypeSlots = {};
const wbSquadBtns = {};

function buildWarbandRail() {
  const wrap = $('wbTypes');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const kind of UNIT_KIND_LIST) {
    const m = UNIT_KIND_META[kind];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wb-item empty';
    btn.dataset.kind = kind;
    // Asker portreleri tek sayfada yan yana, krallık renginde (assets/ui/gosterim/kadro.webp, js/takim.js); sıra UNIT_KIND_LIST ile aynı
    btn.innerHTML = `${kind === 'all' ? `<div class="wb-ico">${m.ico}</div>` : `<i class="wb-yuz" style="--k:${UNIT_KIND_LIST.indexOf(kind) - 1}"></i>`}<span class="wb-cnt">0</span><span class="wb-lbl">${m.label}</span>`;
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudio();
      btn.blur?.();
      haptic('light');
      toggleSelectByKind(kind);
    });
    wrap.appendChild(btn);
    wbTypeSlots[kind] = { btn, cnt: btn.querySelector('.wb-cnt') };
  }

  const bindSquadPill = (btn, sq) => {
    let holdTimer = null;
    let didLongPress = false;
    const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      didLongPress = false;
      clearHold();
      if (e.button === 2) return;
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (store.selectedUnitIds.size > 0) {
          didLongPress = true;
          unlockAudio();
          haptic('medium');
          saveCurrentToSquad(sq);
        }
      }, 390);
    });
    btn.addEventListener('pointerup', clearHold);
    btn.addEventListener('pointerleave', clearHold);
    btn.addEventListener('pointercancel', clearHold);
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearHold();
      if (store.selectedUnitIds.size > 0) {
        unlockAudio();
        haptic('medium');
        saveCurrentToSquad(sq);
      }
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearHold();
      if (didLongPress) { didLongPress = false; return; }
      unlockAudio();
      btn.blur?.();
      haptic('light');
      if ((e.ctrlKey || e.shiftKey) && store.selectedUnitIds.size > 0) {
        saveCurrentToSquad(sq);
        return;
      }
      const hasMembers = myUnits().some((u) => u.sq === sq);
      if (!hasMembers && store.selectedUnitIds.size > 0) {
        saveCurrentToSquad(sq);
      } else {
        selectSquad(sq);
      }
    });
  };

  for (const btn of document.querySelectorAll('#wbSquads .wb-sq')) {
    const sq = Number(btn.dataset.sq);
    wbSquadBtns[sq] = { btn, cnt: btn.querySelector('.sq-cnt') };
    bindSquadPill(btn, sq);
  }

  for (const btn of document.querySelectorAll('#tacticalDock .td-roman-sq')) {
    const sq = Number(btn.dataset.sq);
    bindSquadPill(btn, sq);
  }

  const modeBtn = $('btnSelectMode');
  modeBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  modeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    unlockAudio();
    modeBtn.blur?.();
    haptic('medium');
    setSelectMode(store.selectMode === 'box' ? 'pan' : 'box');
  });
  setSelectMode(store.selectMode);

  const dmBtn = $('btnDemolishMode');
  dmBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  dmBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    unlockAudio();
    dmBtn.blur?.();
    haptic('medium');
    setDemolishMode(!store.demolishMode);
  });

  const dmBar = $('demolishBar');
  dmBar?.addEventListener('pointerdown', (e) => e.stopPropagation());
  dmBar?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dm]');
    if (!b) return;
    e.stopPropagation();
    unlockAudio();
    b.blur?.();
    const act = b.dataset.dm;
    if (act === 'confirm') {
      // Yanlışlıkla yıkıma karşı: yükseltmeden hemen sonra (aynı yere hızlı tıklama) yık çalışmaz,
      // ve yıkım iki adımlıdır — ilk dokunuş "Emin misin?" diye kurar, 3 sn içinde ikinci dokunuş yıkar.
      if (performance.now() - (store._lastUpgradeTapAt || 0) < 1200) return;
      if (!(store._demolishArmedUntil > performance.now())) {
        store._demolishArmedUntil = performance.now() + 3000;
        b.classList.add('armed');
        refreshDemolishUi();
        setTimeout(() => { if (!(store._demolishArmedUntil > performance.now())) { b.classList.remove('armed'); refreshDemolishUi(); } }, 3050);
        return;
      }
      store._demolishArmedUntil = 0;
      b.classList.remove('armed');
      const remIds = [...store.selectedStructIds].filter((id) => {
        const s = (store.structures || []).find((x) => x.id === id && x.ownerId === store.myPlayerId);
        return s && s.code !== 99 && s.code !== 17;
      });
      if (remIds.length > 0) store.removeBatch(remIds);
    } else if (act === 'upgrade') {
      store._lastUpgradeTapAt = performance.now();
      store._demolishArmedUntil = 0;
      if (store.selectedStructIds.size === 1) {
        const id = [...store.selectedStructIds][0];
        const s = (store.structures || []).find((x) => x.id === id && x.ownerId === store.myPlayerId);
        if (s) {
          if (s.code === 99) store.upgradeCastle();
          else store.upgradeCell(s.gx, s.gy);
        }
      }
    } else if (act === 'alliance') {
      sfx.click?.();
      openAllianceModal();
    } else if (act === 'rally') {
      setRallyMode(!store.rallyPlacementMode);
    } else if (act === 'buyBanner') {
      setDemolishMode(false);
      setTool(18);
      sfx.click?.();
      showToast('Şifa Sancağı dikmek için kendi karana tıkla');
    } else if (act === 'switchUnits') {
      store.demolishMode = false;
      setRallyMode(false);
      store.activeSelTab = 'units';
      sfx.click?.();
      refreshSelectionUi();
      refreshDemolishUi();
    } else if (act === 'clear') {
      setRallyMode(false);
      store.selectedStructIds.clear();
      sfx.click?.();
      refreshDemolishUi();
      refreshSelectionUi();
    } else if (act === 'exit') {
      sfx.click?.();
      setRallyMode(false);
      store.selectedUnitIds.clear();
      setDemolishMode(false);
      refreshSelectionUi();
    }
  });

  const dock = $('tacticalDock');
  dock?.addEventListener('pointerdown', (e) => e.stopPropagation());
  dock?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filter-kind]');
    if (chip) {
      e.stopPropagation();
      unlockAudio();
      chip.blur?.();
      haptic('light');
      filterSelectionByKind(chip.dataset.filterKind);
      return;
    }
    const b = e.target.closest('[data-cmd]');
    if (!b) return;
    e.stopPropagation();
    unlockAudio();
    b.blur?.();
    const cmd = b.dataset.cmd;
    if (cmd === 'clear') {
      store.selectedUnitIds.clear();
      store.selectedStructIds.clear();
      sfx.click?.();
      refreshSelectionUi();
      refreshDemolishUi();
    } else if (cmd === 'switchStructs') {
      store.activeSelTab = 'structs';
      sfx.click?.();
      refreshSelectionUi();
      refreshDemolishUi();
    } else if (cmd === 'reform') {
      haptic('medium');
      store.reformUnits();
    } else if (cmd === 'all') {
      selectAllMyUnits();
    } else if (cmd === 'stop') {
      store.stopUnits([...store.selectedUnitIds]);
      sfx.click?.();
      showToast('Seçili birlikler durduruldu');
    } else if (cmd.startsWith('stance:')) {
      const st = cmd.slice(7);
      if (store.selectedUnitIds.size > 0) store.setStance(st);
    }
  });
}

function saveCurrentToSquad(sq) {
  if (store.selectedUnitIds.size === 0) return;
  const ids = [...store.selectedUnitIds];
  store.assignSquad(ids, sq);
  sfx.select?.();
  showToast(`${ids.length} birlik → Bölük ${ROMAN_SQ[sq] || sq}`);
}

function filterSelectionByKind(kind) {
  const mine = myUnits();
  const inSel = mine.filter((u) => store.selectedUnitIds.has(u.id) && u.t === kind);
  const allOfKind = mine.filter((u) => u.t === kind);
  if (!allOfKind.length) return;
  const onlyThisKindSelected = inSel.length > 0 && inSel.length === store.selectedUnitIds.size;
  store.selectedUnitIds.clear();
  const targetList = (onlyThisKindSelected && inSel.length < allOfKind.length) ? allOfKind : (inSel.length ? inSel : allOfKind);
  for (const u of targetList) store.selectedUnitIds.add(u.id);
  sfx.select?.();
  refreshSelectionUi();
}

function setRallyMode(on) {
  const next = !!on;
  if (next) kipAc('sancak');
  store.rallyPlacementMode = next;
  $('btnDmRally')?.classList.toggle('on', next);
  if (next) {
    sfx.click?.();
    showToast('Toplanma yeri seç');
  }
  refreshDemolishUi();
}
store.setRallyMode = setRallyMode;

function setSelectMode(mode) {
  if (mode === 'box') kipAc('kutu');
  store.selectMode = mode === 'box' ? 'box' : 'pan';
  const btn = $('btnSelectMode');
  const lbl = $('selModeLbl');
  if (btn) btn.classList.toggle('on', store.selectMode === 'box');
  if (lbl) lbl.textContent = 'SEÇ';
}
store.setSelectMode = setSelectMode;

function myUnits() {
  const pid = store.myPlayerId;
  if (!pid) return [];
  return (store.units || []).filter((u) => u.o === pid);
}

function structLabel(st) {
  if (!st) return 'Yapı';
  if (st.code === 99) return `Ana Kale Sv.${st.level || 1}/5`;
  if (st.code >= 11) {
    const base = store.config?.camps?.[st.code]?.label || CARD_META[st.code]?.name || 'Kamp';
    return `${base} Sv.${st.level || 1}/5`;
  }
  return store.config?.tiers?.[st.code]?.label || CARD_META[st.code]?.name || 'Savunma';
}

function getStructPreviewUrl(code, level = 1) {
  const lv = Math.min(5, Math.max(1, level || 1));
  if (code === 99) return `assets/sprites/tower_blue_${lv}.webp`;
  if (CAMP_KIND_MAP[code]) return `assets/sprites/kamp_${CAMP_KIND_MAP[code]}_blue_${lv}.webp`;
  const tierMap = {
    1: 'assets/sprites/b_wood_post.webp',
    2: 'assets/sprites/b_stone_post.webp',
    3: 'assets/sprites/b_archer_blue.webp',
    4: 'assets/sprites/b_fire_blue.webp',
    5: 'assets/sprites/b_double_blue.webp',
    6: 'assets/sprites/b_catapult_blue.webp',
  };
  return tierMap[code] || '';
}

/** 'Ordu 18 → 24' → adı, eski değeri ve öne çıkan yeni değeri */
function kazancHtml(d) {
  const [, ad, deger] = d.match(/^(\D*?)\s*(\S*\d.*)$/) || [0, d, ''], [eski, yeni] = deger.split(' → ');
  return `<span class="dm-evo-pill">${ad}${yeni ? ` <s>${eski}</s><i aria-hidden="true"></i>` : ' '}${deger ? `<b>${yeni || eski}</b>` : ''}</span>`;
}

function getStructDiffBadges(st) {
  if (!st) return [];
  const econ = store.config?.economy;
  const lv = Math.max(1, st.level || 1);
  const badges = [];
  if (st.code === 99 && lv < 5) {
    const c0 = econ?.CASTLE_LEVELS?.[lv];
    const c1 = econ?.CASTLE_LEVELS?.[lv + 1];
    if (c0 && c1) {
      if (c1.baseArmy > c0.baseArmy) badges.push(`Ordu ${c0.baseArmy} → ${c1.baseArmy}`);
      if (c1.storageCap > c0.storageCap) badges.push(`Depo ${c0.storageCap} → ${c1.storageCap}`);
    }
  } else if ((st.code === 13 || st.code === 14 || st.code === 16) && lv < 5) {
    const rates = econ?.ECON_BUILDINGS?.rates?.[st.code];
    if (rates) badges.push(`Üretim +${rates[lv].toFixed(2)} → +${rates[lv + 1].toFixed(2)}/sn`);
    if (st.code === 14) {
      const h0 = econ?.ECON_BUILDINGS?.cookHearth?.[lv];
      const h1 = econ?.ECON_BUILDINGS?.cookHearth?.[lv + 1];
      if (h0 && h1) badges.push(`${h0} → ${h1} asker doyurur`);
    }
    badges.push(`Can +${Math.round((st.maxHp || 240) * 0.25)}`);
  } else if (st.code === 17 && lv < 5) {
    const hp0 = econ?.OUTPOST_CONFIG?.hp?.[lv];
    const hp1 = econ?.OUTPOST_CONFIG?.hp?.[lv + 1];
    if (hp0 && hp1) badges.push(`Can ${hp0} → ${hp1}`);
    badges.push(`Bölge Bonusu +%${lv * 5} → +%${(lv + 1) * 5}`);
    if (lv === 1) badges.push('Savunma Oku Açılır');
  } else if ((st.code === 11 || st.code === 12) && lv < 5) {
    const capArr = store.config?.mechanics?.BARRACKS_ARMY_BONUS || [0, 4, 6, 9, 12, 16];
    const c0 = capArr[lv] || 4, c1 = capArr[lv + 1] || (c0 + 2);
    badges.push('Eğitim Hızı +%12');
    badges.push('Kıdem +%3.5');
    badges.push(`Ordu +${c0} → +${c1}`);
  } else if (st.code === 15 && lv < 5) {
    const r0 = econ?.SCOUT_RANGE_KM?.[lv];
    const r1 = econ?.SCOUT_RANGE_KM?.[lv + 1];
    if (r0 !== undefined && r1 !== undefined) badges.push(`Menzil ${r0} → ${r1 >= 90 ? 'Tüm Kıta' : r1 + ' km'}`);
  } else if (st.code >= 1 && st.code <= 5) {
    const cur = store.config?.tiers?.[st.code];
    const nxt = store.config?.tiers?.[st.code + 1];
    if (cur && nxt) {
      if (nxt.hp > cur.hp) badges.push(`Can ${cur.hp} → ${nxt.hp}`);
      if (nxt.dmg && nxt.dmg !== cur.dmg) badges.push(`Hasar ${cur.dmg || 0} → ${nxt.dmg}`);
      if (nxt.range && nxt.range !== cur.range) badges.push(`Menzil ${cur.range || 0} → ${nxt.range}`);
    }
  }
  return badges;
}

function structUpgradeInfo(st) {
  if (!st) return null;
  const me = store.players?.[store.myPlayerId];
  const cLv = me?.castleLvl || 1;
  const maxSubLv = Math.min(5, cLv + 1);
  const econ = store.config?.economy;
  const lv = Math.max(1, st.level || 1);
  const D = store.config?.upgradeDur || {};

  if (st.code === 99) {
    if (lv >= 5) return null;
    const cost = store.config?.castleUpgradeCost?.[lv + 1];
    return cost ? { label: `Kale Sv.${lv + 1}`, gold: cost.gold, food: 0, wood: cost.wood, dur: D.castle?.[lv + 1] ?? cost.dur ?? 0 } : null;
  }
  if (st.code === 13 || st.code === 14 || st.code === 16) {
    if (lv >= 5) return null;
    const cost = econ?.ECON_BUILDINGS?.upgradeCost?.[lv + 1];
    const rates = econ?.ECON_BUILDINGS?.rates?.[st.code];
    if (!cost) return null;
    const gain = rates ? `+${rates[lv].toFixed(2)}→+${rates[lv + 1].toFixed(2)}/sn` : '';
    return {
      label: `Sv.${lv + 1}${gain ? ` (${gain})` : ''}`,
      gold: cost.gold, food: 0, wood: cost.wood, dur: D.econ?.[lv + 1] ?? 0,
      lockedByCastle: (lv + 1) > maxSubLv, reqCastle: lv,
    };
  }
  if (st.code === 17) {
    if (lv >= 5) return null;
    const cost = econ?.OUTPOST_CONFIG?.upgradeCost?.[lv + 1];
    if (!cost) return null;
    return {
      label: `Sv.${lv + 1} · +%${(lv + 1) * 5}`,
      gold: 0, food: cost.food, wood: cost.wood, dur: D.outpost?.[lv + 1] ?? 0,
      lockedByCastle: (lv + 1) > maxSubLv, reqCastle: lv,
    };
  }
  if (st.code === 11 || st.code === 12) {
    const upg = store.config?.barracksUpgrades?.[st.code];
    if (!upg || lv >= (upg.maxLevel || 5)) return null;
    const cost = upg.cost?.[lv + 1];
    if (!cost) return null;
    return {
      label: `Sv.${lv + 1}`,
      gold: cost.gold || 0, food: cost.food || 0, wood: cost.wood || 0, dur: D.barracks?.[lv + 1] ?? 0,
      lockedByCastle: (lv + 1) > maxSubLv, reqCastle: lv,
    };
  }
  if (st.code === 15) {
    if (lv >= 5) return null;
    const cfg = store.config?.camps?.[15];
    if (!cfg) return null;
    return {
      label: `Sv.${lv + 1}`,
      gold: Math.round(cfg.gold * (lv + 1) * 1.1), food: 0, wood: Math.round(cfg.wood * (lv + 1) * 1.1), dur: D.scout?.[lv + 1] ?? 0,
      lockedByCastle: (lv + 1) > maxSubLv, reqCastle: lv,
    };
  }
  if (st.code >= 1 && st.code <= 5) {
    const next = store.config?.tiers?.[st.code + 1];
    if (!next) return null;
    const reqC = next.reqCastle || 1;
    return { label: next.label, gold: next.gold, food: 0, wood: next.wood, dur: D.tier?.[st.code + 1] ?? 0, lockedByCastle: cLv < reqC, reqCastle: reqC };
  }
  return null;
}

/** Devam eden yükseltmenin kalan süresi (gerçek saniye) */
function upgradeRemainingSec(st) {
  if (!st?.ug) return 0;
  if (typeof st.ugEnd === 'number') return Math.max(0, (st.ugEnd - performance.now()) / 1000);
  return Math.max(0, Number(st.ug[1]) || 0);
}

/** Seçili yapının yükseltme butonundaki geri sayımı akıcı (5 Hz) günceller */
function tickUpgradeCountdowns() {
  if (store.mode !== 'playing' || store.selectedStructIds.size !== 1) return;
  const id = [...store.selectedStructIds][0];
  const st = (store.structures || []).find((x) => x.id === id && x.ownerId === store.myPlayerId);
  const btn = $('btnDmUpgrade');
  if (!st?.ug || !btn) return;
  const left = upgradeRemainingSec(st);
  const total = Math.max(1, Number(st.ug[2]) || 1) / Math.max(0.1, store.timeScale || 1);
  const timerEl = btn.querySelector('[data-upg-timer]');
  if (timerEl) timerEl.textContent = `${Math.ceil(left)} sn`;
  btn.style.setProperty('--upg-p', `${Math.max(0, Math.min(100, (1 - left / total) * 100)).toFixed(1)}%`);
}
setInterval(tickUpgradeCountdowns, 200);

function structRefund(st) {
  if (!st || st.code === 99 || st.code === 17) return { gold: 0, wood: 0 };
  if (st.code >= 11) {
    const cfg = store.config?.camps?.[st.code];
    let g = cfg ? cfg.gold : 0;
    let w = cfg ? cfg.wood : 0;
    if (st.code === 15 && st.level > 1 && cfg) {
      for (let lv = 2; lv <= st.level; lv++) {
        g += Math.round(cfg.gold * lv * 1.1);
        w += Math.round(cfg.wood * lv * 1.1);
      }
    } else if ((st.code === 11 || st.code === 12) && st.level > 1) {
      const upg = store.config?.barracksUpgrades?.[st.code];
      for (let lv = 2; lv <= st.level; lv++) {
        const c = upg?.cost?.[lv];
        if (c) { g += c.gold; w += c.wood; }
      }
    }
    return { gold: Math.floor(g * 0.5), wood: Math.floor(w * 0.5) };
  }
  const sp = toolCost(st.code);
  return { gold: Math.floor(sp.gold * 0.5), wood: Math.floor(sp.wood * 0.5) };
}
store.structRefund = structRefund;

/** Metni yalnız değiştiyse yazar: aynı değer de yazılsa tarayıcı düğümü yeniden kurar, her pakette onlarca boş yazma olur */
function setText(el, v) {
  if (!el) return;
  const s = String(v), n = el.firstChild;
  if (n && n.nodeType === 3 && !n.nextSibling) { if (n.data !== s) n.data = s; }   // tek yazı düğümü: yenisi kurulmaz, içi değişir
  else if (n || s !== '') el.textContent = s;
}
const setTitle = (el, s) => { if (el && el.title !== s) el.title = s; };

function setHtmlIfChanged(el, html) {
  if (!el || el.dataset.lastHtml === html) return;
  el.dataset.lastHtml = html;
  el.innerHTML = html;
}

function syncBottomBars() {
  const playing = store.mode === 'playing';
  const uN = store.selectedUnitIds.size;
  const sN = store.selectedStructIds.size;
  const showDemolish = playing && (store.demolishMode || (sN > 0 && (uN === 0 || store.activeSelTab === 'structs')));
  const showUnits = playing && !showDemolish && uN > 0;
  app.classList.toggle('demolishing', showDemolish);
  app.classList.toggle('selecting', showUnits);

  const btnToStructs = $('btnSwitchToStructs');
  if (btnToStructs) {
    btnToStructs.classList.toggle('hidden', !(showUnits && sN > 0));
    setHtmlIfChanged(btnToStructs, `${UI_SVGS.recycle}<span>${sN} Yapı</span>`);
  }
  const btnToUnits = $('btnSwitchToUnits');
  if (btnToUnits) {
    btnToUnits.classList.toggle('hidden', !(showDemolish && uN > 0));
    setHtmlIfChanged(btnToUnits, `${UI_SVGS.swords}<span>${uN} Asker</span>`);
  }
}

function setDemolishMode(on) {
  const next = !!on;
  if (next) kipAc('yikim');
  store.demolishMode = next;
  if (next) {
    store.closeTray?.();
    store.activeSelTab = 'structs';
    if (store.scene && store.scene.cameras.main.zoom < 0.10) {
      store.scene.zoomAtFocus?.(0.20, 320);
    }
    sfx.click?.();
  } else {
    store.rallyPlacementMode = false;
    store.selectedStructIds.clear();
    if (store.selectedUnitIds.size > 0) store.activeSelTab = 'units';
  }
  $('btnDemolishMode')?.classList.toggle('on', next);
  refreshDemolishUi();
}
store.setDemolishMode = setDemolishMode;

function refreshDemolishUi() {
  const myId = store.myPlayerId;
  const byId = new Map();
  for (const s of store.structures || []) {
    if (s.ownerId === myId) byId.set(s.id, s);
  }
  for (const id of [...store.selectedStructIds]) {
    if (!byId.has(id)) store.selectedStructIds.delete(id);
  }

  let refundG = 0, refundW = 0, removableN = 0;
  const selList = [];
  for (const id of store.selectedStructIds) {
    const st = byId.get(id);
    if (!st) continue;
    selList.push(st);
    if (st.code !== 99 && st.code !== 17) {
      const rf = structRefund(st);
      refundG += rf.gold;
      refundW += rf.wood;
      removableN++;
    }
  }
  const n = selList.length;
  $('btnDemolishMode')?.classList.toggle('on', store.demolishMode);

  const sumEl = $('dmSummary');
  const hintEl = $('dmHint');
  const btn = $('btnDmConfirm');
  const upgBtn = $('btnDmUpgrade');
  const allyBtn = $('btnDmAlliance');
  const rallyBtn = $('btnDmRally');
  const buyBannerBtn = $('btnDmBuyBanner');
  const single = n === 1 ? selList[0] : null;
  const isCastle = !!(single && single.code === 99);
  if (!isCastle && store.rallyPlacementMode) store.rallyPlacementMode = false;
  const upg = single ? structUpgradeInfo(single) : null;

  const evoEl = $('dmEvoPreview');
  if (evoEl) {
    if (single && upg) {
      const isTierTower = single.code >= 1 && single.code <= 5;
      const curLv = Math.max(1, single.level || 1);
      const curUrl = takimAdres(getStructPreviewUrl(single.code, curLv));
      const nxtUrl = takimAdres(isTierTower ? getStructPreviewUrl(single.code + 1, 1) : getStructPreviewUrl(single.code, curLv + 1));
      const curTag = isTierTower ? (store.config?.tiers?.[single.code]?.label || '') : `Sv.${curLv}`;
      const nxtTag = isTierTower ? (store.config?.tiers?.[single.code + 1]?.label || '') : `Sv.${curLv + 1}`;
      const diffs = getStructDiffBadges(single);
      const evoHtml = `
        <div class="dm-evo-pair">
          <div class="dm-evo-card"><img src="${curUrl}" alt=""><span class="dm-evo-lvl">${curTag}</span></div>
          <i class="dm-evo-arrow" aria-hidden="true"></i>
          <div class="dm-evo-card next"><img src="${nxtUrl}" alt=""><span class="dm-evo-lvl">${nxtTag}</span></div>
        </div>
        ${diffs.length ? `<div class="dm-evo-stats">${diffs.map(kazancHtml).join('')}</div>` : ''}
      `;
      setHtmlIfChanged(evoEl, evoHtml);
      evoEl.classList.remove('hidden');
    } else {
      evoEl.classList.add('hidden');
      setHtmlIfChanged(evoEl, '');
    }
  }

  if (upgBtn) {
    const inProgress = !!(single && single.ug);
    // Son seviyede buton gizlenmez: "Son Seviye" olarak kilitli durur. Böylece Yık butonu
    // yükseltme butonunun yerine kaymaz (hızlı yükseltirken yanlışlıkla yıkım olmaz).
    const maxed = !!single && !upg && !inProgress && single.code !== 17;
    upgBtn.classList.toggle('hidden', !upg && !inProgress && !maxed);
    upgBtn.classList.toggle('maxed', maxed);
    if (maxed) {
      upgBtn.disabled = true;
      upgBtn.style.removeProperty('--upg-p');
      setHtmlIfChanged(upgBtn, `${UI_SVGS.crown}<span>Son Seviye</span>`);
    }
    upgBtn.classList.toggle('upgrading', inProgress);
    if (inProgress) {
      // Yükseltme sürüyor: buton devre dışı, geri sayım + ilerleme dolgusu gösterilir (DOM sabit kalır!)
      const left = upgradeRemainingSec(single);
      const total = Math.max(1, Number(single.ug[2]) || 1) / Math.max(0.1, store.timeScale || 1);
      const toLv = single.ug[0];
      const tag = single.code >= 1 && single.code <= 5
        ? (store.config?.tiers?.[toLv]?.label || 'Yeni Kademe')
        : `Sv.${toLv}`;
      upgBtn.disabled = true;
      upgBtn.style.setProperty('--upg-p', `${Math.max(0, Math.min(100, (1 - left / total) * 100)).toFixed(1)}%`);
      const progSig = `prog:${single.id}:${tag}`;
      if (upgBtn.dataset.lastHtml !== progSig) {
        upgBtn.dataset.lastHtml = progSig;
        upgBtn.innerHTML = `${UI_SVGS.clock}<span>Yükseltiliyor → ${tag}</span><span class="uc-timer" data-upg-timer>${Math.ceil(left)} sn</span>`;
      } else {
        const timerEl = upgBtn.querySelector('[data-upg-timer]');
        const secStr = `${Math.ceil(left)} sn`;
        if (timerEl && timerEl.textContent !== secStr) timerEl.textContent = secStr;
      }
    } else if (upg && !maxed) {
      const costHtml = [];
      if (upg.gold) costHtml.push(`<img src="assets/ui/ui_gold.webp" alt="" class="uc-res-ico">${upg.gold}`);
      if (upg.food) costHtml.push(`<img src="assets/ui/ui_food.webp" alt="" class="uc-res-ico">${upg.food}`);
      if (upg.wood) costHtml.push(`<img src="assets/ui/ui_wood.webp" alt="" class="uc-res-ico">${upg.wood}`);
      const durHtml = upg.dur ? `<span class="uc-dur">${UI_SVGS.clock}${upg.dur} sn</span>` : '';
      const me = store.players?.[myId];
      const canAffordUpg = !me || ((me.gold ?? 0) >= (upg.gold || 0) && (me.food ?? 0) >= (upg.food || 0) && (me.wood ?? 0) >= (upg.wood || 0));
      upgBtn.disabled = !!upg.lockedByCastle;
      upgBtn.classList.toggle('poor', !upg.lockedByCastle && !canAffordUpg);
      upgBtn.style.removeProperty('--upg-p');
      // DOM düğümlerini her state paketinde yeniden oluşturma -> ilk tıklamanın düşmesini %100 engeller!
      const upgHtml = upg.lockedByCastle
        ? `${UI_SVGS.upgrade}<span>Kale Sv.${upg.reqCastle} Gerekli</span>`
        : `${UI_SVGS.upgrade}<span>${upg.label}</span><span class="uc-cost-row">${costHtml.join(' ')}</span>${durHtml}`;
      setHtmlIfChanged(upgBtn, upgHtml);
    }
  }
  if (allyBtn) {
    allyBtn.classList.toggle('hidden', !isCastle);
    const me = store.players?.[myId];
    const memCount = Array.isArray(me?.allianceMembers) ? me.allianceMembers.length : 1;
    const hasAlly = !!(me?.allianceId && memCount >= 2);
    const maxM = store.config?.maxAllianceMembers || 3;
    allyBtn.classList.toggle('has-ally', hasAlly);
    const badge = hasAlly ? `<span class="ally-cnt-pill">${memCount}/${maxM}</span>` : '';
    setHtmlIfChanged(allyBtn, `${UI_SVGS.alliance}<span>İttifak</span>${badge}`);
  }
  if (rallyBtn) {
    rallyBtn.classList.toggle('hidden', !isCastle);
    rallyBtn.classList.toggle('on', !!store.rallyPlacementMode);
    setHtmlIfChanged(rallyBtn, `${UI_SVGS.pennant}<span>${store.rallyPlacementMode ? 'Yer Seç…' : 'Sancak Taşı'}</span>`);
  }
  if (buyBannerBtn) {
    const bc = toolCost(18);
    buyBannerBtn.classList.toggle('hidden', !isCastle);
    setHtmlIfChanged(buyBannerBtn, `${UI_SVGS.pennant}<span>Sancak Al</span><span class="uc-cost-row"><img src="assets/ui/ui_gold.webp" alt="" class="uc-res-ico">${bc.gold} <img src="assets/ui/ui_wood.webp" alt="" class="uc-res-ico">${bc.wood}</span>`);
  }

  if (sumEl) {
    let sumHtml;
    if (single) {
      sumHtml = `${isCastle ? UI_SVGS.crown : UI_SVGS.recycle}<span>${structLabel(single)}${removableN ? ` · +${refundG} Altın, +${refundW} Odun` : ''}</span>`;
    } else if (n > 1) {
      sumHtml = `${UI_SVGS.recycle}<span>${n} Yapı · +${refundG} Altın, +${refundW} Odun</span>`;
    } else {
      sumHtml = `${UI_SVGS.recycle}<span>Yapı Yıkımı · %50 İade</span>`;
    }
    setHtmlIfChanged(sumEl, sumHtml);
  }
  if (hintEl) {
    const hintText = isCastle
      ? (store.rallyPlacementMode ? 'Toprağında bir nokta seç' : 'Kaleyi yükselt, ittifak kur veya sancaklarını yönet')
      : (single && (single.code === 11 || single.code === 12))
      ? 'Yükselttikçe eğitim hızı ve ordu kapasitesi sınırsız artar'
      : (n > 0 ? 'Seçili yapıları yık veya yükselt' : 'Yıkılacak yapıyı seç');
    if (hintEl.textContent !== hintText) hintEl.textContent = hintText;
  }
  if (btn) {
    btn.classList.toggle('hidden', single && removableN === 0);
    btn.disabled = removableN === 0;
    const armed = store._demolishArmedUntil > performance.now();
    btn.classList.toggle('armed', armed);
    const btnHtml = armed
      ? `${UI_SVGS.recycle}<span>Emin misin? Yık</span>`
      : removableN > 0
      ? `${UI_SVGS.recycle}<span>Yık · +${refundG} / +${refundW}</span>`
      : `${UI_SVGS.recycle}<span>Yık</span>`;
    setHtmlIfChanged(btn, btnHtml);
  }
  const clrBtn = document.querySelector('#demolishBar [data-dm="clear"]');
  if (clrBtn) clrBtn.classList.toggle('hidden', n <= 1 && !store.demolishMode);

  syncBottomBars();
  store.scene?.syncDemolishVisuals?.();
}
store.onDemolishChanged = refreshDemolishUi;

function selectAllMyUnits() {
  const mine = myUnits();
  if (!mine.length) return;
  if (store.demolishMode) setDemolishMode(false);
  if (store.tool) setTool(0);
  store.selectedStructIds.clear();
  store.selectedUnitIds.clear();
  for (const u of mine) store.selectedUnitIds.add(u.id);
  store.activeSelTab = 'units';
  sfx.select?.();
  refreshSelectionUi();
}

function toggleSelectByKind(kind) {
  const mine = myUnits();
  const match = kind === 'all' ? mine : mine.filter((u) => u.t === kind);
  if (!match.length) return showToast('Bu türde askerin henüz yok');
  if (store.demolishMode) setDemolishMode(false);
  if (store.tool) setTool(0);
  store.selectedStructIds.clear();
  const alreadyOnly = store.selectedUnitIds.size === match.length && match.every((u) => store.selectedUnitIds.has(u.id));
  store.selectedUnitIds.clear();
  if (!alreadyOnly) {
    for (const u of match) store.selectedUnitIds.add(u.id);
    store.activeSelTab = 'units';
    sfx.select?.();
  } else {
    sfx.click?.();
  }
  refreshSelectionUi();
}

function selectSquad(sq) {
  const mine = myUnits().filter((u) => u.sq === sq);
  if (!mine.length) return showToast(`Bölük ${ROMAN_SQ[sq] || sq} boş`);
  if (store.demolishMode) setDemolishMode(false);
  if (store.rallyPlacementMode) setRallyMode(false);
  if (store.tool) setTool(0);
  store.selectedStructIds.clear();
  const alreadyOnly = store.selectedUnitIds.size === mine.length && mine.every((u) => store.selectedUnitIds.has(u.id));
  store.selectedUnitIds.clear();
  if (!alreadyOnly) {
    for (const u of mine) store.selectedUnitIds.add(u.id);
    store.activeSelTab = 'units';
    sfx.select?.();
  } else {
    sfx.click?.();
  }
  refreshSelectionUi();
}

function refreshSelectionUi() {
  const mine = myUnits();
  const aliveSet = new Set(mine.map((u) => u.id));
  for (const id of [...store.selectedUnitIds]) {
    if (!aliveSet.has(id)) store.selectedUnitIds.delete(id);
  }

  const byKind = { soldier: 0, archer: 0, knight: 0, paladin: 0, commander: 0 };
  const selByKind = { soldier: 0, archer: 0, knight: 0, paladin: 0, commander: 0 };
  const bySq = { 1: 0, 2: 0, 3: 0 };
  const selBySq = { 1: 0, 2: 0, 3: 0 };

  for (const u of mine) {
    byKind[u.t] = (byKind[u.t] || 0) + 1;
    if (u.sq >= 1 && u.sq <= 3) bySq[u.sq]++;
    if (store.selectedUnitIds.has(u.id)) {
      selByKind[u.t] = (selByKind[u.t] || 0) + 1;
      if (u.sq >= 1 && u.sq <= 3) selBySq[u.sq]++;
    }
  }

  const selN = store.selectedUnitIds.size;
  const totalN = mine.length;

  for (const kind of UNIT_KIND_LIST) {
    const sl = wbTypeSlots[kind];
    if (!sl) continue;
    const c = kind === 'all' ? totalN : (byKind[kind] || 0);
    const sc = kind === 'all' ? selN : (selByKind[kind] || 0);
    setText(sl.cnt, c);
    sl.btn.classList.toggle('empty', c === 0);
    sl.btn.classList.toggle('sel', c > 0 && sc === c);
    sl.btn.classList.toggle('part', sc > 0 && sc < c);
  }

  for (const sq of [1, 2, 3]) {
    const sb = wbSquadBtns[sq];
    const c = bySq[sq];
    const exactMatch = c > 0 && selBySq[sq] === c && selN === c;
    if (sb) {
      setText(sb.cnt, c);
      sb.btn.classList.toggle('empty', c === 0);
      sb.btn.classList.toggle('sel', exactMatch);
    }
    const dockSq = document.querySelector(`#tacticalDock .td-roman-sq[data-sq="${sq}"]`);
    if (dockSq) {
      dockSq.classList.toggle('populated', c > 0);
      dockSq.classList.toggle('active', exactMatch);
    }
  }

  const chipsWrap = $('tdCompChips');
  if (chipsWrap && selN > 0) {
    const order = ['commander', 'paladin', 'soldier', 'archer', 'knight'];
    const presentKinds = order.filter((k) => selByKind[k] > 0);
    const sig = presentKinds.map((k) => `${k}:${selByKind[k]}:${byKind[k]}`).join('|');
    if (chipsWrap.dataset.sig !== sig) {
      chipsWrap.dataset.sig = sig;
      chipsWrap.innerHTML = presentKinds.map((k) => {
        const meta = UNIT_KIND_META[k];
        const focused = presentKinds.length === 1;
        return `<button type="button" class="td-chip${focused ? ' focused' : ''}" data-filter-kind="${k}" title="${meta.label} sınıfını filtrele (tekrar tıkla: tüm ${meta.label} birimlerini seç)">`
          + `<i class="td-yuz" style="--k:${UNIT_KIND_LIST.indexOf(k) - 1}"></i><span class="td-chip-lbl">${meta.label}</span><span class="td-chip-cnt">${selByKind[k]}</span></button>`;
      }).join('');
    }

    // Seçili birliklerin ağırlıklı taktik duruşunu kayar göstergede vurgula
    const stCount = { a: 0, d: 0, r: 0 };
    for (const u of mine) {
      if (store.selectedUnitIds.has(u.id)) {
        const k = u.st === 'd' ? 'd' : u.st === 'r' ? 'r' : 'a';
        stCount[k]++;
      }
    }
    const dom = stCount.r >= stCount.a && stCount.r >= stCount.d ? 'retreat'
      : stCount.d >= stCount.a ? 'defensive' : 'aggressive';
    const idxMap = { aggressive: 0, defensive: 1, retreat: 2 };
    const seg = $('tdStanceSeg');
    if (seg) {
      if (seg.dataset.active !== dom) {
        seg.style.setProperty('--st-idx', String(idxMap[dom] ?? 0));
        seg.dataset.active = dom;
      }
    }
    for (const btn of document.querySelectorAll('#tacticalDock .td-stance')) {
      btn.classList.toggle('on', btn.dataset.stance === dom);
    }
  } else if (chipsWrap && selN === 0 && chipsWrap.dataset.sig) {
    chipsWrap.dataset.sig = '';
    chipsWrap.innerHTML = '';
  }

  syncBottomBars();
  store.scene?.syncSelectionVisuals?.();
  if (selByKind.commander > 0) loadFp();        // ilk indirme başarısız olduysa yeniden dener; sahneyi eye.js yükletir
}
store.onSelectionChanged = refreshSelectionUi;

window.__handleMobileBack = () => {
  if (exitFp('geri')) return true;
  if (window.__handleAllianceBack?.()) return true;
  if (cancelAim()) return true;
  if (openCat) { store.closeTray(); return true; }
  if (store.rallyPlacementMode) { setRallyMode(false); return true; }
  if (store.selectMode === 'box') { setSelectMode('pan'); return true; }
  if (store.demolishMode || store.selectedStructIds.size > 0) { setDemolishMode(false); return true; }
  if (store.tool) { setTool(0); return true; }
  if (store.selectedUnitIds.size > 0) { store.selectedUnitIds.clear(); refreshSelectionUi(); return true; }
  return false;
};

const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const META_M8 = 'assets/continent/meta.json';

/**
 * Açılış sırası: film index.html'den oynamaya başlar; lobi hemen kurulur; ekran kartı o sırada ayrı iş parçacığında uyanır; sonra Phaser,
 * ilk kıta görüntüsü ve sahne; ardından birlik görüntüleri, efektler ve komutanın gözü (hepsiniYukle). Hepsi hazır olunca giriş açılır
 * (perdeAc: filmden görsele). Yavaş ağda ve süren maça dönüşte giriş kıtayla açılır, kalanlar arkadan sırayla iner (ondenIsit).
 */
async function boot() {
  const uyandi = isit();
  for (const m of ['./scene.js', './scene/gpu.js', './zemin.js']) modulIndir(m);
  const [manifest, meta] = await Promise.all([json('assets/manifest.json'), json(META_M8)]);
  store.manifest = manifest;
  const yol = manifest?.continent3d || META_M8;
  store.continent3d = yol === META_M8 ? meta : await json(yol);
  store.mapId = 'm8';
  if (store.continent3d) store.continent3dByMap.m8 = store.continent3d;
  const ilk = store.continent3d?.seasons?.[store.season];
  onYukle(ilk?.overviewSmall || ilk?.overview);
  bitkiYukle('m8');
  buildPalette();
  buildWarbandRail();
  setupUiHandlers();
  connectServer();

  try {
    await uyandi;
    await ilkBoya();
    // Ses aygıtı soğukken ilk tıklamadaki ses bağlamı (sfx.js) ana iş parçacığını 100-600 ms tutar: tarayıcının ses hizmeti önden, eşzamansız uyansın
    navigator.mediaDevices?.enumerateDevices?.().catch(() => {});
    await isit();
    // Zeminin gölgelendiricileri Phaser inerken işçide derlenir; çizim yüzeyi kurulmadan biter, yoksa ana iş parçacığı onları bekler
    const zeminHazir = import('./zemin.js').then((z) => isit(z.agirKaynaklar?.())).catch(() => {});
    ilerle('betik', 0.4);
    await phaserBetigi();
    ilerle('betik', 1);
    await kare();
    const [{ BlitzScene }, gpu] = await Promise.all([import('./scene.js'), import('./scene/gpu.js'), zeminHazir]);
    await kare();
    // Boyutu 0 olan sayfada (gizli çerçeve, küçültülmüş pencere) çizim yüzeyi kurulamaz, harita açılmadan kalır: görünene dek bekle
    while (!app.clientWidth || !app.clientHeight) await new Promise((ok) => setTimeout(ok, 150));
    await new Promise((ok) => {
      window.game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game',
        backgroundColor: '#0b1622',
        scale: { mode: Phaser.Scale.RESIZE, width: Math.max(320, app.clientWidth || window.innerWidth), height: Math.max(480, app.clientHeight || window.innerHeight) },
        render: { antialias: true, powerPreference: 'high-performance' },
        // Ses sfx.js'tedir, Phaser efekti kullanılmıyor: ses bağlamı (~35 ms) ve 15 efekt gölgelendiricisi (~90 ms) kurulmasın
        audio: { noAudio: true }, disablePreFX: true, disablePostFX: true,
        callbacks: { postBoot: ok },
      });
      // Oyunun kullanmadığı çizim hatları: gölgelendiricileri açılışta boşuna derlenmesin (~50 ms)
      const W = Phaser.Renderer.WebGL?.Pipelines, hatlar = window.game.renderer?.pipelines?.classes;
      if (hatlar) for (const ad of [W.LIGHT_PIPELINE, W.POINTLIGHT_PIPELINE, W.ROPE_PIPELINE, W.BITMAPMASK_PIPELINE]) hatlar.delete(ad);
    });
    ilerle('sahne', 0.5);
    // Birleşik çizim hattı tek başına ~120 ms derlenir: önce işçi derler, sahne aynı kaynağı önbellekten alır
    const kaynak = gpu.agirKaynaklar?.(window.game.renderer);
    if (kaynak) await isit(kaynak);
    await kare();
    await new Promise((ok) => { store.onSceneReady = ok; window.game.scene.add('blitz', BlitzScene, true); });
  } catch (e) {
    console.error('Harita açılamadı:', e);
    perdeHata('Harita açılamadı. Sayfayı yenile.');
    return;
  }

  const syncCanvasSize = () => {
    const cw = Math.max(320, app.clientWidth);
    const ch = Math.max(400, app.clientHeight);
    window.game?.scale?.resize(cw, ch);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncCanvasSize).observe(app);
  window.addEventListener('resize', syncCanvasSize);

  // Google Fonts (Alegreya SC / Alegreya / Manrope) yüklendikten sonra Phaser canvas metinlerini keskinleştir
  document.fonts?.ready?.then(() => store.scene?.refreshTypography?.());

  // Kıta sunucudan gelir; bağlantı gecikirse perde yine de açılır (lobi kendi uyarısını verir)
  for (let i = 0; !store.continent && i < 40; i++) await new Promise((r) => setTimeout(r, 100));
  lookHome(0);
  store.scene.power?.onTierChange?.((pw) => sadeAyarla(pw?.q?.backdrop === false, pw?.q?.film === false));
  await kare();
  ilerle('kurulum', 1, 'Birlikler toplanıyor');
  // Kıtanın ilk karelerinde ekran kartı doludur; doku yazmaya o bitince başla
  await bosAn();
  store.scene._sanatYukle();
  // Maçta takılma olmasın: gereken her şey çubuk dolarken iner. Yavaş ağda beklenmez, kalanı aşağıdaki sıra getirir
  await hepsiniYukle(() => new Promise((ok) => { if (store.scene.sanatHazir) ok(); else sanatBekler.push(ok); }), async () => { await loadFp(); await fpMod?.modulleriGetir(); });
  perdeAc();
  isitmaBitti();
  await bosAn();
  loadFp();
  while (store.scene && !store.scene.sanatHazir) await new Promise((r) => setTimeout(r, 500));      // birlik görüntüleri önce
  await bosAn();
  ondenIsit();
}
const sanatBekler = [];
const bosAn = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 300)));

/** Oyuncunun kalesine süzül. Kamerayı maç başında yalnız burası oynatır: iki çağrı iki süzülmeyi çakıştırıyordu */
function lookHome(ms) {
  const z = store.mode === 'playing' ? store.players?.[store.myPlayerId]?.homeZoneId : null;
  if (z !== undefined && z !== null) store.scene?.zoomToZone(z, null, ms);
}

/** Birlik görüntüleri inerken maça girildiyse ne beklendiği görünsün */
store.onArtProgress = (p) => {
  ilerle('birlik', p * 0.97);
  const el = $('sanatNotu');
  if (!el) return;
  setText(el.lastElementChild, `%${Math.round(p * 100)}`);
  el.classList.toggle('hidden', p >= 1 || store.mode !== 'playing');
};
store.onArtReady = () => { $('sanatNotu')?.remove(); for (const ok of sanatBekler.splice(0)) ok(); };

let socket = null;
function connectServer() {
  socket = io(SERVER_URL);
  const urlInvite = new URLSearchParams(location.search).get('invite');
  const nickInput = $('nickInput');
  const savedNick = getSavedNick();
  if (nickInput && savedNick) nickInput.value = savedNick;

  let inviteUsed = false;
  socket.on('connect', () => {
    socket.emit('auth', { token: getOrMakeToken(), nickname: (nickInput?.value || savedNick || '').trim(), inviteCode: urlInvite || null }, (res) => {
      if (!res?.ok) return showToast(res?.error || 'Bağlantı hatası');
      if (res.profile) store.profile = res.profile;
      if (res.continent) applyContinentInit(res, !!res.reconnected); // yeniden bağlanma: maç verisi ack ile de gelir
      else if (res.lobby && store.mode === 'playing') {
        // Bağlantı kopukken maç bitti (continent:ended kaçtı): oyun kipi açık kalırsa salonda F yetenek, Esc maç menüsü açar
        leaveMatchView();
        showToast('Bağlantı kopukken sefer bitti', { dur: 3200 });
      }
      LobbyUi.onAuth(res);
      if (!res.lobby && urlInvite && !inviteUsed && !res.reconnected) {
        inviteUsed = true;
        history.replaceState(null, '', location.pathname);
        LobbyUi.joinByCode(urlInvite);
      }
    });
  });

  LobbyUi.init({
    getSocket: () => socket,
    store,
    showToast,
    haptic,
    sfx,
    // Ana ekrana dönüş: vitrin kıtasını yeniden iste (auth, lobide olmayan oyuncuya vitrin gönderir)
    onGoHome: () => {
      document.getElementById('endModal')?.classList.add('hidden');
      socket.emit('auth', { token: getOrMakeToken(), nickname: (nickInput?.value || getSavedNick() || '').trim() }, () => {});
    },
    // Esc ile oyun içi bir seçim/araç iptal edildiyse menü açılmaz
    consumeGameEscape: () => performance.now() - (store._escConsumedAt || 0) < 80,
  });

  socket.on('continent:init', (payload) => applyContinentInit(payload, false));
  socket.on('continent:reconnect', (payload) => applyContinentInit(payload, true));
  socket.on('lobby:kita', odaKitasi);
  socket.on('continent:slotUpdated', (ev) => {
    if (ev.continentId !== store.continentId) return;
    store.slots[ev.slotIndex] = ev.player.id;
    store.players[ev.player.id] = ev.player;
    if (ev.zoneOwners) store.zoneOwners = ev.zoneOwners;
    updateLandingMeta();
    store.scene?.syncState();
  });

  socket.on('continent:state', (packet) => {
    const st = receiveState(packet, socket);
    if (!st) return;
    etkiOlay(st.events);
    if (store.mode !== 'playing') updateLandingMeta();
    if (store.mode === 'playing' && isFpActive()) {
      // Birinci şahısta RTS arayüzü görünmez: pahalı paneller saniyede bir, saat her pakette
      putClock();
      if (performance.now() - rtsUiAt > 1000) refreshRtsUi();
    } else if (store.mode === 'playing') {
      // Birimler hemen, yapılar ve arayüz sıradaki karelerde: paket tek kareyi şişirmez
      if (store.scene) store.scene.syncPaket(PAKET_ARAYUZ); else for (const is of PAKET_ARAYUZ) is();
    }
    if (store.mode !== 'playing' || isFpActive()) store.scene?.syncState();
    if (st.events?.length) store.scene?.handleCombatEvents?.(st.events);
    newsState();
    fpMod?.fpState(st);
  });

  socket.on('continent:ended', (ev) => {
    if (ev.continentId !== store.continentId) return;
    if (!store.myPlayerId) return; // yer seçimi/izleyici: sonuç kartı yalnız oyunculara
    leaveMatchView();
    showEndModal(ev);
  });
}

// Harita (2/3/6/8 kişilik) karo meta'sı. Hızlı oda değişiminde geç gelen eski yanıt yeni haritayı ezmesin diye
// her istek sıra numarası alır; yalnız en son istenen harita uygulanır.
let mapLoadSeq = 0;
async function fetchMapMeta(mapId) {
  if (store.continent3dByMap[mapId] !== undefined) return store.continent3dByMap[mapId];
  const url = mapId === 'm8'
    ? (store.manifest?.continent3d || 'assets/continent/meta.json')
    : (store.manifest?.continentMaps?.[mapId] || `assets/continent_${mapId}/meta.json`);
  let meta = null;
  try {
    const r = await fetch(url);
    if (r.ok) meta = await r.json();
  } catch {}
  // Yanlış harita: boyu ya da seed'i tutmuyor (aynı boydaki çeşitlerin genişliği eşittir, onları seed ayırır)
  const c = store.continent;
  if (meta?.worldW && c?.mapId === mapId && (meta.worldW !== c.worldW || (c.seed && meta.seed !== c.seed))) meta = null;
  if (meta) store.continent3dByMap[mapId] = meta;      // inmeyen meta saklanmaz: sonraki geçişte yeniden denenir
  return meta;
}

function ensureContinentMap(mapId) {
  if (mapId === store.mapId) return;      // aynı harita yeniden istendi: yoldaki yanıt geçerli kalır (sayı artarsa zemin hiç gelmez)
  const seq = ++mapLoadSeq;
  dropPacks(store.mapId);                 // eski haritanın 3B paketi ve karo listesi bırakılır; görüntüleri switchContinentMap siler
  delete store.continent3dByMap[store.mapId];
  // Eski haritanın görüntüsü yeni kıtanın altında bir an bile görünmesin: meta gelene kadar render'sız (okyanus + sınırlar)
  store.mapId = mapId;
  store.continent3d = null;
  store.scene?.switchContinentMap(mapId);
  bitkiYukle(mapId);
  fetchMapMeta(mapId).then((meta) => {
    if (seq !== mapLoadSeq || store.mapId !== mapId) return;   // bu arada başka harita istendi
    store.continent3d = meta;
    store.scene?.switchContinentMap(mapId);
  });
}

/**
 * Parşömenin arkasındaki kıta, odanın haritasıdır: önizleme, arka plan ve başlayacak maç aynı yeri gösterir. Boy art arda değiştirilirken
 * yalnız son istenen açılır. Odadan çıkınca vitrin (m8) auth yanıtıyla geri gelir (onGoHome).
 */
let kitaT = 0;
function odaKitasi(p) {
  clearTimeout(kitaT);
  if (!p?.continent) return;
  const ac = () => {
    const l = store.lobby;
    if (l?.id !== p.lobbyId || l.mapId !== p.mapId || (l.state !== 'lobby' && l.state !== 'countdown')) return;      // bu arada çıkıldı, harita değişti ya da sefer başladı
    if (store.mode === 'landing' && store.continent?.mapId === p.mapId) return;
    applyContinentInit({ continentId: `oda_${p.mapId}`, showcase: true, continent: p.continent, config: store.config }, false);
  };
  if (store.continent) kitaT = setTimeout(ac, 400); else ac();
}

/**
 * Maça ait her kip, seçim ve pencere kapanır. Maç bitişi ve kıta değişimi aynı yerden geçer: biri unutulunca
 * açık kalan pencere (ör. sıralama tablosu) salondaki HAZIR düğmesinin üstünü örtüyor, SEÇ kipi yeni maça taşınıyordu.
 */
function resetMatchUi() {
  store.selectedUnitIds.clear();
  setTool(0);
  setDemolishMode(false);
  setRallyMode(false);
  setSelectMode('pan');
  store.closeTray();
  store.activeSelTab = 'units';
  closeAllianceModal();
  closeStandingsModal();
  store.scene?._cancelSelBox?.();
}

/** Maç bu oyuncu için bitti: komutan sahnesi, nişan, rehber ve bütün oyun kipleri kapanır */
function leaveMatchView() {
  closeFp();
  store.mode = 'ended'; resetMatchUi(); refreshSelectionUi();
  store.finale = false; cancelAim(); updateHeroBar(); updateGuide();
  girisHazirla();
}

/** Durum paketinin arayüz işleri; her biri store'un son hâlini okur (scene.js → syncPaket) */
const PAKET_ARAYUZ = [
  () => updateGameHud(),
  () => {
    refreshSelectionUi();
    if (store.demolishMode || store.selectedStructIds.size > 0) refreshDemolishUi();
  },
  () => {
    renderAllianceVoteCards();
    if (isAllianceModalOpen()) renderAllianceModal();
    if (isStandingsModalOpen()) renderStandingsModal();
  },
];

let rtsUiAt = 0;
function refreshRtsUi() {
  rtsUiAt = performance.now();
  updateGameHud();
  refreshSelectionUi();
}

function applyContinentInit(data, isReconnect) {
  // Yeni bağlantı hep kuşbakışında başlar (sunucu komutanı bırakır); başka maça geçildiyse sahne de boşaltılır
  // Kısa kopmada seçim elde kalır (ölenleri refreshSelectionUi ayıklar); başka maça geçince sıfırlanır
  // Yer seçiminden maça geçiş aynı kıtadadır: kamera en uzak bakışa atlamaz, oyuncunun baktığı yerden kalesine süzülür
  const sameLand = data.continentId === store.continentId && !!store.continent && data.continent?.worldW === store.continent.worldW;
  const keepSel = isReconnect && data.continentId === store.continentId && data.myPlayerId === store.myPlayerId ? [...store.selectedUnitIds] : [];
  if (data.continentId === store.continentId) exitFp('yeniden bağlanma');
  else {
    closeFp('maç değişti');
    // Açılış paketi yapı listesi taşımaz: ilk durum paketine kadar eski maçın kaleleri yeni haritada duruyordu
    store.structures = []; store._lastWinterWarn = '';
  }
  clearNews();
  store.profile = data.profile || store.profile;
  store.continentId = data.continentId; store.inviteCode = data.inviteCode;
  store.continent = data.continent; store.config = data.config;
  store.unitStats = data.config?.unitStats || null;
  store.slots = data.slots || new Array(data.continent?.spawnZoneIds?.length || 8).fill(null);
  store.zoneOwners = data.zoneOwners || []; store.contestedZones = data.contestedZones || []; store.gates = null;
  store.players = data.players || {}; store.season = data.season || 'spring';
  store.units = data.units || []; store.wolfDens = data.wolfDens || [];
  store.alliances = data.alliances || [];
  store.allianceProposals = data.allianceProposals || [];
  store.mountains = data.mountains || [];
  store.terrainGrid = data.terrainGrid || null;
  store._terrainGridDec = null;
  store.timeScale = data.timeScale || 1;
  store.elapsed = data.elapsed || 0; store.matchDur = data.matchDur || 720;
  store.timeLeft = Math.max(0, store.matchDur - store.elapsed);
  store.peaceLeft = Math.max(0, (data.peaceDur || 0) - store.elapsed); store.stormRing = data.stormRing || 0;
  store.lakesFrozen = !!data.lakesFrozen; store.leaderId = data.leaderId || null;
  resetMatchUi();
  etkiKur();
  for (const id of keepSel) store.selectedUnitIds.add(id);

  if (store.profile) {
    const nickInput = $('nickInput');
    if (nickInput && !nickInput.value) nickInput.value = store.profile.nickname;
    $('landTrophies').textContent = String(store.profile.trophies ?? 0);
  }
  $('endModal')?.classList.add('hidden');
  clearAllianceFeed();
  refreshCardStates();

  if (data.myPlayerId) {
    store.myPlayerId = data.myPlayerId;
    enterPlayingMode(store.players[data.myPlayerId]?.homeZoneId);
  } else {
    store.myPlayerId = null; store.mode = 'landing';
    store.showcase = !!data.showcase;
    app.classList.remove('mode-playing'); app.classList.add('mode-landing');
    $('gameHud')?.setAttribute('aria-hidden', 'true');
    refreshTreasury();
  }
  store.finale = false; store.abilityAim = null;
  $('finaleBanner')?.classList.add('hidden');

  updateLandingMeta();
  store.scene?.loadContinent(store.continent, { preserveCamera: sameLand });
  ensureContinentMap(store.continent?.mapId || 'm8');
  store.scene?.syncState();
  refreshSelectionUi();
  // Kısa kopmada oyuncu baktığı yerde kalır
  if (!isReconnect || !sameLand) lookHome(isReconnect ? 350 : 1050);
}

/** Sunucunun tanıdığı yeteneklerin düğmeleri görünür (ayarı gelmeyen gizli kalır); basmayı ve beklemeyi heroBar.js yönetir */
function syncAbilityButtons() {
  const defs = store.config?.heroAbilities?.commander;
  for (const b of document.querySelectorAll('#heroBar [data-ability]')) {
    const ab = defs?.[b.dataset.ability];
    b.classList.toggle('hidden', !ab);
    if (ab?.desc) b.setAttribute('aria-label', `${ab.label} [${b.querySelector('kbd')?.textContent}]: ${ab.desc}`);       // görünen açıklama: görev kartı (heroBar.js)
  }
}

function enterPlayingMode(homeZoneId) {
  store.mode = 'playing';
  app.classList.remove('mode-landing'); app.classList.add('mode-playing');
  $('gameHud')?.setAttribute('aria-hidden', 'false');
  if (homeZoneId !== undefined && homeZoneId !== null) store.selectedZoneId = homeZoneId;
  startGuide();
  syncAbilityButtons();
  updateGameHud();
  refreshSelectionUi();
}

function updateLandingMeta() {
  const filled = (store.slots || []).filter((s) => s !== null).length;
  const meta = $('landContinentMeta');
  setText(meta, `${filled}/8 Kıyı`);
}

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Üst çubuk. Paket yolunda (saniyede 10) çalışır: düğümler bir kez bulunur, değişmeyen sayı için yazı bile kurulmaz,
// ipucu metinleri (title) ancak fare çubuğun üstüne gelince yazılır.
let bar = null;
function buildBar() {
  const at = (id, cls) => $(id).querySelector(cls);
  const res = (id, key, label) => ({ el: $(id), key, label, val: at(id, '.val'), rate: at(id, '.rate'), v: null, r: null, full: false });
  bar = {
    res: [res('rGold', 'gold', 'Altın'), res('rFood', 'food', 'Yemek'), res('rWood', 'wood', 'Odun')],
    army: at('rArmy', '.val'), armyCap: at('rArmy', '.cap'), ally: $('rAllyArmy'), allyVal: at('rAllyArmy', '.val'),
    hearth: $('rHearth'), hearthVal: at('rHearth', '.val'), hearthCap: at('rHearth', '.cap'),
    zones: at('rZones', '.val'), rank: at('rRank', '.val'), swatch: $('myKingdomSwatch'), top: $('topBar'),
    emblem: $('seasonEmblem'), season: $('seasonName'), clock: $('matchClock'), badge: $('seasonBadge'),
    was: {},           // son yazılan sayılar ve sınıflar
  };
  bar.hearth.classList.remove('hidden'); $('sepHearth').classList.remove('hidden');   // Aş Ocağı bütün mevsimlerde görünür: kışa hazırlık
  $('rZones').querySelector('.cap').textContent = '';
  bar.top.addEventListener('pointerover', barTips);
}
/** Değişince yaz: sayı aynıysa metin kurulmaz */
function put(key, el, v, pre = '') { if (bar.was[key] !== v) { bar.was[key] = v; setText(el, pre + v); } }
function flag(key, el, name, v) { if (bar.was[key] !== v) { bar.was[key] = v; el.classList.toggle(name, v); } }

const clockAt = { sec: -1 };
function putClock() {
  const sec = Math.max(0, Math.ceil(store.timeLeft ?? 720));
  if (sec !== clockAt.sec) { clockAt.sec = sec; setText($('matchClock'), formatClock(sec)); }
}

const hearthCap = (me) => me.winterHearthCap ?? 8;
const allied = (me) => !!(me.allianceId && (me.allianceMembers?.length || 1) >= 2);
function myProposal(me) {
  const l = store.allianceProposals;
  for (let i = 0; l && i < l.length; i++) if (l[i].senderId === me.id) return l[i];
  return null;
}

/** Üst çubuğun fare ipuçları */
function barTips() {
  const me = store.players[store.myPlayerId];
  if (!me || !bar) return;
  const sCap = me.storageCap || 600;
  for (const r of bar.res) setTitle(r.el, r.full ? `${r.label} deposu dolu (${r.v}/${sCap}) — Ana Kaleyi yükselt` : `${r.label} (${r.v}/${sCap})`);
  const cap = hearthCap(me), over = (me.army ?? 0) > cap, starving = me.winterStatus === 'starving';
  setTitle(bar.hearth, store.season === 'winter'
    ? (starving ? 'AÇLIK & ZEHİRLENME! Yemek bitti — Hemen Aşçı Kampı kur!'
      : over ? `Kış Ocağı Yetersiz (${me.army}/${cap})! Fazla askerler donup can kaybediyor — Aşçı Kampı kur!`
        : `Kış Aş Ocağı Yeterli (${me.army}/${cap}) — Ordu kışı rahat geçiriyor.`)
    : (over ? `Kışa Hazırlık: Aş Ocağı yetersiz (${me.army}/${cap}) — Kış gelmeden Aşçı Kampı kur!`
      : `Kışa Hazırlık: Aş Ocağı ${me.army}/${cap} askere yetiyor.`));
  if (allied(me)) setTitle(bar.ally, `${me.allianceName || 'İttifak'} · Ortak Askeri Birlik: ${bar.was.ally} (${me.allianceMembers.length}/3 Krallık)`);
  else if (myProposal(me)) setTitle(bar.ally, `Davet Onayı Bekleniyor · Ortak Askeri Birlik Öngörüsü: ${bar.was.ally}`);
}

function updateGameHud() {
  const me = store.players[store.myPlayerId];
  if (!me) return;
  if (!bar) buildBar();
  const full = (me.storageCap || 600) * 0.95, army = me.army ?? 0;
  for (let i = 0; i < 3; i++) {
    const r = bar.res[i], v = me[r.key] ?? 0, rate = me.rates?.[r.key] ?? 0;
    if (r.v !== v) { r.v = v; setText(r.val, v); }
    if (r.full !== v >= full) { r.full = !r.full; r.el.classList.toggle('cap-full', r.full); }
    if (r.r !== rate) { r.r = rate; setText(r.rate, `${rate >= 0 ? '+' : ''}${rate}`); r.rate.classList.toggle('neg', rate < 0); }
  }
  put('army', bar.army, army); put('armyCap', bar.armyCap, me.armyCap ?? 24, '/');

  // Ortak İttifak Askeri Birliği Rozeti (aktif ittifak veya davet gönderilmiş ortak öngörü!)
  const pact = allied(me), prop = pact ? null : myProposal(me);
  flag('noAlly', bar.ally, 'hidden', !pact && !prop);
  if (pact || prop) {
    put('ally', bar.allyVal, pact ? (me.allianceArmy ?? army) : (prop.jointArmy ?? army));
    const col = me.allianceColor || '#5effd8';
    if (bar.was.pact !== col) { bar.was.pact = col; bar.ally.style.setProperty('--pact-col', col); }
  }

  // Kış Aş Ocağı besleme & ısınma göstergesi: TÜM mevsimlerde görünür (kışa hazırlık için!)
  const hCap = hearthCap(me), ws = me.winterStatus || 'warm', winter = store.season === 'winter', over = army > hCap;
  put('hearth', bar.hearthVal, army); put('hearthCap', bar.hearthCap, hCap, '/');
  flag('hWarn', bar.hearth, 'warn', ws === 'hungry' || over);
  flag('hDanger', bar.hearth, 'danger', winter && (ws === 'starving' || over));
  if (!winter) store._lastWinterWarn = '';
  else if (ws !== 'warm' && store._lastWinterWarn !== ws) {
    store._lastWinterWarn = ws;
    showToast(ws === 'starving' ? 'KIŞ AÇLIĞI! Erzak tükendi — Aşçı Kampı kur!' : `Kış soğuğu! Aş Ocağı (${army}/${hCap}) yetersiz — Aşçı Kampı kur!`, { dur: 4500 });
  }

  let owned = 0;
  for (let i = 0; i < store.zoneOwners.length; i++) if (store.zoneOwners[i] === me.id) owned++;
  put('zones', bar.zones, owned);

  // Sıra: benden çok puanlı olanlar (eşitlikte listede önce gelen öndedir)
  let rank = 1, past = false;
  const score = me.score || 0;
  for (const id in store.players) {
    if (id === me.id) { past = true; continue; }
    const s = store.players[id].score || 0;
    if (s > score || (s === score && !past)) rank++;
  }
  put('rank', bar.rank, rank, '#');
  if (me.color && bar.was.color !== me.color) { bar.was.color = me.color; bar.swatch.style.background = me.color; }

  if (_lastSeasonSvg !== store.season) {
    _lastSeasonSvg = store.season;
    bar.top.className = `s-${store.season}`;
    bar.emblem.innerHTML = SEASON_SVGS[store.season] || SEASON_SVGS.spring;
    setText(bar.season, SEASON_LABELS[store.season] || 'İlkbahar');
  }
  putClock();
  flag('finale', bar.badge, 'finale', !!store.finale);
  updateHeroBar();
  updateGuide();
  refreshCardsLight(me, owned);
}

const CHEST_LABELS = { wood: 'Ahşap Sandık', silver: 'Gümüş Sandık', gold: 'Altın Sandık', royal: 'Kraliyet Sandığı' };
const TROPHY_SVG = '<svg class="trophy-svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3h10v2h2.5a.5.5 0 0 1 .5.5V7c0 2.1-1.4 3.8-3.4 4.2A4.9 4.9 0 0 1 11 13.9V16h3v2H6v-2h3v-2.1a4.9 4.9 0 0 1-3.6-2.7C3.4 10.8 2 9.1 2 7V5.5a.5.5 0 0 1 .5-.5H5V3zm-1.5 3.5V7c0 1.2.7 2.2 1.8 2.6-.2-.7-.3-1.4-.3-2.1V6.5H3.5zm13 0H15v1c0 .7-.1 1.4-.3 2.1 1.1-.4 1.8-1.4 1.8-2.6v-.5z"/></svg>';

function showEndModal(ev) {
  const modal = $('endModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  const myRw = ev.rewardsByPlayer?.[store.myPlayerId];
  const rank = myRw?.rank || 0;
  $('endTitle').textContent = rank === 1 ? 'Zafer! Kıta Senin' : 'Sefer Bitti';
  $('endRank').textContent = rank ? String(rank) : '';
  $('endRank').title = rank ? `${rank}. oldun` : '';
  const rarity = ['wood', 'silver', 'gold', 'royal'].includes(myRw?.chestRarity) ? myRw.chestRarity : null;
  $('endRewardRow').innerHTML = myRw
    ? `<span class="end-coin">${TROPHY_SVG}<b>+${myRw.trophyDelta}</b><i>kupa</i></span><span class="end-coin"><img src="assets/ui/ui_gold.webp" alt=""><b>+${myRw.goldDelta}</b><i>altın</i></span>`
      + (rarity ? `<button type="button" class="end-chest" data-open-treasury><img src="assets/ui/chest_${rarity}.webp" alt=""><span><b>${CHEST_LABELS[rarity]}</b><i>Dokun, aç</i></span></button>` : '')
    : '';
  renderEndSummary($('endStory'), ev, { myId: store.myPlayerId, esc: escHtml });
  (myRw?.rank === 1 ? sfx.victory : myRw && myRw.rank > (ev.standings || []).length / 2 ? sfx.defeat : sfx.reveal)?.();
  refreshTreasury();
}

function setupUiHandlers() {
  setupMonthlyModal();
  setupTreasury({ socket: () => socket, toast: showToast, esc: escHtml });
  setupGuide();
  setupHeroBar({
    socket: () => socket, toast: showToast, refreshSelection: refreshSelectionUi, worldScale: WORLD_SCALE,
    beforeAim: () => kipAc('nisan'),
  });
  const nickInput = $('nickInput');
  // Takma ad: yazıldıkça (kısa gecikmeyle), Enter'a basınca ve odaktan çıkınca sunucuya kaydedilir.
  // Sunucu profile kalıcı yazar; sunucu/lobi/sıralama/maç sonu ekranlarında tüm oyuncular bu adı görür.
  let nickTimer = null;
  const saveNick = () => {
    clearTimeout(nickTimer);
    const val = nickInput.value.replace(/\s+/g, ' ').trim().slice(0, 18);
    if (!val) return; // boş ad kaydedilmez, mevcut ad korunur
    try { localStorage.setItem(NICK_KEY, val); } catch {}
    if (socket?.connected && store.mode === 'landing') {
      socket.emit('auth', { token: getOrMakeToken(), nickname: val }, (res) => {
        if (res?.profile) {
          store.profile = res.profile;
          if (document.activeElement !== nickInput) nickInput.value = res.profile.nickname;
        }
      });
    }
  };
  nickInput?.addEventListener('input', () => { clearTimeout(nickTimer); nickTimer = setTimeout(saveNick, 450); });
  nickInput?.addEventListener('change', saveNick);
  nickInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { saveNick(); nickInput.blur(); } });
  nickInput?.addEventListener('blur', () => {
    saveNick();
    if (!nickInput.value.trim() && store.profile?.nickname) nickInput.value = store.profile.nickname;
  });

  $('btnQuality')?.addEventListener('click', () => { haptic('light'); openQualityDialog(); });
  $('btnCopyInvite')?.addEventListener('click', () => { haptic('light'); LobbyUi.joinByCode(''); });

  store.claimSlot = (slotIndex, quick = false) => {
    unlockAudio();
    if (!socket?.connected) return;
    // Yer seçimindeyse kıyı ayır; ana ekrandaysa (vitrin) önce sunucu seçilmeli
    if (LobbyUi.pickSlot(slotIndex)) return;
    if (store.showcase || store.lobby) { showToast('Önce bir sunucuya katıl.'); LobbyUi.openBrowser(); return; }
    socket.emit('continent:claimSlot', { slotIndex, quick }, (res) => {
      if (res?.error) return showToast(res.error);
      sfx.build?.();
      if (res.init) applyContinentInit(res.init, !!res.reconnected);
    });
  };

  store.buildBatch = (tier, cells) => {
    unlockAudio();
    socket?.emit('continent:buildBatch', { tier, cells }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error, { dur: res.limit ? 3600 : 1800 }); }
      sfx.build?.();
      // Sürüklenen kulelerin bir kısmı karakol seviyesi sınırına takıldıysa nedenini göster
      if (res?.warning) showToast(res.warning, { dur: 3600 });
    });
  };

  store.buildCamp = (code, gx, gy) => {
    unlockAudio();
    socket?.emit('continent:buildCamp', { code, gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error, { dur: res.limit ? 3600 : 1800 }); }
      sfx.build?.();
      if (res?.label) showToast(`${res.label} kuruldu`);
      setTool(0);
    });
  };

  let _upgInFlight = false;
  let _upgSafetyT = null;
  const _clearUpgLock = () => { _upgInFlight = false; if (_upgSafetyT) { clearTimeout(_upgSafetyT); _upgSafetyT = null; } };
  const _startUpgLock = () => { _upgInFlight = true; if (_upgSafetyT) clearTimeout(_upgSafetyT); _upgSafetyT = setTimeout(() => { _upgInFlight = false; _upgSafetyT = null; }, 1500); };

  store.upgradeCastle = () => {
    if (_upgInFlight) return;
    _startUpgLock();
    unlockAudio();
    socket?.emit('continent:upgradeCastle', {}, (res) => {
      _clearUpgLock();
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.upgrade?.();
      if (res?.pending && res?.dur) {
        const s = (store.structures || []).find((x) => x.ownerId === store.myPlayerId && x.code === 99);
        if (s) {
          const ts = Math.max(0.1, store.timeScale || 1);
          s.ug = [res.targetLevel || res.level || ((s.level || 1) + 1), res.dur, res.dur];
          s.ugEnd = performance.now() + (res.dur / ts) * 1000;
          refreshDemolishUi();
        }
        showToast(`Yükseltme başladı: ${res.label} · ${res.dur} sn`);
      } else if (res?.label) {
        showToast(`Yükseltildi: ${res.label}`);
      }
    });
  };

  store.upgradeCell = (gx, gy) => {
    if (_upgInFlight) return;
    _startUpgLock();
    unlockAudio();
    socket?.emit('continent:upgradeCell', { gx, gy }, (res) => {
      _clearUpgLock();
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.upgrade?.();
      if (res?.pending && res?.dur) {
        // Sunucu onayını alır almaz yerel yapıda geri sayımı anında başlat (300ms gecikme yok!)
        const s = (store.structures || []).find((x) => x.ownerId === store.myPlayerId && x.gx === gx && x.gy === gy);
        if (s) {
          const ts = Math.max(0.1, store.timeScale || 1);
          s.ug = [res.targetLevel || res.level || res.tier || ((s.level || 1) + 1), res.dur, res.dur];
          s.ugEnd = performance.now() + (res.dur / ts) * 1000;
          refreshDemolishUi();
        }
        showToast(`Yükseltme başladı: ${res.label} · ${res.dur} sn`);
      } else if (res?.label) {
        showToast(`Yükseltildi: ${res.label}`);
      }
    });
  };

  store.removeCell = (gx, gy) => {
    unlockAudio();
    socket?.emit('continent:removeCell', { gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.click?.();
      showToast(`Yıkıldı · +${res.refundG ?? 0} Altın, +${res.refundW ?? 0} Odun`);
    });
  };

  store.removeBatch = (structIds) => {
    unlockAudio();
    if (!structIds?.length) return;
    socket?.emit('continent:removeBatch', { structIds }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.build?.();
      sfx.coin?.();
      store.selectedStructIds.clear();
      refreshDemolishUi();
      store.scene?.onBatchRemoved?.(res.removedItems || [], res.refundG || 0, res.refundW || 0);
      showToast(`${res.removed} yapı yıkıldı · +${res.refundG} / +${res.refundW}`);
    });
  };

  store.commandUnits = (payload) => {
    unlockAudio();
    socket?.emit('continent:commandUnits', payload, (res) => {
      if (res?.error) return showToast(res.error);
      if (res?.blockedBy) { store.scene?.karakolaCevir?.(payload.unitIds, res.blockedBy.structId); showToast('Karakol düşmeden arkasına geçilmez · ordu önce karakola yürüyor', { dur: 3200 }); }
      if (res?.mode === 'attackDen') store.guideAttacked = true;
      if (res?.mode === 'attackUnit' || res?.mode === 'attackStruct' || res?.mode === 'attackDen') sfx.attack?.();
      else sfx.order?.();
    });
  };

  store.stopUnits = (unitIds) => {
    socket?.emit('continent:stopUnits', { unitIds });
  };

  store.assignSquad = (unitIds, squad) => {
    socket?.emit('continent:assignSquad', { unitIds, squad });
  };

  store.setStance = (stance) => {
    unlockAudio();
    const unitIds = [...store.selectedUnitIds];
    if (!unitIds.length) return;
    socket?.emit('continent:setStance', { unitIds, stance }, (res) => {
      if (res?.error) return showToast(res.error);
      const lbl = stance === 'defensive' ? 'Mevzi Tutuldu'
        : stance === 'retreat' ? 'Geri Çekilin!'
        : 'Hücum Emri!';
      if (stance === 'retreat') sfx.order?.();
      else sfx.select?.();
      showToast(lbl);
    });
  };

  store.setRallyPoint = (wx, wy) => {
    unlockAudio();
    socket?.emit('continent:setRallyPoint', { wx, wy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.order?.();
      const me = store.players?.[store.myPlayerId];
      if (me) {
        me.rallyWx = res.rallyWx;
        me.rallyWy = res.rallyWy;
        me.rallyFx = res.rallyFx;
        me.rallyFy = res.rallyFy;
      }
      showToast('Toplanma sancağı taşındı');
    });
  };

  store.buyBanner = (wx, wy) => {
    unlockAudio();
    socket?.emit('continent:buyBanner', { wx, wy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.build?.();
      const me = store.players?.[store.myPlayerId];
      if (me && Array.isArray(res?.banners)) me.banners = res.banners;
      setTool(0);
      showToast('Şifa Sancağı dikildi! Askerler burada can doldurur');
    });
  };

  store.placeTrap = (wx, wy) => {
    unlockAudio();
    socket?.emit('continent:placeTrap', { wx, wy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.build?.();
      const me = store.players?.[store.myPlayerId];
      if (me && Array.isArray(res?.traps)) me.traps = res.traps;
      store.refreshCardStates?.();
      showToast('Kurt Kapanı kuruldu! Üstüne basan kurt kıstırılır');
    });
  };

  store.reformUnits = () => {
    unlockAudio();
    const unitIds = [...store.selectedUnitIds];
    if (!unitIds.length) return;
    socket?.emit('continent:reformUnits', { unitIds }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.order?.();
      if (Number.isFinite(res?.cx) && Number.isFinite(res?.cy)) {
        store.scene?.spawnFormationPreview?.(res.cx * 5, res.cy * 5, res.fx || 0, res.fy || 1, { tight: true, dur: 0.90 });
      }
      showToast('Saf düzeni alındı');
    });
  };

  store.moveRegiment = (wx, wy) => {
    store.commandUnits({ unitIds: [...store.selectedUnitIds], wx, wy });
  };

  store.proposeAlliance = (targetPlayerId) => {
    unlockAudio();
    socket?.emit('continent:proposeAlliance', { targetPlayerId }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.select?.();
      const tName = store.players?.[targetPlayerId]?.nickname || 'Krallık';
      pushAllianceNotice({
        kind: 'info',
        color: '#5effd8',
        html: `<b>${escHtml(tName)}</b> devletine davet gönderildi · Ortak Birlik: <b>${res.jointArmy ?? 0}</b>`,
      });
      renderAllianceModal();
      updateGameHud();
    });
  };

  store.respondAlliance = (proposalId, accept) => {
    unlockAudio();
    socket?.emit('continent:respondAlliance', { proposalId, accept }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      if (accept) sfx.upgrade?.(); else sfx.click?.();
      renderAllianceVoteCards();
      if (isAllianceModalOpen()) renderAllianceModal();
      if (isStandingsModalOpen()) renderStandingsModal();
    });
  };

  store.breakAlliance = () => {
    unlockAudio();
    socket?.emit('continent:breakAlliance', {}, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error, { dur: 4200 }); }
      if (res?.pending) { sfx.click?.(); return showToast(`${res.guests} müttefik askeri evine dönüyor. Çıkınca ittifak bozulacak (en çok ${res.sec} sn).`, { dur: 4200 }); }
      sfx.deny?.();
      renderAllianceModal();
      refreshDemolishUi();
      updateGameHud();
    });
  };

  store.openAllianceModal = openAllianceModal;
  store.onDiplomacyEvent = handleDiplomacyEvent;

  $('rAllyArmy')?.addEventListener('click', () => { haptic('light'); sfx.click?.(); openAllianceModal(); });
  $('btnCloseAlliance')?.addEventListener('click', () => { sfx.click?.(); closeAllianceModal(); });
  const allyModalEl = $('allianceModal');
  allyModalEl?.addEventListener('pointerdown', (e) => e.stopPropagation());
  allyModalEl?.addEventListener('click', (e) => {
    if (e.target === allyModalEl) { sfx.click?.(); closeAllianceModal(); return; }
    const propBtn = e.target.closest('[data-ally-propose]');
    if (propBtn) {
      e.stopPropagation();
      haptic('medium');
      store.proposeAlliance(propBtn.dataset.allyPropose);
      return;
    }
    const brkBtn = e.target.closest('[data-ally-break]');
    if (brkBtn) {
      e.stopPropagation();
      haptic('heavy');
      store.breakAlliance();
      return;
    }
    const focBtn = e.target.closest('[data-ally-focus]');
    if (focBtn) {
      e.stopPropagation();
      const zid = Number(focBtn.dataset.allyFocus);
      closeAllianceModal();
      if (Number.isInteger(zid) && zid >= 0) store.scene?.zoomToZone?.(zid, store.scene?.tacticalZoom, 550);
    }
  });

  const voteListEl = $('allianceVoteList');
  voteListEl?.addEventListener('pointerdown', (e) => e.stopPropagation());
  voteListEl?.addEventListener('click', (e) => {
    const yesBtn = e.target.closest('[data-vote-yes]');
    if (yesBtn) {
      e.stopPropagation();
      haptic('medium');
      store.respondAlliance(Number(yesBtn.dataset.voteYes), true);
      return;
    }
    const noBtn = e.target.closest('[data-vote-no]');
    if (noBtn) {
      e.stopPropagation();
      haptic('light');
      store.respondAlliance(Number(noBtn.dataset.voteNo), false);
    }
  });

  $('btnQuickDrop')?.addEventListener('click', () => { haptic('medium'); unlockAudio(); LobbyUi.openBrowser(); });
  $('btnQuickPlay')?.addEventListener('click', () => { unlockAudio(); LobbyUi.quickPlay(); });
  $('btnPlayAgain')?.addEventListener('click', () => {
    haptic('medium');
    if (LobbyUi.inLobby) LobbyUi.returnToLobby().then((r) => { if (!r.error) $('endModal')?.classList.add('hidden'); });
    else { $('endModal')?.classList.add('hidden'); LobbyUi.openBrowser(); }
  });
  $('btnEndHome')?.addEventListener('click', () => { haptic('light'); LobbyUi.leave(); });
  $('seasonBadge')?.addEventListener('click', () => { haptic('light'); setTool(0); store.closeTray(); store.scene?.toggleWorldZoom(); });

  // Sağ üst #rRank rozetine tıklanınca Anlık Kıta Sıralama & İttifak Tablosunu aç/kapat
  $('rRank')?.addEventListener('click', (e) => {
    e.stopPropagation();
    haptic('light');
    sfx.click?.();
    if (isStandingsModalOpen()) closeStandingsModal();
    else openStandingsModal();
  });
  $('btnCloseStandings')?.addEventListener('click', () => { sfx.click?.(); closeStandingsModal(); });
  $('btnLbOpenAlliance')?.addEventListener('click', () => {
    sfx.click?.();
    closeStandingsModal();
    openAllianceModal();
  });
  const stModalEl = $('standingsModal');
  stModalEl?.addEventListener('pointerdown', (e) => e.stopPropagation());
  stModalEl?.addEventListener('click', (e) => {
    if (e.target === stModalEl) { sfx.click?.(); closeStandingsModal(); return; }
    const row = e.target.closest('tr[data-lb-zone]');
    if (row) {
      const zid = Number(row.dataset.lbZone);
      closeStandingsModal();
      if (Number.isInteger(zid) && zid >= 0) {
        sfx.select?.();
        store.scene?.zoomToZone?.(zid, store.scene?.tacticalZoom, 580);
      }
    }
  });

  window.addEventListener('contextmenu', (e) => {
    if (store.mode === 'playing') {
      e.preventDefault();
      if (isFpActive()) return;
      if (store.tool) setTool(0);
    }
  });

  // Masaüstü klavye kısayolları: 1/2/3 Bölük I/II/III (Ctrl+1..3 kaydet), R Hizala, B Yıkım, Z/C/V Duruş, Space Kutu, Esc İptal
  window.addEventListener('keydown', (e) => {
    if (store.mode !== 'playing') return;
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    // Rakam tuşu basılan yerden okunur: Shift+1 klavyeye göre "!" ürettiği için bölüğe atama hiç çalışmıyordu
    const k = /^Digit[1-3]$/.test(e.code) ? e.code[5] : e.key.toLowerCase();
    // Birinci şahısta bütün RTS kısayolları kapalıdır (tuşlar: fp/input.js). ESC her durumda kuşbakışına döndürür;
    // aynı ESC seçimi bozmasın diye çıkışı hemen izleyen basış da yutulur.
    if (isFpActive()) { if (k === 'escape') exitFp('esc'); return; }
    if (k === 'escape' && performance.now() - (store._escConsumedAt || 0) < 80) return;
    if (k === 'escape') {
      const busy = !!store.abilityAim || isStandingsModalOpen() || isAllianceModalOpen() || store.rallyPlacementMode || store.selectMode === 'box' || store.demolishMode || store.selectedStructIds.size > 0 || store.tool || openCat || store.selectedUnitIds.size > 0;
      if (busy) store._escConsumedAt = performance.now();
      // Önce en üstteki kapanır: pencere nişanın üstündedir
      if (isStandingsModalOpen()) closeStandingsModal();
      else if (isAllianceModalOpen()) closeAllianceModal();
      else if (cancelAim()) return;
      else if (store.rallyPlacementMode) setRallyMode(false);
      else if (store.selectMode === 'box') { setSelectMode('pan'); store.scene?._cancelSelBox?.(); }
      else if (store.demolishMode || store.selectedStructIds.size > 0) setDemolishMode(false);
      else if (store.tool) setTool(0);
      else if (openCat) store.closeTray();
      else if (store.selectedUnitIds.size > 0) { store.selectedUnitIds.clear(); refreshSelectionUi(); }
    } else if (k === 'tab') {
      e.preventDefault();
      if (isStandingsModalOpen()) closeStandingsModal();
      else openStandingsModal();
    } else if (k === 'r') {
      if (store.selectedUnitIds.size > 0 && !store.demolishMode && !e.shiftKey) {
        store.reformUnits();
      } else {
        setDemolishMode(!store.demolishMode);
      }
    } else if (k === 'b') {
      setDemolishMode(!store.demolishMode);
    } else if ((k === 'delete' || k === 'backspace' || k === 'enter') && store.selectedStructIds.size > 0 && (store.demolishMode || store.activeSelTab === 'structs' || store.selectedUnitIds.size === 0)) {
      const remIds = [...store.selectedStructIds].filter((id) => {
        const s = (store.structures || []).find((x) => x.id === id && x.ownerId === store.myPlayerId);
        return s && s.code !== 99 && s.code !== 17;
      });
      if (remIds.length > 0) {
        e.preventDefault();
        store.removeBatch(remIds);
      }
    } else if (k === ' ') {
      e.preventDefault();
      setSelectMode(store.selectMode === 'box' ? 'pan' : 'box');
    } else if (k === 'q' || (k === 'a' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      selectAllMyUnits();
    } else if (k === 'x' && store.selectedUnitIds.size > 0) {
      store.stopUnits([...store.selectedUnitIds]);
      sfx.click?.();
      showToast('Seçili birlikler durduruldu');
    } else if (ABILITY_KEYS[k] && !e.repeat && !e.ctrlKey && !e.metaKey) {
      pressAbility(ABILITY_KEYS[k], { quick: true });      // sunucu yeteneği tanımıyorsa heroBar.js sessizce döner
    } else if (k === 'z' && store.selectedUnitIds.size > 0) {
      store.setStance('aggressive');
    } else if (k === 'c' && store.selectedUnitIds.size > 0) {
      store.setStance('defensive');
    } else if (k === 'v' && store.selectedUnitIds.size > 0) {
      store.setStance('retreat');
    } else if (['1', '2', '3'].includes(k)) {
      const sq = Number(k);
      if ((e.ctrlKey || e.shiftKey) && store.selectedUnitIds.size > 0) {
        e.preventDefault();
        saveCurrentToSquad(sq);
      } else {
        selectSquad(sq);
      }
    }
  });
}

// ============================================================================
// İTTİFAK & DİPLOMASİ PANELİ + SAĞ KENAR ONAY (✓/×) VE UYARI KUTULARI
// ============================================================================

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isAllianceModalOpen() {
  const el = $('allianceModal');
  return !!(el && !el.classList.contains('hidden'));
}

function openAllianceModal() {
  const el = $('allianceModal');
  if (!el || store.mode !== 'playing') return;
  el.classList.remove('hidden');
  renderAllianceModal();
  renderAllianceVoteCards();
}

function closeAllianceModal() {
  $('allianceModal')?.classList.add('hidden');
}

window.__handleAllianceBack = () => {
  if (isMonthlyModalOpen()) {
    closeMonthlyModal();
    return true;
  }
  if (isStandingsModalOpen()) {
    closeStandingsModal();
    return true;
  }
  if (isAllianceModalOpen()) {
    closeAllianceModal();
    return true;
  }
  return false;
};

function clearAllianceFeed() {
  const vl = $('allianceVoteList');
  const nl = $('allianceNoticeList');
  if (vl) { vl.innerHTML = ''; vl.dataset.lastHtml = ''; }
  if (nl) nl.innerHTML = '';
}

/** İki krallık arasındaki Voronoi sınır yakınlığını (1-adım komşu / 2-adım tampon / km) hesaplar */
function computeClientBorderProx(idA, idB) {
  const c = store.continent;
  const pA = store.players?.[idA];
  const pB = store.players?.[idB];
  if (!c?.zones || !pA || !pB) return { near: false, direct: false, km: 99 };

  const setA = new Set();
  const setB = new Set();
  const owners = store.zoneOwners || [];
  for (let zi = 0; zi < owners.length; zi++) {
    if (owners[zi] === idA) setA.add(zi);
    else if (owners[zi] === idB) setB.add(zi);
  }
  let direct = false;
  let twoHop = false;
  for (const za of setA) {
    const nbs = c.zones[za]?.neighbors || [];
    for (const nb of nbs) {
      if (setB.has(nb)) { direct = true; break; }
      const nbs2 = c.zones[nb]?.neighbors || [];
      for (const nb2 of nbs2) {
        if (setB.has(nb2)) { twoHop = true; break; }
      }
    }
    if (direct) break;
  }
  const zA = c.zones[pA.homeZoneId];
  const zB = c.zones[pB.homeZoneId];
  const km = (zA && zB)
    ? Number((Math.hypot(zA.cx - zB.cx, zA.cy - zB.cy) / 280).toFixed(1))
    : 9.9;
  return { near: direct || twoHop || km <= 5.2, direct, km };
}

/** Ana Kale İttifak & Diplomasi Panelini günceller (DOM kararlılığı için setHtmlIfChanged kullanır) */
function renderAllianceModal() {
  const myId = store.myPlayerId;
  const me = store.players?.[myId];
  const activeBox = $('allyActiveBox');
  const listEl = $('allyRivalsList');
  if (!me || !activeBox || !listEl) return;

  const maxM = store.config?.maxAllianceMembers || 3;
  const myTeamIds = Array.isArray(me.allianceMembers) && me.allianceMembers.length ? me.allianceMembers : [myId];
  const hasAlly = !!(me.allianceId && myTeamIds.length >= 2);
  const proposals = store.allianceProposals || [];
  const myOutgoing = proposals.find((pr) => pr.senderId === myId || myTeamIds.includes(pr.senderId));

  // 1) Üst Aktif İttifak & Ortak Birlik Özeti
  if (hasAlly) {
    const memberParts = myTeamIds
      .map((id) => store.players?.[id])
      .filter(Boolean)
      .map((mp) => `<i class="ally-dot" style="background:${mp.color}"></i>${escHtml(mp.nickname)}`)
      .join('<span class="ally-sep"></span>');
    const pactCol = me.allianceColor || '#5effd8';
    setHtmlIfChanged(activeBox, `
      <div class="ally-pact-banner" style="--pcol:${pactCol}">
        <div class="ally-pact-info">
          <span class="ally-pact-title" style="color:${pactCol}">${escHtml(me.allianceName || 'İttifak')}</span>
          <span class="ally-joint-army">${memberParts}</span>
        </div>
        <button type="button" class="ally-break-btn" data-ally-break="1" title="İttifakı boz">Ayrıl</button>
      </div>
    `);
  } else if (myOutgoing) {
    const tP = store.players?.[myOutgoing.targetId];
    setHtmlIfChanged(activeBox, `
      <div class="ally-pact-banner">
        <div class="ally-pact-info">
          <span class="ally-pact-title">${escHtml(tP?.nickname || 'Krallık')} yanıt bekleniyor</span>
        </div>
      </div>
    `);
  } else {
    setHtmlIfChanged(activeBox, `<div class="ally-solo-hint">En fazla ${maxM} krallık birleşebilir.</div>`);
  }

  // 2) Kıtadaki Tüm Diğer Krallıklar Listesi (Müttefikler -> Sınır Yakınları -> Diğer Rakipler)
  const others = Object.values(store.players || {})
    .filter((p) => p && p.id !== myId && !p.eliminated)
    .map((p) => {
      const isAlly = !!(me.teamId && p.teamId === me.teamId);
      const prox = computeClientBorderProx(myId, p.id);
      const zones = (store.zoneOwners || []).filter((o) => o === p.id).length;
      return { p, isAlly, prox, zones };
    })
    .sort((a, b) => {
      if (a.isAlly !== b.isAlly) return a.isAlly ? -1 : 1;
      if (a.prox.direct !== b.prox.direct) return a.prox.direct ? -1 : 1;
      if (a.prox.near !== b.prox.near) return a.prox.near ? -1 : 1;
      return a.prox.km - b.prox.km;
    });

  if (!others.length) {
    setHtmlIfChanged(listEl, '<div class="ally-solo-hint">Kıtada başka aktif krallık kalmadı.</div>');
    return;
  }

  const rowsHtml = others.map(({ p, isAlly, prox, zones }) => {
    const theirTeamLen = Array.isArray(p.allianceMembers) && p.allianceMembers.length ? p.allianceMembers.length : 1;
    const pendingProp = proposals.find(
      (pr) =>
        (pr.senderId === myId && pr.targetId === p.id) ||
        (pr.senderId === p.id && pr.targetId === myId) ||
        (myTeamIds.includes(pr.senderId) && (pr.targetId === p.id || (p.allianceMembers || []).includes(pr.targetId)))
    );

    const tags = [];
    if (isAlly) tags.push('<span class="ally-tag ally">müttefik</span>');
    else if (prox.direct || prox.near) tags.push('<span class="ally-tag near">komşu</span>');

    let subHtml = `${zones} bölge · ${p.army ?? 0} asker`;
    if (p.allianceId && p.allianceName && !isAlly) {
      subHtml = `<span style="color:${p.allianceColor || '#cbd5e1'}">${escHtml(p.allianceName)}</span> · ${subHtml}`;
    }

    let actBtnHtml = '';
    if (isAlly) {
      actBtnHtml = `<button type="button" class="ally-act-btn focus-map" data-ally-focus="${p.homeZoneId}">Git</button>`;
    } else if (pendingProp) {
      const yesCount = Object.values(pendingProp.votes || {}).filter((v) => v === 'yes').length;
      const totalNeed = (pendingProp.requiredVoters?.length || 1) + 1;
      actBtnHtml = `<button type="button" class="ally-act-btn pending" disabled>${yesCount}/${totalNeed}</button>`;
    } else if (myTeamIds.length + theirTeamLen > maxM) {
      actBtnHtml = `<button type="button" class="ally-act-btn" disabled>Dolu</button>`;
    } else {
      actBtnHtml = `<button type="button" class="ally-act-btn" data-ally-propose="${escHtml(p.id)}">Davet</button>`;
    }

    const pactDot = (p.allianceId && p.allianceColor)
      ? `<span class="ally-k-pact" style="background:${p.allianceColor}"></span>`
      : '';

    return `
      <div class="ally-row${isAlly ? ' is-ally' : prox.near ? ' is-near' : ''}">
        <div class="ally-row-left">
          <span class="ally-k-shield" style="background:${p.color || '#4ca4ff'}">${pactDot}</span>
          <div class="ally-row-info">
            <div class="ally-row-name">
              <span>${escHtml(p.nickname)}</span>
              ${tags.join('')}
            </div>
            <div class="ally-row-sub">${subHtml}</div>
          </div>
        </div>
        ${actBtnHtml}
      </div>
    `;
  }).join('');

  setHtmlIfChanged(listEl, rowsHtml);
}

/** Sağ tarafta bekleyen ittifak davetlerini ve müttefik ekip onay sorularını (Yeşil ✓ / Çarpı ×) çizer */
function renderAllianceVoteCards() {
  const wrap = $('allianceVoteList');
  const myId = store.myPlayerId;
  const me = store.players?.[myId];
  if (!wrap || !myId || !me || store.mode !== 'playing') {
    if (wrap && wrap.firstChild) wrap.replaceChildren();
    return;
  }

  const myPending = (store.allianceProposals || []).filter(
    (pr) => Array.isArray(pr.requiredVoters) && pr.requiredVoters.includes(myId) && pr.votes?.[myId] !== 'yes'
  );
  if (!myPending.length) {
    if (wrap.firstChild) wrap.replaceChildren();
    return;
  }

  // Kartlar teklif kimliğine göre yerinde güncellenir: saniye sayacı değişince kart yeniden
  // oluşturulmaz (giriş animasyonu tekrar tekrar oynamaz, düğmeler titremez).
  const seen = new Set();
  for (const pr of myPending) {
    const key = String(pr.id);
    seen.add(key);
    const sender = store.players?.[pr.senderId];
    const target = store.players?.[pr.targetId];
    const sName = escHtml(sender?.nickname || 'Krallık');
    const tName = escHtml(target?.nickname || 'Krallık');
    const isTeamApproval = !!(me.teamId && sender && sender.teamId === me.teamId && pr.targetId !== myId);
    const tagTxt = isTeamApproval ? 'Müttefik Ekip Onayı' : 'İttifak Daveti';
    const msgHtml = isTeamApproval
      ? `Müttefikin <b>${sName}</b>, <b>${tName}</b> devletini ittifaka davet etti. Katılsın mı?`
      : `<b>${sName}</b>${sender?.allianceName ? ` (${escHtml(sender.allianceName)})` : ''} seninle ittifak kurmak istiyor.`;
    const yesCount = Object.values(pr.votes || {}).filter((v) => v === 'yes').length;
    const totalNeed = (pr.requiredVoters?.length || 1) + 1;
    const secLeft = Math.max(1, Math.ceil(pr.expiresLeft || 1));
    const metaTxt = `Ortak Birlik ${pr.jointArmy ?? 0} · Onay ${yesCount}/${totalNeed}`;
    const col = sender?.color || '#8e1f17';

    let card = null;
    for (const c of wrap.children) { if (c.dataset.propId === key) { card = c; break; } }
    if (!card) {
      card = document.createElement('div');
      card.className = 'ally-scroll';
      card.dataset.propId = key;
      card.innerHTML = `
        <div class="ally-scroll-body">
          <div class="ally-scroll-head"><span class="ally-scroll-tag"></span><span class="ally-scroll-time"></span></div>
          <div class="ally-scroll-msg"></div>
          <div class="ally-scroll-foot">
            <span class="ally-scroll-meta"></span>
            <span class="ally-scroll-btns">
              <button type="button" class="ally-seal no" data-vote-no="${pr.id}" title="Reddet">${UI_SVGS.cross}</button>
              <button type="button" class="ally-seal yes" data-vote-yes="${pr.id}" title="Kabul Et">${UI_SVGS.check}</button>
            </span>
          </div>
        </div>`;
      wrap.appendChild(card);
    }
    card.style.setProperty('--sender-col', col);
    const setTxt = (sel, v, html) => {
      const el = card.querySelector(sel);
      if (!el) return;
      const key2 = html ? 'h' : 't';
      if (el.dataset.v === key2 + v) return;
      el.dataset.v = key2 + v;
      if (html) el.innerHTML = v; else el.textContent = v;
    };
    setTxt('.ally-scroll-tag', tagTxt);
    setTxt('.ally-scroll-time', `${secLeft} sn`);
    setTxt('.ally-scroll-msg', msgHtml, true);
    setTxt('.ally-scroll-meta', metaTxt);
  }
  for (const c of [...wrap.children]) {
    if (!seen.has(c.dataset.propId)) c.remove();
  }
  wrap.dataset.lastHtml = '';
}

/** Sağ tarafta küçük yazı & kutu şeklinde diplomasi bildirimi gösterir (maks 3 kutu, otomatik sönümlü) */
function pushAllianceNotice({ kind = 'formed', urgent = false, color = '#5effd8', html = '', dur = 6800 } = {}) {
  const wrap = $('allianceNoticeList');
  if (!wrap || !html) return;
  while (wrap.children.length >= 3) {
    wrap.firstElementChild?.remove();
  }
  const box = document.createElement('div');
  box.className = `ally-notice-box${kind === 'broken' ? ' broken' : ''}${urgent ? ' urgent' : ''}`;
  box.style.setProperty('--n-col', color);
  const ico = kind === 'broken' ? UI_SVGS.brokenShield : UI_SVGS.alliance;
  box.innerHTML = `<span class="ally-notice-ico" aria-hidden="true">${ico}</span><div class="ally-notice-txt">${html}</div>`;
  wrap.appendChild(box);
  setTimeout(() => {
    box.style.transition = 'opacity .2s, transform .2s';
    box.style.opacity = '0';
    box.style.transform = 'translateX(12px)';
    setTimeout(() => box.remove(), 220);
  }, dur);
}

/** Sunucudan gelen ittifak olaylarını (kurulma, bozulma, teklif, ret) sağ kenar bildirimlerine dönüştürür */
function handleDiplomacyEvent(ev) {
  const myId = store.myPlayerId;
  if (!ev || store.mode !== 'playing') return;
  newsFpOnly(ev);

  if (ev.type === 'allianceProposed') {
    if (Array.isArray(ev.requiredVoters) && ev.requiredVoters.includes(myId)) {
      sfx.select?.();
      renderAllianceVoteCards();
    }
    if (isAllianceModalOpen()) renderAllianceModal();
  } else if (ev.type === 'allianceFormed') {
    const inThisAlliance = Array.isArray(ev.memberIds) && ev.memberIds.includes(myId);
    const names = (ev.memberNames || []).map(escHtml).join(' · ');
    const pactName = escHtml(ev.allianceName || 'İttifak');
    const cnt = ev.memberIds?.length || 2;
    if (inThisAlliance) {
      sfx.upgrade?.();
      pushAllianceNotice({
        kind: 'formed',
        color: ev.allianceColor || '#5effd8',
        dur: 8000,
        html: `<b>${pactName}</b> kuruldu`,
      });
    } else {
      // Kıtadaki diğer tüm oyuncular da sağda küçük kutu ile kimin ittifak kurduğunu görür!
      pushAllianceNotice({
        kind: 'formed',
        color: ev.allianceColor || '#ffe57f',
        dur: 6500,
        html: `<b>${pactName}</b> · ${names}`,
      });
    }
    renderAllianceVoteCards();
    refreshDemolishUi();
    updateGameHud();
    if (isAllianceModalOpen()) renderAllianceModal();
  } else if (ev.type === 'allianceBroken') {
    const wasMember = Array.isArray(ev.formerMemberIds) && ev.formerMemberIds.includes(myId);
    const bName = escHtml(ev.breakerName || 'Bir krallık');
    const pactName = escHtml(ev.allianceName || 'İttifak');
    const truce = ev.truceSec ? `. ${Number(ev.truceSec)} sn saldırı yok` : '';
    if (wasMember) {
      sfx.deny?.();
      pushAllianceNotice({
        kind: 'broken',
        urgent: true,
        color: '#ef4444',
        dur: 8500,
        html: ev.breakerId === myId
          ? `<b>${pactName}</b> ittifakından ayrıldın${truce}`
          : `<b>${bName}</b> ittifakı bozdu${truce}`,
      });
    } else {
      // Kıtadaki diğer tüm oyuncular da ittifak bozulmasını sağda küçük popup ile görür!
      pushAllianceNotice({
        kind: 'broken',
        urgent: false,
        color: '#f87171',
        dur: 6500,
        html: `<b>${pactName}</b> dağıldı`,
      });
    }
    refreshDemolishUi();
    updateGameHud();
    if (isAllianceModalOpen()) renderAllianceModal();
  } else if (ev.type === 'allianceLeaving') {
    if (Array.isArray(ev.guestIds) && ev.guestIds.includes(myId)) {
      sfx.deny?.();
      pushAllianceNotice({ kind: 'broken', urgent: true, color: '#f59e0b', dur: 7000, html: `<b>${escHtml(ev.breakerName)}</b> ittifaktan ayrılıyor. Askerlerin ana kalene dönüyor` });
    } else if (ev.cancelled && ev.breakerId === myId) {
      pushAllianceNotice({ kind: 'broken', urgent: false, color: '#f59e0b', dur: 5200, html: 'İttifak bozulmadı: müttefik toprağında askerin var' });
    }
  } else if (ev.type === 'allianceRejected') {
    if (Array.isArray(ev.involvedIds) && ev.involvedIds.includes(myId) && ev.rejecterId !== myId) {
      sfx.deny?.();
      const msg = ev.expired
        ? `<b>${escHtml(ev.targetName)}</b> ittifak davetinin süresi doldu.`
        : `<b>${escHtml(ev.rejecterName)}</b> ittifak teklifini onaylamadı.`;
      pushAllianceNotice({ kind: 'broken', urgent: false, color: '#f59e0b', dur: 5200, html: msg });
    }
    renderAllianceVoteCards();
    updateGameHud();
    if (isAllianceModalOpen()) renderAllianceModal();
    if (isStandingsModalOpen()) renderStandingsModal();
  }
}

// ============================================================================
// ANLIK KITA SIRALAMASI VE İTTİFAK BLOKLARI TABLOSU (#standingsModal)
// ============================================================================

// ============================================================================
// AYLIK GLOBAL SIRALAMA (#monthlyModal) — ana ekranda oyuncu plakasına tıklanınca
// ============================================================================
const ML = { month: null, page: 1, data: null, busy: false };
const ML_PAGE = 10;
const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const monthLabel = (key) => { const [y, m] = String(key || '').split('-').map(Number); return m ? `${MONTHS_TR[m - 1]} ${y}` : '—'; };

function isMonthlyModalOpen() {
  const el = $('monthlyModal');
  return !!(el && !el.classList.contains('hidden'));
}
function closeMonthlyModal() { $('monthlyModal')?.classList.add('hidden'); }
function openMonthlyModal() {
  const el = $('monthlyModal');
  if (!el) return;
  ML.month = null; ML.page = 1;
  el.classList.remove('hidden');
  loadMonthly();
}
function loadMonthly() {
  if (!socket?.connected) { renderMonthly(null, 'Sunucuya bağlı değil.'); return; }
  ML.busy = true;
  socket.emit('leaderboard:monthly', { month: ML.month, page: ML.page, pageSize: ML_PAGE }, (res) => {
    ML.busy = false;
    if (!res || res.error) { renderMonthly(null, res?.error || 'Sıralama alınamadı.'); return; }
    ML.data = res; ML.month = res.month; ML.page = res.page;
    renderMonthly(res);
  });
}
const mlMedal = (r) => (r === 1 ? 'm1' : r === 2 ? 'm2' : 'm3');

function renderMonthly(res, errMsg = '') {
  const body = $('mlBody'), pager = $('mlPager'), meEl = $('mlMe');
  if (!body) return;
  if (!res) { body.innerHTML = `<div class="ml-empty">${escHtml(errMsg)}</div>`; pager.innerHTML = ''; meEl.innerHTML = ''; return; }

  $('mlMonth').textContent = monthLabel(res.month);
  const idx = res.months.indexOf(res.month);
  $('mlPrev').disabled = !(idx >= 0 && idx < res.months.length - 1); // daha eski ay var mı
  $('mlNext').disabled = !(idx > 0);
  if (res.endsAt) {
    const days = Math.max(0, Math.ceil((res.endsAt - Date.now()) / 86400000));
    $('mlReset').textContent = days <= 1 ? 'Bu ay bugün sıfırlanıyor' : `Ay sonunda sıfırlanır · ${days} gün kaldı`;
  } else {
    $('mlReset').textContent = 'Arşiv';
  }

  if (!res.rows.length) {
    body.innerHTML = '<div class="ml-empty">Bu ay henüz maç oynanmadı.<br>İlk puanı alan sen ol!</div>';
    pager.innerHTML = ''; meEl.innerHTML = '';
    return;
  }

  const podium = res.rows.filter((r) => r.rank <= 3);
  const rest = res.rows.filter((r) => r.rank > 3);
  const pod = podium.map((r) => `
    <div class="ml-top ${mlMedal(r.rank)}${r.isMe ? ' me' : ''}" style="--k:${escHtml(r.color || '#888')}">
      <span class="ml-sancak"><b class="ml-medal">${r.rank}</b></span>
      <span class="ml-name">${escHtml(r.nickname)}${r.isMe ? ' <em class="lb-you">sen</em>' : ''}</span>
      <span class="ml-stat"><b>${r.points}</b> puan</span>
      <span class="ml-sub">${r.wins} galibiyet · ${r.matches} maç</span>
    </div>`).join('');
  const rows = rest.map((r) => `
    <tr class="${r.isMe ? 'is-me' : ''}">
      <td class="col-rk"><span class="lb-rk">${r.rank}</span></td>
      <td><div class="lb-kg-cell"><span class="lb-k-swatch" style="background:${escHtml(r.color || '#888')}"></span><span class="lb-kg-name">${escHtml(r.nickname)}${r.isMe ? ' <em class="lb-you">sen</em>' : ''}</span></div></td>
      <td class="col-ar">${r.wins}</td>
      <td class="col-ar">${r.matches}</td>
      <td class="col-sc">${r.points}</td>
    </tr>`).join('');
  body.innerHTML = (pod ? `<div class="ml-podium">${pod}</div>` : '')
    + (rest.length ? `<div class="lb-table-wrap ml-table-wrap"><table class="lb-table ml-table"><thead><tr><th class="col-rk">Sıra</th><th>Komutan</th><th class="col-ar">Galibiyet</th><th class="col-ar">Maç</th><th class="col-sc">Puan</th></tr></thead><tbody>${rows}</tbody></table></div>` : '');

  meEl.innerHTML = res.me
    ? `<span>Senin sıran</span><b>#${res.me.rank}</b><span>${res.me.points} puan · ${res.me.wins} galibiyet · ${res.me.matches} maç</span>`
    : '<span>Bu ay henüz puanın yok.</span>';

  // Sayfalama: ‹ 1 … 4 5 6 … 12 ›
  const pages = res.pages, cur = res.page;
  const nums = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - cur) <= 1) nums.push(i);
  let pg = `<button type="button" class="ml-pg" data-pg="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>‹</button>`;
  let prev = 0;
  for (const n of nums) {
    if (n - prev > 1) pg += '<span class="ml-dots">…</span>';
    pg += `<button type="button" class="ml-pg${n === cur ? ' on' : ''}" data-pg="${n}">${n}</button>`;
    prev = n;
  }
  pg += `<button type="button" class="ml-pg" data-pg="${cur + 1}" ${cur >= pages ? 'disabled' : ''}>›</button>`;
  pager.innerHTML = pages > 1 ? pg : '';
}

function setupMonthlyModal() {
  const open = () => { haptic('light'); openMonthlyModal(); };
  const plate = document.querySelector('.lord-plate');
  plate?.addEventListener('click', (e) => {
    if (e.target.closest('.lord-name-wrap')) return; // ad alanı düzenlenir
    open();
  });
  plate?.querySelector('.trophy-stat')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  $('mlClose')?.addEventListener('click', closeMonthlyModal);
  $('monthlyModal')?.addEventListener('click', (e) => { if (e.target.id === 'monthlyModal') closeMonthlyModal(); });
  $('mlPrev')?.addEventListener('click', () => {
    const d = ML.data; if (!d || ML.busy) return;
    const i = d.months.indexOf(d.month); if (i < d.months.length - 1) { ML.month = d.months[i + 1]; ML.page = 1; loadMonthly(); }
  });
  $('mlNext')?.addEventListener('click', () => {
    const d = ML.data; if (!d || ML.busy) return;
    const i = d.months.indexOf(d.month); if (i > 0) { ML.month = d.months[i - 1]; ML.page = 1; loadMonthly(); }
  });
  $('mlPager')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pg]'); if (!b || b.disabled || ML.busy) return;
    ML.page = Number(b.dataset.pg) || 1; loadMonthly();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isMonthlyModalOpen()) closeMonthlyModal(); });
}

function isStandingsModalOpen() {
  const el = $('standingsModal');
  return !!(el && !el.classList.contains('hidden'));
}

function openStandingsModal() {
  const el = $('standingsModal');
  if (!el || store.mode !== 'playing') return;
  closeAllianceModal();
  el.classList.remove('hidden');
  renderStandingsModal();
}

function closeStandingsModal() {
  $('standingsModal')?.classList.add('hidden');
}

function renderStandingsModal() {
  const bodyEl = $('lbTableBody');
  const pactsEl = $('lbPactsRow');
  const subEl = $('lbMetaSub');
  if (!bodyEl) return;

  const myId = store.myPlayerId;
  const me = store.players?.[myId];
  const owners = store.zoneOwners || [];
  const totalZones = store.continent?.zones?.length || owners.length || 44;

  const zoneCountByPid = new Map();
  let claimedTotal = 0;
  for (let i = 0; i < owners.length; i++) {
    const oid = owners[i];
    if (oid) {
      claimedTotal++;
      zoneCountByPid.set(oid, (zoneCountByPid.get(oid) || 0) + 1);
    }
  }

  const allPlayers = Object.values(store.players || {})
    .filter(Boolean)
    .map((p) => ({
      p,
      zones: zoneCountByPid.get(p.id) || 0,
      score: p.score || 0,
      army: p.army || 0,
      dead: !!p.eliminated,
    }))
    .sort((a, b) => {
      if (a.dead !== b.dead) return a.dead ? 1 : -1;
      return b.score - a.score || b.zones - a.zones || b.army - a.army;
    });

  const fmtNum = (n) => Number(n || 0).toLocaleString('tr-TR');
  if (subEl) {
    setHtmlIfChanged(subEl, `${claimedTotal}/${totalZones} bölge`);
  }

  // 1) Pakt özet kartları kaldırıldı — pakt bilgisi satırdaki ince renkli şerit ile gösterilir (sade görünüm)
  if (pactsEl) {
    pactsEl.classList.add('hidden');
    setHtmlIfChanged(pactsEl, '');
  }

  // 2) Sade oyun içi sıralama listesi (tablo/rozet kalabalığı yok)
  const maxZones = Math.max(4, ...allPlayers.map((x) => x.zones));
  const rowsHtml = allPlayers
    .map(({ p, zones, score, army, dead }, idx) => {
      const rank = idx + 1;
      const isMe = p.id === myId;
      const hasPact = !!(p.allianceId && p.allianceColor);
      const pcol = hasPact ? p.allianceColor : 'transparent';
      const rkCls = rank <= 3 ? ` r${rank}` : '';
      const trCls = [isMe ? 'is-me' : '', dead ? 'is-dead' : ''].filter(Boolean).join(' ');
      const barPct = zones <= 0 ? 0 : Math.max(8, Math.min(100, Math.round((zones / maxZones) * 100)));
      const targetZid = dead ? -1 : (p.homeZoneId ?? -1);
      const pactTxt = hasPact ? `<span class="lb-pact-txt" style="color:${p.allianceColor}">${escHtml(p.allianceName || '')}</span>` : '';

      return `
        <tr class="${trCls}" data-lb-zone="${targetZid}" style="--pcol:${pcol}">
          <td class="col-rk"><span class="lb-rk${rkCls}">${rank}</span></td>
          <td class="col-kg">
            <div class="lb-kg-cell">
              <span class="lb-k-swatch" style="background:${p.color || '#4ca4ff'}"></span>
              <div class="lb-kg-meta">
                <span class="lb-kg-name">${escHtml(p.nickname)}${p.title ? ` <em class="lord-title">${escHtml(p.title)}</em>` : ''}${isMe ? ' <em class="lb-you">sen</em>' : ''}</span>
                ${dead ? '<span class="lb-pact-txt dead">elendi</span>' : pactTxt}
              </div>
            </div>
          </td>
          <td class="col-zn">
            <div class="lb-zn-wrap">
              <span class="lb-zn-bar"><span style="width:${barPct}%;background:${p.color || '#4ca4ff'}"></span></span>
              <span class="lb-zn-label">${zones}</span>
            </div>
          </td>
          <td class="col-ar">${dead ? '—' : fmtNum(army)}</td>
          <td class="col-sc">${fmtNum(score)}</td>
        </tr>
      `;
    })
    .join('');

  setHtmlIfChanged(bodyEl, rowsHtml);
}

boot();
