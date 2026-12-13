# Kule İttifakı — BARİYERLER (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
# Oyuncunun parmağıyla dizdiği 1 m'lik hücre parçaları. Duvarlar modülerdir:
# merkez dikme + komşuya doğru yarım kol (px=+gx, nx=-gx, py=+gy, ny=-gy); istemci komşulara göre birleştirir.
# Kademeler: 1 ahşap çit, 2 taş duvar, 3 okçu kulesi, 4 ateşli okçu kulesi, 5 iki katlı okçu kulesi, 6 mancınık kulesi.
ARMS = {'px': (1, 0), 'nx': (-1, 0), 'py': (0, 1), 'ny': (0, -1)}

def stake(mb, p, rng):
    h = rng.uniform(0.86, 1.04)
    r = rng.uniform(0.072, 0.088)
    tilt = Vector((rng.uniform(-0.035, 0.035), rng.uniform(-0.035, 0.035), 1)).normalized()
    top = p + tilt * h
    mb.cyl(p - Vector((0, 0, 0.05)), top, r, r * 0.95, 9, jit((0.36, 0.22, 0.12), rng, 0.15), 'wood')
    mb.cyl(top, top + tilt * rng.uniform(0.14, 0.19), r * 0.95, 0.004, 9, jit((0.55, 0.40, 0.25), rng, 0.1), 'wood', caps=False)

def wood_arm(mb, d, rng):
    d = Vector((d[0], d[1], 0))
    for t in ((0.25, 0.5) if d.x + d.y > 0 else (0.25,)):
        stake(mb, d * t, rng)
    side = Vector((d.y, -d.x, 0))
    if side.x + side.y > 0:
        side = -side
    for zr in (0.3, 0.68):
        mb.cyl(side * 0.1 + Vector((0, 0, zr)), d * 0.5 + side * 0.1 + Vector((0, 0, zr + 0.01)), 0.035, None, 8, (0.28, 0.18, 0.1), 'woodh')
        q = d * 0.25
        mb.cyl(q + Vector((0, 0, zr - 0.04)), q + Vector((0, 0, zr + 0.04)), 0.095, None, 10, (0.45, 0.38, 0.22), 'cloth', caps=False)

def wood_post(mb, rng):
    stake(mb, Vector((0, 0, 0)), rng)
    for zr in (0.3, 0.68):
        mb.cyl(Vector((0, 0, zr - 0.04)), Vector((0, 0, zr + 0.04)), 0.1, None, 10, (0.45, 0.38, 0.22), 'cloth', caps=False)

def stone_arm(mb, d, rng):
    stone_wall(mb, (0.0, 0.0), (d[0] * 0.5, d[1] * 0.5), rng, (False, False))

def stone_post(mb, rng):
    zz = 0.0
    for i, hh in enumerate((0.22, 0.2, 0.2, 0.18)):
        s = 0.2 - i * 0.006
        g = rng.uniform(0.85, 1.05)
        mb.box(-s, -s, zz, s, s, zz + hh - 0.01, (0.66 * g, 0.64 * g, 0.6 * g), 'rock')
        zz += hh
    mb.box(-0.24, -0.24, zz, 0.24, 0.24, zz + 0.07, (0.74, 0.72, 0.68), 'rock')

def archer(mb, p, tc, rng, fire=False):
    """Platformda duran okçu; yayı kameraya (+gx,+gy) dönük."""
    p = Vector(p)
    f = Vector((1, 1, 0)).normalized()
    s = Vector((1, -1, 0)).normalized()
    for sx in (-1, 1):
        mb.cyl(p + s * sx * 0.05, p + s * sx * 0.05 + Vector((0, 0, 0.3)), 0.045, 0.04, 8, (0.2, 0.16, 0.13), 'cloth')
    mb.lathe([(0.0, 0.0), (0.12, 0.0), (0.105, 0.12), (0.1, 0.22), (0.06, 0.28), (0.0, 0.29)], p + Vector((0, 0, 0.28)), 14, tc['cloth'], 'cloth')
    mb.lathe([(0.112, 0.0), (0.118, 0.0), (0.118, 0.035), (0.112, 0.04)], p + Vector((0, 0, 0.3)), 14, (0.2, 0.12, 0.06), 'plain', closed=True)
    head = p + Vector((0, 0, 0.66))
    mb.sphere(head, 0.072, (1, 1, 1.03), (0.85, 0.62, 0.48), 'skin', 12, 8)
    mb.lathe([(0.085, 0.0), (0.082, 0.04), (0.06, 0.07), (0.0, 0.09)], head, 14, (0.5, 0.5, 0.53), 'metal')
    bow_c = p + f * 0.2 + Vector((0, 0, 0.47))
    for sx in (-1, 1):
        mb.cyl(p + s * sx * 0.11 + Vector((0, 0, 0.53)), bow_c - f * 0.04 * (1 + sx) + s * sx * 0.02, 0.032, 0.028, 8, tc['cloth'], 'cloth')
    pts = []
    for i in range(9):
        a = math.radians(-65 + i * 130 / 8)
        pts.append(bow_c + Vector((0, 0, math.sin(a) * 0.3)) + f * (math.cos(a) * 0.09))
    for a, b in zip(pts, pts[1:]):
        mb.cyl(a, b, 0.013, None, 6, (0.32, 0.18, 0.08), 'wood')
    mb.cyl(pts[0], pts[-1], 0.003, None, 4, (0.85, 0.82, 0.7), 'cloth')
    tip = bow_c + f * 0.2
    mb.cyl(bow_c - f * 0.12, tip, 0.006, None, 5, (0.55, 0.42, 0.25), 'wood')
    if fire:
        mb.sphere(tip, 0.035, (1, 1, 1.4), (1.0, 0.45, 0.08), 'lamp', 8, 6)
    q = p - f * 0.1 + s * 0.06 + Vector((0, 0, 0.42))
    mb.cyl(q, q + Vector((0.02, 0.02, 0.26)), 0.04, 0.045, 10, (0.38, 0.22, 0.1), 'plain')
    for i in range(4):
        o = Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), 0))
        mb.cyl(q + o + Vector((0.02, 0.02, 0.26)), q + o + Vector((0.025, 0.025, 0.34)), 0.006, None, 4, (0.9, 0.9, 0.86), 'cloth')

def pyramid_roof(mb, z0, z1, r, color, mat='tile'):
    c = [Vector((sx * r, sy * r, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    ap = Vector((0, 0, z1))
    for i in range(4):
        mb.add([c[i], c[(i + 1) % 4], ap], [(0, 1, 2)], color, mat)
    mb.box(-0.03, -0.03, z1 - 0.02, 0.03, 0.03, z1 + 0.06, (0.3, 0.2, 0.1), 'wood')

def flag(mb, base, h, tc):
    base = Vector(base)
    top = base + Vector((0, 0, h))
    mb.cyl(base, top, 0.015, None, 6, (0.35, 0.24, 0.12), 'wood')
    mb.sphere(top, 0.025, (1, 1, 1), (0.8, 0.62, 0.22), 'gold', 8, 5)
    V = [top - Vector((0, 0, 0.04)), top + Vector((-0.17, 0.17, -0.06)), top + Vector((-0.17, 0.17, -0.24)), top - Vector((0, 0, 0.2))]
    mb.add(V, [(0, 1, 2, 3)], tc['cloth'], 'cloth')

def merlons(mb, r, z, n=3, w=0.13, h=0.16, color=(0.66, 0.64, 0.6)):
    step = 2 * r / n
    for i in range(n):
        t = -r + step * (i + 0.5)
        for (x, y) in ((t, -r), (t, r), (-r, t), (r, t)):
            mb.box(x - w / 2, y - w / 2, z, x + w / 2, y + w / 2, z + h, color, 'rock')

def stone_block(mb, r, z0, z1, rng):
    """Taş gövde: sıra sıra yontma taş."""
    mb.box(-r + 0.02, -r + 0.02, z0, r - 0.02, r - 0.02, z1, (0.2, 0.19, 0.17), 'rock')
    z = z0
    k = 0
    while z < z1 - 0.01:
        hh = min(rng.uniform(0.15, 0.2), z1 - z)
        for face in range(4):
            t = -r + (0.12 if k % 2 else 0.0)
            while t < r - 0.02:
                ln = min(rng.uniform(0.2, 0.32), r - t)
                g = rng.uniform(0.82, 1.06)
                col = (WALLC[0] * g, WALLC[1] * g, WALLC[2] * g)
                if face == 0:
                    mb.box(t, -r, z, t + ln - 0.012, -r + 0.06, z + hh - 0.012, col, 'rock')
                elif face == 1:
                    mb.box(t, r - 0.06, z, t + ln - 0.012, r, z + hh - 0.012, col, 'rock')
                elif face == 2:
                    mb.box(-r, t, z, -r + 0.06, t + ln - 0.012, z + hh - 0.012, col, 'rock')
                else:
                    mb.box(r - 0.06, t, z, r, t + ln - 0.012, z + hh - 0.012, col, 'rock')
                t += ln
        z += hh
        k += 1

def slit(mb, face, t, z, r=0.42, h=0.22):
    if face == 'x':
        mb.box(r - 0.005, t - 0.025, z, r + 0.01, t + 0.025, z + h, (0.03, 0.03, 0.03), 'plain')
    else:
        mb.box(t - 0.025, r - 0.005, z, t + 0.025, r + 0.01, z + h, (0.03, 0.03, 0.03), 'plain')

def wood_platform(mb, r, z, rng, rail=0.3):
    mb.box(-r, -r, z, r, r, z + 0.08, (0.45, 0.3, 0.16), 'woodh')
    for i in range(7):
        t = -r + (i + 0.5) * 2 * r / 7
        mb.box(t - 2 * r / 14 + 0.008, -r - 0.01, z + 0.08, t + 2 * r / 14 - 0.008, r + 0.01, z + 0.1, jit((0.5, 0.34, 0.18), rng, 0.12), 'woodh')
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1), (0, 1), (1, 0), (0, -1), (-1, 0)):
        x, y = sx * (r - 0.03), sy * (r - 0.03)
        mb.box(x - 0.025, y - 0.025, z + 0.1, x + 0.025, y + 0.025, z + 0.1 + rail, (0.36, 0.23, 0.12), 'wood')
    c = [Vector((sx * (r - 0.03), sy * (r - 0.03), z + 0.1 + rail)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        mb.cyl(c[i], c[(i + 1) % 4], 0.025, None, 8, (0.4, 0.26, 0.13), 'woodh')

def banner(mb, x, y0, y1, z0, z1, tc, face='x'):
    ym = (y0 + y1) / 2
    if face == 'x':
        V = [Vector((x, y0, z1)), Vector((x, y1, z1)), Vector((x, y1, z0 + 0.08)), Vector((x, ym, z0)), Vector((x, y0, z0 + 0.08))]
    else:
        V = [Vector((y0, x, z1)), Vector((y1, x, z1)), Vector((y1, x, z0 + 0.08)), Vector((ym, x, z0)), Vector((y0, x, z0 + 0.08))]
    mb.add(V, [(0, 1, 2, 3, 4)], tc['cloth'], 'cloth')

def tower_archer(mb, team, rng):
    tc = TEAM[team]
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        mb.cyl((sx * 0.33, sy * 0.33, -0.03), (sx * 0.27, sy * 0.27, 1.42), 0.05, 0.045, 9, jit((0.36, 0.22, 0.12), rng, 0.1), 'wood')
    for (a, b) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        mb.cyl(Vector((a[0] * 0.31, a[1] * 0.31, 0.25)), Vector((b[0] * 0.28, b[1] * 0.28, 1.2)), 0.022, None, 6, (0.32, 0.2, 0.1), 'woodh')
        mb.cyl(Vector((a[0] * 0.3, a[1] * 0.3, 0.6)), Vector((b[0] * 0.3, b[1] * 0.3, 0.6)), 0.022, None, 6, (0.32, 0.2, 0.1), 'woodh')
    wood_platform(mb, 0.44, 1.42, rng)
    archer(mb, (0.04, 0.04, 1.52), tc, rng)
    flag(mb, (-0.41, -0.41, 1.52), 0.75, tc)
    banner(mb, 0.46, -0.16, 0.16, 1.22, 1.72, tc)
    return {'shoot': (0.25, 0.25, 2.0), 'top': (0, 0, 2.3)}

def tower_fire(mb, team, rng):
    tc = TEAM[team]
    stone_block(mb, 0.42, 0.0, 1.05, rng)
    mb.box(-0.46, -0.46, 1.05, 0.46, 0.46, 1.12, (0.72, 0.7, 0.66), 'rock')
    wood_platform(mb, 0.44, 1.12, rng, rail=0.26)
    archer(mb, (0.1, 0.1, 1.22), tc, rng, fire=True)
    bc = Vector((-0.2, -0.2, 1.22))
    for sx, sy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        mb.cyl(bc + Vector((sx * 0.08, sy * 0.08, 0)), bc + Vector((sx * 0.04, sy * 0.04, 0.25)), 0.012, None, 5, (0.2, 0.2, 0.21), 'metal')
    mb.lathe([(0.04, 0.0), (0.13, 0.06), (0.14, 0.11), (0.0, 0.11)], bc + Vector((0, 0, 0.22)), 14, (0.18, 0.18, 0.19), 'metal')
    for i in range(6):
        a = i / 6 * 2 * math.pi
        o = Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, 0))
        mb.cyl(bc + o + Vector((0, 0, 0.32)), bc + o * 0.4 + Vector((0, 0, 0.5 + rng.uniform(0, 0.1))), 0.05, 0.004, 8, (1.0, 0.42 + rng.uniform(0, 0.15), 0.06), 'lamp', caps=False)
    mb.sphere(bc + Vector((0, 0, 0.36)), 0.08, (1, 1, 0.6), (1.0, 0.75, 0.25), 'lamp', 10, 6)
    flag(mb, (-0.41, 0.41, 1.22), 0.7, tc)
    banner(mb, 0.425, -0.18, 0.18, 0.5, 1.0, tc)
    for t in (-0.18, 0.18):
        slit(mb, 'x', t, 0.45)
        slit(mb, 'y', t, 0.45)
    return {'shoot': (0.3, 0.3, 1.7), 'top': (0, 0, 2.0), 'fire': (-0.2, -0.2, 1.6)}

def tower_double(mb, team, rng):
    tc = TEAM[team]
    stone_block(mb, 0.42, 0.0, 2.3, rng)
    mb.box(-0.47, -0.47, 1.12, 0.47, 0.47, 1.2, (0.72, 0.7, 0.66), 'rock')
    mb.box(-0.47, -0.47, 2.3, 0.47, 0.47, 2.38, (0.72, 0.7, 0.66), 'rock')
    merlons(mb, 0.42, 2.38)
    for z in (0.4, 1.5):
        for t in (-0.18, 0.18):
            slit(mb, 'x', t, z)
            slit(mb, 'y', t, z)
    mb.box(0.3, 0.3, 1.1, 0.78, 0.78, 1.2, (0.45, 0.3, 0.16), 'woodh')
    for x, y in ((0.76, 0.32), (0.76, 0.76), (0.32, 0.76)):
        mb.box(x - 0.02, y - 0.02, 1.2, x + 0.02, y + 0.02, 1.45, (0.36, 0.23, 0.12), 'wood')
    mb.cyl((0.76, 0.32, 1.45), (0.76, 0.76, 1.45), 0.02, None, 6, (0.4, 0.26, 0.13), 'woodh')
    mb.cyl((0.76, 0.76, 1.45), (0.32, 0.76, 1.45), 0.02, None, 6, (0.4, 0.26, 0.13), 'woodh')
    for x, y in ((0.36, 0.72), (0.72, 0.36)):
        mb.cyl((x, y, 1.1), (0.44, 0.44, 0.75), 0.02, None, 6, (0.32, 0.2, 0.1), 'woodh')
    archer(mb, (0.56, 0.56, 1.2), tc, rng)
    archer(mb, (0.0, 0.0, 2.38), tc, rng)
    banner(mb, 0.43, -0.2, 0.2, 1.5, 2.25, tc)
    flag(mb, (-0.36, -0.36, 2.38), 0.7, tc)
    return {'shoot': (0.1, 0.1, 2.9), 'shoot2': (0.62, 0.62, 1.75), 'top': (0, 0, 3.1)}

def tower_catapult(mb, team, rng):
    tc = TEAM[team]
    mb.box(-0.5, -0.5, 0.0, 0.5, 0.5, 0.28, (0.55, 0.53, 0.5), 'rock')
    stone_block(mb, 0.46, 0.28, 1.5, rng)
    mb.box(-0.5, -0.5, 1.5, 0.5, 0.5, 1.58, (0.72, 0.7, 0.66), 'rock')
    merlons(mb, 0.46, 1.58, n=4, w=0.11)
    for t in (-0.22, 0.22):
        slit(mb, 'x', t, 0.7, r=0.46)
        slit(mb, 'y', t, 0.7, r=0.46)
    z = 1.58
    wood = (0.42, 0.27, 0.13)
    for sy in (-0.17, 0.17):
        mb.box(-0.36, sy - 0.035, z, 0.36, sy + 0.035, z + 0.07, wood, 'woodh')
        mb.cyl((-0.16, sy, z + 0.07), (0.0, sy, z + 0.42), 0.025, None, 6, wood, 'wood')
        mb.cyl((0.16, sy, z + 0.07), (0.0, sy, z + 0.42), 0.025, None, 6, wood, 'wood')
    for sx in (-0.3, 0.3):
        mb.box(sx - 0.035, -0.2, z + 0.02, sx + 0.035, 0.2, z + 0.07, wood, 'woodh')
    axle = Vector((0.0, 0.0, z + 0.42))
    mb.cyl(axle - Vector((0, 0.22, 0)), axle + Vector((0, 0.22, 0)), 0.03, None, 8, (0.25, 0.25, 0.27), 'metal')
    long_end = axle + Vector((-0.5, 0, 0.35))
    short_end = axle + Vector((0.18, 0, -0.12))
    mb.cyl(short_end, long_end, 0.03, 0.022, 8, (0.48, 0.31, 0.15), 'wood')
    mb.box(short_end.x - 0.09, -0.09, short_end.z - 0.2, short_end.x + 0.09, 0.09, short_end.z - 0.02, (0.3, 0.3, 0.32), 'metal')
    mb.lathe([(0.0, -0.05), (0.08, -0.03), (0.09, 0.03)], long_end, 12, (0.3, 0.19, 0.09), 'wood')
    mb.rock(long_end + Vector((0, 0, 0.06)), (0.08, 0.08, 0.07), (0.5, 0.49, 0.46), 'rock', 2, rng)
    for i in range(3):
        mb.rock(Vector((0.32 - i * 0.06, -0.3 + i * 0.02, z + 0.05)), (0.06, 0.06, 0.05), (0.5, 0.49, 0.46), 'rock', 1, rng)
    flag(mb, (0.42, -0.42, 1.58), 0.6, tc)
    banner(mb, 0.505, -0.2, 0.2, 0.74, 1.45, tc, face='y')
    return {'shoot': (-0.5, 0.0, 2.4), 'top': (0, 0, 2.5)}

BARRIER_TOWERS = [('archer', tower_archer), ('fire', tower_fire), ('double', tower_double), ('catapult', tower_catapult)]

def render_barriers(man):
    man.setdefault('sprites', {})
    out = {'tiers': ['wood', 'stone', 'archer', 'fire', 'double', 'catapult'], 'walls': {}, 'towers': {}}

    def shot(name, builder, bevel=0.0):
        coll = new_coll(name)
        mb = MB()
        meta = builder(mb)
        mb.build(name, coll, bevel=bevel)
        path = os.path.join(OUT, 'sprites', name + '.png')
        info = render_view(path, [coll], (0, 0, 0), k=2.0)
        info['file'] = rel(path)
        man['sprites'][name] = info
        drop_coll(coll)
        return meta or {}

    for mat, post, arm, bev in (('wood', wood_post, wood_arm, 0.0), ('stone', stone_post, stone_arm, 0.01)):
        w = {'post': f'b_{mat}_post', 'arms': {}}
        shot(w['post'], lambda mb, post=post: post(mb, random.Random(5)), bevel=bev)
        for i, (key, d) in enumerate(ARMS.items()):
            name = f'b_{mat}_{key}'
            shot(name, lambda mb, arm=arm, d=d, i=i: arm(mb, d, random.Random(30 + i)), bevel=bev)
            w['arms'][key] = name
        out['walls'][mat] = w
    for kind, builder in BARRIER_TOWERS:
        entry = {}
        for team in ('red', 'blue'):
            name = f'b_{kind}_{team}'
            meta = shot(name, lambda mb, builder=builder, team=team: builder(mb, team, random.Random(9)), bevel=0.006)
            entry[team] = name
            for k2, p in meta.items():
                entry[k2] = screen_off(p, (0, 0, 0))
        out['towers'][kind] = entry
    man['barriers'] = out

