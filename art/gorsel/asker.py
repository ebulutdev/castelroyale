# Kule İttifakı — yeni asker (Ajan 6 önizlemesi): iskelet, ters kinematik, deri ağırlığı, üç yapı, giyim yuvaları.
# Gerçek metre (1,75 m boy, 7,5 baş), ön +Y, askerin sağı +X. Oyuna aktarırken 1/1,75 ölçeklenir. Eski eklem adlarının hepsi korunur.
#
#   A = Asker('a1', kol, yuz='usta', yapi='orta', giysi='kilicli', takim='kirmizi', vox=.003)
#   A.poz(DURUS['hazir'])                    pozu uygula (kare=… verilirse anahtar yazar)
#   karis(DURUS['a'], DURUS['b'], .4)        iki poz arası
import bpy, math, os, json, hashlib, tempfile
import numpy as np
from mathutils import Matrix, Vector
import ag, malzeme as M, asker_bas as B
from alan import yay, Alan, elips, kapsul, zincir_, kutu, yarim, ayna, gurultu

VARLIK = os.environ.get('KI_VARLIK', os.path.join(tempfile.gettempdir(), 'kule_varlik'))          # büyük geçici dosyalar: OneDrive dışında
ONB = os.path.join(VARLIK, 'onbellek')
v3 = lambda *a: np.array(a, float)
birim = lambda v: np.asarray(v, float) / (np.linalg.norm(v) + 1e-12)
ss = lambda a, b, t: (lambda u: u * u * (3 - 2 * u))(np.clip((t - a) / (b - a), 0, 1))

# ================================================================ iskelet
OMUZ, KD, ND = v3(.176, -.008, 1.386), birim((.643, -.02, -.766)), birim((.62, .10, -.78))          # omuz, üst kol yönü, ön kol yönü
DIRSEK = OMUZ + .283 * KD; BILEK = DIRSEK + .252 * ND
EL_A, EL_F = ND, birim(v3(0, 1, 0) - ND * ND[1]); EL_M = np.cross(EL_F, EL_A) * -1; EL_M = EL_M if EL_M[0] < 0 else -EL_M      # el çerçevesi: kol boyunca, başparmak yönü, avuç içi
KABZA = BILEK + EL_A * .100 + EL_M * .027
EGIK = math.radians(20); EL_G = EL_F * math.cos(EGIK) + EL_A * math.sin(EGIK)          # silah ekseni: başparmak yönünden parmak ucuna 20° yatık
_SAG = {'cl': ('spine2', v3(.022, -.005, 1.392)), 'omz': ('cl', OMUZ), 'sh': ('cl', OMUZ), 'el': ('sh', DIRSEK), 'tw': ('el', (DIRSEK + BILEK) / 2), 'wr': ('tw', BILEK), 'esya': ('wr', KABZA),
        'kalkan': ('el', DIRSEK * .45 + BILEK * .55), 'hip': ('pelvis', v3(.092, 0, .920)), 'kn': ('hip', v3(.100, .008, .505)), 'an': ('kn', v3(.108, -.010, .085)), 'toe': ('an', v3(.116, .105, .030))}
EK = {'root': (None, v3(0, 0, 0)), 'pelvis': ('root', v3(0, 0, .945)), 'spine': ('pelvis', v3(0, -.005, 1.030)), 'spine2': ('spine', v3(0, -.010, 1.200)), 'cape': ('spine2', v3(0, -.120, 1.400)),
      'neck': ('spine2', v3(0, -.018, 1.455)), 'head': ('neck', v3(0, -.004, 1.520)), 'migfer': ('head', v3(0, 0, 1.690))}
for _t, _s in (('R', 1), ('L', -1)):
    for _k, (_u, _y) in _SAG.items(): EK[_k + _t] = (_u + _t if _u in _SAG else _u, _y * [_s, 1, 1])
AD = list(EK); NO = {k: i for i, k in enumerate(AD)}


def don(rx=0, ry=0, rz=0):
    x, y, z = (math.radians(a) for a in (rx, ry, rz)); cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


def _m4(R=None, t=None):
    m = np.eye(4)
    if R is not None: m[:3, :3] = R
    if t is not None: m[:3, 3] = t
    return m


def _cer(d, n): d = birim(d); n = birim(n - d * (n @ d)); return np.stack([d, n, np.cross(d, n)], 1)


def _eksen(e, a):
    e = birim(e); c, s = math.cos(a), math.sin(a); K = np.array([[0, -e[2], e[1]], [e[2], 0, -e[0]], [-e[1], e[0], 0]]); return np.eye(3) + s * K + (1 - c) * K @ K


def _bur(R, e):
    """R'nin e ekseni çevresindeki burulma açısı (rad, −π..π)"""
    a = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]); t = 2 * math.atan2(float(a @ e) / 2, (1 + np.trace(R)) / 2 + 1e-9); return (t + math.pi) % (2 * math.pi) - math.pi


def _aci(R):
    """R → (eksen, açı)"""
    t = math.acos(float(np.clip((np.trace(R) - 1) / 2, -1, 1))); a = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]); return (birim(a) if np.linalg.norm(a) > 1e-6 else v3(1, 0, 0)), t


def _tut(R2, f1, a1, G0, a0, N0):
    """Silah f1'e bakarken elin en doğal dönüşü: silah ekseni çevresindeki serbest açı, bilek ve ön kol en az zorlanacak biçimde seçilir"""
    en, sec = 1e9, None
    def dene(q):
        R = _eksen(f1, q) @ _cer(f1, a1) @ _cer(G0, a0).T; X = R2.T @ R; b = _bur(X, N0); w = _aci(_eksen(N0, -b) @ X)[1]; return (math.degrees(w) / 38) ** 4 + (math.degrees(b) / 72) ** 4 + .25 * (1 - math.cos(q)), R
    for q in np.linspace(-math.pi, math.pi, 49)[:-1]:
        c, _ = dene(q)
        if c < en: en, sec = c, q
    h = math.pi / 24
    for _ in range(18):          # altın bölme yerine yarılama: sürekli ve pürüzsüz sonuç
        for q in (sec - h, sec + h):
            c, _ = dene(q)
            if c < en: en, sec = c, q
        h *= .62
    return dene(sec)[1]


BILEK_SINIR, ONKOL_SINIR, KOPRU = 48, 85, 24          # derece: bilek bükülmesi, ön kol dönmesi, köprücük yükselmesi


def _ik(a, hedef, l1, l2, kutup):
    D = hedef - a; d = np.clip(np.linalg.norm(D), abs(l1 - l2) + .01, l1 + l2 - .0015); u = birim(D); w = kutup - u * (kutup @ u); w = birim(w if np.linalg.norm(w) > 1e-4 else v3(0, 0, -1))
    c = np.clip((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1); b = a + u * l1 * c + w * l1 * math.sqrt(1 - c * c); return b, a + u * d


def coz(p):
    """Poz sözlüğü → eklem başına 4×4 (dünya). Açılar derece, dünya eksenli; el ve ayak hedefleri askerin kendi çerçevesinde (m)."""
    g = lambda k, d=(0, 0, 0): np.asarray(p.get(k, d), float); K = _m4(don(0, 0, float(p.get('yon', 0))), g('yer')); Rk = K[:3, :3]; W = {'root': K}
    W['pelvis'] = K @ _m4(don(*g('pelvis')), EK['pelvis'][1] + g('kalca'))
    def cocuk(k, ust=None): u = EK[k][0]; W[k] = W[u] @ _m4(don(*g(k)), EK[k][1] - EK[u][1])
    for k in ('spine', 'spine2', 'cape', 'neck', 'head', 'migfer'): cocuk(k)
    dun = lambda v: (K @ np.r_[v, 1])[:3]
    for t, s in (('R', 1), ('L', -1)):
        ay = v3(s, 1, 1); cocuk('cl' + t)
        if 'cl' + t not in p:          # kol kalkınca köprücük de kalkar, öne uzanınca öne gelir: omuz yerinden çıkmış gibi durmaz
            q = np.linalg.inv(W['spine2']) @ np.r_[dun(g('el' + t, EK['wr' + t][1])), 1]; q = q[:3] - (OMUZ - EK['spine2'][1]) * ay; uz = np.linalg.norm(q) + 1e-6
            yk, oy = float(np.clip((q[2] / uz + .35) / 1.35, 0, 1)), float(np.clip(q[1] / uz, -.4, 1)) * min(1, uz / .5); W['cl' + t] = W['spine2'] @ _m4(don(0, -s * KOPRU * yk, s * 13 * oy), EK['cl' + t][1] - EK['spine2'][1])
        sh = (W['cl' + t] @ np.r_[EK['sh' + t][1] - EK['cl' + t][1], 1])[:3]; D0, N0 = KD * ay, ND * ay
        h = dun(g('el' + t, EK['wr' + t][1])); b, h = _ik(sh, h, .283, .252, Rk @ g('dirsek' + t, (s * .55, -.6, -.6))); d1, d2 = birim(b - sh), birim(h - b); n = np.cross(d1, d2); n0 = np.cross(D0, v3(0, 1, 0)); n = n if np.linalg.norm(n) > 1e-3 else Rk @ n0
        R1, R2 = _cer(d1, n) @ _cer(D0, n0).T, _cer(d2, n) @ _cer(N0, n0).T; W['sh' + t], W['el' + t] = _m4(R1, sh), _m4(R2, b)
        a0, f0 = EL_A * ay, EL_F * ay
        if 'silah' + t in p:
            f1 = birim(Rk @ g('silah' + t)); a1 = d2 if 'avuc' + t not in p else Rk @ g('avuc' + t); a1 = a1 - f1 * (a1 @ f1); a1 = a1 if np.linalg.norm(a1) > .05 else R2 @ a0; Rh = _tut(R2, f1, a1, EL_G * ay, a0, N0)
        else: Rh = R2 @ don(*g('wr' + t))
        Rr = R2.T @ Rh; aci = _bur(Rr, N0); yan = _eksen(N0, -aci) @ Rr; e, b_ = _aci(yan); aci = float(np.clip(aci, -math.radians(ONKOL_SINIR), math.radians(ONKOL_SINIR))); Rh = R2 @ _eksen(N0, aci) @ _eksen(e, min(b_, math.radians(BILEK_SINIR)))
        Rc = W['cl' + t][:3, :3]; q = Rc.T @ R1; ub = _bur(q, D0); W['omz' + t] = _m4(Rc @ q @ _eksen(D0, -.75 * ub), sh)          # omuz başı burulmanın dörtte birini alır, kalanı üst kola yayılır
        W['tw' + t] = _m4(R2 @ _eksen(N0, aci * .55), b + R2 @ (EK['tw' + t][1] - EK['el' + t][1])); W['wr' + t] = _m4(Rh, h); W['esya' + t] = W['wr' + t] @ _m4(don(*g('esya' + t)), EK['esya' + t][1] - EK['wr' + t][1])
        d2_ = d2; W['kalkan' + t] = W['el' + t] @ _m4(None, EK['kalkan' + t][1] - EK['el' + t][1])
        if 'kalkan' in p and t == 'L': W['kalkanL'][:3, :3] = _cer((lambda q: q - d2_ * (q @ d2_))(Rk @ np.asarray(p['kalkan'][:3], float)), Rk @ np.asarray(p['kalkan'][3:], float)) @ _cer(-EL_M * ay, f0).T
        hp = (W['pelvis'] @ np.r_[EK['hip' + t][1] - EK['pelvis'][1], 1])[:3]; an0, kn0, hp0 = (EK[k + t][1] for k in ('an', 'kn', 'hip')); tb = g('taban' + t); Rf = Rk @ don(0, 0, tb[1]) @ don(tb[0], 0, 0)
        l1, l2 = np.linalg.norm(kn0 - hp0), np.linalg.norm(an0 - kn0); h = dun(g('ayak' + t, an0)); b, h = _ik(hp, h, l1, l2, Rk @ g('diz' + t, don(0, 0, tb[1]) @ v3(s * .12, 1, 0)))
        d1, d2 = birim(b - hp), birim(h - b); D0, D1 = birim(kn0 - hp0), birim(an0 - kn0); n = np.cross(d1, d2); n0 = np.cross(D0, v3(0, -1, 0)); n = n if np.linalg.norm(n) > 1e-3 else Rk @ n0
        W['hip' + t], W['kn' + t], W['an' + t] = _m4(_cer(d1, n) @ _cer(D0, n0).T, hp), _m4(_cer(d2, n) @ _cer(D1, n0).T, b), _m4(Rf, h); W['toe' + t] = W['an' + t] @ _m4(don(float(p.get('toe' + t, 0)), 0, 0), EK['toe' + t][1] - an0)
    for k, m in p.get('ezme', {}).items(): W[k] = np.asarray(m, float)                       # kopan baş, düşen silah: dünya matrisi elle
    if 'head' in p.get('ezme', {}) and 'migfer' not in p['ezme']: W['migfer'] = W['head'] @ _m4(None, EK['migfer'][1] - EK['head'][1])
    return W


def karis(a, b, t):
    """İki poz arası; eksik anahtar dinlenme değerinden okunur"""
    c = {}
    for k in {**a, **b}:
        if k in ('ezme',): c[k] = (a if t < .5 else b).get(k, {}); continue
        ek = EK[k.replace('el', 'wr').replace('ayak', 'an')][1] if k[:-1] in ('el', 'ayak') else 0
        x, y = (np.asarray(q.get(k, (b if q is a else a)[k] if k[:-1] in ('dirsek', 'diz', 'silah', 'avuc') else ek), float) for q in (a, b)); c[k] = x * (1 - t) + y * t
    return c


# ================================================================ deri ağırlığı
def agirlik(V, etek=0.0, kemik=None):
    W = np.zeros((len(V), len(AD)), np.float32)
    if kemik: W[:, NO[kemik]] = 1; return W
    x, y, z = V.T; a1, a2, a3, a4 = ss(.97, 1.09, z), ss(1.12, 1.27, z), ss(1.430, 1.475, z), ss(1.487, 1.535, z)
    for k, w in (('pelvis', 1 - a1), ('spine', a1 * (1 - a2)), ('spine2', a2 * (1 - a3)), ('neck', a3 * (1 - a4)), ('head', a4)): W[:, NO[k]] = w
    h = etek * ss(.99, .70, z) if etek else ss(.965, .845, z); W *= (1 - h)[:, None]; gen = .085 if etek else .012 + .05 * ss(.80, .92, z); sag = ss(-gen, gen, x)
    kn = 0 * z if etek else ss(.565, .450, z); an = 0 * z if etek else ss(.125, .075, z); tp = ss(.070, .125, y) * an
    for t, q in (('R', sag), ('L', 1 - sag)):
        for k, w in (('hip', 1 - kn), ('kn', kn * (1 - an)), ('an', an * (1 - tp)), ('toe', tp)): W[:, NO[k + t]] += h * q * w
    for t, s in (('R', 1), ('L', -1)):
        P = V * [s, 1, 1]; u = (P - OMUZ) @ KD; d = np.minimum(np.linalg.norm(P - OMUZ - np.clip(u, 0, .283)[:, None] * KD, axis=1), np.linalg.norm(P - DIRSEK - np.clip((P - DIRSEK) @ ND, 0, .42)[:, None] * ND, axis=1))
        ust = ss(1.330, 1.400, z); m = ss(-.060, .080, u) * ss(.120 + .035 * ust, .078, d) * ss(.142 - .062 * ust, .192 - .042 * ust, P[:, 0]); c = ss(.045, .135, P[:, 0]) * ss(1.29, 1.385, z) * (1 - m) * .55 * (P[:, 0] > 0); W *= (1 - m - c)[:, None]; W[:, NO['cl' + t]] += c
        ge = .054 + .014 * np.clip((P[:, 1] - DIRSEK[1]) / .045, -1, 1); q_ = (P - DIRSEK) @ ND; e, f, g = ss(0, 1, (q_ + ge) / (2 * ge)), ss(-.075, .075, (P - (DIRSEK + BILEK) / 2) @ ND), ss(-.034, .022, (P - BILEK) @ ND)
        o_ = 1 - ss(.015, .200, u)
        for k, w in (('omz', (1 - e) * o_), ('sh', (1 - e) * (1 - o_)), ('el', e * (1 - f)), ('tw', e * f * (1 - g)), ('wr', e * f * g)): W[:, NO[k + t]] += m * w
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)


# ================================================================ beden
YAPI = {'ince': dict(en=.925, kas=.86, gobek=0, boy=.975), 'orta': dict(en=1.0, kas=1.0, gobek=0, boy=1.0), 'iri': dict(en=1.09, kas=1.17, gobek=.026, boy=1.035)}
cift = lambda a, b, r0, r1=None: ayna(kapsul(a, b, r0, r1))


def govde(A, y, e=0.0, kol=None, bol=0.0, bacak=None, boyun=True):
    """Gövde hacmini A'ya ekler. e: kumaş payı (m), kol: kol boyu (0–.535 m) ya da None, bol: kol bolluğu, bacak: alt sınır z ya da None"""
    n, k, gb = y['en'], y['kas'], y['gobek']; E = lambda c, r: elips(c, np.array(r) + e)
    A.ekle(E((0, .004, 1.275), (.150 * n, .106 * (.5 + .5 * k), .165))); A.ekle(kapsul((-.118 * n, -.012, 1.374), (.118 * n, -.012, 1.374), .054 * (.6 + .4 * k) + e), .05)
    A.ekle(ayna(E((.068 * n, .072, 1.315), (.068, .036 * k, .052))), .035); A.ekle(ayna(E((.108 * n, -.042, 1.255), (.050 * k, .066, .120))), .035)
    A.ekle(E((0, .002 + gb * .8, 1.080), (.126 * n + gb * .7, .092 + gb, .130)), .05); A.ekle(E((0, -.005, .955), (.150 * n, .102 + gb * .4, .100)), .05); A.ekle(ayna(E((.068, -.058, .910), (.072, .062, .075))), .035)
    A.ekle(cift((.040, -.030, 1.466), (.140, -.018, 1.398), .032 * k + e, .029 * k + e), .035)
    if boyun: A.ekle(kapsul((0, -.012, 1.400), (0, -.012, 1.500), .062 * (.7 + .3 * k) + e, .0535 + e), .022)
    if kol is not None:
        A.ekle(ayna(elips(OMUZ + .048 * KD, v3(.044 * k, .050 * k, .068) + e, _cer(KD, v3(0, 1, 0))[:, [1, 2, 0]])), .03); b = OMUZ + min(kol, .283) * KD; A.ekle(cift(OMUZ, b, .0420 * k + e + bol * .5, (.0475 - .0085 * min(kol, .283) / .283) * k + e + bol), .025)
        if kol > .20: A.ekle(ayna(elips(OMUZ + .150 * KD + v3(0, .012, 0), v3(.040, .044, .075) * [k, k, 1] + e, _cer(KD, v3(0, 1, 0))[:, [1, 2, 0]])), .02)
        if kol > .283:
            A.ekle(ayna(elips(DIRSEK + v3(0, -.016, 0), v3(.020, .018, .024) + e + bol * .5)), .018); c = kol - .283; A.ekle(cift(DIRSEK, DIRSEK + min(c, .085) * ND, .0385 * k + e + bol, .0425 * k + e + bol), .02)
            if c > .085: A.ekle(cift(DIRSEK + .085 * ND, DIRSEK + c * ND, .0425 * k + e + bol, (.0425 - .0135 * (c - .085) / .167) * (.4 + .6 * k) + e + bol * .8), .02)
    if bacak is not None:
        A.ekle(cift((.090, -.004, .890), (.100, .004, .505), .082 * (.5 + .5 * k) + e, .0545 + e), .035); A.ekle(ayna(E((.100, .030, .730), (.056 * k, .050, .130))), .03); A.ekle(ayna(E((.100, .028, .510), (.040, .036, .042))), .02)
        if bacak < .45: A.ekle(cift((.100, .002, .505), (.103, -.016, .375), .0500 + e, .0545 * k + e), .025); A.ekle(cift((.103, -.016, .375), (.108, -.010, .090), .0545 * k + e, .0355 + e), .025)
    return A


def etek(z0, z1, r0, r1, kivrim=.012, n=9, tohum=0, yirt=0.0):
    """Kıvrımlı etek hacmi: z0'da r0=(x, y), z1'de r1"""
    q = np.random.default_rng(tohum).random(6) * 6.28
    def f(x, y, z):
        t = np.clip((z0 - z) / (z0 - z1), 0, 1.1); a = np.arctan2(x, y); k = np.sin(n * a + q[0] + 1.1 * np.sin(2 * a + q[1]) + t * .6) + .5 * np.sin((2 * n - 3) * a + q[2] + .9 * np.sin(3 * a + q[3])); g = t ** .8
        rx, ry = r0[0] + (r1[0] - r0[0]) * g, r0[1] + (r1[1] - r0[1]) * g; s = np.sqrt((x / rx) ** 2 + (y / ry) ** 2)
        return np.maximum((s - 1) * np.minimum(rx, ry) - kivrim * t ** .7 * k, z - z0 - .02)
    m = max(r1[0], r0[0]) + kivrim * 2; return f, v3(-m, -m, z1 - .03), v3(m, m, z0 + .02)


def _kolda(x, y, z):
    """Kol çevresi koordinatları: (boyuna m, dik 1, dik 2, koldalık 0..1)"""
    X = np.abs(x); u = (X - OMUZ[0]) * KD[0] + (y - OMUZ[1]) * KD[1] + (z - OMUZ[2]) * KD[2]; w = (X - OMUZ[0]) * -KD[2] + (z - OMUZ[2]) * KD[0]; return u, w, y, ss(-.03, .05, u) * ss(.17, .12, np.hypot(w, y - .02 * ss(.28, .5, u)))


def kirisik(guc, tohum, sik=1.0, bel=1.04):
    """Giysi kıvrımları: kolda halka, gövdede çapraz sarkma, belde büzgü"""
    def f(x, y, z):
        u, w, q, m = _kolda(x, y, z); n1 = gurultu(u * 34 * sik, w * 9, q * 9, 1, tohum, 2); n2 = gurultu(x * 11 + z * 5, y * 11, z * 17 * sik, 1, tohum + 1, 2); a = np.arctan2(x, y); bz = np.exp(-((z - bel) / .055) ** 2)
        sirt = lambda n: 1 - np.abs(n) * 2
        return guc * (m * sirt(n1) * (.55 + .8 * np.exp(-((u - .285) / .06) ** 2)) + (1 - m) * (sirt(n2) * .75 + bz * np.sin(26 * a + 3 * n2) * .8))
    return f


def uv_gov(V, F):
    """Metre UV, yüz köşesi başına: gövde silindirik, kol ve omuz kendi ekseni çevresinde. Bir yüzün köşeleri hep aynı izdüşümü okur."""
    x, y, z = V.T; X = np.abs(x); n0 = (X - DIRSEK[0]) * ND[0] + (y - DIRSEK[1]) * ND[1] + (z - DIRSEK[2]) * ND[2]; u, w, q, m = _kolda(x, y, z); c = V[F].mean(1); cu, cw, cq, cm = _kolda(*c.T); cX = np.abs(c[:, 0])
    N = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12
    kol = (cm > .5) & (np.hypot(cw, cq - .02 * ss(.28, .5, cu)) < .098) & (cu > -.01); ust = ~kol & (N[:, 2] > .62) & (c[:, 2] > 1.25)
    r = np.interp(z, [.55, .95, 1.05, 1.3], [.20, .150, .130, .150]); T = np.stack([np.arctan2(x, y) * r, z], 1); K_ = np.stack([np.arctan2(q, w) * .058 + 3 * np.sign(x), np.where(u > .283, n0 + .283, u)], 1); U_ = np.stack([x + 7, y], 1)
    L = np.where(kol[:, None, None], K_[F], np.where(ust[:, None, None], U_[F], T[F])); d = L[:, :, 0].max(1) - L[:, :, 0].min(1) > .15; per = np.where(kol, .058 * 2 * math.pi, r[F].mean(1) * 2 * math.pi)          # dikişten geçen yüz: turu tamamla
    L[:, :, 0] += np.where(d[:, None] & (L[:, :, 0] < L[:, :, 0].mean(1)[:, None]), per[:, None], 0); return L.reshape(-1, 2).astype(np.float32)


def kule(x, z, s=1.0):
    """Kule arması: (altın, koyu) maskeleri; merkez 0, yaklaşık .20 m boy × s"""
    x, z = np.abs(x) / s, z / s; g = (x < .042 + .010 * np.clip((-.05 - z) / .05, 0, 1)) & (z > -.100) & (z < .045); m = (x < .060) & (z > .038) & (z < .070); d = (z >= .066) & (z < .094) & ((x < .013) | ((x > .034) & (x < .060)))
    k = (x < .015) & (z > -.100) & (z < -.055) | (np.hypot(x, z + .055) < .015); o = (x < .0055) & (z > -.005) & (z < .030); return (g | m | d) & ~(k | o), k | o



def ornekle(f, *C, e=.0012):
    """Keskin maskeyi (0/1 dönen f) köşe çevresinde dokuz noktada sınar → düzgün kenarlı pay. İlk iki koordinat gezilir."""
    a, b = C[:2]; return np.mean([np.asarray(f(a + i * e, b + j * e, *C[2:]), float) for i in (-1, 0, 1) for j in (-1, 0, 1)], 0)


TAKIM = {'kirmizi': (.235, .018, .014), 'mavi': (.020, .055, .175), 'yesil': (.030, .095, .035), 'sari': (.36, .21, .030)}; ALTIN = v3(.50, .32, .085)


# ================================================================ asker
_ORTAK = ((-.60, -.27, .47), (.60, .27, 1.52))


class Asker:
    def __init__(s, ad, kol, yuz='usta', yapi='orta', giysi='kilicli', takim='kirmizi', vox=.003, kan=0.0, islak=0.0, tohum=0, kalkan=True, migfer=True, el=('kapali', 'kapali'), sac=True, bas_vox=.0014, kopuk=False, hafif=False):
        s.ad, s.kol, s.y, s.yapi, s.vox, s.N, s.t, s.mk = ad, kol, YAPI[yapi], yapi, vox, {}, tohum, dict(kan=kan, islak=islak); s.renk = np.array(TAKIM[takim]); s.kal = max(.0040, 2.1 * vox); s._hm = {}; s.gevset, s.yay_tur = (0, 36) if hafif else (14, 0); s._iskelet(); s.S = {k: np.eye(4) for k in AD}
        s._bas(yuz, sac, bas_vox, kopuk)
        if giysi == 'ic': s.gomlek(); s.pantolon(); s.eller('ten', yuz, el); s.ayak_ciplak(yuz)
        else:
            s.pantolon(renk=(.085, .066, .050)); s.kapitone(); s.zincir(); s.ustluk(); s.kemer(); s.cizme(); s.kolluk(); s.eller('deri', yuz, el); s.kin()
            s._hm.clear()
            if migfer: s.migfer()
            s.kilic()
            if kalkan: s.kalkan()

    # --- kaydet / yükle: kurulan asker .blend olarak saklanır, sahneler saniyede yükler
    def kaydet(s, yol):
        os.makedirs(os.path.dirname(yol), exist_ok=True); s.arm['ki'] = json.dumps(dict(ad=s.ad, y=s.y, yapi=s.yapi, N={k: o.name for k, o in s.N.items()})); bpy.data.libraries.write(yol, {s.kol, s.arm, *s.kol.objects}, compress=False); return yol

    def birlestir(s):
        """Bütün ağ parçaları tek nesne olur (saç ve sakal ayrı kalır)"""
        L = [o for o in s.kol.objects if o.type == 'MESH']; b = tek_ag(L, s.ad + '_tek', s.kol, s.arm)
        for o in L: bpy.data.objects.remove(o)
        s.N = {k: o for k, o in s.N.items() if k in ('bas_sac', 'bas_kas', 'bas_kirpik', 'bas_sakal')}; s.N['tek'] = b; return b

    @classmethod
    def yukle(cls, yol, ad, kol):
        with bpy.data.libraries.load(yol, link=False) as (a, b): b.objects = list(a.objects)
        ob = [o for o in b.objects if o]; arm = next(o for o in ob if o.type == 'ARMATURE'); q = json.loads(arm['ki']); s = object.__new__(cls); s.ad, s.y, s.yapi, s.kol, s.arm = ad, q['y'], q['yapi'], kol, arm
        for o in ob: kol.objects.link(o)
        ters = {o.name.split('.')[0]: o for o in ob}; s.N = {k: ters.get(n.split('.')[0]) if n not in {o.name for o in ob} else next(o for o in ob if o.name == n) for k, n in q['N'].items()}; s.L = {k: np.array(arm.data.bones[k].matrix_local) for k in AD}
        for b_ in arm.pose.bones: b_.rotation_mode = 'QUATERNION'
        s.uyluk_incelt(); bpy.context.view_layer.update(); return s

    def uyluk_incelt(s, oran=.42):
        """Etek altında görünmeyen uyluğu inceltir: uzun adımda bacak eteği delip dışarı çıkmasın"""
        if 'ustluk' not in s.N and 'tek' not in s.N: return
        o = s.N.get('tek') or s.N.get('pantolon'); me = o.data
        if me.get('uyluk'): return
        n = len(me.vertices); P = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); m = np.ones(n, bool)
        if 'tek' in s.N:          # pantolon: 'yun' malzemeli ve bileğe kadar inen parça
            k = len(me.polygons); mi = np.empty(k, np.int32); me.polygons.foreach_get('material_index', mi); bas_ = np.empty(k, np.int32); me.polygons.foreach_get('loop_start', bas_); L = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', L); pm = np.repeat(mi, np.diff(np.r_[bas_, len(L)])); sec = None
            for i, x in enumerate(me.materials):
                if x and '_yun' in x.name and (pm == i).any():
                    v = np.unique(L[pm == i])
                    if P[v, 2].min() < .25: sec = v
            if sec is None or not any('_boya' in x.name for x in me.materials if x): return
            m[:] = False; m[sec] = True
        z = P[:, 2]; g = ss(.60, .72, z) * m; u = np.clip((z - .505) / .415, 0, 1.1); cx = np.sign(P[:, 0]) * (.100 - .008 * u); cy = .008 * (1 - u); f = 1 - (1 - oran) * g
        P[:, 0] = cx + (P[:, 0] - cx) * f; P[:, 1] = cy + (P[:, 1] - cy) * f; me.vertices.foreach_set('co', P.ravel()); me['uyluk'] = 1; me.update()

    # --- altyapı
    def _iskelet(s):
        d = bpy.data.armatures.new(s.ad + '_iskelet'); s.arm = bpy.data.objects.new(s.ad + '_iskelet', d); s.kol.objects.link(s.arm); bpy.context.view_layer.objects.active = s.arm; bpy.ops.object.mode_set(mode='EDIT')
        for k, (u, y) in EK.items():
            b = d.edit_bones.new(k); b.head = y; b.tail = y + v3(0, 0, .05); b.use_connect = False
            if u: b.parent = d.edit_bones[u]
        bpy.ops.object.mode_set(mode='OBJECT'); s.L = {k: np.array(d.bones[k].matrix_local) for k in AD}; s.arm.hide_render = True
        for b in s.arm.pose.bones: b.rotation_mode = 'QUATERNION'

    def poz(s, p, kare=None):
        W = coz(p) if 'root' not in p else p; b = float(s.y['boy']); O = np.diag([b, b, b, 1]); s.W = W; s.S = {k: W[k] @ _m4(None, -EK[k][1]) for k in AD}; s.arm.scale = (b, b, b)
        for k, (u, _) in EK.items():
            m = np.linalg.inv(s.L[k]) @ (np.linalg.inv(s.S[u]) if u else np.eye(4)) @ s.S[k] @ s.L[k]; q = s.arm.pose.bones[k]; loc, r, _s = Matrix(m).decompose()
            if kare is not None and kare != getattr(s, '_ilk', None) and q.rotation_quaternion.dot(r) < 0: r.negate()
            q.location, q.rotation_quaternion = loc, r
            if kare is not None: q.keyframe_insert('location', frame=kare); q.keyframe_insert('rotation_quaternion', frame=kare)
        return s

    def bagla(s, o, W, yum=0):
        """Köşe ağırlıkları (64 basamak) + iskelet değiştiricisi"""
        o.parent = s.arm; W = np.where(W < .012, 0, W); W = W / W.sum(1, keepdims=True); q = np.rint(W * 64).astype(np.int32)
        for i in np.nonzero(q.any(0))[0]:
            g = o.vertex_groups.new(name=AD[i]); c = q[:, i]; sr = np.argsort(c, kind='stable'); dg, ilk = np.unique(c[sr], return_index=True)
            for v, a, b in zip(dg, ilk, list(ilk[1:]) + [len(c)]):
                if v: g.add(sr[a:b].tolist(), v / 64, 'REPLACE')
        m = o.modifiers.new('iskelet', 'ARMATURE'); m.object = s.arm; m.use_deform_preserve_volume = True
        if o.modifiers[0].type != 'ARMATURE': o.modifiers.move(len(o.modifiers) - 1, 0)
        if yum: c = o.modifiers.new('gevset', 'CORRECTIVE_SMOOTH'); c.factor, c.iterations, c.smooth_type, c.use_only_smooth = .5, yum, 'LENGTH_WEIGHTED', False
        return o

    def tak(s, ad, o, kemik):
        """Katı parça: köşeler dinlenme çerçevesine taşınır, tek kemiğe bağlanır"""
        o.name = f'{s.ad}_{ad}'; bpy.context.view_layer.update(); o.data.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0: o.data.flip_normals()
        o.matrix_world = Matrix(); s.N[ad] = o; return s.bagla(o, agirlik(np.zeros((len(o.data.vertices), 3)), kemik=kemik))

    def alan(s, ad, kur, duz=1, **ek):
        """Alanı kur ya da önbellekten oku → V, F"""
        os.makedirs(ONB, exist_ok=True); h = hashlib.md5(repr((ad, s.yapi, s.vox, s.t % 4, ek, _KAYNAK)).encode()).hexdigest()[:12]; yol = os.path.join(ONB, f'{ad}_{h}.npz')
        if os.path.exists(yol):
            try: z = np.load(yol); return z['V'], z['F']
            except Exception: pass
        V, F = kur().ag(duz); np.savez(yol, V=V, F=F.astype(np.int32)); return V, F

    def parca(s, ad, V, F, W, mat, uv=None, renk=None, ozn=None, **ayar):
        o = ag.koy(f'{s.ad}_{ad}', V, F.tolist(), s.kol)
        if ozn is not None: o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[ozn, np.ones(len(ozn))].astype(np.float32).ravel()); ayar['renk_ozn'] = 'boya'
        if uv is not None and len(uv) == len(o.data.loops) and len(uv) != len(V): o.data.uv_layers.new(name='metre').data.foreach_set('uv', uv.ravel()); uv = None
        M.giydir(o, mat, renk=renk, uv=uv, tohum=s.t, **{**s.mk, **ayar}); s.N[ad] = o; return s.bagla(o, yay(W, F, s.yay_tur) if s.yay_tur and ad in ('zincir', 'kapitone', 'ustluk', 'gomlek') else W, int(s.gevset * {'zincir': 3, 'kapitone': 1.6, 'ustluk': 1, 'gomlek': 1.6}.get(ad, 0) * (.004 / s.vox) ** 1.5))

    def etek_ag(s, V): return _birles(agirlik(V), agirlik(V, .82), ss(1.0, .93, V[:, 2]))

    # --- iç katman
    def gomlek(s):
        def kur():
            lo, hi = (-.60, -.21, .70), (.60, .22, 1.50); A = Alan(lo, hi, s.vox); govde(A, s.y, .007, kol=.510, bol=.008); n = s.y['en']; A.ekle(etek(1.04, .70, (.138 * n + s.y['gobek'], .108 + s.y['gobek']), (.215 * n, .175), .011, 8, s.t + 1), .03); A.kabart(kirisik(.0050, 11 + s.t)); A.d = np.minimum(A.d, s._pan_ham(lo, hi).d - .0055)
            ic = A.kopya().sis(-s.kal); ic.ekle(kapsul((0, -.010, 1.41), (0, -.016, 1.56), .0600)); ic.cikar(kapsul((0, .05, 1.36), (0, .16, 1.36), .0), 0); A.kes(yarim((0, 0, .765), (0, 0, 1))); A.cikar(kapsul((0, -.014, 1.478), (0, -.030, 1.60), .0700)); A.cikar(kapsul((0, .070, 1.45), (0, .125, 1.355), .016, .0045)); return A.kabuk(ic)
        V, F = s.alan('gomlek', kur); s.parca('gomlek', V, F, s.etek_ag(V), 'yun', uv_gov(V, F), renk=(.46, .41, .32), kir=.35, asinma=.1)

    def _pan_ham(s, lo=(-.27, -.20, .06), hi=(.27, .20, 1.06)):
        A = Alan(lo, hi, s.vox); govde(A, s.y, .009, bacak=.06, boyun=False)
        def kv(x, y, z): n = gurultu(x * 12, y * 12, z * 30, 1, 31 + s.t, 2); return .0052 * (1 - 2 * np.abs(n)) * (.45 + .9 * np.exp(-((z - .50) / .06) ** 2) + 1.1 * ss(.24, .12, z))
        A.kabart(kv)
        if hi[2] > 1.1: A.d[:, :, np.searchsorted(A.ek[2], 1.03):] = .08          # bel üstü gömleğe karışmasın
        return A

    def pantolon(s, renk=(.115, .080, .052)):
        def kur():
            A = s._pan_ham(); ic = A.kopya().sis(-s.kal); A.kes(yarim((0, 0, .115), (0, 0, 1))); A.kes(yarim((0, 0, 1.045), (0, 0, -1))); return A.kabuk(ic)
        V, F = s.alan('pantolon', kur); x, y, z = V.T; s.parca('pantolon', V, F, agirlik(V), 'yun', np.c_[np.arctan2(np.abs(x) - .1, y) * .065, z], renk=renk, kir=.4, asinma=.15)

    # --- zırh katmanları
    def _kap_ham(s):
        if 'kap' in s._hm: return s._hm['kap']
        A = Alan(*_ORTAK, s.vox); n = s.y['en']; govde(A, s.y, .0115, kol=.515, bol=.0035); A.ekle(etek(1.03, .47, (.146 * n + s.y['gobek'], .116 + s.y['gobek']), (.215 * n, .178), .006, 9, 5), .03)
        def dil(x, y, z):
            u, w, q, m = _kolda(x, y, z); a = np.where(m > .5, np.arctan2(q, w) * .055 / .021, np.arctan2(x, y) * np.interp(z, [.5, 1.0, 1.3], [.19, .14, .155]) / .026); d = np.abs(np.sin(a * math.pi)); n0 = (np.abs(x) - DIRSEK[0]) * ND[0] + (y - DIRSEK[1]) * ND[1] + (z - DIRSEK[2]) * ND[2]; sk = m * ss(.040, .070, n0); ic_ = np.exp(-((u - .285) / .050) ** 2) * m; return (.0060 - .0026 * m - .0024 * sk) * d ** .55 - .0035 + .0020 * gurultu(x, y, z, 34, 7, 2) * (1 - sk) - .0075 * sk + (m * .0022 + ic_ * .0034) * (1 - 2 * np.abs(gurultu(u * 42, w * 5, q * 5, 1, 9, 2))) * (1 - sk)
        s._hm['kap'] = A.kabart(dil); return A

    def kapitone(s):
        def kur():
            A = s._kap_ham().kopya(); A.ekle(kapsul((0, -.013, 1.43), (0, -.013, 1.496), .0675, .0655), .010); A.kabart(lambda x, y, z: .0030 * np.abs(np.sin(np.arctan2(x, y + .013) * 11)) * ss(1.445, 1.455, z)); ic = A.kopya().sis(-max(.0085, s.kal)); ic.ekle(kapsul((0, -.013, 1.42), (0, -.013, 1.56), .0575))
            A.kes(yarim((0, 0, .525), (0, 0, 1))); A.kes(yarim((0, -.013, 1.468), (0, .16, -1)), .004); A.cikar(kutu((0, .10, 1.50), (.0022, .06, .045))); A.cikar(kutu((0, .2, .60), (.004, .2, .13))); A.cikar(kutu((0, -.2, .60), (.004, .2, .13))); return A.kabuk(ic)
        V, F = s.alan('kapitone', kur); s.parca('kapitone', V, F, s.etek_ag(V), 'yun', uv_gov(V, F), renk=(.30, .235, .150), kir=.45, asinma=.35)

    def _zin_ham(s):
        if 'zin' in s._hm: return s._hm['zin']
        K_ = s._kap_ham().kirp((-.38, -.27, .53), (.38, .27, 1.50)); A = K_.kopya(); A.d[:] = .08; n = s.y['en']; govde(A, s.y, .0225, kol=.150, bol=.012, boyun=False); A.ekle(etek(1.03, .53, (.156 * n + s.y['gobek'], .126 + s.y['gobek']), (.222 * n, .186), .009, 8, 3), .03); A.kabart(kirisik(.0040, 21 + s.t, .8))
        A.d = np.minimum(A.d, K_.d - .0045); s._hm['zin'] = A; return A

    def zincir(s):
        def kur():
            A = s._zin_ham().kopya(); A.kabart(lambda x, y, z: -.0110 * ss(1.02, .95, z) * ss(.60, .67, z)); ic = A.kopya().sis(-s.kal); A.kes(yarim((0, 0, .572), (0, 0, 1))); A.cikar(ayna(_ote(OMUZ + KD * .165, KD))); A.cikar(elips((0, -.010, 1.475), (.078, .078, .060))); A.cikar(kutu((0, .2, .62), (.0045, .2, .11))); A.cikar(kutu((0, -.2, .62), (.0045, .2, .11))); return A.kabuk(ic)
        V, F = s.alan('zincir', kur); s.parca('zincir', V, F, s.etek_ag(V), 'zincir', uv_gov(V, F), kir=.35, asinma=.3)

    def _ustluk_alani(s):
        if 'ust' in s._hm: return s._hm['ust']
        Z_ = s._zin_ham().kirp((-.31, -.27, .57), (.31, .27, 1.50)); A = Z_.kopya(); A.d[:] = .08; n = s.y['en']; govde(A, s.y, .0290, boyun=False); A.ekle(etek(1.03, .57, (.162 * n + s.y['gobek'], .132 + s.y['gobek']), (.245 * n, .210), .017, 9, 13 + s.t), .03); A.kabart(kirisik(.0058, 41 + s.t, .75, 1.045))
        kl = np.abs(A.ek[0])[:, None, None] - np.interp(A.ek[2], [.6, 1.0, 1.10, 1.30, 1.45], [.30, .26, .185, .190, .200])[None, None, :]; A.d = np.minimum(A.d, np.maximum(Z_.d - .0050, kl.astype(np.float32))); A.kabart(lambda x, y, z: -.0105 * np.exp(-((z - 1.040) / .020) ** 2)); s._hm['ust'] = A; return A

    def ustluk(s):
        n = s.y['en']; kol_oyuk = ayna(elips((.246 * n, -.010, 1.340), (.096, .20, .150)))
        def kur():
            A = s._ustluk_alani().kopya(); ic = A.kopya().sis(-s.kal); A.cikar(kol_oyuk); A.cikar(elips((0, .008, 1.484), (.086, .086, .074)))
            a = lambda x, y, z: .618 + .010 * gurultu(x, y, z * 0, 26, 3, 2) + .006 * gurultu(x, y, z * 0, 120, 4, 2); A.cikar((lambda x, y, z: z - a(x, y, z), v3(-9, -9, -9), v3(9, 9, .70)))
            for sg in (-1, 1): A.cikar((lambda x, y, z, sg=sg: np.maximum(np.abs(y + .012) - .0035 - .10 * np.clip(.86 - z, 0, 1), np.maximum(z - .86, -(x * sg - .05))), v3(-9, -.05, .5), v3(9, .05, .87)))
            return A.kabuk(ic)
        V, F = s.alan('ustluk', kur); x, y, z = V.T; C = np.repeat(s.renk[None], len(V), 0); al, ko = kule(x, z - 1.250, 1.18); on = y > .02; C[al & on] = ALTIN; C[ko & on] = s.renk * .35
        ken = np.abs(z - .640 - .010 * gurultu(x, y, z * 0, 26, 3, 2)) < .0045; kd = kol_oyuk[0](x, y, z); yk = elips((0, .008, 1.484), (.086, .086, .074))[0](x, y, z); C[ken | ((np.abs(kd - .011) < .0035) & (z > 1.2)) | ((np.abs(yk - .010) < .0035) & (y > -.030))] = ALTIN * .8; s.parca('ustluk', V, F, s.etek_ag(V), 'yun', uv_gov(V, F), renk=tuple(s.renk), ozn=C, kir=.38, asinma=.30)

    def _cevre(s, z, a, e=0.0):
        """Üstlüğün dış yüzeyi: bel yüksekliğinde açıya göre nokta"""
        r = np.linspace(.09, .30, 170); P = np.stack([np.sin(a)[:, None] * r, np.cos(a)[:, None] * r, np.repeat(np.asarray(z)[:, None], len(r), 1)], 2); d = s._ustluk_alani().oku(P.reshape(-1, 3)).reshape(len(a), -1); i = np.argmax(d > 0, 1); return P[np.arange(len(a)), i] + np.c_[np.sin(a), np.cos(a), 0 * a] * e

    def kemer(s):
        n = 220; a = np.linspace(0, 2 * math.pi, n + 1)[:-1]; za = 1.040 - .008 * np.cos(a)
        r = s.alan('kemer_cevre', lambda: _Dizi(np.linalg.norm(s._cevre(za, a)[:, :2], axis=1)))[0]; r = np.max([np.roll(r, i) for i in range(-6, 7)], 0); r = np.mean([np.roll(r, i) for i in range(-8, 9)], 0)
        def y(u, v): i = int(round(u * n)) % n; return (r[i] + .0035 + .0010 * math.sin(v * math.pi)) * math.sin(a[i]), (r[i] + .0035 + .0010 * math.sin(v * math.pi)) * math.cos(a[i]), za[i] - .019 + v * .038
        o, uv = ag.yuzey(s.ad + '_kemer', y, n, 8, s.kol, cu=True, kalin=.0045); s._deri(o, uv * [.95, .038], 'kemer', (.075, .036, .018)); on = r[0] + .008
        for ad, ps in (('toka', [(-.026, on, 1.054), (.020, on, 1.054), (.020, on, 1.010), (-.026, on, 1.010), (-.026, on, 1.054)]), ('dil', [(-.026, on + .003, 1.032), (.022, on + .005, 1.032)])): c, uv = ag.boru(ad, ps, .0036 if ad == 'toka' else .0024, s.kol, n=10, alt=5); s._maden(ad, c, uv, 'pelvis', kemik_w=True)
        def uc(u, v): return -.004 + .030 * u + .012 * v, on + .004 + .012 * v - .010 * v * v, 1.022 - v * .185
        o, uv = ag.yuzey(s.ad + '_uc', uc, 6, 26, s.kol, kalin=.004); s._deri(o, uv * [.03, .18], 'kemer_uc', (.075, .036, .018), etek=.8)
        i = int(n * .30); an = a[i]; k = (r[i] + .034); Q = Matrix.Translation((k * math.sin(an), k * math.cos(an), .975)) @ Matrix.Rotation(-an, 4, 'Z'); o = ag.kutu('kese', (.105, .046, .115), s.kol, Q, pah=.016, bol=3, puruz=.004, tohum=4); s._deri(o, None, 'kese', (.110, .055, .026), etek=.55, kat=True)
        o = ag.kutu('kese_kapak', (.110, .056, .050), s.kol, Q @ Matrix.Translation((0, .003, .036)), pah=.014, bol=2, puruz=.002, tohum=5); s._deri(o, None, 'kese_kapak', (.085, .040, .020), etek=.55, kat=True); q, uv = ag.kure('kese_dugme', .0075, s.kol); q.matrix_world = Q @ Matrix.Translation((0, .034, .022)); s._maden('kese_dugme', q, uv, 'pelvis', kemik_w=True)

    def serit(s, ad, Q, gen, en, kapali=True, kalin=.0032):
        """Yassı kayış: Q noktalarından geçer, gen yönünde en kadar geniş, kenarları hafif yuvarlak"""
        Q = np.array(Q, float); gen = np.array(gen, float); gen = np.repeat(gen[None], len(Q), 0) if gen.ndim == 1 else gen; mer = Q.mean(0); L = float(np.linalg.norm(np.diff(Q, axis=0), axis=1).sum()); n = len(Q) - 1
        def f(u, v): t = u * n; i = min(int(t), n - 1); q = Q[i] + (Q[i + 1] - Q[i]) * (t - i); return tuple(q + gen[i] * (v - .5) * en - birim(q - mer) * .0012 * (2 * v - 1) ** 2)
        o, uv = ag.yuzey(ad, f, n, 6, s.kol, cu=kapali, kalin=kalin); return o, uv * [L, en]

    def _deri(s, o, uv, ad, renk, etek=0.0, kat=False, **ayar):
        bpy.context.view_layer.update(); o.data.transform(o.matrix_world); o.matrix_world = Matrix(); o.name = f'{s.ad}_{ad}'; M.giydir(o, 'deri', renk=renk, uv=uv, tohum=s.t + 3, **{**dict(kir=.35, asinma=.45), **s.mk, **ayar}); P = np.array([v.co[:] for v in o.data.vertices]); s.N[ad] = o
        return s.bagla(o, np.repeat(agirlik(P.mean(0)[None], etek), len(P), 0) if kat else agirlik(P, etek))

    def _maden(s, ad, o, uv, kemik, mat='pirinc', kemik_w=False, **ayar):
        M.giydir(o, mat, uv=uv, **{**dict(asinma=.5, kir=.25), **s.mk, **ayar}); s.tak(ad, o, kemik)
        if kemik_w: P = np.array([v.co[:] for v in o.data.vertices]); o.vertex_groups.clear(); o.modifiers.clear(); s.bagla(o, np.repeat(agirlik(P.mean(0)[None]), len(P), 0))
        return o

    def cizme(s):
        def kur():
            A = Alan((.02, -.13, -.01), (.20, .23, .42), min(s.vox, .0028)); ayak_ekle(A, .0075); A.ekle(kapsul((.108, -.012, .09), (.104, -.014, .34), .0480, .0640 * (.6 + .4 * s.y['kas']) + .004), .02)
            A.kabart(lambda x, y, z: .0048 * (1 - 2 * np.abs(gurultu(x * 13, y * 13 + z * 6, z * 34, 1, 51, 2))) * np.exp(-((z - .135) / .055) ** 2) + .0018 * gurultu(x, y, z, 40, 52, 2)); ic = A.kopya().sis(-max(.0050, s.kal)); A.kes(yarim((0, 0, .348), (0, -.12, -1))); A.kes(yarim((0, 0, .010), (0, 0, 1))); return A.kabuk(ic)
        V, F = s.alan('cizme', kur)
        def tab():
            A = Alan((.02, -.13, -.01), (.20, .23, .06), min(s.vox, .0028)); ayak_ekle(A, .0105); A.kes(yarim((0, 0, .013), (0, 0, -1)), .002); A.kes(yarim((0, 0, 0), (0, 0, 1)), .002); return A
        T, G = s.alan('taban', tab)
        for t, sg in (('R', 1), ('L', -1)):
            for ad, V_, F_, rn in (('cizme', V, F, (.090, .044, .021)), ('taban', T, G, (.030, .018, .011))): P = V_ * [sg, 1, 1]; s.parca(ad + t, P, F_ if sg > 0 else F_[:, ::-1], agirlik(P), 'deri', np.c_[np.arctan2(V_[:, 0] - .108, V_[:, 1]) * .055, V_[:, 2]], renk=rn, kir=.55, asinma=.5)
            for i, z in enumerate((.300, .112)):
                rr = (.066 * (.6 + .4 * s.y['kas']) + .0095) if i == 0 else .0600; Q = [(sg * (.105 + i * .003 + rr * math.cos(w)), -.013 + (rr + i * .008) * math.sin(w), z + (.012 * math.sin(w) if i else 0)) for w in np.linspace(0, 2 * math.pi, 73)]
                o, uv = s.serit('kayis', Q, (0, 0, 1), .020 if i == 0 else .016); s._deri(o, uv, f'kayis{i}{t}', (.060, .029, .015)); q, uv = ag.kure('ktoka', .0085, s.kol); q.matrix_world = Matrix.Translation(Q[6]) @ Matrix.Diagonal((.6, .8, 1.1, 1)); s._maden(f'ktoka{i}{t}', q, uv, 'kn' + t if i == 0 else 'an' + t)

    def dizlik(s):
        def kur():
            A = Alan((.02, -.02, .40), (.18, .14, .61), min(s.vox, .0025)); A.ekle(elips((.100, .016, .508), (.0720, .0720, .0760))); A.ekle(kapsul((.100, .078, .575), (.100, .092, .440), .0050), .012); A.kabart(lambda x, y, z: .0035 * np.exp(-((np.abs(z - .508) - .050) / .0045) ** 2)); ic = A.kopya().sis(-s.kal); A.kes(yarim((0, .034, 0), (0, 1, 0)), .002); A.ekle(ayna(elips((.0, 0, 0), (.001, .001, .001)))) if False else None; return A.kabuk(ic)
        V, F = s.alan('dizlik', kur)
        for t, sg in (('R', 1), ('L', -1)):
            P = V * [sg, 1, 1]; W = np.zeros((len(P), len(AD)), np.float32); W[:, NO['hip' + t]] = .5; W[:, NO['kn' + t]] = .5; s.parca('dizlik' + t, P, F if sg > 0 else F[:, ::-1], W, 'celik_dovme', np.c_[V[:, 0], V[:, 2]], kir=.35, asinma=.5)
            o, uv = ag.boru('dkayis', [(sg * (.100 + .066 * math.cos(w)), .004 + .062 * math.sin(w), .500) for w in np.linspace(.62, -math.pi - .62, 21)], .0050, s.kol, n=8, alt=2); s._deri(o, uv, f'dkayis{t}', (.060, .029, .015))

    def kolluk(s):
        def kur():
            A = Alan((.30, -.09, .93), (.60, .12, 1.24), min(s.vox, .0026)); k = s.y['kas']; a, b = DIRSEK + ND * .068, DIRSEK + ND * .218; A.ekle(kapsul(DIRSEK + ND * .03, DIRSEK + ND * .27, .0610 * k, .0490 * (.4 + .6 * k))); A.cikar(_ote(b, ND)); A.cikar(_ote(a, -ND)); ic = Alan((.30, -.09, .93), (.60, .12, 1.24), min(s.vox, .0026)); ic.ekle(kapsul(DIRSEK + ND * .03, DIRSEK + ND * .27, .0560 * k, .0440 * (.4 + .6 * k))); return A.kabuk(ic)
        V, F = s.alan('kolluk', kur); U = V - DIRSEK; t_ = U @ ND; an = np.arctan2(U @ EL_F, U @ EL_M); k = s.y['kas']
        for t, sg in (('R', 1), ('L', -1)):
            P = V * [sg, 1, 1]; s.parca('kolluk' + t, P, F if sg > 0 else F[:, ::-1], agirlik(P), 'deri', np.c_[an * .05, t_], renk=(.085, .041, .020), kir=.35, asinma=.5)
            R0 = lambda q: (.0610 + (.0490 - .0610) * (q - .03) / .24) * k; yn = lambda w: EL_M * math.cos(w) + EL_F * math.sin(w)
            for i in range(6):        # yassı demir çubuklar, iki ucu perçinli
                w = math.radians(78 + i * 41)
                def cb(u, v): q = .084 + v * .118; w_ = w + (u - .5) * .0125 / R0(q); g_ = .0016 + .0012 * (1 - (2 * u - 1) ** 2); return tuple((DIRSEK + ND * q + yn(w_) * (R0(q) + g_)) * [sg, 1, 1])
                c, uv = ag.yuzey('cubuk', cb, 6, 22, s.kol, kalin=.0022); M.giydir(c, 'celik_dovme', uv=uv * [.0125, .118], **{**dict(asinma=.6, kir=.3), **s.mk}); c.name = f'{s.ad}_cubuk{i}{t}'; s.N[f'cubuk{i}{t}'] = c; c['iki_yuz'] = 1; s.bagla(c, agirlik(np.array([v.co[:] for v in c.data.vertices])))
                for q in (.089, .197): b_, uv = ag.kure('cp', .0026, s.kol); b_.matrix_world = Matrix.Translation((DIRSEK + ND * q + yn(w) * (R0(q) + .0038)) * [sg, 1, 1]); s._maden(f'cp{i}{q}{t}', b_, uv, 'tw' + t, kemik_w=True)
            for i, q in enumerate((.104, .182)):
                o, uv = s.serit('kolkayis', [(DIRSEK + ND * q + yn(w) * (R0(q) + .0052)) * [sg, 1, 1] for w in np.linspace(0, 2 * math.pi, 61)], ND * [sg, 1, 1], .0135, kalin=.0026); s._deri(o, uv, f'kolkayis{i}{t}', (.050, .024, .012))
                b_, uv = ag.boru('ktk', [(DIRSEK + ND * (q + a_) + yn(math.radians(50) + b * .0095 / R0(q)) * (R0(q) + .0078)) * [sg, 1, 1] for a_, b in ((-.0095, -1), (.0095, -1), (.0095, 1), (-.0095, 1), (-.0095, -1))], .0016, s.kol, n=8, alt=4); s._maden(f'ktk{i}{t}', b_, uv, 'tw' + t, kemik_w=True)

    def eller(s, tur, yuz, el):
        for (t, sg), bic in zip((('R', 1), ('L', -1)), el):
            def kur(): return el_alani(bic == 'kapali', .0017 if tur == 'deri' else 0, min(s.vox, .0013), tur == 'deri')
            V, F = s.alan('el', kur, tur=tur, bic=bic); P = BILEK + V[:, :1] * EL_M + V[:, 1:2] * EL_F + V[:, 2:] * EL_A; W = agirlik(P * [sg, 1, 1]); F_ = F if (np.linalg.det(np.stack([EL_M, EL_F, EL_A])) > 0) == (sg > 0) else F[:, ::-1]
            if tur == 'deri': s.parca('el' + t, P * [sg, 1, 1], F_, W, 'deri', np.c_[V[:, 0] + V[:, 1], V[:, 2]], renk=(.095, .050, .026), kir=.22, asinma=.22)
            else: s.parca('el' + t, P * [sg, 1, 1], F_, W, 'ten', None, renk=B.YUZ[yuz]['ten'], kir=.3, asinma=0)

    def ayak_ciplak(s, yuz):
        def kur():
            A = Alan((.02, -.13, -.01), (.20, .23, .20), min(s.vox, .0025)); ayak_ekle(A, 0); A.ekle(kapsul((.108, -.012, .08), (.107, -.012, .20), .0350, .0380), .02)
            for i in range(4): A.cikar(kapsul((.092 + .0165 * i, .125 - .006 * i, .034), (.096 + .0175 * i, .200 - .010 * i, .030), .0018), .006)
            A.kes(yarim((0, 0, .002), (0, 0, 1)), .004); A.kes(yarim((0, 0, .185), (0, 0, -1))); return A
        V, F = s.alan('ayak', kur)
        for t, sg in (('R', 1), ('L', -1)): P = V * [sg, 1, 1]; s.parca('ayak' + t, P, F if sg > 0 else F[:, ::-1], agirlik(P), 'ten', None, renk=B.YUZ[yuz]['ten'], kir=.5, asinma=0)

    # --- baş, boyun kökü, miğfer
    def _bas(s, yuz, sac, vox, kopuk):
        T = B.bas(s.ad, yuz, s.kol, sac, vox, kesik=kopuk); s.ten = B.YUZ[yuz]['ten']
        for k, o in T.items():
            if o.type == 'MESH': s.N['bas_' + k] = s.bagla(o, agirlik(np.array([v.co[:] for v in o.data.vertices])) if k == 'ten' and not kopuk else agirlik(np.zeros((len(o.data.vertices), 3)), kemik='head'))
            else: o.parent = s.arm; o.parent_type = 'BONE'; o.parent_bone = 'head'; o.matrix_parent_inverse = Matrix(s.L['head'] @ _m4(None, (0, .05, 0))).inverted(); s.N['bas_' + k] = o
        if not kopuk: return
        y = B.YUZ[yuz]
        def kur():
            A = Alan((-.10, -.12, 1.36), (.10, .09, 1.515), min(s.vox, .0020)); A.ekle(kapsul((0, -.020, 1.36), (0, -.012, 1.52), .062, .0525)); A.ekle(cift((.050, -.018, 1.587), (.014, .028, 1.412), .0125, .0115), .016); A.kes(yarim(v3(0, -.02, B.KESIK_Z) + B.BAS_YER, -B.KESIK_N)); return A
        V, F = s.alan('guduk', kur); u = (v3(0, -.02, B.KESIK_Z) + B.BAS_YER - V) @ B.KESIK_N; ks = u < .0016; C = np.repeat(np.array(y['ten'])[None], len(V), 0); C[ks] = B.kesit_rengi((V - B.BAS_YER)[ks], 5); o = ag.koy(s.ad + '_guduk', V, F.tolist(), s.kol)
        o.data.attributes.new('ten_renk', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); o.data.attributes.new('kesit', 'FLOAT', 'POINT').data.foreach_set('value', ks.astype(np.float32)); M.giydir(o, 'ten', renk_ozn='ten_renk', kir=.12, asinma=0); W = agirlik(V); W[:, NO['neck']] += W[:, NO['head']]; W[:, NO['head']] = 0; s.N['guduk'] = s.bagla(o, W)

    def migfer(s):
        MG = Matrix.Translation(Vector(B.BAS_YER) + Vector((0, -.012, .152))) @ Matrix.Rotation(math.radians(3), 4, 'X'); prof = [(.1005, -.010), (.1015, .010), (.0985, .042), (.086, .080), (.062, .110), (.030, .130), (.0, .137)]; ks = dict(sx=.905, sy=1.10)
        def tepe(a, t, x, y, z): k = math.exp(-(math.cos(a) / .13) ** 2) * (z > .005); return x, y * (1 + .02 * k), z + .004 * k
        o, uv, b = ag.donel('kubbe', prof, s.kol, n=150, nv=80, kalin=.0024, mat=MG, bic=tepe, **ks); s._maden('kubbe', o, uv * b, 'migfer', 'celik_dovme', asinma=.55, kir=.25)
        o, uv, b = ag.donel('astar', [(q * .955, z - .002) for q, z in prof], s.kol, n=48, mat=MG, **ks); s._maden('astar', o, uv * b, 'migfer', 'yun', renk=None) ; o.data.materials[0] = M.malzeme('yun', (.05, .036, .024))
        o, uv, b = ag.donel('alinlik', [(.1035, -.014), (.1050, -.004), (.1045, .010), (.1030, .016)], s.kol, n=130, nv=14, kalin=.0026, mat=MG, **ks); s._maden('alinlik', o, uv * b, 'migfer', 'celik', asinma=.6)
        for i, w in enumerate((0, 90)):       # çapraz demir kuşaklar
            ps = [(q * 1.018 * math.cos(math.radians(w)) * .905 * d, q * 1.018 * math.sin(math.radians(w)) * 1.10 * d, z + .0016) for d, P in ((1, prof[1:]), (-1, prof[-2::-1][:-1])) for q, z in P]; Pn = ag._egri(np.array(ps), 6); w2 = v3(-math.sin(math.radians(w)), math.cos(math.radians(w)), 0)
            def kus(u, v): i_ = v * (len(Pn) - 1); j = int(min(i_, len(Pn) - 2)); return tuple(Pn[j] + (Pn[j + 1] - Pn[j]) * (i_ - j) + w2 * (u - .5) * .024)
            c, uv = ag.yuzey('kusak', kus, 6, 90, s.kol, kalin=.0028, mat=MG); s._maden(f'kusak{i}', c, uv * [.024, .36], 'migfer', 'celik', asinma=.6)
        def burun(u, v): g = .0135 - .0035 * v + .010 * ss(.78, 1.0, v) - .012 * ss(.93, 1.0, v); return (u - .5) * 2 * g, .1165 + .008 * v + .004 * (1 - (2 * u - 1) ** 2) - .003 * v * v, .008 - v * .082
        c, uv = ag.yuzey('burunluk', burun, 14, 50, s.kol, kalin=.0034, mat=MG); s._maden('burunluk', c, uv * [.024, .08], 'migfer', 'celik', asinma=.6)
        for i in range(16): a = i / 16 * 2 * math.pi; q, uv = ag.kure('per', .0036, s.kol); q.matrix_world = MG @ Matrix.Translation((math.cos(a) * .1055 * .905, math.sin(a) * .1055 * 1.10, .003)); s._maden(f'per{i}', q, uv, 'migfer')
        bosluk = .175
        def ens(u, v):
            a = math.pi / 2 + (bosluk + u * (1 - 2 * bosluk)) * 2 * math.pi; r = .0985 + .004 * v + .034 * ss(.35, 1, v) + .0045 * math.sin(a * 7) * v; yan = abs(math.sin(a - math.pi / 2)); return math.cos(a) * r * .905 * (1 - .06 * v * (1 - v) * 4), math.sin(a) * r * 1.08, -.008 - v * (.118 + .020 * (1 - yan)) + .004 * math.sin(a * 5) * v
        c, uv = ag.yuzey('enselik', ens, 200, 60, s.kol, kalin=.0045, mat=MG); s._maden('enselik', c, uv * [.46, .13], 'migfer', 'zincir', asinma=.3, kir=.3)
        for i in (-1, 1): q, uv = ag.boru('cene_kayis', [(i * .078, .030, -.012), (i * .073, .040, -.060), (i * .052, .052, -.110), (i * .020, .072, -.146), (0, .078, -.151)], .0040, s.kol, n=8, mat=MG); M.giydir(q, 'deri', renk=(.07, .034, .017), uv=uv, **s.mk); s.tak(f'cene_kayis{i}', q, 'migfer')

    # --- silah, kalkan, kın
    def _el_mat(s, t):
        sg = 1 if t == 'R' else -1; m, f = EL_M * [sg, 1, 1], EL_G * [sg, 1, 1]; a = birim(EL_A * [sg, 1, 1] - f * (EL_G @ EL_A)); R = np.stack([a, m, -f], 1); R[:, 1] *= np.sign(np.linalg.det(R)); return Matrix(_m4(R, EK['esya' + t][1]))

    def kilic(s, t='R'):
        KM = s._el_mat(t) @ Matrix.Translation((0, 0, -.992)); k = dict(s.mk)
        def namlu(u, v): a = u * 2 * math.pi; w = .0265 * (.42 + .58 * min(1, v * 1.9) ** .6) * min(1, (v + .004) * 16) ** .6; x, q = math.cos(a), math.sin(a); ol = max(0, 1 - (abs(x) / .30) ** 4) * min(1, max(0, (v - .30) * 14)); return x * w, math.copysign(abs(q) ** 1.25, q) * .0031 * (1 - .62 * ol), .06 + v * .84
        o, uv = ag.yuzey('namlu', namlu, 60, 120, s.kol, cu=True, mat=KM); s._maden('namlu', o, uv * [.12, .84], 'esya' + t, 'celik', asinma=.45, kir=.12)
        c, uv = ag.boru('balcak', [(-.105, 0, .888), (-.080, 0, .900), (0, 0, .905), (.080, 0, .900), (.105, 0, .888)], [.0085, .0070, .0088, .0070, .0085], s.kol, n=14, mat=KM); s._maden('balcak', c, uv, 'esya' + t, 'celik')
        o, uv, b = ag.donel('kabza', [(.0135, .910), (.0160, .945), (.0170, .985), (.0148, 1.055), (.0128, 1.075)], s.kol, n=40, sy=.78, nv=100, mat=KM, bic=lambda a, t_, x, y, z: (x * (1 + .055 * abs(math.sin(a / 2 + t_ * 34))), y * (1 + .055 * abs(math.sin(a / 2 + t_ * 34))), z)); s._maden('kabza', o, uv * b, 'esya' + t, 'deri', renk_ozn=None); o.data.materials[0] = M.malzeme('deri', (.045, .022, .012), asinma=.4)
        o, uv, b = ag.donel('topuz', [(.0, 1.071), (.012, 1.073), (.0235, 1.085), (.0265, 1.097), (.0235, 1.110), (.010, 1.121), (.0, 1.123)], s.kol, n=36, sy=.62, mat=KM); s._maden('topuz', o, uv * b, 'esya' + t)

    def kalkan(s):
        W, H = .270, .720; a, m, fv = EL_A * [-1, 1, 1], EL_M * [-1, 1, 1], EL_F * [-1, 1, 1]; R = np.stack([a, m, fv], 1); R[:, 0] *= np.sign(np.linalg.det(R)); yer = (DIRSEK * .45 + BILEK * .55) * [-1, 1, 1] - m * .112; KM = Matrix(_m4(R @ don(0, 0, 0), yer)) @ Matrix.Rotation(math.radians(12), 4, 'Y') @ Matrix.Translation((0, 0, -.47 * H))
        def yari(v): return 1.0 if v < .36 else max(0, 1 - ((v - .36) / .64) ** 2.1)
        def f(u, v): x = (2 * u - 1) * W * max(yari(v), .012); return x, .80 * x * x - .022 * math.sin(v * 3), (1 - v) * H + .016 * math.cos((2 * u - 1) * 1.5) * (1 - v) ** 3
        o, uv = ag.yuzey('kalkan', f, 260, 340, s.kol, kalin=.012); P = np.array([v.co[:] for v in o.data.vertices]); x, z = P[:, 0], P[:, 2]; al, ko = kule(x, z - .415, 1.75); C = np.repeat(s.renk[None], len(P), 0); C[al] = ALTIN; C[ko] = s.renk * .5; C[(z > .655) & (z < .685)] = (.55, .50, .41); C[z >= .685] = ALTIN * .9
        o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); o.matrix_world = KM; s._maden('kalkan', o, uv * [2 * W, H], 'kalkanL', 'boya', renk_ozn='boya', asinma=.62, kir=.32)
        cev = [f(u, 0) for u in np.linspace(0, 1, 9)] + [f(1, v) for v in np.linspace(.03, 1, 22)] + [f(0, v) for v in np.linspace(1, 0, 22)]; c, uv = ag.boru('cember', cev, .0080, s.kol, n=10, kapak=False, mat=KM, alt=3); s._maden('cember', c, uv, 'kalkanL', 'celik_dovme', asinma=.6)
        for i, (u, v) in enumerate([(u, .035) for u in (.08, .36, .64, .92)] + [(k, v) for v in (.2, .4, .58, .74) for k in (.055, .945)]): q, uv = ag.kure('kp', .0070, s.kol); q.matrix_world = KM @ Matrix.Translation(Vector(f(u, v)) + Vector((0, -.007, 0))) @ Matrix.Diagonal((1, .55, 1, 1)); s._maden(f'kp{i}', q, uv, 'kalkanL')
        for i, z_ in enumerate((-.055, .075)):
            q0 = (DIRSEK + ND * (.126 + z_)) * [-1, 1, 1]; rr = .066 * s.y['kas']; ps = [q0 - m * .100 + fv * .052, q0 - m * .01 + fv * rr, q0 + m * rr, q0 - m * .01 - fv * rr, q0 - m * .100 - fv * .052]; c, uv = ag.boru('kolkas', ps, .0062, s.kol, n=8); s._deri(c, uv, f'kulp{i}', (.06, .029, .014)); c.vertex_groups.clear(); c.modifiers.clear(); s.bagla(c, agirlik(np.zeros((len(c.data.vertices), 3)), kemik='kalkanL'))

    def kin(s):
        n = s.y['en']; Q = Matrix.Translation((-.205 * n - s.y['gobek'], .020, 1.000)) @ Matrix.Rotation(math.radians(-24), 4, 'X') @ Matrix.Rotation(math.radians(7), 4, 'Y')
        def kf(u, v): a = u * 2 * math.pi; w = .0300 - .010 * v; return math.copysign(abs(math.sin(a)) ** .8, math.sin(a)) * .0085, math.cos(a) * w, -v * .80 + .03
        o, uv = ag.yuzey('kin', kf, 28, 60, s.kol, cu=True, kalin=.002, mat=Q); s._deri(o, uv * [.1, .8], 'kin', (.050, .022, .013), etek=.35, kat=True)
        for i, (v, h) in enumerate(((.02, .05), (.20, .018), (.93, .08))):
            c, uv = ag.yuzey('kb', lambda u, w, v=v, h=h: tuple(np.array(kf(u, v + w * h / .8)) * [1.22, 1.07, 1]), 28, 6, s.kol, cu=True, kalin=.002, mat=Q); s._maden(f'kb{i}', c, uv, 'pelvis'); P = np.array([q.co[:] for q in c.data.vertices]); c.vertex_groups.clear(); c.modifiers.clear(); md = c.modifiers.new('k', 'SOLIDIFY'); md.thickness = .002; s.bagla(c, np.repeat(agirlik(np.array([[P[:, 0].mean() * 0 + -.205, .02, 1.0 - .37]]), .35), len(P), 0))


class _Dizi:
    """Önbelleğe düz dizi koymak için"""
    def __init__(s, d): s.d = d
    def ag(s, duz): return s.d, np.zeros(1)


def tek_ag(nesneler, ad, kol, arm=None):
    """Değiştiricileri uygulanmış, tek ağda birleşmiş kopya: hareket bulanıklığında ve çok kopyada kat kat hızlı. Köşe grupları ve öznitelikler korunur."""
    kapali = []
    for o in nesneler:
        for m in o.modifiers:
            if m.type in ('ARMATURE', 'CORRECTIVE_SMOOTH') and m.show_viewport: m.show_viewport = False; kapali.append(m)
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); Y = []
    for o in nesneler:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world); n = bpy.data.objects.new('t_' + o.name, me); kol.objects.link(n)
        for g in o.vertex_groups: n.vertex_groups.new(name=g.name) if g.name not in n.vertex_groups else None
        Y.append(n)
    for m in kapali: m.show_viewport = True
    with bpy.context.temp_override(active_object=Y[0], object=Y[0], selected_objects=Y, selected_editable_objects=Y): bpy.ops.object.join()
    b = Y[0]; b.name = ad; b.data.name = ad; b['iki_yuz'] = 1
    if arm: b.parent = arm; m = b.modifiers.new('iskelet', 'ARMATURE'); m.object = arm; m.use_deform_preserve_volume = True
    return b


def _birles(a, b, t): return a * (1 - t)[:, None] + b * t[:, None]
def _ote(p, n): f, lo, hi = yarim(p, n); return (lambda x, y, z: f(x, y, z)), np.array([0, -9, -9.0]), hi          # sağ yarıda n'nin ötesi (ayna ile iki yana)


def ayak_ekle(A, e):
    A.ekle(kapsul((.107, -.050, .040), (.110, .010, .052), .0330 + e, .0390 + e)); A.ekle(kapsul((.107, -.052, .022), (.112, .050, .020), .0290 + e, .0270 + e), .02); A.ekle(kapsul((.110, .000, .085), (.116, .100, .036), .0370 + e, .0330 + e), .03)
    A.ekle(kapsul((.104, .110, .026), (.104, .172, .021), .0270 + e, .0205 + e), .02); A.ekle(kapsul((.130, .095, .024), (.134, .140, .019), .0250 + e, .0185 + e), .02); A.ekle(kapsul((.108, -.012, .06), (.108, -.012, .13), .0390 + e, .0350 + e), .03); return A


def el_alani(kapali, e, vox, manset=False):
    """El, bilek çerçevesinde: x avuç içi, y başparmak, z kol boyunca. Kapalı elde parmaklar 20° çapraz duran kabzayı sarar."""
    A = Alan((-.055, -.070, -.095), (.085, .085, .200), vox); te = math.tan(EGIK) if kapali else 0
    A.ekle(kutu((.0005, -.002, .050), (.0125 + e, .0385 + e, .040 + e), .0120 + e)); A.ekle(kapsul((0, 0, -.095), (0, 0, .010), .0275 + e, .0255 + e), .02); A.ekle(kapsul((.010, .022, .018), (.015, .031, .052), .0155 + e, .0140 + e), .012); A.ekle(kapsul((.008, -.028, .020), (.010, -.030, .060), .0125 + e, .0120 + e), .012)
    G = v3(.027, 0, .100)
    for i, (f, b) in enumerate(((.0315, .97), (.0105, 1.03), (-.0105, .99), (-.0310, .87))):
        rr = (.0101, .0104, .0100, .0088)[i] + e; o = v3(0, f, f * te)
        if kapali: Y = [v3(-.0270, 0, -.040), v3(-.0275, 0, -.0060), v3(-.0180, 0, .0215 * b), v3(.0065, 0, .0285 * b), v3(.0250, 0, .0085), v3(.0175, 0, -.0165)]; R_ = [rr * .80, rr * 1.10, rr * .95, rr * 1.03, rr * .93, rr * .84]; Y[0] = Y[0] - v3(0, 0, f * te)
        else: Y = [v3(-.030, 0, -.042), v3(-.031, 0, -.006), v3(-.027, f * .05, .036 * b), v3(-.017, f * .05, .061 * b), v3(-.004, f * .03, .080 * b)]; R_ = [rr * .80, rr * 1.08, rr * 1.0, rr * .94, rr * .82]
        A.ekle(zincir_([G + o + p for p in Y], R_), .0024 if i else .006)
    bp = [(.012, .033, .026), (.030, .046, .058), (.049, .041, .090), (.055, .018, .108)] if kapali else [(.012, .033, .026), (.020, .049, .060), (.024, .057, .088), (.026, .059, .110)]; A.ekle(zincir_(bp, [.0135 + e, .0122 + e, .0112 + e, .0092 + e]), .006)
    if manset:
        A.ekle(kapsul((0, 0, -.078), (0, 0, .000), .0515, .0330), .006); A.ekle(zincir_([(math.cos(w) * .0500, math.sin(w) * .0500, -.074) for w in np.linspace(0, 2 * math.pi, 25)], .0028), .002); A.cikar(kapsul((0, 0, -.14), (0, 0, -.045), .0560, .0375))
        for y_ in (.0205, 0, -.0205): A.cikar(kapsul((-.0185 - e, y_, .020), (-.0175 - e, y_, .080), .0009), .0016)          # el sırtı dikişleri
        A.kabart(lambda x, y, z: .0010 * (1 - 2 * np.abs(gurultu(x * 26, y * 26, z * 70, 1, 77, 2))) * (.35 + 1.1 * np.exp(-((z - .004) / .016) ** 2)))
    else: A.kabart(lambda x, y, z: .0006 * gurultu(x, y, z, 90, 78, 2))
    A.kes(yarim((0, 0, -.076 if manset else -.058), (0, 0, 1))); return A


_m = open(os.path.abspath(__file__), encoding='utf-8').read(); _m = _m[_m.index('YAPI = {'):_m.index('# --- silah, kalkan')] + open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'alan.py'), encoding='utf-8').read(); _KAYNAK = hashlib.md5(_m.encode()).hexdigest()[:8]; del _m

# ================================================================ duruşlar
DURUS = {
    'dinlenme': {},
    'rahat': dict(elR=(.262, .040, .868), elL=(-.262, .040, .868), dirsekR=(.6, -.7, 0), dirsekL=(-.6, -.7, 0), ayakR=(.125, .02, .085), ayakL=(-.115, -.03, .085), tabanR=(0, -14), tabanL=(0, 12), spine=(0, 0, 2), head=(0, 0, -4)),
    'kalkik': dict(kalca=(0, .02, -.030), pelvis=(0, 0, -14), spine=(4, 0, -6), spine2=(6, 0, -8), neck=(-2, 0, 12), head=(-2, 0, 14), elR=(.210, .020, 1.830), dirsekR=(1, .35, .1), silahR=(-.10, -.62, .55), elL=(-.330, .130, .960), dirsekL=(-1, -.6, -.2), ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2)),
    'capraz': dict(kalca=(0, .06, -.060), pelvis=(0, 0, 22), spine=(-5, 0, 10), spine2=(-5, 0, 10), neck=(2, 0, -14), head=(2, 0, -18), elR=(-.260, .400, 1.260), dirsekR=(.75, .35, -.5), silahR=(-.90, .28, .10), elL=(-.300, .020, 1.000), dirsekL=(-1, -.8, -.2), ayakR=(.150, .230, .085), tabanR=(0, -8), ayakL=(-.140, -.200, .085), tabanL=(0, 44)),
    'hazir': dict(kalca=(0, .02, -.050), pelvis=(0, 0, -20), spine=(-3, 0, -4), spine2=(-4, 0, -4), neck=(3, 0, 11), head=(3, 0, 13), elR=(.345, .110, 1.215), dirsekR=(.55, -.55, -1), silahR=(-.10, .42, .90), elL=(-.010, .385, 1.120), dirsekL=(-1, .0, -.55), silahL=(.1, .15, 1.0), kalkan=(-.35, 1, .05, .06, -.05, 1), ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2)),
}
