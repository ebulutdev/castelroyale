# Kule İttifakı — KULE (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
def window_arch(mb, center, ea, en, w, h, frame_col=(0.55, 0.53, 0.5), glow=True, stone=True):
    """Kemerli pencere: center = alt orta nokta (yüzey üstünde)"""
    c = Vector(center)
    ea, en = Vector(ea), Vector(en)
    up = Vector((0, 0, 1))
    pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h)]
    for i in range(1, 8):
        t = i / 8 * math.pi
        pts.append((math.cos(t) * w / 2, h + math.sin(t) * w / 2))
    pts.append((-w / 2, h))
    col = (1.0, 0.55, 0.22) if glow else (0.02, 0.02, 0.025)
    mb.prism(pts, c, ea, up, en, -0.02, 0.006, col, 'glass')
    if stone:
        for i in range(7):
            t0, t1 = i / 7 * math.pi, (i + 1) / 7 * math.pi
            tm = (t0 + t1) / 2
            rr = w / 2 + 0.045
            cc = c + ea * (math.cos(tm) * rr) + up * (h + math.sin(tm) * rr) + en * 0.02
            radial = ea * math.cos(tm) + up * math.sin(tm)
            tang = ea * -math.sin(tm) + up * math.cos(tm)
            mb.obox(cc, radial * 0.045, tang * (rr * (t1 - t0) / 2 - 0.004), en * 0.025, jit(frame_col, random, 0.08), 'rock')
        mb.box(*(c + ea * (-w / 2 - 0.06) - en * 0.0), *(c + ea * (w / 2 + 0.06) + en * 0.05 + Vector((0, 0, -0.05))), frame_col, 'rock') if False else None
        lo = c + ea * (-w / 2 - 0.05) + Vector((0, 0, -0.05))
        hi = c + ea * (w / 2 + 0.05) + en * 0.05
        mb.box(min(lo.x, hi.x), min(lo.y, hi.y), lo.z, max(lo.x, hi.x), max(lo.y, hi.y), c.z, frame_col, 'rock')
    # parmaklık
    mb.beam(c + up * 0.01, c + up * (h + w / 2 - 0.01), 0.018, 0.01, en, (0.12, 0.1, 0.09), 'metal')
    mb.beam(c + up * (h * 0.55) - ea * (w / 2), c + up * (h * 0.55) + ea * (w / 2), 0.018, 0.01, en, (0.12, 0.1, 0.09), 'metal')

def timber_window(mb, c, ea, en, w, h, paint):
    """Ahşap çerçeveli pencere + boyalı kepenkler. c = merkez"""
    c, ea, en = Vector(c), Vector(ea), Vector(en)
    up = Vector((0, 0, 1))
    pts = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    mb.prism(pts, c, ea, up, en, -0.02, 0.004, (1.0, 0.55, 0.22), 'glass')
    fw = 0.035
    wood = (0.25, 0.15, 0.08)
    mb.beam(c - ea * (w / 2 + fw / 2) - up * (h / 2 + fw), c - ea * (w / 2 + fw / 2) + up * (h / 2 + fw), fw, 0.03, en, wood, 'wood')
    mb.beam(c + ea * (w / 2 + fw / 2) - up * (h / 2 + fw), c + ea * (w / 2 + fw / 2) + up * (h / 2 + fw), fw, 0.03, en, wood, 'wood')
    mb.beam(c - ea * (w / 2 + fw) + up * (h / 2 + fw / 2), c + ea * (w / 2 + fw) + up * (h / 2 + fw / 2), fw, 0.03, en, wood, 'wood')
    mb.beam(c - ea * (w / 2 + fw * 1.6) - up * (h / 2 + fw / 2), c + ea * (w / 2 + fw * 1.6) - up * (h / 2 + fw / 2), fw * 1.2, 0.05, en, wood, 'wood')
    mb.beam(c - up * (h / 2), c + up * (h / 2), 0.018, 0.012, en, wood, 'wood')
    mb.beam(c - ea * (w / 2), c + ea * (w / 2), 0.018, 0.012, en, wood, 'wood')
    for s in (-1, 1):
        sc_ = c + ea * s * (w / 2 + fw + w * 0.26)
        mb.obox(sc_ + en * 0.02, ea * (w * 0.25), up * (h / 2 + 0.01), en * 0.012, paint, 'woodh')
        for k in (-1, 0, 1):
            mb.beam(sc_ + ea * (k * w * 0.16) - up * (h / 2), sc_ + ea * (k * w * 0.16) + up * (h / 2), 0.006, 0.034, en, tuple(v * 0.6 for v in paint), 'wood')

def nordic_shield(mb, center, ea, en, r, tc):
    """Dövme demir çemberli, çelik göbekli ve perçinli kuzey klan kalkanı."""
    c, ea, en = Vector(center), Vector(ea).normalized(), Vector(en).normalized()
    up = Vector((0, 0, 1))
    # Dış demir çember + boyalı ahşap gövde
    mb.cyl(c, c + en * 0.022, r, r, 16, (0.20, 0.21, 0.24), 'metal')
    mb.cyl(c + en * 0.014, c + en * 0.028, r * 0.88, r * 0.88, 16, tc['paint'], 'woodh')
    # Çapraz klan altın kuşağı
    mb.obox(c + en * 0.029, ea * (r * 0.84), up * (r * 0.14), en * 0.005, (0.82, 0.64, 0.22), 'gold')
    mb.obox(c + en * 0.029, ea * (r * 0.14), up * (r * 0.84), en * 0.005, (0.82, 0.64, 0.22), 'gold')
    # Orta çelik göbek (umbo)
    mb.sphere(c + en * 0.028, r * 0.28, (1.0, 1.0, 0.72), (0.64, 0.66, 0.70), 'metal', 10, 6)
    for k in range(6):
        a = k * math.pi / 3.0
        rp = c + ea * (math.cos(a) * r * 0.92) + up * (math.sin(a) * r * 0.92) + en * 0.026
        mb.sphere(rp, r * 0.06, (1, 1, 1), (0.76, 0.60, 0.22), 'gold', 5, 3)


def nordic_rune_sigil(mb, center, ea, en, s=0.14):
    """Kuzey klan rün kabartması (ᛟ / ᛏ geometrik oyma altın-bronz arma)."""
    c, ea, en = Vector(center), Vector(ea).normalized(), Vector(en).normalized()
    up = Vector((0, 0, 1))
    gold = (0.86, 0.66, 0.22)
    iron = (0.16, 0.17, 0.20)
    mb.obox(c + en * 0.012, ea * (s * 1.15), up * (s * 1.15), en * 0.012, iron, 'metal')
    # Elmas rün kolları
    pts = [
        (c - up * s, c + ea * (s * 0.65)),
        (c + ea * (s * 0.65), c + up * s),
        (c + up * s, c - ea * (s * 0.65)),
        (c - ea * (s * 0.65), c - up * s),
        (c - up * (s * 0.95), c + up * (s * 0.95)),
    ]
    for a, b in pts:
        mb.beam(a + en * 0.022, b + en * 0.022, s * 0.19, 0.014, en, gold, 'gold')


def iron_brazier(mb, pos, scale=1.0):
    """Dövme demir ayaklı kuzey ateş çanağı (canlı meşale alevi oturacağı sıcak korlu çanak)."""
    p = Vector(pos)
    iron = (0.16, 0.17, 0.20)
    for k in range(4):
        a = k * math.pi / 2.0 + math.pi / 4.0
        b0 = p + Vector((math.cos(a) * 0.13 * scale, math.sin(a) * 0.13 * scale, 0.0))
        b1 = p + Vector((math.cos(a) * 0.06 * scale, math.sin(a) * 0.06 * scale, 0.26 * scale))
        mb.cyl(b0, b1, 0.016 * scale, 0.013 * scale, 6, iron, 'metal')
    mb.lathe([(0.0, 0.0), (0.09 * scale, 0.01 * scale), (0.15 * scale, 0.08 * scale),
              (0.165 * scale, 0.12 * scale), (0.145 * scale, 0.13 * scale), (0.0, 0.09 * scale)],
             p + Vector((0, 0, 0.23 * scale)), 16, iron, 'metal')
    # Sıcak parlayan kor yatağı
    mb.sphere(p + Vector((0, 0, 0.34 * scale)), 0.11 * scale, (1.0, 1.0, 0.45), (1.0, 0.46, 0.08), 'lamp', 10, 6)
    return p + Vector((0, 0, 0.37 * scale))


def wall_torch_sconce(mb, wall_pt, out_dir):
    """Duvara perçinli dövme demir meşale kolu + sıcak kor başlığı."""
    p = Vector(wall_pt)
    n = Vector(out_dir).normalized()
    iron = (0.14, 0.15, 0.18)
    mb.obox(p + n * 0.015, Vector((0.03, 0.03, 0.0)) * 0.0 + n.cross(Vector((0, 0, 1))).normalized() * 0.035,
            Vector((0, 0, 0.08)), n * 0.015, iron, 'metal')
    tip = p + n * 0.16 + Vector((0, 0, 0.12))
    mb.cyl(p + n * 0.02 - Vector((0, 0, 0.04)), tip, 0.018, 0.026, 8, iron, 'metal')
    mb.lathe([(0.022, 0.0), (0.058, 0.05), (0.064, 0.075), (0.048, 0.075)], tip, 12, iron, 'metal')
    mb.sphere(tip + Vector((0, 0, 0.06)), 0.042, (1.0, 1.0, 0.85), (1.0, 0.56, 0.12), 'lamp', 8, 5)
    return tip + Vector((0, 0, 0.08))


# Hasar durumları: ad → (canın üst eşiği, kiremit düşme oranı, şiddet)
DAMAGE_STATES = {'intact': (1.0, 0.0, 0.0), 'damaged': (0.66, 0.14, 0.45), 'ruined': (0.33, 0.5, 1.0)}

def damage_layer(mb, state, cx, cy, hw, top, rng, faces=((1, 0), (0, 1))):
    """Yapının üstüne hasar katmanı: dibinde moloz halkası (taş + kiremit kırıkları), görünür yüzlerde (oyunda +x/+y)
    zikzak çatlaklar ve is lekeleri, yanmış/devrilmiş kirişler. Ateş/duman noktalarını döndürür (oyun koordinatı)."""
    sev = DAMAGE_STATES[state][2]
    if sev <= 0:
        return []
    fires = []
    # 1) moloz: yapının çevresinde, öndeki yüzlere yığılmış
    for _ in range(int(26 + 60 * sev)):
        a = rng.uniform(-0.6, 2.2)          # ağırlıkla ön (kameraya bakan) taraf
        d = hw * rng.uniform(0.98, 1.3 + 0.3 * rng.random() ** 2)
        px, py = cx + math.cos(a) * d, cy + math.sin(a) * d
        sz = rng.uniform(0.06, 0.17) * (0.8 + 0.5 * sev)
        if rng.random() < 0.3:
            col = jit((0.36, 0.12, 0.07), rng, 0.15)
            mb.rock((px, py, sz * 0.25), (sz, sz * 0.7, sz * 0.25), col, 'tile', 1, rng)
        else:
            col = jit((0.5, 0.47, 0.42), rng, 0.12)
            mb.rock((px, py, sz * 0.35), (sz, sz * 0.8, sz * 0.55), col, 'rock', 1, rng)
    # 2) çatlaklar ve is: görünür duvarlarda
    up = Vector((0, 0, 1))
    for fx, fy in faces:
        nrm = Vector((fx, fy, 0))
        tan = Vector((-fy, fx, 0))
        base = Vector((cx, cy, 0)) + nrm * (hw + 0.006)
        for _ in range(1 + int(2 * sev)):
            p = base + tan * rng.uniform(-hw * 0.8, hw * 0.8) + up * rng.uniform(0.3, top * 0.55)
            w = 0.045 * (0.6 + sev)
            for _seg in range(rng.randint(3, 5)):
                q = p + tan * rng.uniform(-0.09, 0.09) + up * rng.uniform(0.09, 0.17)
                mb.beam(p, q, w, 0.012, nrm, (0.06, 0.05, 0.045), 'rock')
                w *= 0.8
                p = q
        for _ in range(int(1 + 3 * sev)):
            c = base + nrm * 0.002 + tan * rng.uniform(-hw * 0.7, hw * 0.7) + up * rng.uniform(top * 0.35, top * 0.9)
            r = rng.uniform(0.12, 0.26) * (0.6 + 0.6 * sev)
            pts = []
            for k in range(9):
                t = k / 9 * 2 * math.pi
                rr = r * rng.uniform(0.6, 1.0)
                pts.append(c + tan * (math.cos(t) * rr) + up * (math.sin(t) * rr * 1.5 + r * 0.4))
            mb.add(pts, [list(range(9)), list(range(8, -1, -1))], (0.03, 0.027, 0.025), 'plaster')
            if sev >= 1 and rng.random() < 0.6:
                fires.append(tuple(c + nrm * 0.05))
    # 3) yanmış kirişler: duvara yaslanmış veya yerde
    for _ in range(int(1 + 5 * sev)):
        a = rng.uniform(-0.3, 1.9)
        b0 = Vector((cx + math.cos(a) * hw * 1.05, cy + math.sin(a) * hw * 1.05, 0.02))
        lean = rng.uniform(0.25, 0.75) * top * (0.5 if sev < 1 else 0.35)
        b1 = b0 + Vector((math.cos(a) * rng.uniform(0.1, 0.45), math.sin(a) * rng.uniform(0.1, 0.45), 0)) \
            + Vector((-math.sin(a), math.cos(a), 0)) * rng.uniform(-0.3, 0.3)
        b1.z = lean if rng.random() < 0.5 else 0.05
        mb.beam(b0, b1, 0.07, 0.055, Vector((0, 0, 1)), jit((0.11, 0.075, 0.05), rng, 0.2), 'wood')
    if sev >= 1:
        fires.append((cx + hw * 1.1, cy + hw * 0.3, 0.1))
    return fires

def build_tower(coll, team, level, state='intact'):
    tc = TEAM[team]
    rng = random.Random(5)
    drop = DAMAGE_STATES[state][1]
    holes = [(rng.uniform(-0.5, 0.5), rng.uniform(0.2, 0.8)) for _ in range(1 + int(drop * 8))]
    mb = MB()
    X, Y = 7.0, 7.0
    hw = 0.85
    Hs = 1.3 + 0.24 * (level - 1)
    stories = 2 if level >= 4 else 1
    SH = 1.0
    o = 0.1

    # Eğimli taş istinat temeli (battered foundation — dik kutu yerine %14 eğimli kesme taş kaide!)
    battered_base(mb, X, Y, hw + 0.04, hw + 0.04, -0.02, 0.24, (0.48, 0.45, 0.41), flare=0.14, mat='rock')
    mb.box(X - hw, Y - hw, 0.22, X + hw, Y + hw, Hs, (0.64, 0.59, 0.50), "stone")
    # Sv.3+ taş avlu döşemesi
    if level >= 3:
        for sx in (-1, 0, 1):
            for sy in (-1, 0, 1):
                if sx == 0 and sy == 0:
                    continue
                px, py = X + sx * (hw + 0.34), Y + sy * (hw + 0.34)
                mb.box(px - 0.14, py - 0.14, 0.0, px + 0.14, py + 0.14, 0.018, warm_stone_col(rng, (0.52, 0.49, 0.44), 0.08), 'rock')
    # Köşe taşları
    z, i = 0.22, 0
    while z < Hs - 0.02:
        hgt = min(0.2, Hs - z)
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx, cy = X + sx * hw, Y + sy * hw
                lx, ly = (0.36, 0.2) if i % 2 == 0 else (0.2, 0.36)
                x0, x1 = sorted([cx - sx * lx, cx + sx * 0.03])
                y0, y1 = sorted([cy - sy * ly, cy + sy * 0.03])
                g = rng.uniform(0.85, 1.05)
                mb.box(x0, y0, z + 0.006, x1, y1, z + hgt - 0.006, (0.56 * g, 0.53 * g, 0.48 * g), "rock")
        z += hgt
        i += 1

    # Kapı (+Y yüzü): kemer taşları, ahşap kapı, demir kuşaklar
    fy = Y + hw
    ex, ez, ey = Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0))
    dw, dh = 0.3, 0.62
    pts = [(-dw, 0), (dw, 0), (dw, dh)]
    for k in range(1, 12):
        t = k / 12 * math.pi
        pts.append((math.cos(t) * dw, dh + math.sin(t) * dw))
    pts.append((-dw, dh))
    mb.prism(pts, (X, fy, 0.22), ex, ez, ey, -0.03, 0.0, (0.05, 0.035, 0.025), 'plain')
    door = [(-dw + 0.02, 0), (dw - 0.02, 0), (dw - 0.02, dh)]
    for k in range(1, 12):
        t = k / 12 * math.pi
        door.append((math.cos(t) * (dw - 0.02), dh + math.sin(t) * (dw - 0.02)))
    door.append((-dw + 0.02, dh))
    mb.prism(door, (X, fy, 0.22), ex, ez, ey, -0.02, 0.012, (0.40, 0.24, 0.12), 'wood')
    for px in (-0.15, 0.0, 0.15):
        mb.box(X + px - 0.005, fy + 0.012, 0.23, X + px + 0.005, fy + 0.016, 0.22 + dh + math.sqrt(max(0, dw ** 2 - px ** 2)) - 0.03, (0.12, 0.07, 0.04), 'wood')
    for zb in (0.4, 0.7):
        mb.box(X - dw + 0.03, fy + 0.012, zb, X + dw - 0.03, fy + 0.028, zb + 0.045, (0.15, 0.15, 0.16), 'metal')
        for px in (-0.2, 0.0, 0.2):
            mb.sphere((X + px, fy + 0.03, zb + 0.022), 0.012, (1, 1, 1), (0.2, 0.2, 0.2), 'metal', 6, 4)
    mb.lathe([(0.035, -0.005), (0.042, 0), (0.042, 0.006), (0.035, 0.011)], (0, 0, 0), 12, (0.55, 0.42, 0.15), 'gold',
             closed=True, xf=Matrix.Translation((X + 0.17, fy + 0.04, 0.6)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    for k in range(9):
        t0, t1 = k / 9 * math.pi, (k + 1) / 9 * math.pi
        tm = (t0 + t1) / 2
        rr = dw + 0.07
        cc = Vector((X, fy + 0.025, 0.22 + dh)) + ex * (math.cos(tm) * rr) + ez * (math.sin(tm) * rr)
        radial = ex * math.cos(tm) + ez * math.sin(tm)
        tang = ex * -math.sin(tm) + ez * math.cos(tm)
        mb.obox(cc, radial * 0.07, tang * (rr * (t1 - t0) / 2 - 0.006), ey * 0.03, jit((0.70, 0.67, 0.61), rng, 0.08), 'rock')
    for sx in (-1, 1):
        for k, (z0, z1) in enumerate(((0.22, 0.44), (0.44, 0.64), (0.64, 0.84))):
            wdt = 0.13 if k % 2 == 0 else 0.1
            x0, x1 = sorted([X + sx * dw, X + sx * (dw + wdt)])
            mb.box(x0, fy - 0.01, z0 + 0.005, x1, fy + 0.035, z1 - 0.005, jit((0.70, 0.67, 0.61), rng, 0.08), 'rock')
    mb.box(X - 0.42, fy, -0.01, X + 0.42, fy + 0.28, 0.1, (0.56, 0.54, 0.5), 'rock')

    # Fenerler (kapı yanları) + dövme demir avlu ateş çanakları + duvar meşaleleri + nokta ışıklar
    lantern_pts = []
    torch_pts = []
    for sx in (-1, 1):
        lp = Vector((X + sx * 0.55, fy + 0.13, 0.98))
        mb.beam(Vector((X + sx * 0.55, fy, 1.08)), lp + Vector((0, 0, 0.1)), 0.02, 0.02, (1, 0, 0), (0.1, 0.1, 0.1), 'metal')
        mb.box(lp.x - 0.05, lp.y - 0.05, lp.z - 0.07, lp.x + 0.05, lp.y + 0.05, lp.z + 0.06, (1.0, 0.62, 0.25), 'lamp')
        for cx, cy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
            mb.box(lp.x + cx * 0.05 - 0.008, lp.y + cy * 0.05 - 0.008, lp.z - 0.08, lp.x + cx * 0.05 + 0.008, lp.y + cy * 0.05 + 0.008, lp.z + 0.07, (0.08, 0.08, 0.08), 'metal')
        mb.lathe([(0.075, 0.0), (0.0, 0.07)], (lp.x, lp.y, lp.z + 0.06), 4, (0.08, 0.08, 0.08), 'metal', smooth=False)
        L = bpy.data.lights.new(f'lamp{sx}', 'POINT')
        L.energy = 8.5
        L.color = (1.0, 0.54, 0.18)
        L.shadow_soft_size = 0.07
        lo = bpy.data.objects.new(f'lamp{sx}', L)
        lo.location = lp + Vector((0, 0.09, 0))
        coll.objects.link(lo)
        lo.parent = MIRROR
        lantern_pts.append(lp)
        torch_pts.append(lp + Vector((0, 0.01, 0.02)))

    # Avlu girişi yanında dövme demir ateş çanağı (Sv.4+ ikili ateş çanağı!)
    if state != 'ruined':
        brazier_xs = (-0.68, 0.68) if level >= 4 else (-0.68,)
        for bi, bsx in enumerate(brazier_xs):
            bp_l = iron_brazier(mb, (X + bsx, fy + 0.30, 0.0), scale=0.92)
            torch_pts.append(bp_l)
            add_warm_point_light(coll, f'brazier_{bi}', bp_l + Vector((0, 0.04, 0.08)), energy=10.0)
        # Yan duvar (+X) meşale kolu
        tp_x = wall_torch_sconce(mb, (X + hw, Y + 0.42, Hs - 0.34), (1, 0, 0))
        torch_pts.append(tp_x)

    # Taş duvar üzerinde rölyef yontma kaya blokları + demir perçinli köşe köşebentleri
    for z_band in (0.48, Hs - 0.14):
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx, cy = X + sx * (hw + 0.022), Y + sy * (hw + 0.022)
                mb.box(cx - 0.04, cy - 0.04, z_band, cx + 0.04, cy + 0.04, z_band + 0.06, (0.16, 0.17, 0.20), 'metal')
    # Kapı yanlarına asılı klan kalkanları (seviye 1+)
    nordic_shield(mb, (X - 0.62, fy + 0.012, 0.56), (1, 0, 0), (0, 1, 0), 0.14, tc)
    nordic_shield(mb, (X + 0.62, fy + 0.012, 0.56), (1, 0, 0), (0, 1, 0), 0.14, tc)
    if level >= 2:
        nordic_shield(mb, (X + hw + 0.012, Y - 0.44, 0.68), (0, -1, 0), (1, 0, 0), 0.15, tc)

    # Taş pencereler
    window_arch(mb, (X + hw, Y, Hs - 0.62), (0, -1, 0), (1, 0, 0), 0.24, 0.26)
    if level >= 2:
        window_arch(mb, (X + hw, Y + 0.45, 0.5), (0, -1, 0), (1, 0, 0), 0.16, 0.2, glow=False)
    if level >= 3:
        window_arch(mb, (X, fy, Hs - 0.48), (1, 0, 0), (0, 1, 0), 0.18, 0.18)

    # Ahşap kuşak ve çıkma kirişleri
    mb.box(X - hw - 0.05, Y - hw - 0.05, Hs, X + hw + 0.05, Y + hw + 0.05, Hs + 0.14, (0.33, 0.2, 0.1), 'woodh')
    for t in np.linspace(-hw + 0.1, hw - 0.1, 6):
        mb.box(X + t - 0.04, Y + hw, Hs + 0.03, X + t + 0.04, Y + hw + 0.16, Hs + 0.13, (0.3, 0.18, 0.09), 'wood')
        mb.box(X + hw, Y + t - 0.04, Hs + 0.03, X + hw + 0.16, Y + t + 0.04, Hs + 0.13, (0.3, 0.18, 0.09), 'wood')

    # Ahşap çatkılı katlar
    z = Hs + 0.14
    banner_top = None
    W = hw + o
    for s in range(stories):
        mb.box(X - W, Y - W, z, X + W, Y + W, z + SH, (0.93, 0.88, 0.76), 'plaster')
        wood = (0.24, 0.14, 0.07)
        for face_n, ea, origin in (((0, 1, 0), (1, 0, 0), (X, Y + W, 0)), ((1, 0, 0), (0, -1, 0), (X + W, Y, 0))):
            n_ = Vector(face_n)
            ea_ = Vector(ea)
            O = Vector(origin)
            P = lambda u, zz: O + ea_ * u + Vector((0, 0, zz))
            for u in (-W + 0.045, 0.0, W - 0.045):
                mb.beam(P(u, z), P(u, z + SH), 0.09, 0.03, n_, wood, 'wood')
            mb.beam(P(-W, z + 0.045), P(W, z + 0.045), 0.09, 0.03, n_, wood, 'woodh')
            mb.beam(P(-W, z + SH - 0.045), P(W, z + SH - 0.045), 0.09, 0.03, n_, wood, 'woodh')
            for sgn in (-1, 1):
                mb.beam(P(sgn * (W - 0.09), z + 0.09), P(sgn * (W - 0.32), z + SH - 0.09), 0.07, 0.028, n_, wood, 'wood')
                mb.beam(P(sgn * 0.05, z + 0.09), P(sgn * 0.26, z + SH - 0.09), 0.07, 0.028, n_, wood, 'wood')
                timber_window(mb, P(sgn * 0.47, z + SH * 0.54) + n_ * 0.01, ea_, n_, 0.2, 0.34, tc['paint'])
        mb.box(X - W - 0.03, Y - W - 0.03, z + SH, X + W + 0.03, Y + W + 0.03, z + SH + 0.08, (0.3, 0.18, 0.09), 'woodh')
        if s == 0:
            banner_top = z + SH - 0.1
        z += SH + 0.08

    # Çatı
    zTop = z
    rx = W + 0.32
    ry0, ry1 = Y - W - 0.32, Y + W + 0.28
    rh = 1.35
    th = 0.07
    zE = zTop + th - rh * (1 - W / rx)
    roofZ = lambda dx: zE + rh * (1 - abs(dx) / rx)
    # kalkan duvarları
    for sy, yy in ((1, Y + W), (-1, Y - W)):
        pts = [(-W, zTop), (W, zTop), (0, roofZ(0) - th - 0.01)]
        mb.prism(pts, (X, 0, 0), (1, 0, 0), (0, 0, 1), (0, sy, 0), yy - sy * 0.08 if sy > 0 else -yy - 0.0, yy if sy > 0 else -yy + 0.08, (0.93, 0.88, 0.76), 'plaster') if False else None
        O = Vector((X, yy, 0))
        tri = [O + Vector((-W, 0, zTop)), O + Vector((W, 0, zTop)), O + Vector((0, 0, roofZ(0) - th - 0.01))]
        back = [p - Vector((0, sy * 0.08, 0)) for p in tri]
        mb.add(tri + back, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], (0.93, 0.88, 0.76), 'plaster')
        if sy > 0:
            n_ = Vector((0, 1, 0))
            wood = (0.24, 0.14, 0.07)
            mb.beam(O + Vector((0, 0, zTop)), O + Vector((0, 0, roofZ(0) - th - 0.02)), 0.09, 0.03, n_, wood, 'wood')
            mb.beam(O + Vector((-W * 0.55, 0, zTop + 0.05)), O + Vector((-0.06, 0, roofZ(0) - th - 0.3)), 0.07, 0.03, n_, wood, 'wood')
            mb.beam(O + Vector((W * 0.55, 0, zTop + 0.05)), O + Vector((0.06, 0, roofZ(0) - th - 0.3)), 0.07, 0.03, n_, wood, 'wood')
            timber_window(mb, O + Vector((-0.3, 0.01, zTop + 0.3)), (1, 0, 0), n_, 0.13, 0.2, tc['paint'])
            timber_window(mb, O + Vector((0.3, 0.01, zTop + 0.3)), (1, 0, 0), n_, 0.13, 0.2, tc['paint'])
    # çatı tabakaları + kiremitler
    for sgn in (-1, 1):
        A0 = Vector((X, ry0, zE + rh))
        A1 = Vector((X, ry1, zE + rh))
        B1 = Vector((X + sgn * rx, ry1, zE))
        B0 = Vector((X + sgn * rx, ry0, zE))
        s_ = (B0 - A0).normalized()
        n_ = Vector((sgn * rh, 0, rx)).normalized()
        top = [A0, A1, B1, B0]
        bot = [p - n_ * th for p in top]
        mb.add(top + bot, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], tuple(c * (1 - 0.75 * min(1, drop * 2)) for c in (0.28, 0.17, 0.09)), 'woodh')
        Ls = (B0 - A0).length
        if drop > 0:
            # Kiremitlerin döküldüğü yerde açığa çıkan kömürleşmiş ahşap mertekler ve latalar
            char_w = (0.14, 0.09, 0.055)
            for r_i in range(6):
                yy = ry0 + 0.15 + r_i * (ry1 - ry0 - 0.30) / 5.0
                mb.beam(Vector((X, yy, zE + rh)) + n_ * 0.008, Vector((X + sgn * rx, yy, zE)) + n_ * 0.008, 0.055, 0.035, n_, char_w, 'wood')
            for d_f in (0.28, 0.56, 0.82):
                p0 = Vector((X, ry0 + 0.06, zE + rh)) + s_ * (Ls * d_f) + n_ * 0.016
                p1 = Vector((X, ry1 - 0.06, zE + rh)) + s_ * (Ls * d_f) + n_ * 0.016
                mb.beam(p0, p1, 0.035, 0.022, n_, (0.18, 0.11, 0.065), 'woodh')
        rows = int(Ls / 0.16)
        st = (s_ + n_ * 0.14).normalized()
        nt_ = (n_ - st * n_.dot(st)).normalized()
        for r_ in range(rows):
            d = (r_ + 0.5) * Ls / rows
            off = 0.075 if r_ % 2 else 0.0
            y = ry0 + 0.04 + off
            while y < ry1 - 0.04:
                cc = Vector((X, y, zE + rh)) + s_ * d + n_ * 0.03
                col = tuple(c * rng.uniform(0.78, 1.18) for c in tc['roof'])
                if drop > 0:
                    # kiremit delikleri kümelenir (çatı bütün olarak değil, yer yer çöker)
                    hy = (y - ry0) / max(1e-3, ry1 - ry0) - 0.5
                    hd = min(math.hypot(hy - h0, d / Ls - h1) for h0, h1 in holes)
                    if hd < drop * 0.45 + rng.uniform(-0.05, 0.05):
                        y += 0.15
                        continue
                    col = tuple(c * (1 - 0.35 * drop * rng.random()) for c in col)
                if rng.random() < 0.035:
                    col = tuple(c * 0.55 + 0.08 for c in tc['roof'])
                mb.obox(cc, st * 0.105, Vector((0, 0.07, 0)), nt_ * 0.016, col, 'tile')
                y += 0.15
        # saçak tahtaları + Northgard çapraz ejderha/kuzgun alın uçları (finials)
        mb.beam(Vector((X, ry1 + 0.01, zE + rh + 0.03)), Vector((X + sgn * (rx + 0.03), ry1 + 0.01, zE - 0.04)), 0.13, 0.05, (0, 1, 0), (0.26, 0.15, 0.08), 'wood')
        # Mahya tepesinde çapraz ahşap kuzey alın boynuzları
        mb.beam(Vector((X - sgn * 0.02, ry1 + 0.015, zE + rh - 0.02)),
                Vector((X + sgn * 0.24, ry1 + 0.05, zE + rh + 0.30)), 0.075, 0.04, (0, 1, 0), (0.24, 0.14, 0.07), 'wood')
        mb.sphere((X + sgn * 0.25, ry1 + 0.05, zE + rh + 0.31), 0.038, (1, 1, 1), (0.82, 0.64, 0.22), 'gold', 8, 5)
    # Ön alın duvarında klan rün kabartması (ᛟ)
    nordic_rune_sigil(mb, (X, Y + W + 0.015, zTop + 0.68), (1, 0, 0), (0, 1, 0), s=0.14)
    nordic_rune_sigil(mb, (X + W + 0.015, Y, Hs + 0.14 + SH * 0.50), (0, -1, 0), (1, 0, 0), s=0.13)
    for k in range(int((ry1 - ry0) / 0.2) + 1):
        yy = ry0 + k * 0.2
        mb.cyl((X, yy, zE + rh + 0.02), (X, min(ry1, yy + 0.21), zE + rh + 0.02), 0.075, 0.07, 10, tuple(c * 0.75 for c in tc['roof']), 'tile')

    # Baca
    cx0, cx1, cy0, cy1 = X + 0.38, X + 0.68, Y - 0.6, Y - 0.3
    ctop = zE + rh + 0.55
    mb.box(cx0, cy0, roofZ(0.38) - 0.3, cx1, cy1, ctop, (0.66, 0.6, 0.52), "stone")
    mb.box(cx0 - 0.05, cy0 - 0.05, ctop, cx1 + 0.05, cy1 + 0.05, ctop + 0.08, (0.55, 0.53, 0.5), 'rock')
    mb.box(cx0 + 0.04, cy0 + 0.04, ctop + 0.079, cx1 - 0.04, cy1 - 0.04, ctop + 0.082, (0.02, 0.02, 0.02), 'plain')
    chimney = Vector(((cx0 + cx1) / 2, (cy0 + cy1) / 2, ctop + 0.12))

    # Sancak
    by = Y + W + 0.045
    bpts = [(-0.17, 0), (0.17, 0), (0.17, -0.85), (0.0, -0.7), (-0.17, -0.85)]
    mb.prism(bpts, (X, by, banner_top), (1, 0, 0), (0, 0, 1), (0, 1, 0), -0.006, 0.006, tc['cloth'], 'cloth')
    mb.cyl((X - 0.22, by + 0.01, banner_top + 0.01), (X + 0.22, by + 0.01, banner_top + 0.01), 0.018, None, 8, (0.3, 0.18, 0.09), 'woodh')
    for sx in (-1, 1):
        mb.sphere((X + sx * 0.23, by + 0.01, banner_top + 0.01), 0.025, (1, 1, 1), (0.8, 0.6, 0.2), 'gold', 8, 5)
    mb.cyl((X, by + 0.006, banner_top - 0.36), (X, by + 0.014, banner_top - 0.36), 0.09, None, 20, (0.85, 0.65, 0.22), 'gold')
    mb.prism([(-0.035, -0.06), (0.035, -0.06), (0.035, 0.0), (0.06, 0.0), (0.0, 0.07), (-0.06, 0.0), (-0.035, 0.0)],
             (X, by + 0.014, banner_top - 0.36), (1, 0, 0), (0, 0, 1), (0, 1, 0), 0, 0.006, tc['cloth'], 'cloth')
    if level >= 3:
        bx = X + W + 0.045
        mb.prism(bpts, (bx, Y, banner_top), (0, -1, 0), (0, 0, 1), (1, 0, 0), -0.006, 0.006, tc['cloth'], 'cloth')
        mb.cyl((bx, Y - 0.06, banner_top - 0.36), (bx + 0.008, Y - 0.06, banner_top - 0.36), 0.08, None, 20, (0.85, 0.65, 0.22), 'gold')

    # İskele (+X tarafı)
    pz = Hs * 0.68
    sx0, sx1, sy0, sy1 = X + hw + 0.12, X + hw + 0.62, Y - 0.6, Y + 0.6
    for (px, py) in [(sx0, sy0), (sx1, sy0), (sx1, sy1), (sx0, sy1)]:
        mb.box(px - 0.035, py - 0.035, 0, px + 0.035, py + 0.035, pz + 0.38, (0.38, 0.25, 0.13), 'wood')
    for k in range(6):
        y0 = sy0 - 0.06 + k * 0.21
        mb.box(sx0 - 0.05, y0, pz, sx1 + 0.05, y0 + 0.19, pz + 0.04, jit((0.5, 0.34, 0.18), rng, 0.12), 'woodh')
    mb.beam((sx1, sy1, pz + 0.34), (sx1, sy0, pz + 0.34), 0.05, 0.04, (1, 0, 0), (0.36, 0.23, 0.12), 'woodh')
    mb.beam((sx1, sy1, 0.1), (sx1, sy0, pz - 0.05), 0.06, 0.035, (1, 0, 0), (0.33, 0.21, 0.11), 'wood')
    mb.beam((sx0, sy1, 0.1), (sx1, sy1, pz - 0.05), 0.06, 0.035, (0, 1, 0), (0.33, 0.21, 0.11), 'wood')
    crate(mb, sx0 + 0.25, sy0 + 0.25, 0.13, z=pz + 0.04)
    # merdiven
    lx = sx1 + 0.08
    for sy_ in (sy1 - 0.05, sy1 - 0.35):
        mb.beam((lx + 0.25, sy_, 0.0), (lx, sy_, pz + 0.3), 0.04, 0.035, (0, 1, 0), (0.4, 0.27, 0.14), 'wood')
    for k in range(1, 7):
        t = k / 7
        p = Vector((lx + 0.25 * (1 - t), 0, pz * t + 0.3 * t))
        mb.cyl((p.x, sy1 - 0.05, p.z), (p.x, sy1 - 0.35, p.z), 0.014, None, 6, (0.4, 0.27, 0.14), 'woodh')

    # Bayrak (seviye 2+)
    if level >= 2:
        fp = Vector((X, ry1 - 0.12, zE + rh + 0.05))
        top = fp + Vector((0, 0, 0.95))
        mb.cyl(fp, top, 0.018, 0.014, 8, (0.3, 0.2, 0.1), 'wood')
        mb.sphere(top + Vector((0, 0, 0.03)), 0.035, (1, 1, 1), (0.9, 0.7, 0.25), 'gold', 8, 5)
        nu, nv = 10, 5
        V, Fc = [], []
        for i in range(nu + 1):
            for j in range(nv + 1):
                u, v = i / nu * 0.62, j / nv * 0.36
                V.append(top + Vector((u * 0.85, -u * 0.5, -0.05 - v)) + Vector((0, 0, 0)) + Vector((0.03, 0.05, 0)) * math.sin(u * 9))
        for i in range(nu):
            for j in range(nv):
                a = i * (nv + 1) + j
                Fc.append((a, a + nv + 1, a + nv + 2, a + 1))
        mb.add(V, Fc, tc['cloth'], 'cloth', True)
    if level >= 5:
        fp = Vector((X, ry0 + 0.12, zE + rh + 0.05))
        mb.cyl(fp, fp + Vector((0, 0, 0.7)), 0.016, 0.012, 8, (0.3, 0.2, 0.1), 'wood')
        mb.add([fp + Vector((0, 0, 0.68)), fp + Vector((0.4, -0.25, 0.6)), fp + Vector((0, 0, 0.45))], [(0, 1, 2)], (0.85, 0.65, 0.22), 'cloth')

    # Sv.2: Kalkanlı ahşap siper balkonu (kapı üstü çıkma galeri)
    if level == 2:
        mb.box(X - 0.56, Y + hw, Hs - 0.08, X + 0.56, Y + hw + 0.28, Hs + 0.04, (0.36, 0.23, 0.12), 'woodh')
        mb.box(X - 0.58, Y + hw + 0.24, Hs + 0.04, X + 0.58, Y + hw + 0.30, Hs + 0.34, (0.42, 0.27, 0.14), 'wood')
        for sx in (-0.34, 0.0, 0.34):
            nordic_shield(mb, (X + sx, Y + hw + 0.31, Hs + 0.19), (1, 0, 0), (0, 1, 0), 0.12, tc)

    # Sv.3..5: Konsollu Taş Köşe Burçları (crenellated_turret: kiremit halkalı çatı + sıcak mazgal + altın alem!)
    if level == 3:
        # Sv.3: Tek büyük yan taş burç (arka-sol)
        crenellated_turret(mb, X - hw - 0.10, Y + hw - 0.10, 0.36, 0.32, 0.0, Hs + 0.92, 0.68, tc, rng, gold_finial=False, coll=coll)
    elif level == 4:
        # Sv.4: Çift karşılıklı taş burç (ön-sol & arka-sağ)
        crenellated_turret(mb, X - hw - 0.10, Y + hw - 0.10, 0.36, 0.32, 0.0, Hs + 1.38, 0.72, tc, rng, gold_finial=True, coll=coll)
        crenellated_turret(mb, X + hw + 0.10, Y - hw + 0.10, 0.36, 0.32, 0.0, Hs + 1.38, 0.72, tc, rng, gold_finial=True, coll=coll)
    elif level >= 5:
        # Sv.5: 4 Köşe Burçlu Kraliyet Hisarı!
        for sx in (-1, 1):
            for sy in (-1, 1):
                crenellated_turret(mb, X + sx * (hw + 0.12), Y + sy * (hw + 0.12), 0.35, 0.31, 0.0, Hs + 1.62, 0.78, tc, rng, gold_finial=True, coll=coll)
        # Kraliyet taç/ejderha tepe alemi
        crown_z = zE + rh + 0.18
        mb.cyl((X, Y, zE + rh), (X, Y, crown_z + 0.32), 0.032, 0.018, 8, (0.88, 0.68, 0.22), 'gold')
        mb.sphere((X, Y, crown_z + 0.34), 0.085, (1, 1, 1.3), (0.94, 0.74, 0.24), 'gold', 10, 6)

    fires = damage_layer(mb, state, X, Y, hw + 0.004, Hs, rng)
    ob = mb.build(f'tower_{team}_{level}_{state}', coll, bevel=0.01)
    anchor = (X, Y, 0)
    if state != 'intact':
        return {'fires': [screen_off(p, anchor) for p in fires]}
    return {
        'chimney': screen_off(chimney, anchor),
        'shoot': screen_off((X + hw, Y, Hs - 0.45), anchor),
        'lanterns': [screen_off(p, anchor) for p in lantern_pts],
        'torches': [screen_off(p, anchor) for p in torch_pts],
        'top': screen_off((X, Y, zE + rh), anchor),
    }

def render_towers(man):
    man.setdefault('sprites', {})
    man.setdefault('towers', {})
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = set(only[0]) if only else None
    import time as _ttime
    for team in ('red', 'blue'):
        for level in range(1, 6):
            name = f'tower_{team}_{level}'
            if pick and name not in pick:
                continue
            path = os.path.join(OUT, 'sprites', name + '.png')
            sig = f'tower_v2:{QUALITY}:{name}'
            if not pick and 'checkpoint_skip' in globals() and checkpoint_skip(name, sig, path) and f'{team}_{level}' in man['towers']:
                print(f'[RESUME SKIP] {name}.png ({QUALITY})')
                continue
            t0 = _ttime.time()
            coll = new_coll(name)
            meta = build_tower(coll, team, level)
            info = render_view(path, [coll], (7.0, 7.0, 0), k=2.0, pad=14, emit_normal=True)
            info['file'] = rel(path)
            man['sprites'][name] = info
            entry = dict(sprite=name, **meta, states={'intact': {'sprite': name, 'below': 1.0, 'fires': []}})
            drop_coll(coll)
            for state, (below, _, _) in DAMAGE_STATES.items():
                if state == 'intact':
                    continue
                sname = f'{name}_{state}'
                coll = new_coll(sname)
                dmeta = build_tower(coll, team, level, state)
                spath = os.path.join(OUT, 'sprites', sname + '.png')
                sinfo = render_view(spath, [coll], (7.0, 7.0, 0), k=2.0, pad=14, emit_normal=True)
                sinfo['file'] = rel(spath)
                man['sprites'][sname] = sinfo
                entry['states'][state] = {'sprite': sname, 'below': below, 'fires': dmeta['fires']}
                drop_coll(coll)
            man['towers'][f'{team}_{level}'] = entry
            if 'checkpoint_record' in globals():
                checkpoint_record(name, sig, info['w'], info['h'], sc.cycles.samples, _ttime.time() - t0, path)

