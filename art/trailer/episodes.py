# Dört hikâye. Hepsi aynı şarkı aralığında (beats.py): 0–80 sert · 80–250 sakin · 250–280 sessizlik · 280 DROP · 430 es · 440 ikinci drop · 590 es · 600 final
# (bütün zamanlar müzik birimi: 1 vuruş = 10)

def rings(rng, c, r0, r1, gap=1.0, jitter=0.16):
    """c çevresinde halka halka dizilmiş noktalar: [(x, y, r, açı)]"""
    out, r = [], r0
    while r <= r1:
        n = int(2 * math.pi * r / gap)
        a0 = rng.uniform(0, 6.28)
        for i in range(n):
            a = a0 + 2 * math.pi * i / n + rng.uniform(-.5, .5) * jitter / r
            q = r + rng.uniform(-jitter, jitter)
            out.append((c[0] + math.cos(a) * q, c[1] + math.sin(a) * q, q, a))
        r += gap * 0.95
    return out


def swept(x, y, riders, width=0.75):
    """Düz giden atlılardan ilki (x, y)'yi ne zaman çiğner? riders: [(x0, y0, yön açısı, hız, t0)] → (t, yön) ya da None"""
    best = None
    for x0, y0, yaw, v, t0 in riders:
        dx, dy = -math.sin(yaw), math.cos(yaw)
        s = (x - x0) * dx + (y - y0) * dy
        if s > 0 and abs((x - x0) * dy - (y - y0) * dx) < width:
            t = t0 + (s - 0.8) / v * beats.UPS
            if best is None or t < best[0]:
                best = (t, yaw)
    return best


def base_stage(tower=True):
    coll = new_coll('stage')
    build_light()
    build_ground(coll)
    build_grass(coll)
    build_surroundings(coll)
    return coll


# ================================================================ 1) SON DİRENİŞ
def ep_last_stand():
    """Yüzlerce düşmanın ortasında tek kalan asker diz çöker; kılıç inerken destek arkadan, sağdan, soldan gelir; ayağa kalkıp geri püskürtür.
    İlk kare: mavi halkanın ortasında tek kırmızı. Son kare: aynı açı, halka artık kırmızı."""
    global HAZE, SUN_DIR, trample
    SUN_DIR = Vector((0.75, 1.0, 0.30)).normalized()
    HAZE = (0.80, 0.42, 0.30)
    THEME.update(sky=((0.95, 0.30, 0.13), (0.42, 0.20, 0.22), (0.11, 0.11, 0.19), (0.035, 0.05, 0.11)), cloud=((0.85, 0.30, 0.18), 0.42),
                 sun=(7.0, 1.4, (1.0, 0.58, 0.32)), grass=((0.050, 0.060, 0.022), (0.12, 0.11, 0.045)), blade=(0.085, 0.085, 0.03), mist=0.36,
                 flake=((1.0, 0.32, 0.06), 9.0), exposure=0.6)
    trample = lambda x, y: np.clip(0.95 * np.exp(-(((x ** 2 + (y - 9) ** 2)) / 60.0)), 0, 1)
    base_stage()
    E = Episode([(0, 0), (100, 100), (250, 240), (280, 241.5), (310, 270), (390, 350), (430, 368), (440, 370), (590, 520), (600, 521), (640, 561)])
    rng, C = E.rng, (0.0, 9.0)
    E.load('hero_red', ['idle', 'attack', 'hurt', 'kneel', 'rise', 'block', 'skill', 'cheer', 'run', 'walk'])
    E.load('champ_blue', ['idle', 'walk', 'attack', 'death', 'block', 'raise'])
    E.load('soldier_blue', ['idle', 'block', 'run', 'attack', 'death', 'walk', 'hurt'])
    E.load('soldier_red', ['run', 'attack', 'cheer', 'idle', 'block', 'walk'])
    E.load('knight_red', ['run', 'attack', 'cheer', 'idle'])
    # ---- kahraman
    ang = {10: 60, 30: 200, 50: 320}                        # önce üç kişiyi devirir
    later = {370: 80, 390: 150, 410: 20, 430: 250, 450: 95, 470: 330, 490: 180}
    yw = lambda a: math.radians(a) - math.pi / 2            # dünya açısı → gövde açısı
    seg = [LOOP(-400, 'block', 44, yaw=yw(60))]
    for t, a in ang.items():
        seg += [ONCE(t - 10, 'attack', 20.0, yaw=yw(a))]
    seg += [LOOP(60, 'block', 44, yaw=yw(90)), ONCE(70, 'hurt', 8.0), LOOP(76, 'kneel', 46, yaw=0.0), ONCE(350, 'rise', 17.0)]
    prev = None
    for t, a in later.items():
        seg += [ONCE(t - 10 if t > 370 else 368, 'attack', 20.0, 0.0 if t > 370 else 0.40, yaw=yw(a), v=0.9 if t > 370 else 0.0)]
    seg += [LOOP(500, 'idle', 46, yaw=0.0), LOOP(514, 'cheer', 22)]
    hero_b = Script(*C, yw(60), seg)
    hero = E.unit('hero_red', hero_b, 1.06)
    E.keep.append(hero)
    hp = lambda u: Vector(hero_b(E.T(u))[:3])
    for t, a in list(ang.items()) + list(later.items()):
        E.attacker('soldier_blue', hero_b, t, math.radians(a), r0=3.4, power=1.0 if t < 100 else 1.25)
    # arkadan darbe: diz çöktüren asker
    E.attacker('soldier_blue', hero_b, 70, math.radians(262), strike=True, die=False, r0=3.4, after=[RUNS(268, 3.2, yaw=math.radians(60))])
    # ---- cellat
    ex, ey = 0.42, 9.0 + 0.98
    ey0 = ey + 0.95 * 55 / beats.UPS
    exe_b = Script(ex, ey0, math.pi, [LOOP(-400, 'idle', 46), WALK_(142, 0.95), LOOP(197, 'idle', 46), ONCE(203, 'raise', 28.0),
                                      ONCE(240, 'attack', 14.0, 0.34), *DIE(241.6, 3.4, 0.0, 18, 20)], hops=[(241.6, 259.6, 0.55)])
    exe = E.unit('champ_blue', exe_b, 1.16)
    E.keep.append(exe)
    exe.fling('itemR', 241.7, (1.2, 1.6, 4.8), 11, (1, 0.2, 0.3))
    # kurtaran ok: kahramanın omzunun üstünden gelir, tam DROP'ta saplanır
    tor = next(n for n in exe.tpl.part_names if 'torso' in n or 'spine' in n or 'chest' in n or 'body' in n)
    hit_p = exe.part_world(tor, 241.5).translation + Vector((0, -0.14, 0.12))
    E.arrow((-1.6, -6.0, 2.4), hit_p, 262, 280, rise=0.35, scale=1.5, stick=lambda u: exe.part_world(tor, E.T(u)))
    E.spark(hit_p, [241.5], 46, 4.6, 0.6, 14)
    # ---- süvari: arkadan, sağdan, soldan
    riders = []
    cav = []
    for k, (lx, dly) in enumerate(((1.35, 0), (-1.35, 2), (2.7, 5), (-2.7, 6), (1.5, 14), (-1.5, 16), (4.1, 9), (-4.1, 12))):
        cav.append((lx, 6.6, 0.0, 5.2, 275 + dly))
    for k, (ly, dly) in enumerate(((10.4, 0), (7.6, 3), (11.9, 6), (6.2, 9), (10.5, 15), (7.5, 17))):
        cav.append((2.4, ly, math.pi / 2, 5.2, 300 + dly))
    for k, (ly, dly) in enumerate(((10.4, 0), (7.6, 3), (11.9, 5), (6.2, 8), (10.5, 14))):
        cav.append((-2.4, ly, -math.pi / 2, 5.2, 330 + dly))
    for x, y, yaw, v, t in cav:             # (x, y): t anında bulunduğu yer
        dx, dy = -math.sin(yaw), math.cos(yaw)
        back = v * 160 / beats.UPS
        x0, y0 = x - dx * back, y - dy * back
        riders.append((x0, y0, yaw, v, t - 160))
        far = t + 75
        b = Script(x0, y0, yaw, [GAL(t - 160, v, rng.random()), GAL(far, 4.4, rng.random(), yaw=yaw + rng.uniform(-.5, .5)),
                                 GAL(460 + rng.uniform(0, 20), 3.6, yaw=facing(x + dx * 20, y + dy * 20, *C)), LOOP(512 + rng.uniform(0, 8), 'cheer', 22, rng.random())])
        u = E.unit('knight_red', b)
        u.win = (t - 100, 1e9)
        E.puffs('dust', lambda tt, b=b: b(tt)[:3], 7, 28, 0.75, 0.45, (t - 100, 500))
    # ---- mavi halka
    n_full = 0
    for x, y, r, a in rings(rng, C, 3.3, 14.5, 1.0):
        if r < 3.9 and abs(math.degrees(a) % 360 - 88) < 12:
            continue                                        # cellat buradan gelir
        yaw = facing(x, y, *C) + rng.uniform(-.2, .2)
        out = math.atan2(-math.cos(a), math.sin(a)) + rng.uniform(-.35, .35)
        near = r < 3.9
        seg = [LOOP(-400, 'block' if near and rng.random() < .6 else 'idle', rng.uniform(40, 52), rng.random())]
        hop = []
        sw = swept(x, y, riders)
        flee = 300 + rng.uniform(0, 60) + max(0, 14 - r) * 5
        if sw and sw[0] < flee + 30 and sw[0] > 250:
            t, d = sw
            d += rng.choice((-1, 1)) * rng.uniform(.3, .9)
            seg += DIE(t, rng.uniform(2.2, 4.0), d, 20)
            hop = [(t, t + 20, rng.uniform(.4, 1.0))]
        else:
            seg += [RUNS(flee, rng.uniform(2.6, 3.5), rng.random(), yaw=out)]
        b = Script(x, y, yaw, seg, hops=hop)
        if near:
            u = E.unit('soldier_blue', b, rng.uniform(.97, 1.04))
            if hop:
                u.fling('itemL', hop[0][0], (rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(3.5, 5)), 11)
                u.fling('itemR', hop[0][0] + 1, (rng.uniform(-1.5, 1.5), rng.uniform(-1, 1), rng.uniform(3, 4)), 13, (1, .2, .3))
            n_full += 1
        else:
            m = E.mob('soldier_blue', b, rng.uniform(.96, 1.05))
            if hop and rng.random() < .75:
                m.win = (-1e9, 520.5)           # son kesmeden sonra halka kırmızı okunsun
    # ---- kırmızı piyade: arkadan ve soldan akar, sonunda kahramanı çevreler
    end = hero_b(560)[:2]
    for i, (x, y, r, a) in enumerate(rings(rng, end, 2.1, 10.5, 1.12)):
        sx, sy = (x * 0.8 + rng.uniform(-3, 3), -9 - rng.uniform(0, 9)) if i % 3 else (-15 - rng.uniform(0, 8), y * .7 + rng.uniform(0, 5))
        d = math.hypot(x - sx, y - sy)
        v = rng.uniform(2.6, 3.4)
        t1 = 462 + r * 4 + rng.uniform(0, 16)
        t0 = t1 - d / v * beats.UPS
        b = Script(sx, sy, facing(sx, sy, x, y), [LOOP(-400, 'idle', 46), RUNS(t0, v, rng.random()), LOOP(t1, 'idle', 46, rng.random(), yaw=facing(x, y, *end)),
                                                LOOP(512 + r * 1.2, 'cheer', rng.uniform(19, 25), rng.random())])
        u = E.unit('soldier_red', b) if r < 2.6 else E.mob('soldier_red', b, rng.uniform(.96, 1.05))
        u.win = (t0 - 5, 1e9)
    E.weather(170, (0.5, -0.5, 0.45), 0.011)
    E.shakes = [(70, .02), (280, .045), (310, .03), (340, .03), (370, .03), (440, .04), (460, .025), (480, .025), (500, .02)]
    # ---- çekimler
    c = V3(*C, 0)
    exh = V3(ex, ey, 1.05)
    top = lambda p: p + V3(0, -9.5, 14.0)
    E.shots([
        (0, 40, lambda w, u: (top(c).lerp(c + V3(-2.5, -5.2, 4.2), smooth(w)), c + V3(0, 0, .4), lerp(30, 24, w))),
        (40, 80, lambda w, u: (orb(c, 2.5, 250 + 115 * w, 1.15), hp(u) + V3(0, 0, .68), 21)),
        (80, 120, lambda w, u: (c + V3(0.55 - .25 * w, 1.75 - .35 * w, .50), c + V3(0, .12, .60), 33)),
        (120, 160, lambda w, u: (orb((0, 9), 2.0, 250 - 8 * w, .80), c + V3(0.1, 2.0, .72), 22)),
        (160, 200, lambda w, u: (c + V3(1.55, .55 - .25 * w, .30), V3(*exe_b(E.T(u))[:2], .80), 24)),
        (200, 250, lambda w, u: (c + V3(3.0 - .25 * w, .35, .70), c + V3(.10, .50, .80), 25)),
        (250, 280, lambda w, u: (c + V3(-1.25 + .25 * w, -.70, .62), c + V3(.22, .62, .95), 25)),
        (280, 300, lambda w, u: (c + V3(3.0, .3, .75), c + V3(.10, .85 + .15 * w, .78), 18)),
        (300, 330, lambda w, u: (c + V3(.35, 2.3 - .3 * w, 1.15), c + V3(0, -3, .85), 23)),
        (330, 360, lambda w, u: (c + V3(-2.3 + .3 * w, .2, 1.2), c + V3(3, 0, .85), 23)),
        (360, 390, lambda w, u: (c + V3(2.3 - .3 * w, -.2, 1.2), c + V3(-3, 0, .85), 23)),
        (390, 440, lambda w, u: (orb((0, 9), 1.95, 60 + 360 * smooth(w * .9 + .05), lerp(.55, 1.05, w)), c + V3(0, 0, lerp(.55, .80, smooth(w))), 25)),
        (440, 520, lambda w, u: (hp(u) + V3(0, 0, 0) + orb((0, 0), 2.9, 320 - 190 * w, 1.15), hp(u) + V3(0, 0, .72), 22)),
        (520, 590, lambda w, u: (hp(u) + orb((0, 0), 3.0 + 2.6 * w, 250 + 20 * w, 1.2 + 2.2 * w), hp(u) + V3(0, 3.0 * w, .6), 22)),
        (590, 640, lambda w, u: ((hp(600) + V3(-1.2, -2.6, 1.0)).lerp(hp(600) + V3(0, -7.6, 10.2), smooth(w)), hp(600) + V3(0, 0, lerp(.9, .4, w)), lerp(26, 30, w))),
    ])
    return E


EPISODES = {1: ep_last_stand}
