# Kule İttifakı — ŞEFFAF OKYANUSLU & %60 FERAH ÇAYIRLI NORTHGARD 3D BLENDER CYCLES OPTIX KITA MOTORU
# • Ada dışı okyanus %100 şeffaftır (RGBA feathering -> dikdörtgen kesik İMKÂNSIZ! Altta sonsuz canlı 4D okyanus akar!)
# • Northgard "%60 Temiz Çayır" Kuralı: her bölgenin ortası ferah yeşil çayır; dağlar -%75, ağaçlar -%60 (yalnız koruluk kümeleri!)
# • 3 mevsim (İlkbahar/Yaz, Altın Sonbahar, Donmuş Göllü Kış) -> 4×3 WebP RGBA karolar + 2048px genel görünüm

CONT_WORLD_SCALE = 5.0
CONT_SEED_DEFAULT = 254052


def _l_to_g(lx, ly):
    wx = lx * CONT_WORLD_SCALE
    wy = ly * CONT_WORLD_SCALE
    return (wx / 48.0 + wy / TH2) * 0.5, (wy / TH2 - wx / 48.0) * 0.5


def _g_to_l(gx, gy):
    return (gx - gy) * 48.0 / CONT_WORLD_SCALE, (gx + gy) * TH2 / CONT_WORLD_SCALE


def _pts_in_poly_np(px, py, poly):
    n = len(poly)
    inside = np.zeros(px.shape, dtype=bool)
    x1, y1 = poly[-1][0], poly[-1][1]
    for i in range(n):
        x2, y2 = poly[i][0], poly[i][1]
        cond = (y1 > py) != (y2 > py)
        if np.any(cond):
            xint = (x2 - x1) * (py - y1) / ((y2 - y1) if abs(y2 - y1) > 1e-9 else 1e-9) + x1
            inside ^= cond & (px < xint)
        x1, y1 = x2, y2
    return inside


def _min_seg_dist_np(px, py, segs, max_pad=260.0):
    best2 = np.full(px.shape, 1e12, dtype=np.float32)
    for ax, ay, bx, by in segs:
        xlo, xhi = min(ax, bx) - max_pad, max(ax, bx) + max_pad
        ylo, yhi = min(ay, by) - max_pad, max(ay, by) + max_pad
        m = (px >= xlo) & (px <= xhi) & (py >= ylo) & (py <= yhi)
        if not np.any(m):
            continue
        mx, my = px[m], py[m]
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy
        if l2 < 1e-6:
            d2 = (mx - ax) ** 2 + (my - ay) ** 2
        else:
            t = np.clip(((mx - ax) * dx + (my - ay) * dy) / l2, 0.0, 1.0)
            d2 = (mx - (ax + t * dx)) ** 2 + (my - (ay + t * dy)) ** 2
        best2[m] = np.minimum(best2[m], d2)
    return np.sqrt(best2)


def _load_continent_geo():
    for cand in (os.path.join(TMP, 'continent_geo.json'), os.path.join(ROOT, 'art', '_tmp', 'continent_geo.json')):
        if os.path.exists(cand):
            with open(cand, 'r', encoding='utf-8') as fh:
                return json.load(fh)
    raise FileNotFoundError('Kıta geometrisi bulunamadı (continent_geo.json)')


def _make_continent_ground_mat(season='spring'):
    """3D kabartmalı Northgard ada zemin shader'ı:
       • Eğim kayası (Normal.Z < 0.92 -> dik falez/vadi duvarlarında kuzey arduvaz kayası açığa çıkar!)
       • Gerçek Cycles Ambient Occlusion (dağ etekleri, kıyı yar'ları ve nehir vadilerinde derin gölge!)
       • Yükseklik tonlaması (Position.Z) + kıyı dışı şeffaf erime (MaskA.Alpha)."""
    m = bpy.data.materials.new(f'cont_ground_{season}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()

    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']
    geom = N.new('ShaderNodeNewGeometry')

    vc_bio = N.new('ShaderNodeVertexColor')
    vc_bio.layer_name = 'BiomeCol'
    vc_msk = N.new('ShaderNodeVertexColor')
    vc_msk.layer_name = 'MaskA'
    sep = N.new('ShaderNodeSeparateColor')
    Lk.new(vc_msk.outputs['Color'], sep.inputs['Color'])

    n_macro = noise(nt, vec, 0.14, detail=5, rough=0.56)
    n_med = noise(nt, vec, 0.55, detail=6, rough=0.58)
    n_turf = noise(nt, vec, 2.6, detail=6, rough=0.60)
    n_blade = noise(nt, vec, 14.0, detail=5, rough=0.62)
    n_rock = noise(nt, vec, 3.8, detail=8, rough=0.68)

    # Gözü dinlendiren kadifemsi çayır geçişleri
    col = mul_color(nt, vc_bio.outputs['Color'], maprange(nt, n_macro, 0.76, 1.26))
    col = mul_color(nt, col, maprange(nt, n_turf, 0.87, 1.15))
    col = mul_color(nt, col, maprange(nt, n_blade, 0.90, 1.10))

    if season == 'autumn':
        sun_patch = maprange(nt, n_med, -0.18, 0.72)
        sun_patch.node.clamp = True
        warm_grass = mix_color(nt, n_turf, (0.44, 0.24, 0.042), (0.60, 0.36, 0.068))
        col = mix_color(nt, sun_patch, col, warm_grass)
    elif season == 'summer':
        sun_patch = maprange(nt, n_med, -0.16, 0.74)
        sun_patch.node.clamp = True
        warm_grass = mix_color(nt, n_turf, (0.20, 0.32, 0.042), (0.34, 0.40, 0.058))
        col = mix_color(nt, sun_patch, col, warm_grass)
    elif season == 'frost':
        # Erken kırağı: yalnızca soğuk/rüzgarlı yamalara ince gümüşi kırağı serpilir, çayır alttan nefes alır!
        frost_patch = maprange(nt, n_macro, 0.38, 0.76)
        frost_patch.node.clamp = True
        frost_c = mix_color(nt, n_turf, (0.44, 0.50, 0.56), (0.62, 0.68, 0.74))
        col = mix_color(nt, frost_patch, col, frost_c)
    elif season == 'winter':
        # Yumuşatılmış kuzey kışı: kör edici bembeyaz yerine yama yama soft kar + alttan doğal tundra dokusu
        snow_patch = maprange(nt, n_macro, 0.22, 0.72)
        snow_patch.node.clamp = True
        soft_snow = mix_color(nt, n_turf, (0.56, 0.63, 0.72), (0.72, 0.78, 0.85))
        col = mix_color(nt, snow_patch, col, soft_snow)
    else:
        sun_patch = maprange(nt, n_med, -0.22, 0.68)
        sun_patch.node.clamp = True
        warm_grass = mix_color(nt, n_turf, (0.14, 0.28, 0.036), (0.24, 0.36, 0.056))
        col = mix_color(nt, sun_patch, col, warm_grass)

    # Yumuşak patikalar (MaskA.G)
    dirt_add = N.new('ShaderNodeMath')
    dirt_add.operation = 'MULTIPLY_ADD'
    Lk.new(n_turf, dirt_add.inputs[0])
    dirt_add.inputs[1].default_value = 0.42
    Lk.new(sep.outputs['Green'], dirt_add.inputs[2])
    dirt_ramp = N.new('ShaderNodeMapRange')
    dirt_ramp.clamp = True
    dirt_ramp.interpolation_type = 'SMOOTHSTEP'
    dirt_ramp.inputs['From Min'].default_value = 0.50
    dirt_ramp.inputs['From Max'].default_value = 0.90
    Lk.new(dirt_add.outputs[0], dirt_ramp.inputs['Value'])
    dirt_c = mix_color(nt, n_blade,
                       (0.14, 0.11, 0.064) if season != 'winter' else (0.42, 0.48, 0.56),
                       (0.24, 0.19, 0.112) if season != 'winter' else (0.62, 0.70, 0.80))
    col = mix_color(nt, dirt_ramp.outputs['Result'], col, dirt_c)

    # Kıyı kumu / çakılı (MaskA.R)
    sand_add = N.new('ShaderNodeMath')
    sand_add.operation = 'MULTIPLY_ADD'
    Lk.new(n_turf, sand_add.inputs[0])
    sand_add.inputs[1].default_value = 0.34
    Lk.new(sep.outputs['Red'], sand_add.inputs[2])
    sand_ramp = N.new('ShaderNodeMapRange')
    sand_ramp.clamp = True
    sand_ramp.interpolation_type = 'SMOOTHSTEP'
    sand_ramp.inputs['From Min'].default_value = 0.46
    sand_ramp.inputs['From Max'].default_value = 0.86
    Lk.new(sand_add.outputs[0], sand_ramp.inputs['Value'])
    sand_c = mix_color(nt, n_blade,
                       (0.22, 0.18, 0.12) if season != 'winter' else (0.34, 0.40, 0.48),
                       (0.36, 0.31, 0.21) if season != 'winter' else (0.58, 0.66, 0.76))
    col = mix_color(nt, sand_ramp.outputs['Result'], col, sand_c)

    # EĞİM KAYASI (Slope-based Cliff Rock): Normal.Z < 0.92 olan dik kıyı yar'ı, vadi ve sırt yamaçları arduvaz kayaya döner!
    sep_n = N.new('ShaderNodeSeparateXYZ')
    Lk.new(geom.outputs['Normal'], sep_n.inputs['Vector'])
    slope_ramp = N.new('ShaderNodeMapRange')
    slope_ramp.clamp = True
    slope_ramp.interpolation_type = 'SMOOTHSTEP'
    slope_ramp.inputs['From Min'].default_value = 0.72
    slope_ramp.inputs['From Max'].default_value = 0.93
    slope_ramp.inputs['To Min'].default_value = 1.0
    slope_ramp.inputs['To Max'].default_value = 0.0
    Lk.new(sep_n.outputs['Z'], slope_ramp.inputs['Value'])
    cliff_col = mix_color(nt, n_rock,
                          (0.11, 0.14, 0.18) if season != 'winter' else (0.16, 0.21, 0.28),
                          (0.24, 0.28, 0.34) if season != 'winter' else (0.34, 0.40, 0.48))
    col = mix_color(nt, slope_ramp.outputs['Result'], col, cliff_col)

    # Islak kıyı koyulaşması (MaskA.B)
    wet_dark = mix_color(nt, sep.outputs['Blue'], (1.0, 1.0, 1.0), (0.44, 0.48, 0.52))
    col = mul_color(nt, col, wet_dark)

    # GERÇEK CYCLES AMBIENT OCCLUSION: falez dipleri, nehir yatakları ve dağ eteklerinde heykelimsi 3D derinlik!
    ao = N.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.only_local = False
    ao.inputs['Distance'].default_value = 3.2
    ao_ramp = N.new('ShaderNodeMapRange')
    ao_ramp.clamp = True
    ao_ramp.inputs['From Min'].default_value = 0.22
    ao_ramp.inputs['From Max'].default_value = 1.0
    ao_ramp.inputs['To Min'].default_value = 0.54
    ao_ramp.inputs['To Max'].default_value = 1.0
    Lk.new(ao.outputs['AO'], ao_ramp.inputs['Value'])
    ao_col = mix_color(nt, ao_ramp.outputs['Result'], (0.50, 0.56, 0.66), (1.0, 1.0, 1.0))
    col = mul_color(nt, col, ao_col)

    if season == 'winter':
        bsdf_set(bs, **{'Coat Weight': 0.14, 'Coat Roughness': 0.36})

    Lk.new(col, bs.inputs['Base Color'])
    bsdf_set(bs, **{'Roughness': 0.78 if season == 'winter' else 0.88, 'Specular IOR Level': 0.18})

    # KRİTİK: MaskA.Alpha = ada şeffaflık maskesi (deniz tabanı kıyıdan uzaklaşınca 0.0'a pürüzsüzce erir!)
    Lk.new(vc_msk.outputs['Alpha'], bs.inputs['Alpha'])

    # Çayır + kayalık eğimlerde daha güçlü mikro kabartma bump'ı
    bump_h = mix_color(nt, slope_ramp.outputs['Result'], n_blade, n_rock)
    sep_bh = N.new('ShaderNodeSeparateColor')
    Lk.new(bump_h, sep_bh.inputs['Color'])
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.58
    bp.inputs['Distance'].default_value = 0.06
    Lk.new(sep_bh.outputs['Red'], bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])

    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m


def _make_continent_water_mat(season='spring'):
    """Şeffaf Kıyı Sahanlığı + Canlı İç Buzul Gölleri Shader'ı!
       WInfo: R = derinlik, G = iç göl/nehir (1=iç, 0=kıyı sahanlığı), B = köpük, A = dış kıyı alfa sönümü (0=sonsuz okyanusa erir!)."""
    m = bpy.data.materials.new(f'cont_water_{season}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()

    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']

    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = 'WInfo'
    sep = N.new('ShaderNodeSeparateColor')
    Lk.new(vc.outputs['Color'], sep.inputs['Color'])

    n_chop = noise(nt, vec, 1.2, detail=6, rough=0.58)
    n_foam = noise(nt, vec, 3.0, detail=7, rough=0.64)

    # Kıyı sahanlığı: sığ turkuaz -> orta fiyort camgöbeği (dış kenarda alfa=0 ile sonsuz okyanusa kaynaşır!)
    shelf_col = mix_color(nt, sep.outputs['Red'],
                          (0.068, 0.225, 0.255) if season != 'winter' else (0.095, 0.205, 0.265),
                          (0.018, 0.068, 0.115) if season != 'winter' else (0.015, 0.052, 0.092))

    # İç buzul gölleri: kıyıda turkuaz, merkezde derin safir!
    lake_ramp = N.new('ShaderNodeValToRGB')
    lake_ramp.color_ramp.interpolation = 'EASE'
    lel = lake_ramp.color_ramp.elements
    lel[0].position = 0.0
    lel[0].color = (0.068, 0.215, 0.235, 1.0)
    lel[1].position = 0.44
    lel[1].color = (0.014, 0.062, 0.132, 1.0)
    Lk.new(sep.outputs['Red'], lake_ramp.inputs['Fac'])
    lake_col = mul_color(nt, lake_ramp.outputs['Color'], maprange(nt, n_chop, 0.82, 1.22))

    water_col = mix_color(nt, sep.outputs['Green'], shelf_col, lake_col)

    # Organik beyaz kıyı dalga köpüğü
    foam_mul = N.new('ShaderNodeMath')
    foam_mul.operation = 'MULTIPLY'
    Lk.new(sep.outputs['Blue'], foam_mul.inputs[0])
    Lk.new(maprange(nt, n_foam, 0.28, 1.55), foam_mul.inputs[1])
    foam_ramp = N.new('ShaderNodeMapRange')
    foam_ramp.clamp = True
    foam_ramp.interpolation_type = 'SMOOTHSTEP'
    foam_ramp.inputs['From Min'].default_value = 0.36
    foam_ramp.inputs['From Max'].default_value = 0.86
    Lk.new(foam_mul.outputs[0], foam_ramp.inputs['Value'])
    col = mix_color(nt, foam_ramp.outputs['Result'], water_col, (0.72, 0.84, 0.89))

    if season == 'winter':
        vor_ice = N.new('ShaderNodeTexVoronoi')
        vor_ice.feature = 'DISTANCE_TO_EDGE'
        vor_ice.inputs['Scale'].default_value = 1.9
        Lk.new(vec, vor_ice.inputs['Vector'])
        crack = N.new('ShaderNodeMapRange')
        crack.clamp = True
        crack.inputs['From Min'].default_value = 0.0
        crack.inputs['From Max'].default_value = 0.075
        crack.inputs['To Min'].default_value = 1.0
        crack.inputs['To Max'].default_value = 0.0
        Lk.new(vor_ice.outputs['Distance'], crack.inputs['Value'])
        ice_base = mix_color(nt, n_chop, (0.34, 0.56, 0.72), (0.66, 0.82, 0.93))
        ice_col = mix_color(nt, crack.outputs['Result'], ice_base, (0.92, 0.97, 1.0))
        col = mix_color(nt, sep.outputs['Green'], col, ice_col)

    Lk.new(col, bs.inputs['Base Color'])
    bsdf_set(bs, **{'Roughness': 0.24, 'IOR': 1.18, 'Specular IOR Level': 0.14})

    # Şeffaf dış kıyı sönümü: WInfo.Alpha (iç göllerde 0.96, dış kıyı sahanlığında 0.85 -> 0.0 yumuşak geçiş!)
    Lk.new(vc.outputs['Alpha'], bs.inputs['Alpha'])

    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.42
    bp.inputs['Distance'].default_value = 0.14
    Lk.new(n_chop, bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])
    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m


def _oriented_bridge(mb, bx, by, ax, ay, prng, length=3.2):
    a = Vector((ax, ay, 0.0)).normalized()
    p = Vector((-a.y, a.x, 0.0))
    c = Vector((bx, by, 0.0))
    L = length
    W_DECK = 0.66
    n = 16
    arch = lambda t: 0.08 + 0.26 * math.cos(math.pi * t / L)
    slate_hi = (0.34, 0.41, 0.49)
    slate_lo = (0.22, 0.28, 0.35)
    oak_dk = (0.22, 0.14, 0.08)
    oak_md = (0.33, 0.22, 0.13)

    for sp_s in (-1, 1):
        sp = sp_s * (W_DECK + 0.06)
        for i in range(8):
            t = -L / 2 + (i + 0.5) * L / 8.0
            zt = arch(t) - 0.02
            h_wall = 0.16 if abs(t) < L * 0.24 else 0.46
            qc = c + a * t + p * sp + Vector((0, 0, zt - h_wall / 2))
            mb.obox(qc, a * (L / 16.0 + 0.02), p * 0.11, Vector((0, 0, h_wall / 2)),
                    jit(slate_hi if h_wall < 0.25 else slate_lo, prng, 0.09), 'cliff')
    for i in range(n):
        t = -L / 2 + (i + 0.5) * L / n
        cc = c + a * t + Vector((0, 0, arch(t)))
        mb.obox(cc, a * (L / n / 2 - 0.01), p * W_DECK, Vector((0, 0, 0.034)), jit(oak_md, prng, 0.14), 'woodh')
    for sp_s in (-1, 1):
        sp = sp_s * (W_DECK + 0.03)
        prev_b = None
        for i in range(5):
            t = -L / 2 + 0.12 + i * (L - 0.24) / 4.0
            base = c + a * t + p * sp + Vector((0, 0, arch(t) + 0.02))
            top = base + Vector((0, 0, 0.50))
            mb.box(base.x - 0.048, base.y - 0.048, base.z, base.x + 0.048, base.y + 0.048, top.z, oak_dk, 'wood')
            if prev_b is not None:
                mb.cyl(prev_b + Vector((0, 0, 0.44)), base + Vector((0, 0, 0.44)), 0.034, None, 6, oak_md, 'woodh')
                mb.cyl(prev_b + Vector((0, 0, 0.14)), base + Vector((0, 0, 0.14)), 0.024, None, 6, oak_dk, 'woodh')
                mb.cyl(prev_b + Vector((0, 0, 0.14)), base + Vector((0, 0, 0.44)), 0.018, None, 5, oak_md, 'woodh')
            prev_b = base
    for end_s in (-1, 1):
        ep = c + a * (end_s * (L / 2 + 0.15))
        for sp_s in (-1, 1):
            ap = ep + p * (sp_s * (W_DECK + 0.13))
            mb.obox(ap + Vector((0, 0, 0.18)), a * 0.22, p * 0.22, Vector((0, 0, 0.28)), slate_lo, 'cliff')
            mb.obox(ap + Vector((0, 0, 0.48)), a * 0.24, p * 0.24, Vector((0, 0, 0.05)), slate_hi, 'cliff')
            _bridge_brazier(mb, ap + Vector((0, 0, 0.53)), prng)


def _rune_circle(mb, cx, cy, z0, prng):
    slate = _slate_color(prng, 0.21, 0.29)
    _faceted_prism(mb, cx, cy, z0 - 0.06, 0.36, 0.85, 0.64, 7, prng, slate, 'cliff')
    mb.sphere((cx, cy, z0 + 0.42), 0.18, (1.0, 1.0, 1.4), (0.35, 0.88, 1.0), 'lamp', 8, 5)
    for k in range(5):
        a = k * (math.pi * 2 / 5.0) + prng.uniform(-0.15, 0.15)
        r = prng.uniform(2.0, 2.5)
        px, py = cx + math.cos(a) * r, cy + math.sin(a) * r
        h = prng.uniform(1.35, 2.05)
        _faceted_prism(mb, px, py, z0 - 0.10, h, 0.34, 0.15, 5, prng, jit(slate, prng, 0.10), 'cliff')
        mb.box(px - 0.035, py - 0.035, z0 + h * 0.35, px + 0.035, py + 0.035, z0 + h * 0.72, (0.42, 0.90, 1.0), 'lamp')


def _goblin_camp_landmark(mb, cx, cy, z0, prng):
    for k in range(8):
        a = k * (math.pi * 2 / 8.0)
        mb.rock((cx + math.cos(a) * 0.46, cy + math.sin(a) * 0.46, z0 + 0.05), (0.15, 0.13, 0.09), (0.20, 0.21, 0.22), 'cliff', 1, prng)
    mb.sphere((cx, cy, z0 + 0.10), 0.28, (1.1, 1.0, 0.45), (1.0, 0.42, 0.08), 'lamp', 8, 5)
    for k in range(3):
        a = k * 2.09 + 0.5
        px, py = cx + math.cos(a) * 1.9, cy + math.sin(a) * 1.9
        for j in range(-2, 3):
            ox, oy = -math.sin(a) * j * 0.22, math.cos(a) * j * 0.22
            mb.cyl((px + ox, py + oy, z0 - 0.08), (px + ox, py + oy, z0 + prng.uniform(0.82, 1.18)),
                   0.08, 0.02, 6, jit((0.26, 0.16, 0.09), prng, 0.14), 'wood')


def _mine_vein_landmark(mb, cx, cy, z0, prng):
    """Maden bölgesinin arka sırtında okunaklı 2-3'lü kayalık küme + parlayan altın damarları."""
    nordic_mountain(mb, cx - 1.3, cy - 1.4, z0, 1.85, 2.15, prng, snow=False)
    nordic_cliff(mb, cx + 1.1, cy - 1.1, z0, 1.25, 1.05, 1.35, prng)
    for k in range(5):
        a = prng.uniform(0, 6.283)
        r = prng.uniform(0.9, 2.2)
        ox, oy = cx + math.cos(a) * r, cy + math.sin(a) * r
        s = prng.uniform(0.22, 0.36)
        mb.rock((ox, oy, z0 + s * 0.22), (s * 1.15, s * 0.9, s * 0.75), (0.30, 0.35, 0.42), 'cliff', 1, prng, rough=0.32)
        if k % 2 == 0:
            mb.rock((ox + 0.06, oy + 0.06, z0 + s * 0.44), (s * 0.46, s * 0.36, s * 0.38), (0.90, 0.70, 0.22), 'gold', 1, prng, rough=0.28)


def _build_continent_scene(coll, geo, season='spring'):
    prng = random.Random(geo['seed'] + (101 if season == 'winter' else 7))
    np_rng = np.random.default_rng(geo['seed'] + (101 if season == 'winter' else 7))

    world_w = float(geo['worldW'])
    world_h = float(geo['worldH'])
    zones = geo['zones']
    edges = geo['edges']
    roads = geo.get('roads', [])

    gc_x, gc_y = _l_to_g(world_w * 0.5, world_h * 0.5)
    half_u = (world_w * CONT_WORLD_SCALE * 0.5) / PPU1
    half_v = (world_h * CONT_WORLD_SCALE * 0.5) / PPU1
    half_w = half_v / math.sin(ELEV)
    pad_u, pad_w = 8.0, 10.0

    nu = 320 if FAST else 560
    nw = 290 if FAST else 500
    us = np.linspace(-(half_u + pad_u), half_u + pad_u, nu + 1, dtype=np.float32)
    ws = np.linspace(-(half_w + pad_w), half_w + pad_w, nw + 1, dtype=np.float32)
    uu, ww = np.meshgrid(us, ws, indexing='ij')
    gx = (gc_x + (uu + ww) / SQ2).ravel()
    gy = (gc_y + (ww - uu) / SQ2).ravel()
    lx, ly = _g_to_l(gx, gy)
    n_pts = len(gx)

    zone_id = np.full(n_pts, -1, dtype=np.int32)
    for z in zones:
        poly = z['poly']
        xs = [pt[0] for pt in poly]
        ys = [pt[1] for pt in poly]
        m = (lx >= min(xs) - 1.0) & (lx <= max(xs) + 1.0) & (ly >= min(ys) - 1.0) & (ly <= max(ys) + 1.0)
        if not np.any(m):
            continue
        hit = _pts_in_poly_np(lx[m], ly[m], poly)
        zone_id[np.flatnonzero(m)[hit]] = z['id']

    in_land = zone_id >= 0
    coast_segs, river_segs = [], []
    for e in edges:
        pts = e['path']
        for i in range(len(pts) - 1):
            seg = (pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
            if e['zoneB'] == -1:
                coast_segs.append(seg)
            elif e['kind'] in ('river', 'bridge'):
                river_segs.append(seg)

    road_segs = []
    for a_id, b_id in roads:
        za, zb = zones[a_id], zones[b_id]
        mx = (za['cx'] + zb['cx']) * 0.5 + (14.0 if a_id % 2 == 0 else -14.0)
        my = (za['cy'] + zb['cy']) * 0.5 + (-12.0 if b_id % 2 == 0 else 12.0)
        road_segs.append((za['cx'], za['cy'], mx, my))
        road_segs.append((mx, my, zb['cx'], zb['cy']))

    d_coast_l = _min_seg_dist_np(lx, ly, coast_segs, max_pad=640.0)
    L_TO_M = CONT_WORLD_SCALE / PPU1
    sd_land = np.where(in_land, d_coast_l * L_TO_M, -d_coast_l * L_TO_M)
    coast_wob = (0.46 * np.sin(0.28 * gx + 0.21 * gy + 0.7) * np.cos(0.24 * gy - 0.19 * gx)
                 + 0.20 * np.sin(0.75 * gx - 0.62 * gy + 1.8))
    sd_eff = sd_land + coast_wob * np.clip(1.0 - np.abs(sd_land) / 4.5, 0.0, 1.0)

    lake_depth = np.zeros(n_pts, dtype=np.float32)
    lake_bank = np.zeros(n_pts, dtype=np.float32)
    lake_zones = [z for z in zones if z['biome'] == 'lake_fish']
    for lz in lake_zones:
        dx_m = (lx - lz['cx']) * L_TO_M
        dy_m = (ly - lz['cy']) * L_TO_M
        ang = np.arctan2(dy_m, dx_m)
        rad = 4.35 + 0.80 * np.sin(ang * 3.0 + lz['id']) + 0.45 * np.cos(ang * 2.0 - lz['id'] * 0.7)
        dist = np.hypot(dx_m * 0.88, dy_m * 1.12)
        t_in = np.clip((rad - dist) / 1.15, 0.0, 1.0)
        t_in = t_in * t_in * (3.0 - 2.0 * t_in)
        lake_depth = np.maximum(lake_depth, t_in)
        lake_bank = np.maximum(lake_bank, np.clip(1.0 - np.abs(dist - rad) / 0.62, 0.0, 1.0))

    d_riv_m = _min_seg_dist_np(lx, ly, river_segs, max_pad=180.0) * L_TO_M if river_segs else np.full(n_pts, 99.0, np.float32)
    riv_wob = 0.26 * np.sin(0.45 * gx + 0.38 * gy) + 0.12 * np.cos(1.1 * gx - 0.9 * gy)
    riv_in = np.clip((1.12 - (d_riv_m + riv_wob)) / 0.68, 0.0, 1.0)
    riv_in = riv_in * riv_in * (3.0 - 2.0 * riv_in)
    riv_bank = np.clip(1.0 - np.abs(d_riv_m - 1.15) / 0.62, 0.0, 1.0)

    d_road_m = _min_seg_dist_np(lx, ly, road_segs, max_pad=140.0) * L_TO_M if road_segs else np.full(n_pts, 99.0, np.float32)
    road_wob = 0.34 * np.sin(0.35 * gx - 0.42 * gy) + 0.16 * np.cos(0.9 * gx + 0.7 * gy)
    road_m = np.clip((0.58 - (d_road_m + road_wob)) / 0.88, 0.0, 1.0) * 0.46 * (sd_eff > 1.4)

    # =====================================================================
    # SIFIR PARALAKS 3D KABARTMA YÜKSELTİ HARİTASI (Z = 0.0m Kara Referansı!)
    # • İnşa edilebilir tüm bölge merkezleri, başlangıç ovaları ve sınır tabanı Z = 0.0m (±0.08m)
    #   düzlemindedir → Phaser iso(gx,gy) ve redrawBorders 0 piksel kaymayla birebir oturur!
    # • Okyanus yüzeyi Z = -0.85m, deniz tabanı -2.20m'ye iner → kıyı boyunca dik 0.85m kayalık
    #   yar (escarpment) ve okyanus gölgesi oluşur!
    # • İnşa dışı sınır sırtları ve dağ etekleri +0.55..+1.35m kabararak dağ silsilelerini taşır!
    # =====================================================================
    water_z = -0.85
    sea_t = np.clip(-(sd_eff + 0.35) / 9.0, 0.0, 1.0)
    z_sea = -0.94 - 1.26 * (sea_t ** 0.78)

    # Kıyı yar'ı: sd_eff = -0.55m (deniz tabanı) → sd_eff = +0.75m (Z = 0.0m kara düzlemi!)
    escarp_t = np.clip((sd_eff + 0.55) / 1.30, 0.0, 1.0)
    escarp_s = escarp_t * escarp_t * (3.0 - 2.0 * escarp_t)

    # Doğal mikro çayır dalgalanması (±0.075m — sıfır paralaks hatası)
    micro_roll = (0.050 * np.sin(0.11 * gx + 0.09 * gy + 0.5) * np.cos(0.09 * gy - 0.08 * gx)
                  + 0.025 * np.sin(0.28 * gx - 0.24 * gy + 1.4))

    # İnşa edilemeyen sınır sırtları & maden/goblin eteklerinde 3D tepe kabartması (yol & merkez açıklıklar hariç!)
    min_d_center = np.full(n_pts, 99.0, dtype=np.float32)
    highland_boost = np.zeros(n_pts, dtype=np.float32)
    spawn_flat = np.zeros(n_pts, dtype=np.float32)
    for z in zones:
        dm = np.hypot((lx - z['cx']) * L_TO_M, (ly - z['cy']) * L_TO_M)
        r_clr = 7.6 if z['isSpawn'] else (5.8 if z['biome'] == 'forest' else 6.6)
        min_d_center = np.minimum(min_d_center, dm - r_clr)
        if z['isSpawn']:
            spawn_flat = np.maximum(spawn_flat, np.clip((7.8 - dm) / 2.2, 0.0, 1.0))
        elif z['biome'] in ('mine', 'goblin', 'rune'):
            # Bölge dış çeperindeki sırtlara ekstra heykelimsi kabartma
            ring_m = np.clip((dm - 5.8) / 2.8, 0.0, 1.0) * np.clip((11.5 - dm) / 3.0, 0.0, 1.0)
            highland_boost = np.maximum(highland_boost, ring_m * 0.72)

    ridge_mask = (np.clip(min_d_center / 3.0, 0.0, 1.0)
                  * np.clip((d_road_m - 1.5) / 1.8, 0.0, 1.0)
                  * np.clip((sd_eff - 1.4) / 1.8, 0.0, 1.0)
                  * (1.0 - spawn_flat))
    ridged_wave = (1.0 - np.abs(np.sin(0.22 * gx + 0.17 * gy + 0.8))) * (0.65 + 0.35 * np.cos(0.31 * gx - 0.27 * gy))
    z_land = micro_roll * (1.0 - spawn_flat * 0.75) + (ridge_mask * 0.78 + highland_boost * ridge_mask * 0.65) * (0.45 + 0.55 * ridged_wave)

    # Kara + kıyı yar'ı + deniz tabanını pürüzsüz birleştir
    z_arr = z_sea * (1.0 - escarp_s) + z_land * escarp_s
    # İç göller & nehir kanyonları (su yüzeyi Z = -0.85m, tabanı -1.55m -> belirgin 0.85m oyulmuş vadi kıyıları!)
    inland_water = np.maximum(lake_depth, riv_in)
    z_arr = z_arr * (1.0 - inland_water) + (-1.58 * lake_depth - 1.32 * riv_in * (1.0 - lake_depth)) * inland_water
    z_arr = z_arr.astype(np.float32)

    if season == 'winter':
        BIO_COL = {
            'plains': (0.46, 0.53, 0.61), 'forest': (0.34, 0.42, 0.50), 'fertile': (0.52, 0.59, 0.67),
            'lake_fish': (0.42, 0.50, 0.58), 'mine': (0.32, 0.38, 0.45), 'rune': (0.38, 0.46, 0.55), 'goblin': (0.28, 0.33, 0.39),
        }
    elif season == 'frost':
        BIO_COL = {
            'plains': (0.28, 0.29, 0.23), 'forest': (0.19, 0.22, 0.19), 'fertile': (0.34, 0.33, 0.26),
            'lake_fish': (0.24, 0.26, 0.24), 'mine': (0.23, 0.24, 0.24), 'rune': (0.25, 0.27, 0.28), 'goblin': (0.20, 0.20, 0.18),
        }
    elif season == 'summer':
        BIO_COL = {
            'plains': (0.118, 0.248, 0.036), 'forest': (0.068, 0.182, 0.030), 'fertile': (0.215, 0.292, 0.044),
            'lake_fish': (0.092, 0.218, 0.038), 'mine': (0.115, 0.198, 0.046), 'rune': (0.105, 0.195, 0.054), 'goblin': (0.112, 0.156, 0.038),
        }
    elif season == 'autumn':
        BIO_COL = {
            'plains': (0.34, 0.22, 0.045), 'forest': (0.24, 0.13, 0.030), 'fertile': (0.44, 0.28, 0.052),
            'lake_fish': (0.26, 0.19, 0.042), 'mine': (0.22, 0.17, 0.068), 'rune': (0.25, 0.18, 0.072), 'goblin': (0.18, 0.11, 0.036),
        }
    else:
        BIO_COL = {
            'plains': (0.076, 0.222, 0.032), 'forest': (0.046, 0.158, 0.028), 'fertile': (0.150, 0.272, 0.038),
            'lake_fish': (0.064, 0.192, 0.036), 'mine': (0.084, 0.172, 0.042), 'rune': (0.080, 0.172, 0.050), 'goblin': (0.086, 0.132, 0.036),
        }

    bio_rgb = np.zeros((n_pts, 3), dtype=np.float32)
    bio_w = np.full(n_pts, 1e-4, dtype=np.float32)
    for z in zones:
        dx_m = (lx - z['cx']) * L_TO_M
        dy_m = (ly - z['cy']) * L_TO_M
        d2 = dx_m * dx_m + dy_m * dy_m
        w = 1.0 / (d2 * d2 + 120.0)
        c = BIO_COL.get(z['biome'], BIO_COL['plains'])
        bio_rgb[:, 0] += w * c[0]
        bio_rgb[:, 1] += w * c[1]
        bio_rgb[:, 2] += w * c[2]
        bio_w += w
    bio_rgb /= bio_w[:, None]

    shore_sand = np.maximum(np.clip(1.0 - np.abs(sd_eff - 0.25) / 0.80, 0.0, 1.0), np.maximum(lake_bank * 0.48, riv_bank * 0.48))
    seabed_m = np.clip(-(sd_eff + 0.15) / 1.4, 0.0, 1.0)
    sb_col = np.array([0.15, 0.14, 0.10], np.float32) * (1.0 - sea_t[:, None]) + np.array([0.014, 0.038, 0.062], np.float32) * sea_t[:, None]
    bio_rgb = bio_rgb * (1.0 - seabed_m[:, None]) + sb_col * seabed_m[:, None]

    wetness = np.clip((water_z + 0.42 - z_arr) / 0.46, 0.0, 1.0)

    # ŞEFFAF ADA FETHRİNG: kara + sığ kıyı tabanı opak, -4.2m..-8.0m arası %0 alfaya yumuşakça erir!
    t_land_a = np.clip((sd_eff + 7.2) / 5.2, 0.0, 1.0)
    land_alpha = (t_land_a * t_land_a * (3.0 - 2.0 * t_land_a)).astype(np.float32)

    ii, jj = np.meshgrid(np.arange(nu), np.arange(nw), indexing='ij')
    a = (ii * (nw + 1) + jj).ravel()
    all_quads = np.stack([a, a + (nw + 1), a + (nw + 1) + 1, a + 1], axis=1)
    # Yalnız adaya & kıyı sahanlığına değen dörtgenleri tut (dış okyanus tamamen boş ve şeffaf!)
    q_sd = sd_eff[all_quads].max(axis=1)
    keep_t = q_sd > -8.2
    t_quads = all_quads[keep_t]

    verts = np.stack([gx, gy, z_arr], axis=1)
    me = bpy.data.meshes.new('cont_terrain')
    me.vertices.add(n_pts)
    me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    nf = len(t_quads)
    me.loops.add(nf * 4)
    me.loops.foreach_set('vertex_index', t_quads.astype(np.int32).ravel())
    me.polygons.add(nf)
    me.polygons.foreach_set('loop_start', np.arange(nf, dtype=np.int32) * 4)
    try:
        me.polygons.foreach_set('loop_total', np.full(nf, 4, np.int32))
    except Exception:
        pass
    me.update(calc_edges=True)

    c_bio = np.concatenate([bio_rgb, np.ones((n_pts, 1), np.float32)], axis=1)
    me.color_attributes.new('BiomeCol', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_bio.ravel())
    c_msk = np.stack([shore_sand, road_m, wetness, land_alpha], axis=1).astype(np.float32)
    me.color_attributes.new('MaskA', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_msk.ravel())
    me.materials.append(_make_continent_ground_mat(season))
    me.polygons.foreach_set('use_smooth', np.ones(nf, bool))
    ob_t = bpy.data.objects.new('cont_terrain', me)
    coll.objects.link(ob_t)
    ob_t.parent = MIRROR

    # Şeffaf Kıyı Sahanlığı + İç Buzul Gölleri Su Mesh'i (Z = -0.85m, dışı %100 şeffaf!)
    w_depth = np.clip((water_z - z_arr) / 1.35, 0.0, 1.0)
    w_is_inland = np.clip((sd_eff - 0.5) / 1.2, 0.0, 1.0)
    w_foam = np.clip(1.0 - np.abs(water_z - z_arr - 0.06) / 0.28, 0.0, 1.0) * (1.0 - w_is_inland * 0.55)
    # Dış kıyı sahanlığı alfası: kıyıda ~0.86 zengin fiyort turkuazı, -2m..-9.5m arası 0.0'a yumuşakça erir!
    t_wa = np.clip((sd_eff + 9.4) / 7.8, 0.0, 1.0)
    shelf_alpha = (t_wa * t_wa * (3.0 - 2.0 * t_wa)) * 0.86
    w_alpha = np.where(w_is_inland > 0.5, 0.96, np.maximum(shelf_alpha, w_foam * 0.90)).astype(np.float32)

    keep_w = (q_sd > -10.0) & (z_arr[all_quads].min(axis=1) < water_z + 0.16)
    w_quads = all_quads[keep_w]
    w_verts = np.stack([gx, gy, np.full(n_pts, water_z, np.float32)], axis=1)
    w_me = bpy.data.meshes.new('cont_water')
    w_me.vertices.add(n_pts)
    w_me.vertices.foreach_set('co', w_verts.astype(np.float32).ravel())
    nfw = len(w_quads)
    w_me.loops.add(nfw * 4)
    w_me.loops.foreach_set('vertex_index', w_quads.astype(np.int32).ravel())
    w_me.polygons.add(nfw)
    w_me.polygons.foreach_set('loop_start', np.arange(nfw, dtype=np.int32) * 4)
    try:
        w_me.polygons.foreach_set('loop_total', np.full(nfw, 4, np.int32))
    except Exception:
        pass
    w_me.update(calc_edges=True)
    c_w = np.stack([w_depth, w_is_inland, w_foam, w_alpha], axis=1).astype(np.float32)
    w_me.color_attributes.new('WInfo', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_w.ravel())
    w_me.materials.append(_make_continent_water_mat(season))
    w_me.polygons.foreach_set('use_smooth', np.ones(nfw, bool))
    ob_w = bpy.data.objects.new('cont_water', w_me)
    coll.objects.link(ob_w)
    ob_w.parent = MIRROR

    z_grid = z_arr.reshape(nu + 1, nw + 1)
    sd_grid = sd_eff.reshape(nu + 1, nw + 1)
    u0, u1 = float(us[0]), float(us[-1])
    w0, w1 = float(ws[0]), float(ws[-1])

    def sample_z_sd(px, py):
        u = (px - gc_x - (py - gc_y)) / SQ2
        w = (px - gc_x + (py - gc_y)) / SQ2
        iu = int(np.clip((u - u0) / (u1 - u0) * nu, 0, nu))
        iw = int(np.clip((w - w0) / (w1 - w0) * nw, 0, nw))
        return float(z_grid[iu, iw]), float(sd_grid[iu, iw])

    def sample_z(px, py):
        return sample_z_sd(px, py)[0]

    # Kadifemsi 3D çim yaprakları (Z = 0.0m düzlemi dahil tüm kuru çayırlar!)
    land_idx = np.flatnonzero((sd_eff > 0.85) & (z_arr > -0.18) & (inland_water < 0.05) & (road_m < 0.42))
    n_blades = (260000 if FAST else (420000 if season == 'winter' else 1100000))
    if len(land_idx) > 0:
        pick_i = np_rng.choice(land_idx, size=n_blades, replace=True)
        bx = gx[pick_i] + np_rng.uniform(-0.34, 0.34, n_blades).astype(np.float32)
        by = gy[pick_i] + np_rng.uniform(-0.34, 0.34, n_blades).astype(np.float32)
        bz = z_arr[pick_i] - 0.008
        th = np_rng.uniform(0, 2 * np.pi, n_blades).astype(np.float32)
        h = np_rng.uniform(0.07, 0.17, n_blades).astype(np.float32) * (0.55 if season == 'winter' else 1.0)
        wd = np_rng.uniform(0.020, 0.036, n_blades).astype(np.float32)
        lean = np_rng.uniform(0.02, 0.07, n_blades).astype(np.float32)
        lt = th + 1.57 + np_rng.normal(0, 0.4, n_blades).astype(np.float32)
        bl = np.stack([bx - np.cos(th) * wd * 0.5, by - np.sin(th) * wd * 0.5, bz], axis=1)
        br = np.stack([bx + np.cos(th) * wd * 0.5, by + np.sin(th) * wd * 0.5, bz], axis=1)
        tp = np.stack([bx + np.cos(lt) * lean, by + np.sin(lt) * lean, bz + h], axis=1)
        V = np.stack([bl, br, tp], axis=1).reshape(-1, 3)

        pcol = bio_rgb[pick_i]
        tipc = np.clip(pcol * np_rng.uniform(1.25, 1.85, n_blades).astype(np.float32)[:, None] + np.array([0.03, 0.08, 0.01], np.float32), 0.0, 1.0)
        if season == 'winter':
            tipc = np.clip(np.array([0.68, 0.76, 0.88], np.float32) * np_rng.uniform(0.88, 1.10, n_blades).astype(np.float32)[:, None], 0.0, 1.0)
        else:
            rf = np_rng.random(n_blades)
            tipc[rf < 0.012] = np.array([0.92, 0.90, 0.78], np.float32)
            tipc[(rf >= 0.012) & (rf < 0.024)] = np.array([0.88, 0.68, 0.16], np.float32)
        basec = np.clip(pcol * 0.48, 0.0, 1.0)
        C = np.stack([basec, basec, tipc], axis=1).reshape(-1, 3)
        C = np.concatenate([C, np.ones((len(C), 1), np.float32)], axis=1)
        raw_mesh('cont_grass', coll, V, n_blades, 3, 'grass', C)

    # ================================================================
    # NORTHGARD "%60 TEMİZ ÇAYIR KURALI" — DAĞLAR -%75, AĞAÇLAR -%60 (SIFIR GÜRÜLTÜ!)
    # ================================================================
    rb, tb, pb = MB(), MB(), MB()
    is_win = (season == 'winter')
    all_zone_centers = [(_l_to_g(z['cx'], z['cy']), z) for z in zones]
    lake_centers = [_l_to_g(z['cx'], z['cy']) for z in lake_zones]
    road_pairs = set((min(a, b), max(a, b)) for a, b in roads)

    def in_any_clearing(px, py, radius_mul=1.0):
        """Her Voronoi bölgesinin merkezinden dışarıya %60 yarıçapı (6.4m) tamamen AÇIK FERAH ÇAYIR tutar!"""
        for (zcx, zcy), z in all_zone_centers:
            r_clear = (7.4 if z['isSpawn'] else (5.6 if z['biome'] == 'forest' else 6.6)) * radius_mul
            if math.hypot(px - zcx, py - zcy) < r_clear:
                return True
        return False

    def safe_prop_spot(px, py, allow_clearing=False, min_lake=4.6):
        z0, sd0 = sample_z_sd(px, py)
        if z0 < -0.18 or sd0 < 0.85:
            return False
        for lx0, ly0 in lake_centers:
            if math.hypot(px - lx0, py - ly0) < min_lake:
                return False
        if not allow_clearing and in_any_clearing(px, py):
            return False
        return True

    # A) Kıyı Falezleri: dik kayalık burunlarda 0.0m'den -0.85m suya inen güçlü falez kümeleri!
    for i_e, e in enumerate(edges):
        if e['zoneB'] != -1:
            continue
        za = zones[e['zoneA']]
        # Başlangıç koylarının ön orta kumsalını ferah bırak, yan burunları ve tampon kıyıları falezle taçlandır
        if za['isSpawn'] and i_e % 2 == 0:
            continue
        pts = e['path']
        for frac in (0.35, 0.70):
            pt = pts[min(len(pts) - 1, int(len(pts) * frac))]
            gx0, gy0 = _l_to_g(pt[0], pt[1])
            if in_any_clearing(gx0, gy0, radius_mul=0.92):
                continue
            sc_k = prng.uniform(1.35, 2.05)
            nordic_cliff(rb, gx0, gy0, -0.88, 1.15 * sc_k, 0.95 * sc_k, 1.25 * sc_k, prng)

    # B) Heykelimsi Dağ Silsileleri (+3.2m..+5.2m — yalnızca inşa dışı sınır sırtları & maden/goblin arkaları!)
    placed_mtn = []
    for e in edges:
        if e['zoneB'] == -1 or e['kind'] in ('river', 'bridge'):
            continue
        pair = (min(e['zoneA'], e['zoneB']), max(e['zoneA'], e['zoneB']))
        if pair in road_pairs:
            continue
        za, zb = zones[e['zoneA']], zones[e['zoneB']]
        is_mine_or_gob = (za['biome'] in ('mine', 'goblin') or zb['biome'] in ('mine', 'goblin'))
        is_core_ridge = (za['ring'] == 'core' or zb['ring'] == 'core')
        prob = 0.78 if is_mine_or_gob else (0.48 if is_core_ridge else 0.22)
        if prng.random() > prob:
            continue
        pts = e['path']
        for frac in ((0.38, 0.68) if is_mine_or_gob else (0.50,)):
            pt = pts[min(len(pts) - 1, int(len(pts) * frac))]
            mx, my = _l_to_g(pt[0], pt[1])
            if not safe_prop_spot(mx, my, min_lake=5.2):
                continue
            if any(math.hypot(mx - px, my - py) < 4.4 for px, py in placed_mtn):
                continue
            rad = prng.uniform(2.0, 3.0) if (is_mine_or_gob or is_core_ridge) else prng.uniform(1.6, 2.3)
            h = prng.uniform(3.2, 5.2) if (is_mine_or_gob or is_core_ridge) else prng.uniform(2.4, 3.6)
            nordic_mountain(rb, mx, my, sample_z(mx, my) - 0.10, rad, h, prng, snow=(is_win or h > 3.7))
            placed_mtn.append((mx, my))

    # C) Köprüler & Nehir Kıyıları
    bridge_pts = []
    for e in edges:
        if e['kind'] not in ('river', 'bridge'):
            continue
        pts = e['path']
        mid = pts[len(pts) // 2]
        bx, by = _l_to_g(mid[0], mid[1])
        if e['kind'] == 'bridge':
            za, zb = zones[e['zoneA']], zones[e['zoneB']]
            gax, gay = _l_to_g(za['cx'], za['cy'])
            gbx, gby = _l_to_g(zb['cx'], zb['cy'])
            _oriented_bridge(pb, bx, by, gbx - gax, gby - gay, prng, length=3.4)
            bridge_pts.append((bx, by))

    # D) Göl Kıyıları (az sayıda yosunlu kıyı taşı & sazlık demeti — göl suyu temiz ve ferah okunsun!)
    for lz in lake_zones:
        lcx, lcy = _l_to_g(lz['cx'], lz['cy'])
        for k in range(8):
            a = k * (math.pi * 2 / 8.0) + prng.uniform(-0.2, 0.2)
            r = prng.uniform(4.3, 4.9)
            px, py = lcx + math.cos(a) * r, lcy + math.sin(a) * r
            z0 = sample_z(px, py)
            if z0 < -0.82:
                continue
            nordic_boulder(rb, px, py, z0, prng.uniform(0.55, 0.90), prng)
            for _ in range(7):
                sx, sy = px + prng.gauss(0, 0.35), py + prng.gauss(0, 0.35)
                sz = sample_z(sx, sy)
                if sz > -0.82:
                    pb.cyl((sx, sy, sz - 0.04), (sx + prng.uniform(-0.06, 0.06), sy + prng.uniform(-0.06, 0.06), sz + prng.uniform(0.38, 0.62)),
                           0.014, 0.004, 4, jit((0.24, 0.36, 0.10), prng, 0.16), 'leaf', caps=False)

    # E) KÜMELENMİŞ FERAH ORMANLAR (-%60 AĞAÇ AZALTIMI, TEKİL TUZ-BİBER GÜRÜLTÜSÜ YOK!)
    placed_trees = []

    def plant_cluster(cx, cy, n_trees=4, radius=1.9, autumn_prob=0.28, allow_clearing=False):
        """Ağaçları tek tek değil, tok ve okunaklı 3–5 ağaçlık doğal koruluk kümeleri halinde diker!"""
        for _ in range(n_trees):
            a = prng.uniform(0, 6.283)
            r = prng.uniform(0.25, radius)
            tx, ty = cx + math.cos(a) * r, cy + math.sin(a) * r
            if not safe_prop_spot(tx, ty, allow_clearing=allow_clearing, min_lake=4.6):
                continue
            if any(math.hypot(tx - mx, ty - my) < 2.6 for mx, my in placed_mtn):
                continue
            if any(math.hypot(tx - bx, ty - by) < 2.8 for bx, by in bridge_pts):
                continue
            if any(math.hypot(tx - px, ty - py) < 1.12 for px, py in placed_trees):
                continue
            z0 = sample_z(tx, ty)
            s = prng.uniform(1.35, 2.20)
            if prng.random() < (1.0 - autumn_prob):
                nordic_pine(tb, tx, ty, z0, s, prng, season=season)
            else:
                tr_s = 'autumn' if (season != 'winter' and prng.random() < 0.65) else season
                nordic_autumn_tree(tb, tx, ty, z0, s * 0.92, prng, season=tr_s)
            placed_trees.append((tx, ty))

    for (zcx, zcy), z in all_zone_centers:
        b = z['biome']
        z_c = sample_z(zcx, zcy)
        if b == 'forest':
            # Orman bölgeleri: merkezde ferah oduncu açıklığı (r=5.6m), dış çeperde 6 sık, tok koruluk kümesi!
            for k in range(6):
                a = k * (math.pi * 2 / 6.0) + prng.uniform(-0.22, 0.22)
                r = prng.uniform(6.4, 8.6)
                plant_cluster(zcx + math.cos(a) * r, zcy + math.sin(a) * r, n_trees=5 if not FAST else 3, radius=2.1, autumn_prob=0.30)
        elif b == 'mine':
            # Maden arka sırtında 1 okunaklı kayalık + altın damarı odak kümesi (merkez %60 açık!)
            _mine_vein_landmark(rb, zcx + 3.2, zcy - 3.2, sample_z(zcx + 3.2, zcy - 3.2), prng)
            for k in range(2):
                a = k * 3.1 + 0.8
                plant_cluster(zcx + math.cos(a) * 7.8, zcy + math.sin(a) * 7.8, n_trees=3, radius=1.6, autumn_prob=0.22)
        elif b == 'rune':
            _rune_circle(rb, zcx, zcy, z_c, prng)
            for k in range(2):
                a = k * 3.1 + 0.4
                plant_cluster(zcx + math.cos(a) * 7.8, zcy + math.sin(a) * 7.8, n_trees=3, radius=1.7, autumn_prob=0.40)
        elif b == 'goblin':
            _goblin_camp_landmark(pb, zcx, zcy, z_c, prng)
            plant_cluster(zcx - 6.8, zcy - 5.2, n_trees=3, radius=1.7, autumn_prob=0.45)
        elif b == 'fertile':
            if z_c > -0.18:
                well(pb, zcx + 3.6, zcy - 2.4, prng)
            plant_cluster(zcx + 7.2, zcy + 5.0, n_trees=3, radius=1.6, autumn_prob=0.38)
        elif b == 'lake_fish':
            # Göl kıyısında 3 zarif koruluk kümesi (su yüzeyi & etrafı nefes alır!)
            for k in range(3):
                a = k * 2.09 + 0.5
                plant_cluster(zcx + math.cos(a) * 6.4, zcy + math.sin(a) * 6.4, n_trees=3, radius=1.7, autumn_prob=0.30, allow_clearing=True)
        elif z['isSpawn']:
            # Başlangıç koyu: geniş, tertemiz yeşil çayır; yalnızca uzak arka köşelerde 3 küçük koruluk!
            for k in range(3):
                a = k * 2.09 + 0.3
                plant_cluster(zcx + math.cos(a) * 8.4, zcy + math.sin(a) * 8.4, n_trees=3, radius=1.7, autumn_prob=0.32)

    # Az sayıda, yalnızca koruluk kenarlarında doğal çalı dokunuşu
    bush_spots = []
    for tx, ty in placed_trees[::9]:
        bx, by = tx + prng.uniform(-1.2, 1.2), ty + prng.uniform(-1.2, 1.2)
        if safe_prop_spot(bx, by):
            bush_spots.append((bx, by, prng.uniform(0.95, 1.35)))
    add_bushes(tb, bush_spots, prng, sample_z, season=season)

    if rb.v:
        rb.build('cont_rocks', coll)
    if tb.v:
        tb.build('cont_forest', coll)
    if pb.v:
        pb.build('cont_props', coll)

    print(f'[continent 3D FERAH] season={season}: terrain={nf}q, grass={n_blades}, mountains={len(placed_mtn)}, trees={len(placed_trees)}, bushes={len(bush_spots)}, bridges={len(bridge_pts)}')
    return (gc_x, gc_y, 0.0), half_u, half_v


def _render_continent_season(geo, season='spring', out_dir=None, full_w=6144, full_h=3964, cols=4, rows=3, samples=96):
    """Şeffaf dış okyanuslu (RGBA), 33° kabartma güneşli ve +%25 kuzey gökyüzü dolgulu Northgard 3D adası!"""
    coll = new_coll(f'continent_{season}')
    restore_light = _apply_season_lighting(season)

    # Dengeli yan kabartma ışığı: 33° güneş eğimi (sun.angle=3.2°) + +%25 serin kuzey gökyüzü dolgusu!
    sun_ob = bpy.data.objects['Sun']
    sun = sun_ob.data
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved_relief = (tuple(sun_ob.rotation_euler), sun.angle, sun.energy, bg.default_value)
    # 33° güneş eğimi (kuzey-batıdan sıcak ışık -> doğu/güneydoğuya keskin kabartma gölgesi!)
    sun_horiz = math.hypot(SUNB.x, SUNB.y)
    sun_z33 = sun_horiz * math.tan(math.radians(33.0))
    sb_relief = Vector((SUNB.x, SUNB.y, sun_z33)).normalized()
    sun_ob.rotation_euler = sb_relief.to_track_quat('Z', 'Y').to_euler()
    sun.angle = math.radians(3.2)
    sun.energy = sun.energy * 1.12
    bg.default_value = bg.default_value * 1.25

    anchor, half_u, half_v = _build_continent_scene(coll, geo, season=season)

    show_only([coll], shadow=False)
    bpy.context.view_layer.update()

    cam = sc.camera
    old_clip = (cam.data.clip_start, cam.data.clip_end)
    old_samples = sc.cycles.samples
    old_thresh = sc.cycles.adaptive_threshold
    old_trans = sc.render.film_transparent

    try:
        cam.data.type = 'ORTHO'
        cam.data.clip_start = 1.0
        cam.data.clip_end = 1500.0
        cam.data.ortho_scale = max(2.0 * half_u, 2.0 * half_v)
        cam.rotation_euler = Matrix((RB, U, D)).transposed().to_euler()
        cam.location = Vector(B(anchor)) + D * 360.0

        sc.render.resolution_x = full_w
        sc.render.resolution_y = full_h
        sc.render.resolution_percentage = 100
        sc.render.film_transparent = True  # KRİTİK: Dış arka plan %100 ŞEFFAF!
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGBA'
        sc.render.image_settings.color_depth = '8'
        sc.render.image_settings.compression = 15

        sc.cycles.samples = 32 if FAST else samples
        sc.cycles.use_adaptive_sampling = True
        sc.cycles.adaptive_threshold = 0.03 if FAST else 0.012

        tmp_png = os.path.join(TMP, f'_continent_{season}_master.png')
        sc.render.filepath = tmp_png
        print(f'[continent 3D RGBA] RTX OptiX render başlıyor: {season} {full_w}x{full_h} @ {sc.cycles.samples} samples...')
        bpy.ops.render.render(write_still=True)
    finally:
        cam.data.clip_start, cam.data.clip_end = old_clip
        sc.cycles.samples = old_samples
        sc.cycles.adaptive_threshold = old_thresh
        sc.render.film_transparent = old_trans
        sun_ob.rotation_euler, sun.angle, sun.energy, bg.default_value = saved_relief
        restore_light()
        drop_coll(coll)
        for mn in (f'cont_ground_{season}', f'cont_water_{season}'):
            mm = bpy.data.materials.get(mn)
            if mm and mm.users == 0:
                bpy.data.materials.remove(mm)

    arr = _read_img_arr(tmp_png)  # RGBA float32 alt->üst
    H, W = arr.shape[:2]
    top_down = arr[::-1]

    tile_w = W // cols
    tile_h = H // rows
    tiles = []
    for r in range(rows):
        for c_i in range(cols):
            y0, y1 = r * tile_h, (r + 1) * tile_h if r < rows - 1 else H
            x0, x1 = c_i * tile_w, (c_i + 1) * tile_w if c_i < cols - 1 else W
            sub = top_down[y0:y1, x0:x1][::-1]
            fname = f'{season}_r{r}_c{c_i}.webp'
            out_p = os.path.join(out_dir, fname)
            save_rgba_webp(sub, out_p, quality=92, mode='RGBA')
            tiles.append({'r': r, 'c': c_i, 'file': f'assets/continent/{fname}', 'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0})

    ov_w, ov_h = 2048, 1321
    ov = lanczos_downscale(top_down, ov_w, ov_h, unsharp=True)
    ov_name = f'{season}_overview.webp'
    save_rgba_webp(ov[::-1], os.path.join(out_dir, ov_name), quality=92, mode='RGBA')

    if os.path.exists(tmp_png):
        os.remove(tmp_png)
    print(f'[continent 3D RGBA] {season} tamamlandı -> {len(tiles)} RGBA karo + {ov_name}')
    return {'overview': f'assets/continent/{ov_name}', 'fullW': W, 'fullH': H, 'cols': cols, 'rows': rows, 'transparent': True, 'tiles': tiles}


def render_continent(man):
    geo = _load_continent_geo()
    out_dir = os.path.join(OUT, 'continent')
    os.makedirs(out_dir, exist_ok=True)

    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = only[0] if only else ['spring', 'autumn', 'winter']
    full_w = 3072 if FAST else 7680
    full_h = 1982 if FAST else 4954
    cols, rows = (4, 2) if FAST else (4, 3)
    samples = 32 if FAST else (96 if QUALITY == 'high' else 128)

    meta_path = os.path.join(out_dir, 'meta.json')
    meta = json.load(open(meta_path, encoding='utf-8')) if os.path.exists(meta_path) else {}
    meta.update({
        'seed': geo['seed'],
        'worldW': geo['worldW'],
        'worldH': geo['worldH'],
        'worldScale': CONT_WORLD_SCALE,
        'transparent': True,
        'seasons': dict(meta.get('seasons', {})),
    })

    for s_name in pick:
        if s_name not in ('spring', 'summer', 'autumn', 'frost', 'winter'):
            continue
        meta['seasons'][s_name] = _render_continent_season(
            geo, season=s_name, out_dir=out_dir, full_w=full_w, full_h=full_h, cols=cols, rows=rows, samples=samples
        )

    with open(meta_path, 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=1)
    man['continent3d'] = 'assets/continent/meta.json'
    print('[continent 3D RGBA] meta.json yazıldı:', meta_path)
