// Kule İttifakı — Dikey (9:16) Saf Northgard 3D Kıta & 1v1 Kart Yelpazesi Kontrolcüsü
import { SERVER_URL } from './config.js';
import { BlitzScene } from './scene.js';
import { store, IS_MOBILE } from './store.js';
import { getSavedProfile } from './perf.js';
import { sfx, unlockAudio } from './sfx.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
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
  11: { name: 'Atlı Kışla',  role: 'Atlı üretir', r: 'e' },
  12: { name: 'Okçu Kampı',  role: 'Okçu üretir', r: 'r' },
  16: { name: 'Oduncu',      role: '+Odun',       r: 'c' },
  13: { name: 'Maden',       role: '+Altın',      r: 'c' },
  14: { name: 'Aşçı',        role: '+Yemek · Hız',r: 'c' },
  15: { name: 'İzci',        role: 'Görüş',       r: 'r' },
  17: { name: 'Karakol',     role: 'Bölge al',    r: 'l' },
  1:  { name: 'Ahşap Duvar', role: '',            r: 'c' },
  2:  { name: 'Taş Duvar',   role: '',            r: 'c' },
  3:  { name: 'Okçu Kulesi', role: '',            r: 'r' },
  4:  { name: 'Ateş Kulesi', role: '',            r: 'r' },
  5:  { name: 'Çifte Kule',  role: '',            r: 'e' },
  6:  { name: 'Mancınık',    role: '',            r: 'l' },
};
const UNIT_KIND_LIST = ['all', 'soldier', 'archer', 'knight', 'paladin'];
const UNIT_KIND_META = {
  all:     { label: 'Tümü',    ico: '⚔' },
  soldier: { label: 'Kılıçlı', ico: '🛡' },
  archer:  { label: 'Okçu',    ico: '🏹' },
  knight:  { label: 'Atlı',    ico: '🐎' },
  paladin: { label: 'Şövalye', ico: '👑' },
};
const CATS = [
  { id: 'army', name: 'Kışla', tiers: [11, 12] },
  { id: 'eco', name: 'Hizmet', tiers: [16, 13, 14, 15, 17] },
  { id: 'def', name: 'Savunma', tiers: [1, 2, 3, 4, 5, 6] },
];

export function toolCost(code) {
  if (code >= 11) {
    const c = store.config?.camps?.[code];
    return c ? { gold: c.gold, wood: c.wood } : { gold: 20, wood: 20 };
  }
  const tiers = store.config?.tiers;
  if (!tiers) return { gold: 4, wood: 4 };
  let gold = 0, wood = 0;
  for (let i = 1; i <= code; i++) {
    if (tiers[i]) { gold += tiers[i].gold; wood += tiers[i].wood; }
  }
  return { gold, wood };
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
function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 1800);
}
store.onToast = showToast;

const cardEls = [];
let openCat = null;

function cardArt(tier, team = 'blue') {
  const M = store.manifest;
  if (!M) return { bg: '', wall: false };
  if (tier === 16) {
    const f = M.blitz_structures?.c_lumber?.file || 'assets/props/c_lumber.webp';
    return { bg: `url('${f}')`, wall: false };
  }
  if (tier === 17) {
    const f = M.blitz_structures?.outpost_frontier?.file || 'assets/props/outpost_frontier.webp';
    return { bg: `url('${f}')`, wall: false };
  }
  if (tier === 15) {
    const f = M.blitz_structures?.scout_tower_2?.file || 'assets/props/scout_tower_2.webp';
    return { bg: `url('${f}')`, wall: false };
  }
  if (tier >= 11) {
    const ck = `camp_${CAMP_KIND_MAP[tier]}_${team}`;
    const card = M.cards?.[ck];
    if (card?.file) return { bg: `url('${card.file}')`, wall: false };
    const sp = M.camps?.[CAMP_KIND_MAP[tier]]?.[team];
    return { bg: sp && M.sprites?.[sp]?.file ? `url('${M.sprites[sp].file}')` : '', wall: false };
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

function setTool(t) {
  store.tool = Number(t) || 0;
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
        pick.style.backgroundImage = art.bg;
        pick.classList.toggle('wall', has && art.wall);
      }
    }
  }
  if (store.tool > 0) {
    if (store.demolishMode) setDemolishMode(false);
    if (store.selectedUnitIds.size > 0) {
      store.selectedUnitIds.clear();
      store.onSelectionChanged();
    }
    const me = store.players[store.myPlayerId];
    if (store.scene && store.scene.cameras.main.zoom < 0.34 && me) {
      store.scene.zoomToZone(me.homeZoneId, store.scene.tacticalZoom, 480);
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
        <div class="gem"><b>${cost.gold}</b></div>
        <div class="wcost">${cost.wood}O</div>
        <div class="lim"></div>`;
      el.querySelector('.art').style.backgroundImage = art.bg;
      el._gemB = el.querySelector('.gem b');
      el._wcost = el.querySelector('.wcost');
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
          return;
        }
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
    b.querySelector('.art').style.backgroundImage = art.bg;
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

function refreshCardStates() {
  const me = store.players[store.myPlayerId];
  const zid = store.selectedZoneId ?? me?.homeZoneId;
  for (const el of cardEls) {
    const tier = Number(el.dataset.tier);
    const cost = toolCost(tier);
    if (el._gemB) el._gemB.textContent = String(cost.gold);
    if (el._wcost) el._wcost.textContent = `${cost.wood}O`;
    if (!me) continue;

    let full = false;
    if (tier >= 11 && tier !== 17 && zid !== undefined && zid !== null) {
      const cfg = store.config?.camps?.[tier];
      const maxP = cfg?.maxPerZone || 2;
      const have = store.structures.filter((s) => s.ownerId === me.id && s.zoneId === zid && s.code === tier).length;
      full = have >= maxP;
      if (el._limEl) el._limEl.textContent = `${have}/${maxP}`;
    } else if (el._limEl) {
      el._limEl.textContent = '';
    }
    const poor = me.gold < cost.gold || me.wood < cost.wood || full;
    el.classList.toggle('poor', poor);
    el.classList.toggle('full', full);
  }
}

const wbTypeSlots = {};
const wbSquadBtns = {};
let wbIconsSynced = false;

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
    btn.innerHTML = `<div class="wb-ico">${m.ico}</div><span class="wb-cnt">0</span><span class="wb-lbl">${m.label}</span>`;
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudio();
      btn.blur?.();
      haptic('light');
      toggleSelectByKind(kind);
    });
    wrap.appendChild(btn);
    wbTypeSlots[kind] = { btn, ico: btn.querySelector('.wb-ico'), cnt: btn.querySelector('.wb-cnt') };
  }

  for (const btn of document.querySelectorAll('#wbSquads .wb-sq')) {
    const sq = Number(btn.dataset.sq);
    wbSquadBtns[sq] = { btn, cnt: btn.querySelector('.sq-cnt') };
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudio();
      btn.blur?.();
      haptic('light');
      selectSquad(sq);
    });
  }

  const modeBtn = $('btnSelectMode');
  modeBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  modeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    unlockAudio();
    modeBtn.blur?.();
    haptic('medium');
    if (store.demolishMode) setDemolishMode(false);
    if (store.tool) setTool(0);
    const next = store.selectMode === 'box' ? 'pan' : 'box';
    setSelectMode(next);
    if (next === 'box') showToast('⛶ Kutu çek: Asker + Yapı seç (sonra harita serbest)');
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
      const remIds = [...store.selectedStructIds].filter((id) => {
        const s = (store.structures || []).find((x) => x.id === id && x.ownerId === store.myPlayerId);
        return s && s.code !== 99 && s.code !== 17;
      });
      if (remIds.length > 0) store.removeBatch(remIds);
    } else if (act === 'upgrade') {
      if (store.selectedStructIds.size === 1) {
        const id = [...store.selectedStructIds][0];
        const s = (store.structures || []).find((x) => x.id === id && x.ownerId === store.myPlayerId);
        if (s) store.upgradeCell(s.gx, s.gy);
      }
    } else if (act === 'switchUnits') {
      store.demolishMode = false;
      store.activeSelTab = 'units';
      sfx.click?.();
      refreshSelectionUi();
      refreshDemolishUi();
    } else if (act === 'clear') {
      store.selectedStructIds.clear();
      sfx.click?.();
      refreshDemolishUi();
      refreshSelectionUi();
    } else if (act === 'exit') {
      sfx.click?.();
      store.selectedUnitIds.clear();
      setDemolishMode(false);
      refreshSelectionUi();
    }
  });

  const cmdBar = $('unitCmdBar');
  cmdBar?.addEventListener('pointerdown', (e) => e.stopPropagation());
  cmdBar?.addEventListener('click', (e) => {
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
    } else if (cmd === 'all') {
      selectAllMyUnits();
    } else if (cmd === 'stop') {
      store.stopUnits([...store.selectedUnitIds]);
      sfx.click?.();
      showToast('Seçili birlikler durduruldu');
    } else if (cmd.startsWith('saveSq')) {
      const sq = Number(cmd.slice(6));
      if (store.selectedUnitIds.size > 0) {
        store.assignSquad([...store.selectedUnitIds], sq);
        sfx.select?.();
        showToast(`${store.selectedUnitIds.size} birlik → Bölük ${sq}`);
      }
    }
  });
}

function setSelectMode(mode) {
  store.selectMode = mode === 'box' ? 'box' : 'pan';
  const btn = $('btnSelectMode');
  const ico = $('selModeIco');
  const lbl = $('selModeLbl');
  if (btn) btn.classList.toggle('on', store.selectMode === 'box');
  if (ico) ico.textContent = '⛶';
  if (lbl) lbl.textContent = store.selectMode === 'box' ? 'KUTU ÇEK' : 'SEÇ';
}
store.setSelectMode = setSelectMode;

function myUnits() {
  const pid = store.myPlayerId;
  if (!pid) return [];
  return (store.units || []).filter((u) => u.o === pid);
}

function structLabel(st) {
  if (!st) return 'Yapı';
  if (st.code === 99) return `Ana Kale Sv.${st.level || 1}`;
  if (st.code === 15) return `İzci Kulesi Sv.${st.level || 1}`;
  if (st.code >= 11) return store.config?.camps?.[st.code]?.label || CARD_META[st.code]?.name || 'Kamp';
  return store.config?.tiers?.[st.code]?.label || CARD_META[st.code]?.name || 'Savunma';
}

function structUpgradeInfo(st) {
  if (!st) return null;
  if (st.code === 99) {
    const lv = st.level || 1;
    if (lv >= 5) return null;
    const cost = store.config?.castleUpgradeCost?.[lv + 1];
    return cost ? { label: `Kale Sv.${lv + 1}`, gold: cost.gold, wood: cost.wood } : null;
  }
  if (st.code === 15) {
    const lv = st.level || 1;
    if (lv >= 5) return null;
    const cfg = store.config?.camps?.[15];
    if (!cfg) return null;
    return { label: `Sv.${lv + 1}`, gold: Math.round(cfg.gold * (lv + 1) * 1.1), wood: Math.round(cfg.wood * (lv + 1) * 1.1) };
  }
  if (st.code >= 1 && st.code <= 5) {
    const next = store.config?.tiers?.[st.code + 1];
    return next ? { label: next.label, gold: next.gold, wood: next.wood } : null;
  }
  return null;
}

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
    }
    return { gold: Math.floor(g * 0.5), wood: Math.floor(w * 0.5) };
  }
  const sp = toolCost(st.code);
  return { gold: Math.floor(sp.gold * 0.5), wood: Math.floor(sp.wood * 0.5) };
}
store.structRefund = structRefund;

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
    btnToStructs.textContent = `♻ ${sN} Yapı`;
  }
  const btnToUnits = $('btnSwitchToUnits');
  if (btnToUnits) {
    btnToUnits.classList.toggle('hidden', !(showDemolish && uN > 0));
    btnToUnits.textContent = `⚔ ${uN} Asker`;
  }
}

function setDemolishMode(on) {
  const next = !!on;
  store.demolishMode = next;
  if (next) {
    if (store.tool) setTool(0);
    if (store.selectMode === 'box') setSelectMode('pan');
    store.closeTray?.();
    store.activeSelTab = 'structs';
    const me = store.players[store.myPlayerId];
    if (store.scene && store.scene.cameras.main.zoom < 0.28 && me) {
      store.scene.zoomToZone(me.homeZoneId, store.scene.tacticalZoom, 480);
    }
    sfx.click?.();
  } else {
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
  const single = n === 1 ? selList[0] : null;
  const upg = single ? structUpgradeInfo(single) : null;

  if (upgBtn) {
    upgBtn.classList.toggle('hidden', !upg);
    if (upg) upgBtn.textContent = `⬆ ${upg.label} (${upg.gold}A·${upg.wood}O)`;
  }

  if (sumEl) {
    if (single) {
      sumEl.textContent = `${structLabel(single)}${removableN ? ` · %50: +${refundG}A +${refundW}O` : ''}`;
    } else if (n > 1) {
      sumEl.textContent = `♻ ${n} Yapı · %50 İade: +${refundG}A · +${refundW}O`;
    } else {
      sumEl.textContent = '♻ Geri Dönüşüm (%50 İade)';
    }
  }
  if (hintEl) {
    hintEl.textContent = n > 0
      ? 'Kaydır: Harita · Yapıya tıkla: Ekle/Çıkar'
      : 'Yapılara tıkla veya kutu çekerek seç';
  }
  if (btn) {
    btn.classList.toggle('hidden', single && removableN === 0);
    btn.disabled = removableN === 0;
    btn.textContent = removableN > 0 ? `♻ Kaldır (+${refundG}A · +${refundW}O)` : '♻ Kaldır';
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
  if (!mine.length) return showToast(`Bölük ${sq} boş (birlik seçip B${sq}'e bas)`);
  if (store.demolishMode) setDemolishMode(false);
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

function syncWarbandPortraits() {
  if (wbIconsSynced || !store.scene?.textures) return;
  const S = store.scene;
  let any = false;
  for (const kind of ['soldier', 'archer', 'knight', 'paladin']) {
    const sl = wbTypeSlots[kind];
    if (!sl) continue;
    const texKey = S.textures.exists(`u_${kind}_blue`) ? `u_${kind}_blue` : (kind === 'paladin' && S.textures.exists('u_soldier_blue') ? 'u_soldier_blue' : null);
    if (!texKey) continue;
    try {
      const url = S.textures.getBase64(texKey, 'f_0');
      if (url) {
        sl.ico.style.backgroundImage = `url(${url})`;
        sl.ico.textContent = '';
        any = true;
      }
    } catch {}
  }
  if (any) wbIconsSynced = true;
}

function refreshSelectionUi() {
  syncWarbandPortraits();
  const mine = myUnits();
  const aliveSet = new Set(mine.map((u) => u.id));
  for (const id of [...store.selectedUnitIds]) {
    if (!aliveSet.has(id)) store.selectedUnitIds.delete(id);
  }

  const byKind = { soldier: 0, archer: 0, knight: 0, paladin: 0 };
  const selByKind = { soldier: 0, archer: 0, knight: 0, paladin: 0 };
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
    sl.cnt.textContent = String(c);
    sl.btn.classList.toggle('empty', c === 0);
    sl.btn.classList.toggle('sel', c > 0 && sc === c);
    sl.btn.classList.toggle('part', sc > 0 && sc < c);
  }

  for (const sq of [1, 2, 3]) {
    const sb = wbSquadBtns[sq];
    if (!sb) continue;
    const c = bySq[sq];
    sb.cnt.textContent = String(c);
    sb.btn.classList.toggle('empty', c === 0);
    sb.btn.classList.toggle('sel', c > 0 && selBySq[sq] === c && selN === c);
  }

  const sumEl = $('ucSummary');
  if (sumEl && selN > 0) {
    const chips = [];
    if (selByKind.soldier) chips.push(`${selByKind.soldier}🛡`);
    if (selByKind.paladin) chips.push(`${selByKind.paladin}👑`);
    if (selByKind.archer)  chips.push(`${selByKind.archer}🏹`);
    if (selByKind.knight)  chips.push(`${selByKind.knight}🐎`);
    sumEl.textContent = `⚔ ${selN} Asker · ${chips.join(' ')}`;
  }

  syncBottomBars();
  store.scene?.syncSelectionVisuals?.();
}
store.onSelectionChanged = refreshSelectionUi;

window.__handleMobileBack = () => {
  if (openCat) { store.closeTray(); return true; }
  if (store.selectMode === 'box') { setSelectMode('pan'); return true; }
  if (store.demolishMode || store.selectedStructIds.size > 0) { setDemolishMode(false); return true; }
  if (store.tool) { setTool(0); return true; }
  if (store.selectedUnitIds.size > 0) { store.selectedUnitIds.clear(); refreshSelectionUi(); return true; }
  return false;
};

async function boot() {
  try {
    const res = await fetch('assets/manifest.json');
    if (res.ok) store.manifest = await res.json();
  } catch {}
  try {
    const cRes = await fetch(store.manifest?.continent3d || 'assets/continent/meta.json');
    if (cRes.ok) store.continent3d = await cRes.json();
  } catch {}
  buildPalette();
  buildWarbandRail();

  const profile = getSavedProfile();
  const maxDpr = IS_MOBILE ? (profile === 'eco' ? 1.0 : 1.5) : Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(320, app.clientWidth || window.innerWidth);
  const h = Math.max(480, app.clientHeight || window.innerHeight);

  window.game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#0b1622',
    scale: { mode: Phaser.Scale.RESIZE, width: w, height: h },
    render: { antialias: true, powerPreference: 'high-performance', resolution: maxDpr },
    scene: [BlitzScene],
  });

  const syncCanvasSize = () => {
    const cw = Math.max(320, app.clientWidth);
    const ch = Math.max(400, app.clientHeight);
    window.game?.scale?.resize(cw, ch);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncCanvasSize).observe(app);
  window.addEventListener('resize', syncCanvasSize);

  setupUiHandlers();
  connectServer();
}

let socket = null;
function connectServer() {
  socket = io(SERVER_URL);
  const urlInvite = new URLSearchParams(location.search).get('invite');
  const nickInput = $('nickInput');
  const savedNick = getSavedNick();
  if (nickInput && savedNick) nickInput.value = savedNick;

  socket.on('connect', () => {
    socket.emit('auth', { token: getOrMakeToken(), nickname: (nickInput?.value || savedNick || '').trim(), inviteCode: urlInvite || null }, (res) => {
      if (!res?.ok) return showToast(res?.error || 'Bağlantı hatası');
      applyContinentInit(res, !!res.reconnected);
    });
  });

  socket.on('continent:init', (payload) => applyContinentInit(payload, false));
  socket.on('continent:reconnect', (payload) => applyContinentInit(payload, true));
  socket.on('continent:slotUpdated', (ev) => {
    if (ev.continentId !== store.continentId) return;
    store.slots[ev.slotIndex] = ev.player.id;
    store.players[ev.player.id] = ev.player;
    if (ev.zoneOwners) store.zoneOwners = ev.zoneOwners;
    updateLandingMeta();
    store.scene?.syncState();
  });

  socket.on('continent:state', (st) => {
    if (st.continentId !== store.continentId) return;
    store.lastSrvTs = st.srvTs || Date.now();
    store.lastDtMs = st.dtMs || 300;
    store.status = st.status; store.elapsed = st.elapsed; store.timeLeft = st.timeLeft; store.peaceLeft = st.peaceLeft;
    store.season = st.season; store.seasonProgress = st.seasonProgress; store.lakesFrozen = st.lakesFrozen;
    store.stormRing = st.stormRing; store.leaderId = st.leaderId; store.slots = st.slots;
    store.zoneOwners = st.zoneOwners; store.contestedZones = st.contestedZones || [];
    store.players = st.players || {}; store.structures = st.structures || [];
    store.units = st.units || []; store.wolfDens = st.wolfDens || [];
    updateLandingMeta();
    if (store.mode === 'playing') {
      updateGameHud();
      refreshSelectionUi();
      if (store.demolishMode || store.selectedStructIds.size > 0) refreshDemolishUi();
    }
    store.scene?.syncState();
    if (st.events?.length) store.scene?.handleCombatEvents?.(st.events);
  });

  socket.on('continent:ended', (ev) => {
    if (ev.continentId !== store.continentId) return;
    store.mode = 'ended'; setTool(0); setDemolishMode(false); store.selectedUnitIds.clear(); refreshSelectionUi(); store.closeTray(); showEndModal(ev);
  });
}

function applyContinentInit(data, isReconnect) {
  store.profile = data.profile || store.profile;
  store.continentId = data.continentId; store.inviteCode = data.inviteCode;
  store.continent = data.continent; store.config = data.config;
  store.unitStats = data.config?.unitStats || null;
  store.slots = data.slots || new Array(8).fill(null);
  store.zoneOwners = data.zoneOwners || []; store.contestedZones = data.contestedZones || [];
  store.players = data.players || {}; store.season = data.season || 'spring';
  store.units = data.units || []; store.wolfDens = data.wolfDens || [];
  store.elapsed = data.elapsed || 0; store.matchDur = data.matchDur || 720;
  store.lakesFrozen = !!data.lakesFrozen; store.leaderId = data.leaderId || null;
  store.selectedUnitIds.clear();
  setDemolishMode(false);

  if (store.profile) {
    const nickInput = $('nickInput');
    if (nickInput && !nickInput.value) nickInput.value = store.profile.nickname;
    $('landTrophies').textContent = String(store.profile.trophies ?? 0);
  }
  $('landInviteCode').textContent = store.inviteCode || '----';
  $('endModal')?.classList.add('hidden');
  setTool(0); store.closeTray();
  refreshCardStates();

  if (data.myPlayerId) {
    store.myPlayerId = data.myPlayerId;
    enterPlayingMode(store.players[data.myPlayerId]?.homeZoneId, !isReconnect);
  } else {
    store.myPlayerId = null; store.mode = 'landing';
    app.classList.remove('mode-playing'); app.classList.add('mode-landing');
    $('gameHud')?.setAttribute('aria-hidden', 'true');
  }

  updateLandingMeta();
  store.scene?.loadContinent(store.continent);
  store.scene?.syncState();
  refreshSelectionUi();
  if (data.myPlayerId && store.players[data.myPlayerId]) {
    store.scene?.zoomToZone(store.players[data.myPlayerId].homeZoneId, null, isReconnect ? 350 : 1050);
  }
}

function enterPlayingMode(homeZoneId, cinematic = true) {
  store.mode = 'playing';
  app.classList.remove('mode-landing'); app.classList.add('mode-playing');
  $('gameHud')?.setAttribute('aria-hidden', 'false');
  if (homeZoneId !== undefined && homeZoneId !== null) {
    store.selectedZoneId = homeZoneId;
    if (cinematic) store.scene?.zoomToZone(homeZoneId, null, 1050);
  }
  updateGameHud();
  refreshSelectionUi();
}

function updateLandingMeta() {
  const filled = (store.slots || []).filter((s) => s !== null).length;
  const meta = $('landContinentMeta');
  if (meta) meta.textContent = `${filled}/8 Kıyı`;
}

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function updateGameHud() {
  const me = store.players[store.myPlayerId];
  if (!me) return;
  const setRes = (id, val, rate) => {
    const el = $(id);
    if (!el) return;
    el.querySelector('.val').textContent = String(val ?? 0);
    const rEl = el.querySelector('.rate');
    if (rEl && rate !== undefined) rEl.textContent = `+${rate}`;
  };
  setRes('rGold', me.gold, me.rates?.gold ?? 0);
  setRes('rFood', me.food, me.rates?.food ?? 0);
  setRes('rWood', me.wood, me.rates?.wood ?? 0);

  const armyEl = $('rArmy');
  if (armyEl) { armyEl.querySelector('.val').textContent = String(me.army ?? 0); armyEl.querySelector('.cap').textContent = `/${me.armyCap ?? 24}`; }

  const ownedCount = store.zoneOwners.filter((o) => o === me.id).length;
  const maxZones = store.config?.maxZonesByCastle?.[me.castleLvl] || 2;
  const zEl = $('rZones');
  if (zEl) { zEl.querySelector('.val').textContent = String(ownedCount); zEl.querySelector('.cap').textContent = `/${maxZones}`; }

  const sorted = Object.values(store.players).sort((a, b) => (b.score || 0) - (a.score || 0));
  const rankEl = $('rRank');
  if (rankEl) rankEl.querySelector('.val').textContent = `#${Math.max(1, sorted.findIndex((p) => p.id === me.id) + 1)}`;

  const topBar = $('topBar');
  if (topBar) topBar.className = `s-${store.season}`;
  if (_lastSeasonSvg !== store.season) {
    _lastSeasonSvg = store.season;
    const emb = $('seasonEmblem');
    if (emb) emb.innerHTML = SEASON_SVGS[store.season] || SEASON_SVGS.spring;
  }
  $('seasonName').textContent = SEASON_LABELS[store.season] || 'İlkbahar';
  $('matchClock').textContent = formatClock(store.timeLeft ?? 720);

  refreshCardStates();
}

function showEndModal(ev) {
  const modal = $('endModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  const myRw = ev.rewardsByPlayer?.[store.myPlayerId];
  $('endTitle').textContent = myRw?.rank === 1 ? 'ZAFER! KITA FATİHİ' : `KITA BİTTİ · #${myRw?.rank || '-'}`;
  const chestKey = myRw?.chestRarity ? `chest_${String(myRw.chestRarity).toLowerCase()}` : 'chest_gold';
  const chestImg = `assets/ui/${['chest_wood','chest_silver','chest_gold','chest_royal'].includes(chestKey) ? chestKey : 'chest_gold'}.webp`;
  $('endRewardRow').innerHTML = myRw
    ? `<span class="end-rw-chip"><img src="assets/ui/ui_gold.webp" alt=""> ${myRw.trophyDelta >= 0 ? '+' : ''}${myRw.trophyDelta} Kupa</span><span class="end-rw-chip"><img src="assets/ui/ui_gold.webp" alt=""> +${myRw.goldDelta} Altın</span>${myRw.chestRarity ? `<span class="end-rw-chip"><img src="${chestImg}" alt=""> ${myRw.chestRarity.toUpperCase()}</span>` : ''}`
    : '';
  $('endStandings').innerHTML = (ev.standings || [])
    .map((s, i) => `<div class="st-row"><span><b>#${i + 1}</b> <span style="color:${s.color}">●</span> ${s.nickname}</span><span>${s.score} puan · ${s.zones} bölge</span></div>`)
    .join('');
}

function setupUiHandlers() {
  const nickInput = $('nickInput');
  nickInput?.addEventListener('change', () => {
    const val = nickInput.value.trim().slice(0, 18);
    try { localStorage.setItem(NICK_KEY, val); } catch {}
    if (socket?.connected && store.mode === 'landing') socket.emit('auth', { token: getOrMakeToken(), nickname: val });
  });

  $('btnCopyInvite')?.addEventListener('click', () => {
    const code = store.inviteCode || '';
    navigator.clipboard?.writeText(`${location.origin}/?invite=${code}`).catch(() => {});
    showToast(`Kod kopyalandı: ${code}`);
  });

  store.claimSlot = (slotIndex, quick = false) => {
    unlockAudio();
    if (!socket?.connected) return;
    socket.emit('continent:claimSlot', { slotIndex, quick }, (res) => {
      if (res?.error) return showToast(res.error);
      sfx.build?.();
      if (res.init) applyContinentInit(res.init, !!res.reconnected);
    });
  };

  store.buildBatch = (tier, cells) => {
    unlockAudio();
    socket?.emit('continent:buildBatch', { tier, cells }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.build?.();
    });
  };

  store.buildCamp = (code, gx, gy) => {
    unlockAudio();
    socket?.emit('continent:buildCamp', { code, gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.build?.();
      if (res?.label && res?.role) showToast(`${res.label} kuruldu (${res.role})`);
      setTool(0);
    });
  };

  store.upgradeCell = (gx, gy) => {
    unlockAudio();
    socket?.emit('continent:upgradeCell', { gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.upgrade?.();
      if (res?.label) showToast(`Yükseltildi: ${res.label}`);
    });
  };

  store.removeCell = (gx, gy) => {
    unlockAudio();
    socket?.emit('continent:removeCell', { gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.click?.();
      showToast(`♻ Kaldırıldı (%50 İade: +${res.refundG ?? 0}A · +${res.refundW ?? 0}O)`);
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
      showToast(`♻ ${res.removed} yapı geri dönüştürüldü (+${res.refundG}A · +${res.refundW}O)`);
    });
  };

  store.commandUnits = (payload) => {
    unlockAudio();
    socket?.emit('continent:commandUnits', payload, (res) => {
      if (res?.error) return showToast(res.error);
      if (res?.mode === 'attackUnit' || res?.mode === 'attackStruct') sfx.attack?.();
      else sfx.order?.();
    });
  };

  store.stopUnits = (unitIds) => {
    socket?.emit('continent:stopUnits', { unitIds });
  };

  store.assignSquad = (unitIds, squad) => {
    socket?.emit('continent:assignSquad', { unitIds, squad });
  };

  store.moveRegiment = (wx, wy) => {
    store.commandUnits({ unitIds: [...store.selectedUnitIds], wx, wy });
  };

  $('btnQuickDrop')?.addEventListener('click', () => { haptic('medium'); store.claimSlot(null, true); });
  $('btnNewContinent')?.addEventListener('click', () => {
    haptic('light');
    socket?.emit('continent:newContinent', {});
  });
  $('btnPlayAgain')?.addEventListener('click', () => socket?.emit('continent:newContinent', {}));
  $('seasonBadge')?.addEventListener('click', () => { haptic('light'); setTool(0); store.closeTray(); store.scene?.toggleWorldZoom(); });

  window.addEventListener('contextmenu', (e) => {
    if (store.mode === 'playing') {
      e.preventDefault();
      if (store.tool) setTool(0);
    }
  });

  // Masaüstü klavye kısayolları: 1/2/3 Bölük seç (Ctrl+1/2/3 kaydet), A Tümü, S Dur, Space Kutu/Harita, Esc İptal
  window.addEventListener('keydown', (e) => {
    if (store.mode !== 'playing') return;
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (store.selectMode === 'box') setSelectMode('pan');
      else if (store.demolishMode || store.selectedStructIds.size > 0) setDemolishMode(false);
      else if (store.tool) setTool(0);
      else if (store.selectedUnitIds.size > 0) { store.selectedUnitIds.clear(); refreshSelectionUi(); }
    } else if (k === 'r') {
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
      if (store.demolishMode) setDemolishMode(false);
      if (store.tool) setTool(0);
      setSelectMode(store.selectMode === 'box' ? 'pan' : 'box');
      showToast(store.selectMode === 'box' ? '⛶ Kutu çiz (asker + yapı)' : '✋ Serbest Harita Kaydırma');
    } else if (k === 'q' || (k === 'a' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      selectAllMyUnits();
    } else if (k === 'x' && store.selectedUnitIds.size > 0) {
      store.stopUnits([...store.selectedUnitIds]);
      sfx.click?.();
      showToast('Seçili birlikler durduruldu');
    } else if (['1', '2', '3'].includes(k)) {
      const sq = Number(k);
      if ((e.ctrlKey || e.shiftKey) && store.selectedUnitIds.size > 0) {
        e.preventDefault();
        store.assignSquad([...store.selectedUnitIds], sq);
        sfx.select?.();
        showToast(`${store.selectedUnitIds.size} birlik → Bölük ${sq}`);
      } else {
        selectSquad(sq);
      }
    }
  });
}

boot();
