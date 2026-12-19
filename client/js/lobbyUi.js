// Kule İttifakı — Sunucu (Lobi) arayüzü: parşömen temalı, masaüstü (Steam tarzı iki sütun) + mobil (alt panel)
// Ekran yığını: Ana → Sunucular → (Kur | Kodla Katıl) → Salon → Yer Seçimi → [maç: yığın boş] → Sonuç → Salon
// Ekran geçişleri yalnız sunucu durumu DEĞİŞTİĞİNDE olur; aynı durumda gelen paketler ekranı yeniden kurmaz, update() çağırır.
import { Router } from './ui/router.js';
import { Intents, initIntents } from './ui/intents.js';
import { initLayout } from './ui/layout.js';

const DURATIONS = [
  { key: 'short', label: 'Kısa', sub: '8 dk · hızlı ekonomi' },
  { key: 'standard', label: 'Standart', sub: '12 dk' },
  { key: 'long', label: 'Uzun', sub: '18 dk · yavaş ekonomi' },
];
const DEPLOY_SECS = [30, 45, 60];
const FALLBACK_COLORS = ['#c0392b', '#2f6fb5', '#d4a017', '#3c8d3a', '#8e44ad', '#d35400', '#16a085', '#7f8c8d'];
const STATE_LABEL = { lobby: 'Bekliyor', countdown: 'Başlıyor', deploy: 'Yer seçimi', running: 'Savaşta', ended: 'Bitti' };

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
const overviewSrc = (season = 'spring') => `assets/continent/${season}_overview_s.webp`;
const memberColor = (m, i) => m.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length];

function sealIcon(kind) {
  // Balmumu mühür: ready (yeşil ✓), wait (kırmızı kum saati), host (altın taç)
  const paths = {
    ready: '<path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    wait: '<path d="M8 5h8M8 19h8M9 5c0 4 6 5 6 7s-6 3-6 7M15 5c0 4-6 5-6 7s6 3 6 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    host: '<path d="M5 17l-1-9 4.5 3.5L12 6l3.5 5.5L20 8l-1 9z" fill="currentColor"/>',
    away: '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    scroll: '<path d="M7 6h9a2 2 0 0 1 0 4H8M8 10v8h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  };
  const s = h('span', { class: `wax-seal seal-${kind}`, 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 24 24">${paths[kind] || ''}</svg>`;
  return s;
}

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
    body);
  return { el, body };
}

function mount(el) {
  root.append(el);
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
        setOverlay(false);
        ctx.store.lobbyUiScreen = 'home';
        document.getElementById('app')?.classList.remove('in-lobby');
      },
      hide() {},
      destroy() {},
    };
  },
};

// ---------------------------------------------------------------- Sunucu listesi
const BrowserScreen = {
  type: 'browser',
  create() {
    let list = [];
    let selectedId = null;
    let onlyOpen = true;
    let query = '';
    const { el, body } = panel('SUNUCULAR', {
      cls: 'browser-panel',
      onBack: () => Router.pop(),
      actions: [
        inkBtn('Sunucu Kur', { cls: 'primary', onclick: () => Router.push(CreateScreen) }),
        inkBtn('Kodla Katıl', { onclick: () => Router.push(JoinCodeScreen) }),
      ],
    });
    const search = h('input', { type: 'search', class: 'ink-input', placeholder: 'Sunucu ara…', maxlength: '24', 'aria-label': 'Sunucu ara', oninput: (e) => { query = e.target.value.toLowerCase(); render(); } });
    const openToggle = h('label', { class: 'ink-check' },
      h('input', { type: 'checkbox', checked: true, onchange: (e) => { onlyOpen = e.target.checked; render(); } }),
      h('span', { text: 'Yalnız boş yeri olanlar' }));
    const listEl = h('div', { class: 'srv-list', role: 'listbox', 'aria-label': 'Sunucu listesi' });
    const detailEl = h('aside', { class: 'srv-detail' });
    const quickBar = h('div', { class: 'srv-quick' },
      h('span', { class: 'srv-quick-txt', text: 'Beklemek istemiyor musun?' }),
      inkBtn('Hızlı Sefer', { cls: 'war', onclick: quickPlay }));
    body.append(h('div', { class: 'srv-filters' }, search, openToggle),
      h('div', { class: 'srv-split' }, h('div', { class: 'srv-col' }, listEl, quickBar), detailEl));

    const joinSel = async (id) => {
      const res = await emit('lobby:join', { lobbyId: id });
      if (res.error) return ctx.showToast(res.error);
      ctx.haptic('medium');
      enterLobby(res.lobby);
    };

    function renderDetail() {
      detailEl.replaceChildren();
      const l = list.find((x) => x.id === selectedId);
      detailEl.classList.toggle('open', !!l);
      if (!l) {
        detailEl.append(h('div', { class: 'srv-empty-detail' },
          sealIcon('scroll'),
          h('p', { text: 'Ayrıntısını görmek için listeden bir sunucu seç.' })));
        return;
      }
      const full = l.players >= l.maxPlayers;
      detailEl.append(
        h('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Kapat', onclick: () => { selectedId = null; renderDetail(); renderList(); } }, '×'),
        h('div', { class: 'map-frame' },
          h('img', { src: overviewSrc(l.season), alt: 'Kıta haritası', loading: 'lazy', decoding: 'async' }),
          h('span', { class: 'map-season', text: 'Kıta · İlkbahar' })),
        h('h3', { class: 'srv-d-name', text: l.name }),
        h('dl', { class: 'srv-d-meta' },
          h('dt', { text: 'Sahip' }), h('dd', { text: l.host }),
          h('dt', { text: 'Oyuncu' }), h('dd', { text: `${l.players}/${l.maxPlayers}` }),
          h('dt', { text: 'Süre' }), h('dd', { text: l.durationLabel }),
          h('dt', { text: 'Botlar' }), h('dd', { text: l.botFill ? 'Boş yerleri doldurur' : 'Kapalı' }),
          h('dt', { text: 'Durum' }), h('dd', { text: STATE_LABEL[l.state] || l.state })),
        inkBtn(full ? 'Sunucu Dolu' : 'KATIL', { cls: 'war wide', disabled: full || l.state !== 'lobby', hint: { pointer: 'Enter', gamepad: 'Ⓐ' }, onclick: () => joinSel(l.id) }));
    }

    function renderList() {
      const rows = list.filter((l) => (!onlyOpen || l.players < l.maxPlayers) && (!query || l.name.toLowerCase().includes(query) || l.host.toLowerCase().includes(query)));
      listEl.replaceChildren();
      if (!rows.length) {
        listEl.append(h('div', { class: 'srv-empty' },
          h('p', { text: list.length ? 'Filtreye uyan sunucu yok.' : 'Şu an açık sunucu yok.' }),
          h('p', { class: 'muted', text: 'İlk sunucuyu sen kur ya da Hızlı Sefer ile botlara karşı hemen başla.' })));
        return;
      }
      for (const l of rows) {
        const row = h('button', {
          type: 'button', role: 'option', class: `srv-row${l.id === selectedId ? ' sel' : ''}${l.system ? ' system' : ''}`,
          'aria-selected': l.id === selectedId ? 'true' : 'false',
          onclick: () => { selectedId = l.id; ctx.haptic('light'); renderList(); renderDetail(); },
          ondblclick: () => joinSel(l.id),
        },
        h('span', { class: 'srv-r-main' },
          h('b', { class: 'srv-r-name', text: l.name }),
          h('span', { class: 'srv-r-host', text: l.system ? 'Hızlı Sefer · botlu' : `Sahip: ${l.host}` })),
        h('span', { class: 'srv-r-dur', text: l.durationLabel.split(' · ')[1] || l.durationLabel }),
        h('span', { class: 'srv-r-cnt', text: `${l.players}/${l.maxPlayers}` }),
        h('span', { class: `srv-r-state st-${l.state}`, text: STATE_LABEL[l.state] }));
        listEl.append(row);
      }
    }
    const render = () => { if (!list.some((l) => l.id === selectedId)) selectedId = null; renderList(); renderDetail(); };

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
function segmented(name, options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
  const paint = (v) => { for (const b of wrap.children) b.setAttribute('aria-checked', b.dataset.v === String(v) ? 'true' : 'false'); };
  for (const o of options) {
    wrap.append(h('button', { type: 'button', role: 'radio', class: 'seg-b', 'data-v': String(o.key), onclick: () => { paint(o.key); onChange(o.key); } },
      h('b', { text: o.label }), o.sub ? h('small', { text: o.sub }) : null));
  }
  paint(value);
  return wrap;
}
function stepper(value, min, max, onChange) {
  let v = value;
  const out = h('output', { class: 'step-v', text: String(v) });
  const set = (n) => { v = Math.max(min, Math.min(max, n)); out.textContent = String(v); onChange(v); };
  return h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'step-b', 'aria-label': 'Azalt', onclick: () => set(v - 1) }, '−'), out,
    h('button', { type: 'button', class: 'step-b', 'aria-label': 'Artır', onclick: () => set(v + 1) }, '+'));
}
function toggle(label, value, onChange) {
  return h('label', { class: 'ink-switch' },
    h('input', { type: 'checkbox', checked: value, onchange: (e) => onChange(e.target.checked) }),
    h('span', { class: 'sw-track', 'aria-hidden': 'true' }), h('span', { text: label }));
}
function settingsForm(initial, { editable = true, onChange } = {}) {
  const s = { ...initial };
  const fire = () => onChange?.({ ...s });
  const f = h('div', { class: `settings-form${editable ? '' : ' readonly'}` });
  const row = (label, ctl) => h('div', { class: 'set-row' }, h('span', { class: 'set-lbl', text: label }), ctl);
  if (!editable) {
    const dur = DURATIONS.find((d) => d.key === s.duration);
    f.append(
      row('Maç süresi', h('b', { text: `${dur?.label} · ${dur?.sub}` })),
      row('Yer seçme', h('b', { text: `${s.deploySec} sn` })),
      row('Oyuncu', h('b', { text: `en fazla ${s.maxPlayers}` })),
      row('Botlar', h('b', { text: s.botFill ? 'Boş kıyılara bot' : 'Kapalı' })),
      row('Görünürlük', h('b', { text: s.visibility === 'private' ? 'Yalnız davetle' : 'Herkese açık' })));
    return f;
  }
  f.append(
    row('Maç süresi', segmented('Maç süresi', DURATIONS, s.duration, (v) => { s.duration = v; fire(); })),
    row('Yer seçme süresi', segmented('Yer seçme', DEPLOY_SECS.map((x) => ({ key: x, label: `${x} sn` })), s.deploySec, (v) => { s.deploySec = v; fire(); })),
    row('En fazla oyuncu', stepper(s.maxPlayers, 2, 8, (v) => { s.maxPlayers = v; fire(); })),
    row('Botlar', toggle('Boş kıyıları botlarla doldur', s.botFill, (v) => { s.botFill = v; fire(); })),
    row('Görünürlük', segmented('Görünürlük', [{ key: 'public', label: 'Herkese açık' }, { key: 'private', label: 'Yalnız davetle' }], s.visibility, (v) => { s.visibility = v; fire(); })));
  return f;
}

const CreateScreen = {
  type: 'create',
  create() {
    const nick = ctx.store.profile?.nickname || 'Lord';
    const s = { name: `${nick}'un Sunucusu`.slice(0, 24), duration: 'standard', deploySec: 45, maxPlayers: 8, botFill: true, visibility: 'public' };
    const { el, body } = panel('SUNUCU KUR', { cls: 'create-panel narrow', onBack: () => Router.pop() });
    const name = h('input', { class: 'ink-input big', maxlength: '24', value: s.name, 'aria-label': 'Sunucu adı', oninput: (e) => { s.name = e.target.value; } });
    const submit = inkBtn('SUNUCUYU KUR', { cls: 'war wide', hint: { pointer: 'Enter', gamepad: 'Ⓐ' }, onclick: async () => {
      submit.disabled = true;
      const res = await emit('lobby:create', s);
      submit.disabled = false;
      if (res.error) return ctx.showToast(res.error);
      ctx.haptic('medium');
      enterLobby(res.lobby);
    } });
    body.append(h('label', { class: 'set-row col' }, h('span', { class: 'set-lbl', text: 'Sunucu adı' }), name),
      settingsForm(s, { onChange: (n) => Object.assign(s, n) }),
      h('p', { class: 'muted small', text: 'Kısa maçta kaynak üretimi, inşa ve eğitim ×1.35 hızlanır; böylece 8 dakikada da üst seviyelere ulaşılır.' }),
      submit);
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
    body.append(h('p', { text: 'Arkadaşının paylaştığı 5 harfli sunucu kodunu yaz.' }), input, go);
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
    const mapImg = h('img', { alt: 'Kıta haritası', decoding: 'async' });
    const settingsBox = h('div', { class: 'lobby-settings' });
    const left = h('div', { class: 'lobby-left' }, h('div', { class: 'map-frame big' }, mapImg, h('span', { class: 'map-season', text: 'Kıta · İlkbahar' })), banner,
      h('details', { class: 'set-details' }, h('summary', { text: 'Sunucu ayarları' }), settingsBox));
    const roster = h('ol', { class: 'roster', 'aria-label': 'Oyuncular' });
    const readyBtn = inkBtn('HAZIRIM', { cls: 'ready-btn wide', hint: { pointer: 'F', gamepad: 'Ⓧ' }, onclick: () => toggleReady() });
    const leaveBtn = inkBtn('Ayrıl', { cls: 'ghost', onclick: () => confirmLeave() });
    const right = h('div', { class: 'lobby-right' },
      h('div', { class: 'roster-head' }, h('span', { text: 'Lordlar' }), h('span', { class: 'roster-cnt' })),
      roster);
    body.append(h('div', { class: 'lobby-split' }, left, right), h('footer', { class: 'lobby-foot' }, leaveBtn, readyBtn));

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
        navigator.share({ title: 'Kule İttifakı', text: `${cur.name} sunucusuna katıl! Kod: ${cur.inviteCode}`, url }).catch(() => {});
      } else navigator.clipboard?.writeText(url).then(done, done);
    }

    function render() {
      titleEl.textContent = cur.name;
      codeBtn.replaceChildren(h('small', { text: 'DAVET' }), h('b', { text: cur.inviteCode }));
      if (mapImg.getAttribute('src') !== overviewSrc(cur.season)) mapImg.src = overviewSrc(cur.season);
      el.querySelector('.roster-cnt').textContent = `${cur.members.length}/${cur.maxPlayers}`;

      roster.replaceChildren();
      cur.members.forEach((m, i) => {
        const st = m.inResults ? 'Sonuçlarda' : !m.connected ? 'Bağlantı koptu' : m.ready ? 'Hazır' : 'Bekliyor';
        const li = h('li', { class: `roster-row${m.ready ? ' ready' : ''}${m.isYou ? ' you' : ''}${!m.connected ? ' away' : ''}` },
          h('span', { class: 'kingdom-dot', style: `--kc:${memberColor(m, i)}` }),
          h('span', { class: 'r-name' }, h('b', { text: m.nickname }), m.isHost ? h('span', { class: 'crown', title: 'Sunucu sahibi' }, sealIcon('host')) : null, m.isYou ? h('small', { text: ' (sen)' }) : null),
          h('span', { class: 'r-state', text: st }),
          sealIcon(!m.connected ? 'away' : m.ready ? 'ready' : 'wait'),
          cur.youAreHost && !m.isYou && cur.state === 'lobby' && !cur.system
            ? h('button', { type: 'button', class: 'kick-btn', title: `${m.nickname} adlı oyuncuyu at`, onclick: () => confirmKick(m) }, 'At')
            : h('span', { class: 'kick-ph' }));
        roster.append(li);
      });
      for (let i = cur.members.length; i < cur.maxPlayers; i++) {
        roster.append(h('li', { class: 'roster-row empty' }, h('span', { class: 'kingdom-dot' }), h('span', { class: 'r-name', text: cur.settings.botFill ? 'Boş kıyı · bot doldurur' : 'Boş kıyı' })));
      }

      const sig = JSON.stringify([cur.settings, cur.youAreHost]);
      if (sig !== settingsSig) {
        settingsSig = sig;
        let t = null;
        settingsBox.replaceChildren(settingsForm(cur.settings, {
          editable: cur.youAreHost && !cur.system,
          onChange: (n) => { clearTimeout(t); t = setTimeout(() => emit('lobby:updateSettings', n).then((r) => r.error && ctx.showToast(r.error)), 250); },
        }));
        if (cur.youAreHost && !cur.system && document.documentElement.dataset.layout !== 'phone') el.querySelector('.set-details').open = true;
      }

      const m = me();
      readyBtn.classList.toggle('is-ready', !!m?.ready);
      readyBtn.querySelector('.ink-btn-lbl').textContent = m?.ready ? 'HAZIR ✓  (geri al)' : 'HAZIRIM';
      readyBtn.disabled = !(cur.state === 'lobby' || cur.state === 'countdown');

      // Durum bandı
      const notReady = cur.members.filter((x) => !x.ready).length;
      banner.className = `lobby-banner st-${cur.state}${cur.afkWarning ? ' warn' : ''}`;
      banner.replaceChildren();
      if (cur.state === 'countdown') {
        banner.append(h('b', { text: 'Sefer başlıyor ' }), h('span', { class: 'cd', 'data-ends': String(cur.endsAt) }));
      } else if (cur.system && cur.autoStartAt) {
        banner.append(h('span', { text: 'Hızlı Sefer · diğer lordlar bekleniyor, ' }), h('span', { class: 'cd', 'data-ends': String(cur.autoStartAt) }), h('span', { text: ' sonra botlarla başlar' }));
      } else if (cur.afkWarning) {
        banner.append(h('b', { text: cur.youAreHost ? 'Herkes seni bekliyor! Hazır ver ya da sahiplik devredilecek.' : 'Herkes hazır, sunucu sahibi bekleniyor…' }));
      } else if (notReady === 0) {
        banner.append(h('span', { text: cur.members.length < 2 && !cur.settings.botFill ? 'En az 2 lord gerekli.' : 'Herkes hazır.' }));
      } else {
        banner.append(h('span', { text: `${notReady} lord hazır değil. Herkes ✓ verince sefer başlar.` }));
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
      show() { setOverlay(true); ctx.store.lobbyUiScreen = 'lobby'; document.getElementById('app')?.classList.add('in-lobby'); if (!el.isConnected) mount(el); el.hidden = false; render(); },
      hide() { el.hidden = true; },
      destroy() { offReady(); unmount(el); },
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
      hint.textContent = !m ? '' : m.locked ? 'Kıyın kilitlendi. Diğer lordlar bekleniyor…'
        : m.slotIndex === null ? 'Haritada boş bir kıyıya dokun. Süre dolarsa sana en uygun kıyı verilir.'
          : 'Kıyın ayrıldı. İstersen değiştir ya da kilitle; herkes kilitlerse sefer hemen başlar.';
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
      inLobby ? inkBtn('Seferden Ayrıl', { cls: 'danger wide', onclick: () => { close(); confirmLeave(); } }) : null));
  gameMenuEl.addEventListener('click', (e) => { if (e.target === gameMenuEl) close(); });
  document.body.append(gameMenuEl);
}

// ---------------------------------------------------------------- akış
async function quickPlay() {
  ctx.haptic('medium');
  const res = await emit('lobby:quickPlay');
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
  const next = snap.state;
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
      // sonuç ekranı continent:ended ile açılır (main.js showEndModal)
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

    const s = ctx.getSocket();
    s.on('lobby:state', onLobbyState);
    s.on('lobby:toast', (t) => t?.text && ctx.showToast(t.text, { dur: 3200 }));
    s.on('lobby:kicked', (ev) => {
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
