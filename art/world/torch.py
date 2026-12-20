# Kule İttifakı — ELDE TUTULAN MEŞALE (Cycles) + ATLI EL İZİ (build_assets.py tarafından exec edilir)
#
# 1) render_torch_kit(man): ahşap sap + katran emdirilmiş bez sargı + demir kafes + 3 katmanlı prosedürel alev
#    (flames.py'deki alev kabukları) + yükselen korlar. Alevin kendi nokta ışığı sapı, sargıyı ve kafesi
#    gerçek olarak aydınlatır (sıcak yan ışık, kafes gölgesi). 20 karelik kusursuz döngü, oyun kamerasıyla aynı izometrik açı.
#    Çıktı: client/assets/fx/torch_held.webp/.json  (ankraj = tutamak noktası)
#
# 2) hand_track(man): atlının (knight_*) her yön × animasyon karesinde SOL (kalkan/dizgin) elinin
#    atlas pikselindeki konumu + gövdeye göre önde/arkada bilgisi. Render YOK, yalnız poz + izdüşüm (saniyeler sürer).
#    Çıktı: client/assets/sprites/knight_hand.json → istemci meşaleyi kare kare ele kilitler (kopuk durmaz).

TORCH_FRAMES = 20
TORCH_K = 2.6                 # metre başına piksel çarpanı (PPU1 * k); oyunda ~1/k ölçekle gösterilir
TORCH_GRIP = (0.0, 0.0, 0.0)  # tutamak (ankraj) noktası


def _torch_principled(name, col, rough=0.7, metal=0.0, emit=None, emit_str=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*col, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit is not None:
        bsdf.inputs['Emission Color'].default_value = (*emit, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emit_str
    return m


def _cone(coll, name, r1, r2, depth, z0, mat, segs=16, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth)
    for v in bm.verts:
        v.co.z += z0 + depth / 2
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.parent = parent
    return ob


def _torch_body(coll, parent):
    """Ahşap sap, bez sargı (korlu), demir kafes. Alev tabanı z≈0.36 m'de."""
    wood = _torch_principled('TorchWood', (0.20, 0.11, 0.05), rough=0.82)
    cloth = _torch_principled('TorchCloth', (0.10, 0.07, 0.05), rough=0.95, emit=(1.0, 0.32, 0.05), emit_str=0.9)
    iron = _torch_principled('TorchIron', (0.10, 0.10, 0.11), rough=0.45, metal=1.0)
    # sap: tutamaktan aşağı 0.16 m, yukarı 0.30 m (hafif konik)
    _cone(coll, 'shaft', 0.017, 0.021, 0.46, -0.16, wood, 14, parent)
    # bez sargı (kafesin içinde, alevin kökü)
    _cone(coll, 'wrap', 0.032, 0.036, 0.075, 0.29, cloth, 16, parent)
    # demir kafes: iki halka + 6 dikey çubuk
    for z, r in ((0.285, 0.040), (0.365, 0.046)):
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=False, segments=20, radius=r)
        me = bpy.data.meshes.new('ring')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('ring', me)
        ob.location.z = z
        mod = ob.modifiers.new('sk', 'SKIN')
        for sv in me.skin_vertices[0].data:
            sv.radius = (0.0045, 0.0045)
        me.materials.append(iron)
        coll.objects.link(ob)
        ob.parent = parent
    for i in range(6):
        a = i / 6 * math.tau
        rod = _cone(coll, f'rod{i}', 0.0035, 0.0035, 0.085, 0.282, iron, 6, parent)
        rod.location = (math.cos(a) * 0.043, math.sin(a) * 0.043, 0.0)
    return wood, cloth, iron


def render_torch_kit(man):
    os.makedirs(FX_DIR, exist_ok=True)
    sun = bpy.data.objects['Sun']
    rim = bpy.data.objects.get('SceneRim')
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved = (sun.hide_render, rim.hide_render if rim else None, bg.default_value, sc.view_settings.exposure)
    # Gece: güneş yok, çok zayıf ay dolgusu (sap ve kafes alev ışığıyla okunur)
    sun.hide_render = True
    if rim:
        rim.hide_render = True
    bg.default_value = 0.015
    sc.view_settings.exposure = -1.0

    m_outer = _make_flame_mat('TFlameOuter', (1.0, 0.22, 0.008), (0.78, 0.035, 0.001), 2.4, 4.8, 0.0)
    m_mid = _make_flame_mat('TFlameMid', (1.0, 0.50, 0.035), (1.0, 0.16, 0.005), 4.0, 6.0, 1.0)
    m_core = _make_flame_mat('TFlameCore', (1.0, 0.94, 0.42), (1.0, 0.46, 0.04), 7.0, 6.8, 2.0)
    m_ember = bpy.data.materials.new('TFlameEmber')
    m_ember.use_nodes = True
    nt = m_ember.node_tree
    nt.nodes.clear()
    eo = nt.nodes.new('ShaderNodeOutputMaterial')
    ee = nt.nodes.new('ShaderNodeEmission')
    ee.inputs['Color'].default_value = (1.0, 0.44, 0.03, 1.0)
    ee.inputs['Strength'].default_value = 5.5
    nt.links.new(ee.outputs[0], eo.inputs['Surface'])

    ppu = PPU1 * TORCH_K
    FW, FH = 64, 136
    # Kamera: oyunla aynı izometrik yön; tutamak (0,0,0) karede (FW/2, FH*0.80) noktasına oturur
    ax, ay = FW / 2, round(FH * 0.80, 1)
    cam = sc.camera
    cam.rotation_euler = Matrix((RB, U, D)).transposed().to_euler()
    cam.data.ortho_scale = max(FW, FH) / ppu
    cx, cy = FW / 2 - ax, FH / 2 - ay
    cam.location = Vector((0, 0, 0)) + RB * (cx / ppu) - U * (cy / ppu) + D * 40.0
    sc.render.resolution_x, sc.render.resolution_y = FW, FH
    sc.render.film_transparent = True
    st = sc.render.image_settings
    st.file_format, st.color_mode, st.color_depth = 'PNG', 'RGBA', '8'

    cols = 10
    rows = math.ceil(TORCH_FRAMES / cols)
    sheet = np.zeros((rows * FH, cols * FW, 4), np.float32)
    frames_meta = {}
    for fi in range(TORCH_FRAMES):
        t = fi / TORCH_FRAMES
        ang = 2.0 * math.pi * t
        for idx_m, mat in enumerate((m_outer, m_mid, m_core)):
            mat.node_tree.nodes['FlameNoise'].inputs['W'].default_value = 1.25 * math.sin(ang + idx_m * 0.7)
            mat.node_tree.nodes['FlameMap'].inputs['Location'].default_value = (
                0.35 * math.cos(ang + idx_m), 0.35 * math.sin(ang + idx_m), -0.65 * math.cos(ang))
        coll = new_coll(f'torch_{fi}')
        root = bpy.data.objects.new('troot', None)
        coll.objects.link(root)
        root.parent = MIRROR
        _torch_body(coll, root)
        fl = bpy.data.objects.new('fl', None)
        coll.objects.link(fl)
        fl.parent = root
        fl.location.z = 0.33
        fl.scale = (0.33, 0.33, 0.44)
        for nm, mat, r, h, sd, ph in (('o', m_outer, 0.21, 0.98, 1.1, 0.0), ('m', m_mid, 0.145, 0.74, 2.7, 0.5), ('c', m_core, 0.085, 0.44, 4.3, 1.1)):
            ob = _build_flame_shell('tfl_' + nm, coll, mat, r, h, sd, ang + ph)
            ob.parent = fl
        emb = _build_embers(coll, m_ember, t)
        emb.parent = fl
        # Alevin gerçek ışığı: titreşen sıcak nokta ışık (sap, sargı ve kafes buna göre aydınlanır / gölgelenir)
        ld = bpy.data.lights.new('tl', 'POINT')
        ld.energy = 9.0 * (0.9 + 0.1 * math.sin(ang * 3))
        ld.color = (1.0, 0.55, 0.22)
        ld.shadow_soft_size = 0.04
        lo = bpy.data.objects.new('tl', ld)
        coll.objects.link(lo)
        lo.parent = root
        lo.location = (0.01 * math.sin(ang * 2), 0.01 * math.cos(ang * 2), 0.42)
        show_only([coll], shadow=False)
        bpy.context.view_layer.update()
        fp = os.path.join(TMP, f'_torch_{fi:02d}.png')
        sc.render.filepath = fp
        bpy.ops.render.render(write_still=True)
        px = _read_img_arr(fp)[::-1]
        r_i, c_i = divmod(fi, cols)
        sheet[r_i * FH:(r_i + 1) * FH, c_i * FW:(c_i + 1) * FW] = px
        frames_meta[f't_{fi}'] = {
            'frame': {'x': c_i * FW, 'y': r_i * FH, 'w': FW, 'h': FH}, 'rotated': False, 'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': FW, 'h': FH}, 'sourceSize': {'w': FW, 'h': FH}}
        drop_coll(coll)
        if os.path.exists(fp):
            os.remove(fp)
        print('torch frame', fi)

    for mat in (m_outer, m_mid, m_core, m_ember):
        bpy.data.materials.remove(mat)
    for nm in ('TorchWood', 'TorchCloth', 'TorchIron'):
        for m in [m for m in bpy.data.materials if m.name.startswith(nm)]:
            bpy.data.materials.remove(m)
    sun.hide_render, _r, bg.default_value, sc.view_settings.exposure = saved[0], None, saved[2], saved[3]
    if rim:
        rim.hide_render = saved[1]

    out_webp = os.path.join(FX_DIR, 'torch_held.webp')
    out_json = os.path.join(FX_DIR, 'torch_held.json')
    save_rgba_webp(sheet[::-1], out_webp, quality=94, mode='RGBA')
    with open(out_json, 'w', encoding='utf-8') as fh:
        json.dump({'frames': frames_meta, 'meta': {'image': 'torch_held.webp', 'size': {'w': cols * FW, 'h': rows * FH}, 'scale': '1'}}, fh)
    man.setdefault('fx', {})['torch_held'] = {
        'atlas': rel(out_webp), 'json': rel(out_json), 'fw': FW, 'fh': FH, 'frames': TORCH_FRAMES, 'fps': 20,
        'ax': ax, 'ay': ay, 'k': TORCH_K, 'flameY': round(ay - 0.40 * ppu, 1)}
    print('TORCH rendered ->', out_webp)


def hand_track(man):
    """Atlının sol (kalkan/dizgin) eli: atlas kare indeksine göre [x, y, önde(1)/arkada(0)] (paketlenmiş atlas pikseli, ankraja göre)."""
    out = {}
    for name, (builder, anims, k, ko) in unit_table().items():
        if not name.startswith('knight_blue'):
            continue
        coll = new_coll('ht_' + name)
        root, J = builder(coll)
        P = Pose(J)
        hand = J['r_wrL']
        chest = J['r_spine']
        ppu = PPU1 * ko
        per = {}
        for facing, rz, frames in unit_plan(name, anims):
            arr = {}
            for anim, f, i in frames:
                P.reset()
                root.rotation_euler.z = rz
                fn, n = anims[anim][0], anims[anim][1]
                fn(P, f, n)
                bpy.context.view_layer.update()
                P.finish()
                bpy.context.view_layer.update()
                hp = hand.matrix_world.translation
                cp = chest.matrix_world.translation
                x = hp.dot(RB) * ppu
                y = -hp.dot(U) * ppu
                front = 1 if (hp - cp).dot(D) > -0.02 else 0
                arr[i] = [round(x, 1), round(y, 1), front]
            per[facing] = arr
        drop_coll(coll)
        out['knight'] = per
        print('hand track', name, {fc: len(v) for fc, v in per.items()})
    p = os.path.join(OUT, 'sprites', 'knight_hand.json')
    with open(p, 'w', encoding='utf-8') as fh:
        json.dump(out, fh)
    man.setdefault('fx', {})['knight_hand'] = rel(p)
    print('HAND TRACK ->', p)
