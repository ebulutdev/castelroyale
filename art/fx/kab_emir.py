# Hamle gösteriminin parçaları (client/js/scene/emir.js): mevzi damgaları, yol okları, emir sancağı, saldırı mührü, toplanma sancakları, seçim halkası, ordu rozetleri.
#   blender -b -P art/fx/kab_emir.py -- [parça…]      sonra: python art/fx/kabartma.py paketle emir
# Eksen: x sağ, y içeri, z yukarı; metre. Yön taşıyan parçalar sağa bakar. Kumaşlar düz pişer: dalgayı oyun verir (emir.js → kumas).
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kabartma as K
sc = K.sahne('emir')
S = math.sqrt(0.5)

M = K.malz
tunc = M('tunc', (.330, .165, .036), metal=1, leke=.45, olcek=9, pas=.016, pas_olcek=16)
altin = M('altin', (.500, .275, .046), metal=1, leke=.26, olcek=8, pas=.008, pas_olcek=24)
demir = M('demir', (.066, .050, .042), metal=.9, leke=.45, pas=.018, pas_olcek=14)
parlak = M('parlak', (.66, .69, .74), metal=.75, leke=.16, olcek=7, pas=.008, pas_olcek=15)                      # mühürdeki namlu: gölgede de açık kalır
celik = M('celik', (.40, .43, .48), metal=1, leke=.30, olcek=7, pas=.012, pas_olcek=15)
deri = M('deri', (.082, .032, .012), puruz=.7, leke=.45, olcek=11, pas=.012, pas_olcek=38)
dikis = M('dikis', (.40, .25, .10), puruz=.8)
mine = M('mine', (.56, .56, .56), puruz=.35, metal=.25, leke=.18, olcek=10, pas=.006, pas_olcek=30)          # krallık rengine boyanır
minek = M('minek', (.175, .175, .175), puruz=.45, metal=.2, leke=.25, olcek=9, pas=.008, pas_olcek=26)        # rozet kalkanının koyu krallık zemini
derik = M('derik', (.046, .019, .008), puruz=.7, leke=.45, olcek=11, pas=.012, pas_olcek=38)                  # damga ortası: nişan üstünde parlasın diye koyu
bez = M('bez', (.60, .60, .60), puruz=.9, leke=.12, olcek=14, pas=.010, pas_olcek=95)                        # krallık rengine boyanır
sirma = M('sirma', (.520, .290, .055), metal=.55, leke=.25, olcek=30, pas=.014, pas_olcek=70)                    # altın işleme
fildisi = M('fildisi', (.68, .52, .26), metal=.6, leke=.20, olcek=9, pas=.006, pas_olcek=26)
kor = M('kor', (.95, .13, .014), isi=1, leke=.35, olcek=12, renk2=(1.0, .36, .05))
sicak = M('sicak', (.80, .42, .09), isi=.85)
halat_ = M('halat', (.46, .30, .125), puruz=.8, leke=.35, olcek=16, pas=.020, pas_olcek=60)
ahsap = M('ahsap', (.155, .076, .028), leke=.5, olcek=5, pas=.014, pas_olcek=30)
toprak = M('toprak', (.128, .066, .029), leke=.5, olcek=9, pas=.045, pas_olcek=20)
koyu = M('koyu', (.018, .012, .008), leke=.4, pas=.02)
tas = M('tas', (.31, .225, .130), leke=.4, olcek=7, pas=.03, pas_olcek=12)


# ---------------------------------------------------------------- yapı taşları

def ekle(ad, veri, m, z=0, xy=(0, 0)):
    o = bpy.data.objects.new(ad, veri); o.location = (xy[0], xy[1], z); o.data.materials.append(m); sc.collection.objects.link(o); return o


def egri(P, n=8, kapali=True):
    """Catmull-Rom. Nokta (x, y) yumuşak, (x, y, 1) köşedir"""
    N = len(P); out = []
    for i in range(N if kapali else N - 1):
        a, b, c, d = P[(i - 1) % N], P[i], P[(i + 1) % N], P[(i + 2) % N]
        if not kapali: a = P[max(0, i - 1)]; d = P[min(N - 1, i + 2)]
        if len(b) > 2: a = b
        if len(c) > 2: d = c
        for k in range(n):
            t = k / n; t2, t3 = t * t, t * t * t
            out.append(tuple(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3) for j in (0, 1)))
    if not kapali: out.append(P[-1][:2])
    return out


def alan(P): return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) / 2


def ice(P, d):
    """Çokgeni d kadar içeri (eksi: dışarı) alır; köşede üst üste binen noktalar atılır, köşe yeniden kurulur"""
    P = [tuple(p[:2]) for p in P]; P = [p for i, p in enumerate(P) if math.dist(p, P[i - 1]) > 1e-5]
    s = 1 if alan(P) > 0 else -1; N = len(P); Q = []
    if N < 16:                                        # az köşeli: düz gönye
        for i in range(N):
            (x0, y0), (x1, y1), (x2, y2) = P[i - 1], P[i], P[(i + 1) % N]; a = math.hypot(x1 - x0, y1 - y0); b = math.hypot(x2 - x1, y2 - y1)
            n1 = (-(y1 - y0) / a * s, (x1 - x0) / a * s); n2 = (-(y2 - y1) / b * s, (x2 - x1) / b * s); k = max(.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); Q.append((x1 + (n1[0] + n2[0]) / k * d, y1 + (n1[1] + n2[1]) / k * d))
        return Q
    for i in range(N):                                # her kenar ayrı kayar: iki ucuyla
        (x0, y0), (x1, y1) = P[i], P[(i + 1) % N]; l = math.hypot(x1 - x0, y1 - y0); n = (-(y1 - y0) / l * s * d, (x1 - x0) / l * s * d)
        Q.append(((x0 + n[0], y0 + n[1]), (x1 + n[0], y1 + n[1])))
    def uzak(p):
        b = 9
        for i in range(N):
            (x0, y0), (x1, y1) = P[i], P[(i + 1) % N]; dx, dy = x1 - x0, y1 - y0; t = max(0, min(1, ((p[0] - x0) * dx + (p[1] - y0) * dy) / (dx * dx + dy * dy))); b = min(b, math.hypot(p[0] - x0 - dx * t, p[1] - y0 - dy * t))
        return b
    G = [e for e in Q if uzak(((e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2)) > abs(d) * .985]; out = []
    for i in range(len(G)):                           # kalan kenarların kesişimi
        (a, b), (c, e) = G[i - 1], G[i]; r0 = (b[0] - a[0], b[1] - a[1]); r1 = (e[0] - c[0], e[1] - c[1]); k = r0[0] * r1[1] - r0[1] * r1[0]
        if abs(k) < 1e-3 * math.hypot(*r0) * math.hypot(*r1): out.append(((b[0] + c[0]) / 2, (b[1] + c[1]) / 2)); continue
        t = ((c[0] - a[0]) * r1[1] - (c[1] - a[1]) * r1[0]) / k; q = (a[0] + r0[0] * t, a[1] + r0[1] * t)
        if math.dist(q, b) > 3.2 * abs(d) + .02: out += [b, c]
        else: out.append(q)
    return [p for i, p in enumerate(out) if math.dist(p, out[i - 1]) > 2e-4]


def levha(P, kalin, pah, m, z=0, xy=(0, 0), delik=(), coz=3):
    """Düz levha: kalin yarı kalınlık, pah kenar yuvarlaması; delik: iç çokgenler"""
    c = bpy.data.curves.new('l', 'CURVE'); c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', kalin, pah, coz
    for Q in (P, *delik):
        s = c.splines.new('POLY'); s.points.add(len(Q) - 1); s.use_cyclic_u = True
        for q, p in zip(s.points, Q): q.co = (p[0], p[1], 0, 1)
    return ekle('l', c, m, z, xy)


def cerceve(P, d0, d1, kalin, pah, m, z=0, xy=(0, 0)): return levha(ice(P, d0 + pah), kalin, pah, m, z, xy, (ice(P, d1 - pah),))


def tel(P, r, m, kapali=False, coz=4):
    """P: (x, y, z[, yarıçap çarpanı])"""
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = coz; c.use_fill_caps = True
    s = c.splines.new('POLY'); s.points.add(len(P) - 1); s.use_cyclic_u = kapali
    for q, p in zip(s.points, P): q.co = (*p[:3], 1); q.radius = p[3] if len(p) > 3 else 1
    return ekle('t', c, m)


def ag(V, F, m, z=0, puruzsuz=True):
    d = bpy.data.meshes.new('a'); d.from_pydata(V, [], F); d.update()
    if puruzsuz:
        for p in d.polygons: p.use_smooth = True
    return ekle('a', d, m, z)


def kubbe(P, h, m, z=0, xy=(0, 0), n=10, us=2.0):
    """Çokgenin üstünde bombeli yüzey: ortası h yüksekte"""
    N = len(P); ox, oy = sum(p[0] for p in P) / N, sum(p[1] for p in P) / N; V = [(xy[0] + ox, xy[1] + oy, h)]; F = []
    for k in range(1, n + 1):
        s = k / n
        V += [(xy[0] + ox + (p[0] - ox) * s, xy[1] + oy + (p[1] - oy) * s, h * (1 - s ** us)) for p in P]
    for i in range(N):
        j = (i + 1) % N; F.append((0, 1 + i, 1 + j))
        for k in range(n - 1): a, b = 1 + k * N, 1 + (k + 1) * N; F.append((a + i, b + i, b + j, a + j))
    if alan(P) < 0: F = [f[::-1] for f in F]
    return ag(V, F, m, z)


def top(x, y, z, r, m, basik=1.0, n=14):
    V = []; F = []
    for i in range(n // 2 + 1):
        a = math.pi * i / (n // 2)
        for j in range(n): b = math.tau * j / n; V.append((x + r * math.sin(a) * math.cos(b), y + r * math.sin(a) * math.sin(b), z + r * basik * math.cos(a)))
    for i in range(n // 2):
        for j in range(n): k = (j + 1) % n; F.append((i * n + j, (i + 1) * n + j, (i + 1) * n + k, i * n + k))
    return ag(V, F, m)


def cember(r, n=48, x=0, y=0, a0=0, a1=math.tau): return [(x + r * math.cos(a0 + (a1 - a0) * i / n), y + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n if abs(a1 - a0 - math.tau) < 1e-6 else n + 1)]
def halkaci(r0, r1, kalin, pah, m, z=0, xy=(0, 0), n=72): return levha(cember(r1 - pah, n), kalin, pah, m, z, xy, (cember(r0 + pah, n),))
def don(P, a, k=1, x=0, y=0): c, s = math.cos(a) * k, math.sin(a) * k; return [(p[0] * c - p[1] * s + x, p[0] * s + p[1] * c + y, *p[2:]) for p in P]
def ayna(P): return P + [(-p[0], *p[1:]) for p in reversed(P) if abs(p[0]) > 1e-6]
def kaldir(L):                                        # yere yatan parçayı kameraya döndürür (45°): dibi z = 0'da kalır
    from mathutils import Matrix
    R = Matrix.Rotation(math.radians(45), 4, 'X')
    for o in L: o.matrix_world = R @ o.matrix_basis
    return L
def temizle():
    for o in list(sc.objects):
        if o.type != 'CAMERA': bpy.data.objects.remove(o, do_unlink=True)


PAY = dict(yasak=.05, damga=.05, halka=.05, halka_b=.07, kaide=.05, ok=.05, ok_kor=.05, yon=.07, rozet=.04, rozet_def=.04, rozet_kurt=.04, rozet_ser=.06)

def bas(ad, L, en, boy, **k):
    if K.ISTEK and ad not in K.ISTEK: temizle(); return
    if (p := .06 if ad.startswith('sim_') else PAY.get(ad)): en += 2 * p; boy += 2 * p; c = k.get('capa') or (en / 2 - p, boy / 2 - p); k['capa'] = (c[0] + p, c[1] + p)      # kenar kesilmesin
    K.pisir(ad, L, en, boy, **k); temizle()


# ---------------------------------------------------------------- mevzi damgası: tunç çerçeve, krallık minesi, dikişli deri; burnu cepheye bakar

def damga():
    B = egri([(.70, 0, 1), (.47, .20), (.30, .38), (.02, .47), (-.27, .39), (-.45, .18), (-.47, 0), (-.45, -.18), (-.27, -.39), (.02, -.47), (.30, -.38), (.47, -.20)], 8)
    L = [levha(ice(B, -.012), .030, .018, demir, .03), cerceve(B, 0, .085, .055, .026, tunc, .075), cerceve(B, .088, .150, .030, .012, mine, .070), levha(ice(B, .150), .020, .012, derik, .055), kubbe(cember(.27, 40, -.03), .035, derik, .066)]
    D = ice(B, .185); n = len(D)
    for i in range(0, n, 3):
        a, b = D[i], D[(i + 1) % n]; m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); u = math.atan2(b[1] - a[1], b[0] - a[0]) + .7
        if a[0] < .40: L.append(tel([(m[0] - .017 * math.cos(u), m[1] - .017 * math.sin(u), .080), (m[0] + .017 * math.cos(u), m[1] + .017 * math.sin(u), .080)], .009, dikis, coz=2))
    for a in (62, 118, 180, 242, 298): L.append(top(.425 * math.cos(math.radians(a)), .425 * math.sin(math.radians(a)), .125, .034, altin, .7))
    u = [(.60, 0), (.40, .105), (.435, 0), (.40, -.105)]
    L += [levha(u, .02, .012, sicak, .115)]
    bas('damga', L, 1.24, 1.02, ppm=112, capa=(.52, .51))


# ---------------------------------------------------------------- damganın üstündeki sınıf nişanı (hep dik durur)

def nisan_(ad, L): bas(ad, L, .72, .72, ppm=118)

KILIC = [(0, .335, 1), (.062, .24, 1), (.052, -.10, 1), (-.052, -.10, 1), (-.062, .24, 1)]
def kilic(m1, m2, m3, z=.05, k=1.0, a=0, x=0, y=0, kor_=None, kalin=.018):
    f = lambda P: don(P, a, k, x, y)
    L = [levha(f([p[:2] for p in KILIC]), kalin, .026 * k, m1, z), levha(f([(.015, .25), (.011, -.08), (-.011, -.08), (-.015, .25)]), .006, .004, kor_ or m2, z + kalin + .026 * k)]
    L += [levha(f([(.165, -.085), (.175, -.135), (.05, -.165), (-.05, -.165), (-.175, -.135), (-.165, -.085), (0, -.115)]), kalin, .022 * k, m2, z + .012), levha(f([(.030, -.15), (.026, -.27), (-.026, -.27), (-.030, -.15)]), kalin, .016 * k, m3, z), levha(f(cember(.036, 16, 0, -.295)), kalin, .024 * k, m2, z + .01)]
    return L

HEATER = [(0, .32), (.14, .345), (.29, .33, 1), (.295, .10), (.245, -.10), (.13, -.27), (0, -.37, 1), (-.13, -.27), (-.245, -.10), (-.295, .10), (-.29, .33, 1), (-.14, .345)]

def simgeler():
    nisan_('sim_kilic', kilic(fildisi, altin, altin, k=1.04, y=-.02))
    P = egri(HEATER, 6)
    L = [levha(ice(P, .012), .025, .02, tunc, .04), cerceve(P, 0, .075, .035, .024, fildisi, .075), kubbe(ice(P, .08), .06, deri, .06)]
    L += [levha([(.042, .26), (.042, -.30), (-.042, -.30), (-.042, .26)], .02, .02, fildisi, .105), levha([(.23, .125), (.23, .045), (-.23, .045), (-.23, .125)], .02, .02, fildisi, .105)]
    nisan_('sim_kalkan', L)
    Y = egri([(.03, .335, 1), (.12, .25), (.235, .13), (.255, 0), (.235, -.13), (.12, -.25), (.03, -.335, 1)], 8, False)
    L = [tel([(*don([p], .62)[0][:2], .07, .55 + .85 * math.sin(math.pi * i / (len(Y) - 1))) for i, p in enumerate(Y)], .046, fildisi), tel([(*p, .055) for p in don([(.03, .335), (.03, -.335)], .62)], .012, dikis)]
    ok = lambda P: don(P, .62)
    L += [levha(ok([(.18, .019), (.18, -.019), (-.29, -.019), (-.29, .019)]), .012, .012, altin, .09), levha(ok([(.36, 0), (.17, .085), (.205, 0), (.17, -.085)]), .02, .02, fildisi, .10), levha(ok([(-.20, .075), (-.33, .085), (-.27, 0), (-.33, -.085), (-.20, -.075), (-.15, 0)]), .012, .012, fildisi, .09)]
    nisan_('sim_yay', L)
    A = egri([(-.20, -.335, 1), (.30, -.335, 1), (.315, -.12), (.27, .09), (.165, .24), (.115, .275, 1), (.10, .36, 1), (.02, .275, 1), (-.06, .235), (-.165, .09), (-.27, -.035), (-.325, -.115), (-.315, -.195), (-.245, -.225), (-.17, -.195), (-.08, -.125), (.005, -.10, 1), (-.02, -.19), (-.12, -.27)], 6)
    L = [levha(ice(A, .02), .03, .032, fildisi, .06)]
    for i in range(6): a = .30 + i * .26; L.append(levha(don([(.075, 0), (-.02, .045), (-.055, 0), (-.02, -.045)], a - 1.2, 1, .305 - .20 * (i / 5) ** 1.6 * 1.0, -.22 + i * .088), .02, .014, altin, .10))
    L += [top(-.075, .085, .115, .030, koyu, .6), tel([(-.17, -.06, .12), (-.10, .06, .13), (.02, .02, .125), (.09, .10, .12)], .013, tunc), tel([(-.24, -.05, .11), (-.17, -.06, .125), (-.175, -.165, .11)], .013, tunc)]
    nisan_('sim_at', L)
    C = [(-.27, -.20), (.27, -.20), (.33, .16), (.155, .02), (0, .27), (-.155, .02), (-.33, .16)]
    L = [levha(ice(C, .02), .028, .03, fildisi, .06), levha([(-.27, -.155), (.27, -.155), (.285, -.255), (-.285, -.255)], .035, .024, altin, .075)]
    for x, y, r in ((-.325, .175, .052), (0, .29, .062), (.325, .175, .052)): L.append(top(x, y, .09, r, altin))
    for x in (-.15, 0, .15): L.append(top(x, -.205, .135, .030, kor if x == 0 else sicak, .7))
    nisan_('sim_tac', L)


# ---------------------------------------------------------------- ön cephe kalkanı, yol okları, yön oku

def cephe():
    P = [(p[1] * -1.12 - .02, p[0] * 1.06) for p in egri(HEATER, 7)]
    L = [levha(ice(P, -.012), .025, .018, demir, .03), kubbe(ice(P, .045), .115, mine, .055, n=12), cerceve(P, 0, .075, .040, .026, tunc, .075), tel([(x, 0, .075 + .115 * (1 - (abs(x) / .40) ** 2) + .012) for x in [(-.33 + i * .06) for i in range(12)]], .026, altin), top(-.05, 0, .150, .098, tunc, .72), top(-.05, 0, .205, .042, altin, .8)]
    D = ice(P, .036); n = len(D)
    for i in range(0, n, 7): L.append(top(D[i][0], D[i][1], .135, .021, altin, .7))
    bas('cephe', L, .98, .80, ppm=112, capa=(.45, .40))


def oklar():
    def ok(m0, m1, m2, m3):
        D = [(-.30, .40), (.02, .40), (.40, 0), (.02, -.40), (-.30, -.40), (.02, 0)]
        return [levha(ice(D, -.030), .020, .016, m0, .02), levha(ice(D, .022), .040, .030, m1, .06), levha(ice(D, .082), .012, .012, m2, .128), levha([(.29, 0), (.03, .275), (-.045, .275), (.20, 0), (-.045, -.275), (.03, -.275)], .010, .010, m3, .142)]
    bas('ok', ok(demir, tunc, mine, altin) + [top(x, y, .125, .026, altin, .7) for x, y in ((-.18, .335), (-.18, -.335))], .84, .92, ppm=112, capa=(.40, .46))
    # Saldırı: kızgın demir, içi çatlak kor
    r = random.Random(4); L = ok(demir, demir, demir, kor)
    for s in (1, -1):
        for i in range(4):
            t = .15 + i * .22; x, y = .33 - .36 * t, .36 * t * s; a = r.uniform(.5, 1.2) * s
            L.append(tel([(x, y, .150), (x - .05 * math.cos(a), y + .03 * s, .150), (x - .13, y + .015 * s + .02 * math.sin(a), .150)], .009, kor, coz=2))
    bas('ok_kor', L, .84, .92, ppm=112, capa=(.40, .46))


def yon():
    G = [(-1.12, .115), (.12, .150), (.02, .50), (.98, 0), (.02, -.50), (.12, -.150), (-1.12, -.115), (-.98, 0)]
    U = [(.10, .37), (.80, 0), (.10, -.37), (.22, 0)]
    L = [levha(ice(G, -.035), .025, .018, demir, .03), levha(ice(G, .025), .050, .034, tunc, .08), levha(U, .014, .016, mine, .165), levha([(.64, 0), (.20, .235), (.285, 0), (.20, -.235)], .012, .012, altin, .188)]
    L += [levha([(-.92, .058), (.17, .085), (.17, -.085), (-.92, -.058), (-.84, 0)], .012, .014, mine, .155), tel([(-.86, 0, .172), (.60, 0, .215)], .018, altin)]
    for x in (-.70, -.60, -.50): L.append(tel([(x - .02, -.15, .05), (x - .01, -.10, .19), (x + .01, .10, .19), (x + .02, .15, .05)], .038, deri))
    for x in (-.80, -.40, .0): L.append(tel([(x, -.145, .06), (x, -.105, .185), (x, .105, .185), (x, .145, .06)], .024, altin))
    for s in (1, -1): L.append(top(.085, .395 * s, .175, .036, altin, .7))
    bas('yon', L, 2.24, 1.16, ppm=100, capa=(1.20, .58))


# ---------------------------------------------------------------- seçim halkası: asker (dikişli deri kuşak, tunç kenar), komutan (defneli)

def halat(r, n, k, m, z, eg=.75):
    L = []
    for i in range(n):
        a = math.tau * i / n; o = top(0, 0, 0, k, m, .85, 12); o.scale = (1.0, 2.1, 1); o.rotation_euler = (0, 0, a + eg); o.location = (r * math.cos(a), r * math.sin(a), z); L.append(o)
    return L


def halka():
    L = [halkaci(.325, .510, .020, .014, demir, .015)] + halat(.418, 44, .026, altin, .062)
    L += [halkaci(.462, .505, .034, .019, tunc, .055), halkaci(.328, .372, .028, .018, tunc, .050)]
    for i in range(4):
        a = i * math.pi / 2; T = [(.322, .080), (.512, .118), (.535, 0), (.512, -.118), (.322, -.080)]
        L += [levha(don(T, a), .034, .024, tunc, .085), levha(don(ice(T, .044), a), .012, .012, mine, .142)]
    L += [levha([(.71, 0), (.515, .145), (.555, 0), (.515, -.145)], .032, .028, altin, .075)]
    bas('halka', L, 1.30, 1.10, ppm=118, capa=(.56, .55))


def halka_b():
    L = [halkaci(.735, 1.02, .025, .018, demir, .015, n=96), halkaci(.77, .985, .024, .012, deri, .055, n=96), halkaci(.935, 1.01, .042, .030, tunc, .085, n=96), halkaci(.740, .800, .036, .025, tunc, .075, n=96)]
    for i in range(40):                               # defne yaprakları burundan geriye akar
        a = math.tau * (i + .5) / 40; q = (a / (math.pi / 2)) % 1
        if min(q, 1 - q) < .15: continue
        s = 1 if a < math.pi else -1
        for y in (.028, -.028): L.append(levha(don(egri([(.075, 0, 1), (.01, .034), (-.065, 0, 1), (.01, -.034)], 4), a + s * (math.pi / 2 + .42 * (1 if y > 0 else -1)), 1, (.867 + y) * math.cos(a), (.867 + y) * math.sin(a)), .010, .011, altin, .108, coz=2))
    for i in range(4):
        a = i * math.pi / 2; T = [(p[1] * -.48 + .875, p[0] * .52) for p in egri(HEATER, 5)]
        L += [levha(don(T, a), .035, .024, altin, .115), kubbe(don(ice(T, .044), a), .05, mine, .150), ] if i else [levha([(1.25, 0), (1.00, .22), (.80, .16), (.86, 0), (.80, -.16), (1.00, -.22)], .038, .030, altin, .11), levha([(1.155, 0), (.985, .135), (.90, .10), (.935, 0), (.90, -.10), (.985, -.135)], .012, .012, mine, .175)]
    bas('halka_b', L, 2.36, 2.12, ppm=92, capa=(1.06, 1.06))


# ---------------------------------------------------------------- saldırı: yerde kızgın dişli demir halka, havada çapraz kılıç

def muhur():
    r = random.Random(7)
    L = [halkaci(.735, .955, .035, .026, demir, .05, n=96), halkaci(.785, .905, .008, .008, koyu, .108, n=96)]
    for i in range(24):                               # halkanın içinde parça parça kor
        a = math.tau * i / 24; w = math.tau / 48 * r.uniform(.55, .92); n = 5
        P = [((.845 + r.uniform(.012, .046)) * math.cos(a - w + 2 * w * k / n), (.845 + r.uniform(.012, .046)) * math.sin(a - w + 2 * w * k / n)) for k in range(n + 1)] + [((.845 - r.uniform(.012, .046)) * math.cos(a + w - 2 * w * k / n), (.845 - r.uniform(.012, .046)) * math.sin(a + w - 2 * w * k / n)) for k in range(n + 1)]
        L.append(levha(P, .006, .006, kor, .122, coz=1))
    for i in range(8):
        a = math.tau * i / 8 + math.pi / 8; b = i % 2 == 0; u = .40 if b else .56
        T = [(u, 0), (.76, .105 if b else .075), (.80, 0), (.76, -.105 if b else -.075)]
        L += [levha(don(T, a), .026, .024, demir, .07), levha(don([(u + .055, 0), (.735, .036), (.735, -.036)], a), .010, .008, kor, .125)]
        L.append(top(.905 * math.cos(a), .905 * math.sin(a), .10, .040, celik, .7))
    for i in range(13):                               # halkanın dışına vuran çatlak
        a = math.tau * (i + r.random() * .6) / 13; P = [(.93, a)]
        for k in range(4): P.append((P[-1][0] + r.uniform(.03, .07), P[-1][1] + r.uniform(-.05, .05)))
        L.append(tel([(q * math.cos(b), q * math.sin(b), .012, 1.0 - .22 * k) for k, (q, b) in enumerate(P)], .026, koyu, coz=2)); L.append(tel([(q * math.cos(b), q * math.sin(b), .030, 1.0 - .24 * k) for k, (q, b) in enumerate(P)], .012, kor, coz=2))
    bas('muhur', L, 2.36, 2.36, ppm=92)


def yasak():
    """Dikilemez: kalın dövme demir halka, üstünde perçinli iki kızgın demir kol. Uzaktan tek bakışta çarpı"""
    r = random.Random(9); L = [halkaci(.70, .97, .040, .028, demir, .05, n=96), halkaci(.795, .875, .008, .008, kor, .112, n=96)]
    for i in range(16): a = math.tau * (i + .5) / 16; L.append(top(.925 * math.cos(a), .925 * math.sin(a), .115, .032, celik, .7))
    for n, (a, z) in enumerate(((math.pi / 4, .15), (-math.pi / 4, .27))):
        K_ = [(-.90, -.10), (-.84, -.165), (-.30, -.135), (.30, -.135), (.84, -.165), (.90, -.10), (.90, .10), (.84, .165), (.30, .135), (-.30, .135), (-.84, .165), (-.90, .10)]
        L += [levha(don(ice(K_, -.030), a), .016, .012, koyu, z - .035), levha(don(ice(K_, .020), a), .040, .030, demir, z)]
        P = [(-.74 + 1.48 * k / 12, r.uniform(.050, .074)) for k in range(13)]; P += [(x, -r.uniform(.050, .074)) for x, _ in reversed(P)]
        L.append(levha(don(P, a), .008, .008, kor, z + .072))
        for s_ in (1, -1): L.append(top(.82 * s_ * math.cos(a), .82 * s_ * math.sin(a), z + .075, .058, celik, .7))
    L += [top(0, 0, .37, .125, demir, .55, 18), top(0, 0, .43, .055, celik, .7)]
    bas('yasak', L, 2.06, 2.06, ppm=92)

def pala(a, z):
    """Mühürdeki iri kılıç: koyu demir kontur, parlak çelik namlu, altın balçak. 45 piksellik boyda okunsun diye geniş ve kısa kabzalı"""
    f = lambda P: don(P, a, 1, 0, .03); B = [(0, .80), (.118, .585), (.104, -.24), (-.104, -.24), (-.118, .585)]
    L = [levha(f(ice(B, -.034)), .020, .012, koyu, z - .02), levha(f(ice(B, .006)), .024, .024, parlak, z + .03), levha(f([(0, .60), (.026, .50), (.022, -.22), (-.022, -.22), (-.026, .50)]), .006, .006, demir, z + .076)]
    L += [levha(f([(.205, -.215), (.225, -.250), (.205, -.300), (.06, -.285), (-.06, -.285), (-.205, -.300), (-.225, -.250), (-.205, -.215), (0, -.235)]), .030, .022, altin, z + .05), levha(f([(.048, -.30), (.042, -.50), (-.042, -.50), (-.048, -.30)]), .022, .022, deri, z + .03), levha(f(cember(.056, 18, 0, -.545)), .026, .026, altin, z + .04)]
    L.append(levha(f([(.24, -.195), (.24, -.322), (.085, -.322), (.075, -.62), (-.075, -.62), (-.085, -.322), (-.24, -.322), (-.24, -.195)]), .012, .012, koyu, z - .015))
    return L

def capraz():
    """Saldırı mührü: ucu hedefi gösteren damla biçimli dövme demir levha, içinde kesintisiz kor oluk, üstünde levhadan taşan çapraz kılıç"""
    P = cember(.56, 60, a0=math.radians(-35.4), a1=math.radians(215.4)) + [(0, -.965)]
    L = [levha(ice(P, -.030), .025, .024, koyu, -.02), cerceve(P, -.012, .066, .045, .030, demir, .05), cerceve(P, .060, .150, .010, .008, kor, .055), cerceve(P, .142, .190, .030, .016, demir, .06), levha(ice(P, .180), .020, .010, derik, .035)]
    for i in range(12): a = math.radians(-20 + i * 20); L.append(top(.532 * math.cos(a), .532 * math.sin(a), .115, .024, celik, .7))
    L += pala(.785, .14) + pala(-.785, .30)
    bas('capraz', kaldir(L), 1.42, 1.72, ppm=104, dik=True, capa=(.71, .74))


# ---------------------------------------------------------------- sancaklar: direk ayrı, kumaş ayrı (kumaş bağlandığı kenardan dalgalanır)

def boru(P, r, m, **k): return tel(P, r, m, **k)
def bilezik(z, r, m, h=.03): return tel([(0, 0, z - h), (0, 0, z + h)], r, m)

def uc(z, k, m, m2):                                  # mızrak ucu: dört yüzlü yaprak
    H = [(0, .0), (.055, .10), (.085, .19), (.045, .36), (0, .50)]; V = []; F = []
    for i, (w, h) in enumerate(H):
        for a in range(8): t = math.tau * a / 8; q = (w if a % 2 == 0 else w * .45) * k; V.append((q * math.cos(t), q * math.sin(t), z + h * k))
    for i in range(len(H) - 1):
        for a in range(8): b = (a + 1) % 8; F.append((i * 8 + a, i * 8 + b, i * 8 + 8 + b, i * 8 + 8 + a))
    return [ag(V, F, m, puruzsuz=False), bilezik(z - .02 * k, .052 * k, m2, .045 * k), top(0, 0, z - .11 * k, .058 * k, m2)]

def kumas_isle(P, islem, kenar=.075, en=0, boy=0, ad='', capa=None):
    ic = cerceve(P, kenar * .45, kenar, .004, .010, sirma, .020)
    L = [levha(P, .006, .008, bez, 0), ic, cerceve(P, kenar + .028, kenar + .046, .002, .006, sirma, .016)] + islem
    bas(ad, kaldir(L), en, boy, ppm=112, dik=True, capa=capa)

def tac(x, y, k, z=.016): return [levha(don([(-.27, -.20), (.27, -.20), (.33, .16), (.155, .02), (0, .27), (-.155, .02), (-.33, .16)], 0, k, x, y), .004, .012, sirma, z), levha(don([(-.27, -.26), (.27, -.26), (.27, -.31), (-.27, -.31)], 0, k, x, y), .004, .010, sirma, z)] + [levha(cember(.055 * k, 14, x + a * k, y + b * k), .004, .010, sirma, z + .004) for a, b in ((-.34, .19), (0, .31), (.34, .19))]

def hac(x, y, k, z=.016):                             # kollara açılan şifa haçı
    P = []
    for i in range(4): P += don([(.055, .055), (.13, .30), (-.13, .30)][:3], -i * math.pi / 2)
    return [levha(don(P, 0, k, x, y), .004, .012, sirma, z), levha(cember(.10 * k, 20, x, y), .004, .012, sirma, z + .008)] + [levha(don(cember(.035, 10, .235, .235), i * math.pi / 2, k, x, y), .004, .008, sirma, z) for i in range(4)]

def sancaklar():
    # Emir: atılan mızrak ve flaması
    L = [boru([(0, 0, -.10), (0, 0, 2.30)], .036, ahsap)] + uc(2.32, .92, altin, tunc)
    for i in range(9): z = .92 + i * .045; L.append(bilezik(z, .046, deri, .018))
    L += [bilezik(.87, .050, tunc, .02), bilezik(1.35, .050, tunc, .02), bilezik(1.62, .048, tunc, .025), bilezik(2.13, .048, tunc, .025)]
    bas('direk_e', L, .46, 2.24, ppm=112, dik=True, capa=(.23, 2.12))
    # Flama: uzun, dar, tek uçlu; üstünde ileri akan üç ok. Uzaktan geniş ve taçlı toplanma sancağıyla karışmaz
    P = [(0, 0), (.72, -.075), (1.78, -.30), (.72, -.525), (0, -.60)]
    ok = lambda x, k: [levha([(x, -.30 + .205 * k), (x + .13 * k, -.30 + .205 * k), (x + .34 * k, -.30), (x + .13 * k, -.30 - .205 * k), (x, -.30 - .205 * k), (x + .20 * k, -.30)], .006, .013, sirma, .018)]
    kumas_isle(P, ok(.15, .88) + ok(.47, .74) + ok(.76, .58), .062, 1.90, .78, 'kumas_e', (.05, .07))
    # Toplanma: iri direk, taçlı tepe, halatlar
    L = [boru([(0, 0, -.10), (0, 0, 2.86)], .050, ahsap)] + uc(2.98, .86, altin, tunc)
    L += [top(0, 0, 2.90, .085, altin), bilezik(2.80, .070, tunc, .03), bilezik(1.78, .066, tunc, .03), bilezik(.42, .066, tunc, .04), bilezik(.05, .10, tunc, .06)]
    for i in range(12): z = 1.02 + i * .05; L.append(bilezik(z, .062, deri, .02))
    for s in (1, -1): L.append(tel([(s * .05, -.02, 1.72), (s * .10, -.05, 1.35), (s * .055, -.055, 1.02)], .014, dikis)); L.append(top(s * .055, -.06, .98, .035, sirma, 1.5))
    bas('direk_t', L, .52, 2.72, ppm=100, dik=True, capa=(.26, 2.60))
    P = [(0, 0), (1.46, -.05), (1.10, -.45), (1.46, -.86), (0, -.92)]
    kumas_isle(P, tac(.54, -.44, .82), .095, 1.60, 1.10, 'kumas_t', (.05, .08))
    # Şifa sancağı: enine asılı, haçlı
    L = [boru([(0, 0, -.10), (0, 0, 2.72)], .042, ahsap)] + uc(2.76, .66, altin, tunc)
    L += [tel([(-.56, -.06, 2.42), (.56, -.06, 2.42)], .034, ahsap), top(-.59, -.06, 2.42, .062, altin), top(.59, -.06, 2.42, .062, altin), bilezik(2.42, .062, tunc, .06), bilezik(.05, .085, tunc, .06), bilezik(.40, .056, tunc, .03)]
    for x in (-.40, -.20, .20, .40): L.append(tel([(x, -.10, 2.39), (x, -.02, 2.39), (x, -.02, 2.46), (x, -.10, 2.46)], .018, sirma, True))
    for x in (-.50, .50): L.append(tel([(x, -.06, 2.40), (x, -.07, 2.12)], .012, dikis)); L.append(top(x, -.07, 2.08, .036, sirma, 1.7))
    bas('direk_s', L, 1.36, 2.46, ppm=100, dik=True, capa=(.68, 2.34))
    P = [(-.46, 0), (.46, 0), (.46, -.98), (.23, -.82), (0, -1.16), (-.23, -.82), (-.46, -.98)]
    kumas_isle(P, hac(0, -.42, .92), .080, 1.04, 1.28, 'kumas_s', (.52, .05))


# ---------------------------------------------------------------- yer: toplanma kaidesi, saplanma yarığı, kesekler, ezilmiş yol, buz kazığı

def yer():
    r = random.Random(11); L = []
    for i in range(9):                                # taş çember
        a = math.tau * (i + .5) / 9; P = don(egri([(r.uniform(.60, .66), .19), (r.uniform(.42, .46), .15), (.43, -.15), (r.uniform(.60, .66), -.19)], 5), a); L.append(levha(ice(P, .02), .05, .035, tas, .06 + r.uniform(-.01, .02)))
    L += [halkaci(.27, .43, .05, .03, tunc, .11), levha(cember(.28, 40), .03, .02, mine, .10), levha(cember(.13, 24), .05, .03, tunc, .13)]
    L += [levha([(.90, 0), (.60, .235), (.40, .16), (.47, 0), (.40, -.16), (.60, -.235)], .045, .034, altin, .16), levha([(.775, 0), (.585, .13), (.50, .10), (.54, 0), (.50, -.10), (.585, -.13)], .012, .012, mine, .236)]
    for i in range(8): a = math.tau * i / 8 + .39; L.append(top(.35 * math.cos(a), .35 * math.sin(a), .195, .032, altin, .7))
    bas('kaide', L, 1.64, 1.40, ppm=104, capa=(.70, .70))

    L = [levha([((.16 if i % 2 else r.uniform(.42, .68)) * math.cos(math.tau * i / 14), (.16 if i % 2 else r.uniform(.42, .68)) * math.sin(math.tau * i / 14)) for i in range(14)], .004, .002, koyu, .006)]
    L.append(levha([((.09 if i % 2 else r.uniform(.24, .42)) * math.cos(math.tau * i / 14), (.09 if i % 2 else r.uniform(.24, .42)) * math.sin(math.tau * i / 14)) for i in range(14)], .003, .002, sicak, .014))
    for i in range(7):                                # kalkan toprak kapaklar
        a = math.tau * (i + .5) / 7; w = math.pi / 7 * .86; q = r.uniform(.40, .56)
        P = [(.13 * math.cos(-w * .7), .13 * math.sin(-w * .7)), (q * .8 * math.cos(-w), q * .8 * math.sin(-w)), (q * math.cos(-w * .35), q * math.sin(-w * .35)), (q * .93 * math.cos(w * .4), q * .93 * math.sin(w * .4)), (q * .78 * math.cos(w), q * .78 * math.sin(w)), (.13 * math.cos(w * .7), .13 * math.sin(w * .7))]
        o = levha(ice([(p[0] - .13, p[1]) for p in P], .012), .035, .022, toprak, .0); o.rotation_euler = (0, r.uniform(.28, .46), a); o.location = (.15 * math.cos(a), .15 * math.sin(a), .19); L.append(o)
    for i in range(34):
        a, q, s = r.uniform(0, math.tau), r.uniform(.42, .74), r.uniform(.018, .052); L.append(top(q * math.cos(a), q * math.sin(a), s * .4, s, toprak, .8, 8))
    bas('yarik', L, 1.60, 1.60, ppm=96)

    def kesek(i):
        temizle_(kes); q = random.Random(30 + i); o = top(0, 0, .11, .10, toprak, .8, 10); o.modifiers.new('s', 'SUBSURF').render_levels = 1
        for v in o.data.vertices: f = 1 + q.uniform(-.32, .32); v.co.x *= f; v.co.y *= f
        kes.append(o)
        for _ in range(3): kes.append(top(q.uniform(-.1, .1), q.uniform(-.1, .1), .05, q.uniform(.02, .04), toprak, 1, 8))
        for x in kes: x.hide_render = False
    def temizle_(l):
        while l: bpy.data.objects.remove(l.pop(), do_unlink=True)
    kes = []; bas('kesek', [], .32, .32, ppm=112, dik=True, capa=(.16, .22), kare=4, hazirla=kesek)

    # Ezilmiş toprak: kenarı dağınık, içinde nal ve çizme izi; yol boyunca döşenir
    r = random.Random(5); from mathutils import noise, Vector as V3
    W, H, nx, ny = 1.70, 1.02, 170, 102; nal = [(-.52, .17, .15), (.02, -.19, -.1), (.50, .15, .1)]; ciz = [(-.22, .10, .1), (-.38, -.18, -.1), (.26, .06, .0), (.42, -.22, .15), (.72, -.08, .1), (-.70, -.06, 0)]
    V = []; tut = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = (i / nx - .5) * W, (j / ny - .5) * H; z = noise.noise(V3((x * 3, y * 7, 1))) * .022 + noise.noise(V3((x * 14, y * 18, 4))) * .010
            for a, b, t in nal:                       # nal: arkası açık yay
                u, v = (x - a) * math.cos(t) + (y - b) * math.sin(t), -(x - a) * math.sin(t) + (y - b) * math.cos(t); d = math.hypot(u / .105, v / .092)
                if d < 1.6 and not (u < -.05 and abs(v) < .045): z -= .050 * math.exp(-((d - .80) / .20) ** 4); z += .014 * math.exp(-((d - 1.28) / .14) ** 2)
            for a, b, t in ciz:                       # çizme: taban ve ökçe
                u, v = (x - a) * math.cos(t) + (y - b) * math.sin(t), -(x - a) * math.sin(t) + (y - b) * math.cos(t); d = min(math.hypot((u - .03) / .080, v / .046), math.hypot((u + .085) / .036, v / .038)); z -= .040 * max(0, 1 - d ** 4)
            V.append((x, y, z + .03)); e = 1 - max((abs(x) / (W / 2)) ** 3, (abs(y) / (H / 2)) ** 2.2); tut.append(e + noise.noise(V3((x * 7, y * 7, 9))) * .50 + noise.noise(V3((x * 22, y * 22, 2))) * .30 > .30)
    F = [(k, k + 1, k + nx + 2, k + nx + 1) for j in range(ny) for i in range(nx) for k in (j * (nx + 1) + i,) if tut[k] and tut[k + 1] and tut[k + nx + 1] and tut[k + nx + 2]]
    L = [ag(V, F, toprak)]
    for i in range(46): x, y, s = r.uniform(-.8, .8), r.choice((-1, 1)) * r.uniform(.30, .48), r.uniform(.012, .034); L.append(top(x, y, s * .5, s, toprak, .8, 8))
    bas('iz', L, 1.76, 1.10, ppm=84)

    # Çapraz çakılmış sivri kazıklar: "buraya girme". Uçları ateşte sertleşmiş, ince kor
    L = []
    for (x0, y0, x1, y1, h) in ((-.36, .04, .34, -.02, .80), (.37, -.02, -.32, .05, .86), (.05, -.16, -.04, .20, .72)):
        g = lambda t: (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, -.05 + (h + .05) * t)
        L += [tel([(*g(0), 1), (*g(.55), .98), (*g(.80), .86)], .052, ahsap, coz=5), tel([(*g(.80), .86), (*g(.90), .50), (*g(1), .05)], .052, koyu, coz=5), tel([(*g(.875), .72), (*g(.915), .54)], .052, kor, coz=5), top(*g(0), .085, toprak, .6, 8)]
    for a in range(4): L.append(tel([(.105 * math.cos(math.tau * q / 12), .02 + .10 * math.sin(math.tau * q / 12), .335 + a * .034 + .03 * math.sin(math.tau * q / 12 + a)) for q in range(12)], .017, dikis, True, 2))
    bas('kazik', L, 1.0, 1.12, ppm=92, dik=True, capa=(.50, .86))


# ---------------------------------------------------------------- ordu rozeti (ekrana dönük; güneşi yine alır) ve tunç rakamlar

def rozetler():
    P = egri([(0, .42), (.20, .45), (.43, .42, 1), (.44, .10), (.37, -.18), (.20, -.40), (0, -.54, 1), (-.20, -.40), (-.37, -.18), (-.44, .10), (-.43, .42, 1), (-.20, .45)], 8)
    L = [levha(ice(P, -.022), .03, .022, demir, .03), levha(ice(P, .02), .03, .012, minek, .05), cerceve(P, 0, .095, .055, .036, tunc, .10)]
    ust = [p for p in ice(P, .085) if p[1] > .165]; ust = [(.345, .165)] + sorted(ust, key=lambda p: -p[0]) + [(-.345, .165)]
    L += [levha(ust, .03, .012, mine, .09), tel([(-.36, .150, .12), (.36, .150, .12)], .026, altin), levha(don([(-.27, -.20), (.27, -.20), (.33, .16), (.155, .02), (0, .27), (-.155, .02), (-.33, .16)], 0, .33, 0, .275), .01, .012, altin, .135)]
    D = ice(P, .046); L += [top(x, y, .185, .028, altin, .7) for x, y in ((-.37, .37), (.37, .37), (-.385, -.02), (.385, -.02), (-.245, -.31), (.245, -.31))]
    L += [levha([(0, .74), (.085, .52), (.055, .43), (-.055, .43), (-.085, .52)], .03, .026, altin, .11)]
    bas('rozet', L, 1.04, 1.40, ppm=112, capa=(.52, .80))
    # Seçili ordunun çerçevesi: kalkanın arkasından taşan defne ve ışın
    L = []
    for s in (1, -1):
        for i in range(9):
            t = i / 8; a = math.radians(-78 + t * 148); x, y = .60 * math.cos(a) * s, .60 * math.sin(a) - .04; b = a + math.pi / 2 if s > 0 else math.pi - a - math.pi / 2
            for u in (.55, -.35): L.append(levha(don(egri([(.155, 0, 1), (.02, .058), (-.10, 0, 1), (.02, -.058)], 5), b - u * s, 1, x, y), .012, .020, altin, .05 + .01 * (i % 2), coz=2))
        L.append(tel([(.60 * math.cos(math.radians(-84 + k * 9)) * s, .60 * math.sin(math.radians(-84 + k * 9)) - .04, .04) for k in range(18)], .020, tunc))
    bas('rozet_def', L, 1.68, 1.50, ppm=96, capa=(.84, .78))
    # Yürüyüş yönü
    D = [(-.16, .27), (.26, 0), (-.16, -.27), (-.03, 0)]
    bas('rozet_ok', [levha(ice(D, -.028), .02, .016, demir, .02), levha(ice(D, .018), .03, .030, altin, .06)], .62, .72, ppm=84, capa=(.25, .36))
    # Birlik rengi: kalkanın altından sarkan şerit
    P = egri([(-.46, .02), (0, -.10), (.46, .02), (.62, .06, 1), (.52, -.07, 1), (.62, -.19, 1), (.40, -.18), (0, -.30), (-.40, -.18), (-.62, -.19, 1), (-.52, -.07, 1), (-.62, .06, 1)], 6)
    bas('rozet_ser', [levha(ice(P, -.02), .02, .012, demir, .0), levha(ice(P, .008), .02, .016, bez, .03), cerceve(P, .012, .042, .01, .010, sirma, .055)], 1.36, .52, ppm=84, capa=(.68, .20))
    # Kurt sürüsü: sivri demir baklava, üstünde kurt başı, gözleri kor
    P = egri([(0, .62, 1), (.20, .30), (.56, 0, 1), (.20, -.30), (0, -.62, 1), (-.20, -.30), (-.56, 0, 1), (-.20, .30)], 7)
    k = ayna([(0, .13), (.085, .16), (.215, .37), (.255, .13), (.315, .02), (.215, -.055), (.175, -.075), (.115, -.215), (.050, -.30), (0, -.315)])
    L = [levha(ice(P, -.015), .03, .02, demir, .02), levha(P, .03, .016, deri, .05), cerceve(P, 0, .075, .045, .028, demir, .09), levha(k, .03, .034, fildisi, .12), levha(ayna([(0, -.235), (.055, -.225), (.03, -.285), (0, -.295)]), .01, .012, koyu, .19)]
    for s in (1, -1): L += [levha([(s * p[0], p[1]) for p in ((.050, .000), (.150, .060), (.140, .005))], .008, .008, kor, .186), levha([(s * p[0], p[1]) for p in ((.150, .200), (.205, .285), (.218, .170))], .006, .008, koyu, .18), top(s * .47, 0, .15, .034, celik, .7)]
    L += [top(0, .52, .15, .034, celik, .7), top(0, -.52, .15, .034, celik, .7)]
    bas('rozet_kurt', L, 1.24, 1.36, ppm=100)

    font = bpy.data.fonts.load(os.path.join(os.path.dirname(bpy.app.binary_path), '.'.join(map(str, bpy.app.version[:2])), 'datafiles', 'fonts', 'Inter.woff2'))
    say = []
    def rakam(i):
        while say: bpy.data.objects.remove(say.pop(), do_unlink=True)
        for m, of, ka, be, z in ((koyu, .080, .02, .014, .02), (fildisi, .030, .035, .020, .07)):
            c = bpy.data.curves.new('r', 'FONT'); c.font = font; c.body = str(i); c.align_x, c.align_y = 'CENTER', 'CENTER'; c.size = .74; c.offset = of; c.extrude = ka; c.bevel_depth = be; c.bevel_resolution = 2
            say.append(ekle('r', c, m, z))
    bas('rakam', [], .56, .72, ppm=84, kare=10, hazirla=rakam)


# ---------------------------------------------------------------- seçim kutusu köşesi

def kose():
    P = [(0, 0), (.62, 0), (.52, -.13), (.17, -.15), (.15, -.17), (.13, -.52), (0, -.62)]
    L = [levha(ice(P, -.02), .02, .016, demir, .02), levha(ice(P, .02), .03, .028, tunc, .06), levha([(.05, -.05), (.44, -.05), (.40, -.085), (.12, -.10), (.10, -.12), (.085, -.40), (.05, -.44)], .01, .010, altin, .125), top(.105, -.105, .125, .048, altin, .7)]
    bas('kose', L, .78, .78, ppm=84, capa=(.06, .06))
    # Kutunun kenarı: üç kollu burma halat, yarım metresi bir döşeme (uçları birbirine oturur)
    L = []
    for k in range(3): L.append(tel([(x, .042 * math.cos(math.tau * (x / .5 + k / 3)), .06 + .042 * math.sin(math.tau * (x / .5 + k / 3))) for x in (-.10 + i * .0125 for i in range(57))], .046, halat_))
    bas('halat', L, .50, .22, ppm=128, capa=(0, .11))


for f in (damga, simgeler, cephe, oklar, yon, halka, halka_b, muhur, yasak, capraz, sancaklar, yer, rozetler, kose): f()
