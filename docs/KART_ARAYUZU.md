# Yapı Kartları Arayüzü: Kod Rehberi

Bu belge, ekranın altındaki **kategori madalyonlarının** (Kışla / Hizmet / Savunma), haritanın üzerinde kutusuz açılan **kart destesinin** ve **kart görsellerinin** (Blender portreleri) bütün kodunu, ne işe yaradığını ve nasıl değiştirileceğini anlatır.

**Tasarım:** arka plan kutusu yok; kartlar haritanın alt kısmı hafifçe kararırken yelpaze gibi açılır. Bina görselleri kart çerçevesinden yukarı taşar (3D etki). Kartlarda açıklama metni yok; yalnız bedel rozeti, ad ve kamplarda sayaç var. Seçim, madalyonun yukarı kalkıp takım renginde parlamasıyla belli olur; aynı madalyona tekrar dokunmak seçimi bırakır (✕ yok). Yazı tipleri: sayılar ve adlar Lilita One, kategori adları Cinzel (kalın, siyah konturlu).

> Not: Aşağıdaki kod blokları belgenin yazıldığı anki dosyaların birebir kopyasıdır. Değişikliği her zaman asıl dosyada yap; satır numaraları sen düzenledikçe kayar.

## 1. Dosyalar

| Dosya | Görevi |
|---|---|
| [client/index.html](../client/index.html) | Boş kap `<div id="palette"></div>` ve oyun yazı tipleri (Google Fonts: Lilita One, Cinzel). |
| [art/world/cards.py](../art/world/cards.py) | Kart portrelerinin Blender render'ı (her yapı ayrı, sıkı kırpılmış, 360px WebP) → `client/assets/cards/`, `manifest.json → cards`. |
| [client/js/main.js](../client/js/main.js) | Kart verileri (ad, bilgi, nadirlik, bedel), madalyon/tepsi/kart HTML'inin üretimi, tıklama davranışı, sunucu durumuna göre güncelleme (yetersiz altın, DOLU). |
| [client/style.css](../client/style.css) | Bütün görünüm: madalyon, kurdele, tepsi, kart çerçeveleri, rozetler, animasyonlar. Dosyanın sonundaki `/* ---- yapı kartları ---- */` bölümü. |
| [client/js/scene.js](../client/js/scene.js) | Oyun sahnesi: seçili kartla haritaya basılınca yerleştirme (`store.tool`), haritaya dokununca tepsiyi kapatma. |
| [client/js/selection.js](../client/js/selection.js) | Birlik seçim paneli; paletin yüksekliğine göre kendini yukarı kaydırır. |

## 2. Nasıl çalışır (akış)

1. Oyuncu odaya girince `buildPalette(team)` çağrılır ve `#palette` içine üç parça kurulur:
   - `.tray`: görünmez sahne (arka planı yok). Her kategori için bir `.hand` (kart destesi) içerir.
   - `.dock`: üç kategori düğmesi (`.cat`).
2. Madalyona dokununca `openTray(id)` çağrılır. `#palette`'e `open`, `#app`'e `tray` sınıfı eklenir; ilgili `.hand` görünür olur.
3. Karta dokununca:
   - kart `poor` ise (altın yetmiyor ya da sınır dolu) sallanır (`deny`) ve seçilmez;
   - değilse `setTool(tier)` çağrılır: `store.tool` ayarlanır, kart `sel`, madalyon `has` olur (yukarı kalkar, takım renginde parlar, seçili yapının resmini gösterir) ve deste kapanır.
   - Seçili yapının madalyonuna (deste kapalıyken) tekrar dokunmak seçimi bırakır.
4. Haritaya basınca `scene.js` `store.tool`'a bakar ve yerleştirmeyi başlatır (`startEdit`).
5. Sunucudan her durum güncellemesinde (`socket.on('state')`) kartların `poor` / `full` sınıfları ve kamp sayaçları (0/2) yenilenir. Hazırlık bitince palet gizlenir, seçim ve tepsi kapanır.

### Yapı kodları (tier)

| Kod | Yapı | Kategori | Bedel |
|---|---|---|---|
| 1 | Ahşap Duvar | Savunma | 1 |
| 2 | Taş Duvar | Savunma | 3 |
| 3 | Okçu Kulesi | Savunma | 6 |
| 4 | Ateş Kulesi | Savunma | 10 |
| 5 | Çifte Kule | Savunma | 15 |
| 6 | Mancınık | Savunma | 21 |
| 11 | Atlı Kışlası | Kışla | 14 |
| 12 | Okçu Kampı | Kışla | 10 |
| 13 | Maden | Hizmet | 6 |
| 14 | Aşçı Kampı | Hizmet | 6 |

Bedeller sunucuda da tanımlıdır ([server/game.js](../server/game.js): `TIERS`, `spent()`, `CAMPS`). Bedeli değiştirirsen **iki tarafı da** değiştir; yoksa kart "yeter" der ama sunucu kabul etmez.

## 3. HTML kabı

```html
<!-- client/index.html -->
<div id="palette"></div>
```

`buildPalette`'in ürettiği yapı (bir kart örneğiyle):

```html
<div id="palette" class="on open">
  <div class="tray">
    <div class="hand on" data-cat="army" style="--n:2">
      <button class="card r-e" data-tier="11" style="--i:0; --mid:-0.5">
        <div class="plate"><div class="bg"></div></div> <!-- 3D kalın çerçeve + iç zemin -->
        <div class="art"></div>              <!-- yapı portresi; çerçevenin üstünden taşar -->
        <div class="name">Atlı Kışlası</div>
        <div class="gem"><b>14</b></div>     <!-- bedel rozeti -->
        <div class="lim">0/2</div>           <!-- kamp sayacı -->
      </button>
      ...
    </div>
    ...
  </div>
  <div class="dock">
    <button class="cat c-army has" data-cat="army">
      <div class="medal"><div class="art"></div><div class="pick"></div><div class="ring"></div></div>
      <div class="label">Kışla</div>
    </button>
    ...
  </div>
</div>
```

### Sınıflar (durumlar)

| Sınıf | Nerede | Anlamı |
|---|---|---|
| `#palette.on` | palet | Hazırlık/bekleme aşaması: palet görünür. |
| `#palette.open` | palet | Deste açık (alt kısım hafifçe kararır: `#palette::before`). |
| `#app.tray` | kök | Deste açıkken yakınlaştırma düğmeleri ve birlik paneli gizlenir. |
| `.cat.act` | madalyon | Destesi açık olan kategori (hafif kalkar, altın çerçeve). |
| `.cat.has` | madalyon | Bu kategoriden bir kart seçili: madalyon 8px kalkar, o yapıyı gösterir, takım renginde nabız gibi parlar. Tekrar dokun = bırak. |
| `.card.sel` | kart | Seçili kart (yukarı kalkar, takım renginde çerçeve). |
| `.card.poor` | kart | Altın yetmiyor ya da sınır dolu: soluk, rozet kırmızı. |
| `.card.full` | kart | Kamp sınırı (2) dolu: kırmızı "MAX" damgası. |
| `.card.deny` | kart | Seçilemeyen karta dokununca sallanma animasyonu. |
| `.card.r-c / r-r / r-e / r-l` | kart | Nadirlik çerçevesi: gri / altın / mor / çok renkli. |

## 4. JavaScript: [client/js/main.js](../client/js/main.js)

### 4.1 Sabitler: yapı türleri ve bedeller

```js
// Bariyer kutuları: dokununca seçilir, haritada basılı tutup sürükleyince o bariyer uzar
const KINDS = ['wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
const PLACE = [0, 1, 3, 6, 10, 15, 21];
const CAMPS = [[11, 'knight', 14], [12, 'archer', 10], [13, 'mine', 6], [14, 'cook', 6]];
const COST = { ...Object.fromEntries(PLACE.map((c, i) => [i, c])), 11: 14, 12: 10, 13: 6, 14: 6 };
const boxes = [];
function costTag(n) {
  const t = document.createElement('span');
  t.className = 'cost';
  t.textContent = n;
  return t;
}
```

- `KINDS`: savunma kodları 1–6'nın sprite adları (manifest'teki `barriers.walls` / `barriers.towers`).
- `PLACE`: savunma bedelleri (indeks = kod).
- `CAMPS`: [kod, tür, bedel].
- `COST`: tek tabloda tüm bedeller (kart rozeti ve "yeter mi" kontrolü bunu kullanır).

### 4.2 Kart verisi, kart görseli, kategoriler, madalyon ve destenin üretimi

```js
// Yapı kartları: altta üç kategori madalyonu (Kışla / Hizmet / Savunma). Dokununca kartlar haritanın üzerinde
// kutusuz bir yelpaze olarak açılır. Karta dokun = seç (deste kapanır, madalyon kalkıp parlar; haritada basılı tutup
// yerleştir). Parlayan madalyona tekrar dokun = seçimi bırak.
const CARD = {
  11: { name: 'Atlı Kışlası', info: '7 sn · 3 yemek', r: 'e' },
  12: { name: 'Okçu Kampı', info: '5 sn · 2 yemek', r: 'r' },
  13: { name: 'Maden', info: '+1 altın / 2.5 sn', r: 'c' },
  14: { name: 'Aşçı Kampı', info: '+1 yemek / 2 sn', r: 'c' },
  1: { name: 'Ahşap Duvar', info: 'Engel · 150 can', r: 'c' },
  2: { name: 'Taş Duvar', info: 'Engel · 420 can', r: 'c' },
  3: { name: 'Okçu Kulesi', info: 'Menzil 4.2', r: 'r' },
  4: { name: 'Ateş Kulesi', info: 'Yakar · menzil 4.5', r: 'r' },
  5: { name: 'Çifte Kule', info: 'Çift atış · menzil 5', r: 'e' },
  6: { name: 'Mancınık', info: 'Alan hasarı · menzil 7.5', r: 'l' },
};
const CATS = [
  { id: 'army', name: 'Kışla', tiers: [11, 12] },
  { id: 'eco', name: 'Hizmet', tiers: [13, 14] },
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
```

#### Bu bölümde neyi değiştirebilirsin

- **Kart adı, nadirlik:** `CARD` tablosu (`info` alanı şu an kartta gösterilmiyor; istersen kart şablonuna `<div class="info">` ekleyip CSS ver). `r` değerleri: `'c'` gri (sıradan), `'r'` altın (nadir), `'e'` mor (destansı), `'l'` çok renkli (efsanevi). Yeni bir nadirlik için CSS'te `.card.r-x` tanımla (bkz. 5.4).
- **Kategoriler:** `CATS` dizisi. Sırası = ekrandaki sırası. Bir kartı başka kategoriye taşımak için kodunu `tiers`'tan alıp diğerine koy. Yeni bir kategori eklemek için bir öğe ekle ve CSS'te `.c-<id> .label` rengini ver.
- **Kart görseli:** `cardKey()` yapıyı portre adına çevirir (`camp_archer_red`, `wall_stone`, `tower_fire_blue`), `cardArt()` `manifest.cards`'tan dosyayı alır; portre yoksa oyundaki sprite'a düşer.
- **Madalyondaki resim:** `buildPalette` içinde `cardArt(cat.tiers[cat.id === 'def' ? 2 : 0], team)`: kategorinin hangi kartının resmi gösterilir (Savunma'da 3. kart = okçu kulesi).
- **Kart seçince deste kapanmasın** istersen: kart tıklamasındaki `if (store.tool) openTray(openCat);` satırını sil.
- **Madalyonla seçimi bırakma:** madalyon tıklamasındaki `hasSelected && !openCat` bloğu.
- **Yelpaze:** her karta `--mid` (merkezden uzaklık) verilir; CSS açıyı ve yayı buradan hesaplar.
- **Kartın iç düzeni** (çerçeve, görsel, ad, rozet): kart `el.innerHTML` şablonu. Yeni bir alan eklersen CSS'te `#palette .card .<alan>` ile konumlandır.

### 4.3 Sunucu güncellemesinde kartların durumu

```js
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
```

- `building`: hazırlık ya da bekleme → palet görünür (`on`).
- Her kart için: altın yetmiyorsa ya da kamp sınırı (2) doluysa `poor`; sınır doluysa `full`; kampta `.lim` sayacı.
- Kamp sınırını değiştireceksen: buradaki `2`'ler ve sunucudaki `CAMP_MAX`.

## 5. Görünüm: [client/style.css](../client/style.css)

Bütün kart arayüzü stili `/* ---- YENİ NESİL OYUN PALETİ ---- */` bölümündedir:

```css
/* ---- YENİ NESİL OYUN PALETİ (Kutusuz Fiziksel Deste) ---- */
#palette {
  position: absolute; left: 0; right: 0;
  bottom: calc(max(12px, env(safe-area-inset-bottom)) + 2px);
  pointer-events: none;
  font-family: 'Lilita One', system-ui, sans-serif;
  transform: translateY(130%); opacity: 0;
  transition: transform .35s cubic-bezier(.25, 1.25, .5, 1), opacity .25s;
  z-index: 20;
}
#palette.on { transform: none; opacity: 1; }
#palette.on .dock, #palette.on.open .tray { pointer-events: auto; }
#app.cine #palette { opacity: 0; }
#palette button { -webkit-tap-highlight-color: transparent; font-family: inherit; }

/* Alt karartma: kutu yerine haritayla bütünleşik yumuşak gölge */
#palette::before {
  content: ''; position: fixed; left: 0; right: 0; bottom: -20px; height: 210px;
  background: radial-gradient(ellipse 90% 70% at 50% 100%, rgba(8, 12, 6, .78) 0%, rgba(8, 12, 6, 0) 100%);
  opacity: 0; transition: opacity .3s; pointer-events: none; z-index: -1;
}
#palette.open::before { opacity: 1; }

/* ---- ALT DOCK: taş/altın armalar ---- */
#palette .dock { display: flex; justify-content: center; align-items: flex-end; gap: 16px; padding: 0 12px; }
#palette .cat {
  position: relative; width: 66px; border: 0; padding: 0; background: none; cursor: pointer;
  transition: transform .2s cubic-bezier(.3, 1.5, .5, 1);
}
#palette .cat:active { transform: scale(.9) translateY(3px); }

#palette .medal {
  position: relative; width: 56px; height: 56px; margin: 0 auto;
  border-radius: 17px; /* tam daire yerine tok squircle/kalkan */
  transform: rotate(0deg);
  background: radial-gradient(circle at 50% 30%, #3d4a2c 0%, #1c2414 75%);
  box-shadow:
    inset 0 2px 2px rgba(255,255,255,.35),
    inset 0 -4px 6px rgba(0,0,0,.7),
    0 0 0 2.5px #d9a84e,
    0 0 0 4px #2c1d0b,
    0 4px 0 #1a1005, /* 3D fiziksel kalınlık */
    0 8px 14px rgba(0,0,0,.6);
  transition: transform .22s cubic-bezier(.3, 1.5, .5, 1), box-shadow .22s;
}
/* madalyondan dışarı taşan 3D yapı görseli */
#palette .medal .art, #palette .medal .pick {
  position: absolute; inset: -12px -6px 5px;
  background: center 80% / contain no-repeat;
  filter: drop-shadow(0 5px 4px rgba(0,0,0,.65));
  transition: transform .25s cubic-bezier(.3, 1.6, .5, 1), opacity .2s;
}
#palette .medal .art.wall, #palette .medal .pick.wall, #palette .card .art.wall {
  background-size: 62%, 96%; background-position: 72% 82%, 30% 72%;
}
#palette .medal .pick { opacity: 0; transform: scale(.5) translateY(10px); }

/* seçili yapı varken madalyon yukarı kalkar ve canlı halkayla parlar (✕ çubuğunun yerine) */
#palette .cat.has { transform: translateY(-8px); }
#palette .cat.has .medal .art { opacity: 0; transform: scale(.7); }
#palette .cat.has .medal .pick { opacity: 1; transform: scale(1.08) translateY(-4px); }
#palette .cat.has .medal {
  box-shadow:
    inset 0 2px 4px #fff,
    0 0 0 3.5px #fff5d6,
    0 0 0 6px var(--me),
    0 6px 0 #1a1005,
    0 0 24px 6px var(--me);
  animation: pulseSelected 1.6s infinite ease-in-out;
}
@keyframes pulseSelected {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.18); }
}

#palette .cat.act { transform: translateY(-5px); }
#palette .cat.act .medal {
  box-shadow:
    inset 0 2px 3px #fff,
    0 0 0 3.5px #ffe699,
    0 0 0 5.5px #8c5d15,
    0 6px 0 #1a1005,
    0 12px 22px rgba(0,0,0,.75);
}

/* kategori adı: kurdele kutusu yerine kalın konturlu oyun yazısı */
#palette .label {
  position: relative; margin: -6px auto 0; padding: 1px 4px;
  font-family: 'Cinzel', serif; font-weight: 900; font-size: 10.5px; letter-spacing: .5px;
  color: #fff8e7; text-align: center;
  text-shadow: 0 2px 0 #1a0f05, -1.5px -1.5px 0 #1a0f05, 1.5px -1.5px 0 #1a0f05, -1.5px 1.5px 0 #1a0f05, 1.5px 1.5px 0 #1a0f05, 0 4px 6px rgba(0,0,0,.8);
}

/* ---- KUTUSUZ YÜZEN KART DESTESİ (.tray artık görünmez bir sahne) ---- */
#palette .tray {
  position: absolute; left: 0; right: 0; bottom: 80px;
  padding: 6px 0 8px;
  background: none; box-shadow: none; border-radius: 0;
  opacity: 0; visibility: hidden; transform: translateY(28px) scale(.92);
  transition: transform .28s cubic-bezier(.25, 1.4, .5, 1), opacity .2s, visibility 0s .28s;
}
#palette.open .tray {
  opacity: 1; visibility: visible; transform: none;
  transition: transform .28s cubic-bezier(.25, 1.4, .5, 1), opacity .2s;
}

/* kart dizilimi: çok kart varsa (Savunma: 6) tek satırda kaydırılabilir, azsa yelpaze */
#palette .hand {
  display: none; justify-content: center; align-items: flex-end;
  gap: 10px; padding: 18px 12px 8px;
}
#palette .hand.on { display: flex; }
/* 6 kart: kaydırma yok, hepsi ekrana sığan sıkı yelpaze */
#palette .hand[data-cat="def"] { gap: 4px; padding-left: 10px; padding-right: 10px; }

/* ---- FİZİKSEL OYUN KARTI (3D taşma) ---- */
#palette .card {
  position: relative; flex: 0 0 78px; width: 78px; height: 98px;
  border: 0; padding: 0; background: none; cursor: pointer;
  /* yelpaze: ortadaki kartlar yüksek, kenardakiler hafif eğik */
  --rot: calc(var(--mid, 0) * 3.2deg);
  --arc: calc(var(--mid, 0) * var(--mid, 0) * 2.5px);
  transform: translateY(var(--arc)) rotate(var(--rot));
  transition: transform .18s cubic-bezier(.3, 1.5, .5, 1), filter .2s;
  animation: cardDeal .32s cubic-bezier(.25, 1.45, .5, 1) backwards;
  animation-delay: calc(var(--i) * 35ms);
}
#palette .hand[data-cat="def"] .card {
  --rot: calc(var(--mid, 0) * 2.4deg);
  --arc: calc(var(--mid, 0) * var(--mid, 0) * 1.6px);
  flex: 0 0 auto; width: min(66px, calc((100% - 20px) / 6)); height: auto; aspect-ratio: 66 / 90;
}
/* dar kartta ad iki satıra kırılır (kesilmez) */
#palette .hand[data-cat="def"] .card .name { font-size: 9.5px; line-height: 1; left: 1px; right: 1px; bottom: 3px; white-space: normal; overflow: visible; }
#palette .hand[data-cat="def"] .card .art { top: -18px; bottom: 23px; left: -2px; right: -2px; }
#palette .hand[data-cat="def"] .card .gem { width: 22px; height: 22px; border-radius: 7px; }
#palette .hand[data-cat="def"] .card .gem b { font-size: 12px; }

@keyframes cardDeal {
  from { transform: translateY(45px) scale(.75); opacity: 0; }
}
#palette .card:active {
  transform: translateY(calc(var(--arc) + 4px)) rotate(var(--rot)) scale(.94);
}

/* kartın arka plakası (3D kalın çerçeve) */
#palette .card .plate {
  position: absolute; inset: 10px 0 0 0; /* üstten 10px boşluk: bina görseli buradan dışarı taşar */
  border-radius: 13px;
  padding: 3px;
  background: var(--rim);
  box-shadow:
    inset 0 2px 1px rgba(255,255,255,.55),
    0 0 0 1.5px #1a1108,
    0 4px 0 var(--edge, #1a1108), /* alttaki fiziksel blok kalınlığı */
    0 8px 14px rgba(0,0,0,.6);
}
#palette .card .plate .bg {
  width: 100%; height: 100%; border-radius: 10px; box-sizing: border-box;
  background: radial-gradient(circle at 50% 35%, var(--glow) 0%, var(--deep) 85%);
  box-shadow: inset 0 4px 10px rgba(0,0,0,.55), inset 0 -16px 18px rgba(0,0,0,.65);
}

/* çerçeveden dışarı taşan 3D bina render'ı */
#palette .card .art {
  position: absolute; inset: -12px 0 17px 0; /* üst kenardan taşar, adın üstünde biter */
  background: center bottom / contain no-repeat;
  filter: drop-shadow(0 7px 5px rgba(0,0,0,.65));
  pointer-events: none;
  transition: transform .2s cubic-bezier(.3, 1.5, .5, 1);
}
#palette .card:hover .art { transform: translateY(-4px) scale(1.05); }

/* kart adı: kartın alt kenarına oturan konturlu oyun etiketi */
#palette .card .name {
  position: absolute; left: -4px; right: -4px; bottom: 4px;
  text-align: center; font-size: 10.5px; line-height: 1.05; letter-spacing: .2px;
  color: #fffdf7;
  text-shadow:
    0 2px 0 #120a04,
    -1.5px -1.5px 0 #120a04, 1.5px -1.5px 0 #120a04,
    -1.5px 1.5px 0 #120a04, 1.5px 1.5px 0 #120a04,
    0 3px 5px rgba(0,0,0,.85);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  pointer-events: none;
}

/* altın damlası tarzı bedel rozeti (sol üst köşe) */
#palette .card .gem {
  position: absolute; left: -5px; top: 2px; width: 25px; height: 25px;
  border-radius: 8px; transform: rotate(-6deg);
  background: linear-gradient(180deg, #ffe98a 0%, #f5a623 55%, #b86b09 100%);
  box-shadow:
    inset 0 2px 1px rgba(255,255,255,.8),
    0 0 0 2px #261503,
    0 3px 0 #261503,
    0 5px 8px rgba(0,0,0,.55);
}
#palette .card .gem b {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  transform: rotate(6deg); /* sayı düz kalır */
  font-size: 13px; font-weight: 900; color: #fff;
  text-shadow: 0 2px 0 #4a2800, -1px -1px 0 #4a2800, 1px -1px 0 #4a2800, -1px 1px 0 #4a2800, 1px 1px 0 #4a2800;
}

/* kamp adet sayacı (0/2) */
#palette .card .lim {
  position: absolute; right: 5px; top: 14px;
  font-size: 9.5px; color: rgba(255,245,220,.92);
  text-shadow: 0 1.5px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000;
}

/* nadirlik malzemeleri: taş, altın, kristal, prizma */
#palette .card.r-c { --rim: linear-gradient(180deg, #d8d3c5, #7e786a); --edge: #38342c; --glow: #58723e; --deep: #1e2915; }
#palette .card.r-r { --rim: linear-gradient(180deg, #ffea9f, #c8871e); --edge: #573605; --glow: #b57c26; --deep: #362006; }
#palette .card.r-e { --rim: linear-gradient(180deg, #f3c4ff, #8d3bc4); --edge: #3a1159; --glow: #8c4ec2; --deep: #240d38; }
#palette .card.r-l { --rim: linear-gradient(145deg, #b8fff6, #37c9c0 32%, #ffcf4b 66%, #9b4dff); --edge: #243b4a; --glow: #3896a3; --deep: #0e2830; }

/* durumlar: seçili, yetersiz altın, dolu */
#palette .card.sel {
  transform: translateY(-10px) scale(1.06) rotate(0deg) !important;
  z-index: 3;
}
#palette .card.sel .plate {
  box-shadow:
    0 0 0 3px #fff,
    0 0 0 6px var(--me),
    0 8px 0 #1a1005,
    0 0 25px 6px var(--me);
}

#palette .card.poor .plate, #palette .card.poor .art, #palette .card.poor .name {
  filter: grayscale(.9) brightness(.65);
}
#palette .card.poor .gem {
  background: linear-gradient(180deg, #ff9e8a 0%, #d93824 55%, #7d1407 100%);
}
#palette .card.poor .gem b { color: #ffe5e0; }

#palette .card.full::after {
  content: 'MAX'; /* kısa, sert oyun damgası */
  position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%) rotate(-10deg);
  font-size: 15px; letter-spacing: 1px; color: #ff5a47;
  text-shadow: 0 3px 0 #1f0400, -2px -2px 0 #1f0400, 2px -2px 0 #1f0400, -2px 2px 0 #1f0400, 2px 2px 0 #1f0400;
}

#palette .card.deny { animation: deny .3s; }
@keyframes deny {
  20%, 60% { transform: translateY(var(--arc)) translateX(-6px) rotate(-4deg); }
  40%, 80% { transform: translateY(var(--arc)) translateX(6px) rotate(4deg); }
}

#app.tray #zoomCtl, #app.tray #selbar { opacity: 0; pointer-events: none; }
```

### 5.1 Konum ve boyutlar

| Ne | Kural | Değer |
|---|---|---|
| Paletin alttan uzaklığı | `#palette { bottom }` | güvenli alan + 2px |
| Madalyonlar arası boşluk | `#palette .dock { gap }` | 16px |
| Madalyon boyu / köşe | `#palette .medal { width; height; border-radius }` | 56px, 17px (kalkan/squircle) |
| Destenin alttan yüksekliği | `#palette .tray { bottom }` | 80px (madalyonların üstü) |
| Az kartlı deste (Kışla, Hizmet) | `#palette .card { flex; width; height }` | 78 × 98px |
| 6 kartlı deste (Savunma) | `#palette .hand[data-cat="def"] .card { width }` | `min(66px, (100% - 20px) / 6)`: kaydırmasız, ekrana sığar |
| Yelpaze açısı / yayı | `.card { --rot; --arc }` | Kışla/Hizmet 3.2°/2.5px, Savunma 2.4°/1.6px (`--mid` ile çarpılır) |
| Görselin taşması | `.card .art { inset }` ve `.plate { inset: 12px 0 0 0 }` | görsel çerçevenin 22px üstüne kadar uzanır (Savunma'da 28px) |

### 5.2 Madalyon ve kategori adı

- `.medal`: koyu yeşil kalkan; altın halka, alt kenarda 6px koyu "kalınlık" (`0 6px 0 #1a1005`), içte üst parlama ve alt gölge.
- `.medal .art` / `.pick`: yapı resmi negatif `inset` ile madalyonun dışına taşar.
- `.cat.has`: kalkma + takım rengi parıltı + `pulseSelected` nabzı. `.cat.act`: destesi açık kategori.
- `.label`: kurdele kutusu yok; Cinzel 900, siyah konturlu yazı (`text-shadow` ile 4 yönlü kontur).

### 5.3 Deste (kutusuz)

- `.tray`: arka planı, çerçevesi yok; yalnız açılış/kapanış hareketi (aşağıdan yaylanarak gelir).
- `#palette::before`: deste açıkken haritanın alt kısmını karartan yumuşak gölge (`radial-gradient`). Koyuluğu `rgba(8, 12, 6, .78)`.
- `.hand`: kartları alta hizalı, ortalı dizer. Savunma'da aralık 4px.

### 5.4 Kart ve nadirlik malzemeleri

Her nadirlik dört değişkenle tanımlanır:

```css
#palette .card.r-c { --rim: <çerçeve gradyanı>; --edge: <alt kalınlık rengi>; --glow: <iç zemin ortası>; --deep: <iç zemin kenarı>; }
```

- `.plate`: kalın çerçeve (`--rim`), altında 6px fiziksel kalınlık (`--edge`), içte `.bg` ışıklı zemin (`--glow` → `--deep`).
- Yeni nadirlik örneği (kırmızı "kahraman"):

```css
#palette .card.r-h { --rim: linear-gradient(180deg, #ffc4b8, #c4321f); --edge: #4a0c04; --glow: #b8452e; --deep: #3a0c06; }
```

Sonra `CARD`'da ilgili yapıya `r: 'h'` ver.

### 5.5 Rozet, ad, sayaç, damga

- `.gem`: sol üstte, hafif eğik altın rozet (25px; Savunma'da 22px). Yetersiz altında kırmızı.
- `.name`: Lilita One, siyah konturlu. Savunma'nın dar kartlarında 9.5px ve gerekirse iki satıra kırılır (kesilmez).
- `.lim`: sağ üstte kamp sayacı. `.full::after`: "MAX" damgası (`content` ile değiştirilebilir).

### 5.6 Animasyonlar

| Ad | Ne zaman | Değiştirmek için |
|---|---|---|
| `cardDeal` | deste açılınca kartlar sırayla dağıtılır | gecikme `calc(var(--i) * 35ms)` |
| `deny` | alınamayan karta dokununca sallanma | süre `.3s`, 6px / 4° |
| `.card.sel` | seçilince kalkma ve parıltı | `translateY(-10px) scale(1.06)` |
| `.card:active` | dokununca içeri göçme | `+4px`, `scale(.94)` |
| `pulseSelected` | seçili madalyonun nabzı | `1.6s`, parlaklık 1.18 |

### 5.7 Renk ve yazı tipi

- Takım rengi `--me` (`#app` üzerinde). Seçili kart ve madalyon parıltısı bunu kullanır.
- Yazı tipleri `index.html`'deki Google Fonts bağlantısından gelir. **Mobil uygulamada (Capacitor) çevrimdışı çalışması için** fontları `client/assets/fonts` altına indirip `@font-face` ile tanımlaman gerekir; bağlantı yoksa sistem fontuna düşer.

### 5.8 Kart görselleri (Blender)

- Kod: [art/world/cards.py](../art/world/cards.py). Her yapı ayrı sahnede (kamplar zemin diski olmadan: yapı kartta büyük ve temiz görünür), oyunla aynı güneş ve ton eşlemesiyle (Khronos PBR Neutral) çizilir. Üstüne arkadan sıcak kontur ışığı eklenir, ortam ışığı yarıya kısılır (biçim belirginleşir) ve pozlama +0.25 yapılır. Zemin gölgesi yoktur, görsel kenarlarına sıkı kırpılır.
- Boyut: en uzun kenar `CARD_FIT = 360` px; WebP (18 görsel: 4 kamp ve 4 kule × 2 takım, 2 duvar; toplam ~390 KB).
- Duvar kartları 3 hücrelik düz duvar parçasıdır (tek dikme kartta zayıf görünür).
- Yeniden üretmek:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P art/build_assets.py -- cards
```

  Tek tek: `-- cards --only=tower_fire,camp_mine`; hızlı deneme: `--fast`.
- Kendi çizimini kullanmak istersen dosyayı `client/assets/cards/` altına aynı adla koy (ör. `tower_archer_red.webp`) ya da `cardArt()`'ta yolu değiştir.

### 5.9 Ekran ölçeği

Oyun tuvali 720×1280 tasarlanmıştır ve `main.js`'te `Phaser.Scale.ENVELOP` ile ekranı her zaman tam kaplar. Uzun telefonlarda üst/alt siyah bant olmaz, taşan kenar kırpılır. Eski davranış (bantlı, hiç kırpmasız) için `FIT`.

## 6. Oyun sahnesiyle bağlantı: [client/js/scene.js](../client/js/scene.js)

```js
    this.input.on('pointerdown', (p) => {
      p.moved = 0;
      this.panVel = null; // parmak değince kayma durur
      store.closeTray?.(); // haritaya dokununca kart tepsisi kapanır
      if (this.mode === 'cine') return this.cineSkip?.(); // açılış sahnesi: dokununca atla
      // Kutudan bir bariyer seçiliyse: basılan yerden hemen çizmeye başla
      if (store.tool) this.clearSel();
      if (store.tool && this.canEdit() && !this.input.pointer2.isDown) {
        if (this.startEdit(p, store.tool)) return;
      }
```

- `store.closeTray?.()`: haritaya her dokunuşta tepsi kapanır.
- `store.tool` doluysa (bir kart seçiliyse) basılan yerde yerleştirme başlar (`startEdit`). Savunmada sürükleyerek sıra/dikdörtgen, kamplarda 2x2 alan.
- Kart seçiliyken birlik seçimi temizlenir (`clearSel`).

## 7. Birlik paneliyle ilişki: [client/js/selection.js](../client/js/selection.js)

```js
    const pal = document.getElementById('palette');
    const palOn = pal && pal.classList.contains('on');
    const sig = `${n}|${palOn}|${Object.entries(counts).map(([k, v]) => k + v).join(',')}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.el.classList.toggle('on', n > 0);
    this.el.style.bottom = palOn ? `${pal.offsetHeight + 22}px` : '';
```

Birlik seçim paneli, palet görünürken paletin yüksekliği kadar yukarıda durur. Madalyonların boyunu çok değiştirirsen panel kendini buna göre ayarlar; ek bir şey gerekmez.

## 8. Sık yapılacak değişiklikler (hızlı tarif)

| İstek | Yapılacak |
|---|---|
| Kart adını/bilgisini değiştir | `main.js → CARD` |
| Kartı başka kategoriye taşı | `main.js → CATS[].tiers` |
| Kategori ekle/çıkar/yeniden adlandır | `main.js → CATS`, kurdele rengi `style.css → .c-<id> .label` |
| Madalyonu büyüt/küçült | `style.css → #palette .medal` (width/height), `.tray { bottom }` değerini de artır |
| Kartları büyüt | `style.css → #palette .card { width; height }`; Savunma için `.hand[data-cat="def"] .card { width }` |
| Çerçeve renkleri | `style.css → .card.r-c / r-r / r-e / r-l` değişkenleri |
| Bedel değiştir | `main.js → PLACE / CAMPS / COST` **ve** `server/game.js` |
| Kamp sınırı | `main.js` durum güncellemesindeki `2`'ler **ve** `server/game.js → CAMP_MAX` |
| Seçince deste açık kalsın | `main.js` kart tıklamasında `openTray(openCat)` satırını kaldır |
| Yelpazeyi düzleştir | `style.css → .card { --rot: 0deg; --arc: 0px }` |
| Alt karartmayı kaldır | `style.css → #palette::before` |
| Madalyonda kategori adı yerine simge | `buildPalette` içinde `.label` metnini/HTML'ini değiştir |
| Destenin arkasına panel koy | `style.css → #palette .tray { background; box-shadow; border-radius }` |
| Kart resimlerini değiştir | `art/world/cards.py` (ışık, boyut) → `-- cards` ile yeniden render; ya da `client/assets/cards/` altındaki dosyayı kendi çiziminle değiştir |

## 9. Değişikliği denemek

- Yalnız istemci dosyası (HTML/CSS/JS) değiştiyse sunucuyu yeniden başlatmaya gerek yok: sayfayı yenile (F5).
- Sunucu dosyası (`server/`) değiştiyse terminalde Ctrl-C, sonra `npm start`.
