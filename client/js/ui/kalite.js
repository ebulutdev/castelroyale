// Görüntü kalitesi ayarı: Otomatik / Düşük / Orta / Yüksek ve 30 kare sınırı. Kural ve sayılar perf.js'te; burası yalnız arayüz.
//   qualityPanel()       bir pencereye gömülecek öğe
//   openQualityDialog()  tek başına pencere; kapatan işlevi döner
import { store, IS_MOBILE } from '../store.js';
import { getChoice, saveChoice } from '../perf.js';
import { Intents } from './intents.js';
import { level, setLevel } from '../fp/gore_level.js';

const kan = (v) => { setLevel(v); store.scene?._cevreIste?.(); };          // haritadaki ölüler ve asılı adam da ayara uyar

const CHOICES = [
  ['auto', 'Otomatik', 'bilgisayara göre'],
  ['eco', 'Düşük', 'en akıcı'],
  ['balanced', 'Orta', 'dengeli'],
  ['high', 'Yüksek', 'en güzel'],
];
const TIER_LABEL = { high: 'Yüksek', balanced: 'Orta', eco: 'Düşük', min: 'Çok düşük' };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function qualityPanel() {
  const pw = store.scene?.power, box = el('div', 'set-row col quality-set');
  box.style.textAlign = 'left';
  const title = el('span', 'set-lbl', 'Görüntü kalitesi');
  title.id = 'qualityLbl';
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', title.id);
  const now = el('small');
  now.style.color = 'var(--ink-faded)';
  now.setAttribute('aria-live', 'polite');

  const paint = () => {
    const c = pw?.choice ?? getChoice();
    for (const b of seg.children) { const on = b.dataset.v === c; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
    const low = c === 'eco' && pw?.tier === 'min';                     // Düşük de yetmedi, bir kademe daha inildi
    now.textContent = !pw ? '' : (c === 'auto' || low ? `Şu an: ${TIER_LABEL[pw.tier]}` : '') + (pw.fps ? `${c === 'auto' || low ? ' · ' : ''}saniyede ${pw.fps} kare` : '');
  };
  const pick = (c, focus) => {
    if (pw) pw.setChoice(c); else saveChoice(c);
    paint();
    if (focus) seg.querySelector('[aria-checked="true"]')?.focus();
  };
  for (const [v, label, hint] of CHOICES) {
    const b = el('button', 'seg-b');
    b.type = 'button'; b.dataset.v = v;
    b.setAttribute('role', 'radio');
    b.append(el('b', '', label), el('small', '', hint));
    b.addEventListener('click', () => pick(v));
    seg.append(b);
  }
  seg.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const i = CHOICES.findIndex((x) => x[0] === (pw?.choice ?? getChoice()));
    pick(CHOICES[(i + d + CHOICES.length) % CHOICES.length][0], true);
  });

  const cap = el('label', 'ink-switch'), input = el('input');
  input.type = 'checkbox';
  input.checked = !!pw?.cap30;
  input.disabled = !pw;
  input.addEventListener('change', () => pw.setCap(input.checked));
  cap.append(input, el('span', 'sw-track'), el('span', '', 'Saniyede 30 kare sınırı (pil ve ısı için)'));

  box.append(title, seg, now, cap);
  paint();
  // Pencere açıkken güncel kademe ve kare sayısı; öğe sayfadan kalkınca kendini durdurur
  const off = pw?.onTierChange(paint);
  const timer = setInterval(() => { if (box.isConnected) paint(); else { clearInterval(timer); off?.(); } }, 1000);
  return box;
}

const BLOOD = [['Kapalı', 'kan ve ölü yok'], ['Az', 'baş kopmaz'], ['Tam', 'hepsi']];

/** Komutan gözündeki kan düzeyi; hemen uygulanır ve bu cihazda saklanır */
export function bloodPanel() {
  if (IS_MOBILE) return '';          // göz modu telefonda yok
  const box = el('div', 'set-row col quality-set'), title = el('span', 'set-lbl', 'Kan'), seg = el('div', 'seg');
  box.style.textAlign = 'left';
  title.id = 'bloodLbl';
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', title.id);
  const paint = () => { [...seg.children].forEach((b, i) => { const on = i === level(); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); };
  BLOOD.forEach(([label, hint], i) => {
    const b = el('button', 'seg-b');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.append(el('b', '', label), el('small', '', hint));
    b.addEventListener('click', () => { kan(i); paint(); });
    seg.append(b);
  });
  seg.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    kan((level() + d + BLOOD.length) % BLOOD.length);
    paint();
    seg.querySelector('[aria-checked="true"]')?.focus();
  });
  box.append(title, seg);
  paint();
  return box;
}

let closeOpen = null;
export function openQualityDialog() {
  if (closeOpen) return closeOpen;
  const wrap = el('div', 'confirm-wrap in'), card = el('div', 'parchment confirm-card game-menu');
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', 'Görüntü ayarları');
  const ok = el('button', 'ink-btn war wide');
  ok.type = 'button';
  ok.append(el('span', 'ink-btn-lbl', 'Tamam'));
  const off = Intents.on('back', () => close());
  const close = () => { off?.(); wrap.remove(); closeOpen = null; };
  ok.addEventListener('click', close);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  card.append(el('h3', '', 'GÖRÜNTÜ'), qualityPanel(), bloodPanel(), ok);
  wrap.append(card);
  document.body.append(wrap);
  ok.focus({ preventScroll: true });
  return (closeOpen = close);
}
