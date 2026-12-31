# Kule İttifakı — piyadenin savaş klipleri. klipler.py en sonda ekle(KLIP) çağırır: buradaki klip aynı adlısının yerine geçer.
#
# Kalça ve gövde önce açılır, kol göğse bağlı taşınır, namlu en son gelir. Anahtarlarda klipler.py'den ayrılan kanallar:
#   b        namlu yönü (sapma°, yükseliş°): sapma 0 = ileri, + = sola; yükseliş 90'ı aşınca namlu başın arkasına sarkar
#   topR/L   ayak tarağı (x, y, z, yön°, topuk°): topuk kalkarken tarak yerinde kalır, adım atarken z ile yerden kesilir
#   kol      sağ el omuzdan ölçülür (sapma°, yükseliş°, uzaklık m); elR yerine geçer
#   elR/L    askerin çerçevesinde yazılır, ara kareler göğsün çerçevesinde yürür (el, omuzla birlikte döner)
import math
import numpy as np
import asker as K
from hareket import _pchip, H

GEC = dict(pelvis=-.012, kalca=-.008, spine=-.004, neck=.010, head=.018, elL=.012, kalkan=.018, cape=.035)          # kanalın gecikmesi (klip oranı); iki uçta sıfırlanır
TARAK = np.array([.008, .115, -.055])               # bilekten tarağa
ss = lambda a, b, t: (lambda u: u * u * (3 - 2 * u))(min(1, max(0, (t - a) / (b - a))))
GOVDE = ('pelvis', 'kalca', 'spine', 'spine2'); KOL = ('elR', 'elL'); DIRSEK = ('dirsekR', 'dirsekL')


def _gogus(p):
    """Pozun göğüs çerçevesi (4×4)"""
    E = K.EK; M = K._m4(K.don(*p['pelvis']), E['pelvis'][1] + np.asarray(p['kalca'], float)); M = M @ K._m4(K.don(*p['spine']), E['spine'][1] - E['pelvis'][1])
    return M @ K._m4(K.don(*p['spine2']), E['spine2'][1] - E['spine'][1])


def _ayak(v, s):
    """Tarak → bilek yeri, taban ve parmak açısı"""
    x, y, z, yon, kalk = v; b = np.array([x, y, z]) - K.don(0, 0, yon) @ K.don(-kalk, 0, 0) @ (TARAK * [s, 1, 1]); return b, (-kalk, yon), max(0, kalk) * (1 - .6 * ss(.035, .075, z))


def _tarak(ayak, taban, s):
    b = np.asarray(ayak, float) + K.don(0, 0, taban[1]) @ K.don(taban[0], 0, 0) @ (TARAK * [s, 1, 1]); return np.r_[b, taban[1], -taban[0]]


def _namlu(b): a, e = (math.radians(q) for q in b); return np.array([-math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])
def _aci(v): v = K.birim(v); return np.degrees([math.atan2(-v[0], v[1]), math.asin(v[2])])


class Savas:
    """anahtar: [(t, poz)…]; yazılmayan değer önceki anahtardan sürer. İlk ve son anahtar olduğu gibi tutulur"""
    def __init__(s, anahtar, gec=GEC, uc=(.12, .86), taban=None, don=True):
        s.gec, s.uc, s.taban, s.don, tum = gec, uc, taban, don, {}          # taban: altta süren hareket (koşu); gövde anahtarları onun üstüne eklenir. don: sonda ilk kavrayışa döner
        for t, p in anahtar:
            for k, v in p.items(): tum.setdefault('elR' if k == 'kol' else k, []).append((t, np.r_[v, np.nan] if k == 'kol' else np.atleast_1d(np.asarray(v, float))))
        s.iz = {k: (np.array([a for a, _ in q]), [b for _, b in q] if k == 'elR' else np.array([b for _, b in q])) for k, q in tum.items()}
        for k in KOL + DIRSEK:
            if k not in s.iz: continue
            T, Y = s.iz[k]; Z = []
            for t, y in zip(T, Y):
                M = _gogus(s._gov(t)); y = (M @ np.r_[K.OMUZ - K.EK['spine2'][1], 1])[:3] + y[2] * _namlu(y[:2]) if len(y) == 4 else y; M = np.linalg.inv(M); Z.append((M @ np.r_[y, 1])[:3] if k in KOL else M[:3, :3] @ K.birim(y))
            s.iz[k] = (T, np.array(Z))

    def _al(s, k, t): return _pchip(*s.iz[k], t - s.gec.get(k, 0) * ss(0, s.uc[0], t) * (1 - ss(s.uc[1], 1, t)))

    def _gov(s, t, hep=GOVDE):
        p = {k: s._al(k, t) for k in hep if k in s.iz}
        if s.taban:
            for k, v in s.taban(t).items(): p[k] = np.asarray(v, float) + p.get(k, 0) if k in GOVDE + ('neck', 'head') else p.get(k, v)
        return p

    def __call__(s, t):
        p = s._gov(t, s.iz); M = _gogus(p)
        for k in KOL: p[k] = (M @ np.r_[p[k], 1])[:3]
        for k in DIRSEK: p[k] = M[:3, :3] @ p[k]
        if 'b' in p: p['silahR'] = _namlu(p.pop('b'))
        for k in ('toeR', 'toeL'):
            if k in p: p[k] = float(np.ravel(p[k])[0])
        if 'cape' in p and s.don and not s.taban: e = p['pelvis'][0] + p['spine'][0] + p['spine2'][0]; p['cape'] = p['cape'] - (.62 * min(0, e), 0, 0)          # pelerin eğilen sırtla kalkmaz, ağırlığıyla sarkar
        for k, i in (('R', 1), ('L', -1)):
            if 'top' + k in p: p['ayak' + k], p['taban' + k], p['toe' + k] = _ayak(p.pop('top' + k), i)
        return p


# ---------------------------------------------------------------- kılıç kolu: dirseğin ve ön kolun dönüşü bütün klip boyunca birlikte seçilir, bilek takla atmaz
FI, BU = np.arange(-60, 61, 10.), np.arange(-75, 76, 7.5)


def _onkol(sh, h, kutup, fi):
    """fi: dirseğin omuz–el ekseni çevresindeki payı (°, dizi) → ön kol dönmesi (n×3×3); coz() ile aynı kurulum"""
    D = h - sh; d = np.clip(np.linalg.norm(D), .041, .5335); u = K.birim(D); w = K.birim(kutup - u * (kutup @ u)); c = (.283 ** 2 + d * d - .252 ** 2) / (2 * .283 * d); q = []
    for f in np.atleast_1d(fi): k = K._eksen(u, math.radians(f)) @ w; b = u * .283 * c + k * .283 * math.sqrt(max(0, 1 - c * c)); d1, d2 = K.birim(b), K.birim(u * d - b); q.append(((k), K._cer(d2, np.cross(d1, d2)) @ K._cer(K.ND, np.cross(K.KD, [0, 1, 0])).T))
    return [a for a, _ in q], np.array([b for _, b in q])


def _bilek(R2, f1, bu):
    """Ön kol bu° dönük; bilek kabzayı namluya en kısa yoldan yatırır → (el dönmesi, bükülme°)"""
    Q = R2 @ K._eksen(K.ND, math.radians(bu)); g = Q.T @ f1; e = np.cross(K.EL_G, g); a = math.atan2(np.linalg.norm(e), K.EL_G @ g); return Q @ K._eksen(e if a > 1e-5 else K.ND, min(a, math.radians(46))), math.degrees(a)


class Kol(Savas):
    N = 72
    def _hazirla(s):
        T = np.linspace(0, 1, s.N + 1); hal = []; mal = []
        for t in T:
            p = Savas.__call__(s, float(t)); f1 = p.pop('silahR'); W = K.coz(p); _, R = _onkol(W['shR'][:3, 3], W['wrR'][:3, 3], p['dirsekR'], FI); Q = np.einsum('fij,bjk->fbik', R, np.array([K._eksen(K.ND, math.radians(b)) for b in BU]))
            w = np.degrees(np.arccos(np.clip(np.einsum('fbji,j,i->fb', Q, f1, K.EL_G), -1, 1))); mal.append((w / 36) ** 4 + (BU[None] / 62) ** 4 + .5 * (FI[:, None] / 30) ** 2)
        F, B = (q.ravel() for q in np.meshgrid(FI, BU, indexing='ij')); G = ((F[:, None] - F) / 9) ** 2 * .35 + ((B[:, None] - B) / 14) ** 2 * .35; c = mal[0].ravel(); iz = []
        for m in mal[1:]: q = c[:, None] + G; i = q.argmin(0); iz.append(i); c = q[i, np.arange(len(c))] + m.ravel()
        y = [int(c.argmin())]
        for i in iz[::-1]: y.append(int(i[y[-1]]))
        y = np.array(y[::-1]); g = np.exp(-.5 * (np.arange(-6, 7) / 2.4) ** 2); g /= g.sum(); s.T = T; s.fi, s.bu = (np.convolve(np.pad(q[y], 6, 'edge'), g, 'valid') for q in (F, B))

    def __call__(s, t):
        if not hasattr(s, 'fi'): s._hazirla()
        p = Savas.__call__(s, t); f1 = p.pop('silahR'); W = K.coz(p); q = 1 - ss(0, .10, t) * (1 - s.don * ss(.90, 1, t)); fi, bu = (float(np.interp(t, s.T, z)) for z in (s.fi, s.bu)); k, R = _onkol(W['shR'][:3, 3], W['wrR'][:3, 3], p['dirsekR'], fi * (1 - q))
        R2 = R[0]; Rh, _ = _bilek(R2, f1, bu)
        if q > 0: E = K.coz({**p, 'dirsekR': k[0], 'silahR': f1})['wrR'][:3, :3]; e, a = K._aci(Rh.T @ E); Rh = Rh @ K._eksen(e, a * q)          # iki uçta gard kavrayışı
        X = R2.T @ Rh; p.update(dirsekR=k[0], wrR=np.degrees([math.atan2(X[2, 1], X[2, 2]), -math.asin(np.clip(X[2, 0], -1, 1)), math.atan2(X[1, 0], X[0, 0])]), namlu=f1); return p


def _tek(anahtar, **k): f = Kol(anahtar, **k); return lambda u: f(u)


def _agir(anahtar, kat=1.14, gec=.045):
    """Paladin: gövde daha çok kurulur ve devrilir, toparlanma geç başlar"""
    ilk = anahtar[0][1]; w = lambda t: t + gec * ss(0, .15, t) * (1 - ss(.18, .31, t)) + gec * ss(.52, .72, t) * (1 - ss(.80, 1, t))
    return [(w(t), {k: tuple(np.asarray(ilk[k], float) + (np.asarray(v, float) - ilk[k]) * kat) if k in ('pelvis', 'spine', 'spine2', 'neck', 'head') and 0 < t < 1 else v for k, v in p.items()}) for t, p in anahtar]


# ================================================================ vuruşlar: darbe .50, gerilme tepesi .31 (units.js hazırlıkta orada bekler)
KLK = (.05, .06, -.05, 1)                           # kalkanın üst kenarı
def _gard(D):
    g = {**H, **D}; g['topR'], g['topL'] = _tarak(g.pop('ayakR'), g.pop('tabanR'), 1), _tarak(g.pop('ayakL'), g.pop('tabanL'), -1); g['b'] = _aci(g.pop('silahR')); return g


def _adimli(G, boy, sag=(42, -16), kalk=.31, bas=.465, don=(.74, .90), z=.055):
    """Ön ayak kurulurken parmak ucuna kalkar, savuruşla öne basar, toparlanırken döner; arka topuk itişle kalkar. → {t: poz}"""
    R, L = G['topR'], G['topL']; r = lambda y, k: (R[0], R[1], R[2], y, k); l = lambda q, dz, k: (L[0] - .13 * boy * q, L[1] + boy * q, L[2] + dz, L[3], k); a = lambda t0, t1, f, k0: [(t0 + (t1 - t0) * q, dict(topL=l(f(y), z * h, k0 * (1 - q)))) for q, y, h in ((.22, .05, .62), (.52, .50, 1), (.82, .95, .55))]
    return [(.13, dict(topL=l(0, 0, 10), topR=r(-46, 0))), (kalk, dict(topL=l(0, 0, 22), topR=r(-48, 0))), (.36, dict(topR=r(-46, 6))), *a(kalk, bas, lambda y: y, 22), (.43, dict(topR=r(-34, 24))), (bas, dict(topL=l(1, 0, 0))), (.50, dict(topR=r(sag[1], sag[0]))),
            (.60, dict(topR=r(sag[1] + 5, sag[0] + 5))), (don[0], dict(topL=l(1, 0, 0), topR=r(sag[1] - 4, sag[0] - 8))), *a(*don, lambda y: 1 - y, 8), (don[1], dict(topL=l(0, 0, 0), topR=r(R[3], 0)))]


def _kat(*parca):
    """Anahtar listelerini zamana göre birleştirir"""
    c = {}
    for q in parca:
        for t, p in q: c.setdefault(round(t, 4), {}).update(p)
    return sorted(c.items())


def yatay(G):
    """Sağ omzun gerisinden sola, omuz boyunda biçer: kol ile namlu omzun çevresinde tek çizgi gibi döner"""
    return _kat([(0, G),
        (.13, dict(kalca=(.020, -.040, -.060), pelvis=(1, 2, -30), spine=(1, 1, -7), spine2=(1, 1, -8), neck=(0, 0, 16), head=(0, 0, 17), elR=(.420, .010, 1.360), dirsekR=(.8, -.3, -.6), b=(-50, 72), elL=(-.040, .400, 1.160), kalkan=(-.35, 1, *KLK))),
        (.31, dict(kalca=(.045, -.105, -.110), pelvis=(4, 4, -50), spine=(3, 3, -14), spine2=(3, 3, -16), neck=(-1, -2, 28), head=(-2, -3, 33), elR=(.390, -.340, 1.520), dirsekR=(.9, -.1, -.6), b=(-158, 40), elL=(-.030, .420, 1.200), dirsekL=(-1, .1, -.5), kalkan=(-.30, 1, *KLK), cape=(-10, 0, -8))),
        (.40, dict(kalca=(.020, .030, -.120), pelvis=(-2, 1, -16), spine=(1, 0, -16), spine2=(1, 0, -19), neck=(1, 0, 22), head=(0, 0, 25), kol=(-104, 18, .45), dirsekR=(.5, .3, -.9), b=(-152, 22), elL=(-.200, .310, 1.130), dirsekL=(-1, -.3, -.5), kalkan=(-.8, .7, *KLK))),
        (.45, dict(pelvis=(-5, 0, 7), spine=(-3, 0, -5), spine2=(-3, 0, -8), kol=(-60, 5, .50), dirsekR=(.4, .1, -1), b=(-100, 7))),
        (.50, dict(kalca=(-.010, .155, -.130), pelvis=(-9, -1, 23), spine=(-5, 0, 8), spine2=(-5, 0, 9), neck=(7, 0, -16), head=(6, 0, -20), kol=(-4, -10, .50), dirsekR=(.6, -.1, -.9), b=(-34, 0), elL=(-.390, .090, 1.050), dirsekL=(-.8, -1, -.3), kalkan=(-1, .2, .05, .10, .05, 1), cape=(-20, 0, 6))),
        (.545, dict(kol=(32, -14, .49), dirsekR=(.8, .1, -.7), b=(28, -4))),
        (.62, dict(kalca=(-.020, .165, -.125), pelvis=(-9, -2, 34), spine=(-6, 0, 14), spine2=(-6, 0, 16), neck=(8, 0, -28), head=(7, 0, -33), kol=(64, -16, .43), dirsekR=(.8, .4, -.6), b=(94, 0), cape=(-12, 0, 14))),
        (.72, dict(kalca=(-.015, .135, -.110), pelvis=(-7, -1, 31), spine=(-5, 0, 12), spine2=(-5, 0, 14), kol=(70, -20, .38), b=(110, 12))),
        (.85, dict(kalca=(0, .060, -.070), pelvis=(-3, 0, 0), spine=(-4, 0, 1), spine2=(-4, 0, 1), neck=(4, 0, -1), head=(4, 0, -1), elR=(.120, .360, 1.130), dirsekR=(.7, -.3, -.8), b=(66, 52), elL=(-.180, .270, 1.080), kalkan=(-.8, .6, *KLK), cape=(-5, 0, 2))), (1, G)], _adimli(G, .15))


def yarma(G):
    """Tepeden iner: beden uzayıp arkaya yaylanır, bütün ağırlık çeliğin üstüne çöker"""
    return _kat([(0, G),
        (.13, dict(kalca=(.010, -.035, -.035), pelvis=(2, 1, -24), spine=(3, 0, -6), spine2=(4, 0, -7), neck=(-2, 0, 15), head=(-2, 0, 17), elR=(.350, .100, 1.520), dirsekR=(.9, .3, -.6), b=(5, 98), elL=(-.090, .400, 1.170), kalkan=(-.45, 1, *KLK))),
        (.31, dict(kalca=(.025, -.090, -.032), pelvis=(7, 2, -32), spine=(8, 1, -9), spine2=(10, 1, -11), neck=(-8, 0, 21), head=(-10, 0, 24), elR=(.230, -.220, 1.790), dirsekR=(.6, .9, .1), b=(9, 208), elL=(-.090, .420, 1.260), dirsekL=(-1, 0, -.5), kalkan=(-.4, 1, .05, .06, -.15, 1), cape=(-16, 0, -4))),
        (.40, dict(kalca=(.010, .030, -.050), pelvis=(-4, 1, -14), spine=(3, 0, -7), spine2=(6, 0, -8), neck=(-3, 0, 13), head=(-4, 0, 15), kol=(-16, 72, .49), dirsekR=(.5, .9, -.2), b=(6, 186), elL=(-.210, .320, 1.140), dirsekL=(-1, -.3, -.5))),
        (.45, dict(pelvis=(-12, 0, -2), spine=(-5, 0, -1), spine2=(-4, 0, -1), kol=(-4, 50, .50), dirsekR=(.4, .6, -.8), b=(3, 116))),
        (.50, dict(kalca=(0, .165, -.150), pelvis=(-19, 0, 7), spine=(-12, 0, 3), spine2=(-12, 0, 4), neck=(14, 0, -5), head=(14, 0, -7), kol=(0, 6, .49), dirsekR=(.35, 0, -1), b=(0, 42), elL=(-.370, .130, 1.010), dirsekL=(-.8, -1, -.2), kalkan=(-1, .35, .05, .10, .05, 1), cape=(-30, 0, 0))),
        (.55, dict(kol=(4, -34, .47), dirsekR=(.35, -.7, -.7), b=(-1, -6))),
        (.62, dict(kalca=(0, .180, -.195), pelvis=(-24, 0, 11), spine=(-15, 0, 4), spine2=(-14, 0, 5), neck=(19, 0, -8), head=(18, 0, -10), kol=(12, -62, .43), dirsekR=(.4, -1, -.2), b=(-4, -34), cape=(-22, 0, 0))),
        (.74, dict(kalca=(0, .160, -.175), pelvis=(-21, 0, 9), spine=(-13, 0, 3), spine2=(-12, 0, 4), kol=(14, -62, .41), b=(-6, -28))),
        (.87, dict(kalca=(0, .070, -.090), pelvis=(-8, 0, -8), spine=(-6, 0, -1), spine2=(-6, 0, -1), neck=(8, 0, 4), head=(8, 0, 5), elR=(.260, .330, 1.050), dirsekR=(.6, -.6, -.9), b=(0, 34), elL=(-.160, .280, 1.080), kalkan=(-.75, .7, *KLK), cape=(-6, 0, 0))), (1, G)], _adimli(G, .17, (46, -20)))


def saplama(G):
    """Kalçaya çekilen kılıç, uzun hamleyle dümdüz ileri: ön kol namlunun altından iter"""
    return _kat([(0, G),
        (.13, dict(kalca=(.030, -.050, -.080), pelvis=(1, 1, -34), spine=(1, 1, -8), spine2=(1, 1, -9), neck=(0, 0, 18), head=(0, 0, 20), elR=(.360, -.060, 1.130), dirsekR=(.6, -1, -.1), b=(6, 26), elL=(-.030, .420, 1.180), kalkan=(-.3, 1, *KLK))),
        (.31, dict(kalca=(.050, -.120, -.150), pelvis=(2, 3, -54), spine=(1, 2, -14), spine2=(1, 2, -16), neck=(1, -2, 30), head=(1, -3, 36), elR=(.310, -.380, 1.020), dirsekR=(.5, -1, .2), b=(3, 6), elL=(-.030, .450, 1.230), dirsekL=(-1, .1, -.5), kalkan=(-.25, 1, *KLK), cape=(-8, 0, -8))),
        (.40, dict(kalca=(.030, .050, -.160), pelvis=(-5, 0, -18), spine=(-1, 0, -10), spine2=(-1, 0, -11), neck=(3, 0, 18), head=(3, 0, 20), elR=(.330, -.060, .990), dirsekR=(.5, -1, 0), b=(3, 5), elL=(-.200, .340, 1.140), dirsekL=(-1, -.3, -.5), kalkan=(-.7, .8, *KLK))),
        (.45, dict(kalca=(.010, .160, -.165), pelvis=(-10, 0, 12), spine=(-5, 0, 2), spine2=(-5, 0, 2), elR=(.285, .405, .990), dirsekR=(.5, -1, -.3), b=(2, 5))),
        (.50, dict(kalca=(0, .255, -.170), pelvis=(-14, 0, 30), spine=(-8, 0, 11), spine2=(-8, 0, 12), neck=(11, 0, -23), head=(11, 0, -27), kol=(-9, -14, .47), dirsekR=(.4, -.3, -1), b=(0, 6), elL=(-.410, .100, 1.050), dirsekL=(-.8, -1, -.2), kalkan=(-1, .1, .05, .12, .05, 1), cape=(-28, 0, 4))),
        (.545, dict(kalca=(0, .275, -.175), pelvis=(-15, 0, 33), spine=(-8, 0, 12), spine2=(-9, 0, 13), kol=(-7, -14, .52), b=(0, 6))),
        (.64, dict(kalca=(0, .265, -.170), kol=(-8, -15, .51), b=(0, 6), cape=(-14, 0, 4))),
        (.76, dict(kalca=(.010, .150, -.125), pelvis=(-8, 0, 8), spine=(-5, 0, 3), spine2=(-5, 0, 3), neck=(6, 0, -6), head=(6, 0, -8), elR=(.260, .470, 1.020), dirsekR=(.5, -.8, -.4), b=(3, 16))),
        (.87, dict(kalca=(.005, .060, -.075), pelvis=(-3, 0, -12), spine=(-4, 0, -2), spine2=(-4, 0, -2), neck=(4, 0, 7), head=(4, 0, 8), elR=(.340, .180, 1.130), b=(8, 42), elL=(-.120, .320, 1.090), kalkan=(-.6, .9, *KLK), cape=(-6, 0, 0))), (1, G)], _adimli(G, .30, (54, -14), don=(.70, .88), z=.05))


# ================================================================ itilirken vuruş: gövde ve kollar yerinde vuruşunkidir, ayaklar itilen yöne ikişer kısa adım atar
YANLAR = {'f': (0, 1), 'b': (0, -1), 'l': (-1, 0), 'r': (1, 0)}
ITIS = 1.0 * 1.75                   # klip m/sn (oyunun 1 metresi 1,75): klibin varsaydığı kayma. Motor yerinde vuruşla kayma hızı oranında karıştırır, basan ayak her hızda yerinde kalır
ADIM_AN = {'R': ((.10, .24), (.56, .70)), 'L': ((.31, .465), (.76, .90))}          # havadaki aralıklar; sol ayağınkiler vuruşun kendi hamlesi ve dönüşüdür


def pay(D, t, W):
    """Gövdenin altındaki ayağın yeri: D bir klipte alınan yol, W ayağın havadaki aralıkları → (itilen yana kayma, kalkış 0..1)"""
    n = len(W)
    for i, (a, b) in enumerate(W):
        once, ote = W[i - 1][1] - (i == 0), W[(i + 1) % n][0] + (i == n - 1)          # bu adımdan önceki basışın başı, sonraki basışın sonu
        for u in (t, t + 1):
            if a <= u < b: q = (u - a) / (b - a); k = ss(.05, .95, q); return D * ((ote - b) / 2 * k - (a - once) / 2 * (1 - k)), math.sin(math.pi * q)
            if b <= u < ote: return D * ((ote + b) / 2 - u), 0
    return 0, 0


def adimda(f, yon, dur, hiz=ITIS):
    """f: yerinde vuruş. İki ayak da basarken gövdenin altından geriye kayar, sırası gelince itilen yana atılır"""
    D = hiz * dur; yx, yy = YANLAR[yon]
    def h(u):
        p = f(u); t = u % 1
        for k in 'RL': o, z = pay(D, t, ADIM_AN[k]); p['ayak' + k] = np.asarray(p['ayak' + k], float) + (yx * o, yy * o, z * (.13 if k == 'R' else .08))
        return p
    return h


# ================================================================ koşarken savuruş: bacaklar koşuyu sürdürür, sol ayak basarken çelik iner
def kosarken(f, kat=1.0):
    import klipler as KL
    t0 = f(0); uc = {k: t0[k] for k in ('elR', 'dirsekR', 'elL', 'dirsekL', 'kalkan')}; uc.update(b=_aci(t0['silahR']), **{k: (0, 0, 0) for k in ('pelvis', 'spine', 'spine2', 'neck', 'head')}); w = lambda *a: tuple(q * kat for q in a)
    g = Kol([(0, uc),
        (.15, dict(spine=w(1, 0, -6), spine2=w(2, 0, -8), neck=w(0, 0, 6), head=w(0, 0, 7), kol=(-78, 24, .36), dirsekR=(.8, -.4, -.4), b=(-70, 76))),
        (.31, dict(pelvis=w(2, 0, -8), spine=w(3, 0, -15), spine2=w(4, 0, -18), neck=w(-3, 0, 18), head=w(-4, 0, 21), kol=(-100, 48, .43), dirsekR=(.9, .2, -.4), b=(-160, 46), elL=(-.090, .440, 1.230), dirsekL=(-1, .1, -.5), kalkan=(-.35, 1, *KLK))),
        (.40, dict(spine=w(1, 0, -13), spine2=w(1, 0, -16), kol=(-100, 30, .47), dirsekR=(.6, .3, -.8), b=(-150, 32), elL=(-.170, .360, 1.170), kalkan=(-.7, .8, *KLK))),
        (.455, dict(kol=(-54, 8, .50), dirsekR=(.4, .1, -1), b=(-96, 14))),
        (.50, dict(pelvis=w(-3, 0, 6), spine=w(-6, 0, 10), spine2=w(-6, 0, 14), neck=w(8, 0, -14), head=w(7, 0, -16), kol=(-2, -12, .50), dirsekR=(.6, -.1, -.9), b=(-34, -2), elL=(-.350, .160, 1.120), dirsekL=(-1, -.5, -.4), kalkan=(-1, .35, *KLK))),
        (.545, dict(kol=(30, -24, .49), dirsekR=(.7, 0, -.8), b=(26, -12))),
        (.62, dict(pelvis=w(-3, 0, 8), spine=w(-7, 0, 15), spine2=w(-7, 0, 19), neck=w(9, 0, -21), head=w(8, 0, -24), kol=(58, -34, .43), dirsekR=(.8, .2, -.7), b=(84, -14))),
        (.72, dict(kol=(56, -36, .38), b=(88, 4))),
        (.86, dict(pelvis=w(0, 0, 1), spine=w(-1, 0, 3), spine2=w(-1, 0, 4), neck=w(1, 0, -4), head=w(1, 0, -4), kol=(4, -34, .30), dirsekR=(.7, -.7, -.5), b=(40, 44))), (1, uc)], taban=lambda u: f(u % 1))
    def h(u):
        p = g(u); m = ss(0, .20, u) * (1 - ss(.82, 1, u)); b = f(u % 1)
        for k in 'RL':
            if 'cl' + k in b: p['cl' + k] = np.asarray(b['cl' + k], float) * (1 - m) + np.asarray(KL._kopruk({q: v for q, v in p.items() if q != 'cl' + k}, k), float) * m
        return p
    return h


# ================================================================ karşılama, gard, yara
def karsila(G, kat=1.0):
    """Darbe kalkana biner: diz çöker, omuz kalkanın arkasına girer, sonra iter ve gardına döner"""
    R, L = G['topR'], G['topL']
    return [(0, G), (.13, dict(kalca=(0, .010, -.085), pelvis=(-4, 0, -28), spine=(-5, 0, -6), spine2=(-6, 0, -6), neck=(3, 0, 16), head=(1, 0, 18), elL=(-.050, .470, 1.290), dirsekL=(-1, .1, -.6), kalkan=(-.20, 1, .02, .06, -.02, 1), elR=(.370, .020, 1.200), b=(-6, 68))),
            (.30, dict(kalca=(.020, -.090 * kat, -.185 * kat), pelvis=(3, 1, -34), spine=(-5, 1, -8), spine2=(-9, 1, -8), neck=(-3, 0, 20), head=(-10, 0, 24), elL=(-.090, .315, 1.215), dirsekL=(-1, -.2, -.6), kalkan=(-.28, 1, .22, .06, -.22, 1), elR=(.420, -.110, 1.120), b=(-26, 60), topR=(*R[:3], R[3] - 3, 7), cape=(-4, 0, 0))),
            (.40, dict(kalca=(.018, -.080 * kat, -.175 * kat))),
            (.62, dict(kalca=(.002, .040, -.095), pelvis=(-5, 0, -22), spine=(-6, 0, -4), spine2=(-6, 0, -4), neck=(5, 0, 12), head=(4, 0, 14), elL=(-.030, .455, 1.230), kalkan=(-.25, 1, .02, .06, -.02, 1), elR=(.360, .060, 1.190), b=(2, 66), topR=(*R[:4], 0), cape=(-9, 0, 0))), (1, G)]


def gard(G):
    """Kalkan önde, dizler yaylı: ağırlık ön ayakla arka ayak arasında gidip gelir, hafifleyen topuk kalkar, kalkan bir kez yoklar, namlu ucu küçük daire çizer"""
    s_, c_ = (lambda a: math.sin(a * 2 * math.pi)), (lambda a: math.cos(a * 2 * math.pi)); R, L = G['topR'], G['topL']
    def f(u):
        n, c, m = s_(u), c_(u), max(0, s_(u - .30)) ** 3; p = {k: v for k, v in G.items() if k not in ('topR', 'topL', 'b')}
        p.update(kalca=(.024 * n, .004 + .052 * c, -.102 - .020 * s_(2 * u + .1) - .020 * m), pelvis=(-3 - 3.5 * c, 2 * n, -28 + 4 * n + 5 * m), spine=(-5 - 2 * c_(u - .05), -.8 * n, -4 + 2 * m), spine2=(-6 - 3 * c_(u - .08) - 4 * m, -1.2 * n, -5 + 4 * m), neck=(5 + 2 * c, 0, 15 - n), head=(4 + 3 * c_(u - .06) + 2 * m, 0, 18 - 3 * n), cape=(-8 - 5 * c_(u - .16), 2.5 * s_(u - .12), 0),
                 elL=np.array([-.070, .420, 1.215]) + (.014 * n, .045 * c_(u - .04) + .075 * m, .020 * s_(2 * u) + .045 * m), dirsekL=(-1, 0, -.55), kalkan=(-.30, 1, .05 - .06 * m, .06, -.05, 1), elR=np.array([.360, .030, 1.290]) + (.014 * n, .040 * c_(u - .08), .026 * s_(u - .12)), dirsekR=(.75, -.65, -.6), silahR=_namlu((6 + 10 * s_(u - .1), 58 + 9 * c_(u - .16))))
        for k, t, y in (('R', R, max(0, c) ** 2 * 9), ('L', L, max(0, -c) ** 2 * 8)): p['ayak' + k], p['taban' + k], p['toe' + k] = _ayak((*t[:4], y), 1 if k == 'R' else -1)
        return p
    return f


def yara(t, yan, kat=1.0):
    """yan −1: sol omuzdan, +1: sağ omuzdan vurulur. Omuz geri burulur, baş geriden gelir, diz boşalır; ayaklar yerinde. t: gard ya da okçunun duruşu"""
    kat_ = lambda k, *v: tuple(np.asarray(t[k], float) + np.array(v) * kat); o = -yan; kilic = 'silahR' in t
    E = lambda r, l: dict(elR=kat_('elR', *r), elL=kat_('elL', *l)); R, L = t['topR'], t['topL']
    B = dict(kalca=kat_('kalca', .034 * o, -.085, -.068), pelvis=kat_('pelvis', 9, 6 * o, 13 * o), spine=kat_('spine', 8, 5 * o, 8 * o), spine2=kat_('spine2', 10, 6 * o, 10 * o), neck=kat_('neck', 2, 4 * o, -8 * o), head=kat_('head', 8, 9 * o, -12 * o), topR=(*R[:4], 0), topL=(*L[:4], 0), cape=(-14, 0, 4 * o),
             **(E((.05, -.04, .08), (-.20, -.13, .08)) if yan < 0 else E((.13, -.16, .02), (-.02, -.06 if kilic else -.12, -.06))))
    if kilic: v = np.asarray(t['silahR'], float); B['silahR'] = tuple(v + np.array([.30, -.25, .05] if yan > 0 else [.05, -.20, .10]) * kat)
    O = dict(neck=kat_('neck', -6, 2 * o, 2 * o), head=kat_('head', -10, 3 * o, 4 * o), topL=(*L[:4], 12) if yan < 0 else (*L[:4], 8))
    return [(0, t), (.12, O), (.30, B), (.46, {k: tuple(np.asarray(v, float) * .72 + np.asarray(t[k], float) * .28) for k, v in B.items() if k[:3] != 'top'}), (.72, dict(kalca=kat_('kalca', 0, .018, -.022), pelvis=kat_('pelvis', -3, 0, 0), spine=kat_('spine', -3, 0, 0), spine2=kat_('spine2', -3, 0, 0), head=kat_('head', 2, 0, 0))), (1, t)]


def nara(t):
    """Savaş narası: diz kırar, göğsünü açıp kılıcını göğe diker, üç kez sarsar; namlu yüzün önünden değil yandan geçer"""
    g = {k: v for k, v in t.items() if k[:4] not in ('ayak', 'taba') and k != 'silahR'}; g.update(b=_aci(t['silahR']), topR=_tarak(t['ayakR'], t['tabanR'], 1), topL=_tarak(t['ayakL'], t['tabanL'], -1)); R, L = g['topR'], g['topL']
    yan = dict(elR=(.430, .130, 1.230), dirsekR=(.8, -.7, -.3), b=(-46, 36)); sar = lambda dz, e: dict(elR=(.310, .040 + dz * .5, 1.850 + dz), head=(16 + e, 0, 3), spine2=(11 + e * .6, 0, 2), kalca=(0, .025, -.030 + dz * .35), b=(-6, 92 - e * 1.5), elL=(-.470, .120 + dz, 1.260 + dz))
    return [(0, g), (.15, dict(kalca=(0, -.020, -.115), pelvis=(-8, 0, -11), spine=(-8, 0, -4), spine2=(-9, 0, -4), neck=(-4, 0, 6), head=(-11, 0, 8), elL=(-.260, .330, 1.080), **yan)),
            (.34, dict(pelvis=(4, 0, -5), spine=(8, 0, 0), neck=(9, 0, 3), dirsekR=(1, .1, -.2), dirsekL=(-1, -.5, -.2), kalkan=(-.9, .55, *KLK), topR=(*R[:4], 14), cape=(-14, 0, 0), **sar(.010, 1))),
            *[(u, sar(z, e)) for u, z, e in ((.43, -.055, 4), (.51, .012, 0), (.59, -.050, 4), (.67, .010, 0), (.74, -.030, 2))],
            (.87, dict(kalca=(0, 0, -.040), pelvis=(-3, 0, -8), spine=(-1, 0, 0), spine2=(-1, 0, 0), neck=(1, 0, 4), head=(1, 0, 5), elL=(-.260, .270, 1.100), dirsekL=(-1, -.4, -.4), topR=(*R[:4], 0), cape=(-6, 0, 0), **yan)), (1, g)]


# ================================================================ okçu: okluktan ok → kirişe → çekiş (.434 tam gerili) → bırak (.70)
def ok_at(YB):
    R, L = _tarak(YB['ayakR'], YB['tabanR'], 1), _tarak(YB['ayakL'], YB['tabanL'], -1); Y = {k: v for k, v in YB.items() if k[:4] not in ('ayak', 'taba', 'kiri') and k != 'ok'}; Y.update(topR=R, topL=L); r = lambda k, y=0: (*R[:3], R[3] + y, k); l = lambda k: (*L[:4], k)
    return [(0, Y),
        (.12, dict(kalca=(.022, -.012, -.040), pelvis=(1, 3, -38), spine=(0, 3, -9), spine2=(-1, 4, -10), neck=(-3, 2, 20), head=(-8, 3, 16), elL=(-.110, .470, 1.180), elR=(.255, -.070, 1.030), dirsekR=(.7, -.9, .2), topL=l(8))),
        (.26, dict(kalca=(.004, .012, -.038), pelvis=(-3, 0, -36), spine=(-2, 0, -9), spine2=(-3, 0, -6), neck=(2, 2, 24), head=(1, 3, 25), elL=(-.050, .560, 1.410), dirsekL=(-.9, -.1, -.5), silahL=(.06, .10, 1), elR=(.035, .435, 1.380), dirsekR=(.8, -.5, -.4), topL=l(0))),
        (.30, dict(pelvis=(-3, 0, -38), spine=(-1, 0, -11), spine2=(-2, 0, -8), elL=(-.050, .575, 1.440), silahL=(.06, .05, 1), elR=(.030, .440, 1.415), dirsekR=(.85, -.5, -.15))),
        (.434, dict(kalca=(0, -.034, -.052), pelvis=(1, 0, -48), spine=(2, -1, -17), spine2=(3, -1, -18), neck=(-1, 5, 40), head=(-2, 6, 42), elL=(-.050, .608, 1.452), elR=(.106, .070, 1.527), dirsekR=(.80, -.95, .16), topR=r(0, -4), cape=(-6, 0, -4))),
        (.66, dict(spine2=(4, -1, -19.5), elR=(.110, .058, 1.529), dirsekR=(.78, -1, .18))), (.70, dict(elL=(-.050, .610, 1.452), silahL=(.06, .05, 1), elR=(.111, .055, 1.529), dirsekR=(.78, -1, .18))),
        (.735, dict(kalca=(0, -.012, -.046), pelvis=(-1, 0, -45), spine=(0, 0, -17), spine2=(0, -1, -22), neck=(1, 3, 40), head=(1, 3, 41), elL=(-.075, .628, 1.470), silahL=(.05, .24, .97), elR=(.198, -.075, 1.505), dirsekR=(.8, -1, .08), cape=(-14, 0, -6))),
        (.79, dict(kalca=(0, .010, -.044), elL=(-.070, .600, 1.400), silahL=(.04, .44, .90), elR=(.285, -.190, 1.400), dirsekR=(.8, -.9, -.3), topR=r(8, -2))),
        (.87, dict(kalca=(0, .010, -.040), pelvis=(-1, 0, -38), spine=(-1, 0, -11), spine2=(-1, 0, -12), neck=(1, 0, 27), head=(0, 1, 30), elL=(-.105, .520, 1.260), silahL=(.08, .38, .92), elR=(.265, -.020, 1.200), topR=r(0), cape=(-6, 0, 0))), (1, Y)]


# ================================================================ ölüm: diz çözülür, gövde ağırlığıyla iner, silah kolu en son düşer, yerde küçük bir oturma. Pozlar yere göre yazılır (art/_tmp/anim8/2/yer.py)
def sirt(G):
    """Göğsünden vurulur: arka ayağına çöker, tutunamaz, kalçasının üstüne ve sırtüstü serilir"""
    return [(0, G),
        (.08, dict(kalca=(0, -.055, -.050), pelvis=(7, 1, -14), spine=(8, 1, -4), spine2=(10, 1, -4), neck=(-9, 0, 8), head=(-14, 1, 10), elR=(.430, .160, 1.390), dirsekR=(.8, -.5, -.4), b=(-24, 66), elL=(-.380, .260, 1.290), dirsekL=(-1, -.4, -.3), kalkan=(-.9, .5, .1, .1, .1, 1), tabanL=(8, 2))),
        (.20, dict(kalca=(.010, -.180, -.130), pelvis=(16, 2, -10), spine=(10, 1, -2), spine2=(11, 1, 0), neck=(4, 0, 6), head=(8, 2, 8), elR=(.560, .040, 1.420), b=(-60, 58), elL=(-.510, .080, 1.300), kalkan=(-1, .1, .2, .2, .3, 1), ayakR=(.200, -.290, .150), tabanR=(-16, -40), toeR=10, ayakL=(-.120, .235, .100), tabanL=(20, 4), dizL=(-.25, 1, .3))),
        (.30, dict(kalca=(.015, -.300, -.260), pelvis=(27, 3, -8), spine=(9, 1, 0), spine2=(9, 1, 2), neck=(-6, 0, 6), head=(-8, 2, 8), elR=(.600, -.080, 1.230), dirsekR=(.7, -.4, -.5), b=(-74, 38), elL=(-.560, -.020, 1.130), kalkan=(-1, .1, .35, .2, .4, 1), ayakR=(.205, -.400, .085), tabanR=(0, -38), toeR=0, ayakL=(-.125, .285, .115), tabanL=(30, 8), dizR=(.5, 1, .3))),
        (.46, dict(kalca=(.010, -.460, -.560), pelvis=(50, 4, -4), spine=(4, 1, 2), spine2=(3, 2, 3), neck=(-10, 0, 6), head=(-14, 3, 8), elR=(.670, -.330, .760), dirsekR=(.6, -.3, -.5), b=(-80, 20), elL=(-.590, -.230, .700), kalkan=(-.6, .1, .8, .2, .7, .6), ayakR=(.225, -.250, .090), tabanR=(18, -36), ayakL=(-.140, .270, .110), tabanL=(44, 16), dizL=(-.5, .6, .9), cape=(16, 0, 0))),
        (.57, dict(kalca=(.005, -.550, -.755), pelvis=(72, 4, -1), spine=(2, 2, 3), spine2=(1, 2, 3), neck=(-14, 0, 8), head=(-18, 4, 10), elR=(.700, -.620, .330), b=(-86, 8), elL=(-.640, -.500, .330), kalkan=(-.25, .05, 1, .3, .9, .2), ayakR=(.245, .020, .140), tabanR=(52, -34), ayakL=(-.145, .130, .160), tabanL=(56, 22), dizR=(.5, .3, 1), dizL=(-.55, .1, 1))),
        (.64, dict(kalca=(0, -.560, -.768), pelvis=(85, 4, 0), spine=(2, 2, 3), spine2=(2, 2, 3), neck=(2, 0, 12), head=(4, 6, 15), elR=(.700, -.760, .120), dirsekR=(.6, -.2, .1), b=(-92, 0), elL=(-.640, -.620, .130), dirsekL=(-1, -.2, .0), kalkan=(-.12, .02, 1, .3, .95, .05), ayakR=(.250, .180, .170), tabanR=(66, -34), ayakL=(-.145, .080, .150), tabanL=(62, 25))),
        (.66, dict(cape=(8, 0, 0))), (.71, dict(kalca=(0, -.560, -.748), pelvis=(81, 4, 0), neck=(-2, 0, 15), head=(-8, 8, 19), elR=(.690, -.800, .140), b=(-94, 2), ayakR=(.255, .260, .185), tabanR=(72, -34))),
        (.82, dict(kalca=(0, -.560, -.768), pelvis=(85, 4, 0), neck=(2, 0, 17), head=(2, 9, 24), elR=(.690, -.810, .115), b=(-96, 0), elL=(-.640, -.640, .115), ayakR=(.265, .320, .150), tabanR=(76, -34), ayakL=(-.150, .110, .140), tabanL=(66, 28), dizL=(-.7, .1, .8))), (1, {})]


def yana(G):
    """Yandan vurulur: burulur, sağ dizi boşalır, omzunun üstüne sağ yanına devrilir"""
    return [(0, G),
        (.09, dict(kalca=(.035, -.010, -.060), pelvis=(2, 8, -24), spine=(2, 8, -8), spine2=(2, 10, -10), neck=(-2, -8, 10), head=(-4, -10, 12), elR=(.450, .210, 1.300), dirsekR=(.8, -.6, -.4), b=(-30, 50), elL=(-.330, .270, 1.330), dirsekL=(-1, -.2, -.4), kalkan=(-.8, .6, .1, .1, .1, 1))),
        (.28, dict(kalca=(.150, -.010, -.220), pelvis=(-4, 25, -34), spine=(-3, 9, -8), spine2=(-3, 9, -8), neck=(0, 6, 8), head=(-2, 10, 10), elR=(.640, .240, .930), dirsekR=(-.1, -.6, -1), b=(-46, 14), elL=(-.170, .340, 1.330), dirsekL=(-1, -.1, .2), kalkan=(-.7, .6, .4, .1, .2, 1), ayakL=(-.150, .240, .110), tabanL=(16, 0), ayakR=(.180, -.200, .085), tabanR=(0, -44), dizR=(.5, 1, .1))),
        (.44, dict(kalca=(.300, .000, -.510), pelvis=(-6, 52, -40), spine=(-2, 6, 2), spine2=(-2, 4, 6), elR=(.860, .300, .460), dirsekR=(-.4, -.2, -1), b=(-56, 4), elL=(.110, .430, 1.060), dirsekL=(-.5, .1, 1), kalkan=(-.2, .5, .8, .3, .2, .9), ayakR=(.080, -.130, .090), tabanR=(8, -46), ayakL=(-.150, .240, .140), tabanL=(28, -8), dizR=(.6, .9, .3), cape=(4, 8, 28))),
        (.57, dict(kalca=(.420, .015, -.735), pelvis=(-6, 74, -44), spine=(-5, -2, 14), spine2=(-5, -4, 20), neck=(-3, -4, 4), head=(-6, -6, 4), elR=(1.030, .360, .180), dirsekR=(-1, .3, -.2), b=(-60, 0), elL=(.480, .560, .660), dirsekL=(.2, .3, 1), kalkan=(.25, .4, .85, .5, .3, .5), ayakR=(-.070, .050, .100), tabanR=(20, -50), ayakL=(-.165, .260, .190), tabanL=(44, -26), dizR=(.7, .75, .3), dizL=(.4, 1, .5), cape=(11, 18, 52))),
        (.65, dict(kalca=(.430, .020, -.755), pelvis=(-8, 82, -44), neck=(-3, -6, 4), head=(-8, -9, 6), elR=(1.060, .375, .115), elL=(.640, .660, .330), kalkan=(.15, .1, 1, .8, .3, .1), ayakR=(-.120, .110, .110), tabanR=(26, -52), ayakL=(-.175, .300, .160), tabanL=(50, -30))),
        (.72, dict(kalca=(.430, .020, -.736), pelvis=(-8, 78, -44), elR=(1.060, .380, .135))),
        (.83, dict(kalca=(.430, .020, -.755), pelvis=(-12, 83, -44), neck=(-4, -5, 4), head=(-10, -8, 6), elR=(1.060, .385, .105), elL=(.680, .700, .230), kalkan=(.10, .06, 1, .8, .3, .1), ayakR=(-.130, .120, .105), ayakL=(-.175, .305, .140))), (1, {})]


def yuzustu(G):
    """Arkadan vurulur: göğsü öne fırlar, ön ayağıyla yetişmeye çalışır, dizleri çözülür, yüzüstü serilir"""
    return [(0, G),
        (.09, dict(kalca=(0, .075, -.060), pelvis=(5, 0, -14), spine=(9, 0, -4), spine2=(12, 0, -3), neck=(9, 0, 5), head=(14, 0, 6), elR=(.440, -.030, 1.330), dirsekR=(.8, -.7, -.2), b=(-30, 60), elL=(-.400, .060, 1.220), dirsekL=(-1, -.7, -.2), kalkan=(-1, .2, .1, .1, .1, 1), cape=(-26, 0, 0))),
        (.17, dict(kalca=(.005, .180, -.110), pelvis=(-8, 1, -10), spine=(2, 0, -2), spine2=(4, 0, -1), ayakR=(.180, .000, .170), tabanR=(-34, -26), toeR=10)),
        (.27, dict(kalca=(.010, .340, -.210), pelvis=(-24, 2, -6), spine=(-4, 0, 0), spine2=(-3, 0, 2), neck=(8, 0, 2), head=(13, 0, 2), elR=(.440, .580, 1.060), dirsekR=(.8, -.5, -.4), b=(-34, 10), elL=(-.410, .560, 1.040), kalkan=(-.8, .6, .1, .2, .2, 1), ayakR=(.170, .270, .085), tabanR=(0, -16), toeR=0, ayakL=(-.115, .235, .110), tabanL=(-24, 2), toeL=22, cape=(-16, 0, 0))),
        (.42, dict(kalca=(.010, .530, -.500), pelvis=(-48, 3, -2), spine=(-6, 0, 2), spine2=(-4, 0, 2), neck=(12, 0, 0), head=(20, 0, -4), elR=(.460, 1.000, .560), dirsekR=(1, -.3, 0), b=(-38, 2), elL=(-.430, 1.000, .540), dirsekL=(-1, -.3, 0), kalkan=(-.5, .3, .8, .3, .8, .4), ayakR=(.170, .215, .125), tabanR=(-36, -14), toeR=34, ayakL=(-.115, .110, .150), tabanL=(-56, 4), toeL=46)),
        (.56, dict(kalca=(0, .660, -.765), pelvis=(-80, 3, 4), spine=(1, 0, 2), spine2=(3, 0, 2), neck=(12, 0, -6), head=(18, 0, -16), elR=(.560, 1.240, .180), dirsekR=(1, -.2, .1), b=(-44, 3), elL=(-.640, 1.150, .200), dirsekL=(-1, -.2, .0), kalkan=(-.05, .02, 1, .3, .95, .05), ayakR=(.170, -.040, .200), tabanR=(-84, -18), toeR=20, ayakL=(-.120, -.150, .180), tabanL=(-100, 10), toeL=14, cape=(-2, 0, 0))),
        (.63, dict(kalca=(0, .665, -.775), pelvis=(-87, 3, 4), spine=(3, 0, 2), neck=(4, 0, -10), head=(4, 0, -26), elR=(.570, 1.260, .145), b=(-46, 3), elL=(-.680, 1.160, .150), ayakR=(.170, -.120, .240), tabanR=(-108, -20), toeR=6, ayakL=(-.120, -.200, .150), tabanL=(-122, 12), toeL=0)),
        (.70, dict(kalca=(0, .665, -.758), pelvis=(-84, 3, 4), elR=(.570, 1.265, .155), ayakR=(.172, -.150, .225))),
        (.82, dict(kalca=(0, .665, -.775), pelvis=(-87, 3, 4), neck=(3, 0, -14), head=(2, 0, -34), elR=(.570, 1.265, .135), ayakR=(.175, -.170, .130), tabanR=(-130, -24), toeR=0, ayakL=(-.125, -.210, .125), tabanL=(-132, 14), toeL=0, cape=(3, 0, 0))), (1, {})]


def cokus(G):
    """Bir an ayakta donar, iki dizinin üstüne iner, silah kolu sarkar, sonra yüzüstü kapaklanır"""
    return [(0, G),
        (.055, dict(kalca=(.020, .010, -.060), pelvis=(2, 3, -18), spine=(2, 5, -4), spine2=(3, 6, -4), neck=(0, 5, 8), head=(-4, 6, 8), elR=(.370, .090, 1.300), b=(-6, 74), elL=(-.180, .310, 1.080), kalkan=(-.7, .7, .05, .10, .05, 1))),
        (.16, dict(kalca=(.028, .015, -.085), pelvis=(1, 2, -14), spine=(1, 4, -2), spine2=(1, 5, 0), neck=(-4, 4, 3), head=(-10, 4, 4), elR=(.420, .150, 1.180), dirsekR=(.8, -.6, -.3), b=(-24, 40), elL=(-.340, .160, .960), dirsekL=(-1, -.6, 0), kalkan=(-1, .25, -.05, .20, .15, 1))),
        (.27, dict(kalca=(.020, .035, -.230), pelvis=(-3, 0, -10), spine=(-4, 2, 0), spine2=(-4, 2, 0), neck=(-8, 0, 0), head=(-12, 0, 2), elR=(.400, .200, .960), dirsekR=(.8, -.7, 0), b=(-28, -8), elL=(-.420, .130, .810), kalkan=(-1, .15, .05, .20, .25, 1), ayakR=(.178, -.205, .100), tabanR=(-14, -42), toeR=14, ayakL=(-.115, .160, .110), tabanL=(-16, 2), toeL=16)),
        (.40, dict(kalca=(.010, .060, -.462), pelvis=(-4, -2, -4), spine=(-9, -3, 0), spine2=(-9, -3, 0), neck=(-12, 0, 0), head=(-18, 0, 2), elR=(.360, .260, .600), b=(-34, -18), elL=(-.430, .200, .620), dirsekL=(-.9, -.8, .1), kalkan=(-1, .1, .2, .1, .4, 1), ayakR=(.150, -.330, .165), tabanR=(-62, -22), toeR=52, ayakL=(-.115, -.270, .165), tabanL=(-62, 6), toeL=52, dizR=(.25, 1, 0), dizL=(-.2, 1, 0))),
        (.455, dict(kalca=(.008, .064, -.448), pelvis=(-5, -2, -3), spine=(-11, -3, 0), spine2=(-10, -3, 0))),
        (.57, dict(kalca=(0, .095, -.466), pelvis=(-10, -3, 0), spine=(-15, -4, 0), spine2=(-13, -4, 0), neck=(-14, 0, 0), head=(-20, 0, 2), elR=(.350, .330, .520), b=(-36, -14), elL=(-.440, .270, .560), kalkan=(-.9, .1, .4, .2, .6, 1), cape=(-4, 0, 0))),
        (.70, dict(kalca=(-.010, .230, -.545), pelvis=(-44, -5, 4), spine=(-12, -4, 2), spine2=(-8, -3, 2), neck=(4, 0, 0), head=(6, 0, 0), elR=(.470, .660, .360), dirsekR=(1, -.4, .1), b=(-41, 2), elL=(-.470, .600, .370), dirsekL=(-1, -.4, .1), kalkan=(-.4, .05, .9, .3, .9, .2), cape=(-10, 0, 0))),
        (.79, dict(kalca=(-.020, .335, -.768), pelvis=(-82, -5, 8), spine=(-2, 0, 4), spine2=(1, 0, 4), neck=(8, 0, -4), head=(8, 0, -14), elR=(.560, .920, .170), dirsekR=(1, -.2, .1), b=(-46, 3), elL=(-.660, .830, .210), dirsekL=(-1, -.2, 0), kalkan=(-.05, .02, 1, .3, .95, .05), ayakR=(.150, -.470, .180), tabanR=(-104, -24), toeR=8, ayakL=(-.120, -.440, .190), tabanL=(-100, 8), toeL=8)),
        (.845, dict(kalca=(-.020, .338, -.755), pelvis=(-80, -5, 8), elR=(.565, .930, .150))),
        (.92, dict(kalca=(-.020, .340, -.773), pelvis=(-85, -5, 8), neck=(4, 0, -8), head=(2, 0, -26), elR=(.565, .930, .130), elL=(-.700, .840, .150), ayakR=(.150, -.490, .130), tabanR=(-130, -24), toeR=0, ayakL=(-.120, -.455, .130), tabanL=(-130, 8), toeL=0, cape=(3, 0, 0))), (1, {})]


def ekle(KLIP):
    import klipler as KL
    G = _gard(KL.D); V = lambda a: dict(f=_tek(a), n=32, dur=.7143, loop=True, hit=.5); T = lambda f, n, dur, **k: dict(f=f, n=n, dur=dur, loop=False, **k); D_ = {k: v for k, v in G.items() if k != 'b'}; D_['silahR'] = _namlu(G['b'])
    S, P, A = KLIP['soldier'], KLIP['paladin'], KLIP['archer']
    S.update(attack=V(yatay(G)), attack2=V(yarma(G)), attack3=V(saplama(G)))
    P.update(attack=V(_agir(yarma(G))), attack2=V(_agir(yatay(G))), attack3=V(_agir(saplama(G))))
    for K_, kat in ((S, 1.0), (P, .8)):
        K_.update(attackrun=T(kosarken(K_['run']['f'], 1 + (1 - kat) * .5), 31, K_['run']['dur'], hit=.5), block=T(_tek(karsila(G, 1.15 if kat == 1 else .95)), 19, .45), guard=dict(f=gard(G), n=32, dur=2.1, loop=True))
        for ad, y in (('hurt', -1), ('hurt2', 1)): f = Savas(yara(D_, y, kat), gec=GEC); K_[ad] = T(f, 18, .30)
    for K_ in (S, P):
        for ad in ('attack', 'attack2', 'attack3'):
            for y in YANLAR: K_[f'{ad}_{y}'] = {**K_[ad], 'f': adimda(K_[ad]['f'], y, K_[ad]['dur']), 'itis': ITIS}
    hY = {**KL.B0, **KL.DUR_YAY}; hY.update(topR=_tarak(hY.pop('ayakR'), hY.pop('tabanR'), 1), topL=_tarak(hY.pop('ayakL'), hY.pop('tabanL'), -1))
    for ad, y in (('hurt', -1), ('hurt2', 1)): A[ad] = T(Savas(yara(hY, y)), 18, .30)
    A['attack'] = dict(f=lambda u, g=Savas(ok_at(KL.YB), gec=dict(cape=.03)): {**g(u), **KL._ok(u)}, n=30, dur=1.0, loop=True, hit=.70)
    for K_ in (S, P): K_['roar'] = T(_tek(nara({**KL.B0, **KL.DUR_KILIC})), 34, 1.35)
    g = {**H, **KL.D, 'b': G['b'], 'toeR': 0, 'toeL': 0}; g.pop('silahR')
    for ad, f, n, dur in (('death', sirt, 34, 1.15), ('death2', cokus, 36, 1.55), ('death3', yana, 34, 1.10), ('death4', yuzustu, 34, 1.10)):
        y = _tek(f(g), don=False); S[ad] = P[ad] = T(y, n, dur); son = (.55, .80, -.24) if ad == 'death3' else (.30, .95, 0)
        A[ad] = T(KL._yaysiz(_tek(_kat(f(g), [(0, dict(silahL=(.10, .30, .94))), (.28, dict(silahL=(.05, .62, .72))), (.60, dict(silahL=son)), (1, {})]), don=False)), n, dur)
