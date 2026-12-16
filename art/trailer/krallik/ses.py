# Ses: şarkı (zaman.CUTS ile eklenmiş, 1:00–2:00 arası) + filmdeki gerçek olaylara oturan efektler
#   python ses.py şarkı.mp3 olay.json çıktı.wav
import os, sys, json, subprocess
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d, uniform_filter1d
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman as Z
SR = 48000
N = Z.FRAMES * SR // Z.FPS
R = np.random.default_rng(5)
fr = lambda s: int(round(s * SR))
src = open(os.path.join(D, '..', 'audio.py'), encoding='utf-8').read()
exec(src[src.index('def filt('):src.index('class Bus')] + src[src.index('def clang('):src.index('def near(')])
song, olay, out = sys.argv[1:4]
E_ = json.load(open(olay))


class Bus:
    def __init__(self):
        self.x = np.zeros((N, 2))

    def put(self, s, at, g=1., pan=0.):
        a = fr(at)
        if a < 0:
            s, a = s[-a:], 0
        s = s[:max(0, N - a)]
        self.x[a:a + len(s)] += s[:, None] * g * 1.414 * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)])


b = Bus()
KL = [clang(R.uniform(1100, 2500), R.uniform(.10, .32)) for _ in range(24)]
TH_ = [thud(R.uniform(70, 120), R.uniform(.09, .16)) for _ in range(10)]
SH = [shield_hit() for _ in range(6)]
BL = [blast() for _ in range(5)]
pick = lambda L: L[R.integers(len(L))]
near = lambda d, r: 1 / (1 + (d / r) ** 1.5)
hits = [e for e in E_['olay'] if e[0] == 'darbe']
# dövüş: her 60 ms'lik dilimde en yakın birkaç darbe
slot = {}
for e in hits:
    slot.setdefault(int(e[1] / .06), []).append(e)
for L in slot.values():
    for _, t, d, p, g in sorted(L, key=lambda e: e[2])[:3]:
        k = near(d, 14) * R.uniform(.6, 1.1)
        b.put(pick(KL), t, .34 * k, p * .8)
        b.put(pick(TH_), t, .5 * k, p * .8)
        if R.random() < .25:
            b.put(pick(SH), t, .35 * k, p * .8)
for tur, t, d, p, g in E_['olay']:
    if tur == 'firlat':
        k = near(d, 45)
        b.put(whoosh(.9, 130, 700, .35, 1.6), t - .3, .8 * k, p)
        b.put(thud(58, .22), t, 1.0 * k, p)
        b.put(pick(SH)[:fr(.3)], t, .4 * k, p)
    elif tur == 'vizilti':
        b.put(whoosh(.95, 300, 1500, .93, 2.2), t, .34 * near(d, 45), p)
    elif tur == 'patlama':
        b.put(pick(BL), t, .85 * near(d, 50), p * .7)
    elif tur == 'yikim':
        b.put(pick(BL), t, 1.25 * near(d, 60), p * .5)
        b.put(pick(BL), t + .28, .6 * near(d, 60), p * .5)
        b.put(thud(40, .5), t, 1.3 * near(d, 60))
# yaylımlar: her ölçü başı kirişler, sonra ıslık
for n in range(16, 29):
    for _ in range(9):
        b.put(bow(), Z.bar(n) + R.uniform(0, .18), .12, R.uniform(-1, 1))
    for _ in range(7):
        b.put(whoosh(R.uniform(.5, .9), 1100, 3800, .6, 2), Z.bar(n) + R.uniform(.1, .9), .07, R.uniform(-1, 1))
for c in E_['kesme']:
    b.put(whoosh(.42, 260, 1500, .62, 1.8), c - .26, .34, R.uniform(-.3, .3))


def crowd(a, z, g, peak=.35, lo=1.):
    """Kalabalık uğultusu / savaş narası"""
    n = fr(z - a)
    t, x = np.arange(n) / SR, np.zeros(n)
    for _ in range(34):
        f0 = lo * R.uniform(95, 215) * (1 + .06 * np.sin(2 * np.pi * R.uniform(.5, 2.5) * t + R.uniform(0, 6)))
        x += ((np.cumsum(f0) / SR + R.random()) % 1 - .5) * (.6 + .4 * np.sin(2 * np.pi * R.uniform(1, 4) * t + R.uniform(0, 6)))
    x = filt(x, 480, 900) + .5 * filt(x, 1000, 1500) + .5 * filt(noise_(n), 700, 3000)
    v = np.arange(n) / n
    b.put(x / (np.abs(x).max() + 1e-9) * np.where(v < peak, (v / peak) ** 1.5, ((1 - v) / (1 - peak)) ** 1.2), a, g)


def noise_bed(a, z, lo, hi, g, f=.3):
    n = fr(z - a)
    v = np.arange(n) / n
    t = np.arange(n) / SR
    e = np.minimum(1, np.minimum(v, 1 - v) / f)
    for p in (-.7, .7):
        b.put(filt(noise_(n), lo, hi) * e * (.65 + .35 * np.sin(2 * np.pi * .23 * t + p * 3)), a, g, p)


noise_bed(-.5, 4.6, 180, 900, .16)                       # deniz
noise_bed(12, 34, 300, 900, .10)                         # rüzgâr
noise_bed(24, 48.6, 350, 1300, .15, .12)                 # tipi
for k in range(4):                                       # selam: "hey!" iki vuruşta bir
    crowd(Z.bar(6, 2 * k) + .28, Z.bar(6, 2 * k) + .75, .34, .3)
for u in np.arange(Z.SESSIZ + .2, Z.SAVAS, Z.BEAT * 2):  # yürüyüş adımları
    k = .5 * (1 - .7 * (u - Z.SESSIZ) / 6.6)
    b.put(thud(52, .14), u, .7 * k)
    for _ in range(5):
        b.put(filt(noise_(fr(.16)), 130, 1200) * env(fr(.16), .001, .035), u + R.uniform(0, .05), .5 * k, R.uniform(-.9, .9))
crowd(Z.SAVAS - .6, Z.SAVAS + 5.5, .34, .25)             # hücum narası
crowd(Z.CARPISMA - .8, Z.CARPISMA + 3.5, .42, .3)
crowd(Z.SON - 1.0, 48.4, .20, .4)
for u in np.arange(Z.SAVAS + .2, Z.CARPISMA, .085):      # atlar
    b.put(hoof(), u + R.uniform(-.03, .03), .30, R.uniform(-1, 1))
sfx = b.x
k = fr(1.1)
ir = np.stack([noise_(k), noise_(k)], 1) * np.exp(-np.arange(k) / SR / .28)[:, None]
ir /= np.sqrt((ir ** 2).sum(0))
M = N + k
wet = np.stack([np.fft.irfft(np.fft.rfft(sfx[:, c], M) * np.fft.rfft(ir[:, c], M), M)[:N] for c in (0, 1)], 1)
sfx = np.tanh((sfx + .22 * wet) * .9)
# ---- şarkı: ek yerleri ölçü başında, 12 ms yumuşak geçiş
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', song, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
S = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
mus = np.zeros((N, 2))
at, x = 0., fr(.012)
for i, (m, n) in enumerate(Z.CUTS):
    s0, a, L = fr(m * Z.BAR), fr(at), fr(n * Z.BAR)
    s0, a, L = s0 - (x if i else 0), a - (x if i else 0), L + (x if i else 0)
    L = min(L, N - a)
    seg = S[s0:s0 + L].copy()
    if i:
        w = np.linspace(0, 1, x)[:, None]
        seg[:x] = seg[:x] * w + mus[a:a + x] * (1 - w)
    mus[a:a + L] = seg
    print(f'şarkı {m * Z.BAR:.2f}–{(m + n) * Z.BAR:.2f} → film {at:.2f}')
    at += n * Z.BAR
f = fr(.5)
duck = np.ones(N)
mix = mus * .80 + sfx * .60
mix[-f:] *= np.linspace(1, 0, f)[:, None] ** .7
pk = np.abs(mix).max(1)
w = fr(.004)
g = np.minimum(1, .89 / np.maximum(maximum_filter1d(pk, w * 2), 1e-6))
mix *= uniform_filter1d(g, w)[:, None]
wavfile.write(out, SR, (mix * 32767).astype(np.int16))
rms = lambda q: float(np.sqrt((q ** 2).mean()))
print(f'SES {len(mix) / SR:.3f} sn tepe {np.abs(mix).max():.2f} şarkı {rms(mus * .8):.3f} efekt {rms(sfx * .6):.3f}')
for a in range(0, 48, 4):
    q = slice(fr(a), fr(a + 4))
    print(a, f'şarkı {rms(mus[q] * .8):.3f} efekt {rms(sfx[q] * .6):.3f}')
