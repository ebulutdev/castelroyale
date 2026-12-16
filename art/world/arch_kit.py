# Kule İttifakı — Prosedürel Ortaçağ Mimari Yapı Taşları (arch_kit.py)
# Düz silindir+koni yerine: eğimli taş istinat (battered foundation), köşe kilit taşları (quoins),
# konsollu mazgallar (corbels & crenellations), tek tek dizilmiş kiremit sıraları/halkaları,
# ahşap karkas, 2300K sıcak iç ışıklar ve seviyeye göre evrilen zemin avlusu.
# Tüm taş/harç/metal tonları sıcak-nötrdür (R >= B) -> TeamColorShader gri taşı asla boyamaz!

def warm_stone_col(rng=None, base=(0.55, 0.52, 0.47), spread=0.06):
    """Sıcak-nötr kesme taş rengi (R >= G >= B garantili, TeamColorShader sızıntısı sıfır)."""
    if rng is None:
        return base
    k = rng.uniform(1.0 - spread, 1.0 + spread)
    return (min(1.0, base[0] * k), min(1.0, base[1] * k), min(1.0, base[2] * k))


def add_warm_point_light(coll, name, pos, energy=9.0, color=(1.0, 0.56, 0.18), radius=0.08):
    """Cycles ray-traced 2300K sıcak iç mekan / ocak / ateş ışığı."""
    L = bpy.data.lights.new(name, 'POINT')
    L.energy = energy
    L.color = color
    L.shadow_soft_size = radius
    lo = bpy.data.objects.new(name, L)
    lo.location = Vector(pos)
    coll.objects.link(lo)
    lo.parent = MIRROR
    return lo


def battered_base(mb, cx, cy, hw, hd, z0, z1, col=(0.48, 0.45, 0.41), flare=0.14, mat='rock'):
    """Eğimli kesme taş istinat temeli: tabanı üstten %14 daha geniş trapezoid kaide."""
    bw, bd = hw * (1.0 + flare), hd * (1.0 + flare)
    verts = [
        (cx - bw, cy - bd, z0), (cx + bw, cy - bd, z0), (cx + bw, cy + bd, z0), (cx - bw, cy + bd, z0),
        (cx - hw, cy - hd, z1), (cx + hw, cy - hd, z1), (cx + hw, cy + hd, z1), (cx - hw, cy + hd, z1),
    ]
    faces = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
    ]
    mb.add(verts, faces, col, mat)


def stone_quoins_box(mb, cx, cy, hw, hd, z0, z1, rng, col=(0.58, 0.55, 0.49), step=0.18):
    """Köşelerde dışa çıkıntılı alternatif uzun/kısa kesme kilit taşları (quoins)."""
    z = z0
    idx = 0
    while z < z1 - 0.02:
        hgt = min(step, z1 - z)
        for sx in (-1, 1):
            for sy in (-1, 1):
                px, py = cx + sx * hw, cy + sy * hd
                lx, ly = (0.24, 0.13) if idx % 2 == 0 else (0.13, 0.24)
                x0, x1 = sorted([px - sx * lx, px + sx * 0.028])
                y0, y1 = sorted([py - sy * ly, py + sy * 0.028])
                mb.box(x0, y0, z + 0.005, x1, y1, z + hgt - 0.005, warm_stone_col(rng, col, 0.08), 'rock')
        z += hgt
        idx += 1


def shingle_cone_roof(mb, cx, cy, z0, r_base, h, roof_col, rng, rings=6, gold_finial=False):
    """Düz koni yerine üst üste binen kademeli 3B kiremit halkalı konik burç çatısı!"""
    # Alt ahşap destek konisi (kiremitler arasında boşluk görünmemesi için)
    mb.lathe([(r_base * 0.96, 0.0), (0.015, h * 0.96)], (cx, cy, z0), 12, (0.28, 0.17, 0.09), 'woodh', smooth=False)
    slope_len = math.hypot(r_base, h)
    ring_h = slope_len / rings
    for r_idx in range(rings):
        f0 = r_idx / rings
        f1 = (r_idx + 1) / rings
        fm = (f0 + f1) * 0.5
        rr = r_base * (1.0 - fm) + 0.022
        zz = z0 + h * fm
        n_tiles = max(6, int(round((2.0 * math.pi * rr) / 0.135)))
        ang_off = (math.pi / n_tiles) if (r_idx % 2) else 0.0
        for ti in range(n_tiles):
            a = (ti / n_tiles) * 2.0 * math.pi + ang_off
            dir_r = Vector((math.cos(a), math.sin(a), 0.0))
            tan_t = Vector((-math.sin(a), math.cos(a), 0.0))
            # Hafif rastgele eğim (±2.5 derece) ve doğal kiremit ton farkı
            micro = rng.uniform(-0.045, 0.045)
            slope_v = (-dir_r * r_base + Vector((0, 0, h))).normalized()
            norm_v = (dir_r * h + Vector((0, 0, r_base))).normalized()
            st = (slope_v - norm_v * (0.10 + micro)).normalized()
            nt = (norm_v + st * 0.08).normalized()
            tile_w = (2.0 * math.pi * rr / n_tiles) * 0.54
            cc = Vector((cx + math.cos(a) * rr, cy + math.sin(a) * rr, zz)) + norm_v * 0.012
            col = tuple(min(1.0, c * rng.uniform(0.82, 1.18)) for c in roof_col)
            mb.obox(cc, tan_t * tile_w, st * (ring_h * 0.62), nt * 0.016, col, 'tile')
    # Tepe metal/altın kapak & alem
    if gold_finial:
        mb.cyl((cx, cy, z0 + h - 0.02), (cx, cy, z0 + h + 0.24), 0.022, 0.010, 8, (0.86, 0.66, 0.20), 'gold')
        mb.sphere((cx, cy, z0 + h + 0.14), 0.048, (1, 1, 1.25), (0.90, 0.70, 0.22), 'gold', 8, 5)
    else:
        mb.sphere((cx, cy, z0 + h + 0.02), 0.036, (1, 1, 1.15), (0.22, 0.21, 0.20), 'metal', 8, 5)


def crenellated_turret(mb, cx, cy, r_bot, r_top, z0, z1, roof_h, tc, rng,
                       gold_finial=False, stone_base=(0.54, 0.51, 0.46), has_glow=True, coll=None):
    """Gerçek ortaçağ taş burcu: eğimli kaide + taş gövde + konsollu mazgallar + sıcak mazgal + kiremitli çatı."""
    # 1) Eğimli taş kaide (battered base)
    z_bat = z0 + min(0.32, (z1 - z0) * 0.24)
    mb.lathe([(r_bot * 1.16, z0), (r_bot, z_bat)], (cx, cy, 0.0), 12, warm_stone_col(rng, (0.45, 0.43, 0.39), 0.04), 'rock', smooth=False)
    # 2) Ana kesme taş gövde + ortada taş kuşak
    mb.lathe([(r_bot, z_bat), (r_top, z1 - 0.14)], (cx, cy, 0.0), 12, warm_stone_col(rng, stone_base, 0.04), 'stone', smooth=False)
    z_mid = (z_bat + z1) * 0.52
    r_mid = (r_bot + r_top) * 0.5
    mb.lathe([(r_mid + 0.032, z_mid - 0.03), (r_mid + 0.032, z_mid + 0.03)], (cx, cy, 0.0), 12, warm_stone_col(rng, (0.60, 0.57, 0.51), 0.04), 'rock', smooth=False)
    # 3) Konsol çıkmalı siperlik (corbels & machicolations)
    r_parapet = r_top + 0.075
    n_corb = 10
    for i in range(n_corb):
        a = (i / n_corb) * 2.0 * math.pi
        dir_r = Vector((math.cos(a), math.sin(a), 0.0))
        tan_t = Vector((-math.sin(a), math.cos(a), 0.0))
        cp = Vector((cx, cy, z1 - 0.14)) + dir_r * (r_top + 0.025)
        mb.obox(cp, dir_r * 0.048, tan_t * 0.032, Vector((0, 0, 0.065)), warm_stone_col(rng, (0.48, 0.45, 0.41), 0.06), 'rock')
    mb.lathe([(r_parapet, z1 - 0.08), (r_parapet, z1 + 0.06)], (cx, cy, 0.0), 12, warm_stone_col(rng, stone_base, 0.05), 'rock', smooth=False)
    # Mazgal dişleri (crenellations)
    n_merl = 8
    for i in range(n_merl):
        a = (i / n_merl) * 2.0 * math.pi + 0.18
        dir_r = Vector((math.cos(a), math.sin(a), 0.0))
        tan_t = Vector((-math.sin(a), math.cos(a), 0.0))
        mp = Vector((cx, cy, z1 + 0.14)) + dir_r * (r_parapet - 0.035)
        mb.obox(mp, dir_r * 0.042, tan_t * 0.068, Vector((0, 0, 0.085)), warm_stone_col(rng, (0.58, 0.55, 0.49), 0.07), 'rock')
    # 4) Kameraya bakan sıcak ışıklı okçu mazgalı
    if has_glow:
        for a in (math.pi * 0.25, math.pi * 0.72, -math.pi * 0.18):
            dir_r = Vector((math.cos(a), math.sin(a), 0.0))
            tan_t = Vector((-math.sin(a), math.cos(a), 0.0))
            sp = Vector((cx, cy, (z_bat + z1) * 0.56)) + dir_r * (r_mid + 0.010)
            mb.obox(sp, dir_r * 0.016, tan_t * 0.028, Vector((0, 0, 0.11)), (1.0, 0.62, 0.20), 'lamp')
            mb.obox(sp - dir_r * 0.008, dir_r * 0.014, tan_t * 0.048, Vector((0, 0, 0.135)), (0.36, 0.34, 0.31), 'rock')
        if coll is not None:
            add_warm_point_light(coll, f'turret_l_{int(cx*10)}_{int(cy*10)}', (cx + r_mid * 0.9, cy + r_mid * 0.9, (z_bat + z1) * 0.56), energy=4.5)
    # 5) Kiremit halkalı konik çatı
    if roof_h > 0.05:
        shingle_cone_roof(mb, cx, cy, z1 + 0.10, r_parapet + 0.06, roof_h, tc['roof'], rng, rings=max(4, int(roof_h / 0.12)), gold_finial=gold_finial)


def timber_frame_wall(mb, center, ea, en, w, h, z_bot, wood=(0.26, 0.15, 0.08), plaster=(0.86, 0.80, 0.68), cross=True):
    """Sıva duvarın önünde 3B meşe dikmeler, yatay kuşaklar ve çapraz payandalar."""
    c = Vector(center)
    ea = Vector(ea).normalized()
    en = Vector(en).normalized()
    up = Vector((0, 0, 1))
    P = lambda u, zz: c + ea * u + up * zz
    # Dikmeler
    for u in (-w * 0.5 + 0.035, 0.0, w * 0.5 - 0.035):
        mb.beam(P(u, z_bot), P(u, z_bot + h), 0.065, 0.028, en, wood, 'wood')
    # Alt & üst yatay kuşak
    mb.beam(P(-w * 0.5, z_bot + 0.035), P(w * 0.5, z_bot + 0.035), 0.065, 0.028, en, wood, 'woodh')
    mb.beam(P(-w * 0.5, z_bot + h - 0.035), P(w * 0.5, z_bot + h - 0.035), 0.065, 0.028, en, wood, 'woodh')
    if cross:
        for sgn in (-1, 1):
            mb.beam(P(sgn * (w * 0.5 - 0.06), z_bot + 0.06), P(sgn * 0.06, z_bot + h - 0.06), 0.048, 0.024, en, wood, 'wood')


def courtyard_pad(mb, r, tier, rng, color=(0.45, 0.37, 0.26)):
    """Seviyeye göre evrilen Z=0.0m avlu:
    Sv.1: toprak+çakıl -> Sv.2-3: ahşap/taş bordür -> Sv.4-5: kesme taş kraliyet avlusu + taş babalar."""
    ground_pad(mb, r * (1.0 + 0.04 * (tier - 1)), color, rng)
    if tier >= 2:
        # Taş döşeme sayısı seviyeyle artar
        n_stones = 10 + tier * 6
        for i in range(n_stones):
            a = (i * 2.39996) + rng.uniform(-0.12, 0.12)
            d = r * math.sqrt((i + 0.5) / (n_stones + 3.0)) * (0.76 + tier * 0.03)
            px, py = math.cos(a) * d, math.sin(a) * d
            rw, rh = rng.uniform(0.075, 0.125), rng.uniform(0.065, 0.110)
            ang = rng.uniform(0, math.pi)
            ax = Vector((math.cos(ang), math.sin(ang), 0)) * rw
            ay = Vector((-math.sin(ang), math.cos(ang), 0)) * rh
            mb.obox(Vector((px, py, 0.008)), ax, ay, Vector((0, 0, 0.009)), warm_stone_col(rng, (0.54, 0.51, 0.46), 0.10), 'rock')
    if tier >= 4:
        # Köşe taş babaları ve bordür taşları
        n_b = 12 if tier == 4 else 16
        for i in range(n_b):
            a = (i / n_b) * 2.0 * math.pi + 0.2
            bx, by = math.cos(a) * (r * 0.86), math.sin(a) * (r * 0.86)
            dir_r = Vector((math.cos(a), math.sin(a), 0))
            tan_t = Vector((-math.sin(a), math.cos(a), 0))
            mb.obox(Vector((bx, by, 0.022)), dir_r * 0.055, tan_t * 0.095, Vector((0, 0, 0.022)), warm_stone_col(rng, (0.50, 0.47, 0.43), 0.08), 'rock')
            if tier >= 5 and i % 4 == 0:
                mb.box(bx - 0.055, by - 0.055, 0.0, bx + 0.055, by + 0.055, 0.22, warm_stone_col(rng, (0.56, 0.53, 0.48), 0.06), 'rock')
                mb.sphere((bx, by, 0.25), 0.042, (1, 1, 1), (0.86, 0.66, 0.20), 'gold', 8, 5)
