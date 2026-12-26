# Kule İttifakı — binekli birliklerin klipleri: adeta, tırıs, dörtnal, bekleme, vuruş, yara, düşüş; komutanda şahlanma (skill).
#   KLIP[tur][ad] = dict(f=işlev(u 0..1) → (at pozu, binici pozu, kök ya da None), n, dur, loop, hit)       BOY[ad]: bir çevrimde alınan yol (gerçek m)
# Basan toynak yerdedir: gövde BOY ilerlerken toynak aynı hızla geriye gider; kalkışta uç yerde kalır, topuk kalkar.
import math
import numpy as np
import asker as K, at as H, binek as BN
from asker import v3, don, _m4
from hareket import Klip, _pchip
from klipler import SIRT

s_, c_ = lambda a: math.sin(a * 2 * math.pi), lambda a: math.cos(a * 2 * math.pi)
YF, YH = H._yz('fh'), H._yz('ht')                                    # toynak ekleminin dinlenme yeri (y, z)
UC = np.array([.111, -.095])                                         # eklemden toynak ucuna
BOY = {'walk': 1.54, 'trot': 3.10, 'run': 5.60}
_r = lambda a: np.array([[math.cos(math.radians(a)), -math.sin(math.radians(a))], [math.sin(math.radians(a)), math.cos(math.radians(a))]])


def _toynak(p, L, d, y0, kay, h, kal, kat, kat_b):
    """p: bacağın evresi (0 = basar) → (y, z, taban, bukağılık). kal: kalkışta taban açısı, kat: havada en çok katlanma, kat_b: bukağılığın katlanması"""
    p %= 1; z0 = .095
    if p < d:
        q = p / d; k = max(0, (q - .72) / .28) ** 1.5; a = -kal * k; b = 15 * math.sin(math.pi * min(1, q * 1.15)) ** 1.0 * (1 - k) - 30 * k; uc = np.array([y0 + L * (d / 2 - p) + kay, z0]) + UC; e = uc - _r(a) @ UC; return e[0], e[1], a, b
    q = (p - d) / (1 - d); e0 = np.array([y0 - L * d / 2 + kay, z0]) + UC - _r(-kal) @ UC; e1 = np.array([y0 + L * d / 2 + kay, z0]); v = -L * (1 - d)
    y = e0[0] * (2 * q ** 3 - 3 * q * q + 1) + v * (q ** 3 - 2 * q * q + q) + e1[0] * (3 * q * q - 2 * q ** 3) + v * (q ** 3 - q * q); z = e0[1] + (z0 - e0[1]) * q ** 1.5 + h * math.sin(math.pi * min(1, q ** .85)) ** 1.25
    kk = math.sin(math.pi * min(1, q / .80)) ** 1.1 if q < .80 else 0; t = (1 - min(1, q / .80)) ** 1.3; a = -kal * t - kat * kk + 5 * max(0, (q - .78) / .22) * (1 - max(0, (q - .9) / .1)); b = -30 * t - kat_b * kk + 4 * max(0, (q - .8) / .2) * 0; return y, z, a, b


YUR = {'walk': dict(d=(.62, .62), faz=dict(HL=0, FL=.25, HR=.5, FR=.75), h=(.085, .075), kal=(48, 44), kat=(38, 24), kat_b=(34, 22), kay=(.00, .04)),
       'trot': dict(d=(.30, .30), faz=dict(HL=0, FR=.0, HR=.5, FL=.5), h=(.185, .150), kal=(56, 50), kat=(48, 34), kat_b=(52, 34), kay=(.02, .06)),
       'run': dict(d=(.170, .180), faz=dict(HL=0, HR=.14, FL=.34, FR=.48), h=(.285, .200), kal=(60, 54), kat=(52, 40), kat_b=(62, 40), kay=(.05, .06))}


def yurur(tur):
    Y = YUR[tur]; L = BOY[tur]
    def f(u):
        p = {}
        for b, fz in Y['faz'].items(): i = 0 if b[0] == 'F' else 1; p[b] = _toynak(u - fz, L, Y['d'][i], (YF if i == 0 else YH)[0], Y['kay'][i], Y['h'][i], Y['kal'][i], Y['kat'][i], Y['kat_b'][i])
        if tur == 'walk': p.update(yer=(.012 * s_(u + .1), 0, -.042 + .010 * -c_(2 * (u - .08))), egim=1.0 * s_(2 * u), yat=1.6 * s_(u + .05), yon=1.2 * c_(u), b1=-9 + 4.0 * c_(2 * (u - .10)), b2=-5 + 2.5 * c_(2 * (u - .16)), kafa=4 - 2.5 * c_(2 * (u - .18)), yanb=1.5 * s_(u), kuy=5 + 2 * s_(2 * u), kuyY=7 * s_(u + .2), arka=1.5 * c_(2 * u))
        elif tur == 'trot': p.update(yer=(0, 0, -.062 - .026 * c_(2 * (u - .20))), egim=1.2, b1=-4 + 1.5 * c_(2 * (u - .3)), b2=-3, kafa=-3 + 1.5 * c_(2 * (u - .25)), kuy=20 + 6 * c_(2 * (u - .1)), kuyY=4 * s_(u), yat=1.0 * s_(u))
        else: p.update(yer=(0, 0, -.085 + .050 * c_(u - .88)), egim=3.8 * c_(u - .16), on=-1.5 * c_(u - .16), arka=8 * c_(u - .96), b1=-11 + 6 * c_(u - .20), b2=-6 + 3.5 * c_(u - .26), kafa=9 - 3 * c_(u - .24), kuy=46 + 10 * c_(u - .3), kuyY=6 * s_(u + .1))
        return p
    return f


# ================================================================ binici
_kal = (-.92, .55, .05, .05, -.05, 1)
KALKAN = dict(kalkan=_kal)
KIL = dict(elR=(.400, .165, 1.090), dirsekR=(.7, -.75, -.4), silahR=(.10, .34, 1), **KALKAN)          # kılıç omuz hizasında dik
MIZ = dict(elR=(.395, .130, 1.060), dirsekR=(.7, -.8, -.3), silahR=(.03, .12, 1), **KALKAN)          # mızrak dik, dibi üzenginin yanında


def sallan(d, tur, silah):
    """Yürüyüşte binici: bel atın salınımını yutar, eller geç kalır"""
    def f(u):
        p = {k: np.array(v, float) for k, v in d.items()}
        if tur == 'walk': n = s_(2 * u); p.update(kalca=(-.010 * s_(u + .1), 0, .004 * n), pelvis=(-2 + 1.5 * n, -1.4 * s_(u), 0), spine=(-1 - 1.0 * n, .6 * s_(u), 0), spine2=(-1, .6 * s_(u), 0), head=(.8 * n, 0, 3 * s_(u)), cape=(3 + 2 * n, 1.5 * s_(u), 0), pel2=(2 * s_(2 * u - .2), 0, 0)); p['elR'] = p['elR'] + [0, .006 * n, .008 * s_(2 * u - .1)]
        elif tur == 'trot': n = -c_(2 * (u - .20)); p.update(kalca=(0, .02, .010 - .012 * n), pelvis=(-9 - 2 * n, 0, 0), spine=(-3 + 2 * n, 0, 0), spine2=(-2 + 1 * n, 0, 0), neck=(4, 0, 0), head=(7 - 1.5 * n, 0, 0), cape=(8 + 4 * n, 0, 0), pel2=(0 + 7 * s_(2 * u), 2 * s_(u), 0)); p['elR'] = p['elR'] + [0, .010 * n, .018 * -c_(2 * (u - .27))]; p['elL'] = BN.OTURUS['elL'] + v3(0, .03, .012 * n)
        else: n = c_(u - .88); p.update(kalca=(0, .045 + .025 * c_(u - .3), .016 - .018 * n), pelvis=(-17 - 5 * c_(u - .16), 0, 0), spine=(-7, 0, 0), spine2=(-5 + 2 * n, 0, 0), neck=(9, 0, 0), head=(15 + 2 * c_(u - .16), 0, 0), cape=(13 + 6 * c_(u - .35), 2 * s_(u), 0), pel2=(-4 + 13 * c_(u - .55), 3 * s_(u + .2), 0)); p['elR'] = p['elR'] + [0, .015 * n, .020 * c_(u - .95)]; p['elL'] = BN.OTURUS['elL'] + v3(.0, .075 + .025 * c_(u - .25), .020)
        return p
    return f


def git(tur, d, silah): a, b = yurur(tur), sallan(d, tur, silah); return lambda u: (a(u), b(u), None)


def bekle(d):
    def f(u):
        n = s_(u); a = dict(yer=(.004 * s_(u + .2), 0, -.006 + .003 * n), egim=.25 * n, b1=-3 + 2.2 * s_(u + .1), b2=-2 + 2 * s_(u + .16), kafa=2 + 3.5 * max(0, s_(2 * u + .1)) * (u < .5), yanb=5 * s_(u + .3), kuy=4 + 3 * n, kuyY=16 * s_(2 * u) * (.35 + .65 * (u > .5)))
        p = {k: np.array(v, float) for k, v in d.items()}; p.update(kalca=(.003 * s_(u), 0, .002 * n), spine=(-1 + .5 * n, 0, 2 * s_(u + .1)), spine2=(-1 + 1.2 * n, 0, 2 * s_(u + .1)), clR=(0, -2 - n, 0), clL=(0, 2 + n, 0), head=(-.8 * n, 0, 7 * s_(u + .22)), cape=(2 + 1.5 * s_(u - .1), 0, 0), pel2=(2 * s_(u - .2), 0, 0)); p['elR'] = p['elR'] + [0, .002 * n, .006 * n]; return a, p, None
    return f


class Iz:
    """At pozu için anahtar kareler: eksik değer önceki anahtardan, ilki dinlenmeden"""
    TABAN = dict(yer=(0, 0, 0), egim=0, yat=0, yon=0, on=0, arka=0, b1=-3, b2=-2, kafa=2, yanb=0, kuy=4, kuyY=0, FR=(*YF, 0, 0), FL=(*YF, 0, 0), HR=(*YH, 0, 0), HL=(*YH, 0, 0))
    def __init__(s, A):
        tum = {}
        for t, p in A:
            for k, v in p.items(): tum.setdefault(k, [(0, np.atleast_1d(np.array(s.TABAN[k], float)))] if t > 0 and k not in tum else []).append((t, np.atleast_1d(np.array(v, float))))
        s.iz = {k: (np.array([a for a, _ in q]), np.array([b for _, b in q])) for k, q in tum.items()}
    def __call__(s, t): p = {k: _pchip(T, Y, t) for k, (T, Y) in s.iz.items()}; return {k: (float(v[0]) if len(v) == 1 else v) for k, v in {**{k: np.atleast_1d(v) for k, v in s.TABAN.items()}, **p}.items()}


def vur(ak, bk, d, sira=None): a, b = Iz(ak), Klip([(0, {**d, **_B0})] + bk + [(1, {**d, **_B0})], sira=sira if sira is not None else _SIRA); return lambda u: (a(u), b(u), None)


_B0 = dict(kalca=(0, 0, 0), pelvis=(-2, 0, 0), spine=(-1, 0, 0), spine2=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), cape=(2, 0, 0), pel2=(0, 0, 0))
_SIRA = dict(pelvis=-.03, kalca=-.03, spine=-.015, spine2=-.005, silahR=.012, head=.015)
# atlı: kılıç sağ arkadan yukarı, at boynunun sağından öne aşağı
KES = vur([(0, {}), (.28, dict(yer=(0, -.030, -.020), egim=2.0, b1=2, b2=2, kafa=-4, yanb=-6, arka=2)), (.50, dict(yer=(0, .040, -.030), egim=-1.5, b1=-9, b2=-5, kafa=6, yanb=-9)), (.72, dict(yer=(0, .010, -.015), egim=0)), (1, Iz.TABAN)],
    [(.17, dict(pelvis=(0, 0, -8), spine=(3, 2, -8), spine2=(4, 2, -10), elR=(.420, .020, 1.480), dirsekR=(.8, -.5, -.5), silahR=(.10, -.05, 1))),
     (.31, dict(kalca=(0, -.010, .015), pelvis=(2, 2, -12), spine=(5, 3, -11), spine2=(6, 3, -14), neck=(-2, 0, 12), head=(-2, 0, 14), elR=(.400, -.080, 1.720), dirsekR=(1, .05, -.1), silahR=(.10, -.72, .58), cape=(-4, 0, 0))),
     (.41, dict(pelvis=(-6, 6, -2), spine=(-3, 6, -3), spine2=(-3, 6, -4), elR=(.470, .260, 1.680), dirsekR=(.7, -.1, -.6), silahR=(.22, .10, .95))),
     (.46, dict(elR=(.490, .440, 1.460), silahR=(.26, .74, .52))),
     (.50, dict(kalca=(.02, .020, .010), pelvis=(-12, 10, 6), spine=(-8, 8, 6), spine2=(-8, 8, 7), neck=(8, -8, -4), head=(9, -8, -5), elR=(.480, .500, 1.200), dirsekR=(.5, -.5, -.8), silahR=(.22, .92, -.18), cape=(17, 0, -8), pel2=(-5, 0, 0))),
     (.57, dict(pelvis=(-13, 12, 8), spine=(-9, 9, 8), spine2=(-9, 9, 9), elR=(.470, .360, .930), silahR=(.20, .55, -.78))),
     (.66, dict(elR=(.480, .120, .860), dirsekR=(.7, -.8, -.2), silahR=(.25, -.40, -.88), cape=(22, 0, -10))),
     (.80, dict(pelvis=(-5, 4, 0), spine=(-3, 3, 0), spine2=(-3, 3, 0), elR=(.500, .020, 1.000), dirsekR=(.8, -.8, -.3), silahR=(.60, .10, .70)))], KIL)
# komutan: mızrak koltuk altından iner, geri çekilir, bedenin ağırlığıyla saplanır
SAPLA = vur([(0, {}), (.28, dict(yer=(0, -.060, -.030), egim=2.5, b1=3, b2=2, kafa=-5, arka=3)), (.50, dict(yer=(0, .075, -.045), egim=-2.0, b1=-10, b2=-6, kafa=8, yanb=6)), (.74, dict(yer=(0, .015, -.02), egim=0)), (1, Iz.TABAN)],
    [(.16, dict(pelvis=(-3, 0, -8), spine2=(-1, 0, -8), elR=(.390, .070, 1.160), dirsekR=(.7, -.9, -.2), silahR=(.03, .78, .62))),
     (.31, dict(kalca=(0, -.030, .008), pelvis=(1, 0, -16), spine=(2, 0, -10), spine2=(2, 0, -14), neck=(0, 0, 16), head=(0, 0, 18), elR=(.365, -.210, 1.170), dirsekR=(.6, -1, .10), silahR=(-.02, 1, -.02))),
     (.43, dict(pelvis=(-10, 0, 0), spine=(-5, 0, -1), spine2=(-5, 0, -2), elR=(.320, .200, 1.220), dirsekR=(.8, -.7, -.3), silahR=(-.03, 1, -.17))),
     (.50, dict(kalca=(0, .040, .012), pelvis=(-19, 0, 12), spine=(-10, 0, 8), spine2=(-9, 0, 10), neck=(14, 0, -11), head=(14, 0, -13), elR=(.215, .560, 1.225), dirsekR=(.8, -.3, -.6), silahR=(-.03, 1, -.26), cape=(24, 0, -6), pel2=(-10, 0, 0))),
     (.58, dict(elR=(.212, .550, 1.215), silahR=(-.03, 1, -.27))),
     (.74, dict(pelvis=(-8, 0, 0), spine=(-4, 0, 0), spine2=(-3, 0, 0), elR=(.360, .080, 1.150), dirsekR=(.7, -.9, -.2), silahR=(.02, 1, .10), cape=(12, 0, 0)))], MIZ)
_ar = lambda y, z, t=0, b=0: (y, z, t, b)
SAHLAN_AT = [(0, {}), (.12, dict(yer=(0, -.040, -.080), egim=-2, arka=5, b1=-10, b2=-4, kafa=4, FR=_ar(*YF), FL=_ar(*YF), HR=_ar(YH[0] + .0, YH[1]), HL=_ar(YH[0], YH[1]))),
     (.24, dict(egim=16, yer=(0, -.090, .020), b1=-2, kafa=-8, FR=_ar(.62, .52, -40, -50), FL=_ar(.56, .40, -50, -60))), (.38, dict(yer=(0, -.150, .150), egim=33, arka=4, b1=-4, b2=2, kafa=-24, FR=_ar(.78, 1.30, -62, -74), FL=_ar(.64, 1.12, -72, -80), kuy=-6)),
     (.46, dict(yer=(0, -.130, .150), egim=31, kafa=-22, FR=_ar(.72, 1.18, -66, -80), FL=_ar(.76, 1.26, -55, -66))), (.60, dict(yer=(0, .030, -.070), egim=-4, arka=0, b1=-14, b2=-8, kafa=10, FR=_ar(YF[0] + .06, YF[1]), FL=_ar(YF[0] - .02, YF[1]), kuy=30)), (.74, dict(yer=(0, .010, -.030), egim=0, b1=-6)), (1, {**Iz.TABAN, 'FR': _ar(YF[0] + .0, YF[1]), 'FL': _ar(YF[0], YF[1])})]
SAHLAN = vur(SAHLAN_AT,
    [(.14, dict(pelvis=(-8, 0, 0), spine=(-4, 0, 0), elR=(.390, .150, 1.180), silahR=(.05, .30, .95))), (.38, dict(kalca=(0, .050, .025), pelvis=(-26, 0, -6), spine=(-7, 0, -4), spine2=(-4, 0, -8), neck=(8, 0, 6), head=(8, 0, 8), elR=(.360, .020, 1.660), dirsekR=(1, -.2, -.4), silahR=(.05, .55, .84), cape=(16, 0, 0), pel2=(6, 0, 0))),
     (.48, dict(elR=(.360, -.020, 1.640), silahR=(.03, .85, .42))), (.60, dict(kalca=(0, .040, .020), pelvis=(-20, 0, 10), spine=(-11, 0, 8), spine2=(-10, 0, 9), neck=(15, 0, -9), head=(15, 0, -11), elR=(.250, .520, 1.080), dirsekR=(.8, -.4, -.6), silahR=(-.03, .90, -.44), cape=(24, 0, 0), pel2=(-22, 0, 0))), (.72, dict(elR=(.255, .500, 1.060), silahR=(-.03, .90, -.42), cape=(30, 0, 0), pel2=(2, 0, 0)))], MIZ)
# atlı: şahlanırken kılıcını göğe kaldırır, ön ayaklar inerken yere indirir
SAHLAN_KIL = vur(SAHLAN_AT, [(.14, dict(pelvis=(-8, 0, 0), spine=(-4, 0, 0), elR=(.420, .120, 1.320), silahR=(.10, .20, .97))), (.38, dict(kalca=(0, .050, .025), pelvis=(-26, 0, -6), spine=(-7, 0, -4), spine2=(-3, 0, -8), neck=(8, 0, 6), head=(9, 0, 8), elR=(.390, -.010, 1.760), dirsekR=(1, -.1, -.2), silahR=(.08, .12, .99), cape=(16, 0, 0), pel2=(6, 0, 0))),
     (.48, dict(elR=(.390, -.040, 1.750), silahR=(.08, -.30, .94))), (.60, dict(kalca=(.01, .040, .020), pelvis=(-19, 6, 8), spine=(-10, 5, 7), spine2=(-10, 5, 8), neck=(14, -5, -8), head=(14, -5, -10), elR=(.480, .480, 1.140), dirsekR=(.5, -.5, -.8), silahR=(.22, .92, -.18), cape=(24, 0, 0), pel2=(-22, 0, 0))), (.72, dict(elR=(.480, .200, .930), silahR=(.24, .10, -.95), cape=(30, 0, 0), pel2=(2, 0, 0)))], KIL)


def sars(d): return vur([(0, {}), (.30, dict(yer=(0, -.040, -.030), egim=3, b1=8, b2=7, kafa=-14, yanb=6, on=2)), (1, Iz.TABAN)], [(.32, dict(kalca=(0, -.030, .0), pelvis=(8, 3, -8), spine=(8, 3, -4), spine2=(9, 3, -6), neck=(-6, 0, -6), head=(-12, 4, -8), elR=np.array(d['elR']) + (.05, -.09, .06), cape=(10, 0, 0)))], d, {})


def dus(d):
    """At ön dizlerinin üstüne çöküp sağ yanına devrilir; binici omuz üstünden sağ öne savrulup sırtüstü kalır"""
    G = lambda y, z, t, b, yr: (y, z, t, b); A = Iz([(0, {}), (.14, dict(yer=(0, .06, -.10), egim=-6, b1=6, b2=8, kafa=-16, FR=_ar(.40, .0950, 0, 10), FL=_ar(.42, .095, 0, 10))),
        (.32, dict(yer=(.02, .22, -.46), egim=-17, yat=5, b1=2, b2=4, kafa=-10, FR=_ar(.12, .12, -80, -95), FL=_ar(.10, .13, -80, -95), HR=_ar(YH[0], YH[1]), HL=_ar(YH[0], YH[1]), kuy=30)),
        (.50, dict(yer=(.24, .32, -.70), egim=-9, yat=38, b1=-14, b2=-8, kafa=6)), (.66, dict(yer=(.52, .36, -.865), egim=-2, yat=80, b1=-22, b2=-12, kafa=14, yanb=10, kuy=10)), (.74, dict(yer=(.56, .36, -.840), yat=86, egim=0)), (.84, dict(yer=(.57, .36, -.868), yat=89, b1=-26, b2=-14, kafa=16, yanb=14, kuyY=10)), (1, dict(yer=(.57, .36, -.870), yat=89, b1=-27, b2=-14, kafa=16, kuyY=12))])
    # yatarken bacaklar gövdenin çerçevesinde: önce yere bağlı hedefler gövdeye çevrilir, sonra serbest uzanışa karışır
    SON = dict(FR=(.86, .46, -30, -20), FL=(.72, .62, -70, -60), HR=(-.80, .24, -30, -20), HL=(-.52, .42, -40, -30)); b = Klip([(0, {**d, **_B0})] + [(t / 1.0 * .80 + .06 if t else .001, {k: v for k, v in p.items() if k not in ('ayakR', 'ayakL', 'tabanR', 'tabanL', 'dizR', 'dizL')} if t < .5 else p) for t, p in SIRT if t > 0], sira={})
    kok0 = lambda u: BN.at_ici(H.at_coz(at(u))) @ _m4(None, BN.OTUR)
    def at(u):
        a = A(u); w = float(K.ss(.34, .66, u)); yr = np.asarray(a['yer'])[1:]
        for k in ('FR', 'FL', 'HR', 'HL'): q = np.array(a[k], float); q[:2] -= yr; a[k] = q * (1 - w) + np.array(SON[k], float) * w
        a['serbest'] = 1; return a
    ayr = .22; y0 = v3(1.95, .75, 0)
    def f(u):
        p = b(u)
        for k in ('ayakR', 'ayakL', 'tabanR', 'tabanL', 'dizR', 'dizL'):
            w = float(K.ss(.16, .42, u)); p[k] = np.array(BN.OTURUS[k], float) * (1 - w) + np.array(p.get(k, BN.OTURUS[k]), float) * w if len(np.atleast_1d(p.get(k, BN.OTURUS[k]))) == len(BN.OTURUS[k]) else BN.OTURUS[k]
        if u < ayr: kok = kok0(u)
        else: t = min(1, (u - ayr) / .52); k0 = kok0(ayr); e = K.ss(0, 1, t); y = k0[:3, 3] * (1 - t) + y0 * t; y[2] = k0[2, 3] * (1 - t * t); R = K._eksen(*(lambda x: (x[0], -x[1] * e))(K._aci(k0[:3, :3].T))) if False else k0[:3, :3] @ don(0, 0, 0); q = K._aci(don(0, 0, -34) @ R.T); kok = _m4(K._eksen(q[0], q[1] * e) @ R, y)
        w = float(K.ss(.10, .30, u)); el = (H.at_coz(at(u))['b1'] @ np.r_[.04, .05, .22, 1])[:3]; p['dizgin'] = None if w < .01 else ((kok @ K.coz({**BN.OTURUS, **{k: v for k, v in p.items() if k not in ('pel2', 'dizgin')}})['wrL'] @ np.r_[0, 0, 0, 1])[:3] * (1 - w) + el * w); return at(u), p, kok
    return f


ORTAK = lambda d, kos: dict(idle=dict(f=bekle(d), n=24, dur=3.2, loop=True), walk=dict(f=git('walk', d, 0), n=24, dur=1.05, loop=True), trot=dict(f=git('trot', d, 0), n=24, dur=.66, loop=True), run=dict(f=git('run', kos, 0), n=24, dur=.55, loop=True))
KIL_KOS = dict(elR=(.440, .150, 1.200), dirsekR=(.8, -.7, -.5), silahR=(.24, .52, .82), **KALKAN)
MIZ_KOS = dict(elR=(.352, .060, 1.130), dirsekR=(.75, -.9, -.15), silahR=(-.02, 1, .13), **KALKAN)


def otla(d):
    """At başını yere indirip otlar, ön ayağıyla eşelenir; binici dizgini salar, çevresine bakınır"""
    def f(u):
        k = float(K.ss(0, .22, u) * (1 - K.ss(.80, 1, u))); c = s_(6 * u) * k; e = max(0, math.sin(math.pi * np.clip((u - .52) / .16, 0, 1))) * k
        a = dict(yer=(.004 * s_(u), .012 * k, -.006 - .018 * k), egim=-1.5 * k, b1=-3 - 46 * k + 1.0 * c, b2=-2 - 30 * k, kafa=2 + 26 * k + 1.5 * c, yanb=7 * s_(u + .2) * k, kuy=5 + 3 * s_(2 * u), kuyY=18 * s_(3 * u) * (.4 + .6 * k), FR=(YF[0] + .05 * e, YF[1] + .11 * e, -34 * e, -40 * e), FL=(*YF, 0, 0), HR=(YH[0] + .03 * k, YH[1], 0, 0), HL=(*YH, 0, 0))
        p = {q: np.array(v, float) for q, v in d.items()}; p.update(kalca=(0, 0, .002 * s_(u)), pelvis=(-2 - 3 * k, 0, 0), spine=(-1 - 2 * k, 0, 6 * s_(u) * k), spine2=(-1, 0, 6 * s_(u) * k), neck=(0, 0, 6 * s_(u + .05) * k), head=(0, 0, 13 * s_(u + .08) * k)); return a, p, None
    return f


def sersem(d):
    """Sersemlik: at başını silkeler, yanlar; binici eyerde sallanır"""
    def f(u):
        n, m = s_(u), s_(2 * u); a = dict(yer=(.030 * n, -.020, -.030 + .008 * m), egim=1.5 * m, yat=2.5 * n, b1=6 + 9 * m, b2=4 + 5 * s_(2 * u - .1), kafa=-10 + 9 * s_(2 * u - .16), yanb=14 * n, kuy=16, kuyY=12 * m, FR=(YF[0] + .04, YF[1], 0, 0), FL=(YF[0] - .03, YF[1], 0, 0), HR=(YH[0] - .03, YH[1], 0, 0), HL=(YH[0] + .03, YH[1], 0, 0))
        p = {q: np.array(v, float) for q, v in d.items()}; p.update(kalca=(0, 0, 0), pelvis=(-5 + 3 * c_(u), 4 * n, 0), spine=(-6 + 3 * c_(u), 5 * s_(u - .08), 0), spine2=(-7, 5 * s_(u - .14), 0), neck=(-6, 5 * s_(u - .2), 0), head=(-12 + 4 * m, 8 * s_(u - .25), 6 * n)); return a, p, None
    return f


KLIP = {'knight': {**ORTAK(KIL, KIL_KOS), 'idle2': dict(f=otla(KIL), n=36, dur=5.0, loop=True), 'stun': dict(f=sersem(KIL), n=24, dur=1.4, loop=True), 'attack': dict(f=KES, n=30, dur=.8333, loop=True, hit=.5), 'skill': dict(f=SAHLAN_KIL, n=32, dur=.8333, loop=False, hit=.6), 'hurt': dict(f=sars(KIL), n=14, dur=.30, loop=False), 'death': dict(f=dus(KIL), n=36, dur=1.60, loop=False)},
        'commander': {**ORTAK(MIZ, MIZ_KOS), 'attack': dict(f=SAPLA, n=30, dur=.8333, loop=True, hit=.5), 'skill': dict(f=SAHLAN, n=32, dur=.8333, loop=False, hit=.6), 'hurt': dict(f=sars(MIZ), n=14, dur=.30, loop=False), 'death': dict(f=dus(MIZ), n=36, dur=1.60, loop=False)}}


def olc(tur):
    """Eklem ve kayma ölçümü: basan toynağın kayması (mm), hedefe uzanamayan bacak (mm), en çok bilek bükülmesi, üzengiden ayrılma"""
    R = {}
    for ad, c in KLIP[tur].items():
        n = c['n'] * 2; kay, uz, uzg = [], [], []; ust = {}
        for i in range(n):
            u = i / n if c['loop'] else i / (n - 1); a, b, kok = c['f'](u); W = H.at_coz(a)
            for k in ('FR', 'FL', 'HR', 'HL'):
                e = 'fh' if k[0] == 'F' else 'ht'; j = 'ff' if k[0] == 'F' else 'hf'; g = W[e + k[1]]; uc = (g @ np.r_[0, UC[0], UC[1], 1])[:3]; tb = (g @ np.r_[0, -.042, -.095, 1])[:3]
                q = a.get(k); 
                if q is not None and not a.get('serbest'): uz.append(abs(np.linalg.norm(g[1:3, 3] - np.array(q[:2])))) if not (a.get('yat') or a.get('yon')) else None
                if ad in BOY:
                    ii = 0 if k[0] == 'F' else 1; p = (u - YUR[ad]['faz'][k]) % 1
                    if p < YUR[ad]['d'][ii]: y = uc[1] + BOY[ad] * u; ust.setdefault((k, int(math.floor(u - YUR[ad]['faz'][k]))), []).append((p, y, uc[2]))
            if kok is None: S = BN.matrisler(a, b); K_ = BN.at_ici(W) @ _m4(None, BN.OTUR); q = K.coz({**BN.OTURUS, **{k: v for k, v in b.items() if k not in ('pel2', 'dizgin')}}); uzg += [np.linalg.norm(q['an' + t][:3, 3] - BN.OTURUS['ayak' + t]) for t in 'RL']
        ky = max([np.ptp([y for _, y, _ in v]) for v in ust.values()], default=0); zz = max([max(abs(z) for _, _, z in v) for v in ust.values()], default=0); R[ad] = dict(kayma=round(1000 * float(ky), 1), yerden=round(1000 * float(zz), 1), uzanma=round(1000 * float(max(uz, default=0)), 1), uzengi=round(1000 * float(max(uzg, default=0)), 1))
    return R
