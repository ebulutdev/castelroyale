# SON NEFES sesi: şarkı kesiti (ritme oturan) + olaylara bağlı efektler + boğuk/rüya filtreleri
#   python ses3.py şarkı.mp3 çıktı.wav
import os, sys, subprocess
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman3 as Z
SR = 48000
N = int(Z.END * SR)
R = np.random.default_rng(5)
fr = lambda s: int(round(s * SR))
src = open(os.path.join(D, '..', 'audio.py'), encoding='utf-8').read()
exec(src[src.index('def filt('):src.index('class Bus')] + src[src.index('def clang('):src.index('def near(')])
song, out = sys.argv[1:3]

# ---- şarkı kesiti
raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{Z.OFS:.4f}', '-t', f'{Z.END + .5:.3f}', '-i', song, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
m = np.frombuffer(raw, np.float32).reshape(-1, 2)[:N].astype(float)
m = np.pad(m, ((0, N - len(m)), (0, 0)))
t = np.arange(N) / SR
ss = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
lp = lambda x, f: sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x, axis=0)
m700, m250 = lp(m, 700), lp(lp(m, 260), 260)
# boğukluk: okdan sonra kulak çınlar, rüyada açılır, kapanırken yeniden boğulur, drop'ta tamamen açılır; sonda yine boğulur
b1 = ss(Z.ISABET - .05, Z.ISABET + .25, t) * (1 - ss(Z.GECIS - .1, Z.GECIS + .25, t)) \
    + ss(Z.KARAR, Z.KARAR + 1.0, t) * (1 - ss(Z.UYAN - .02, Z.UYAN, t)) \
    + ss(Z.DUSER_KILIC, 37.0, t)
b2 = ss(Z.KAPAN - .3, Z.UYAN - .25, t) * (1 - ss(Z.UYAN - .02, Z.UYAN, t)) + ss(37.0, 39.0, t)
b1 = np.clip(b1, 0, 1)
b2 = np.clip(b2, 0, 1)
mus = m * (1 - b1)[:, None] + (m700 * (1 - b2)[:, None] + m250 * b2[:, None]) * b1[:, None] * 1.25
g = 1 - .35 * ss(Z.UYAN - 1.2, Z.UYAN - .05, t) * (1 - ss(Z.UYAN - .02, Z.UYAN, t))       # drop öncesi kısa nefes
g *= (1 - ss(38.4, 40.0, t)) * ss(0, .15, t)
mus *= g[:, None] * .80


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
nz = lambda n: R.standard_normal(n)


def islik(d=.6):
    """okun ıslığı: soldan yaklaşan, yükselen perde"""
    n = fr(d)
    u = np.arange(n) / n
    f = 2600 + 1800 * u ** 2
    ph = np.cumsum(f) / SR
    return (np.sin(2 * np.pi * ph) * .25 + filt(nz(n), 2500, 7000) * .7) * u ** 2.5


def kalp(t0):
    n = fr(.5)
    tt = np.arange(n) / SR
    s = np.sin(2 * np.pi * 48 * tt) * np.exp(-tt / .07) + .6 * np.sin(2 * np.pi * 42 * np.maximum(tt - .17, 0)) * np.exp(-np.maximum(tt - .17, 0) / .07) * (tt > .17)
    return filt(s, None, 150) * 1.6


def cinlama(d):
    n = fr(d)
    tt = np.arange(n) / SR
    return np.sin(2 * np.pi * 6200 * tt) * .5 * (1 + .1 * np.sin(tt * 3))


def kukre(d=1.4):
    n = fr(d)
    tt = np.arange(n) / SR
    f0 = 120 + 25 * np.sin(np.minimum(tt / d, 1) * np.pi)
    ph = np.cumsum(f0) / SR
    v = sum(np.sin(2 * np.pi * k * ph) / k ** .8 for k in range(1, 18))
    v = v * (1 + .5 * filt(nz(n), 30, 120)) + filt(nz(n), 300, 3000) * 1.2
    v = filt(v, 300, 900) * .6 + filt(v, 900, 3200)
    e = np.minimum(tt / .08, 1) * np.clip((d - tt) / .4, 0, 1)
    return np.tanh(v * 1.5) * e


def camur(d=.6):
    n = fr(d)
    x = filt(nz(n), 150, 1500) * env(n, .003, .12)
    h = thud(55, .25)[:n]
    x[:len(h)] += h * .9
    return x


def ruzgar(d):
    n = fr(d)
    x = filt(nz(n), 300, 1500)
    return x * (.6 + .4 * np.sin(np.arange(n) / SR * .7)) * .25


def ates(d):
    n = fr(d)
    x = filt(nz(n), 200, 900) * .35
    c = np.zeros(n)
    for i in R.integers(0, n, int(d * 40)):
        k = min(n - i, 600)
        c[i:i + k] += nz(k) * np.exp(-np.arange(k) / 80) * R.uniform(.3, 1.)
    return x + filt(c, 1500, 8000) * .5


# 1. yürüyüş: zırh şıkırtısı, rüzgâr, ıslık, isabet, düşüş
b.put(ruzgar(Z.GECIS), 0, .5)
for k in range(int(Z.ISABET / .72)):
    b.put(filt(nz(fr(.12)), 2000, 7000) * env(fr(.12), .002, .03) * .25, .2 + k * .72 + R.uniform(0, .05), .5, R.uniform(-.5, .5))
b.put(islik(.55), Z.ISABET - .55, .7, -.7)
b.put(thud(70, .25), Z.ISABET, 1.4)
b.put(clang(900, .2), Z.ISABET, .35)
b.put(camur(.8), Z.DUSUS, 1.2)
for k, tk in enumerate(np.arange(Z.DUSUS + .3, Z.GECIS, .92)):
    b.put(kalp(tk), tk, .9 * (1 - k * .06))
b.put(cinlama(Z.GECIS - Z.ISABET), Z.ISABET, .035)
# 2-3. rüya: kuş, rüzgâr, kahkaha yerine yumuşak nefes; sonra çınlama ve kalp
b.put(filt(nz(fr(.5)), 2000, 9000) * env(fr(.5), .05, .2), Z.GECIS - .05, .6)       # beyaz parlama sesi
b.put(ruzgar(Z.UYAN - Z.GECIS), Z.GECIS, .7, .3)
for k in range(12):
    tk = Z.GECIS + .4 + k * .26 + R.uniform(0, .1)
    n = fr(.09)
    tt = np.arange(n) / SR
    b.put(np.sin(2 * np.pi * (3400 + 900 * np.sin(tt * 90)) * tt) * env(n, .005, .03), tk, .05, R.uniform(-.8, .8))
b.put(cinlama(Z.UYAN - Z.KARAR), Z.KARAR, .06)
for k, tk in enumerate(np.arange(Z.KARAR, Z.UYAN - .2, .62)):
    b.put(kalp(tk), tk, .7 + .05 * k)
# 4. uyanış: drop'ta patlama, ateş yatağı, kükreme
b.put(blast(), Z.UYAN, 1.1, -.2)
b.put(thud(40, .5), Z.UYAN, 1.2)
b.put(ates(Z.END - Z.UYAN), Z.UYAN, .55)
b.put(filt(nz(fr(.25)), 300, 2000) * env(fr(.25), .002, .06), Z.KAVRAR + .3, .7)
b.put(kukre(1.3), Z.KUKRE - .25, .65)
# 5. savaş: her darbede kılıç, gövde, bazen kalkan
KL = [clang(R.uniform(1100, 2500), R.uniform(.10, .32)) for _ in range(16)]
for k, d in enumerate(Z.DARBE):
    b.put(KL[k % 16], d, .55, R.uniform(-.3, .3))
    b.put(thud(R.uniform(70, 110), .14), d + .02, .8)
    b.put(whoosh(.35, 400, 2500, .8, 2.), d - .3, .35, R.uniform(-.5, .5))
    if k % 3 == 1:
        b.put(shield_hit(), d + .05, .4)
for ft, s_ in ((Z.UYAN + 2 * Z.BEAT, 1.6), (Z.KUKRE, 1.8), (Z.SAVAS + Z.BAR, 1.6), (Z.SAVAS + 2 * Z.BAR, 1.8), (Z.SAVAS + 3 * Z.BAR, 1.5), (Z.SAVAS + 4 * Z.BAR, 1.9), (Z.SAVAS + 5 * Z.BAR, 1.6), (Z.SAVAS + 6 * Z.BAR, 1.7), (Z.SAVAS + 6.5 * Z.BAR, 1.5)):
    b.put(blast(), ft, .55 * s_ / 1.7, R.uniform(-.7, .7))
for k in range(30):          # alevli ok yağmuru vızıltısı
    b.put(whoosh(R.uniform(.5, .9), 1100, 3800, .6, 2), Z.UYAN + R.uniform(0, Z.SAVAS_SON - Z.UYAN), .08, R.uniform(-1, 1))
# 6. veda: kılıç toprağa, diz, yüzüstü
b.put(clang(700, .5), Z.DUSER_KILIC + .3, .35)
b.put(thud(60, .2), Z.DUSER_KILIC + .32, .7)
b.put(thud(80, .18), Z.DIZ + .3, .8)
b.put(camur(.9), Z.YIGILIR + .35, 1.0)
fx = b.x
fx *= (1 - .55 * ss(Z.DUSER_KILIC, 37.5, t) - .45 * ss(37.5, 39.8, t))[:, None]
fx *= np.where((t > Z.KAPAN) & (t < Z.UYAN), .5, 1)[:, None]
mix = mus + fx * .55
mix = np.tanh(mix * 1.1) / np.tanh(1.1)
mix /= max(1e-6, np.abs(mix).max()) / .93
wavfile.write(out, SR, (mix * 32767).astype(np.int16))
print('ses tamam', out, round(np.abs(mix).max(), 3))
