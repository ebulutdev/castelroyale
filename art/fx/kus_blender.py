# Kuşbakışı yetenek dokularının katı cisimleri (Cycles). kus_fx.py'nin ara dosyalarını üretir.
#   blender -b -P art/fx/kus_blender.py -- [--hizli] tas kalkan kumas direk mizrak ezik sinir
# Eksen: x ekran sağı, y içeri, z yukarı; metre. Kamera 45° ortografik, güneş kus_fx.py/sivi.py ile aynı.
import bpy, bmesh, math, os, sys, json, random
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector, Matrix, Euler, noise

KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARA = os.path.join(KOK, 'art', '_tmp', 'yetenek', 'v2_doku')
A = sys.argv[sys.argv.index('--') + 1:]
HIZLI = '--hizli' in A
A = [a for a in A if not a.startswith('--')]
S = math.sqrt(0.5)
GUNES = Vector((-0.607, -0.231, 0.760))
SS = 2


# ── Sahne ────────────────────────────────────────────────────────────────────────────────────────────────────────────
def sahne(ornek=96, dolgu=1.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = t; p.get_devices()
            for d in p.devices:
                d.use = d.type != 'CPU'
            sc.cycles.device = 'GPU'
            break
        except Exception:
            pass
    sc.cycles.samples = 24 if HIZLI else ornek
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    # açık gök, parlak ufuk kuşağı, koyu yer: çelikte okunur yansıma
    tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); cr = nt.nodes.new('ShaderNodeValToRGB')
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1
    nt.links.new(tc.outputs['Generated'], sx.inputs[0]); nt.links.new(sx.outputs['Z'], mr.inputs[0]); nt.links.new(mr.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], bg.inputs[0])
    e = cr.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0.03, 0.03, 0.025, 1)
    e[1].position = 1.0; e[1].color = (0.36, 0.47, 0.70, 1)
    for q, c in ((0.22, (0.07, 0.07, 0.06, 1)), (0.36, (0.30, 0.31, 0.31, 1)), (0.47, (0.80, 0.82, 0.84, 1)), (0.62, (0.55, 0.62, 0.74, 1))):
        e.new(q).color = c
    bg.inputs[1].default_value = 0.70 * dolgu
    L = bpy.data.lights.new('Gunes', 'SUN'); L.energy = 3.0; L.angle = math.radians(9); L.color = (1, 0.94, 0.83)
    o = bpy.data.objects.new('Gunes', L); o.rotation_euler = GUNES.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)
    R_ = bpy.data.lights.new('Kontur', 'SUN'); R_.energy = 1.2; R_.angle = math.radians(12); R_.color = (0.8, 0.9, 1); R_.use_shadow = False
    o = bpy.data.objects.new('Kontur', R_); o.rotation_euler = Vector((0.2, 0.75, 0.75)).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)
    return sc


def kamera(sc, fw, fh, ppm, ax, ay):
    c = bpy.data.cameras.new('K'); c.type = 'ORTHO'; c.ortho_scale = max(fw, fh) / ppm; c.clip_end = 100
    o = bpy.data.objects.new('K', c); sc.collection.objects.link(o); sc.camera = o
    m = Vector(((fw / 2 - ax) / ppm, 0, 0)) + Vector((0, S, S)) * ((ay - fh / 2) / ppm)
    o.location = m + Vector((0, -S, S)) * 30
    o.rotation_euler = (math.radians(45), 0, 0)
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = fw * SS, fh * SS, 100


def yakala(sc):
    """Çizer → [fh, fw, 4] ön çarpımlı doğrusal"""
    p = os.path.join(ARA, '_kare.exr')
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(p, check_existing=False)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    a = a.reshape(h, w, 4)[::-1]
    # gölge yakalayıcının kareye yayılan %1-2'lik izi atılır (açık zeminde kare kutusu görünmesin)
    y = np.clip((a[..., 3:] - 0.025) / 0.975, 0, 1); a = a * (y / np.maximum(a[..., 3:], 1e-5))
    return a.reshape(h // SS, SS, w // SS, SS, 4).mean((1, 3))


def kenar(fh, fw, pay=2, gen=6):
    f = lambda n: np.clip((np.minimum(np.arange(n), n - 1 - np.arange(n)) - pay) / gen, 0, 1)
    return np.minimum(f(fh)[:, None], f(fw)[None])


def yaz(ad, kareler, fps, ax, ay, ppm, **ek):
    k = np.stack(kareler).astype(np.float32)
    k = k * kenar(k.shape[1], k.shape[2])[None, ..., None]
    a = np.clip(k[..., 3:], 0, 1)
    rgb = k[..., :3] / np.maximum(a, 1e-4)
    # saydam yere komşu rengi taşı
    for i in range(len(k)):
        c, m = k[i, ..., :3].copy(), a[i].copy()
        for _ in range(8):
            c = c + sum(np.roll(c, d, e) for d, e in ((1, 0), (-1, 0), (1, 1), (-1, 1))) * 0.3
            m = m + sum(np.roll(m, d, e) for d, e in ((1, 0), (-1, 0), (1, 1), (-1, 1))) * 0.3
        t = np.clip(a[i] / 0.05, 0, 1)
        rgb[i] = rgb[i] * t + (c / np.maximum(m, 1e-6)) * (1 - t)
    rgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-6) ** (1 / 2.4) - 0.055)
    o = (np.clip(np.concatenate([rgb, a], -1), 0, 1) * 255 + 0.5).astype(np.uint8)
    np.savez_compressed(os.path.join(ARA, ad + '.npz'), k=o, m=json.dumps(dict(fps=fps, ax=ax, ay=ay, ppm=ppm, **ek)))
    print('YAZILDI', ad, o.shape, flush=True)


# ── Malzeme ve ağ ────────────────────────────────────────────────────────────────────────────────────────────────────
def malzeme(ad, renk, puruz=0.8, metal=0.0, doku=None, kab=0.0, olcek=8.0, renk2=None, esik=(0.35, 0.65)):
    m = bpy.data.materials.new(ad); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*renk, 1); b.inputs['Roughness'].default_value = puruz; b.inputs['Metallic'].default_value = metal
    if renk2 is not None or kab:
        tc = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = olcek; n.inputs['Detail'].default_value = 8; n.inputs['Roughness'].default_value = 0.62
        mp = nt.nodes.new('ShaderNodeMapping'); nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs['Vector'])
        if doku:
            mp.inputs['Scale'].default_value = doku
        if renk2 is not None:
            r = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color'])
            r.color_ramp.elements[0].color = (*renk, 1); r.color_ramp.elements[1].color = (*renk2, 1)
            r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = esik
        if kab:
            bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = kab; bu.inputs['Distance'].default_value = 0.02
            nt.links.new(n.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    return m


def nesne(ad, V, F_, mal, yumus=False):
    me = bpy.data.meshes.new(ad); me.from_pydata([tuple(v) for v in V], [], F_); me.update()
    if yumus:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mal:
        me.materials.append(mal)
    o = bpy.data.objects.new(ad, me); bpy.context.scene.collection.objects.link(o)
    return o


def tas_agi(r, tohum, bol=3, puruz=0.10, kose=16):
    """Kırık taş: rastgele noktaların dışbükey kabuğu, kenarı yontulmuş, yüzeyi gürültüyle bozulmuş"""
    rn = random.Random(tohum)
    bm = bmesh.new()
    for _ in range(kose):
        v = Vector((rn.gauss(0, 1), rn.gauss(0, 1), rn.gauss(0, 1))).normalized()
        bm.verts.new(Vector((v.x * 1.0, v.y * rn.uniform(0.75, 0.95), v.z * 0.72)) * r)
    h = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[g for g in h['geom_interior'] if isinstance(g, bmesh.types.BMVert)], context='VERTS')
    if bol:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r * 0.05, segments=1, affect='EDGES')
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=bol, use_grid_fill=True)
        k = Vector((tohum * 7.31, tohum * 1.7, 0))
        for v in bm.verts:
            q = v.co / r
            v.co += v.co.normalized() * r * puruz * (noise.fractal(q * 1.8 + k, 0.8, 2.1, 5) + 0.5 * noise.noise(q * 7 + k))
    me = bpy.data.meshes.new('tas'); bm.to_mesh(me); bm.free()
    return me


def golgelik(sc, boy=8, tutucu=True):
    o = nesne('yer', [(-boy, -boy, 0), (boy, -boy, 0), (boy, boy, 0), (-boy, boy, 0)], [(0, 1, 2, 3)], malzeme('yer', (0.10, 0.10, 0.06), 1.0))
    o.is_shadow_catcher = tutucu
    o.visible_glossy = False
    return o


def kes(o, z=0.0):
    """Ağın yer altında kalan yanını atar (dönüşüm uygulanmış)"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_inner=True)
    bm.to_mesh(o.data); bm.free(); o.matrix_world = Matrix(); o.data.update()


def kirinti(n, R, tohum, mal, r=(0.012, 0.05), tepe=0.05, ic=0.0, basik=1.0):
    """Yer kabarması: dibe yığılmış topak"""
    rn = random.Random(tohum)
    AG = [tas_agi(1.0, tohum * 31 + i, 1, 0.16, 12) for i in range(5)]
    for a in AG:
        a.materials.append(mal)
    for i in range(n):
        a, q = rn.uniform(0, 2 * math.pi), ic + (1 - ic) * rn.random() ** 0.8
        o = bpy.data.objects.new('k', AG[i % 5])
        s = rn.uniform(*r) * (1.2 - 0.6 * q)
        o.scale = (s, s * rn.uniform(0.7, 1), s * rn.uniform(0.6, 1))
        o.location = (math.cos(a) * R * q, math.sin(a) * R * q * basik, tepe * (1 - q) * rn.random())
        o.rotation_euler = [rn.uniform(0, 6.28) for _ in range(3)]
        bpy.context.scene.collection.objects.link(o)


# ── Klipler ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def tas():
    N, FW, FH, PPM, fps = 12, 224, 208, 74.0, 13
    AX, AY = FW / 2, 150
    sc = sahne(128); kamera(sc, FW, FH, PPM, AX, AY); golgelik(sc)
    M = [malzeme('tas1', (0.050, 0.053, 0.060), 0.9, 0, None, 0.9, 9, (0.135, 0.14, 0.15)),
         malzeme('tas2', (0.060, 0.048, 0.037), 0.9, 0, None, 0.9, 9, (0.145, 0.122, 0.095)),
         malzeme('toprak', (0.030, 0.019, 0.011), 1.0, 0, None, 1.0, 14, (0.085, 0.056, 0.033))]
    rn = random.Random(11)
    P = []
    for i in range(900):
        buyuk = i < 14; orta = i < 60
        r = rn.uniform(0.085, 0.18) if buyuk else rn.uniform(0.035, 0.075) if orta else rn.uniform(0.010, 0.028)
        m = M[2] if (rn.random() < (0.30 if buyuk else 0.62 if orta else 0.90)) else M[rn.randrange(2)]
        if i < 76:
            me = tas_agi(r, i + 1, 3 if buyuk else 2 if orta else 1, 0.17 if m is M[2] else 0.10, 14 if m is M[2] else 11)
            me.materials.append(m)
        else:
            me = P[60 + i % 16]['o'].data
        o = bpy.data.objects.new('t', me); sc.collection.objects.link(o)
        a = rn.uniform(0, 2 * math.pi)
        yat = rn.uniform(0.3, 2.4) * (0.75 if buyuk else 1.0 if orta else 0.85)
        dik = rn.uniform(3.0, 5.6) if buyuk else rn.uniform(2.4, 7.0) if orta else rn.uniform(1.2, 8.2)
        P.append(dict(o=o, r=r, p=Vector((math.cos(a) * 0.18 * rn.random(), math.sin(a) * 0.18 * rn.random(), -0.3 * r)), v=Vector((math.cos(a) * yat, math.sin(a) * yat, dik)),
                      e=Vector([rn.uniform(0, 6.28) for _ in range(3)]), w=Vector([rn.uniform(-9, 9) for _ in range(3)]), dur=False, s=0))
        if i >= 76:
            s = rn.uniform(0.5, 1.2); o.scale = (s, s, s)
    alt = 24; dt = 1 / fps / alt
    kareler, t = [], 0
    sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = 0.35
    for i in range(N):
        yol = []
        for k in range(alt):
            for q in P:
                if q['dur']:
                    continue
                q['p0'], q['e0'] = q['p'].copy(), q['e'].copy()
                q['v'].z -= 9.8 * dt; q['v'] *= (1 - (0.25 if q['r'] > 0.03 else 1.3) * dt)
                q['p'] += q['v'] * dt; q['e'] += q['w'] * dt
                if q['p'].z < q['r'] * 0.45 and q['v'].z < 0:
                    q['s'] += 1; q['p'].z = q['r'] * 0.45
                    q['v'] = Vector((q['v'].x * 0.45, q['v'].y * 0.45, -q['v'].z * 0.24)); q['w'] *= 0.5
                    if q['s'] > 2 or abs(q['v'].z) < 0.35:
                        q['dur'] = True; q['v'] *= 0
        f = (i + 1) * 2
        for q in P:
            o = q['o']; o.location = q['p']; o.rotation_euler = q['e']
            o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_euler', frame=f)
            o.location = q['p'] - q['v'] / fps; o.rotation_euler = q['e'] - (q['w'] * 0 if q['dur'] else q['w']) / fps
            o.keyframe_insert('location', frame=f - 1); o.keyframe_insert('rotation_euler', frame=f - 1)
        sc.frame_set(f)
        kareler.append(yakala(sc))
        for q in P:
            q['o'].animation_data_clear()
    for i, k in ((N - 2, 0.8), (N - 1, 0.42)):
        kareler[i] = kareler[i] * k
    yaz('tas', kareler, fps, AX, AY, PPM)


def kalkan_agi():
    """Uzun çelik kalkan: üstü düz omuzlu, altı sivrilen, bombeli gövde + kenar bandı + orta sırt + göbek + perçin. Yüzü -y'ye bakar."""
    parca = []
    en, boy = 0.40, 1.22
    dis = lambda v: en * (1 if v > 0.42 else 0.10 + 0.90 * math.sin((v / 0.42) * math.pi / 2) ** 0.75)
    ust = lambda x: 0.05 * (1 - (x / en) ** 2)
    nu, nv = 40, 60
    V, F_ = [], []
    for j in range(nv + 1):
        v = j / nv; w = dis(v)
        for i in range(nu + 1):
            u = i / nu * 2 - 1; x = u * w
            z = v * boy + (ust(x) * st1(0.7, 1, v))
            y = 0.21 * (x / en) ** 2 - 0.02 * math.exp(-(x / 0.03) ** 2) * st1(0.05, 0.2, v)
            V.append((x, y, z))
    F_ = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    kenar_ = [V[j * (nu + 1)] for j in range(nv + 1)] + [V[nv * (nu + 1) + i] for i in range(1, nu + 1)] + [V[j * (nu + 1) + nu] for j in range(nv - 1, -1, -1)]
    return V, F_, kenar_


def st1(a, b, x):
    t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)


def boru(yol, r, mal, kapali=True, kes_=10, ad='boru', oran=1.0):
    n = len(yol); V, F_ = [], []
    P = [Vector(p) for p in yol]
    for i, p in enumerate(P):
        t = ((P[(i + 1) % n] if kapali or i < n - 1 else p) - (P[i - 1] if kapali or i > 0 else p)).normalized()
        a = t.cross(Vector((0, 1, 0.001))).normalized(); b = t.cross(a)
        rr = r(i / (n - 1)) if callable(r) else r
        V += [p + (a * math.cos(k / kes_ * 6.2832) + b * math.sin(k / kes_ * 6.2832) * oran) * rr for k in range(kes_)]
    m = n if kapali else n - 1
    F_ = [(i * kes_ + k, i * kes_ + (k + 1) % kes_, ((i + 1) % n) * kes_ + (k + 1) % kes_, ((i + 1) % n) * kes_ + k) for i in range(m) for k in range(kes_)]
    if not kapali:
        F_ += [tuple(range(kes_))[::-1], tuple((n - 1) * kes_ + k for k in range(kes_))]
    return nesne(ad, V, F_, mal, True)


def kalkan():
    N, FW, FH, PPM, fps = 8, 96, 116, 80.0, 16
    AX, AY = FW / 2, 98
    pos = [(-0.98, 6, 0), (-0.62, 5, 0), (-0.18, 2, -2), (0.10, -5, 2), (0.05, -13, 1), (0.0, -10.5, 0), (0.0, -9.6, 0), (0.0, -10, 0)]
    kareler = []
    for i in range(N):
        sc = sahne(160, 1.15); kamera(sc, FW, FH, PPM, AX, AY); golgelik(sc)
        celik = malzeme('celik', (0.52, 0.54, 0.58), 0.27, 1.0, (3, 2, 4), 0.28, 3.2, (0.78, 0.80, 0.84))
        bant = malzeme('bant', (0.80, 0.80, 0.80), 0.22, 1.0, None, 0.08, 14, (0.55, 0.56, 0.58))
        koyu = malzeme('koyu', (0.10, 0.10, 0.11), 0.5, 1.0)
        toprak = malzeme('toprak', (0.030, 0.020, 0.012), 1.0, 0, None, 1.0, 14, (0.080, 0.054, 0.033))
        V, F_, K = kalkan_agi()
        parca = [nesne('govde', V, F_, celik, True), boru(K, 0.026, bant)]
        d = bpy.data.objects.new('kal', None)
        md = parca[0].modifiers.new('k', 'SOLIDIFY'); md.thickness = 0.014; md.offset = 1
        # göbek
        gx = [(0.115 * math.sin(a), -0.012 - 0.085 * math.cos(a), 0) for a in np.linspace(0, math.pi / 2, 9)]
        GV, GF = [], []
        for r_, y_, _ in gx:
            GV += [(r_ * math.cos(k / 28 * 6.2832), y_, 0.72 + r_ * math.sin(k / 28 * 6.2832)) for k in range(28)]
        GF = [(j * 28 + k, j * 28 + (k + 1) % 28, (j + 1) * 28 + (k + 1) % 28, (j + 1) * 28 + k) for j in range(8) for k in range(28)]
        parca.append(nesne('gobek', GV, GF, bant, True))
        parca.append(boru([(0.125 * math.cos(k / 28 * 6.2832), -0.012, 0.72 + 0.125 * math.sin(k / 28 * 6.2832)) for k in range(28)], 0.013, koyu))
        # iki yatay kuşak ve perçinler
        for z in (0.40, 1.04):
            w = 0.385
            parca.append(boru([(x, 0.21 * (x / 0.40) ** 2 - 0.012, z) for x in np.linspace(-w, w, 24)], 0.024, bant, False, 8, 'kusak', 1.0))
        for x in (-0.34, -0.2, 0.2, 0.34):
            for z in (0.40, 1.04):
                bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022, segments=12, ring_count=8, location=(x, 0.21 * (x / 0.4) ** 2 - 0.032, z))
                o = bpy.context.object; o.data.materials.append(koyu); parca.append(o)
        z, eg, yan = pos[i]
        M = Matrix.Translation((0, 0.02, z * 1.22)) @ Euler((math.radians(eg), math.radians(yan), math.radians(-9))).to_matrix().to_4x4()
        dg = bpy.context.evaluated_depsgraph_get()
        for o in parca:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
            o.matrix_world = M @ o.matrix_world
            bpy.context.view_layer.update()
            kes(o)
        kirinti(26 + 12 * min(i, 4), 0.38 + 0.02 * min(i, 4), 5, toprak, (0.012, 0.045), 0.06, 0.25, 0.42)
        kareler.append(yakala(sc))
    yaz('kalkan', kareler, fps, AX, AY, PPM)


def bayrak_agi(tau, nu=90, nv=48):
    """Sancak kumaşı: açı dalgaları tam sayı tur attığı için döngü kusursuz; yay boyu korunur"""
    EN, BOY, Z1 = 1.62, 1.05, 3.06
    P = np.zeros((nu + 1, nv + 1, 3))
    w = 2 * math.pi
    for j in range(nv + 1):
        v = j / nv                                                              # 0 üst
        x = y = 0.0; z = 0.0
        P[0, j] = (0.0, 0.0, Z1 - v * BOY)
        uc = 1 - 0.30 * (1 - abs(v * 2 - 1))                                    # kırlangıç kuyruğu: her satır kendi ucunda biter
        for i in range(1, nu + 1):
            u = i / nu * uc; g = u ** 0.7
            a = g * (0.92 * math.sin(w * (1.25 * u - 1 * tau + 0.10 * v)) + 0.42 * math.sin(w * (2.5 * u - 2 * tau - 0.32 * v) + 1.3) + 0.20 * math.sin(w * (4.3 * u - 3 * tau + 0.6 * v) + 4.0) + 0.13 * math.sin(w * (7.1 * u - 4 * tau - 1.3 * v) + 2.2))
            s = 0.20 + 0.10 * math.sin(w * (0.7 * u - tau) + 0.8) * u + 0.10 * v * u + 0.05 * math.sin(w * (1.8 * u - 2 * tau) + 2.0) * u
            d = EN * uc / nu
            x += math.cos(a) * math.cos(s) * d; y += math.sin(a) * d; z -= math.sin(s) * math.cos(a) * d
            P[i, j] = (x, y, Z1 - v * BOY * (1 - 0.06 * u) + z)
    return P, EN, BOY


def kumas():
    N, FW, FH, PPM, fps = 16, 144, 128, 80.0, 16
    AX, AY = 9, 193
    sc = sahne(128, 0.62); kamera(sc, FW, FH, PPM, AX, AY)
    bpy.data.lights['Gunes'].energy = 4.3; bpy.data.lights['Kontur'].energy = 0.5
    m = bpy.data.materials.new('kumas'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.72; b.inputs['Sheen Weight'].default_value = 0.25
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'renk'; nt.links.new(vc.outputs[0], b.inputs['Base Color'])
    tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); nt.links.new(vc.outputs[0], tr.inputs[0]); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 0.18
    nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes['Material Output'].inputs[0])
    kareler = []
    nu, nv = 150, 90
    F_ = [(i * (nv + 1) + j, i * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j) for i in range(nu) for j in range(nv)]
    U = np.repeat(np.arange(nu + 1) / nu, nv + 1); W = np.tile(np.arange(nv + 1) / nv, nu + 1)
    uc = 1 - 0.30 * (1 - np.abs(W * 2 - 1)); U = U * uc
    kd = np.minimum.reduce([W * 1.05, (1 - W) * 1.05, (uc - U) * 1.62 * 0.85, U * 1.62 + 0.03])       # kenara uzaklık (m)
    hac = ((np.abs(W - 0.5) * 1.05 < 0.055) & (np.abs(U - 0.36) * 1.62 < 0.33)) | ((np.abs(U - 0.36) * 1.62 < 0.055) & (np.abs(W - 0.5) * 1.05 < 0.33))
    R_ = np.where(kd < 0.020, 0.30, np.where((kd > 0.050) & (kd < 0.080), 1.0, 0.70)); R_ = np.where(hac, 1.0, R_)
    for i in range(N):
        P, EN, BOY = bayrak_agi(i / N, nu, nv)
        o = nesne('bayrak', P.reshape(-1, 3), F_, m, True)
        at = o.data.color_attributes.new('renk', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.stack([R_, R_, R_, np.ones_like(R_)], -1).astype(np.float32).ravel())
        k = yakala(sc)
        g = k[..., :3] @ np.array([0.3, 0.5, 0.2]); k[..., :3] = g[..., None] * 1.0
        kareler.append(k)
        bpy.data.objects.remove(o, do_unlink=True)
    yaz('kumas', kareler, fps, AX, AY, PPM)


def ahsap():
    return malzeme('ahsap', (0.085, 0.045, 0.022), 0.62, 0, (26, 26, 1.6), 0.25, 3.0, (0.24, 0.135, 0.065), (0.3, 0.7))


def silindir(p, q, r0, r1, mal, kes_=16):
    p, q = Vector(p), Vector(q)
    return boru([p.lerp(q, k / 10) for k in range(11)], lambda t: r0 + (r1 - r0) * t, mal, False, kes_)


def direk():
    FW, FH, PPM = 48, 236, 80.0
    AX, AY = FW / 2, 212
    sc = sahne(256); kamera(sc, FW, FH, PPM, AX, AY); golgelik(sc)
    altin = malzeme('altin', (0.83, 0.52, 0.14), 0.26, 1.0, None, 0.05, 20, (0.95, 0.66, 0.24))
    silindir((0, 0, 0), (0, 0, 3.20), 0.034, 0.028, ahsap())
    for z, r in ((3.12, 0.05), (1.98, 0.043), (3.2, 0.058)):
        silindir((0, 0, z), (0, 0, z + 0.045), r, r, altin)
    # mızrak yaprağı biçimli altın uç
    pr = [(0.0, 0.03), (0.05, 0.034), (0.10, 0.075), (0.17, 0.092), (0.28, 0.06), (0.40, 0.004)]
    V, F_ = [], []
    for z, r in pr:
        V += [(r, 0, 3.24 + z), (0, r * 0.45, 3.24 + z), (-r, 0, 3.24 + z), (0, -r * 0.45, 3.24 + z)]
    F_ = [(j * 4 + k, j * 4 + (k + 1) % 4, (j + 1) * 4 + (k + 1) % 4, (j + 1) * 4 + k) for j in range(5) for k in range(4)]
    nesne('uc', V, F_, altin)
    kirinti(60, 0.21, 8, malzeme('toprak', (0.030, 0.020, 0.012), 1.0, 0, None, 1.0, 14, (0.080, 0.054, 0.033)), (0.015, 0.05), 0.08)
    yaz('direk', [yakala(sc)], 1, AX, AY, PPM)


def mizrak():
    FW, FH, PPM = 160, 152, 72.0
    AX, AY = 112, 128
    sc = sahne(256); kamera(sc, FW, FH, PPM, AX, AY); golgelik(sc)
    yon = Vector((-0.60, 0.10, 0.80)).normalized()
    celik = malzeme('celik', (0.45, 0.47, 0.50), 0.25, 1.0, None, 0.06, 16, (0.68, 0.70, 0.73))
    ip = malzeme('ip', (0.22, 0.03, 0.025), 0.9, 0, (1, 1, 1), 0.8, 60, (0.34, 0.05, 0.04))
    silindir(yon * 0.30, yon * 2.25, 0.024, 0.020, ahsap())
    silindir(yon * 0.20, yon * 0.36, 0.030, 0.034, celik)
    silindir(yon * 2.22, yon * 2.31, 0.028, 0.016, celik)
    silindir(yon * 1.12, yon * 1.46, 0.030, 0.030, ip)
    # yaprak uç (yarısı toprakta)
    a = yon.cross(Vector((0, 1, 0))).normalized(); b = yon.cross(a)
    V = []
    for s, r in ((0.24, 0.022), (0.14, 0.066), (0.02, 0.058), (-0.2, 0.0)):
        V += [yon * s + a * r, yon * s + b * r * 0.35, yon * s - a * r, yon * s - b * r * 0.35]
    o = nesne('uc', V, [(j * 4 + k, j * 4 + (k + 1) % 4, (j + 1) * 4 + (k + 1) % 4, (j + 1) * 4 + k) for j in range(3) for k in range(4)], celik)
    kes(o)
    kirinti(110, 0.30, 12, malzeme('toprak', (0.030, 0.020, 0.012), 1.0, 0, None, 1.0, 14, (0.080, 0.054, 0.033)), (0.014, 0.055), 0.10)
    yaz('mizrak', [yakala(sc)], 1, AX, AY, PPM)


def ezik():
    N, FW, FH, PPM = 2, 288, 204, 48.0
    kareler = []
    for i in range(N):
        sc = sahne(128, 0.45); kamera(sc, FW, FH, PPM, FW / 2, FH / 2); golgelik(sc)
        bpy.data.lights['Kontur'].energy = 0.3
        rn = np.random.default_rng(50 + i)
        MM = [malzeme('ot%d' % k, c, 0.75) for k, c in enumerate(((0.030, 0.058, 0.007), (0.052, 0.078, 0.011), (0.105, 0.104, 0.026), (0.012, 0.024, 0.004)))]
        VV, FF, MI = [[] for _ in MM], [[] for _ in MM], None
        n = 9000 if HIZLI else 24000
        for _ in range(n):
            a = rn.uniform(0, 2 * math.pi)
            q = Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, i * 5.0))
            ic, dis = 0.75 + 0.35 * noise.noise(q * 1.3), 2.30 + 0.42 * noise.noise(q * 1.1 + Vector((9, 0, 0)))
            r = ic + (dis - ic) * rn.random() ** 0.8
            u = (r - ic) / (dis - ic)
            yer = noise.noise(Vector((math.cos(a) * r * 1.6, math.sin(a) * r * 1.6, 3 + i)))
            if yer < -0.28 + 0.5 * max(0, u - 0.6) or rn.random() > min(1, u / 0.18) * min(1, (1 - u) / 0.40 + 0.05):
                continue
            b = a + rn.normal(0, 0.26) + 0.7 * noise.noise(Vector((math.cos(a) * r, math.sin(a) * r, 7 + i)))
            L = rn.uniform(0.18, 0.42); w = rn.uniform(0.007, 0.014); yk = rn.uniform(0.02, 0.10)
            d = np.array([math.cos(b), math.sin(b)]); e = np.array([-d[1], d[0]])
            p = np.array([math.cos(a) * r, math.sin(a) * r])
            m = int(rn.choice(4, p=[0.38, 0.30, 0.12, 0.20])); V, F_ = VV[m], FF[m]; k0 = len(V)
            kv = rn.normal(0, 0.12)
            for s in range(5):
                t = s / 4; c = p + d * L * t + e * kv * L * t * t
                z = yk * math.sin(math.pi * min(1, t * 1.15) * 0.92) + 0.006
                g = w * (1 - t ** 2.2)
                V += [(c[0] + e[0] * g, c[1] + e[1] * g, z), (c[0] - e[0] * g, c[1] - e[1] * g, z + 0.004)]
            F_ += [(k0 + 2 * s, k0 + 2 * s + 1, k0 + 2 * s + 3, k0 + 2 * s + 2) for s in range(4)]
        for m, V, F_ in zip(MM, VV, FF):
            nesne('ot', V, F_, m)
        kareler.append(yakala(sc))
    yaz('ezik', kareler, 1, FW / 2, FH / 2, PPM, r=2.5)


def sinir():
    """Yere kazınmış iz: gerçek kabartma oluk + kıyısına yığılmış topak; tepeden bakış, yumuşak tepe ışığı (şerit her yöne döner)"""
    from kus_fx import iz_alani, SINIR_W as W, SINIR_H as H, SINIR_PPM as PPM
    sc = sahne(192)
    for o in list(sc.collection.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs[0].links):
        sc.world.node_tree.links.remove(l)
    bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.75
    L = bpy.data.lights.new('T', 'SUN'); L.energy = 1.5; L.angle = math.radians(50)
    sc.collection.objects.link(bpy.data.objects.new('T', L))
    c = bpy.data.cameras.new('K'); c.type = 'ORTHO'; c.ortho_scale = W / PPM; k = bpy.data.objects.new('K', c); k.location = (W / PPM / 2, 0, 10); sc.collection.objects.link(k); sc.camera = k
    sc.render.resolution_x, sc.render.resolution_y = W * SS, H * SS
    X, Y, oluk, damar, orta, gen = iz_alani(2)
    m, n = X.shape; Y = -Y                                                      # görüntü satırı aşağı
    ad = 2
    X, Y, oluk, damar = X[::ad, ::ad], Y[::ad, ::ad], oluk[::ad, ::ad], damar[::ad, ::ad]
    X = np.concatenate([X, X[:, :1] + W / PPM], 1); Y, oluk, damar = [np.concatenate([q, q[:, :1]], 1) for q in (Y, oluk, damar)]
    m, n = X.shape
    gi = lambda q: np.interp(X[0] % (W / PPM), (np.arange(len(q)) + 0.5) / (PPM * 2), q)[None]
    uz = np.abs(Y + gi(orta)) / gi(gen)
    from kus_fx import g2, st
    gz = [np.concatenate([q, q[:, :1]], 1) for q in g2(m, n - 1, 0.22 * PPM * 2 / ad, 61, 1.3, 0, 3)]; in_ = np.concatenate([(q := g2(m, n - 1, 0.07 * PPM * 2 / ad, 71, 1.0)), q[:, :1]], 1)
    kiyi = np.exp(-((uz + 0.35 * gz[0] - 1.45) / 0.42) ** 2) * st(-0.9, 0.9, gz[1]) * (1 - oluk)
    Z = -0.13 * oluk - 0.03 * damar + 0.045 * kiyi * (1 + 0.5 * gz[2]) + 0.006 * in_
    ix = np.arange(m * n).reshape(m, n)
    F_ = np.stack([ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:], ix[:-1, :-1]], -1).reshape(-1, 4).tolist()
    mt = bpy.data.materials.new('oluk'); mt.use_nodes = True; nt = mt.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'r'; nt.links.new(vc.outputs[0], b.inputs['Base Color']); nt.links.new(vc.outputs[1], b.inputs['Alpha'])
    o = nesne('oluk', np.stack([X, Y, Z], -1).reshape(-1, 3), F_, mt, True)
    r = np.clip(0.20 + 0.20 * kiyi + 0.05 * gz[2] + 0.04 * in_, 0.05, 0.6) * (1 - 0.93 * oluk ** 0.6)
    # oluğun çevresi koparılmış, kararmış toprak; dışa doğru saydam
    al = np.maximum.reduce([np.clip(oluk * 1.7, 0, 0.96), np.clip(kiyi * 1.5, 0, 0.92), 0.36 * np.exp(-(uz / 2.0) ** 2) * st(-1.6, 1.0, gz[1])])
    o.data.color_attributes.new('r', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.stack([r, r, r, al], -1).astype(np.float32).ravel())
    rn = random.Random(3)
    MM = [malzeme('g%d' % i, (q * 0.55,) * 3, 1.0, 0, None, 0.8, 12, (q,) * 3) for i, q in enumerate((0.30, 0.20, 0.42))]
    AG = []
    for i in range(18):
        a = tas_agi(1.0, 200 + i, 2, 0.17, 12); a.materials.append(MM[i % 3]); AG.append(a)
    N = 3200
    for i in range(N):
        x = rn.random() * W / PPM; j = int(x * PPM * 2) % len(orta); g = float(gen[j])
        if rn.random() > 0.25 + 9 * g:
            continue
        yn = rn.choice((-1, 1)); s = 0.007 + 0.036 * rn.random() ** 4
        y = -float(orta[j]) + yn * (g * rn.uniform(0.75, 1.25) + 0.35 * g * abs(rn.gauss(0, 1)) + 0.10 * rn.random() ** 4)
        for kx in (-W / PPM, 0, W / PPM):
            if -0.2 < x + kx < W / PPM + 0.2:
                o = bpy.data.objects.new('k', AG[i % 18]); o.location = (x + kx, y, s * 0.35); o.scale = (s, s * 0.85, s * 0.8); o.rotation_euler = (i * 1.7, i * 2.3, i * 0.9); sc.collection.objects.link(o)
    k = yakala(sc)
    k = k * np.clip(np.minimum(np.arange(H), H - 1 - np.arange(H)) / 8 - 0.25, 0, 1)[:, None, None]
    a = np.clip(k[..., 3:], 0, 1); g = (k[..., :3] / np.maximum(a, 1e-4)).mean(-1, keepdims=True)
    g = np.where(a > 0.004, g, 0.3)
    g = np.where(g <= 0.0031308, g * 12.92, 1.055 * np.maximum(g, 1e-6) ** (1 / 2.4) - 0.055)
    o = (np.clip(np.concatenate([g, g, g, a], -1), 0, 1) * 255 + 0.5).astype(np.uint8)[None]
    np.savez_compressed(os.path.join(ARA, 'sinir.npz'), k=o, m=json.dumps(dict(fps=1, ax=0, ay=H / 2, ppm=PPM)))
    print('YAZILDI sinir', o.shape, flush=True)


for a in A:
    globals()[a]()
