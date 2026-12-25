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
