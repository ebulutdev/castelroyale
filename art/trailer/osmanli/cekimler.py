# Kurgu kararları: her çekimin kaynağı, hızı, kamerası, geçişi ve ışığı (kurgu.py okur)
BULUT = ((.50, .56, .66), (.80, .92, 1.03))          # BGR: altın ışıkta bulut (gölge, ışık)
TOZ = ((.21, .34, .47), (.49, .71, .90))             # BGR: güneşte savaş tozu


def perde(k0, k1, renk, us=1., t0=0., tohum=3):
    """bulut/toz perdesi: çekim boyunca k0 → k1"""
    def f(x, u, i, K):
        k = k0 + (k1 - k0) * u ** us if k1 > k0 else k1 + (k0 - k1) * (1 - u) ** us
        return K.perde(x, k, t0 + u * .8, *renk, tohum)
    return f


def perde_uc(bas, son, n, a, b, renk, tohum=3, us=.85):
    """yalnız çekimin ilk/son n karesinde perde"""
    def f(x, u, i, K):
        d0, d1 = i - a, b - 1 - i
        k = max((1 - d0 / n) if bas and d0 < n else 0, (1 - d1 / n) if son and d1 < n else 0)
        return K.perde(x, k ** us if k > 0 else 0, i * .06, *renk, tohum)
    return f


C = {
    # ---- 0-2.6 sn: haritadan ovaya dalış
    'dalis': dict(f='harita', yol='harita_yol.npy', boy=(1080, 1920), yedek='ana/h096_1.png', ters=True, bas=0, hiz=[(0, 2.4), (.45, 4.0), (1, 5.8)], ol=(1., 1.10), el=.5, fx=(perde_uc(0, 1, 9, 0, 31, BULUT, us=1.5),), renk=dict(kon=.14), keskin=.45),
    'tepe': dict(f='tepe', yedek='ana/tepe_1.png', bas=2, hiz=[(0, 1.5), (.5, 1.), (1, 1.)], gir='ileri', ol=(1.02, 1.08), el=.7, fx=(perde_uc(1, 0, 8, 31, 62, BULUT, us=1.5),)),
    # ---- konuşma: sakin, elde kamera
    'vezir': dict(f='vezir', dudak=True, yedek='ana/vezir2_3.png', bas=0, ol=(1., 1.05), el=.7),
    'pprofil': dict(f='pprofil', dudak=True, yedek='ana/pprofil_2.png', bas=0, ol=(1.02, 1.07), el=.7, cik='sola'),
    'haclipan': dict(f='haclipan', yedek='ana/hacliordu_1.png', bas=4, ol=(1.06, 1.12), el=.9, gir='sola', cik='saga'),
    'pon': dict(f='pon', dudak=True, yedek='ana/padisah_1.png', bas=0, ol=(1.03, 1.10), el=.6, gir='saga'),
    'pyakin': dict(f='pyakin', dudak=True, yedek='ana/pyakin2_1.png', bas=0, ol=(1., 1.08), el=.5),
    # ---- kös: 13.00 drop
    'davul0': dict(f='davul', yedek='ana/davul_2.png', bas=0, hiz=[(0, .6), (.5, .75), (1, 1.36)], ol=(1.02, 1.12), el=.8),
    'davulyk': dict(f='davulyk', yedek='ana/davulyk_2.png', bas=9, hiz=[(0, 1.2), (.4, 2.2), (1, 1.9)], ol=(1.18, 1.04), vur=1.5, flas=((13.0, .85, .07),), parla=(.26, .16)),
    'davul1': dict(f='davul', yedek='ana/davul_2.png', bas=34, hiz=[(0, .87), (1, .87)], ol=(1.10, 1.02), vur=1.4, cik='ileri', y=(-.05, 0)),
    # ---- sefer masası: oyunun haritası
    'masa': dict(f='masa', yedek='ana/masa2_1.png', bas=0, hiz=[(0, .95), (.17, .40), (.185, 1.35), (.42, .38), (.4375, 1.35), (.67, .38), (.6875, 1.25), (.95, .45), (1, .9)], ol=(1.0, 1.16), gir='ileri', cik='ileri', vur=.55, el=.4, renk=dict(kon=.10, par=1.12)),
    # ---- dron ve hazırlık
    'kazik': dict(f='kazik', yedek='ana/kazik_3.png', bas=0, hiz=[(0, 1.9), (.4, 1.2), (1, 1.7)], ol=(1.16, 1.12), x=(-.035, -.056), gir='ileri', cik='yukari', vur=.7, el=1.),
    'yaylim': dict(f='yaylim', yedek='ana/yaylim_3.png', bas=0, hiz=[(0, 1.), (1, 1.)], ol=(1.02, 1.08), gir='yukari', cik='asagi', vur=.9, el=.8),
    'vizor': dict(f='vizor', yedek='ana/vizor_1.png', bas=9, hiz=[(0, 1.3), (.45, 1.45), (1, 2.3)], ol=(1.04, 1.0), gir='asagi', vur=1.2),
    'hacliyak': dict(f='hacliyak', yedek='ana/hacliyak_3.png', bas=0, hiz=[(0, 1.6), (.4, 1.), (1, 1.3)], ol=(1.08, 1.02), x=(.03, -.03), cik='sola', vur=.9, el=.9),
    'sancak': dict(f='sancak', yedek='ana/sancakk_1c.png', bas=0, hiz=[(0, 1.7), (.4, 1.), (1, 1.3)], ol=(1.02, 1.10), gir='sola', vur=.8, el=.8, isik=(.475, .765, .42, .0, -.005)),
    'kilic': dict(f='kilic', yedek='ana/kilic_2.png', bas=7, hiz=[(0, 1.), (.6, 1.), (1, 1.12)], ol=(1.03, 1.05), y=(.013, .02), vur=1., el=.7, flas=((23.42, .35, .10),)),
    # ---- hücum
    'sipahi': dict(f='sipahi', yedek='ana/sipahi_2.png', bas=2, hiz=[(0, 1.6), (.2, 1.), (.8, 1.), (1, 1.8)], ol=(1.06, 1.14), don=(-.8, .8), vur=1.1, el=1.6, cik='saga', flas=((24.67, .5, .09),)),
    'sovalye': dict(f='sovalye', yedek='ana/sovalye_2.png', bas=2, hiz=[(0, 1.6), (.2, 1.), (.8, 1.), (1, 1.8)], ol=(1.05, 1.16), don=(.8, -.8), vur=1.1, el=1.6, gir='saga', cik='ileri', fx=(perde_uc(0, 1, 7, 657, 722, TOZ, 8),)),
    # ---- tek plan final: askerlerin arasından bütün haritaya
    'vinc': dict(f='vinc', yedek='ana/carpis_1.png', bas=0, ol=(1.0, 1.0), gir='geri', vur=.8, el=.9, fx=(perde_uc(1, 0, 7, 722, 803, TOZ, 8),), renk=dict(kon=.14), keskin=.45),
    'harita': dict(f='harita', boy=(1080, 1920), yedek='ana/h096_1.png', bas=1, ol=(1., 1.), vur=.35, el=.25, duz=True, renk=dict(kon=.14), keskin=.45),
}
