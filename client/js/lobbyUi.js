// Kule İttifakı — Sunucu (Lobi) arayüzü: ana ekranın sol sütununa açılan pencereler; kahraman görsel arkada kalır (acilis.js → sahneEsitle)
// Ekran yığını: Ana → Sunucular → (Kur | Kodla Katıl) → Salon → Yer Seçimi → [maç: yığın boş] → Sonuç → Salon
// Ekran geçişleri yalnız sunucu durumu DEĞİŞTİĞİNDE olur; aynı durumda gelen paketler ekranı yeniden kurmaz, update() çağırır.
import { Router } from './ui/router.js';
import { Intents, initIntents } from './ui/intents.js';
import { initLayout } from './ui/layout.js';
import { ayarlarPanel } from './ui/kalite.js';
import { initChat, setChatRoom, chatButton, dockChat, closeChat } from './chat.js';

const DURATIONS = [
  { key: 'short', label: '8 dk', title: 'Kısa maç · hızlı ekonomi' },
  { key: 'standard', label: '12 dk', title: 'Standart maç' },
  { key: 'long', label: '18 dk', title: 'Uzun maç · yavaş ekonomi' },
];
const FALLBACK_COLORS = ['#c0392b', '#2f6fb5', '#d4a017', '#3c8d3a', '#8e44ad', '#d35400', '#16a085', '#7f8c8d'];

let ctx = null; // { getSocket, store, showToast, haptic, onGoHome, sfx }
let root = null;
let prevState = null;
let clockOffset = 0;
let tickTimer = null;
let activityAt = 0;

// ---------------------------------------------------------------- yardımcılar
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const emit = (ev, payload = {}) => new Promise((resolve) => {
  const s = ctx.getSocket();
  if (!s?.connected) { ctx.showToast('Sunucuya bağlı değil.'); return resolve({ error: 'offline' }); }
  s.emit(ev, payload, (res) => resolve(res || {}));
});
const serverNow = () => Date.now() + clockOffset;
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const overviewSrc = (season = 'spring', mapId = 'm8') => `assets/continent${mapId === 'm8' ? '' : `_${mapId}`}/${season}_overview_s.webp`;
/** ?map=m8b: test ve yayın için harita sabitleme; boyu kimliğindedir. Havuzda yoksa sunucu yok sayar */
const sabitHarita = () => { const id = new URLSearchParams(location.search).get('map'), n = Number(/^m(\d)[a-z]*$/.exec(id || '')?.[1]); return n ? { map: id, mapSize: n, maxPlayers: n } : {}; };
const STIL_ADI = { klasik: 'Klasik', korfez: 'Körfez', sirtlar: 'Sırtlar', golluk: 'Göllük' };
/** Harita adı kimliğinden: m8 Kıta I, m8b Kıta II … */
const haritaAdi = (id) => { const h = /^m\d([a-z]?)$/.exec(id || '')?.[1]; return h === undefined ? 'Kıta' : `Kıta ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][h ? h.charCodeAt(0) - 97 : 0] || h.toUpperCase()}`; };

/**
 * Genel bakış resmindeki pişmiş camgöbeği su, oyundaki canlı denizin tonuna çekilir (su.js de karoda aynı pikselleri değiştirir):
 * çerçevenin zemini, kıyı suyu ve göller aynı denizdir. Kara, kaya ve kıyı köpüğü olduğu gibi kalır.
 */
function haritayiBoya(img, tuval) {
  const w = tuval.width = 1024, h = tuval.height = Math.round((1024 * (img.naturalHeight || img.height)) / (img.naturalWidth || img.width)), g = tuval.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  const veri = g.getImageData(0, 0, w, h), d = veri.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], m = d[i + 1], b = d[i + 2], t = Math.min(1, Math.max(0, ((b - r) / Math.max(r, m, b, 10) - 0.30) / 0.15));
    if (!t) continue;
    const k = t * t * (3 - 2 * t), y = Math.min(1.7, 0.72 + (0.2126 * r + 0.7152 * m + 0.0722 * b) / 210);      // açık kıyı suyu biraz açık kalır
    d[i] = r + (34 * y - r) * k; d[i + 1] = m + (57 * y - m) * k; d[i + 2] = b + (71 * y - b) * k;
  }
  g.putImageData(veri, 0, 0);
}

/** Salondaki harita kartı: resim inip boyanınca yumuşakça gelir. İnene dek (ve inmezse) eski harita değil "Harita yükleniyor" görünür */
function haritaKarti() {
  const img = h('img', { alt: 'Kıta haritası', decoding: 'async' }), tuval = h('canvas', { 'aria-hidden': 'true' }), ad = h('b'), bicim = h('span');
  const el = h('div', { class: 'map-frame big' }, img, tuval, h('span', { class: 'map-bekle', role: 'status', text: 'Harita yükleniyor' }), h('div', { class: 'map-cap' }, ad, bicim));
  let istenen = '', t = 0;
  const iste = () => { img.removeAttribute('src'); img.src = istenen; };
  img.addEventListener('load', async () => {
    const src = istenen;
    if (img.getAttribute('src') !== src) return;                   // geç inen eski harita
    // Resim arka planda çözülür: getImageData içinde çözülünce salon zayıf işlemcide ~0,2 sn donuyordu
    let bm = null;
    try { bm = await createImageBitmap(await (await fetch(src, { cache: 'force-cache' })).blob()); } catch { /* resmin kendisinden boyanır */ }
    if (istenen !== src) { bm?.close(); return; }
    try { haritayiBoya(bm || img, tuval); el.classList.remove('duz'); } catch { el.classList.add('duz'); }      // tuval kurulamazsa resmin kendisi
    bm?.close();
    el.classList.add('hazir');
  });
  img.addEventListener('error', () => { clearTimeout(t); t = setTimeout(() => el.isConnected && !el.classList.contains('hazir') && iste(), 2500); });
  return {
    el,
    goster(id, stil, mevsim) {
      ad.textContent = haritaAdi(id); bicim.textContent = STIL_ADI[stil] || '';
      const resim = overviewSrc(mevsim, id);
      if (resim === istenen) return;
      istenen = resim; clearTimeout(t); el.classList.remove('hazir');
      iste();
    },
    birak() { clearTimeout(t); istenen = ''; },
  };
}
const memberColor = (m, i) => m.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length];

function sealIcon(kind) {
  // Balmumu mühür: ready (yeşil ✓), wait (kırmızı kum saati), host (altın taç)
  const paths = {
    ready: '<path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    wait: '<path d="M8 5h8M8 19h8M9 5c0 4 6 5 6 7s-6 3-6 7M15 5c0 4-6 5-6 7s6 3 6 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    host: '<path d="M5 17l-1-9 4.5 3.5L12 6l3.5 5.5L20 8l-1 9z" fill="currentColor"/>',
    away: '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    scroll: '<path d="M7 3v18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8 4h10l-3 4 3 4H8z" fill="currentColor"/>',
  };
  const s = h('span', { class: `wax-seal seal-${kind}`, 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24">${paths[kind] || ''}</svg>`;
  return s;
}

// Kabartma plaket simgeleri (ayar rozetleri)
const ICONS = {
  time: '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  lords: '<circle cx="9" cy="8" r="3.2" fill="currentColor"/><circle cx="16.5" cy="9" r="2.6" fill="currentColor" opacity=".7"/><path d="M3 20c.6-4 3-6 6-6s5.4 2 6 6zM14 20c.3-2.6 1.6-4.4 3.4-4.8 2 .3 3.3 2 3.6 4.8z" fill="currentColor"/>',
  bot: '<path d="M12 3l7 3v5c0 5-3.2 8.4-7 10-3.8-1.6-7-5-7-10V6z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 11h6M12 8v6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  open: '<path d="M4 12c2.4-4 5-6 8-6s5.6 2 8 6c-2.4 4-5 6-8 6s-5.6-2-8-6z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="1.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.9"/>',
};
const icon = (k) => { const s = h('i', { class: 'pl-ico', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[k] || ''}</svg>`; return s; };

function inkBtn(label, { cls = '', hint = null, onclick, disabled = false, title = null } = {}) {
  return h('button', { type: 'button', class: `ink-btn ${cls}`, onclick, disabled, title },
    h('span', { class: 'ink-btn-lbl', text: label }),
    hint ? h('kbd', { class: 'ink-hint', 'data-hint-pointer': hint.pointer || '', 'data-hint-gamepad': hint.gamepad || '' }) : null);
}

function panel(title, { onBack = null, cls = '', actions = [] } = {}) {
  const body = h('div', { class: 'parch-body' });
  const el = h('section', { class: `parchment parch-panel ${cls}`, role: 'dialog', 'aria-label': title },
    h('header', { class: 'parch-head' },
      onBack ? h('button', { type: 'button', class: 'parch-back', title: 'Geri (Esc)', 'aria-label': 'Geri', onclick: onBack },
        h('span', { 'aria-hidden': 'true', text: '‹' })) : h('span', { class: 'parch-back-ph' }),
      h('h2', { class: 'parch-title', text: title }),
      h('div', { class: 'parch-actions' }, ...actions)),
    h('div', { class: 'ink-rule', 'aria-hidden': 'true' }),
    body,
    h('i', { class: 'parch-frame', 'aria-hidden': 'true' }));
  return { el, body };
}

function mount(el) {
  root.append(el);
  el.tabIndex = -1;                                         // klavye sıradan sütunun yerine gelen pencereden sürer
  el.focus({ preventScroll: true });
  requestAnimationFrame(() => el.classList.add('in'));
}
function unmount(el) {
  el.classList.remove('in');
  el.classList.add('out');
  setTimeout(() => el.remove(), 180);
}
function setOverlay(on) { root.classList.toggle('active', !!on); }

// ---------------------------------------------------------------- Ana ekran (yığının tabanı)
const HomeScreen = {
  type: 'home',
  create() {
    return {
      type: 'home',
      show() {
        const klavye = root.contains(document.activeElement);
        setOverlay(false);
        ctx.store.lobbyUiScreen = 'home';
        document.getElementById('app')?.classList.remove('in-lobby');
        if (klavye) setTimeout(() => { if (!root.classList.contains('active')) document.getElementById('btnQuickDrop')?.focus({ preventScroll: true }); }, 60);      // sütun geri gelince
      },
      hide() {},
      destroy() {},
    };
  },
};

// ---------------------------------------------------------------- Sunucu listesi
// Sade liste: her satır kendi KATIL mührünü taşır; arama, filtre ve ayrıntı paneli yok.
const BrowserScreen = {
  type: 'browser',
  create() {
    let list = [];
    const { el, body } = panel('SUNUCULAR', {
      cls: 'browser-panel mid',
      onBack: () => Router.pop(),
      actions: [h('button', { type: 'button', class: 'code-link', onclick: () => Router.push(JoinCodeScreen) }, 'Kodla katıl')],
    });
    const listEl = h('div', { class: 'srv-list', role: 'list', 'aria-label': 'Sunucu listesi' });
    const foot = h('div', { class: 'srv-foot' },
      inkBtn('SUNUCU KUR', { cls: 'primary', onclick: () => Router.push(CreateScreen) }),
      inkBtn('HIZLI SEFER', { cls: 'war', onclick: quickPlay }));
    body.append(listEl, foot);

    const joinSel = async (id) => {
      const res = await emit('lobby:join', { lobbyId: id });
      if (res.error) return ctx.showToast(res.error);
      ctx.haptic('medium');
      enterLobby(res.lobby);
    };

    function render() {
      const rows = list.filter((l) => l.players < l.maxPlayers && l.state === 'lobby');
      listEl.replaceChildren();
      if (!rows.length) {
        listEl.append(h('div', { class: 'srv-empty' }, sealIcon('scroll'), h('p', { text: 'Açık sunucu yok' })));
        return;
      }
      for (const l of rows) {
        const pips = h('span', { class: 'srv-pips', title: `${l.mapSize || l.maxPlayers} kişilik harita · ${l.players}/${l.maxPlayers} lord` },
          ...Array.from({ length: l.maxPlayers }, (_, i) => h('i', { class: i < l.players ? 'on' : '' })));
        listEl.append(h('div', { role: 'listitem', class: `srv-row${l.system ? ' system' : ''}`, ondblclick: () => joinSel(l.id) },
          h('span', { class: 'srv-r-main' },
            h('b', { class: 'srv-r-name', text: l.name }),
            h('span', { class: 'srv-r-host', text: l.system ? 'Hızlı Sefer' : l.host })),
          h('span', { class: 'srv-r-dur' }, icon('time'), (l.durationLabel.split(' · ')[1] || l.durationLabel)),
          pips,
          inkBtn('KATIL', { cls: 'war small-btn', onclick: () => joinSel(l.id) })));
      }
    }

    const onList = (l) => { list = Array.isArray(l) ? l : []; render(); };
    let sub = null;
    return {
      type: 'browser',
      el,
      show() {
        setOverlay(true);
        ctx.store.lobbyUiScreen = 'browser';
        if (!el.isConnected) mount(el);
        el.hidden = false;
        if (!sub) {
          const s = ctx.getSocket();
          s?.on('lobby:list', onList);
          sub = s;
          emit('lobby:subscribeList').then((res) => { if (res.list) onList(res.list); });
        }
        render();
      },
      hide() { el.hidden = true; },
      destroy() {
        sub?.off('lobby:list', onList);
        sub?.emit('lobby:unsubscribeList', {});
        sub = null;
        unmount(el);
      },
    };
  },
};

// ---------------------------------------------------------------- Sunucu kur
/**
 * Ayarlar: form satırları yerine kabartma plaketler. Sahip için tıklanınca değer döner
 * (süre 8→12→18 dk, otomatik doldurma açık/kapalı, açık/davetli); oyuncu sayısında küçük −/+ vardır.
 */
function rulePlaques(initial, { editable = true, onChange } = {}) {
  const s = { ...initial };
  // Oda tipi = harita: 2 / 3 / 6 / 8 kişilik (her birinin kendi oranlı haritası var)
  const MAP_SIZES = [2, 3, 6, 8];
  if (!MAP_SIZES.includes(s.mapSize)) s.mapSize = MAP_SIZES.find((n) => n >= (s.maxPlayers || 8)) || 8;
  const wrap = h('div', { class: `plaques${editable ? '' : ' readonly'}` });
  const fire = () => { onChange?.({ ...s }); paint(); };
  const plaque = (ico, cls, onclick, title) => {
    const val = h('b', { class: 'pl-val' });
    const el = h(editable && onclick ? 'button' : 'div', { type: editable && onclick ? 'button' : null, class: `plaque ${cls}`, title, onclick: editable ? onclick : null }, icon(ico), val);
    return { el, val };
  };
  const dur = plaque('time', 'pl-dur', () => { const i = DURATIONS.findIndex((d) => d.key === s.duration); s.duration = DURATIONS[(i + 1) % DURATIONS.length].key; fire(); }, 'Maç süresi');
  const lords = plaque('lords', 'pl-lords', null, 'Oda tipi: kaç kişilik harita');
  if (editable) {
    const step = (d) => h('button', { type: 'button', class: 'pl-step', 'aria-label': d < 0 ? 'Daha küçük harita' : 'Daha büyük harita', onclick: (e) => {
      e.stopPropagation();
      const i = Math.max(0, Math.min(MAP_SIZES.length - 1, MAP_SIZES.indexOf(s.mapSize) + d));
      s.mapSize = MAP_SIZES[i]; s.maxPlayers = s.mapSize; fire();
    } }, d < 0 ? '−' : '+');
    lords.el.prepend(step(-1)); lords.el.append(step(1));
  }
  const bots = plaque('bot', 'pl-bot', () => { s.botFill = !s.botFill; fire(); }, 'Boş kıyılar otomatik doldurulur');
  const vis = plaque('open', 'pl-vis', () => { s.visibility = s.visibility === 'private' ? 'public' : 'private'; fire(); }, 'Görünürlük');
  function paint() {
    const d = DURATIONS.find((x) => x.key === s.duration) || DURATIONS[1];
    dur.val.textContent = d.label; dur.el.title = d.title;
    lords.val.textContent = `${s.mapSize} kişilik`;
    bots.val.textContent = s.botFill ? 'Dolu' : 'Boş kıyı';
    bots.el.classList.toggle('off', !s.botFill);
    vis.val.textContent = s.visibility === 'private' ? 'Davetli' : 'Açık';
    vis.el.querySelector('.pl-ico').innerHTML = `<svg viewBox="0 0 24 24">${ICONS[s.visibility === 'private' ? 'lock' : 'open']}</svg>`;
  }
  // Doldurma ayarı arayüzde gösterilmez (boş kıyılar her zaman otomatik dolar)
  wrap.append(dur.el, lords.el, vis.el);
  paint();
  return wrap;
}

const CreateScreen = {
  type: 'create',
  create() {
    const nick = ctx.store.profile?.nickname || 'Lord';
    const s = { name: `${nick}'un Sunucusu`.slice(0, 24), duration: 'standard', mapSize: 8, maxPlayers: 8, botFill: true, visibility: 'public', ...sabitHarita() };
    const { el, body } = panel('SUNUCU KUR', { cls: 'create-panel narrow', onBack: () => Router.pop() });
    const name = h('input', { class: 'ink-input title-input', maxlength: '24', value: s.name, 'aria-label': 'Sunucu adı', oninput: (e) => { s.name = e.target.value; } });
    const submit = inkBtn('KUR', { cls: 'war wide', hint: { pointer: 'Enter', gamepad: 'Ⓐ' }, onclick: async () => {
      submit.disabled = true;
      const res = await emit('lobby:create', s);
      submit.disabled = false;
      if (res.error) return ctx.showToast(res.error);
      ctx.haptic('medium');
      enterLobby(res.lobby);
    } });
    body.append(name, rulePlaques(s, { onChange: (n) => Object.assign(s, n) }), submit);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') submit.click(); });
    return {
      type: 'create', el,
      show() { setOverlay(true); if (!el.isConnected) mount(el); el.hidden = false; setTimeout(() => name.focus({ preventScroll: true }), 60); },
      hide() { el.hidden = true; },
      destroy() { unmount(el); },
    };
  },
};

const JoinCodeScreen = {
  type: 'code',
  create(props = {}) {
    const { el, body } = panel('KODLA KATIL', { cls: 'code-panel narrow', onBack: () => Router.pop() });
    const input = h('input', { class: 'ink-input code', maxlength: '5', placeholder: 'ABCDE', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Davet kodu', value: props.code || '',
      oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); } });
    const go = inkBtn('KATIL', { cls: 'war wide', onclick: async () => {
      const code = input.value.trim();
      if (code.length < 4) return ctx.showToast('Davet kodu 5 karakter.');
      const res = await emit('lobby:join', { inviteCode: code });
      if (res.error) return ctx.showToast(res.error);
      enterLobby(res.lobby);
    } });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    body.append(input, go);
    return {
      type: 'code', el,
      show() { setOverlay(true); if (!el.isConnected) mount(el); el.hidden = false; setTimeout(() => input.focus({ preventScroll: true }), 60); if (props.autoJoin && input.value) go.click(); },
      hide() { el.hidden = true; },
      destroy() { unmount(el); },
    };
  },
};

// ---------------------------------------------------------------- Salon (bekleme odası)
const LobbyScreen = {
  type: 'lobby',
  create(snap) {
    let cur = snap;
    const { el, body } = panel('', { cls: 'lobby-panel', onBack: () => confirmLeave() });
    const titleEl = el.querySelector('.parch-title');
    const codeBtn = h('button', { type: 'button', class: 'invite-chip', title: 'Davet bağlantısını kopyala', onclick: copyInvite });
    el.querySelector('.parch-actions').append(codeBtn);
    const banner = h('div', { class: 'lobby-banner', role: 'status', 'aria-live': 'polite' });
    const kart = haritaKarti();
    const settingsBox = h('div', { class: 'lobby-settings' });
    const chatSlot = h('div', { class: 'lobby-chat' });      // sohbet açılınca haritanın tam yerini alır
    const left = h('div', { class: 'lobby-left' }, h('div', { class: 'lobby-map' }, kart.el, chatSlot), settingsBox, banner);
    const roster = h('ol', { class: 'roster', 'aria-label': 'Oyuncular' });
    const readyBtn = inkBtn('HAZIRIM', { cls: 'ready-btn wide', hint: { pointer: 'F', gamepad: 'Ⓧ' }, onclick: () => toggleReady() });
    const leaveBtn = inkBtn('Ayrıl', { cls: 'ghost', onclick: () => confirmLeave() });
    const right = h('div', { class: 'lobby-right' },
      h('div', { class: 'roster-head' }, h('span', { class: 'roster-cnt' })),
      roster);
    body.append(h('div', { class: 'lobby-split' }, left, right), h('footer', { class: 'lobby-foot' }, leaveBtn, chatButton(), readyBtn));

    let settingsSig = '';
    const me = () => cur.members.find((m) => m.isYou);

    function toggleReady() {
      const m = me();
      if (!m || (cur.state !== 'lobby' && cur.state !== 'countdown')) return;
      ctx.haptic(m.ready ? 'light' : 'medium');
      emit('lobby:ready', { ready: !m.ready }).then((r) => { if (r.error) ctx.showToast(r.error); else if (!m.ready) ctx.sfx?.build?.(); });
    }
    function copyInvite() {
      const url = `${location.origin}${location.pathname}?invite=${cur.inviteCode}`;
      const done = () => ctx.showToast(`Davet kopyalandı: ${cur.inviteCode}`);
      if (navigator.share && document.documentElement.dataset.layout === 'phone') {
        navigator.share({ title: 'Vowguard', text: `${cur.name} sunucusuna katıl! Kod: ${cur.inviteCode}`, url }).catch(() => {});
      } else navigator.clipboard?.writeText(url).then(done, done);
    }

    function render() {
      titleEl.textContent = cur.name;
      codeBtn.replaceChildren(h('small', { text: 'DAVET' }), h('b', { text: cur.inviteCode }));
      kart.goster(cur.mapId, cur.stil, cur.season);
      el.querySelector('.roster-cnt').textContent = `${cur.members.length}/${cur.maxPlayers}`;

      roster.replaceChildren();
      cur.members.forEach((m, i) => {
        const st = m.inResults ? 'Sonuçlarda' : !m.connected ? 'Bağlantı koptu' : m.ready ? 'Hazır' : 'Bekliyor';
        const li = h('li', { class: `roster-row${m.ready ? ' ready' : ''}${m.isYou ? ' you' : ''}${!m.connected ? ' away' : ''}`, title: st },
          h('span', { class: 'kingdom-dot', style: `--kc:${memberColor(m, i)}` }),
          h('span', { class: 'r-name' }, h('b', { text: m.nickname }), m.isHost ? h('span', { class: 'crown', title: 'Sunucu sahibi' }, sealIcon('host')) : null),
          sealIcon(!m.connected ? 'away' : m.ready ? 'ready' : 'wait'),
          cur.youAreHost && !m.isYou && cur.state === 'lobby' && !cur.system
            ? h('button', { type: 'button', class: 'kick-btn', title: `${m.nickname} adlı oyuncuyu at`, onclick: () => confirmKick(m) }, 'At')
            : h('span', { class: 'kick-ph' }));
        roster.append(li);
      });
      const free = cur.maxPlayers - cur.members.length;
      if (free > 0) {
        // Boş kıyılar tek satırda: kalabalık liste yerine boş mühür dizisi
        roster.append(h('li', { class: 'roster-row empty' },
          h('span', { class: 'empty-seals' }, ...Array.from({ length: free }, () => h('i', { class: 'kingdom-dot' }))),
          h('span', { class: 'r-name', text: '' })));
      }

      const sig = JSON.stringify([cur.settings, cur.youAreHost]);
      if (sig !== settingsSig) {
        settingsSig = sig;
        let t = null;
        settingsBox.replaceChildren(rulePlaques(cur.settings, {
          editable: cur.youAreHost && !cur.system,
          onChange: (n) => { clearTimeout(t); t = setTimeout(() => emit('lobby:updateSettings', n).then((r) => r.error && ctx.showToast(r.error)), 250); },
        }));
      }

      const m = me();
      readyBtn.classList.toggle('is-ready', !!m?.ready);
      readyBtn.querySelector('.ink-btn-lbl').textContent = m?.ready ? 'HAZIR ✓' : 'HAZIRIM';
      readyBtn.disabled = !(cur.state === 'lobby' || cur.state === 'countdown');

      // Durum bandı
      const notReady = cur.members.filter((x) => !x.ready).length;
      banner.className = `lobby-banner st-${cur.state}${cur.afkWarning ? ' warn' : ''}`;
      banner.replaceChildren();
      if (cur.state === 'countdown') {
        banner.append(h('b', { text: 'Sefer ' }), h('span', { class: 'cd', 'data-ends': String(cur.endsAt) }));
      } else if (notReady === 0 && cur.botsAt) {
        // Herkes hazır ama oda dolmadı: diğer oyuncular beklenir (geri sayım bitince boş kıyılar dolar)
        banner.append(h('span', { text: 'Oyuncular bekleniyor ' }), h('span', { class: 'cd', 'data-ends': String(cur.botsAt) }));
      } else if (cur.afkWarning) {
        banner.append(h('b', { text: cur.youAreHost ? 'Herkes seni bekliyor!' : 'Sahip bekleniyor…' }));
      } else if (notReady === 0) {
        banner.append(h('span', { text: cur.members.length < 2 && !cur.settings.botFill ? 'En az 2 lord gerekli' : 'Herkes hazır' }));
      } else {
        banner.append(h('span', { text: `${notReady} lord bekleniyor` }));
      }
    }

    function confirmKick(m) {
      confirmDialog(`${m.nickname} sunucudan atılsın mı?`, 'Atılan oyuncu bu sunucuya tekrar giremez.', 'At', () => {
        emit('lobby:kick', { memberId: m.id }).then((r) => r.error && ctx.showToast(r.error));
      });
    }

    const offReady = Intents.on('ready', () => { if (Router.top()?.type === 'lobby') toggleReady(); });
    return {
      type: 'lobby', el,
      update(next) { cur = next; render(); },
      confirmBack: () => confirmLeave(),
      show() { setOverlay(true); ctx.store.lobbyUiScreen = 'lobby'; document.getElementById('app')?.classList.add('in-lobby'); if (!el.isConnected) mount(el); el.hidden = false; dockChat(chatSlot, el); render(); },
      hide() { el.hidden = true; },
      destroy() { offReady(); kart.birak(); dockChat(null); unmount(el); },
    };
  },
};

// ---------------------------------------------------------------- Yer seçimi (harita üstü bant)
const DeployScreen = {
  type: 'deploy',
  create(snap) {
    let cur = snap;
    const cd = h('span', { class: 'cd big' });
    const chips = h('div', { class: 'deploy-chips' });
    const lockBtn = inkBtn('KIYIYI KİLİTLE', { cls: 'war', hint: { pointer: 'F', gamepad: 'Ⓧ' }, onclick: () => lock() });
    const hint = h('span', { class: 'deploy-hint' });
    const el = h('section', { class: 'parchment deploy-bar', role: 'status', 'aria-live': 'polite' },
      h('div', { class: 'deploy-top' }, h('b', { class: 'deploy-title', text: 'Kıyını seç' }), cd),
      hint, chips, lockBtn);
    const me = () => cur.members.find((m) => m.isYou);
    function lock() {
      const m = me();
      if (!m || m.locked) return;
      if (m.slotIndex === null) return ctx.showToast('Önce haritada boş bir kıyıya dokun.');
      emit('lobby:lockSlot').then((r) => { if (r.error) ctx.showToast(r.error); else { ctx.haptic('medium'); ctx.sfx?.build?.(); } });
    }
    function render() {
      cd.dataset.ends = String(cur.endsAt);
      const m = me();
      hint.textContent = !m ? '' : m.locked ? 'Kilitlendi' : m.slotIndex === null ? 'Haritada boş bir kıyıya dokun' : 'Değiştir ya da kilitle';
      lockBtn.disabled = !m || m.locked || m.slotIndex === null;
      lockBtn.classList.toggle('is-ready', !!m?.locked);
      chips.replaceChildren(...cur.members.map((x, i) => h('span', { class: `d-chip${x.locked ? ' locked' : x.slotIndex !== null ? ' picked' : ''}`, style: `--kc:${memberColor(x, i)}` },
        h('i', { class: 'kingdom-dot' }), h('span', { text: x.nickname }), sealIcon(x.locked ? 'ready' : 'wait'))));
      // Harita: başkalarının ayırdığı kıyılar renkli görünür
      ctx.store.deployPicks = (cur.slotPicks || []).map((mid) => {
        if (!mid) return null;
        const idx = cur.members.findIndex((x) => x.id === mid);
        const mm = cur.members[idx];
        if (!mm) return null;
        return { color: memberColor(mm, idx), mine: !!mm.isYou, locked: !!mm.locked, nick: mm.nickname };
      });
    }
    const offReady = Intents.on('ready', () => { if (Router.top()?.type === 'deploy') lock(); });
    return {
      type: 'deploy', el,
      update(next) { cur = next; render(); },
      confirmBack: () => confirmLeave(),
      show() { setOverlay(false); ctx.store.lobbyUiScreen = 'deploy'; const app = document.getElementById('app'); app?.classList.remove('in-lobby'); app?.classList.add('in-deploy'); if (!el.isConnected) mount(el); el.hidden = false; render(); },
      hide() { el.hidden = true; },
      destroy() { offReady(); ctx.store.deployPicks = null; document.getElementById('app')?.classList.remove('in-deploy'); unmount(el); },
    };
  },
};

// ---------------------------------------------------------------- Onay kutusu + oyun içi menü
function confirmDialog(title, text, okLabel, onOk, { danger = true } = {}) {
  const wrap = h('div', { class: 'confirm-wrap', role: 'alertdialog', 'aria-label': title });
  const close = () => { wrap.classList.remove('in'); setTimeout(() => wrap.remove(), 160); off(); };
  const ok = inkBtn(okLabel, { cls: danger ? 'danger' : 'war', onclick: () => { close(); onOk(); } });
  const cancel = inkBtn('Vazgeç', { cls: 'ghost', onclick: close });
  wrap.append(h('div', { class: 'parchment confirm-card' }, h('h3', { text: title }), text ? h('p', { text }) : null, h('div', { class: 'confirm-row' }, cancel, ok)));
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  document.body.append(wrap);
  requestAnimationFrame(() => { wrap.classList.add('in'); cancel.focus({ preventScroll: true }); });
  const off = Intents.on('back', () => close());
  wrap._closing = true;
  return close;
}
let confirmOpen = false;
function confirmLeave() {
  if (confirmOpen) return;
  const st = ctx.store.lobby?.state;
  const inBattle = st === 'running';
  confirmOpen = true;
  const close = confirmDialog(
    inBattle ? 'Seferden ayrılmak istiyor musun?' : 'Sunucudan ayrılmak istiyor musun?',
    inBattle ? 'Krallığın yok olmaz; sen yokken ordunu yapay zekâ yönetir. Bu maça geri dönemezsin.' : (st === 'deploy' ? 'Yer seçimi sürüyor; ayrılırsan bu seferde yer alamazsın.' : null),
    'Ayrıl', () => leaveLobby());
  setTimeout(() => { confirmOpen = false; }, 200);
  return close;
}

let gameMenuEl = null;
function toggleGameMenu() {
  if (gameMenuEl) { gameMenuEl.remove(); gameMenuEl = null; return; }
  const inLobby = !!ctx.store.lobby;
  const close = () => { gameMenuEl?.remove(); gameMenuEl = null; };
  gameMenuEl = h('div', { class: 'confirm-wrap in', role: 'dialog', 'aria-label': 'Oyun menüsü' },
    h('div', { class: 'parchment confirm-card game-menu' },
      h('h3', { text: 'SEFER MENÜSÜ' }),
      inkBtn('Devam Et', { cls: 'war wide', onclick: close }),
      ayarlarPanel(),
      inLobby ? inkBtn('Seferden Ayrıl', { cls: 'danger wide', onclick: () => { close(); confirmLeave(); } }) : null));
  gameMenuEl.addEventListener('click', (e) => { if (e.target === gameMenuEl) close(); });
  document.body.append(gameMenuEl);
}

// ---------------------------------------------------------------- akış
async function quickPlay() {
  ctx.haptic('medium');
  const res = await emit('lobby:quickPlay', sabitHarita());
  if (res.error) return ctx.showToast(res.error);
  enterLobby(res.lobby);
}

function enterLobby(snap) {
  if (!snap) return;
  prevState = null;
  onLobbyState(snap);
}

async function leaveLobby() {
  await emit('lobby:leave');
  setChatRoom('');
  ctx.store.lobby = null;
  ctx.store.deployPicks = null;
  prevState = null;
  Router.reset(HomeScreen);
  ctx.onGoHome();
}

/** Tek giriş noktası: sunucudan gelen her oda görüntüsü buradan geçer. */
function onLobbyState(snap) {
  if (!snap || !snap.id) return;
  if (ctx.store.lobby && ctx.store.lobby.id !== snap.id) prevState = null;
  clockOffset = (snap.serverNow || Date.now()) - Date.now();
  ctx.store.lobby = snap;
  setChatRoom(snap.id);
  const next = snap.state;
  if (next === 'ended' && prevState !== 'ended') closeChat();      // sonuç tomarı örtülmesin; yarım yazı durur
  if (next !== prevState) {
    if (next === 'lobby' || next === 'countdown') {
      // lobby ↔ countdown aynı ekranda kalır
      if (Router.top()?.type !== 'lobby') {
        Router.reset(HomeScreen);
        Router.push(LobbyScreen, snap);
      }
      if (prevState === 'ended') document.getElementById('endModal')?.classList.add('hidden');
      if (next === 'countdown') { ctx.haptic('heavy'); ctx.sfx?.horn?.(); }
    } else if (next === 'deploy') {
      Router.reset(HomeScreen);
      Router.push(DeployScreen, snap);
      ctx.haptic('heavy');
    } else if (next === 'running') {
      Router.clear(); // maç içinde yığın boş; geri tuşu oyun içi menüyü açar
      setOverlay(false);
      document.getElementById('app')?.classList.remove('in-lobby');
    } else if (next === 'ended') {
      // Sonuç ekranı continent:ended ile açılır (main.js showEndModal). Maç bittikten sonra yeniden
      // bağlanan oyuncu sonucu kaçırmıştır: boş ekranda kalmasın, doğrudan salona dönsün.
      if (prevState === null) {
        emit('lobby:returnToLobby').then((r) => { if (r.error) ctx.showToast(r.error); });
      }
    }
  }
  Router.top()?.update?.(snap);
  prevState = next;
  syncEndModalButtons();
}

function syncEndModalButtons() {
  const btn = document.getElementById('btnPlayAgain');
  const lbl = btn?.querySelector('.cta-war-txt');
  const inLobby = !!ctx.store.lobby;
  if (lbl) lbl.textContent = inLobby ? 'SALONA DÖN' : 'SUNUCULARA DÖN';
  document.getElementById('btnEndHome')?.classList.toggle('hidden', !inLobby);
}

function tick() {
  for (const el of document.querySelectorAll('[data-ends]')) {
    const ends = Number(el.dataset.ends) || 0;
    if (!ends) { el.textContent = ''; continue; }
    const left = ends - serverNow();
    el.textContent = fmt(left);
    el.classList.toggle('urgent', left <= 5000);
  }
  // Sahip etkinliği (AFK takibi): son 10 sn'de etkileşim olduysa bildir
  const l = ctx.store.lobby;
  if (l?.youAreHost && l.state === 'lobby' && activityAt && Date.now() - activityAt < 1000) {
    activityAt = 0;
    ctx.getSocket()?.emit('lobby:activity');
  }
}

// ---------------------------------------------------------------- dışa açık API
export const LobbyUi = {
  init(options) {
    ctx = options;
    root = document.getElementById('serverUi');
    initIntents();
    initLayout();
    Router.reset(HomeScreen);
    tickTimer = setInterval(tick, 250);
    let lastAct = 0;
    const markAct = () => { const n = Date.now(); if (n - lastAct > 10_000) { lastAct = n; activityAt = n; } };
    addEventListener('pointerdown', markAct, { passive: true, capture: true });
    addEventListener('keydown', markAct, { capture: true });

    initChat(ctx);
    const s = ctx.getSocket();
    s.on('lobby:state', onLobbyState);
    s.on('lobby:toast', (t) => t?.text && ctx.showToast(t.text, { dur: 3200 }));
    s.on('lobby:kicked', (ev) => {
      setChatRoom('');
      ctx.store.lobby = null;
      prevState = null;
      Router.reset(HomeScreen);
      Router.push(BrowserScreen);
      ctx.showToast(`"${ev?.lobbyName || 'Sunucu'}" sahibi seni sunucudan çıkardı.`, { dur: 3600 });
      ctx.onGoHome();
    });

    Intents.on('back', () => {
      if (gameMenuEl) { toggleGameMenu(); return; }
      if (document.querySelector('.confirm-wrap')) return; // açık onay kutusu kendi kapanır
      const mode = ctx.store.mode;
      if (Router.size === 0 || mode === 'playing' || mode === 'ended') {
        // Maç içi: uygulamayı ASLA kapatma; oyun içi menü (seçim/araç iptali main.js'te önce işlenir)
        if (mode === 'playing' && !ctx.consumeGameEscape?.()) toggleGameMenu();
        return;
      }
      const top = Router.top();
      if (top?.confirmBack) return top.confirmBack();
      if (Router.size > 1) Router.pop();
      // Ana ekranda (tek ekran) geri: web'de hiçbir şey yapma; masaüstü/mobil kabuk (Aşama 7) çıkış onayı ekleyecek
    });
  },
  openBrowser() {
    if (ctx.store.lobby) return onLobbyState(ctx.store.lobby);
    if (Router.top()?.type !== 'browser') Router.push(BrowserScreen);
  },
  quickPlay,
  joinByCode(code = '') {
    if (ctx.store.lobby) return onLobbyState(ctx.store.lobby);
    const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    Router.reset(HomeScreen);
    Router.push(JoinCodeScreen, { code: c, autoJoin: c.length >= 4 });
  },
  /** Her (yeniden) bağlanmada çağrılır: sunucu odayı hâlâ tanıyorsa geri dön; tanımıyorsa (sunucu yeniden başladı / oda kapandı) ana ekrana in */
  onAuth(res) {
    if (res?.lobby) return enterLobby(res.lobby);
    if (ctx.store.lobby && !res?.reconnected) {
      setChatRoom('');
      ctx.store.lobby = null;
      ctx.store.deployPicks = null;
      prevState = null;
      Router.reset(HomeScreen);
      document.getElementById('endModal')?.classList.add('hidden');
      ctx.showToast('Sunucu bağlantısı yenilendi; oda artık yok.', { dur: 3200 });
    }
  },
  returnToLobby() {
    return emit('lobby:returnToLobby').then((r) => { if (r.error) ctx.showToast(r.error); return r; });
  },
  leave: leaveLobby,
  pickSlot(slotIndex) {
    const l = ctx.store.lobby;
    if (l?.state !== 'deploy') return false;
    const me = l.members.find((m) => m.isYou);
    if (me?.locked) { ctx.showToast('Kıyın kilitli.'); return true; }
    emit('lobby:pickSlot', { slotIndex }).then((r) => { if (r.error) { ctx.sfx?.deny?.(); ctx.showToast(r.error); } else ctx.haptic('medium'); });
    return true;
  },
  toggleGameMenu,
  get inLobby() { return !!ctx?.store?.lobby; },
};
