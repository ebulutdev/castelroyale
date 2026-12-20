# KIŞ SANCAĞI — asker.py kliplerinin üstüne "ağırlıklı" hareket katmanı (yalnız film4 kullanır; asker.py değişmez)
#   • Saldırı/biçme/dürtme: zaman bükmesi = yavaş geriye kurma (anticipation) → 2-3 karelik patlayıcı vuruş →
#     darbe anında 1-2 karelik hit-stop → küçük geri tepme (settle) → ağır geri toplama (follow-through).
#     Vuruşta kalça düşer, göğüs omuza ters burulur (counter-rotation).
#   • Sevinç: kılıç hızla kalkar, tepede bekler, yavaşça iner (sinüs salınımı değil, pompa eğrisi).
#   • Bekleme: sinüssüz; birim başına rastgele düğümlü yumuşak gürültüyle ağırlık aktarımı, nefes, baş çevirme.
#   • Pelerin: gövdeden 3 kare gecikmeli takip + savrulma, açı sınırlı (zırhın/kalkanın içinden geçmez).
#   • Darbe alan: geriye sarsılma (stagger) ve kalkan kolunun esnemesi — react(P, g).
import math
import numpy as np
import asker as A

_c = {k: A.CLIPS[k] for k in A.CLIPS}
FR = 1 / 30


def _pw(t, pts):
    """parçalı eğri: [(t, değer, eğim türü)], türler: 'io' yumuşak, 'i' hızlanan, 'o' yavaşlayan, 'l' doğrusal"""
    for (a, va, _), (b, vb, k) in zip(pts, pts[1:]):
        if t <= b:
            u = (t - a) / max(b - a, 1e-9)
            u = min(max(u, 0.), 1.)
            if k == 'io':
                u = u * u * (3 - 2 * u)
            elif k == 'i':
                u = u ** 2.6
            elif k == 'o':
                u = 1 - (1 - u) ** 2.4
            return va + (vb - va) * u
    return pts[-1][1]


# saldırı klibi: darbe klipte t=.5. Film fazı → klip fazı
ATK = [(0., 0., 'l'), (.44, .34, 'io'),          # yavaş, ağır geriye kurma
       (.51, .515, 'i'),                          # 2 kare: patlayıcı iniş (biraz öteye taşar)
       (.545, .50, 'o'),                          # darbe: geri teper ve oturur
       (.585, .50, 'l'),                          # hit-stop (1-2 kare donma)
       (1., 1., 'o')]                             # ağır geri toplama


def warp_atk(t):
    return _pw(t % 1, ATK)


def _vn(x, seed):
    """düğümlü değer gürültüsü (C1 yumuşak), -1..1"""
    i = math.floor(x)
    u = x - i
    h = lambda n: ((math.sin(n * 127.1 + seed * 311.7) * 43758.5453) % 1) * 2 - 1
    w = u * u * (3 - 2 * u)
    return h(i) * (1 - w) + h(i + 1) * w


def _add(P, k, d):
    a = P.get(k, (0, 0, 0))
    P[k] = (a[0] + d[0], a[1] + d[1], a[2] + d[2])


def _twist(P, t):
    """vuruşta kalça düşüşü ve göğsün ters burulması (darbe t≈.5)"""
    j = math.exp(-((t - .50) / .07) ** 2)
    _add(P, 'chest', (-.06 * j, 0, -.16 * j))
    _add(P, 'spine', (-.05 * j, 0, .10 * j))
    _add(P, 'head', (.06 * j, 0, .08 * j))
    return P


def _cape(P, Plag, drag=0.):
    """gecikmeli pelerin, açı sınırlı"""
    for k in ('capeU', 'capeL'):
        if k in Plag:
            x, y, z = Plag[k]
            x = x - drag * (.6 if k == 'capeU' else .9)
            P[k] = (min(max(x, -.95), .30), min(max(y, -.30), .30), min(max(z, -.25), .25))
    return P


def mk_attack(name):
    f = _c[name]

    def g(t, kind):
        w = warp_atk(t)
        P = f(w, kind)
        Pl = f(warp_atk(t - 3 * FR / .9), kind)
        sp = abs(warp_atk(t) - warp_atk(t - FR)) * 30
        _twist(P, w)
        return _cape(P, Pl, min(sp * .12, .45))
    return g


def cheer(t, kind):
    """kılıç hızla kalkar (5 kare), tepede bekler, yavaşça iner"""
    t %= 1
    ph = _pw(t, [(0., .75, 'l'), (.16, 1.25, 'o'), (.42, 1.27, 'l'), (1., 1.75, 'io')])
    P = _c['cheer'](ph, kind)
    Pl = _c['cheer'](_pw((t - 3 * FR / 1.4) % 1, [(0., .75, 'l'), (.16, 1.25, 'o'), (.42, 1.27, 'l'), (1., 1.75, 'io')]), kind)
    j = math.exp(-((t - .12) / .06) ** 2)
    _add(P, 'chest', (-.05 * j, 0, 0))
    return _cape(P, Pl, .25 * j)


def idle(t, kind):
    """sinüssüz bekleme: her döngüde farklı düğümler (birim fazı t'nin tam kısmında saklı değil → döngü içinde 3 düğüm)"""
    s = (t % 1) * 3
    sd = 7.3
    a, b, c = _vn(s, sd), _vn(s * 1.7 + 4, sd + 1), _vn(s * .8 + 9, sd + 2)
    br = _vn(s * 2.4 + 2, sd + 3)
    P = A.Pose(spine=(-.03 + .012 * br, .02 * a, .02 * c), chest=(.015 * br, .01 * a, .04 * c), head=(.03 + .03 * b, .02 * a, .22 * b),
               capeU=(.05 + .03 * br, 0, .03 * a), capeL=(-.03 + .05 * c, 0, .02 * a))
    w = .5 + .5 * a                     # ağırlık hangi bacakta
    A.legs(P, (.05 + .015 * w, 0, 0, .13), (-.04 - .015 * (1 - w), 0, 0, .14), .955 - .008 * abs(a), px=.012 * (w - .5) * 2)
    P = A.carry(P, kind, .4 * c)
    if kind not in ('archer', 'spear', 'banner', 'torch'):
        _add(P, 'wrR', (.12 * _vn(s * 1.3 + 20, sd + 4), 0, 0))     # kılıcın kabzasını oynatır
        _add(P, 'shL', (.06 * max(0, b), 0, 0))                     # kalkanı düzeltir
    return P


def react(P, g):
    """darbe alan asker: g>0 geriye sarsılma (gövde arkaya, kalkan kolu esner), g<0 ileri sekme"""
    _add(P, 'spine', (.22 * g, 0, .06 * g))
    _add(P, 'chest', (.18 * g, 0, -.10 * g))
    _add(P, 'head', (.20 * g, 0, 0))
    _add(P, 'shL', (-.35 * g, 0, 0))
    _add(P, 'elL', (-.40 * g, 0, 0))
    a = P.get('@pelvis', (0, 0, 0))
    P['@pelvis'] = (a[0], a[1] - .07 * g, a[2] - .025 * abs(g))
    return P


def stagger(d):
    """darbeden d sn sonra sarsılma: hızlı geri itilme + sönümlü toparlanma"""
    if d < 0 or d > .9:
        return 0.
    return (1 - math.exp(-d / .025)) * math.exp(-d / .16) * (1.25 + .25 * math.cos(d * 26))


def install():
    for k in ('attack', 'slash'):
        A.CLIPS[k] = mk_attack(k)
    A.CLIPS['cheer'] = cheer
    A.CLIPS['idle'] = idle
