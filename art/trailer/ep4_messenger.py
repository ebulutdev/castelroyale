# ================================================================ 4) HABERCİ
def ep_messenger():
    """Kar. Tek sancaktar, peşinde düşman süvarisi. Köşeye sıkışınca döner: arkasındaki tepeden bütün ordusu doğar.
    Kaçmıyordu, onları tuzağa çekiyordu."""
    global HAZE, SUN_DIR, trample, relief
    SUN_DIR = Vector((0.9, 0.7, 0.42)).normalized()
    HAZE = (0.74, 0.82, 0.94)
    THEME.update(sky=((0.86, 0.80, 0.80), (0.62, 0.70, 0.82), (0.36, 0.50, 0.70), (0.14, 0.27, 0.50)), cloud=((0.93, 0.93, 0.97), 0.42), halo=((0.5, 0.42, 0.34), (3.2, 2.8, 2.3)),
                 world=0.62, sun=(3.6, 1.6, (1.0, 0.86, 0.70)), rim=(0.9, (0.6, 0.78, 1.0)), fill=(0.35, (0.8, 0.88, 1.0)), grass=((0.62, 0.68, 0.78), (0.86, 0.89, 0.94)),
                 dirt=((0.30, 0.27, 0.26), (0.62, 0.63, 0.67)), blade=(0.36, 0.36, 0.34), dry=(0.42, 0.35, 0.22), blade_h=0.7, season='winter', mist=0.62,
                 dust=((0.86, 0.89, 0.95), (0.8, 0.86, 1.0), 0.16), flake=((1, 1, 1), 0.5), exposure=0.0, pines=420, mount_r=88,
                 pine_ok=lambda x, y: abs(x) >= (4.0 + 0.5 * math.sin(y) if y < -9 else 11.0 + 0.2 * abs(y)),
                 grass_ok=lambda x, y: abs(x) < 12 and -36 < y < 34 and (math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1 < .35)
    trample = lambda x, y: np.clip(0.75 * np.exp(-(x / 1.7) ** 2) * (y < 4) + 0.35 * np.exp(-((y + 4) / 5) ** 2 - (x / 7) ** 2), 0, 1)
    RY, RH, flat = 19.0, 4.3, relief                # tepe: sırtı y=19'da, 4.3 m
    relief = lambda x, y: RH * np.exp(-((y - RY) / 7.0) ** 2) * np.exp(-(x / 34.0) ** 2) + flat(x, y) * np.clip((np.abs(x) - 14) / 10, 0, 1)
    base_stage()
    E = Episode([(0, 0), (80, 80), (160, 110), (200, 150), (250, 200), (280, 202), (290, 210), (390, 310), (430, 326), (440, 330), (590, 480), (600, 481), (640, 521)])
    rng = E.rng
    E.load('knight_red', ['run', 'attack', 'idle', 'skill', 'cheer', 'death'])
    E.load('knight_blue', ['run', 'attack', 'idle', 'skill', 'death'])
    V, stop, join = 4.9, 150, 296
    y0 = -V * stop / beats.UPS
    hb = Script(0.0, y0, 0.0, [GAL(0, V), ONCE(stop, 'skill', 31.2), LOOP(stop + 30, 'idle', 46, yaw=math.pi), GAL(join, V, yaw=math.pi),
                               LOOP(324, 'attack', 20, .20, v=3.2), GAL(372, 4.6), LOOP(452, 'idle', 46), LOOP(474, 'cheer', 24)])
    E.keep.append(E.unit('knight_red', hb, 1.06))
    hp = lambda u: Vector(hb(E.T(u))[:3])
    # sancak: eyerin arkasında direk + dalgalı kumaş
    mb = MB()
    mb.beam((0, 0, 0), (0, 0, 2.15), 0.035, 0.035, (0, 1, 0), (0.30, 0.18, 0.08), 'wood')
    wv = lambda q: 0.09 * math.sin(q * 7.0) * q
    for i in range(10):
        a, b = i * .105, (i + 1) * .105
        mb.beam((wv(a), -a, 1.80), (wv(b), -b, 1.80), 0.62, 0.012, (1, 0, 0), TEAM['red']['cloth'], 'cloth')
    ban = E._mesh(mb, 'banner')

    def banner(u):
        x, y, z, yaw, _ = hb(E.T(u))
        s = u / beats.UPS
        mv = 1.0 if E.T(u) < stop or join < E.T(u) < 452 else .25
        o = Vector((x + math.sin(yaw) * .32 - math.cos(yaw) * .16, y - math.cos(yaw) * .32 - math.sin(yaw) * .16, z + .55 + .05 * mv * math.sin(s * 14)))
        return o, Quaternion((0, 0, 1), yaw + .10 * math.sin(s * 5)) @ Quaternion((1, 0, 0), .10 * mv + .03 * math.sin(s * 9))
    E.mover(ban, banner)
    foot = lambda b, win=(-1e9, 1e9): E.puffs('dust', lambda t, b=b: b(t)[:3], 5, 26, .8, .6, win)
    foot(hb, (-40, 452))
    # yol arkadaşı: okla düşer
    mate = Script(1.25, y0 - .9, 0.0, [GAL(0, V, .4), ONCE(60, 'death', 34.0, v=2.6), ONCE(82, 'death', 34.0, 22 / 34)])
    E.unit('knight_red', mate)
    foot(mate, (-40, 60))
    # ---- kovalayanlar
    for i in range(54):
        row = i // 5
        lane = (i % 5 - 2) * 1.12 + rng.uniform(-.22, .22) + (row % 2) * .3
        gap = 4.6 + row * 2.5 + rng.uniform(-.4, .4)
        halt = stop + 6 + rng.uniform(0, 8) + row * 2
        yh = -5.6 - row * 1.75 + rng.uniform(-.3, .3)
        wide = lane * (1.9 if row < 5 else 1.0)
        fear = 214 + rng.uniform(0, 50) + row * 3
        seg = [GAL(0, (yh - (y0 - gap)) / (halt / beats.UPS), rng.random()), LOOP(halt, 'idle', rng.uniform(40, 50), rng.random()), ONCE(fear, 'skill', 31.2), LOOP(fear + 31, 'idle', 46)]
        if row < 4 and rng.random() < .8:
            seg += DIE(330 + 10 * row + 10 * rng.randrange(2), 2.0, math.pi + rng.uniform(-.6, .6), 18, 34)
        else:
            fl = max(306 + rng.uniform(0, 22) + max(0, 8 - row) * 3, fear + 33)
            seg += [GAL(fl, rng.uniform(4.6, 5.4), rng.random(), yaw=math.pi + rng.uniform(-.06, .06))]
        b = Script(lane, y0 - gap, 0.0, seg)

        def spread(t, b=b, add=wide - lane, halt=halt):     # açıklığa varınca yelpaze gibi açılırlar
            x, y, _, yaw, mix = b(t)
            x += add * smooth((t - halt + 45) / 45)
            return x, y, z_at(x, y), yaw, mix
        (E.unit if row < 3 else E.mob)('knight_blue', spread, rng.uniform(.97, 1.04))
        if row < 4:
            foot(spread, (-60, halt))
    for k in range(16):                                     # kovalarken atılan oklar
        u1 = 60 if k == 0 else 12 + k * 9 + rng.uniform(-3, 3)
        if k == 0:
            e = V3(mate(60)[0], mate(60)[1] - .2, 1.2)
        else:
            e = V3(rng.choice((-1, 1)) * rng.uniform(.7, 2.0), hp(u1).y + rng.uniform(1, 4), 0)
        E.arrow(e + V3(rng.uniform(-1, 1), -15, 1.2), e, u1 - 11, u1, rise=1.0, scale=1.25)
    # ---- tepeden doğan ordu
    for i in range(150):
        row, col = i // 15, i % 15 - 7
        x = col * 1.25 + rng.uniform(-.25, .25) + (row % 2) * .6
        if abs(x) < .85:                                    # kahramanın şeridi açık kalsın
            x += 1.1 * (1 if x >= 0 else -1)
        yb = RY + 6.5 + row * 1.9 + rng.uniform(-.35, .35) + abs(col) * .22
        end = 440 + rng.uniform(0, 14) - row * 4
        b = Script(x, yb, math.pi, [LOOP(-400, 'idle', 46, rng.random()), GAL(178 + rng.uniform(-3, 3), 4.6, rng.random()), GAL(214, rng.uniform(4.5, 5.0), rng.random()),
                                    LOOP(end, 'idle', 46, rng.random()), LOOP(470 + rng.uniform(0, 18), 'cheer', rng.uniform(20, 26), rng.random())])
        u = (E.unit if row == 0 else E.mob)('knight_red', b, rng.uniform(.96, 1.05))
        u.win = (170, 1e9)
        if row < 2 and i % 2 == 0:
            foot(b, (190, 440))
    for t in range(330, 420, 10):
        for k in range(2):
            y = hb(t)[1] - 1.0
            E.spark((rng.uniform(-3, 3), y, z_at(0, y) + 1.2), [t], 12, 4.2)
    E.weather(330, (0.5, -0.7, -0.75), 0.013, (5, 5, 3.5), .3)
    E.shakes = [(60, .03), (280, .04), (290, .02), (300, .02), (440, .05), (450, .03), (460, .03), (470, .03), (480, .03)]
    zz = lambda x, y, h: V3(x, y, z_at(x, y) + h)
    h2 = hp(230)
    E.shots([
        (0, 40, lambda w, u: (hp(u) + V3(1.2 - .5 * w, 3.5 - .3 * w, .70), hp(u) + V3(.25, -1.2, 1.05), 22)),
        (40, 80, lambda w, u: (hp(u) + V3(3.1, .3 - 1.0 * w, 1.05), hp(u) + V3(.5, -.7, .95), 22)),
        (80, 160, lambda w, u: (hp(u) + orb((0, 0), 2.55, 15 + 130 * smooth(w), .95), hp(u) + V3(0, 0, 1.05), 24)),
        (160, 200, lambda w, u: (hp(u) + V3(-1.5, -10.5 + 1.5 * w, 10.5 - 1.5 * w), hp(u) + V3(0, -4.2, 0), 22)),
        (200, 235, lambda w, u: (V3(-1.5, -5.2, 1.6), V3(0, .3, 1.15), 27)),
        (235, 300, lambda w, u: (h2 + V3(.65 - .3 * w, -2.9 - 2.3 * smooth((w - .45) / .5), .85), h2 + V3(0, 0, 1.15 + .25 * smooth((w - .45) / .5)), lerp(25, 42, smooth((w - .45) / .5)))),
        (300, 345, lambda w, u: (zz(3.4 - 1.2 * w, 11.5 - 4 * w, .95), zz(0, 17.5 - 6 * w, 1.0), 22)),
        (345, 390, lambda w, u: (V3(-2.5 + 1.5 * w, 13.5 - 9 * w, 7.4 - 1.5 * w), V3(0, -7 - 3 * w, .5), 21)),
        (390, 440, lambda w, u: (hp(u) + orb((0, 0), 2.7, 250 + 340 * smooth(w), 1.25), hp(u) + V3(0, 0, 1.05), 22)),
        (440, 500, lambda w, u: (hp(u) + V3(3.1 - .4 * w, -1.2, 1.15), hp(u) + V3(-.2, -.9, .85), 21)),
        (500, 545, lambda w, u: (hp(u) + V3(.9, 3.4, 1.9), hp(u) + V3(0, -4, .7), 21)),
        (545, 590, lambda w, u: (hp(u) + V3(-1.4 + .6 * w, -4.2 + .6 * w, .75), hp(u) + V3(0, 0, 1.15), 23)),
        (590, 640, lambda w, u: (hp(600) + orb((0, 0), 3.0 + 6.5 * smooth(w), 285 + 35 * w, 1.1 + 5.2 * smooth(w)), hp(600) + V3(0, .8 * w, 1.15), 23)),
    ])
    return E


EPISODES[4] = ep_messenger
