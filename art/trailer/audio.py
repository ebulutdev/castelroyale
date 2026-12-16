# Ses: ELECTROSOULS (0:26.25–0:56.25) + zaman tablosuna (beats.py) oturan savaş efektleri.
#   python art/trailer/audio.py --music=sarki.mp3 --out=ses.wav
# Efekt kuyruğu filmin başına sarılır: ses de görüntü gibi kusursuz döner.
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import beats

SR = 48000
OPT = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
R = np.random.default_rng(7)
N = beats.FRAMES * SR // beats.FPS
fr = lambda u: int(round(u / beats.UPS * SR))       # birim → örnek


def filt(x, lo=None, hi=None, order=2):
    if lo and hi:
        return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)
    return sosfilt(butter(order, lo or hi, 'high' if lo else 'low', fs=SR, output='sos'), x)


def env(n, a, d):
    t = np.arange(n) / SR
    return np.minimum(t / max(a, 1e-4), 1) * np.exp(-t / d)


def noise_(n):
    return R.standard_normal(n)


class Bus:
    def __init__(self):
        self.x = np.zeros((N, 2))

    def put(self, s, at, gain=1.0, pan=0.0):
        g = np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414 * gain
        idx = (fr(at) + np.arange(len(s))) % N          # döngüsel
        self.x[idx] += s[:, None] * g


def clang(f0, d=0.35):
    """Kılıç: uyumsuz metal modları + sert temas tıkırtısı."""
    n = int(SR * d * 3)
    t = np.arange(n) / SR
    s = sum(a * np.sin(2 * np.pi * f0 * r * t * (1 + R.uniform(-.002, .002)) + R.uniform(0, 6)) * np.exp(-t / (d * k))
            for r, a, k in ((1, 1, 1), (1.51, .7, .8), (2.32, .65, .6), (2.89, .5, .5), (4.13, .4, .35), (5.4, .3, .25), (7.2, .2, .15)))
    return s * 0.25 + filt(noise_(n), 2500, 9000) * env(n, .0005, .012) * 0.9


def thud(f0=95, d=0.12):
    n = int(SR * .5)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * (f0 * t + 45 * .03 * (1 - np.exp(-t / .03)))) * env(n, .001, d) + filt(noise_(n), 200, 1800) * env(n, .001, .035) * .6


def shield_hit():
    n = int(SR * 1.2)
    t = np.arange(n) / SR
    wood = sum(a * np.sin(2 * np.pi * f * t) * env(n, .0005, d) for f, a, d in ((168, 1, .10), (271, .7, .07), (432, .5, .05), (690, .35, .03)))
    buzz = np.sin(2 * np.pi * 92 * t) * env(n, .005, .28) * (0.5 + 0.5 * np.sin(2 * np.pi * 27 * t)) * .35      # saplanan okun titremesi
    return wood + filt(noise_(n), 900, 7000) * env(n, .0003, .03) * 1.3 + buzz


def bow():
    n = int(SR * .4)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * 138 * t + 2.5 * np.exp(-t / .02)) * env(n, .001, .05) + filt(noise_(n), 1200, 6000) * env(n, .001, .03) * .8


def whoosh(units, lo, hi, peak=0.5, sharp=2.0):
    n = fr(units)
    u = np.arange(n) / n
    e = np.where(u < peak, (u / peak) ** sharp, ((1 - u) / (1 - peak)) ** sharp)
    return (filt(noise_(n), lo, lo * 2.2) * (1 - e * .6) + filt(noise_(n), hi, hi * 2.0) * e) * e


def hoof():
    n = int(SR * .12)
    return filt(noise_(n), 90, 700) * env(n, .001, .022) * 1.6 + np.sin(2 * np.pi * 74 * np.arange(n) / SR) * env(n, .001, .03)


def blast():
    n = int(SR * 3.2)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * (38 * t + 70 * .10 * (1 - np.exp(-t / .10)))) * env(n, .002, .5) * 1.2 + filt(noise_(n), 60, 900) * env(n, .002, .40) + filt(noise_(n), 900, 5000) * env(n, .001, .12) * .6
    for _ in range(70):                     # yağan taş ve kereste
        k, m = int(R.uniform(.35, 2.4) * SR), int(SR * .12)
        s[k:k + m] += filt(noise_(m), R.uniform(150, 500), R.uniform(900, 2600)) * env(m, .001, .02) * R.uniform(.1, .5)
    return s


def near(u):
    """Kameranın savaşa yakınlığı: uzakta kısık, düellonun içinde yüksek."""
    return float(np.interp(u, [0, 12, 45, 80, 160, 200, 235, 250, 278, 280, 300, 340, 440, 480, 545, 570, 596, 604, 640],
                           [.10, .12, .2, .2, .14, .2, .5, .12, .04, .5, .45, 1, .8, .7, .6, .5, .1, .1, .10]))


def build_sfx():
    b, T = Bus(), beats.unit_time
    grid = np.arange(0, beats.END, .25)
    times = np.array([T(u) for u in grid])
    for t in range(0, int(times[grid < beats.SWAP].max()), 10):     # düello darbeleri: hepsi vuruşta
        u = float(grid[np.searchsorted(times, t)])
        for k in range(3):
            g = near(u) * R.uniform(.14, .36)
            b.put(clang(R.uniform(1150, 2500), R.uniform(.10, .26)), u + R.uniform(0, .4) * (k > 0), g, R.uniform(-.9, .9))
            b.put(thud(R.uniform(80, 130)), u, g * .6, R.uniform(-.7, .7))
    for a, z, g in ((38, 80, .34), (482, 575, .42)):                # dörtnal: süvari kolu ve hücum
        for u in np.arange(a, z, 1.25):
            b.put(hoof(), u + R.uniform(-.25, .25), g * min(1, (u - a) / 8, (z - u) / 12) * R.uniform(.6, 1), R.uniform(-1, 1))
    b.put(whoosh(34, 240, 1500, .75, 2), 12, .40)                   # dalış
    n = fr(24)
    b.put(filt(noise_(n), 300, 900) * np.linspace(0, 1, n) ** 3 * (np.sin(np.arange(n) / SR * 2 * np.pi * 34) > .2), 174, .16, .4)      # yay gerilmesi
    for rel in (beats.RELEASE, beats.VOLLEY2):
        for k in range(4):
            b.put(bow(), rel + k * .15, .55, -.5 + .33 * k)
        for k in range(16):
            b.put(whoosh(R.uniform(6, 12), 900, 3600, .6, 2), rel + R.uniform(1, 12), .10, R.uniform(-1, 1))
    b.put(whoosh(44, 700, 2200, .25, 1.3), beats.RELEASE + 1, .32, .1)      # takip edilen ok
    for k in range(3):                                              # sessizlik: kalp atışı
        b.put(thud(48, .12), beats.BREATH[0] + 10 * k, .40)
        b.put(thud(44, .10), beats.BREATH[0] + 10 * k + 2.6, .24)
    b.put(shield_hit(), beats.DROP, 1.5)
    b.put(clang(1480, .5), beats.DROP, .5, -.2)
    for f0, p in ((1180, -.5), (1560, .4), (2050, 0)):              # atlıların kılıçları
        b.put(clang(f0, .5), beats.CLASH, .55, p)
    b.put(thud(70, .2), beats.CLASH, 1.0)
    b.put(whoosh(26, 300, 1300, .85, 2), beats.KILL - 25, .40)      # sıçrayış
    b.put(clang(1320, .7), beats.KILL, .8)
    b.put(thud(62, .25), beats.KILL, 1.3)
    b.put(shield_hit(), beats.KILL, .7)
    b.put(whoosh(40, 180, 700, .97, 2.6), beats.BLAST - 40, .75, -.3)       # gülle geliyor
    b.put(blast(), beats.BLAST, 1.5, -.1)
    b.put(whoosh(22, 260, 900, .5, 1.5), beats.SWAP - 11, .45)      # bulut
    return b.x


def load_music(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', OPT.get('offset', str(beats.SONG_AT)), '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
    k = int(SR * .012)                      # ek yeri: pencerenin hemen sonrası başa yumuşakça geçer (tık sesi olmaz)
    w = np.linspace(0, 1, k)[:, None]
    y = x[:N].copy()
    y[:k] = y[:k] * w + x[N:N + k] * (1 - w)
    return y


def main():
    if 'ep' in OPT:
        import ses_ep
        sfx = ses_ep.build(int(OPT['ep']), globals())
    else:
        sfx = build_sfx()
    k = int(SR * .9)                                        # açık alan yankısı
    ir = np.stack([noise_(k), noise_(k)], 1) * np.exp(-np.arange(k) / SR / .22)[:, None]
    ir /= np.sqrt((ir ** 2).sum(0))
    wet = np.stack([np.fft.irfft(np.fft.rfft(sfx[:, c]) * np.fft.rfft(ir[:, c], N), N) for c in (0, 1)], 1)
    sfx = np.tanh((sfx + .20 * wet) * .9)
    mus = load_music(OPT['music'])
    mix = mus * .80 + sfx * .62                             # şarkı önde, efektler altında
    pk = np.abs(mix).max(1)                                 # bakışımlı sınırlayıcı (bozulma yok)
    win = int(SR * .004)
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    g = np.minimum(1, .89 / np.maximum(maximum_filter1d(pk, win * 2, mode='wrap'), 1e-6))
    mix *= uniform_filter1d(g, win, mode='wrap')[:, None]
    out = OPT.get('out', 'trailer.wav')
    wavfile.write(out, SR, (mix * 32767).astype(np.int16))
    rms = lambda x: float(np.sqrt((x ** 2).mean()))
    print('SES', out, f'{len(mix) / SR:.3f} sn, tepe {np.abs(mix).max():.2f}, şarkı rms {rms(mus * .8):.3f}, efekt rms {rms(sfx * .62):.3f}')


main()
