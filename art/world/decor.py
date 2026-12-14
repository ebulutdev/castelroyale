# Kule İttifakı — DEKOR (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
WALLC = (0.62, 0.60, 0.56)

def palisade(mb, a, b, rng):
    a, b = Vector((*a, 0)), Vector((*b, 0))
    L = (b - a).length
    n = max(2, int(round(L / 0.2)))
    d = (b - a).normalized()
    side = Vector((d.y, -d.x, 0))
    if side.x + side.y > 0:
        side = -side            # raylar kameradan uzak tarafta
    for i in range(n + 1):
        p = a + (b - a) * (i / n)
        h = rng.uniform(0.85, 1.08)
        r = rng.uniform(0.075, 0.095)
        tilt = Vector((rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 1)).normalized()
        top = p + tilt * h
        c = jit((0.36, 0.22, 0.12), rng, 0.15)
        mb.cyl(p - Vector((0, 0, 0.05)), top, r, r * 0.95, 9, c, 'wood')
        mb.cyl(top, top + tilt * rng.uniform(0.14, 0.2), r * 0.95, 0.004, 9, jit((0.55, 0.40, 0.25), rng, 0.1), 'wood', caps=False)
    for zr in (0.3, 0.68):
        mb.cyl(a + side * 0.1 + Vector((0, 0, zr)), b + side * 0.1 + Vector((0, 0, zr + 0.02)), 0.035, None, 8, (0.28, 0.18, 0.1), 'woodh')
    for i in range(0, n + 1, 2):
        p = a + (b - a) * (i / n)
        for zr in (0.3, 0.68):
            mb.cyl(p + Vector((0, 0, zr - 0.04)), p + Vector((0, 0, zr + 0.04)), 0.1, None, 10, (0.45, 0.38, 0.22), 'cloth', caps=False)

def stone_wall(mb, a, b, rng, pillars=(True, True)):
    a, b = Vector((*a, 0)), Vector((*b, 0))
    L = (b - a).length
    d = (b - a).normalized()
    side = Vector((-d.y, d.x, 0))
    th = 0.17
    mb.obox((a + b) / 2 + Vector((0, 0, 0.27)), d * (L / 2 - 0.05), side * (th - 0.03), Vector((0, 0, 0.27)), (0.2, 0.19, 0.17), 'rock')
    z = 0.0
    for course, hgt in enumerate((0.2, 0.18, 0.16)):
        t = rng.uniform(0, 0.15) if course % 2 else 0.0
        while t < L - 0.05:
            ln = min(rng.uniform(0.22, 0.38), L - t)
            if ln < 0.08:
                break
            c = a + d * (t + ln / 2) + side * rng.uniform(-0.015, 0.015) + Vector((0, 0, z + hgt / 2))
            rot = Matrix.Rotation(rng.uniform(-0.05, 0.05), 3, 'Z')
            g = rng.uniform(0.8, 1.1)
            mb.obox(c, rot @ (d * (ln / 2 - 0.01)), rot @ (side * th), Vector((0, 0, hgt / 2 - 0.008)), (WALLC[0] * g, WALLC[1] * g, WALLC[2] * g * rng.uniform(0.95, 1.05)), 'rock')
            t += ln
        z += hgt
    t = 0.0
    while t < L - 0.05:
        ln = min(rng.uniform(0.3, 0.45), L - t)
        c = a + d * (t + ln / 2) + Vector((0, 0, z + 0.04))
        g = rng.uniform(0.85, 1.05)
        mb.obox(c, d * (ln / 2 - 0.01), side * (th + 0.03), Vector((0, 0, 0.04)), (0.72 * g, 0.70 * g, 0.66 * g), 'rock')
        t += ln
    for use, p in zip(pillars, (a, b)):
        if not use:
            continue
        zz = 0.0
        for i, hh in enumerate((0.24, 0.22, 0.22, 0.2)):
            s = 0.21 - i * 0.005
            g = rng.uniform(0.85, 1.05)
            mb.box(p.x - s, p.y - s, zz, p.x + s, p.y + s, zz + hh - 0.01, (0.66 * g, 0.64 * g, 0.6 * g), 'rock')
            zz += hh
        mb.box(p.x - 0.25, p.y - 0.25, zz, p.x + 0.25, p.y + 0.25, zz + 0.08, (0.74, 0.72, 0.68), 'rock')

def crate(mb, x, y, s, z=0.0, rng=None):
    h = s * 2
    mb.box(x - s, y - s, z, x + s, y + s, z + h, (0.55, 0.37, 0.2), 'woodh')
    e = 0.035
    dk = (0.33, 0.21, 0.11)
    for (x0, y0, x1, y1) in [(x - s - 0.005, y + s - e, x + s + 0.005, y + s + 0.005), (x + s - e, y - s - 0.005, x + s + 0.005, y + s + 0.005),
                             (x - s - 0.005, y - s - 0.005, x + s + 0.005, y - s + e), (x - s - 0.005, y - s - 0.005, x - s + e, y + s + 0.005)]:
        mb.box(x0, y0, z, x1, y1, z + e, dk, 'woodh')
        mb.box(x0, y0, z + h - e, x1, y1, z + h + 0.003, dk, 'woodh')
    for cx, cy in [(x - s, y - s), (x + s, y - s), (x + s, y + s), (x - s, y + s)]:
        mb.box(cx - 0.02, cy - 0.02, z, cx + 0.02, cy + 0.02, z + h, dk, 'wood')
    mb.beam((x - s + 0.03, y + s, z + 0.03), (x + s - 0.03, y + s, z + h - 0.03), 0.045, 0.012, (0, 1, 0), dk, 'wood')
    mb.beam((x + s, y + s - 0.03, z + 0.03), (x + s, y - s + 0.03, z + h - 0.03), 0.045, 0.012, (1, 0, 0), dk, 'wood')

def barrel(mb, x, y, rng):
    prof = [(0.15, 0.0), (0.17, 0.08), (0.185, 0.22), (0.17, 0.36), (0.15, 0.44)]
    mb.lathe(prof, (x, y, 0), 20, (0.45, 0.28, 0.14), 'wood', cap_top=False)
    mb.lathe([(0.0, 0.42), (0.147, 0.42)], (x, y, 0), 20, (0.36, 0.22, 0.11), 'woodh', smooth=False)
    for zc, r in ((0.06, 0.168), (0.38, 0.165), (0.2, 0.188)):
        mb.lathe([(r, zc - 0.018), (r + 0.006, zc - 0.012), (r + 0.006, zc + 0.012), (r, zc + 0.018)], (x, y, 0), 20, (0.25, 0.25, 0.26), 'metal')
    for i in range(14):
        a = i / 14 * 2 * math.pi
        mb.cyl((x + math.cos(a) * 0.186, y + math.sin(a) * 0.186, 0.12), (x + math.cos(a) * 0.188, y + math.sin(a) * 0.188, 0.3), 0.003, n=3, color=(0.2, 0.12, 0.06), mat='wood', caps=False)

def well(mb, x, y, rng):
    for course in range(4):
        n = 12
        off = 0.5 if course % 2 else 0
        for i in range(n):
            a = (i + off) / n * 2 * math.pi
            c = Vector((x + math.cos(a) * 0.4, y + math.sin(a) * 0.4, course * 0.13 + 0.065))
            tdir = Vector((-math.sin(a), math.cos(a), 0))
            rdir = Vector((math.cos(a), math.sin(a), 0))
            g = rng.uniform(0.8, 1.05)
            mb.obox(c, tdir * 0.1, rdir * 0.08, Vector((0, 0, 0.06)), (0.6 * g, 0.58 * g, 0.53 * g), 'rock')
    mb.lathe([(0.0, 0.36), (0.33, 0.36)], (x, y, 0), 20, (0.03, 0.06, 0.08), 'water', smooth=False)
    for sx in (-1, 1):
        mb.box(x + sx * 0.45 - 0.04, y - 0.04, 0.0, x + sx * 0.45 + 0.04, y + 0.04, 1.25, (0.4, 0.26, 0.14), 'wood')
    mb.cyl((x - 0.45, y, 0.98), (x + 0.45, y, 0.98), 0.035, None, 10, (0.38, 0.25, 0.13), 'woodh')
    mb.cyl((x, y, 0.98), (x, y, 0.62), 0.006, None, 5, (0.55, 0.47, 0.3), 'cloth')
    mb.lathe([(0.06, 0.0), (0.075, 0.12)], (x, y, 0.5), 12, (0.4, 0.26, 0.13), 'wood', cap_bottom=True)
    for sy in (-1, 1):
        pts = [(-0.62, 1.15), (0.62, 1.15), (0, 1.55)]
        mb.prism([(-0.62, 0), (0.62, 0), (0.0, 0.0)], (x, y, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0), 0, 0, (0, 0, 0), 'wood') if False else None
        p0 = Vector((x - 0.62, y + sy * 0.38, 1.13))
        p1 = Vector((x + 0.62, y + sy * 0.38, 1.13))
        top0 = Vector((x - 0.62, y, 1.52))
        top1 = Vector((x + 0.62, y, 1.52))
        mb.add([p0, p1, top1, top0], [(0, 1, 2, 3)], (0.42, 0.16, 0.08), 'tile')
        mb.add([p0 - Vector((0, 0, 0.04)), p1 - Vector((0, 0, 0.04)), p1, p0], [(0, 1, 2, 3)], (0.3, 0.18, 0.09), 'wood')
    mb.cyl((x - 0.64, y, 1.53), (x + 0.64, y, 1.53), 0.04, None, 8, (0.33, 0.12, 0.06), 'tile')

def scarecrow(mb, x, y, rng):
    mb.cyl((x, y, -0.05), (x, y, 1.35), 0.035, None, 8, (0.35, 0.23, 0.12), 'wood')
    mb.cyl((x - 0.42, y + 0.02, 0.95), (x + 0.42, y - 0.02, 0.98), 0.03, None, 8, (0.35, 0.23, 0.12), 'woodh')
    mb.lathe([(0.17, 0.42), (0.15, 0.6), (0.17, 0.85), (0.1, 1.02)], (x, y, 0), 12, (0.42, 0.33, 0.2), 'cloth', cap_top=True)
    for sx in (-1, 1):
        mb.cyl((x + sx * 0.08, y, 0.96), (x + sx * 0.36, y, 0.97), 0.06, 0.05, 10, (0.38, 0.30, 0.18), 'cloth')
        for k in range(5):
            mb.cyl((x + sx * 0.36, y, 0.97), (x + sx * (0.47 + rng.uniform(0, 0.05)), y + rng.uniform(-0.05, 0.05), 0.97 + rng.uniform(-0.08, 0.05)), 0.008, 0.002, 4, (0.8, 0.65, 0.3), 'cloth', caps=False)
    mb.sphere((x, y, 1.15), 0.12, (1, 1, 1.05), (0.72, 0.6, 0.4), 'cloth')
    mb.sphere((x - 0.04, y + 0.11, 1.17), 0.012, (1, 1, 1), (0.08, 0.06, 0.05), 'plain', 6, 4)
    mb.sphere((x + 0.04, y + 0.11, 1.17), 0.012, (1, 1, 1), (0.08, 0.06, 0.05), 'plain', 6, 4)
    mb.lathe([(0.25, 1.22), (0.25, 1.235), (0.11, 1.24), (0.0, 1.45)], (x, y, 0), 16, (0.75, 0.6, 0.3), 'cloth')

def rune_stone(mb, x, y, rng):
    """Oyma kuzey rünlü sınır taşı: yosunlu kaide + yontulmuş arduvaz dikilitaş + sıcak oyma rün çizgileri."""
    slate = _slate_color(rng, 0.22, 0.30)
    # Kaide çakılları
    for k in range(5):
        a = k * 1.25 + rng.uniform(-0.2, 0.2)
        sr = rng.uniform(0.08, 0.15)
        mb.rock((x + math.cos(a) * 0.24, y + math.sin(a) * 0.24, sr * 0.3), (sr * 1.1, sr * 0.9, sr * 0.6), jit(slate, rng, 0.1), 'cliff', 1, rng)
    # Ana yontulmuş dikilitaş
    _faceted_prism(mb, x, y, 0.0, 1.05, 0.26, 0.14, 6, rng, slate, 'cliff', tilt=(0.04, -0.03))
    # Ön yüzde oyma altın-kehribar rün çizgileri
    n = Vector((0.707, 0.707, 0.0))
    ea = Vector((0.707, -0.707, 0.0))
    up = Vector((0, 0, 1))
    c = Vector((x, y, 0.56)) + n * 0.175
    col_r = (0.78, 0.58, 0.24)
    mb.beam(c - up * 0.24, c + up * 0.24, 0.022, 0.014, n, col_r, 'gold')
    mb.beam(c + up * 0.06, c + ea * 0.10 + up * 0.18, 0.020, 0.014, n, col_r, 'gold')
    mb.beam(c + up * 0.06, c - ea * 0.10 + up * 0.18, 0.020, 0.014, n, col_r, 'gold')
    mb.beam(c - up * 0.08, c + ea * 0.09 + up * 0.04, 0.018, 0.014, n, col_r, 'gold')


def weapon_rack(mb, x, y, rng):
    """Kuzey ahşap silah rafı: dövme demir baltalar, mızraklar ve yaslı kalkan."""
    d = Vector((0.707, -0.707, 0.0))
    n = Vector((0.707, 0.707, 0.0))
    c = Vector((x, y, 0.0))
    wood = (0.36, 0.22, 0.11)
    for sx in (-0.34, 0.34):
        p = c + d * sx
        mb.box(p.x - 0.03, p.y - 0.03, 0.0, p.x + 0.03, p.y + 0.03, 0.86, wood, 'wood')
        mb.obox(p + Vector((0, 0, 0.03)), d * 0.04, n * 0.18, Vector((0, 0, 0.03)), wood, 'woodh')
    for zr in (0.28, 0.72):
        mb.cyl(c - d * 0.36 + Vector((0, 0, zr)), c + d * 0.36 + Vector((0, 0, zr)), 0.022, None, 8, (0.44, 0.28, 0.14), 'woodh')
    # 3 mızrak + 2 savaş baltası
    for i, u in enumerate((-0.24, -0.11, 0.02, 0.15, 0.26)):
        bp = c + d * u - n * 0.06
        tp = c + d * u + n * 0.04 + Vector((0, 0, 1.12 if i < 3 else 0.96))
        mb.cyl(bp, tp, 0.012, 0.011, 6, (0.46, 0.31, 0.16), 'wood')
        if i < 3:
            mb.cyl(tp, tp + Vector((0, 0, 0.16)), 0.022, 0.002, 6, (0.72, 0.74, 0.78), 'metal')
        else:
            mb.obox(tp + d * 0.055 - Vector((0, 0, 0.06)), d * 0.06, n * 0.012, Vector((0, 0, 0.075)), (0.64, 0.66, 0.70), 'metal')
    # Rafa yaslı yuvarlak ahşap-demir kalkan
    sc_p = c + d * 0.22 + n * 0.14 + Vector((0, 0, 0.20))
    mb.cyl(sc_p, sc_p + n * 0.028, 0.18, 0.18, 16, (0.22, 0.23, 0.26), 'metal')
    mb.cyl(sc_p + n * 0.018, sc_p + n * 0.032, 0.155, 0.155, 16, (0.44, 0.28, 0.14), 'woodh')
    mb.sphere(sc_p + n * 0.032, 0.048, (1, 1, 0.7), (0.68, 0.70, 0.74), 'metal', 8, 5)


DECOR = [
    ('crate', (5.75, 7.95, 0.2)),
    ('crate2', (6.12, 8.42, 0.15)),
    ('crate', (8.95, 7.95, 0.13)),
    ('barrel', (8.35, 8.75)),
    ('barrel', (8.8, 8.45)),
    ('well', (11.0, 4.4)),
    ('scarecrow', (3.4, 10.4)),
    ('weapon_rack', (6.45, 9.15)),
    ('rune_stone', (-2.4, 13.8)),
    ('rune_stone', (13.8, -2.4)),
    # Northgard vadi kenarı 3D derinlik sıralı çam/sonbahar ağaç ve kayalık kümeleri (inField ve köprü dışı)
    ('pine_grove', (-5.4, 9.4)),
    ('autumn_grove', (9.4, -5.4)),
    ('autumn_grove', (5.0, 19.6)),
    ('pine_grove', (19.6, 5.0)),
    ('cliff_pine', (-5.8, 14.4)),
    ('cliff_pine', (14.4, -5.8)),
]


def pine_grove(mb, x, y, rng):
    """Derinlik sıralı Northgard çam kümesi + yontulmuş arduvaz kaya."""
    nordic_cliff(mb, x - 0.35, y - 0.25, 0.0, 0.42, 0.36, 0.42, rng)
    nordic_pine(mb, x, y, 0.0, 1.38, rng)
    nordic_pine(mb, x + 0.55, y - 0.32, 0.0, 1.05, rng)
    nordic_snag(mb, x - 0.52, y + 0.38, 0.0, 0.78, rng)


def autumn_grove(mb, x, y, rng):
    """Derinlik sıralı Northgard sonbahar yapraklı ağaç + ladin + arduvaz kaya."""
    nordic_cliff(mb, x + 0.38, y - 0.28, 0.0, 0.40, 0.34, 0.38, rng)
    nordic_autumn_tree(mb, x, y, 0.0, 1.28, rng)
    nordic_pine(mb, x - 0.52, y - 0.30, 0.0, 1.12, rng)


def cliff_pine(mb, x, y, rng):
    """Alçak, sakin arduvaz kaya öbeği + çam ve sonbahar ağacı."""
    nordic_cliff(mb, x, y, 0.0, 0.56, 0.46, 0.52, rng)
    nordic_pine(mb, x + 0.48, y + 0.34, 0.0, 1.18, rng)
    nordic_autumn_tree(mb, x - 0.48, y + 0.28, 0.0, 0.90, rng)

def render_props(man):
    man['decor'] = []
    man.setdefault('sprites', {})
    rng = random.Random(11)
    for i, (kind, data) in enumerate(DECOR):
        coll = new_coll(f'prop{i}')
        mb = MB()
        if kind in ('palisade', 'wall', 'wall2'):
            a, b = data
            anchor = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0)
            depth = anchor[0] + anchor[1]
            if kind == 'palisade':
                palisade(mb, a, b, rng)
            else:
                stone_wall(mb, a, b, rng, (True, kind == 'wall'))
                depth -= 0.4
            mb.build(f'p{i}', coll, bevel=0.012 if kind != 'palisade' else 0.0)
        else:
            x, y = data[0], data[1]
            anchor = (x, y, 0)
            depth = x + y
            if kind == 'crate':
                crate(mb, x, y, data[2])
            elif kind == 'crate2':
                crate(mb, x, y, data[2])
                crate(mb, x + 0.02, y - 0.02, data[2] * 0.8, z=data[2] * 2)
            elif kind == 'barrel':
                barrel(mb, x, y, rng)
            elif kind == 'well':
                well(mb, x, y, rng)
            elif kind == 'scarecrow':
                scarecrow(mb, x, y, rng)
            elif kind == 'rune_stone':
                rune_stone(mb, x, y, rng)
            elif kind == 'weapon_rack':
                weapon_rack(mb, x, y, rng)
            elif kind == 'pine_grove':
                pine_grove(mb, x, y, rng)
            elif kind == 'autumn_grove':
                autumn_grove(mb, x, y, rng)
            elif kind == 'cliff_pine':
                cliff_pine(mb, x, y, rng)
            mb.build(f'p{i}', coll, bevel=0.0 if kind in ('pine_grove', 'autumn_grove', 'cliff_pine', 'rune_stone') else 0.008)
        name = f'{kind}_{i}'
        path = os.path.join(OUT, 'sprites', name + '.png')
        info = render_view(path, [coll], anchor, k=2.0, emit_normal=True)
        info['file'] = rel(path)
        if kind in ('pine_grove', 'autumn_grove', 'cliff_pine'):
            info['foliage'] = True
        man['sprites'][name] = info
        man['decor'].append({'sprite': name, 'gx': anchor[0], 'gy': anchor[1], 'depth': round(depth, 2), 'foliage': kind in ('pine_grove', 'autumn_grove', 'cliff_pine')})
        drop_coll(coll)


# ---------------------------------------------------------------- çimen öbekleri (istemcide rüzgârla sallanır, birim geçince açılır)
TUFTS = {
    #  ad:      (yaprak sayısı, boy aralığı, yayılma, renk alt/üst, çiçek rengi, başak)
    'grass':   (34, (0.07, 0.14), 0.07, ((0.04, 0.10, 0.018), (0.26, 0.40, 0.07)), None, False),
    'tall':    (26, (0.13, 0.24), 0.06, ((0.05, 0.11, 0.02), (0.38, 0.42, 0.12)), None, True),
    'flower':  (22, (0.06, 0.12), 0.07, ((0.04, 0.10, 0.018), (0.24, 0.38, 0.07)), (0.94, 0.92, 0.84), False),
    'yellow':  (22, (0.06, 0.12), 0.07, ((0.04, 0.10, 0.018), (0.28, 0.40, 0.07)), (0.92, 0.64, 0.12), False),
    'heather': (26, (0.08, 0.17), 0.07, ((0.22, 0.10, 0.025), (0.62, 0.28, 0.06)), (0.86, 0.40, 0.10), False),
    'reed':    (16, (0.2, 0.32), 0.05, ((0.07, 0.12, 0.03), (0.32, 0.37, 0.11)), None, True),
}

def grass_tuft(mb, spec, rng):
    n, (h0, h1), spread, (c0, c1), flower, head = spec
    for _ in range(n):
        a = rng.uniform(0, 2 * math.pi)
        r = spread * math.sqrt(rng.random())
        x, y = math.cos(a) * r, math.sin(a) * r
        h = rng.uniform(h0, h1)
        w = rng.uniform(0.008, 0.014)
        th = rng.uniform(0, math.pi)
        lean = Vector((math.cos(a), math.sin(a), 0)) * (r * 0.6 + rng.uniform(0.01, 0.04) * h / h1)
        b = Vector((x, y, 0))
        side = Vector((math.cos(th), math.sin(th), 0)) * w / 2
        mid = b + lean * 0.4 + Vector((0, 0, h * 0.55))
        tip = b + lean + Vector((0, 0, h))
        col = jit(tuple(c0[i] + (c1[i] - c0[i]) * rng.random() for i in range(3)), rng, 0.15)
        if rng.random() < 0.08:
            col = jit((0.45, 0.42, 0.16), rng, 0.1)
        mb.add([b - side, b + side, mid + side * 0.7, mid - side * 0.7, tip], [(0, 1, 2, 3), (3, 2, 4)], col, 'grass')
        if head and rng.random() < 0.35:
            mb.cyl(tip - lean.normalized() * 0.002, tip + Vector((0, 0, 0.035)) + lean * 0.15, 0.006, 0.003, 5,
                   jit((0.55, 0.48, 0.25), rng, 0.1), 'leaf')
        if flower and rng.random() < 0.3:
            mb.sphere(tip, 0.012, (1, 1, 0.6), jit(flower, rng, 0.06), 'leaf', 6, 4)

def render_tufts(man):
    man.setdefault('sprites', {})
    man['tufts'] = []
    for name, spec in TUFTS.items():
        for v in range(2):
            sname = f't_{name}_{v}'
            coll = new_coll(sname)
            mb = MB()
            grass_tuft(mb, spec, random.Random(sum(map(ord, sname)) * 7919))
            mb.build(sname, coll)
            path = os.path.join(OUT, 'sprites', sname + '.png')
            info = render_view(path, [coll], (0, 0, 0), k=2.0, pad=4, emit_normal=True)
            info['file'] = rel(path)
            info['foliage'] = True
            man['sprites'][sname] = info
            man['tufts'].append(sname)
            drop_coll(coll)
