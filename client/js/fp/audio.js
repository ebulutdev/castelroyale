// Komutan gözü: konumsal ses. Dinleyici = kamera.
//
//   tek seferlik ses ─ ses düzeyi ─ mesafe süzgeci ─ PannerNode ──┬─ dünya ─ ulti kısması ─ dünya süzgeci ─┐
//   kendi sesin ────── ses düzeyi ─ sağ/sol ──────────────────────┼───────────────────────────────────────┼─ sıkıştırıcı ─ tavan ─ sfx.js ana çıkışı
//   ortam döngüleri ── ses düzeyi ─ (su ve savaş: süzgeç + PannerNode) ┘      açık alan yankısı ───────────┘
//
//  * Ses düğümleri bir kez kurulur (12 konumsal + 6 kendi + 7 döngü = en çok 25 eşzamanlı ses). Çalan her ses yalnız bir
//    AudioBufferSourceNode üretir, o da bitince bağlantısını bırakır.
//  * Yuva kalmayınca önemi × duyulurluğu en düşük ses kesilir (6 ms sönerek, çıtlamadan). Bir sesin kopya sınırı dolunca en
//    eskisi 60 ms'de söner.
//  * Aynı adın 60 ms içindeki tekrarı yeni ses açmaz: çalanı biraz yükseltir, daha yakınsa oraya taşır.
//  * Nal, mızrak, isabet, zırh, nefes gibi sesler ilk yüklemede iş parçacığında sentezlenir (audio_synth.js); ok, kılıç, nida,
//    kurt ve ortam kayıtları oyunun kendi dosyalarıdır (sfx.js üzerinden, aynı bellek).
//  * Yeteneklerin üç perdesi: hazırlık 'ability' anında, vuruş (kuyruğuyla) 'strike' anında, süren iz (kumaş, dağılan duvar) saatle.
//    Her yetenek sesi etiketlidir (kimlik + komutan): ret ve kesilme yalnız onun seslerini söndürür. Başkasınınki ham 'event'ten, konumsal.
import { fp, MODE, on } from './state.js';
import { lx2x, ly2z, LX, LY } from './coords.js';
import { loadPack } from './pack.js';
import { hypot, clamp, clamp01, lerp, noise2 } from './mathpool.js';
import { store } from '../store.js';
import { ULT_MAX } from './ability_contract.js';
import { fpCore, fpSamples, fpAmbient, setFpAudio, setSoundscape, isMuted } from '../sfx.js';

const SR = 44100;
const N_WORLD = 12, N_SELF = 6;
const MERGE_SEC = 0.06;
const REF = 2.5;                 // m: bu yakınlıkta tam ses
const SILENT = 0.012;            // bundan kısık gelecek ses hiç çalınmaz
const DEAF = 90;                 // m: ötesindeki ok ve kılıç işlenmez (sesi -30 dB'in altında, uğultudaki payı sıfıra yakın)

/** Sentez sesleri: { ad: [AudioBuffer], speedWind: [AudioBuffer], echo: [sol, sağ örnekler] } */
export function synthBank() {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./audio_synth.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      w.terminate();
      for (const name in data) if (name !== 'echo') data[name] = data[name].map((x) => {
        const b = new AudioBuffer({ length: x.length, sampleRate: SR });
        b.copyToChannel(x, 0);
        return b;
      });
      ok(data);
    };
    w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'ses sentezi başlamadı')); };
  });
}

// ================================================================ ses masası

/** ad: [düzey, aynı anda en çok, önem 0..1, duyulma (REF çarpanı: büyük = uzaktan duyulur)] */
const MIX = {
  whoosh: [0.5, 2, 0.8], whooshHeavy: [0.6, 1, 0.9], hitFlesh: [0.75, 3, 0.9], hitMetal: [0.62, 3, 0.9], hitWood: [0.7, 3, 0.85], hitStone: [0.7, 3, 0.85],
  block: [0.85, 2, 1], parry: [0.62, 1, 1], armor: [0.2, 2, 0.35], bodyHit: [0.85, 2, 1], fall: [0.4, 2, 0.45], boom: [0.9, 2, 0.8, 2.5],
  breathIn: [0.3, 1, 0.5], breathOut: [0.32, 1, 0.5], heart: [0.75, 1, 0.95], snort: [0.34, 1, 0.4, 0.8], dive: [0.5, 1, 1],
  whiz: [0.6, 2, 0.85], arrowHit: [0.5, 2, 0.5], feet: [0.24, 2, 0.15, 0.7], snap: [0.75, 1, 0.8], bird: [0.16, 2, 0.1, 2], cricket: [0.1, 2, 0.05, 2], owl: [0.3, 1, 0.1, 3],
  // oyunun kendi kayıtları (tepeleri ~0,3: düzeyler buna göre)
  bow: [1.1, 2, 0.45], clash: [1.5, 3, 0.55], shield: [1.6, 2, 0.5], grunt: [1.3, 2, 0.45], death: [1.7, 2, 0.6], warcry: [2.2, 2, 0.95, 2.5], horn: [0.5, 1, 0.9, 4],
  // yetenekler (hornCall: boru kaydı, iki notası üst üste binebilsin diye ayrı ad)
  gasp: [0.5, 1, 0.8], roarWave: [0.95, 2, 1, 4], scrape: [0.55, 1, 0.8], wallClose: [0.95, 2, 1, 2.5], wallOpen: [0.5, 1, 0.6, 1.5], ping: [0.3, 2, 0.4],
  kalkanVur: [0.95, 2, 1, 2.5], kalkanOk: [0.72, 3, 0.75, 1.2], kalkanDarbe: [0.85, 3, 0.9, 1.5], muhur: [0.5, 3, 0.7], gerilim: [0.5, 1, 0.8],
  hornCall: [0.85, 2, 1, 4], gallop: [0.75, 2, 0.95, 1.5], coneWind: [0.85, 2, 1, 2], quakeWind: [0.65, 2, 0.95, 2], quakeHit: [1.15, 2, 1, 4],
  spearCharge: [0.5, 2, 0.9, 2], spearThrow: [0.8, 2, 1, 2], spearHit: [1.1, 2, 1, 4], cloth: [0.55, 2, 0.8, 1.5], bannerPlant: [0.95, 2, 1, 2.5], flap: [0.32, 2, 0.25, 1.2],
  ultReady: [0.75, 1, 1], doomStorm: [0.95, 2, 1, 8], doomHit: [1.5, 2, 1, 8],
  crumble: [1.8, 2, 0.75, 2.5], wolfBite: [1.5, 2, 0.7], wolfHowl: [1.3, 1, 0.7, 5], wolfPackHowl: [1.4, 1, 0.75, 5], denCollapse: [1.6, 1, 0.8, 3], deny: [0.7, 1, 0.6],
};
for (const [k, v] of [['grass', 0.5], ['dirt', 0.5], ['wood', 0.5], ['stone', 0.62], ['ice', 0.58], ['snow', 0.42], ['wet', 0.44]]) MIX['hoof_' + k] = [v, 3, 0.55];
export const FILES = ['bow', 'clash', 'shield', 'grunt', 'death', 'warcry', 'horn', 'crumble', 'wolfBite', 'wolfHowl', 'wolfPackHowl', 'denCollapse', 'deny'];

/** Bitince kendini bırakır (paylaşılan işlev: ses başına kapanış yok) */
function ended() {
  const v = this.voice;
  this.onended = null;
  this.disconnect();
  if (v.src === this) v.src = null;
  v.desk.live--;
}

/** Ses masası. ac: AudioContext ya da OfflineAudioContext (ölçüm). bank: synthBank() + oyunun kayıtları */
export function createDesk(ac, out, bank) {
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };

  const tail = ac.createWaveShaper();              // tavan: ne gelirse gelsin 0,92'yi aşamaz
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.55 ? a : 0.55 + 0.37 * Math.tanh((a - 0.55) / 0.37)); }
  tail.curve = curve;
  const tailIn = gain(0.5, tail);                  // eğri -2..2 aralığını kapsar
  const main = gain(0, out);                       // modun genel düzeyi: girişte açılır, çıkışta kapanır
  tail.connect(main);
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -15; comp.knee.value = 14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  comp.connect(tailIn);
  const pre = gain(0.62, comp);                    // sıkıştırıcının kendi yükseltmesini karşılar

  const hush = ac.createBiquadFilter();            // darbe alınca / canı azalınca dünya boğuklaşır
  hush.type = 'lowpass'; hush.frequency.value = 20000; hush.Q.value = 0.3;
  hush.connect(pre);
  const duck = gain(1, hush);                      // ulti vuruşundan önceki sessizlik; dip()'ten ayrı düğüm: savuşturma onu bozamaz
  const world = gain(1, duck), self = gain(1, pre);
  bank.hornCall = bank.horn;
  const echo = ac.createConvolver();
  // Yankı düğümü bağlamın hızını şart koşar: aynı örnekler o hızla etiketlenir (48 kHz'te ~%8 kısa, duyulmaz)
  const ir = new AudioBuffer({ length: bank.echo[0].length, sampleRate: ac.sampleRate, numberOfChannels: 2 });
  bank.echo.forEach((x, c) => ir.copyToChannel(x, c));
  echo.buffer = ir;
  echo.connect(gain(0.5, duck));
  const wet = gain(1, echo);

  const desk = { ac, live: 0, played: 0, merged: 0, stolen: 0, culled: 0, peakLive: 0, lx: 0, ly: 0, lz: 0, loops: new Map(), tag: '', who: null };   // tag, who: şimdi başlayan sesin sahibi (cut)
  const voices = [];
  const panner = () => {
    const p = ac.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = REF; p.rolloffFactor = 1; p.maxDistance = 200;
    return p;
  };
  for (let i = 0; i < N_WORLD + N_SELF; i++) {
    const v = { desk, world: i < N_WORLD, src: null, name: '', tag: '', who: null, at: -1, end: 0, score: 0, level: 0, bumps: 0, d: 0, gain: gain(0), lp: null, pan: null, send: null };
    if (v.world) {
      v.lp = ac.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.Q.value = 0.4;
      v.pan = panner();
      v.gain.connect(v.lp).connect(v.pan).connect(world);
      v.send = gain(0, wet);
      v.pan.connect(v.send);
    } else {
      v.pan = ac.createStereoPanner();
      v.gain.connect(v.pan).connect(self);
      v.gain.connect(gain(0.05, wet));
    }
    voices.push(v);
  }

  const last = {};                                 // ad -> son çalınan varyant
  for (const k in MIX) last[k] = -1;

  function place(p, x, y, z) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }

  function fade(v, sec) {
    const g = v.gain.gain, t = ac.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(v.at > t ? 0 : g.value, t);   // henüz başlamamış ses hiç duyulmaz
    g.linearRampToValueAtTime(0, t + sec);
    v.src.stop(t + sec);
    v.end = t + sec;
  }

  function start(v, name, level, score, rate, delay) {
    const list = bank[name], now = ac.currentTime;
    let k = Math.floor(Math.random() * list.length);
    if (k === last[name] && list.length > 1) k = (k + 1) % list.length;
    last[name] = k;
    let t = now + delay;
    const g = v.gain.gain;
    if (v.src && v.end > now) {                    // yuva dolu: çalanı 6 ms'de söndür, yenisi ardından
      fade(v, 0.006);
      t = Math.max(t, now + 0.007);
      desk.stolen++;
    } else g.cancelScheduledValues(0);
    g.setValueAtTime(level, t);
    const src = ac.createBufferSource();
    src.buffer = list[k];
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    src.connect(v.gain);
    src.voice = v;
    src.onended = ended;
    src.start(t);
    v.src = src; v.name = name; v.tag = desk.tag; v.who = desk.who; v.at = t; v.end = t + list[k].duration / src.playbackRate.value;
    v.score = score; v.level = level; v.bumps = 0;
    desk.played++;
    if (++desk.live > desk.peakLive) desk.peakLive = desk.live;
    return true;
  }

  /** Uygun yuva: boş olan, yoksa yenisinden önemsizi. Aynı sesin sınırı doluysa kendi en eskisi (vuruş anı geçmişse) yer açar. */
  function pick(isWorld, name, score, max, t) {
    const now = ac.currentTime;
    let free = null, worst = null, oldest = null, same = 0;
    for (let i = isWorld ? 0 : N_WORLD, n = isWorld ? N_WORLD : voices.length; i < n; i++) {
      const v = voices[i];
      if (!v.src || v.end <= now) { free = v; continue; }
      if (v.name === name) {
        same++;
        if (Math.abs(t - v.at) < MERGE_SEC) return v;   // birleşecek
        if (!oldest || v.at < oldest.at) oldest = v;
      }
      // sonuna yaklaşan ses daha kolay kesilir
      const s = v.score * (0.35 + 0.65 * clamp01((v.end - now) / 0.4));
      if (!worst || s < worst.s) { worst = v; v.s = s; }
    }
    if (same >= max) {
      if (oldest.score > score * 1.4 || now - oldest.at < 0.1) return null;
      if (!free) return oldest;
      fade(oldest, 0.06);                          // boş yuva varken eskisi kesilmez, söner
    }
    if (free) return free;
    return worst && worst.s < score ? worst : null;
  }

  function merge(v, level) {
    desk.merged++;
    if (v.bumps++ > 2) return;
    v.level = Math.max(v.level, level) * 1.12;
    const g = v.gain.gain, now = ac.currentTime;
    g.setTargetAtTime(v.level, Math.max(now, v.at), 0.008);
  }

  /** Dünyadaki bir noktada çal. vol 0..1, delay sn */
  desk.play = (name, x, y, z, vol = 1, rate = 1, delay = 0) => {
    const M = MIX[name];
    if (!bank[name]?.length || !(vol > 0)) return false;
    const reach = M[3] || 1, d = hypot(x - desk.lx, y - desk.ly, z - desk.lz);
    // reach: kaynağın gücü. Panner 1/d ile kısar; güçlü kaynak uzakta daha az kaybeder
    const boost = Math.min(reach, Math.max(1, d / REF)), near = REF / Math.max(REF, d), level = M[0] * vol * boost;
    const heard = level * near;
    if (heard < SILENT) { desk.culled++; return false; }
    const score = M[2] * (0.3 + heard), t = ac.currentTime + delay + d / 340;
    const v = pick(true, name, score, M[1], t);
    if (!v) { desk.culled++; return false; }
    if (v.src && v.end > ac.currentTime && v.name === name && Math.abs(t - v.at) < MERGE_SEC) {
      if (d < v.d) { place(v.pan, x, y, z); v.d = d; }
      merge(v, level);
      return true;
    }
    v.d = d;
    place(v.pan, x, y, z);
    v.lp.frequency.value = clamp(17000 * Math.exp(-d / (16 * reach)), 650, 17000);   // hava tizleri yutar
    v.send.gain.value = 0.12 + 0.5 * clamp01(d / 45);                                 // uzak ses daha yankılı
    return start(v, name, level, score, rate, delay + d / 340);
  };

  /** Oyuncunun kendi sesi (konumsuz). pan -1..1 */
  desk.own = (name, vol = 1, pan = 0, rate = 1, delay = 0) => {
    const M = MIX[name];
    if (!bank[name]?.length || !(vol > 0)) return false;
    const level = M[0] * vol, score = M[2] * (0.3 + level), t = ac.currentTime + delay;
    const v = pick(false, name, score, M[1], t);
    if (!v) { desk.culled++; return false; }
    if (v.src && v.end > ac.currentTime && v.name === name && Math.abs(t - v.at) < MERGE_SEC) { merge(v, level); return true; }
    v.pan.pan.value = pan;
    return start(v, name, level, score, rate, delay);
  };

  /** Bir yeteneğin süren ve bekleyen bütün seslerini söndür (ret, kesilme, vuruşta hazırlığın bitmesi) */
  desk.cut = (tag, who, sec = 0.09) => {
    const now = ac.currentTime;
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i];
      if (v.src && v.tag === tag && v.who === who && v.end > now + sec) { fade(v, sec); v.tag = ''; }
    }
  };

  const L = ac.listener;
  desk.listen = (x, y, z, fx, fy, fz, ux, uy, uz) => {
    desk.lx = x; desk.ly = y; desk.lz = z;
    if (L.positionX) {
      L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z;
      L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz;
      L.upX.value = ux; L.upY.value = uy; L.upZ.value = uz;
    } else { L.setPosition(x, y, z); L.setOrientation(fx, fy, fz, ux, uy, uz); }
  };

  /** Ortam döngüsü. positional ise desk.moveLoop ile taşınır. Hedef 0 iken kaynak yoktur, düğümler durur. */
  desk.addLoop = (name, positional = false, to = world) => {
    const l = { desk, buffer: null, src: null, gain: gain(0), lp: null, pan: null, quiet: 0 };
    if (positional) {
      l.lp = ac.createBiquadFilter(); l.lp.type = 'lowpass'; l.lp.frequency.value = 16000; l.lp.Q.value = 0.4;
      l.pan = panner(); l.pan.rolloffFactor = 0;
      l.gain.connect(l.lp).connect(l.pan).connect(world);
    } else l.gain.connect(to);
    desk.loops.set(name, l);
    return l;
  };
  desk.self = self;
  desk.moveLoop = (l, x, y, z) => place(l.pan, x, y, z);
  desk.setLoop = (l, target, sec = 0.6, rate = 1) => {
    const now = ac.currentTime;
    if (!l.src) {
      if (target < 0.004 || !l.buffer) return;
      l.src = ac.createBufferSource();
      l.src.buffer = l.buffer; l.src.loop = true;
      l.src.connect(l.gain);
      l.src.voice = l; l.src.onended = ended;
      l.src.start(now, Math.random() * l.buffer.duration);
      desk.live++;
    }
    l.src.playbackRate.setTargetAtTime(rate, now, 0.3);
    l.gain.gain.setTargetAtTime(target, now, sec);
    if (target > 0.004) l.quiet = now;
    else if (now - l.quiet > sec * 6 + 0.5) stopLoop(l, now);
  };
  function stopLoop(l, t) {
    if (!l.src) return;
    l.src.stop(t);
    l.src = null;
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setValueAtTime(0, t);
  }

  /** Dünyayı kısa süre kıs: savuşturma çınlaması öne çıksın */
  desk.dip = (to, sec) => {
    const g = world.gain, t = ac.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, 0.01);
    g.setTargetAtTime(1, t + 0.08, sec / 3);
  };
  /** Ulti vuruşundan 0,2 sn önce savaş susar. Bütün eğri baştan yazılır: vuruş hiç gelmese de kısmadan 0,4 sn sonra ses tamdır.
   *  wait: vuruşa kalan sn */
  desk.duck = (wait) => {
    const g = duck.gain, t = ac.currentTime, a = t + Math.max(0, wait - 0.2);
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1, Math.max(t + 0.001, a));
    g.linearRampToValueAtTime(0.12, a + 0.1);
    g.setValueAtTime(0.12, a + 0.3);
    g.linearRampToValueAtTime(1, a + 0.4);
  };
  /** Kısmayı hemen bitir: vuruşta 12 ms, iptalde daha yumuşak */
  desk.unduck = (sec) => {
    const g = duck.gain, t = ac.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1, t + sec);
  };
  desk.duckGain = duck.gain;                       // ölçüm için
  /** Kulak tıkanması: hz'e inip sec içinde floor'a döner */
  desk.muffle = (hz, sec, floor) => {
    const f = hush.frequency, t = ac.currentTime;
    f.cancelScheduledValues(t);
    if (hz) f.setTargetAtTime(hz, t, 0.012);
    f.setTargetAtTime(floor, t + (hz ? 0.09 : 0), sec / 3);
  };
  desk.open = (sec) => {
    const t = ac.currentTime;
    main.gain.cancelScheduledValues(t);
    main.gain.setValueAtTime(0, t);
    main.gain.linearRampToValueAtTime(1, t + sec);
    world.gain.cancelScheduledValues(0); world.gain.value = 1;
    duck.gain.cancelScheduledValues(0); duck.gain.value = 1;
    hush.frequency.cancelScheduledValues(0); hush.frequency.value = 20000;
  };
  /** Bir karede sus: 6 ms'de söner, bütün kaynaklar durur */
  desk.close = () => {
    const t = ac.currentTime, g = main.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + 0.006);
    for (const v of voices) if (v.src) { v.src.stop(t + 0.008); v.end = 0; }
    for (const l of desk.loops.values()) stopLoop(l, t + 0.008);
  };
  /** Ekonomi profilinde kulak modeli yerine basit sağ/sol, yankısız */
  desk.setQuality = (full) => {
    const model = full ? 'HRTF' : 'equalpower';
    if (desk.model === model) return;
    desk.model = model;
    for (const v of voices) if (v.world) v.pan.panningModel = model;
    for (const l of desk.loops.values()) if (l.pan) l.pan.panningModel = model;
    wet.disconnect();
    if (full) wet.connect(echo);
  };
  desk.output = main;
  return desk;
}

// ================================================================ modül

const WIND = { spring: 'wind_soft', summer: 'wind_warm', autumn: 'wind_gusty', frost: 'wind_cold', winter: 'wind_cold' };
const MOUNTED = { knight: 1, commander: 1 }, ARMORED = { knight: 1, paladin: 1, commander: 1 }, WOLF = { wolf: 1, wolf_alpha: 1 }, STONE = { 2: 1, 99: 1 };   // STONE: yapı kodu (taş sur, kale)
const scape = { season: 'spring', progress: 0, night: 0, zoom: 0.5, inMatch: true, coast: 0, finale: false, war: 0 };   // setSoundscape'e hep aynı nesne

let core = null, desk = null;      // sayfa boyunca bir kez kurulur; maçlar arasında yaşar
let building = null;
let map = null, raw = null;        // yükseklik haritası (su nerede?)
let live = false;                  // birinci şahıstayız ve ses açık
const offs = [];
const L = {};                      // döngüler: windA, windB, rain, sea, battle, speed, hum (omuzdaki mızrak)
let windName = '', windFlip = false;

// zamanlayıcılar (fp.now, ms)
let tickAt = 0, waterAt = 0, breathAt = 0, heartAt = 0, armorAt = 0, snortAt = 0, natureAt = 0, crowdAt = 0;
let inhale = false, pantUntil = 0, lowHp = false;
// Ondalıklı değerler tek nesnenin alanlarında: modül değişkeni olsalar her yazış bellek ayırırdı (savaşta saniyede ~200 olay)
const A = {
  heat: 0.1, hx: 0.1, hz: 0.1,     // savaş yoğunluğu ve ağırlık merkezi
  din: 0.1,                        // yakındaki savaşın gürültüsü 0..1: müziği gerer, kuşları susturur
  water: 0.1, wx: 0.1, wz: 0.1,    // su yakınlığı 0..1 ve en yakın su noktası
  sx: 0.1, sz: 0.1,                // deniz sesinin yeri: en yakın noktayı yumuşak izler
};
const castles = new Float32Array(32);
let nCastles = 0;

async function build() {
  core = fpCore();
  if (!core) return;
  const [bank, ...files] = await Promise.all([synthBank(), ...FILES.map(fpSamples)]);
  FILES.forEach((n, i) => { bank[n] = files[i]; });
  desk = createDesk(core.ac, core.out, bank);
  for (const n of ['windA', 'windB', 'rain', 'speed']) L[n] = desk.addLoop(n);
  for (const n of ['sea', 'battle']) L[n] = desk.addLoop(n, true);
  L.speed.buffer = bank.speedWind[0];
  L.hum = desk.addLoop('hum', false, desk.self);
  L.hum.buffer = bank.spearHum[0];
}

/** Kayıt gerektiğinde bir kez yüklenir (48 sn'lik döngüler çözülünce büyüktür) */
const asked = new Map();
function need(loop, name) {
  if (asked.get(loop) === name) return;
  asked.set(loop, name);
  fpAmbient(name).then((b) => { if (asked.get(loop) === name) loop.buffer = b; });
}

const groundY = (ctx, x, z) => (ctx.ground ? ctx.ground.height(x, z) : 0);

/** Ham arazi yüksekliği (köprüsüz, buzsuz); harita dışı deniz */
function terrain(x, z) {
  if (!raw) return 0;
  const i = Math.round((x - map.x0) / (map.x1 - map.x0) * (map.cols - 1)), j = Math.round((z - map.z0) / (map.z1 - map.z0) * (map.rows - 1));
  return i < 0 || j < 0 || i >= map.cols || j >= map.rows ? -9 : raw[j * map.cols + i] / map.hScale;
}
const isWater = (x, z) => raw !== null && terrain(x, z) < map.waterY - 0.03;

function surface(ctx, x, z) {
  if (isWater(x, z)) return groundY(ctx, x, z) > map.waterY + 0.3 || !store.lakesFrozen ? 'hoof_wood' : 'hoof_ice';
  for (let i = 0; i < nCastles; i++) if (hypot(castles[i * 2] - x, castles[i * 2 + 1] - z) < 3.2) return 'hoof_stone';
  if (ctx.season === 'winter' || ctx.season === 'frost') return 'hoof_snow';
  if (raw && terrain(x, z) < map.waterY + 0.22) return 'hoof_wet';
  const bare = noise2(x * 0.16, z * 0.16) > (ctx.season === 'spring' ? 0.66 : 0.52);
  return bare ? (fp.env.rain > 0.4 ? 'hoof_wet' : 'hoof_dirt') : 'hoof_grass';
}

/** Çevredeki savaş olayı: uğultuyu besler */
function stir(x, z, w) {
  const near = 1 - hypot(x - fp.p.x, z - fp.p.z) / 110;
  if (near <= 0) return;
  w *= near;
  A.heat = Math.min(14, A.heat + w);
  const k = Math.min(1, w / (A.heat + 0.01) * 1.5);
  A.hx = lerp(A.hx, x, k); A.hz = lerp(A.hz, z, k);
}

function findWater() {
  const px = fp.p.x, pz = fp.p.z;
  let best = 1e9, n = 0;
  for (let a = 0; a < 16; a++) {
    const c = Math.cos(a * Math.PI / 8), s = Math.sin(a * Math.PI / 8);
    for (let k = 1; k <= 8; k++) {
      const d = k * 3, x = px + c * d, z = pz + s * d;
      if (!isWater(x, z)) continue;
      n++;
      if (d < best) { best = d; A.wx = x; A.wz = z; }
    }
  }
  A.water = best > 24 ? 0 : clamp01(1 - best / 27) * clamp01(0.3 + n / 45);
}

// ---------------------------------------------------------------- olaylar

let C = null;                      // ctx (olay dinleyicileri için)

// ---- yetenekler
const WIND_SEC = { quake: 0.35, spear: 0.3, banner: 0.3, doom: 1.1 };      // hazırlık kayıtlarının tepe anı
let humAt = 0;                     // mızrak omuza alındı (fp.now); 0: uğultu yok
let ultWas = -1;                   // göstergenin son hâli; -1: girişten sonra ilk okuma ses çıkarmaz
let pingAt = 0;
const flags = [];                  // dikili sancaklar: sabit yuvalar
for (let i = 0; i < 8; i++) flags.push({ until: 0, next: 0, x: 0, y: 0, z: 0 });

/** Hazırlık kaydı, vuruşa kalan süreye (sn) oturtulur */
const fit = (id, left) => (left > 0 ? clamp(WIND_SEC[id] / left, 0.7, 1.6) : 1);
const claim = (id, who) => { desk.tag = id; desk.who = who; };
const release = () => { desk.tag = ''; desk.who = null; };

function humOff() {
  if (!humAt) return;
  humAt = 0;
  desk.setLoop(L.hum, 0, 0.04);
}

/** Kendi hazırlığımız bitti: ret, vazgeçme ya da kesilme */
function dropCast(id) {
  desk.cut(id, fp.heroId, 0.09);
  if (id === 'spear') humOff();
  if (id === 'doom') desk.unduck(0.12);
}

const OWN_START = {
  warcry() { desk.own('gasp', 1); desk.own('armor', 0.8, 0.1); },
  shieldwall() { desk.own('scrape', 1, -0.15); desk.own('armor', 0.9, -0.1, 0.9); },
  quake(left) { desk.own('quakeWind', 1, 0, fit('quake', left)); desk.own('gasp', 0.7, 0, 0.85); },
  rally() { desk.own('gasp', 0.9, 0, 1.1); desk.own('hornCall', 0.9, 0, 0.9, 0.1); },
  breach() { desk.own('gallop', 1); desk.own('snort', 1, 0, 1.25); },
  spear(left) { desk.own('spearCharge', 1, 0.15, fit('spear', left)); desk.own('armor', 0.7, 0.2); humAt = fp.now; },
  banner(left) { desk.own('cloth', 1, 0.1, fit('banner', left)); desk.own('armor', 0.6, 0.1, 0.9); },
  doom(left) { desk.own('doomStorm', 1, 0, fit('doom', left)); desk.own('snort', 1, 0, 0.8); desk.own('gasp', 0.8, 0, 0.7, left * 0.5); desk.duck(left); },
};
const OWN_HIT = {
  warcry() { desk.own('warcry', 1, 0, 0.92); desk.own('roarWave', 1); },
  shieldwall() { desk.own('wallClose', 1); desk.own('grunt', 0.7, 0, 0.85, 0.05); },
  quake() { desk.own('quakeHit', 1); desk.own('grunt', 0.9, 0, 0.8); },
  rally() { desk.own('hornCall', 1, 0, 1.2, 0.12); desk.own('roarWave', 0.45, 0, 0.85); },
  breach() { desk.own('coneWind', 1); desk.own('grunt', 0.8, 0, 0.9, 0.06); },
  spear(s) { desk.play('spearHit', s.x, groundY(C, s.x, s.z) + 0.5, s.z); },
  banner() { desk.own('bannerPlant', 1, 0.1); },
  doom() { desk.unduck(0.012); desk.own('doomHit', 1); desk.own('grunt', 0.9, 0, 0.72); },
};

/** Süren izler: sancağın seyrek şaklaması; gösterge ve uğultunun bekçiliği */
function trails() {
  const now = fp.now, c = fp.c;
  if (ultWas >= 0 && ultWas < ULT_MAX && c.ult >= ULT_MAX) desk.own('ultReady', 1);
  ultWas = c.ult;
  // Bırakma olayı kaçsa bile uğultu asılı kalmaz: nişan bittiyse susar
  if (humAt && now - humAt > 150) {
    if (c.cast.id === 'spear' && c.cast.aiming) desk.setLoop(L.hum, 0.3, 0.12);
    else humOff();
  }
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    if (f.until && now >= f.next) {
      if (now >= f.until) f.until = 0;
      else { f.next = now + 700 + Math.random() * 1300; desk.play('flap', f.x, f.y, f.z, 0.6 + Math.random() * 0.4, 0.9 + Math.random() * 0.2); }
    }
  }
}

/** Boş (yoksa bitişi en yakın) yuva */
function slot(list, key) {
  let s = list[0];
  for (let i = 1; i < list.length; i++) if (list[i][key] < s[key]) s = list[i];
  return s;
}
/** Aynı yerdeki dikili sancağın yuvası; yoksa null */
function flagAt(x, z) {
  for (let i = 0; i < flags.length; i++) if (flags[i].until && hypot(flags[i].x - x, flags[i].z - z) < 0.5) return flags[i];
  return null;
}
function raiseFlag(wx, wy, ms) {
  const x = lx2x(wx), z = ly2z(wy), f = flagAt(x, z) || slot(flags, 'until');
  f.until = fp.now + ms; f.next = fp.now + 1400;
  f.x = x; f.z = z; f.y = groundY(C, x, z) + 2.4;
}
/** Dikilişini görmediğimiz sancak (göze sonradan girildi) da şaklar */
function syncFlags(st) {
  for (const pid in st.players) {
    const s = st.players[pid].heroes?.commander?.std;
    if (s && s.until - st.elapsed > 1.5 && !flagAt(lx2x(s.x), ly2z(s.y))) raiseFlag(s.x, s.y, realMs(s.until - st.elapsed));
  }
}
const realMs = (sec) => sec * 1000 / (store.timeScale || 1);

const HANDLERS = {
  mode(m) {
    if (m === MODE.ENTERING) desk.own('dive', 0.9);
    else if (m === MODE.FPS) { desk.own('armor', 1, 0.1); desk.own('snort', 0.8, 0, 1, 0.35); }
  },
  step(s) {
    const p = fp.p, run = !!s?.run, foot = s?.foot || 0;
    desk.own(surface(C, p.x, p.z), (run ? 0.85 : 0.5) * (0.88 + 0.12 * (foot & 1)), foot & 1 ? 0.16 : -0.16, run ? 1.03 : 0.97);
    if (fp.now >= armorAt) { armorAt = fp.now + (run ? 260 : 520); desk.own('armor', run ? 0.75 : 0.4, foot & 1 ? 0.2 : -0.2); }
  },
  swing(step) {
    const heavy = step === 4;
    // ıslığın tepesi mızrağın vurduğu ana denk gelsin
    const wait = Math.max(0, (fp.c.swingHitAt - fp.now) / 1000 - (heavy ? 0.27 : 0.17));
    desk.own(heavy ? 'whooshHeavy' : 'whoosh', heavy ? 1 : 0.8 + step * 0.07, step === 2 ? -0.15 : 0.2, heavy ? 1 : 1.12 - step * 0.05, Math.min(0.5, wait));
    if (heavy || (step === 3 && Math.random() < 0.6)) desk.own('grunt', 0.75, 0, 0.88, Math.min(0.5, wait));
  },
  hit(h) {
    const r = h.heavy ? 0.9 : 1;
    if (h.kind === 'u') {
      const hard = ARMORED[unitKind(h.id)];
      desk.play(hard ? 'hitMetal' : 'hitFlesh', h.x, h.y, h.z, 1, r);
      if (hard) desk.play('hitFlesh', h.x, h.y, h.z, 0.55, r);
    } else desk.play(h.kind === 'd' || STONE[structCode(h.id)] ? 'hitStone' : 'hitWood', h.x, h.y, h.z, 1, r);
    if (h.heavy) desk.own('bodyHit', 0.55, 0, 0.85);
    stir(h.x, h.z, 0.8);
  },
  kill() { desk.own('heart', 0.8, 0, 0.9, 0.03); },
  hurt(h) {
    const p = fp.p, f = clamp01((h.dmg || 0) / (p.maxHp * 0.12));
    desk.own('bodyHit', 0.6 + 0.4 * f);
    desk.play('hitMetal', p.x + h.dirX * 1.2, p.y + p.eye - 0.3, p.z + h.dirZ * 1.2, 0.5 + 0.4 * f);
    if (Math.random() < 0.35 + 0.5 * f) desk.own('grunt', 0.7 + 0.3 * f, 0, 0.95, 0.03);
    if (f > 0.6) desk.muffle(750, 0.9, lowHp ? 5200 : 20000);
    stir(p.x, p.z, 0.8);
  },
  block(b) { desk.play('block', b.x, b.y, b.z); desk.own('armor', 0.8, -0.2); },
  parry(b) {
    desk.play('parry', b.x, b.y, b.z);
    desk.own('bodyHit', 0.35, -0.1, 1.2);
    desk.dip(0.4, 0.7);
  },
  exhausted() { pantUntil = fp.now + 4500; breathAt = 0; inhale = false; },
  // Kendi yeteneğimiz: hazırlık basıldığı karede, vuruş 'strike' anında (vfx.js)
  ability(a) {
    claim(a.id, fp.heroId);
    OWN_START[a.id]?.(fp.c.cast.id === a.id ? Math.max(0, fp.c.cast.wind - (fp.now - fp.c.cast.at) / 1000) : WIND_SEC[a.id] || 0);
    release();
  },
  abilityThrow() {
    const c = fp.c.cast, wait = c.id === 'spear' ? clamp(c.wind - (fp.now - c.at) / 1000, 0, 0.5) : 0;      // erken bırakıldıysa kaldırış bitsin
    humOff();
    claim('spear', fp.heroId);
    desk.own('spearThrow', 1, 0.1, 1, wait); desk.own('grunt', 0.7, 0, 1, wait);
    release();
  },
  strike(s) {
    if (s.id !== 'breach' && s.id !== 'spear' && s.id !== 'rally') desk.cut(s.id, fp.heroId, 0.05);       // hazırlık vuruşun altında söner
    if (s.id === 'spear') humOff();
    claim(s.id, fp.heroId);
    OWN_HIT[s.id]?.(s);
    release();
    stir(fp.p.x, fp.p.z, 1);
  },
  // Kalkan Duvarı'nın gerçek eşyası (vfx_kalkan.js): kalkan yere indiği, ok saplandığı karede
  kalkan(k) {
    const g = clamp(k.k || 1, 0.2, 1.3);
    if (k.tur === 'vur') { if (k.own) desk.own('kalkanVur', g); else desk.play('kalkanVur', k.x, k.y, k.z, g); }
    else if (k.tur === 'ok') desk.play('kalkanOk', k.x, k.y, k.z, g, 0.94 + Math.random() * 0.12);
    else if (k.tur === 'darbe') desk.play('kalkanDarbe', k.x, k.y, k.z, g, 0.94 + Math.random() * 0.12);
    else if (k.tur === 'sok') { if (k.own) desk.own('wallOpen', g); else desk.play('wallOpen', k.x, k.y, k.z, g); }
  },
  // Nişan ve mühür (vfx_isaret.js)
  isaret(k) {
    if (k.tur === 'nisan') desk.own('gerilim', 1, 0.12);
    else if (k.tur === 'muhur') desk.play('muhur', k.x, k.y, k.z, clamp(k.k || 1, 0.2, 1.2), 0.95 + Math.random() * 0.1);
    else if (k.tur === 'vazgec') desk.own('armor', 0.6, 0.1, 0.92);
  },
  castCancel(a) { dropCast(a.id); },
  armyOrder(o) {
    if (o.order === 'charge') { desk.own('horn', 0.95, 0, 1.12); desk.own('warcry', 0.72, 0, 1.04, 0.08); }
    else if (o.order === 'retreat') { desk.own('horn', 0.85, 0, 0.82); }
    else if (o.order === 'hold' || (o.order === 'follow' && o.following === false)) { desk.own('shield', 0.85, 0, 0.95); desk.own('armor', 0.7, 0, 0.95, 0.05); }
    else if (o.order === 'follow') { desk.own('horn', 0.9, 0, 1.06); desk.own('snort', 0.75, 0.1, 1.08, 0.08); }
    else { desk.own('horn', 0.82, 0, 1.02); desk.own('armor', 0.55, 0.1, 1, 0.08); }
  },
  denied(why, id) {
    if (id) dropCast(id);
    if (why || !id) desk.own('deny', 0.7);                                 // mızraktan vazgeçmek (neden boş) hata değildir
  },
  event(ev) {
    if (core.ac.state !== 'running') return;                              // sekme gizliyken birikip dönüşte patlamasın
    // Haritanın öbür ucundaki oklar ve kılıçlar duyulmaz: ondalıklı hesaba girmeden elenir (8'li maçta olayların çoğu). Kaya uzaktan da duyulur.
    if ((ev.type === 'proj' && ev.kind !== 'rock') || ev.type === 'melee') {
      const ox = fp.p.x * LX | 0, oy = fp.p.z * LY | 0, x = (ev.x1 | 0) - ox, y = (ev.y1 | 0) - oy;
      if (x > DEAF * LX || x < -DEAF * LX || y > DEAF * LY || y < -DEAF * LY) return;
    }
    WORLD[ev.type]?.(ev);
  },
};

function unitKind(id) {
  const us = store.units;
  if (us) for (let i = 0; i < us.length; i++) if (us[i].id === id) return us[i].t;
  return '';
}

function structCode(id) {
  const ss = store.structures;
  if (ss) for (let i = 0; i < ss.length; i++) if (ss[i].id === id) return ss[i].code;
  return 0;
}

/** (wx, wy) mantıksal konumda, yerden h yukarıda */
function at(name, wx0, wy0, h, vol, rate, delay) {
  const x = lx2x(wx0), z = ly2z(wy0);
  desk.play(name, x, groundY(C, x, z) + h, z, vol, rate, delay);
}
const mineIs = (id) => id === fp.heroId;

// Sunucunun ham olayları. Oyuncunun kendi vuruşu, bloğu ve narası yukarıda çalındı: burada atlanır.
const WORLD = {
  proj(e) {
    const x0 = lx2x(e.x0), z0 = ly2z(e.y0), x1 = lx2x(e.x1), z1 = ly2z(e.y1), dx = x1 - x0, dz = z1 - z0, d = hypot(dx, dz) || 1;
    const rock = e.kind === 'rock', T = rock ? clamp(d / 11, 0.45, 1.25) : clamp(d / 23, 0.16, 0.8), p = fp.p;   // uçuş süresi juice.js ile aynı
    stir(x0, z0, 0.35);
    if (rock) { at('hitWood', e.x0, e.y0, 1.8, 0.9, 0.7); at('boom', e.x1, e.y1, 0.2, 0.9, 1, T); return; }
    if (e.kind === 'fire') { at('whooshHeavy', e.x0, e.y0, 1.8, 0.6, 0.8); at('hitWood', e.x1, e.y1, 0.6, 0.6, 0.85, T); return; }
    at('bow', e.x0, e.y0, 1, 0.8, 1);
    if (hypot(x1 - p.x, z1 - p.z) > 0.8) at('arrowHit', e.x1, e.y1, 0.6, 0.8, 1, T);   // bana değen: hurt / block çalar
    // yanından geçen ok
    const u = clamp01(((p.x - x0) * dx + (p.z - z0) * dz) / (d * d)), cx = x0 + dx * u, cz = z0 + dz * u, miss = hypot(cx - p.x, cz - p.z);
    if (miss < 2.6 && u > 0.2) desk.play('whiz', cx, p.y + p.eye + 0.2, cz, 1 - miss / 4, 1, Math.max(0, T * u - 0.11));
  },
  melee(e) {
    const x = lx2x(e.x1), z = ly2z(e.y1), p = fp.p;
    stir(x, z, 0.6);
    if (mineIs(e.a) || mineIs(e.v) || (e.kind === 'commander' && e.o === store.myPlayerId) || hypot(x - p.x, z - p.z) < 0.6) return;
    if (WOLF[e.kind]) { at('wolfBite', e.x1, e.y1, 0.5, 0.9, 1); return; }
    const r = Math.random();
    at(r < 0.45 ? 'clash' : r < 0.7 ? 'shield' : ARMORED[e.kind] ? 'hitMetal' : 'hitFlesh', e.x1, e.y1, 0.7, r < 0.7 ? 0.85 : 0.6, 1);
    if (Math.random() < 0.14) at('grunt', e.x0, e.y0, 0.9, 0.6, 1.05, 0.05);
  },
  death(e) {
    const wolf = WOLF[e.kind];
    stir(lx2x(e.x), ly2z(e.y), 0.5);
    at(wolf ? 'wolfBite' : 'death', e.x, e.y, 0.7, 0.8, wolf ? 0.75 : 1);
    at('fall', e.x, e.y, 0.1, 1, MOUNTED[e.kind] ? 0.8 : 1, 0.28);
  },
  charge(e) { at('snort', e.x, e.y, 1.1, 1, 1.15); at('hitMetal', e.x, e.y, 0.8, 0.9, 0.85); stir(lx2x(e.x), ly2z(e.y), 1); },
  fpSwing(e) { if (!mineIs(e.unitId)) at(e.heavy ? 'whooshHeavy' : 'whoosh', e.x, e.y, 1.2, 0.9, 1); },
  block(e) { if (!mineIs(e.unitId)) at('block', e.x, e.y, 0.9, 0.9, 1); },
  parry(e) { if (!mineIs(e.unitId)) at('parry', e.x, e.y, 1, 0.9, 1); },
  // Yetenekler. Kendi komutanımızınki basışta ve 'strike'ta çalındı; burası ötekiler içindir (iz sesleri herkes için)
  cast(e) {
    if (mineIs(e.unitId)) return;
    const left = (e.ms || 0) / 1000;
    claim(e.ab, e.unitId);
    if (e.ab === 'doom') { at('doomStorm', e.x, e.y, 2, 1, fit('doom', left)); at('snort', e.x, e.y, 1.2, 1, 0.8); }
    else if (e.ab === 'quake') at('quakeWind', e.x, e.y, 1.4, 1, fit('quake', left));
    else if (e.ab === 'spear') { at('spearCharge', e.x, e.y, 1.8, 1, fit('spear', left)); at('spearThrow', e.x, e.y, 1.8, 1, 1, left); }
    else if (e.ab === 'banner') at('cloth', e.x, e.y, 1.6, 1, fit('banner', left));
    release();
  },
  castEnd(e) { if (!mineIs(e.unitId)) desk.cut(e.ab, e.unitId, 0.09); },
  warcry(e) { if (!mineIs(e.unitId)) { at('warcry', e.x, e.y, 1.4, 1, 1); at('roarWave', e.x, e.y, 1.2, 1, 1); stir(lx2x(e.x), ly2z(e.y), 1.5); } },
  rally(e) { if (!mineIs(e.unitId)) { at('hornCall', e.x, e.y, 1.4, 0.9, 0.9); at('hornCall', e.x, e.y, 1.4, 1, 1.2, 0.38); stir(lx2x(e.x), ly2z(e.y), 1.5); } },
  shieldwall(e) { if (!mineIs(e.unitId)) at('wallClose', e.x, e.y, 1.1, 1, 1); },      // inişi, vuruşu ve sökülüşü kalkanın kendisi çalar (HANDLERS.kalkan)
  quake(e) { if (!mineIs(e.unitId)) { desk.cut('quake', e.unitId, 0.05); at('quakeHit', e.x, e.y, 0.3, 1, 1); stir(lx2x(e.x), ly2z(e.y), 1.5); } },
  breach(e) { if (!mineIs(e.unitId)) { at('gallop', e.x, e.y, 0.2, 1, 1); at('coneWind', e.x, e.y, 1, 1, 1); at('snort', e.x, e.y, 1.2, 1, 1.2); } },
  spear(e) { if (!mineIs(e.unitId)) { at('spearHit', e.tx, e.ty, 0.5, 1, 1); stir(lx2x(e.tx), ly2z(e.ty), 1.5); } },
  banner(e) {
    if (!mineIs(e.unitId)) { desk.cut('banner', e.unitId, 0.05); at('bannerPlant', e.x, e.y, 0.6, 1, 1); }
    raiseFlag(e.x, e.y, realMs(e.dur || 10));
  },
  doom(e) { if (!mineIs(e.unitId)) { desk.cut('doom', e.unitId, 0.05); at('doomHit', e.x, e.y, 0.4, 1, 1); stir(lx2x(e.x), ly2z(e.y), 3); } },
  arrowBlock(e) { if (fp.now >= pingAt) { pingAt = fp.now + 160; at('ping', e.x, e.y, 0.9, 0.35, 1); } },      // çelik çınlaması; asıl saplanma sesi HANDLERS.kalkan'da
  structDestroyed(e) { at('boom', e.x, e.y, 0.6, 1, e.code === 99 ? 0.75 : 1); at('crumble', e.x, e.y, 0.6, 1, e.code === 99 ? 0.8 : 1, 0.05); stir(lx2x(e.x), ly2z(e.y), 2); },
  denDestroyed(e) { at('denCollapse', e.x, e.y, 0.6, 1, 1); },
  trapSnap(e) { at('snap', e.x, e.y, 0.1, 1, 1); at('wolfBite', e.x, e.y, 0.4, 1, 1.1, 0.06); },
  howl(e) { at(e.alpha ? 'wolfPackHowl' : 'wolfHowl', e.x, e.y, 0.8, 1, 1); },
  wolfRaid(e) { at('wolfPackHowl', e.denWx, e.denWy, 1, 1, 1); },
};

// ---------------------------------------------------------------- süreklilik

/** Saniyede ~7 kez: ortam döngüleri ve 2B ortamın (sessizce) güncel kalması */
function ambience(ctx, dt) {
  const p = fp.p, env = fp.env, night = store.scene?.dayNight?.night ?? env.night;
  A.heat *= Math.exp(-dt / 3.5);
  const war = clamp01(A.heat / 6);

  // mevsim rüzgârı; mevsim değişince iki yuva arasında çapraz geçiş
  const name = WIND[ctx.season] || 'wind_soft';
  if (name !== windName) { windName = name; windFlip = !windFlip; need(windFlip ? L.windA : L.windB, name); }
  const gust = 0.72 + 0.28 * Math.sin(fp.now / 5300) * Math.sin(fp.now / 1900 + 1);
  const wind = (0.16 + 0.3 * env.wind + 0.1 * night + 0.25 * env.snow) * gust;
  desk.setLoop(windFlip ? L.windA : L.windB, wind, 1.2);
  desk.setLoop(windFlip ? L.windB : L.windA, 0, 1.5);

  const sp = clamp01(p.speed / 12);
  desk.setLoop(L.speed, 0.5 * sp * sp, 0.18, 0.8 + 0.5 * sp);

  if (!humAt) desk.setLoop(L.hum, 0, 0.04);      // sönünce kaynağı da dursun

  if (env.rain > 0.03) need(L.rain, 'rain');
  desk.setLoop(L.rain, 0.55 * clamp01(env.rain), 0.8);

  if (fp.now >= waterAt) { waterAt = fp.now + 400; findWater(); }
  A.sx = lerp(A.sx, A.wx, 0.3); A.sz = lerp(A.sz, A.wz, 0.3);
  desk.moveLoop(L.sea, A.sx, -0.8, A.sz);
  desk.setLoop(L.sea, A.water * A.water * (store.lakesFrozen ? 0.25 : 0.62), 0.5);

  // savaş uğultusu: yoğunluğun ağırlık merkezinden, en az 9 m öteden gelir (yakındakiler tek tek duyuluyor)
  const dx = A.hx - p.x, dz = A.hz - p.z, d = hypot(dx, dz) || 1, k = Math.max(9, d) / d;
  desk.moveLoop(L.battle, p.x + dx * k, p.y + 1, p.z + dz * k);
  desk.setLoop(L.battle, 0.34 * Math.sqrt(war) * clamp01(1.1 - d / 120), 0.7);
  L.battle.lp.frequency.setTargetAtTime(clamp(16000 * Math.exp(-d / 30), 700, 16000), core.ac.currentTime, 0.5);   // uzaktan yalnız boğuk gümbürtü
  A.din = war * clamp01(1.15 - d / 60);

  scape.season = store.season || 'spring'; scape.progress = Number(store.seasonProgress) || 0; scape.night = night;
  scape.coast = A.water; scape.finale = !!store.finale; scape.war = A.din;
  setSoundscape(scape);

  const low = p.hp > 0 && p.hp < p.maxHp * 0.3;
  if (low !== lowHp) { lowHp = low; desk.muffle(0, 0.6, low ? 5200 : 20000); }
}

/** Nefes, kalp, at soluması */
function body() {
  const p = fp.p, tired = 1 - clamp01(p.stamina / (p.staminaMax * 0.6));
  const pant = fp.now < pantUntil ? 1 : Math.max(tired, p.run ? 0.25 : 0);
  if (pant > 0.12 && fp.now >= breathAt) {
    desk.own(inhale ? 'breathIn' : 'breathOut', 0.25 + 0.75 * pant, 0, 0.95 + 0.15 * pant);
    breathAt = fp.now + lerp(1050, 430, pant) * (inhale ? 0.85 : 1.1);
    inhale = !inhale;
  }
  if (lowHp && fp.now >= heartAt) {
    const f = clamp01(p.hp / (p.maxHp * 0.3));
    heartAt = fp.now + lerp(560, 920, f);
    desk.own('heart', lerp(1, 0.55, f));
  }
  if (fp.now >= snortAt) {
    if (snortAt) desk.own('snort', p.speed > 1 ? 0.75 : 0.5, 0, 0.95 + Math.random() * 0.15);
    snortAt = fp.now + 9000 + Math.random() * 14000;
  }
}

/** Kuş, cırcır böceği, baykuş: çevrede rastgele bir ağaçtan; savaş kızışınca susarlar */
function nature(ctx) {
  natureAt = fp.now + 1600 + Math.random() * 4200;
  const s = ctx.season, night = store.scene?.dayNight?.night ?? fp.env.night, cold = s === 'winter' || s === 'frost';
  if (A.din > 0.4 || fp.env.rain > 0.35) return;
  const name = night > 0.55 ? (Math.random() < 0.2 ? 'owl' : cold ? '' : 'cricket') : night < 0.35 && !cold ? 'bird' : '';
  if (!name) return;
  const a = Math.random() * 6.283, d = 6 + Math.random() * 14, y = name === 'cricket' ? 0.1 : 3 + Math.random() * 2;
  const x = fp.p.x + Math.cos(a) * d, z = fp.p.z + Math.sin(a) * d;
  if (!isWater(x, z)) desk.play(name, x, fp.p.y + y, z, 0.6 + Math.random() * 0.4);
}

/** Yakındaki birliklerin adımları: yürüyenlerden rastgele biri */
function crowd(st) {
  const us = st.units, p = fp.p;
  let n = 0, x = 0, z = 0, horse = 0, run = 0, fighting = 0;
  const ox = p.x * LX | 0, oy = p.z * LY | 0;
  for (let i = 0; i < us.length; i++) {
    const u = us[i], ex = (u.x | 0) - ox, ey = (u.y | 0) - oy;
    if (ex > 51 * LX || ex < -51 * LX || ey > 51 * LY || ey < -51 * LY || u.id === fp.heroId) continue;    // 300 birimin çoğu burada elenir
    const ux = lx2x(u.x), uz = ly2z(u.y), dx = ux - p.x, dz = uz - p.z, d2 = dx * dx + dz * dz;
    if (u.s === 'attack' && d2 < 2500) fighting++;
    if (d2 > 196 || (u.s !== 'walk' && u.s !== 'run')) continue;
    n++;
    if (Math.random() * n < 1) { x = ux; z = uz; horse = MOUNTED[u.t] || 0; run = u.s === 'run' ? 1 : 0; }
  }
  if (fighting && A.heat < fighting * 0.12) A.heat = Math.min(6, fighting * 0.12);
  if (!n || fp.now < crowdAt) return;
  crowdAt = fp.now + clamp(420 / Math.sqrt(n), 95, 420);
  desk.play(horse ? surface(C, x, z) : 'feet', x, groundY(C, x, z), z, horse ? 0.4 : run ? 1 : 0.7);
}

export default {
  name: 'audio',

  async init(ctx) {
    C = ctx;
    await (building ||= build().catch((e) => { building = null; throw e; }));
    if (!desk) return;
    map = null; raw = null;
    try { const k = await loadPack(`assets/fp/map_${store.mapId}.kfp`); raw = k.get('height'); map = k.meta; } catch { /* harita yoksa su sesi olmaz */ }
    need(L.sea, 'sea'); need(L.battle, 'battle');
    windName = WIND[ctx.season] || 'wind_soft';
    need(windFlip ? L.windA : L.windB, windName);
  },

  enter(ctx) {
    live = !!desk && !isMuted();
    if (!live) return;
    fpCore();                                      // askıdaysa uyandırır
    setFpAudio(true);
    desk.setQuality(ctx.quality.tier !== 'eco');
    desk.open(0.25);
    tickAt = waterAt = breathAt = heartAt = armorAt = snortAt = crowdAt = pantUntil = humAt = pingAt = 0;
    ultWas = -1;
    for (let i = 0; i < flags.length; i++) flags[i].until = 0;
    natureAt = performance.now() + 2500;
    A.heat = A.din = 0; A.hx = A.sx = A.wx = fp.p.x; A.hz = A.sz = A.wz = fp.p.z; lowHp = false; inhale = false; A.water = 0;
    for (const k in HANDLERS) offs.push(on(k, HANDLERS[k]));
  },

  onState(st) {
    if (!live) return;
    syncFlags(st);
    nCastles = 0;
    const ss = st.structures || [];
    for (let i = 0; i < ss.length && nCastles < 16; i++) {
      const s = ss[i];
      if (s.code !== 99) continue;
      castles[nCastles * 2] = (s.gx - s.gy) * Math.SQRT1_2; castles[nCastles * 2 + 1] = (s.gx + s.gy) * Math.SQRT1_2;
      nCastles++;
    }
    if (st.units && core.ac.state === 'running') crowd(st);
  },

  update(ctx) {
    if (!live) return;
    const e = ctx.camera.matrixWorld.elements;
    desk.listen(e[12], e[13], e[14], -e[8], -e[9], -e[10], e[4], e[5], e[6]);
    if (fp.now >= tickAt) { ambience(ctx, tickAt ? 0.14 + (fp.now - tickAt) / 1000 : 0); tickAt = fp.now + 140; }
    trails();
    if (fp.mode !== MODE.FPS) return;
    body();
    if (fp.now >= natureAt) nature(ctx);
  },

  exit() {
    while (offs.length) offs.pop()();
    if (!live) return;
    live = false;
    desk.close();
    setFpAudio(false);
  },

  dispose() { map = null; raw = null; },

  /** Ölçüm için: { live, played, merged, stolen, culled, peakLive } */
  get stats() { return desk; },
};
