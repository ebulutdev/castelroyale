# Kule İttifakı — CYCLES OPTIX HAVA & KAR EFEKT ATLASI (build_assets.py tarafından exec edilir)
# Blender 5.3 Cycles OptiX ile tek 512×384 WebP atlasta 4 mevsimin tüm yumuşak parçacıklarını üretir:
#   • Satır 0 (4× 128×128): flake_0 (kristal), flake_1 (pamuksu kar topağı), flake_soft (flu), flake_bokeh (lens bokeh)
#   • Satır 1 (2× 256×128): wisp_0, wisp_1 (4D gürültülü hacimsel tipi kar sisi şeritleri — sert çizgi SIFIR!)
#   • Satır 2 (4× 128×128): rain_0 (yumuşak yağmur damlası), splash_0 (su halkası), leaf_0 (3B sonbahar yaprağı), pollen_0 (altın polen)
# Çıktılar: client/assets/fx/snow_atlas.webp, client/assets/fx/snow_atlas.json

SNOW_FX_DIR = os.path.join(OUT, 'fx')
SNOW_ATLAS_W = 512
SNOW_ATLAS_H = 384
SNOW_TILE = 128


def _make_soft_snow_mat(name, tint=(0.94, 0.98, 1.0), strength=1.22, edge_pow=1.7, noise_scale=5.5, noise_amt=0.35):
    """LayerWeight + 3D gürültüyle kenarı sıfıra eriyen, sert poligon çizgisi bırakmayan Cycles kar materyali."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    mixs = N.new('ShaderNodeMixShader')
    tr = N.new('ShaderNodeBsdfTransparent')
    em = N.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*tint, 1.0)
    em.inputs['Strength'].default_value = strength

    lw = N.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.42
    inv = N.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    Lk.new(lw.outputs['Facing'], inv.inputs[1])

    pw = N.new('ShaderNodeMath')
    pw.operation = 'POWER'
    Lk.new(inv.outputs['Value'], pw.inputs[0])
    pw.inputs[1].default_value = edge_pow

    dens = pw.outputs['Value']
    if noise_amt > 0.0:
        tc = N.new('ShaderNodeTexCoord')
        ns = N.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = noise_scale
        ns.inputs['Detail'].default_value = 5.0
        ns.inputs['Roughness'].default_value = 0.58
        Lk.new(tc.outputs['Object'], ns.inputs['Vector'])
        mr = N.new('ShaderNodeMapRange')
        mr.clamp = True
        mr.inputs['From Min'].default_value = 0.25
        mr.inputs['From Max'].default_value = 0.78
        mr.inputs['To Min'].default_value = max(0.15, 1.0 - noise_amt)
        mr.inputs['To Max'].default_value = 1.0
        Lk.new(ns.outputs['Fac'], mr.inputs['Value'])
        mul = N.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        Lk.new(dens, mul.inputs[0])
        Lk.new(mr.outputs['Result'], mul.inputs[1])
        dens = mul.outputs['Value']

    Lk.new(dens, mixs.inputs['Fac'])
    Lk.new(tr.outputs[0], mixs.inputs[1])
    Lk.new(em.outputs[0], mixs.inputs[2])
    Lk.new(mixs.outputs[0], out.inputs['Surface'])
    return m


def _make_wisp_mat(name, seed=0.0):
    """4D gürültülü hacimsel tipi kar dumanı şeridi: dört kenarda tamamen 0.0 alfaya sönümlenir (0 kare kenar)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    mixs = N.new('ShaderNodeMixShader')
    tr = N.new('ShaderNodeBsdfTransparent')
    em = N.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (0.86, 0.93, 1.0, 1.0)
    em.inputs['Strength'].default_value = 1.10

    tc = N.new('ShaderNodeTexCoord')
    sep = N.new('ShaderNodeSeparateXYZ')
    Lk.new(tc.outputs['Generated'], sep.inputs[0])

    # X ve Y merkez uzaklığı: eliptik yumuşak zarf (kenarlarda kesin 0)
    def axis_fade(sock_v):
        sub = N.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        Lk.new(sock_v, sub.inputs[0])
        sub.inputs[1].default_value = 0.5
        ab = N.new('ShaderNodeMath')
        ab.operation = 'ABSOLUTE'
        Lk.new(sub.outputs['Value'], ab.inputs[0])
        mp = N.new('ShaderNodeMapRange')
        mp.clamp = True
        mp.interpolation_type = 'SMOOTHSTEP'
        mp.inputs['From Min'].default_value = 0.04
        mp.inputs['From Max'].default_value = 0.47
        mp.inputs['To Min'].default_value = 1.0
        mp.inputs['To Max'].default_value = 0.0
        Lk.new(ab.outputs['Value'], mp.inputs['Value'])
        return mp.outputs['Result']

    fx = axis_fade(sep.outputs['X'])
    fy = axis_fade(sep.outputs['Y'])
    env = N.new('ShaderNodeMath')
    env.operation = 'MULTIPLY'
    Lk.new(fx, env.inputs[0])
    Lk.new(fy, env.inputs[1])

    # Rüzgâr yönünde uzatılmış çok ölçekli bulut gürültüsü
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Location'].default_value = (seed * 3.7, seed * 2.1, 0.0)
    mp.inputs['Scale'].default_value = (1.8, 4.6, 1.0)
    Lk.new(tc.outputs['Generated'], mp.inputs['Vector'])

    n1 = N.new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 2.6
    n1.inputs['Detail'].default_value = 6.0
    n1.inputs['Roughness'].default_value = 0.62
    Lk.new(mp.outputs['Vector'], n1.inputs['Vector'])

    nr = N.new('ShaderNodeMapRange')
    nr.clamp = True
    nr.interpolation_type = 'SMOOTHSTEP'
    nr.inputs['From Min'].default_value = 0.30
    nr.inputs['From Max'].default_value = 0.78
    nr.inputs['To Min'].default_value = 0.0
    nr.inputs['To Max'].default_value = 0.88
    Lk.new(n1.outputs['Fac'], nr.inputs['Value'])

    fac = N.new('ShaderNodeMath')
    fac.operation = 'MULTIPLY'
    Lk.new(env.outputs['Value'], fac.inputs[0])
    Lk.new(nr.outputs['Result'], fac.inputs[1])

    Lk.new(fac.outputs['Value'], mixs.inputs['Fac'])
    Lk.new(tr.outputs[0], mixs.inputs[1])
    Lk.new(em.outputs[0], mixs.inputs[2])
    Lk.new(mixs.outputs[0], out.inputs['Surface'])
    return m


def _render_fx_tile(coll, w, h, ortho_w, ortho_h, tmp_tag):
    """Tam şeffaf arka plan üzerinde ortografik +Z üstten Cycles FX hücresi renderlar."""
    cam = sc.camera
    cam.rotation_euler = (0.0, 0.0, 0.0)
    cam.location = (0.0, 0.0, 10.0)
    cam.data.ortho_scale = max(ortho_w, ortho_h)
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    show_only([coll], shadow=False)
    bpy.context.view_layer.update()
    fp = os.path.join(TMP, f'_snowfx_{tmp_tag}.png')
    sc.render.filepath = fp
    bpy.ops.render.render(write_still=True)
    px = _read_img_arr(fp)[::-1]  # üstten alta
    if os.path.exists(fp):
        os.remove(fp)
    return px


def _add_mesh_obj(name, coll, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def _build_crystal_flake(coll, mat_core, mat_halo):
    """6-kollu organik buz kristali + yumuşak buğu halesi."""
    bm = bmesh.new()
    # Yumuşak merkez çekirdek
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.14)
    for k in range(6):
        a = k * (math.pi / 3.0)
        ca, sa = math.cos(a), math.sin(a)
        # Ana kol boyunca hafif kalınlaşıp incelen yumuşak kar tanecikleri
        for t, r in ((0.22, 0.075), (0.42, 0.068), (0.62, 0.056), (0.78, 0.042)):
            res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
            for v in res['verts']:
                v.co += Vector((ca * t, sa * t, 0.0))
        # İki yan dalcık (±60°)
        for side in (-1, 1):
            ba = a + side * (math.pi / 3.0)
            bca, bsa = math.cos(ba), math.sin(ba)
            for base_t, off_t, r in ((0.38, 0.16, 0.046), (0.38, 0.28, 0.032), (0.58, 0.14, 0.036)):
                res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
                for v in res['verts']:
                    v.co += Vector((ca * base_t + bca * off_t, sa * base_t + bsa * off_t, 0.0))
    me = bpy.data.meshes.new('crystal_core')
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat_core)
    ob = bpy.data.objects.new('crystal_core', me)
    coll.objects.link(ob)

    # Arkada yumuşak kar buğusu
    bm2 = bmesh.new()
    bmesh.ops.create_icosphere(bm2, subdivisions=3, radius=0.82)
    me2 = bpy.data.meshes.new('crystal_halo')
    bm2.to_mesh(me2)
    bm2.free()
    me2.polygons.foreach_set('use_smooth', [True] * len(me2.polygons))
    me2.materials.append(mat_halo)
    ob2 = bpy.data.objects.new('crystal_halo', me2)
    ob2.location = (0.0, 0.0, -0.4)
    coll.objects.link(ob2)


def _build_fluffy_tuft(coll, mat_puff):
    """Lapa lapa yağan organik kümelenmiş kar topağı."""
    rng = random.Random(41)
    bm = bmesh.new()
    puffs = [
        (0.0, 0.0, 0.34), (0.24, 0.12, 0.25), (-0.22, 0.16, 0.24),
        (0.14, -0.24, 0.23), (-0.20, -0.18, 0.22), (0.02, 0.28, 0.19),
    ]
    for px, py, pr in puffs:
        res = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=pr)
        for v in res['verts']:
            v.co += Vector((px + rng.uniform(-0.02, 0.02), py + rng.uniform(-0.02, 0.02), 0.0))
    me = bpy.data.meshes.new('snow_tuft')
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat_puff)
    ob = bpy.data.objects.new('snow_tuft', me)
    coll.objects.link(ob)


def _build_bokeh_orb(coll, mat_orb, r=0.78):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
    me = bpy.data.meshes.new('bokeh_orb')
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat_orb)
    ob = bpy.data.objects.new('bokeh_orb', me)
    coll.objects.link(ob)


def _build_wisp_plane(coll, mat_wisp, tilt_deg=0.0):
    hw, hh = 1.92, 0.92
    ang = math.radians(tilt_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    verts = [(x * ca - y * sa, x * sa + y * ca, 0.0) for x, y in pts]
    _add_mesh_obj('wisp_plane', coll, verts, [(0, 1, 2, 3)], mat_wisp, smooth=False)


def _build_leaf_mesh(coll, mat_leaf):
    """3B hafif kıvrımlı kuzey sonbahar yaprağı (beyaz-nötr: GPU'da renk tint ile 4 tona boyanır!)."""
    verts = [
        (0.0, -0.78, 0.0),    # sap dibi
        (-0.26, -0.40, 0.06),
        (-0.52, -0.10, 0.10),
        (-0.42, 0.28, 0.07),
        (-0.18, 0.56, 0.03),
        (0.0, 0.80, -0.02),   # uç
        (0.18, 0.56, 0.03),
        (0.42, 0.28, 0.07),
        (0.52, -0.10, 0.10),
        (0.26, -0.40, 0.06),
        (0.0, 0.06, -0.04),   # orta damar çukuru
    ]
    faces = [(10, i, (i + 1) % 10) for i in range(10)]
    _add_mesh_obj('autumn_leaf', coll, verts, faces, mat_leaf, smooth=True)


def _make_procedural_rain_tile(size=128):
    """Yumuşak üstten-alta incelen, kenarsız yarı saydam yağmur çizgisi (GPU'da rüzgâr açısına döner)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    nx = (x + 0.5) / size * 2.0 - 1.0
    ny = (y + 0.5) / size * 2.0 - 1.0
    # İnce yumuşak çekirdek (x), üstten kuyruklu damla (y: +1 alt uç, -1 üst kuyruk)
    taper = np.clip((ny + 1.0) * 0.5, 0.0, 1.0)
    width = 0.055 + 0.085 * taper
    wx = np.exp(-((nx / width) ** 2) * 2.4)
    wy = np.clip((ny + 0.92) / 0.85, 0.0, 1.0) ** 1.6 * np.clip((0.94 - ny) / 0.16, 0.0, 1.0)
    a = np.clip(wx * wy * 0.92, 0.0, 1.0)
    R = np.full_like(a, 0.84)
    G = np.full_like(a, 0.93)
    B = np.full_like(a, 1.00)
    return np.stack([R, G, B, a], axis=-1)


def _make_procedural_splash_tile(size=128):
    """İzometrik eliptik yağmur sıçrama halkası (yumuşak Gauss kenarlı)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    nx = (x + 0.5) / size * 2.0 - 1.0
    ny = ((y + 0.5) / size * 2.0 - 1.0) / 0.50  # 2:1 izometrik elips
    r = np.sqrt(nx * nx + ny * ny)
    ring = np.exp(-((r - 0.72) / 0.105) ** 2)
    inner = np.exp(-((r - 0.36) / 0.09) ** 2) * 0.35
    a = np.clip((ring + inner) * np.clip((1.0 - r) / 0.12, 0.0, 1.0), 0.0, 1.0)
    R = np.full_like(a, 0.86)
    G = np.full_like(a, 0.94)
    B = np.full_like(a, 1.00)
    return np.stack([R, G, B, a], axis=-1)


def _make_procedural_bokeh_tile(size=128):
    """Optik alan derinlikli yumuşak lens bokeh kar tanesi (hafif parlak kenar halkası + ipeksi dış erime)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    nx = (x + 0.5) / size * 2.0 - 1.0
    ny = (y + 0.5) / size * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    core = np.exp(-(r * r) / 0.28) * 0.62
    rim = np.exp(-((r - 0.52) / 0.17) ** 2) * 0.36
    outer = np.clip((0.95 - r) / 0.25, 0.0, 1.0)
    outer = outer * outer * (3.0 - 2.0 * outer)
    a = np.clip((core + rim) * outer, 0.0, 1.0)
    R = np.full_like(a, 0.93)
    G = np.full_like(a, 0.97)
    B = np.full_like(a, 1.00)
    return np.stack([R, G, B, a], axis=-1)


def render_snow_fx(man):
    """Cycles OptiX ile tek 512×384 4-mevsim hava & yumuşak kar efekt atlası üretir."""
    os.makedirs(SNOW_FX_DIR, exist_ok=True)
    sun = bpy.data.objects['Sun']
    rim = bpy.data.objects.get('SceneRim')
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved_sun = sun.hide_render
    saved_rim = rim.hide_render if rim else None
    saved_bg = bg.default_value
    vs = sc.view_settings
    saved_vs = (vs.view_transform, vs.look, vs.exposure)
    sun.hide_render = True
    if rim:
        rim.hide_render = True
    bg.default_value = 0.0
    # AgX yerine Standard: saf kar beyazı ve parlak altın polen grileşmeden kristal parlaklığında çıkar!
    vs.view_transform = 'Standard'
    vs.look = 'None'
    vs.exposure = 0.0

    m_cryst = _make_soft_snow_mat('SnowCrystal', (0.96, 0.99, 1.0), 1.05, edge_pow=1.20, noise_scale=6.0, noise_amt=0.16)
    m_halo  = _make_soft_snow_mat('SnowHalo',    (0.92, 0.97, 1.0), 0.95, edge_pow=2.85, noise_scale=3.5, noise_amt=0.14)
    m_tuft  = _make_soft_snow_mat('SnowTuft',    (0.96, 0.99, 1.0), 1.04, edge_pow=1.65, noise_scale=5.0, noise_amt=0.28)
    m_soft  = _make_soft_snow_mat('SnowSoftOrb', (0.94, 0.98, 1.0), 1.02, edge_pow=2.35, noise_scale=3.0, noise_amt=0.18)
    m_wisp0 = _make_wisp_mat('SnowWisp0', seed=1.3)
    m_wisp1 = _make_wisp_mat('SnowWisp1', seed=4.7)
    m_leaf  = _make_soft_snow_mat('AutumnLeaf',  (0.98, 0.96, 0.92), 1.00, edge_pow=0.45, noise_scale=7.0, noise_amt=0.18)
    m_pol   = _make_soft_snow_mat('SummerPollen',(1.00, 0.94, 0.64), 1.08, edge_pow=2.45, noise_scale=3.0, noise_amt=0.0)

    sheet = np.zeros((SNOW_ATLAS_H, SNOW_ATLAS_W, 4), np.float32)
    frames = {}

    def put_tile(key, px, x, y):
        th, tw = px.shape[:2]
        sheet[y:y + th, x:x + tw] = px
        frames[key] = {
            'frame': {'x': x, 'y': y, 'w': tw, 'h': th},
            'rotated': False, 'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': tw, 'h': th},
            'sourceSize': {'w': tw, 'h': th},
        }

    # Satır 0: 4 farklı yumuşak kar tanesi / bokeh
    c0 = new_coll('sfx_crystal')
    _build_crystal_flake(c0, m_cryst, m_halo)
    put_tile('flake_0', _render_fx_tile(c0, 128, 128, 2.2, 2.2, 'f0'), 0, 0)
    drop_coll(c0)

    c1 = new_coll('sfx_tuft')
    _build_fluffy_tuft(c1, m_tuft)
    put_tile('flake_1', _render_fx_tile(c1, 128, 128, 1.6, 1.6, 'f1'), 128, 0)
    drop_coll(c1)

    c2 = new_coll('sfx_soft')
    _build_bokeh_orb(c2, m_soft, 0.78)
    put_tile('flake_soft', _render_fx_tile(c2, 128, 128, 2.0, 2.0, 'f2'), 256, 0)
    drop_coll(c2)

    put_tile('flake_bokeh', _make_procedural_bokeh_tile(128), 384, 0)

    # Satır 1: 2 geniş hacimsel tipi kar dumanı şeridi (256×128)
    cw0 = new_coll('sfx_wisp0')
    _build_wisp_plane(cw0, m_wisp0, tilt_deg=-4.0)
    put_tile('wisp_0', _render_fx_tile(cw0, 256, 128, 4.0, 2.0, 'w0'), 0, 128)
    drop_coll(cw0)

    cw1 = new_coll('sfx_wisp1')
    _build_wisp_plane(cw1, m_wisp1, tilt_deg=-8.0)
    put_tile('wisp_1', _render_fx_tile(cw1, 256, 128, 4.0, 2.0, 'w1'), 256, 128)
    drop_coll(cw1)

    # Satır 2: yağmur, sıçrama halkası, 3B yaprak, altın polen
    put_tile('rain_0', _make_procedural_rain_tile(128), 0, 256)
    put_tile('splash_0', _make_procedural_splash_tile(128), 128, 256)

    cl = new_coll('sfx_leaf')
    _build_leaf_mesh(cl, m_leaf)
    put_tile('leaf_0', _render_fx_tile(cl, 128, 128, 2.1, 2.1, 'lf'), 256, 256)
    drop_coll(cl)

    cp = new_coll('sfx_pollen')
    _build_bokeh_orb(cp, m_pol, 0.72)
    put_tile('pollen_0', _render_fx_tile(cp, 128, 128, 2.0, 2.0, 'pl'), 384, 256)
    drop_coll(cp)

    # Temizle & sahne ışıklarını geri yükle
    for mat in (m_cryst, m_halo, m_tuft, m_soft, m_wisp0, m_wisp1, m_leaf, m_pol):
        bpy.data.materials.remove(mat)
    sun.hide_render = saved_sun
    if rim:
        rim.hide_render = saved_rim
    bg.default_value = saved_bg
    vs.view_transform, vs.look, vs.exposure = saved_vs

    atlas_webp = os.path.join(SNOW_FX_DIR, 'snow_atlas.webp')
    atlas_json = os.path.join(SNOW_FX_DIR, 'snow_atlas.json')
    save_rgba_webp(sheet[::-1], atlas_webp, quality=94, mode='RGBA')
    meta = {
        'frames': frames,
        'meta': {
            'image': 'snow_atlas.webp',
            'format': 'RGBA8888',
            'size': {'w': SNOW_ATLAS_W, 'h': SNOW_ATLAS_H},
            'scale': '1',
        },
    }
    with open(atlas_json, 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=1)

    man.setdefault('fx', {})
    man['fx']['snow_atlas'] = {
        'atlas': rel(atlas_webp),
        'json': rel(atlas_json),
        'w': SNOW_ATLAS_W,
        'h': SNOW_ATLAS_H,
    }
    print('SNOW FX ATLAS:', atlas_webp, f'({os.path.getsize(atlas_webp)} bytes)')
