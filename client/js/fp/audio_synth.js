// Komutan gözü: ses sentezi (44,1 kHz, tek kanal). audio.js bunu iş parçacığında (Worker) çalıştırır: oyun hiç takılmaz.
// Yanıt: { ad: [Float32Array, …varyantlar] }; ayrıca speedWind, spearHum (dikişsiz döngüler) ve echo (yankı: sol, sağ).
// İşçinin adı 'rts' ise yalnız kuşbakışının dört yetenek sesi üretilir (sfx.js).
import { DOOM_STEP } from './ability_contract.js';

// mathpool.js'teki iki işlevin eşi: oradan alınsa three.js de iş parçacığına yüklenirdi
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
function rng(seed) {
  let n = seed | 0;
  return () => {
    let h = ((n = (n + 0x6d2b79f5) | 0) + 0x9e3779b9) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
}
const SR = 44100;

const buf = (sec) => new Float32Array(Math.ceil(sec * SR));

/** Durum değişkenli süzgeç, yerinde. f: Hz ya da f(0..1) → Hz */
function filt(x, mode, f, q = 0.71) {
  const n = x.length, moving = typeof f === 'function', k = 1 / q;
  let a1 = 0, a2 = 0, a3 = 0, s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) {
    if (i === 0 || (moving && i % 32 === 0)) {
      const g = Math.tan(Math.PI * Math.min(moving ? f(i / n) : f, SR * 0.45) / SR);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    x[i] = mode === 'lp' ? v2 : mode === 'bp' ? k * v1 : x[i] - k * v1 - v2;
  }
  return x;
}

/** out'a karıştır: at sn'den başlayarak; katmanın son 12 ms'i söner (yarım kalan kuyruk çıtlamasın) */
function mix(out, x, at = 0, gain = 1) {
  const o = Math.round(at * SR), n = Math.min(x.length, out.length - o), k = 1 / (0.012 * SR);
  for (let i = 0; i < n; i++) out[o + i] += x[i] * gain * Math.min(1, (n - i) * k);
  return out;
}

/** Zarf: env(sn) ile çarp */
function shape(x, env) {
  for (let i = 0; i < x.length; i++) x[i] *= env(i / SR);
  return x;
}

function noise(r, sec, lo, hi, env) {
  const x = buf(sec);
  for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1;
  filt(filt(x, 'hp', lo), 'lp', hi);
  return env ? shape(x, env) : x;
}

const decay = (tau, att = 0.001) => (t) => (1 - Math.exp(-t / att)) * Math.exp(-t / tau);
/** 0 → 1 → 0; tepe p'de (0..1) */
const swell = (sec, p, pow = 2) => (t) => { const u = clamp01(t / sec); return Math.pow(u < p ? u / p : (1 - u) / (1 - p), pow); };

/** Vurulan cisim: [frekans, genlik, sönüm sn] kipleri. Her kip sönümlü salınımın yinelemesidir (sin/exp çağrısı yok) */
function modes(r, sec, list) {
  const x = buf(sec);
  for (const [f, a, tau] of list) {
    const w = 2 * Math.PI * f / SR, ph = r() * 6.28, k = Math.exp(-1 / SR / tau), c1 = 2 * k * Math.cos(w), c2 = k * k;
    let y1 = a * Math.sin(ph), y2 = a * Math.sin(ph - w) / k;
    for (let i = 0; i < x.length; i++) { x[i] += y1; const y = c1 * y1 - c2 * y2; y2 = y1; y1 = y; }
  }
  for (let i = 0; i < 44; i++) x[i] *= i / 44;      // 1 ms: başta çıt olmasın
  return x;
}

/** Tok darbe: f0'dan f1'e inen kısa bas */
function thump(sec, f0, f1, tau) {
  const x = buf(sec);
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    ph += 2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t / 0.028)) / SR;
    x[i] = Math.sin(ph) * (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / tau);
  }
  return x;
}

/** Bitiş: alt gürültüyü kes, yumuşak doygunluk, kuyruğu söndür, tepeyi ayarla */
function finish(x, peak = 0.8, drive = 1.2, out = 0.03) {
  filt(x, 'hp', 32);
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  const k = drive / (m || 1), norm = peak / Math.tanh(drive), fade = Math.min(x.length, Math.round(out * SR));
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) * norm;
  for (let i = 1; i <= fade; i++) x[x.length - i] *= (i - 1) / fade;
  return x;
}

/** Seyrek çıtırtı: n küçük kıvılcım/kırıntı; at(0..1 rastgele) → sn */
function crackle(r, o, n, lo, hi, tau, at, gain) {
  for (let i = 0; i < n; i++) { const t = at(r()); mix(o, noise(r, tau * 5, lo, hi, decay(tau, 0.0004)), t, gain * (0.25 + 0.75 * r())); }
}

/** Kesik kesik cızırtı: tiz gürültü, rastgele açılıp kapanan */
function sizzle(r, sec, lo, hi, env) {
  let g = 0, to = 0;
  const x = noise(r, sec, lo, hi);
  for (let i = 0; i < x.length; i++) { if (i % 180 === 0) to = r() ** 3; g += (to - g) * 0.02; x[i] *= g * env(i / SR); }
  return x;
}

/** Zemine göre nal: bas darbe + sert değme + zemin dokusu */
const HOOF = {
  grass: (r, o) => { mix(o, thump(0.2, 130, 62, 0.05), 0, 1); mix(o, noise(r, 0.12, 180, 900, decay(0.022, 0.002)), 0, 3.4); mix(o, noise(r, 0.16, 1500, 5200, swell(0.16, 0.3)), 0.01, 0.5); },
  dirt: (r, o) => { mix(o, thump(0.18, 170, 78, 0.04), 0, 1); mix(o, noise(r, 0.1, 300, 1700, decay(0.018)), 0, 3); mix(o, noise(r, 0.12, 1500, 4500, decay(0.03, 0.01)), 0.012, 0.7); },
  stone: (r, o) => { const f = 880 + r() * 220; mix(o, thump(0.1, 210, 110, 0.022), 0, 0.7); mix(o, modes(r, 0.16, [[f, 1, 0.02], [f * 1.62, 0.7, 0.014], [f * 2.71, 0.4, 0.009], [f * 4.1, 0.16, 0.012]]), 0, 0.62); mix(o, noise(r, 0.04, 2200, 7000, decay(0.004)), 0, 0.6); },
  wood: (r, o) => { const f = 165 + r() * 35; mix(o, modes(r, 0.24, [[f, 1, 0.06], [f * 1.9, 0.75, 0.04], [f * 3.05, 0.45, 0.025], [f * 5.3, 0.25, 0.012]]), 0, 0.9); mix(o, noise(r, 0.05, 700, 3200, decay(0.007)), 0, 0.8); },
  snow: (r, o) => {
    mix(o, thump(0.18, 100, 55, 0.05), 0, 0.65);
    mix(o, noise(r, 0.2, 700, 3000, swell(0.2, 0.18)), 0, 0.5);
    for (let i = 0; i < 16; i++) mix(o, noise(r, 0.014, 1600, 6500, decay(0.0035, 0.0006)), 0.008 + r() * 0.13, 0.25 + r() * 0.4);
  },
  ice: (r, o) => { const f = 1450 + r() * 380; mix(o, thump(0.12, 240, 130, 0.025), 0, 0.7); mix(o, modes(r, 0.24, [[f, 0.8, 0.035], [f * 1.41, 0.5, 0.03], [f * 2.2, 0.3, 0.02], [310, 0.5, 0.05]]), 0, 0.5); mix(o, noise(r, 0.05, 2500, 8000, decay(0.006)), 0, 0.45); },
  wet: (r, o) => { mix(o, thump(0.16, 140, 70, 0.04), 0, 0.7); mix(o, noise(r, 0.2, 350, 2600, swell(0.2, 0.15)), 0, 0.9); mix(o, noise(r, 0.2, 1200, 5000, (t) => swell(0.2, 0.4)(t) * (0.6 + 0.4 * Math.sin(t * 260))), 0.03, 0.35); },
};

/** ad: [varyant, tepe, süre, yazan(r, out, v)] */
const SYNTH = {
  // mızrak ıslığı: gövdenin hava yarması + uçta ince ıslık
  whoosh: [4, 0.7, 0.42, (r, o, v) => {
    const top = 1500 + v * 180, w = swell(0.4, 0.42, 1.8);
    mix(o, filt(noise(r, 0.4, 120, 6000), 'bp', (u) => 420 + (top - 420) * Math.sin(Math.PI * clamp01(u * 1.1)) ** 2, 1.5), 0, 1);
    mix(o, filt(noise(r, 0.4, 900, 9000), 'bp', (u) => 1700 + 1900 * Math.sin(Math.PI * u), 9), 0, 0.4);
    shape(o, w);
  }],
  whooshHeavy: [2, 0.85, 0.62, (r, o) => {
    mix(o, filt(noise(r, 0.6, 60, 4000), 'bp', (u) => 210 + 950 * Math.sin(Math.PI * clamp01(u)) ** 2, 1.1), 0, 1.2);
    mix(o, filt(noise(r, 0.6, 800, 8000), 'bp', (u) => 1200 + 1700 * Math.sin(Math.PI * u), 7), 0, 0.35);
    shape(o, swell(0.6, 0.45, 2));
  }],
  hitFlesh: [3, 0.85, 0.3, (r, o, v) => {
    mix(o, thump(0.28, 190 - v * 12, 68, 0.06), 0, 1);
    mix(o, noise(r, 0.14, 260, 1500, decay(0.026)), 0, 3);
    mix(o, noise(r, 0.05, 1500, 5000, decay(0.007)), 0, 1.4);
    mix(o, noise(r, 0.14, 500, 2600, swell(0.14, 0.25)), 0.03, 0.8);
  }],
  hitMetal: [3, 0.85, 0.5, (r, o) => {
    const f = 640 + r() * 260;
    mix(o, thump(0.2, 210, 90, 0.045), 0, 0.9);
    mix(o, modes(r, 0.48, [[f, 0.8, 0.09], [f * 1.49, 0.7, 0.07], [f * 2.31, 0.5, 0.055], [f * 3.17, 0.4, 0.045], [f * 4.6, 0.26, 0.03]]), 0, 0.6);
    mix(o, noise(r, 0.06, 1400, 7000, decay(0.009)), 0, 1.7);
  }],
  // surda ve kalede: kısa, kuru taş darbesi + dökülen kırıntı
  hitStone: [3, 0.85, 0.45, (r, o) => {
    const f = 520 + r() * 180;
    mix(o, thump(0.2, 180, 85, 0.035), 0, 0.9);
    mix(o, modes(r, 0.14, [[f, 0.8, 0.014], [f * 1.83, 0.6, 0.01], [f * 3.1, 0.35, 0.007]]), 0, 0.8);
    mix(o, noise(r, 0.06, 1100, 6000, decay(0.008)), 0, 1.6);
    for (let i = 0; i < 9; i++) mix(o, noise(r, 0.016, 1300, 5200, decay(0.004)), 0.06 + r() * 0.3, 0.5 * r());
  }],
  hitWood: [3, 0.85, 0.32, (r, o) => {
    const f = 190 + r() * 60;
    mix(o, thump(0.2, 160, 80, 0.05), 0, 0.8);
    mix(o, modes(r, 0.3, [[f, 0.9, 0.05], [f * 2.1, 0.7, 0.03], [f * 3.4, 0.4, 0.018]]), 0, 0.7);
    mix(o, noise(r, 0.08, 500, 4200, decay(0.013)), 0, 1.2);
    for (let i = 0; i < 6; i++) mix(o, noise(r, 0.012, 1500, 6000, decay(0.003)), 0.03 + r() * 0.12, 0.35 * r());
  }],
  block: [3, 0.9, 0.55, (r, o) => {
    const f = 205 + r() * 40;
    mix(o, thump(0.4, 150, 62, 0.09), 0, 1.1);
    mix(o, modes(r, 0.5, [[f, 0.9, 0.09], [f * 1.7, 0.6, 0.06], [f * 2.6, 0.4, 0.04], [980, 0.28, 0.1], [1530, 0.2, 0.08], [2380, 0.14, 0.06]]), 0, 0.85);
    mix(o, noise(r, 0.07, 700, 5200, decay(0.01)), 0, 2.2);
  }],
  // savuşturma: temiz, uzun çınlama; iki yakın kip vuru (titreşim) yapar
  parry: [2, 0.85, 1.7, (r, o, v) => {
    const f = 1760 + v * 170;
    mix(o, noise(r, 0.05, 2200, 9000, decay(0.006)), 0, 1.1);
    mix(o, modes(r, 1.65, [[f, 0.9, 0.42], [f * 1.0035, 0.7, 0.4], [f * 1.505, 0.5, 0.3], [f * 2.27, 0.3, 0.2], [f * 2.97, 0.2, 0.13], [f * 3.9, 0.1, 0.08], [f * 0.5, 0.28, 0.2]]), 0, 0.36);
    mix(o, thump(0.2, 230, 110, 0.04), 0, 0.7);
  }],
  armor: [4, 0.6, 0.3, (r, o) => {
    for (let i = 0; i < 6; i++) {
      const f = 1900 + r() * 2300;
      mix(o, modes(r, 0.12, [[f, 1, 0.016], [f * 1.63, 0.5, 0.011]]), r() * 0.16, 0.25 + r() * 0.5);
    }
    mix(o, noise(r, 0.22, 500, 2200, swell(0.22, 0.35)), 0, 0.5);   // deri sürtünmesi
  }],
  bodyHit: [2, 0.9, 0.42, (r, o) => {
    mix(o, thump(0.4, 145, 44, 0.1), 0, 1.4);
    mix(o, noise(r, 0.16, 160, 900, decay(0.035)), 0, 3.2);
    mix(o, noise(r, 0.05, 1200, 4000, decay(0.008)), 0, 1.3);
  }],
  fall: [2, 0.7, 0.55, (r, o) => {
    mix(o, thump(0.3, 110, 52, 0.07), 0, 1); mix(o, noise(r, 0.2, 200, 1400, decay(0.05)), 0, 1.2);
    mix(o, thump(0.2, 90, 50, 0.05), 0.17, 0.5); mix(o, noise(r, 0.3, 900, 3600, swell(0.3, 0.3)), 0.12, 0.25);
  }],
  boom: [2, 0.9, 1.1, (r, o) => {
    mix(o, thump(1, 95, 36, 0.24), 0, 1.4); mix(o, noise(r, 0.9, 90, 1100, decay(0.18, 0.003)), 0, 3.6);
    for (let i = 0; i < 14; i++) mix(o, noise(r, 0.05, 400, 3000, decay(0.012)), 0.05 + r() * 0.6, 1.3 * r());
  }],
  breathIn: [2, 0.6, 0.6, (r, o, v) => { mix(o, filt(noise(r, 0.55, 300, 5000), 'bp', (u) => 1050 + 700 * u + v * 90, 1.6)); mix(o, noise(r, 0.55, 2300, 4600), 0, 0.12); shape(o, swell(0.55, 0.6, 1.5)); }],
  breathOut: [2, 0.65, 0.75, (r, o, v) => { mix(o, filt(noise(r, 0.72, 150, 3500), 'bp', (u) => 760 - 330 * u + v * 60, 1.5)); mix(o, noise(r, 0.72, 1200, 2600), 0, 0.14); shape(o, swell(0.72, 0.22, 1.6)); }],
  heart: [1, 0.9, 0.5, (r, o) => { mix(o, thump(0.24, 120, 52, 0.06), 0, 1); mix(o, noise(r, 0.08, 90, 420, decay(0.02, 0.004)), 0, 1.4); mix(o, thump(0.22, 140, 60, 0.045), 0.19, 0.65); mix(o, noise(r, 0.08, 90, 420, decay(0.018, 0.004)), 0.19, 0.9); }],
  // atın burnundan soluması: dudak titremesiyle kesilen nefes
  snort: [2, 0.65, 0.8, (r, o, v) => {
    let ph = 0;
    mix(o, noise(r, 0.75, 220, 2100), 0, 1);
    filt(o, 'lp', (u) => 2300 - 1500 * u, 1.1);
    shape(o, (t) => { ph += (2 * Math.PI * (34 - 17 * t / 0.75 + v * 3)) / SR; return swell(0.75, 0.14, 1.4)(t) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ph)) ** 1.6); });
  }],
  whiz: [3, 0.75, 0.34, (r, o, v) => { mix(o, filt(noise(r, 0.32, 500, 9000), 'bp', (u) => 3100 - 2000 * u + v * 200, 5)); shape(o, swell(0.32, 0.35, 2.2)); }],
  arrowHit: [3, 0.8, 0.24, (r, o) => { const f = 260 + r() * 90; mix(o, thump(0.12, 230, 120, 0.025), 0, 0.8); mix(o, modes(r, 0.22, [[f, 0.6, 0.03], [f * 2.4, 0.5, 0.02], [92, 0.3, 0.07]]), 0, 0.8); mix(o, noise(r, 0.03, 900, 5000, decay(0.005)), 0, 1); }],
  feet: [4, 0.6, 0.2, (r, o) => { mix(o, thump(0.1, 120, 70, 0.022), 0, 0.6); mix(o, noise(r, 0.14, 350, 2300, decay(0.026, 0.004)), 0, 1); if (r() < 0.6) mix(o, modes(r, 0.06, [[2600 + r() * 1300, 1, 0.01]]), 0.04, 0.12); }],
  snap: [1, 0.9, 0.5, (r, o) => { mix(o, noise(r, 0.05, 900, 8000, decay(0.006)), 0, 1.6); mix(o, modes(r, 0.48, [[1240, 0.7, 0.08], [1910, 0.5, 0.06], [2930, 0.3, 0.04], [410, 0.6, 0.05]]), 0, 0.5); mix(o, thump(0.15, 220, 100, 0.03), 0, 0.8); }],
  bird: [5, 0.5, 1.1, (r, o, v) => {
    const base = 2300 + v * 380, n = 2 + Math.floor(r() * 4);
    let at = 0;
    for (let k = 0; k < n; k++) {
      const d = 0.06 + r() * 0.12, f0 = base * (0.85 + r() * 0.4), f1 = base * (0.85 + r() * 0.5), wob = r() < 0.4 ? 0.06 : 0.012, note = buf(d);
      let ph = 0;
      for (let i = 0; i < note.length; i++) {
        const u = i / note.length;
        ph += 2 * Math.PI * (f0 + (f1 - f0) * u) * (1 + wob * Math.sin(u * d * 2 * Math.PI * 46)) / SR;
        note[i] = Math.sin(ph) * Math.sin(Math.PI * u) ** 1.5;
      }
      mix(o, note, at, 0.6 + r() * 0.4);
      at += d + 0.03 + r() * 0.11;
      if (at > 0.95) break;
    }
  }],
  cricket: [2, 0.4, 1.0, (_r, o, v) => {
    const f = 3900 + v * 330, w = 2 * Math.PI * f / SR;
    for (let k = 0; k < 3; k++) for (let i = 0; i < 0.17 * SR; i++) {
      const t = i / SR, u = t / 0.17;
      o[Math.round((k * 0.29 + 0.02) * SR) + i] += Math.sin(w * i) * Math.sin(Math.PI * u) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 31 * t)) ** 2;
    }
  }],
  owl: [2, 0.5, 1.5, (r, o, v) => {
    for (const [at, d] of [[0, 0.22], [0.34, 0.16], [0.6, 0.72]]) {
      const f = 372 + v * 26, note = buf(d);
      let ph = 0;
      for (let i = 0; i < note.length; i++) { const u = i / note.length; ph += 2 * Math.PI * f * (1 + 0.05 * Math.sin(Math.PI * u)) / SR; note[i] = (Math.sin(ph) + 0.16 * Math.sin(2 * ph)) * Math.sin(Math.PI * u) ** 0.8; }
      mix(o, note, at); mix(o, noise(r, d, 300, 900, swell(d, 0.5, 1)), at, 0.12);
    }
  }],
  dive: [1, 0.8, 1.15, (r, o) => { mix(o, filt(noise(r, 1.1, 60, 6000), 'bp', (u) => 180 + 1500 * u * u, 1.1)); mix(o, thump(0.3, 90, 45, 0.09), 0.8, 0.12); shape(o, swell(1.1, 0.74, 1.8)); }],
  // Kalkan Duvarı'nın eşyası, nişan ve mühür (sonda: öncekilerin rastgele tohumu değişmesin)
  kalkanVur: [3, 0.9, 0.62, (r, o, v) => {          // büyük kalkanın kenarı toprağa iner: tok ahşap, demir kuşak, ezilen toprak
    const f = 148 + v * 17;
    mix(o, thump(0.5, 142, 44, 0.11), 0, 1.35); mix(o, modes(r, 0.4, [[f, 0.9, 0.075], [f * 1.72, 0.6, 0.05], [f * 2.9, 0.34, 0.03], [905 + v * 90, 0.24, 0.10], [1490 + v * 120, 0.14, 0.075]]), 0, 0.85);
    mix(o, noise(r, 0.05, 600, 4800, decay(0.008)), 0, 1.7); mix(o, noise(r, 0.24, 180, 1500, decay(0.045, 0.004)), 0.006, 1.5);
    crackle(r, o, 7, 900, 3800, 0.004, (u) => 0.03 + 0.22 * u, 0.5);
  }],
  kalkanOk: [4, 0.75, 0.5, (r, o, v) => {           // ok kalkana saplanır: kuru tak, titreyen gövde
    const f = 305 + v * 38, k = buf(0.34);
    mix(o, modes(r, 0.2, [[f, 1, 0.028], [f * 2.15, 0.55, 0.018], [f * 4.3, 0.24, 0.010]]), 0, 1); mix(o, noise(r, 0.03, 900, 7000, decay(0.0035)), 0, 1.6); mix(o, thump(0.16, 185, 90, 0.03), 0, 0.7);
    for (let i = 0, p = 0; i < k.length; i++) { const t = i / SR; p += (58 + v * 6) / SR; k[i] = Math.sin(6.283 * p) * Math.sin(6.283 * p * 3.02) * Math.exp(-t / 0.075); }
    mix(o, k, 0.008, 0.42);
  }],
  kalkanDarbe: [3, 0.9, 0.7, (r, o, v) => {         // kılıç ya da mızrak kalkana: ağır çelik, gövdede uğultu
    const f = 236 + v * 26, q = 1180 + v * 170;
    mix(o, thump(0.3, 176, 62, 0.07), 0, 1.1); mix(o, modes(r, 0.62, [[f, 0.8, 0.08], [f * 1.63, 0.5, 0.06], [q, 0.42, 0.17], [q * 1.47, 0.28, 0.13], [q * 2.32, 0.15, 0.08]]), 0, 0.8);
    mix(o, noise(r, 0.06, 1400, 8500, decay(0.009)), 0, 1.9); mix(o, noise(r, 0.12, 300, 1600, decay(0.03)), 0, 0.9);
  }],
  muhur: [3, 0.7, 0.5, (r, o, v) => {               // kızgın damga: kısa demir tıkı, ardından cızırtı
    mix(o, modes(r, 0.2, [[410 + v * 45, 0.8, 0.035], [1130 + v * 130, 0.5, 0.05], [2240 + v * 190, 0.2, 0.03]]), 0, 0.8); mix(o, thump(0.12, 190, 95, 0.025), 0, 0.7);
    mix(o, sizzle(r, 0.42, 2400, 8500, (t) => clamp01(t / 0.02) * Math.exp(-t / 0.12)), 0.012, 1.5);
  }],
  gerilim: [2, 0.65, 0.6, (r, o, v) => {            // nişan: sapı kavrayan deri, yere vuran demir uç
    let g = 0;
    mix(o, shape(filt(noise(r, 0.34, 250, 2600), 'bp', (u) => 520 + 420 * u + v * 60, 4), (t) => { g += (38 + 70 * t) / SR; return swell(0.34, 0.6, 1)(t) * (g % 1) ** 2; }), 0, 1.6);
    mix(o, modes(r, 0.3, [[760 + v * 60, 0.5, 0.07], [1890, 0.26, 0.09], [3020, 0.12, 0.05]]), 0.24, 0.5); mix(o, thump(0.2, 130, 60, 0.05), 0.24, 0.8);
  }],
};
for (const k in HOOF) SYNTH['hoof_' + k] = [4, 0.85, 0.28, HOOF[k]];

// Komutan yetenekleri: hazırlık ayrı kayıt; vuruş ile sönen kuyruğu tek kayıttadır
Object.assign(SYNTH, {
  gasp: [2, 0.7, 0.34, (r, o, v) => {               // göğse çekilen hızlı nefes + deri
    mix(o, filt(noise(r, 0.32, 300, 5500), 'bp', (u) => 700 + 1100 * u + v * 80, 1.4)); shape(o, swell(0.32, 0.62, 1.4));
    mix(o, noise(r, 0.18, 400, 1800, swell(0.18, 0.4)), 0.02, 0.18);
  }],
  roarWave: [1, 0.9, 1.6, (r, o) => {               // kükreyen dalga: göğüs sesi + yere yayılan basınç
    const v = buf(1.3);
    let ph = 0;
    for (let i = 0; i < v.length; i++) { const t = i / SR; ph += (118 - 34 * t + 5 * Math.sin(t * 41)) / SR; v[i] = (2 * (ph % 1) - 1) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 27 * t)); }
    const w = Float32Array.from(v);
    mix(o, shape(filt(v, 'bp', (u) => 640 - 180 * u, 2.2), swell(1.3, 0.14, 1.3)), 0, 0.9);
    mix(o, shape(filt(w, 'bp', 1150, 3), swell(1.1, 0.14, 1.6)), 0, 0.4);
    mix(o, filt(noise(r, 1.5, 60, 2200, swell(1.5, 0.13, 1.7)), 'bp', (u) => 520 - 360 * u, 0.9), 0, 1.6);
    mix(o, thump(0.7, 88, 38, 0.19), 0, 1);
  }],
  scrape: [2, 0.65, 0.34, (r, o, v) => {            // kalkan kenarının sürtünmesi
    let g = 0;
    mix(o, filt(noise(r, 0.32, 600, 7000), 'bp', (u) => 1300 + 1500 * u + v * 150, 3), 0, 1);
    mix(o, filt(noise(r, 0.32, 200, 1500), 'bp', 480, 2), 0, 0.7);
    shape(o, (t) => { g += (68 + 60 * t) / SR; return swell(0.32, 0.7, 1.2)(t) * (0.45 + 0.55 * (g % 1)); });
  }],
  wallClose: [2, 0.9, 1.35, (r, o) => {             // sırayla kapanan kalkanlar, sonuncusu en ağırı
    let at = 0;
    for (let k = 0; k < 7; k++) {
      const end = k === 6, f = (end ? 170 : 215 + r() * 90), g = end ? 1.25 : 0.55 + 0.06 * k;
      mix(o, thump(0.3, 150, end ? 48 : 70, end ? 0.12 : 0.05), at, g);
      mix(o, modes(r, 0.45, [[f, 0.8, 0.07], [f * 1.7, 0.5, 0.05], [f * 2.6, 0.35, 0.035], [1040 + r() * 300, 0.26, end ? 0.16 : 0.07], [1720 + r() * 400, 0.18, end ? 0.12 : 0.05]]), at, 0.75 * g);
      mix(o, noise(r, 0.06, 700, 5200, decay(0.009)), at, 1.7 * g);
      at += 0.115 - 0.009 * k;
    }
  }],
  wallOpen: [1, 0.7, 1, (r, o) => {                 // duvarın dağılması: seyrelen takırtı, inen zırh
    for (let k = 0; k < 6; k++) {
      const f = 330 - k * 22 + r() * 40, at = 0.05 * k + 0.018 * k * k, g = 0.85 - 0.11 * k;
      mix(o, modes(r, 0.25, [[f, 0.7, 0.045], [f * 2.3, 0.4, 0.03], [1500 + r() * 900, 0.24, 0.05]]), at, g);
      mix(o, noise(r, 0.05, 600, 4200, decay(0.01)), at, 0.9 * g);
    }
    mix(o, noise(r, 0.7, 400, 2200, swell(0.7, 0.25)), 0.05, 0.3);
  }],
  ping: [4, 0.6, 0.5, (r, o, v) => {                // duvarda kesilen ok
    const f = 1280 + v * 190;
    mix(o, modes(r, 0.48, [[f, 0.7, 0.11], [f * 1.51, 0.4, 0.08], [f * 2.4, 0.2, 0.05], [260, 0.5, 0.03]]), 0, 0.5); mix(o, noise(r, 0.03, 1200, 6500, decay(0.005)), 0, 1);
  }],
  quakeWind: [1, 0.75, 0.5, (r, o) => {             // kalkan havaya: gıcırtı, kabaran uğultu; tepe 0,35'te
    mix(o, filt(noise(r, 0.48, 60, 3200), 'bp', (u) => 170 + 720 * u * u, 1.2), 0, 1.2); shape(o, swell(0.48, 0.73, 1.6));
    let c = 0;
    mix(o, shape(filt(noise(r, 0.3, 300, 2600), 'bp', (u) => 620 + 500 * u, 5), (t) => { c += (46 + 90 * t) / SR; return swell(0.3, 0.5, 1)(t) * (c % 1) ** 3; }), 0.02, 1.6);
  }],
  quakeHit: [2, 0.92, 1.9, (r, o) => {              // taş ve toprak yarılması, alt bas
    mix(o, thump(1.5, 105, 33, 0.36), 0, 1.7); mix(o, thump(0.3, 210, 80, 0.05), 0, 0.9);
    mix(o, noise(r, 0.08, 900, 6500, decay(0.012)), 0, 2.2); mix(o, noise(r, 1.2, 70, 900, decay(0.24, 0.003)), 0, 3);
    for (let k = 0; k < 6; k++) { const f = 300 + r() * 420; mix(o, modes(r, 0.1, [[f, 0.8, 0.014], [f * 1.9, 0.5, 0.01], [f * 3.2, 0.3, 0.007]]), 0.03 + k * 0.055 + r() * 0.03, 0.95 - 0.12 * k); }
    crackle(r, o, 34, 700, 4200, 0.006, (u) => 0.08 + 1.5 * u * u, 1);
  }],
  gallop: [2, 0.85, 0.85, (r, o) => {               // yarma: sıklaşan nal
    let at = 0;
    for (let k = 0; k < 7; k++) { const h = buf(0.2); HOOF.dirt(r, h); mix(o, h, at, 0.6 + 0.07 * k); at += (k % 3 === 2 ? 0.125 : 0.085) - 0.004 * k; }
  }],
  coneWind: [1, 0.85, 1.1, (r, o) => {              // önde açılan rüzgâr konisi
    mix(o, filt(noise(r, 1.05, 70, 7000), 'bp', (u) => 380 + 1500 * Math.sin(Math.PI * Math.sqrt(u)) ** 2, 1.1), 0, 1.2);
    mix(o, filt(noise(r, 1.05, 700, 9000), 'bp', (u) => 2600 - 1300 * u, 6), 0, 0.35);
    mix(o, noise(r, 1.05, 45, 190), 0, 2.4); shape(o, swell(1.05, 0.2, 1.6)); mix(o, thump(0.4, 100, 44, 0.1), 0, 0.5);
  }],
  spearCharge: [1, 0.7, 0.55, (r, o) => {           // yıldırım dolumu
    const x = buf(0.5);
    let ph = 0;
    for (let i = 0; i < x.length; i++) { const u = i / x.length; ph += (70 + 190 * u * u) / SR; x[i] = Math.sin(2 * Math.PI * ph) + 0.5 * Math.sin(6 * Math.PI * ph) + 0.3 * Math.sin(14 * Math.PI * ph); }
    mix(o, shape(x, swell(0.5, 0.62, 1.6)), 0, 0.5);
    mix(o, sizzle(r, 0.5, 1800, 8500, swell(0.5, 0.62, 1.4)), 0, 1.8);
    crackle(r, o, 16, 1800, 8500, 0.0025, (u) => 0.4 * Math.sqrt(u), 0.8);
  }],
  spearThrow: [2, 0.85, 0.75, (r, o, v) => {        // kırbaç gibi fırlayış + uzaklaşan ıslık
    mix(o, shape(filt(noise(r, 0.3, 150, 7000), 'bp', (u) => 500 + 1900 * Math.sin(Math.PI * u) ** 2, 1.3), swell(0.3, 0.3, 1.5)), 0, 1.3);
    mix(o, shape(filt(noise(r, 0.7, 700, 9000), 'bp', (u) => 3000 - 1900 * u + v * 150, 6), swell(0.7, 0.2, 1.5)), 0.03, 0.7);
    mix(o, sizzle(r, 0.6, 2200, 9000, swell(0.6, 0.12, 1.5)), 0.04, 1.2); mix(o, thump(0.2, 160, 70, 0.05), 0.04, 0.5);
  }],
  spearHit: [2, 0.92, 1.8, (r, o) => {              // saplanma, 35 ms sonra patlama, 1 sn cızırtı
    mix(o, modes(r, 0.12, [[240, 0.9, 0.03], [610, 0.5, 0.015]]), 0, 0.8); mix(o, noise(r, 0.03, 900, 6000, decay(0.004)), 0, 1.4);
    mix(o, noise(r, 0.12, 1200, 9500, decay(0.018)), 0.035, 2.6); mix(o, thump(1, 125, 40, 0.2), 0.035, 1.4); mix(o, noise(r, 0.8, 90, 1500, decay(0.15, 0.002)), 0.035, 2.6);
    crackle(r, o, 10, 900, 6000, 0.006, (u) => 0.06 + 0.3 * u, 1.3);
    mix(o, sizzle(r, 1.3, 2000, 8500, (t) => clamp01(t / 0.05) * Math.max(0, 1 - t / 1.25)), 0.2, 1.3);
    crackle(r, o, 22, 2200, 9000, 0.002, (u) => 0.25 + 1.05 * u, 0.45);
  }],
  cloth: [2, 0.6, 0.42, (r, o, v) => {              // sancağın açılışı
    let g = 0;
    mix(o, filt(noise(r, 0.4, 200, 4500), 'bp', (u) => 500 + 900 * u + v * 80, 1)); shape(o, (t) => { g += (13 + 26 * t) / SR; return swell(0.4, 0.65, 1.2)(t) * (0.4 + 0.6 * Math.abs(Math.sin(Math.PI * g))); });
  }],
  bannerPlant: [1, 0.9, 1.15, (r, o) => {           // sırık toprağa, bez gerilir
    mix(o, thump(0.7, 135, 46, 0.15), 0, 1.4); mix(o, modes(r, 0.4, [[155, 0.9, 0.08], [330, 0.6, 0.05], [545, 0.4, 0.03], [905, 0.2, 0.02]]), 0, 0.9);
    mix(o, noise(r, 0.3, 250, 2200, decay(0.05, 0.002)), 0, 2); crackle(r, o, 10, 900, 4200, 0.005, (u) => 0.05 + 0.35 * u, 0.6);
    for (const [at, g] of [[0.16, 1], [0.36, 0.6], [0.6, 0.35]]) mix(o, noise(r, 0.16, 260, 3200, (t) => decay(0.03, 0.006)(t) * (1 + 0.6 * Math.sin(t * 240))), at, 1.5 * g);
  }],
  flap: [4, 0.6, 0.42, (r, o) => {                  // kumaş şaklaması
    const n = 1 + Math.floor(r() * 2.4);
    for (let k = 0; k < n; k++) mix(o, noise(r, 0.2, 180 + r() * 120, 2600, (t) => decay(0.032, 0.007)(t) * (1 + 0.5 * Math.sin(t * 210))), k * (0.09 + r() * 0.04), 1 - 0.25 * k);
    mix(o, noise(r, 0.4, 300, 1400, swell(0.4, 0.3)), 0, 0.16);
  }],
  ultReady: [1, 0.85, 2.4, (r, o) => {              // gösterge doldu: tok demir çınlaması
    const f = 174;
    mix(o, thump(0.4, 120, 58, 0.09), 0, 0.8); mix(o, noise(r, 0.04, 700, 4200, decay(0.006)), 0, 0.9);
    mix(o, modes(r, 2.35, [[f, 0.9, 0.62], [f * 1.004, 0.6, 0.6], [f * 2.02, 0.6, 0.42], [f * 2.77, 0.42, 0.3], [f * 4.13, 0.24, 0.16], [f * 5.43, 0.12, 0.09]]), 0, 0.5);
  }],
  doomStorm: [1, 0.85, 1.6, (r, o) => {             // yükselen fırtına: tepe 1,1 sn; onay gecikirse kendiliğinden söner
    const T = 1.1;
    mix(o, filt(noise(r, 1.6, 80, 6000), 'bp', (u) => 200 + 1300 * Math.min(1, u * 1.6 / T) ** 2, 1.3), 0, 1.4);
    mix(o, filt(noise(r, 1.6, 700, 9000), 'bp', (u) => 900 + 2100 * Math.min(1, u * 1.6 / T) ** 2, 8), 0, 0.45);
    mix(o, noise(r, 1.6, 36, 170, (t) => 0.7 + 0.3 * Math.sin(t * 38)), 0, 3);
    shape(o, (t) => (t < T ? (0.1 + 0.9 * (t / T) ** 1.7) * clamp01(t / 0.05) : Math.exp(-(t - T) / 0.13)));
    crackle(r, o, 26, 1500, 8000, 0.003, (u) => 0.15 + 0.95 * Math.sqrt(u), 0.7);
  }],
  doomHit: [1, 0.92, 3, (r, o) => {                 // üç dalga, her biri daha geniş ve koyu; ardından gümbürtü
    for (let k = 0; k < 3; k++) {
      const at = k * DOOM_STEP, g = [1, 0.8, 0.64][k];
      mix(o, thump(1.6, 118 - 14 * k, 35 - 1.5 * k, 0.3 + 0.08 * k), at, 1.5 * g);
      mix(o, noise(r, 0.1, 800, 7000 - 1400 * k, decay(0.014)), at, 3 * g);
      mix(o, noise(r, 0.9, 70, 1300 - 280 * k, decay(0.09 + 0.03 * k, 0.002)), at, 2.8 * g);
    }
    mix(o, noise(r, 2.5, 38, 260, (t) => clamp01(t / 0.1) * Math.exp(-t / 0.75) * (0.75 + 0.25 * Math.sin(t * 23))), 0.45, 3);
    crackle(r, o, 46, 600, 4200, 0.007, (u) => 0.4 + 2 * u * u, 0.9);
  }],
});

/** Hız rüzgârı: iki uç üst üste bindirilmiş, dikişsiz döngü */
function speedWind() {
  const r = rng(77), n = 4 * SR, over = Math.round(0.6 * SR), x = noise(r, 4.6, 90, 1500), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i < over ? Math.sqrt(i / over) : 1, b = i < over ? Math.sqrt(1 - i / over) : 0;
    out[i] = (x[i] * a + (b ? x[n + i] * b : 0)) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 3 * i / n));
  }
  return finish(out, 0.6, 1, 0);
}

/** Omuzda bekleyen mızrağın uğultusu: bütün frekanslar 2 sn'ye tam sığar, çıtırtılar uçtan başa sarar → dikişsiz döngü */
function spearHum() {
  const r = rng(91), n = 2 * SR, out = new Float32Array(n), w = 2 * Math.PI / SR;
  for (let i = 0; i < n; i++) {
    const a = 0.8 + 0.2 * Math.sin(w * 3.5 * i);
    out[i] = 0.4 * a * (Math.sin(w * 62 * i) + 0.7 * Math.sin(w * 124.5 * i) + 0.35 * Math.sin(w * 249 * i) + 0.16 * Math.sin(w * 621 * i) * Math.sin(w * 31 * i));
  }
  for (let k = 0; k < 40; k++) {
    const c = noise(r, 0.012, 1600, 7500, decay(0.002, 0.0004)), at = Math.floor(r() * n), g = 0.15 + 0.5 * r();
    for (let i = 0; i < c.length; i++) out[(at + i) % n] += c[i] * g * (1 - i / c.length);
  }
  for (let i = 0; i < n; i++) out[i] = 0.7 * Math.tanh(out[i]);
  return out;
}

/** Yankı: açık arazide uzaktan dönen seyrek yansımalar + kısa koyu kuyruk (sol, sağ) */
function openAir(c) {
  const r = rng(500 + c), x = noise(r, 1.1, 120, 2400, (t) => (t < 0.02 ? 0 : 0.35 * Math.exp(-t / 0.2)));
  for (let k = 0; k < 7; k++) mix(x, noise(r, 0.03, 200, 3200 - k * 300, decay(0.006)), 0.035 + k * 0.045 + r() * 0.03, 1.6 * Math.exp(-k * 0.42));
  return shape(x, (t) => 1 - t / 1.1);
}

const RTS = self.name === 'rts';
const bank = RTS ? {} : { speedWind: [speedWind()], spearHum: [spearHum()], echo: [openAir(0), openAir(1)] }, moved = [];
let seed = 1;
for (const name of RTS ? ['spearHit', 'bannerPlant', 'doomHit', 'doomStorm'] : Object.keys(SYNTH)) {
  const [n, peak, sec, write] = SYNTH[name];
  bank[name] = [];
  for (let v = 0; v < (RTS ? 1 : n); v++) {
    const o = buf(sec);
    write(rng(seed++ * 1013), o, v);
    bank[name].push(finish(o, peak));
  }
}
for (const k in bank) for (const x of bank[k]) moved.push(x.buffer);
postMessage(bank, moved);
