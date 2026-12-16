# Gerçek oranlı (1.80 m) zırhlı askerler ve savaş atı — oyunun modelleri KULLANILMAZ, yalnızca krallık renkleri ortaktır.
# Saf numpy: dinlenme duruşunda ağ + kemik ağırlıkları; duruş = eklem açıları → doğrusal deri giydirme (LBS).
# Eksen: asker +y'ye bakar, z yukarı. Açı işaretleri: kol/bacak x+ = öne, gövde x- = öne eğilme.
import math
import numpy as np

TAU = 2 * math.pi
BONES = ['root', 'pelvis', 'spine', 'chest', 'neck', 'head', 'shR', 'elR', 'wrR', 'shL', 'elL', 'wrL',
         'hipR', 'knR', 'anR', 'hipL', 'knL', 'anL', 'capeU', 'capeL',
         'hb', 'hn', 'hh', 'ht', 'flU', 'flL', 'flH', 'frU', 'frL', 'frH', 'blU', 'blL', 'blH', 'brU', 'brL', 'brH']
BI = {b: i for i, b in enumerate(BONES)}
NB = len(BONES)
PAR = {'root': None, 'pelvis': 'root', 'spine': 'pelvis', 'chest': 'spine', 'neck': 'chest', 'head': 'neck',
       'shR': 'chest', 'elR': 'shR', 'wrR': 'elR', 'shL': 'chest', 'elL': 'shL', 'wrL': 'elL',
       'hipR': 'pelvis', 'knR': 'hipR', 'anR': 'knR', 'hipL': 'pelvis', 'knL': 'hipL', 'anL': 'knL', 'capeU': 'chest', 'capeL': 'capeU',
       'hb': 'root', 'hn': 'hb', 'hh': 'hn', 'ht': 'hb'}
REST = {'root': (0, 0, 0), 'pelvis': (0, 0, .98), 'spine': (0, 0, 1.08), 'chest': (0, -.01, 1.26), 'neck': (0, -.01, 1.50), 'head': (0, .0, 1.59),
        'shR': (.195, -.01, 1.445), 'elR': (.255, -.01, 1.16), 'wrR': (.285, .0, .905), 'shL': (-.195, -.01, 1.445), 'elL': (-.255, -.01, 1.16), 'wrL': (-.285, .0, .905),
        'hipR': (.098, 0, .94), 'knR': (.105, .005, .505), 'anR': (.105, -.01, .085), 'hipL': (-.098, 0, .94), 'knL': (-.105, .005, .505), 'anL': (-.105, -.01, .085),
        'capeU': (0, -.13, 1.44), 'capeL': (0, -.19, .95),
        'hb': (0, 0, 1.30), 'hn': (0, .62, 1.50), 'hh': (0, 1.12, 2.02), 'ht': (0, -.88, 1.50)}
for _l, _x, _y in (('fl', -.17, .56), ('fr', .17, .56), ('bl', -.19, -.66), ('br', .19, -.66)):
    PAR[_l + 'U'], PAR[_l + 'L'], PAR[_l + 'H'] = 'hb', _l + 'U', _l + 'L'
    REST[_l + 'U'], REST[_l + 'L'], REST[_l + 'H'] = (_x, _y, 1.12), (_x, _y + (.02 if _l[0] == 'f' else -.10), .62), (_x, _y + (.02 if _l[0] == 'f' else -.08), .16)
RP = np.array([REST[b] for b in BONES], float)

MATS = ['mail', 'steel', 'cloth', 'leather', 'dark', 'brass', 'wood', 'skin', 'linen', 'hide', 'shield', 'fur', 'flame']
MI = {m: i for i, m in enumerate(MATS)}


def W1(b, n=1):
    w = np.zeros((n, NB))
    w[:, BI[b]] = 1
    return w


def mixw(*kv):
    """[(kemik, ağırlık dizisi), ...] → normalize"""
    n = max(np.size(v) for _, v in kv)
    w = np.zeros((n, NB))
    for b, v in kv:
        w[:, BI[b]] += v
    return w / w.sum(1, keepdims=True)


def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Mesh:
    def __init__(self):
        self.V, self.F, self.M, self.W, self.UV, self.n = [], [], [], [], [], 0

    def add(self, v, f, mat, w, uv=None):
        v = np.asarray(v, float).reshape(-1, 3)
        f = np.asarray(f, int).reshape(-1, 4)
        self.V.append(v)
        self.F.append(f + self.n)
        self.M.append(np.full(len(f), MI[mat]))
        self.W.append(np.repeat(w, len(v), 0) if len(w) == 1 else w)
        self.UV.append(np.full((len(v), 2), -1.0) if uv is None else np.asarray(uv, float))
        self.n += len(v)

    def loft(self, C, A, B, mat, w, seg=14, power=2.0, cap=(True, True), uv=None, fold=None):
        """C: halka merkezleri; A, B: halka eksenleri (yarıçap dahil); w: halka ağırlıkları [n, NB] ya da tek"""
        C, A, B = (np.asarray(x, float).reshape(-1, 3) for x in (C, A, B))
        n = len(C)
        a = np.arange(seg) / seg * TAU
        c, s = np.cos(a), np.sin(a)
        c, s = np.sign(c) * np.abs(c) ** (2 / power), np.sign(s) * np.abs(s) ** (2 / power)
        r = np.ones((n, seg)) if fold is None else fold(a[None, :], np.linspace(0, 1, n)[:, None])
        v = C[:, None] + A[:, None] * (c * r)[..., None] + B[:, None] * (s * r)[..., None]
        ix = np.arange(n * seg).reshape(n, seg)
        j = np.roll(ix, -1, 1)
        f = np.stack([ix[:-1], j[:-1], j[1:], ix[1:]], -1).reshape(-1, 4)
        w = np.repeat(w, n, 0) if len(w) == 1 else w
        wv = np.repeat(w, seg, 0)
        v, vs = v.reshape(-1, 3), []
        for k, on in ((0, cap[0]), (n - 1, cap[1])):
            if on:
                c_i = len(v) + len(vs)
                vs.append((C[k], w[k]))
                r_ = ix[k]
                q = np.stack([np.full(seg, c_i), np.roll(r_, -1) if k == 0 else r_, r_ if k == 0 else np.roll(r_, -1), np.full(seg, c_i)], -1)
                f = np.r_[f, q]
        if vs:
            v = np.r_[v, [a_ for a_, _ in vs]]
            wv = np.r_[wv, [b_ for _, b_ in vs]]
        self.add(v, f, mat, wv, None if uv is None else uv(v))

    def rings(self, z, rx, ry, mat, w, cx=0, cy=0, **k):
        z = np.asarray(z, float)
        o = np.zeros_like(z)
        f = lambda q: np.broadcast_to(np.asarray(q, float), z.shape)
        self.loft(np.stack([f(cx), f(cy), z], -1), np.stack([f(rx), o, o], -1), np.stack([o, f(ry), o], -1), mat, w, **k)

    def ball(self, c, r, mat, w, seg=12, n=7, lo=-1.0, hi=1.0):
        c, r = np.asarray(c, float), np.broadcast_to(np.asarray(r, float), 3)
        t = np.linspace(math.asin(lo), math.asin(hi), n)
        z, q = np.sin(t), np.maximum(np.cos(t), 1e-3)
        self.rings(c[2] + z * r[2], q * r[0], q * r[1], mat, w, cx=c[0], cy=c[1], seg=seg, cap=(lo > -1, hi < 1))

    def tube(self, p0, p1, r0, r1, mat, w, seg=8, n=2, flat=1.0, cap=(True, True), side=(0, 0, 1)):
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        d = (p1 - p0) / np.linalg.norm(p1 - p0)
        s = np.asarray(side, float)
        if abs(d @ s) > .9:
            s = np.array([1., 0, 0])
        a = np.cross(d, s)
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        t = np.linspace(0, 1, n)[:, None]
        r = r0 + (r1 - r0) * t
        self.loft(p0 + (p1 - p0) * t, a * r, b * r * flat, mat, w, seg=seg, cap=cap)

    def box(self, c, h, mat, w, R=None):
        s = np.array([(x, y, z) for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)], float) * np.asarray(h, float)
        if R is not None:
            s = s @ np.asarray(R).T
        f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        self.add(s + np.asarray(c, float), f, mat, w)

    def sheet(self, P, mat, w, uv=None, thick=0.0):
        """P: [n, m, 3] yüzey ızgarası"""
        n, m = P.shape[:2]
        ix = np.arange(n * m).reshape(n, m)
        f = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1).reshape(-1, 4)
        self.add(P.reshape(-1, 3), f, mat, w, uv)

    def done(self):
        return dict(V=np.concatenate(self.V), F=np.concatenate(self.F), M=np.concatenate(self.M), W=np.concatenate(self.W), UV=np.concatenate(self.UV))


# ---------------------------------------------------------------- insan
def limb(m, a, b, c, ra, rb, rc, mat, bn, seg=14, swell=1.0, mid=1.0):
    """Üst + alt uzuv: a→b→c. bn: (üst, alt) kemik; eklemde yumuşak ağırlık geçişi."""
    a, b, c = map(np.asarray, (a, b, c))
    t = np.linspace(0, 2, 17)
    P = np.where(t[:, None] <= 1, a + (b - a) * t[:, None], b + (c - b) * (t[:, None] - 1))
    r = np.where(t <= 1, ra + (rb - ra) * t, rb + (rc - rb) * (t - 1))
    r = r * (1 + .10 * swell * np.sin(np.clip(t, 0, 1) * np.pi) + .16 * mid * np.exp(-((t - 1.32) / .22) ** 2))
    w1 = ss(.82, 1.18, t)
    m.rings(P[:, 2], r, r * 1.06, mat, mixw((bn[0], 1 - w1), (bn[1], w1)), cx=P[:, 0], cy=P[:, 1], seg=seg)


def human(kind='knight', mounted=False):
    """kind: knight (büyük miğfer + kılıç + kalkan), arms (sivri vizör + kılıç + kalkan), spear (demir şapka + mızrak + kalkan),
    archer (kukuleta + yay), banner (sancaktar), torch (meşaleci)"""
    m = Mesh()
    w_t = lambda z: mixw(('pelvis', 1 - ss(1.0, 1.10, z)), ('spine', ss(1.0, 1.10, z) * (1 - ss(1.18, 1.30, z))), ('chest', ss(1.18, 1.30, z)))
    heavy = kind in ('knight', 'arms')
    # ---- gövde: zincir zırh / gambeson
    z = np.array([.86, .92, 1.0, 1.08, 1.16, 1.25, 1.34, 1.42, 1.47, 1.50, 1.53])
    rx = np.array([.155, .172, .165, .155, .160, .178, .192, .180, .135, .085, .066])
    ry = np.array([.120, .128, .122, .115, .120, .130, .132, .118, .098, .078, .068])
    base = 'linen' if kind == 'archer' else 'mail'
    m.rings(z, rx, ry, base, w_t(z), seg=22, power=2.25)
    # ---- surkot: krallık renginde, kıvrımlı, önde/arkada yırtmaçlı etek
    z = np.r_[np.linspace(1.475, 1.12, 9), np.linspace(1.06, .56 if kind != 'archer' else .72, 12)]
    k = np.clip((1.08 - z) / .5, 0, 1)
    rx = np.interp(z, [.56, 1.0, 1.10, 1.25, 1.34, 1.43, 1.475], [.285, .192, .176, .196, .210, .192, .120])
    ry = np.interp(z, [.56, 1.0, 1.10, 1.25, 1.34, 1.43, 1.475], [.235, .150, .136, .150, .150, .134, .100])
    seg = 44
    a = np.arange(seg) / seg * TAU
    fold = 1 + (k[:, None] ** .8) * (.085 * np.sin(a * 9 + .6) + .05 * np.sin(a * 5 + 2.1) + .03 * np.sin(a * 16)) + .008 * np.sin(a * 11 + z[:, None] * 22)
    P = np.stack([rx[:, None] * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .92 * fold, ry[:, None] * np.sin(a) * fold, np.repeat(z[:, None], seg, 1)], -1)
    P[..., 2] += (k[:, None] ** 2) * (.018 * np.sin(a * 7) + .012 * np.sin(a * 13 + 1))
    sR = ss(-.5, .5, np.cos(a))[None] * np.ones_like(P[..., 0])
    kk = np.repeat(ss(.98, .74, z)[:, None] * .86, seg, 1)
    zt = np.repeat(z[:, None], seg, 1).ravel()
    wb = w_t(zt) * (1 - kk.ravel()[:, None])
    wb += mixw(('hipR', sR.ravel()), ('hipL', 1 - sR.ravel())) * kk.ravel()[:, None] if not mounted else W1('pelvis') * kk.ravel()[:, None]
    uv = np.stack([P[..., 0] / .30 + .5, (P[..., 2] - 1.10) / .30 + .05], -1)
    uv[P[..., 1] < 0.02] = -1
    ix = np.arange(len(z) * seg).reshape(len(z), seg)
    f = np.stack([ix[:-1], ix[1:], np.roll(ix, -1, 1)[1:], np.roll(ix, -1, 1)[:-1]], -1)
    low = z[:-1] < .93
    f = np.concatenate([f[~low].reshape(-1, 4), f[low][:, [i for i in range(seg) if i not in (seg // 4, 3 * seg // 4)]].reshape(-1, 4)])
    m.add(P.reshape(-1, 3), f, 'cloth', wb, uv.reshape(-1, 2))
    # kemer + kın
    m.rings([1.045, 1.05, 1.095, 1.10], [.176, .186, .186, .176], [.136, .146, .146, .136], 'leather', W1('spine'), seg=26, power=2.2, cap=(False, False))
    m.box((.03, .150, 1.072), (.028, .008, .026), 'brass', W1('spine'))
    if kind in ('knight', 'arms', 'spear', 'banner'):
        m.tube((-.185, .03, 1.03), (-.27, -.30, .42), .026, .016, 'leather', mixw(('pelvis', .7), ('hipL', .3)), flat=.5, seg=8)
        m.tube((-.268, -.29, .44), (-.275, -.32, .38), .02, .012, 'brass', mixw(('pelvis', .7), ('hipL', .3)), flat=.6, seg=8)
    # ---- kollar ve bacaklar
    for s, q in (('R', 1), ('L', -1)):
        J = lambda b: np.array(REST[b + s])
        limb(m, J('sh') + (0, 0, .01), J('el'), J('wr') + (0, 0, .02), .062, .050, .036, base, ('sh' + s, 'el' + s), swell=.8, mid=.6)
        limb(m, J('hip') + (0, 0, .03), J('kn'), J('an'), .098, .066, .046, 'mail' if heavy else 'leather' if kind == 'archer' else 'linen', ('hip' + s, 'kn' + s), mid=0 if heavy else .8)
        sh, el, wr, kn, an = J('sh'), J('el'), J('wr'), J('kn'), J('an')
        if kind != 'archer':          # omuzluk: üst üste üç yaprak
            for i in range(3):
                m.ball(sh + (q * (.008 + .012 * i), 0, .022 - .046 * i), (.094 - .006 * i, .100 - .004 * i, .080), 'steel', mixw(('sh' + s, .65), ('chest', .35)) if i == 0 else W1('sh' + s), seg=16, n=6, lo=-.25 if i else -.1)
        else:
            m.ball(sh + (0, 0, .005), (.078, .082, .06), 'leather', mixw(('sh' + s, .6), ('chest', .4)), seg=14, n=6, lo=-.3)
        if heavy:
            m.ball(el, (.062, .066, .058), 'steel', mixw(('sh' + s, .5), ('el' + s, .5)), seg=14, n=7)
            m.rings(np.linspace(el[2] - .05, wr[2] + .03, 5), [.054, .056, .052, .046, .048], [.056, .058, .054, .048, .050], 'steel', W1('el' + s), cx=np.linspace(el[0], wr[0], 5), cy=np.linspace(el[1], wr[1], 5), seg=14)
            m.ball(kn + (0, .018, .0), (.082, .080, .080), 'steel', mixw(('hip' + s, .5), ('kn' + s, .5)), seg=14, n=7)
            m.rings([.46, .40, .30, .20, .12], [.076, .080, .074, .060, .056], [.080, .088, .078, .062, .060], 'steel', W1('kn' + s), cx=kn[0], cy=np.linspace(0, -.008, 5), seg=16)
            m.rings([.88, .80, .70, .60], [.104, .102, .092, .080], [.106, .104, .094, .082], 'steel', W1('hip' + s), cx=np.linspace(.099, .104, 4) * q, cy=.006, seg=16, cap=(False, False))
        else:
            m.rings(np.linspace(el[2] - .06, wr[2] + .03, 4), [.052, .052, .046, .044], [.054, .054, .048, .046], 'leather', W1('el' + s), cx=np.linspace(el[0], wr[0], 4), seg=12)
            m.rings([.44, .36, .24, .10], [.066, .070, .062, .056], [.070, .076, .066, .062], 'leather', W1('kn' + s), cx=kn[0], cy=np.linspace(0, -.008, 4), seg=14)
        # eldiven: yumruk (parmak boğumları)
        gm = 'steel' if heavy else 'leather'
        m.rings([wr[2] + .045, wr[2] + .02, wr[2] - .0], [.056, .045, .038], [.056, .046, .042], gm, W1('wr' + s), cx=wr[0], cy=wr[1], seg=12)
        m.ball(wr + (0, .004, -.052), (.036, .048, .052), gm, W1('wr' + s), seg=12, n=7)
        for i in range(4):
            m.ball(wr + (-q * .012, .036 - .024 * i, -.078), (.026, .0135, .024), gm, W1('wr' + s), seg=8, n=5)
        m.ball(wr + (-q * .030, .034, -.045), (.016, .018, .030), gm, W1('wr' + s), seg=8, n=5)
        # ayak: bot / çelik pabuç
        yb = np.array([-.075, -.05, .0, .06, .12, .165, .19])
        hz = np.array([.05, .075, .085, .062, .045, .032, .012])
        rw = np.array([.030, .040, .044, .048, .046, .034, .012])
        o = np.zeros(7)
        m.loft(np.stack([o + an[0], yb + an[1], hz + .002], -1), np.stack([rw, o, o], -1), np.stack([o, o, hz], -1), 'steel' if heavy else 'leather', W1('an' + s), seg=12, power=2.3)
    # ---- baş
    H = W1('head')
    if kind == 'knight':            # büyük miğfer
        m.rings([1.515, 1.56, 1.62, 1.70, 1.765, 1.80, 1.812], [.118, .114, .110, .108, .102, .080, .0], [.138, .134, .130, .124, .112, .088, .0], 'steel', H, seg=26, power=2.25, cy=.012, cap=(False, False))
        for q in (-1, 1):
            m.box((q * .048, .134, 1.672), (.034, .012, .0055), 'dark', H)
            for i in range(3):
                for j in range(2):
                    m.box((q * (.034 + .022 * j), .136 - .004 * j, 1.60 - .02 * i), (.004, .010, .004), 'dark', H)
        m.box((0, .141, 1.64), (.008, .006, .115), 'brass', H)
        m.box((0, .139, 1.672 + .016), (.088, .006, .006), 'brass', H)
        m.rings([1.695, 1.70, 1.71, 1.715], [.109, .113, .113, .108], [.127, .130, .130, .125], 'brass', H, seg=26, power=2.25, cy=.012, cap=(False, False))
    elif kind == 'arms':            # sivri vizörlü başlık + zincir boyunluk
        m.rings([1.50, 1.54, 1.60, 1.68, 1.75, 1.80, 1.845, 1.87], [.128, .104, .098, .100, .092, .068, .034, .002], [.140, .118, .116, .118, .108, .080, .040, .002], 'steel', H, seg=22, cy=-.004, cap=(False, False))
        t = np.linspace(0, 1, 7)
        rr = .092 * (1 - t) ** .62 + .004
        o = np.zeros(7)
        m.loft(np.stack([o, .055 + .165 * t, 1.655 - .035 * t], -1), np.stack([rr, o, o], -1), np.stack([o, o, rr * 1.02], -1), 'steel', H, seg=18)
        for q in (-1, 1):
            m.box((q * .040, .118, 1.692), (.030, .018, .005), 'dark', H)
            for i in range(4):
                m.box((q * .032, .150 + .010 * i, 1.632 - .012 * (i % 2)), (.014, .004, .004), 'dark', H)
        m.rings([1.42, 1.47, 1.52, 1.57, 1.60], [.200, .165, .128, .108, .104], [.150, .135, .124, .120, .118], 'mail', mixw(('chest', np.array([1, .8, .4, 0, 0])), ('head', np.array([0, .2, .6, 1, 1]))), seg=22, cap=(False, False))
    else:
        m.ball((0, .012, 1.668), (.076, .092, .112), 'skin', H, seg=16, n=10)
        m.ball((0, .100, 1.655), (.012, .022, .022), 'skin', H, seg=8, n=5)
        for q in (-1, 1):
            m.ball((q * .030, .083, 1.682), (.013, .012, .008), 'dark', H, seg=8, n=5)
        m.ball((0, .060, 1.597), (.050, .052, .042), 'fur', H, seg=12, n=7)
        coif = 'cloth' if kind == 'archer' else 'mail'
        sg = 24
        a = np.arange(sg) / sg * TAU
        zz = np.array([1.44, 1.50, 1.55, 1.60, 1.66, 1.72, 1.765, 1.79])
        R0 = np.array([.190, .140, .108, .100, .100, .096, .070, .002])
        RY = np.array([.145, .130, .116, .118, .120, .114, .082, .002])
        P = np.stack([R0[:, None] * np.cos(a), RY[:, None] * np.sin(a) - .002, np.repeat(zz[:, None], sg, 1)], -1)
        if kind == 'archer':
            P[4:, :, 1] += (.022 * np.maximum(np.sin(a), 0))[None]
            P[5:, :, 1] -= (.03 * np.maximum(-np.sin(a), 0))[None]
        ix = np.arange(8 * sg).reshape(8, sg)
        f = np.stack([ix[:-1], np.roll(ix, -1, 1)[:-1], np.roll(ix, -1, 1)[1:], ix[1:]], -1)
        hole = np.zeros((7, sg), bool)
        hole[3:5, 3:9] = True          # yüz açıklığı
        wz = ss(1.47, 1.57, zz).repeat(sg)
        m.add(P.reshape(-1, 3), f[~hole], coif, mixw(('chest', 1 - wz), ('head', wz)))
        if kind != 'archer':          # geniş siperli demir şapka
            m.rings([1.700, 1.705, 1.722, 1.728, 1.77, 1.815, 1.84, 1.846], [.185, .188, .128, .114, .108, .078, .030, .001], [.205, .208, .146, .130, .124, .090, .034, .001], 'steel', H, seg=26, cap=(False, False))
            m.rings([1.728, 1.732, 1.748, 1.752], [.115, .119, .118, .113], [.131, .135, .134, .129], 'leather', H, seg=26, cap=(False, False))
    # ---- pelerin (şövalye, sancaktar)
    if kind in ('knight', 'banner'):
        n, mm = 14, 19
        t, u = np.linspace(0, 1, n)[:, None], np.linspace(-1, 1, mm)[None]
        z = 1.455 - (1.455 - .30) * t
        wd = .17 + .20 * t ** .8
        y = -.112 - .115 * t ** .7 + .07 * (1 - t) * u ** 2 + (.012 + .042 * t) * np.sin(u * 11 + 1) + .02 * t * np.sin(u * 5)
        P = np.stack([wd * u * (1 - .0 * t), y, z + .015 * np.sin(u * 8) * t], -1)
        tt = np.repeat(t, mm, 1).ravel()
        m.sheet(P, 'cloth', mixw(('chest', 1 - ss(.0, .12, tt)), ('capeU', ss(.0, .12, tt) * (1 - ss(.35, .7, tt))), ('capeL', ss(.35, .7, tt))))
    # ---- eşyalar
    R, L = W1('wrR'), W1('wrL')
    g = np.array(REST['wrR']) + (0, .004, -.058)         # yumruğun içi: namlu dinlenme duruşunda +y
    if kind in ('knight', 'arms'):
        m.tube(g + (0, -.11, 0), g + (0, .07, 0), .0135, .0135, 'leather', R, seg=10)
        m.ball(g + (0, -.135, 0), (.026, .026, .026), 'brass', R, seg=12, n=7)
        m.tube(g + (0, .078, -.095), g + (0, .078, .095), .010, .010, 'steel', R, seg=8)
        t = np.array([0, .75, .93, 1.0])
        o = np.zeros(4)
        hw = np.array([.027, .019, .014, .001])
        m.loft(np.stack([o + g[0], g[1] + .08 + .82 * t, o + g[2]], -1), np.stack([hw * .20, o, o], -1), np.stack([o, o, hw], -1), 'steel', R, seg=8, power=1.4)
    if kind == 'spear':
        m.tube(g + (0, -.95, 0), g + (0, 1.35, 0), .0145, .0125, 'wood', R, seg=10, n=3)
        t = np.array([0, .12, .35, 1.0])
        o = np.zeros(4)
        hw = np.array([.014, .030, .034, .001])
        m.loft(np.stack([o + g[0], g[1] + 1.33 + .30 * t, o + g[2]], -1), np.stack([hw * .3, o, o], -1), np.stack([o, o, hw], -1), 'steel', R, seg=8, power=1.4)
    if kind == 'torch':
        m.tube(g + (0, -.18, 0), g + (0, .42, 0), .016, .024, 'wood', R, seg=8)
        m.tube(g + (0, .38, 0), g + (0, .52, 0), .040, .034, 'dark', R, seg=10)
    if kind == 'banner':              # sancağın direği; kumaş ayrı nesne (dalgalanır)
        m.tube(g + (0, -1.15, 0), g + (0, 2.75, 0), .018, .015, 'wood', R, seg=10, n=4)
        m.ball(g + (0, 2.80, 0), (.034, .055, .034), 'brass', R, seg=10, n=7)
    if kind in ('knight', 'arms', 'spear'):      # badem kalkan: kavisli, armalı, çelik kenarlı
        c = np.array(REST['elL']) * .42 + np.array(REST['wrL']) * .58 + np.array((-.075, .02, .02))
        n, mm = 16, 11
        t, u = np.linspace(0, 1, n), np.linspace(-1, 1, mm)
        hw = np.where(t < .4, .265, .265 * np.sqrt(np.maximum(1 - ((t - .4) / .6) ** 2.1, .0)) + .004)
        Y, Z = hw[:, None] * u, np.repeat((.30 - .74 * t)[:, None], mm, 1)
        X = -.055 * (1 - u ** 2)[None] * np.minimum(1, hw / .265)[:, None] + .0 * Y
        P = np.stack([X, Y, Z], -1) + c
        EL = W1('elL')
        uv = np.stack([.5 - Y / .56, .5 + (Z + .07) / .78], -1)
        m.sheet(P, 'shield', EL, uv.reshape(-1, 2))
        m.sheet(P[:, ::-1] + (.016, 0, 0), 'wood', EL)
        rim = np.concatenate([P[0], P[1:, -1], P[::-1][1:, 0]])[::1]
        for a_, b_ in zip(rim, np.roll(rim, -1, 0)):
            if np.linalg.norm(a_ - b_) > 1e-3:
                m.tube(a_ + (.008, 0, 0), b_ + (.008, 0, 0), .013, .013, 'steel', EL, seg=6, cap=(False, False))
    if kind == 'archer':
        gl = np.array(REST['wrL']) + (0, .004, -.058)
        t = np.linspace(-1, 1, 15)          # yay: dinlenme duruşunda düşey düzlem (el → +y hedef; kiriş bileğe doğru +z)
        P = np.stack([gl[0] + t * .86, np.full(15, gl[1]), gl[2] + .02 + .24 * np.abs(t) ** 1.9], -1)
        for i in range(14):
            m.tube(P[i], P[i + 1], .016 - .009 * abs(t[i]), .016 - .009 * abs(t[i + 1]), 'wood', L, seg=8, cap=(False, False))
        m.tube(P[0], P[-1], .0025, .0025, 'linen', L, seg=4)
        m.tube((.10, -.16, 1.05), (-.10, -.19, 1.46), .05, .058, 'leather', W1('chest'), seg=12)
        for i in range(9):
            a_ = i * 2.4
            q = np.array((-.10 + .028 * math.cos(a_), -.19 + .028 * math.sin(a_), 1.45))
            m.tube(q, q + (-.03, -.004, .13), .004, .004, 'wood', W1('chest'), seg=5)
            m.box(q + (-.028, -.004, .115), (.002, .014, .035), 'cloth', W1('chest'))
    return m.done()


# ---------------------------------------------------------------- savaş atı
def horse():
    m = Mesh()
    ex, ey, ez = np.eye(3)
    # gövde: +y baş tarafı
    y = np.array([-.92, -.86, -.70, -.45, -.15, .15, .42, .62, .74, .78])
    zc = np.array([1.40, 1.38, 1.34, 1.30, 1.27, 1.26, 1.28, 1.32, 1.34, 1.35])
    rx = np.array([.05, .19, .285, .295, .290, .295, .275, .225, .13, .03])
    rz = np.array([.05, .21, .315, .315, .320, .330, .335, .300, .19, .04])
    o = np.zeros(10)
    m.loft(np.stack([o, y, zc], -1), rx[:, None] * ex, rz[:, None] * ez, 'hide', W1('hb'), seg=22)
    # boyun + baş
    P = np.array([(0, .50, 1.36), (0, .68, 1.54), (0, .86, 1.76), (0, 1.00, 1.94), (0, 1.08, 2.03)])
    d = np.gradient(P, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    nrm = np.cross(d, ex)
    wn = np.array([.0, .6, 1, 1, .5])
    m.loft(P, np.array([.20, .145, .112, .095, .09])[:, None] * ex, np.array([.30, .24, .19, .16, .14])[:, None] * nrm, 'hide',
           mixw(('hb', np.array([1, .4, 0, 0, 0])), ('hn', wn * np.array([1, 1, 1, .7, .4])), ('hh', np.array([0, 0, 0, .3, .6]))), seg=18)
    P = np.array([(0, 1.00, 2.10), (0, 1.12, 2.05), (0, 1.28, 1.92), (0, 1.44, 1.76), (0, 1.56, 1.64), (0, 1.62, 1.58)])
    d = np.gradient(P, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    nrm = np.cross(d, ex)
    m.loft(P, np.array([.06, .105, .088, .064, .062, .03])[:, None] * ex, np.array([.07, .135, .115, .082, .075, .04])[:, None] * nrm, 'hide', W1('hh'), seg=16)
    for q in (-1, 1):
        m.tube((q * .06, 1.02, 2.13), (q * .075, 1.04, 2.29), .032, .004, 'hide', W1('hh'), seg=8, flat=.5)
        m.ball((q * .088, 1.20, 2.00), (.016, .022, .020), 'dark', W1('hh'), seg=8, n=5)
        m.tube((q * .09, 1.22, 1.90), (q * .07, 1.48, 1.74), .010, .010, 'leather', W1('hh'), seg=5)
        m.tube((q * .075, 1.50, 1.70), (q * .20, .30, 1.62), .008, .008, 'leather', mixw(('hh', np.array([1., 0])), ('hb', np.array([0, 1.])))[:1] * .5 + W1('hb') * .5, seg=5)
    # çelik alınlık
    P = np.array([(0, 1.06, 2.17), (0, 1.22, 2.08), (0, 1.40, 1.90), (0, 1.53, 1.75)])
    U = np.linspace(-1, 1, 7)
    G = np.stack([[p + ex * u * w - np.array((0, .55, .8)) * .045 * u * u + np.array((0, .02, .02)) for u in U] for p, w in zip(P, (.07, .095, .07, .045))])
    m.sheet(G, 'steel', W1('hh'))
    # yele + kuyruk
    for i in range(26):
        t = i / 25
        p = np.array((0, .56 + .50 * t, 1.68 + .48 * t))
        s = (-1) ** i
        m.tube(p, p + (s * .10, -.05, -.20), .022, .004, 'fur', W1('hn'), seg=5)
    for i in range(16):
        a = i * 2.4
        q = np.array((.03 * math.cos(a), -.90 + .03 * math.sin(a), 1.50))
        m.tube(q, q + (.07 * math.cos(a), -.16 + .05 * math.sin(a), -.72), .020, .003, 'fur', W1('ht'), seg=5, n=4)
    # bacaklar
    for l in ('fl', 'fr', 'bl', 'br'):
        U_, L_, H_ = (np.array(REST[l + k]) for k in 'ULH')
        f = l[0] == 'f'
        limb(m, U_ + (0, 0, .10), L_, H_ + (0, 0, .02), .115 if f else .15, .058, .036, 'hide', (l + 'U', l + 'L'), seg=14, swell=.6, mid=.0)
        m.rings([.17, .13, .08, .0], [.040, .046, .052, .066], [.042, .050, .060, .078], 'hide', W1(l + 'H'), cx=H_[0], cy=H_[1] + np.array([0, .01, .022, .035]), seg=12)
        m.rings([.075, .0], [.055, .069], [.063, .081], 'dark', W1(l + 'H'), cx=H_[0], cy=H_[1] + np.array([.023, .036]), seg=12)
    # kaparison: krallık renginde at örtüsü, uçuşan etek
    n, sg = 11, 60
    a = np.arange(sg) / sg * TAU
    t = np.linspace(0, 1, n)[:, None]
    cy = -.06
    ryy = np.interp(t, [0, .25, 1], [.60, .88, 1.00]) * np.ones(sg)
    rxx = np.interp(t, [0, .25, 1], [.20, .33, .42]) * np.ones(sg)
    fl = 1 + .07 * t * np.sin(a * 13) + .04 * t * np.sin(a * 7 + 1)
    zt = np.interp(t, [0, .25, 1], [1.625, 1.48, .70]) + .03 * t * np.sin(a * 11)
    P = np.stack([rxx * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .7 * fl, cy + ryy * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .8 * fl, zt * np.ones(sg)], -1)
    tt, yy, xx = np.repeat(t, sg, 1).ravel(), P[..., 1].ravel(), P[..., 0].ravel()
    k = ss(.35, 1, tt) * .55
    fr = ss(.1, .5, yy)
    bk = ss(-.1, -.5, yy)
    rt = ss(-.1, .1, xx)
    w = mixw(('hb', 1 - k * (fr + bk) + 1e-6), ('frU', k * fr * rt), ('flU', k * fr * (1 - rt)), ('brU', k * bk * rt), ('blU', k * bk * (1 - rt)))
    ix = np.arange(n * sg).reshape(n, sg)
    f = np.stack([ix[:-1], ix[1:], np.roll(ix, -1, 1)[1:], np.roll(ix, -1, 1)[:-1]], -1)
    uv = np.stack([(P[..., 1] + .55) / .42, (P[..., 2] - .86) / .42], -1)
    uv[np.abs(P[..., 0]) < .12] = -1
    m.add(P.reshape(-1, 3), f[:, [i for i in range(sg) if i not in (sg // 4, 3 * sg // 4)]].reshape(-1, 4), 'cloth', w, uv.reshape(-1, 2))
    # eyer
    m.ball((0, -.04, 1.62), (.19, .30, .06), 'leather', W1('hb'), seg=16, n=6)
    m.box((0, .24, 1.70), (.12, .03, .07), 'leather', W1('hb'))
    m.box((0, -.34, 1.72), (.17, .03, .10), 'leather', W1('hb'))
    return m.done()


def rider(kind='knight'):
    """At + binici tek ağ: binicinin leğen kemiği atın sırtına bağlanır."""
    h, r = horse(), human(kind, mounted=True)
    n = len(h['V'])
    return dict(V=np.r_[h['V'], r['V']], F=np.r_[h['F'], r['F'] + n], M=np.r_[h['M'], r['M']], W=np.r_[h['W'], r['W']], UV=np.r_[h['UV'], r['UV']], rider=True)


# ---------------------------------------------------------------- duruşlar
def eul(x=0., y=0., z=0.):
    """Ry·Rx·Rz sırası: önce kendi ekseninde burulma, sonra öne, sonra yana"""
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


class Pose(dict):
    """eklem → (x, y, z) açı; 'root' / 'pelvis' ayrıca '@root', '@pelvis' ötelemesi alır."""

    def mix(self, o, w):
        p = Pose()
        for k in set(self) | set(o):
            if k[:3] == 'dir' and not (k in self and k in o):
                if (k in self) == (w < .5):
                    p[k] = self.get(k, o.get(k))
                continue
            a, b = np.array(self.get(k, (0, 0, 0)), float), np.array(o.get(k, (0, 0, 0)), float)
            p[k] = tuple(a + (b - a) * w)
        return p


def legs(P, fR, fL, pz, py=0.0, px=0.0, pitch=0.0):
    """Ayak hedefleri (y, z yerden, ayak açısı, x) → iki kemikli ters kinematik. pz: leğen yüksekliği (dinlenme .98)"""
    P['@pelvis'] = (px, py, pz - .98)
    P['pelvis'] = (pitch, 0, P.get('pelvis', (0, 0, 0))[2])
    for s, q, (fy, fz, fa, fx) in (('R', 1, fR), ('L', -1, fL)):
        hz, l1, l2 = pz - .04, .435, .42
        dy, dz = fy - py, hz - (fz + .085)
        side = math.atan2(fx - 0.098 - px * q, dz) if dz > .1 else 0
        d = min(math.hypot(dy, dz) / max(math.cos(side), .5), l1 + l2 - .004)
        k = math.acos(np.clip((l1 ** 2 + l2 ** 2 - d * d) / (2 * l1 * l2), -1, 1))
        kn = -(math.pi - k)
        hp = math.atan2(dy, dz) + math.acos(np.clip((l1 ** 2 + d * d - l2 ** 2) / (2 * l1 * d), -1, 1))
        P['hip' + s] = (hp - pitch, -side * q, 0)
        P['kn' + s] = (kn, 0, 0)
        P['an' + s] = (-(hp + kn) + fa, 0, 0)


def arm(P, s, x, y=0., z=0., el=0., wr=0., elz=0., wry=0.):
    q = 1 if s == 'R' else -1
    P['sh' + s], P['el' + s], P['wr' + s] = (x, -y * q, z * q), (el, 0, elz * q), (wr, wry * q, 0)


def keys(t, *kf):
    """kf: (zaman, duruş). Yumuşak (smoothstep) geçişli anahtar duruşlar."""
    if t <= kf[0][0]:
        return kf[0][1]
    for (a, p), (b, q) in zip(kf, kf[1:]):
        if t < b:
            return p.mix(q, float(ss(a, b, t)))
    return kf[-1][1]


def carry(P, kind, b=0.0, run=False):
    """Silahın rahat taşınışı"""
    if kind == 'archer':
        arm(P, 'L', .25 + .05 * b, .16, el=.55, wr=-.3)
        arm(P, 'R', .05 - .05 * b, .14, el=.45)
    elif kind in ('spear', 'banner', 'torch'):
        arm(P, 'R', .42, .20, el=1.32, wr=-.12 if kind != 'torch' else .25)     # sap dik durur: omuz+dirsek+bilek ≈ 90°
        P['dirwrR'] = (.02, .06 if not run else .32, 1.0)
        arm(P, 'L', .30 + .05 * b, .20, el=.95)
    else:
        arm(P, 'R', .16 + .04 * b, .16, el=.72, wr=.30)
        arm(P, 'L', .34 + .04 * b, .22, z=-.25, el=1.10)
    return P


def c_idle(t, kind):
    b = math.sin(t * TAU)
    P = Pose(spine=(-.03 + .012 * b, 0, 0), chest=(.02 * b, 0, .03 * b), head=(.02, 0, .10 * math.sin(t * TAU + 1)), capeU=(.05 + .02 * b, 0, 0), capeL=(-.03 + .05 * b, 0, 0))
    legs(P, (.05, 0, 0, .13), (-.04, 0, 0, .14), .955 + .004 * b)
    return carry(P, kind, b)


def gait(t, duty, stride, lift):
    """Tek ayağın yolu: (y, z, ayak açısı)"""
    t %= 1
    if t < duty:
        u = t / duty
        return stride * (.5 - u), .0 + .05 * ss(.7, 1, u), -.35 * float(ss(.6, 1, u)) + .18 * float(1 - ss(0, .15, u))
    u = (t - duty) / (1 - duty)
    return stride * (-.5 + float(ss(0, 1, u))), lift * math.sin(math.pi * u) + .05 * (1 - u), -.6 * (1 - u) + .25 * u


def c_walk(t, kind):
    s = math.sin(t * TAU)
    P = Pose(spine=(-.05, 0, .05 * s), chest=(-.02, .02 * s, .10 * s), head=(.04, 0, -.10 * s), capeU=(-.10, 0, 0), capeL=(-.14 + .08 * math.sin(2 * t * TAU), 0, 0))
    a, b = gait(t, .60, .72, .10), gait(t + .5, .60, .72, .10)
    legs(P, (*a, .11), (*b, .11), .935 + .022 * math.cos(2 * t * TAU + .6))
    P['pelvis'] = (0, .03 * s, -.07 * s)
    return carry(P, kind, -s)


def c_run(t, kind):
    s = math.sin(t * TAU)
    P = Pose(spine=(-.20, 0, .08 * s), chest=(-.10, .03 * s, .16 * s), neck=(.10, 0, 0), head=(.16, 0, -.18 * s), capeU=(-.62 + .10 * math.sin(2 * t * TAU), 0, .1 * s), capeL=(-.22 + .30 * math.sin(2 * t * TAU - 1), 0, 0))
    a, b = gait(t, .36, 1.05, .34), gait(t + .5, .36, 1.05, .34)
    legs(P, (*a, .10), (*b, .10), .90 + .05 * math.cos(2 * t * TAU - 1.0), pitch=-.10)
    if kind == 'spear':
        arm(P, 'R', -.35 - .12 * s, .10, el=1.45 + .1 * s)
        P['wrR'] = (math.pi / 2 * .12 - .80, 0, 0)
        arm(P, 'L', .62 + .10 * s, .16, z=-.35, el=1.22)
    elif kind in ('banner', 'torch'):
        carry(P, kind, s, True)
        arm(P, 'L', .2 + .5 * s, .18, el=1.2)
    elif kind == 'archer':
        arm(P, 'L', .35 + .35 * s, .16, el=1.0, wr=-.3)
        arm(P, 'R', .05 - .65 * s, .12, el=1.35)
    else:
        arm(P, 'R', .35 - .55 * s, .22, el=1.45 - .25 * s, wr=.55)
        arm(P, 'L', .58 + .16 * s, .18, z=-.35, el=1.25)
    return P


def _guard(kind):
    P = Pose(spine=(-.12, 0, -.18), chest=(-.05, 0, -.20), head=(.10, 0, .34), capeU=(.0, 0, 0))
    legs(P, (-.26, 0, 0, .18), (.28, 0, 0, .14), .885)
    arm(P, 'L', .78, .14, z=-.55, el=1.20)
    arm(P, 'R', .55, .34, el=1.50, wr=.35)
    return P


def c_attack(t, kind):
    """Baş üstünden çapraz kesik; darbe t=.5"""
    if kind == 'spear':
        return c_thrust(t, kind)
    G = _guard(kind)
    U = Pose(G, spine=(.10, 0, -.38), chest=(.12, 0, -.42), head=(.0, 0, .62))
    legs(U, (-.30, 0, 0, .18), (.22, 0, 0, .14), .915)
    arm(U, 'R', 2.45, .38, el=1.25, wr=.55)
    arm(U, 'L', .95, .20, z=-.4, el=1.15)
    D = Pose(G, spine=(-.34, 0, .24), chest=(-.22, 0, .38), head=(.28, 0, -.42), capeU=(-.5, 0, 0), capeL=(-.3, 0, 0))
    legs(D, (-.34, .0, -.35, .18), (.44, 0, 0, .14), .82, py=.14)
    arm(D, 'R', 1.15, -.12, el=.32, wr=-.15)
    arm(D, 'L', .35, .40, z=-.2, el=1.25)
    F = Pose(D, spine=(-.42, 0, .42), chest=(-.22, 0, .50))
    legs(F, (-.34, .0, -.35, .18), (.44, 0, 0, .14), .80, py=.15)
    arm(F, 'R', .35, -.45, el=.45, wr=-.35)
    arm(F, 'L', .20, .45, z=-.2, el=1.20)
    return keys(t, (0, G), (.34, U), (.5, D), (.64, F), (1.0, G))


def c_slash(t, kind):
    """Yatay biçme; darbe t=.5"""
    if kind == 'spear':
        return c_thrust(t, kind)
    G = _guard(kind)
    U = Pose(G, spine=(-.10, 0, -.50), chest=(-.05, 0, -.55), head=(.05, 0, .85))
    legs(U, (-.28, 0, 0, .18), (.24, 0, 0, .14), .89)
    arm(U, 'R', 1.05, 1.15, el=.85, wr=.2)
    arm(U, 'L', .9, .10, z=-.5, el=1.1)
    D = Pose(G, spine=(-.20, 0, .40), chest=(-.12, 0, .62), head=(.16, 0, -.70), capeU=(-.45, .2, 0))
    legs(D, (-.22, 0, -.2, .18), (.40, 0, 0, .14), .845, py=.10)
    arm(D, 'R', 1.45, .25, el=.18, wr=-.1)
    arm(D, 'L', .30, .60, el=1.1)
    F = Pose(D, chest=(-.12, 0, .95))
    arm(F, 'R', 1.25, -.75, el=.65, wr=-.1)
    return keys(t, (0, G), (.35, U), (.5, D), (.66, F), (1, G))


def c_thrust(t, kind):
    G = _guard(kind)
    arm(G, 'R', -.15, .22, el=1.35, wr=0)
    G['wrR'] = (-1.15 + .25, 0, 0)
    D = Pose(G, spine=(-.30, 0, .28), chest=(-.15, 0, .42), head=(.22, 0, -.40))
    legs(D, (-.40, 0, -.35, .18), (.46, 0, 0, .14), .82, py=.16)
    arm(D, 'R', 1.15, .0, el=.25)
    D['wrR'] = (-1.30 + .25, 0, 0)
    U = Pose(G, spine=(-.08, 0, -.32), chest=(-.02, 0, -.30))
    legs(U, (-.28, 0, 0, .18), (.22, 0, 0, .14), .90)
    return keys(t, (0, G), (.32, U), (.5, D), (.62, D), (1, G))


def c_block(t, kind):
    G = _guard(kind)
    j = math.exp(-((t - .5) / .10) ** 2)
    B = Pose(G, spine=(-.10 + .22 * j, 0, -.35), chest=(-.05 + .1 * j, 0, -.35), head=(.12, 0, .6))
    legs(B, (-.30, 0, 0, .18), (.22, 0, 0, .14), .84 - .03 * j, py=-.05 * j)
    arm(B, 'L', 1.25 - .25 * j, .02, z=-.75, el=1.30 + .2 * j)
    arm(B, 'R', .2, .45, el=1.6, wr=.3)
    return B


def c_cheer(t, kind):
    b = .5 + .5 * math.sin(t * TAU)
    P = Pose(spine=(.05 + .05 * b, 0, -.05), chest=(.08, 0, .05), head=(.22 + .08 * b, 0, 0), capeU=(.05, 0, 0))
    legs(P, (.06, 0, 0, .17), (-.05, 0, 0, .17), .935 + .02 * b)
    arm(P, 'R', 2.45 + .35 * b, .22, el=.55 - .35 * b, wr=0)
    P['dirwrR'] = (.10, .20 - .25 * b, 1.0)
    arm(P, 'L', .6 + .2 * b, .35, z=-.3, el=1.25)
    return P


def c_shoot(t, kind):
    """Okçu: çek (0-.45) → bırak (.5) → indir"""
    k = float(ss(.08, .42, t)) * (1 - float(ss(.50, .52, t)))
    P = Pose(spine=(.04, 0, -.55), chest=(.10, 0, -.80), head=(-.02, 0, 1.25), capeU=(.0, 0, 0))
    legs(P, (-.16, 0, 0, .22), (.16, 0, 0, .18), .925)
    up = float(ss(.0, .25, t)) * (1 - float(ss(.80, 1, t)))
    arm(P, 'L', .6 + 1.10 * up, .10 + 1.05 * up, el=.08, wr=.0, wry=.0)
    arm(P, 'R', .55 + .95 * up, .20 + .95 * k, z=-.3 * k, el=1.1 + 1.25 * k, wr=0)
    P['dirwrL'] = (0, 1.0, .55 * up - .6 * (1 - up))
    return P


def c_death(t, kind):
    """Geriye savrularak yere serilir"""
    a = float(ss(0, .22, t))
    f = float(np.clip((t - .10) / .62, 0, 1)) ** 1.8
    q = float(ss(.70, .80, t)) * (1 - float(ss(.80, .95, t)))
    P = Pose(spine=(.35 * a - .25 * f, .15 * a, .2 * a), chest=(.30 * a - .25 * f, 0, .25 * a), head=(.55 * a - .35 * f, .2 * f, .3 * a), capeU=(-.3 * a + .3 * f, 0, 0))
    legs(P, (.05 + .10 * a, .10 * a, 0, .15), (-.14, 0, 0, .18), .95 - .12 * a)
    P['@root'] = (0, -.35 * a - .55 * f, .10 * f + .03 * q)
    P['root'] = (1.50 * f, .12 * f, .25 * f)
    for s, x in (('R', 1.1), ('L', .7)):
        h = np.array(P['hip' + s])
        P['hip' + s] = tuple(h * (1 - .6 * f) + np.array((x * .45, 0, 0)) * f)
        P['kn' + s] = (P['kn' + s][0] * (1 - .5 * f) - .55 * x * f * (1 - .4 * float(ss(.75, 1, t))), 0, 0)
    arm(P, 'R', .8 + 1.4 * a - 1.3 * f, .6 + .7 * f, el=.9 - .5 * f, wr=.2)
    arm(P, 'L', .9 + .9 * a - .9 * f, .5 + .6 * f, el=1.1 - .6 * f)
    return P


def c_death2(t, kind):
    """Dizlerinin üstüne çöküp yüzüstü düşer"""
    a, f = float(ss(0, .42, t)), float(np.clip((t - .46) / .34, 0, 1)) ** 1.9
    P = Pose(spine=(-.30 * a + .15 * f, 0, .15 * a), chest=(-.28 * a + .2 * f, .1 * a, 0), head=(-.35 * a + .5 * f, 0, .3 * f), capeU=(.2 * a, 0, 0))
    P['@pelvis'] = (0, .0, -.44 * a + .02 * f)
    for s, o in (('R', 0), ('L', .12)):
        P['hip' + s] = (.28 * a * (1 - f) + o * f, 0, 0)
        P['kn' + s] = (-1.75 * a * (1 - f) - .25 * f, 0, 0)
        P['an' + s] = (-.7 * a, 0, 0)
    P['@root'] = (0, .25 * f, .52 * f * 0 + .12 * f)
    P['root'] = (-1.50 * f, 0, 0)
    P['@pelvis'] = (0, -.18 * a * (1 - f), -.44 * a * (1 - f))
    arm(P, 'R', .6 * a + 1.6 * f, .3 + .3 * f, el=.9, wr=.2)
    arm(P, 'L', .7 * a + 1.3 * f, .3 + .5 * f, el=1.0)
    return P


def _horse(P, t, amp, rear=0.0):
    s = math.sin(t * TAU)
    P['hb'] = (.10 * amp * math.sin(t * TAU + .5) + rear, 0, 0)
    P['@hb'] = (0, 0, .09 * amp * math.sin(t * TAU + 1.7) + .30 * rear)
    P['hn'] = (-.18 * amp * math.sin(t * TAU + .5) - .10 * amp - .3 * rear, 0, 0)
    P['hh'] = (.10 * amp * s - .15 * rear, 0, 0)
    P['ht'] = (-.55 * amp + .15 * s - .2, 0, .15 * math.sin(t * TAU))
    for l, ph in (('bl', .00), ('br', .12), ('fl', .42), ('fr', .56)):
        u = (t + ph) % 1
        sw = math.cos(u * TAU)                      # + : öne uzanmış
        lift = max(0.0, math.sin(u * TAU - math.pi))        # öne gelirken katlanır
        f = l[0] == 'f'
        P[l + 'U'] = ((.72 if f else .62) * amp * sw + (.12 if f else -.05) * amp + (1.0 if f else -.25) * rear, 0, 0)
        P[l + 'L'] = ((-1.35 if f else -1.0) * amp * lift - (1.5 * rear if f else -.2 * rear) + (0 if f else .10 * amp * max(0, -sw)), 0, 0)
        P[l + 'H'] = (-.9 * amp * lift, 0, 0)
    return P


def _seat(P, b=0.0, lean=0.0):
    P['@pelvis'] = (0, -.06, .70)
    P['pelvis'] = (0, 0, 0)
    for s in 'RL':
        q = 1 if s == 'R' else -1
        P['hip' + s] = (.80, -.80 * q, 0)
        P['kn' + s] = (-.90, .62 * q, 0)
        P['an' + s] = (.15, 0, 0)
    P['spine'] = (-.06 - lean - .05 * b, 0, 0)
    P['chest'] = (-.04 - .6 * lean, 0, 0)
    P['head'] = (.10 + lean, 0, 0)
    return P


def c_hidle(t, kind):
    P = _horse(Pose(), t, 0.0)
    P['hn'], P['hh'], P['ht'] = (-.05 + .06 * math.sin(t * TAU), 0, .05 * math.sin(t * TAU)), (.1 * math.sin(t * TAU + .7), 0, 0), (0, .15 * math.sin(t * TAU), 0)
    return carry(_seat(P), kind)


def c_gallop(t, kind):
    P = _seat(_horse(Pose(), t, 1.0), math.sin(t * TAU), .28)
    P['capeU'], P['capeL'] = (-.85 + .15 * math.sin(t * TAU), 0, 0), (-.25 + .3 * math.sin(t * TAU - 1), 0, 0)
    arm(P, 'L', .62, .20, z=-.3, el=1.1)
    if kind == 'spear':
        arm(P, 'R', -.25, .12, el=1.40)
        P['dirwrR'] = (.02, 1, -.02)
    elif kind == 'banner':
        carry(P, kind, 0, True)
    else:
        arm(P, 'R', 2.1 + .1 * math.sin(t * TAU), .35, el=.75, wr=.1)
    return P


def c_hwalk(t, kind):
    P = _seat(_horse(Pose(), t, .38), .4 * math.sin(2 * t * TAU), .02)
    return carry(P, kind, .5 * math.sin(2 * t * TAU))


def c_hattack(t, kind):
    P = _seat(_horse(Pose(), t * 1.0, .25, .12 * math.sin(t * math.pi)), 0, .15)
    k = float(ss(.1, .36, t)) * (1 - float(ss(.40, .52, t)))
    arm(P, 'L', .62, .20, z=-.3, el=1.1)
    arm(P, 'R', .65 + 1.9 * k, .55, el=.4 + .6 * k, wr=0)
    P['spine'] = (-.30 + .35 * k, .20 * (1 - k), -.3 * k)
    return P


CLIPS = {'idle': c_idle, 'walk': c_walk, 'run': c_run, 'attack': c_attack, 'slash': c_slash, 'block': c_block, 'cheer': c_cheer, 'shoot': c_shoot,
         'death': c_death, 'death2': c_death2, 'hidle': c_hidle, 'gallop': c_gallop, 'hattack': c_hattack, 'hwalk': c_hwalk}
LOOPS = {'idle', 'walk', 'run', 'cheer', 'hidle', 'gallop', 'hwalk'}
ORDER = [b for b in BONES]


def solve(P):
    """Duruş → [NB, 12] kemik dönüşümleri (dinlenme → dünya)"""
    R, T = np.zeros((NB, 3, 3)), np.zeros((NB, 3))
    hb = 'hb' in P
    for b in ORDER:
        i = BI[b]
        r = eul(*P[b]) if b in P else np.eye(3)
        tr = np.array(P.get('@' + b, (0, 0, 0)), float)
        p = PAR[b]
        if b == 'pelvis' and hb:                    # binici: atın sırtıyla birlikte hareket
            j = BI['hb']
            bR, bT = _HB
            R[i], T[i] = bR @ r, bR @ (RP[i] + tr - RP[j]) + bT
            continue
        if p is None:
            R[i], T[i] = r, RP[i] + tr
        else:
            j = BI[p]
            R[i], T[i] = R[j] @ r, R[j] @ (RP[i] - RP[j] + tr) + T[j]
            if 'dir' + b in P:                      # silah/yay ekseni (dinlenmede +y) dünyada bu yöne baksın
                y = np.array(P['dir' + b], float)
                y = R[0] @ y / np.linalg.norm(y)
                x = R[j][:, 0] if b == 'wrR' else R[0] @ np.array((0, 0, 1.))
                x = x - y * (x @ y)
                x /= np.linalg.norm(x) + 1e-9
                R[i] = np.stack([x, y, np.cross(x, y)], 1)
        if b == 'root' and hb:
            rr = eul(*P['hb'])
            _set_hb((R[i] @ rr, R[i] @ (RP[BI['hb']] - RP[i] + np.array(P.get('@hb', (0, 0, 0)), float)) + T[i]))
    M = np.zeros((NB, 12))
    M[:, :9] = R.reshape(NB, 9)
    M[:, 9:] = T - np.einsum('nij,nj->ni', R, RP)
    return M, R, T


_HB = None


def _set_hb(v):
    global _HB
    _HB = v


def skin(msh, P):
    M, _, _ = solve(P)
    X = msh['W'] @ M
    v = msh['V']
    return np.stack([X[:, 0] * v[:, 0] + X[:, 1] * v[:, 1] + X[:, 2] * v[:, 2] + X[:, 9],
                     X[:, 3] * v[:, 0] + X[:, 4] * v[:, 1] + X[:, 5] * v[:, 2] + X[:, 10],
                     X[:, 6] * v[:, 0] + X[:, 7] * v[:, 1] + X[:, 8] * v[:, 2] + X[:, 11]], -1)


def hand(P, s='R', off=(0, 0, 0)):
    """Elin dünya dönüşümü (R 3x3, konum): sancak kumaşı, meşale alevi, ok çıkışı için"""
    _, R, T = solve(P)
    i = BI['wr' + s]
    return R[i], T[i] + R[i] @ (np.array((0, .004, -.058)) + np.asarray(off, float))
