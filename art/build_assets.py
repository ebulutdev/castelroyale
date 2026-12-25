# Kule İttifakı — Blender varlık üretici
# Tüm modeller prosedürel olarak kurulur ve Cycles (GPU) ile oyunun izometrik
# açısından (45° yükseklik) render edilir. Çıktılar: client/assets/
#
# Kullanım:
#   blender -b -P art/build_assets.py -- [all|ground|props|towers|units|icons|cards|clouds|poses|closeup|repack] [--fast] [--only=soldier,knight_red]
#   --trial=KLASÖR deneme çıktısı: oyunun varlıklarına, manifestine ve devam kaydına dokunmaz
#   --look=eski    yüzey ayrıntısı ve temas gölgesi olmadan (önce/sonra karşılaştırması)

import bpy, bmesh, math, json, os, sys, random
import numpy as np
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FAST = '--fast' in ARGS
# Kalite: --quality=draft|final (--fast = draft). Tüm render ayarları RENDER_PROFILES'tan gelir.
QUALITY = next((a.split('=', 1)[1] for a in ARGS if a.startswith('--quality=')), 'draft' if FAST else 'final')
FAST = FAST or QUALITY == 'draft'
RENDER_PROFILES = {
    #            tür:     örnek, adaptif eşik
    'draft': {'units': {'samples': 24, 'thresh': 0.04}, 'world': {'samples': 32, 'thresh': 0.03},
              'ground': {'samples': 32, 'thresh': 0.03}, 'icons': {'samples': 32, 'thresh': 0.025},
              'flames': {'samples': 32, 'thresh': 0.03}, 'snowfx': {'samples': 32, 'thresh': 0.03}},
    'high':  {'units': {'samples': 64, 'thresh': 0.018}, 'world': {'samples': 64, 'thresh': 0.018},
              'ground': {'samples': 96, 'thresh': 0.015}, 'icons': {'samples': 96, 'thresh': 0.015},
              'flames': {'samples': 64, 'thresh': 0.018}, 'snowfx': {'samples': 48, 'thresh': 0.018}},
    'final': {'units': {'samples': 288, 'thresh': 0.008}, 'world': {'samples': 640, 'thresh': 0.005},
              'ground': {'samples': 640, 'thresh': 0.005}, 'icons': {'samples': 512, 'thresh': 0.005},
              'flames': {'samples': 256, 'thresh': 0.008}, 'snowfx': {'samples': 128, 'thresh': 0.01}},
    'ultra': {'units': {'samples': 512, 'thresh': 0.005}, 'world': {'samples': 1024, 'thresh': 0.004},
              'ground': {'samples': 768, 'thresh': 0.005}, 'icons': {'samples': 768, 'thresh': 0.004},
              'flames': {'samples': 384, 'thresh': 0.006}, 'snowfx': {'samples': 256, 'thresh': 0.008}},
}
TARGETS = [a for a in ARGS if not a.startswith('--')] or ['all']
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
TRIAL_DIR = next((os.path.abspath(a.split('=', 1)[1]) for a in ARGS if a.startswith('--trial=')), None)
OUT = os.path.join(TRIAL_DIR, 'assets') if TRIAL_DIR else os.path.join(ROOT, 'client', 'assets')
TMP = os.path.join(TRIAL_DIR, '_tmp') if TRIAL_DIR else os.path.join(os.environ.get('LOCALAPPDATA') or os.path.join(ROOT, 'art'), 'Temp', 'kule_ittifaki_art_tmp')
# Yüzey ayrıntısı (dokuma, çizik, kir, aşınma) ve temas gölgesi. fp/common.py bunu kapatır: göz modu rengi köşelere
# pişirir, ince desen orada leke olur; mikro dokuyu istemcinin kendi malzemesi verir.
NEW_LOOK = globals().get('SURFACE_DETAIL', True) and '--look=eski' not in ARGS
os.makedirs(os.path.join(OUT, 'sprites'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'icons'), exist_ok=True)
os.makedirs(TMP, exist_ok=True)

def want(t):
    return 'all' in TARGETS or t in TARGETS

# ---------------------------------------------------------------- projeksiyon
SQ2 = math.sqrt(2)
PPU1 = 48 * SQ2                      # k=1'de metre başına piksel (oyundaki TW=96)
ELEV = math.radians(45)              # kuş bakışına yakın
TH2 = PPU1 / SQ2 * math.sin(ELEV)    # ızgara birimi başına dikey piksel (k=1)
D = Vector((math.cos(ELEV) / SQ2, math.cos(ELEV) / SQ2, math.sin(ELEV)))  # kameraya doğru
F = -D
R = Vector((1, -1, 0)).normalized()  # ekran sağı
U = F.cross(R)                       # ekran yukarısı
SUN = Vector((-0.35, 0.78, 1.0)).normalized()  # güneşe doğru (sol-ön üst), oyun koordinatı
# Oyunun ızgarası Blender'a göre aynalı: Blender (X,Y) = oyun (gy,gx).
# Tüm nesneler MIRROR boşluğuna bağlanır; kamera Blender'da sağ el kuralıyla çalışır.
RB = Vector((-1, 1, 0)).normalized()
SUNB = Vector((SUN.y, SUN.x, SUN.z))
LDIR = -SUNB
MIRROR = None

def B(p):
    return (p[1], p[0], p[2])

def screen_off(p, a, k=1.0):
    d = Vector(p) - Vector(a)
    return [round(d.dot(R) * PPU1 * k, 2), round(-d.dot(U) * PPU1 * k, 2)]

TEAM = {
    'red':  {'roof': (0.42, 0.10, 0.055), 'cloth': (0.50, 0.035, 0.03), 'paint': (0.42, 0.06, 0.04)},
    'blue': {'roof': (0.075, 0.14, 0.36), 'cloth': (0.035, 0.11, 0.48), 'paint': (0.05, 0.13, 0.40)},
}

# ---------------------------------------------------------------- sahne
sc = bpy.context.scene
MAT = {}
MAT_REMAP = {}   # birlik render'ında genel malzeme adlarını birliğe özel (u_*) malzemelere yönlendirir

def clear_all():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)
    for block in (bpy.data.meshes, bpy.data.lights, bpy.data.cameras, bpy.data.images):
        for b in list(block):
            if b.users == 0:
                block.remove(b)

def setup_gpu():
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for dev_type in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = dev_type
                prefs.get_devices()
                devs = [d for d in prefs.devices if d.type == dev_type]
                if devs:
                    # RTX 5070 Ti (OptiX) tek başına: CPU fallback kapalı, tam GPU gücü
                    for d in prefs.devices:
                        d.use = (d.type == dev_type)
                    sc.cycles.device = 'GPU'
                    print('GPU:', dev_type, [d.name for d in prefs.devices if d.use])
                    return dev_type
            except Exception as e:
                print('gpu try failed', dev_type, e)
    except Exception as e:
        print('GPU setup error', e)
    if '--allow-cpu' in ARGS:
        sc.cycles.device = 'CPU'
        return 'CPU'
    raise RuntimeError('RTX OptiX/CUDA GPU cihazı bulunamadı (CPU fallback kapalı)!')

def configure_denoise(dev=None, device_gpu=True):
    """Gürültü giderme: albedo + normal kılavuzlu. OIDN 'ACCURATE' kılavuzları önceden temizler (dokuma ve derz korunur)."""
    c = sc.cycles
    c.use_denoising = True
    for k, v in (('denoiser', 'OPENIMAGEDENOISE'), ('denoising_use_gpu', device_gpu), ('denoising_prefilter', 'ACCURATE'),
                 ('denoising_quality', 'HIGH'), ('denoising_input_passes', 'RGB_ALBEDO_NORMAL')):
        if hasattr(c, k):
            try:
                setattr(c, k, v)
            except TypeError as e:
                print('gürültü giderme ayarı atlandı:', k, e)

class standard_view:
    """Kayıtta ton eşlemesini kapatır; istisna olsa bile sahne ayarını geri koyar."""
    def __enter__(self):
        vs = sc.view_settings
        self.old = (vs.view_transform, vs.look, vs.exposure)
        vs.view_transform, vs.look, vs.exposure = 'Standard', 'None', 0.0
    def __exit__(self, *_):
        vs = sc.view_settings
        vs.view_transform, vs.look, vs.exposure = self.old

def configure_gpu_render():
    """RTX 5070 Ti OptiX için üst düzey Cycles ayarları:
    Blackman-Harris keskin piksel filtresi, Filter Glossy 0.5, RGB_ALBEDO_NORMAL denoiser,
    adaptif örnekleme, tam GI (ultra) ve persistent data (sahne GPU VRAM'inde sabit kalır)."""
    c = sc.cycles
    is_ultra = (QUALITY == 'ultra')
    c.use_adaptive_sampling = True
    c.adaptive_min_samples = 48 if is_ultra else (32 if not FAST else 8)
    for k, v in (('use_light_tree', True), ('sample_clamp_direct', 0.0), ('sample_clamp_indirect', 6.0 if is_ultra else 8.0),
                 ('pixel_filter_type', 'BLACKMAN_HARRIS'), ('filter_width', 1.15 if is_ultra else 1.25), ('blur_glossy', 0.45 if is_ultra else 0.5),
                 ('max_bounces', 14 if is_ultra else 10), ('diffuse_bounces', 6 if is_ultra else 5),
                 ('glossy_bounces', 6 if is_ultra else 6), ('transmission_bounces', 8 if is_ultra else 4),
                 ('transparent_max_bounces', 24 if is_ultra else 16), ('volume_bounces', 4 if is_ultra else 2),
                 ('use_auto_tile', True), ('tile_size', 4096 if is_ultra else 2048),
                 ('caustics_reflective', False), ('caustics_refractive', False)):
        if hasattr(c, k):
            setattr(c, k, v)
    sc.render.use_persistent_data = True
    sc.render.use_motion_blur = False

def render_profile(kind):
    """RENDER_PROFILES[kalite][tür] ayarlarını sahneye uygular (build_assets.py → RENDER_PROFILES)."""
    p = RENDER_PROFILES[QUALITY][kind]
    sc.cycles.samples = p['samples']
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = p['thresh']
    return p

def setup_scene():
    clear_all()
    sc.render.engine = 'CYCLES'
    dev = setup_gpu()
    render_profile('world')
    sc.cycles.use_denoising = True
    configure_denoise(dev)
    configure_gpu_render()
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    # Çizim her zaman AgX ile 8 bite iner; sonraki bütün kayıtlar standard_view() ile (ikinci ton eşlemesi yok).
    # Ayar bulunamazsa sessizce başka eğriye düşme: varlıklar arasında renk farkı oluşur.
    sc.display_settings.display_device = 'sRGB'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    sc.view_settings.use_curve_mapping = False

    # Fiziksel kuzey gökyüzü (Multiple Scattering Nishita modeli fiziksel W/sr/m² ölçeğindedir → 0.045 ile
    # sahne parlaklığına normalize edilerek derin Northgard gölgeleri ve doygun renkler korunur!)
    world = bpy.data.worlds.new('W') if not bpy.data.worlds else bpy.data.worlds[0]
    sc.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    bg = wnt.nodes.new('ShaderNodeBackground')
    bg.name = 'Background'
    sky = wnt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_disc = False
    sky.sun_elevation = math.radians(38.0)
    sky.sun_rotation = math.radians(145.0)
    sky.air_density = 1.15
    sky.ozone_density = 1.8
    sky.altitude = 450.0
    # Fiziksel gökyüzünü sahne ışık aralığına ölçekle (aşırı patlama/pastel solma önlenir)
    wscale = wnt.nodes.new('ShaderNodeMix')
    wscale.data_type = 'RGBA'
    wscale.blend_type = 'MULTIPLY'
    sock(wscale, 'Factor', typ='VALUE').default_value = 1.0
    wnt.links.new(sky.outputs['Color'], sock(wscale, 'A', typ='RGBA'))
    sock(wscale, 'B', typ='RGBA').default_value = (0.042, 0.046, 0.056, 1.0)
    # Serin kuzey fiyort gökyüzü dolgusu ile dengele
    wmix = wnt.nodes.new('ShaderNodeMix')
    wmix.data_type = 'RGBA'
    sock(wmix, 'Factor', typ='VALUE').default_value = 0.52
    wnt.links.new(sock(wscale, 'Result', 'outputs', 'RGBA'), sock(wmix, 'A', typ='RGBA'))
    sock(wmix, 'B', typ='RGBA').default_value = (0.34, 0.52, 0.84, 1.0)
    wnt.links.new(sock(wmix, 'Result', 'outputs', 'RGBA'), bg.inputs[0])
    bg.inputs[1].default_value = 0.72
    wnt.links.new(bg.outputs[0], wout.inputs['Surface'])

    # Kuzey-Batı 38° ana sıcak güneş ışığı
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy = 4.6
    sun.angle = math.radians(4.2)
    sun.color = (1.0, 0.94, 0.83)
    so = bpy.data.objects.new('Sun', sun)
    so.rotation_euler = SUNB.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(so)

    # Hafif serin kuzey arka kontur ışığı (gölgesiz: taş blok, kiremit ve miğfer kenarlarını keskinleştirir)
    rim = bpy.data.lights.new('SceneRim', 'SUN')
    rim.energy = 0.52
    rim.angle = math.radians(12.0)
    rim.color = (0.72, 0.86, 1.0)
    if hasattr(rim, 'use_shadow'):
        rim.use_shadow = False
    if hasattr(rim, 'cycles') and hasattr(rim.cycles, 'cast_shadow'):
        rim.cycles.cast_shadow = False
    ro = bpy.data.objects.new('SceneRim', rim)
    rt = Vector((-D.x, -D.y, 0.72)).normalized()
    ro.rotation_euler = Vector((rt.y, rt.x, rt.z)).to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(ro)

    cd = bpy.data.cameras.new('Cam')
    cd.type = 'ORTHO'
    cd.clip_start = 0.1
    cd.clip_end = 300
    cam = bpy.data.objects.new('Cam', cd)
    sc.collection.objects.link(cam)
    sc.camera = cam

    make_materials()
    global MIRROR
    MIRROR = bpy.data.objects.new('MIRROR', None)
    sc.collection.objects.link(MIRROR)
    MIRROR.matrix_world = Matrix(((0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))

    # Gölge yakalayıcı zemin
    cc = new_coll('catcher')
    me = bpy.data.meshes.new('catcher')
    me.from_pydata([(-100, -100, 0), (100, -100, 0), (100, 100, 0), (-100, 100, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('catcher', me)
    cc.objects.link(ob)
    ob.is_shadow_catcher = True
    me.materials.append(MAT['plain'])

def new_coll(name):
    c = bpy.data.collections.new(name)
    sc.collection.children.link(c)
    return c

def drop_coll(c):
    for o in list(c.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(c)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)
    for l in list(bpy.data.lights):
        if l.users == 0:
            bpy.data.lights.remove(l)

# ---------------------------------------------------------------- malzemeler
def sock(node, name, kind='inputs', typ=None):
    for s in getattr(node, kind):
        if s.name == name and (typ is None or s.type == typ):
            return s
    raise KeyError(f'{node.bl_idname}.{name}')

def set_in(node, name, val):
    try:
        sock(node, name).default_value = val
    except KeyError:
        pass

def mul_color(nt, a, b):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    m.blend_type = 'MULTIPLY'
    sock(m, 'Factor', typ='VALUE').default_value = 1.0
    nt.links.new(a, sock(m, 'A', typ='RGBA'))
    if isinstance(b, tuple):
        sock(m, 'B', typ='RGBA').default_value = (*b, 1)
    else:
        nt.links.new(b, sock(m, 'B', typ='RGBA'))
    return sock(m, 'Result', 'outputs', 'RGBA')

def mix_color(nt, fac, a, b):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    nt.links.new(fac, sock(m, 'Factor', typ='VALUE'))
    if isinstance(a, tuple):
        sock(m, 'A', typ='RGBA').default_value = (*a, 1)
    else:
        nt.links.new(a, sock(m, 'A', typ='RGBA'))
    if isinstance(b, tuple):
        sock(m, 'B', typ='RGBA').default_value = (*b, 1)
    else:
        nt.links.new(b, sock(m, 'B', typ='RGBA'))
    return sock(m, 'Result', 'outputs', 'RGBA')

def noise(nt, vec, scale, detail=6, rough=0.55):
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    set_in(n, 'Roughness', rough)
    if vec is not None:
        nt.links.new(vec, n.inputs['Vector'])
    return n.outputs['Fac']

def maprange(nt, val, lo, hi):
    m = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(val, m.inputs['Value'])
    m.inputs['To Min'].default_value = lo
    m.inputs['To Max'].default_value = hi
    return m.outputs['Result']

def mat_base(name, rough=0.7, rough_var=0.0, metal=0.0, nscale=8.0, namt=0.15, bump=0.15, stretch=None,
             brick=None, emission=0.0, translucent=0.0, sheen=0.0, attr='Col', tint=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = attr
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']
    if stretch:
        mp = N.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        Lk.new(vec, mp.inputs['Vector'])
        vec = mp.outputs['Vector']
    col = vc.outputs['Color']
    height = None
    if namt > 0 or rough_var > 0:
        nf = noise(nt, vec, nscale, detail=8, rough=0.62)
        if namt > 0:
            col = mul_color(nt, col, maprange(nt, nf, (1 - namt) * tint, (1 + namt) * tint))
        height = nf
    if brick:
        sep = N.new('ShaderNodeSeparateXYZ')
        Lk.new(tc.outputs['Object'], sep.inputs[0])
        add = N.new('ShaderNodeMath')
        add.operation = 'ADD'
        Lk.new(sep.outputs[0], add.inputs[0])
        Lk.new(sep.outputs[1], add.inputs[1])
        cmb = N.new('ShaderNodeCombineXYZ')
        Lk.new(add.outputs[0], cmb.inputs[0])
        Lk.new(sep.outputs[2], cmb.inputs[1])
        br = N.new('ShaderNodeTexBrick')
        br.offset = 0.5
        Lk.new(cmb.outputs[0], br.inputs['Vector'])
        br.inputs['Scale'].default_value = 1.0
        br.inputs['Mortar Size'].default_value = brick.get('mortar', 0.012)
        set_in(br, 'Mortar Smooth', 0.3)
        br.inputs['Brick Width'].default_value = brick['w']
        br.inputs['Row Height'].default_value = brick['h']
        br.inputs['Color1'].default_value = (1.0, 1.0, 1.0, 1)
        br.inputs['Color2'].default_value = (0.76, 0.74, 0.70, 1)
        br.inputs['Mortar'].default_value = (0.40, 0.38, 0.35, 1)
        set_in(br, 'Bias', 0.0)
        col = mul_color(nt, col, br.outputs['Color'])
        inv = N.new('ShaderNodeMath')
        inv.operation = 'SUBTRACT'
        inv.inputs[0].default_value = 1.0
        Lk.new(br.outputs['Fac'], inv.inputs[1])
        if height is not None:
            addh = N.new('ShaderNodeMath')
            addh.operation = 'MULTIPLY_ADD'
            Lk.new(height, addh.inputs[0])
            addh.inputs[1].default_value = 0.28
            Lk.new(inv.outputs[0], addh.inputs[2])
            height = addh.outputs[0]
        else:
            height = inv.outputs[0]
    Lk.new(col, bs.inputs['Base Color'])
    if rough_var > 0 and height is not None:
        rm = N.new('ShaderNodeMapRange')
        rm.clamp = True
        rm.inputs['From Min'].default_value = 0.25
        rm.inputs['From Max'].default_value = 0.78
        rm.inputs['To Min'].default_value = max(0.04, rough - rough_var)
        rm.inputs['To Max'].default_value = min(0.99, rough + rough_var)
        Lk.new(height, rm.inputs['Value'])
        Lk.new(rm.outputs['Result'], bs.inputs['Roughness'])
    else:
        bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    if name == 'water':
        set_in(bs, 'Specular IOR Level', 0.16)
        set_in(bs, 'IOR', 1.24)
    if sheen:
        set_in(bs, 'Sheen Weight', sheen)
    if emission:
        try:
            Lk.new(vc.outputs['Color'], sock(bs, 'Emission Color'))
        except KeyError:
            Lk.new(vc.outputs['Color'], sock(bs, 'Emission'))
        set_in(bs, 'Emission Strength', emission)
    if height is not None and bump > 0:
        bp = N.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = bump
        set_in(bp, 'Distance', 0.02)
        Lk.new(height, bp.inputs['Height'])
        Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])
    shader = bs.outputs[0]
    if translucent:
        tr = N.new('ShaderNodeBsdfTranslucent')
        Lk.new(col, tr.inputs['Color'])
        mx = N.new('ShaderNodeMixShader')
        mx.inputs[0].default_value = translucent
        Lk.new(shader, mx.inputs[1])
        Lk.new(tr.outputs[0], mx.inputs[2])
        shader = mx.outputs[0]
    Lk.new(shader, out.inputs['Surface'])
    return m

def mat_ground():
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = 'Mask'
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']
    bw = N.new('ShaderNodeRGBToBW')
    Lk.new(vc.outputs['Color'], bw.inputs[0])
    # Kenarı geniş ve çok ölçekli gürültüyle doğalca kır (keskin yol şeridi yerine organik aşınmış kuzey toprağı)
    n_lo = noise(nt, vec, 1.8, detail=5, rough=0.6)
    n_hi = noise(nt, vec, 8.5, detail=6, rough=0.58)
    edge1 = N.new('ShaderNodeMath')
    edge1.operation = 'MULTIPLY_ADD'
    Lk.new(n_lo, edge1.inputs[0])
    edge1.inputs[1].default_value = 0.42
    Lk.new(bw.outputs[0], edge1.inputs[2])
    edge = N.new('ShaderNodeMath')
    edge.operation = 'MULTIPLY_ADD'
    Lk.new(n_hi, edge.inputs[0])
    edge.inputs[1].default_value = 0.28
    Lk.new(edge1.outputs[0], edge.inputs[2])
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'EASE'
    ramp.color_ramp.elements[0].position = 0.58
    ramp.color_ramp.elements[1].position = 0.98
    Lk.new(edge.outputs[0], ramp.inputs[0])
    fac = ramp.outputs['Color']
    soil = mix_color(nt, noise(nt, vec, 2.4), (0.065, 0.132, 0.025), (0.168, 0.238, 0.048))
    # Çok yumuşak, göze batmayan aşınmış yosun-toprak izi (çimenle doğal kaynaşır)
    dirt = mix_color(nt, noise(nt, vec, 2.2, 8), (0.115, 0.142, 0.062), (0.195, 0.205, 0.118))
    dirt = mix_color(nt, maprange(nt, noise(nt, vec, 14.0), -0.45, 0.65), dirt, (0.095, 0.125, 0.055))
    facv = N.new('ShaderNodeRGBToBW')
    Lk.new(fac, facv.inputs[0])
    col = mix_color(nt, facv.outputs[0], soil, dirt)
    # 3D tepe yükseltilerinde gri çakıl yerine sakin, zengin kuzey yosun-orman yeşili ton geçişi
    geo = N.new('ShaderNodeNewGeometry')
    sepz = N.new('ShaderNodeSeparateXYZ')
    Lk.new(geo.outputs['Position'], sepz.inputs[0])
    hz = N.new('ShaderNodeMath')
    hz.operation = 'MULTIPLY_ADD'
    Lk.new(noise(nt, vec, 1.4, detail=4), hz.inputs[0])
    hz.inputs[1].default_value = 0.24
    Lk.new(sepz.outputs['Z'], hz.inputs[2])
    hmap = N.new('ShaderNodeMapRange')
    hmap.clamp = True
    hmap.interpolation_type = 'SMOOTHSTEP'
    hmap.inputs['From Min'].default_value = 0.45
    hmap.inputs['From Max'].default_value = 1.45
    Lk.new(hz.outputs[0], hmap.inputs['Value'])
    hill_moss = mix_color(nt, noise(nt, vec, 2.8, 6), (0.055, 0.115, 0.032), (0.125, 0.195, 0.055))
    col = mix_color(nt, hmap.outputs['Result'], col, hill_moss)
    Lk.new(col, bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.95
    vor = N.new('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 26.0
    Lk.new(vec, vor.inputs['Vector'])
    h = N.new('ShaderNodeMath')
    h.operation = 'MULTIPLY_ADD'
    Lk.new(noise(nt, vec, 45.0), h.inputs[0])
    h.inputs[1].default_value = 0.6
    Lk.new(vor.outputs['Distance'], h.inputs[2])
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.45
    Lk.new(h.outputs[0], bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])
    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m

def nmath(nt, op, a, b=None, c=None, clamp=False):
    """Math düğümü; soket ya da sayı alır."""
    n = nt.nodes.new('ShaderNodeMath')
    n.operation = op
    n.use_clamp = clamp
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]

def ramp01(nt, val, lo, hi, a=0.0, b=1.0):
    """val lo→hi arasında yumuşak a→b (dışında sabit)."""
    m = nt.nodes.new('ShaderNodeMapRange')
    m.interpolation_type = 'SMOOTHSTEP'
    nt.links.new(val, m.inputs['Value'])
    for k, v in (('From Min', lo), ('From Max', hi), ('To Min', a), ('To Max', b)):
        m.inputs[k].default_value = v
    return m.outputs['Result']

def tex_vec(nt, scale=(1, 1, 1)):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    return mp.outputs['Vector']

def add_rough(nt, bs, delta):
    """Pürüze ekler (0.03–1 arasında tutar)."""
    r = bs.inputs['Roughness']
    base = r.links[0].from_socket if r.is_linked else r.default_value
    v = nmath(nt, 'ADD', base, delta) if not isinstance(base, float) else nmath(nt, 'ADD', delta, base)
    nt.links.new(nmath(nt, 'MINIMUM', nmath(nt, 'MAXIMUM', v, 0.03), 1.0), r)

def add_bump(nt, bs, height, strength, dist):
    """Var olan kabartmanın üstüne ikinci bir kabartma bindirir."""
    n = bs.inputs['Normal']
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = strength
    set_in(bp, 'Distance', dist)
    nt.links.new(height, bp.inputs['Height'])
    if n.is_linked:
        nt.links.new(n.links[0].from_socket, bp.inputs['Normal'])
    nt.links.new(bp.outputs['Normal'], n)

def layer_detail(m, weave=None, dents=None, scratch=0.0, crease=None, fade=None, streak=0.0, pits=None):
    """Mikro yüzey katmanları. Ortalama rengi değiştirmez (çarpanlar 1 çevresinde), sanat dili aynı kalır.
      weave  (iplik aralığı m, renk payı, kabartma): atkı-çözgü örgüsü
      dents  (ölçek, kabartma): dövme çelik ezikleri · scratch: tek yönlü ince çizikte pürüz farkı
      crease (ölçek, renk payı, kabartma): deri kırışığı · fade (ölçek, pay): güneş/yıkama solması
      streak: taş ve sıvada yukarıdan aşağı akan yağmur izi · pits (ölçek, kabartma): taş gözenekleri"""
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    inp = bs.inputs['Base Color']
    if not inp.is_linked:
        return
    col = inp.links[0].from_socket
    if weave:
        step, amt, bump = weave
        k = 2.0 * math.pi / step
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tex_vec(nt), sep.inputs[0])
        x, y, z = sep.outputs
        # u = x+y, v = z+(x-y)/2: dikey ve yatay yüzeyde iki bağımsız eksen, UV gerekmez
        u = nmath(nt, 'SINE', nmath(nt, 'MULTIPLY', nmath(nt, 'ADD', x, y), k))
        v = nmath(nt, 'SINE', nmath(nt, 'MULTIPLY', nmath(nt, 'MULTIPLY_ADD', nmath(nt, 'SUBTRACT', x, y), 0.5, z), k))
        h = nmath(nt, 'MULTIPLY', u, v)
        col = mul_color(nt, col, nmath(nt, 'MULTIPLY_ADD', h, amt, 1.0))
        add_bump(nt, bs, h, bump, step * 0.18)
    if crease:
        scale, amt, bump = crease
        vo = nt.nodes.new('ShaderNodeTexVoronoi')
        vo.feature = 'DISTANCE_TO_EDGE'
        vo.inputs['Scale'].default_value = scale
        nt.links.new(tex_vec(nt), vo.inputs['Vector'])
        c = ramp01(nt, vo.outputs['Distance'], 0.0, 0.16)
        col = mul_color(nt, col, nmath(nt, 'MULTIPLY_ADD', c, 1.25 * amt, 1.0 - amt))
        add_bump(nt, bs, c, bump, 0.006)
    if dents:
        scale, bump = dents
        vo = nt.nodes.new('ShaderNodeTexVoronoi')
        vo.feature = 'SMOOTH_F1'
        vo.inputs['Scale'].default_value = scale
        set_in(vo, 'Smoothness', 0.8)
        nt.links.new(tex_vec(nt), vo.inputs['Vector'])
        add_bump(nt, bs, vo.outputs['Distance'], bump, 0.010)
    if scratch > 0:
        s = ramp01(nt, noise(nt, tex_vec(nt, (3.0, 46.0, 9.0)), 6.0, detail=3), 0.54, 0.70)
        add_rough(nt, bs, nmath(nt, 'MULTIPLY', s, scratch))
    if fade:
        scale, amt = fade
        f = ramp01(nt, noise(nt, tex_vec(nt), scale, detail=3), 0.32, 0.68, 1.0 - amt, 1.0 + amt)
        col = mul_color(nt, col, f)
    if pits:
        scale, bump = pits
        vo = nt.nodes.new('ShaderNodeTexVoronoi')
        vo.inputs['Scale'].default_value = scale
        nt.links.new(tex_vec(nt), vo.inputs['Vector'])
        p = ramp01(nt, vo.outputs['Distance'], 0.10, 0.30)
        col = mul_color(nt, col, nmath(nt, 'MULTIPLY_ADD', p, 0.11, 0.90))
        add_bump(nt, bs, p, bump, 0.008)
    if streak > 0:
        s = ramp01(nt, noise(nt, tex_vec(nt, (5.5, 5.5, 0.55)), 2.2, detail=5), 0.50, 0.70)
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(geo.outputs['Normal'], sep.inputs[0])
        wall = ramp01(nt, nmath(nt, 'ABSOLUTE', sep.outputs['Z']), 0.35, 0.65, 1.0, 0.0)     # yalnız dik yüzey
        f = nmath(nt, 'MULTIPLY', nmath(nt, 'MULTIPLY', s, wall), streak)
        col = mix_color(nt, f, col, mul_color(nt, col, (0.50, 0.46, 0.38)))
    nt.links.new(col, inp)

def layer_wear(m, cavity, edge, moss=0.0, ao_dist=0.06, edge_dist=0.006, coat=0.0, grime=0.0):
    """Principled'in Base Color girişine fiziksel yıpranma katmanları ekler:
      cavity: AO tabanlı girinti/derz kirlenmesi (ao_dist: arama mesafesi, metre)
      edge:   dış bükey kenarlarda aşınma parlaması (içten AO; edge_dist kenar genişliği)
      grime:  boşlukta düz karartma yerine sıcak kahve kir + pürüz artışı (yalnız yeni görünüm)
      moss:   dünya Z'sine göre (0..0.4 m) bina diplerinde nem/yosun koyulaşması, gürültüyle düzensiz
      coat:   ince vernik/ıslaklık parlaması (Coat Weight)"""
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    inp = bs.inputs['Base Color']
    if not inp.is_linked:
        return
    col = inp.links[0].from_socket
    if cavity > 0:
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 8
        ao.only_local = True
        ao.inputs['Distance'].default_value = ao_dist
        col = mul_color(nt, col, maprange(nt, ao.outputs['AO'], 1.0 - cavity, 1.0))
        if grime > 0 and NEW_LOOK:
            # Kir derzde ve bindirme altında birikir, lekeli olur; kırmızı ≥ mavi kalır (TeamColorShader maviyi boyar)
            hole = ramp01(nt, ao.outputs['AO'], 0.30, 0.86, 1.0, 0.0)
            spot = ramp01(nt, noise(nt, tex_vec(nt), 0.9 / ao_dist, detail=4), 0.36, 0.62, 0.35, 1.0)
            dirt = nmath(nt, 'MULTIPLY', nmath(nt, 'MULTIPLY', hole, spot), grime)
            col = mix_color(nt, dirt, col, mul_color(nt, col, (0.60, 0.48, 0.34)))
            add_rough(nt, bs, nmath(nt, 'MULTIPLY', dirt, 0.30))
    if edge > 0:
        ed = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ed.samples = 8
        ed.inside = True
        ed.only_local = True
        ed.inputs['Distance'].default_value = edge_dist
        # içten AO dış bükey kenarlarda düşer: 1-AO = kenar maskesi
        mask = maprange(nt, ed.outputs['AO'], edge * 2.2, 0.0)
        mr = mask.node
        mr.clamp = True
        mr.inputs['From Max'].default_value = 0.55   # yalnız gerçekten keskin kenarlar (ince parçaların tüm yüzü değil)
        if NEW_LOOK:
            # Aşınma kesintisiz beyaz kontur değil, parça parça çentik: gürültüyle kırılır, açıkta kalan yer parlar
            chip = ramp01(nt, noise(nt, tex_vec(nt), 0.22 / edge_dist, detail=4), 0.36, 0.60, 0.25, 1.30)
            mask = nmath(nt, 'MULTIPLY', mask, chip, clamp=True)
            add_rough(nt, bs, nmath(nt, 'MULTIPLY', mask, -0.10 if bs.inputs['Metallic'].default_value > 0.5 else 0.08))
        light = nt.nodes.new('ShaderNodeMix')
        light.data_type = 'RGBA'
        light.blend_type = 'SCREEN'
        sock(light, 'Factor', typ='VALUE').default_value = 0.45
        nt.links.new(col, sock(light, 'A', typ='RGBA'))
        sock(light, 'B', typ='RGBA').default_value = (0.9, 0.86, 0.8, 1)
        col = mix_color(nt, mask, col, sock(light, 'Result', 'outputs', 'RGBA'))
    if moss > 0:
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(geo.outputs['Position'], sep.inputs[0])
        z = nt.nodes.new('ShaderNodeMath')
        z.operation = 'MULTIPLY_ADD'
        nt.links.new(noise(nt, geo.outputs['Position'], 6.5), z.inputs[0])
        z.inputs[1].default_value = 0.18
        nt.links.new(sep.outputs['Z'], z.inputs[2])
        fac = nt.nodes.new('ShaderNodeMapRange')
        fac.clamp = True
        nt.links.new(z.outputs[0], fac.inputs['Value'])
        fac.inputs['From Min'].default_value = 0.1
        fac.inputs['From Max'].default_value = 0.42
        fac.inputs['To Min'].default_value = moss
        fac.inputs['To Max'].default_value = 0.0
        damp = mul_color(nt, col, mix_color(nt, noise(nt, geo.outputs['Position'], 2.5), (0.42, 0.5, 0.3), (0.55, 0.55, 0.45)))
        col = mix_color(nt, fac.outputs['Result'], col, damp)
    if coat > 0:
        set_in(bs, 'Coat Weight', coat)
        set_in(bs, 'Coat Roughness', 0.25)
    nt.links.new(col, inp)

# Dünya (bina/kule/dekor) malzemeleri: ad → (mat_base argümanları, yıpranma katmanı argümanları)
# Yıpranma ölçeği binalara göre: AO 0.2 m, kenar 0.018 m.
WEAR_W = {'ao_dist': 0.2, 'edge_dist': 0.018}
WORLD_MATS = {
    'plain':   ({'rough': 0.6, 'namt': 0.05, 'bump': 0}, {}),
    'stone':   ({'rough': 0.82, 'rough_var': 0.16, 'nscale': 6.8, 'namt': 0.24, 'bump': 0.72, 'brick': {'w': 0.30, 'h': 0.15}, 'tint': 0.64},
                {'cavity': 0.62, 'edge': 0.44, 'moss': 0.68}),
    'rock':    ({'rough': 0.80, 'rough_var': 0.16, 'nscale': 7.8, 'namt': 0.28, 'bump': 0.76, 'tint': 0.55},
                {'cavity': 0.62, 'edge': 0.46, 'moss': 0.54}),
    'cliff':   ({'rough': 0.74, 'rough_var': 0.15, 'nscale': 4.8, 'namt': 0.18, 'bump': 0.44, 'tint': 0.92},
                {'cavity': 0.60, 'edge': 0.52, 'moss': 0.30}),
    'foliage': ({'rough': 0.70, 'rough_var': 0.10, 'nscale': 9.5, 'namt': 0.15, 'bump': 0.22, 'translucent': 0.22},
                {'cavity': 0.48, 'edge': 0.18}),
    'wood':    ({'rough': 0.72, 'rough_var': 0.16, 'nscale': 1.4, 'namt': 0.38, 'bump': 0.54, 'stretch': (14, 14, 1.2)},
                {'cavity': 0.54, 'edge': 0.34, 'moss': 0.42}),
    'woodh':   ({'rough': 0.72, 'rough_var': 0.16, 'nscale': 1.4, 'namt': 0.38, 'bump': 0.54, 'stretch': (1.2, 14, 14)},
                {'cavity': 0.54, 'edge': 0.34}),
    'plaster': ({'rough': 0.86, 'rough_var': 0.12, 'nscale': 6.0, 'namt': 0.14, 'bump': 0.38, 'tint': 0.84},
                {'cavity': 0.54, 'edge': 0.16, 'moss': 0.44}),
    'metal':   ({'rough': 0.24, 'rough_var': 0.11, 'metal': 1.0, 'nscale': 26, 'namt': 0.10, 'bump': 0.20},
                {'cavity': 0.50, 'edge': 0.50, 'coat': 0.32}),
    'gold':    ({'rough': 0.19, 'rough_var': 0.08, 'metal': 1.0, 'nscale': 28, 'namt': 0.05, 'bump': 0.10},
                {'cavity': 0.42, 'edge': 0.42, 'coat': 0.30}),
    'cloth':   ({'rough': 0.86, 'rough_var': 0.07, 'nscale': 68, 'namt': 0.10, 'bump': 0.20, 'sheen': 0.80},
                {'cavity': 0.44}),
    'skin':    ({'rough': 0.48, 'nscale': 22, 'namt': 0.05, 'bump': 0.06}, {}),
    'tile':    ({'rough': 0.52, 'rough_var': 0.16, 'nscale': 14, 'namt': 0.20, 'bump': 0.44},
                {'cavity': 0.54, 'edge': 0.40, 'coat': 0.24}),
    'glass':   ({'rough': 0.22, 'namt': 0.0, 'bump': 0, 'emission': 2.6}, {}),
    'lamp':    ({'rough': 0.28, 'namt': 0.0, 'bump': 0, 'emission': 16.0}, {}),
    'leaf':    ({'rough': 0.68, 'rough_var': 0.10, 'nscale': 30, 'namt': 0.22, 'bump': 0.42, 'translucent': 0.26},
                {'cavity': 0.42}),
    'grass':   ({'rough': 0.55, 'namt': 0.0, 'bump': 0, 'translucent': 0.3}, {'cavity': 0.3}),
    'water':   ({'rough': 0.14, 'nscale': 4, 'namt': 0.14, 'bump': 0.18}, {}),
    'eye':     ({'rough': 0.3, 'namt': 0.0, 'bump': 0, 'emission': 1.2}, {}),
}

# Dünya malzemelerinin mikro katmanları (layer_detail) ve boşluk kiri. Ölçek metre: oyunda 1 piksel ≈ 0.7–1.4 cm.
WORLD_DETAIL = {
    'stone':   {'pits': (17.0, 0.35), 'streak': 0.42, 'grime': 0.55},
    'rock':    {'pits': (15.0, 0.30), 'streak': 0.26, 'grime': 0.50},
    'plaster': {'streak': 0.55, 'fade': (1.7, 0.07), 'grime': 0.45},
    'wood':    {'fade': (2.2, 0.10), 'grime': 0.45},
    'woodh':   {'fade': (2.2, 0.10), 'grime': 0.45},
    'tile':    {'fade': (1.5, 0.11), 'grime': 0.40},
    'cloth':   {'weave': (0.045, 0.02, 0.07), 'fade': (2.0, 0.08), 'grime': 0.25},
    'metal':   {'dents': (16.0, 0.18), 'scratch': 0.16, 'grime': 0.45},
    'gold':    {'scratch': 0.08, 'grime': 0.55},
}

def mat_ground_pad():
    """Kamp avlusu için kenarları organik gürültüyle şeffaflaşan yumuşak toprak materyali (sıfır sticker kenarı)."""
    m = bpy.data.materials.new('ground_pad')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    mixs = N.new('ShaderNodeMixShader')
    tr = N.new('ShaderNodeBsdfTransparent')
    bs = N.new('ShaderNodeBsdfPrincipled')
    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']

    # Çok ölçekli doğal toprak dokusu ve mikro pürüz
    nf1 = noise(nt, vec, 4.5, detail=6, rough=0.62)
    nf2 = noise(nt, vec, 14.0, detail=5, rough=0.58)
    col = mul_color(nt, vc.outputs['Color'], maprange(nt, nf1, 0.78, 1.16))
    col = mul_color(nt, col, maprange(nt, nf2, 0.88, 1.08))
    Lk.new(col, bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.94
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.30
    set_in(bp, 'Distance', 0.015)
    Lk.new(nf2, bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])

    # Radyal kenar erimesi: merkezde ~0.82 opak toprak, r=0.52..0.95 arası gürültüyle 0.0 şeffaf!
    sep = N.new('ShaderNodeSeparateXYZ')
    Lk.new(vec, sep.inputs[0])
    xx = N.new('ShaderNodeMath'); xx.operation = 'MULTIPLY'
    Lk.new(sep.outputs['X'], xx.inputs[0]); Lk.new(sep.outputs['X'], xx.inputs[1])
    yy = N.new('ShaderNodeMath'); yy.operation = 'MULTIPLY'
    Lk.new(sep.outputs['Y'], yy.inputs[0]); Lk.new(sep.outputs['Y'], yy.inputs[1])
    r2 = N.new('ShaderNodeMath'); r2.operation = 'ADD'
    Lk.new(xx.outputs[0], r2.inputs[0]); Lk.new(yy.outputs[0], r2.inputs[1])
    rr = N.new('ShaderNodeMath'); rr.operation = 'SQRT'
    Lk.new(r2.outputs[0], rr.inputs[0])

    # Kenar çizgisini organik dalgalandır
    edge_n = N.new('ShaderNodeMath'); edge_n.operation = 'MULTIPLY_ADD'
    Lk.new(nf1, edge_n.inputs[0])
    edge_n.inputs[1].default_value = 0.26
    Lk.new(rr.outputs[0], edge_n.inputs[2])

    op = N.new('ShaderNodeMapRange')
    op.clamp = True
    op.interpolation_type = 'SMOOTHSTEP'
    op.inputs['From Min'].default_value = 0.56
    op.inputs['From Max'].default_value = 1.04
    op.inputs['To Min'].default_value = 0.84
    op.inputs['To Max'].default_value = 0.0
    Lk.new(edge_n.outputs[0], op.inputs['Value'])

    Lk.new(op.outputs['Result'], mixs.inputs['Fac'])
    Lk.new(tr.outputs[0], mixs.inputs[1])
    Lk.new(bs.outputs[0], mixs.inputs[2])
    Lk.new(mixs.outputs[0], out.inputs['Surface'])
    return m


def make_materials():
    MAT.clear()
    for name, (kw, wear) in WORLD_MATS.items():
        m = mat_base(name, **kw)
        det = dict(WORLD_DETAIL.get(name, {})) if NEW_LOOK else {}
        grime = det.pop('grime', 0.0)
        if det:
            layer_detail(m, **det)
        if wear:
            layer_wear(m, wear.get('cavity', 0), wear.get('edge', 0), wear.get('moss', 0), coat=wear.get('coat', 0), grime=grime, **WEAR_W)
        MAT[name] = m
    MAT['ground'] = mat_ground()
    MAT['ground_pad'] = mat_ground_pad()

# ---------------------------------------------------------------- mesh kurucu
ICO = {}
def ico(sub):
    if sub not in ICO:
        bm = bmesh.new()
        try:
            bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        except TypeError:
            bmesh.ops.create_icosphere(bm, subdivisions=sub, diameter=1.0)
        ICO[sub] = ([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces])
        bm.free()
    return ICO[sub]

def c4(c):
    return tuple(c) if len(c) == 4 else (c[0], c[1], c[2], 1.0)

def jit(c, rng, a=0.1):
    f = rng.uniform(1 - a, 1 + a)
    return (min(1, c[0] * f), min(1, c[1] * f), min(1, c[2] * f))

class MB:
    def __init__(self):
        self.v, self.f, self.fc, self.fm, self.fs = [], [], [], [], []

    def add(self, verts, faces, color, mat, smooth=False, xf=None):
        b = len(self.v)
        for p in verts:
            p = Vector(p)
            self.v.append(xf @ p if xf is not None else p)
        c = c4(color)
        for fc in faces:
            self.f.append([i + b for i in fc])
            self.fc.append(c)
            self.fm.append(mat)
            self.fs.append(smooth)

    BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]

    def box(self, x0, y0, z0, x1, y1, z1, color, mat, xf=None):
        v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        self.add(v, self.BOXF, color, mat, False, xf)

    def obox(self, c, ax, ay, az, color, mat):
        c, ax, ay, az = Vector(c), Vector(ax), Vector(ay), Vector(az)
        v = [c + sx * ax + sy * ay + sz * az for sx, sy, sz in
             [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]]
        self.add(v, self.BOXF, color, mat)

    def beam(self, p0, p1, w, t, n, color, mat):
        p0, p1, n = Vector(p0), Vector(p1), Vector(n).normalized()
        d = p1 - p0
        L = d.length
        dz = d / L
        side = dz.cross(n).normalized() * (w / 2)
        self.obox((p0 + p1) / 2 + n * (t / 2), dz * (L / 2), side, n * (t / 2), color, mat)

    def cyl(self, p0, p1, r0, r1=None, n=12, color=(1, 1, 1), mat='plain', caps=True, smooth=True):
        r1 = r0 if r1 is None else r1
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).normalized()
        a = d.orthogonal().normalized()
        b = d.cross(a)
        dirs = [a * math.cos(2 * math.pi * i / n) + b * math.sin(2 * math.pi * i / n) for i in range(n)]
        verts = [p0 + v * r0 for v in dirs] + [p1 + v * r1 for v in dirs]
        faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        self.add(verts, faces, color, mat, smooth)
        if caps:
            self.add([p0 + v * r0 for v in dirs], [list(range(n))[::-1]], color, mat)
            if r1 > 0.0005:
                self.add([p1 + v * r1 for v in dirs], [list(range(n))], color, mat)

    def lathe(self, prof, center=(0, 0, 0), n=16, color=(1, 1, 1), mat='plain', closed=False,
              cap_top=False, cap_bottom=False, smooth=True, xf=None):
        c = Vector(center)
        m = len(prof)
        verts = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            for r, z in prof:
                verts.append((c.x + r * ca, c.y + r * sa, c.z + z))
        faces = []
        for i in range(n):
            i2 = (i + 1) % n
            for j in range(m if closed else m - 1):
                j2 = (j + 1) % m
                faces.append((i * m + j, i2 * m + j, i2 * m + j2, i * m + j2))
        self.add(verts, faces, color, mat, smooth, xf)
        if cap_top:
            r, z = prof[-1]
            self.add([(c.x + r * math.cos(2 * math.pi * i / n), c.y + r * math.sin(2 * math.pi * i / n), c.z + z) for i in range(n)],
                     [list(range(n))], color, mat, False, xf)
        if cap_bottom:
            r, z = prof[0]
            self.add([(c.x + r * math.cos(2 * math.pi * i / n), c.y + r * math.sin(2 * math.pi * i / n), c.z + z) for i in range(n)],
                     [list(range(n))[::-1]], color, mat, False, xf)

    def sphere(self, c, r, scale=(1, 1, 1), color=(1, 1, 1), mat='plain', seg=14, rings=9, xf=None):
        prof = [(r * math.sin(math.pi * t / rings), -r * math.cos(math.pi * t / rings)) for t in range(rings + 1)]
        S = Matrix.Diagonal((*scale, 1.0))
        T = Matrix.Translation(Vector(c))
        M = T @ S
        if xf is not None:
            M = xf @ M
        self.lathe(prof, (0, 0, 0), seg, color, mat, xf=M)

    def rock(self, c, size, color, mat='rock', sub=2, rng=None, rough=0.25, xf=None):
        rng = rng or random
        V, Fc = ico(sub)
        seed = rng.random() * 100
        rot = Matrix.Rotation(rng.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(rng.uniform(-0.3, 0.3), 4, 'X')
        verts = []
        for v in V:
            n = 1 + rough * (math.sin(v.x * 3.1 + seed) * math.sin(v.y * 2.7 + seed * 1.3) * math.sin(v.z * 3.3 + seed * 0.7))
            p = Vector((v.x * size[0] * n, v.y * size[1] * n, v.z * size[2] * n))
            verts.append(Vector(c) + (rot @ p))
        self.add(verts, Fc, color, mat, True, xf)

    def prism(self, pts, origin, ea, eb, en, t0, t1, color, mat):
        O, ea, eb, en = Vector(origin), Vector(ea), Vector(eb), Vector(en)
        n = len(pts)
        front = [O + ea * a + eb * b + en * t1 for a, b in pts]
        back = [O + ea * a + eb * b + en * t0 for a, b in pts]
        faces = [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        self.add(front + back, faces, color, mat)

    def build(self, name, coll, bevel=0.0, parent=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        mats = list(dict.fromkeys(self.fm))
        for mn in mats:
            me.materials.append(MAT[MAT_REMAP.get(mn, mn)])
        me.polygons.foreach_set('material_index', [mats.index(x) for x in self.fm])
        me.polygons.foreach_set('use_smooth', self.fs)
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        starts = np.empty(len(me.polygons), np.int32)
        totals = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('loop_start', starts)
        me.polygons.foreach_get('loop_total', totals)
        fc = np.array(self.fc, np.float32)
        loop_cols = np.repeat(fc, totals, axis=0)
        attr.data.foreach_set('color', loop_cols.ravel())
        me.update()
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        if bevel > 0:
            md = ob.modifiers.new('bv', 'BEVEL')
            md.width = bevel
            md.segments = 2
            md.limit_method = 'ANGLE'
        ob.parent = parent if parent is not None else MIRROR
        return ob

def empty(name, coll, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    coll.objects.link(e)
    e.location = loc
    e.parent = parent if parent is not None else MIRROR
    return e

def raw_mesh(name, coll, verts, nface, fsize, mat, colors=None, domain='POINT', attr='Col'):
    """numpy ile hızlı mesh (çim gibi milyonlarca üçgen için)."""
    me = bpy.data.meshes.new(name)
    nv = len(verts)
    me.vertices.add(nv)
    me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    me.loops.add(nface * fsize)
    me.loops.foreach_set('vertex_index', np.arange(nface * fsize, dtype=np.int32) if fsize * nface == nv else fsize_idx(nface, fsize))
    me.polygons.add(nface)
    me.polygons.foreach_set('loop_start', (np.arange(nface, dtype=np.int32) * fsize))
    try:
        me.polygons.foreach_set('loop_total', np.full(nface, fsize, np.int32))
    except Exception:
        pass
    me.update(calc_edges=True)
    if colors is not None:
        a = me.color_attributes.new(attr, 'FLOAT_COLOR', domain)
        a.data.foreach_set('color', colors.astype(np.float32).ravel())
    me.materials.append(MAT[mat])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.parent = MIRROR
    return ob

# ---------------------------------------------------------------- render
def mesh_points(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs:
        if o.type not in ('MESH', 'CURVE') or o.hide_render:
            continue
        oe = o.evaluated_get(dg)
        me = oe.to_mesh()
        n = len(me.vertices)
        if n:
            co = np.empty(n * 3, np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            M = np.array(oe.matrix_world)
            pts.append(co @ M[:3, :3].T + M[:3, 3])
        oe.to_mesh_clear()
    return np.concatenate(pts) if pts else np.zeros((1, 3))

def proj_bbox(objs, anchor, shadow=True):
    anchor = B(anchor)
    P = mesh_points(objs) - np.array(anchor)
    A = np.array(anchor)
    if shadow:
        Pw = P + A
        t = np.clip(Pw[:, 2], 0, None) / (-LDIR.z)
        Ps = Pw + t[:, None] * np.array(LDIR) - A
        P = np.vstack([P, Ps])
    sx = P @ np.array(RB)
    sy = -(P @ np.array(U))
    return [float(sx.min()), float(sx.max()), float(sy.min()), float(sy.max())]

def union(a, b):
    return [min(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), max(a[3], b[3])]

def show_only(colls, shadow):
    keep = set(c.name for c in colls)
    for c in sc.collection.children:
        if c.name == 'catcher':
            c.hide_render = not shadow
        else:
            c.hide_render = c.name not in keep

def safe_replace(src, dst):
    """OneDrive dosya kilidine karşı güvenli, yeniden denemeli atomik dosya değiştirme."""
    import time as _time, shutil as _shutil
    for attempt in range(8):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            _time.sleep(0.18 * (attempt + 1))
    _shutil.copyfile(src, dst)
    try:
        os.remove(src)
    except OSError:
        pass


def save_rgba_webp(arr_bottom_up, out_webp, quality=92, mode='RGBA'):
    """Float [0..1] (alt→üst Blender düzeni) dizisini renk bozmadan (raw byte) güvenli biçimde WebP kaydeder."""
    h, w = arr_bottom_up.shape[:2]
    if arr_bottom_up.shape[2] == 3:
        rgba = np.ones((h, w, 4), np.float32)
        rgba[..., :3] = arr_bottom_up
        arr_bottom_up = rgba
    st = sc.render.image_settings
    saved = (st.file_format, st.color_mode, st.quality)
    st.file_format, st.color_mode, st.quality = 'WEBP', mode, quality
    im = bpy.data.images.new('_w_tmp', w, h, alpha=(mode == 'RGBA'))
    im.colorspace_settings.name = 'sRGB'
    im.pixels.foreach_set(np.clip(np.nan_to_num(arr_bottom_up), 0.0, 1.0).astype(np.float32).ravel())
    tmp_out = os.path.join(TMP, f'_webp_{os.path.basename(out_webp)}')
    with standard_view():
        im.save_render(tmp_out, scene=sc)
    bpy.data.images.remove(im)
    safe_replace(tmp_out, out_webp)
    st.file_format, st.color_mode, st.quality = saved
    return out_webp

def save_linear_rgba_lossless(arr_bottom_up, out_path):
    """Normal + Height×AO verisini YUV kaybı ve sRGB gama kayması OLMADAN %100 bit-kesin (lossless exact WebP / PNG) kaydeder."""
    h, w = arr_bottom_up.shape[:2]
    if out_path.lower().endswith('.webp'):
        try:
            from PIL import Image
            # Blender alt→üst düzenini standart üst→alt sıraya çevirip %100 kayıpsız exact WebP kaydet
            u8 = np.round(np.clip(arr_bottom_up[::-1], 0.0, 1.0) * 255.0).astype(np.uint8)
            tmp_out = os.path.join(TMP, f'_lin_{os.path.basename(out_path)}')
            Image.fromarray(u8, mode='RGBA').save(tmp_out, format='WEBP', lossless=True, exact=True, quality=100, method=6)
            safe_replace(tmp_out, out_path)
            return out_path
        except ImportError:
            # Blender Python'unda Pillow yok: eskiden burada _n.png yazılıyor, eski _n.webp de yanında kalıyordu.
            # Kalite 100 = kayıpsız WebP; standard_view() ile değerler olduğu gibi gider.
            stale = os.path.splitext(out_path)[0] + '.png'
            save_rgba_webp(arr_bottom_up, out_path, quality=100, mode='RGBA')
            if os.path.exists(stale):
                os.remove(stale)
            return out_path
    im = bpy.data.images.new('_lin_tmp', w, h, alpha=True)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.clip(arr_bottom_up, 0.0, 1.0).astype(np.float32).ravel())
    tmp_out = os.path.join(TMP, f'_lin_{os.path.basename(out_path)}')
    im.filepath_raw = tmp_out
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)
    safe_replace(tmp_out, out_path)
    return out_path

def encode_world_normal(n_px, obj_alpha):
    """Cycles Dünya Normal geçişini WebGL kar/meşale shader'ı için RGBA [0..1] dokusuna kodlar:
    R/G = yatay normal (0.5 + 0.5*nx/ny), B = yukarı eğim (0.5 + 0.5*nz), A = saf nesne alfası (gölgede 0!)."""
    vec = n_px[..., :3].astype(np.float32)
    lens = np.linalg.norm(vec, axis=-1, keepdims=True)
    valid = (lens > 1e-4) & (obj_alpha[..., None] > 0.02)
    unit = np.where(valid, vec / np.maximum(lens, 1e-4), np.array([0.0, 0.0, 1.0], np.float32))
    out = np.empty_like(n_px, dtype=np.float32)
    out[..., :3] = np.clip(unit * 0.5 + 0.5, 0.0, 1.0)
    out[..., 3] = np.clip(obj_alpha, 0.0, 1.0)
    out[obj_alpha <= 0.02] = (0.5, 0.5, 0.5, 0.0)
    return out

def encode_world_normal_v2(n_px, pos_px, ao_px, obj_alpha, anchor_z=0.0, foliage=False):
    """Kayıpsız doğrusal rg_snow_v2 paketleme:
      R, G = yatay Dünya normali (nx, ny); nz < 0 yüzeyler birim çembere yansıtılır (sahte yukarı eğim SIFIR!)
      B    = Cycles Height × AO × UpGate kar-tutma maskesi (ground_pad bastırılır, derzler korunur, dik duvar=0!)
      A    = saf nesne maskesi (gölgede 0.0)."""
    vec = n_px[..., :3].astype(np.float32)
    lens = np.linalg.norm(vec, axis=-1, keepdims=True)
    valid = (lens > 1e-4) & (obj_alpha[..., None] > 0.02)
    unit = np.where(valid, vec / np.maximum(lens, 1e-4), np.array([0.0, 0.0, 1.0], np.float32))

    nz_raw = unit[..., 2]
    xy = unit[..., :2]
    xy_len = np.linalg.norm(xy, axis=-1, keepdims=True)
    # Negatif nz (saçak altı / ters eğim) için yatay vektörü birim çembere (nz=0) yansıt → sqrt(1-nx²-ny²)=0!
    neg = (nz_raw < 0.0)[..., None]
    xy_eq = np.where(xy_len > 1e-4, xy / np.maximum(xy_len, 1e-4), np.array([1.0, 0.0], np.float32))
    xy_out = np.where(neg, xy_eq, xy)

    # Dünya Z yükseklik faktörü: z < 0.035m (kamp ground_pad) düşük ağırlık alır → beyaz çıkartma olmaz!
    z_rel = np.clip((pos_px[..., 2] - anchor_z - 0.028) / 0.30, 0.0, 1.0)
    h_w = 0.14 + 0.86 * (z_rel * z_rel * (3.0 - 2.0 * z_rel))

    # Cycles gerçek 3B Ambient Occlusion (derzler & ahşap gölgeleri korunur)
    ao_l = np.clip(0.2126 * ao_px[..., 0] + 0.7152 * ao_px[..., 1] + 0.0722 * ao_px[..., 2], 0.0, 1.0)

    # Dikey duvar & saçak altı kapısı: nz <= 0.05 (çamda -0.06..0.18) piksellerde kar maskesi sıfıra bastırılır!
    lo, hi = (-0.06, 0.18) if foliage else (-0.05, 0.20)
    t_up = np.clip((nz_raw - lo) / (hi - lo), 0.0, 1.0)
    up_gate = t_up * t_up * (3.0 - 2.0 * t_up)

    snow_w = np.clip(h_w * (0.30 + 0.70 * ao_l) * up_gate, 0.0, 1.0)

    out = np.empty_like(n_px, dtype=np.float32)
    out[..., 0] = np.clip(xy_out[..., 0] * 0.5 + 0.5, 0.0, 1.0)
    out[..., 1] = np.clip(xy_out[..., 1] * 0.5 + 0.5, 0.0, 1.0)
    out[..., 2] = np.where(obj_alpha > 0.02, snow_w, 0.0)
    out[..., 3] = np.clip(obj_alpha, 0.0, 1.0)
    out[obj_alpha <= 0.02] = (0.5, 0.5, 0.0, 0.0)
    return out

def _single_pass_compositor(prefix, want_shadow=True, want_normal=True, want_snow_v2=False):
    """Tek Cycles geçişinde Normal + (isteğe bağlı) Position/AO + Shadow Catcher EXR çıktıları yazar."""
    vl = bpy.context.view_layer
    old_n = vl.use_pass_normal
    old_p = getattr(vl, 'use_pass_position', False)
    old_a = getattr(vl, 'use_pass_ambient_occlusion', False)
    old_s = vl.cycles.use_pass_shadow_catcher
    vl.use_pass_normal = want_normal
    if want_snow_v2:
        if hasattr(vl, 'use_pass_position'):
            vl.use_pass_position = True
        if hasattr(vl, 'use_pass_ambient_occlusion'):
            vl.use_pass_ambient_occlusion = True
    vl.cycles.use_pass_shadow_catcher = want_shadow
    tree = bpy.data.node_groups.new('SinglePassComp', 'CompositorNodeTree')
    old_tree = sc.compositing_node_group
    old_use = sc.render.use_compositing
    sc.compositing_node_group = tree
    sc.render.use_compositing = True
    rl = tree.nodes.new('CompositorNodeRLayers')
    go = tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    tree.links.new(rl.outputs['Image'], go.inputs[0])
    fo = tree.nodes.new('CompositorNodeOutputFile')
    fo.directory = os.path.dirname(prefix) + os.sep
    fo.file_name = os.path.basename(prefix)
    fo.format.media_type = 'IMAGE'
    fo.format.file_format = 'OPEN_EXR'
    fo.format.color_depth = '16'
    fo.file_output_items.clear()
    if want_normal:
        fo.file_output_items.new('RGBA', 'n')
        tree.links.new(rl.outputs['Normal'], fo.inputs['n'])
    if want_snow_v2:
        if 'Position' in rl.outputs:
            fo.file_output_items.new('RGBA', 'p')
            tree.links.new(rl.outputs['Position'], fo.inputs['p'])
        ao_sock = rl.outputs.get('Ambient Occlusion') or rl.outputs.get('AO')
        if ao_sock is not None:
            fo.file_output_items.new('RGBA', 'a')
            tree.links.new(ao_sock, fo.inputs['a'])
    if want_shadow:
        fo.file_output_items.new('RGBA', 's')
        tree.links.new(rl.outputs['Shadow Catcher'], fo.inputs['s'])

    def restore():
        vl.use_pass_normal = old_n
        if hasattr(vl, 'use_pass_position'):
            vl.use_pass_position = old_p
        if hasattr(vl, 'use_pass_ambient_occlusion'):
            vl.use_pass_ambient_occlusion = old_a
        vl.cycles.use_pass_shadow_catcher = old_s
        sc.compositing_node_group = old_tree
        sc.render.use_compositing = old_use
        bpy.data.node_groups.remove(tree)
    return restore

def _read_img_arr(p):
    im = bpy.data.images.load(p)
    w, h = im.size
    arr = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(arr)
    bpy.data.images.remove(im)
    return arr.reshape(h, w, 4)

class RenderBroken(RuntimeError):
    """Çizim siyah, boş ya da NaN çıktı; dosya yazılmaz."""

def frame_fault(a):
    """Bozuk kare sebebi ya da None. a: (H, W, 4) ham çizim."""
    if not np.isfinite(a).all():
        return 'NaN'
    vis = a[..., 3] > 0.5
    if vis.sum() < 12:
        return 'boş'
    c = a[..., :3][vis]
    if float(np.percentile(c.max(-1), 99)) < 0.03:
        return 'siyah'
    if float(c.std(0).max()) < 0.002 and vis.sum() > 400:
        return 'tek renk'
    return None

def render_checked(path, tries=2):
    """Çizer ve kareyi hemen denetler. İlk bozuk karede kalıcı GPU verisi bırakılıp yeniden denenir (OptiX bellek
    taşmasında sonraki çizimler sessizce siyah dönebiliyor); yine bozuksa istisna, oyundaki dosya yerinde kalır."""
    keep = sc.render.use_persistent_data
    try:
        for t in range(tries):
            bpy.ops.render.render(write_still=True)
            why = frame_fault(_read_img_arr(path)) if os.path.exists(path) else 'dosya yazılmadı'
            if not why:
                return
            print(f'[denetim] {os.path.basename(path)}: {why}, deneme {t + 1}/{tries}')
            sc.render.use_persistent_data = False
    finally:
        sc.render.use_persistent_data = keep
    raise RenderBroken(f'{os.path.basename(path)}: {why}')

# Yumuşak gölge ve gök örtmesi, izdüşüm sınırının dışına taşar; paysız kare altta düz çizgi hâlinde keser.
def shadow_spill(bbox):
    """Temel çevresindeki yumuşak halkanın payı (metre). Halka yükseklikle büyür: kampta ~0.17, kalede 0.34."""
    return float(np.clip(0.07 * (bbox[3] - bbox[2]), 0.08, 0.34))

def edge_fade(h, w, px):
    """Kare kenarına px kala 1'den 0'a yumuşak inen çarpan."""
    r = lambda n: np.clip((np.minimum(np.arange(n), np.arange(n)[::-1]) + 0.5) / max(1.0, px), 0.0, 1.0)
    f = np.minimum(r(h)[:, None], r(w)[None, :]).astype(np.float32)
    return f * f * (3.0 - 2.0 * f)

def shadow_alpha(sh, fade_px):
    """Gölge miktarı (0..1) → alfa. Geniş güneş gölgesi yarı saydam kalır; yalnız temas yeri koyulaşır ki yapı yere otursun."""
    a = 0.54 * (1.0 - np.exp(-sh * 1.35 / 0.54))
    if NEW_LOOK:
        t = np.clip((sh - 0.66) / 0.30, 0.0, 1.0)
        a = a + 0.13 * t * t * (3.0 - 2.0 * t)
        a = a * edge_fade(*sh.shape, fade_px)
    return a

def render_view(path, colls, anchor, k=2.0, shadow=True, pad=8, bbox=None, fit=None, transparent=True, fmt='PNG', render=True, emit_normal=False, normal_v2=None, foliage=False):
    show_only(colls, shadow)
    bpy.context.view_layer.update()
    if bbox is None:
        objs = [o for c in colls for o in c.all_objects]
        bbox = proj_bbox(objs, anchor, shadow)
        if shadow and NEW_LOOK:
            g = proj_bbox(objs, anchor, False)       # gövdenin kendi sınırı: halka gölge izdüşümüne değil gövdeye eklenir
            s = shadow_spill(g)
            bbox = [min(bbox[0], g[0] - s), max(bbox[1], g[1] + s), min(bbox[2], g[2]), max(bbox[3], g[3] + s)]
    if fit:
        k = (fit - 2 * pad) / max(bbox[1] - bbox[0], bbox[3] - bbox[2]) / PPU1
    ppu = PPU1 * k
    resx = int(math.ceil((bbox[1] - bbox[0]) * ppu + 2 * pad))
    resy = int(math.ceil((bbox[3] - bbox[2]) * ppu + 2 * pad))
    cx = (bbox[0] + bbox[1]) / 2 * ppu
    cy = (bbox[2] + bbox[3]) / 2 * ppu
    cam = sc.camera
    cam.data.ortho_scale = max(resx, resy) / ppu
    cam.rotation_euler = Matrix((RB, U, D)).transposed().to_euler()
    cam.location = Vector(B(anchor)) + RB * (cx / ppu) - U * (cy / ppu) + D * 80
    # --quality=ultra: kale/duvar/kamp/kart için 2x gerçek süper-örnekleme + Lanczos3 keskinleştirme!
    bn = os.path.basename(path)
    ss = 2 if (render and QUALITY == 'ultra' and not bn.startswith('_st_') and max(resx, resy) <= 1800 and 'lanczos_downscale' in globals()) else 1
    sc.render.resolution_x = resx * ss
    sc.render.resolution_y = resy * ss
    sc.render.film_transparent = transparent
    st = sc.render.image_settings
    st.file_format = fmt
    if fmt == 'PNG':
        st.color_mode = 'RGBA'
        st.color_depth = '8'
        st.compression = 90
    else:
        st.color_mode = 'RGB'
        st.quality = 95
    sc.render.filepath = path
    out_info = {'w': resx, 'h': resy, 'ax': round(resx / 2 - cx, 2), 'ay': round(resy / 2 - cy, 2), 'k': round(k, 4)}
    use_v2 = transparent if normal_v2 is None else bool(normal_v2)
    if render:
        if emit_normal:
            stem = os.path.splitext(os.path.basename(path))[0]
            pref = os.path.join(TMP, f'_sp_{stem}_')
            n_exr = pref + 'n.exr'
            p_exr = pref + 'p.exr'
            a_exr = pref + 'a.exr'
            s_exr = pref + 's.exr'
            tmp_raw = os.path.join(TMP, f'_raw_{os.path.basename(path)}')
            tmp_comp = os.path.join(TMP, f'_comp_{os.path.basename(path)}')
            for ep in (n_exr, p_exr, a_exr, s_exr, tmp_raw, tmp_comp):
                if os.path.exists(ep):
                    os.remove(ep)
            sc.render.filepath = tmp_raw
            restore = _single_pass_compositor(pref, want_shadow=shadow, want_normal=True, want_snow_v2=use_v2)
            try:
                render_checked(tmp_raw)
            finally:
                restore()
            # 1) Saf nesne alfası (gölge yok) + Shadow Catcher'dan temiz soğuk temas gölgesini beauty PNG'ye işle
            b_arr = _read_img_arr(tmp_raw)
            obj_alpha = b_arr[..., 3].copy()
            if shadow and os.path.exists(s_exr):
                s_arr = _read_img_arr(s_exr)
                lum = 0.2126 * s_arr[..., 0] + 0.7152 * s_arr[..., 1] + 0.0722 * s_arr[..., 2]
                sh = np.clip((1.0 - lum - 0.04) / 0.96, 0.0, 1.0)
                sh_a = shadow_alpha(sh, 0.9 * shadow_spill(bbox) * ppu * ss)
                A2 = obj_alpha + (1.0 - obj_alpha) * sh_a
                tint = np.array([0.04, 0.06, 0.11], np.float32)
                pre = b_arr[..., :3] * obj_alpha[..., None] + ((1.0 - obj_alpha) * sh_a)[..., None] * tint
                comp = b_arr.copy()
                comp[..., 3] = A2
                comp[..., :3] = np.where(A2[..., None] > 1e-4, pre / np.maximum(A2[..., None], 1e-4), 0.0)
            else:
                comp = b_arr
            if ss > 1:
                comp = lanczos_downscale(comp, resx, resy, unsharp=True)
            if (shadow and os.path.exists(s_exr)) or ss > 1:
                im_b = bpy.data.images.new('_b_comp', resx, resy, alpha=True)
                im_b.colorspace_settings.name = 'sRGB'
                im_b.pixels.foreach_set(np.clip(comp, 0.0, 1.0).astype(np.float32).ravel())
                sc.render.resolution_x, sc.render.resolution_y = resx, resy
                with standard_view():
                    im_b.save_render(tmp_comp, scene=sc)
                bpy.data.images.remove(im_b)
                safe_replace(tmp_comp, path)
                if os.path.exists(tmp_raw):
                    os.remove(tmp_raw)
            else:
                safe_replace(tmp_raw, path)
            # 2) Dünya Normal + Cycles Height×AO haritasını kaydet (v2: kayıpsız doğrusal PNG; v1: eski WebP)
            if os.path.exists(n_exr):
                n_arr = _read_img_arr(n_exr)
                eff_alpha = obj_alpha if transparent else np.ones_like(obj_alpha)
                if use_v2 and os.path.exists(p_exr) and os.path.exists(a_exr):
                    p_arr = _read_img_arr(p_exr)
                    a_arr = _read_img_arr(a_exr)
                    n_enc = encode_world_normal_v2(n_arr, p_arr, a_arr, eff_alpha, anchor_z=anchor[2], foliage=foliage)
                    if ss > 1:
                        n_enc = lanczos_downscale(n_enc, resx, resy, unsharp=False)
                    n_out = save_linear_rgba_lossless(n_enc, os.path.splitext(path)[0] + '_n.webp')
                    out_info['normal'] = rel(n_out)
                    out_info['nfmt'] = 2
                else:
                    n_enc = encode_world_normal(n_arr, eff_alpha)
                    if ss > 1:
                        n_enc = lanczos_downscale(n_enc, resx, resy, unsharp=False)
                    n_webp = os.path.splitext(path)[0] + '_n.webp'
                    save_rgba_webp(n_enc, n_webp, quality=90)
                    out_info['normal'] = rel(n_webp)
                    out_info['nfmt'] = 1
            for ep in (n_exr, p_exr, a_exr, s_exr):
                if os.path.exists(ep):
                    os.remove(ep)
        else:
            tmp_out = os.path.join(TMP, f'_rv_{os.path.basename(path)}')
            sc.render.filepath = tmp_out
            render_checked(tmp_out)
            if ss > 1:
                arr_o = lanczos_downscale(_read_img_arr(tmp_out), resx, resy, unsharp=True)
                im_o = bpy.data.images.new('_rv_ss', resx, resy, alpha=(fmt == 'PNG'))
                im_o.colorspace_settings.name = 'sRGB'
                im_o.pixels.foreach_set(np.clip(arr_o, 0.0, 1.0).astype(np.float32).ravel())
                sc.render.resolution_x, sc.render.resolution_y = resx, resy
                tmp_ds = os.path.join(TMP, f'_rvds_{os.path.basename(path)}')
                with standard_view():
                    im_o.save_render(tmp_ds, scene=sc)
                bpy.data.images.remove(im_o)
                if os.path.exists(tmp_out):
                    os.remove(tmp_out)
                safe_replace(tmp_ds, path)
            else:
                safe_replace(tmp_out, path)
    return out_info

def rel(p):
    return os.path.relpath(p, os.path.dirname(OUT)).replace('\\', '/')      # her zaman 'assets/…'

def assemble(grid, out_path, fw, fh, cols):
    rows = len(grid)
    sheet = np.zeros((rows * fh, cols * fw, 4), np.float32)
    for r, row in enumerate(grid):
        for c, p in enumerate(row):
            img = bpy.data.images.load(p)
            px = np.empty(fw * fh * 4, np.float32)
            img.pixels.foreach_get(px)
            sheet[r * fh:(r + 1) * fh, c * fw:(c + 1) * fw] = px.reshape(fh, fw, 4)[::-1]
            bpy.data.images.remove(img)
    out = bpy.data.images.new('sheet', cols * fw, rows * fh, alpha=True)
    out.pixels.foreach_set(sheet[::-1].ravel())
    out.filepath_raw = out_path
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)

# ================================================================ modüller
# Dünya bölümleri art/world/*.py, birlikler art/units/*.py içinde; hepsi bu ad alanında yüklenir (ortak sc/MAT/MB).
WORLD_PARTS = ['arch_kit', 'ground', 'decor', 'barriers', 'towers', 'camps', 'icons', 'cards', 'clouds', 'ui', 'flames', 'torch', 'snow_fx', 'studio_rig', 'biomes', 'props', 'blitz_structures', 'continent']
_ART = os.path.dirname(os.path.abspath(__file__))
for _part in WORLD_PARTS:
    _p = os.path.join(_ART, 'world', _part + '.py')
    if os.path.exists(_p):
        exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))

# ================================================================ main
def save_manifest(man, mpath=None):
    """Önce yanına yaz, sonra yerine geçir: çizim yarıda öldürülürse manifest bozulmaz."""
    mpath = mpath or os.path.join(OUT, 'manifest.json')
    with open(mpath + '.tmp', 'w') as fh:
        json.dump(man, fh, indent=1)
    safe_replace(mpath + '.tmp', mpath)

def main():
    setup_scene()
    mpath = os.path.join(OUT, 'manifest.json')
    man = json.load(open(mpath)) if os.path.exists(mpath) else {}
    man['ppu'] = PPU1
    def _flush():
        save_manifest(man, mpath)
    for name, fn, prof in (('icons', render_icons, 'icons'), ('ui', render_ui, 'icons'), ('clouds', render_clouds, 'world'),
                           ('flames', render_flames, 'flames'), ('snowfx', render_snow_fx, 'snowfx'), ('cards', render_cards, 'icons')):
        if want(name):
            run_stage(name, fn, man, prof)
    if want('units'):
        render_units(man)
        _flush()
    if want('props'):
        render_props(man)
        _flush()
    if want('props') or 'tufts' in TARGETS:
        render_tufts(man)
        _flush()
    if want('towers'):
        render_towers(man)
        _flush()
    if want('barriers'):
        render_barriers(man)
        _flush()
    if want('camps'):
        render_camps(man)
        _flush()
    if want('troops') and not want('units'):
        render_troops(man)
    if 'poses' in TARGETS:
        render_poses(man)
    if 'closeup' in TARGETS:
        render_closeup(man)
    if 'repack' in TARGETS:
        repack_units(man)
    if want('ground') or want('seasons'):
        render_ground(man)
    if want('arena'):
        render_arena(man)
    if 'biomes' in TARGETS:
        render_biomes(man)
        _flush()
    if 'props3d' in TARGETS:
        render_props3d(man)
        _flush()
    if 'blitz_structures' in TARGETS:
        render_blitz_structures(man)
        _flush()
    if 'continent' in TARGETS:
        render_continent(man)
        # Saatler süren çizim sırasında başka bir üretici manifest'i değiştirmiş olabilir: taze hâli okunur, yalnız haritanın anahtarları yazılır
        if os.path.exists(mpath): man = {**json.load(open(mpath, encoding='utf-8')), **{k: man[k] for k in ('ppu', 'continent3d', 'continentMaps') if k in man}}
    if 'torchkit' in TARGETS:
        render_profile('flames')
        render_torch_kit(man)
        render_profile('world')
        _flush()
    if 'handtrack' in TARGETS:
        hand_track(man)
        _flush()
    if 'trial' in TARGETS:
        render_trial(man)
    _flush()
    print('DONE', mpath)

# Birlik iskeletleri ve animasyonları (render_units / render_troops / render_poses / closeup / repack)
exec(compile(open(os.path.join(_ART, 'units_anim.py'), encoding='utf-8').read(), 'units_anim.py', 'exec'))

main()
