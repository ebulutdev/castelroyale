# SON NEFES — 40 sn'lik kısa film zaman çizelgesi (film saniyesi).
# Müzik: HOT GIRL BUMMER X HARDTEKK (Super Slowed), 115.1 BPM. Şarkıdan 2.13–42.13 kesilir; drop film 14.59'a düşer.
import numpy as np

FPS, W, H = 30, 1080, 1920
END = 40.0
FRAMES = int(END * FPS)
BEAT = .52107
BAR = 4 * BEAT                       # 2.084
DROP_SARKI = 16.72                   # şarkıda drop
UYAN = 7 * BAR                       # 14.59 drop: gözler açılır
OFS = DROP_SARKI - UYAN              # şarkı sn = film sn + OFS
T0 = 0.0
# ---- 1. sessiz yürüyüş ve darbe
ISLIK = 4.20                         # okun ıslığı
ISABET = 9 * BEAT                    # 4.69 ok göğse saplanır (girişin ilk notası)
DUSUS = 5.85                         # sırtüstü çamura değer
# ---- 2. göz açısı ve eşleşen kesme
POV = 3 * BAR                        # 6.25 bas girer
EL = 7.45                            # titreyen el kalkar
GECIS = 19 * BEAT                    # 9.90 match-cut: çamur → çayır
# ---- 3. sahte cennet
TUTAR = 5 * BAR                      # 10.42 sevgilinin eli tutar
KOS = 10.95                          # el ele koşarlar
KARAR = 23 * BEAT                    # 11.98 tek bas vuruşu: kenarlar kararır, sesler boğulur
KAPAN = 13.55                        # göz kapakları iner (yükselen gerilim)
# ---- 4. yeniden doğuş (drop)
BAKAR = UYAN + 2 * BEAT              # 15.63 göğsündeki kırık oka bakar
KAVRAR = UYAN + 3 * BEAT             # 16.15 kılıcı kavrar
KUKRE = UYAN + 6 * BEAT              # 17.72 kükrer
SAVAS = 9 * BAR                      # 18.76 FPV savaş
SAVAS_SON = SAVAS + 28 * BEAT        # 33.35
# ---- 6. zafer ve veda
SAFAK = 31.0
DUSER_KILIC = SAVAS_SON + 2 * BEAT   # 34.39
DIZ = DUSER_KILIC + BEAT             # 34.91
YIGILIR = DIZ + 2 * BEAT             # 35.95
KARAR_SON = 38.6


def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bar(n, beat=0):
    return n * BAR + beat * BEAT


# Savaştaki darbeler: her iki vuruşta bir. Kahraman bunlarda vurur, düşman bu anda düşer.
DARBE = [SAVAS + BEAT * k for k in range(1, 28, 2)]          # 14 darbe


def _win(a, b, c, d, t):
    return ss(a, b, t) * (1 - ss(c, d, t))


# ---- hız rampası: film sn → olay saati. Ok anında ağır çekim; savaşta her darbede yavaşla, aralarda hızlan.
_t = np.arange(0, END + 1, 1 / 240)
HIZ = 1 - .80 * _win(4.30, 4.60, 5.05, 5.60, _t)
for d_ in DARBE:
    HIZ = HIZ - .60 * np.exp(-((_t - d_ - .03) / .08) ** 2) + .36 * np.exp(-((_t - d_ - BEAT) / .13) ** 2)
HIZ = HIZ - .45 * _win(DUSER_KILIC - .4, DUSER_KILIC, 36.4, 37.2, _t)
HIZ = np.maximum(HIZ, .12)
_S = np.r_[0, np.cumsum((HIZ[1:] + HIZ[:-1]) / 2)] / 240
S = lambda t: float(np.interp(t, _t, _S))
film_t = lambda s: float(np.interp(s, _S, _t))
SIMF = int(S(END) * 30) + 4
