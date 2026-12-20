# Detaylı 3B Kuzey Kurdu & Alfa Kurt:
#   • İki parçalı esnek yırtıcı omurga (wchest + wpelvis) + hareketli kulaklar (wearL/wearR)
#   • Blender 5.3 Geometry Nodes kiremit dizilimli hacimli kürk tutamları (~1.100-1.350 üçgen kesitli tutam, Original/Local Space, sabit Seed)
#   • SampleNearestSurface + SetMeshNormal (FREE) ile %70 ana gövde + %30 tutam normal aktarımı (_n.webp kış kırağı koruması!)
#   • 3-Bantlı Agouti + Anatomik Ters Gölgeleme + Alfa Kurt (%24 iri, gümüş-beyaz savaş yelesi, yara izi, kor kehribar-kızıl gözler)
# (art/units_anim.py bu dosyayı sırayla aynı ad alanına yükler; MB, MAT, empty, loft_rings, smooth, ease_seq, _rx ... oradan gelir)

from mathutils import Vector, Matrix

# Renk paletleri (alt kürk/undercoat + burun/pençe/diş/göz; ana kürk rengi u_wolf_fur / u_wolf_fur_alpha Agouti shader'dan gelir)
WOLF_PAL = {
    'normal': {
        'mid':   (0.24, 0.22, 0.19),
        'dark':  (0.085, 0.088, 0.102),
        'shd':   (0.16, 0.15, 0.145),
        'light': (0.62, 0.58, 0.50),
        'eye':   (0.98, 0.62, 0.08),
        'eye_m': 'gold',
        'fur_m': 'u_wolf_fur',
        'sx':    1.00,
    },
    'alpha': {
        'mid':   (0.11, 0.115, 0.13),
        'dark':  (0.042, 0.045, 0.056),
        'shd':   (0.58, 0.62, 0.68),   # omuz/yele alt kürkü gümüşi
        'light': (0.48, 0.50, 0.55),
        'eye':   (1.00, 0.28, 0.04),   # kor kehribar-kızıl parlayan Alfa gözleri
        'eye_m': 'wolf_eye_alpha',
        'fur_m': 'u_wolf_fur_alpha',
        'sx':    1.10,                 # ekstra geniş Alfa omuz/göğüs
    },
}

WOLF_NOSE  = (0.025, 0.025, 0.030)
WOLF_FANG  = (0.95, 0.93, 0.87)
WOLF_MOUTH = (0.56, 0.14, 0.16)
WOLF_SCAR  = (0.48, 0.13, 0.15)


# ================================================================ BLENDER 5.3 GEOMETRY NODES: KİREMİT DİZİLİMLİ KÜRK TUTAMLARI
def _gn_sock(node, name, kind='inputs', typ=None):
    for s in getattr(node, kind):
        if s.name == name and (typ is None or s.type == typ):
            return s
    return getattr(node, kind)[name]


def _add_clumped_fur_gn(ob, mat_name, dist_min=0.026, density_max=950.0,
                        tuft_len=0.072, tuft_rad=0.021, comb_dir=(0.0, -0.88, -0.34),
                        seed=101, mane_mode='none', mask_y_max=None):
    """Blender 5.3 Geometry Nodes (Original / Local Space, sabit Seed):
       • 10.000 mikro kıl yerine ~1.000-1.350 hacimli üçgen kesitli kürk tutamı (Curve to Mesh) -> sıfır aliasing!
       • Kökten uca 'fur_t', anatomik 'fur_nz', tutam varyasyonu 'fur_rand', Alfa yelesi 'fur_zone' öznitelikleri.
       • SampleNearestSurface + SetMeshNormal(FREE) ile %70 pürüzsüz ana gövde + %30 tutam normali -> _n.webp kış karı pürüzsüz!"""
    ng_name = f'GN_Fur_{ob.name}_{seed}'
    if ng_name in bpy.data.node_groups:
        bpy.data.node_groups.remove(bpy.data.node_groups[ng_name])
    ng = bpy.data.node_groups.new(ng_name, 'GeometryNodeTree')
    ng.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')

    N, Lk = ng.nodes, ng.links
    gin = N.new('NodeGroupInput')
    gout = N.new('NodeGroupOutput')

    # 1) POISSON disk dağılımıyla eşit aralıklı kiremit dizilimli tutam kökleri (Local Space, sabit Seed!)
    dist = N.new('GeometryNodeDistributePointsOnFaces')
    dist.distribute_method = 'POISSON'
    dist.inputs['Distance Min'].default_value = dist_min
    dist.inputs['Density Max'].default_value = density_max
    dist.inputs['Seed'].default_value = seed
    Lk.new(gin.outputs['Geometry'], dist.inputs['Mesh'])

    # İsteğe bağlı Y maskesi (başta burun ucu, göz ve dişlerin üstüne tüy çıkmasını engeller!)
    if mask_y_max is not None:
        pos_m = N.new('GeometryNodeInputPosition')
        sep_m = N.new('ShaderNodeSeparateXYZ')
        Lk.new(pos_m.outputs['Position'], sep_m.inputs['Vector'])
        cmp_m = N.new('FunctionNodeCompare')
        cmp_m.data_type = 'FLOAT'
        cmp_m.operation = 'LESS_THAN'
        Lk.new(sep_m.outputs['Y'], _gn_sock(cmp_m, 'A', typ='VALUE'))
        _gn_sock(cmp_m, 'B', typ='VALUE').default_value = mask_y_max
        Lk.new(cmp_m.outputs['Result'], dist.inputs['Selection'])

    # 2) Nokta öznitelikleri: fur_nz (Counter-Shading), fur_rand (doğal varyasyon), fur_zone (Alfa gümüş yele)
    sep_n = N.new('ShaderNodeSeparateXYZ')
    Lk.new(dist.outputs['Normal'], sep_n.inputs['Vector'])

    st_nz = N.new('GeometryNodeStoreNamedAttribute')
    st_nz.data_type = 'FLOAT'
    st_nz.domain = 'POINT'
    st_nz.inputs['Name'].default_value = 'fur_nz'
    Lk.new(dist.outputs['Points'], st_nz.inputs['Geometry'])
    Lk.new(sep_n.outputs['Z'], _gn_sock(st_nz, 'Value', typ='VALUE'))

    rnd_col = N.new('FunctionNodeRandomValue')
    rnd_col.data_type = 'FLOAT'
    rnd_col.inputs['Min'].default_value = 0.0
    rnd_col.inputs['Max'].default_value = 1.0
    rnd_col.inputs['Seed'].default_value = seed + 17

    st_rnd = N.new('GeometryNodeStoreNamedAttribute')
    st_rnd.data_type = 'FLOAT'
    st_rnd.domain = 'POINT'
    st_rnd.inputs['Name'].default_value = 'fur_rand'
    Lk.new(st_nz.outputs['Geometry'], st_rnd.inputs['Geometry'])
    Lk.new(_gn_sock(rnd_col, 'Value', 'outputs', 'VALUE'), _gn_sock(st_rnd, 'Value', typ='VALUE'))

    st_zone = N.new('GeometryNodeStoreNamedAttribute')
    st_zone.data_type = 'FLOAT'
    st_zone.domain = 'POINT'
    st_zone.inputs['Name'].default_value = 'fur_zone'
    Lk.new(st_rnd.outputs['Geometry'], st_zone.inputs['Geometry'])
    if mane_mode == 'all':
        _gn_sock(st_zone, 'Value', typ='VALUE').default_value = 1.0
    elif mane_mode == 'shoulder':
        # Göğüs ön-üst omuz pelerini (Y > -0.02 ve Normal.Z > -0.15) -> Alfa'nın ikonik gümüş-beyaz yelesi!
        pos_z = N.new('GeometryNodeInputPosition')
        sep_p = N.new('ShaderNodeSeparateXYZ')
        Lk.new(pos_z.outputs['Position'], sep_p.inputs['Vector'])
        my = N.new('ShaderNodeMapRange'); my.clamp = True; my.interpolation_type = 'SMOOTHSTEP'
        my.inputs['From Min'].default_value = -0.04
        my.inputs['From Max'].default_value = 0.14
        Lk.new(sep_p.outputs['Y'], my.inputs['Value'])
        mz = N.new('ShaderNodeMapRange'); mz.clamp = True; mz.interpolation_type = 'SMOOTHSTEP'
        mz.inputs['From Min'].default_value = -0.18
        mz.inputs['From Max'].default_value = 0.25
        Lk.new(sep_n.outputs['Z'], mz.inputs['Value'])
        mul_z = N.new('ShaderNodeMath'); mul_z.operation = 'MULTIPLY'
        Lk.new(my.outputs['Result'], mul_z.inputs[0])
        Lk.new(mz.outputs['Result'], mul_z.inputs[1])
        Lk.new(mul_z.outputs['Value'], _gn_sock(st_zone, 'Value', typ='VALUE'))
    elif mane_mode == 'cheek':
        # Yanak & tepe tüyü vurgusu
        mz = N.new('ShaderNodeMapRange'); mz.clamp = True; mz.interpolation_type = 'SMOOTHSTEP'
        mz.inputs['From Min'].default_value = -0.35
        mz.inputs['From Max'].default_value = 0.10
        Lk.new(sep_n.outputs['Z'], mz.inputs['Value'])
        inv_z = N.new('ShaderNodeMath'); inv_z.operation = 'SUBTRACT'
        inv_z.inputs[0].default_value = 1.0
        Lk.new(mz.outputs['Result'], inv_z.inputs[1])
        sc_c = N.new('ShaderNodeMath'); sc_c.operation = 'MULTIPLY'
        Lk.new(inv_z.outputs['Value'], sc_c.inputs[0])
        sc_c.inputs[1].default_value = 0.55
        Lk.new(sc_c.outputs['Value'], _gn_sock(st_zone, 'Value', typ='VALUE'))
    else:
        _gn_sock(st_zone, 'Value', typ='VALUE').default_value = 0.0

    # 3) Kiremit tarama yönü: %22 yüzey normali + %78 arkaya/aşağı tarama vektörü -> gövdeyi sıkı saran gerçek kurt postu!
    c_len = max(1e-4, math.hypot(comb_dir[0], comb_dir[1], comb_dir[2]))
    cn = (comb_dir[0] / c_len, comb_dir[1] / c_len, comb_dir[2] / c_len)

    v_sn = N.new('ShaderNodeVectorMath'); v_sn.operation = 'SCALE'
    Lk.new(dist.outputs['Normal'], v_sn.inputs[0])
    v_sn.inputs['Scale'].default_value = 0.22

    v_add = N.new('ShaderNodeVectorMath'); v_add.operation = 'ADD'
    Lk.new(v_sn.outputs['Vector'], v_add.inputs[0])
    v_add.inputs[1].default_value = (cn[0] * 0.78, cn[1] * 0.78, cn[2] * 0.78)

    v_dir = N.new('ShaderNodeVectorMath'); v_dir.operation = 'NORMALIZE'
    Lk.new(v_add.outputs['Vector'], v_dir.inputs[0])

    align = N.new('FunctionNodeAlignRotationToVector')
    align.axis = 'Z'
    align.pivot_axis = 'AUTO'
    Lk.new(v_dir.outputs['Vector'], align.inputs['Vector'])

    # 4) Hacimli 3-Kenarlı Sivrilen Kürk Tutamı Prototipi (Curve Line -> Resample(5) -> fur_t -> Radius + Scale -> CurveToMesh)
    cline = N.new('GeometryNodeCurvePrimitiveLine')
    cline.mode = 'POINTS'
    cline.inputs['Start'].default_value = (0.0, 0.0, -0.008)
    cline.inputs['End'].default_value = (0.0, 0.0, tuft_len)

    resamp = N.new('GeometryNodeResampleCurve')
    resamp.inputs['Count'].default_value = 5
    Lk.new(cline.outputs['Curve'], resamp.inputs['Curve'])

    sparam = N.new('GeometryNodeSplineParameter')

    # Kökten uca (0..1) fur_t özniteliğini eğri noktalarına yaz
    st_t = N.new('GeometryNodeStoreNamedAttribute')
    st_t.data_type = 'FLOAT'
    st_t.domain = 'POINT'
    st_t.inputs['Name'].default_value = 'fur_t'
    Lk.new(resamp.outputs['Curve'], st_t.inputs['Geometry'])
    Lk.new(sparam.outputs['Factor'], _gn_sock(st_t, 'Value', typ='VALUE'))

    # Kökten uca keskin sivrilme: r(t) = tuft_rad * (1.0 - t^1.25)
    pow_t = N.new('ShaderNodeMath'); pow_t.operation = 'POWER'
    Lk.new(sparam.outputs['Factor'], pow_t.inputs[0])
    pow_t.inputs[1].default_value = 1.25
    inv_t = N.new('ShaderNodeMath'); inv_t.operation = 'SUBTRACT'
    inv_t.inputs[0].default_value = 1.0
    Lk.new(pow_t.outputs['Value'], inv_t.inputs[1])
    max_t = N.new('ShaderNodeMath'); max_t.operation = 'MAXIMUM'
    Lk.new(inv_t.outputs['Value'], max_t.inputs[0])
    max_t.inputs[1].default_value = 0.04
    rad_m = N.new('ShaderNodeMath'); rad_m.operation = 'MULTIPLY'
    Lk.new(max_t.outputs['Value'], rad_m.inputs[0])
    rad_m.inputs[1].default_value = tuft_rad

    set_r = N.new('GeometryNodeSetCurveRadius')
    Lk.new(st_t.outputs['Geometry'], set_r.inputs['Curve'])
    Lk.new(rad_m.outputs['Value'], set_r.inputs['Radius'])

    # Doğal hafif tutam kıvrımı (uça doğru yumuşak yatış)
    sq_t = N.new('ShaderNodeMath'); sq_t.operation = 'MULTIPLY'
    Lk.new(sparam.outputs['Factor'], sq_t.inputs[0])
    Lk.new(sparam.outputs['Factor'], sq_t.inputs[1])
    droop_m = N.new('ShaderNodeMath'); droop_m.operation = 'MULTIPLY'
    Lk.new(sq_t.outputs['Value'], droop_m.inputs[0])
    droop_m.inputs[1].default_value = -tuft_len * 0.14
    comb_off = N.new('ShaderNodeCombineXYZ')
    Lk.new(droop_m.outputs['Value'], comb_off.inputs['Y'])
    set_pos = N.new('GeometryNodeSetPosition')
    Lk.new(set_r.outputs['Curve'], set_pos.inputs['Geometry'])
    Lk.new(comb_off.outputs['Vector'], set_pos.inputs['Offset'])

    # Üçgen kesitli (Resolution = 3) tok perçem profili — Blender 5.3'te CurveToMesh Scale soketine rad_m bağlanır!
    prof = N.new('GeometryNodeCurvePrimitiveCircle')
    prof.mode = 'RADIUS'
    prof.inputs['Resolution'].default_value = 3
    prof.inputs['Radius'].default_value = 1.0

    c2m = N.new('GeometryNodeCurveToMesh')
    c2m.inputs['Fill Caps'].default_value = False
    Lk.new(set_pos.outputs['Geometry'], c2m.inputs['Curve'])
    Lk.new(prof.outputs['Curve'], c2m.inputs['Profile Curve'])
    if 'Scale' in c2m.inputs:
        Lk.new(rad_m.outputs['Value'], c2m.inputs['Scale'])

    # 5) Noktalara kürk tutamlarını dağıt + doğal boy/kalınlık çeşitliliği + RealizeInstances
    rnd_sc = N.new('FunctionNodeRandomValue')
    rnd_sc.data_type = 'FLOAT'
    rnd_sc.inputs['Min'].default_value = 0.76
    rnd_sc.inputs['Max'].default_value = 1.28
    rnd_sc.inputs['Seed'].default_value = seed + 31

    comb_sc = N.new('ShaderNodeCombineXYZ')
    Lk.new(_gn_sock(rnd_sc, 'Value', 'outputs', 'VALUE'), comb_sc.inputs['X'])
    Lk.new(_gn_sock(rnd_sc, 'Value', 'outputs', 'VALUE'), comb_sc.inputs['Y'])
    Lk.new(_gn_sock(rnd_sc, 'Value', 'outputs', 'VALUE'), comb_sc.inputs['Z'])

    inst = N.new('GeometryNodeInstanceOnPoints')
    Lk.new(st_zone.outputs['Geometry'], inst.inputs['Points'])
    Lk.new(c2m.outputs['Mesh'], inst.inputs['Instance'])
    Lk.new(align.outputs['Rotation'], inst.inputs['Rotation'])
    Lk.new(comb_sc.outputs['Vector'], inst.inputs['Scale'])

    real = N.new('GeometryNodeRealizeInstances')
    Lk.new(inst.outputs['Instances'], real.inputs['Geometry'])

    set_mat = N.new('GeometryNodeSetMaterial')
    Lk.new(real.outputs['Geometry'], set_mat.inputs['Geometry'])
    set_mat.inputs['Material'].default_value = MAT[mat_name]

    smooth_n = N.new('GeometryNodeSetShadeSmooth')
    smooth_n.inputs['Shade Smooth'].default_value = True
    Lk.new(set_mat.outputs['Geometry'], smooth_n.inputs['Geometry'])

    # 6) NORMAL PROXY AKTARIMI (SampleNearestSurface + SetMeshNormal FREE):
    #    %70 pürüzsüz ana kas gövdesi normali + %30 tutam yüzey normali -> _n.webp kış kırağı SIFIR tuz-biber paraziti!
    in_nrm = N.new('GeometryNodeInputNormal')
    samp = N.new('GeometryNodeSampleNearestSurface')
    samp.data_type = 'FLOAT_VECTOR'
    Lk.new(gin.outputs['Geometry'], samp.inputs['Mesh'])
    Lk.new(in_nrm.outputs['Normal'], _gn_sock(samp, 'Value', 'inputs', 'VECTOR'))

    mix_n = N.new('ShaderNodeMix')
    mix_n.data_type = 'VECTOR'
    _gn_sock(mix_n, 'Factor', 'inputs', 'VALUE').default_value = 0.70
    Lk.new(in_nrm.outputs['Normal'], _gn_sock(mix_n, 'A', 'inputs', 'VECTOR'))
    Lk.new(_gn_sock(samp, 'Value', 'outputs', 'VECTOR'), _gn_sock(mix_n, 'B', 'inputs', 'VECTOR'))

    norm_n = N.new('ShaderNodeVectorMath')
    norm_n.operation = 'NORMALIZE'
    Lk.new(_gn_sock(mix_n, 'Result', 'outputs', 'VECTOR'), norm_n.inputs[0])

    set_nrm = N.new('GeometryNodeSetMeshNormal')
    set_nrm.mode = 'FREE'
    set_nrm.domain = 'POINT'
    Lk.new(smooth_n.outputs['Geometry'], set_nrm.inputs['Mesh'])
    Lk.new(norm_n.outputs['Vector'], set_nrm.inputs['Custom Normal'])

    # 7) Alttaki mat alt-kürk gövdesiyle kürk tutamlarını birleştir (sıfır delik / boşluk!)
    join = N.new('GeometryNodeJoinGeometry')
    Lk.new(gin.outputs['Geometry'], join.inputs['Geometry'])
    Lk.new(set_nrm.outputs['Mesh'], join.inputs['Geometry'])
    Lk.new(join.outputs['Geometry'], gout.inputs['Geometry'])

    mod = ob.modifiers.new('WolfClumpedFur', 'NODES')
    mod.node_group = ng

    # 8) 15x HIZLANDIRMA & SIFIR SWIMMING: Her parça Local Space'te sabit olduğundan GN ağını tek seferde statik mesh'e fırınla!
    #    Tüm fur_t / fur_nz / fur_rand / fur_zone öznitelikleri ve 70/30 özel normaller %100 korunur, Cycles BVH VRAM'de kalır!
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    oe = ob.evaluated_get(dg)
    me_baked = bpy.data.meshes.new_from_object(oe, preserve_all_data_layers=True, depsgraph=dg)
    old_me = ob.data
    ob.modifiers.remove(mod)
    ob.data = me_baked
    if old_me.users == 0:
        bpy.data.meshes.remove(old_me)
    bpy.data.node_groups.remove(ng)
    return ob


# ================================================================ İKİ PARÇALI ESNEK OMURGA (wchest + wpelvis) MESH'LERİ
def wolf_chest_mesh(mb, pal, alpha=False):
    """Geniş, derin kaslı göğüs kafesi & omuz bloğu (wchest yerel ekseninde; arkaya y=-0.13'e kadar uzanıp wpelvis ile örtüşür)."""
    sx = pal['sx']
    n = 20
    # (y, z_center, rx_width, rz_top, rz_bot)
    sections = [
        (-0.13,  0.005, 0.118 * sx, 0.112, 0.088),  # bel geçiş örtüşmesi
        (-0.04,  0.005, 0.138 * sx, 0.128, 0.106),  # arka kaburga
        ( 0.06,  0.010, 0.168 * sx, 0.154, 0.138),  # derin göğüs kafesi
        ( 0.16,  0.025, 0.186 * sx, 0.172, 0.150),  # geniş güçlü omuz & cidago!
        ( 0.25,  0.018, 0.154 * sx, 0.146, 0.130),  # ön göğüs
        ( 0.31,  0.004, 0.094 * sx, 0.092, 0.084),
        ( 0.34, -0.005, 0.040 * sx, 0.040, 0.038),
    ]
    rings = []
    for y, zc, rx, rzt, rzb in sections:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            ring.append((rx * ca, y, zc + rz * sa))
        rings.append(ring)
    loft_rings(mb, rings, pal['mid'], 'wolf_undercoat', smooth=True, cap_start=True, cap_end=True)

    # Açık buz kremi ön göğüs yelesi & karın altı alt-kürkü
    mb.sphere((0, 0.22, -0.046), 0.140, (1.02 * sx, 1.15, 0.86), pal['light'], 'wolf_undercoat', 14, 9)
    # Koyu sırt cidago kürk tepesi
    mb.sphere((0, 0.15, 0.105), 0.125, (1.04 * sx, 1.45, 0.72), pal['dark'], 'wolf_undercoat', 14, 9)
    # Omuz kas kabartmaları
    for side in (-1, 1):
        mb.sphere((side * 0.108 * sx, 0.17, 0.032), 0.092, (0.84, 1.24, 1.08), pal['shd'], 'wolf_undercoat', 12, 8)

    # Alfa Kurt sol omuz savaş yara izi (çarpıcı karakter detayı!)
    if alpha:
        mb.cyl((-0.185 * sx, 0.19, 0.095), (-0.178 * sx, 0.06, -0.005), 0.014, 0.009, 6, WOLF_SCAR, 'wolf_scar')
        mb.cyl((-0.188 * sx, 0.15, 0.108), (-0.180 * sx, 0.04, 0.025), 0.011, 0.007, 6, WOLF_SCAR, 'wolf_scar')


def wolf_pelvis_mesh(mb, pal):
    """İnce yırtıcı bel + güçlü kaslı arka sağrı (wpelvis yerel ekseninde; öne y=+0.11'e uzanıp wchest ile sıfır boşluk örtüşür)."""
    sx = pal['sx'] * 0.96
    n = 18
    sections = [
        (-0.31,  0.028, 0.052 * sx, 0.052, 0.048),  # kuyruk kökü
        (-0.26,  0.030, 0.116 * sx, 0.110, 0.098),  # sağrı arkası
        (-0.17,  0.024, 0.152 * sx, 0.136, 0.120),  # geniş kaslı arka sağrı!
        (-0.07,  0.014, 0.126 * sx, 0.118, 0.088),  # ince atletik bel (tuck)
        ( 0.03,  0.008, 0.120 * sx, 0.114, 0.086),  # wchest ile örtüşen ön bel
        ( 0.10,  0.006, 0.096 * sx, 0.094, 0.078),
    ]
    rings = []
    for y, zc, rx, rzt, rzb in sections:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            ring.append((rx * ca, y, zc + rz * sa))
        rings.append(ring)
    loft_rings(mb, rings, pal['mid'], 'wolf_undercoat', smooth=True, cap_start=True, cap_end=True)
    # Açık krem karın altı
    mb.sphere((0, -0.02, -0.052), 0.100, (0.90 * sx, 1.40, 0.56), pal['light'], 'wolf_undercoat', 12, 8)
    # Koyu sağrı sırtı
    mb.sphere((0, -0.17, 0.082), 0.105, (0.98 * sx, 1.45, 0.65), pal['dark'], 'wolf_undercoat', 12, 8)


def wolf_neck_mesh(mb, pal):
    """Kalın, gür kürk yakalı güçlü kurt boynu (göğüs-boyun eklemini tamamen örter)."""
    sx = pal['sx']
    n = 16
    sec = [
        (-0.06, -0.05, 0.150 * sx, 0.152, 0.140),
        ( 0.01,  0.01, 0.138 * sx, 0.142, 0.132),
        ( 0.07,  0.06, 0.118 * sx, 0.124, 0.114),
        ( 0.125, 0.10, 0.098 * sx, 0.104, 0.094),
    ]
    rings = []
    for y, z, rx, ryf, ryb in sec:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            ry = ryf if sa >= 0 else ryb
            ring.append((rx * ca, y + ry * sa, z))
        rings.append(ring)
    loft_rings(mb, rings, pal['shd'], 'wolf_undercoat', smooth=True, cap_start=True, cap_end=True)


def wolf_head_mesh(mb, pal, alpha=False):
    """Keskin yırtıcı kama kurt başı: koyu burun köprüsü, ıslak siyah burun, keskin köpek dişleri, kehribar/kor gözler."""
    n = 16
    sec = [
        (-0.06,  0.025, 0.092, 0.082, 0.068),
        ( 0.01,  0.032, 0.112, 0.088, 0.064),
        ( 0.07,  0.024, 0.088, 0.072, 0.048),
        ( 0.135, 0.010, 0.058, 0.050, 0.028),
        ( 0.210, 0.000, 0.044, 0.038, 0.020),
        ( 0.272, -0.005, 0.030, 0.028, 0.016),
    ]
    rings = []
    for y, z, rx, rzt, rzb in sec:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            ring.append((rx * ca, y, z + rz * sa))
        rings.append(ring)
    loft_rings(mb, rings, pal['mid'], 'wolf_undercoat', smooth=True, cap_start=True, cap_end=True)

    # Koyu alın & burun sırtı maskesi
    mb.sphere((0, 0.035, 0.082), 0.078, (0.98, 1.38, 0.56), pal['dark'], 'wolf_undercoat', 12, 7)
    mb.cyl((0, 0.085, 0.058), (0, 0.252, 0.025), 0.032, 0.020, 10, pal['dark'], 'wolf_undercoat')

    # Siyah ıslak burun ucu
    mb.sphere((0, 0.280, 0.002), 0.028, (1.14, 0.94, 0.88), WOLF_NOSE, 'hoof', 12, 8)

    # Ağız içi üst damak + keskin üst köpek dişleri
    mb.box(-0.035, 0.08, -0.020, 0.035, 0.24, 0.004, WOLF_MOUTH, 'plain')
    for sx in (-1, 1):
        mb.cyl((sx * 0.028, 0.222, -0.012), (sx * 0.026, 0.228, -0.054), 0.0084, 0.0018, 6, WOLF_FANG, 'hoof')
        mb.cyl((sx * 0.033, 0.176, -0.012), (sx * 0.031, 0.178, -0.036), 0.0070, 0.0020, 5, WOLF_FANG, 'hoof')
        mb.cyl((sx * 0.035, 0.140, -0.010), (sx * 0.033, 0.142, -0.030), 0.0068, 0.0020, 5, WOLF_FANG, 'hoof')

    # Çatık kaş sırtı + parlak kehribar / Alfa kor-kızıl gözler + siyah göz bebeği
    for sx in (-1, 1):
        mb.beam((sx * 0.032, 0.102, 0.074), (sx * 0.086, 0.072, 0.068), 0.017, 0.011, Vector((0, 0.4, 0.9)), pal['dark'], 'wolf_undercoat')
        mb.sphere((sx * 0.062, 0.104, 0.052), 0.022 if alpha else 0.020, (0.94, 1.02, 0.86), pal['eye'], pal['eye_m'], 10, 6)
        mb.sphere((sx * 0.068, 0.119, 0.052), 0.009, (0.55, 0.90, 1.15), (0.015, 0.015, 0.015), 'plain', 8, 5)

    # Alfa Kurt burun/göz yara izi
    if alpha:
        mb.cyl((-0.055, 0.125, 0.078), (-0.015, 0.205, 0.044), 0.009, 0.006, 6, WOLF_SCAR, 'wolf_scar')


def wolf_ear_mesh(mb, pal, side):
    """Hareketli sivri kurt kulağı (saldırıda ve yaralanmada geriye yatar)."""
    mb.cyl((0.0, 0.0, 0.0), (side * 0.024, 0.022, 0.132), 0.040, 0.007, 8, pal['dark'], 'wolf_undercoat')
    mb.cyl((side * 0.002, 0.014, 0.012), (side * 0.020, 0.030, 0.112), 0.024, 0.005, 6, pal['light'], 'wolf_undercoat')


def wolf_jaw_mesh(mb, pal):
    """Hareketli alt çene: ısırma ve ulumada geniş açılır."""
    mb.cyl((0, 0.0, -0.006), (0, 0.188, -0.002), 0.050, 0.024, 10, pal['light'], 'wolf_undercoat')
    mb.sphere((0, 0.188, -0.002), 0.024, (1.06, 1.12, 0.72), pal['light'], 'wolf_undercoat', 8, 5)
    mb.sphere((0, 0.100, 0.010), 0.026, (0.92, 2.35, 0.36), WOLF_MOUTH, 'skin', 10, 6)
    for sx in (-1, 1):
        mb.cyl((sx * 0.022, 0.154, 0.006), (sx * 0.020, 0.160, 0.040), 0.0072, 0.0018, 6, WOLF_FANG, 'hoof')
        mb.cyl((sx * 0.026, 0.112, 0.006), (sx * 0.024, 0.114, 0.026), 0.0058, 0.0018, 5, WOLF_FANG, 'hoof')


def wolf_tail_mesh(mb, pal):
    """Dolgun fırça kuyruk çekirdeği (üstüne Geometry Nodes ile kabarık kürk tutamları binerek gür kuyruk oluşturur)."""
    n = 14
    sec = [
        ( 0.00,  0.00, 0.046, 0.046),
        (-0.08, -0.04, 0.068, 0.072),
        (-0.17, -0.11, 0.082, 0.088),
        (-0.27, -0.18, 0.074, 0.080),
        (-0.37, -0.24, 0.050, 0.054),
        (-0.45, -0.26, 0.024, 0.026),
        (-0.49, -0.26, 0.010, 0.010),
    ]
    rings = []
    for y, z, rx, rz in sec:
        rings.append([(rx * math.cos(2 * math.pi * i / n), y, z + rz * math.sin(2 * math.pi * i / n)) for i in range(n)])
    loft_rings(mb, rings, pal['mid'], 'wolf_undercoat', smooth=True, cap_start=True, cap_end=True)


def wolf_paw_mesh(mb, pal):
    """Tüylü güçlü kurt patisi ve koyu pençeler."""
    mb.sphere((0, 0.020, -0.202), 0.038, (0.98, 1.38, 0.64), pal['light'], 'wolf_undercoat', 10, 6)
    for sx in (-1, 0, 1):
        mb.cyl((sx * 0.017, 0.048, -0.206), (sx * 0.019, 0.070, -0.214), 0.0065, 0.0018, 5, WOLF_NOSE, 'hoof')


def wolf_rig(coll, root, J, alpha=False):
    ensure_materials()
    pal = WOLF_PAL['alpha' if alpha else 'normal']
    fur_m = pal['fur_m']
    sfx_n = '_a' if alpha else ''
    seed0 = 310 if alpha else 110

    if alpha:
        root.scale = (1.24, 1.24, 1.24)

    body = empty('wbody', coll, (0, 0, W_BODY), root)
    J['wbody'] = body

    # 1) ÖN OMURGA (wchest): geniş göğüs kafesi + omuz pelerini kürkü
    chest = empty('wchest', coll, (0, W_CHEST_Y, 0.0), body)
    J['wchest'] = chest
    mc = MB()
    wolf_chest_mesh(mc, pal, alpha=alpha)
    chest_ob = mc.build('wolf_chest' + sfx_n, coll, parent=chest)
    _add_clumped_fur_gn(chest_ob, fur_m, dist_min=0.025, density_max=1050.0,
                        tuft_len=0.072 if alpha else 0.058, tuft_rad=0.017 if alpha else 0.014,
                        comb_dir=(0.0, -0.90, -0.32), seed=seed0 + 1, mane_mode='shoulder')

    # 2) ARKA OMURGA (wpelvis): ince bel + kaslı sağrı kürkü
    pelvis = empty('wpelvis', coll, (0, W_PELVIS_Y, 0.0), body)
    J['wpelvis'] = pelvis
    mp = MB()
    wolf_pelvis_mesh(mp, pal)
    pelvis_ob = mp.build('wolf_pelvis' + sfx_n, coll, parent=pelvis)
    _add_clumped_fur_gn(pelvis_ob, fur_m, dist_min=0.027, density_max=950.0,
                        tuft_len=0.056 if alpha else 0.048, tuft_rad=0.014 if alpha else 0.012,
                        comb_dir=(0.0, -0.92, -0.28), seed=seed0 + 2, mane_mode='none')

    # 3) BOYUN & GÜR YELE YAKASI (wneck -> wchest çocuğu; göğüs-boyun eklemini tamamen örter!)
    neck = empty('wneck', coll, (0, 0.22, 0.055), chest)
    J['wneck'] = neck
    nk = MB()
    wolf_neck_mesh(nk, pal)
    neck_ob = nk.build('wolf_neck' + sfx_n, coll, parent=neck)
    _add_clumped_fur_gn(neck_ob, fur_m, dist_min=0.022, density_max=1300.0,
                        tuft_len=0.086 if alpha else 0.072, tuft_rad=0.019 if alpha else 0.016,
                        comb_dir=(0.0, -0.84, -0.44), seed=seed0 + 3, mane_mode='all')

    # 4) BAŞ, ÇENE & HAREKETLİ KULAKLAR (whead -> wneck çocuğu)
    head = empty('whead', coll, (0, 0.125, 0.098), neck)
    J['whead'] = head
    hd = MB()
    wolf_head_mesh(hd, pal, alpha=alpha)
    head_ob = hd.build('wolf_head' + sfx_n, coll, parent=head)
    # Yalnız yanak ve kafa arkasında (Y < 0.075) gür yanak yelesi -> göz/burun/diş tertemiz kalır!
    _add_clumped_fur_gn(head_ob, fur_m, dist_min=0.024, density_max=1050.0,
                        tuft_len=0.052 if alpha else 0.044, tuft_rad=0.013,
                        comb_dir=(0.0, -0.86, -0.32), seed=seed0 + 4, mane_mode='cheek', mask_y_max=0.075)

    jaw = empty('wjaw', coll, (0, 0.055, -0.016), head)
    J['wjaw'] = jaw
    jw = MB()
    wolf_jaw_mesh(jw, pal)
    jw.build('wolf_jaw' + sfx_n, coll, parent=jaw)

    for ename, side in (('wearL', -1), ('wearR', 1)):
        ear_e = empty(ename, coll, (side * 0.056, -0.004, 0.092), head)
        J[ename] = ear_e
        em = MB()
        wolf_ear_mesh(em, pal, side)
        em.build(ename + sfx_n, coll, parent=ear_e)

    # 5) DOLGUN FIRÇA KUYRUK (wtail -> wpelvis çocuğu)
    tl_e = empty('wtail', coll, (0, -0.28, 0.044), pelvis)
    J['wtail'] = tl_e
    tl = MB()
    wolf_tail_mesh(tl, pal)
    tail_ob = tl.build('wolf_tail' + sfx_n, coll, parent=tl_e)
    _add_clumped_fur_gn(tail_ob, fur_m, dist_min=0.024, density_max=1150.0,
                        tuft_len=0.082 if alpha else 0.070, tuft_rad=0.017 if alpha else 0.015,
                        comb_dir=(0.0, -0.78, -0.58), seed=seed0 + 5, mane_mode='none')

    # 6) 4 BACAK: önler wchest'e, arkalar wpelvis'e bağlı (omurga esnerken sıfır ayrılma!)
    for idx_l, (name, loc) in enumerate(W_LEG_LOCAL.items()):
        hind = name[0] == 'b'
        seg_parent = pelvis if hind else chest
        hp = empty('w_' + name, coll, (loc.x, loc.y, loc.z), seg_parent)
        u = MB()
        if hind:
            u.sphere((0, -0.012, 0.012), 0.092, (0.82, 1.20, 1.32), pal['mid'], 'wolf_undercoat', 14, 9)
            u.cyl((0, -0.01, 0.01), (0, 0, -W_L1), 0.072, 0.034, 12, pal['mid'], 'wolf_undercoat')
        else:
            u.sphere((0, 0.008, 0.012), 0.080, (0.86, 1.12, 1.26), pal['mid'], 'wolf_undercoat', 14, 9)
            u.cyl((0, 0, 0.03), (0, 0, -W_L1), 0.062, 0.032, 12, pal['mid'], 'wolf_undercoat')
        u.sphere((0, 0, -W_L1), 0.033, (1, 1.05, 1), pal['mid'], 'wolf_undercoat', 9, 6)
        up_ob = u.build('wup_' + name + sfx_n, coll, parent=hp)
        _add_clumped_fur_gn(up_ob, fur_m, dist_min=0.028, density_max=820.0,
                            tuft_len=0.040, tuft_rad=0.011,
                            comb_dir=(0.0, -0.45, -0.88), seed=seed0 + 10 + idx_l, mane_mode='none')

        kn = empty('wk_' + name, coll, (0, 0, -W_L1), hp)
        lo = MB()
        lo.cyl((0, 0, 0), (0, 0.012, -0.195), 0.030, 0.024, 10, pal['light'], 'wolf_undercoat')
        wolf_paw_mesh(lo, pal)
        lo.build('wlo_' + name + sfx_n, coll, parent=kn)
        J['w_' + name] = hp
        J['wk_' + name] = kn

    return J


def mk_wolf(alpha=False):
    def build(coll):
        J = {}
        root = empty('root', coll)
        wolf_rig(coll, root, J, alpha=alpha)
        return root, J
    return build


# ================================================================ İKİ PARÇALI OMURGA UYUMLU 4-BACAK IK & HAREKETLER
W_L1 = 0.205
W_V2 = Vector((0.0, 0.020, -0.218))
W_L2 = W_V2.length
W_OFF2 = math.atan2(W_V2.y, -W_V2.z)
W_REACH = 0.985 * (W_L1 + W_L2)
W_BODY = 0.44
W_CHEST_Y = 0.04
W_PELVIS_Y = -0.04
W_LEG_LOCAL = {
    'fl': Vector((-0.108,  0.16, -0.045)), 'fr': Vector((0.108,  0.16, -0.045)),
    'bl': Vector((-0.104, -0.17, -0.035)), 'br': Vector((0.104, -0.17, -0.035)),
}
W_LEG_BEND = {'fl': -1, 'fr': -1, 'bl': 1, 'br': 1}
WOLF_REST = {'fl': (0.04, -0.06), 'fr': (0.04, -0.06), 'bl': (-0.28, 0.42), 'br': (-0.28, 0.42)}
PAW_Z = 0.004


def _leg_hip_world(leg, body_z, body_pitch, chest_pitch=0.0, pelvis_pitch=0.0):
    hind = leg[0] == 'b'
    seg_off = Vector((0, W_PELVIS_Y if hind else W_CHEST_Y, 0))
    loc_p = pelvis_pitch if hind else chest_pitch
    return Vector((0, 0, body_z)) + _rx(body_pitch) @ (seg_off + _rx(loc_p) @ W_LEG_LOCAL[leg])


def w_rest_foot(leg):
    r0, k0 = WOLF_REST[leg]
    hip = _leg_hip_world(leg, W_BODY, 0.0, 0.0, 0.0)
    p = hip + _rx(r0) @ Vector((0, 0, -W_L1)) + _rx(r0 + k0) @ W_V2
    return p.y, p.z


def wolf_leg_ik(P, leg, foot, body_z, body_pitch, chest_pitch=0.0, pelvis_pitch=0.0):
    hind = leg[0] == 'b'
    loc_p = pelvis_pitch if hind else chest_pitch
    seg_pitch = body_pitch + loc_p
    hip = _leg_hip_world(leg, body_z, body_pitch, chest_pitch, pelvis_pitch)
    v = _rx(-seg_pitch) @ (Vector((W_LEG_LOCAL[leg].x, foot[0], foot[1])) - hip)
    d = min(max(math.hypot(v.y, v.z), 0.08), W_L1 + W_L2 - 1e-4)
    base = math.atan2(v.y, -v.z)
    ck = (W_L1 ** 2 + W_L2 ** 2 - d * d) / (2 * W_L1 * W_L2)
    ct = (W_L1 ** 2 + d * d - W_L2 ** 2) / (2 * W_L1 * d)
    flex = math.pi - math.acos(max(-1.0, min(1.0, ck)))
    top = math.acos(max(-1.0, min(1.0, ct)))
    b = W_LEG_BEND[leg]
    P.rot('w_' + leg, x=base - b * top)
    P.rot('wk_' + leg, x=b * flex - W_OFF2)


W_WALK = {'S': 0.28, 'duty': 0.60, 'lift': 0.075, 'n': 12, 'fps': 16,
          'offs': {'bl': 0.0, 'fl': 0.25, 'br': 0.5, 'fr': 0.75}}
W_RUN  = {'S': 0.42, 'duty': 0.34, 'lift': 0.145, 'n': 10, 'fps': 20,
          'offs': {'bl': 0.0, 'br': 0.08, 'fl': 0.44, 'fr': 0.52}}


def wolf_gait(P, t, G, body_z, pitch, chest_pitch=0.0, pelvis_pitch=0.0, chest_yaw=0.0, pelvis_yaw=0.0):
    feet = {}
    for leg, off in G['offs'].items():
        y0, _ = w_rest_foot(leg)
        dy, lift = hoof_path(t + off, G)
        feet[leg] = (y0 + dy, PAW_Z + lift, stance(t + off, G))
    for _ in range(4):
        worst = 0.0
        for leg, (fy, fz, st) in feet.items():
            if not st:
                continue
            hip = _leg_hip_world(leg, body_z, pitch, chest_pitch, pelvis_pitch)
            dd = math.hypot(fy - hip.y, fz - hip.z)
            worst = max(worst, dd - W_REACH)
        if worst <= 0:
            break
        body_z -= worst * 1.1
    P.loc('wbody', z=body_z)
    P.rot('wbody', x=pitch)
    P.rot('wchest', x=chest_pitch, z=chest_yaw)
    P.rot('wpelvis', x=pelvis_pitch, z=pelvis_yaw)
    for leg, (fy, fz, _) in feet.items():
        wolf_leg_ik(P, leg, (fy, fz), body_z, pitch, chest_pitch, pelvis_pitch)
    return body_z


def wolf_stand(P):
    for leg, (r0, k0) in WOLF_REST.items():
        P.rot('w_' + leg, x=r0)
        P.rot('wk_' + leg, x=k0)


def _set_ears(P, back=0.0, splay=0.0, twitch=0.0):
    """Kulak açıları: back < 0 kulakları saldırgan biçimde geriye yatırır!"""
    P.rot('wearL', x=back + twitch, y=-splay)
    P.rot('wearR', x=back - twitch * 0.6, y=splay)


def w_idle(P, f, n):
    """Tetikte kurt beklemesi: göğüs nefes alır, kulaklar çevreyi tarar, kuyruk doğal salınır."""
    ph = 2 * math.pi * f / n
    wolf_stand(P)
    P.loc('wbody', z=W_BODY - 0.012 + 0.008 * math.sin(ph))
    P.rot('wbody', x=-0.02 + 0.015 * math.sin(ph))
    P.rot('wchest', x=0.03 * math.sin(ph), z=0.04 * math.sin(ph * 0.5))
    P.rot('wpelvis', x=-0.02 * math.sin(ph), z=-0.03 * math.sin(ph * 0.5))
    P.rot('wneck', x=-0.10 + 0.05 * math.sin(ph), z=0.06 * math.sin(ph * 0.5))
    P.rot('whead', x=0.06 - 0.04 * math.sin(ph), z=0.14 * math.sin(ph * 0.5))
    P.rot('wjaw', x=-0.07 - 0.04 * (0.5 + 0.5 * math.sin(ph)))
    _set_ears(P, back=-0.04, splay=0.04, twitch=0.10 * math.sin(ph))
    P.rot('wtail', x=0.06 * math.sin(ph - 0.6), z=0.22 * math.sin(ph - 0.9))


def w_howl(P, f, n):
    """Alfa / Sürü uluması (idle2): sağrı çöker, göğüs kalkar, baş göğe dikilir, çene geniş açılır."""
    t = f / n
    up = ease_seq([(0.0, 0.0), (0.22, 1.0), (0.68, 1.0), (1.0, 0.0)], t)
    vib = math.sin(t * math.pi * 8) * 0.035 * up
    wolf_stand(P)
    P.loc('wbody', z=W_BODY - 0.032 * up)
    P.rot('wbody', x=0.12 * up)
    P.rot('wchest', x=0.16 * up)
    P.rot('wpelvis', x=-0.14 * up)
    P.rot('w_bl', x=-0.38 * up - 0.28)
    P.rot('wk_bl', x=0.42 + 0.50 * up)
    P.rot('w_br', x=-0.38 * up - 0.28)
    P.rot('wk_br', x=0.42 + 0.50 * up)
    P.rot('wneck', x=0.52 * up + vib)
    P.rot('whead', x=0.44 * up - vib)
    P.rot('wjaw', x=-0.06 - 0.52 * up)
    _set_ears(P, back=-0.34 * up, splay=0.18 * up)
    P.rot('wtail', x=-0.12 * up, z=0.14 * math.sin(t * math.pi * 2 - 0.8))


def w_walk(P, f, n):
    """Yırtıcı sızma tırısı: baş alçak, esnek iki parçalı omurga yan salınımı, sıfır kayma IK."""
    t = f / n
    ph = 2 * math.pi * t
    c_yaw = 0.065 * math.sin(ph)
    p_yaw = -0.065 * math.sin(ph)
    wolf_gait(P, t, W_WALK, W_BODY - 0.015 + 0.008 * math.cos(ph * 2), 0.020 * math.cos(ph * 2),
              chest_pitch=-0.03 + 0.03 * math.sin(ph * 2), pelvis_pitch=0.02 - 0.03 * math.sin(ph * 2),
              chest_yaw=c_yaw, pelvis_yaw=p_yaw)
    P.rot('wneck', x=-0.26 + 0.06 * math.sin(ph * 2), z=-c_yaw * 0.6)
    P.rot('whead', x=0.20 - 0.05 * math.sin(ph * 2))
    P.rot('wjaw', x=-0.08)
    _set_ears(P, back=-0.08, splay=0.05)
    P.rot('wtail', x=0.12 + 0.06 * math.sin(ph * 2 - 0.9), z=0.20 * math.sin(ph - 0.9))


def w_run(P, f, n):
    """Gerçek yırtıcı makaslama dörtnalı: arka bacaklar toplanırken omurga kubbeleşir, atılırken uzar + faz gecikmeli kuyruk!"""
    t = f / n
    ph = 2 * math.pi * t
    # flex > 0: toplanma (sırt kubbeleşir: wchest öne/aşağı, wpelvis arkaya/yukarı); flex < 0: ileri uzanma!
    flex = math.sin(ph - 0.35)
    pitch = 0.14 * math.sin(ph - 0.55)
    c_p = -0.15 * flex
    p_p =  0.17 * flex
    wolf_gait(P, t, W_RUN, W_BODY + 0.034 * math.sin(ph * 2 - 1.05), pitch,
              chest_pitch=c_p, pelvis_pitch=p_p,
              chest_yaw=0.04 * math.sin(ph), pelvis_yaw=-0.04 * math.sin(ph))
    P.rot('wneck', x=-0.32 - (pitch + c_p) * 0.95)
    P.rot('whead', x=0.24 + (pitch + c_p) * 0.80)
    P.rot('wjaw', x=-0.20 - 0.10 * max(0.0, math.sin(ph)))
    _set_ears(P, back=-0.28 - 0.10 * max(0.0, -flex), splay=0.14)
    # Faz gecikmeli S-dalgası kuyruk (sin(phase - 0.9))
    P.rot('wtail', x=0.40 + 0.22 * math.sin(ph - 0.9), z=0.14 * math.sin(ph - 0.9))


def w_attack(P, f, n):
    """10 karelik vahşi atılım & ısırma (VURUŞ 5): omurga yay gibi gerilir, kulaklar geriye yatar -> patlayıcı sıçrama & ısırık!"""
    t = f / (n - 1)
    coil  = ease_seq([(0.0, 0.0), (0.22, 1.0), (0.36, 0.0), (1.0, 0.0)], t)
    lunge = ease_seq([(0.22, 0.0), (0.48, 1.0), (0.62, 0.85), (0.88, 0.0), (1.0, 0.0)], t)
    bite  = ease_seq([(0.24, 0.0), (0.44, 1.0), (0.56, 0.10), (0.72, 0.0), (1.0, 0.0)], t)
    wolf_stand(P)
    P.loc('wbody', y=-0.10 * coil + 0.24 * lunge, z=W_BODY - 0.08 * coil + 0.10 * lunge)
    P.rot('wbody', x=-0.16 * coil + 0.28 * lunge)
    # Toplanmada sırt kubbeleşir, atılımda göğüs ileri uzanıp sağrı gerilir!
    P.rot('wchest', x=-0.20 * coil + 0.14 * lunge)
    P.rot('wpelvis', x=0.22 * coil - 0.16 * lunge)
    for leg in ('fl', 'fr'):
        P.rot('w_' + leg, x=0.04 - 0.35 * coil + 0.92 * lunge)
        P.rot('wk_' + leg, x=-0.06 - 0.55 * coil - 0.45 * lunge)
    for leg in ('bl', 'br'):
        P.rot('w_' + leg, x=-0.28 + 0.45 * coil - 0.70 * lunge)
        P.rot('wk_' + leg, x=0.42 + 0.65 * coil - 0.15 * lunge)
    # Isırıktan sonra avı sarsan yana baş sallama (tug): VURUŞ karesinden sonra 3 hızlı salınım
    tug = ease_seq([(0.44, 0.0), (0.54, 1.0), (0.80, 1.0), (0.92, 0.0), (1.0, 0.0)], t)
    shake = math.sin((t - 0.44) * math.pi * 10.0) * tug
    P.rot('wneck', x=0.24 * coil - 0.44 * lunge, z=0.20 * shake)
    P.rot('whead', x=-0.08 * coil + 0.24 * lunge, z=0.26 * shake)
    P.rot('wjaw', x=-0.10 - 0.76 * bite - 0.18 * tug)
    # Saldırı boyunca kulaklar hırçın biçimde geriye yatar!
    _set_ears(P, back=-0.78 * max(coil, lunge), splay=0.34 * max(coil, lunge))
    P.rot('wtail', x=0.56 * lunge - 0.08 * coil, z=0.16 * math.sin(t * math.pi * 2 - 0.9))


def w_hurt(P, f, n):
    k = [0.35, 1.0, 0.65, 0.20][min(f, 3)]
    wolf_stand(P)
    P.loc('wbody', y=-0.06 * k, z=W_BODY - 0.03 * k)
    P.rot('wbody', x=0.14 * k)
    P.rot('wchest', x=0.12 * k, z=0.14 * k)
    P.rot('wpelvis', x=-0.10 * k, z=-0.10 * k)
    P.rot('wneck', x=0.34 * k, z=0.18 * k)
    P.rot('whead', x=0.26 * k, z=0.22 * k)
    P.rot('wjaw', x=-0.44 * k)
    _set_ears(P, back=-0.72 * k, splay=0.32 * k)
    P.rot('wtail', x=-0.42 * k)


def w_death(P, f, n):
    """10 karelik ölüm: sendeler -> omurga kıvrılır -> yan yatar, çene ve kuyruk yere iner."""
    t = f / (n - 1)
    stag = ease_seq([(0.0, 0.0), (0.18, 1.0), (0.38, 0.2), (1.0, 0.0)], t)
    roll = ease_seq([(0.22, 0.0), (0.85, 1.0), (0.93, 1.05), (1.0, 1.0)], t)
    wolf_stand(P)
    P.loc('wbody', z=lerp(W_BODY, 0.13, roll))
    P.rot('wbody', x=0.16 * stag - 0.10 * roll, y=1.42 * roll)
    P.rot('wchest', x=-0.12 * roll, z=0.16 * roll)
    P.rot('wpelvis', x=0.10 * roll, z=-0.14 * roll)
    for leg in ('fl', 'fr'):
        P.rot('w_' + leg, x=0.04 + 0.45 * roll)
        P.rot('wk_' + leg, x=-0.06 - 0.75 * roll)
    for leg in ('bl', 'br'):
        P.rot('w_' + leg, x=-0.28 + 0.35 * roll)
        P.rot('wk_' + leg, x=0.42 + 0.45 * roll)
    P.rot('wneck', x=0.32 * stag - 0.30 * roll)
    P.rot('whead', x=0.24 * stag - 0.18 * roll)
    P.rot('wjaw', x=-0.26 * roll)
    _set_ears(P, back=-0.50 * roll, splay=0.26 * roll)
    P.rot('wtail', x=-0.28 * roll)


def w_sniff(P, f, n):
    """Koklama (idle3): burun yere iner, hızlı kısa koklama nefesleri, bir ön pati kayar, kuyruk sakin sallanır."""
    t = f / n
    ph = 2 * math.pi * t
    low = ease_seq([(0.0, 0.0), (0.18, 1.0), (0.78, 1.0), (1.0, 0.0)], t)
    sn = 0.5 + 0.5 * math.sin(ph * 6.0)
    wolf_stand(P)
    P.loc('wbody', z=W_BODY - 0.020 * low)
    P.rot('wbody', x=-0.06 * low)
    P.rot('wchest', x=-0.10 * low, z=0.06 * math.sin(ph))
    P.rot('wpelvis', x=0.05 * low)
    # Sol ön pati koklarken yarım adım öne kayar
    P.rot('w_fl', x=0.04 + 0.16 * low * (0.5 + 0.5 * math.sin(ph)))
    P.rot('wk_fl', x=-0.06 - 0.10 * low)
    P.rot('wneck', x=-0.95 * low - 0.10 * (1 - low) + 0.05 * sn * low, z=0.12 * math.sin(ph))
    P.rot('whead', x=0.40 * low - 0.06 * sn * low, z=0.10 * math.sin(ph * 2))
    P.rot('wjaw', x=-0.04)
    _set_ears(P, back=0.06 * low, splay=-0.04, twitch=0.12 * math.sin(ph * 3))
    P.rot('wtail', x=0.10, z=0.30 * math.sin(ph * 2 - 0.7))


def w_trapped(P, f, n):
    """Kapana kıstırılma (döngü): sol ön bacak kapanda yere çivili, gövde geri asılır, baş sarsılır,
    çene kapana doğru hırlar, kulaklar geride, kuyruk kıstırılmış."""
    t = f / n
    ph = 2 * math.pi * t
    pull = 0.5 + 0.5 * math.sin(ph)
    jerk = math.sin(ph * 2)
    wolf_stand(P)
    P.loc('wbody', y=-0.05 - 0.05 * pull, z=W_BODY - 0.05 - 0.02 * pull)
    P.rot('wbody', x=-0.10 - 0.06 * pull, z=0.08 * jerk)
    P.rot('wchest', x=-0.10, z=0.10 * jerk)
    P.rot('wpelvis', x=0.14 + 0.06 * pull, z=-0.08 * jerk)
    # Kapan bacağı (fl) önde gergin, diğerleri geri çekiyor
    P.rot('w_fl', x=0.55 + 0.12 * pull)
    P.rot('wk_fl', x=-0.05)
    P.rot('w_fr', x=-0.10 - 0.10 * pull)
    P.rot('wk_fr', x=-0.30)
    for leg in ('bl', 'br'):
        P.rot('w_' + leg, x=-0.05 + 0.25 * pull)
        P.rot('wk_' + leg, x=0.70 + 0.20 * pull)
    P.rot('wneck', x=-0.40 + 0.18 * (1 - pull), z=0.22 * jerk)
    P.rot('whead', x=0.30 - 0.10 * pull, z=0.30 * jerk)
    P.rot('wjaw', x=-0.30 - 0.30 * max(0.0, jerk))
    _set_ears(P, back=-0.70, splay=0.30)
    P.rot('wtail', x=-0.48, z=0.10 * jerk)


WOLF_ANIMS = {
    'idle':   (w_idle,   8,  True,  6,  None),
    'idle2':  (w_howl,   10, True,  8,  None),
    'idle3':  (w_sniff,  12, True,  10, None),
    'trapped': (w_trapped, 10, True, 12, None),
    'walk':   (w_walk,   W_WALK['n'], True, W_WALK['fps'], None),
    'run':    (w_run,    W_RUN['n'],  True, W_RUN['fps'],  None),
    'attack': (w_attack, 10, True,  14, 5),
    'hurt':   (w_hurt,   4,  False, 16, None),
    'death':  (w_death,  10, False, 12, None),
}

WOLF_SPEED = {g: round(G['S'] / (G['duty'] * G['n'] / G['fps']), 3) for g, G in (('walk', W_WALK), ('run', W_RUN))}
