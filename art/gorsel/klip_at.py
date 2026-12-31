# Kule İttifakı — binekli birliklerin klipleri: adeta, tırıs, dörtnal, kalkış, fren, bekleme, vuruş, koşarken savuruş, yara, düşüş, şahlanma (skill).
#   KLIP[tur][ad] = dict(f=işlev(u 0..1) → (at pozu, binici pozu, kök ya da None), n, dur, loop, hit)       BOY[ad]: bir çevrimde alınan yol (gerçek m)
# Basan toynak yerdedir: gövde BOY ilerlerken toynak aynı hızla geriye gider; kalkışta uç yerde kalır, topuk kalkar.
# Klip işlevi yalnız kasın yaptığını söyler; kuyruk, pelerin, örtü ve dizgin eli `canli` içinde ivmeden, yaylı olarak çıkar (gecikme oradandır).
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


YUR = {'walk': dict(d=(.62, .62), faz=dict(HL=0, FL=.25, HR=.5, FR=.75), h=(.105, .085), kal=(48, 44), kat=(44, 28), kat_b=(40, 26), kay=(.00, .04), iz=.80),          # iz: ayak izi gövdenin ortasına yaklaşır
       'trot': dict(d=(.30, .30), faz=dict(HL=0, FR=.0, HR=.5, FL=.5), h=(.215, .165), kal=(56, 50), kat=(56, 38), kat_b=(60, 38), kay=(.02, .06), iz=.70),
       'run': dict(d=(.170, .180), faz=dict(HL=0, HR=.14, FL=.34, FR=.48), h=(.300, .215), kal=(60, 54), kat=(56, 42), kat_b=(68, 44), kay=(.03, .08), iz=.62)}
XT = {'F': H.EKLEM['fhR'][1][0], 'H': H.EKLEM['htR'][1][0]}


def yurur(tur):
    Y = YUR[tur]; L = BOY[tur]
    def f(u):
        p = {}
        for b, fz in Y['faz'].items(): i = 0 if b[0] == 'F' else 1; p[b] = _toynak(u - fz, L, Y['d'][i], (YF if i == 0 else YH)[0], Y['kay'][i], Y['h'][i], Y['kal'][i], Y['kat'][i], Y['kat_b'][i]); p['x' + b] = XT[b[0]] * Y['iz'] * (1 if b[1] == 'R' else -1)
        if tur == 'walk':          # dört zaman: sağrı basan ayağın üstüne yatar, omuzlar tersine döner; baş her ön basışta öne aşağı uzanır
            n = c_(2 * (u - .11)); p.update(yer=(.020 * s_(u + .02), .012 * s_(2 * u + .12), -.044 - .013 * c_(2 * (u - .06))), egim=1.5 * s_(2 * u + .03), yat=2.4 * s_(u + .03), yon=1.6 * c_(u + .02), belA=(2.6 * s_(u + .02), -2.6 * c_(u + .02)), belO=(-1.8 * s_(u - .02), 2.8 * c_(u - .03)), b1=-10 + 6.5 * n, b2=-5 + 4.0 * c_(2 * (u - .17)), kafa=5 - 5.5 * c_(2 * (u - .19)), yanb=3.0 * s_(u - .08), arka=2.4 * c_(2 * u - .05), on=-1.2 * c_(2 * u - .05))
        elif tur == 'trot':        # iki zaman: çapraz çift basınca çöker, itişle havalanır; baş yerinde durur
            n = c_(2 * (u - .155)); z = -n - .16 * c_(4 * (u - .155)); p.update(yer=(.006 * s_(u), .010 * s_(2 * (u - .155)), -.066 + .036 * z), egim=1.4 + 1.0 * s_(2 * (u - .10)), yat=1.6 * s_(u + .10), yon=1.0 * c_(u + .1), belA=(1.8 * s_(u + .08), -2.0 * c_(u + .08)), belO=(-1.0 * s_(u + .08), 2.0 * c_(u + .05)), on=1.0 * n, arka=-2.2 * n, b1=-1 - 3.6 * c_(2 * (u - .20)), b2=-3 + 1.4 * c_(2 * (u - .24)), kafa=-6 + 2.6 * c_(2 * (u - .25)), yanb=1.2 * s_(u))
        else:                      # dörtnal: toplanınca sırt kamburlaşır, itişte açılır; boyun gövdeye karşı uzanır, baş onu geriden izler
            e = c_(u - .94); p.update(yer=(.010 * s_(u + .1), .030 * s_(u - .30), -.090 + .060 * c_(u - .86) + .010 * c_(2 * (u - .84))), egim=5.4 * c_(u - .16), yat=1.4 * s_(u - .10), yon=-1.2 * c_(u - .10), belA=(1.2 * s_(u), 1.6 * s_(u + .2)), belO=(0, -1.6 * s_(u + .1)), on=-4.2 * e, arka=13 * e + 1.5 * c_(2 * (u - .20)), b1=-12 + 9.5 * c_(u - .22) + 2.0 * c_(2 * (u - .45)), b2=-7 + 6.0 * c_(u - .29), kafa=11 - 8.0 * c_(u - .33), yanb=1.5 * s_(u + .1))
        return p
    return f


# ================================================================ çözücü ekleri: at.py'nin üstüne biner, anahtarlar verilmezse sonuç aynıdır
_coz0 = H.at_coz
_YAN = {'O': ('ato', 'b1', 'b2', 'kafa', 'oFR', 'oFL'), 'A': ('ata', 'k1', 'k2', 'k3', 'oBR', 'oBL')}


def at_coz(p):
    """bas: basan toynak dünyada çivilidir (gövde yatsa, dönse de), bacak omuzdan açılır; xFR…: toynağın yanal yeri · belO/belA: (burulma °, yana bükülme °) omuz ve sağrı
    kuyD: kuyruğun üç boğumu, dünya açısı (geriye kalkma °, yana °) · ortuD: örtünün dört ucu (öne °, dışa °)"""
    p = dict(p); yan = {}
    if p.get('bas') and not p.get('serbest'):
        g = lambda k: float(p.get(k, 0)); c = H.EKLEM['at'][1]; mer = c + np.asarray(p.get('yer', (0, 0, 0)), float); Ry = don(0, 0, g('yon')) @ don(0, g('yat'), 0); eg = math.radians(g('egim'))
        for t, sg in (('R', 1), ('L', -1)):
            for tur, ust, uc in (('F', 'ato', 'fh'), ('H', 'ata', 'ht')):
                k0 = H.ZINCIR[tur][0][0]; y, z, tb, bk = p.get(tur + t, (*_yz(uc), 0, 0)); xh, xj = H.EKLEM[uc + t][1][0], H.EKLEM[k0 + t][1][0]; T = np.array([p.get('x' + tur + t, xh), y, z]); q = Ry.T @ (T - mer); pu = H.EKLEM[ust][1][1:]
                zj = (H._R2(eg) @ (pu - c[1:]) + H._R2(eg + math.radians(g('on') if tur == 'F' else g('arka'))) @ (_yz(k0) - pu))[1]; vx, vz, dx = q[0] - xj, q[2] - zj, xh - xj; vz1 = -math.sqrt(max(1e-6, vx * vx + vz * vz - dx * dx)); aci = math.atan2(vx, -vz) - math.atan2(dx, -vz1)
                p[tur + t] = (q[1] + mer[1], zj + vz1 + mer[2], tb, bk); yan[tur + t] = (aci, xj, zj, uc, tb)
    W = _coz0(p)
    if yan:
        G = _m4(Ry, mer); Gi = np.linalg.inv(G)
        for (tur, t), (aci, xj, zj, uc, tb) in ((tuple(k), v) for k, v in yan.items()):
            c_a, s_a = math.cos(aci), math.sin(aci); e = np.array([xj, 0, zj]); D = G @ _m4(None, e) @ _m4(np.array([[c_a, 0, -s_a], [0, 1, 0], [s_a, 0, c_a]])) @ _m4(None, -e) @ Gi
            for k in (*H.ZINCIR[tur][0], uc): W[k + t] = D @ W[k + t]
            W[uc + t] = _m4(H._rx(math.radians(tb)), W[uc + t][:3, 3])
    for ad, kok in (('O', 'ato'), ('A', 'ata')):
        q = p.get('bel' + ad)
        if q is not None: k = W[kok]; D = k @ _m4(don(0, q[0], q[1])) @ np.linalg.inv(k); W.update({b: D @ W[b] for b in _YAN[ad]})
    q = p.get('kuyD')
    if q is not None:
        ust = 'ata'
        for i, k in enumerate(('k1', 'k2', 'k3')): te, fi = q[2 * i], q[2 * i + 1]; r = math.radians(te); W[k] = _m4(don(0, fi * math.cos(r), 0) @ don(0, 0, fi * math.sin(r)) @ don(-te, 0, 0), (W[ust] @ np.r_[H.EKLEM[k][1] - H.EKLEM[ust][1], 1])[:3]); ust = k
    q = p.get('ortuD')
    if q is not None:
        for i, (k, sg) in enumerate((('oFR', 1), ('oFL', -1), ('oBR', 1), ('oBL', -1))): W[k] = W[k] @ _m4(don(q[2 * i], -sg * q[2 * i + 1], 0))
    return W


H.at_coz = at_coz
_yz = H._yz


# ================================================================ binici
_kal = (-.92, .55, .05, .05, -.05, 1)
KALKAN = dict(kalkan=_kal)
KIL = dict(elR=(.400, .165, 1.090), dirsekR=(.7, -.75, -.4), silahR=(.10, .34, 1), **KALKAN)          # kılıç omuz hizasında dik
MIZ = dict(elR=(.400, .130, 1.060), dirsekR=(.7, -.8, -.3), silahR=(-.02, .12, 1), **KALKAN)          # mızrak dik, dibi üzenginin yanında


def _sakin(p, a, k=.92):
    """Üst gövde dünyada sakin kalır: atın eğimi, yatışı ve dönüşü bel boyunca geri alınır; kalça atla gider"""
    e, y, z = (k * float(a.get(q, 0)) for q in ('egim', 'yat', 'yon'))
    for ad, w in (('pelvis', .34), ('spine', .33), ('spine2', .33)): p[ad] = np.asarray(p[ad], float) + [-w * e, -w * y, -w * z]
    return p


def sallan(d, tur, silah, at=None):
    """Yürüyüşte binici: kalça atın salınımını yutar, omuzlar düz çizgide gider, eller ve silah geç kalır"""
    at = at or yurur(tur)
    def f(u):
        p = {k: np.array(v, float) for k, v in d.items()}
        if tur == 'walk':
            n = s_(2 * u + .06); p.update(kalca=(-.016 * s_(u + .02), .012 * n, .003 + .004 * n), pelvis=(-2 + 3.6 * n, -2.2 * s_(u + .02), 2.4 * c_(u)), spine=(-1 - 2.0 * n, 1.3 * s_(u - .03), -1.4 * c_(u - .02)), spine2=(-1 - 1.2 * n, .9 * s_(u - .06), -1.6 * c_(u - .05)), neck=(.4 * n, 0, .4 * c_(u)), head=(1 + .5 * s_(2 * u - .1), 0, 3 * s_(u - .1)))
            p['elR'] = p['elR'] + [.004 * s_(u - .1), .010 * s_(2 * u - .08), .010 * s_(2 * u - .14)]; p['silahR'] = np.asarray(p['silahR']) + [.014 * s_(u - .15), .030 * s_(2 * u - .2), 0]; _sakin(p, at(u))
        elif tur == 'trot':          # hafif süvari: bir çaprazda eyerden azıcık kalkar, ötekinde oturur
            n = -c_(2 * (u - .155)); r = .5 - .5 * c_(u - .17); p.update(kalca=(.004 * s_(u), .010 + .020 * r, .004 + .016 * r - .024 * n), pelvis=(-8 - 2.5 * r + 1.0 * n, -1.0 * s_(u + .1), 1.5 * c_(u)), spine=(-4 + 1.2 * r - .8 * n, 0, -.8 * c_(u)), spine2=(-3 + 1.2 * r - .4 * n, 0, -.7 * c_(u)), neck=(5, 0, 0), head=(8 + 1.4 * n, 0, 0))
            p['elR'] = p['elR'] + [0, .012 * c_(2 * (u - .22)), .022 * -c_(2 * (u - .24))]; p['silahR'] = np.asarray(p['silahR']) + [0, .050 * c_(2 * (u - .30)), 0]; _sakin(p, at(u))
        else:                        # dörtnal: üzengide yarı kalkık, dizler ve kalça yay olur, bel öne kapanık durur
            a = at(u); dz = a['yer'][2] + .090; p.update(kalca=(-.5 * a['yer'][0], .060 + .030 * c_(u - .34), .030 - .46 * dz), pelvis=(-20 - 3.0 * c_(u - .20), 0, 0), spine=(-7 + 1.5 * c_(u - .30), 0, 0), spine2=(-4 + 2.0 * c_(u - .36), 0, 0), neck=(9, 0, 0), head=(14 - 1.5 * c_(u - .30), 0, 0))
            p['elR'] = p['elR'] + [.004 * s_(u), .022 * c_(u - .95), .028 * c_(u - .98)]; p['silahR'] = np.asarray(p['silahR']) + [0, .070 * c_(u - .08), 0]; _sakin(p, a)
        return p
    return f


def git(tur, d, silah): a, b = yurur(tur), sallan(d, tur, silah); return lambda u: (a(u), b(u), None)


# ================================================================ ikincil hareket
def yay(hedef, dt, w, z, tur=1, x0=None):
    """İkinci dereceden izleyici: hedef (n × m) → aynı boyda çıktı. tur > 1: döngü, oturana dek döner"""
    X = np.asarray(hedef, float); x = np.array(X[0] if x0 is None else x0, float); v = 0 * x; C = np.empty_like(X); alt = 6; h = dt / alt; n = len(X)
    for t in range(tur):
        for i in range(n):
            C[i] = x; a, b = X[i], X[(i + 1) % n if tur > 1 else min(i + 1, n - 1)]
            for j in range(alt): v = v + h * (w * w * (a + (b - a) * (j + .5) / alt - x) - 2 * z * w * v); x = x + h * v
    return C


def _ivme(P, dt, dongu):
    """Konum → ivme (düzleştirilmiş)"""
    P = np.asarray(P, float); n = len(P); q = np.r_[P[-6:] if dongu else np.repeat(P[:1], 6, 0), P, P[:6] if dongu else np.repeat(P[-1:], 6, 0)]
    a = np.zeros_like(q); a[2:-2] = (q[4:] - 2 * q[2:-2] + q[:-4]) / (4 * dt * dt); ko = np.array([1, 3, 4, 3, 1]) / 12; a = np.stack([np.convolve(a[:, i], ko, 'same') for i in range(q.shape[1])], 1); return np.clip(a[6:6 + n], -26, 26)


V0 = {k: BOY[k] / t for k, t in (('walk', 1.05), ('trot', .66), ('run', .55))}          # gerçek m/sn
_gem0 = BN.GEM - H.EKLEM['kafa'][1]; _atR = np.r_[-H.EKLEM['at'][1]]
_KB = [float(np.linalg.norm(H.EKLEM['k2'][1] - H.EKLEM['k1'][1])), float(np.linalg.norm(H.EKLEM['k3'][1] - H.EKLEM['k2'][1])), .50]; _KUY = _KB[1] + _KB[2]          # kuyruk boğumlarının boyu
_uc4 = lambda W, k, q: (W[k] @ np.r_[q, 1])[:3]
_der = lambda y, x: np.degrees(np.arctan2(y, x))
_ANAHTAR = ('kuyD', 'ortuD', 'cape', 'pel2', 'elL')


class canli:
    """Klibi canlandırır: basan toynak çivili, kuyruk, pelerin ve örtü ivme ile rüzgârdan yaylı çıkar, dizgin eli atın ağzını izler.
    hiz: atın hızı (m/sn, sayı ya da u işlevi) · bas/son: klibin ilk ve son karesi hangi klibin ilk karesidir (kasıyla, kumaşıyla tam oturur) · savur: kuyruğun kasıtlı savruluşu (u → °)"""
    N = 72
    def __init__(s, f, dur, loop, hiz=0.0, bas=None, son=None, savur=None, ucp=(.16, .22), diz=1.0): s.diz = diz; s.f, s.dur, s.loop, s.hiz, s.b, s.s, s.savur, s.ucp, s.T, s.uc = f, dur, loop, hiz if callable(hiz) else (lambda u: hiz), bas, son, savur or (lambda u: 0.0), ucp, None, None

    def _ham(s, u):
        """Kasın pozu; uçlarda komşu klibin ilk karesine tam oturur"""
        a, b, kok = s.f(u); a = {**{k: np.asarray(v, float) for k, v in Iz.TABAN.items()}, **{x + y + z: (XT[y] * (1 if z == 'R' else -1)) for x in 'x' for y in 'FH' for z in 'RL'}, 'belO': np.zeros(2), 'belA': np.zeros(2), **a, 'bas': 1}; b = {**{k: np.asarray(v, float) for k, v in _B0.items()}, 'dirsekL': BN.OTURUS['dirsekL'], **b}; return a, b, kok

    def _uclar(s):
        if s.uc is None:
            s.uc = []
            for kom, u in ((s.b, 0.0), (s.s, 1.0)):
                if kom is None: s.uc.append(None); continue
                k0 = kom._ham(0.0); k1 = s._ham(u); s.uc.append(tuple({k: np.asarray(x[k], float) - np.asarray(y[k], float) for k in y if k in x and k not in ('bas', 'kalkan') and np.size(x[k]) == np.size(y[k])} for x, y in zip(k0[:2], k1[:2])))
        return s.uc

    def poz(s, u):
        a, b, kok = s._ham(u)
        for d, w in zip(s._uclar(), (1 - float(K.ss(0, s.ucp[0], u)), float(K.ss(1 - s.ucp[1], 1, u)))):
            if d is not None and w > 0:
                for p, q in zip((a, b), d): p.update({k: np.asarray(p[k], float) + w * v for k, v in q.items() if k in p})
        return a, b, kok

    def _kur(s):
        n = s.N; U = np.arange(n) / (n if s.loop else n - 1); dt = s.dur / (n if s.loop else n - 1); tur = max(4, int(math.ceil(2.4 / s.dur))) if s.loop else 1; Q = [s.poz(u) for u in U]; V = np.array([s.hiz(u) for u in U]); yol = np.cumsum(V) * dt * 0
        G = lambda a, k: float(np.asarray(a.get(k, 0))); W = [_coz0({k: v for k, v in a.items() if k not in ('bas',)}) for a, _, _ in Q]; ek = lambda P: _ivme(P, dt, s.loop) + np.c_[0 * V, np.gradient(V, dt) if not s.loop else 0 * V, 0 * V]
        T = [w['at'] @ _m4(None, -H.EKLEM['at'][1]) @ _m4(None, BN.OTUR) for w in W]
        # kuyruk: yerçekimi, ivme ve rüzgârın toplamına asılır; her boğum bir öncekini geriden izler
        A = ek([w['k1'][:3, 3] for w in W]); pt = np.array([G(a, 'egim') + G(a, 'arka') for a, _, _ in Q]); yy = np.array([G(a, 'yon') for a, _, _ in Q]); kas = np.array([G(a, 'kuy') for a, _, _ in Q]); kasY = np.array([G(a, 'kuyY') + s.savur(u) for (a, _, _), u in zip(Q, U)])
        as_ = np.clip(_der(np.maximum(A[:, 1] * .8, -4) + .26 * V * V, np.maximum(9.8 + .75 * A[:, 2], 4.0)), -14, 84); yan = _der(-1.1 * A[:, 0], 11.0); t0 = .78 * as_ + kas - .25 * pt; F = [None] * 6
        F[0], F[1] = yay(t0, dt, 17, .42, tur), yay(.6 * yan + .45 * kasY + .5 * yy, dt, 15, .40, tur); F[2], F[3] = yay(.62 * F[0] + .40 * as_ + .3 * kas, dt, 13, .34, tur), yay(.75 * F[1] + .5 * yan + .35 * kasY, dt, 11.5, .34, tur); F[4], F[5] = yay(.78 * F[2] + .24 * as_, dt, 11, .32, tur), yay(1.0 * F[3] + .3 * yan, dt, 9.5, .32, tur)
        zk = np.array([w['k1'][2, 3] for w in W]); c_d = lambda x: np.cos(np.radians(x)); F[2] = np.maximum(F[2], np.degrees(np.arccos(np.clip((zk - .13 * c_d(F[0]) - .10) / _KUY, -1, 1))) * .8); F[4] = np.maximum(F[4], np.degrees(np.arccos(np.clip((zk - _KB[0] * c_d(F[0]) - _KB[1] * c_d(F[2]) - .07) / _KB[2], -1, 1))))
        # pelerin: dinlenmede sağrıya doğru 38° açılır; hızla ve düşüşle havalanır, alt yarısı geriden dalgalanır
        g = [(T[i] @ np.r_[np.asarray(b['kalca'], float) + [0, 0, .945] + don(*(np.asarray(b['pelvis'], float) + .7 * np.asarray(b['spine'], float))) @ [0, 0, .42], 1])[:3] for i, (_, b, _) in enumerate(Q)]; A = ek(g); don3 = np.array([np.sum([np.asarray(b[k], float) for k in ('pelvis', 'spine', 'spine2')], 0) for _, b, _ in Q]); et = np.array([G(a, 'egim') for a, _, _ in Q]) + don3[:, 0]; ey = np.array([G(a, 'yat') for a, _, _ in Q]) + don3[:, 1]
        k0 = 38.0; ce = np.clip(_der(np.maximum(.78 * 9.8 + .9 * A[:, 1] + .20 * V * V, 1.0), np.maximum(9.8 + .85 * A[:, 2], 3.2)), k0 - 4, 82); m = np.clip(V / 10, 0, 1); dal = lambda k, f0: np.array([math.sin(2 * math.pi * (k * u - f0)) for u in U]) * m
        c1 = np.maximum(yay(ce + 2.2 * dal(3, 0), dt, 13, .42, tur), k0 - 5); c2 = yay(.55 * c1 + .45 * ce + 7 * dal(3, .22) + 5 * dal(1, .5) * (1 if s.loop else 0), dt, 12, .32, tur); cy = yay(_der(-.8 * A[:, 0], 12.0) - .5 * don3[:, 2], dt, 10, .35, tur)
        cape = np.stack([np.clip(-(c1 - k0) - et, -34, 30), -.7 * ey + .5 * cy, .35 * cy + 2.0 * dal(2, .1)], 1); pel2 = np.stack([np.clip(-(c2 - c1), -20, 16), .4 * cy + 2.5 * dal(2, .35), 0 * cy], 1)
        # örtü: bacağın savurduğu uç geriden gelir, gövde düşerken etek açılır
        O = []
        for k, y0 in (('oFR', 'ato'), ('oFL', 'ato'), ('oBR', 'ata'), ('oBL', 'ata')):
            R = np.array([_der((w[y0].T @ w[k])[2, 1], (w[y0].T @ w[k])[2, 2]) for w in W]); A = ek([w[k][:3, 3] for w in W]); sg = 1 if k[-1] == 'R' else -1; gec = yay(R, dt, 24, .5, tur); O += [np.clip(.62 * (gec - R) - .055 * V * V - .5 * A[:, 1], -16, 12), np.clip(yay(np.clip(-.95 * A[:, 2] + .035 * V * V - sg * .5 * A[:, 0], -3, 15), dt, 19, .30, tur), -2.5, 17)]
        # dizgin eli: gem nereye giderse el (kol boyu yettikçe) oraya
        q0 = _coz0({**Iz.TABAN}); gem = lambda w, t: (np.linalg.inv(t) @ np.r_[_uc4(w, 'kafa', _gem0), 1])[:3]; g0 = gem(q0, q0['at'] @ _m4(None, -H.EKLEM['at'][1]) @ _m4(None, BN.OTUR)); E0 = BN.OTURUS['elL'] + v3(.010, .085, .030); L0 = float(np.linalg.norm(g0 - E0)); D = []
        for (_, b, _), w, t in zip(Q, W, T): e = np.asarray(b.get('elL', BN.OTURUS['elL']), float) - BN.OTURUS['elL'] + E0; q = gem(w, t) - e; l = float(np.linalg.norm(q)); D.append(q / l * np.clip(l - L0, -.17, .24) * s.diz * np.array([.6, 1, .8]))
        D = yay(np.array(D), dt, 60, .8, tur)
        s.T = dict(kuyD=np.stack(F, 1), ortuD=np.stack(O, 1), cape=cape, pel2=pel2, elL=D); s.N_ = n
        # komşu klibe oturma: kumaş ve kuyruk da ilk ve son karede onunkidir
        if not s.loop or s.b is not None:
            for kom, w, i in ((s.b, 1 - K.ss(0, .45, U), 0), (s.s, K.ss(.45, 1, U * (1 if not s.loop else n / (n - 1))), -1)):
                if kom is not None:
                    for k in _ANAHTAR: s.T[k] = s.T[k] + w[:, None] * (kom._ikincil(0.0)[k] - s.T[k][i])

    def _ikincil(s, u):
        if s.T is None: s._kur()
        n = s.N_; f = (u % 1) * n if s.loop else np.clip(u, 0, 1) * (n - 1); i = min(int(f), n - 1); j = (i + 1) % n if s.loop else min(i + 1, n - 1); return {k: v[i] * (1 - f + i) + v[j] * (f - i) for k, v in s.T.items()}

    def __call__(s, u):
        a, b, kok = s.poz(u); q = s._ikincil(u); a.update(kuyD=q['kuyD'], ortuD=q['ortuD']); el = np.asarray(b.get('elL', BN.OTURUS['elL']), float); b.update(elL=el + q['elL'], cape=q['cape'] + np.asarray(b.get('capeEk', (0, 0, 0)), float), pel2=q['pel2']); b.pop('capeEk', None); return a, b, kok


def bekle(d):
    def f(u):
        n = s_(u); a = dict(yer=(.004 * s_(u + .2), 0, -.006 + .003 * n), egim=.25 * n, b1=-3 + 2.2 * s_(u + .1), b2=-2 + 2 * s_(u + .16), kafa=2 + 3.5 * max(0, s_(2 * u + .1)) * (u < .5), yanb=5 * s_(u + .3), kuy=4 + 3 * n, kuyY=16 * s_(2 * u) * (.35 + .65 * (u > .5)))
        p = {k: np.array(v, float) for k, v in d.items()}; p.update(kalca=(.003 * s_(u), 0, .002 * n), spine=(-1 + .5 * n, 0, 2 * s_(u + .1)), spine2=(-1 + 1.2 * n, 0, 2 * s_(u + .1)), head=(-.8 * n, 0, 7 * s_(u + .22)), cape=(2 + 1.5 * s_(u - .1), 0, 0), pel2=(2 * s_(u - .2), 0, 0)); p['elR'] = p['elR'] + [0, .002 * n, .006 * n]; return a, p, None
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
# atlı: at sağrısına çöker, sol ön ayağını kaldırıp vuruşla yere basar; binici üzengide dikilir, kılıcı sağ arkadan yukarı alıp bütün ağırlığıyla atın boynunun sağından öne aşağı indirir
_ar = lambda y, z, t=0, b=0: (y, z, t, b)
KES = vur([(0, {}), (.14, dict(yer=(.004, -.045, -.030), egim=2.5, yon=1, b1=0, b2=0, kafa=-3)),
     (.31, dict(yer=(.014, -.110, -.052), egim=9.0, yat=1.5, yon=3.5, arka=7, on=3, b1=5, b2=4, kafa=-13, yanb=7, kuy=-3, FL=_ar(YF[0] + .03, .37, -50, -62), HR=_ar(*YH), HL=_ar(*YH))),
     (.42, dict(yer=(.004, .010, -.010), egim=4.5, yon=0, arka=-1, on=3, b1=-1, kafa=-7, FL=_ar(YF[0] + .24, .36, -12, -20))),
     (.50, dict(yer=(-.012, .125, -.082), egim=-4.0, yat=-2.0, yon=-4.0, arka=-6, on=-3, b1=-13, b2=-8, kafa=9, yanb=10, kuy=12, FL=_ar(YF[0] + .19, YF[1], 0, 14))),
     (.58, dict(yer=(-.012, .130, -.100), egim=-4.2, b1=-17, b2=-11, kafa=13)), (.70, dict(yer=(-.004, .080, -.040), egim=1.2, yat=0, yon=-1, arka=0, on=0, b1=-3, b2=0, kafa=-1, yanb=4, kuy=4, FL=_ar(YF[0] + .19, YF[1], 0, 6))),
     (.79, dict(yer=(0, .025, -.012), egim=.8, FL=_ar(YF[0] + .10, YF[1] + .13, -30, -34))), (.86, dict(FL=_ar(YF[0] + .01, YF[1] + .06, -10, -14))), (.91, dict(yer=(0, .004, -.012), egim=-.3, FL=_ar(*YF))), (1, Iz.TABAN)],
    [(.15, dict(kalca=(.004, 0, .030), pelvis=(-1, 0, -9), spine=(3, 2, -8), spine2=(4, 2, -10), elR=(.420, .020, 1.480), dirsekR=(.8, -.5, -.5), silahR=(.10, -.05, 1))),
     (.29, dict(kalca=(.006, .010, .042), pelvis=(-5, 3, -15), spine=(4, 4, -13), spine2=(6, 4, -17), neck=(-2, 0, 14), head=(-2, 0, 18), elR=(.400, -.085, 1.780), dirsekR=(1, .05, -.1), silahR=(.10, -.74, .56))),
     (.36, dict(kalca=(.008, .016, .042), pelvis=(-8, 4, -10), elR=(.415, -.060, 1.790), silahR=(.10, -.66, .66))),
     (.425, dict(pelvis=(-13, 7, 0), spine=(-5, 7, -2), spine2=(-5, 7, -3), elR=(.470, .260, 1.700), dirsekR=(.7, -.1, -.6), silahR=(.22, .10, .95))),
     (.465, dict(elR=(.490, .450, 1.460), silahR=(.26, .76, .50))),
     (.50, dict(kalca=(.030, .040, .012), pelvis=(-19, 12, 10), spine=(-11, 10, 8), spine2=(-10, 10, 9), neck=(12, -10, -6), head=(12, -9, -7), elR=(.480, .505, 1.180), dirsekR=(.5, -.5, -.8), silahR=(.22, .92, -.20))),
     (.57, dict(kalca=(.034, .040, .004), pelvis=(-21, 14, 13), spine=(-12, 11, 10), spine2=(-11, 11, 12), elR=(.470, .360, .910), silahR=(.20, .52, -.80))),
     (.67, dict(kalca=(.024, .010, .004), elR=(.485, .080, .850), dirsekR=(.7, -.8, -.2), silahR=(.26, -.46, -.84))),
     (.83, dict(kalca=(.006, 0, .010), pelvis=(-4, 4, 0), spine=(-2, 3, 0), spine2=(-1, 3, 0), neck=(0, 0, 0), head=(0, 0, 0), elR=(.505, .010, 1.010), dirsekR=(.8, -.8, -.3), silahR=(.58, .06, .74)))], KIL)
# koşarken savuruş: bacaklar dörtnaldır; kılıç geriden yükselir, at vuruşun üstüne basar, binici sağa öne uzanıp biçer geçer
_KK = dict(sira=dict(pelvis=-.03, kalca=-.03, spine=-.015, spine2=-.005, silahR=.012, head=.015))
KES_KOS = Klip([(0, {}), (.24, dict(kalca=(0, .040, .046), pelvis=(-10, 3, -14), spine=(2, 4, -12), spine2=(4, 4, -16), neck=(4, 0, 12), head=(5, 0, 15), elR=(.410, -.085, 1.740), dirsekR=(1, .05, -.1), silahR=(.12, -.78, .50))),
     (.33, dict(elR=(.425, -.060, 1.740), silahR=(.14, -.68, .62))),
     (.42, dict(pelvis=(-20, 9, 0), spine=(-7, 8, -2), spine2=(-6, 8, -3), elR=(.490, .260, 1.600), dirsekR=(.7, -.1, -.6), silahR=(.30, .16, .90))),
     (.50, dict(kalca=(.030, .060, .014), pelvis=(-27, 15, 11), spine=(-12, 12, 8), spine2=(-9, 12, 9), neck=(15, -13, -6), head=(17, -12, -7), elR=(.510, .500, 1.130), dirsekR=(.5, -.5, -.8), silahR=(.30, .90, -.22))),
     (.58, dict(kalca=(.030, .055, .008), pelvis=(-27, 16, 13), spine2=(-9, 12, 12), elR=(.520, .290, .890), silahR=(.30, .34, -.86))),
     (.68, dict(elR=(.530, .020, .940), dirsekR=(.8, -.8, -.2), silahR=(.42, -.70, -.50))),
     (.80, dict(kalca=(.012, .060, .040), pelvis=(-20, 6, 2), spine=(-6, 4, 0), spine2=(-3, 4, 0), neck=(9, -2, 0), head=(14, -2, 0), elR=(.540, -.010, 1.120), dirsekR=(.8, -.8, -.4), silahR=(.62, -.20, .62))), (1, {})][1:-1], **_KK)


def bic_kos(d):
    at, bn = yurur('run'), sallan(d, 'run', 0)
    def f(u):
        a, p = at(u), bn(u); w = float(K.ss(0, .20, u) * (1 - K.ss(.76, 1, u))); q = _sakin({k: np.asarray(v, float) for k, v in KES_KOS(u).items()}, a, .8); v = float(K.ss(.30, .50, u) * (1 - K.ss(.56, .84, u)))
        for k, x in q.items(): p[k] = np.asarray(p.get(k, _B0.get(k, x)), float) * (1 - w) + x * w
        a.update(yanb=a['yanb'] + 7 * w, yat=a['yat'] + 2.2 * v, b1=a['b1'] - 5 * v, b2=a['b2'] - 3 * v); return a, p, None
    return f


# komutan: at geri yaslanıp sağ ön ayağını kaldırır, sonra bütün gövdesiyle öne atılır; mızrak koltuk altından iner, geri çekilir, o ağırlıkla saplanır
SAPLA = vur([(0, {}), (.14, dict(yer=(-.004, -.050, -.032), egim=2.5, b1=0, b2=0, kafa=-3)),
     (.31, dict(yer=(-.010, -.130, -.058), egim=9.5, yat=-1.0, yon=-3.0, arka=8, on=3, b1=6, b2=4, kafa=-15, yanb=4, kuy=-3, FR=_ar(YF[0] + .03, .39, -52, -64), HR=_ar(*YH), HL=_ar(*YH))),
     (.42, dict(yer=(0, .020, -.012), egim=4.5, yon=0, arka=-2, on=3, b1=0, kafa=-7, FR=_ar(YF[0] + .28, .36, -12, -20))),
     (.50, dict(yer=(.008, .165, -.090), egim=-3.6, yat=1.0, yon=2.5, arka=-8, on=-3, b1=-13, b2=-8, kafa=10, yanb=10, kuy=14, FR=_ar(YF[0] + .24, YF[1], 0, 14), HR=_ar(*YH), HL=_ar(*YH))),
     (.58, dict(yer=(.008, .170, -.104), egim=-3.8, b1=-16, b2=-10, kafa=13)), (.70, dict(yer=(.002, .100, -.044), egim=1.5, yat=0, yon=1, arka=0, on=0, b1=-3, b2=0, kafa=-1, yanb=7, kuy=4, FR=_ar(YF[0] + .24, YF[1], 0, 6))),
     (.79, dict(yer=(0, .035, -.012), egim=.8, FR=_ar(YF[0] + .12, YF[1] + .13, -30, -34))), (.86, dict(FR=_ar(YF[0] + .01, YF[1] + .06, -10, -14))), (.91, dict(yer=(0, .004, -.012), egim=-.3, FR=_ar(*YF))), (1, Iz.TABAN)],
    [(.16, dict(pelvis=(-4, 0, -9), spine2=(-1, 0, -9), elR=(.390, .070, 1.160), dirsekR=(.7, -.9, -.2), silahR=(.03, .78, .62))),
     (.30, dict(kalca=(0, -.030, .030), pelvis=(-6, 0, -20), spine=(1, 0, -12), spine2=(3, 0, -17), neck=(0, 0, 20), head=(0, 0, 22), elR=(.365, -.215, 1.180), dirsekR=(.6, -1, .10), silahR=(-.02, 1, -.02))),
     (.36, dict(elR=(.365, -.225, 1.180), silahR=(-.02, 1, -.03))),
     (.44, dict(kalca=(0, .010, .030), pelvis=(-14, 0, 0), spine=(-6, 0, -1), spine2=(-5, 0, -2), elR=(.352, .200, 1.200), dirsekR=(.8, -.8, -.5), silahR=(-.01, 1, -.13))),
     (.50, dict(kalca=(0, .055, .020), pelvis=(-23, 0, 15), spine=(-12, 0, 10), spine2=(-10, 0, 12), neck=(16, 0, -14), head=(16, 0, -16), elR=(.338, .533, 1.150), dirsekR=(.8, -.8, -1.1), silahR=(0, 1, -.20))),
     (.57, dict(kalca=(0, .055, .012), elR=(.334, .522, 1.138), dirsekR=(.6, -.9, -1.1), silahR=(0, 1, -.21))),
     (.65, dict(elR=(.354, .355, 1.155), dirsekR=(.6, -.7, -.7), silahR=(.13, 1, -.05))),
     (.76, dict(kalca=(0, .010, .008), pelvis=(-8, 0, 0), spine=(-4, 0, 0), spine2=(-3, 0, 0), neck=(2, 0, 0), head=(2, 0, 0), elR=(.365, .080, 1.150), dirsekR=(.7, -.9, -.2), silahR=(.08, 1, .10)))], MIZ)
# şahlanma: sağrısına çöker, ön ayaklarını toplayıp dikilir, havada iki kez savurur, bütün ağırlığıyla iner; yer sarsılınca dizleri çöker, sonra toparlanır
SAHLAN_AT = [(0, {}), (.12, dict(yer=(0, -.060, -.110), egim=-3.5, arka=9, on=-3, b1=-13, b2=-6, kafa=7, FR=_ar(*YF), FL=_ar(*YF), HR=_ar(*YH), HL=_ar(*YH))),
     (.22, dict(egim=15, yer=(0, -.110, -.015), arka=10, on=2, b1=1, kafa=-9, FR=_ar(.62, .50, -44, -56), FL=_ar(.52, .38, -54, -66))), (.37, dict(yer=(0, -.175, .160), egim=39, arka=5, on=5, b1=0, b2=4, kafa=-30, FR=_ar(.80, 1.46, -48, -60), FL=_ar(.60, 1.16, -80, -92), kuy=-8)),
     (.44, dict(yer=(0, -.170, .165), egim=40, kafa=-29, FR=_ar(.62, 1.24, -78, -92), FL=_ar(.84, 1.50, -44, -54))), (.52, dict(yer=(0, -.060, .080), egim=20, arka=-4, on=3, b1=-3, kafa=-12, FR=_ar(.80, .86, -16, -24), FL=_ar(.76, .94, -18, -26))),
     (.60, dict(yer=(0, .060, -.095), egim=-5.5, arka=-9, on=-4, b1=-18, b2=-11, kafa=13, FR=_ar(YF[0] + .10, YF[1], 0, 14), FL=_ar(*YF[:2], 0, 14), kuy=26)), (.67, dict(yer=(0, .064, -.125), egim=-5.8, b1=-21, b2=-13, kafa=16)), (.78, dict(yer=(0, .030, -.020), egim=1.5, arka=0, on=0, b1=-1, b2=0, kafa=-2, kuy=6, FR=_ar(YF[0] + .10, YF[1], 0, 4), FL=_ar(*YF))), (.85, dict(yer=(0, .012, -.012), FR=_ar(YF[0] + .05, YF[1] + .10, -30, -34))), (.92, dict(FR=_ar(*YF))), (1, Iz.TABAN)]
SAHLAN = vur(SAHLAN_AT,
    [(.13, dict(pelvis=(-9, 0, 0), spine=(-5, 0, 0), elR=(.390, .150, 1.180), silahR=(.05, .30, .95))), (.37, dict(kalca=(0, .070, .050), pelvis=(-30, 0, -6), spine=(-9, 0, -4), spine2=(-5, 0, -8), neck=(8, 0, 6), head=(8, 0, 8), elR=(.360, .020, 1.660), dirsekR=(1, -.2, -.4), silahR=(.05, .55, .84))),
     (.48, dict(elR=(.360, -.020, 1.640), silahR=(.03, .85, .42))), (.60, dict(kalca=(0, .040, .020), pelvis=(-22, 0, 10), spine=(-12, 0, 8), spine2=(-11, 0, 9), neck=(16, 0, -9), head=(16, 0, -11), elR=(.334, .490, 1.098), dirsekR=(.5, -.5, 0), silahR=(0, .90, -.42))), (.70, dict(kalca=(0, .040, .006), elR=(.340, .478, 1.070), silahR=(0, .90, -.42)))], MIZ)
# atlı: şahlanırken kılıcını göğe kaldırır, ön ayaklar inerken yere indirir
SAHLAN_KIL = vur(SAHLAN_AT, [(.13, dict(pelvis=(-9, 0, 0), spine=(-5, 0, 0), elR=(.420, .120, 1.320), silahR=(.10, .20, .97))), (.37, dict(kalca=(0, .070, .050), pelvis=(-30, 0, -6), spine=(-9, 0, -4), spine2=(-3, 0, -8), neck=(8, 0, 6), head=(9, 0, 8), elR=(.390, -.010, 1.770), dirsekR=(1, -.1, -.2), silahR=(.08, .12, .99))),
     (.48, dict(elR=(.390, -.050, 1.760), silahR=(.08, -.34, .92))), (.60, dict(kalca=(.01, .045, .020), pelvis=(-21, 7, 8), spine=(-11, 6, 7), spine2=(-11, 6, 8), neck=(15, -6, -8), head=(15, -6, -10), elR=(.480, .480, 1.140), dirsekR=(.5, -.5, -.8), silahR=(.22, .92, -.18))), (.72, dict(elR=(.480, .180, .910), silahR=(.24, .06, -.95)))], KIL)


# ================================================================ kalkış ve fren
_KD, _DD = .45, .55; _kX = V0['run'] * _KD / 2.6; _dX = V0['run'] * _DD / 3          # süreler (sn); kalkışta ve frende alınan yol (gerçek m)
_kv, _kx = (lambda u: V0['run'] * u ** 1.6), (lambda u: _kX * u ** 2.6)
_dv, _dx = (lambda u: V0['run'] * (1 - u) ** 2), (lambda u: _dX * (1 - (1 - u) ** 3))
_kar = lambda a, b, w: {k: np.asarray(a[k], float) * (1 - w) + np.asarray(b[k], float) * w for k in a if k in b and np.size(a[k]) == np.size(b[k])}


def _adim(u, a, b, y0, y1, h, kat=44):
    """a…b arasında havada bir adım: (y, z, taban, bukağılık)"""
    q = min(1, max(0, (u - a) / (b - a))); e = q * q * (3 - 2 * q); k = math.sin(math.pi * q ** .8); return np.array([y0 + (y1 - y0) * e, .095 + h * k, -kat * k * (1 - .35 * q), -kat * 1.1 * k])


def kalk(d, kos):
    """İdareden dörtnala: ağırlık sağrıya çöker, ön kalkar, iki arka ayak yeri geriye iter; son anda dörtnalın akışına karışır"""
    g = Iz([(0, {}), (.20, dict(yer=(0, -.110, -.115), egim=3.5, arka=12, on=-4, b1=6, b2=4, kafa=-12, kuy=8)), (.42, dict(yer=(0, -.020, -.070), egim=12.5, arka=5, on=2, b1=2, b2=1, kafa=-8)), (.66, dict(yer=(0, .090, -.030), egim=7, arka=-10, on=5, b1=-12, b2=-5, kafa=4, kuy=6)), (1, dict(yer=(0, .02, -.05), egim=3, arka=6, on=-2, b1=-9, b2=-4, kafa=9))]); rn, bn = yurur('run'), sallan(kos, 'run', 0)
    bk = Klip([(0, {**d, **_B0}), (.20, dict(kalca=(0, -.012, .004), pelvis=(-9, 0, 0), spine=(-4, 0, 0), spine2=(-2, 0, 0), neck=(4, 0, 0), head=(5, 0, 0))), (.45, dict(kalca=(0, .030, .034), pelvis=(-26, 0, 0), spine=(-10, 0, 0), spine2=(-6, 0, 0), neck=(12, 0, 0), head=(17, 0, 0), elR=np.asarray(kos['elR']) + [.01, -.02, -.02])), (1, {**kos, 'kalca': (0, .06, .03), 'pelvis': (-20, 0, 0), 'spine': (-7, 0, 0), 'spine2': (-4, 0, 0), 'neck': (9, 0, 0), 'head': (14, 0, 0)})], sira={})
    AY = dict(FL=(.08, .72), FR=(.13, .70), HL=(.50, .20), HR=(.58, .22))
    def f(u):
        r = rn(((u - 1) * _KD / .55) % 1); a = g(u); w = float(K.ss(.52, 1, u)); b = {**a, **_kar({k: v for k, v in a.items() if k not in AY}, r, w)}
        for k, (t0, s0) in AY.items():
            Y0 = YF if k[0] == 'F' else YH; x = _kx(min(u, t0)); q = max(0, (u - t0) / (1 - t0)); k_ = max(0, min(1, (u / t0 - .62) / .38)) ** 1.5 if k[0] == 'H' else 0; al = -52 * k_; e = np.array([Y0[0] - x, .095]) + UC - _r(al) @ UC; yer = np.array([e[0], e[1], al, 12 * math.sin(math.pi * min(1, u / t0)) * (1 - k_) - 30 * k_])
            if q > 0:
                if k[0] == 'F': yer = yer + np.array([.10 * q, .52 * math.sin(math.pi * min(1, q * .62)), -58 * math.sin(math.pi * min(1, q * .8)), -72 * math.sin(math.pi * min(1, q * .8))])
                else: yer = yer + np.array([-.30 * q * (1 - q) - .08 * q, .16 * math.sin(math.pi * min(1, q)), -14 * math.sin(math.pi * q), -18 * math.sin(math.pi * q)])
            m = float(K.ss(0, .85 if k[0] == 'H' else 1, q)); b[k] = yer * (1 - m) + np.asarray(r[k], float) * m; b['x' + k] = XT[k[0]] * (1 if k[1] == 'R' else -1) * (1 - (1 - YUR['run']['iz']) * m)
        p = bk(u); p = {k: np.asarray(v, float) for k, v in p.items()}; _sakin(p, b, .75); q = bn(((u - 1) * _KD / .55) % 1)
        for k, v in q.items(): p[k] = np.asarray(p.get(k, v), float) * (1 - w) + np.asarray(v, float) * w
        return b, p, None
    return f


def dur(d, kos):
    """Dörtnaldan bekleyişe: arka ayaklar karnın altına girip kayar, sağrı oturur, baş kalkar; ön ayaklar iki kısa adımla sayar, gövde geri yaylanıp yerleşir"""
    g = Iz([(0, dict(yer=(0, 0, -.05), egim=5, arka=8, b1=-6, b2=-4, kafa=6)), (.20, dict(yer=(0, -.060, -.150), egim=5.5, arka=14, on=0, b1=8, b2=5, kafa=-10, kuy=4)), (.40, dict(yer=(0, -.110, -.205), egim=9.0, arka=17, on=3, b1=17, b2=9, kafa=-24, kuy=10)), (.56, dict(yer=(0, -.075, -.150), egim=6.0, arka=11, on=2, b1=14, b2=8, kafa=-20)), (.76, dict(yer=(0, .028, -.034), egim=-1.6, arka=0, on=-1, b1=-6, b2=-4, kafa=4, kuy=4)), (.89, dict(yer=(0, -.008, -.004), egim=.6, b1=-1, b2=-1, kafa=0)), (1, Iz.TABAN)]); rn, bn = yurur('run'), sallan(kos, 'run', 0)
    bk = Klip([(0, {**kos, 'kalca': (0, .05, .03), 'pelvis': (-18, 0, 0), 'spine': (-7, 0, 0), 'spine2': (-4, 0, 0), 'neck': (9, 0, 0), 'head': (13, 0, 0), 'elL': BN.OTURUS['elL']}), (.22, dict(kalca=(0, .010, .010), pelvis=(-2, 0, 0), spine=(-3, 0, 0), spine2=(-2, 0, 0), neck=(4, 0, 0), head=(4, 0, 0), elL=BN.OTURUS['elL'] + v3(0, -.03, .03))), (.42, dict(kalca=(0, -.030, .004), pelvis=(11, 0, 0), spine=(3, 0, 0), spine2=(1, 0, 0), neck=(-3, 0, 0), head=(-7, 0, 0), elL=BN.OTURUS['elL'] + v3(0, -.055, .055), elR=np.asarray(d['elR']) + [.03, .01, .05])), (.74, dict(kalca=(0, .014, .004), pelvis=(-8, 0, 0), spine=(-4, 0, 0), spine2=(-3, 0, 0), neck=(4, 0, 0), head=(6, 0, 0), elL=BN.OTURUS['elL'], elR=np.asarray(d['elR']) + [0, .02, -.015])), (1, {**d, **_B0})], sira={})
    yer_ = lambda y, x=0, a=0.0, b=0.0: np.array([y, .095, a, b], float)
    def f(u):
        r = rn((u * _DD / .55) % 1); a = g(u); w = 1 - float(K.ss(0, .22, u)); b = {**a, **_kar({k: v for k, v in a.items() if k not in ('FR', 'FL', 'HR', 'HL')}, r, w)}; kal = lambda t: _dX * (1 - t) ** 3
        # arka: karnın altında kayar, topuğu bastırır; .52'den sonra yer tutar, gövde üstüne gelir
        for k, y0, t1 in (('HL', .44, .52), ('HR', .36, .56)): e = K.ss(.10, t1, u); y = kal(u) if u >= t1 else y0 + (kal(t1) - y0) * e; q = yer_(YH[0] + y, 0, 0, 16 * float(K.ss(.10, .40, u) * (1 - K.ss(.45, .8, u)))); m = 1 - float(K.ss(.02, .17 if k == 'HL' else .24, u)); b[k] = q * (1 - m) + np.asarray(r[k], float) * m; b[k][1] = max(b[k][1], .095); b[k][2] *= m
        # ön: FL .22'de basar, .36-.52 adım; FR .34'te basar, .54-.72 adım
        for k, t0, a0, b0, y0 in (('FL', .22, .36, .52, .32), ('FR', .34, .54, .72, .34)):
            if u < t0: m = float(K.ss(0, .82, u / t0)); q = yer_(YF[0] + y0, 0, 0) + [0, .16 * (1 - (u / t0) ** 2), 6 * (1 - u / t0), 0]; b[k] = np.asarray(r[k], float) * (1 - m) + q * m
            elif u < a0: z = max(0, ((u - t0) / (a0 - t0) - .7) / .3) ** 1.5 * 34; e = np.array([YF[0] + y0 - (_dx(u) - _dx(t0)), .095]) + UC - _r(-z) @ UC; b[k] = np.array([e[0], e[1], -z, 14 * math.sin(math.pi * (u - t0) / (a0 - t0)) - .6 * z])
            elif u < b0: y1 = y0 - (_dx(a0) - _dx(t0)); q = (u - a0) / (b0 - a0); e = np.array([YF[0] + y1, .095]) + UC - _r(-34) @ UC; s0 = np.array([e[0], e[1], -34, -20]); b[k] = s0 * (1 - K.ss(0, 1, q)) + yer_(YF[0] + kal(b0)) * K.ss(0, 1, q) + np.array([0, .13, -26, -34]) * math.sin(math.pi * q)
            else: b[k] = yer_(YF[0] + kal(u))
        for k in ('FR', 'FL', 'HR', 'HL'): b['x' + k] = XT[k[0]] * (1 if k[1] == 'R' else -1) * (1 - (1 - YUR['run']['iz']) * (1 - float(K.ss(0, .2, u)) if k[0] == 'H' else 1 - float(K.ss(.36 if k == 'FL' else .54, .52 if k == 'FL' else .72, u))))
        p = {k: np.asarray(v, float) for k, v in bk(u).items()}; _sakin(p, b, .6); q = bn((u * _DD / .55) % 1)
        for k, v in q.items(): p[k] = np.asarray(p.get(k, v), float) * (1 - w) + np.asarray(v, float) * w
        return b, p, None
    return f


def sars(d): return vur([(0, {}), (.30, dict(yer=(0, -.040, -.030), egim=3, b1=8, b2=7, kafa=-14, yanb=6, on=2)), (1, Iz.TABAN)], [(.32, dict(kalca=(0, -.030, .0), pelvis=(8, 3, -8), spine=(8, 3, -4), spine2=(9, 3, -6), neck=(-6, 0, -6), head=(-12, 4, -8), elR=np.array(d['elR']) + (.05, -.09, .06), cape=(10, 0, 0)))], d, {})


def _yerden(ham, n=73):
    """Yere girecek toynak, bilek ya da dizin gövde düzleminde ne kadar toplanacağı: klip boyunca ölçülür, yumuşatılır → işlev(u) → {bacak: m}"""
    ad = ('FR', 'FL', 'HR', 'HL'); T = np.zeros((n, 4)); U = np.linspace(0, 1, n)
    for i, u in enumerate(U):
        a = ham(u); k = 1 / max(.45, abs(math.cos(math.radians(float(a['yat'])))))
        for _ in range(6):
            W = H.at_coz(a); en = 0
            for j, b in enumerate(ad):
                uc, u2, dz = (('fh', 'ff', 'fk') if b[0] == 'F' else ('ht', 'hf', 'hk')); w = W[uc + b[1]]; z = min(min((w @ np.r_[x, y, -.095, 1])[2] for x in (-.075, .075) for y in (-.065, .111)), W[u2 + b[1]][2, 3] - .075, W[dz + b[1]][2, 3] - .075 if b[0] == 'H' else 1)
                if z < 0: en = min(en, z); T[i, j] += min(.10, -z * k); q = np.array(a[b], float); q[1] += min(.10, -z * k); a[b] = q
            if en > -.003: break
    T = np.minimum(T, (.10, .10, .42, .42)); P = np.pad(T, ((4, 4), (0, 0)), 'edge'); P = np.stack([P[i:i + 5].max(0) for i in range(n + 4)]); ko = np.array([1, 2, 3, 2, 1]) / 9; P = np.stack([np.convolve(P[:, j], ko, 'valid') for j in range(4)], 1)[:n]; P[0] = T[0]
    return lambda u: {b: float(np.interp(u, U, P[:, j])) for j, b in enumerate(ad)}


def dus(d):
    """At ön dizlerinin üstüne çöküp sağ yanına devrilir, sırtı biraz döner ve oturur; binici omuz üstünden sağ öne savrulup sırtüstü kalır"""
    A = Iz([(0, {}), (.14, dict(yer=(0, .06, -.10), egim=-6, b1=6, b2=8, kafa=-16, FR=_ar(.40, .0950, 0, 10), FL=_ar(.42, .095, 0, 10))),
        (.32, dict(yer=(.02, .22, -.46), egim=-17, yat=5, b1=2, b2=4, kafa=-10, FR=_ar(.12, .12, -80, -95), FL=_ar(.10, .13, -80, -95), HR=_ar(*YH), HL=_ar(*YH), kuy=30)),
        (.50, dict(yer=(.24, .32, -.70), egim=-9, yat=38, b1=-14, b2=-8, kafa=6)), (.66, dict(yer=(.52, .36, -.840), egim=-2, yat=84, b1=-22, b2=-12, kafa=14, yanb=2, kuy=10)), (.74, dict(yer=(.56, .36, -.800), yat=101, egim=0, yanb=-6)), (.84, dict(yer=(.57, .36, -.830), yat=95, b1=-26, b2=-14, kafa=16, yanb=-13, kuyY=-6)), (1, dict(yer=(.57, .36, -.830), yat=96, b1=-27, b2=-14, kafa=16, yanb=-12, kuyY=-8))])
    # yatarken bacaklar gövdenin çerçevesinde: önce yere bağlı hedefler gövdeye çevrilir, sonra serbest uzanışa karışır
    SON = dict(FR=(.90, .56, -30, -20), FL=(.72, .62, -70, -60), HR=(-1.0, .50, -40, -30), HL=(-.52, .42, -40, -30)); KAT = dict(FR=(.60, .87, -62, -78), FL=(.52, .85, -66, -82)); at_ = ('ayakR', 'ayakL', 'tabanR', 'tabanL', 'dizR', 'dizL'); ilk = {**d, **_B0, 'elL': BN.OTURUS['elL'], 'dirsekL': BN.OTURUS['dirsekL']}
    b = Klip([(0, ilk)] + [(t * .80 + .06, {k: v for k, v in p.items() if k not in at_} if t < .5 else p) for t, p in SIRT if t > 0], sira={}); yok = {}
    kok0 = lambda u: BN.at_ici(H.at_coz(at(u))) @ _m4(None, BN.OTUR)
    def ham(u):
        a = A(u); w = float(K.ss(.27, .50, u)); yr = np.asarray(a['yer'])[1:]
        kt, ac = float(K.ss(.23, .37, u)), float(K.ss(.54, .82, u))
        for k in SON: q = np.array(a[k], float); q[:2] -= yr; a[k] = q * (1 - w) + np.array(SON[k], float) * w if k[0] == 'H' else (q * (1 - kt) + np.array(KAT[k], float) * kt) * (1 - ac) + np.array(SON[k], float) * ac          # ön ayak önce karna katlanır, at yana yatınca uzanır
        o = float(K.ss(.16, .32, u)); r = 1 - float(K.ss(.54, .72, u)); a['ortuD'] = o * r * np.array([0, -42, 0, 34, 0, -20, 0, 16])          # diz çökünce etek bir yana açılır, devrilen yanda karnın altına kıvrılır
        a['serbest'] = 1; return a
    def at(u):
        if 'it' not in yok: yok['it'] = _yerden(ham)
        a = ham(u)
        for k, z in yok['it'](u).items(): a[k][1] += z
        return a
    ayr = .22; y0 = v3(1.95, .75, 0)
    def f(u):
        p = b(u)
        for k in at_:
            w = float(K.ss(.16, .42, u)); p[k] = np.array(BN.OTURUS[k], float) * (1 - w) + np.array(p.get(k, BN.OTURUS[k]), float) * w if len(np.atleast_1d(p.get(k, BN.OTURUS[k]))) == len(BN.OTURUS[k]) else BN.OTURUS[k]
        # pelerin: düşerken arkada savrulur, sırtüstü kalınca bedenin altına serilir
        y1, y2 = float(K.ss(.30, .56, u)), float(K.ss(.36, .62, u)); sv = math.sin(math.pi * min(1, max(0, (u - .10) / .34))); p['cape'] = np.array([2 + 28 * y1 - 16 * sv, 0, 0]); p['pel2'] = np.array([20 * y2 - 14 * sv, 0, 0])
        if d is MIZ: w = float(K.ss(.40, .62, u)); p.update({k: np.asarray(p[k], float) * (1 - w) + np.array(v) * w for k, v in (('elR', (.75, -.83, .12)), ('dirsekR', (.13, .31, -.49)), ('silahR', (.94, -.34, .01)))})          # uzun mızrak yere yatar, elini kaldırmaz
        if u < ayr: kok = kok0(u)
        else: t = min(1, (u - ayr) / .52); k0 = kok0(ayr); e = K.ss(0, 1, t); y = k0[:3, 3] * (1 - t) + y0 * t; y[2] = k0[2, 3] * (1 - t * t); R = k0[:3, :3]; q = K._aci(don(0, 0, -34) @ R.T); kok = _m4(K._eksen(q[0], q[1] * e) @ R, y)
        w = float(K.ss(.10, .30, u)); el = (H.at_coz(at(u))['b1'] @ np.r_[.04, .05, .22, 1])[:3]; p['dizgin'] = None if w < .01 else ((kok @ K.coz({**BN.OTURUS, **{k: v for k, v in p.items() if k not in ('pel2', 'dizgin')}})['wrL'] @ np.r_[0, 0, 0, 1])[:3] * (1 - w) + el * w); return at(u), p, kok
    return f


KIL_KOS = dict(elR=(.440, .150, 1.200), dirsekR=(.8, -.7, -.5), silahR=(.24, .52, .82), **KALKAN)
MIZ_KOS = dict(elR=(.352, .060, 1.130), dirsekR=(.75, -.9, -.15), silahR=(-.02, 1, .13), **KALKAN)


def otla(d):
    """At başını yere indirip otlar, ön ayağıyla eşelenir; binici dizgini salar, çevresine bakınır"""
    def f(u):
        k = float(K.ss(0, .22, u) * (1 - K.ss(.80, 1, u))); c = s_(6 * u) * k; e = max(0, math.sin(math.pi * np.clip((u - .52) / .16, 0, 1))) * k
        a = dict(yer=(.004 * s_(u), .012 * k, -.006 - .018 * k), egim=-1.5 * k, b1=-3 - 46 * k + 1.0 * c, b2=-2 - 30 * k, kafa=2 + 26 * k + 1.5 * c, yanb=7 * s_(u + .2) * k, kuy=5 + 3 * s_(2 * u), kuyY=18 * s_(3 * u) * (.4 + .6 * k), FR=(YF[0] + .05 * e, YF[1] + .11 * e, -34 * e, -40 * e), FL=(*YF, 0, 0), HR=(*YH, 0, 0), HL=(*YH, 0, 0))
        p = {q: np.array(v, float) for q, v in d.items()}; p.update(kalca=(0, 0, .002 * s_(u)), pelvis=(-2 - 3 * k, 0, 0), spine=(-1 - 2 * k, 0, 6 * s_(u) * k), spine2=(-1, 0, 6 * s_(u) * k), neck=(0, 0, 6 * s_(u + .05) * k), head=(0, 0, 13 * s_(u + .08) * k)); return a, p, None
    return f


def sersem(d):
    """Sersemlik: at başını silkeler, yanlar; binici eyerde sallanır"""
    def f(u):
        n, m = s_(u), s_(2 * u); a = dict(yer=(.030 * n, -.020, -.030 + .008 * m), egim=1.5 * m, yat=2.5 * n, b1=6 + 9 * m, b2=4 + 5 * s_(2 * u - .1), kafa=-10 + 9 * s_(2 * u - .16), yanb=14 * n, kuy=16, kuyY=12 * m, FR=(YF[0] + .04, YF[1], 0, 0), FL=(YF[0] - .03, YF[1], 0, 0), HR=(YH[0] - .03, YH[1], 0, 0), HL=(YH[0] + .03, YH[1], 0, 0))
        p = {q: np.array(v, float) for q, v in d.items()}; p.update(kalca=(0, 0, 0), pelvis=(-5 + 3 * c_(u), 4 * n, 0), spine=(-6 + 3 * c_(u), 5 * s_(u - .08), 0), spine2=(-7, 5 * s_(u - .14), 0), neck=(-6, 5 * s_(u - .2), 0), head=(-12 + 4 * m, 8 * s_(u - .25), 6 * n)); return a, p, None
    return f


# itilirken vuruş (klip_savas.py → adimda ile aynı düzen): at çapraz çiftlerle kısa adım atar; sol önün aralığı vuruşun kendi kalkışı ve dönüşüdür
ITIS_AT = .8 * 1.75                 # klip m/sn (oyunun 1 metresi 1,75)
_AT_AN = {'FL': ((.14, .50), (.70, .91)), 'HR': ((.06, .20), (.70, .84)), 'FR': ((.52, .66), (.85, .99)), 'HL': ((.52, .66), (.85, .99))}


def adimda(f, yon, dur):
    import klip_savas as KS
    D = ITIS_AT * dur; yx, yy = KS.YANLAR[yon]
    def h(u):
        a, b, kok = f(u); a = dict(a)
        for k, W in _AT_AN.items():
            o, z = KS.pay(D, u % 1, W); q = np.array(a[k], float); q[:2] += yy * o, z * (0 if k == 'FL' else .13)
            if k != 'FL': q[2:] += -26 * z, -30 * z
            a[k] = q; a['x' + k] = np.asarray(a['x' + k], float) + yx * o
        return a, b, kok
    return h


def _tur(d, kos, vurus, sahlan, ek={}):
    """Bir binekli türün klipleri; hepsi `canli` içinden geçer. yol: tek seferlik klipte atın aldığı yol (gerçek m)"""
    C = {'idle': dict(f=canli(bekle(d), 3.2, True, savur=lambda u: 17 * s_(2 * u) * float(K.ss(.40, .62, u) * (1 - K.ss(.80, 1, u)))), n=32, dur=3.2, loop=True)}; bk = C['idle']['f']
    for ad, t in (('walk', 1.05), ('trot', .66), ('run', .55)): C[ad] = dict(f=canli(git(ad, d if ad != 'run' else kos, 0), t, True, hiz=V0[ad]), n=32, dur=t, loop=True)
    rn = C['run']['f']; tek = lambda f, t, **q: canli(f, t, False, bas=bk, son=bk, **q)
    C.update(start=dict(f=canli(kalk(d, kos), _KD, False, hiz=_kv, bas=bk, son=rn, ucp=(.18, .02)), n=24, dur=_KD, loop=False, yol=_kX), stop=dict(f=canli(dur(d, kos), _DD, False, hiz=_dv, bas=rn, son=bk, ucp=(.02, .20)), n=30, dur=_DD, loop=False, yol=_dX))
    if ek.get('kos'): C['attackrun'] = dict(f=canli(bic_kos(kos), .55, False, hiz=V0['run'], bas=rn, son=rn, ucp=(.02, .02)), n=33, dur=.55, loop=False, hit=.5)
    if ek.get('otla'): C['idle2'] = dict(f=canli(otla(d), 5.0, True, savur=lambda u: 16 * s_(3 * u) * float(K.ss(.22, .38, u) * (1 - K.ss(.6, .8, u)))), n=36, dur=5.0, loop=True); C['stun'] = dict(f=canli(sersem(d), 1.4, True), n=24, dur=1.4, loop=True)
    C.update(attack=dict(f=tek(vurus, .8333), n=36, dur=.8333, loop=True, hit=.5), skill=dict(f=tek(sahlan, .8333), n=36, dur=.8333, loop=False, hit=.6), hurt=dict(f=tek(sars(d), .30, diz=.35), n=14, dur=.30, loop=False), death=dict(f=dus(d), n=36, dur=1.60, loop=False))
    if ek.get('kos'):
        for y in 'fblr': C['attack_' + y] = {**C['attack'], 'f': adimda(C['attack']['f'], y, .8333), 'itis': ITIS_AT}
    return C


KLIP = {'knight': _tur(KIL, KIL_KOS, KES, SAHLAN_KIL, dict(kos=1, otla=1)), 'commander': _tur(MIZ, MIZ_KOS, SAPLA, SAHLAN)}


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
