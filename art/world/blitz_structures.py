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


def _build_outpost(coll, phase=0.0, seed=510):
    rng = random.Random(seed)
    mb = MB()
    wood = (0.34, 0.22, 0.12)
    stone = (0.44, 0.46, 0.50)
    # Tahkimatlı Sınır Karakolu: taş kaide + ahşap gözetleme platformu + dalgalanan sancak + meşale
    mb.box(-0.78, -0.78, 0.0, 0.78, 0.78, 0.42, stone, 'rock')
    for sx in (-0.52, 0.52):
        for sy in (-0.52, 0.52):
            mb.box(sx - 0.06, sy - 0.06, 0.40, sx + 0.06, sy + 0.06, 1.32, wood, 'wood')
    mb.box(-0.62, -0.62, 1.22, 0.62, 0.62, 1.32, (0.42, 0.28, 0.15), 'woodh')
    _shingled_roof(mb, 0.0, 0.0, 1.65, 0.66, 0.66, 0.52, (0.12, 0.26, 0.52), rng)
    wave = math.sin(phase * math.pi * 2.0) * 0.10
    mb.cyl((0.0, 0.0, 2.10), (0.0, 0.0, 2.85), 0.024, 0.016, 6, wood, 'wood')
    mb.obox((0.26, wave * 0.5, 2.62), (0.26, wave, 0), (0, 0.02, 0), (0, 0, 0.15), (0.16, 0.40, 0.82), 'cloth')
    _add_torch_flame(mb, 0.68, 0.68, 0.85, phase)
    ob = mb.build('outpost_frontier', coll, bevel=0.008)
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


def _build_c_lumber(coll, seed=530):
    rng = random.Random(seed)
    mb = MB()
    wood = (0.36, 0.22, 0.11)
    # Oduncu Kulübesi + kütük yığınları + balta saplı kütük
    mb.box(-0.78, -0.62, 0.0, 0.12, 0.32, 0.78, wood, 'wood')
    _shingled_roof(mb, -0.33, -0.15, 0.76, 0.54, 0.56, 0.48, (0.34, 0.21, 0.10), rng)
    # Kütük yığını
    for row in range(3):
        for i in range(3 - row):
            lx = 0.42 + i * 0.20 + row * 0.10
            lz = 0.09 + row * 0.16
            mb.cyl((lx, -0.45, lz), (lx, 0.42, lz), 0.09, 0.085, 8, jit((0.40, 0.25, 0.12), rng, 0.12), 'wood')
    # Balta saplı kesim kütüğü
    mb.cyl((0.45, 0.78, 0.0), (0.45, 0.78, 0.34), 0.18, 0.16, 10, (0.46, 0.30, 0.15), 'wood')
    mb.cyl((0.45, 0.78, 0.36), (0.72, 0.88, 0.72), 0.022, 0.018, 6, wood, 'wood')
    mb.box(0.40, 0.74, 0.30, 0.56, 0.82, 0.44, (0.68, 0.72, 0.76), 'metal')
    mb.build('c_lumber', coll, bevel=0.006)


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
        ('outpost_frontier', lambda c: _build_outpost(c, 0.0), 512, 2048, False),
        ('scout_tower_1', lambda c: _build_scout_tower(c, 1), 512, 2048, False),
        ('scout_tower_2', lambda c: _build_scout_tower(c, 2), 512, 2048, False),
        ('scout_tower_3', lambda c: _build_scout_tower(c, 3), 512, 2048, False),
        ('scout_tower_4', lambda c: _build_scout_tower(c, 4), 512, 2048, True),
        ('scout_tower_5', lambda c: _build_scout_tower(c, 5), 512, 2048, False),
        ('c_lumber', lambda c: _build_c_lumber(c), 512, 2048, False),
        ('camp_goblin', lambda c: _build_camp_goblin(c, 0.0), 512, 2048, True),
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
