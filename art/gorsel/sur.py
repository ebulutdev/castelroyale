# Kule İttifakı — önizleme sahnesi: ahşap döşemeli sur üstü, taş mazgal, sancak, uzakta ova. Döşeme üstü z = 0.
import bpy, math
import numpy as np
from mathutils import Matrix, Vector, noise
import ag, malzeme as M
T = Matrix.Translation; R = lambda d, e: Matrix.Rotation(math.radians(d), 4, e)


def kur(kol, islak=.18, tohum=5, on_mazgal=False):
    r = np.random.default_rng(tohum); y = -3.4; i = 0
    while y < 4.6:                                    # döşeme: x boyunca uzun tahtalar
        en = .19 + .07 * r.random(); x = -3.2 - 1.2 * r.random()
        while x < 6.2:
            L = 2.0 + 1.2 * r.random(); t = ag.kutu(f'tahta{i}', (L - .008, en - .009, .055), kol, T((x + L / 2, y + en / 2, -.0275 - .0025 * r.random())) @ R((r.random() - .5) * .25, 'X'), pah=.006, bol=3, puruz=.0018, tohum=i)
            M.giydir(t, 'ahsap', renk=(.165, .112, .068), eksen=0, kir=.45, asinma=.35, islak=islak, tohum=int(r.integers(0, 12)))
            for px in (x + .07, x + L - .08):
                for s in (-.28, .28): c, uv = ag.kure('civi', .0075, kol); c.matrix_world = T((px, y + en / 2 + s * en, .0005)) @ Matrix.Diagonal((1, 1, .35, 1)); M.giydir(c, 'demir', uv=uv, kir=.5)
            x += L; i += 1
        y += en
    alt = ag.kutu('alt', (10.5, 8.6, .2), kol, T((1.4, .6, -.20))); M.giydir(alt, 'ahsap', renk=(.02, .014, .009))
    def duvar(ad, x0, n, y0, ay=1):
        """y boyunca taş duvar; her ikinci dilimde mazgal dişi"""
        z, s = -.02, 0
        while z < 1.86:
            h = .185 + .035 * r.random(); y = y0 - .15 * (s % 2)
            while y < y0 + n:
                en = .30 + .22 * r.random(); dis = z > 1.02; fz = ((y + en / 2 - y0) % 1.75) < .95
                if not dis or fz:
                    t = ag.kutu(f'{ad}{s}_{y:.2f}', (.36 + .02 * r.random(), en - .012, h - .012), kol, T((x0 + (r.random() - .5) * .016, y + en / 2, z + h / 2)) @ R((r.random() - .5) * 1.4, 'X') @ R((r.random() - .5) * 1.6, 'Z'), pah=.012, bol=3, puruz=.011, tohum=len(kol.objects)); M.giydir(t, 'kesme_tas', derz=0, tohum=int(r.integers(0, 9)), kir=.3, islak=islak * .5)
                    q = ag.kutu(f'{ad}h{s}_{y:.2f}', (.33, en + .004, h + .004), kol, T((x0, y + en / 2, z + h / 2)), pah=0, bol=2, puruz=.004, tohum=s); M.giydir(q, 'kesme_tas', renk=(.27, .24, .19), derz=0, tohum=11, kir=.4)
                y += en
            z += h; s += 1
    duvar('d', -1.75, 7.6, -3.2)
    # sancak direği ve bez
    c, uv = ag.boru('direk', [(-1.42, 2.95, 0), (-1.42, 2.95, 3.6)], .030, kol, n=20); M.giydir(c, 'ahsap', uv=uv, renk=(.10, .062, .036))
    def bez(u, v): d = .055 * math.sin(u * 7.5 + v * 2.2) * u + .025 * math.sin(u * 15 + 1 + v * 4) * u; return -1.42 + d, 2.92 - u * 1.05, 3.45 - v * 1.35 - .10 * u * u + .03 * math.sin(u * 6)
    import asker as K
    o, uv = ag.yuzey('sancak', bez, 150, 180, kol, kalin=.003); P = uv - .5; al, ko = K.kule(P[:, 0] * 1.05, -P[:, 1] * 1.35, 2.6); C = np.repeat(np.array(K.TAKIM['mavi'])[None], len(uv), 0); C[al] = K.ALTIN; o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); M.giydir(o, 'yun', uv=uv * [1.05, 1.35], renk_ozn='boya', kir=.3)
    # fıçı ve yaslanmış kalkanlık
    for k, (x, yy) in enumerate(((-1.22, -1.35), (-1.12, 3.75))):
        o, uv, b = ag.donel(f'fici{k}', [(.225, 0), (.262, .18), (.275, .36), (.262, .54), (.225, .72)], kol, n=96, mat=T((x, yy, 0)), bic=lambda a, t, x, y, z: (x * (1 - .012 * (abs(math.sin(a * 9)) < .09)), y * (1 - .012 * (abs(math.sin(a * 9)) < .09)), z)); M.giydir(o, 'ahsap', uv=uv * b, renk=(.17, .10, .055), kir=.4)
        o, uv = ag.yuzey(f'kapak{k}', lambda u, v: (math.cos(u * 6.2832) * .222 * v, math.sin(u * 6.2832) * .222 * v, .695), 48, 4, kol, cu=True, mat=T((x, yy, 0))); M.giydir(o, 'ahsap', renk=(.15, .09, .05))
        for z, q in ((.10, .250), (.24, .2715), (.48, .2715), (.62, .250)): o, uv, b = ag.donel('cember', [(q, z - .018), (q + .0035, z), (q, z + .018)], kol, n=72, mat=T((x, yy, 0)), kalin=.003); M.giydir(o, 'demir', uv=uv * b)
    # ova: uzak tepeler
    def ova(u, v): a = u * 2 * math.pi; q = 7 + v ** 2.2 * 950; x, yy = -math.cos(a) * q, math.sin(a) * q; return x, yy, -5 - 11 * min(1, v * 3) + 46 * v ** 1.6 * (.55 + .6 * noise.noise(Vector((x * .006, yy * .006, 2)))) + 6 * noise.noise(Vector((x * .02, yy * .02, 5)))
    o, _ = ag.yuzey('ova', ova, 260, 90, kol, cu=True); M.giydir(o, 'camur', renk=(.085, .10, .045)); o['iki_yuz'] = 1
    return kol
