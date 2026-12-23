// Hazine (#treasuryModal): sandık açma, günlük görevler ve görünümler. Hiçbiri maç içi güç vermez.
import { sfx, unlockAudio } from './sfx.js';

const $ = (id) => document.getElementById(id);
const CHEST_TR = { wood: 'Ahşap', silver: 'Gümüş', gold: 'Altın', royal: 'Kraliyet' };
let D = null;          // { socket(), toast, esc }
let data = null, reveal = null, busy = false;

export function setupTreasury(d) {
  D = d;
  $('btnTreasury')?.addEventListener('click', () => { unlockAudio(); openTreasury(); });
  $('endModal')?.addEventListener('click', (e) => { if (e.target.closest('[data-open-treasury]')) openTreasury(); });
  $('trClose')?.addEventListener('click', closeTreasury);
  $('treasuryModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'treasuryModal') return closeTreasury();
    const b = e.target.closest('[data-act]');
    if (b && !b.disabled) act(b.dataset.act, b.dataset.id);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) closeTreasury(); });
}
const isOpen = () => !$('treasuryModal')?.classList.contains('hidden');
export function closeTreasury() { $('treasuryModal')?.classList.add('hidden'); reveal = null; }

export function openTreasury() {
  $('treasuryModal')?.classList.remove('hidden');
  render();
  refreshTreasury();
}

/** Düğmedeki bekleyen ödül sayısını da yeniler */
export function refreshTreasury() {
  const s = D?.socket();
  if (!s?.connected) return;
  s.emit('treasury:get', {}, (res) => { if (res?.treasury) { data = res.treasury; render(); } });
}

function act(kind, id) {
  if (busy) return;
  busy = true;
  setTimeout(() => { busy = false; }, 4000); // yanıt hiç gelmezse kilit kalmasın
  D.socket()?.emit(`treasury:${kind}`, { id }, (res) => {
    busy = false;
    if (!res || res.error) { sfx.deny?.(); return D.toast(res?.error || 'İşlem yapılamadı.'); }
    data = res.treasury;
    if (kind === 'openChest') { reveal = res; sfx.reveal?.(); }
    else if (kind === 'claimQuest') { sfx.coin?.(); D.toast(`+${res.gold} altın`); }
    else sfx.select?.();
    render();
  });
}

function render() {
  const n = data ? data.chests.length + data.quests.filter((q) => q.progress >= q.target && !q.claimed).length : 0;
  const badge = $('trBadge');
  if (badge) { badge.textContent = String(n); badge.classList.toggle('hidden', !n); }
  const body = $('trBody');
  if (!body || !isOpen()) return;
  if (!data) { body.innerHTML = '<div class="ml-empty">Hazine açılıyor…</div>'; return; }
  const esc = D.esc;
  $('trGold').textContent = String(data.gold);
  const item = reveal?.item && data.cosmetics.find((c) => c.id === reveal.item);
  const swatch = (c) => (c.type === 'ring' ? `<i class="tr-ring" style="--c:${esc(c.color)}"></i>` : '<i class="tr-title">“ ”</i>');
  const won = reveal ? `<div class="tr-reveal"><img src="assets/ui/chest_${esc(reveal.rarity)}.webp" alt="">
      <div><b>+${reveal.gold} altın</b>${item ? `<span>${swatch(item)} ${esc(item.label)}${reveal.duplicate ? ' (sende vardı, altına çevrildi)' : ' koleksiyonuna eklendi'}</span>` : '<span>Bu kez görünüm çıkmadı.</span>'}</div></div>` : '';
  const chests = data.chests.length
    ? data.chests.map((c) => `<button type="button" class="tr-chest" data-act="openChest" data-id="${esc(c.id)}"><img src="assets/ui/chest_${esc(c.rarity)}.webp" alt=""><b>${CHEST_TR[c.rarity] || ''}</b><span>Aç</span></button>`).join('')
    : '<p class="tr-note">Bekleyen sandığın yok. Her maçın sonunda bir sandık kazanırsın.</p>';
  const quests = data.quests.map((q) => {
    const done = q.progress >= q.target;
    return `<div class="tr-quest${q.claimed ? ' claimed' : ''}"><div><b>${esc(q.label)}</b><span class="tr-bar"><i style="width:${Math.round((q.progress / q.target) * 100)}%"></i></span></div>
      <em>${q.progress}/${q.target}</em><button type="button" class="tr-btn" data-act="claimQuest" data-id="${esc(q.id)}" ${done && !q.claimed ? '' : 'disabled'}>${q.claimed ? 'Alındı' : `${q.gold} altın`}</button></div>`;
  }).join('');
  const cos = (type) => data.cosmetics.filter((c) => c.type === type).map((c) => {
    const btn = c.owned
      ? `<button type="button" class="tr-btn${c.equipped ? ' on' : ''}" data-act="equip" data-id="${esc(c.id)}">${c.equipped ? 'Takılı' : 'Tak'}</button>`
      : `<button type="button" class="tr-btn" data-act="buy" data-id="${esc(c.id)}" ${data.gold >= c.price ? '' : 'disabled'}>${c.price} altın</button>`;
    return `<div class="tr-item r-${esc(c.rarity)}${c.owned ? '' : ' locked'}">${swatch(c)}<b>${esc(c.label)}</b>${btn}</div>`;
  }).join('');
  body.innerHTML = `${won}<h4>Sandıklar</h4><div class="tr-chests">${chests}</div>
    <h4>Günün görevleri</h4>${quests}<p class="tr-note">Görevler maç bitince ilerler, gece yarısı yenilenir.</p>
    <h4>Komutan halkaları</h4><div class="tr-grid">${cos('ring')}</div>
    <h4>Unvanlar</h4><div class="tr-grid">${cos('title')}</div>
    <p class="tr-note">Görünümler savaşta güç vermez.</p>`;
}
