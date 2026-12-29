# Yakın plan askerleri: kaba gövdeyi alt bölümleme + kumaş kırışığı + ek dikiş parçalarıyla zenginleştirir. Kemikler ve pozlar aynı kalır.
import bpy, math
import numpy as np
import malzeme as ML, asker as A
TAU = 2 * math.pi
YUM = [A.MI[m] for m in ('cloth', 'linen', 'leather', 'skin', 'fur')]      # 2 kademe
ZRH = [A.MI[m] for m in ('steel', 'mail')]                                 # 1 kademe


def altbol(b, sec, lv):
    """seçili yüzleri Catmull-Clark ile böler; ağırlık ve uv de aynı doğrusal işleçten geçer"""
    F = b['F'][sec]
    kul = np.unique(F)
    ters = np.zeros(len(b['V']), int)
    ters[kul] = np.arange(len(kul))
    F = ters[F]
    me = bpy.data.meshes.new('gecici')
    me.from_pydata([(0, 0, 0)] * len(kul), [], [tuple(f[:3]) if f[0] == f[3] else tuple(f) for f in F.tolist()])
    for _ in A.MATS:
        me.materials.append(None)
    me.polygons.foreach_set('material_index', b['M'][sec].astype(np.int32))
    o = bpy.data.objects.new('gecici', me)
    bpy.context.scene.collection.objects.link(o)
    md = o.modifiers.new('s', 'SUBSURF')
    md.levels = md.render_levels = lv
    W = b['W'][kul]
    wk = np.flatnonzero(W.any(0))
    ch = np.c_[b['V'][kul], b['UV'][kul], W[:, wk]]
    n0 = ch.shape[1]
    ch = np.c_[ch, np.zeros((len(ch), (-n0) % 3))]
    out = []
    for i in range(0, ch.shape[1], 3):
        me.vertices.foreach_set('co', ch[:, i:i + 3].astype(np.float32).ravel())
        me.update()
        dg = bpy.context.evaluated_depsgraph_get()
        ev = o.evaluated_get(dg)
        m2 = ev.to_mesh()
        q = np.empty(len(m2.vertices) * 3, np.float32)
        m2.vertices.foreach_get('co', q)
        out.append(q.reshape(-1, 3).astype(float))
        if i == 0:
            f2 = np.empty(len(m2.loops), np.int32)
            m2.loops.foreach_get('vertex_index', f2)
            mi = np.empty(len(m2.polygons), np.int32)
            m2.polygons.foreach_get('material_index', mi)
        ev.to_mesh_clear()
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    R = np.concatenate(out, 1)[:, :n0]
    W2 = np.zeros((len(R), A.NB))
    W2[:, wk] = np.clip(R[:, 5:], 0, None)
    W2 /= W2.sum(1, keepdims=True)
    return dict(V=R[:, :3], F=f2.reshape(-1, 4).astype(int), M=mi.astype(int), W=W2, UV=R[:, 3:5])


def normal(V, F):
    n = np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]])
    N = np.zeros_like(V)
    for i in range(4):
        np.add.at(N, F[:, i], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def kirisik(p, f, tohum=0, n=7, uz=(1, 1, .45)):
    """bükülmüş sinüs toplamı: kumaş kırışığına benzer sırtlar (-1..1)"""
    r = np.random.default_rng(tohum)
    s, t = 0., 0.
    for i in range(n):
        k = r.normal(size=3) * uz
        k = k / np.linalg.norm(k) * f * 1.32 ** i
        w = np.sin(p @ (r.normal(size=3) * f * .45) + r.uniform(0, 6)) * 1.6
        a = .80 ** i
        s = s + a * (1 - 2 * np.abs(np.sin(p @ k * .5 + w + r.uniform(0, 6))) ** .8)
        t += a
    return s / t


def izgara(P, mat, w, uv=None):
    n, m = P.shape[:2]
    ix = np.arange(n * m).reshape(n, m)
    j = np.roll(ix, -1, 1)
    f = np.stack([ix[:-1], j[:-1], j[1:], ix[1:]], -1).reshape(-1, 4)
    return dict(V=P.reshape(-1, 3), F=f, M=np.full(len(f), A.MI[mat]), W=w, UV=np.full((n * m, 2), -1.) if uv is None else uv)


def kol(s, mat='linen'):
    """kapitone kol: boyuna dikişli, dirsekte toplanan"""
    J = lambda b: np.array(A.REST[b + s])
    S_, E_, W_ = J('sh') + (0, 0, .035), J('el'), J('wr') + (0, 0, .045)
    t = np.linspace(0, 1, 130)
    l1, l2 = np.linalg.norm(E_ - S_), np.linalg.norm(W_ - E_)
    u = t * (l1 + l2)
    C = np.where((u < l1)[:, None], S_ + (E_ - S_) * (u / l1)[:, None], E_ + (W_ - E_) * ((u - l1) / l2)[:, None])
    R0 = np.interp(u, [0, .05, l1 * .6, l1, l1 + l2 * .35, l1 + l2 * .55, l1 + l2], [.062, .080, .076, .066, .060, .050, .040])
    sg = 72
    a = np.arange(sg) / sg * TAU
    tb = np.sqrt(np.clip(1 - (2 * ((a * 12 / TAU) % 1) - 1) ** 2, 0, 1)) ** .75
    topla = .0075 * np.sin(u * 105 + 1.5 * np.sin(u * 30))[:, None] * np.exp(-((u - l1) / .085) ** 2)[:, None]
    rr = R0[:, None] + .0070 * tb[None] + topla + .004 * np.sin(u[:, None] * 62 + a[None] * 2)
    P = C[:, None] + np.stack([np.cos(a)[None] * rr, np.sin(a)[None] * rr, 0 * rr], -1)
    ut = np.repeat(u, sg)
    we, wc = A.ss(l1 - .06, l1 + .06, ut), A.ss(.09, .0, ut) * .45
    return izgara(P[::-1], mat, A.mixw(('chest', wc), ('sh' + s, (1 - we) * (1 - wc)), ('el' + s, we * (1 - wc))).reshape(130, sg, -1)[::-1].reshape(130 * sg, -1))


def omuzluk():
    """kukuletanın omuza inen, dilimli etekli parçası"""
    n, sg = 46, 200
    t = np.linspace(0, 1, n)[:, None]
    a = (np.arange(sg) / sg * TAU)[None]
    rx = np.interp(t, [0, .18, .5, .8, 1], [.104, .128, .205, .268, .286])
    ry = np.interp(t, [0, .18, .5, .8, 1], [.116, .132, .162, .186, .196])
    z = np.interp(t, [0, .18, .5, .8, 1], [1.535, 1.500, 1.468, 1.400, 1.335])
    kat = 1 + (.012 + .055 * t ** 1.5) * (np.sin(a * 11 + 1.2 * np.sin(a * 3)) * .6 + np.sin(a * 6 + 2) * .4)
    P = np.stack([rx * np.cos(a) * kat, ry * np.sin(a) * kat - .006, z + 0 * a], -1)
    dilim = np.abs((a * 16 / TAU) % 1 - .5) * 2                               # etek ucu dilimleri
    P[..., 2] += .045 * A.ss(.80, 1., t) * dilim - .030 * t * (1 - np.abs(np.cos(a))) + .006 * np.sin(a * 9 + 1) * t
    x = np.abs(P[..., 0]).ravel()
    s = A.ss(.15, .27, x) * .55 * A.ss(.3, .8, np.repeat(t, sg, 1).ravel())
    b = (1 - np.repeat(A.ss(0, .22, t), sg, 1).ravel()) * .7
    sag = P[..., 0].ravel() > 0
    return izgara(P[::-1], 'cloth', A.mixw(('chest', (1 - s) * (1 - b)), ('head', b), ('shR', s * sag * (1 - b)), ('shL', s * ~sag * (1 - b))).reshape(n, sg, -1)[::-1].reshape(n * sg, -1))


def zengin(kind, b):
    ws = lambda *k: b['W'][:, [A.BI[q] for q in k]].sum(1)
    M, F = b['M'], b['F']
    el = ws('wrR', 'wrL')[F].min(1) > .9                          # eldeki silah/yay hariç, eldiven dahil
    cz = b['V'][:, 2][F]
    parca = []
    yum = np.isin(M, YUM)
    zrh = np.isin(M, ZRH) & ~(el & (M == A.MI['steel']))
    if kind == 'archer':
        kl = ws('shR', 'elR', 'shL', 'elL', 'wrR', 'wrL')[F].mean(1) > .5
        at = kl & (M == A.MI['linen'])
        ince = np.ptp(b['V'][F], axis=1).max(1) > .5                # yay kirişi
        yum &= ~at & ~(ince & (M == A.MI['linen']))
        parca += [kol('R'), kol('L'), omuzluk()]
        kalan = ~yum & ~zrh & (~at | ince)
    else:
        kalan = ~yum & ~zrh
    for sec, lv in ((yum, 2), (zrh, 1)):
        if sec.any():
            parca.append(altbol(b, sec, lv))
    V, W, UV, FF, MM, n = [], [], [], [], [], 0
    for p in parca + [dict(V=b['V'], F=F[kalan], M=M[kalan], W=b['W'], UV=b['UV'])]:
        V.append(p['V']); W.append(p['W']); UV.append(p['UV']); FF.append(p['F'] + n); MM.append(p['M'])
        n += len(p['V'])
    V, W, UV, F, M = np.concatenate(V), np.concatenate(W), np.concatenate(UV), np.concatenate(FF), np.concatenate(MM)
    kul, F = np.unique(F, return_inverse=True)                     # kullanılmayan köşeleri at
    V, W, UV, F = V[kul], W[kul], UV[kul], F.reshape(-1, 4)
    # kumaş kırışıkları (dinlenme duruşunda, normal boyunca)
    N = normal(V, F)
    mv = np.zeros(len(V), int)
    for i in range(4):
        mv[F[:, i]] = M
    x, y, z = V.T
    kafa = W[:, A.BI['head']]
    ang = np.arctan2(y, x)
    d = np.zeros(len(V))
    c = mv == A.MI['cloth']
    d[c] = (.0055 * kirisik(V, 21, 3) + .0030 * kirisik(V, 52, 5))[c]
    d[c] += (.0055 * np.sin(ang * 23 + 2 * np.sin(ang * 4)) * np.exp(-((z - 1.085) / .055) ** 2) * (kafa < .1))[c]      # kemerde büzgü
    l = mv == A.MI['linen']
    d[l] = (.0028 * kirisik(V, 34, 9))[l]
    q = (mv == A.MI['leather']) & (W[:, A.BI['spine']] < .5)
    d[q] = (.0022 * kirisik(V, 48, 12))[q]
    V = V + N * d[:, None]
    if kind == 'archer':                                           # kukuleta tepesi: arkaya düşen uç
        k = c & (kafa > .6)
        h = A.ss(1.68, 1.80, z) * k
        V[:, 1] -= .045 * h
        V[:, 2] += .020 * h - .018 * A.ss(-.04, -.12, y) * k
    return dict(V=V, F=F, M=M, W=W, UV=UV)


def kumas(img):
    """yün surkot: solma, çamur, ter/toz lekesi, dokuma ve kırışık gölgesi"""
    n = ML.N('a_yun')
    p = n.attr('rest')
    e, col, rnd = ML.emblem(n, n.attr('uv'), img)
    bl, md, fi = n.noise(p, 4, 6, .62), n.noise(p, 17, 6, .66), n.noise(p, 70, 4, .6)
    c = n.mix(n.rng(bl, .30, .72), n.mix(1., col, (1.05, 1.05, 1.02), 'MULTIPLY'), n.mix(1., col, (.52, .54, .60), 'MULTIPLY'))
    c = n.mix(n.math('MULTIPLY', n.rng(md, .48, .74), .38), c, (.105, .095, .082))                 # toz / solma
    c = n.mix(n.math('MULTIPLY', n.rng(rnd, 0, 1, 0, .32, False), 1.), c, n.mix(1., col, (.50, .48, .46), 'MULTIPLY'))
    asin = n.rng(n.math('ADD', md, n.math('MULTIPLY', fi, .35)), .58, .78)
    c = n.mix(n.math('MULTIPLY', e, n.math('SUBTRACT', .92, n.math('MULTIPLY', asin, .55))), c, (.62, .48, .20))
    z = n.sep(p)[2]
    mud = n.math('MULTIPLY', n.rng(n.math('ADD', z, n.math('MULTIPLY', n.noise(p, 11, 7, .66), .75)), 1.30, .80), .82)
    c = n.mix(mud, c, n.mix(fi, (.060, .042, .028), (.120, .088, .060)))
    s = n.sep(p)
    wv = n.math('MULTIPLY', n.math('SINE', n.math('MULTIPLY', z, 1900.)), n.math('SINE', n.math('MULTIPLY', n.math('ADD', s[0], s[1]), 1900.)))
    h = n.math('ADD', n.math('MULTIPLY', wv, .10), n.math('ADD', n.math('MULTIPLY', n.noise(p, 24, 5), 1.1), n.math('MULTIPLY', fi, .5)))
    n.surf(c, n.rng(md, .3, .7, .80, .94), 0., n.bump(h, .38, .005), sheen=.16, spec=.2, snow=0.)
    return n.m


def keten():
    """okçu gambesonu: kirli ham keten, dikiş izleri"""
    n = ML.N('a_keten')
    p = n.attr('rest')
    bl, md = n.noise(p, 9, 6, .62), n.noise(p, 40, 5, .62)
    c = n.mix(n.rng(bl, .30, .72), (.150, .118, .080), (.265, .220, .158))
    c = n.mix(n.math('MULTIPLY', n.rng(md, .46, .72), .55), c, (.085, .062, .042))
    s = n.sep(p)
    wv = n.math('MULTIPLY', n.math('SINE', n.math('MULTIPLY', s[2], 2100.)), n.math('SINE', n.math('MULTIPLY', n.math('ADD', s[0], s[1]), 2100.)))
    n.surf(c, .90, 0., n.bump(n.math('ADD', n.math('MULTIPLY', wv, .12), n.math('ADD', n.noise(p, 30, 5), n.math('MULTIPLY', md, .5))), .40, .005), sheen=.12, spec=.2, snow=0.)
    return n.m
