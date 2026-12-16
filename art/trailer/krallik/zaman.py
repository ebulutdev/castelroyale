# 48 sn'lik film: şarkı "Jane! – Hoodtrap", 146 BPM. Kullanıcının istediği aralık: şarkının 1:00–2:00 arası.
# Kurgu (ölçü = 1.6438 sn, ekler tam ölçü başında): 65.75–85.48 · 105.21–118.36 · 85.48–100.x
FPS, W, H = 30, 1080, 1920
FRAMES = 1440
BEAT = 60 / 146
BAR = 4 * BEAT
CUTS = [(40, 12), (64, 8), (52, 9.21)]          # (şarkıdaki ölçü, kaç ölçü)
# Film bölümleri (sn)
DROP1 = 4 * BAR         # 6.58  ilk patlama: 8 krallık turu
SESSIZ = 12 * BAR       # 19.73 karanlık ve sessizlik, kamera süzülür
SAVAS = 16 * BAR        # 26.30 ikinci patlama: hücum
CARPISMA = 20 * BAR     # 32.88 ordular çarpışır
SON = 28 * BAR          # 46.03 müzik susar, göz gözü görmez
END = FRAMES / FPS


def bar(n, beat=0):
    return n * BAR + beat * BEAT


def ss(a, b, x):
    t = min(max((x - a) / (b - a), 0.), 1.)
    return t * t * (3 - 2 * t)


def loud(t):
    """Şarkının dolu çaldığı anlar (kamera vuruşu için 0..1)"""
    return 1. if DROP1 <= t < SESSIZ or SAVAS <= t < SON else 0.


def kick(t, d=.10):
    import math
    return math.exp(-((t % BEAT) / d))
