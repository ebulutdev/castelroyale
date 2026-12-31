# Kule İttifakı — oyundaki piyadenin klipleri (kılıçlı, okçu, paladin). Pozlar asker.py'deki coz() sözlüğüdür; gerçek metre, ön +Y.
#
#   KLIP[tur][ad] = dict(f=işlev(u 0..1) → poz, n=kare, dur=sn, loop, hit)
#
# Yürüyüş ve koşuda basan ayağın topuk–tarak ekseni yerde kalır: gövde bir çevrimde BOY metre ilerlerken ayak aynı hızla geriye gider.
import math
import numpy as np
import asker as K
from asker import EK
from hareket import Klip, H, COK, _pchip

BOY = {'walk': 1.55, 'trot': 2.33, 'run': 3.10}      # bir çevrimde (iki adım) alınan yol, gerçek metre
SURE = {'walk': .95, 'trot': .74, 'run': .62}       # çevrim süresi, sn
AN = np.array([-.115, .055])                        # tarak ekleminden bileğe: (geri, yukarı)
TR = np.array([.115, .030])                         # bilekten tarağa: ileri; tarağın yerden yüksekliği
TOPUK = np.array([-.062, -.085])                    # bilekten topuğun yere değen yerine
HIZLI = dict(pelvis=-.03, kalca=-.03, spine=-.015, spine2=-.005, silahR=.012, elL=.015, kalkan=.02, head=.015)
s_, c_ = lambda a: math.sin(a * 2 * math.pi), lambda a: math.cos(a * 2 * math.pi)
_yum = lambda a, b, t: (lambda q: q * q * q * (q * (6 * q - 15) + 10))(min(1, max(0, (t - a) / (b - a))))          # ivmesi de sıfırdan başlayan geçiş
_her = lambda a, va, b, vb, q: a * (2 * q ** 3 - 3 * q * q + 1) + va * (q ** 3 - 2 * q * q + q) + b * (3 * q * q - 2 * q ** 3) + vb * (q ** 3 - q * q)          # uç hızları verilen eğri


# --- gövdeyi izleyen eller, sabit baş
def _govde(p):
    g = lambda k: np.asarray(p.get(k, (0, 0, 0)), float); E = EK
    return K._m4(K.don(*g('pelvis')), E['pelvis'][1] + g('kalca')) @ K._m4(K.don(*g('spine')), E['spine'][1] - E['pelvis'][1]) @ K._m4(K.don(*g('spine2')), E['spine2'][1] - E['spine'][1])


def _aci3(R): return [math.degrees(a) for a in (math.atan2(R[2, 1], R[2, 2]), -math.asin(max(-1, min(1, R[2, 0]))), math.atan2(R[1, 0], R[0, 0]))]          # don()'un tersi


def _bas(p, hedef):
    """Baş dünyada hedef açıda kalır: gövdenin salınımını boyun ve baş yarı yarıya geri alır"""
    Q = _govde(p)[:3, :3].T @ K.don(*hedef); e, a = K._aci(Q); N = K._eksen(e, a * .45); p['neck'], p['head'] = _aci3(N), _aci3(N.T @ Q); return p


def _bak(a, b, k):          # iki pozun baş açısı (dünyada) arası
    A, B = (np.array(_aci3(_govde(p)[:3, :3] @ K.don(*p['neck']) @ K.don(*p['head']))) for p in (a, b)); return A * (1 - k) + B * k


def _izle(p, T0, el, silah, kalkan, pay=.8):
    """Eller ve silahlar gövdenin biraz önceki hâline bağlıdır (el, silah, kalkan: o anki gövde matrisleri): ağır olan geç kalır"""
    def yer(h, T): h = np.asarray(h, float); return h + pay * ((T @ T0i @ np.r_[h, 1])[:3] - h)
    def yon(d, T, pay=pay): d = np.asarray(d, float); return d + pay * (T[:3, :3] @ T0i[:3, :3] @ d - d)
    T0i = np.linalg.inv(T0); y = {'elR': yer(p['elR'], el), 'elL': yer(p['elL'], kalkan if 'kalkan' in p else el)}
    for k, T in (('silahR', silah), ('silahL', silah)):
        if k in p: y[k] = yon(p[k], T)
    if 'kalkan' in p: q = p['kalkan']; y['kalkan'] = np.r_[yon(q[:3], kalkan, pay * .7), yon(q[3:], kalkan, pay * .7)]
    return {**p, **y}


# --- ayak
def _taban(y, a, z=0.0):
    """Tabanı yerde a derece eğik ayağın bileği (y, z). y: düz basarken bileğin yeri; a > 0 topukta, a < 0 tarakta döner"""
    r = math.radians(a); c, s = math.cos(r), math.sin(r)
    if a > 0: q = -TOPUK; return y + TOPUK[0] + q[0] * c - q[1] * s, z + q[0] * s + q[1] * c
    return y + TR[0] + AN[0] * c - AN[1] * s, z + TR[1] + AN[0] * s + AN[1] * c


# basma payı, kayma, uçuşta tarağın en yüksek yeri ve anı, itişte ve basışta taban açısı, uçuşta en dik taban açısı
YURU = dict(walk=(.59, -.035, .090, .42, 48, 20, 56), trot=(.40, -.085, .23, .40, 58, 12, 76), run=(.31, -.105, .39, .38, 62, 8, 94))


def _ayak(p, L, d, kay, h, tepe, kalkis, basis, dik):
    """p: bacağın evresi (0 = topuk basar). Dönen: bilek (y, z), taban açısı, parmak açısı"""
    p %= 1
    if p < d:                                       # basıyor: yer gövdeye göre sabit hızla geriye; topuktan düze, düzden tarağa
        q = p / d; a = basis * (1 - q / .24) ** 2 if q < .24 else -kalkis * max(0, (q - .50) / .50) ** 2.1
        y, z = _taban(L * (d / 2 - p) + kay, a); return y, z, a, max(0, -a)
    q = (p - d) / (1 - d); v = -L * (1 - d); a = _egim(q, kalkis, basis, dik, d); y, z = _taban(_her(-L * d / 2 + kay, v, L * d / 2 + kay, v, q), a, _tepe(q, h, tepe)); return y, z, a, _parmak(a, z)


def _parmak(a, z): return max(0, -a - math.degrees(math.asin(min(1, max(0, z - TR[1] - (AN[0] * math.sin(math.radians(a)) + AN[1] * math.cos(math.radians(a)))) / .24))))          # ayak yerden kalkarken parmak ucu toprağa girmez, yükseldikçe açılır


def _tepe(q, h, tepe): u = q / tepe if q < tepe else 1 + (q - tepe) / (1 - tepe); return h * (math.sin(math.pi / 2 * u) ** 2 * .6 + .4 * math.sin(math.pi / 2 * u))          # yerden kalkar, erken yükselir, basarken yavaşlar


def _egim(q, kalkis, basis, dik, d):
    w = -2.1 * kalkis / .5 * (1 - d) / d          # itişteki dönme hızı sürer
    if q < .24: return _her(-kalkis, w * .24 * .6, -dik, 0, q / .24)
    if q < .84: return _her(-dik, 0, basis + 3, 0, (q - .24) / .60)
    return _her(basis + 3, 0, basis, -2, (q - .84) / .16)


# --- gövde: ağırlık basan bacağa geçer, havadaki kalça düşer, omuz geç ve ters döner
def _g_walk(u):
    w = c_(u - .02); y = s_(u - .02); b = c_(2 * (u - .055)); return dict(kalca=(.031 * y, .009 * s_(2 * (u - .02)), -.052 - .027 * b - .005 * c_(4 * (u - .07))), pelvis=(-4 - 1.5 * c_(2 * (u - .10)), -4.8 * s_(u + .02), 9 * w), spine=(-3 - 1.7 * c_(2 * (u - .13)), 3.4 * s_(u - .01), -9 * c_(u - .05)), spine2=(-3.5 - 2.0 * c_(2 * (u - .16)), 3.2 * s_(u - .03), -11 * c_(u - .07)))


def _g_trot(u):
    w = c_(u - .03); y = s_(u + .05); b = c_(2 * (u - .175)); return dict(kalca=(.022 * y, .011 * s_(2 * (u - .05)), -.080 - .034 * b - .005 * c_(4 * (u - .17))), pelvis=(-8 - 2.2 * c_(2 * (u - .16)), -4.6 * s_(u + .08), 11 * w), spine=(-5 - 1.8 * c_(2 * (u - .20)), 3.4 * s_(u + .05), -11 * c_(u - .06)), spine2=(-5 - 2.2 * c_(2 * (u - .23)), 3.0 * s_(u + .03), -13 * c_(u - .08)))


def _g_run(u):
    w = c_(u - .03); y = s_(u + .08); b = c_(2 * (u - .145)); return dict(kalca=(.018 * y, .013 * s_(2 * (u - .03)), -.082 - .039 * b - .006 * c_(4 * (u - .14))), pelvis=(-13 - 2.4 * c_(2 * (u - .14)), -5.0 * s_(u + .10), 14 * w), spine=(-8 - 2.0 * c_(2 * (u - .18)), 3.8 * s_(u + .07), -13 * c_(u - .06)), spine2=(-7 - 2.4 * c_(2 * (u - .21)), 3.4 * s_(u + .05), -16 * c_(u - .08)))


GOV = dict(walk=_g_walk, trot=_g_trot, run=_g_run)
GEC = dict(walk=(.035, .075, .060), trot=(.045, .090, .070), run=(.050, .100, .075))          # elin, silahın, kalkanın gecikmesi (çevrim payı)
DIZ = dict(walk=(.092, 6), trot=(.082, 5), run=(.072, 4))          # ayak aralığının yarısı, parmak ucunun dışa dönüklüğü


def adim(tur, silah, egil=0.0):
    """tur: walk | trot | run · silah: üst gövdeyi süren işlev(sallanma −1..1, evre, koşu mu) → poz parçası · egil: ek öne yatış (derece)"""
    L, A, G, (g1, g2, g3), (x, dis) = BOY[tur], YURU[tur], GOV[tur], GEC[tur], DIZ[tur]; kos = tur == 'run'
    def gov(u): p = G(u); p['pelvis'] = np.array(p['pelvis']) - (egil * .45, 0, 0); p['spine'] = np.array(p['spine']) - (egil * .3, 0, 0); p['spine2'] = np.array(p['spine2']) - (egil * .25, 0, 0); return p
    N = [gov(i / 24) for i in range(24)]; T0 = _govde({k: np.mean([n[k] for n in N], 0) for k in N[0]})
    def ust(q, u):
        if tur != 'trot': return silah(q, u, kos)
        a, b = silah(q, u, False), silah(q, u, True); return {k: np.asarray(a[k], float) * .5 + np.asarray(b[k], float) * .5 for k in a}
    def f(u):
        yR, zR, aR, tR = _ayak(u, L, *A); yL, zL, aL, tL = _ayak(u + .5, L, *A); p = gov(u); c = 1 if kos else .6 if tur == 'trot' else 0
        p.update(ayakR=(x, yR, zR), ayakL=(-x, yL, zL), tabanR=(aR, -dis), tabanL=(aL, dis), toeR=tR, toeL=tL, dizR=(.10, 1, 0), dizL=(-.10, 1, 0),
                 cape=(-6 - 8 * c + (3 + 3 * c) * c_(2 * (u - .22)) + 1.5 * c * s_(3 * u), 3 * s_(u - .12), 0)); p.update(ust(-c_(u - g1), u))          # kol, karşı bacakla birlikte ama biraz geç
        y = -.24 * c_(u - g2) if kos else -.13 * c_(u - g2)
        if 'silahR' in p: p['silahR'] = np.asarray(p['silahR'], float) + (0, -.35 * y, y * .45 + .05 * c_(2 * (u - .18 - g1)))
        p = _izle(p, T0, _govde(gov(u - g1)), _govde(gov(u - g2)), _govde(gov(u - g3))); return _bas(p, (-3 - 1.2 * c_(2 * (u - .15)), .8 * s_(u), 1.5 * c_(u - .05)))
    return f


# --- üst gövde: q > 0 iken sağ el önde (sol bacakla birlikte). El sarkaç gibi yay çizer: uçlarda yükselir
def ust_kilic(q, u, kos):
    if kos: return dict(elR=(.330 - .030 * q, .125 + .140 * q, 1.045 + .062 * q + .020 * q * q), dirsekR=(.6, -.9, -.35), silahR=(.10, .60 + .06 * q, .78), elL=(-.180, .300 - .050 * q, 1.140 - .025 * q), dirsekL=(-1, -.35, -.45), kalkan=(-.62, 1, .05, .06, -.05, 1))
    return dict(elR=(.325 - .020 * q, .080 + .155 * q, .890 + .025 * q + .040 * q * q), dirsekR=(.6, -.8, 0), silahR=(.16, .90, -.26), elL=(-.215, .255 - .040 * q, 1.055 - .010 * q), dirsekL=(-1, -.45, -.35), kalkan=(-.72, 1, .05, .06, -.05, 1))


def ust_yay(q, u, kos):
    if kos: return dict(elR=(.255 - .040 * q, .160 + .190 * q, 1.020 + .055 * q + .015 * q * q), dirsekR=(.6, -.9, -.3), elL=(-.325, .130 - .120 * q, .960 - .020 * q), dirsekL=(-.7, -.8, 0), silahL=(-.12, .80, .42), kiris=0, ok=0)
    return dict(elR=(.280 - .025 * q, .070 + .195 * q, .880 + .030 * q + .050 * q * q), dirsekR=(.5, -.8, 0), elL=(-.310, .090 - .095 * q, .885 - .010 * q + .015 * q * q), dirsekL=(-.6, -.8, 0), silahL=(-.10, .86, .36), kiris=0, ok=0)


# --- bekleme
B0 = dict(kalca=(0, 0, -.018), pelvis=(0, 0, -8), spine=(-1, 0, -1), spine2=(-1, 0, -1), neck=(0, 0, 4), head=(0, 0, 5), ayakR=(.140, -.070, .085), tabanR=(0, -22), ayakL=(-.125, .090, .085), tabanL=(0, 8), cape=(-4, 0, 0))
def _kopruk(p, t):          # coz()'un kol yerine göre köprücüğe verdiği açı
    s = 1 if t == 'R' else -1; q = np.linalg.inv(_govde(p)) @ np.r_[np.asarray(p['el' + t], float), 1]; q = q[:3] - (K.OMUZ - EK['spine2'][1]) * [s, 1, 1]; uz = np.linalg.norm(q); return np.array([0, -s * K.KOPRU * min(1, max(0, (q[2] / uz + .35) / 1.35)), s * 13 * min(1, max(-.4, q[1] / uz)) * min(1, uz / .5)])


def bekle(silah):
    """Bekleyiş: nefes göğsü açar, omuzları kaldırır; ağırlık sağ bacağa geçip geri döner, kalkan ve silah geç gelir. u = 0 tam B0'dır; ayaklar kıpırdamaz"""
    def gov(u):
        n = .5 - .5 * c_(u + .05 * s_(u)); a = .5 - .5 * c_(u - .06) - .034; b = s_(u); return dict(kalca=(.044 * a, -.010 * b, -.018 - .016 * a + .005 * n), pelvis=(-1.0 * n, -4.2 * a, -8 + 3.4 * b), spine=(-1 + .5 * n, 2.8 * a, -1 - 1.0 * b), spine2=(-1 + 3.6 * n, 2.0 * a, -1 - 2.0 * s_(u - .06))), n
    kop = {t: _kopruk({**B0, **silah}, t) for t in 'RL'}; T0 = _govde(B0)
    def f(u):
        g, n = gov(u); n2 = gov(u - .05)[1]; p = {**B0, **silah, **g}; p.update(clR=kop['R'] + (0, -4.0 * n, -1.2 * n), clL=kop['L'] + (0, 4.0 * n, 1.2 * n), cape=(-4 + 1.8 * s_(u - .12), 1.2 * s_(u - .16), 0))
        p = _izle(p, T0, _govde(gov(u - .03)[0]), _govde(gov(u - .10)[0]), _govde(gov(u - .07)[0]), 1)
        for k in ('elR', 'elL'): p[k] = p[k] + np.array((0, .002, .008)) * n2
        return _bas(p, (-2 + 1.2 * s_(u), 0, -1 + 8 * s_(u) + 3.5 * s_(2 * u)))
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


# --- kalkış ve duruş: basan ayak YERDE durur, gövde yol(t) boyunca ilerler (gerçek metre). Uçları idle ve run'ın u = 0 pozudur
def _kar(a, b, k):
    """İki poz arası; köprücük birinde yoksa coz()'un vereceği açı kullanılır"""
    a, b = dict(a), dict(b)
    for t, i in (('R', 1), ('L', -1)):
        for p in (a, b): p.setdefault('diz' + t, K.don(0, 0, float(np.asarray(p['taban' + t])[1])) @ np.array([i * .12, 1, 0]))
        for p, q in ((a, b), (b, a)):
            if 'cl' + t in q and 'cl' + t not in p: p['cl' + t] = _kopruk(p, t)
    return {n: v if n not in b else b[n] if n not in a else np.asarray(a[n], float) * (1 - k) + np.asarray(b[n], float) * k for n, v in {**b, **a}.items()}


def _ek(p, d):          # poza eklenen küçük farklar
    p = dict(p)
    for k, v in d.items():
        if k in p: p[k] = np.asarray(p[k], float) + v
    return p


KALK = dict(n=24, dur=.45); DURMA = dict(n=28, dur=.54)
_d, _k = YURU['run'][:2]; _V = BOY['run'] / SURE['run']; _TO = KALK['dur'] - (.5 - _d) * SURE['run']; _XO = .090 + BOY['run'] * _d / 2 - _k; _US = _V * _TO / _XO          # sol ayak _TO anında yerden kalkar; gövde o ana dek _XO ilerler ve koşu hızına varır
def kalk_yol(t): return _XO * (max(0, t) / _TO) ** _US if t < _TO else _XO + _V * (t - _TO)
KALK['yol'] = kalk_yol(KALK['dur'])


def kalkis(ust, durus):
    """idle → run: ağırlık öne düşer, sol ayak yere yüklenip iter, sağ diz öne fırlar"""
    T, S = KALK['dur'], SURE['run']; kos, dur = adim('run', ust), bekle(durus)(0); A = YURU['run']; L = BOY['run']; t0 = .045; x0 = -.070 - kalk_yol(t0); v0 = -(kalk_yol(t0 + 1e-4) - kalk_yol(t0 - 1e-4)) / 2e-4; yS = L * A[0] / 2 + A[1]
    fark = Klip([(0, dict(kalca=(0, 0, 0), pelvis=(0, 0, 0), spine=(0, 0, 0), spine2=(0, 0, 0), elR=(0, 0, 0), elL=(0, 0, 0), silahR=(0, 0, 0))),
        (.24, dict(kalca=(-.030, .055, -.085), pelvis=(-13, 4, 4), spine=(-7, -2, 5), spine2=(-5, -1, 6), elR=(.03, .01, -.03), elL=(-.01, .09, -.05), silahR=(.05, 0, .02))),
        (.52, dict(kalca=(-.020, .110, -.070), pelvis=(-16, 3, 3), spine=(-8, -1, 2), spine2=(-6, 0, 2), elR=(.05, -.03, -.13), elL=(-.01, .15, -.06), silahR=(.06, .10, -.05))),
        (.80, dict(kalca=(-.004, .040, -.012), pelvis=(-5, 0, 0), spine=(-3, 0, 0), spine2=(-2, 0, 0))), (1, dict(kalca=(0, 0, 0), pelvis=(0, 0, 0), spine=(0, 0, 0), spine2=(0, 0, 0), elR=(0, 0, 0), elL=(0, 0, 0), silahR=(0, 0, 0)))], sira={})
    def f(u):
        t = u * T; e = (t - T) / S; R = kos(e % 1); k = _yum(.10, .80, u); p = _ek(_kar(dur, R, k), fark(u))
        if t < _TO: q = t / _TO; a = -A[4] * max(0, (q - .30) / .70) ** 2.1; y, z = _taban(.090 - kalk_yol(t), a); p.update(ayakL=(-.125, y, z), tabanL=(a, 8), toeL=-a)
        else: q = _yum(0, 1, (t - _TO) / (T - _TO)); p.update(ayakL=(-.125 + (.125 - DIZ['run'][0]) * q, *R['ayakL'][1:]), tabanL=(R['tabanL'][0], 8 + (DIZ['run'][1] - 8) * q), toeL=R['toeL'])
        if t < t0: a = -24 * (t / t0) ** 2; y, z = _taban(-.070 - kalk_yol(t), a); p.update(ayakR=(.140, y, z), tabanR=(a, -22), toeR=-a)
        else:
            q = (t - t0) / (T - t0); h = T - t0; a = _her(-24, -24 * 2 * h / t0 * .5, -58, 0, q / .3) if q < .3 else _her(-58, 0, A[5] + 3, 0, (q - .3) / .55) if q < .85 else _her(A[5] + 3, 0, A[5], -2, (q - .85) / .15)
            y, z = _taban(_her(x0, v0 * h, yS, -_V * h, q), a, _tepe(q, .24, .45)); w = _yum(.30, .90, u); RR = R['ayakR']
            p.update(ayakR=(.140 + (DIZ['run'][0] - .140) * _yum(0, .8, q), y + (RR[1] - y) * w, z + (RR[2] - z) * w), tabanR=(a + (R['tabanR'][0] - a) * w, -22 + (22 - DIZ['run'][1]) * _yum(0, .8, q)), toeR=_parmak(a, z))
        return _bas(p, _bak(dur, R, k) + np.array((-3 * math.sin(math.pi * u), 0, 0)))
    return f


_XD, _TD = .80, .32          # durma yolu (m) ve süresi (sn): koşu hızından düzgün yavaşlama
def dur_yol(t): return _XD * (1 - (1 - min(t, _TD) / _TD) ** (_V * _TD / _XD))
DURMA['yol'] = _XD


def durus_(ust, durus):
    """run → idle: sağ topuk toprağa saplanır, sol ayak öne basıp frenler, gövde geride kalıp ileri yaylanır, sağ ayak toplanır"""
    T, S = DURMA['dur'], SURE['run']; kos, dur = adim('run', ust), bekle(durus)(0); A = YURU['run']; L = BOY['run']; yR = L * A[0] / 2 + A[1]; RL = _ayak(.5, L, *A); tL, tR, tI = .17, .23, .42; X = _XD; h = 1e-3; r1, r0 = _ayak(.5 + h / S, L, *A), _ayak(.5 - h / S, L, *A); hiz = [(a - b) / 2 / h for a, b in zip(r1, r0)]
    fark = Klip([(0, dict(kalca=(0, 0, 0), pelvis=(0, 0, 0), spine=(0, 0, 0), spine2=(0, 0, 0), elR=(0, 0, 0), elL=(0, 0, 0), silahR=(0, 0, 0), cape=(0, 0, 0))),
        (.26, dict(kalca=(.004, -.050, -.075), pelvis=(13, 0, -4), spine=(6, 0, -2), spine2=(4, 0, -2), elR=(.04, .06, .03), elL=(-.03, .05, .05), silahR=(.05, .10, .05), cape=(14, 0, 0))),
        (.42, dict(kalca=(-.030, .010, -.105), pelvis=(5, 2, 0), spine=(-1, -1, 0), spine2=(-3, -1, 0), elR=(.04, .10, .0), elL=(-.04, .03, -.01), silahR=(.05, .10, -.10), cape=(20, 0, 0))),
        (.62, dict(kalca=(-.018, .030, -.060), pelvis=(-5, 1.5, 0), spine=(-4, -1, 0), spine2=(-4, 0, 0), elR=(.02, .02, -.02), elL=(-.01, 0, -.03), silahR=(0, 0, -.12), cape=(8, 0, 0))),
        (.82, dict(kalca=(.004, -.004, -.004), pelvis=(1.2, 0, 0), spine=(.8, 0, 0), spine2=(1.2, 0, 0), elR=(0, -.008, .006), elL=(0, -.006, .008), silahR=(0, 0, .03), cape=(-3, 0, 0))), (1, dict(kalca=(0, 0, 0), pelvis=(0, 0, 0), spine=(0, 0, 0), spine2=(0, 0, 0), elR=(0, 0, 0), elL=(0, 0, 0), silahR=(0, 0, 0), cape=(0, 0, 0)))], sira=dict(elR=.02, elL=.02, silahR=.035, cape=.04))
    def f(u):
        t = u * T; x = dur_yol(t); R = kos(t / S % 1); k = _yum(.0, .55, u); F = fark(u); w0, e1 = _yum(0, .12, u), _yum(.85, 1, u); p = _ek(_kar(R, dur, k), {n: np.asarray(v) * (w0 * (1 - e1) if n in ('elR', 'elL', 'silahR', 'cape') else 1) for n, v in F.items()})
        if t < tR: a = A[5] * (1 - t / .055) ** 2 if t < .055 else -46 * max(0, (t - .10) / (tR - .10)) ** 2; y, z = _taban(yR - x, a); p.update(ayakR=(DIZ['run'][0], y, z), tabanR=(a, -DIZ['run'][1]), toeR=max(0, -a))
        else:
            q = min(1, (t - tR) / (tI - tR)); y0, y1 = yR, X - .070; a = _her(-46, -46 * 2 * (tI - tR) / (tR - .10) * .4, 0, 0, q); y, z = _taban(_her(y0, 0, y1, 0, q) - x, min(0, a), .070 * math.sin(math.pi * q) ** 1.5); m = _yum(0, 1, q); p.update(ayakR=(DIZ['run'][0] + (.140 - DIZ['run'][0]) * m, y, z), tabanR=(min(0, a), -DIZ['run'][1] - (22 - DIZ['run'][1]) * m), toeR=_parmak(min(0, a), z))
        if t < tL:
            q = t / tL; y1, z1 = _taban(X + .090 - dur_yol(tL), 20); vy = -(dur_yol(tL + h) - dur_yol(tL - h)) / 2 / h; m = _yum(0, 1, q)
            p.update(ayakL=(-DIZ['run'][0] - (.125 - DIZ['run'][0]) * m, _her(RL[0], hiz[0] * tL, y1, vy * tL, q), _her(RL[1], hiz[1] * tL, z1, -.35 * tL, q)), tabanL=(_her(RL[2], hiz[2] * tL, 20, 0, q), DIZ['run'][1] + (8 - DIZ['run'][1]) * m), toeL=RL[3] * (1 - m))
        else: a = 20 * (1 - (t - tL) / .075) ** 2 if t < tL + .075 else 0; y, z = _taban(X + .090 - x, a); p.update(ayakL=(-.125, y, z), tabanL=(a, 8), toeL=0)
        return _bas(p, _bak(R, dur, k) + np.array((3 * math.sin(math.pi * u), 0, 0)))
    return f


ORTAK = lambda ust, durus, vurus, **v: dict(idle=dict(f=bekle(durus), n=32, dur=2.6, loop=True), walk=dict(f=adim('walk', ust), n=32, dur=SURE['walk'], loop=True), trot=dict(f=adim('trot', ust), n=32, dur=SURE['trot'], loop=True), run=dict(f=adim('run', ust), n=32, dur=SURE['run'], loop=True),
    start=dict(f=kalkis(ust, durus), **KALK, loop=False), stop=dict(f=durus_(ust, durus), **DURMA, loop=False), attack=dict(f=vurus, n=30, loop=True, **v))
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
    if not _ok_: KLIP[_t].update(attack2=dict(f=_tek(SAVUR_YERINDE if _t == 'paladin' else YAR), n=30, dur=.7143, loop=True, hit=.5), attack3=dict(f=_tek(SAPLA), n=30, dur=.7143, loop=True, hit=.5), guard=dict(f=gard, n=24, dur=2.1, loop=True), charge=dict(f=adim('run', ust_hucum, 5), n=32, dur=SURE['run'], loop=True))

import klip_savas  # savaş klipleri ayrı dosyada (vuruş, karşılama, yaralanma, ölüm)
klip_savas.ekle(KLIP)
