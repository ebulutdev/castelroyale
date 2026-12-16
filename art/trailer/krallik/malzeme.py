# Gerçekçi (PBR) malzemeler. Hepsi ortak "Hava" düğüm grubunu okur: kar ve ıslaklık film boyunca yumuşakça değişir.
# Krallık rengi = nesne rengi (Object Info > Color), arma sırası = nesne rengi alfası → 8 ordu aynı ağları paylaşır.
import bpy, math, os
import numpy as np

KC = ['#2e86de', '#e03c3c', '#27ae60', '#e6a119', '#8e44ad', '#0ea5b7', '#e66822', '#d63d7f']       # server/db.js KINGDOM_COLORS
M = {}


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def kcol(k):
    """Boyalı yün gibi: oyundaki renk, biraz koyu ve daha az neon"""
    c = lin(KC[k])
    g = c @ (.2126, .7152, .0722)
    return np.clip((c * .80 + g * .20) * .58, 0, 1)


class N:
    serpinti = False
    """Kısa yazımlı düğüm kurucu"""

    def __init__(self, name, tree=None):
        if tree is None:
            self.m = bpy.data.materials.new(name)
            self.m.use_nodes = True
            tree = self.m.node_tree
            tree.nodes.clear()
        self.t = tree

    def n(self, typ, **k):
        x = self.t.nodes.new(typ)
        for a, b in k.items():
            setattr(x, a, b)
        return x

    def set(self, sock, v):
        if hasattr(v, 'node'):
            self.t.links.new(v, sock)
        elif v is not None:
            if hasattr(sock.default_value, '__len__') and np.size(v) == 3 and len(sock.default_value) == 4:
                v = (*v, 1)
            sock.default_value = v if np.size(v) == 1 else tuple(v)

    def math(self, op, a, b=0.5, c=None, clamp=False):
        x = self.n('ShaderNodeMath', operation=op, use_clamp=clamp)
        for s, v in zip(x.inputs, (a, b, c)):
            self.set(s, v)
        return x.outputs[0]

    def mix(self, f, a, b, mode='MIX'):
        x = self.n('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        self.set(x.inputs[0], f)
        self.set(x.inputs[6], a)
        self.set(x.inputs[7], b)
        return x.outputs[2]

    def rng(self, v, a, b, c=0., d=1., smooth=True):
        x = self.n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP' if smooth else 'LINEAR')
        for s, q in zip(x.inputs, (v, a, b, c, d)):
            self.set(s, q)
        return x.outputs[0]

    def noise(self, vec, scale, detail=5, rough=.55, dist=0., w=None, out=0):
        x = self.n('ShaderNodeTexNoise', noise_dimensions='3D' if w is None else '4D')
        if vec is not None:
            self.set(x.inputs['Vector'], vec)
        if w is not None:
            self.set(x.inputs['W'], w)
        for k, v in (('Scale', scale), ('Detail', detail), ('Roughness', rough), ('Distortion', dist)):
            x.inputs[k].default_value = v
        return x.outputs[out]

    def attr(self, name, out='Vector'):
        return self.n('ShaderNodeAttribute', attribute_name=name).outputs[out]

    def vm(self, op, a, b=None, c=None, out=0):
        x = self.n('ShaderNodeVectorMath', operation=op)
        for s, v in zip(x.inputs, (a, b, c)):
            if v is not None:
                self.set(s, v)
        return x.outputs[out]

    def sep(self, v):
        return self.n_link('ShaderNodeSeparateXYZ', v).outputs

    def n_link(self, typ, v):
        x = self.n(typ)
        self.set(x.inputs[0], v)
        return x

    def comb(self, x=0., y=0., z=0.):
        c = self.n('ShaderNodeCombineXYZ')
        for s, v in zip(c.inputs, (x, y, z)):
            self.set(s, v)
        return c.outputs[0]

    def bump(self, h, strength, dist, normal=None):
        b = self.n('ShaderNodeBump')
        self.set(b.inputs['Height'], h)
        self.set(b.inputs['Strength'], strength)
        b.inputs['Distance'].default_value = dist
        if normal is not None:
            self.set(b.inputs['Normal'], normal)
        return b.outputs[0]

    def air(self, k):
        if not hasattr(self, '_air'):
            self._air = self.n('ShaderNodeGroup', node_tree=AIR)
        return self._air.outputs[k]

    def up(self):
        return self.sep(self.n('ShaderNodeNewGeometry').outputs['Normal'])[2]

    def pos(self):
        return self.n('ShaderNodeNewGeometry').outputs['Position']

    def surf(self, col, rough=.8, metal=0., normal=None, snow=1.0, spec=.35, emit=None, estr=0., sheen=0., coat=0., snow_at=(.35, .75), sss=0.):
        """Son katman: üstte yüzeye düşen kar + ıslaklık"""
        bs = self.n('ShaderNodeBsdfPrincipled')
        if snow > 0:
            nz = self.noise(self.pos(), 2.3, 5, .6)
            k = self.math('MULTIPLY', self.rng(self.math('ADD', self.up(), self.math('MULTIPLY_ADD', nz, .7, -.35)), *snow_at), self.math('MULTIPLY', self.air('Kar'), snow), clamp=True)
            k = self.rng(self.math('MULTIPLY_ADD', self.noise(self.pos(), 9, 4), .35, self.math('SUBTRACT', k, .17)), .12, .62)
            k = self.math('MULTIPLY', k, self.rng(self.air('Kar'), .0, .12))
            if N.serpinti:      # askerde kar örtü değil, seyrek serpinti
                k = self.math('MULTIPLY', k, self.rng(self.noise(self.pos(), 42, 4, .7), .50, .66, 0., .75))
            col = self.mix(k, col, (.82, .86, .93))
            rough = self.mixf(k, rough, .62)
            metal = self.mixf(k, metal, 0.)
        for a, v in (('Base Color', col), ('Roughness', rough), ('Metallic', metal), ('Specular IOR Level', spec), ('Normal', normal)):
            if v is not None:
                self.set(bs.inputs[a], v)
        if emit is not None:
            self.set(bs.inputs['Emission Color'], emit)
            self.set(bs.inputs['Emission Strength'], estr)
        if sheen:
            bs.inputs['Sheen Weight'].default_value = sheen
        if coat:
            bs.inputs['Coat Weight'].default_value = coat
        if sss:
            bs.inputs['Subsurface Weight'].default_value = sss
            bs.inputs['Subsurface Scale'].default_value = .02
        o = self.n('ShaderNodeOutputMaterial')
        self.t.links.new(bs.outputs[0], o.inputs[0])
        return bs

    def mixf(self, f, a, b):
        x = self.n('ShaderNodeMix', data_type='FLOAT')
        self.set(x.inputs[0], f)
        self.set(x.inputs[2], a)
        self.set(x.inputs[3], b)
        return x.outputs[0]


def make_air():
    global AIR
    AIR = bpy.data.node_groups.new('Hava', 'ShaderNodeTree')
    go = AIR.nodes.new('NodeGroupOutput')
    AIR_V = {}
    for k in ('Kar', 'Islak', 'Saat'):
        AIR.interface.new_socket(name=k, in_out='OUTPUT', socket_type='NodeSocketFloat')
        v = AIR.nodes.new('ShaderNodeValue')
        v.outputs[0].default_value = 0.
        AIR.links.new(v.outputs[0], go.inputs[k])
        AIR_V[k] = v.outputs[0]
    return AIR_V


def heraldry(path):
    """8 krallığın arması, tek atlas (4x2), gri: 0 = kumaş rengi, 1 = altın/gümüş motif. Basit tarihî figürler."""
    from math import cos, sin, pi
    S = 256
    y, x = np.mgrid[0:S, 0:S]
    u, v = (x + .5) / S * 2 - 1, 1 - (y + .5) / S * 2
    r, th = np.hypot(u, v), np.arctan2(v, u)
    f = []
    f.append((np.abs(u) < .13) & (np.abs(v) < .78) | (np.abs(v - .12) < .13) & (np.abs(u) < .62))                             # haç
    ch = np.abs(v + np.abs(u) * .9 - .15) < .15
    f.append((ch | (np.abs(v + np.abs(u) * .9 + .42) < .12)) & (np.abs(u) < .8) & (np.abs(v) < .85))                          # çifte şeron
    tr = np.zeros_like(u, bool)
    for k in range(3):
        z0 = .72 - .42 * k
        tr |= (v < z0) & (v > z0 - .48) & (np.abs(u) < (z0 - v) * (.75 + .12 * k))
    f.append(tr | (np.abs(u) < .07) & (v < -.3) & (v > -.8))                                                                   # çam
    f.append((r < .30) | (r < .78) & (r > .36) & (np.cos(th * 12) > .25 + (r - .36)))                                          # güneş
    cr = (np.abs(v + .32) < .16) & (np.abs(u) < .62)
    for k in (-1, 0, 1):
        cr |= (v > -.2) & (v < .52 - .14 * abs(k)) & (np.abs(u - k * .46) < .24 * (1 - (v + .2) / .85))
    f.append(cr | (np.hypot(u, v - .60) < .10) | (np.hypot(np.abs(u) - .46, v - .46) < .085))                                  # taç
    f.append(((np.abs(v - .16 * np.sin(u * 7) - .38) < .10) | (np.abs(v - .16 * np.sin(u * 7)) < .10) | (np.abs(v - .16 * np.sin(u * 7) + .38) < .10)) & (np.abs(u) < .78))   # dalga
    ham = (np.abs(v - .42) < .17) & (np.abs(u) < .48) | (np.abs(u) < .075) & (v < .42) & (v > -.80)
    f.append(ham)                                                                                                              # çekiç
    a5 = (th - pi / 2 + pi / 5) % (2 * pi / 5) - pi / 5
    f.append(r < .78 * cos(pi / 5) * .52 / np.maximum(np.cos(np.abs(a5) - 0) * .0 + np.cos(pi / 5 - np.abs(a5)) * .62, .2) * (1.0) * (np.cos(a5 * 5) * .30 + .86))   # yıldız
    at = np.zeros((S * 2, S * 4), np.float32)
    for k, q in enumerate(f):
        at[(k // 4) * S:(k // 4 + 1) * S, (k % 4) * S:(k % 4 + 1) * S] = q
    at = (at + np.roll(at, 1, 0) + np.roll(at, 1, 1) + np.roll(at, -1, 0) + np.roll(at, -1, 1)) / 5
    im = bpy.data.images.new('arma', S * 4, S * 2, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((S * 2, S * 4, 4), np.float32)
    px[..., :3] = at[::-1, :, None]
    im.pixels.foreach_set(px.ravel())
    im.pack()
    return im


def emblem(n, uv, img):
    """uv (0..1 içinde) + nesne alfası → atlas hücresi; dışarıda 0"""
    oi = n.n('ShaderNodeObjectInfo')
    k = n.math('ROUND', n.math('MULTIPLY', oi.outputs['Alpha'], 10.0))
    s = n.sep(uv)
    cx = n.math('FLOORED_MODULO', k, 4.0)
    cy = n.math('SUBTRACT', 1.0, n.math('FLOOR', n.math('DIVIDE', k, 4.0)))
    ins = n.math('MULTIPLY', n.math('MULTIPLY', n.math('GREATER_THAN', s[0], .01), n.math('LESS_THAN', s[0], .99)), n.math('MULTIPLY', n.math('GREATER_THAN', s[1], .01), n.math('LESS_THAN', s[1], .99)))
    t = n.n('ShaderNodeTexImage', image=img, extension='EXTEND')
    n.set(t.inputs[0], n.comb(n.math('DIVIDE', n.math('ADD', cx, s[0]), 4.0), n.math('DIVIDE', n.math('ADD', cy, s[1]), 2.0)))
    return n.math('MULTIPLY', t.outputs[0], ins), oi.outputs['Color'], oi.outputs['Random']


def soldiers(img):
    """asker.py MATS sırasıyla malzeme listesi"""
    R = 'rest'
    # zincir zırh
    n = N('a_mail')
    p = n.attr(R)
    s = n.sep(p)
    q = n.comb(n.math('MULTIPLY', n.math('ARCTAN2', s[1], s[0]), .14), 0, s[2])
    v = n.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    n.set(v.inputs['Vector'], n.vm('MULTIPLY', p, (1, 1, 1.5)))
    v.inputs['Scale'].default_value = 95
    v.inputs['Randomness'].default_value = .35
    d = v.outputs[0]
    c = n.mix(n.rng(d, 0, .12), (.10, .105, .115), (.46, .47, .50))
    c = n.mix(n.rng(n.noise(p, 6), .5, .75), c, (.16, .10, .06))
    n.surf(c, .42, .85, n.bump(n.rng(d, 0, .25), .9, .004), snow=.45)
    M['mail'] = n.m
    # dövme çelik
    n = N('a_steel')
    p = n.attr(R)
    big, fine = n.noise(p, 9, 6, .6), n.noise(n.vm('MULTIPLY', p, (1, 1, .12)), 160, 3)
    c = n.mix(n.rng(big, .35, .7), (.50, .51, .53), (.30, .30, .31))
    c = n.mix(n.math('MULTIPLY', n.rng(n.noise(p, 26, 6, .65), .58, .74), .7), c, (.15, .085, .05))
    ro = n.math('ADD', n.rng(big, .3, .75, .20, .46), n.math('MULTIPLY', fine, .12))
    n.surf(c, ro, .95, n.bump(n.math('ADD', n.noise(p, 34, 3), n.math('MULTIPLY', fine, .15)), .22, .004), snow=.75)
    M['steel'] = n.m
    # yün surkot / pelerin / örtü
    n = N('a_cloth')
    p = n.attr(R)
    e, col, rnd = emblem(n, n.attr('uv'), img)
    bl = n.noise(p, 5, 5, .6)
    c = n.mix(n.rng(bl, .3, .75), n.mix(1., col, (1.12, 1.12, 1.12), 'MULTIPLY'), n.mix(1., col, (.62, .62, .66), 'MULTIPLY'))
    c = n.mix(n.math('MULTIPLY', n.rng(rnd, 0, 1, 0, .28, False), 1.), c, n.mix(1., col, (.55, .52, .50), 'MULTIPLY'))
    c = n.mix(n.math('MULTIPLY', e, .92), c, (.74, .60, .26))
    z = n.sep(p)[2]
    mud = n.math('MULTIPLY', n.rng(n.math('ADD', z, n.math('MULTIPLY', n.noise(p, 11, 6), .7)), 1.25, .78), .75)
    c = n.mix(mud, c, (.085, .060, .040))
    wv = n.math('MULTIPLY', n.n_wave(p, 700, 'X') if hasattr(n, 'n_wave') else n.noise(p, 420, 2), 1.)
    n.surf(c, .88, 0., n.bump(n.math('ADD', wv, n.math('MULTIPLY', n.noise(p, 24, 4), 1.2)), .30, .006), sheen=.25, spec=.2, snow=.8)
    M['cloth'] = n.m
    n = N('a_leather')
    p = n.attr(R)
    b = n.noise(p, 14, 7, .65)
    n.surf(n.mix(n.rng(b, .3, .72), (.095, .048, .024), (.20, .115, .060)), n.rng(b, .3, .7, .48, .78), 0., n.bump(n.noise(p, 90, 5), .35, .004), snow=.7)
    M['leather'] = n.m
    n = N('a_dark')
    n.surf((.008, .008, .009), .6, 0., snow=0.)
    M['dark'] = n.m
    n = N('a_brass')
    p = n.attr(R)
    n.surf(n.mix(n.rng(n.noise(p, 22), .4, .7), (.62, .42, .15), (.28, .17, .06)), .34, .95, snow=.3)
    M['brass'] = n.m
    n = N('a_wood')
    p = n.vm('MULTIPLY', n.attr(R), (14, 1.2, 14))
    b = n.noise(p, 6, 6)
    n.surf(n.mix(b, (.13, .075, .038), (.30, .19, .105)), .72, 0., n.bump(b, .35, .004), snow=.6)
    M['wood'] = n.m
    n = N('a_skin')
    p = n.attr(R)
    n.surf(n.mix(n.rng(n.noise(p, 30), .4, .7), (.52, .31, .22), (.40, .20, .135)), .52, 0., n.bump(n.noise(p, 120, 4), .15, .002), snow=0., sss=.12)
    M['skin'] = n.m
    n = N('a_linen')
    p = n.attr(R)
    n.surf(n.mix(n.noise(p, 12, 6), (.16, .13, .095), (.36, .31, .24)), .92, 0., n.bump(n.math('ADD', n.noise(p, 300, 2), n.noise(p, 30, 4)), .35, .006), sheen=.2, snow=.7)
    M['linen'] = n.m
    n = N('a_hide')
    p = n.attr(R)
    rnd = n.n('ShaderNodeObjectInfo').outputs['Random']
    a = n.mix(n.rng(rnd, .25, .35), (.060, .030, .016), n.mix(n.rng(rnd, .6, .7), (.018, .015, .014), (.16, .085, .045)))
    n.surf(n.mix(n.rng(n.noise(p, 3, 4), .35, .7), a, n.mix(1., a, (.5, .5, .5), 'MULTIPLY')), .46, 0., n.bump(n.noise(n.vm('MULTIPLY', p, (1, .25, 1)), 160, 3), .12, .003), sheen=.3, snow=.5)
    M['hide'] = n.m
    # kalkan yüzü: boyalı ahşap, çizikli
    n = N('a_shield')
    p = n.attr(R)
    e, col, rnd = emblem(n, n.attr('uv'), img)
    c = n.mix(n.math('MULTIPLY', e, .95), n.mix(1., col, (.95, .95, .95), 'MULTIPLY'), (.78, .64, .30))
    scr = n.rng(n.noise(n.vm('MULTIPLY', p, (1, .3, 2.4)), 26, 8, .75), .57, .66)
    c = n.mix(n.math('MULTIPLY', scr, .85), c, (.16, .10, .06))
    n.surf(c, n.math('MULTIPLY_ADD', scr, .3, .42), 0., n.bump(n.math('SUBTRACT', n.noise(p, 60, 4), scr), .3, .004), snow=.6)
    M['shield'] = n.m
    n = N('a_fur')
    n.surf(n.mix(n.n('ShaderNodeObjectInfo').outputs['Random'], (.018, .012, .008), (.085, .050, .025)), .8, 0., sheen=.3, snow=.5)
    M['fur'] = n.m
    n = N('a_flame')
    em = n.n('ShaderNodeEmission')
    em.inputs[0].default_value, em.inputs[1].default_value = (1, .42, .10, 1), 25
    o = n.n('ShaderNodeOutputMaterial')
    n.t.links.new(em.outputs[0], o.inputs[0])
    M['flame'] = n.m
    return [M[k] for k in ('mail', 'steel', 'cloth', 'leather', 'dark', 'brass', 'wood', 'skin', 'linen', 'hide', 'shield', 'fur', 'flame')]


def to_mesh(name, V, F, mi, mats, rest=None, uv=None, smooth=True, sharp=35):
    me = bpy.data.meshes.new(name)
    F = np.asarray(F)
    tri = F[:, 0] == F[:, 3]
    lt = np.where(tri, 3, 4)
    li = F.ravel()[np.stack([np.ones(len(F), bool)] * 3 + [~tri], -1).ravel()]
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', np.asarray(V, np.float32).ravel())
    me.loops.add(len(li))
    me.loops.foreach_set('vertex_index', li.astype(np.int32))
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', np.r_[0, np.cumsum(lt)[:-1]].astype(np.int32))
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', np.asarray(mi, np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(F), smooth))
    if rest is not None:
        me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.asarray(rest, np.float32).ravel())
    if uv is not None:
        u = np.c_[np.asarray(uv, np.float32), np.zeros(len(V), np.float32)]
        me.attributes.new('uv', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', u.ravel())
    me.update(calc_edges=True)
    if smooth and sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    me.use_fake_user = True
    return me


# ---------------------------------------------------------------- yapı malzemeleri (yapi.MATS sırası)
STONE = [((.30, .31, .33), (.42, .42, .43)), ((.34, .29, .25), (.50, .43, .36)), ((.27, .29, .27), (.40, .42, .38)), ((.44, .37, .27), (.60, .52, .39)),
         ((.25, .25, .28), (.37, .37, .41)), ((.36, .38, .38), (.54, .55, .54)), ((.33, .27, .22), (.47, .39, .32)), ((.21, .21, .22), (.33, .32, .33))]


def brick(n, uv, w, h, mortar=.018, off=.5, squash=1.):
    b = n.n('ShaderNodeTexBrick', offset=off)
    n.set(b.inputs['Vector'], uv)
    for k, v in (('Scale', 1.), ('Mortar Size', mortar), ('Mortar Smooth', .35), ('Bias', 0.), ('Brick Width', w), ('Row Height', h)):
        b.inputs[k].default_value = v
    b.inputs['Color1'].default_value = (0, 0, 0, 1)
    b.inputs['Color2'].default_value = (1, 1, 1, 1)
    b.inputs['Mortar'].default_value = (.5, .5, .5, 1)
    return b.outputs[0], b.outputs[1]


def buildings(img):
    """8 krallığın taş tonu nesne rengi alfasından seçilir"""
    n = N('y_stone')
    uv, pos = n.attr('uv'), n.pos()
    wob = n.vm('MULTIPLY_ADD', n.vm('SUBTRACT', n.noise(uv, 1.1, 3, out=1), (.5, .5, .5)), (.16, .10, 0), uv)
    rnd, mor = brick(n, wob, .92, .42, .022)
    oi = n.n('ShaderNodeObjectInfo')
    k = n.math('ROUND', n.math('MULTIPLY', oi.outputs['Alpha'], 10.))
    cr = [n.n('ShaderNodeValToRGB') for _ in range(2)]
    for j, c in enumerate(cr):
        c.color_ramp.interpolation = 'CONSTANT'
        e = c.color_ramp.elements
        for i in range(8):
            q = e[i] if i < 2 else e.new(.5)
        for i in range(8):
            e[i].position = i / 8
        for i in range(8):
            e[i].color = (*STONE[i][j], 1)
        n.set(c.inputs[0], n.math('MULTIPLY_ADD', k, .125, .05))
    a, b = cr[0].outputs[0], cr[1].outputs[0]
    big, mid, fine = n.noise(pos, .16, 5, .6), n.noise(pos, 1.3, 6, .65), n.noise(pos, 14, 6, .7)
    c = n.mix(n.math('ADD', n.math('MULTIPLY', rnd, .75), n.math('MULTIPLY_ADD', mid, .7, -.2)), a, b)
    c = n.mix(1., c, n.mix(fine, (.70, .70, .70), (1.22, 1.22, 1.22)), 'MULTIPLY')
    stk = n.noise(n.vm('MULTIPLY', pos, (1.1, 1.1, .10)), 1.4, 5, .6)          # yağmur akıntısı
    c = n.mix(n.math('MULTIPLY', n.rng(stk, .50, .72), .55), c, n.mix(1., c, (.34, .32, .30), 'MULTIPLY'))
    moss = n.math('MULTIPLY', n.rng(n.math('SUBTRACT', big, n.math('MULTIPLY', n.sep(n.attr('uv'))[1], .022)), .48, .62), .55)
    c = n.mix(moss, c, (.075, .085, .035))
    c = n.mix(n.math('MULTIPLY', mor, .72), c, n.mix(1., c, (.42, .40, .38), 'MULTIPLY'))
    h = n.math('ADD', n.math('MULTIPLY', mor, -1.), n.math('ADD', n.math('MULTIPLY', fine, .40), n.math('ADD', n.math('MULTIPLY', rnd, .35), n.math('MULTIPLY', mid, .5))))
    n.surf(c, .88, 0., n.bump(h, .85, .045), snow=1.)
    M['stone'] = n.m
    n = N('y_trim')
    pos = n.pos()
    f, md = n.noise(pos, 9, 7, .7), n.noise(pos, .9, 5)
    c = n.mix(f, (.30, .29, .27), (.50, .48, .44))
    c = n.mix(n.rng(md, .45, .72), c, (.16, .155, .14))
    n.surf(c, .85, 0., n.bump(f, .5, .03), snow=1.1)
    M['trim'] = n.m
    # arduvaz kiremit: krallık rengine çalar
    n = N('y_roof')
    uv = n.attr('uv')
    rnd, mor = brick(n, uv, .34, .30, .016)
    col = n.n('ShaderNodeObjectInfo').outputs['Color']
    base = n.mix(.62, (.060, .064, .075), n.mix(1., col, (.62, .62, .62), 'MULTIPLY'))
    c = n.mix(1., base, n.mix(rnd, (.55, .55, .55), (1.35, 1.35, 1.35)), 'MULTIPLY')
    c = n.mix(n.math('MULTIPLY', n.rng(n.noise(n.pos(), .8, 6, .65), .48, .72), .5), c, (.10, .105, .075))
    row = n.math('FRACT', n.math('DIVIDE', n.sep(uv)[1], .30))
    n.surf(c, .62, 0., n.bump(n.math('ADD', n.math('MULTIPLY', row, -1.), n.math('ADD', n.math('MULTIPLY', mor, -.8), n.math('MULTIPLY', rnd, .5))), .9, .05), snow=1.25, snow_at=(.15, .62))
    M['roof'] = n.m

    def wood(nm, c0, c1, plank):
        n = N('y_' + nm)
        uv, pos = n.attr('uv'), n.pos()
        g = n.noise(n.vm('MULTIPLY', pos, (6, 6, 6)), 1.4, 7, .65, 1.5)
        c = n.mix(g, c0, c1)
        h = g
        if plank:
            rnd, mor = brick(n, uv, 2.6, .26, .012)
            c = n.mix(1., c, n.mix(rnd, (.6, .6, .6), (1.3, 1.3, 1.3)), 'MULTIPLY')
            c = n.mix(mor, c, (.015, .010, .008))
            h = n.math('SUBTRACT', g, n.math('MULTIPLY', mor, 2.))
        c = n.mix(n.math('MULTIPLY', n.rng(n.noise(pos, .7), .45, .7), .5), c, (.17, .165, .155))
        n.surf(c, .82, 0., n.bump(h, .6, .02), snow=1.)
        M[nm] = n.m
    wood('timber', (.060, .036, .022), (.15, .095, .058), False)
    wood('plank', (.095, .060, .036), (.215, .145, .092), True)
    n = N('y_plaster')
    pos = n.pos()
    r_ = n.n('ShaderNodeObjectInfo').outputs['Random']
    c = n.mix(n.noise(pos, 1.1, 6, .65), (.42, .37, .29), (.66, .61, .51))
    c = n.mix(n.math('MULTIPLY', n.rng(n.noise(n.vm('MULTIPLY', pos, (1, 1, .2)), 1.2, 6), .5, .75), .6), c, (.20, .165, .12))
    n.surf(c, .92, 0., n.bump(n.noise(pos, 11, 6, .7), .35, .03), snow=.7)
    M['plaster'] = n.m
    n = N('y_iron')
    n.surf(n.mix(n.noise(n.pos(), 5, 6), (.045, .045, .05), (.12, .075, .05)), .6, .75, n.bump(n.noise(n.pos(), 20), .4, .01), snow=.6)
    M['iron'] = n.m
    # pencere: içeride ateş ışığı; hava karardıkça belirginleşir
    n = N('y_glass')
    pos = n.pos()
    fl = n.noise(n.vm('MULTIPLY', pos, (.35, .35, .35)), 1.0, 1, w=n.math('MULTIPLY', n.air('Saat'), .9))
    n.surf((.02, .018, .015), .25, 0., snow=0., emit=n.mix(n.noise(pos, .6), (1., .34, .07), (1., .55, .18)), estr=n.math('MULTIPLY', n.rng(fl, .25, .7, .35, 1.), n.math('MULTIPLY_ADD', n.air('Islak'), 13., 1.2)))
    M['glass'] = n.m
    n = N('y_cloth')
    pos = n.pos()
    e, col, rnd = emblem(n, n.attr('uv'), img)
    c = n.mix(n.rng(n.noise(pos, 1.6, 5), .3, .75), n.mix(1., col, (1.15, 1.15, 1.15), 'MULTIPLY'), n.mix(1., col, (.62, .62, .62), 'MULTIPLY'))
    c = n.mix(n.math('MULTIPLY', e, .95), c, (.78, .63, .27))
    bs = n.surf(c, .85, 0., n.bump(n.noise(pos, 60, 3), .25, .01), snow=.5, sheen=.3)
    M['b_cloth'] = n.m
    n = N('y_dark')
    n.surf((.004, .004, .005), .9, 0., snow=0.)
    M['b_dark'] = n.m
    n = N('y_gold')
    n.surf((.72, .50, .18), .30, 1., snow=.3)
    M['gold'] = n.m
    n = N('y_canvas')
    pos = n.pos()
    c = n.mix(n.noise(pos, .9, 6, .65), (.36, .31, .23), (.60, .55, .45))
    n.surf(c, .9, 0., n.bump(n.math('ADD', n.noise(pos, 2.2, 4), n.math('MULTIPLY', n.noise(pos, 90, 2), .2)), .5, .06), snow=.9, sheen=.2)
    M['canvas'] = n.m
    n = N('y_thatch')
    n.surf(n.mix(n.noise(n.vm('MULTIPLY', n.pos(), (8, 8, 1)), 2, 6), (.10, .075, .04), (.30, .23, .12)), .95, 0., snow=1.2)
    M['thatch'] = n.m
    n = N('y_coal')
    g = n.noise(n.pos(), 4, 5)
    n.surf((.02, .018, .017), .9, 0., snow=0., emit=(1., .22, .03), estr=n.math('MULTIPLY', n.rng(g, .48, .70), 9.))
    M['coal'] = n.m
    n = N('y_ground')
    n.surf((.16, .12, .08), .95, 0.)
    M['ground'] = n.m
    n = N('y_rope')
    n.surf(n.mix(n.noise(n.pos(), 9, 5), (.20, .15, .085), (.38, .30, .19)), .9, 0., n.bump(n.noise(n.pos(), 40), .4, .01))
    M['rope'] = n.m
    return [M[k] for k in ('stone', 'trim', 'roof', 'timber', 'plank', 'plaster', 'iron', 'glass', 'b_cloth', 'b_dark', 'gold', 'canvas', 'thatch', 'coal', 'ground', 'rope')]


def build_mesh(name, g, mats):
    return to_mesh(name, g['V'], g['F'], g['M'], mats, None, g['UV'], smooth=True, sharp=28)
