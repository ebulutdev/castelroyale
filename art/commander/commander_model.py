# Baş Komutan modeli — yüksek detaylı prosedürel ağır süvari komutanı (at + binici + mızrak + kalkan) ve iskeleti.
# Saf kütüphane: sahne kurmaz, render etmez. Kullananlar:
#   art/commander/commander_concept.py  → konsept render'ları
#   art/units/heroes.py                 → oyun sprite hattı (build_assets.py units) için eklemli birim
#
# Birimler metre: at cidago yüksekliği ~1.6 m, +Y = atın baktığı yön, +X = binicinin sağı, +Z = yukarı.
# İskelet: her parça bir eklem boşluğuna (pivot) bağlıdır; dinlenme pozunda tüm eklemler dönüşsüzdür, böylece
# animasyon fonksiyonları eklemi kendi X (öne eğilme), Y (yuvarlanma), Z (sapma) ekseninde döndürür.

import bpy, math, random
from mathutils import Vector as V, Matrix

COLL = None          # build() sırasında parçaların bağlandığı koleksiyon
MAT_PREFIX = 'cm_'   # malzeme adı öneki (oyun hattındaki diğer malzemelerle çakışmaz)
PIV = {}             # eklem adı -> (boşluk nesnesi, model uzayı konumu)
CUR = None           # şu an kurulan parçaların bağlanacağı eklem

def pivot(name, parent, pos):
    """Eklem boşluğu: dinlenme pozunda dönüşsüz; konumu üst ekleme göre."""
    e = bpy.data.objects.new(name, None)
    COLL.objects.link(e)
    e.empty_display_size = 0.05
    if parent is not None:
        pe, pp = PIV[parent]
        e.parent = pe
        e.location = V(pos) - pp
    PIV[name] = (e, V(pos))
    return e

def use(name):
    global CUR
    CUR = name

def spow(v, p):
    return math.copysign(abs(v) ** p, v)

def tab(T, t):
    """Catmull-Rom ile düzgün aralıklı tablo enterpolasyonu (t 0..1)."""
    t = min(max(t, 0.0), 1.0)
    n = len(T) - 1
    x = t * n
    i = min(int(x), n - 1)
    f = x - i
    p0, p1, p2, p3 = T[max(i - 1, 0)], T[i], T[i + 1], T[min(i + 2, n)]
    return tuple(0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f ** 3)
                 for a, b, c, d in zip(p0, p1, p2, p3))

def path(ctrl, n):
    return [V(tab(ctrl, i / (n - 1))) for i in range(n)]

# ================================================================ malzeme düğümleri
MATS = {}

def sock(node, name, kind='inputs', typ=None):
    for s in getattr(node, kind):
        if s.name == name and (typ is None or s.type == typ):
            return s
    raise KeyError(name)

class NB:
    """Küçük düğüm kurucu."""
    def __init__(self, name):
        self.m = bpy.data.materials.new(MAT_PREFIX + name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.nt.nodes.clear()
        self.out = self.n('ShaderNodeOutputMaterial')
        self.bs = self.n('ShaderNodeBsdfPrincipled')
        self.L(self.bs.outputs[0], self.out.inputs['Surface'])

    def n(self, t):
        return self.nt.nodes.new(t)

    def L(self, a, b):
        self.nt.links.new(a, b)

    def set(self, k, v):
        if k in self.bs.inputs:
            s = self.bs.inputs[k]
            if hasattr(v, 'bl_idname') or hasattr(v, 'links'):
                self.L(v, s)
            elif isinstance(v, bpy.types.NodeSocket):
                self.L(v, s)
            else:
                s.default_value = v

    def vec(self, scale=(1, 1, 1), kind='Object', loc=(0, 0, 0), rot=(0, 0, 0)):
        tc = self.n('ShaderNodeTexCoord')
        mp = self.n('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = scale
        mp.inputs['Location'].default_value = loc
        mp.inputs['Rotation'].default_value = rot
        self.L(tc.outputs[kind], mp.inputs['Vector'])
        return mp.outputs['Vector']

    def noise(self, v, scale, detail=4.0, rough=0.55, dist=0.0, out='Fac'):
        nn = self.n('ShaderNodeTexNoise')
        nn.inputs['Scale'].default_value = scale
        nn.inputs['Detail'].default_value = detail
        nn.inputs['Roughness'].default_value = rough
        nn.inputs['Distortion'].default_value = dist
        self.L(v, nn.inputs['Vector'])
        return nn.outputs[out]

    def voronoi(self, v, scale, feature='F1', out='Distance', rand=1.0):
        vn = self.n('ShaderNodeTexVoronoi')
        vn.feature = feature
        vn.inputs['Scale'].default_value = scale
        vn.inputs['Randomness'].default_value = rand
        self.L(v, vn.inputs['Vector'])
        return vn.outputs[out]

    def wave(self, v, scale, kind='RINGS', dist=0.0, detail=2.0, direction='X', profile='SIN'):
        w = self.n('ShaderNodeTexWave')
        w.wave_type = kind
        if kind == 'RINGS':
            w.rings_direction = 'SPHERICAL' if direction == 'S' else direction
        else:
            w.bands_direction = direction
        w.wave_profile = profile
        w.inputs['Scale'].default_value = scale
        w.inputs['Distortion'].default_value = dist
        w.inputs['Detail'].default_value = detail
        self.L(v, w.inputs['Vector'])
        return w.outputs['Fac']

    def mr(self, val, a, b, c=0.0, d=1.0):
        m = self.n('ShaderNodeMapRange')
        m.clamp = True
        self.L(val, m.inputs['Value'])
        m.inputs['From Min'].default_value = a
        m.inputs['From Max'].default_value = b
        m.inputs['To Min'].default_value = c
        m.inputs['To Max'].default_value = d
        return m.outputs['Result']

    def math(self, op, a, b=None, clamp=False):
        m = self.n('ShaderNodeMath')
        m.operation = op
        m.use_clamp = clamp
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                m.inputs[i].default_value = x
            else:
                self.L(x, m.inputs[i])
        return m.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        m = self.n('ShaderNodeMix')
        m.data_type = 'RGBA'
        m.blend_type = blend
        f = sock(m, 'Factor', typ='VALUE')
        if isinstance(fac, (int, float)):
            f.default_value = fac
        else:
            self.L(fac, f)
        for nm, x in (('A', a), ('B', b)):
            s = sock(m, nm, typ='RGBA')
            if isinstance(x, tuple):
                s.default_value = (*x[:3], 1.0)
            else:
                self.L(x, s)
        return sock(m, 'Result', 'outputs', 'RGBA')

    def bump(self, h, strength, dist=0.01, normal=None):
        b = self.n('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        if 'Distance' in b.inputs:
            b.inputs['Distance'].default_value = dist
        self.L(h, b.inputs['Height'])
        if normal is not None:
            self.L(normal, b.inputs['Normal'])
        return b.outputs['Normal']

    def bevel(self, r=0.003):
        b = self.n('ShaderNodeBevel')
        b.samples = 8
        b.inputs['Radius'].default_value = r
        return b.outputs['Normal']

    def ao(self, col, dist=0.05):
        a = self.n('ShaderNodeAmbientOcclusion')
        a.samples = 12
        a.inputs['Distance'].default_value = dist
        if isinstance(col, tuple):
            a.inputs['Color'].default_value = (*col[:3], 1)
        else:
            self.L(col, a.inputs['Color'])
        return a.outputs['AO']

    def cavity(self, col, dist=0.05, lo=0.5):
        aof = self.ao((1, 1, 1), dist)
        return self.mix(self.mr(aof, 0.0, 1.0, 1.0, 0.0), col, tuple(x * lo for x in col) if isinstance(col, tuple) else (0, 0, 0), 'MIX') \
            if isinstance(col, tuple) else self.mix(self.mr(aof, 0.0, 1.0, 1.0 - lo, 0.0), col, (0, 0, 0))

    def done(self, key):
        MATS[key] = self.m
        return self.m

def m_steel(key, base, rough=0.14, black=False):
    b = NB(key)
    v = b.vec()
    # Fırçalanmış çelik çizgileri (anizotropik gürültü) + dövme çekiç izi + kenar parlaması
    streak = b.noise(b.vec((260, 260, 6)), 1.0, 6, 0.6)
    hammer = b.noise(v, 55, 3, 0.5)
    blot = b.noise(v, 6, 4, 0.6)
    col = b.mix(b.mr(blot, 0.3, 0.7), tuple(x * 0.90 for x in base), tuple(min(1, x * 1.06) for x in base))
    if black:
        geo = b.n('ShaderNodeNewGeometry')
        edge = b.mr(geo.outputs['Pointiness'], 0.50, 0.58)
        col = b.mix(edge, col, (0.42, 0.40, 0.38))
    aof = b.ao((1, 1, 1), 0.06)
    col = b.mix(b.mr(aof, 0.2, 1.0, 0.55, 0.0), col, (0.01, 0.01, 0.012))
    b.set('Base Color', col)
    b.set('Metallic', 1.0)
    r = b.math('ADD', b.mr(streak, 0.35, 0.75, rough - 0.04, rough + 0.10), b.mr(blot, 0.3, 0.8, 0.0, 0.06))
    b.set('Roughness', r)
    b.set('Coat Weight', 0.25 if not black else 0.12)
    b.set('Coat Roughness', 0.06)
    h = b.math('ADD', b.math('MULTIPLY', hammer, 0.6), b.math('MULTIPLY', streak, 0.4))
    b.set('Normal', b.bump(h, 0.045, 0.004, b.bevel(0.004)))
    return b.done(key)

def m_etched(key, base, dark):
    """İşlemeli (asitle oyulmuş) altın/gümüş şerit: kıvrımlı arabesk motif, oyuk yerler koyu ve mat."""
    b = NB(key)
    v = b.vec()
    w1 = b.wave(v, 55, 'RINGS', 11.0, 3.0, 'S')
    w2 = b.wave(b.vec((1, 1, 1), loc=(0.37, 0.11, 0.53)), 31, 'BANDS', 14.0, 2.0, 'Z')
    m1 = b.mr(w1, 0.40, 0.48)
    m2 = b.mr(w2, 0.44, 0.52)
    mask = b.math('MULTIPLY', m1, m2)
    mask = b.math('SUBTRACT', 1.0, mask)
    lines = b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', w1, 0.6)), 0.0, 0.06, 1.0, 0.0)
    pat = b.math('MAXIMUM', b.math('MULTIPLY', mask, 0.0), lines)
    col = b.mix(pat, base, dark)
    aof = b.ao((1, 1, 1), 0.03)
    col = b.mix(b.mr(aof, 0.3, 1.0, 0.5, 0.0), col, (0.02, 0.015, 0.005))
    b.set('Base Color', col)
    b.set('Metallic', 1.0)
    b.set('Roughness', b.mr(pat, 0.0, 1.0, 0.20, 0.55))
    b.set('Coat Weight', 0.2)
    b.set('Normal', b.bump(b.math('SUBTRACT', 1.0, pat), 0.35, 0.002, b.bevel(0.002)))
    return b.done(key)

def m_velvet(key, base, thread, motif=5.0):
    """Kadife kumaş + metal iplik şam (damask) nakışı + ince dokuma kabartması."""
    b = NB(key)
    v = b.vec()
    d = b.voronoi(v, motif, 'F1', 'Distance', 0.6)
    ring = b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', d, 0.26)), 0.0, 0.014, 1.0, 0.0)
    swirl = b.wave(v, motif * 2.4, 'RINGS', 6.0, 2.0, 'S')
    sw = b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', swirl, 0.5)), 0.0, 0.05, 1.0, 0.0)
    inner = b.mr(d, 0.20, 0.10)
    sw = b.math('MULTIPLY', sw, inner)
    dot = b.mr(d, 0.035, 0.02)
    pat = b.math('MAXIMUM', b.math('MAXIMUM', ring, sw), dot)
    weave = b.wave(b.vec((1, 1, 1)), 900, 'BANDS', 0, 0, 'X', 'SIN')
    weave2 = b.wave(b.vec((1, 1, 1)), 900, 'BANDS', 0, 0, 'Z', 'SIN')
    fold = b.noise(v, 9, 4, 0.5)
    vel = b.mix(b.mr(fold, 0.3, 0.7), tuple(x * 0.75 for x in base), tuple(min(1, x * 1.15) for x in base))
    aof = b.ao((1, 1, 1), 0.12)
    vel = b.mix(b.mr(aof, 0.2, 1.0, 0.6, 0.0), vel, (0.0, 0.0, 0.0))
    b.set('Base Color', b.mix(pat, vel, thread))
    b.set('Metallic', b.math('MULTIPLY', pat, 0.85))
    b.set('Roughness', b.mr(pat, 0, 1, 0.82, 0.32))
    b.set('Sheen Weight', 0.55)
    b.set('Sheen Roughness', 0.3)
    b.set('Sheen Tint', (*[min(1, x * 1.3 + 0.03) for x in base], 1.0))
    h = b.math('ADD', b.math('MULTIPLY', pat, 1.0), b.math('MULTIPLY', b.math('ADD', weave, weave2), 0.15))
    b.set('Normal', b.bump(h, 0.25, 0.002))
    return b.done(key)

def m_embroid(key, thread, base):
    """Yoğun metal iplik nakışlı kenar şeridi (kaparison ve pelerin bordürü)."""
    b = NB(key)
    v = b.vec()
    th = b.wave(v, 420, 'BANDS', 2.0, 1.0, 'Z')
    sc_ = b.wave(v, 26, 'RINGS', 8.0, 2.0, 'S')
    pat = b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', sc_, 0.5)), 0.0, 0.18, 1.0, 0.0)
    col = b.mix(pat, base, thread)
    b.set('Base Color', b.mix(b.math('MULTIPLY', th, 0.3), col, (0, 0, 0)))
    b.set('Metallic', b.math('MULTIPLY', pat, 0.9))
    b.set('Roughness', b.mr(pat, 0, 1, 0.7, 0.3))
    b.set('Sheen Weight', 0.6)
    b.set('Normal', b.bump(b.math('ADD', pat, b.math('MULTIPLY', th, 0.4)), 0.5, 0.002))
    return b.done(key)

def m_leather(key, base):
    b = NB(key)
    v = b.vec()
    g = b.voronoi(v, 320, 'F1', 'Distance')
    n = b.noise(v, 18, 4, 0.6)
    col = b.mix(b.mr(n, 0.3, 0.7), tuple(x * 0.7 for x in base), tuple(min(1, x * 1.2) for x in base))
    b.set('Base Color', col)
    b.set('Roughness', b.mr(n, 0.3, 0.7, 0.38, 0.62))
    b.set('Coat Weight', 0.15)
    b.set('Normal', b.bump(g, 0.18, 0.002))
    return b.done(key)

def m_coat(key, base, dapple=None):
    """At kılı: yönlü kıl dokusu, parlak sheen, kır at için elma benekleri."""
    b = NB(key)
    v = b.vec()
    hair = b.noise(b.vec((420, 420, 40)), 1.0, 3, 0.5)
    n = b.noise(v, 4, 4, 0.6)
    col = b.mix(b.mr(n, 0.3, 0.7), tuple(x * 0.8 for x in base), tuple(min(1, x * 1.15) for x in base))
    if dapple:
        d = b.voronoi(v, 9, 'F1', 'Distance', 0.9)
        col = b.mix(b.mr(d, 0.12, 0.36), col, dapple)
    aof = b.ao((1, 1, 1), 0.08)
    col = b.mix(b.mr(aof, 0.2, 1.0, 0.6, 0.0), col, (0, 0, 0))
    b.set('Base Color', col)
    b.set('Roughness', 0.42)
    b.set('Sheen Weight', 0.7)
    b.set('Sheen Roughness', 0.35)
    b.set('Coat Weight', 0.1)
    b.set('Normal', b.bump(hair, 0.12, 0.002))
    return b.done(key)

def m_hair(key, base, sheen=0.7):
    b = NB(key)
    s = b.noise(b.vec((300, 300, 6)), 1.0, 5, 0.6)
    col = b.mix(b.mr(s, 0.3, 0.7), tuple(x * 0.7 for x in base), tuple(min(1, x * 1.2) for x in base))
    b.set('Base Color', col)
    b.set('Roughness', 0.38)
    b.set('Sheen Weight', sheen)
    b.set('Coat Weight', 0.15)
    b.set('Normal', b.bump(s, 0.4, 0.003))
    return b.done(key)

def m_feather(key, base, tip=None):
    b = NB(key)
    v = b.vec()
    uvn = b.n('ShaderNodeUVMap')
    sep = b.n('ShaderNodeSeparateXYZ')
    b.L(uvn.outputs['UV'], sep.inputs[0])
    edge = b.math('ABSOLUTE', b.math('SUBTRACT', b.math('MULTIPLY', sep.outputs['X'], 2.0), 1.0))
    # Tüy telcikleri: kaleme açılı uzanan ince lifler, uçlarda dağınık saçak
    ang = b.math('ADD', b.math('MULTIPLY', sep.outputs['Y'], 140.0), b.math('MULTIPLY', edge, 22.0))
    jit = b.noise(b.vec((1, 1, 1)), 18, 3, 0.6)
    fib = b.math('SINE', b.math('ADD', ang, b.math('MULTIPLY', jit, 9.0)))
    fringe = b.math('ADD', 0.62, b.math('MULTIPLY', b.mr(fib, -1, 1), 0.38))
    alpha = b.math('LESS_THAN', edge, fringe)
    tipcut = b.math('LESS_THAN', sep.outputs['Y'], b.math('ADD', 0.97, b.math('MULTIPLY', fib, 0.03)))
    b.set('Alpha', b.math('MULTIPLY', alpha, tipcut))
    barb = fib
    n = b.noise(v, 30, 4, 0.6)
    col = b.mix(b.mr(n, 0.3, 0.7), tuple(x * 0.8 for x in base), base)
    col = b.mix(b.mr(edge, 0.0, 0.06, 1.0, 0.0), col, tuple(min(1, x * 0.6 + 0.3) for x in base))
    b.set('Base Color', col)
    b.set('Roughness', 0.55)
    b.set('Sheen Weight', 1.0)
    b.set('Sheen Roughness', 0.25)
    b.set('Normal', b.bump(b.math('ADD', barb, n), 0.35, 0.003))
    return b.done(key)

def m_fur(key, base):
    b = NB(key)
    v = b.vec()
    f1 = b.noise(v, 140, 8, 0.7, 1.5)
    f2 = b.noise(v, 22, 4, 0.6)
    col = b.mix(b.mr(f1, 0.3, 0.7), tuple(x * 0.55 for x in base), base)
    col = b.mix(b.mr(f2, 0.3, 0.7), col, tuple(x * 0.8 for x in base))
    aof = b.ao((1, 1, 1), 0.05)
    col = b.mix(b.mr(aof, 0.2, 1.0, 0.7, 0.0), col, (0, 0, 0))
    b.set('Base Color', col)
    b.set('Roughness', 0.9)
    b.set('Sheen Weight', 1.0)
    b.set('Sheen Roughness', 0.5)
    b.set('Normal', b.bump(b.math('ADD', f1, b.math('MULTIPLY', f2, 0.5)), 0.9, 0.01))
    return b.done(key)

def m_simple(key, base, rough=0.5, metal=0.0, coat=0.0, trans=0.0, ior=1.5, emit=None):
    b = NB(key)
    b.set('Base Color', (*base, 1))
    b.set('Roughness', rough)
    b.set('Metallic', metal)
    b.set('Coat Weight', coat)
    if trans:
        b.set('Transmission Weight', trans)
        b.set('IOR', ior)
    if emit:
        b.set('Emission Color', (*emit, 1))
        b.set('Emission Strength', 2.0)
    return b.done(key)

def m_lance(key, c1, c2):
    """Spiral boyalı mızrak sapı (nesne yerel Z = sap ekseni)."""
    b = NB(key)
    tc = b.n('ShaderNodeTexCoord')
    sep = b.n('ShaderNodeSeparateXYZ')
    b.L(tc.outputs['Object'], sep.inputs[0])
    ang = b.math('DIVIDE', b.math('ARCTAN2', sep.outputs['Y'], sep.outputs['X']), 2 * math.pi)
    s = b.math('ADD', b.math('MULTIPLY', sep.outputs['Z'], 3.2), ang)
    fr = b.math('FRACT', s)
    m = b.math('GREATER_THAN', fr, 0.78)
    grain = b.noise(b.vec((40, 40, 2)), 1.0, 5, 0.6)
    col = b.mix(m, c1, c2)
    col = b.mix(b.math('MULTIPLY', b.mr(grain, 0.3, 0.7), 0.15), col, (0, 0, 0))
    b.set('Base Color', col)
    b.set('Roughness', 0.42)
    b.set('Coat Weight', 0.35)
    b.set('Normal', b.bump(grain, 0.1, 0.002))
    return b.done(key)

def m_heraldry(key, c1, c2):
    """Kalkan yüzü: dörde bölünmüş arma alanı (nesne yerel X/Y), boya çatlakları (craquelure) ve yıpranma."""
    b = NB(key)
    tc = b.n('ShaderNodeTexCoord')
    sep = b.n('ShaderNodeSeparateXYZ')
    b.L(tc.outputs['Object'], sep.inputs[0])
    q = b.math('GREATER_THAN', b.math('MULTIPLY', sep.outputs['X'], sep.outputs['Y']), 0.0)
    cr = b.voronoi(b.vec(), 34, 'DISTANCE_TO_EDGE', 'Distance')
    crack = b.mr(cr, 0.0, 0.03, 1.0, 0.0)
    wear = b.noise(b.vec(), 7, 5, 0.65)
    col = b.mix(q, c1, c2)
    col = b.mix(b.math('MULTIPLY', crack, 0.5), col, (0.02, 0.015, 0.01))
    col = b.mix(b.mr(wear, 0.62, 0.72), col, (0.55, 0.55, 0.57))
    b.set('Base Color', col)
    b.set('Metallic', b.mr(wear, 0.62, 0.72))
    b.set('Roughness', b.mr(crack, 0, 1, 0.35, 0.8))
    b.set('Coat Weight', 0.3)
    b.set('Normal', b.bump(b.math('SUBTRACT', 1.0, crack), 0.2, 0.002))
    return b.done(key)

def m_pennon(key, c1, c2):
    b = NB(key)
    tc = b.n('ShaderNodeTexCoord')
    sep = b.n('ShaderNodeSeparateXYZ')
    b.L(tc.outputs['Object'], sep.inputs[0])
    m = b.math('GREATER_THAN', sep.outputs['Y'], b.math('ADD', b.math('MULTIPLY', sep.outputs['X'], 0.04), 0.21))
    weave = b.wave(b.vec(), 700, 'BANDS', 0, 0, 'X')
    b.set('Base Color', b.mix(m, c1, c2))
    b.set('Roughness', 0.7)
    b.set('Sheen Weight', 0.8)
    b.set('Normal', b.bump(weave, 0.1, 0.001))
    return b.done(key)

def m_ground(key):
    b = NB(key)
    v = b.vec()
    n1 = b.noise(v, 1.2, 6, 0.6)
    n2 = b.noise(v, 14, 6, 0.6)
    tc = b.n('ShaderNodeTexCoord')
    sep = b.n('ShaderNodeSeparateXYZ')
    b.L(tc.outputs['Object'], sep.inputs[0])
    rad = b.math('SQRT', b.math('ADD', b.math('MULTIPLY', sep.outputs['X'], sep.outputs['X']),
                                b.math('MULTIPLY', sep.outputs['Y'], sep.outputs['Y'])))
    col = b.mix(b.mr(n1, 0.35, 0.65), (0.045, 0.040, 0.030), (0.060, 0.065, 0.035))
    col = b.mix(b.mr(n2, 0.55, 0.75), col, (0.09, 0.08, 0.065))
    b.set('Base Color', col)
    b.set('Roughness', 0.92)
    b.set('Normal', b.bump(n2, 0.5, 0.02))
    # Kenara doğru şeffaflaşan zemin (arka plan gradyanına yumuşak geçiş)
    tr = b.n('ShaderNodeBsdfTransparent')
    mx = b.n('ShaderNodeMixShader')
    b.L(b.mr(rad, 2.5, 7.0, 1.0, 0.0), mx.inputs[0])
    b.L(tr.outputs[0], mx.inputs[1])
    b.L(b.bs.outputs[0], mx.inputs[2])
    b.L(mx.outputs[0], b.out.inputs['Surface'])
    return b.done(key)

# ================================================================ geometri
def mk(name, verts, faces, mat, sub=1, solid=0.0, smooth=True, mtx=None, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    if uvs is not None:
        uv = me.uv_layers.new(name='UVMap')
        for lp in me.loops:
            uv.data[lp.index].uv = uvs[lp.vertex_index]
    me.validate()
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    me.update()
    ob = bpy.data.objects.new(name, me)
    COLL.objects.link(ob)
    me.materials.append(MATS[mat])
    if CUR is not None:
        pe, pp = PIV[CUR]
        ob.parent = pe
        ob.matrix_basis = Matrix.Translation(-pp) @ (mtx if mtx is not None else Matrix.Identity(4))
    elif mtx is not None:
        ob.matrix_world = mtx
    if solid:
        s = ob.modifiers.new('solid', 'SOLIDIFY')
        s.thickness = solid
        s.offset = 0.0
    if sub:
        s = ob.modifiers.new('sub', 'SUBSURF')
        s.levels = sub
        s.render_levels = sub
    return ob

def surf(name, fn, nu, nv, mat, cu=False, cv=False, cap0=False, cap1=False, **kw):
    verts, uvs = [], []
    for j in range(nv + (0 if cv else 1)):
        v = j / nv
        for i in range(nu + (0 if cu else 1)):
            verts.append(fn(i / nu, v))
            uvs.append((i / nu, v))
    su = nu if cu else nu + 1
    rows = nv if cv else nv + 1
    faces = []
    for j in range(nv if cv else nv):
        j2 = (j + 1) % rows
        for i in range(nu if cu else nu):
            i2 = (i + 1) % su
            faces.append((j * su + i, j * su + i2, j2 * su + i2, j2 * su + i))
    if cap0 and cu:
        faces.append(list(range(su))[::-1])
    if cap1 and cu:
        faces.append([(rows - 1) * su + i for i in range(su)])
    kw.setdefault('uvs', uvs)
    return mk(name, verts, faces, mat, **kw)

def tube(name, pts, rad, mat, n=16, up=(0, 0, 1), closed=False, caps=True, e=2.0, **kw):
    m = len(pts)
    pts = [V(p) for p in pts]
    if not isinstance(rad, list):
        rad = [rad] * m
    verts = []
    U = V(up)
    for i, p in enumerate(pts):
        a = pts[(i - 1) % m] if closed else pts[max(i - 1, 0)]
        b = pts[(i + 1) % m] if closed else pts[min(i + 1, m - 1)]
        T = (b - a).normalized()
        N = U - T * U.dot(T)
        if N.length < 1e-5:
            N = T.orthogonal()
        N.normalize()
        B = T.cross(N)
        r = rad[i]
        rx, ry = (r, r) if isinstance(r, (int, float)) else r
        for k in range(n):
            ang = 2 * math.pi * k / n
            verts.append(p + B * rx * spow(math.cos(ang), 2 / e) + N * ry * spow(math.sin(ang), 2 / e))
    faces = []
    for i in range(m if closed else m - 1):
        j = (i + 1) % m
        for k in range(n):
            k2 = (k + 1) % n
            faces.append((i * n + k, i * n + k2, j * n + k2, j * n + k))
    if caps and not closed:
        faces.append(list(range(n))[::-1])
        faces.append([(m - 1) * n + k for k in range(n)])
    return mk(name, verts, faces, mat, **kw)

def sphere(name, c, r, mat, scale=(1, 1, 1), seg=24, rings=14, mtx=None, **kw):
    def fn(u, v):
        th = math.pi * (v - 0.5)
        ph = 2 * math.pi * u
        p = V((r * scale[0] * math.cos(th) * math.cos(ph), r * scale[1] * math.cos(th) * math.sin(ph), r * scale[2] * math.sin(th)))
        return (mtx.to_3x3() @ p if mtx is not None else p) + V(c)
    kw.setdefault('sub', 1)
    return surf(name, fn, seg, rings, mat, cu=True, **kw)

def lathe(name, prof, mtx, mat, n=32, closed=False, **kw):
    if closed:
        kw['cv'] = True
    def fn(u, v):
        r, z = tab(prof, v) if len(prof) > 2 else tuple(a + (b - a) * v for a, b in zip(*prof))
        a = 2 * math.pi * u
        return mtx @ V((r * math.cos(a), r * math.sin(a), z))
    return surf(name, fn, n, max(2, len(prof) * 3), mat, cu=True, **kw)

def frame(origin, z_axis, y_hint):
    z = V(z_axis).normalized()
    x = V(y_hint).cross(z).normalized()
    y = z.cross(x)
    M = Matrix((x, y, z)).transposed().to_4x4()
    M.translation = V(origin)
    return M

# ================================================================ at gövdesi + çarpışma (kumaş itme)
BODY = [(-1.00, 1.24, 0.04, 0.04), (-0.95, 1.24, 0.19, 0.20), (-0.85, 1.23, 0.29, 0.29), (-0.65, 1.20, 0.35, 0.33),
        (-0.35, 1.17, 0.36, 0.345), (0.00, 1.16, 0.355, 0.355), (0.30, 1.20, 0.34, 0.36), (0.55, 1.26, 0.29, 0.35),
        (0.72, 1.29, 0.20, 0.28), (0.80, 1.30, 0.04, 0.08)]
BODY_E = 2.4
_BL = [tab(BODY, i / 400) for i in range(401)]

def body_at(y):
    if y < _BL[0][0] or y > _BL[-1][0]:
        return None
    for a, b in zip(_BL, _BL[1:]):
        if a[0] <= y <= b[0]:
            f = (y - a[0]) / max(1e-6, b[0] - a[0])
            return tuple(p + (q - p) * f for p, q in zip(a[1:], b[1:]))
    return None

def push_body(p, margin):
    r = body_at(p.y)
    if not r:
        return p
    zc, w, h = r
    w += margin
    h += margin
    dx, dz = p.x / w, (p.z - zc) / h
    q = (abs(dx) ** BODY_E + abs(dz) ** BODY_E) ** (1 / BODY_E)
    if 1e-6 < q < 1:
        return V((p.x / q, p.y, zc + (p.z - zc) / q))
    return p

NECK = [(0, 0.46, 1.40), (0, 0.64, 1.68), (0, 0.78, 1.96), (0, 0.88, 2.16)]
NECK_R = [(0.23, 0.37), (0.19, 0.30), (0.145, 0.21), (0.112, 0.145)]
HEAD = [(0, 0.88, 2.20), (0, 1.03, 2.10), (0, 1.22, 1.88), (0, 1.33, 1.71)]
HEAD_R = [(0.108, 0.13), (0.122, 0.152), (0.092, 0.108), (0.074, 0.09)]

def chain_pt(ctrl, rads, t, ang, scale=1.0, up=(0, 0, 1), e=2.0):
    """Yol üzerinde (t) kesit halkasında (ang) nokta — boyun/baş kaplamaları için."""
    p = V(tab(ctrl, t))
    p2 = V(tab(ctrl, min(1, t + 0.01)))
    p1 = V(tab(ctrl, max(0, t - 0.01)))
    T = (p2 - p1).normalized()
    U = V(up)
    N = (U - T * U.dot(T)).normalized()
    B = T.cross(N)
    rx, ry = tab(rads, t)
    return p + B * rx * scale * spow(math.cos(ang), 2 / e) + N * ry * scale * spow(math.sin(ang), 2 / e)

# ================================================================ varyantlar
VARS = {
    'A': dict(title='Altin Aslan Maresali', steel=(0.80, 0.79, 0.78), srough=0.13, black=False,
              trim=(1.0, 0.74, 0.30), trim_dark=(0.20, 0.11, 0.03),
              cloth=(0.30, 0.006, 0.010), thread=(1.0, 0.72, 0.28), cape=(0.24, 0.004, 0.008), lining=(0.90, 0.72, 0.30),
              coat=(0.16, 0.07, 0.03), dapple=None, mane=(0.025, 0.016, 0.012), hoof=(0.05, 0.04, 0.035),
              crest='plume', plumes=[(0.40, 0.006, 0.01), (0.30, 0.004, 0.008), (0.92, 0.90, 0.85)], crown=True, fur=False,
              sh1=(0.34, 0.008, 0.012), sh2=(0.95, 0.68, 0.22), pen1=(0.36, 0.008, 0.012), pen2=(0.95, 0.70, 0.25),
              lance1=(0.30, 0.006, 0.01), lance2=(0.95, 0.70, 0.26), gem=(0.65, 0.01, 0.03), leather=(0.20, 0.09, 0.04)),
    'B': dict(title='Kara Kartal Lordu', steel=(0.065, 0.065, 0.072), srough=0.26, black=True,
              trim=(0.98, 0.72, 0.30), trim_dark=(0.12, 0.06, 0.01),
              cloth=(0.02, 0.06, 0.34), thread=(0.82, 0.84, 0.90), cape=(0.012, 0.03, 0.18), lining=(0.70, 0.72, 0.78),
              coat=(0.018, 0.016, 0.016), dapple=None, mane=(0.008, 0.008, 0.009), hoof=(0.03, 0.03, 0.03),
              crest='wings', plumes=[(0.025, 0.025, 0.03), (0.85, 0.62, 0.22)], crown=False, fur=False,
              sh1=(0.03, 0.08, 0.40), sh2=(0.80, 0.82, 0.86), pen1=(0.03, 0.08, 0.40), pen2=(0.82, 0.84, 0.88),
              lance1=(0.02, 0.05, 0.26), lance2=(0.80, 0.82, 0.86), gem=(0.05, 0.15, 0.75), leather=(0.05, 0.04, 0.035)),
    'C': dict(title='Kuzey Kurdu Komutani', steel=(0.84, 0.86, 0.90), srough=0.11, black=False,
              trim=(0.86, 0.88, 0.92), trim_dark=(0.05, 0.08, 0.16),
              cloth=(0.78, 0.80, 0.84), thread=(0.10, 0.22, 0.55), cape=(0.07, 0.12, 0.26), lining=(0.70, 0.72, 0.76),
              coat=(0.62, 0.62, 0.62), dapple=(0.86, 0.86, 0.85), mane=(0.85, 0.85, 0.84), hoof=(0.10, 0.09, 0.08),
              crest='horsehair', plumes=[(0.92, 0.92, 0.90)], crown=True, fur=True,
              sh1=(0.86, 0.87, 0.90), sh2=(0.08, 0.18, 0.48), pen1=(0.86, 0.87, 0.90), pen2=(0.08, 0.18, 0.48),
              lance1=(0.08, 0.18, 0.48), lance2=(0.90, 0.90, 0.92), gem=(0.10, 0.35, 0.85), leather=(0.12, 0.10, 0.09)),
}
# Oyun sprite varyantları: A tasarımı. _blue kumaşı istemcideki TeamColor gölgelendiricisi oyuncu rengine boyar
# (hue ≈ 0.605 mavi + doygunluk), çelik/altın/deri korunur. _red yalnız WebGL olmayan (canvas) yedek içindir.
VARS['A_blue'] = dict(VARS['A'], cloth=(0.02, 0.06, 0.34), cape=(0.012, 0.035, 0.22), thread=(1.0, 0.72, 0.28),
                      plumes=[(0.03, 0.09, 0.42), (0.02, 0.06, 0.30), (0.92, 0.90, 0.85)],
                      sh1=(0.03, 0.08, 0.40), pen1=(0.03, 0.08, 0.40), lance1=(0.03, 0.07, 0.34), gem=(0.05, 0.15, 0.75))
VARS['A_red'] = VARS['A']

def build_materials(P, ground=False):
    for m in list(bpy.data.materials):
        if m.name.startswith(MAT_PREFIX):
            bpy.data.materials.remove(m)
    MATS.clear()
    m_steel('steel', P['steel'], P['srough'] + 0.08, P['black'])
    m_steel('steel2', tuple(x * 0.82 for x in P['steel']), P['srough'] + 0.14, P['black'])
    m_etched('trim', P['trim'], P['trim_dark'])
    m_velvet('cloth', P['cloth'], P['thread'], 9.0)
    m_velvet('cape', P['cape'], P['thread'], 8.0)
    m_velvet('lining', P['lining'], P['thread'], 9.0)
    m_embroid('border', P['thread'], tuple(x * 0.6 for x in P['cloth']))
    m_leather('leather', P['leather'])
    m_coat('coat', P['coat'], P['dapple'])
    m_hair('mane', P['mane'], 0.8)
    m_simple('hoof', P['hoof'], 0.35, coat=0.3)
    m_simple('dark', (0.004, 0.004, 0.005), 0.6)
    m_simple('eye', (0.01, 0.006, 0.004), 0.05, coat=1.0)
    m_simple('gem', P['gem'], 0.02, trans=1.0, ior=1.77)
    m_lance('lance', P['lance1'], P['lance2'])
    m_heraldry('heraldry', P['sh1'], P['sh2'])
    m_pennon('pennon', P['pen1'], P['pen2'])
    for i, col in enumerate(P['plumes']):
        m_feather('plume%d' % i, col)
    m_hair('horsehair', P['plumes'][0], 0.9)
    m_fur('fur', (0.80, 0.78, 0.74))
    if ground:
        m_ground('ground')

# ================================================================ at
LEGS = {
    'f': ([(0.20, 0.50, 1.00), (0.20, 0.55, 0.76), (0.19, 0.56, 0.53), (0.19, 0.56, 0.32), (0.19, 0.585, 0.16), (0.19, 0.63, 0.08)],
          [(0.11, 0.13), (0.085, 0.10), (0.062, 0.07), (0.048, 0.055), (0.058, 0.064), (0.052, 0.058)]),
    'b': ([(0.22, -0.60, 1.05), (0.22, -0.68, 0.76), (0.21, -0.78, 0.55), (0.20, -0.74, 0.32), (0.20, -0.70, 0.16), (0.20, -0.66, 0.08)],
          [(0.14, 0.17), (0.10, 0.12), (0.068, 0.08), (0.048, 0.055), (0.058, 0.064), (0.052, 0.058)]),
}
TAIL_ROOT = (0, -0.97, 1.24)

def build_skeleton():
    """Eklem ağacı: root > hbody > (hneck > hhead) · htail · h_{fl,fr,bl,br} > hk_* · r_spine > r_head · r_sh{R,L} > r_el* > r_wrR"""
    pivot('root', None, (0, 0, 0))
    pivot('hbody', 'root', (0, -0.05, 1.15))
    pivot('hneck', 'hbody', (0, 0.48, 1.42))
    pivot('hhead', 'hneck', HEAD[0])
    pivot('htail', 'hbody', TAIL_ROOT)
    for key, (ctrl, _) in LEGS.items():
        for side, sx in (('l', -1), ('r', 1)):
            pivot('h_' + key + side, 'hbody', (sx * ctrl[0][0], ctrl[0][1], ctrl[0][2]))
            pivot('hk_' + key + side, 'h_' + key + side, (sx * ctrl[2][0], ctrl[2][1], ctrl[2][2]))
    pivot('r_spine', 'hbody', (0, -0.10, 1.70))
    pivot('r_head', 'r_spine', (0, -0.08, 2.18))
    pivot('r_cape', 'r_spine', (0, -0.24, 2.10))
    pivot('r_shR', 'r_spine', ARMS[1][0])
    pivot('r_elR', 'r_shR', ARMS[1][1])
    pivot('r_wrR', 'r_elR', LANCE_HAND)
    pivot('r_shL', 'r_spine', ARMS[-1][0])
    pivot('r_elL', 'r_shL', ARMS[-1][1])

def build_horse(P):
    use('hbody')
    def bfn(u, v):
        y, zc, w, h = tab(BODY, v)
        a = 2 * math.pi * u
        return V((w * spow(math.cos(a), 2 / BODY_E), y, zc + h * spow(math.sin(a), 2 / BODY_E)))
    surf('h_body', bfn, 40, 36, 'coat', cu=True, cap0=True, cap1=True)
    use('hneck')
    tube('h_neck', path(NECK, 20), [tab(NECK_R, i / 19) for i in range(20)], 'coat', 24, caps=True)
    use('hhead')
    tube('h_head', path(HEAD, 22), [tab(HEAD_R, i / 21) for i in range(22)], 'coat', 24, caps=True)
    # Çene, burun delikleri, gözler, kulaklar
    sphere('h_jaw', chain_pt(HEAD, HEAD_R, 0.30, -math.pi / 2, 0.55), 0.11, 'coat', (0.85, 1.0, 0.9))
    for sx in (-1, 1):
        ang = 0 if sx > 0 else math.pi
        sphere('h_eye%d' % sx, chain_pt(HEAD, HEAD_R, 0.26, ang + sx * 0.35, 0.93), 0.027, 'eye', (0.7, 1.0, 0.85))
        sphere('h_nos%d' % sx, chain_pt(HEAD, HEAD_R, 0.97, ang + sx * 0.6, 0.95), 0.022, 'dark', (0.6, 1.0, 1.2))
        eb = chain_pt(HEAD, HEAD_R, 0.03, math.pi / 2 - sx * 0.7, 0.85)
        tube('h_ear%d' % sx, [eb, eb + V((sx * 0.02, -0.02, 0.09)), eb + V((sx * 0.03, 0.0, 0.17))],
             [(0.034, 0.024), (0.027, 0.019), (0.003, 0.003)], 'coat', 10, up=(0, 1, 0))
    # Bacaklar (diz/topuk ve bukağı anatomisi) + toynaklar + bukağı kılı — üst bacak kalçaya, alt bacak dize bağlı
    for key, (ctrl, rad) in LEGS.items():
        for sx in (-1, 1):
            side = 'l' if sx < 0 else 'r'
            c2 = [(sx * x, y, z) for x, y, z in ctrl]
            use('h_' + key + side)
            tube('h_legU%s%d' % (key, sx), path(c2[:3] + [c2[3]], 14)[:11], [tab(rad[:3] + [rad[3]], i / 13) for i in range(11)], 'coat', 16, up=(0, 1, 0))
            use('hk_' + key + side)
            tube('h_legL%s%d' % (key, sx), path(c2[2:], 16), [tab(rad[2:], i / 15) for i in range(16)], 'coat', 16, up=(0, 1, 0))
            hx, hy = c2[-1][0], c2[-1][1] + 0.01
            lathe('h_hoof%s%d' % (key, sx), [(0.062, 0.10), (0.072, 0.05), (0.078, 0.0)], Matrix.Translation((hx, hy, 0)), 'hoof', 24, cap0=True)
            feath = []
            for k in range(10):
                a = 2 * math.pi * k / 10
                base = V((hx + 0.05 * math.cos(a), hy - 0.03 + 0.05 * math.sin(a), 0.17))
                feath.append(base)
                tube('h_fe%s%d_%d' % (key, sx, k), [base, base + V((0.02 * math.cos(a), 0.02 * math.sin(a) - 0.02, -0.06)),
                                                     base + V((0.035 * math.cos(a), 0.03 * math.sin(a) - 0.03, -0.12))],
                     [0.022, 0.016, 0.002], 'mane', 8, up=(0, 1, 0), sub=1)
    # Kuyruk: akıcı ana kütle + tutamlar
    use('htail')
    tc = [(0, -0.97, 1.24), (0, -1.10, 1.08), (0, -1.16, 0.80), (0, -1.12, 0.50), (0, -1.08, 0.36)]
    tube('h_tail', path(tc, 20), [tab([(0.06, 0.05), (0.10, 0.07), (0.11, 0.08), (0.08, 0.05), (0.01, 0.01)], i / 19) for i in range(20)], 'mane', 16, up=(0, -1, 0))
    rng = random.Random(4)
    for k in range(22):
        o = V((rng.uniform(-0.07, 0.07), rng.uniform(-0.04, 0.04), 0))
        cc = [V(p) + o * (0.3 + i * 0.4) + V((0, rng.uniform(-0.03, 0.03) * i, 0)) for i, p in enumerate(tc)]
        cc[-1] += V((rng.uniform(-0.06, 0.06), rng.uniform(-0.05, 0.05), rng.uniform(-0.12, 0.05)))
        tube('h_ts%d' % k, path(cc, 14), [0.018 * (1 - i / 13) + 0.002 for i in range(14)], 'mane', 6, up=(0, -1, 0))

    # ---- boyun örtüsü (kumaş) + crinet (boyun lam plakaları)
    use('hneck')
    surf('h_neckcloth', lambda u, v: chain_pt(NECK, NECK_R, 0.02 + 0.93 * v, 2 * math.pi * u, 1.06), 36, 18, 'cloth', cu=True)
    for k in range(7):
        t0, t1 = 0.06 + 0.125 * k, 0.06 + 0.125 * k + 0.15
        s = 1.13 + 0.004 * k
        surf('h_crinet%d' % k, lambda u, v, t0=t0, t1=t1, s=s: chain_pt(NECK, NECK_R, t0 + (t1 - t0) * v, math.radians(25 + 130 * u), s * (1 + 0.04 * math.sin(v * math.pi)), e=2.2),
             18, 6, 'steel', solid=0.006)
        surf('h_crinetT%d' % k, lambda u, v, t1=t1, s=s: chain_pt(NECK, NECK_R, t1 - 0.012 * v, math.radians(25 + 130 * u), s * 1.012, e=2.2),
             18, 1, 'trim', solid=0.006)
    # ---- chanfron (yüz zırhı): çelik plaka, altın orta sırt, alın mahmuzu, göz kafesleri, sorguç
    use('hhead')
    surf('h_chanfron', lambda u, v: chain_pt(HEAD, HEAD_R, 0.04 + 0.86 * v, math.radians(30 + 120 * u), 1.10, e=2.2), 18, 20, 'steel', solid=0.006)
    surf('h_chanfronT', lambda u, v: chain_pt(HEAD, HEAD_R, 0.04 + 0.86 * v, math.radians(84 + 12 * u), 1.13, e=2.2), 3, 20, 'trim', solid=0.004)
    sp = chain_pt(HEAD, HEAD_R, 0.30, math.radians(90), 1.13)
    tube('h_spike', [sp, sp + V((0, 0.06, 0.05)), sp + V((0, 0.12, 0.10))], [0.026, 0.014, 0.001], 'trim', 12, up=(0, 0, 1))
    lathe('h_rondel', [(0.0, 0.0), (0.055, 0.0), (0.05, 0.012), (0.0, 0.018)], frame(sp, (0, 0.6, 0.8), (1, 0, 0)), 'trim', 24)
    for sx in (-1, 1):
        ep = chain_pt(HEAD, HEAD_R, 0.26, (0 if sx > 0 else math.pi) + sx * 0.35, 1.0)
        tube('h_eyecage%d' % sx, [ep + V((sx * 0.012, 0.05 * math.cos(a), 0.04 * math.sin(a))) for a in [2 * math.pi * i / 18 for i in range(18)]],
             0.008, 'trim', 8, up=(1, 0, 0), closed=True)
    pp = chain_pt(HEAD, HEAD_R, 0.02, math.radians(90), 1.1)
    crest_plume('h_plume', pp, V((0, -0.35, 1)).normalized(), 0.32, P, n=5, spread=0.5)
    # ---- dizgin, gem, alın bandı
    for sx in (-1, 1):
        ang = 0 if sx > 0 else math.pi
        bit = chain_pt(HEAD, HEAD_R, 0.86, ang - sx * 0.5, 1.02)
        lathe('h_bit%d' % sx, [(0.028, -0.004), (0.032, 0.0), (0.028, 0.004)], frame(bit, (1, 0, 0), (0, 0, 1)), 'trim', 18, closed=True)
        tube('h_cheekstrap%d' % sx, [bit, chain_pt(HEAD, HEAD_R, 0.5, ang, 1.04), chain_pt(HEAD, HEAD_R, 0.08, ang, 1.05)], 0.012, 'leather', 6, up=(1, 0, 0), e=4)
    for t, s in ((0.07, 1.05), (0.80, 1.06)):
        surf('h_band%.2f' % t, lambda u, v, t=t, s=s: chain_pt(HEAD, HEAD_R, t + 0.035 * v, 2 * math.pi * u, s), 30, 2, 'leather', cu=True, solid=0.004)
    hand = V(ARMS[-1][2])
    for sx in (-1, 1):
        bit = chain_pt(HEAD, HEAD_R, 0.86, (0 if sx > 0 else math.pi) - sx * 0.5, 1.02)
        mid = (bit + hand) / 2 + V((0, 0, -0.12))
        tube('h_rein%d' % sx, path([bit, (bit * 0.7 + hand * 0.3) + V((0, 0, -0.10)), mid, hand], 16), 0.010, 'leather', 6, up=(0, 0, 1), e=4)

def crest_plume(name, base, up, length, P, n=7, spread=0.8):
    """Devekuşu tüyü sorguç: her tüy kıvrılarak geriye sarkan bir şerit, renkler varyanttan sırayla."""
    up = V(up).normalized()
    back = V((0, -1, 0))
    side = up.cross(back).normalized()
    if side.length < 0.5:
        side = V((1, 0, 0))
    for k in range(n):
        f = (k / (n - 1) - 0.5) if n > 1 else 0.0
        L = length * (1.0 - 0.25 * abs(f) * 2)
        d0 = (up + side * f * spread).normalized()
        pts = []
        for i in range(14):
            t = i / 13
            p = base + d0 * (L * 0.55 * t) + back * (L * 0.9 * t * t) + V((0, 0, -L * 0.55 * t ** 3))
            pts.append(p)
        mat = 'plume%d' % (k % len(P['plumes']))
        def fn(u, v, pts=pts, L=L, f=f):
            i = v * 13
            i0 = min(int(i), 12)
            fr = i - i0
            p = pts[i0].lerp(pts[i0 + 1], fr)
            T = (pts[i0 + 1] - pts[i0]).normalized()
            w = L * 0.13 * math.sin(math.pi * min(1, v * 1.05) ** 0.6) + 0.004
            sd = T.cross(V((0, 0, 1)))
            if sd.length < 1e-3:
                sd = V((1, 0, 0))
            sd.normalize()
            s = u * 2 - 1
            curl = V((0, 0, -1)) * (w * 0.45 * s * s) + T.cross(sd) * 0.0
            wav = V((0, 0, 1)) * 0.012 * math.sin(s * 9 + v * 6) * v
            return p + sd * (w * s) + curl + wav
        surf('%s_%d' % (name, k), fn, 10, 26, mat, solid=0.003)

# ================================================================ kaparison (zırh örtüsü) + at zırhı
CAPW, CAPL, CAPCY, CAPE_ = 0.415, 1.00, -0.09, 3.2
CAPTOP, CAPSH, CAPHEM = 1.55, 1.26, 0.60

def capar_pt(u, v, off=0.0):
    a = 2 * math.pi * u
    ca, sa = math.cos(a), math.sin(a)
    ox, oy = CAPW * spow(ca, 2 / CAPE_), CAPL * spow(sa, 2 / CAPE_)
    if v < 0.36:
        t = v / 0.36
        f = 0.10 + 0.90 * math.sin(t * math.pi / 2)
        z = CAPTOP - (CAPTOP - CAPSH) * t * t
        pleat = 0.0
    else:
        t = (v - 0.36) / 0.64
        f = 1.0 + 0.08 * t
        z = CAPSH - (CAPSH - CAPHEM) * t
        pleat = 0.024 * t * math.sin(a * 26) + 0.01 * t * math.sin(a * 7 + 1)
        z -= 0.06 * t ** 8 * (1 - abs(math.sin(a * 15)))
    nrm = V((ca, sa, 0)).normalized()
    p = V((ox * f, CAPCY + oy * f, z)) + nrm * (pleat + off)
    return push_body(p, 0.035 + off)

def build_barding(P):
    use('hbody')
    surf('cap_main', lambda u, v: capar_pt(u, v), 200, 44, 'cloth', cu=True, solid=0.008)
    surf('cap_border', lambda u, v: capar_pt(u, 0.885 + 0.115 * v, 0.006), 200, 6, 'border', cu=True, solid=0.006)
    surf('cap_border2', lambda u, v: capar_pt(u, 0.40 + 0.03 * v, 0.006), 200, 2, 'trim', cu=True, solid=0.005)
    # Peytral (göğüs zırhı) ve krupiyer (sağrı zırhı) — kaparisonun üstünde
    for nm, u0, u1, v0, v1 in (('peytral', 0.155, 0.345, 0.30, 0.66), ('crupper', 0.66, 0.84, 0.10, 0.46)):
        surf('b_' + nm, lambda u, v, u0=u0, u1=u1, v0=v0, v1=v1: capar_pt(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, 0.035), 40, 16, 'steel', solid=0.008)
        for vv in (v0, v1 - 0.012):
            surf('b_%sT%.2f' % (nm, vv), lambda u, v, u0=u0, u1=u1, vv=vv: capar_pt(u0 + (u1 - u0) * u, vv + 0.014 * v, 0.045), 40, 1, 'trim', solid=0.006)
        for uu in (u0, u1 - 0.004):
            surf('b_%sS%.3f' % (nm, uu), lambda u, v, uu=uu, v0=v0, v1=v1: capar_pt(uu + 0.004 * u, v0 + (v1 - v0) * v, 0.045), 1, 16, 'trim', solid=0.006)
        # Kabartma madalyon + taş
        bc = capar_pt((u0 + u1) / 2, (v0 + v1) / 2, 0.05)
        nn = (bc - V((0, CAPCY, bc.z))).normalized()
        lathe('b_%sBoss' % nm, [(0.0, 0.0), (0.09, 0.0), (0.085, 0.02), (0.05, 0.04), (0.0, 0.045)], frame(bc, nn, (0, 0, 1)), 'trim', 32)
        sphere('b_%sGem' % nm, bc + nn * 0.045, 0.028, 'gem', (1, 1, 0.7), mtx=frame((0, 0, 0), nn, (0, 0, 1)))
        for k in range(8):
            a = 2 * math.pi * k / 8
            fr = frame(bc, nn, (0, 0, 1))
            sphere('b_%sR%d' % (nm, k), fr @ V((0.11 * math.cos(a), 0.11 * math.sin(a), 0.004)), 0.012, 'trim')

# ================================================================ eyer
def build_saddle(P):
    use('hbody')
    sphere('s_seat', (0, -0.10, 1.585), 1.0, 'leather', (0.20, 0.27, 0.05))
    def cantle(u, v):
        x = (u * 2 - 1) * 0.22
        y = -0.34 + 0.13 * (x / 0.22) ** 2 + 0.03 * v
        return V((x, y, 1.56 + 0.34 * v - 0.08 * (x / 0.22) ** 2 * v))
    surf('s_cantle', cantle, 16, 8, 'steel', solid=0.02)
    surf('s_cantleT', lambda u, v: cantle(u, 0.94 + 0.06 * v) + V((0, -0.012, 0)), 16, 1, 'trim', solid=0.02)
    def pommel(u, v):
        x = (u * 2 - 1) * 0.18
        y = 0.14 - 0.10 * (x / 0.18) ** 2 + 0.06 * v
        return V((x, y, 1.56 + 0.24 * v - 0.06 * (x / 0.18) ** 2 * v))
    surf('s_pommel', pommel, 16, 8, 'steel', solid=0.02)
    surf('s_pommelT', lambda u, v: pommel(u, 0.92 + 0.08 * v) + V((0, 0.014, 0)), 16, 1, 'trim', solid=0.02)
    for sx in (-1, 1):
        an = V((sx * 0.50, 0.14, 0.95))
        tube('s_leather%d' % sx, [V((sx * 0.20, -0.06, 1.56)), V((sx * 0.40, 0.04, 1.30)), an + V((0, 0, 0.06))], (0.022, 0.005), 'leather', 6, up=(1, 0, 0), e=4)
        tube('s_stirrup%d' % sx, [an + V((0, 0.07 * math.cos(a), 0.05 * math.sin(a) - 0.01)) for a in [2 * math.pi * i / 20 for i in range(20)]],
             0.012, 'trim', 8, up=(1, 0, 0), closed=True)

# ================================================================ binici
TORSO = [(1.74, 0.158, 0.108, 0.100), (1.83, 0.172, 0.122, 0.104), (1.93, 0.195, 0.138, 0.114), (2.02, 0.212, 0.136, 0.120),
         (2.09, 0.205, 0.118, 0.112), (2.14, 0.135, 0.090, 0.090), (2.17, 0.075, 0.068, 0.068)]

def torso_pt(a, t, off=0.0):
    z, w, df, db = tab(TORSO, t)
    ca, sa = math.cos(a), math.sin(a)
    e = 2.6
    x = (w + off) * spow(ca, 2 / e)
    d = (df if sa > 0 else db) + off
    y = d * spow(sa, 2 / e)
    if sa > 0:
        y += 0.02 * sa ** 12 * max(0, 1 - abs(t - 0.45) * 1.8)
    return V((x, -0.10 + (z - 1.74) * 0.06 + y, z))

ARMS = {1: ((0.24, -0.10, 2.04), (0.36, -0.08, 1.80), (0.37, 0.16, 1.83)),
        -1: ((-0.24, -0.10, 2.04), (-0.37, -0.03, 1.81), (-0.30, 0.19, 1.75))}
LANCE_HAND = (0.37, 0.235, 1.83)
HC = V((0, -0.065, 2.36))
HR = V((0.118, 0.140, 0.150))

def helm_pt(ph, th, s=1.0, beak=0.0, beak_c=0.0, beak_w=30.0):
    ph, th = math.radians(ph), math.radians(th)
    b = beak * max(0.0, 1 - abs(math.degrees(ph)) / 55.0) ** 1.7 * max(0.0, 1 - ((math.degrees(th) - beak_c) / beak_w) ** 2)
    return HC + V((HR.x * (s + b) * math.cos(th) * math.sin(ph), HR.y * (s + b) * math.cos(th) * math.cos(ph), HR.z * (s + b * 0.3) * math.sin(th)))

def build_helm(P):
    use('r_head')
    surf('hm_skull', lambda u, v: helm_pt(360 * u, -38 + 128 * v, 1.0), 40, 24, 'steel', cu=True)
    surf('hm_neck', lambda u, v: helm_pt(95 + 170 * u, -38 - 22 * v, 1.0 + 0.16 * v), 20, 4, 'steel', solid=0.004)
    surf('hm_inner', lambda u, v: helm_pt(-70 + 140 * u, -9 + 22 * v, 1.02), 20, 4, 'dark')
    # Kuş gagası vizör + bevor (çene siperi): arada gerçek göz yarığı
    surf('hm_visor', lambda u, v: helm_pt(-98 + 196 * u, 6 + 26 * v, 1.075, 0.24, 4, 30), 48, 14, 'steel', solid=0.006)
    surf('hm_visorT', lambda u, v: helm_pt(-98 + 196 * u, 6 + 2.0 * v, 1.09, 0.24, 4, 30), 48, 1, 'trim', solid=0.006)
    surf('hm_bevor', lambda u, v: helm_pt(-104 + 208 * u, -58 + 55 * v, 1.065, 0.14, -12, 46), 36, 14, 'steel', solid=0.006)
    surf('hm_bevorT', lambda u, v: helm_pt(-104 + 208 * u, -5 + 2.0 * v, 1.08, 0.14, -12, 46), 36, 1, 'trim', solid=0.006)
    surf('hm_bevorT2', lambda u, v: helm_pt(-104 + 208 * u, -58 + 3.0 * v, 1.08, 0.14, -12, 46), 36, 1, 'trim', solid=0.006)
    for i in range(4):
        for j in range(5):
            p = helm_pt(18 + 9 * i, -34 + 6 * j, 1.07, 0.14, -12, 46)
            sphere('hm_breath%d%d' % (i, j), p, 0.0065, 'dark', (1, 1, 1), seg=8, rings=5, sub=0)
    # Tepe sırtı (comb)
    def comb(u, v):
        th = -15 + 200 * u
        if th <= 90:
            p, nrm = helm_pt(0, th, 1.0), V((0, math.cos(math.radians(th)), math.sin(math.radians(th))))
        else:
            p, nrm = helm_pt(180, 180 - th, 1.0), V((0, -math.cos(math.radians(180 - th)), math.sin(math.radians(180 - th))))
        return p + nrm * (0.028 * v * math.sin(math.pi * min(1, u * 1.1)) ** 0.5)
    surf('hm_comb', comb, 40, 3, 'steel2', solid=0.008)
    # Vizör menteşe rozetleri
    for sx in (-1, 1):
        p = helm_pt(sx * 90, 6, 1.10)
        lathe('hm_ros%d' % sx, [(0.0, 0.0), (0.03, 0.0), (0.026, 0.008), (0.012, 0.014), (0.0, 0.015)], frame(p, (sx, 0, 0), (0, 0, 1)), 'trim', 20)
    # Taç
    if P['crown']:
        surf('hm_crown', lambda u, v: helm_pt(360 * u, 34 + 9 * v, 1.035 + 0.01 * v), 64, 3, 'trim', cu=True, solid=0.01)
        for k in range(8):
            ph = 360 * k / 8
            b0 = helm_pt(ph - 12, 43, 1.045)
            b1 = helm_pt(ph + 12, 43, 1.045)
            nrm = (helm_pt(ph, 43, 1.0) - HC).normalized()
            tip = helm_pt(ph, 43, 1.045) + V((0, 0, 0.075)) + nrm * 0.02
            sh = helm_pt(ph, 43, 1.045) + V((0, 0, 0.032)) + nrm * 0.012
            l1 = helm_pt(ph - 20, 43, 1.045) + V((0, 0, 0.05)) + nrm * 0.02
            l2 = helm_pt(ph + 20, 43, 1.045) + V((0, 0, 0.05)) + nrm * 0.02
            mk('hm_fleur%d' % k, [b0, sh, l1, tip, l2, b1], [(0, 2, 1), (2, 3, 1), (3, 4, 1), (4, 5, 1), (5, 0, 1)], 'trim', sub=0, solid=0.004, smooth=False)
            sphere('hm_gem%d' % k, helm_pt(ph, 38.5, 1.06), 0.013, 'gem', (1, 1, 1))
    crest = P['crest']
    top = helm_pt(180, 62, 1.0)
    tube('hm_holder', [top, top + V((0, -0.02, 0.06))], [0.016, 0.012], 'trim', 12)
    if crest == 'plume':
        crest_plume('hm_plume', top + V((0, -0.02, 0.06)), V((0, -0.2, 1)), 0.88, P, n=13, spread=1.4)
    elif crest == 'wings':
        for sx in (-1, 1):
            base = HC + V((sx * 0.10, -0.06, 0.12))
            for k in range(11):
                ang = math.radians(10 + 8.5 * k)
                L = 0.24 + 0.16 * math.sin(math.pi * k / 10) + 0.06 * (k / 10)
                d = V((sx * math.cos(ang) * 0.55, -math.cos(ang) * 0.6 - 0.15, math.sin(ang))).normalized()
                def fn(u, v, d=d, L=L, sx=sx, base=base, k=k):
                    s = u * 2 - 1
                    p = base + d * (L * v) + V((0, -0.06 * v * v, -0.04 * v ** 3))
                    sd = d.cross(V((sx, 0, 0))).normalized()
                    w = 0.035 * math.sin(math.pi * min(1, v * 1.08) ** 0.7) + 0.003
                    return p + sd * (w * s) + V((sx, 0, 0)) * (0.006 * s * s + 0.004 * k)
                surf('hm_wing%d_%d' % (sx, k), fn, 6, 16, 'plume%d' % (0 if k < 9 else 1), solid=0.003)
            tube('hm_wingroot%d' % sx, [base + V((0, 0.02, -0.02)), base + V((sx * 0.03, -0.06, 0.06))], [0.022, 0.012], 'trim', 12)
    elif crest == 'horsehair':
        rng = random.Random(9)
        sphere('hm_knob', top + V((0, -0.02, 0.07)), 0.03, 'trim')
        for k in range(46):
            a = rng.uniform(-1.0, 1.0)
            o = V((a * 0.03, rng.uniform(-0.02, 0.02), 0))
            L = rng.uniform(0.55, 0.85)
            st = top + V((0, -0.02, 0.07)) + o
            cc = [st, st + V((a * 0.05, -0.12, 0.10)), st + V((a * 0.09, -0.30, 0.04)), st + V((a * 0.12, -0.42, -0.18 * L / 0.7)),
                  st + V((a * 0.16 + rng.uniform(-0.03, 0.03), -0.48, -0.42 * L / 0.7))]
            tube('hm_hair%d' % k, path(cc, 16), [0.012 * (1 - i / 15) + 0.0015 for i in range(16)], 'horsehair', 6, up=(0, -1, 0))

def limb(name, a, b, r0, r1, mat, flare=0.0, n=20, **kw):
    a, b = V(a), V(b)
    pts = [a.lerp(b, i / 8) for i in range(9)]
    rad = [r0 + (r1 - r0) * (i / 8) + flare * math.sin(math.pi * i / 8) for i in range(9)]
    return tube(name, pts, rad, mat, n, up=(0, 0, 1) if abs((b - a).normalized().z) < 0.9 else (0, 1, 0), **kw)

def gold_ring(name, a, b, t, r):
    p = V(a).lerp(V(b), t)
    d = (V(b) - V(a)).normalized()
    lathe(name, [(r, -0.008), (r + 0.006, 0.0), (r, 0.008)], frame(p, d, (0, 0, 1) if abs(d.z) < 0.9 else (0, 1, 0)), 'trim', 28, closed=True)

def pauldron(sx):
    S = V((sx * 0.24, -0.10, 2.07))
    for k in range(4):
        th0, th1 = (88, 18) if k == 0 else (32 - 22 * (k - 1), 2 - 22 * (k - 1))
        rs = 1.0 + 0.07 * k
        def fn(u, v, k=k, th0=th0, th1=th1, rs=rs):
            ph = math.radians(-115 + 230 * u)
            th = math.radians(th0 + (th1 - th0) * v)
            x = 0.135 * rs * math.cos(th) * math.cos(ph)
            y = 0.150 * rs * math.cos(th) * math.sin(ph)
            z = 0.125 * rs * math.sin(th)
            return S + V((sx * x, y, z))
        surf('pd%d_%d' % (sx, k), fn, 26, 10, 'steel', solid=0.006)
        surf('pdT%d_%d' % (sx, k), lambda u, v, fn=fn: fn(u, 0.94 + 0.06 * v) * 1.0 + (fn(u, 1.0) - S).normalized() * 0.004, 26, 1, 'trim', solid=0.006)
    # Boyun siperi (haute-piece)
    surf('pdH%d' % sx, lambda u, v: S + V((sx * (-0.02 - 0.01 * v), -0.12 + 0.24 * u, 0.11 + 0.07 * v * math.sin(math.pi * u))), 12, 3, 'trim', solid=0.006)
    for k in range(5):
        ph = math.radians(-90 + 45 * k)
        sphere('pdR%d_%d' % (sx, k), S + V((sx * 0.14 * math.cos(math.radians(10)) * math.cos(ph), 0.155 * math.cos(math.radians(10)) * math.sin(ph), 0.125 * math.sin(math.radians(10)) + 0.01)),
               0.009, 'trim', seg=10, rings=6)

def build_rider(P):
    use('r_spine')
    surf('r_torso', lambda u, v: torso_pt(2 * math.pi * u, v), 40, 22, 'steel', cu=True, cap1=True)
    surf('r_keel', lambda u, v: torso_pt(math.radians(84 + 12 * u), 0.08 + 0.62 * v, 0.004), 3, 16, 'trim', solid=0.004)
    surf('r_neckT', lambda u, v: torso_pt(2 * math.pi * u, 0.76 + 0.05 * v, 0.006), 40, 2, 'trim', cu=True, solid=0.004)
    surf('r_waistT', lambda u, v: torso_pt(2 * math.pi * u, 0.0 + 0.04 * v, 0.006), 40, 2, 'trim', cu=True, solid=0.004)
    # Plackart (göğüs alt plakası) — sivri kemerli üst kenar
    def plack(u, v):
        a = math.radians(20 + 140 * u)
        top = 0.30 + 0.18 * math.sin(math.pi * u) ** 3
        return torso_pt(a, top * v, 0.012)
    surf('r_plackart', plack, 24, 8, 'steel2', solid=0.005)
    surf('r_plackartT', lambda u, v: torso_pt(math.radians(20 + 140 * u), (0.30 + 0.18 * math.sin(math.pi * u) ** 3) - 0.02 * v, 0.018), 24, 1, 'trim', solid=0.004)
    # Etek lamları (faulds)
    for k in range(3):
        def fauld(u, v, k=k):
            p = torso_pt(2 * math.pi * u, 0.0, 0.012 + 0.014 * k + 0.02 * v)
            p.z = 1.745 - 0.045 * k - 0.055 * v
            return p
        surf('r_fauld%d' % k, fauld, 40, 3, 'steel', cu=True, solid=0.005)
        surf('r_fauldT%d' % k, lambda u, v, fauld=fauld: fauld(u, 0.9 + 0.1 * v) + V((0, 0, 0)), 40, 1, 'trim', cu=True, solid=0.006)
    # Kemer + kılıç
    surf('r_belt', lambda u, v: (lambda p: V((p.x, p.y, 1.70 + 0.03 * v)))(torso_pt(2 * math.pi * u, 0.0, 0.07)), 40, 1, 'leather', cu=True, solid=0.006)
    hilt = V((-0.24, 0.02, 1.74))
    sd = V((-0.10, -0.70, -0.62)).normalized()
    tube('r_scabbard', [hilt + sd * 0.12, hilt + sd * 0.95], [0.03, 0.022], 'leather', 10, e=3.5)
    gold_ring('r_scabT1', hilt + sd * 0.12, hilt + sd * 0.95, 0.02, 0.032)
    gold_ring('r_scabT2', hilt + sd * 0.12, hilt + sd * 0.95, 0.97, 0.025)
    tube('r_grip', [hilt + sd * 0.10, hilt - sd * 0.12], 0.016, 'leather', 10)
    tube('r_guard', [hilt + sd * 0.11 + V((0.12, 0, 0.03)), hilt + sd * 0.11 + V((-0.12, 0, -0.03))], 0.012, 'trim', 10)
    sphere('r_pommel', hilt - sd * 0.14, 0.03, 'trim', (1, 1, 0.7))
    # Gorget (boyunluk)
    for k in range(3):
        z = 2.13 + 0.035 * k
        r = 0.105 - 0.008 * k
        lathe('r_gorget%d' % k, [(r + 0.02, 0.0), (r + 0.012, 0.03), (r, 0.045)], Matrix.Translation((0, -0.085, z)), 'steel', 36)
        lathe('r_gorgetT%d' % k, [(r + 0.022, -0.004), (r + 0.026, 0.0), (r + 0.022, 0.006)], Matrix.Translation((0, -0.085, z)), 'trim', 36, closed=True)
    for sx in (-1, 1):
        pauldron(sx)
    # Kollar: sağ mızrak tutar, sol kalkan + dizgin
    for sx, (S, E, W) in ARMS.items():
        S, E, W = V(S), V(E), V(W)
        side = 'R' if sx > 0 else 'L'
        use('r_sh' + side)
        limb('r_rere%d' % sx, S, E, 0.074, 0.064, 'steel', flare=0.006)
        use('r_el' + side)
        sphere('r_couter%d' % sx, E, 0.076, 'steel', (1, 1, 0.9))
        fan = E + V((sx * 0.06, -0.01, 0))
        lathe('r_fan%d' % sx, [(0.0, 0.0), (0.07, 0.0), (0.065, 0.01), (0.0, 0.03)], frame(fan, (sx, -0.2, 0), (0, 0, 1)), 'steel2', 28)
        lathe('r_fanT%d' % sx, [(0.068, -0.004), (0.074, 0.0), (0.068, 0.006)], frame(fan, (sx, -0.2, 0), (0, 0, 1)), 'trim', 28, closed=True)
        limb('r_vamb%d' % sx, E, W, 0.062, 0.050, 'steel', flare=0.008)
        gold_ring('r_vambT%d' % sx, E, W, 0.25, 0.056)
        d = (W - E).normalized()
        lathe('r_cuff%d' % sx, [(0.048, 0.0), (0.066, 0.07), (0.07, 0.075)], frame(W - d * 0.05, d, (0, 0, 1)), 'steel', 28)
        lathe('r_cuffT%d' % sx, [(0.068, 0.068), (0.074, 0.074), (0.068, 0.080)], frame(W - d * 0.05, d, (0, 0, 1)), 'trim', 28, closed=True)
        sphere('r_hand%d' % sx, W + d * 0.065, 0.05, 'steel', (0.85, 1.25, 0.9), mtx=frame((0, 0, 0), (0, 0, 1), d))
        for k in range(4):
            sphere('r_knuck%d_%d' % (sx, k), W + d * 0.10 + V((sx * 0.0, 0, 0.03 - 0.02 * k)) + V((sx * 0.02, 0.0, 0)), 0.02, 'steel2', (1, 1.1, 0.8), seg=12, rings=8)
    # Bacaklar: cuisse, poleyn (diz kanadı), greave, sabaton, mahmuz — eyere (at gövdesine) bağlı
    use('hbody')
    for sx in (-1, 1):
        H = V((sx * 0.11, -0.08, 1.70))
        K = V((sx * 0.43, 0.22, 1.44))
        A = V((sx * 0.50, 0.12, 1.04))
        T = V((sx * 0.52, 0.38, 0.98))
        limb('r_cuisse%d' % sx, H, K, 0.105, 0.078, 'steel', flare=0.01)
        gold_ring('r_cuisseT%d' % sx, H, K, 0.82, 0.07)
        sphere('r_poleyn%d' % sx, K + V((0, 0.02, 0)), 0.08, 'steel', (1, 1.05, 1))
        lathe('r_kwing%d' % sx, [(0.0, 0.0), (0.075, 0.0), (0.07, 0.012), (0.0, 0.03)], frame(K + V((sx * 0.055, 0.0, 0)), (sx, 0.15, 0), (0, 0, 1)), 'steel2', 28)
        lathe('r_kwingT%d' % sx, [(0.073, -0.004), (0.079, 0.0), (0.073, 0.006)], frame(K + V((sx * 0.055, 0.0, 0)), (sx, 0.15, 0), (0, 0, 1)), 'trim', 28, closed=True)
        limb('r_greave%d' % sx, K, A, 0.07, 0.052, 'steel', flare=0.014)
        gold_ring('r_greaveT%d' % sx, K, A, 0.95, 0.05)
        for k in range(5):
            a, b = A.lerp(T, k / 5) + V((0, 0, -0.03)), A.lerp(T, (k + 1) / 5) + V((0, 0, -0.03))
            limb('r_sab%d_%d' % (sx, k), a, b + (b - a) * 0.15, 0.05 - 0.008 * k, 0.046 - 0.008 * k, 'steel' if k % 2 == 0 else 'steel2')
        tube('r_toe%d' % sx, [T + V((0, 0, -0.03)), T + V((0, 0.10, -0.02))], [0.012, 0.001], 'steel', 10)
        spur = A + V((0, -0.07, -0.03))
        tube('r_spur%d' % sx, [spur, spur + V((0, -0.08, -0.01))], 0.006, 'trim', 8)
        lathe('r_rowel%d' % sx, [(0.0, -0.002), (0.025, -0.001), (0.025, 0.001), (0.0, 0.002)], frame(spur + V((0, -0.09, -0.01)), (1, 0, 0), (0, 0, 1)), 'trim', 12, sub=0)
    build_helm(P)
    use('r_cape')
    # Pelerin (sırttan at sağrısına dökülür; at gövdesine çarpışma ile oturur)
    def cape_pt(u, v, off=0.0):
        s = u * 2 - 1
        a = min(v / 0.42, 1.0)
        b = max(0.0, (v - 0.42) / 0.58)
        y = -0.24 - 0.13 * a - 0.62 * b
        z = 2.10 - 0.40 * a - 0.25 * b
        x = s * (0.23 + 0.10 * a + 0.30 * b)
        z -= (s * s) * (0.05 * a + 0.95 * b ** 1.1)
        fold = (0.015 + 0.05 * v) * math.sin(s * math.pi * 4.5 + v * 1.5) + 0.014 * math.sin(s * 15 + v * 5) * v
        y += -0.03 * math.cos(s * math.pi * 0.5) * a * (1 - b)
        p = V((x, y + fold * (1 - b), z))
        p += V((s, 0, 0)) * fold * b
        p = push_body(p, 0.06 + off)
        return p + V((0, -off, 0))
    surf('r_cape', cape_pt, 40, 40, 'cape', solid=0.012)
    surf('r_capeT', lambda u, v: cape_pt(u, 0.955 + 0.045 * v, 0.004), 40, 2, 'border', solid=0.012)
    for sx in (-1, 1):
        lathe('r_clasp%d' % sx, [(0.0, 0.0), (0.035, 0.0), (0.03, 0.012), (0.0, 0.018)], frame(V((sx * 0.17, -0.02, 2.10)), (sx * 0.3, 1, 0.2), (0, 0, 1)), 'trim', 24)
        sphere('r_claspG%d' % sx, V((sx * 0.172, -0.005, 2.105)), 0.014, 'gem')
    use('r_spine')
    if P['fur']:
        loop = [V((0.30 * math.cos(a), -0.11 + 0.23 * math.sin(a), 2.13 - 0.02 * math.sin(a))) for a in [2 * math.pi * i / 36 for i in range(36)]]
        rng = random.Random(5)
        rr = [(0.05 + 0.012 * rng.random(), 0.04 + 0.01 * rng.random()) for _ in loop]
        tube('r_fur', loop, rr, 'fur', 18, closed=True, up=(0, 0, 1))

# ================================================================ mızrak + kalkan
def build_lance(P):
    use('r_wrR')
    hand = V(LANCE_HAND)
    d = V((0.05, 0.21, 1.0)).normalized()
    M = frame(hand, d, (0, 1, 0))
    prof = [(0.03, -0.62), (0.034, -0.45), (0.026, -0.08), (0.025, 0.12), (0.036, 0.32), (0.032, 1.3), (0.025, 2.1), (0.019, 2.42)]
    lathe('l_shaft', prof, M, 'lance', 24, cap0=True)
    lathe('l_vamplate', [(0.04, 0.34), (0.08, 0.20), (0.135, 0.08), (0.145, 0.06)], M, 'steel', 40, solid=0.004)
    lathe('l_vampT', [(0.140, 0.058), (0.150, 0.062), (0.144, 0.068)], M, 'trim', 40, closed=True)
    for z in (-0.50, -0.10, 0.36, 2.38):
        lathe('l_ring%.2f' % z, [(0.035, z - 0.015), (0.039, z), (0.035, z + 0.015)], M, 'trim', 24, closed=True)
    # Yaprak uçlu çelik temren
    def head(u, v):
        a = 2 * math.pi * u
        z = 2.42 + 0.36 * v
        w = 0.022 + 0.05 * math.sin(math.pi * min(1, v * 1.25) ** 0.8) * (1 - v) ** 0.5
        t = 0.018 * (1 - v) + 0.002
        return M @ V((w * math.cos(a), t * math.sin(a), z))
    surf('l_head', head, 24, 20, 'steel', cu=True)
    # Kırlangıç kuyruklu flama
    top = M @ V((0, 0, 2.30))
    fly = (V((0, -1, 0)) - d * d.dot(V((0, -1, 0)))).normalized()
    Mp = Matrix((fly, -d, fly.cross(-d))).transposed().to_4x4()
    Mp.translation = top
    def pen(u, v):
        s = v * 2 - 1
        L = 1.05
        x = u * L * (1 - 0.32 * (1 - abs(s)) ** 1.4 * u ** 2)
        h = 0.46 * (1 - 0.40 * u)
        y = (s * 0.5 + 0.5) * h - 0.0
        z = 0.07 * math.sin(u * math.pi * 2.2 + s * 0.6) * u ** 0.8 - 0.10 * u * u
        return V((x, y + 0.25 * u * u, z))
    surf('l_pennon', pen, 40, 16, 'pennon', solid=0.004, mtx=Mp)

def build_shield(P):
    use('r_elL')
    W, Hh = 0.58, 0.74
    C = V((-0.50, 0.10, 1.88))
    n = V((-0.86, 0.50, 0.08)).normalized()
    M = frame(C, n, (0, 0, 1))
    def hw(t):
        return W / 2 * (1 if t < 0.36 else max(0.0, math.cos((t - 0.36) / 0.64 * math.pi / 2)) ** 0.72)
    def face(u, v, off=0.0):
        s = u * 2 - 1
        x = s * hw(v)
        y = Hh * (0.42 - v)
        z = 0.07 * (1 - (x / (W / 2)) ** 2) + off
        return V((x, y, z))
    surf('sh_face', face, 30, 40, 'heraldry', solid=0.022, mtx=M)
    outline = [face(i / 20, 0) for i in range(21)] + [face(1, j / 24) for j in range(1, 25)] + [face(0, 1 - j / 24) for j in range(1, 24)]
    outline = [M @ (p + V((0, 0, 0.004))) for p in outline]
    tube('sh_rim', outline, (0.018, 0.016), 'trim', 10, up=tuple(n), closed=True)
    # Merkez arma: 8 kollu güneş-yıldız kabartması + madalyon + taş
    cz = face(0.5, 0.40)
    pts = []
    for k in range(16):
        a = math.pi / 2 + 2 * math.pi * k / 16
        r = 0.17 if k % 2 == 0 else 0.07
        pts.append(V((cz.x + r * math.cos(a), cz.y + r * math.sin(a), cz.z + 0.012)))
    ctr = V((cz.x, cz.y, cz.z + 0.03))
    verts = [ctr] + pts
    faces = [(0, 1 + k, 1 + (k + 1) % 16) for k in range(16)]
    mk('sh_star', [M @ p for p in verts], faces, 'trim', sub=0, solid=0.01, smooth=False)
    lathe('sh_boss', [(0.0, 0.0), (0.075, 0.0), (0.07, 0.02), (0.04, 0.035), (0.0, 0.04)], M @ Matrix.Translation(cz + V((0, 0, 0.02))), 'trim', 32)
    sphere('sh_gem', M @ (cz + V((0, 0, 0.06))), 0.03, 'gem', (1, 1, 0.6), mtx=M)
    rv = [face(i / 8, 0.06) for i in range(1, 8)] + [face(0.08, j / 10) for j in range(2, 8)] + [face(0.92, j / 10) for j in range(2, 8)]
    for i, p in enumerate(rv):
        sphere('sh_riv%d' % i, M @ (p + V((0, 0, 0.012))), 0.011, 'trim', seg=10, rings=6)



# ================================================================ kurulum
def build(coll, variant='A', ground=False):
    """Komutanı koleksiyona kurar; (root boşluğu, eklem sözlüğü J) döndürür."""
    global COLL, CUR
    COLL = coll
    PIV.clear()
    CUR = None
    P = VARS[variant]
    build_materials(P, ground)
    build_skeleton()
    build_horse(P)
    build_barding(P)
    build_saddle(P)
    build_rider(P)
    build_lance(P)
    build_shield(P)
    CUR = None
    J = {k: e for k, (e, _) in PIV.items() if k != 'root'}
    return PIV['root'][0], J
