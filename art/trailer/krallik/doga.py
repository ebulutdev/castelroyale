# Doğa: arazi, deniz, gökyüzü, ağaç, kaya, çim, parçacık (alev/duman/kar/kıvılcım) malzemeleri ve ışık zaman çizelgesi.
import bpy, math
import numpy as np
import malzeme as Z
from malzeme import N
import zaman as TZ


def lerp_table(rows, t):
    ts = [r[0] for r in rows]
    if t <= ts[0]:
        return {k: np.array(v, float) for k, v in rows[0][1].items()}
    for (a, p), (b, q) in zip(rows, rows[1:]):
        if t < b:
            w = TZ.ss(a, b, t)
            return {k: (np.array(p[k], float) * (1 - w) + np.array(q[k], float) * w) for k in p}
    return {k: np.array(v, float) for k, v in rows[-1][1].items()}


def K(elev, sun, sc, moon, h, l, m, z, cl, world, ex, fog, k, sky, kar, yag, gece):
    """elev: güneş yüksekliği° · sun/moon: şiddet · h,l,m,z: ufuk→tepe renkleri · cl: bulut · fog,k: sis rengi/yoğunluğu · kar: yerdeki · yag: yağan · gece: ateş/pencere parlaklığı"""
    return dict(elev=elev, sun=sun, sc=sc, moon=moon, h=h, l=l, m=m, z=z, cl=cl, world=world, ex=ex, fog=fog, k=k, sky=sky, kar=kar, yag=yag, gece=gece)


# Gün batımı → alacakaranlık → gece → tipi. Geçişlerin hepsi birkaç saniyeye yayılan yumuşak eğriler.
ISIK = [
    (0.0, K(9.5, 5.6, (1., .60, .31), 0., (1.0, .50, .20), (.86, .44, .30), (.36, .36, .50), (.11, .20, .42), (1., .50, .24), .98, .95, (.98, .50, .22), .00055, .30, 0., 0., .22)),
    (5.5, K(6.8, 5.0, (1., .52, .24), 0., (1.0, .44, .16), (.82, .36, .26), (.30, .28, .44), (.09, .15, .35), (1., .42, .20), .94, 1.0, (.92, .42, .18), .00075, .30, 0., 0., .32)),
    (10.5, K(3.2, 3.6, (1., .38, .14), .02, (.95, .33, .12), (.62, .25, .24), (.20, .18, .34), (.055, .09, .23), (.90, .30, .18), .74, .95, (.66, .28, .18), .0011, .35, .05, .04, .55)),
    (14.2, K(.8, 1.1, (1., .26, .09), .18, (.50, .19, .16), (.28, .15, .22), (.095, .105, .22), (.030, .05, .13), (.40, .20, .24), .62, 1.15, (.25, .16, .21), .0015, .45, .28, .32, .80)),
    (17.8, K(-2, .12, (1., .25, .1), .50, (.12, .105, .16), (.085, .085, .15), (.040, .055, .12), (.014, .024, .065), (.12, .12, .19), .50, 1.10, (.095, .10, .155), .0020, .60, .55, .65, 1.)),
    (20.5, K(-5, 0., (1., .25, .1), .72, (.050, .068, .115), (.040, .056, .10), (.022, .034, .070), (.008, .014, .036), (.075, .095, .15), .46, 1.05, (.052, .072, .12), .0021, .60, .72, .75, 1.)),
    (26.3, K(-5, 0., (1., .25, .1), .70, (.050, .064, .105), (.040, .052, .09), (.021, .031, .062), (.008, .013, .032), (.070, .085, .13), .46, 1.05, (.056, .068, .105), .0026, .65, .82, .85, 1.)),
    (33.0, K(-5, 0., (1., .25, .1), .62, (.060, .060, .085), (.045, .050, .078), (.022, .029, .055), (.008, .012, .028), (.085, .080, .11), .50, 1.22, (.048, .050, .072), .0038, .75, .88, .95, 1.)),
    (41.0, K(-5, 0., (1., .25, .1), .50, (.070, .060, .075), (.052, .050, .070), (.026, .030, .050), (.010, .013, .026), (.09, .078, .10), .50, 1.28, (.050, .048, .064), .0058, .85, .95, 1., 1.)),
    (46.0, K(-5, 0., (1., .25, .1), .42, (.085, .075, .085), (.066, .062, .078), (.036, .038, .055), (.015, .018, .030), (.10, .090, .11), .50, 1.28, (.056, .054, .070), .0095, .92, 1., 1., 1.)),
    (48.0, K(-5, 0., (1., .25, .1), .40, (.095, .085, .095), (.076, .072, .086), (.046, .046, .062), (.020, .022, .035), (.11, .10, .12), .46, 1.05, (.064, .062, .078), .0135, .95, 1., 1., 1.)),
]
SUN_AZ, MOON_AZ, MOON_EL = math.radians(269.8), math.radians(128), math.radians(38)


def dirv(az, el):
    return np.array((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))


class Sky:
    def __init__(self, sc):
        self.sc = sc
        w = sc.world = bpy.data.worlds.new('gok')
        w.cycles.sampling_method = 'MANUAL'
        w.cycles.sample_map_resolution = 512
        n = N('', w.node_tree)
        w.node_tree.nodes.clear()
        d = n.n('ShaderNodeTexCoord').outputs['Generated']
        z = n.sep(d)[2]
        self.r = n.n('ShaderNodeValToRGB')
        n.set(self.r.inputs[0], z)
        e = self.r.color_ramp.elements
        e[0].position, e[1].position = 0.0, .85
        a, b = e.new(.10), e.new(.34)
        self.el = [x for x in sorted(e, key=lambda q: q.position)]
        col = self.r.outputs[0]
        # bulutlar: bükülmüş iki katman
        proj = n.vm('DIVIDE', d, n.comb(*(n.math('ADD', n.math('MAXIMUM', z, .0), .16),) * 3))
        self.cm = n.n('ShaderNodeMapping')
        n.set(self.cm.inputs[0], proj)
        c1 = n.noise(self.cm.outputs[0], .55, 9, .60, .6)
        c2 = n.noise(n.vm('MULTIPLY', self.cm.outputs[0], (.5, 1.6, 1)), 1.7, 7, .62)
        cv = n.rng(n.math('ADD', n.math('MULTIPLY', c1, .72), n.math('MULTIPLY', c2, .28)), .47, .68)
        cv = n.math('MULTIPLY', cv, n.rng(z, .005, .12))
        self.ccol = n.n('ShaderNodeRGB').outputs[0]
        self.sun = [n.n('ShaderNodeVectorMath', operation='DOT_PRODUCT') for _ in range(2)]
        for s in self.sun:
            n.set(s.inputs[0], d)
        sd = n.math('MAXIMUM', self.sun[0].outputs['Value'], 0.)
        self.sv = n.n('ShaderNodeValue').outputs[0]
        self.mv = n.n('ShaderNodeValue').outputs[0]
        self.scol = n.n('ShaderNodeRGB').outputs[0]
        shade = n.mix(n.rng(c2, .35, .75), n.mix(1., self.ccol, (.35, .34, .40), 'MULTIPLY'), self.ccol)
        lit = n.mix(n.math('MULTIPLY', n.math('POWER', sd, 6.), .8), shade, n.mix(1., self.scol, (2.0, 1.7, 1.5), 'MULTIPLY'))
        col = n.mix(n.math('MULTIPLY', cv, .80), col, lit)
        for p, a in ((9., .42), (90., 1.0), (2600., 9.)):
            col = n.mix(n.math('MULTIPLY', n.math('POWER', sd, p), n.math('MULTIPLY', self.sv, a)), col, n.mix(1., col, self.scol, 'ADD'), 'MIX') if p < 50 else \
                self._add(n, col, self.scol, n.math('MULTIPLY', n.math('POWER', sd, p), n.math('MULTIPLY', self.sv, a)))
        md = n.math('MAXIMUM', self.sun[1].outputs['Value'], 0.)
        hid = n.math('SUBTRACT', 1., n.math('MULTIPLY', cv, .85))
        for p, a in ((40., .10), (900., .5), (14000., 5.)):
            col = self._add(n, col, (.62, .76, 1.), n.math('MULTIPLY', n.math('MULTIPLY', n.math('POWER', md, p), hid), n.math('MULTIPLY', self.mv, a)))
        bg = n.n('ShaderNodeBackground')
        n.set(bg.inputs[0], col)
        self.st = bg.inputs[1]
        o = n.n('ShaderNodeOutputWorld')
        n.t.links.new(bg.outputs[0], o.inputs[0])
        self.L = []
        for nm, ang in (('gunes', 1.2), ('ay', 1.6), ('dolgu', 60)):
            l = bpy.data.lights.new(nm, 'SUN')
            l.angle = math.radians(ang)
            ob = bpy.data.objects.new(nm, l)
            ob.rotation_mode = 'QUATERNION'
            sc.collection.objects.link(ob)
            self.L.append((l, ob))
        self.L[1][0].color = (.58, .72, 1.)
        self.L[2][0].color, self.L[2][0].use_shadow = (1., .74, .58), False

    @staticmethod
    def _add(n, a, b, f):
        x = n.n('ShaderNodeMix', data_type='RGBA', blend_type='ADD')
        x.clamp_factor = False
        n.set(x.inputs[0], f)
        n.set(x.inputs[6], a)
        n.set(x.inputs[7], b)
        return x.outputs[2]

    def set(self, t, air):
        from mathutils import Vector
        k = lerp_table(ISIK, t)
        for e, c in zip(self.el, ('h', 'l', 'm', 'z')):
            e.color = (*k[c], 1)
        self.ccol.default_value, self.scol.default_value = (*k['cl'], 1), (*k['sc'], 1)
        sd, md = dirv(SUN_AZ, math.radians(float(k['elev']))), dirv(MOON_AZ, MOON_EL)
        self.sun[0].inputs[1].default_value, self.sun[1].inputs[1].default_value = sd, md
        self.sv.default_value, self.mv.default_value = min(1., float(k['sun']) / 3.2), float(k['moon'])
        self.cm.inputs['Location'].default_value = (t * .012, t * .02, 0)
        self.st.default_value = float(k['world'])
        for (l, o), d, e in zip(self.L, (sd, md, dirv(SUN_AZ + 2.6, .6)), (float(k['sun']), float(k['moon']) * .36, float(k['sun']) * .16)):
            l.energy = e
            o.rotation_quaternion = Vector(d).to_track_quat('Z', 'Y')
        self.L[0][0].color = k['sc']
        air['Kar'].default_value, air['Islak'].default_value, air['Saat'].default_value = float(k['kar']), float(k['gece']), t
        self.sc.view_settings.exposure = float(k['ex'])
        return k


# ---------------------------------------------------------------- arazi
def mat_ground():
    n = N('d_arazi')
    p = n.pos()
    a = n.sep(n.attr('a'))          # yol, çiğnenmiş, kıyı uzaklığı/50
    z = n.sep(p)[2]
    up = n.up()
    b, m, f, ff = n.noise(p, .018, 6, .6), n.noise(p, .16, 7, .62), n.noise(p, 1.5, 7, .66), n.noise(p, 11, 6, .7)
    g = n.mix(n.rng(b, .35, .65), (.072, .100, .027), (.150, .138, .045))
    g = n.mix(n.math('MULTIPLY', n.rng(m, .42, .66), .8), g, (.150, .118, .048))
    g = n.mix(1., g, n.mix(f, (.45, .45, .45), (1.5, 1.5, 1.5)), 'MULTIPLY')
    dirt = n.mix(f, (.052, .036, .024), (.155, .112, .075))
    peb = n.n('ShaderNodeTexVoronoi', feature='F1')
    n.set(peb.inputs['Vector'], p)
    peb.inputs['Scale'].default_value = 3.6
    dirt = n.mix(n.math('MULTIPLY', n.rng(peb.outputs[0], .34, .16), .55), dirt, (.24, .215, .185))
    td = n.rng(n.math('ADD', a[1], n.math('ADD', n.math('MULTIPLY_ADD', m, .9, -.45), n.math('MULTIPLY_ADD', f, .5, -.25))), .34, .72)
    rd = n.rng(n.math('ADD', a[0], n.math('MULTIPLY_ADD', f, .6, -.3)), .28, .66)
    c = n.mix(n.math('MAXIMUM', td, rd), g, dirt)
    # kaya: dik yamaçlar, tabakalı
    sl = n.rng(n.math('ADD', up, n.math('MULTIPLY_ADD', m, .34, -.17)), .93, .80)
    strat = n.noise(n.vm('MULTIPLY', p, (.12, .12, 1.4)), 1., 7, .65)
    crack = n.noise(n.vm('MULTIPLY', p, (.55, .55, .10)), 1., 8, .68, .6)
    strat = n.math('ADD', n.math('MULTIPLY', n.rng(strat, .36, .64), .5), n.math('MULTIPLY', n.rng(crack, .36, .62), .5))
    rock = n.mix(strat, (.050, .046, .044), (.40, .365, .325))
    rock = n.mix(1., rock, n.mix(ff, (.55, .55, .55), (1.4, 1.4, 1.4)), 'MULTIPLY')
    rock = n.mix(n.math('MULTIPLY', n.rng(b, .45, .6), .5), rock, (.115, .112, .060))
    c = n.mix(sl, c, rock)
    sand = n.math('MULTIPLY', n.rng(n.math('ADD', z, n.math('MULTIPLY_ADD', m, 2., -1.)), 4.4, 2.2), n.rng(sl, .9, .3))
    c = n.mix(sand, c, n.mix(f, (.26, .205, .135), (.44, .365, .255)))
    wet = n.rng(z, 1.2, .25)
    c = n.mix(wet, c, n.mix(1., c, (.35, .35, .36), 'MULTIPLY'))
    h = n.math('ADD', n.math('MULTIPLY', f, .55), n.math('ADD', n.math('MULTIPLY', ff, .22), n.math('MULTIPLY', strat, n.math('MULTIPLY', sl, 6.5))))
    h = n.math('ADD', h, n.math('MULTIPLY', n.rng(peb.outputs[0], .34, .05), n.math('MULTIPLY', rd, .25)))
    # kar: yol ve meydanda ayak izleriyle incelir
    bs = n.n('ShaderNodeBsdfPrincipled')
    kar = n.air('Kar')
    th = n.math('SUBTRACT', n.math('MULTIPLY', kar, 1.35), n.math('ADD', n.math('MULTIPLY', n.math('MAXIMUM', td, rd), .42), n.math('MULTIPLY', n.math('SUBTRACT', 1., up), 1.5)))
    sn = n.rng(n.math('ADD', th, n.math('ADD', n.math('MULTIPLY_ADD', m, .9, -.45), n.math('MULTIPLY_ADD', f, .55, -.27))), .30, .58)
    sn = n.math('MULTIPLY', n.math('MULTIPLY', sn, n.rng(kar, .0, .08)), n.rng(z, .4, 1.6))
    c = n.mix(sn, c, n.mix(n.noise(p, .35, 4), (.70, .75, .84), (.86, .89, .95)))
    n.set(bs.inputs['Base Color'], c)
    n.set(bs.inputs['Roughness'], n.mixf(sn, n.mixf(wet, .93, .35), .58))
    bs.inputs['Specular IOR Level'].default_value = .3
    n.set(bs.inputs['Normal'], n.bump(n.mixf(sn, h, n.math('ADD', n.math('MULTIPLY', m, 2.2), n.math('ADD', .8, n.math('MULTIPLY', f, .35)))), .9, .22))
    o = n.n('ShaderNodeOutputMaterial')
    n.t.links.new(bs.outputs[0], o.inputs[0])
    return n.m


def mat_sea():
    n = N('d_deniz')
    p = n.pos()
    t = n.air('Saat')
    sd = n.sep(n.attr('a'))[2]
    w0 = n.noise(n.vm('MULTIPLY', p, (1, .45, 1)), .035, 3, .5, w=n.math('MULTIPLY', t, .16))
    w1 = n.noise(n.vm('MULTIPLY', p, (1, .55, 1)), .13, 5, .55, .4, w=n.math('MULTIPLY', t, .30))
    w2 = n.noise(p, .9, 6, .6, .3, w=n.math('MULTIPLY', t, .7))
    h = n.math('ADD', n.math('MULTIPLY', w0, 3.0), n.math('ADD', n.math('MULTIPLY', w1, 1.5), n.math('MULTIPLY', w2, .22)))
    fo = n.math('MULTIPLY', n.rng(sd, -.50, -.02), 1.)
    lace = n.noise(p, .55, 8, .72, .8, w=n.math('MULTIPLY', t, .25))
    band = n.math('SINE', n.math('ADD', n.math('MULTIPLY', sd, 26.), n.math('ADD', n.math('MULTIPLY', t, -1.1), n.math('MULTIPLY', w1, 7.))))
    foam = n.rng(n.math('ADD', lace, n.math('ADD', n.math('MULTIPLY', fo, .34), n.math('MULTIPLY', n.math('MULTIPLY', band, fo), .13))), .62, .82)
    foam = n.math('MAXIMUM', n.math('MULTIPLY', foam, fo), n.math('MULTIPLY', n.rng(n.math('ADD', n.math('MULTIPLY', w1, .7), n.math('MULTIPLY', w2, .3)), .60, .70), .35))
    c = n.mix(n.rng(sd, -1.2, -.05), (.004, .016, .026), (.018, .078, .082))
    bs = n.n('ShaderNodeBsdfPrincipled')
    n.set(bs.inputs['Base Color'], n.mix(foam, c, (.62, .68, .72)))
    n.set(bs.inputs['Roughness'], n.mixf(foam, .09, .7))
    bs.inputs['Specular IOR Level'].default_value = .55
    n.set(bs.inputs['Normal'], n.bump(n.math('ADD', h, n.math('MULTIPLY', foam, .25)), 1., 1.0))
    o = n.n('ShaderNodeOutputMaterial')
    n.t.links.new(bs.outputs[0], o.inputs[0])
    return n.m


def grid_mesh(name, xs, ys, z, attr, mat):
    n, m = len(xs), len(ys)
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    ix = np.arange(n * m).reshape(n, m)
    F = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)
    V = np.stack([X, Y, z * np.ones_like(X)], -1).reshape(-1, 3).astype(np.float32)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.ravel())
    me.loops.add(len(F) * 4)
    me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32))
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', (np.arange(len(F)) * 4).astype(np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.attributes.new('a', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack(attr, -1).reshape(-1, 3).astype(np.float32).ravel())
    me.materials.append(mat)
    me.update(calc_edges=True)
    return me


# ---------------------------------------------------------------- ağaç, kaya, çim
def mat_leaf(name, c0, c1, snow=1.2, trans=.25):
    n = N(name)
    p = n.pos()
    rnd = n.n('ShaderNodeObjectInfo').outputs['Random']
    c = n.mix(n.noise(p, 1.3, 4), c0, c1)
    c = n.mix(1., c, n.mix(rnd, (.65, .68, .62), (1.3, 1.22, 1.15)), 'MULTIPLY')
    n.surf(c, .75, 0., snow=snow, snow_at=(-.15, .40), spec=.2)
    return n.m


def conifer(seed, mats):
    """Gerçek çam: gövde + halka halka sarkan dallar, her dalda yüzlerce iğne demeti"""
    r = np.random.default_rng(seed)
    H, V, F, M = 15.0, [], [], []
    n = 0

    def add(v, f, m):
        nonlocal n
        V.append(np.asarray(v, float))
        F.append(np.asarray(f, int) + n)
        M.append(np.full(len(f), m))
        n += len(v)
    k = 8
    a = np.arange(k) / k * 2 * math.pi
    zz = np.linspace(-.5, H * .97, 7)
    rr = .26 * (1 - zz / H * .96) + .02
    v = np.stack([np.cos(a)[None] * rr[:, None], np.sin(a)[None] * rr[:, None], np.repeat(zz[:, None], k, 1)], -1).reshape(-1, 3)
    ix = np.arange(7 * k).reshape(7, k)
    add(v, np.stack([ix[:-1], np.roll(ix, -1, 1)[:-1], np.roll(ix, -1, 1)[1:], ix[1:]], -1).reshape(-1, 4), 0)
    z = H * .12
    while z < H * .985:
        f = z / H
        L = (3.5 * (1 - f) ** .82 + .18) * r.uniform(.85, 1.12)
        nb = int(6 + 5 * (1 - f))
        a0 = r.uniform(0, 6.28)
        for i in range(nb):
            an = a0 + 6.283 * i / nb + r.normal(0, .14)
            l = L * r.uniform(.75, 1.1)
            droop = r.uniform(.22, .42) * (1 - f * .9)
            m = max(3, int(l / .26))
            t = (np.arange(m) + .6) / m
            d = np.array((math.cos(an), math.sin(an), 0.))
            s = np.array((-d[1], d[0], 0.))
            P = z + (f * .5 * t * l) - droop * l * t ** 1.5 + .10 * l * t ** 3
            C = d * (t * l)[:, None] + np.array((0, 0, 1.)) * P[:, None]
            w = (.20 + .34 * l * .42 * (1 - t) ** .7) * r.uniform(.85, 1.2, m)
            g = .30
            for sg in (-1, 1):           # iki yana yatık iğne demetleri
                for q in range(2):
                    p0 = C - d * .05
                    tip = C + s * sg * (w * (1 - .35 * q))[:, None] + d * (g * (.55 + .5 * q)) + np.array((0, 0, -1.)) * (w * r.uniform(.25, .55, m))[:, None]
                    p1, p2 = p0 + d * .13 + np.array((0, 0, .04)), p0 - d * .10
                    v = np.stack([p2, p1, tip + d * .05, tip - d * .05], 1).reshape(-1, 3)
                    add(v, np.arange(m * 4).reshape(m, 4), 1)
        z += H * .034 * (1.25 - f * .65)
    return Z.to_mesh(f'cam{seed}', np.concatenate(V), np.concatenate(F), np.concatenate(M), mats, smooth=True, sharp=0)


def rockmesh(seed, mat):
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    v = np.array([x.co[:] for x in bm.verts])
    f = np.array([[q.index for q in p.verts] for p in bm.faces])
    bm.free()
    r = np.random.default_rng(seed)
    d = np.zeros(len(v))
    for _ in range(16):                     # düzlemlerle yontma → köşeli kaya
        q = r.normal(size=3)
        q /= np.linalg.norm(q)
        c = r.uniform(.55, .85)
        o = v @ q
        v -= np.maximum(o - c, 0)[:, None] * q * .94
    for s, a in ((2.2, .10), (5., .045), (11., .02)):
        ph = r.uniform(0, 6, 3)
        d += a * np.sin(v[:, 0] * s + ph[0] + 1.3 * np.sin(v[:, 1] * s * .8)) * np.sin(v[:, 1] * s * 1.1 + ph[1]) * np.cos(v[:, 2] * s + ph[2])
    v = v * (1 + d)[:, None] * np.array((1.25, 1., .85))
    return Z.to_mesh(f'kaya{seed}', v, np.c_[f, f[:, 0]], np.zeros(len(f)), [mat], smooth=True, sharp=32)


def mat_rock():
    n = N('d_kaya')
    p = n.pos()
    a, b = n.noise(p, .9, 7, .65), n.noise(p, 7, 7, .7)
    c = n.mix(a, (.085, .082, .080), (.31, .29, .27))
    c = n.mix(1., c, n.mix(b, (.55, .55, .55), (1.4, 1.4, 1.4)), 'MULTIPLY')
    c = n.mix(n.rng(n.sep(p)[2], 2.2, .6), c, (.030, .032, .030))
    n.surf(c, .85, 0., n.bump(n.math('ADD', b, n.math('MULTIPLY', a, 2.)), .7, .08), snow=1.1)
    return n.m


def grass_tile(seed, mat, size=3.0, blades=2600):
    r = np.random.default_rng(seed)
    p = np.clip(r.normal(0, size * .36, (blades, 2)), -size, size)
    cl = np.sin(p[:, 0] * 3.1 + seed) * np.cos(p[:, 1] * 2.7 + seed * 2)
    h = r.uniform(.10, .30, blades) * (1 + .6 * cl)
    a = r.uniform(0, 6.283, blades)
    w = r.uniform(.006, .012, blades)
    s = np.stack([np.cos(a), np.sin(a), 0 * a], -1) * w[:, None]
    l = np.stack([-np.sin(a), np.cos(a), 0 * a], -1) * (h * r.uniform(.2, .8, blades))[:, None]
    b = np.c_[p, np.full(blades, -.03)]
    up = np.array((0, 0, 1.))
    v = np.stack([b - s, b + s, b + l * .35 + s * .7 + up * (h * .62)[:, None], b + l * .35 - s * .7 + up * (h * .62)[:, None], b + l + up * h[:, None]], 1).reshape(-1, 3)
    i = np.arange(blades)[:, None] * 5
    f = np.concatenate([i + np.array([[0, 1, 2, 3]]), i + np.array([[3, 2, 4, 3]])])
    return Z.to_mesh(f'cim{seed}', v, f, np.zeros(len(f)), [mat], smooth=True, sharp=0)


# ---------------------------------------------------------------- parçacık yüzeyleri (tek ağ, her karede yeniden yazılır)
def _alpha_mat(name, build):
    n = N(name)
    q, k = n.attr('q'), n.attr('k')
    al, sh = build(n, n.sep(q), q, n.sep(k))
    mx, tr, o = n.n('ShaderNodeMixShader'), n.n('ShaderNodeBsdfTransparent'), n.n('ShaderNodeOutputMaterial')
    n.set(mx.inputs[0], al)
    n.t.links.new(tr.outputs[0], mx.inputs[1])
    n.t.links.new(sh, mx.inputs[2])
    n.t.links.new(mx.outputs[0], o.inputs[0])
    return n.m


def mat_puff(name, c0, c1, glow=0.0):
    """Duman / toz / kar savruğu: gürültülü, yumuşak kenarlı. k = (opaklık, ısı, yaş)"""
    def b(n, s, q, k):
        r = n.vm('LENGTH', n.comb(s[0], s[1], 0.), out=1)
        p = n.comb(s[0], s[1], n.math('MULTIPLY_ADD', s[2], 37., n.math('MULTIPLY', k[2], .5)))
        nz = n.noise(p, 1.35, 7, .62, .5)
        d = n.math('SUBTRACT', n.math('MULTIPLY_ADD', nz, 1.15, .22), r)
        al = n.math('MULTIPLY', n.rng(d, -.10, .52), k[0], clamp=True)
        df, tl, ad, em, mx = (n.n(x) for x in ('ShaderNodeBsdfDiffuse', 'ShaderNodeBsdfTranslucent', 'ShaderNodeAddShader', 'ShaderNodeEmission', 'ShaderNodeMixShader'))
        c = n.mix(n.rng(nz, .3, .7), c0, c1)
        n.set(df.inputs[0], c)
        n.set(tl.inputs[0], c)
        mx.inputs[0].default_value = .5
        n.t.links.new(df.outputs[0], mx.inputs[1])
        n.t.links.new(tl.outputs[0], mx.inputs[2])
        n.set(em.inputs[0], (1., .20, .03))
        n.set(em.inputs[1], n.math('MULTIPLY', k[1], n.rng(nz, .40, .72, 0., 7.)))
        n.t.links.new(mx.outputs[0], ad.inputs[0])
        n.t.links.new(em.outputs[0], ad.inputs[1])
        return al, ad.outputs[0]
    return _alpha_mat(name, b)


def mat_flame():
    """Alev dili: yukarı akan gürültüyle yırtılan damla biçimi. q=(u,v 0..1,rastgele) k=(opaklık, güç, saat)"""
    def b(n, s, q, k):
        v = n.math('MULTIPLY_ADD', s[1], .5, .5)
        fl = n.math('MULTIPLY', k[2], 1.)
        p = n.comb(n.math('MULTIPLY', s[0], 1.1), n.math('SUBTRACT', n.math('MULTIPLY', v, 1.7), n.math('MULTIPLY', fl, 2.3)), n.math('MULTIPLY_ADD', s[2], 53., n.math('MULTIPLY', fl, .6)))
        nz = n.noise(p, 1.9, 5, .55, .4)
        sway = n.math('MULTIPLY', n.math('MULTIPLY_ADD', n.noise(n.comb(n.math('MULTIPLY', s[2], 91.), n.math('SUBTRACT', v, n.math('MULTIPLY', fl, 1.6)), 0.), 1.5, 2), 1.1, -.55), n.math('MULTIPLY', v, 1.1))
        x = n.math('ABSOLUTE', n.math('ADD', s[0], sway))
        prof = n.math('MULTIPLY', n.math('POWER', n.math('MAXIMUM', n.math('SUBTRACT', 1.02, v), 0.), .85), n.rng(v, -.02, .16))
        d = n.math('SUBTRACT', n.math('SUBTRACT', n.math('MULTIPLY', prof, .72), x), n.math('MULTIPLY', n.math('MULTIPLY_ADD', nz, 1.5, -.52), n.math('MULTIPLY_ADD', v, .75, .18)))
        core = n.rng(d, .02, .42)
        al = n.math('MULTIPLY', n.rng(d, -.02, .12), k[0], clamp=True)
        c = n.mix(core, (1., .13, .012), (1., .46, .10))
        c = n.mix(n.rng(core, .6, 1.), c, (1., .72, .32))
        em = n.n('ShaderNodeEmission')
        n.set(em.inputs[0], c)
        n.set(em.inputs[1], n.math('MULTIPLY', k[1], n.rng(d, 0., .40, 3.5, 26.)))
        return al, em.outputs[0]
    return _alpha_mat('p_alev', b)


def mat_spark():
    def b(n, s, q, k):
        em = n.n('ShaderNodeEmission')
        n.set(em.inputs[0], n.mix(k[1], (1., .16, .02), (1., .58, .20)))
        n.set(em.inputs[1], n.math('MULTIPLY', k[0], 42.))
        return n.rng(n.math('ABSOLUTE', s[0]), 1., .3), em.outputs[0]
    return _alpha_mat('p_kor', b)


def mat_flake():
    def b(n, s, q, k):
        r = n.vm('LENGTH', n.comb(s[0], s[1], 0.), out=1)
        df, em, ad = n.n('ShaderNodeBsdfDiffuse'), n.n('ShaderNodeEmission'), n.n('ShaderNodeAddShader')
        df.inputs[0].default_value = (.9, .93, 1, 1)
        em.inputs[0].default_value, em.inputs[1].default_value = (.6, .7, .9, 1), .05
        n.t.links.new(df.outputs[0], ad.inputs[0])
        n.t.links.new(em.outputs[0], ad.inputs[1])
        return n.math('MULTIPLY', n.rng(r, 1., .25), k[0]), ad.outputs[0]
    return _alpha_mat('p_kar', b)


def mat_arrow():
    n = N('p_ok')
    n.surf((.10, .065, .038), .7, 0., snow=0.)
    return n.m


class Quads:
    """Dörtgen bulutu: tek nesne, her karede numpy ile yeniden kurulur"""

    def __init__(self, name, mat, coll, shadow=False):
        self.name, self.mat = name, mat
        self.ob = bpy.data.objects.new(name, bpy.data.meshes.new(name))
        self.ob.visible_shadow = shadow
        coll.objects.link(self.ob)

    def write(self, P, X, Y, rnd, k):
        """P [n,3] merkez; X, Y [n,3] yarım eksenler; rnd [n]; k [n,3]"""
        old = self.ob.data
        me = bpy.data.meshes.new(self.name)
        n = len(P)
        if n:
            v = np.stack([P - X - Y, P + X - Y, P + X + Y, P - X + Y], 1).reshape(-1, 3).astype(np.float32)
            me.vertices.add(n * 4)
            me.vertices.foreach_set('co', v.ravel())
            me.loops.add(n * 4)
            me.loops.foreach_set('vertex_index', np.arange(n * 4, dtype=np.int32))
            me.polygons.add(n)
            me.polygons.foreach_set('loop_start', np.arange(n, dtype=np.int32) * 4)
            q = np.empty((n, 4, 3), np.float32)
            q[..., :2] = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)])
            q[..., 2] = np.asarray(rnd)[:, None]
            me.attributes.new('q', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', q.ravel())
            me.attributes.new('k', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.repeat(np.asarray(k, np.float32), 4, 0).ravel())
            me.materials.append(self.mat)
            me.update(calc_edges=True)
        self.ob.data = me
        bpy.data.meshes.remove(old)
        self.ob.hide_render = n == 0
