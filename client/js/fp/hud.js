// Birinci şahıs arayüzü. Bütün düğümler init'te bir kez kurulur (sabit havuz); karede yalnız transform/opacity yazılır,
// yazı ve sınıflar değer değişince değişir. Ölçü okuma (layout) yalnız girişte ve pencere boyu değişince.
//
// Tazeleme: nişan, pusula, yön yayları her kare · hedef listesi, tehdit yönleri ve pusula işaretleri paketle (10 Hz)
//           küçük harita 5 Hz (aradaki kareler tuvali kaydırır, takılma görünmez).
// Vurulan yerin üstündeki hasar sayıları sahnenin içindedir (juice.js).
import { fp, MODE, on, emit } from './state.js';
import { lx2x, ly2z, x2lx, z2ly, grid2x, grid2z, facingFromYaw, LX } from './coords.js';
import { hypot } from './mathpool.js';
import { loadPack } from './pack.js';
import { store } from '../store.js';
import { compute, nextFrame } from './jobs.js';
import { pressSkill } from './input.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href;
const DEG = 180 / Math.PI, RAD = Math.PI / 180;
const SCALE = Array.from({ length: 61 }, (_, i) => `scaleX(${(i / 60).toFixed(3)})`), FADE = Array.from({ length: 21 }, (_, i) => String(i / 20));
const FOE = '#ff5b43', FRIEND = '#7fe08c', OWN = '#ffd76a', WILD = '#d99bff';
const SEASONS = { spring: 'İlkbahar', summer: 'Yaz', autumn: 'Sonbahar', winter: 'Kış' };
const SEASON_PATHS = {
  spring: 'M10 17V9M10 10c0-3.5 3-6 6.5-6 0 3.8-2.5 6.5-6.5 6.5M10 12.5C10 9.5 7.2 7 3.8 7c0 3.2 2.4 5.5 6.2 5.5',
  summer: 'M10 6.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7L14 6M6 14l-1.3 1.3',
  autumn: 'M10 17.5V6M10 3l2.2 3.8 3.8-.6-2.3 3.2L15 12l-5-1.2L5 12l1.3-2.6L4 6.2l3.8.6z',
  winter: 'M10 2.5v15M3.5 6.25l13 7.5M16.5 6.25l-13 7.5M8 4l2 2 2-2M8 16l2-2 2 2',
};
const STRUCTS = { 1: 'Ahşap duvar', 2: 'Taş duvar', 3: 'Okçu kulesi', 4: 'Ateş kulesi', 5: 'Çift kule', 6: 'Mancınık', 11: 'Atlı kampı', 12: 'Okçu kampı', 13: 'Maden', 14: 'Aşevi', 15: 'Gözcü kulesi', 16: 'Oduncu', 17: 'Karakol', 99: 'Kale' };
// Üçüncü alan 1: kısa listede de görünür. Yeteneklerin ve ordu emirlerinin tuşu kendi düğmesinde yazar
const TIPS = [['WASD', 'Yürü'], ['Shift', 'Koş'], ['Sol tık', 'Saldır'], ['Sağ tık', 'Kalkan', 1], ['Sağ + Sol', 'Ağır vuruş', 1], ['[ ]', 'Fare hızı'], ['ESC', 'Kuşbakışı', 1]];
const TIPS_KEY = 'kule_fp_tips';      // kaç kez girildi: ilkinde tam liste, sonra kısası
// Yetenek çubuğu: tuş sırası klavyedeki gibi. Sunucunun tanımadığı yeteneğin yuvası gizlidir
const HERO = 'commander';
const SKILLS = [['warcry', 'Q', 'Nara'], ['shieldwall', 'E', 'Duvar'], ['quake', 'R', 'Darbe'], ['rally', 'F', 'Boru'], ['breach', 'G', 'Yarma']];
// Ordu emirleri (server/heroes/fp_orders.js) ve emri alacak sınıf. Tuşları input.js okur: C, 1–7, T; Tab imleçle tıklatır
const ORDERS = [
  ['follow', 'C', 'Beni Takip Et', 'Ordu sen nereye gidersen arkandan gelir; yeniden basınca bırakır',
    'M10 2l2.6 3.4H7.4L10 2zM5.5 10.2L10 6.8l4.5 3.4-1.2 1.6L10 9.3l-3.3 2.5-1.2-1.6zm0 4.6L10 11.4l4.5 3.4-1.2 1.6L10 13.9l-3.3 2.5-1.2-1.6z'],
  ['behind', '1', 'Arkama Diz', 'Arkanda üç sıra saf tutar: piyade önde, okçu geride, atlı kanatta',
    'M10 3l3 4H7l3-4zm-6 8h12v2H4v-2zm2 4h8v2H6v-2z'],
  ['flank', '2', 'Yanıma Diz', 'Sağına ve soluna dizilir, önün açık kalır',
    'M10 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM2.5 8h4v2.5h-4V8zm0 4h4v2.5h-4V12zm11-4h4v2.5h-4V8zm0 4h4v2.5h-4V12z'],
  ['surround', '3', 'Yanıma Çağır', 'Çevrende koruma çemberi kurar',
    'M10 7.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM10 2v2.4M10 15.6V18M2 10h2.4M15.6 10H18M4.3 4.3l1.7 1.7M14 14l1.7 1.7M15.7 4.3L14 6M6 14l-1.7 1.7'],
  ['charge', '4', 'Hücum!', 'Nişandaki düşmana, yapıya ya da ine saldırır; hedef yoksa baktığın yöne ilerler',
    'M10 2.2l5.5 6.3H12v9.3H8V8.5H4.5L10 2.2z'],
  ['hold', '5', 'Mevzi Tut', 'Bulunduğu yerde durur ve savunur',
    'M10 2.2L16 4.6v4.9c0 4-2.6 6.7-6 8-3.4-1.3-6-4-6-8V4.6l6-2.4z'],
  ['retreat', '6', 'Üsse Çekil', 'En yakın kalene ya da karakoluna hızla döner',
    'M4.5 2.5h2.2v15H4.5v-15zm3 1.2H16l-2.6 3.6L16 10.9H7.5V3.7z'],
  ['reform', '7', 'Saf Hizala', 'Dağınık ordu bulunduğu yerde sıkı safa girer',
    'M3 5.5h14v2.2H3V5.5zm2 4h10v2.2H5V9.5zm-2 4h14v2.2H3v-2.2z'],
];
const KINDS = [['all', 'Tümü'], ['infantry', 'Piyade'], ['archer', 'Okçu'], ['cavalry', 'Atlı']];
const ORDER_GAP = 135;                // ms: sunucu saniyede en çok 8 emir alır

const COMP_DEG = 150;                 // pusulanın gösterdiği açı
const SEAM = 8;                       // şeritte 0° bu kadar içeridedir: K harfi dikiş yerinde kesilmesin
const MAP_R = 34;                     // küçük haritanın yarıçapı (m)
const MAX_FOE = 160, MAX_MARK = 48, ARCS = 4, ROWS = 6, ROW_MS = 5200;
const AIM_R = 22;                     // m: nişanın ucundaki düşman bu uzaklığa kadar "menzil dışı" diye gösterilir
const WEDGES = 12, NEAR_FOE = 13;     // çevredeki tehdit: 30°'lik dilimler, bu uzaklıktan (m) yakındaki düşmanlar
const ROT = Array.from({ length: 720 }, (_, i) => `rotate(${i / 2}deg)`);   // yarım derecelik dönüşler: karede yazı kurulmaz

let root, E = null, em = 10, dpr = 1;
let subs = [], resized = false, dead = false, seen = 0, tipsCounted = false;

// Yakındaki düşmanlar (nişan için): konum ve gövde yarıçapı, metre
const foeX = new Float32Array(MAX_FOE), foeZ = new Float32Array(MAX_FOE), foeR = new Float32Array(MAX_FOE);
let foeN = 0, aimD = 0;                // aimD: nişanın ucundaki düşmana uzaklık (m)
// Çevredeki tehdit: dilim başına en yakın düşman (uzaklığın karesi), yönü ve saldırıyor mu
const wD = new Float32Array(WEDGES), wA = new Float32Array(WEDGES), wHot = new Uint8Array(WEDGES);
const wOp = new Uint8Array(WEDGES), wRot = new Int16Array(WEDGES).fill(-1), wCls = new Uint8Array(WEDGES);
let wedges = 0;                        // görünen dilim sayısı
// Pusula işaretleri. tür: 0 düşman, 1 dost, 2 kendi kalem, 3 müttefik kale, 4 düşman kale, 5 in
const mkX = new Float32Array(MAX_MARK), mkZ = new Float32Array(MAX_MARK), mkT = new Uint8Array(MAX_MARK);
let mkN = 0;
// Çevre: yapılar yerinden oynamaz, 800'ünü her pakette ve haritada taramak yerine saniyede bir çevredekiler ayıklanır
const AROUND = 58;                    // m: haritanın köşesi (40) + bir saniyede alınan yol
const forts = [], around = [], crowd = [];
let structs = null, aroundAt = 0;
const bins = new Uint8Array(120);     // 3°'lik dilim başına tek birlik işareti: kalabalıkta şerit dolup taşmasın
const MARK_NAME = ['', '', 'Kalen', 'Müttefik kalesi', 'Düşman kalesi', 'Kurt ini'];

// Olay havuzları
const arcs = Array.from({ length: ARCS }, () => ({ el: null, at: -1, a: 0, k: 1, op: 0, rot: -1 }));
const rows = Array.from({ length: ROWS }, () => ({ el: null, sw: null, txt: null, at: -1, slot: -1 }));
// Son paketlerin birim ve yapı listeleri: devrilenin adı, paketten düşmüş olsa da bulunur
const PAST = 5, past = new Array(PAST).fill(null), pastS = new Array(PAST).fill(null);
let pastI = 0;
let arcI = 0, rowI = 0, lossI = 0;

// Son yazılanlar (değişince yaz)
const last = {};
let skillCfg = null, pressId = '', pressAt = -1e9, answered = -1;     // son basılan yetenek; answered: yanıtın geldiği kare
// Ordu: sınıf başına asker sayısı ve komutanı takip edenler (sıra KINDS ile aynı, 0 = toplam)
const armyN = new Int32Array(4), trailN = new Int32Array(4);
let kindI = 0, orderAt = 0;
const orderEv = { order: '', filter: 'all', count: 0, following: true, x: 0, y: 0 };
let lastYaw = NaN, marksDirty = true, mapAt = 0, mapX = 0, mapZ = 0, lastMx = NaN, lastMz = NaN, tipsUntil = 0, unlockedAt = 0;

const svgIcon = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const two = (d) => `<path class="o" d="${d}"/><path class="l" d="${d}"/>`;
const skill = ([id, key, name]) => `<div class="fh-ab off" data-id="${id}"><div class="m"><img src="assets/ui/ab_${id}.webp" alt=""><i class="cd"></i><b></b><i class="act"></i><i class="rdy"></i><i class="nope"></i></div><p><kbd>${key}</kbd><span>${name}</span></p></div>`;
const orderBtn = ([id, key, name, tip, d]) => `<button type="button" class="fh-ord ${id}" data-ord="${id}" title="${tip} [${key}]"><kbd>${key}</kbd>${id === 'surround' ? svgIcon(d) : `<svg viewBox="0 0 20 20" fill="currentColor"><path d="${d}"/></svg>`}<span>${name}</span><b></b></button>`;
const kindBtn = ([, name], i) => `<button type="button" class="fh-kind" data-kind="${i}" title="Emri alacak sınıf: ${name} [T]"><span>${name}</span><b>0</b></button>`;
const HTML = `
<div class="fh-mid"><svg class="fh-threat" viewBox="-150 -150 300 300">${'<path d="M-10 -119L0 -133L10 -119L0 -124Z" opacity="0"/>'.repeat(WEDGES)}</svg></div>
<div class="fh-arcs fh-mid">${'<svg class="fh-arc" viewBox="-100 -100 200 200"><path d="M-40 -80.6A90 90 0 0 1 40 -80.6A300 300 0 0 0 -40 -80.6Z" fill="#f0432b" stroke="#2a0906" stroke-width="1" stroke-linejoin="round"/></svg>'.repeat(ARCS)}</div>
<div class="fh-mid">
  <svg class="fh-ret" viewBox="-40 -40 80 80">
    <g class="t">${two('M0 -20V-11M0 20V11M-20 0H-11M20 0H11')}</g>
    <g class="sh">${two('M-19 -15C-12 -15 -5 -17 0 -21C5 -17 12 -15 19 -15C19 4 12 15 0 22C-12 15 -19 4 -19 -15Z')}</g>
    <circle class="dot" r="2.2"/>
    <path class="far" d="M-9 -4V-9H-4M9 -4V-9H4M-9 4V9H-4M9 4V9H4"/>
  </svg>
  <div class="fh-range"></div>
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
<div class="fh-why"><span></span></div>
<div class="fh-abs">${SKILLS.map(skill).join('')}</div>
<div class="fh-army">
  <div class="fh-kinds">${KINDS.map(kindBtn).join('')}</div>
  <div class="fh-ords">${ORDERS.map(orderBtn).join('')}</div>
  <p><kbd>T</kbd><span>Sınıf</span><kbd>Tab</kbd><span>İmleç</span></p>
</div>
<div class="fh-tips">${TIPS.map(([k, t, kisa]) => `<span${kisa ? '' : ' class="u"'}><kbd>${k}</kbd><em>${t}</em></span>`).join('')}</div>
<div class="fh-lock"><div class="plate"><b>Devam etmek için tıkla</b><span>Savaş sürüyor. Kuşbakışına dönmek için ESC.</span></div></div>`;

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

/** Radyan → hazır dönüş yazısı (yarım derece adım), değişince */
function turn(key, el, rad) {
  let i = Math.round(rad * DEG * 2) % 720;
  if (i < 0) i += 720;
  if (last[key] !== i) { last[key] = i; el.style.transform = ROT[i]; }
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

const comp = { cv: null, g: null, strip: null, w: 0, h: 0, ppd: 0, icons: null, cell: 0 };
const NEAR = 9;                       // birlik simgesinin uzaklık basamağı: uzaktaki küçük ve soluk

/** 360°'lik şerit bir kez çizilir; karede yalnız kaydırılarak kopyalanır */
function buildCompass(cssW, cssH) {
  const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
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
  buildIcons();
  lastYaw = NaN;
}

/** Pusula simgeleri bir kez çizilir: ilk iki satır birlikler (sütun = uzaklık basamağı), üçüncü satır kale ve in */
function buildIcons() {
  const k = comp.h / 46, D = Math.ceil(36 * k) + 2 & ~1, c = comp.icons, g = c.getContext('2d');
  comp.cell = D; c.width = D * NEAR; c.height = D * 3;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(8,13,19,.85)';
  for (let t = 0; t < 2; t++) for (let i = 0; i < NEAR; i++) {
    const near = 0.35 + i * 0.1;
    g.globalAlpha = Math.min(1, near);
    icon(g, t, (i + 0.5) * D, (t + 0.5) * D, k * (0.75 + 0.4 * near));
  }
  g.globalAlpha = 1;
  for (let t = 2; t < 6; t++) icon(g, t, (t - 1.5) * D, 2.5 * D, k);
}

const heading = () => { const h = (-fp.p.yaw * DEG) % 360; return h < 0 ? h + 360 : h; };   // saat yönünde, 0 = kuzey (-Z)

function drawCompass() {
  const { g, w, h, ppd } = comp, hd = heading(), sw = comp.strip.width;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  let x = Math.round(w / 2 - (hd + SEAM) * ppd);        // şerit ve simgeler aynı tam piksele oturur
  while (x > 0) x -= sw;
  for (; x < w; x += sw) g.drawImage(comp.strip, x, 0);
  const px = fp.p.x, pz = fp.p.z, D = comp.cell, top = Math.round(h * 0.76) - (D >> 1), left = Math.round(w / 2) - (D >> 1);
  let faded = false;
  bins.fill(0);
  let aim = -1, aimD = 0, aimA = 4;
  for (let i = mkN - 1; i >= 0; i--) {          // birlikler listenin sonunda: kale ve in simgeleri üstte kalır
    const dx = mkX[i] - px, dz = mkZ[i] - pz, t = mkT[i];
    let a = Math.atan2(dx, -dz) * DEG - hd;
    a -= Math.round(a / 360) * 360;
    const d = hypot(dx, dz);
    if (t >= 2 && Math.abs(a) < aimA && d > 5) { aim = i; aimD = d; aimA = Math.abs(a); }
    if (Math.abs(a) > COMP_DEG / 2) continue;
    if (t < 2) {
      const b = ((a + 180) / 3) | 0;
      if (bins[b]) continue;
      bins[b] = 1;
    }
    const edge = COMP_DEG / 2 - Math.abs(a);            // şeridin ucunda solar
    if (edge < 14) { g.globalAlpha = edge / 14; faded = true; } else if (faded) { g.globalAlpha = 1; faded = false; }
    const col = t < 2 ? Math.max(0, Math.min(NEAR - 1, Math.round(8 - d / 4.5))) : t - 2;
    g.drawImage(comp.icons, col * D, Math.min(t, 2) * D, D, D, left + Math.round(a * ppd), top, D, D);
  }
  if (faded) g.globalAlpha = 1;
  cls('aimOn', E.aim, 'on', aim >= 0);
  if (aim >= 0) { const m = Math.round(aimD), key = mkT[aim] * 10000 + m; if (last.aim !== key) { last.aim = key; E.aim.textContent = `${MARK_NAME[mkT[aim]]} · ${m} m`; } }
}

const map = { g: null, size: 0, base: null, meta: null, season: '', loading: '', ppm: 1, dots: null, dot: 0 };

/** Harita zemini (hud_data.js, ayrı iş parçacığında çizilir) */
async function loadMap(season) {
  const mapId = store.mapId, key = `${mapId}_${season}`;
  if (map.loading === key) return;
  map.loading = key;
  const [pack, { image }] = await Promise.all([loadPack(`${DIR}map_${mapId}.kfp`), compute('./hud_data.js', { dir: DIR, mapId, season })]);
  if (dead || map.loading !== key) { image.close(); return; }
  map.base?.close();
  map.meta = pack.meta; map.base = image;
  mapAt = 0;
}

/** Çevredeki yapılar ve bütün kaleler */
function survey() {
  // Izgara biriminde, tam sayıyla: 800 yapı için ondalıklı ara değer üretilmez
  const st = store.structures, a = Math.round(fp.p.x * Math.SQRT2), b = Math.round(fp.p.z * Math.SQRT2);
  structs = st; aroundAt = fp.now;
  forts.length = around.length = 0;
  for (let i = 0; i < st.length; i++) {
    const s = st[i], u = s.gx - s.gy - a, v = s.gx + s.gy - b;
    if (s.code === 99) forts.push(s);
    if (u * u + v * v < 2 * AROUND * AROUND) around.push(s);
  }
}

/** Birlik noktaları bir kez çizilir: [dost, düşman] × [asker, komutan] */
function buildDots() {
  const u = dpr * em / 10, D = Math.ceil(6.8 * u + 2 * dpr) + 2 & ~1, c = map.dots, g = c.getContext('2d');
  c.width = D * 4; c.height = D; map.dot = D;
  g.lineWidth = 2 * dpr; g.strokeStyle = 'rgba(8,13,19,.8)';
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i & 2 ? FOE : FRIEND;
    g.beginPath(); g.arc(D * (i + 0.5), D / 2, (i & 1 ? 3.4 : 2.2) * u, 0, 7); g.stroke(); g.fill();
  }
}

/** Her şey tam piksele oturur: çizim çağrıları ondalıklı sayı kutulamaz, yapılar zemine göre titremez. Artan pay kaydırmaya (mapX) kalır */
function drawMap(units) {
  const g = map.g, S = map.size, k = map.ppm, px = fp.p.x, pz = fp.p.z, half = S / 2, R = half / k;
  const ox = Math.round(half - px * k), oz = Math.round(half - pz * k);      // dünyanın sıfır noktası
  mapX = (half - ox) / k; mapZ = (half - oz) / k;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1c4050';
  g.fillRect(0, 0, S, S);
  if (map.base) {
    const M = map.meta;
    g.drawImage(map.base, ox + M.x0 * k, oz + M.z0 * k, (M.x1 - M.x0) * k, (M.z1 - M.z0) * k);
  }
  const rim = Math.round(dpr);
  for (let i = 0; i < around.length; i++) {
    const s = around[i], c = s.code, o = structShift(c);
    if (c === 99) continue;
    const a = Math.round((c <= 2 ? 0.9 : c <= 6 ? 1.5 : 2) * k), x = Math.round(grid2x(s.gx + o, s.gy + o) * k) + ox - (a >> 1), z = Math.round(grid2z(s.gx + o, s.gy + o) * k) + oz - (a >> 1);
    if (x > S || x < -a || z > S || z < -a) continue;
    g.fillStyle = '#0d1319';
    g.fillRect(x - rim, z - rim, a + 2 * rim, a + 2 * rim);
    g.fillStyle = store.players[s.ownerId]?.color || '#9a9a9a';
    g.fillRect(x, z, a, a);
  }
  // Birlikler: önce dost, sonra düşman (düşman üstte kalır)
  const D = map.dot, far = Math.ceil(R * 1.42);
  const n = units ? units.near(px, pz, far, crowd) : 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
    const u = crowd[i];
    if ((u.rel === 2 ? 1 : 0) !== pass) continue;
    g.drawImage(map.dots, (pass * 2 + (u.kind === 'commander' ? 1 : 0)) * D, 0, D, D, Math.round(u.x * k) + ox - (D >> 1), Math.round(u.z * k) + oz - (D >> 1), D, D);
  }
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,13,19,.9)';
  const ik = dpr * em / 10;
  // Kaleler ve inler: harita dışındaysa kenara yapışır
  for (let i = 0; i < mkN; i++) {
    if (mkT[i] < 2) continue;
    let x = (mkX[i] - px) * k, z = (mkZ[i] - pz) * k;
    const d = hypot(x, z), lim = MAP_R * k * 0.86, out = d > lim;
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
  if (m === MODE.FPS) tipsUntil = performance.now() + (seen ? 3800 : 10000);
}

// ---------------------------------------------------------------- yetenekler
// Beklemeyi skills.js yürütür (fp.c.cd). O modül yüklü değilse burada izlenir: 'ability' olayı başlatır, paketteki tam saniye düzeltir.

const slotOf = (id) => { for (let i = 0; i < E.abs.length; i++) if (E.abs[i].id === id) return E.abs[i]; return null; };

/** Sunucunun yetenek ayarı: tanımadığı yeteneğin yuvası gizli kalır. skills.js yoksa yalnız combat.js'in yürüttüğü ikisi görünür */
function readSkills() {
  skillCfg = store.config;
  for (const a of E.abs) {
    const ab = skillCfg?.heroAbilities?.[HERO]?.[a.id];
    a.on = !!ab && (!!fp.c.cd || a.id === 'warcry' || a.id === 'breach'); a.max = ab?.cd || 30; a.dur = ab?.dur || 0; a.label = ab?.label || '';
    a.el.classList.toggle('off', !a.on);
  }
}

/** Sunucu yukarı yuvarlanmış tam saniye yollar: yalnız belirgin sapma düzeltilir */
function syncSkill(a, force) {
  const v = store.players?.[store.myPlayerId]?.heroes?.[HERO]?.ab?.[a.id];
  if (v === undefined || (!force && (fp.now < a.hold || Math.abs(v - 0.5 - a.left) <= 1))) return;
  a.left = v; a.hold = 0;
}

/** Basılamadı: yuva titrer, nedeni çubuğun üstünde yazar */
function refuse(a, msg) {
  a.nope.play(); a.shake.play();
  text('why', E.why, msg);
  E.whyAnim.play();
}

function onAbility(e) {
  const a = slotOf(e.id);
  answered = fp.frame;
  if (!a?.on) return;
  a.left = a.max; a.hold = fp.now + 800;
  a.press.play();
  if (e.id === 'rally') markOrder('');      // boru yeni bir emirdir
}

function onDenied(msg, what) {
  if (what === 'order') return word(msg);
  const id = fp.in.skill || (fp.now - pressAt < 1500 ? pressId : ''), a = id ? slotOf(id) : null;
  if (!a?.on || typeof msg !== 'string') return word(msg);
  answered = fp.frame;
  if (a.hold) syncSkill(a, true);           // sunucu geri çevirdi: başlatılan bekleme geri alınır
  refuse(a, msg);
}

/** Yetenek tuşu bu karede basıldı; savaş modülü yanıt vermediyse nedeni buradan söylenir */
function onPress(id, c) {
  const a = slotOf(id);
  pressId = id; pressAt = fp.now;
  if (!a?.on || answered === fp.frame) return;
  if (fp.c.cd) return;                       // skills.js nedeni kendisi bildirir; beklemenin son anındaki basış da onda sıraya girer
  if (a.left > 0.5) refuse(a, `${a.label} ${Math.ceil(a.left)} sn sonra hazır`);
  else if (performance.now() < c.staggerUntil) refuse(a, 'Sersemledin');
}

// ---------------------------------------------------------------- ordu emirleri

/** Emri alacak sınıfı seç (KINDS sırası) */
function setKind(i) {
  kindI = i;
  fp.army.filter = KINDS[i][0];
  for (let k = 0; k < E.kinds.length; k++) E.kinds[k].el.classList.toggle('on', k === i);
  showTrail();
}

/** Takip düğmesi: seçili sınıftan kaç asker komutanın peşinde */
function showTrail() {
  const n = trailN[kindI];
  cls('trail', E.follow.el, 'on', n > 0);
  if (last.trailN === n) return;
  last.trailN = n;
  E.follow.name.textContent = n ? 'Takipte' : ORDERS[0][2];
  E.follow.num.textContent = n || '';
}

/** Son verilen emrin düğmesi yanar (takibinki asker sayısından yanar) */
function markOrder(id) {
  for (const o of E.ords) if (o.id !== 'follow') o.el.classList.toggle('on', o.id === id);
}

function sendOrder(ctx, id) {
  if (fp.mode !== MODE.FPS || fp.now - orderAt < ORDER_GAP) return;
  orderAt = fp.now;
  const btn = E.ords.find((o) => o.id === id), [kind, name] = KINDS[kindI];
  const x = Math.round(x2lx(fp.p.x) * 10) / 10, y = Math.round(z2ly(fp.p.z) * 10) / 10;
  btn.press.play();
  ctx.socket?.emit('continent:heroOrder', { order: id, filter: kind, x, y, ...facingFromYaw(fp.p.yaw) }, (r) => {
    if (fp.mode === MODE.RTS) return;
    if (!r?.ok) { btn.shake.play(); emit('denied', String(r?.error || 'Emir verilemedi').replace(/\.$/, ''), 'order'); return; }
    fp.army.lastOrder = id; fp.army.lastAt = fp.now;
    markOrder(id);
    const msg = `${kind === 'all' ? '' : `${name} · `}${r.label} (${r.count})`;
    word(msg);
    addRow(OWN, msg);
    orderEv.order = id; orderEv.filter = kind; orderEv.count = r.count; orderEv.following = r.following !== false;
    orderEv.x = r.x ?? x; orderEv.y = r.y ?? y;
    emit('armyOrder', orderEv);
  });
}

/** Kendi askerlerim (paketle) */
function countArmy(px, pz) {
  const U = store.units, A = fp.army;
  armyN.fill(0); trailN.fill(0);
  A.nearby = 0;
  for (let i = 0; i < U.length; i++) {
    const u = U[i];
    if (u.o !== store.myPlayerId || u.hr || u.hp <= 0) continue;
    const k = u.t === 'archer' ? 2 : u.t === 'knight' ? 3 : 1;
    armyN[0]++; armyN[k]++;
    if (u.fl) { trailN[0]++; trailN[k]++; }
    if (hypot(lx2x(u.x) - px, ly2z(u.y) - pz) < 18) A.nearby++;
  }
  A.total = armyN[0]; A.infantry = armyN[1]; A.archer = armyN[2]; A.cavalry = armyN[3];
  for (let i = 0; i < E.kinds.length; i++) {
    const k = E.kinds[i];
    if (k.n === armyN[i]) continue;
    k.n = armyN[i];
    k.num.textContent = k.n;
    k.el.classList.toggle('none', !k.n);
  }
  cls('noArmy', E.army, 'none', !A.total);
  showTrail();
}

/** Ölçüler pencereden hesaplanır (fp.css'teki yerleşimle aynı sayılar): düzen okunmaz, girişte reflow olmaz */
function measure() {
  const W = window.innerWidth, H = window.innerHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  em = Math.max(8, Math.min(5 + 0.007 * H, 0.008 * W, 24));        // 720p'de 10 px, 1080p'de 12,6 px
  const narrow = W < 110 * em, w = narrow ? Math.min(48 * em, W - 23.5 * em) : Math.min(48 * em, W - 84 * em);
  root.style.fontSize = `${em}px`;
  root.style.setProperty('--cw', `${w}px`);
  root.classList.toggle('dar', narrow);
  buildCompass(w + 1.2 * em, 5.9 * em);
  map.size = Math.round(20 * em * dpr);
  E.mapCv.width = E.mapCv.height = map.size;
  map.ppm = 8.5 * em * dpr / MAP_R;       // 17 em çap = 2 × MAP_R
  buildDots();
  mapAt = 0; lastMx = NaN;
  resized = false;
}

/** Kuşbakışındayken hemen (bir kez, durulunca) ölçülür: göze giriş karesine iş kalmasın */
let resizeT = 0;
function onResize() {
  resized = true;
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (resized && !dead && fp.mode === MODE.RTS) measure(); }, 300);
}

// ---------------------------------------------------------------- kare

/** Nişan durumu. 2: vuruş uzağında düşman var (sunucunun koni kuralıyla aynı: gövde payı açıya da eklenir) ·
 *  1: nişanın ucunda ama menzil dışında (uzaklığı aimD) · 0: boş */
function aimState() {
  const A = fp.cfg?.combat?.swings?.[0];
  if (!A) return 0;
  const fx = -Math.sin(fp.p.yaw), fz = -Math.cos(fp.p.yaw);
  let best = 1e9;
  for (let i = 0; i < foeN; i++) {
    const dx = foeX[i] - fp.p.x, dz = foeZ[i] - fp.p.z, d = hypot(dx, dz), along = dx * fx + dz * fz;
    if (d - foeR[i] <= A.reach) {
      if (d < 0.3 || Math.acos(Math.max(-1, Math.min(1, along / d))) < A.cone * RAD / 2 + Math.asin(Math.min(1, foeR[i] / d))) return 2;
    } else if (along > 0 && along - foeR[i] < best && Math.abs(dx * fz - dz * fx) < foeR[i] + 0.12 + along * 0.022) best = along - foeR[i];
  }
  if (best > AIM_R) return 0;
  aimD = best;
  return 1;
}

function updateSkill(a, dt) {
  if (!a.on) return;
  if (fp.c.cd) a.left = fp.c.cd[a.id] || 0;
  else if (a.left > 0) a.left = Math.max(0, a.left - dt);
  const left = a.left, q = left > 0 ? Math.ceil(left / a.max * 120) : 0;
  if (a.q !== q) {
    if (a.q > 0 && q === 0) a.ready.play();
    if (!a.q !== !q) a.el.classList.toggle('cool', q > 0);
    a.q = q;
    a.cd.style.setProperty('--cd', q / 120);
  }
  const s = left > 0 ? Math.ceil(left) : 0;
  if (a.s !== s) { a.s = s; a.num.textContent = s || ''; }
  // Etkisi süren yetenek: çerçeve altın, altındaki çizgi kalan etkiyi gösterir
  const rest = left > 0 && a.dur ? Math.max(0, Math.ceil((1 - (a.max - left) / a.dur) * 60)) : 0;
  if (a.rest !== rest) {
    if (!a.rest !== !rest) a.el.classList.toggle('hot', rest > 0);
    a.rest = rest;
    a.act.style.transform = SCALE[rest];
  }
}

/** Görüş dışındaki yakın düşmanların yönü (paketle). Dilim dünyaya bağlıdır; karede yalnız bütün halka döner */
function drawThreat() {
  wedges = 0;
  for (let i = 0; i < WEDGES; i++) {
    let op = 0;
    if (wD[i] < 1e9) {
      let rel = wA[i] + fp.p.yaw;                     // bakışa göre: 0 ön
      rel -= Math.round(rel / (2 * Math.PI)) * 2 * Math.PI;
      if (Math.abs(rel) > 0.84) op = wD[i] < 20 ? 3 : wD[i] < 64 ? 2 : 1;      // 48° içi zaten ekranda
    }
    if (op) {
      wedges++;
      const r = ((Math.round(wA[i] * DEG / 3) * 3) % 360 + 360) % 360;
      if (wRot[i] !== r) { wRot[i] = r; E.wedge[i].setAttribute('transform', `rotate(${r})`); }
      if (wCls[i] !== wHot[i]) { wCls[i] = wHot[i]; E.wedge[i].classList.toggle('hot', wHot[i] > 0); }
    }
    if (wOp[i] !== op) { wOp[i] = op; E.wedge[i].setAttribute('opacity', op ? 0.25 + op * 0.25 : 0); }
  }
}

export default {
  name: 'hud',

  async init(ctx) {
    dead = false;
    root = document.createElement('div');
    root.className = 'fh';
    root.innerHTML = HTML;
    try { seen = Number(localStorage.getItem(TIPS_KEY)) || 0; } catch { /* gizli pencere */ }
    const $ = (s) => root.querySelector(s), all = (s) => [...root.querySelectorAll(s)];
    E = {
      comp: $('.fh-comp'), aim: null, clock: $('.fh-clock'), emblem: $('.fh-clock i'), season: $('.fh-clock span'), time: $('.fh-clock b'),
      ret: $('.fh-ret'), x: $('.fh-x'), pips: $('.fh-pips'), pip: all('.fh-pips i'), word: $('.fh-word'),
      mapCv: $('.fh-map canvas'), cone: $('.fh-map svg'),
      hp: $('.fh-hp'), hpFill: $('.fh-hp .fill'), hpGhost: $('.fh-hp .ghost'), hpText: $('.fh-hp span'),
      stm: $('.fh-stm'), stmFill: $('.fh-stm .fill'), tips: $('.fh-tips'), lock: $('.fh-lock'), life: $('.fh-life'),
      range: $('.fh-range'), threat: $('.fh-threat'), wedge: all('.fh-threat path'), bar: $('.fh-abs'), why: $('.fh-why span'), army: $('.fh-army'),
    };
    comp.cv = document.createElement('canvas');
    comp.g = comp.cv.getContext('2d');
    comp.strip = document.createElement('canvas');
    E.aim = document.createElement('div');
    E.aim.className = 'fh-aim';
    E.comp.append(comp.cv, E.aim);
    map.g = E.mapCv.getContext('2d', { alpha: false });
    map.dots = document.createElement('canvas');
    comp.icons = document.createElement('canvas');

    E.xAnim = anim(E.x, [{ opacity: 1, transform: 'scale(1.35)' }, { opacity: 1, transform: 'scale(.95)', offset: 0.25 }, { opacity: 1, transform: 'scale(1)', offset: 0.6 }, { opacity: 0, transform: 'scale(1)' }], 420);
    E.parAnim = anim($('.fh-par'), [{ opacity: 1, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.35 }, { opacity: 0, transform: 'scale(1.5)' }], 520);
    E.wordAnim = anim(E.word, [{ opacity: 0, transform: 'translateY(.4em)' }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.7 }, { opacity: 0, transform: 'none' }], 1100, 'linear');
    E.nopeAnim = anim($('.fh-stm .nope'), [{ opacity: 1 }, { opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], 500, 'linear');
    E.shAnim = anim($('.fh-ret .sh'), [{ opacity: 1, transform: 'scale(1.3)' }, { opacity: 1, transform: 'none' }], 200);
    E.whyAnim = anim($('.fh-why'), [{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 1700, 'linear');
    E.loss = all('.fh-loss b').map((el) => ({ el, a: anim(el, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 1, offset: 0.5 }, { opacity: 0, transform: 'translateY(-2.2em)' }], 1100) }));
    E.abs = all('.fh-ab').map((el) => ({
      el, id: el.dataset.id, cd: el.querySelector('.cd'), num: el.querySelector('b'), act: el.querySelector('.act'),
      on: false, max: 30, dur: 0, label: '', left: 0, hold: 0, q: 0, s: 0, rest: 0,        // left: kalan sn; q, s, rest: son yazılanlar
      ready: anim(el.querySelector('.rdy'), [{ opacity: 1, transform: 'scale(.9)' }, { opacity: 0, transform: 'scale(1.3)' }], 600),
      nope: anim(el.querySelector('.nope'), [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], 520),
      shake: anim(el.querySelector('.m'), [{ transform: 'translateX(-.4em)' }, { transform: 'translateX(.35em)' }, { transform: 'translateX(-.2em)' }, { transform: 'none' }], 240, 'linear'),
      press: anim(el.querySelector('.m'), [{ transform: 'scale(.88)' }, { transform: 'none' }], 180),
    }));
    E.kinds = all('.fh-kind').map((el) => ({ el, num: el.querySelector('b'), n: -1 }));
    E.ords = all('.fh-ord').map((el) => ({
      el, id: el.dataset.ord,
      press: anim(el, [{ transform: 'scale(.94)' }, { transform: 'none' }], 180),
      shake: anim(el, [{ transform: 'translateX(-.4em)' }, { transform: 'translateX(.35em)' }, { transform: 'translateX(-.2em)' }, { transform: 'none' }], 240, 'linear'),
    }));
    E.follow = { el: E.ords[0].el, name: $('.fh-ord.follow span'), num: $('.fh-ord.follow b') };
    wRot.fill(-1); wOp.fill(0); wCls.fill(0); skillCfg = null; readSkills();
    all('.fh-arc').forEach((el, i) => { arcs[i].el = el; arcs[i].at = -1; });
    all('.fh-feed div').forEach((el, i) => { const r = rows[i]; r.el = el; r.sw = el.firstChild; r.txt = el.lastChild; r.at = r.slot = -1; });
    for (const k in last) delete last[k];

    const btn = $('.fh-exit');
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => { e.stopPropagation(); ctx.exitFp('düğme'); });
    // Tab imleciyle tıklananlar (savaşırken fare kilitlidir, tıklama buraya gelmez)
    const tap = (el, fn) => {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); });      // odak düğmeye geçmesin
      el.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button, .fh-ab'); if (b) fn(b.dataset); });
    };
    tap(E.army, (d) => { if (d.ord) sendOrder(ctx, d.ord); else setKind(+d.kind); });
    tap(E.bar, (d) => pressSkill(d.id));

    ctx.hudRoot.append(root);
    // Yazı tipi gelmeden şeride harf çizilirse yedek tiple kalır; çevrimdışıyken beklemeden sürer
    await Promise.race([document.fonts.load('800 20px "Alegreya SC"').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    if (dead) return;
    measure();
    window.addEventListener('resize', onResize);
    loadMap(ctx.season).catch((e) => console.warn('[fp] küçük harita zemini yok:', e.message));
  },

  /** İlk görünüşteki boyama (yazı tipi, simge, süzgeç) dalışın sonunda ~80 ms sürüyordu: görünmez denecek saydamlıkta,
   *  oyunu tutmasın diye parça parça, bir kez çizdir */
  async warm(ctx) {
    if (fp.mode !== MODE.RTS) return;
    const h = ctx.hudRoot, parts = [...root.children];
    h.inert = true;
    for (const p of parts) p.style.visibility = 'hidden';
    h.style.cssText += ';visibility:visible;opacity:.004';
    root.classList.add('on');
    for (const p of parts) { p.style.visibility = ''; await nextFrame(); await nextFrame(); }
    h.inert = false;
    h.style.opacity = '';
    if (fp.mode === MODE.RTS) { h.style.visibility = 'hidden'; root.classList.remove('on'); }
  },

  enter() {
    root.classList.remove('on');
    foeN = mkN = 0; structs = null;
    mapAt = 0; marksDirty = true; tipsUntil = 0; unlockedAt = 0;
    for (const a of arcs) { a.at = -1; if (a.op) { a.op = 0; a.el.style.opacity = '0'; } }
    if (skillCfg !== store.config) readSkills();
    for (const a of E.abs) { a.hold = 0; syncSkill(a, true); }
    pressId = ''; pressAt = -1e9; answered = -1; tipsCounted = false;
    orderAt = 0; fp.army.lastOrder = ''; fp.army.lastAt = 0;
    setKind(0); markOrder('');
    wD.fill(1e9); drawThreat();
    cls('kisa', E.tips, 'kisa', seen > 0);
    for (const r of rows) { r.at = r.slot = -1; r.el.style.opacity = '0'; }
    cls('tips', E.tips, 'on', false);
    if (resized) measure();
    subs = [
      on('mode', onMode), on('hit', onHit), on('kill', onKill), on('hurt', onHurt), on('ability', onAbility),
      on('block', () => E.shAnim.play()),
      on('parry', () => { E.parAnim.play(); word('Savuşturma!'); }),
      on('exhausted', () => { E.nopeAnim.play(); word('Nefesin tükendi'); }),
      on('denied', onDenied),
    ];
  },

  onSeason(ctx) { loadMap(ctx.season).catch(() => {}); },

  onState(_, ctx) {
    // Yakındaki hedefler ve pusula işaretleri
    const st = store.structures, dens = store.wolfDens, px = fp.p.x, pz = fp.p.z;
    const pad = fp.cfg?.combat?.bodyPad || 0;
    pastI = (pastI + 1) % PAST;
    past[pastI] = store.units; pastS[pastI] = st;
    if (st.length !== structs?.length || fp.now - aroundAt > 1000) survey();
    foeN = mkN = 0;
    for (let i = 0; dens && i < dens.length; i++) {
      const d = dens[i];
      if (!d.alive) continue;
      mark(lx2x(d.wx), ly2z(d.wy), 5);
      foe(lx2x(d.wx), ly2z(d.wy), (fp.cfg?.push?.den ?? 28) / LX, px, pz);
    }
    for (let i = 0; i < forts.length; i++) {
      const s = forts[i], w = side(s.ownerId);
      mark(grid2x(s.gx, s.gy), grid2z(s.gx, s.gy), w === 2 ? 2 : w === 1 ? 3 : 4);
    }
    const ga = Math.round(px * Math.SQRT2), gb = Math.round(pz * Math.SQRT2);
    for (let i = 0; i < around.length; i++) {
      const s = around[i], c = s.code, o = structShift(c), u = s.gx - s.gy - ga, v = s.gx + s.gy - gb;
      if (u * u + v * v < 1250 && side(s.ownerId) === 0) foe(grid2x(s.gx + o, s.gy + o), grid2z(s.gx + o, s.gy + o), structRadius(c), px, pz);
    }
    const n = ctx.units ? ctx.units.near(px, pz, 45, crowd) : 0, ix = px | 0, iz = pz | 0;
    wD.fill(1e9); wHot.fill(0);
    for (let i = 0; i < n; i++) {                       // ön eleme tam metreyle: ondalıklı ara değer üretilmez
      const u = crowd[i], dx = (u.x | 0) - ix, dz = (u.z | 0) - iz, dd = dx * dx + dz * dz;
      if (u.rel === 2) {
        if (dd < 600) foe(u.x, u.z, pad, px, pz);
        if (dd < NEAR_FOE * NEAR_FOE) {
          const a = Math.atan2(u.x - px, pz - u.z), w = ((a / (2 * Math.PI) + 1) * WEDGES | 0) % WEDGES;
          if (dd < wD[w]) { wD[w] = dd; wA[w] = a; }
          if (u.state === 'attack') wHot[w] = 1;
        }
      } else if (dd > 484) continue;
      if (mkN < MAX_MARK) { mkX[mkN] = u.x; mkZ[mkN] = u.z; mkT[mkN++] = u.rel === 2 ? 0 : 1; }
    }
    marksDirty = true;
    drawThreat();
    countArmy(px, pz);
    if (skillCfg !== store.config) readSkills();
    for (let i = 0; i < E.abs.length; i++) syncSkill(E.abs[i], false);

    // Can, süre, mevsim
    const hp = Math.max(0, fp.p.hp), r = hp / Math.max(1, fp.p.maxHp);
    bar('hp', E.hpFill, r);
    bar('ghost', E.hpGhost, r);
    cls('low', E.life, 'low', r < 0.28);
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

  update(ctx) {
    if (resized) measure();
    const now = fp.now, p = fp.p, c = fp.c;

    // Pusula: yalnız bakış dönünce ya da işaretler yenilenince
    if (marksDirty || Math.abs(p.yaw - lastYaw) > 0.0009) { lastYaw = p.yaw; marksDirty = false; drawCompass(); }

    // Küçük harita: 5 Hz çizim, aradaki kareler kaydırma
    if (now - mapAt > 200 || !mapAt) { mapAt = now; drawMap(ctx.units); }
    const mx = Math.round((mapX - p.x) * map.ppm / dpr * 4) / 4, mz = Math.round((mapZ - p.z) * map.ppm / dpr * 4) / 4;
    if (mx !== lastMx || mz !== lastMz) { lastMx = mx; lastMz = mz; E.mapCv.style.transform = `translate3d(${mx}px,${mz}px,0)`; }
    turn('cone', E.cone, -p.yaw);
    if (wedges) turn('threat', E.threat, p.yaw);

    // Nişan: hedef var, menzil dışı, kalkan açık, sersem
    const aim = aimState();
    cls('guard', E.ret, 'guard', c.block);
    cls('foe', E.ret, 'foe', aim === 2);
    cls('far', E.ret, 'far', aim === 1);
    cls('stun', root, 'stun', performance.now() < c.staggerUntil);
    const m = aim === 1 && !c.block ? Math.ceil(aimD) : 0;
    if (last.range !== m) { last.range = m; E.range.textContent = m ? `${m} m` : ''; }
    const step = c.swing;
    cls('pipsOn', E.pips, 'on', step > 0 || now < c.swingAt + c.swingDur + 350);
    if (step && last.step !== step) {
      last.step = step;
      E.pips.classList.toggle('heavy', step === 4);
      for (let i = 0; i < 3; i++) E.pip[i].classList.toggle('lit', i < step);
    }

    bar('stm', E.stmFill, p.stamina / (p.staminaMax || 100));
    cls('stmLow', E.stm, 'low', p.stamina < (fp.cfg?.stamina?.recover ?? 22));
    if (fp.in.skill) onPress(fp.in.skill, c);
    if (fp.in.filterCycleEdge) { setKind((kindI + 1) % KINDS.length); word(`Emri alacak: ${KINDS[kindI][1]}`); }
    if (fp.in.orderEdge) sendOrder(ctx, fp.in.orderEdge);
    const dt = fp.dt * (store.timeScale || 1);
    for (let i = 0; i < E.abs.length; i++) updateSkill(E.abs[i], dt);

    // Hasar yönü yayları: dünyadaki yöne bağlı kalır, oyuncu dönünce kayar
    for (let i = 0; i < ARCS; i++) {
      const a = arcs[i];
      if (a.at < 0) continue;
      const t = (now - a.at) / 1300;
      const op = t >= 1 ? 0 : Math.round(a.k * Math.min(1, 1.6 * (1 - t)) * 20);
      if (a.op !== op) { a.op = op; a.el.style.opacity = FADE[op]; }
      if (t >= 1) { a.at = -1; continue; }
      let k = Math.round((a.a + p.yaw) * DEG * 2) % 720;
      if (k < 0) k += 720;
      if (a.rot !== k) { a.rot = k; a.el.style.transform = ROT[k]; }
    }

    for (let i = 0; i < ROWS; i++) if (rows[i].slot >= 0 && now - rows[i].at > ROW_MS) { rows[i].slot = -1; rows[i].el.style.opacity = '0'; }

    // İpuçları ve kaybolan fare kilidi
    const fps = fp.mode === MODE.FPS;
    cls('tac', root, 'tactical', fp.in.tactical);
    cls('tips', E.tips, 'on', fps && now < tipsUntil);
    if (fps && !tipsCounted && now >= tipsUntil) {     // liste sonuna kadar göründüyse sayılır: hemen çıkan, ilk listeyi yeniden görür
      tipsCounted = true; seen++;
      try { localStorage.setItem(TIPS_KEY, seen); } catch { /* gizli pencere */ }
    }
    if (!fps || fp.in.active) unlockedAt = 0; else if (!unlockedAt) unlockedAt = now;
    const locked = unlockedAt > 0 && now - unlockedAt > 350;
    cls('lock', E.lock, 'on', locked);
    cls('locked', root, 'locked', locked);
  },

  exit() {
    past.fill(null); pastS.fill(null);
    structs = null; forts.length = around.length = crowd.length = 0;
    for (const off of subs) off();
    subs = [];
  },

  dispose() {
    dead = true;
    clearTimeout(resizeT);
    window.removeEventListener('resize', onResize);
    root?.remove();
    for (const o of [comp.cv, comp.strip, comp.icons, map.dots, E?.mapCv]) if (o) o.width = o.height = 0;   // tuval belleğini hemen bırak
    map.base?.close();
    map.base = map.meta = null;
    map.loading = '';
  },
};

function mark(x, z, type) {
  if (mkN >= MAX_MARK) return;
  mkX[mkN] = x; mkZ[mkN] = z; mkT[mkN++] = type;
}

function foe(x, z, r, px, pz) {
  const dx = x - px, dz = z - pz, m = AIM_R + 2 + r;
  if (foeN >= MAX_FOE || dx * dx + dz * dz > m * m) return;
  foeX[foeN] = x; foeZ[foeN] = z; foeR[foeN++] = r;
}
