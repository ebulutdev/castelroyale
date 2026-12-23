// Birinci şahıs arayüzü. Bütün düğümler init'te bir kez kurulur (sabit havuz); karede yalnız transform/opacity yazılır,
// yazı ve sınıflar değer değişince değişir. Ölçü okuma (layout) yalnız girişte ve pencere boyu değişince.
//
// Tazeleme: nişan, pusula, yön yayları her kare · hedef listesi ve pusula işaretleri paketle (10 Hz)
//           küçük harita 5 Hz (aradaki kareler tuvali kaydırır, takılma görünmez).
// Vurulan yerin üstündeki hasar sayıları sahnenin içindedir (juice.js).
import { fp, MODE, on, emit } from './state.js';
import { lx2x, ly2z, grid2x, grid2z, LX, LY } from './coords.js';
import { loadPack } from './pack.js';
import { store } from '../store.js';

const DEG = 180 / Math.PI, RAD = Math.PI / 180;
const FOE = '#ff5b43', FRIEND = '#7fe08c', OWN = '#ffd76a', WILD = '#d99bff';
const SEASONS = { spring: 'İlkbahar', summer: 'Yaz', autumn: 'Sonbahar', winter: 'Kış' };
const SEASON_PATHS = {
  spring: 'M10 17V9M10 10c0-3.5 3-6 6.5-6 0 3.8-2.5 6.5-6.5 6.5M10 12.5C10 9.5 7.2 7 3.8 7c0 3.2 2.4 5.5 6.2 5.5',
  summer: 'M10 6.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7L14 6M6 14l-1.3 1.3',
  autumn: 'M10 17.5V6M10 3l2.2 3.8 3.8-.6-2.3 3.2L15 12l-5-1.2L5 12l1.3-2.6L4 6.2l3.8.6z',
  winter: 'M10 2.5v15M3.5 6.25l13 7.5M16.5 6.25l-13 7.5M8 4l2 2 2-2M8 16l2-2 2 2',
};
const STRUCTS = { 1: 'Ahşap duvar', 2: 'Taş duvar', 3: 'Okçu kulesi', 4: 'Ateş kulesi', 5: 'Çift kule', 6: 'Mancınık', 11: 'Atlı kampı', 12: 'Okçu kampı', 13: 'Maden', 14: 'Aşevi', 15: 'Gözcü kulesi', 16: 'Oduncu', 17: 'Karakol', 99: 'Kale' };
const TIPS = [['WASD', 'Yürü'], ['Shift', 'Koş'], ['Sol / Sağ tık', 'Saldır · Kalkan'], ['F / G', 'Nara · Yarma'], ['Q', 'Beni Takip Et'], ['1-6 / R', 'Ordu Emri'], ['Tab', 'Buton İmleci'], ['ESC', 'Kuşbakışı']];
const TIPS_KEY = 'kule_fp_tips';      // kaç kez tam süre gösterildi

const FILTERS = ['all', 'infantry', 'archer', 'cavalry'];
const FILTER_LABELS = { all: 'Tümü', infantry: 'Piyade', archer: 'Okçu', cavalry: 'Atlı' };
const ARMY_ORDERS = [
  ['follow',   'Q', 'Beni Takip Et', 'Ordu sen nereye gidersen arkandan takip etsin (aç/kapat) [Q]',   'M10 2l2.6 3.4H7.4L10 2zM5.5 10.2L10 6.8l4.5 3.4-1.2 1.6L10 9.3l-3.3 2.5-1.2-1.6zm0 4.6L10 11.4l4.5 3.4-1.2 1.6L10 13.9l-3.3 2.5-1.2-1.6z'],
  ['behind',   '1', 'Arkama Diz',    'Askerleri komutanın arkasına 3-hat saf düzeninde çağır [1]',     'M10 3l3 4H7l3-4zm-6 8h12v2H4v-2zm2 4h8v2H6v-2z'],
  ['flank',    '2', 'Yanıma Diz',    'Askerleri komutanın sol ve sağ kanatlarına koruma diz [2]',      'M10 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM2.5 8h4v2.5h-4V8zm0 4h4v2.5h-4V12zm11-4h4v2.5h-4V8zm0 4h4v2.5h-4V12z'],
  ['surround', '3', 'Yanıma Çağır',  'Tüm orduyu komutanın çevresine koruma çemberinde topla [3]',     'M10 7.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM10 2v2.4M10 15.6V18M2 10h2.4M15.6 10H18M4.3 4.3l1.7 1.7M14 14l1.7 1.7M15.7 4.3L14 6M6 14l-1.7 1.7'],
  ['charge',   '4', 'Hücum!',        'Nişandaki düşmana ya da baktığın yöne taarruz emri ver [4]',     'M10 2.2l5.5 6.3H12v9.3H8V8.5H4.5L10 2.2z'],
  ['hold',     '5', 'Mevzi Tut',     'Orduyu bulunduğu yerde durdurup savunma hattı kurdur [5]',       'M10 2.2L16 4.6v4.9c0 4-2.6 6.7-6 8-3.4-1.3-6-4-6-8V4.6l6-2.4z'],
  ['reform',   'R', 'Saf Hizala',    'Dağınık orduyu bulunduğu yerde sıkı safa sok [R]',               'M3 5.5h14v2.2H3V5.5zm2 4h10v2.2H5V9.5zm-2 4h14v2.2H3v-2.2z'],
  ['retreat',  '6', 'Üsse Çekil',    'Orduyu en yakın kalene / karakoluna hızla geri çek [6]',         'M4.5 2.5h2.2v15H4.5v-15zm3 1.2H16l-2.6 3.6L16 10.9H7.5V3.7z'],
];

const COMP_DEG = 150;                 // pusulanın gösterdiği açı
const SEAM = 8;                       // şeritte 0° bu kadar içeridedir: K harfi dikiş yerinde kesilmesin
const MAP_R = 34;                     // küçük haritanın yarıçapı (m)
const MAX_FOE = 160, MAX_MARK = 48, ARCS = 4, ROWS = 6, ROW_MS = 5200;

let root, E = null, em = 10, dpr = 1;
let subs = [], resized = false, dead = false;

// Yakındaki düşmanlar (nişan için): konum ve gövde yarıçapı, metre
const foeX = new Float32Array(MAX_FOE), foeZ = new Float32Array(MAX_FOE), foeR = new Float32Array(MAX_FOE);
let foeN = 0;
// Pusula işaretleri. tür: 0 düşman, 1 dost, 2 kendi kalem, 3 müttefik kale, 4 düşman kale, 5 in
const mkX = new Float32Array(MAX_MARK), mkZ = new Float32Array(MAX_MARK), mkT = new Uint8Array(MAX_MARK);
let mkN = 0;
const bins = new Uint8Array(120);     // 3°'lik dilim başına tek birlik işareti: kalabalıkta şerit dolup taşmasın
const MARK_NAME = ['', '', 'Kalen', 'Müttefik kalesi', 'Düşman kalesi', 'Kurt ini'];

// Olay havuzları
const arcs = Array.from({ length: ARCS }, () => ({ el: null, at: -1, a: 0, k: 1 }));
const rows = Array.from({ length: ROWS }, () => ({ el: null, sw: null, txt: null, at: -1, slot: -1 }));
// Son paketlerin birim ve yapı listeleri: devrilenin adı, paketten düşmüş olsa da bulunur
const PAST = 5, past = new Array(PAST).fill(null), pastS = new Array(PAST).fill(null);
let pastI = 0;
let arcI = 0, rowI = 0, lossI = 0;

// Son yazılanlar (değişince yaz)
const last = {};
let lastYaw = NaN, marksDirty = true, mapAt = 0, mapX = 0, mapZ = 0, lastMx = NaN, lastMz = NaN, tipsUntil = 0, unlockedAt = 0;
let hudCtx = null, orderBusyUntil = 0;
const orderPayload = { order: '', filter: 'all', x: 0, y: 0, fx: 0, fy: 1 };
const orderEv = { order: '', filter: 'all', count: 0, following: true, x: 0, y: 0 };
const followCnt = { all: 0, infantry: 0, archer: 0, cavalry: 0 };

const svgIcon = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const two = (d) => `<path class="o" d="${d}"/><path class="l" d="${d}"/>`;
const ability = (id, img, key, name) => `<div class="fh-ab" data-id="${id}"><div class="m"><img src="assets/ui/${img}" alt=""><i class="cd"></i><b></b><i class="rdy"></i></div><p><kbd>${key}</kbd><span>${name}</span></p></div>`;
const orderBtn = ([id, key, label, tip, d]) => {
  const strokeOnly = id === 'surround';
  const ico = strokeOnly
    ? `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="${d}"/></svg>`
    : `<svg viewBox="0 0 20 20" fill="currentColor"><path d="${d}"/></svg>`;
  const badge = id === 'follow' ? '<em class="fh-ord-cnt">0</em>' : '';
  return `<button type="button" class="fh-ord fh-ord-${id}" data-ord="${id}" title="${tip}"><kbd>${key}</kbd>${badge}<i>${ico}</i><span>${label}</span></button>`;
};
const filterChip = (f) => `<button type="button" class="fh-flt${f === 'all' ? ' on' : ''}" data-flt="${f}"><span>${FILTER_LABELS[f]}</span><b>0</b></button>`;
const HTML = `
<div class="fh-arcs fh-mid">${'<svg class="fh-arc" viewBox="-100 -100 200 200"><path d="M-40 -80.6A90 90 0 0 1 40 -80.6A300 300 0 0 0 -40 -80.6Z" fill="#f0432b" stroke="#2a0906" stroke-width="1" stroke-linejoin="round"/></svg>'.repeat(ARCS)}</div>
<div class="fh-mid">
  <svg class="fh-ret" viewBox="-40 -40 80 80">
    <g class="t">${two('M0 -20V-11M0 20V11M-20 0H-11M20 0H11')}</g>
    <g class="sh">${two('M-19 -15C-12 -15 -5 -17 0 -21C5 -17 12 -15 19 -15C19 4 12 15 0 22C-12 15 -19 4 -19 -15Z')}</g>
    <circle class="dot" r="2.2"/>
  </svg>
  <svg class="fh-x" viewBox="-40 -40 80 80">${two('M-19 -19L-9 -9M19 -19L9 -9M-19 19L-9 9M19 19L9 9')}</svg>
  <svg class="fh-par" viewBox="-40 -40 80 80"><circle r="26"/><path d="M0 -38V-31M0 38V31M-38 0H-31M38 0H31M-27 -27L-22 -22M27 -27L22 -22M-27 27L-22 22M27 27L22 22"/></svg>
  <div class="fh-pips"><i></i><i></i><i></i></div>
  <div class="fh-word"></div>
</div>
<div class="fh-comp plate"></div>
<div class="fh-tl">
  <div class="fh-clock plate"><i></i><span></span><b></b></div>
  <button type="button" class="fh-exit"><span>Kuşbakışı</span><kbd>ESC</kbd></button>
</div>
<div class="fh-map"><canvas></canvas><svg viewBox="-50 -50 100 100"><path d="M0 0L-30 -46A55 55 0 0 1 30 -46Z" fill="#fff3cf" opacity=".2"/><path d="M0 -12L8 9L0 4.5L-8 9Z" fill="#fff8e2" stroke="#16100a" stroke-width="2" stroke-linejoin="round"/></svg></div>
<div class="fh-rim"><i>K</i></div>
<div class="fh-feed">${'<div><i></i><span></span></div>'.repeat(ROWS)}</div>
<div class="fh-life">
  <div class="fh-face"><img src="assets/icons/helmet.png" alt=""></div>
  <div class="fh-bars">
    <div class="fh-bar fh-hp"><i class="ghost"></i><i class="fill"></i><span></span></div>
    <div class="fh-bar fh-stm"><i class="fill"></i><i class="nope"></i></div>
  </div>
</div>
<div class="fh-loss"><b></b><b></b><b></b></div>
<div class="fh-army" aria-label="Ordu Komutası">
  <div class="fh-army-top">
    <div class="fh-flts" role="group" aria-label="Birlik Sınıfı">${FILTERS.map(filterChip).join('')}<kbd class="fh-flt-key" title="Birlik sınıfı değiştir [T]">T</kbd></div>
    <div class="fh-tac-hint"><kbd>TAB</kbd><span>İmleç</span></div>
  </div>
  <div class="fh-ords">${ARMY_ORDERS.map(orderBtn).join('')}</div>
</div>
<div class="fh-abs">${ability('warcry', 'btn_horn.webp', 'F', 'Nara')}${ability('breach', 'btn_attack.webp', 'G', 'Yarma')}</div>
<div class="fh-tips">${TIPS.map(([k, t]) => `<span><kbd>${k}</kbd><em>${t}</em></span>`).join('')}</div>
<div class="fh-lock"><div class="plate"><b>Devam etmek için tıkla</b><span>Savaş sürüyor. Ordu butonlarına tıklayabilir ya da 1-6 tuşlarını kullanabilirsin · ESC Kuşbakışı.</span></div></div>`;

// ---------------------------------------------------------------- yardımcılar

const text = (key, el, v) => { if (last[key] !== v) { last[key] = v; el.textContent = v; } };
const cls = (key, el, name, v) => { if (last[key] !== v) { last[key] = v; el.classList.toggle(name, v); } };
/** Çubuk doluluğu: 1/400 adımla, değişince */
function bar(key, el, v) {
  const q = Math.round(Math.max(0, Math.min(1, v)) * 400);
  if (last[key] === q) return;
  last[key] = q;
  el.style.transform = `scaleX(${q / 400})`;
}

/** Yeniden oynatılan tek animasyon nesnesi (sınıf sil-ekle hilesi reflow ister, bu istemez) */
function anim(el, frames, duration, easing = 'ease-out') {
  const a = el.animate(frames, { duration, easing });
  a.cancel();
  return { play() { a.cancel(); a.play(); }, stop() { a.cancel(); } };
}

/** 0 düşman, 1 dost, 2 ben */
function side(owner) {
  if (owner === store.myPlayerId) return 2;
  if (!owner || owner === 'wild') return 0;
  const me = store.players[store.myPlayerId], p = store.players[owner];
  return me && p && me.teamId && me.teamId === p.teamId ? 1 : 0;
}

/** Yapının vuruş yarıçapı (m) ve merkez kayması: sunucudaki structRadius / structCenter ile aynı */
const structRadius = (code) => (code === 99 ? 23 : code >= 11 ? 15.5 : 9.5) / LX;
const structShift = (code) => (code >= 11 && code !== 99 ? 0.5 : 0);

// ---------------------------------------------------------------- çizim: simgeler, pusula, harita

const P = {
  foe: new Path2D('M-5 -4.5H5L0 5Z'),
  friend: new Path2D('M0 -3.5A3.5 3.5 0 1 0 0 3.5A3.5 3.5 0 1 0 0 -3.5Z'),
  castle: new Path2D('M-8 8V-7H-4.5V-4H-1.8V-7H1.8V-4H4.5V-7H8V8H2.5V3A2.5 2.5 0 0 0 -2.5 3V8Z'),
  den: new Path2D('M-8 7C-8 -1 -5 -7 0 -7C5 -7 8 -1 8 7H5L3 1L1 7H-1L-3 1L-5 7Z'),
};
const COLORS = [FOE, FRIEND, OWN, FRIEND, FOE, WILD];
const SHAPES = [P.foe, P.friend, P.castle, P.castle, P.castle, P.den];

function icon(g, type, x, y, k) {
  g.setTransform(k, 0, 0, k, x, y);
  g.lineWidth = 2.4;
  g.stroke(SHAPES[type]);
  g.fillStyle = COLORS[type];
  g.fill(SHAPES[type]);
}

const comp = { cv: null, g: null, strip: null, w: 0, h: 0, ppd: 0 };

/** 360°'lik şerit bir kez çizilir; karede yalnız kaydırılarak kopyalanır */
function buildCompass() {
  const w = Math.round(comp.cv.clientWidth * dpr), h = Math.round(comp.cv.clientHeight * dpr);
  const ppd = w / COMP_DEG, s = comp.strip;
  comp.cv.width = w; comp.cv.height = h;
  comp.w = w; comp.h = h; comp.ppd = ppd;
  s.width = Math.round(ppd * 360); s.height = h;
  const g = s.getContext('2d'), names = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 5) {
    const x = (d + SEAM) * ppd;
    if (d % 45 === 0) {
      const main = d % 90 === 0;
      g.font = `800 ${h * (main ? 0.42 : 0.3)}px "Alegreya SC", Georgia, serif`;
      g.fillStyle = d === 0 ? '#ffb3a1' : main ? '#fff3cf' : '#d5c08a';
      g.fillText(names[d / 45], x, h * 0.3);
    } else {
      g.fillStyle = d % 15 === 0 ? 'rgba(244,235,212,.75)' : 'rgba(244,235,212,.32)';
      g.fillRect(x - dpr / 2, h * 0.2, Math.max(1, dpr), h * (d % 15 === 0 ? 0.24 : 0.14));
    }
  }
  lastYaw = NaN;
}

const heading = () => { const h = (-fp.p.yaw * DEG) % 360; return h < 0 ? h + 360 : h; };   // saat yönünde, 0 = kuzey (-Z)

function drawCompass() {
  const { g, w, h, ppd } = comp, hd = heading(), sw = comp.strip.width;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  let x = w / 2 - (hd + SEAM) * ppd;
  while (x > 0) x -= sw;
  for (; x < w; x += sw) g.drawImage(comp.strip, x, 0);
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(8,13,19,.85)';
  const px = fp.p.x, pz = fp.p.z, k = h / 46;
  bins.fill(0);
  let aim = -1, aimD = 0, aimA = 4;
  for (let i = mkN - 1; i >= 0; i--) {          // birlikler listenin sonunda: kale ve in simgeleri üstte kalır
    const dx = mkX[i] - px, dz = mkZ[i] - pz, t = mkT[i];
    let a = Math.atan2(dx, -dz) * DEG - hd;
    a -= Math.round(a / 360) * 360;
    const d = Math.hypot(dx, dz);
    if (t >= 2 && Math.abs(a) < aimA && d > 5) { aim = i; aimD = d; aimA = Math.abs(a); }
    if (Math.abs(a) > COMP_DEG / 2) continue;
    if (t < 2) {
      const b = ((a + 180) / 3) | 0;
      if (bins[b]) continue;
      bins[b] = 1;
    }
    const near = t < 2 ? Math.max(0.35, 1.15 - d / 45) : 1;
    g.globalAlpha = Math.min(1, near) * Math.min(1, (COMP_DEG / 2 - Math.abs(a)) / 14);
    icon(g, t, w / 2 + a * ppd, h * 0.76, k * (t < 2 ? 0.75 + 0.4 * near : 1));
  }
  g.globalAlpha = 1;
  cls('aimOn', E.aim, 'on', aim >= 0);
  if (aim >= 0) { const m = Math.round(aimD), key = mkT[aim] * 10000 + m; if (last.aim !== key) { last.aim = key; E.aim.textContent = `${MARK_NAME[mkT[aim]]} · ${m} m`; } }
}

const map = { g: null, size: 0, base: null, shade: null, meta: null, season: '', loading: '', ppm: 1 };

/** Harita zemini: seçili mevsimin tepeden görüntüsü küçültülüp denizle birleştirilir (çözme ana iş parçacığı dışında) */
async function loadMap(season) {
  const id = store.mapId, key = `${id}_${season}`;
  if (map.loading === key) return;
  map.loading = key;
  const pack = await loadPack(`assets/fp/map_${id}.kfp`), M = pack.meta;
  const blob = await fetch(`assets/fp/map_${key}.webp`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`map_${key}.webp: ${r.status}`))));
  const w = Math.round((M.x1 - M.x0) * 5), h = Math.round((M.z1 - M.z0) * 5);        // 5 px/m
  const bmp = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  if (dead || map.loading !== key) { bmp.close(); return; }
  if (!map.shade) map.shade = seaMask(pack, w, h);
  const cv = map.base || document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.filter = season === 'winter' ? 'brightness(.94) contrast(1.15)' : season === 'frost' ? 'brightness(1.2)' : 'brightness(1.55) contrast(.92)';   // kar zaten parlak
  g.drawImage(bmp, 0, 0);
  g.filter = 'none';
  g.drawImage(map.shade, 0, 0, w, h);
  bmp.close();
  map.meta = M; map.base = cv;
  mapAt = 0;
}

/** Su altında kalan hücreler deniz rengi, kıyıda ince açık çizgi */
function seaMask({ meta: M, get }) {
  const hgt = get('height'), cv = document.createElement('canvas'), n = M.cols, m = M.rows, lvl = M.waterY * M.hScale;
  cv.width = n; cv.height = m;
  const g = cv.getContext('2d'), im = g.createImageData(n, m), d = im.data;
  for (let i = 0; i < n * m; i++) {
    const deep = (lvl - hgt[i]) / M.hScale;
    if (deep <= 0) continue;
    const o = i * 4, k = Math.min(1, deep / 1.5);
    d[o] = 62 - 34 * k; d[o + 1] = 116 - 52 * k; d[o + 2] = 142 - 52 * k; d[o + 3] = 170 + 85 * k;
  }
  g.putImageData(im, 0, 0);
  return cv;
}

function drawMap() {
  const g = map.g, S = map.size, k = map.ppm, px = fp.p.x, pz = fp.p.z, half = S / 2, R = half / k;
  mapX = px; mapZ = pz;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1c4050';
  g.fillRect(0, 0, S, S);
  if (map.base) {
    const M = map.meta, w = (M.x1 - M.x0) * k, h = (M.z1 - M.z0) * k;
    g.drawImage(map.base, half + (M.x0 - px) * k, half + (M.z0 - pz) * k, w, h);
  }
  const st = store.structures, us = store.units;
  for (let i = 0; i < st.length; i++) {
    const s = st[i], c = s.code, o = structShift(c);
    const x = grid2x(s.gx + o, s.gy + o) - px, z = grid2z(s.gx + o, s.gy + o) - pz;
    if (c === 99 || x > R || x < -R || z > R || z < -R) continue;
    const a = (c <= 2 ? 0.9 : c <= 6 ? 1.5 : 2) * k;
    g.fillStyle = '#0d1319';
    g.fillRect(half + x * k - a / 2 - dpr, half + z * k - a / 2 - dpr, a + 2 * dpr, a + 2 * dpr);
    g.fillStyle = store.players[s.ownerId]?.color || '#9a9a9a';
    g.fillRect(half + x * k - a / 2, half + z * k - a / 2, a, a);
  }
  // Birlikler: önce dost, sonra düşman (düşman üstte kalır)
  for (let pass = 1; pass >= 0; pass--) {
    g.beginPath();
    for (let i = 0; i < us.length; i++) {
      const u = us[i];
      if (u.id === fp.heroId || (side(u.o) > 0 ? 1 : 0) !== pass) continue;
      const x = lx2x(u.x) - px, z = ly2z(u.y) - pz;
      if (x > R || x < -R || z > R || z < -R) continue;
      const cx = half + x * k, cy = half + z * k, r = (u.t === 'commander' ? 3.4 : 2.2) * dpr * em / 10;
      g.moveTo(cx + r, cy);
      g.arc(cx, cy, r, 0, 6.284);
    }
    g.lineWidth = 2 * dpr; g.strokeStyle = 'rgba(8,13,19,.8)'; g.stroke();
    g.fillStyle = pass ? FRIEND : FOE; g.fill();
  }
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,13,19,.9)';
  const ik = dpr * em / 10;
  // Kaleler ve inler: harita dışındaysa kenara yapışır
  for (let i = 0; i < mkN; i++) {
    if (mkT[i] < 2) continue;
    let x = (mkX[i] - px) * k, z = (mkZ[i] - pz) * k;
    const d = Math.hypot(x, z), lim = MAP_R * k * 0.86, out = d > lim;
    if (out) { if (mkT[i] !== 2) continue; x *= lim / d; z *= lim / d; }     // yalnız kendi kalen kenarda gösterilir
    icon(g, mkT[i], half + x, half + z, ik * (out ? 0.8 : 1));
  }
}

// ---------------------------------------------------------------- olaylar

function addRow(color, msg) {
  const r = rows[rowI];
  rowI = (rowI + 1) % ROWS;
  for (let i = 0; i < ROWS; i++) if (rows[i] !== r && rows[i].slot >= 0) place(rows[i], rows[i].slot + 1);
  r.at = fp.now;
  r.sw.style.background = color;
  r.txt.textContent = msg;
  place(r, 0);
}

function place(r, slot) {
  r.slot = slot < ROWS ? slot : -1;
  r.el.style.transform = `translate3d(0,${Math.min(slot, ROWS) * 2.6}em,0)`;
  r.el.style.opacity = r.slot < 0 ? '0' : '1';
}

function fallen(list, id) {
  for (let n = 0; n < PAST; n++) {
    const l = list[(pastI - n + PAST) % PAST];
    for (let i = 0; l && i < l.length; i++) if (l[i].id === id) return l[i];
  }
  return null;
}

/** k.kind: 'u' birim, 's' yapı, 'd' kurt ini */
function onKill(k) {
  E.x.classList.add('kill');
  E.xAnim.play();
  if (k.kind === 'd') return addRow(WILD, 'Kurt ini dağıtıldı');
  const o = k.kind === 's' ? fallen(pastS, k.id) : fallen(past, k.id);
  if (k.kind === 's') addRow(store.players[o?.ownerId]?.color || WILD, `${STRUCTS[o?.code] || 'Yapı'} yıkıldı`);
  else addRow(store.players[o?.o]?.color || WILD, `${store.unitStats?.[o?.t]?.label || 'Düşman'} devrildi`);
}

function onHit(h) {
  if (!h.kill) E.x.classList.remove('kill');
  E.xAnim.play();
}

function onHurt(h) {
  const a = arcs[arcI];
  arcI = (arcI + 1) % ARCS;
  if (h.dirX || h.dirZ) { a.at = fp.now; a.a = Math.atan2(h.dirX, -h.dirZ); a.k = Math.min(1, 0.6 + h.dmg / 80); }
  if (h.dmg < 0.5) return;
  const n = E.loss[lossI];
  n.el.textContent = `−${Math.round(h.dmg)}`;
  n.a.play();
  lossI = (lossI + 1) % E.loss.length;
}

function word(msg) {
  if (typeof msg !== 'string' || !msg) return;
  text('word', E.word, msg);
  E.wordAnim.play();
}

function onMode(m) {
  root.classList.toggle('on', m === MODE.FPS);
  if (m !== MODE.FPS) return;
  let seen = 0;
  try { seen = Number(localStorage.getItem(TIPS_KEY)) || 0; localStorage.setItem(TIPS_KEY, seen + 1); } catch { /* gizli pencere */ }
  tipsUntil = performance.now() + (seen < 3 ? 9000 : 3500);
}

function measure() {
  em = parseFloat(getComputedStyle(root).fontSize) || 10;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  buildCompass();
  map.size = Math.round(20 * em * dpr);
  E.mapCv.width = E.mapCv.height = map.size;
  map.ppm = 8.5 * em * dpr / MAP_R;       // 17 em çap = 2 × MAP_R
  mapAt = 0; lastMx = NaN;
  resized = false;
}

const onResize = () => { resized = true; };

// ---------------------------------------------------------------- kare

/** Bir vuruş uzağında, nişanın önünde düşman var mı (sunucunun koni kuralıyla aynı: gövde payı açıya da eklenir) */
function foeInReach() {
  const A = fp.cfg?.combat?.swings?.[0];
  if (!A) return false;
  const fx = -Math.sin(fp.p.yaw), fz = -Math.cos(fp.p.yaw);
  for (let i = 0; i < foeN; i++) {
    const dx = foeX[i] - fp.p.x, dz = foeZ[i] - fp.p.z, d = Math.hypot(dx, dz);
    if (d - foeR[i] > A.reach) continue;
    if (d < 0.3 || Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) < A.cone * RAD / 2 + Math.asin(Math.min(1, foeR[i] / d))) return true;
  }
  return false;
}

function updateAbility(a, left) {
  const ab = store.config?.heroAbilities?.commander?.[a.id], cd = ab?.cd || 30;
  const q = left > 0 ? Math.ceil(left / cd * 120) : 0;
  if (a.q !== q) {
    if (a.q > 0 && q === 0) a.ready.play();
    a.q = q;
    a.cd.style.setProperty('--cd', q / 120);
    a.el.classList.toggle('cool', q > 0);
  }
  const s = left > 0 ? Math.ceil(left) : 0;
  if (a.s !== s) { a.s = s; a.num.textContent = s || ''; }
  const hot = left > 0 && cd - left < (ab?.dur || 0);
  if (a.hot !== hot) { a.hot = hot; a.el.classList.toggle('hot', hot); }
}

function syncFollowBtn() {
  const fb = E?.followBtn;
  if (!fb) return;
  const cnt = followCnt[fp.army.filter] || 0;
  const active = cnt > 0;
  cls('followOn', fb.el, 'following', active);
  text('followLbl', fb.lbl, active ? 'Takipte' : 'Beni Takip Et');
  if (active) text('followCnt', fb.cnt, String(cnt));
}

function setArmyFilter(next) {
  if (!FILTER_LABELS[next]) return;
  fp.army.filter = next;
  if (!E?.flts) return;
  for (let i = 0; i < E.flts.length; i++) {
    E.flts[i].el.classList.toggle('on', E.flts[i].id === next);
  }
  syncFollowBtn();
}

function cycleArmyFilter() {
  const cur = FILTERS.indexOf(fp.army.filter);
  const next = FILTERS[(cur + 1) % FILTERS.length];
  setArmyFilter(next);
  word(`Birlik: ${FILTER_LABELS[next]}`);
}

function sendArmyOrder(order) {
  if (!hudCtx?.socket || fp.mode !== MODE.FPS) return;
  const now = performance.now();
  if (now < orderBusyUntil) return;
  orderBusyUntil = now + 135;

  const p = fp.p;
  const fxRaw = -Math.sin(p.yaw) * LX, fyRaw = -Math.cos(p.yaw) * LY;
  const fl = Math.hypot(fxRaw, fyRaw) || 1;
  const usedFilter = fp.army.filter;
  orderPayload.order = order;
  orderPayload.filter = usedFilter;
  orderPayload.x = Math.round(p.x * LX * 10) / 10;
  orderPayload.y = Math.round(p.z * LY * 10) / 10;
  orderPayload.fx = Math.round((fxRaw / fl) * 1000) / 1000;
  orderPayload.fy = Math.round((fyRaw / fl) * 1000) / 1000;

  if (E?.ords) {
    for (let i = 0; i < E.ords.length; i++) {
      if (E.ords[i].id === order) E.ords[i].pulse.play();
    }
  }

  hudCtx.socket.emit('continent:heroOrder', orderPayload, (res) => {
    if (fp.mode === MODE.RTS) return;
    if (res?.error) {
      emit('denied', res.error);
      return;
    }
    fp.army.lastOrder = order;
    fp.army.lastAt = performance.now();
    if (order === 'follow') {
      const cnt = res.following ? (res.count || 0) : 0;
      if (usedFilter === 'all') {
        followCnt.all = cnt;
        if (!res.following) followCnt.infantry = followCnt.archer = followCnt.cavalry = 0;
      } else {
        const diff = cnt - (followCnt[usedFilter] || 0);
        followCnt[usedFilter] = cnt;
        followCnt.all = Math.max(0, followCnt.all + diff);
      }
      syncFollowBtn();
    } else {
      if (usedFilter === 'all') followCnt.all = followCnt.infantry = followCnt.archer = followCnt.cavalry = 0;
      else {
        followCnt.all = Math.max(0, followCnt.all - (followCnt[usedFilter] || 0));
        followCnt[usedFilter] = 0;
      }
      syncFollowBtn();
    }
    if (E?.ords) {
      for (let i = 0; i < E.ords.length; i++) {
        E.ords[i].el.classList.toggle('act', E.ords[i].id === order && (order !== 'follow' || !!res.following));
      }
    }
    const fltPrefix = usedFilter === 'all' ? '' : `${FILTER_LABELS[usedFilter]} · `;
    const msg = `${fltPrefix}${res.label || 'Emir verildi'} (${res.count})`;
    word(msg);
    addRow(OWN, msg);
    orderEv.order = order;
    orderEv.filter = usedFilter;
    orderEv.count = res.count || 0;
    orderEv.following = res.following !== false;
    orderEv.x = res.x ?? orderPayload.x;
    orderEv.y = res.y ?? orderPayload.y;
    emit('armyOrder', orderEv);
  });
}

export default {
  name: 'hud',

  async init(ctx) {
    hudCtx = ctx;
    dead = false;
    root = document.createElement('div');
    root.className = 'fh';
    root.innerHTML = HTML;
    const $ = (s) => root.querySelector(s), all = (s) => [...root.querySelectorAll(s)];
    E = {
      comp: $('.fh-comp'), aim: null, clock: $('.fh-clock'), emblem: $('.fh-clock i'), season: $('.fh-clock span'), time: $('.fh-clock b'),
      ret: $('.fh-ret'), x: $('.fh-x'), pips: $('.fh-pips'), pip: all('.fh-pips i'), word: $('.fh-word'),
      mapCv: $('.fh-map canvas'), cone: $('.fh-map svg'),
      hp: $('.fh-hp'), hpFill: $('.fh-hp .fill'), hpGhost: $('.fh-hp .ghost'), hpText: $('.fh-hp span'),
      stm: $('.fh-stm'), stmFill: $('.fh-stm .fill'), tips: $('.fh-tips'), lock: $('.fh-lock'),
      army: $('.fh-army'),
      flts: all('.fh-flt').map((el) => ({ el, id: el.dataset.flt, num: el.querySelector('b'), lastN: -1 })),
      ords: all('.fh-ord').map((el) => ({
        el, id: el.dataset.ord,
        pulse: anim(el, [{ transform: 'scale(.93)' }, { transform: 'scale(1.05)', offset: 0.45 }, { transform: 'none' }], 240),
      })),
      followBtn: {
        el: $('.fh-ord-follow'),
        lbl: $('.fh-ord-follow span'),
        cnt: $('.fh-ord-follow .fh-ord-cnt'),
      },
    };
    comp.cv = document.createElement('canvas');
    comp.g = comp.cv.getContext('2d');
    comp.strip = document.createElement('canvas');
    E.aim = document.createElement('div');
    E.aim.className = 'fh-aim';
    E.comp.append(comp.cv, E.aim);
    map.g = E.mapCv.getContext('2d', { alpha: false });

    E.xAnim = anim(E.x, [{ opacity: 1, transform: 'scale(1.35)' }, { opacity: 1, transform: 'scale(.95)', offset: 0.25 }, { opacity: 1, transform: 'scale(1)', offset: 0.6 }, { opacity: 0, transform: 'scale(1)' }], 420);
    E.parAnim = anim($('.fh-par'), [{ opacity: 1, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.35 }, { opacity: 0, transform: 'scale(1.5)' }], 520);
    E.wordAnim = anim(E.word, [{ opacity: 0, transform: 'translateY(.4em)' }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.7 }, { opacity: 0, transform: 'none' }], 1100, 'linear');
    E.nopeAnim = anim($('.fh-stm .nope'), [{ opacity: 1 }, { opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], 500, 'linear');
    E.loss = all('.fh-loss b').map((el) => ({ el, a: anim(el, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 1, offset: 0.5 }, { opacity: 0, transform: 'translateY(-2.2em)' }], 1100) }));
    E.abs = all('.fh-ab').map((el) => ({
      el, id: el.dataset.id, cd: el.querySelector('.cd'), num: el.querySelector('b'), q: 0, s: 0, hot: false,
      ready: anim(el.querySelector('.rdy'), [{ opacity: 1, transform: 'scale(.9)' }, { opacity: 0, transform: 'scale(1.3)' }], 600),
    }));
    all('.fh-arc').forEach((el, i) => { arcs[i].el = el; arcs[i].at = -1; });
    all('.fh-feed div').forEach((el, i) => { const r = rows[i]; r.el = el; r.sw = el.firstChild; r.txt = el.lastChild; r.at = r.slot = -1; });
    for (const k in last) delete last[k];

    const btn = $('.fh-exit');
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => { e.stopPropagation(); ctx.exitFp('düğme'); });

    E.army.addEventListener('mousedown', (e) => e.stopPropagation());
    E.army.addEventListener('pointerdown', (e) => e.stopPropagation());
    E.army.addEventListener('click', (e) => {
      e.stopPropagation();
      const fltBtn = e.target.closest('[data-flt]');
      if (fltBtn) {
        setArmyFilter(fltBtn.dataset.flt);
        fltBtn.blur?.();
        return;
      }
      const ordBtn = e.target.closest('[data-ord]');
      if (ordBtn) {
        sendArmyOrder(ordBtn.dataset.ord);
        ordBtn.blur?.();
      }
    });

    for (let i = 0; i < E.abs.length; i++) {
      const abEl = E.abs[i].el;
      abEl.addEventListener('mousedown', (e) => e.stopPropagation());
      abEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      abEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (E.abs[i].id === 'warcry') fp.in.warcryEdge = true;
        else if (E.abs[i].id === 'breach') fp.in.breachEdge = true;
        abEl.blur?.();
      });
    }

    ctx.hudRoot.append(root);
    // Yazı tipi gelmeden şeride harf çizilirse yedek tiple kalır; çevrimdışıyken beklemeden sürer
    await Promise.race([document.fonts.load('800 20px "Alegreya SC"').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    if (dead) return;
    measure();
    loadMap(ctx.season).catch((e) => console.warn('[fp] küçük harita zemini yok:', e.message));
  },

  /** İlk görünüşteki boyama (yazı tipi, simge, süzgeç) dalışın sonunda ~80 ms sürüyordu: görünmez denecek saydamlıkta bir kez çizdir */
  async warm(ctx) {
    if (fp.mode !== MODE.RTS) return;
    const h = ctx.hudRoot, frame = () => new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(r)));
    h.inert = true;
    h.style.cssText += ';visibility:visible;opacity:.004';
    root.classList.add('on');
    for (let i = 0; i < 4 && fp.mode === MODE.RTS; i++) await frame();
    h.inert = false;
    h.style.opacity = '';
    if (fp.mode === MODE.RTS) { h.style.visibility = 'hidden'; root.classList.remove('on'); }
  },

  enter(ctx) {
    hudCtx = ctx;
    root.classList.remove('on');
    foeN = mkN = 0;
    mapAt = 0; marksDirty = true; tipsUntil = 0; unlockedAt = 0; orderBusyUntil = 0;
    fp.army.lastOrder = ''; fp.army.lastAt = 0;
    followCnt.all = followCnt.infantry = followCnt.archer = followCnt.cavalry = 0;
    setArmyFilter('all');
    if (E?.ords) for (let i = 0; i < E.ords.length; i++) E.ords[i].el.classList.remove('act');
    for (const a of arcs) { a.at = -1; a.el.style.opacity = '0'; }
    for (const r of rows) { r.at = r.slot = -1; r.el.style.opacity = '0'; }
    cls('tips', E.tips, 'on', false);
    measure();
    window.addEventListener('resize', onResize);
    subs = [
      on('mode', onMode), on('hit', onHit), on('kill', onKill), on('hurt', onHurt),
      on('parry', () => { E.parAnim.play(); word('Savuşturma!'); }),
      on('exhausted', () => { E.nopeAnim.play(); word('Nefesin tükendi'); }),
      on('denied', word),
    ];
  },

  onSeason(ctx) { loadMap(ctx.season).catch(() => {}); },

  onState() {
    // Yakındaki hedefler ve pusula işaretleri
    const us = store.units, st = store.structures, dens = store.wolfDens || [], px = fp.p.x, pz = fp.p.z;
    const pad = fp.cfg?.combat?.bodyPad || 0;
    pastI = (pastI + 1) % PAST;
    past[pastI] = us; pastS[pastI] = st;
    foeN = mkN = 0;
    for (let i = 0; i < dens.length; i++) {
      const d = dens[i];
      if (!d.alive) continue;
      mark(lx2x(d.wx), ly2z(d.wy), 5);
      foe(lx2x(d.wx), ly2z(d.wy), (fp.cfg?.push?.den ?? 28) / LX, px, pz);
    }
    for (let i = 0; i < st.length; i++) {
      const s = st[i], c = s.code, o = structShift(c), x = grid2x(s.gx + o, s.gy + o), z = grid2z(s.gx + o, s.gy + o);
      const w = side(s.ownerId);
      if (c === 99) mark(x, z, w === 2 ? 2 : w === 1 ? 3 : 4);
      if (w === 0) foe(x, z, structRadius(c), px, pz);
    }
    let nInf = 0, nArc = 0, nCav = 0, nNear = 0, fInf = 0, fArc = 0, fCav = 0;
    for (let i = 0; i < us.length; i++) {
      const u = us[i];
      if (u.id === fp.heroId || u.hp <= 0) continue;
      const x = lx2x(u.x), z = ly2z(u.y), w = side(u.o), d = Math.hypot(x - px, z - pz);
      if (w === 2 && u.t !== 'commander') {
        if (u.t === 'archer') { nArc++; if (u.fl) fArc++; }
        else if (u.t === 'knight') { nCav++; if (u.fl) fCav++; }
        else { nInf++; if (u.fl) fInf++; }
        if (d < 18) nNear++;
      }
      if (w === 0) foe(x, z, pad, px, pz);
      if (d < (w === 0 ? 45 : 22)) mark(x, z, w === 0 ? 0 : 1);
    }
    const nAll = nInf + nArc + nCav;
    followCnt.infantry = fInf; followCnt.archer = fArc; followCnt.cavalry = fCav; followCnt.all = fInf + fArc + fCav;
    syncFollowBtn();
    fp.army.total = nAll; fp.army.infantry = nInf; fp.army.archer = nArc; fp.army.cavalry = nCav; fp.army.nearby = nNear;
    for (let i = 0; i < E.flts.length; i++) {
      const f = E.flts[i];
      const cnt = f.id === 'infantry' ? nInf : f.id === 'archer' ? nArc : f.id === 'cavalry' ? nCav : nAll;
      if (f.lastN !== cnt) {
        f.lastN = cnt;
        f.num.textContent = cnt;
        f.el.classList.toggle('empty', cnt === 0);
      }
    }
    cls('armyEmpty', E.army, 'empty', nAll === 0);
    marksDirty = true;

    // Can, süre, mevsim
    const hp = Math.max(0, fp.p.hp), r = hp / Math.max(1, fp.p.maxHp);
    bar('hp', E.hpFill, r);
    bar('ghost', E.hpGhost, r);
    cls('low', E.hp, 'low', r < 0.28);
    cls('mid', E.hp, 'mid', r >= 0.28 && r < 0.55);
    const hk = Math.ceil(hp) * 10000 + Math.ceil(fp.p.maxHp);
    if (last.hk !== hk) { last.hk = hk; E.hpText.textContent = `${Math.ceil(hp)} / ${Math.ceil(fp.p.maxHp)}`; }
    const left = Math.max(0, Math.ceil(store.timeLeft ?? 0));
    if (last.sec !== left) { last.sec = left; E.time.textContent = `${String((left / 60) | 0).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`; }
    if (last.season !== store.season) {
      last.season = store.season;
      E.season.textContent = SEASONS[store.season] || '';
      E.emblem.className = `s-${store.season}`;
      E.emblem.innerHTML = svgIcon(SEASON_PATHS[store.season] || SEASON_PATHS.spring);
    }
    cls('finale', E.clock, 'finale', !!store.finale);
  },

  update() {
    if (resized) measure();
    const now = fp.now, p = fp.p, c = fp.c;

    // Pusula: yalnız bakış dönünce ya da işaretler yenilenince
    if (marksDirty || Math.abs(p.yaw - lastYaw) > 0.0009) { lastYaw = p.yaw; marksDirty = false; drawCompass(); }

    // Küçük harita: 5 Hz çizim, aradaki kareler kaydırma
    if (now - mapAt > 200 || !mapAt) { mapAt = now; drawMap(); }
    const mx = Math.round((mapX - p.x) * map.ppm / dpr * 4) / 4, mz = Math.round((mapZ - p.z) * map.ppm / dpr * 4) / 4;
    if (mx !== lastMx || mz !== lastMz) { lastMx = mx; lastMz = mz; E.mapCv.style.transform = `translate3d(${mx}px,${mz}px,0)`; }
    const deg = Math.round(-p.yaw * DEG * 5) / 5;
    if (last.cone !== deg) { last.cone = deg; E.cone.style.transform = `rotate(${deg}deg)`; }

    // Nişan
    cls('guard', E.ret, 'guard', c.block);
    cls('foe', E.ret, 'foe', foeInReach());
    const step = c.swing;
    cls('pipsOn', E.pips, 'on', step > 0 || now < c.swingAt + c.swingDur + 350);
    if (step && last.step !== step) {
      last.step = step;
      E.pips.classList.toggle('heavy', step === 4);
      for (let i = 0; i < 3; i++) E.pip[i].classList.toggle('lit', i < step);
    }

    bar('stm', E.stmFill, p.stamina / (p.staminaMax || 100));
    cls('stmLow', E.stm, 'low', p.stamina < (fp.cfg?.stamina?.recover ?? 22));
    for (let i = 0; i < E.abs.length; i++) updateAbility(E.abs[i], E.abs[i].id === 'warcry' ? c.cdWarcry : c.cdBreach);

    // Hasar yönü yayları: dünyadaki yöne bağlı kalır, oyuncu dönünce kayar
    for (let i = 0; i < ARCS; i++) {
      const a = arcs[i];
      if (a.at < 0) continue;
      const t = (now - a.at) / 1300;
      if (t >= 1) { a.at = -1; a.el.style.opacity = '0'; continue; }
      a.el.style.opacity = (a.k * Math.min(1, 1.6 * (1 - t))).toFixed(2);
      a.el.style.transform = `rotate(${((a.a + p.yaw) * DEG).toFixed(1)}deg)`;
    }

    for (let i = 0; i < ROWS; i++) if (rows[i].slot >= 0 && now - rows[i].at > ROW_MS) { rows[i].slot = -1; rows[i].el.style.opacity = '0'; }

    // Klavye ordu emri / sınıf süzgeci kısayolları (1-6, R, T)
    if (fp.mode === MODE.FPS) {
      if (fp.in.filterCycleEdge) { fp.in.filterCycleEdge = false; cycleArmyFilter(); }
      if (fp.in.orderEdge) { const ord = fp.in.orderEdge; fp.in.orderEdge = ''; sendArmyOrder(ord); }
    }

    // İpuçları, taktik imleç modu ve kaybolan fare kilidi
    const fps = fp.mode === MODE.FPS;
    const tac = fps && !!fp.in.tactical;
    cls('tactical', root, 'tactical', tac);
    cls('tips', E.tips, 'on', fps && !tac && now < tipsUntil);
    if (!fps || fp.in.active) unlockedAt = 0; else if (!unlockedAt) unlockedAt = now;
    const locked = !tac && unlockedAt > 0 && now - unlockedAt > 350;
    cls('lock', E.lock, 'on', locked);
    cls('locked', root, 'locked', locked);
  },

  exit() {
    past.fill(null); pastS.fill(null);
    for (const off of subs) off();
    subs = [];
    window.removeEventListener('resize', onResize);
  },

  dispose() {
    dead = true;
    root?.remove();
    for (const o of [comp.cv, comp.strip, map.base, map.shade, E?.mapCv]) if (o) o.width = o.height = 0;   // tuval belleğini hemen bırak
    map.base = map.shade = map.meta = null;
    map.loading = '';
  },
};

function mark(x, z, type) {
  if (mkN >= MAX_MARK) return;
  mkX[mkN] = x; mkZ[mkN] = z; mkT[mkN++] = type;
}

function foe(x, z, r, px, pz) {
  if (foeN >= MAX_FOE || Math.hypot(x - px, z - pz) > 9 + r) return;
  foeX[foeN] = x; foeZ[foeN] = z; foeR[foeN++] = r;
}
