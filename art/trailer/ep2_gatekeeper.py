# ================================================================ 2) KAPIDAKİ SON ADAM
def ep_gatekeeper():
    """Gece. Halk kaleye kaçar; bir asker akıntının tersine yürüyüp kapının önünde tek başına durur. Surlardan ateş okları yağar.
    En zor anda, koruduğu halk kazma ve kepçelerle çıkıp onu korur."""
    global HAZE, SUN_DIR, trample
    SUN_DIR = Vector((-0.55, 1.0, 0.42)).normalized()           # dolunay
    HAZE = (0.10, 0.15, 0.27)
    THEME.update(sky=((0.085, 0.12, 0.22), (0.045, 0.07, 0.15), (0.02, 0.035, 0.085), (0.008, 0.014, 0.04)), cloud=((0.12, 0.16, 0.27), 0.46),
                 halo=((0.10, 0.14, 0.22), (2.2, 2.5, 3.0)), world=0.55, sun=(2.6, 0.8, (0.55, 0.70, 1.0)), rim=(0.9, (0.4, 0.6, 1.0)), fill=(0.22, (0.45, 0.55, 0.9)),
                 grass=((0.035, 0.060, 0.030), (0.08, 0.11, 0.055)), mist=0.45, dust=((0.22, 0.20, 0.20), (0.45, 0.30, 0.20), 0.05),
                 flake=((1.0, 0.36, 0.07), 14.0), fire=9.0, exposure=0.80)
    trample = lambda x, y: np.clip(np.maximum(0.9 * np.exp(-(x / 2.2) ** 2) * (y > 0.5), 0.8 * np.exp(-((y - 8) / 6) ** 2 - (x / 9) ** 2)), 0, 1)
    coll = base_stage()
    place_tower('red', 5, 'intact', 0, 0)
    for p in ARCHER_POSTS:
        place_archer_post(*p)
    E = Episode([(0, 0), (250, 250), (280, 252), (340, 310), (390, 360), (430, 378), (440, 380), (590, 530), (600, 531), (640, 571)])
    rng, H0 = E.rng, (0.0, 4.3)
    mb = MB()
    for sg in (-1, 1):
        palisade(mb, (sg * 3.9, 2.2), (sg * 10.5, 1.0), rng)
    mb.build('wall', coll, bevel=0.006).parent = None
    E.load('hero_red', ['idle', 'walk', 'attack', 'block', 'cheer', 'raise'])
    E.load('soldier_blue', ['run', 'idle', 'block', 'attack', 'death', 'walk'])
    E.load('miner_red', ['run', 'attack', 'cheer', 'idle'])
    E.load('cook_red', ['run', 'attack', 'cheer', 'idle'])
    E.load('archer_red', ['attack', 'idle'])
    yw = lambda a: math.radians(a) - math.pi / 2
    # ---- kahraman: akıntının tersine yürür, durur, kılıcını kaldırır, dövüşür, sıçrar
    v0 = (H0[1] - 1.5) / (58 / beats.UPS)
    hits = {320: 75, 340: 130, 360: 40}
    later = {400: 60, 420: 140, 440: 95, 460: 30, 480: 120}
    seg = [LOOP(-400, 'idle', 46), WALK_(72, v0), LOOP(130, 'idle', 46), LOOP(196, 'block', 44), ONCE(236, 'raise', 14.0), ONCE(252, 'attack', 22, 0.34)]
    for t, a in hits.items():
        seg.append(ONCE(t - 10, 'attack', 20.0, yaw=yw(a)))
    seg += [ONCE(370, 'attack', 20.0, yaw=yw(90), v=1.1), ONCE(390, 'block', 10, 0.1)]
    for t, a in later.items():
        seg.append(ONCE(t - 10, 'attack', 20.0, yaw=yw(a), v=0.7))
    seg = [s for s in seg if s[0] != 390 or s[2]['clip'] == 'attack']
    seg += [LOOP(490, 'idle', 46, yaw=0.0), LOOP(526, 'cheer', 22)]
    hb = Script(0.0, 1.5, 0.0, seg, hops=[(366, 384, 0.62)])
    E.keep.append(E.unit('hero_red', hb, 1.06))
    hp = lambda u: Vector((*hb(E.T(u))[:2], 0.0))
    for t, a in list(hits.items()) + [(380, 90)] + list(later.items()):
        E.attacker('soldier_blue', hb, t, math.radians(a), r0=7.0, v=3.0, late=True, power=1.5 if t == 380 else 1.1)
    # ---- kaçan halk; aynı kişiler ikinci drop'ta kapıdan çıkar
    folk = []
    for i in range(16):
        who = 'miner_red' if i % 2 else 'cook_red'
        x = rng.uniform(-1.5, 1.5) * (1 if i % 3 else 1.6)
        if abs(x) < 0.55:
            x += 0.7 * (1 if x > 0 else -1)
        y0 = 11.0 + i * 0.75 + rng.uniform(-.3, .3)
        v = rng.uniform(2.35, 2.75)
        t1 = (y0 - 3.0) / v * beats.UPS
        d = math.hypot(x, 2.4)
        b = Script(x, y0, math.pi, [RUNS(0, v, rng.random()), RUNS(t1, v, rng.random(), yaw=facing(x, 3.0, 0, 0.6))])
        E.unit(who, b, rng.uniform(.94, 1.03), win=(-1e9, t1 + (d - 0.5) / v * beats.UPS))
        folk.append(b)
        ang = math.radians(90 + (i - 7.5) * 11.5)
        px, py = math.cos(ang) * (2.0 + (i % 3) * .8), 4.9 + math.sin(ang) * (1.2 + (i % 3) * .7)
        s0 = 366 + i * 2.0
        vv = rng.uniform(2.9, 3.4)
        arr = s0 + math.hypot(px, py - 0.9) / vv * beats.UPS
        hit = math.ceil((arr + 6) / 10) * 10
        yo = math.atan2(-math.cos(ang) * .5, 1.0)
        out = [RUNS(s0, vv, rng.random()), LOOP(arr, 'attack', 20.0, ((arr - hit) / 20.0 + 0.45) % 1.0, yaw=yo), LOOP(500 + rng.uniform(0, 14), 'cheer', rng.uniform(18, 24), rng.random())]
        E.unit(who, Script(0.0, 0.9, facing(0, 0.9, px, py), out), rng.uniform(.94, 1.03), win=(s0, 1e9))
        E.spark((px - math.sin(yo) * 0.85, py + math.cos(yo) * 0.85, .7), [hit + 20 * k for k in range(4)], 5, 3.0)
    # ---- ateş okları: surların ardından, kahramanın üstünden
    land = []
    for k in range(120):
        u1 = rng.choice((320, 320, 330, 330, 340)) + (rng.uniform(-3, 5) if k > 24 else 0)
        e = Vector((rng.uniform(-9, 9), rng.uniform(8.4, 21), 0.0))
        E.arrow((e.x * .35 + rng.uniform(-3, 3), -3.5 - rng.uniform(0, 3), 2.0 + rng.uniform(0, 1.5)), e, 280 + rng.uniform(0, 7), u1, rise=rng.uniform(2.6, 4.2), scale=1.35, fire=k % 3 != 2)
        land.append((e, u1))
    for k in range(16):
        e, u1 = land[k]
        E.flame(e + Vector((0, 0, 0.05)), rng.uniform(.3, .6), (u1, 1e9), 3)
        E.burst('fire', e + Vector((0, 0, .3)), E.T(u1), 4, 12, .7, 1.0, 2.6)
        E.burst('smoke', e + Vector((0, 0, .4)), E.T(u1) + 2, 4, 50, .9, .5, 1.6)
    for k in range(5):
        e, u1 = land[k * 3]
        E.light(e + Vector((0, 0, .9)), (1.0, 0.40, 0.11), lambda u, u1=u1: 0 if u < u1 else 170 + 900 * math.exp(-(u - u1) / 5))
    # ---- sürü
    for j in range(17):
        for i in range(-11, 12):
            x, y = i * 0.95 + rng.uniform(-.25, .25) + (j % 2) * .45, 14.2 + j + rng.uniform(-.2, .2)
            stop = 104 + rng.uniform(0, 8) + j * .6
            seg = [RUNS(-200, 2.45, rng.random()), LOOP(stop, 'block' if rng.random() < .5 else 'idle', rng.uniform(40, 50), rng.random()), RUNS(214 + rng.uniform(0, 10), 2.3, rng.random())]
            hop = []
            yq = y - 2.3 * (300 - 219) / beats.UPS          # oklar düşerken bulunduğu yer
            if rng.random() < 0.50 and yq > 7.2:
                t = E.T(rng.choice((320, 330, 340)) + rng.uniform(0, 3))
                seg += DIE(t, rng.uniform(1.5, 3.2), rng.uniform(-1.2, 1.2), 18)
                hop = [(t, t + 18, rng.uniform(.3, .8))]
            else:
                seg += [LOOP(306 + rng.uniform(0, 20) if yq > 7.5 else 286, 'block', rng.uniform(40, 50), rng.random())]
                fl = 396 + rng.uniform(0, 60)
                if rng.random() < .35:
                    t = round(fl / 10) * 10
                    seg += DIE(t, rng.uniform(1.6, 2.8), rng.uniform(-.8, .8), 18)
                    hop = [(t, t + 18, rng.uniform(.2, .6))]
                else:
                    seg += [RUNS(fl, rng.uniform(2.8, 3.6), rng.random(), yaw=rng.uniform(-.35, .35))]
            b = Script(x, y + 2.45 * (stop + 200) / beats.UPS, math.pi, seg, hops=hop)
            E.mob('soldier_blue', b, rng.uniform(.96, 1.05))
            if rng.random() < 0.13 and not hop:
                E.flame(lambda u, b=b: Vector(b(E.T(u))[:3]) + Vector((.22, 0, 1.12)), .2, n=2)
    # ---- okçular, meşaleler
    for (px, py) in ARCHER_POSTS:
        for dx in (-0.27, 0.27):
            E.unit('archer_red', Script(px + dx, py + .18, 0.0, [LOOP(-400, 'idle', 44, rng.random()), ONCE(224, 'attack', 34 / .6, .04), ONCE(252.5, 'attack', 80, .695), LOOP(277, 'idle', 44)], z=POST_Z))
    for x, y in ((-1.25, 1.35), (1.25, 1.35), (-4.2, 2.6), (4.2, 2.6)):
        mb = MB()
        mb.beam((x, y, 0), (x, y, 1.15), 0.06, 0.06, (0, 1, 0), (0.2, 0.11, 0.05), 'wood')
        mb.build('torch', coll).parent = None
        E.flame((x, y, 1.15), .26)
        E.light((x, y + .12, 1.5), (1.0, 0.45, 0.15), 75 if abs(x) < 2 else 45)
    E.weather(150, (0.3, 0.4, 0.5), 0.010)
    E.shakes = [(320, .04), (330, .03), (340, .03), (350, .025), (370, .025), (440, .05), (460, .025), (480, .025), (500, .02), (520, .02)]
    fy = lambda u: min(b(E.T(u))[1] for b in folk)
    E.shots([
        (0, 40, lambda w, u: (V3(3.3 - .5 * w, fy(u) - .6, .95), V3(-.6, fy(u) + 2.6, .75), 21)),
        (40, 80, lambda w, u: (V3(-3.2 + 1.5 * w, 22 - 9 * w, 5.2 - 1.4 * w), V3(0, 2 + 1.5 * w, .9), 21)),
        (80, 130, lambda w, u: (V3(.75 - .2 * w, 6.9 - .5 * w, .55), V3(0, lerp(2.2, 4.3, w), .78), 26)),
        (130, 170, lambda w, u: (V3(-1.0 + .3 * w, 1.75, 1.15), V3(.1, 9, .75), 22)),
        (170, 210, lambda w, u: (V3(-3.2 + 5.2 * w, 10.4, .85), V3(-2.2 + 5.0 * w, 15.5, .85), 26)),
        (210, 250, lambda w, u: (V3(.45 - .1 * w, 5.9 - .3 * w, .78), V3(0, 4.3, .84), 34)),
        (250, 280, lambda w, u: (V3(1.5 - .2 * w, 5.75, .38), V3(0, 4.1, 1.0), 25)),
        (280, 318, lambda w, u: (V3(.9, 7.2 + .8 * w, .5), V3(0, 2.2, 2.2 + .9 * w), 19)),
        (318, 350, lambda w, u: (V3(3.2 - .8 * w, 6.6, 1.8), V3(-.5, 13.5, .6), 21)),
        (350, 390, lambda w, u: (hp(u) + orb((0, 0), 2.7, 330 - 80 * w, 1.1), hp(u) + V3(0, 0, .72), 22)),
        (390, 440, lambda w, u: (hp(u) + orb((0, 0), 2.15, 180 + 320 * smooth(w), .85), hp(u) + V3(0, .2, .95), 22)),
        (440, 480, lambda w, u: (hp(u) + V3(.5 - .3 * w, 3.7, 2.1 - .2 * w), hp(u) + V3(0, -1.0, .75), 21)),
        (480, 540, lambda w, u: (V3(-5.0 + 1.5 * w, 6.2 + 1.2 * w, 1.0), V3(0, 6.2, .65), 22)),
        (540, 590, lambda w, u: (V3(1.5 - 1.5 * w, 1.6, 2.6 + 1.6 * w), V3(0, 11, .4), 21)),
        (590, 640, lambda w, u: (V3(.6, 8.6 + 5.0 * smooth(w), 1.0 + 3.6 * smooth(w)), V3(0, 3.6, lerp(.9, 1.9, smooth(w))), 23)),
    ])
    return E


EPISODES[2] = ep_gatekeeper
