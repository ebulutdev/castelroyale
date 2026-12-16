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
  11: { name: 'Atlı Kışla', r: 'e' },
  12: { name: 'Okçu Kampı', r: 'r' },
  16: { name: 'Oduncu', r: 'c' },
  13: { name: 'Maden', r: 'c' },
  14: { name: 'Aşçı', r: 'c' },
  15: { name: 'İzci', r: 'r' },
  17: { name: 'Karakol', r: 'l' },
  1:  { name: 'Ahşap Duvar', r: 'c' },
  2:  { name: 'Taş Duvar', r: 'c' },
  3:  { name: 'Okçu Kulesi', r: 'r' },
  4:  { name: 'Ateş Kulesi', r: 'r' },
  5:  { name: 'Çifte Kule', r: 'e' },
  6:  { name: 'Mancınık', r: 'l' },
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

window.__handleMobileBack = () => {
  if (openCat) { store.closeTray(); return true; }
  if (store.tool) { setTool(0); return true; }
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
    store.lastDtMs = st.dtMs || 500;
    store.status = st.status; store.elapsed = st.elapsed; store.timeLeft = st.timeLeft; store.peaceLeft = st.peaceLeft;
    store.season = st.season; store.seasonProgress = st.seasonProgress; store.lakesFrozen = st.lakesFrozen;
    store.stormRing = st.stormRing; store.leaderId = st.leaderId; store.slots = st.slots;
    store.zoneOwners = st.zoneOwners; store.contestedZones = st.contestedZones || [];
    store.players = st.players || {}; store.structures = st.structures || []; store.regiments = st.regiments || [];
    updateLandingMeta();
    if (store.mode === 'playing') updateGameHud();
    store.scene?.syncState();
  });

  socket.on('continent:ended', (ev) => {
    if (ev.continentId !== store.continentId) return;
    store.mode = 'ended'; setTool(0); store.closeTray(); showEndModal(ev);
  });
}

function applyContinentInit(data, isReconnect) {
  store.profile = data.profile || store.profile;
  store.continentId = data.continentId; store.inviteCode = data.inviteCode;
  store.continent = data.continent; store.config = data.config;
  store.slots = data.slots || new Array(8).fill(null);
  store.zoneOwners = data.zoneOwners || []; store.contestedZones = data.contestedZones || [];
  store.players = data.players || {}; store.season = data.season || 'spring';
  store.elapsed = data.elapsed || 0; store.matchDur = data.matchDur || 720;
  store.lakesFrozen = !!data.lakesFrozen; store.leaderId = data.leaderId || null;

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
  if (armyEl) { armyEl.querySelector('.val').textContent = String(me.army ?? 0); armyEl.querySelector('.cap').textContent = `/${me.armyCap ?? 20}`; }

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

  const reg = store.regiments.find((r) => r.ownerId === me.id);
  if (reg) store.selectedRegimentId = reg.id;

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
      setTool(0);
    });
  };

  store.upgradeCell = (gx, gy) => {
    unlockAudio();
    socket?.emit('continent:upgradeCell', { gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.upgrade?.();
    });
  };

  store.removeCell = (gx, gy) => {
    unlockAudio();
    socket?.emit('continent:removeCell', { gx, gy }, (res) => {
      if (res?.error) { sfx.deny?.(); return showToast(res.error); }
      sfx.click?.();
    });
  };

  store.moveRegiment = (wx, wy) => {
    socket?.emit('continent:moveRegiment', { regimentId: store.selectedRegimentId, wx, wy }, (res) => {
      if (res?.error) showToast(res.error);
    });
  };

  $('btnQuickDrop')?.addEventListener('click', () => { haptic('medium'); store.claimSlot(null, true); });
  $('btnNewContinent')?.addEventListener('click', () => {
    haptic('light');
    socket?.emit('continent:newContinent', {});
  });
  $('btnPlayAgain')?.addEventListener('click', () => socket?.emit('continent:newContinent', {}));
  $('seasonBadge')?.addEventListener('click', () => { haptic('light'); setTool(0); store.closeTray(); store.scene?.toggleWorldZoom(); });
  window.addEventListener('contextmenu', (e) => { if (store.tool) { e.preventDefault(); setTool(0); } });
}

boot();
