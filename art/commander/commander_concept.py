# Baş Komutan (Mareşal) konsept render'ı — mevcut birim hattından bağımsız, yüksek detaylı prosedürel model.
# Ağır süvari komutanı: tam plaka zırh, vizörlü armet miğfer, flamalı mızrak, armalı heater kalkan,
# tam zırhlı + kaparisonlu savaş atı. Üç konsept varyantı: A (Altın Aslan), B (Kara Kartal), C (Kuzey Kurdu).
#
#   blender -b -P art/commander/commander_concept.py -- --quality=final --variants=A,B,C --shots=hero,helm,side,iso
#
# Birimler metre: at cidago yüksekliği ~1.6 m, +Y = atın baktığı yön, +X = binicinin sağı, +Z = yukarı.

import bpy, math, sys, os, random, importlib.util
from mathutils import Vector as V, Matrix

_spec = importlib.util.spec_from_file_location('commander_model', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'commander_model.py'))
CM = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(CM)
MATS = CM.MATS

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(k, d):
    return next((a.split('=', 1)[1] for a in ARGS if a.startswith('--' + k + '=')), d)

QUAL = arg('quality', 'final')
VARIANTS = arg('variants', 'A,B,C').split(',')
SHOTS = arg('shots', 'hero,helm,side,iso').split(',')
HERE = os.path.dirname(os.path.abspath(__file__))
OUTDIR = arg('out', os.path.join(HERE, 'concepts'))
os.makedirs(OUTDIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
# ================================================================ GPU / render
def setup_gpu():
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for dt in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dt
            prefs.get_devices()
            if any(d.type == dt for d in prefs.devices):
                for d in prefs.devices:
                    d.use = (d.type == dt)
                sc.cycles.device = 'GPU'
                return dt
        except Exception:
            pass
    sc.cycles.device = 'CPU'
    return 'CPU'

sc.render.engine = 'CYCLES'
DEV = setup_gpu()
c = sc.cycles
c.samples = 32 if QUAL == 'draft' else 512
c.use_adaptive_sampling = True
c.adaptive_threshold = 0.03 if QUAL == 'draft' else 0.006
c.use_denoising = True
try:
    c.denoiser = 'OPTIX' if DEV == 'OPTIX' else 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
except Exception:
    pass
c.max_bounces = 12
c.glossy_bounces = 8
c.transmission_bounces = 8
c.sample_clamp_indirect = 8.0
c.blur_glossy = 0.3
sc.render.use_persistent_data = True
try:
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
except Exception:
    pass
sc.view_settings.exposure = -0.55

COLL = bpy.data.collections.new('commander')
sc.collection.children.link(COLL)
COLL_KEEP = COLL
# ================================================================ ışık + kamera
def build_stage():
    w = bpy.data.worlds.new('W')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    lp = nt.nodes.new('ShaderNodeLightPath')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Window'], sep.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.10, 0.085, 0.07, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.012, 0.016, 0.026, 1)
    e = ramp.color_ramp.elements.new(0.35)
    e.color = (0.05, 0.05, 0.055, 1)
    nt.links.new(sep.outputs['Y'], ramp.inputs[0])
    bgc = nt.nodes.new('ShaderNodeBackground')
    nt.links.new(ramp.outputs[0], bgc.inputs[0])
    bga = nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'MULTIPLE_SCATTERING'
    except Exception:
        pass
    sky.sun_disc = False
    sky.sun_elevation = math.radians(30)
    sky.sun_rotation = math.radians(130)
    nt.links.new(sky.outputs['Color'], bga.inputs[0])
    bga.inputs[1].default_value = 0.018
    mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0])
    nt.links.new(bga.outputs[0], mx.inputs[1])
    nt.links.new(bgc.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])

    def light(name, kind, loc, target, energy, color, size=1.0, angle=None):
        L = bpy.data.lights.new(name, kind)
        L.energy = energy
        L.color = color
        if kind == 'AREA':
            L.shape = 'DISK'
            L.size = size
        if angle is not None:
            L.angle = math.radians(angle)
        o = bpy.data.objects.new(name, L)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (V(target) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
        return o
    tgt = (0, 0, 1.6)
    light('Key', 'SUN', (-4, 5, 7), tgt, 4.2, (1.0, 0.90, 0.76), angle=3.0)
    light('RimL', 'AREA', (-4.5, -5.0, 4.5), tgt, 2600, (0.62, 0.74, 1.0), size=3.0)
    light('RimR', 'AREA', (5.0, -4.0, 4.0), tgt, 2400, (0.70, 0.80, 1.0), size=3.0)
    light('Fill', 'AREA', (2, 7, 2.0), tgt, 700, (1.0, 0.95, 0.9), size=5.0)
    light('Top', 'AREA', (0, 0, 7), tgt, 250, (1.0, 0.97, 0.92), size=4.0)
    me = bpy.data.meshes.new('ground')
    R = 9
    me.from_pydata([(-R, -R, 0), (R, -R, 0), (R, R, 0), (-R, R, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', me)
    sc.collection.objects.link(g)
    me.materials.append(MATS['ground'])
    cd = bpy.data.cameras.new('Cam')
    cam = bpy.data.objects.new('Cam', cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return g, cam

def aim(cam, loc, target, lens=50, ortho=None):
    cam.location = loc
    cam.rotation_euler = (V(target) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    cd = cam.data
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 24
    cd.clip_start = 0.05
    cd.clip_end = 200
    if ortho:
        cd.type = 'ORTHO'
        cd.ortho_scale = ortho
    else:
        cd.type = 'PERSP'
        cd.lens = lens

SHOT_DEF = {
    #        konum yönü (hedeften),          uzaklık, hedef,            lens, çözünürlük
    'hero': (V((-0.62, 0.74, 0.18)), 10.8, V((0, 0.05, 2.08)), 50, (1600, 2000)),
    'helm': (V((-0.62, 0.76, 0.14)), 3.6, V((0.0, -0.22, 2.52)), 105, (1600, 1600)),
    'side': (V((0.97, 0.10, 0.16)), 11.0, V((0, -0.05, 2.0)), 50, (2000, 1600)),
    'back': (V((0.55, -0.80, 0.25)), 11.0, V((0, -0.05, 2.0)), 50, (1600, 2000)),
}

def render_shot(cam, ground, key, shot):
    if shot == 'iso':
        d = V((0.5, 0.5, 0.7071)).normalized()
        aim(cam, V((0, 0, 1.6)) + d * 20, V((0, 0, 1.6)), ortho=5.6)
        sc.render.resolution_x, sc.render.resolution_y = 1200, 1200
    else:
        dvec, dist, tgt, lens, res = SHOT_DEF[shot]
        aim(cam, tgt + dvec.normalized() * dist, tgt, lens)
        sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 50 if QUAL == 'draft' else 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    p = os.path.join(OUTDIR, 'komutan_%s_%s.png' % (key, shot))
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    print('RENDERED', p, flush=True)

def clear_model():
    for o in list(COLL.objects):
        me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if me is not None and me.users == 0:
            bpy.data.meshes.remove(me)

stage = None
for key in VARIANTS:
    clear_model()
    CM.build(COLL, key, ground=True)
    if stage is None:
        stage = build_stage()
    else:
        stage[0].data.materials[0] = MATS['ground']
    print('BUILT', key, len(COLL.objects), 'objects', flush=True)
    for shot in SHOTS:
        render_shot(stage[1], stage[0], key, shot)
print('DONE', flush=True)
