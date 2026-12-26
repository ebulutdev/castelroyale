# Yeni yetenek simgeleri (ab_spear, ab_banner, ab_doom): blender -b -P art/ab_icons.py -- [--ikon=spear,doom] [--fast]
# Üslup öteki ab_*.webp simgeleriyle birdir: kabartma levhalar, aynı ışık, 160×160, saydam zemin.
import sys, os
_BURASI = os.path.dirname(os.path.abspath(__file__))
_kaynak = open(os.path.join(_BURASI, 'build_assets.py'), encoding='utf-8').read().rstrip()
assert _kaynak.endswith('main()')
__file__ = os.path.join(_BURASI, 'build_assets.py')
exec(compile(_kaynak[:-6], __file__, 'exec'))
ARA = os.path.join(_BURASI, '_tmp', 'yetenek', 'a7'); os.makedirs(ARA, exist_ok=True)

LIT, BUZ, MAVI = (0.98, 0.66, 0.20), (0.80, 0.93, 1.0), (0.03, 0.22, 0.85)
STEEL, GOLD, RED, WOOD = (0.80, 0.85, 0.92), (0.90, 0.66, 0.22), (0.42, 0.028, 0.022), (0.36, 0.19, 0.09)
EARTH, EARTH2, KOR = (0.27, 0.17, 0.09), (0.42, 0.29, 0.17), (1.0, 0.36, 0.05)


def yassi(mb, P, z0, z1, renk, mat, aci=0.0, k=1.0, o=(0, 0)):
    ex, ey, ez = _ui_axes(); c, s = math.cos(aci), math.sin(aci)
    mb.prism([(o[0] + k * (x * c - y * s), o[1] + k * (x * s + y * c)) for x, y in P], (0, 0, 0), ex, ey, ez, z0, z1, renk, mat)


def simsek(yol, gen):
    """Kırık çizgiden yıldırım: uçta sivrilen kapalı çokgen"""
    n = len(yol); sol, sag = [], []
    for i, (x, y) in enumerate(yol):
        a, b = yol[max(0, i - 1)], yol[min(n - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy)
        w = gen * (1 - i / (n - 1)) ** 0.7 if i else gen * 0.55
        sol.append((x - dy / L * w, y + dx / L * w)); sag.append((x + dy / L * w, y - dx / L * w))
    return sol[:-1] + [yol[-1]] + sag[:-1][::-1]


def yildirim(mb, yol, gen, z):
    """Mavi dış levha, üstünde beyaz çekirdek"""
    yassi(mb, simsek(yol, gen * 1.9), z - 0.03, z, MAVI, 'plain')
    yassi(mb, simsek(yol, gen), z, z + 0.03, BUZ, 'plain')


def spear(mb):
    """Gökten inen mızrak, çevresinde yıldırım"""
    ex, ey, ez = _ui_axes(); a = math.radians(-118)                 # uç aşağı sola
    R = lambda x, y: (x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))
    yildirim(mb, [(0.60, 0.34), (0.34, 0.08), (0.52, 0.02), (0.22, -0.30), (0.36, -0.36), (0.06, -0.66)], 0.062, -0.02)
    yildirim(mb, [(-0.02, 0.62), (-0.28, 0.40), (-0.12, 0.33), (-0.42, 0.04), (-0.30, -0.02), (-0.60, -0.32)], 0.056, -0.02)
    p0, p1 = R(-0.74, 0), R(0.26, 0)
    mb.cyl(ex * p0[0] + ey * p0[1] + ez * 0.09, ex * p1[0] + ey * p1[1] + ez * 0.09, 0.046, 0.054, 12, WOOD, 'wood')
    for x in (-0.70, -0.20):
        yassi(mb, [(x - 0.03, 0.058), (x + 0.03, 0.058), (x + 0.03, -0.058), (x - 0.03, -0.058)], 0.03, 0.15, GOLD, 'gold', a)
    yassi(mb, [(0.18, 0.085), (0.29, 0.062), (0.29, -0.062), (0.18, -0.085)], 0.03, 0.16, GOLD, 'gold', a)
    yassi(mb, [(0.25, 0.06), (0.40, 0.215), (0.90, 0.0), (0.40, -0.215), (0.25, -0.06)], 0.05, 0.11, MAVI, 'plain', a)
    yassi(mb, [(0.29, 0.04), (0.41, 0.155), (0.81, 0.0), (0.41, -0.155), (0.29, -0.04)], 0.11, 0.14, BUZ, 'plain', a)
    yassi(mb, [(0.30, 0.018), (0.74, 0.0), (0.30, -0.018)], 0.14, 0.17, STEEL, 'metal', a)


def banner(mb):
    """Toprağa dikilmiş sancak"""
    ex, ey, ez = _ui_axes()
    mb.cyl(ex * -0.34 + ey * -0.50 + ez * 0.03, ex * -0.34 + ey * 0.56 + ez * 0.03, 0.040, 0.034, 12, WOOD, 'wood')
    yassi(mb, [(-0.075, 0.0), (0.0, 0.17), (0.075, 0.0), (0.0, -0.05)], 0.0, 0.07, GOLD, 'gold', 0, 1, (-0.34, 0.60))
    # dalgalı kumaş: üst ve alt kenar birlikte kıvrılır, ucu kırlangıç kuyruk
    n = 12; ust, alt = [], []
    for i in range(n + 1):
        u = i / n; d = 0.055 * math.sin(u * 5.6) * (0.3 + u)
        ust.append((-0.32 + 0.90 * u, 0.52 + d - 0.03 * u)); alt.append((-0.32 + 0.90 * u, -0.10 + d + 0.02 * u))
    orta = ((ust[-1][0] + alt[-1][0]) / 2 - 0.22, (ust[-1][1] + alt[-1][1]) / 2)
    yassi(mb, ust + [orta] + alt[::-1], 0.0, 0.035, GOLD, 'gold')
    ic = lambda P, s: [(x + (0.0 if i else 0.02), y + s * 0.055) for i, (x, y) in enumerate(P)]
    yassi(mb, ic(ust, -1)[:-1] + [(ust[-1][0] - 0.05, ust[-1][1] - 0.055), (orta[0] - 0.045, orta[1]), (alt[-1][0] - 0.05, alt[-1][1] + 0.055)] + ic(alt, 1)[:-1][::-1], 0.03, 0.05, RED, 'cloth')
    yassi(mb, [(-0.035, 0.15), (0.035, 0.15), (0.035, 0.035), (0.15, 0.035), (0.15, -0.035), (0.035, -0.035), (0.035, -0.15), (-0.035, -0.15), (-0.035, -0.035), (-0.15, -0.035), (-0.15, 0.035), (-0.035, 0.035)], 0.045, 0.075, GOLD, 'gold', 0.12, 1, (0.0, 0.235))
    # toprak ve ışıklı ayak
    yassi(mb, [(-0.64, -0.40), (-0.50, -0.34), (-0.40, -0.30), (-0.26, -0.31), (-0.14, -0.38), (0.02, -0.41), (-0.02, -0.56), (-0.24, -0.60), (-0.52, -0.58)], -0.02, 0.06, EARTH, 'plain')
    for x, y, r in ((0.13, -0.46, 0.07), (0.29, -0.52, 0.05)):
        yassi(mb, [(-r, -r * .7), (r * .6, -r), (r, r * .3), (0, r), (-r * .9, r * .5)], -0.02, 0.05, EARTH2, 'plain', x * 3, 1, (x, y))


def doom(mb):
    """İkiye yarılan yer, içine düşen yıldırım"""
    yassi(mb, [(-0.36, 0.0), (0.36, 0.0), (0.24, -0.58), (0.0, -0.70), (-0.24, -0.58)], -0.07, -0.04, KOR, 'plain')
    yassi(mb, [(-0.17, 0.0), (0.17, 0.0), (0.07, -0.60), (-0.07, -0.60)], -0.04, -0.02, LIT, 'plain')
    for s in (-1, 1):                                             # dışa devrilen iki kaya levhası
        yassi(mb, [(s * x, y) for x, y in ((0.29, 0.06), (0.42, 0.05), (0.52, -0.04), (0.68, -0.12), (0.62, -0.30), (0.49, -0.38), (0.44, -0.52), (0.26, -0.62), (0.10, -0.60), (0.20, -0.42), (0.14, -0.30), (0.27, -0.16))][::s], -0.05, 0.04, EARTH, 'plain')
        yassi(mb, [(s * x, y) for x, y in ((0.29, 0.06), (0.42, 0.05), (0.52, -0.04), (0.68, -0.12), (0.55, -0.16), (0.42, -0.10), (0.30, -0.05))][::s], 0.04, 0.065, EARTH2, 'plain')
        for x, y, r in ((0.34, 0.20, 0.075), (0.53, 0.09, 0.05), (0.50, 0.36, 0.05)):
            yassi(mb, [(-r, -r * .7), (r * .6, -r), (r, r * .3), (0, r), (-r * .9, r * .5)], -0.02, 0.05, EARTH2, 'plain', x * 5 * s, 1, (s * x, y))
    yildirim(mb, [(0.16, 0.64), (-0.13, 0.30), (0.10, 0.24), (-0.10, -0.06), (0.08, -0.12), (0.0, -0.40)], 0.085, 0.12)


setup_scene(); render_profile('icons'); icon_lights()
yalniz = [x[7:].split(',') for x in ARGS if x.startswith('--ikon=')]
for ad, fn in (('spear', spear), ('banner', banner), ('doom', doom)):
    if yalniz and ad not in yalniz[0]:
        continue
    coll = new_coll('ui_ab_' + ad); mb = MB(); fn(mb); mb.build('u_ab_' + ad, coll, bevel=0.010)
    render_view(os.path.join(ARA, f'ab_{ad}.png'), [coll], (0, 0, 0), shadow=False, pad=4, fit=160)
    # öteki simgeler gibi 160×160 kareye ortala
    a = _read_img_arr(os.path.join(ARA, f'ab_{ad}.png')); kare = np.zeros((160, 160, 4), np.float32); h, w = a.shape[:2]
    y, x = (160 - h) // 2, (160 - w) // 2; kare[y:y + h, x:x + w] = a
    save_rgba_webp(kare, os.path.join(OUT, 'ui', f'ab_{ad}.webp'), quality=90)
    drop_coll(coll); print('[ikon]', ad, flush=True)
