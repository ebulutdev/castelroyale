// Oyun haberleri (#news): saldırı, yıkılan kale, el değiştiren toprak, kurt, mevsim. Ekranın üst ortasında küçük, tek satır, kısa süreli.
// İki bakışta da aynı şerit kullanılır (#gameHud'un dışındadır, komutan gözünde gizlenmez). Oyuncunun yaptığına yanıtlar #toast'ta kalır.
// En çok ROWS satır, sabit düğümler. Aynı anahtarlı haber yeni satır açmaz, eskisini tazeler; gap içinde yinelenmez.
// Renk: kırmızı tehlike, altın kazanç, yeşil müttefik, fildişi bilgi.
import { store } from './store.js';
import { sfx } from './sfx.js';

const ROWS = 3, DUR = 3200;
const ICONS = {
  castle: 'M-8 8V-7H-4.5V-4H-1.8V-7H1.8V-4H4.5V-7H8V8H2.5V3A2.5 2.5 0 0 0 -2.5 3V8Z',
  swords: 'M-8 -8L-5 -8L2.2 -.8L-.8 2.2L-8 -5ZM8 -8L5 -8L-5.2 2.2L-7 1L-8.2 2.2L-5.6 4.8L-8.5 7.7L-7.2 9L-4.3 6.1L-1.8 8.6L-.6 7.4L-1.8 5.6L8 -5ZM3.4 3L6.9 1L8.2 2.2L5.6 4.8L8.5 7.7L7.2 9L4.3 6.1L1.8 8.6L.6 7.4L1.4 5Z',
  flag: 'M-6 -9H-4V9H-6ZM-3 -8H7L4 -3.5L7 1H-3Z',
  den: 'M-8 7C-8 -1 -5 -7 0 -7C5 -7 8 -1 8 7H5L3 1L1 7H-1L-3 1L-5 7Z',
  crown: 'M-8 7L-9 -4L-4.5 -.5L0 -7L4.5 -.5L9 -4L8 7Z',
  ally: 'M0 -9L8 -6V0C8 5 4 8 0 9.5C-4 8 -8 5 -8 0V-6Z',
  time: 'M-6 -9H6V-7C6 -3 3 -1.5 1.5 0C3 1.5 6 3 6 7V9H-6V7C-6 3 -3 1.5 -1.5 0C-3 -1.5 -6 -3 -6 -7Z',
};
// Oyuncunun kendi yapısı yıkılınca (duvarlar yazılmaz)
const MINE = { 3: 'Okçu kulen', 4: 'Ateş kulen', 5: 'Çifte kulen', 6: 'Mancınığın', 11: 'Atlı kampın', 12: 'Okçu kampın', 13: 'Madenin', 14: 'Aşçı kampın', 15: 'Gözcü kulen', 16: 'Oduncun', 17: 'Karakolun' };
const SEASON = { spring: 'İlkbahar geldi', summer: 'Yaz geldi', autumn: 'Sonbahar geldi, kışa hazırlan', winter: 'Kış geldi, orduyu Aşçı Kampı ısıtır' };

let box = null, rows = [];
const saidAt = new Map();              // anahtar → son söylendiği an
let seen = null;                       // son paketteki mevsim, barış ve lider

const app = () => document.getElementById('app');
const inFp = () => !!app()?.classList.contains('mode-fp');
const nick = (id) => store.players?.[id]?.nickname || '';
const mine = (id) => !!id && id === store.myPlayerId;
function allied(id) {
  const me = store.players?.[store.myPlayerId], p = store.players?.[id];
  return !!me && !!p && p !== me && !!me.teamId && me.teamId === p.teamId;
}

function build() {
  box = document.getElementById('news');
  if (!box) return false;
  rows = Array.from({ length: ROWS }, () => {
    const el = document.createElement('div');
    el.innerHTML = '<svg viewBox="-10 -10 20 20"><path/></svg><span></span><b></b>';
    const r = { el, path: el.querySelector('path'), text: el.querySelector('span'), who: el.querySelector('b'), key: '', timer: 0, ev: null };
    el.addEventListener('click', () => { if (r.ev && !inFp()) { store.scene?.panToLogical?.(r.ev.x, r.ev.y); hide(r); } });
    box.append(el);
    return r;
  });
  return true;
}

function hide(r) { clearTimeout(r.timer); r.key = ''; r.el.classList.remove('on'); }

/** ev: yeri olan haber ({x, y}); kuşbakışında tıklanınca oraya kayılır. Söylendiyse true döner */
function news(text, { who = '', tone = '', icon = 'flag', key = text, gap = 0, dur = DUR, ev = null } = {}) {
  if (store.mode !== 'playing' || (!box && !build())) return false;
  const now = performance.now();
  if (now - (saidAt.get(key) ?? -1e9) < gap) return false;
  saidAt.set(key, now);
  const r = rows.find((q) => q.key === key) || rows.find((q) => !q.key) || rows[0];
  if (r.key !== key) {                  // yeni haber en alta geçer
    rows.splice(rows.indexOf(r), 1); rows.push(r);
    r.el.classList.remove('on');
    box.append(r.el);
  }
  r.key = key;
  r.ev = Number.isFinite(ev?.x) && Number.isFinite(ev?.y) ? ev : null;
  r.path.setAttribute('d', ICONS[icon]);
  r.text.textContent = text; r.who.textContent = who;
  r.el.className = `on ${tone}${r.ev ? ' git' : ''}`;
  clearTimeout(r.timer);
  r.timer = setTimeout(hide, dur, r);
  return true;
}

export function clearNews() { rows.forEach(hide); saidAt.clear(); seen = null; }

/** Toprağa ya da kaleye saldırı: benimse her zaman, müttefikinse seyrek */
export function newsAttack(ev, loud = true) {
  const own = mine(ev.ownerId);
  if (!own && !allied(ev.ownerId)) return;
  const o = { tone: 'danger', icon: ev.castle ? 'castle' : 'swords', ev, dur: ev.castle ? 4500 : DUR };
  if (own) {
    if (news(ev.castle ? 'Ana Kalen saldırı altında' : 'Toprağın saldırı altında', { ...o, who: nick(ev.by), key: ev.castle ? 'saldiri-kale' : 'saldiri', gap: 4000 }) && loud) { store.haptic('medium'); sfx.horn?.(); }
  } else news(ev.castle ? 'Müttefik kalesi saldırı altında' : 'Müttefikin saldırı altında', { ...o, tone: 'danger dost', who: nick(ev.ownerId), key: `muttefik-${ev.ownerId}${ev.castle ? '-kale' : ''}`, gap: ev.castle ? 15000 : 25000 });
}

/** Yıkılan yapı: kalelerin hepsi, öbürlerinden yalnız benimkiler. o: sahibi, by: yıkan, allies: sahibinin o anki müttefikleri */
export function newsFall(ev) {
  if (ev.code !== 99) {
    if (mine(ev.o) && MINE[ev.code]) news(`${MINE[ev.code]} yıkıldı`, { tone: 'danger', icon: 'castle', key: 'yikim', ev });
    return;
  }
  const o = { icon: 'castle', key: `kale-${ev.o}`, dur: 5000, ev };
  if (mine(ev.o)) { if (!inFp()) news('Ana Kalen yıkıldı', { ...o, tone: 'danger' }); }        // gözdeyken guard.js çıkarıp kendisi yazar
  else if (ev.allies?.includes(store.myPlayerId)) { if (news('Müttefik kalesi yıkıldı', { ...o, tone: 'danger dost', who: nick(ev.o) })) sfx.horn?.(); }
  else news(mine(ev.by) ? 'Düşman kalesini yıktın' : 'Ana Kale yıkıldı', { ...o, tone: mine(ev.by) ? 'gain' : allied(ev.by) ? 'ally' : '', who: nick(ev.o) });
}

export function newsZone(ev) {
  const me = store.players?.[store.myPlayerId];
  if (!me) return;
  if (mine(ev.ownerId)) { store.haptic('medium'); sfx.reveal?.(); news(ev.dbl ? 'Bölge fethettin, çift puan' : 'Bölge fethettin', { tone: 'gain', key: 'fetih', ev }); }
  else if (mine(ev.prevId) && !me.eliminated && !saidAt.has(`kale-${me.id}`)) { store.haptic('medium'); news('Bir bölgeni kaybettin', { who: nick(ev.ownerId), tone: 'danger', key: 'kayip', ev }); }
}

export const newsWolves = (ev) => news(ev.hasAlpha ? 'Alfa kurt sürüsü geliyor' : 'Kurt sürüsü geliyor', { who: ev.packSize ? `${ev.packSize} kurt` : '', tone: 'danger', icon: 'den', key: 'kurt', ev, dur: 4000 });
export const newsHeroDown = (name, sec) => news(`${name} düştü`, { who: sec ? `${sec} sn sonra kalende` : '', tone: 'danger', icon: 'swords', key: 'komutan', dur: 4000 });
/** Düşman komutanı ultisine hazırlanıyor (dostunki haber olmaz) */
export const newsDoom = (ev) => { if (!allied(ev.ownerId)) news('Kıyamet Darbesi geliyor!', { who: nick(ev.ownerId), tone: 'danger', icon: 'swords', key: 'doom' + ev.ownerId, gap: 8000, ev }); };

/** Kuşbakışındaki sağ kutular ve final şeridi gözdeyken görünmez: orada aynı haber buradan verilir */
export function newsFpOnly(ev) {
  if (!inFp()) return;
  const me = store.myPlayerId, has = (l) => Array.isArray(l) && l.includes(me);
  if (ev.type === 'finale') news('Son düzlük, fetihler çift puan', { tone: 'gain', icon: 'time', dur: 4500 });
  else if (ev.type === 'allianceProposed') { if (has(ev.requiredVoters)) news('İttifak teklifi var', { who: ev.senderName, tone: 'ally', icon: 'ally' }); }
  else if (ev.type === 'allianceFormed') news(has(ev.memberIds) ? 'İttifakın kuruldu' : 'Yeni ittifak', { who: ev.allianceName, tone: has(ev.memberIds) ? 'ally' : '', icon: 'ally' });
  else if (ev.type === 'allianceLeaving') { if (has(ev.guestIds)) news(`Toprağımdan çık, ${Number(ev.sec)} sn sonra kalene alınırsın`, { who: ev.breakerName, tone: 'danger', icon: 'ally', dur: 4500 }); }
  else if (ev.type === 'allianceBroken') news(has(ev.formerMemberIds) ? 'İttifakın bozuldu' : 'İttifak dağıldı', { who: has(ev.formerMemberIds) ? ev.breakerName : ev.allianceName, tone: has(ev.formerMemberIds) ? 'danger' : '', icon: 'ally' });
}

/** Her paketten sonra: mevsim, barışın bitişi ve liderlik (5 sn elde tutulursa) */
export function newsState() {
  const me = store.players?.[store.myPlayerId], now = performance.now();
  if (store.mode !== 'playing' || !me || me.eliminated) { seen = null; return; }
  const peace = store.peaceLeft > 0;
  if (!seen) { seen = { season: store.season, peace, lead: store.leaderId, next: store.leaderId, at: now }; return; }
  if (seen.season !== store.season) { seen.season = store.season; if (SEASON[store.season]) news(SEASON[store.season], { icon: 'time', key: 'mevsim' }); }
  if (seen.peace !== peace) { seen.peace = peace; if (!peace) news('Barış bitti, kaleler saldırıya açık', { icon: 'swords', key: 'baris' }); }
  if (seen.next !== store.leaderId) { seen.next = store.leaderId; seen.at = now; }
  if (seen.next && seen.next !== seen.lead && now - seen.at > 5000) {
    const was = seen.lead;
    seen.lead = seen.next;
    if (was) news(mine(seen.lead) ? 'Liderliği aldın' : mine(was) ? 'Liderliği kaptırdın' : 'Yeni lider', { who: mine(seen.lead) ? '' : nick(seen.lead), tone: mine(seen.lead) ? 'gain' : '', icon: 'crown', key: 'lider', gap: 20000 });
  }
}
