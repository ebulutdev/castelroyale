# Kule İttifakı — İKONLAR (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
CAMF = Matrix((R, U, D)).transposed().to_4x4()   # kameraya bakan düzlem (x=ekran sağı, y=ekran üstü)

def icon_coin(mb):
    for i, (dx, dy, z) in enumerate([(0, 0, 0), (0.03, -0.02, 0.07), (-0.02, 0.03, 0.14)]):
        mb.lathe([(0.0, 0.0), (0.2, 0.0), (0.215, 0.015), (0.215, 0.045), (0.2, 0.06), (0.0, 0.06)], (dx, dy, z), 32, (0.95, 0.68, 0.18), 'gold', smooth=True)
        mb.lathe([(0.15, 0.061), (0.16, 0.066), (0.15, 0.071)], (dx, dy, z), 32, (0.8, 0.55, 0.12), 'gold', closed=True)

def icon_hammer(mb):
    a, b = Vector((-0.25, 0.25, 0.0)), Vector((0.2, -0.2, 0.0))
    M = CAMF
    mb.cyl(M @ Vector((-0.28, -0.28, 0)), M @ Vector((0.16, 0.16, 0)), 0.035, 0.04, 12, (0.5, 0.32, 0.16), 'wood')
    c = M @ Vector((0.18, 0.18, 0))
    ax = (M.to_3x3() @ Vector((1, -1, 0))).normalized()
    ay = (M.to_3x3() @ Vector((1, 1, 0))).normalized()
    az = M.to_3x3() @ Vector((0, 0, 1))
    mb.obox(c, ax * 0.2, ay * 0.07, az * 0.07, (0.5, 0.5, 0.55), 'metal')
    mb.obox(c + ax * 0.21, ax * 0.03, ay * 0.085, az * 0.085, (0.42, 0.42, 0.46), 'metal')

def icon_helmet(mb):
    """Orta çağ savaşçı miğferi ikonu: perçinli alın bandı, burun siperi, altın süsleme ve kıvrımlı sorguç."""
    mb.lathe([(0.26, 0.0), (0.25, 0.12), (0.21, 0.22), (0.12, 0.29), (0.0, 0.31)], (0, 0, 0), 28, (0.64, 0.66, 0.71), 'metal')
    mb.lathe([(0.25, -0.02), (0.30, -0.02), (0.30, 0.025), (0.26, 0.035)], (0, 0, 0), 28, (0.48, 0.50, 0.55), 'metal', closed=True)
    mb.box(-0.028, 0.24, -0.15, 0.028, 0.285, 0.13, (0.55, 0.57, 0.62), 'metal')
    mb.lathe([(0.27, 0.055), (0.278, 0.068), (0.27, 0.082)], (0, 0, 0), 28, (0.88, 0.68, 0.22), 'gold', closed=True)
    for i in range(10):
        a = i * math.pi / 5
        mb.sphere((0.276 * math.cos(a), 0.276 * math.sin(a), 0.068), 0.012, (1, 1, 1), (0.90, 0.70, 0.24), 'gold', 6, 4)
    # Kıvrımlı at kılı sorguç (eski turuncu plastik tıpa yerine gerçek yay biçimli sorguç)
    mb.cyl((0, 0.0, 0.295), (0, 0.0, 0.345), 0.035, 0.024, 12, (0.88, 0.68, 0.22), 'gold')
    pts = [(0, 0.14 - t * 0.44, 0.335 + 0.075 * math.sin(t * math.pi) - 0.16 * (t ** 1.6)) for t in [i / 9 for i in range(10)]]
    hs = [0.035 + 0.115 * math.sin((i / 9) ** 0.75 * math.pi) for i in range(10)]
    ws = [0.018 + 0.032 * math.sin((i / 9) ** 0.8 * math.pi) for i in range(10)]
    plume_crest(mb, pts, hs, ws, (0.72, 0.09, 0.06), 'cloth')

def icon_chest(mb):
    mb.box(-0.3, -0.2, 0, 0.3, 0.2, 0.26, (0.5, 0.3, 0.14), 'woodh')
    for zc in (0.0,):
        pass
    for i in range(9):
        a0, a1 = math.pi * i / 8, math.pi * (i + 1) / 8
    prof_y = [(math.cos(math.pi * i / 10) * 0.2, math.sin(math.pi * i / 10) * 0.15) for i in range(11)]
    V = []
    for x in (-0.3, 0.3):
        for (yy, zz) in prof_y:
            V.append((x, yy, 0.26 + zz))
    n = len(prof_y)
    Fc = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    Fc += [list(range(n)), list(range(2 * n - 1, n - 1, -1))]
    mb.add(V, Fc, (0.45, 0.27, 0.12), 'woodh', True)
    for x in (-0.22, 0.22):
        mb.box(x - 0.03, -0.205, 0, x + 0.03, 0.205, 0.265, (0.75, 0.56, 0.18), 'gold')
        V2 = []
        for xx in (x - 0.032, x + 0.032):
            for (yy, zz) in prof_y:
                V2.append((xx, yy * 1.03, 0.26 + zz * 1.06))
        mb.add(V2, Fc, (0.75, 0.56, 0.18), 'gold', True)
    mb.box(-0.05, 0.2, 0.17, 0.05, 0.23, 0.29, (0.85, 0.66, 0.22), 'gold')

def icon_spyglass(mb):
    M = CAMF
    a = M @ Vector((-0.32, -0.22, 0))
    b = M @ Vector((0.32, 0.22, 0))
    d = (b - a)
    segs = [(0.0, 0.3, 0.075, (0.6, 0.4, 0.18), 'plain'), (0.3, 0.65, 0.065, (0.85, 0.62, 0.22), 'gold'), (0.65, 1.0, 0.052, (0.85, 0.62, 0.22), 'gold')]
    for t0, t1, r, col, m in segs:
        mb.cyl(a + d * t0, a + d * t1, r, r * 0.97, 20, col, m)
        mb.cyl(a + d * t1 - d * 0.02, a + d * t1, r + 0.012, None, 20, (0.7, 0.5, 0.15), 'gold')
    mb.cyl(a - d * 0.02, a, 0.085, None, 20, (0.7, 0.5, 0.15), 'gold')

def icon_up(mb):
    pts = [(-0.11, -0.3), (0.11, -0.3), (0.11, 0.02), (0.26, 0.02), (0.0, 0.32), (-0.26, 0.02), (-0.11, 0.02)]
    mb.prism(pts, (0, 0, 0), CAMF.to_3x3() @ Vector((1, 0, 0)), CAMF.to_3x3() @ Vector((0, 1, 0)), CAMF.to_3x3() @ Vector((0, 0, 1)), -0.08, 0.0, (0.3, 0.75, 0.18), 'plain')
    pts2 = [(x * 0.82, y * 0.82 + 0.005) for x, y in pts]
    mb.prism(pts2, (0, 0, 0), CAMF.to_3x3() @ Vector((1, 0, 0)), CAMF.to_3x3() @ Vector((0, 1, 0)), CAMF.to_3x3() @ Vector((0, 0, 1)), 0.0, 0.01, (0.55, 0.95, 0.3), 'plain')

def icon_swords(mb):
    M3 = CAMF.to_3x3()
    ex, ey, ez = M3 @ Vector((1, 0, 0)), M3 @ Vector((0, 1, 0)), M3 @ Vector((0, 0, 1))
    for sgn in (-1, 1):
        dirv = (ex * sgn + ey).normalized()
        base = -dirv * 0.3
        side = ez.cross(dirv).normalized()
        mb.cyl(base - dirv * 0.05, base + dirv * 0.06, 0.022, None, 10, (0.3, 0.17, 0.08), 'plain')
        mb.obox(base + dirv * 0.075, dirv * 0.014, side * 0.1, ez * 0.02, (0.85, 0.65, 0.22), 'gold')
        b0 = base + dirv * 0.09
        V = [b0 - side * 0.032, b0 + side * 0.032, b0 + dirv * 0.5 + side * 0.026, b0 + dirv * 0.58, b0 + dirv * 0.5 - side * 0.026]
        V2 = [p + ez * 0.008 for p in V] + [p - ez * 0.008 for p in V]
        mb.add(V2, [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)], (0.85, 0.86, 0.9), 'metal')
        mb.sphere(base - dirv * 0.07, 0.03, (1, 1, 1), (0.85, 0.65, 0.22), 'gold', 8, 5)

def icon_shield(team):
    def f(mb):
        M3 = CAMF.to_3x3()
        ex, ey, ez = M3 @ Vector((1, 0, 0)), M3 @ Vector((0, 1, 0)), M3 @ Vector((0, 0, 1))
        pts = [(-0.26, 0.3), (0.26, 0.3), (0.26, 0.02)]
        for i in range(1, 10):
            t = i / 10
            pts.append((0.26 * (1 - t) ** 1.2, 0.02 - 0.36 * math.sin(t * math.pi / 2)))
        pts.append((0.0, -0.34))
        for i in range(9, 0, -1):
            t = i / 10
            pts.append((-0.26 * (1 - t) ** 1.2, 0.02 - 0.36 * math.sin(t * math.pi / 2)))
        pts.append((-0.26, 0.02))
        mb.prism(pts, (0, 0, 0), ex, ey, ez, -0.06, 0.0, (0.85, 0.65, 0.22), 'gold')
        inner = [(x * 0.84, y * 0.86 + 0.01) for x, y in pts]
        mb.prism(inner, (0, 0, 0), ex, ey, ez, 0.0, 0.012, TEAM[team]['paint'], 'woodh')
        tw = [(-0.08, -0.15), (0.08, -0.15), (0.08, 0.06), (0.11, 0.06), (0.11, 0.14), (0.06, 0.14), (0.06, 0.1), (0.02, 0.1), (0.02, 0.14),
              (-0.02, 0.14), (-0.02, 0.1), (-0.06, 0.1), (-0.06, 0.14), (-0.11, 0.14), (-0.11, 0.06), (-0.08, 0.06)]
        mb.prism(tw, (0, 0, 0), ex, ey, ez, 0.012, 0.022, (0.9, 0.72, 0.28), 'gold')
    return f

def icon_food(mb):
    """Northgard tarzı zengin 3D erzak/yiyecek ikonu: altın başak demeti + parlak kırmızı kuzey elması + kızarmış but."""
    M3 = CAMF.to_3x3()
    ex, ey, ez = M3 @ Vector((1, 0, 0)), M3 @ Vector((0, 1, 0)), M3 @ Vector((0, 0, 1))

    # Arkada altın buğday başakları (3 kıvrımlı başak sapı + taneler)
    for ang, ox, oy in [(-0.42, -0.18, -0.08), (-0.12, -0.06, -0.06), (0.20, 0.08, -0.08)]:
        dv = (ex * math.sin(ang) + ey * math.cos(ang)).normalized()
        sv = ez.cross(dv).normalized()
        base = ex * ox + ey * oy - ez * 0.04
        mb.cyl(base - dv * 0.16, base + dv * 0.28, 0.015, 0.012, 8, (0.76, 0.54, 0.16), 'gold')
        for k in range(5):
            t = 0.05 + k * 0.068
            p = base + dv * t
            for sgn in (-1, 1):
                mb.sphere(p + sv * (sgn * 0.036) + ez * 0.015, 0.032, (0.75, 1.35, 0.72), (0.94, 0.72, 0.22), 'gold', 10, 6)
        mb.sphere(base + dv * 0.36 + ez * 0.015, 0.030, (0.8, 1.3, 0.75), (0.96, 0.76, 0.26), 'gold', 10, 6)

    # Sağ-önde kızarmış zengin et budu (koyu karamelize kabuk + fildişi kemik)
    d = (ex * 0.68 + ey * 0.56 + ez * 0.22).normalized()
    side = ez.cross(d).normalized()
    c = ex * 0.08 + ey * (-0.06) + ez * 0.08
    mb.sphere(c - d * 0.05, 0.165, (1.18, 0.92, 0.86), (0.34, 0.10, 0.028), 'cloth', 20, 12)
    mb.sphere(c + d * 0.06, 0.125, (1.05, 0.90, 0.85), (0.42, 0.14, 0.036), 'cloth', 16, 10)
    b0 = c + d * 0.14
    b1 = c + d * 0.30
    mb.cyl(b0, b1, 0.032, 0.028, 12, (0.94, 0.90, 0.80), 'plain')
    for sgn in (-1, 1):
        mb.sphere(b1 + side * (sgn * 0.032), 0.042, (1, 1, 1), (0.96, 0.93, 0.84), 'plain', 12, 8)

    # Sol-önde parlak yakut kırmızı Northgard elması + zümrüt yaprak (yiyecek sembolü anında okunur!)
    ac = ex * (-0.17) + ey * (-0.11) + ez * 0.13
    mb.sphere(ac, 0.145, (1.06, 0.98, 0.92), (0.52, 0.025, 0.020), 'cloth', 20, 12)
    mb.cyl(ac + ey * 0.11, ac + ey * 0.20 + ex * 0.03, 0.014, 0.010, 8, (0.30, 0.18, 0.08), 'wood')
    mb.sphere(ac + ey * 0.17 + ex * 0.08 + ez * 0.02, 0.055, (1.35, 0.62, 0.45), (0.16, 0.52, 0.14), 'cloth', 12, 8)

ICONS = {
    'coin': icon_coin, 'hammer': icon_hammer, 'helmet': icon_helmet, 'chest': icon_chest,
    'spyglass': icon_spyglass, 'up': icon_up, 'swords': icon_swords,
    'shield_red': icon_shield('red'), 'shield_blue': icon_shield('blue'),
    'food': icon_food,
}

ICON_LIGHT = {
    # ad: (yön: ekran sağı/üstü/kameraya doğru bileşenleri, enerji, açı°, renk, gölge)
    'key':  ((-0.6, 0.8, 1.1), 4.0, 10, (1.0, 0.95, 0.86), True),    # sıcak ana ışık, sol üstten
    'fill': ((0.9, -0.3, 0.9), 1.0, 35, (0.85, 0.92, 1.0), False),   # serin dolgu, sağ alttan
    'rim':  ((0.0, 0.9, -0.8), 2.6, 8, (0.75, 0.88, 1.0), False),    # arkadan kontur: metal kenar parlaması
}

def icon_lights():
    """İkonlar sahne güneşi yerine 3 noktalı stüdyo ışığıyla çizilir; geri alma fonksiyonu döndürür."""
    sun = bpy.data.objects['Sun']
    hidden = sun.hide_render
    sun.hide_render = True
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    vs = sc.view_settings
    saved = (bg.default_value, vs.view_transform, vs.look)
    bg.default_value = 0.3            # ortam ışığı kısılır: form ana/kontur ışıkla okunur
    try:
        vs.view_transform = 'AgX'
        vs.look = 'AgX - Medium High Contrast'   # ikonlarda daha doygun, kontrastlı ton
    except Exception:
        pass
    made = []
    for name, ((r, u, d), energy, ang, col, shadow) in ICON_LIGHT.items():
        v = RB * r + U * u + D * d
        made.append(add_sun('Icon_' + name, v, energy, ang, col, shadow))

    def restore():
        sun.hide_render = hidden
        bg.default_value = saved[0]
        vs.view_transform = saved[1]
        vs.look = saved[2]
        for o in made:
            L = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.lights.remove(L)
    return restore

def render_icons(man):
    man['icons'] = {}
    restore = icon_lights()
    for name, fn in ICONS.items():
        coll = new_coll('icon_' + name)
        mb = MB()
        fn(mb)
        mb.build('i_' + name, coll, bevel=0.01)
        path = os.path.join(OUT, 'icons', name + '.png')
        render_view(path, [coll], (0, 0, 0), shadow=False, pad=6, fit=160)
        man['icons'][name] = rel(path)
        drop_coll(coll)
    restore()

