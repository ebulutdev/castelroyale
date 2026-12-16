// Kule İttifakı — Sıfır Dosyalı Prosedürel Web Audio Northgard Ses Motoru
// iOS / Android Expo WebView ve masaüstü tarayıcılarda ilk dokunuşta açılır;
// dokunsal ahşap/demir tıklamaları, kart yelpazesi, çekiç darbesi, Viking savaş borusu ve keşif tınısı üretir.
let ctx = null;
let noiseBuf = null;
let lastCoin = 0;

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (!noiseBuf && ctx) {
    const len = Math.floor(ctx.sampleRate * 0.4);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

export function unlockAudio() {
  ensureCtx();
}

function tone(freq0, freq1, dur, type = 'triangle', vol = 0.14, delay = 0) {
  const c = ensureCtx();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq0, t0);
  if (freq1 !== freq0) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.014, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function burstNoise(dur, freq, q = 1.6, vol = 0.12, delay = 0) {
  const c = ensureCtx();
  if (!c || !noiseBuf) return;
  const t0 = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const flt = c.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.setValueAtTime(freq, t0);
  flt.Q.setValueAtTime(q, t0);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(flt);
  flt.connect(g);
  g.connect(c.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

export const sfx = {
  /** Tok ahşap + demir arayüz tıklaması */
  click() {
    tone(260, 145, 0.055, 'triangle', 0.11);
    burstNoise(0.032, 1800, 2.2, 0.06);
  },
  /** Kart destesi açılırken yumuşak parşömen hışırtısı */
  cardOpen() {
    burstNoise(0.11, 1300, 1.1, 0.09);
    tone(320, 480, 0.08, 'sine', 0.06);
  },
  /** Birlik / tabur seçimi: hafif çelik-altın tını */
  select() {
    tone(587, 740, 0.08, 'triangle', 0.08);
    tone(880, 1174, 0.11, 'sine', 0.06, 0.035);
  },
  /** Yürüyüş / sancak dikme emri */
  order() {
    tone(170, 95, 0.08, 'triangle', 0.13);
    tone(520, 660, 0.09, 'triangle', 0.07, 0.04);
  },
  /** Bina / kamp kurulumu: çekiç darbesi + sıcak altın tını */
  build() {
    tone(135, 58, 0.13, 'triangle', 0.20);
    burstNoise(0.075, 650, 1.3, 0.14);
    tone(440, 554, 0.16, 'triangle', 0.08, 0.05);
    tone(659, 659, 0.19, 'sine', 0.07, 0.10);
  },
  /** Kule yükseltme: yükselen altın akor */
  upgrade() {
    tone(523, 523, 0.12, 'triangle', 0.09, 0.0);
    tone(659, 659, 0.14, 'triangle', 0.09, 0.06);
    tone(784, 1046, 0.22, 'sine', 0.10, 0.12);
  },
  /** Ana kule dokunuşu (asker üretim hızlandırma) */
  towerTap() {
    tone(195, 115, 0.07, 'triangle', 0.13);
    tone(780, 980, 0.07, 'sine', 0.05, 0.015);
  },
  /** Yetersiz altın uyarısı */
  deny() {
    tone(160, 115, 0.09, 'sawtooth', 0.08);
    tone(130, 95, 0.11, 'sawtooth', 0.08, 0.08);
  },
  /** SALDIRI: Kuzey Viking savaş borusu! */
  attack() {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime;
    for (const [f, v] of [[146.8, 0.13], [220.0, 0.09], [293.7, 0.06]]) {
      const o = c.createOscillator();
      const flt = c.createBiquadFilter();
      const g = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.96, t0);
      o.frequency.linearRampToValueAtTime(f, t0 + 0.14);
      o.frequency.setValueAtTime(f, t0 + 0.58);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(360, t0);
      flt.frequency.linearRampToValueAtTime(920, t0 + 0.22);
      flt.frequency.exponentialRampToValueAtTime(420, t0 + 0.85);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(v, t0 + 0.12);
      g.gain.setValueAtTime(v * 0.88, t0 + 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.92);
      o.connect(flt);
      flt.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.95);
    }
  },
  /** Gözcü yeni bulut bölgesi açtığında kuzey rüzgâr çanı */
  reveal() {
    burstNoise(0.26, 900, 0.9, 0.07);
    tone(587, 587, 0.24, 'sine', 0.07, 0.03);
    tone(880, 1174, 0.34, 'sine', 0.07, 0.12);
  },
  /** Çok hafif altın/erzak tınısı (spam yapmaması için kısıtlı) */
  coin() {
    const now = performance.now();
    if (now - lastCoin < 900) return;
    lastCoin = now;
    tone(1174, 1568, 0.09, 'sine', 0.038);
  },
  /** Mevsim değişimi: zarif kuzey arp / boynuz tınısı */
  seasonChange(season) {
    if (season === 'winter') {
      burstNoise(0.45, 520, 0.7, 0.06);
      tone(392, 330, 0.42, 'sine', 0.065);
      tone(587, 523, 0.48, 'triangle', 0.045, 0.12);
    } else if (season === 'spring') {
      burstNoise(0.28, 860, 0.9, 0.05);
      tone(523, 659, 0.26, 'sine', 0.055);
      tone(784, 1046, 0.34, 'sine', 0.048, 0.10);
    } else if (season === 'autumn') {
      burstNoise(0.32, 780, 1.0, 0.05);
      tone(440, 392, 0.35, 'triangle', 0.055);
    } else {
      tone(587, 740, 0.30, 'sine', 0.05);
    }
  },
  /** Ok fırlatma vınlaması */
  bow() {
    burstNoise(0.06, 2200, 1.8, 0.065);
    tone(420, 210, 0.075, 'triangle', 0.05);
  },
  /** Kılıç / zırh çarpışması */
  sword() {
    burstNoise(0.05, 3100, 3.2, 0.075);
    tone(980, 620, 0.065, 'sawtooth', 0.038);
  },
  /** Yabani kurt hırıltısı / ısırığı */
  wolfBite() {
    tone(145, 78, 0.11, 'sawtooth', 0.075);
    burstNoise(0.08, 720, 1.4, 0.08, 0.02);
  },
  /** Kurt uluması (savaş başlangıcı) */
  wolfHowl() {
    tone(290, 460, 0.22, 'triangle', 0.06);
    tone(460, 340, 0.34, 'sine', 0.055, 0.18);
  },
  /** Alfa Kurt sürü baskını çağrısı: çok sesli uzak kuzey uluması + rüzgâr */
  wolfPackHowl() {
    burstNoise(0.55, 420, 0.8, 0.055);
    tone(240, 440, 0.32, 'triangle', 0.085, 0.0);
    tone(440, 310, 0.58, 'sine', 0.080, 0.28);
    tone(310, 520, 0.28, 'sine', 0.052, 0.22);
    tone(520, 360, 0.48, 'sine', 0.048, 0.46);
  },
  /** Kurt İni çöküşü: tok granit moloz + fetih tınısı */
  denCollapse() {
    tone(110, 42, 0.34, 'sawtooth', 0.14);
    burstNoise(0.32, 360, 0.9, 0.16);
    tone(523, 659, 0.18, 'triangle', 0.08, 0.12);
    tone(784, 1046, 0.26, 'sine', 0.085, 0.22);
  },
  /** Yeni asker üretildi bildirimi */
  spawn() {
    tone(440, 587, 0.07, 'triangle', 0.055);
    tone(659, 784, 0.09, 'sine', 0.045, 0.04);
  },
};
