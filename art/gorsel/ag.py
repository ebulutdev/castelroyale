# Kule İttifakı — önizleme için küçük ağ araçları (küre, levha, taş, dönel yüzey, boru, serbest yüzey). Ölçüler metredir.
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix, noise


def koy(ad, V, F, kol, mat=None, yumusak=True):
    me = bpy.data.meshes.new(ad)
    me.from_pydata([tuple(map(float, v)) for v in V], [], F)
    if yumusak: me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.update()
    ob = bpy.data.objects.new(ad, me)
    kol.objects.link(ob)
    if mat is not None: ob.matrix_world = mat
    return ob


def yuzey(ad, fn, nu, nv, kol, cu=False, cv=False, sil=None, kalin=0.0, mat=None):
    """fn(u, v) → (x, y, z). cu/cv: o yönde kapalı. sil(u, v) → True ise o yüz açık kalır (delik). Dönen: (nesne, köşe uv 0..1)"""
    U = np.linspace(0, 1, nu + 1)[:nu if cu else None]; W = np.linspace(0, 1, nv + 1)[:nv if cv else None]
    V = [fn(u, w) for w in W for u in U]
    n, m = len(U), len(W)
    F = []
    for j in range(nv):
        for i in range(nu):
            if sil and sil((i + .5) / nu, (j + .5) / nv): continue
            a, b = i, (i + 1) % n if cu else i + 1
            c, d = j * n, ((j + 1) % m if cv else j + 1) * n
            F.append((c + a, c + b, d + b, d + a))
    ob = koy(ad, V, F, kol, mat)
    uv = np.array([(u, w) for w in W for u in U], np.float32)
    if kalin:
        md = ob.modifiers.new('kalin', 'SOLIDIFY'); md.thickness = kalin; md.offset = 0
    return ob, uv


def kure(ad, r, kol, yer=(0, 0, 0), bol=None):
    """Önden (-Y) bakışta deseni bozulmayan ölçü katmanıyla küre"""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=bol or (6 if r > .03 else 4 if r > .010 else 3), radius=r)          # perçin 320 yüz, büyük küre 20 480
    V = [v.co.copy() for v in bm.verts]; F = [[v.index for v in f.verts] for f in bm.faces]; bm.free()
    uv = []
    for v in V:
        d = v.normalized(); t = math.acos(max(-1, min(1, -d.y))); q = math.hypot(d.x, d.z) or 1
        uv.append((r * t * d.x / q, r * t * d.z / q))
    return koy(ad, V, F, kol, Matrix.Translation(yer)), np.array(uv, np.float32)


def kutu(ad, olc, kol, mat=None, pah=.006, bol=0, puruz=0.0, tohum=0, frekans=3.0):
    """Pahlı kutu. puruz > 0: taş gibi yamulmuş yüzey (gürültüyle itilir)"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * olc[0], v.co.y * olc[1], v.co.z * olc[2]))
    if pah: bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=pah, segments=3 if puruz else 2, profile=.5, affect='EDGES')
    if bol:
        for _ in range(bol): bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > min(olc) * .16], cuts=1, use_grid_fill=True)
    if puruz:
        k = Vector((tohum * 3.1, tohum * 1.7, tohum * .9))
        bm.normal_update()
        for v in bm.verts:
            d = noise.noise_vector(v.co * frekans + k) * puruz + noise.noise_vector(v.co * frekans * 4 + k) * puruz * .32
            v.co += d
    me = bpy.data.meshes.new(ad); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update()
    if hasattr(me, 'set_sharp_from_angle'): me.set_sharp_from_angle(angle=math.radians(50 if not puruz else 70))
    ob = bpy.data.objects.new(ad, me); kol.objects.link(ob)
    if mat is not None: ob.matrix_world = mat
    return ob


def _egri(P, alt=8):
    """Noktalardan geçen yumuşak eğri (Catmull-Rom); profil köşeli görünmesin"""
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); t = np.linspace(0, 1, alt, endpoint=False)[:, None]; C = []
    for i in range(1, len(Q) - 2):
        a, b, c, d = Q[i - 1:i + 3]; C.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    C = np.vstack(C + [P[-1:]]); C[:, 0] = np.maximum(C[:, 0], 0); return C


def donel(ad, prof, kol, n=96, mat=None, sx=1.0, sy=1.0, bic=None, kalin=0.0, sil=None, nv=None):
    """Dönel yüzey. prof: [(r, z)…] düzgün eğriyle okunur. bic(açı, t, x, y, z) → (x, y, z) biçim bozma"""
    P = _egri(np.array(prof, float)) if len(prof) > 2 else np.array(prof, float); t0 = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t0 /= t0[-1]
    nv = nv or max(8, len(prof) * 6)

    def fn(u, v):
        r, z = np.interp(v, t0, P[:, 0]), np.interp(v, t0, P[:, 1]); a = u * 2 * math.pi
        x, y = r * math.cos(a) * sx, r * math.sin(a) * sy
        return bic(a, v, x, y, z) if bic else (x, y, z)
    ob, uv = yuzey(ad, fn, n, nv, kol, cu=True, sil=sil, kalin=kalin, mat=mat)
    boy = float(np.hypot(*np.diff(P, axis=0).T).sum()); cev = 2 * math.pi * float(np.mean(P[:, 0])) * (sx + sy) / 2
    return ob, uv, (cev, boy)


def boru(ad, nokta, yaricap, kol, n=14, kapak=True, mat=None, alt=6):
    """Noktalardan geçen yumuşak boru. yaricap: sayı ya da nokta başına liste"""
    P = [Vector(p) for p in nokta]; R = list(yaricap) if hasattr(yaricap, '__len__') else [yaricap] * len(P)
    Q, S = [], []
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        for k in range(alt):
            t = k / alt
            Q.append(.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)); S.append(R[i] * (1 - t) + R[i + 1] * t)
    Q.append(P[-1]); S.append(R[-1])
    up = Vector((0, 0, 1)) if abs((Q[1] - Q[0]).normalized().z) < .9 else Vector((1, 0, 0))
    V, F, uv, yol = [], [], [], 0.0
    for i, q in enumerate(Q):
        t = (Q[min(i + 1, len(Q) - 1)] - Q[max(i - 1, 0)]).normalized()
        a = up.cross(t).normalized(); b = t.cross(a); up = b
        if i: yol += (q - Q[i - 1]).length
        for k in range(n):
            w = k / n * 2 * math.pi
            V.append(q + (a * math.cos(w) + b * math.sin(w)) * S[i]); uv.append((k / n * 2 * math.pi * S[i], yol))
    for i in range(len(Q) - 1):
        for k in range(n): F.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    if kapak: F += [tuple(reversed(range(n))), tuple((len(Q) - 1) * n + k for k in range(n))]
    return koy(ad, V, F, kol, mat), np.array(uv, np.float32)


def bak(yer, hedef):
    """Nesnenin +Y'si hedefe, +Z'si yukarı"""
    y = (Vector(hedef) - Vector(yer)).normalized(); x = y.cross(Vector((0, 0, 1))).normalized(); z = x.cross(y)
    return Matrix((( x.x, y.x, z.x, yer[0]), (x.y, y.y, z.y, yer[1]), (x.z, y.z, z.z, yer[2]), (0, 0, 0, 1)))
