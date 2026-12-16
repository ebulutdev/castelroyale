# Kule İttifakı — Ferah Çevre Prop'ları, Kümelenmiş Ormanlar & 3D Bölge Kaynak Odakları
# (studio_rig.py sonrası exec edilir -> studio_render_asset, studio_render_anim_sheet, apply_smooth_bevel hazır)
# Çıktılar: client/assets/props/ (*.webp + *_n.webp + 16 karelik animasyon atlasları)


def _sss_foliage_mat():
    """Yapraklarda Random Walk Subsurface Scattering açar (kuzey güneşi yapraktan altın-yeşil süzülür!)."""
    fm = MAT.get('foliage')
    if fm and fm.use_nodes:
        for nd in fm.node_tree.nodes:
            if nd.type == 'BSDF_PRINCIPLED':
                bsdf_set(nd, **{'Subsurface Weight': 0.35, 'Subsurface Scale': 0.08})
                if hasattr(nd, 'subsurface_method'):
                    try:
                        nd.subsurface_method = 'RANDOM_WALK'
                    except Exception:
                        pass


def _build_pine_cluster(coll, seed=101, variant='a'):
    _sss_foliage_mat()
    rng = random.Random(seed)
    mb = MB()
    spots = ([(0.0, 0.0, 1.55), (-0.75, 0.42, 1.25), (0.68, -0.36, 1.18), (-0.28, -0.68, 0.98), (0.48, 0.56, 0.92)]
             if variant == 'a' else
             [(0.0, 0.0, 1.62), (0.72, 0.35, 1.32), (-0.65, -0.32, 1.15), (0.18, -0.72, 1.02)])
    for x, y, s in spots:
        nordic_pine(mb, x, y, 0.0, s, rng, season='spring')
    # Taban çalıları & yosunlu kaya dokunuşu
    add_bushes(mb, [(-0.45, 0.55, 0.72), (0.55, -0.45, 0.65)], rng, lambda _x, _y: 0.0, season='spring')
    nordic_boulder(mb, -0.62, -0.52, 0.0, 0.55, rng)
    mb.build(f'pine_cluster_{variant}', coll)


def _build_birch_cluster(coll, seed=203):
    _sss_foliage_mat()
    rng = random.Random(seed)
    mb = MB()
    nordic_autumn_tree(mb, -0.34, 0.12, 0.0, 1.48, rng, season='autumn')
    nordic_autumn_tree(mb, 0.48, -0.24, 0.0, 1.18, rng, season='autumn')
    add_bushes(mb, [(0.15, 0.48, 0.68), (-0.52, -0.38, 0.55)], rng, lambda _x, _y: 0.0, season='autumn')
    mb.build('birch_cluster_autumn', coll)


def _build_cliff_ridge(coll, seed=305, variant='a'):
    rng = random.Random(seed)
    mb = MB()
    if variant == 'a':
        nordic_mountain(mb, 0.0, 0.0, 0.0, 1.45, 1.85, rng, snow=False)
        nordic_cliff(mb, -1.15, 0.48, 0.0, 0.88, 0.72, 1.05, rng)
        nordic_cliff(mb, 1.08, -0.42, 0.0, 0.82, 0.68, 0.92, rng)
    else:
        nordic_mountain(mb, -0.25, 0.15, 0.0, 1.35, 1.65, rng, snow=False)
        nordic_mountain(mb, 0.92, -0.35, 0.0, 1.05, 1.32, rng, snow=False)
        nordic_cliff(mb, -1.05, -0.55, 0.0, 0.75, 0.62, 0.84, rng)
    ob = mb.build(f'cliff_ridge_{variant}', coll, bevel=0.018)
    enable_micro_displacement(ob, MAT.get('cliff'))


def _build_node_mine_gold(coll, seed=401):
    rng = random.Random(seed)
    mb = MB()
    # Arka yontulmuş kayalık & önü tamamen açık ahşap tahkimatlı maden ağzı
    nordic_mountain(mb, 0.0, -0.82, 0.0, 1.32, 1.68, rng, snow=False)
    nordic_cliff(mb, -0.96, -0.32, 0.0, 0.72, 0.64, 0.98, rng)
    nordic_cliff(mb, 0.96, -0.30, 0.0, 0.76, 0.65, 1.02, rng)
    # Karanlık maden galerisi girişi + kalın meşe kirişler
    oak = (0.32, 0.20, 0.10)
    mb.box(-0.42, -0.10, 0.0, 0.42, 0.46, 0.82, (0.03, 0.03, 0.04), 'plain')
    for sx in (-0.44, 0.44):
        mb.box(sx - 0.08, 0.36, 0.0, sx + 0.08, 0.56, 0.92, oak, 'wood')
    mb.box(-0.58, 0.32, 0.86, 0.58, 0.60, 1.04, (0.38, 0.24, 0.12), 'woodh')
    # Sıcak parlayan maden feneri
    mb.sphere((0.36, 0.60, 0.74), 0.085, (1.0, 1.0, 1.25), (1.0, 0.62, 0.14), 'lamp', 8, 5)
    # Raylar & küçük maden vagonu (altın cevheri dolu!)
    for sx in (-0.20, 0.20):
        mb.box(sx - 0.025, 0.50, 0.0, sx + 0.025, 1.38, 0.04, (0.32, 0.34, 0.38), 'metal')
    mb.box(-0.24, 0.78, 0.06, 0.24, 1.24, 0.38, (0.28, 0.18, 0.09), 'wood')
    for ox, oy, oz in [(-0.08, 0.96, 0.42), (0.09, 1.05, 0.41), (0.0, 0.90, 0.45)]:
        mb.rock((ox, oy, oz), (0.11, 0.09, 0.08), (0.94, 0.74, 0.18), 'gold', 1, rng, rough=0.32)
    # Kaya kenarlarında parlayan altın cevher damarları
    for ox, oy, oz in [(-0.95, 0.45, 0.18), (0.85, 0.55, 0.16), (-0.75, 0.85, 0.14)]:
        mb.rock((ox, oy, oz), (0.22, 0.18, 0.16), (0.28, 0.32, 0.38), 'cliff', 1, rng)
        mb.rock((ox + 0.06, oy + 0.06, oz + 0.12), (0.10, 0.08, 0.08), (0.92, 0.72, 0.20), 'gold', 1, rng)
    ob = mb.build('node_mine_gold', coll, bevel=0.010)
    enable_micro_displacement(ob, MAT.get('cliff'))


def _build_node_fertile_mill(coll, phase=0.0, seed=402):
    rng = random.Random(seed)
    mb = MB()
    # Taş tabanlı, konik çatılı şirin Kuzey yel değirmeni + altın buğday demetleri
    stone = (0.48, 0.46, 0.42)
    plaster = (0.76, 0.70, 0.58)
    wood = (0.32, 0.20, 0.11)
    mb.lathe([(0.68, 0.0), (0.64, 0.42), (0.54, 0.48)], (0, 0, 0), 12, stone, 'rock', smooth=False)
    mb.lathe([(0.54, 0.46), (0.44, 1.48)], (0, 0, 0), 12, plaster, 'plaster', smooth=False)
    mb.lathe([(0.52, 1.44), (0.36, 1.82), (0.02, 2.08)], (0, 0, 0), 12, (0.38, 0.17, 0.09), 'tile', smooth=False)
    # Kapı ve pencere ışığı
    mb.box(-0.14, 0.56, 0.0, 0.14, 0.66, 0.44, wood, 'wood')
    mb.box(-0.09, 0.47, 0.92, 0.09, 0.55, 1.12, (1.0, 0.72, 0.25), 'lamp')
    # Dönen yel değirmeni kanatları (phase: 0..1 -> 90° tam simetrik döngü!)
    hub = Vector((0.0, 0.52, 1.38))
    mb.cyl((0.0, 0.35, 1.38), (0.0, 0.62, 1.38), 0.06, 0.05, 8, wood, 'wood')
    ang0 = phase * (math.pi * 0.5)
    for k in range(4):
        a = ang0 + k * (math.pi * 0.5)
        dir_v = Vector((math.cos(a), 0.0, math.sin(a)))
        perp_v = Vector((-math.sin(a), 0.0, math.cos(a)))
        tip = hub + dir_v * 1.05
        mb.cyl(hub + Vector((0, 0.06, 0)), tip + Vector((0, 0.06, 0)), 0.028, 0.020, 6, wood, 'wood')
        # Yelken kumaşı
        c_sail = hub + dir_v * 0.60 + perp_v * 0.14 + Vector((0, 0.09, 0))
        mb.obox(c_sail, dir_v * 0.40, perp_v * 0.13, Vector((0, 0.012, 0)), (0.86, 0.80, 0.66), 'cloth')
    # Etrafında rüzgârda eğilen altın buğday demetleri ve ahşap çit
    sway = math.sin(phase * math.pi * 2.0) * 0.05
    for gx, gy in [(-0.92, 0.42), (-0.75, 0.78), (0.88, 0.52), (0.72, 0.85), (0.98, -0.15)]:
        for _ in range(9):
            ox, oy = gx + rng.uniform(-0.18, 0.18), gy + rng.uniform(-0.18, 0.18)
            mb.cyl((ox, oy, 0.0), (ox + sway, oy + sway * 0.5, rng.uniform(0.32, 0.48)), 0.018, 0.008, 4, (0.84, 0.66, 0.16), 'cloth', caps=False)
    mb.build('node_fertile_mill', coll, bevel=0.008)


def _build_node_lake_dock(coll, seed=403):
    rng = random.Random(seed)
    mb = MB()
    wood = (0.34, 0.22, 0.12)
    wood_d = (0.24, 0.15, 0.08)
    # Ahşap balıkçı iskelesi + kazıklar
    for py in (-0.65, 0.0, 0.65):
        for px in (-0.38, 0.38):
            mb.cyl((px, py, -0.25), (px, py, 0.46), 0.055, 0.048, 7, wood_d, 'wood')
    for i in range(9):
        py = -0.78 + i * 0.195
        mb.box(-0.46, py - 0.08, 0.18, 0.46, py + 0.08, 0.23, jit(wood, rng, 0.12), 'woodh')
    # Fıçı, balık kasası ve ağ direği
    barrel(mb, -0.22, -0.35, rng)
    crate(mb, 0.22, -0.25, 0.15, z=0.23, rng=rng)
    mb.cyl((0.36, 0.62, 0.22), (0.36, 0.62, 1.05), 0.025, 0.018, 6, wood, 'wood')
    mb.sphere((0.36, 0.62, 1.06), 0.065, (1, 1, 1.2), (1.0, 0.68, 0.22), 'lamp', 8, 5)
    mb.build('node_lake_dock', coll, bevel=0.006)


def _build_node_rune_monolith(coll, phase=0.0, seed=404):
    rng = random.Random(seed)
    mb = MB()
    slate = _slate_color(rng, 0.20, 0.28)
    # Taş çember + kadim Viking dikilitaşı + nabız atan rün ışığı (Emission!)
    pulse = 0.72 + 0.28 * math.sin(phase * math.pi * 2.0)
    rune_col = (0.25 * pulse, 0.88 * pulse, 1.0 * pulse)
    _faceted_prism(mb, 0.0, 0.0, 0.0, 0.26, 0.92, 0.74, 8, rng, slate, 'cliff')
    _faceted_prism(mb, 0.0, 0.0, 0.22, 1.95, 0.40, 0.18, 6, rng, jit(slate, rng, 0.06), 'cliff', tilt=(0.04, -0.02))
    # Ön yüzde ışıldayan Viking Rünü (ᛟ)
    mb.box(-0.04, 0.24, 0.78, 0.04, 0.34, 1.56, rune_col, 'lamp')
    mb.beam((-0.14, 0.29, 1.28), (0.14, 0.29, 1.02), 0.055, 0.04, (0, 1, 0), rune_col, 'lamp')
    mb.beam((0.14, 0.29, 1.28), (-0.14, 0.29, 1.02), 0.055, 0.04, (0, 1, 0), rune_col, 'lamp')
    # Çevre küçük taşlar + yükselen enerji zerrecikleri
    for k in range(5):
        a = k * (math.pi * 2 / 5.0) + 0.3
        _faceted_prism(mb, math.cos(a) * 1.15, math.sin(a) * 1.15, 0.0, rng.uniform(0.55, 0.88), 0.22, 0.10, 5, rng, jit(slate, rng, 0.1), 'cliff')
        z_orb = 0.65 + ((phase + k * 0.2) % 1.0) * 1.45
        mb.sphere((math.cos(a + phase) * 0.52, math.sin(a + phase) * 0.52, z_orb), 0.045, (1, 1, 1), rune_col, 'lamp', 6, 4)
    ob = mb.build('node_rune_monolith', coll, bevel=0.012)
    enable_micro_displacement(ob, MAT.get('cliff'))


def render_props3d(man):
    """Ferah çevre prop kümelerini, 3D kaynak odaklarını ve 16 kare animasyon atlaslarını renderlar."""
    out_dir = os.path.join(OUT, 'props')
    os.makedirs(out_dir, exist_ok=True)
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = set(only[0]) if only else None
    man.setdefault('props3d', {})

    items = [
        ('pine_cluster_a', lambda c: _build_pine_cluster(c, 101, 'a'), 512, 2560, True, False),
        ('pine_cluster_b', lambda c: _build_pine_cluster(c, 102, 'b'), 512, 2560, True, False),
        ('birch_cluster_autumn', lambda c: _build_birch_cluster(c, 203), 512, 2048, True, False),
        ('cliff_ridge_a', lambda c: _build_cliff_ridge(c, 305, 'a'), 512, 2048, False, False),
        ('cliff_ridge_b', lambda c: _build_cliff_ridge(c, 306, 'b'), 512, 2048, False, False),
        ('node_mine_gold', lambda c: _build_node_mine_gold(c, 401), 512, 2048, False, False),
        ('node_fertile_mill', lambda c: _build_node_fertile_mill(c, 0.0, 402), 512, 2048, False, False),
        ('node_lake_dock', lambda c: _build_node_lake_dock(c, 403), 512, 2048, False, False),
        ('node_rune_monolith', lambda c: _build_node_rune_monolith(c, 0.0, 404), 512, 2048, False, False),
    ]
    for name, fn, tpx, upx, is_fol, is_vol in items:
        if pick and name not in pick:
            continue
        coll = new_coll(f'p3d_{name}')
        fn(coll)
        info = studio_render_asset(name, os.path.join(out_dir, f'{name}.webp'), [coll], (0, 0, 0),
                                   target_px=tpx, ultra_px=upx, foliage=is_fol, volumetric=is_vol, emit_normal=True)
        drop_coll(coll)
        man['props3d'][name] = info

    # 16 Karelik Animasyon Atlasları (ultra veya --only açıkça istenince)
    anims = [
        ('node_fertile_mill_anim', lambda c, ph: _build_node_fertile_mill(c, ph, 402), 256, False),
        ('node_rune_monolith_anim', lambda c, ph: _build_node_rune_monolith(c, ph, 404), 256, False),
    ]
    for aname, afn, fpx, is_vol in anims:
        if pick and aname not in pick:
            continue
        if not pick and QUALITY not in ('ultra', 'final'):
            continue
        man['props3d'][aname] = studio_render_anim_sheet(aname, os.path.join(out_dir, f'{aname}.webp'), afn, (0, 0, 0),
                                                         frame_px=fpx, frames=16, cols=4, volumetric=is_vol)
    print('[props3d] tamamlandı ->', list(man['props3d'].keys()))
