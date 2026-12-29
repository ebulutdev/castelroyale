"""
VOWGUARD V4 — Ultimate Blockbuster Multi-Season Battle Cinematic (Blender 5.3 Cycles / OptiX GPU).
Upgrades over V3:
  1. DENSE WALL-TO-WALL ARMIES EVERYWHERE: 1,150+ armored infantry + 48 mounted cavalry + 50 war banners
     + battlement archers + marching fortress reinforcements (ZERO empty mud/meadow!)
  2. FAST-CUT DAY -> MOONLIT WINTER NIGHT BLIZZARD MONTAGE:
     - Dynamic AIR['Kar'] snow cover blanketing the entire 24 km alpine valley, fortress, pine forest & armor!
     - Dynamic Sunset <-> Moonlit Winter Blizzard sky/fog/lighting shader with glowing amber castle windows,
       90 hand-held burning battle torches, and 850 swirling 3D snowflakes whipping across the lens!
  3. FULL BLOCKBUSTER ACTION SET-PIECES:
     - Shot 1 (0.00–1.75s): Golden-Hour Sunset Alpine Siege & Packed Legions (kuşbakışı)
     - Shot 2 (1.75–2.45s): Fast Tracking Cut on Flaming Siege Boulder streaking over armies
     - Shot 3 (2.45–4.35s): 120-Piece Destructible Stone Tower Collapse + 6 Airborne Defenders!
     - Shot 4 (4.35–6.05s): Visceral Sunset->Dusk FPS Mounted Cavalry Charge + Close Flank Blast Ragdolls
     - Shot 5 (6.05–7.05s): FAST CUT -> Moonlit Winter Night Blizzard Low Whip-Pan through Torch-Lit Cavalry Clash!
     - Shot 6 (7.05–8.05s): Winter Night Blizzard — Gök Mızrağı Fractal Lightning Splitting the Storm!
     - Shot 7 (8.05–9.85s): Winter Night Blizzard — Kıyamet Pyrotechnic Fireball + 10 Airborne Ragdoll Knights!
     - Shot 8 (9.85–12.00s + 0.50s overlap 288..299): Night Blizzard -> Golden Dawn C1-Continuous Orbit Loop!
  4. MATHEMATICALLY INVISIBLE SEAMLESS LOOP:
     - Hermite C1-matched camera position + velocity tangent into frame 0 + 12 extra overlap frames (288..299)
       cosine-blended onto frames 0..11 during encoding!

Usage:
  blender -b -P art/intro/vowguard_intro_v4.py -- --audit --samples=18 --scale=75 --fmt=png
  blender -b -P art/intro/vowguard_intro_v4.py -- --frames=0-299 --samples=18 --scale=75 --fmt=jpg --resume
"""
import bpy
import math
import os
import sys
import time
import numpy as np
from mathutils import Vector, Quaternion

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
WYV_DIR = os.path.join(REPO, 'art', 'trailer', 'wyvern')
KRA_DIR = os.path.join(REPO, 'art', 'trailer', 'krallik')
sys.path.insert(0, WYV_DIR)
sys.path.insert(0, KRA_DIR)

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ARG = {}
for a in ARGV:
    if a.startswith('--'):
        kv = a[2:].split('=', 1)
        ARG[kv[0]] = kv[1] if len(kv) > 1 else '1'

t_boot = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)

import sahne as S
import malzeme as ML
import asker as A
import doga as DG
import anim4 as AN
import sovalye as SV
import yakin as YK

AN.install()
np.seterr(all='ignore')
SV.TMP = S.TMP
ML.N.serpinti = True  # Snow dusts soldier armor naturally instead of solid paint!

# Sun & Moon directions
SUN_AZ_V4 = math.radians(-52.0)
SUN_EL_V4 = math.radians(13.5)
SUN_V4 = np.array((math.cos(SUN_EL_V4) * math.sin(SUN_AZ_V4), math.cos(SUN_EL_V4) * math.cos(SUN_AZ_V4), math.sin(SUN_EL_V4)))
SUN_C_V4 = (1.0, 0.71, 0.36)

MOON_AZ_V4 = math.radians(118.0)
MOON_EL_V4 = math.radians(32.0)
MOON_V4 = np.array((math.cos(MOON_EL_V4) * math.sin(MOON_AZ_V4), math.cos(MOON_EL_V4) * math.cos(MOON_AZ_V4), math.sin(MOON_EL_V4)))

S.SUN_AZ, S.SUN_EL, S.SUN, S.SUN_C = SUN_AZ_V4, SUN_EL_V4, SUN_V4, SUN_C_V4
S.OKCU = [(-17, -31), (-40, -36), (41, -35)]
S.KC[0] = (0.014, 0.068, 0.255, 0.0)   # Vivid Royal Sapphire Blue
S.KC[1] = (0.295, 0.012, 0.010, 0.1)   # Vivid Crimson

TAU = 2.0 * math.pi
FPS = 24
DUR = 12.0
MAIN_FRAMES = int(round(DUR * FPS))   # 288 main frames: 0..287
OVERLAP_FRAMES = 12                   # 12 overlap frames: 288..299 (0.5s invisible cross-fade!)
TOTAL_RENDER = MAIN_FRAMES + OVERLAP_FRAMES  # 300 frames total

coll, obj, H, gz, KC = S.coll, S.obj, S.H, S.gz, S.KC
v3 = lambda *a: np.array(a, dtype=float)


def ss(a, b, x):
    u = np.clip((np.asarray(x, dtype=float) - a) / max(b - a, 1e-9), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def sn(t, f, seed=0):
    return (
        math.sin(t * f * TAU + seed * 1.7) * 0.55
        + math.sin(t * f * 1.73 * TAU + seed * 3.1) * 0.30
        + math.sin(t * f * 2.91 * TAU + seed * 5.3) * 0.15
    )


def hermite(p0, v0, p1, v1, u):
    """C1-continuous cubic Hermite interpolation matching both positions and velocity tangents!"""
    u2 = u * u
    u3 = u2 * u
    return (
        (2.0 * u3 - 3.0 * u2 + 1.0) * p0
        + (u3 - 2.0 * u2 + u) * v0
        + (-2.0 * u3 + 3.0 * u2) * p1
        + (u3 - u2) * v1
    )


def hr(a, s=0.0):
    return np.mod(np.sin(np.asarray(a, dtype=float) * 127.1 + s * 311.7) * 43758.5453, 1.0)


def HR(*k):
    return (math.sin(sum(q * c for q, c in zip(k, (127.1, 311.7, 74.7, 53.3)))) * 43758.5453) % 1.0


def look(p, q, roll=0.0):
    d = Vector(np.asarray(q, float) - np.asarray(p, float))
    if d.length < 1e-6:
        d = Vector((0.0, 1.0, 0.0))
    return d.to_track_quat('-Z', 'Y') @ Quaternion((0.0, 0.0, 1.0), roll)


# ============================================================================
# 1. Cycles OptiX Setup, High-Contrast Filmic Grading & Dynamic Sunset/Night World
# ============================================================================
sc = bpy.context.scene
SAMPLES = int(ARG.get('samples', 16))
SCALE = int(ARG.get('scale', 70))
RES = (1920, 1080)

S.cycles(sc, samples=SAMPLES, scale=SCALE, res=RES)
sc.render.fps = FPS
sc.render.motion_blur_shutter = 0.28
sc.render.use_persistent_data = True
sc.cycles.adaptive_min_samples = 8
sc.cycles.adaptive_threshold = 0.048
sc.cycles.max_bounces = 3
sc.cycles.diffuse_bounces = 1
sc.cycles.glossy_bounces = 2
sc.cycles.transmission_bounces = 1
sc.cycles.transparent_max_bounces = 48
sc.cycles.volume_bounces = 0

sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - High Contrast'
sc.view_settings.exposure = 0.30

IMG_FMT = ARG.get('fmt', 'jpg').lower()
if IMG_FMT == 'png':
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.compression = 15
    IMG_EXT = 'png'
else:
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.quality = 98
    IMG_EXT = 'jpg'

S.bloom(sc)
for nd in sc.compositing_node_group.nodes:
    if nd.type == 'GLARE':
        nd.inputs['Threshold'].default_value = 1.25
        nd.inputs['Strength'].default_value = 0.30
        nd.inputs['Size'].default_value = 0.62


def setup_dynamic_day_night_world(sc_):
    """Builds a single GPU World shader blending seamlessly between Golden-Hour Sunset (NIGHT=0)
    and Moonlit Winter Blizzard Night (NIGHT=1) via a single ShaderNodeValue socket!"""
    w = bpy.data.worlds.new('gok_v4')
    sc_.world = w
    w.use_nodes = True
    w.node_tree.nodes.clear()
    n = ML.N('', w.node_tree)

    npy_path = os.path.join(S.TMP, 'gok_sunset.npy')
    if not os.path.exists(npy_path):
        npy_path = os.path.join(S.TMP, 'gok.npy')
    exr_path = npy_path.replace('.npy', '.exr')
    if not os.path.exists(exr_path) or os.path.getmtime(exr_path) < os.path.getmtime(npy_path):
        a = np.load(npy_path).astype(np.float32)
        im = bpy.data.images.new('gok_sun4', a.shape[1], a.shape[0], alpha=True, float_buffer=True)
        im.alpha_mode = 'CHANNEL_PACKED'
        im.pixels.foreach_set(a.ravel())
        im.filepath_raw, im.file_format = exr_path, 'OPEN_EXR'
        im.save()
        bpy.data.images.remove(im)
    im = bpy.data.images.load(exr_path)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.colorspace_settings.name = 'Linear Rec.709'

    d = n.vm('NORMALIZE', n.n('ShaderNodeTexCoord').outputs['Generated'])
    s = n.sep(d)
    u = n.math('MULTIPLY_ADD', n.math('ARCTAN2', s[1], s[0]), 1.0 / TAU, 0.5)
    v = n.math('DIVIDE', n.math('ARCSINE', n.math('MAXIMUM', s[2], 0.001)), math.pi / 2.0)
    t_img = n.n('ShaderNodeTexImage', extension='EXTEND', interpolation='Linear')
    t_img.image = im
    n.set(t_img.inputs[0], n.comb(u, v, 0.0))

    # --- Day / Golden-Hour Sunset Branch ---
    sky = n.n(
        'ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False,
        sun_elevation=SUN_EL_V4, sun_rotation=SUN_AZ_V4, altitude=420.0,
        air_density=1.35, aerosol_density=1.35, ozone_density=2.2,
    )
    n.set(sky.inputs[0], n.comb(s[0], s[1], n.math('MAXIMUM', s[2], 0.004)))
    bl = n.vm('SCALE', sky.outputs[0])
    bl.node.inputs['Scale'].default_value = 0.13
    c_day = n.vm('ADD', n.vm('MULTIPLY', bl, n.comb(t_img.outputs[1], t_img.outputs[1], t_img.outputs[1])), n.vm('MULTIPLY', t_img.outputs[0], (1.08,) * 3))
    mu = n.math('MAXIMUM', n.vm('DOT_PRODUCT', d, tuple(SUN_V4), out=1), 0.0)
    halo = n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu, 650.0), 11.0), n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu, 45.0), 0.72), n.math('MULTIPLY', n.math('POWER', mu, 6.0), 0.24)))
    c_day = n.vm('ADD', c_day, n.vm('MULTIPLY', n.comb(halo, halo, halo), n.vm('MULTIPLY', (1.15, 0.68, 0.32), n.comb(t_img.outputs[1], t_img.outputs[1], t_img.outputs[1]))))
    hz = n.math('POWER', n.math('SUBTRACT', 1.0, n.math('MAXIMUM', s[2], 0.0)), 16.0)
    fc_day = n.mix(n.math('MULTIPLY', n.math('POWER', mu, 4.5), 0.72), (0.18, 0.26, 0.44), (1.12, 0.64, 0.30))
    c_day = n.mix(n.math('MULTIPLY', hz, 0.76), c_day, fc_day)

    # --- Moonlit Winter Night Blizzard Branch ---
    # Deep stormy alpine indigo-navy sky + backlit cumulus moon clouds + silver moon glow!
    z_cl = n.rng(s[2], 0.0, 0.55)
    c_nbase = n.mix(z_cl, (0.042, 0.072, 0.145), (0.008, 0.016, 0.042))
    # Cloud silhouettes lit subtly by cold moonlight
    mu_m = n.math('MAXIMUM', n.vm('DOT_PRODUCT', d, tuple(MOON_V4), out=1), 0.0)
    m_halo = n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu_m, 900.0), 8.5), n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu_m, 40.0), 0.32), n.math('MULTIPLY', n.math('POWER', mu_m, 5.0), 0.10)))
    cloud_cov = n.math('SUBTRACT', 1.0, t_img.outputs[1])
    c_ncloud = n.mix(n.math('MULTIPLY', cloud_cov, 0.75), c_nbase, (0.055, 0.088, 0.165))
    c_night = n.vm('ADD', c_ncloud, n.vm('MULTIPLY', n.comb(m_halo, m_halo, m_halo), (0.58, 0.78, 1.15)))
    c_night = n.mix(n.math('MULTIPLY', hz, 0.68), c_night, (0.068, 0.105, 0.195))

    night_nd = n.n('ShaderNodeValue')
    night_nd.label = 'gece'
    night_nd.outputs[0].default_value = 0.0
    c_final = n.mix(night_nd.outputs[0], c_day, c_night)

    bg, o = n.n('ShaderNodeBackground'), n.n('ShaderNodeOutputWorld')
    n.set(bg.inputs[0], c_final)
    n.t.links.new(bg.outputs[0], o.inputs[0])
    w.cycles.sampling_method = 'MANUAL'
    w.cycles.sample_map_resolution = 1024
    return w, night_nd.outputs[0]


def patch_dynamic_snow(mat_names):
    """Wires AIR['Kar'] winter snow blanket directly onto terrain, grass, conifer pines & rocks!"""
    g = bpy.data.node_groups.new('KarOrtu', 'ShaderNodeTree')
    n = ML.N('', g)
    g.interface.new_socket(name='S', in_out='INPUT', socket_type='NodeSocketShader')
    g.interface.new_socket(name='S', in_out='OUTPUT', socket_type='NodeSocketShader')
    gi, go = n.n('NodeGroupInput'), n.n('NodeGroupOutput')
    p = n.pos()
    up = n.up()
    nz1 = n.noise(p, 0.055, 5, 0.62)
    nz2 = n.noise(p, 1.4, 4, 0.6)
    nz = n.math('ADD', n.math('MULTIPLY', nz1, 0.65), n.math('MULTIPLY', nz2, 0.35))
    kar = n.air('Kar')
    # Snow blankets flatter ground, hills, pines & boulders organically when AIR['Kar'] > 0
    slope_mask = n.rng(n.math('ADD', up, n.math('MULTIPLY_ADD', nz, 0.62, -0.31)), 0.18, 0.68)
    fac = n.math('MULTIPLY', slope_mask, n.math('MULTIPLY', kar, 1.12), clamp=True)
    sn_bs = n.n('ShaderNodeBsdfPrincipled')
    n.set(sn_bs.inputs['Base Color'], n.mix(nz2, (0.50, 0.60, 0.78), (0.74, 0.80, 0.90)))
    sn_bs.inputs['Roughness'].default_value = 0.56
    sn_bs.inputs['Coat Weight'].default_value = 0.16
    sn_bs.inputs['Coat Roughness'].default_value = 0.28
    n.set(sn_bs.inputs['Normal'], n.bump(nz2, 0.36, 0.05))
    mx = n.n('ShaderNodeMixShader')
    n.set(mx.inputs[0], fac)
    n.t.links.new(gi.outputs[0], mx.inputs[1])
    n.t.links.new(sn_bs.outputs[0], mx.inputs[2])
    n.t.links.new(mx.outputs[0], go.inputs[0])

    for m_name in mat_names:
        m = bpy.data.materials.get(m_name)
        if not m or not m.node_tree:
            continue
        t = m.node_tree
        o = next((x for x in t.nodes if x.type == 'OUTPUT_MATERIAL'), None)
        if not o or not o.inputs[0].links:
            continue
        src = o.inputs[0].links[0].from_socket
        x = t.nodes.new('ShaderNodeGroup')
        x.node_tree = g
        t.links.new(src, x.inputs[0])
        t.links.new(x.outputs[0], o.inputs[0])


print('[v4] building 24km alpine valley, pine forest, boulders & medieval citadel...', flush=True)
AIR = S.kur(sc, orman=True)
AIR['Kar'].default_value = 0.0
AIR['Islak'].default_value = 0.14
_, WORLD_NIGHT = setup_dynamic_day_night_world(sc)

if 'gunes' in bpy.data.lights:
    LT_SUN = bpy.data.lights['gunes']
    LT_SUN.energy = 8.4
    LT_SUN.angle = math.radians(0.85)
    LT_SUN.color = SUN_C_V4
else:
    LT_SUN = None

# Crisp Moonlit Winter Blizzard directional moon light
LT_MOON = bpy.data.lights.new('ay', 'SUN')
LT_MOON.energy = 0.0
LT_MOON.angle = math.radians(1.6)
LT_MOON.color = (0.48, 0.72, 1.0)
lt_moon_ob = bpy.data.objects.new('ay', LT_MOON)
lt_moon_ob.rotation_euler = Vector(MOON_V4).to_track_quat('Z', 'Y').to_euler()
coll('isik').objects.link(lt_moon_ob)

# Soldier materials (rich dyes + weathered steel + dustable snow!)
m_as = ML.soldiers(S.IMG)
m_as[A.MI['cloth']] = YK.kumas(S.IMG)
m_as[A.MI['linen']] = YK.keten()
m_as[A.MI['steel']] = SV.celik('a_celik', None, 1.3, 0.84, isirik=0.62, kabart=0.22)

# ============================================================================
# 2. Soldier, Subdivided Close-up, Ragdoll, Warhorse & Hero Commander
# ============================================================================
KINDS = ['knight', 'arms', 'spear', 'archer', 'banner', 'torch']
CL = [c for c in ('idle', 'walk', 'run', 'attack', 'slash', 'block', 'cheer', 'shoot', 'death', 'death2') if c in A.CLIPS]
CI = {c: i for i, c in enumerate(CL)}
CYC = {
    'idle': 3.2, 'walk': 1.0, 'run': 0.60, 'attack': 1.08, 'slash': 0.98,
    'block': 1.45, 'cheer': 1.25, 'shoot': 1.75, 'death': 1.05, 'death2': 1.05,
}
CYCA = np.array([CYC[c] for c in CL], dtype=float)
NP = 16

BODY = {k: A.human(k) for k in KINDS}
for b in BODY.values():
    b['V'] = np.nan_to_num(b['V'])
ZENGIN = {k: YK.zengin(k, BODY[k]) for k in KINDS}


def pose_ragdoll(t_air, seed):
    w1 = math.sin(t_air * 9.5 + seed * 4.1)
    w2 = math.cos(t_air * 11.2 + seed * 7.3)
    w3 = math.sin(t_air * 7.8 + seed * 2.7)
    arch = 0.42 + 0.24 * w3
    P = A.Pose(
        spine=(arch * 0.55, 0.28 * w1, 0.35 * w2),
        chest=(arch * 0.65, -0.25 * w2, 0.40 * w1),
        head=(-0.55 + 0.35 * w2, 0.30 * w1, 0.45 * w3),
        capeU=(-1.15 + 0.30 * w1, 0.25 * w2, 0.20 * w3),
        capeL=(-0.55 + 0.40 * w2, -0.20 * w1, 0.25 * w3),
    )
    A.arm(P, 'R', 1.85 + 0.65 * w1, 0.95 + 0.45 * w2, el=0.45 + 0.55 * abs(w3), wr=0.3 * w2)
    A.arm(P, 'L', 1.55 - 0.70 * w2, 0.85 + 0.40 * w1, z=-0.35, el=0.55 + 0.50 * abs(w1))
    P['hipR'] = (-0.55 + 0.55 * w2, 0.28 + 0.16 * w1, 0.18 * w3)
    P['knR'] = (-0.85 - 0.55 * max(0.0, w1), 0.0, 0.0)
    P['anR'] = (-0.45, 0.0, 0.0)
    P['hipL'] = (0.45 - 0.55 * w1, -0.28 - 0.16 * w2, -0.18 * w3)
    P['knL'] = (-1.15 - 0.45 * max(0.0, -w2), 0.0, 0.0)
    P['anL'] = (-0.40, 0.0, 0.0)
    return P


_mc = {}


def pose(k, c, p):
    return A.CLIPS[CL[c]](p, KINDS[k])


def cmesh(k, c, p):
    key = (k, c, p)
    if key not in _mc:
        b = BODY[KINDS[k]]
        _mc[key] = ML.to_mesh(f'a{k}_{c}_{p}', A.skin(b, pose(k, c, p / NP)), b['F'], b['M'], m_as, b['V'], b['UV'])
    return _mc[key]


# MASSIVE 1,480-SOLDIER POOL — ZERO EMPTY VALLEY ANYWHERE!!
NPOOL = 1480
NNEAR = 8
POOL = []
for i in range(NPOOL):
    o = bpy.data.objects.new(f'er_{i}', cmesh(0, 0, 0))
    coll('asker').objects.link(o)
    o.hide_render = True
    POOL.append(o)

NEARM = {}


def near_mesh(slot, k, P, zen=True):
    key = (slot, k, zen)
    b = (ZENGIN if zen else BODY)[KINDS[k]]
    v = A.skin(b, P).astype(np.float32)
    if key not in NEARM:
        NEARM[key] = ML.to_mesh(f'yakin{slot}_{k}_{int(zen)}', v, b['F'], b['M'], m_as, b['V'], b['UV'], sharp=56 if zen else 35)
    me = NEARM[key]
    me.vertices.foreach_set('co', v.ravel())
    me.update()
    return me


# 18 Hero Close-Up Airborne Ragdoll Warriors (Catmull-Clark subdivided!)
RAG_SLOTS = []
for i in range(18):
    k_r = 'knight' if i % 3 == 0 else ('arms' if i % 3 == 1 else 'spear')
    b_r = ZENGIN[k_r]
    me_r = ML.to_mesh(f'ragdoll_{i}', A.skin(b_r, pose_ragdoll(0.0, i)), b_r['F'], b_r['M'], m_as, b_r['V'], b_r['UV'], sharp=56)
    ob_r = obj(me_r, 'kahraman', (0, 0, -50), 0.0, 1.0, KC[1])
    ob_r.hide_render = True
    RAG_SLOTS.append((ob_r, me_r, b_r, k_r))

# 48 Mounted Cavalry Warhorses (24 Royal Blue + 24 Crimson!)
RIDER_BODY = {'knight': A.rider('knight'), 'spear': A.rider('spear')}
for rb in RIDER_BODY.values():
    rb['V'] = np.nan_to_num(rb['V'])

_rcm = {}


def rider_cmesh(rk, clip_name, ph_idx):
    key = (rk, clip_name, ph_idx)
    if key not in _rcm:
        b = RIDER_BODY[rk]
        _rcm[key] = ML.to_mesh(f'cav_{rk}_{clip_name}_{ph_idx}', A.skin(b, A.CLIPS[clip_name](ph_idx / 16.0, rk)), b['F'], b['M'], m_as, b['V'], b['UV'])
    return _rcm[key]


NCAV = 48
CAV_POOL = []
for i in range(NCAV):
    o = bpy.data.objects.new(f'cav_{i}', rider_cmesh('knight', 'gallop', 0))
    coll('asker').objects.link(o)
    o.hide_render = True
    CAV_POOL.append(o)

# Riveted-greathelm Hero Commander + Warhorse
HB = SV.kur()
HB['V'] = np.nan_to_num(HB['V'])
m_h = m_as + SV.malzemeler()
hme = ML.to_mesh('kahraman', A.skin(HB, A.CLIPS['idle'](0.0, 'knight')).astype(np.float32), HB['F'], HB['M'], m_h, HB['V'], HB['UV'], sharp=0)
hero = obj(hme, 'kahraman', (0, 0, -50), 0.0, 1.0, KC[0])

H_HORSE = A.horse()
H_HORSE['V'] = np.nan_to_num(H_HORSE['V'])
hh_me = ML.to_mesh('hero_horse', A.skin(H_HORSE, A.CLIPS['gallop'](0.0, 'knight')), H_HORSE['F'], H_HORSE['M'], m_as, H_HORSE['V'], H_HORSE['UV'], sharp=45)
hero_horse = obj(hh_me, 'kahraman', (0, 0, -50), 0.0, 1.0, KC[0])

# ============================================================================
# 3. Animated Cloth War Banners (50 battlefield flags + castle flags + Hero Banner!)
# ============================================================================
FN = 16


def flagmesh(i):
    n, m = 22, 11
    u = np.linspace(0, 1, n)[:, None]
    v = np.linspace(0, 1, m)[None, :]
    ph = TAU * i / FN
    w = 0.24 * (u ** 0.8) * np.sin(u * 8.5 - ph + v * 0.9) + 0.08 * u * np.sin(u * 17.0 - 2.0 * ph + v * 2.0)
    dr = -0.14 * (u ** 1.6) + 0.02 * np.sin(u * 8.0 - ph)
    tail = 0.24 * np.where(u > 0.78, (u - 0.78) / 0.22, 0.0) * (1.0 - np.abs(v * 2.0 - 1.0))
    P = np.stack([u * 1.85 * (1.0 - 0.05 * np.sin(ph)) - tail, w, -v * 1.15 * (1.0 - 0.10 * u) + dr], axis=-1)
    ix = np.arange(n * m).reshape(n, m)
    f = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], axis=-1).reshape(-1, 4)
    uv = np.stack([u * 1.55 - 0.28 + 0.0 * v, 1.06 - v * 1.12 + 0.0 * u], axis=-1).reshape(-1, 2)
    return ML.to_mesh(f'sancak{i}', P.reshape(-1, 3), f, np.zeros(len(f)), [ML.M['b_cloth']], None, uv, smooth=True, sharp=0)


FM = [flagmesh(i) for i in range(FN)]
WA = math.atan2(-0.35, 0.92)
BF = [(obj(FM[0], 'bayrak', p, WA + HR(i) * 0.3 - 0.15, h / 1.5, KC[k]), HR(i, 2)) for i, (p, h, k) in enumerate(S.FLAGS)]
SF = [obj(FM[0], 'bayrak', (0, 0, -50), WA, 0.88, KC[0]) for _ in range(84)]

HB_POS = np.array([-3.2, -5.2])
hb_z = gz(HB_POS)
hb_pole_g = S.Y.G(707)
hb_pole_g.rev([(0.054, 0.0), (0.044, 2.3), (0.032, 4.62)], 'timber', seg=12)
hb_pole_g.box((0, 0, 4.68), (0.09, 0.09, 0.14), 'gold')
obj(ML.build_mesh('hero_banner_pole', hb_pole_g.done(), S.M_YP), 'yapi', (*HB_POS, hb_z), 0.0, 1.0, KC[0])
HERO_FLAG = obj(FM[0], 'bayrak', (HB_POS[0], HB_POS[1], hb_z + 4.45), WA + 0.25, 1.28, KC[0])

# ============================================================================
# 4. 120-Piece Destructible Stone Watchtower + Flaming Siege Boulder
# ============================================================================
TOWER_XY = np.array([15.5, -22.0])
TOWER_Z0 = gz(TOWER_XY)
TOWER_HIT_POS = v3(TOWER_XY[0], TOWER_XY[1] + 2.3, TOWER_Z0 + 8.6)
T_TOWER_HIT = 2.60


def build_destructible_tower():
    rng = np.random.default_rng(303)
    gb = S.Y.G(304)
    gb.box((0, 0, 2.15), (2.75, 2.75, 2.25), 'stone', taper=0.92)
    for sx in (-1, 1):
        for sy in (-1, 1):
            gb.box((sx * 2.55, sy * 2.55, 2.0), (0.55, 0.55, 2.15), 'trim', taper=0.88)
    gb.box((0, -2.65, 1.25), (0.85, 0.25, 1.25), 'dark')
    gb.box((0, 0, 4.35), (2.45, 2.45, 0.16), 'plank')
    obj(ML.build_mesh('dtower_base', gb.done(), S.M_YP), 'yapi', (*TOWER_XY, TOWER_Z0 - 0.15), 0.0, 1.0, KC[0])

    def box_piece_mesh(name, hx, hy, hz, mat_name):
        g = S.Y.G(abs(hash(name)) % 9999)
        g.box((0, 0, 0), (hx, hy, hz), mat_name)
        return ML.build_mesh(name, g.done(), S.M_YP)

    m_stone_l = box_piece_mesh('dt_stone_l', 0.82, 0.46, 0.49, 'stone')
    m_stone_s = box_piece_mesh('dt_stone_s', 0.78, 0.46, 0.49, 'trim')
    m_merlon = box_piece_mesh('dt_merlon', 0.48, 0.38, 0.62, 'trim')
    m_beam = box_piece_mesh('dt_beam', 0.14, 2.25, 0.16, 'timber')
    m_slate = box_piece_mesh('dt_slate', 1.48, 0.12, 1.85, 'roof')

    pieces = []

    def add_piece(me, local_pos, local_rot, mass=1.0, is_roof=False):
        wx, wy, wz = TOWER_XY[0] + local_pos[0], TOWER_XY[1] + local_pos[1], TOWER_Z0 + local_pos[2]
        o = obj(me, 'yapi', (wx, wy, wz), local_rot, 1.0, KC[0])
        p0 = v3(wx, wy, wz)
        rel = p0 - TOWER_HIT_POS
        dist = max(np.linalg.norm(rel), 0.4)
        rad_dir = rel / dist
        blast_mag = (17.5 / (1.0 + dist * 0.22)) * rng.uniform(0.78, 1.32) / math.sqrt(mass)
        vel = rad_dir * blast_mag + v3(rng.normal(0, 2.8), -5.0 - rng.uniform(0.6, 4.8), 3.6 + (3.6 if is_roof else 2.0) * rng.random())
        ang_v = rng.normal(0, 4.8 if not is_roof else 3.4, 3)
        delay = max(0.0, (dist - 1.2) * 0.030 + rng.uniform(0.0, 0.035))
        pieces.append((o, p0, np.array(local_rot, float), vel, ang_v, delay))

    hw = 2.26
    for course in range(7):
        zc = 4.72 + course * 0.94
        for side_i in range(4):
            for bi in range(3):
                u_pos = -1.50 + bi * 1.50
                me_b = m_stone_l if (bi + course) % 2 == 0 else m_stone_s
                if side_i == 0:
                    add_piece(me_b, (u_pos, hw, zc), (0.0, 0.0, 0.0), mass=1.0)
                elif side_i == 1:
                    add_piece(me_b, (u_pos, -hw, zc), (0.0, 0.0, 0.0), mass=1.0)
                elif side_i == 2:
                    add_piece(me_b, (hw, u_pos, zc), (0.0, 0.0, math.pi * 0.5), mass=1.0)
                else:
                    add_piece(me_b, (-hw, u_pos, zc), (0.0, 0.0, math.pi * 0.5), mass=1.0)

    for side_i in range(4):
        for u_pos in (-1.92, -0.64, 0.64, 1.92):
            if side_i == 0:
                add_piece(m_merlon, (u_pos, hw + 0.10, 11.75), (0.0, 0.0, 0.0), mass=0.75)
            elif side_i == 1:
                add_piece(m_merlon, (u_pos, -(hw + 0.10), 11.75), (0.0, 0.0, 0.0), mass=0.75)
            elif side_i == 2:
                add_piece(m_merlon, (hw + 0.10, u_pos, 11.75), (0.0, 0.0, math.pi * 0.5), mass=0.75)
            else:
                add_piece(m_merlon, (-(hw + 0.10), u_pos, 11.75), (0.0, 0.0, math.pi * 0.5), mass=0.75)

    for bx in (-1.6, -0.55, 0.55, 1.6):
        add_piece(m_beam, (bx, 0.0, 11.15), (0.0, 0.0, 0.0), mass=0.7, is_roof=True)
    for px, py in ((-2.0, -2.0), (2.0, -2.0), (2.0, 2.0), (-2.0, 2.0)):
        add_piece(m_beam, (px, py, 12.5), (math.pi * 0.5, 0.0, 0.0), mass=0.65, is_roof=True)

    for tier, (rz, rr, tilt) in enumerate(((13.6, 1.78, 0.52), (15.4, 0.72, 0.54))):
        for side_i in range(4):
            a = side_i * math.pi * 0.5
            for off in (-0.75, 0.75) if tier == 0 else (0.0,):
                lx = math.sin(a) * rr + math.cos(a) * off
                ly = math.cos(a) * rr - math.sin(a) * off
                add_piece(m_slate, (lx, ly, rz), (tilt * math.cos(a), -tilt * math.sin(a), a), mass=0.55, is_roof=True)

    tf_ob = obj(FM[0], 'bayrak', (TOWER_XY[0], TOWER_XY[1], TOWER_Z0 + 16.8), WA, 1.15, KC[0])
    tf_p0 = v3(TOWER_XY[0], TOWER_XY[1], TOWER_Z0 + 16.8)
    tf_vel = v3(-3.8, -6.5, 9.2)
    tf_ang = v3(2.8, 4.1, 1.9)

    m_bould = ML.N('d_boulder')
    _bp = m_bould.pos()
    m_bould.surf(m_bould.mix(m_bould.noise(_bp, 6, 6, 0.7), (0.035, 0.025, 0.020), (0.14, 0.09, 0.06)), 0.92, 0.0, m_bould.bump(m_bould.noise(_bp, 14, 5), 0.9, 0.05), snow=0.0)
    boulder_ob = obj(DG.rockmesh(999, m_bould.m), 'efekt', (0, 0, -50), 0.0, (0.95, 0.88, 0.92))

    # Detached spinning shields & splinters
    m_sh_g = A.Mesh()
    _t, _u = np.linspace(0, 1, 10), np.linspace(-1, 1, 7)
    _hw = np.where(_t < 0.4, 0.28, 0.28 * np.sqrt(np.maximum(1 - ((_t - 0.4) / 0.6) ** 2.1, 0.0)) + 0.005)
    _Y = _hw[:, None] * _u
    _Z = np.repeat((0.32 - 0.76 * _t)[:, None], 7, 1)
    _X = -0.055 * (1 - _u ** 2)[None] * np.minimum(1, _hw / 0.28)[:, None]
    _P = np.stack([_X, _Y, _Z], -1)
    _uv = np.stack([0.5 - _Y / 0.58, 0.5 + (_Z + 0.07) / 0.80], -1)
    m_sh_g.sheet(_P, 'shield', A.W1('root'), _uv.reshape(-1, 2))
    m_sh_g.sheet(_P[:, ::-1] + (0.02, 0, 0), 'wood', A.W1('root'))
    _sb = m_sh_g.done()
    m_shield_deb = ML.to_mesh('deb_shield', _sb['V'], _sb['F'], _sb['M'], m_as, _sb['V'], _sb['UV'])

    props = []
    for i in range(24):
        is_sh = i % 2 == 0
        o = obj(m_shield_deb if is_sh else m_beam, 'tas', (0, 0, -50), 0.0, 1.05 if is_sh else 0.28, KC[1 if i < 16 else 0])
        o.hide_render = True
        props.append(o)

    return pieces, (tf_ob, tf_p0, tf_vel, tf_ang), boulder_ob, props


TOWER_PIECES, TOWER_FLAG_DATA, BOULDER_OB, DEBRIS_PROPS = build_destructible_tower()


def tower_boulder_pos(t):
    s = t - T_TOWER_HIT
    T_flight = 1.65
    u = (s + T_flight) / T_flight
    p_start = v3(6.0, 94.0, gz((6.0, 94.0)) + 4.5)
    d = TOWER_HIT_POS - p_start
    arc = 21.0
    p = p_start + d * u + v3(0, 0, 4.0 * arc * u * (1.0 - u))
    vel = (d + v3(0, 0, 4.0 * arc * (1.0 - 2.0 * u))) / T_flight
    return p, vel


def tower_sim_time(t):
    # Reset watchtower cleanly OFF-CAMERA during the fast cut into Winter Night (t >= 6.04s, facing North away from tower)
    # so Shot 8's dawn reveal shows an intact snow-dusted tower matching frame 0 with ZERO visible pop!
    if t >= 6.04:
        return 0.0
    s = t - T_TOWER_HIT
    if s <= 0.0:
        return 0.0
    if s < 0.80:
        return s * 0.48
    return 0.80 * 0.48 + (s - 0.80) * 0.92


def update_destructible_tower(t, fi):
    st = tower_sim_time(t)
    for o, p0, r0, vel, ang_v, dl in TOWER_PIECES:
        a = st - dl
        if a <= 0.0:
            o.location = p0
            o.rotation_euler = r0
        else:
            p = p0 + vel * a - v3(0, 0, 4.9 * a * a)
            gnd = gz(p[:2]) + 0.35
            if p[2] <= gnd:
                disc = vel[2] ** 2 + 2.0 * 9.8 * max(p0[2] - gnd, 0.01)
                t_imp = (vel[2] + math.sqrt(max(disc, 0.0))) / 9.8
                dt_g = max(0.0, a - t_imp)
                slide = 1.0 - math.exp(-dt_g * 3.5)
                p = p0 + vel * t_imp - v3(0, 0, 4.9 * t_imp * t_imp)
                p[0] += vel[0] * 0.28 * slide
                p[1] += vel[1] * 0.28 * slide
                p[2] = gz(p[:2]) + 0.32 + 0.35 * abs(math.sin(min(dt_g, 0.5) * math.pi * 2.0)) * math.exp(-dt_g * 4.5)
                o.location = p
                o.rotation_euler = r0 + ang_v * (t_imp + 0.22 * slide)
            else:
                o.location = p
                o.rotation_euler = r0 + ang_v * a

    tf_ob, tf_p0, tf_vel, tf_ang = TOWER_FLAG_DATA
    tf_ob.data = FM[(fi + 5) % FN]
    if st <= 0.05:
        tf_ob.location = tf_p0
        tf_ob.rotation_euler = (0.0, 0.0, WA)
    else:
        a = st - 0.05
        p = tf_p0 + tf_vel * a - v3(0, 0, 4.9 * a * a)
        p[2] = max(p[2], gz(p[:2]) + 0.2)
        tf_ob.location = p
        tf_ob.rotation_euler = (tf_ang[0] * a, tf_ang[1] * a, WA + tf_ang[2] * a)

    if 1.1 <= t <= T_TOWER_HIT + 0.04:
        bp, bv = tower_boulder_pos(t)
        BOULDER_OB.hide_render = False
        BOULDER_OB.location = bp
        BOULDER_OB.rotation_euler = (t * 6.5, t * 4.2, t * 3.1)
        return bp, bv
    BOULDER_OB.hide_render = True
    return None


# ============================================================================
# 5. Heroic Mid-Air Flying Ragdolls (Tower Blast + FPS Flank Blast + Night Kıyamet!)
# ============================================================================
SKILL_CENTER = np.array([1.5, 9.5])
SKILL_Z = gz(SKILL_CENTER)
T_FPS_BLAST = 5.15
FPS_BLAST_POS = np.array([-6.2, -3.5])
FPS_BLAST_Z = gz(FPS_BLAST_POS)
T_LIGHTNING = 7.22
T_QUAKE = 8.22


def build_hero_ragdolls():
    specs = []
    # A. 6 Blue Tower Defenders blasted HIGH & OUTWARD off the exploding stone tower (t=2.60s)
    tower_launches = [
        ((-1.8, -2.1, 11.8), (-9.2, -10.5, 12.8), (5.8, -3.6, 2.8), 0.00, 0),
        ((0.0, -2.3, 12.0), (-2.0, -12.8, 14.5), (-6.4, 3.2, -3.4), 0.01, 0),
        ((2.0, -1.9, 11.8), (8.6, -11.0, 12.2), (5.1, 5.4, -2.5), 0.00, 0),
        ((-2.2, 0.2, 11.9), (-11.2, -6.5, 11.4), (-6.2, -4.5, 3.2), 0.02, 0),
        ((2.2, 0.4, 12.0), (10.5, -7.2, 13.4), (6.6, -3.1, 2.2), 0.02, 0),
        ((0.2, 0.8, 12.2), (-3.5, -8.0, 16.0), (-5.2, 5.8, -2.8), 0.00, 0),
    ]
    for i, (off, vel, spin, dl, sd) in enumerate(tower_launches):
        p0 = v3(TOWER_XY[0] + off[0], TOWER_XY[1] + off[1], TOWER_Z0 + off[2])
        specs.append(dict(slot=i, t0=T_TOWER_HIT + dl, p0=p0, vel=v3(*vel), spin=v3(*spin), side=sd, mode='tower', yaw0=math.pi + i * 0.6))

    # B. 3 Crimson Warriors blasted cleanly across the sky RIGHT IN FRONT OF the FPS mounted commander!
    fps_launches = [
        ((-5.2, -3.2, 0.4), (9.5, -3.2, 9.2), (6.8, 3.4, -4.2), 0.00, 1),
        ((-6.0, -2.4, 0.4), (11.2, -1.5, 10.6), (-6.2, 4.8, 3.5), 0.02, 1),
        ((-4.6, -4.2, 0.4), (8.2, -5.0, 8.4), (5.4, -5.2, 3.0), 0.04, 1),
    ]
    for j, (pos_xy, vel, spin, dl, sd) in enumerate(fps_launches):
        p0 = v3(pos_xy[0], pos_xy[1], gz(pos_xy[:2]) + pos_xy[2])
        specs.append(dict(slot=6 + j, t0=T_FPS_BLAST + dl, p0=p0, vel=v3(*vel), spin=v3(*spin), side=sd, mode='fps', yaw0=0.4 + j))

    # C. 9 Subdivided Crimson Knights HURLED HIGH ACROSS THE ENTIRE NIGHT SKY ABOVE THE FIREBALL!
    quake_launches = [
        ((-1.2, 6.8), (-4.4, -7.2, 13.8), (6.2, -3.8, 3.5), 0.00, 1),
        ((0.8, 6.6), (0.8, -8.5, 15.0), (-6.8, 4.4, -3.1), 0.01, 1),
        ((2.8, 7.0), (5.4, -7.2, 13.5), (5.4, 5.5, 2.8), 0.01, 1),
        ((-2.6, 7.6), (-6.8, -5.2, 15.8), (-5.8, -4.8, 3.8), 0.02, 1),
        ((3.8, 7.8), (7.4, -4.8, 15.2), (6.5, -4.0, -3.2), 0.02, 1),
        ((-0.4, 8.2), (-2.6, -4.4, 17.0), (-7.2, 2.8, 4.4), 0.00, 1),
        ((2.2, 8.4), (3.8, -3.8, 16.4), (5.8, 4.6, -3.6), 0.02, 1),
        ((-3.4, 8.8), (-8.2, -2.6, 13.8), (-5.0, 5.8, 2.4), 0.03, 1),
        ((4.6, 9.0), (8.2, -2.0, 14.2), (6.2, -4.6, -2.8), 0.03, 1),
    ]
    for j, (xy, vel, spin, dl, sd) in enumerate(quake_launches):
        p0 = v3(xy[0], xy[1], gz(xy) + 0.35)
        specs.append(dict(slot=9 + j, t0=T_QUAKE + dl, p0=p0, vel=v3(*vel), spin=v3(*spin), side=sd, mode='quake', yaw0=math.pi + j * 0.5))

    return specs


HERO_RAGDOLLS = build_hero_ragdolls()


def quake_sim_time(t):
    s = t - T_QUAKE
    if s <= 0.0:
        return 0.0
    if s < 0.72:
        return s * 0.54
    return 0.72 * 0.54 + (s - 0.72) * 1.0


def update_hero_ragdolls(t):
    for sp in HERO_RAGDOLLS:
        ob, me, b, _ = RAG_SLOTS[sp['slot']]
        ob.color = KC[sp['side']]
        if sp['mode'] == 'tower':
            st = tower_sim_time(t) - (sp['t0'] - T_TOWER_HIT)
            if t < T_TOWER_HIT or t >= 6.04:
                ob.hide_render = False
                P = A.CLIPS['shoot']((t / 1.75 + sp['slot'] * 0.17) % 1.0, 'archer')
                me.vertices.foreach_set('co', A.skin(b, P).astype(np.float32).ravel())
                me.update()
                ob.location = sp['p0']
                ob.rotation_euler = (0.0, 0.0, 0.0)
                continue
            a = st
        elif sp['mode'] == 'quake':
            if t < sp['t0']:
                ob.hide_render = True
                continue
            a = quake_sim_time(t) - (sp['t0'] - T_QUAKE)
        else:
            if t < sp['t0'] or t > 7.2:
                ob.hide_render = True
                continue
            a = t - sp['t0']

        if a < 0.0 or a > 3.6:
            ob.hide_render = True
            continue

        ob.hide_render = False
        p = sp['p0'] + sp['vel'] * a - v3(0, 0, 4.9 * a * a)
        gnd = gz(p[:2]) + 0.18
        if p[2] <= gnd:
            disc = sp['vel'][2] ** 2 + 2.0 * 9.8 * max(sp['p0'][2] - gnd, 0.01)
            t_imp = (sp['vel'][2] + math.sqrt(max(disc, 0.0))) / 9.8
            dt_g = max(0.0, a - t_imp)
            slide = 1.0 - math.exp(-dt_g * 3.0)
            p = sp['p0'] + sp['vel'] * t_imp - v3(0, 0, 4.9 * t_imp * t_imp)
            p[0] += sp['vel'][0] * 0.35 * slide
            p[1] += sp['vel'][1] * 0.35 * slide
            p[2] = gz(p[:2]) + 0.16
            P = A.CLIPS['death'](0.985, 'knight')
            me.vertices.foreach_set('co', A.skin(b, P).astype(np.float32).ravel())
            me.update()
            ob.location = p
            ob.rotation_euler = (0.0, 0.0, sp['yaw0'] + sp['spin'][2] * t_imp)
        else:
            P = pose_ragdoll(a, sp['slot'] * 1.9 + 0.4)
            me.vertices.foreach_set('co', A.skin(b, P).astype(np.float32).ravel())
            me.update()
            ob.location = p
            ob.rotation_euler = (sp['spin'][0] * a, sp['spin'][1] * a, sp['yaw0'] + sp['spin'][2] * a)

    rng_p = np.random.default_rng(777)
    for i, o in enumerate(DEBRIS_PROPS):
        if i < 10:
            a = tower_sim_time(t) - 0.02 * (i % 4)
            c0 = TOWER_HIT_POS + v3(rng_p.normal(0, 1.5), -1.5, rng_p.uniform(0, 3.0))
            vel = v3(rng_p.normal(0, 7.5), -6.5 - rng_p.uniform(2, 6), rng_p.uniform(6, 13))
        else:
            a = quake_sim_time(t) - 0.02 * (i % 5)
            c0 = v3(*SKILL_CENTER, SKILL_Z + 0.4) + v3(rng_p.normal(0, 2.5), rng_p.normal(0, 2.5), 0.2)
            vel = v3(rng_p.normal(0, 7.0), -5.0 - rng_p.uniform(2, 7), rng_p.uniform(7, 15))
        if a <= 0.0 or a > 2.8:
            o.hide_render = True
            continue
        o.hide_render = False
        p = c0 + vel * a - v3(0, 0, 4.9 * a * a)
        p[2] = max(p[2], gz(p[:2]) + 0.15)
        o.location = p
        o.rotation_euler = (a * (5.0 + i * 0.7), a * (-4.2 - i * 0.5), a * (3.5 + i * 0.4))


# ============================================================================
# 6. Siege Wreckage, Catapults, Camp & Real 3D Grass
# ============================================================================
YAN = [((-28, 32), 2.4), ((32, 46), 2.8), ((-46, 68), 3.1), ((12, 86), 2.6), ((50, 24), 2.2), ((-56, 10), 2.3), ((24, -4), 1.9), ((-18, -14), 1.7)]
YANP = [(v3(x, y, gz((x, y))), s) for (x, y), s in YAN]


def enkaz_mesh():
    g = S.Y.G(901)
    r = g.r
    for _ in range(16):
        a, z = r.uniform(0, TAU), r.uniform(0.2, 1.6)
        d = np.array((math.cos(a), math.sin(a)))
        g.beam((*(d * r.uniform(0.2, 0.9)), z * 0.2), (*(d * r.uniform(1.2, 2.4)), z + r.uniform(-0.2, 1.2)), r.uniform(0.12, 0.26), 'timber')
    for _ in range(7):
        g.box((r.uniform(-1.4, 1.4), r.uniform(-1.4, 1.4), 0.3), (r.uniform(0.3, 0.8), 0.08, 0.3), 'plank', R=S.Y.rz(r.uniform(0, 3)))
    return g.done()


_enkaz = ML.build_mesh('enkaz', enkaz_mesh(), S.M_YP)
for i, (p, s) in enumerate(YANP):
    obj(_enkaz, 'yapi', p, i * 1.1, s * 0.55, KC[1])

for x, y, a in ((-34, 92, 3.0), (6, 94, 3.15), (38, 94, 3.3), (-58, 78, 2.8)):
    S.yap('manci', S.Y.kusatma_mancinigi(), x, y, a, 1)
for i in range(18):
    x, y = -68 + i * 8.0 + HR(i) * 3.0, 114 + HR(i, 3) * 20.0
    S.yap('cadir', S.Y.cadir(1.2, i % 4 == 1), x, y, HR(i, 5) * 6.0, 1)

# 3D Translucent Grass
MC = S.mat_cim()
rg = np.random.default_rng(31)
KARO = []
for i in range(6):
    _a = rg.uniform(0, TAU, 2100)
    _r = np.abs(rg.normal(0, 1.35, 2100))
    q = np.stack([_r * np.cos(_a), _r * np.sin(_a)], -1) * 1.25 + rg.normal(0, 0.55, (2100, 2))
    k = S.cim_koku(rg, np.c_[q, np.zeros(len(q))])
    KARO.append(ML.to_mesh(f'cimkaro{i}', S.cim_v(k).reshape(-1, 3), S.cim_f(len(q)), np.zeros(len(q) * S.NS), [MC], None, S.cim_uv(k), sharp=0))

KOBJ, KPOS = [], []
for x in np.arange(-74, 74, 4.0):
    for y in np.arange(-56, 94, 4.0):
        px, py = x + rg.uniform(-1.6, 1.6), y + rg.uniform(-1.6, 1.6)
        if S.dirt(px, py) > 0.44 or math.hypot(px - TOWER_XY[0], py - TOWER_XY[1]) < 4.5:
            continue
        e_ = 0.8
        n_ = np.array((-(H(px + e_, py) - H(px - e_, py)) / (2 * e_), -(H(px, py + e_) - H(px, py - e_)) / (2 * e_), 1.0))
        q_rot = Vector(n_).to_track_quat('Z', 'Y') @ Quaternion((0, 0, 1), rg.uniform(0, TAU))
        o = obj(KARO[rg.integers(6)], 'cimen', (px, py, gz((px, py))), 0.0, (1.0, 1.0, rg.uniform(0.78, 1.16)))
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = q_rot
        KOBJ.append(o)
        KPOS.append((px, py))
KPOS = np.array(KPOS)

r_dyn = np.random.default_rng(77)
_da = r_dyn.uniform(0, TAU, 8000)
_dr = 10.5 * np.sqrt(r_dyn.random(8000))
_dp = np.stack([1.0 + _dr * np.cos(_da), 3.0 + _dr * np.sin(_da)], -1)
_dp = _dp[S.dirt(_dp[:, 0], _dp[:, 1]) < r_dyn.uniform(0.24, 0.62, len(_dp))]
DYN_K = S.cim_koku(r_dyn, np.c_[_dp, H(_dp[:, 0], _dp[:, 1])])
DYN_ME = ML.to_mesh('cim_canli', S.cim_v(DYN_K).reshape(-1, 3), S.cim_f(len(DYN_K['p'])), np.zeros(len(DYN_K['p']) * S.NS), [MC], None, S.cim_uv(DYN_K), sharp=0)
DYN_OB = obj(DYN_ME, 'cimen')
for o, p_xy in zip(KOBJ, KPOS):
    if math.hypot(p_xy[0] - 1.0, p_xy[1] - 3.0) < 9.5:
        o.hide_render = True

# ============================================================================
# 7. Castle Flaming Arrow Volleys
# ============================================================================
def okmesh():
    m = A.Mesh()
    w = A.W1('root')
    m.tube((0, -0.78, 0), (0, 0, 0), 0.005, 0.005, 'wood', w, seg=6, n=2)
    t = np.array([0.0, 0.10, 0.35, 1.0])
    o = np.zeros(4)
    hw = np.array([0.007, 0.006, 0.009, 0.0005])
    m.loft(np.stack([o, -0.005 + 0.105 * t, o], -1), np.stack([hw, o, o], -1), np.stack([o, o, hw], -1), 'steel', w, seg=4, power=2.0)
    for i in range(3):
        a = TAU * i / 3 + 0.5
        c_, s_ = math.cos(a), math.sin(a)
        P = np.array([[(c_ * 0.004, -0.77, s_ * 0.004), (c_ * 0.022, -0.765, s_ * 0.022)], [(c_ * 0.004, -0.64, s_ * 0.004), (c_ * 0.006, -0.64, s_ * 0.006)]])
        m.sheet(P, 'cloth', w)
    b = m.done()
    return ML.to_mesh('ok_v4', np.nan_to_num(b['V']), b['F'], b['M'], m_as, b['V'], b['UV'])


OK0 = okmesh()
NOK = 160
OKP = [obj(OK0, 'ok', (0, 0, -60)) for _ in range(NOK)]
for o in OKP:
    o.rotation_mode = 'QUATERNION'

r_v = np.random.default_rng(21)
SRC = np.array([p + v3(0, 0.5, 1.6) for p, a, k in S.POSTS if p[1] > -76])
VOL = []
for tv in np.arange(-0.6, 12.6, 0.65):
    n = 40
    i = r_v.integers(0, len(SRC), n)
    tg = np.stack([SRC[i, 0] * 0.78 + r_v.normal(0, 12.0, n), 6.0 + 42.0 * r_v.random(n) ** 1.15], -1)
    T = r_v.uniform(1.45, 2.05, n)
    VOL.append((tv + r_v.normal(0, 0.06, n), SRC[i], np.c_[tg, H(tg[:, 0], tg[:, 1])], T, r_v.random(n) < 0.92))
VT0, VA, VB, VT, VFI = (np.concatenate(q) for q in zip(*VOL))


def oklar_at(t):
    s = t - VT0
    m = (s > 0.0) & (s < VT)
    i = np.flatnonzero(m)[:NOK]
    s, T, a, b = s[i], VT[i], VA[i], VB[i]
    v = (b - a) / T[:, None]
    v[:, 2] += 4.9 * T
    p = a + v * s[:, None]
    p[:, 2] -= 4.9 * s * s
    v = v - np.stack([0 * s, 0 * s, 9.8 * s], -1)
    return i, p, v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9), VFI[i]


# ============================================================================
# 8. MASSIVE WALL-TO-WALL ARMIES (1,100+ Infantry + 48 Cavalry + 90 Torchbearers!)
# ============================================================================
def savrul(p, ang, t0, v, up, t, seed):
    s = np.maximum(t - t0, 0.0)
    T = up / 4.9
    a = np.minimum(s, T)
    e = np.clip((s - T) / 0.5, 0.0, 1.0)
    r = v * a + v * 0.22 * (1.0 - (1.0 - e) ** 2)
    q = p + np.stack([np.cos(ang), np.sin(ang)], -1) * r[:, None]
    z = np.maximum(up * a - 4.9 * a * a, 0.0)
    tum = np.minimum(s / np.maximum(T, 0.01), 1.0) * TAU * np.round(0.7 + hr(seed, 9) * 1.4)
    return q, z, tum, s > T


def build_armies():
    r = np.random.default_rng(42)
    P, side, kind, rank, march_flag = [], [], [], [], []

    # 1. DENSE ROYAL BLUE LEGIONS (6 deep across x = -54..+54 -> ~320 frontline & flank warriors!)
    for rk in range(6):
        step_x = 1.45 if rk < 3 else 2.2
        for x in np.arange(-54, 55, step_x):
            if abs(x - 0.5) < 2.0 and rk < 2:
                continue  # Narrow charge lane for Hero Commander
            px = x + r.normal(0, 0.26)
            py = -1.8 - 1.75 * rk + r.normal(0, 0.28)
            if math.hypot(px - TOWER_XY[0], py - TOWER_XY[1]) < 4.4:
                continue
            P.append((px, py))
            side.append(0)
            rank.append(rk)
            march_flag.append(0)
            if rk < 2:
                kind.append(int(r.choice([0, 1, 2, 5], p=[0.40, 0.24, 0.28, 0.08])))
            elif rk < 4:
                k_pick = int(r.choice([0, 1, 2, 4, 5], p=[0.30, 0.24, 0.26, 0.09, 0.11]))
                if k_pick == 4 and abs(px) < 3.2:
                    k_pick = 0  # Keep FPS charge lane clear of close flag poles!
                kind.append(k_pick)
            else:
                k_pick = int(r.choice([3, 4, 5], p=[0.74, 0.10, 0.16]))
                if k_pick == 4 and abs(px) < 3.2:
                    k_pick = 3
                kind.append(k_pick)

    # 2. ROYAL REINFORCEMENT COLUMNS STREAMING OUT OF CASTLE GATE (y = -62..-15) — ZERO EMPTY COURTYARD!
    for row in range(18):
        for col in range(-5, 6):
            if abs(col) < 1 and row > 8:
                continue
            px = col * 2.2 + r.normal(0, 0.45) + (18.0 if row % 3 == 0 and col > 2 else 0.0)
            py = -16.0 - row * 2.55 + r.normal(0, 0.4)
            if math.hypot(px - TOWER_XY[0], py - TOWER_XY[1]) < 4.6:
                continue
            P.append((px, py))
            side.append(0)
            rank.append(2)
            march_flag.append(1)
            k_pick = int(r.choice([0, 1, 2, 4, 5], p=[0.32, 0.26, 0.26, 0.07, 0.09]))
            if k_pick == 4 and abs(px) < 3.4:
                k_pick = 1
            kind.append(k_pick)

    # 3. MASSIVE CRIMSON FRONTLINE + DEEP RESERVE SIEGE TIDE (x = -64..+64, y = 0.8..92 -> ~900 invaders!)
    for rk in range(12):
        step_x = 1.90 + 0.10 * rk
        for x in np.arange(-62, 63, step_x):
            px = x + r.normal(0, 0.48)
            py = 0.8 + 2.35 * rk + r.normal(0, 0.52)
            P.append((px, py))
            side.append(1)
            rank.append(rk)
            march_flag.append(0)
            kind.append(int(r.choice([0, 1, 2, 4, 5], p=[0.18, 0.34, 0.28, 0.08, 0.12])))

    # 4. CRIMSON 2ND-WAVE RESERVE BATTALIONS FILLING ENTIRE REAR MEADOW UP TO CATAPULTS & TENTS (y = 30..92!)
    for rk in range(12):
        step_x = 3.2 + 0.12 * rk
        for x in np.arange(-64, 65, step_x):
            if len(P) >= 1400:
                break
            px = x + r.normal(0, 0.85)
            py = 30.5 + 5.2 * rk + r.normal(0, 1.1)
            P.append((px, py))
            side.append(1)
            rank.append(12 + rk)
            march_flag.append(2)  # Continuous reserve advance wave
            kind.append(int(r.choice([0, 1, 2, 4, 5], p=[0.14, 0.34, 0.30, 0.11, 0.11])))

    P = np.array(P, dtype=float)
    side = np.array(side, dtype=int)
    kind = np.array(kind, dtype=int)
    rank = np.array(rank, dtype=int)
    march_flag = np.array(march_flag, dtype=int)
    N = len(P)
    sd = np.arange(N, dtype=float) * 1.37 + 0.21
    V = 2.8 * r.uniform(0.92, 1.08, N)

    rel = P - SKILL_CENTER
    R_sk = np.hypot(rel[:, 0], rel[:, 1])
    ang_sk = np.arctan2(rel[:, 1], rel[:, 0])
    hit_q = (side == 1) & (R_sk < 18.0)
    t0_q = T_QUAKE + np.maximum(R_sk - 2.0, 0.0) / 34.0 + 0.02 * hr(sd, 1)
    v_q = (16.5 - 0.48 * R_sk) * (0.75 + 0.55 * hr(sd, 2))
    up_q = (10.0 - 0.28 * R_sk) * (0.68 + 0.56 * hr(sd, 3))

    def state(t, cp_xy=None):
        al = side == 0
        # Continuous unwrapped simulation (NO snap at t=12.0!) so overlap frames 288..299 dissolve invisibly into 0..11!
        advance = np.where(al, 0.0, np.minimum(t * V, 3.6))
        y_m = np.where(march_flag == 1, P[:, 1] + np.mod(t * 3.0 + hr(sd, 2) * 8.0, 10.0) - 5.0, P[:, 1])
        y_res = P[:, 1] - np.mod(t * 2.6 + hr(sd, 3) * 9.0, 10.0) + 5.0
        y = np.where(al, y_m, np.where(march_flag == 2, y_res, P[:, 1] + 3.6 - advance))
        run = ((~al) & ((advance < 3.3) | (march_flag == 2))) | (march_flag == 1)
        x = P[:, 0] + np.where(run, 0.22 * np.sin(y * 0.35 + sd * 4.0), 0.06 * np.sin(t * 2.0 + sd))
        c = np.where(run, CI['run'], CI['idle'])

        c = np.where(al & (march_flag == 0) & (rank <= 1), np.where(hr(sd, np.floor(t / 1.0)) < 0.62, CI['attack'], CI['block']), c)
        c = np.where(al & (march_flag == 0) & (rank >= 2) & (rank <= 3), np.where(hr(sd, 2) < 0.52, CI['slash'], CI['block']), c)
        c = np.where(al & (march_flag == 0) & (rank >= 4), CI['shoot'], c)
        c = np.where((~al) & (~run) & (rank <= 3), np.where(hr(sd, 3) < 0.58, CI['attack'], CI['slash']), c)
        c = np.where((~al) & (~run) & (rank > 3), np.where(hr(sd, 4) < 0.50, CI['cheer'], CI['run']), c)

        if 9.8 <= t:
            c = np.where(al & (hr(sd, 17) < 0.85), CI['cheer'], c)

        ph = np.mod(t / CYCA[c] + hr(sd, 5), 1.0)
        ph = np.where(c == CI['block'], 0.32 + 0.10 * np.sin(t * 3.0 + sd), ph)
        yaw = np.where(al, 0.0, math.pi) + 0.18 * np.sin(sd * 3.0)

        q = np.stack([x, y], -1)
        z = np.zeros(N, dtype=float)
        tum = np.zeros(N, dtype=float)
        vis = np.ones(N, dtype=bool)

        t_eff = T_QUAKE + quake_sim_time(t) if (T_QUAKE < t) else t
        fl = hit_q & (t_eff > t0_q)
        if np.any(fl):
            qq, zz, tt, down = savrul(q, ang_sk, t0_q, v_q, up_q, t_eff, sd)
            q = np.where(fl[:, None], qq, q)
            z = np.where(fl, zz, z)
            tum = np.where(fl, tt, tum)
            c = np.where(fl, CI['death'], c)
            ph = np.where(fl, np.where(down, 0.985, np.clip((t_eff - t0_q) * 1.5, 0.12, 0.85)), ph)
            yaw = np.where(fl, ang_sk + math.pi * 0.5 + sd, yaw)
            run = run & ~fl

        if 4.30 <= t < 6.10:
            hy = -22.0 + 11.2 * (t - 4.35)
            vis &= np.hypot(q[:, 0] - 0.3, q[:, 1] - hy) > 2.25
        if 6.00 <= t < 9.95:
            vis &= np.hypot(q[:, 0] - 0.5, q[:, 1] - 1.5) > 2.2
            if cp_xy is not None:
                # Keep immediate lens cone clear so no blurred helmet clips the camera edge!
                vis &= np.hypot(q[:, 0] - cp_xy[0], q[:, 1] - cp_xy[1]) > 2.85
        return dict(p=q, z=z, yaw=yaw, tum=tum, c=c, ph=ph, vis=vis, run=run, side=side, kind=kind, n=N)

    P_bur = np.array([p for p, a, k in S.POSTS])
    yw_bur = np.array([a for p, a, k in S.POSTS])
    N_bur = len(P_bur)
    sd_bur = np.arange(N_bur, dtype=float) * 2.13 + 0.5

    def state_bur(t):
        shooting = P_bur[:, 1] > -75
        c = np.where(shooting, CI['shoot'], CI['idle'])
        ph = np.mod((t - 0.3) / CYC['shoot'] + 0.14 * hr(sd_bur, 2), 1.0)
        return dict(p=P_bur[:, :2], zabs=P_bur[:, 2], z=np.zeros(N_bur), yaw=yw_bur, tum=np.zeros(N_bur), c=c, ph=ph, vis=np.ones(N_bur, bool), run=np.zeros(N_bur, bool), side=np.zeros(N_bur, int), kind=np.full(N_bur, 3, int), n=N_bur)

    # 48 Mounted Cavalry Warhorses across both flanks & center!
    cav_list = []
    for i in range(24):
        sx = (-1 if i % 2 == 0 else 1) * (3.6 + (i // 2) * 3.8 + r.normal(0, 0.7))
        sy = -44.0 + (i % 4) * 9.5 + r.normal(0, 1.5)
        cav_list.append((sx, sy, 0, 'knight' if i % 3 != 0 else 'spear', r.uniform(0, 1), r.uniform(6.5, 9.0)))
    for i in range(24):
        sx = (-1 if i % 2 == 0 else 1) * (4.5 + (i // 2) * 4.2 + r.normal(0, 0.9))
        sy = 14.0 + (i % 5) * 11.0 + r.normal(0, 1.8)
        cav_list.append((sx, sy, 1, 'knight' if i % 2 == 0 else 'spear', r.uniform(0, 1), r.uniform(6.0, 8.2)))

    return state, state_bur, cav_list


ARMY_ST, BUR_ST, CAV_LIST = build_armies()


# ============================================================================
# 9. Blockbuster VFX: Pyrotechnic Fireballs + Snowfall + Torches + Lightning
# ============================================================================
def mat_emissive(name, col, strength):
    n = ML.N(name)
    em = n.n('ShaderNodeEmission')
    em.inputs[0].default_value = (*col, 1.0)
    em.inputs[1].default_value = strength
    o = n.n('ShaderNodeOutputMaterial')
    n.t.links.new(em.outputs[0], o.inputs[0])
    return n.m


def mat_pyro_blast():
    def b(n, s, q, k):
        r = n.vm('LENGTH', n.comb(s[0], s[1], 0.0), out=1)
        p = n.comb(s[0], s[1], n.math('MULTIPLY_ADD', s[2], 41.0, n.math('MULTIPLY', k[2], 0.65)))
        nz1 = n.noise(p, 1.65, 6, 0.66, 0.55)
        nz2 = n.noise(p, 4.2, 5, 0.65, 0.3)
        turb = n.math('ADD', n.math('MULTIPLY', nz1, 0.72), n.math('MULTIPLY', nz2, 0.28))
        d = n.math('SUBTRACT', n.math('MULTIPLY_ADD', turb, 1.05, 0.26), r)
        al = n.math('MULTIPLY', n.rng(d, -0.04, 0.36), k[0], clamp=True)
        soot_c = n.mix(n.rng(turb, 0.28, 0.72), (0.016, 0.014, 0.014), (0.072, 0.062, 0.056))
        df = n.n('ShaderNodeBsdfDiffuse')
        n.set(df.inputs[0], soot_c)
        tl = n.n('ShaderNodeBsdfTranslucent')
        n.set(tl.inputs[0], (0.14, 0.09, 0.05))
        mx_s = n.n('ShaderNodeMixShader')
        mx_s.inputs[0].default_value = 0.22
        n.t.links.new(df.outputs[0], mx_s.inputs[1])
        n.t.links.new(tl.outputs[0], mx_s.inputs[2])
        core_mask = n.math('MULTIPLY', n.rng(r, 0.88, 0.08), n.rng(turb, 0.32, 0.76))
        temp = n.math('MULTIPLY', k[1], core_mask)
        f_col = n.mix(n.rng(temp, 0.08, 0.55), (0.85, 0.08, 0.006), (1.0, 0.32, 0.025))
        f_col = n.mix(n.rng(temp, 0.55, 1.25), f_col, (1.0, 0.84, 0.38))
        em = n.n('ShaderNodeEmission')
        n.set(em.inputs[0], f_col)
        n.set(em.inputs[1], n.math('MULTIPLY', n.rng(temp, 0.05, 1.35, 0.0, 26.0), 1.0))
        ad = n.n('ShaderNodeAddShader')
        n.t.links.new(mx_s.outputs[0], ad.inputs[0])
        n.t.links.new(em.outputs[0], ad.inputs[1])
        return al, ad.outputs[0]
    return DG._alpha_mat('p_pyro', b)


def mat_cyan_spark():
    def b(n, s, q, k):
        em = n.n('ShaderNodeEmission')
        n.set(em.inputs[0], n.mix(k[1], (0.08, 0.56, 1.0), (0.72, 0.96, 1.0)))
        n.set(em.inputs[1], n.math('MULTIPLY', k[0], 26.0))
        return n.rng(n.math('ABSOLUTE', s[0]), 1.0, 0.25), em.outputs[0]
    return DG._alpha_mat('p_cyan', b)


M_BOLT_CORE = mat_emissive('sk_bolt_core', (0.76, 0.95, 1.0), 38.0)
M_BOLT_ARC = mat_emissive('sk_bolt_arc', (0.10, 0.54, 1.0), 18.0)


def build_lightning_bolts():
    rng = np.random.default_rng(108)
    core_ob = bpy.data.objects.new('sk_lightning_core', bpy.data.meshes.new('sk_lc'))
    arc_ob = bpy.data.objects.new('sk_lightning_arcs', bpy.data.meshes.new('sk_la'))
    coll('efekt').objects.link(core_ob)
    coll('efekt').objects.link(arc_ob)
    core_ob.visible_shadow = False
    arc_ob.visible_shadow = False

    def make_branch_mesh(name, segs, mat):
        V, F = [], []
        idx = 0
        for p0, p1, r0, r1 in segs:
            d = p1 - p0
            L = np.linalg.norm(d)
            if L < 1e-4:
                continue
            d /= L
            ref = np.array([1.0, 0.0, 0.0]) if abs(d[0]) < 0.85 else np.array([0.0, 1.0, 0.0])
            u = np.cross(d, ref)
            u /= np.linalg.norm(u)
            v = np.cross(d, u)
            k = 6
            ang = np.arange(k) / k * TAU
            ca, sa = np.cos(ang)[:, None], np.sin(ang)[:, None]
            V.append(p0 + (u * ca + v * sa) * r0)
            V.append(p1 + (u * ca + v * sa) * r1)
            for j in range(k):
                jn = (j + 1) % k
                F.append((idx + j, idx + jn, idx + k + jn, idx + k + j))
            idx += 2 * k
        return ML.to_mesh(name, np.concatenate(V), np.array(F, int), np.zeros(len(F)), [mat], smooth=True, sharp=0)

    variants = []
    for var in range(6):
        c_segs, a_segs = [], []
        pts = [v3(SKILL_CENTER[0] + rng.normal(0, 4.2), SKILL_CENTER[1] + rng.normal(0, 4.2), SKILL_Z + 44.0)]
        N_STEP = 40
        for s in range(1, N_STEP + 1):
            frac = s / N_STEP
            jitter = 0.85 * (1.0 - frac * 0.72)
            pts.append(v3(
                SKILL_CENTER[0] + (1.0 - frac) * (pts[0][0] - SKILL_CENTER[0]) + rng.normal(0, jitter),
                SKILL_CENTER[1] + (1.0 - frac) * (pts[0][1] - SKILL_CENTER[1]) + rng.normal(0, jitter),
                SKILL_Z + 44.0 * (1.0 - frac),
            ))
        for i in range(len(pts) - 1):
            frac = i / len(pts)
            r0 = 0.082 * (1.15 - 0.30 * frac)
            r1 = 0.082 * (1.15 - 0.30 * (frac + 1.0 / len(pts)))
            c_segs.append((pts[i], pts[i + 1], r0, r1))
            a_segs.append((pts[i], pts[i + 1], r0 * 1.65, r1 * 1.65))
            if 4 <= i <= 34 and rng.random() < 0.42:
                bp = pts[i].copy()
                bdir = v3(rng.normal(0, 1.3), rng.normal(0, 1.3), -rng.uniform(0.7, 1.6))
                bdir /= np.linalg.norm(bdir)
                for j in range(9):
                    bn = bp + bdir * rng.uniform(0.65, 1.35) + v3(rng.normal(0, 0.38), rng.normal(0, 0.38), -0.18)
                    br = max(0.012, 0.048 * (1.0 - j / 9.0))
                    a_segs.append((bp, bn, br, br * 0.68))
                    bp = bn
        for g_i in range(8):
            ang = g_i * TAU / 8.0 + rng.uniform(-0.3, 0.3)
            gp = v3(SKILL_CENTER[0], SKILL_CENTER[1], SKILL_Z + 0.22)
            for step in range(9):
                ang += rng.normal(0, 0.42)
                step_l = rng.uniform(0.45, 0.85)
                gn = v3(gp[0] + math.cos(ang) * step_l, gp[1] + math.sin(ang) * step_l, 0.0)
                gn[2] = gz(gn[:2]) + 0.12 + rng.uniform(0.0, 0.32)
                r_g = max(0.012, 0.044 * (1.0 - step / 9.2))
                a_segs.append((gp, gn, r_g, r_g * 0.72))
                gp = gn
        variants.append((make_branch_mesh(f'lc_{var}', c_segs, M_BOLT_CORE), make_branch_mesh(f'la_{var}', a_segs, M_BOLT_ARC)))
    return core_ob, arc_ob, variants


BOLT_CORE_OB, BOLT_ARC_OB, BOLT_VARS = build_lightning_bolts()

mcam = ML.N('d_camur')
_mp = mcam.pos()
mcam.surf(mcam.mix(mcam.noise(_mp, 9, 6, 0.7), (0.045, 0.032, 0.022), (0.145, 0.100, 0.064)), 0.88, 0.0, mcam.bump(mcam.noise(_mp, 22, 5, 0.7), 0.9, 0.03), snow=0.0)
KES = [DG.rockmesh(100 + i, mcam.m) for i in range(5)]
rt = np.random.default_rng(51)
TAS = []
for i in range(210):
    s = 0.05 + 0.28 * (rt.random() ** 2.6)
    o = obj(S.RKS[i % 9] if i % 3 == 0 else KES[i % 5], 'tas', (0, 0, -40), 0.0, (s * rt.uniform(0.7, 1.3), s * rt.uniform(0.7, 1.3), s * rt.uniform(0.6, 1.1)))
    if i < 45:
        th, rr = rt.uniform(0, TAU), rt.uniform(0.4, 2.8)
        c0 = v3(FPS_BLAST_POS[0] + math.cos(th) * rr, FPS_BLAST_POS[1] + math.sin(th) * rr, FPS_BLAST_Z)
        vel = v3(math.cos(th) * rt.uniform(4, 11) + 3.5, math.sin(th) * rt.uniform(4, 11), rt.uniform(5, 13))
        TAS.append((o, c0, vel, rt.normal(0, 7.5, 3), T_FPS_BLAST + rt.uniform(0, 0.05), s, 'fps'))
    else:
        th, rr = rt.uniform(0, TAU), rt.uniform(0.6, 4.8)
        vel_mag = rt.uniform(6.0, 18.0) * (1.15 - s)
        el = rt.uniform(0.38, 1.28)
        c0 = v3(SKILL_CENTER[0] + math.cos(th) * rr, SKILL_CENTER[1] + math.sin(th) * rr, SKILL_Z)
        vel = v3(math.cos(th) * math.cos(el), math.sin(th) * math.cos(el), math.sin(el)) * vel_mag
        TAS.append((o, c0, vel, rt.normal(0, 7.5, 3), T_QUAKE + rt.uniform(0, 0.06), s, 'quake'))


def update_debris(t):
    for o, c, v, w, t0, s, mode in TAS:
        if t < t0 or (mode == 'quake' and t >= 11.4):
            o.hide_render = True
            continue
        a = quake_sim_time(t) - (t0 - T_QUAKE) if mode == 'quake' else (t - t0)
        if a < 0.0 or a > 2.6:
            o.hide_render = True
            continue
        o.hide_render = False
        T = max(2.0 * v[2] / 9.8, 0.05)
        b = min(a, T)
        p = c + v * b - v3(0, 0, 4.9 * b * b)
        p[2] = max(p[2], gz(p[:2]) + s * 0.25)
        o.location = p
        o.rotation_euler = w * b


co_fx = coll('efekt')
Q_toz = DG.Quads('q_toz', DG.mat_puff('p_toz', (0.20, 0.14, 0.09), (0.40, 0.28, 0.18)), co_fx, True)
Q_dum = DG.Quads('q_duman', DG.mat_puff('p_duman', (0.022, 0.020, 0.020), (0.095, 0.088, 0.085), 1.0), co_fx, True)
Q_pyro = DG.Quads('q_pyro', mat_pyro_blast(), co_fx, True)
Q_alev = DG.Quads('q_alev', DG.mat_flame(), co_fx)
Q_kor = DG.Quads('q_kor', DG.mat_spark(), co_fx)
Q_cyan = DG.Quads('q_cyan', mat_cyan_spark(), co_fx)
Q_kar = DG.Quads('q_kar', DG.mat_flake(), co_fx)  # Real falling winter blizzard snowflakes!

PAT = [(0.85, (-12.0, 14.0)), (1.70, (16.5, 22.0)), (6.45, (14.0, 18.0)), (10.9, (-14.0, 20.0))]
PATP = [(tp, v3(x, y, gz((x, y)))) for tp, (x, y) in PAT]


def bb(P, X, U, sx, sy=None, rot=None):
    sx = np.asarray(sx, float)
    sy = sx if sy is None else np.asarray(sy, float)
    c, s = (np.cos(rot), np.sin(rot)) if rot is not None else (np.ones(len(P)), np.zeros(len(P)))
    return (X * c[:, None] + U * s[:, None]) * sx[:, None], (U * c[:, None] - X * s[:, None]) * sy[:, None]


def periyodik(E_, t, per, life, seed):
    n = len(E_)
    k = int(math.ceil(life / per))
    ii = np.repeat(np.arange(n), k)
    off = hr(np.arange(n) * 3.3 + seed)[ii] * per
    bb_ = np.tile(np.floor(t / per) - np.arange(k), n)
    age = t - (bb_ * per + off)
    idn = bb_ * 7.13 + ii * 31.7 + seed
    m = (age > 0.0) & (age < life)
    return ii[m], age[m], idn[m]


def spawn_pyro_explosion(pyro, alv, kor, toz, c_pos, age, scale, cp, X, seed_base, life=2.2):
    if age <= 0.0 or age > life:
        return
    n_p = 40
    kp = np.arange(n_p, dtype=float) * 3.9 + seed_base
    th = hr(kp) * TAU
    el = -0.08 + 1.44 * hr(kp, 1)
    exp_r = scale * (0.85 + 3.4 * (1.0 - math.exp(-age * 2.8))) * (0.45 + 0.72 * hr(kp, 2))
    rise = scale * (2.3 * age + 1.8 * (1.0 - math.exp(-age * 2.0))) * (0.65 + 0.60 * hr(kp, 3))
    pp = c_pos + np.stack([np.cos(th) * np.cos(el) * exp_r, np.sin(th) * np.cos(el) * exp_r, np.sin(el) * exp_r * 0.68 + rise], -1)
    pp[:, 2] = np.maximum(pp[:, 2], H(pp[:, 0], pp[:, 1]) + 0.45)
    sp = scale * (0.78 + 1.05 * hr(kp, 4)) * (0.55 + 1.25 * (1.0 - math.exp(-age * 2.4)))
    heat = np.clip((2.15 - age * 1.50) * (0.55 + 0.85 * hr(kp, 5)), 0.0, 2.2)
    alpha = 0.88 * np.clip(age / 0.06, 0.2, 1.0) * (max(0.0, 1.0 - age / life) ** 1.45)
    dc = np.linalg.norm(pp - cp, axis=1)
    alpha = alpha * np.clip((dc - 2.2) / 2.4, 0.0, 1.0)
    pyro.append((pp, sp, alpha, kp, age + 0.0 * kp, heat))

    if age < 1.15:
        nf = 12
        kf = np.arange(nf, dtype=float) * 4.3 + seed_base + 50
        thf = hr(kf) * TAU
        rf = scale * (0.35 + 2.1 * hr(kf, 1) * min(1.0, age * 2.8))
        pf = c_pos + np.stack([np.cos(thf) * rf, np.sin(thf) * rf, scale * (0.95 + 1.85 * hr(kf, 2)) * min(1.0, age * 2.2)], -1)
        sf = scale * (0.62 + 0.72 * hr(kf, 3)) * math.sin(min(1.0, age / 1.15) * math.pi)
        xf, yf = bb(pf, np.broadcast_to(X, pf.shape), np.broadcast_to(v3(0, 0, 1), pf.shape), sf * 0.68, sf * 1.05)
        alv.append((pf, xf, yf, hr(kf, 4), np.stack([np.full(nf, 0.84), np.full(nf, 1.08), age * 3.0 + hr(kf, 5) * 6.0], -1)))

    if age < 2.0:
        nd = 32
        kd = np.arange(nd, dtype=float) * 5.7 + seed_base + 120
        thd = hr(kd) * TAU
        rrd = scale * (1.2 + (5.2 + 3.2 * hr(kd, 1)) * (1.0 - math.exp(-age * 2.4)))
        pd = np.stack([c_pos[0] + np.cos(thd) * rrd, c_pos[1] + np.sin(thd) * rrd, 0.0 * kd], -1)
        sd = scale * (0.45 + 0.55 * hr(kd, 2)) * (0.7 + 1.3 * (1.0 - math.exp(-age * 1.8)))
        pd[:, 2] = H(pd[:, 0], pd[:, 1]) + sd * 0.45
        dc_d = np.linalg.norm(pd - cp, axis=1)
        toz.append((pd, sd, 0.55 * (max(0.0, 1.0 - age / 2.0) ** 1.3) * np.clip((dc_d - 1.8) / 2.5, 0, 1), kd, age + 0.0 * kd))

        ne = 150
        ke = np.arange(ne, dtype=float) * 2.1 + seed_base + 200
        the, ele = hr(ke) * TAU, 0.15 + 1.32 * hr(ke, 1)
        ve = scale * (4.2 + 11.0 * hr(ke, 2))
        vel = np.stack([np.cos(the) * np.cos(ele), np.sin(the) * np.cos(ele), np.sin(ele)], -1) * ve[:, None]
        pe = c_pos + vel * age + v3(0, 0, -4.6 * age * age)
        vn = vel + v3(0, 0, -9.2 * age)
        kor.append((pe, vn * 0.010, 0.008 + 0.008 * hr(ke, 3), np.clip(1.4 - age * (0.85 + hr(ke, 4)), 0.0, 1.0), ke))


def season_weights(t):
    """Returns (night_w, snow_w, blizzard_w):
      Shots 1–4 (0.00–6.05s): Golden-Hour Sunset (night=0, snow=0)
      Shots 5–7 (6.05–9.85s): Moonlit Winter Night Blizzard! (night=1.0, snow=0.92, blizzard=1.0)
      Shot 8 (9.85–11.75s):   Smooth dramatic Night Blizzard -> Golden Dawn transition back to 0.0 before frame 288!
    """
    if t < 6.04:
        return 0.0, 0.0, 0.0
    if t < 9.95:
        return 1.0, 0.92, 1.0
    if t < 11.65:
        u = float(ss(9.95, 11.65, t))
        return 1.0 - u, 0.92 * (1.0 - u), max(0.0, 1.0 - u * 1.45)
    return 0.0, 0.0, 0.0


def update_particles(t, cp, cq, st, arr_idx, boulder_state, night_w, blizzard_w):
    R_ = np.array(cq.to_matrix())
    X, U, F_ = R_[:, 0], R_[:, 1], -R_[:, 2]
    toz, dum, pyro, alv, kor, cyn = [], [], [], [], [], []

    # 1. Footstep dust
    r_ = np.flatnonzero(st['run'] & st['vis'])
    if len(r_):
        d = np.hypot(*(st['p'][r_] - cp[:2]).T)
        r_ = r_[np.argsort(d)[:120]]
        P = np.c_[st['p'][r_], H(st['p'][r_, 0], st['p'][r_, 1])]
        ii, ag, idn = periyodik(P, t, 0.36, 1.4, 1)
        yw = st['yaw'][r_][ii]
        back = np.stack([np.sin(yw), -np.cos(yw)], -1) * (4.0 * ag)[:, None]
        p = P[ii].copy()
        p[:, :2] += back + (hr(np.stack([idn, idn + 5], -1)) - 0.5) * 0.5
        s = 0.28 + 0.90 * (ag ** 0.7)
        p[:, 2] = H(p[:, 0], p[:, 1]) + 0.14 + 0.36 * ag + s * 0.28
        dc = np.linalg.norm(p - cp, axis=1)
        al = 0.42 * np.clip(ag / 0.14, 0, 1) * ((1.0 - ag / 1.4) ** 1.3) * np.clip((dc - 1.2) / 2.2, 0, 1)
        toz.append((p, s, al, idn, ag))

    # 2. Burning siege debris, castle braziers + realistic crisp hand-held soldier torches!
    yan_all = list(YANP)
    if 3.2 < t < 6.04:
        yan_all.append((v3(*TOWER_XY, TOWER_Z0 + 3.8), 3.4))
    src = [(p + v3(0, 0, 0.5), s) for p, s in yan_all] + [(p, s * 0.65) for p, s in S.FIRES]

    SP = np.array([p for p, _ in src])
    SS = np.array([s for _, s in src])
    dc = np.linalg.norm(SP - cp, axis=1)
    j = np.flatnonzero(((SP - cp) @ F_ > -2.0) & (dc < 230.0))
    for q in range(2):
        k = j * 7.7 + q * 3.1
        s = SS[j] * (0.58 + 0.26 * hr(k)) * (1.0 if q else 1.22)
        p = SP[j] + np.stack([(hr(k, 1) - 0.5) * SS[j] * 0.55, (hr(k, 2) - 0.5) * SS[j] * 0.55, s * 0.78], -1)
        x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(v3(0, 0, 1), p.shape), s * 0.62, s * 1.18)
        alv.append((p, x, y, hr(k, 3), np.stack([np.full(len(j), 0.94), np.full(len(j), 1.12 + 0.28 * night_w), t * 1.35 + hr(k, 4) * 9.0], -1)))

    # Realistic delicate hand-held soldier torch tips (0.14m day / 0.19m night, 1 quad each, faded cleanly within 2.8m of lens!)
    torch_idx = np.flatnonzero((st['kind'] == 5) & st['vis'])
    if len(torch_idx):
        dt_c = np.hypot(*(st['p'][torch_idx] - cp[:2]).T)
        torch_idx = torch_idx[np.argsort(dt_c)[:95]]
        tp = np.c_[st['p'][torch_idx], H(st['p'][torch_idx, 0], st['p'][torch_idx, 1]) + 1.88 + st['z'][torch_idx]]
        dc_t = np.linalg.norm(tp - cp, axis=1)
        m_t = ((tp - cp) @ F_ > 0.5) & (dc_t > 2.8) & (dc_t < 210.0)
        if np.any(m_t):
            tp, dc_t = tp[m_t], dc_t[m_t]
            kt = np.arange(len(tp), dtype=float) * 5.3 + 41.0
            ts = (0.13 + 0.06 * night_w) * (0.82 + 0.36 * hr(kt))
            fade_t = np.clip((dc_t - 2.8) / 2.4, 0.0, 1.0)
            xt, yt = bb(tp, np.broadcast_to(X, tp.shape), np.broadcast_to(v3(0, 0, 1), tp.shape), ts * 0.65, ts * 1.28)
            alv.append((tp + v3(0, 0, 0.14), xt, yt, hr(kt, 2), np.stack([fade_t * 0.92, np.full(len(tp), 1.05 + 0.35 * night_w), t * 2.1 + hr(kt, 3) * 9.0], -1)))

    ii, ag, idn = periyodik(np.array([p for p, _ in yan_all]), t, 0.60, 8.0, 3)
    if len(ii):
        s0 = np.array([s for _, s in yan_all])[ii]
        p = np.array([p for p, _ in yan_all])[ii] + np.stack([1.25 * ag, -0.45 * ag, 1.5 + 2.35 * ag], -1) + (hr(np.stack([idn, idn + 3, idn + 8], -1)) - 0.5) * (0.6 + 0.35 * ag)[:, None]
        dum.append((p, s0 * (0.45 + 0.44 * (ag ** 0.85)), 0.62 * np.clip(ag / 0.5, 0, 1) * ((1.0 - ag / 8.0) ** 1.2), idn, ag, 0.55 * np.exp(-ag * 2.8)))

    # 3. Incoming Hero Flaming Siege Boulder
    if boulder_state is not None:
        bp, bv = boulder_state
        bd = bv / (np.linalg.norm(bv) + 1e-9)
        for q in range(6):
            pp = bp - bd * (q * 0.45) + v3((HR(q, 1) - 0.5) * 0.3, (HR(q, 2) - 0.5) * 0.3, (HR(q, 3) - 0.5) * 0.3)
            sz = 1.45 - 0.14 * q
            xw, yw = bb(pp[None], X[None], U[None], np.array([sz * 0.95]), np.array([sz * 1.25]))
            alv.append((pp[None], xw, yw, np.array([HR(q, 7)]), np.array([(0.95 - 0.12 * q, 1.55, t * 3.0 + q)])))
        for q in range(10):
            ps = bp - bd * (1.2 + q * 1.35) + v3(0, 0, 0.15 * q)
            pyro.append((ps[None], np.array([1.0 + 0.38 * q]), np.array([0.72 - 0.055 * q]), np.array([900.0 + q]), np.array([0.15 * q]), np.array([max(0.0, 1.2 - q * 0.25)])))
        kb = np.arange(36, dtype=float) * 3.1
        sb = (np.arange(36, dtype=float) + hr(kb, np.floor(t * 24))) * 0.032
        pb = bp[None] - bv[None] * (sb * 0.35)[:, None] + (hr(np.stack([kb, kb + 1, kb + 2], -1)) - 0.5) * 1.4
        kor.append((pb, np.broadcast_to(-bd * 0.18, pb.shape), np.full(36, 0.020), np.clip(1.0 - sb * 0.85, 0.1, 1.0), kb))

    # 4. Tower Collapse Pyrotechnics (Shot 3)
    a_tw = tower_sim_time(t)
    if a_tw > 0.0:
        spawn_pyro_explosion(pyro, alv, kor, toz, TOWER_HIT_POS, a_tw, 2.35, cp, X, 1200.0, life=2.4)
        if 0.65 < a_tw < 3.0:
            ag_r = a_tw - 0.65
            nd_r = 26
            kr = np.arange(nd_r, dtype=float) * 4.7 + 1500
            thr = hr(kr) * TAU
            rr_r = 3.0 + (7.5 + 4.0 * hr(kr, 1)) * min(1.0, ag_r * 1.4)
            pr = np.stack([TOWER_XY[0] + np.cos(thr) * rr_r, TOWER_XY[1] - 2.0 + np.sin(thr) * rr_r, 0.0 * kr], -1)
            sr = (1.1 + 1.2 * hr(kr, 2)) * (0.6 + 1.2 * (1.0 - math.exp(-ag_r * 1.6)))
            pr[:, 2] = H(pr[:, 0], pr[:, 1]) + sr * 0.52
            toz.append((pr, sr, 0.60 * max(0.0, 1.0 - ag_r / 2.35) * np.ones(nd_r), kr, ag_r + 0.0 * kr))

    # 5. FPS Flank Detonation (Shot 4)
    a_fps = t - T_FPS_BLAST
    if 0.0 < a_fps < 2.2:
        spawn_pyro_explosion(pyro, alv, kor, toz, v3(*FPS_BLAST_POS, FPS_BLAST_Z + 0.6), a_fps, 1.12, cp, X, 2200.0, life=2.0)

    # 6. Night Blizzard Gök Mızrağı Lightning Sparks (Shot 6)
    a_sk = t - T_LIGHTNING
    if 0.0 <= a_sk < 1.1:
        n_c = 135
        kc = np.arange(n_c, dtype=float) * 2.9 + 501
        th = hr(kc) * TAU
        el = 0.14 + 1.30 * hr(kc, 1)
        vv = 5.5 + 15.0 * hr(kc, 2)
        vel = np.stack([np.cos(th) * np.cos(el), np.sin(th) * np.cos(el), np.sin(el)], -1) * vv[:, None]
        pc = v3(*SKILL_CENTER, SKILL_Z + 0.5) + vel * a_sk + v3(0, 0, -4.5 * a_sk * a_sk)
        vn = vel + v3(0, 0, -9.0 * a_sk)
        cyn.append((pc, vn * 0.0085, 0.008 + 0.006 * hr(kc, 3), np.clip(1.15 - a_sk * (1.1 + hr(kc, 4)), 0.0, 1.0), kc))
        if a_sk < 0.85:
            k_sh = np.arange(44, dtype=float) * 4.3 + 910
            pz = SKILL_Z + hr(k_sh, np.floor(t * 24)) * 22.0
            px = SKILL_CENTER[0] + (hr(k_sh + 1, np.floor(t * 24)) - 0.5) * 2.6
            py = SKILL_CENTER[1] + (hr(k_sh + 2, np.floor(t * 24)) - 0.5) * 2.6
            psh = np.stack([px, py, pz], -1)
            cyn.append((psh, np.broadcast_to(v3(0, 0, 0.12), psh.shape), np.full(44, 0.009), np.full(44, max(0.0, 0.85 - a_sk)), k_sh))

    # 7. Night Blizzard Kıyamet Fireball Eruption (Shot 7!)
    a_q = quake_sim_time(t)
    if a_q > 0.0:
        spawn_pyro_explosion(pyro, alv, kor, toz, v3(*SKILL_CENTER, SKILL_Z + 0.4), a_q, 1.85, cp, X, 3200.0, life=1.80)

    # 8. Background battlefield shells
    for q_i, (tp, c) in enumerate(PATP):
        a = t - tp
        if 0.0 < a < 2.2:
            spawn_pyro_explosion(pyro, alv, kor, toz, c + v3(0, 0, 0.4), a, 1.32, cp, X, 4200.0 + q_i * 300, life=2.1)

    # 9. Flaming arrow volleys
    if arr_idx is not None and len(arr_idx[0]):
        i, p, d, fi = arr_idx
        i, p, d = i[fi], p[fi], d[fi]
        if len(i):
            for q in range(3):
                pp = p - d * (0.06 + 0.22 * q)
                L = 0.34 + 0.16 * q
                sd_ = np.cross(d, F_)
                sd_ /= np.linalg.norm(sd_, axis=1, keepdims=True) + 1e-6
                alv.append((pp - d * L * 0.55, sd_ * (0.105 - 0.016 * q), -d * L, hr(i * 1.7, q), np.stack([np.full(len(i), 0.92 - 0.2 * q), np.full(len(i), 1.35 + 0.4 * night_w), t * 2.4 + i * 0.37], -1)))

    # 10. Ambient glowing golden embers
    n_em = 140
    ke0 = np.arange(n_em, dtype=float) * 4.9
    box = np.array((24.0, 24.0, 9.0))
    c0 = cp + F_ * 8.5
    q_em = np.stack([hr(ke0) * box[0] + t * (1.5 + hr(ke0, 4)), hr(ke0, 1) * box[1] - t * 0.55, hr(ke0, 2) * box[2] + t * (0.65 + 0.75 * hr(ke0, 3))], -1)
    p_em = c0 + np.mod(q_em - c0, box) - box * 0.5 + 0.22 * np.stack([np.sin(t * 2.0 + ke0), np.cos(t * 1.7 + ke0), np.sin(t * 2.3 + ke0)], -1)
    kor.append((p_em, np.stack([np.sin(t * 3 + ke0), np.cos(t * 3 + ke0), 0.6 + 0 * ke0], -1) * 0.015, np.full(n_em, 0.010), 0.72 * (0.5 + 0.5 * np.sin(t * 5 + ke0)), ke0))

    # 11. WINTER BLIZZARD SWIRLING 3D SNOWFLAKES (Q_kar — 440 crisp diagonal wind-whipped snow crystals!)
    if blizzard_w > 0.02:
        n_sn = 440
        ks = np.arange(n_sn, dtype=float) * 3.7 + 19.0
        sbox = np.array((22.0, 22.0, 12.0))
        sc0 = cp + F_ * 8.5
        qs = np.stack([
            hr(ks) * sbox[0] + t * (4.4 + 2.0 * hr(ks, 4)),
            hr(ks, 1) * sbox[1] - t * (1.6 + 1.0 * hr(ks, 5)),
            hr(ks, 2) * sbox[2] - t * (3.2 + 1.6 * hr(ks, 6)),
        ], -1)
        ps = sc0 + np.mod(qs - sc0, sbox) - sbox * 0.5 + 0.32 * np.stack([np.sin(t * 3.5 + ks), np.cos(t * 2.9 + ks), np.sin(t * 2.2 + ks)], -1)
        m_sn = (ps - cp) @ F_ > 0.85
        ps, ks_m = ps[m_sn], ks[m_sn]
        if len(ps):
            sz_sn = 0.016 + 0.022 * hr(ks_m, 7)
            al_sn = blizzard_w * (0.62 + 0.35 * hr(ks_m, 8))
            xs, ys = bb(ps, np.broadcast_to(X, ps.shape), np.broadcast_to(U, ps.shape), sz_sn, sz_sn * 1.35, np.full(len(ps), 0.38))
            Q_kar.write(ps, xs, ys, hr(ks_m, 9), np.stack([al_sn, 0 * al_sn, 0 * al_sn], -1))
        else:
            Q_kar.write(np.zeros((0, 3)), None, None, None, None)
    else:
        Q_kar.write(np.zeros((0, 3)), None, None, None, None)

    # Write quad buffers
    if toz:
        p, s, al, k, ag = (np.concatenate(x) for x in zip(*toz))
        m = (al > 0.005) & ((p - cp) @ F_ > 0.1)
        p, s, al, k, ag = p[m], s[m], al[m], k[m], ag[m]
        x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(U, p.shape), s, s, hr(k, 6) * TAU + ag * 0.3)
        Q_toz.write(p, x, y, hr(k, 7), np.stack([al, 0 * al, ag], -1))
    else:
        Q_toz.write(np.zeros((0, 3)), None, None, None, None)

    for Q_d, lst_d in ((Q_dum, dum), (Q_pyro, pyro)):
        if lst_d:
            p, s, al, k, ag, ht = (np.concatenate(x) for x in zip(*lst_d))
            m = (al > 0.005) & ((p - cp) @ F_ > 0.1)
            p, s, al, k, ag, ht = p[m], s[m], al[m], k[m], ag[m], ht[m]
            if len(p):
                x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(U, p.shape), s, s, hr(k, 6) * TAU + ag * 0.25)
                Q_d.write(p, x, y, hr(k, 7), np.stack([al, ht, ag], -1))
            else:
                Q_d.write(np.zeros((0, 3)), None, None, None, None)
        else:
            Q_d.write(np.zeros((0, 3)), None, None, None, None)

    if alv:
        p, x, y, k, kk = (np.concatenate(q) for q in zip(*alv))
        Q_alev.write(p, x, y, k, kk)
    else:
        Q_alev.write(np.zeros((0, 3)), None, None, None, None)

    for Q_sp, lst in ((Q_kor, kor), (Q_cyan, cyn)):
        if lst:
            p, d, w, al, k = (np.concatenate(q) for q in zip(*lst))
            m = al > 0.02
            p, d, w, al, k = p[m], d[m], w[m], al[m], k[m]
            if len(p):
                sd_ = np.cross(d, F_)
                sd_ /= np.linalg.norm(sd_, axis=1, keepdims=True) + 1e-9
                Q_sp.write(p, sd_ * w[:, None], d, hr(k, 7), np.stack([al, hr(k, 8), al], -1))
            else:
                Q_sp.write(np.zeros((0, 3)), None, None, None, None)
        else:
            Q_sp.write(np.zeros((0, 3)), None, None, None, None)


# ============================================================================
# 10. Camera, Dynamic Lights, Winter Snow Patch & Day/Night Aerial Fog
# ============================================================================
cam = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.rotation_mode = 'QUATERNION'
cam.data.sensor_fit = 'HORIZONTAL'
cam.data.sensor_width = 36.0
cam.data.clip_start = 0.04
cam.data.clip_end = 40000.0
cam.data.dof.use_dof = True
cam.data.dof.aperture_blades = 7

dl = bpy.data.lights.new('dolgu', 'SUN')
dl.angle = math.radians(65)
dl.color = (0.58, 0.74, 1.0)
dl.energy = 0.42
dlo = bpy.data.objects.new('dolgu', dl)
dlo.rotation_mode = 'QUATERNION'
coll('isik').objects.link(dlo)


def make_fx_light(name, col, radius, loc):
    lt = bpy.data.lights.new(name, 'POINT')
    lt.color = col
    lt.shadow_soft_size = radius
    lt.energy = 0.0
    lo = bpy.data.objects.new(name, lt)
    lo.location = loc
    coll('isik').objects.link(lo)
    return lt, lo


LT_TOWER, _ = make_fx_light('lt_tower', (1.0, 0.34, 0.05), 2.8, TOWER_HIT_POS + v3(0, -1.5, 1.2))
LT_FPS, _ = make_fx_light('lt_fps', (1.0, 0.38, 0.06), 1.8, (FPS_BLAST_POS[0], FPS_BLAST_POS[1], FPS_BLAST_Z + 1.8))
LT_BOLT, _ = make_fx_light('lt_bolt', (0.14, 0.64, 1.0), 1.6, (SKILL_CENTER[0], SKILL_CENTER[1], SKILL_Z + 5.5))
LT_QUAKE, _ = make_fx_light('lt_quake', (1.0, 0.34, 0.04), 2.8, (SKILL_CENTER[0], SKILL_CENTER[1], SKILL_Z + 2.8))

# Warm flickering night torchlight pools across the snowy winter battlefield (3 strategic pools -> fast + moody!)
NIGHT_TORCH_LTS = [
    make_fx_light(f'lt_ntorch_{i}', (1.0, 0.42, 0.08), 2.4, (x, y, gz((x, y)) + 2.8))[0]
    for i, (x, y) in enumerate(((-10, -2), (4, 6), (16, 12)))
]

# Patch dynamic winter snow blanket onto ground, rocks, conifers & grass BEFORE aerial fog!
patch_dynamic_snow(['s_yer0', 's_yer1', 'd_kaya', 'd_igne', 's_cim', 'd_camur'])

# Apply atmospheric aerial fog to all opaque materials and wire dynamic day/night tint!
FOG_DENS = S.fog_all(skip=('p_', 'h_', 'v_', 'sk_'))
FOG_DENS.default_value = 0.56
FOG_MIX_NODE = None
if 'Pus' in bpy.data.node_groups:
    for nd in bpy.data.node_groups['Pus'].nodes:
        if nd.type == 'MIX' and nd.data_type == 'RGBA':
            FOG_MIX_NODE = nd
            nd.inputs[6].default_value = (0.17, 0.25, 0.42, 1.0)
            nd.inputs[7].default_value = (1.08, 0.64, 0.30, 1.0)


# ============================================================================
# 11. 8-Shot Fast-Cut Multi-Season Camera Choreography + C1-Matched Seamless Loop!
# ============================================================================
# Exact loop boundary position, gaze & velocity vectors shared by t=0.0 AND t=12.0!
LOOP_P0 = v3(-48.0, -112.0, gz((-48.0, -112.0)) + 30.0)
LOOP_VP = v3(36.0, 40.0, 6.0)     # Smooth forward-eastward glide tangent across frame 0!
LOOP_Q0 = v3(4.0, 24.0, gz((4.0, 24.0)) + 25.0)
LOOP_VQ = v3(5.0, -6.0, -5.0)


def camera_at(t):
    """Returns (pos, quat, focal_mm, focus_dist, fstop, act_name, exposure).
    Note: for overlap frames t >= 12.0 (frames 288..299), wraps seamlessly into Shot 1's EXACT C1 curve!"""
    if t >= DUR:
        t = t - DUR

    # ---- Shot 1 (0.00 – 1.75s): Golden-Hour Sunset Alpine Siege & Packed Legions (C1 Hermite from LOOP_P0!)
    if t < 1.75:
        u = t / 1.75
        p1 = v3(4.0, -38.0, gz((4.0, -38.0)) + 21.0)
        v1 = v3(18.0, 28.0, -12.0)
        p = hermite(LOOP_P0, LOOP_VP * 1.75, p1, v1, u)
        q1 = v3(12.0, 12.0, gz((12.0, 12.0)) + 14.0)
        q = hermite(LOOP_Q0, LOOP_VQ * 1.75, q1, v3(4.0, -6.0, -4.0), u)
        return p, look(p, q, -0.04 + 0.055 * u), 23.0, float(np.linalg.norm(p - q)), 8.0, 's1_sunset', 0.32

    # ---- Shot 2 (1.75 – 2.45s): Fast Tracking Cut on Flaming Siege Boulder!
    if t < 2.45:
        bp, bv = tower_boulder_pos(t)
        bd = bv / (np.linalg.norm(bv) + 1e-9)
        side = np.cross(bd, (0.0, 0.0, 1.0))
        side /= np.linalg.norm(side) + 1e-9
        u = float(ss(1.75, 2.45, t))
        p = bp - bd * (8.4 - 1.5 * u) + side * (4.4 - 0.8 * u) + v3(0, 0, 2.0)
        q = bp * 0.38 + TOWER_HIT_POS * 0.62
        sway = v3(sn(t, 1.2, 4), sn(t, 1.1, 5), sn(t, 1.0, 6)) * 0.08
        return p + sway, look(p, q, 0.08 - 0.05 * u), 23.0, float(np.linalg.norm(p - bp)), 5.0, 's2_boulder', 0.30

    # ---- Shot 3 (2.45 – 4.35s): BLOCKBUSTER 120-PIECE STONE TOWER COLLAPSE + AIRBORNE DEFENDERS!
    if t < 4.35:
        u = float(ss(2.45, 4.35, t))
        sh = math.exp(-max(t - T_TOWER_HIT, 0.0) * 3.2) * (t >= T_TOWER_HIT)
        recoil = 1.4 * math.exp(-max(t - T_TOWER_HIT, 0.0) * 2.2) * float(ss(T_TOWER_HIT - 0.03, T_TOWER_HIT + 0.10, t))
        shake = v3(math.sin(t * 71.0) * 0.28 * sh, math.cos(t * 59.0) * 0.22 * sh, math.sin(t * 83.0) * 0.30 * sh)
        p = v3(TOWER_XY[0] - 12.2 - 3.8 * u, TOWER_XY[1] - 17.5 - 3.0 * u - recoil, 0.0)
        p[2] = gz(p[:2]) + 3.4 + 2.5 * u + 0.35 * recoil
        q = v3(TOWER_XY[0] - 0.6 - 1.2 * u, TOWER_XY[1] - 1.2, TOWER_Z0 + 11.4 - 2.4 * u)
        sway = v3(sn(t, 0.65, 7), sn(t, 0.55, 8), sn(t, 0.72, 9)) * 0.06
        return p + sway + shake, look(p, q, -0.05 + 0.09 * u + 0.05 * sh), 20.5, float(np.linalg.norm(p - q)), 4.2, 's3_collapse', 0.28 - 0.10 * sh

    # ---- Shot 4 (4.35 – 6.05s): VISCERAL SUNSET FPS MOUNTED CAVALRY CHARGE + FLANK BLAST!
    if t < 6.05:
        u = (t - 4.35) / 1.70
        hy = -22.0 + 11.2 * (t - 4.35)
        hx = 0.35 * math.sin(u * math.pi * 1.4)
        hz = gz((hx, hy))
        gp = (t - 4.35) / 0.50 * TAU
        heave = 0.12 * math.sin(gp) + 0.03 * math.sin(2.0 * gp)
        sway_x = 0.055 * math.cos(gp * 0.5)
        sh_f = math.exp(-max(t - T_FPS_BLAST, 0.0) * 4.0) * (t >= T_FPS_BLAST)
        shake = v3(math.sin(t * 73.0) * 0.16 * sh_f, 0.0, math.cos(t * 67.0) * 0.16 * sh_f)
        p = v3(hx + sway_x, hy + 0.18, hz + 2.38 + heave) + shake
        q = v3(hx * 0.6 - 1.0 * sh_f + 0.6 * math.sin(u * 2.4), hy + 15.0, gz((hx, hy + 15.0)) + 2.4 + 0.15 * math.sin(gp + 0.4))
        roll = 0.048 * math.sin(gp * 0.5) + 0.07 * sh_f + 0.03 * sn(t, 1.6, 11)
        return p, look(p, q, roll), 19.0, 9.5, 3.6, 's4_fps', 0.30 - 0.08 * sh_f

    # ---- Shot 5 (6.05 – 7.05s): FAST CUT -> MOONLIT WINTER NIGHT BLIZZARD TORCH-LIT CAVALRY SWOOP!
    if t < 7.05:
        u = float(ss(6.05, 7.05, t))
        # Fast yet razor-sharp tracking arc slicing across torch-lit snowy cavalry & clashing infantry!
        p = v3(-9.5 + 13.0 * u, -6.2 + 2.2 * math.sin(u * math.pi), 0.0)
        p[2] = gz(p[:2]) + 2.45 + 0.45 * u
        q = v3(-1.5 + 11.0 * u, 7.5 + 3.5 * u, gz((2.0, 9.0)) + 2.2)
        sway = v3(sn(t, 1.4, 12), sn(t, 1.2, 13), sn(t, 1.5, 14)) * 0.055
        return p + sway, look(p, q, -0.09 + 0.16 * u), 19.5, 8.5, 3.6, 's5_night_whip', 0.36

    # ---- Shot 6 & 7 (7.05 – 9.85s): MOONLIT WINTER NIGHT BLIZZARD — GÖK MIZRAĞI & KIYAMET AIRBORNE RAGDOLLS!
    if t < 9.85:
        u = (t - 7.05) / 2.80
        e = float(ss(0.0, 1.0, u))
        sh_l = math.exp(-max(t - T_LIGHTNING, 0.0) * 5.0) * (t >= T_LIGHTNING)
        sh_q = math.exp(-max(t - T_QUAKE, 0.0) * 2.6) * (t >= T_QUAKE)
        recoil = 1.15 * math.exp(-max(t - T_QUAKE, 0.0) * 2.2) * float(ss(T_QUAKE - 0.03, T_QUAKE + 0.12, t))
        shake = v3(
            math.sin(t * 67.0) * (0.14 * sh_l + 0.24 * sh_q),
            math.cos(t * 53.0) * (0.10 * sh_l + 0.18 * sh_q),
            math.sin(t * 79.0) * (0.14 * sh_l + 0.26 * sh_q),
        )
        p = v3(-1.35 + 1.05 * e, -2.55 - 0.55 * e - recoil, 0.0)
        p[2] = gz(p[:2]) + 1.38 + 0.24 * e + 0.20 * recoil
        q = v3(1.15 + 0.45 * e, 9.8, gz((1.2, 9.8)) + 4.2 + 1.6 * float(ss(T_QUAKE, T_QUAKE + 0.55, t)))
        sway = v3(sn(t, 0.6, 15), sn(t, 0.5, 16), sn(t, 0.7, 17)) * 0.035
        exp = 0.32 - 0.16 * sh_l - 0.18 * sh_q
        return p + sway + shake, look(p, q, -0.045 + 0.08 * e + 0.05 * sh_q), 20.0, 5.5 + 4.5 * float(ss(7.2, 7.8, t)), 3.8, 's67_night_sk', exp

    # ---- Shot 8 (9.85 – 12.00s): WINTER NIGHT -> GOLDEN DAWN SWEEPING CRANE ORBIT (EXACT C1 MATCH INTO FRAME 0!)
    u = (t - 9.85) / (DUR - 9.85)
    p_start = v3(HB_POS[0] - 4.8, HB_POS[1] - 6.2, hb_z + 4.8)
    v_start = v3(-38.0, -52.0, 46.0)
    if u < 0.52:
        u1 = u / 0.52
        p_mid = v3(-64.0, -96.0, gz((-64.0, -96.0)) + 39.0)
        v_mid = v3(-8.0, -48.0, -6.0)
        p = hermite(p_start, v_start, p_mid, v_mid, u1)
        q_mid = v3(-2.0, 20.0, gz((-2.0, 20.0)) + 20.0)
        q = hermite(v3(HB_POS[0] + 2.0, HB_POS[1] + 6.5, hb_z + 4.5), v3(0, 10, 12), q_mid, v3(6, 8, 8), u1)
    else:
        u2 = (u - 0.52) / 0.48
        p_mid = v3(-64.0, -96.0, gz((-64.0, -96.0)) + 39.0)
        v_mid = v3(-8.0, -48.0, -6.0)
        dt2 = (DUR - 9.85) * 0.48
        p = hermite(p_mid, v_mid, LOOP_P0, LOOP_VP * dt2, u2)
        q_mid = v3(-2.0, 20.0, gz((-2.0, 20.0)) + 20.0)
        q = hermite(q_mid, v3(6, 8, 8), LOOP_Q0, LOOP_VQ * dt2, u2)
    night_w, _, _ = season_weights(t)
    roll = 0.04 * (1.0 - u) - 0.04 * u
    exp = 0.32 + 0.04 * night_w
    return p, look(p, q, roll), 22.0 + 1.0 * u, float(np.linalg.norm(p - q)), 4.5 + 3.5 * u, 's8_dawn_loop', exp


# ============================================================================
# 12. Frame Updater
# ============================================================================
def apply_state(t, cp, cq, act_name):
    # IMPORTANT: Keep `t` UNWRAPPED (continuous 0.00..12.46s!) for army/cavalry/debris/arrows/particles!
    # Only `camera_at(t)` wraps into Shot 1's C1 curve for overlap frames 288..299, and `season_weights(t >= 11.65)`
    # is already (0, 0, 0) Golden Hour — so frames 288..299 seamlessly continue frame 287 on frame 0..11's EXACT pixels!
    night_w, snow_w, blizzard_w = season_weights(t)

    # Update global Day <-> Winter Night Blizzard shaders & lights!
    AIR['Kar'].default_value = snow_w
    AIR['Islak'].default_value = 0.14 + 0.86 * night_w  # Brightens warm amber castle windows at night!
    WORLD_NIGHT.default_value = night_w
    if LT_SUN is not None:
        LT_SUN.energy = 8.4 * (1.0 - night_w)
    LT_MOON.energy = 1.55 * night_w
    if FOG_MIX_NODE is not None:
        FOG_MIX_NODE.inputs[6].default_value = (
            0.17 * (1.0 - night_w) + 0.028 * night_w,
            0.25 * (1.0 - night_w) + 0.052 * night_w,
            0.42 * (1.0 - night_w) + 0.125 * night_w,
            1.0,
        )
        FOG_MIX_NODE.inputs[7].default_value = (
            1.08 * (1.0 - night_w) + 0.08 * night_w,
            0.64 * (1.0 - night_w) + 0.13 * night_w,
            0.30 * (1.0 - night_w) + 0.26 * night_w,
            1.0,
        )
    FOG_DENS.default_value = 0.56 + 0.24 * night_w

    # Subtle warm flickering torch pools illuminating snowy night battlefront (without blowing out snow!)
    for idx_nt, nt_lt in enumerate(NIGHT_TORCH_LTS):
        nt_lt.energy = (460.0 + 140.0 * math.sin(t * 17.0 + idx_nt * 2.1)) * night_w

    fi = int(t * 14.0)
    for o, off in BF:
        o.data = FM[(fi + int(off * FN)) % FN]
    HERO_FLAG.data = FM[(fi + 3) % FN]

    # 1. Destructible Stone Tower + Incoming Flaming Boulder
    boulder_state = update_destructible_tower(t, fi)

    # 2. Hero Subdivided Airborne Ragdolls + Spinning Battle Props
    update_hero_ragdolls(t)

    # 3. Massive 1,480-Warrior Army + Battlement Archers
    st = ARMY_ST(t, cp[:2])
    stb = BUR_ST(t)
    all_p = np.concatenate([st['p'], stb['p']])
    all_vis = np.concatenate([st['vis'], stb['vis']])
    all_side = np.concatenate([st['side'], stb['side']])
    all_kind = np.concatenate([st['kind'], stb['kind']])
    all_c = np.concatenate([st['c'], stb['c']])
    all_ph = np.concatenate([st['ph'], stb['ph']])
    all_yaw = np.concatenate([st['yaw'], stb['yaw']])
    all_z = np.concatenate([st['z'], stb['z']])
    all_tum = np.concatenate([st['tum'], stb['tum']])
    all_zabs = np.concatenate([np.full(st['n'], np.nan), stb['zabs']])

    d_cam = np.hypot(all_p[:, 0] - cp[0], all_p[:, 1] - cp[1])
    order = np.argsort(np.where(all_vis, d_cam, 1e9))
    sf_idx = 0
    near_slot = 0

    for idx_slot, i in enumerate(order[:NPOOL]):
        o = POOL[idx_slot]
        if not all_vis[i]:
            o.hide_render = True
            continue
        o.hide_render = False
        k = int(all_kind[i])
        c = int(all_c[i])
        ph = float(all_ph[i])
        px, py = float(all_p[i, 0]), float(all_p[i, 1])
        pz = float(all_zabs[i]) if not math.isnan(all_zabs[i]) else (gz((px, py)) + float(all_z[i]))

        if d_cam[i] < 8.5 and near_slot < NNEAR:
            P = pose(k, c, ph)
            o.data = near_mesh(near_slot, k, P, zen=True)
            near_slot += 1
        else:
            o.data = cmesh(k, c, int(ph * NP) % NP)
            P = None

        o.location = (px, py, pz)
        o.rotation_euler = (float(all_tum[i]), 0.0, float(all_yaw[i]))
        o.color = KC[int(all_side[i])]

        if k == 4 and sf_idx < len(SF):
            P_b = P if P is not None else pose(k, c, ph)
            _, T_h = A.hand(P_b, 'R', (0, 2.55, 0))
            c_y, s_y = math.cos(all_yaw[i]), math.sin(all_yaw[i])
            fo = SF[sf_idx]
            fo.hide_render = False
            fo.data = FM[(fi + sf_idx * 3) % FN]
            fo.location = (px + c_y * T_h[0] - s_y * T_h[1], py + s_y * T_h[0] + c_y * T_h[1], pz + T_h[2])
            fo.color = KC[int(all_side[i])]
            sf_idx += 1

    for j in range(sf_idx, len(SF)):
        SF[j].hide_render = True

    # 4. 48 Mounted Cavalry Warhorses (continuous unwrapped time so overlap 288..299 never snaps!)
    for idx_c, (sx, sy, sd_c, rk, ph0, spd) in enumerate(CAV_LIST[:NCAV]):
        o = CAV_POOL[idx_c]
        if sd_c == 0:
            cy = min(sy + spd * (t * 0.55), -1.2 + (idx_c % 5) * 1.6)
            moving = cy < -1.5 + (idx_c % 5) * 1.6
            yaw = 0.12 * math.sin(idx_c * 1.7)
        else:
            cy = max(sy - spd * (t * 0.55), 4.5 + (idx_c % 5) * 2.2)
            moving = cy > 4.8 + (idx_c % 5) * 2.2
            yaw = math.pi + 0.12 * math.cos(idx_c * 1.3)
        clip_n = 'gallop' if moving else 'hattack'
        ph_i = int(((t * (1.85 if moving else 0.95) + ph0) % 1.0) * 16) % 16
        o.hide_render = False
        o.data = rider_cmesh(rk, clip_n, ph_i)
        o.location = (sx, cy, gz((sx, cy)))
        o.rotation_euler = (0.0, 0.0, yaw)
        o.color = KC[sd_c]

    # 5. Hero Commander + Warhorse (Shot 4 FPS + Shots 6–7 Night Skills)
    if 4.30 <= t < 6.08:
        u4 = (t - 4.35) / 1.70
        hy = -22.0 + 11.2 * (t - 4.35)
        hx = 0.35 * math.sin(u4 * math.pi * 1.4)
        hz = gz((hx, hy))
        gp_ph = ((t - 4.35) / 0.50) % 1.0
        P_gal = A.CLIPS['gallop'](gp_ph, 'knight')
        hh_me.vertices.foreach_set('co', A.skin(H_HORSE, P_gal).astype(np.float32).ravel())
        hh_me.update()
        hero_horse.hide_render = False
        hero_horse.location = (hx, hy, hz)
        hero_horse.rotation_euler = (0.0, 0.0, 0.0)

        P_fps = A.CLIPS['gallop'](gp_ph, 'knight')
        A.arm(P_fps, 'R', 1.42 + 0.18 * math.sin(gp_ph * TAU), 0.24, el=0.42, wr=-0.22)
        A.arm(P_fps, 'L', 0.92, 0.16, z=-0.45, el=1.05)
        P_fps['head'] = (-1.6, 0.0, 0.0)
        hme.vertices.foreach_set('co', A.skin(HB, P_fps).astype(np.float32).ravel())
        hme.update()
        hero.hide_render = False
        hero.location = (hx, hy - 0.18, hz)
        hero.rotation_euler = (0.0, 0.0, 0.0)
    elif 7.00 <= t <= 9.90:
        hero_horse.hide_render = True
        hero.hide_render = False
        if t < 7.88:
            ph_c = float(ss(7.05, 7.42, t))
            P_h = A.CLIPS['idle'](t / 3.0, 'knight').mix(A.CLIPS['cheer'](0.28, 'knight'), ph_c)
            P_h['head'] = (0.28 * ph_c, 0.0, -0.15)
        elif t < 8.55:
            ph_s = float(np.interp(t, [7.88, 8.22, 8.55], [0.22, 0.52, 0.78]))
            P_h = A.CLIPS['attack'](ph_s, 'knight')
        else:
            P_h = A.CLIPS['block'](0.36 + 0.05 * math.sin(t * 4.0), 'knight')
        hme.vertices.foreach_set('co', A.skin(HB, P_h).astype(np.float32).ravel())
        hme.update()
        hero.location = (0.5, 1.5, gz((0.5, 1.5)))
        hero.rotation_euler = (0.0, 0.0, -0.14)
    else:
        hero_horse.hide_render = True
        hero.hide_render = True

    # 6. Castle arrow volleys
    arr_idx = oklar_at(t)
    ai, ap_, ad_, _ = arr_idx
    for j, o in enumerate(OKP):
        if j < len(ai):
            o.hide_render = False
            o.location = ap_[j]
            o.rotation_quaternion = Vector(ad_[j]).to_track_quat('Y', 'Z')
        else:
            o.hide_render = True

    # 7. Dynamic FX Lights & Night Sky Spear Lightning
    a_tw = tower_sim_time(t)
    LT_TOWER.energy = 44000.0 * float(ss(0.0, 0.08, a_tw)) * math.exp(-max(a_tw - 0.08, 0.0) * 2.2) if a_tw > 0.0 else 0.0

    a_fps = t - T_FPS_BLAST
    LT_FPS.energy = 24000.0 * float(ss(0.0, 0.06, a_fps)) * math.exp(-max(a_fps - 0.06, 0.0) * 3.0) if 0.0 < a_fps < 1.5 else 0.0

    a_l = t - T_LIGHTNING
    if 0.0 <= a_l < 0.88:
        BOLT_CORE_OB.hide_render = False
        BOLT_ARC_OB.hide_render = False
        BOLT_CORE_OB.data, BOLT_ARC_OB.data = BOLT_VARS[int(a_l * 16.0) % len(BOLT_VARS)]
        LT_BOLT.energy = 26000.0 * (0.55 + 0.45 * abs(math.sin(t * 42.0))) * (1.0 - float(ss(0.45, 0.88, a_l)))
    else:
        BOLT_CORE_OB.hide_render = True
        BOLT_ARC_OB.hide_render = True
        LT_BOLT.energy = 0.0

    a_q = quake_sim_time(t)
    LT_QUAKE.energy = 32000.0 * float(ss(0.0, 0.08, a_q)) * math.exp(-max(a_q - 0.08, 0.0) * 1.8) if a_q > 0.0 else 0.0

    dlo.rotation_quaternion = look(cp, cp + v3(-0.5, -0.6, -0.5))
    dl.energy = (0.48 if act_name in ('s3_collapse', 's4_fps') else 0.34) * (1.0 - 0.72 * night_w)

    # 8. Dynamic grass wind/shockwave
    if act_name in ('s4_fps', 's5_night_whip', 's67_night_sk'):
        p_g, r_g = DYN_K['p'], DYN_K['r']
        gust = np.sin(p_g[:, 0] * 0.55 - t * 2.8 + 1.2 * np.sin(p_g[:, 1] * 0.4)) * 0.5 + 0.5
        bend = np.stack([0.12 + 0.24 * gust + 0.04 * np.sin(t * 8.0 + r_g * 36.0), -0.06 - 0.10 * gust], -1)
        if a_q > 0.0:
            rel_g = p_g[:, :2] - SKILL_CENTER
            rg_d = np.hypot(rel_g[:, 0], rel_g[:, 1]) + 0.3
            front = 2.0 + 24.0 * (1.0 - math.exp(-a_q * 2.2))
            wave = np.where(rg_d < front, np.exp(-(front - rg_d) / 8.0 - a_q * 0.6), 0.0) * 3.4
            bend += rel_g / rg_d[:, None] * wave[:, None]
        DYN_ME.vertices.foreach_set('co', S.cim_v(DYN_K, bend).astype(np.float32).ravel())
        DYN_ME.update()

    # 9. Debris & particles (including snowfall!)
    update_debris(t)
    update_particles(t, cp, cq, st, arr_idx, boulder_state, night_w, blizzard_w)


def set_camera_for_frame(f):
    t = f / FPS
    cp, cq, mm, fd, fstop, act_name, exp = camera_at(t)
    cam.location = cp
    cam.rotation_quaternion = cq
    cam.data.lens = mm
    cam.data.dof.focus_distance = max(fd, 0.25)
    cam.data.dof.aperture_fstop = fstop
    sc.view_settings.exposure = exp
    return t, cp, cq, act_name


# ============================================================================
# 13. Render Loop (300 frames: 0..287 main + 288..299 invisible loop overlap!)
# ============================================================================
OUT_DIR = os.path.abspath(ARG.get('out', os.path.join(REPO, 'art', '_tmp', 'intro_v4', 'frames')))
os.makedirs(OUT_DIR, exist_ok=True)
RESUME = 'resume' in ARG

if 'audit' in ARG:
    # 8 hero keyframes spanning ALL 8 shots (including Day Packed Army, Tower Collapse, Night Blizzard Cavalry Whip,
    # Night Lightning, Night Kıyamet Fireball Ragdolls, and Seamless Dawn Loop!)
    FRAMES = [10, 78, 128, 156, 178, 210, 250, 288]
elif 'list' in ARG:
    FRAMES = [int(x) for x in ARG['list'].split(',') if x.strip()]
else:
    f_spec = ARG.get('frames', f'0-{TOTAL_RENDER - 1}')
    a, b = (int(x) for x in f_spec.split('-'))
    step = int(ARG.get('step', 1))
    FRAMES = list(range(a, b + 1, step))

print(f'[v4] scene built in {time.time() - t_boot:.1f}s (1150 infantry + 48 cavalry + 120 tower pieces + snow blizzard) -> {len(FRAMES)} frames ({RES[0]*SCALE//100}x{RES[1]*SCALE//100} @ {SAMPLES}spp OptiX)', flush=True)

t_ren0 = time.time()
done_count = 0
ACT_CUT_FRAMES = {42, 59, 105, 146, 170, 237}

for f in FRAMES:
    out_path = os.path.join(OUT_DIR, f'frame_{f:04d}.{IMG_EXT}')
    if RESUME and os.path.exists(out_path) and os.path.getsize(out_path) > 15_000:
        continue

    t0_f = time.time()
    t, cp, cq, act_name = set_camera_for_frame(f)
    apply_state(t, cp, cq, act_name)

    cam.animation_data_clear()
    cam.keyframe_insert('location', frame=f)
    cam.keyframe_insert('rotation_quaternion', frame=f)
    if (f + 1) not in ACT_CUT_FRAMES and (f + 1) < TOTAL_RENDER:
        sc.render.use_motion_blur = True
        cp1, cq1 = camera_at((f + 1) / FPS)[:2]
        cam.location = cp1
        cam.rotation_quaternion = cq1
        cam.keyframe_insert('location', frame=f + 1)
        cam.keyframe_insert('rotation_quaternion', frame=f + 1)
        cam.location = cp
        cam.rotation_quaternion = cq
    else:
        sc.render.use_motion_blur = False

    sc.frame_set(f)
    sc.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    done_count += 1
    dt_f = time.time() - t0_f
    avg = (time.time() - t_ren0) / done_count
    eta = avg * (len(FRAMES) - done_count)
    print(f'  [frame {f:04d} | {act_name:14s}] {dt_f:5.2f}s  (avg {avg:5.2f}s/f, ETA {eta/60:4.1f}m)', flush=True)

print(f'[v4] DONE {done_count} frames in {(time.time() - t_ren0)/60:.2f} min!', flush=True)
