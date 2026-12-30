# Açılış filmi v5 — kale: oyunun 5. seviye ana kalesi + önünde sarmaşıklı dış sur, burçlar ve kapı. Oyun ölçüsünde kurulur, sahnede büyütülür.
#   blender -b -P art/intro/v5/kale5.py        → %LOCALAPPDATA%/Temp/intro_v5/kale.blend (kale_ana, kale_sur koleksiyonları)
import bpy, math, os, sys, time
import numpy as np
BURA = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.abspath(os.path.join(BURA, '..', '..', '..'))
sys.path.insert(0, os.path.join(KOK, 'art', 'gorsel'))
CIK = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5')
bpy.ops.wm.read_factory_settings(use_empty=True)
import orgu as Q, kale as KL, sarmasik as S
from orgu import Delik, duz, talus, or_, kose, kemer, kapi, konsol, mazgal, sira_blok, sancak, mesale, yuvarlak
t0 = time.time()
R = .38
B = [(-8.6, 2.6, 2.15, 200), (-5.7, .55, 2.55, 235), (-2.9, -.75, 2.35, 250), (-.95, -1.15, 2.95, 262), (.95, -1.15, 2.95, 278), (3.1, -.70, 2.35, 290), (5.9, .65, 2.65, 305), (8.8, 2.8, 2.2, 340)]          # x, y, gövde boyu, dışa bakış
ZS = 1.72


def sur(Y):
    for i, (x, y, h, d) in enumerate(B):
        KL.burc(Y, x, y, R, -.35, h, d, talus(.080, .55), pen=[(-24, 1.05, 1.27, .028), (30, h - .62, h - .40, .028)], akis=[(h, 1.1, .8)]); sira_blok(Y, yuvarlak((x, y), R), 2 * math.pi * R, .47, .040, .014, .08, en=(.12, .2)); KL.burc_ust(Y, x, y, R, h, .52, d, H=1.20, faz=i * 1.7, pen=4)
    for i in range(len(B) - 1):
        a, b = np.array(B[i][:2]), np.array(B[i + 1][:2]); u = (b - a) / np.linalg.norm(b - a); n = np.array([u[1], -u[0]]); p, q = a + u * (R - .05) + n * .10, b - u * (R - .05) + n * .10; L = float(np.linalg.norm(q - p)); z = ZS + (.34 if i == 3 else 0)
        kap = Delik(L / 2, 0.0, 1.10, .30, cerceve=.07, isik=None); KL.sur_duvar(Y, p, q, z, delik=[kap] if i == 3 else ())
        if i == 3:
            f = duz(p, u, L, talus(.06, .42)); kemer(Y, f, kap, kal=.085, derin=.13, dis=.024); P = Q._yol(kap); m = len(P); W = np.linspace(0, -.30, 7); U = np.tile(P[:, 0], 7); V = np.tile(P[:, 1], 7); w = np.repeat(W, m); k = np.arange(m * 6).reshape(6, m)[:, :-1].ravel(); Y.ekle('moloz', f(U, w, V), np.stack([k, k + 1, k + m + 1, k + m], 1), np.stack([U, w, V], 1)); kapi(Y, f, kap, w=-.17)
            for uu in (.14, L - .14): mesale(Y, f, uu, .95)
            KL.kalkan(Y, f, L / 2, 1.52, .17)
        else: f = duz(p, u, L, talus(.06, .42)); sancak(Y, f, L * .5, ZS - .18, .26, .82, tohum=i)


def yesil(Y):
    g = np.random.default_rng(4); T = []
    for i, (x, y, h, d) in enumerate(B): a = math.radians(d + (-20 if i % 2 else 25)); T.append((x + math.cos(a) * R, y + math.sin(a) * R, .03, 1.0 + .35 * g.random()))
    for i in range(len(B) - 1):
        a, b = np.array(B[i][:2]), np.array(B[i + 1][:2]); u = (b - a) / np.linalg.norm(b - a); n = np.array([u[1], -u[0]])
        for t in (.24, .74) if i != 3 else (.12,): c = a + (b - a) * t + n * .12; T.append((c[0], c[1], .03, .9 + .5 * g.random()))
    def izin(P, N):
        r = np.min([np.hypot(P[:, 0] - x, P[:, 1] - y) for x, y, *_ in B], 0); ust = np.array([b[2] for b in B])[np.argmin([np.hypot(P[:, 0] - x, P[:, 1] - y) for x, y, *_ in B], 0)]
        return np.where(r < .46, P[:, 2] < ust - .06, P[:, 2] < 1.60)
    Y.yas = 1.0; S.sarmasik(Y, T, .30, yas=1.0, izin=izin, kacin=[(-.48, .48, -2.2, -.6, -1, 1.30)], cicek=.35, ucgen=14500, tohum=11)


ana = bpy.data.collections.new('kale_ana'); bpy.context.scene.collection.children.link(ana)
KL.kur('tower_5', ana, 'mavi', cevreli=False, zemin=False); print('[kale] ana', round(time.time() - t0), 'sn', flush=True)
dis = bpy.data.collections.new('kale_sur'); bpy.context.scene.collection.children.link(dis)
Y = Q.Yapi('hisar', 17, np.array(KL.BEZ['mavi'])); Y.cati = 'cati_mavi'; Y.iki = False; sur(Y); yesil(Y); Y.bitir(dis); print('[kale] sur', round(time.time() - t0), 'sn', flush=True)
for c in (ana, dis): print(c.name, len(c.objects), sum(len(o.data.polygons) for o in c.objects if o.type == 'MESH'))
bpy.data.libraries.write(os.path.join(CIK, 'kale.blend'), {ana, dis}, compress=False)
