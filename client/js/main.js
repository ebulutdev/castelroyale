// Ekranda yazı ve simge yok: yalnızca oyun sahnesi, ince bir süre çubuğu ve ekran bölünme çizgisi.
import { SERVER_URL } from './config.js';
import { GameScene } from './scene.js';
import { store } from './store.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const TEAM_CSS = { red: '#e04a3a', blue: '#3d82e6' };

store.manifest = await fetch('assets/manifest.json').then((r) => r.json());

window.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#2d3d1a',
  // ENVELOP: tuval ekranı her zaman tam kaplar (uzun telefonlarda üst/alt siyah bant olmaz, taşan kenar kırpılır)
  scale: { mode: Phaser.Scale.ENVELOP, autoCenter: Phaser.Scale.CENTER_BOTH, width: 720, height: 1280 },
  render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
  input: { activePointers: 3 },
  scene: [GameScene],
});

// Bariyer kutuları: dokununca seçilir, haritada basılı tutup sürükleyince o bariyer uzar
const KINDS = ['wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
const PLACE = [0, 1, 3, 6, 10, 15, 21];
const CAMPS = [[11, 'knight', 14], [12, 'archer', 10], [13, 'mine', 6], [14, 'cook', 6], [15, 'scout', 8]];
const COST = { ...Object.fromEntries(PLACE.map((c, i) => [i, c])), 11: 14, 12: 10, 13: 6, 14: 6, 15: 8 };
const boxes = [];
function costTag(n) {
  const t = document.createElement('span');
  t.className = 'cost';
  t.textContent = n;
  return t;
}

// Kaynak tabelası: altın, yemek, ordu. Değer değişince sayı zıplar, artış altın kıvılcımıyla belli olur.
const hud = {};
function setupHud() {
  const I = store.manifest.icons;
  for (const [id, icon] of [['rGold', I.coin], ['rFood', I.food], ['rArmy', I.helmet]]) {
    const el = $(id);
    el.querySelector('i').style.backgroundImage = `url(${icon})`;
    hud[id] = { el, b: el.querySelector('b'), v: null };
  }
}
function setRes(id, v, text, low = false) {
  const h = hud[id];
  if (!h) return;
  if (h.v !== null && v !== h.v) {
    h.el.classList.remove('up', 'down');
    void h.el.offsetWidth;
    h.el.classList.add(v > h.v ? 'up' : 'down');
  }
  h.v = v;
  h.b.textContent = text;
  h.el.classList.toggle('low', low);
}
// Yapı kartları: altta üç kategori madalyonu (Kışla / Hizmet / Savunma). Dokununca kartlar haritanın üzerinde
// kutusuz bir yelpaze olarak açılır. Karta dokun = seç (deste kapanır, madalyon kalkıp parlar; haritada basılı tutup
// yerleştir). Parlayan madalyona tekrar dokun = seçimi bırak.
const CARD = {
  11: { name: 'Atlı Kışlası', info: '7 sn · 3 yemek', r: 'e' },
  12: { name: 'Okçu Kampı', info: '5 sn · 2 yemek', r: 'r' },
  13: { name: 'Maden', info: '+1 altın / 2.5 sn', r: 'c' },
  14: { name: 'Aşçı Kampı', info: '+1 yemek / 2 sn', r: 'c' },
  15: { name: 'Gözcü', info: 'Bulutları açar', r: 'r' },
  1: { name: 'Ahşap Duvar', info: 'Engel · 150 can', r: 'c' },
  2: { name: 'Taş Duvar', info: 'Engel · 420 can', r: 'c' },
  3: { name: 'Okçu Kulesi', info: 'Menzil 4.2', r: 'r' },
  4: { name: 'Ateş Kulesi', info: 'Yakar · menzil 4.5', r: 'r' },
  5: { name: 'Çifte Kule', info: 'Çift atış · menzil 5', r: 'e' },
  6: { name: 'Mancınık', info: 'Alan hasarı · menzil 7.5', r: 'l' },
};
const CATS = [
  { id: 'army', name: 'Kışla', tiers: [11, 12] },
  { id: 'eco', name: 'Hizmet', tiers: [13, 14, 15] },
  { id: 'def', name: 'Savunma', tiers: [1, 2, 3, 4, 5, 6] },
];
let openCat = null;
// Kart görseli: art/world/cards.py'nin stüdyo portresi (manifest.cards); yoksa oyundaki sprite'a düşer.
function cardKey(tier, team) {
  if (tier >= 11) return `camp_${CAMPS.find((c) => c[0] === tier)[1]}_${team}`;
  if (tier <= 2) return `wall_${KINDS[tier - 1]}`;
  return `tower_${KINDS[tier - 1]}_${team}`;
}
function cardArt(tier, team) {
  const M = store.manifest;
  const card = M.cards?.[cardKey(tier, team)];
  if (card) return { bg: `url(${card.file})`, wall: false };
  const B = M.barriers;
  if (tier >= 11) return { bg: `url(${M.sprites[M.camps[CAMPS.find((c) => c[0] === tier)[1]][team]].file})`, wall: false };
  const kind = KINDS[tier - 1];
  if (tier <= 2) return { bg: `url(${M.sprites[B.walls[kind].post].file}), url(${M.sprites[B.walls[kind].arms.px].file})`, wall: true };
  return { bg: `url(${M.sprites[B.towers[kind][team]].file})`, wall: false };
}
function setTool(t) {
  store.tool = t;
  for (const b of boxes) b.classList.toggle('sel', +b.dataset.tier === t);
  const pal = $('palette');
  for (const c of pal.querySelectorAll('.cat')) {
    const has = CATS.find((k) => k.id === c.dataset.cat).tiers.includes(t);
    c.classList.toggle('has', has);
    c.querySelector('.pick').style.backgroundImage = has ? cardArt(t, store.myTeam).bg : '';
    c.querySelector('.pick').classList.toggle('wall', has && t <= 2);
  }
}
function openTray(id) {
  openCat = openCat === id ? null : id;
  const pal = $('palette');
  pal.classList.toggle('open', !!openCat);
  app.classList.toggle('tray', !!openCat);
  for (const c of pal.querySelectorAll('.cat')) c.classList.toggle('act', c.dataset.cat === openCat);
  for (const t of pal.querySelectorAll('.tray .hand')) t.classList.toggle('on', t.dataset.cat === openCat);
}
store.closeTray = () => openCat && openTray(openCat);
function buildPalette(team) {
  const pal = $('palette');
  pal.innerHTML = '';
  boxes.length = 0;
  const stop = (el) => el.addEventListener('pointerdown', (ev) => ev.stopPropagation());

  const tray = document.createElement('div');
  tray.className = 'tray';
  stop(tray);

  const dock = document.createElement('div');
  dock.className = 'dock';

  for (const cat of CATS) {
    const hand = document.createElement('div');
    hand.className = 'hand';
    hand.dataset.cat = cat.id;
    const total = cat.tiers.length;
    hand.style.setProperty('--n', total);

    cat.tiers.forEach((tier, i) => {
      const c = CARD[tier];
      const art = cardArt(tier, team);
      const el = document.createElement('button');
      el.className = `card r-${c.r}`;
      el.dataset.tier = tier;
      // yelpaze açısı için merkezden uzaklık (--mid)
      const mid = i - (total - 1) / 2;
      el.style.setProperty('--i', i);
      el.style.setProperty('--mid', mid);
      // açıklama metni yok; yapı görseli kart çerçevesinden dışarı taşar
      el.innerHTML = `
        <div class="plate"><div class="bg"></div></div>
        <div class="art${art.wall ? ' wall' : ''}"></div>
        <div class="name">${c.name}</div>
        <div class="gem"><b>${COST[tier]}</b></div>
        <div class="lim"></div>`;
      el.querySelector('.art').style.backgroundImage = art.bg;

      el.addEventListener('click', () => {
        if (el.classList.contains('poor')) {
          el.classList.remove('deny');
          void el.offsetWidth;
          el.classList.add('deny');
          return;
        }
        setTool(store.tool === tier ? 0 : tier);
        if (store.tool) openTray(openCat);
      });
      boxes.push(el);
      hand.appendChild(el);
    });
    tray.appendChild(hand);

    const b = document.createElement('button');
    b.className = 'cat c-' + cat.id;
    b.dataset.cat = cat.id;
    const art = cardArt(cat.tiers[cat.id === 'def' ? 2 : 0], team);
    b.innerHTML = `<div class="medal"><div class="art"></div><div class="pick"></div><div class="ring"></div></div><div class="label">${cat.name}</div>`;
    b.querySelector('.art').style.backgroundImage = art.bg;
    b.addEventListener('click', () => {
      // bu kategoriden bir yapı seçiliyken (tepsi kapalı) madalyona dokunmak seçimi bırakır: ✕ gerekmez
      const hasSelected = cat.tiers.includes(store.tool);
      if (hasSelected && !openCat) {
        setTool(0);
        return;
      }
      openTray(cat.id);
    });
    stop(b);
    dock.appendChild(b);
  }
  pal.append(tray, dock);
}

const socket = io(SERVER_URL);
const urlRoom = new URLSearchParams(location.search).get('room');

store.tap = () => socket.emit('action', { type: 'tap' });
store.send = (a) => socket.emit('action', a);

// Ekran ortasında kısa duyuru
function banner(text, color, small) {
  const b = $('banner');
  b.classList.toggle('small', !!small);
  b.textContent = text;
  b.style.setProperty('--c', color);
  b.classList.remove('on');
  void b.offsetWidth;
  b.classList.add('on');
}
store.banner = banner;
store.setDivider = (on) => $('split').classList.toggle('on', on);

// Otomatik eşleşme: ?room= varsa o odaya, yoksa bekleyen bir rakibe
socket.on('connect', () => {
  const code = store.roomCode || urlRoom;
  if (code) socket.emit('room:join', { code }, (res) => (res?.ok ? enterRoom(res) : socket.emit('quick', {}, enterRoom)));
  else socket.emit('quick', {}, enterRoom);
});

function enterRoom(res) {
  if (!res?.ok) return;
  store.myTeam = res.team;
  store.config = res.config;
  store.roomCode = res.code;
  history.replaceState(null, '', `?room=${res.code}`);
  app.style.setProperty('--me', TEAM_CSS[res.team]);
  buildPalette(res.team);
  setupHud();
}

let lastPhase = null;
socket.on('state', (s) => {
  store.state = s;
  store.seq++;
  store.shots.push(...s.shots);

  // Süre çubuğu yalnız süreli aşamada (sunucu phaseDur=0 gönderirse süresiz: çubuk gizli)
  const timed = (s.phase === 'prep' || s.phase === 'battle') && s.phaseDur > 0;
  $('timer').className = timed ? s.phase : '';
  $('timerFill').style.transform = `scaleX(${timed ? s.timeLeft / s.phaseDur : 0})`;

  const building = s.phase === 'prep' || s.phase === 'waiting';
  $('palette').classList.toggle('on', building);
  // Kaynak tabelası
  const me = store.myTeam;
  const gold = s.points?.[me] ?? 0;
  const food = s.food?.[me] ?? 0;
  const army = building || s.phase === 'split' ? s.base[me].length : s.units.filter((u) => u[1] === (me === 'red' ? 0 : 1)).length;
  setRes('rGold', gold, String(gold));
  setRes('rFood', food, String(food), building && food === 0);
  setRes('rArmy', army, `${army}/20`);
  $('hud').classList.toggle('battle', !building);
  if (!building && store.tool) setTool(0);
  if (!building) store.closeTray();
  const pts = s.points?.[store.myTeam] ?? 0;
  const mine = s.build?.[store.myTeam] || [];
  for (const b of boxes) {
    const t = +b.dataset.tier;
    const have = t >= 11 ? mine.filter((e) => e[2] === t).length : 0;
    const full = t >= 11 && have >= 2;
    b.classList.toggle('poor', pts < COST[t] || full);
    b.classList.toggle('full', full);
    if (t >= 11) b.querySelector('.lim').textContent = `${have}/2`;
  }



  if (s.phase !== lastPhase) {
    if (s.phase === 'split' && s.attacker) {
      const mine = s.attacker === store.myTeam;
      banner(mine ? 'SALDIRIYA GEÇTİN!' : 'RAKİP SALDIRIYOR!', TEAM_CSS[s.attacker]);
    } else if (s.phase === 'prep' && (lastPhase === 'waiting' || lastPhase === null) && s.round === 1) banner('SAVAŞ BAŞLIYOR', '#f3d48a');
    lastPhase = s.phase;
    app.classList.remove('glow');
    const w = s.phase === 'result' ? s.roundWinner : s.phase === 'over' ? s.matchWinner : null;
    if (w && w !== 'draw') {
      app.style.setProperty('--glow', TEAM_CSS[w]);
      void app.offsetWidth;
      app.classList.add('glow');
    }
  }
});
