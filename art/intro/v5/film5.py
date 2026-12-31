# Açılış filmi v5 — çekim sahnelerini kurar ve %LOCALAPPDATA%/Temp/intro_v5/cekim<N>.blend olarak saklar (yalnız işlemci; ekran kartı kilidi gerekmez).
#   blender -b -P art/intro/v5/film5.py -- --cekim=4          Kareleri ciz5.py çizer, son işlem isle.py'dedir.
import bpy, math, os, sys, time
import numpy as np
from mathutils import Vector, Matrix, Quaternion
BURA = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, BURA); t_bas = time.time()
ARG = dict((a[2:].split('=', 1) + ['1'])[:2] for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []))
bpy.ops.wm.read_factory_settings(use_empty=True)
import oyuncu as O  # noqa: E402
import sahne5 as Z  # noqa: E402
import duello as DU  # noqa: E402
from oyuncu import Oyuncu, KA, KP, don, _m4, v3, zemine, kaydet
ss, TAU = Z.ss, 2 * math.pi; FPS = 24.; sc = bpy.context.scene
yumusak = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
UZUN = {1: 50, 2: 56, 3: 88, 4: 66}          # çekim uzunlukları (kare); film = 260 kare = 10,8 sn
BAS = {1: 0, 2: 50, 3: 106, 4: 194}
C = int(ARG.get('cekim', 4)); BEK, HIZLI = 'bekleyis' in ARG, 'hizli' in ARG; N = 192 if BEK else UZUN[C]; KARE = range(-1, N + 1)          # --bekleyis: çekim 4'ün son karesinden süren 8 saniyelik döngü (giriş ekranı)


def kamera(f, mm=35., acik=2.8):
    """f(kare) → (yer, hedef, netlik uzaklığı[, mm[, yatış°]])"""
    c = bpy.data.cameras.new('k'); o = bpy.data.objects.new('k', c); sc.collection.objects.link(o); sc.camera = o; c.sensor_width = 36; c.clip_start, c.clip_end = .03, 14000; c.dof.use_dof = True; c.dof.aperture_fstop = acik; c.dof.aperture_blades = 9; c.dof.aperture_ratio = 1.0; o.rotation_mode = 'QUATERNION'; Y, Q, D, L = [], [], [], []; on = None
    for k in KARE:
        v = f(k); p, h, d = Vector(v[0]), Vector(v[1]), v[2]; q = (h - p).to_track_quat('-Z', 'Y')
        if len(v) > 4: q = q @ Quaternion((0, 0, 1), math.radians(v[4]))
        if on is not None and q.dot(on) < 0: q = -q
        on = q; Y.append(p[:]); Q.append(q[:]); D.append(d); L.append(v[3] if len(v) > 3 else mm)
    kaydet(o, list(KARE), [('location', np.array(Y)), ('rotation_quaternion', np.array(Q))]); kaydet(c, list(KARE), [('lens', np.array(L)), ('dof.focus_distance', np.array(D))], 'CAMERA'); return o


def alan_isigi(ad, yer, hedef, guc, renk, en, boy=None, yan=False):
    l = bpy.data.lights.new(ad, 'AREA'); l.energy, l.color, l.size = guc, renk, en; l.shape = 'RECTANGLE'; l.size_y = boy or en; o = bpy.data.objects.new(ad, l); Z.coll('isik').objects.link(o); o.location = yer; o.rotation_euler = (Vector(hedef) - Vector(yer)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; o.visible_glossy = yan; return o


# ================================================================ çekim 4 — kahraman: kamera yükselip geriye süzülür, kahraman görselde durur
K_AZ, K_MM = -10.0, 35.0
_i, _s = np.array([math.sin(math.radians(K_AZ)), math.cos(math.radians(K_AZ)), 0]), np.array([math.cos(math.radians(K_AZ)), -math.sin(math.radians(K_AZ)), 0])
def kahraman_poz(u, sak=1.0):
    """Komutanın bekleyişi: at boynunu kavislendirmiş, bir ön ayağı hafif basar; binici dik, baş ileride"""
    a, b, _ = KA.KLIP['commander']['idle']['f'](u % 1); a = dict(a); b = dict(b); a.update(b1=a.get('b1', 0) + 7, b2=a.get('b2', 0) - 3, kafa=a.get('kafa', 0) - 19, yanb=a.get('yanb', 0) + 7, egim=1.2, kuy=12); b.update(head=np.array(b['head']) + [2, 0, 9], neck=(1, 0, 5), elR=np.array(b['elR']) + [.02, .03, .02], silahR=(.05, .16, 1), spine2=np.array(b['spine2']) + [2.0, 0, 0]); return a, b


def bekleyis_poz(f):
    """Yerinde duran canlı: f 0..1 bir tur (8 sn), başı ve sonu filmin son pozu. At nefes alır, iki yana bakar, kuyruğunu savurur; binici nefes alır, başını çevirir, sancağı tutan eli oynar"""
    a, b = kahraman_poz(.10 + 57 / 24 / 3.4); w = 2 * math.pi * f; nef, bnef = (1 - math.cos(2 * w)) / 2, (1 - math.cos(3 * w)) / 2; tep = lambda p, q, r, t: float(ss(p, q, f) * (1 - ss(r, t, f)))
    sol, sag = tep(.05, .17, .27, .39), tep(.47, .59, .71, .86); ek = lambda D, k, v, bos=(0, 0, 0): D.__setitem__(k, np.asarray(D.get(k, bos), float) + v)
    for k, v in dict(yanb=17 * sol - 15 * sag, kafa=3.5 * sol - 2.5 * sag + 1.6 * math.sin(2 * w), b1=1.5 * nef - 1.5 * sag, b2=-1.0 * nef + 2 * sol, egim=.35 * math.sin(w), kuyY=15 * math.sin(4 * w) * tep(.26, .36, .50, .62) + 5 * math.sin(w), kuy=3 * nef).items(): a[k] = a.get(k, 0) + v
    ek(a, 'yer', (.010 * math.sin(w), 0, .005 * nef)); ek(b, 'spine2', (-1.5 * bnef, 0, 1.2 * math.sin(w))); ek(b, 'spine', (.5 * bnef, 0, 0)); ek(b, 'neck', (.6 * bnef, 0, 0)); ek(b, 'head', (1.2 * math.sin(2 * w), 0, 13 * tep(.20, .32, .44, .56) - 11 * tep(.66, .76, .86, .97)))
    ek(b, 'elR', (.004 * math.sin(2 * w), .012 * math.sin(w), .013 * bnef)); ek(b, 'silahR', (.014 * math.sin(w), .024 * math.sin(2 * w), 0)); ek(b, 'cape', (3.0 * math.sin(2 * w), 0, 0)); return a, b


def cekim4():
    kutu = (-9.0, 9.5, -2.0, 17.0); hp = _i * 7.9 + _s * 1.95; yaw = 132.
    cam = lambda x, y: np.clip(.10 + .95 * ss(4.6, 1.2, np.abs((x - hp[0]) * .55 + (y - hp[1]) * .84 + 1.5 * np.sin((x - y) * .35))) + .9 * (Z.fbm(x, y, 2.4, 4, 31) - .52), 0, 1)
    r = np.random.default_rng(8); iz = [(hp[0] + math.cos(t) * k, hp[1] + math.sin(t) * k + .3 * r.normal(), r.uniform(0, 6.28), .035) for t, k in zip(r.uniform(0, 6.28, 46), r.uniform(.6, 6, 46))]
    Z.arazi((kutu[0] + .3, kutu[1] - .3, kutu[2] + .3, kutu[3] - .3)); _, yuk = Z.zemin('kahraman', kutu, .016, cam, .55, iz, tohum=2); h = float(np.median(yuk(hp[0] + np.array([-.6, .6, 0, 0]), hp[1] + np.array([0, 0, -.6, .6]))))
    ot = Z.ot_obekleri(Z.S.mat_cim(), 14, 3, 1.15); ot2 = Z.ot_obekleri(Z.S.mat_cim(), 8, 9, 1.0, 60, .30); py = lambda x, y: np.clip(1.05 - 1.25 * cam(x, y), 0, 1) * (np.hypot(x - hp[0], y - hp[1]) > .55)
    Z.cayir('ot_yakin', kutu, 34, py, yuk, ot, (.55, 1.15), 1); Z.cayir('ot_orta', (-34, 34, 17, 74), 13, lambda x, y: .25 + .75 * ss(.40, .55, Z.fbm(x, y, 7, 4, 31)), Z.H, ot2, (.8, 1.4), 2); Z.cayir('ot_yan1', (-30, kutu[0], 0, 17), 16, lambda x, y: .9 + 0 * x, Z.H, ot2, (.7, 1.3), 3); Z.cayir('ot_yan2', (kutu[1], 22, 0, 17), 16, lambda x, y: .9 + 0 * x, Z.H, ot2, (.7, 1.3), 4); Z.cayir('ot_uzak', (-95, 70, 74, 190), 2.4, lambda x, y: .8 + 0 * x, Z.H, ot2, (1.4, 2.4), 5)
    Z.kayalar(kutu, 320, yuk, (.012, .22), 5, lambda x, y, s: np.hypot(x - hp[0], y - hp[1]) > .8 + s); Z.kayalar((-60, 60, 18, 170), 260, Z.H, (.10, 1.5), 6); Z.orman(); Z.kale(); Z.golgelik(-46, -3.6, -3, 27)
    bit = UZUN[4] - 1; zaman = lambda k: k - max(0, k - (bit - 16)) ** 2 / 32. if k < bit else bit - 8.          # son 16 karede zaman yumuşakça durur: film kahraman görselde donar
    A = Oyuncu('kahraman', 'kahraman'); A.canlandir(KARE, lambda k: (zemine(hp[0], hp[1], h - .003, yaw), *(bekleyis_poz(k / N) if BEK else kahraman_poz(.10 + zaman(k) / 24 / 3.4))))
    ruz = _s * .80 + _i * .42 + np.array([0, 0, .06]); O.sancak(list(KARE), lambda k: (O.mizrak(A, k, -2.02), O.mizrak(A, k, -.97), ruz), 'dortnal', 0, (lambda k: 72 + k * .42) if BEK else (lambda k: 34 + zaman(k) * 38 / 57), dongu=(N, 56) if BEK else None)
    son = np.array([0, 0, h + 1.18]); hed = son + _i * 10 + np.array([0, 0, .52]); bas_ = hp - _i * 3.3 - _s * 1.55 + np.array([0, 0, h + 1.95]); hb = hp - _s * .28 + np.array([0, 0, h + 2.20])
    def kam(k):
        t = yumusak(np.clip((k + 1) / (bit - 1.), 0, 1)) if k < bit else 1.; p = bas_ * (1 - t) + son * t + np.array([0, 0, .22 * math.sin(math.pi * t)]); q = hb * (1 - ss(0, .85, t)) + hed * ss(0, .85, t); return p, q, float(np.linalg.norm((hp + [0, 0, h + 1.7]) - p)) * .985, 37 - 2 * t
    kamera((lambda k: kam(bit)) if BEK else kam, 35, 4.0); alan_isigi('dolgu', hp - _i * 5.5 - _s * 4.5 + np.array([0, 0, h + 3.6]), hp + np.array([0, 0, h + 1.6]), 380, (.80, .88, 1.0), 4.5); alan_isigi('kenar', hp + _i * 4.5 + _s * 5.0 + np.array([0, 0, h + 4.2]), hp + np.array([0, 0, h + 1.8]), 420, (1., .60, .30), 2.2)
    b = alan_isigi('bacak', hp - _i * 3.4 - _s * 1.9 + np.array([0, 0, h + .75]), hp + np.array([0, 0, h + .35]), 90, (1.0, .93, 1.0), 1.5); g = bpy.data.collections.new('bacak_alan'); g.objects.link(A.o); b.light_linking.receiver_collection = g          # yalnız kahramana düşer: çamur ve ot aydınlanmaz


# ================================================================ çekim 1 — yakın plan: çiyli zırh, miğfer, güneş miğferin ardından doğar
def cekim1():
    hp = np.array([.9, 6.0, 0]); yaw = 141.; h = Z.gz(hp[0], hp[1]); Z.arazi(None); ot = Z.ot_obekleri(Z.S.mat_cim(), 8, 9, 1.0, 60, .30); Z.cayir('ot_orta', (-24, 24, 9, 74), 9, lambda x, y: .8 + 0 * x, Z.H, ot, (.8, 1.4), 2); Z.orman(); Z.kale()
    A = Oyuncu('kahraman', 'kahraman'); gec = lambda k: .32 + k / 24 / 3.4; bas = lambda k: float(ss(12, 40, k))
    def poz(k):
        a, b = kahraman_poz(gec(k)); q = bas(k); b.update(head=np.array(b['head']) + [5 - 8 * q, 0, -24 + 27 * q], neck=(3 - 3 * q, 0, -9 + 10 * q), spine2=np.array(b['spine2']) + [1.2 * math.sin(TAU * (k / 24 / 3.0 + .1)), 0, 0]); return zemine(hp[0], hp[1], h, yaw), a, b
    A.canlandir(KARE, poz); O.ciy(A, ('head', 'migfer', 'neck', 'spine2', 'clL', 'clR', 'omzL', 'omzR', 'shL', 'shR'), (-.6, .6, -.6, .6, 1.0, 3.4), 9000)
    E = O.K.EK; bk = np.mean([A.nokta(k, 'head', np.array(E['head'][1]) + [0, .03, .11]) for k in range(N)], 0); om = np.mean([A.nokta(k, 'omzL', np.array(E['shL'][1]) + [0, .02, .02]) for k in range(N)], 0); print('[çekim 1] baş', bk.round(2), 'omuz', om.round(2), flush=True)
    dr = bk + np.array([-1.35, 5.2, 0]); ruz = np.array([.9, -.35, .05]); O.sancak(list(KARE), lambda k: (dr + [0, 0, .62], dr + [0, 0, -.43], ruz), 'sakin', 10, None, 'sancak_arka'); direk(dr + [0, 0, .75], dr - [0, 0, 2.6]); dr2 = bk + np.array([2.6, 9.0, .3]); O.sancak(list(KARE), lambda k: (dr2 + [0, 0, .62], dr2 + [0, 0, -.43], ruz), 'sakin', 70, None, 'sancak_arka2'); direk(dr2 + [0, 0, .75], dr2 - [0, 0, 2.9])
    def kam(k):
        t = np.clip((k + 1) / N, 0, 1); q = yumusak(np.clip(t * 1.10, 0, 1)); yer = bk + np.array([-.62 + .50 * q, -1.62 - .10 * q, -.34 + .07 * q]); h1, h2 = om + [.02, 0, .05], bk + [-.075, 0, .015]; hed = h1 * (1 - q) + h2 * q; od = np.linalg.norm((bk + [0, -.12, 0]) - yer); o0 = np.linalg.norm(om + [0, -.06, .03] - yer); return yer, hed, o0 * (1 - q) + od * q, 85.
    kamera(kam, 85, 2.0); alan_isigi('dolgu', bk + [-1.6, -2.4, .9], bk, 34, (.72, .84, 1.0), 2.4); alan_isigi('kenar', bk + [1.6, 1.6, 1.1], bk, 60, (1., .62, .32), .8)
    np.savez(os.path.join(Z.GEC, 'olay1.npz'), agiz=np.array([A.nokta(k, 'head', np.array(E['head'][1]) + [0, .15, .05]) for k in range(N)]), on=np.array([(A.M[k]['head'][:3, :3] @ [0, 1, 0]) for k in range(N)]))


def direk(a, b, r=.018):
    a, b = np.asarray(a, float), np.asarray(b, float); n = Z.ML.N('o_direk'); n.surf(n.mix(n.noise(n.vm('MULTIPLY', n.pos(), (30, 30, 2)), 1., 5), (.055, .034, .020), (.17, .11, .065)), .6, 0., None, snow=0.); e = O.K.birim(b - a); u = np.cross(e, [.3, .9, .1]); u /= np.linalg.norm(u); w = np.cross(e, u); g = np.arange(12) * TAU / 12; c = (np.cos(g)[:, None] * u + np.sin(g)[:, None] * w) * r; V = np.concatenate([a + c, b + c]); i = np.arange(12); return Z.obj(Z.ML.to_mesh('direk', V, np.stack([i, (i + 1) % 12, (i + 1) % 12 + 12, i + 12], -1), np.zeros(12, int), [n.m], smooth=True, sharp=0), 'oyuncu')


# ================================================================ çekim 2 — alçak kamera, atlı hücum: nallar çamurda
HIZ = 10.4          # m/sn
def nal_olaylari(oy_f, k0, k1, faz):
    """Her nalın yerden kalkış anı ve yeri: [(kare, x, y, z)]"""
    from oyuncu import BN
    top = []; ks = np.arange(k0, k1, .5); Q = {b: [] for b in ('fhR', 'fhL', 'hhR', 'hhL')}
    for k in ks:
        w, a, b = oy_f(k); S = BN.matrisler(a, b)
        for t in Q: Q[t].append((w @ S[t] @ np.r_[O.YER[t], 1])[:3])
    for t, q in Q.items():
        q = np.array(q); yz = q[:, 2] < np.quantile(q[:, 2], .02) + .045
        for i in np.nonzero(yz[:-1] & ~yz[1:])[0]: top.append((ks[i], *q[i], 0.))
        for i in np.nonzero(~yz[:-1] & yz[1:])[0]: top.append((ks[i + 1], *q[i + 1], 1.))
    return np.array(sorted(top))


def camur_mal(ad='o_camur', renk=(.045, .030, .019), pz=.30): n = Z.ML.N(ad); n.surf(renk, pz, 0., None, snow=0., spec=.5); return n.m


def atli_poz(tur, u, bin=None):
    a, b, _ = KA.KLIP[tur]['run']['f'](u % 1); a, b = dict(a), dict(b); b.update(bin or {}); return a, b


def cekim2():
    r = np.random.default_rng(12); kutu = (-6.2, 7.6, 1.5, 49.5); yolx = lambda y: .55 + .35 * np.sin(y * .16)
    cam = lambda x, y: np.clip(ss(4.3, 2.1, np.abs(x - yolx(y) - .3)) * 1.15 + .9 * (Z.fbm(x, y, 1.9, 4, 31) - .55), 0, 1); iz = [(yolx(y) + r.normal(0, 1.35), y, -math.pi / 2 + r.normal(0, .25), r.uniform(.03, .055)) for y in r.uniform(2, 49, 520)]
    Z.arazi((kutu[0] + .3, kutu[1] - .3, kutu[2] + .3, kutu[3] - .3)); _, yuk = Z.zemin('hucum', kutu, .019, cam, .62, iz, 1.0, 3); ot = Z.ot_obekleri(Z.S.mat_cim(), 14, 3, 1.0); ot2 = Z.ot_obekleri(Z.S.mat_cim(), 8, 9, 1.0, 60, .30); py = lambda x, y: np.clip(1.0 - 1.3 * cam(x, y), 0, 1)
    Z.cayir('ot_yakin', kutu, 26, py, yuk, ot, (.45, 1.0), 1); Z.cayir('ot_sol', (-26, kutu[0], 0, 50), 12, lambda x, y: .9 + 0 * x, Z.H, ot2, (.7, 1.3), 3); Z.cayir('ot_sag', (kutu[1], 26, 0, 50), 12, lambda x, y: .9 + 0 * x, Z.H, ot2, (.7, 1.3), 4); Z.cayir('ot_orta', (-40, 40, 49.5, 110), 6, lambda x, y: .85 + 0 * x, Z.H, ot2, (.9, 1.6), 5); Z.kayalar(kutu, 900, yuk, (.010, .10), 5); Z.orman(); Z.kale()
    duz = lambda x, y: float(np.median(Z.H(np.array([x, x + .4, x - .4]), np.array([y, y + .8, y - .8])))) - .045; sil = dict(elR=(.430, .130, 1.330), dirsekR=(.8, -.7, -.35), silahR=(.10, .36, 1)); kos = lambda x0, y0, faz, sap=0.: (lambda k: (lambda y: (x0 + sap * k / N, y))(y0 - HIZ * k / FPS) + (faz + k / FPS * HIZ / 5.6,))
    B_ = [('kahraman_o', 'commander', kos(.95, 33.6, .10), sil), ('atli_mavi_u', 'knight', kos(-1.75, 37.6, .47), None), ('atli_mavi_u', 'knight', kos(4.0, 39.0, .80), None), ('atli_mavi_u', 'knight', kos(.15, 42.6, .25), None), ('atli_mavi_u', 'knight', kos(-3.9, 43.6, .65), None), ('atli_mavi_u', 'knight', kos(5.2, 44.6, .05), None)]; olay = []
    for j, (ad, tur, yl, bn) in enumerate(B_):
        def poz(k, yl=yl, tur=tur, bn=bn, j=j): x, y, u = yl(k); return (zemine(x, y, duz(x, y), 180 + 1.5 * math.sin(k * .05 + j)), *atli_poz(tur, u, bn))
        A = Oyuncu(ad, f'atli{j}'); A.canlandir(KARE, poz); q = nal_olaylari(poz, -26, N + 2, 0); olay.append(np.c_[q, np.full(len(q), j)])
        if j == 0: O.sancak(list(KARE), lambda k, A=A: (O.mizrak(A, k, -2.02), O.mizrak(A, k, -.97), np.array([.12, 1., .10])), 'dortnal', 20, None)
    olay = np.concatenate(olay); P0, V0, T0, OM, B = [], [], [], [], []
    for k, x, y, z, yere, j in olay:
        yak = j < 3; m = (70 if yere < .5 else 50) if yak else 12; yon = r.normal(0, 1, (m, 3)) * [1.0, .9, .6]; hiz = np.array([0, -HIZ * .22, 0]) + (np.array([0, 2.2, 3.4]) if yere < .5 else np.array([0, -1.0, 1.5])) * r.uniform(.3, 1.5, (m, 1)) + yon * (1.0 if yere < .5 else 1.5); P0.append(np.array([x, y, z + .02]) + r.normal(0, .045, (m, 3))); V0.append(hiz); T0.append(np.full(m, k / FPS) + r.uniform(0, .05, m)); OM.append(np.full(m, 1.6)); B.append(.005 + .034 * r.random(m) ** 2.6)
    P0, V0, T0, OM, B = map(np.concatenate, (P0, V0, T0, OM, B)); V0[:, 2] = np.abs(V0[:, 2]); print('[çekim 2]', len(olay), 'nal olayı', len(P0), 'çamur parçası', flush=True); O.savrulan('camur', list(KARE), lambda k: k / FPS, T0, P0, V0, OM, B, camur_mal(), yuk)
    hx = lambda k: B_[0][2](k)
    def kam(k):
        t = np.clip((k + 1) / N, 0, 1); x, y, _ = hx(k); ara = 5.9 - 3.5 * (t * .45 + .55 * t * t); yer = np.array([2.05 + .25 * t, y - ara, 0]); yer[2] = max(duz(yer[0], yer[1]) + .30, float(yuk(yer[0], yer[1])) + .20); sars = np.array([.012 * math.sin(k * 1.9) + .008 * math.sin(k * 3.7 + 1), 0, .015 * math.sin(k * 2.3 + .5) + .008 * math.sin(k * 4.4)]); hed = np.array([x + .18 - .10 * t, y - .7, duz(x, y) + 1.22 - .34 * t]); return yer, hed + sars, float(np.linalg.norm(np.array([x + .2, y - .9, 1.0]) - yer)), 31. - 3 * t, 1.2 * math.sin(k * .11)
    kamera(kam, 27, 3.2); np.savez(os.path.join(Z.GEC, 'olay2.npz'), olay=olay); alan_dolgu(kam, 560, 5.0)


def alan_dolgu(kam, guc, en):
    """Kamerayla gelen yumuşak gök dolgusu: karanlıkta boğulmasın"""
    o = alan_isigi('dolgu', (0, 0, 0), (0, 1, 0), guc, (.74, .85, 1.0), en); o.rotation_mode = 'QUATERNION'; Y, Q = [], []
    for k in KARE: p, h = np.asarray(kam(k)[0], float), np.asarray(kam(k)[1], float); y = p + np.array([-3.2, -1.0, 3.4]); Y.append(y); Q.append((Vector(h) - Vector(y)).to_track_quat('-Z', 'Y')[:])
    kaydet(o, list(KARE), [('location', np.array(Y)), ('rotation_quaternion', np.array(Q))])


# ================================================================ çekim 3 — yan plan: iki hattın çarpışması, kıvılcım, kısa ağır çekim
VUR_K = 17
def zaman3(k):
    """Kare → gerçek süre (kare biriminde): darbelerin ardında kısa ağır çekim (duello.py)"""
    return DU.zaman(k, VUR_K, N)


def cekim3():
    r = np.random.default_rng(5); kutu = (-7.5, 7.5, 1.0, 20.0); tv = zaman3(VUR_K); cam = lambda x, y: np.clip(.95 + .9 * (Z.fbm(x, y, 2.2, 4, 31) - .62), 0, 1); iz = [(r.uniform(-7, 7), r.uniform(1.5, 19), r.uniform(0, 6.28), .035) for _ in range(420)]
    Z.arazi((kutu[0] + .3, kutu[1] - .3, kutu[2] + .3, kutu[3] - .3)); _, yuk = Z.zemin('savas', kutu, .02, cam, .5, iz, 1.0, 5); 
    if not HIZLI: ot = Z.ot_obekleri(Z.S.mat_cim(), 14, 3, .9); ot2 = Z.ot_obekleri(Z.S.mat_cim(), 8, 9, 1.0, 60, .30); Z.cayir('ot_yakin', kutu, 16, lambda x, y: np.clip(1.1 - 1.25 * cam(x, y), 0, 1), yuk, ot, (.35, .8), 1); Z.cayir('ot_orta', (-40, 40, 20, 90), 6, lambda x, y: .8 + 0 * x, Z.H, ot2, (.8, 1.4), 5); Z.cayir('ot_y1', (-24, kutu[0], 1, 20), 8, lambda x, y: .8 + 0 * x, Z.H, ot2, (.6, 1.1), 6); Z.cayir('ot_y2', (kutu[1], 24, 1, 20), 8, lambda x, y: .8 + 0 * x, Z.H, ot2, (.6, 1.1), 7); Z.orman(); Z.kale()
    KP_ = O.KP.KLIP; kar = kar_; vur, gard, kos = KP_['paladin']['attack']['f'], KP_['paladin']['guard']['f'], KP_['paladin']['charge']['f']; T = lambda k: zaman3(k) - tv          # T = 0: darbe
    y0 = 6.0; ACIK = 1.56; zem = lambda x, y: float(np.median(Z.H(np.array([x, x + .2, x - .2]), np.array([y] * 3)))) + .0
    def mavi(k):
        t = T(k); y, p = DU.poz('mavi', t); g = float(ss(-13.5, -8.0, t)); p = kar(kos((.30 + (t + 13) / 24 / .62) % 1), p, g) if g < 1 else p; x = -ACIK / 2 + y - max(0, -t - 9) * .165; return zemine(x, y0, zem(x, y0), -90), None, p
    kay = [0., 0., 0.]
    def kirmizi(k):
        t = T(k); y, p = DU.poz('kirmizi', t); g = float(ss(-13, -7, t)); p = kar(kos((.75 + (t + 13) / 24 / .62) % 1), p, g) if g < 1 else p; x = ACIK / 2 - y + max(0, -t - 7) * .150 + float(np.interp(t, DU.VURUS, kay)); return zemine(x, y0 + .02, zem(x, y0), 90), None, p
    M, Kz = Oyuncu('mavi_c_o' if HIZLI else 'mavi_c', 'mavi'), Oyuncu('kir_c_o' if HIZLI else 'kir_c', 'kirmizi'); M.canlandir(KARE, mavi); VK = [min(k for k in range(N) if T(k) >= v - .02) for v in DU.VURUS]
    for _ in range(3):          # darbe karelerinde kılıç kalkana tam değsin: kırmızının yolu darbeler arasında yumuşakça kaydırılır
        Kz.canlandir(KARE, kirmizi); dg = []
        for i, k in enumerate(VK): d, q = kalkana_kay(*((Kz, M) if i == 1 else (M, Kz)), k); kay[i] += -d if i == 1 else d; dg.append(q)
    Kz.canlandir(KARE, kirmizi); print('[çekim 3] darbe kareleri', VK, 'kayma', np.round(kay, 3), 'değme', [q.round(2).tolist() for q in dg], flush=True); tvs = [zaman3(k) for k in VK]; print('[çekim 3] kılıç–kalkan boşluğu (cm, eksi: içinde)', {k: round(kalkana_kay(*((Kz, M) if VK[1] - 5 < k < VK[1] + 6 else (M, Kz)), k, False) * 100) for v in VK for k in range(v - 2, v + 9)}, flush=True)
    # kahraman iki dövüşçünün arasından, tozun içinden kameraya doğru gelir
    hx, hy = .12, lambda k: 12.4 + (T(N - 1) - T(k)) / FPS * 8.0; sil = dict(elR=(.430, .130, 1.330), dirsekR=(.8, -.7, -.35), silahR=(.06, .30, 1))
    A = Oyuncu('kahraman_o', 'kahraman'); A.canlandir(KARE, lambda k: (zemine(hx, hy(k), Z.gz(hx, hy(k)) - .03, 184), *atli_poz('commander', .30 + (T(k) - T(N - 1)) / FPS * 8.0 / 5.6, sil))); O.sancak(list(KARE), lambda k: (O.mizrak(A, k, -2.02), O.mizrak(A, k, -.97), np.array([.75, .65, .10])), 'dortnal', 40, lambda k: zaman3(k))
    arka = [('mavi_a_u', -4.6, 12.4, .1, 0), ('kir_a_u', -3.2, 12.5, .6, 1), ('mavi_b_u', 1.7, 11.6, .35, 0), ('kir_b_u', 3.15, 11.7, .85, 2), ('mavi_d_u', 4.6, 14.5, .5, 2), ('kir_d_u', 6.0, 14.6, .0, 0), ('mavi_c_u', -6.6, 15.6, .7, 0), ('kir_c_u', -5.1, 15.8, .2, 1), ('mavi_b_u', -3.0, 17.6, .9, 0), ('kir_b_u', 1.9, 18.0, .4, 0), ('kir_a_u', 4.2, 10.0, .55, 3), ('mavi_d_u', .9, 19.6, .15, 0)]
    for j, (ad, x, y, faz, ne) in enumerate([] if HIZLI else arka):
        tk = 'paladin' if ad[4:5] in 'cd' and not ad.startswith('atli') else 'soldier'; f = KP_[tk][('attack', 'guard', 'attack2', 'charge')[ne]]; mv = ad.startswith('mavi')
        def poz(k, f=f, x=x, y=y, faz=faz, mv=mv, ne=ne): t = T(k) / FPS; xx = x + (3.4 * (t + .1) * (1 if mv else -1) if ne == 3 else .10 * math.sin(t * 3 + faz * 9)); return zemine(xx, y, zem(max(-7, min(7, xx)), y) if y < 20 else Z.gz(xx, y), (-90 if mv else 90) + 14 * math.sin(faz * 17)), None, f['f']((faz + t / f['dur']) % 1)
        Oyuncu(ad, f'arka{j}').canlandir(KARE, poz)
    kv = Z.ML.N('p_kivilcim'); em = kv.n('ShaderNodeEmission'); em.inputs[0].default_value = (1, .50, .16, 1); em.inputs[1].default_value = 85.; kv.t.links.new(em.outputs[0], kv.n('ShaderNodeOutputMaterial').inputs[0]); top = camur_mal('o_toprak', (.10, .07, .045), .9)
    for i, (d, tv_, n, yon) in enumerate(zip(dg, tvs, (230, 130, 260), ((.55, -.42, .38), (-.55, -.45, .42), (.40, -.60, .22)))):
        q = r.normal(0, 1, (n, 3)) * [.75, .60, .60] + np.array(yon); q /= np.linalg.norm(q, axis=1)[:, None]; q[::5, 0] *= -1; hz = .8 + 9.0 * r.random(n) ** 2.2; n2 = 60; q2 = r.normal(0, 1, (n2, 3)) + [0, -.2, .3]
        O.savrulan(f'kivilcim{i}', list(KARE), lambda k: zaman3(k) / FPS, np.full(n, tv_ / FPS) + r.random(n) ** 1.5 * .075, np.repeat(d[None], n, 0) + r.normal(0, .010, (n, 3)), q * hz[:, None], .10 + .38 * r.random(n), (.0007 + .0017 * r.random(n) ** 2.5), kv.m, None, .011, 1.6)
        O.savrulan(f'kirinti{i}', list(KARE), lambda k: zaman3(k) / FPS, np.full(n2, tv_ / FPS), np.repeat(d[None], n2, 0), q2 * r.uniform(.4, 1.8, (n2, 1)), np.full(n2, 1.2), .0012 + .0035 * r.random(n2) ** 2, top, None, 0., .8, tohum=4 + i)
        l = bpy.data.lights.new(f'parlama{i}', 'POINT'); l.color = (1., .60, .26); l.shadow_soft_size = .05; lo = bpy.data.objects.new(f'parlama{i}', l); Z.coll('isik').objects.link(lo); lo.location = d + [0, -.12, .05]; kaydet(l, list(KARE), [('energy', np.array([0. if zaman3(k) < tv_ - .01 else (95., 60., 95.)[i] * math.exp(-(zaman3(k) - tv_) / .9) for k in KARE]))], 'LIGHT')
    def kam(k):          # omuz hizasında yavaşça süzülür; her darbede kısa titrer; son darbede kırmızıyla birlikte sağa açılır
        t = (k + 1) / N; q = float(ss(-.05, 1.05, t)); a = float(ss(29, 41, T(k))); yer = np.array([-.55 + .75 * q + .10 * a, y0 - 3.35 - .10 * a + .25 * q, zem(0, y0) + 1.22 + .10 * q]); hed = np.array([-.08 + .08 * q + .34 * a, y0, zem(0, y0) + 1.44 + .02 * q])
        for v, g in zip(DU.VURUS, (1., .6, 1.2)): s = g * math.exp(-abs(T(k) - v) / 1.4) * (T(k) >= v - .02); hed = hed + np.array([.020 * math.sin(k * 5.1), 0, .024 * math.cos(k * 4.3)]) * s
        i = float(np.interp(T(k), DU.VURUS, (0, 1, 2))); od = np.array([np.interp(i, (0, 1, 2), [q[e] for q in dg]) for e in range(3)]); return yer, hed, float(np.linalg.norm(od + [0, -.02, 0] - yer)), 45.
    kamera(kam, 45, 2.8); alan_dolgu(kam, 170, 3.2); np.savez(os.path.join(Z.GEC, 'olay3.npz'), degme=np.array(dg), tv=np.array(tvs), zaman=np.array([zaman3(k) for k in range(N)]), hx=hx, hy=np.array([hy(k) for k in range(N)]))


def kar_(a, b, t):
    """İki poz arası: yalnız birinde olan yön anahtarları ötekinden doldurulur"""
    a, b = dict(a), dict(b)
    for x, y in ((a, b), (b, a)):
        for k in y:
            if k not in x and k[:-1] in ('dirsek', 'diz', 'silah', 'avuc'): x[k] = y[k]
    return O.K.karis(a, b, t)


def kalkana_kay(M, K, k, yaz=True):
    """Darbe karesinde kılıcın kalkanın üst kenarına değmesi için karşıdakinin x yönünde ne kadar kayacağı"""
    me = K.o.data; mi = np.empty(len(me.polygons), int); me.polygons.foreach_get('material_index', mi); g = K.o.vertex_groups; kb = 'kalkanL' if 'kalkanL' in g else 'esyaL'; ls = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_start', ls); L = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', L); boya = [i for i, m in enumerate(me.materials) if '_boya' in m.name]; v = np.unique(L[ls[np.isin(mi, boya)]]); P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)[v]; W = P @ K.M[k][kb][:3, :3].T + K.M[k][kb][:3, 3]
    a, b = [(M.M[k]['esyaR'] @ O.EM @ Matrix_t(-.992) @ np.array([0, 0, z, 1.]))[:3] for z in (.06, .88)]; yon = 1. if K.M[k]['pelvis'][0, 3] > M.M[k]['pelvis'][0, 3] else -1.; en = (9, None)
    for u in np.linspace(.25, .93, 60):          # kılıcın noktası → aynı yükseklik ve derinlikteki en yakın kalkan noktası
        q = a + u * (b - a); s = np.hypot(W[:, 1] - q[1], W[:, 2] - q[2]) < .016
        if s.any(): f = float((yon * (W[s, 0] - q[0])).min()); en = min(en, (f, tuple(q)), key=lambda z: z[0])
    if not yaz: return en[0]
    print(f'[çekim 3] kare {k} kılıç', a.round(2).tolist(), '→', b.round(2).tolist(), 'kalkan', W.min(0).round(2).tolist(), W.max(0).round(2).tolist(), 'boşluk', round(en[0], 3), flush=True)
    return (0., (a + b) / 2) if en[1] is None else (-yon * (en[0] + .010), np.array(en[1]))


def Matrix_t(z): return _m4(None, (0, 0, z))


CEKIM = {1: cekim1, 2: cekim2, 3: cekim3, 4: cekim4}
Z.yazi_baslat(); CEKIM[C](); Z.gok(sc, float(ARG.get('dolgu', 1.25))); Z.pus(); Z.motor(sc, 128); sc.render.motion_blur_shutter = {2: .36, 3: .42}.get(C, .5); sc.frame_start, sc.frame_end = 0, N - 1; sc['bas'] = BAS[C]; sc['cekim'] = C
yol = ARG.get('cik') or os.path.join(Z.GEC, 'bekleyis.blend' if BEK else f'cekim{C}.blend'); bpy.ops.wm.save_as_mainfile(filepath=yol, compress=False); print(f'[film] çekim {C} sahnesi {time.time() - t_bas:.0f} sn, {os.path.getsize(yol) / 1e9:.2f} GB', flush=True)
