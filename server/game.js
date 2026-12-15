// Sunucu tarafı oyun mantığı (otoriter): kırmızı ve mavi kule karşılaşması.
// Akış: hazırlık (süresiz: kuleler asker üretir, oyuncu bariyer dizer; bir oyuncu askerlerini nehrin ötesine gönderince biter)
// → ekran bölünür → arenada savaş (süresiz: bir kule yıkılınca ya da bir ordu yok olunca biter) → tur sonucu.
// İstenirse PREP_TIME / BATTLE_TIME ortam değişkenleriyle süre konabilir.
// 3 tur; 2 tur alan kazanır.

const FOG = require('./fog');
const SIGHT = [[0, 0], [-1.8, -1.8], [-2.1, -0.5], [-0.5, -2.1]]; // askerin görüş noktaları (bakış çerçevesinde)

const CONFIG = {
  tickMs: 100,
  prepTime: Number(process.env.PREP_TIME) || Infinity, // süresiz: oyuncu istediği an saldırır
  splitTime: 1.2, // saldırı duyurusu: ordular arenaya geçmeden kısa bekleme
  battleTime: Number(process.env.BATTLE_TIME) || Infinity,
  minAttackArmy: 1, // saldırı emri için en az bu kadar asker
  resultTime: 4,
  overTime: 10,
  rounds: 3,
  winsNeeded: 2,
  prodInterval: 3, // her kule 3 sn'de bir asker üretir
  tapBoost: 0.35, // kuleye her dokunuş üretimi hızlandırır
  maxArmy: 20,
  // Ekonomi: altın = yapı puanı (madenciler getirir), yemek = asker üretimi (aşçılar pişirir)
  startFood: Number(process.env.START_FOOD) || 40,
  maxFood: 99,
  mineEvery: 2.5, // her maden 2.5 sn'de +1 altın
  cookEvery: 2.0, // her aşçı kampı 2 sn'de +1 yemek
  scoutSpeed: 2.35, // dikkatli keşif koşusu (hücre/sn)
  scoutLook: 6.5, // bulut sınırında gözetleme süresi (sn) — sonunda parça açılır
  scoutPause: 0.65, // parça açıldıktan sonra yeni sınıra koşmadan önce kısa soluklanma
  scoutRest: 2.0, // tüm harita bittiğinde kampa dönüş molası
  towerHp: 1500,
  towerRange: 4.6,
  towerDmg: 22,
  towerCd: 1.0,
  aggro: 2.0,
  reach: 0.55,
  towerReach: 2.3,
  wallReach: 0.85,
  // Bariyer yapımı
  startPoints: Number(process.env.START_GOLD) || 300,
  roundPoints: 100,
  maxPoints: 999,
  buildMin: 2.6, // ana kuleye en yakın mesafe
  buildMax: 8, // ana kuleden en fazla (her eksende)
  seasonDur: Number(process.env.SEASON_DUR) || 60, // her 60 saniyede bir tam mevsim geçişi (İlkbahar→Yaz→Sonbahar→Kış)
};

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// Bariyer kademeleri: 1 ahşap çit, 2 taş duvar, 3 okçu kulesi, 4 ateşli okçu, 5 iki katlı okçu, 6 mancınık
const TIERS = [
  null,
  { name: 'wood', cost: 1, hp: 150 },
  { name: 'stone', cost: 2, hp: 420 },
  { name: 'archer', cost: 3, hp: 380, range: 4.2, dmg: 14, cd: 1.0 },
  { name: 'fire', cost: 4, hp: 460, range: 4.5, dmg: 10, cd: 1.1, burn: 6, burnTime: 3 },
  { name: 'double', cost: 5, hp: 620, range: 5.0, dmg: 13, cd: 0.9, shots: 2 },
  { name: 'catapult', cost: 6, hp: 720, range: 7.5, minRange: 1.5, dmg: 45, cd: 3.2, splash: 1.3, flight: 0.9 },
];
const MAX_TIER = TIERS.length - 1;

// Kamplar: 2x2 hücre, (x,y) sol-üst hücre. Her türden en fazla 2.
const CAMPS = {
  11: { kind: 'knight', cost: 14, hp: 700, every: 7, food: 3, unit: 'knight' },
  12: { kind: 'archer', cost: 10, hp: 550, every: 5, food: 2, unit: 'archer' },
  13: { kind: 'mine', cost: 6, hp: 500 },
  14: { kind: 'cook', cost: 6, hp: 500 },
  15: { kind: 'scout', cost: 8, hp: 450 },
};
const CAMP_MAX = 2;
const isCamp = (code) => code >= 11;
const campCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
// Birlik türleri (index istemciyle ortak): 0 kılıçlı asker, 1 atlı şövalye, 2 okçu
const UNIT_KIND = { soldier: 0, knight: 1, archer: 2 };
function makeUnit(kind) {
  const r = Math.random();
  if (kind === 'knight') return { kind: 1, hp: Math.round(240 + r * 40), dmg: 24 + r * 6, speed: 2.2 + r * 0.25, range: 0 };
  if (kind === 'archer') return { kind: 2, hp: Math.round(70 + r * 15), dmg: 10 + r * 2, speed: 1.35 + r * 0.15, range: 3.2 };
  return { kind: 0, hp: Math.round(100 + r * 40), dmg: 13 + r * 6, speed: 1.45 + r * 0.3, range: 0 };
}
// Özel güçler (sunucu yetkili). Her birlik türünün kendine has, bekleme süreli gücü vardır:
//   0 asker  – Kılıç Fırtınası: etrafında döner, çevresindeki tüm düşmanlara ağır hasar + itme
//   1 şövalye – Hücum: at şaha kalkar, hedefe dörtnala dalar; çarpışmada büyük hasar, sersemletme, savurma
//   2 okçu   – Ok Yağmuru: en kalabalık düşman kümesine gökten ok yağdırır
const SKILLS = {
  0: { name: 'whirl', cd: 9, first: [2.5, 5.5], lock: 0.65, delay: 0.3, r: 1.35, mult: 1.8, push: 0.3 },
  1: { name: 'charge', cd: 10, first: [1, 3], lock: 0.5, min: 1.5, max: 5.5, speed: 2.6, mult: 2.5, stun: 1.6, push: 0.55, time: 2.4 },
  2: { name: 'volley', cd: 11, first: [3, 6], lock: 0.8, delay: 1.25, r: 1.4, mult: 2.4, cluster: 2 },
};
const spent = (tier) => TIERS.slice(1, tier + 1).reduce((s, t) => s + t.cost, 0);

const TEAMS = ['red', 'blue'];
const other = (t) => (t === 'red' ? 'blue' : 'red');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const key = (x, y) => `${x},${y}`;

// Üs haritası (yerel koordinat): kule (7,7). Askerler kapı önünde üst üste yığılmak yerine
// kule avlusunda ve ön gözetleme kulesinin iki kanadında nizami, ferah garnizon safları halinde dizilir.
const BASE_DOOR = { x: 7, y: 8.1 };
const GARRISON_UV = [
  // Ön avlu onur kıtası (v = 17.4 — 6 asker, aralarında ferah boşluk)
  [-0.6, 17.4], [0.6, 17.4], [-1.8, 17.4], [1.8, 17.4], [-3.0, 17.4], [3.0, 17.4],
  // Sol ve sağ kanat 1. saf (v = 18.8 — ön ahşap kuleyi iki yandan simetrik sarar)
  [-2.2, 18.8], [2.2, 18.8], [-3.4, 18.8], [3.4, 18.8], [-4.6, 18.8], [4.6, 18.8],
  // Sol ve sağ kanat 2. saf (v = 20.2)
  [-2.2, 20.2], [2.2, 20.2], [-3.4, 20.2], [3.4, 20.2], [-4.6, 20.2], [4.6, 20.2],
  // Ön muhafız yedek safı (v = 21.7)
  [-0.6, 21.7], [0.6, 21.7], [-1.8, 21.7], [1.8, 21.7], [-3.0, 21.7], [3.0, 21.7],
];
const slotPos = (i) => {
  const [u, v] = GARRISON_UV[i % GARRISON_UV.length];
  const extra = Math.floor(i / GARRISON_UV.length) * 1.4;
  const vv = v + extra;
  return clampField((vv + u) / 2, (vv - u) / 2);
};
// Ağaç, koru, kayalık, dağ, kuyu, korkuluk, rün taşı ve köprü giriş basamakları (inşa edilemez; etrafı serbest!)
const BLOCKED_CELLS = new Set(
  '-11,6 -11,7 -10,5 -10,6 -9,4 -9,10 -9,12 -9,13 -8,3 -8,9 -8,10 -8,11 -8,12 -8,13 -8,14 -7,2 -7,8 -7,9 -7,10 -7,11 -7,12 -7,13 -7,14 -7,15 -6,9 -6,10 -6,11 -6,12 -6,13 -6,14 -6,15 -6,16 -5,8 -5,9 -5,10 -5,11 -5,12 -5,13 -5,14 -5,15 -4,9 -3,14 -2,14 -2,20 -1,19 -1,20 -1,21 0,19 0,20 0,21 0,22 1,19 1,20 1,21 1,22 1,23 2,-7 2,-6 2,19 2,20 2,21 2,22 2,23 3,-8 3,10 3,19 3,20 3,21 3,22 3,23 4,19 4,20 4,21 4,22 4,23 4,24 5,-10 5,19 5,20 5,21 6,-11 6,19 6,20 6,21 6,24 7,-12 7,-11 7,19 7,20 7,21 8,-13 8,-12 8,-11 8,-5 8,21 9,-13 9,-12 9,-11 9,-7 9,-6 9,-5 9,-4 9,20 9,28 10,-12 10,-8 10,-7 10,-6 10,-5 11,-8 11,-7 11,-6 11,-5 11,4 11,29 12,-9 12,-8 12,27 13,-9 13,-8 13,-7 13,-6 13,-5 13,27 13,28 14,-8 14,-7 14,-6 14,-5 14,-3 14,-2 14,26 14,27 15,-7 15,-6 15,-5 15,24 15,25 15,26 16,-6 16,22 16,23 16,24 16,25 17,22 17,23 17,24 18,21 18,22 18,23 19,-3 19,-2 19,-1 19,4 19,5 19,6 19,7 19,19 19,20 19,21 19,22 20,-2 20,-1 20,3 20,4 20,5 20,6 20,7 20,8 20,19 20,20 20,21 21,-1 21,1 21,2 21,3 21,4 21,5 21,6 21,7 21,18 21,19 21,20 22,0 22,1 22,2 22,3 22,4 22,5 22,6 22,7 22,16 22,17 22,18 22,19 23,1 23,2 23,3 23,6 23,7 23,16 23,17 23,18 24,7 24,8 24,15 24,16 24,17 25,16 26,15'.split(' ')
);
const DEFAULT_BUILD = {
  '4,4': 1, '4,5': 1, '4,6': 1, '5,4': 1, '6,4': 1,
  '8,4': 2, '9,4': 2, '10,4': 2,
  '4,9': 2, '4,10': 2, '4,11': 2,
  '9,10': 1, '10,10': 3, '10,9': 1,
};

// Ekran hizalı genişletilmiş üs haritası: nehir kıyısından güney dağlarına, sol-sağ ormanların etrafına kadar
const FIELD_U0 = -22;
const FIELD_U1 = 22;
const FIELD_V0 = -5;
const FIELD_V1 = 41;
const inField = (x, y) => {
  const u = x - y;
  const v = x + y;
  return u >= FIELD_U0 && u <= FIELD_U1 && v >= FIELD_V0 && v <= FIELD_V1;
};
function canBuildAt(x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (!inField(x, y)) return false;
  if (Math.hypot(x - 7, y - 7) < CONFIG.buildMin) return false;
  return !BLOCKED_CELLS.has(key(x, y));
}
const clampField = (x, y) => {
  const u = Math.max(FIELD_U0 + 0.5, Math.min(FIELD_U1 - 0.5, x - y));
  const v = Math.max(FIELD_V0 + 0.5, Math.min(FIELD_V1 - 0.5, x + y));
  return { x: (v + u) / 2, y: (v - u) / 2 };
};
// Birlik dizilişi: ekranda düzgün, birbirini örtmeyen ferah saflar.
const SPACING = { 0: 0.78, 1: 1.08, 2: 0.78 };
const unitSpacing = (units) => Math.max(0.78, ...units.map((u) => SPACING[u.kind] || 0.78));
function formation(n, i, sp = 0.78) {
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt(n * 2))));
  const rows = Math.ceil(n / cols);
  const r = Math.floor(i / cols);
  const inRow = r === rows - 1 ? n - r * cols : cols;      // son saf ortalanır
  const c = (i % cols) - (inRow - 1) / 2;
  const d = r - (rows - 1) / 2;
  const h = sp / Math.SQRT2;          // ekranda yan yana aralık = sp
  const v = sp * 0.8 / Math.SQRT2;    // saflar arası biraz daha sık
  return { x: c * h + d * v, y: -c * h + d * v };
}

// Arena (kırmızının bakış açısıyla): iki üs haritasının kopyası; mavi üstte (7,7), kırmızı altta (29,29).
// Nehir x+y=36 (tam ortada); sağda ve solda birer köprü.
const ARENA = {
  red: { x: 29, y: 29 },
  blue: { x: 7, y: 7 },
  bridges: [
    { x: 23, y: 13 },
    { x: 13, y: 23 },
  ],
  river: 36,
  riverHalf: 1.25,
};
// Üs yerel hücresi → arena hücresi (mavi üs 180° döner: iki istemci de kendini altta görür)
const toArena = (team, x, y) => (team === 'red' ? { x: x + 22, y: y + 22 } : { x: 14 - x, y: 14 - y });

// ---------------------------------------------------------------- arena ızgarası (1 m hücre, genişletilmiş kale sınırları dahil)
const G0 = -18;
const G1 = 54;
const GN = G1 - G0 + 1;
const gi = (x, y) => (x - G0) * GN + (y - G0);
const inGrid = (x, y) => x >= G0 && x <= G1 && y >= G0 && y <= G1;

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Sabit engeller: harita dışı köşeler, nehir (köprüler hariç), iki ana kule ve ağaç/dağ/kaya kümeleri
const STATIC_BLOCK = new Uint8Array(GN * GN);
for (let x = G0; x <= G1; x++) {
  for (let y = G0; y <= G1; y++) {
    let b = 0;
    const u = x - y;
    const v = x + y;
    if (u < FIELD_U0 || u > FIELD_U1 || v < 28 - FIELD_V1 || v > 44 + FIELD_V1) {
      b = 1;
    } else if (Math.abs(v - ARENA.river) <= 1) {
      b = 1;
      for (const br of ARENA.bridges) {
        if (segDist(x, y, br.x - 1.2, br.y - 1.2, br.x + 1.2, br.y + 1.2) <= 0.8) b = 0;
      }
    }
    for (const t of TEAMS) {
      if (Math.abs(x - ARENA[t].x) <= 1 && Math.abs(y - ARENA[t].y) <= 1) b = 1;
    }
    STATIC_BLOCK[gi(x, y)] = b;
  }
}
// Ağaç/dağ/kaya hücrelerini arenanın iki yarısında da engel olarak işaretle (köprü çıkışları v=-5 hariç)
for (const k of BLOCKED_CELLS) {
  const [bx, by] = k.split(',').map(Number);
  if (bx + by <= -5) continue;
  for (const team of TEAMS) {
    const a = toArena(team, bx, by);
    if (inGrid(a.x, a.y)) STATIC_BLOCK[gi(a.x, a.y)] = 1;
  }
}
const NB = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];
const side = (p) => {
  const s = p.x + p.y - ARENA.river;
  return s < -1.5 ? -1 : s > 1.5 ? 1 : 0;
};

function newTeam() {
  return { base: [], prodTimer: 1.5, hp: CONFIG.towerHp, towerCd: 0, hits: 0, food: CONFIG.startFood, campT: new Map() };
}

// Kamp hücreleri dahil dolu hücreler: 'x,y' -> yapının anahtarı
function occupancy(B) {
  const occ = new Map();
  for (const [k, code] of B) {
    if (!isCamp(code)) occ.set(k, k);
    else {
      const [x, y] = k.split(',').map(Number);
      for (const [cx, cy] of campCells(x, y)) occ.set(key(cx, cy), k);
    }
  }
  return occ;
}

class Room {
  constructor(code, io) {
    this.code = code;
    this.io = io;
    this.players = { red: null, blue: null };
    this.nextId = 1;
    this.toWaiting();
    this.timer = setInterval(() => this.tick(), CONFIG.tickMs);
  }

  toWaiting() {
    this.phase = 'waiting';
    this.timeLeft = 0;
    this.phaseDur = 1;
    this.round = 0;
    this.wins = { red: 0, blue: 0 };
    this.teams = { red: newTeam(), blue: newTeam() };
    this.resetFog();
    this.resetBuilds();
    this.units = [];
    this.barriers = [];
    this.pending = [];
    this.shots = [];
    this.roundWinner = null;
    this.matchWinner = null;
    this.climateTime = Number(process.env.START_SEASON_TIME) || 0;
    const initCl = this._initialClimateFor(this.climateTime);
    this.snow = initCl.snow;
    this.wetness = initCl.wetness;
    this._weather = initCl.weather;
    this._windX = initCl.windX;
    this._windY = 1.0;
    this.maybeStart();
  }

  /** START_SEASON_TIME ile başlatıldığında (veya testte) mevsimin gerçekçi başlangıç kar/ıslaklık değerini verir. */
  _initialClimateFor(total) {
    const dur = Math.max(4, CONFIG.seasonDur);
    if (!total || total <= 0) return { snow: 0, wetness: 0, weather: 'clear', windX: -0.18 };
    const idx = Math.floor(total / dur) % 4;
    const prog = (total % dur) / dur;
    if (idx === 2) {
      const snow = prog >= 0.85 ? ((prog - 0.85) / 0.15) * 0.18 : 0;
      const weather = prog < 0.42 ? 'leaves' : (prog < 0.76 ? 'rain' : 'storm');
      const wetness = prog < 0.42 ? 0.18 : (prog < 0.76 ? 0.85 : 1.0);
      return { snow, wetness, weather, windX: prog < 0.42 ? -0.46 : (prog < 0.76 ? -0.62 : -0.98) };
    }
    if (idx === 3) {
      if (prog < 0.34) {
        const u = prog / 0.34;
        return { snow: 0.18 + (u * u * (3 - 2 * u)) * 0.46, wetness: 0.22, weather: 'snow', windX: -0.45 };
      }
      if (prog < 0.78) {
        const u = (prog - 0.34) / 0.44;
        return { snow: 0.64 + u * 0.36, wetness: 0.12, weather: 'blizzard', windX: -1.35 };
      }
      return { snow: 1.0, wetness: 0.08, weather: 'snow', windX: -0.52 };
    }
    if (idx === 0 && total >= dur * 4) {
      // Kıştan sonraki ilkbahar başlangıcı: kar yumuşakça eriyor
      const snow = Math.max(0, 1.0 - prog / 0.28);
      const wetness = snow > 0.01 ? Math.max(0.08, 0.34 * Math.min(1, snow * 1.8)) : (prog < 0.54 ? 0.08 : 0.78);
      return { snow, wetness, weather: prog < 0.54 ? 'clear' : 'rain', windX: prog < 0.54 ? -0.18 : -0.38 };
    }
    return { snow: 0, wetness: 0, weather: idx === 1 && prog >= 0.52 ? 'pollen' : 'clear', windX: idx === 1 ? 0.24 : -0.18 };
  }

  /** Sunucu yetkili 4 mevsim + hava durumu + 4 aşamalı kırağı/kar/erime simülasyonu (iki oyuncu da birebir senkron). */
  updateClimate(dt) {
    if (!this.players.red && !this.players.blue) return;
    const dur = Math.max(4, CONFIG.seasonDur);
    this.climateTime += dt;
    const total = this.climateTime;
    const idx = Math.floor(total / dur) % 4;
    const prog = (total % dur) / dur;

    let weather = 'clear';
    let targetSnow = 0;
    let targetWet = 0;
    let windX = -0.22;
    let windY = 1.0;

    if (idx === 0) {
      // İlkbahar: başlangıçta kış karı ıslak erime (wet thaw) ile yumuşakça çözülür, ikinci yarıda taze bahar sağanağı
      weather = prog < 0.54 ? 'clear' : 'rain';
      targetSnow = 0;
      const thawWet = this.snow > 0.015 ? 0.34 * Math.min(1, this.snow * 1.8) : 0;
      targetWet = Math.max(weather === 'rain' ? 0.78 : 0.08, thawWet);
      windX = weather === 'rain' ? -0.38 : -0.18;
    } else if (idx === 1) {
      // Yaz: sıcak güneşli çayırlar → altın polen / ateşböceği esintisi
      weather = prog < 0.52 ? 'clear' : 'pollen';
      targetSnow = 0;
      targetWet = 0;
      windX = 0.24;
    } else if (idx === 2) {
      // Sonbahar: dökülen kızıl yapraklar → yağmur → sağanak fırtına → kış öncesi ilk kırağı
      if (prog < 0.42) {
        weather = 'leaves';
        targetWet = 0.18;
        windX = -0.46;
      } else if (prog < 0.76) {
        weather = 'rain';
        targetWet = 0.85;
        windX = -0.62;
      } else {
        weather = 'storm';
        targetWet = prog >= 0.85 ? 0.58 : 1.0;
        windX = -0.98;
      }
      // Sonbaharın son %15'inde yumuşak erken kırağı başlar (kışa ani beyaz sıçrama olmaz!)
      targetSnow = prog >= 0.85 ? ((prog - 0.85) / 0.15) * 0.18 : 0;
    } else {
      // Kış: 4 aşamalı organik karlanma: kırağı → lapa lapa kar → şiddetli tipi → derin kış örtüsü
      if (prog < 0.34) {
        weather = 'snow';
        const u = prog / 0.34;
        targetSnow = 0.18 + (u * u * (3 - 2 * u)) * 0.46;
        targetWet = 0.22 * (1 - u * 0.5);
        windX = -0.45;
      } else if (prog < 0.78) {
        weather = 'blizzard';
        const u = (prog - 0.34) / 0.44;
        targetSnow = 0.64 + u * 0.36;
        targetWet = 0.10;
        windX = -1.35;
      } else {
        weather = 'snow';
        targetSnow = 1.0;
        targetWet = 0.06;
        windX = -0.52;
      }
    }

    // Kar birikimi ve bahar erimesi + yağmur ıslanma/kuruma hızı (mevsim süresine oranlı)
    const snowRate = targetSnow > this.snow ? (1.15 / Math.max(8, dur * 0.52)) : (1.0 / Math.max(5, dur * 0.28));
    if (this.snow < targetSnow) this.snow = Math.min(targetSnow, this.snow + snowRate * dt);
    else this.snow = Math.max(targetSnow, this.snow - snowRate * dt);

    const wetRate = targetWet > this.wetness ? (1.0 / Math.max(3, dur * 0.14)) : (1.0 / Math.max(3, dur * 0.22));
    if (this.wetness < targetWet) this.wetness = Math.min(targetWet, this.wetness + wetRate * dt);
    else this.wetness = Math.max(targetWet, this.wetness - wetRate * dt);

    this._weather = weather;
    this._windX = windX;
    this._windY = windY;
  }

  climateState() {
    const dur = Math.max(4, CONFIG.seasonDur);
    const total = this.climateTime || 0;
    const idx = Math.floor(total / dur) % 4;
    const nextIdx = (idx + 1) % 4;
    const inS = total % dur;
    const prog = inS / dur;
    const rem = dur - inS;
    const win = Math.min(5.0, dur * 0.25);
    const rawB = rem < win ? (1 - rem / win) : 0;
    const blend = rawB * rawB * (3 - 2 * rawB);
    const snow = this.snow || 0;
    // Deterministik bahar erimesi (thaw) ve erken kırağı (frost) sinyalleri (sekme dönüşünde/ortadan girişte %100 tutarlı!)
    const thaw = (idx === 0 && snow > 0.005) ? Math.min(1, 0.28 + (1 - Math.min(1, snow)) * 0.72) : 0;
    const frost = idx === 2
      ? Math.min(1, Math.max(0, (prog - 0.78) / 0.22))
      : (idx === 3 ? Math.min(1, 0.55 + prog * 0.45) : (idx === 0 ? Math.min(1, snow * 1.4) : 0));
    return {
      year: 800 + Math.floor(total / (dur * 4)),
      season: SEASONS[idx],
      nextSeason: SEASONS[nextIdx],
      seasonIdx: idx,
      prog: Math.round(prog * 1000) / 1000,
      blend: Math.round(blend * 1000) / 1000,
      timeLeft: Math.max(0, Math.ceil(rem)),
      dur,
      weather: this._weather || 'clear',
      snow: Math.round(snow * 1000) / 1000,
      thaw: Math.round(thaw * 1000) / 1000,
      frost: Math.round(frost * 1000) / 1000,
      wetness: Math.round((this.wetness || 0) * 1000) / 1000,
      windX: Math.round((this._windX ?? -0.2) * 100) / 100,
      windY: Math.round((this._windY ?? 1.0) * 100) / 100,
    };
  }

  // Savaş sisi: her takımın rakip yarıda açtığı bulut parçaları (maç boyu kalır)
  resetFog() {
    this.fog = { red: new Set(), blue: new Set() };
    this.scouts = { red: [], blue: [] };
  }

  revealPatch(team, i) {
    if (i < 0 || this.fog[team].has(i)) return;
    this.fog[team].add(i);
  }

  /** İzciye bulunduğu yerden bir sonraki bulut sınırını ata; kalmadıysa kampa döndür. */
  chainScout(team, sc) {
    const others = this.scouts[team].filter((o) => o !== sc && o.patch >= 0);
    const busy = new Set(others.map((o) => o.patch));
    const avoidPts = others.map((o) => o.path[o.path.length - 1]).filter(Boolean);
    const plan = FOG.nextScoutPlan({ x: sc.x, y: sc.y }, this.fog[team], busy, avoidPts);
    if (plan) {
      sc.patch = plan.patch;
      sc.path = plan.path;
      sc.lookAt = plan.lookAt;
      sc.seg = 0;
      sc.state = sc.path.length <= 1 ? 'look' : 'go';
      sc.t = sc.state === 'look' ? CONFIG.scoutLook : 0;
      return;
    }
    // Açılacak yeni parça kalmadı -> güvenli yoldan kendi kampına dön
    const [cx, cy] = sc.camp.split(',').map(Number);
    sc.patch = -1;
    sc.path = FOG.homePath({ x: sc.x, y: sc.y }, { x: cx + 1.5, y: cy + 1.5 }, this.fog[team]);
    sc.seg = 0;
    sc.state = 'home';
  }

  /** Gözcü seferleri: sınıra yürü (go) → sisi gözetle ve aç (look) → diğer sınıra geç (pause -> go) */
  updateScouts(team, dt) {
    const list = this.scouts[team];
    for (let i = list.length - 1; i >= 0; i--) {
      const sc = list[i];

      // Hedef parça bu sırada başka şekilde açıldıysa vakit kaybetmeden sıradaki sınıra yönel
      if (sc.patch >= 0 && this.fog[team].has(sc.patch) && sc.state !== 'pause') {
        this.chainScout(team, sc);
      }

      if (sc.state === 'look') {
        // Ortak gözetleme: aynı parçaya bakan izcilerin kadranları eşit dolar, ikisi birlikte %55 daha hızlı açar
        const partners = list.filter((o) => o !== sc && o.state === 'look' && o.patch === sc.patch);
        for (const p of partners) sc.t = Math.min(sc.t, p.t);
        sc.t -= dt * (1 + partners.length * 0.55);
        if (sc.t <= 0) {
          this.revealPatch(team, sc.patch);
          for (const p of partners) {
            p.state = 'pause';
            p.t = CONFIG.scoutPause;
          }
          sc.state = 'pause';
          sc.t = CONFIG.scoutPause;
        }
        continue;
      }

      if (sc.state === 'pause') {
        sc.t -= dt;
        if (sc.t <= 0) this.chainScout(team, sc);
        continue;
      }

      // 'go' (yeni sınıra gidiş) veya 'home' (tüm harita bitince kampa dönüş) — her ikisi de ileri yönlü
      let step = CONFIG.scoutSpeed * dt;
      while (step > 0) {
        const goal = sc.path[sc.seg + 1];
        if (!goal) {
          if (sc.state === 'go') {
            sc.state = 'look';
            sc.t = CONFIG.scoutLook;
          } else {
            list.splice(i, 1);
            this.teams[team].campT.set(sc.camp, CONFIG.scoutRest);
          }
          break;
        }
        const dx = goal.x - sc.x;
        const dy = goal.y - sc.y;
        const d = Math.hypot(dx, dy);
        if (d <= step) {
          sc.x = goal.x;
          sc.y = goal.y;
          step -= d;
          sc.seg++;
        } else {
          sc.x += (dx / d) * step;
          sc.y += (dy / d) * step;
          step = 0;
        }
      }
    }
  }

  /** Bu kamptan yeni izci: en yakın sınır planıyla çıkar (kampı başına tek izci). */
  sendScout(team, k) {
    if (this.scouts[team].some((sc) => sc.camp === k)) return true;
    const others = this.scouts[team].filter((sc) => sc.patch >= 0);
    const busy = new Set(others.map((sc) => sc.patch));
    const avoidPts = others.map((sc) => sc.path[sc.path.length - 1]).filter(Boolean);
    const [x, y] = k.split(',').map(Number);
    const from = { x: x + 1.5, y: y + 1.5 };
    const plan = FOG.nextScoutPlan(from, this.fog[team], busy, avoidPts);
    if (!plan) return false;
    const immediate = plan.path.length <= 1;
    this.scouts[team].push({
      id: this.nextId++, camp: k, patch: plan.patch, path: plan.path,
      lookAt: plan.lookAt, seg: 0, x: from.x, y: from.y,
      state: immediate ? 'look' : 'go', t: immediate ? CONFIG.scoutLook : 0,
    });
    return true;
  }

  resetBuilds() {
    this.build = {};
    this.points = {};
    for (const t of TEAMS) {
      this.build[t] = new Map(Object.entries(DEFAULT_BUILD));
      this.points[t] = CONFIG.startPoints;
    }
  }

  maybeStart() {
    if (this.phase === 'waiting' && this.players.red && this.players.blue) this.startPrep(true);
  }

  setPhase(phase, dur) {
    this.phase = phase;
    this.timeLeft = dur;
    this.phaseDur = dur;
  }

  startPrep(fresh) {
    if (fresh) {
      this.round = 0;
      this.wins = { red: 0, blue: 0 };
      this.matchWinner = null;
      this.resetBuilds();
      this.resetFog();
    } else {
      for (const t of TEAMS) this.points[t] = Math.min(CONFIG.maxPoints, this.points[t] + CONFIG.roundPoints);
    }
    this.round += 1;
    this.roundWinner = null;
    this.attacker = null;
    this.units = [];
    this.barriers = [];
    this.pending = [];
    this.teams = { red: newTeam(), blue: newTeam() };
    this.scouts = { red: [], blue: [] };
    this.setPhase('prep', CONFIG.prepTime);
  }

  startBattle() {
    this.scouts = { red: [], blue: [] }; // savaşta izciler kampa çekilir
    // Bariyerler arenaya kopyalanır
    this.barriers = [];
    this.barrierAt = new Map();
    for (const team of TEAMS) {
      for (const [k, tier] of this.build[team]) {
        const [lx, ly] = k.split(',').map(Number);
        if (isCamp(tier)) {
          const c = toArena(team, lx + 0.5, ly + 0.5);
          const hp = CAMPS[tier].hp;
          const b = { id: this.nextId++, team, x: c.x, y: c.y, tier, hp, max: hp, cd: 0, cells: [] };
          for (const [cx, cy] of campCells(lx, ly)) {
            const p = toArena(team, cx, cy);
            b.cells.push(gi(p.x, p.y));
            this.barrierAt.set(gi(p.x, p.y), b);
          }
          this.barriers.push(b);
          continue;
        }
        const p = toArena(team, lx, ly);
        const b = { id: this.nextId++, team, x: p.x, y: p.y, tier, hp: TIERS[tier].hp, max: TIERS[tier].hp, cd: Math.random(), cells: [gi(p.x, p.y)] };
        this.barriers.push(b);
        this.barrierAt.set(gi(p.x, p.y), b);
      }
    }
    this.fields = {};
    this.holdFields = new Map();
    this.fieldsDirty = true;
    // Askerler kendi kulelerinin önünden köprülere doğru dizilir
    this.units = [];
    for (const team of TEAMS) {
      const T = this.teams[team];
      const home = ARENA[team];
      T.base.forEach((s, i) => {
        const br = ARENA.bridges[i % 2];
        const p = toArena(team, s.x, s.y);
        this.units.push({
          id: s.id,
          team,
          kind: s.kind,
          range: s.range,
          x: p.x,
          y: p.y,
          hp: s.hp,
          maxHp: s.hp,
          dmg: s.dmg,
          speed: s.speed,
          cd: Math.random() * 0.5,
          atk: false,
          burn: 0,
          fx: br.x,
          fy: br.y,
          delay: Math.random() * 0.6,
          hold: null,
          stun: 0,
          act: 0,
          charge: null,
          sk: SKILLS[s.kind].first[0] + Math.random() * (SKILLS[s.kind].first[1] - SKILLS[s.kind].first[0]),
        });
      });
      T.base = [];
      T.hp = CONFIG.towerHp;
    }
    this.setPhase('battle', CONFIG.battleTime);
  }

  endRound(winner) {
    this.roundWinner = winner; // 'red' | 'blue' | 'draw'
    if (winner !== 'draw') this.wins[winner] += 1;
    this.setPhase('result', CONFIG.resultTime);
  }

  afterResult() {
    const { red, blue } = this.wins;
    if (red >= CONFIG.winsNeeded || blue >= CONFIG.winsNeeded || this.round >= CONFIG.rounds) {
      this.matchWinner = red > blue ? 'red' : blue > red ? 'blue' : 'draw';
      this.setPhase('over', CONFIG.overTime);
    } else {
      this.startPrep(false);
    }
  }

  addPlayer(socketId) {
    const team = TEAMS.find((t) => !this.players[t]);
    if (!team) return null;
    this.players[team] = socketId;
    this.maybeStart();
    return team;
  }

  removePlayer(team) {
    this.players[team] = null;
    this.toWaiting();
  }

  isEmpty() {
    return !this.players.red && !this.players.blue;
  }

  isOpen() {
    return !!(this.players.red || this.players.blue) && !(this.players.red && this.players.blue);
  }

  stop() {
    clearInterval(this.timer);
  }

  // ---------------------------------------------------------------- oyuncu eylemleri
  handleAction(team, a) {
    if (!a || !TEAMS.includes(team)) return;
    const editable = this.phase === 'prep' || this.phase === 'waiting';
    const B = this.build[team];
    switch (a.type) {
      case 'tap':
        if (this.phase === 'prep') this.teams[team].prodTimer -= CONFIG.tapBoost;
        break;
      case 'attack':
        // Saldırı emri: hazırlık biter, iki ordu da arenaya geçer (savunan taraf kendi yarısında karşılar)
        if (this.phase !== 'prep' || this.teams[team].base.length < CONFIG.minAttackArmy) return;
        this.attacker = team;
        this.setPhase('split', CONFIG.splitTime);
        break;
      case 'build': {
        // Seçilen bariyer türünden sıra sıra: hücreler istemcinin çizdiği çizgi/dikdörtgen
        if (!editable || !Array.isArray(a.cells)) return;
        const tier = Math.max(1, Math.min(MAX_TIER, Math.floor(Number(a.tier) || 1)));
        const cost = spent(tier);
        const occ = occupancy(B);
        for (const c of a.cells.slice(0, 64)) {
          const x = Number(c?.[0]);
          const y = Number(c?.[1]);
          if (this.points[team] < cost) break;
          if (!canBuildAt(x, y) || occ.has(key(x, y))) continue;
          occ.set(key(x, y), key(x, y));
          B.set(key(x, y), tier);
          this.points[team] -= cost;
        }
        break;
      }
      case 'camp': {
        if (!editable) return;
        const code = Number(a.code);
        const C = CAMPS[code];
        const x = Number(a.x);
        const y = Number(a.y);
        if (!C || this.points[team] < C.cost) return;
        if ([...B.values()].filter((v) => v === code).length >= CAMP_MAX) return;
        const occ = occupancy(B);
        if (!campCells(x, y).every(([cx, cy]) => canBuildAt(cx, cy) && !occ.has(key(cx, cy)))) return;
        B.set(key(x, y), code);
        this.points[team] -= C.cost;
        break;
      }
      case 'move': {
        // Seçilen birlikler hedefe gidip bekler (hazırlıkta üste, savaşta arenada)
        if (!Array.isArray(a.ids) || !Number.isFinite(+a.x) || !Number.isFinite(+a.y)) return;
        const ids = new Set(a.ids.slice(0, 40).map(Number));
        if (this.phase === 'prep' || this.phase === 'waiting' || this.phase === 'split') {
          const sel = this.teams[team].base.filter((u) => ids.has(u.id));
          const t = clampField(+a.x, +a.y);
          const sp = unitSpacing(sel);
          sel.sort((p, q) => q.kind - p.kind || p.id - q.id);   // atlılar önde, sonra piyade
          sel.forEach((u, i) => {
            const o = formation(sel.length, i, sp);
            const p = clampField(t.x + o.x, t.y + o.y);
            u.tx = p.x;
            u.ty = p.y;
          });
        } else if (this.phase === 'battle') {
          const sel = this.units.filter((u) => u.team === team && ids.has(u.id));
          let tx = Math.round(Math.max(G0, Math.min(G1, +a.x)));
          let ty = Math.round(Math.max(G0, Math.min(G1, +a.y)));
          const open = this.nearestOpen(tx, ty);
          if (!open) return;
          const attack = Math.hypot(+a.x - ARENA[other(team)].x, +a.y - ARENA[other(team)].y) < 3;
          const sp = unitSpacing(sel);
          sel.sort((p, q) => q.kind - p.kind || p.id - q.id);
          sel.forEach((u, i) => {
            if (attack) return (u.hold = null);
            const o = formation(sel.length, i, sp);
            u.hold = { cx: open.x, cy: open.y, x: open.x + o.x, y: open.y + o.y };
          });
        }
        break;
      }
      case 'upgrade': {
        if (!editable) return;
        const k = key(Number(a.x), Number(a.y));
        const tier = B.get(k);
        if (!tier || tier >= MAX_TIER) return;
        const cost = TIERS[tier + 1].cost;
        if (this.points[team] < cost) return;
        this.points[team] -= cost;
        B.set(k, tier + 1);
        break;
      }
      case 'remove': {
        if (!editable) return;
        const k = occupancy(B).get(key(Number(a.x), Number(a.y)));
        const tier = k && B.get(k);
        if (!tier) return;
        B.delete(k);
        const refund = isCamp(tier) ? CAMPS[tier].cost : spent(tier);
        this.points[team] = Math.min(CONFIG.maxPoints, this.points[team] + refund);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- hazırlık
  spawn(T, kind, from, src) {
    const n = T.base.filter((u) => u.src === src).length;
    let slot;
    if (src === 'tower') slot = slotPos(n);
    else {
      // kampın önünde (kameraya bakan +x+y yüzü) sıra sıra: 4'lü sıralar
      // kampın önünde ekranla hizalı saflar: piyade 4'lü, atlı 3'lü; ilk saf kampa en yakın, yenileri arkaya değil öne dizilir
      const [cx, cy] = src.split(',').map(Number);
      const per = kind === 'knight' ? 3 : 4;
      const sp = kind === 'knight' ? 1.05 : 0.76;
      const row = Math.floor(n / per);
      const col = (n % per) - (per - 1) / 2;
      const h = sp / Math.SQRT2;
      const v = sp * 0.88 / Math.SQRT2;
      slot = clampField(cx + 1.85 + col * h + row * v, cy + 1.85 - col * h + row * v);
    }
    T.base.push({ id: this.nextId++, x: from.x, y: from.y, tx: slot.x, ty: slot.y, src, ...makeUnit(kind) });
  }

  updatePrep(dt) {
    for (const team of TEAMS) {
      const T = this.teams[team];
      // Kule: yemek varsa kılıçlı asker
      T.prodTimer -= dt;
      if (T.prodTimer <= 0) {
        if (T.base.length < CONFIG.maxArmy && T.food >= 1) {
          T.food -= 1;
          this.spawn(T, 'soldier', BASE_DOOR, 'tower');
          T.prodTimer += CONFIG.prodInterval;
        } else T.prodTimer = 0;
      }
      // Kamplar
      for (const [k, code] of this.build[team]) {
        const C = CAMPS[code];
        if (!C) continue;
        const t = (T.campT.get(k) ?? (C.every || 1) * 0.6) - dt;
        const [x, y] = k.split(',').map(Number);
        if (t > 0) {
          T.campT.set(k, t);
          continue;
        }
        if (C.kind === 'scout') {
          // sefer sürerken sayaç durur; dönüşte scoutRest kadar bekler
          if (this.scouts[team].some((sc) => sc.camp === k)) T.campT.set(k, 0.5);
          else T.campT.set(k, this.sendScout(team, k) ? 0.5 : 2);
        } else if (C.kind === 'mine') {
          this.points[team] = Math.min(CONFIG.maxPoints, this.points[team] + 1);
          T.campT.set(k, t + CONFIG.mineEvery);
        } else if (C.kind === 'cook') {
          T.food = Math.min(CONFIG.maxFood, T.food + 1);
          T.campT.set(k, t + CONFIG.cookEvery);
        } else if (T.base.length < CONFIG.maxArmy && T.food >= C.food) {
          T.food -= C.food;
          this.spawn(T, C.unit, { x: x + 1.3, y: y + 1.3 }, k);
          T.campT.set(k, t + C.every);
        } else T.campT.set(k, 0);
      }
      this.updateScouts(team, dt);
      for (const s of T.base) {
        const d = Math.hypot(s.tx - s.x, s.ty - s.y);
        if (d > 0.01) {
          const step = Math.min(1.3 * dt, d);
          s.x += ((s.tx - s.x) / d) * step;
          s.y += ((s.ty - s.y) / d) * step;
        }
      }
    }
  }

  // ---------------------------------------------------------------- yol bulma (akış alanı)
  // Her takım için rakip kuleye uzaklık haritası. Rakip bariyerler "kırma maliyeti" ile geçilebilir,
  // kendi bariyerlerinden (kapı gibi) pahalı da olsa geçilir. Bariyer yıkılınca yeniden hesaplanır.
  cellCost(team, idx) {
    if (STATIC_BLOCK[idx]) return Infinity;
    const b = this.barrierAt.get(idx);
    if (!b) return 1;
    return b.team === team ? 30 : 1 + b.hp / 25;
  }

  nearestOpen(x, y) {
    for (let r = 0; r < 6; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (inGrid(x + dx, y + dy) && !STATIC_BLOCK[gi(x + dx, y + dy)]) return { x: x + dx, y: y + dy };
        }
      }
    }
    return null;
  }

  holdField(team, h) {
    const k = `${team}|${h.cx},${h.cy}`;
    let D = this.holdFields.get(k);
    if (!D) {
      D = this.computeField(team, h);
      this.holdFields.set(k, D);
    }
    return D;
  }

  computeField(team, goal = null) {
    const target = ARENA[other(team)];
    const D = new Float64Array(GN * GN).fill(Infinity);
    const open = [];
    if (goal) {
      D[gi(goal.cx, goal.cy)] = 0;
      open.push([0, goal.cx, goal.cy]);
    }
    for (let dx = -2; dx <= 2 && !goal; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const x = target.x + dx;
        const y = target.y + dy;
        if (STATIC_BLOCK[gi(x, y)] || Math.hypot(dx, dy) > CONFIG.towerReach) continue;
        D[gi(x, y)] = 0;
        open.push([0, x, y]);
      }
    }
    // Basit ikili yığın
    const heap = open;
    const push = (n) => {
      heap.push(n);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    heap.sort((a, b) => a[0] - b[0]);
    while (heap.length) {
      const [d, x, y] = pop();
      if (d > D[gi(x, y)]) continue;
      for (const [dx, dy, w] of NB) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inGrid(nx, ny)) continue;
        if (dx && dy && (this.blocksCorner(nx, y) || this.blocksCorner(x, ny))) continue;
        // yürüyüş yönü tersine (hücreden hedefe): girilen hücre x,y'dir, maliyet ondan değil komşudan alınır
        const c = this.cellCost(team, gi(nx, ny));
        if (c === Infinity) continue;
        const nd = d + w * c;
        if (nd < D[gi(nx, ny)]) {
          D[gi(nx, ny)] = nd;
          push([nd, nx, ny]);
        }
      }
    }
    return D;
  }

  blocksCorner(x, y) {
    if (!inGrid(x, y)) return true;
    const i = gi(x, y);
    return STATIC_BLOCK[i] === 1 || this.barrierAt.has(i);
  }

  // Birimin bir sonraki adımı: komşu hücrelerden hedefe en yakın olanı
  nextStep(u, D = this.fields[u.team]) {
    const cx = Math.round(u.x);
    const cy = Math.round(u.y);
    if (!inGrid(cx, cy)) return { x: 18, y: 18 };
    let best = null;
    let bd = D[gi(cx, cy)];
    for (const [dx, dy] of NB) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inGrid(nx, ny)) continue;
      if (dx && dy && (this.blocksCorner(nx, cy) || this.blocksCorner(cx, ny))) continue;
      const d = D[gi(nx, ny)];
      if (d < bd) {
        bd = d;
        best = { x: nx, y: ny };
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- savaş
  updateBattle(dt) {
    if (this.fieldsDirty) {
      for (const t of TEAMS) this.fields[t] = this.computeField(t);
      this.holdFields.clear();
      this.fieldsDirty = false;
    }
    const units = this.units;
    for (const u of units) {
      if (u.hp > 0) {
        const v = u.team === 'red' ? u : { x: 36 - u.x, y: 36 - u.y }; // takımın bakış çerçevesi
        // Bastığı nokta + nehrin karşısına doğru doğal görüş (~2.5 hücre): köprüdeki okçu buluta kör atmaz
        for (const [ox, oy] of SIGHT) {
          const px = v.x + ox;
          const py = v.y + oy;
          if (px + py < 34.75) this.revealPatch(u.team, FOG.patchAt(px, py));
        }
      }
    }
    for (const u of units) {
      u.atk = false;
      u.cd -= dt;
      if (u.burn > 0) {
        u.burn -= dt;
        u.hp -= TIERS[4].burn * dt;
      }
      if (u.delay > 0) {
        u.delay -= dt;
        continue;
      }
      // Sersemlemiş: hiçbir şey yapamaz
      if (u.stun > 0) {
        u.stun -= dt;
        u.charge = null;
        continue;
      }
      u.sk -= dt;
      // Güç animasyonu sürerken kilitli (dönme, şaha kalkma, yay germe)
      if (u.act > 0) {
        u.act -= dt;
        continue;
      }
      if (u.charge && this.updateCharge(u, dt, units)) continue;
      // Yakındaki düşman asker (nehrin aynı tarafında; okçu nehrin üstünden de atar)
      let target = null;
      const reachU = u.range || CONFIG.reach + 0.08;
      let best = Math.max(CONFIG.aggro, reachU + 0.4);
      for (const e of units) {
        if (e.team === u.team || e.hp <= 0) continue;
        const d = dist(u, e);
        if (d < best && (side(u) === side(e) || d < 1.2 || (u.range && d <= u.range))) {
          best = d;
          target = e;
        }
      }
      if (target) {
        u.fx = target.x;
        u.fy = target.y;
        if (u.sk <= 0 && this.trySkill(u, target, best, units)) continue;
        if (best <= reachU) {
          this.hit(u, () => {
            target.hp -= u.dmg;
            if (u.range) this.shots.push(['u', u.id, 'u', target.id]);
          });
          continue;
        }
        const ox = u.x;
        const oy = u.y;
        this.move(u, target, dt, CONFIG.reach);
        if (!this.walkable(u)) {
          u.x = ox;
          u.y = oy;
        } else continue;
      }
      // Bekleme emri: noktaya git ve orada dur (yakına gelen düşmanla yukarıda savaşır)
      const enemyTower = ARENA[other(u.team)];
      let D = undefined;
      if (u.hold) {
        if (Math.hypot(u.x - u.hold.cx, u.y - u.hold.cy) < 1.2) {
          u.fx = u.hold.x + (u.hold.x - u.x);
          u.fy = u.hold.y + (u.hold.y - u.y);
          this.move(u, u.hold, dt, 0.05);
          continue;
        }
        D = this.holdField(u.team, u.hold);
      }
      // Rakip kuleye yetiştiyse saldır
      if (!u.hold && dist(u, enemyTower) <= CONFIG.towerReach + 0.1 + (u.range ? 1.4 : 0)) {
        u.fx = enemyTower.x;
        u.fy = enemyTower.y;
        this.hit(u, () => {
          this.teams[other(u.team)].hp -= u.dmg;
          this.teams[other(u.team)].hits += 1;
          if (u.range) this.shots.push(['u', u.id, 't', other(u.team) === 'red' ? 0 : 1]);
        });
        continue;
      }
      const step = this.nextStep(u, D);
      if (!step) {
        this.move(u, u.hold || enemyTower, dt, u.hold ? 0.05 : CONFIG.towerReach);
        continue;
      }
      const wall = this.barrierAt.get(gi(step.x, step.y));
      u.fx = step.x;
      u.fy = step.y;
      if (wall && wall.team !== u.team) {
        const wr = (isCamp(wall.tier) ? 1.35 : CONFIG.wallReach) + (u.range ? 1.2 : 0);
        if (dist(u, wall) <= wr) {
          this.hit(u, () => {
            this.damageBarrier(wall, u.dmg);
            if (u.range) this.shots.push(['u', u.id, 'w', wall.id]);
          });
        } else this.move(u, wall, dt, wr * 0.9);
        continue;
      }
      this.move(u, step, dt, 0);
    }

    // Ayrışma: aynı noktaya yığılmasınlar
    for (let i = 0; i < units.length; i++) {
      for (let j = i + 1; j < units.length; j++) {
        const a = units[i];
        const b = units[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.0001 && d < 0.32) {
          const push = (0.32 - d) * 0.5;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
        }
      }
    }

    this.updateDefenses(dt);

    for (const u of units) if (u.hp <= 0) this.shots.push(['x', u.id]);
    this.units = units.filter((u) => u.hp > 0);

    const fallen = TEAMS.filter((t) => this.teams[t].hp <= 0);
    if (fallen.length === 1) return this.endRound(other(fallen[0]));
    if (fallen.length === 2) return this.endRound('draw');
    const left = { red: 0, blue: 0 };
    for (const u of this.units) left[u.team]++;
    // Süresiz savaş: bir ordu tamamen yok olursa diğeri turu alır
    if (left.red === 0 && left.blue > 0 && this.timeLeft > 0) return this.endRound('blue');
    if (left.blue === 0 && left.red > 0 && this.timeLeft > 0) return this.endRound('red');
    if (this.timeLeft <= 0 || (left.red === 0 && left.blue === 0)) {
      const r = this.teams.red.hp;
      const b = this.teams.blue.hp;
      if (r !== b) return this.endRound(r > b ? 'red' : 'blue');
      if (left.red !== left.blue) return this.endRound(left.red > left.blue ? 'red' : 'blue');
      return this.endRound('draw');
    }
  }

  walkable(u) {
    const cx = Math.round(u.x);
    const cy = Math.round(u.y);
    if (!inGrid(cx, cy)) return false;
    const i = gi(cx, cy);
    if (STATIC_BLOCK[i]) return false;
    const b = this.barrierAt.get(i);
    return !b || b.team === u.team;
  }

  damageBarrier(b, dmg) {
    b.hp -= dmg;
    if (b.hp <= 0 && this.barriers.includes(b)) {
      for (const c of b.cells) if (this.barrierAt.get(c) === b) this.barrierAt.delete(c);
      this.barriers = this.barriers.filter((o) => o !== b);
      this.fieldsDirty = true;
    }
  }

  nearestEnemy(team, p, range, minRange = 0) {
    let target = null;
    let best = range;
    for (const e of this.units) {
      if (e.team === team || e.hp <= 0) continue;
      const d = dist(e, p);
      if (d < best && d >= minRange) {
        best = d;
        target = e;
      }
    }
    return target;
  }

  updateDefenses(dt) {
    const ti = (t) => (t === 'red' ? 0 : 1);
    // Ana kuleler
    for (const team of TEAMS) {
      const T = this.teams[team];
      T.towerCd -= dt;
      if (T.towerCd > 0) continue;
      const target = this.nearestEnemy(team, ARENA[team], CONFIG.towerRange);
      if (target) {
        target.hp -= CONFIG.towerDmg;
        T.towerCd = CONFIG.towerCd;
        this.shots.push(['t', ti(team), target.id]);
      }
    }
    // Bariyer kuleleri
    for (const b of this.barriers) {
      const S = TIERS[b.tier];
      if (!S || !S.range) continue;
      b.cd -= dt;
      if (b.cd > 0) continue;
      if (S.splash) {
        const target = this.nearestEnemy(b.team, b, S.range, S.minRange);
        if (!target) continue;
        b.cd = S.cd;
        this.pending.push({ t: S.flight, x: target.x, y: target.y, team: b.team, dmg: S.dmg, r: S.splash, stun: 0.9, push: 0.25 });
        this.shots.push(['c', b.id, Math.round(target.x * 100) / 100, Math.round(target.y * 100) / 100]);
        continue;
      }
      const n = S.shots || 1;
      const hit = new Set();
      for (let k = 0; k < n; k++) {
        let target = null;
        let best = S.range;
        for (const e of this.units) {
          if (e.team === b.team || e.hp <= 0 || hit.has(e)) continue;
          const d = dist(e, b);
          if (d < best) {
            best = d;
            target = e;
          }
        }
        if (!target) break;
        hit.add(target);
        target.hp -= S.dmg;
        if (S.burn) target.burn = S.burnTime;
        this.shots.push([S.burn ? 'f' : 'a', b.id, target.id, k]);
      }
      if (hit.size) b.cd = S.cd;
    }
    // Mancınık taşları düşer
    for (const p of this.pending) {
      p.t -= dt;
      if (p.t > 0) continue;
      for (const e of this.units) {
        if (e.team === p.team || e.hp <= 0 || dist(e, p) > p.r) continue;
        e.hp -= p.dmg;
        if (p.stun) e.stun = Math.max(e.stun || 0, p.stun);
        if (p.push) this.knock(e, p, p.push);
      }
    }
    this.pending = this.pending.filter((p) => p.t > 0);
  }

  // ---------------------------------------------------------------- özel güçler
  trySkill(u, target, best, units) {
    const S = SKILLS[u.kind];
    const r2 = (v) => Math.round(v * 100) / 100;
    if (u.kind === 0) {
      let n = 0;
      for (const e of units) if (e.team !== u.team && e.hp > 0 && dist(u, e) <= S.r) n++;
      if (n < 2 && !(n >= 1 && u.hp < u.maxHp * 0.5)) return false;
      u.act = S.lock;
      u.sk = S.cd;
      this.pending.push({ t: S.delay, x: u.x, y: u.y, team: u.team, dmg: u.dmg * S.mult, r: S.r, push: S.push });
      this.shots.push(['s', u.id, 'w']);
      return true;
    }
    if (u.kind === 1) {
      if (best < S.min || best > S.max || side(u) !== side(target)) return false;
      if (!this.clearLine(u, target)) return false;
      u.act = S.lock;
      u.sk = S.cd;
      u.charge = { id: target.id, t: S.time };
      this.shots.push(['s', u.id, 'c', target.id]);
      return true;
    }
    // Okçu: menzildeki en kalabalık kümeyi seç
    let pick = null;
    let most = 0;
    for (const c of units) {
      if (c.team === u.team || c.hp <= 0 || dist(u, c) > u.range + 1) continue;
      let n = 0;
      for (const e of units) if (e.team !== u.team && e.hp > 0 && dist(c, e) <= S.r) n++;
      if (n > most) {
        most = n;
        pick = c;
      }
    }
    if (!pick || most < S.cluster) return false;
    u.act = S.lock;
    u.sk = S.cd;
    u.fx = pick.x;
    u.fy = pick.y;
    this.pending.push({ t: S.delay, x: pick.x, y: pick.y, team: u.team, dmg: u.dmg * S.mult, r: S.r });
    this.shots.push(['s', u.id, 'v', r2(pick.x), r2(pick.y)]);
    return true;
  }

  // Hücum: hedefe dörtnala koşar; çarpınca hedef ve yanındakiler hasar alır, sersemler, savrulur
  updateCharge(u, dt, units) {
    const S = SKILLS[1];
    const c = u.charge;
    c.t -= dt;
    let tg = units.find((e) => e.id === c.id && e.hp > 0);
    if (!tg && c.t > 0) {
      // Hedef yolda düştü: en yakın düşmana yönel
      let best = S.max;
      for (const e of units) {
        if (e.team === u.team || e.hp <= 0 || side(e) !== side(u)) continue;
        const d = dist(u, e);
        if (d < best && this.clearLine(u, e)) {
          best = d;
          tg = e;
        }
      }
      if (tg) c.id = tg.id;
    }
    if (!tg || c.t <= 0) {
      u.charge = null;
      return false;
    }
    u.fx = tg.x;
    u.fy = tg.y;
    if (dist(u, tg) <= CONFIG.reach + 0.15) {
      tg.hp -= u.dmg * S.mult;
      tg.stun = Math.max(tg.stun || 0, S.stun);
      this.knock(tg, u, S.push);
      for (const e of units) {
        if (e === tg || e.team === u.team || e.hp <= 0 || dist(e, tg) > 0.9) continue;
        e.hp -= u.dmg;
        e.stun = Math.max(e.stun || 0, S.stun * 0.5);
        this.knock(e, u, S.push * 0.6);
      }
      this.shots.push(['k', u.id, tg.id]);
      u.charge = null;
      u.cd = 0.6;
      u.atk = true;
      return true;
    }
    const ox = u.x;
    const oy = u.y;
    const sp = u.speed;
    u.speed = sp * S.speed;
    this.move(u, tg, dt, CONFIG.reach);
    u.speed = sp;
    if (!this.walkable(u)) {
      u.x = ox;
      u.y = oy;
      u.charge = null;
      return false;
    }
    return true;
  }

  // İki nokta arası düz çizgi yürünebilir mi (hücum için)
  clearLine(a, b) {
    const L = dist(a, b);
    const n = Math.ceil(L / 0.3);
    const p = { x: 0, y: 0 };
    for (let i = 1; i < n; i++) {
      p.x = a.x + ((b.x - a.x) * i) / n;
      p.y = a.y + ((b.y - a.y) * i) / n;
      if (!this.walkable(p)) return false;
    }
    return true;
  }

  knock(e, from, d) {
    const dx = e.x - from.x;
    const dy = e.y - from.y;
    const L = Math.hypot(dx, dy) || 1;
    const ox = e.x;
    const oy = e.y;
    e.x += (dx / L) * d;
    e.y += (dy / L) * d;
    if (!this.walkable(e)) {
      e.x = ox;
      e.y = oy;
    }
  }

  move(u, goal, dt, stopAt) {
    const dx = goal.x - u.x;
    const dy = goal.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d <= stopAt) return;
    const step = Math.min(u.speed * dt, d - stopAt);
    u.x += (dx / d) * step;
    u.y += (dy / d) * step;
  }

  hit(u, apply) {
    u.atk = true;
    if (u.cd <= 0) {
      u.cd = u.kind === 2 ? 1.1 : 0.8;
      apply();
    }
  }

  // ---------------------------------------------------------------- döngü
  tick() {
    const dt = CONFIG.tickMs / 1000;
    this.updateClimate(dt);
    if (this.phase !== 'waiting') this.timeLeft -= dt;
    switch (this.phase) {
      case 'prep':
        this.updatePrep(dt);
        if (this.timeLeft <= 0) this.setPhase('split', CONFIG.splitTime);
        break;
      case 'split':
        this.updatePrep(0);
        if (this.timeLeft <= 0) this.startBattle();
        break;
      case 'battle':
        this.updateBattle(dt);
        break;
      case 'result':
        if (this.timeLeft <= 0) this.afterResult();
        break;
      case 'over':
        if (this.timeLeft <= 0) this.startPrep(true);
        break;
    }
    this.broadcast();
  }

  // Oyuncu başına paket: herkes yalnız görebildiğini alır (savaş sisi ağda da geçerli).
  // Rakibin bulut altındaki yapıları, üs askerleri ve savaştaki bariyerleri pakete hiç girmez; açık parça ve
  // gözcü bilgisi yalnız sahibine gider. Bakış çerçevesi istemciyle aynıdır: rakip üs koordinatı → 14 − x,
  // arena koordinatı → maviye 36 − x. Paketin geri kalanı (aşama, skor, kuleler, savaş birlikleri) ortaktır.
  broadcast() {
    const r2 = (v) => Math.round(v * 100) / 100;
    const base = {};
    const towers = {};
    const build = {};
    const fog = {};
    const scouts = {};
    for (const t of TEAMS) {
      const T = this.teams[t];
      base[t] = T.base.map((s) => [s.id, r2(s.x), r2(s.y), s.kind]);
      towers[t] = { hp: Math.max(0, Math.round(T.hp)), max: CONFIG.towerHp, hits: T.hits };
      T.hits = 0;
      build[t] = [...this.build[t]].map(([k, tier]) => [...k.split(',').map(Number), tier]);
      fog[t] = [...this.fog[t]];
      // [id, x, y, gözetliyor(1/0), parça, ilerleme 0..100, bakılan nokta x, y]
      scouts[t] = this.scouts[t].map((sc) => {
        const looking = sc.state === 'look' ? 1 : 0;
        const prog = looking ? Math.max(0, Math.min(100, Math.round((1 - sc.t / CONFIG.scoutLook) * 100))) : 0;
        const lx = sc.lookAt ? sc.lookAt.x : sc.x;
        const ly = sc.lookAt ? sc.lookAt.y : sc.y;
        return [sc.id, r2(sc.x), r2(sc.y), looking, sc.patch, prog, r2(lx), r2(ly)];
      });
    }
    const barriers = this.barriers.map((b) => [b.id, b.team === 'red' ? 0 : 1, b.x, b.y, b.tier, Math.max(0, Math.round(b.hp)), b.max]);
    const common = {
      phase: this.phase,
      timeLeft: Number.isFinite(this.timeLeft) ? Math.max(0, Math.round(this.timeLeft * 10) / 10) : -1,
      phaseDur: Number.isFinite(this.phaseDur) ? this.phaseDur : 0, // 0 = süresiz
      attacker: this.attacker || null,
      round: this.round,
      wins: this.wins,
      roundWinner: this.roundWinner,
      matchWinner: this.matchWinner,
      players: { red: !!this.players.red, blue: !!this.players.blue },
      towers,
      points: this.points,
      food: { red: this.teams.red.food, blue: this.teams.blue.food },
      maxFood: CONFIG.maxFood,
      maxPoints: CONFIG.maxPoints,
      units: this.units.map((u) => [
        u.id,
        u.team === 'red' ? 0 : 1,
        r2(u.x),
        r2(u.y),
        Math.max(0, Math.round(u.hp)),
        u.maxHp,
        u.atk ? 1 : 0,
        r2(u.fx),
        r2(u.fy),
        u.burn > 0 ? 1 : 0,
        u.kind,
        u.hold ? 1 : 0,
        u.stun > 0 ? 1 : u.charge && u.act <= 0 ? 3 : u.act > 0 ? 2 : 0,
      ]),
      shots: this.shots,
      climate: this.climateState(),
    };
    for (const me of TEAMS) {
      const sid = this.players[me];
      if (!sid) continue;
      const en = me === 'red' ? 'blue' : 'red';
      const open = this.fog[me];
      // bakış çerçevesindeki nokta görünür mü (sis ızgarası dışındaysa her zaman)
      const seen = (x, y) => {
        const p = FOG.patchAt(x, y);
        return p < 0 || open.has(p);
      };
      const enBuild = build[en].filter(([x, y, tier]) => {
        const c = isCamp(tier) ? 0.5 : 0; // kamp: 2×2 alanın merkezi
        return seen(14 - (x + c), 14 - (y + c));
      });
      const enBase = base[en].filter(([, x, y]) => seen(14 - x, 14 - y));
      const enIdx = en === 'red' ? 0 : 1;
      const D = (v) => (me === 'blue' ? 36 - v : v);
      const myBarriers = barriers.filter((b) => b[1] !== enIdx || seen(D(b[2]), D(b[3])));
      this.io.to(sid).emit('state', {
        ...common,
        base: { [me]: base[me], [en]: enBase },
        build: { [me]: build[me], [en]: enBuild },
        fog: { [me]: fog[me] },
        scouts: { [me]: scouts[me] },
        barriers: myBarriers,
      });
    }
    this.shots = [];
  }

}

module.exports = { Room, CONFIG, TIERS, CAMPS, UNIT_KIND, SKILLS, canBuildAt };
