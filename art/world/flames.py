# Kule İttifakı — PROSEDÜREL CYCLES MEŞALE ALEVİ & KOR DÖNGÜSÜ (build_assets.py tarafından exec edilir)
# Blender 5.3 Cycles OptiX ile 20 kare kusursuz döngü yapan (periodic 4D noise + çok katmanlı yarı saydam
# emisyon alev dilleri + yükselen kor kıvılcımları) sprite sheet + yumuşak Additive ışık halesi maskesi üretir.
# Çıktılar: client/assets/fx/torch_flame.webp, torch_flame.json, torch_glow.webp

FX_DIR = os.path.join(OUT, 'fx')
FLAME_FRAMES = 20
FLAME_FW = 128
FLAME_FH = 160


def _make_flame_mat(name, core_col, edge_col, strength, noise_scale, phase_driver):
    """Katmanlı prosedürel Cycles alev materyali: kenarları Fresnel + dikey gradyan + 4D periyodik gürültüyle
    yumuşakça saydamlaşan gerçekçi alev shader'ı (sert poligon kenarı sıfır)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()

    out = N.new('ShaderNodeOutputMaterial')
    mixs = N.new('ShaderNodeMixShader')
    tr = N.new('ShaderNodeBsdfTransparent')
    em = N.new('ShaderNodeEmission')

    tc = N.new('ShaderNodeTexCoord')
    sep = N.new('ShaderNodeSeparateXYZ')
    Lk.new(tc.outputs['Generated'], sep.inputs[0])

    # 4D gürültü: W = sin/cos döngüsel fazı, Z yukarı kayar (kusursuz döngü için 2*pi periyotlu)
    # 3D objenin yerel koordinatını yukarı akan alev dalgasına bağla
    n4 = N.new('ShaderNodeTexNoise')
    n4.noise_dimensions = '4D'
    n4.inputs['Scale'].default_value = noise_scale
    n4.inputs['Detail'].default_value = 6.0
    n4.inputs['Roughness'].default_value = 0.62
    n4.name = 'FlameNoise'

    # Konum: X/Y + Z akışı için Mapping düğümü (her karede güncellenir)
    mp = N.new('ShaderNodeMapping')
    mp.name = 'FlameMap'
    Lk.new(tc.outputs['Object'], mp.inputs['Vector'])
    Lk.new(mp.outputs['Vector'], n4.inputs['Vector'])

    # Dikey zayıflama: tabanda ve uçta yumuşak erime
    z_bot = N.new('ShaderNodeMapRange')
    z_bot.clamp = True
    z_bot.interpolation_type = 'SMOOTHSTEP'
    z_bot.inputs['From Min'].default_value = 0.0
    z_bot.inputs['From Max'].default_value = 0.16
    Lk.new(sep.outputs['Z'], z_bot.inputs['Value'])

    z_top = N.new('ShaderNodeMapRange')
    z_top.clamp = True
    z_top.interpolation_type = 'SMOOTHSTEP'
    z_top.inputs['From Min'].default_value = 0.25
    z_top.inputs['From Max'].default_value = 0.96
    Lk.new(sep.outputs['Z'], z_top.inputs['Value'])

    inv_top = N.new('ShaderNodeMath')
    inv_top.operation = 'SUBTRACT'
    inv_top.inputs[0].default_value = 1.0
    Lk.new(z_top.outputs['Result'], inv_top.inputs[1])

    v_mask = N.new('ShaderNodeMath')
    v_mask.operation = 'MULTIPLY'
    Lk.new(z_bot.outputs['Result'], v_mask.inputs[0])
    Lk.new(inv_top.outputs['Value'], v_mask.inputs[1])

    # Görüş açısı yumuşatması (Layer Weight Facing: kenarlar şeffaflaşır, merkez yoğun parlar)
    lw = N.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.45
    inv_f = N.new('ShaderNodeMath')
    inv_f.operation = 'SUBTRACT'
    inv_f.inputs[0].default_value = 1.0
    Lk.new(lw.outputs['Facing'], inv_f.inputs[1])

    f_pow = N.new('ShaderNodeMath')
    f_pow.operation = 'POWER'
    Lk.new(inv_f.outputs['Value'], f_pow.inputs[0])
    f_pow.inputs[1].default_value = 1.45

    # Gürültülü alev yırtılması: yukarı çıktıkça gürültü alev dillerini oyar
    n_rem = N.new('ShaderNodeMapRange')
    n_rem.clamp = True
    n_rem.inputs['From Min'].default_value = 0.28
    n_rem.inputs['From Max'].default_value = 0.78
    Lk.new(n4.outputs['Fac'], n_rem.inputs['Value'])

    dens1 = N.new('ShaderNodeMath')
    dens1.operation = 'MULTIPLY'
    Lk.new(v_mask.outputs['Value'], dens1.inputs[0])
    Lk.new(f_pow.outputs['Value'], dens1.inputs[1])

    # Üst kısımda gürültü daha belirgin dilimler açsın
    n_mix = N.new('ShaderNodeMix')
    n_mix.data_type = 'FLOAT'
    Lk.new(sep.outputs['Z'], sock(n_mix, 'Factor', typ='VALUE'))
    sock(n_mix, 'A', typ='VALUE').default_value = 0.85
    Lk.new(n_rem.outputs['Result'], sock(n_mix, 'B', typ='VALUE'))

    dens = N.new('ShaderNodeMath')
    dens.operation = 'MULTIPLY'
    Lk.new(dens1.outputs['Value'], dens.inputs[0])
    Lk.new(sock(n_mix, 'Result', 'outputs', 'VALUE'), dens.inputs[1])

    # Sıcaklık gradyanı (alt merkez sıcak beyaz-altın → üst uç turuncu-kızıl)
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'EASE'
    ramp.color_ramp.elements[0].position = 0.12
    ramp.color_ramp.elements[0].color = (*core_col, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (*edge_col, 1.0)
    Lk.new(sep.outputs['Z'], ramp.inputs['Fac'])

    Lk.new(ramp.outputs['Color'], em.inputs['Color'])
    em.inputs['Strength'].default_value = strength

    Lk.new(dens.outputs['Value'], mixs.inputs['Fac'])
    Lk.new(tr.outputs[0], mixs.inputs[1])
    Lk.new(em.outputs[0], mixs.inputs[2])
    Lk.new(mixs.outputs[0], out.inputs['Surface'])
    return m


def _build_flame_shell(name, coll, mat, r_max, h_max, seed, phase_rad):
    """Döngüsel türbülanslı 3D organik alev kabuğu (kesintisiz 2*pi periyotlu)."""
    nu, nv = 24, 22
    verts = []
    faces = []
    for iv in range(nv + 1):
        v = iv / nv
        # Keskin, yukarı sivrilen gerçek meşale alevi profili
        rad = r_max * (math.sin(min(1.0, v ** 0.75) * math.pi) ** 0.85) * (1.0 - 0.58 * v)
        z = v * h_max
        # Yukarı doğru akan 2*pi periyotlu kıvrılma dalgası
        sway_x = (v ** 1.45) * 0.13 * math.sin(phase_rad + v * 6.2 + seed)
        sway_y = (v ** 1.45) * 0.13 * math.cos(phase_rad + v * 5.4 + seed * 1.7)
        for iu in range(nu):
            a = 2.0 * math.pi * iu / nu
            # Çok frekanslı organik alev dili kabartması
            tongue = 1.0 + (0.44 * v) * math.sin(3.0 * a + phase_rad + v * 5.2 + seed) \
                         + (0.28 * v) * math.cos(5.0 * a - phase_rad * 2.0 + v * 7.0 + seed * 2.3)
            rr = max(0.002, rad * tongue)
            verts.append((sway_x + rr * math.cos(a), sway_y + rr * math.sin(a), z))
    for iv in range(nv):
        for iu in range(nu):
            iu2 = (iu + 1) % nu
            b0, b1 = iv * nu, (iv + 1) * nu
            faces.append((b0 + iu, b0 + iu2, b1 + iu2, b1 + iu))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.parent = MIRROR
    return ob


def _build_embers(coll, mat, t_frac):
    """Yükselen ve kusursuz döngü yapan 14 kor kıvılcımı (t_frac in [0,1))."""
    rng = random.Random(709)
    bm = bmesh.new()
    for i in range(14):
        base_t = (i / 14.0 + rng.uniform(-0.03, 0.03)) % 1.0
        u = (base_t + t_frac) % 1.0
        ang = rng.uniform(0, 6.283) + u * rng.uniform(1.8, 3.6) * (1 if i % 2 else -1)
        rad = rng.uniform(0.04, 0.19) * (0.45 + 0.85 * u)
        z = 0.14 + u * 0.88
        sz = rng.uniform(0.009, 0.019) * math.sin(u * math.pi) ** 0.55
        if sz < 0.003:
            continue
        c = Vector((math.cos(ang) * rad, math.sin(ang) * rad, z))
        res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=sz)
        for v in res['verts']:
            v.co += c
    me = bpy.data.meshes.new('embers')
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new('embers', me)
    coll.objects.link(ob)
    ob.parent = MIRROR
    return ob


def _write_torch_glow_webp(path, size=256):
    """Yumuşak HDR sıcak turuncu (#ff7b29) + altın çekirdekli Additive meşale ışık halesi."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    nx = (x + 0.5) / size * 2.0 - 1.0
    ny = (y + 0.5) / size * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    core = np.exp(-(r * r) / 0.045)
    mid = np.exp(-(r * r) / 0.16)
    halo = np.clip(1.0 - r, 0.0, 1.0) ** 2.6
    # Zengin sıcak kor/meşale renk geçişi (siyah kenarlara yumuşak sıfırlanır → Additive'de kare kenar yok!)
    R = np.clip(core * 1.0 + mid * 0.95 + halo * 0.58, 0.0, 1.0)
    G = np.clip(core * 0.88 + mid * 0.44 + halo * 0.18, 0.0, 1.0)
    B = np.clip(core * 0.42 + mid * 0.09 + halo * 0.02, 0.0, 1.0)
    A = np.clip(core * 0.95 + mid * 0.65 + halo * 0.48, 0.0, 1.0) * np.clip((1.0 - r) / 0.15, 0.0, 1.0)
    arr = np.stack([R, G, B, A], axis=-1)
    save_rgba_webp(arr, path, quality=95, mode='RGBA')


def render_flames(man):
    """20 karelik kesintisiz Cycles meşale alevi atlası + Additive ışık halesi maskesi üretir."""
    os.makedirs(FX_DIR, exist_ok=True)
    # Emisyon alevinde dünya/güneş ışığını kapat, tam şeffaf arka plan üzerinde saf ateş ışığı al
    sun = bpy.data.objects['Sun']
    rim = bpy.data.objects.get('SceneRim')
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved_sun = sun.hide_render
    saved_rim = rim.hide_render if rim else None
    saved_bg = bg.default_value
    saved_exp = sc.view_settings.exposure
    sun.hide_render = True
    if rim:
        rim.hide_render = True
    bg.default_value = 0.0
    sc.view_settings.exposure = -0.38

    # AgX altında beyazlaşmadan canlı, doygun alev turuncusu + sıcak altın çekirdek!
    m_outer = _make_flame_mat('FlameOuter', (1.0, 0.22, 0.008), (0.78, 0.035, 0.001), 2.5, 4.8, 0.0)
    m_mid   = _make_flame_mat('FlameMid',   (1.0, 0.50, 0.035), (1.0, 0.16, 0.005),   4.2, 6.0, 1.0)
    m_core  = _make_flame_mat('FlameCore',  (1.0, 0.94, 0.42),  (1.0, 0.46, 0.04),    7.2, 6.8, 2.0)

    m_ember = bpy.data.materials.new('FlameEmber')
    m_ember.use_nodes = True
    nt = m_ember.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (1.0, 0.44, 0.03, 1.0)
    em.inputs['Strength'].default_value = 5.5
    nt.links.new(em.outputs[0], out.inputs['Surface'])

    cols, rows = 5, 4
    sheet = np.zeros((rows * FLAME_FH, cols * FLAME_FW, 4), np.float32)
    frames_meta = {}

    # Sabit kamera çerçevesi (alt merkez alev tabanına oturur)
    cam = sc.camera
    cam.rotation_euler = Matrix((RB, U, D)).transposed().to_euler()
    ortho_h = 1.18
    ortho_w = ortho_h * (FLAME_FW / FLAME_FH)
    cam.data.ortho_scale = max(ortho_w, ortho_h)
    anchor_z = 0.44
    cam.location = Vector(B((0.0, 0.0, anchor_z))) + D * 40.0
    sc.render.resolution_x = FLAME_FW
    sc.render.resolution_y = FLAME_FH
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'

    for fi in range(FLAME_FRAMES):
        t = fi / FLAME_FRAMES
        ang = 2.0 * math.pi * t
        # Periyodik 4D noise W koordinatı (daire çizerek t=0 ve t=1 birebir eşleşir!)
        for idx_m, mat in enumerate((m_outer, m_mid, m_core)):
            n4 = mat.node_tree.nodes['FlameNoise']
            mp = mat.node_tree.nodes['FlameMap']
            n4.inputs['W'].default_value = 1.25 * math.sin(ang + idx_m * 0.7)
            mp.inputs['Location'].default_value = (
                0.35 * math.cos(ang + idx_m),
                0.35 * math.sin(ang + idx_m),
                -0.65 * math.cos(ang),
            )
        coll = new_coll(f'flame_{fi}')
        _build_flame_shell('fl_outer', coll, m_outer, 0.21, 0.98, 1.1, ang)
        _build_flame_shell('fl_mid',   coll, m_mid,   0.145, 0.74, 2.7, ang + 0.5)
        _build_flame_shell('fl_core',  coll, m_core,  0.085, 0.44, 4.3, ang + 1.1)
        _build_embers(coll, m_ember, t)
        show_only([coll], shadow=False)
        bpy.context.view_layer.update()

        fp = os.path.join(TMP, f'_flame_{fi:02d}.png')
        sc.render.filepath = fp
        bpy.ops.render.render(write_still=True)

        px = _read_img_arr(fp)[::-1]  # üstten alta
        r_i, c_i = divmod(fi, cols)
        sheet[r_i * FLAME_FH:(r_i + 1) * FLAME_FH, c_i * FLAME_FW:(c_i + 1) * FLAME_FW] = px
        frames_meta[f'f_{fi}'] = {
            'frame': {'x': c_i * FLAME_FW, 'y': r_i * FLAME_FH, 'w': FLAME_FW, 'h': FLAME_FH},
            'rotated': False, 'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': FLAME_FW, 'h': FLAME_FH},
            'sourceSize': {'w': FLAME_FW, 'h': FLAME_FH},
        }
        drop_coll(coll)
        if os.path.exists(fp):
            os.remove(fp)

    # Materyalleri temizle & sahne ışığını geri yükle
    for mat in (m_outer, m_mid, m_core, m_ember):
        bpy.data.materials.remove(mat)
    sun.hide_render = saved_sun
    if rim:
        rim.hide_render = saved_rim
    bg.default_value = saved_bg
    sc.view_settings.exposure = saved_exp

    out_webp = os.path.join(FX_DIR, 'torch_flame.webp')
    out_json = os.path.join(FX_DIR, 'torch_flame.json')
    out_glow = os.path.join(FX_DIR, 'torch_glow.webp')
    save_rgba_webp(sheet[::-1], out_webp, quality=94, mode='RGBA')
    with open(out_json, 'w', encoding='utf-8') as fh:
        json.dump({
            'frames': frames_meta,
            'meta': {'image': 'torch_flame.webp', 'size': {'w': cols * FLAME_FW, 'h': rows * FLAME_FH}, 'scale': '1'},
        }, fh)
    _write_torch_glow_webp(out_glow, 256)

    man.setdefault('fx', {})
    man['fx']['torch_flame'] = {
        'atlas': rel(out_webp), 'json': rel(out_json),
        'fw': FLAME_FW, 'fh': FLAME_FH, 'frames': FLAME_FRAMES, 'fps': 22,
        'ax': FLAME_FW / 2, 'ay': round(FLAME_FH * 0.84, 1),
    }
    man['fx']['torch_glow'] = {'file': rel(out_glow), 'w': 256, 'h': 256}
    print('FLAMES rendered:', FLAME_FRAMES, 'frames ->', out_webp)
