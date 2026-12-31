# Kule İttifakı — kurt ve alfa kurt (Ajan 10): gerçek oranlı gövde, kürk tutamları, iskelet, adım ve ısırma klipleri.
# Gerçek metre: cidago .80 m, ön +Y, yukarı +Z, sağ +X. Alfa: aynı gövde, dolgun yele, koyu sırt, yara izleri, yırtık kulak, kör sol göz.
#   T = kur('wolf' | 'wolf_alpha', kol)      S = matrisler(poz)  → KEMIK başına deri matrisi
import math, os, hashlib
import bpy
import numpy as np
from mathutils import Matrix
import ag, malzeme as M
from alan import Alan, elips, kapsul, ayna, kutu, gurultu, zincir_, yay
from asker import don, _m4, ONB, ss, v3, birim
from at import egri, _bas
import binek          # 'kil' malzemesini tanıtır

_ORTA = {'ku': (None, v3(0, 0, .600)), 'kuo': ('ku', v3(0, .110, .660)), 'kua': ('ku', v3(0, -.110, .675)), 'n1': ('kuo', v3(0, .330, .700)), 'n2': ('n1', v3(0, .475, .800)), 'bas': ('n2', v3(0, .600, .885)), 'cene': ('bas', v3(0, .668, .846)),
         't1': ('kua', v3(0, -.425, .690)), 't2': ('t1', v3(0, -.520, .575)), 't3': ('t2', v3(0, -.565, .430))}
_YAN = {'fs': ('kuo', v3(.078, .300, .600)), 'fe': ('fs', v3(.088, .195, .440)), 'fk': ('fe', v3(.082, .222, .190)), 'ff': ('fk', v3(.082, .250, .045)), 'hh': ('kua', v3(.070, -.300, .640)), 'hs': ('hh', v3(.090, -.190, .455)), 'hk': ('hs', v3(.080, -.395, .240)), 'hf': ('hk', v3(.080, -.350, .045)), 'ku_': ('bas', v3(.046, .612, .968))}
EKLEM = dict(_ORTA)
for _t, _s in (('R', 1), ('L', -1)):
    for _k, (_u, _y) in _YAN.items(): EKLEM[_k + _t] = (_u + _t if _u in _YAN else _u, _y * [_s, 1, 1])
KEMIK = list(EKLEM); NO = {k: i for i, k in enumerate(KEMIK)}
GOZ = v3(.0400, .712, .9160)
cift = lambda a, b, r0, r1=None: ayna(kapsul(a, b, r0, r1))


def _govde(A, alfa=False):
    k = 1.10 if alfa else 1.0          # yele dolgunluğu
    A.ekle(elips((0, .175, .575), (.118, .215, .178))); A.ekle(elips((0, -.060, .610), (.108, .240, .135)), .05); A.ekle(elips((0, -.255, .650), (.096, .190, .108)), .05); A.ekle(elips((0, .300, .560), (.092, .095, .130)), .04)
    A.ekle(zincir_([(0, y, z) for y, z in ((.34, .760), (.20, .772), (.02, .738), (-.16, .732), (-.32, .735), (-.42, .700))], [.050 * k, .056 * k, .050, .048, .048, .042]), .05)
    A.ekle(ayna(elips((.060, .225, .665), (.052, .105, .120), don(-14, 0, 0))), .035); A.ekle(cift((.074, .285, .610), (.086, .205, .455), .062, .046), .035)          # kürek, üst kol
    A.ekle(ayna(elips((.060, -.290, .585), (.060, .120, .150), don(14, 0, 0))), .035); A.ekle(cift((.072, -.275, .600), (.086, -.200, .470), .076, .046), .03); A.ekle(ayna(elips((.058, -.150, .545), (.044, .120, .072))), .05); A.ekle(cift((.080, -.330, .540), (.082, -.365, .360), .050, .034), .03)
    # boyun: kışlık kürk yüzünden kalın
    A.ekle(zincir_([(0, .280, .665), (0, .400, .735), (0, .505, .812), (0, .590, .880)], [.138 * k, .122 * k, .104 * k, .086]), .04); A.ekle(elips((0, .420, .640), (.082 * k, .090, .105)), .04)
    # kafa: geniş kafatası, yanak kürkü, uzun ağız
    A.ekle(elips((0, .636, .918), (.084, .074, .066)), .022); A.ekle(ayna(elips((.062, .612, .872), (.052, .058, .072))), .026); A.ekle(ayna(elips((.040, .672, .872), (.034, .050, .038))), .020); A.ekle(_bas(kapsul((0, .705, .884), (0, .818, .868), .050, .040), .90), .020); A.ekle(kapsul((0, .705, .912), (0, .826, .894), .024, .021), .014)
    A.ekle(elips((0, .842, .884), (.0265, .0220, .0215)), .010); A.ekle(ayna(elips((.0225, .826, .862), (.0190, .0300, .0190))), .010); A.ekle(ayna(elips((.044, .694, .9350), (.024, .026, .0110), don(-24, 0, 0))), .012); A.ekle(ayna(elips(GOZ, (.0150, .0160, .0140))), .008)
    A.cikar(kutu((0, .790, .8395), (.060, .100, .0085)), .006); A.cikar(ayna(elips(GOZ + v3(.0125, .0050, -.0006), (.0110, .0135, .0062), don(-22, 0, 0))), .0025); A.cikar(cift((.0110, .8620, .8870), (.0165, .8520, .8850), .0044, .0032), .003)
    for a, b, r0, r1 in (((.050, .608, .955), (.062, .600, 1.008), .034, .0310), ((.062, .600, 1.008), (.068, .602, 1.060), .0310, .0085)): A.ekle(cift(a, b, r0, r1), .012)
    A.cikar(cift((.065, .632, .985), (.069, .620, 1.050), .0185, .0025), .004)
    if alfa: A.cikar(elips((-.090, .606, 1.040), (.016, .034, .011), don(20, 0, 25)), .002); A.cikar(elips((.076, .612, 1.012), (.010, .03, .006), don(-30, 0, 0)), .002)          # yırtık kulak
    # ön bacak: ön kol, bilek, pati
    A.ekle(cift((.087, .198, .450), (.083, .220, .205), .0385, .0205), .025); A.ekle(ayna(elips((.083, .222, .190), (.0225, .0240, .030))), .012); A.ekle(cift((.082, .224, .180), (.082, .247, .070), .0188, .0195), .012); A.ekle(cift((.083, .196, .330), (.083, .202, .200), .0110, .0085), .012)
    A.ekle(cift((.080, -.355, .370), (.080, -.392, .255), .032, .0165), .022); A.ekle(cift((.080, -.372, .400), (.080, -.424, .262), .0120, .0090), .016); A.ekle(ayna(elips((.080, -.404, .248), (.0170, .0260, .028))), .012); A.ekle(cift((.080, -.396, .235), (.080, -.356, .070), .0175, .0185), .012)
    for y0, x0 in ((.270, .082), (-.330, .080)):
        A.ekle(ayna(elips((x0, y0 - .004, .0265), (.0315, .050, .0235))), .012)
        for i, (dx, dy) in enumerate(((-.0225, .022), (-.0080, .036), (.0080, .036), (.0225, .022))): A.ekle(ayna(elips((x0 + dx, y0 + dy, .0185), (.0118, .0240, .0160))), .0035)
    A.ekle(zincir_([(0, -.395, .705), (0, -.490, .612), (0, -.548, .480), (0, -.572, .345), (0, -.580, .240)], [.040, .041, .047, .038, .012]), .03); return A


def _akis(P):
    """Kürkün yattığı yön (burundan kuyruğa, bacakta aşağı)"""
    x, y, z = P.T; bac = ss(.47, .33, z); b_ = ss(.55, .66, y); D = np.stack([.16 * np.sign(x) * (1 - bac), -1.0 * (1 - bac) - .15 * bac, -.42 - .85 * bac + .10 * b_], 1); return D / np.linalg.norm(D, axis=1)[:, None]


def _tel(x, y, z):
    """Gövde kürkünün kabartısı: akışa uzamış tutam gürültüsü"""
    P = np.stack([x, y, z], 1); D = _akis(P); n = np.stack([x * 1.6, 0 * x, (z - .60) * .6], 1); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-6; B = np.cross(D, n); B /= np.linalg.norm(B, axis=1)[:, None] + 1e-6; u, v, w = (P * D).sum(1), (P * B).sum(1), (P * n).sum(1)
    kuv = ss(.10, .30, z) * (1 - .75 * ss(.66, .72, y)); return kuv * (.0036 * gurultu(u * .24, v, w * .6, 42, 61, 2) + .0018 * gurultu(u * .20, v, w, 105, 62, 2)) + .0010 * (1 - kuv) * gurultu(u * .25, v, w, 130, 63, 2)


_K = hashlib.md5(open(os.path.abspath(__file__), encoding='utf-8').read().split('# === kürk')[0].encode()).hexdigest()[:10]


def kurt_ag(alfa=False, vox=.0032):
    os.makedirs(ONB, exist_ok=True); yol = os.path.join(ONB, f'kurt_{_K}_{int(alfa)}_{vox}.npz')
    if os.path.exists(yol): z = np.load(yol); return z['V'], z['F']
    A = _govde(Alan((-.20, -.56, -.01), (.20, .92, 1.10), vox), alfa); A.kabart(_tel); V, F = A.ag(1); np.savez(yol, V=V, F=F.astype(np.int32)); return V, F


# === kürk ve renk
def agirlik(V):
    W = np.zeros((len(V), len(KEMIK)), np.float32); x, y, z = V.T; X = np.abs(x); sag = x > 0; on, ar = ss(-.06, .18, y), ss(-.04, -.26, y); u = (V - v3(0, .33, .70)) @ birim(v3(0, .76, .60)); a1, a2 = ss(-.06, .11, u) * ss(.24, .36, y), ss(.09, .23, u); a3 = ss(-.055, .035, (V - v3(0, .600, .885)) @ birim(v3(0, .94, -.10)))
    kuy = np.where(z > .55, ss(-.41, -.47, y), ss(-.455, -.50, y)); k2, k3 = ss(.63, .53, z), ss(.49, .38, z)
    for k, w in (('ku', 1 - on - ar), ('kuo', on * (1 - a1)), ('n1', on * a1 * (1 - a2)), ('n2', on * a1 * a2 * (1 - a3)), ('bas', on * a1 * a2 * a3), ('kua', ar * (1 - kuy)), ('t1', ar * kuy * (1 - k2)), ('t2', ar * kuy * k2 * (1 - k3)), ('t3', ar * kuy * k3)): W[:, NO[k]] = np.maximum(w, 0)
    ku = ss(.968, 1.000, z) * ss(.70, .66, y) * ss(.015, .035, X); f = ss(.475, .415, z) * ss(.05, .10, y); kr = (1 - f) * .70 * ss(1.0, .5, np.sqrt(((X - .085) / .075) ** 2 + ((y - .24) / .13) ** 2 + ((z - .53) / .15) ** 2)) * ss(.02, .06, X)
    e, b, p = ss(.475, .405, z + .3 * (y - .195)), ss(.215, .165, z), ss(.066, .040, z); FW = {'fs': kr + f * (1 - e), 'fe': f * e * (1 - b), 'fk': f * b * (1 - p), 'ff': f * b * p}
    ro = np.sqrt(((X - .08) / .085) ** 2 + ((y + .28) / .17) ** 2 + ((z - .52) / .18) ** 2); q = np.maximum(ss(1.0, .55, ro) * ss(.01, .05, X), ss(.485, .41, z) * ss(-.08, -.15, y)) * ss(-.485, -.450, y); s1 = ss(-.02, .075, (V - v3(0, -.19, .455)) @ birim(v3(0, -.205, -.215))) * ss(.53, .46, z); s2 = ss(.275, .215, z + .25 * (y + .395)); s4 = ss(.066, .040, z)
    HW = {'hh': q * (1 - s1), 'hs': q * s1 * (1 - s2), 'hk': q * s1 * s2 * (1 - s4), 'hf': q * s1 * s2 * s4}; W *= (1 - np.clip(kr + f, 0, 1) - np.clip(q, 0, 1)).clip(0)[:, None]; W *= (1 - ku)[:, None]
    for T in (FW, HW, {'ku_': ku}):
        for k, w in T.items(): W[sag, NO[k + 'R']] += w[sag]; W[~sag, NO[k + 'L']] += w[~sag]
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)


def renk(V, alfa=False, uc=0.0):
    """Kurt grisi: koyu sırt eyeri, açık böğür, krem karın, bacak ve yanak. uc: tutamın ucu (1) daha açık/koyu alacalı"""
    x, y, z = V.T; X = np.abs(x); g, b = gurultu(x, y, z, 9, 71, 3), gurultu(x, y, z, 40, 72, 2); C = np.zeros((len(V), 3)); hz = z + .035 * g
    sirt = ss(.615, .725, hz) * ss(.62, .50, y) + ss(.66, .80, hz - .55 * np.clip(y - .33, 0, .4)) * ss(.30, .40, y) * ss(.66, .58, y); sirt = np.clip(sirt, 0, 1); alt = ss(.545, .455, hz) * ss(.42, .30, y); kar, bej, krem = np.array([(.032, .027, .024), (.265, .185, .112), (.520, .420, .295)] if not alfa else [(.012, .011, .011), (.098, .074, .054), (.270, .215, .160)])
    D = _akis(V); n_ = np.stack([x * 1.6, 0 * x, (z - .60) * .6], 1); n_ /= np.linalg.norm(n_, axis=1)[:, None] + 1e-6; B = np.cross(D, n_); B /= np.linalg.norm(B, axis=1)[:, None] + 1e-6; u_, v_ = (V * D).sum(1), (V * B).sum(1); tel = gurultu(u_ * .16, v_, (V * n_).sum(1), 150, 75, 2) + .6 * gurultu(u_ * .22, v_, 0 * v_, 60, 76, 2)
    C[:] = bej; C *= (1 + .30 * g + .22 * b)[:, None]
    def kar_(m, r): nonlocal C; m = np.clip(m, 0, 1)[:, None]; C = C * (1 - m) + np.asarray(r) * (1 + .25 * b[:, None]) * m
    kar_(alt * .85, krem); kar_(ss(.40, .30, z) * .80, bej * 1.05 + krem * .18); kar_(ss(.30, .10, z) * (y > 0) * ss(.012, .004, np.abs(X - .083)) * ss(.05, .08, z) * .55, kar * 2)
    kar_(sirt * (.80 + .3 * b + .25 * uc), kar + .03 * (1 - uc)); kar_(ss(.40, .60, y) * ss(.840, .760, hz - .35 * (y - .5)) * ss(.72, .60, y) * .7, krem)          # gıdı ve yanak
    bas = ss(.625, .665, y); kar_(bas * ss(.900, .920, z + .10 * np.clip(y - .72, 0, .2)) * (.62 + .25 * b), kar * 1.8 + bej * .22); kar_(ss(.60, .64, y) * ss(.893, .872, z) * .92, krem); kar_(ss(.045, .075, X) * ss(.56, .60, y) * ss(.93, .90, z) * ss(.84, .87, z) * .5, krem); kar_(np.exp(-((X - .022) / .012) ** 2) * ss(.925, .945, z) * bas * .5, krem); kar_(ss(.022, .013, np.linalg.norm((np.stack([X, y, z], 1) - GOZ) * [1, .8, 1.3], axis=1)) * .92, (.010, .009, .008))
    kar_(ss(.829, .838, y) * ss(.870, .876, z), (.008, .008, .009)); kar_(bas * ss(.0060, .001, np.abs(z - .8475)) * ss(.71, .74, y) * .9, (.010, .008, .008)); kar_(ss(.985, 1.03, z) * .6, kar * 1.4); ku = ss(.625, .632, y) * ss(.975, .99, z) * ss(1.05, 1.02, z) * np.exp(-((X - .066) / .013) ** 2); kar_(ku * .6, (.20, .13, .10))
    kar_(ss(.43, .33, z) * ss(-.44, -.50, y), kar); kar_(ss(.010, .004, z), (.012, .011, .011))
    C = C * np.clip(1 + .42 * tel * ss(.06, .12, z) * ss(.835, .80, y), .35, 1.8)[:, None]          # tel tel ton
    if alfa:          # yara izleri: sol göz üstünden ağza, sağ omuzda üç pençe
        for a, b_, en in (((-.030, .690, .952), (-.046, .742, .872), .0042), ((-.036, .760, .898), (-.030, .800, .905), .0032)): a, b_ = v3(*a), v3(*b_); d = b_ - a; t = np.clip((V - a) @ d / (d @ d), 0, 1); q = np.linalg.norm(V - a - t[:, None] * d, axis=1); kar_(ss(en * 1.7, en * .7, q) * .95, (.330, .150, .120))
        for i in range(3): a = v3(.125, .275 - .034 * i, .690); d = v3(.012, -.075, -.150); t = np.clip((V - a) @ d / (d @ d), 0, 1); q = np.linalg.norm((V - a - t[:, None] * d) * [.25, 1, 1], axis=1); kar_((x > 0) * ss(.0085, .0035, q) * .92, (.300, .135, .105))
    return np.clip(C, .004, 1)


def tutamlar(V, F, alfa=False, tohum=4):
    """Kürk kartları: 6 üçgenlik şerit (oyunda çizilen) ve üstündeki teller (dokuya pişen). → kart (V, F, no), tel (V, F, no, uç payı, ton), ağırlık noktaları"""
    r = np.random.default_rng(tohum + alfa); c = V[F].mean(1); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); al = np.linalg.norm(n, axis=1); n /= al[:, None] + 1e-12; ic = (n * (c - np.stack([0 * c[:, 0], c[:, 1], np.interp(c[:, 1], [-.4, .2, .4, .7], [.62, .6, .72, .89])], 1))).sum(1); n *= np.sign(np.median(ic)); x, y, z = c.T; X = np.abs(x)
    boy = np.interp(y, [-.45, -.30, -.05, .20, .36, .52, .60, .65], [.080, .070, .062, .074, .100, .094, .070, .034]) * (1.16 if alfa else 1) * ss(.24, .42, z) * (1 - .25 * ss(.52, .44, z) * (y > .0)); boy = np.where((X < .03) & (z > .70) & (y < .5), boy * 1.15, boy); boy = np.where((z > .955) & (y > .57), 0, boy)
    yog = al * (boy > .020) * np.interp(boy, [.02, .09], [1.7, 1.0]); yog /= yog.sum(); sec = r.choice(len(c), 1260, p=yog, replace=False); KV, KF, KN, TV, TF, TN, TU, TT, KK = [], [], [], [], [], [], [], [], []
    def kart(p, nr, d, L, en, kalk, k):
        b = birim(np.cross(d, nr)); nr = birim(np.cross(b, d)); no = len(KK); KK.append(k); kiv = r.uniform(-.20, .20); yz = lambda u, t: p - nr * .007 + d * L * t + nr * (kalk * L * t * (1 - .5 * t) - .10 * en * u * u) + b * (kiv * L * t * t + u * en * (1 - .15 * t)); i0 = len(KV)
        for t in (0, .36, .70, 1.0): KV.extend([yz(-1, t), yz(1, t)]); KN.extend([no, no])
        for a in (0, 2, 4): KF.extend([(i0 + a, i0 + a + 1, i0 + a + 3), (i0 + a, i0 + a + 3, i0 + a + 2)])
        m = 13; kume = r.uniform(-.75, .75, 3); ton0 = r.uniform(.82, 1.18)
        for q in range(m):
            u0 = -.88 + 1.76 * (q + r.uniform(.1, .9)) / m; u1 = np.clip(.45 * u0 + .55 * kume[np.argmin(np.abs(kume - u0))] + r.uniform(-.10, .10), -.92, .92); l = r.uniform(.62, .985); w = r.uniform(.055, .085); h = r.uniform(-.0012, .0016); tn = ton0 * r.uniform(.72, 1.30); i1 = len(TV)
            for t in (0, .30, .58, .82): u = u0 + (u1 - u0) * t ** 1.4; g = w * (1.35, 1.25, .95, .55)[(0, .30, .58, .82).index(t)]; TV.extend([yz(u - g, t * l) + nr * h, yz(u + g, t * l) + nr * h])
            TV.append(yz(u1, l) + nr * h); TU.extend([0, 0, .30, .30, .58, .58, .82, .82, 1]); TN.extend([no] * 9); TT.extend([tn] * 9)
            for a in (0, 2, 4): TF.extend([(i1 + a, i1 + a + 1, i1 + a + 3), (i1 + a, i1 + a + 3, i1 + a + 2)])
            TF.append((i1 + 6, i1 + 7, i1 + 8))
    D = _akis(c)
    for i in sec: nr = n[i]; d = D[i] + np.array([0, 0, .18 if z[i] > .72 and y[i] < .5 else 0]); d = birim(d - nr * (d @ nr)); d = birim(d + np.cross(nr, d) * r.normal() * .16); L = boy[i] * r.uniform(.82, 1.20); kart(c[i], nr, d, L, L * r.uniform(.30, .40) + .004, r.uniform(.07, .20), c[i])
    E = egri([(0, -.410, .700), (0, -.500, .605), (0, -.553, .480), (0, -.575, .340), (0, -.580, .225)], 8); s = np.linspace(0, 1, len(E))          # kuyruk: çevresine dizilmiş uzun tutamlar
    for t in np.linspace(.02, .95, 17):
        p = np.array([np.interp(t, s, E[:, j]) for j in range(3)]); d0 = birim(np.array([np.interp(min(1, t + .06), s, E[:, j]) for j in range(3)]) - p) if t < .92 else v3(0, -.1, -1); a = birim(np.cross(d0, v3(1, 0, 0))); m = 8 if t < .85 else 5
        for j in range(m): w = 2 * math.pi * (j + r.random() * .6) / m; o = v3(1, 0, 0) * math.cos(w) + a * math.sin(w); rr = np.interp(t, [0, .3, .55, .8, 1], [.036, .038, .042, .032, .006]); kart(p + o * rr, o, birim(d0 + o * .16), .125 * (1 - .25 * t) * r.uniform(.85, 1.15), .030, .10, p)
    for sg in (1, -1):          # yanak ve gıdı saçakları
        for i in range(15): t = i / 14; p = v3(sg * (.100 - .022 * abs(t - .4)), .600 - .010 * math.sin(t * 3), .935 - .125 * t); kart(p, birim(v3(sg, .25, -.1)), birim(v3(sg * .30, -.80, -.50)), .076 * (1.15 if alfa else 1) * r.uniform(.8, 1.2), .022, .16, v3(sg * .06, .600, .90))
    A = np.array; return (A(KV), A(KF), A(KN)), (A(TV), A(TF), A(TN), A(TU), A(TT)), A(KK)


ADIM = 3.0          # pişerken kartlar birbirinden bu kadar (m) uzağa dizilir; dağıtan ve toplayan aynı kural
def dagit(P, no): return P + np.stack([ADIM * (no % 40) + 2 * ADIM, ADIM * (no // 40) + 2 * ADIM, 0 * no], 1)
def topla(P): Q = P.copy(); Q[:, :2] -= np.round(P[:, :2] / ADIM) * ADIM; return Q


class Kurt:
    def __init__(s, tur, kol, vox=.0032, pis=False): s.pis = pis; s.ad, s.kol, s.alfa, s.N = tur, kol, tur == 'wolf_alpha', {}; s.V, s.F = kurt_ag(s.alfa, vox); s.renk = np.array([.9, .0, .0]); s.govde(); s.kurk(); s.agiz()

    def tak(s, ad, o, W, mal, uv=None, boya=None, renk=None, **ayar):
        bpy.context.view_layer.update(); o.data.transform(o.matrix_world); o.matrix_world = Matrix(); P = np.array([v.co[:] for v in o.data.vertices])
        if boya is not None: o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[boya, np.ones(len(boya))].astype(np.float32).ravel()); ayar['renk_ozn'] = 'boya'
        M.giydir(o, mal, renk=renk, uv=uv, **ayar); o.name = f'{s.ad}_{ad}'; s.N[ad] = o
        if isinstance(W, str): k = W; W = np.zeros((len(P), len(KEMIK)), np.float32); W[:, NO[k]] = 1
        W = np.where(W < .012, 0, W); W = W / np.maximum(W.sum(1, keepdims=True), 1e-9); q = np.rint(W * 64).astype(int)
        for i in np.nonzero(q.any(0))[0]:
            g = o.vertex_groups.new(name=KEMIK[i])
            for v in np.unique(q[:, i]):
                if v: g.add(np.nonzero(q[:, i] == v)[0].tolist(), v / 64, 'REPLACE')
        return o

    def govde(s):
        V, F = s.V, s.F; s.W = yay(agirlik(V), F, 10); s.tak('govde', ag.koy('govde', V, F.tolist(), s.kol), s.W, 'kil', np.c_[np.arctan2(V[:, 0], V[:, 2] - .6) * .13, V[:, 1]], boya=renk(V, s.alfa), kir=.18, asinma=0, ortu=.05)
        for sg, t in ((1, 'R'), (-1, 'L')): q, uv = ag.kure('goz', .0135, s.kol, yer=tuple(GOZ * [sg, 1, 1])); P = np.array([v.co[:] for v in q.data.vertices]) ; o = (np.array(q.matrix_world)[:3, 3] if np.abs(P).max() < .1 else 0); Q = P + o; d = np.linalg.norm(Q - (GOZ + v3(.0122, .0058, .0010)) * [sg, 1, 1], axis=1); kor = s.alfa and sg < 0; C = np.repeat(np.array([(.55, .28, .030) if not kor else (.52, .55, .56)]), len(Q), 0); C[d < .0040] = (.004, .004, .004) if not kor else (.40, .43, .45); C[d > .0098] = (.020, .012, .008); s.tak('goz' + t, q, 'bas', 'boya', uv, boya=C, kir=0, asinma=0)

    def kurk(s):
        (KV, KF, KN), (TV, TF, TN, TU, TT), k = tutamlar(s.V, s.F, s.alfa); from mathutils.kdtree import KDTree
        kd = KDTree(len(s.V)); [kd.insert(q, i) for i, q in enumerate(s.V.tolist())]; kd.balance(); a = np.array([kd.find(q)[1] for q in k.tolist()]); kuy = k[:, 1] < -.43; W = np.where(kuy[:, None], agirlik(k), s.W[a]); C0 = renk(k, s.alfa); kar = np.array([.030, .025, .022] if not s.alfa else [.010, .009, .009])
        lum = C0.mean(1)[TN]; uc = np.clip((TU - .62) / .38, 0, 1)[:, None] * (.75 * ss(.40, .10, lum))[:, None]; C = C0[TN] * ((.52 + .78 * np.minimum(1, TU / .6)) * TT)[:, None]; C = C * (1 - uc) + kar * uc
        if s.pis: TV, KV = dagit(TV, TN), dagit(KV, KN); s.tak('kart', ag.koy('kart', KV, KF.tolist(), s.kol), W[KN], 'kil', KV[:, :2] * 0 + TU[:1], kir=0, asinma=0, ortu=0)
        s.tak('kurk', ag.koy('kurk', TV, TF.tolist(), s.kol), W[TN], 'kil', np.c_[TT * .1, TU * .08], boya=np.clip(C, .003, 1), kir=.08, asinma=0, ortu=0)

    def agiz(s):
        A = Alan((-.07, .62, .78), (.07, .90, .88), .0018); A.ekle(_bas(kapsul((0, .665, .840), (0, .806, .829), .036, .0260), .94)); A.ekle(elips((0, .640, .838), (.040, .040, .030)), .015); A.cikar(kutu((0, .78, .869), (.10, .14, .0245)), .004); A.cikar(kutu((0, .78, .846), (.0165, .075, .0085)), .005); V, F = A.ag(1); ic = ss(.836, .840, V[:, 2]) * ss(.026, .020, np.abs(V[:, 0])); C = renk(V + [0, 0, .012], s.alfa); C = C * (1 - ic)[:, None] + np.array([.16, .035, .035]) * ic[:, None]; s.tak('cene', ag.koy('cene', V, F.tolist(), s.kol), 'cene', 'kil', V[:, :2], boya=C, kir=.1, asinma=0, ortu=0)
        D = []
        for sg in (1, -1):
            D += [('bas', (sg * .0245, .815, .853), .0056, .029, (0, .04, -1)), ('cene', (sg * .0205, .804, .841), .0050, .025, (0, .10, 1))]          # köpek dişleri
            D += [('bas', (sg * (.0260 + .009 * t), .792 - .090 * t, .8495), .0044, .0085 + .004 * (i == 4), (0, 0, -1)) for i, t in enumerate(np.linspace(0, 1, 6))] + [('cene', (sg * (.0225 + .009 * t), .780 - .085 * t, .8395), .0040, .0080 + .003 * (i == 4), (0, 0, 1)) for i, t in enumerate(np.linspace(0, 1, 6))] + [('bas', (sg * x, .8380 - x * .25, .851), .0026, .0080, (0, 0, -1)) for x in (.0035, .0100)] + [('cene', (sg * x, .8230 - x * .25, .841), .0024, .0075, (0, 0, 1)) for x in (.0030, .0090)]
        for kb in ('bas', 'cene'):
            V, F, i0 = [], [], 0
            for k, p, r, h, d in D:
                if k != kb: continue
                p, d = v3(*p), birim(v3(*d)); a = birim(np.cross(d, v3(.1, 1, .2))); b = np.cross(d, a); i0 = len(V); V += [p - d * .004 + (a * math.cos(w) + b * math.sin(w)) * r for w in np.linspace(0, 2 * math.pi, 9)[:-1]] + [p + d * h * .55 + (a * math.cos(w) + b * math.sin(w)) * r * .66 for w in np.linspace(0, 2 * math.pi, 9)[:-1]] + [p + d * h]
                for j in range(8): q = (j + 1) % 8; F += [(i0 + j, i0 + q, i0 + 8 + q), (i0 + j, i0 + 8 + q, i0 + 8 + j), (i0 + 8 + j, i0 + 8 + q, i0 + 16)]
            V = np.array(V); s.tak('dis' + kb, ag.koy('dis' + kb, V, F, s.kol), kb, 'kemik', V[:, :2], renk=(.62, .55, .42), kir=.25)
        def dil(u, v): return (u - .5) * .030 * (1 - .5 * v ** 3), .685 + .120 * v, .8425 + .004 * math.sin(math.pi * u) + .006 * math.sin(math.pi * v)
        o, uv = ag.yuzey('dil', dil, 8, 14, s.kol, cu=False, kalin=.004); s.tak('dil', o, 'cene', 'boya', uv * [.03, .14], renk=(.34, .075, .080), kir=0, asinma=0)
        for t, sg in (('R', 1), ('L', -1)):          # tırnaklar
            for kb, y0, x0 in (('ff', .270, .082), ('hf', -.330, .080)):
                V, F = [], []
                for dx, dy in ((-.0225, .022), (-.0080, .036), (.0080, .036), (.0225, .022)):
                    i0 = len(V); p = v3(sg * (x0 + dx), y0 + dy + .017, .0175)
                    for f_, r_ in ((0, .0048), (.5, .0036)): V += [p + v3(math.cos(w) * r_, f_ * .018, math.sin(w) * r_ - .004 * f_) for w in np.linspace(0, 2 * math.pi, 7)[:-1]]
                    V.append(p + v3(0, .018, -.0110)); F += [q for j in range(6) for q in ((i0 + j, i0 + (j + 1) % 6, i0 + 6 + (j + 1) % 6), (i0 + j, i0 + 6 + (j + 1) % 6, i0 + 6 + j), (i0 + 6 + j, i0 + 6 + (j + 1) % 6, i0 + 12))]
                V = np.array(V); s.tak('tirnak' + kb + t, ag.koy('tirnak', V, F, s.kol), kb + t, 'kemik', V[:, :2], renk=(.035, .030, .028), kir=.2)


def kur(tur, kol, vox=.0032, pis=False): return Kurt(tur, kol, vox, pis)          # pis: kürk kartları dağıtılmış, pişirmeye hazır


# ================================================================ poz çözücü (at_coz'un üç kemikli bacağıyla aynı düşünce)
ZINCIR = {'F': (('fs', 'fe', 'fk', 'ff'), np.radians([-30, 72, -112])), 'H': (('hh', 'hs', 'hk', 'hf'), np.radians([32, -66, 60]))}; KAYMA = .075
_R2 = lambda a: np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]); _yz = lambda k: EKLEM[k + 'R'][1][1:]
_rx = lambda a: np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])


def _acik(tur): ad, KA = ZINCIR[tur]; P = [_yz(k) for k in ad]; S = [P[i + 1] - P[i] for i in range(3)]; F = np.linspace(-.9, .1, 201); L = [np.linalg.norm(sum(_R2(a) @ q for a, q in zip(np.cumsum(KA * f), S))) for f in F]; return float(F[int(np.argmax(L))])


_ACIK = {t: _acik(t) for t in ZINCIR}


def _bacak(tur, T0, hedef):
    ad, KA = ZINCIR[tur]; P = [_yz(k) for k in ad]; S = [P[i + 1] - P[i] for i in range(3)]; kok = T0[1] + _R2(T0[0]) @ (P[0] - T0[2]); D = hedef - kok; d = np.linalg.norm(D)
    def ucu(f): a = np.cumsum(KA * f); return sum(_R2(a[i]) @ S[i] for i in range(3)), a
    lo, hi = _ACIK[tur], 1.5; uz = lambda f: np.linalg.norm(ucu(f)[0])
    if d >= uz(lo): f = lo; kok = kok + D / d * min(d - uz(lo), KAYMA); D = hedef - kok
    else:
        for _ in range(30): m = (lo + hi) / 2; lo, hi = (m, hi) if uz(m) > d else (lo, m)
        f = (lo + hi) / 2
    u, a = ucu(f); r = math.atan2(D[1], D[0]) - math.atan2(u[1], u[0]); a = a + (r + math.pi) % (2 * math.pi) - math.pi; Y = [kok]
    for i in range(3): Y.append(Y[-1] + _R2(a[i]) @ S[i])
    return a, Y


def coz(p):
    """p: yer, egim, yat, yon, on, arka, n1, n2, bas (° + yukarı), yanb, cene (° açık), kulak (° + geriye), kuy, kuyY · FR FL HR HL: (y, z, pati °) · serbest"""
    g = lambda k, d=0.0: float(p.get(k, d)); W = {}; yer = np.asarray(p.get('yer', (0, 0, 0)), float); R0 = don(0, 0, g('yon')) @ don(g('egim'), g('yat'), 0); c = EKLEM['ku'][1]; W['ku'] = _m4(R0, c + yer); mer = c + yer
    def cocuk(k, R): u = EKLEM[k][0]; W[k] = W[u] @ _m4(R, EKLEM[k][1] - EKLEM[u][1])
    cocuk('kuo', don(g('on'), 0, 0)); cocuk('kua', don(g('arka'), 0, 0)); cocuk('n1', don(g('n1'), 0, g('yanb') * .5)); cocuk('n2', don(g('n2'), 0, g('yanb') * .5)); cocuk('bas', don(g('bas'), g('devr'), g('yanb') * .4)); cocuk('cene', don(-g('cene'), 0, 0)); kq, ky = g('kuy'), g('kuyY')
    for k, a, b in (('t1', 1, .5), ('t2', .55, .5), ('t3', .45, .6)): cocuk(k, don(-kq * a, 0, ky * b))
    for t, sg in (('R', 1), ('L', -1)):
        cocuk('ku_' + t, don(g('kulak') * .9, 0, sg * g('kulak') * .5))
        for tur, ust in (('F', 'kuo'), ('H', 'kua')):
            ad = ZINCIR[tur][0]; q = p.get(tur + t); c0 = _yz(ad[3]); y_, z_, tb = q if q is not None else (*c0, 0.0); Ry = don(0, 0, g('yon')) @ don(0, g('yat'), 0); eg = math.radians(g('egim')); aust = eg + math.radians(g('on') if tur == 'F' else g('arka')); pu = EKLEM[ust][1][1:]; T0 = (aust, _R2(eg) @ (pu - c[1:]), pu)
            a, Y = _bacak(tur, T0, np.array([y_, z_]) - (c[1:] if p.get('serbest') else mer[1:])); x0 = lambda k: EKLEM[k + t][1][0]
            for k, an, yp in ((ad[0], a[0], Y[0]), (ad[1], a[1], Y[1]), (ad[2], a[2], Y[2]), (ad[3], math.radians(tb), Y[3])): W[k + t] = _m4(Ry, mer) @ _m4(_rx(an), np.r_[x0(k), yp])
    return W


def matrisler(p): W = coz(p); return {k: W[k] @ _m4(None, -EKLEM[k][1]) for k in KEMIK}


# ================================================================ klipler
# Klip işlevi kasın yaptığını söyler; kuyruk `canli` içinde ivmeden ve rüzgârdan yaylı çıkar. Basan pati dünyada çivilidir.
from klip_at import yay, _ivme
YF, YH = _yz('ff'), _yz('hf'); UC = np.array([.074, -.045]); BOY = {'walk': 1.02, 'trot': 1.62, 'run': 3.30}; s_, c_ = lambda a: math.sin(a * 2 * math.pi), lambda a: math.cos(a * 2 * math.pi)
YUR = {'walk': dict(d=(.62, .62), faz=dict(HL=0, FL=.25, HR=.5, FR=.75), h=(.070, .058), kal=(50, 46), kat=(50, 32), kay=(.00, .02), iz=.72), 'trot': dict(d=(.40, .40), faz=dict(HL=0, FR=.02, HR=.5, FL=.52), h=(.100, .088), kal=(58, 52), kat=(60, 40), kay=(.01, .03), iz=.50), 'run': dict(d=(.200, .200), faz=dict(HL=0, HR=.09, FR=.46, FL=.57), h=(.165, .130), kal=(62, 56), kat=(64, 46), kay=(.03, .06), iz=.70)}
XT = {'F': EKLEM['ffR'][1][0], 'H': EKLEM['hfR'][1][0]}; _coz0 = coz; _GRUP = {'O': ('kuo', 'n1', 'n2', 'bas', 'cene', 'ku_R', 'ku_L'), 'A': ('kua', 't1', 't2', 't3')}


def coz(p):
    """Yukarıdaki çözücü + ekler (verilmezse sonuç aynıdır). civi: basan pati gövde yatsa da yerinden oynamaz, xFR…: yanal yeri · belO/belA: (burulma °, yana bükülme °) omuz ve sağrı
    omuz: sağ ve sol kürek kemiğinin yükselişi (m) · kuyD: kuyruğun üç boğumu, dünya açısı (geriye kalkma °, yana °)"""
    p = dict(p); yan = {}
    if p.get('civi') and not p.get('serbest'):
        g = lambda k: float(p.get(k, 0)); c = EKLEM['ku'][1]; mer = c + np.asarray(p.get('yer', (0, 0, 0)), float); Ry = don(0, 0, g('yon')) @ don(0, g('yat'), 0); eg = math.radians(g('egim'))
        for t in 'RL':
            for tur, ust in (('F', 'kuo'), ('H', 'kua')):
                ad = ZINCIR[tur][0]; y, z, tb = p.get(tur + t, (*_yz(ad[3]), 0)); xh, xj = EKLEM[ad[3] + t][1][0], EKLEM[ad[0] + t][1][0]; q = Ry.T @ (np.array([p.get('x' + tur + t, xh), y, z]) - mer); pu = EKLEM[ust][1][1:]
                zj = (_R2(eg) @ (pu - c[1:]) + _R2(eg + math.radians(g('on') if tur == 'F' else g('arka'))) @ (_yz(ad[0]) - pu))[1]; vx, vz, dx = q[0] - xj, q[2] - zj, xh - xj; vz1 = -math.sqrt(max(1e-6, vx * vx + vz * vz - dx * dx)); p[tur + t] = (q[1] + mer[1], zj + vz1 + mer[2], tb); yan[tur + t] = (math.atan2(vx, -vz) - math.atan2(dx, -vz1), xj, zj, tb)
    W = _coz0(p)
    if yan:
        G = _m4(Ry, mer); Gi = np.linalg.inv(G)
        for (tur, t), (aci, xj, zj, tb) in ((tuple(k), v) for k, v in yan.items()):
            ca, sa = math.cos(aci), math.sin(aci); e = np.array([xj, 0, zj]); D = G @ _m4(None, e) @ _m4(np.array([[ca, 0, -sa], [0, 1, 0], [sa, 0, ca]])) @ _m4(None, -e) @ Gi; ad = ZINCIR[tur][0]
            for k in ad: W[k + t] = D @ W[k + t]
            W[ad[3] + t] = _m4(_rx(math.radians(tb)), W[ad[3] + t][:3, 3])
    for ad, kok in (('O', 'kuo'), ('A', 'kua')):
        q = p.get('bel' + ad)
        if q is not None: k = W[kok]; D = k @ _m4(don(0, q[0], q[1])) @ np.linalg.inv(k); W.update({b: D @ W[b] for b in _GRUP[ad]})
    if p.get('omuz') is not None:
        for t, dz in zip('RL', p['omuz']): W['fs' + t] = _m4(None, (0, 0, dz)) @ W['fs' + t]
    if p.get('kuyD') is not None:
        q, ust = p['kuyD'], 'kua'
        for i, k in enumerate(('t1', 't2', 't3')): te, fi = q[2 * i], q[2 * i + 1]; r = math.radians(te + 40); W[k] = _m4(don(0, fi * math.cos(r), 0) @ don(0, 0, fi * math.sin(r)) @ don(-te, 0, 0), (W[ust] @ np.r_[EKLEM[k][1] - EKLEM[ust][1], 1])[:3]); ust = k
    return W


def _pati(p, L, d, y0, kay, h, kal, kat):
    p %= 1; z0 = .045; dn = lambda a: _R2(math.radians(a))
    if p < d: q = p / d; a = -kal * max(0, (q - .62) / .38) ** 1.5; e = np.array([y0 + L * (d / 2 - p) + kay, z0]) + UC - dn(a) @ UC; return e[0], e[1], a
    q = (p - d) / (1 - d); e0 = np.array([y0 - L * d / 2 + kay, z0]) + UC - dn(-kal) @ UC; y1 = y0 + L * d / 2 + kay; v = -L * (1 - d); y = e0[0] * (2 * q ** 3 - 3 * q * q + 1) + v * (q ** 3 - 2 * q * q + q) + y1 * (3 * q * q - 2 * q ** 3) + v * (q ** 3 - q * q); z = e0[1] + (z0 - e0[1]) * q ** 1.4 + h * math.sin(math.pi * min(1, q ** .85)) ** 1.25
    kk = math.sin(math.pi * min(1, q / .82)) ** 1.1 if q < .82 else 0; return y, z, -kal * (1 - min(1, q / .8)) ** 1.3 - kat * kk + 8 * max(0, (q - .8) / .2) * (1 - max(0, (q - .9) / .1))


def yurur(tur):
    Y, L = YUR[tur], BOY[tur]
    def f(u):
        p = {b: _pati(u - fz, L, Y['d'][i], (YF if i == 0 else YH)[0], Y['kay'][i], Y['h'][i], Y['kal'][i], Y['kat'][i]) for b, fz in Y['faz'].items() for i in ((0 if b[0] == 'F' else 1),)}; p.update({'x' + b: XT[b[0]] * Y['iz'] * (1 if b[1] == 'R' else -1) for b in Y['faz']})
        def yuk(b, m): q, d = (u - Y['faz'][b]) % 1, Y['d'][0]; return m * (.5 - .5 * c_(q / d)) if q < d else -.35 * m * math.sin(math.pi * (q - d) / (1 - d)) ** 2          # basan omuzun küreği yükselir
        if tur == 'walk':          # sinsi yürüyüş: baş alçak, sırt yılan gibi, kürekler sırayla yükselir
            n = c_(2 * (u - .11)); p.update(yer=(.013 * s_(u + .02), .006 * s_(2 * u), -.034 - .006 * c_(2 * (u - .06))), egim=-1 + 1.2 * s_(2 * u), yat=3.4 * s_(u + .03), yon=2.2 * c_(u + .02), belA=(4.0 * s_(u + .02), -6.5 * c_(u + .02)), belO=(-4.0 * s_(u - .02), 6.5 * c_(u - .04)), omuz=(yuk('FR', .028), yuk('FL', .028)), n1=-19 + 5.5 * n, n2=-9 + 2.5 * c_(2 * (u - .17)), bas=17 - 5.0 * c_(2 * (u - .19)), yanb=-4.0 * c_(u - .08), kuy=2, arka=2.2 * c_(2 * u), on=-1.2 * c_(2 * u), cene=5 + 2 * s_(2 * u))
        elif tur == 'trot':        # uzun, alçak tırıs: gövde süzülür, omurga çapraz bükülür
            n = c_(2 * (u - .205)); p.update(yer=(.004 * s_(u), .006 * s_(2 * (u - .2)), -.032 - .018 * n), egim=-1 + 1.0 * s_(2 * (u - .1)), yat=1.8 * s_(u + .1), yon=1.5 * c_(u + .05), belA=(2.6 * s_(u + .06), -3.6 * c_(u + .06)), belO=(-2.0 * s_(u + .04), 3.6 * c_(u + .03)), omuz=(yuk('FR', .018), yuk('FL', .018)), on=1.2 * n, arka=-2.6 * n, n1=-18 - 2.4 * c_(2 * (u - .25)), n2=-9 + 1.2 * c_(2 * (u - .3)), bas=17 + 1.8 * c_(2 * (u - .3)), yanb=-2 * c_(u), kuy=3, cene=12 + 4 * c_(2 * (u - .3)), kulak=10 + 5 * n)
        else:                      # koşu: iki uçuş; arka itişte omurga yay gibi açılır, ön ayaklar geçince kamburlaşıp arkayı öne getirir
            e = c_(u - .30); p.update(yer=(.006 * s_(u + .1), .035 * s_(u - .32), -.060 + .036 * c_(2 * (u - .36)) + .006 * e), egim=4.6 * c_(u - .13) - 1, yat=1.6 * s_(u - .1), yon=-1.6 * c_(u), on=8.5 * e + .5, arka=-19 * c_(u - .27) - 1, belA=(2 * s_(u + .1), 2 * s_(u + .2)), belO=(-1.5 * s_(u + .1), -2 * s_(u + .15)), omuz=(yuk('FR', .022), yuk('FL', .022)), n1=-22 - 9.0 * c_(u - .34), n2=-10 - 2.5 * c_(u - .40), bas=22 + 2.0 * c_(u - .42) - 4.0 * c_(u - .15), kuy=6 * c_(u - .55), cene=15 + 7 * c_(u - .72), kulak=34 + 8 * c_(u - .45))
        return p
    return f


class canli:
    """Klibi canlandırır: kuyruk ivme ve rüzgârla, geriden gelerek sallanır; basan pati çivilidir. hiz: gerçek m/sn; idle: tek seferlik klibin başı ve sonu bu klibin ilk karesine tam oturur"""
    N = 72
    def __init__(s, f, dur, loop, hiz=0.0, idle=None): s.f, s.dur, s.loop, s.hiz, s.idle, s.T, s.uc = f, dur, loop, hiz, idle, None, None

    def _ham(s, u): return {**{k: np.asarray(v, float) for k, v in Iz.TABAN.items()}, **{'x' + a + t: XT[a] * (1 if t == 'R' else -1) for a in 'FH' for t in 'RL'}, **s.f(u), 'civi': 1}

    def poz(s, u):
        p = s._ham(u)
        if s.idle is not None:
            if s.uc is None: h = s.idle._ham(0.0); s.uc = [{k: np.asarray(h[k], float) - np.asarray(q[k], float) for k in q if k in h and k != 'civi'} for q in (s._ham(0.0), s._ham(1.0))]
            for d_, w in zip(s.uc, (1 - float(ss(0, .16, u)), float(ss(.80, 1, u)))):
                if w > 0: p.update({k: np.asarray(p[k], float) + w * v for k, v in d_.items()})
        return p

    def _kur(s):
        n = s.N; dongu = s.loop and s.idle is None; U = np.arange(n) / (n if dongu else n - 1); dt = s.dur / (n if dongu else n - 1); tur = max(4, int(math.ceil(2.4 / s.dur))) if dongu else 1; Q = [s.poz(u) for u in U]; W = [_coz0(q) for q in Q]; A = _ivme([w['t1'][:3, 3] for w in W], dt, dongu); G = lambda k: np.array([float(q.get(k, 0)) for q in Q]); V = s.hiz
        as_ = np.clip(.88 * np.degrees(np.arctan2(np.maximum(.9 * A[:, 1], -4) + .50 * V * V, np.maximum(9.8 + .8 * A[:, 2], 4.0))), -16, 74); yan = np.degrees(np.arctan2(-1.2 * A[:, 0], 11.0)) - .5 * np.array([q['belA'][1] for q in Q]); kas, kasY, pt = G('kuy'), G('kuyY'), G('egim') + G('arka')
        F = [None] * 6; F[0], F[1] = yay(.80 * as_ + kas - .30 * pt, dt, 20, .42, tur), yay(.8 * yan + .5 * kasY, dt, 18, .40, tur); F[2], F[3] = yay(.66 * F[0] + .36 * as_ + .5 * kas, dt, 16, .34, tur), yay(.9 * F[1] + .4 * yan + .5 * kasY, dt, 14, .34, tur); F[4], F[5] = yay(.80 * F[2] + .22 * as_ + .3 * kas, dt, 13.5, .32, tur), yay(1.1 * F[3] + .2 * yan + .4 * kasY, dt, 12, .32, tur); s.T, s.d = np.stack(F, 1), dongu
        if s.idle is not None:
            for w, i in ((1 - ss(0, .45, U), 0), (ss(.45, 1, U), -1)): s.T = s.T + np.asarray(w)[:, None] * (s.idle._kuy(0.0) - s.T[i])

    def _kuy(s, u):
        if s.T is None: s._kur()
        n = s.N; f = (u % 1) * n if s.d else np.clip(u, 0, 1) * (n - 1); i = min(int(f), n - 1); j = (i + 1) % n if s.d else min(i + 1, n - 1); return s.T[i] * (1 - f + i) + s.T[j] * (f - i)

    def __call__(s, u): return {**s.poz(u), 'kuyD': s._kuy(u)}


def bekle(u): n = s_(u); return dict(yer=(.003 * s_(u + .2), 0, -.012 + .002 * n), n1=-10 + 1.5 * s_(u + .1), n2=-7 + 1.5 * s_(u + .16), bas=12 + 1.0 * n, yanb=10 * s_(u + .3), kuy=2 + 2 * n, kuyY=6 * s_(u), cene=7 + 3 * s_(3 * u), kulak=6 * max(0, s_(2 * u)))
def tehdit(u):          # baş alçak, sırt kabarık, dişler açık
    n = s_(u); return dict(yer=(.004 * s_(u), .010, -.050 + .003 * s_(3 * u)), egim=-3, n1=-30 + 1.5 * n, n2=-12, bas=36 + 1.5 * s_(3 * u), yanb=6 * s_(u), cene=17 + 5 * s_(3 * u), kulak=48, kuy=28, kuyY=5 * n, FR=(YF[0] + .030, YF[1], 0), FL=(YF[0] - .030, YF[1], 0), HR=(YH[0] - .030, YH[1], 0), HL=(YH[0] + .020, YH[1], 0))



def ulu(u):          # uluma: başını göğe diker, soluğu bitince indirir
    k = float(ss(.06, .30, u) * (1 - ss(.74, .96, u))); t = s_(5 * u) * k
    return dict(yer=(0, -.035 * k, -.012 - .020 * k), egim=6 * k, on=2 * k, arka=-5 * k, n1=-10 + 44 * k + 1.2 * t, n2=-7 + 32 * k, bas=12 - 52 * k - 1.5 * t, yanb=3 * t, cene=7 + 17 * k + 2 * t, kulak=52 * k, kuy=2 + 10 * k, kuyY=3 * t)


def kokla(u):          # koklama: burnu yerde iki yana gezinir
    k = float(ss(0, .18, u) * (1 - ss(.82, 1, u))); return dict(yer=(.006 * s_(u) * k, .015 * k, -.012 - .040 * k), egim=-4 * k, n1=-10 - 36 * k, n2=-7 - 14 * k, bas=12 + 14 * k + 2 * s_(4 * u) * k, yanb=(16 * s_(u) + 2 * s_(6 * u)) * k, cene=6, kulak=8 * k, kuy=2 + 6 * k, kuyY=8 * s_(2 * u))


def kapan(u):          # kapana kısılmış: sağ ön ayağı yerde, geri geri çeker, silkinir
    n, m = s_(u), s_(2 * u); return dict(yer=(.012 * m, -.055 - .035 * n, -.050 + .012 * m), egim=3 + 4 * n, yat=4 * m, n1=-6 + 12 * n, n2=0, bas=4 - 14 * n, yanb=18 * s_(u + .2), devr=10 * m, cene=20 + 12 * m, kulak=50, kuy=26, kuyY=12 * m, FR=(YF[0] + .035, YF[1], 0), FL=(YF[0] - .020, YF[1] + .030 * max(0, m), -8 * max(0, m)), HR=(YH[0] - .020, YH[1], 0), HL=(YH[0] + .020, YH[1], 0))


class Iz:
    TABAN = dict(yer=(0, 0, -.012), egim=0, yat=0, yon=0, on=0, arka=0, belO=(0, 0), belA=(0, 0), omuz=(0, 0), n1=-10, n2=-7, bas=12, yanb=0, devr=0, cene=7, kulak=0, kuy=2, kuyY=0, FR=(*YF, 0), FL=(*YF, 0), HR=(*YH, 0), HL=(*YH, 0))
    def __init__(s, A, **ek):
        from hareket import _pchip
        s.p, s.ek, tum = _pchip, ek, {}
        for t, p in A:
            for k, v in p.items(): tum.setdefault(k, [(0, np.atleast_1d(np.array(s.TABAN[k], float)))] if t > 0 and k not in tum else []).append((t, np.atleast_1d(np.array(v, float))))
        s.iz = {k: (np.array([a for a, _ in q]), np.array([b for _, b in q])) for k, q in tum.items()}
    def __call__(s, t): p = {k: s.p(T, Y, t) for k, (T, Y) in s.iz.items()}; return {**s.ek, **{k: (float(v[0]) if len(v) == 1 else v) for k, v in {**{k: np.atleast_1d(v) for k, v in s.TABAN.items()}, **p}.items()}}


# ısırma: arkasına çöküp gerilir (.31'de bekler), arka ayaklarıyla fırlar, havada boylu boyunca uzanır; .5'te çene kapanır, ön ayaklarına iner, kapıp silkeler, geri sıçrar
ISIR = Iz([(0, {}), (.16, dict(yer=(0, -.070, -.085), egim=-3, arka=4, n1=-20, n2=-7, bas=22, cene=9, kulak=34, kuy=6)),
    (.31, dict(yer=(0, -.150, -.150), egim=-3.5, arka=13, on=-5, n1=-14, n2=-2, bas=17, cene=20, kulak=55, kuy=38, yanb=0, devr=0, belO=(0, 0), omuz=(.016, .016), FR=(*YF, 0), FL=(*YF, 0), HR=(*YH, 0), HL=(*YH, 0))),
    (.42, dict(yer=(0, .130, .028), egim=14, on=8, arka=-14, n1=-11, n2=-3, bas=3, cene=54, kulak=60, kuy=12, devr=0, yanb=0, omuz=(0, 0), FR=(YF[0] + .24, .31, -42), FL=(YF[0] + .17, .24, -54), HR=(YH[0] + .041, YH[1] + .037, -36), HL=(YH[0] + .041, YH[1] + .037, -36))),
    (.50, dict(yer=(0, .285, .015), egim=7, on=7, arka=-19, n1=-13, n2=-5, bas=3, cene=2, devr=9, FR=(YF[0] + .38, .19, -18), FL=(YF[0] + .31, .13, -28), HR=(YH[0] + .050, YH[1] + .115, -58), HL=(YH[0] + .030, YH[1] + .095, -62))),
    (.57, dict(yer=(0, .290, -.075), egim=-6, on=-5, arka=2, n1=-25, n2=-12, bas=7, cene=3, yanb=22, devr=-20, kuy=8, belO=(0, 0), omuz=(.024, .024), FR=(YF[0] + .33, YF[1], 0), FL=(YF[0] + .25, YF[1], 0), HR=(YH[0] + .11, YH[1] + .095, -34), HL=(YH[0] + .07, YH[1] + .080, -34))),
    (.64, dict(yer=(.010, .245, -.085), egim=-5, yanb=-26, devr=22, n1=-22, arka=7, belO=(0, -6), HR=(YH[0] + .20, YH[1], 0), HL=(YH[0] + .15, YH[1], 0))), (.71, dict(yer=(-.006, .200, -.070), yanb=18, devr=-14, cene=4, n1=-19, belO=(0, 5), FR=(YF[0] + .33, YF[1], 0), FL=(YF[0] + .25, YF[1], 0))),
    (.80, dict(yer=(0, .110, -.030), egim=3, on=2, arka=2, yanb=-5, devr=0, cene=12, n1=-10, bas=8, kulak=24, belO=(0, 0), omuz=(0, 0), FR=(YF[0] + .17, YF[1] + .060, -16), FL=(YF[0] + .10, YF[1] + .075, -20), HR=(YH[0] + .20, YH[1], 0), HL=(YH[0] + .15, YH[1], 0))),
    (.89, dict(yer=(0, .035, -.028), egim=-1.5, yanb=2, n1=-13, FR=(*YF, 0), FL=(*YF, 0), HR=(YH[0] + .10, YH[1] + .045, -16), HL=(YH[0] + .06, YH[1] + .055, -20))), (.955, dict(HR=(*YH, 0), HL=(*YH, 0))), (1, Iz.TABAN)])
YARA = Iz([(0, {}), (.32, dict(yer=(.02, -.060, -.045), egim=5, yat=5, n1=6, n2=6, bas=-4, yanb=-16, cene=30, kulak=50, kuy=-10, devr=-10)), (1, Iz.TABAN)])


def dus(u):
    a = dus.A(u); w = float(ss(.20, .52, u)); yr = np.asarray(a['yer'])[1:]; SON = dict(FR=(.370, .330, -40), FL=(.300, .230, -60), HR=(-.420, .200, -40), HL=(-.300, .150, -30))
    for k in SON: q = np.array(a[k], float); q[:2] -= yr; a[k] = q * (1 - w) + np.array(SON[k], float) * w
    a['serbest'] = 1; return a


dus.A = Iz([(0, {}), (.16, dict(yer=(0, .03, -.09), egim=-9, n1=-2, n2=2, bas=-12, cene=30, kulak=40)), (.42, dict(yer=(.10, .07, -.36), egim=-7, yat=34, n1=-18, bas=8, cene=18, kuy=20)), (.66, dict(yer=(.20, .08, -.485), egim=0, yat=84, n1=-22, n2=-10, bas=14, cene=14, kulak=10)), (.78, dict(yer=(.21, .08, -.470), yat=80)), (1, dict(yer=(.21, .08, -.490), yat=88, n1=-24, n2=-12, bas=10, yanb=-4, cene=17, kuy=8, kuyY=14))])
_bk = canli(bekle, 2.4, True); _d = lambda f, n, dur, hiz=0.0: dict(f=canli(f, dur, True, hiz), n=n, dur=dur, loop=True); _t = lambda f, n, dur, loop, **q: dict(f=canli(f, dur, loop, idle=_bk), n=n, dur=dur, loop=loop, **q)
KLIP = dict(idle=dict(f=_bk, n=24, dur=2.4, loop=True), walk=_d(yurur('walk'), 32, .80, 1.27), trot=_d(yurur('trot'), 32, .52, 3.1), run=_d(yurur('run'), 32, .42, 7.9), attack=_t(ISIR, 36, .7143, True, hit=.5), hurt=_t(YARA, 14, .28, False), death=dict(f=dus, n=30, dur=1.0, loop=False), idle2=_d(tehdit, 24, 1.7),
            howl=_d(ulu, 30, 3.0), sniff=_d(kokla, 28, 3.2), trapped=_d(kapan, 20, .9))


def olc():
    R = {}
    for ad, c in KLIP.items():
        n = c['n'] * 2; ust, uz = {}, []
        for i in range(n):
            u = i / n if c['loop'] else i / (n - 1); a = c['f'](u); W = coz(a)
            for k in ('FR', 'FL', 'HR', 'HL'):
                e = ('ff' if k[0] == 'F' else 'hf') + k[1]; uc = (W[e] @ np.r_[0, UC, 1])[:3]; q = a.get(k)
                if q is not None and not a.get('serbest'): uz.append(np.linalg.norm(W[e][1:3, 3] - np.array(q[:2])))
                if ad in BOY:
                    p = (u - YUR[ad]['faz'][k]) % 1
                    if p < YUR[ad]['d'][0]: ust.setdefault((k, math.floor(u - YUR[ad]['faz'][k])), []).append((uc[1] + BOY[ad] * u, uc[2]))
        R[ad] = dict(kayma=round(1000 * max([np.ptp([y for y, _ in v]) for v in ust.values()], default=0), 1), yerden=round(1000 * max([max(abs(z) for _, z in v) for v in ust.values()], default=0), 1), uzanma=round(1000 * max(uz, default=0), 1))
    return R
