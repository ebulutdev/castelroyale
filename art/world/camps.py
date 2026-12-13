# Kule İttifakı — KAMPLAR (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
# Kamera +gx,+gy tarafından bakar: yapılar arkaya (−x,−y), açık avlu öne yerleşir.

def gable(mb, x0, y0, x1, y1, z0, z1, color, mat='tile', over=0.08):
    """x boyunca mahyalı beşik çatı (iki eğim + uçlarda üçgen alın)."""
    ym = (y0 + y1) / 2
    a0, a1 = x0 - over, x1 + over
    for ya, yb in ((y0 - over, ym), (y1 + over, ym)):
        zs = z0 - over * (z1 - z0) / (ym - y0)
        mb.add([(a0, ya, zs), (a1, ya, zs), (a1, yb, z1), (a0, yb, z1)], [(0, 1, 2, 3), (3, 2, 1, 0)], color, mat)
    mb.cyl((a0, ym, z1 + 0.01), (a1, ym, z1 + 0.01), 0.035, None, 8, (color[0] * 0.7, color[1] * 0.7, color[2] * 0.7), mat)

def gable_ends(mb, x, y0, y1, z0, z1, color, mat='woodh'):
    ym = (y0 + y1) / 2
    mb.add([(x, y0, z0), (x, y1, z0), (x, ym, z1)], [(0, 1, 2), (2, 1, 0)], color, mat)

def plank_wall(mb, x0, y0, x1, y1, z0, z1, rng, axis='x', col=(0.48, 0.31, 0.16)):
    """Dikey tahtalardan duvar (axis: duvarın uzandığı eksen)."""
    L = (x1 - x0) if axis == 'x' else (y1 - y0)
    n = max(2, int(L / 0.11))
    for i in range(n):
        t0 = i / n * L
        t1 = (i + 1) / n * L - 0.008
        c = jit(col, rng, 0.12)
        h = z1 + rng.uniform(-0.015, 0.015)
        if axis == 'x':
            mb.box(x0 + t0, y0, z0, x0 + t1, y1, h, c, 'wood')
        else:
            mb.box(x0, y0 + t0, z0, x1, y0 + t1, h, c, 'wood')

def hay_bale(mb, x, y, rng, z=0.0, rot=0.0):
    c = Vector((x, y, z + 0.11))
    ax = Vector((math.cos(rot), math.sin(rot), 0)) * 0.19
    ay = Vector((-math.sin(rot), math.cos(rot), 0)) * 0.13
    mb.obox(c, ax, ay, Vector((0, 0, 0.11)), jit((0.86, 0.68, 0.3), rng, 0.08), 'cloth')
    for s in (-0.5, 0.5):
        mb.obox(c + ax * s, ax * 0.03, ay * 1.03, Vector((0, 0, 0.113)), (0.5, 0.32, 0.14), 'cloth')
    for i in range(10):
        p = c + ax * rng.uniform(-1, 1) + ay * rng.uniform(-1, 1) + Vector((0, 0, 0.11))
        mb.cyl(p, p + Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), 0.03)), 0.004, None, 3, (0.9, 0.75, 0.35), 'cloth', caps=False)

def lantern(mb, p):
    p = Vector(p)
    mb.box(p.x - 0.035, p.y - 0.035, p.z, p.x + 0.035, p.y + 0.035, p.z + 0.09, (0.12, 0.1, 0.08), 'metal')
    mb.sphere(p + Vector((0, 0, 0.045)), 0.03, (1, 1, 1.2), (1.0, 0.7, 0.3), 'lamp', 8, 5)

def fire(mb, c, rng, s=1.0):
    c = Vector(c)
    for i in range(5):
        a = i / 5 * 6.28
        mb.cyl(c + Vector((math.cos(a) * 0.14 * s, math.sin(a) * 0.14 * s, 0.02)), c + Vector((-math.cos(a) * 0.05 * s, -math.sin(a) * 0.05 * s, 0.06 * s)),
               0.025 * s, None, 6, (0.3, 0.18, 0.09), 'wood')
    for i in range(6):
        o = Vector((rng.uniform(-0.05, 0.05) * s, rng.uniform(-0.05, 0.05) * s, 0.04 * s))
        h = rng.uniform(0.1, 0.2) * s
        mb.cyl(c + o, c + o + Vector((0, 0, h)), 0.04 * s, 0.002, 7, (1.0, 0.45 + rng.uniform(0, 0.3), 0.08), 'lamp', caps=False)
    for i in range(7):
        a = i / 7 * 6.28
        mb.rock(c + Vector((math.cos(a) * 0.2 * s, math.sin(a) * 0.2 * s, 0.02)), (0.05 * s, 0.05 * s, 0.035 * s), (0.42, 0.4, 0.37), 'rock', 1, rng)

def ground_pad(mb, r, color=(0.45, 0.36, 0.24), rng=None):
    mb.lathe([(0.0, 0.0), (r * 0.98, 0.0), (r, -0.01)], (0, 0, 0.005), 28, color, 'rock', smooth=False)

# ---------------------------------------------------------------- at ahırı (şövalye kampı)
def camp_knight(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.95, (0.44, 0.36, 0.25))
    # Ahır: arka sol (x −0.9..0.25, y −0.9..−0.15)
    x0, x1, y0, y1 = -0.9, 0.3, -0.92, -0.12
    mb.box(x0 - 0.03, y0 - 0.03, 0.0, x1 + 0.03, y1 + 0.03, 0.12, (0.5, 0.48, 0.44), 'stone')
    plank_wall(mb, x0, y1 - 0.05, x1, y1, 0.12, 0.72, rng, 'x')
    plank_wall(mb, x1 - 0.05, y0, x1, y1, 0.12, 0.72, rng, 'y')
    plank_wall(mb, x0, y0, x1, y0 + 0.05, 0.12, 0.72, rng, 'x')
    plank_wall(mb, x0, y0, x0 + 0.05, y1, 0.12, 0.72, rng, 'y')
    for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        mb.box(px - 0.04, py - 0.04, 0.1, px + 0.04, py + 0.04, 0.76, (0.3, 0.19, 0.1), 'wood')
    gable_ends(mb, x1 + 0.001, y0, y1, 0.72, 1.12, (0.45, 0.29, 0.15))
    gable_ends(mb, x0 - 0.001, y0, y1, 0.72, 1.12, (0.45, 0.29, 0.15))
    gable(mb, x0, y0, x1, y1, 0.72, 1.12, tc['roof'])
    # Büyük kapı (ön yüz, +y)
    mb.box(-0.55, y1, 0.12, -0.15, y1 + 0.012, 0.6, (0.06, 0.04, 0.03), 'plain')
    for sx in (-0.55, -0.35):
        mb.box(sx, y1 + 0.012, 0.12, sx + 0.19, y1 + 0.03, 0.6, (0.55, 0.36, 0.18), 'woodh')
        mb.beam((sx + 0.01, y1 + 0.032, 0.14), (sx + 0.18, y1 + 0.032, 0.58), 0.04, 0.01, (0, 1, 0), (0.36, 0.22, 0.1), 'wood')
    # Saman deliği ve at kafası tabelası
    mb.box(x1 + 0.001, -0.62, 0.82, x1 + 0.012, -0.42, 0.98, (0.06, 0.04, 0.03), 'plain')
    mb.sphere((x1 + 0.03, -0.52, 0.86), 0.05, (0.5, 1.4, 0.9), (0.9, 0.72, 0.35), 'cloth', 8, 5)
    mb.cyl((x1 + 0.02, -0.25, 0.66), (x1 + 0.2, -0.25, 0.66), 0.012, None, 6, (0.3, 0.2, 0.1), 'wood')
    mb.box(x1 + 0.12, -0.33, 0.44, x1 + 0.14, -0.17, 0.62, tc['paint'], 'woodh')
    mb.sphere((x1 + 0.145, -0.25, 0.53), 0.04, (0.4, 1, 1), (0.85, 0.66, 0.25), 'gold', 8, 5)
    # Çit ile çevrili avlu (ön sağ)
    posts = [(0.45, -0.85), (0.9, -0.85), (0.9, -0.3), (0.9, 0.25), (0.9, 0.85), (0.35, 0.85), (-0.2, 0.85), (-0.75, 0.85)]
    for (px, py) in posts:
        mb.cyl((px, py, 0.0), (px, py, 0.42), 0.03, 0.026, 7, jit((0.4, 0.26, 0.13), rng, 0.1), 'wood')
    for a, b in zip(posts, posts[1:]):
        for z in (0.2, 0.36):
            mb.cyl((a[0], a[1], z), (b[0], b[1], z), 0.018, None, 6, (0.45, 0.3, 0.15), 'woodh')
    # Saman balyaları, su yalağı, mızrak askısı
    hay_bale(mb, 0.55, -0.55, rng, 0, 0.2)
    hay_bale(mb, 0.6, -0.55, rng, 0.22, -0.1)
    hay_bale(mb, -0.75, 0.2, rng, 0, 1.4)
    mb.box(0.25, 0.45, 0.0, 0.7, 0.62, 0.16, (0.4, 0.26, 0.13), 'woodh')
    mb.box(0.28, 0.48, 0.12, 0.67, 0.59, 0.145, (0.05, 0.12, 0.16), 'water')
    for i in range(4):
        x = -0.55 + i * 0.13
        mb.cyl((x, 0.55, 0.0), (x + 0.03, 0.62, 1.15), 0.012, None, 6, (0.5, 0.36, 0.2), 'wood')
        mb.cyl((x + 0.03, 0.62, 1.15), (x + 0.032, 0.622, 1.27), 0.02, 0.0, 6, (0.75, 0.76, 0.8), 'metal')
        mb.add([(x + 0.03, 0.62, 1.12), (x + 0.03, 0.62, 0.98), (x + 0.03, 0.75, 1.03)], [(0, 1, 2), (2, 1, 0)], tc['cloth'], 'cloth')
    mb.box(-0.62, 0.52, 0.32, -0.1, 0.56, 0.36, (0.36, 0.22, 0.1), 'woodh')
    lantern(mb, (x1 + 0.02, y1 + 0.02, 0.62))
    flag(mb, (x0 + 0.05, y0 + 0.05, 1.05), 0.6, tc)
    return {'door': (-0.35, 0.1, 0.0), 'top': (0, 0, 1.6)}

# ---------------------------------------------------------------- okçu kampı
def target(mb, c, rng):
    c = Vector(c)
    n = Vector((1, 1, 0.15)).normalized()
    for sx in (-1, 1):
        s = Vector((1, -1, 0)).normalized() * sx * 0.15
        mb.cyl(c + s - n * 0.12 - Vector((0, 0, 0.42)), c + s, 0.018, None, 6, (0.38, 0.24, 0.12), 'wood')
    mb.cyl(c - n * 0.15 - Vector((0, 0, 0.42)), c - n * 0.03, 0.018, None, 6, (0.38, 0.24, 0.12), 'wood')
    mb.cyl(c - n * 0.04, c, 0.2, None, 20, (0.86, 0.7, 0.36), 'cloth')
    for r, col in ((0.17, (0.92, 0.9, 0.84)), (0.12, (0.75, 0.12, 0.08)), (0.07, (0.92, 0.9, 0.84)), (0.035, (0.95, 0.75, 0.15))):
        mb.cyl(c + n * 0.002, c + n * 0.006, r, None, 20, col, 'cloth')
    for i in range(3):
        o = Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08)))
        mb.cyl(c + o, c + o + n * 0.2, 0.005, None, 4, (0.55, 0.42, 0.25), 'wood')

def camp_archer(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.95, (0.5, 0.42, 0.28))
    # Çadır: arka sol, çizgili kanvas
    c = Vector((-0.42, -0.42, 0))
    n = 8
    r = 0.55
    top = c + Vector((0, 0, 1.15))
    for i in range(n):
        a0 = (i + 0.5) / n * 6.28
        a1 = (i + 1.5) / n * 6.28
        p0 = c + Vector((math.cos(a0) * r, math.sin(a0) * r, 0.0))
        p1 = c + Vector((math.cos(a1) * r, math.sin(a1) * r, 0.0))
        q0 = c + Vector((math.cos(a0) * r * 0.95, math.sin(a0) * r * 0.95, 0.42))
        q1 = c + Vector((math.cos(a1) * r * 0.95, math.sin(a1) * r * 0.95, 0.42))
        col = tc['cloth'] if i % 2 else (0.88, 0.84, 0.74)
        mb.add([p0, p1, q1, q0], [(0, 1, 2, 3), (3, 2, 1, 0)], col, 'cloth')
        mb.add([q0, q1, top], [(0, 1, 2), (2, 1, 0)], col, 'cloth')
    # çadır kapısı (öne bakan açık kanat)
    d = Vector((1, 1, 0)).normalized()
    s = Vector((1, -1, 0)).normalized()
    e = c + d * r * 0.97
    mb.add([e - s * 0.14, e + s * 0.14, e + s * 0.02 + Vector((0, 0, 0.5)), e - s * 0.02 + Vector((0, 0, 0.5))], [(0, 1, 2, 3)], (0.05, 0.04, 0.03), 'plain')
    mb.add([e + s * 0.14, e + s * 0.02 + Vector((0, 0, 0.5)), e + s * 0.3 + d * 0.12 + Vector((0, 0, 0.05))], [(0, 1, 2), (2, 1, 0)], (0.88, 0.84, 0.74), 'cloth')
    mb.cyl(top, top + Vector((0, 0, 0.25)), 0.015, None, 6, (0.35, 0.24, 0.12), 'wood')
    mb.add([top + Vector((0, 0, 0.25)), top + Vector((-0.12, 0.12, 0.2)), top + Vector((0, 0, 0.14))], [(0, 1, 2), (2, 1, 0)], tc['cloth'], 'cloth')
    # Hedefler
    target(mb, (0.62, -0.55, 0.45), rng)
    target(mb, (-0.55, 0.62, 0.45), rng)
    # Yay askısı ve ok fıçısı
    for sx in (0.0, 0.5):
        mb.cyl((0.05 + sx, 0.05 - sx * 0.2, 0), (0.05 + sx, 0.05 - sx * 0.2, 0.62), 0.022, None, 7, (0.38, 0.24, 0.12), 'wood')
    mb.cyl((0.05, 0.05, 0.58), (0.55, -0.05, 0.58), 0.018, None, 6, (0.42, 0.27, 0.13), 'woodh')
    for i in range(3):
        bx = 0.15 + i * 0.13
        by = 0.05 - (bx - 0.05) * 0.2
        pts = [Vector((bx + math.sin(math.radians(a)) * 0.03, by + 0.03, 0.58 - 0.03 - (1 - math.cos(math.radians(a))) * 0.0 - (a + 60) / 120 * 0.4)) for a in range(-60, 61, 20)]
        for a, b in zip(pts, pts[1:]):
            mb.cyl(a, b, 0.009, None, 5, (0.4, 0.22, 0.09), 'wood')
        mb.cyl(pts[0], pts[-1], 0.0025, None, 3, (0.85, 0.82, 0.7), 'cloth')
    barrel(mb, 0.45, 0.42, rng)
    for i in range(9):
        o = Vector((0.45 + rng.uniform(-0.09, 0.09), 0.42 + rng.uniform(-0.09, 0.09), 0.4))
        mb.cyl(o, o + Vector((rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0.3)), 0.006, None, 4, (0.55, 0.42, 0.25), 'wood')
        mb.cyl(o + Vector((0, 0, 0.24)), o + Vector((0, 0, 0.31)), 0.018, 0.004, 4, (0.95, 0.95, 0.92), 'cloth')
    crate(mb, 0.72, 0.2, 0.1, 0, rng)
    flag(mb, (0.25, -0.8, 0.0), 1.1, tc)
    return {'door': (0.0, 0.0, 0.0), 'top': (0, 0, 1.5)}

# ---------------------------------------------------------------- maden ocağı (kazıcı kampı)
def camp_mine(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.95, (0.42, 0.38, 0.33))
    # Kayalık tepe (arka)
    for i in range(16):
        a = rng.uniform(math.pi * 0.95, math.pi * 1.75)
        d = rng.uniform(0.25, 0.8)
        p = Vector((math.cos(a) * d - 0.15, math.sin(a) * d - 0.15, 0.0))
        s = rng.uniform(0.2, 0.36)
        mb.rock(p + Vector((0, 0, s * 0.5)), (s, s * rng.uniform(0.8, 1.1), s * rng.uniform(0.8, 1.2)), jit((0.5, 0.47, 0.43), rng, 0.1), 'rock', 2, rng)
    mb.rock((-0.5, -0.5, 0.35), (0.55, 0.5, 0.6), (0.46, 0.43, 0.4), 'rock', 2, rng)
    # Altın damarları
    for i in range(10):
        p = Vector((-0.5 + rng.uniform(-0.3, 0.3), -0.5 + rng.uniform(-0.3, 0.3), 0.0))
        dv = Vector((1, 1, 0)).normalized()
        q = p + dv * 0.5
        mb.sphere((q.x, q.y, rng.uniform(0.25, 0.8)), 0.035, (1, 1, 0.7), (1.0, 0.78, 0.25), 'gold', 6, 4)
    # Ahşap tünel girişi (öne bakan)
    d = Vector((1, 1, 0)).normalized()
    s = Vector((1, -1, 0)).normalized()
    o = Vector((-0.22, -0.22, 0.0))
    mb.prism([(-0.2, 0.0), (0.2, 0.0), (0.2, 0.42), (0.0, 0.52), (-0.2, 0.42)], o + d * 0.02, s, Vector((0, 0, 1)), d, 0.0, 0.01, (0.02, 0.02, 0.02), 'plain')
    for sx in (-1, 1):
        b = o + d * 0.05 + s * sx * 0.23
        mb.box(b.x - 0.04, b.y - 0.04, 0.0, b.x + 0.04, b.y + 0.04, 0.5, (0.36, 0.22, 0.11), 'wood')
    l, r_ = o + d * 0.05 - s * 0.3 + Vector((0, 0, 0.52)), o + d * 0.05 + s * 0.3 + Vector((0, 0, 0.52))
    mb.cyl(l, r_, 0.045, None, 8, (0.4, 0.25, 0.12), 'woodh')
    lantern(mb, o + d * 0.1 + s * 0.23 + Vector((0, 0, 0.38)))
    # Raylar ve vagon
    for sx in (-1, 1):
        a = o + d * 0.05 + s * sx * 0.08
        mb.cyl(a + Vector((0, 0, 0.02)), a + d * 0.9 + Vector((0, 0, 0.02)), 0.012, None, 6, (0.35, 0.35, 0.37), 'metal')
    for i in range(7):
        a = o + d * (0.08 + i * 0.13)
        mb.obox(a + Vector((0, 0, 0.008)), s * 0.14, d * 0.03, Vector((0, 0, 0.012)), (0.36, 0.24, 0.13), 'woodh')
    cart = o + d * 0.62
    mb.obox(cart + Vector((0, 0, 0.17)), d * 0.17, s * 0.13, Vector((0, 0, 0.09)), (0.4, 0.27, 0.14), 'woodh')
    for sd in (-1, 1):
        for sx in (-1, 1):
            w = cart + d * sd * 0.11 + s * sx * 0.14 + Vector((0, 0, 0.06))
            mb.cyl(w - s * sx * 0.015, w + s * sx * 0.015, 0.055, None, 12, (0.2, 0.2, 0.22), 'metal')
    for i in range(14):
        g = cart + d * rng.uniform(-0.13, 0.13) + s * rng.uniform(-0.1, 0.1) + Vector((0, 0, 0.27 + rng.uniform(0, 0.05)))
        if i % 3 == 0:
            mb.rock(g, (0.045, 0.045, 0.04), (0.45, 0.42, 0.4), 'rock', 1, rng)
        else:
            mb.rock(g, (0.04, 0.04, 0.035), (1.0, 0.76, 0.22), 'gold', 1, rng)
    # Cevher yığını ve kazma
    for i in range(12):
        p = Vector((0.55 + rng.uniform(-0.15, 0.15), -0.2 + rng.uniform(-0.15, 0.15), 0.03))
        gold = rng.random() < 0.45
        mb.rock(p, (0.06, 0.06, 0.05), (1.0, 0.76, 0.22) if gold else (0.5, 0.47, 0.43), 'gold' if gold else 'rock', 1, rng)
    hp = Vector((0.4, 0.45, 0.0))
    mb.cyl(hp, hp + Vector((0.05, -0.1, 0.5)), 0.015, None, 6, (0.45, 0.3, 0.15), 'wood')
    hd = hp + Vector((0.05, -0.1, 0.5))
    mb.cyl(hd - Vector((0.16, 0.0, 0.03)), hd + Vector((0.16, 0.0, -0.03)), 0.018, 0.004, 6, (0.4, 0.4, 0.42), 'metal')
    crate(mb, 0.7, 0.4, 0.09, 0, rng)
    for i in range(5):
        mb.sphere((0.7 + rng.uniform(-0.05, 0.05), 0.4 + rng.uniform(-0.05, 0.05), 0.2), 0.03, (1, 1, 0.6), (1.0, 0.8, 0.25), 'gold', 6, 4)
    flag(mb, (-0.55, -0.55, 0.85), 0.55, tc)
    w = o + d * 0.18
    return {'door': (w.x, w.y, 0.0), 'work': (0.55, -0.2, 0.0), 'top': (0, 0, 1.4)}

# ---------------------------------------------------------------- aşçı kampı
def camp_cook(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.95, (0.46, 0.38, 0.27))
    # Açık sundurma: 4 direk + çatı (arka)
    x0, x1, y0, y1 = -0.85, 0.15, -0.85, 0.05
    for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        mb.cyl((px, py, 0.0), (px, py, 0.82), 0.04, 0.035, 8, jit((0.38, 0.24, 0.12), rng, 0.1), 'wood')
    mb.box(x0, y0 - 0.02, 0.78, x1, y0 + 0.02, 0.84, (0.36, 0.22, 0.1), 'woodh')
    mb.box(x0, y1 - 0.02, 0.78, x1, y1 + 0.02, 0.84, (0.36, 0.22, 0.1), 'woodh')
    gable(mb, x0, y0, x1, y1, 0.84, 1.18, tc['roof'], over=0.12)
    gable_ends(mb, x0, y0, y1, 0.84, 1.18, (0.45, 0.29, 0.15))
    # Arka duvar: taş ocak
    mb.box(x0 + 0.05, y0 + 0.05, 0.0, x0 + 0.35, y1 - 0.05, 0.55, (0.55, 0.52, 0.48), 'stone')
    mb.box(x0 + 0.1, -0.6, 0.55, x0 + 0.28, -0.42, 1.35, (0.55, 0.52, 0.48), 'stone')
    mb.box(x0 + 0.34, -0.55, 0.12, x0 + 0.352, -0.25, 0.35, (0.08, 0.05, 0.03), 'plain')
    mb.sphere((x0 + 0.34, -0.4, 0.2), 0.06, (0.3, 1.6, 0.9), (1.0, 0.5, 0.1), 'lamp', 8, 5)
    # Masa: ekmek, et, sebze
    mb.box(-0.45, -0.75, 0.38, 0.05, -0.45, 0.43, (0.5, 0.33, 0.17), 'woodh')
    for (px, py) in ((-0.42, -0.72), (0.02, -0.72), (0.02, -0.48), (-0.42, -0.48)):
        mb.box(px - 0.02, py - 0.02, 0.0, px + 0.02, py + 0.02, 0.38, (0.36, 0.22, 0.1), 'wood')
    for i in range(3):
        mb.sphere((-0.35 + i * 0.1, -0.62, 0.47), 0.05, (1.4, 0.8, 0.6), (0.78, 0.5, 0.22), 'cloth', 10, 6)
    mb.sphere((-0.05, -0.55, 0.48), 0.06, (1.2, 0.9, 0.8), (0.65, 0.25, 0.18), 'skin', 10, 6)
    mb.cyl((-0.05, -0.47, 0.48), (-0.05, -0.4, 0.5), 0.012, None, 6, (0.95, 0.92, 0.85), 'plain')
    for i in range(4):
        mb.sphere((-0.2 + i * 0.06, -0.52, 0.46), 0.025, (1, 1, 1), [(0.9, 0.4, 0.1), (0.3, 0.6, 0.15), (0.85, 0.15, 0.1), (0.95, 0.75, 0.2)][i], 'skin', 8, 5)
    # Büyük kazan ve ateş (öne, avluda)
    kc = Vector((0.35, 0.35, 0.0))
    fire(mb, kc, rng, 1.3)
    for a in (0.0, 2.09, 4.19):
        p = kc + Vector((math.cos(a) * 0.32, math.sin(a) * 0.32, 0.0))
        mb.cyl(p, kc + Vector((0, 0, 0.75)), 0.02, None, 6, (0.32, 0.2, 0.1), 'wood')
    mb.cyl(kc + Vector((0, 0, 0.75)), kc + Vector((0, 0, 0.48)), 0.006, None, 4, (0.2, 0.2, 0.2), 'metal')
    mb.lathe([(0.0, 0.0), (0.12, 0.01), (0.2, 0.08), (0.22, 0.18), (0.2, 0.25), (0.21, 0.26)], kc + Vector((0, 0, 0.16)), 22, (0.16, 0.15, 0.15), 'metal')
    mb.lathe([(0.0, 0.0), (0.195, 0.0)], kc + Vector((0, 0, 0.39)), 22, (0.72, 0.45, 0.18), 'water', smooth=False)
    for i in range(5):
        mb.sphere(kc + Vector((rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0.4)), 0.025, (1, 1, 0.6), (0.85, 0.35, 0.15), 'skin', 6, 4)
    mb.cyl(kc + Vector((0.05, -0.05, 0.38)), kc + Vector((0.18, -0.12, 0.72)), 0.01, None, 5, (0.45, 0.3, 0.15), 'wood')
    # Fıçılar, çuvallar, sepet
    barrel(mb, 0.7, -0.35, rng)
    barrel(mb, 0.72, -0.72, rng)
    for i, (px, py) in enumerate(((-0.7, 0.45), (-0.5, 0.6), (-0.62, 0.62))):
        mb.lathe([(0.0, 0.0), (0.12, 0.0), (0.14, 0.1), (0.12, 0.22), (0.05, 0.27), (0.07, 0.31), (0.0, 0.32)], (px, py, 0), 12, jit((0.8, 0.7, 0.5), rng, 0.08), 'cloth')
    mb.lathe([(0.0, 0.0), (0.13, 0.0), (0.16, 0.13)], (0.05, 0.75, 0), 14, (0.6, 0.45, 0.25), 'wood', cap_bottom=True)
    for i in range(6):
        mb.sphere((0.05 + rng.uniform(-0.08, 0.08), 0.75 + rng.uniform(-0.08, 0.08), 0.15), 0.04, (1, 1, 1), (0.85, 0.15, 0.1) if i % 2 else (0.95, 0.65, 0.1), 'skin', 8, 5)
    banner(mb, x1 + 0.001, -0.3, -0.05, 0.4, 0.8, tc)
    return {'door': (0.1, 0.15, 0.0), 'work': (0.12, 0.12, 0.0), 'smoke': (kc.x, kc.y, 0.7), 'chimney': (x0 + 0.19, -0.51, 1.38), 'top': (0, 0, 1.5)}

# ---------------------------------------------------------------- gözcü kampı (izci: bulutları açar)
def camp_scout(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.95, (0.45, 0.4, 0.3))
    # Yüksek gözetleme kulesi (arka): 4 eğik direk, çapraz destekler, platform, sivri çatı
    c = Vector((-0.3, -0.3, 0.0))
    H = 2.05
    legs = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b0 = c + Vector((sx * 0.36, sy * 0.36, -0.03))
        b1 = c + Vector((sx * 0.25, sy * 0.25, H))
        legs.append((b0, b1))
        mb.cyl(b0, b1, 0.045, 0.038, 9, jit((0.36, 0.22, 0.12), rng, 0.1), 'wood')
    for i in range(4):
        (a0, a1), (b0, b1) = legs[i], legs[(i + 1) % 4]
        for t0, t1 in ((0.08, 0.5), (0.5, 0.92)):
            p0 = a0.lerp(a1, t0)
            p1 = b0.lerp(b1, t1)
            mb.cyl(p0, p1, 0.018, None, 6, (0.32, 0.2, 0.1), 'woodh')
        mb.cyl(a0.lerp(a1, 0.5), b0.lerp(b1, 0.5), 0.02, None, 6, (0.34, 0.21, 0.1), 'woodh')
    pr = 0.42
    mb.box(c.x - pr, c.y - pr, H, c.x + pr, c.y + pr, H + 0.07, (0.45, 0.3, 0.16), 'woodh')
    for i in range(6):
        t = -pr + (i + 0.5) * 2 * pr / 6
        mb.box(c.x + t - pr / 6 + 0.008, c.y - pr - 0.01, H + 0.07, c.x + t + pr / 6 - 0.008, c.y + pr + 0.01, H + 0.09, jit((0.5, 0.34, 0.18), rng, 0.12), 'woodh')
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = c + Vector((sx * (pr - 0.03), sy * (pr - 0.03), H + 0.09))
        mb.cyl(p, p + Vector((0, 0, 0.62)), 0.022, None, 6, (0.36, 0.23, 0.12), 'wood')
    rc = [c + Vector((sx * (pr - 0.03), sy * (pr - 0.03), H + 0.36)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        mb.cyl(rc[i], rc[(i + 1) % 4], 0.02, None, 6, (0.4, 0.26, 0.13), 'woodh')
    # çatı: platformun üstünde, direklere oturan sivri çatı (takım rengi)
    z0 = H + 0.71
    roof = [c + Vector((sx * 0.52, sy * 0.52, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    ap = c + Vector((0, 0, z0 + 0.48))
    for i in range(4):
        mb.add([roof[i], roof[(i + 1) % 4], ap], [(0, 1, 2), (2, 1, 0)], tc['roof'], 'tile')
    flag(mb, ap, 0.45, tc)
    # nöbetçi: platformda, nehre (öne) bakar, elinde dürbün
    archer(mb, c + Vector((0.08, 0.08, H + 0.09)), tc, rng)
    eye = c + Vector((0.16, 0.16, H + 0.62))
    d = Vector((1, 1, 0.12)).normalized()
    mb.cyl(eye, eye + d * 0.16, 0.022, 0.026, 10, (0.75, 0.56, 0.2), 'gold')
    mb.cyl(eye + d * 0.16, eye + d * 0.3, 0.03, 0.032, 10, (0.6, 0.4, 0.15), 'gold')
    # merdiven (ön yüz)
    s = Vector((1, -1, 0)).normalized()
    f0 = c + Vector((0.42, 0.42, 0.0))
    f1 = c + Vector((0.28, 0.28, H))
    for sx in (-1, 1):
        mb.cyl(f0 + s * sx * 0.13, f1 + s * sx * 0.13, 0.016, None, 6, (0.42, 0.28, 0.14), 'wood')
    for i in range(1, 11):
        p = f0.lerp(f1, i / 11)
        mb.cyl(p - s * 0.13, p + s * 0.13, 0.012, None, 5, (0.46, 0.31, 0.16), 'woodh')
    # harita masası: üstünde açık harita ve taşlar
    mb.box(0.25, -0.62, 0.36, 0.75, -0.22, 0.41, (0.48, 0.31, 0.16), 'woodh')
    for (px, py) in ((0.28, -0.6), (0.72, -0.6), (0.72, -0.24), (0.28, -0.24)):
        mb.box(px - 0.02, py - 0.02, 0.0, px + 0.02, py + 0.02, 0.36, (0.36, 0.22, 0.1), 'wood')
    mb.add([Vector((0.3, -0.58, 0.412)), Vector((0.7, -0.58, 0.412)), Vector((0.7, -0.27, 0.412)), Vector((0.3, -0.27, 0.412))], [(0, 1, 2, 3)], (0.86, 0.78, 0.58), 'cloth')
    for i in range(4):
        mb.sphere((0.36 + rng.uniform(0, 0.3), -0.52 + rng.uniform(0, 0.2), 0.425), 0.018, (1, 1, 0.7), tc['cloth'] if i % 2 else (0.2, 0.2, 0.22), 'plain', 6, 4)
    # işaret ateşi (mangal)
    bc = Vector((-0.55, 0.5, 0.0))
    for a in (0.0, 2.09, 4.19):
        mb.cyl(bc + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0.0)), bc + Vector((0, 0, 0.32)), 0.014, None, 5, (0.2, 0.2, 0.21), 'metal')
    mb.lathe([(0.0, 0.0), (0.1, 0.01), (0.16, 0.08), (0.17, 0.1)], bc + Vector((0, 0, 0.3)), 16, (0.18, 0.17, 0.17), 'metal')
    fire(mb, bc + Vector((0, 0, 0.36)), rng, 0.7)
    crate(mb, 0.55, 0.45, 0.1, 0, rng)
    barrel(mb, 0.25, 0.68, rng)
    return {'door': (0.5, 0.5, 0.0), 'eye': (eye.x, eye.y, eye.z), 'smoke': (bc.x, bc.y, 0.6), 'top': (0, 0, 3.4)}

CAMPS = [('knight', camp_knight), ('archer', camp_archer), ('mine', camp_mine), ('cook', camp_cook), ('scout', camp_scout)]

def render_camps(man):
    man.setdefault('sprites', {})
    out = {}
    for kind, builder in CAMPS:
        entry = {}
        for team in ('red', 'blue'):
            name = f'c_{kind}_{team}'
            coll = new_coll(name)
            mb = MB()
            meta = builder(mb, team, random.Random(17))
            mb.build(name, coll, bevel=0.006)
            path = os.path.join(OUT, 'sprites', name + '.png')
            info = render_view(path, [coll], (0, 0, 0), k=2.0)
            info['file'] = rel(path)
            man['sprites'][name] = info
            drop_coll(coll)
            entry[team] = name
            for k2, p in meta.items():
                entry[k2] = screen_off(p, (0, 0, 0))
                entry[k2 + '_g'] = [round(p[0], 3), round(p[1], 3)]
        out[kind] = entry
    man['camps'] = out

