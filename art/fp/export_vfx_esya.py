# Yetenek eşyaları → client/assets/fp/vfx_esya.kfp + vfx_esya_base|nrm|orm|maske.webp (hepsi tek atlasta: tek çizim çağrısı)
#   blender -b --factory-startup -P art/fp/export_vfx_esya.py [-- adim=bak|hepsi] [boy=2048] [yalniz=kalkan,uc] [cikti=klasör]
#   adim=bak   yalnız yüksek ayrıntılı modelleri çizer (art/_tmp/gosteri/goz_model_<ad>.jpg): pişirmeden önce gözle bakmak için
#
# Her parça iki kez kurulur: aynı işlevle sık (gerçek ayrıntı, malzeme) ve seyrek (oyun ağı). Sık olan seyreğin dokusuna pişer.
# Oyun ölçüsü: 1 m = askerin boyu (gerçekte ~1,75 m; malzeme deseni M.OLCEK ile gerçek boyda kalır).
# Eksen: Blender'da önü -Y; pakette x sağ, y yukarı, z öne (üç boyutlu istemci).
#   <ad>.pos i2×3 (ext) · .nrm i1×3 · .uv u2×2 · .ek u1×4 (rüzgâr payı, boydaki yeri, kalkan mı, 0) · .idx u2
#   maske: kırmızı = takım rengi (taban orada nötr gridir, GRI ile çarpılmış), yeşil = kızaran yer (kor yarığı, tunç kenar, damga)
import bpy, bmesh, math, os, sys, time
import numpy as np
from mathutils import Matrix, Vector, noise
BURA = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.dirname(os.path.dirname(BURA)); sys.path.insert(0, os.path.join(KOK, 'art', 'gorsel'))
import malzeme as M, pisir as PS, onizle as O
A = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:]) if '--' in sys.argv else {}
BOY = int(A.get('boy', 2048)); ADIM = A.get('adim', 'hepsi'); CIK = A.get('cikti') or os.path.join(KOK, 'client', 'assets', 'fp'); YALNIZ = A['yalniz'].split(',') if 'yalniz' in A else None
M.OLCEK = 1.75; GRI = .55; pi = math.pi
ALTIN, KOYU, DEMIR = (.74, .43, .125), (.045, .030, .016), (.36, .355, .35)
ESYA = {}          # ad → [(sık nesne, seyrek nesne)…]; pay ve ek bilgi
BILGI = {}
bpy.ops.wm.read_factory_settings(use_empty=True); KOL = bpy.data.collections.new('esya'); bpy.context.scene.collection.children.link(KOL); t0 = time.time()


# ================================================================ kurucular
def _nesne(ad, V, F, UV, sik):
    me = bpy.data.meshes.new(ad); me.from_pydata([tuple(map(float, v)) for v in V], [], F); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update()
    o = bpy.data.objects.new(ad, me); KOL.objects.link(o); o['uv'] = 1
    if not sik:
        lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(UV, np.float32)[lv].ravel())
    return o, np.asarray(UV, np.float32)


def izgara(ad, fn, nu, nv, olc, sil=None, sik=True):
    """fn(u, v) → nokta. olc: (u boyu, v boyu) metre. sil(u, v) → o göz açık kalır"""
    V = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]; UV = [(i / nu * olc[0], j / nv * olc[1]) for j in range(nv + 1) for i in range(nu + 1)]; F = []
    for j in range(nv):
        for i in range(nu):
            if sil and sil((i + .5) / nu, (j + .5) / nv): continue
            a = j * (nu + 1) + i; F.append((a, a + 1, a + nu + 2, a + nu + 1))
    return _nesne(ad, V, F, UV, sik)


def donel(ad, prof, n, sik=True, sx=1.0, sy=1.0, M4=None, yumusak=1):
    """prof: [(yarıçap, z)…] z ekseninde"""
    P = np.array(prof, float)
    if yumusak > 1:
        t = np.arange(len(P)); s = np.linspace(0, len(P) - 1, (len(P) - 1) * yumusak + 1); P = np.c_[np.interp(s, t, P[:, 0]), np.interp(s, t, P[:, 1])]
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; cev = 2 * pi * max(.004, float(P[:, 0].mean())); m = M4 or Matrix(); V, UV, F = [], [], []
    for (r, z), l in zip(P, L):
        for i in range(n + 1): a = i / n * 2 * pi; V.append(m @ Vector((r * math.cos(a) * sx, r * math.sin(a) * sy, z))); UV.append((i / n * cev, l))
    for j in range(len(P) - 1):
        for i in range(n):
            a = j * (n + 1) + i; q = (a, a + 1, a + n + 2, a + n + 1)
            if P[j, 0] < 1e-6: q = (a, a + n + 2, a + n + 1)
            elif P[j + 1, 0] < 1e-6: q = (a, a + 1, a + n + 1)
            F.append(q if P[-1, 1] >= P[0, 1] else q[::-1])          # yüz hep dışa bakar
    return _nesne(ad, V, F, UV, sik)


def boru(ad, nokta, r, n, alt=1, sik=True, kapali=False, bic=None):
    """Noktalardan geçen boru. kapali: halka. bic(a) → yarıçap çarpanı (köşeli kesit)"""
    P = np.array(nokta, float); R = np.broadcast_to(np.asarray(r, float), len(P)); m = len(P); Q, S = [], []
    for i in range(m if kapali else m - 1):
        g = lambda k: P[k % m] if kapali else P[max(0, min(m - 1, k))]
        p0, p1, p2, p3 = g(i - 1), g(i), g(i + 1), g(i + 2)
        for k in range(alt): t = k / alt; Q.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)); S.append(R[i] * (1 - t) + R[(i + 1) % m] * t)
    Q.append(P[0] if kapali else P[-1]); S.append(R[0] if kapali else R[-1]); Q = [Vector(q) for q in Q]; N = len(Q); V, UV, F, yol, up = [], [], [], 0.0, None
    for i, q in enumerate(Q):
        a_, b_ = (Q[(i + 1) % (N - 1)], Q[(i - 1) % (N - 1)]) if kapali else (Q[min(i + 1, N - 1)], Q[max(i - 1, 0)])
        t = (a_ - b_).normalized()
        if up is None: up = Vector((0, 1, 0)) if abs(t.y) < .8 else Vector((0, 0, 1))
        a = up.cross(t).normalized(); b = t.cross(a); up = b if not kapali else up
        if i: yol += (q - Q[i - 1]).length
        for k in range(n + 1): w = k / n * 2 * pi; c = S[i] * (bic(w) if bic else 1); V.append(q + (a * math.cos(w) + b * math.sin(w)) * c); UV.append((k / n * 2 * pi * S[i], yol))
    for i in range(N - 1):
        for k in range(n): a = i * (n + 1) + k; F.append((a, a + 1, a + n + 2, a + n + 1))
    return _nesne(ad, V, F, UV, sik)


def kutu(ad, olc, M4, sik=True, pah=.005, bol=5):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector([a * b for a, b in zip(v.co, olc)])
    if sik: bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(pah, min(olc) * .3), segments=3, profile=.6, affect='EDGES')
    bm.transform(M4); V = [v.co[:] for v in bm.verts]; bm.verts.index_update(); F = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    if sik: return _nesne(ad, V, F, np.zeros((len(V), 2)), True)
    # seyrek: her yüz ayrı ada
    W, UV, G = [], [], []; B = Matrix.Identity(3)
    for f in F:
        P = [Vector(V[i]) for i in f]; u = (P[1] - P[0]).normalized(); n = (P[1] - P[0]).cross(P[2] - P[0]).normalized(); w = n.cross(u); G.append(tuple(range(len(W), len(W) + 4)))
        for p in P: W.append(p); UV.append(((p - P[0]).dot(u), (p - P[0]).dot(w)))
    return _nesne(ad, W, G, UV, False)


def giy(o_uv, ad, renk=None, isi=0.0, takim=None, **k):
    """Sık nesneye malzeme. isi: sayı ya da köşe dizisi (kızaran pay). takim: köşe başına takım rengi mi (bool) → renk katmanına nötr gri yazılır"""
    o, uv = o_uv; me = o.data; duz = np.ptp(uv, 0).max() < 1e-9
    if takim is not None:
        C = np.array(renk, float) if hasattr(renk[0], '__len__') else np.repeat(np.array(renk, float)[None], len(me.vertices), 0); T = np.broadcast_to(np.asarray(takim, bool), len(me.vertices)); C = C.copy(); C[T] = GRI * (C[T].max(1, keepdims=True) if hasattr(renk[0], '__len__') and C[T].max() > .02 else 1.0)
        me.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); me.attributes.new('takim', 'FLOAT', 'POINT').data.foreach_set('value', T.astype(np.float32)); k['renk_ozn'] = 'boya'; renk = None
    M.giydir(o, ad, renk, uv=None if duz else uv * M.OLCEK, **k); me.attributes.new('isi', 'FLOAT', 'POINT').data.foreach_set('value', np.broadcast_to(np.asarray(isi, np.float32), len(me.vertices)).astype(np.float32)); return o


def birles(L, ad):
    """Nesneleri tek ağda birleştirir, çakışık köşeleri kaynatır, keskin kenarı işaretler (sık model)"""
    if len(L) > 1:
        with bpy.context.temp_override(active_object=L[0], object=L[0], selected_objects=L, selected_editable_objects=L): bpy.ops.object.join()
    o = L[0]; o.name = ad; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bm.to_mesh(o.data); bm.free(); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.data.set_sharp_from_angle(angle=math.radians(48)); return o


def yonler(o, aci=64):
    """Seyrek ağın köşe yönleri: aynı yerdeki, birbirine aci dereceden yakın yüzlerin alan ağırlıklı ortalaması (dikişte kırılmaz)"""
    me = o.data; me.calc_loop_triangles(); n = len(me.polygons); N = np.empty(n * 3, np.float32); me.polygons.foreach_get('normal', N); N = N.reshape(-1, 3); al = np.empty(n, np.float32); me.polygons.foreach_get('area', al)
    P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); K = {}; c = math.cos(math.radians(aci)); R = np.zeros((len(me.loops), 3))
    for p in me.polygons:
        for v in p.vertices: K.setdefault(tuple(np.round(P[v] * 20000).astype(int)), []).append(p.index)
    for p in me.polygons:
        for li, v in zip(p.loop_indices, p.vertices): j = [q for q in K[tuple(np.round(P[v] * 20000).astype(int))] if N[q] @ N[p.index] > c]; m = (N[j] * al[j][:, None]).sum(0); R[li] = m / max(1e-9, np.linalg.norm(m))
    me.normals_split_custom_set([tuple(x) for x in R]); return o


def sadelestir(o, hedef, ad):
    """Taş ve toprak: sık ağın sadeleşmişi, akıllı açılım"""
    d = o.copy(); d.data = o.data.copy(); d.name = ad; KOL.objects.link(d)
    for k in [a.name for a in d.data.attributes if not a.is_required and not a.is_internal]:
        if k in d.data.attributes: d.data.attributes.remove(d.data.attributes[k])
    d.data.materials.clear(); m = d.modifiers.new('d', 'DECIMATE'); m.ratio = hedef / len(d.data.polygons) / (2 if len(d.data.polygons[0].vertices) == 4 else 1); m.use_collapse_triangulate = True; PS._sec([d], d); bpy.ops.object.modifier_apply(modifier='d')
    d.data.uv_layers.new(name='UVMap'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=.4, correct_aspect=True, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    me = d.data; me.calc_loop_triangles(); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2); L = np.array([t.loops for t in me.loop_triangles]); a = (np.abs(np.cross(U[L[:, 1]] - U[L[:, 0]], U[L[:, 2]] - U[L[:, 0]])) / 2).sum(); al = sum(p.area for p in me.polygons)
    U *= math.sqrt(al / max(a, 1e-9)); me.uv_layers[0].data.foreach_set('uv', U.ravel()); return d


def parca(es, sik, seyrek, yogun=1.0):
    """sik: malzemesi giydirilmiş nesneler; seyrek: (nesne, uv) ya da nesneler"""
    S = birles([s for s in sik], f'{es}_s{len(ESYA.setdefault(es, []))}'); L = [s[0] if isinstance(s, tuple) else s for s in (seyrek if isinstance(seyrek, list) else [seyrek])]
    if len(L) > 1:
        with bpy.context.temp_override(active_object=L[0], object=L[0], selected_objects=L, selected_editable_objects=L): bpy.ops.object.join()
    if yogun != 1: u = L[0].data.uv_layers[0].data; q = np.empty(len(u) * 2, np.float32); u.foreach_get('uv', q); u.foreach_set('uv', q * yogun)
    ESYA[es].append((S, L[0]))


iki = lambda f, *sik: (f(True), f(False))
def kaydir(o, v): o.data.transform(Matrix.Translation(v)); return o
koseler = lambda o: np.array([v.co[:] for v in o.data.vertices])
yum = lambda a, b, x: np.clip((np.asarray(x) - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((np.asarray(x) - a) / (b - a), 0, 1))


def kule(x, z, s=1.0):
    """Kule arması: (altın, koyu); merkez 0, yaklaşık .20 m × s (askerlerin kalkanındaki armanın aynısı)"""
    x, z = np.abs(x) / s, z / s; g = (x < .042 + .010 * np.clip((-.05 - z) / .05, 0, 1)) & (z > -.100) & (z < .045); m = (x < .060) & (z > .038) & (z < .070); d = (z >= .066) & (z < .094) & ((x < .013) | ((x > .034) & (x < .060)))
    k = (x < .015) & (z > -.100) & (z < -.055) | (np.hypot(x, z + .055) < .015); o = (x < .0055) & (z > -.005) & (z < .030); return (g | m | d) & ~(k | o), k | o


# ================================================================ kalkanlar
def kalkan(es, W, H, BOM, SIRT, arma_z, arma_s, gobek_z, gobek_r, mazgal=0, tutamak=True):
    """Büyük duvar kalkanı: önü takım rengi boyalı, kabartma altın kuleli, dövme çelik bantlı ve perçinli; dış kenarı tunç boru (kalan süre ışığı);
    arkası (oyuncu komutanın kalkanlarını hep buradan görür) beş tahta; üstünde takım rengi boyalı ve altın kuleli alınlık, kenarında takım rengi şerit,
    demir köşebent, iki kuşak, dikişli kol yastığı, tokalı deri kayış, demir payanda"""
    w = lambda v: W * (.90 + .10 * v)
    def xz(u, v): x = (2 * u - 1) * w(v); q = abs(x) / W; z0, z1 = .055 * q ** 2.4, H - .070 * q ** 2.2; return x, z0 + (z1 - z0) * v
    def on(x): return -(BOM * (1 - (x / W) ** 2) + SIRT * math.exp(-(x / (W * .20)) ** 4))
    def yuz(o_): return lambda u, v: (xz(u, v)[0], on(xz(u, v)[0]) + o_, xz(u, v)[1])
    kenar = lambda u, v: min(min(u, 1 - u) * 2 * W, min(v, 1 - v) * H)
    b1, b2, b3 = .036 * H, .046 * H, .060 * H          # çelik bandın içi, altın çizginin başı ve sonu
    S = []
    o = izgara('yuz', yuz(0), 180, 260, (2 * W, H)); P = koseler(o[0]); dil = ((P[:, 0] > 0) ^ (P[:, 2] > gobek_z + (arma_z - gobek_z) * .50)); C_ = np.full((len(P), 3), 1.0); C_[dil] = .50; S.append(giy(o, 'boya', C_, takim=True, asinma=.55, kir=.26))
    o = izgara('bant', yuz(-.0075), 150, 220, (2 * W, H), sil=lambda u, v: kenar(u, v) > b1); S.append(giy(o, 'celik', asinma=.5, kir=.22))
    o = izgara('altin', yuz(-.0050), 260, 360, (2 * W, H), sil=lambda u, v: not b2 < kenar(u, v) < b3); S.append(giy(o, 'pirinc', ALTIN, asinma=.3, kir=.18))
    ayak = .15 * H; f_ = lambda u, v: (lambda x: (x, on(x) - .0095, .055 * (abs(x) / W) ** 2.4 + (ayak - .024 * abs(math.sin(u * 4 * pi)) ** .7 - .055 * (abs(x) / W) ** 2.4) * v))((2 * u - 1) * w(.08)); o = izgara('ayak', f_, 260, 60, (2 * W, ayak)); m = o[0].modifiers.new('k', 'SOLIDIFY'); m.thickness = .005; m.offset = -1; PS._sec([o[0]], o[0]); bpy.ops.object.modifier_apply(modifier='k'); S.append(giy((o[0], np.zeros((len(o[0].data.vertices), 2))), 'celik', DEMIR, asinma=.6, kir=.34))
    # kabartma arma: kendi ince ızgarasında
    hy, hx = .108 * arma_s, .066 * arma_s; gm = lambda u, v: ((2 * u - 1) * hx, -hy + 2 * hy * v)
    def arma(o_, k): return izgara('arma' + str(k), lambda u, v: (gm(u, v)[0], on(gm(u, v)[0]) + o_ - (.0035 * abs(math.sin(gm(u, v)[1] * 90 / arma_s * 1.2)) ** .4 if k == 0 else 0), arma_z + gm(u, v)[1]), 190, 300, (2 * hx, 2 * hy), sil=lambda u, v: not kule(*gm(u, v), arma_s)[k])
    o = arma(-.0100, 0); m = o[0].modifiers.new('k', 'SOLIDIFY'); m.thickness = .012; m.offset = -1; PS._sec([o[0]], o[0]); bpy.ops.object.modifier_apply(modifier='k'); S.append(giy((o[0], np.zeros((len(o[0].data.vertices), 2))), 'pirinc', ALTIN, asinma=.45, kir=.20))
    S.append(giy(arma(-.0020, 1), 'boya', KOYU, asinma=.2, kir=.3))
    # perçinler: bant boyunca eşit aralık
    cev = [(u, 0) for u in np.linspace(.10, .90, 5)] + [(1, v) for v in np.linspace(.09, .93, 9)] + [(u, 1) for u in np.linspace(.90, .10, 5)] + [(0, v) for v in np.linspace(.93, .09, 9)]
    pay_u, pay_v = b1 * .5 / (2 * W), b1 * .5 / H
    for i, (u, v) in enumerate(cev):
        u, v = min(max(u, pay_u), 1 - pay_u), min(max(v, pay_v), 1 - pay_v); x, z = xz(u, v); S.append(giy(donel(f'pc{i}', [(0, .0075), (.0045, .0066), (.0078, .0038), (.0092, 0)], 18, M4=Matrix.Translation((x, on(x) - .0075, z)) @ Matrix.Rotation(pi / 2, 4, 'X'), yumusak=3), 'pirinc' if i % 2 else 'celik', asinma=.4))
    # arka: tahtalar
    ka = .012; n = 5
    for i in range(n):
        x0, x1 = (i / n * 2 - 1) * W * .985 + .0022, ((i + 1) / n * 2 - 1) * W * .985 - .0022
        def tahta(u, v, x0=x0, x1=x1):
            a = u * 4; q = a % 1; e = .10; k = int(a) % 4; r = (.5 - .5 * math.cos(q * pi)) if k in (1, 3) else q; X = [x0 + (x1 - x0) * q, x1, x1 - (x1 - x0) * q, x0][k]; Y = [0, r * .015, .015, .015 - r * .015][k]
            x = X * (.90 + .10 * v); qq = abs(x) / W; z0, z1 = .055 * qq ** 2.4 + .008, H - .070 * qq ** 2.2 - .008; return x, on(x) + ka + Y, z0 + (z1 - z0) * v
        S.append(giy(izgara(f'th{i}', tahta, 48, 90, (.26, H)), 'ahsap', (.21, .125, .064), asinma=.45, kir=.30, tohum=i))
    # arka boya: üst kuşağın yukarısı alınlık, geri kalanda kenar şeridi. Tahta aralarında kesilir: boya tahtanın üstündedir
    sirt_ = ka + .015; aln = .745 * H; e1, e2, e3 = .008, .062 * H, .071 * H
    def ark(o_): return lambda u, v: (xz(1 - u, v)[0], on(xz(1 - u, v)[0]) + sirt_ + o_, xz(1 - u, v)[1])
    def aralik(u, v): x = xz(1 - u, v)[0] / (.90 + .10 * v) / (W * .985); return min(abs(x - (i / n * 2 - 1)) for i in range(1, n)) * W < .0035
    boyali = lambda u, v: kenar(u, v) > e1 and (kenar(u, v) < e2 or v * H > aln) and not aralik(u, v)
    o = izgara('ark_b', ark(.0012), 230, 320, (2 * W, H), sil=lambda u, v: not boyali(u, v)); P = koseler(o[0]); C_ = np.full((len(P), 3), 1.0); C_[(np.abs(P[:, 0]) < W * .60) & (P[:, 2] > aln)] = .42; S.append(giy(o, 'boya', C_, takim=True, asinma=.42, kir=.24))
    cizgi = lambda u, v: (e2 < kenar(u, v) < e3 and v * H < aln) or (aln - .009 * H < v * H < aln and kenar(u, v) > e1)
    o = izgara('ark_a', ark(.0024), 260, 380, (2 * W, H), sil=lambda u, v: not cizgi(u, v)); S.append(giy(o, 'pirinc', ALTIN, asinma=.35, kir=.2))
    s2 = .92 * H / 1.30; hy2, hx2 = .108 * s2, .066 * s2; z2 = .840 * H; g2 = lambda u, v: ((1 - 2 * u) * hx2, -hy2 + 2 * hy2 * v)
    o = izgara('ark_k', lambda u, v: (g2(u, v)[0], on(g2(u, v)[0]) + sirt_ + .0085 + .0025 * abs(math.sin(g2(u, v)[1] * 108 / s2)) ** .4, z2 + g2(u, v)[1]), 150, 240, (2 * hx2, 2 * hy2), sil=lambda u, v: not kule(*g2(u, v), s2)[0]); m = o[0].modifiers.new('k', 'SOLIDIFY'); m.thickness = .010; m.offset = -1; PS._sec([o[0]], o[0]); bpy.ops.object.modifier_apply(modifier='k'); S.append(giy((o[0], np.zeros((len(o[0].data.vertices), 2))), 'pirinc', ALTIN, asinma=.45, kir=.2))
    for i, sx in enumerate((-1, 1)):          # alt köşede dövme demir köşebent
        kb = .20 * H; kf = lambda u, v, sx=sx: (lambda x, z: (x, on(x) + sirt_ + .0060, z))(sx * (W * .885 - kb * (u if sx > 0 else 1 - u)), .062 * H + kb * v)
        kes = lambda u, v, sx=sx: (lambda a, b_: not (a < .30 or b_ < .30) or a + b_ > 1.02 - .06 * math.sin(a * 9))((u if sx > 0 else 1 - u), v)
        o = izgara(f'kos{i}', kf, 90, 90, (kb, kb), sil=kes); m = o[0].modifiers.new('k', 'SOLIDIFY'); m.thickness = .006; m.offset = -1; PS._sec([o[0]], o[0]); bpy.ops.object.modifier_apply(modifier='k'); S.append(giy((o[0], np.zeros((len(o[0].data.vertices), 2))), 'celik', DEMIR, asinma=.6, kir=.3))
        for j, (a, b_) in enumerate(((.15, .15), (.15, .70), (.70, .15))): x, _, zz = kf(a if sx > 0 else 1 - a, b_); S.append(giy(donel(f'kv{i}{j}', [(0, .0075), (.006, .006), (.010, 0)], 16, M4=Matrix.Translation((x, on(x) + sirt_ + .006, zz)) @ Matrix.Rotation(-pi / 2, 4, 'X'), yumusak=3), 'pirinc', ALTIN))
    kenar_s = lambda u, v, o_: (xz(u, v)[0], on(xz(u, v)[0]) + o_, xz(u, v)[1])
    # seyrek gövde: ön ızgara (sırt çıkıntısının iki yanında sütun) + arka ızgara
    US = [0, .13, .27, .365, .425, .5, .575, .635, .73, .87, 1]; VS = [0, .16, .5, .82, 1]
    def seyrek(ad, us, vs, o_, ters):
        V = [kenar_s(u, v, o_) for v in vs for u in us]; UV = [((1 - u if ters else u) * 2 * W, v * H) for v in vs for u in us]; nn = len(us); F = []
        for j in range(len(vs) - 1):
            for i in range(nn - 1): a = j * nn + i; F.append((a, a + nn, a + nn + 1, a + 1) if ters else (a, a + 1, a + nn + 1, a + nn))
        return _nesne(ad, V, F, UV, False)
    parca(es, S, [seyrek('on', US, VS, -.006, False), seyrek('arka', [0, .2, .37, .5, .63, .8, 1], [0, .5, 1], ka + .015, True)])
    # dış kenar: tunç boru, kapalı halka. Kalan süre burada kızarır
    def cevre(k): return [kenar_s(u, 0, .006) for u in np.linspace(.5, 1, k[0], endpoint=False)] + [kenar_s(1, v, .006) for v in np.linspace(0, 1, k[1], endpoint=False)] + [kenar_s(u, 1, .006) for u in np.linspace(1, 0, k[2], endpoint=False)] + [kenar_s(0, v, .006) for v in np.linspace(1, 0, k[1], endpoint=False)] + [kenar_s(u, 0, .006) for u in np.linspace(0, .5, k[0], endpoint=False)]
    r = .0165 * (H / .98) ** .5; ka_ = (14, 40, 30); C = cevre(ka_)
    o = boru('cember', C, r, 20, 2, kapali=True, bic=lambda a: 1 + .035 * math.cos(6 * a)); S = [giy(o, 'pirinc', ALTIN, isi=1.0, asinma=.5, kir=.16)]
    for i, (u, v) in enumerate([(1, .30), (1, .70), (0, .30), (0, .70), (.5, 1)]):          # boruyu tutan çelik kelepçe
        if u == .5 and mazgal: continue
        p, q = Vector(kenar_s(u, v, .006)), Vector(kenar_s(u, min(1, v + .01) if v < 1 else 1, .006) if u != .5 else kenar_s(.51, 1, .006)); yon = (q - p).normalized(); S.append(giy(boru(f'kel{i}', [p - yon * .022, p - yon * .020, p, p + yon * .020, p + yon * .022], [r * .9, r * 1.28, r * 1.34, r * 1.28, r * .9], 20, 3), 'celik', DEMIR, asinma=.6))
    parca(es, S, boru('cember_', cevre((2, 6, 6)), r * 1.06, 5, 1, sik=False, kapali=True), yogun=.55)
    # göbek: tunç kubbe, çelik halka, kısa diken
    g4 = Matrix.Translation((0, on(0) - .004, gobek_z)) @ Matrix.Rotation(pi / 2, 4, 'X'); R = gobek_r
    prof = [(R * 1.30, 0), (R * 1.30, R * .10), (R * 1.05, R * .16), (R * .98, R * .18), (R * .90, R * .44), (R * .66, R * .72), (R * .36, R * .90), (R * .20, R * .96), (R * .13, R * 1.25), (0, R * 1.62)]
    S = [giy(donel('gobek', prof[3:], 72, M4=g4, yumusak=8), 'pirinc', ALTIN, isi=.55, asinma=.45, kir=.18), giy(donel('gobek_h', prof[:4], 72, M4=g4, yumusak=6), 'celik', asinma=.5, kir=.2)]
    for i in range(8): a = i / 8 * 2 * pi; S.append(giy(donel(f'gp{i}', [(0, .006), (.0045, .005), (.007, 0)], 14, M4=g4 @ Matrix.Translation((math.cos(a) * R * 1.17, math.sin(a) * R * 1.17, R * .13)), yumusak=3), 'celik'))
    parca(es, S, donel('gobek_', [(R * 1.32, -.004), (R * 1.24, R * .15), (R * .92, R * .44), (R * .42, R * .88), (0, R * 1.62)], 10, sik=False, M4=g4))
    # arka kuşaklar, payanda, kulp
    ay = on(0) + ka + .015
    for i, z in enumerate((.27 * H, .70 * H)):
        S, D = [], []
        for sik in (True, False):
            # tahtaların eğrisini izleyen yassı kuşak
            hh, th, xs = .046 * H, .013, W * .90
            def ku(u, v, hh=hh, th=th, z=z, xs=xs):
                a = (1 - u) * 4 % 4; q = a % 1; k = int(a) % 4; Z = [-hh / 2 + hh * q, hh / 2, hh / 2 - hh * q, -hh / 2][k]; Y = [0, q * th, th, th - q * th][k]; x = (2 * v - 1) * xs; return x, on(x) + ka + .015 + Y, z + Z
            o = izgara(f'kusak{i}', ku, *((64, 120) if sik else (4, 6)), ((hh + th) * 2, 2 * xs), sik=sik)
            if sik:
                S.append(giy(o, 'celik', DEMIR, asinma=.6, kir=.34))
                for j, x in enumerate(np.linspace(-xs * .88, xs * .88, 6)): S.append(giy(donel(f'kp{i}{j}', [(0, .008), (.006, .0066), (.0095, 0)], 16, M4=Matrix.Translation((x, on(x) + ka + .015 + th, z)) @ Matrix.Rotation(-pi / 2, 4, 'X') @ Matrix.Scale(1.25, 4), yumusak=3), 'pirinc', ALTIN, asinma=.4))
            else: D.append(o)
        parca(es, S, D)
    if tutamak:
        e_ = .13 * W / .3; yz, yx, zm = .125 * H, e_ * .86, .485 * H          # kol yastığı: takım rengi, baklava dikişli
        def yas(kab, kap):
            def f(u, v):
                x, z = (1 - 2 * u) * yx, (2 * v - 1) * yz; b_ = max(0, 1 - max(abs(x) / yx, abs(z) / yz) ** 6) ** .5; d = min(abs(math.sin((x + z) * 46 / H)), abs(math.sin((x - z) * 46 / H))) ** .55
                return x, on(x) + sirt_ - .002 + kab * b_ * (.62 + .38 * d if kap else .92), zm + z
            return f
        o = izgara('yastik', yas(.030, True), 170, 170, (2 * yx, 2 * yz)); P = koseler(o[0]); q = np.maximum(np.abs(P[:, 0]) / yx, np.abs(P[:, 2] - zm) / yz); C_ = np.full((len(P), 3), .85); T_ = q < .86; C_[~T_] = (.10, .045, .020)
        parca(es, [giy(o, 'boya', C_, takim=T_, asinma=.10, kir=.22)], izgara('yastik_', yas(.030, False), 4, 4, (2 * yx, 2 * yz), sik=False))
        yassi = lambda a: 1 + 1.5 * math.cos(a) ** 2
        for i, z in enumerate((.42 * H, .55 * H)):          # yassı deri kayış, tunç tokalı
            a0 = on(e_) + ka + .015; L = [(-e_, a0 - .002, z), (-e_ * .84, a0 + .034, z), (0, ay + .052, z + .004), (e_ * .84, a0 + .034, z), (e_, a0 - .002, z)]; S = [giy(boru(f'kulp{i}', L, .0095, 24, 8, bic=yassi), 'deri', (.12, .050, .020), asinma=.6, kir=.2)]
            for sx in (-1, 1):
                x, y = sx * e_ * .70, a0 + .034 + (ay + .018 - a0) * .16 + .0105; tx, tz = .017, .028
                S.append(giy(boru(f'tok{i}{sx}', [(x - tx, y, z - tz), (x + tx, y, z - tz), (x + tx, y, z + tz), (x - tx, y, z + tz)], .0042, 10, 5, kapali=True), 'pirinc', ALTIN, asinma=.5)); S.append(giy(donel(f'tp{i}{sx}', [(0, .006), (.005, .005), (.008, 0)], 14, M4=Matrix.Translation((sx * e_ * .97, a0 + .010, z)) @ Matrix.Rotation(-pi / 2, 4, 'X'), yumusak=3), 'pirinc', ALTIN))
            parca(es, S, boru('kulp_', L, .0112, 6, 1, sik=False, bic=yassi))
    p0, p1 = Vector((0, ay + .012, .70 * H)), Vector((0, ay + .34 * H, .015)); L = [p0, p0.lerp(p1, .33), p0.lerp(p1, .66), p1]
    parca(es, [giy(boru('payanda', L, .0125, 18, 8, bic=lambda a: 1 + .10 * math.cos(4 * a)), 'celik', DEMIR, asinma=.5, kir=.40)], boru('pay_', [p0, p1], .0135, 4, 1, sik=False))
    if mazgal:          # üst kenarda çelik mazgal dişleri, tunç başlıklı
        for i, x in enumerate(np.linspace(-W * .74, W * .74, mazgal)):
            q = abs(x) / W; z = H - .070 * q ** 2.2; m4 = Matrix.Translation((x, on(x) + .010, z + .030)); en = W * .27
            parca(es, [giy(kutu(f'mz{i}', (en, .036, .105), m4, pah=.007), 'celik', asinma=.6, kir=.25), giy(kutu(f'mb{i}', (en * 1.14, .046, .020), Matrix.Translation((0, 0, .058)) @ m4, pah=.006), 'pirinc', ALTIN, isi=.8, asinma=.4)], [kutu('mz_', (en, .036, .105), m4, sik=False), kutu('mb_', (en * 1.14, .046, .020), Matrix.Translation((0, 0, .058)) @ m4, sik=False)])
    BILGI[es] = dict(boy=H, en=2 * W, kalkan=1)


# ================================================================ mızrak uçları, damga
def agiz(L, W, T, k=1.0):
    """Yaprak biçimli dövme ağız: v boy (0 dip, 1 uç), u çevre; kesit elmas, ortada kan oluğu"""
    def fn(u, v):
        a = u * 2 * pi; g = (.34 + .66 * yum(0, .30, v)) * (1 - max(0, (v - .34) / .66) ** 1.75); g = max(float(g), .012); c, s = math.cos(a), math.sin(a); d = 1 / (abs(c) + abs(s)); x = c * d; y = s * d
        ol = .34 * math.exp(-(x / .17) ** 2) * yum(.05, .14, v) * (1 - yum(.60, .78, v)); return x * W / 2 * g, y * T / 2 * (1 - ol) * (.42 + .58 * (1 - v)) * min(1, g * 1.6), v * L
    return fn


def mizrak_ucu(es, L, W, T, sap):
    """Yolun üstünde akan uç: dövme çelik ağız, oluğunda tunç kakma (kızarır), tunç bilezik, kırık sap"""
    f = agiz(L, W, T); S = [giy(izgara('agiz', f, 200, 220, (2 * W, L)), 'celik', asinma=.7, kir=.16)]
    for s in (-1, 1):          # kakma: oluğun içinde, iki yüzde
        def kak(u, v, s=s): x = (2 * u - 1) * .16 * (1 - .55 * v); vv = .07 + .62 * v; p = f((math.acos(max(-1, min(1, x))) / (2 * pi)) if s > 0 else 1 - math.acos(max(-1, min(1, x))) / (2 * pi), vv); return p[0], p[1] + s * .0035, p[2]
        o = izgara(f'kak{s}', kak, 24, 120, (.05, .62 * L)); o[0].data.flip_normals() if s > 0 else None; S.append(giy(o, 'pirinc', ALTIN, isi=1.0, asinma=.25, kir=.1))
    parca(es, S, izgara('agiz_', f, 4, 6, (2 * W, L), sik=False))
    pr = [(T * .62, -.085), (T * .66, -.030), (T * .86, -.022), (T * .92, -.008), (T * .84, .006), (T * .60, .014), (T * .34, .060)]
    parca(es, [giy(donel('bilezik', pr[1:], 48, yumusak=6), 'pirinc', ALTIN, isi=.5, asinma=.5), giy(donel('kov', [(T * .52, -sap), (T * .60, -.028)], 40, yumusak=12), 'celik', DEMIR, asinma=.5)], donel('bil_', [(T * .54, -sap), (T * .66, -.030), (T * .94, -.008), (T * .34, .060)], 6, sik=False))
    BILGI[es] = dict(boy=L)


def cavus(es, G, B, en, kal):
    """Hücum oku: kalın dövme demir V. Ortasında kor akan derin oluk, iki yanında krallık mınası, kenarlarında tunç şerit ve çivi. Yerde yatar: uç -Y'ye bakar"""
    def orta(x): return -B * (1 - (abs(x) / G)) + .06 * (abs(x) / G) ** 2
    def gen(q): return en * (1 - .34 * q ** 1.4) * math.sqrt(max(0, 1 - q ** 14))
    SIK = [(-1, 0), (-.95, .72), (-.86, .90), (-.34, 1), (-.26, .52), (.26, .52), (.34, 1), (.86, .90), (.95, .72), (1, 0), (-1, 0)]; SEYREK = [(-1, 0), (-.80, .97), (.80, .97), (1, 0), (-1, 0)]
    def kesit(K):          # v kol boyunca (x), u kesit çevresi: arka kenardan sırtın üstünden öne, tabandan geri
        def fn(u, v):
            x = (2 * v - 1) * G; q = abs(x) / G; g = gen(q); a = u * (len(K) - 1); k = min(len(K) - 2, int(a)); t = a - k
            return x, orta(x) + (K[k][0] * (1 - t) + K[k + 1][0] * t) * g, (K[k][1] * (1 - t) + K[k + 1][1] * t) * kal * (1 - .40 * q ** 2.5)
        return fn
    fn = kesit(SIK); olc = (en * 3, 2 * math.hypot(G, B)); o = izgara('kol', lambda u, v: fn(1 - u, v), 150, 300, olc); P = koseler(o[0]); q = np.abs(P[:, 0]) / G; gg = np.array([max(1e-4, gen(x)) for x in np.minimum(q, .9999)]); w = np.abs(P[:, 1] - np.array([orta(x) for x in P[:, 0]])) / gg; ust = P[:, 2] > kal * .25
    n1, n2 = _gur(P, 16, 3, 2.0), _gur(P, 38, 3, 7.0); P[:, 2] += (n1 * .0035 + n2 * .0016) * ust; P[:, 1] += n1 * .003; o[0].data.vertices.foreach_set('co', P.astype(np.float32).ravel())
    isi = (1 - yum(.24, .34, w)) * ust * np.clip(.80 + n1 * .8, .35, 1); S = [giy(o, 'demir', isi=isi, asinma=.35, kir=.12)]
    for s in (-1, 1):          # krallık mınası: oluğun iki yanında boyalı kakma
        def mina(u, v, s=s): x = (2 * v - 1) * G * .925; q = abs(x) / G; k = .43 + .28 * u; return x, orta(x) + s * k * gen(q), kal * (1 - .40 * q ** 2.5) * (1.0 - .11 * max(0, (k - .34) / .52)) + .0045 * math.sin(pi * u) ** .3
        m_ = izgara(f'mina{s}', (lambda u, v, f=mina: f(1 - u, v)) if s < 0 else mina, 10, 240, (.05, 1.3)); S.append(giy(m_, 'boya', (.8, .8, .8), takim=True, asinma=.22, kir=.15))
    for s in (-1, 1): S.append(giy(boru(f'serit{s}', [(x, orta(x) + s * .80 * gen(abs(x) / G), kal * .955 * (1 - .40 * (abs(x) / G) ** 2.5)) for x in np.linspace(-G * .955, G * .955, 61)], .0125, 12, 2), 'pirinc', ALTIN, asinma=.3, kir=.25))
    for i, x in enumerate((-.86, -.52, -.18, .18, .52, .86)):
        for s in (-1, 1): X = x * G; S.append(giy(donel(f'cv{i}{s}', [(0, .010), (.008, .007), (.012, -.004)], 16, M4=Matrix.Translation((X, orta(X) + s * .56 * gen(abs(x)), kal * .97 * (1 - .40 * abs(x) ** 2.5))), yumusak=4), 'pirinc', ALTIN))
    fs = kesit(SEYREK); dv = lambda v: float(np.interp(v, np.linspace(0, 1, 9), (0, .015, .07, .28, .5, .72, .93, .985, 1)))
    parca(es, S, izgara('kol_', lambda u, v: fs(1 - u, dv(v)), 4, 8, olc, sik=False)); BILGI[es] = dict(boy=B)


def damga(es, G, H, T):
    """Hedef damgası: kalın dövme demir levha, altı sivri. Kabarık çerçevenin içi oyuk: dibi közlenmiş, çatlaklarından kor sızar; üstünde çapraz iki kızgın mızrak durur"""
    ust, alt = H * .42, -H * .58
    def yari(t): return G / 2 * (.84 + .16 * math.sin(min(1, t / .30) * pi / 2)) * max(0, 1 - max(0, (t - .36) / .64) ** 1.55) + .0012
    def fn(u, v): a = u * 2 * pi; c, s = math.cos(a), math.sin(a); w = yari(v); return w * math.copysign(abs(c) ** .50, c), T / 2 * math.copysign(abs(s) ** .34, s) * min(1, w / (G * .10)), ust + (alt - ust) * v
    o = izgara('levha', lambda u, v: fn(1 - u, v), 260, 260, (2 * G, H)); P = koseler(o[0]); t = (ust - P[:, 2]) / H; w = np.array([yari(x) for x in t]); egim = np.sqrt(1 + (np.gradient(np.array([yari(x) for x in np.linspace(0, 1, 400)]), H / 399)[np.clip((t * 399).astype(int), 0, 399)]) ** 2)
    yuz = yum(.80, .97, np.abs(P[:, 1]) / (T / 2)); d = np.minimum((w - np.abs(P[:, 0])) / egim, ust - P[:, 2]); ic = yum(.034, .046, d) * yuz
    n1, n2 = _gur(P, 9, 3, 4.0), _gur(P, 30, 3, 9.0); cat = (1 - yum(.018, .075, np.minimum(np.abs(_gur(P, 7.5, 2, 1.7)), np.abs(_gur(P, 12, 2, 6.1)) * 1.5))) * ic; cizgi = np.exp(-((d - .047) / .0055) ** 2) * yuz
    P[:, 1] -= np.sign(P[:, 1]) * (ic * .017 + cat * .006 + ic * n1 * .006 - n2 * .0025); P[:, 0] += n2 * .002 * (1 - ic); o[0].data.vertices.foreach_set('co', P.astype(np.float32).ravel())
    S = [giy(o, 'demir', isi=np.maximum(np.maximum(ic * (.13 + .09 * n1), cat * .62), cizgi * .55), asinma=.45, kir=.10)]
    kapak = lambda u, v: (lambda p: (p[0] * v, p[1] * v, p[2] + .010 * (1 - v ** 2)))(fn(1 - u, 0)); S.append(giy(izgara('kapak', kapak, 160, 12, (2 * G, .1)), 'demir', (.080, .068, .060), asinma=.45))
    for y in (-1, 1):
        for i, (tt, k) in enumerate([(.035, k) for k in (-.72, 0, .72)] + [(a, k) for a in (.22, .42, .62, .80) for k in (-1, 1)]):
            x = k * yari(tt) if abs(k) < 1 else k * (yari(tt) - .017 * (1 + .55 * max(0, tt - .3))); S.append(giy(donel(f'cv{y}{i}', [(0, .010), (.0075, .0075), (.0115, -.004)], 16, M4=Matrix.Translation((x, y * T / 2 * .985, ust - H * tt)) @ Matrix.Rotation(-y * pi / 2, 4, 'X'), yumusak=4), 'demir', (.13, .11, .10), asinma=.8))
        for k in (-1, 1):          # çapraz iki mızrak: sap, bilezik, ağız. Koyu demirden: gündüz göğü yansıtıp ağarmasın, rengi yalnız kordan gelsin
            m4 = Matrix.Translation((0, y * (T / 2 - .008 + (.007 if k > 0 else 0)), H * .035)) @ Matrix.Rotation(math.radians(34) * k, 4, 'Y'); Lb = H * .46
            S.append(giy(kutu(f'sap{y}{k}', (.030, .026, Lb), m4, pah=.007), 'demir', (.070, .030, .018), isi=.92, asinma=.1)); g = agiz(H * .205, .088, .040)
            o = izgara(f'ag{y}{k}', g, 48, 48, (.1, .1)); o[0].data.transform(m4 @ Matrix.Translation((0, 0, Lb / 2 - .014))); S.append(giy(o, 'demir', (.070, .030, .018), isi=1.0, asinma=.1))
            S.append(giy(kutu(f'bl{y}{k}', (.046, .034, .020), m4 @ Matrix.Translation((0, 0, Lb / 2 - .020)), pah=.006), 'demir', (.070, .030, .018), isi=.75, asinma=.1))
    parca(es, S, [izgara('levha_', lambda u, v: fn(1 - u, v), 12, 8, (2 * G, H), sik=False), izgara('kapak_', kapak, 12, 1, (2 * G, .1), sik=False)]); BILGI[es] = dict(boy=H)


# ================================================================ toprak, taş
def _gur(P, f, k=4, t=0.0): return np.array([noise.fractal(Vector(p) * f + Vector((t, t * .7, -t)), 1.0, 2.0, k) for p in P])


def levha(es, tohum, G, H, T, ucgen):
    """Patlamanın kaldırdığı kırık levha: üstü çimli toprak, kırığı taş; dibinden yukarı kor yarıkları tırmanır"""
    rng = np.random.default_rng(tohum); bm = bmesh.new(); n = 9; aci = np.sort(rng.uniform(0, 2 * pi, n)); aci = np.linspace(0, 2 * pi, n, endpoint=False) + rng.uniform(-.22, .22, n)
    pts = [(math.cos(a) * G / 2 * rng.uniform(.82, 1.08), math.sin(a) * H / 2 * rng.uniform(.78, 1.12)) for a in aci]; on_ = [bm.verts.new((x, -T / 2 * rng.uniform(.5, 1.1), z)) for x, z in pts]; ar = [bm.verts.new((x * rng.uniform(.82, .98), T / 2 * rng.uniform(.6, 1.2), z * rng.uniform(.80, .97))) for x, z in pts]
    bm.faces.new(on_[::-1]); bm.faces.new(ar); [bm.faces.new((on_[i], on_[(i + 1) % n], ar[(i + 1) % n], ar[i])) for i in range(n)]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for _ in range(6):
        uz = [e for e in bm.edges if e.calc_length() > .011]
        if not uz or len(bm.verts) > 60000: break
        bmesh.ops.subdivide_edges(bm, edges=uz, cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.25, use_axis_x=True, use_axis_y=True, use_axis_z=True); bm.normal_update(); P = np.array([v.co[:] for v in bm.verts]); N = np.array([v.normal[:] for v in bm.verts]); me = bpy.data.meshes.new(es); bm.to_mesh(me); bm.free()
    iri, ince = _gur(P, 5.5, 4, tohum), _gur(P, 21, 4, tohum + 5); kat = np.abs(((P[:, 2] * 9 + iri * 1.2) % 1) - .5) * 2 * (np.abs(N[:, 1]) < .75)          # kırık yüzde katman
    yarik = np.minimum(np.abs(_gur(P, 3.4, 2, tohum + 11)), np.abs(_gur(P, 5.2, 2, tohum + 23)) * 1.4); alt = 1 - yum(-H * .5, H * .16, P[:, 2] + iri * .10)          # dipte geniş, yukarıda biten yarık
    a = (1 - yum(.010, .030 + .055 * alt, yarik)) * yum(.02, .30, alt); a = np.maximum(a, yum(.80, .97, alt) * .85)
    kir_ = np.abs(iri) ** .6 * np.sign(iri); P += N * (np.round(kir_ * 3.2) / 3.2 * .022 + ince * .007 + kat * .022 - a * .018)[:, None]; me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update(); o = bpy.data.objects.new(es, me); KOL.objects.link(o)
    giy((o, np.zeros((len(P), 2))), 'camur', (.120, .082, .052), isi=a, cakil=.35); o.data.set_sharp_from_angle(angle=math.radians(60)); o = birles([o], es + '_s'); ESYA[es] = [(o, sadelestir(o, ucgen, es + '_d'))]; BILGI[es] = dict(boy=H)


def tas(es, tohum, olc, kesik, puruz, mal, renk, ucgen):
    rng = np.random.default_rng(tohum); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=.5); V = np.array([v.co for v in bm.verts]); bm.verts.index_update(); F = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    for _ in range(kesik): n = rng.normal(size=3); n /= np.linalg.norm(n); d = V @ n - rng.uniform(.27, .44); V = V - np.outer(np.clip(d, 0, None) * .95, n)
    B = V / np.linalg.norm(V, axis=1, keepdims=True); iri, ince = _gur(V, 3.2, 4, tohum), _gur(V, 13, 4, tohum + 3); V = V + B * (iri * puruz + ince * puruz * .35)[:, None]; V = V * np.array(olc); V -= (V.max(0) + V.min(0)) / 2; V /= (V.max(0) - V.min(0)).max()
    cat = 1 - yum(.0, .035, np.abs(_gur(V, 2.6, 2, tohum + 9)))
    o, _ = _nesne(es, V, F, np.zeros((len(V), 2)), True); giy((o, np.zeros((len(V), 2))), mal, renk, isi=cat, cakil=.25); o = birles([o], es + '_s'); ESYA[es] = [(o, sadelestir(o, ucgen, es + '_d'))]; BILGI[es] = dict(boy=1)


def obek(es, R, h, ucgen):
    """Kalkanın, sancağın, mızrağın dibinde yığılan kabarmış toprak: ortası çukur değil, kesekli yayvan tümsek"""
    n, m = 150, 54; V, F = [], []
    for j in range(m + 1):
        for i in range(n): r = (j / m) ** .8 * R; a = i / n * 2 * pi; V.append((r * math.cos(a), r * math.sin(a), 0))
    V = np.array(V); r = np.hypot(V[:, 0], V[:, 1]) / R; q = _gur(V, 9, 3, 3.3); q2 = _gur(V, 24, 3, 8.1); ken = 1 - yum(.55, 1.0, r + q * .22); Rk = 1 + .16 * np.sin(np.arctan2(V[:, 1], V[:, 0]) * 5 + 1) + .10 * np.sin(np.arctan2(V[:, 1], V[:, 0]) * 9); V[:, 0] *= Rk; V[:, 1] *= Rk; V[:, 2] = h * (ken * (.62 + .55 * q + .5 * np.maximum(q2, 0)) - .22 * (1 - ken)) - .006
    for j in range(m):
        for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; F.append((a, a + n, b + n, b))
    o, _ = _nesne(es, V, F, np.zeros((len(V), 2)), True); isi = (1 - yum(.0, .06, np.abs(_gur(V, 5, 2, 2.0)))) * (1 - yum(.35, .8, r)); giy((o, np.zeros((len(V), 2))), 'camur', (.115, .076, .045), isi=isi, cakil=.4); o = birles([o], es + '_s'); ESYA[es] = [(o, sadelestir(o, ucgen, es + '_d'))]; BILGI[es] = dict(boy=h)


# ================================================================ kumaş: flama ve sancak
def bez(es, fn, su, sv, olc, tak, altin, ruzgar, koyu=None):
    """Tek katlı kumaş: takım rengi alan, sırma kenar ve arma. fn(u, v) → nokta, altin(u, v) → bool"""
    o = izgara('bez', fn, *su, olc); n = su[0] + 1; U = np.array([(i / su[0], j / su[1]) for j in range(su[1] + 1) for i in range(n)]); al = altin(U[:, 0], U[:, 1]); C = np.zeros((len(U), 3)); C[al] = (.60, .39, .115)
    T = ~al
    if koyu is not None: k = koyu(U[:, 0], U[:, 1]); C[k] = KOYU; T &= ~k
    S = [giy(o, 'yun', C, takim=T, asinma=.28, kir=.22)]; o[0].data.flip_normals() if False else None
    d = izgara('bez_', fn, *sv, olc, sik=False); parca(es, S, d); V = koseler(d[0]); BILGI.setdefault(es, {}); d[0]['ruz'] = 1
    a = d[0].data.attributes.new('ruzgar', 'FLOAT', 'POINT'); W = np.array([ruzgar(i / sv[0], j / sv[1]) for j in range(sv[1] + 1) for i in range(sv[0] + 1)], np.float32); a.data.foreach_set('value', W)


def flama(es):
    """Sırtta ya da yerde: ince direk, öne uzanan üçgen flama (ucu gidilecek yeri gösterir)"""
    H = 1.10; parca(es, [giy(donel('direk', [(.0085, 0), (.0120, .05), (.0110, H * .6), (.0085, H)], 24, yumusak=30), 'ahsap', (.17, .10, .05), asinma=.4), giy(donel('bas', [(.010, H - .012), (.0185, H), (.010, H + .012), (.0145, H + .022), (.022, H + .062), (.012, H + .110), (0, H + .150)], 32, sy=.55, yumusak=6), 'pirinc', ALTIN, isi=.5, asinma=.35), giy(donel('bl', [(.012, H - .490), (.018, H - .482), (.012, H - .474)], 24, yumusak=5), 'pirinc', ALTIN)],
        donel('dir_', [(.010, 0), (.0115, H - .01), (.021, H + .055), (0, H + .150)], 5, sik=False, sy=.8))
    L, B = .82, .47
    def fn(u, v): yk = B * (1 - .93 * u) / 2; z = H - .250 + (2 * v - 1) * yk - .03 * u * u; return .030 * u * math.sin(u * 6.6 + v * .8) + .010 * u * math.sin(v * 7), -.012 - L * u, z
    alt = lambda u, v: (np.minimum(v, 1 - v) * B * (1 - .93 * u) < .017) | (u < .035) | (u > .955)
    def arma(u, v): x = (u - .24) * L; z = (v - .5) * B * (1 - .93 * u); return kule(z, x * -1, .92)[0] if False else kule(x, z, 1.30)[0]
    bez(es, fn, (260, 150), (9, 2), (L, B), None, lambda u, v: alt(u, v) | arma(u, v), lambda u, v: u ** 1.1); BILGI[es] = dict(boy=H + .15)


def sancak(es):
    """Savaş sancağı: ağır direk, tunç mızrak başlık, enine kol, asılı kırlangıç kuyruklu bez, püsküller"""
    T = 3.00; parca(es, [giy(donel('direk', [(.012, -.22), (.031, -.02), (.029, 1.3), (.023, T)], 36, yumusak=60), 'ahsap', (.16, .092, .046), asinma=.5, kir=.25)] + [giy(donel(f'bl{i}', [(.026, z - .024), (.040, z - .018), (.044, z), (.040, z + .018), (.026, z + .024)], 36, yumusak=5), 'pirinc', ALTIN, isi=.4, asinma=.4) for i, z in enumerate((.42, 1.04, T - .36))] + [giy(boru('sar', [(math.cos(a) * .033, math.sin(a) * .033, .50 + a * .0088) for a in np.linspace(0, 2 * pi * 11, 160)], .0068, 8, 1), 'deri', (.10, .045, .02), asinma=.4)],
        donel('dir_', [(.012, -.22), (.033, 0), (.034, 1.04), (.026, T)], 7, sik=False))
    f = agiz(.34, .125, .044); o = izgara('ucu', f, 90, 90, (.25, .34)); kaydir(o[0], (0, 0, T + .05)); d = izgara('ucu_', f, 4, 4, (.25, .34), sik=False); kaydir(d[0], (0, 0, T + .05))
    parca(es, [giy(o, 'pirinc', ALTIN, isi=.7, asinma=.3, kir=.1), giy(donel('top', [(.022, T - .02), (.046, T), (.052, T + .024), (.040, T + .050), (.018, T + .072)], 40, yumusak=6), 'pirinc', ALTIN, isi=.5)], [d, donel('top_', [(.024, T - .02), (.054, T + .020), (.018, T + .072)], 7, sik=False)])
    ZK, G = T - .20, .62; parca(es, [giy(donel('kol', [(.010, -G - .05), (.018, -G - .02), (.0165, 0), (.018, G + .02), (.010, G + .05)], 28, M4=Matrix.Translation((0, -.040, ZK)) @ Matrix.Rotation(pi / 2, 4, 'Y'), yumusak=20), 'ahsap', (.16, .092, .046), asinma=.5)] + [giy(donel(f'ko{i}', [(.008, 0), (.026, .010), (.030, .026), (.016, .044), (0, .060)], 28, M4=Matrix.Translation((s * (G + .02), -.040, ZK)) @ Matrix.Rotation(s * pi / 2, 4, 'Y'), yumusak=6), 'pirinc', ALTIN, isi=.4) for i, s in enumerate((-1, 1))] + [giy(boru('ip', [(-G * .8, -.040, ZK + .015), (0, -.018, T - .03), (G * .8, -.040, ZK + .015)], .006, 10, 8), 'deri', (.16, .10, .045))],
        [donel('kol_', [(.0, -G - .075), (.026, -G - .04), (.018, -G + .02), (.018, G - .02), (.026, G + .04), (0, G + .075)], 5, sik=False, M4=Matrix.Translation((0, -.040, ZK)) @ Matrix.Rotation(pi / 2, 4, 'Y')), boru('ip_', [(-G * .8, -.040, ZK + .015), (0, -.018, T - .03), (G * .8, -.040, ZK + .015)], .007, 3, 1, sik=False)])
    EN, B = 1.12, 1.62
    def fn(u, v):          # v 0 üst, 1 alt; altta iki kuyruk
        s = 2 * u - 1; kuy = B * (1 + .16 * abs(s) ** 1.1 * 1.6 - .17 * (1 - abs(s))) if True else B; z = ZK - .012 - v * kuy - .012 * math.sin(s * 9) * (1 - v); y = -.046 - .030 * math.sin(s * 5.2 + .6) * (.25 + .75 * v) - .05 * v * v - .012 * math.sin(v * 7 + s * 2) * v; return s * EN / 2 * (1 - .05 * v), y, z
    def kn(u, v): return np.minimum(np.minimum(u, 1 - u) * EN, (1 - v) * B * .9)
    def altin(u, v): x, z = (u - .5) * EN, .54 - v * B; g = kule(x, z, 2.9)[0]; e = kn(u, v); return (e < .030) | ((e > .046) & (e < .054)) | g | (v < .030) | ((v > .060) & (v < .068))
    bez(es, lambda u, v: fn(1 - u, v), (300, 380), (8, 7), (EN, B), None, altin, lambda u, v: v ** 1.25, koyu=lambda u, v: kule((u - .5) * EN, .54 - v * B, 2.9)[1])
    BILGI[es] = dict(boy=T + .39)


# ================================================================ fırlatılan mızrak, saplanan ok
def mizrak(es):
    """Fırlatılan mızrak: ucu başlangıçta, sapı +Z'ye (yukarı). Oyunda uç gidiş yönüne çevrilir"""
    m = Matrix.Rotation(pi, 4, 'X'); f = agiz(.42, .150, .046); don = lambda q: (q[0].data.transform(m), q)[1]; k = lambda q: (kaydir(q[0], (0, 0, .42)), q)[1]
    S = [giy(k(don(izgara('ag', f, 160, 180, (.30, .42)))), 'celik', asinma=.75, kir=.1)]
    for s in (-1, 1):
        def kak(u, v, s=s): x = (2 * u - 1) * .15 * (1 - .5 * v); p = f((math.acos(x) / (2 * pi)) if s > 0 else 1 - math.acos(x) / (2 * pi), .07 + .60 * v); return p[0], p[1] + s * .003, p[2]
        o = izgara(f'kk{s}', kak, 20, 80, (.03, .25)); o[0].data.flip_normals() if s > 0 else None; S.append(giy(k(don(o)), 'pirinc', ALTIN, isi=1.0))
    parca(es, S, k(don(izgara('ag_', f, 4, 6, (.30, .42), sik=False))))
    Z = 2.44; parca(es, [giy(donel('kov', [(.012, .40), (.021, .43), (.026, .60)], 32, yumusak=20), 'celik_dovme', asinma=.5), giy(donel('sap', [(.0235, .60), (.027, 1.25), (.022, Z)], 32, yumusak=60), 'ahsap', (.19, .11, .055), asinma=.5), giy(boru('sar', [(math.cos(a) * .028, math.sin(a) * .028, 1.05 + a * .0078) for a in np.linspace(0, 2 * pi * 9, 130)], .0060, 8, 1), 'deri', (.09, .04, .018)), giy(donel('dip', [(.022, Z), (.028, Z + .01), (.024, Z + .07), (0, Z + .13)], 28, yumusak=8), 'celik_dovme')] + [giy(donel(f'b{i}', [(.024, z - .014), (.036, z - .008), (.036, z + .008), (.024, z + .014)], 32, yumusak=5), 'pirinc', ALTIN, isi=.6) for i, z in enumerate((.60, 1.02, 1.50, Z))],
        donel('sap_', [(.012, .40), (.027, .60), (.030, 1.25), (.024, Z), (0, Z + .13)], 6, sik=False)); BILGI[es] = dict(boy=Z + .13)


def ok(es):
    """Saplanmış ok: gövde kalkana gömülü uçtan +Z'ye (dışarı) uzanır"""
    L = .44; parca(es, [giy(donel('govde', [(.0062, -.03), (.0068, .05), (.0062, L)], 16, yumusak=20), 'ahsap', (.30, .20, .10), asinma=.3), giy(donel('sr', [(.0072, L - .150), (.0072, L - .135)], 16, yumusak=3), 'deri', (.12, .02, .015)), giy(donel('gz', [(.0068, L - .012), (.0085, L - .006), (.0085, L + .008), (0, L + .010)], 16, yumusak=3), 'kemik')], donel('gov_', [(.0070, -.03), (.0070, L), (0, L + .010)], 4, sik=False))
    for i in range(3):
        a = i / 3 * 2 * pi + .4; c, s = math.cos(a), math.sin(a)
        def fn(u, v): b = .034 * (math.sin(min(1, u * 1.9) * pi / 2) ** .7) * (1 - .25 * u); r = .006 + b * v; return c * r, s * r, L - .135 + .118 * u - .030 * v * (1 - u)
        o = izgara(f'ty{i}', fn, 60, 24, (.118, .034)); U = np.array([(x / 60, y / 24) for y in range(25) for x in range(61)]); k = (np.sin((U[:, 0] * 46 + U[:, 1] * 7)) * .5 + .5) * .35 + .55; C = np.repeat(np.array([[.58, .55, .48]]), len(U), 0) * k[:, None]; C[(U[:, 0] > .55) & (U[:, 0] < .72)] *= (.6, .12, .1)
        o[0].data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); parca(es, [giy(o, 'boya', renk_ozn='boya', asinma=0, kir=.1)], izgara('ty_', fn, 1, 1, (.118, .034), sik=False))
    BILGI[es] = dict(boy=L)


KUR = {
    'kalkan': (lambda n: kalkan(n, .315, .98, .055, .030, .665, 1.68, .315, .060), 1.55),
    'buyuk': (lambda n: kalkan(n, .47, 1.30, .085, .040, .875, 2.50, .395, .082, mazgal=3), 1.25),
    'ok': (ok, 1.0), 'uc': (lambda n: mizrak_ucu(n, .62, .27, .070, .13), 1.35), 'nal': (lambda n: cavus(n, .50, .46, .150, .115), 1.2), 'muhur': (lambda n: damga(n, .38, .56, .125), 1.7),
    'levha0': (lambda n: levha(n, 4, .98, .66, .17, 130), .85), 'levha1': (lambda n: levha(n, 17, .74, .84, .16, 120), .85), 'levha2': (lambda n: levha(n, 31, .60, .50, .19, 100), .85),
    'obek': (lambda n: obek(n, .50, .085, 110), .7), 'flama': (flama, 1.2), 'sancak': (sancak, .62), 'mizrak': (mizrak, .75),
    'tas0': (lambda n: tas(n, 3, (1.0, .78, .86), 9, .075, 'camur', (.21, .185, .155), 110), .10), 'tas1': (lambda n: tas(n, 11, (1.0, .52, .72), 11, .060, 'camur', (.20, .175, .145), 110), .10), 'tas2': (lambda n: tas(n, 29, (.90, .80, 1.0), 4, .190, 'camur', (.115, .076, .045), 130), .10),
}
for ad, (f, py) in KUR.items():
    if YALNIZ and ad not in YALNIZ: continue
    f(ad); BILGI[ad]['pay'] = py; print('KUR', ad, len(ESYA[ad]), 'parça', sum(len(s.data.polygons) for s, _ in ESYA[ad]), '→', sum(PS_ := sum(len(p.vertices) - 2 for p in d.data.polygons) for _, d in ESYA[ad]), f'{time.time() - t0:.0f} sn', flush=True)
O.motor(900, 1100, 48)


# ================================================================ bakış: yüksek ayrıntılı modeli çiz
if ADIM == 'bak':
    sc = bpy.context.scene; O.gorunum(.35); W_ = bpy.data.worlds.new('w'); sc.world = W_; W_.use_nodes = True; W_.node_tree.nodes['Background'].inputs[0].default_value = (.42, .52, .68, 1); W_.node_tree.nodes['Background'].inputs[1].default_value = .75
    gn = bpy.data.lights.new('g', 'SUN'); gn.energy = 4.2; gn.angle = .02; gn.color = (1, .93, .82); go = bpy.data.objects.new('g', gn); KOL.objects.link(go); go.rotation_euler = (math.radians(48), 0, math.radians(-38))
    out = os.path.join(KOK, 'art', '_tmp', 'gosteri')
    for L in ESYA.values():          # ısı katmanı bakışta da kızarsın (oyundaki kor() eğrisine yakın)
        for s_, _ in L:
            for sl in s_.material_slots:
                nt = sl.material.node_tree; b_ = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                if not b_ or b_.inputs['Emission Strength'].is_linked: continue
                oz = nt.nodes.new('ShaderNodeAttribute'); oz.attribute_name = 'isi'; ra = nt.nodes.new('ShaderNodeValToRGB'); ra.color_ramp.elements[0].color = (0, 0, 0, 1); e = ra.color_ramp.elements.new(.45); e.color = (.42, .035, .003, 1); ra.color_ramp.elements[-1].color = (1.0, .24, .025, 1); nt.links.new(oz.outputs['Fac'], ra.inputs['Fac']); nt.links.new(ra.outputs['Color'], b_.inputs['Emission Color']); b_.inputs['Emission Strength'].default_value = 1.6
    for ad, L in ESYA.items():
        for s, d in L: d.hide_render = True
    for ad, L in ESYA.items():
        for a2, L2 in ESYA.items():
            for s, _ in L2: s.hide_render = a2 != ad
        P = np.concatenate([koseler(s) for s, _ in L]); c = Vector((P.max(0) + P.min(0)) / 2); R = float(np.linalg.norm(P.max(0) - P.min(0))) / 2; yon = [(-.55, -1, .30), (.55, 1, .30)] if ad in ('kalkan', 'buyuk') else [(-.6, -1, .55)]
        for i, y in enumerate(yon):
            k = O.kamera(f'k{ad}{i}', c + Vector(y).normalized() * R * 3.6, c, 62); sc.camera = k; sc.render.image_settings.file_format = 'JPEG'; sc.render.filepath = os.path.join(out, f'goz_model_{ad}{i if len(yon) > 1 else ""}.jpg'); go.rotation_euler = (math.radians(48), 0, math.radians(-38 if y[1] < 0 else 142)); bpy.ops.render.render(write_still=True)
    print('BAK', f'{time.time() - t0:.0f} sn'); sys.exit()


# ================================================================ seyrek ağlar: yön, UV, yerleşim
adlar = list(ESYA); sik, dusuk, sahip, no = [], [], [], []; ARA = 5.0
for i, ad in enumerate(adlar):          # eşyalar yan yana durur: birbirini gölgelemez, kendi parçaları birbirini gölgeler
    for s, d in ESYA[ad]:
        s.data.transform(Matrix.Translation((i * ARA, 0, 0))); d.data.transform(Matrix.Translation((i * ARA, 0, 0))); me = d.data; U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); me.uv_layers[0].data.foreach_set('uv', U * BILGI[ad]['pay'] * .1)
        if 'ruzgar' not in me.attributes: me.attributes.new('ruzgar', 'FLOAT', 'POINT')
        yonler(d); no += [len(sik)] * len(me.vertices); sahip.append(ad); sik.append(s); dusuk.append(d)
no = np.array(no); PS._sec(dusuk, dusuk[0]); bpy.ops.object.join(); tek = dusuk[0]; tek.name = 'esya'
PS._sec([tek], tek); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=4.0 / BOY); bpy.ops.object.mode_set(mode='OBJECT')
me = tek.data; me.calc_loop_triangles(); T = len(me.loop_triangles); L = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get('loops', L); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2); q = U[L].reshape(-1, 3, 2); print('UV dolu', round(float((np.abs(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])) / 2).sum()), 3), T, 'üçgen', f'{time.time() - t0:.0f} sn', flush=True)
N = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)

# ================================================================ pişir
sc = bpy.context.scene; K = PS._pisir(sik, tek, no, BOY, .022, kenar=0, maske=True); dolu = K.pop('maske')[..., 0] > 0
def ozel(ad_, kur):
    """Aynı pişirme düzeniyle ek geçiş: malzemeler kur(...) ile değişir, yalnız Base Color okunur"""
    geri = kur(); r = PS._pisir(sik, tek, no, BOY, .022, yalniz_renk=True, kenar=0)['base']; geri(); print('GEÇİŞ', ad_, f'{time.time() - t0:.0f} sn', flush=True); return r
def takim_kara():          # takım rengi alanı siyah: fark = takım payı (aşınan yer ve çatlak dışarıda kalır)
    sakla = []
    for s in sik:
        if 'takim' not in s.data.attributes: continue
        t = np.empty(len(s.data.vertices), np.float32); s.data.attributes['takim'].data.foreach_get('value', t); c = np.empty(len(t) * 4, np.float32); at = s.data.attributes['boya'].data; at.foreach_get('color', c); q = c.reshape(-1, 4).copy(); q[t > .5, :3] = 0; at.foreach_set('color', q.ravel()); s.data.update(); sakla.append((at, c))
    return lambda: [at.foreach_set('color', c) for at, c in sakla]
def isi_ac():
    b = M.Dugum('_isi'); oz = b.n('ShaderNodeAttribute', attribute_name='isi').outputs['Fac']; b.bsdf('Base Color', b.birlestir(oz, oz, oz)); sakla = []
    for s in sik:
        for sl in s.material_slots: sakla.append((sl, sl.material)); sl.material = b.m
    return lambda: [setattr(sl, 'material', m) for sl, m in sakla]
kara = ozel('takım', takim_kara); isi = ozel('ısı', isi_ac); tak = np.clip((K['base'] - kara).mean(-1) / np.maximum(K['base'].mean(-1), .02), 0, 1); tak = np.where(tak > .04, tak, 0)
K['maske'] = np.stack([tak, np.clip(isi[..., 0], 0, 1), np.zeros_like(tak)], -1); PS.genislet(K, dolu.copy(), 10)
b = np.maximum(K['base'], 0); srgb = np.where(b <= .0031308, b * 12.92, 1.055 * np.power(np.maximum(b, 1e-6), 1 / 2.4) - .055)
h = BOY // 2; orm = np.stack([K['ao'][..., 0], K['puruz'][..., 0], K['metal'][..., 0]], -1).reshape(h, 2, h, 2, 3).mean((1, 3)); mas = K['maske'].reshape(h, 2, h, 2, 3).mean((1, 3)); os.makedirs(CIK, exist_ok=True); yol = lambda s: os.path.join(CIK, 'vfx_esya' + s)
PS._webp(srgb, yol('_base.webp'), 88); PS._webp(K['nrm'], yol('_nrm.webp'), 90); PS._webp(orm, yol('_orm.webp'), 86); PS._webp(mas, yol('_maske.webp'), 88)

# ================================================================ paket
pk = PS.Paket(); parts = {}; vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); W = np.empty(len(me.vertices), np.float32); me.attributes['ruzgar'].data.foreach_get('value', W); sa = np.array([adlar.index(sahip[i]) for i in no])
for i, ad in enumerate(adlar):
    m = np.repeat(sa[vi[L]].reshape(-1, 3)[:, 0] == i, 3); l = L[m]; v = vi[l]; p = P[v] - np.array([i * ARA, 0, 0], np.float32); p = PS.three(p); n = PS.three(N[l]); ext = float(np.abs(p).max()); B = BILGI[ad]; ek = np.stack([np.clip(W[v], 0, 1) * 255, np.clip(p[:, 1] / B['boy'], 0, 1) * 255, np.full(len(v), 255 * B.get('kalkan', 0)), np.zeros(len(v))], 1)
    Q = np.concatenate([np.round(p / ext * 32767), np.clip(np.round(n * 127), -127, 127), np.clip(np.round(U[l] * 65535), 0, 65535), np.round(ek)], 1).astype(np.int32); _, ilk, ters = np.unique(Q, axis=0, return_index=True, return_inverse=True)
    pk.koy(ad + '.pos', Q[ilk, :3].astype(np.int16)); pk.koy(ad + '.nrm', Q[ilk, 3:6].astype(np.int8)); pk.koy(ad + '.uv', Q[ilk, 6:8].astype(np.uint16)); pk.koy(ad + '.ek', Q[ilk, 8:12].astype(np.uint8)); pk.koy(ad + '.idx', ters.ravel().astype(np.uint16))
    parts[ad] = dict(ext=ext, verts=len(ilk), tris=len(l) // 3, boy=round(B['boy'], 3), **({'en': B['en']} if 'en' in B else {})); print('[esya]', ad, parts[ad])
pk.meta = dict(parts=parts, gri=GRI, eksen='x sağ, y yukarı, z öne; metre'); pk.yaz(yol('.kfp'))
bos = ~dolu; x = (U[L].reshape(-1, 3, 2).mean(1) * BOY).astype(int).clip(0, BOY - 1); 
for i in range(len(sik)):
    m_ = no[vi[L.reshape(-1, 3)[:, 0]]] == i; b_ = bos[x[m_, 1], x[m_, 0]].mean()
    if b_ > .02: print('ISKA', sahip[i], sik[i].name, round(float(b_), 2))
print('BITTI', T, 'üçgen', {s: round(os.path.getsize(yol(s)) / 1e6, 2) for s in ('.kfp', '_base.webp', '_nrm.webp', '_orm.webp', '_maske.webp')}, 'boş üçgen %.3f' % bos[x[:, 1], x[:, 0]].mean(), f'{time.time() - t0:.0f} sn')
