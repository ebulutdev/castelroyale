# Kule İttifakı — BARİYERLER (build_assets.py tarafından aynı ad alanında exec edilir: sc, MAT, MB, render_view… hazır)
# Oyuncunun parmağıyla dizdiği 1 m'lik hücre parçaları. Duvarlar modülerdir:
# merkez dikme + komşuya doğru yarım kol (px=+gx, nx=-gx, py=+gy, ny=-gy); istemci komşulara göre birleştirir.
# Kademeler: 1 ahşap çit, 2 taş duvar, 3 okçu kulesi, 4 ateşli okçu kulesi, 5 iki katlı okçu kulesi, 6 mancınık kulesi.
ARMS = {'px': (1, 0), 'nx': (-1, 0), 'py': (0, 1), 'ny': (0, -1)}

def _rope_coil(mb, p, r, z, n=3):
    """Katmanlı sarmal kendir halat bağı (düz kalın silindir yerine gerçek ip sarımları)."""
    for k in range(n):
        zk = z + (k - (n - 1) / 2.0) * 0.022
        mb.lathe([(r - 0.008, zk - 0.009), (r + 0.007, zk), (r - 0.008, zk + 0.009)],
                 (p.x, p.y, 0.0), 12, (0.50, 0.41, 0.24), 'cloth', closed=True)

def stake(mb, p, rng):
    h = rng.uniform(0.86, 1.04)
    r = rng.uniform(0.072, 0.088)
    tilt = Vector((rng.uniform(-0.032, 0.032), rng.uniform(-0.032, 0.032), 1)).normalized()
    top = p + tilt * h
    mb.cyl(p - Vector((0, 0, 0.05)), top, r, r * 0.94, 10, jit((0.35, 0.21, 0.11), rng, 0.15), 'wood')
    # Yontulmuş sivri ahşap uç (taze kesilmiş açık iç odun)
    mb.cyl(top, top + tilt * rng.uniform(0.15, 0.20), r * 0.94, 0.004, 7, jit((0.58, 0.43, 0.26), rng, 0.1), 'wood', caps=False, smooth=False)

def wood_arm(mb, d, rng):
    d = Vector((d[0], d[1], 0))
    for t in ((0.25, 0.5) if d.x + d.y > 0 else (0.25,)):
        stake(mb, d * t, rng)
    side = Vector((d.y, -d.x, 0))
    if side.x + side.y > 0:
        side = -side
    for zr in (0.30, 0.68):
        mb.cyl(side * 0.1 + Vector((0, 0, zr)), d * 0.5 + side * 0.1 + Vector((0, 0, zr + 0.01)), 0.036, None, 8, (0.27, 0.17, 0.09), 'woodh')
        _rope_coil(mb, d * 0.25, 0.096, zr, n=3)

def wood_post(mb, rng):
    stake(mb, Vector((0, 0, 0)), rng)
    for zr in (0.30, 0.68):
        _rope_coil(mb, Vector((0, 0, 0)), 0.100, zr, n=3)

def stone_arm(mb, d, rng):
    stone_wall(mb, (0.0, 0.0), (d[0] * 0.5, d[1] * 0.5), rng, (False, False))

def stone_post(mb, rng):
    """Oyma köşe taşlı, demir kuşaklı, pirinç perçinli ve mazgallı orta çağ taş sur burcu."""
    # 1) Geniş yosunlu taş kaide (plinth)
    mb.box(-0.245, -0.245, 0.0, 0.245, 0.245, 0.13, (0.52, 0.50, 0.46), 'rock')
    # 2) İç harç çekirdeği + şaşırtmalı yontma kesme taş sıraları (ashlar blocks)
    mb.box(-0.190, -0.190, 0.12, 0.190, 0.190, 0.78, (0.24, 0.23, 0.21), 'rock')
    zz = 0.13
    for row_i, hh in enumerate((0.17, 0.16, 0.16, 0.16)):
        s = 0.212 - row_i * 0.004
        for sx in (-1, 1):
            for sy in (-1, 1):
                g = rng.uniform(0.84, 1.08)
                col = (0.64 * g, 0.62 * g, 0.57 * g)
                dx = 0.014 if (row_i + (1 if sx > 0 else 0)) % 2 == 0 else 0.0
                x0 = (0.008 if sx > 0 else -s - dx)
                x1 = (s + dx if sx > 0 else -0.008)
                y0 = (0.008 if sy > 0 else -s)
                y1 = (s if sy > 0 else -0.008)
                mb.box(x0, y0, zz, x1, y1, zz + hh - 0.012, col, 'rock')
        zz += hh
    # 3) Dövme demir köşe kuşağı + altın/pirinç perçinler
    mb.box(-0.222, -0.222, 0.43, 0.222, 0.222, 0.475, (0.20, 0.21, 0.24), 'metal')
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.sphere((sx * 0.224, sy * 0.224, 0.452), 0.016, (1, 1, 1), (0.82, 0.64, 0.22), 'gold', 6, 4)
    # 4) Taşkın yontma taş korniş + 4 köşe mazgal dişi (merlons) + demir başlık
    mb.box(-0.258, -0.258, zz, 0.258, 0.258, zz + 0.072, (0.72, 0.70, 0.65), 'rock')
    z_top = zz + 0.072
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * 0.175, sy * 0.175
            mb.box(cx - 0.072, cy - 0.072, z_top, cx + 0.072, cy + 0.072, z_top + 0.125, (0.66, 0.64, 0.59), 'rock')
            mb.box(cx - 0.080, cy - 0.080, z_top + 0.125, cx + 0.080, cy + 0.080, z_top + 0.148, (0.75, 0.73, 0.68), 'rock')
    mb.sphere((0.0, 0.0, z_top + 0.03), 0.048, (1.0, 1.0, 0.7), (0.22, 0.23, 0.26), 'metal', 8, 5)

def flame_cluster(mb, c, rng, s=1.0):
    """Organik, çok katmanlı kıvrımlı alev kümesi + parlayan kor yatağı."""
    c = Vector(c)
    # Kor yatağı
    for i in range(7):
        a = i / 7 * 6.283 + rng.uniform(-0.2, 0.2)
        d = rng.uniform(0.015, 0.065) * s
        mb.rock(c + Vector((math.cos(a) * d, math.sin(a) * d, 0.015 * s)),
                (0.035 * s, 0.030 * s, 0.020 * s), (0.95, 0.28, 0.04) if i % 2 else (0.14, 0.11, 0.10),
                'lamp' if i % 2 else 'rock', 1, rng)
    # İç sıcak sarı çekirdek + dış turuncu kıvrımlı alev dilleri
    mb.sphere(c + Vector((0, 0, 0.055 * s)), 0.065 * s, (1.0, 1.0, 1.25), (1.0, 0.85, 0.32), 'lamp', 10, 6)
    for i in range(6):
        a = i / 6 * 6.283 + rng.uniform(-0.25, 0.25)
        r = rng.uniform(0.022, 0.055) * s
        p0 = c + Vector((math.cos(a) * r, math.sin(a) * r, 0.03 * s))
        h = rng.uniform(0.14, 0.24) * s
        mid = p0 + Vector((math.cos(a + 0.4) * 0.025 * s, math.sin(a + 0.4) * 0.025 * s, h * 0.55))
        tip = c + Vector((math.cos(a + 0.9) * 0.02 * s, math.sin(a + 0.9) * 0.02 * s, h))
        col = (1.0, 0.52 + rng.uniform(0, 0.22), 0.08)
        mb.cyl(p0, mid, 0.036 * s, 0.024 * s, 7, col, 'lamp', caps=False)
        mb.cyl(mid, tip, 0.024 * s, 0.002, 7, (1.0, 0.72, 0.16), 'lamp', caps=False)

def archer(mb, p, tc, rng, fire=False, spyglass=False):
    """Detaylı orta çağ kule garnizon okçusu / gözcüsü: 35° profilden nişan alan korucu duruşu
    (gerili recurve yay, gergin V-kiriş ve ok kamera açısından net profilde okunur)."""
    p = Vector(p)
    # 35° çapraz nişan ekseni: yay ve gerili ok izometrik kameradan tam profilde parlar!
    f = Vector((0.92, 0.39, 0)).normalized() if not spyglass else Vector((1, 1, 0)).normalized()
    s = Vector((f.y, -f.x, 0)).normalized()
    up = Vector((0, 0, 1))
    hood_col = tuple(c * 0.58 + d for c, d in zip(tc['cloth'], (0.04, 0.03, 0.025)))
    olive = (0.22, 0.25, 0.14)
    leather = (0.28, 0.16, 0.08)
    dleather = (0.17, 0.095, 0.045)
    skin = (0.78, 0.56, 0.42)
    gold = (0.85, 0.65, 0.22)

    # 1) Bacaklar ve çizmeler (sağlam yan duruş: sol ayak önde, sağ arkada)
    fL = p + f * 0.07 - s * 0.065
    fR = p - f * 0.06 + s * 0.075
    hipL = p - s * 0.055 + up * 0.30
    hipR = p + s * 0.055 + up * 0.30
    for foot, hip in ((fL, hipL), (fR, hipR)):
        knee = (foot + hip) * 0.5 + f * 0.025
        mb.cyl(foot + up * 0.03, knee, 0.042, 0.038, 10, dleather, 'plain')
        mb.cyl(knee, hip, 0.042, 0.048, 10, (0.20, 0.17, 0.13), 'cloth')
        mb.sphere(foot + f * 0.03 + up * 0.025, 0.044, (1.0, 1.0, 0.55), dleather, 'plain', 8, 5)

    # 2) Kapitone gövde + deri yelek + kemer + pirinç toka
    mb.lathe([(0.0, 0.0), (0.125, 0.0), (0.112, 0.10), (0.104, 0.19), (0.118, 0.28), (0.072, 0.34), (0.0, 0.35)],
             p + up * 0.25, 16, olive, 'cloth')
    mb.lathe([(0.122, 0.03), (0.110, 0.12), (0.118, 0.24), (0.088, 0.30)],
             p + up * 0.27, 16, leather, 'plain')
    mb.lathe([(0.116, 0.0), (0.124, 0.005), (0.124, 0.036), (0.116, 0.042)],
             p + up * 0.34, 16, dleather, 'plain', closed=True)
    mb.sphere(p + f * 0.124 + up * 0.36, 0.020, (1, 1, 1), gold, 'gold', 6, 4)

    # 3) Takım rengi korucu omuz pelerini + kısa sırt pelerini + deri omuzluklar
    mb.lathe([(0.138, 0.0), (0.130, 0.05), (0.098, 0.10), (0.068, 0.13)],
             p + up * 0.50, 16, hood_col, 'cloth')
    # Arkaya dökülen kısa korucu pelerini
    cp_top_l = p - f * 0.09 - s * 0.10 + up * 0.58
    cp_top_r = p - f * 0.09 + s * 0.10 + up * 0.58
    cp_bot_l = p - f * 0.20 - s * 0.14 + up * 0.22
    cp_bot_r = p - f * 0.20 + s * 0.14 + up * 0.22
    mb.add([cp_top_l, cp_top_r, cp_bot_r, cp_bot_l], [(0, 1, 2, 3)], hood_col, 'cloth', smooth=True)
    for sx in (-1, 1):
        mb.sphere(p + s * (sx * 0.125) + up * 0.54, 0.055, (1.05, 1.05, 0.72), leather, 'plain', 10, 6)

    # 4) Baş: yüz + sakal + sivri korucu kukuletası (takım rengi)
    head = p + up * 0.67
    mb.sphere(head, 0.078, (0.98, 0.98, 1.03), skin, 'skin', 14, 9)
    mb.sphere(head + f * 0.050 - up * 0.040, 0.054, (1.0, 1.0, 0.78), (0.15, 0.10, 0.06), 'cloth', 10, 6)  # sakal
    # Kukuleta kubbesi + arka sivri uç (yüz önde açık)
    mb.sphere(head - f * 0.018 + up * 0.015, 0.092, (1.02, 1.02, 1.06), hood_col, 'cloth', 14, 9)
    mb.cyl(head - f * 0.06 + up * 0.075, head - f * 0.16 + up * 0.025, 0.048, 0.008, 10, hood_col, 'cloth')
    # Göz gölgesi / kaş siperi
    mb.cyl(head + f * 0.055 - s * 0.065 + up * 0.042, head + f * 0.055 + s * 0.065 + up * 0.042, 0.012, 0.012, 6, dleather, 'plain')

    # 5) Sadak (sağ kalçada / arkada, tüylü oklarla)
    q0 = p - f * 0.08 + s * 0.12 + up * 0.22
    q1 = p - f * 0.05 + s * 0.13 + up * 0.46
    mb.cyl(q0, q1, 0.036, 0.044, 10, leather, 'plain')
    mb.cyl(q1 - up * 0.02, q1, 0.047, 0.047, 10, gold, 'gold')
    for i in range(5):
        o = s * ((i - 2) * 0.012) + f * ((i % 2 - 0.5) * 0.012)
        mb.cyl(q1 + o, q1 + o + up * 0.11, 0.005, None, 4, (0.60, 0.44, 0.25), 'wood')
        mb.cyl(q1 + o + up * 0.075, q1 + o + up * 0.12, 0.013, 0.003, 4, (0.95, 0.94, 0.88) if i % 2 else tc['cloth'], 'cloth')

    shL = p - s * 0.125 + up * 0.53
    shR = p + s * 0.125 + up * 0.53

    if spyglass:
        # Gözcü pozu: iki elle pirinç dürbünü gözüne tutar, ufku tarar
        handL = head + f * 0.21 - s * 0.02 - up * 0.01
        handR = head + f * 0.11 + s * 0.03 - up * 0.015
        elL = (shL + handL) * 0.5 - s * 0.06 - up * 0.06
        elR = (shR + handR) * 0.5 + s * 0.08 - up * 0.05
        for sh_, el_, ha_ in ((shL, elL, handL), (shR, elR, handR)):
            mb.cyl(sh_, el_, 0.034, 0.028, 8, olive, 'cloth')
            mb.cyl(el_, ha_, 0.028, 0.025, 8, dleather, 'plain')
            mb.sphere(ha_, 0.028, (1, 1, 1), dleather, 'plain', 8, 5)
        eye = head + f * 0.07 + up * 0.01
        d_sg = (f + up * 0.10).normalized()
        mb.cyl(eye, eye + d_sg * 0.14, 0.020, 0.025, 12, (0.55, 0.36, 0.16), 'wood')
        mb.cyl(eye + d_sg * 0.14, eye + d_sg * 0.28, 0.026, 0.032, 12, gold, 'gold')
        mb.cyl(eye + d_sg * 0.27, eye + d_sg * 0.30, 0.036, 0.036, 12, (0.72, 0.52, 0.16), 'gold')
        mb.cyl(eye + d_sg * 0.295, eye + d_sg * 0.305, 0.026, 0.026, 12, (0.45, 0.78, 0.95), 'glass')
        return

    # 6) Gerçek gerili okçuluk pozu: sol kol yayı hedefe uzatır, sağ el kirişi çeneye çeker!
    bow_c = p + f * 0.28 - s * 0.03 + up * 0.56
    handR = p + f * 0.03 + s * 0.05 + up * 0.58
    elL = (shL + bow_c) * 0.5 - s * 0.02 - up * 0.02
    elR = shR - f * 0.07 + s * 0.06 + up * 0.02   # dengeli okçu dirseği
    for sh_, el_, ha_ in ((shL, elL, bow_c), (shR, elR, handR)):
        mb.cyl(sh_, el_, 0.034, 0.028, 8, olive, 'cloth')
        mb.cyl(el_, ha_, 0.028, 0.025, 8, dleather, 'plain')
        mb.sphere(ha_, 0.028, (1, 1, 1), dleather, 'plain', 8, 5)

    # Kavisli recurve uzun yay + gergin V kiriş + ok (+ ateş kulesinde yanan uç)
    pts = []
    for i in range(13):
        u = (i / 12.0) * 2.0 - 1.0
        au = abs(u)
        z_off = 0.36 * math.sin(u * 1.15) / math.sin(1.15)
        back = 0.16 * (au ** 1.8) - 0.018 * max(0.0, (au - 0.72) / 0.28) ** 2
        pts.append(bow_c + up * z_off - f * back)
    for a, b in zip(pts, pts[1:]):
        mb.cyl(a, b, 0.012, 0.011, 6, (0.42, 0.24, 0.09), 'wood')
    mb.cyl(bow_c - up * 0.05, bow_c + up * 0.05, 0.015, 0.015, 8, dleather, 'plain')
    # Çekili kiriş (üst uç → sağ el → alt uç)
    mb.cyl(pts[0], handR, 0.0032, None, 4, (0.90, 0.86, 0.74), 'cloth')
    mb.cyl(handR, pts[-1], 0.0032, None, 4, (0.90, 0.86, 0.74), 'cloth')
    # Nişan alan ok
    dir_a = (bow_c + s * 0.02 - handR).normalized()
    tip = handR + dir_a * 0.44
    mb.cyl(handR - dir_a * 0.02, tip, 0.0055, None, 5, (0.62, 0.46, 0.26), 'wood')
    mb.cyl(tip, tip + dir_a * 0.055, 0.014, 0.0, 5, (0.68, 0.70, 0.74), 'metal')
    mb.cyl(handR, handR + dir_a * 0.06, 0.014, 0.004, 4, tc['cloth'], 'cloth')
    if fire:
        mb.sphere(tip + dir_a * 0.025, 0.036, (1, 1, 1.3), (1.0, 0.55, 0.10), 'lamp', 8, 6)
        mb.sphere(tip + dir_a * 0.035, 0.020, (1, 1, 1.1), (1.0, 0.90, 0.45), 'lamp', 6, 4)

def pyramid_roof(mb, z0, z1, r, color, mat='tile'):
    c = [Vector((sx * r, sy * r, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    ap = Vector((0, 0, z1))
    for i in range(4):
        mb.add([c[i], c[(i + 1) % 4], ap], [(0, 1, 2)], color, mat)
    mb.box(-0.03, -0.03, z1 - 0.02, 0.03, 0.03, z1 + 0.06, (0.3, 0.2, 0.1), 'wood')

def flag(mb, base, h, tc):
    """Dalgalı 3B kumaş bayrak + pirinç alem."""
    base = Vector(base)
    top = base + Vector((0, 0, h))
    mb.cyl(base, top, 0.016, 0.013, 8, (0.34, 0.22, 0.11), 'wood')
    mb.sphere(top + Vector((0, 0, 0.018)), 0.026, (1, 1, 1), (0.85, 0.65, 0.22), 'gold', 8, 5)
    # 6 segmentli dalgalı bayrak + kırlangıç çentik
    nu, nv = 6, 3
    fdir = Vector((-0.707, 0.707, 0.0))
    nrm = Vector((0.707, 0.707, 0.0))
    verts = []
    for iu in range(nu + 1):
        u = iu / nu
        for iv in range(nv + 1):
            v = iv / nv
            wave = 0.024 * u * math.sin(u * 5.2)
            # Uçta hafif V kuyruk
            pull = -0.045 * (1.0 - abs(v * 2.0 - 1.0)) if iu == nu else 0.0
            p = top - Vector((0, 0, 0.03 + v * 0.18 + u * 0.025)) + fdir * (u * 0.28 + pull) + nrm * wave
            verts.append(p)
    st = nv + 1
    faces = [(iu * st + iv, (iu + 1) * st + iv, (iu + 1) * st + iv + 1, iu * st + iv + 1) for iu in range(nu) for iv in range(nv)]
    mb.add(verts, faces, tc['cloth'], 'cloth', smooth=True)

def merlons(mb, r, z, n=3, w=0.13, h=0.16, color=(0.66, 0.64, 0.6)):
    step = 2 * r / n
    for i in range(n):
        t = -r + step * (i + 0.5)
        for (x, y) in ((t, -r), (t, r), (-r, t), (r, t)):
            mb.box(x - w / 2, y - w / 2, z, x + w / 2, y + w / 2, z + h, color, 'rock')
            mb.box(x - w / 2 - 0.008, y - w / 2 - 0.008, z + h, x + w / 2 + 0.008, y + w / 2 + 0.008, z + h + 0.022, (0.74, 0.72, 0.68), 'rock')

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
    """Üstte ahşap askı çubuğu + altın uçlar + dalgalı sancak + altın arma madalyonu."""
    ym = (y0 + y1) / 2
    zm = (z0 + z1) / 2 + 0.04
    gold = (0.86, 0.66, 0.22)
    if face == 'x':
        n = Vector((1, 0, 0))
        ea = Vector((0, 1, 0))
        O = Vector((x, ym, z1))
        mb.cyl((x + 0.01, y0 - 0.03, z1 + 0.01), (x + 0.01, y1 + 0.03, z1 + 0.01), 0.014, None, 6, (0.32, 0.20, 0.10), 'woodh')
        for yy in (y0 - 0.035, y1 + 0.035):
            mb.sphere((x + 0.01, yy, z1 + 0.01), 0.020, (1, 1, 1), gold, 'gold', 6, 4)
        mb.cyl((x + 0.012, ym, zm), (x + 0.020, ym, zm), 0.065, None, 14, gold, 'gold')
    else:
        n = Vector((0, 1, 0))
        ea = Vector((1, 0, 0))
        O = Vector((ym, x, z1))
        mb.cyl((y0 - 0.03, x + 0.01, z1 + 0.01), (y1 + 0.03, x + 0.01, z1 + 0.01), 0.014, None, 6, (0.32, 0.20, 0.10), 'woodh')
        for yy in (y0 - 0.035, y1 + 0.035):
            mb.sphere((yy, x + 0.01, z1 + 0.01), 0.020, (1, 1, 1), gold, 'gold', 6, 4)
        mb.cyl((ym, x + 0.012, zm), (ym, x + 0.020, zm), 0.065, None, 14, gold, 'gold')
    hw = (y1 - y0) / 2
    H = z1 - z0
    pts = [(-hw, 0.0), (hw, 0.0), (hw, -H + 0.09), (0.0, -H), (-hw, -H + 0.09)]
    mb.prism(pts, O, ea, Vector((0, 0, 1)), n, 0.0, 0.012, tc['cloth'], 'cloth')
    # Alt kenar altın şerit
    tpts = [(-hw, -H + 0.12), (hw, -H + 0.12), (hw, -H + 0.09), (0.0, -H), (-hw, -H + 0.09)]
    mb.prism(tpts, O, ea, Vector((0, 0, 1)), n, 0.012, 0.016, gold, 'gold')

def tower_archer(mb, team, rng):
    tc = TEAM[team]
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        mb.cyl((sx * 0.34, sy * 0.34, -0.03), (sx * 0.27, sy * 0.27, 1.42), 0.052, 0.044, 10, jit((0.35, 0.21, 0.11), rng, 0.1), 'wood')
        # Taban taş ayakları
        mb.box(sx * 0.34 - 0.07, sy * 0.34 - 0.07, 0.0, sx * 0.34 + 0.07, sy * 0.34 + 0.07, 0.12, (0.55, 0.53, 0.49), 'rock')
    for (a, b) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        mb.cyl(Vector((a[0] * 0.32, a[1] * 0.32, 0.22)), Vector((b[0] * 0.28, b[1] * 0.28, 1.24)), 0.022, None, 6, (0.32, 0.2, 0.1), 'woodh')
        mb.cyl(Vector((b[0] * 0.32, b[1] * 0.32, 0.22)), Vector((a[0] * 0.28, a[1] * 0.28, 1.24)), 0.020, None, 6, (0.30, 0.19, 0.09), 'woodh')
        mb.cyl(Vector((a[0] * 0.30, a[1] * 0.30, 0.72)), Vector((b[0] * 0.30, b[1] * 0.30, 0.72)), 0.024, None, 6, (0.34, 0.22, 0.11), 'woodh')
    wood_platform(mb, 0.45, 1.42, rng)
    archer(mb, (0.04, 0.04, 1.52), tc, rng)
    flag(mb, (-0.41, -0.41, 1.52), 0.78, tc)
    banner(mb, 0.46, -0.17, 0.17, 1.18, 1.72, tc)
    # Korkuluk üstünde klan kalkanı + demir köşebentler
    nordic_shield(mb, (0.0, 0.46, 1.66), (1, 0, 0), (0, 1, 0), 0.125, tc)
    return {'shoot': (0.28, 0.28, 2.08), 'top': (0, 0, 2.35)}

def tower_fire(mb, team, rng):
    tc = TEAM[team]
    stone_block(mb, 0.42, 0.0, 1.05, rng)
    mb.box(-0.46, -0.46, 1.05, 0.46, 0.46, 1.12, (0.72, 0.7, 0.66), 'rock')
    wood_platform(mb, 0.44, 1.12, rng, rail=0.26)
    archer(mb, (0.08, 0.08, 1.22), tc, rng, fire=True)
    # Dövme demir ateş mangalı + organik alevler
    bc = Vector((-0.21, -0.21, 1.22))
    for sx, sy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        mb.cyl(bc + Vector((sx * 0.09, sy * 0.09, 0)), bc + Vector((sx * 0.045, sy * 0.045, 0.26)), 0.014, None, 6, (0.18, 0.18, 0.20), 'metal')
    mb.lathe([(0.04, 0.0), (0.14, 0.06), (0.155, 0.12), (0.145, 0.13), (0.0, 0.09)], bc + Vector((0, 0, 0.22)), 16, (0.16, 0.16, 0.18), 'metal')
    flame_cluster(mb, bc + Vector((0, 0, 0.31)), rng, s=1.05)
    flag(mb, (-0.41, 0.41, 1.22), 0.72, tc)
    banner(mb, 0.425, -0.18, 0.18, 0.48, 1.02, tc)
    nordic_shield(mb, (0.0, 0.43, 0.78), (1, 0, 0), (0, 1, 0), 0.13, tc)
    for t in (-0.18, 0.18):
        slit(mb, 'x', t, 0.45)
        slit(mb, 'y', t, 0.45)
    return {'shoot': (0.30, 0.30, 1.78), 'top': (0, 0, 2.05), 'fire': (-0.21, -0.21, 1.62), 'torches': [(-0.21, -0.21, 1.56)]}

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
    # Alt balkon (ahşap destekli çıkma)
    mb.box(0.30, 0.30, 1.10, 0.80, 0.80, 1.20, (0.45, 0.3, 0.16), 'woodh')
    for x, y in ((0.78, 0.32), (0.78, 0.78), (0.32, 0.78)):
        mb.box(x - 0.022, y - 0.022, 1.20, x + 0.022, y + 0.022, 1.46, (0.36, 0.23, 0.12), 'wood')
    mb.cyl((0.78, 0.32, 1.46), (0.78, 0.78, 1.46), 0.022, None, 6, (0.4, 0.26, 0.13), 'woodh')
    mb.cyl((0.78, 0.78, 1.46), (0.32, 0.78, 1.46), 0.022, None, 6, (0.4, 0.26, 0.13), 'woodh')
    for x, y in ((0.36, 0.74), (0.74, 0.36)):
        mb.cyl((x, y, 1.10), (0.44, 0.44, 0.74), 0.024, None, 6, (0.32, 0.2, 0.1), 'woodh')
    archer(mb, (0.56, 0.56, 1.20), tc, rng)
    archer(mb, (0.02, 0.02, 2.38), tc, rng)
    banner(mb, 0.43, -0.20, 0.20, 1.48, 2.24, tc)
    nordic_shield(mb, (0.0, 0.435, 1.92), (1, 0, 0), (0, 1, 0), 0.14, tc)
    tp = wall_torch_sconce(mb, (0.42, 0.24, 0.88), (1, 0, 0))
    flag(mb, (-0.36, -0.36, 2.38), 0.75, tc)
    return {'shoot': (0.14, 0.14, 2.95), 'shoot2': (0.64, 0.64, 1.78), 'top': (0, 0, 3.15), 'torches': [tp]}

def tower_catapult(mb, team, rng):
    """Detaylı burulmalı orta çağ mancınık kulesi: demir kuşaklı meşe şasi, halat bobini,
    dişli kurma çarkı, takviyeli kaşık kol ve taş cephane yığını."""
    tc = TEAM[team]
    mb.box(-0.5, -0.5, 0.0, 0.5, 0.5, 0.28, (0.55, 0.53, 0.5), 'rock')
    stone_block(mb, 0.46, 0.28, 1.5, rng)
    mb.box(-0.5, -0.5, 1.5, 0.5, 0.5, 1.58, (0.72, 0.7, 0.66), 'rock')
    merlons(mb, 0.46, 1.58, n=4, w=0.11)
    for t in (-0.22, 0.22):
        slit(mb, 'x', t, 0.7, r=0.46)
        slit(mb, 'y', t, 0.7, r=0.46)

    z = 1.58
    wood = (0.42, 0.26, 0.12)
    dwood = (0.30, 0.18, 0.08)
    iron = (0.24, 0.25, 0.28)
    rope = (0.58, 0.48, 0.28)
    # 1) Şasi kirişleri + demir köşe köşebentleri + dikme A-çerçevesi
    for sy in (-0.19, 0.19):
        mb.box(-0.37, sy - 0.04, z, 0.37, sy + 0.04, z + 0.075, wood, 'woodh')
        mb.cyl((-0.18, sy, z + 0.075), (-0.02, sy, z + 0.46), 0.028, 0.024, 8, wood, 'wood')
        mb.cyl((0.18, sy, z + 0.075), (-0.02, sy, z + 0.46), 0.028, 0.024, 8, wood, 'wood')
        # Demir köşebentler
        mb.box(-0.06, sy - 0.045, z + 0.40, 0.02, sy + 0.045, z + 0.47, iron, 'metal')
    for sx in (-0.31, 0.31):
        mb.box(sx - 0.04, -0.23, z + 0.015, sx + 0.04, 0.23, z + 0.075, dwood, 'woodh')
    # Üst durdurma yastığı (crossbar)
    mb.box(-0.07, -0.22, z + 0.42, 0.03, 0.22, z + 0.48, dwood, 'woodh')
    mb.cyl((-0.02, -0.14, z + 0.44), (-0.02, 0.14, z + 0.44), 0.042, 0.042, 10, (0.45, 0.34, 0.18), 'cloth')

    # 2) Burulmalı halat bobini (torsion skein) + yan dişli germe çarkı
    axle = Vector((0.08, 0.0, z + 0.16))
    mb.cyl(axle - Vector((0, 0.23, 0)), axle + Vector((0, 0.23, 0)), 0.036, None, 10, iron, 'metal')
    for oy in (-0.12, -0.07, -0.02, 0.03, 0.08, 0.13):
        mb.cyl(axle + Vector((0, oy - 0.02, 0)), axle + Vector((0, oy + 0.02, 0)), 0.056, None, 12, rope, 'cloth')
    # Kurma çıkrığı ve dişli çark (+Y tarafında görünür)
    w_c = Vector((0.25, 0.22, z + 0.14))
    mb.cyl(w_c - Vector((0, 0.44, 0)), w_c + Vector((0, 0.03, 0)), 0.022, None, 8, dwood, 'woodh')
    mb.cyl(w_c, w_c + Vector((0, 0.035, 0)), 0.115, None, 16, dwood, 'woodh')
    mb.cyl(w_c - Vector((0, 0.005, 0)), w_c + Vector((0, 0.040, 0)), 0.032, None, 10, iron, 'metal')
    for k in range(6):
        ang = k * math.pi / 3
        mb.cyl(w_c + Vector((0, 0.02, 0)), w_c + Vector((math.cos(ang) * 0.14, 0.02, math.sin(ang) * 0.14)), 0.010, None, 5, wood, 'wood')

    # 3) Atış kolu + demir kuşaklı taş kepçesi + kurma halatı + iri kaya mermisi
    long_end = axle + Vector((-0.54, 0, 0.62))
    mb.cyl(axle, long_end, 0.034, 0.022, 8, (0.48, 0.31, 0.15), 'wood')
    # Çıkrıktan kola giden germe halatı
    mb.cyl(w_c - Vector((0, 0.22, 0)), axle.lerp(long_end, 0.62), 0.008, None, 5, rope, 'cloth')
    # Demir kuşaklı kepçe
    mb.lathe([(0.0, -0.06), (0.09, -0.035), (0.105, 0.035), (0.095, 0.042)], long_end, 14, (0.32, 0.20, 0.09), 'wood')
    mb.lathe([(0.104, 0.015), (0.112, 0.024), (0.104, 0.034)], long_end, 14, iron, 'metal', closed=True)
    mb.rock(long_end + Vector((0, 0, 0.065)), (0.090, 0.088, 0.078), (0.50, 0.49, 0.46), 'rock', 2, rng)
    # Yedek taş cephane yığını
    for p_o, sc_o in (((0.32, -0.30, z + 0.05), 0.065), ((0.24, -0.34, z + 0.05), 0.060),
                      ((0.35, -0.22, z + 0.045), 0.058), ((0.30, -0.29, z + 0.12), 0.055)):
        mb.rock(Vector(p_o), (sc_o, sc_o * 0.95, sc_o * 0.85), (0.49, 0.48, 0.45), 'rock', 1, rng)

    flag(mb, (0.42, -0.42, 1.58), 0.65, tc)
    banner(mb, 0.505, -0.20, 0.20, 0.72, 1.46, tc, face='y')
    nordic_shield(mb, (0.47, 0.0, 1.12), (0, -1, 0), (1, 0, 0), 0.15, tc)
    tp = wall_torch_sconce(mb, (0.46, 0.30, 1.05), (1, 0, 0))
    return {'shoot': (-0.48, 0.0, 2.42), 'top': (0, 0, 2.55), 'torches': [tp]}

BARRIER_TOWERS = [('archer', tower_archer), ('fire', tower_fire), ('double', tower_double), ('catapult', tower_catapult)]

def render_barriers(man):
    man.setdefault('sprites', {})
    prev = man.get('barriers') or {}
    out = {'tiers': ['wood', 'stone', 'archer', 'fire', 'double', 'catapult'],
           'walls': dict(prev.get('walls', {})), 'towers': dict(prev.get('towers', {}))}
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = set(only[0]) if only else None
    import time as _btime

    def shot(name, builder, bevel=0.0):
        path = os.path.join(OUT, 'sprites', name + '.png')
        sig = f'barrier_v2:{QUALITY}:{name}'
        if pick and name not in pick:
            return None
        if not pick and 'checkpoint_skip' in globals() and checkpoint_skip(name, sig, path) and name in man['sprites']:
            print(f'[RESUME SKIP] {name}.png ({QUALITY})')
            return None
        t0 = _btime.time()
        coll = new_coll(name)
        mb = MB()
        meta = builder(mb)
        mb.build(name, coll, bevel=bevel)
        info = render_view(path, [coll], (0, 0, 0), k=2.0, emit_normal=True)
        info['file'] = rel(path)
        man['sprites'][name] = info
        drop_coll(coll)
        if 'checkpoint_record' in globals():
            checkpoint_record(name, sig, info['w'], info['h'], sc.cycles.samples, _btime.time() - t0, path)
        return meta or {}

    for mat, post, arm, bev in (('wood', wood_post, wood_arm, 0.0), ('stone', stone_post, stone_arm, 0.01)):
        w = dict(out['walls'].get(mat) or {'post': f'b_{mat}_post', 'arms': {}})
        w['arms'] = dict(w.get('arms', {}))
        shot(w['post'], lambda mb, post=post: post(mb, random.Random(5)), bevel=bev)
        for i, (key, d) in enumerate(ARMS.items()):
            name = f'b_{mat}_{key}'
            shot(name, lambda mb, arm=arm, d=d, i=i: arm(mb, d, random.Random(30 + i)), bevel=bev)
            w['arms'][key] = name
        out['walls'][mat] = w
    for kind, builder in BARRIER_TOWERS:
        entry = dict(out['towers'].get(kind, {}))
        for team in ('red', 'blue'):
            name = f'b_{kind}_{team}'
            meta = shot(name, lambda mb, builder=builder, team=team: builder(mb, team, random.Random(9)), bevel=0.006)
            entry[team] = name
            if meta:
                for k2, p in meta.items():
                    if k2 == 'torches':
                        entry['torches'] = [screen_off(tp, (0, 0, 0)) for tp in p]
                    else:
                        entry[k2] = screen_off(p, (0, 0, 0))
        out['towers'][kind] = entry
    man['barriers'] = out
