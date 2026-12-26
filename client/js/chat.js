// Oda içi yazılı sohbet (#sohbet): düğme, panel ve panel kapalıyken birkaç saniye görünen son mesajlar.
// Tek panel üç yerde durur: salonda parşömen (haritanın yerinde), kuşbakışında sol altta, komutan gözünde sol üstte. Biçim: css/sohbet.css.
// Sunucu: lobby:say { text }, lobby:chatLog; yayın lobby:chat { lobbyId, n, id, nick, color, text, at }  (server/lobby.js → say)
// Enter açar, yollar ve kapatır; Esc vazgeçer. Yazarken basılan tuşlar oyuna gitmez: dinleyici window'da ve yakalama evresindedir,
// komutan gözününkinden (fp/input.js, girişte eklenir) önce kurulur. Gözde fareyi serbest bırakan input.js'tir (yazı kutusunun odağını dinler).
import { sfx } from './sfx.js';
import { on as onFp, MODE } from './fp/state.js';

const MAX = 160, KEEP = 60;            // bir mesajın en çok harfi (sunucudaki chatMax) · paneldeki satır
const LINES = 4, LINE_MS = 9000;       // kapalıyken görünen satır ve süresi

let ctx = null;                        // { getSocket, store, showToast }
let root = null, panel = null, list = null, input = null, btn = null, feed = [];
let room = '', you = '', last = 0, unread = 0, open = false, stale = false, soundAt = 0;
let atEnd = true;                      // liste son mesajda duruyor: yenisi gelince ve panel boy değiştirince orada kalır
let host = null, slot = null, salonBtn = null;      // salonda paneli taşıyan ekran, içindeki yer ve düğmesi

const app = () => document.getElementById('app');
const inFp = () => !!app()?.classList.contains('mode-fp');
const phone = () => document.documentElement.dataset.layout === 'phone';
const typing = () => !!input && document.activeElement === input;
const shown = (id) => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function build() {
  let seen = 0;                                            // listenin son bilinen boyu: boy değişiminin kaydırması oyuncunun değildir
  root = document.getElementById('sohbet');
  btn = el('button', 'hb-btn sh-dugme');
  btn.type = 'button'; btn.title = 'Sohbet [Enter]'; btn.setAttribute('aria-label', 'Sohbeti aç');
  const img = el('img'); img.src = 'assets/ui/btn_sohbet.webp'; img.alt = '';
  btn.append(img, el('span', '', 'Sohbet'), el('kbd', '', 'Enter'), el('b', 'sh-say'));
  btn.addEventListener('click', () => { sfx.click?.(); openChat(); });

  panel = el('section', 'sh-panel');
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Sohbet');
  const head = el('header'), x = el('button', 'sh-kapat', '×');
  x.type = 'button'; x.title = 'Kapat [Esc]'; x.setAttribute('aria-label', 'Sohbeti kapat');
  x.addEventListener('click', closeChat);
  head.append(el('b', '', 'Sohbet'), x);
  list = el('ol', 'sh-liste'); list.setAttribute('role', 'log'); list.tabIndex = -1;
  list.addEventListener('scroll', () => { if (list.clientHeight === seen) atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40; }, { passive: true });
  new ResizeObserver(() => { seen = list.clientHeight; if (atEnd) toEnd(); }).observe(list);
  const form = el('form'), send = el('button', 'sh-yolla', 'Yolla');
  input = el('input');
  Object.assign(input, { type: 'text', maxLength: MAX, placeholder: 'Odaya yaz', autocomplete: 'off', enterKeyHint: 'send' });
  input.setAttribute('aria-label', 'Mesaj');
  send.type = 'submit';
  send.addEventListener('mousedown', (e) => e.preventDefault());       // odak yazıda kalır, telefonda klavye kapanmaz
  form.append(input, send);
  form.addEventListener('submit', (e) => { e.preventDefault(); say(false); });
  input.addEventListener('blur', () => { if (open && inFp() && document.hasFocus()) closeChat(); });
  panel.append(head, list, form);

  const lines = el('div', 'sh-akis'); lines.setAttribute('aria-live', 'polite');
  feed = Array.from({ length: LINES }, () => { const r = { e: el('p'), timer: 0 }; lines.append(r.e); return r; });
  root.append(btn, panel, lines);
}

const clock = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

/** Satırın içi: renk noktası, ad, yazı. Yazı HTML sayılmaz */
function fill(e, m) {
  const dot = el('i'), nick = el('b', '', m.nick);
  if (/^#[0-9a-f]{3,8}$/i.test(m.color || '')) dot.style.setProperty('--kc', m.color);
  e.replaceChildren(dot, nick, el('span', '', m.text));
}

function row(m) {
  const e = el('li', m.id === you ? 'ben' : '');
  e.title = clock(m.at);
  fill(e, m);
  return e;
}

function setUnread(n) {
  unread = n;
  const t = n > 9 ? '9+' : n ? String(n) : '';
  for (const b of [btn, salonBtn]) if (b) b.querySelector('.sh-say').textContent = t;
}

function hideLines() { for (const r of feed) { clearTimeout(r.timer); r.e.className = ''; } }

function flash(m) {
  const r = feed.shift(); feed.push(r);
  r.e.parentNode.append(r.e);
  fill(r.e, m);
  r.e.className = 'on';
  clearTimeout(r.timer);
  r.timer = setTimeout(() => { r.e.className = ''; }, LINE_MS);
}

function toEnd() { atEnd = true; list.scrollTop = list.scrollHeight; }

function onMessage(m) {
  if (!room || m?.lobbyId !== room || m.n <= last) return;
  last = m.n;
  const mine = m.id === you;
  list.append(row(m));
  while (list.childElementCount > KEEP) list.firstChild.remove();
  if (open) { if (mine || atEnd) toEnd(); } else { if (!mine) setUnread(unread + 1); flash(m); }
  const now = performance.now();
  if (!mine && (!open || document.hidden) && now - soundAt > 1500) { soundAt = now; sfx.cardOpen?.(); }
}

/** Geçmişi baştan kurar: yanıt, o ana dek gelen canlı mesajları da içerir */
function fetchLog(fresh) {
  const id = room;
  ctx.getSocket()?.emit('lobby:chatLog', {}, (r) => {
    if (!r?.ok || r.lobbyId !== id || room !== id) return;
    const before = last;
    you = r.you;
    list.replaceChildren(...r.log.map(row));
    last = r.log.at(-1)?.n || 0;
    if (!fresh && !open) setUnread(unread + r.log.filter((m) => m.n > before && m.id !== you).length);
    toEnd();
  });
}

function say(byKey) {
  const text = input.value.trim(), s = ctx.getSocket();
  if (!text) { if (byKey) closeChat(); else input.focus({ preventScroll: true }); return; }
  if (!s?.connected) { ctx.showToast('Sunucuya bağlı değil.'); return; }
  input.value = '';
  s.emit('lobby:say', { text }, (r) => {
    if (!r?.error) return;
    ctx.showToast(r.error);
    if (!input.value) input.value = text;                 // reddedilen yazı kaybolmaz
  });
  if (byKey && !host && document.documentElement.dataset.input !== 'touch') closeChat();     // savaşta yolla ve dön; dokunmatikte ve salonda açık kalır
}

export function openChat() {
  if (!room) return;
  if (!open) {
    open = true;
    root.classList.add('acik'); host?.classList.add('sohbette');
    salonBtn?.setAttribute('aria-pressed', 'true');
    hideLines();
    setUnread(0);
  }
  const keys = ctx.store.scene?.camKeys;                  // basılı W'nin bırakıldığı yazarken görülmez: kamera kayıp gitmesin
  if (keys) for (const k in keys) keys[k] = false;
  input.focus({ preventScroll: true });
  toEnd();
}

export function closeChat() {
  if (!open) return;
  open = false;
  root.classList.remove('acik'); host?.classList.remove('sohbette');
  salonBtn?.setAttribute('aria-pressed', 'false');
  input.blur();
}

/** Salonun alt satırındaki düğme */
export function chatButton() {
  salonBtn = el('button', 'ink-btn ghost sh-salon');
  salonBtn.type = 'button'; salonBtn.setAttribute('aria-pressed', 'false');
  const img = el('img'); img.src = 'assets/ui/btn_sohbet.webp'; img.alt = '';
  salonBtn.append(img, el('span', 'ink-btn-lbl', 'Sohbet'), el('b', 'sh-say'));
  salonBtn.addEventListener('click', () => { sfx.click?.(); if (open) closeChat(); else openChat(); });
  setUnread(unread);
  return salonBtn;
}

/** Panel salonda to'nun içinde durur (screen: salonun kendisi); null: oyundaki yerine döner. Yazısı yarım kalan oyuncu yazmayı sürdürür */
export function dockChat(to, screen = null) {
  if (!root || slot === to) return;
  const keep = typing() && !phone();
  closeChat();
  slot = to; host = screen;
  if (to) to.append(panel); else { root.insertBefore(panel, btn.nextSibling); salonBtn = null; }
  root.classList.toggle('salonda', !!to);
  hideLines();
  if (keep) openChat();
}

/** lobbyUi.js: oyuncunun odası ('' = odada değil). Yeniden bağlanınca kaçan mesajlar da gelir */
export function setChatRoom(id) {
  if (!root) return;
  id = id || '';
  const fresh = id !== room;
  if (fresh) {
    closeChat(); hideLines(); setUnread(0);
    list.replaceChildren(); input.value = '';
    room = id; you = ''; last = 0;
    root.classList.toggle('var', !!id);
  }
  if (id && (fresh || stale)) fetchLog(fresh);
  stale = false;
}

function onKey(e) {
  if (typing()) {
    e.stopImmediatePropagation();
    if (e.isComposing || e.keyCode === 229) return;       // telefon klavyesi ve harf birleştirme
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) say(true); }
    else if (e.key === 'Escape') { e.preventDefault(); closeChat(); }
    else if (e.key === 'Tab') e.preventDefault();
    return;
  }
  if (e.key !== 'Enter' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !room) return;
  // Enter başkasınınsa dokunma: yazı kutusu, klavyeyle gezilen düğme, açık pencere, yıkım onayı
  const a = document.activeElement;
  if (a && a !== document.body && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.matches(':focus-visible'))) return;
  if (document.querySelector('.confirm-wrap') || ['allianceModal', 'standingsModal', 'monthlyModal', 'treasuryModal'].some(shown)) return;
  if (!inFp() && ctx.store.mode === 'playing' && ctx.store.selectedStructIds?.size) return;
  e.preventDefault(); e.stopImmediatePropagation();
  openChat();
}

/** Telefonda klavye açılınca panel onun üstüne çıkar; salonda da yer açılsın diye başlık ve alt satır çekilir (html.klavyeli) */
function onViewport() {
  const v = window.visualViewport, h = v.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop));
  document.documentElement.style.setProperty('--klavye', `${h}px`);
  document.documentElement.classList.toggle('klavyeli', h > 80);
}

export function initChat(options) {
  ctx = options;
  build();
  window.addEventListener('keydown', onKey, true);
  // Haritaya dokununca yazı biter: Phaser odağın değişmesini engellediği için elle
  document.getElementById('game')?.addEventListener('pointerdown', () => { if (open && !inFp()) { if (phone()) closeChat(); else input.blur(); } }, true);
  window.visualViewport?.addEventListener('resize', onViewport);
  window.visualViewport?.addEventListener('scroll', onViewport);
  onFp('mode', (now) => { if (now !== MODE.RTS) closeChat(); });
  const s = ctx.getSocket();
  s.on('lobby:chat', onMessage);
  s.on('connect', () => { stale = true; });
}
