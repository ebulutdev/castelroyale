// Kule İttifakı — yumuşak lo-fi ortaçağ ses motoru
// Tüm efektler ve döngülü arka plan müziği art/audio/gen_audio.py ile sentezlenir (lavta, arp, çan, flüt, pad,
// çerçeve davulu; tiz kesik, yumuşak atak, hafif bant sıcaklığı) → client/assets/audio/.
// Burada Web Audio ile çalınır:
//  • sfx veri yolu: hafif lowpass + yumuşak kompresör → üst üste binen savaş sesleri kulak yormaz
//  • her ses için birkaç varyant + küçük perde/ses farkı → tekrar eden "makine" hissi yok
//  • aynı anda çalan kopya sınırı (ses başına ve toplam) + kısa tekrar aralığı
//  • müzik ayrı veri yolunda, kesintisiz döngü, yavaş açılış; büyük olaylarda kısa süre kısılır
// İlk kullanıcı dokunuşunda açılır (iOS / Android WebView ve masaüstü).
import { rainAt, stormAt, cak } from './weather.js';

const BASE = 'assets/audio/';
const MASTER_VOL = 0.8;
const SFX_VOL = 0.62;
const MUSIC_VOL = 0.30;
const AMB_VOL = 0.30;          // rüzgâr / yağmur / tipi / savaş uğultusu
const MAX_TOTAL = 10;          // aynı anda en fazla çalan efekt
const MAX_PER_NAME = 3;        // aynı efektten en fazla kopya
const MIN_GAP_MS = {           // aynı efektin iki çalınışı arasındaki en kısa süre
  click: 45, select: 60, deny: 220, coin: 900, bow: 120, sword: 110, wolfBite: 160,
  spawn: 350, death: 160, crumble: 300, order: 90, build: 150, upgrade: 200,
  clash: 150, shield: 170, grunt: 650, volley: 900, warcry: 2500,
  spear: 250, banner: 400, doom: 500, doomCharge: 700, quake: 400, breach: 400, slam: 300, heavy: 420,
};
const MAX_PER = { bow: 2, volley: 1, clash: 2, shield: 2, grunt: 1, warcry: 1, spear: 2, banner: 1, doom: 2, doomCharge: 2, quake: 2, breach: 2, slam: 1, heavy: 2 };
const GAIN = {                 // efekt başına ince ayar (genel denge)
  click: 0.75, cardOpen: 0.8, select: 0.7, order: 0.8, build: 0.95, upgrade: 0.95, towerTap: 0.75,
  deny: 0.7, attack: 0.9, reveal: 0.85, coin: 0.5, bow: 0.55, sword: 0.5, wolfBite: 0.55,
  wolfHowl: 0.7, wolfPackHowl: 0.75, denCollapse: 0.85, spawn: 0.6, death: 0.5, crumble: 0.7,
  victory: 1.0, defeat: 1.0, season: 0.85,
  clash: 0.55, shield: 0.6, grunt: 0.45, volley: 0.7, warcry: 0.55,
  spear: 0.5, banner: 0.55, doom: 0.75, doomCharge: 0.42, quake: 0.66, breach: 0.5, slam: 0.5, heavy: 0.34,
};
// Komutan gözündeyken (fp/audio.js) savaş sesleri üç boyutlu çalınır: 2B karşılıkları susar
const FP_OWNS = new Set(['attack', 'bow', 'sword', 'clash', 'shield', 'grunt', 'volley', 'death', 'warcry', 'horn', 'crumble', 'spawn',
  'wolfBite', 'wolfHowl', 'wolfPackHowl', 'denCollapse', 'spear', 'banner', 'doom', 'doomCharge', 'quake', 'breach', 'slam', 'heavy']);
const FP_MUSIC = 0.65;         // birinci şahısta müzik geri çekilir
const DUCK = { attack: 0.55, victory: 0.35, defeat: 0.35, denCollapse: 0.7, wolfPackHowl: 0.7, doom: 0.45, quake: 0.7 };

let ctx = null;
let master = null, sfxBus = null, musicBus = null, fpBus = null;      // fpBus: komutan gözünün sesleri (fp/audio.js)
let index = null;
let indexPromise = null;
const buffers = new Map();     // 'click_0' -> AudioBuffer
const loading = new Map();     // 'click_0' -> Promise
const voices = [];             // ses yuvaları (en çok MAX_TOTAL): kazanç düğümü kalıcıdır, dolunca bitmek üzere olanı geri kullanılır
const lastAt = {}, lastV = {}; // efekt adı -> son çalınışı (ms), son varyantı
let ext = '';                  // döngülü kayıtların uzantısı
let music = null;              // { src, gain }
let musicWanted = true;
let musicStarting = false;
let fpOn = false;

const prefs = (() => {
  try {
    return { muted: localStorage.getItem('ki_audio_muted') === '1', musicOff: localStorage.getItem('ki_music_off') === '1' };
  } catch { return { muted: false, musicOff: false }; }
})();
// Oyuncunun ses düzeyleri, 0..1 (1: oyunun kendi dengesi). efekt: savaş, ortam ve komutan gözünün bütün sesleri
const DUZEY = { genel: 1, muzik: 1, efekt: 1 };
try {
  const k = JSON.parse(localStorage.getItem('ki_ses') || '{}');
  for (const ad in DUZEY) if (Number.isFinite(k?.[ad])) DUZEY[ad] = Math.min(1, Math.max(0, k[ad]));
} catch { /* bozuk ya da gizli pencere: tam düzey */ }
/** Kulak sesi üstel duyar: sürgünün ortası yarı yükseklikte duyulsun */
const kazanc = (ad) => DUZEY[ad] ** 2;
const masterVol = () => (prefs.muted ? 0 : MASTER_VOL * kazanc('genel'));

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = masterVol();
    fpBus = ctx.createGain();
    fpBus.gain.value = kazanc('efekt');
    fpBus.connect(master);
    master.connect(ctx.destination);

    // Efekt yolu: tizleri yumuşat (6 kHz üstü), tepe noktalarını kibarca bastır
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6500;
    lp.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.008;
    comp.release.value = 0.25;
    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_VOL * kazanc('efekt');
    sfxBus.connect(lp);
    lp.connect(comp);
    comp.connect(master);

    musicBus = ctx.createGain();
    musicBus.gain.value = prefs.musicOff ? 0 : musicVol();
    musicBus.connect(master);

    // Sekme gizlenince sesi durdur (mobilde pil, masaüstünde arka planda çalmasın)
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend().catch(() => {});
      else ctx.resume().catch(() => {});
    });
  }
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
  return ctx;
}

function loadIndex() {
  if (!indexPromise) {
    indexPromise = fetch(BASE + 'index.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((j) => { index = j || {}; return index; })
      .catch(() => { index = {}; return index; });
  }
  return indexPromise;
}

function decode(c, ab) {
  return new Promise((res, rej) => {
    const p = c.decodeAudioData(ab, res, rej);
    if (p && typeof p.then === 'function') p.then(res, rej);
  });
}

function loadBuffer(key, url) {
  if (buffers.has(key)) return Promise.resolve(buffers.get(key));
  if (loading.has(key)) return loading.get(key);
  const c = ensureCtx();
  if (!c) return Promise.resolve(null);
  const p = fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(url))))
    .then((ab) => decode(c, ab))
    .then((b) => { buffers.set(key, b); loading.delete(key); return b; })
    .catch(() => { loading.delete(key); return null; });
  loading.set(key, p);
  return p;
}

/** Tüm efektleri arka planda çöz (ilk dokunuştan sonra; küçük mp3'ler) */
function preloadAll() {
  loadIndex().then((ix) => {
    for (const [name, n] of Object.entries(ix.sfx || {})) {
      for (let v = 0; v < n; v++) loadBuffer(`${name}_${v}`, `${BASE}sfx/${name}_${v}.mp3`);
    }
  });
}

/** Yeni yeteneklerin kuşbakışı sesleri: kayıt yok, komutan gözünün üreticisi iş parçacığında bir kez yazar */
function synthAbilities() {
  if (buffers.has('doom_0') || typeof Worker === 'undefined') return;
  loadIndex().then((ix) => {
    const w = new Worker(new URL('./fp/audio_synth.js', import.meta.url), { type: 'module', name: 'rts' });
    w.onerror = () => w.terminate();                 // üretilemezse bu dört ses çıkmaz, oyun sürer
    w.onmessage = ({ data }) => {
      w.terminate();
      ix.sfx ||= {};
      for (const [name, from] of [['spear', 'spearHit'], ['banner', 'bannerPlant'], ['doom', 'doomHit'], ['doomCharge', 'doomStorm']]) {
        const x = data[from][0], b = ctx.createBuffer(1, x.length, 44100);
        b.copyToChannel(x, 0);
        buffers.set(name + '_0', b);
        ix.sfx[name] = 1;
      }
    };
  });
}

// ---------------------------------------------------------------- vuruş sesleri
// Yer Sarsan Darbe, Yarma, kalkanın yere vuruşu, komutanın ağır vuruşu: kayıt yok, bir kez üretilir (~40 ms, boşta). Hepsi topraktır: tok
// gövde + kopan toprak + düşen parça; çelik, ok, insan sesi yoktur. Vuruş kaydın ilk örneğindedir: görüntünün darbe karesiyle aynı anda duyulur.
function vurusUret() {
  const SR = 44100;
  let n = 7919;
  const r = () => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((n ^ (n >>> 14)) >>> 0) / 4294967296; };
  /** Perdesi düşen tok gövde */
  const govde = (o, at, f0, f1, tau, g) => {
    let ph = 0;
    for (let i = Math.round(at * SR), t = 0; i < o.length; i++, t += 1 / SR) { ph += (f1 + (f0 - f1) * Math.exp(-t / (tau * 0.28))) / SR; const e = Math.exp(-t / tau); if (e < 1e-3) break; o[i] += Math.sin(6.28318 * ph) * e * Math.min(1, t * 900) * g; }
  };
  /** Süzülmüş gürültü: lo-hi Hz arası, env(t) zarfıyla */
  const hisirti = (o, at, sure, lo, hi, env, g) => {
    const a = 1 - Math.exp(-6.28318 * hi / SR), b = 1 - Math.exp(-6.28318 * lo / SR);
    let p = 0, p2 = 0, q = 0;
    for (let i = Math.round(at * SR), s = Math.min(o.length, i + Math.round(sure * SR)), t = 0; i < s; i++, t += 1 / SR) { p += (r() * 2 - 1 - p) * a; p2 += (p - p2) * a; q += (p2 - q) * b; o[i] += (p2 - q) * env(t) * g; }
  };
  const son = (tau) => (t) => Math.min(1, t * 700) * Math.exp(-t / tau);
  /** Yere düşen topaklar: seyrelen kısa tıkırtı */
  const dokul = (o, at, sure, adet, g) => { for (let i = 0; i < adet; i++) { const u = Math.pow(r(), 0.7), f = 260 + 520 * r(); hisirti(o, at + u * sure, 0.05, f * 0.5, f * 2, son(0.008 + 0.012 * r()), g * (1 - 0.7 * u) * (0.4 + r())); govde(o, at + u * sure, f, f * 0.6, 0.012, g * 0.12 * (1 - u)); } };
  const yap = (sure, is, tepe) => {
    const o = new Float32Array(Math.round(sure * SR));
    is(o);
    let m = 0; for (let i = 0; i < o.length; i++) { o[i] = Math.tanh(o[i]); m = Math.max(m, Math.abs(o[i])); }
    const k = tepe / m, w = Math.round(0.03 * SR); for (let i = 0; i < o.length; i++) o[i] *= k * Math.min(1, (o.length - i) / w);
    return o;
  };
  return {
    quake: () => yap(1.7, (o) => { govde(o, 0, 150, 34, 0.34, 1.5); govde(o, 0.004, 260, 90, 0.05, 0.8); hisirti(o, 0, 0.12, 500, 5200, son(0.02), 2.6); hisirti(o, 0, 1.1, 60, 900, son(0.2), 4.2); govde(o, 0.075, 96, 38, 0.2, 0.7); hisirti(o, 0.075, 0.6, 120, 1700, son(0.09), 2.6); dokul(o, 0.28, 1.1, 34, 2.4); }, 0.92),
    // Yarma: yarım saniye boyunca açılan toprak, sonunda yığılma
    breach: () => yap(1.5, (o) => { govde(o, 0, 120, 46, 0.12, 0.9); hisirti(o, 0, 0.62, 90, 1500, (t) => Math.min(1, t * 60) * (0.55 + 0.9 * t) * (0.7 + 0.3 * Math.sin(t * 78)) * Math.min(1, Math.max(0, (0.6 - t) * 12)), 3.4); hisirti(o, 0, 0.6, 1200, 5000, (t) => Math.min(1, t * 40) * 0.5 * Math.max(0, 1 - t / 0.6), 0.9); for (let k = 0; k < 6; k++) govde(o, 0.05 + k * 0.078, 92, 52, 0.045, 0.55 + 0.05 * k); govde(o, 0.5, 130, 38, 0.24, 1.3); hisirti(o, 0.5, 0.7, 70, 1200, son(0.13), 3.6); dokul(o, 0.62, 0.75, 20, 2.0); }, 0.88),
    slam: () => yap(0.75, (o) => { govde(o, 0, 170, 52, 0.12, 1.4); hisirti(o, 0, 0.05, 700, 4200, son(0.01), 2.0); hisirti(o, 0, 0.4, 90, 1100, son(0.07), 3.0); dokul(o, 0.1, 0.45, 9, 1.4); }, 0.85),
    heavy: () => yap(0.42, (o) => { govde(o, 0, 140, 58, 0.075, 1.3); hisirti(o, 0, 0.035, 500, 2600, son(0.007), 1.6); hisirti(o, 0, 0.25, 80, 800, son(0.045), 2.4); }, 0.8),
  };
}

function vurusSesleri() {
  if (buffers.has('quake_0') || !ctx) return;
  loadIndex().then(async (ix) => {
    const U = vurusUret();
    ix.sfx ||= {};
    // Her ses ayrı karede üretilir (sırası rastgele sayı üretecini belirler): dördü birden zayıf işlemcide oyunu ~0,1 sn donduruyordu
    for (const ad in U) {
      const x = U[ad](), b = ctx.createBuffer(1, x.length, 44100); b.copyToChannel(x, 0); buffers.set(ad + '_0', b); ix.sfx[ad] = 1;
      await new Promise((r) => setTimeout(r, 30));
    }
  });
}

const musicVol = () => MUSIC_VOL * kazanc('muzik') * (fpOn ? FP_MUSIC : 1);
const ambVol = () => (fpOn ? 0 : AMB_VOL * kazanc('efekt'));

function duckMusic(amount, sec = 2.2) {
  if (!ctx || !musicBus || prefs.musicOff) return;
  const t = ctx.currentTime;
  const g = musicBus.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(musicVol() * amount, t + 0.25);
  g.linearRampToValueAtTime(musicVol(), t + sec);
}

const loopExt = () => (ext ||= typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '' ? '.ogg' : '.m4a');

/** Biten ses yuvasını boşaltır (paylaşılan işlev: ses başına kapanış yok) */
function ended() {
  const v = this.voice;
  this.onended = null;
  this.disconnect();
  if (v.src === this) v.src = null;
}

function play(name, file = name, vol = 1) {
  const c = ensureCtx();
  if (!c || prefs.muted || (fpOn && FP_OWNS.has(name))) return;
  if (!index) { loadIndex(); return; }
  const n = index.sfx?.[file] || 0;
  if (!n) return;
  const now = performance.now();
  const gap = MIN_GAP_MS[name] ?? 70;
  if (now - (lastAt[name] || 0) < gap) return;
  let voice = null, tail = null, worn = 0.6, same = 0;      // tail: en az %60'ı çalınmış olanların en eskimişi
  for (let i = 0; i < voices.length; i++) {
    const o = voices[i];
    if (!o.src) { voice = o; continue; }
    if (o.name === name) same++;
    const k = (now - o.at) / o.ms;
    if (k > worn) { worn = k; tail = o; }
  }
  if (same >= (MAX_PER[name] ?? MAX_PER_NAME) || (!voice && !tail && voices.length >= MAX_TOTAL)) return;

  // Son çalınan varyanttan farklı birini seç
  let v = Math.floor(Math.random() * n);
  if (n > 1 && v === lastV[name]) v = (v + 1) % n;
  lastV[name] = v;
  const key = `${file}_${v}`;
  const buf = buffers.get(key);
  if (!buf) { loadBuffer(key, `${BASE}sfx/${key}.mp3`); return; }

  lastAt[name] = now;
  let at = c.currentTime;
  if (!voice && voices.length < MAX_TOTAL) {
    voice = { gain: c.createGain(), src: null, name: '', at: 0, ms: 1 };
    voice.gain.connect(sfxBus);
    voices.push(voice);
  }
  if (!voice) {                                    // tavan dolu: kuyruğu kalan ses 6 ms'de söner, yenisi ardından başlar
    voice = tail;
    const g = voice.gain.gain;
    g.cancelScheduledValues(at);
    g.setValueAtTime(g.value, at);
    g.linearRampToValueAtTime(0, at + 0.006);
    voice.src.stop(at + 0.006);
    at += 0.007;
  } else voice.gain.gain.cancelScheduledValues(0);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.05;   // ±%2.5 perde
  // Kalabalıkta her yeni kopya biraz daha kısık (savaş uğultusu yumuşak kalsın)
  voice.gain.gain.setValueAtTime(vol * (GAIN[name] ?? 0.8) * (0.9 + Math.random() * 0.1) / (1 + 0.35 * same), at);
  src.connect(voice.gain);
  src.voice = voice; src.onended = ended;
  voice.src = src; voice.name = name; voice.at = now; voice.ms = buf.duration * 1000;
  src.start(at);
  if (DUCK[name]) duckMusic(DUCK[name]);
}

// ---------------------------------------------------------------- müzik: iki senkron katman
// 'main' hep çalar (sakin strateji marşı); 'tension' aynı tempoda üstüne biner, savaş yoğunluğu ve ara sıra
// kendiliğinden gelen gerilim dalgalarıyla açılıp kısılır.
let mainStart = 0;
let loopLen = 0;
const tension = { gain: null, src: null, level: 0, swellUntil: 0, nextSwell: 0 };

function startLoop(buf, bus, gainStart, offset) {
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  if (loopLen && loopLen < buf.duration) { src.loopStart = 0; src.loopEnd = loopLen; }
  const g = c.createGain();
  g.gain.value = gainStart;
  src.connect(g);
  g.connect(bus);
  src.start(c.currentTime + 0.05, offset % (loopLen || buf.duration));
  return { src, gain: g };
}

async function startMusic() {
  if (music || musicStarting || !musicWanted || prefs.musicOff) return;
  const c = ensureCtx();
  if (!c) return;
  musicStarting = true;
  const ix = await loadIndex();
  const buf = await loadBuffer('music_main', BASE + 'music_main' + loopExt());
  musicStarting = false;
  if (!buf || music || !musicWanted || prefs.musicOff) return;
  loopLen = ix.music?.main?.loopSec || buf.duration;
  music = startLoop(buf, musicBus, 0.0001, 0);
  mainStart = c.currentTime + 0.05;
  music.gain.gain.linearRampToValueAtTime(1, c.currentTime + 5);   // 5 sn yumuşak açılış
  tension.nextSwell = performance.now() + 90000 + Math.random() * 60000;
  // gerilim katmanı arkadan yüklenir, ana döngüyle aynı vuruşa oturtulur
  if (ix.music?.tension) {
    loadBuffer('music_tension', BASE + 'music_tension' + loopExt()).then((tb) => {
      if (!tb || !music || tension.src) return;
      const t = startLoop(tb, musicBus, 0, ctx.currentTime + 0.05 - mainStart);
      tension.src = t.src; tension.gain = t.gain;
    });
  }
}

function stopMusic(fade = 1.5) {
  if (!music || !ctx) return;
  const t = ctx.currentTime;
  for (const m of [music, tension.src ? { src: tension.src, gain: tension.gain } : null]) {
    if (!m) continue;
    m.gain.gain.cancelScheduledValues(t);
    m.gain.gain.setValueAtTime(m.gain.gain.value, t);
    m.gain.gain.linearRampToValueAtTime(0.0001, t + fade);
    m.src.stop(t + fade + 0.05);
  }
  music = null;
  tension.src = null; tension.gain = null;
}

// ---------------------------------------------------------------- savaş sesleri: toplayıcı
// Okçular ve kılıçlar her vuruşta ayrı ses çalmaz. 0.2 sn'lik pencerede gelen olaylar toplanır:
//  • 3+ ok → tek yumuşak "ok yağmuru"; 1–2 ok → tek yay sesi (aynı anda en fazla 2)
//  • yakın dövüş → kılıç çarpışması ya da kalkan darbesi, ara sıra bir asker nidası
//  • ses ekran merkezine yakınlıkla ölçeklenir; ekran dışı savaş duyulmaz, yalnız uzak uğultu olarak kalır
const PLAY_BATTLE_SFX = false;
// Tek istisna: büyük okçu yaylımı, seyrek ve kısık (tek ok sesi yok)
const VOLLEY_MIN = 7, VOLLEY_GAP_MS = 2600;
const battle = { arrows: 0, arrowNear: 0, melee: 0, meleeNear: 0, timer: null, intensity: 0, lastT: 0 };

function flushBattle() {
  battle.timer = null;
  if (!PLAY_BATTLE_SFX) {
    const now = performance.now();
    if (battle.arrows >= VOLLEY_MIN && now - (battle.volleyAt || 0) > VOLLEY_GAP_MS) {
      battle.volleyAt = now;
      play('volley', 'volley', battle.arrowNear * 0.45);
    }
  } else if (battle.arrows > 0) {
    const v = battle.arrowNear;
    if (battle.arrows >= 3) play('volley', 'volley', v * Math.min(1, 0.65 + 0.08 * battle.arrows));
    else play('bow', 'bow', v * 0.8);
  }
  if (PLAY_BATTLE_SFX && battle.melee > 0) {
    const v = battle.meleeNear * Math.min(1, 0.7 + 0.06 * battle.melee);
    play(Math.random() < 0.6 ? 'clash' : 'shield', undefined, v);
    if (Math.random() < 0.22) play('grunt', 'grunt', v * 0.8);
  }
  battle.arrows = 0; battle.arrowNear = 0; battle.melee = 0; battle.meleeNear = 0;
}

/** Savaş olayı: kind 'arrow' | 'melee'; near 0..1 (0 = ekran dışı) */
export function battleSound(kind, near = 1) {
  if (!(near > 0)) return;
  battle.intensity += kind === 'arrow' ? 0.35 * near : 0.6 * near;
  if (kind === 'arrow') { battle.arrows++; battle.arrowNear = Math.max(battle.arrowNear, near); }
  else { battle.melee++; battle.meleeNear = Math.max(battle.meleeNear, near); }
  // Kılıç, ok ve asker sesleri kapalı (gürültü olmasın): olaylar yalnız müziğin gerilim katmanını besler
  if ((PLAY_BATTLE_SFX || kind === 'arrow') && !battle.timer) battle.timer = setTimeout(flushBattle, 200);
}

// ---------------------------------------------------------------- ortam: mevsim rüzgârı, yağmur, tipi, savaş uğultusu
const amb = new Map();   // name -> { src, gain, want }
let ambBus = null;
let scapeT = 0;

function ambLayer(name) {
  let L = amb.get(name);
  if (L) return L;
  L = { src: null, gain: null, want: 0, sent: 0, loading: false };
  amb.set(name, L);
  return L;
}

function setAmb(name, target) {
  const L = ambLayer(name);
  L.want = target;
  if (!ctx || !index) return;
  if (!L.src && target > 0.005 && !L.loading && index.amb?.[name] !== undefined) {
    L.loading = true;
    loadBuffer('amb_' + name, `${BASE}amb_${name}${loopExt()}`).then((b) => {
      L.loading = false;
      if (!b || L.src) return;
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g);
      g.connect(ambBus);
      src.start(0, Math.random() * b.duration);   // her katman farklı yerden: tekrar hissi yok
      L.src = src; L.gain = g;
    });
  }
  // ~2.5 sn yumuşak geçiş; duyulmayacak kadar az değiştiyse yeni zamanlama yazılmaz
  if (L.gain && target !== L.sent && (target === 0 || Math.abs(target - L.sent) > 0.004)) { L.sent = target; L.gain.gain.setTargetAtTime(target, ctx.currentTime, 2.5); }
}

// yavaş rastgele dalga (0..1): yağmur sağanakları, tipi kabarması, rüzgârın kısılıp açılması
function drift(t, seed, period) {
  return 0.5 + 0.5 * (0.6 * Math.sin(t / period + seed) + 0.4 * Math.sin(t / (period * 0.37) + seed * 2.3));
}

const SEASONS = ['spring', 'summer', 'autumn', 'winter'], WIND_OF = ['soft', 'warm', 'gusty', 'cold'];
const wind = { soft: 0, warm: 0, gusty: 0, cold: 0 };

// Gök gürültüsü: çakmadan 1,2-3,5 sn sonra, uzaktan yuvarlanan boğuk gümbürtü. Kayıt yok, ilk çakmada bir kez üretilir.
let gokNo = -1, gokTampon = null;
function gokGurle(no, lvl) {
  if (gokNo === no) return;
  gokNo = no;
  if (!gokTampon) {
    const sr = ctx.sampleRate, n = Math.round(sr * 5.5), b = gokTampon = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    let kahve = 0, dalga = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      kahve = kahve * 0.994 + (Math.random() * 2 - 1) * 0.11;
      if (i % 2600 === 0) dalga = 0.35 + 0.65 * Math.random();            // kabarıp sönen yuvarlanma
      d[i] = kahve * Math.min(1, t / 0.12) * (Math.exp(-t / 0.55) + 0.75 * Math.exp(-(((t - 1.5) / 0.9) ** 2)) + 0.4 * Math.exp(-(((t - 3.1) / 0.9) ** 2))) * (0.5 + 0.5 * dalga) * Math.min(1, (5.5 - t) / 0.5);
    }
  }
  const x = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), uzak = (no * 0.618) % 1, t0 = ctx.currentTime + 1.2 + 2.3 * uzak;
  x.buffer = gokTampon; x.playbackRate.value = 0.8 + 0.3 * ((no * 0.37) % 1);
  lp.type = 'lowpass'; lp.frequency.value = 620 - 380 * uzak;
  g.gain.value = (0.55 - 0.25 * uzak) * lvl;
  x.connect(lp).connect(g).connect(master); x.start(t0);
  x.onended = () => { x.disconnect(); lp.disconnect(); g.disconnect(); };
}

/** Her karede çağrılır (içeride ~4 Hz'e kısılır). war: birinci şahısta savaş yoğunluğu (0..1), fp/audio.js verir */
export function setSoundscape({ season = 'spring', progress = 0, night = 0, zoom = 0.5, inMatch = true, coast = 0, finale = false, war: fpWar = 0 } = {}) {
  const now = performance.now();
  if (now - scapeT < 250 || !ctx || !unlocked || prefs.muted) return;
  const dt = Math.min(1, (now - scapeT) / 1000);
  scapeT = now;
  if (!ambBus) {
    ambBus = ctx.createGain();
    ambBus.gain.value = ambVol();
    ambBus.connect(master);
  }
  const t = now / 1000;
  const s = season === 'frost' ? 'winter' : season;
  const lvl = inMatch ? 1 : 0.6;
  const farView = Math.max(0, Math.min(1, (0.3 - zoom) / 0.25));   // harita uzaktan (yüksekten) görülüyor
  // mevsim katmanları (bir sonraki mevsime son %15'te yumuşak geçiş)
  const si = Math.max(0, SEASONS.indexOf(s)), x = Math.max(0, (progress - 0.85) / 0.15);
  wind.soft = wind.warm = wind.gusty = wind.cold = 0;
  wind[WIND_OF[si]] = 1 - x;
  wind[WIND_OF[(si + 1) % 4]] = x;
  const swell = (0.7 + 0.3 * drift(t, 1.3, 13)) * (1 + 0.3 * farView); // esintiler dosyanın içinde; yükseklerde rüzgâr daha belirgin
  const nightWind = 1 + 0.25 * night;                         // gece rüzgâr biraz daha belirgin
  setAmb('wind_soft', wind.soft * 0.55 * swell * lvl * nightWind);
  setAmb('wind_warm', wind.warm * 0.45 * swell * lvl);
  setAmb('wind_gusty', wind.gusty * 0.6 * swell * lvl * nightWind);
  setAmb('wind_cold', wind.cold * 0.6 * swell * lvl * nightWind);
  // tipi: kışın ara ara kabaran kar fırtınası
  const bliz = stormAt(s, progress);                          // ekrandaki havayla aynı saat
  setAmb('wind_blizzard', bliz * 0.7 * lvl);
  if (inMatch && cak.age >= 0) gokGurle(cak.no, lvl);
  setAmb('rain', Math.min(0.8, rainAt(s, progress) * (0.85 + 0.15 * drift(t, 2.7, 31))) * 0.7 * lvl);

  // deniz: kıyıya yakın kamerada dalgalar net; harita uzaktan görülürken adayı saran uzak sörf
  const sea = Math.max(coast, farView * 0.6);
  const seaSeason = s === 'winter' ? 0.85 : 1;                 // kışın biraz daha boğuk (buz kenarı)
  setAmb('sea', sea * 0.75 * seaSeason * (inMatch ? 1 : 0.8));

  // savaş yoğunluğu: olaylardan beslenir, yavaşça söner
  battle.intensity *= Math.exp(-dt / 4);
  const war = Math.max(fpWar, Math.min(1, battle.intensity / 6));
  setAmb('battle', PLAY_BATTLE_SFX ? war * 0.55 * lvl : 0);

  // gerilim müziği: savaşta yükselir; savaş yoksa da ara sıra kısa bir gerilim dalgası gelir
  if (tension.gain) {
    if (now > tension.nextSwell && war < 0.1) {
      tension.swellUntil = now + 18000 + Math.random() * 12000;
      tension.nextSwell = now + 150000 + Math.random() * 120000;
    }
    const swellOn = now < tension.swellUntil ? 0.35 : 0;
    const target = inMatch ? Math.min(0.85, Math.max(swellOn, finale ? 0.7 : 0, war * 0.9)) : 0;
    tension.gain.gain.setTargetAtTime(target, ctx.currentTime, target > tension.level ? 1.6 : 4.5);
    tension.level = target;
    // gerilim açıkken ana müzik biraz geri çekilir (toplam ses artmasın)
    if (music) music.gain.gain.setTargetAtTime(1 - 0.25 * target, ctx.currentTime, 2);
  }
}

// ---------------------------------------------------------------- komutan gözü (fp/audio.js) köprüsü
/** Ortak ses bağlamı ve ana çıkış (ses ayarı bu çıkışta uygulanır); ses yoksa null */
export function fpCore() {
  const ac = ensureCtx();
  return ac && { ac, out: fpBus };
}
export const isMuted = () => prefs.muted;

/** Bir efektin çözülmüş bütün varyantları */
export async function fpSamples(name) {
  const n = (await loadIndex()).sfx?.[name] || 0;
  const all = Array.from({ length: n }, (_, v) => loadBuffer(`${name}_${v}`, `${BASE}sfx/${name}_${v}.mp3`));
  return (await Promise.all(all)).filter(Boolean);
}

/** Döngülü ortam kaydı (wind_soft, sea, rain, battle…); 2B ortamla aynı belleği paylaşır */
export async function fpAmbient(name) {
  if ((await loadIndex()).amb?.[name] === undefined) return null;
  return loadBuffer('amb_' + name, `${BASE}amb_${name}${loopExt()}`);
}

/** Birinci şahsa girerken 2B savaş sesi ve ortamı sustur, müziği kıs; çıkarken aynı karede geri aç.
 *  2B ortam içeride de güncel kalır (setSoundscape sürer), yalnız duyulmaz: dönüşte beklemeden doğru yerdedir. */
export function setFpAudio(on) {
  fpOn = on;
  if (!ctx) return;
  const t = ctx.currentTime, sec = on ? 0.3 : 0.01;
  const ramp = (bus, v) => {
    if (!bus) return;
    const g = bus.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(v, t + sec);
  };
  ramp(ambBus, ambVol());
  if (!prefs.musicOff) ramp(musicBus, musicVol());
}

let unlocked = false;
export function unlockAudio() {
  const c = ensureCtx();
  if (!c) return;
  if (!unlocked) {
    unlocked = true;
    setTimeout(preloadAll, 0);      // ilk tıklamanın karesi beklemesin
    setTimeout(synthAbilities, 2500);
    setTimeout(() => (window.requestIdleCallback || setTimeout)(vurusSesleri), 3200);
  }
  startMusic();
}

/** Ayarlar için: ses tamamen kapalı / açık */
export function setMuted(m) {
  prefs.muted = !!m;
  try { localStorage.setItem('ki_audio_muted', m ? '1' : '0'); } catch { /* yok */ }
  if (master && ctx) master.gain.setTargetAtTime(masterVol(), ctx.currentTime, 0.08);
}

/** Ayarlar için: { acik, genel, muzik, efekt } */
export const sesAyari = () => ({ acik: !prefs.muted, ...DUZEY, muzik: prefs.musicOff ? 0 : DUZEY.muzik });
/** Ayarlar için: ad = 'genel' | 'muzik' | 'efekt', v 0..1. Hemen duyulur, bu cihazda saklanır */
export function setVolume(ad, v) {
  if (!(ad in DUZEY) || !Number.isFinite(+v)) return;
  DUZEY[ad] = Math.min(1, Math.max(0, +v));
  try { localStorage.setItem('ki_ses', JSON.stringify(DUZEY)); } catch { /* yok */ }
  if (ad === 'muzik' && prefs.musicOff === DUZEY.muzik > 0) { setMusicEnabled(DUZEY.muzik > 0); return; }
  if (!ctx) return;
  const ayarla = (bus, x) => { if (!bus) return; bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(x, ctx.currentTime, 0.04); };
  if (ad === 'genel') ayarla(master, masterVol());
  else if (ad === 'muzik') ayarla(musicBus, prefs.musicOff ? 0 : musicVol());
  else { ayarla(sfxBus, SFX_VOL * kazanc('efekt')); ayarla(ambBus, ambVol()); ayarla(fpBus, kazanc('efekt')); }
}

/** Ayarlar için: yalnız müzik kapalı / açık */
export function setMusicEnabled(on) {
  prefs.musicOff = !on;
  try { localStorage.setItem('ki_music_off', on ? '0' : '1'); } catch { /* yok */ }
  if (musicBus && ctx) musicBus.gain.setTargetAtTime(on ? musicVol() : 0, ctx.currentTime, 0.3);
  musicWanted = !!on;
  if (on) startMusic(); else stopMusic();
}

export const sfx = {
  click: () => play('click'),
  cardOpen: () => play('cardOpen'),
  select: () => play('select'),
  order: () => play('order'),
  build: () => play('build'),
  upgrade: () => play('upgrade'),
  towerTap: () => play('towerTap'),
  deny: () => play('deny'),
  attack: () => play('attack'),
  reveal: () => play('reveal'),
  coin: () => play('coin'),
  seasonChange(season) {
    const s = season === 'frost' ? 'winter' : season;
    play('season', `season_${SEASONS.includes(s) ? s : 'summer'}`);
  },
  bow: () => play('bow'),
  sword: () => play('sword'),
  wolfBite: () => play('wolfBite'),
  wolfHowl: () => play('wolfHowl'),
  wolfPackHowl: () => play('wolfPackHowl'),
  denCollapse: () => play('denCollapse'),
  spawn: () => play('spawn'),
  death: () => play('death'),
  crumble: () => play('crumble'),
  victory: () => play('victory'),
  defeat: () => play('defeat'),
  clash: () => play('clash'),
  shield: () => play('shield'),
  volley: () => play('volley'),
  warcry: () => play('warcry'),
  horn: () => play('horn'),
  spear: () => play('spear'),             // mızrak saplandı ve patladı
  banner: () => play('banner'),           // sancak dikildi
  doom: () => play('doom'),               // Kıyamet Darbesi: üç dalga tek kayıtta
  doomCharge: () => play('doomCharge'),   // ultinin 1,1 sn'lik hazırlığı
  quake: () => play('quake', index?.sfx?.quake ? 'quake' : 'crumble'),       // Yer Sarsan Darbe: gövde, yarılan toprak, dökülen parça
  breach: () => play('breach', index?.sfx?.breach ? 'breach' : 'attack'),    // Yarma: yarım saniye süren toprak, sonunda yığılma
  slam: () => play('slam', index?.sfx?.slam ? 'slam' : 'shield'),            // komutanın kalkanı yere vurdu
  heavy: () => play('heavy'),             // komutanın ağır vuruşu: kısık, tok
};

// Tarayıcılar sesi ancak bir kullanıcı hareketinden sonra açar. Yalnız belirli düğmelere bağlı kalmasın:
// sayfadaki İLK dokunuş / tıklama / tuş (haritaya tıklama, kamera sürükleme dahil) sesi ve müziği başlatır.
if (typeof window !== 'undefined') {
  const firstGesture = () => {
    unlockAudio();
    if (ctx && ctx.state === 'running') {
      for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.removeEventListener(ev, firstGesture, true);
    }
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, firstGesture, true);
}
