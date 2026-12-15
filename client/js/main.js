// Ekranda yazı ve simge yok: yalnızca oyun sahnesi, ince bir süre çubuğu ve ekran bölünme çizgisi.
import { SERVER_URL } from './config.js';
import { GameScene } from './scene.js';
import { store, IS_MOBILE } from './store.js';
import { sfx, unlockAudio } from './sfx.js';
import { WeatherOverlay } from './weather.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const TEAM_CSS = { red: '#e04a3a', blue: '#3d82e6' };
const weatherCanvasEl = $('weatherCanvas');
const frostVignetteEl = $('frostVignette');
// WebGL aktifken hava efektleri Phaser içindeki tek draw-call GpuWeatherLayer'da çalışır (0 ikincil rAF & 0 Canvas2D yükü!).
// Yalnızca WebGL yoksa Canvas2D WeatherOverlay yedek olarak başlatılır.
let weatherOverlay = null;
if (weatherCanvasEl) weatherCanvasEl.style.display = 'none';
store.onGpuWeatherReady = (gpuLayer) => {
  if (gpuLayer && lastClimate) gpuLayer.setClimate(lastClimate);
  if (weatherOverlay) {
    weatherOverlay.destroy();
    weatherOverlay = null;
  }
  if (weatherCanvasEl) weatherCanvasEl.style.display = 'none';
};

// Mevsim ve hava durumu etiketleri + keskin vektörel kuzey ikonları
const SEASON_META = {
  spring: {
    name: 'İlkbahar', color: '#74e08a', announce: 'İLKBAHAR · KARLAR ERİYOR',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8z"/></svg>',
  },
  summer: {
    name: 'Yaz', color: '#f6c453', announce: 'YAZ GELDİ · GÜNEŞLİ ÇAYIRLAR',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  },
  autumn: {
    name: 'Sonbahar', color: '#e87a3d', announce: 'SONBAHAR · YAPRAK DÖKÜMÜ',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 5.2 4.8-1.4-2.1 4.4 4.1 2-4.4 2.1.8 3.2-4.4-1.3V22h-2v-5.8l-4.4 1.3.8-3.2L3 12.2l4.1-2L5 5.8l4.8 1.4z"/></svg>',
  },
  winter: {
    name: 'Kış', color: '#94d2ff', announce: 'KIŞ GELDİ · TİPİ YAKLAŞIYOR',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"/></svg>',
  },
};
const WEATHER_LABEL = {
  clear: 'Güneşli',
  rain: 'Yağmur',
  storm: 'Fırtına',
  leaves: 'Rüzgâr',
  pollen: 'Esinti',
  snow: 'Kar Yağışı',
  blizzard: 'Tipi!',
};
const WEATHER_SVG = {
  rain: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 2.2C8 2.2 4 6.8 4 9.8a4 4 0 0 0 8 0C12 6.8 8 2.2 8 2.2z"/></svg>',
  storm: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.4 1.5L3.6 9h3.9l-1 5.5L12.4 7H8.5l.9-5.5z"/></svg>',
  leaves: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 6h8a2 2 0 1 0-2-2M2 10h10a2 2 0 1 1-2 2"/></svg>',
  snow: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 2v12M2 8h12M3.8 3.8l8.4 8.4M12.2 3.8l-8.4 8.4"/></svg>',
  blizzard: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 5.5h9a2 2 0 1 0-2-2M2 10.5h11a1.8 1.8 0 1 1-1.8 1.8"/><circle cx="4.5" cy="13" r="1" fill="currentColor" stroke="none"/></svg>',
};

let lastSeasonKey = null;
let lastClimate = null;
let tipOpen = false;
let tipTimer = null;

const seasonCache = {
  hud: null,
  dial: null,
  ico: null,
  wx: null,
  year: null,
  prog: null,
  tip: null,
  tipSeason: null,
  tipWeather: null,
  tipEta: null,
  cls: '',
  wxKey: '',
  yearTxt: '',
  progPct: -1,
  tipSeasonTxt: '',
  tipWeatherTxt: '',
  tipEtaTxt: '',
};

function ensureSeasonEls() {
  if (seasonCache.hud) return true;
  seasonCache.hud = $('hud');
  if (!seasonCache.hud) return false;
  seasonCache.dial = $('seasonDial');
  seasonCache.ico = $('seasonIco');
  seasonCache.wx = $('seasonWx');
  seasonCache.year = $('seasonYear');
  seasonCache.prog = seasonCache.dial?.querySelector('.s-ring .prog') || null;
  seasonCache.tip = $('seasonTip');
  seasonCache.tipSeason = $('tipSeason');
  seasonCache.tipWeather = $('tipWeather');
  seasonCache.tipEta = $('tipEta');
  if (seasonCache.dial) {
    seasonCache.dial.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      haptic('light');
    });
    seasonCache.dial.addEventListener('click', (ev) => {
      ev.stopPropagation();
      seasonCache.dial.blur?.();
      sfx.click();
      toggleSeasonTip();
    });
  }
  return true;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m <= 0) return `${r} sn`;
  return r > 0 ? `${m} dk ${r} sn` : `${m} dk`;
}

function formatClimateEta(cl) {
  const dur = Math.max(4, cl.dur || 60);
  const rem = Math.max(0, cl.timeLeft ?? 0);
  const nextName = SEASON_META[cl.nextSeason]?.name || 'Sonraki';
  if (cl.season === 'winter') {
    const snowPct = Math.round(Math.max(0, Math.min(1, cl.snow || 0)) * 100);
    return `Bahara ${formatDuration(rem)} · Kar %${snowPct}`;
  }
  const idx = cl.seasonIdx ?? 0;
  const toWinter = Math.max(0, (2 - idx) * dur + rem);
  if (idx === 2) return `Kışa ${formatDuration(rem)}`;
  return `${nextName}: ${rem}s · Kışa ${formatDuration(toWinter)}`;
}

function renderSeasonTip(cl) {
  if (!cl || !seasonCache.tip) return;
  const meta = SEASON_META[cl.season] || SEASON_META.spring;
  const titleTxt = `Yıl ${cl.year} · ${meta.name}`;
  if (seasonCache.tipSeasonTxt !== titleTxt) {
    seasonCache.tipSeasonTxt = titleTxt;
    seasonCache.tipSeason.textContent = titleTxt;
  }
  const wxTxt = WEATHER_LABEL[cl.weather] || 'Açık';
  if (seasonCache.tipWeatherTxt !== wxTxt) {
    seasonCache.tipWeatherTxt = wxTxt;
    seasonCache.tipWeather.textContent = wxTxt;
  }
  const etaTxt = formatClimateEta(cl);
  if (seasonCache.tipEtaTxt !== etaTxt) {
    seasonCache.tipEtaTxt = etaTxt;
    seasonCache.tipEta.textContent = etaTxt;
  }
}

function closeSeasonTip() {
  if (!tipOpen) return;
  tipOpen = false;
  if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
  seasonCache.tip?.classList.remove('on');
}

function toggleSeasonTip() {
  if (!ensureSeasonEls() || !seasonCache.tip) return;
  if (tipOpen) {
    closeSeasonTip();
    return;
  }
  tipOpen = true;
  if (lastClimate) renderSeasonTip(lastClimate);
  seasonCache.tip.classList.add('on');
  if (tipTimer) clearTimeout(tipTimer);
  tipTimer = setTimeout(closeSeasonTip, 2800);
}

function updateSeasonHud(cl) {
  if (!cl) return;
  lastClimate = cl;
  if (store.gpuWeather) store.gpuWeather.setClimate(cl);
  else if (weatherOverlay) weatherOverlay.setClimate(cl);
  if (!ensureSeasonEls()) return;

  const meta = SEASON_META[cl.season] || SEASON_META.spring;
  const cls = 's-' + cl.season;
  if (seasonCache.cls !== cls) {
    if (seasonCache.cls) seasonCache.hud.classList.remove(seasonCache.cls);
    seasonCache.hud.classList.add(cls);
    seasonCache.cls = cls;
  }
  if (lastSeasonKey !== cl.season) {
    seasonCache.ico.innerHTML = meta.svg;
    seasonCache.dial?.setAttribute('aria-label', `Yıl ${cl.year} ${meta.name}`);
    if (lastSeasonKey !== null) {
      sfx.seasonChange(cl.season);
      banner(meta.announce, meta.color, true);
    }
    lastSeasonKey = cl.season;
  }

  // Aktif hava durumu mikro rozeti (güneşli/esinti temiz kalır, yağmur/fırtına/kar/tipi ikon gösterir)
  const wxKey = WEATHER_SVG[cl.weather] ? cl.weather : '';
  if (seasonCache.wx && seasonCache.wxKey !== wxKey) {
    seasonCache.wxKey = wxKey;
    seasonCache.wx.innerHTML = wxKey ? WEATHER_SVG[wxKey] : '';
    seasonCache.wx.classList.toggle('on', !!wxKey);
  }

  // Türkçe Cinzel fallback tuzağını önlemek için doğrudan büyük ASCII harfle yaz
  const yearTxt = `YIL ${cl.year}`;
  if (seasonCache.yearTxt !== yearTxt) {
    seasonCache.yearTxt = yearTxt;
    seasonCache.year.textContent = yearTxt;
  }

  // SVG halka dirty-check: yalnız tam sayı yüzdesi (%0..%100) değiştiğinde attribute güncelle!
  if (seasonCache.prog) {
    const pct = Math.round(Math.max(0, Math.min(1, cl.prog)) * 100);
    if (seasonCache.progPct !== pct) {
      seasonCache.progPct = pct;
      seasonCache.prog.setAttribute('stroke-dashoffset', String(pct));
    }
  }

  if (tipOpen) renderSeasonTip(cl);
}

window.addEventListener('pointerdown', unlockAudio, { passive: true, once: true });

store.manifest = await fetch('assets/manifest.json').then((r) => r.json());
store.sfx = sfx;

// Uzun telefonlarda (19.5:9 / 20:9) sağ-sol köprüleri kırpmadan tam ekran dolduran dinamik tuval boyutu
const appRect = app.getBoundingClientRect();
const viewAspect = appRect.width > 0 ? appRect.height / appRect.width : 16 / 9;
const GAME_W = 720;
const GAME_H = Math.round(GAME_W * Math.max(1.5, Math.min(2.35, viewAspect)));

window.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#070d14',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: GAME_W, height: GAME_H },
  render: {
    antialias: !IS_MOBILE,
    mipmapFilter: IS_MOBILE ? 'LINEAR' : 'LINEAR_MIPMAP_LINEAR',
    powerPreference: IS_MOBILE ? 'default' : 'high-performance',
  },
  input: { activePointers: 3 },
  scene: [GameScene],
});
window.game.events.once('ready', () => {
  // WebGL olmayan nadir tarayıcılarda yedek Canvas2D hava katmanını başlat
  if (window.game.renderer?.type !== Phaser.WEBGL && weatherCanvasEl && !weatherOverlay) {
    weatherCanvasEl.style.display = '';
    weatherOverlay = new WeatherOverlay(weatherCanvasEl, frostVignetteEl);
    if (lastClimate) weatherOverlay.setClimate(lastClimate);
  }
});

// Bariyer kutuları: dokununca seçilir, haritada basılı tutup sürükleyince o bariyer uzar
const KINDS = ['wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
const PLACE = [0, 1, 3, 6, 10, 15, 21];
const CAMPS = [[11, 'knight', 14], [12, 'archer', 10], [13, 'mine', 6], [14, 'cook', 6], [15, 'scout', 8]];
const COST = { ...Object.fromEntries(PLACE.map((c, i) => [i, c])), 11: 14, 12: 10, 13: 6, 14: 6, 15: 8 };
const boxes = [];
function costTag(n) {
  const t = document.createElement('span');
  t.className = 'cost';
  t.textContent = n;
  return t;
}

// Tek şeritli Northgard üst kaynak çubuğu: altın, erzak, ordu + 3 turluk maç skoru pimleri.
// Sabit ch genişliği sayesinde sayılar büyüyüp küçülürken ikonlar milim kaymaz.
const hud = {};
const scoreCache = { mePips: null, enPips: null, key: '' };
function setupHud() {
  const I = store.manifest.icons;
  for (const [id, icon] of [['rGold', I.coin], ['rFood', I.food], ['rArmy', I.helmet]]) {
    const el = $(id);
    el.querySelector('i').style.backgroundImage = `url(${icon})`;
    hud[id] = {
      el,
      b: el.querySelector('b'),
      rate: el.querySelector('.rate'),
      v: null,
      text: '',
      rateText: '',
      low: false,
      full: false,
    };
  }
  const sc = $('rScore');
  if (sc) {
    scoreCache.mePips = sc.querySelectorAll('.pips.me .pip');
    scoreCache.enPips = sc.querySelectorAll('.pips.en .pip');
    scoreCache.key = '';
  }
}
function updateScorePips(wins, me) {
  if (!wins || !scoreCache.mePips || !me) return;
  const en = me === 'red' ? 'blue' : 'red';
  const mw = wins[me] || 0;
  const ew = wins[en] || 0;
  const k = `${mw}_${ew}`;
  if (scoreCache.key === k) return;
  scoreCache.key = k;
  for (let i = 0; i < scoreCache.mePips.length; i++) scoreCache.mePips[i].classList.toggle('on', i < mw);
  for (let i = 0; i < scoreCache.enPips.length; i++) scoreCache.enPips[i].classList.toggle('on', i < ew);
}
function setRes(id, v, text, opts = {}) {
  const h = hud[id];
  if (!h) return;
  if (h.v !== null && v !== h.v) {
    const dir = v > h.v ? 'up' : 'down';
    h.el.classList.remove('up', 'down');
    requestAnimationFrame(() => h.el.classList.add(dir));
  }
  h.v = v;
  if (h.text !== text) {
    h.text = text;
    h.b.textContent = text;
  }
  if (h.rate) {
    const rt = opts.rate > 0 ? `+${opts.rate}` : '';
    if (h.rateText !== rt) {
      h.rateText = rt;
      h.rate.textContent = rt;
      h.rate.classList.toggle('on', opts.rate > 0);
    }
  }
  const isLow = !!opts.low;
  if (h.low !== isLow) {
    h.low = isLow;
    h.el.classList.toggle('low', isLow);
  }
  const isFull = !!opts.full;
  if (h.full !== isFull) {
    h.full = isFull;
    h.el.classList.toggle('full', isFull);
  }
}
// Yapı kartları: altta üç kategori madalyonu (Kışla / Hizmet / Savunma). Dokununca kartlar haritanın üzerinde
// kutusuz bir yelpaze olarak açılır. Karta dokun = seç (deste kapanır, madalyon kalkıp parlar; haritada basılı tutup
// yerleştir). Parlayan madalyona tekrar dokun = seçimi bırak.
const CARD = {
  11: { name: 'Atlı Kışlası', info: '7 sn · 3 yemek', r: 'e' },
  12: { name: 'Okçu Kampı', info: '5 sn · 2 yemek', r: 'r' },
  13: { name: 'Maden', info: '+1 altın / 2.5 sn', r: 'c' },
  14: { name: 'Aşçı Kampı', info: '+1 yemek / 2 sn', r: 'c' },
  15: { name: 'Gözcü', info: 'Bulutları açar', r: 'r' },
  1: { name: 'Ahşap Duvar', info: 'Engel · 150 can', r: 'c' },
  2: { name: 'Taş Duvar', info: 'Engel · 420 can', r: 'c' },
  3: { name: 'Okçu Kulesi', info: 'Menzil 4.2', r: 'r' },
  4: { name: 'Ateş Kulesi', info: 'Yakar · menzil 4.5', r: 'r' },
  5: { name: 'Çifte Kule', info: 'Çift atış · menzil 5', r: 'e' },
  6: { name: 'Mancınık', info: 'Alan hasarı · menzil 7.5', r: 'l' },
};
const CATS = [
  { id: 'army', name: 'Kışla', tiers: [11, 12] },
  { id: 'eco', name: 'Hizmet', tiers: [13, 14, 15] },
  { id: 'def', name: 'Savunma', tiers: [1, 2, 3, 4, 5, 6] },
];
let openCat = null;
// Kart görseli: art/world/cards.py'nin stüdyo portresi (manifest.cards); yoksa oyundaki sprite'a düşer.
function cardKey(tier, team) {
  if (tier >= 11) return `camp_${CAMPS.find((c) => c[0] === tier)[1]}_${team}`;
  if (tier <= 2) return `wall_${KINDS[tier - 1]}`;
  return `tower_${KINDS[tier - 1]}_${team}`;
}
function cardArt(tier, team) {
  const M = store.manifest;
  const card = M.cards?.[cardKey(tier, team)];
  if (card) return { bg: `url(${card.file})`, wall: false };
  const B = M.barriers;
  if (tier >= 11) return { bg: `url(${M.sprites[M.camps[CAMPS.find((c) => c[0] === tier)[1]][team]].file})`, wall: false };
  const kind = KINDS[tier - 1];
  if (tier <= 2) return { bg: `url(${M.sprites[B.walls[kind].post].file}), url(${M.sprites[B.walls[kind].arms.px].file})`, wall: true };
  return { bg: `url(${M.sprites[B.towers[kind][team]].file})`, wall: false };
}
function setTool(t) {
  store.tool = t;
  for (const b of boxes) b.classList.toggle('sel', +b.dataset.tier === t);
  const pal = $('palette');
  for (const c of pal.querySelectorAll('.cat')) {
    const has = CATS.find((k) => k.id === c.dataset.cat).tiers.includes(t);
    c.classList.toggle('has', has);
    c.querySelector('.pick').style.backgroundImage = has ? cardArt(t, store.myTeam).bg : '';
    c.querySelector('.pick').classList.toggle('wall', has && t <= 2);
  }
}
function openTray(id) {
  openCat = openCat === id ? null : id;
  const pal = $('palette');
  pal.classList.toggle('open', !!openCat);
  app.classList.toggle('tray', !!openCat);
  for (const c of pal.querySelectorAll('.cat')) c.classList.toggle('act', c.dataset.cat === openCat);
  for (const t of pal.querySelectorAll('.tray .hand')) t.classList.toggle('on', t.dataset.cat === openCat);
}
store.closeTray = () => {
  closeSeasonTip();
  if (openCat) openTray(openCat);
};
function buildPalette(team) {
  const pal = $('palette');
  pal.innerHTML = '';
  boxes.length = 0;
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
      const c = CARD[tier];
      const art = cardArt(tier, team);
      const el = document.createElement('button');
      el.className = `card r-${c.r}`;
      el.dataset.tier = tier;
      // yelpaze açısı için merkezden uzaklık (--mid)
      const mid = i - (total - 1) / 2;
      el.style.setProperty('--i', i);
      el.style.setProperty('--mid', mid);
      // açıklama metni yok; yapı görseli kart çerçevesinden dışarı taşar
      el.innerHTML = `
        <div class="plate"><div class="bg"></div></div>
        <div class="art${art.wall ? ' wall' : ''}"></div>
        <div class="name">${c.name}</div>
        <div class="gem"><b>${COST[tier]}</b></div>
        <div class="lim"></div>`;
      el.querySelector('.art').style.backgroundImage = art.bg;
      el._limEl = el.querySelector('.lim');
      el._poor = false;
      el._full = false;
      el._limTxt = '';

      el.addEventListener('pointerdown', () => haptic('light'));
      el.addEventListener('click', () => {
        el.blur?.();
        if (el.classList.contains('poor')) {
          haptic('heavy');
          sfx.deny();
          el.classList.remove('deny');
          void el.offsetWidth;
          el.classList.add('deny');
          return;
        }
        haptic('medium');
        sfx.click();
        setTool(store.tool === tier ? 0 : tier);
        if (store.tool) openTray(openCat);
      });
      boxes.push(el);
      hand.appendChild(el);
    });
    tray.appendChild(hand);

    const b = document.createElement('button');
    b.className = 'cat c-' + cat.id;
    b.dataset.cat = cat.id;
    const art = cardArt(cat.tiers[cat.id === 'def' ? 2 : 0], team);
    b.innerHTML = `<div class="medal"><div class="art"></div><div class="pick"></div><div class="ring"></div></div><div class="label">${cat.name}</div>`;
    b.querySelector('.art').style.backgroundImage = art.bg;
    b.addEventListener('pointerdown', () => haptic('light'));
    b.addEventListener('click', () => {
      b.blur?.();
      const hasSelected = cat.tiers.includes(store.tool);
      if (hasSelected && !openCat) {
        sfx.click();
        setTool(0);
        return;
      }
      if (openCat !== cat.id) sfx.cardOpen();
      else sfx.click();
      openTray(cat.id);
    });
    stop(b);
    dock.appendChild(b);
  }
  pal.append(tray, dock);
}

const socket = io(SERVER_URL);
const urlRoom = new URLSearchParams(location.search).get('room');

// Expo / React Native WebView yerel dokunsal titreşim köprüsü (tarayıcıda sessizce atlanır)
function haptic(style = 'light') {
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'haptic', style }));
  } catch {}
}
// Android geri tuşu (Expo WebView): önce açık ipucu/tepsiyi, sonra seçili aracı/birlikleri kapatır
window.__handleMobileBack = () => {
  if (tipOpen) {
    closeSeasonTip();
    haptic('light');
    return true;
  }
  if (openCat) {
    store.closeTray?.();
    haptic('light');
    return true;
  }
  if (store.tool) {
    setTool(0);
    haptic('light');
    return true;
  }
  const sc = window.game?.scene?.getScene?.('game');
  if (sc && sc.sel && sc.sel.size > 0) {
    sc.clearSel();
    haptic('light');
    return true;
  }
  return false;
};

store.haptic = haptic;
store.tap = () => {
  haptic('light');
  socket.emit('action', { type: 'tap' });
};
store.send = (a) => {
  if (a?.type === 'attack') {
    haptic('heavy');
    sfx.attack();
  } else if (a?.type === 'camp' || a?.type === 'build') {
    haptic('medium');
    sfx.build();
  } else if (a?.type === 'upgrade') {
    haptic('medium');
    sfx.upgrade();
  }
  socket.emit('action', a);
};

// Ekran ortasında kısa duyuru
function banner(text, color, small) {
  const b = $('banner');
  b.classList.toggle('small', !!small);
  b.textContent = text;
  b.style.setProperty('--c', color);
  b.classList.remove('on');
  void b.offsetWidth;
  b.classList.add('on');
}
store.banner = banner;
store.setDivider = (on) => $('split').classList.toggle('on', on);

// Otomatik eşleşme: ?room= varsa o odaya, yoksa bekleyen bir rakibe
socket.on('connect', () => {
  const code = store.roomCode || urlRoom;
  if (code) socket.emit('room:join', { code }, (res) => (res?.ok ? enterRoom(res) : socket.emit('quick', {}, enterRoom)));
  else socket.emit('quick', {}, enterRoom);
});

function enterRoom(res) {
  if (!res?.ok) return;
  store.myTeam = res.team;
  store.config = res.config;
  store.roomCode = res.code;
  history.replaceState(null, '', `?room=${res.code}`);
  app.style.setProperty('--me', TEAM_CSS[res.team]);
  app.style.setProperty('--en', TEAM_CSS[res.team === 'red' ? 'blue' : 'red']);
  buildPalette(res.team);
  setupHud();
  ensureSeasonEls();
}

let lastPhase = null;
const domCache = { timerCls: '', timerScale: '', building: null };
const timerEl = $('timer');
const timerFillEl = $('timerFill');
const paletteEl = $('palette');
const hudEl = $('hud');
socket.on('state', (s) => {
  store.state = s;
  store.seq++;
  store.shots.push(...s.shots);

  // Süre çubuğu yalnız süreli aşamada (yalnız değişince DOM'a yaz!)
  const timed = (s.phase === 'prep' || s.phase === 'battle') && s.phaseDur > 0;
  const tCls = timed ? s.phase : '';
  if (domCache.timerCls !== tCls) {
    domCache.timerCls = tCls;
    timerEl.className = tCls;
  }
  const tScale = timed ? (s.timeLeft / s.phaseDur).toFixed(3) : '0';
  if (domCache.timerScale !== tScale) {
    domCache.timerScale = tScale;
    timerFillEl.style.transform = `scaleX(${tScale})`;
  }
  if (s.climate) updateSeasonHud(s.climate);

  const building = s.phase === 'prep' || s.phase === 'waiting';
  if (domCache.building !== building) {
    domCache.building = building;
    paletteEl.classList.toggle('on', building);
    hudEl.classList.toggle('battle', !building);
  }
  // Yekpare Northgard üst kaynak çubuğu (+maden/aşçı gelir göstergesi + kapasite şeritleri)
  const me = store.myTeam;
  const mine = s.build?.[me] || [];
  const gold = s.points?.[me] ?? 0;
  const food = s.food?.[me] ?? 0;
  const army = building || s.phase === 'split' ? s.base[me].length : s.units.filter((u) => u[1] === (me === 'red' ? 0 : 1)).length;
  const mines = mine.filter((e) => e[2] === 13).length;
  const cooks = mine.filter((e) => e[2] === 14).length;
  setRes('rGold', gold, String(gold), { rate: mines });
  setRes('rFood', food, String(food), { low: building && food <= 4, rate: cooks });
  setRes('rArmy', army, String(army), { full: army >= 20 });
  updateScorePips(s.wins, me);
  if (!building && store.tool) setTool(0);
  if (!building) store.closeTray();
  const pts = gold;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const t = +b.dataset.tier;
    const have = t >= 11 ? mine.filter((e) => e[2] === t).length : 0;
    const full = t >= 11 && have >= 2;
    const poor = pts < COST[t] || full;
    if (b._poor !== poor) { b._poor = poor; b.classList.toggle('poor', poor); }
    if (b._full !== full) { b._full = full; b.classList.toggle('full', full); }
    if (t >= 11) {
      const limTxt = `${have}/2`;
      if (b._limTxt !== limTxt) {
        b._limTxt = limTxt;
        b._limEl.textContent = limTxt;
      }
    }
  }



  if (s.phase !== lastPhase) {
    if (s.phase === 'split' && s.attacker) {
      const mine = s.attacker === store.myTeam;
      banner(mine ? 'SALDIRIYA GEÇTİN!' : 'RAKİP SALDIRIYOR!', TEAM_CSS[s.attacker]);
    } else if (s.phase === 'prep' && (lastPhase === 'waiting' || lastPhase === null) && s.round === 1) banner('SAVAŞ BAŞLIYOR', '#f3d48a');
    lastPhase = s.phase;
    app.classList.remove('glow');
    const w = s.phase === 'result' ? s.roundWinner : s.phase === 'over' ? s.matchWinner : null;
    if (w && w !== 'draw') {
      app.style.setProperty('--glow', TEAM_CSS[w]);
      void app.offsetWidth;
      app.classList.add('glow');
    }
  }
});
