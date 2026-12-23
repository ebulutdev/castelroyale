# Kule İttifakı — Blitz Kıta Yapıları, 5 Kademeli İzci Kulesi, Birimler & 3D Cycles HUD/Sandık İkonları
# Çıktılar: client/assets/props/ (yapılar + _n.webp + 16 kare animasyonlar) ve client/assets/ui/ (3D HUD & sandık ikonları)


def _shingled_roof(mb, cx, cy, z0, hw, hd, h, roof_col, rng):
    """Düz üçgen çatı yerine tek tek eğimli arduvaz/ahşap kiremit sıraları!"""
    rows = 5
    for side in (-1, 1):
        for r in range(rows):
            f0 = r / rows
            f1 = (r + 1) / rows
            zm = z0 + (f0 + f1) * 0.5 * h
            ym = cy + side * (hd * (1.0 - (f0 + f1) * 0.5))
            n_tiles = max(4, int(hw * 8))
            for ti in range(n_tiles):
                xm = cx - hw + (ti + 0.5) * (2 * hw / n_tiles)
                c = jit(roof_col, rng, 0.12)
                tilt = Vector((0.0, -side * hd, h)).normalized()
                norm = Vector((0.0, side * h, hd)).normalized()
                mb.obox((xm, ym, zm), Vector((hw / n_tiles * 0.94, 0, 0)), tilt * (math.hypot(hd, h) / rows * 0.56), norm * 0.032, c, 'tile')
    mb.cyl((cx - hw - 0.05, cy, z0 + h + 0.04), (cx + hw + 0.05, cy, z0 + h + 0.04), 0.055, 0.055, 8, (0.24, 0.16, 0.10), 'wood')


def _stone_quoins(mb, x0, y0, x1, y1, z0, z1, rng):
    """Kale ve kule köşelerine gerçekçi kesme kilit taşları (quoins)."""
    n = max(3, int((z1 - z0) / 0.22))
    dh = (z1 - z0) / n
    for cx in (x0, x1):
        for cy in (y0, y1):
            for i in range(n):
                s = 0.12 if i % 2 == 0 else 0.095
                zb = z0 + i * dh
                mb.box(cx - s, cy - s, zb, cx + s, cy + s, zb + dh - 0.012, jit((0.46, 0.48, 0.52), rng, 0.08), 'rock')


def _add_torch_flame(mb, x, y, z, phase=0.0):
    fl = 0.90 + 0.18 * math.sin(phase * math.pi * 2.0)
    mb.cyl((x, y, z - 0.16), (x, y, z), 0.03, 0.035, 6, (0.24, 0.16, 0.10), 'wood')
    mb.sphere((x, y, z + 0.07 * fl), 0.068 * fl, (1.0, 1.0, 1.45), (1.0, 0.56, 0.12), 'lamp', 8, 5)


def _build_castle_keep(coll, tier=1, phase=0.0, seed=501):
    rng = random.Random(seed + tier)
    mb = MB()
    stone = (0.42, 0.44, 0.48)
    roof_c = (0.10, 0.22, 0.44) if tier < 5 else (0.16, 0.26, 0.52)
    wood = (0.30, 0.19, 0.10)
    gold = (0.86, 0.66, 0.20)

    # Taş temel kaide
    base_s = 1.05 + tier * 0.12
    mb.box(-base_s, -base_s, 0.0, base_s, base_s, 0.24, (0.32, 0.34, 0.38), 'rock')

    # Ana kale gövdesi + köşe kilit taşları + sıcak ışıklı pencereler
    hw = 0.72 + tier * 0.08
    hh = 1.15 + tier * 0.22
    mb.box(-hw, -hw, 0.22, hw, hw, hh, stone if tier >= 3 else (0.68, 0.62, 0.50), 'rock' if tier >= 3 else 'plaster')
    _stone_quoins(mb, -hw, -hw, hw, hw, 0.22, hh, rng)

    # Demir perçinli meşe kale kapısı
    mb.box(-0.24, hw - 0.02, 0.22, 0.24, hw + 0.08, 0.82, wood, 'wood')
    for rz in (0.38, 0.62):
        mb.box(-0.25, hw + 0.07, rz, 0.25, hw + 0.10, rz + 0.04, (0.16, 0.17, 0.20), 'metal')
    # İçeriden sıcak ateş ışığı sızan pencereler
    for wx in (-0.42, 0.42):
        mb.box(wx - 0.09, hw - 0.01, hh * 0.56, wx + 0.09, hw + 0.05, hh * 0.56 + 0.24, (1.0, 0.68, 0.22), 'lamp')

    # Mazgallar (tier >= 3) + Tek tek dizilmiş arduvaz kiremit çatı
    if tier >= 3:
        for sx in (-hw, 0.0, hw):
            for sy in (-hw, hw):
                mb.box(sx - 0.14, sy - 0.10, hh, sx + 0.14, sy + 0.10, hh + 0.24, stone, 'rock')
        # Yan gözetleme burcu
        mb.lathe([(0.34, 0.22), (0.31, hh + 0.58)], (hw * 0.92, -hw * 0.72, 0), 10, stone, 'rock', smooth=False)
        mb.lathe([(0.40, hh + 0.56), (0.02, hh + 1.18)], (hw * 0.92, -hw * 0.72, 0), 10, roof_c, 'tile', smooth=False)
    if tier >= 5:
        # Kraliyet hisarı: 4 köşe altın alemli kule + merkez yüksek hisar!
        for sx in (-1, 1):
            for sy in (-1, 1):
                mb.lathe([(0.30, 0.22), (0.27, hh + 0.65)], (sx * hw * 0.96, sy * hw * 0.96, 0), 10, stone, 'rock', smooth=False)
                mb.lathe([(0.36, hh + 0.62), (0.02, hh + 1.24)], (sx * hw * 0.96, sy * hw * 0.96, 0), 10, roof_c, 'tile', smooth=False)
                mb.sphere((sx * hw * 0.96, sy * hw * 0.96, hh + 1.28), 0.055, (1, 1, 1.3), gold, 'gold', 8, 5)
    _shingled_roof(mb, 0.0, 0.0, hh, hw + 0.12, hw + 0.12, 0.72 + tier * 0.06, roof_c, rng)

    # Dalgalanan sancak + kapı meşaleleri
    wave = math.sin(phase * math.pi * 2.0) * 0.12
    mb.cyl((0.0, 0.0, hh + 0.65), (0.0, 0.0, hh + 1.75), 0.025, 0.018, 6, wood, 'wood')
    mb.obox((0.28, wave * 0.5, hh + 1.50), (0.28, wave, 0.0), (0, 0.02, 0), (0, 0, 0.16), (0.14, 0.36, 0.78), 'cloth')
    _add_torch_flame(mb, -0.38, hw + 0.16, 0.78, phase)
    _add_torch_flame(mb, 0.38, hw + 0.16, 0.78, phase + 0.5)

    ob = mb.build(f'castle_keep_{tier}', coll, bevel=0.010)
    enable_micro_displacement(ob, MAT.get('rock'))


def _war_banner(mb, coll, top, width, length, tc, phase, rng, tag, emblem_glow=True):
    """Kameraya dönük büyük hanedan sancağı (gonfalon): çapraz direkten sarkan, kıvrımlı, kırlangıç kuyruklu kumaş
    + altın kenar şeridi + altın güneş arması + uçlarda püsküller. Kamera (+x,+y)'den baktığı için kumaş normali (1,1,0)."""
    n = Vector((1.0, 1.0, 0.0)).normalized()     # kameraya doğru
    u = Vector((1.0, -1.0, 0.0)).normalized()    # ekran yatayı
    zv = Vector((0.0, 0.0, 1.0))
    T = Vector(top)
    gold = (0.92, 0.70, 0.24)
    nu, nv = 12, 18
    tail = 0.24

    def wave(sx, t):
        # Asılı kumaş: dikey kıvrımlar + rüzgârla uca doğru artan dalga
        # Yalnız öne doğru kabaran kıvrımlar (direğin arkasına hiç geçmez)
        return (0.045 * (0.5 + 0.5 * math.sin(sx * math.pi * 3.0 + phase * math.pi * 2.0)) * (0.3 + t)
                + 0.03 * (0.5 + 0.5 * math.sin(t * math.pi * 2.2 + sx * 1.7 + phase * math.pi * 2.0)) * t)

    def pt(sx, t):
        lc = length * (1.0 - tail * (1.0 - abs(2.0 * sx - 1.0)))
        return T + u * ((sx - 0.5) * width) - zv * (t * lc) + n * wave(sx, t)

    verts, faces = [], []
    for i in range(nu + 1):
        for j in range(nv + 1):
            verts.append(pt(i / nu, j / nv))
    for i in range(nu):
        for j in range(nv):
            a0 = i * (nv + 1) + j
            faces.append((a0, a0 + nv + 1, a0 + nv + 2, a0 + 1))
    mb.add(verts, faces, tc['cloth'], 'cloth', smooth=True)
    # Arka yüz (ince kalınlık hissi, ters yönlü)
    back = [v - n * 0.012 for v in verts]
    mb.add(back, [f[::-1] for f in faces], tuple(c * 0.8 for c in tc['cloth']), 'cloth', smooth=True)

    # Altın kenar şeritleri (iki yan + üst)
    for sx in (0.02, 0.98):
        for j in range(nv):
            p0, p1 = pt(sx, j / nv), pt(sx, (j + 1) / nv)
            mb.cyl(p0 + n * 0.008, p1 + n * 0.008, 0.016, 0.016, 5, gold, 'gold', caps=False)
    mb.cyl(pt(0.0, 0.0) + n * 0.01, pt(1.0, 0.0) + n * 0.01, 0.028, 0.028, 6, gold, 'gold')
    # Kuyruk uçlarındaki altın püsküller
    for sx in (0.0, 1.0):
        q = pt(sx, 1.0)
        mb.sphere((q.x, q.y, q.z - 0.04), 0.035, (1, 1, 1.5), gold, 'gold', 8, 5)
    # Güneş arması: altın disk + 8 ışın (iyileştiren sıcak ışık hissi)
    c = pt(0.5, 0.32) + n * 0.02
    r = width * 0.2
    mb.cyl(c - n * 0.01, c + n * 0.015, r, r, 18, gold, 'gold')
    mb.cyl(c + n * 0.012, c + n * 0.028, r * 0.55, r * 0.55, 16, (1.0, 0.86, 0.48), 'gold')
    for k in range(8):
        ang = k * math.pi / 4.0
        d = u * math.cos(ang) + zv * math.sin(ang)
        p0 = c + d * (r * 1.08) + n * 0.004
        p1 = c + d * (r * (1.55 if k % 2 == 0 else 1.32)) + n * 0.004
        mb.cyl(p0, p1, 0.018, 0.004, 5, gold, 'gold')
    if emblem_glow:
        # Armanın önünde yumuşak altın ışık: sancak "şifa saçıyor" gibi parlar
        add_warm_point_light(coll, f'{tag}_emb', tuple(c + n * 0.35), energy=3.5, color=(1.0, 0.80, 0.42), radius=0.25)


def _sacred_brazier(mb, coll, x, y, z, phase, tag, energy=10.0, scale=1.0):
    """Taş ayaklı demir mangal + canlı alev + sıcak ışık (karakolun şifa ocağı)."""
    s = scale
    mb.cyl((x, y, z), (x, y, z + 0.30 * s), 0.07 * s, 0.05 * s, 8, (0.40, 0.38, 0.35), 'rock')
    mb.lathe([(0.05 * s, 0.0), (0.15 * s, 0.07 * s), (0.17 * s, 0.13 * s)], (x, y, z + 0.30 * s), 12, (0.16, 0.15, 0.15), 'metal', cap_bottom=True)
    fl = 0.9 + 0.15 * math.sin(phase * math.pi * 2.0)
    mb.sphere((x, y, z + 0.47 * s), 0.10 * s * fl, (1.0, 1.0, 1.6), (1.0, 0.58, 0.14), 'lamp', 10, 6)
    mb.sphere((x, y, z + 0.60 * s), 0.05 * s * fl, (1.0, 1.0, 1.8), (1.0, 0.80, 0.35), 'lamp', 8, 5)
    add_warm_point_light(coll, tag, (x, y, z + 0.62 * s), energy=energy, color=(1.0, 0.62, 0.22), radius=0.12)


def _build_outpost(coll, phase=0.0, tier=1, seed=510):
    """Sınır Karakolu = toprağı sahiplenen uzun hanedan SANCAĞI. Her kademede sancak büyür, kaide tahkim edilir;
    altın güneş arması ve sıcak mangal ışığı karakolun bölgesine şifa saçtığını hissettirir."""
    rng = random.Random(seed + tier)
    mb = MB()
    tc = TEAM['blue']
    wood = (0.30, 0.19, 0.10)
    dark_wood = (0.22, 0.14, 0.08)
    stone = (0.56, 0.53, 0.48)
    gold = (0.90, 0.69, 0.23)
    iron = (0.17, 0.16, 0.16)
    t = max(1, min(5, tier))

    # Sancak ölçüleri kademeyle büyür
    pole_h = (3.90, 4.20, 4.55, 4.85, 5.20)[t - 1]
    ban_w = (1.10, 1.18, 1.26, 1.34, 1.44)[t - 1]
    ban_l = (2.00, 2.12, 2.26, 2.40, 2.58)[t - 1]

    # --- Kaide ---
    if t == 1:
        # Toprak höyük + ahşap kazık çit + taş direk yuvası
        mb.lathe([(0.98, 0.0), (0.86, 0.10), (0.55, 0.18), (0.0, 0.20)], (0, 0, 0), 20, (0.36, 0.29, 0.20), 'rock', smooth=True)
        for k in range(14):
            a = k * (math.pi * 2 / 14) + 0.2
            if 0.45 < (a % (math.pi * 2)) < 1.1:
                continue   # kameraya bakan geçit açıklığı
            px, py = math.cos(a) * 0.84, math.sin(a) * 0.84
            h = 0.48 + rng.uniform(-0.05, 0.06)
            mb.cyl((px, py, 0.05), (px, py, h), 0.05, 0.05, 6, jit(wood, rng, 0.1), 'wood')
            mb.cyl((px, py, h), (px, py, h + 0.10), 0.05, 0.0, 6, jit(wood, rng, 0.1), 'wood')
        base_top = 0.20
        mb.cyl((0, 0, 0.12), (0, 0, 0.42), 0.20, 0.16, 10, stone, 'rock')
        z_pole0 = 0.42
    elif t == 2:
        battered_base(mb, 0.0, 0.0, 0.70, 0.70, 0.0, 0.34, (0.48, 0.45, 0.41))
        for k in range(12):
            a = k * (math.pi * 2 / 12) + 0.25
            if 0.45 < (a % (math.pi * 2)) < 1.1:
                continue
            px, py = math.cos(a) * 0.96, math.sin(a) * 0.96
            mb.cyl((px, py, 0.0), (px * 1.06, py * 1.06, 0.62), 0.05, 0.012, 6, jit(wood, rng, 0.1), 'wood')
        mb.cyl((0, 0, 0.34), (0, 0, 0.62), 0.22, 0.18, 10, stone, 'rock')
        z_pole0 = 0.62
    else:
        # Sv.3-5: Mazgallı taş sancak burcu (platform + basamaklı kaide)
        hw = (0.80, 0.86, 0.92)[t - 3]
        hz = (0.62, 0.72, 0.82)[t - 3]
        battered_base(mb, 0.0, 0.0, hw, hw, 0.0, 0.30, (0.46, 0.43, 0.39))
        mb.box(-hw * 0.92, -hw * 0.92, 0.30, hw * 0.92, hw * 0.92, hz, stone, 'stone')
        stone_quoins_box(mb, 0.0, 0.0, hw * 0.92, hw * 0.92, 0.30, hz, rng)
        # Mazgallar (ön iki yüzde açık bırakılan orta boşluk)
        e = hw * 0.92
        for i in range(-2, 3):
            f = i / 2.0 * (e - 0.12)
            for (cx, cy) in ((f, -e), (f, e), (-e, f), (e, f)):
                mb.box(cx - 0.09, cy - 0.09, hz, cx + 0.09, cy + 0.09, hz + 0.20, jit(stone, rng, 0.05), 'rock')
        # Ön basamaklar
        for st_i in range(3):
            z1 = 0.30 + (st_i + 1) * (hz - 0.30) / 3.0
            off = e + 0.32 - st_i * 0.11
            mb.box(-0.24, e - 0.02, 0.0, 0.24, off, z1, jit((0.50, 0.47, 0.43), rng, 0.04), 'rock')
        # Kemerli kapı ışığı
        mb.box(e - 0.01, -0.16, 0.30, e + 0.03, 0.16, 0.56, dark_wood, 'wood')
        mb.box(e + 0.01, -0.10, 0.60, e + 0.04, 0.10, 0.74, (1.0, 0.66, 0.22), 'lamp')
        mb.cyl((0, 0, hz), (0, 0, hz + 0.30), 0.24, 0.20, 12, stone, 'rock')
        z_pole0 = hz + 0.30
        if t >= 4:
            sides = [(-e, -e)] if t == 4 else [(-e, -e), (e, -e), (-e, e)]
            for (cx, cy) in sides:
                crenellated_turret(mb, cx, cy, 0.30, 0.26, 0.0, hz + 0.75, 0.55, tc, rng, gold_finial=True, coll=coll)

    # --- Sancak direği ---
    top_z = pole_h
    mb.cyl((0, 0, z_pole0 - 0.05), (0, 0, top_z + 0.10), 0.065, 0.05, 10, dark_wood, 'wood')
    for bz in (z_pole0 + 0.25, (z_pole0 + top_z) * 0.5, top_z - 0.35):
        mb.cyl((0, 0, bz - 0.03), (0, 0, bz + 0.03), 0.074, 0.074, 10, iron, 'metal')
    # Altın mızrak başı
    mb.sphere((0, 0, top_z + 0.14), 0.06, (1, 1, 1), gold, 'gold', 10, 6)
    mb.cyl((0, 0, top_z + 0.18), (0, 0, top_z + 0.48), 0.05, 0.0, 8, gold, 'gold')
    # Çapraz direk (kameraya paralel) + uç topuzları
    u = Vector((1.0, -1.0, 0.0)).normalized()
    cb_z = top_z - 0.08
    half = ban_w * 0.5 + 0.10
    p0 = Vector((0, 0, cb_z)) - u * half
    p1 = Vector((0, 0, cb_z)) + u * half
    mb.cyl(p0, p1, 0.035, 0.035, 8, dark_wood, 'wood')
    for q in (p0, p1):
        mb.sphere(tuple(q), 0.05, (1, 1, 1), gold, 'gold', 8, 5)
    # Sancak kumaşı (direğin hemen önünde asılı)
    n = Vector((1.0, 1.0, 0.0)).normalized()
    _war_banner(mb, coll, tuple(Vector((0, 0, cb_z - 0.04)) + n * 0.16), ban_w, ban_l, tc, phase, rng, f'op{t}')
    # Kademeyle artan yan flamalar (köşe direkleri)
    if t >= 2:
        corners = [(-0.70, 0.70), (0.70, -0.70)] if t < 5 else [(-0.80, 0.80), (0.80, -0.80), (0.80, 0.80)]
        for (px, py) in corners:
            zb = 0.30 if t == 2 else (0.62, 0.72, 0.82)[t - 3] + 0.18
            ph = 1.15 + 0.08 * t
            mb.cyl((px, py, zb), (px, py, zb + ph), 0.025, 0.02, 6, dark_wood, 'wood')
            mb.cyl((px, py, zb + ph), (px, py, zb + ph + 0.12), 0.024, 0.0, 6, gold, 'gold')
            w = 0.05 * math.sin(phase * math.pi * 2.0 + px)
            tip = Vector((px, py, zb + ph - 0.16)) + u * 0.42 + n * w
            mb.add([(px, py, zb + ph - 0.02), tuple(tip), (px, py, zb + ph - 0.30)], [(0, 1, 2)], tc['cloth'], 'cloth')
            mb.add([(px, py, zb + ph - 0.02), (px, py, zb + ph - 0.30), tuple(tip)], [(0, 1, 2)], tc['cloth'], 'cloth')

    # --- Şifa ocakları: sancağın dibinde sıcak mangallar ---
    if t == 1:
        _sacred_brazier(mb, coll, 0.52, 0.52, 0.10, phase, 'op1_br', energy=7.0, scale=0.85)
    elif t == 2:
        _sacred_brazier(mb, coll, 0.48, 0.18, 0.34, phase, 'op2_br', energy=8.0, scale=0.8)
        _sacred_brazier(mb, coll, 0.18, 0.48, 0.34, phase + 0.5, 'op2_br2', energy=8.0, scale=0.8)
    else:
        e = (0.80, 0.86, 0.92)[t - 3] * 0.92
        hz = (0.62, 0.72, 0.82)[t - 3]
        _sacred_brazier(mb, coll, e - 0.18, 0.40, hz, phase, f'op{t}_br', energy=9.0 + t, scale=0.8)
        _sacred_brazier(mb, coll, 0.40, e - 0.18, hz, phase + 0.5, f'op{t}_br2', energy=9.0 + t, scale=0.8)
        if t == 5:
            _add_torch_flame(mb, e + 0.06, 0.32, 0.70, phase)
            _add_torch_flame(mb, e + 0.06, -0.32, 0.70, phase + 0.25)

    name = 'outpost_frontier' if t <= 1 else f'outpost_frontier_lv{t}'
    ob = mb.build(name, coll, bevel=0.006)
    enable_micro_displacement(ob, MAT.get('rock'))


def _build_scout_tower(coll, lvl=1, phase=0.0, seed=520):
    rng = random.Random(seed + lvl)
    mb = MB()
    wood = (0.34, 0.22, 0.12)
    stone = (0.44, 0.46, 0.50)
    roof_c = (0.12, 0.25, 0.48)
    gold = (0.88, 0.68, 0.20)

    if lvl == 1:
        # Sv.1: Ahşap Gözetleme Kampı
        for sx in (-0.42, 0.42):
            for sy in (-0.42, 0.42):
                mb.box(sx - 0.05, sy - 0.05, 0.0, sx + 0.05, sy + 0.05, 1.45, wood, 'wood')
        mb.box(-0.54, -0.54, 1.25, 0.54, 0.54, 1.35, (0.44, 0.29, 0.16), 'woodh')
        _shingled_roof(mb, 0.0, 0.0, 1.75, 0.56, 0.56, 0.42, roof_c, rng)
    elif lvl == 2:
        # Sv.2: Taş Gözcü Kulesi
        mb.box(-0.55, -0.55, 0.0, 0.55, 0.55, 1.65, stone, 'rock')
        _stone_quoins(mb, -0.55, -0.55, 0.55, 0.55, 0.0, 1.65, rng)
        _shingled_roof(mb, 0.0, 0.0, 1.68, 0.66, 0.66, 0.58, roof_c, rng)
    elif lvl == 3:
        # Sv.3: Atlı Keşif Karargâhı (ahır bölmeli)
        mb.box(-0.52, -0.52, 0.0, 0.52, 0.52, 1.85, stone, 'rock')
        mb.box(-1.05, -0.38, 0.0, -0.50, 0.42, 0.72, wood, 'wood')
        _shingled_roof(mb, -0.78, 0.02, 0.70, 0.34, 0.48, 0.36, (0.40, 0.22, 0.11), rng)
        _shingled_roof(mb, 0.0, 0.0, 1.88, 0.64, 0.64, 0.62, roof_c, rng)
    elif lvl == 4:
        # Sv.4: Fenerli Yüksek Kule (tepesinde sıcak alevli ateş çanağı!)
        mb.lathe([(0.64, 0.0), (0.48, 2.05)], (0, 0, 0), 10, stone, 'rock', smooth=False)
        mb.lathe([(0.56, 2.02), (0.62, 2.28), (0.50, 2.28)], (0, 0, 0), 10, (0.18, 0.19, 0.22), 'metal', smooth=False)
        fl = 0.90 + 0.20 * math.sin(phase * math.pi * 2.0)
        mb.sphere((0.0, 0.0, 2.42), 0.28 * fl, (1.0, 1.0, 1.4), (1.0, 0.52, 0.10), 'lamp', 10, 6)
    else:
        # Sv.5: Kraliyet İstihbarat Kulesi (uzun arduvaz çatılı, altın rüzgâr güllü!)
        mb.lathe([(0.72, 0.0), (0.52, 2.35)], (0, 0, 0), 12, stone, 'rock', smooth=False)
        mb.lathe([(0.68, 2.30), (0.42, 2.95), (0.02, 3.45)], (0, 0, 0), 12, (0.16, 0.26, 0.54), 'tile', smooth=False)
        mb.cyl((0.0, 0.0, 3.40), (0.0, 0.0, 3.92), 0.025, 0.015, 6, gold, 'gold')
        mb.obox((0.18, 0.0, 3.82), (0.24, 0, 0), (0, 0.02, 0), (0, 0, 0.08), gold, 'gold')
        _add_torch_flame(mb, 0.41, 0.41, 1.82, phase)
        _add_torch_flame(mb, -0.41, 0.41, 1.82, phase + 0.5)

    ob = mb.build(f'scout_tower_{lvl}', coll, bevel=0.008)
    enable_micro_displacement(ob, MAT.get('rock'))


def _build_c_lumber(coll, tier=1, seed=530):
    rng = random.Random(seed + tier)
    mb = MB()
    tc = TEAM['blue']
    wood = (0.36, 0.22, 0.11)
    stone = (0.54, 0.51, 0.46)
    gold = (0.88, 0.68, 0.22)

    if tier <= 1:
        mb.box(-0.78, -0.62, 0.0, 0.12, 0.32, 0.78, wood, 'wood')
        _shingled_roof(mb, -0.33, -0.15, 0.76, 0.54, 0.56, 0.48, (0.34, 0.21, 0.10), rng)
        for row in range(3):
            for i in range(3 - row):
                lx = 0.42 + i * 0.20 + row * 0.10
                lz = 0.09 + row * 0.16
                mb.cyl((lx, -0.45, lz), (lx, 0.42, lz), 0.09, 0.085, 8, jit((0.40, 0.25, 0.12), rng, 0.12), 'wood')
        mb.cyl((0.45, 0.78, 0.0), (0.45, 0.78, 0.34), 0.18, 0.16, 10, (0.46, 0.30, 0.15), 'wood')
        mb.cyl((0.45, 0.78, 0.36), (0.72, 0.88, 0.72), 0.022, 0.018, 6, wood, 'wood')
        mb.box(0.40, 0.74, 0.30, 0.56, 0.82, 0.44, (0.66, 0.64, 0.60), 'metal')
        # Çatısı ahşap: kimin olduğu bu flama ile duvardaki bezden okunur
        flag(mb, (-0.72, -0.15, 1.20), 0.62, tc)
        banner(mb, 0.125, -0.42, 0.04, 0.20, 0.72, tc, face='x')
        mb.build('c_lumber', coll, bevel=0.006)
    elif tier == 2:
        # Sv.2: Testere sundurması + ahşap kereste tezgâhı + taş temel + düzenli kütük yığını
        battered_base(mb, -0.34, -0.16, 0.54, 0.54, 0.0, 0.16, (0.48, 0.45, 0.41))
        mb.box(-0.82, -0.66, 0.14, 0.14, 0.34, 0.92, wood, 'wood')
        _shingled_roof(mb, -0.34, -0.16, 0.90, 0.60, 0.62, 0.52, tc['roof'], rng)
        # Ön testere sundurması
        for px in (-0.72, 0.04):
            mb.cyl((px, 0.68, 0.0), (px, 0.68, 0.66), 0.04, 0.036, 8, wood, 'wood')
        mb.box(-0.76, 0.34, 0.64, 0.08, 0.72, 0.72, (0.44, 0.28, 0.14), 'woodh')
        for row in range(3):
            for i in range(4 - row):
                lx = 0.42 + i * 0.19 + row * 0.095
                lz = 0.09 + row * 0.155
                mb.cyl((lx, -0.52, lz), (lx, 0.46, lz), 0.09, 0.085, 8, jit((0.42, 0.26, 0.12), rng, 0.10), 'wood')
        _add_torch_flame(mb, -0.78, 0.40, 0.72, 0.1)
        add_warm_point_light(coll, 'lum2_l', (-0.78, 0.54, 0.80), energy=6.0)
        mb.build('c_lumber_lv2', coll, bevel=0.006)
    elif tier == 3:
        # Sv.3: Gelişmiş Kereste Atölyesi (eğimli taş temel + ahşap karkas + fener + geniş kütük istifi)
        battered_base(mb, -0.34, -0.16, 0.60, 0.58, 0.0, 0.24, (0.46, 0.43, 0.39))
        mb.box(-0.86, -0.68, 0.22, 0.18, 0.36, 1.05, (0.76, 0.68, 0.54), 'plaster')
        timber_frame_wall(mb, (-0.34, 0.36, 0), (1, 0, 0), (0, 1, 0), 1.04, 0.83, 0.22)
        mb.box(-0.48, 0.34, 0.52, -0.22, 0.41, 0.78, (1.0, 0.64, 0.20), 'lamp')
        add_warm_point_light(coll, 'lum3_l', (-0.35, 0.55, 0.68), energy=7.5)
        _shingled_roof(mb, -0.34, -0.16, 1.04, 0.66, 0.66, 0.58, tc['roof'], rng)
        for row in range(4):
            for i in range(4 - row):
                lx = 0.44 + i * 0.19 + row * 0.095
                lz = 0.09 + row * 0.155
                mb.cyl((lx, -0.55, lz), (lx, 0.48, lz), 0.092, 0.088, 8, jit((0.44, 0.28, 0.13), rng, 0.10), 'wood')
        _add_torch_flame(mb, -0.84, 0.44, 0.78, 0.2)
        mb.build('c_lumber_lv3', coll, bevel=0.006)
    elif tier == 4:
        # Sv.4: Vinçli Kereste Deposu (taş alt kat + ahşap karkas üst + büyük döner vinç + ikili fener)
        battered_base(mb, -0.34, -0.16, 0.64, 0.62, 0.0, 0.26, (0.46, 0.43, 0.39))
        mb.box(-0.88, -0.72, 0.24, 0.20, 0.38, 1.24, stone, 'stone')
        stone_quoins_box(mb, -0.34, -0.17, 0.54, 0.55, 0.24, 1.24, rng)
        mb.box(-0.50, 0.36, 0.66, -0.20, 0.44, 0.96, (1.0, 0.66, 0.22), 'lamp')
        add_warm_point_light(coll, 'lum4_l', (-0.35, 0.58, 0.82), energy=8.5)
        _shingled_roof(mb, -0.34, -0.17, 1.24, 0.68, 0.68, 0.60, tc['roof'], rng)
        mb.cyl((0.50, -0.52, 0.0), (0.50, -0.52, 1.48), 0.062, 0.052, 8, wood, 'wood')
        mb.cyl((0.50, -0.52, 1.42), (0.94, 0.08, 1.56), 0.045, 0.036, 8, wood, 'wood')
        for row in range(4):
            for i in range(4 - row):
                lx = 0.44 + i * 0.20 + row * 0.10
                lz = 0.095 + row * 0.16
                mb.cyl((lx, -0.56, lz), (lx, 0.52, lz), 0.094, 0.088, 8, jit((0.46, 0.30, 0.14), rng, 0.10), 'wood')
        _add_torch_flame(mb, -0.84, 0.46, 0.86, 0.0)
        _add_torch_flame(mb, 0.20, 0.46, 0.86, 0.5)
        mb.build('c_lumber_lv4', coll, bevel=0.006)
    else:
        # Sv.5: Kraliyet Kereste Fabrikası (2 katlı taş+karkas değirmen + vinç kolu + altın mahya + ikili fener)
        battered_base(mb, -0.34, -0.17, 0.66, 0.66, 0.0, 0.30, (0.45, 0.42, 0.38))
        mb.box(-0.90, -0.74, 0.28, 0.22, 0.40, 0.95, stone, 'stone')
        stone_quoins_box(mb, -0.34, -0.17, 0.56, 0.57, 0.28, 0.95, rng)
        mb.box(-0.86, -0.70, 0.94, 0.18, 0.36, 1.54, (0.86, 0.78, 0.64), 'plaster')
        timber_frame_wall(mb, (-0.34, 0.36, 0), (1, 0, 0), (0, 1, 0), 1.04, 0.60, 0.94)
        mb.box(-0.52, 0.34, 1.08, -0.20, 0.42, 1.34, (1.0, 0.68, 0.22), 'lamp')
        add_warm_point_light(coll, 'lum5_l', (-0.36, 0.58, 1.22), energy=9.5)
        mb.box(-0.18, -0.58, 1.35, 0.08, -0.32, 2.28, stone, 'rock')
        _shingled_roof(mb, -0.34, -0.17, 1.52, 0.70, 0.70, 0.64, tc['roof'], rng)
        mb.sphere((-0.34, -0.17, 2.22), 0.06, (1, 1, 1.2), gold, 'gold', 8, 5)
        mb.cyl((0.52, -0.55, 0.0), (0.52, -0.55, 1.62), 0.065, 0.055, 8, wood, 'wood')
        mb.cyl((0.52, -0.55, 1.56), (0.98, 0.12, 1.72), 0.048, 0.038, 8, wood, 'wood')
        for row in range(4):
            for i in range(4 - row):
                lx = 0.44 + i * 0.20 + row * 0.10
                lz = 0.095 + row * 0.16
                mb.cyl((lx, -0.56, lz), (lx, 0.54, lz), 0.095, 0.090, 8, jit((0.46, 0.30, 0.14), rng, 0.10), 'wood')
        _add_torch_flame(mb, -0.86, 0.48, 0.92, 0.0)
        _add_torch_flame(mb, 0.22, 0.48, 0.92, 0.5)
        mb.build('c_lumber_lv5', coll, bevel=0.006)


def _build_camp_goblin(coll, phase=0.0, seed=531):
    rng = random.Random(seed)
    mb = MB()
    wood = (0.26, 0.16, 0.09)
    # Sivri kazıklı barikat + yırtık deri çadır + ganimet sandığı + alevli kamp ateşi
    for k in range(10):
        a = k * (math.pi * 2 / 10.0)
        if 0.6 < a < 1.8:
            continue
        px, py = math.cos(a) * 0.98, math.sin(a) * 0.98
        mb.cyl((px, py, 0.0), (px * 1.06, py * 1.06, rng.uniform(0.68, 1.02)), 0.068, 0.012, 6, jit(wood, rng, 0.16), 'wood')
    # Deri çadır
    mb.prism([(-0.45, 0.0), (0.45, 0.0), (0.0, 0.72)], (-0.35, -0.35, 0.0), (1, 0, 0), (0, 0, 1), (0, 1, 0), -0.45, 0.45, (0.44, 0.24, 0.14), 'cloth')
    # Kamp ateşi
    fl = 0.88 + 0.22 * math.sin(phase * math.pi * 2.0)
    mb.sphere((0.28, 0.28, 0.14), 0.18 * fl, (1.0, 1.0, 1.35), (1.0, 0.44, 0.08), 'lamp', 8, 5)
    crate(mb, 0.58, -0.32, 0.16, z=0.0, rng=rng)
    mb.build('camp_goblin', coll, bevel=0.005)


def _build_scout_rider(coll, seed=532):
    rng = random.Random(seed)
    mb = MB()
    # Hızlı pelerinli ve meşaleli atlı gözcü silüeti
    horse_c = (0.34, 0.22, 0.13)
    mb.obox((0, 0, 0.52), (0.42, 0, 0), (0, 0.18, 0), (0, 0, 0.20), horse_c, 'cloth')
    for sx in (-0.28, 0.28):
        for sy in (-0.11, 0.11):
            mb.cyl((sx, sy, 0.0), (sx, sy, 0.44), 0.045, 0.036, 6, horse_c, 'cloth')
    mb.cyl((0.36, 0, 0.58), (0.56, 0, 0.92), 0.11, 0.08, 8, horse_c, 'cloth')
    mb.box(-0.10, -0.14, 0.68, 0.14, 0.14, 1.18, (0.14, 0.34, 0.72), 'cloth')
    mb.sphere((0.02, 0, 1.30), 0.11, (1, 1, 1), (0.78, 0.62, 0.48), 'cloth', 10, 6)
    _add_torch_flame(mb, 0.24, 0.22, 1.36, 0.0)
    mb.build('scout_rider', coll, bevel=0.005)


def _build_battalion_banner(coll, seed=533):
    mb = MB()
    gold = (0.88, 0.68, 0.20)
    mb.cyl((0, 0, 0.0), (0, 0, 1.85), 0.045, 0.032, 8, (0.28, 0.18, 0.10), 'wood')
    mb.sphere((0, 0, 1.92), 0.085, (1, 1, 1.4), gold, 'gold', 8, 5)
    mb.box(-0.52, -0.02, 1.62, 0.52, 0.02, 1.68, gold, 'gold')
    mb.box(-0.44, -0.025, 0.72, 0.44, 0.025, 1.62, (0.14, 0.34, 0.76), 'cloth')
    mb.box(-0.12, -0.035, 0.95, 0.12, 0.035, 1.42, gold, 'gold')
    mb.build('battalion_banner', coll, bevel=0.005)


def _make_wolf_den_ground_mat():
    """Sıfır kenar izli, gürültülü radyal alpha-falloff'lu pençe izli kurt ini çamur/toprak eteği."""
    if 'wolf_den_pad' in MAT:
        return MAT['wolf_den_pad']
    m = bpy.data.materials.new('wolf_den_pad')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    mixs = N.new('ShaderNodeMixShader')
    tr = N.new('ShaderNodeBsdfTransparent')
    bs = N.new('ShaderNodeBsdfPrincipled')
    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']

    nf1 = noise(nt, vec, 3.8, detail=6, rough=0.64)
    nf2 = noise(nt, vec, 16.0, detail=5, rough=0.60)
    col = mul_color(nt, vc.outputs['Color'], maprange(nt, nf1, 0.70, 1.15))
    col = mul_color(nt, col, maprange(nt, nf2, 0.85, 1.10))
    Lk.new(col, bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.94
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.36
    set_in(bp, 'Distance', 0.018)
    Lk.new(nf2, bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])

    # Normalize radius (pad çapı ~2.4m -> Object XY / 2.25)
    sep = N.new('ShaderNodeSeparateXYZ')
    Lk.new(vec, sep.inputs[0])
    sx = N.new('ShaderNodeMath'); sx.operation = 'DIVIDE'
    Lk.new(sep.outputs['X'], sx.inputs[0]); sx.inputs[1].default_value = 2.15
    sy = N.new('ShaderNodeMath'); sy.operation = 'DIVIDE'
    Lk.new(sep.outputs['Y'], sy.inputs[0]); sy.inputs[1].default_value = 2.15
    xx = N.new('ShaderNodeMath'); xx.operation = 'MULTIPLY'
    Lk.new(sx.outputs[0], xx.inputs[0]); Lk.new(sx.outputs[0], xx.inputs[1])
    yy = N.new('ShaderNodeMath'); yy.operation = 'MULTIPLY'
    Lk.new(sy.outputs[0], yy.inputs[0]); Lk.new(sy.outputs[0], yy.inputs[1])
    r2 = N.new('ShaderNodeMath'); r2.operation = 'ADD'
    Lk.new(xx.outputs[0], r2.inputs[0]); Lk.new(yy.outputs[0], r2.inputs[1])
    rr = N.new('ShaderNodeMath'); rr.operation = 'SQRT'
    Lk.new(r2.outputs[0], rr.inputs[0])

    # Organik gürültülü kenar erimesi: 0.36..0.92 aralığında tam 0.0 şeffaflığa düşer -> SIFIR daire izi!
    edge_n = N.new('ShaderNodeMath'); edge_n.operation = 'MULTIPLY_ADD'
    Lk.new(nf1, edge_n.inputs[0]); edge_n.inputs[1].default_value = 0.28
    Lk.new(rr.outputs[0], edge_n.inputs[2])

    op = N.new('ShaderNodeMapRange')
    op.clamp = True
    op.interpolation_type = 'SMOOTHSTEP'
    op.inputs['From Min'].default_value = 0.34
    op.inputs['From Max'].default_value = 0.94
    op.inputs['To Min'].default_value = 0.86
    op.inputs['To Max'].default_value = 0.0
    Lk.new(edge_n.outputs[0], op.inputs['Value'])

    Lk.new(op.outputs['Result'], mixs.inputs['Fac'])
    Lk.new(tr.outputs[0], mixs.inputs[1])
    Lk.new(bs.outputs[0], mixs.inputs[2])
    Lk.new(mixs.outputs[0], out.inputs['Surface'])
    MAT['wolf_den_pad'] = m
    return m


def _jagged_slate_plate(mb, center, size_xyz, rot_euler, color, rng, mat='rock', taper_tip=0.45):
    """Keskin kırık kuzey granit/kayrak kaya plakası (yuvarlak çakıl DEĞİL — köşeli, keskin uçlu 'Kurt Dişi' kaya katmanı!)."""
    from mathutils import Euler
    rot_m = Euler(rot_euler, 'XYZ').to_matrix()
    sx, sy, sz = size_xyz
    cx, cy, cz = center
    # 7-gen kırık taş tabanı -> öne/yukarı sivrilen keskin kaya kaması
    n = 7
    bot_r, mid_r, top_r = [], [], []
    for i in range(n):
        a = 2 * math.pi * i / n + rng.uniform(-0.14, 0.14)
        ca, sa = math.cos(a), math.sin(a)
        jit_r = rng.uniform(0.82, 1.18)
        # +X ekseni kaya saçağının öne uzanan sivri ucudur
        tip_pull = 1.25 if ca > 0.35 else 1.0
        bot_r.append(Vector((ca * sx * jit_r * tip_pull, sa * sy * jit_r, -sz)))
        mid_r.append(Vector((ca * sx * jit_r * (tip_pull * 1.06), sa * sy * jit_r * 0.92, sz * 0.10)))
        top_r.append(Vector((ca * sx * taper_tip * jit_r * tip_pull + sx * 0.18, sa * sy * taper_tip * jit_r, sz)))
    rings = [bot_r, mid_r, top_r]
    verts = []
    for ring in rings:
        for v in ring:
            q = rot_m @ v
            verts.append((cx + q.x, cy + q.y, max(-0.06, cz + q.z)))
    faces = []
    for r in range(2):
        b0, b1 = r * n, (r + 1) * n
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((b0 + j, b0 + j2, b1 + j2, b1 + j))
    faces.append(list(range(n))[::-1])
    faces.append([2 * n + j for j in range(n)])
    mb.add(verts, faces, jit(color, rng, 0.08), mat, smooth=False)


def _add_gnarled_root(mb, pts, r0, r1, color, rng):
    """Kaya sırtını kavrayan eğri büğrü kuru çam kökü."""
    for i in range(len(pts) - 1):
        t0 = i / max(1, len(pts) - 1)
        t1 = (i + 1) / max(1, len(pts) - 1)
        ra = r0 + (r1 - r0) * t0
        rb = r0 + (r1 - r0) * t1
        mb.cyl(pts[i], pts[i + 1], ra, rb, 7, jit(color, rng, 0.10), 'wood')


def _den_boulder(mb, c, size, color, rng, rough=0.30, sub=3):
    """Yuvarlatılmış, aşınmış granit kaya kütlesi (ico + çok frekanslı gürültü): düz plaka yerine doğal tepecik kütlesi."""
    mb.rock(c, size, jit(color, rng, 0.07), 'rock', sub=sub, rng=rng, rough=rough)


def _den_pine(mb, base, h, rng, dead=False):
    """Kaya sırtında kuzey çamı (canlı: 5 kat iğne yaprak konisi · ölü: çıplak dallar)."""
    bx, by, bz = base
    bark = jit((0.20, 0.13, 0.08), rng, 0.08)
    mb.cyl((bx, by, bz - 0.05), (bx, by, bz + h), 0.055 * h, 0.012, 7, bark, 'wood')
    if dead:
        for k in range(6):
            zz = bz + h * (0.30 + 0.11 * k)
            a = rng.uniform(0, 6.28)
            ln = h * (0.32 - 0.04 * k)
            mb.cyl((bx, by, zz), (bx + math.cos(a) * ln, by + math.sin(a) * ln, zz + ln * 0.35), 0.016, 0.003, 5, bark, 'wood')
        return
    for k in range(5):
        t = k / 4.0
        z0 = bz + h * (0.18 + 0.70 * t)
        r = h * (0.30 - 0.22 * t)
        col = jit((0.07, 0.15, 0.08), rng, 0.10)
        mb.cyl((bx, by, z0), (bx, by, z0 + h * 0.30), r, 0.01, 9, col, 'foliage')


def _den_claw_log(mb, p0, p1, r, rng):
    """Üstünde derin kurt pençesi çizikleri olan devrik kütük (bölge işareti)."""
    bark = jit((0.24, 0.15, 0.09), rng, 0.06)
    mb.cyl(p0, p1, r, r * 0.92, 10, bark, 'wood')
    mb.cyl(p1, (p1[0] + (p1[0] - p0[0]) * 0.02, p1[1] + (p1[1] - p0[1]) * 0.02, p1[2]), r * 0.90, r * 0.90, 10, (0.55, 0.40, 0.24), 'wood')
    d = Vector(p1) - Vector(p0)
    L = d.length
    dn = d.normalized()
    side = dn.cross(Vector((0, 0, 1))).normalized()
    for g in range(2):
        mid = Vector(p0) + dn * L * (0.35 + 0.30 * g)
        for s in range(4):
            q = mid + dn * (s - 1.5) * 0.030 + side * (0.02 * s) + Vector((0, 0, r * 0.97))
            mb.obox(q, dn * 0.0045, side * 0.075, Vector((0, 0, 0.006)), (0.10, 0.065, 0.04), 'wood')


def _den_totem(mb, base, rng, h=1.15):
    """Bölge sınırı totemi: kazık + kameraya bakan kurt kafatası (uzun burun, göz çukurları, azı dişleri),
    asılı kurt postu, kemik çıngıraklar ve kızıl bez şeritleri."""
    bx, by, bz = base
    fwd = Vector((0.7071, 0.7071, 0.0))
    rgt = Vector((0.7071, -0.7071, 0.0))
    B = Vector((bx, by, bz))
    wood = jit((0.26, 0.17, 0.10), rng, 0.06)
    bone = (0.84, 0.80, 0.70)
    dark = (0.03, 0.025, 0.02)
    mb.cyl(tuple(B + Vector((0, 0, -0.06))), tuple(B + Vector((0, 0, h))), 0.052, 0.038, 8, wood, 'wood')
    mb.cyl(tuple(B + Vector((0, 0, h))), tuple(B + Vector((0, 0, h + 0.12))), 0.038, 0.004, 8, wood, 'wood')
    # Eğik, boynuz gibi iki yan dal (yatay terazi görünümü yerine)
    for s in (-1, 1):
        p0 = B + Vector((0, 0, h * 0.74))
        p1 = p0 + rgt * (s * 0.26) + Vector((0, 0, 0.20))
        p2 = p1 + rgt * (s * 0.08) + Vector((0, 0, 0.14))
        mb.cyl(tuple(p0), tuple(p1), 0.024, 0.016, 6, wood, 'wood')
        mb.cyl(tuple(p1), tuple(p2), 0.016, 0.005, 6, wood, 'wood')
    # Kurt kafatası: kafatası kubbesi + kameraya uzanan sivrilen burun
    sk = B + Vector((0, 0, h * 0.86)) + fwd * 0.05
    mb.sphere(tuple(sk), 0.10, (1.0, 1.0, 0.82), bone, 'plaster', 14, 9)
    mb.cyl(tuple(sk + fwd * 0.05), tuple(sk + fwd * 0.22 + Vector((0, 0, -0.06))), 0.060, 0.026, 10, bone, 'plaster')
    for s in (-1, 1):
        mb.sphere(tuple(sk + fwd * 0.07 + rgt * (s * 0.045) + Vector((0, 0, 0.02))), 0.026, (1, 1, 0.9), dark, 'plain', 8, 5)
        mb.cyl(tuple(sk + fwd * 0.17 + rgt * (s * 0.025) + Vector((0, 0, -0.06))),
               tuple(sk + fwd * 0.18 + rgt * (s * 0.025) + Vector((0, 0, -0.12))), 0.010, 0.002, 5, bone, 'plaster')
        # Kulak/elmacık çıkıntısı
        mb.cyl(tuple(sk + rgt * (s * 0.06) + Vector((0, 0, 0.05))), tuple(sk + rgt * (s * 0.12) + Vector((0, 0, 0.13))), 0.020, 0.004, 6, bone, 'plaster')
    mb.sphere(tuple(sk + fwd * 0.22 + Vector((0, 0, -0.05))), 0.018, (1, 1, 0.8), dark, 'plain', 6, 4)
    # Kazığa sarılı koyu kurt postu (kameraya bakan düzlemde)
    pc = B + Vector((0, 0, h * 0.50)) + fwd * 0.05
    pelt = [pc + rgt * (-0.11) + Vector((0, 0, 0.14)), pc + rgt * 0.11 + Vector((0, 0, 0.14)),
            pc + rgt * 0.13 + Vector((0, 0, -0.10)), pc + rgt * 0.02 + Vector((0, 0, -0.24)),
            pc + rgt * (-0.12) + Vector((0, 0, -0.12))]
    mb.add([tuple(v) for v in pelt], [(0, 1, 2, 3, 4), (4, 3, 2, 1, 0)], (0.20, 0.18, 0.16), 'cloth', smooth=False)
    # Kızıl bez şeritleri ve kemik çıngıraklar (kameraya dönük)
    for s in (-1, 1):
        top = B + Vector((0, 0, h * 0.74)) + rgt * (s * 0.20) + Vector((0, 0, 0.14))
        strip = [top, top + rgt * (s * 0.06), top + rgt * (s * 0.10) + Vector((0, 0, -0.34)), top + rgt * (s * 0.03) + Vector((0, 0, -0.28))]
        mb.add([tuple(v) for v in strip], [(0, 1, 2, 3), (3, 2, 1, 0)], (0.46, 0.06, 0.04), 'cloth', smooth=False)
        hb = top + Vector((0, 0, -0.02)) + fwd * 0.02
        mb.cyl(tuple(hb), tuple(hb + Vector((0, 0, -0.16))), 0.004, 0.004, 4, (0.30, 0.24, 0.16), 'cloth')
        mb.cyl(tuple(hb + Vector((0, 0, -0.17)) + rgt * -0.04), tuple(hb + Vector((0, 0, -0.19)) + rgt * 0.04), 0.013, 0.011, 6, bone, 'plaster')


def _build_wolf_den(coll, ruined=False, seed=540):
    """Kurt İni v2: yuvarlatılmış granit kaya kütlelerinden doğal tepecik, kameraya bakan derin ve okunaklı mağara ağzı,
    'Kurt Dişi' kaya saçağı, tepede kuru çam, kafatası totemi, pençe izli kütük, kemik yığını, eğrelti & yosun.
    Yıkık hâli: saçak çökmüş, ağız moloz ile mühürlü, ağaç devrik.
    Mağara ağzı doğrudan izometrik kameraya (+X, +Y eksenine) bakar."""
    rng = random.Random(seed + (77 if ruined else 0))
    _make_wolf_den_ground_mat()

    fwd = Vector((0.7071, 0.7071, 0.0))
    rgt = Vector((0.7071, -0.7071, 0.0))
    up = Vector((0.0, 0.0, 1.0))

    def lp(f, r, z):
        p = fwd * f + rgt * r + up * z
        return (p.x, p.y, p.z)

    # 1) Kenarı yumuşakça eriyen çamur avlu (pati izleriyle)
    mb_pad = MB()
    pad_n, pad_r = 32, 2.25
    mud_col = (0.15, 0.115, 0.078) if not ruined else (0.18, 0.15, 0.115)
    pverts = [(0.0, 0.0, 0.006)]
    for i in range(pad_n):
        a = 2 * math.pi * i / pad_n
        rr = pad_r * (1.0 + 0.06 * math.sin(a * 3 + 0.7))
        pverts.append((math.cos(a) * rr, math.sin(a) * rr, 0.004))
    pfaces = [(0, 1 + i, 1 + (i + 1) % pad_n) for i in range(pad_n)]
    mb_pad.add(pverts, pfaces, mud_col, 'wolf_den_pad', smooth=True)
    pad_ob = mb_pad.build(f'wolf_den_pad_{"r" if ruined else "a"}', coll)
    if hasattr(pad_ob, 'visible_shadow'):
        pad_ob.visible_shadow = False

    granite = (0.27, 0.27, 0.27)
    granite_dk = (0.17, 0.17, 0.18)
    granite_lt = (0.36, 0.35, 0.33)
    moss = (0.16, 0.22, 0.10)

    mb_rock = MB()
    mb_prop = MB()
    mb_void = MB()

    if not ruined:
        # 2) Tepecik gövdesi: arka büyük kütle + iki omuz + üst başlık (yuvarlak, aşınmış granit)
        _den_boulder(mb_rock, lp(-0.78, 0.00, 0.62), (1.05, 1.30, 0.88), granite_dk, rng, 0.26)
        _den_boulder(mb_rock, lp(-0.30, -1.02, 0.42), (0.78, 0.66, 0.60), granite, rng, 0.30)
        _den_boulder(mb_rock, lp(-0.30, 1.02, 0.40), (0.76, 0.68, 0.58), granite, rng, 0.30)
        _den_boulder(mb_rock, lp(-0.52, -0.38, 1.22), (0.62, 0.62, 0.48), granite_lt, rng, 0.24)
        _den_boulder(mb_rock, lp(-0.56, 0.44, 1.20), (0.60, 0.58, 0.46), granite, rng, 0.24)
        # Mağara pervazı: iki ağız kayası
        _den_boulder(mb_rock, lp(0.26, -0.80, 0.36), (0.40, 0.36, 0.54), granite_lt, rng, 0.22)
        _den_boulder(mb_rock, lp(0.28, 0.80, 0.34), (0.38, 0.36, 0.52), granite, rng, 0.22)
        # Ön eteklerde küçük kayalar
        for f, r, s in [(0.75, -1.05, 0.20), (0.62, 1.10, 0.22), (1.05, -0.55, 0.11), (0.98, 0.95, 0.12),
                        (0.10, -1.45, 0.24), (0.05, 1.45, 0.23), (-1.30, -0.70, 0.30), (-1.30, 0.70, 0.28)]:
            _den_boulder(mb_rock, lp(f, r, s * 0.55), (s * 1.25, s * 1.0, s * 0.85), granite, rng, 0.32, sub=2)
        # İkonik 'Kurt Dişi' saçağı: ağzın üstüne uzanan keskin kayrak (öne doğru sivrilir)
        _jagged_slate_plate(mb_rock, lp(0.26, 0.00, 1.02), (0.58, 1.00, 0.14), (0.0, -0.20, 0.785), granite_lt, rng, taper_tip=0.30)
        _jagged_slate_plate(mb_rock, lp(0.05, -0.30, 1.12), (0.48, 0.50, 0.14), (0.10, -0.26, 0.60), granite, rng, taper_tip=0.32)
        # Üst yüzeylerde yosun şapkaları
        _den_boulder(mb_rock, lp(-0.62, -0.32, 1.58), (0.40, 0.38, 0.10), moss, rng, 0.22, sub=2)
        _den_boulder(mb_rock, lp(-0.88, 0.30, 1.38), (0.44, 0.40, 0.10), moss, rng, 0.22, sub=2)

        # 3) Derin mağara boşluğu: iç içe kararan üç kabuk (ağızdan içeri bakınca zifiri karanlık okunur)
        for k, (f, sc_, col) in enumerate([(0.24, 1.00, (0.028, 0.026, 0.028)),
                                           (0.06, 0.88, (0.010, 0.009, 0.011)),
                                           (-0.14, 0.74, (0.003, 0.003, 0.004))]):
            mb_void.sphere(lp(f, 0.0, 0.32 * sc_), 0.62 * sc_, (0.78, 0.92, 1.04), col, 'plain', 20, 12)
        # Ağız eşiği: kurtların ezdiği koyu toprak dili
        mb_void.sphere(lp(0.62, 0.0, 0.0), 0.46, (1.25, 1.0, 0.05), (0.07, 0.055, 0.04), 'plain', 14, 6)

        # 4) Tepede kuru çam + yan sırtta canlı çam
        _den_pine(mb_prop, lp(-0.70, 0.20, 1.55), 1.25, rng, dead=True)
        _den_pine(mb_prop, lp(-1.10, -0.95, 0.70), 1.35, rng)
        _den_pine(mb_prop, lp(-1.25, 1.05, 0.55), 0.95, rng)
        # Kaya yüzeyine sarılan kökler
        _add_gnarled_root(mb_prop, [lp(-0.70, 0.20, 1.58), lp(-0.40, 0.55, 1.30), lp(-0.10, 0.90, 0.80), lp(0.15, 1.15, 0.30), lp(0.40, 1.30, 0.02)],
                          0.075, 0.020, (0.22, 0.14, 0.08), rng)
        _add_gnarled_root(mb_prop, [lp(0.10, -0.25, 1.20), lp(0.40, -0.35, 1.00), lp(0.55, -0.42, 0.78)],
                          0.040, 0.010, (0.26, 0.17, 0.10), rng)
        # 5) Kafatası totemi (sol ön) ve pençe izli kütük (sağ ön)
        _den_totem(mb_prop, lp(1.05, -1.05, 0.0), rng)
        _den_claw_log(mb_prop, lp(0.80, 0.85, 0.09), lp(1.30, 0.30, 0.08), 0.085, rng)
    else:
        # ÇÖKMÜŞ İN: kütle alçalmış, saçak kırılıp ağzı kapatmış, moloz yelpazesi
        _den_boulder(mb_rock, lp(-0.70, 0.00, 0.34), (1.00, 1.20, 0.52), granite_dk, rng, 0.30)
        _den_boulder(mb_rock, lp(-0.25, -0.95, 0.32), (0.72, 0.62, 0.46), granite, rng, 0.32)
        _den_boulder(mb_rock, lp(-0.25, 0.95, 0.30), (0.70, 0.62, 0.44), granite, rng, 0.32)
        _den_boulder(mb_rock, lp(0.25, 0.05, 0.32), (0.55, 0.62, 0.40), granite_lt, rng, 0.28)
        _jagged_slate_plate(mb_rock, lp(0.40, -0.10, 0.42), (0.60, 0.40, 0.13), (0.45, 0.35, 0.40), granite_lt, rng, taper_tip=0.35)
        _jagged_slate_plate(mb_rock, lp(0.30, 0.45, 0.30), (0.46, 0.34, 0.12), (-0.40, 0.30, 1.10), granite, rng, taper_tip=0.35)
        for _ in range(16):
            f = rng.uniform(0.30, 1.40)
            r = rng.uniform(-1.10, 1.10)
            s = rng.uniform(0.07, 0.20)
            _den_boulder(mb_rock, lp(f, r, s * 0.45), (s * 1.2, s, s * 0.75), granite, rng, 0.35, sub=2)
        # Devrik çam (kökü havada)
        bark = (0.20, 0.13, 0.08)
        mb_prop.cyl(lp(-0.55, 0.30, 0.95), lp(0.65, 1.35, 0.10), 0.07, 0.02, 8, bark, 'wood')
        for k in range(4):
            mb_prop.cyl(lp(-0.55, 0.30, 0.95), lp(-0.80 + 0.12 * k, 0.05 + 0.15 * k, 1.20 + 0.05 * k), 0.025, 0.004, 5, bark, 'wood')
        # Yere devrilmiş totem
        mb_prop.cyl(lp(1.00, -1.10, 0.04), lp(1.35, -0.25, 0.05), 0.045, 0.034, 8, (0.26, 0.17, 0.10), 'wood')
        mb_prop.sphere(lp(1.40, -0.20, 0.07), 0.075, (1.1, 1.1, 0.8), (0.80, 0.76, 0.66), 'plaster', 10, 6)
        _den_claw_log(mb_prop, lp(0.90, 0.80, 0.08), lp(1.35, 0.30, 0.07), 0.08, rng)

    rock_ob = mb_rock.build(f'wolf_den_rock_{"r" if ruined else "a"}', coll, bevel=0.006)
    enable_micro_displacement(rock_ob, MAT.get('rock'))
    if mb_void.v:
        mb_void.build('wolf_den_void', coll)

    # 6) Kemik yığını: ağzın önünde av artıkları (kaburga yayı, uzun kemikler, geyik kafatası)
    bone_c = (0.80, 0.76, 0.66)
    bone_sh = (0.64, 0.59, 0.49)
    sk_p = lp(0.95, -0.35, 0.07)
    mb_prop.sphere(sk_p, 0.095, (1.38, 0.80, 0.70), bone_c, 'plaster', 10, 6)
    for side in (-1, 1):
        b0 = lp(0.90, -0.35 + side * 0.07, 0.11)
        b1 = lp(0.80, -0.35 + side * 0.26, 0.22)
        b2 = lp(0.72, -0.35 + side * 0.40, 0.36)
        mb_prop.cyl(b0, b1, 0.022, 0.016, 6, bone_c, 'plaster')
        mb_prop.cyl(b1, b2, 0.016, 0.005, 6, bone_c, 'plaster')
    for ri in range(5):
        rf = 1.12 + ri * 0.07
        p_a = lp(rf, 0.18 + ri * 0.02, 0.025)
        p_b = lp(rf - 0.04, 0.33, 0.10 - ri * 0.008)
        p_c = lp(rf - 0.10, 0.46, 0.03)
        mb_prop.cyl(p_a, p_b, 0.014, 0.011, 5, bone_c, 'plaster')
        mb_prop.cyl(p_b, p_c, 0.011, 0.007, 5, bone_sh, 'plaster')
    for bx0, by0, bx1, by1 in [(0.70, 0.10, 1.05, -0.05), (1.40, -0.30, 1.62, -0.55), (1.20, 0.70, 1.48, 0.86)]:
        mb_prop.cyl(lp(bx0, by0, 0.028), lp(bx1, by1, 0.028), 0.019, 0.017, 6, bone_c, 'plaster')
        mb_prop.sphere(lp(bx0, by0, 0.030), 0.027, (1, 1, 0.8), bone_c, 'plaster', 6, 4)
        mb_prop.sphere(lp(bx1, by1, 0.030), 0.025, (1, 1, 0.8), bone_sh, 'plaster', 6, 4)
    # Pati izleri (avlu çamuruna basılmış koyu oval izler, mağaraya doğru)
    for k in range(7):
        f = 1.75 - k * 0.17
        r = (0.10 if k % 2 else -0.10) + 0.05 * math.sin(k)
        c = lp(f, r, 0.008)
        mb_prop.sphere(c, 0.034, (1.2, 1.0, 0.08), (0.06, 0.045, 0.03), 'plain', 8, 4)
        for t in (-1, 0, 1):
            tc = Vector(c) + fwd * 0.05 + rgt * (t * 0.022)
            mb_prop.sphere(tuple(tc), 0.012, (1, 1, 0.08), (0.06, 0.045, 0.03), 'plain', 6, 3)

    # 7) Eğrelti, kuru ot öbekleri ve yosun demetleri
    for fx, fy, fz in [(-0.05, -1.20, 0.10), (0.20, 1.18, 0.10), (-0.80, 0.80, 0.16), (-0.75, -0.85, 0.14),
                       (0.70, -1.20, 0.06), (1.40, 0.95, 0.02), (1.55, -0.95, 0.02)]:
        n_bl = 6
        for k in range(n_bl):
            ang = k * (math.pi * 2 / n_bl) + rng.uniform(-0.2, 0.2)
            p0 = lp(fx, fy, fz)
            ln = rng.uniform(0.18, 0.28)
            p1 = (p0[0] + math.cos(ang) * ln, p0[1] + math.sin(ang) * ln, p0[2] + rng.uniform(0.12, 0.24))
            col = (0.13, 0.23, 0.07) if k % 2 else (0.36, 0.30, 0.14)
            mb_prop.cyl(p0, p1, 0.030, 0.005, 4, jit(col, rng, 0.14), 'leaf')

    mb_prop.build(f'wolf_den_props_{"r" if ruined else "a"}', coll, bevel=0.003)


def _build_wolf_trap(coll, sprung=False, seed=610):
    """Çelik kurt kapanı: çene halkaları + dişler, iki yaprak yay, tetik tablası, zincir ve ahşap kazık.
    Açık: çeneler yere yatık, dişler yukarı · Kapanmış: çeneler dik, dişler kenetli (kanlı)."""
    rng = random.Random(seed)
    iron = (0.20, 0.20, 0.21)
    iron_r = (0.30, 0.17, 0.09)
    wood = (0.28, 0.18, 0.10)
    mb = MB()
    R = 0.36
    # Toprağa yarı gömülü yaprak/toprak zemini
    mb.sphere((0, 0, 0.0), 0.62, (1.0, 0.9, 0.04), (0.17, 0.13, 0.085), 'plain', 18, 6)
    for k in range(9):
        a = rng.uniform(0, 6.28)
        rr = rng.uniform(0.35, 0.60)
        c = (math.cos(a) * rr, math.sin(a) * rr * 0.9, 0.02)
        mb.sphere(c, 0.045, (1.4, 0.8, 0.10), jit((0.26, 0.17, 0.07), rng, 0.2), 'leaf', 6, 3)
    # Taban çubuğu (yay ekseni) ve tetik tablası
    mb.cyl((-R - 0.32, 0, 0.035), (R + 0.32, 0, 0.035), 0.020, 0.020, 8, iron, 'metal')
    mb.cyl((0, 0, 0.03), (0, 0, 0.050), 0.10, 0.10, 14, (0.12, 0.10, 0.09), 'metal')
    # Yaprak yaylar (her iki uçta, U biçimli)
    for s in (-1, 1):
        x0 = s * (R + 0.05)
        x1 = s * (R + 0.34)
        lift = 0.02 if not sprung else 0.10
        mb.cyl((x0, -0.05, 0.05), (x1, -0.04, 0.05 + lift), 0.016, 0.016, 6, iron, 'metal')
        mb.cyl((x0, 0.05, 0.05), (x1, 0.04, 0.05 + lift), 0.016, 0.016, 6, iron, 'metal')
        mb.cyl((x1, -0.05, 0.05 + lift), (x1, 0.05, 0.05 + lift), 0.022, 0.022, 6, iron, 'metal')
    # Çeneler: yarım halka + dişler
    n_seg, n_teeth = 14, 7
    for side in (-1, 1):
        pts = []
        for i in range(n_seg + 1):
            a = math.pi * i / n_seg
            x = math.cos(a) * R
            off = math.sin(a) * R
            if not sprung:
                pts.append(Vector((x, side * off, 0.045)))
            else:
                pts.append(Vector((x, side * 0.012, 0.045 + off * 0.95)))
        for i in range(n_seg):
            mb.cyl(tuple(pts[i]), tuple(pts[i + 1]), 0.019, 0.019, 6, iron, 'metal')
        for t in range(n_teeth):
            a = math.pi * (t + 0.5) / n_teeth
            x = math.cos(a) * R
            off = math.sin(a) * R
            if not sprung:
                b = Vector((x, side * off, 0.05))
                tip = b + Vector((0, -side * 0.02, 0.065))
            else:
                b = Vector((x, side * 0.012, 0.045 + off * 0.95))
                tip = b + Vector((0, -side * 0.035, -0.035))
            mb.cyl(tuple(b), tuple(tip), 0.016, 0.002, 5, iron if t % 2 else iron_r, 'metal')
    if sprung:
        # Çeneler arasında koparılmış kürk tutamı ve kan lekeleri
        mb.sphere((0.05, 0, 0.22), 0.07, (1.4, 0.6, 0.7), (0.28, 0.25, 0.22), 'cloth', 8, 5)
        for k in range(5):
            c = (rng.uniform(-0.40, 0.40), rng.uniform(-0.35, 0.35), 0.012)
            mb.sphere(c, rng.uniform(0.03, 0.07), (1.3, 1.0, 0.08), (0.30, 0.03, 0.025), 'plain', 8, 3)
    # Zincir: sarkan yolda sıralı, birbirine dik dönen oval halkalar + ahşap kazık
    stake = Vector((0.10, 0.80, 0.0))
    c0 = Vector((R + 0.33, 0.0, 0.06))
    c1 = stake + Vector((0, 0, 0.10))
    n_l = 9
    for i in range(n_l):
        t = (i + 0.5) / n_l
        p = c0.lerp(c1, t)
        p.z = max(0.02, p.z - 0.05 * math.sin(t * math.pi))
        ax = (c1 - c0).normalized()
        sd = ax.cross(Vector((0, 0, 1))).normalized() if i % 2 else Vector((0, 0, 1))
        n_r = 8
        ring_pts = []
        for k in range(n_r):
            a = 2 * math.pi * k / n_r
            ring_pts.append(p + ax * (math.cos(a) * 0.050) + sd * (math.sin(a) * 0.026))
        for k in range(n_r):
            mb.cyl(tuple(ring_pts[k]), tuple(ring_pts[(k + 1) % n_r]), 0.008, 0.008, 5, iron, 'metal')
    mb.cyl(tuple(stake + Vector((0, 0, -0.05))), tuple(stake + Vector((0, 0, 0.30))), 0.040, 0.034, 8, wood, 'wood')
    mb.cyl(tuple(stake + Vector((0, 0, 0.30))), tuple(stake + Vector((0, 0, 0.34))), 0.046, 0.046, 8, (0.36, 0.24, 0.14), 'wood')
    mb.build(f'wolf_trap_{"s" if sprung else "o"}', coll, bevel=0.003)


def _build_wolf_totem(coll, seed=660):
    """Kurt bölgesi sınır totemi (bölge kenarlarına serpilir)."""
    rng = random.Random(seed)
    mb = MB()
    mb.sphere((0, 0, 0.0), 0.36, (1.0, 1.0, 0.05), (0.15, 0.12, 0.08), 'plain', 14, 5)
    _den_boulder(mb, (-0.16, -0.10, 0.08), (0.16, 0.14, 0.12), (0.34, 0.35, 0.37), rng, 0.3, sub=2)
    _den_boulder(mb, (0.12, -0.18, 0.06), (0.11, 0.10, 0.09), (0.30, 0.31, 0.33), rng, 0.3, sub=2)
    _den_totem(mb, (0.0, 0.0, 0.0), rng, h=1.05)
    for k in range(6):
        a = k * 1.05 + rng.uniform(-0.2, 0.2)
        p0 = (0.10 * math.cos(a), 0.10 * math.sin(a), 0.02)
        p1 = (p0[0] + math.cos(a) * 0.18, p0[1] + math.sin(a) * 0.18, 0.16)
        mb.cyl(p0, p1, 0.022, 0.004, 4, jit((0.33, 0.28, 0.12), rng, 0.15), 'leaf')
    mb.build('wolf_totem', coll, bevel=0.003)


# ---- 3D CYCLES HUD & SANDIK İKONLARI (128×128 -> client/assets/ui/) ----
def _build_hud_icon(coll, kind):
    rng = random.Random(700 + hash(kind) % 999)
    mb = MB()
    gold = (0.94, 0.74, 0.20)
    wood = (0.42, 0.26, 0.12)
    iron = (0.26, 0.28, 0.32)
    if kind == 'ui_gold':
        # Zengin sıcak ortaçağ altını sikke yığınları (doğrusal RGB: koyu kehribar altın -> beyaz parlama SIFIR!)
        warm_gold = (0.64, 0.34, 0.025)
        deep_gold = (0.46, 0.22, 0.015)
        bright_gold = (0.82, 0.48, 0.04)
        for cx, cy, n in [(-0.26, 0.12, 5), (0.24, 0.14, 4), (-0.02, -0.22, 6), (0.34, -0.20, 3)]:
            for k in range(n):
                z0 = k * 0.082
                mb.cyl((cx, cy, z0), (cx, cy, z0 + 0.068), 0.22, 0.22, 18, jit(warm_gold, rng, 0.04), 'cloth')
                if k == n - 1:
                    mb.cyl((cx, cy, z0 + 0.066), (cx, cy, z0 + 0.086), 0.215, 0.195, 18, deep_gold, 'gold')
                    mb.cyl((cx, cy, z0 + 0.068), (cx, cy, z0 + 0.082), 0.145, 0.145, 16, warm_gold, 'cloth')
                    mb.box(cx - 0.06, cy - 0.025, z0 + 0.080, cx + 0.06, cy + 0.025, z0 + 0.098, bright_gold, 'gold')
                    mb.box(cx - 0.025, cy - 0.06, z0 + 0.080, cx + 0.025, cy + 0.06, z0 + 0.098, bright_gold, 'gold')
        mb.cyl((-0.36, -0.32, 0.06), (-0.28, -0.22, 0.14), 0.20, 0.20, 18, bright_gold, 'gold')
    elif kind == 'ui_food':
        # Kızarmış parlak et budu + koyu altın somun ekmek (doğrusal RGB ile iştah açıcı ton!)
        mb.sphere((-0.14, 0.08, 0.26), 0.34, (1.30, 0.90, 0.72), (0.38, 0.16, 0.032), 'cloth', 16, 10)
        for sx in (-0.30, -0.14, 0.02):
            mb.obox((sx, 0.08, 0.48), (0.04, 0, 0), (0, 0.18, 0), (0, 0, 0.03), (0.56, 0.32, 0.08), 'cloth')
        mb.sphere((0.24, -0.18, 0.24), 0.26, (1.18, 0.88, 0.76), (0.28, 0.055, 0.015), 'cloth', 14, 10)
        mb.cyl((0.44, -0.28, 0.24), (0.72, -0.40, 0.28), 0.055, 0.065, 10, (0.76, 0.70, 0.56), 'plaster')
        mb.sphere((0.74, -0.42, 0.30), 0.075, (1, 1, 1), (0.76, 0.70, 0.56), 'plaster', 8, 6)
    elif kind == 'ui_wood':
        # 3'lü sıkı bağlı sıcak kereste tomruğu + açık altın kesim yüzeyi + yatay halat kuşağı
        bark = (0.16, 0.065, 0.020)
        cut_end = (0.56, 0.34, 0.11)
        rope = (0.42, 0.28, 0.09)
        for y0, z0 in [(-0.22, 0.18), (0.22, 0.18), (0.0, 0.50)]:
            mb.cyl((-0.62, y0, z0), (0.60, y0, z0), 0.20, 0.195, 14, jit(bark, rng, 0.08), 'wood')
            mb.cyl((0.59, y0, z0), (0.63, y0, z0), 0.175, 0.175, 14, cut_end, 'cloth')
            mb.cyl((0.62, y0, z0), (0.64, y0, z0), 0.08, 0.08, 12, (0.36, 0.19, 0.06), 'cloth')
        # Yatay halat kuşağı (X ekseninde kütük demetini sarar!)
        mb.cyl((-0.10, 0.0, 0.30), (0.10, 0.0, 0.30), 0.44, 0.44, 16, rope, 'cloth', caps=False)
    else:
        # Sandık (chest_wood / silver / gold / royal)
        pal = {
            'chest_wood':   ((0.42, 0.25, 0.12), (0.34, 0.36, 0.40)),
            'chest_silver': ((0.28, 0.34, 0.44), (0.78, 0.82, 0.88)),
            'chest_gold':   ((0.48, 0.22, 0.08), (0.94, 0.74, 0.20)),
            'chest_royal':  ((0.36, 0.12, 0.52), (0.96, 0.78, 0.22)),
        }[kind]
        body_c, trim_c = pal
        mb.box(-0.56, -0.38, 0.0, 0.56, 0.38, 0.46, body_c, 'wood')
        mb.cyl((-0.56, 0.0, 0.46), (0.56, 0.0, 0.46), 0.38, 0.38, 12, body_c, 'wood')
        for sx in (-0.42, 0.0, 0.42):
            mb.box(sx - 0.06, -0.41, 0.0, sx + 0.06, 0.41, 0.86, trim_c, 'gold' if 'gold' in kind or 'royal' in kind else 'metal')
        mb.box(-0.12, 0.37, 0.34, 0.12, 0.45, 0.56, (0.96, 0.78, 0.22), 'gold')
    mb.build(kind, coll, bevel=0.008)


def render_blitz_structures(man):
    """Blitz Kıta yapılarını, 5 kademeli İzci Kulesini, 16 kare animasyonları ve 3D HUD/sandık ikonlarını renderlar."""
    props_dir = os.path.join(OUT, 'props')
    ui_dir = os.path.join(OUT, 'ui')
    os.makedirs(props_dir, exist_ok=True)
    os.makedirs(ui_dir, exist_ok=True)

    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = set(only[0]) if only else None
    man.setdefault('blitz_structures', {})
    man.setdefault('ui_icons3d', {})

    structs = [
        ('castle_keep_1', lambda c: _build_castle_keep(c, 1), 512, 2048, False),
        ('castle_keep_3', lambda c: _build_castle_keep(c, 3), 512, 2048, False),
        ('castle_keep_5', lambda c: _build_castle_keep(c, 5), 768, 2560, False),
        ('outpost_frontier', lambda c: _build_outpost(c, 0.0, 1), 640, 2048, False),
        ('outpost_frontier_lv2', lambda c: _build_outpost(c, 0.0, 2), 640, 2048, False),
        ('outpost_frontier_lv3', lambda c: _build_outpost(c, 0.0, 3), 704, 2048, False),
        ('outpost_frontier_lv4', lambda c: _build_outpost(c, 0.0, 4), 768, 2048, False),
        ('outpost_frontier_lv5', lambda c: _build_outpost(c, 0.0, 5), 832, 2560, False),
        ('scout_tower_1', lambda c: _build_scout_tower(c, 1), 512, 2048, False),
        ('scout_tower_2', lambda c: _build_scout_tower(c, 2), 512, 2048, False),
        ('scout_tower_3', lambda c: _build_scout_tower(c, 3), 512, 2048, False),
        ('scout_tower_4', lambda c: _build_scout_tower(c, 4), 512, 2048, True),
        ('scout_tower_5', lambda c: _build_scout_tower(c, 5), 512, 2048, False),
        ('c_lumber', lambda c: _build_c_lumber(c, 1), 512, 2048, False),
        ('c_lumber_lv2', lambda c: _build_c_lumber(c, 2), 512, 2048, False),
        ('c_lumber_lv3', lambda c: _build_c_lumber(c, 3), 512, 2048, False),
        ('c_lumber_lv4', lambda c: _build_c_lumber(c, 4), 576, 2048, False),
        ('c_lumber_lv5', lambda c: _build_c_lumber(c, 5), 640, 2048, False),
        ('camp_goblin', lambda c: _build_camp_goblin(c, 0.0), 512, 2048, True),
        ('wolf_den', lambda c: _build_wolf_den(c, ruined=False), 640, 2048, False),
        ('wolf_den_ruined', lambda c: _build_wolf_den(c, ruined=True), 640, 2048, False),
        ('wolf_trap', lambda c: _build_wolf_trap(c, sprung=False), 256, 1024, False),
        ('wolf_trap_sprung', lambda c: _build_wolf_trap(c, sprung=True), 256, 1024, False),
        ('wolf_totem', lambda c: _build_wolf_totem(c), 256, 1024, False),
        ('scout_rider', lambda c: _build_scout_rider(c), 384, 1536, False),
        ('battalion_banner', lambda c: _build_battalion_banner(c), 384, 1536, False),
    ]
    for name, fn, tpx, upx, is_vol in structs:
        if pick and name not in pick:
            continue
        coll = new_coll(f'bs_{name}')
        fn(coll)
        info = studio_render_asset(name, os.path.join(props_dir, f'{name}.webp'), [coll], (0, 0, 0),
                                   target_px=tpx, ultra_px=upx, foliage=False, volumetric=is_vol, emit_normal=True)
        drop_coll(coll)
        man['blitz_structures'][name] = info

    # 3D HUD & Sandık İkonları (128×128 keskin Cycles!)
    for ik in ('ui_gold', 'ui_food', 'ui_wood', 'chest_wood', 'chest_silver', 'chest_gold', 'chest_royal'):
        if pick and ik not in pick:
            continue
        coll = new_coll(f'ico3d_{ik}')
        _build_hud_icon(coll, ik)
        info = studio_render_asset(ik, os.path.join(ui_dir, f'{ik}.webp'), [coll], (0, 0, 0),
                                   target_px=128, ultra_px=512, foliage=False, volumetric=False, emit_normal=False, shadow=False)
        drop_coll(coll)
        man['ui_icons3d'][ik] = info

    # 16 Karelik Animasyon Atlasları (ultra veya --only açıkça seçilince)
    anims = [
        ('castle_banner_torch_anim', lambda c, ph: _build_castle_keep(c, 3, ph), 256, False),
        ('outpost_banner_anim', lambda c, ph: _build_outpost(c, ph), 256, False),
        ('camp_goblin_fire_anim', lambda c, ph: _build_camp_goblin(c, ph), 256, True),
        ('scout_tower_4_beacon_anim', lambda c, ph: _build_scout_tower(c, 4, ph), 256, True),
    ]
    for aname, afn, fpx, is_vol in anims:
        if pick and aname not in pick:
            continue
        if not pick and QUALITY not in ('ultra',):
            continue
        man['blitz_structures'][aname] = studio_render_anim_sheet(aname, os.path.join(props_dir, f'{aname}.webp'), afn, (0, 0, 0),
                                                                   frame_px=fpx, frames=16, cols=4, volumetric=is_vol)
    print('[blitz_structures] tamamlandı ->', len(man['blitz_structures']), 'yapı,', len(man['ui_icons3d']), '3D ikon')
