# Kule İttifakı — NORTHGARD STİLİ 3D HACİMSEL KARANLIK BULUT DENİZİ (RTX 5070 Ti Cycles)
#
# 4D Clifford-Torus eşlemesiyle %100 izotropik (sıfır gerilme, yuvarlak kabarık bulut lobları) ve
# %100 dikişsiz (tileable) 1024×1024 Cycles Principled Volume bulut dokusu üretir:
#   - R kanalı: İri, yuvarlak, kabarık 3D kümülüs / fırtına bulutu yoğunluğu (bulutumsu siluet ve hacim)
#   - G kanalı: Cycles yönlü kuzey ay ışığıyla heykelleşmiş 3D bulut tepe/vadi ışık-gölge kabartması
#   - B kanalı: İnce kıvrımlı duman lifleri ve kenar buğusu
# Ayrıca bölge açılma animasyonu için 4 adet tüysü hacimsel sis bulutçuğu (cloud_0..3.webp) üretir.
CLOUD_WISPS = 4
CLOUD_FIT = 480
FOG_NOISE_RES = 512 if FAST else 1024
CLOUD_DIR = os.path.join(OUT, 'clouds')


def _isotropic_4d_coords(nt, scale_r, seed_rot=0.0):
    """
    Object koordinatlarında [-1,1]x[-1,1] bölgesini 4D Clifford Torusu'na eşler.
    Hacim levhası 3x3m (kameranın 2x2m sınırından 0.5m dışarı taşar) olduğu için Cycles
    komşu bulut gölgelerini de kenar boyunca kesintisiz hesaplar (%100 sıfır dikiş!).
    """
    N = nt.nodes.new
    L = nt.links.new
    tc = N('ShaderNodeTexCoord')
    sep = N('ShaderNodeSeparateXYZ')
    L(tc.outputs['Object'], sep.inputs['Vector'])

    # Object X, Y ∈ [-1, 1] -> periyot 2.0m -> açı = π·X, π·Y (her 2m'de tam 2π döner!)
    pi = math.pi
    au = N('ShaderNodeMath'); au.operation = 'MULTIPLY_ADD'
    L(sep.outputs['X'], au.inputs[0]); au.inputs[1].default_value = pi; au.inputs[2].default_value = seed_rot
    av = N('ShaderNodeMath'); av.operation = 'MULTIPLY_ADD'
    L(sep.outputs['Y'], av.inputs[0]); av.inputs[1].default_value = pi; av.inputs[2].default_value = seed_rot * 1.37

    cu = N('ShaderNodeMath'); cu.operation = 'COSINE'; L(au.outputs['Value'], cu.inputs[0])
    su = N('ShaderNodeMath'); su.operation = 'SINE';   L(au.outputs['Value'], su.inputs[0])
    cv = N('ShaderNodeMath'); cv.operation = 'COSINE'; L(av.outputs['Value'], cv.inputs[0])
    sv = N('ShaderNodeMath'); sv.operation = 'SINE';   L(av.outputs['Value'], sv.inputs[0])

    mx = N('ShaderNodeMath'); mx.operation = 'MULTIPLY'; L(cu.outputs['Value'], mx.inputs[0]); mx.inputs[1].default_value = scale_r
    my = N('ShaderNodeMath'); my.operation = 'MULTIPLY'; L(su.outputs['Value'], my.inputs[0]); my.inputs[1].default_value = scale_r
    mz = N('ShaderNodeMath'); mz.operation = 'MULTIPLY'; L(cv.outputs['Value'], mz.inputs[0]); mz.inputs[1].default_value = scale_r
    mw = N('ShaderNodeMath'); mw.operation = 'MULTIPLY'; L(sv.outputs['Value'], mw.inputs[0]); mw.inputs[1].default_value = scale_r

    comb = N('ShaderNodeCombineXYZ')
    L(mx.outputs['Value'], comb.inputs['X'])
    L(my.outputs['Value'], comb.inputs['Y'])
    L(mz.outputs['Value'], comb.inputs['Z'])

    # Object Z ∈ [-0.425, +0.425] → z_norm ∈ [0, 1]
    zn = N('ShaderNodeMapRange'); zn.clamp = True
    zn.inputs['From Min'].default_value = -0.425
    zn.inputs['From Max'].default_value = 0.425
    L(sep.outputs['Z'], zn.inputs['Value'])
    return comb.outputs['Vector'], mw.outputs['Value'], zn.outputs['Result']


def _cloud_volume_material(name, scale_r, detail, roughness, distortion, seed_rot,
                           density_gain, z_sculpt=True, pillow_mix=0.0):
    """
    Yumuşak, kabarık, pamuksu 3D hacimsel bulut kütlesi (Cycles Principled Volume).
    Keskin V-yarığı / buruşuk kâğıt çizgisi yapan ham F1 Voronoi yerine:
      - Smoothstep'le yuvarlatılmış kubbe yastıkları (tepede ve vadide türevi 0 → ipeksi yumuşak geçiş!)
      - Geniş gökyüzü sekme ışığı + yumuşak eğik ay ışığıyla gerçek 3D kabarık bulut kubbeleri.
    """
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new

    out = N('ShaderNodeOutputMaterial')
    vol = N('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (0.95, 0.98, 1.0, 1.0)
    vol.inputs['Anisotropy'].default_value = 0.22

    vec3, w_val, z_gen = _isotropic_4d_coords(nt, scale_r, seed_rot)

    ns = N('ShaderNodeTexNoise')
    ns.noise_dimensions = '4D'
    ns.inputs['Scale'].default_value = 1.0
    ns.inputs['Detail'].default_value = detail
    ns.inputs['Roughness'].default_value = roughness
    ns.inputs['Distortion'].default_value = distortion
    L(vec3, ns.inputs['Vector'])
    L(w_val, ns.inputs['W'])
    field = ns.outputs['Fac']

    if pillow_mix > 0.0:
        # Yuvarlak, puf puf 3D kümülüs bulut yastıkları:
        # Voronoi mesafesini SMOOTHSTEP ile ters çevirerek keskin hücre yarığı olmadan kabarık kubbeler üret!
        vvec, vw, _ = _isotropic_4d_coords(nt, scale_r * 1.08, seed_rot + 2.3)
        vor = N('ShaderNodeTexVoronoi')
        vor.voronoi_dimensions = '4D'
        vor.feature = 'F1'
        vor.inputs['Scale'].default_value = 1.0
        L(vvec, vor.inputs['Vector'])
        L(vw, vor.inputs['W'])

        # dist ∈ [0.08..0.82] → smoothstep [0.0..1.0], sonra 1 - x ile yuvarlak kabarık kubbe (sıfır keskin yarık!)
        dome_t = N('ShaderNodeMapRange')
        dome_t.interpolation_type = 'SMOOTHSTEP'
        dome_t.clamp = True
        dome_t.inputs['From Min'].default_value = 0.08
        dome_t.inputs['From Max'].default_value = 0.82
        dome_t.inputs['To Min'].default_value = 0.0
        dome_t.inputs['To Max'].default_value = 1.0
        L(vor.outputs['Distance'], dome_t.inputs['Value'])
        dome = N('ShaderNodeMath'); dome.operation = 'SUBTRACT'; dome.inputs[0].default_value = 1.0
        L(dome_t.outputs['Result'], dome.inputs[1])

        # İkinci, biraz daha küçük kabarık bulut katmanı (üst üste binen yumuşak kümülüs tepecikleri)
        vvec2, vw2, _ = _isotropic_4d_coords(nt, scale_r * 1.72, seed_rot + 5.1)
        vor2 = N('ShaderNodeTexVoronoi')
        vor2.voronoi_dimensions = '4D'
        vor2.feature = 'F1'
        vor2.inputs['Scale'].default_value = 1.0
        L(vvec2, vor2.inputs['Vector'])
        L(vw2, vor2.inputs['W'])

        dome2_t = N('ShaderNodeMapRange')
        dome2_t.interpolation_type = 'SMOOTHSTEP'
        dome2_t.clamp = True
        dome2_t.inputs['From Min'].default_value = 0.12
        dome2_t.inputs['From Max'].default_value = 0.80
        dome2_t.inputs['To Min'].default_value = 0.0
        dome2_t.inputs['To Max'].default_value = 1.0
        L(vor2.outputs['Distance'], dome2_t.inputs['Value'])
        dome2 = N('ShaderNodeMath'); dome2.operation = 'SUBTRACT'; dome2.inputs[0].default_value = 1.0
        L(dome2_t.outputs['Result'], dome2.inputs[1])

        # İki yumuşak kubbe katmanını nazikçe birleştir (max yerine yumuşak ağırlıklı karışım)
        mix_d = N('ShaderNodeMix'); mix_d.data_type = 'FLOAT'
        mix_d.inputs['Factor'].default_value = 0.34
        L(dome.outputs['Value'], mix_d.inputs['A'])
        L(dome2.outputs['Value'], mix_d.inputs['B'])

        mixf = N('ShaderNodeMix'); mixf.data_type = 'FLOAT'
        mixf.inputs['Factor'].default_value = pillow_mix
        L(field, mixf.inputs['A'])
        L(mix_d.outputs['Result'], mixf.inputs['B'])
        field = mixf.outputs['Result']

    if z_sculpt:
        # Geniş, yumuşak 3D kubbe yüksekliği: keskin duvar yerine pamuksu yükselen/alçalan bulut yastıkları
        zmap = N('ShaderNodeMapRange'); zmap.clamp = True
        zmap.inputs['From Min'].default_value = 0.05
        zmap.inputs['From Max'].default_value = 0.95
        zmap.inputs['To Min'].default_value = 0.16
        zmap.inputs['To Max'].default_value = 0.78
        L(z_gen, zmap.inputs['Value'])

        diff = N('ShaderNodeMath'); diff.operation = 'SUBTRACT'
        L(field, diff.inputs[0])
        L(zmap.outputs['Result'], diff.inputs[1])

        dmap = N('ShaderNodeMapRange'); dmap.interpolation_type = 'SMOOTHSTEP'; dmap.clamp = True
        dmap.inputs['From Min'].default_value = -0.14
        dmap.inputs['From Max'].default_value = 0.26
        dmap.inputs['To Min'].default_value = 0.0
        dmap.inputs['To Max'].default_value = density_gain
        L(diff.outputs['Value'], dmap.inputs['Value'])
        L(dmap.outputs['Result'], vol.inputs['Density'])
    else:
        dmap = N('ShaderNodeMapRange'); dmap.interpolation_type = 'SMOOTHSTEP'; dmap.clamp = True
        dmap.inputs['From Min'].default_value = 0.24
        dmap.inputs['From Max'].default_value = 0.78
        dmap.inputs['To Min'].default_value = 0.0
        dmap.inputs['To Max'].default_value = density_gain
        L(field, dmap.inputs['Value'])
        L(dmap.outputs['Result'], vol.inputs['Density'])

    L(vol.outputs['Volume'], out.inputs['Volume'])
    return m


def _harmonize_periodic_seam(img, margin=24):
    """
    Periyodik taşmalı render sonrası kalan çok küçük Monte Carlo gürültü farkını (<%1)
    kenarlarda yumuşak kosinüs köprüsüyle sıfırlar → matematiksel olarak %100 sıfır dikiş!
    """
    h, w = img.shape
    out = img.copy()
    # Dikey kenar eşitleme (satır 0 <-> satır h-1)
    err_y = out[-1, :] - out[0, :]
    t = np.linspace(0.0, 1.0, margin, dtype=np.float32)
    w_fade = 0.5 * (1.0 + np.cos(np.pi * t))[:, None]  # 1 at edge → 0 at margin
    out[:margin, :] += 0.5 * err_y[None, :] * w_fade
    out[-margin:, :] -= 0.5 * err_y[None, :] * w_fade[::-1]
    # Yatay kenar eşitleme (sütun 0 <-> sütun w-1)
    err_x = out[:, -1] - out[:, 0]
    w_x = 0.5 * (1.0 + np.cos(np.pi * t))[None, :]
    out[:, :margin] += 0.5 * err_x[:, None] * w_x
    out[:, -margin:] -= 0.5 * err_x[:, None] * w_x[:, ::-1]
    return np.clip(out, 0.0, 1.0)


def _render_seamless_fog_noise(out_webp):
    """
    RTX 5070 Ti Cycles ile %100 izotropik ve %100 dikişsiz 3D kabarık bulut dokusu render eder.
    KRİTİK DİKİŞSİZLİK GARANTİSİ:
      - Hacim levhası 6.4×6.4m (kameranın 2.0m periyodundan her yönde 2.2m taşar → eğik güneş gölgeleri asla kesilmez!).
      - Kamera 1.25× geniş kadrajda (ortho_scale = 2.5, 1280×1280) render alır; OpenImageDenoise
        kenar boyunca gerçek periyodik komşu bulutları görür, ardından tam periyodik iç 1024×1024 kırpılır!
      - R: İri, yumuşak, pamuksu 3D kümülüs bulut yastıkları
      - G: Orta ölçekli kabarık ikinci bulut katmanı
      - B: İpeksi yumuşak sis tülü ve atmosferik buğu
    """
    coll = new_coll('fog_noise_bake')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= 6.4
        v.co.y *= 6.4
        v.co.z *= 0.85
    me = bpy.data.meshes.new('fog_slab')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('fog_slab', me)
    coll.objects.link(ob)

    # 1.25x taşmalı ortografik render: pad = RES // 8 → inner [pad : pad+RES] tam 2.000000m = 1 tam periyot!
    pad_px = FOG_NOISE_RES // 8
    render_res = FOG_NOISE_RES + 2 * pad_px

    cd = bpy.data.cameras.new('FogNoiseCam')
    cd.type = 'ORTHO'
    cd.ortho_scale = 2.0 * (render_res / FOG_NOISE_RES)  # tam 2.500m
    cd.clip_start = 0.1
    cd.clip_end = 50.0
    cam_ob = bpy.data.objects.new('FogNoiseCam', cd)
    cam_ob.location = (0.0, 0.0, 5.0)
    cam_ob.rotation_euler = (0.0, 0.0, 0.0)
    coll.objects.link(cam_ob)

    # Geniş, yumuşak kuzey ay/gökyüzü ışığı (angle=38° → sert gölge/kâğıt kırığı YOK, puf puf 3D hacim!)
    ld = bpy.data.lights.new('FogSlabSun', 'SUN')
    ld.energy = 5.4
    ld.angle = math.radians(38)
    ld.color = (1.0, 1.0, 1.0)
    lo = bpy.data.objects.new('FogSlabSun', ld)
    lo.rotation_euler = (math.radians(34), math.radians(-22), math.radians(18))
    coll.objects.link(lo)

    prev_cam = sc.camera
    prev_res = (sc.render.resolution_x, sc.render.resolution_y)
    prev_trans = sc.render.film_transparent
    prev_fmt = (sc.render.image_settings.file_format, sc.render.image_settings.color_mode)
    bgn = sc.world.node_tree.nodes['Background']
    prev_bg = (tuple(bgn.inputs[0].default_value), bgn.inputs[1].default_value)

    hidden = []
    for o in bpy.data.objects:
        if o.name not in ('fog_slab', 'FogNoiseCam', 'FogSlabSun') and not o.hide_render:
            o.hide_render = True
            hidden.append(o)

    sc.camera = cam_ob
    sc.render.resolution_x = render_res
    sc.render.resolution_y = render_res
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    # Yumuşak gökyüzü dolgu ışığı: bulut vadileri kapkara çatlak olmaz, kadifemsi 3D hacimle parlar!
    bgn.inputs[0].default_value = (0.36, 0.42, 0.50, 1.0)
    bgn.inputs[1].default_value = 0.52

    # (ad, scale_r, detail, roughness, distortion, seed_rot, density_gain, z_sculpt, pillow_mix)
    specs = [
        ('fog_ch_r', 1.05, 3.2, 0.42, 0.12, 0.6, 7.2, True,  0.62),  # R: iri, yumuşak, kabarık 3D kümülüs yastıkları!
        ('fog_ch_g', 1.65, 3.4, 0.44, 0.16, 2.9, 6.4, True,  0.52),  # G: orta boy üst üste binen yumuşak bulut tepeleri!
        ('fog_ch_b', 2.25, 3.6, 0.46, 0.28, 5.2, 3.8, False, 0.00),  # B: ipeksi atmosferik sis tülü!
    ]
    channels = []
    for cname, sc_r, det, rgh, dist, srot, dg, zsc, pmix in specs:
        mat = _cloud_volume_material(cname, sc_r, det, rgh, dist, srot, dg, z_sculpt=zsc, pillow_mix=pmix)
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        tmp_png = os.path.join(TMP, f'{cname}.png')
        sc.render.filepath = tmp_png
        bpy.ops.render.render(write_still=True)
        a, _, _ = read_px(tmp_png)
        # Tam periyodik iç 1024×1024 alanı kırp (OIDN kenar bozulması dış 128px'de kalır!)
        crop = a[pad_px:pad_px + FOG_NOISE_RES, pad_px:pad_px + FOG_NOISE_RES]
        lum = 0.299 * crop[..., 0] + 0.587 * crop[..., 1] + 0.114 * crop[..., 2]
        lo_p, hi_p = float(np.percentile(lum, 1.0)), float(np.percentile(lum, 99.2))
        norm = np.clip((lum - lo_p) / max(1e-4, hi_p - lo_p), 0.0, 1.0).astype(np.float32)
        raw_seam_y = float(np.abs(norm[0, :] - norm[-1, :]).max())
        raw_seam_x = float(np.abs(norm[:, 0] - norm[:, -1]).max())
        norm = _harmonize_periodic_seam(norm, margin=28)
        fix_seam_y = float(np.abs(norm[0, :] - norm[-1, :]).max())
        fix_seam_x = float(np.abs(norm[:, 0] - norm[:, -1]).max())
        print(f'  {cname}: raw_seam=({raw_seam_y:.4f},{raw_seam_x:.4f}) -> fixed=({fix_seam_y:.4f},{fix_seam_x:.4f})')
        channels.append(norm)
        ob.data.materials.clear()
        bpy.data.materials.remove(mat)

    packed = np.zeros((FOG_NOISE_RES, FOG_NOISE_RES, 4), np.float32)
    packed[..., 0] = channels[0]
    packed[..., 1] = channels[1]
    packed[..., 2] = channels[2]
    packed[..., 3] = 1.0

    tmp_packed = out_webp[:-5] + '.png'
    out_im = bpy.data.images.new('fog_noise_pack', FOG_NOISE_RES, FOG_NOISE_RES, alpha=True)
    out_im.pixels.foreach_set(packed.ravel())
    out_im.filepath_raw = tmp_packed
    out_im.file_format = 'PNG'
    out_im.save()
    bpy.data.images.remove(out_im)

    webp = to_webp(tmp_packed)
    os.remove(tmp_packed)

    for o in hidden:
        o.hide_render = False
    sc.camera = prev_cam
    sc.render.resolution_x, sc.render.resolution_y = prev_res
    sc.render.film_transparent = prev_trans
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode = prev_fmt
    bgn.inputs[0].default_value, bgn.inputs[1].default_value = prev_bg
    drop_coll(coll)
    for c in list(bpy.data.cameras):
        if c.users == 0:
            bpy.data.cameras.remove(c)
    return webp, packed


def volumetric_wisp_material(name, seed):
    """Bölge açılırken etrafa dağılan serin mavi-gri hacimsel bulut tülü malzemesi."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new

    out = N('ShaderNodeOutputMaterial')
    vol = N('ShaderNodeVolumePrincipled')
    vol.inputs['Anisotropy'].default_value = 0.40

    tc = N('ShaderNodeTexCoord')
    sep = N('ShaderNodeSeparateXYZ')
    cr = N('ShaderNodeValToRGB')
    cr.color_ramp.interpolation = 'EASE'
    cr.color_ramp.elements[0].position = 0.05
    cr.color_ramp.elements[0].color = (0.24, 0.36, 0.48, 1.0)
    e_mid = cr.color_ramp.elements.new(0.48)
    e_mid.color = (0.54, 0.68, 0.80, 1.0)
    cr.color_ramp.elements[2].position = 0.90
    cr.color_ramp.elements[2].color = (0.80, 0.89, 0.95, 1.0)
    L(tc.outputs['Generated'], sep.inputs['Vector'])
    L(sep.outputs['Z'], cr.inputs['Fac'])
    L(cr.outputs['Color'], vol.inputs['Color'])

    attr = N('ShaderNodeAttribute')
    attr.attribute_name = 'density'
    noise = N('ShaderNodeTexNoise')
    noise.noise_dimensions = '4D'
    noise.inputs['W'].default_value = seed * 3.71
    noise.inputs['Scale'].default_value = 2.1
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Roughness'].default_value = 0.56
    L(tc.outputs['Object'], noise.inputs['Vector'])

    nm = N('ShaderNodeMapRange'); nm.clamp = True
    nm.inputs['From Min'].default_value = 0.22; nm.inputs['From Max'].default_value = 0.82
    nm.inputs['To Min'].default_value = -0.26; nm.inputs['To Max'].default_value = 0.12
    L(noise.outputs['Fac'], nm.inputs['Value'])

    add_n = N('ShaderNodeMath'); add_n.operation = 'ADD'
    L(attr.outputs['Fac'], add_n.inputs[0]); L(nm.outputs['Result'], add_n.inputs[1])

    dmap = N('ShaderNodeMapRange'); dmap.interpolation_type = 'SMOOTHSTEP'; dmap.clamp = True
    dmap.inputs['From Min'].default_value = 0.08; dmap.inputs['From Max'].default_value = 0.70
    dmap.inputs['To Min'].default_value = 0.0; dmap.inputs['To Max'].default_value = 6.2
    L(add_n.outputs['Value'], dmap.inputs['Value'])
    L(dmap.outputs['Result'], vol.inputs['Density'])

    if 'Emission Color' in vol.inputs and 'Emission Strength' in vol.inputs:
        vol.inputs['Emission Color'].default_value = (0.45, 0.62, 0.76, 1.0)
        em = N('ShaderNodeMapRange'); em.clamp = True
        em.inputs['From Min'].default_value = 0.10; em.inputs['From Max'].default_value = 0.70
        em.inputs['To Min'].default_value = 0.0; em.inputs['To Max'].default_value = 0.16
        L(attr.outputs['Fac'], em.inputs['Value'])
        L(em.outputs['Result'], vol.inputs['Emission Strength'])

    L(vol.outputs['Volume'], out.inputs['Volume'])
    return m


def _build_wisp_volume(coll, idx, rng, mat):
    mb = bpy.data.metaballs.new(f'mb_wisp_{idx}')
    mb.resolution = 0.08; mb.render_resolution = 0.068; mb.threshold = 0.58
    lobes = [(0.0, 0.0, 0.28, 1.10, 0.78, 0.42),
             (-0.76, 0.18, 0.24, 0.78, 0.62, 0.36),
             (0.78, -0.14, 0.22, 0.76, 0.60, 0.34)]
    for j in range(5):
        ang = (j / 5.0) * 6.283 + rng.uniform(-0.3, 0.3)
        dist = rng.uniform(0.55, 0.90)
        lobes.append((math.cos(ang) * dist * 1.12, math.sin(ang) * dist * 0.78, rng.uniform(0.14, 0.32),
                      rng.uniform(0.46, 0.68), rng.uniform(0.40, 0.58), rng.uniform(0.24, 0.36)))
    for (x, y, z, rx, ry, rz) in lobes:
        el = mb.elements.new(type='ELLIPSOID')
        el.co = (x, y, z); el.radius = 1.0; el.size_x, el.size_y, el.size_z = rx, ry, rz; el.stiffness = 2.4
    meta_ob = bpy.data.objects.new(f'meta_wisp_{idx}', mb)
    coll.objects.link(meta_ob); bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    mesh_data = bpy.data.meshes.new_from_object(meta_ob.evaluated_get(deps))
    coll.objects.unlink(meta_ob); bpy.data.objects.remove(meta_ob); bpy.data.metaballs.remove(mb)

    src_ob = bpy.data.objects.new(f'wisp_src_{idx}', mesh_data)
    coll.objects.link(src_ob); src_ob.parent = MIRROR
    src_ob.rotation_euler = (0, 0, -math.pi / 4 + rng.uniform(-0.2, 0.2))
    bpy.context.view_layer.update()
    bbox = proj_bbox([src_ob], (0, 0, 0), shadow=False)
    src_ob.hide_render = True
    bbox = [bbox[0] - 0.56, bbox[1] + 0.56, bbox[2] - 0.56, bbox[3] + 0.56]

    vol_data = bpy.data.volumes.new(f'vol_wisp_{idx}')
    vol_ob = bpy.data.objects.new(f'wisp_vol_{idx}', vol_data)
    coll.objects.link(vol_ob); vol_ob.parent = MIRROR; vol_ob.data.materials.append(mat)

    m2v = vol_ob.modifiers.new('m2v', 'MESH_TO_VOLUME')
    m2v.object = src_ob; m2v.resolution_mode = 'VOXEL_AMOUNT'
    m2v.voxel_amount = 96 if FAST else 112; m2v.interior_band_width = 0.55; m2v.density = 1.0

    tex1 = bpy.data.textures.new(f'wdisp1_{idx}', type='CLOUDS')
    tex1.noise_scale = 0.72; tex1.noise_depth = 3
    vd1 = vol_ob.modifiers.new('disp1', 'VOLUME_DISPLACE')
    vd1.texture = tex1; vd1.texture_map_mode = 'LOCAL'; vd1.strength = 0.40; vd1.texture_mid_level = (0.48, 0.48, 0.48)
    return vol_ob, bbox, [tex1]


def _trim_cloud_png(path, fit=CLOUD_FIT, pad=10):
    a, w, h = read_px(path)
    on = a[..., 3] > 0.012
    ys = np.where(on.any(1))[0]; xs = np.where(on.any(0))[0]
    if len(ys) and len(xs):
        y0 = max(0, int(ys[0]) - pad); y1 = min(h, int(ys[-1]) + 1 + pad)
        x0 = max(0, int(xs[0]) - pad); x1 = min(w, int(xs[-1]) + 1 + pad)
        a = np.ascontiguousarray(a[y0:y1, x0:x1]); h, w = a.shape[:2]
    if max(w, h) > fit:
        s = fit / max(w, h); nw, nh = max(2, round(w * s)), max(2, round(h * s))
        a[..., :3] *= a[..., 3:4]
        im = bpy.data.images.new('c_rs', w, h, alpha=True, float_buffer=True)
        im.pixels.foreach_set(a.ravel()); im.scale(nw, nh)
        b = np.empty(nw * nh * 4, np.float32); im.pixels.foreach_get(b); bpy.data.images.remove(im)
        a = b.reshape(nh, nw, 4); al = a[..., 3:4]
        a[..., :3] = np.where(al > 1e-4, a[..., :3] / np.maximum(al, 1e-4), 0.0)
        a = np.clip(a, 0.0, 1.0); w, h = nw, nh
    out = bpy.data.images.new('c_out', w, h, alpha=True)
    out.pixels.foreach_set(a.ravel()); out.filepath_raw = path; out.file_format = 'PNG'; out.save()
    bpy.data.images.remove(out)
    return w, h


def _save_shader_sim_preview(packed):
    """Hem yumuşak ipeksi geçişi hem kabarık 3D bulut kubbelerini gösteren 2x2 döşeli önizleme (dikiş testi dahil)."""
    N = 512
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    wave = 0.60 + 0.07 * np.sin(xx * 9.5 + 0.6) + 0.04 * np.cos(xx * 18.0 - 1.2)
    raw = np.clip((wave - yy) / 0.34, 0.0, 1.0)
    raw = raw * raw * (3.0 - 2.0 * raw)

    h = packed.shape[0]
    u1 = ((xx * 1.60) % 1.0 * h).astype(np.int32) % h
    v1 = ((yy * 1.60) % 1.0 * h).astype(np.int32) % h
    u2 = (((xx * 2.40 + 0.37) % 1.0) * h).astype(np.int32) % h
    v2 = (((yy * 2.40 + 0.21) % 1.0) * h).astype(np.int32) % h
    c1 = packed[v1, u1, 0]
    c2 = packed[v2, u2, 1]
    wisp = packed[v2, u2, 2]

    cloud_h = c1 * 0.62 + c2 * 0.30 + wisp * 0.08
    rim = np.clip(raw / 0.42, 0, 1) * np.clip((1.0 - raw) / 0.42, 0, 1)
    f = np.clip(raw + (cloud_h - 0.48) * 0.50 * rim, 0.0, 1.0)

    mist_a = np.clip((f - 0.02) / 0.56, 0, 1); mist_a = mist_a * mist_a * (3.0 - 2.0 * mist_a)
    body_a = np.clip((f - 0.24) / 0.60, 0, 1); body_a = body_a * body_a * (3.0 - 2.0 * body_a)

    # Dış kenar: zarif, yumuşak sis bulutu geçişi
    mt = np.clip((cloud_h - 0.14) / 0.76, 0, 1); mt = mt * mt * (3.0 - 2.0 * mt)
    mist_rgb = np.stack([0.34 + 0.38 * mt, 0.46 + 0.35 * mt, 0.57 + 0.31 * mt], -1)

    # İç bulut denizi: kadifemsi gece laciverti vadiler + puf puf kabarık ay-gümüşü bulut kubbeleri!
    ct = np.clip((c1 * 0.66 + c2 * 0.34 - 0.12) / 0.78, 0, 1)
    ct = ct * ct * (3.0 - 2.0 * ct)
    abyss_rgb = np.stack([
        0.044 + 0.245 * ct + 0.045 * wisp * ct,
        0.076 + 0.340 * ct + 0.060 * wisp * ct,
        0.124 + 0.415 * ct + 0.072 * wisp * ct,
    ], -1)

    fog_rgb = mist_rgb * (1.0 - body_a[..., None]) + abyss_rgb * body_a[..., None]
    alpha = np.clip(mist_a * (0.62 + 0.38 * cloud_h) + body_a * 0.992, 0.0, 0.994)[..., None]

    bg = np.zeros((N, N, 3), np.float32)
    bg[..., 0] = 0.24; bg[..., 1] = 0.36; bg[..., 2] = 0.13
    comp = fog_rgb * alpha + bg * (1.0 - alpha)
    out = np.concatenate([comp, np.ones((N, N, 1), np.float32)], -1)
    im = bpy.data.images.new('fog_sim_prev', N, N, alpha=True)
    im.pixels.foreach_set(out[::-1].ravel())
    im.filepath_raw = os.path.join(TMP, 'clouds_preview.png')
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


def render_clouds(man):
    os.makedirs(CLOUD_DIR, exist_ok=True)
    cy = sc.cycles
    sun_ob = bpy.data.objects['Sun']
    sun_d = sun_ob.data
    bgn = sc.world.node_tree.nodes['Background']

    saved = (
        cy.samples, cy.volume_bounces,
        getattr(cy, 'volume_step_rate', 1.0), getattr(cy, 'volume_max_steps', 1024),
        getattr(cy, 'denoising_input_passes', 'RGB_ALBEDO_NORMAL'),
        getattr(cy, 'denoiser', 'OPTIX'),
        sc.view_settings.exposure,
        sun_d.energy, sun_d.angle, tuple(sun_d.color),
        tuple(bgn.inputs[0].default_value), bgn.inputs[1].default_value,
    )

    cy.samples = 48 if FAST else (160 if QUALITY == 'ultra' else 80)
    cy.volume_bounces = 6 if FAST else (10 if QUALITY == 'ultra' else 8)
    try:
        cy.volume_step_rate = 0.72 if FAST else (0.40 if QUALITY == 'ultra' else 0.55)
        cy.volume_max_steps = 768 if QUALITY == 'ultra' else 512
        cy.denoising_input_passes = 'RGB'
        cy.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.view_settings.exposure = 0.22

    noise_webp, packed = _render_seamless_fog_noise(os.path.join(CLOUD_DIR, 'fog_noise.webp'))
    man['fogNoise'] = {'file': rel(noise_webp), 'w': FOG_NOISE_RES, 'h': FOG_NOISE_RES}
    print('FOG_NOISE', FOG_NOISE_RES, 'x', FOG_NOISE_RES, rel(noise_webp))
    _save_shader_sim_preview(packed)

    sun_d.energy = 4.6
    sun_d.angle = math.radians(18)
    sun_d.color = (0.76, 0.88, 1.0)
    bgn.inputs[0].default_value = (0.34, 0.48, 0.64, 1.0)
    bgn.inputs[1].default_value = 0.62

    man['clouds'] = []
    for i in range(CLOUD_WISPS):
        rng = random.Random(910 + i * 71)
        coll = new_coll(f'clouds_{i}')
        mat = volumetric_wisp_material(f'wisp_vol_mat_{i}', i + 1)
        _, bbox, textures = _build_wisp_volume(coll, i, rng, mat)
        png = os.path.join(CLOUD_DIR, f'cloud_{i}.png')
        render_view(png, [coll], (0, 0, 0), shadow=False, pad=4, bbox=bbox, fit=CLOUD_FIT + 64)
        w, h = _trim_cloud_png(png, fit=CLOUD_FIT)
        webp = to_webp(png)
        os.remove(png)
        man['clouds'].append({'file': rel(webp), 'w': w, 'h': h, 'kind': 'wisp'})
        drop_coll(coll)
        for v in list(bpy.data.volumes):
            if v.users == 0:
                bpy.data.volumes.remove(v)
        for tx in textures:
            if tx.users == 0:
                bpy.data.textures.remove(tx)
        if mat.users == 0:
            bpy.data.materials.remove(mat)
        print('WISP', i, w, 'x', h)

    for j in range(CLOUD_WISPS, 16):
        old = os.path.join(CLOUD_DIR, f'cloud_{j}.webp')
        if os.path.exists(old):
            os.remove(old)

    (cy.samples, cy.volume_bounces, vsr, vms, dip, den, sc.view_settings.exposure,
     sun_d.energy, sun_d.angle, sun_d.color, bgn_col, bgn_str) = saved
    try:
        cy.volume_step_rate, cy.volume_max_steps = vsr, vms
        cy.denoising_input_passes, cy.denoiser = dip, den
    except Exception:
        pass
    bgn.inputs[0].default_value = bgn_col
    bgn.inputs[1].default_value = bgn_str
