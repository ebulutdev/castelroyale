// Göz düğmesi (#fpEye, index.html): kendi komutanı seçiliyken başının üstünde durur, basınca komutanın gözüne girilir.
// Savaş kızışınca (yakında düşman, can düşüyor, yetenek ya da nişan) küçülüp komutanın yanına iner: bağırış yazısını ve vuruşları örtmez.
// Kuşbakışında her Phaser karesinde updateRts çalışır; düzen (layout) okumaz, yalnız transform yazar.
import { store, IS_MOBILE } from '../store.js';
import { LX, LY } from './coords.js';
import { BAGIRIS, ETKI, SUREN } from '../etki.js';

const CHECK_MS = 400;           // girilebilir mi / yükleme sürüyor mu: bu aralıkla bakılır
const SIDE = 138;               // düğmenin ortası ekran kenarına en çok bu kadar yaklaşır (şerit + yarım etiket)
const RING = 2 * Math.PI * 28.4;  // index.html'deki ilerleme halkasının çevresi

let ctx, box, btn, label, ring;
let shown = false, state = '', lastX = NaN, lastY = NaN, lastPct = -1;
const YAKIN = 9, SAKIN_MS = 2600;                       // düşman bu kadar metre yakındaysa savaş sayılır; bitince bu kadar bekleyip büyür
let checkAt = 0, allowed = false, job = null, savasAt = -1e9, sonCan = 0, kucuk = false, sag = false;

/** Sahadaki kendi komutanımın kimliği (seçiliyse), yoksa null */
function selectedHero() {
  if (!store.selectedUnitIds.size) return null;
  const id = store.players?.[store.myPlayerId]?.heroes?.commander?.unitId;
  return id != null && store.selectedUnitIds.has(id) ? id : null;
}

/** bos: yüklenmedi, istenmedi · loading: arka planda hazırlanıyor · waiting: basıldı, hazır olunca girecek · ready */
function setState(s) {
  if (s === state) return;
  state = s;
  btn.classList.toggle('loading', s === 'loading');
  btn.classList.toggle('waiting', s === 'waiting');
  btn.setAttribute('aria-busy', String(s === 'loading' || s === 'waiting'));
  lastPct = -1;
  label.textContent = s === 'waiting' ? 'Hazırlanıyor…' : 'Komutanın Gözü';
}

function show(on) {
  if (on === shown) return;
  shown = on;
  box.classList.toggle('on', on);
  btn.tabIndex = on ? 0 : -1;
  if (!on) btn.blur();
}

/**
 * Göz sahnesi büyüktür (ekran kartında 1 GB'ı aşabilir, yüklenirken kare düşürebilir): yalnız istenince iner. İstek: komutanın tek
 * başına seçilmesi, düğmenin üstüne gelinmesi ya da basılması. Orduyla birlikte seçmek yükletmez.
 */
const istendi = () => state === 'waiting' || ctx.fpYuklu || store.selectedUnitIds.size === 1;

/** Yüklemeyi başlat ve izle. Mevsim ya da bağlam değişince iş yenilenir: yeni iş görülürse yeniden beklenir. */
function follow() {
  const j = ctx.preloadFp();
  if (j === job) return;
  job = j;
  if (state !== 'waiting') setState('loading');
  j.then((ok) => { if (job === j) { if (ok) setState('ready'); else { job = null; setState('bos'); } } });
}

/** ctx.progress (0..1) varsa halka dolar; yoksa CSS'teki belirsiz dönüş kalır */
function drawProgress() {
  const p = ctx.progress;
  if (typeof p !== 'number' || state === 'ready' || state === 'bos') return;
  const pct = Math.round(p * 100);
  if (pct === lastPct) return;
  lastPct = pct;
  btn.classList.add('known');
  ring.style.strokeDashoffset = (RING * (1 - p)).toFixed(1);
  if (state === 'waiting') label.textContent = `Hazırlanıyor %${pct}`;
}

/** Komutanın çevresinde savaş var mı (CHECK_MS'de bir): yakındaki düşman ya da düşen can */
function savasBak(id, now) {
  const L = store.units, me = store.myPlayerId, ekip = store.players?.[me]?.teamId;
  let u = null;
  for (let i = 0; i < L.length; i++) if (L[i].id === id) { u = L[i]; break; }
  if (!u) return;
  if (u.hp < sonCan) savasAt = now;
  sonCan = u.hp;
  for (let i = 0; i < L.length; i++) {
    const o = L[i], dx = (o.x - u.x) / LX, dy = (o.y - u.y) / LY;
    if (dx * dx + dy * dy < YAKIN * YAKIN && o.o !== me && !(ekip && store.players[o.o]?.teamId === ekip)) { savasAt = now; return; }
  }
}
function kenaraCekil(now, x) {
  let v = now - savasAt < SAKIN_MS || now - BAGIRIS.at < SAKIN_MS || !!store.abilityAim || !!store.abilityHint;
  for (let i = 0; !v && i < SUREN.length; i++) v = ETKI[SUREN[i]].on;
  if (v !== kucuk) { kucuk = v; box.classList.toggle('kucuk', v); }
  const s = x < 330;                                  // solda komutan çubuğu ve kayışlar var
  if (s !== sag) { sag = s; box.classList.toggle('sag', s); }
}

function press(e) {
  e.stopPropagation();
  btn.blur();                   // sonraki Boşluk/Enter düğmeye gitmesin
  if (state !== 'ready') setState('waiting');
  ctx.enterFp();                // hazır değilse hazırlanınca kendiliğinden girer
}

export default {
  name: 'eye',

  init(c) {
    ctx = c;
    box = document.getElementById('fpEye');
    if (IS_MOBILE || !box) { box = null; return; }     // kontroller fare + klavye: dokunmatikte düğme yok
    btn = box.querySelector('button');
    label = box.querySelector('.fe-label');
    ring = box.querySelector('.fe-prog');
    ring.style.strokeDasharray = RING.toFixed(1);
    setState('bos');
    btn.addEventListener('click', press);
    btn.addEventListener('pointerenter', () => { if (ctx.canEnterFp()) follow(); });
    // Harita sürükleme / seçim bu basışı görmesin; Enter ve Boşluk RTS kısayoluna gitmesin
    for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) btn.addEventListener(ev, (e) => e.stopPropagation());
    btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
  },

  updateRts() {
    if (!box) return;
    const id = selectedHero();
    if (id === null) {
      show(false); checkAt = 0;
      if (state === 'waiting') { ctx.forgetFp(); setState('loading'); }     // komutan bırakıldı: hazır olunca kendiliğinden dalınmasın
      return;
    }
    const now = performance.now();
    if (now >= checkAt) {
      checkAt = now + CHECK_MS;
      allowed = ctx.canEnterFp();
      if (!ctx.fpYuklu && state !== 'waiting') setState('bos');           // uzun süre girilmedi, bırakıldı
      if (allowed && istendi()) follow();
      savasBak(id, now);
    }
    const s = allowed ? store.scene?.unitScreenPos?.(id) : null;
    if (!s?.visible) { show(false); return; }
    // Üst çubuk, bildirim ve iki kenardaki şerit düğmenin üstüne binmesin
    const w = store.scene.cameras.main.width, x = Math.max(SIDE, Math.min(w - SIDE, Math.round(s.x))), y = Math.max(212, Math.round(s.y));
    if (x !== lastX || y !== lastY) {
      lastX = x; lastY = y;
      box.style.transform = `translate3d(${x}px,${y}px,0)`;
    }
    kenaraCekil(now, x);
    drawProgress();
    show(true);
  },

  enter() {
    store.cancelAbilityAim?.();            // kuşbakışında açık kalan nişan, dönüşte ilk tıklamayı mızrağa çevirmesin
    if (box) show(false);
  },
  exit() { checkAt = 0; },
};
