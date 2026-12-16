# Kule İttifakı — KAMPLAR (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
# Kamera +gx,+gy tarafından bakar: yapılar arkaya (−x,−y), açık avlu öne yerleşir.
# Tüm eski kusurlar giderildi: Z-fighting'siz hedefler, gerçek 3B kiremitli çatılar, 16 yüzlü pürüzsüz pavyon çadır,
# sabitlenmiş ahır bayrağı, kayaya gömülü altın damarları + derin maden tüneli, yükseltilmiş kiremitli gözcü kulesi.

def gable(mb, x0, y0, x1, y1, z0, z1, color, rng=None, mat='tile', over=0.10):
    """Gerçek 3B kiremitli beşik çatı: sağlam ahşap alt tabaka + sıra sıra kiremitler + mahya kiremidi
    (eski çift yüzlü tek poligon Z-fighting çizgisi ve çatıdan taşan kiriş hatası tamamen yok)."""
    rng = rng or random.Random(19)
    ym = (y0 + y1) / 2.0
    a0, a1 = x0 - over, x1 + over
    half_y = (y1 - y0) / 2.0 + over
    dz = z1 - z0
    slope_len = math.hypot(half_y, dz)
    # Alt ahşap çatı tabakası (saçak altı kalınlık)
    th = 0.045
    for sgn in (-1, 1):
        A0 = Vector((a0, ym, z1))
        A1 = Vector((a1, ym, z1))
        z_eave = z1 - dz * (half_y / ((y1 - y0) / 2.0))
        B1 = Vector((a1, ym + sgn * half_y, z_eave))
        B0 = Vector((a0, ym + sgn * half_y, z_eave))
        s_ = (B0 - A0).normalized()
        n_ = Vector((0, sgn * dz, half_y)).normalized()
        top = [A0, A1, B1, B0]
        bot = [p - n_ * th for p in top]
        mb.add(top + bot, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)],
               (0.30, 0.19, 0.10), 'woodh')
        # 3B şaşırtmalı kiremit sıraları
        rows = max(4, int(slope_len / 0.13))
        st = (s_ + n_ * 0.12).normalized()
        nt_ = (n_ - st * n_.dot(st)).normalized()
        for r_ in range(rows):
            d = (r_ + 0.5) * slope_len / rows
            off = 0.065 if r_ % 2 else 0.0
            x = a0 + 0.05 + off
            while x < a1 - 0.03:
                cc = Vector((x, ym, z1)) + s_ * d + n_ * 0.022
                col = tuple(min(1.0, c * rng.uniform(0.82, 1.16)) for c in color)
                mb.obox(cc, Vector((0.062, 0, 0)), st * 0.080, nt_ * 0.015, col, mat)
                x += 0.13
        # Alın saçak tahtaları
        mb.beam(A1 + Vector((0.01, 0, 0.02)), B1 + Vector((0.01, 0, -0.02)), 0.075, 0.032, (1, 0, 0), (0.28, 0.17, 0.09), 'wood')
    # Mahya kiremitleri
    n_ridge = max(4, int((a1 - a0) / 0.16))
    for k in range(n_ridge):
        xx0 = a0 + k * (a1 - a0) / n_ridge
        xx1 = a0 + (k + 1) * (a1 - a0) / n_ridge
        mb.cyl((xx0, ym, z1 + 0.022), (xx1, ym, z1 + 0.022), 0.052, 0.048, 10, tuple(c * 0.78 for c in color), mat)

def gable_ends(mb, x, y0, y1, z0, z1, color, mat='woodh', dir_x=1):
    ym = (y0 + y1) / 2
    pts = [(y0 - ym, 0.0), (y1 - ym, 0.0), (0.0, z1 - z0)]
    mb.prism(pts, (x, ym, z0), Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((dir_x, 0, 0)), -0.035, 0.005, color, mat)

def plank_wall(mb, x0, y0, x1, y1, z0, z1, rng, axis='x', col=(0.48, 0.31, 0.16)):
    """Dikey tahtalardan duvar (axis: duvarın uzandığı eksen)."""
    L = (x1 - x0) if axis == 'x' else (y1 - y0)
    n = max(2, int(L / 0.11))
    for i in range(n):
        t0 = i / n * L
        t1 = (i + 1) / n * L - 0.008
        c = jit(col, rng, 0.12)
        h = z1 + rng.uniform(-0.012, 0.012)
        if axis == 'x':
            mb.box(x0 + t0, y0, z0, x0 + t1, y1, h, c, 'wood')
        else:
            mb.box(x0, y0 + t0, z0, x1, y0 + t1, h, c, 'wood')

def hay_bale(mb, x, y, rng, z=0.0, rot=0.0):
    c = Vector((x, y, z + 0.11))
    ax = Vector((math.cos(rot), math.sin(rot), 0)) * 0.19
    ay = Vector((-math.sin(rot), math.cos(rot), 0)) * 0.13
    mb.obox(c, ax, ay, Vector((0, 0, 0.11)), jit((0.86, 0.68, 0.30), rng, 0.08), 'cloth')
    for s in (-0.48, 0.48):
        mb.obox(c + ax * s, ax * 0.032, ay * 1.04, Vector((0, 0, 0.114)), (0.48, 0.30, 0.13), 'cloth')
    for i in range(14):
        p = c + ax * rng.uniform(-1, 1) + ay * rng.uniform(-1, 1) + Vector((0, 0, 0.105))
        mb.cyl(p, p + Vector((rng.uniform(-0.07, 0.07), rng.uniform(-0.07, 0.07), rng.uniform(0.01, 0.04))),
               0.005, 0.002, 4, jit((0.90, 0.74, 0.34), rng, 0.1), 'cloth', caps=False)

def lantern(mb, p):
    p = Vector(p)
    mb.box(p.x - 0.036, p.y - 0.036, p.z, p.x + 0.036, p.y + 0.036, p.z + 0.095, (0.12, 0.11, 0.10), 'metal')
    mb.sphere(p + Vector((0, 0, 0.048)), 0.032, (1, 1, 1.2), (1.0, 0.72, 0.30), 'lamp', 8, 5)
    mb.lathe([(0.055, 0.0), (0.0, 0.045)], (p.x, p.y, p.z + 0.095), 4, (0.12, 0.11, 0.10), 'metal', smooth=False)

def fire(mb, c, rng, s=1.0):
    c = Vector(c)
    for i in range(5):
        a = i / 5 * 6.28
        mb.cyl(c + Vector((math.cos(a) * 0.15 * s, math.sin(a) * 0.15 * s, 0.02)),
               c + Vector((-math.cos(a) * 0.05 * s, -math.sin(a) * 0.05 * s, 0.065 * s)),
               0.028 * s, 0.022 * s, 7, (0.28, 0.16, 0.08), 'wood')
    flame_cluster(mb, c + Vector((0, 0, 0.03 * s)), rng, s=s * 0.95)
    for i in range(8):
        a = i / 8 * 6.28 + rng.uniform(-0.12, 0.12)
        mb.rock(c + Vector((math.cos(a) * 0.21 * s, math.sin(a) * 0.21 * s, 0.025)),
                (0.058 * s, 0.052 * s, 0.038 * s), jit((0.44, 0.42, 0.39), rng, 0.12), 'rock', 1, rng)

def ground_pad(mb, r, color=(0.45, 0.36, 0.24), rng=None):
    """Yumuşak radyal alfa erimeli toprak avlu (sert disk kenarı ve kışın beyaz çıkartma efekti SIFIR)."""
    rng = rng or random.Random(23)
    n = 32
    # Zeminle neredeyse sıfır hizada düz yumuşak avlu (kenar şeffaflaşması 'ground_pad' shader'ında yapılır)
    verts = [(0.0, 0.0, 0.002)]
    ring_mid = []
    ring_out = []
    for i in range(n):
        a = 2.0 * math.pi * i / n
        wob = 1.0 + 0.055 * math.sin(a * 5.0 + 0.7) + 0.030 * math.cos(a * 3.0 - 1.1)
        rr = r * wob
        ring_mid.append((math.cos(a) * rr * 0.66, math.sin(a) * rr * 0.66, 0.002))
        ring_out.append((math.cos(a) * rr * 1.02, math.sin(a) * rr * 1.02, 0.001))
    verts += ring_mid + ring_out
    faces = []
    for i in range(n):
        i2 = (i + 1) % n
        faces.append((0, 1 + i, 1 + i2))
        faces.append((1 + i, 1 + n + i, 1 + n + i2, 1 + i2))
    # Koyu nemli avlu toprağı: hem çayırda hem kış karında yumuşak doğal geçiş sağlar
    pad_col = (color[0] * 0.72, color[1] * 0.70, color[2] * 0.66)
    mb.add(verts, faces, pad_col, 'ground_pad', smooth=True)
    # Avlu zemininde yosunlu yassı taş döşemeler (cobblestones — düz bej zemin yerine gerçek orta çağ taş avlusu!)
    for i in range(18):
        a = (i * 2.39996) + rng.uniform(-0.18, 0.18)
        d = r * math.sqrt((i + 0.5) / 22.0) * 0.74
        px, py = math.cos(a) * d, math.sin(a) * d
        rw, rh = rng.uniform(0.065, 0.115), rng.uniform(0.055, 0.098)
        ang = rng.uniform(0, math.pi)
        ax = Vector((math.cos(ang), math.sin(ang), 0)) * rw
        ay = Vector((-math.sin(ang), math.cos(ang), 0)) * rh
        g = rng.uniform(0.42, 0.58)
        mb.obox(Vector((px, py, 0.006)), ax, ay, Vector((0, 0, 0.007)), (g, g * 0.96, g * 0.90), 'rock')
    # Avlu kenarında organik dağınık küçük çakıl taşları (iç yarıçapta kalır, beyaz halka çizmez)
    for i in range(10):
        a = (i / 10.0) * 6.283 + rng.uniform(-0.24, 0.24)
        d = r * rng.uniform(0.66, 0.84)
        sz = rng.uniform(0.030, 0.056)
        g = rng.uniform(0.38, 0.50)
        mb.rock((math.cos(a) * d, math.sin(a) * d, sz * 0.22), (sz, sz * 0.8, sz * 0.40), (g, g * 0.97, g * 0.93), 'rock', 1, rng)

# ---------------------------------------------------------------- at ahırı (şövalye kampı)
def camp_knight(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.96, (0.45, 0.37, 0.26), rng)
    x0, x1, y0, y1 = -0.90, 0.30, -0.92, -0.12
    # Taş temel + dikey tahta duvarlar + kalın köşe direkleri
    mb.box(x0 - 0.035, y0 - 0.035, 0.0, x1 + 0.035, y1 + 0.035, 0.13, (0.52, 0.50, 0.46), 'stone')
    plank_wall(mb, x0, y1 - 0.05, x1, y1, 0.13, 0.72, rng, 'x')
    plank_wall(mb, x1 - 0.05, y0, x1, y1, 0.13, 0.72, rng, 'y')
    plank_wall(mb, x0, y0, x1, y0 + 0.05, 0.13, 0.72, rng, 'x')
    plank_wall(mb, x0, y0, x0 + 0.05, y1, 0.13, 0.72, rng, 'y')
    for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        mb.box(px - 0.045, py - 0.045, 0.10, px + 0.045, py + 0.045, 0.74, (0.30, 0.19, 0.10), 'wood')
    # Üçgen alın duvarları (kiremitli çatıya tam oturur) + gerçek 3B kiremitli çatı!
    gable_ends(mb, x1, y0, y1, 0.72, 1.14, (0.45, 0.29, 0.15), dir_x=1)
    gable_ends(mb, x0, y0, y1, 0.72, 1.14, (0.45, 0.29, 0.15), dir_x=-1)
    gable(mb, x0, y0, x1, y1, 0.72, 1.14, tc['roof'], rng)

    # Açık üst kanatlı ahır kapısı (içeride sıcak saman & fener parıltısı)
    mb.box(-0.56, y1 - 0.01, 0.13, -0.14, y1 + 0.014, 0.62, (0.06, 0.04, 0.025), 'plain')
    mb.sphere((-0.35, y1 - 0.03, 0.48), 0.10, (1.4, 0.6, 0.8), (1.0, 0.62, 0.22), 'lamp', 8, 5)
    # Alt kapalı yarım kapı + çapraz kuşaklar
    for sx in (-0.56, -0.35):
        mb.box(sx, y1 + 0.014, 0.13, sx + 0.195, y1 + 0.036, 0.42, (0.54, 0.35, 0.17), 'woodh')
        mb.beam((sx + 0.01, y1 + 0.038, 0.15), (sx + 0.18, y1 + 0.038, 0.40), 0.038, 0.010, (0, 1, 0), (0.35, 0.21, 0.10), 'wood')
    # Samanlık penceresi + sarkan altın nal tabelası
    mb.box(x1 + 0.002, -0.64, 0.80, x1 + 0.016, -0.40, 0.98, (0.05, 0.035, 0.025), 'plain')
    mb.sphere((x1 + 0.03, -0.52, 0.84), 0.055, (0.5, 1.4, 0.85), (0.90, 0.72, 0.34), 'cloth', 8, 5)
    mb.cyl((x1 + 0.02, -0.25, 0.66), (x1 + 0.22, -0.25, 0.66), 0.014, None, 6, (0.28, 0.18, 0.09), 'wood')
    mb.box(x1 + 0.12, -0.34, 0.42, x1 + 0.145, -0.16, 0.62, tc['paint'], 'woodh')
    mb.sphere((x1 + 0.150, -0.25, 0.52), 0.042, (0.4, 1, 1), (0.88, 0.68, 0.24), 'gold', 8, 5)

    # Çit ile çevrili avlu
    posts = [(0.45, -0.85), (0.9, -0.85), (0.9, -0.3), (0.9, 0.25), (0.9, 0.85), (0.35, 0.85), (-0.2, 0.85), (-0.75, 0.85)]
    for (px, py) in posts:
        mb.cyl((px, py, 0.0), (px, py, 0.43), 0.032, 0.028, 8, jit((0.40, 0.26, 0.13), rng, 0.1), 'wood')
    for a, b in zip(posts, posts[1:]):
        for z in (0.20, 0.36):
            mb.cyl((a[0], a[1], z), (b[0], b[1], z), 0.019, None, 6, (0.45, 0.30, 0.15), 'woodh')

    hay_bale(mb, 0.55, -0.55, rng, 0, 0.2)
    hay_bale(mb, 0.60, -0.55, rng, 0.22, -0.1)
    hay_bale(mb, -0.74, 0.20, rng, 0, 1.4)
    # Taş kenarlı su yalağı
    mb.box(0.24, 0.44, 0.0, 0.72, 0.64, 0.17, (0.42, 0.27, 0.13), 'woodh')
    mb.box(0.28, 0.48, 0.13, 0.68, 0.60, 0.155, (0.06, 0.16, 0.22), 'water')
    # Mızrak askısı (dalgalı flama uçlarıyla)
    for i in range(4):
        x = -0.55 + i * 0.13
        mb.cyl((x, 0.55, 0.0), (x + 0.03, 0.62, 1.15), 0.013, None, 6, (0.48, 0.34, 0.18), 'wood')
        mb.cyl((x + 0.03, 0.62, 1.15), (x + 0.032, 0.622, 1.28), 0.022, 0.0, 6, (0.78, 0.80, 0.85), 'metal')
        mb.add([(x + 0.03, 0.62, 1.12), (x + 0.03, 0.62, 0.96), (x + 0.03, 0.78, 1.03)], [(0, 1, 2)], tc['cloth'], 'cloth')
    mb.box(-0.62, 0.52, 0.32, -0.10, 0.56, 0.36, (0.36, 0.22, 0.10), 'woodh')
    lantern(mb, (x1 + 0.02, y1 + 0.02, 0.62))
    # DÜZELTME: Bayrak direği havada değil, doğrudan mahya tepesine (ym=-0.52, z=1.14) saplanır!
    flag(mb, (x0 + 0.12, (y0 + y1) / 2.0, 1.14), 0.64, tc)
    nordic_shield(mb, (-0.10, y1 + 0.015, 0.54), (1, 0, 0), (0, 1, 0), 0.13, tc)
    return {'door': (-0.35, 0.1, 0.0), 'top': (0, 0, 1.7), 'torches': [(x1 + 0.02, y1 + 0.02, 0.68)]}

# ---------------------------------------------------------------- okçu kampı
def target(mb, c, rng):
    """Z-fighting'siz gerçek kademeli hasır hedef tahtası + tüylü oklar."""
    c = Vector(c)
    n = Vector((1, 1, 0.15)).normalized()
    s = Vector((1, -1, 0)).normalized()
    # Üçayaklı ahşap sehpa
    for sx in (-1, 1):
        mb.cyl(c + s * sx * 0.16 - n * 0.10 - Vector((0, 0, 0.44)), c + s * sx * 0.14 - n * 0.04, 0.019, None, 7, (0.36, 0.22, 0.11), 'wood')
    mb.cyl(c - n * 0.24 - Vector((0, 0, 0.44)), c - n * 0.05, 0.020, None, 7, (0.34, 0.20, 0.10), 'wood')
    # Kalın hasır hedef gövdesi (arkada deri şerit)
    mb.cyl(c - n * 0.075, c, 0.215, 0.215, 24, (0.84, 0.68, 0.34), 'cloth')
    # DÜZELTME: Her halka öne doğru 4 mm kademeli basamaklanır → SIFIR Z-fighting!
    rings = [
        (0.185, 0.004, (0.94, 0.92, 0.86)),   # dış beyaz
        (0.138, 0.008, (0.16, 0.18, 0.22)),   # siyah halka
        (0.098, 0.012, (0.76, 0.11, 0.08)),   # kırmızı halka
        (0.050, 0.016, (0.96, 0.76, 0.16)),   # altın hedef gözü (bullseye)
    ]
    for r, off, col in rings:
        mb.cyl(c + n * (off - 0.002), c + n * (off + 0.002), r, r, 24, col, 'cloth')
    # Hedefe saplanmış 3 tüylü ok
    for dx, dz in ((-0.03, 0.02), (0.04, -0.02), (0.01, 0.04)):
        base = c + s * dx + Vector((0, 0, dz)) + n * 0.016
        mb.cyl(base, base + n * 0.24, 0.0055, None, 5, (0.60, 0.44, 0.24), 'wood')
        mb.cyl(base + n * 0.18, base + n * 0.25, 0.015, 0.003, 5, (0.95, 0.94, 0.90), 'cloth')

def camp_archer(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.96, (0.50, 0.42, 0.29), rng)
    # 16 yüzlü pürüzsüz orta çağ pavyon çadırı (çatlak yok, kıvrımlı saçak fırfırı + germe halatları)
    c = Vector((-0.40, -0.40, 0.0))
    n = 16
    r = 0.56
    z_wall = 0.44
    top = c + Vector((0, 0, 1.18))
    for i in range(n):
        a0 = (i / n) * 6.283185
        a1 = ((i + 1) / n) * 6.283185
        am = (a0 + a1) * 0.5
        col = tc['cloth'] if i % 2 else (0.90, 0.86, 0.76)
        p0 = c + Vector((math.cos(a0) * r, math.sin(a0) * r, 0.0))
        p1 = c + Vector((math.cos(a1) * r, math.sin(a1) * r, 0.0))
        q0 = c + Vector((math.cos(a0) * r * 0.98, math.sin(a0) * r * 0.98, z_wall))
        q1 = c + Vector((math.cos(a1) * r * 0.98, math.sin(a1) * r * 0.98, z_wall))
        # Hafif içbükey çadır çatısı (2 kademeli)
        m0 = q0.lerp(top, 0.48) - Vector((0, 0, 0.035))
        m1 = q1.lerp(top, 0.48) - Vector((0, 0, 0.035))
        mb.add([p0, p1, q1, q0], [(0, 1, 2, 3)], col, 'cloth', smooth=True)
        mb.add([q0, q1, m1, m0], [(0, 1, 2, 3)], col, 'cloth', smooth=True)
        mb.add([m0, m1, top], [(0, 1, 2)], col, 'cloth', smooth=True)
        # Saçak fırfırı (scalloped valance)
        v0 = c + Vector((math.cos(a0) * (r + 0.025), math.sin(a0) * (r + 0.025), z_wall + 0.01))
        v1 = c + Vector((math.cos(a1) * (r + 0.025), math.sin(a1) * (r + 0.025), z_wall + 0.01))
        vm = c + Vector((math.cos(am) * (r + 0.032), math.sin(am) * (r + 0.032), z_wall - 0.085))
        mb.add([v0, v1, vm], [(0, 1, 2)], tc['cloth'] if (i + 1) % 2 else (0.86, 0.66, 0.22), 'cloth')
        # Her 4 panelde bir germe halatı ve kazık
        if i % 4 == 0:
            peg = c + Vector((math.cos(a0) * (r + 0.22), math.sin(a0) * (r + 0.22), 0.0))
            mb.cyl(q0, peg, 0.005, None, 4, (0.62, 0.54, 0.36), 'cloth')
            mb.cyl(peg - Vector((0, 0, 0.02)), peg + Vector((0, 0, 0.08)), 0.012, 0.005, 5, (0.35, 0.22, 0.11), 'wood')

    # Çadır giriş kemeri (öne bakan açık kanat)
    d = Vector((1, 1, 0)).normalized()
    s = Vector((1, -1, 0)).normalized()
    e = c + d * (r + 0.006)
    mb.prism([(-0.15, 0.0), (0.15, 0.0), (0.11, 0.36), (0.0, 0.44), (-0.11, 0.36)],
             e, s, Vector((0, 0, 1)), d, -0.02, 0.008, (0.05, 0.04, 0.03), 'plain')
    for sx in (-1, 1):
        mb.add([e + s * (sx * 0.14), e + s * (sx * 0.06) + Vector((0, 0, 0.41)),
                e + s * (sx * 0.24) + d * 0.08 + Vector((0, 0, 0.06))], [(0, 1, 2)], (0.90, 0.86, 0.76), 'cloth')
    # Çadır tepe alemi + flama
    mb.cyl(top, top + Vector((0, 0, 0.28)), 0.016, 0.012, 8, (0.35, 0.24, 0.12), 'wood')
    mb.sphere(top + Vector((0, 0, 0.29)), 0.026, (1, 1, 1), (0.86, 0.66, 0.22), 'gold', 8, 5)
    mb.add([top + Vector((0, 0, 0.27)), top + Vector((-0.16, 0.16, 0.22)), top + Vector((0, 0, 0.14))], [(0, 1, 2)], tc['cloth'], 'cloth')

    # İki Z-fighting'siz okçuluk hedefi
    target(mb, (0.62, -0.52, 0.46), rng)
    target(mb, (-0.52, 0.62, 0.46), rng)

    # Ahşap yay askısı + GERÇEK KAVİSLİ 3 UZUN YAY!
    pL, pR = Vector((0.06, 0.08, 0.0)), Vector((0.54, -0.06, 0.0))
    for pp in (pL, pR):
        mb.cyl(pp, pp + Vector((0, 0, 0.66)), 0.024, 0.020, 8, (0.38, 0.24, 0.12), 'wood')
    mb.cyl(pL + Vector((0, 0, 0.62)), pR + Vector((0, 0, 0.62)), 0.019, None, 8, (0.42, 0.27, 0.13), 'woodh')
    rack_n = Vector((0.28, 0.96, 0.0)).normalized()
    for i in range(3):
        base_b = pL.lerp(pR, 0.22 + i * 0.28) + Vector((0, 0, 0.36)) + rack_n * 0.03
        bpts = []
        for k in range(9):
            u = (k / 8.0) * 2.0 - 1.0
            bpts.append(base_b + Vector((0, 0, u * 0.24)) + rack_n * (0.085 * (1.0 - u * u)))
        for a, b in zip(bpts, bpts[1:]):
            mb.cyl(a, b, 0.010, None, 6, (0.44, 0.25, 0.10), 'wood')
        mb.cyl(bpts[0], bpts[-1], 0.0028, None, 4, (0.88, 0.84, 0.72), 'cloth')

    # Ok fıçısı + sandık + dalgalı takım bayrağı
    barrel(mb, 0.46, 0.42, rng)
    for i in range(11):
        o = Vector((0.46 + rng.uniform(-0.09, 0.09), 0.42 + rng.uniform(-0.09, 0.09), 0.40))
        mb.cyl(o, o + Vector((rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0.32)), 0.006, None, 5, (0.58, 0.43, 0.24), 'wood')
        mb.cyl(o + Vector((0, 0, 0.25)), o + Vector((0, 0, 0.33)), 0.017, 0.004, 5, (0.95, 0.94, 0.90) if i % 2 else tc['cloth'], 'cloth')
    crate(mb, 0.72, 0.18, 0.10, 0, rng)
    flag(mb, (0.28, -0.78, 0.0), 1.15, tc)
    return {'door': (0.0, 0.0, 0.0), 'top': (0, 0, 1.5)}

# ---------------------------------------------------------------- maden ocağı (kazıcı kampı)
def camp_mine(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.96, (0.43, 0.39, 0.34), rng)
    # Çok katmanlı sarp kayalık yamaç (düz 3 top yerine doğal basamaklı kaya oluşumu)
    cliff_specs = [
        ((-0.52, -0.52, 0.42), (0.56, 0.52, 0.62), (0.46, 0.44, 0.41)),
        ((-0.24, -0.68, 0.28), (0.42, 0.36, 0.42), (0.50, 0.47, 0.43)),
        ((-0.72, -0.22, 0.28), (0.38, 0.42, 0.44), (0.48, 0.45, 0.42)),
        ((-0.68, -0.68, 0.56), (0.40, 0.38, 0.48), (0.43, 0.41, 0.39)),
        ((-0.05, -0.76, 0.18), (0.30, 0.28, 0.28), (0.52, 0.49, 0.45)),
        ((-0.78,  0.04, 0.16), (0.28, 0.30, 0.26), (0.50, 0.48, 0.44)),
        ((-0.42, -0.42, 0.74), (0.34, 0.32, 0.30), (0.49, 0.47, 0.44)),
    ]
    for pos, sz, col in cliff_specs:
        mb.rock(pos, sz, jit(col, rng, 0.08), 'rock', 2, rng, rough=0.30)
    # Küçük kaya çatlakları ve çıkıntıları + doğrudan KAYA YÜZEYİNE GÖMÜLÜ altın damarları (havada uçan top yok!)
    d = Vector((1, 1, 0)).normalized()
    s = Vector((1, -1, 0)).normalized()
    vein_anchors = [
        (-0.56, -0.10, 0.48), (-0.42, -0.06, 0.38), (-0.10, -0.56, 0.50),
        (-0.08, -0.42, 0.36), (-0.34, -0.34, 0.82), (-0.64, -0.24, 0.58),
    ]
    for vx, vy, vz in vein_anchors:
        mb.rock((vx, vy, vz), (0.14, 0.13, 0.11), (0.45, 0.43, 0.40), 'rock', 1, rng)
        for k in range(2):
            off = d * 0.095 + s * ((k - 0.5) * 0.055) + Vector((0, 0, (k - 0.5) * 0.03))
            mb.rock(Vector((vx, vy, vz)) + off, (0.048, 0.042, 0.036), (1.0, 0.78, 0.20), 'gold', 1, rng)

    # Derin ahşap destekli maden tüneli girişi
    o = Vector((-0.18, -0.18, 0.0))
    # Karanlık derin tünel boşluğu (içeri gömülü kutu)
    mb.obox(o - d * 0.08 + Vector((0, 0, 0.24)), d * 0.14, s * 0.21, Vector((0, 0, 0.24)), (0.025, 0.02, 0.02), 'plain')
    # Çift ahşap destek kemeri (ön + iç çerçeve)
    for depth_off in (-0.08, 0.08):
        bo = o + d * depth_off
        for sx in (-1, 1):
            b = bo + s * sx * 0.24
            mb.cyl(b, b + Vector((0, 0, 0.52)), 0.046, 0.042, 8, (0.35, 0.21, 0.10), 'wood')
            # Köşe payandası
            mb.cyl(b + Vector((0, 0, 0.34)), bo + s * sx * 0.10 + Vector((0, 0, 0.50)), 0.024, None, 6, (0.32, 0.19, 0.09), 'wood')
        mb.cyl(bo - s * 0.31 + Vector((0, 0, 0.53)), bo + s * 0.31 + Vector((0, 0, 0.53)), 0.052, None, 8, (0.40, 0.25, 0.12), 'woodh')
    # Üst ahşap tavan kalasları
    for i in range(4):
        p_pl = o + s * ((i - 1.5) * 0.14) + Vector((0, 0, 0.57))
        mb.obox(p_pl, d * 0.14, s * 0.06, Vector((0, 0, 0.018)), (0.36, 0.23, 0.11), 'woodh')
    lantern(mb, o + d * 0.14 + s * 0.25 + Vector((0, 0, 0.38)))

    # Raylar, traversler ve demir kuşaklı maden vagonu
    for sx in (-1, 1):
        a = o + d * 0.04 + s * sx * 0.09
        mb.cyl(a + Vector((0, 0, 0.022)), a + d * 0.92 + Vector((0, 0, 0.022)), 0.013, None, 6, (0.36, 0.37, 0.40), 'metal')
    for i in range(7):
        a = o + d * (0.08 + i * 0.13)
        mb.obox(a + Vector((0, 0, 0.008)), s * 0.15, d * 0.032, Vector((0, 0, 0.012)), (0.36, 0.24, 0.13), 'woodh')
    cart = o + d * 0.62
    mb.obox(cart + Vector((0, 0, 0.18)), d * 0.18, s * 0.14, Vector((0, 0, 0.095)), (0.42, 0.28, 0.14), 'woodh')
    # Vagon demir bantları
    for dz in (0.11, 0.24):
        mb.obox(cart + Vector((0, 0, dz)), d * 0.185, s * 0.145, Vector((0, 0, 0.012)), (0.24, 0.25, 0.27), 'metal')
    for sd in (-1, 1):
        for sx in (-1, 1):
            w = cart + d * sd * 0.11 + s * sx * 0.145 + Vector((0, 0, 0.06))
            mb.cyl(w - s * sx * 0.018, w + s * sx * 0.018, 0.058, None, 12, (0.20, 0.20, 0.23), 'metal')
    for i in range(16):
        g = cart + d * rng.uniform(-0.13, 0.13) + s * rng.uniform(-0.10, 0.10) + Vector((0, 0, 0.28 + rng.uniform(0, 0.055)))
        is_g = i % 3 != 0
        mb.rock(g, (0.044, 0.042, 0.038), (1.0, 0.78, 0.20) if is_g else (0.44, 0.42, 0.40), 'gold' if is_g else 'rock', 1, rng)

    # Cevher yığını, yaslı kazma, sandık ve tepe bayrağı
    for i in range(13):
        p = Vector((0.55 + rng.uniform(-0.15, 0.15), -0.20 + rng.uniform(-0.15, 0.15), 0.03))
        gold = rng.random() < 0.48
        mb.rock(p, (0.062, 0.058, 0.048), (1.0, 0.78, 0.20) if gold else (0.48, 0.46, 0.43), 'gold' if gold else 'rock', 1, rng)
    hp = Vector((0.40, 0.45, 0.0))
    hd = hp + Vector((0.05, -0.10, 0.50))
    mb.cyl(hp, hd, 0.016, None, 7, (0.44, 0.29, 0.14), 'wood')
    mb.cyl(hd - Vector((0.16, 0.0, 0.03)), hd + Vector((0.16, 0.0, -0.03)), 0.020, 0.004, 7, (0.52, 0.53, 0.56), 'metal')
    crate(mb, 0.70, 0.40, 0.095, 0, rng)
    for i in range(6):
        mb.rock((0.70 + rng.uniform(-0.05, 0.05), 0.40 + rng.uniform(-0.05, 0.05), 0.21),
                (0.034, 0.030, 0.026), (1.0, 0.80, 0.22), 'gold', 1, rng)
    flag(mb, (-0.52, -0.52, 0.92), 0.58, tc)
    w = o + d * 0.18
    lp_m = o + d * 0.14 + s * 0.25 + Vector((0, 0, 0.43))
    return {'door': (w.x, w.y, 0.0), 'work': (0.55, -0.2, 0.0), 'top': (0, 0, 1.5), 'torches': [(lp_m.x, lp_m.y, lp_m.z)]}

# ---------------------------------------------------------------- aşçı kampı
def camp_cook(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.96, (0.47, 0.39, 0.28), rng)
    # Açık mutfak sundurması: 4 direk + kiremitli gerçek 3B beşik çatı (Z-fighting ve taşan kiriş yok!)
    x0, x1, y0, y1 = -0.86, 0.16, -0.86, 0.06
    for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        mb.cyl((px, py, 0.0), (px, py, 0.84), 0.042, 0.036, 8, jit((0.36, 0.22, 0.11), rng, 0.1), 'wood')
    mb.box(x0, y0 - 0.025, 0.78, x1, y0 + 0.025, 0.84, (0.34, 0.21, 0.10), 'woodh')
    mb.box(x0, y1 - 0.025, 0.78, x1, y1 + 0.025, 0.84, (0.34, 0.21, 0.10), 'woodh')
    gable_ends(mb, x0, y0, y1, 0.84, 1.22, (0.44, 0.28, 0.14), dir_x=-1)
    gable(mb, x0, y0, x1, y1, 0.84, 1.22, tc['roof'], rng, over=0.12)

    # Taş fırın + parlayan sıcak ateş ağzı + taş baca
    mb.box(x0 + 0.05, y0 + 0.06, 0.0, x0 + 0.36, y1 - 0.06, 0.58, (0.56, 0.53, 0.48), 'stone')
    mb.box(x0 + 0.09, -0.60, 0.58, x0 + 0.29, -0.40, 1.42, (0.56, 0.53, 0.48), 'stone')
    mb.box(x0 + 0.06, -0.63, 1.42, x0 + 0.32, -0.37, 1.48, (0.48, 0.46, 0.43), 'rock')
    mb.box(x0 + 0.35, -0.55, 0.14, x0 + 0.365, -0.25, 0.36, (0.06, 0.04, 0.02), 'plain')
    mb.sphere((x0 + 0.35, -0.40, 0.22), 0.065, (0.35, 1.5, 0.9), (1.0, 0.55, 0.12), 'lamp', 8, 5)

    # Hazırlık masası: çizik ekmek somunları, kızarmış but, taze sebzeler
    mb.box(-0.46, -0.76, 0.38, 0.06, -0.44, 0.43, (0.50, 0.33, 0.17), 'woodh')
    for (px, py) in ((-0.42, -0.72), (0.02, -0.72), (0.02, -0.48), (-0.42, -0.48)):
        mb.box(px - 0.022, py - 0.022, 0.0, px + 0.022, py + 0.022, 0.38, (0.36, 0.22, 0.10), 'wood')
    for i in range(3):
        mb.sphere((-0.36 + i * 0.10, -0.62, 0.465), 0.052, (1.35, 0.82, 0.58), (0.78, 0.48, 0.20), 'cloth', 10, 6)
    mb.sphere((-0.05, -0.56, 0.48), 0.062, (1.2, 0.9, 0.8), (0.64, 0.24, 0.16), 'skin', 10, 6)
    mb.cyl((-0.05, -0.48, 0.48), (-0.05, -0.40, 0.50), 0.013, None, 6, (0.95, 0.92, 0.84), 'plain')
    for i in range(4):
        mb.sphere((-0.20 + i * 0.06, -0.51, 0.46), 0.026, (1, 1, 0.9),
                  [(0.92, 0.42, 0.10), (0.28, 0.58, 0.14), (0.86, 0.16, 0.10), (0.96, 0.76, 0.18)][i], 'skin', 8, 5)

    # Büyük dökme demir kazan + üçayak + kaynayan zengin yahni
    kc = Vector((0.35, 0.35, 0.0))
    fire(mb, kc, rng, 1.25)
    for a in (0.0, 2.09, 4.19):
        p = kc + Vector((math.cos(a) * 0.33, math.sin(a) * 0.33, 0.0))
        mb.cyl(p, kc + Vector((0, 0, 0.78)), 0.022, 0.018, 7, (0.30, 0.18, 0.09), 'wood')
    mb.cyl(kc + Vector((0, 0, 0.78)), kc + Vector((0, 0, 0.46)), 0.008, None, 6, (0.20, 0.20, 0.22), 'metal')
    mb.lathe([(0.0, 0.0), (0.13, 0.01), (0.21, 0.09), (0.23, 0.19), (0.21, 0.26), (0.225, 0.275), (0.20, 0.275)],
             kc + Vector((0, 0, 0.16)), 24, (0.14, 0.14, 0.15), 'metal')
    mb.lathe([(0.0, 0.0), (0.20, 0.0)], kc + Vector((0, 0, 0.40)), 24, (0.68, 0.36, 0.12), 'water', smooth=False)
    for i in range(7):
        ang = i * 2.3
        rad = 0.04 + (i % 3) * 0.042
        col = [(0.92, 0.46, 0.12), (0.28, 0.56, 0.14), (0.76, 0.26, 0.14)][i % 3]
        mb.sphere(kc + Vector((math.cos(ang) * rad, math.sin(ang) * rad, 0.41)), 0.024, (1.1, 0.9, 0.55), col, 'skin', 7, 4)
    mb.cyl(kc + Vector((0.05, -0.05, 0.38)), kc + Vector((0.20, -0.14, 0.74)), 0.011, None, 6, (0.46, 0.30, 0.15), 'wood')

    # Fıçılar, bağlı çuval bezleri (ip boğumlu gerçek çuvallar), taze meyve sepeti
    barrel(mb, 0.70, -0.35, rng)
    barrel(mb, 0.72, -0.72, rng)
    for px, py, sc_s in ((-0.70, 0.44, 1.0), (-0.50, 0.60, 0.92), (-0.64, 0.64, 0.85)):
        mb.lathe([(0.0, 0.0), (0.12 * sc_s, 0.0), (0.145 * sc_s, 0.09 * sc_s), (0.125 * sc_s, 0.21 * sc_s),
                  (0.042 * sc_s, 0.26 * sc_s), (0.068 * sc_s, 0.31 * sc_s), (0.0, 0.30 * sc_s)],
                 (px, py, 0), 14, jit((0.72, 0.60, 0.40), rng, 0.08), 'cloth')
        mb.lathe([(0.042 * sc_s, 0.252 * sc_s), (0.050 * sc_s, 0.260 * sc_s), (0.042 * sc_s, 0.268 * sc_s)],
                 (px, py, 0), 12, (0.42, 0.28, 0.14), 'cloth', closed=True)
    # Meyve/sebze sepeti
    mb.lathe([(0.0, 0.0), (0.13, 0.0), (0.165, 0.14), (0.155, 0.14), (0.12, 0.02)], (0.05, 0.75, 0), 16, (0.56, 0.40, 0.22), 'wood')
    for i in range(9):
        ang = i * 2.1
        rad = 0.035 + (i % 3) * 0.032
        col = [(0.86, 0.16, 0.10), (0.94, 0.72, 0.14), (0.34, 0.62, 0.16)][i % 3]
        mb.sphere((0.05 + math.cos(ang) * rad, 0.75 + math.sin(ang) * rad, 0.13 + (i % 2) * 0.025), 0.034, (1, 1, 0.95), col, 'skin', 8, 5)
    banner(mb, x1 + 0.005, -0.34, -0.02, 0.36, 0.80, tc)
    return {'door': (0.1, 0.15, 0.0), 'work': (0.12, 0.12, 0.0), 'smoke': (kc.x, kc.y, 0.72), 'chimney': (x0 + 0.19, -0.50, 1.48), 'top': (0, 0, 1.55),
            'torches': [(kc.x, kc.y, 0.14), (x0 + 0.36, -0.40, 0.24)]}

# ---------------------------------------------------------------- gözcü kampı (izci: bulutları açar)
def camp_scout(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.96, (0.46, 0.41, 0.30), rng)
    # Yüksek gözetleme kulesi: direkler + platform + YÜKSELTİLMİŞ KİREMİTLİ ÇATI (gözcü tam ve net görünür!)
    c = Vector((-0.30, -0.30, 0.0))
    H = 1.98
    legs = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b0 = c + Vector((sx * 0.37, sy * 0.37, -0.03))
        b1 = c + Vector((sx * 0.26, sy * 0.26, H))
        legs.append((b0, b1))
        mb.cyl(b0, b1, 0.048, 0.040, 10, jit((0.35, 0.21, 0.11), rng, 0.1), 'wood')
        mb.box(b0.x - 0.065, b0.y - 0.065, 0.0, b0.x + 0.065, b0.y + 0.065, 0.11, (0.54, 0.52, 0.48), 'rock')
    for i in range(4):
        (a0, a1), (b0, b1) = legs[i], legs[(i + 1) % 4]
        for t0, t1 in ((0.08, 0.50), (0.50, 0.92)):
            mb.cyl(a0.lerp(a1, t0), b0.lerp(b1, t1), 0.019, None, 6, (0.32, 0.20, 0.10), 'woodh')
        mb.cyl(a0.lerp(a1, 0.50), b0.lerp(b1, 0.50), 0.022, None, 6, (0.34, 0.21, 0.10), 'woodh')

    pr = 0.44
    mb.box(c.x - pr, c.y - pr, H, c.x + pr, c.y + pr, H + 0.07, (0.45, 0.30, 0.16), 'woodh')
    for i in range(6):
        t = -pr + (i + 0.5) * 2 * pr / 6
        mb.box(c.x + t - pr / 6 + 0.008, c.y - pr - 0.01, H + 0.07, c.x + t + pr / 6 - 0.008, c.y + pr + 0.01, H + 0.09, jit((0.50, 0.34, 0.18), rng, 0.12), 'woodh')
    # Yüksek çatı direkleri (H + 1.18) ve önde gözetleyen Gözcü → kukuleta ve pirinç dürbün tam görünür!
    roof_h = 1.16
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = c + Vector((sx * (pr - 0.03), sy * (pr - 0.03), H + 0.09))
        mb.cyl(p, p + Vector((0, 0, roof_h)), 0.024, 0.020, 7, (0.36, 0.23, 0.12), 'wood')
    rc = [c + Vector((sx * (pr - 0.03), sy * (pr - 0.03), H + 0.35)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        mb.cyl(rc[i], rc[(i + 1) % 4], 0.020, None, 7, (0.40, 0.26, 0.13), 'woodh')

    # Kademeli 3B kiremitli gözetleme çatısı
    z0 = H + 0.09 + roof_h
    ap = c + Vector((0, 0, z0 + 0.46))
    r_base = 0.52
    corners = [c + Vector((sx * r_base, sy * r_base, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        a_, b_ = corners[i], corners[(i + 1) % 4]
        mb.add([a_, b_, ap], [(0, 1, 2)], (0.28, 0.17, 0.09), 'woodh')
        nrm = (b_ - a_).cross(ap - a_).normalized()
        if nrm.z < 0:
            nrm = -nrm
        for row in range(4):
            u = (row + 0.5) / 4.0
            e0, e1 = a_.lerp(ap, u), b_.lerp(ap, u)
            seg_len = (e1 - e0).length
            nt = max(1, int(round(seg_len / 0.13)))
            ea = (e1 - e0).normalized()
            es = (ap - (a_ + b_) * 0.5).normalized()
            for ti in range(nt):
                cc = e0.lerp(e1, (ti + 0.5) / nt) + nrm * 0.018
                col = tuple(min(1.0, v * rng.uniform(0.84, 1.15)) for v in tc['roof'])
                mb.obox(cc, ea * (seg_len / nt * 0.46), es * 0.085, nrm * 0.014, col, 'tile')
    flag(mb, ap, 0.48, tc)

    # Detaylı kukuletalı Gözcü: platformun ön kenarında pirinç dürbünle rakip tarafı tarar!
    archer(mb, c + Vector((0.15, 0.15, H + 0.09)), tc, rng, spyglass=True)
    eye = c + Vector((0.26, 0.26, H + 0.76))
    banner(mb, c.x + pr + 0.01, c.y - 0.16, c.y + 0.16, H - 0.32, H + 0.22, tc)

    # Merdiven
    s = Vector((1, -1, 0)).normalized()
    f0 = c + Vector((0.44, 0.44, 0.0))
    f1 = c + Vector((0.28, 0.28, H))
    for sx in (-1, 1):
        mb.cyl(f0 + s * sx * 0.13, f1 + s * sx * 0.13, 0.017, None, 6, (0.42, 0.28, 0.14), 'wood')
    for i in range(1, 11):
        p = f0.lerp(f1, i / 11)
        mb.cyl(p - s * 0.13, p + s * 0.13, 0.013, None, 5, (0.46, 0.31, 0.16), 'woodh')

    # Strateji harita masası: rulo parşömen + pusula + piyonlar
    mb.box(0.24, -0.64, 0.36, 0.76, -0.22, 0.41, (0.48, 0.31, 0.16), 'woodh')
    for (px, py) in ((0.28, -0.60), (0.72, -0.60), (0.72, -0.26), (0.28, -0.26)):
        mb.box(px - 0.022, py - 0.022, 0.0, px + 0.022, py + 0.022, 0.36, (0.36, 0.22, 0.10), 'wood')
    mb.box(0.29, -0.59, 0.41, 0.71, -0.27, 0.422, (0.88, 0.80, 0.60), 'cloth')
    mb.cyl((0.29, -0.59, 0.426), (0.29, -0.27, 0.426), 0.018, None, 8, (0.82, 0.73, 0.52), 'cloth')
    mb.cyl((0.63, -0.34, 0.422), (0.63, -0.34, 0.436), 0.034, None, 12, (0.85, 0.65, 0.22), 'gold')   # pusula
    for px, py, col in ((0.40, -0.48, tc['cloth']), (0.46, -0.38, tc['cloth']), (0.56, -0.50, (0.22, 0.22, 0.26))):
        mb.cyl((px, py, 0.422), (px, py, 0.475), 0.016, 0.008, 8, col, 'plain')

    # İşaret ateşi mangalı (organik alevlerle)
    bc = Vector((-0.56, 0.50, 0.0))
    for a in (0.0, 2.09, 4.19):
        mb.cyl(bc + Vector((math.cos(a) * 0.16, math.sin(a) * 0.16, 0.0)), bc + Vector((0, 0, 0.32)), 0.015, None, 6, (0.18, 0.18, 0.20), 'metal')
    mb.lathe([(0.0, 0.0), (0.11, 0.01), (0.17, 0.08), (0.18, 0.11)], bc + Vector((0, 0, 0.30)), 16, (0.16, 0.16, 0.18), 'metal')
    flame_cluster(mb, bc + Vector((0, 0, 0.37)), rng, s=0.82)
    crate(mb, 0.55, 0.45, 0.10, 0, rng)
    barrel(mb, 0.25, 0.68, rng)
    return {'door': (0.5, 0.5, 0.0), 'eye': (eye.x, eye.y, eye.z), 'smoke': (bc.x, bc.y, 0.62), 'top': (0, 0, 3.6),
            'torches': [(bc.x, bc.y, 0.42)]}

# ---------------------------------------------------------------- 5-Kademeli Kamp Evrimi (Sv.2 -> Sv.5)
def _camp_knight_tiered(mb, team, rng, tier, coll=None):
    tc = TEAM[team]
    courtyard_pad(mb, 0.98, tier, rng, (0.45, 0.37, 0.26))
    x0, x1, y0, y1 = -0.92, 0.34, -0.92, -0.06
    base_h = 0.16 + 0.04 * (tier - 1)
    # Eğimli taş istinat temeli (battered foundation)
    battered_base(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5 + 0.03, (y1 - y0) * 0.5 + 0.03, 0.0, base_h, (0.47, 0.44, 0.40), flare=0.14)
    h1 = 0.78 + 0.06 * (tier - 2)
    if tier == 2:
        # Sv.2: Kapalı ahşap ahır + mızrak/kalkan rafı + su yalağı
        plank_wall(mb, x0, y1 - 0.05, x1, y1, base_h, h1, rng, 'x')
        plank_wall(mb, x1 - 0.05, y0, x1, y1, base_h, h1, rng, 'y')
        plank_wall(mb, x0, y0, x1, y0 + 0.05, base_h, h1, rng, 'x')
        plank_wall(mb, x0, y0, x0 + 0.05, y1, base_h, h1, rng, 'y')
        for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            mb.box(px - 0.05, py - 0.05, base_h, px + 0.05, py + 0.05, h1 + 0.03, (0.28, 0.17, 0.09), 'wood')
        gable_ends(mb, x1, y0, y1, h1, h1 + 0.44, (0.45, 0.29, 0.15), dir_x=1)
        gable_ends(mb, x0, y0, y1, h1, h1 + 0.44, (0.45, 0.29, 0.15), dir_x=-1)
        gable(mb, x0, y0, x1, y1, h1, h1 + 0.44, tc['roof'], rng)
        z_roof_top = h1 + 0.44
    else:
        # Sv.3+: Kesme taş gövde + köşe kilit taşları + ahşap karkaslı üst kat
        mb.box(x0, y0, base_h, x1, y1, h1, warm_stone_col(rng, (0.58, 0.54, 0.48), 0.04), 'stone')
        stone_quoins_box(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5, (y1 - y0) * 0.5, base_h, h1, rng)
        if tier >= 5:
            # Sv.5: 2. kat Kraliyet Süvari Konağı (ahşap karkas + sıcak pencereler)
            h2 = h1 + 0.58
            mb.box(x0 - 0.04, y0 - 0.04, h1, x1 + 0.04, y1 + 0.04, h2, (0.88, 0.82, 0.70), 'plaster')
            timber_frame_wall(mb, ((x0 + x1) * 0.5, y1 + 0.04, 0), (1, 0, 0), (0, 1, 0), (x1 - x0) + 0.08, 0.58, h1)
            timber_frame_wall(mb, (x1 + 0.04, (y0 + y1) * 0.5, 0), (0, -1, 0), (1, 0, 0), (y1 - y0) + 0.08, 0.58, h1)
            for wx in (x0 + 0.34, x1 - 0.34):
                mb.box(wx - 0.08, y1 + 0.035, h1 + 0.18, wx + 0.08, y1 + 0.065, h1 + 0.42, (1.0, 0.64, 0.20), 'lamp')
            gable_ends(mb, x1 + 0.04, y0 - 0.04, y1 + 0.04, h2, h2 + 0.48, (0.86, 0.80, 0.68), mat='plaster', dir_x=1)
            gable_ends(mb, x0 - 0.04, y0 - 0.04, y1 + 0.04, h2, h2 + 0.48, (0.86, 0.80, 0.68), mat='plaster', dir_x=-1)
            gable(mb, x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, h2, h2 + 0.48, tc['roof'], rng)
            z_roof_top = h2 + 0.48
        else:
            gable_ends(mb, x1, y0, y1, h1, h1 + 0.46, (0.84, 0.78, 0.66), mat='plaster', dir_x=1)
            gable_ends(mb, x0, y0, y1, h1, h1 + 0.46, (0.84, 0.78, 0.66), mat='plaster', dir_x=-1)
            gable(mb, x0, y0, x1, y1, h1, h1 + 0.46, tc['roof'], rng)
            z_roof_top = h1 + 0.46

    # Kemerli demir/meşe ahır kapısı + iç sıcak ışık
    mb.box(-0.56, y1 - 0.01, base_h, -0.10, y1 + 0.025, base_h + 0.48, (0.05, 0.035, 0.02), 'plain')
    mb.sphere((-0.33, y1 - 0.02, base_h + 0.34), 0.10, (1.4, 0.6, 0.8), (1.0, 0.60, 0.18), 'lamp', 8, 5)
    if coll is not None:
        add_warm_point_light(coll, 'kn_door_l', (-0.33, y1 + 0.14, base_h + 0.34), energy=7.0)
    nordic_shield(mb, (x1 - 0.16, y1 + 0.03, base_h + 0.34), (1, 0, 0), (0, 1, 0), 0.13, tc)

    # Sv.4+: Yan eğitim padoku + taş gözetleme burcu; Sv.5: 2 burç + altın turnuva kemeri + çift ateş çanağı
    if tier >= 4:
        crenellated_turret(mb, x0 - 0.06, y0 - 0.04, 0.26, 0.23, 0.0, h1 + 0.56, 0.48, tc, rng, gold_finial=(tier >= 5), coll=coll)
    if tier >= 5:
        crenellated_turret(mb, x1 + 0.06, y0 - 0.04, 0.26, 0.23, 0.0, h1 + 0.68, 0.52, tc, rng, gold_finial=True, coll=coll)
        # Altın işlemeli turnuva giriş kemeri
        for sx in (-0.42, 0.42):
            mb.box(sx - 0.06, 0.66, 0.0, sx + 0.06, 0.78, 0.86, warm_stone_col(rng, (0.56, 0.53, 0.48), 0.05), 'rock')
        mb.box(-0.48, 0.66, 0.82, 0.48, 0.78, 0.94, (0.86, 0.66, 0.22), 'gold')
        bp1 = iron_brazier(mb, (-0.64, 0.68, 0.0), scale=0.78)
        bp2 = iron_brazier(mb, (0.64, 0.68, 0.0), scale=0.78)
        if coll is not None:
            add_warm_point_light(coll, 'kn_br1', bp1 + Vector((0, 0, 0.08)), energy=6.5)
            add_warm_point_light(coll, 'kn_br2', bp2 + Vector((0, 0, 0.08)), energy=6.5)
    else:
        # Çit + mızrak askısı + saman + su yalağı
        posts = [(0.52, -0.78), (0.88, -0.78), (0.88, 0.0), (0.88, 0.78), (0.24, 0.78), (-0.42, 0.78)]
        for (px, py) in posts:
            mb.cyl((px, py, 0.0), (px, py, 0.44), 0.032, 0.028, 8, (0.38, 0.24, 0.12), 'wood')
        for a, b in zip(posts, posts[1:]):
            for z in (0.20, 0.36):
                mb.cyl((a[0], a[1], z), (b[0], b[1], z), 0.018, None, 6, (0.44, 0.29, 0.14), 'woodh')
        hay_bale(mb, 0.58, -0.45, rng, 0, 0.2)
        mb.box(0.24, 0.44, 0.0, 0.72, 0.64, 0.17, (0.42, 0.27, 0.13), 'woodh')
        mb.box(0.28, 0.48, 0.13, 0.68, 0.60, 0.155, (0.06, 0.16, 0.22), 'water')

    for i in range(4):
        x = -0.58 + i * 0.13
        mb.cyl((x, 0.46, 0.0), (x + 0.03, 0.52, 1.12), 0.013, None, 6, (0.46, 0.32, 0.16), 'wood')
        mb.cyl((x + 0.03, 0.52, 1.12), (x + 0.032, 0.522, 1.25), 0.022, 0.0, 6, (0.76, 0.78, 0.82), 'metal')
        mb.add([(x + 0.03, 0.52, 1.09), (x + 0.03, 0.52, 0.93), (x + 0.03, 0.68, 1.00)], [(0, 1, 2)], tc['cloth'], 'cloth')

    lantern(mb, (x1 + 0.04, y1 + 0.04, h1 - 0.12))
    flag(mb, ((x0 + x1) * 0.5, (y0 + y1) * 0.5, z_roof_top), 0.68 + 0.08 * (tier - 2), tc)
    return {'door': (-0.33, 0.15, 0.0), 'top': (0, 0, z_roof_top + 0.65), 'torches': [(x1 + 0.04, y1 + 0.04, h1 - 0.06)]}


def _camp_archer_tiered(mb, team, rng, tier, coll=None):
    tc = TEAM[team]
    courtyard_pad(mb, 0.98, tier, rng, (0.50, 0.42, 0.29))
    if tier == 2:
        # Sv.2: Ahşap siperlik + takviyeli çadır/sundurma + çift hedef + yay tezgâhı
        x0, x1, y0, y1 = -0.88, -0.04, -0.88, -0.10
        battered_base(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, 0.44, 0.41, 0.0, 0.14, (0.48, 0.45, 0.41))
        for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            mb.cyl((px, py, 0.12), (px, py, 0.82), 0.044, 0.038, 8, (0.34, 0.21, 0.10), 'wood')
        plank_wall(mb, x0, y0, x1, y0 + 0.05, 0.14, 0.80, rng, 'x')
        plank_wall(mb, x0, y0, x0 + 0.05, y1, 0.14, 0.80, rng, 'y')
        gable(mb, x0, y0, x1, y1, 0.82, 1.24, tc['roof'], rng)
        # Ahşap siperlik
        for i in range(6):
            mb.box(-0.74 + i * 0.16, 0.22, 0.0, -0.60 + i * 0.16, 0.28, 0.44, (0.42, 0.27, 0.14), 'wood')
        target(mb, (0.60, -0.52, 0.46), rng)
        target(mb, (-0.48, 0.62, 0.46), rng)
        z_top = 1.65
    elif tier == 3:
        # Sv.3: Yükseltilmiş ahşap gözetleme kuleli poligon + kiremitli sundurma
        x0, x1, y0, y1 = -0.88, 0.06, -0.88, -0.06
        battered_base(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, 0.48, 0.43, 0.0, 0.18, (0.48, 0.45, 0.41))
        mb.box(x0, y0, 0.16, x1, y1, 0.78, warm_stone_col(rng, (0.58, 0.54, 0.48), 0.04), 'stone')
        gable(mb, x0, y0, x1, y1, 0.78, 1.20, tc['roof'], rng)
        # Yükseltilmiş ahşap gözetleme kulesi
        tx, ty = -0.52, -0.52
        for sx in (-0.28, 0.28):
            for sy in (-0.28, 0.28):
                mb.cyl((tx + sx, ty + sy, 0.76), (tx + sx, ty + sy, 1.78), 0.042, 0.036, 8, (0.34, 0.21, 0.10), 'wood')
        mb.box(tx - 0.36, ty - 0.36, 1.56, tx + 0.36, ty + 0.36, 1.66, (0.44, 0.28, 0.14), 'woodh')
        shingle_cone_roof(mb, tx, ty, 1.78, 0.44, 0.52, tc['roof'], rng, rings=4)
        target(mb, (0.64, -0.48, 0.46), rng)
        target(mb, (-0.42, 0.64, 0.46), rng)
        z_top = 2.35
    else:
        # Sv.4 & Sv.5: Taş kaideli kiremit çatılı Okçu Loncası + Konsollu Taş Okçu Kulesi + üçlü poligon
        x0, x1, y0, y1 = -0.90, 0.24, -0.90, -0.06
        battered_base(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5 + 0.03, (y1 - y0) * 0.5 + 0.03, 0.0, 0.22, (0.46, 0.43, 0.39))
        h1 = 0.86
        mb.box(x0, y0, 0.20, x1, y1, h1, warm_stone_col(rng, (0.56, 0.53, 0.47), 0.04), 'stone')
        stone_quoins_box(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5, (y1 - y0) * 0.5, 0.20, h1, rng)
        if tier >= 5:
            h2 = h1 + 0.54
            mb.box(x0 - 0.03, y0 - 0.03, h1, x1 + 0.03, y1 + 0.03, h2, (0.88, 0.82, 0.70), 'plaster')
            timber_frame_wall(mb, ((x0 + x1) * 0.5, y1 + 0.03, 0), (1, 0, 0), (0, 1, 0), (x1 - x0) + 0.06, 0.54, h1)
            timber_frame_wall(mb, (x1 + 0.03, (y0 + y1) * 0.5, 0), (0, -1, 0), (1, 0, 0), (y1 - y0) + 0.06, 0.54, h1)
            for wx in (x0 + 0.30, x1 - 0.30):
                mb.box(wx - 0.075, y1 + 0.025, h1 + 0.16, wx + 0.075, y1 + 0.055, h1 + 0.38, (1.0, 0.66, 0.22), 'lamp')
            if coll is not None:
                add_warm_point_light(coll, 'arch_win_l', ((x0 + x1) * 0.5, y1 + 0.20, h1 + 0.28), energy=7.5)
            gable(mb, x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, h2, h2 + 0.44, tc['roof'], rng)
            turret_h = 1.92
        else:
            gable(mb, x0, y0, x1, y1, h1, h1 + 0.42, tc['roof'], rng)
            turret_h = 1.62
        crenellated_turret(mb, x0 - 0.02, y0 - 0.02, 0.34, 0.30, 0.0, turret_h, 0.62, tc, rng, gold_finial=(tier >= 5), coll=coll)
        target(mb, (0.64, -0.52, 0.46), rng)
        target(mb, (-0.54, 0.62, 0.46), rng)
        if tier >= 5:
            target(mb, (0.12, 0.68, 0.46), rng)
            # Altın rüzgâr gülü
            mb.cyl((x0 - 0.02, y0 - 0.02, turret_h + 0.72), (x0 - 0.02, y0 - 0.02, turret_h + 1.05), 0.02, 0.012, 6, (0.88, 0.68, 0.20), 'gold')
            mb.obox((x0 + 0.12, y0 - 0.02, turret_h + 0.96), (0.18, 0, 0), (0, 0.015, 0), (0, 0, 0.05), (0.90, 0.70, 0.22), 'gold')
        z_top = turret_h + 0.95

    barrel(mb, 0.48, 0.36, rng)
    lantern(mb, (0.20, 0.02, 0.64))
    if coll is not None:
        add_warm_point_light(coll, 'arch_lan', (0.26, 0.08, 0.68), energy=5.5)
    flag(mb, (0.34, -0.78, 0.0), 1.15 + 0.12 * (tier - 2), tc)
    return {'door': (0.05, 0.12, 0.0), 'top': (0, 0, z_top), 'torches': [(0.20, 0.02, 0.70)]}


def _camp_mine_tiered(mb, team, rng, tier, coll=None):
    tc = TEAM[team]
    courtyard_pad(mb, 0.98, tier, rng, (0.43, 0.39, 0.34))
    # Zengin kaya dağı (seviyeyle büyüyen maden yamacı)
    cliff_specs = [
        ((-0.52, -0.52, 0.46), (0.60, 0.56, 0.68 + tier * 0.05), (0.48, 0.45, 0.41)),
        ((-0.24, -0.68, 0.30), (0.44, 0.38, 0.46), (0.52, 0.49, 0.44)),
        ((-0.72, -0.22, 0.30), (0.40, 0.44, 0.48), (0.50, 0.47, 0.43)),
        ((-0.68, -0.68, 0.62), (0.42, 0.40, 0.54), (0.45, 0.42, 0.39)),
        ((-0.42, -0.42, 0.80), (0.36, 0.34, 0.34), (0.51, 0.48, 0.44)),
    ]
    for pos, sz, col in cliff_specs:
        mb.rock(pos, sz, jit(col, rng, 0.07), 'rock', 2, rng, rough=0.28)
    d = Vector((1, 1, 0)).normalized()
    s = Vector((1, -1, 0)).normalized()
    for vx, vy, vz in [(-0.56, -0.10, 0.50), (-0.10, -0.56, 0.52), (-0.34, -0.34, 0.88), (-0.64, -0.24, 0.62)]:
        mb.rock((vx, vy, vz), (0.14, 0.13, 0.11), (0.46, 0.43, 0.40), 'rock', 1, rng)
        mb.rock(Vector((vx, vy, vz)) + d * 0.09, (0.052, 0.046, 0.040), (1.0, 0.78, 0.20), 'gold', 1, rng)

    o = Vector((-0.18, -0.18, 0.0))
    # Karanlık tünel + sıcak 2300K iç meşale parıltısı
    mb.obox(o - d * 0.08 + Vector((0, 0, 0.26)), d * 0.14, s * 0.23, Vector((0, 0, 0.26)), (0.025, 0.02, 0.018), 'plain')
    if tier >= 3:
        # Sv.3+: Kesme taş kemerli maden girişi!
        for sx in (-1, 1):
            b = o + s * sx * 0.27
            mb.obox(b + Vector((0, 0, 0.28)), d * 0.14, s * 0.075, Vector((0, 0, 0.28)), warm_stone_col(rng, (0.54, 0.51, 0.46), 0.06), 'rock')
        mb.obox(o + Vector((0, 0, 0.58)), d * 0.16, s * 0.36, Vector((0, 0, 0.08)), warm_stone_col(rng, (0.58, 0.55, 0.49), 0.06), 'rock')
    else:
        # Sv.2: Çifte ahşap tahkimat + vinç makarası
        for depth_off in (-0.08, 0.08):
            bo = o + d * depth_off
            for sx in (-1, 1):
                b = bo + s * sx * 0.24
                mb.cyl(b, b + Vector((0, 0, 0.56)), 0.048, 0.044, 8, (0.35, 0.21, 0.10), 'wood')
            mb.cyl(bo - s * 0.32 + Vector((0, 0, 0.56)), bo + s * 0.32 + Vector((0, 0, 0.56)), 0.054, None, 8, (0.40, 0.25, 0.12), 'woodh')
        # A-çerçeve vinç makarası
        mb.cyl((-0.78, 0.42, 0.0), (-0.56, 0.42, 1.05), 0.036, 0.030, 6, (0.34, 0.21, 0.10), 'wood')
        mb.cyl((-0.34, 0.42, 0.0), (-0.56, 0.42, 1.05), 0.036, 0.030, 6, (0.34, 0.21, 0.10), 'wood')
        mb.cyl((-0.56, 0.42, 1.02), (-0.56, 0.42, 0.55), 0.010, None, 5, (0.62, 0.54, 0.36), 'cloth')

    # Sv.4: Yan cevher kırma sundurması + kiremit çatı + çark
    if tier >= 4:
        sx0, sx1, sy0, sy1 = -0.92, -0.22, 0.12, 0.78
        battered_base(mb, (sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5, 0.36, 0.34, 0.0, 0.16, (0.47, 0.44, 0.40))
        for (px, py) in ((sx0, sy0), (sx1, sy0), (sx1, sy1), (sx0, sy1)):
            mb.cyl((px, py, 0.14), (px, py, 0.84), 0.042, 0.038, 8, (0.32, 0.19, 0.10), 'wood')
        gable(mb, sx0, sy0, sx1, sy1, 0.84, 1.18, tc['roof'], rng)
        # Yan su/kırma çarkı
        mb.cyl((sx0 - 0.04, 0.45, 0.42), (sx0 + 0.04, 0.45, 0.42), 0.30, 0.30, 14, (0.38, 0.24, 0.12), 'wood')

    # Sv.5: Kraliyet Dökümhanesi — içi kor ateşli taş eritme fırını + yüksek taş baca + altın külçeler!
    z_top = 1.65
    if tier >= 5:
        fx, fy = 0.42, -0.58
        battered_base(mb, fx, fy, 0.38, 0.36, 0.0, 0.26, (0.44, 0.41, 0.38))
        mb.box(fx - 0.34, fy - 0.32, 0.24, fx + 0.34, fy + 0.32, 1.10, warm_stone_col(rng, (0.50, 0.47, 0.43), 0.05), 'stone')
        stone_quoins_box(mb, fx, fy, 0.34, 0.32, 0.24, 1.10, rng)
        # Kor ateşli döküm ocağı ağzı
        mb.box(fx - 0.16, fy + 0.30, 0.28, fx + 0.16, fy + 0.36, 0.62, (1.0, 0.46, 0.08), 'lamp')
        if coll is not None:
            add_warm_point_light(coll, 'mine_furnace_l', (fx, fy + 0.50, 0.46), energy=14.0, color=(1.0, 0.45, 0.10))
        # Yüksek taş döküm bacası
        mb.box(fx - 0.16, fy - 0.16, 1.08, fx + 0.16, fy + 0.16, 2.24, warm_stone_col(rng, (0.46, 0.43, 0.40), 0.05), 'rock')
        mb.box(fx - 0.21, fy - 0.21, 2.22, fx + 0.21, fy + 0.21, 2.32, (0.36, 0.34, 0.31), 'rock')
        # Parlayan altın külçe sandıkları
        for kx, ky in ((0.68, 0.24), (0.68, 0.52)):
            crate(mb, kx, ky, 0.11, 0, rng)
            for k in range(3):
                mb.box(kx - 0.07 + k * 0.055, ky - 0.04, 0.22, kx - 0.03 + k * 0.055, ky + 0.04, 0.27, (0.96, 0.76, 0.18), 'gold')
        z_top = 2.38

    # Raylar & altın yüklü vagon
    for sx in (-1, 1):
        a = o + d * 0.04 + s * sx * 0.09
        mb.cyl(a + Vector((0, 0, 0.022)), a + d * 0.92 + Vector((0, 0, 0.022)), 0.013, None, 6, (0.38, 0.37, 0.36), 'metal')
    cart = o + d * 0.62
    mb.obox(cart + Vector((0, 0, 0.18)), d * 0.19, s * 0.15, Vector((0, 0, 0.10)), (0.42, 0.28, 0.14), 'woodh')
    for i in range(16):
        g = cart + d * rng.uniform(-0.13, 0.13) + s * rng.uniform(-0.10, 0.10) + Vector((0, 0, 0.29 + rng.uniform(0, 0.06)))
        mb.rock(g, (0.046, 0.042, 0.038), (1.0, 0.78, 0.20), 'gold', 1, rng)

    lp_m = o + d * 0.14 + s * 0.28 + Vector((0, 0, 0.42))
    lantern(mb, lp_m)
    if coll is not None:
        add_warm_point_light(coll, 'mine_tun_l', lp_m + d * 0.12, energy=7.5)
    flag(mb, (-0.52, -0.52, 0.98 + tier * 0.06), 0.60, tc)
    w = o + d * 0.18
    return {'door': (w.x, w.y, 0.0), 'work': (0.55, -0.2, 0.0), 'top': (0, 0, z_top), 'torches': [(lp_m.x, lp_m.y, lp_m.z)]}


def _camp_cook_tiered(mb, team, rng, tier, coll=None):
    tc = TEAM[team]
    courtyard_pad(mb, 0.98, tier, rng, (0.47, 0.39, 0.28))
    x0, x1, y0, y1 = -0.90, 0.22, -0.90, 0.04
    base_h = 0.14 + 0.03 * (tier - 1)
    battered_base(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5 + 0.03, (y1 - y0) * 0.5 + 0.03, 0.0, base_h, (0.48, 0.45, 0.41))
    h1 = 0.84
    if tier == 2:
        # Sv.2: Genişletilmiş tente/kiremit sundurma + et askısı + fıçılar
        for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            mb.cyl((px, py, base_h), (px, py, h1), 0.045, 0.038, 8, (0.35, 0.21, 0.10), 'wood')
        plank_wall(mb, x0, y0, x1, y0 + 0.05, base_h, h1, rng, 'x')
        gable(mb, x0, y0, x1, y1, h1, h1 + 0.42, tc['roof'], rng, over=0.12)
        z_top = h1 + 0.44
    elif tier <= 4:
        # Sv.3 (Kubbeli taş fırın + kiremitli mutfak) & Sv.4 (Taş duvarlı han mutfağı + çift fırın)
        mb.box(x0, y0, base_h, x1, y1, h1, warm_stone_col(rng, (0.60, 0.56, 0.50), 0.04), 'stone')
        stone_quoins_box(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5, (y1 - y0) * 0.5, base_h, h1, rng)
        if tier == 3:
            timber_frame_wall(mb, ((x0 + x1) * 0.5, y1, 0), (1, 0, 0), (0, 1, 0), x1 - x0, h1 - base_h, base_h)
        gable_ends(mb, x1, y0, y1, h1, h1 + 0.46, (0.86, 0.80, 0.68), mat='plaster', dir_x=1)
        gable_ends(mb, x0, y0, y1, h1, h1 + 0.46, (0.86, 0.80, 0.68), mat='plaster', dir_x=-1)
        gable(mb, x0, y0, x1, y1, h1, h1 + 0.46, tc['roof'], rng, over=0.12)
        # Sıcak ışıklı kubbeli taş ekmek fırını
        mb.sphere((x1 + 0.24, y0 + 0.34, 0.28), 0.28, (1.0, 1.0, 0.85), warm_stone_col(rng, (0.54, 0.51, 0.46), 0.05), 'stone', 12, 8)
        mb.box(x1 + 0.24, y0 + 0.58, 0.14, x1 + 0.40, y0 + 0.66, 0.34, (1.0, 0.52, 0.10), 'lamp')
        z_top = h1 + 0.52
    else:
        # Sv.5: 2 katlı Kraliyet Ziyafet Hanı + büyük taş şömine bacası + sıcak pencereler + dış ziyafet masası!
        mb.box(x0, y0, base_h, x1, y1, h1, warm_stone_col(rng, (0.56, 0.53, 0.47), 0.04), 'stone')
        stone_quoins_box(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5, (y1 - y0) * 0.5, base_h, h1, rng)
        h2 = h1 + 0.58
        mb.box(x0 - 0.04, y0 - 0.04, h1, x1 + 0.04, y1 + 0.04, h2, (0.90, 0.84, 0.72), 'plaster')
        timber_frame_wall(mb, ((x0 + x1) * 0.5, y1 + 0.04, 0), (1, 0, 0), (0, 1, 0), (x1 - x0) + 0.08, 0.58, h1)
        timber_frame_wall(mb, (x1 + 0.04, (y0 + y1) * 0.5, 0), (0, -1, 0), (1, 0, 0), (y1 - y0) + 0.08, 0.58, h1)
        for wx in (x0 + 0.30, x1 - 0.30):
            mb.box(wx - 0.08, y1 + 0.035, h1 + 0.16, wx + 0.08, y1 + 0.068, h1 + 0.42, (1.0, 0.66, 0.22), 'lamp')
        gable_ends(mb, x1 + 0.04, y0 - 0.04, y1 + 0.04, h2, h2 + 0.48, (0.88, 0.82, 0.70), mat='plaster', dir_x=1)
        gable_ends(mb, x0 - 0.04, y0 - 0.04, y1 + 0.04, h2, h2 + 0.48, (0.88, 0.82, 0.70), mat='plaster', dir_x=-1)
        gable(mb, x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, h2, h2 + 0.48, tc['roof'], rng, over=0.12)
        # Dış ziyafet masası + ikili altın ateş çanağı
        mb.box(-0.56, 0.36, 0.34, 0.14, 0.66, 0.40, (0.48, 0.31, 0.16), 'woodh')
        for mx in (-0.42, -0.18, 0.02):
            mb.sphere((mx, 0.50, 0.44), 0.055, (1.2, 0.9, 0.7), (0.76, 0.42, 0.18), 'cloth', 8, 5)
        bp1 = iron_brazier(mb, (-0.72, 0.54, 0.0), scale=0.76)
        bp2 = iron_brazier(mb, (0.68, 0.54, 0.0), scale=0.76)
        if coll is not None:
            add_warm_point_light(coll, 'cook_br1', bp1 + Vector((0, 0, 0.08)), energy=7.0)
            add_warm_point_light(coll, 'cook_br2', bp2 + Vector((0, 0, 0.08)), energy=7.0)
        z_top = h2 + 0.62

    # Taş şömine bacası (seviyeyle uzayan)
    chim_top = 1.56 + (tier - 2) * 0.24
    mb.box(x0 + 0.08, y0 + 0.08, base_h, x0 + 0.34, y0 + 0.34, chim_top, warm_stone_col(rng, (0.54, 0.51, 0.46), 0.05), 'stone')
    mb.box(x0 + 0.04, y0 + 0.04, chim_top, x0 + 0.38, y0 + 0.38, chim_top + 0.07, (0.44, 0.41, 0.38), 'rock')

    # Sıcak kazan / ocak + fıçılar + sancak
    kc = Vector((0.40, 0.36, 0.0))
    fire(mb, kc, rng, 1.15)
    if coll is not None:
        add_warm_point_light(coll, 'cook_fire_l', kc + Vector((0, 0, 0.26)), energy=9.0, color=(1.0, 0.50, 0.12))
    for a in (0.0, 2.09, 4.19):
        p = kc + Vector((math.cos(a) * 0.30, math.sin(a) * 0.30, 0.0))
        mb.cyl(p, kc + Vector((0, 0, 0.72)), 0.020, 0.016, 7, (0.30, 0.18, 0.09), 'wood')
    mb.lathe([(0.0, 0.0), (0.12, 0.01), (0.20, 0.09), (0.21, 0.22), (0.19, 0.25)], kc + Vector((0, 0, 0.16)), 20, (0.15, 0.14, 0.14), 'metal')
    barrel(mb, 0.72, -0.30, rng)
    barrel(mb, 0.72, -0.66, rng)
    banner(mb, x1 + 0.01, -0.34, -0.02, 0.36, 0.80, tc)
    return {'door': (0.1, 0.15, 0.0), 'work': (0.12, 0.12, 0.0), 'smoke': (kc.x, kc.y, 0.72), 'chimney': (x0 + 0.21, y0 + 0.21, chim_top + 0.08), 'top': (0, 0, max(z_top, chim_top)),
            'torches': [(kc.x, kc.y, 0.14)]}


TIERED_CAMPS = [
    ('knight', _camp_knight_tiered),
    ('archer', _camp_archer_tiered),
    ('mine', _camp_mine_tiered),
    ('cook', _camp_cook_tiered),
]

CAMPS = [('knight', camp_knight), ('archer', camp_archer), ('mine', camp_mine), ('cook', camp_cook), ('scout', camp_scout)]

def render_camps(man):
    man.setdefault('sprites', {})
    out = dict(man.get('camps', {}))
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = set(only[0]) if only else None
    import time as _ctime
    for kind, builder in CAMPS:
        entry = dict(out.get(kind, {}))
        for team in ('red', 'blue'):
            name = f'c_{kind}_{team}'
            if pick and name not in pick:
                continue
            path = os.path.join(OUT, 'sprites', name + '.png')
            sig = f'camp_v2:{QUALITY}:{name}'
            if not pick and 'checkpoint_skip' in globals() and checkpoint_skip(name, sig, path) and name in man['sprites']:
                print(f'[RESUME SKIP] {name}.png ({QUALITY})')
                entry[team] = name
                continue
            t0 = _ctime.time()
            coll = new_coll(name)
            mb = MB()
            meta = builder(mb, team, random.Random(17))
            mb.build(name, coll, bevel=0.006)
            info = render_view(path, [coll], (0, 0, 0), k=2.0, pad=14, emit_normal=True)
            info['file'] = rel(path)
            man['sprites'][name] = info
            drop_coll(coll)
            if 'checkpoint_record' in globals():
                checkpoint_record(name, sig, info['w'], info['h'], sc.cycles.samples, _ctime.time() - t0, path)
            entry[team] = name
            for k2, p in meta.items():
                if k2 == 'torches':
                    entry['torches'] = [screen_off(tp, (0, 0, 0)) for tp in p]
                else:
                    entry[k2] = screen_off(p, (0, 0, 0))
                    entry[k2 + '_g'] = [round(p[0], 3), round(p[1], 3)]
        out[kind] = entry

    # Sv.2..Sv.5 tam evrim kademeleri (yalnızca blue tabanlı -> TeamColorShader tüm krallıklara uygular + _n.webp kar/normal haritalı!)
    for kind, tbuilder in TIERED_CAMPS:
        entry = dict(out.get(kind, {}))
        for tier in (2, 3, 4, 5):
            name = f'c_{kind}_blue_lv{tier}'
            if pick and name not in pick:
                continue
            path = os.path.join(OUT, 'sprites', name + '.png')
            sig = f'camp_lv_v3:{QUALITY}:{name}'
            if not pick and 'checkpoint_skip' in globals() and checkpoint_skip(name, sig, path) and name in man['sprites']:
                print(f'[RESUME SKIP] {name}.png ({QUALITY})')
                continue
            t0 = _ctime.time()
            coll = new_coll(name)
            mb = MB()
            tbuilder(mb, 'blue', random.Random(17 + tier * 7), tier, coll=coll)
            mb.build(name, coll, bevel=0.006)
            info = render_view(path, [coll], (0, 0, 0), k=2.0, pad=14, emit_normal=True)
            info['file'] = rel(path)
            man['sprites'][name] = info
            drop_coll(coll)
            if 'checkpoint_record' in globals():
                checkpoint_record(name, sig, info['w'], info['h'], sc.cycles.samples, _ctime.time() - t0, path)
        out[kind] = entry
    man['camps'] = out
