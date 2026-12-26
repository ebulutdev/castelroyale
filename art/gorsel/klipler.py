# Kule İttifakı — oyundaki piyadenin klipleri (kılıçlı, okçu, paladin). Pozlar asker.py'deki coz() sözlüğüdür; gerçek metre, ön +Y.
#
#   KLIP[tur][ad] = dict(f=işlev(u 0..1) → poz, n=kare, dur=sn, loop, hit)
#
# Yürüyüş ve koşuda basan ayağın topuk–tarak ekseni yerde kalır: gövde bir çevrimde BOY metre ilerlerken ayak aynı hızla geriye gider.
import math
import numpy as np
import asker as K
from hareket import Klip, H, COK

BOY = {'walk': 1.55, 'run': 3.10}                   # bir çevrimde (iki adım) alınan yol, gerçek metre
AN = np.array([-.115, .055])                        # tarak ekleminden bileğe: (geri, yukarı)
TR = np.array([.115, .030])                         # bilekten tarağa: ileri; tarağın yerden yüksekliği
HIZLI = dict(pelvis=-.03, kalca=-.03, spine=-.015, spine2=-.005, silahR=.012, elL=.015, kalkan=.02, head=.015)
s_, c_ = lambda a: math.sin(a * 2 * math.pi), lambda a: math.cos(a * 2 * math.pi)


def _ayak(p, L, d, kay, h, kalkis, basis):
    """p: bacağın evresi (0 = topuk basar). Dönen: bilek (y, z), taban açısı, parmak açısı"""
    p %= 1
    if p < d:                                       # basıyor: tarak gövdeye göre sabit hızla geriye
        y = L * (d / 2 - p) + kay; q = p / d; a = basis * max(0, 1 - q / .22) ** 1.5 - kalkis * max(0, (q - .55) / .45) ** 1.6; z = 0
    else:                                           # havada: uçları yerdeki hıza bağlanan eğri
        q = (p - d) / (1 - d); v = -L * (1 - d); a0, a1 = -L * d / 2 + kay, L * d / 2 + kay
        y = a0 * (2 * q ** 3 - 3 * q * q + 1) + v * (q ** 3 - 2 * q * q + q) + a1 * (3 * q * q - 2 * q ** 3) + v * (q ** 3 - q * q)
        z = h * math.sin(math.pi * min(1, q * 1.08)) ** 1.15 if q < .926 else 0; k = q * q * (3 - 2 * q); a = -kalkis * (1 - min(1, q / .75)) ** 1.4 * (1 + .4 * math.sin(math.pi * q)) + basis * max(0, (k - .55) / .45)
    r = math.radians(a); b = np.array([AN[0] * math.cos(r) - AN[1] * math.sin(r), AN[0] * math.sin(r) + AN[1] * math.cos(r)])
    if a > 0: b[1] = AN[1] + .090 * math.sin(r) * .55           # topuk üstünde
    return y + TR[0] + b[0], TR[1] + z + b[1], a, max(0, -a) * .92 if p < d else max(0, -a) * .35


def adim(tur, silah):
    """tur: walk | run · silah: üst gövdeyi süren işlev(sallanma −1..1, evre) → poz parçası"""
    L = BOY[tur]; kos = tur == 'run'; d, kay, h, kal, bas = (.335, -.07, .30, 62, 6) if kos else (.60, -.02, .085, 42, 14)
    def f(u):
        yR, zR, aR, tR = _ayak(u, L, d, kay, h, kal, bas); yL, zL, aL, tL = _ayak(u + .5, L, d, kay, h, kal, bas); w = c_(u - d * .35)          # w > 0: sağ bacak önde
        if kos:
            p = dict(kalca=(.012 * s_(u + .05), .0, -.075 + .030 * -c_(2 * (u - d / 2 + .02))), pelvis=(-9, 2.5 * s_(u), 11 * w), spine=(-5, 0, -8 * w), spine2=(-5, -1.5 * s_(u), -11 * w), neck=(6, 0, 3 * w), head=(8, 0, 5 * w), cape=(-22 + 6 * c_(2 * u + .2), 3 * s_(u), 0))
        else:
            p = dict(kalca=(.018 * s_(u + .02), 0, -.030 + .013 * -c_(2 * (u - .05))), pelvis=(-2, 3 * s_(u), 6 * w), spine=(-1.5, -1 * s_(u), -5 * w), spine2=(-2, -1.5 * s_(u), -6 * w), neck=(1.5, 0, 2 * w), head=(2, 0, 3 * w), cape=(-9 + 4 * c_(2 * u + .2), 2 * s_(u), 0))
        x = .085 if kos else .098
        p.update(ayakR=(x, yR, zR), ayakL=(-x, yL, zL), tabanR=(aR, -7), tabanL=(aL, 7), toeR=tR, toeL=tL, dizR=(.10, 1, 0), dizL=(-.10, 1, 0)); p.update(silah(-w, u, kos)); return p
    return f


# --- üst gövde: q > 0 iken sağ el önde (sol bacakla birlikte)
def ust_kilic(q, u, kos):
    if kos: return dict(elR=(.335, .100 + .150 * q, 1.045 + .055 * q), dirsekR=(.6, -.9, -.35), silahR=(.10, .60 + .10 * q, .78), elL=(-.170, .300 - .060 * q, 1.150 - .02 * q), dirsekL=(-1, -.35, -.45), kalkan=(-.62, 1, .05, .06, -.05, 1))
    return dict(elR=(.325, .070 + .110 * q, .900 + .018 * q), dirsekR=(.6, -.8, 0), silahR=(.16, .90, -.26), elL=(-.215, .255 - .050 * q, 1.060), dirsekL=(-1, -.45, -.35), kalkan=(-.72, 1, .05, .06, -.05, 1))


def ust_yay(q, u, kos):
    if kos: return dict(elR=(.260, .150 + .200 * q, 1.060 + .070 * q), dirsekR=(.6, -.9, -.3), elL=(-.330, .130 - .130 * q, .960), dirsekL=(-.7, -.8, 0), silahL=(-.12, .80, .42), kiris=0, ok=0)
    return dict(elR=(.285, .060 + .150 * q, .880 + .02 * abs(q)), dirsekR=(.5, -.8, 0), elL=(-.310, .090 - .090 * q, .890), dirsekL=(-.6, -.8, 0), silahL=(-.10, .86, .36), kiris=0, ok=0)


# --- bekleme
B0 = dict(kalca=(0, 0, -.018), pelvis=(0, 0, -8), spine=(-1, 0, -1), spine2=(-1, 0, -1), neck=(0, 0, 4), head=(0, 0, 5), ayakR=(.140, -.070, .085), tabanR=(0, -22), ayakL=(-.125, .090, .085), tabanL=(0, 8), cape=(-4, 0, 0))
def bekle(silah):
    def f(u):
        n = s_(u); p = {**B0, **silah}; p.update(kalca=(.007 * s_(u + .1), 0, -.018 - .004 * n), spine2=(-1 + 1.5 * n, 0, -1), clR=(0, -2.0 - 1.2 * n, 0), clL=(0, 2.0 + 1.2 * n, 0), head=(-.8 * n, 0, 5 + 5 * s_(u + .12)), cape=(-4 + 1.5 * s_(u - .1), 0, 0))
        for k in ('elR', 'elL'): p[k] = np.array(silah[k]) + (0, .002 * n, .006 * n)
        return p
    return f
DUR_KILIC = dict(elR=(.335, .100, .890), dirsekR=(.6, -.8, 0), silahR=(.20, .84, -.50), elL=(-.205, .285, 1.080), dirsekL=(-1, -.4, -.4), kalkan=(-.60, 1, .05, .06, -.05, 1))
DUR_YAY = dict(elR=(.275, .075, .885), dirsekR=(.5, -.8, 0), elL=(-.300, .200, .960), dirsekL=(-.8, -.7, 0), silahL=(-.06, .50, .86), kiris=0, ok=0)

# --- vuruşlar (u: 0..1; darbe ORTADA; tepe = .62 × darbe: units.js hazırlıkta orada bekler). Ayaklar yerinden oynamaz.
D = dict(ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2), cape=(-6, 0, 0))
SAVUR_YERINDE = [(0, {**H, **D}),
    (.17, dict(kalca=(0, -.02, -.060), pelvis=(1, 0, -28), spine=(1, 0, -9), spine2=(1, 0, -10), neck=(1, 0, 18), head=(0, 0, 20), elR=(.420, .000, 1.390), dirsekR=(.75, -.5, -.8), silahR=(.25, -.15, .95), elL=(-.050, .390, 1.160), kalkan=(-.4, 1, .05, .06, -.05, 1))),
    (.31, dict(kalca=(0, -.05, -.080), pelvis=(1, 0, -33), spine=(2, 0, -13), spine2=(2, 0, -16), neck=(0, 0, 25), head=(-1, 0, 27), elR=(.440, -.150, 1.510), dirsekR=(.8, -.45, -.8), silahR=(.50, -.62, .58), elL=(-.090, .380, 1.180), dirsekL=(-1, .1, -.5), kalkan=(-.5, 1, .05, .06, -.05, 1), cape=(-10, 0, -4))),
    (.40, dict(kalca=(.01, .02, -.085), pelvis=(-3, 0, -10), spine=(-1, 0, -8), spine2=(-1, 0, -12), neck=(1, 0, 14), head=(0, 0, 17), elR=(.480, .300, 1.470), dirsekR=(.2, -.45, -1), silahR=(.95, .02, .22), elL=(-.240, .200, 1.110), kalkan=(-.85, .6, .05, .06, -.05, 1))),
    (.45, dict(elR=(.360, .560, 1.400), dirsekR=(-.05, -.35, -1), silahR=(.80, .60, .05))),
    (.50, dict(kalca=(.02, .085, -.090), pelvis=(-6, 0, 14), spine=(-4, 0, 6), spine2=(-4, 0, 6), neck=(4, 0, -9), head=(3, 0, -12), elR=(.150, .690, 1.330), dirsekR=(-.2, -.25, -1), silahR=(.38, .92, -.08), elL=(-.330, .060, 1.060), dirsekL=(-1, -.6, -.3), kalkan=(-1, .2, .05, .10, .05, 1), cape=(-16, 0, 6))),
    (.555, dict(pelvis=(-6, 0, 20), spine=(-4, 0, 9), spine2=(-4, 0, 10), elR=(-.090, .690, 1.290), silahR=(-.02, 1, -.12))),
    (.64, dict(kalca=(.01, .090, -.085), pelvis=(-5, 0, 25), spine=(-4, 0, 11), spine2=(-4, 0, 13), neck=(5, 0, -18), head=(4, 0, -22), elR=(-.300, .560, 1.230), dirsekR=(.05, -.2, -1), silahR=(-.48, .86, -.12), cape=(-8, 0, 10))),
    (.74, dict(elR=(-.300, .520, 1.170), dirsekR=(.25, -.1, -1), silahR=(-.70, .68, .08))), (1, {**H, **D})]
YAR = [(0, {**H, **D}),                                                  # paladin: tepeden iner
    (.17, dict(kalca=(0, -.02, -.055), pelvis=(1, 0, -22), spine=(3, 0, -7), spine2=(4, 0, -8), neck=(-1, 0, 15), head=(-1, 0, 17), elR=(.330, .060, 1.560), dirsekR=(1, -.1, -.4), silahR=(-.05, .02, 1), elL=(-.110, .370, 1.150), kalkan=(-.5, 1, .05, .06, -.05, 1))),
    (.31, dict(kalca=(0, -.045, -.065), pelvis=(3, 0, -27), spine=(5, 0, -8), spine2=(6, 0, -10), neck=(-3, 0, 18), head=(-3, 0, 20), elR=(.235, -.030, 1.780), dirsekR=(1, .3, .0), silahR=(-.16, -.66, .62), elL=(-.140, .370, 1.170), dirsekL=(-1, 0, -.5), kalkan=(-.6, 1, .05, .06, -.05, 1), cape=(-12, 0, 0))),
    (.40, dict(kalca=(0, .03, -.075), pelvis=(-5, 0, -10), spine=(-3, 0, -4), spine2=(-3, 0, -5), neck=(4, 0, 9), head=(3, 0, 10), elR=(.215, .330, 1.800), dirsekR=(.9, .2, -.4), silahR=(-.10, -.22, .97))),
    (.45, dict(elR=(.170, .560, 1.580), dirsekR=(.6, -.1, -.8), silahR=(-.06, .42, .90))),
    (.50, dict(kalca=(0, .095, -.105), pelvis=(-13, 0, 2), spine=(-9, 0, 2), spine2=(-9, 0, 3), neck=(12, 0, -2), head=(10, 0, -3), elR=(.120, .630, 1.260), dirsekR=(.35, -.3, -1), silahR=(-.04, .93, .36), elL=(-.310, .080, 1.080), dirsekL=(-1, -.6, -.3), kalkan=(-1, .4, .05, .10, .05, 1), cape=(-24, 0, 0))),
    (.57, dict(kalca=(0, .100, -.120), pelvis=(-15, 0, 6), spine=(-11, 0, 4), spine2=(-11, 0, 5), neck=(14, 0, -5), head=(12, 0, -6), elR=(.060, .560, .980), dirsekR=(.4, -.3, -.9), silahR=(-.05, .96, -.28))),
    (.70, dict(elR=(.020, .500, .930), silahR=(-.08, .95, -.30), cape=(-10, 0, 0))), (.85, dict(elR=(.190, .330, 1.080), dirsekR=(.5, -.45, -.95), silahR=(-.10, .74, .50))), (1, {**H, **D})]
YB = {**DUR_YAY, 'ayakR': (.150, -.210, .085), 'tabanR': (0, -62), 'ayakL': (-.110, .200, .085), 'tabanL': (0, -8), 'kalca': (0, 0, -.030), 'pelvis': (0, 0, -34), 'spine': (0, 0, -8), 'spine2': (0, 0, -6), 'neck': (0, 0, 22), 'head': (0, 0, 24), 'elL': (-.130, .420, 1.110), 'silahL': (.12, .30, .94), 'elR': (.200, .180, 1.080), 'cape': (-4, 0, 0)}
GER = dict(kalca=(0, -.010, -.035), pelvis=(0, 0, -46), spine=(1, 0, -16), spine2=(1, 0, -14), neck=(0, 3, 36), head=(0, 4, 38), elL=(-.050, .600, 1.450), dirsekL=(-.9, -.1, -.5), silahL=(.06, .05, 1))
OK_AT = [(0, YB),                                                        # okluktan ok → kirişe → yanağa → bırak (.70)
    (.12, dict(pelvis=(0, 0, -38), elL=(-.110, .470, 1.190), elR=(.250, -.060, 1.030), dirsekR=(.7, -.9, .2))),
    (.26, {**GER, 'elR': (.035, .470, 1.400), 'dirsekR': (.8, -.6, -.2)}), (.30, dict(elR=(.028, .480, 1.420))),
    (.434, dict(elR=(.098, .085, 1.525), dirsekR=(.85, -.75, .12), neck=(-1, 5, 36), head=(-1, 6, 38))),
    (.68, dict(elR=(.104, .062, 1.528))), (.70, dict(elR=(.106, .055, 1.528))),
    (.76, dict(elR=(.185, -.090, 1.500), dirsekR=(.85, -.7, .0), elL=(-.060, .606, 1.435), silahL=(.05, .16, .98))), (.84, dict(elR=(.215, -.080, 1.440))), (1, YB)]

# --- yara ve ölüm
def sars(taban):
    a = dict(kalca=(0, -.075, -.075), pelvis=(7, 0, -6), spine=(8, 3, 4), spine2=(9, 4, 6), neck=(-6, 0, -6), head=(-12, 5, -10)); t = {**taban}
    for k, d in (('elR', (.05, -.10, .10)), ('elL', (-.05, -.07, .06))): a[k] = np.array(t[k]) + d
    return [(0, t), (.32, a), (.55, {k: K.karis({k: v}, {k: t[k]}, .25)[k] for k, v in a.items() if k in t}), (1, t)]
SIRT = [(0, {**H, **D}),                                                 # göğsünden vurulur: geriye savrulup sırtüstü
    (.10, dict(kalca=(0, -.070, -.050), pelvis=(9, 0, -12), spine=(9, 0, -2), spine2=(11, 0, 0), neck=(-14, 0, 6), head=(-18, 0, 8), elR=(.400, .170, 1.420), dirsekR=(.8, -.5, -.3), silahR=(.35, .25, .90), elL=(-.420, .200, 1.330), dirsekL=(-1, -.4, -.3), kalkan=(-.9, .4, .1, .1, .2, 1))),
    (.30, dict(kalca=(0, -.240, -.220), pelvis=(27, 2, -8), spine=(9, 1, 0), spine2=(9, 1, 2), neck=(-10, 0, 6), head=(-12, 2, 8), elR=(.560, .060, 1.300), silahR=(.75, .15, .60), elL=(-.520, .080, 1.180), kalkan=(-1, .1, .3, .2, .3, 1), ayakR=(.190, -.120, .085), tabanR=(10, -40), ayakL=(-.125, .300, .120), tabanL=(24, 6), dizR=(.4, 1, .4), dizL=(-.3, 1, .4))),
    (.50, dict(kalca=(0, -.430, -.560), pelvis=(56, 3, -4), spine=(5, 1, 2), spine2=(5, 2, 3), elR=(.660, -.180, .760), dirsekR=(.6, -.4, -.4), silahR=(.90, -.10, .30), elL=(-.560, -.060, .720), kalkan=(-.8, .1, .7, .2, .6, .6), ayakR=(.230, .080, .090), tabanR=(34, -36), ayakL=(-.140, .230, .110), tabanL=(44, 16), dizR=(.5, .6, .9), dizL=(-.5, .6, .9))),
    (.66, dict(kalca=(0, -.560, -.790), pelvis=(82, 4, 0), spine=(3, 2, 3), spine2=(3, 2, 3), neck=(2, 0, 10), head=(6, 6, 14), elR=(.690, -.700, .120), silahR=(.95, -.25, .05), elL=(-.560, -.560, .180), dirsekL=(-1, -.3, -.2), kalkan=(-.3, .0, 1, .4, .9, .05), ayakR=(.250, .160, .110), tabanR=(66, -34), ayakL=(-.140, .040, .110), tabanL=(58, 24), dizR=(.5, 0, 1), dizL=(-.55, 0, 1))),
    (.74, dict(kalca=(0, -.560, -.772), pelvis=(79, 4, 0), head=(-2, 7, 17))),
    (.86, dict(kalca=(0, -.560, -.800), pelvis=(84, 4, 0), spine=(3, 2, 3), spine2=(2, 2, 3), neck=(-4, 0, 14), head=(-6, 8, 20), elR=(.660, -.860, .085), dirsekR=(.5, -.2, -.5), elL=(-.520, -.600, .105), dirsekL=(-1, -.2, -.2), ayakR=(.250, .220, .100), tabanR=(74, -34), ayakL=(-.140, .080, .095), tabanL=(66, 26))), (1, dict(kalca=(0, -.560, -.800)))]


def _tek(anahtar, **k): f = Klip(anahtar, **({'sira': HIZLI} | k)); return lambda u: f(u)
def _cok(u): return Klip(COK)(u * 1.55)
def _yaysiz(f): return lambda u: {**f(u), 'kiris': 0, 'ok': 0}


def _ok(u):
    """Kiriş eli .28–.70 arasında izler; ok okluktan çıkınca görünür, bırakılınca kaybolur"""
    return dict(kiris=1 if .285 <= u <= .705 else 0, ok=1 if .13 <= u <= .705 else 0)


ORTAK = lambda ust, durus, vurus, **v: dict(idle=dict(f=bekle(durus), n=24, dur=2.6, loop=True), walk=dict(f=adim('walk', ust), n=24, dur=.95, loop=True), run=dict(f=adim('run', ust), n=24, dur=.62, loop=True), attack=dict(f=vurus, n=30, loop=True, **v))
_hY = {**B0, **DUR_YAY}
KLIP = {
    'soldier': {**ORTAK(ust_kilic, DUR_KILIC, _tek(SAVUR_YERINDE), dur=.7143, hit=.5), 'hurt': dict(f=_tek(sars({**H, **D})), n=14, dur=.30, loop=False), 'death': dict(f=_tek(SIRT), n=30, dur=1.15, loop=False), 'death2': dict(f=_cok, n=32, dur=1.55, loop=False)},
    'archer': {**ORTAK(ust_yay, DUR_YAY, lambda u, g=_tek(OK_AT, sira={}): {**g(u), **_ok(u)}, dur=1.0, hit=.70), 'hurt': dict(f=_yaysiz(_tek(sars(_hY))), n=14, dur=.30, loop=False), 'death': dict(f=_yaysiz(_tek(SIRT)), n=30, dur=1.15, loop=False), 'death2': dict(f=_yaysiz(_cok), n=32, dur=1.55, loop=False)},
}
KLIP['paladin'] = {**KLIP['soldier'], 'attack': dict(f=_tek(YAR), n=30, dur=.7143, loop=True, hit=.5)}


# ================================================================ ek hareketler: üçüncü vuruş, gard, sersemlik, nara, hücum koşusu, bekleyiş çeşidi, yana ve yüzüstü düşüş
SAPLA = [(0, {**H, **D}),                                                # saplama: kılıç kalçaya çekilir, bedenin ağırlığıyla ileri
    (.17, dict(kalca=(0, -.02, -.070), pelvis=(0, 0, -30), spine=(1, 0, -8), spine2=(1, 0, -9), neck=(0, 0, 18), head=(0, 0, 21), elR=(.330, -.010, 1.170), dirsekR=(.7, -.9, -.2), silahR=(-.02, .97, .22), elL=(-.040, .400, 1.200), kalkan=(-.35, 1, .05, .06, -.05, 1))),
    (.31, dict(kalca=(0, -.060, -.100), pelvis=(1, 0, -38), spine=(2, 0, -12), spine2=(2, 0, -14), neck=(-1, 0, 27), head=(-1, 0, 31), elR=(.300, -.230, 1.190), dirsekR=(.6, -1, .0), silahR=(-.06, .99, .06), elL=(-.060, .410, 1.210), dirsekL=(-1, .1, -.5), kalkan=(-.4, 1, .05, .06, -.05, 1), cape=(-9, 0, -5))),
    (.42, dict(kalca=(.01, .050, -.110), pelvis=(-5, 0, -8), spine=(-3, 0, -3), spine2=(-3, 0, -4), neck=(3, 0, 8), head=(2, 0, 10), elR=(.240, .260, 1.250), dirsekR=(.6, -.7, -.4), silahR=(-.05, 1, .0), elL=(-.200, .250, 1.120), kalkan=(-.8, .7, .05, .06, -.05, 1))),
    (.50, dict(kalca=(.02, .125, -.125), pelvis=(-10, 0, 22), spine=(-6, 0, 9), spine2=(-6, 0, 10), neck=(7, 0, -16), head=(6, 0, -19), elR=(.075, .735, 1.290), dirsekR=(.4, -.4, -1), silahR=(-.03, 1, -.05), elL=(-.340, .040, 1.040), dirsekL=(-1, -.6, -.3), kalkan=(-1, .2, .05, .10, .05, 1), cape=(-20, 0, 5))),
    (.57, dict(elR=(.070, .730, 1.280), silahR=(-.03, 1, -.06))),
    (.72, dict(kalca=(.01, .060, -.090), pelvis=(-5, 0, 4), spine=(-3, 0, 2), spine2=(-4, 0, 2), neck=(4, 0, -2), head=(4, 0, -2), elR=(.260, .260, 1.180), dirsekR=(.6, -.8, -.4), silahR=(-.05, .95, .30), cape=(-9, 0, 0))), (1, {**H, **D})]
_GARD = {**H, **D, 'kalca': (0, .005, -.085), 'pelvis': (-2, 0, -26), 'spine': (-5, 0, -4), 'spine2': (-6, 0, -4), 'neck': (5, 0, 14), 'head': (4, 0, 16), 'elR': (.350, -.010, 1.330), 'dirsekR': (.8, -.7, -.4), 'silahR': (-.08, .60, .80), 'elL': (-.075, .415, 1.235), 'dirsekL': (-1, .0, -.55), 'kalkan': (-.30, 1, .05, .06, -.05, 1)}
def gard(u):
    """Kalkan önde, dizler yaylı: ağırlık ayaktan ayağa geçer, kalkan bir kez yukarı tartılır (basan ayak kıpırdamaz)"""
    n, m = s_(u), max(0, s_(u * 1 - .30)) ** 3; p = dict(_GARD); p.update(kalca=(.022 * n, .008 * c_(u), -.085 - .010 * s_(2 * u)), pelvis=(-2, 1.6 * n, -26 + 2 * n), spine2=(-6 - 2 * m, -1.2 * n, -4), head=(4 + 2 * m, 0, 16 - 3 * n), cape=(-8 + 2 * s_(2 * u), 1.5 * n, 0))
    p['elL'] = np.array(_GARD['elL']) + (.012 * n, .006 * c_(u), .010 * s_(2 * u) + .055 * m); p['elR'] = np.array(_GARD['elR']) + (.010 * n, -.010 * c_(u), .012 * s_(u + .2)); p['silahR'] = np.array(_GARD['silahR']) + (.05 * n, .06 * c_(u), 0); return p


def sersem(d):
    """Sersemlik: gövde daire çizer, silah düşük, baş öne sarkar"""
    t = {**H, **D, **d}
    def f(u):
        a, b = s_(u), c_(u); p = dict(t); p.update(kalca=(.045 * a, .020 * b - .01, -.075 + .012 * c_(2 * u)), pelvis=(-3 + 4 * b, 5 * a, -14 + 4 * a), spine=(-7 + 4 * b, 5 * s_(u - .06), -2), spine2=(-9 + 4 * b, 5 * s_(u - .10), 2), neck=(-10, 5 * s_(u - .16), 4), head=(-15 + 6 * c_(u - .16), 10 * s_(u - .20), 6 + 7 * a), cape=(-6 + 4 * c_(u - .2), 4 * a, 0),
            tabanR=(0, -40), tabanL=(0, 8), ayakR=(.190, -.150, .085), ayakL=(-.160, .150, .085)); p['elR'] = np.array(t['elR']) + (.030 * s_(u - .12), .040 * c_(u - .12), .015 * b); p['elL'] = np.array(t['elL']) + (.030 * s_(u - .15), .030 * c_(u - .15), .012 * a); return p
    return f
_SK = dict(elR=(.390, .120, .900), dirsekR=(.7, -.8, 0), silahR=(.35, .75, -.62), elL=(-.340, .160, .960), dirsekL=(-1, -.6, 0), kalkan=(-1, .35, .15, .1, .1, 1))
_SY = {**DUR_YAY, 'elR': (.330, .100, .900), 'elL': (-.350, .150, .930)}


def nara(d, silahli=True):
    """Savaş narası: çöker, göğsünü açıp silahını göğe kaldırır, iki kez sarsar"""
    ust = dict(elR=(.300, .060, 1.860), dirsekR=(1, .1, -.2), silahR=(.10, -.10, 1), elL=(-.440, .130, 1.250), dirsekL=(-1, -.5, -.2), kalkan=(-.9, .55, .05, .06, -.05, 1)) if silahli else dict(elR=(.330, .060, 1.780), dirsekR=(1, .1, -.2), elL=(-.330, .200, 1.560), dirsekL=(-1, -.3, -.3), silahL=(-.10, .10, 1))
    y = {k: v for k, v in d.items() if k not in ('kiris', 'ok')}; s = dict(kiris=0, ok=0) if not silahli else {}
    yan = dict(elR=(.430, .130, 1.230), dirsekR=(.8, -.7, -.3), silahR=(.50, .55, .62)) if silahli else dict(elR=(.400, .130, 1.200), dirsekR=(.8, -.7, -.3))          # silah yüzün önünden değil yandan geçer
    sar = lambda dz, b: dict(elR=np.array(ust['elR']) + (0, 0, dz), head=(17 + b, 0, 3), spine2=(11 + b / 2, 0, 2))
    A = [(0, {**D, **B0, **y, **s}), (.16, dict(kalca=(0, -.01, -.100), pelvis=(-6, 0, -10), spine=(-7, 0, -4), spine2=(-8, 0, -4), neck=(-4, 0, 6), head=(-9, 0, 7), **yan)), (.36, dict(kalca=(0, .02, -.030), pelvis=(4, 0, -6), spine=(8, 0, 0), spine2=(10, 0, 2), neck=(9, 0, 3), head=(15, 0, 3), cape=(-14, 0, 0), **ust)),
         (.46, sar(-.045, 3)), (.55, sar(.0, 0)), (.64, sar(-.045, 3)), (.73, sar(-.005, 0)), (.87, dict(kalca=(0, 0, -.025), pelvis=(0, 0, -8), spine=(1, 0, 0), spine2=(1, 0, 0), neck=(1, 0, 4), head=(2, 0, 5), **yan)), (1, {**D, **B0, **y, **s})]
    return _tek(A)


def ust_hucum(q, u, kos):          # hücum: kılıç başın üstünde, kalkan göğsün önünde
    return dict(elR=(.350, -.020 + .060 * q, 1.640 + .030 * q), dirsekR=(1, -.1, -.3), silahR=(.02, -.25 + .12 * q, .97), elL=(-.090, .400 - .030 * q, 1.220 - .015 * q), dirsekL=(-1, -.1, -.5), kalkan=(-.35, 1, .05, .06, -.05, 1))


def bekle2(silah, tur):
    """Bekleyiş çeşidi: ağırlığını öteki bacağa alır, iki yanına bakınır; kılıçlı silahını omzuna vurur, okçu kirişini yoklar"""
    y = {k: np.array(v, float) if isinstance(v, tuple) else v for k, v in silah.items()}; D1 = {**B0, **y}
    if tur == 'okcu': K1, K2 = dict(elR=(.160, .260, 1.180), dirsekR=(.8, -.7, -.3), elL=(-.170, .380, 1.080), silahL=(.10, .35, .93)), dict(elR=(.120, .300, 1.230), elL=(-.160, .400, 1.120))
    else: K1, K2 = dict(elR=(.300, .150, 1.180), dirsekR=(.7, -.8, -.5), silahR=(.20, -.42, .88)), dict(elR=(.290, .165, 1.205), silahR=(.18, -.50, .84))
    A = [(0, D1), (.16, dict(kalca=(.030, 0, -.022), pelvis=(0, -3, -6), spine=(-1, 2, 0), spine2=(-1, 2, 2), neck=(0, 0, 9), head=(1, 0, 16), **K1)), (.30, dict(neck=(0, 0, 14), head=(0, 0, 27), **K2)), (.44, dict(neck=(0, 0, 12), head=(-3, 0, 25))),
         (.60, dict(neck=(0, 0, -8), head=(1, 0, -20), spine2=(-1, 2, -4))), (.72, dict(neck=(0, 0, -7), head=(-2, 0, -18), **K1)), (.90, dict(kalca=(.004, 0, -.018), pelvis=(0, 0, -8), spine=(-1, 0, -1), spine2=(-1, 0, -1), neck=(0, 0, 4), head=(0, 0, 5), **silah)), (1, D1)]
    return _tek(A, sira={})


YANA = [(0, {**H, **D}),                                                 # yandan vurulur: burulup sağ yanına devrilir
    (.10, dict(kalca=(.030, -.010, -.060), pelvis=(2, 8, -24), spine=(2, 9, -8), spine2=(2, 11, -10), neck=(-2, 10, 10), head=(-4, 14, 12), elR=(.430, .230, 1.330), dirsekR=(.8, -.6, -.3), silahR=(.45, .60, .55), elL=(-.310, .260, 1.330), dirsekL=(-1, -.2, -.4), kalkan=(-.8, .6, .1, .1, .1, 1))),
    (.30, dict(kalca=(.150, -.010, -.200), pelvis=(-4, 27, -34), spine=(-3, 10, -8), spine2=(-3, 10, -8), neck=(0, 6, 8), head=(-2, 10, 10), elR=(.660, .210, .960), dirsekR=(.7, -.6, .2), silahR=(.75, .60, .05), elL=(-.140, .330, 1.380), kalkan=(-.6, .6, .5, .1, .2, 1), ayakR=(.180, -.200, .085), tabanR=(6, -44), ayakL=(-.150, .240, .110), tabanL=(16, 0))),
    (.50, dict(kalca=(.330, .010, -.560), pelvis=(-6, 58, -40), spine=(-2, 8, -6), spine2=(-2, 8, -6), elR=(.980, .260, .360), dirsekR=(.4, -.5, .6), silahR=(.86, .50, -.05), elL=(.240, .420, 1.040), kalkan=(.0, .5, .8, .3, .2, .9), ayakR=(.200, -.180, .090), tabanR=(20, -40), ayakL=(-.130, .200, .150), tabanL=(34, -10))),
    (.66, dict(kalca=(.430, .020, -.790), pelvis=(-6, 86, -44), spine=(-6, 3, -4), spine2=(-6, 2, -4), neck=(-4, 6, 6), head=(-8, 10, 8), elR=(1.130, .360, .090), dirsekR=(.2, -.6, .5), silahR=(.80, .60, .0), elL=(.640, .560, .420), dirsekL=(.2, .4, .8), kalkan=(.35, .5, .75, .6, .3, .5), ayakR=(.030, -.330, .090), tabanR=(40, -60), ayakL=(-.120, .060, .170), tabanL=(48, -30), dizR=(.5, 1, .1), dizL=(.4, 1, .2))),
    (.76, dict(kalca=(.430, .020, -.775), pelvis=(-6, 83, -44))),
    (.88, dict(kalca=(.430, .020, -.800), pelvis=(-10, 88, -44), elL=(.700, .640, .160), kalkan=(.25, .2, .95, .8, .3, .1), ayakR=(.000, -.380, .080), ayakL=(-.100, .020, .130))), (1, {})]
YUZUSTU = [(0, {**H, **D}),                                              # arkadan vurulur: göğsü öne fırlar, iki adımlık sendeleyişle yüzüstü serilir
    (.10, dict(kalca=(0, .080, -.060), pelvis=(6, 0, -12), spine=(9, 0, -4), spine2=(12, 0, -2), neck=(9, 0, 4), head=(14, 0, 5), elR=(.440, -.060, 1.360), dirsekR=(.8, -.7, -.2), silahR=(.55, .10, .80), elL=(-.420, .010, 1.240), dirsekL=(-1, -.7, -.2), kalkan=(-1, .1, .1, .1, .1, 1), cape=(-26, 0, 0))),
    (.28, dict(kalca=(.010, .330, -.200), pelvis=(-22, 2, -6), spine=(-2, 0, 0), spine2=(0, 0, 2), neck=(6, 0, 2), head=(10, 0, 2), elR=(.430, .520, 1.120), dirsekR=(.8, -.5, -.3), silahR=(.60, .75, .10), elL=(-.400, .560, 1.080), kalkan=(-.8, .6, .1, .2, .2, 1), ayakR=(.170, .230, .110), tabanR=(-10, -16), ayakL=(-.115, .210, .085), tabanL=(-16, 2), toeL=12)),
    (.46, dict(kalca=(.010, .520, -.520), pelvis=(-52, 3, -2), spine=(-6, 0, 2), spine2=(-4, 0, 2), neck=(12, 0, 0), head=(18, 0, -4), elR=(.420, 1.010, .560), dirsekR=(1, -.2, .2), silahR=(.62, .78, .05), elL=(-.400, 1.020, .520), dirsekL=(-1, -.2, .2), kalkan=(-.6, .4, .6, .3, .7, .5), ayakR=(.165, .230, .130), tabanR=(-40, -14), toeR=34, ayakL=(-.115, .160, .150), tabanL=(-52, 4), toeL=40)),
    (.62, dict(kalca=(0, .660, -.790), pelvis=(-86, 3, 4), spine=(3, 0, 2), spine2=(4, 0, 2), neck=(10, 0, -8), head=(12, 0, -20), elR=(.520, 1.220, .090), dirsekR=(1, 0, .2), silahR=(.70, .71, 0), elL=(-.460, 1.120, .090), dirsekL=(-1, -.1, .2), kalkan=(-.1, .0, 1, .5, .85, .05), ayakR=(.170, -.080, .120), tabanR=(-76, -20), toeR=26, ayakL=(-.120, -.180, .130), tabanL=(-80, 12), toeL=24)),
    (.72, dict(kalca=(0, .660, -.770), pelvis=(-83, 3, 4))), (.84, dict(kalca=(0, .660, -.795), pelvis=(-87, 3, 4), head=(8, 0, -30), neck=(6, 0, -14))), (1, {})]

for _t in ('soldier', 'archer', 'paladin'):
    _ok_ = _t == 'archer'; _d = DUR_YAY if _ok_ else DUR_KILIC; _y = _yaysiz if _ok_ else lambda f: f
    KLIP[_t].update(idle2=dict(f=_y(bekle2(_d, 'okcu' if _ok_ else 'kilic')), n=40, dur=4.2, loop=False), stun=dict(f=_y(sersem(_SY if _ok_ else _SK)), n=24, dur=1.5, loop=True), roar=dict(f=_y(nara(_d, not _ok_)), n=30, dur=1.35, loop=False),
        death3=dict(f=_y(_tek(YANA)), n=30, dur=1.10, loop=False), death4=dict(f=_y(_tek(YUZUSTU)), n=30, dur=1.10, loop=False))
    if not _ok_: KLIP[_t].update(attack2=dict(f=_tek(SAVUR_YERINDE if _t == 'paladin' else YAR), n=30, dur=.7143, loop=True, hit=.5), attack3=dict(f=_tek(SAPLA), n=30, dur=.7143, loop=True, hit=.5), guard=dict(f=gard, n=24, dur=2.1, loop=True), charge=dict(f=adim('run', ust_hucum), n=24, dur=.62, loop=True))
