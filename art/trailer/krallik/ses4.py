# KIŞ SANCAĞI sesi: şarkı kesiti (33.506 sn'den 30 sn; drop film 15.37) + olaylara bağlı efektler
#   python ses4.py şarkı.mp3 çıktı.wav
import os, sys, subprocess
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman4 as Z
SR = 48000
N = int(Z.END * SR)
R = np.random.default_rng(9)
fr = lambda s: int(round(s * SR))
src = open(os.path.join(D, '..', 'audio.py'), encoding='utf-8').read()
exec(src[src.index('def filt('):src.index('class Bus')] + src[src.index('def clang('):src.index('def near(')])
song, out = sys.argv[1:3]
SFX = os.path.join(D, '..', '..', '..', 'client', 'assets', 'audio', 'sfx')


def load(path, t0=0., dur=None, ch=2):
    a = ['ffmpeg', '-v', 'error', '-ss', f'{t0:.4f}']
    if dur:
        a += ['-t', f'{dur:.3f}']
    raw = subprocess.run(a + ['-i', path, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).astype(float)


m = load(song, Z.SARKI_OFS, Z.END + .5)[:N]
m = np.pad(m, ((0, N - len(m)), (0, 0)))
t = np.arange(N) / SR
ss = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
lp = lambda x, f: sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x, axis=0)
# donma (bullet time): şarkı hafifçe boğulur, sessizlikte zaten susar; drop'ta tam açılır
b1 = ss(Z.DONMA - .4, Z.DONMA + .3, t) * (1 - ss(Z.SESSIZ0 - .3, Z.SESSIZ0, t)) * .55
m1 = lp(m, 900)
mus = m * (1 - b1)[:, None] + m1 * b1[:, None]
g = ss(0, .05, t) * (1 - ss(Z.END - 1.6, Z.END - .05, t))
mus *= g[:, None] * .82


class Bus:
    def __init__(self):
        self.x = np.zeros((N, 2))

    def put(self, s, at, g=1., pan=0.):
        s = np.asarray(s, float)
        if s.ndim == 1:
            s = s[:, None] * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414
        a = fr(at)
        if a < 0:
            s, a = s[-a:], 0
        s = s[:max(0, N - a)]
        self.x[a:a + len(s)] += s * g


b = Bus()
nz = lambda n: R.standard_normal(n)
sfx = lambda nm: load(os.path.join(SFX, nm))


def ruzgar(d, lo=250, hi=1600):
    n = fr(d)
    x = filt(nz(n), lo, hi)
    return x * (.6 + .4 * filt(nz(n), None, 1.5) * 6) * .25


def riser(d, f0=200, f1=4000):
    n = fr(d)
    u = np.arange(n) / n
    x = filt(nz(n), 300, 8000)
    tone = np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** u) / SR) * .25
    return (x * .6 + tone) * u ** 2.2


def ters_swell(d):
    """zaman durur: tersine çekilen nefes"""
    n = fr(d)
    u = np.arange(n) / n
    x = filt(nz(n), 200, 3000) * u ** 3 * (1 - ss(.92, 1, u))
    return x + np.sin(2 * np.pi * np.cumsum(90 + 300 * u) / SR) * u ** 2 * .3


def chime(f0=880, d=2.5):
    n = fr(d)
    tt = np.arange(n) / SR
    return sum(a * np.sin(2 * np.pi * f0 * k * tt) * np.exp(-tt / (d / (1 + k))) for k, a in ((1, 1), (2.01, .5), (3.03, .3), (4.2, .15))) * .3


# 1. dalış: tipi uğultusu ve hızla düşüş
b.put(ruzgar(4.2, 300, 3000) * 2.2 * np.r_[np.linspace(1, .4, fr(4.2))], 0, .8)
b.put(whoosh(2.4, 300, 3500, .75, 2.2), 1.2, .7)
b.put(thud(48, .5), Z.SHOT_T['orbit'][0], .9)
# 2. orbit: sancak dikilir (gümbürtü + altın çan), halka yayılır
b.put(filt(nz(fr(1.0)), 100, 900) * env(fr(1.0), .3, .25) * .4, Z.KALK0, .7)
b.put(blast() * .45, Z.DIKILDI, .9)
b.put(thud(42, .6), Z.DIKILDI, 1.2)
b.put(chime(660), Z.DIKILDI + .05, .35, -.2)
b.put(chime(990, 3), Z.DIKILDI + .15, .25, .3)
for k in range(3):                                   # mevsim değişimlerinde rüzgâr nefesi
    b.put(whoosh(1.3, 400, 2600, .5, 2), (Z.M_ALACA, Z.M_KAR, Z.M_KIS)[k] - .4, .30, (-.6, .6, 0)[k])
b.put(ruzgar(Z.DROP - Z.M_KAR, 400, 2400), Z.M_KAR, .55, .2)
# 3. yaylım: yay sesleri, vızıltı, zaman donar
for k in range(7):
    b.put(sfx(f'bow_{k % 3}.mp3'), Z.OK_ATES - .55 + k * .05 + R.uniform(0, .04), .22, R.uniform(-.8, .8))
for k in range(10):
    b.put(whoosh(R.uniform(.5, .8), 1200, 4200, .7, 2), Z.OK_ATES - .2 + R.uniform(0, .5), .12, R.uniform(-1, 1))
b.put(ters_swell(1.0), Z.DONMA - 1.0, .55)
n_ = fr(Z.COZ - Z.DONMA)
b.put(np.sin(2 * np.pi * 55 * np.arange(n_) / SR) * .25 * ss(0, .2, np.arange(n_) / n_) * (1 - ss(.85, 1, np.arange(n_) / n_)), Z.DONMA, .5)   # donmuş zamanın uğultusu
b.put(riser(Z.DROP - Z.COZ), Z.COZ, .55)
# 4. DROP: oklar saplanır
for k in range(26):
    b.put(thud(R.uniform(90, 160), .08), Z.DROP + R.uniform(-.02, .18), .35, R.uniform(-.8, .8))
b.put(blast() * .5, Z.DROP, .8)
b.put(sfx('warcry_0.mp3'), Z.DROP + .1, .35, -.3)
# 5. mancınık, gülle, yıkım
T_ = Z.SHOT_T
t_firlat = T_['atis'][0] + .35
b.put(filt(nz(fr(.5)), 80, 900) * env(fr(.5), .005, .15), t_firlat, .8)
b.put(thud(60, .3), t_firlat + .05, .9)
b.put(whoosh(2.2, 150, 1800, .8, 1.6), T_['gulle'][0] - .3, .6)
t_isabet = T_['yikim'][0] + (31.24 - 31.15) / .60
b.put(blast(), t_isabet, 1.2)
b.put(thud(36, .8), t_isabet, 1.3)
b.put(sfx('crumble_0.mp3'), t_isabet + .3, .7)
b.put(sfx('crumble_1.mp3'), t_isabet + 1.0, .5, .4)
# 6. çarpışma: kılıç, kalkan, gövde
for k, tk in enumerate(np.arange(T_['carpisma'][0] + .1, T_['girdap'][1], Z.BEAT / 2)):
    if R.random() < .75:
        b.put(sfx(f'sword_{k % 4}.mp3'), tk + R.uniform(0, .05), .35, R.uniform(-.7, .7))
    if k % 3 == 1:
        b.put(sfx(f'shield_{k % 3}.mp3'), tk + .1, .30, R.uniform(-.6, .6))
    if k % 5 == 2:
        b.put(sfx(f'grunt_{k % 5}.mp3'), tk + .15, .25, R.uniform(-.5, .5))
b.put(sfx('clash_0.mp3'), T_['carpisma'][0], .5)
b.put(sfx('clash_2.mp3'), T_['girdap'][0], .45)
# 7. final: rüzgâr, logo vuruşu ve boru
b.put(ruzgar(Z.END - T_['final'][0], 300, 2000) * 1.5, T_['final'][0], .6)
b.put(thud(40, .9), Z.LOGO, 1.1)
b.put(chime(523, 3.5), Z.LOGO + .02, .35)
b.put(sfx('horn_0.mp3'), Z.LOGO + .1, .45)
fx = b.x
mix = mus + fx * .42
mix = np.tanh(mix * 1.05) / np.tanh(1.05)
mix /= max(1e-6, np.abs(mix).max()) / .94
wavfile.write(out, SR, (mix * 32767).astype(np.int16))
print('ses tamam', out, round(np.abs(mix).max(), 3))
