# Savaş alanı: oyunun kuleleri, çamları ve dağları + zemin, çim, gün batımı ışığı, Mist Pass atmosferi.
# Hacimsel sis (Principled Volume) KULLANILMAZ: denoiser titremesi ve kare süresi yüzünden.

ARCHER_POSTS = [(-2.7, 1.5), (2.7, 1.5)]
POST_SCALE = 1.55
POST_Z = 1.52 * POST_SCALE
SUN_DIR = Vector((0.42, 1.0, 0.36)).normalized()     # güneşe doğru: mavi ordunun arkasından ters ışık
HAZE = (0.95, 0.60, 0.40)
# Hava ve mevsim: hikâye bölümleri (episodes.py) sahneyi kurmadan önce THEME.update(...) ile değiştirir
THEME = dict(
    grass=((0.055, 0.085, 0.024), (0.13, 0.16, 0.05)), dirt=((0.085, 0.055, 0.034), (0.21, 0.145, 0.092)),
    blade=(0.075, 0.115, 0.028), dry=(0.30, 0.23, 0.09), season='spring', blade_h=1.0,
    sun=(5.2, 1.6, (1.0, 0.66, 0.38)), rim=(1.5, (0.55, 0.74, 1.0)), fill=(0.75, (0.80, 0.86, 1.0)),
    sky=((1.0, 0.43, 0.20), (0.56, 0.33, 0.38), (0.15, 0.22, 0.42), (0.055, 0.12, 0.30)), cloud=((1.0, 0.56, 0.36), 0.48),
    halo=((0.9, 0.42, 0.14), (4.0, 2.6, 1.3)), world=0.62, mist=0.40, pines=150,
    pine_ok=lambda x, y: abs(x) >= 13.5, grass_ok=lambda x, y: math.hypot(x, y - 9) <= 27 or (abs(x) < 13.5 and -34 < y < 46))


def _adopt(coll, pivot):
    """MIRROR'a bağlı tüm parçaları yeni eksene taşır."""
    for o in coll.all_objects:
        if o is not pivot and (o.parent is MIRROR or o.parent is None):
            o.parent = pivot


def place_tower(team, level, state, x, y, yaw=0.0):
    coll = new_coll(f'tw_{team}_{state}')
    build_tower(coll, team, level, state)
    tower_backfill(coll, team, level)
    pivot = empty('tw_pivot', coll)
    pivot.parent = None
    off = empty('tw_off', coll, (-7.0, -7.0, 0.0), pivot)
    for o in list(coll.all_objects):
        if o not in (pivot, off) and o.parent is MIRROR:
            o.parent = off
    pivot.location = (x, y, z_at(x, y) - (0.1 if z_at(x, y) > 0 else 0))
    pivot.rotation_euler.z = yaw
    return coll


def tower_backfill(coll, team, level):
    """Oyun kulesi yalnız kameranın gördüğü iki yüzde ayrıntılı. 360° dönüş için arka iki yüze de çatkı, pencere, sancak ekler."""
    tc = TEAM[team]
    mb = MB()
    X, Y, hw, SH = 7.0, 7.0, 0.85, 1.0
    Hs = 1.3 + 0.24 * (level - 1)
    W = hw + 0.1
    wood = (0.24, 0.14, 0.07)
    z = Hs + 0.14
    for s in range(2 if level >= 4 else 1):
        for n_, ea_, O in ((Vector((0, -1, 0)), Vector((-1, 0, 0)), Vector((X, Y - W, 0))),
                           (Vector((-1, 0, 0)), Vector((0, 1, 0)), Vector((X - W, Y, 0)))):
            at = lambda u, zz: O + ea_ * u + Vector((0, 0, zz))
            for u in (-W + 0.045, 0.0, W - 0.045):
                mb.beam(at(u, z), at(u, z + SH), 0.09, 0.03, n_, wood, 'wood')
            for zz in (z + 0.045, z + SH - 0.045):
                mb.beam(at(-W, zz), at(W, zz), 0.09, 0.03, n_, wood, 'woodh')
            for sg in (-1, 1):
                mb.beam(at(sg * (W - 0.09), z + 0.09), at(sg * (W - 0.32), z + SH - 0.09), 0.07, 0.028, n_, wood, 'wood')
                mb.beam(at(sg * 0.05, z + 0.09), at(sg * 0.26, z + SH - 0.09), 0.07, 0.028, n_, wood, 'wood')
                timber_window(mb, at(sg * 0.47, z + SH * 0.54) + n_ * 0.01, ea_, n_, 0.2, 0.34, tc['paint'])
        z += SH + 0.08
    # arka kalkan duvarı çatkısı
    zTop, n_ = z, Vector((0, -1, 0))
    O = Vector((X, Y - W, 0))
    rx, rh = W + 0.32, 1.35
    top = zTop + 0.07 - rh * (1 - W / rx) + rh - 0.1
    mb.beam(O + Vector((0, 0, zTop)), O + Vector((0, 0, top)), 0.09, 0.03, n_, wood, 'wood')
    for sg in (-1, 1):
        mb.beam(O + Vector((sg * W * 0.55, 0, zTop + 0.05)), O + Vector((sg * 0.06, 0, top - 0.28)), 0.07, 0.03, n_, wood, 'wood')
        timber_window(mb, O + Vector((sg * 0.3, -0.01, zTop + 0.3)), Vector((-1, 0, 0)), n_, 0.13, 0.2, tc['paint'])
    # sancaklar + taş gövde kalkanları
    bpts = [(-0.17, 0), (0.17, 0), (0.17, -0.85), (0.0, -0.7), (-0.17, -0.85)]
    bt = Hs + 0.14 + SH - 0.1
    for n_, ea_, O in ((Vector((0, -1, 0)), (-1, 0, 0), (X, Y - W - 0.045, bt)), (Vector((-1, 0, 0)), (0, 1, 0), (X - W - 0.045, Y, bt))):
        mb.prism(bpts, O, ea_, (0, 0, 1), n_, -0.006, 0.006, tc['cloth'], 'cloth')
        c = Vector(O) + Vector((0, 0, -0.36))
        mb.cyl(c, c + n_ * 0.012, 0.085, None, 20, (0.85, 0.65, 0.22), 'gold')
    for n_, ea_, base in (((0, -1, 0), (-1, 0, 0), Vector((X, Y - hw - 0.012, 1.25))), ((-1, 0, 0), (0, 1, 0), Vector((X - hw - 0.012, Y, 1.25)))):
        for sg in (-1, 1):
            nordic_shield(mb, base + Vector(ea_) * (sg * 0.45), ea_, n_, 0.16, tc)
    mb.build(f'backfill_{team}', coll, bevel=0.008)


def place_archer_post(x, y, team='red'):
    coll = new_coll('post')
    mb = MB()
    g = globals()
    keep = g['archer']
    g['archer'] = lambda *a, **k: None          # sabit okçu figürü yerine hareketli okçu birliği konur
    try:
        tower_archer(mb, team, random.Random(int(x * 10) + 77))
    finally:
        g['archer'] = keep
    ob = mb.build('archer_post', coll, bevel=0.006)
    ob.parent = None
    ob.location, ob.scale = (x, y, 0), (POST_SCALE,) * 3
    return coll


def mat_battlefield():
    """Çim → çiğnenmiş toprak geçişli savaş alanı."""
    m = bpy.data.materials.new('battlefield')
    m.use_nodes = True
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    pos = geo.outputs['Position']
    big, mid, fine = noise(nt, pos, 0.35, 5), noise(nt, pos, 2.2, 8), noise(nt, pos, 16.0, 8)
    dirt = mix_color(nt, maprange(nt, fine, 0, 1), *THEME['dirt'])
    grass = mix_color(nt, maprange(nt, mid, 0, 1), *THEME['grass'])
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(vc.outputs['Color'], sep.inputs[0])
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'ADD'
    nt.links.new(sep.outputs[0], add.inputs[0])
    nt.links.new(maprange(nt, mid, -0.5, 0.5), add.inputs[1])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.interpolation_type = 'SMOOTHSTEP'
    nt.links.new(add.outputs[0], mr.inputs['Value'])
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.38, 0.62
    nt.links.new(mix_color(nt, mr.outputs['Result'], grass, dirt), bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.92
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.55
    set_in(bp, 'Distance', 0.05)
    nt.links.new(fine, bp.inputs['Height'])
    nt.links.new(bp.outputs['Normal'], bs.inputs['Normal'])
    return m


def trample(x, y):
    """0 = çim, 1 = çiğnenmiş toprak (çarpışma hattı, kale önü yolu, süvari şeritleri)."""
    a = np.exp(-((y - 9.5) / 4.2) ** 2 - (x / 8.0) ** 2)
    b = 0.85 * np.exp(-(x / 1.5) ** 2) * (y > 0.5) * (y < 22)
    c = 0.75 * np.exp(-((np.abs(x) - 8.8) / 1.1) ** 2)
    d = 0.7 * np.exp(-((x ** 2 + y ** 2) / 9.0))
    return np.clip(np.maximum.reduce([a, b, c, d]), 0, 1)


def relief(x, y):
    r = np.sqrt(x ** 2 + (y - 9) ** 2)
    k = np.clip((r - 24) / 22, 0, 1) ** 1.5
    return k * (2.2 + 1.5 * np.sin(x * 0.17 + 1) * np.cos(y * 0.13) + 0.8 * np.sin(x * 0.41 + y * 0.3))


def build_ground(coll):
    n, half = 220, 80.0
    g = np.linspace(-1, 1, n)
    g = np.sign(g) * np.abs(g) ** 1.6 * half
    gx, gy = np.meshgrid(g, g + 9, indexing='ij')
    v = np.stack([gx, gy, relief(gx, gy)], -1).reshape(-1, 3)
    ix = np.arange(n * n).reshape(n, n)
    q = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('ground')
    me.from_pydata(v.tolist(), [], q.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(q))
    tr = trample(v[:, 0], v[:, 1])
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.stack([tr, tr, tr, np.ones_like(tr)], -1).astype(np.float32).ravel())
    me.materials.append(mat_battlefield())
    coll.objects.link(bpy.data.objects.new('ground', me))


def grass_tile(name, coll, blades, size, hmin, hmax, seed):
    r = np.random.default_rng(seed)
    p = np.clip(r.normal(0, size * 0.42, (blades, 2)), -size * 1.1, size * 1.1)     # yumuşak kenar: karo sınırı görünmez
    h = r.uniform(hmin, hmax, blades) * (0.6 + 0.4 * np.sin(p[:, 0] * 5 + seed) * np.cos(p[:, 1] * 4))
    h = (np.abs(h) + 0.02) * THEME['blade_h']
    a = r.uniform(0, 2 * np.pi, blades)
    w = r.uniform(0.004, 0.009, blades)
    bend = r.uniform(0.2, 0.7, blades) * h
    side = np.stack([np.cos(a), np.sin(a)], -1) * w[:, None]
    lean = np.stack([-np.sin(a), np.cos(a)], -1) * bend[:, None]
    z0 = np.zeros(blades) - 0.01
    mid = p + lean * 0.35
    V = np.stack([np.c_[p - side, z0], np.c_[p + side, z0], np.c_[mid + side * 0.7, h * 0.6],
                  np.c_[p - side, z0], np.c_[mid + side * 0.7, h * 0.6], np.c_[mid - side * 0.7, h * 0.6],
                  np.c_[mid - side * 0.7, h * 0.6], np.c_[mid + side * 0.7, h * 0.6], np.c_[p + lean, h]], 1).reshape(-1, 3)
    base = np.array(THEME['blade']) * r.uniform(0.7, 1.3, (blades, 1))
    dry = r.random(blades) < 0.22
    base[dry] = np.array(THEME['dry']) * r.uniform(0.7, 1.15, (dry.sum(), 1))
    tip = base * 1.9
    C = np.stack([base * .5, base * .5, base * 1.2, base * .5, base * 1.2, base * 1.2, base * 1.2, base * 1.2, tip], 1).reshape(-1, 3)
    ob = raw_mesh(name, coll, V, blades * 3, 3, 'grass', np.c_[C, np.ones(len(C))])
    ob.parent = None
    me = ob.data
    bpy.data.objects.remove(ob)
    return me


def build_grass(coll):
    size = 1.5
    dens = [[grass_tile(f'g{d}_{k}', coll, b, size, *hh, seed=d * 10 + k) for k in range(3)]
            for d, (b, hh) in enumerate((((2600), (0.07, 0.20)), ((1100), (0.05, 0.14)), ((260), (0.04, 0.10))))]
    rng = random.Random(3)
    cnt = 0
    for i in range(-18, 19):
        for j in range(-24, 34):
            x, y = i * size, j * size
            if not THEME['grass_ok'](x, y):
                continue
            t = float(trample(np.array([x]), np.array([y]))[0])
            lv = 0 if t < 0.2 else 1 if t < 0.5 else 2
            if abs(x) < 1.0 and abs(y) < 1.0:
                continue
            o = bpy.data.objects.new('grass', dens[lv][rng.randrange(3)])
            x, y = x + rng.uniform(-.3, .3), y + rng.uniform(-.3, .3)
            o.location = (x, y, float(relief(np.array([x]), np.array([y]))[0]))
            o.rotation_euler.z = rng.uniform(0, 6.28)
            coll.objects.link(o)
            cnt += 1
    print('GRASS', cnt, 'karo')


def build_surroundings(coll):
    rng = random.Random(21)
    z = lambda x, y: float(relief(np.array([x]), np.array([y]))[0]) - 0.05
    # oyunun çamları (birkaç mesh, çok kopya)
    pines = []
    for k in range(4):
        mb = MB()
        nordic_pine(mb, 0, 0, 0, 1.0, random.Random(40 + k), season=THEME['season'])
        ob = mb.build(f'pine{k}', coll)
        pines.append(ob.data)
        bpy.data.objects.remove(ob)
    n = 0
    while n < THEME['pines']:
        a, r = rng.uniform(0, 2 * math.pi), rng.uniform(15.5, 38)
        x, y = math.cos(a) * r, 9 + math.sin(a) * r * 1.1
        if not THEME['pine_ok'](x, y):
            continue
        o = bpy.data.objects.new('pine', pines[n % 4])
        o.location, o.rotation_euler.z = (x, y, z(x, y)), rng.uniform(0, 6.28)
        o.scale = (rng.uniform(1.7, 3.1),) * 3
        coll.objects.link(o)
        n += 1
    # ufuk: oyunun dağları
    for k in range(13):
        a = k / 13 * 2 * math.pi + 0.2
        r = THEME.get('mount_r', 56) + rng.uniform(-5, 7)
        mb = MB()
        nordic_mountain(mb, 0, 0, 0, 1.6, 1.5, random.Random(60 + k), snow=True)
        ob = mb.build(f'mount{k}', coll)
        ob.parent = None
        ob.location = (math.cos(a) * r, 9 + math.sin(a) * r, -1.0)
        ob.scale = (rng.uniform(7, 10), rng.uniform(7, 10), rng.uniform(6, 10))
        ob.rotation_euler.z = rng.uniform(0, 6)
    # kale önü çitleri ve sahadaki kayalar
    mb = MB()
    for _ in range(16):
        x, y = rng.uniform(-12, 12), rng.uniform(-3, 22)
        if abs(x) > 10.6 and math.hypot(x - TOWER2[0], y - TOWER2[1]) > 3:
            nordic_boulder(mb, x, y, 0.0, rng.uniform(0.3, 0.8), rng)
    ob = mb.build('field_props', coll, bevel=0.006)
    ob.parent = None


def build_light():
    for n in ('Sun', 'SceneRim', 'catcher', 'Cam'):
        o = bpy.data.objects.get(n)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)
    add_sun('TrSun', SUN_DIR, *THEME['sun'])
    add_sun('TrRim', (-0.75, 0.75, 0.55), THEME['rim'][0], 8, THEME['rim'][1], shadow=False)     # soğuk kontur: iki orduyu zeminden ayırır
    add_sun('TrFill', (0.3, -1.0, 0.9), THEME['fill'][0], 30, THEME['fill'][1], shadow=False)     # kamera tarafı dolgusu
    nt = sc.world.node_tree
    nt.nodes.clear()
    out, bg = nt.nodes.new('ShaderNodeOutputWorld'), nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(sep.outputs['Z'], ramp.inputs[0])
    cr = ramp.color_ramp
    cr.elements[0].position, cr.elements[0].color = 0.0, (*HAZE, 1)
    cr.elements[1].position, cr.elements[1].color = 0.75, (*THEME['sky'][3], 1)
    for p, c in zip((0.09, 0.24, 0.45), THEME['sky']):
        e = cr.elements.new(p)
        e.color = (*c, 1)
    dot = nt.nodes.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    nt.links.new(tc.outputs['Generated'], dot.inputs[0])
    dot.inputs[1].default_value = SUN_DIR
    cl = nt.nodes.new('ShaderNodeMath')
    cl.operation = 'MAXIMUM'
    cl.inputs[1].default_value = 0.0
    nt.links.new(dot.outputs['Value'], cl.inputs[0])
    col = ramp.outputs['Color']
    # yatay bulut şeritleri (gürültü dünyaya bağlı: kareler arası titremez)
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.6, 1.6, 7.5)
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector'])
    cf = nt.nodes.new('ShaderNodeMapRange')
    cf.interpolation_type = 'SMOOTHSTEP'
    nt.links.new(noise(nt, mp.outputs['Vector'], 2.0, 8, 0.6), cf.inputs['Value'])
    cf.inputs['From Min'].default_value, cf.inputs['From Max'].default_value = THEME['cloud'][1], THEME['cloud'][1] + 0.26
    cf.inputs['To Max'].default_value = 0.75
    col = mix_color(nt, cf.outputs['Result'], col, THEME['cloud'][0])
    for power, tint in zip((10.0, 260.0), THEME['halo']):
        pw = nt.nodes.new('ShaderNodeMath')
        pw.operation = 'POWER'
        pw.inputs[1].default_value = power
        nt.links.new(cl.outputs[0], pw.inputs[0])
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type, mx.blend_type = 'RGBA', 'ADD'
        mx.clamp_factor = True
        nt.links.new(pw.outputs[0], sock(mx, 'Factor', typ='VALUE'))
        nt.links.new(col, sock(mx, 'A', typ='RGBA'))
        sock(mx, 'B', typ='RGBA').default_value = (*tint, 1)
        col = sock(mx, 'Result', 'outputs', 'RGBA')
    nt.links.new(col, bg.inputs[0])
    bg.inputs[1].default_value = THEME['world']
    nt.links.new(bg.outputs[0], out.inputs['Surface'])


def build_compositor():
    """Mist Pass atmosferi + Fog Glow parlaması."""
    vl = bpy.context.view_layer
    vl.use_pass_mist = True
    ms = sc.world.mist_settings
    ms.start, ms.depth, ms.falloff = 12.0, 95.0, 'LINEAR'
    tree = bpy.data.node_groups.new('TrailerComp', 'CompositorNodeTree')
    sc.compositing_node_group = tree
    sc.render.use_compositing = True
    rl, go = tree.nodes.new('CompositorNodeRLayers'), tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    pw = tree.nodes.new('ShaderNodeMath')
    pw.operation, pw.inputs[1].default_value = 'POWER', 1.15
    tree.links.new(rl.outputs['Mist'], pw.inputs[0])
    ml = tree.nodes.new('ShaderNodeMath')
    ml.operation, ml.inputs[1].default_value = 'MULTIPLY', THEME['mist']
    tree.links.new(pw.outputs[0], ml.inputs[0])
    mx = tree.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    tree.links.new(ml.outputs[0], sock(mx, 'Factor', typ='VALUE'))
    tree.links.new(rl.outputs['Image'], sock(mx, 'A', typ='RGBA'))
    sock(mx, 'B', typ='RGBA').default_value = (HAZE[0] * 0.62, HAZE[1] * 0.62, HAZE[2] * 0.66, 1)
    last = sock(mx, 'Result', 'outputs', 'RGBA')
    gl = tree.nodes.new('CompositorNodeGlare')
    for k, v in (('Type', 'Fog Glow'), ('Quality', 'High'), ('Threshold', 1.1), ('Strength', 0.35), ('Size', 0.55)):
        try:
            gl.inputs[k].default_value = v
        except Exception as e:
            print('glare', k, e)
    # bulutun tam ortası: ekranı kaplayan yumuşak beyazlık (SWAP karesindeki sahne değişimini örter)
    global WHITE
    wm = tree.nodes.new('ShaderNodeMix')
    wm.data_type = 'RGBA'
    WHITE = sock(wm, 'Factor', typ='VALUE')
    WHITE.default_value = 0.0
    tree.links.new(last, sock(wm, 'A', typ='RGBA'))
    sock(wm, 'B', typ='RGBA').default_value = (0.80, 0.58, 0.47, 1)
    last = sock(wm, 'Result', 'outputs', 'RGBA')
    tree.links.new(last, gl.inputs['Image'])
    tree.links.new(gl.outputs['Image'], go.inputs[0])


def build_stage():
    MIRROR.matrix_world = Matrix.Identity(4)        # fragmanda oyun aynalaması yok: sağ el sağda
    coll = new_coll('stage')
    build_light()
    build_ground(coll)
    build_grass(coll)
    build_surroundings(coll)
    place_tower('red', 5, 'intact', 0, 0)
    place_tower('blue', 4, 'damaged', -3.0, 41, math.pi)
    for p in ARCHER_POSTS:
        place_archer_post(*p)
