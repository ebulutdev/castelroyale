# Zaman çizelgesi: planlar, wyvern uçuşu, vuruşlar. Bütün kesmeler şarkının vuruşlarında.
import math, os, json
import numpy as np
FPS, SON = 60, 40.0
SHOTS = [('makro', 0.), ('okkam', 1.689), ('hucum', 4.133), ('kalkan', 7.866), ('kule', 10.495), ('fpv', 14.623), ('kusatma', 17.618), ('golge', 19.795), ('bakis', 21.252),
         ('omuz', 23.104), ('inis', 26.633), ('carpma', 27.341), ('kukreme', 30.43), ('taarruz', 32.99), ('yorunge', 34.226), ('final', 37.222)]
T0 = np.array([s[1] for s in SHOTS])
BEATS = np.array(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'wyvern_beats.json'))))


def shot(t):
    i = int(np.searchsorted(T0, t + 1e-6, 'right') - 1)
    return i, SHOTS[i][0], T0[i], (T0[i + 1] if i + 1 < len(T0) else SON)


def ss(a, b, x):
    u = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def crom(K, t, sm=0.):
    """zaman anahtarlı Hermite eğrisi: K [[t, ...], ...]"""
    K = np.asarray(K, float)
    T, P = K[:, 0], K[:, 1:]
    if len(T) > 2:
        M = np.empty_like(P)
        M[1:-1] = (P[2:] - P[:-2]) / (T[2:] - T[:-2])[:, None]
        M[0], M[-1] = (P[1] - P[0]) / (T[1] - T[0]), (P[-1] - P[-2]) / (T[-1] - T[-2])
    else:
        M = np.repeat((P[1:] - P[:1]) / (T[1] - T[0]), 2, 0)
    t = min(max(t, T[0]), T[-1])
    i = min(int(np.searchsorted(T, t, 'right') - 1), len(T) - 2)
    h = T[i + 1] - T[i]
    u = (t - T[i]) / h
    return P[i] * (2 * u ** 3 - 3 * u * u + 1) + M[i] * h * (u ** 3 - 2 * u * u + u) + P[i + 1] * (3 * u * u - 2 * u ** 3) + M[i + 1] * h * (u ** 3 - u * u)


def sn(t, f, s):
    """yumuşak sözde gürültü -1..1"""
    return .5 * math.sin(t * f * 6.283 + s * 1.7) + .3 * math.sin(t * f * 6.283 * 1.93 + s * 4.1 + 1) + .2 * math.sin(t * f * 6.283 * 3.71 + s * 2.3 + 2)


SHAKE = [(4.133, .5), (5.149, .25), (7.866, .7), (9.131, .8), (12.73, .3), (14.321, .4), (16.225, .35), (17.618, .4), (22.494, .35), (23.104, .55), (23.5, .5), (24.514, .5), (26.633, .5), (27.341, 2.6), (28.264, .6),
         (30.43, .3), (31.225, .8), (32.473, .3), (32.99, .4), (34.754, .6), (35.724, .7), (37.576, .6), (38.458, .3)]


def shake(t):
    a = sum(k * math.exp(-(t - q) * 5.) for q, k in SHAKE if q <= t < q + 1.4)
    return np.array([sn(t, 9.3, 1), sn(t, 8.1, 2), sn(t, 10.7, 3)]) * a


def punch(t):
    """vuruşta anlık yakınlaşma"""
    return sum(.030 * k * math.exp(-(t - q) * 9) for q, k in BEATS if q <= t < q + .5 and k > .44)


# ---------------------------------------------------------------- wyvern
INIS = np.array((2., 15.))
YAW_L = -math.radians(118.)             # yerde baktığı yön (doğu-güneydoğu)
IMP = 27.341
UCUS = [(22.70, 2.4, -27, 18), (23.104, 2.2, -13, 12.4), (23.50, 2.1, -4.5, 10.4), (23.95, 1.9, 3.5, 10.0), (24.5, 1.5, 12.5, 10.8), (25.05, 0, 21.5, 12.8), (25.577, -4.5, 29, 14.6), (26.05, -10.5, 32.5, 14.0),
        (26.45, -13, 29.5, 11.0), (26.80, -9., 24., 7.8), (27.12, -2.2, 18.2, 4.8), (27.341, 2., 15., 2.3)]
# omuz planı: sağa kıvrılır ki miğferin arkasında kaybolmasın (iniş planı kesmeyle UCUS'a geçer)
UCUS_OMUZ = UCUS[:4] + [(24.5, 2.4, 12.5, 10.8), (25.05, 5.2, 21., 12.4), (25.577, 9.6, 28., 13.6), (26.05, 14.2, 31.5, 13.2), (26.45, 16.4, 29.5, 11.6), (26.85, 14.5, 25.5, 9.4), (27.2, 10., 21., 7.)]
VUR = [(19.0, -4.75), (19.795, -3.75), (20.6, -2.75), (21.4, -1.75), (22.2, -.75), (23.104, .25), (23.812, 1.25), (24.514, 2.25), (25.049, 3.10), (25.577, 4.0), (26.157, 5.0), (26.633, 6.0), (26.95, 7.0), (27.4, 8.0)]
KUKRE = [(22.2, 22.9, .5), (24.35, 25.35, .62), (31.20, 32.95, .86), (34.75, 35.5, .6), (37.50, 40.3, .92)]


def kukre(t):
    return max([m * float(ss(a, a + .16, t) * (1 - ss(b - .25, b, t))) for a, b, m in KUKRE] + [0.])
