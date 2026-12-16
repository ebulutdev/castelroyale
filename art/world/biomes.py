# Kule İttifakı — %100 Matematiksel Dikişsiz 4D Torus Biyom & Okyanus Dokuları
# UV (u, v) -> 4D Simit (cos(2πu), sin(2πu), cos(2πv), sin(2πv)) -> 4D Noise / Voronoi -> 0 kenar dikişi!
# Çıktılar: client/assets/biomes/ (*.webp + *_n.webp)

def _build_torus4d_group():
    """Tekrar kullanılabilir Blender 5.3 4D Torus UV->(Vec3, W) düğüm grubu."""
    gname = 'Torus4D_Seamless'
    if gname in bpy.data.node_groups:
        return bpy.data.node_groups[gname]
    ng = bpy.data.node_groups.new(gname, 'ShaderNodeTree')
    ng.interface.new_socket(name='UV', in_out='INPUT', socket_type='NodeSocketVector')
    s_rad = ng.interface.new_socket(name='Radius', in_out='INPUT', socket_type='NodeSocketFloat')
    s_rad.default_value = 1.0
    ng.interface.new_socket(name='Vec3', in_out='OUTPUT', socket_type='NodeSocketVector')
    ng.interface.new_socket(name='W', in_out='OUTPUT', socket_type='NodeSocketFloat')

    N, Lk = ng.nodes, ng.links
    gi = N.new('NodeGroupInput')
    go = N.new('NodeGroupOutput')

    sep = N.new('ShaderNodeSeparateXYZ')
    Lk.new(gi.outputs['UV'], sep.inputs['Vector'])

    tau = math.pi * 2.0

    def _trig(src_sock, op):
        m_ang = N.new('ShaderNodeMath')
        m_ang.operation = 'MULTIPLY'
        Lk.new(src_sock, m_ang.inputs[0])
        m_ang.inputs[1].default_value = tau
        tr = N.new('ShaderNodeMath')
        tr.operation = op
        Lk.new(m_ang.outputs[0], tr.inputs[0])
        sc_r = N.new('ShaderNodeMath')
        sc_r.operation = 'MULTIPLY'
        Lk.new(tr.outputs[0], sc_r.inputs[0])
        Lk.new(gi.outputs['Radius'], sc_r.inputs[1])
        return sc_r.outputs[0]

    cu = _trig(sep.outputs['X'], 'COSINE')
    su = _trig(sep.outputs['X'], 'SINE')
    cv = _trig(sep.outputs['Y'], 'COSINE')
    sv = _trig(sep.outputs['Y'], 'SINE')

    cmb = N.new('ShaderNodeCombineXYZ')
    Lk.new(cu, cmb.inputs['X'])
    Lk.new(su, cmb.inputs['Y'])
    Lk.new(cv, cmb.inputs['Z'])

    Lk.new(cmb.outputs['Vector'], go.inputs['Vec3'])
    Lk.new(sv, go.inputs['W'])
    return ng


def _torus_noise(nt, uv_sock, radius, scale=2.0, detail=7.0, rough=0.58):
    g = nt.nodes.new('ShaderNodeGroup')
    g.node_tree = _build_torus4d_group()
    nt.links.new(uv_sock, g.inputs['UV'])
    g.inputs['Radius'].default_value = radius
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.noise_dimensions = '4D'
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    set_in(n, 'Roughness', rough)
    nt.links.new(g.outputs['Vec3'], n.inputs['Vector'])
    nt.links.new(g.outputs['W'], n.inputs['W'])
    return n.outputs['Fac']


def _torus_voronoi(nt, uv_sock, radius, scale=3.0, feature='F1'):
    g = nt.nodes.new('ShaderNodeGroup')
    g.node_tree = _build_torus4d_group()
    nt.links.new(uv_sock, g.inputs['UV'])
    g.inputs['Radius'].default_value = radius
    v = nt.nodes.new('ShaderNodeTexVoronoi')
    v.voronoi_dimensions = '4D'
    v.feature = feature
    v.inputs['Scale'].default_value = scale
    nt.links.new(g.outputs['Vec3'], v.inputs['Vector'])
    nt.links.new(g.outputs['W'], v.inputs['W'])
    return v.outputs['Distance']


def _make_seamless_biome_mat(kind):
    """4D Torus dikişsiz Cycles PBR biyom & okyanus materyalleri."""
    m = bpy.data.materials.new(f'biome4d_{kind}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()

    out = N.new('ShaderNodeOutputMaterial')
    tc = N.new('ShaderNodeTexCoord')
    uv = tc.outputs['UV']

    # ocean_caustics: saf siyah zemin üzerinde yumuşak turkuaz/beyaz 4D su kostik ağı (SCREEN/ADD blend için!)
    if kind == 'ocean_caustics':
        em = N.new('ShaderNodeEmission')
        v1 = _torus_voronoi(nt, uv, radius=1.0, scale=2.2, feature='DISTANCE_TO_EDGE')
        v2 = _torus_voronoi(nt, uv, radius=1.6, scale=3.4, feature='DISTANCE_TO_EDGE')
        r1 = N.new('ShaderNodeMapRange')
        r1.clamp = True
        r1.inputs['From Min'].default_value = 0.0
        r1.inputs['From Max'].default_value = 0.11
        r1.inputs['To Min'].default_value = 1.0
        r1.inputs['To Max'].default_value = 0.0
        Lk.new(v1, r1.inputs['Value'])

        r2 = N.new('ShaderNodeMapRange')
        r2.clamp = True
        r2.inputs['From Min'].default_value = 0.0
        r2.inputs['From Max'].default_value = 0.09
        r2.inputs['To Min'].default_value = 0.55
        r2.inputs['To Max'].default_value = 0.0
        Lk.new(v2, r2.inputs['Value'])

        add = N.new('ShaderNodeMath')
        add.operation = 'MAXIMUM'
        Lk.new(r1.outputs['Result'], add.inputs[0])
        Lk.new(r2.outputs['Result'], add.inputs[1])

        pw = N.new('ShaderNodeMath')
        pw.operation = 'POWER'
        pw.inputs[1].default_value = 1.75
        Lk.new(add.outputs[0], pw.inputs[0])

        nf = _torus_noise(nt, uv, radius=0.8, scale=1.8, detail=4, rough=0.52)
        mod = N.new('ShaderNodeMath')
        mod.operation = 'MULTIPLY'
        Lk.new(pw.outputs[0], mod.inputs[0])
        Lk.new(maprange(nt, nf, 0.18, 0.98), mod.inputs[1])

        col = mix_color(nt, mod.outputs[0], (0.0, 0.0, 0.0), (0.48, 0.84, 0.96))
        Lk.new(col, em.inputs['Color'])
        em.inputs['Strength'].default_value = 1.05
        Lk.new(em.outputs['Emission'], out.inputs['Surface'])
        return m

    bs = N.new('ShaderNodeBsdfPrincipled')
    n_lo = _torus_noise(nt, uv, radius=0.9, scale=1.6, detail=6, rough=0.56)
    n_md = _torus_noise(nt, uv, radius=1.8, scale=3.2, detail=7, rough=0.60)
    n_hi = _torus_noise(nt, uv, radius=3.5, scale=7.5, detail=6, rough=0.62)

    if kind == 'ocean_deep':
        col = mix_color(nt, n_lo, (0.012, 0.036, 0.072), (0.028, 0.076, 0.128))
        col = mix_color(nt, maprange(nt, n_md, -0.2, 0.65), col, (0.044, 0.112, 0.168))
        bsdf_set(bs, **{'Roughness': 0.28, 'IOR': 1.18, 'Specular IOR Level': 0.18})
        h_node = n_md
        bump_str = 0.42
    elif kind == 'water_coastal_shelf':
        col = mix_color(nt, n_lo, (0.052, 0.195, 0.235), (0.115, 0.305, 0.335))
        bsdf_set(bs, **{'Roughness': 0.22, 'IOR': 1.20, 'Specular IOR Level': 0.20})
        h_node = n_md
        bump_str = 0.32
    elif kind == 'lake_water':
        col = mix_color(nt, n_lo, (0.020, 0.088, 0.155), (0.058, 0.182, 0.235))
        bsdf_set(bs, **{'Roughness': 0.20, 'IOR': 1.20, 'Specular IOR Level': 0.22})
        h_node = n_md
        bump_str = 0.28
    elif kind == 'ice_frozen':
        v_cr = _torus_voronoi(nt, uv, radius=1.4, scale=4.2, feature='DISTANCE_TO_EDGE')
        cr = N.new('ShaderNodeMapRange')
        cr.clamp = True
        cr.inputs['From Min'].default_value = 0.0
        cr.inputs['From Max'].default_value = 0.065
        cr.inputs['To Min'].default_value = 1.0
        cr.inputs['To Max'].default_value = 0.0
        Lk.new(v_cr, cr.inputs['Value'])
        ice_b = mix_color(nt, n_lo, (0.34, 0.56, 0.72), (0.64, 0.80, 0.92))
        ice_s = mix_color(nt, maprange(nt, n_md, -0.1, 0.7), ice_b, (0.82, 0.90, 0.97))
        col = mix_color(nt, cr.outputs['Result'], ice_s, (0.95, 0.98, 1.0))
        bsdf_set(bs, **{'Roughness': 0.22, 'Coat Weight': 0.42, 'Coat Roughness': 0.14})
        h_node = cr.outputs['Result']
        bump_str = 0.38
    elif kind == 'meadow_plains':
        # Gözü dinlendiren kadifemsi Northgard çayırı (karıncalı gürültü YOK!)
        col = mix_color(nt, n_lo, (0.068, 0.195, 0.032), (0.148, 0.285, 0.048))
        col = mix_color(nt, maprange(nt, n_md, 0.0, 0.65), col, (0.115, 0.245, 0.038))
        bsdf_set(bs, **{'Roughness': 0.90, 'Specular IOR Level': 0.16})
        h_node = n_hi
        bump_str = 0.26
    elif kind == 'forest_floor':
        col = mix_color(nt, n_lo, (0.036, 0.118, 0.026), (0.088, 0.175, 0.036))
        col = mix_color(nt, maprange(nt, n_md, -0.2, 0.65), col, (0.105, 0.082, 0.042))
        bsdf_set(bs, **{'Roughness': 0.88, 'Specular IOR Level': 0.18})
        h_node = n_hi
        bump_str = 0.38
    elif kind == 'fertile_soil':
        col = mix_color(nt, n_lo, (0.145, 0.245, 0.038), (0.285, 0.325, 0.062))
        col = mix_color(nt, maprange(nt, n_md, -0.1, 0.60), col, (0.225, 0.178, 0.082))
        bsdf_set(bs, **{'Roughness': 0.92, 'Specular IOR Level': 0.15})
        h_node = n_hi
        bump_str = 0.34
    else:  # highland_slate
        v_st = _torus_voronoi(nt, uv, radius=1.8, scale=5.0, feature='F1')
        col = mix_color(nt, n_lo, (0.14, 0.17, 0.20), (0.27, 0.31, 0.35))
        col = mix_color(nt, maprange(nt, n_md, -0.25, 0.55), col, (0.075, 0.145, 0.045))
        bsdf_set(bs, **{'Roughness': 0.86, 'Specular IOR Level': 0.22})
        h_node = v_st
        bump_str = 0.50

    Lk.new(col, bs.inputs['Base Color'])
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump_str
    bp.inputs['Distance'].default_value = 0.04
    Lk.new(h_node, bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])
    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m


def _render_seamless_tile(kind, out_dir, emit_normal=True):
    """UV [0..1]² düzleminde tam dik ortografik 4D Torus dikişsiz karo renderlar."""
    out_webp = os.path.join(out_dir, f'{kind}.webp')
    target_px = 512
    ultra_px = 2048
    sig = f'biome4d:{QUALITY}:{target_px}:{kind}'
    if checkpoint_skip(f'biome_{kind}', sig, out_webp):
        return {'file': rel(out_webp), 'normal': rel(os.path.join(out_dir, f'{kind}_n.webp')) if emit_normal else ''}

    t0 = _st_time.time()
    apply_ultra_cycles_lock(volumetric=False)

    coll = new_coll(f'b4d_{kind}')
    me = bpy.data.meshes.new(f'plane_{kind}')
    me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
    uv_l = me.uv_layers.new(name='UVMap')
    for li, uv_co in enumerate([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        uv_l.data[li].uv = uv_co
    me.update()
    mat = _make_seamless_biome_mat(kind)
    me.materials.append(mat)
    ob = bpy.data.objects.new(f'plane_{kind}', me)
    coll.objects.link(ob)

    show_only([coll], shadow=False)
    bpy.context.view_layer.update()

    cam = sc.camera
    old_loc = tuple(cam.location)
    old_rot = tuple(cam.rotation_euler)
    old_sc = cam.data.ortho_scale
    old_tr = sc.render.film_transparent

    r_px = ultra_px if QUALITY == 'ultra' else target_px
    tmp_png = os.path.join(TMP, f'_b4d_{kind}.png')
    try:
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = 2.0
        cam.location = (0.0, 0.0, 5.0)
        cam.rotation_euler = (0.0, 0.0, 0.0)
        sc.render.resolution_x = r_px
        sc.render.resolution_y = r_px
        sc.render.film_transparent = False
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGB'
        sc.render.filepath = tmp_png

        if emit_normal:
            pref = os.path.join(TMP, f'_b4dn_{kind}_')
            restore = _single_pass_compositor(pref, want_shadow=False, want_normal=True, want_snow_v2=False)
            try:
                bpy.ops.render.render(write_still=True)
            finally:
                restore()
        else:
            bpy.ops.render.render(write_still=True)
    finally:
        cam.location, cam.rotation_euler, cam.data.ortho_scale = old_loc, old_rot, old_sc
        sc.render.film_transparent = old_tr
        drop_coll(coll)
        if mat.users == 0:
            bpy.data.materials.remove(mat)

    arr = _read_img_arr(tmp_png)[..., :3]
    if QUALITY == 'ultra':
        os.makedirs(MASTER_2K_DIR, exist_ok=True)
        save_rgba_webp(arr, os.path.join(MASTER_2K_DIR, f'biome_{kind}_2048.webp'), quality=98, mode='RGB')
    if arr.shape[0] != target_px:
        arr = lanczos_downscale(arr, target_px, target_px, unsharp=True)
    save_rgba_webp(arr, out_webp, quality=94, mode='RGB')
    if os.path.exists(tmp_png):
        os.remove(tmp_png)

    norm_rel = ''
    if emit_normal:
        n_exr = os.path.join(TMP, f'_b4dn_{kind}_n.exr')
        if os.path.exists(n_exr):
            na = _read_img_arr(n_exr)
            os.remove(n_exr)
            enc = encode_world_normal_v2(na, np.zeros_like(na), np.ones_like(na), np.ones(na.shape[:2], np.float32))
            if enc.shape[0] != target_px:
                enc = lanczos_downscale(enc, target_px, target_px, unsharp=False)
            n_out = os.path.join(out_dir, f'{kind}_n.webp')
            save_rgba_webp(enc, n_out, quality=94, mode='RGBA')
            norm_rel = rel(n_out)

    checkpoint_record(f'biome_{kind}', sig, r_px, r_px, sc.cycles.samples, _st_time.time() - t0, out_webp)
    return {'file': rel(out_webp), 'normal': norm_rel}


def render_biomes(man):
    """Tüm 4D Torus dikişsiz okyanus & biyom dokularını üretir."""
    out_dir = os.path.join(OUT, 'biomes')
    os.makedirs(out_dir, exist_ok=True)
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = set(only[0]) if only else None

    specs = [
        ('ocean_deep', False),
        ('ocean_caustics', False),
        ('water_coastal_shelf', False),
        ('lake_water', False),
        ('ice_frozen', True),
        ('meadow_plains', True),
        ('forest_floor', True),
        ('fertile_soil', True),
        ('highland_slate', True),
    ]
    man.setdefault('biomes', {})
    for kind, want_n in specs:
        if pick and kind not in pick:
            continue
        man['biomes'][kind] = _render_seamless_tile(kind, out_dir, emit_normal=want_n)
    print('[biomes 4D] tamamlandı ->', list(man['biomes'].keys()))
