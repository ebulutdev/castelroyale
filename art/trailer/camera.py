# FPV drone kamerası: 900 karelik tek kesintisiz rota. Track-To yok; bakış yay-damper ile gecikir, yatış dönüşten önce başlar.

GAME_TARGET = Vector((0.0, 6.2, 0.0))
GAME_OFF = Vector((0.5, 0.5, math.sqrt(0.5))) * 44.0        # oyunun 45° izometrik açısı
GAME_CAM = GAME_TARGET + GAME_OFF
GAME_LENS = 50.0
ORBIT_R = 5.8
FRAME_UP = 0.055        # ana hedef ekranın dikey %55'ine otursun (alttaki %22 ve sağdaki %15 arayüzün altında)
BANK, BANK_LEAD, BANK_MAX = 1.35, 3, 0.45
SHAKES = {beats.DROP: 0.034, beats.CLASH: 0.034, beats.KILL: 0.026, beats.BLAST: 0.060}


def bez(a, b, c, d, u):
    v = 1 - u
    return a * v ** 3 + b * (3 * v * v * u) + c * (3 * v * u * u) + d * u ** 3


def polar(c, r, a, z):
    return Vector((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, z))


def hermite_path(pts, f):
    """[(kare, konum)] → Catmull-Rom (eşit olmayan aralıklı)."""
    ks = [p[0] for p in pts]
    i = max(0, min(len(ks) - 2, int(np.searchsorted(ks, f, 'right')) - 1))
    P_ = lambda j: Vector(pts[max(0, min(len(pts) - 1, j))][1])
    K_ = lambda j: ks[max(0, min(len(ks) - 1, j))]
    h = K_(i + 1) - K_(i)
    u = min(max((f - K_(i)) / h, 0), 1)
    m0 = (P_(i + 1) - P_(i - 1)) / max(K_(i + 1) - K_(i - 1), 1) * h
    m1 = (P_(i + 2) - P_(i)) / max(K_(i + 2) - K_(i), 1) * h
    return P_(i) * (2 * u ** 3 - 3 * u * u + 1) + m0 * (u ** 3 - 2 * u * u + u) + P_(i + 1) * (-2 * u ** 3 + 3 * u * u) + m1 * (u ** 3 - u * u)


def turn(p, a, b, u):
    """Bakışı a'dan b'ye açı açı çevirir; noktaları karıştırmak yarım dönüşte kamerayı yere baktırıp savurur."""
    da, db = a - p, b - p
    ya, yb = math.atan2(da.y, da.x), math.atan2(db.y, db.x)
    ya += ((yb - ya + math.pi) % (2 * math.pi) - math.pi) * u
    pi_ = lerp(math.atan2(da.z, math.hypot(da.x, da.y)), math.atan2(db.z, math.hypot(db.x, db.y)), u)
    r = lerp(da.length, db.length, u)
    return p + Vector((math.cos(ya) * math.cos(pi_), math.sin(ya) * math.cos(pi_), math.sin(pi_))) * r


def raw_path(f, A):
    """Filtrelenmemiş rota: (konum, bakılan nokta, lens, baş yönü ya da None)"""
    B_ = beats
    pu = B_.pulse
    cl = Vector((*CLASH_AT, 0))
    hero = Vector((*A['hero_at'], 0.75))
    tower = Vector((0, 0.1, 3.5))
    t2 = Vector((*TOWER2, 0))
    orbit = lambda u: polar((0, 0), ORBIT_R, 2 * math.pi * u, lerp(4.6, 3.75, smooth(u)) + 1.1 * math.sin(math.pi * u))
    archer = Vector((*ARCHER_POSTS[1], 0)) + Vector((0.27, 0.18, POST_Z + 0.72))
    col_x = cl.x
    c0, c1 = B_.COLUMN
    if f < B_.DIVE:
        return GAME_CAM.copy(), GAME_TARGET.copy(), GAME_LENS, 225.0
    if f < c0:                                      # burgu dalış: gökten kalenin arkasındaki süvari koluna
        u = (f - B_.DIVE) / (c0 - B_.DIVE)
        e = u ** 1.7 * (1.4 - 0.4 * u)
        p = bez(GAME_CAM, Vector((16, 6, 34)), Vector((col_x + 0.4, -39, 13)), Vector((col_x, -28.5, 1.75)), e)
        return p, GAME_TARGET.lerp(Vector((col_x, -20.0, 1.2)), smooth(u * 1.1)), lerp(GAME_LENS, 15.5, smooth(u * 1.9)), lerp(225.0, 90.0, smooth((u - 0.05) / 0.9))
    if f < c1:                                      # iki atlı sırasının arasından
        u = (f - c0) / B_.BEAT / ((c1 - c0) / B_.BEAT)
        p = hermite_path([(0, (col_x, -28.5, 1.75)), (0.62, (col_x, -14.5, 1.30)), (1, (ORBIT_R, 0.0, 4.6))], u)
        return p, Vector((col_x - 0.2, p.y + 6, 1.15)).lerp(tower, smooth((u - 0.62) / 0.36)), 16.0, None
    o0, o1 = B_.ORBIT
    if f < o1:                                      # kule 360°
        return orbit(pu(f - o0) / ((o1 - o0) / B_.BEAT)), tower, 15.5, None
    if f < B_.RELEASE:                              # okçunun yüzüne sokulma, yay gerilir
        u = (f - o1) / (B_.RELEASE - o1)
        near = archer + Vector((0.72, 0.86, 0.06))       # yüzü ve gergin yayı önden görür
        p = hermite_path([(0, orbit(1.0)), (0.4, archer + Vector((1.6, 0.5, 0.3))), (0.8, near), (1, near + Vector((-0.10, 0.09, 0.10)))], u)
        return p, tower.lerp(archer + Vector((-0.02, 0.16, 0.0)), smooth(u * 3.2)), lerp(16.0, 27.0, smooth(u * 1.5)), None
    b0, b1 = B_.BREATH
    arr, q = A['hero_arrow'](f)
    fwd = q @ Vector((0, 1, 0))
    tip = arr + fwd * 0.9
    if f < b1:
        chase = arr - fwd * 0.60 + Vector((0.16, 0, 0.21))
        ahead = tip + fwd * 2.0 + Vector((0, 0, -0.12))
        if f < b0:
            u = smooth((f - B_.RELEASE) / 16.0)
            start = archer + Vector((0.62, 0.95, 0.16))
            p = start.lerp(chase, u)
            return p, turn(p, archer + Vector((-0.02, 0.16, 0)), ahead, smooth((f - B_.RELEASE) / 19.0)), lerp(27.0, 16.0, u), None
        sh = A['shield_at'](f)
        u = smooth((f - b0) / (b1 - b0))
        return chase.lerp(sh + Vector((1.18, -0.34, 0.16)), u), ahead.lerp(sh + Vector((-0.10, -0.10, 0.06)), min(1, u * 1.5)), lerp(16.0, 27.0, u), None
    l0, l1 = B_.BULLET
    az0 = math.radians(12)
    bul = lambda u: polar(cl, 2.95, az0 + 2 * math.pi * u, 1.62 + 1.05 * abs(math.sin(az0 + 2 * math.pi * u)))
    horses = cl + Vector((0, 0, 0.85))
    if f < l0:                                      # darbe, sonra şaha kalkan atlılara dönüş
        sh = A['shield_at'](b1)
        side = sh + Vector((1.18, -0.34, 0.16))
        u = smooth((f - b1 - 4) / (l0 - b1 - 4))
        p = bez(side, side + Vector((3.5, -0.8, 3.6)), bul(0) + Vector((-2.0, 0.2, 3.2)), bul(0), u)      # geriye doğru atlıların üstünden: bakış hiç dönmez
        return p, turn(p, sh, horses, smooth((p.x - 8.2) / 2.6)), lerp(27.0, 18.0, u), None
    if f < l1:                                      # bullet-time 360°
        return bul(pu(f - l0) / ((l1 - l0) / B_.BEAT)), horses, 18.0, None
    h0, h1 = B_.HERO
    LANE = 11.5
    hz = lambda u: polar(hero, 1.7, math.radians(-90) + 2 * math.pi * u, 1.45)
    if f < h0:                                      # düello hattının içinden alçak uçuş
        p = hermite_path([(l1, bul(1.0)), (347, (10.2, 12.0, 1.6)), (356, (5.9, 11.1, 1.15)), (h0, hz(0))], f)
        lane_look = Vector((p.x - 3.0, LANE + 0.5, 0.75))
        return p, turn(p, horses, lane_look, smooth((f - 341) / 9.0)).lerp(hero, smooth((f - 357) / 11.0)), lerp(18.0, 19.0, smooth((f - l1) / 20)), None
    if f < h1:                                      # ani yavaşlama: zıplayan kahramanın çevresinde 360°
        u = pu(f - h0) / ((h1 - h0) / B_.BEAT)
        return hz(u), hero + Vector((0, 0, 0.28 * math.sin(math.pi * min(1, u * 1.2)))), lerp(20.0, 22.5, math.sin(math.pi * u)), None
    S0, S1 = B_.SPIRAL
    ride = lambda ff: 3.4 + V_CHARGE * (B_.unit_time(ff) - B_.unit_time(B_.CHARGE)) / B_.UPS      # hücumun ön safı
    cs = Vector((0.0, 10.5, 0))
    r0 = ride(S0) + 3.5 - cs.y
    if f < S0:                                      # yıkılan kule → süvarinin arkası → içinden geçip önüne
        key = [(h1, hz(1.0)), (424, (-3.2, 10.6, 1.35)), (B_.BLAST, (-5.0, 9.2, 1.45)), (460, (-5.7, 6.7, 1.7)), (476, (-4.6, 3.8, 2.5)), (490, (-1.6, 3.2, 2.7)),
               (505, (0.0, ride(505) - 2.6, 1.9)), (518, (0.0, ride(518) - 0.6, 1.3)), (531, (0.5, ride(531) + 2.3, 0.95)), (S0, (cs.x, cs.y + r0, 1.5))]
        p = hermite_path(key, f)
        look_t = t2 + Vector((0.2, 0.2, lerp(2.6, 1.3, smooth((f - 442) / 25))))
        back = smooth((f - 511) / 21.0)             # öne geçince geriye döner
        a = math.pi / 2 + math.pi * back
        fw = Vector((p.x * 0.4, p.y + 7, 0.8))
        tgt = fw.lerp(p + Vector((math.cos(a) * 4, math.sin(a) * 4, -0.3)), smooth((f - 503) / 8.0))
        tgt = tgt.lerp(Vector((-1.45, ride(f) - 0.2, 1.0)), smooth((f - 524) / 10.0))
        return p, hero.lerp(look_t, smooth((f - h1) / 14.0)).lerp(tgt, smooth((f - 466) / 18.0)), lerp(18.0, 22.0, smooth((f - 520) / 18)), None
    u = min(max((f - S0) / (S1 - S0), 0.0), 1.0)    # ordunun çevresinde sarmal tırmanış: son kare = ilk kare
    e = smooth(u) * 0.65 + u * 0.35
    c = cs.lerp(GAME_TARGET, smooth((u - 0.2) / 0.8))
    ang = math.radians(lerp(90.0, 405.0, e))
    g = 0.0 if u <= 0 else e ** 2.0
    r_ = lerp(r0, math.hypot(GAME_OFF.x, GAME_OFF.y), g)
    p = Vector((c.x + math.cos(ang) * r_, c.y + math.sin(ang) * r_, lerp(1.5, GAME_OFF.z, e ** 1.6)))
    return p, Vector((-1.45 * (1 - smooth(u * 6)), ride(f if f < B_.SWAP else B_.SWAP - 1), 1.1)).lerp(c, smooth(u * 3.2)), lerp(22.0, GAME_LENS, smooth((u - 0.45) / 0.55)), None


class Drone:
    def __init__(self, A):
        n = beats.FRAMES
        U = [f * beats.DT for f in range(n)]
        raw = [raw_path(f, A) for f in U]
        P, Lk, Ln = (np.array([r[j] for r in raw], dtype=float) for j in (0, 1, 2))

        def gauss(a, s):                # döngüsel: ilk ve son kare birbirinin komşusu
            r = int(3 * s) + 1
            k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
            k /= k.sum()
            return sum(w * np.roll(a, -o, 0) for w, o in zip(k, range(-r, r + 1)))
        P, Ln = gauss(P, 3.2), gauss(Ln, 3.0)          # drone ataleti: ani hız değişimi yok
        Ln = np.array([L * (1 + (0.09 if f // beats.BEAT % 4 == 0 else 0.06) * beats.kick(f) * (0 if f < beats.DIVE or f >= 612 else 1)
                            * (0.0 if beats.BREATH[0] <= f < beats.BREATH[1] else 0.45 if 80 <= f < 250 else 1)) for f, L in zip(U, Ln)])
        D_ = Lk - P
        D_ /= np.linalg.norm(D_, axis=1, keepdims=True)
        look, vel, cur = np.zeros((n, 3)), np.zeros(3), D_[0].copy()
        om, ze, sub, ff = 0.62, 0.88, 8, 0.9       # ff: hedefin dönüş hızını önceden bil, kadraj kaymasın
        for lap in range(2):            # ikinci tur: yay durumu da döngüye oturur
            for i in range(n):
                tv = D_[i] - D_[i - 1]
                for s in range(sub):
                    tg = D_[i - 1] + (D_[i] - D_[i - 1]) * (s + 1) / sub
                    vel += (om * om * (tg - cur) - 2 * ze * om * (vel - ff * tv)) / sub
                    cur = cur + vel / sub
                look[i] = cur / np.linalg.norm(cur)
        yaw = np.unwrap(np.arctan2(look[:, 1], look[:, 0]))
        rate = np.gradient(yaw)
        rate[0] = rate[-1] = 0.0
        rate *= np.clip(np.linalg.norm(look[:, :2], axis=1) * 1.6 - 0.35, 0, 1)
        fr = np.arange(n)
        still = np.clip(np.minimum((fr - 45) / 15.0, (880 - fr) / 30.0), 0, 1)      # oyun bakışında yatış yok
        roll = np.clip(-gauss(np.roll(rate, -BANK_LEAD), 3.0) * BANK, -BANK_MAX, BANK_MAX) * still
        self.n, self.P, self.Ln, self.Q = n, P, Ln, []
        for f in range(n):
            lv = Vector(look[f])
            hd = raw[f][3]
            head = Vector((math.cos(math.radians(hd)), math.sin(math.radians(hd)), 0)) if hd is not None else Vector((lv.x, lv.y, 0)).normalized()
            right = lv.cross(head * 0.6 + Vector((0, 0, 1))).normalized()
            q = Matrix((right, right.cross(lv), -lv)).transposed().to_quaternion()
            q = q @ Quaternion((1, 0, 0), -FRAME_UP * 2 * math.atan(18.0 / Ln[f])) @ Quaternion((0, 0, 1), roll[f])
            for s0, amp in SHAKES.items():
                w = f - s0 / beats.DT
                ln = 6 if amp < 0.05 else 14
                if 0 <= w < ln:
                    a = amp * (1 - w / ln) ** 1.5
                    r = random.Random(f * 13)
                    q = q @ Quaternion((1, 0, 0), a * (1 if f % 2 else -1)) @ Quaternion((0, 1, 0), a * r.uniform(-1, 1))
                    self.P[f] += np.array([r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)]) * a * 0.5
            self.Q.append(q)
        self.focus = [float(np.linalg.norm(Lk[i] - P[i])) for i in range(n)]
        gap = (Vector(self.P[0]) - Vector(self.P[-1])).length
        print('DÖNGÜ kare 899→0: konum', round(gap, 3), 'm, açı', round(math.degrees(self.Q[-1].rotation_difference(self.Q[0]).angle), 3), '°, lens', round(Ln[-1] - Ln[0], 2))

    def at(self, f):
        i = int(round(f / beats.DT)) % self.n
        return Vector(self.P[i]), self.Q[i], float(self.Ln[i]), self.focus[i]


def build_camera(A):
    cd = bpy.data.cameras.new('FPV')
    cd.sensor_width, cd.sensor_fit = 36.0, 'AUTO'
    cd.clip_start, cd.clip_end = 0.03, 400
    cd.dof.use_dof, cd.dof.aperture_fstop = True, 2.4
    ob = bpy.data.objects.new('FPV', cd)
    sc.collection.objects.link(ob)
    sc.camera = ob
    return ob


def check_clearance(drone, f, frame, limit=0.2):
    """Kamera bir yüzeye girdi mi / fazla yaklaştı mı? (14 yönde ışın)"""
    dg = bpy.context.evaluated_depsgraph_get()
    dirs = [Vector(d).normalized() for d in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)] +
            [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]]
    p, best = drone.at(f)[0], (9.0, '')
    for d in dirs:
        ok, loc, _, _, ob, _ = sc.ray_cast(dg, p, d, distance=1.5)
        if ok and ob.name.split('.')[0] not in ('dust', 'grass', 'spark', 'hero_arrow', 'arrow', 'chunk'):
            best = min(best, ((loc - p).length, ob.name))
    return (frame, round(best[0], 2), best[1]) if best[0] < limit else None
