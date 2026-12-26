# Kule İttifakı — savaş atı (Ajan 10): gerçek ölçülü gövde, iskelet, bacak çözücü, yele ve kuyruk.
# Gerçek metre: cidago 1,56 m, ön +Y, yukarı +Z, atın sağı +X. Eklemler EKLEM'de; köşe ağırlıkları at_agirlik(), poz at_coz().
#
#   V, F = at_ag(vox=.0055)                     gövde ağı (önbellekli)
#   W = at_coz(dict(FR=(y, z, taban°, bilek°), …))   eklem başına 4×4 (dünya); verilmeyen her şey dinlenme pozudur
import math, os, hashlib
import numpy as np
import ag
from alan import Alan, elips, kapsul, ayna, kutu, yarim, gurultu, zincir_
from asker import don, _m4, ONB, ss, v3, birim

# ================================================================ iskelet: ad → (ebeveyn, dinlenme yeri). Yan bacaklar L/R ile çoğalır
_ORTA = {'at': (None, v3(0, 0, 1.18)), 'ato': ('at', v3(0, .20, 1.36)), 'ata': ('at', v3(0, -.32, 1.38)), 'b1': ('ato', v3(0, .46, 1.36)), 'b2': ('b1', v3(0, .74, 1.64)), 'kafa': ('b2', v3(0, 1.01, 1.90)),
         'k1': ('ata', v3(0, -.82, 1.39)), 'k2': ('k1', v3(0, -.95, 1.16)), 'k3': ('k2', v3(0, -.99, .84))}
_YAN = {'fs': ('ato', v3(.150, .36, 1.40)), 'fe': ('fs', v3(.157, .375, .985)), 'fk': ('fe', v3(.155, .410, .535)), 'ff': ('fk', v3(.155, .398, .235)), 'fh': ('ff', v3(.155, .455, .095)),
        'hh': ('ata', v3(.125, -.50, 1.24)), 'hs': ('hh', v3(.170, -.415, .965)), 'hk': ('hs', v3(.150, -.715, .575)), 'hf': ('hk', v3(.150, -.708, .235)), 'ht': ('hf', v3(.150, -.650, .095))}
# Örtünün etek kemikleri: bacak öne ve arkaya giderken örtü önünden kaçar (at_coz sürer)
_ORTU = {'oF': ('ato', v3(.22, .42, 1.12)), 'oB': ('ata', v3(.22, -.52, 1.12))}
EKLEM = dict(_ORTA)
for _t, _s in (('R', 1), ('L', -1)):
    for _k, (_u, _y) in {**_YAN, **_ORTU}.items(): EKLEM[_k + _t] = (_u + _t if _u in _YAN else _u, _y * [_s, 1, 1])
AAD = list(EKLEM); ANO = {k: i for i, k in enumerate(AAD)}


GOZ = v3(.0665, 1.182, 1.842)          # göz küresinin ortası (yarıçapı .0245)


# ================================================================ gövde biçimi
def _bas(b, a):
    """Biçimi x yönünde a oranında yassıltır"""
    f, lo, hi = b
    def g(x, y, z): return f(x / a, y, z) * min(1.0, a) ** .5
    return g, np.array([lo[0] * a, lo[1], lo[2]]), np.array([hi[0] * a, hi[1], hi[2]])


def _don(rx): return don(rx, 0, 0)
cift = lambda a, b, r0, r1=None: ayna(kapsul(a, b, r0, r1))


def toynak(y0, x0=.155):
    """Öne eğik kesik koni; altı düz"""
    def f(x, y, z):
        t = np.clip(z / .088, 0, 1); r = .077 - .019 * t; cy = y0 + .012 - .030 * t; q = np.sqrt((x - x0) ** 2 + ((y - cy) * np.where(y > cy, .90, 1.12)) ** 2) - r
        return np.maximum(np.maximum(q * .93, z - .088), .001 - z)
    return f, np.array([x0 - .09, y0 - .10, -.01]), np.array([x0 + .09, y0 + .11, .10])


def govde(A, bacak=True, bas=True):
    """At gövdesi. bacak/bas kapalıyken yalnız sırt ve sağrı (örtünün üstüne serildiği biçim)"""
    E = lambda c, r, d=None: A.ekle(elips(c, r, d), .05)
    A.ekle(elips((0, .27, 1.165), (.235, .30, .350))); E((0, -.08, 1.150), (.292, .43, .312)); E((0, -.42, 1.235), (.262, .32, .262)); E((0, -.62, 1.330), (.225, .27, .195))
    A.ekle(zincir_([(0, y, z) for y, z in ((.38, 1.512), (.24, 1.492), (.08, 1.452), (-.10, 1.438), (-.30, 1.455), (-.52, 1.482), (-.70, 1.455))], [.040, .048, .058, .064, .066, .066, .060]), .055)                      # cidago ve omurga
    A.ekle(ayna(elips((.128, -.60, 1.275), (.128, .255, .225))), .05); A.ekle(ayna(elips((.158, -.645, 1.090), (.098, .185, .270), _don(-8))), .05); A.ekle(ayna(elips((.115, -.760, 1.160), (.082, .092, .225), _don(6))), .05); A.ekle(cift((.130, -.735, 1.080), (.152, -.665, .800), .078, .050), .05)
    A.ekle(ayna(elips((.140, .400, 1.225), (.092, .165, .275), _don(-20))), .05); A.ekle(ayna(elips((.178, .265, 1.085), (.070, .125, .135))), .035)                 # kürek ve üst kol
    A.ekle(elips((0, .520, 1.115), (.175, .120, .195)), .05); A.ekle(ayna(elips((.078, .580, 1.075), (.082, .068, .130))), .03); A.ekle(ayna(elips((.150, .545, 1.150), (.058, .058, .085))), .035)
    if bacak:
        # ön bacak: ön kol, bilek, incik ve kiriş, topuk, bukağılık
        A.ekle(cift((.158, .368, .975), (.155, .405, .585), .0900, .0520), .04); A.ekle(ayna(elips((.166, .425, .870), (.046, .048, .130))), .025); A.ekle(ayna(elips((.168, .275, .985), (.040, .050, .060))), .03)
        A.ekle(ayna(elips((.155, .414, .540), (.0510, .0480, .0640))), .02); A.ekle(cift((.155, .372, .555), (.155, .372, .505), .0230, .0190), .015); A.ekle(cift((.155, .408, .500), (.155, .402, .255), .0365, .0335), .018); A.ekle(cift((.155, .368, .500), (.155, .366, .255), .0185, .0180), .012)
        A.ekle(ayna(elips((.155, .396, .235), (.0430, .0470, .0450))), .015); A.ekle(cift((.155, .405, .215), (.155, .452, .105), .0360, .0400), .018); A.ekle(ayna(toynak(.470)), .006)
        # arka bacak: diz kapağı, baldır, topuk eklemi (ayak bileği), incik
        A.ekle(ayna(elips((.182, -.420, .985), (.062, .080, .100))), .04); A.ekle(cift((.172, -.490, .950), (.152, -.690, .620), .0980, .0510), .045); A.ekle(ayna(elips((.170, -.600, .840), (.052, .075, .130), _don(-28))), .03)
        A.ekle(cift((.150, -.700, .800), (.150, -.772, .655), .0200, .0190), .02); A.ekle(ayna(elips((.150, -.708, .580), (.0450, .0560, .0720))), .02); A.ekle(cift((.150, -.772, .655), (.150, -.742, .520), .0230, .0215), .018)
        A.ekle(cift((.150, -.712, .530), (.150, -.706, .255), .0385, .0345), .018); A.ekle(cift((.150, -.748, .500), (.150, -.742, .255), .0185, .0185), .012); A.ekle(ayna(elips((.150, -.710, .235), (.0445, .0485, .0460))), .015)
        A.ekle(cift((.150, -.700, .215), (.150, -.652, .105), .0370, .0405), .018); A.ekle(ayna(toynak(-.638, .150)), .006); A.ekle(cift((.155, .352, .225), (.155, .372, .150), .0200, .0140), .02); A.ekle(cift((.150, -.754, .225), (.150, -.736, .145), .0210, .0140), .02)
    if bas:
        N = [(0, .44, 1.235), (0, .655, 1.480), (0, .835, 1.695), (0, .965, 1.840)]; R = (.290, .225, .165, .128)
        for i in range(3): A.ekle(_bas(kapsul(N[i], N[i + 1], R[i], R[i + 1]), (.60, .56, .58)[i]), .045)
        for a, b, r0, r1 in (((0, .32, 1.525), (0, .50, 1.655), .040, .036), ((0, .50, 1.655), (0, .715, 1.830), .036, .032), ((0, .715, 1.830), (0, .890, 1.945), .032, .030), ((0, .890, 1.945), (0, 1.020, 1.975), .030, .034)): A.ekle(kapsul(a, b, r0, r1), .035)
        A.ekle(cift((.066, .990, 1.850), (.088, .560, 1.330), .030, .046), .030)                      # boyun kası
        A.ekle(elips((0, 1.085, 1.900), (.078, .100, .092)), .035)
        H = [(0, 1.110, 1.835), (0, 1.235, 1.705), (0, 1.345, 1.580), (0, 1.415, 1.510)]; R = (.122, .104, .082, .070)
        for i in range(3): A.ekle(_bas(kapsul(H[i], H[i + 1], R[i], R[i + 1]), (.64, .60, .62)[i]), .025)
        A.ekle(ayna(elips((.044, 1.095, 1.745), (.030, .088, .098), _don(-10))), .022); A.ekle(kapsul((0, 1.165, 1.868), (0, 1.440, 1.572), .034, .026), .035); A.ekle(elips((0, 1.430, 1.512), (.047, .052, .062)), .03); A.ekle(elips((0, 1.388, 1.452), (.030, .036, .026)), .016)
        A.ekle(ayna(elips((.068, 1.170, 1.868), (.020, .040, .015), _don(-35))), .014); A.ekle(ayna(elips(GOZ, (.0285, .0300, .0285))), .012); A.ekle(cift((.066, 1.180, 1.775), (.050, 1.290, 1.655), .0105, .0070), .014)
        A.ekle(ayna(elips((.034, 1.462, 1.535), (.014, .021, .030), _don(30))), .016); A.cikar(cift((.049, 1.477, 1.533), (.030, 1.455, 1.550), .0095, .0060), .005); A.cikar(cift((.060, 1.380, 1.492), (.044, 1.452, 1.462), .0024, .0020), .004)
        A.cikar(ayna(elips(GOZ + v3(.026, .003, -.001), (.0200, .0225, .0125), _don(-30))), .003)                      # göz yuvası
        # kulak: içi oyuk yaprak, uçları hafif içe dönük
        for a, b, r0, r1 in (((.050, 1.030, 1.965), (.062, 1.038, 2.045), .021, .024), ((.062, 1.038, 2.045), (.050, 1.050, 2.135), .024, .004)): A.ekle(cift(a, b, r0, r1), .012)
        A.cikar(cift((.062, 1.062, 2.000), (.055, 1.068, 2.110), .0150, .0020), .004)
        A.ekle(kapsul((0, -.790, 1.420), (0, -.900, 1.270), .046, .030), .03)                      # kuyruk sokumu
    return A


def kaslar(x, y, z):
    """Kas ayrımları: kürek önü, dirsek arkası, sağrı çizgisi, kaburga, boyun damarı, baldır (m; eksi = oyuk)"""
    X = np.abs(x); h = 0 * x
    def oluk(p0, p1, en, der):
        d = np.array(p1) - p0; t = np.clip(((y - p0[0]) * d[0] + (z - p0[1]) * d[1]) / (d @ d), 0, 1); q = np.hypot(y - p0[0] - t * d[0], z - p0[1] - t * d[1]); return -der * np.exp(-(q / en) ** 2) * ss(0, .18, t) * ss(1, .82, t)
    yan = ss(.05, .11, X); g = gurultu(x, y, z, 6, 11, 3) * .0030 + gurultu(x, y, z, 17, 12, 2) * .0009
    h = h + yan * (oluk((.50, 1.42), (.545, 1.02), .030, .007) + oluk((.10, 1.33), (.235, .98), .030, .0065) + oluk((.33, 1.38), (.27, 1.14), .024, .003) + oluk((-.80, 1.36), (-.70, .98), .026, .006) + oluk((-.36, 1.36), (-.50, 1.06), .032, .005) + oluk((-.60, 1.10), (-.60, .80), .020, .004))
    h = h + ss(.03, .06, X) * oluk((1.03, 1.70), (.62, 1.22), .016, .009) + ss(.03, .06, X) * oluk((.90, 1.86), (.44, 1.50), .020, .005)
    kab = ss(.10, -.02, y) * ss(-.42, -.28, y) * ss(1.36, 1.22, z) * ss(.88, .98, z) * ss(.15, .22, X); h = h + kab * .0011 * np.sin(y * 105 + z * 16)
    dm = ss(1.10, 1.22, y) * ss(.035, .055, X); h = h + dm * .0022 * np.exp(-((np.abs(gurultu(x, y, z, 13, 21, 2))) / .035) ** 2) + yan * ss(1.02, .80, z) * .0014 * np.exp(-(gurultu(x, y, z, 11, 22, 2) / .04) ** 2)          # damarlar
    return h + g * ss(.10, .30, z)


_K = hashlib.md5(open(os.path.abspath(__file__), encoding='utf-8').read().split('# === yele')[0].encode()).hexdigest()[:10]


def at_ag(vox=.0055):
    os.makedirs(ONB, exist_ok=True); yol = os.path.join(ONB, f'at_{_K}_{vox}.npz')
    if os.path.exists(yol): z = np.load(yol); return z['V'], z['F']
    A = govde(Alan((-.36, -1.00, -.01), (.36, 1.56, 2.18), vox)); A.kabart(kaslar); V, F = A.ag(1); np.savez(yol, V=V, F=F.astype(np.int32)); return V, F


def sirt_alani(vox=.012):
    """Örtünün ve eyerin oturduğu biçim: bacaksız, boyunsuz gövde"""
    return govde(Alan((-.45, -1.05, .60), (.45, .80, 1.75), vox), False, False)


# ================================================================ deri ağırlığı
def at_agirlik(V):
    W = np.zeros((len(V), len(AAD)), np.float32); x, y, z = V.T; X = np.abs(x); sag = x > 0
    # gövde ekseni
    on, ar = ss(-.10, .30, y), ss(-.12, -.42, y); n0 = v3(0, .46, 1.36); nd = birim(v3(0, .68, .73)); u = (V - n0) @ nd; hu = (V - v3(0, 1.01, 1.90)) @ birim(v3(0, .66, -.20))
    a1, a2 = ss(-.02, .22, u) * ss(.30, .52, y + .25 * (z - 1.3)), ss(.28, .50, u); a3 = ss(-.075, .055, hu) * ss(1.45, 1.55, z + .35 * (y - 1.0))
    kuy = ss(-.80, -.90, y) * ss(1.16, 1.26, z); g = 1 - on - ar
    for k, w in (('at', g), ('ato', on * (1 - a1)), ('b1', on * a1 * (1 - a2)), ('b2', on * a1 * a2 * (1 - a3)), ('kafa', on * a1 * a2 * a3), ('ata', ar * (1 - kuy)), ('k1', ar * kuy)): W[:, ANO[k]] = np.maximum(w, 0)
    # ön bacak: dirsek altı bütünüyle bacağın, kürek bölgesi kısmen
    f = ss(1.02, .90, z) * ss(.10, .20, y) * ss(.68, .62, y); kr = (1 - f) * .72 * ss(1.0, .55, np.sqrt(((X - .17) / .13) ** 2 + ((y - .37) / .24) ** 2 + ((z - 1.17) / .32) ** 2)) * ss(.03, .10, X)
    e, k, b, h = ss(.99, .90, z + .25 * (y - .375)), ss(.585, .485, z), ss(.255, .205, z), ss(.115, .075, z)
    FW = {'fs': kr + f * (1 - e), 'fe': f * e * (1 - k), 'fk': f * k * (1 - b), 'ff': f * k * b * (1 - h), 'fh': f * k * b * h}
    # arka bacak: baldır ekseni eğiktir, sınırlar eksene dik ölçülür
    c = v3(0, -.60, 1.10); ro = np.sqrt(((X - .16) / .17) ** 2 + ((y + .60) / .30) ** 2 + ((z - 1.06) / .33) ** 2); q = ss(1.0, .62, ro) * ss(.02, .09, X); alt = ss(.98, .84, z) * ss(-.22, -.34, y); q = np.maximum(q, alt)
    sd = birim(v3(0, -.30, -.39)); t = (V - v3(0, -.415, .965)) @ sd; s1 = ss(-.02, .15, t) * ss(-.30, -.36, y + .2 * (z - 1)); s2 = ss(.645, .520, z + .3 * (y + .715)); s3, s4 = ss(.255, .205, z), ss(.115, .075, z)
    HW = {'hh': q * (1 - s1), 'hs': q * s1 * (1 - s2), 'hk': q * s1 * s2 * (1 - s3), 'hf': q * s1 * s2 * s3 * (1 - s4), 'ht': q * s1 * s2 * s3 * s4}
    W *= (1 - np.clip(kr + f, 0, 1) - np.clip(q, 0, 1)).clip(0)[:, None]
    for T in (FW, HW):
        for k_, w in T.items(): W[sag, ANO[k_ + 'R']] += w[sag]; W[~sag, ANO[k_ + 'L']] += w[~sag]
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)


# ================================================================ poz çözücü
# Bacak zinciri: açılar tek bükülme payına (f) bağlıdır; uzaklık tutana dek f aranır, sonra bütün bacak hedefe döndürülür. Dizler yalnız kendi yönünde bükülür.
ZINCIR = {'F': (('fs', 'fe', 'fk', 'ff'), np.radians([-16, 46, -104])), 'H': (('hh', 'hs', 'hk', 'hf'), np.radians([34, -62, 58]))}
_R2 = lambda a: np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])          # (y, z) düzleminde +x çevresinde dönüş
_yz = lambda k: EKLEM[k + 'R'][1][1:]


KAYMA = .11                                                 # kürek kemiğinin gövde üstünde en çok kayması (m)
def _bacak(tur, T0, hedef, ek=0.0):
    """tur: 'F' ön, 'H' arka. T0: ilk eklemin bağlı olduğu dönüşüm (y,z: R2, yer). hedef: topuk ekleminin (y, z) yeri. Dönen: üç kemiğin dünya açısı ve eklem yerleri"""
    ad, KA = ZINCIR[tur]; P = [_yz(k) for k in ad]; S = [P[i + 1] - P[i] for i in range(3)]; kok = T0[1] + _R2(T0[0]) @ (P[0] - T0[2]); D = hedef - kok; d = np.linalg.norm(D)
    def ucu(f): a = np.cumsum(KA * f); return sum(_R2(a[i]) @ S[i] for i in range(3)), a
    lo, hi = _ACIK[tur], 1.35; uz = lambda f: np.linalg.norm(ucu(f)[0])
    if d >= uz(lo): f = lo; kok = kok + D / d * min(d - uz(lo), KAYMA); D = hedef - kok          # kürek (ve kalça) uzanışla birlikte kayar
    else:
        for _ in range(34): m = (lo + hi) / 2; lo, hi = (m, hi) if uz(m) > d else (lo, m)
        f = (lo + hi) / 2
    u, a = ucu(f); r = math.atan2(D[1], D[0]) - math.atan2(u[1], u[0]); r = (r + math.pi) % (2 * math.pi) - math.pi; a = a + r; Y = [kok]
    for i in range(3): Y.append(Y[-1] + _R2(a[i]) @ S[i])
    return a, Y


def _acik(tur):
    """Bacağın en uzun olduğu bükülme payı (0 = dinlenme): bundan ötesi dizi ters yöne kırardı"""
    ad, KA = ZINCIR[tur]; P = [_yz(k) for k in ad]; S = [P[i + 1] - P[i] for i in range(3)]; F = np.linspace(-.6, .1, 141); L = [np.linalg.norm(sum(_R2(a) @ q for a, q in zip(np.cumsum(KA * f), S))) for f in F]; return float(F[int(np.argmax(L))])


_ACIK = {t: _acik(t) for t in ZINCIR}
_rx = lambda a: np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])


def at_coz(p):
    """p: yer (x, y, z kayması), egim (gövde °: + baş yukarı), yat (yana °), yon (°), on/arka (omurga °), b1, b2, kafa (°: + yukarı), yanb (boyun yana °), kuy (kuyruk °), kuyY (yana)
    FR, FL, HR, HL: (y, z, taban °, bukağılık °) toynak merkezinin yeri — askıda da aynı ölçü. Verilmeyen bacak dinlenmededir. serbest=1: bacaklar gövdeyle taşınır (düşüş)"""
    g = lambda k, d=0.0: float(p.get(k, d)); W = {}; yer = np.asarray(p.get('yer', (0, 0, 0)), float); R0 = don(0, 0, g('yon')) @ don(g('egim'), g('yat'), 0); c = EKLEM['at'][1]
    W['at'] = _m4(R0, c + yer)
    def cocuk(k, R): u = EKLEM[k][0]; W[k] = W[u] @ _m4(R, EKLEM[k][1] - EKLEM[u][1])
    cocuk('ato', don(g('on'), 0, 0)); cocuk('ata', don(g('arka'), 0, 0)); cocuk('b1', don(g('b1'), 0, g('yanb') * .5)); cocuk('b2', don(g('b2'), 0, g('yanb') * .5)); cocuk('kafa', don(g('kafa'), 0, g('yanb') * .3))
    kq, ky = g('kuy'), g('kuyY'); cocuk('k1', don(-kq, 0, ky * .4)); cocuk('k2', don(-kq * .6, ky * .3, 0)); cocuk('k3', don(-kq * .5, ky * .5, 0))
    serbest = p.get('serbest'); ters = np.linalg.inv(_m4(R0, c + yer) @ _m4(None, -c)) if not serbest else None
    for t, sg in (('R', 1), ('L', -1)):
        for tur, ust in (('F', 'ato'), ('H', 'ata')):
            ad = ZINCIR[tur][0]; uc = {'F': 'fh', 'H': 'ht'}[tur]; q = p.get(tur + t); c0 = _yz(uc); U = W[ust]
            y_, z_, tb, bk = q if q is not None else (c0[0], c0[1], 0.0, 0.0)
            # bacak gövdenin düzleminde çözülür: hedef önce gövdenin eğimsiz çerçevesine alınır (yatış ve yön gövdeyle taşınır)
            Ry = don(0, 0, g('yon')) @ don(0, g('yat') if not serbest else g('yat'), 0); egim = math.radians(g('egim')); mer = c + yer
            aust = egim + math.radians(g('on') if tur == 'F' else g('arka')); pu = EKLEM[ust][1][1:]; ku = mer[1:] * 0 + (_R2(egim) @ (pu - c[1:])); T0 = (aust, ku, pu)          # gövde merkezine göre
            hd = np.array([y_, z_]) - (mer[1:] if not serbest else c[1:]); bkr = math.radians(bk); topuk = hd - _R2(bkr) @ (c0 - _yz(ad[3]))
            a, Y = _bacak(tur, T0, topuk); x0 = lambda k: EKLEM[k + t][1][0]
            Q = [(ad[0], a[0], Y[0]), (ad[1], a[1], Y[1]), (ad[2], a[2], Y[2]), (ad[3], bkr, Y[3]), (uc, math.radians(tb), Y[3] + _R2(bkr) @ (c0 - _yz(ad[3])))]
            for k, an, yp in Q: W[k + t] = _m4(Ry, mer) @ _m4(_rx(an), np.r_[x0(k), yp])
            # örtü eteği: diz ya da bilek nereye giderse bir bölümü oraya savrulur
            diz = Y[2][0] - (_yz(ad[2])[0] - c[1]); ok = 'o' + ('F' if tur == 'F' else 'B') + t; aci = math.degrees(math.atan2(diz, .58)) * (.62 if diz * (1 if tur == 'F' else -1) > 0 else .38); cocuk(ok, don(aci, 0, 0))
    return W


def at_S(W): return {k: W[k] @ _m4(None, -EKLEM[k][1]) for k in AAD}          # deri matrisleri


# === yele, kuyruk
def egri(P, alt=8):
    """Noktalardan geçen yumuşak eğri (ag._egri dönel yüzey içindir: eksi x'i sıfırlar)"""
    P = np.asarray(P, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); t = np.linspace(0, 1, alt, endpoint=False)[:, None]; C = []
    for i in range(1, len(Q) - 2): a, b, c, d = Q[i - 1:i + 3]; C.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(C + [P[-1:]])


def tutam(nokta, en, kalin, yuz, kivrim=0.0, tohum=0, nu=10, nv=26):
    """Uca doğru incelen, telleri kabartılı kıl tutamı. nokta: eksen noktaları, yuz: geniş yüzün baktığı yön → V, F, uv"""
    P = egri(nokta, 8); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; s = np.linspace(0, L[-1], nv); C = np.stack([np.interp(s, L, P[:, i]) for i in range(3)], 1); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    r = np.random.default_rng(tohum); fz = r.random(4) * 6.28; B = np.cross(T, np.asarray(yuz, float)); B /= np.linalg.norm(B, axis=1)[:, None] + 1e-9; N = np.cross(B, T); V, U = [], []
    for i, t in enumerate(np.linspace(0, 1, nv)):
        w = en * (.55 + .75 * min(1, t * 4)) * (1 - t ** 2.6) ** .75 + .0012; h = kalin * (1 - .75 * t) + .0006
        for a in np.linspace(0, 2 * math.pi, 2 * nu, endpoint=False):
            u = math.cos(a); tel = .22 * math.sin(u * 17 + fz[0] + t * 3) + .14 * math.sin(u * 31 + fz[1] - t * 5); q = C[i] + B[i] * (u * w + kivrim * math.sin(t * 7 + fz[2]) * t) + N[i] * (math.copysign(abs(math.sin(a)) ** .6, math.sin(a)) * h * (1 + tel) * (1 - .55 * u * u) + kivrim * .6 * math.cos(t * 6 + fz[3]) * t); V.append(q); U.append((u * w + 3 * (math.sin(a) < 0), t * L[-1]))
    n = 2 * nu; F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(nv - 1) for j in range(n)]; F += [tuple(range(n))[::-1], tuple((nv - 1) * n + j for j in range(n))]
    return np.array(V), F, np.array(U)


TEPE = np.array([(.32, 1.560), (.50, 1.690), (.715, 1.862), (.890, 1.975), (1.000, 2.010)])          # yelenin çıktığı sırt çizgisi (y, z)


def _yarim_en(V):
    """Boynun yarım genişliği (y, z) → m: yele boynun üstüne serilsin, içine girmesin"""
    g = .02; m = (V[:, 1] > .1) & (V[:, 2] > 1.0) & (np.abs(V[:, 0]) < .3); iy, iz = ((V[m, 1] - .1) / g).astype(int), ((V[m, 2] - 1.0) / g).astype(int); T = np.zeros((80, 64)); np.maximum.at(T, (np.minimum(iy, 79), np.minimum(iz, 63)), np.abs(V[m, 0]))
    return lambda y, z: float(T[int(np.clip((y - .1) / g, 0, 79)), int(np.clip((z - 1.0) / g, 0, 63))])


def yele(tohum=3, sira=26, boy=.34, yan_=-1):
    """Bir yana düşen yele + alın perçemi → [(V, F, uv, ağırlık noktası)]"""
    r = np.random.default_rng(tohum); C = egri(TEPE, 12); L = np.r_[0, np.cumsum(np.hypot(*np.diff(C, axis=0).T))]; O = []; en = _yarim_en(at_ag()[0])
    for kat in range(2):
        for i in range(sira if kat else sira - 4):
            s = (i + .5) / (sira if kat else sira - 4); q = s * L[-1]; y, z = np.interp(q, L, C[:, 0]), np.interp(q, L, C[:, 1]); b = boy * (.80 + .35 * math.sin(math.pi * min(1, s * 1.1))) * r.uniform(.90, 1.10) * (1 if kat else .86); yan = yan_ if kat or r.random() < .80 else -yan_; w = r.uniform(-.012, .012); n = [(0, y, z - .012), (yan * .030, y + .006, z + .012)]
            for t in (.22, .48, .74, 1.0): zz = z - b * t; yy = y + .012 * math.sin(t * 3) + w * t * 1.5; n.append((yan * (max(en(yy, zz), en(yy, zz + .03), .035) + .008 + .004 * kat + .010 * t * r.random()), yy, zz))
            O.append((*tutam(n, .047 if kat else .054, .0085, (yan, 0, .25), .004, tohum * 50 + i + 90 * kat), np.array([yan * .06, y, z - .05])))
    for i in range(5):
        w = (i - 2) * .017; n = [(w * .6, 1.030, 1.990), (w, 1.085, 2.020), (w * 1.3, 1.150, 1.975), (w * 1.5, 1.200 + r.uniform(-.01, .01), 1.900 + r.uniform(-.02, .02)), (w * 1.7, 1.245, 1.815 + r.uniform(-.03, .03))]; O.append((*tutam(n, .015, .0060, (0, .7, .7), .004, tohum * 50 + 40 + i), np.array([0, 1.12, 1.92])))
    return O


def kuyruk(tohum=5, n=15):
    r = np.random.default_rng(tohum); O = []
    for i in range(n):
        a = i / n * 2 * math.pi + r.uniform(-.2, .2); c, s = math.cos(a), math.sin(a); u = .80 + .20 * r.random(); q = i % 3
        O.append((*tutam([(c * .020, -.800 - .02 * q + s * .012, 1.425 - .03 * q), (c * .034, -.905 + s * .030, 1.320), (c * .060, -.985 + s * .052, 1.100), (c * .066, -1.005 + s * .062, .860), (c * .050, -.985 + s * .055, .640 * u), (c * .024, -.960 + s * .030, .430 * u)], .040, .0110, (c, s - .15, 0), .010, tohum * 70 + i, nv=34), None))
    return O


def kuyruk_agirlik(V):
    W = np.zeros((len(V), len(AAD)), np.float32); z = V[:, 2]; a, b = ss(1.30, 1.05, z), ss(.98, .70, z); W[:, ANO['k1']] = 1 - a; W[:, ANO['k2']] = a * (1 - b); W[:, ANO['k3']] = a * b; return W


# ================================================================ don (renk): köşe rengi. Oyunda birim başına boyanır (taban doru); yele ve ayak uçları koyu kalır
def don_rengi(V, taban=(.150, .062, .026)):
    x, y, z = V.T; X = np.abs(x); C = np.repeat(np.array(taban)[None], len(V), 0); g = gurultu(x, y, z, 5, 31, 4); b = gurultu(x, y, z, 22, 32, 2)
    C *= (1 + .22 * g + .10 * b)[:, None]; C *= (1 + .34 * ss(1.05, .86, z) * ss(-.45, -.1, y) * ss(.42, .2, y) - .20 * ss(1.38, 1.52, z))[:, None]          # karın açık, sırt koyu
    ko = np.maximum(ss(.62, .40, z + .05 * g), .85 * ss(1.40, 1.47, y)); ko = np.maximum(ko, ss(2.06, 2.13, z) * .8); C = C * (1 - .88 * ko)[:, None] + np.array([.016, .012, .010]) * (.88 * ko)[:, None]
    ak = np.exp(-((X / (.017 + .012 * ss(1.82, 1.88, z))) ** 2)) * ss(1.17, 1.13, y - .9 * (1.80 - z)) * ss(1.46, 1.56, z) * ss(1.10, 1.14, y); ak = np.clip(ak * 1.6, 0, 1) * ss(1.95, 1.90, z); C = C * (1 - ak)[:, None] + np.array([.62, .57, .50]) * ak[:, None]          # akıtma
    sek = ((x > 0) & (y < 0)) | ((x < 0) & (y < 0)); s_ = sek * ss(.235, .205, z + .02 * b) * ss(.092, .10, z); C = C * (1 - s_)[:, None] + np.array([.36, .32, .27]) * s_[:, None]          # arka sekiler
    t = ss(.094, .086, z); C = C * (1 - t)[:, None] + (np.array([.055, .042, .032]) * (1 + .5 * gurultu(x * 6, y * 6, z * .6, 12, 33, 2))[:, None]) * t[:, None]          # toynak
    et = ss(.004, -.004, np.hypot(np.maximum(0, np.abs(y - 1.470) - .010), z - 1.540) - .012) * ss(.028, .036, X); return np.clip(C * (1 - .7 * et)[:, None], 0, 1)


def don_payi(V):
    """1: birimin don rengini alır · 0: olduğu gibi (koyu uçlar, akıtma, seki, toynak)"""
    x, y, z = V.T; X = np.abs(x); g = gurultu(x, y, z, 5, 31, 4); ko = np.maximum(ss(.62, .40, z + .05 * g), .85 * ss(1.40, 1.47, y))
    ak = np.exp(-((X / (.017 + .012 * ss(1.82, 1.88, z))) ** 2)) * ss(1.17, 1.13, y - .9 * (1.80 - z)) * ss(1.46, 1.56, z) * ss(1.10, 1.14, y); return np.clip(1 - ko, 0, 1) * (1 - np.clip(ak * 1.6, 0, 1) * ss(1.95, 1.90, z))
