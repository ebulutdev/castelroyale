# Açılış filmi v5, çekim 3 — düellonun hareketi. T: darbe 1'den beri geçen kare (24 kare/sn, gerçek hız). İki asker de aynı anda yaşar: vuran sekip yeniden kurulur,
# vurulan darbeyi yer, karşılık verir. Ayaklar dünyada basılıdır: gövde ileri giderken yerden kaymaz, adımla yer değiştirir.
#   VURUS: 0 mavi yukarıdan kırmızının kalkanına · 17 kırmızı mavinin kalkanına · 32 mavi bütün ağırlığıyla indirir, kalkan açılır, kırmızı geriye sendeler
import math
import numpy as np
from hareket import Klip, H
VURUS = (0., 17., 32.)
D = dict(ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2), cape=(-6, 0, 0))
GEC = dict(pelvis=-.4, kalca=-.4, spine=-.2, spine2=-.05, silahR=.35, elL=.3, kalkan=.4, head=.3, neck=.3, cape=1.6)          # kare: kalça önce döner, silah ve pelerin arkadan gelir
KG = (.05, .06, -.05, 1)

# mavi: iki elle değil tek elle, sağ kol kameraya yakın
MAVI = Klip([(-10, {**H, **D, 'elR': (.40, .02, 1.36), 'silahR': (.18, .05, 1), 'dirsekR': (.8, -.5, -.6)}),
    (-7.5, dict(kalca=(0, -.02, -.055), pelvis=(1, 0, -22), spine=(3, 0, -7), spine2=(4, 0, -8), neck=(-1, 0, 15), head=(-1, 0, 17), elR=(.330, .060, 1.560), dirsekR=(1, -.1, -.4), silahR=(-.02, -.10, 1), elL=(-.110, .370, 1.150), kalkan=(-.5, 1, *KG))),
    (-4.2, dict(kalca=(0, -.045, -.065), pelvis=(3, 0, -27), spine=(5, 0, -8), spine2=(6, 0, -10), neck=(-3, 0, 18), head=(-3, 0, 20), elR=(.255, -.030, 1.760), dirsekR=(1, .3, .0), silahR=(-.10, -.70, .58), elL=(-.140, .370, 1.170), dirsekL=(-1, 0, -.5), kalkan=(-.6, 1, *KG), cape=(-12, 0, 0))),
    (-2.0, dict(kalca=(0, .03, -.075), pelvis=(-5, 0, -10), spine=(-3, 0, -4), spine2=(-3, 0, -5), neck=(4, 0, 9), head=(3, 0, 10), elR=(.215, .330, 1.800), dirsekR=(.9, .2, -.4), silahR=(-.10, -.22, .97))),
    (-1.0, dict(elR=(.170, .560, 1.580), dirsekR=(.6, -.1, -.8), silahR=(-.06, .42, .90))),
    (0, dict(kalca=(0, .095, -.105), pelvis=(-13, 0, 2), spine=(-9, 0, 2), spine2=(-9, 0, 3), neck=(12, 0, -2), head=(10, 0, -3), elR=(.120, .630, 1.260), dirsekR=(.35, -.3, -1), silahR=(-.04, .93, .36), elL=(-.310, .080, 1.080), dirsekL=(-1, -.6, -.3), kalkan=(-1, .4, .05, .10, .05, 1), cape=(-24, 0, 0))),
    # seker: kılıç geri teper, el dışarıdan arkaya iner, yeniden kurulur
    (1.6, dict(kalca=(0, .075, -.095), pelvis=(-10, 0, -4), spine=(-7, 0, -2), spine2=(-6, 0, -3), elR=(.215, .540, 1.330), dirsekR=(.6, -.4, -.9), silahR=(.10, .62, .78))),
    (4.6, dict(kalca=(0, .020, -.075), pelvis=(-3, 0, -18), spine=(-2, 0, -8), spine2=(-2, 0, -9), neck=(3, 0, 14), head=(2, 0, 16), elR=(.410, .260, 1.240), dirsekR=(.8, -.6, -.5), silahR=(.52, .20, .80), elL=(-.200, .280, 1.170), dirsekL=(-1, -.35, -.45), kalkan=(-.6, 1, *KG), cape=(-14, 0, -4))),
    (8.5, dict(kalca=(0, -.030, -.090), pelvis=(-2, 0, -28), spine=(-2, 0, -9), spine2=(-3, 0, -9), neck=(3, 0, 22), head=(2, 0, 23), elR=(.420, .010, 1.060), dirsekR=(.8, -.8, -.2), silahR=(.34, .66, .62), elL=(-.090, .400, 1.290), kalkan=(-.40, 1, *KG))),
    # kırmızının darbesini kalkanla karşılar
    (13.5, dict(kalca=(0, .010, -.130), pelvis=(-5, 0, -32), spine=(-5, 0, -9), spine2=(-5, 0, -8), neck=(6, 0, 24), head=(3, 0, 25), elR=(.430, -.060, 1.060), silahR=(.36, .60, .68), elL=(-.060, .430, 1.400), dirsekL=(-1, -.1, -.5), kalkan=(-.28, 1, .05, .06, -.10, 1))),
    (17, dict(kalca=(0, .020, -.140), elL=(-.060, .430, 1.420), cape=(-8, 0, 0))),
    (18.6, dict(kalca=(-.01, -.050, -.165), pelvis=(1, 0, -36), spine=(1, 0, -10), spine2=(2, 0, -8), neck=(1, 0, 26), head=(-4, 0, 27), elR=(.440, -.100, 1.120), silahR=(.40, .40, .84), elL=(-.080, .330, 1.370), kalkan=(-.36, 1, .05, .06, -.20, 1))),
    # sağ geriden savurmaya kurulur, kalça öncülüğünde açılır
    (23, dict(kalca=(0, -.055, -.115), pelvis=(2, 0, -36), spine=(3, 0, -13), spine2=(3, 0, -16), neck=(0, 0, 27), head=(-1, 0, 29), elR=(.450, -.150, 1.480), dirsekR=(.8, -.45, -.8), silahR=(.46, -.55, .70), elL=(-.110, .380, 1.190), dirsekL=(-1, .1, -.5), kalkan=(-.5, 1, *KG), cape=(-10, 0, -6))),
    (26, dict(kalca=(0, -.045, -.105), elR=(.455, -.170, 1.530), silahR=(.42, -.72, .56))),
    (29.2, dict(kalca=(.01, .04, -.100), pelvis=(-4, 0, -10), spine=(-2, 0, -8), spine2=(-2, 0, -12), neck=(2, 0, 14), head=(0, 0, 17), elR=(.470, .280, 1.560), dirsekR=(.3, -.45, -1), silahR=(.72, .05, .70), elL=(-.240, .200, 1.110), kalkan=(-.85, .6, *KG))),
    (30.8, dict(elR=(.220, .520, 1.610), dirsekR=(.5, -.2, -.9), silahR=(.00, .36, .92))),
    (32, dict(kalca=(0, .105, -.110), pelvis=(-14, 0, 2), spine=(-9, 0, 2), spine2=(-9, 0, 3), neck=(12, 0, -2), head=(10, 0, -3), elR=(.120, .630, 1.250), dirsekR=(.35, -.3, -1), silahR=(-.06, .93, .36), elL=(-.330, .060, 1.060), dirsekL=(-1, -.6, -.3), kalkan=(-1, .2, .05, .10, .05, 1), cape=(-20, 0, 4))),
    (34.5, dict(kalca=(0, .115, -.135), pelvis=(-17, 0, 8), spine=(-11, 0, 4), spine2=(-11, 0, 5), neck=(15, 0, -6), head=(11, 0, -8), elR=(.085, .590, 1.140), silahR=(-.09, .93, .30))),
    (38, dict(kalca=(.01, .115, -.135), pelvis=(-15, 0, 18), spine=(-10, 0, 8), spine2=(-10, 0, 9), elR=(-.040, .500, .960), dirsekR=(.4, -.3, -.9), silahR=(-.18, .94, -.16), cape=(-12, 0, 8))),
    (43, dict(kalca=(0, .060, -.085), pelvis=(-6, 0, 6), spine=(-4, 0, 2), spine2=(-4, 0, 2), neck=(6, 0, -4), head=(3, 0, -5), elR=(.120, .480, 1.060), dirsekR=(.6, -.5, -.7), silahR=(-.10, .84, .46), elL=(-.240, .250, 1.130), kalkan=(-.7, 1, *KG))),
    (52, dict(kalca=(0, .020, -.080), pelvis=(-4, 0, -14), spine=(-3, 0, -6), spine2=(-3, 0, -6), neck=(4, 0, 11), head=(2, 0, 13), elR=(.330, .330, 1.130), dirsekR=(.7, -.7, -.4), silahR=(.05, .74, .60), elL=(-.170, .330, 1.180), cape=(-6, 0, 0)))], sira=GEC)

KIRMIZI = Klip([(-12, {**H, **D, 'kalca': (0, 0, -.070), 'pelvis': (-2, 0, -26), 'spine2': (-6, 0, -4), 'neck': (0, 0, 12), 'head': (4, 0, 16), 'elR': (.400, .000, 1.150), 'dirsekR': (.8, -.8, -.2), 'silahR': (.30, .62, .70), 'elL': (-.075, .400, 1.250), 'dirsekL': (-1, -.2, -.5), 'kalkan': (-.34, 1, *KG)}),
    (-3, dict(kalca=(0, .010, -.095), elL=(-.060, .430, 1.330), kalkan=(-.28, 1, .05, .06, -.08, 1))),
    (0, dict(kalca=(0, .015, -.105), elL=(-.060, .430, 1.345), cape=(-6, 0, 0))),
    # darbe: kalkan göğsüne çöker, dizler bükülür
    (1.8, dict(kalca=(0, -.050, -.150), pelvis=(4, 0, -30), spine=(3, 0, -4), spine2=(1, 0, -3), neck=(0, 0, 13), head=(-3, 0, 17), elR=(.420, -.050, 1.140), elL=(-.090, .325, 1.265), kalkan=(-.36, 1, .05, .06, -.22, 1), cape=(-12, 0, 0))),
    # karşılık: sağ omuzunun üstünden iner
    (6.5, dict(kalca=(0, -.045, -.100), pelvis=(2, 0, -34), spine=(3, 0, -10), spine2=(4, 0, -12), neck=(-1, 0, 23), head=(-1, 0, 25), elR=(.425, -.060, 1.480), dirsekR=(.9, -.3, -.6), silahR=(.24, -.20, .95), elL=(-.110, .370, 1.180), kalkan=(-.45, 1, *KG))),
    (11, dict(kalca=(0, -.050, -.080), pelvis=(3, 0, -32), spine=(5, 0, -10), spine2=(6, 0, -12), elR=(.300, -.060, 1.750), dirsekR=(1, .2, -.1), silahR=(.06, -.74, .60), elL=(-.170, .330, 1.140), cape=(-9, 0, -4))),
    (14.4, dict(kalca=(0, .040, -.085), pelvis=(-5, 0, -10), spine=(-3, 0, -4), spine2=(-3, 0, -5), neck=(4, 0, 9), head=(3, 0, 10), elR=(.215, .330, 1.790), dirsekR=(.9, .2, -.4), silahR=(-.06, -.12, .99))),
    (15.8, dict(elR=(.150, .550, 1.600), dirsekR=(.6, -.1, -.8), silahR=(-.06, .50, .86))),
    (17, dict(kalca=(0, .105, -.110), pelvis=(-12, 0, 6), spine=(-8, 0, 3), spine2=(-8, 0, 4), neck=(11, 0, -5), head=(9, 0, -7), elR=(.080, .640, 1.330), dirsekR=(.35, -.3, -1), silahR=(-.08, .91, .41), elL=(-.310, .100, 1.090), dirsekL=(-1, -.6, -.3), kalkan=(-1, .5, .05, .10, .05, 1), cape=(-20, 0, 4))),
    (18.8, dict(elR=(.190, .520, 1.420), silahR=(.08, .52, .85), pelvis=(-8, 0, -2), spine=(-6, 0, -2), spine2=(-5, 0, -2))),
    # toparlanıp kalkanını kaldırır; ağırlığı daha oturmadan son darbe gelir
    (24, dict(kalca=(0, .000, -.090), pelvis=(-3, 0, -20), spine=(-3, 0, -5), spine2=(-4, 0, -5), neck=(4, 0, 14), head=(3, 0, 16), elR=(.410, .180, 1.200), dirsekR=(.8, -.7, -.3), silahR=(.36, .46, .80), elL=(-.150, .370, 1.200), dirsekL=(-1, -.25, -.5), kalkan=(-.45, 1, *KG), cape=(-8, 0, 0))),
    (30, dict(kalca=(0, -.010, -.110), pelvis=(-2, 0, -27), elL=(-.060, .425, 1.330), kalkan=(-.28, 1, .05, .06, -.08, 1))),
    (32, dict(kalca=(0, -.010, -.115), elL=(-.060, .425, 1.340))),
    # kalkan yana savrulur, gövde açılır, geriye iki adım
    (34, dict(kalca=(-.01, -.090, -.130), pelvis=(8, 2, -8), spine=(6, 2, 2), spine2=(6, 2, 4), neck=(-5, 0, 2), head=(-10, 2, 0), elR=(.460, .080, 1.260), silahR=(.62, .30, .70), elL=(-.200, .270, 1.190), kalkan=(-.62, .8, .05, .12, -.34, 1), cape=(-16, 0, 8))),
    (37.5, dict(kalca=(-.02, -.130, -.150), pelvis=(14, 3, 10), spine=(9, 2, 6), spine2=(9, 3, 8), neck=(-9, 0, -8), head=(-14, 3, -10), elR=(.540, -.040, 1.330), dirsekR=(.8, -.5, -.4), silahR=(.80, .02, .60), elL=(-.450, .150, 1.270), dirsekL=(-1, -.5, -.3), kalkan=(-1, .15, .10, .20, -.10, 1), cape=(-22, 0, 10))),
    (43, dict(kalca=(-.01, -.090, -.190), pelvis=(5, 1, 2), spine=(1, 0, 2), spine2=(0, 0, 2), neck=(-1, 0, -2), head=(-3, 0, -2), elR=(.500, .040, 1.080), silahR=(.62, .52, .42), elL=(-.390, .220, 1.120), kalkan=(-.9, .5, .05, .10, .05, 1), cape=(-4, 0, 3))),
    (52, dict(kalca=(0, -.020, -.130), pelvis=(-4, 0, -14), spine=(-4, 0, -3), spine2=(-5, 0, -3), neck=(3, 0, 8), head=(4, 0, 10), elR=(.420, .080, 1.110), silahR=(.36, .62, .60), elL=(-.170, .360, 1.180), dirsekL=(-1, -.3, -.5), kalkan=(-.5, 1, *KG), cape=(-8, 0, 0)))], sira=GEC)

# gövdenin ileri yolu (kendi önüne doğru, m) ve ayak adımları: (kalkış, basış, ayağın yeni yeri). Hepsi askerin T=0'daki yerine göre
YOL = {'mavi': Klip([(-9, dict(x=-.30)), (-4, dict(x=-.12)), (0, dict(x=0.)), (6, dict(x=-.02)), (12, dict(x=-.04)), (17, dict(x=-.04)), (20, dict(x=-.10)), (26, dict(x=-.04)), (32, dict(x=.22)), (37, dict(x=.30)), (46, dict(x=.40)), (56, dict(x=.42))], sira={}),
       'kirmizi': Klip([(-9, dict(x=-.10)), (-2, dict(x=0.)), (0, dict(x=0.)), (3, dict(x=-.09)), (8, dict(x=-.08)), (17, dict(x=.05)), (24, dict(x=-.02)), (31, dict(x=-.03)), (33.5, dict(x=-.16)), (37, dict(x=-.36)), (42, dict(x=-.46)), (56, dict(x=-.44))], sira={})}
ADIM = {'mavi': dict(R=[(-99, -98, -.20), (18, 21, -.32), (27, 31, .06), (38, 43, .20)], L=[(-7, -2.5, .21), (28.5, 32, .47), (40, 45, .60)], ilk=dict(R=-.20, L=-.10)),
        'kirmizi': dict(R=[(1, 4, -.32), (12, 16, -.12), (19, 23, -.24), (32.8, 35.6, -.52), (38.5, 42.5, -.66)], L=[(12.5, 16.5, .28), (20, 24, .18), (35.2, 38.4, -.10), (42, 46, -.24)], ilk=dict(R=-.20, L=.21))}
_y = lambda t: t * t * (3 - 2 * t)


def poz(kim, T):
    """→ (ileri yol m, poz). Ayak hedefi = dünyadaki basış yeri − gövdenin yolu"""
    p = dict((MAVI if kim == 'mavi' else KIRMIZI)(T)); y = float(YOL[kim](T)['x']); A = ADIM[kim]
    for t in 'RL':
        yer, z, e = A['ilk'][t], 0., 0.
        for a, b, yeni in A[t]:
            if T >= b: yer = yeni
            elif T > a: q = (T - a) / (b - a); yer0, yer = yer, yer + (yeni - yer) * _y(q); z = .085 * math.sin(math.pi * q) * min(1, abs(yeni - yer0) / .2 + .35); e = (-16 if yeni > yer0 else 12) * math.sin(2 * math.pi * q) * .6
        k = np.array(p['ayak' + t], float); k[1] = yer - y; k[2] += z; p['ayak' + t] = k; p['taban' + t] = np.array(p['taban' + t], float) + [e, 0]
    s = math.sin(T * .55 + (0 if kim == 'mavi' else 2)); p['cape'] = np.array(p['cape'], float) + [2.5 * s, 0, 2 * math.cos(T * .4)]; return y, p


def zaman(k, tv, n):
    """Film karesi → gerçek kare. Yalnız darbelerin hemen ardında kısa ağır çekim; tv: darbe 1'in filmde düştüğü kare"""
    q = np.arange(-6, n + 40, .25); T = [0.]          # her adımın hızı o anki T'ye bağlı: ileri doğru sayılır
    def hiz(t): return 1 - .72 * _v(t, 0, 4.5) - .45 * _v(t, 17, 3.0) - .68 * _v(t, 32, 4.5)
    for _ in q[1:]: T.append(T[-1] + .25 * hiz(T[-1] - 6 - tv))
    return float(np.interp(k, q, np.array(T) - 6))


def _v(t, d, s): return float(np.clip((t - d + .9) / .9, 0, 1) * (1 - _y(np.clip((t - d - s * .45) / (s * .9), 0, 1))))
