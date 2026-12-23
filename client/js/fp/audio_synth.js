// Komutan gözü: ses sentezi (44,1 kHz, tek kanal). audio.js bunu iş parçacığında (Worker) çalıştırır: oyun hiç takılmaz.
// Yanıt: { ad: [Float32Array, …varyantlar] }; ayrıca speedWind (dikişsiz döngü) ve echo (yankı: sol, sağ).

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
};
for (const k in HOOF) SYNTH['hoof_' + k] = [4, 0.85, 0.28, HOOF[k]];

/** Hız rüzgârı: iki uç üst üste bindirilmiş, dikişsiz döngü */
function speedWind() {
  const r = rng(77), n = 4 * SR, over = Math.round(0.6 * SR), x = noise(r, 4.6, 90, 1500), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i < over ? Math.sqrt(i / over) : 1, b = i < over ? Math.sqrt(1 - i / over) : 0;
    out[i] = (x[i] * a + (b ? x[n + i] * b : 0)) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 3 * i / n));
  }
  return finish(out, 0.6, 1, 0);
}

/** Yankı: açık arazide uzaktan dönen seyrek yansımalar + kısa koyu kuyruk (sol, sağ) */
function openAir(c) {
  const r = rng(500 + c), x = noise(r, 1.1, 120, 2400, (t) => (t < 0.02 ? 0 : 0.35 * Math.exp(-t / 0.2)));
  for (let k = 0; k < 7; k++) mix(x, noise(r, 0.03, 200, 3200 - k * 300, decay(0.006)), 0.035 + k * 0.045 + r() * 0.03, 1.6 * Math.exp(-k * 0.42));
  return shape(x, (t) => 1 - t / 1.1);
}

const bank = { speedWind: [speedWind()], echo: [openAir(0), openAir(1)] }, moved = [];
let seed = 1;
for (const name in SYNTH) {
  const [n, peak, sec, write] = SYNTH[name];
  bank[name] = [];
  for (let v = 0; v < n; v++) {
    const o = buf(sec);
    write(rng(seed++ * 1013), o, v);
    bank[name].push(finish(o, peak));
  }
}
for (const k in bank) for (const x of bank[k]) moved.push(x.buffer);
postMessage(bank, moved);
