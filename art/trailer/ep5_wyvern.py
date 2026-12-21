# 5) WYVERN KURTARICI — 40 sn, 1080x1920, 60 fps. Müzik: "Everytime We Touch" ilk 40 sn (wyvern_beats.json = tespit edilen vuruşlar).
# Kesmeler, kamera sarsıntıları ve mercek vuruşları şarkının gerçek vuruşlarına oturur. Dönüm noktaları:
#   23.10 drop → wyvern tepeden geçer · 27.34 en güçlü vuruş → sert iniş + toz şok dalgası · 37.22 → kuşbakışı yükseliş
import json

HR = lambda t, k=0: (math.sin(t * 12.9898 + k * 78.233) * 43758.5453) % 1.0
S = lambda s: s * beats.UPS                      # saniye → müzik birimi
SONG = json.load(open(os.path.join(_d, 'wyvern_beats.json')))
W_STRIKE = 27.341                                  # iniş anı (saniye)


def setup_timing():
    beats.FPS, beats.FRAMES = 60, 2400
    beats.END = 40 * beats.UPS
    beats.DT = beats.END / beats.FRAMES
    ons = [(S(t), v) for t, v in SONG]

    def kick(f, decay=3.0):
        best = 0.0
        for t, v in ons:
            a = f - t
            if 0 <= a < 14:
                best = max(best, v * math.exp(-a / decay))
        return min(1.0, best * 1.25)
    beats.kick = kick


def sm(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


# ---------------------------------------------------------------- malzemeler
def mat_skin():
    m = bpy.data.materials.new('wy_skin')
    m.use_nodes = True
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
    sock(mx, 'Factor', typ='VALUE').default_value = 1.0
    nt.links.new(col.outputs['Color'], sock(mx, 'A', typ='RGBA'))
    sock(mx, 'B', typ='RGBA').default_value = (0.055, 0.043, 0.034, 1)
    nt.links.new(sock(mx, 'Result', 'outputs', 'RGBA'), bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.62
    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 38.0
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.7
    bump.inputs['Distance'].default_value = 0.02
    nt.links.new(vor.outputs['Distance'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    return m


def mat_membrane():
    m = bpy.data.materials.new('wy_membrane')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
    tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = 0.28                      # güneş arkadan vurunca kanat zarı parlar
    tc = nt.nodes.new('ShaderNodeTexCoord')
    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs['Scale'].default_value = 7.0
    nt.links.new(tc.outputs['Object'], vor.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')              # damarlar: ince koyu çizgiler
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (0.045, 0.026, 0.02, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.06, (0.17, 0.10, 0.07, 1)
    nt.links.new(vor.outputs['Distance'], ramp.inputs[0])
    nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
    tr.inputs['Color'].default_value = (0.40, 0.17, 0.07, 1)
    for k, v in (('Roughness', 0.5), ('Subsurface Weight', 0.7), ('Subsurface Scale', 0.1)):
        try:
            bs.inputs[k].default_value = v
        except Exception as e:
            print('mem', k, e)
    try:
        bs.inputs['Subsurface Radius'].default_value = (1.0, 0.3, 0.15)
    except Exception as e:
        print('mem radius', e)
    nt.links.new(bs.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def tri_mesh(name, tris, mat):
    me = bpy.data.meshes.new(name)
    verts, faces = [], []
    for t in tris:
        b = len(verts)
        verts += [tuple(p) for p in t]
        faces.append((b, b + 1, b + 2))
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    me.update()
    me.use_fake_user = True
    return me


# ---------------------------------------------------------------- wyvern geometri (yerel: +Y ileri, +Z yukarı, +X sağ)
SKIN = (0.95, 0.92, 0.88)
DARK = (0.30, 0.27, 0.24)
BONE = (1.5, 1.35, 1.1)
CLAW = (0.12, 0.11, 0.10)
SH, WR = Vector((0.45, 0.6, 0.35)), Vector((3.7, 0.1, 0.0))
FING = [Vector(v) for v in ((2.9, 1.1, 0.1), (2.3, -1.4, -0.1), (0.9, -3.0, -0.2), (-2.2, -3.4, -0.2))]
BODY_ATT = Vector((0.3, -2.5, -0.1))
HIP, TAILB, JAW = Vector((0.5, -1.0, -0.2)), Vector((0, -1.7, 0.0)), Vector((0, 3.75, 0.95))


def build_parts(E):
    P = {}
    skin, mem = mat_skin(), mat_membrane()
    # gövde + boyun + baş + sırt dikenleri
    mb = MB()
    mb.sphere((0, 0, 0), 1.0, (0.62, 1.55, 0.66), SKIN, 'plain', 16, 10)
    mb.sphere((0, 0.95, 0.12), 1.0, (0.56, 0.75, 0.6), SKIN, 'plain', 14, 9)
    mb.sphere((0, -1.0, -0.05), 1.0, (0.5, 0.85, 0.55), SKIN, 'plain', 14, 9)
    mb.cyl((0, 1.5, 0.12), (0, 2.6, 0.72), 0.40, 0.27, 14, SKIN, 'plain')
    mb.cyl((0, 2.6, 0.72), (0, 3.4, 1.05), 0.27, 0.21, 14, SKIN, 'plain')
    mb.sphere((0, 3.75, 1.1), 1.0, (0.27, 0.52, 0.25), SKIN, 'plain', 14, 9)
    mb.sphere((0, 4.30, 1.02), 1.0, (0.17, 0.46, 0.15), SKIN, 'plain', 12, 8)
    for sg in (-1, 1):
        mb.cyl((sg * 0.16, 3.55, 1.30), (sg * 0.34, 3.0, 1.62), 0.065, 0.006, 8, BONE, 'plain')
        mb.sphere((sg * 0.2, 3.95, 1.25), 0.07, (1, 1, 1), (3.0, 1.6, 0.2), 'plain', 8, 6)
    for i in range(14):
        y = 1.6 - i * 0.22
        h = 0.34 + 0.16 * math.sin(i / 13 * math.pi)
        mb.cyl((0, y, 0.58 - 0.05 * i * 0.2), (0, y - 0.18, 0.58 + h), 0.07, 0.004, 6, BONE, 'plain')
    P['body'] = E._mesh(mb, 'wy_body', skin)
    mb = MB()
    mb.cyl((0, 0, 0), (0, 0.95, -0.06), 0.11, 0.05, 10, SKIN, 'plain')
    for k in range(5):
        mb.cyl((0.07, 0.25 + k * 0.16, 0.0), (0.07, 0.3 + k * 0.16, 0.1), 0.02, 0.002, 5, BONE, 'plain')
    P['jaw'] = E._mesh(mb, 'wy_jaw', skin)
    for sg, nm in ((-1, 'L'), (1, 'R')):
        mb = MB()
        mb.sphere((0.0, 0.0, 0.0), 1.0, (0.3, 0.45, 0.34), SKIN, 'plain', 10, 7)
        mb.cyl((0, 0, 0), (sg * 0.08, 0.55, -0.62), 0.26, 0.16, 10, SKIN, 'plain')
        mb.cyl((sg * 0.08, 0.55, -0.62), (sg * 0.1, -0.25, -1.3), 0.16, 0.09, 10, SKIN, 'plain')
        for t in (-1, 0, 1):
            a = Vector((sg * 0.1, -0.25, -1.3))
            b = a + Vector((t * 0.17, 0.6, -0.16))
            mb.cyl(a, b, 0.06, 0.02, 6, CLAW, 'plain')
            mb.cyl(b, b + Vector((t * 0.03, 0.15, -0.14)), 0.025, 0.003, 5, CLAW, 'plain')
        a = Vector((sg * 0.1, -0.25, -1.3))
        mb.cyl(a, a + Vector((0, -0.35, -0.16)), 0.05, 0.015, 6, CLAW, 'plain')
        P['leg' + nm] = E._mesh(mb, 'wy_leg' + nm, skin)
    segs = ((1.8, 0.42, 0.30), (1.8, 0.30, 0.17), (2.1, 0.17, 0.02))
    for i, (L, r0, r1) in enumerate(segs):
        mb = MB()
        mb.cyl((0, 0, 0), (0, -L, -0.04), r0, r1, 12, SKIN, 'plain')
        for k in range(5):
            y = -L * (k + 0.5) / 5
            mb.cyl((0, y, r0 * 0.85), (0, y - 0.15, r0 * 0.85 + 0.30 - 0.03 * i * k), 0.05, 0.004, 5, BONE, 'plain')
        P['tail%d' % i] = E._mesh(mb, 'wy_tail%d' % i, skin)
    # kanatlar
    for sg, nm in ((-1, 'L'), (1, 'R')):
        X = lambda v: Vector((-sg * v.x, v.y, v.z))             # sg=-1 → sol kanat (+X)
        mb = MB()
        mb.cyl(X(Vector((0.05, 0, 0))), X(Vector((1.9, 0.5, 0.25))), 0.21, 0.14, 10, SKIN, 'plain')
        mb.cyl(X(Vector((1.9, 0.5, 0.25))), X(WR), 0.14, 0.085, 10, SKIN, 'plain')
        mb.cyl(X(WR), X(WR + Vector((0.05, 0.62, -0.08))), 0.06, 0.004, 6, CLAW, 'plain')      # başparmak pençesi
        P['arm' + nm] = E._mesh(mb, 'wy_arm' + nm, skin)
        P['armm' + nm] = tri_mesh('wy_armm' + nm, [(X(Vector((0.2, 0.0, 0.0))), X(WR), X(BODY_ATT))], mem)
        mb = MB()
        for f in FING:
            mb.cyl(Vector(), X(f), 0.075, 0.014, 7, SKIN, 'plain')
            d = X(f).normalized()
            mb.cyl(X(f), X(f) + d * 0.42 + Vector((0, 0, 0.05)), 0.03, 0.003, 5, BONE, 'plain')
        P['hand' + nm] = E._mesh(mb, 'wy_hand' + nm, skin)
        tris, wr = [], Vector()
        mids = [(FING[i] + FING[i + 1]) * 0.5 * 0.70 for i in range(3)]
        tris += [(wr, FING[0], mids[0]), (wr, mids[0], FING[1]), (wr, FING[1], mids[1]), (wr, mids[1], FING[2]),
                 (wr, FING[2], mids[2]), (wr, mids[2], FING[3]), (wr, FING[3], BODY_ATT - WR)]
        P['handm' + nm] = tri_mesh('wy_handm' + nm, [tuple(X(p) for p in t) for t in tris], mem)
    return P


KEYS_PATH = [(16.0, (-6, -75, 30)), (19.0, (-5, -40, 22)), (21.5, (-3, -22, 17)), (23.3, (-1.5, -6, 8.5)), (24.3, (0.3, 5.5, 5.8)),
             (25.8, (0.0, 10.5, 3.9)), (26.9, (0.0, 14.2, 2.9)), (27.341, (0.0, 15.8, 1.9)), (28.0, (0.0, 18.2, 1.78)),
             (28.8, (0.0, 19.8, 1.75)), (40.5, (0.0, 19.8, 1.75))]
KEYS_WING = np.array([  # t, flap, sweep, fold, hflap, cruise amplitude
    (16.0, .15, .10, .15, .0, .50), (23.0, .15, .10, .15, .0, .50), (24.0, .12, .05, .05, .0, .08), (26.0, .10, .05, .05, .0, .08),
    (26.7, .95, .55, .0, .30, .0), (27.341, .85, .60, .15, -.20, .0), (28.6, .95, .50, .20, .10, .0), (30.4, .55, .25, .10, .0, .05),
    (31.5, .70, .0, .0, .15, .05), (33.5, .50, .10, .0, .05, .05), (37.0, .30, .0, .0, .0, .12), (37.6, .65, .0, .0, .1, .0), (40.5, .50, .0, .0, .1, .06)])
KEYS_PITCH = np.array([(16, 0.0), (26.0, 0.0), (26.9, 0.62), (27.341, 0.45), (28.3, 0.12), (31.0, 0.12), (31.8, 0.30), (33.2, 0.30), (34.0, 0.12), (37.2, 0.12), (37.8, 0.34), (40.5, 0.30)])
ROARS = [(22.0, 23.3, 0.6), (27.2, 27.9, 0.45), (31.2, 33.2, 0.75), (37.5, 39.6, 0.75)]


def wy_path(t):
    ts = np.array([k[0] for k in KEYS_PATH])
    pts = np.array([k[1] for k in KEYS_PATH], float)

    def lin(x):
        return np.array([np.interp(x, ts, pts[:, i]) for i in range(3)])
    p = sum(lin(t + d) for d in np.linspace(-0.45, 0.45, 9)) / 9.0
    return p


def wy_pose(t):
    """Wyvern'in (kök matrisi, parça→matris sözlüğü); t saniye."""
    p = wy_path(t)
    a, b = wy_path(t - 0.15), wy_path(t + 0.15)
    d = b - a
    yaw = math.atan2(-d[0], d[1]) if math.hypot(d[0], d[1]) > 1e-3 else 0.0
    pitch = float(np.interp(t, KEYS_PITCH[:, 0], KEYS_PITCH[:, 1]))
    if t < 26.0:
        pitch += 0.55 * math.atan2(d[2], max(math.hypot(d[0], d[1]), 0.2))
    roll = 0.10 * math.sin(2 * math.pi * t / 3.1) * (1 if t < 26.5 else 0.2)
    R = Matrix.Translation(Vector(p)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(roll, 4, 'Y')
    k = [float(np.interp(t, KEYS_WING[:, 0], KEYS_WING[:, i])) for i in range(1, 6)]
    flap, sweep, fold, hfl, amp = k
    ph = 2 * math.pi * t / 1.55
    flap += amp * math.sin(ph)
    hfl += 0.8 * amp * math.sin(ph - 1.1)
    fold += 0.3 * amp * (1 + math.cos(ph))
    Tl = Matrix.Translation
    M = {'body': R}
    op = 0.0
    for a0, a1, v in ROARS:
        op = max(op, v * sm((t - a0) / 0.25) * (1 - sm((t - a1 + 0.35) / 0.35)))
    M['jaw'] = R @ Tl(JAW) @ Matrix.Rotation(-op, 4, 'X')
    lp = float(np.interp(t, [16, 25.4, 26.9, 27.341, 28.2, 40], [-0.38, -0.38, 0.95, 0.80, 0.05, 0.05]))
    for sg, nm in ((-1, 'L'), (1, 'R')):
        M['leg' + nm] = R @ Tl(Vector((sg * HIP.x, HIP.y, HIP.z))) @ Matrix.Rotation(lp + 0.05 * sg, 4, 'X')
    ta = 0.16 if t < 27.3 else 0.30
    base = R @ Tl(TAILB)
    prev = base
    off = Vector((0, 0, 0))
    for i, (L, _, _) in enumerate(((1.8, 0, 0), (1.8, 0, 0), (2.1, 0, 0))):
        w = ta * (0.6 + 0.5 * i) * math.sin(2 * math.pi * t / 1.7 - 0.8 * i)
        prev = prev @ Tl(off) @ Matrix.Rotation(w, 4, 'Z') @ Matrix.Rotation(-0.05 + 0.05 * math.sin(t * 2.0 - i), 4, 'X')
        M['tail%d' % i] = prev
        off = Vector((0, -L, -0.04))
    for sg, nm in ((-1, 'L'), (1, 'R')):
        s = -sg                                             # +1 = +X tarafı
        shoulder = R @ Tl(Vector((s * SH.x, SH.y, SH.z)))
        arm = shoulder @ Matrix.Rotation(s * sweep, 4, 'Z') @ Matrix.Rotation(-s * flap, 4, 'Y')
        M['arm' + nm] = M['armm' + nm] = arm
        hand = arm @ Tl(Vector((s * WR.x, WR.y, WR.z))) @ Matrix.Rotation(-s * fold, 4, 'Z') @ Matrix.Rotation(-s * hfl, 4, 'Y')
        M['hand' + nm] = M['handm' + nm] = hand
    return M


def put_wyvern(E, W):
    parts = build_parts(E)
    cache = {}

    def mats(u):
        t = E.T(u) / beats.UPS
        if cache.get('t') != t:
            cache['t'], cache['M'] = t, wy_pose(t)
        return cache['M']
    for name, me in parts.items():
        def fn(u, name=name):
            m = mats(u)[name]
            l, q, _ = m.decompose()
            return l, q
        E.mover(me, fn, lambda u: (E.T(u) / beats.UPS >= 15.5, 1.0, 1.0))
    # sahte gölge: yerde koyu yumuşak leke (güneş ters yöne düştüğü için)

    def sh_pos(u):
        t = E.T(u) / beats.UPS
        p = wy_path(t)
        return Vector((p[0] - 1.5, p[1] - 1.0, z_at(p[0], p[1]) + 0.07)), Quaternion()

    def sh_state(u):
        t = E.T(u) / beats.UPS
        h = max(wy_path(t)[2] - 1.75, 0.0)
        return (17.0 <= t < 40.5, 7.5 + 0.12 * h, 0.55 * sm((t - 17.0) / 3.5))
    E.mover(E.q['smoke'], sh_pos, sh_state, shadow=False)
    return lambda t: wy_path(t)


# ================================================================ 5) WYVERN KURTARICI
def ep_wyvern():
    global HAZE, SUN_DIR, trample
    setup_timing()
    SUN_DIR = Vector((0.55, 0.85, 0.50)).normalized()
    HAZE = (0.62, 0.68, 0.78)
    THEME.update(sky=((0.80, 0.78, 0.74), (0.52, 0.66, 0.86), (0.28, 0.46, 0.76), (0.13, 0.28, 0.58)), cloud=((0.95, 0.93, 0.92), 0.40),
                 halo=((0.5, 0.42, 0.30), (3.0, 2.6, 2.0)), world=0.70, sun=(6.2, 1.2, (1.0, 0.88, 0.70)), rim=(0.8, (0.7, 0.82, 1.0)),
                 fill=(0.45, (0.8, 0.88, 1.0)), grass=((0.07, 0.10, 0.03), (0.18, 0.21, 0.06)), mist=0.34, exposure=0.35,
                 dust=((0.46, 0.34, 0.22), (0.80, 0.52, 0.28), 0.20), flake=((0.20, 0.14, 0.09), 0.0))
    trample = lambda x, y: np.clip(0.8 * np.exp(-(((x / 7.0) ** 2) + ((y - 9.0) / 11.0) ** 2)), 0, 1)
    base_stage()
    place_tower('red', 5, 'intact', 0, 0)
    for p in ARCHER_POSTS:
        place_archer_post(*p)
    # zaman: 0-1.7 sn arası ağır çekim, sonra hız rampası (okçunun yayından kopan ok)
    E = Episode([(0, 0), (S(1.0), S(0.2)), (S(1.689), S(1.689)), (S(40), S(40))])
    rng = E.rng
    E.load('soldier_red', ['run', 'attack', 'cheer', 'idle', 'block', 'walk', 'death'])
    E.load('knight_red', ['run', 'attack', 'cheer', 'idle', 'death'])
    E.load('soldier_blue', ['run', 'attack', 'idle', 'block', 'death', 'walk'])
    E.load('knight_blue', ['run', 'attack', 'idle', 'death'])
    E.load('archer_red', ['attack', 'idle'])
    HERO = Vector((-0.55, 3.6, 0.0))
    hero = E.unit('knight_red', Script(HERO.x, HERO.y, 0.0, [LOOP(-400, 'idle', 46, 0.2), LOOP(S(28.6), 'cheer', 24)]), 1.06)
    E.keep.append(hero)
    wy = put_wyvern(E, 1.0)
    IMP = Vector((0.0, 15.8, 0.0))
    # ---- okçular (kulede): ilk ok + ateş oklarının atıldığı yerler
    for (px, py) in ARCHER_POSTS:
        for dx in (-0.3, 0.3):
            E.unit('archer_red', Script(px + dx, py + .18, 0.0, [LOOP(-400, 'idle', 44, rng.random())], z=POST_Z))
    # ---- kızıl savunma hattı (geri çekilme 4.13 → 10.5 sn, sonra karşı taarruz 28.4 sn)
    red = []
    for row in range(3):
        n = 9 if row == 0 else 8
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.88 + rng.uniform(-.08, .08)
            y1 = 8.0 - row * 1.05
            v = 5.2 / (S(10.5) - S(4.13)) * beats.UPS
            ph = rng.random()
            spread = -math.atan2(x * 0.35, 1.0)
            tg = S(28.5 + rng.uniform(0, 0.4) + 0.06 * row)
            seg = [LOOP(-400, 'block', 44, ph, yaw=0.0), WALK_(S(4.13), v, 0.0, back=True, dir=math.pi, yaw=0.0),
                   LOOP(S(10.5), 'block', 44, ph, yaw=0.0), RUNS(tg, 2.6, rng.random(), yaw=0.0, dir=spread),
                   LOOP(tg + S(3.1), 'attack', 22, rng.random(), yaw=0.0), LOOP(S(34.6), 'cheer', 24, rng.random(), yaw=0.0)]
            b = Script(x, y1 + 5.2, 0.0, seg)
            red.append(b)
            (E.unit if row == 0 else E.mob)('soldier_red', b, rng.uniform(.97, 1.04))
    # ---- mavi ordu: çağlayarak gelir, hattı çevreler; 27.34'te şok dalgası vurur
    def blast_delay(x, y):
        return math.hypot(x - IMP.x, y - IMP.y) / 18.0

    def blue(i, x, y, face, t_arr, name, full, kind='ring'):
        v = rng.uniform(2.9, 3.4)
        dist = v * rng.uniform(4.0, 6.0)
        head = face                                         # koşu yönü = bakış yönü
        sx, sy = x + math.sin(head) * dist, y - math.cos(head) * dist
        t0 = t_arr - dist / v * beats.UPS
        hit = S(W_STRIKE + blast_delay(x, y))
        near = blast_delay(x, y) < 0.50
        dx, dy = x - IMP.x, (y - IMP.y) * 0.35
        dd = math.atan2(-dx, dy) if abs(dx) + abs(dy) > 0.01 else math.pi
        seg = [LOOP(-400, 'idle', 46, rng.random(), yaw=head), RUNS(t0, v, rng.random(), yaw=head, dir=head),
               LOOP(t_arr, 'attack' if kind == 'ring' else 'idle', 22 if kind == 'ring' else 46, rng.random(), yaw=head)]
        hops = []
        if kind == 'fear':                                  # yolu açılan arka sıra: wyvern'i görünce yana kaçar
            side = 1 if x >= 0 else -1
            seg += [RUNS(S(24.3 + rng.uniform(0, .8)), 3.6, rng.random(), yaw=-side * 1.5, dir=-side * 1.5)]
        elif near:
            seg += DIE(hit, 3.4, dd, 18, 28)
            hops = [(hit, hit + 20, rng.uniform(0.5, 1.1))]
        else:
            seg += [RUNS(hit + S(0.2 + rng.uniform(0, .5)), rng.uniform(3.8, 4.6), rng.random(), yaw=0.0, dir=0.0)]
        b = Script(sx, sy, head, seg, hops=hops)
        (E.unit if full else E.mob)(name, b, rng.uniform(.97, 1.05))
        return b
    n = 0
    for i in range(10):                                     # ön hat: kalkan duvarıyla temas
        x = (i - 4.5) * 0.9
        blue(n, x, 9.4 + rng.uniform(-.1, .1), math.pi, S(7.2 + 0.1 * i), 'soldier_blue', True); n += 1
    for k in range(5):                                      # kanat çevirme: çember daralır (14-18 sn)
        for sg in (-1, 1):
            blue(n, sg * (4.6 + 0.2 * k), 8.4 - 1.3 * k, math.pi / 2 * sg, S(13.5 + 1.1 * k), 'soldier_blue', True); n += 1
    for r in range(4):                                      # ikinci-dördüncü sıralar
        for i in range(12):
            x = (i - 5.5) * 0.95 + rng.uniform(-.2, .2) + (r % 2) * .45
            y = 10.6 + r * 1.35 + rng.uniform(-.2, .2)
            nm = 'knight_blue' if (i + r) % 5 == 0 else 'soldier_blue'
            blue(n, x, y, math.pi, S(8.5 + 0.5 * r + rng.uniform(0, 1.2)), nm, False, 'ring'); n += 1
    for k in range(34):                                     # iniş yolundaki askerler wyvern'den kaçar, uzaktakiler arkada durur
        x = rng.uniform(-9, 9)
        y = rng.uniform(15.5, 27)
        kind = 'fear' if abs(x) < 3.2 and y < 21 else 'ring'
        blue(n, x, y, math.pi, S(6.5 + rng.uniform(0, 3)), 'soldier_blue' if k % 3 else 'knight_blue', False, 'fear' if kind == 'fear' else 'idle'); n += 1
    # ilk ok hedefi: kamera oku takip eder, ok bu askere saplanır
    victim = Script(1.5, 24.0, math.pi, [LOOP(-400, 'idle', 46, .1)] + DIE(S(4.133), 2.0, 0.6, 18, 28))
    E.unit('knight_blue', victim, 1.05)
    A1 = E.arrow(V3(3.2, 1.7, 2.45), V3(1.5, 24.0, 1.3), S(0.6), S(4.133), rise=1.2, scale=1.7)
    # kuleden ateş okları (10.5 - 14.6 sn): kule + balista yağmuru
    for k in range(26):
        tt = 10.5 + k * 0.155
        px = rng.choice((-2.7, 2.7))
        tgt = V3(rng.uniform(-6, 6), rng.uniform(10, 20), 1.0)
        E.arrow(V3(px, 1.6, 2.5), tgt, S(tt), S(tt + 0.85), rise=1.6, scale=1.5, fire=True)
    for k in range(10):                                     # son çaresizlik: arka kuleden oklar
        tt = 15.0 + k * 0.28
        E.arrow(V3(-2.7, 1.6, 2.5), V3(rng.uniform(-5, 5), rng.uniform(8, 14), 1.0), S(tt), S(tt + 0.7), rise=1.1, scale=1.5, fire=True)
    # ---- iniş: toz şok dalgası + saçılan topraklar + kanat rüzgârı tozu
    t0 = S(W_STRIKE)
    E.burst('dust', (0, 15.8, 0.5), t0, 90, 80, 3.4, 0.55, 10.0, 0.22)
    E.burst('dust', (0, 16.2, 0.6), t0 + 2, 50, 110, 5.2, 0.5, 3.6, 0.9)
    E.burst('dust', (0, 14.5, 0.5), t0 + 5, 40, 90, 4.2, 0.45, 7.0, 0.3)
    E.puffs('dust', lambda t: Vector((HR(t) * 7.6 - 3.8, wy_path(t / beats.UPS)[1] - 0.4, 0.0)), 1.3, 46, 2.3, 0.50, (S(27.2), S(29.2)), rise=0.02, spread=0.5)
    E.puffs('dust', lambda t: Vector((wy_path(t / beats.UPS)[0], wy_path(t / beats.UPS)[1], 0.0)), 2.0, 40, 1.5, 0.28, (S(24.0), S(27.2)), rise=0.012, spread=3.0)
    E.puffs('dust', lambda t: Vector((HR(t) * 6 - 3, 19.8, 0.0)), 3.0, 50, 2.0, 0.30, (S(29.2), S(34.0)), rise=0.012, spread=3.0)
    fl_me = E.fl_me
    for k in range(70):                                     # toprak parçaları
        r = random.Random(900 + k)
        ang = r.uniform(0, 6.28)
        sp = r.uniform(3.0, 11.0)
        v0 = Vector((math.cos(ang) * sp, math.sin(ang) * sp * 0.9, r.uniform(3.5, 9.0)))
        sz = r.uniform(0.07, 0.24)
        st0 = t0 + r.uniform(0, 4)

        def cfn(u, v0=v0, st0=st0):
            a = min(max(E.T(u) - st0, 0.0), 120) / beats.UPS
            p = Vector((0, 15.8 + r.uniform(0, 0), 0.4)) + v0 * a + GRAV * (0.5 * a * a)
            p.z = max(p.z, 0.05)
            return p, Quaternion()
        E.mover(fl_me, cfn, lambda u, sz=sz, st0=st0: (E.T(u) >= st0, sz, 1.0))
    E.weather(90, (0.2, -0.3, -0.12), 0.012, (8, 8, 4), .5)
    # ---- ritim: şarkının güçlü vuruşlarında kamera sarsıntısı
    E.shakes = [(S(t), a) for t, a in ((17.618, .03), (23.104, .045), (24.514, .035), (25.577, .03), (26.633, .04), (27.341, .10), (28.264, .03),
                                       (29.658, .025), (30.43, .035), (34.226, .03), (37.222, .04))]
    zz = lambda x, y, h: V3(x, y, z_at(x, y) + h)
    hp = lambda u: wy(E.T(u) / beats.UPS)
    A1p = lambda u: A1(u)
    wyv = lambda u: Vector(wy(E.T(u) / beats.UPS))

    def arrow_cam(w, u):
        l, q = A1(min(u, S(4.1)))
        return l + q @ V3(0.15, -1.7, 0.35), l + q @ V3(0, 9.0, -0.4), 17

    def macro(w, u):
        l, q = A1(u)
        return l + V3(0.55, -0.35, 0.18) + q @ V3(0, 0.3, 0), l + q @ V3(0, 0.2, 0), 70
    c = V3(0, 6.5, 1.2)
    sec = lambda a: S(a)
    cuts = [(0.0, 1.689, macro), (1.689, 4.133, arrow_cam),
            (4.133, 7.866, lambda w, u: (V3(-9 + 4 * w, 24 - 6 * w, .9), V3(0, 22 - 4 * w, 1.3), 24)),
            (7.866, 10.495, lambda w, u: (V3(5.8 - .8 * w, 12.5 - 1.0 * w, 1.05), V3(0, 7.0, 1.15), 28)),
            (10.495, 14.623, lambda w, u: (V3(-4.5 + 2.5 * w, -4.0, 3.4 + .6 * w), V3(0, 12 + 3 * w, 2.0), 22)),
            (14.623, 17.618, lambda w, u: (V3(5, 2, 9).lerp(V3(0.5, 16.5, 1.7), w ** 1.5), V3(0, 18 + 0 * w, 1.0).lerp(V3(0, 22, 1.4), w), 17)),
            (17.618, 19.795, lambda w, u: (orb((0, 6.5), 4.6 - 1.2 * w, 200 + 130 * sm(w), 1.5 + .2 * w), c + V3(0, 0, .15 * w), 22)),
            (19.795, 23.104, lambda w, u: (hero_at(u) + V3(1.2 - .65 * w, -2.0 + .9 * w, 1.55 - .1 * w), hero_at(u) + V3(0, 3.0, 1.5 + 6.5 * sm(w ** 2.2)), 28 - 6 * w)),
            (23.104, 26.633, lambda w, u: (V3(HERO.x + .55, HERO.y - .95, 1.65), wyv(u) + V3(0, 0, -.3), 19)),
            (26.633, 27.341, lambda w, u: (V3(-3.8, 8.3, .55), V3(0, 14.8, 1.6), 22)),
            (27.341, 30.43, lambda w, u: (V3(-1.6, 6.0 + 1.0 * w, 1.25), V3(0, 16.0, 2.3), 17 + 6 * w)),
            (30.43, 32.99, lambda w, u: (V3(-.6 + .3 * w, 6.6, 1.6), V3(0, 19, 2.2 + .5 * w), 30)),
            (32.99, 34.226, lambda w, u: (V3(1.0, 11.5 + 3 * w, .85), V3(0, 5.0, 1.2), 20)),
            (34.226, 37.222, lambda w, u: (orb((0, 18), 12.0 - 2 * w, 205 + 50 * sm(w), 2.4 + .6 * w), V3(0, 18.3, 2.3), 24)),
            (37.222, 40.0, lambda w, u: (V3(-1.5, 0.0, 3.0).lerp(V3(0, -11, 52), sm(w ** 0.9)), V3(0, 10 + 4 * w, 0.2 + 1.0 * (1 - w)), 22 + 4 * w))]
    hero_at = lambda u: Vector((HERO.x, HERO.y, 0.0))
    E.shots([(sec(a), sec(b), fn) for a, b, fn in cuts])
    return E


EPISODES[5] = ep_wyvern
