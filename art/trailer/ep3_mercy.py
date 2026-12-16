# ================================================================ 3) MERHAMET
def ep_mercy():
    """İki ordunun ortasında iki şampiyon. Atlı karşılaşma, yaya düello; kazanan son darbeyi yere indirir, elini uzatır. İki ordu birlikte kılıç kaldırır."""
    global HAZE, SUN_DIR, trample
    SUN_DIR = Vector((-0.9, 0.8, 0.50)).normalized()
    HAZE = (1.0, 0.74, 0.44)
    THEME.update(sky=((1.0, 0.66, 0.34), (0.80, 0.62, 0.48), (0.36, 0.46, 0.62), (0.10, 0.22, 0.44)), cloud=((1.0, 0.82, 0.60), 0.50), halo=((0.9, 0.6, 0.25), (4.0, 3.2, 1.9)),
                 world=0.75, sun=(6.0, 1.2, (1.0, 0.80, 0.52)), grass=((0.16, 0.12, 0.035), (0.30, 0.22, 0.075)), blade=(0.24, 0.17, 0.05), dry=(0.36, 0.27, 0.10),
                 dirt=((0.16, 0.11, 0.065), (0.34, 0.25, 0.16)), season='autumn', mist=0.27, dust=((0.60, 0.47, 0.32), (0.9, 0.66, 0.40), 0.20),
                 flake=((0.95, 0.80, 0.50), 1.2), exposure=0.12)
    trample = lambda x, y: np.clip(np.maximum(1.0 * np.exp(-(((x ** 2 + (y - 9) ** 2)) / 28.0) ** 2), 0.8 * np.exp(-((y - 9) / 1.6) ** 2)), 0, 1)
    base_stage()
    E = Episode([(0, 0), (250, 250), (280, 252), (290, 260), (340, 310), (380, 320), (430, 348), (440, 350), (590, 500), (600, 501), (640, 541)])
    rng, C = E.rng, (0.0, 9.0)
    c = V3(*C, 0)
    E.load('champ_red', ['idle', 'walk', 'attack', 'block', 'kneel', 'rise', 'offer', 'cheer', 'raise'])
    E.load('champ_blue', ['idle', 'walk', 'attack', 'block', 'kneel', 'rise', 'take', 'cheer', 'hurt'])
    for team in ('red', 'blue'):
        E.load('knight_' + team, ['run', 'attack', 'idle'])
        E.load('soldier_' + team, ['idle', 'cheer', 'block'])
    # ---- atlı karşılaşma: 40'ta ilk geçiş, 80'de ikinci
    V = 5.2
    span = V * 60 / beats.UPS
    riders = {}
    for team, sx, lane in (('red', -1, 8.48), ('blue', 1, 9.52)):
        for n, (tm, win) in enumerate(((40, (-1e9, 40.6)), (80, (40.6, 80.5)))):
            s2 = sx if n == 0 else -sx
            yaw = -math.pi / 2 if s2 < 0 else math.pi / 2
            b = Script(s2 * (span + 0.45), lane, yaw, [GAL(tm - 60, V, rng.random()), ONCE(tm - 7, 'attack', 26.0, 0.22, v=V), GAL(tm + 9, V, rng.random())])
            E.keep.append(E.unit('knight_' + team, b, 1.04, win=win))
            riders[team, n] = b
            E.puffs('dust', lambda t, b=b: b(t)[:3], 4, 30, 0.8, 0.5, (win[0] if n else -60, win[1]))
    E.spark((0, 9, 1.45), [40, 80], 34, 5.0, 0.8, 14)
    E.burst('dust', (0, 9, .5), 79, 22, 40, 1.5, .50, 4.0)
    # ---- yaya düello: diz üstünden kalkış, birbirinin çevresinde dönüş, sıçrayarak çarpışma
    R0, A0, t0, w_ = 1.65, math.radians(200), 128, math.radians(88) / 72
    aE = A0 + w_ * (226 - t0)
    ds = V3(math.cos(aE), math.sin(aE), 0)          # merkezden kırmızıya
    sd = V3(-ds.y, ds.x, 0)

    def circle(side):
        def fn(t):
            a = A0 + side * math.pi + w_ * (min(t, 226) - t0) * smooth((t - 120) / 20) if t < 140 else A0 + side * math.pi + w_ * (min(t, 226) - t0)
            x, y = C[0] + math.cos(a) * R0, C[1] + math.sin(a) * R0
            return x, y, 0.0, facing(x, y, *C), [('walk', (t - t0) / 30.0, 0.55), ('block', (t - t0) / 60.0 + .2, 0.45)]
        return fn
    brains, KN = {}, 350                            # KN: kılıç yere iner
    for team, side in (('red', 0), ('blue', 1)):
        a, e = A0 + side * math.pi, aE + side * math.pi
        x, y = C[0] + math.cos(a) * R0, C[1] + math.sin(a) * R0
        pre = Script(x, y, facing(x, y, *C), [LOOP(-400, 'kneel', 46), ONCE(94 + 5 * side, 'rise', 24.0)])
        ex, ey = C[0] + math.cos(e) * R0, C[1] + math.sin(e) * R0
        yaw = facing(ex, ey, *C)
        seg = [LOOP(226, 'block', 60, .2), ONCE(241, 'attack', 22.0, 0.0, v=(R0 - 0.46) / (12 / beats.UPS)), (253, 'duel', dict(first=side == 0, shift=0))]
        if team == 'red':
            seg += [ONCE(320, 'attack', 20.0), ONCE(336, 'raise', 9.0), ONCE(347.4, 'attack', 13.0, 0.34, yaw=yaw + 0.42),
                    HOLD(351, 'attack', 0.56), WALK_(372, 0.22, yaw=yaw), LOOP(384, 'offer', 50, yaw=yaw), LOOP(440, 'idle', 46), LOOP(470, 'cheer', 24)]
        else:
            seg += [LOOP(320, 'block', 40, 0.3), ONCE(330, 'hurt', 8.0), LOOP(336, 'kneel', 46), LOOP(398, 'take', 46), ONCE(418, 'rise', 24.0), LOOP(444, 'idle', 46), LOOP(474, 'cheer', 24)]
        brains[team] = Chain([(-999, pre), (124, circle(side)), (226, Script(ex, ey, yaw, seg, hops=[(241, 254, 0.50)]))])
        u = E.unit('champ_' + team, brains[team], 1.14, win=(80.5, 1e9))
        E.keep.append(u)
        if team == 'blue':
            u.fling('itemR', 330.2, (-ds.x * 1.4 + sd.x * .9, -ds.y * 1.4 + sd.y * .9, 5.4), 13, (1, .3, .2))      # kılıcı elinden uçar
        else:
            u.fling('itemR', 372, (sd.x * 1.0, sd.y * 1.0, 1.2), 5, (1, .1, 0))                                     # kendi kılıcını bırakır
    E.spark(c + V3(0, 0, 1.15), [252], 70, 5.6, .8, 18)
    E.spark(c + V3(0, 0, .85), [270, 290, 310], 22, 4.0, .8, 9)
    E.spark(c + V3(0, 0, .85), [330], 50, 5.0, .8, 14)
    ground = c - ds * .15 + sd * .35
    E.spark(ground + V3(0, 0, .12), [KN], 60, 5.0, .7, 16)
    E.burst('dust', ground + V3(0, 0, .2), KN, 9, 26, .6, .40, 3.0)
    # ---- iki ordu: güney kırmızı, kuzey mavi; atlı koridoru açık
    for x, y, r, a in rings(rng, C, 4.6, 15.0, 1.0):
        if abs(y - 9) < 1.5 or (5.2 < y < 9 and x < 3.0):
            continue
        team = 'red' if y < 9 else 'blue'
        wave = 452 + r * 3.2 + rng.uniform(0, 5)
        b = Script(x, y, facing(x, y, *C) + rng.uniform(-.15, .15), [LOOP(-400, 'idle' if rng.random() < .75 else 'block', rng.uniform(40, 54), rng.random()),
                                                                    LOOP(wave, 'cheer', rng.uniform(18, 25), rng.random())])
        (E.unit if r < 5.2 else E.mob)('soldier_' + team, b, rng.uniform(.96, 1.05))
    E.weather(110, (0.5, 0.15, 0.06), 0.008)
    E.shakes = [(40, .04), (80, .05), (280, .045), (300, .025), (320, .025), (340, .03), (400, .03), (440, .055)]
    rd = lambda u: V3(*riders['red', 0](E.T(u))[:3])
    bl = lambda u: V3(*riders['blue', 1](E.T(u))[:3])
    dg = math.degrees(aE)
    R_ = lambda u: V3(*brains['red'](E.T(u))[:3])
    B_ = lambda u: V3(*brains['blue'](E.T(u))[:3])
    E.shots([
        (0, 40, lambda w, u: (rd(u) + V3(2.6 - .6 * w, -1.9 + .5 * w, .75), rd(u) + V3(.5 * w, .2, 1.0), 22)),
        (40, 80, lambda w, u: (bl(u) + V3(-2.7, 1.0 - .3 * w, 1.75 - .25 * w), bl(u) + V3(4.0, -.45, 1.0), 23)),
        (80, 120, lambda w, u: (c + V3(.3, -4.4 + .3 * w, .60), c + V3(0, 0, .65), 16)),
        (120, 200, lambda w, u: (orb(C, 4.3, 270 + 200 * w, .95 + .5 * math.sin(math.pi * w)), c + V3(0, 0, .70), 17)),
        (200, 225, lambda w, u: (R_(u).lerp(c, .62 - .06 * w) + V3(.25, 0, .80), R_(u) + V3(0, 0, .92), 29)),
        (225, 250, lambda w, u: (B_(u).lerp(c, .62 - .06 * w) + V3(-.25, 0, .80), B_(u) + V3(0, 0, .92), 29)),
        (250, 280, lambda w, u: (orb(C, 3.3, dg + 62 + 22 * w, .42), c + V3(0, 0, 1.05), 22)),
        (280, 340, lambda w, u: (orb(C, 2.9, dg + 84 - 75 * w, 1.05), c + V3(0, 0, .80), 22)),
        (340, 400, lambda w, u: (orb(C, 2.35, dg + 100 + 350 * smooth(w), .95), c + V3(0, 0, .80), 22)),
        (400, 430, lambda w, u: (c + ds * (1.5 + .2 * w) + sd * 1.9 + V3(0, 0, 1.0), c - ds * .1 + V3(0, 0, .95 - .2 * w), 23)),
        (430, 440, lambda w, u: (c - ds * 1.75 - sd * .55 + V3(0, 0, .40), c + ds * .35 + V3(0, 0, 1.05), 23)),
        (440, 470, lambda w, u: (c + sd * (2.7 - .5 * w) - ds * .2 + V3(0, 0, .55), c + V3(0, 0, .62), 25)),
        (470, 520, lambda w, u: (c - sd * (2.30 - .30 * w) + ds * .1 + V3(0, 0, .80), c + V3(0, 0, .74), 25)),
        (520, 555, lambda w, u: (orb(C, 2.7, dg + 90 - 40 * w, 1.0), c + V3(0, 0, .82), 24)),
        (555, 590, lambda w, u: (orb(C, 2.6, 215 + 24 * w, 1.5), orb(C, 8.5, 218 + 26 * w, 1.0), 23)),
        (590, 640, lambda w, u: (orb(C, 3.0 + 5.4 * smooth(w), 250 + 70 * w, 1.1 + 5.6 * smooth(w)), c + V3(0, 0, .8 - .3 * w), 22)),
    ])
    return E


EPISODES[3] = ep_mercy
