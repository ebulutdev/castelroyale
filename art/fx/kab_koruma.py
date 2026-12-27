# Kalkan Duvarı ve etki altındaki askerler (client/js/scene/koruma.js): dikilen büyük kalkan, komutanın armalı kalkanı, saplı ok, ezik toprak, kesek, pençe izi, sırt flaması.
#   "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P art/fx/kab_koruma.py [-- kalkan arma ok ezik yigin kesek pence flama]
#   python art/fx/kabartma.py paketle koruma
# Kalkanın kareleri dönüştür (derece; 0 = güneye, kameraya bakar; artı = doğuya): AC ilk 6'sı ön yüz, son 4'ü arka yüz. Batı tarafı oyunda aynalanır.
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kabartma as K, bpy
from mathutils import Vector, noise

AC = [0, 9, 18, 27, 36, 45, 135, 150, 165, 180]
sc = K.sahne('koruma')
col = sc.collection

# ── Malzeme: arma ve simgelerle aynı dil (tunç kenar ve haç, çelik göbek, krallık rengine boyanan gri tarla) ─────────────────────────────────────────
# Isı (isi): kalan süre OLUK'tan okunur (kenarın içindeki kızgın oluk, göbek bileziği, çentikler); çevresindeki tunç koyu kalır, yalnız biraz ısınır
TUNC = K.malz('tunc', (.37, .205, .052), metal=1, isi=.26, leke=.45, olcek=9, pas=.016, pas_olcek=17, renk2=(.21, .112, .030))
OLUK = K.malz('oluk', (.30, .125, .035), metal=1, isi=1, leke=.4, olcek=14, pas=.010, pas_olcek=30, renk2=(.13, .05, .015))
TUNC_SOGUK = K.malz('tunc_s', (.66, .44, .15), metal=1, leke=.35, olcek=9, pas=.008, renk2=(.36, .21, .07))
ALTIN = K.malz('altin', (1.0, .74, .27), metal=1, isi=.06, leke=.40, olcek=6, pas=.012, pas_olcek=15, renk2=(.80, .54, .16))
CELIK = K.malz('celik', (.40, .47, .58), metal=1, leke=.40, olcek=7, pas=.010, pas_olcek=16, renk2=(.17, .20, .27))
DEMIR = K.malz('demir', (.20, .22, .26), metal=.8, leke=.4, olcek=10, pas=.012, renk2=(.10, .10, .12))
KAYIS = K.malz('kayis', (.50, .56, .66), metal=1, leke=.35, olcek=9, pas=.010, renk2=(.26, .30, .37))
BOYA_A = K.malz('boya_a', (.70, .70, .70), leke=.35, olcek=5, pas=.012, pas_olcek=22, renk2=(.46, .46, .46))
BOYA_B = K.malz('boya_b', (.33, .33, .33), leke=.40, olcek=5, pas=.012, pas_olcek=22, renk2=(.20, .20, .20))
BOYA_K = K.malz('boya_k', (.78, .78, .78), leke=.25, olcek=6, pas=.010, renk2=(.60, .60, .60))
TAHTA = K.malz('tahta', (.20, .110, .048), leke=.55, olcek=5, pas=.014, pas_olcek=18, renk2=(.075, .038, .016))
DERI = K.malz('deri', (.26, .13, .06), leke=.4, olcek=14, pas=.008, renk2=(.13, .06, .03))
KARA = K.malz('kara', (.05, .035, .02), leke=.3)
TOPRAK = K.malz('toprak', (.20, .125, .065), leke=.6, olcek=7, pas=.05, pas_olcek=9, renk2=(.075, .045, .022))
TOPRAK2 = K.malz('toprak2', (.25, .155, .08), leke=.6, olcek=9, pas=.05, pas_olcek=12, renk2=(.13, .08, .04))
KOR = K.malz('kor', (1.0, .42, .08), isi=1, leke=.5, olcek=9, renk2=(.75, .13, .02))
KOR_DIP = K.malz('kor_dip', (1.0, .30, .04), isi=1, leke=1.0, olcek=11, renk2=(.10, .022, .010))
YANIK = K.malz('yanik', (.055, .034, .020), leke=.6, olcek=12, pas=.05, pas_olcek=14, renk2=(.022, .013, .009))
KUMAS = K.malz('kumas', (.72, .72, .72), pas=.012, pas_olcek=70, leke=.18, olcek=5)
TUY = K.malz('tuy', (.93, .90, .84), leke=.2, olcek=20)
SAP = K.malz('sap', (.55, .38, .20), leke=.4, olcek=12, renk2=(.34, .21, .10))


def damar(m, s):
    """Lekeyi ve pürüzü bir eksende uzatır (ahşap damarı)"""
    nt = m.node_tree
    for g in [x for x in nt.nodes if x.type == 'TEX_NOISE']:
        q = nt.nodes.new('ShaderNodeMapping'); q.inputs['Scale'].default_value = s
        l = g.inputs['Vector'].links[0]; src = l.from_socket; nt.links.remove(l); nt.links.new(src, q.inputs['Vector']); nt.links.new(q.outputs[0], g.inputs['Vector'])


damar(TAHTA, (5, 1, .45)); damar(SAP, (4, 4, .5)); damar(BOYA_A, (2.6, 1, .6)); damar(BOYA_B, (2.6, 1, .6))


def golgeli(m, yakin, guc, kir=(.10, .065, .04), kenar=0.0):
    """Girintiler kararır ve kirlenir, sivri kenarlar aşınıp parlar: kabartma, ışık düz gelse de okunur"""
    nt = m.node_tree; n, l = nt.nodes, nt.links; b = n['Principled BSDF'].inputs['Base Color']
    src = b.links[0].from_socket if b.links else None
    def karis(kip, fac, a, renk2):
        q = n.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = kip
        F = [i for i in q.inputs if i.name == 'Factor' and i.type == 'VALUE'][0]; A, B = [i for i in q.inputs if i.type == 'RGBA'][:2]
        l.new(fac, F); l.new(a, A) if a else setattr(A, 'default_value', b.default_value); B.default_value = (*renk2, 1); return [o for o in q.outputs if o.type == 'RGBA'][0]
    def egri(sok, us, carp):
        p = n.new('ShaderNodeMath'); p.operation = 'POWER'; p.inputs[1].default_value = us; l.new(sok, p.inputs[0])
        t = n.new('ShaderNodeMath'); t.operation = 'MULTIPLY_ADD'; t.use_clamp = True; t.inputs[1].default_value = -carp; t.inputs[2].default_value = carp; l.new(p.outputs[0], t.inputs[0]); return t.outputs[0]
    a = n.new('ShaderNodeAmbientOcclusion'); a.samples = 16; a.inputs['Distance'].default_value = yakin
    src = karis('MULTIPLY', egri(a.outputs['AO'], 1.5, guc), src, kir)
    if kenar:
        a = n.new('ShaderNodeAmbientOcclusion'); a.samples = 16; a.inside = True; a.inputs['Distance'].default_value = .035
        src = karis('ADD', egri(a.outputs['AO'], 1.0, kenar), src, (.42, .30, .15) if 'tunc' in m.name or 'altin' in m.name else (.30, .32, .36))
    l.new(src, b)


for m, y, g, k in ((TUNC, .11, 1.0, .55), (ALTIN, .10, .60, .5), (CELIK, .12, .95, .5), (DEMIR, .08, .9, .3), (KAYIS, .08, .8, .4), (BOYA_A, .20, 1.05, 0), (BOYA_B, .20, 1.05, 0), (BOYA_K, .08, .7, 0), (TAHTA, .14, 1.0, 0), (OLUK, .05, .7, 0)): golgeli(m, y, g, kenar=k)


def ag(ad, V, F, M, mi=None, puruzsuz=True):
    m = bpy.data.meshes.new(ad); m.from_pydata([tuple(v) for v in V], [], F)
    for x in (M if isinstance(M, (list, tuple)) else [M]): m.materials.append(x)
    if mi: m.polygons.foreach_set('material_index', mi)
    m.polygons.foreach_set('use_smooth', [puruzsuz] * len(m.polygons)); m.update()
    o = bpy.data.objects.new(ad, m); col.objects.link(o); return o


def boru(ad, P, r, M, kapali=False, us=None):
    c = bpy.data.curves.new(ad, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 4; c.use_fill_caps = True
    s = c.splines.new('POLY'); s.points.add(len(P) - 1); s.use_cyclic_u = kapali
    for q, p in zip(s.points, P): q.co = (*p, 1); q.radius = us(p) if us else 1
    o = bpy.data.objects.new(ad, c); o.data.materials.append(M); col.objects.link(o); return o


def kure(p, r, M, s=(1, 1, 1), n=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=n * 2, ring_count=n, radius=r, location=p); o = bpy.context.object; o.scale = s; o.data.materials.append(M); bpy.ops.object.shade_smooth(); return o


# ── Kalkan ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

class Kalkan:
    """W en, ust / uc tepe ve sivri uç yüksekliği (uç toprağın altında), omuz: yanların düz indiği yükseklik, kavis: göbeklenme (m), kulak: köşelerin kalkıklığı"""
    def __init__(s, W, ust, uc, omuz, kavis, kulak, sivri=0.0):
        s.W, s.ust, s.uc, s.omuz, s.kavis, s.kulak, s.sivri, s.N = W, ust, uc, omuz, kavis, kulak, sivri, []

    def yari(s, z):
        if z >= s.omuz: return s.W / 2
        t = (s.omuz - z) / (s.omuz - s.uc); return s.W / 2 * max(0.0, 1 - t ** 1.95)

    def tepe(s, x): q = abs(2 * x / s.W); return s.ust + s.kulak * q ** 2.2 + s.sivri * max(0.0, 1 - q * 2.6)

    def y(s, x, z): return -s.kavis * (1 - min(1.0, (2 * x / s.W) ** 2)) - .03 * math.sin(max(0, min(1, (z - s.uc) / (s.ust - s.uc))) * math.pi)

    def nokta(s, u, v, kalk=0.0):
        z0 = s.uc + v * (s.ust - s.uc); x = u * s.yari(z0); z = z0 + (s.tepe(x) - s.ust) * v ** 3
        return Vector((x, s.y(x, z) - kalk, z))

    def tahta(s, ad, M, kalk, nx=70, nz=90, secim=None, fark=None):
        V = [s.nokta(i / nx * 2 - 1, j / nz, kalk + (fark(s.nokta(i / nx * 2 - 1, j / nz)) if fark else 0)) for j in range(nz + 1) for i in range(nx + 1)]
        F, mi = [], []
        for j in range(nz):
            for i in range(nx):
                a = j * (nx + 1) + i; F.append((a, a + 1, a + nx + 2, a + nx + 1))
                if secim: c = (V[a] + V[a + nx + 2]) / 2; mi.append(secim(c.x, c.z))
        o = ag(ad, V, F, M, mi or None); s.N.append(o); return o

    def kenar(s, n=26):
        """Çevre: sol üst köşeden aşağı, uçtan yukarı, üst kenardan geri"""
        P = [s.nokta(-1, 1 - i / n) for i in range(n)] + [s.nokta(1, i / n) for i in range(n)] + [s.nokta(1 - 2 * i / n, 1) for i in range(n)]
        return P

    def cizgi(s, P, en, kalk, M, ad='serit', kapali=False, arka=False):
        """Yüzeye yapışan kabarık şerit; P: (x, z) noktaları"""
        n = len(P); prof = [(-.5, 0), (-.42, .8), (-.2, 1), (.2, 1), (.42, .8), (.5, 0)]; V, F = [], []
        yon = 1 if arka else -1
        for i in range(n):
            a, b = P[(i - 1) % n if kapali else max(0, i - 1)], P[(i + 1) % n if kapali else min(n - 1, i + 1)]; dx, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dz) or 1; nx, nz = -dz / l, dx / l
            for q, h in prof:
                x, z = P[i][0] + nx * q * en, P[i][1] + nz * q * en; V.append((x, s.y(x, z) + (0.062 if arka else 0) + yon * (kalk * h + .004), z))
        k = len(prof)
        for i in range(n if kapali else n - 1):
            for j in range(k - 1): a, b = i * k + j, ((i + 1) % n) * k + j; F.append((a, b, b + 1, a + 1))
        o = ag(ad, V, F, M); s.N.append(o); return o

    def percin(s, x, z, r, M, arka=False): s.N.append(kure((x, s.y(x, z) + (.07 if arka else -.022), z), r, M, (1, .75, 1), 8))

    def ic(s, d):
        """Çevrenin d kadar içerisi (x, z)"""
        P = [(p.x, p.z) for p in s.kenar()]; n = len(P); O = []
        for i in range(n):
            a, b = P[(i - 2) % n], P[(i + 2) % n]; dx, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dz) or 1; O.append((P[i][0] - dz / l * d, P[i][1] + dx / l * d))
        return [q for q in O if min(math.hypot(q[0] - p[0], q[1] - p[1]) for p in P) > d * .93]                # köşede kendini kesen noktalar atılır

    def don(s, hz):
        """Kareler: bütün parça düşey eksende döner"""
        e = bpy.data.objects.new('mil', None); col.objects.link(e)
        for o in s.N: o.parent = e
        return lambda i: setattr(e, 'rotation_euler', (0, 0, math.radians(hz[i])))


def arka_yuz(k, arma=False):
    """Dikine kalaslar, çelik kuşaklar, geniş krallık rengi deri; tepede kalın tunç sırt ve içinde iri kor oluğu: uzakta da kenarı ve kalan süresi okunur.
    Askerde kuşakların arasında renk bandı ve kol kayışı, komutanda ortada arma"""
    pay = k.W / 6; b = k.W / 1.12
    k.tahta('arka', TAHTA, -.062, 120, 60, None, lambda p: .016 * max(0, 1 - abs(((p.x + k.W / 2) / pay + .5) % 1 - .5) * pay / .014))
    k.cizgi(k.ic(.195 * b), .20 * b, .014, BOYA_K, 'arka_serit', True, True)
    k.cizgi(k.ic(.030), .11 * b, .022, TUNC, 'arka_kenar', True, True); k.cizgi(k.ic(.078 * b), .066 * b, .034, OLUK, 'arka_oluk', True, True)
    sirt = lambda d, pay: [(x, k.tepe(x) - d) for x in [(-1 + 2 * i / 30) * (k.W / 2 - pay) for i in range(31)]]
    k.cizgi(sirt(.085 * b, .02), .195 * b, .040, TUNC, 'sirt', False, True); k.cizgi(sirt(.100 * b, .075), .125 * b, .058, OLUK, 'sirt_oluk', False, True)
    zu, za = k.ust - (k.ust - k.omuz) * .30, k.omuz + .02; zc = (zu + za) / 2
    if not arma: w = k.yari(zc) - .10; k.cizgi([(-w + 2 * w * i / 20, zc) for i in range(21)], .30, .012, BOYA_K, 'bant', False, True)
    for z in (zu,) if arma else (za, zu):
        w = k.yari(z) - .10; k.cizgi([(-w + 2 * w * i / 20, z) for i in range(21)], .115, .026, KAYIS, 'kusak', False, True)
        for i in range(5): k.percin(-w * .85 + w * 1.7 * i / 4, z, .030, TUNC_SOGUK, True)
    if arma: kule_arma(k, 0, k.uc + .60, .98, True); return
    for x in (-.17, .17):
        P = [(x, k.y(x, zc) + .06 + .13 * math.sin(i / 14 * math.pi), zc - .22 + .44 * i / 14) for i in range(15)]; k.N.append(boru('kayis', P, .032, DERI))
    k.N.append(boru('tutamak', [(-.2, .19 - k.kavis, zc), (.2, .19 - k.kavis, zc)], .036, DERI))


def kalas(W, n, der=.017, eni=.013):
    """Boyanın altından okunan kalas aralıkları (krallık rengi düz levha gibi durmasın)"""
    pay = W / n
    return lambda p: .007 * noise.noise(p * 4) - der * max(0, 1 - abs(((p.x + W / 2) / pay + .5) % 1 - .5) * pay / eni)


def centik(k, x, z, r):
    """Tuncun üstünde kor dolu baklava çentik"""
    k.cizgi([(x, z - r), (x, z - r * .3), (x, z + r * .3), (x, z + r)], r * 1.05, .040, OLUK, 'centik')


def kalkan():
    k = Kalkan(1.12, 1.60, -.10, .62, .19, .05); zc = 1.03
    k.tahta('tarla', [BOYA_A, BOYA_B], .004, 130, 90, secim=lambda x, z: 0 if (x < 0) == (z > zc) else 1, fark=kalas(k.W, 7))
    k.tahta('govde', TAHTA, -.03)
    arka_yuz(k)
    k.N.append(boru('kenar', [p + Vector((0, .010, 0)) for p in k.kenar()], .046, TUNC, True))
    k.cizgi(k.ic(.064), .056, .018, OLUK, 'oluk', True)
    ic = k.ic(.108); k.cizgi(ic, .046, .036, TUNC, 'bilezik', True)
    for i in range(0, len(ic), 5): k.percin(*ic[i], .026, TUNC_SOGUK)
    w = k.yari(zc) - .12
    k.cizgi([(0, .26 + (1.47 - .26) * i / 24) for i in range(25)], .098, .046, TUNC, 'dikine')
    k.cizgi([(-w + 2 * w * i / 24, zc) for i in range(25)], .098, .046, TUNC, 'enine')
    for x, z in ((0, 1.36), (0, .66), (0, .45)): centik(k, x, z, .046)
    for x in (-w + .10, w - .10): k.percin(x, zc, .034, CELIK)
    # Göbek: çelik kubbe, tunç bilezik ve kor halkası, sivri uç
    y0 = k.y(0, zc) - .03
    for R, r, M, d in ((.205, .032, TUNC, 0), (.172, .018, OLUK, -.026)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=48, minor_segments=12, location=(0, y0 + d, zc), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.data.materials.append(M); bpy.ops.object.shade_smooth(); k.N.append(o)
    k.N.append(kure((0, y0, zc), .158, CELIK, (1, .95, 1), 18)); k.N.append(kure((0, y0 - .150, zc), .042, CELIK, (1, 1.5, 1), 10))
    return k


def kule_arma(k, x0, z0, b, arka=False):
    """Krallığın arması: burçlu kule (askerlerin sprite'ındaki armanın aynısı), altın kabartma"""
    P = [(-.34, 0), (.34, 0), (.34, .11), (.25, .15), (.225, .60), (.35, .72), (.35, 1.0), (.215, 1.0), (.215, .86), (.075, .86), (.075, 1.0), (-.075, 1.0), (-.075, .86), (-.215, .86), (-.215, 1.0), (-.35, 1.0), (-.35, .72), (-.225, .60), (-.25, .15), (-.34, .11)]
    def levha(ad, P, kalin, pah, M, y):
        c = bpy.data.curves.new(ad, 'CURVE'); c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', kalin, pah, 3
        s = c.splines.new('POLY'); s.points.add(len(P) - 1); s.use_cyclic_u = True
        for q, (x, z) in zip(s.points, P): q.co = (x0 + x * b, z0 + z * b, 0, 1)
        o = bpy.data.objects.new(ad, c); o.rotation_euler = (math.pi / 2, 0, math.pi if arka else 0); o.location.y = 2 * y0 + .19 - y if arka else y; o.data.materials.append(M); col.objects.link(o); k.N.append(o)
    y0 = y = k.y(0, z0 + .5 * b); levha('kule', P, .035, .022, ALTIN, y - .035)
    kemer = [(-.095, .02), (.095, .02), (.095, .24)] + [(.095 * math.cos(a), .24 + .11 * math.sin(a)) for a in [i / 8 * math.pi for i in range(1, 8)]] + [(-.095, .24)]
    levha('kapi', kemer, .012, .004, KARA, y - .088); levha('pencere', [(-.045, .50), (.045, .50), (.045, .66), (0, .71), (-.045, .66)], .012, .004, KARA, y - .088)
    for z in (.36, .46): levha('derz', [(-.21, z), (.21, z), (.21, z + .018), (-.21, z + .018)], .010, .003, TUNC_SOGUK, y - .088)


def arma():
    k = Kalkan(1.56, 2.02, -.12, .84, .26, .10, .0)
    k.tahta('tarla', [BOYA_A, BOYA_B], .004, 150, 110, secim=lambda x, z: 0 if x < 0 else 1, fark=kalas(k.W, 8, .020, .016))
    k.tahta('govde', TAHTA, -.03)
    arka_yuz(k, True)
    k.N.append(boru('kenar', [p + Vector((0, .014, 0)) for p in k.kenar(34)], .066, TUNC, True))
    k.cizgi(k.ic(.088), .072, .020, OLUK, 'oluk', True); ic = k.ic(.158); k.cizgi(ic, .076, .040, CELIK, 'bilezik', True); k.cizgi(k.ic(.212), .036, .036, ALTIN, 'altin_cizgi', True)
    for i in range(0, len(ic), 4): k.percin(*ic[i], .032, TUNC_SOGUK)
    kule_arma(k, 0, .68, .98)
    return k


# ── Ok: kalkana saplanmış. Kareler: iki eğim × ilk altı dönüş ────────────────────────────────────────────────────────────────────────────────────────

def ok():
    P = [(0, 0, 0), (0, -.80, 0)]; N = [boru('sap', P, .023, SAP), boru('uc', [(0, .03, 0), (0, -.08, 0)], .032, DEMIR)]
    for a in (90, 210, 330):
        r = math.radians(a); d = Vector((math.cos(r), 0, math.sin(r))); V = [Vector((0, -.50, 0)) + d * .012, Vector((0, -.60, 0)) + d * .070, Vector((0, -.79, 0)) + d * .078, Vector((0, -.82, 0)) + d * .012]
        o = ag('tuy', V, [(0, 1, 2, 3)], TUY, puruzsuz=False); o.modifiers.new('k', 'SOLIDIFY').thickness = .012; N.append(o)
    e = bpy.data.objects.new('mil', None); col.objects.link(e)
    for o in N: o.parent = e
    def hz(i):
        v, f = divmod(i, 6); e.rotation_euler = (math.radians((-4, -14)[v]), 0, math.radians(AC[f] + (24, -28)[v]))
    e.rotation_mode = 'XYZ'
    return N, hz


# ── Toprak ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

def yirtik(ad, en, boy, yuk, tohum, M, n=90, alt=0.0):
    """Kenarı yırtık, yarıklı, kabarık toprak yaması. yuk(x, y, r): yükseklik; None: yüzey yok"""
    V, F, ix = [], [], {}
    def h(i, j):
        x, y = (i / n - .5) * en, (j / n - .5) * boy; p = Vector((x * 3 + tohum, y * 3, tohum * 1.7)); r = math.hypot(x / (en * .37), y / (boy * .37)) + .34 * noise.noise(p) + .16 * noise.noise(p * 3)
        return x, y, r, yuk(x, y, r, p)
    G = [[h(i, j) for i in range(n + 1)] for j in range(n + 1)]
    for j in range(n):
        for i in range(n):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if any(G[b][a][3] is None for a, b in q): continue
            f = []
            for a, b in q:
                if (a, b) not in ix: ix[(a, b)] = len(V); V.append((G[b][a][0], G[b][a][1], G[b][a][3]))
                f.append(ix[(a, b)])
            F.append(f)
    return ag(ad, V, F, M)


def tas(p, r, tohum, M):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=p); o = bpy.context.object; o.data.materials.append(M)
    for v in o.data.vertices: q = v.co / r; v.co *= 1 + .42 * noise.noise(q * 1.1 + Vector((tohum, 0, 0))) + .18 * noise.noise(q * 2.9 + Vector((0, tohum, 0)))
    o.scale = (1, .85 + .3 * ((tohum * 7.3) % 1), .78); o.rotation_euler = (tohum, tohum * 2, tohum * 3); return o


def ezik(t):
    """Kalkanın dövüp ezdiği toprak: ortada koyu yarık, çevrede kabaran dudak, dökülen kesek"""
    def yuk(x, y, r, p):
        if r > .92: return None
        yar = math.exp(-((y + .03 * math.sin(x * 9)) / .055) ** 2) * (1 if abs(x) < .42 else 0)
        kat = .10 * math.exp(-((r - .50) / .22) ** 2) * (.7 + .8 * noise.noise(p * 2.2))
        return max(-.12, kat - .13 * yar + .035 * noise.noise(p * 5) + .02 * (1 - r))
    random.seed(t); N = [yirtik('ezik', 1.36, .92, yuk, t * 3.1, TOPRAK)]
    for i in range(16):
        a = random.random() * math.tau; m = .55 + random.random() * .42; N.append(tas((math.cos(a) * m * .66, math.sin(a) * m * .44, .02), .03 + random.random() * .045, t + i * .7, (TOPRAK, TOPRAK2)[i % 2]))
    return N


def yigin(t):
    """Kalkanın ucunu örten küçük toprak yığını (dik bakışla, kalkanın önüne çizilir)"""
    random.seed(t + 40); N = []
    for i in range(24):
        a = random.random() * math.tau; m = random.random() ** .7; N.append(tas((math.cos(a) * m * .30, -.05 + math.sin(a) * m * .13, .03 + .07 * (1 - m)), .05 + random.random() * .05, t * 5 + i * .9, (TOPRAK, TOPRAK, TOPRAK2)[i % 3]))
    return N


def pence(t):
    """Aslan pençesi: toprağı yarıp açmış üç tırnak yolu. Duvarları dik ve yanık, dibi derinde; kor yalnız en dipte, kesik kesik. Tırnak derin girer, sığlaşarak çıkar"""
    N = []; random.seed(t + 9); S = 1 if t else -1
    for k in range(3):
        L = []; kx = (k - 1) * .30; boy = (.98, 1.20, .92)[k]; n = 90
        for i in range(n + 1):
            u = i / n; y = (u - .5) * boy + (.0, .06, -.02)[k]; x = kx + S * .10 * (u - .5) ** 2 + (u - .5) * (k - 1) * .16 + .016 * noise.noise(Vector((u * 7, k * 3.3, t * 5)))
            w = .078 * min(1, u / .10) ** .6 * max(0, 1 - u ** 2.4) ** .8; w = max(.003, w * (1 + .55 * noise.noise(Vector((u * 13, k * 3, t * 2.1))))); L.append((x, y, w))
        # Kesit: dıştan içe — dağılan toprak, alçak kırık dudak, sarp yanık duvar, dar kor dip
        prof = [(2.3, .0, 0), (1.55, .022, 0), (1.08, .034, 0), (.96, .0, 1), (.62, -.12, 1), (.30, -.20, 1), (.24, -.21, 2), (0, -.215, 2)]; prof = [(-a, h, m) for a, h, m in prof] + [(a, h, m) for a, h, m in prof[-2::-1]]
        V, F, mi = [], [], []; m = len(prof)
        for i, (x, y, w) in enumerate(L):
            for a, h, _ in prof:
                g = noise.noise(Vector((x * 16 + a * 2, y * 16, t * 2))); dis = abs(a) > .9
                V.append((x + a * w * (1 + (.55 * g if abs(a) > 1.3 else .26 * g if dis else .20 * g)), y, h * min(1, w / .055) + (.022 * g if dis else .030 * g)))
        for i in range(n):
            for j in range(m - 1): a = i * m + j; F.append((a, a + 1, a + m + 1, a + m)); mi.append(min(prof[j][2], prof[j + 1][2]))
        N.append(ag(f'yarik{k}', V, F, [TOPRAK, YANIK, KOR_DIP], mi, False))
        for i in range(9): q = L[random.randrange(8, n - 6)]; s = random.choice((-1, 1)); N.append(tas((q[0] + s * q[2] * (1.35 + random.random()), q[1], .015), .018 + random.random() * .026, i + k * 4 + t, (TOPRAK, TOPRAK2)[i % 2]))
    return N


# ── Boru: sırtta dalgalanan küçük flama ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

def flama():
    n = 10; N = [boru('direk', [(0, 0, 0), (0, 0, 1.52)], .034, SAP), kure((0, 0, 1.55), .055, TUNC, (1, 1, 1.5), 10), boru('bilezik', [(0, 0, 1.46), (0, 0, 1.50)], .05, TUNC), boru('kol', [(0, 0, 1.43), (.10, 0, 1.43)], .024, TUNC)]
    nx, nz = 46, 22; V = [Vector((i / nx, 0, j / nz)) for j in range(nz + 1) for i in range(nx + 1)]; F, mi = [], []
    for j in range(nz):
        for i in range(nx):
            u, v = (i + .5) / nx, (j + .5) / nz
            if u > .66 and abs(v - .5) < (u - .66) / .34 * .42: continue                                    # çatal uç
            a = j * (nx + 1) + i; F.append((a, a + 1, a + nx + 2, a + nx + 1)); mi.append(1 if v > .86 or v < .14 or u < .07 else 0)
    b = ag('bez', V, F, [KUMAS, TUNC_SOGUK], mi); b.modifiers.new('k', 'SOLIDIFY').thickness = .02; N.append(b)
    taban = [v.copy() for v in V]
    def hz(i):
        f = i / n * math.tau
        for v, t in zip(b.data.vertices, taban):
            u, w = t.x, t.z - .5; dal = u ** .8; v.co = (.03 + u * .84 - .05 * dal * (1 + math.sin(u * 6.5 - f)), .11 * dal * math.sin(u * 7.5 - f + w * 1.2), 1.20 + w * (.50 - .10 * u) - .12 * u ** 1.6 + .05 * dal * math.sin(u * 6 - f + .9))
        b.data.update()
    return N, hz, n


ne = set(K.ISTEK or ['kalkan', 'arma', 'ok', 'ezik', 'yigin', 'kesek', 'pence', 'flama'])
K.ISTEK = []
if 'kalkan' in ne: k = kalkan(); K.pisir('kalkan', k.N, 1.36, 1.98, dik=True, ppm=124, capa=(.68, 1.56), kare=10, hazirla=k.don(AC))
if 'arma' in ne: k = arma(); K.pisir('arma', k.N, 1.80, 2.52, dik=True, ppm=94, capa=(.90, 1.98), kare=10, hazirla=k.don(AC))
if 'ok' in ne: N, hz = ok(); K.pisir('ok', N, 1.28, .84, dik=True, ppm=84, capa=(.40, .22), kare=12, hazirla=hz)
if 'ezik' in ne:
    for t in (0, 1): K.pisir(f'ezik{t}', ezik(t + 1), 1.60, 1.10, ppm=100)
if 'yigin' in ne: K.pisir('yigin', yigin(1), .90, .56, dik=True, ppm=120, capa=(.45, .36))
if 'kesek' in ne:
    N = [tas((0, 0, 0), .115, 1.3 + i * 2.7, (TOPRAK, TOPRAK2)[i % 2]) for i in range(4)]
    K.pisir('kesek', N, .36, .36, dik=True, ppm=100, capa=(.18, .18), kare=4, hazirla=lambda i: [setattr(o, 'hide_render', j != i) for j, o in enumerate(N)])
if 'pence' in ne:
    for t in (0, 1): K.pisir(f'pence{t}', pence(t), 1.44, 1.44, ppm=92)
if 'flama' in ne: N, hz, n = flama(); K.pisir('flama', N, 1.02, 1.34, dik=True, ppm=100, capa=(.08, 1.26), kare=n, hazirla=hz, fps=14)
