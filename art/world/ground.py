# Kule İttifakı — NORTHGARD STİLİ 3D DAĞLIK VADİ, KAYALIKLAR, ORMAN VE NEHİR
# (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
class Field:
    """Render edilecek zemin: merkez noktası + ekran yarı boyutları + maske + yükselti modu."""
    def __init__(self, gc, half_w_px, half_h_px, mask, seed, mode='base'):
        self.gc = gc
        self.hu = half_w_px / PPU1 + 1.8
        self.hw = half_h_px / (PPU1 * math.sin(ELEV)) + 4.8
        self.mask = mask          # (x, y) -> (toprak/patika 0..1, su 0..1)
        self.seed = seed
        self.mode = mode          # 'base' | 'river'

    def uw(self, u, w):
        return self.gc[0] + (u + w) / SQ2, self.gc[1] + (w - u) / SQ2

    def area(self):
        return 4 * self.hu * self.hw

    def rand_xy(self, rng):
        return self.uw(rng.uniform(-self.hu, self.hu), rng.uniform(-self.hw, self.hw))

    def m1(self, x, y):
        d, w = self.mask(np.array([x]), np.array([y]))
        return float(d[0]), float(w[0])


def wob(t, a, b):
    return 0.18 * np.sin(0.75 * t + a) + 0.09 * np.sin(1.9 * t + b)


def soft(d, edge=0.22):
    return np.clip(0.5 - d / edge, 0, 1)


def seg_dist(x, y, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(x - (ax + t * dx), y - (ay + t * dy))


def seg_dist_pt(px, py, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def yard_mask(x, y, cx, cy):
    """Ana kule çevresinde çok yumuşak avlu ve çimene eriyen hafif, göze batmayan patika izi."""
    ang = np.arctan2(y - cy, x - cx)
    dc = np.hypot(x - cx, y - cy) - (1.95 + 0.35 * np.sin(ang * 3 + 0.6) + 0.20 * np.cos(ang * 2 - 0.8))
    yard = soft(dc, edge=1.7) * 0.56

    # Çok silik, doğal çimen arasına karışan patika izleri (belirgin X şeridi yok)
    wx = x + wob(y, 1.2, 2.5) * 1.8
    wy = y + wob(x, 2.3, 0.8) * 1.8
    trails = [
        ((7.0, 7.0), (2.4, 4.6)),
        ((2.4, 4.6), (-3.5, 2.3)),
        ((-3.5, 2.3), (-9.0, 1.0)),
        ((7.0, 7.0), (4.6, 2.4)),
        ((4.6, 2.4), (2.3, -3.5)),
        ((2.3, -3.5), (1.0, -9.0)),
        ((7.0, 7.0), (9.6, 12.4)),
        ((9.6, 12.4), (11.5, 18.0)),
        ((11.5, 18.0), (13.0, 23.0)),
        ((7.0, 7.0), (12.4, 9.6)),
        ((12.4, 9.6), (18.0, 11.5)),
        ((18.0, 11.5), (23.0, 13.0)),
    ]
    dt = np.full_like(x, 99.0)
    for a, b in trails:
        dt = np.minimum(dt, seg_dist(wx, wy, a, b) - 0.14)
    # Patikayı çimen kümeleriyle bolca kesintiye uğrat
    breakup = 0.42 * np.sin(0.68 * x + 0.52 * y) * np.cos(0.58 * y - 0.40 * x) + 0.22 * np.sin(1.6 * x - 1.4 * y)
    trail = soft(dt + np.maximum(0.0, breakup), edge=1.55) * 0.30
    return np.maximum(yard, trail)


def base_mask(x, y):
    return yard_mask(x, y, 7, 7), np.zeros_like(x)


# --- Arena: iki üs haritasının birebir kopyası (rakip üstte (7,7), kendin altta (29,29)).
A_TOP, A_BOT = (7.0, 7.0), (29.0, 29.0)
SHIFT = 22.0
RIVER_S, RIVER_HALF = 36.0, 1.32          # gx+gy = 36: iki kulenin tam ortası
BRIDGES = [(23.0, 13.0), (13.0, 23.0)]    # sağ ve sol Northgard geçiş köprüsü
BR_HALF = 0.96


def bridge_links():
    """Köprü başlarındaki yumuşak yaklaşma izleri."""
    out = []
    h = BR_HALF
    for bx, by in BRIDGES:
        out += [((bx + h, by + h), (bx + h + 1.0, by + h + 1.0)), ((bx - h, by - h), (bx - h - 1.0, by - h - 1.0))]
    return out


def river_dist(x, y):
    u = x - y
    bridge_calm = np.clip(np.minimum(np.abs(u + 10.0), np.abs(u - 10.0)) / 3.0, 0.15, 1.0)
    meander = (0.24 * np.sin(0.55 * u + 0.4) + 0.12 * np.cos(1.35 * u - 0.8)) * bridge_calm
    width_var = (0.14 * np.sin(0.8 * u - 1.1)) * bridge_calm
    return np.abs(x + y - RIVER_S + meander) - (RIVER_HALF + width_var)


def river_mask(x, y):
    d = np.full_like(x, 99.0)
    for a, b in bridge_links():
        d = np.minimum(d, seg_dist(x, y, a, b) - 0.42)
    rv = river_dist(x, y)
    d = np.minimum(d, rv - 0.42)
    return soft(d, edge=0.95) * 0.58, soft(rv, 0.18)


def _hill_elevation_base(x, y):
    """
    Oynanabilir vadi elması ve köprü koridorları tamamen düz kalır;
    dış kenarlar göz yormayan, yumuşak ve ferah çimenli kuzey tepelerine (+0.35m .. +0.95m) yükselir.
    """
    dx = np.maximum(-5.2 - x, x - 19.2)
    dy = np.maximum(-5.2 - y, y - 19.2)
    dv = -7.2 - (x + y)
    sd = np.maximum(np.maximum(dx, dy), dv * 0.72)

    corridors = [
        ((-9.0, 1.0), (1.0, 4.5)),
        ((1.0, -9.0), (4.5, 1.0)),
        ((13.0, 23.0), (9.5, 13.0)),
        ((23.0, 13.0), (13.0, 9.5)),
    ]
    cd = np.full_like(x, 99.0)
    for a, b in corridors:
        cd = np.minimum(cd, seg_dist(x, y, a, b))
    corr_mask = np.clip((cd - 3.2) / 2.6, 0.0, 1.0)

    u = np.abs(x - y)
    v = x + y
    riv_near = np.minimum(np.abs(v - 36.0), np.abs(v + 8.0))
    flank_keep = np.clip((u - 14.5) / 3.0, 0.0, 1.0)
    seam_mask = np.maximum(np.clip((riv_near - 3.0) / 2.6, 0.0, 1.0), flank_keep)

    t = np.clip(sd / 6.0, 0.0, 1.0)
    ramp = t * t * (3.0 - 2.0 * t)
    # Yumuşak yuvarlak kuzey tepeleri (keskin duvar değil, huzurlu engebeli çayır)
    r1 = 0.5 + 0.5 * np.sin(0.22 * x + 0.18 * y + 0.4)
    r2 = 0.5 + 0.5 * np.cos(0.36 * x - 0.30 * y + 1.5)
    hills = (0.35 + 0.42 * r1 + 0.22 * r2) * ramp * corr_mask * seam_mask
    return hills


def _hill_elevation_river(x, y):
    """Nehrin yalnızca en dış uçlarında (|u|>14.5) çok hafif çimenli kıyı tepesi."""
    u = np.abs(x - y)
    rv = river_dist(x, y)
    flank = np.clip((u - 14.5) / 4.2, 0.0, 1.0)
    flank = flank * flank * (3.0 - 2.0 * flank)
    bank = np.clip((rv - 0.4) / 1.8, 0.0, 1.0)
    r1 = 0.5 + 0.5 * np.sin(0.22 * x + 0.18 * y + 0.4)
    return (0.32 + 0.36 * r1) * flank * bank


def ground_h(x, y, m, wtr, mode='base'):
    base_z = (0.026 * np.sin(1.3 * x) * np.sin(1.1 * y)
              + 0.012 * np.sin(3.6 * x + 1.0) * np.sin(3.1 * y + 2.0)
              - 0.015 * m - 0.44 * wtr)
    if mode == 'river':
        return base_z + _hill_elevation_river(x, y) * (1.0 - wtr)
    return base_z + _hill_elevation_base(x, y) * (1.0 - wtr)


# ================================================================ NORTHGARD 3D DAĞ, KAYALIK & ORMAN MODELLEYİCİLERİ
# Hem ground.py hem decor.py tarafından ortak kullanılır.

def _slate_color(rng, lo=0.20, hi=0.29):
    """Mor/lavanta kaçışı olmadan saf Northgard çelik-arduvaz / buzul mavi-gri kaya rengi."""
    r = rng.uniform(lo, hi)
    g = r + rng.uniform(0.055, 0.085)
    b = g + rng.uniform(0.075, 0.115)
    return (r, g, b)


def _faceted_prism(mb, cx, cy, z0, h, r_bot, r_top, sides, rng, col, mat='cliff', tilt=(0.0, 0.0), snow_top=False):
    """Yontulmuş çokgen kaya / dağ bloğu (Northgard'ın belirgin keskin arduvaz-mavi kayalık yüzleri)."""
    ang0 = rng.uniform(0, 6.283)
    bot, top = [], []
    tx, ty = tilt
    for i in range(sides):
        a = ang0 + (i / sides) * 6.283 + rng.uniform(-0.18, 0.18)
        rb = r_bot * rng.uniform(0.78, 1.24)
        rt = r_top * rng.uniform(0.72, 1.20)
        z_jit = rng.uniform(-0.10, 0.12) * h
        bot.append((cx + math.cos(a) * rb, cy + math.sin(a) * rb, z0 - 0.35))
        top.append((cx + tx * h + math.cos(a) * rt, cy + ty * h + math.sin(a) * rt, z0 + h + z_jit))
    tc = (cx + tx * h * 1.12, cy + ty * h * 1.12, z0 + h * rng.uniform(1.12, 1.28))
    verts = bot + top + [tc]
    tci = 2 * sides
    side_col = (col[0] * 0.84, col[1] * 0.87, col[2] * 0.92)
    if snow_top:
        # Yüksek zirvelerde hafif kırağı/kar serpilmiş soluk alp graniti
        top_col = (0.58 + rng.uniform(0, 0.08), 0.65 + rng.uniform(0, 0.08), 0.74 + rng.uniform(0, 0.08))
    else:
        top_col = (min(1.0, col[0] * 1.18), min(1.0, col[1] * 1.17), min(1.0, col[2] * 1.15))
    for i in range(sides):
        j = (i + 1) % sides
        mb.add(verts, [(i, j, sides + j, sides + i)], jit(side_col, rng, 0.08), mat, smooth=False)
        mb.add(verts, [(sides + i, sides + j, tci)], jit(top_col, rng, 0.07), mat, smooth=False)


def nordic_cliff(mb, x, y, z0, sx, sy, h, rng):
    """Katmanlı, keskin yüzeyli Northgard arduvaz-mavi kayalık çıkıntısı."""
    base_slate = _slate_color(rng, 0.21, 0.29)
    _faceted_prism(mb, x, y, z0, h, (sx + sy) * 0.50, (sx + sy) * 0.34, rng.randint(5, 7),
                   rng, base_slate, 'cliff', tilt=(rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12)))
    n_sub = rng.randint(2, 4)
    for k in range(n_sub):
        a = (k / n_sub) * 6.283 + rng.uniform(-0.4, 0.4)
        ox = x + math.cos(a) * sx * rng.uniform(0.42, 0.72)
        oy = y + math.sin(a) * sy * rng.uniform(0.42, 0.72)
        sh = h * rng.uniform(0.36, 0.74)
        sr = (sx + sy) * rng.uniform(0.24, 0.38)
        _faceted_prism(mb, ox, oy, z0, sh, sr, sr * rng.uniform(0.58, 0.78), rng.randint(5, 6),
                       rng, jit(base_slate, rng, 0.10), 'cliff', tilt=(math.cos(a) * 0.10, math.sin(a) * 0.10))
    for _ in range(rng.randint(2, 4)):
        a = rng.uniform(0, 6.283)
        ox = x + math.cos(a) * sx * rng.uniform(0.65, 1.05)
        oy = y + math.sin(a) * sy * rng.uniform(0.65, 1.05)
        sr = rng.uniform(0.08, 0.16)
        mb.rock((ox, oy, z0 + sr * 0.25), (sr * 1.1, sr * 0.9, sr * 0.6), jit(base_slate, rng, 0.12), 'cliff', 1, rng, rough=0.35)


def nordic_mountain(mb, x, y, z0, rad, h, rng, snow=True):
    """
    Çok zirveli, kademeli Northgard dağ kütlesi:
    merkezde sarp yontulmuş doruk, etrafında basamaklı kayalık omuzlar ve yüksek zirvelerde hafif kar/kırağı.
    """
    slate = _slate_color(rng, 0.18, 0.26)
    has_snow = snow and h >= 1.25
    # Ana sarp doruk (tabanı geniş, tepesi sivri-yontulmuş)
    _faceted_prism(mb, x, y, z0 - 0.15, h, rad * 0.95, rad * 0.26, rng.randint(6, 8),
                   rng, slate, 'cliff', tilt=(rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08)), snow_top=has_snow)
    # İkincil yüksek ikiz sırt zirvesi
    a0 = rng.uniform(0, 6.283)
    sx2 = x + math.cos(a0) * rad * 0.56
    sy2 = y + math.sin(a0) * rad * 0.56
    _faceted_prism(mb, sx2, sy2, z0 - 0.15, h * rng.uniform(0.68, 0.84), rad * 0.70, rad * 0.24, rng.randint(5, 7),
                   rng, jit(slate, rng, 0.09), 'cliff', tilt=(math.cos(a0) * 0.08, math.sin(a0) * 0.08),
                   snow_top=(has_snow and h >= 2.25))
    # 4-5 basamaklı dağ eteği / uçurum payandası
    n_but = rng.randint(4, 5)
    for k in range(n_but):
        a = a0 + 0.7 + (k / n_but) * 6.283 + rng.uniform(-0.28, 0.28)
        dist = rad * rng.uniform(0.62, 1.05)
        ox = x + math.cos(a) * dist
        oy = y + math.sin(a) * dist
        bh = h * rng.uniform(0.30, 0.56)
        br = rad * rng.uniform(0.42, 0.62)
        _faceted_prism(mb, ox, oy, z0 - 0.20, bh, br, br * rng.uniform(0.45, 0.68), rng.randint(5, 6),
                       rng, jit(slate, rng, 0.11), 'cliff', tilt=(math.cos(a) * 0.12, math.sin(a) * 0.12))
    # Eteklerde döküntü kayalar (talus)
    for _ in range(rng.randint(4, 7)):
        a = rng.uniform(0, 6.283)
        dist = rad * rng.uniform(0.95, 1.45)
        ox = x + math.cos(a) * dist
        oy = y + math.sin(a) * dist
        sr = rng.uniform(0.14, 0.28)
        mb.rock((ox, oy, z0 + sr * 0.15), (sr * 1.15, sr * 0.92, sr * 0.65), jit(slate, rng, 0.13), 'cliff', 1, rng, rough=0.32)


def nordic_boulder(mb, x, y, z0, s, rng):
    """Düşük profilli yontulmuş arduvaz kaya kümesi (arazi içi doğal taşlıklar)."""
    col = _slate_color(rng, 0.23, 0.31)
    _faceted_prism(mb, x, y, z0, 0.22 * s, 0.24 * s, 0.14 * s, 6, rng, col, 'cliff',
                   tilt=(rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15)))
    for _ in range(rng.randint(2, 3)):
        a = rng.uniform(0, 6.283)
        ox = x + math.cos(a) * rng.uniform(0.18, 0.34) * s
        oy = y + math.sin(a) * rng.uniform(0.18, 0.34) * s
        ss = s * rng.uniform(0.08, 0.14)
        _faceted_prism(mb, ox, oy, z0, ss * 1.1, ss * 1.25, ss * 0.72, 5, rng, jit(col, rng, 0.12), 'cliff')


def nordic_pine(mb, x, y, z0, s, rng, season='spring'):
    """Northgard stili katmanlı, keskin yüzeyli kuzey çam / ladin ağacı (4 mevsim uyumlu)."""
    tilt_x, tilt_y = rng.uniform(-0.04, 0.04) * s, rng.uniform(-0.04, 0.04) * s
    h_trunk = 0.52 * s
    mb.cyl((x, y, z0 - 0.18), (x + tilt_x, y + tilt_y, z0 + h_trunk), 0.10 * s, 0.055 * s, 6,
           jit((0.24, 0.15, 0.09), rng, 0.14), 'wood', smooth=False)
    tiers = rng.randint(4, 5)
    blue_tint = rng.uniform(0.0, 0.04)
    if season == 'summer':
        base_g = (0.07 + rng.uniform(0, 0.03), 0.21 + rng.uniform(0, 0.05), 0.05 + blue_tint * 0.6)
    elif season == 'autumn':
        base_g = (0.08 + rng.uniform(0, 0.03), 0.16 + rng.uniform(0, 0.04), 0.06 + blue_tint * 0.7)
    elif season == 'winter':
        base_g = (0.06 + rng.uniform(0, 0.02), 0.15 + rng.uniform(0, 0.03), 0.13 + blue_tint)
    else:
        base_g = (0.06 + rng.uniform(0, 0.03), 0.19 + rng.uniform(0, 0.05), 0.07 + blue_tint)
    for ti in range(tiers):
        f = ti / max(1, tiers - 1)
        zb = z0 + (0.28 + f * 0.88) * s
        th = (0.56 - f * 0.14) * s
        r_out = (0.48 - f * 0.28) * s
        r_in = r_out * 0.64
        cx = x + tilt_x * (0.6 + f * 1.1)
        cy = y + tilt_y * (0.6 + f * 1.1)
        n_pts = 14 if ti < 2 else 12
        ang0 = ti * 0.65 + rng.uniform(-0.2, 0.2)
        ring = []
        for k in range(n_pts):
            a = ang0 + (k / n_pts) * 6.283
            is_tip = (k % 2 == 0)
            rad = (r_out if is_tip else r_in) * rng.uniform(0.90, 1.10)
            droop = (-0.055 if is_tip else 0.015) * s
            ring.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad, zb + droop))
        apex = (cx + tilt_x * 0.2, cy + tilt_y * 0.2, zb + th)
        bot_c = (cx, cy, zb - 0.02 * s)
        verts = ring + [apex, bot_c]
        ai, bi = n_pts, n_pts + 1
        col = (base_g[0] + f * 0.09, base_g[1] + f * 0.16, base_g[2] + f * 0.04)
        if season == 'winter':
            # Kışın çam dallarının üst yüzeyleri karla ağırlaşmış (üst katmanlarda yoğun kar!)
            sw = 0.42 + 0.46 * f
            col = (col[0] * (1 - sw) + 0.78 * sw, col[1] * (1 - sw) + 0.84 * sw, col[2] * (1 - sw) + 0.92 * sw)
        under = (col[0] * 0.52, col[1] * 0.56, col[2] * 0.62)
        for k in range(n_pts):
            k2 = (k + 1) % n_pts
            mb.add(verts, [(k, k2, ai)], jit(col, rng, 0.08), 'foliage', smooth=False)
            mb.add(verts, [(k2, k, bi)], under, 'foliage', smooth=False)


def nordic_autumn_tree(mb, x, y, z0, s, rng, season='spring'):
    """Northgard stili mevsimsel yapraklı ağaç (İlkbahar canlı yeşil → Yaz olgun → Sonbahar kızıl/altın → Kış kırağılı)."""
    tilt_x, tilt_y = rng.uniform(-0.06, 0.06) * s, rng.uniform(-0.06, 0.06) * s
    th = 0.66 * s
    birch = rng.random() < 0.45
    bark = (0.58, 0.54, 0.48) if birch else (0.26, 0.17, 0.10)
    mb.cyl((x, y, z0 - 0.16), (x + tilt_x, y + tilt_y, z0 + th), 0.09 * s, 0.05 * s, 6,
           jit(bark, rng, 0.10), 'wood', smooth=False)
    for _ in (-1, 1):
        a = rng.uniform(0, 6.283)
        p0 = (x + tilt_x * 0.7, y + tilt_y * 0.7, z0 + th * 0.68)
        p1 = (p0[0] + math.cos(a) * 0.24 * s, p0[1] + math.sin(a) * 0.24 * s, z0 + th * 1.08)
        mb.cyl(p0, p1, 0.045 * s, 0.022 * s, 5, jit(bark, rng, 0.10), 'wood', smooth=False)
    if season == 'winter':
        # Kışın yapraklı ağaç dalları çıplak + üstlerinde buz/kar kümeleri
        for k in range(4):
            a = k * 1.57 + rng.uniform(-0.3, 0.3)
            p0 = (x + tilt_x * 0.9, y + tilt_y * 0.9, z0 + th * 0.85)
            p1 = (p0[0] + math.cos(a) * 0.36 * s, p0[1] + math.sin(a) * 0.36 * s, z0 + th * 1.32)
            mb.cyl(p0, p1, 0.032 * s, 0.010 * s, 5, jit(bark, rng, 0.10), 'wood', smooth=False)
            mb.rock((p1[0], p1[1], p1[2] + 0.02 * s), (0.12 * s, 0.11 * s, 0.06 * s), (0.80, 0.86, 0.94), 'plaster', 1, rng, rough=0.2)
        return
    if season == 'spring':
        palette = rng.choice([
            ((0.12, 0.34, 0.06), (0.26, 0.52, 0.10)),
            ((0.16, 0.38, 0.07), (0.34, 0.56, 0.12)),
            ((0.46, 0.20, 0.04), (0.68, 0.36, 0.07)),
        ])
    elif season == 'summer':
        palette = rng.choice([
            ((0.16, 0.34, 0.05), (0.36, 0.48, 0.08)),
            ((0.20, 0.38, 0.06), (0.44, 0.54, 0.10)),
            ((0.52, 0.32, 0.05), (0.76, 0.50, 0.09)),
        ])
    else:  # autumn: alev kızılı, kehribar ve bakır yapraklar
        palette = rng.choice([
            ((0.52, 0.09, 0.025), (0.76, 0.20, 0.04)),
            ((0.62, 0.20, 0.035), (0.86, 0.40, 0.055)),
            ((0.56, 0.28, 0.04), (0.82, 0.52, 0.07)),
        ])
    c_lo, c_hi = palette
    lobes = [
        (0.0, 0.0, 1.02, 0.40, 0.36, 0.36),
        (0.24, 0.12, 0.84, 0.30, 0.28, 0.26),
        (-0.22, -0.14, 0.82, 0.30, 0.28, 0.26),
        (-0.16, 0.22, 0.90, 0.27, 0.26, 0.25),
        (0.18, -0.20, 0.88, 0.26, 0.25, 0.24),
        (0.02, 0.04, 1.24, 0.25, 0.24, 0.24),
    ]
    for lx, ly, lz, rx, ry, rz in lobes:
        hf = max(0.0, min(1.0, (lz - 0.75) / 0.52))
        col = tuple(c_lo[i] + (c_hi[i] - c_lo[i]) * hf for i in range(3))
        px = x + tilt_x + (lx + rng.uniform(-0.05, 0.05)) * s
        py = y + tilt_y + (ly + rng.uniform(-0.05, 0.05)) * s
        pz = z0 + lz * s
        mb.rock((px, py, pz), (rx * s, ry * s, rz * s), jit(col, rng, 0.10), 'foliage', 1, rng, rough=0.22)


def nordic_snag(mb, x, y, z0, s, rng):
    """Kuzey kayalıklarında kurumuş budaklı ağaç."""
    col = jit((0.28, 0.23, 0.18), rng, 0.12)
    top = (x + rng.uniform(-0.12, 0.12) * s, y + rng.uniform(-0.12, 0.12) * s, z0 + 0.72 * s)
    mb.cyl((x, y, z0 - 0.12), top, 0.075 * s, 0.032 * s, 5, col, 'wood', smooth=False)
    for k in range(3):
        a = k * 2.1 + rng.uniform(-0.4, 0.4)
        bz = z0 + rng.uniform(0.32, 0.62) * s
        p0 = (x, y, bz)
        p1 = (x + math.cos(a) * 0.30 * s, y + math.sin(a) * 0.30 * s, bz + rng.uniform(0.12, 0.28) * s)
        mb.cyl(p0, p1, 0.028 * s, 0.008 * s, 4, col, 'wood', smooth=False)


def nordic_runestone(mb, x, y, z0, s, rng):
    """Yosunlu dikili kuzey taşı."""
    col = _slate_color(rng, 0.24, 0.31)
    _faceted_prism(mb, x, y, z0, 0.68 * s, 0.18 * s, 0.09 * s, 5, rng, col, 'cliff',
                   tilt=(rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06)))
    mb.rock((x + 0.18 * s, y - 0.10 * s, z0 + 0.06 * s), (0.14 * s, 0.11 * s, 0.08 * s), jit(col, rng, 0.10), 'cliff', 1, rng)


# ================================================================ 4 MEVSİM PBR ZEMİN MATERYALLERİ & IŞIKLARI
SEASON_SPECS = {
    'spring': {
        'soil_a': (0.048, 0.135, 0.022), 'soil_b': (0.148, 0.250, 0.044),
        'dirt_a': (0.102, 0.082, 0.046), 'dirt_b': (0.175, 0.148, 0.086), 'dirt_c': (0.078, 0.064, 0.036),
        'hill_a': (0.042, 0.112, 0.028), 'hill_b': (0.110, 0.195, 0.048),
        'grass_lo': (0.09, 0.24, 0.030), 'grass_hi': (0.31, 0.48, 0.082), 'grass_base': (0.024, 0.068, 0.012),
        'rough': 0.90, 'dirt_rough': 0.72, 'bump': 0.48, 'crack': 0.0, 'snow_coat': 0.0,
        'sun_col': (1.0, 0.95, 0.85), 'sun_energy': 4.6, 'bg_strength': 0.72, 'sun_pitch_off': 0.0,
    },
    'summer': {
        'soil_a': (0.125, 0.168, 0.026), 'soil_b': (0.268, 0.285, 0.056),
        'dirt_a': (0.220, 0.160, 0.082), 'dirt_b': (0.320, 0.238, 0.122), 'dirt_c': (0.172, 0.125, 0.064),
        'hill_a': (0.096, 0.148, 0.028), 'hill_b': (0.218, 0.245, 0.055),
        'grass_lo': (0.18, 0.27, 0.036), 'grass_hi': (0.48, 0.46, 0.102), 'grass_base': (0.068, 0.084, 0.014),
        'rough': 0.94, 'dirt_rough': 0.92, 'bump': 0.56, 'crack': 0.46, 'snow_coat': 0.0,
        'sun_col': (1.0, 0.89, 0.70), 'sun_energy': 5.1, 'bg_strength': 0.66, 'sun_pitch_off': 0.06,
    },
    'autumn': {
        'soil_a': (0.205, 0.102, 0.022), 'soil_b': (0.355, 0.195, 0.040),
        'dirt_a': (0.092, 0.062, 0.034), 'dirt_b': (0.148, 0.104, 0.058), 'dirt_c': (0.062, 0.044, 0.026),
        'hill_a': (0.155, 0.078, 0.022), 'hill_b': (0.295, 0.148, 0.038),
        'grass_lo': (0.25, 0.12, 0.026), 'grass_hi': (0.56, 0.28, 0.055), 'grass_base': (0.082, 0.044, 0.012),
        'rough': 0.82, 'dirt_rough': 0.34, 'bump': 0.52, 'crack': 0.0, 'snow_coat': 0.0,
        'sun_col': (1.0, 0.76, 0.48), 'sun_energy': 4.4, 'bg_strength': 0.60, 'sun_pitch_off': -0.16,
    },
    'frost': {
        'soil_a': (0.28, 0.29, 0.25), 'soil_b': (0.50, 0.54, 0.56),
        'dirt_a': (0.16, 0.16, 0.16), 'dirt_b': (0.28, 0.30, 0.32), 'dirt_c': (0.11, 0.11, 0.12),
        'hill_a': (0.24, 0.27, 0.29), 'hill_b': (0.48, 0.53, 0.58),
        'grass_lo': (0.28, 0.28, 0.24), 'grass_hi': (0.54, 0.58, 0.62), 'grass_base': (0.14, 0.15, 0.14),
        'rough': 0.76, 'dirt_rough': 0.48, 'bump': 0.48, 'crack': 0.0, 'snow_coat': 0.10,
        'sun_col': (0.94, 0.90, 0.84), 'sun_energy': 4.2, 'bg_strength': 0.72, 'sun_pitch_off': -0.14,
    },
    'winter': {
        'soil_a': (0.48, 0.56, 0.66), 'soil_b': (0.74, 0.80, 0.88),
        'dirt_a': (0.22, 0.25, 0.30), 'dirt_b': (0.42, 0.49, 0.58), 'dirt_c': (0.16, 0.19, 0.24),
        'hill_a': (0.44, 0.53, 0.64), 'hill_b': (0.74, 0.81, 0.90),
        'grass_lo': (0.40, 0.48, 0.58), 'grass_hi': (0.70, 0.76, 0.84), 'grass_base': (0.22, 0.27, 0.35),
        'rough': 0.68, 'dirt_rough': 0.46, 'bump': 0.44, 'crack': 0.0, 'snow_coat': 0.22,
        'sun_col': (0.88, 0.93, 1.0), 'sun_energy': 4.1, 'bg_strength': 0.80, 'sun_pitch_off': -0.12,
    },
}


def make_season_ground_mat(season='spring'):
    """Seçilen mevsim için tam PBR zemin shader'ı (İlkbahar/Yaz/Sonbahar/Kış: ıslak patika, çatlak yaz toprağı,
    dökülmüş yaprak lekeleri veya çukurları dolduran gerçekçi buz-parıltılı kar katmanı)."""
    sp = SEASON_SPECS[season]
    m = bpy.data.materials.new(f'ground_{season}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = 'Mask'
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']
    bw = N.new('ShaderNodeRGBToBW')
    Lk.new(vc.outputs['Color'], bw.inputs[0])

    n_lo = noise(nt, vec, 1.8, detail=6, rough=0.6)
    n_hi = noise(nt, vec, 8.5, detail=7, rough=0.58)
    edge1 = N.new('ShaderNodeMath')
    edge1.operation = 'MULTIPLY_ADD'
    Lk.new(n_lo, edge1.inputs[0])
    edge1.inputs[1].default_value = 0.42
    Lk.new(bw.outputs[0], edge1.inputs[2])
    edge = N.new('ShaderNodeMath')
    edge.operation = 'MULTIPLY_ADD'
    Lk.new(n_hi, edge.inputs[0])
    edge.inputs[1].default_value = 0.28
    Lk.new(edge1.outputs[0], edge.inputs[2])

    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'EASE'
    ramp.color_ramp.elements[0].position = 0.56
    ramp.color_ramp.elements[1].position = 0.96
    Lk.new(edge.outputs[0], ramp.inputs[0])
    facv = N.new('ShaderNodeRGBToBW')
    Lk.new(ramp.outputs['Color'], facv.inputs[0])

    soil = mix_color(nt, noise(nt, vec, 2.3, detail=6), sp['soil_a'], sp['soil_b'])
    if season == 'autumn':
        # Sonbaharda zemin üstünde kızıl/kehribar dökülmüş yaprak öbekleri
        lf_n = maprange(nt, noise(nt, vec, 6.2, detail=7), -0.35, 0.85)
        lf_n.node.clamp = True
        leaf_col = mix_color(nt, noise(nt, vec, 14.0), (0.48, 0.12, 0.025), (0.72, 0.36, 0.05))
        soil = mix_color(nt, lf_n, soil, leaf_col)
    dirt = mix_color(nt, noise(nt, vec, 2.4, detail=8), sp['dirt_a'], sp['dirt_b'])
    dirt = mix_color(nt, maprange(nt, noise(nt, vec, 15.0), -0.4, 0.65), dirt, sp['dirt_c'])
    col = mix_color(nt, facv.outputs[0], soil, dirt)

    # Tepe yükselti ton geçişi
    geo = N.new('ShaderNodeNewGeometry')
    sepz = N.new('ShaderNodeSeparateXYZ')
    Lk.new(geo.outputs['Position'], sepz.inputs[0])
    hz = N.new('ShaderNodeMath')
    hz.operation = 'MULTIPLY_ADD'
    Lk.new(noise(nt, vec, 1.4, detail=4), hz.inputs[0])
    hz.inputs[1].default_value = 0.24
    Lk.new(sepz.outputs['Z'], hz.inputs[2])
    hmap = N.new('ShaderNodeMapRange')
    hmap.clamp = True
    hmap.interpolation_type = 'SMOOTHSTEP'
    hmap.inputs['From Min'].default_value = 0.42
    hmap.inputs['From Max'].default_value = 1.42
    Lk.new(hz.outputs[0], hmap.inputs['Value'])
    hill_c = mix_color(nt, noise(nt, vec, 2.8, 6), sp['hill_a'], sp['hill_b'])
    col = mix_color(nt, hmap.outputs['Result'], col, hill_c)

    Lk.new(col, bs.inputs['Base Color'])

    # Pürüzlülük: patikalar mevsimine göre ıslak (Sonbahar) veya kuru (Yaz), kışın buz parıltılı
    r_mix = N.new('ShaderNodeMix')
    r_mix.data_type = 'FLOAT'
    Lk.new(facv.outputs[0], sock(r_mix, 'Factor', typ='VALUE'))
    sock(r_mix, 'A', typ='VALUE').default_value = sp['rough']
    sock(r_mix, 'B', typ='VALUE').default_value = sp['dirt_rough']
    Lk.new(sock(r_mix, 'Result', 'outputs', 'VALUE'), bs.inputs['Roughness'])
    if sp['snow_coat'] > 0:
        set_in(bs, 'Coat Weight', sp['snow_coat'])
        set_in(bs, 'Coat Roughness', 0.22)

    vor = N.new('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 28.0
    if sp['crack'] > 0:
        vor.feature = 'DISTANCE_TO_EDGE'
    Lk.new(vec, vor.inputs['Vector'])
    h = N.new('ShaderNodeMath')
    h.operation = 'MULTIPLY_ADD'
    Lk.new(noise(nt, vec, 42.0), h.inputs[0])
    h.inputs[1].default_value = 0.62
    Lk.new(vor.outputs['Distance'], h.inputs[2])
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = sp['bump']
    Lk.new(h.outputs[0], bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])
    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m


# ================================================================ ZEMİN İNŞASI
def build_ground(coll, F, extras, season='spring'):
    sp = SEASON_SPECS[season]
    rng = np.random.default_rng(F.seed)
    prng = random.Random(F.seed)
    step = 0.1 if FAST else 0.07
    nu, nw = int(2 * F.hu / step), int(2 * F.hw / step)
    uu, ww = np.meshgrid(np.linspace(-F.hu, F.hu, nu + 1), np.linspace(-F.hw, F.hw, nw + 1), indexing='ij')
    x, y = F.uw(uu.ravel(), ww.ravel())
    m, wt = F.mask(x, y)
    z = ground_h(x, y, m, wt, F.mode)
    verts = np.stack([x, y, z], 1)
    ii, jj = np.meshgrid(np.arange(nu), np.arange(nw), indexing='ij')
    a = (ii * (nw + 1) + jj).ravel()
    quads = np.stack([a, a + (nw + 1), a + (nw + 1) + 1, a + 1], 1)
    me = bpy.data.meshes.new('ground')
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    nf = len(quads)
    me.loops.add(nf * 4)
    me.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
    me.polygons.add(nf)
    me.polygons.foreach_set('loop_start', np.arange(nf, dtype=np.int32) * 4)
    try:
        me.polygons.foreach_set('loop_total', np.full(nf, 4, np.int32))
    except Exception:
        pass
    me.update(calc_edges=True)
    mm = np.maximum(m, wt)
    col = np.stack([mm, mm, mm, np.ones_like(mm)], 1)
    at = me.color_attributes.new('Mask', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', col.astype(np.float32).ravel())
    gmat = make_season_ground_mat(season)
    me.materials.append(gmat)
    me.polygons.foreach_set('use_smooth', np.ones(nf, bool))
    ob = bpy.data.objects.new('ground', me)
    coll.objects.link(ob)
    ob.parent = MIRROR

    # Mevsimsel kuzey çayırı çimleri (Kışın kar altında seyrek kırağılı ot uçları kalır)
    grass_dens = 550 if season == 'winter' else 2250
    n_target = int((150 if FAST else grass_dens) * F.area())
    n0 = int(n_target * 1.8)
    x, y = F.uw(rng.uniform(-F.hu, F.hu, n0), rng.uniform(-F.hw, F.hw, n0))
    m, wt = F.mask(x, y)
    zb_all = ground_h(x, y, m, wt, F.mode)
    alt_keep = np.clip(1.0 - (zb_all - 0.85) / 1.1, 0.12, 1.0)
    m_eff = np.maximum(m * 0.65, wt)
    patch = np.clip(0.5 + 0.55 * np.sin(0.52 * x + 1.1) * np.sin(0.45 * y + 0.3)
                    + 0.25 * np.sin(1.6 * x + 0.4 * y) * np.sin(1.25 * y - 0.5 * x), 0, 1)
    keep = rng.random(n0) < (1 - m_eff) ** 1.9 * (0.64 + 0.36 * patch) * alt_keep
    x, y, m, patch, zb = x[keep][:n_target], y[keep][:n_target], m[keep][:n_target], patch[keep][:n_target], zb_all[keep][:n_target] - 0.004
    k = len(x)
    th = rng.uniform(0, 2 * np.pi, k)
    h_mul = 1.22 if season == 'summer' else (0.55 if season == 'winter' else 1.0)
    h = rng.uniform(0.045, 0.115, k) * h_mul * (0.7 + 0.6 * patch) * (1 - 0.45 * m)
    tall = rng.random(k) < 0.05
    h[tall] *= 1.85
    wd = rng.uniform(0.008, 0.015, k)
    lean = rng.uniform(0.01, 0.05, k)
    lt = th + np.pi / 2 + rng.normal(0, 0.5, k)
    bl = np.stack([x - np.cos(th) * wd / 2, y - np.sin(th) * wd / 2, zb], 1)
    br = np.stack([x + np.cos(th) * wd / 2, y + np.sin(th) * wd / 2, zb], 1)
    tp = np.stack([x + np.cos(lt) * lean, y + np.sin(lt) * lean, zb + h], 1)
    V = np.stack([bl, br, tp], 1).reshape(-1, 3)

    c1 = np.array(sp['grass_lo'])
    c2 = np.array(sp['grass_hi'])
    tipc = c1[None] + (c2 - c1)[None] * patch[:, None]
    tipc *= rng.uniform(0.76, 1.22, k)[:, None]
    if season in ('spring', 'autumn'):
        heather_wave = np.sin(0.95 * x - 0.7 * y + 0.5) * np.cos(0.85 * y + 0.6 * x)
        heather = (heather_wave > 0.52) & (rng.random(k) < (0.58 if season == 'autumn' else 0.32))
        tipc[heather] = np.array([0.62, 0.24, 0.045]) * rng.uniform(0.82, 1.18, heather.sum())[:, None]
    dry = rng.random(k) < (0.24 if season == 'summer' else 0.08)
    if season != 'winter':
        tipc[dry] = np.array([0.52, 0.42, 0.14]) * rng.uniform(0.82, 1.12, dry.sum())[:, None]
    base = np.tile(np.array(sp['grass_base']), (k, 1))
    C = np.stack([base, base, tipc], 1).reshape(-1, 3)
    C = np.concatenate([C, np.ones((len(C), 1))], 1)
    raw_mesh('grass', coll, V, k, 3, 'grass', C)

    def gz(px, py):
        d, w = F.m1(px, py)
        return float(ground_h(np.array([px]), np.array([py]), np.array([d]), np.array([w]), F.mode)[0])

    # Mevsimsel yüzey detayları: İlkbahar kır çiçekleri / Sonbahar dökülmüş yaprakları / Yaz altın başakları
    mb = MB()
    scale = F.area() / 1090
    if season == 'spring':
        fcols = [(0.96, 0.96, 0.92), (0.96, 0.80, 0.22), (0.90, 0.48, 0.20), (0.76, 0.86, 0.98)]
        for _ in range(int((55 if FAST else 240) * scale)):
            cx, cy = F.rand_xy(prng)
            if max(F.m1(cx, cy)) > 0.15 or gz(cx, cy) > 0.55:
                continue
            col = prng.choice(fcols)
            for _ in range(prng.randint(3, 8)):
                fx, fy = cx + prng.gauss(0, 0.18), cy + prng.gauss(0, 0.18)
                fz = gz(fx, fy) + prng.uniform(0.055, 0.095)
                mb.cyl((fx, fy, fz - 0.065), (fx, fy, fz), 0.003, n=4, color=(0.10, 0.26, 0.04), mat='leaf', caps=False)
                for pi in range(5):
                    a_ = pi * 1.2566 + prng.random()
                    mb.sphere((fx + math.cos(a_) * 0.012, fy + math.sin(a_) * 0.012, fz), 0.009, (1, 1, 0.5), jit(col, prng, 0.08), 'plain', seg=5, rings=3)
                mb.sphere((fx, fy, fz + 0.003), 0.007, (1, 1, 0.6), (0.94, 0.70, 0.12), 'plain', seg=5, rings=3)
    elif season == 'autumn':
        # Sonbaharda zemine savrulmuş kızıl/altın yaprak kümeleri
        lcols = [(0.62, 0.14, 0.03), (0.78, 0.34, 0.05), (0.72, 0.48, 0.07), (0.48, 0.16, 0.04)]
        for _ in range(int((70 if FAST else 340) * scale)):
            cx, cy = F.rand_xy(prng)
            if gz(cx, cy) > 0.65:
                continue
            for _ in range(prng.randint(5, 11)):
                fx, fy = cx + prng.gauss(0, 0.28), cy + prng.gauss(0, 0.28)
                fz = gz(fx, fy) + 0.014
                mb.sphere((fx, fy, fz), prng.uniform(0.022, 0.042), (1.3, 0.85, 0.18), jit(prng.choice(lcols), prng, 0.12), 'leaf', seg=5, rings=3)
    elif season == 'summer':
        # Yazın altın sarısı kır başakları ve sıcak papatyalar
        for _ in range(int((40 if FAST else 160) * scale)):
            cx, cy = F.rand_xy(prng)
            if max(F.m1(cx, cy)) > 0.15 or gz(cx, cy) > 0.55:
                continue
            for _ in range(prng.randint(3, 6)):
                fx, fy = cx + prng.gauss(0, 0.18), cy + prng.gauss(0, 0.18)
                fz = gz(fx, fy) + prng.uniform(0.06, 0.11)
                mb.sphere((fx, fy, fz), 0.014, (1.0, 1.0, 0.6), jit((0.96, 0.78, 0.18), prng, 0.10), 'plain', seg=5, rings=3)
    if mb.v:
        mb.build('flowers', coll)

    # Çakıl taşları (kışın kırağılı arduvaz)
    rb = MB()
    for _ in range(int((480 if FAST else 2400) * scale)):
        px, py = F.rand_xy(prng)
        d, w = F.m1(px, py)
        z_pt = gz(px, py)
        if w > 0.28:
            continue
        if d < 0.22 and z_pt < 0.35 and prng.random() > 0.07:
            continue
        s = prng.uniform(0.014, 0.050) * (1.45 if z_pt > 0.35 else 1.0)
        g = prng.uniform(0.55, 0.78) if season == 'winter' else prng.uniform(0.28, 0.46)
        rb.rock((px, py, z_pt + s * 0.14), (s, s * prng.uniform(0.7, 1.0), s * 0.5),
                (g * 0.88, g * 0.95, min(1.0, g * 1.08)), 'cliff', 1, prng)
    rb.build('pebbles', coll)

    extras(coll, F, prng, gz, season=season)


def add_bushes(mb, spots, prng, gz, season='spring'):
    """Katmanlı kuzey çalıları (4 mevsim yaprak ve kar uyumu)."""
    for bx, by, s in spots:
        z0 = gz(bx, by)
        autumn = (season == 'autumn') or (season != 'winter' and prng.random() < 0.28)
        for _ in range(3):
            ox, oy = prng.uniform(-0.14, 0.14) * s, prng.uniform(-0.14, 0.14) * s
            mb.cyl((bx + ox, by + oy, z0 - 0.04), (bx + ox * 1.6, by + oy * 1.6, z0 + 0.18 * s),
                   0.022 * s, 0.010 * s, 5, (0.24, 0.16, 0.09), 'wood')
        for _ in range(18):
            ang = prng.uniform(0, 6.283)
            rad = (prng.random() ** 0.7) * 0.30 * s
            ox, oy = math.cos(ang) * rad, math.sin(ang) * rad
            h_f = max(0.0, 1.0 - rad / (0.34 * s))
            oz = (0.06 + h_f * 0.20 + prng.uniform(0, 0.07)) * s
            sz = prng.uniform(0.08, 0.14) * s * (0.75 + 0.35 * h_f)
            if season == 'winter':
                base_col = (0.64 + 0.26 * h_f, 0.72 + 0.22 * h_f, 0.82 + 0.16 * h_f)
            elif autumn:
                base_col = (0.50 + 0.24 * h_f, 0.18 + 0.18 * h_f, 0.04 + 0.03 * h_f)
            elif season == 'summer':
                base_col = (0.14 + 0.16 * h_f, 0.27 + 0.18 * h_f, 0.05 + 0.05 * h_f)
            else:
                base_col = (0.08 + 0.12 * h_f, 0.24 + 0.20 * h_f, 0.05 + 0.06 * h_f)
            mb.rock((bx + ox, by + oy, z0 + oz), (sz * 1.15, sz * 0.95, sz * 0.65),
                    jit(base_col, prng, 0.12), 'foliage', 1, prng, rough=0.30)


def _is_scenic_safe(x, y):
    """Oynanabilir inşa elması, köprü koridorları ve nehir dikişi dışı %100 güvenli dağ/orman alanı."""
    if -4.7 <= x <= 18.7 and -4.7 <= y <= 18.7 and (x + y) >= -6.8:
        return False
    v = x + y
    if abs(v - 36.0) < 3.4 or abs(v + 8.0) < 3.4:
        return False
    corridors = [
        ((-9.0, 1.0), (1.0, 4.5)),
        ((1.0, -9.0), (4.5, 1.0)),
        ((13.0, 23.0), (9.5, 13.0)),
        ((23.0, 13.0), (13.0, 9.5)),
    ]
    for a, b in corridors:
        if seg_dist_pt(x, y, a, b) < 2.9:
            return False
    return True


def random_spots(F, prng, n, avoid, min_d, smin, smax, scenic_only=False):
    out = []
    tries = 0
    while len(out) < n and tries < n * 95:
        tries += 1
        x, y = F.rand_xy(prng)
        d, w = F.m1(x, y)
        if w > 0.02 or (not scenic_only and d > 0.16):
            continue
        if scenic_only and not _is_scenic_safe(x, y):
            continue
        if any(math.hypot(x - ax, y - ay) < min_d for ax, ay in avoid):
            continue
        out.append((x, y, prng.uniform(smin, smax)))
    return out


def base_extras(coll, F, prng, gz, season='spring'):
    rb = MB()
    # 1) Vadi içi yalnızca birkaç alçak yosunlu taş (saha ferah ve göz yormaz)
    in_rocks = [
        (2.1, 3.1, 0.78), (12.4, 2.8, 0.68), (3.1, 12.9, 0.72),
        (12.2, 11.4, 0.82), (0.6, 5.1, 0.65), (14.0, 9.2, 0.70),
    ]
    for gx, gy, s in in_rocks:
        nordic_boulder(rb, gx, gy, gz(gx, gy), s, prng)
    for gx, gy in [(7.12, 8.35), (6.92, 8.85), (7.16, 9.35), (6.94, 9.85)]:
        rb.rock((gx, gy, -0.005), (0.16, 0.12, 0.026), (0.38, 0.42, 0.46), 'cliff', 2, prng, rough=0.08)

    # 2) Az sayıda, ölçülü ve sakin Northgard kayalık tepecikleri (kışın tepelerde kar şapkası!)
    placed_peaks = []
    is_win = (season == 'winter')
    calm_hills = [
        (-8.2, 13.8, 1.45, 1.38, is_win),
        (13.8, -8.2, 1.45, 1.38, is_win),
        (2.4, 22.4, 1.50, 1.42, is_win),
        (22.4, 2.4, 1.50, 1.42, is_win),
        (21.2, 20.6, 1.60, 1.55, is_win),
        (17.4, 24.4, 1.45, 1.38, is_win),
        (24.4, 17.4, 1.45, 1.38, is_win),
        (-7.4, -7.2, 1.60, 1.55, is_win),
        (-10.8, -3.6, 1.45, 1.38, is_win),
        (-3.6, -10.8, 1.45, 1.38, is_win),
    ]
    for mx, my, rad, h, snow in calm_hills:
        if _is_scenic_safe(mx, my):
            nordic_mountain(rb, mx, my, gz(mx, my), rad, h, prng, snow=snow)
            placed_peaks.append((mx, my))

    # Yalnızca 8 küçük kademeli kayalık çıkıntı (gözü yormayan doğal vadi kenarı)
    foothill_cliffs = [
        (-6.2, 9.8, 0.90), (9.8, -6.2, 0.90),
        (20.0, 6.2, 0.92), (6.2, 20.0, 0.92),
        (-6.8, 16.8, 0.95), (16.8, -6.8, 0.95),
        (19.4, 16.4, 0.88), (16.4, 19.4, 0.88),
    ]
    for cx, cy, sc_k in foothill_cliffs:
        if _is_scenic_safe(cx, cy):
            nordic_cliff(rb, cx, cy, gz(cx, cy), 0.68 * sc_k, 0.58 * sc_k, 0.64 * sc_k, prng)
            placed_peaks.append((cx, cy))

    # Dış çimenli tepelere seyrek 8 düşük kaya öbeği
    extra_cliffs = random_spots(F, prng, 8, placed_peaks, 3.2, 0.72, 1.05, scenic_only=True)
    for cx, cy, sc_k in extra_cliffs:
        nordic_cliff(rb, cx, cy, gz(cx, cy), 0.55 * sc_k, 0.48 * sc_k, 0.50 * sc_k, prng)
        placed_peaks.append((cx, cy))

    for rx, ry in [(-5.6, 10.8), (10.8, -5.6)]:
        if _is_scenic_safe(rx, ry):
            nordic_runestone(rb, rx, ry, gz(rx, ry), 1.0, prng)
    rb.build('rocks', coll)

    # 3) Ferah ve doğal Northgard çam + sonbahar koruları (çimenli tepeleri nefes alacak şekilde çerçeveler)
    tb = MB()
    placed_trees = []
    grove_centers = list(placed_peaks) + [
        (-6.0, 11.4), (-7.2, 15.6), (11.4, -6.0), (15.6, -7.2),
        (20.2, 4.4), (4.4, 20.2), (20.4, 8.8), (8.8, 20.4),
        (20.2, 18.8), (18.8, 20.2), (-6.2, -5.6), (-8.5, -3.2), (-3.2, -8.5),
    ]
    for gx, gy in grove_centers:
        for _ in range(3 if not FAST else 2):
            tx = gx + prng.uniform(-1.7, 1.7)
            ty = gy + prng.uniform(-1.7, 1.7)
            if not _is_scenic_safe(tx, ty):
                continue
            if any(math.hypot(tx - mx, ty - my) < rad * 0.82 for mx, my, rad, _, _ in calm_hills):
                continue
            if any(math.hypot(tx - px, ty - py) < 0.92 for px, py in placed_trees):
                continue
            s = prng.uniform(0.92, 1.40)
            r = prng.random()
            if r < 0.66:
                nordic_pine(tb, tx, ty, gz(tx, ty), s, prng, season=season)
            elif r < 0.94:
                nordic_autumn_tree(tb, tx, ty, gz(tx, ty), s * 0.88, prng, season=season)
            else:
                nordic_snag(tb, tx, ty, gz(tx, ty), s * 0.78, prng)
            placed_trees.append((tx, ty))

    more_clusters = random_spots(F, prng, 24 if not FAST else 8, [], 2.4, 0.88, 1.35, scenic_only=True)
    for cx, cy, s_base in more_clusters:
        for _ in range(prng.randint(2, 3)):
            tx = cx + prng.uniform(-1.15, 1.15)
            ty = cy + prng.uniform(-1.15, 1.15)
            if not _is_scenic_safe(tx, ty):
                continue
            if any(math.hypot(tx - mx, ty - my) < rad * 0.82 for mx, my, rad, _, _ in calm_hills):
                continue
            if any(math.hypot(tx - px, ty - py) < 0.95 for px, py in placed_trees):
                continue
            s = s_base * prng.uniform(0.80, 1.10)
            r = prng.random()
            if r < 0.68:
                nordic_pine(tb, tx, ty, gz(tx, ty), s, prng, season=season)
            elif r < 0.95:
                nordic_autumn_tree(tb, tx, ty, gz(tx, ty), s * 0.86, prng, season=season)
            else:
                nordic_snag(tb, tx, ty, gz(tx, ty), s * 0.75, prng)
            placed_trees.append((tx, ty))
    tb.build('forest', coll)

    # 4) Seyrek doğal çalılar
    bb = MB()
    bsp = [(1.2, 2.8, 0.88), (13.4, 12.2, 1.0), (13.0, 0.9, 0.80), (-0.4, 13.2, 0.92)]
    bsp += random_spots(F, prng, 10, [(7, 7)], 9.0, 0.68, 1.05)
    add_bushes(bb, bsp, prng, gz, season=season)
    bb.build('bushes', coll)


def _bridge_brazier(mb, pos, rng):
    """Northgard stili köprü başı demir ateş mangalı (sıcak kor + canlı alev ışıması)."""
    px, py, pz = pos.x, pos.y, pos.z
    iron = (0.14, 0.15, 0.17)
    # 3 bacaklı dövme demir sehpa + sığ mangal çanağı
    for k in range(3):
        a = k * 2.094 + 0.4
        mb.cyl((px + math.cos(a) * 0.085, py + math.sin(a) * 0.085, pz),
               (px + math.cos(a) * 0.055, py + math.sin(a) * 0.055, pz + 0.13), 0.016, 0.013, 5, iron, 'metal')
    prof = [(0.05, 0.10), (0.115, 0.135), (0.135, 0.19), (0.115, 0.19), (0.095, 0.145), (0.0, 0.135)]
    mb.lathe(prof, (px, py, pz), 10, iron, 'metal', smooth=False)
    # Sıcak parlayan köz yatağı + alev dilimleri (Cycles sıcak turuncu ışık saçar!)
    mb.sphere((px, py, pz + 0.175), 0.082, (1.0, 1.0, 0.55), (1.0, 0.50, 0.12), 'lamp', 8, 5)
    for k in range(3):
        a = k * 2.094 + rng.uniform(-0.3, 0.3)
        ox, oy = math.cos(a) * 0.032, math.sin(a) * 0.032
        mb.cyl((px + ox, py + oy, pz + 0.18), (px + ox * 0.3, py + oy * 0.3, pz + 0.30 + rng.uniform(0, 0.05)),
               0.034, 0.005, 5, (1.0, 0.76, 0.28), 'lamp', caps=False)


def bridge(mb, bx, by, prng):
    """
    Northgard stili taş kemerli, koyu kuzey meşesi geçiş köprüsü:
    - Yontulmuş arduvaz taş kemer yan duvarları ve suda dalgakıran ayaklar
    - Her iki kıyıda çimene kaynaşan yassı arduvaz giriş taşları (flagstones)
    - Geniş, yıpranmış kuzey meşesi döşeme kalasları + dövme demir cıvatalı yan kirişler
    - Çapraz destekli (X-brace) kuzey korkulukları ve dört köşede sıcak parlayan demir ateş mangalları
    """
    a = Vector((1, 1, 0)).normalized()   # geçiş yönü (güney <-> kuzey)
    p = Vector((1, -1, 0)).normalized()  # köprü eni
    c = Vector((bx, by, 0))
    L = BR_HALF * 2 * SQ2
    W_DECK = 0.64
    n = 20
    arch = lambda t: 0.07 + 0.25 * math.cos(math.pi * t / L)
    slate_hi = (0.34, 0.41, 0.49)
    slate_lo = (0.22, 0.28, 0.35)
    oak_dk = (0.22, 0.14, 0.08)
    oak_md = (0.33, 0.22, 0.13)
    iron = (0.14, 0.15, 0.17)

    # 1) Her iki kıyıda çimene yumuşakça karışan yassı arduvaz giriş taşları (Z-fighting olmadan kademeli)
    for end_s in (-1, 1):
        for row_i, dist_off in enumerate((0.20, 0.50, 0.80, 1.08)):
            t_pos = end_s * (L / 2 + dist_off)
            spread = 0.48 - row_i * 0.05
            n_st = 4 if row_i < 2 else (3 if row_i == 2 else 2)
            for si in range(n_st):
                frac = (si / max(1, n_st - 1) - 0.5) * 2.0 if n_st > 1 else 0.0
                sp = frac * spread + prng.uniform(-0.035, 0.035)
                st_c = c + a * (t_pos + prng.uniform(-0.03, 0.03)) + p * sp
                z_st = max(0.008, 0.052 - row_i * 0.011) + (si % 3) * 0.004 + prng.uniform(-0.0015, 0.0015)
                col = jit(slate_hi, prng, 0.10)
                rot = Matrix.Rotation(prng.uniform(-0.10, 0.10), 3, 'Z')
                mb.obox(st_c + Vector((0, 0, z_st)),
                        rot @ (a * prng.uniform(0.095, 0.125)), rot @ (p * prng.uniform(0.10, 0.135)),
                        Vector((0, 0, 0.020)), col, 'cliff')

    # 2) Kemerli kesme arduvaz taş yan duvarlar ve suda dalgakıran ayaklar
    for sp_s in (-1, 1):
        sp = sp_s * (W_DECK + 0.06)
        # Kemer boyunca kesme taş bloklar
        for i in range(10):
            t = -L / 2 + (i + 0.5) * L / 10.0
            zt = arch(t) - 0.02
            h_wall = 0.14 if abs(t) < L * 0.22 else (0.28 if abs(t) < L * 0.36 else 0.44)
            qc = c + a * t + p * sp + Vector((0, 0, zt - h_wall / 2))
            mb.obox(qc, a * (L / 20.0 + 0.01), p * 0.10, Vector((0, 0, h_wall / 2)),
                    jit(slate_hi if h_wall < 0.22 else slate_lo, prng, 0.09), 'cliff')
        # İki ağır nehir ayağı (suyun içinden yükselen yontulmuş taş dalgakıran)
        for t_pier in (-L * 0.28, L * 0.28):
            qp = c + a * t_pier + p * (sp + sp_s * 0.06)
            zh = arch(t_pier) - 0.06
            mb.obox(qp + Vector((0, 0, (zh - 0.48) / 2)), a * 0.20, p * 0.18, Vector((0, 0, (zh + 0.48) / 2)),
                    jit(slate_lo, prng, 0.08), 'cliff')
            # Dalgakıran burnu
            mb.obox(qp + p * (sp_s * 0.16) + Vector((0, 0, -0.14)), a * 0.12, p * 0.11, Vector((0, 0, 0.26)),
                    slate_hi, 'cliff')

    # 3) Koyu kuzey meşesi kemerli döşeme kalasları + yan kirişler + demir cıvatalar
    for i in range(n):
        t = -L / 2 + (i + 0.5) * L / n
        cc = c + a * t + Vector((0, 0, arch(t)))
        pw = W_DECK - 0.02 + prng.uniform(-0.02, 0.02)
        mb.obox(cc, a * (L / n / 2 - 0.011), p * pw, Vector((0, 0, 0.030)),
                jit(oak_md, prng, 0.15), 'woodh')
    # Çift alt taşıyıcı kiriş ve yan bordür kirişleri
    for sp in (-W_DECK + 0.04, W_DECK - 0.04):
        for i in range(n):
            t0 = -L / 2 + i * L / n
            t1 = t0 + L / n
            p0 = c + a * t0 + p * sp + Vector((0, 0, arch(t0) + 0.035))
            p1 = c + a * t1 + p * sp + Vector((0, 0, arch(t1) + 0.035))
            mb.beam(p0, p1, 0.09, 0.055, Vector((0, 0, 1)), oak_dk, 'wood')
            if i % 3 == 1:
                mb.box(p0.x - 0.02, p0.y - 0.02, p0.z + 0.025, p0.x + 0.02, p0.y + 0.02, p0.z + 0.055, iron, 'metal')

    # 4) Çapraz destekli (X-brace) kuzey meşesi korkuluklar + demir bilezikler
    for sp_s in (-1, 1):
        sp = sp_s * (W_DECK + 0.03)
        posts = 6
        prev_b, prev_t = None, None
        for i in range(posts):
            t = -L / 2 + 0.10 + i * (L - 0.20) / (posts - 1)
            base = c + a * t + p * sp + Vector((0, 0, arch(t) + 0.02))
            is_end = (i == 0 or i == posts - 1)
            ph = 0.56 if is_end else 0.44
            top = base + Vector((0, 0, ph))
            w_p = 0.052 if is_end else 0.038
            mb.box(base.x - w_p, base.y - w_p, base.z, base.x + w_p, base.y + w_p, top.z, oak_dk, 'wood')
            # Demir kuşak
            mb.box(top.x - w_p - 0.008, top.y - w_p - 0.008, top.z - 0.08,
                   top.x + w_p + 0.008, top.y + w_p + 0.008, top.z - 0.03, iron, 'metal')
            if prev_t is not None:
                # Üst ve alt tırabzan
                r_top0 = prev_b + Vector((0, 0, 0.41))
                r_top1 = base + Vector((0, 0, 0.41))
                r_bot0 = prev_b + Vector((0, 0, 0.12))
                r_bot1 = base + Vector((0, 0, 0.12))
                mb.cyl(r_top0, r_top1, 0.034, None, 8, oak_md, 'woodh')
                mb.cyl(r_bot0, r_bot1, 0.024, None, 8, oak_dk, 'woodh')
                # İkonik kuzey çapraz X korkuluk destekleri
                mb.cyl(r_bot0, r_top1, 0.018, None, 6, oak_md, 'woodh')
                mb.cyl(r_top0, r_bot1, 0.018, None, 6, oak_md, 'woodh')
            prev_b, prev_t = base, top

    # 5) Dört köşede yontulmuş taş köprü başı sütunları + sıcak parlayan demir ateş mangalları
    for end_s in (-1, 1):
        ep = c + a * (end_s * (L / 2 + 0.14))
        for sp_s in (-1, 1):
            ap = ep + p * (sp_s * (W_DECK + 0.12))
            # Kademeli kesme arduvaz taş kaide
            mb.obox(ap + Vector((0, 0, 0.14)), a * 0.22, p * 0.22, Vector((0, 0, 0.26)), slate_lo, 'cliff')
            mb.obox(ap + Vector((0, 0, 0.44)), a * 0.18, p * 0.18, Vector((0, 0, 0.10)), slate_hi, 'cliff')
            mb.obox(ap + Vector((0, 0, 0.56)), a * 0.22, p * 0.22, Vector((0, 0, 0.04)), (0.42, 0.48, 0.55), 'cliff')
            # Köprü başı ateş mangalı (sıcak kor ve alev!)
            _bridge_brazier(mb, ap + Vector((0, 0, 0.59)), prng)


def arena_extras(coll, F, prng, gz, season='spring'):
    # Sakin derin kuzey fiyort suyu
    wb = MB()
    T = 30
    h = RIVER_HALF + 0.8
    ctr = RIVER_S / 2
    V = [(ctr - T - h / 2, ctr + T - h / 2, -0.11), (ctr + T - h / 2, ctr - T - h / 2, -0.11),
         (ctr + T + h / 2, ctr - T + h / 2, -0.11), (ctr - T + h / 2, ctr + T + h / 2, -0.11)]
    wb.add(V, [(0, 1, 2, 3)], (0.042, 0.110, 0.160), 'water')
    wb.build('water', coll)

    # Northgard taş kemerli, meşaleli geçiş köprüleri
    mb = MB()
    for bx, by in BRIDGES:
        bridge(mb, bx, by, prng)
    mb.build('bridges', coll, bevel=0.008)

    # Ferah, göz yormayan fiyort kıyıları: dev dağ duvarı yok, yalnızca alçak kıyı taşları, sazlar ve seyrek ağaçlar
    rb = MB()
    tb = MB()
    reeds = MB()

    for side in (-1, 1):
        # İki köprü arasındaki kıyıda birkaç alçak, sakin arduvaz kıyı taşı (köprüye ≥ 3.2m ferah boşluk)
        for u_val in (-5.8, -2.8, 0.4, 3.2, 5.8):
            off = side * (RIVER_HALF + prng.uniform(0.10, 0.35)) / 2.0
            x, y = ctr + u_val / 2.0 + off, ctr - u_val / 2.0 + off
            sc_k = prng.uniform(0.40, 0.62)
            nordic_cliff(rb, x, y, gz(x, y) - 0.04, 0.42 * sc_k, 0.34 * sc_k, 0.30 * sc_k, prng)

        # Köprü dışındaki kıyılarda (|u| >= 13.8) ferah, alçak doğal kıyı kayalıkları ve birkaç çam/sonbahar ağacı
        for sign_u in (-1, 1):
            for u_val in (14.2, 17.0, 20.0, 22.8):
                u_s = sign_u * u_val
                off = side * (RIVER_HALF + prng.uniform(0.28, 0.80)) / 2.0
                x, y = ctr + u_s / 2.0 + off, ctr - u_s / 2.0 + off
                sc_k = prng.uniform(0.65, 0.96)
                nordic_cliff(rb, x, y, gz(x, y) - 0.04, 0.56 * sc_k, 0.48 * sc_k, 0.54 * sc_k, prng)
                if prng.random() < 0.70:
                    tx = x + side * 0.55
                    ty = y + side * 0.55
                    if prng.random() < 0.68:
                        nordic_pine(tb, tx, ty, gz(tx, ty), prng.uniform(0.86, 1.24), prng)
                    else:
                        nordic_autumn_tree(tb, tx, ty, gz(tx, ty), prng.uniform(0.80, 1.10), prng)

    # Orta kıyıda yalnızca 4 zarif küçük ağaç (köprü yaklaşımı tamamen açık)
    for u_val, side in [(-4.2, -1), (2.2, 1), (-1.4, 1), (4.6, -1)]:
        off = side * (RIVER_HALF + 0.62) / 2.0
        x, y = ctr + u_val / 2.0 + off, ctr - u_val / 2.0 + off
        if prng.random() < 0.65:
            nordic_pine(tb, x, y, gz(x, y), prng.uniform(0.66, 0.88), prng)
        else:
            nordic_autumn_tree(tb, x, y, gz(x, y), prng.uniform(0.62, 0.82), prng)

    # Kıyı boyunca doğal çakıllar
    for _ in range(110 if not FAST else 35):
        t = prng.uniform(-16, 16)
        side = prng.choice((-1, 1))
        off = side * (RIVER_HALF + prng.uniform(-0.15, 0.30)) / 2
        x, y = ctr + t + off, ctr - t + off
        if any(math.hypot(x - bx, y - by) < 1.95 for bx, by in BRIDGES):
            continue
        s = prng.uniform(0.05, 0.14)
        col = _slate_color(prng, 0.24, 0.35)
        rb.rock((x, y, gz(x, y)), (s * 1.1, s * 0.85, s * 0.55), col, 'cliff', 1, prng)

    # Kıyı sazları
    for _ in range(60 if not FAST else 16):
        t = prng.uniform(-15, 15)
        side = prng.choice((-1, 1))
        off = side * (RIVER_HALF + prng.uniform(0.0, 0.34)) / 2
        x, y = ctr + t + off, ctr - t + off
        if any(math.hypot(x - bx, y - by) < 2.1 for bx, by in BRIDGES):
            continue
        z0 = gz(x, y)
        for _ in range(prng.randint(5, 9)):
            rx, ry = x + prng.gauss(0, 0.08), y + prng.gauss(0, 0.08)
            hh = prng.uniform(0.24, 0.46)
            reeds.cyl((rx, ry, z0 - 0.05), (rx + prng.uniform(-0.05, 0.05), ry + prng.uniform(-0.05, 0.05), z0 + hh),
                      0.008, 0.002, 4, jit((0.24, 0.34, 0.11), prng, 0.2), 'leaf', caps=False)

    rb.build('bankrocks', coll)
    tb.build('banktrees', coll)
    reeds.build('reeds', coll)


def _apply_season_lighting(season):
    """Mevsim güneş rengi, enerjisi ve gökyüzü dolgusunu ayarlar; geri yükleme fonksiyonu döndürür."""
    sp = SEASON_SPECS[season]
    sun_ob = bpy.data.objects['Sun']
    sun = sun_ob.data
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved = (tuple(sun.color), sun.energy, tuple(sun_ob.rotation_euler), bg.default_value)
    sun.color = sp['sun_col']
    sun.energy = sp['sun_energy']
    bg.default_value = sp['bg_strength']
    sb = Vector((SUNB.x, SUNB.y, max(0.35, SUNB.z + sp['sun_pitch_off']))).normalized()
    sun_ob.rotation_euler = sb.to_track_quat('Z', 'Y').to_euler()

    def restore():
        sun.color, sun.energy, sun_ob.rotation_euler, bg.default_value = saved
    return restore


def render_ground_mask(F, rect, out_webp):
    """WebGL mevsim geçişi + çukur-öncelikli kar birikimi + ıslak patika shader'ı için 100% hizalı RGB maske:
      R = normalize arazi yükseltisi + doğal çukur gürültüsü (0 = önce kar dolan çukurlar, 1 = tepeler)
      G = patika/toprak maskesi (yağmurda ıslak parlama, yazın kuru çatlak)
      B = açık çayır maskesi."""
    hw_px, hh_px = rect
    w, h = hw_px, hh_px   # 1150x1080 keskin maske (düşük VRAM)
    xs = np.linspace(-hw_px, hw_px, w, dtype=np.float32)
    ys = np.linspace(-hh_px, hh_px, h, dtype=np.float32)
    SX, SY = np.meshgrid(xs, ys)
    # Ekran pikselinden oyun (gx, gy)'ye ters izometrik dönüşüm: sx = (gx-gy)*TW2, sy = (gx+gy - 14)*TH2
    du = SX / 48.0
    dv = SY / TH2
    gx = F.gc[0] + 0.5 * (dv + du)
    gy = F.gc[1] + 0.5 * (dv - du)
    m, wt = F.mask(gx, gy)
    z = ground_h(gx, gy, m, wt, F.mode)
    # Çok ölçekli doğal çukur & yüzey pürüzü (karın organik olarak çukurlardan taşarak yayılmasını sağlar)
    cav = (0.5 + 0.24 * np.sin(0.85 * gx + 0.62 * gy) * np.cos(0.74 * gy - 0.52 * gx)
           + 0.14 * np.sin(2.4 * gx - 1.9 * gy + 1.1)
           + 0.09 * np.cos(5.3 * gx + 4.7 * gy))
    h_norm = np.clip((z + 0.08) / 1.15 * 0.55 + cav * 0.45, 0.0, 1.0)
    path_m = np.clip(m * 1.45, 0.0, 1.0)
    grass_m = np.clip(1.0 - path_m, 0.0, 1.0)
    # Blender image dizisi alt→üst (SY üstte negatif, altta pozitif → ters çevir)
    rgb = np.stack([h_norm, path_m, grass_m], axis=-1)[::-1]
    save_rgba_webp(rgb, out_webp, quality=92, mode='RGB')
    return out_webp


def render_field_season(man, season, F, extras, rect, kg):
    coll = new_coll(f'ground_{season}')
    restore_light = _apply_season_lighting(season)
    build_ground(coll, F, extras, season=season)
    hw_px, hh_px = rect
    bbox = [-hw_px / PPU1, hw_px / PPU1, -hh_px / PPU1, hh_px / PPU1]
    tmp_png = os.path.join(TMP, f'ground_{season}.png')
    samples = sc.cycles.samples
    render_profile('ground')
    try:
        render_view(tmp_png, [coll], (F.gc[0], F.gc[1], 0), k=kg, shadow=False, pad=0, bbox=bbox, transparent=False, fmt='PNG')
    finally:
        sc.cycles.samples = samples
        restore_light()
    webp = os.path.join(OUT, f'ground_{season}.webp')
    arr = _read_img_arr(tmp_png)
    save_rgba_webp(arr[..., :3], webp, quality=90, mode='RGB')
    if season == 'spring':
        # Geriye dönük uyumluluk + anında fallback için ground.jpg de güncel kalsın
        jpg = os.path.join(OUT, 'ground.jpg')
        tmp_jpg = os.path.join(TMP, '_ground_tmp.jpg')
        vs, st = sc.view_settings, sc.render.image_settings
        saved = (vs.view_transform, vs.look, vs.exposure, st.file_format, st.color_mode, st.quality)
        vs.view_transform, vs.look, vs.exposure = 'Standard', 'None', 0.0
        st.file_format, st.color_mode, st.quality = 'JPEG', 'RGB', 92
        im = bpy.data.images.load(tmp_png)
        im.save_render(tmp_jpg, scene=sc)
        bpy.data.images.remove(im)
        safe_replace(tmp_jpg, jpg)
        vs.view_transform, vs.look, vs.exposure, st.file_format, st.color_mode, st.quality = saved
    if os.path.exists(tmp_png):
        os.remove(tmp_png)
    drop_coll(coll)
    # Mevsim zemin materyalini bellekten temizle
    gm = bpy.data.materials.get(f'ground_{season}')
    if gm and gm.users == 0:
        bpy.data.materials.remove(gm)
    print('SEASON GROUND:', season, '->', webp)
    return webp


def render_ground(man):
    """4 mevsim PBR kuzey zeminini (İlkbahar/Yaz/Sonbahar/Kış, 2300x2160 keskin WebP) + yükseklik/ıslaklık maskesini renderlar."""
    F = Field((7.0, 7.0), 1150, 1080, base_mask, 7, mode='base')
    man['proj'] = {'tw2': 48, 'th2': round(TH2, 4), 'elev': 45}
    kg = 1.0  # 2300x2160: mobil WebGL'de 4 mevsim dokusunu hafif VRAM ile kristal netliğinde tutar!
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = only[0] if only else ['spring', 'summer', 'autumn', 'winter']
    seasons_map = dict(man.get('ground', {}).get('seasons', {}))
    for s_name in ('spring', 'summer', 'autumn', 'winter'):
        if s_name in pick:
            wp = render_field_season(man, s_name, F, base_extras, (1150, 1080), kg)
            seasons_map[s_name] = rel(wp)
        else:
            wp = os.path.join(OUT, f'ground_{s_name}.webp')
            if os.path.exists(wp):
                seasons_map[s_name] = rel(wp)
    mask_path = os.path.join(OUT, 'ground_mask.webp')
    render_ground_mask(F, (1150, 1080), mask_path)
    cy = (F.gc[0] + F.gc[1]) * TH2
    man['ground'] = {
        'file': rel(os.path.join(OUT, 'ground_spring.webp')),
        'fallback': rel(os.path.join(OUT, 'ground.jpg')),
        'seasons': seasons_map,
        'mask': rel(mask_path),
        'k': kg, 'x': -1150, 'y': cy - 1080, 'w': 2300, 'h': 2160,
    }


def render_arena(man):
    """Nehir şeridi: yüksek çözünürlüklü (k=1.50, 3450x525) Northgard geçiş köprüleri + kar/meşale için Normal haritası."""
    hw_px, hh_px, ramp = 1150, 175, 54
    F = Field((18.0, 18.0), hw_px, hh_px, river_mask, 21, mode='river')
    coll = new_coll('river')
    build_ground(coll, F, arena_extras, season='spring')
    bbox = [-hw_px / PPU1, hw_px / PPU1, -hh_px / PPU1, hh_px / PPU1]
    kg = 1.50
    path = os.path.join(OUT, 'river.png')
    samples = sc.cycles.samples
    render_profile('ground')
    info = render_view(path, [coll], (18.0, 18.0, 0), k=kg, shadow=False, pad=0, bbox=bbox, transparent=False, fmt='PNG', emit_normal=True)
    sc.cycles.samples = samples
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    r = np.arange(h)
    t = np.clip(np.minimum(r, h - 1 - r) / (ramp * kg), 0, 1)
    px[:, :, 3] = (t * t * (3 - 2 * t))[:, None]
    img.pixels = px.ravel()
    tmp_rv = os.path.join(TMP, '_river_feathered.png')
    img.filepath_raw = tmp_rv
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    safe_replace(tmp_rv, path)
    drop_coll(coll)
    man.pop('arena', None)
    man['river'] = {'file': rel(path), 'normal': info.get('normal', ''), 'k': kg, 'x': -hw_px, 'y': round(RIVER_S * TH2 - hh_px, 2), 'w': 2 * hw_px, 'h': 2 * hh_px,
                    'top': list(A_TOP), 'bot': list(A_BOT), 'bridges': [list(b) for b in BRIDGES], 'shift': SHIFT}
