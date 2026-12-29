# Harita çekimleri: oyunun 3B kıtası üstünde sinema kamerası (açılış dalışı + final yükselişi)
#   blender -b <VERI>/kita_autumn.blend -P harita.py -- --test=ad[,ad] | --cekim=dalis|final [--frames=a-b] [--samples=48] [--scale=50] [--out=klasör]
import bpy, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

BURASI = os.path.dirname(os.path.abspath(__file__))
VERI = os.environ['LOCALAPPDATA'].replace('\\', '/') + '/Temp/osm'
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda k, d=None: next((a.split('=', 1)[1] for a in A if a.startswith(f'--{k}=')), d)
sc = bpy.context.scene
D = json.load(open(f'{VERI}/kita_autumn.json'))
M = np.array(D['merkez'])
ER, EN = np.array((-1., 1.)) / math.sqrt(2), np.array((-1., -1.)) / math.sqrt(2)   # ekran sağı / kuzey (oyun kamerasına göre)


def dunya(r, n, z=0.):
    """harita ekseni (sağ, kuzey) → Blender konumu"""
    p = M + ER * r + EN * n
    return Vector((p[0], p[1], z))


def yon(r, n, z):
    v = Vector((*(ER * r + EN * n), z))
    return v.normalized()


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'
    p.get_devices()
    for d in p.devices:
        d.use = d.type == 'OPTIX'
    sc.cycles.device = 'GPU'


def isik(elev=20., az=-13., guc=7.2):
    """Alçak akşam güneşi: kuzeybatıdan (arkadan) gelir, denizde ışık yolu ve uzun gölge verir"""
    a, e = math.radians(az), math.radians(elev)
    d = yon(math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))
    s = bpy.data.objects['Sun']
    s.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    s.data.energy, s.data.angle, s.data.color = guc, math.radians(.9), (1., .66, .36)
    r = bpy.data.objects.get('SceneRim')
    if r:
        r.data.energy = 0.
    w = sc.world.node_tree
    N, L = w.nodes, w.links
    N.clear()
    o, bg = N.new('ShaderNodeOutputWorld'), N.new('ShaderNodeBackground')
    sky = N.new('ShaderNodeTexSky')
    sky.sky_type, sky.sun_disc = 'MULTIPLE_SCATTERING', False
    sky.sun_elevation = e
    sky.sun_rotation = math.atan2(d.x, d.y)
    sky.air_density, sky.aerosol_density, sky.ozone_density, sky.altitude = 1.2, 2.2, 1.6, 300.
    bg.inputs[1].default_value = .17
    tn = N.new('ShaderNodeMix')
    tn.data_type, tn.blend_type = 'RGBA', 'MULTIPLY'
    tn.inputs[0].default_value = 1.
    cs = [q for q in tn.inputs if q.type == 'RGBA']
    cs[1].default_value = (1.04, .92, .78, 1)
    L.new(sky.outputs[0], cs[0])
    L.new(next(q for q in tn.outputs if q.type == 'RGBA'), bg.inputs[0])
    L.new(bg.outputs[0], o.inputs[0])
    return d


def puslu(yogun=.0009, renk=(1., .70, .44)):
    """Bileşim yerine kamera ışınına uzaklık pusu: sahnedeki bütün malzemelere hava perspektifi"""
    for m in bpy.data.materials:
        nt = m.node_tree
        if not nt:
            continue
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
        if not out or not out.inputs[0].links or nt.nodes.get('PUS'):
            continue
        src = out.inputs[0].links[0].from_socket
        lp, em, mx, ex = nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeMath')
        cd = nt.nodes.new('ShaderNodeCameraData')
        mu, om, k = nt.nodes.new('ShaderNodeMath'), nt.nodes.new('ShaderNodeMath'), nt.nodes.new('ShaderNodeMath')
        mx.name = 'PUS'
        mu.operation, ex.operation, om.operation, k.operation = 'MULTIPLY', 'EXPONENT', 'SUBTRACT', 'MULTIPLY'
        mu.name = 'PUSK'
        mu.inputs[1].default_value = -yogun
        nt.links.new(cd.outputs['View Distance'], mu.inputs[0])
        nt.links.new(mu.outputs[0], ex.inputs[0])
        om.inputs[0].default_value = 1.
        nt.links.new(ex.outputs[0], om.inputs[1])
        nt.links.new(om.outputs[0], k.inputs[0])
        nt.links.new(lp.outputs['Is Camera Ray'], k.inputs[1])
        bs = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED' and n.inputs['Alpha'].links), None)
        if bs:      # saydam kıyı sahanlığı: pus yalnız görünen kısımda (hale olmaz)
            k2 = nt.nodes.new('ShaderNodeMath')
            k2.operation = 'MULTIPLY'
            nt.links.new(k.outputs[0], k2.inputs[0])
            nt.links.new(bs.inputs['Alpha'].links[0].from_socket, k2.inputs[1])
            k = k2
        em.inputs[0].default_value, em.inputs[1].default_value = (*renk, 1), .80
        nt.links.new(k.outputs[0], mx.inputs[0])
        nt.links.new(src, mx.inputs[1])
        nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs[0])


def pus_ayar(z):
    """alçakta yoğun akşam pusu, yükseldikçe açılan hava"""
    k = float(np.interp(z, [10, 40, 90, 180, 300], [.0022, .0013, .0007, .00030, .00022]))
    for m in bpy.data.materials:
        n = m.node_tree.nodes.get('PUSK') if m.node_tree else None
        if n:
            n.inputs[1].default_value = -k


def deniz_buyut(r=40000.):
    o = bpy.data.objects['okyanus']
    next(n for n in o.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = .25
    b = next(n for n in o.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value, b.inputs['IOR'].default_value = (.006, .070, .105, 1), 1.24
    for v in o.data.vertices:
        v.co.x, v.co.y = math.copysign(r, v.co.x), math.copysign(r, v.co.y)
    o.data.update()


def bulut(z0=78., H=30., R=900., yog=.55, esik=.50, acik=62., tohum=0.):
    """Hacimli kümülüs tabakası: düz taban, kabarık tepe; adanın ortası açık kalır"""
    me = bpy.data.meshes.new('bulut')
    x, y = M
    v = [(x + a * R, y + b * R, z0 + c * H) for a in (-1, 1) for b in (-1, 1) for c in (0, 1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    o = bpy.data.objects.new('bulut', me)
    sc.collection.objects.link(o)
    m = bpy.data.materials.new('bulut')
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    N.clear()

    def mt(op, a, b=None, c=None, clamp=False):
        n = N.new('ShaderNodeMath')
        n.operation, n.use_clamp = op, clamp
        for s_, q in zip(n.inputs, (a, b, c)):
            if q is None:
                continue
            if isinstance(q, (int, float)):
                s_.default_value = q
            else:
                L.new(q, s_)
        return n.outputs[0]

    def rng(v_, a, b, c=0., d=1.):
        n = N.new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        L.new(v_, n.inputs[0])
        for i, q in enumerate((a, b, c, d)):
            n.inputs[i + 1].default_value = q
        return n.outputs[0]
    g = N.new('ShaderNodeNewGeometry')
    sp = N.new('ShaderNodeSeparateXYZ')
    L.new(g.outputs['Position'], sp.inputs[0])
    kay = N.new('ShaderNodeVectorMath')
    kay.operation = 'ADD'
    kay.name = 'KAY'
    kay.inputs[1].default_value = (tohum * 137., tohum * 71., 0)
    L.new(g.outputs['Position'], kay.inputs[0])

    def nz(f, det, r=.55):
        n = N.new('ShaderNodeTexNoise')
        L.new(kay.outputs[0], n.inputs['Vector'])
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = f, det, r
        return n.outputs[0]
    h = mt('DIVIDE', mt('SUBTRACT', sp.outputs[2], z0), H)
    kap, ayr, ince = nz(.0105, 3), nz(.036, 6, .58), nz(.16, 5, .62)
    dx, dy = mt('SUBTRACT', sp.outputs[0], x), mt('SUBTRACT', sp.outputs[1], y)
    uz = mt('SQRT', mt('ADD', mt('MULTIPLY', dx, dx), mt('MULTIPLY', dy, dy)))
    orta = rng(uz, acik * .55, acik * 1.9, .17, 0.)        # adanın ortası açık
    d = mt('ADD', mt('MULTIPLY', kap, .62), mt('MULTIPLY', ayr, .50))
    d = mt('ADD', d, mt('MULTIPLY', ince, .13))
    prof = mt('ADD', mt('MULTIPLY', h, .26), mt('ADD', orta, esik + .10))
    d = mt('SUBTRACT', d, prof)
    d = mt('MULTIPLY', mt('MULTIPLY', d, 9., clamp=True), mt('MULTIPLY', rng(h, 0., .10), yog))
    pv = N.new('ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (.99, .985, .98, 1)
    pv.inputs['Anisotropy'].default_value = .35
    L.new(d, pv.inputs['Density'])
    ot = N.new('ShaderNodeOutputMaterial')
    L.new(pv.outputs[0], ot.inputs['Volume'])
    me.materials.append(m)
    return o


def temizle(ad, kosul):
    """birleşik ağdaki tek tek parçalardan (taş, ağaç) koşula uyanları yerin altına indirir: savaş koridoru açılır"""
    o = bpy.data.objects[ad]
    me = o.data
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    L = np.arange(len(v))
    while True:                                 # bağlı parçalar: en küçük etiketi yay
        m = np.minimum(L[e[:, 0]], L[e[:, 1]])
        y = L.copy()
        np.minimum.at(y, e[:, 0], m)
        np.minimum.at(y, e[:, 1], m)
        y = y[y]
        if (y == L).all():
            break
        L = y
    W_ = np.array(o.matrix_world)
    w = v @ W_[:3, :3].T + W_[:3, 3]
    n = np.bincount(L, minlength=len(v)).clip(1)
    c = np.stack([np.bincount(L, w[:, k], len(v)) / n for k in (0, 1)], -1)[L] - M
    k = kosul(c @ ER, c @ EN)
    v[k, 2] -= 60.
    me.vertices.foreach_set('co', v.ravel())
    me.update()
    print('TEMİZ', ad, int(k.sum()), 'nokta', flush=True)


def kamera(pos, hedef, mm=28., roll=0.):
    c = sc.camera
    c.data.type, c.data.lens, c.data.sensor_width, c.data.sensor_fit = 'PERSP', mm, 24., 'HORIZONTAL'
    c.data.clip_start, c.data.clip_end = .2, 90000.
    c.location = pos
    q = (hedef - pos).to_track_quat('-Z', 'Y')
    c.rotation_mode = 'QUATERNION'
    c.rotation_quaternion = q @ Matrix.Rotation(roll, 3, 'Z').to_quaternion()


def ayar(samples=48, scale=100, res=(1080, 1920)):
    r, c = sc.render, sc.cycles
    sc.render.engine = 'CYCLES'
    gpu()
    r.resolution_x, r.resolution_y, r.resolution_percentage = *res, scale
    r.film_transparent = False
    r.use_persistent_data = True
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, .02
    c.use_denoising, c.denoiser = True, 'OPTIX'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.volume_bounces = 6, 3, 2, 12, 4
    if hasattr(c, 'volume_step_rate'):
        c.volume_step_rate, c.volume_max_steps = 1., 256
    c.pixel_filter_type, c.filter_width = 'BLACKMAN_HARRIS', 1.4
    sc.view_settings.view_transform, sc.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
    sc.view_settings.exposure = .1
    r.image_settings.file_format, r.image_settings.quality = 'JPEG', 96


W = lambda r, n, yon=False: (0 if yon else 1) * M + np.asarray(r, float)[..., None] * ER + np.asarray(n, float)[..., None] * EN
ORTA = tuple(float(x) for x in arg('orta', '-24,-5').split(','))      # savaşın kurulduğu açık ova (harita ekseni)
KIZIL, MAVI = (1., .022, .008), (.030, .20, 1.)


def ordulari_kur(H, n_kol=430):
    """sekiz kaleden ortaya sekiz kol: dört güney kalesi kızıl (Osmanlı), dört kuzey kalesi mavi/beyaz (Haçlı)"""
    import haritaordu as ho
    kol = []
    for taraf in (-1, 1):
        S = sorted([z for z in D['bolgeler'] if z['spawn'] and (z['rn'][1] > 0) == (taraf > 0)], key=lambda z: z['rn'][0])
        for i, z in enumerate(S):
            hed = {-1: 39, 1: 40}[taraf]
            p = ho.yol(D, z['id'], hed) or [z['id'], hed]
            C = {q['id']: q['rn'] for q in D['bolgeler']}
            la = (i - 1.5) * 4.3
            P = [(C[z['id']][0] * .96, C[z['id']][1] * .94)] + [(C[k][0] + la * .45, C[k][1]) for k in p[1:-1]] + [(ORTA[0] + la * 1.25, ORTA[1] + taraf * 11.5), (ORTA[0] + la, ORTA[1] + taraf * 5.5), (ORTA[0] + la, ORTA[1] + taraf * .1)]
            Y = ho.egri(P)
            L = (len(Y) - 1) * .25
            kol.append(dict(yol=Y, taraf=taraf, n=n_kol, w=3.4, s0=L - 14.5, v=2.85, yay=.95, bosluk=.35))
    for taraf, P, n, w in ((-1, [(-27, -58), (-26, -41), (-21, -27), (-21.5, -17), (ORTA[0], ORTA[1] - 7), (ORTA[0], ORTA[1] - .1)], 1500, 12.5),
                            (1, [(-46, 44), (-36, 30), (-28.5, 14), (-26, 7), (ORTA[0], ORTA[1] + 5), (ORTA[0], ORTA[1] + .1)], 1250, 11.)):
        Y = ho.egri(P)
        kol.append(dict(yol=Y, taraf=taraf, n=n, w=w, s0=(len(Y) - 1) * .25 - 14.5, v=2.85, yay=.45, bosluk=.35))
    o = ho.Ordular(H, W, kol, ORTA)
    print('ORDU', o.n, 'asker', flush=True)
    return o


FPS = 24
YUK_N, YUK_T0 = 133, 3.5                    # haritadaki yükseliş: 133 kare; ordular t=3.5 sn'de karşı karşıya, ~5 sn'de çarpışır
Z0, Z1 = 20., 252.


def kam_z(z):
    """yükseklikten kamera: savaş meydanından bütün adaya açılan, hafif sarmal tek yol"""
    q = float(np.clip(math.log(z / 3.9) / math.log(252 / 3.9), 0, 1))
    don = math.radians(30) * (1 - q) ** 1.4
    uz = 7.2 + z * (.98 - .13 * q)                                # savaş merkezine yatay uzaklık
    hn = (ORTA[1] + 1.5) * (1 - q) - 1. * q
    hr_ = ORTA[0] * (1 - float(np.clip((q - .35) / .65, 0, 1)) ** 1.5)
    pr, pn = hr_ + math.sin(don) * uz * .55, (ORTA[1] - 14.5) * (1 - q) ** 3 + (hn - uz) * (1 - (1 - q) ** 3)
    return (pr, pn, z + float(H_(pr, pn)) * (1 - q)), (hr_, hn + 14 * (1 - q) ** 2, 2.2 * (1 - q) ** 4), 21 + 11 * q


def yukselis(m):
    """m: 0..132. Üstel yükseliş (her saniye aynı oranda uzaklaşma), başta hızlı girer, sonda yumuşar"""
    u = m / (YUK_N - 1)
    e = .40 * u * (2 - u) + .60 * u * u * (3 - 2 * u)
    return kam_z(Z0 * math.exp(math.log(Z1 / Z0) * e))


H_ = None
TEST = {   # ad: (konum (r, n, z), hedef (r, n, z), mm)
    'ada': ((14, -238, 168), (0, 26, 0), 27),
    'ada2': ((0, -205, 250), (0, -2, 0), 32),
}


def plan(samples, scale):
    """tepeden düz plan: bölge numaralarıyla (yerleşim kararı için)"""
    c = sc.camera
    c.data.type, c.data.ortho_scale = 'ORTHO', 120.
    c.location = dunya(0, 0, 300)
    c.rotation_mode = 'QUATERNION'
    c.rotation_quaternion = Matrix((Vector((*ER, 0)), Vector((*EN, 0)), Vector((0, 0, 1)))).transposed().to_quaternion()
    sc.render.resolution_x = sc.render.resolution_y = 1400


if __name__ == '__main__':
    sys.path.insert(0, BURASI)
    import haritaordu as ho
    isik()
    ayar(int(arg('samples', 40)), int(arg('scale', 50)), tuple(int(x) for x in arg('res', '1080x1920').split('x')))
    H = ho.Arazi(D['merkez'])
    out = arg('out', VERI + '/test')
    os.makedirs(out, exist_ok=True)
    if '--plan' in A:
        plan(16, 100)
        sc.render.filepath = f'{out}/plan.jpg'
        bpy.ops.render.render(write_still=True)
        sys.exit()
    kor = lambda g: (lambda r, n: (np.abs(r - np.interp(n, [-60, -41, -27, -17, 3, 14, 30, 44], [-27, -26, -21, -21.5, -24, -28.5, -36, -46])) < g) & (n > -62) & (n < 46))
    temizle('cont_rocks', kor(9.))
    temizle('cont_forest', kor(6.6))
    o = ordulari_kur(H)
    toz = ho.Toz()
    sn = ho.Sinirlar(D, H, W, lambda z: KIZIL if z['rn'][1] < ORTA[1] + 1.5 * math.sin(z['id'] * 2.1) else MAVI, orta=ORTA)
    puslu()
    deniz_buyut()
    if '--bulutsuz' not in A:
        bulut()

    def kare(k, yol):
        """yükselişin k. karesi"""
        t = YUK_T0 + k / FPS
        o.guncelle(t)
        sn.ac(0 if '--sinirsiz' in A else np.interp(k, [0, 6, 40, 100, 132], [2, 5, 34, 118, 150]))     # sınırlar savaş meydanından dışa doğru yanar
        p, h, mm = yukselis(k)
        kamera(dunya(*p), dunya(*h), mm)
        pus_ayar(p[2])
        bpy.context.view_layer.update()
        toz.ordudan(o, t, sc.camera, oran=5, guc=.50 * float(np.interp(p[2], [4, 30, 120], [.75, 1, .55])))
        sc.render.filepath = yol
        bpy.ops.render.render(write_still=True)
    H_ = H
    ada_ = '--adakat' in A                  # ada maskesi: kara beyaz, deniz siyah (gerçekçilik geçişinin renk kılavuzu için)
    if '--sinirkat' in A or ada_:           # yalnız parlayan sınırlar: ışıklar kapalı, siyah arazi (kapanma doğru kalır), ekleme katmanı
        for q in bpy.data.objects:
            if q.type == 'LIGHT':
                q.hide_render = True
            if q.name.split('.')[0] in ('bulut', 'ordular', 'ho_toz', 'cont_grass', 'cont_litter', 'cont_litter_field', 'cont_lake_leaves', 'cont_forest') + (() if ada_ else ('okyanus',)):
                q.hide_render = True
        for m in bpy.data.materials:
            if not m.node_tree:
                continue
            if m.name == 'ho_sinir' and not ada_:            # pus bu katmana karışmasın
                p_ = m.node_tree.nodes['PUS'].inputs[0]
                for l_ in list(p_.links):
                    m.node_tree.links.remove(l_)
                p_.default_value = 0.
                continue
            out_ = next((n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
            if out_ and out_.inputs[0].links:
                e_ = m.node_tree.nodes.new('ShaderNodeEmission')
                e_.inputs[0].default_value, e_.inputs[1].default_value = (0, 0, 0, 1), 0.
                sig_ = any(n.type == 'BSDF_PRINCIPLED' and n.inputs['Alpha'].links for n in m.node_tree.nodes)          # saydam kıyı sahanlığı = deniz
                if ada_ and not sig_ and not any(m.name in [k.name for k in q.data.materials if k] for q in bpy.data.objects if q.name.startswith('okyanus') and q.type == 'MESH'):
                    e_.inputs[0].default_value, e_.inputs[1].default_value = (1, 1, 1, 1), 1.
                m.node_tree.links.new(e_.outputs[0], out_.inputs[0])
        w_ = sc.world.node_tree
        next(n for n in w_.nodes if n.type == 'BACKGROUND').inputs[1].default_value = 0.
        sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = 'Standard', 'None', 0.
        sc.cycles.use_denoising, sc.cycles.max_bounces = False, 0
        sc.cycles.use_adaptive_sampling = False
        toz.ordudan = lambda *a, **k: None
        o.guncelle = lambda t: None
    if '--profil' in A:
        import time
        def olc_(ad, f):
            q = time.time()
            f()
            print(f'PROFIL {ad}: {time.time() - q:.2f}', flush=True)
        ren = lambda: bpy.ops.render.render(write_still=False)
        kare(60, f'{out}/p0.jpg')
        c_ = sc.cycles
        print('ayarlar', [x for x in dir(c_) if 'volume' in x], flush=True)
        for bi, st in ((False, 1.), (True, 1.), (True, 4.)):
            if hasattr(c_, 'volume_biased'):
                c_.volume_biased = bi
            c_.volume_step_rate = st
            ren()
            o.guncelle(5.2 + st * .1)
            olc_(f'yanlı={bi} adım={st}', ren)
            kare(61, f'{out}/p_{int(bi)}_{int(st)}.jpg')
    if '--masa' in A:                       # sefer masası için: tepeden, bulutsuz, ordusuz tam ada
        c = sc.camera
        b_ = bpy.data.objects.get('bulut')
        o.ob.hide_render = toz.ob.hide_render = True
        if b_:
            b_.hide_render = True
        sn.ac(200)
        pus_ayar(9999)
        rx, ry = sc.render.resolution_x, sc.render.resolution_y
        c.data.type, c.data.ortho_scale = 'ORTHO', 214.
        c.data.clip_start, c.data.clip_end = .2, 90000.
        c.location = dunya(0, 0, 400)
        c.rotation_mode = 'QUATERNION'
        c.rotation_quaternion = Matrix((Vector((*ER, 0)), Vector((*EN, 0)), Vector((0, 0, 1)))).transposed().to_quaternion()
        sc.render.resolution_x = sc.render.resolution_y = 1400
        sc.render.resolution_percentage = 100
        sc.render.filepath = f'{out}/masa.jpg'
        bpy.ops.render.render(write_still=True)
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = rx, ry, int(arg('scale', 50))
        c.data.type = 'PERSP'
        o.ob.hide_render = toz.ob.hide_render = False
        if b_:
            b_.hide_render = False
    if arg('kareler'):
        a = arg('kareler')
        L = range(*[int(x) for x in a.split(':')]) if ':' in a else [int(x) for x in a.split(',')]
        for k in L:
            y = f'{out}/f{k:03d}.jpg'
            if '--devam' in A and os.path.exists(y):
                continue
            kare(k, y)
            print('KARE', k, flush=True)
    t = float(arg('t', 2.))
    for k in arg('test', '').split(','):
        if k in TEST:
            o.guncelle(t)
            sn.ac(float(arg('sinir', 60)))
            p, h, mm = TEST[k]
            kamera(dunya(*p), dunya(*h), mm)
            pus_ayar(p[2])
            bpy.context.view_layer.update()
            toz.ordudan(o, t, sc.camera)
            sc.render.filepath = f'{out}/{k}.jpg'
            bpy.ops.render.render(write_still=True)
            print('TEST', k, flush=True)
