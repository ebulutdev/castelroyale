// Birinci şahıs arayüzü. Bütün düğümler init'te bir kez kurulur (sabit havuz); karede yalnız transform/opacity yazılır,
// yazı ve sınıflar değer değişince değişir. Ölçü okuma (layout) yalnız girişte ve pencere boyu değişince.
//
// Tazeleme: nişan, yön çubuğu, yön yayları her kare · hedef listesi, tehdit yönleri ve yön hedefleri paketle (10 Hz)
//           küçük harita 5 Hz (aradaki kareler tuvali kaydırır, takılma görünmez), büyük harita (M) açıkken 5 Hz.
// Renk dili üçünde de aynı: altın benim, yeşil müttefik, kırmızı düşman, mor kurt ini.
// Vurulan yerin üstündeki hasar sayıları sahnenin içindedir (juice.js).
import { fp, MODE, on, emit } from './state.js';
import { lx2x, ly2z, x2lx, z2ly, grid2x, grid2z, facingFromYaw, LX, LY } from './coords.js';
import { hypot } from './mathpool.js';
import { loadPack } from './pack.js';
import { store } from '../store.js';
import { compute, nextFrame } from './jobs.js';
import { pressSkill } from './input.js';
import { HERO, BASIC, TACTIC, ULT, ULT_MAX, FP_CAPS, FP_MOUSE } from './ability_contract.js';
import { nisan } from './skills.js';
import { ETKI, SUREN, SAYAC, SAYAC_KISA, kalan } from '../etki.js';
import { kartAc, kartKapa, kartCanli } from '../gorevKart.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href;
const DEG = 180 / Math.PI, RAD = Math.PI / 180;
const REST = Array.from({ length: 61 }, (_, i) => `translateX(${((i / 60 - 1) * 100).toFixed(1)}%)`), FADE = Array.from({ length: 21 }, (_, i) => String(i / 20));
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
const TIPS = [['WASD', 'Yürü'], ['Shift', 'Koş'], ['Sol tık', 'Saldır'], ['Sağ tık', 'Kalkan', 1], ['Sağ + Sol', 'Ağır vuruş', 1], ['G · V basılı', 'Nişan', 1], ['M', 'Harita', 1], ['[ ]', 'Fare hızı'], ['ESC', 'Kuşbakışı', 1]];
const TIPS_KEY = 'kule_fp_tips';      // kaç kez girildi: ilkinde tam liste, sonra kısası
// Yetenek çubuğu: 5 temel · 2 taktik · ulti mührü (ability_contract.js). Sunucunun tanımadığı yeteneğin yuvası gizlidir
const NAMES = { warcry: 'Nara', shieldwall: 'Duvar', quake: 'Darbe', rally: 'Boru', breach: 'Yarma', spear: 'Mızrak', banner: 'Sancak', doom: 'Kıyamet' };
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

const COMP_DEG = 150;                 // yön çubuğunun gösterdiği açı
const SEAM = 20;                      // şeritte 0° bu kadar içeridedir: KUZEY yazısı dikiş yerinde kesilmesin
const MAP_R = 45;                     // küçük haritanın yarıçapı (m)
const DANGERS = 2;                    // aynı anda gösterilen, görüş dışındaki hazırlık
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
// Kaleler ve inler. tür: 2 kendi kalem, 3 müttefik kale, 4 düşman kale, 5 in
const mkX = new Float32Array(MAX_MARK), mkZ = new Float32Array(MAX_MARK), mkT = new Uint8Array(MAX_MARK);
let mkN = 0;
// Yön çubuğundaki hedefler: kendi kalem, en yakın düşman kalesi, en yakın in. Görüş dışındaki, çubuğun ucunda okla bekler
const GOALS = [[2, 'own', 'Kalen'], [4, 'foe', 'Düşman kalesi'], [5, 'den', 'Kurt ini']];
const goals = GOALS.map(([t]) => ({ t, el: null, num: null, on: false, x: 0, z: 0, at: 0, px: 0, wrote: NaN, shown: false, side: 0, look: false, m: -1 }));
const order = [];                      // görünen hedefler, soldan sağa
// Çevre: yapılar yerinden oynamaz, 800'ünü her pakette ve haritada taramak yerine saniyede bir çevredekiler ayıklanır
const AROUND = 58;                    // m: haritanın köşesi (40) + bir saniyede alınan yol
const forts = [], around = [], crowd = [];
let structs = null, aroundAt = 0;
// Olay havuzları
const arcs = Array.from({ length: ARCS }, () => ({ el: null, at: -1, a: 0, k: 1, op: 0, rot: -1 }));
const dangers = Array.from({ length: DANGERS }, () => ({ el: null, until: -1, unit: null, x: 0, z: 0, on: false, rot: -1 }));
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
let lastYaw = NaN, marksDirty = true, mapAt = 0, mapX = 0, mapZ = 0, lastMx = NaN, lastMz = NaN, tipsUntil = 0, tipsAt = 0, unlockedAt = 0;

const CASTLE = 'M-8 8V-7H-4.5V-4H-1.8V-7H1.8V-4H4.5V-7H8V8H2.5V3A2.5 2.5 0 0 0 -2.5 3V8Z', DEN = 'M-8 7C-8 -1 -5 -7 0 -7C5 -7 8 -1 8 7H5L3 1L1 7H-1L-3 1L-5 7Z';
const shapeSvg = (d) => `<svg viewBox="-10 -10 20 20"><path d="${d}"/></svg>`;
const goal = ([, id, name]) => `<div class="fh-goal ${id}">${shapeSvg(id === 'den' ? DEN : CASTLE)}<p><span>${name}</span><b></b></p></div>`;
const ARROW = '<path d="M0 -17L12 13L0 6.5L-12 13Z" fill="#fffdf4" stroke="#16100a" stroke-width="3" stroke-linejoin="round"/>';
const LEGEND = [['me', ARROW.replace('stroke-width="3"', 'stroke-width="4"'), 'Sen', '-20 -20 40 40'], ['own', CASTLE, 'Kalen'], ['foe', CASTLE, 'Düşman kalesi'], ['ally', CASTLE, 'Müttefik kalesi'], ['den', DEN, 'Kurt ini'], ['unit', 'M0 -5A5 5 0 1 0 0 5A5 5 0 1 0 0 -5Z', 'Asker']];
const legend = ([id, d, name, box]) => `<span class="${id}">${box ? `<svg viewBox="${box}">${d}</svg>` : shapeSvg(d)}${name}</span>`;
const svgIcon = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const two = (d) => `<path class="o" d="${d}"/><path class="l" d="${d}"/>`;
const label = (id) => `<p><kbd>${FP_CAPS[id]}</kbd><span>${NAMES[id]}</span></p>`;
/** Basılı tutularak nişan alınanlar: tuş bırakılınca ne olur. Yarmanın hattı en çok NISAN_MS açık kalır (skills.js → YARMA_EN) */
const BIRAK = { spear: 'bırak: fırlat', breach: 'bırak: hücum' }, NISAN_MS = 4000;
/** Yan fare tuşu ipucu: farenin sol yanındaki iki düğmeden hangisi (1 arkadaki, 2 öndeki) */
const sideKey = (id) => {
  const n = Object.keys(FP_MOUSE).findIndex((k) => FP_MOUSE[k] === id);
  return n < 0 ? '' : `<em class="yan" title="${n + 1}. yan fare tuşu"><svg viewBox="0 0 16 20"><rect x="3" y="1" width="12" height="18" rx="6"/><path d="M9 1V7"/><path class="${n ? '' : 'v'}" d="M3 10.6V14"/><path class="${n ? 'v' : ''}" d="M3 5.4V8.8"/></svg>${n + 1}</em>`;
};
const skill = (id) => `<div class="fh-ab off" data-id="${id}"><div class="m"><i class="md"></i><i class="md s"></i><i class="cd"></i><b></b><i class="rdy"></i><i class="nope"></i>${sideKey(id)}</div>${label(id)}</div>`;
/** Ulti mührü: soğuk madalyon savaştıkça alttan kızarır (--ult), dolunca bütünü yanar */
const seal = (id) => `<div class="fh-ab ulti off" data-id="${id}"><div class="m"><i class="kor"></i><i class="md"></i><i class="md s"></i><i class="hb-kor"></i><b></b><i class="rdy"></i><i class="nope"></i></div>${label(id)}</div>`;
/** Süren etkinin kayışı: madalyon, etkilenen sayısı, kalan süre, soğuyan demir */
const strap = (id) => `<div class="fh-sur" data-id="${id}"><u><i class="md s"></i></u><em></em><b></b><i class="dmr"><i></i></i></div>`;
const orderBtn = ([id, key, name, tip, d]) => `<button type="button" class="fh-ord ${id}" data-ord="${id}" title="${tip} [${key}]"><kbd>${key}</kbd>${id === 'surround' ? svgIcon(d) : `<svg viewBox="0 0 20 20" fill="currentColor"><path d="${d}"/></svg>`}<span>${name}</span><b></b></button>`;
const kindBtn = ([, name], i) => `<button type="button" class="fh-kind" data-kind="${i}" title="Emri alacak sınıf: ${name} [T]"><span>${name}</span><b>0</b></button>`;
const HTML = `
<div class="fh-mid"><svg class="fh-threat" viewBox="-150 -150 300 300">${'<path d="M-10 -119L0 -133L10 -119L0 -124Z" opacity="0"/>'.repeat(WEDGES)}</svg></div>
<div class="fh-teh fh-arcs fh-mid">${'<svg class="fh-tehlike" viewBox="-100 -100 200 200"><path d="M-46 -84.9A96.6 96.6 0 0 1 46 -84.9L42.5 -78.6A89.4 89.4 0 0 0 -42.5 -78.6Z"/><path d="M-24 -84.6L-19 -76L-13 -86.6M-6 -87.6L0 -78L6 -87.6M13 -86.6L19 -76L24 -84.6"/></svg>'.repeat(DANGERS)}</div>
<div class="fh-arcs fh-mid">${'<svg class="fh-arc" viewBox="-100 -100 200 200"><path d="M-40 -80.6A90 90 0 0 1 40 -80.6A300 300 0 0 0 -40 -80.6Z" fill="#f0432b" stroke="#2a0906" stroke-width="1" stroke-linejoin="round"/></svg>'.repeat(ARCS)}</div>
<div class="fh-mid">
  <svg class="fh-ret" viewBox="-40 -40 80 80">
    <g class="t"><path class="uc" d="M0 -9.5L-2.9 -16L0 -24L2.9 -16ZM0 9.5L-2.9 16L0 24L2.9 16ZM-9.5 0L-16 -2.9L-24 0L-16 2.9ZM9.5 0L16 -2.9L24 0L16 2.9Z"/></g>
    <g class="sh">${two('M-19 -15C-12 -15 -5 -17 0 -21C5 -17 12 -15 19 -15C19 4 12 15 0 22C-12 15 -19 4 -19 -15Z')}</g>
    <g class="hat">${two('M-17 33L-4 8M17 33L4 8M-6 -9L0 -15L6 -9')}</g>
    <circle class="dot" r="2.2"/>
    <path class="far" d="M-9 -4V-9H-4M9 -4V-9H4M-9 4V9H-4M9 4V9H4"/>
  </svg>
  <div class="fh-range"></div>
  <svg class="fh-x" viewBox="-40 -40 80 80">${two('M-19 -19L-9 -9M19 -19L9 -9M-19 19L-9 9M19 19L9 9')}</svg>
  <svg class="fh-par" viewBox="-40 -40 80 80"><circle r="26"/><path d="M0 -38V-31M0 38V31M-38 0H-31M38 0H31M-27 -27L-22 -22M27 -27L22 -22M-27 27L-22 22M27 27L22 22"/></svg>
  <div class="fh-pips"><i></i><i></i><i></i></div>
  <div class="fh-word"></div>
</div>
<div class="fh-comp">${GOALS.map(goal).join('')}</div>
<div class="fh-tl">
  <div class="fh-clock plate"><i></i><span></span><b></b></div>
  <button type="button" class="fh-exit"><span>Kuşbakışı</span><kbd>ESC</kbd></button>
</div>
<div class="fh-map"><canvas></canvas><svg viewBox="-50 -50 100 100"><path d="M0 0L-30 -46A55 55 0 0 1 30 -46Z" fill="#fff3cf" opacity=".28"/><circle r="16" fill="none" stroke="#ffd76a" stroke-width="2.5"/><g transform="scale(.8)">${ARROW}</g></svg></div>
<div class="fh-rim"><i>K</i><i>D</i><i>G</i><i>B</i></div>
<button type="button" class="fh-loc" title="Bütün haritayı aç / kapat [M]"><i></i><span></span><kbd>M</kbd><em>Harita</em></button>
<div class="fh-big"><div>
  <header><b>Harita</b><span></span><kbd>M</kbd><em>Kapat</em></header>
  <div class="fh-all"><canvas></canvas><div class="fh-me"><i></i><svg viewBox="-20 -20 40 40">${ARROW}</svg><b>Buradasın</b></div></div>
  <footer>${LEGEND.map(legend).join('')}</footer>
</div></div>
<div class="fh-feed">${'<div><i></i><span></span></div>'.repeat(ROWS)}</div>
<div class="fh-life">
  <div class="fh-face"><i class="md"></i></div>
  <div class="fh-bars">
    <div class="fh-bar fh-hp"><u><i class="ghost"></i><i class="fill"></i></u><span></span></div>
    <div class="fh-bar fh-stm"><u><i class="fill"></i><i class="nope"></i></u></div>
  </div>
</div>
<div class="fh-loss"><b></b><b></b><b></b></div>
<div class="fh-etki">${SUREN.map(strap).join('')}</div>
<div class="fh-vaz" data-id="spear"><i class="md s"></i><kbd>${FP_CAPS.spear}</kbd><span>${BIRAK.spear}</span><kbd>Sağ tık</kbd><span>vazgeç</span><i class="dmr"><i></i></i></div>
<div class="fh-why"><span></span></div>
<div class="fh-abs">${BASIC.map(skill).join('')}<i class="ara"></i>${TACTIC.map(skill).join('')}<i class="ara"></i>${seal(ULT)}</div>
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

const anims = [];
/** Yeniden oynatılan tek animasyon nesnesi (sınıf sil-ekle hilesi reflow ister, bu istemez) */
function anim(el, frames, duration, easing = 'ease-out') {
  const a = el.animate(frames, { duration, easing });
  a.cancel();
  anims.push(a);
  return { play() { a.cancel(); a.play(); }, stop() { a.cancel(); }, sure(ms) { a.effect.updateTiming({ duration: ms }); } };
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

// ---------------------------------------------------------------- çizim: simgeler, yön çubuğu, harita

const HOUSE = new Path2D('M-5 5V-1L0 -6L5 -1V5Z'), TOWER = new Path2D('M-3.5 5V-5H-1.5V-3H1.5V-5H3.5V5Z');
const COLORS = ['', '', OWN, FRIEND, FOE, WILD], SIDE = [FOE, FRIEND, OWN];      // tür → renk · side() → renk
const SHAPES = [CASTLE, CASTLE, CASTLE, CASTLE, CASTLE, DEN].map((d) => new Path2D(d));

function icon(g, type, x, y, k) {
  g.setTransform(k, 0, 0, k, x, y);
  g.lineWidth = 3;
  g.stroke(SHAPES[type]);
  g.fillStyle = COLORS[type];
  g.fill(SHAPES[type]);
}

const comp = { cv: null, g: null, strip: null, fade: null, w: 0, h: 0, ppd: 0, css: 0, tag: 0 };

/** 360°'lik şerit bir kez çizilir; karede yalnız kaydırılarak kopyalanır. tag: bir hedef etiketinin eni (px) */
function buildCompass(cssW, cssH, tag) {
  const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
  const ppd = w / COMP_DEG, s = comp.strip;
  comp.cv.width = w; comp.cv.height = h;
  comp.w = w; comp.h = h; comp.ppd = ppd; comp.css = cssW; comp.tag = tag;
  comp.fade = comp.g.createLinearGradient(0, 0, w, 0);      // yazılar uçlarda söner
  for (const [at, a] of [[0, 0], [0.16, 1], [0.84, 1], [1, 0]]) comp.fade.addColorStop(at, `rgba(0,0,0,${a})`);
  s.width = Math.round(ppd * 360); s.height = h;
  const g = s.getContext('2d'), names = ['KUZEY', 'DOĞU', 'GÜNEY', 'BATI'];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 15) {
    const x = (d + SEAM) * ppd;
    if (d % 90 === 0) {
      g.font = `800 ${h * 0.56}px "Alegreya SC", Georgia, serif`;
      g.fillStyle = d === 0 ? '#ffd76a' : '#fff3cf';
      g.fillText(names[d / 90], x, h * 0.52);
    } else if (d % 90 !== 15 && d % 90 !== 75) {            // yazının iki yanı boş kalır
      const tall = d % 45 === 0;
      g.fillStyle = tall ? 'rgba(244,235,212,.8)' : 'rgba(244,235,212,.4)';
      g.fillRect(Math.round(x - dpr / 2), h * (tall ? 0.3 : 0.38), Math.max(1, Math.round(dpr)), h * (tall ? 0.4 : 0.24));
    }
  }
  lastYaw = NaN;
}

const heading = () => { const h = (-fp.p.yaw * DEG) % 360; return h < 0 ? h + 360 : h; };   // saat yönünde, 0 = kuzey (-Z)

function drawCompass() {
  const { g, w, h, ppd } = comp, hd = heading(), sw = comp.strip.width;
  g.clearRect(0, 0, w, h);
  let x = Math.round(w / 2 - (hd + SEAM) * ppd);
  while (x > 0) x -= sw;
  for (; x < w; x += sw) g.drawImage(comp.strip, x, 0);
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = comp.fade;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  placeGoals(hd);
}

/** Hedef etiketleri: yönünün altında durur, görüş dışındaki uçta bekler, üst üste gelenler yana itilir */
function placeGoals(hd) {
  const W = comp.css, tw = comp.tag, lo = tw / 2, hi = W - lo;
  order.length = 0;
  for (let i = 0; i < goals.length; i++) {
    const q = goals[i];
    if (q.shown !== q.on) { q.shown = q.on; q.el.classList.toggle('on', q.on); }
    if (!q.on) continue;
    const dx = q.x - fp.p.x, dz = q.z - fp.p.z, m = Math.round(hypot(dx, dz));
    let a = Math.atan2(dx, -dz) * DEG - hd;
    a -= Math.round(a / 360) * 360;
    q.at = W / 2 + a * W / COMP_DEG;
    q.px = Math.max(lo, Math.min(hi, q.at));
    const side = q.at < lo ? -1 : q.at > hi ? 1 : 0, look = Math.abs(a) < 5;
    if (q.side !== side) { q.side = side; q.el.classList.toggle('sol', side < 0); q.el.classList.toggle('sag', side > 0); }
    if (q.look !== look) { q.look = look; q.el.classList.toggle('look', look); }
    if (q.m !== m) { q.m = m; q.num.textContent = `${m} m`; }
    let k = order.length;
    for (; k > 0 && order[k - 1].at > q.at; k--) order[k] = order[k - 1];
    order[k] = q;
  }
  const n = order.length;
  for (let i = 1; i < n; i++) order[i].px = Math.max(order[i].px, order[i - 1].px + tw);
  for (let i = n - 1, max = hi; i >= 0; i--, max -= tw) order[i].px = Math.min(order[i].px, max);
  for (let i = 0; i < n; i++) {
    const q = order[i], x = Math.round((q.px - lo) * 2) / 2;
    if (q.wrote !== x) { q.wrote = x; q.el.style.transform = `translate3d(${x}px,0,0)`; }
  }
}

/** Türünün en yakını hedef olur; eskisi belirgin uzak kalmadıkça değişmez (iki in arasında gidip gelmesin) */
function pickGoals() {
  for (let i = 0; i < goals.length; i++) {
    const q = goals[i];
    let best = -1, bd = 1e9;
    for (let k = 0; k < mkN; k++) {
      if (mkT[k] !== q.t) continue;
      let d = hypot(mkX[k] - fp.p.x, mkZ[k] - fp.p.z);
      if (q.on && mkX[k] === q.x && mkZ[k] === q.z) d *= 0.88;
      if (d < bd) { bd = d; best = k; }
    }
    q.on = best >= 0;
    if (q.on) { q.x = mkX[best]; q.z = mkZ[best]; }
  }
}

const map = { g: null, size: 0, base: null, meta: null, season: '', loading: '', ppm: 1, dots: null, dot: 0 };
const big = { g: null, open: false, w: 0, h: 0, k: 1, x0: 0, z0: 0, at: 0, pose: '' };       // bütün harita (M); w, h, k: CSS pikseli

// Topraklar: bölge biçimleri maçta bir kez kurulur (metre), boyası sahibine göre her çizimde seçilir
const TINT = ['rgba(240,45,30,.42)', 'rgba(70,215,140,.26)', 'rgba(255,200,50,.36)'];      // side() sırası
const land = { c: null, zones: [], edges: [], zone: -1 };

function buildLand() {
  const c = store.continent;
  if (!c?.zones || land.c === c) return;
  land.c = c; land.zone = -1;
  const trace = (pts, ring) => {
    const p = new Path2D(), o = { p, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    pts.forEach(([a, b], i) => {
      const x = lx2x(a), z = ly2z(b);
      if (i) p.lineTo(x, z); else p.moveTo(x, z);
      o.x0 = Math.min(o.x0, x); o.x1 = Math.max(o.x1, x); o.z0 = Math.min(o.z0, z); o.z1 = Math.max(o.z1, z);
    });
    if (ring) p.closePath();
    return o;
  };
  land.zones = c.zones.map((z) => trace(z.poly, true));
  land.edges = c.edges.filter((e) => e.zoneB >= 0 && e.path?.length > 1).map((e) => Object.assign(trace(e.path, false), { a: e.zoneA, b: e.zoneB }));
}

/** Toprakların boyası ve sahibi değişen yerdeki sınır çizgisi. (ox, oz): dünyanın sıfır noktası, k: px/m, u: çizgi kalınlığı */
function drawLand(g, ox, oz, k, W, H, u) {
  const own = store.zoneOwners, Z = land.zones, L = land.edges;
  const out = (o) => o.x1 * k + ox < 0 || o.x0 * k + ox > W || o.z1 * k + oz < 0 || o.z0 * k + oz > H;
  g.setTransform(k, 0, 0, k, ox, oz);
  for (let i = 0; i < Z.length; i++) {
    if (!own[i] || out(Z[i])) continue;
    g.fillStyle = TINT[side(own[i])];
    g.fill(Z[i].p);
  }
  g.lineJoin = g.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = pass ? 'rgba(255,246,218,.9)' : 'rgba(10,16,22,.55)';
    g.lineWidth = (pass ? 1.3 : 3) * u / k;
    for (let i = 0; i < L.length; i++) if ((own[L[i].a] || null) !== (own[L[i].b] || null) && !out(L[i])) g.stroke(L[i].p);
  }
  g.lineCap = 'butt';
}

/** Komutanın bastığı bölge ve haritanın altındaki yazı */
function whereAmI(g) {
  const Z = land.zones, x = fp.p.x, z = fp.p.z;
  const inside = (o) => o && x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && g.isPointInPath(o.p, x, z);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!inside(Z[land.zone])) { const i = Z.findIndex(inside); if (i >= 0) land.zone = i; }     // kıyıda, köprüde son bölge kalır
  const id = store.zoneOwners[land.zone], w = id ? side(id) : -1, nick = store.players[id]?.nickname;
  const msg = land.zone < 0 ? '' : w < 0 ? 'Sahipsiz toprak' : w === 2 ? 'Kendi toprağın' : w === 1 ? `Müttefik: ${nick || 'toprağı'}` : `Düşman: ${nick || 'toprağı'}`;
  if (last.loc !== msg) { last.loc = msg; E.loc.textContent = E.bigLoc.textContent = msg; }
  if (last.locC !== w) { last.locC = w; E.locC.style.background = w < 0 ? '#b9b4a4' : SIDE[w]; }
}

/** Harita zemini (hud_data.js, ayrı iş parçacığında çizilir) */
async function loadMap(season) {
  const mapId = store.mapId, key = `${mapId}_${season}`;
  if (map.loading === key) return;
  map.loading = key;
  const [pack, { image }] = await Promise.all([loadPack(`${DIR}map_${mapId}.kfp`), compute('./hud_data.js', { dir: DIR, mapId, season })]);
  if (dead || map.loading !== key) { image.close(); return; }
  map.base?.close();
  map.meta = pack.meta; map.base = image;
  mapAt = big.at = 0;
  sizeBig();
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

/** Birlik noktaları bir kez çizilir: [benim, müttefik, düşman] × [asker, komutan] */
function buildDots() {
  const u = dpr * em / 10, D = Math.ceil(7.6 * u + 2 * dpr) + 2 & ~1, c = map.dots, g = c.getContext('2d');
  c.width = D * 6; c.height = D; map.dot = D;
  g.lineWidth = 2 * dpr; g.strokeStyle = 'rgba(8,13,19,.85)';
  for (let i = 0; i < 6; i++) {
    g.fillStyle = SIDE[2 - (i >> 1)];
    g.beginPath(); g.arc(D * (i + 0.5), D / 2, (i & 1 ? 3.8 : 2.4) * u, 0, 7); g.stroke(); g.fill();
  }
}

/** crowd[0..n-1]: önce dost, sonra düşman (düşman üstte kalır) */
function drawDots(g, n, ox, oz, k) {
  const D = map.dot;
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
    const u = crowd[i];
    if ((u.rel === 2 ? 1 : 0) !== pass) continue;
    g.drawImage(map.dots, (u.rel * 2 + (u.kind === 'commander' ? 1 : 0)) * D, 0, D, D, Math.round(u.x * k + ox) - (D >> 1), Math.round(u.z * k + oz) - (D >> 1), D, D);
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
  buildLand();
  drawLand(g, ox, oz, k, S, S, dpr);
  // Yapılar: duvar küçük kare, kule burç, kamp ve ötekiler ev
  const uk = dpr * em / 12;
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,13,19,.85)'; g.lineWidth = 2.4;
  for (let i = 0; i < around.length; i++) {
    const s = around[i], c = s.code, o = structShift(c);
    if (c === 99) continue;
    const x = Math.round(grid2x(s.gx + o, s.gy + o) * k) + ox, z = Math.round(grid2z(s.gx + o, s.gy + o) * k) + oz;
    if (x > S || x < 0 || z > S || z < 0) continue;
    g.fillStyle = s.ownerId ? SIDE[side(s.ownerId)] : '#b9b4a4';
    if (c <= 2) { const a = Math.max(2, Math.round(1.1 * k)); g.setTransform(1, 0, 0, 1, x - (a >> 1), z - (a >> 1)); g.fillRect(0, 0, a, a); continue; }
    g.setTransform(uk, 0, 0, uk, x, z);
    const p = c <= 6 ? TOWER : HOUSE;
    g.stroke(p); g.fill(p);
  }
  drawDots(g, units ? units.near(px, pz, Math.ceil(R * 1.42), crowd) : 0, ox, oz, k);
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,13,19,.9)';
  const ik = dpr * em / 9;
  // Kaleler ve inler: harita dışındaysa kenara yapışır
  for (let i = 0; i < mkN; i++) {
    if (mkT[i] < 2) continue;
    let x = (mkX[i] - px) * k, z = (mkZ[i] - pz) * k;
    const d = hypot(x, z), lim = MAP_R * k * 0.86, out = d > lim;
    if (out) { if (mkT[i] !== 2) continue; x *= lim / d; z *= lim / d; }     // yalnız kendi kalen kenarda gösterilir
    icon(g, mkT[i], half + x, half + z, ik * (out ? 0.8 : 1));
  }
  whereAmI(g);
}

/** Büyük haritanın ölçüsü: üstte yön çubuğuna, altta yeteneklere yer bırakır */
function sizeBig() {
  const M = map.meta;
  if (!M) return;
  buildLand();
  let { x0, x1, z0, z1 } = M;                // açık deniz kırpılır: karanın çevresinde 9 m pay kalır
  if (land.zones.length) {
    const edge = (f, key) => f(...land.zones.map((o) => o[key]));
    x0 = Math.max(x0, edge(Math.min, 'x0') - 9); x1 = Math.min(x1, edge(Math.max, 'x1') + 9);
    z0 = Math.max(z0, edge(Math.min, 'z0') - 9); z1 = Math.min(z1, edge(Math.max, 'z1') + 9);
  }
  const ratio = (x1 - x0) / (z1 - z0), W = window.innerWidth, H = window.innerHeight, narrow = W < 110 * em;
  big.w = Math.round(Math.max(200, Math.min(narrow ? W - 4 * em : W - 52 * em, 110 * em, (H - (narrow ? 56 : 33) * em) * ratio)));
  big.h = Math.round(big.w / ratio);
  big.k = big.w / (x1 - x0);
  big.x0 = x0; big.z0 = z0;
  E.all.style.width = `${big.w}px`; E.all.style.height = `${big.h}px`;
  E.bigCv.width = Math.round(big.w * dpr); E.bigCv.height = Math.round(big.h * dpr);
  big.at = 0; big.pose = '';
}

function openBig(v) {
  big.open = v; big.at = 0;
  cls('harita', root, 'harita', v);
  document.getElementById('app')?.classList.toggle('fp-harita', v && !root.classList.contains('dar'));      // haber levhası pencerenin başlığından soldaki boş sütuna iner
}

/** Bütün kıta: topraklar, birlikler, adlarıyla kaleler, inler */
function drawBig(units) {
  const g = big.g, W = E.bigCv.width, H = E.bigCv.height, k = big.k * dpr, ox = -big.x0 * k, oz = -big.z0 * k, M = map.meta;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingQuality = 'medium';
  g.drawImage(map.base, M.x0 * k + ox, M.z0 * k + oz, (M.x1 - M.x0) * k, (M.z1 - M.z0) * k);
  buildLand();
  drawLand(g, ox, oz, k, W, H, 1.3 * dpr);
  drawDots(g, units ? units.near(fp.p.x, fp.p.z, 1000, crowd) : 0, ox, oz, k);
  const ik = dpr * em / 8;
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,13,19,.9)';
  for (let i = 0; i < mkN; i++) icon(g, mkT[i], mkX[i] * k + ox, mkZ[i] * k + oz, ik * (mkT[i] === 5 ? 0.8 : 1));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.font = `800 ${1.25 * em * dpr}px ${getComputedStyle(root).fontFamily}`;
  g.textAlign = 'center'; g.textBaseline = 'top'; g.lineWidth = 3.5 * dpr;
  let alt = false;                                  // kale hemen yukarıda: "Buradasın" okun altına iner, iki yazı üst üste binmez
  for (let i = 0; i < forts.length; i++) {
    const s = forts[i], w = side(s.ownerId), name = w === 2 ? 'Kalen' : store.players[s.ownerId]?.nickname || 'Kale';
    const x = grid2x(s.gx, s.gy) * k + ox, z = grid2z(s.gx, s.gy) * k + oz + 9.5 * ik;
    const mx = fp.p.x * k + ox - x, mz = fp.p.z * k + oz - z;
    if (Math.abs(mx) < 7 * em * dpr && mz > -1.5 * em * dpr && mz < 5.5 * em * dpr) alt = true;
    g.strokeText(name, x, z);
    g.fillStyle = ['#ffc4b8', '#c9f7ce', '#ffe9ad'][w];
    g.fillText(name, x, z);
  }
  cls('meAlt', E.me, 'alt', alt);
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

/** Rakip ulti, darbe ya da mızrak hazırlıyor ve biz alanındayız: kaynağı görüş dışındaysa kenardaki yay yönünü gösterir */
function onEvent(e) {
  if (e.type === 'castEnd') {
    for (let i = 0; i < DANGERS; i++) if (dangers[i].unit === e.unitId) dangers[i].until = -1;
    return;
  }
  if (e.type !== 'cast' || (e.ab !== 'doom' && e.ab !== 'quake' && e.ab !== 'spear') || side(e.ownerId) !== 0) return;
  const x = lx2x(e.x), z = ly2z(e.y), dx = fp.p.x - x, dz = fp.p.z - z, d = hypot(dx, dz);
  if (e.ab === 'spear') {
    const fx = e.fx / LX, fz = e.fy / LY, l = hypot(fx, fz) || 1, along = (dx * fx + dz * fz) / l;      // yön mantıksaldan metreye
    if (along < -1 || along > (e.lm || 20) + 3 || Math.abs(dx * fz - dz * fx) / l > 3) return;          // hat yanımızdan geçmiyor
  } else if (d > (e.rm || 5) + 3) return;
  let q = dangers[0];
  for (let i = 1; i < DANGERS; i++) if (q.unit !== e.unitId && (dangers[i].unit === e.unitId || dangers[i].until < q.until)) q = dangers[i];
  q.unit = e.unitId; q.x = x; q.z = z;
  q.until = fp.now + (e.ms || 400) + 250;
}

function drawDangers(now) {
  for (let i = 0; i < DANGERS; i++) {
    const q = dangers[i];
    let on = now < q.until, k = 0;
    if (on) {
      let a = Math.atan2(q.x - fp.p.x, fp.p.z - q.z) + fp.p.yaw;          // bakışa göre: 0 ön
      a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
      on = Math.abs(a) > 0.7;                                             // 40° içi zaten ekranda
      k = Math.round(a * DEG * 2);
      if (k < 0) k += 720;
      if (k > 719) k = 0;
    }
    if (q.on !== on) { q.on = on; q.el.classList.toggle('on', on); }
    if (on && q.rot !== k) { q.rot = k; q.el.style.transform = ROT[k]; }
  }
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

/** Dövüş (saldırı, kalkan, yara), nişan ya da yetenek başlayınca ipuçları kapanır; 3 sn'den az göründüyse görülmüş sayılmaz */
function closeTips() {
  const now = performance.now();
  if (now >= tipsUntil) return;
  if (now < tipsAt + 3000) tipsCounted = true;
  tipsUntil = 0;
}

function onMode(m) {
  root.classList.toggle('on', m === MODE.FPS);
  if (m === MODE.FPS) drawEffects();        // girişte zaten süren etki ipucunu kapatmasın: yalnız sonradan başlayan kapatır
  if (m === MODE.FPS) { tipsAt = performance.now(); tipsUntil = tipsAt + (seen ? 3800 : 10000); }
}

// ---------------------------------------------------------------- yetenekler
// Beklemeyi skills.js yürütür (fp.c.cd). O modül yüklü değilse burada izlenir: 'ability' olayı başlatır, paketteki tam saniye düzeltir.

const slotOf = (id) => { if (id === ULT) return E.ult; for (let i = 0; i < E.abs.length; i++) if (E.abs[i].id === id) return E.abs[i]; return null; };

/** Sunucunun yetenek ayarı: tanımadığı yeteneğin yuvası gizli kalır. skills.js yoksa yalnız combat.js'in yürüttüğü ikisi görünür */
function readSkills() {
  skillCfg = store.config;
  for (const a of [...E.abs, E.ult]) {
    const ab = skillCfg?.heroAbilities?.[HERO]?.[a.id];
    a.on = !!ab && (!!fp.c.cd || a.id === 'warcry' || a.id === 'breach'); a.max = ab?.cd || 30; a.label = ab?.label || '';
    a.el.classList.toggle('off', !a.on);
  }
}

/** Sunucu yukarı yuvarlanmış tam saniye yollar: yalnız belirgin sapma düzeltilir */
let isitmaGeri = null;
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
  if (e.id !== ULT) { a.left = a.max; a.hold = fp.now + 800; }
  a.press.play();
  if (e.id === 'rally') markOrder('');      // boru yeni bir emirdir
}

function onDenied(msg, what) {
  if (what === 'order') return word(msg);
  if (msg === '') { answered = fp.frame; return; }            // mızraktan vazgeçildi: ret değil
  const id = what || fp.in.skill || (fp.now - pressAt < 1500 ? pressId : ''), a = id ? slotOf(id) : null;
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
function countArmy() {
  const U = store.units;
  armyN.fill(0); trailN.fill(0);
  for (let i = 0; i < U.length; i++) {
    const u = U[i];
    if (u.o !== store.myPlayerId || u.hr || u.hp <= 0) continue;
    const k = u.t === 'archer' ? 2 : u.t === 'knight' ? 3 : 1;
    armyN[0]++; armyN[k]++;
    if (u.fl) { trailN[0]++; trailN[k]++; }
  }
  for (let i = 0; i < E.kinds.length; i++) {
    const k = E.kinds[i];
    if (k.n === armyN[i]) continue;
    k.n = armyN[i];
    k.num.textContent = k.n;
    k.el.classList.toggle('none', !k.n);
  }
  cls('noArmy', E.army, 'none', !armyN[0]);
  showTrail();
}

/** Ölçüler pencereden hesaplanır (fp.css'teki yerleşimle aynı sayılar): düzen okunmaz, girişte reflow olmaz */
function measure() {
  const W = window.innerWidth, H = window.innerHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  em = Math.max(8, Math.min(5 + 0.007 * H, 0.008 * W, 24));        // 720p'de 10 px, 1080p'de 12,6 px
  const narrow = W < 110 * em, mw = narrow ? 17 : 21, w = narrow ? Math.min(48 * em, W - 23.5 * em) : Math.min(48 * em, W - 84 * em);
  root.style.fontSize = `${em}px`;
  root.style.setProperty('--cw', `${w}px`);
  root.classList.toggle('dar', narrow);
  root.style.setProperty('--mw', `${mw}em`);
  // Dört kayış birden: şerit ortada kalır, sağ ucu ordu panelinin solunda biter (panel: geniş pencerede 17,2 em, darda 8 em)
  const sw = Math.min(23.5, (W / em - 2 * (narrow ? 9 : 18.4) - 3 * (narrow ? 0.6 : 1.1)) / 4);
  root.style.setProperty('--sw', `${sw.toFixed(2)}em`);
  sozEn = (sw - 12.5) / 0.48 - 6.7;         // "asker hücumda" 13 harf: 22em; "asker iyileşiyor" 16 harf: 23.5em ister
  for (const k of E.sur) k.n = -1;
  const brief = w < 40 * em;               // dar çubukta hedefin adı yazılmaz, simgesi ve uzaklığı kalır
  E.comp.classList.toggle('kisa', brief);
  buildCompass(w, 2.8 * em, (brief ? 8.4 : 13.4) * em);
  for (const q of goals) q.wrote = NaN;
  map.size = Math.round((mw + 3) * em * dpr);
  E.mapCv.width = E.mapCv.height = map.size;
  map.ppm = mw / 2 * em * dpr / MAP_R;    // mw em çap = 2 × MAP_R
  buildDots();
  sizeBig();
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

/** Hangi yeteneğin nişanı açık: 'spear', 'breach' ya da '' */
const nisanli = () => (fp.c.cast.aiming ? 'spear' : nisan.yarma ? 'breach' : '');

/** Nişan başladı: levha o yeteneğin sözünü ve süresini gösterir. Açılıp kapanırken bir kez yazılır */
function nisanYaz(id) {
  if (last.nisan === id) return;
  last.nisan = id;
  E.ret.classList.toggle('mizrak', !!id); E.vaz.classList.toggle('on', !!id); root.classList.toggle('nisanda', !!id);
  if (!id) return;
  closeTips();
  E.vaz.dataset.id = id; E.vazTus.textContent = FP_CAPS[id]; E.vazSoz.textContent = BIRAK[id];
  E.vazSure.sure(id === 'spear' ? (store.config?.heroAbilities?.[HERO]?.spear?.holdMax || 4) * 1000 / (store.timeScale || 1) : NISAN_MS);
  E.vazSure.play();
}

/** Nişan açıkken: 2 = hatta düşman var */
function laneState(id) {
  const ab = store.config?.heroAbilities?.[HERO]?.[id];
  if (!ab) return 0;
  const fx = -Math.sin(fp.p.yaw), fz = -Math.cos(fp.p.yaw), w = id === 'breach' ? (ab.width || 22) / LX : ab.widthM || 0.9;
  for (let i = 0; i < foeN; i++) {
    const dx = foeX[i] - fp.p.x, dz = foeZ[i] - fp.p.z, along = dx * fx + dz * fz;
    if (along > 0 && along - foeR[i] < ab.rangeM && Math.abs(dx * fz - dz * fx) < w + foeR[i]) return 2;
  }
  return 0;
}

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

/** Ulti mührü: doluluk ve sayı değişince yazılır; dolduğu an bir kez tutuşur, sonra sakin yanar */
function updateUlt(a) {
  if (!a.on) return;
  const u = Math.floor(Math.max(0, Math.min(1, fp.c.ult / ULT_MAX)) * 100);
  if (a.u === u) return;
  const was = a.u;
  a.u = u;
  a.el.style.setProperty('--ult', u / 100);
  a.num.textContent = u > 0 && u < 100 ? u : '';
  if ((was >= 100) !== (u >= 100)) a.el.classList.toggle('dolu', u >= 100);
  if (u >= 100 && was >= 0) { a.ready.play(); a.ignite.play(); }
}

function updateSkill(a, dt) {
  if (!a.on) return;
  const busy = a.id === last.nisan;
  if (a.busy !== busy) { a.busy = busy; a.el.classList.toggle('elde', busy); }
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
}

let sozEn = 99;                           // kayışa sığan sözün harf sayısı: dar pencerede kısası yazılır
/** Süren etkiler (paketle): çubuğun üstünde kayış, kendi yuvası kızgın. Demirin kısalması geçişle akar, her karede yazılmaz */
function drawEffects() {
  let var_ = false;
  for (let i = 0; i < E.sur.length; i++) {
    const k = E.sur[i], e = ETKI[k.id];
    if (k.on !== e.on) { if (e.on) closeTips(); k.on = e.on; k.el.classList.toggle('on', e.on); slotOf(k.id)?.el.classList.toggle('hot', e.on); k.q = k.s = k.n = -1; }
    if (!e.on) continue;
    var_ = true;
    const left = kalan(e), q = Math.round(Math.min(1, left / e.sure) * 60), s = Math.ceil(left);
    if (k.q !== q) { k.q = q; k.dmr.style.transform = REST[q]; }
    if (k.s !== s) { k.s = s; k.sn.textContent = `${s} sn`; }
    if (k.n !== e.say) { k.n = e.say; k.say.textContent = `${e.say} ${SAYAC[k.id].length > sozEn ? SAYAC_KISA[k.id] : SAYAC[k.id]}`; }
  }
  cls('etkili', root, 'etkili', var_);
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
    dead = false; anims.length = 0;
    root = document.createElement('div');
    root.className = 'fh';
    root.innerHTML = HTML;
    try { seen = Number(localStorage.getItem(TIPS_KEY)) || 0; } catch { /* gizli pencere */ }
    const $ = (s) => root.querySelector(s), all = (s) => [...root.querySelectorAll(s)];
    E = {
      comp: $('.fh-comp'), clock: $('.fh-clock'), emblem: $('.fh-clock i'), season: $('.fh-clock span'), time: $('.fh-clock b'),
      ret: $('.fh-ret'), x: $('.fh-x'), pips: $('.fh-pips'), pip: all('.fh-pips i'), word: $('.fh-word'),
      mapCv: $('.fh-map canvas'), cone: $('.fh-map svg'), loc: $('.fh-loc span'), locC: $('.fh-loc i'),
      bigCv: $('.fh-all canvas'), all: $('.fh-all'), me: $('.fh-me'), meArrow: $('.fh-me svg'), bigLoc: $('.fh-big header span'),
      hp: $('.fh-hp'), hpFill: $('.fh-hp .fill'), hpGhost: $('.fh-hp .ghost'), hpText: $('.fh-hp span'),
      stm: $('.fh-stm'), stmFill: $('.fh-stm .fill'), tips: $('.fh-tips'), lock: $('.fh-lock'), life: $('.fh-life'),
      range: $('.fh-range'), vaz: $('.fh-vaz'), vazTus: $('.fh-vaz kbd'), vazSoz: $('.fh-vaz span'), threat: $('.fh-threat'), wedge: all('.fh-threat path'), bar: $('.fh-abs'), why: $('.fh-why span'), army: $('.fh-army'),
    };
    comp.cv = document.createElement('canvas');
    comp.g = comp.cv.getContext('2d');
    comp.strip = document.createElement('canvas');
    E.comp.prepend(comp.cv);
    all('.fh-goal').forEach((el, i) => Object.assign(goals[i], { el, num: el.querySelector('b'), on: false, shown: false, side: 0, look: false, m: -1, wrote: NaN }));
    map.g = E.mapCv.getContext('2d', { alpha: false });
    map.dots = document.createElement('canvas');
    big.g = E.bigCv.getContext('2d', { alpha: false });
    big.open = false; land.c = null;

    E.xAnim = anim(E.x, [{ opacity: 1, transform: 'scale(1.35)' }, { opacity: 1, transform: 'scale(.95)', offset: 0.25 }, { opacity: 1, transform: 'scale(1)', offset: 0.6 }, { opacity: 0, transform: 'scale(1)' }], 420);
    E.parAnim = anim($('.fh-par'), [{ opacity: 1, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.35 }, { opacity: 0, transform: 'scale(1.5)' }], 520);
    E.wordAnim = anim(E.word, [{ opacity: 0, transform: 'translateY(.4em)' }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.7 }, { opacity: 0, transform: 'none' }], 1100, 'linear');
    E.vazSure = anim($('.fh-vaz .dmr i'), [{ transform: 'none' }, { transform: 'translateX(-100%)' }], NISAN_MS, 'linear');
    E.nopeAnim = anim($('.fh-stm .nope'), [{ opacity: 1 }, { opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], 500, 'linear');
    E.shAnim = anim($('.fh-ret .sh'), [{ opacity: 1, transform: 'scale(1.3)' }, { opacity: 1, transform: 'none' }], 200);
    E.whyAnim = anim($('.fh-why'), [{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 1700, 'linear');
    E.loss = all('.fh-loss b').map((el) => ({ el, a: anim(el, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 1, offset: 0.5 }, { opacity: 0, transform: 'translateY(-2.2em)' }], 1100) }));
    E.abs = all('.fh-ab').map((el) => ({
      el, id: el.dataset.id, cd: el.querySelector('.cd'), num: el.querySelector('b'),
      on: false, max: 30, label: '', left: 0, hold: 0, q: 0, s: 0, rest: 0,        // left: kalan sn; q, s, rest: son yazılanlar
      ready: anim(el.querySelector('.rdy'), [{ opacity: 1, transform: 'scale(.9)' }, { opacity: 0, transform: 'scale(1.3)' }], 600),
      nope: anim(el.querySelector('.nope'), [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], 520),
      shake: anim(el.querySelector('.m'), [{ transform: 'translateX(-.4em)' }, { transform: 'translateX(.35em)' }, { transform: 'translateX(-.2em)' }, { transform: 'none' }], 240, 'linear'),
      press: anim(el.querySelector('.m'), [{ transform: 'scale(.88)' }, { transform: 'none' }], 180),
      busy: false, ignite: null, u: -1,
    }));
    E.ult = E.abs.pop();                    // mühür beklemeyle değil göstergeyle dolar
    E.ult.ignite = anim(E.ult.el.querySelector('.kor'), [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.55)', offset: 0.3 }, { opacity: 1, transform: 'none' }], 900);
    E.sur = all('.fh-sur').map((el) => ({ el, id: el.dataset.id, say: el.querySelector('em'), sn: el.querySelector('b'), dmr: el.querySelector('.dmr i'), on: false, q: -1, s: -1, n: -1 }));
    all('.fh-tehlike').forEach((el, i) => Object.assign(dangers[i], { el, until: -1, unit: null, on: false, rot: -1 }));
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
    tap(E.bar, (d) => { kartKapa(); pressSkill(d.id); });
    // Görev kartı: Tab imleci yuvanın üstündeyken
    for (const a of [...E.abs, E.ult]) {
      a.el.addEventListener('pointerenter', () => { if (fp.in.tactical && kartAc(a.id, { dugme: a.el, tus: FP_CAPS[a.id], ust: true, kok: root })) kartCanli(true); });
      a.el.addEventListener('pointerleave', kartKapa);
    }
    tap($('.fh-loc'), () => openBig(!big.open));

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
    root.classList.add('on', 'harita');
    // Bekleme dilimi ve ulti koru da çizilsin: ilk yetenekte derlenince ekran 0,1-0,2 sn takılıyordu
    const a = E.abs[0], u = E.ult.el, was = [a.el.className, a.cd.style.cssText, u.className];
    isitmaGeri = () => { isitmaGeri = null; [a.el.className, a.cd.style.cssText, u.className] = was; };
    a.el.classList.remove('off'); u.classList.remove('off');
    a.el.classList.add('cool', 'elde'); u.classList.add('dolu'); a.cd.style.setProperty('--cd', '.5');
    for (const p of parts) { p.style.visibility = ''; await nextFrame(); await nextFrame(); }
    isitmaGeri?.();
    h.inert = false;
    h.style.opacity = '';
    root.classList.toggle('harita', big.open);
    if (fp.mode === MODE.RTS) { h.style.visibility = 'hidden'; root.classList.remove('on'); }
  },

  enter() {
    isitmaGeri?.();                       // ısıtma sürerken girildi: düğmeler canlı hâline döner
    root.classList.remove('on');
    for (const a of anims) if (a.playState !== 'idle') a.cancel();     // önceki girişte yarım kalan yazı ve işaret yeniden belirmesin
    foeN = mkN = 0; structs = null;
    openBig(false);
    mapAt = 0; marksDirty = true; tipsUntil = 0; unlockedAt = 0;
    for (const a of arcs) { a.at = -1; if (a.op) { a.op = 0; a.el.style.opacity = '0'; } }
    if (skillCfg !== store.config) readSkills();
    for (const a of E.abs) { a.hold = 0; syncSkill(a, true); }
    pressId = ''; pressAt = -1e9; answered = -1; tipsCounted = false;
    orderAt = 0;
    setKind(0); markOrder('');
    wD.fill(1e9); drawThreat();
    for (const q of dangers) { q.until = -1; q.unit = null; if (q.on) { q.on = false; q.el.classList.remove('on'); } }
    E.ult.u = -1; E.ult.el.classList.remove('dolu');
    nisanYaz('');
    cls('kisa', E.tips, 'kisa', seen > 0);
    for (const r of rows) { r.at = r.slot = -1; r.el.style.opacity = '0'; }
    cls('tips', E.tips, 'on', false);
    if (resized) measure();
    subs = [
      on('mode', onMode), on('hit', onHit), on('kill', onKill), on('hurt', onHurt), on('ability', onAbility),
      on('block', () => E.shAnim.play()),
      on('parry', () => { E.parAnim.play(); word('Savuşturma!'); }),
      on('exhausted', () => { E.nopeAnim.play(); word('Nefesin tükendi'); }),
      on('denied', onDenied), on('event', onEvent), on('ability', closeTips), on('swing', closeTips), on('hurt', closeTips),
    ];
  },

  onSeason(ctx) { loadMap(ctx.season).catch(() => {}); },

  onState(_, ctx) {
    // Yakındaki hedefler, kaleler ve inler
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
    pickGoals();
    const ga = Math.round(px * Math.SQRT2), gb = Math.round(pz * Math.SQRT2);
    for (let i = 0; i < around.length; i++) {
      const s = around[i], c = s.code, o = structShift(c), u = s.gx - s.gy - ga, v = s.gx + s.gy - gb;
      if (u * u + v * v < 1250 && side(s.ownerId) === 0) foe(grid2x(s.gx + o, s.gy + o), grid2z(s.gx + o, s.gy + o), structRadius(c), px, pz);
    }
    const n = ctx.units ? ctx.units.near(px, pz, 45, crowd) : 0, ix = px | 0, iz = pz | 0;
    wD.fill(1e9); wHot.fill(0);
    for (let i = 0; i < n; i++) {                       // ön eleme tam metreyle: ondalıklı ara değer üretilmez
      const u = crowd[i], dx = (u.x | 0) - ix, dz = (u.z | 0) - iz, dd = dx * dx + dz * dz;
      if (u.rel !== 2) continue;
      if (dd < 600) foe(u.x, u.z, pad, px, pz);
      if (dd < NEAR_FOE * NEAR_FOE) {
        const a = Math.atan2(u.x - px, pz - u.z), w = ((a / (2 * Math.PI) + 1) * WEDGES | 0) % WEDGES;
        if (dd < wD[w]) { wD[w] = dd; wA[w] = a; }
        if (u.state === 'attack') wHot[w] = 1;
      }
    }
    marksDirty = true;
    drawThreat();
    drawEffects();
    kartCanli();
    countArmy();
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

    // Yön çubuğu: yalnız bakış dönünce ya da hedefler yenilenince
    if (marksDirty || Math.abs(p.yaw - lastYaw) > 0.0009) { lastYaw = p.yaw; marksDirty = false; drawCompass(); }

    // Küçük harita: 5 Hz çizim, aradaki kareler kaydırma
    if (now - mapAt > 200 || !mapAt) { mapAt = now; drawMap(ctx.units); }
    const mx = Math.round((mapX - p.x) * map.ppm / dpr * 4) / 4, mz = Math.round((mapZ - p.z) * map.ppm / dpr * 4) / 4;
    if (mx !== lastMx || mz !== lastMz) { lastMx = mx; lastMz = mz; E.mapCv.style.transform = `translate3d(${mx}px,${mz}px,0)`; }
    turn('cone', E.cone, -p.yaw);

    // Bütün harita: zemin 5 Hz, komutanın oku her kare
    if (fp.in.mapEdge) openBig(!big.open);
    if (big.open && map.base) {
      if (now - big.at > 200 || !big.at) { big.at = now; drawBig(ctx.units); }
      const pose = `translate3d(${Math.round((p.x - big.x0) * big.k * 2) / 2}px,${Math.round((p.z - big.z0) * big.k * 2) / 2}px,0)`;
      if (big.pose !== pose) { big.pose = pose; E.me.style.transform = pose; }
      turn('me', E.meArrow, -p.yaw);
    }
    if (wedges) turn('threat', E.threat, p.yaw);

    // Nişan: hedef var, menzil dışı, kalkan açık, sersem
    const nis = nisanli(), aim = nis ? laneState(nis) : aimState();
    nisanYaz(nis);
    if (c.block) closeTips();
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
    updateUlt(E.ult);
    drawDangers(now);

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
    if (last.tac && !fp.in.tactical) kartKapa();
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
    kartKapa(); openBig(false);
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
    for (const o of [comp.cv, comp.strip, map.dots, E?.mapCv, E?.bigCv]) if (o) o.width = o.height = 0;   // tuval belleğini hemen bırak
    map.base?.close();
    map.base = map.meta = null;
    map.loading = '';
    land.c = null; land.zones = []; land.edges = [];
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
