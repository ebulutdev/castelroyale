# Kule İttifakı — ZEMİN (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
class Field:
    """Render edilecek zemin: merkez noktası + ekran yarı boyutları + maske fonksiyonu."""
    def __init__(self, gc, half_w_px, half_h_px, mask, seed):
        self.gc = gc
        self.hu = half_w_px / PPU1 + 0.8
        self.hw = half_h_px / (PPU1 * math.sin(ELEV)) + 1.0
        self.mask = mask          # (x, y) -> (toprak 0..1, su 0..1)
        self.seed = seed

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
    return 0.13 * np.sin(0.8 * t + a) + 0.07 * np.sin(2.1 * t + b)

def soft(d, edge=0.22):
    return np.clip(0.5 - d / edge, 0, 1)

def seg_dist(x, y, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(x - (ax + t * dx), y - (ay + t * dy))

def base_dist(x, y, cx, cy, arm=None):
    """Kule çevresi: X biçimli yollar + ortada açıklık (işaretli mesafe, <0 içeride)."""
    d1 = np.abs(x - cx - wob(y, 1.3, 0.4)) - (0.55 + 0.08 * np.sin(1.3 * y + 0.7))
    d2 = np.abs(y - cy - wob(x, 2.1, 2.6)) - (0.55 + 0.08 * np.sin(1.2 * x + 1.9))
    if arm is not None:
        d1 = np.maximum(d1, np.abs(y - cy) - arm)
        d2 = np.maximum(d2, np.abs(x - cx) - arm)
    ang = np.arctan2(y - cy, x - cx)
    dc = np.hypot(x - cx, y - cy) - (2.1 + 0.15 * np.sin(ang * 5))
    return np.minimum(np.minimum(d1, d2), dc)

def patches_dist(x, y, patches):
    d = np.full_like(x, 99.0)
    for px, py, r in patches:
        d = np.minimum(d, np.hypot(x - px, y - py) - r * (1 + 0.1 * np.sin(np.arctan2(y - py, x - px) * 5)))
    return d

PATCHES = [(3.0, 3.0, 0.55), (11.6, 11.2, 0.65), (12.6, 4.0, 0.45), (2.0, 6.0, 0.4), (9.6, 13.6, 0.55),
           (-1.5, 9.5, 0.6), (15.5, 6.5, 0.5), (-6, 3, 0.7), (18, 14, 0.6), (4, 20, 0.6), (20, 2, 0.5), (-4, 16, 0.55)]

def yard_dist(x, y, cx, cy):
    """Kulenin çevresindeki toprak avlu (yol yok)."""
    ang = np.arctan2(y - cy, x - cx)
    return np.hypot(x - cx, y - cy) - (2.0 + 0.18 * np.sin(ang * 5) + 0.1 * np.sin(ang * 3 + 1))

def base_mask(x, y):
    d = np.minimum(yard_dist(x, y, 7, 7), patches_dist(x, y, PATCHES))
    return soft(d), np.zeros_like(x)

# --- Arena: iki üs haritasının birebir kopyası (rakip üstte (7,7), kendin altta (17,17)).
# Yalnızca ortadaki nehir şeridi + köprüler render edilir; kenarları saydamlaşarak kopyalara karışır.
A_TOP, A_BOT = (7.0, 7.0), (29.0, 29.0)
SHIFT = 22.0
RIVER_S, RIVER_HALF = 36.0, 1.25          # gx+gy = 36: iki kulenin tam ortası
BRIDGES = [(23.0, 13.0), (13.0, 23.0)]     # sağ ve sol köprü
BR_HALF = 0.85

def bridge_links():
    """Köprü başlarındaki kısa toprak izler."""
    out = []
    h = BR_HALF
    for bx, by in BRIDGES:
        out += [((bx + h, by + h), (bx + h + 0.9, by + h + 0.9)), ((bx - h, by - h), (bx - h - 0.9, by - h - 0.9))]
    return out

def river_dist(x, y):
    return np.abs(x + y - RIVER_S + 0.15 * np.sin(0.9 * (x - y))) - RIVER_HALF

def river_mask(x, y):
    s = x + y - RIVER_S
    d_own = patches_dist(x - SHIFT, y - SHIFT, PATCHES)
    d_en = patches_dist(x, y, PATCHES)
    d = np.where(s > 0, d_own, d_en)
    for a, b in bridge_links():
        d = np.minimum(d, seg_dist(x, y, a, b) - 0.55)
    rv = river_dist(x, y)
    d = np.minimum(d, rv - 0.35)
    return soft(d), soft(rv, 0.12)

def ground_h(x, y, m, wtr):
    return (0.018 * np.sin(1.7 * x) * np.sin(1.3 * y) + 0.008 * np.sin(4.1 * x + 1) * np.sin(3.7 * y + 2)
            - 0.025 * m - 0.38 * wtr)

def build_ground(coll, F, extras):
    rng = np.random.default_rng(F.seed)
    prng = random.Random(F.seed)
    # Zemin ızgarası
    step = 0.1 if FAST else 0.07
    nu, nw = int(2 * F.hu / step), int(2 * F.hw / step)
    uu, ww = np.meshgrid(np.linspace(-F.hu, F.hu, nu + 1), np.linspace(-F.hw, F.hw, nw + 1), indexing='ij')
    x, y = F.uw(uu.ravel(), ww.ravel())
    m, wt = F.mask(x, y)
    z = ground_h(x, y, m, wt)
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
    me.materials.append(MAT['ground'])
    me.polygons.foreach_set('use_smooth', np.ones(nf, bool))
    ob = bpy.data.objects.new('ground', me)
    coll.objects.link(ob)
    ob.parent = MIRROR

    # Çim yaprakları (alanla orantılı, ~2200/m²)
    n_target = int((150 if FAST else 2200) * F.area())
    n0 = int(n_target * 1.8)
    x, y = F.uw(rng.uniform(-F.hu, F.hu, n0), rng.uniform(-F.hw, F.hw, n0))
    m, wt = F.mask(x, y)
    m = np.maximum(m, wt)
    patch = np.clip(0.5 + 0.6 * np.sin(0.55 * x + 1.1) * np.sin(0.47 * y + 0.3)
                    + 0.25 * np.sin(1.7 * x + 0.4 * y) * np.sin(1.3 * y - 0.5 * x), 0, 1)
    keep = rng.random(n0) < (1 - m) ** 2.2 * (0.6 + 0.4 * patch)
    x, y, m, patch = x[keep][:n_target], y[keep][:n_target], m[keep][:n_target], patch[keep][:n_target]
    k = len(x)
    th = rng.uniform(0, 2 * np.pi, k)
    h = rng.uniform(0.045, 0.11, k) * (0.7 + 0.6 * patch) * (1 - 0.6 * m)
    tall = rng.random(k) < 0.04
    h[tall] *= 1.8
    wd = rng.uniform(0.008, 0.015, k)
    lean = rng.uniform(0.01, 0.05, k)
    lt = th + np.pi / 2 + rng.normal(0, 0.5, k)
    zb = ground_h(x, y, m, 0) - 0.004
    bl = np.stack([x - np.cos(th) * wd / 2, y - np.sin(th) * wd / 2, zb], 1)
    br = np.stack([x + np.cos(th) * wd / 2, y + np.sin(th) * wd / 2, zb], 1)
    tp = np.stack([x + np.cos(lt) * lean, y + np.sin(lt) * lean, zb + h], 1)
    V = np.stack([bl, br, tp], 1).reshape(-1, 3)
    c1 = np.array([0.11, 0.24, 0.03])
    c2 = np.array([0.33, 0.46, 0.08])
    tipc = c1[None] + (c2 - c1)[None] * patch[:, None]
    tipc *= rng.uniform(0.75, 1.25, k)[:, None]
    dry = rng.random(k) < 0.07
    tipc[dry] = np.array([0.45, 0.42, 0.16]) * rng.uniform(0.8, 1.1, dry.sum())[:, None]
    base = np.tile(np.array([0.035, 0.07, 0.012]), (k, 1))
    C = np.stack([base, base, tipc], 1).reshape(-1, 3)
    C = np.concatenate([C, np.ones((len(C), 1))], 1)
    raw_mesh('grass', coll, V, k, 3, 'grass', C)

    def gz(px, py):
        d, w = F.m1(px, py)
        return float(ground_h(np.array([px]), np.array([py]), np.array([d]), np.array([w]))[0])

    # Çiçekler ve yoncalar
    mb = MB()
    fcols = [(0.92, 0.92, 0.88), (0.95, 0.80, 0.22), (0.62, 0.40, 0.85), (0.95, 0.55, 0.65), (0.98, 0.98, 0.95)]
    scale = F.area() / 1090
    for _ in range(int((60 if FAST else 260) * scale)):
        cx, cy = F.rand_xy(prng)
        if max(F.m1(cx, cy)) > 0.05:
            continue
        col = prng.choice(fcols)
        for _ in range(prng.randint(3, 9)):
            fx, fy = cx + prng.gauss(0, 0.18), cy + prng.gauss(0, 0.18)
            fz = gz(fx, fy) + prng.uniform(0.06, 0.1)
            mb.cyl((fx, fy, fz - 0.07), (fx, fy, fz), 0.003, n=4, color=(0.1, 0.25, 0.04), mat='leaf', caps=False)
            for pi in range(5):
                a_ = pi * 1.2566 + prng.random()
                mb.sphere((fx + math.cos(a_) * 0.012, fy + math.sin(a_) * 0.012, fz), 0.009, (1, 1, 0.5), jit(col, prng, 0.08), 'plain', seg=5, rings=3)
            mb.sphere((fx, fy, fz + 0.003), 0.007, (1, 1, 0.6), (0.95, 0.7, 0.1), 'plain', seg=5, rings=3)
    for _ in range(int((30 if FAST else 120) * scale)):
        cx, cy = F.rand_xy(prng)
        if max(F.m1(cx, cy)) > 0.05:
            continue
        for _ in range(prng.randint(4, 10)):
            fx, fy = cx + prng.gauss(0, 0.12), cy + prng.gauss(0, 0.12)
            fz = gz(fx, fy) + prng.uniform(0.04, 0.07)
            for pi in range(3):
                a_ = pi * 2.094 + prng.random()
                mb.sphere((fx + math.cos(a_) * 0.022, fy + math.sin(a_) * 0.022, fz), 0.022, (1, 1, 0.18), jit((0.12, 0.30, 0.05), prng, 0.15), 'leaf', seg=7, rings=3)
    mb.build('flowers', coll)

    # Çakıllar (yollarda yoğun)
    rb = MB()
    for _ in range(int((500 if FAST else 2600) * scale)):
        px, py = F.rand_xy(prng)
        d, w = F.m1(px, py)
        if w > 0.3:
            continue
        if d < 0.4 and prng.random() > 0.08:
            continue
        s = prng.uniform(0.012, 0.045) * (1.6 if d < 0.4 else 1)
        g = prng.uniform(0.35, 0.6)
        rb.rock((px, py, gz(px, py) + s * 0.15), (s, s * prng.uniform(0.7, 1), s * 0.55), (g, g * 0.97, g * 0.9), 'rock', 1, prng)
    rb.build('pebbles', coll)

    extras(coll, F, prng, gz)

def add_rocks(mb, spots, prng, gz):
    for gx, gy, s in spots:
        g = prng.uniform(0.45, 0.6)
        mb.rock((gx, gy, gz(gx, gy) + 0.02), (0.22 * s, 0.17 * s, 0.13 * s), (g, g, g * 0.94), 'rock', 2, prng)
        for _ in range(3):
            ss = s * prng.uniform(0.05, 0.1)
            ox, oy = gx + prng.uniform(-0.35, 0.35) * s, gy + prng.uniform(-0.35, 0.35) * s
            mb.rock((ox, oy, gz(ox, oy) + 0.01), (ss, ss, ss * 0.7), (g, g, g), 'rock', 1, prng)

def add_bushes(mb, spots, prng, gz):
    for bx, by, s in spots:
        z0 = gz(bx, by)
        for _ in range(14):
            ox, oy = prng.gauss(0, 0.22) * s, prng.gauss(0, 0.22) * s
            r = prng.uniform(0.12, 0.22) * s
            mb.sphere((bx + ox, by + oy, z0 + r * 0.8 + prng.uniform(0, 0.12) * s), r, (1, 1, 0.85), jit((0.11, 0.25, 0.05), prng, 0.2), 'leaf', seg=10, rings=7)

def random_spots(F, prng, n, avoid, min_d, smin, smax):
    out = []
    tries = 0
    while len(out) < n and tries < n * 60:
        tries += 1
        x, y = F.rand_xy(prng)
        d, w = F.m1(x, y)
        if d > 0.02 or w > 0.02:
            continue
        if any(math.hypot(x - ax, y - ay) < min_d for ax, ay in avoid):
            continue
        out.append((x, y, prng.uniform(smin, smax)))
    return out

def base_extras(coll, F, prng, gz):
    rb = MB()
    spots = [(2, 3, 1.2), (11.5, 2.4, 0.9), (12.6, 3, 0.7), (3, 13, 1), (12, 11.5, 1.3), (0.5, 5, 0.8),
             (13.5, 9, 0.9), (9.2, 12.8, 0.8), (5, 1, 1), (14.5, 12.5, 1.1), (-1, 12, 1.2), (1.2, 0.2, 0.9)]
    spots += random_spots(F, prng, 22, [(7, 7)], 9.0, 0.7, 1.4)
    add_rocks(rb, spots, prng, gz)
    for gx, gy in [(7.12, 8.32), (6.92, 8.78), (7.18, 9.22), (6.9, 9.68), (7.15, 10.15), (6.95, 10.6)]:
        rb.rock((gx, gy, -0.005), (0.17, 0.13, 0.035), (0.62, 0.6, 0.55), 'rock', 2, prng, rough=0.1)
    rb.build('rocks', coll)
    bb = MB()
    bsp = [(0.8, 2.6, 1.0), (13.4, 12.4, 1.2), (13.0, 0.6, 0.9), (-0.5, 13.5, 1.1), (3.6, 1.0, 0.7), (15.2, 9.6, 0.8)]
    bsp += random_spots(F, prng, 16, [(7, 7)], 9.0, 0.7, 1.3)
    add_bushes(bb, bsp, prng, gz)
    bb.build('bushes', coll)

def bridge(mb, bx, by, prng):
    a = Vector((1, 1, 0)).normalized()
    p = Vector((1, -1, 0)).normalized()
    c = Vector((bx, by, 0))
    L = BR_HALF * 2 * SQ2
    n = 18
    arch = lambda t: 0.06 + 0.2 * math.cos(math.pi * t / L)       # t: -L/2..L/2
    for i in range(n):
        t = -L / 2 + (i + 0.5) * L / n
        cc = c + a * t + Vector((0, 0, arch(t)))
        mb.obox(cc, a * (L / n / 2 - 0.012), p * (0.52 + prng.uniform(-0.02, 0.02)), Vector((0, 0, 0.025)),
                jit((0.42, 0.28, 0.15), prng, 0.15), 'woodh')
    for sp in (-0.38, 0.38):
        for i in range(n):
            t0 = -L / 2 + i * L / n
            t1 = t0 + L / n
            p0 = c + a * t0 + p * sp + Vector((0, 0, arch(t0) - 0.06))
            p1 = c + a * t1 + p * sp + Vector((0, 0, arch(t1) - 0.06))
            mb.beam(p0, p1, 0.08, 0.06, Vector((0, 0, -1)), (0.28, 0.18, 0.09), 'wood')
    for sp in (-0.55, 0.55):
        posts = 7
        prev = None
        for i in range(posts):
            t = -L / 2 + 0.12 + i * (L - 0.24) / (posts - 1)
            base = c + a * t + p * sp + Vector((0, 0, arch(t) + 0.02))
            top = base + Vector((0, 0, 0.42))
            mb.box(base.x - 0.035, base.y - 0.035, base.z, base.x + 0.035, base.y + 0.035, top.z, (0.36, 0.23, 0.12), 'wood')
            if prev is not None:
                mb.cyl(prev, top, 0.03, None, 8, (0.4, 0.26, 0.13), 'woodh')
                mid0 = prev - Vector((0, 0, 0.2))
                mid1 = top - Vector((0, 0, 0.2))
                mb.cyl(mid0, mid1, 0.022, None, 8, (0.36, 0.23, 0.12), 'woodh')
            prev = top
    for t in (-L * 0.28, L * 0.28):
        for sp in (-0.38, 0.38):
            q = c + a * t + p * sp
            mb.cyl((q.x, q.y, -0.45), (q.x, q.y, arch(t) - 0.08), 0.06, None, 10, (0.25, 0.16, 0.08), 'wood')

def arena_extras(coll, F, prng, gz):
    # Su yüzeyi: nehir boyunca geniş bir şerit
    wb = MB()
    T = 30
    h = RIVER_HALF + 0.6
    ctr = RIVER_S / 2
    V = [(ctr - T - h / 2, ctr + T - h / 2, -0.11), (ctr + T - h / 2, ctr - T - h / 2, -0.11),
         (ctr + T + h / 2, ctr - T + h / 2, -0.11), (ctr - T + h / 2, ctr + T + h / 2, -0.11)]
    wb.add(V, [(0, 1, 2, 3)], (0.025, 0.075, 0.085), 'water')
    wb.build('water', coll)
    # Köprüler
    mb = MB()
    for bx, by in BRIDGES:
        bridge(mb, bx, by, prng)
    mb.build('bridges', coll, bevel=0.008)
    # Kıyı taşları ve sazlar
    rb = MB()
    reeds = MB()
    for _ in range(140 if not FAST else 40):
        t = prng.uniform(-14, 14)
        side = prng.choice((-1, 1))
        off = side * (RIVER_HALF + prng.uniform(-0.15, 0.25)) / 2
        x, y = ctr + t + off, ctr - t + off
        if any(math.hypot(x - bx, y - by) < 1.3 for bx, by in BRIDGES):
            continue
        s = prng.uniform(0.05, 0.16)
        g = prng.uniform(0.4, 0.55)
        rb.rock((x, y, gz(x, y)), (s, s * 0.8, s * 0.6), (g, g * 0.98, g * 0.92), 'rock', 1, prng)
    for _ in range(60 if not FAST else 15):
        t = prng.uniform(-14, 14)
        side = prng.choice((-1, 1))
        off = side * (RIVER_HALF + prng.uniform(0.0, 0.3)) / 2
        x, y = ctr + t + off, ctr - t + off
        if any(math.hypot(x - bx, y - by) < 1.5 for bx, by in BRIDGES):
            continue
        z0 = gz(x, y)
        for _ in range(prng.randint(5, 10)):
            rx, ry = x + prng.gauss(0, 0.07), y + prng.gauss(0, 0.07)
            hh = prng.uniform(0.25, 0.5)
            reeds.cyl((rx, ry, z0 - 0.05), (rx + prng.uniform(-0.05, 0.05), ry + prng.uniform(-0.05, 0.05), z0 + hh), 0.008, 0.002, 4,
                      jit((0.25, 0.38, 0.1), prng, 0.2), 'leaf', caps=False)
    rb.build('bankrocks', coll)
    reeds.build('reeds', coll)

def render_field(man, key, F, extras, rect, kg):
    coll = new_coll(key)
    build_ground(coll, F, extras)
    hw_px, hh_px = rect
    bbox = [-hw_px / PPU1, hw_px / PPU1, -hh_px / PPU1, hh_px / PPU1]
    path = os.path.join(OUT, key + '.jpg')
    samples = sc.cycles.samples
    render_profile('ground')
    render_view(path, [coll], (F.gc[0], F.gc[1], 0), k=kg, shadow=False, pad=0, bbox=bbox, transparent=False, fmt='JPEG')
    sc.cycles.samples = samples
    cy = (F.gc[0] + F.gc[1]) * TH2
    man[key] = {'file': rel(path), 'k': kg, 'x': -hw_px, 'y': cy - hh_px, 'w': 2 * hw_px, 'h': 2 * hh_px}
    drop_coll(coll)

def render_ground(man):
    F = Field((7.0, 7.0), 1150, 1550, base_mask, 7)
    man['proj'] = {'tw2': 48, 'th2': round(TH2, 4), 'elev': 45}
    render_field(man, 'ground', F, base_extras, (1150, 1550), 1.0)

def render_arena(man):
    """Nehir şeridi: arenada iki üs kopyasının birleştiği yeri örter (kenarları saydam)."""
    hw_px, hh_px, ramp = 1150, 120, 46
    F = Field((18.0, 18.0), hw_px, hh_px, river_mask, 21)
    coll = new_coll('river')
    build_ground(coll, F, arena_extras)
    bbox = [-hw_px / PPU1, hw_px / PPU1, -hh_px / PPU1, hh_px / PPU1]
    kg = 1.15
    path = os.path.join(OUT, 'river.png')
    samples = sc.cycles.samples
    render_profile('ground')
    render_view(path, [coll], (18.0, 18.0, 0), k=kg, shadow=False, pad=0, bbox=bbox, transparent=False, fmt='PNG')
    sc.cycles.samples = samples
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    r = np.arange(h)
    t = np.clip(np.minimum(r, h - 1 - r) / (ramp * kg), 0, 1)
    px[:, :, 3] = (t * t * (3 - 2 * t))[:, None]
    img.pixels = px.ravel()
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    drop_coll(coll)
    man.pop('arena', None)
    man['river'] = {'file': rel(path), 'k': kg, 'x': -hw_px, 'y': round(RIVER_S * TH2 - hh_px, 2), 'w': 2 * hw_px, 'h': 2 * hh_px,
                    'top': list(A_TOP), 'bot': list(A_BOT), 'bridges': [list(b) for b in BRIDGES], 'shift': SHIFT}

