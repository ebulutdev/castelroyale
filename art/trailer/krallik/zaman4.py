# KIŞ SANCAĞI — 30 sn'lik dikey (9:16) viral kanca filmi. Kule İttifakı — Blitz Kıta.
# Hikâye: tipinin içinden kıtaya dalış (kış gecesi) →
#         MERKEZ: karakol sancağının çevresinde tek pivotlu 360° orbit; sancak dikilir, altın şifa halkası yayılır,
#                 mevsimler vuruşlarla döner: altın sonbahar → alacakaranlık → kar → kış gecesi, ufukta düşman meşaleleri →
#         mancınık ateşi, kule yıkılır, sancağın dibinde çarpışma → kamera tipide yükselir, bütün kıta → logo ve çağrı.
FPS, W, H = 30, 1080, 1920
END = 30.0
FRAMES = int(END * FPS)
# Müzik: "Fairy (Hoodtrap / Mylancore)" — KRYD (kullanıcının dosyası). ~125 BPM, ölçü 1.921 sn.
#   Şarkıdan 33.506–63.506 kesilir: yükselen bölüm → 46.05–47.8 tam sessizlik → 48.88 DROP (film 15.37 = ölçü 8).
SARKI_OFS = 33.506
BAR = 1.9211
BEAT = BAR / 4
DROP = 8 * BAR                  # 15.37
SESSIZ0, SESSIZ1 = 46.05 - SARKI_OFS, 47.80 - SARKI_OFS     # 12.54–14.29 sessizlik (gece iner)


def b(n):
    """n ölçü → film sn"""
    return n * BAR


# ---- çekimler: (ad, film başı, film sonu, sim başı, sim hızı)
#   sim = savaş simülasyonunun saati (dunya.npz; film.py'nin 48 sn'lik savaşı): ordular 26.3'te hücum eder, 32.9'da çarpışır.
SHOTS = [
    ('dalis',    b(0),    b(2),    21.0, 1.0),     # 0.00 tipinin içinden kıtaya dalış (kanca)
    ('orbit',    b(2),    b(8.5),  18.0, .95),     # 3.84 360° mevsim orbiti + BULLET TIME: oklar havada donar → drop'ta saplanır
    ('atis',     b(8.5),  b(9.25), 27.55, 1.0),    # 16.33 mancınık ateşler
    ('gulle',    b(9.25), b(10),   29.8, 1.0),     # 17.77 yanan güllenin peşinde
    ('yikim',    b(10),   b(11),   31.15, .60),    # 19.21 kule taş taş yıkılır (ağır çekim)
    ('carpisma', b(11),   b(12.5), 32.6, 1.0),     # 21.13 sancağın dibinde çarpışma
    ('girdap',   b(12.5), b(14),   35.0, .55),     # 24.01 savaşın göbeğinde ağır çekim 360°
    ('final',    b(14),   END,     40.0, 1.0),     # 26.90 tipide yükseliş → bütün kıta → logo
]
SI = {s[0]: i for i, s in enumerate(SHOTS)}
SHOT_T = {s[0]: (s[1], s[2]) for s in SHOTS}

# ---- orbit içi olaylar (film sn): mevsim değişimleri ölçü başlarında
O0 = b(2)
KALK0 = b(2.5)                  # 4.80 direk kalkmaya başlar
DIKILDI = b(3)                  # 5.76 direk dikilir: gümbürtü, altın halka yayılır
HALKA = DIKILDI + .03
M_ALACA = b(4)                  # 7.68 sonbahar → alacakaranlık
M_KAR = b(5)                    # 9.61 kar başlar
M_KIS = b(5.5)                  # 10.57 kış
M_GECE = SESSIZ0                # 12.54 sessizlik: gece, mangallar, ufukta düşman meşaleleri
# bullet time: düşman alevli ok yaylımı → oklar yavaşlayıp havada donar → sessizlik biter, hızlanır → DROP'ta saplanır
OK_ATES = b(4)                  # 7.68 yaylım (olay saati 1x)
DONMA = b(4.5)                  # 8.65 tamamen donmuş
COZ = SESSIZ1                   # 14.29 yeniden akmaya başlar
LOGO = 27.6
CTA = 28.8


def ss(a, c, x):
    t = min(max((x - a) / (c - a), 0.), 1.)
    return t * t * (3 - 2 * t)


def shot_i(t):
    for i, s in enumerate(SHOTS):
        if s[1] <= t < s[2]:
            return i
    return len(SHOTS) - 1


import numpy as _np
_tt = _np.arange(0, END + 1, 1 / 600)
_r = _np.ones_like(_tt)
_u = _np.clip((_tt - OK_ATES) / (DONMA - OK_ATES), 0, 1)
_r = _np.where((_tt >= OK_ATES) & (_tt < DONMA), (1 - _u) ** 1.6, _r)
_r = _np.where((_tt >= DONMA) & (_tt < COZ), 0., _r)
_u = _np.clip((_tt - COZ) / (DROP - COZ), 0, 1)
_r = _np.where((_tt >= COZ) & (_tt < DROP), _u ** 2.2, _r)
_E = _np.r_[0, _np.cumsum((_r[1:] + _r[:-1]) / 2)] / 600


def E(t):
    """olay saati: orbitte bullet time (donma) uygulanmış film saati"""
    return float(_np.interp(t, _tt, _E))


def rate(t):
    return float(_np.interp(t, _tt, _r))


def S(t):
    """film saniyesi → simülasyon saniyesi (çekime göre); orbitte olay saatiyle donar"""
    s = SHOTS[shot_i(t)]
    if s[0] == 'orbit':
        return s[3] + (E(t) - E(s[1])) * s[4]
    return s[3] + (t - s[1]) * s[4]


def clock(t):
    """animasyon saati (alev, bayrak, kar): orbitte olay saati, başka yerde film saati"""
    s = SHOTS[shot_i(t)]
    return E(t) if s[0] == 'orbit' else t


def kick(t, d=.10):
    import math
    return math.exp(-((t % BEAT) / d))
