# Baş şövalye (yakın plan): perçinli büyük miğfer, gerçek halkalardan zincir boyunluk, kapitone gambeson, çizik/ezik çelik.
import bpy, math, os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(D, '..', 'krallik'))
import malzeme as ML, asker as A
TAU = 2 * math.pi
TMP = None
XM = ['h_miger', 'h_halka', 'h_gambeson', 'h_deri', 'h_karanlik', 'h_pirinc', 'h_kilic']


def celik(name, uvattr=None, scale=2.2, koyu=1., ayna=False, isirik=1., kabart=.55):
    """aşınmış, çizilmiş, ezik çelik. uvattr: doğrudan uv; yoksa dinlenme konumundan kutu izdüşümü"""
    n = ML.N(name)
    p = n.attr('rest')
    img = bpy.data.images.get('celik.png') or bpy.data.images.load(os.path.join(TMP, 'celik.png'))
    img.colorspace_settings.name = 'Non-Color'
    t = n.n('ShaderNodeTexImage', projection='FLAT' if uvattr else 'BOX', interpolation='Cubic')
    t.image = img
    if not uvattr:
        t.projection_blend = .25
    n.set(t.inputs[0], n.vm('MULTIPLY', n.attr(uvattr) if uvattr else p, (scale,) * 3))
    c_ = n.sep(t.outputs[0])
    scr, dent, rust = c_[0], c_[1], c_[2]
    big, brush = n.noise(p, 7, 6, .6), n.noise(n.vm('MULTIPLY', p, (1, 1, .06)), 260, 3)
    c = n.mix(n.rng(big, .32, .70), (.56 * koyu, .565 * koyu, .575 * koyu), (.34 * koyu, .335 * koyu, .33 * koyu))
    c = n.mix(n.math('MULTIPLY', n.rng(dent, .75, .30), .45), c, (.16, .15, .14))
    ru = n.math('MULTIPLY', rust, .75 * isirik)
    c = n.mix(ru, c, n.mix(n.noise(p, 60, 5), (.075, .032, .014), (.20, .085, .035)))
    c = n.mix(n.math('MULTIPLY', scr, .75), c, (.80, .80, .79))
    ro = n.math('ADD', n.rng(big, .3, .72, .17, .36), n.math('MULTIPLY', brush, .13))
    ro = n.math('ADD', ro, n.math('ADD', n.math('MULTIPLY', ru, .45), n.math('MULTIPLY', scr, .12)), clamp=True)
    h = n.math('ADD', n.math('MULTIPLY', dent, 5.), n.math('ADD', n.math('MULTIPLY', scr, -.45), n.math('MULTIPLY', n.noise(p, 28, 4), .8)))
    n.surf(c, ro, n.math('MULTIPLY_ADD', ru, -.8, .97), n.bump(h, kabart, .0035), snow=0.)
    return n.m


def malzemeler():
    M = {'h_miger': celik('h_miger', 'uv', 1., .84, kabart=.26)}
    n = ML.N('h_halka')
    p = n.attr('rest')
    c = n.mix(n.rng(n.noise(p, 9, 5), .4, .7), (.230, .235, .245), (.105, .090, .078))
    n.surf(c, n.rng(n.noise(p, 40, 3), .3, .7, .30, .52), .95, snow=0.)
    M['h_halka'] = n.m
    n = ML.N('h_gambeson')
    p, uv = n.attr('rest'), n.sep(n.attr('uv'))
    bl, md = n.noise(p, 4.5, 6, .62), n.noise(p, 26, 5, .6)
    c = n.mix(n.rng(bl, .3, .72), (.016, .042, .115), (.032, .070, .155))
    c = n.mix(n.math('MULTIPLY', n.rng(md, .42, .70), .5), c, (.060, .078, .110))       # solmuş yün
    z = n.sep(p)[2]
    mud = n.math('MULTIPLY', n.rng(n.math('ADD', n.math('MULTIPLY', z, -.55), n.noise(p, 7, 7, .68)), -.18, .10), .75)
    c = n.mix(mud, c, (.085, .060, .040))
    st = n.math('MULTIPLY', n.rng(uv[0], .93, .99), 1.)
    c = n.mix(n.math('MULTIPLY', st, .6), c, (.012, .022, .05))
    warp = n.math('SINE', n.math('MULTIPLY', z, 2600.))
    a_ = n.math('SINE', n.math('MULTIPLY', n.math('ADD', n.sep(p)[0], n.sep(p)[1]), 2600.))
    wv = n.math('MULTIPLY', warp, a_)
    h = n.math('ADD', n.math('MULTIPLY', wv, .12), n.math('ADD', n.math('MULTIPLY', n.noise(p, 55, 5), 1.0), n.math('MULTIPLY', st, -.8)))
    n.surf(c, .86, 0., n.bump(h, .55, .0035), snow=0., sheen=.10, spec=.2)
    M['h_gambeson'] = n.m
    n = ML.N('h_deri')
    p = n.attr('rest')
    b = n.noise(p, 16, 7, .65)
    n.surf(n.mix(n.rng(b, .3, .72), (.055, .027, .014), (.155, .080, .040)), n.rng(b, .3, .7, .36, .66), 0., n.bump(n.noise(p, 110, 5), .45, .003), snow=0., spec=.5)
    M['h_deri'] = n.m
    n = ML.N('h_karanlik')
    n.surf((.003, .003, .003), .8, 0., snow=0.)
    M['h_karanlik'] = n.m
    n = ML.N('h_pirinc')
    p = n.attr('rest')
    n.surf(n.mix(n.rng(n.noise(p, 30, 5), .4, .7), (.72, .50, .20), (.26, .15, .06)), n.rng(n.noise(p, 90), .3, .7, .20, .42), .97, n.bump(n.noise(p, 90, 4), .3, .002), snow=0.)
    M['h_pirinc'] = n.m
    M['h_kilic'] = celik('h_kilic', None, 1.6, .88, isirik=.45, kabart=.22)
    return [M[k] for k in XM]


def kur():
    """asker şövalyesinin uzuvları + yeni baş, boyun, gövde → (gövde sözlüğü, malzeme listesi)"""
    B = A.human('knight')
    BI = A.BI
    W = B['W']
    F, mi = np.asarray(B['F']), np.asarray(B['M'])
    mk = A.MATS
    fW = W[F].mean(1)
    head = fW[:, BI['head']] > .5
    torso = (mi == mk.index('mail')) & (fW[:, [BI[b] for b in ('pelvis', 'spine', 'chest')]].sum(1) > .5)
    keep = ~head & ~torso & (mi != mk.index('cloth'))
    mi = np.where(mi == mk.index('steel'), len(mk) + XM.index('h_kilic'), mi)
    V, WW, UV, FF, MM = [B['V']], [W], [np.c_[np.asarray(B['UV'])]], [F[keep]], [mi[keep]]
    o = [len(B['V'])]
    nb = len(mk)

    def add(v, f, mat, w, uv=None):
        v = np.asarray(v, float).reshape(-1, 3)
        w = np.asarray(w, float)
        w = np.atleast_2d(w)
        if len(w) == 1:
            w = np.repeat(w, len(v), 0)
        V.append(v)
        WW.append(w)
        UV.append(np.zeros((len(v), 2)) if uv is None else np.asarray(uv, float).reshape(-1, 2))
        FF.append(np.asarray(f, int).reshape(-1, 4) + o[0])
        MM.append(np.full(len(FF[-1]), nb + XM.index(mat)))
        o[0] += len(v)

    def grid(P, mat, w, uv=None, close=True, mask=None):
        n, m = P.shape[:2]
        ix = np.arange(n * m).reshape(n, m)
        j = np.roll(ix, -1, 1) if close else ix[:, 1:]
        i = ix if close else ix[:, :-1]
        f = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1)
        if mask is not None:
            f = f[mask]
        add(P, f, mat, w, uv)
    r = np.random.default_rng(8)
    Hw = A.W1('head')
    CY = .012
    # ================================================= miğfer
    prof_z = np.array([1.488, 1.52, 1.56, 1.62, 1.68, 1.735, 1.775, 1.800, 1.818, 1.826])
    prof_x = np.array([.128, .1225, .1185, .1165, .1165, .1145, .1085, .094, .060, .0])
    prof_y = np.array([.152, .1455, .140, .137, .1365, .133, .125, .107, .066, .0])
    # profil yumuşatılır (köşesiz tepe)
    PZ_ = np.linspace(prof_z[0], prof_z[-1], 1400)
    kr = np.hanning(121)
    kr /= kr.sum()
    sm = lambda q: np.convolve(np.pad(q, 60, mode='reflect', reflect_type='odd'), kr, 'valid')
    PX_, PY_ = np.maximum(sm(np.interp(PZ_, prof_z, prof_x)), 0), np.maximum(sm(np.interp(PZ_, prof_z, prof_y)), 0)

    def helm(th, z, off=0.):
        rx, ry = np.interp(z, PZ_, PX_), np.interp(z, PZ_, PY_)
        e = 2 / 2.3
        c, s = np.cos(th), np.sin(th)
        k = 1 + off / .125
        x = rx * np.sign(c) * np.abs(c) ** e * k
        y = ry * np.sign(s) * np.abs(s) ** e * k
        keel = .011 * np.exp(-((th - TAU / 4) / .16) ** 2) * np.clip((1.80 - z) / .06, 0, 1)        # ön sırt
        return np.stack([x, y + keel + CY, np.broadcast_to(z, x.shape)], -1)
    dents = [(r.uniform(0, TAU), r.uniform(1.53, 1.77), r.uniform(.012, .035), r.uniform(.0012, .0042)) for _ in range(30)]
    dents += [(4.35, 1.70, .030, .0065), (5.3, 1.61, .024, .005), (3.6, 1.655, .026, .005), (4.9, 1.765, .022, .005)]

    def dd(th, z):
        s = 0
        for a, zz, R, d in dents:
            da = ((th - a + math.pi) % TAU - math.pi) * .13
            s = s - d * np.exp(-(da ** 2 + (z - zz) ** 2) / R ** 2)
        return s + .0008 * np.sin(th * 5 + z * 40) + .0006 * np.sin(th * 11 - z * 70)
    SEAM = 1.672
    T1 = 1.772

    def plate(t0, t1, z0, z1, off, n=300, m=90, holes=None, cap=False):
        th = np.linspace(t0, t1, n)
        z = np.linspace(z0, z1, m)
        TH, Z = np.meshgrid(th, z)
        ed = np.minimum(np.minimum((th - t0) * .13, (t1 - th) * .13)[None], np.minimum(z - z0, z1 - z)[:, None])
        o_ = off - .0011 * np.exp(-np.clip(ed, 0, None) / .0012) + dd(TH, Z)         # pah kırılmış kenar
        P = helm(TH, Z, o_)
        uv = np.stack([TH / TAU * 1.15, (Z - 1.45) * 1.35], -1)
        ms = None
        if holes is not None:
            zc, tc = (z[:-1] + z[1:]) / 2, (th[:-1] + th[1:]) / 2
            ms = ~holes(*np.meshgrid(tc, zc))
        grid(P, 'h_miger', Hw, uv, close=False, mask=ms)
    q = TAU / 4

    def yarik(TH, Z):       # göz yarıkları + nefes delikleri (ön levha)
        a = np.abs(TH - q)
        s = (a > .10) & (a < .92) & (np.abs(Z - SEAM + .0005) < .0062)
        for i in range(5):
            for j in range(4):
                s |= ((a - (.20 + .13 * j + .065 * (i % 2))) * .13) ** 2 + (Z - (1.628 - .0165 * i)) ** 2 < .0034 ** 2
        return s
    plate(-.10, TAU / 2 + .10, 1.50, SEAM - .0045, .0012, 520, 210, yarik)              # ön alt
    plate(-.10, TAU / 2 + .10, SEAM - .002, T1 + .006, .0016, 520, 130, yarik)          # ön üst
    plate(TAU / 2 - .06, TAU + .06, 1.488, SEAM + .006, .0, 420, 150)                   # arka alt
    plate(TAU / 2 - .06, TAU + .06, SEAM - .006, T1 + .006, .0022, 420, 90)             # arka üst
    zc = 1.826 - (1.826 - (T1 - .010)) * np.linspace(0, 1, 70) ** 1.7
    TH, Z = np.meshgrid(np.linspace(0, TAU, 360), zc)
    P = helm(TH, Z, .0036 + dd(TH, Z) - .0012 * np.exp(-(Z - T1 + .010) / .0012))
    grid(P, 'h_miger', Hw, np.stack([P[..., 0] * 1.5 + .5, P[..., 1] * 1.5 + .5], -1), close=False)
    TH, Z = np.meshgrid(np.linspace(0, TAU, 60), np.linspace(1.495, 1.78, 14))                 # iç karanlık
    grid(helm(TH, Z, -.016), 'h_karanlik', Hw, close=False)
    # perçinler
    a = np.arange(14) / 14 * TAU
    zz = np.array([.0, .35, .7, .92, 1.0])
    cap = np.stack([np.cos(a)[None] * np.sqrt(1 - zz ** 2)[:, None], np.sin(a)[None] * np.sqrt(1 - zz ** 2)[:, None], np.repeat(zz[:, None], 14, 1)], -1)
    RV = [(t, SEAM + .0135, .0030) for t in np.linspace(.15, TAU - .15, 34)] + [(t, SEAM - .0135, .0026) for t in np.linspace(TAU / 2 + .1, TAU - .1, 14)]
    RV += [(t, T1 - .002, .0046) for t in np.linspace(0, TAU, 27)[:-1]] + [(t, 1.507, .0016) for t in np.linspace(0, TAU, 25)[:-1]]
    RV += [(t, z, .0030) for t in (.02, TAU / 2 - .02) for z in np.arange(1.525, 1.66, .022)] + [(t, z, .0034) for t in (.02, TAU / 2 - .02) for z in (1.70, 1.722, 1.744)]

    def rivet(p, nn, R, mat, w):
        nn = nn / np.linalg.norm(nn)
        s1 = np.cross(nn, (0, 0, 1.)) if abs(nn[2]) < .9 else np.array((1., 0, 0))
        s1 /= np.linalg.norm(s1)
        s2 = np.cross(nn, s1)
        grid(p + (cap[..., :1] * s1 + cap[..., 1:2] * s2 + cap[..., 2:] * nn * .62) * R, mat, w, np.full((5, 14, 2), .3) + r.random(2))
    for t, z, off in RV:
        p = helm(np.array(t), np.array(z), off)
        nn = p - np.array((0, CY, z - .01))
        rivet(p, nn, .0046, 'h_miger', Hw)
    # pirinç haç: göz bandı ve sırt boyunca
    for t0, t1, z0, z1, o_ in ((q - .98, q + .98, SEAM + .0085, SEAM + .0185, .0048), (q - .98, q + .98, SEAM - .0185, SEAM - .0085, .0046), (q - .075, q + .075, 1.512, T1 - .01, .0052)):
        th, z = np.linspace(t0, t1, 160 if t1 - t0 > .5 else 14), np.linspace(z0, z1, 7 if t1 - t0 > .5 else 120)
        TH, Z = np.meshgrid(th, z)
        ed = np.minimum(np.minimum((th - t0) * .13, (t1 - th) * .13)[None], np.minimum(z - z0, z1 - z)[:, None])
        a_ = np.abs(TH - q)
        if t1 - t0 > .5:
            P = helm(TH, Z, o_ - .0035 * np.exp(-ed / .0008))
            grid(P, 'h_pirinc', Hw, close=False)
        else:
            hole = lambda T_, Z_: np.abs(Z_ - SEAM) < 0
            grid(helm(TH, Z, o_ - .0035 * np.exp(-ed / .0008)), 'h_pirinc', Hw, close=False)
    # ================================================= zincir boyunluk: 4'e 1 örgü, gerçek halkalar
    zp = np.array([1.555, 1.52, 1.49, 1.465, 1.445, 1.425, 1.40, 1.372, 1.345])
    xp = np.array([.106, .111, .126, .156, .190, .222, .244, .256, .261])
    yp = np.array([.124, .127, .133, .143, .152, .160, .167, .172, .175])
    L = np.r_[0, np.cumsum(np.hypot(np.diff(zp), np.diff(xp)))]
    rows = np.arange(0, L[-1], .0058)
    ra, rb = .0052, .00092
    ka, kb = 12, 5
    ta, tb = np.arange(ka) / ka * TAU, np.arange(kb) / kb * TAU
    tor = np.stack([np.cos(ta)[:, None] * (ra + rb * np.cos(tb))[None], np.sin(ta)[:, None] * (ra + rb * np.cos(tb))[None], np.repeat((rb * np.sin(tb))[None], ka, 0)], -1)
    ix = np.arange(ka * kb).reshape(ka, kb)
    tf = np.stack([ix, np.roll(ix, -1, 0), np.roll(np.roll(ix, -1, 0), -1, 1), np.roll(ix, -1, 1)], -1).reshape(-1, 4)

    def surf(th, s):
        z, x, y = np.interp(s, L, zp), np.interp(s, L, xp), np.interp(s, L, yp)
        sag = .006 * np.sin(th * 7 + 1) * np.clip((s - .06) / .1, 0, 1) + .004 * np.sin(th * 13)
        c, sn = np.cos(th), np.sin(th)
        return np.stack([(x + sag) * np.sign(c) * np.abs(c) ** .93, (y + sag) * sn + .004, z - .012 * np.clip((s - .12) / .1, 0, 1) * np.sin(th * 7 + 1) ** 2], -1)
    PC, PN, PT = [], [], []
    for k, s in enumerate(rows):
        x, y = np.interp(s, L, xp), np.interp(s, L, yp)
        nn = int(TAU * math.sqrt((x * x + y * y) / 2) / .0083)
        th = (np.arange(nn) + .5 * (k % 2)) / nn * TAU
        p = surf(th, np.full(nn, s))
        du, dv = surf(th + .01, np.full(nn, s)) - p, surf(th, np.full(nn, s + .002)) - p
        du /= np.linalg.norm(du, axis=1)[:, None]
        nr = np.cross(dv, du)
        nr /= np.linalg.norm(nr, axis=1)[:, None]
        tilt = (.62 if k % 2 else -.62) + r.normal(0, .07, nn)
        # halka normali: yüzey normali ± eğim (komşu sıralar ters yatar)
        n2 = nr * np.cos(tilt)[:, None] + du * np.sin(tilt)[:, None]
        PC.append(p + nr * .0012)
        PN.append(n2)
        PT.append(dv / np.linalg.norm(dv, axis=1)[:, None])
    PC, PN, PT = map(np.concatenate, (PC, PN, PT))
    PB = np.cross(PN, PT)
    PT = np.cross(PB, PN)
    v = PC[:, None, None] + tor[None, ..., 0:1] * PT[:, None, None] + tor[None, ..., 1:2] * PB[:, None, None] + tor[None, ..., 2:] * PN[:, None, None]
    f = (tf[None] + np.arange(len(PC))[:, None, None] * ka * kb).reshape(-1, 4)
    zt = v[..., 2].ravel()
    ch = A.ss(1.53, 1.45, zt)
    dx = v[..., 0].ravel()
    sh = A.ss(.13, .225, np.abs(dx)) * .45
    w = A.mixw(('chest', ch * (1 - sh)), ('head', 1 - ch), ('shR', ch * sh * (dx > 0)), ('shL', ch * sh * (dx <= 0)))
    add(v, f, 'h_halka', w)
    TH, S_ = np.meshgrid(np.linspace(0, TAU, 80), np.linspace(0, L[-1] - .004, 24))         # altındaki koyu astar
    P = surf(TH, S_) * (.985, .985, 1) - (0, 0, .004)
    zt, dx = P[..., 2].ravel(), P[..., 0].ravel()
    ch, sh = A.ss(1.53, 1.45, zt), A.ss(.13, .225, np.abs(dx)) * .45
    grid(P, 'h_karanlik', A.mixw(('chest', ch * (1 - sh)), ('head', 1 - ch), ('shR', ch * sh * (dx > 0)), ('shL', ch * sh * (dx <= 0))), close=False)
    # ================================================= gambeson: düşey kapitone kanallar
    z = np.r_[np.linspace(1.455, 1.06, 150), np.linspace(1.055, .66, 130)]
    seg = 660
    a = np.arange(seg) / seg * TAU
    rx = np.interp(z, [.66, .85, 1.0, 1.08, 1.18, 1.30, 1.40, 1.455], [.262, .225, .188, .176, .190, .210, .190, .120])
    ry = np.interp(z, [.66, .85, 1.0, 1.08, 1.18, 1.30, 1.40, 1.455], [.222, .188, .152, .140, .148, .150, .128, .090])
    NQ = 36
    ph = (a * NQ / TAU) % 1
    tube = np.sqrt(np.clip(1 - (2 * ph - 1) ** 2, 0, 1)) ** .75
    Z, AA = z[:, None], a[None]
    k = np.clip((1.05 - Z) / .4, 0, 1)
    puff = .0125 * np.clip((1.47 - Z) / .12, .15, 1) * tube[None] * (1 + .25 * np.sin(Z * 95 + 5 * np.sin(np.floor(a * NQ / TAU) * 2.4)[None]) + .22 * np.sin(Z * 41 + np.floor(a * NQ / TAU)[None] * 1.7))
    fold = .010 * np.sin(Z * 38 + 2.2 * np.sin(AA * 2 + 1)) * np.exp(-((Z - 1.12) / .10) ** 2) + .022 * k * np.sin(AA * 7 + 1) + .012 * k * np.sin(AA * 4 - 1)
    off = puff + fold
    P = np.stack([(rx[:, None] + off) * np.sign(np.cos(AA)) * np.abs(np.cos(AA)) ** .9, (ry[:, None] + off) * np.sin(AA), np.repeat(Z, seg, 1)], -1)
    P[..., 2] += .012 * k * np.sin(AA * 7 + 1)
    zt = np.repeat(z, seg)
    w_t = A.mixw(('pelvis', 1 - A.ss(1.0, 1.10, zt)), ('spine', A.ss(1.0, 1.10, zt) * (1 - A.ss(1.18, 1.30, zt))), ('chest', A.ss(1.18, 1.30, zt)))
    sR = A.ss(-.5, .5, np.tile(np.cos(a), len(z)))
    kk = A.ss(.98, .66, zt) * .80
    w = w_t * (1 - kk[:, None]) + A.mixw(('hipR', sR), ('hipL', 1 - sR)) * kk[:, None]
    grid(P[::-1], 'h_gambeson', w.reshape(len(z), seg, -1)[::-1].reshape(len(zt), -1), np.stack(np.broadcast_arrays(1 - tube[None], Z), -1)[::-1])
    # kollar: enine halka kapitone
    for s, q_ in (('R', 1), ('L', -1)):
        J = lambda b: np.array(A.REST[b + s])
        S_, E_, W_ = J('sh') + (0, 0, .035), J('el'), J('wr') + (0, 0, .055)
        t = np.linspace(0, 1, 260)
        l1, l2 = np.linalg.norm(E_ - S_), np.linalg.norm(W_ - E_)
        u = t * (l1 + l2)
        C = np.where((u < l1)[:, None], S_ + (E_ - S_) * (u / l1)[:, None], E_ + (W_ - E_) * ((u - l1) / l2)[:, None])
        R0 = np.interp(u, [0, .05, l1 * .6, l1, l1 + l2 * .4, l1 + l2], [.062, .076, .074, .066, .060, .048])
        seg2 = 96
        a2 = np.arange(seg2) / seg2 * TAU
        ph2 = (a2 * 14 / TAU) % 1
        tb2 = np.sqrt(np.clip(1 - (2 * ph2 - 1) ** 2, 0, 1)) ** .75
        rr = R0[:, None] + .0075 * tb2[None] + .006 * np.sin(u * 120)[:, None] * np.exp(-((u - l1) / .07) ** 2)[:, None] + .003 * np.sin(u[:, None] * 75 + a2[None] * 2)
        P = C[:, None] + np.stack([np.cos(a2)[None] * rr, np.sin(a2)[None] * rr, 0 * rr], -1)
        ut = np.repeat(u, seg2)
        we = A.ss(l1 - .06, l1 + .06, ut)
        wc = A.ss(.09, .0, ut) * .45
        grid(P[::-1], 'h_gambeson', A.mixw(('chest', wc), ('sh' + s, (1 - we) * (1 - wc)), ('el' + s, we * (1 - wc))).reshape(260, seg2, -1)[::-1].reshape(260 * seg2, -1),
             np.stack(np.broadcast_arrays(1 - tb2[None], u[:, None]), -1)[::-1])
    # ================================================= kemer + çapraz kayış + tokalar
    def band(C, Nn, wd, th_, mat, w, uvk=1.):
        """merkez çizgisi boyunca kalın şerit"""
        Tn = np.gradient(C, axis=0)
        Tn /= np.linalg.norm(Tn, axis=1)[:, None]
        U = np.cross(Tn, Nn)
        pr = np.array([(-1, 0), (-1, .7), (-.86, 1), (.86, 1), (1, .7), (1, 0)])
        P = C[:, None] + U[:, None] * (pr[:, 0] * wd / 2)[None, :, None] + Nn[:, None] * (pr[:, 1] * th_)[None, :, None]
        grid(P[:, ::-1], mat, w, close=False)
    a = np.linspace(0, TAU, 200)
    ex = lambda A_, X, Y_, z_: np.stack([X * np.cos(A_), Y_ * np.sin(A_), z_], -1)
    C = ex(a, .197, .160, 1.075 + .006 * np.sin(a * 2))
    band(C, np.stack([np.cos(a), np.sin(a), 0 * a], -1), .042, .005, 'h_deri', A.W1('spine'))
    s_ = np.linspace(0, 1, 160)                                  # omuzdan kalçaya sırt kayışı
    for sg, y_ in ((1, 1), (1, -1)):
        zc = 1.445 - .36 * s_
        xx = -.115 + .285 * s_
        Rx_, Ry_ = np.interp(zc, z[::-1], rx[::-1]) + .021, np.interp(zc, z[::-1], ry[::-1]) + .021
        yy = y_ * Ry_ * np.sqrt(np.clip(1 - np.abs(xx / Rx_) ** (2 / .9), .02, 1))      # gövdeyle aynı kesit
        C = np.stack([xx, yy, zc], -1)
        Nn = np.stack([xx / Rx_ ** 2, yy / Ry_ ** 2, 0 * xx], -1)
        Nn /= np.linalg.norm(Nn, axis=1)[:, None]
        zt = np.repeat(zc, 6)
        w = A.mixw(('pelvis', 1 - A.ss(1.0, 1.10, zt)), ('spine', A.ss(1.0, 1.10, zt) * (1 - A.ss(1.18, 1.30, zt))), ('chest', A.ss(1.18, 1.30, zt)))
        band(C, Nn, .038, .0045, 'h_deri', w)
        for i in range(12, 150, 12):
            zz_ = zc[i]
            rivet(C[i] + Nn[i] * .0045, Nn[i], .0042, 'h_pirinc', A.mixw(('spine', 1 - A.ss(1.18, 1.30, np.array([zz_]))), ('chest', A.ss(1.18, 1.30, np.array([zz_]))))[0])
    UV[0] = UV[0].reshape(-1, 2)
    return dict(V=np.concatenate(V), F=np.concatenate(FF), M=np.concatenate(MM), W=np.concatenate(WW), UV=np.concatenate(UV))
