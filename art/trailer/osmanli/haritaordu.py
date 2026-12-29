# Harita üstü ordular: oyunun kalelerinden haritanın ortasına akan asker kolları + sancaklar + toz + parlayan bölge sınırları.
# Bütün konumlar "harita ekseni" (r = ekran sağı, n = kuzey) ile verilir; harita.py dunya()/yon() ile aynı eksen.
import bpy, heapq, json, math, os, sys
import numpy as np
BURASI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BURASI)
import ordu
import asker as A

TAU = 2 * math.pi
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
hr = lambda k, s=0: np.modf(np.abs(np.sin(np.asarray(k, float) * 12.9898 + s * 78.233) * 43758.5453))[0]
KF = 8                                       # koşu/dörtnal döngüsü kare sayısı
OLCEK = .56                                  # askerin harita ölçeği


class Arazi:
    """cont_terrain ağının düzenli ızgarasından yükseklik örnekler"""

    def __init__(s, merkez):
        me = bpy.data.objects['cont_terrain'].data
        v = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3)
        gcy, gcx = merkez                    # merkez Blender (X, Y) = oyun (gy, gx)
        u = ((v[:, 0] - gcx) - (v[:, 1] - gcy)) / math.sqrt(2)
        w = ((v[:, 0] - gcx) + (v[:, 1] - gcy)) / math.sqrt(2)
        nw = int(np.argmax(np.abs(u - u[0]) > 1e-3))
        s.Z = v[:, 2].reshape(-1, nw)
        s.u0, s.u1, s.w0, s.w1 = float(u[0]), float(u[-1]), float(w[0]), float(w[nw - 1])

    def __call__(s, r, n):
        r, n = np.asarray(r, float), np.asarray(n, float)
        a, b = s.Z.shape
        fu = np.clip((r - s.u0) / (s.u1 - s.u0) * (a - 1), 0, a - 1.001)
        fw = np.clip((-n - s.w0) / (s.w1 - s.w0) * (b - 1), 0, b - 1.001)
        i, j = fu.astype(int), fw.astype(int)
        x, y = fu - i, fw - j
        return s.Z[i, j] * (1 - x) * (1 - y) + s.Z[i + 1, j] * x * (1 - y) + s.Z[i, j + 1] * (1 - x) * y + s.Z[i + 1, j + 1] * x * y


# ---------------------------------------------------------------- malzeme
RENK = {'mail': ((.30, .31, .33), .45, .8), 'steel': ((.62, .62, .64), .24, .95), 'leather': ((.12, .07, .04), .6, 0), 'dark': ((.03, .03, .03), .7, 0), 'brass': ((.72, .48, .16), .3, .9),
        'wood': ((.20, .12, .06), .7, 0), 'skin': ((.42, .24, .15), .6, 0), 'linen': ((.55, .50, .42), .85, 0), 'hide': ((.10, .055, .03), .5, 0), 'fur': ((.05, .035, .025), .9, 0), 'flame': ((1, .5, .1), .5, 0),
        'kece': ((.80, .78, .72), .9, 0), 'salvar': ((.035, .07, .22), .85, 0), 'kusak': ((.62, .42, .10), .7, 0), 'cizme': ((.33, .035, .02), .55, 0), 'kil': ((.02, .02, .02), .6, 0), 'hasir': ((.40, .30, .16), .8, 0)}


def _mal(ad):
    m = bpy.data.materials.new(ad)
    m.use_nodes = True
    nt = m.node_tree
    return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')


def _math(nt, op, a, b=None, c=None, clamp=False):
    n = nt.nodes.new('ShaderNodeMath')
    n.operation, n.use_clamp = op, clamp
    for s_, q in zip(n.inputs, (a, b, c)):
        if q is None:
            continue
        if isinstance(q, (int, float)):
            s_.default_value = q
        else:
            nt.links.new(q, s_)
    return n.outputs[0]


def _attr(nt, ad, tip='GEOMETRY', out='Color'):
    n = nt.nodes.new('ShaderNodeAttribute')
    n.attribute_type, n.attribute_name = tip, ad
    return n.outputs[out]


def _mix(nt, f, a, b):
    n = nt.nodes.new('ShaderNodeMix')
    n.data_type = 'RGBA'
    cs = [s_ for s_ in n.inputs if s_.type == 'RGBA']
    if isinstance(f, (int, float)):
        n.inputs[0].default_value = f
    else:
        nt.links.new(f, n.inputs[0])
    for s_, q in zip(cs, (a, b)):
        if isinstance(q, tuple):
            s_.default_value = (*q, 1)
        else:
            nt.links.new(q, s_)
    return next(s_ for s_ in n.outputs if s_.type == 'RGBA')


def malzemeler():
    L = []
    for k in A.MATS:
        m, nt, b = _mal('ho_' + k)
        if k in ('dolama', 'cloth', 'shield'):
            nt.links.new(_attr(nt, 'gcol', 'INSTANCER'), b.inputs['Base Color'])
            b.inputs['Roughness'].default_value = .85
        else:
            c, r, me = RENK.get(k, ((.3, .3, .3), .7, 0))
            b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = (*c, 1), r, me
        L.append(m)
    # bayrak: osm = al zemin + beyaz hilal (yıldızsız); haç = gcol zemin + haç
    for ad in ('osm', 'hac'):
        m, nt, b = _mal('ho_bayrak_' + ad)
        uv = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(_attr(nt, 'buv', out='Vector'), uv.inputs[0])
        x, y = uv.outputs[0], uv.outputs[1]
        if ad == 'osm':
            X, Y = _math(nt, 'MULTIPLY', x, 1.5), _math(nt, 'SUBTRACT', y, .5)

            def cem(cx, r):
                d = _math(nt, 'SUBTRACT', X, cx)
                q = _math(nt, 'SQRT', _math(nt, 'ADD', _math(nt, 'MULTIPLY', d, d), _math(nt, 'MULTIPLY', Y, Y)))
                return _math(nt, 'LESS_THAN', q, r)
            e = _math(nt, 'MULTIPLY', cem(.66, .315), _math(nt, 'SUBTRACT', 1., cem(.77, .250)))
            c = _mix(nt, e, (.47, .012, .014), (.86, .84, .80))
        else:
            z = _attr(nt, 'gcol', 'INSTANCER')
            h = _math(nt, 'LESS_THAN', _math(nt, 'ABSOLUTE', _math(nt, 'SUBTRACT', y, .5)), .085)
            v = _math(nt, 'LESS_THAN', _math(nt, 'ABSOLUTE', _math(nt, 'SUBTRACT', x, .40)), .060)
            e = _math(nt, 'MAXIMUM', h, v)
            g = nt.nodes.new('ShaderNodeRGBToBW')
            nt.links.new(z, g.inputs[0])
            hc = _mix(nt, _math(nt, 'GREATER_THAN', g.outputs[0], .35), (.80, .78, .72), (.50, .012, .014))
            c = _mix(nt, e, z, hc)
        nt.links.new(c, b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = .8
        # arkadan ışık geçiren kumaş
        tr, mx = nt.nodes.new('ShaderNodeBsdfTranslucent'), nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(c, tr.inputs[0])
        mx.inputs[0].default_value = .45
        o = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        nt.links.new(b.outputs[0], mx.inputs[1])
        nt.links.new(tr.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], o.inputs[0])
        L.append(m)
    return L


# ---------------------------------------------------------------- asker kütüphanesi
TURLER = ['yeni', 'yeniok', 'azap', 'sipahi', 'sancak', 'tug', 'sovalye', 'silahli', 'mizrakli', 'atlisov', 'atlisov2', 'hsancak']
SIRA = {k: i for i, k in enumerate(TURLER)}
BAYRAK = {'sancak': (2.95, len(A.MATS)), 'hsancak': (2.55, len(A.MATS) + 1)}


def _agi(ad, V, F, MI, mats, buv=None):
    me = bpy.data.meshes.new(ad)
    F = np.asarray(F)
    tri = F[:, 0] == F[:, 3]
    lt = np.where(tri, 3, 4)
    li = F.ravel()[np.stack([np.ones(len(F), bool)] * 3 + [~tri], -1).ravel()]
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', np.nan_to_num(np.asarray(V, np.float32)).ravel())
    me.loops.add(len(li))
    me.loops.foreach_set('vertex_index', li.astype(np.int32))
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', np.r_[0, np.cumsum(lt)[:-1]].astype(np.int32))
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', np.asarray(MI, np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    if buv is not None:
        me.attributes.new('buv', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.asarray(buv, np.float32).ravel())
    me.update(calc_edges=True)
    return me


def kutuphane(mats):
    src = bpy.data.collections.new('_ho_kutuphane')
    i = 0
    for k in TURLER:
        f, poz, atl = ordu.TUR[k]
        g = f()
        klip = A.CLIPS['gallop' if atl else 'run']
        for j in range(KF):
            P = klip(j / KF, poz)
            V, F, MI = A.skin(g, P), g['F'], g['M']
            buv = np.zeros((len(V), 3), np.float32)
            if k in BAYRAK:
                L_, mi = BAYRAK[k]
                R, T = A.hand(P, 'R')
                a = R @ np.array((0, 1., 0))
                b = np.array((0, -1., .10)) - a * (np.array((0, -1., .10)) @ a)
                b /= np.linalg.norm(b)
                c = np.cross(a, b)
                nu, nv = 14, 7
                u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing='ij')
                fz = TAU * j / KF
                dal = (.05 + .26 * u) * np.sin(u * 8.2 - fz * 1. + v * 1.1) * u ** .5
                Q = T + a * (L_ - .06) - a * ((1 - v) * 1.32)[..., None] + b * (u * 2.05)[..., None] + c * dal[..., None] - np.array((0, 0, .18)) * (u ** 2)[..., None]
                ix = np.arange(nu * nv).reshape(nu, nv) + len(V)
                fq = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)
                V, F, MI = np.r_[V, Q.reshape(-1, 3)], np.r_[F, fq], np.r_[MI, np.full(len(fq), mi)]
                buv = np.r_[buv, np.stack([u, v, 0 * u], -1).reshape(-1, 3)]
            src.objects.link(bpy.data.objects.new(f'{i:03d}_{k}', _agi(f'ho_{k}_{j}', V, F, MI, mats, buv)))
            i += 1
    return src


def serpici(src):
    """Geometry Nodes: her noktaya vid numaralı asker karesini koyar (GPU'da paylaşımlı)"""
    ng = bpy.data.node_groups.new('ho_serp', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links
    gi, go, ci, io = N.new('NodeGroupInput'), N.new('NodeGroupOutput'), N.new('GeometryNodeCollectionInfo'), N.new('GeometryNodeInstanceOnPoints')
    ci.inputs['Collection'].default_value = src
    ci.inputs['Separate Children'].default_value = ci.inputs['Reset Children'].default_value = True
    io.inputs['Pick Instance'].default_value = True

    def ad(a, t):
        n = N.new('GeometryNodeInputNamedAttribute')
        n.data_type = t
        n.inputs['Name'].default_value = a
        return n.outputs['Attribute']
    e = N.new('FunctionNodeEulerToRotation')
    L.new(ad('rot', 'FLOAT_VECTOR'), e.inputs[0])
    L.new(gi.outputs[0], io.inputs['Points'])
    L.new(ci.outputs[0], io.inputs['Instance'])
    L.new(ad('vid', 'INT'), io.inputs['Instance Index'])
    L.new(e.outputs[0], io.inputs['Rotation'])
    L.new(ad('sc', 'FLOAT'), io.inputs['Scale'])
    L.new(io.outputs[0], go.inputs[0])
    return ng


# ---------------------------------------------------------------- yol ağı ve kollar
def yol(D, a, b):
    """bölge a → b en kısa yol (oyunun yol ağı üzerinden)"""
    C = {z['id']: np.array(z['rn']) for z in D['bolgeler']}
    kom = {}
    for i, j in D['yollar']:
        kom.setdefault(i, []).append(j)
        kom.setdefault(j, []).append(i)
    Q, gor = [(0., a, [a])], set()
    while Q:
        d, i, p = heapq.heappop(Q)
        if i == b:
            return p
        if i in gor:
            continue
        gor.add(i)
        for j in kom.get(i, []):
            heapq.heappush(Q, (d + float(np.linalg.norm(C[i] - C[j])), j, p + [j]))
    return None


def egri(P, adim=.25):
    """köşe noktaları → yumuşatılmış, eşit aralıklı yol"""
    P = np.asarray(P, float)
    for _ in range(4):
        P = np.r_[P[:1], np.stack([.75 * P[:-1] + .25 * P[1:], .25 * P[:-1] + .75 * P[1:]], 1).reshape(-1, 2), P[-1:]]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    q = np.arange(0, s[-1], adim)
    return np.stack([np.interp(q, s, P[:, 0]), np.interp(q, s, P[:, 1])], -1)


class Ordular:
    """kollar: [dict(yol=[N,2], taraf=-1|1, n=asker, w=genişlik, s0=öndeki askerin başlangıç yay uzunluğu, v=hız)]"""

    def __init__(s, H, W, kollar, orta, tohum=3):
        s.H, s.W, s.orta = H, W, np.array(orta, float)
        r = np.random.default_rng(tohum)
        pay = {-1: [('yeni', .36), ('yeniok', .20), ('azap', .22), ('sipahi', .15), ('sancak', .055), ('tug', .015)],
               1: [('sovalye', .26), ('silahli', .24), ('mizrakli', .22), ('atlisov', .10), ('atlisov2', .11), ('hsancak', .07)]}
        renk = {-1: [((.44, .018, .020), .62), ((.030, .10, .30), .16), ((.05, .20, .07), .14), ((.50, .30, .05), .08)],
                1: [((.74, .72, .66), .55), ((.045, .11, .38), .20), ((.035, .035, .04), .12), ((.42, .03, .03), .13)]}
        K = {k: [] for k in ('kol', 's', 'lat', 'tur', 'faz', 'hiz', 'renk', 'boy')}
        s.yol = []
        for ki, k in enumerate(kollar):
            n = k['n']
            s.yol.append((k['yol'], np.gradient(k['yol'], axis=0) / .25, k))
            dos = max(3, int(k['w'] / .62))
            sira = np.arange(n) // dos
            K['kol'].append(np.full(n, ki))
            K['s'].append(k['s0'] - sira * .72 - r.uniform(-.24, .24, n) - 1.3 * r.random(n) ** 2)
            K['lat'].append(((np.arange(n) % dos + .5) / dos - .5) * k['w'] + r.uniform(-.2, .2, n))
            ad, ol = zip(*pay[k['taraf']])
            K['tur'].append(np.array([SIRA[a] for a in ad])[r.choice(len(ad), n, p=np.array(ol) / sum(ol))])
            K['faz'].append(r.random(n))
            K['hiz'].append(k['v'] * r.uniform(.94, 1.06, n))
            rk, ol = zip(*renk[k['taraf']])
            # renkler bölük bölük
            K['renk'].append(np.array(rk)[(np.searchsorted(np.cumsum(ol), hr(sira // 9 + ki * 31))).clip(0, len(rk) - 1)] * r.uniform(.82, 1.12, (n, 1)))
            K['boy'].append(OLCEK * r.uniform(.95, 1.07, n))
        s.K = {k: np.concatenate(v) for k, v in K.items()}
        T_ = s.K['tur']
        bay = np.isin(T_, [SIRA[a] for a in ('sancak', 'hsancak', 'tug')])
        s.K['boy'][bay] *= 1.35
        hb = T_ == SIRA['hsancak']
        s.K['renk'][hb] = np.array([(.80, .78, .72), (.80, .78, .72), (.03, .03, .035), (.04, .09, .40)])[r.integers(0, 4, hb.sum())]
        n = len(T_)
        mats = malzemeler()
        me = bpy.data.meshes.new('ordular')
        me.vertices.add(n)
        for a, t in (('vid', 'INT'), ('sc', 'FLOAT'), ('rot', 'FLOAT_VECTOR'), ('gcol', 'FLOAT_COLOR')):
            me.attributes.new(a, t, 'POINT')
        me.attributes['sc'].data.foreach_set('value', s.K['boy'].astype(np.float32))
        me.attributes['gcol'].data.foreach_set('color', np.c_[s.K['renk'], np.ones(n)].astype(np.float32).ravel())
        s.ob = bpy.data.objects.new('ordular', me)
        bpy.context.scene.collection.objects.link(s.ob)
        s.ob.modifiers.new('serp', 'NODES').node_group = serpici(kutuphane(mats))
        s.n = n

    def durum(s, t):
        """t anındaki konumlar (r, n), yön ve hız çarpanı"""
        K = s.K
        P, yon, dur = np.zeros((s.n, 2)), np.zeros((s.n, 2)), np.zeros(s.n)
        for ki, (Y, T, k) in enumerate(s.yol):
            m = K['kol'] == ki
            L = (len(Y) - 1) * .25
            q = K['s'][m] + K['hiz'][m] * t
            fr = L - k.get('bosluk', .5)                                # cephe çizgisi: öndekiler durur, arkadakiler sıkışır
            as_ = q - fr
            q2 = np.where(as_ > -4, fr - 4 * np.exp(-np.clip(as_ + 4, 0, 60) / 4), q)
            hz = np.where(as_ > -4, np.exp(-np.clip(as_ + 4, 0, 60) / 4), 1.)
            i = np.clip(q2 / .25, 0, len(Y) - 1.001)
            j = i.astype(int)
            f = (i - j)[:, None]
            p, d = Y[j] * (1 - f) + Y[j + 1] * f, T[j] * (1 - f) + T[j + 1] * f
            d = d / (np.linalg.norm(d, axis=1)[:, None] + 1e-9)
            yay = 1 + k.get('yay', 2.2) * ss(16, 2.5, L - q2)           # merkeze yaklaşınca hat genişler
            la = K['lat'][m] * yay + .35 * np.sin(q2 * .5 + K['faz'][m] * 9)
            P[m] = p + np.stack([-d[:, 1], d[:, 0]], -1) * la[:, None]
            P[m] -= d * (.10 * np.abs(la) * (yay - 1) / 2.2)[:, None]
            yon[m] = d
            dur[m] = hz
            P[m, 0] = np.where(q < 0, 999., P[m, 0])                    # henüz kaleden çıkmadı
        return P, yon, dur

    def guncelle(s, t):
        P, y, hz = s.durum(t)
        K = s.K
        z = s.H(P[:, 0], P[:, 1])
        gor = (P[:, 0] < 900) & (z > -.6)
        w = s.W(P[:, 0], P[:, 1])
        yw = s.W(y[:, 0], y[:, 1], yon=True)
        faz = (K['faz'] + t * np.where(np.isin(K['tur'], [SIRA[a] for a in ('sipahi', 'atlisov', 'atlisov2')]), 2.1, 1.9)) % 1
        vid = K['tur'] * KF + (faz * KF).astype(int) % KF
        co = np.c_[w, np.where(gor, z - .01, -60.)].astype(np.float32)
        me = s.ob.data
        me.vertices.foreach_set('co', co.ravel())
        me.attributes['vid'].data.foreach_set('value', vid.astype(np.int32))
        me.attributes['rot'].data.foreach_set('vector', np.c_[np.zeros((s.n, 2)), np.arctan2(-yw[:, 0], yw[:, 1])].astype(np.float32).ravel())
        me.update()
        me.update_tag()
        s.ob.update_tag()
        s.son = P[gor], y[gor], hz[gor], z[gor]


# ---------------------------------------------------------------- toz
class Toz:
    def __init__(s, renk=((.46, .33, .20), (.72, .55, .36))):
        m = bpy.data.materials.new('ho_toz')
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        sp = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(_attr(nt, 'q', out='Vector'), sp.inputs[0])
        cb = nt.nodes.new('ShaderNodeCombineXYZ')
        nt.links.new(sp.outputs[0], cb.inputs[0])
        nt.links.new(sp.outputs[1], cb.inputs[1])
        nt.links.new(_math(nt, 'MULTIPLY', sp.outputs[2], 37.), cb.inputs[2])
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value, nz.inputs['Detail'].default_value, nz.inputs['Roughness'].default_value = 1.4, 6, .62
        nt.links.new(cb.outputs[0], nz.inputs['Vector'])
        r = _math(nt, 'SQRT', _math(nt, 'ADD', _math(nt, 'MULTIPLY', sp.outputs[0], sp.outputs[0]), _math(nt, 'MULTIPLY', sp.outputs[1], sp.outputs[1])))
        d = _math(nt, 'SUBTRACT', _math(nt, 'MULTIPLY_ADD', nz.outputs[0], 1.15, .20), r)
        al = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY', d, 1.7, clamp=True), _attr(nt, 'k', out='Fac'), clamp=True)
        df, tl, mx, tr, son, o = (nt.nodes.new('ShaderNode' + x) for x in ('BsdfDiffuse', 'BsdfTranslucent', 'MixShader', 'BsdfTransparent', 'MixShader', 'OutputMaterial'))
        c = _mix(nt, nz.outputs[0], *renk)
        nt.links.new(c, df.inputs[0])
        nt.links.new(c, tl.inputs[0])
        nt.links.new(df.outputs[0], mx.inputs[1])
        nt.links.new(tl.outputs[0], mx.inputs[2])
        nt.links.new(al, son.inputs[0])
        nt.links.new(tr.outputs[0], son.inputs[1])
        nt.links.new(mx.outputs[0], son.inputs[2])
        nt.links.new(son.outputs[0], o.inputs[0])
        s.m = m
        s.ob = bpy.data.objects.new('ho_toz', bpy.data.meshes.new('ho_toz'))
        s.ob.visible_shadow = False
        bpy.context.scene.collection.objects.link(s.ob)

    def yaz(s, P, boy, k, rnd, cam):
        """P [n,3] merkez, kameraya dönük kareler"""
        q = cam.matrix_world.to_3x3()
        X, U = np.array(q.col[0]), np.array(q.col[1])
        n = len(P)
        me = bpy.data.meshes.new('ho_toz')
        a = rnd * TAU
        ex = (X * np.cos(a)[:, None] + U * np.sin(a)[:, None]) * boy[:, None]
        ey = (U * np.cos(a)[:, None] - X * np.sin(a)[:, None]) * boy[:, None]
        v = np.stack([P - ex - ey, P + ex - ey, P + ex + ey, P - ex + ey], 1).reshape(-1, 3).astype(np.float32)
        me.vertices.add(n * 4)
        me.vertices.foreach_set('co', v.ravel())
        me.loops.add(n * 4)
        me.loops.foreach_set('vertex_index', np.arange(n * 4, dtype=np.int32))
        me.polygons.add(n)
        me.polygons.foreach_set('loop_start', np.arange(n, dtype=np.int32) * 4)
        qv = np.empty((n, 4, 3), np.float32)
        qv[..., :2] = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)])
        qv[..., 2] = rnd[:, None]
        me.attributes.new('q', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', qv.ravel())
        me.attributes.new('k', 'FLOAT', 'POINT').data.foreach_set('value', np.repeat(k, 4).astype(np.float32))
        me.materials.append(s.m)
        me.update(calc_edges=True)
        eski = s.ob.data
        s.ob.data = me
        bpy.data.meshes.remove(eski)

    def ordudan(s, o, t, cam, oran=6, guc=.55):
        """koşan askerlerin arkasında yükselen toz + cephede kalın toz perdesi"""
        P, y, hz, z = o.son
        i = np.arange(0, len(P), oran)
        r1, r2 = hr(i, 1), hr(i, 2)
        yas = (t * .8 + r1) % 1.
        p = P[i] - y[i] * (yas * 1.6 * hz[i])[:, None] + (np.stack([hr(i, 3), hr(i, 4)], -1) - .5) * 1.1
        b = .34 + 1.15 * yas
        w = np.c_[o.W(p[:, 0], p[:, 1]), z[i] + .15 + .55 * yas * b]
        k = guc * np.sin(math.pi * yas) ** .8 * (.45 + .55 * hz[i])
        d = np.linalg.norm(w - np.array(cam.location), axis=1)
        s.yaz(w, b, k * np.clip((d - 1.5) / 5, 0, 1), r2, cam)


# ---------------------------------------------------------------- oyunun bölge sınırları (parlayan şerit)
class Sinirlar:
    """her bölgenin kenarından içeri sönen renk şeridi: kızıl = Osmanlı, mavi = Haçlı. R(t) yarıçapı içinde kalanlar yanar"""

    def __init__(s, D, H, W, sahip, en=1.15, orta=(0, 0)):
        V, F, K, Rn = [], [], [], []
        n0 = 0
        for z in D['bolgeler']:
            c = np.array(z['rn'])
            p = np.array(z['prn'])
            if len(p) > 2 and np.allclose(p[0], p[-1]):
                p = p[:-1]
            q = np.r_[p, p[:1]]
            u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
            a = np.arange(0, u[-1], .45)
            q = np.stack([np.interp(a, u, q[:, 0]), np.interp(a, u, q[:, 1])], -1)
            ic = c - q
            ic /= np.linalg.norm(ic, axis=1)[:, None] + 1e-9
            for m, (o0, o1) in enumerate(((.07, .21), (.21, en))):        # keskin çizgi + içe sönen hale
                A_, B_ = q + ic * o0, q + ic * o1
                for X, kk in ((A_, 1.), (B_, 1. if m == 0 else 0.)):
                    h = np.maximum.reduce([H(X[:, 0] + dx, X[:, 1] + dy) for dx, dy in ((0, 0), (.2, 0), (-.2, 0), (0, .2), (0, -.2))])
                    V.append(np.c_[W(X[:, 0], X[:, 1]), np.maximum(h, -.80) + .07])
                    K.append(np.stack([kk * (1 - .75 * ss(.9, 2.4, h)), np.linalg.norm(X - np.array(orta), axis=1), np.full(len(X), float(m))], -1))     # sırtlarda söner
                    Rn.append(np.tile(sahip(z), (len(X), 1)))
                n = len(q)
                i = np.arange(n)
                j = (i + 1) % n
                F.append(np.stack([n0 + i, n0 + j, n0 + n + j, n0 + n + i], -1))
                n0 += 2 * n
        V, F, K, Rn = np.concatenate(V), np.concatenate(F), np.concatenate(K), np.concatenate(Rn)
        m = bpy.data.materials.new('ho_sinir')
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        sp = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(_attr(nt, 'k', out='Vector'), sp.inputs[0])
        s.R, s.G = nt.nodes.new('ShaderNodeValue'), nt.nodes.new('ShaderNodeValue')
        s.R.outputs[0].default_value, s.G.outputs[0].default_value = 0., 1.
        ac = _math(nt, 'MULTIPLY', _math(nt, 'SUBTRACT', s.R.outputs[0], sp.outputs[1]), .14, clamp=True)      # açılma
        kn = _math(nt, 'SUBTRACT', 1., _math(nt, 'MULTIPLY', _math(nt, 'ABSOLUTE', _math(nt, 'SUBTRACT', _math(nt, 'SUBTRACT', s.R.outputs[0], sp.outputs[1]), 4.)), .16), clamp=True)   # ilerleyen parlak uç
        guc = _math(nt, 'MULTIPLY', _math(nt, 'MULTIPLY', ac, s.G.outputs[0]), _math(nt, 'ADD', 1., _math(nt, 'MULTIPLY', kn, 3.5)))
        al = _math(nt, 'MULTIPLY', ac, _math(nt, 'MULTIPLY', _math(nt, 'POWER', sp.outputs[0], 1.7), _mix_f(nt, sp.outputs[2], .92, .30)), clamp=True)
        em, tr, mx, o = (nt.nodes.new('ShaderNode' + x) for x in ('Emission', 'BsdfTransparent', 'MixShader', 'OutputMaterial'))
        nt.links.new(_attr(nt, 'renk'), em.inputs[0])
        nt.links.new(_math(nt, 'MULTIPLY', guc, 1.5), em.inputs[1])
        nt.links.new(al, mx.inputs[0])
        nt.links.new(tr.outputs[0], mx.inputs[1])
        nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], o.inputs[0])
        me = _agi('ho_sinir', V, F, np.zeros(len(F), int), [m])
        me.attributes.new('k', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', K.astype(np.float32).ravel())
        me.attributes.new('renk', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[Rn, np.ones(len(Rn))].astype(np.float32).ravel())
        s.ob = bpy.data.objects.new('ho_sinir', me)
        s.ob.visible_shadow = False
        bpy.context.scene.collection.objects.link(s.ob)

    def ac(s, r, g=1.):
        s.R.outputs[0].default_value, s.G.outputs[0].default_value = float(r), float(g)


def _mix_f(nt, f, a, b):
    return _math(nt, 'ADD', a, _math(nt, 'MULTIPLY', f, b - a))
