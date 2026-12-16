# 54 sn'lik "Son Direniş ve İntikam": şarkı "MEDUSA (Super Slowed)", 87.28 BPM, ölçü 2.75 sn
# Kurgu: şarkının 0–35.78 ve 57.76–76.0 saniyeleri. İki büyük patlama film 22.03 (savaş) ve 44.03 (destek ordusu).
import numpy as np
from zaman import ss
FPS, W, H = 30, 1080, 1920
FRAMES, END = 1620, 54.0
BAR = 2.74993
BEAT = BAR / 8                  # dövüş vuruşu: çift tempo (175)
OFF = .027
SAVAS = OFF + 8 * BAR           # 22.03
DIRENIS = OFF + 13 * BAR        # 35.78
DIKIS = OFF + 14 * BAR          # 38.53 sancak toprağa saplanır
INTIKAM = OFF + 16 * BAR        # 44.03
CUTS = [(0., DIRENIS), (66.005 - 3 * BAR, END - DIRENIS + .02)]      # (şarkıdaki sn, süre)
ISABET = 25.60                  # gülle kuleye çarpar
bar = lambda n, beat=0: OFF + n * BAR + beat * BEAT


def _win(a, b, c, d, t):
    f = lambda p, q: (lambda x: x * x * x * (x * (6 * x - 15) + 10))(np.clip((t - p) / (q - p), 0, 1))
    return f(a, b) * (1 - f(c, d))


_t = np.arange(0, END + 1, 1 / 240)
HIZ = 1 - .74 * _win(25.35, 26.0, 28.2, 29.6, _t) - .52 * _win(31.0, 32.0, 35.0, 36.2, _t) - .50 * _win(47.4, 48.1, 49.2, 50.4, _t)
_S = np.r_[0, np.cumsum((HIZ[1:] + HIZ[:-1]) / 2)] / 240
S = lambda t: float(np.interp(t, _t, _S))                 # film sn → simülasyon sn
film_t = lambda s: float(np.interp(s, _S, _t))
# kar, bayrak, alev saati: başta ağır çekim
_A = np.r_[0, np.cumsum(.40 + .60 * _win(10.5, 13., 98, 99, _t))[:-1]] / 240
_A = np.minimum.accumulate((_A - np.interp(25.35, _t, _A) + 25.35)[::-1])[::-1]
AMB = lambda t: float(np.interp(t, _t, _A)) if t < 25.35 else S(t)
T0 = 18.5                       # ordular yürüyüşe kalkar
CARPISMA = S(30.6)              # simülasyon saatiyle çarpışma
SIMF = int(S(END) * 30) + 4
