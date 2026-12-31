# Açılış filmi v5 — kahramanın atı için ayrıntılı bacak: bilek kemiği, kirişi ayrı incik, topuk çıkıntısı, taçlı ve katmanlı toynak, bukağılık tüyü, ak seki.
# Oyunun modelleri değişmez: takla() yalnız bu süreçte at.py'nin biçim, renk ve kurulum işlevlerinin yerine geçer (kisiler.py, 'kahraman').
import math, os, hashlib
import numpy as np
from alan import Alan, elips, ayna, gurultu

FX, HX = .155, .150          # ön ve arka bacağın x yeri
ON_Y, AR_Y = .455, -.650     # toynak ekleminin y yeri (at.EKLEM fh, ht)


def bacaklar(H, A):
    c, d = H.cift, H._don
    def topuk(x, y0, yb):          # topuk eklemi, bukağılık, tüy tacı ve ökçe; y0: eklem, yb: toynak eklemi
        A.ekle(ayna(elips((x, y0, .232), (.0475, .0500, .0480))), .012); A.ekle(ayna(elips((x, y0 - .044, .220), (.0310, .0235, .0300))), .012)
        A.ekle(c((x, y0 + .009, .212), (x, yb - .007, .112), .0370, .0395), .014); A.ekle(c((x, y0 - .024, .198), (x, yb - .040, .098), .0225, .0250), .014)
        A.ekle(ayna(elips((x, yb - .002, .088), (.0570, .0590, .0150), d(-13))), .008)
        for s in (-1, 1): A.ekle(ayna(elips((x + s * .022, yb - .050, .054), (.0240, .0220, .0260))), .010)
    # ön: ön kol, bilek, incik, iki kiriş
    A.ekle(c((.158, .368, .975), (FX, .407, .590), .0920, .0545), .04); A.ekle(ayna(elips((.168, .428, .870), (.048, .049, .130))), .022); A.ekle(ayna(elips((.168, .275, .985), (.040, .050, .060))), .03)
    A.ekle(ayna(elips((FX, .418, .545), (.0580, .0470, .0560))), .016); A.ekle(ayna(elips((FX, .412, .508), (.0500, .0440, .0260))), .012); A.ekle(ayna(elips((FX, .360, .566), (.0215, .0230, .0300))), .012)
    A.ekle(c((FX, .409, .505), (FX, .405, .250), .0370, .0345), .012); A.ekle(c((FX, .360, .525), (FX, .353, .245), .0185, .0190), .007); topuk(FX, .400, ON_Y)
    # arka: diz kapağı, baldır, topuk kemiği, incik, kiriş
    A.ekle(ayna(elips((.182, -.420, .985), (.062, .080, .100))), .04); A.ekle(c((.172, -.490, .950), (.152, -.690, .625), .0980, .0535), .045); A.ekle(ayna(elips((.170, -.600, .840), (.052, .075, .130), d(-28))), .03)
    A.ekle(c((HX, -.700, .800), (HX, -.772, .662), .0205, .0200), .014); A.ekle(ayna(elips((HX, -.704, .582), (.0500, .0580, .0700))), .014); A.ekle(ayna(elips((HX, -.772, .650), (.0250, .0260, .0340))), .010)
    A.ekle(c((HX, -.766, .640), (HX, -.752, .520), .0225, .0205), .010); A.ekle(c((HX, -.710, .530), (HX, -.706, .250), .0395, .0360), .012); A.ekle(c((HX, -.757, .520), (HX, -.752, .245), .0185, .0190), .007); topuk(HX, -.708, AR_Y)


def toynak(x0, yb, n=72, m=26):
    """Öne yatık toynak: taç arkaya alçalır, taban öne uzun ve yayvan, duvarında yatay büyüme halkaları → V, F, renk"""
    f = np.linspace(0, 2 * np.pi, n, endpoint=False); cs, sn = np.cos(f), np.sin(f); us = lambda v, e: np.sign(v) * np.abs(v) ** e          # f = 0: burun
    ust = np.stack([x0 + .0545 * us(sn, .92), yb - .004 + np.where(cs > 0, .0580, .0470) * cs, .071 + .020 * cs], -1); alt = np.stack([x0 + .0725 * us(sn, .86), yb + .020 + np.where(cs > 0, .0860, .0620) * us(cs, .94), 0 * f + .002], -1); V, C = [], []
    for j in range(m):
        s = j / (m - 1); p = ust * (1 - s) + alt * s; dis = p - [x0, yb + .010 * s, 0]; dis[:, 2] = 0; dis /= np.linalg.norm(dis, axis=1)[:, None]
        p = p + dis * (.0011 * math.sin(s * 2 * math.pi * 6.5) * (1 - .35 * cs) * min(1, 6 * s) - .0022 * math.sin(math.pi * s) + .0022 * max(0, 1 - s / .10))[:, None]; V.append(p); g = gurultu(p[:, 0] * 9, p[:, 1] * 9, p[:, 2] * .5, 14, 7, 3)
        C.append(np.outer((1 + .45 * g) * (.78 + .5 * max(0, 1 - s / .16)) * (1 + .16 * math.sin(s * 40.8)), (.066, .054, .044)))
    F = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(m - 1) for i in range(n)]; V = np.concatenate(V); C = np.concatenate(C)
    return np.r_[V, [[x0, yb, .012]]], [q[::-1] for q in F] + [((m - 1) * n + i, (m - 1) * n + (i + 1) % n, len(V)) for i in range(n)], np.r_[C, [[.03, .025, .02]]]


def tuy(A, x0, y0, yb, tohum, say=720):
    """Bukağılık tüyü: topuğun arkasından ve tacın çevresinden sarkan ince teller → V, F, renk, kök"""
    r = np.random.default_rng(tohum); V, F, C, K = [], [], [], []; adim = np.linspace(.004, .11, 90)
    for i in range(say):
        tac = i % 5 < 2; a = r.uniform(-math.pi, math.pi) if tac else math.pi + r.normal(0, .72); z = r.uniform(.088, .112) if tac else .285 - .165 * r.random() ** .75; q = np.clip((.232 - z) / .144, 0, 1); e = np.array([x0, y0 + (yb - y0) * q - (.018 if not tac else 0), z]); yon = np.array([math.sin(a), math.cos(a), 0.])
        d = A.oku(e + yon * adim[:, None]); j = int(np.argmax(d > 0)); kok = e + yon * (adim[j] - .0015); L = (r.uniform(.034, .056) if tac else r.uniform(.050, .092) * (1 - .30 * abs(math.sin(a))))
        cik = .42 if tac else .30 + .16 * r.random(); yan = np.array([math.cos(a), -math.sin(a), 0.]) * r.normal(0, .16); gen = r.uniform(.0011, .0019); en = np.cross(yon, [0, 0, 1.]) * math.cos(b := r.uniform(-1, 1)) + yon * math.sin(b); b0 = len(V); renk = np.array((.30, .25, .19)) * r.uniform(.55, 1.12)
        for t in np.linspace(0, 1, 6):
            p = kok + (yon * (cik * t * (1 - .55 * t)) + yan * t + np.array([0, 0, -1.]) * (t * (.62 + .38 * t))) * L; w = gen * (1 - t) ** .7 + .00012; V += [p - en * w, p + en * w]; C += [renk * (1 - .35 * t)] * 2; K += [kok] * 2
        F += [(b0 + 2 * k, b0 + 2 * k + 1, b0 + 2 * k + 3, b0 + 2 * k + 2) for k in range(5)]
    return np.array(V), F, np.array(C), np.array(K)


def takla(BN):
    import ag
    H = BN.H; eski, renk0, at0, ag0 = H.govde, H.don_rengi, BN.Koyan.at, H.at_ag
    def govde(A, bacak=True, bas=True):
        A = eski(A, False, bas)
        if bacak: bacaklar(H, A)
        return A
    def renk(V, *a, **k):
        C = renk0(V, *a, **k); x, y, z = V.T; g, b = gurultu(x, y, z, 9, 51, 3), gurultu(x, y, z, 46, 52, 2); s = H.ss(.350, .290, z + .075 * g + .012 * b)[:, None]          # dizin altında ak seki, dişli kenarla
        d = H.ss(.62, .40, z)[:, None] * (1 - s); C = C * (1 - .55 * d) + np.array([.034, .022, .015]) * .55 * d          # uçlar kömür değil koyu doru: ışıkta biçimi okunsun
        kir = (H.ss(.26, .10, z + .06 * g) * H.ss(-.35, .55, b + .5 * g))[:, None]          # aşağı indikçe çamur sıçramış ak kıl
        ak = np.array([.36, .305, .235]) * (1 + .18 * g + .12 * b)[:, None]; return np.clip(C * (1 - s) + (ak * (1 - .72 * kir) + np.array([.095, .066, .042]) * .72 * kir) * s, 0, 1)
    def at(s, *a, **k):
        r = at0(s, *a, **k); alan = govde(Alan((.04, -.86, -.01), (.27, .58, .42), .0035), True, False)
        for ad, x0, y0, yb, e in (('F', FX, .400, ON_Y, 'fh'), ('H', HX, -.708, AR_Y, 'ht')):
            for t, sg in (('R', 1), ('L', -1)):
                V, F, C = toynak(x0, yb); o = ag.koy('toynak', V * [sg, 1, 1], F if sg > 0 else [q[::-1] for q in F], s.kol); s.tak(f'toynak{ad}{t}', o, e + t, 'kil', np.c_[V[:, 0] + V[:, 1], V[:, 2]], boya=C, kir=.12, asinma=0, ortu=0)
                V, F, C, K = tuy(alan, x0, y0, yb, 11 + 2 * (ad == 'H') + (sg < 0)); o = ag.koy('tuy', V * [sg, 1, 1], F, s.kol); o['iki_yuz'] = 1; s.tak(f'tuy{ad}{t}', o, H.at_agirlik(K * [sg, 1, 1]), 'kil', np.c_[V[:, 0], V[:, 2]], boya=C, kir=.15, asinma=0, ortu=0)
        return r
    H.govde, H.don_rengi, BN.Koyan.at = govde, renk, at; H._K = 'film_' + hashlib.md5(open(os.path.abspath(__file__), 'rb').read()).hexdigest()[:10]; H.at_ag = lambda vox=.0042: ag0(vox)
