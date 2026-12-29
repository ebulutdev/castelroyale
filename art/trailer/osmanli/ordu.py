# Niğbolu (1396) orduları: yeniçeri, azap okçusu, sipahi, sancaktar, tuğcu + beyaz/kırmızı haçlı şövalyeler.
# Gövde iskeleti ve duruşlar krallik/asker.py ile ortaktır; burada yalnızca kıyafet, başlık, silah ve malzemeler var.
import math, os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(D, '..', 'krallik'))
import asker as A

TAU = 2 * math.pi
YENI = ['kece', 'dolama', 'salvar', 'kusak', 'cizme', 'kil', 'hasir']            # keçe börk, üst kaftan, şalvar, kuşak, çizme, at kılı (tuğ), hasır kalkan
for _m in YENI:
    if _m not in A.MI:
        A.MI[_m] = len(A.MATS)
        A.MATS.append(_m)
W1, mixw, ss, REST = A.W1, A.mixw, A.ss, A.REST
w_t = lambda z: mixw(('pelvis', 1 - ss(1.0, 1.10, z)), ('spine', ss(1.0, 1.10, z) * (1 - ss(1.18, 1.30, z))), ('chest', ss(1.18, 1.30, z)))


def etek(m, mat, zalt, gen=1., mounted=False, seg=44):
    """omuzdan dize inen, önü açık kaftan"""
    z = np.r_[np.linspace(1.475, 1.12, 9), np.linspace(1.06, zalt, 12)]
    k = np.clip((1.08 - z) / .5, 0, 1)
    rx = np.interp(z, [.56, 1.0, 1.10, 1.25, 1.34, 1.43, 1.475], [.300 * gen, .198, .182, .200, .212, .194, .118])
    ry = np.interp(z, [.56, 1.0, 1.10, 1.25, 1.34, 1.43, 1.475], [.250 * gen, .158, .146, .154, .152, .136, .100])
    a = np.arange(seg) / seg * TAU
    fold = 1 + (k[:, None] ** .8) * (.080 * np.sin(a * 8 + .6) + .05 * np.sin(a * 5 + 2.1) + .03 * np.sin(a * 17)) + .008 * np.sin(a * 11 + z[:, None] * 22)
    P = np.stack([rx[:, None] * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .92 * fold, ry[:, None] * np.sin(a) * fold, np.repeat(z[:, None], seg, 1)], -1)
    sR = ss(-.5, .5, np.cos(a))[None] * np.ones_like(P[..., 0])
    kk = np.repeat(ss(.98, .74, z)[:, None] * .86, seg, 1)
    zt = np.repeat(z[:, None], seg, 1).ravel()
    wb = w_t(zt) * (1 - kk.ravel()[:, None])
    wb += (mixw(('hipR', sR.ravel()), ('hipL', 1 - sR.ravel())) if not mounted else W1('pelvis')) * kk.ravel()[:, None]
    ix = np.arange(len(z) * seg).reshape(len(z), seg)
    f = np.stack([ix[:-1], ix[1:], np.roll(ix, -1, 1)[1:], np.roll(ix, -1, 1)[:-1]], -1)
    low = z[:-1] < .99
    on = {seg // 4, seg // 4 - 1}
    f = np.concatenate([f[~low].reshape(-1, 4), f[low][:, [i for i in range(seg) if i not in on]].reshape(-1, 4)])
    m.add(P.reshape(-1, 3), f, mat, wb)


def bork(m):
    """yeniçeri börkü: dik yükselir, arkaya devrilip enseye iner (yatırtma) + alın şeridi + kaşıklık"""
    H = W1('head')
    P = np.array([(0, .004, 1.690), (0, .0, 1.76), (0, -.012, 1.86), (0, -.035, 1.955), (0, -.085, 2.02), (0, -.150, 2.025), (0, -.205, 1.965), (0, -.232, 1.86), (0, -.240, 1.72), (0, -.236, 1.57), (0, -.228, 1.46)])
    d = np.gradient(P, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    B = np.cross(d, (1., 0, 0))
    rx = np.array([.106, .104, .100, .097, .095, .094, .094, .096, .100, .106, .110])
    rb = np.array([.124, .118, .104, .088, .070, .056, .044, .034, .028, .024, .018])
    fw = ss(1.62, 1.50, P[:, 2]) * (np.arange(len(P)) > 6)
    m.loft(P, rx[:, None] * np.array((1., 0, 0)), rb[:, None] * B, 'kece', mixw(('head', 1 - .6 * fw), ('chest', .6 * fw + 1e-9)), seg=22, power=2.1)
    m.rings([1.682, 1.690, 1.735, 1.742], [.107, .112, .110, .104], [.125, .131, .128, .121], 'brass', H, seg=26, cap=(False, False))
    m.tube((0, .126, 1.70), (0, .112, 1.86), .013, .010, 'brass', H, seg=8)
    m.tube((0, .114, 1.85), (0, .070, 2.10), .012, .002, 'linen', H, seg=6, n=4, flat=.35)


def bas(m, biyik=True, sakal=False):
    H = W1('head')
    m.ball((0, .012, 1.668), (.076, .092, .112), 'skin', H, seg=18, n=12)
    m.ball((0, .100, 1.655), (.012, .022, .024), 'skin', H, seg=8, n=5)
    m.tube((0, 0, 1.46), (0, .004, 1.60), .062, .058, 'skin', mixw(('chest', np.array([.6, .2])), ('head', np.array([.4, .8]))), seg=12)
    for q in (-1, 1):
        m.ball((q * .030, .083, 1.682), (.013, .012, .007), 'dark', H, seg=8, n=5)
        m.ball((q * .030, .090, 1.700), (.018, .010, .005), 'fur', H, seg=8, n=4)
        m.ball((q * .078, .004, 1.665), (.010, .020, .030), 'skin', H, seg=8, n=5)
        if biyik:
            m.tube((q * .003, .106, 1.628), (q * .052, .078, 1.612), .0105, .004, 'fur', H, seg=6, n=3)
    if sakal:
        m.ball((0, .050, 1.590), (.060, .056, .058), 'fur', H, seg=14, n=8)


def kilic(m, R):
    """kilij: geriye kavisli, ucu genişleyen (yelmanlı) namlu"""
    g = np.array(REST['wrR']) + (0, .004, -.058)
    m.tube(g + (0, -.085, -.012), g + (0, .065, 0), .0135, .0125, 'leather', R, seg=10)
    m.ball(g + (0, -.098, -.020), (.017, .020, .022), 'brass', R, seg=10, n=6)
    m.tube(g + (0, .072, -.085), g + (0, .072, .085), .008, .008, 'brass', R, seg=8)
    t = np.linspace(0, 1, 12)
    o = np.zeros(12)
    hw = np.interp(t, [0, .60, .72, .86, 1.], [.0175, .0165, .0215, .0190, .001])
    C = np.stack([o + g[0], g[1] + .075 + .80 * t - .05 * t ** 3, g[2] + .20 * t ** 2.1], -1)
    d = np.gradient(C, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    up = np.cross((1., 0, 0), d)
    m.loft(C, (hw * .17)[:, None] * np.array((1., 0, 0)), hw[:, None] * up, 'steel', R, seg=8, power=1.4)


def kalkan(m, r=.29):
    """yuvarlak hasır kalkan: çelik göbekli, renkli sargılı"""
    c = np.array(REST['elL']) * .42 + np.array(REST['wrL']) * .58 + np.array((-.070, .02, .02))
    EL = W1('elL')
    a = np.linspace(0, TAU, 33)
    for r0, r1, mat, y in ((0, .085, 'steel', .012), (.080, .165, 'kusak', .004), (.160, .235, 'hasir', .002), (.230, r, 'dolama', 0.)):
        q = np.linspace(r0, r1, 4)[:, None]
        X = -.115 * np.sqrt(np.clip(1 - (q / (r * 1.12)) ** 2, 0, 1)) - y
        m.sheet(np.stack([X + 0 * a, q * np.cos(a), q * np.sin(a)], -1)[:, ::-1] + c + (.045, 0, 0), mat, EL)
    q = np.linspace(0, r, 5)[:, None]
    m.sheet(np.stack([-.115 * np.sqrt(np.clip(1 - (q / (r * 1.12)) ** 2, 0, 1)) + .008 + 0 * a, q * np.cos(a), q * np.sin(a)], -1) + c + (.045, 0, 0), 'leather', EL)
    P = np.stack([np.full(25, -.115 * math.sqrt(1 - 1 / 1.12 ** 2)), r * np.cos(np.linspace(0, TAU, 25)), r * np.sin(np.linspace(0, TAU, 25))], -1) + c + (.045, 0, 0)
    for p, q_ in zip(P[:-1], P[1:]):
        m.tube(p, q_, .010, .010, 'brass', EL, seg=6, cap=(False, False))


def yay(m, L):
    """kısa, uçları öne kıvrık kompozit Türk yayı"""
    gl = np.array(REST['wrL']) + (0, .004, -.058)
    t = np.linspace(-1, 1, 23)
    a = np.abs(t)
    P = np.stack([gl[0] + t * .60, np.full(23, gl[1]), gl[2] + .02 + .235 * a ** 1.35 - .115 * ss(.72, 1., a)], -1)
    for i in range(22):
        r0, r1 = (.0155 - .008 * a[j] + .004 * (a[j] > .85) for j in (i, i + 1))
        m.tube(P[i], P[i + 1], r0, r1, 'wood', L, seg=8, cap=(False, False))
    m.tube(P[2], P[-3], .0024, .0024, 'linen', L, seg=4)


def osmanli(kind, mounted=False):
    """kind: yeni (kılıç+kalkan), yeniok (börk+yay), azap (sarık+yay), sipahi (miğfer+ayna zırh+mızrak+kalkan), sancak (direk), tug (at kuyruğu)"""
    m = A.Mesh()
    zirh = kind == 'sipahi'
    ok = kind in ('yeniok', 'azap')
    z = np.array([.86, .92, 1.0, 1.08, 1.16, 1.25, 1.34, 1.42, 1.47, 1.50, 1.53])
    m.rings(z, [.155, .172, .165, .155, .160, .178, .192, .180, .135, .085, .066], [.120, .128, .122, .115, .120, .130, .132, .118, .098, .078, .068], 'mail' if zirh else 'linen', w_t(z), seg=22, power=2.25)
    etek(m, 'mail' if zirh else 'dolama', .66 if not ok else .72, 1.05 if not zirh else .95, mounted)
    if not zirh:                                                     # çapraz kaytan ilikler
        for i in range(6):
            m.box((0, .163 - .006 * abs(i - 2.5), 1.41 - .052 * i), (.075 - .004 * i, .006, .0055), 'brass', w_t(np.array([1.41 - .052 * i])))
        m.rings([1.440, 1.462, 1.490, 1.505], [.150, .128, .098, .084], [.122, .112, .096, .082], 'kusak', W1('chest'), seg=20, cap=(False, False))
    else:                                                            # çar-ayna: göğüste ve sırtta yuvarlak çelik ayna
        a = np.linspace(0, TAU, 29)
        for q in (1, -1):
            for r0, r1, mat, y in ((0, .108, 'steel', .020), (.104, .128, 'brass', .016)):
                r = np.linspace(r0, r1, 4)[:, None]
                S_ = np.stack([r * np.cos(a), q * (.158 + y - .55 * r ** 2 + 0 * a), 1.275 + r * np.sin(a)], -1)
                m.sheet(S_ if q < 0 else S_[:, ::-1], mat, mixw(('chest', .75), ('spine', .25)))
    m.rings([1.000, 1.012, 1.060, 1.108, 1.120], [.186, .200, .205, .198, .182], [.146, .160, .166, .158, .142], 'kusak', W1('spine'), seg=26, power=2.2, cap=(False, False), fold=lambda a, t: 1 + .012 * np.sin(t * 26 + a * 2))
    m.tube((.09, .160, 1.04), (.115, .185, .74), .030, .040, 'kusak', mixw(('spine', np.array([1, .6, .2, 0])), ('hipR', np.array([0, .4, .8, 1.]))), seg=8, n=4, flat=.35, side=(0, 1, 0))
    if kind in ('yeni', 'sancak', 'tug', 'yeniok', 'sipahi'):        # kın
        m.tube((-.185, .06, 1.02), (-.255, -.30, .60), .022, .018, 'leather', mixw(('pelvis', .7), ('hipL', .3)), flat=.45, seg=8, n=3)
        m.tube((-.250, -.28, .62), (-.262, -.37, .575), .020, .010, 'brass', mixw(('pelvis', .7), ('hipL', .3)), flat=.5, seg=8)
    for s, q in (('R', 1), ('L', -1)):
        J = lambda b: np.array(REST[b + s])
        sh, el, wr, kn, an = J('sh'), J('el'), J('wr'), J('kn'), J('an')
        kol = 'mail' if zirh else 'dolama'
        A.limb(m, sh + (0, 0, .015), el, wr + (0, 0, .02), .074, .064, .044, kol, ('sh' + s, 'el' + s), swell=.8, mid=.3)
        m.ball(sh + (0, 0, .0), (.082, .086, .066), kol, mixw(('sh' + s, .6), ('chest', .4)), seg=14, n=6, lo=-.3)
        if zirh:                                                     # kolçak
            m.rings(np.linspace(el[2] - .03, wr[2] + .02, 5), [.056, .058, .054, .048, .050], [.058, .060, .056, .050, .052], 'steel', W1('el' + s), cx=np.linspace(el[0], wr[0], 5), cy=np.linspace(el[1], wr[1], 5), seg=14)
        # şalvar: dizde bol, baldırda büzgülü
        zz = np.array([.99, .92, .82, .70, .60, .52, .45, .39, .335, .30])
        rr = np.array([.100, .124, .140, .146, .146, .142, .130, .108, .078, .062])
        w1 = ss(.58, .42, zz)
        m.rings(zz, rr, rr * 1.05, 'salvar', mixw(('hip' + s, 1 - w1), ('kn' + s, w1)), cx=np.interp(zz, [.3, .99], [an[0], J('hip')[0] + q * .004]), cy=np.interp(zz, [.3, .5, .99], [-.005, .006, 0]), seg=24,
                fold=lambda a, t: 1 + (.03 + .05 * t) * np.sin(a * 10 + 3 * t) + .02 * np.sin(a * 6 - 14 * t))
        m.rings([.36, .345, .24, .10], [.066, .072, .062, .056], [.070, .078, .066, .062], 'cizme', W1('kn' + s), cx=kn[0], cy=np.linspace(0, -.008, 4), seg=14)
        yb = np.array([-.075, -.05, .0, .06, .12, .165, .195])
        hz = np.array([.05, .075, .085, .062, .045, .034, .014])
        rw = np.array([.030, .040, .044, .048, .044, .030, .010])
        o = np.zeros(7)
        m.loft(np.stack([o + an[0], yb + an[1], hz + .002 + np.array([0, 0, 0, 0, 0, .008, .034])], -1), np.stack([rw, o, o], -1), np.stack([o, o, hz], -1), 'cizme', W1('an' + s), seg=12, power=2.3)
        g = 'skin'
        m.rings([wr[2] + .045, wr[2] + .02, wr[2]], [.040, .034, .032], [.044, .040, .038], g, W1('wr' + s), cx=wr[0], cy=wr[1], seg=12)
        m.ball(wr + (0, .004, -.052), (.034, .044, .050), g, W1('wr' + s), seg=12, n=7)
        for i in range(4):
            m.ball(wr + (-q * .012, .034 - .022 * i, -.076), (.024, .0125, .022), g, W1('wr' + s), seg=8, n=5)
        m.ball(wr + (-q * .028, .032, -.045), (.015, .017, .028), g, W1('wr' + s), seg=8, n=5)
    bas(m, True, kind in ('azap', 'sipahi', 'tug'))
    H = W1('head')
    if kind in ('yeni', 'yeniok', 'sancak'):
        bork(m)
    elif kind in ('azap', 'tug'):                                    # kırmızı külah üzerine sarık
        m.ball((0, -.004, 1.745), (.092, .106, .150), 'dolama', H, seg=18, n=8, lo=-.1)
        for i in range(4):
            r = .128 - .006 * abs(i - 1.2)
            m.rings(np.array([1.700, 1.712, 1.735, 1.752, 1.762]) + .022 * i, [.100, r, r + .010, r, .098], [.114, r + .014, r + .026, r + .012, .110], 'kece', H, seg=24, cap=(False, False), fold=lambda a, t: 1 + .02 * np.sin(a * 3 + i * 1.7))
    else:                                                            # sarıklı (yivli) miğfer + zincir peçelik
        zz = np.array([1.672, 1.69, 1.73, 1.79, 1.85, 1.91, 1.96, 2.01, 2.05])
        r = np.array([.112, .118, .128, .126, .108, .074, .040, .016, .003])
        m.rings(zz, r, r * 1.12, 'steel', H, seg=48, cap=(False, True), fold=lambda a, t: 1 + .035 * np.sin(a * 16 + t * 5) * np.sin(np.pi * np.clip(t * 1.5, 0, 1)))
        m.rings([1.668, 1.674, 1.700, 1.706], [.112, .120, .121, .113], [.126, .134, .135, .127], 'brass', H, seg=26, cap=(False, False))
        m.box((0, .139, 1.655), (.006, .005, .060), 'brass', H)
        sg = 26
        a = np.arange(sg) / sg * TAU
        zz = np.array([1.43, 1.49, 1.55, 1.61, 1.675])
        P = np.stack([np.array([.205, .165, .128, .112, .110])[:, None] * np.cos(a), np.array([.155, .140, .126, .122, .124])[:, None] * np.sin(a), np.repeat(zz[:, None], sg, 1)], -1)
        ix = np.arange(5 * sg).reshape(5, sg)
        f = np.stack([ix[:-1], np.roll(ix, -1, 1)[:-1], np.roll(ix, -1, 1)[1:], ix[1:]], -1)
        hole = np.zeros((4, sg), bool)
        hole[2:, 3:10] = True
        wz = ss(1.47, 1.57, zz).repeat(sg)
        m.add(P.reshape(-1, 3), f[~hole], 'mail', mixw(('chest', 1 - wz), ('head', wz)))
    R, L = W1('wrR'), W1('wrL')
    g = np.array(REST['wrR']) + (0, .004, -.058)
    if kind == 'yeni':
        kilic(m, R)
        kalkan(m)
    if kind == 'sipahi':                                             # mızrak + kırmızı flama + kalkan
        m.tube(g + (0, -.95, 0), g + (0, 1.75, 0), .0145, .0115, 'wood', R, seg=10, n=3)
        t = np.array([0, .12, .35, 1.0])
        o = np.zeros(4)
        hw = np.array([.012, .024, .024, .001])
        m.loft(np.stack([o + g[0], g[1] + 1.73 + .26 * t, o + g[2]], -1), np.stack([hw * .3, o, o], -1), np.stack([o, o, hw], -1), 'steel', R, seg=8, power=1.4)
        u, v = np.linspace(0, 1, 8)[:, None], np.linspace(-1, 1, 4)[None]
        m.sheet(np.stack([g[0] - .02 - .50 * u + 0 * v, g[1] + 1.60 + .10 * v * (1 - .8 * u) - .10 * u, g[2] + .05 * np.sin(u * 7) + 0 * v], -1), 'dolama', R)
        kalkan(m, .27)
    if kind in ('sancak', 'tug'):
        L_ = 2.95 if kind == 'sancak' else 2.35
        m.tube(g + (0, -1.15, 0), g + (0, L_, 0), .019, .015, 'dolama' if kind == 'tug' else 'wood', R, seg=10, n=4)
        m.ball(g + (0, L_ + .06, 0), (.052, .062, .052), 'brass', R, seg=12, n=8)
        if kind == 'sancak':                                         # hilal alem
            a = np.linspace(-2.3, 2.3, 13)
            P = g + np.stack([.085 * np.sin(a), L_ + .235 - .085 * np.cos(a), 0 * a], -1)
            for i in range(12):
                m.tube(P[i], P[i + 1], .004 + .010 * math.cos(a[i] * .62), .004 + .010 * math.cos(a[i + 1] * .62), 'brass', R, seg=6, cap=(False, False))
        else:                                                        # at kuyrukları: direk boyunca sarkan kıllar (dinlenmede -y = aşağı)
            r = np.random.default_rng(5)
            for y0 in (L_ - .02, L_ - .75):
                m.tube(g + (0, y0 - .03, 0), g + (0, y0 + .02, 0), .040, .034, 'brass', R, seg=10)
                for i in range(46):
                    a_ = r.uniform(0, TAU)
                    l_ = r.uniform(.46, .68)
                    p0 = g + (.030 * math.cos(a_), y0 - .02, .030 * math.sin(a_))
                    p1 = g + (.11 * math.cos(a_), y0 - .06 - l_ * .5, .11 * math.sin(a_))
                    p2 = g + (.10 * math.cos(a_ + .2), y0 - .04 - l_, .10 * math.sin(a_ + .2))
                    m.tube(p0, p1, .009, .011, 'kil', R, seg=4, cap=(False, False))
                    m.tube(p1, p2, .011, .002, 'kil', R, seg=4, cap=(False, False))
    if ok:
        yay(m, L)
        # sadak: belde, sağ kalçada
        W_ = mixw(('pelvis', .7), ('hipR', .3))
        m.tube((.185, -.05, .74), (.215, -.12, 1.06), .040, .060, 'leather', W_, seg=12, flat=.6)
        for i in range(9):
            a_ = i * 2.4
            q = np.array((.215 + .030 * math.cos(a_), -.12 + .020 * math.sin(a_), 1.05))
            m.tube(q, q + (.02, -.035, .16), .004, .004, 'wood', W_, seg=5)
            m.box(q + (.018, -.032, .14), (.002, .013, .030), 'linen', W_)
    return m.done()


def at(osm):
    """Osmanlı atı: örtüsüz, kırmızı haşa ve püsküllü koşum. Haçlı atı: tam örtülü, haçlı (asker.horse)"""
    h = A.horse()
    if not osm:
        return h
    keep = h['M'] != A.MI['cloth']
    keep &= h['M'] != A.MI['steel']
    m = A.Mesh()
    n, k = 9, 15
    t, u = np.linspace(-1, 1, n)[:, None], np.linspace(-1, 1, k)[None]
    an = u * 1.75 + 0 * t
    m.sheet(np.stack([.325 * np.sin(an), -.08 + .42 * t + 0 * u, 1.27 + .345 * np.cos(an) - .10 * np.abs(u) ** 3], -1)[:, ::-1], 'dolama', W1('hb'))
    for q in (-1, 1):
        for i in range(5):
            y = -.42 + .17 * i
            m.tube((q * .322, y, 1.10), (q * .326, y, 1.00), .012, .020, 'brass', W1('hb'), seg=6)
    for i in range(9):                                               # göğüs püskülleri
        a = (i - 4) / 4 * 1.2
        p = np.array((.26 * math.sin(a), .52 + .26 * math.cos(a), 1.24))
        m.tube(p, p - (0, 0, .13), .010, .024, 'kusak', W1('hb'), seg=6)
    e = m.done()
    n0 = len(h['V'])
    return dict(V=np.r_[h['V'], e['V']], F=np.r_[h['F'][keep], e['F'] + n0], M=np.r_[h['M'][keep], e['M']], W=np.r_[h['W'], e['W']], UV=np.r_[h['UV'], e['UV']])


def atli(b, h):
    n = len(h['V'])
    return dict(V=np.r_[h['V'], b['V']], F=np.r_[h['F'], b['F'] + n], M=np.r_[h['M'], b['M']], W=np.r_[h['W'], b['W']], UV=np.r_[h['UV'], b['UV']], rider=True)


# tür → (ağ üretici, duruş türü (asker.CLIPS), atlı mı)
TUR = {'yeni': (lambda: osmanli('yeni'), 'knight', 0), 'yeniok': (lambda: osmanli('yeniok'), 'archer', 0), 'azap': (lambda: osmanli('azap'), 'archer', 0),
       'sancak': (lambda: osmanli('sancak'), 'banner', 0), 'tug': (lambda: osmanli('tug'), 'banner', 0), 'sipahi': (lambda: atli(osmanli('sipahi', True), at(True)), 'spear', 1),
       'sovalye': (lambda: A.human('knight'), 'knight', 0), 'silahli': (lambda: A.human('arms'), 'arms', 0), 'mizrakli': (lambda: A.human('spear'), 'spear', 0),
       'hsancak': (lambda: A.human('banner'), 'banner', 0), 'atlisov': (lambda: atli(A.human('spear', True), at(False)), 'spear', 1), 'atlisov2': (lambda: atli(A.human('knight', True), at(False)), 'knight', 1)}
