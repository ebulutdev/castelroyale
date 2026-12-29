# Kurgu: klipler → hız rampası, vuruşa oturan kamera darbeleri, savurma/yakınlaşma geçişleri, mercek ışığı, renk, gren, yazı
#   python kurgu.py <klip klasörü> <ses.wav> <çıktı.mp4> [--cekim=ad,ad] [--kare=i,j,..→jpg] [--is=6]
import json, math, multiprocessing as mp, os, subprocess, sys
import cv2
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman as Z
import yazi
W, H, FPS = Z.W, Z.H, Z.FPS
ss = lambda a, b, x: (lambda q: q * q * (3 - 2 * q))(min(1., max(0., (x - a) / (b - a))))
TMP = os.environ.get('OSM_TMP', os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'osm', 'kurgu'))

# her çekim: f=klip, bas=kaynak ilk kare, hiz=[(u, kaynak kare/kare)], ol=(ilk, son) ölçek, x/y=(ilk, son) kayma (kare genişliğine oranla),
# don=(ilk, son) derece, gir/cik=geçiş, el=elde kamera, vur=vuruş darbesi, isik=mercek parlaması (x, y, güç), renk=ayar
C = {}


def ayar_yukle(yol):
    ns = {}
    exec(open(yol, encoding='utf-8').read(), ns)
    C.update(ns['C'])


# ---------------------------------------------------------------- kaynak
def coz(f, w=720, h=1280):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={w}:{h}:flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8).reshape(-1, h, w, 3)
    assert len(a), f + r.stderr.decode()[:400]
    return a


def akis_cifti(a, i, akis):
    """i ↔ i+1 kareleri arasındaki iki yönlü optik akış (son iki çift bellekte)"""
    if i not in akis:
        g0, g1 = (cv2.cvtColor(a[k], cv2.COLOR_BGR2GRAY) for k in (i, i + 1))
        d = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        d.setFinestScale(1)
        d.setVariationalRefinementIterations(8)
        while len(akis) > 1:
            akis.pop(next(iter(akis)))
        F, B = [d.calc(p, r, None) for p, r in ((g0, g1), (g1, g0))]
        gx, gy = izgara(*g0.shape)
        son = []
        for A_, C_ in ((F, B), (B, F)):         # gidiş-dönüş tutmuyorsa (örtülme, ince nesne) akışa güvenme: orada kare yerinde kalsın, kenarlar eğilmesin
            g = cv2.remap(C_, gx + A_[..., 0], gy + A_[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            e = np.hypot(*np.moveaxis(A_ + g, 2, 0))
            k = np.clip((e - 1. - .06 * np.hypot(A_[..., 0], A_[..., 1])) / 2.2, 0, 1)
            k = cv2.GaussianBlur(cv2.dilate(k, np.ones((5, 5), np.uint8)), (0, 0), 2.5)
            son.append(A_ * (1 - k)[..., None])
        akis[i] = son
    return akis[i]


_izg = {}


def izgara(h, w):
    if (h, w) not in _izg:
        _izg[h, w] = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    return _izg[h, w]


def arakare(a, q, akis):
    """kesirli kaynak karesi: iki komşu kare akışla ortada buluşturulur; anlaşamadıkları yerde yalnız yakın olan kullanılır (hayalet kopya çıkmaz)"""
    q = float(min(max(q, 0), len(a) - 1))
    i = int(q)
    f = q - i
    if f < .06 or i + 1 >= len(a):
        return a[i]
    if f > .94:
        return a[i + 1]
    F, B = akis_cifti(a, i, akis)
    h, w = a.shape[1:3]
    gx, gy = izgara(h, w)
    p = cv2.remap(a[i], gx - F[..., 0] * f, gy - F[..., 1] * f, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    r = cv2.remap(a[i + 1], gx - B[..., 0] * (1 - f), gy - B[..., 1] * (1 - f), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    d = cv2.blur(cv2.absdiff(p, r), (7, 7)).max(2).astype(np.float32)
    c = np.clip((d - 9) / 16, 0, 1)
    k = (f * (1 - c) + ss(.42, .58, f) * c)[..., None]
    return (p * (1 - k) + r * k + .5).astype(np.uint8)


def hizli(a, q, v, akis):
    """hızlandırılmış akış: örtücü açıkken geçen sürenin tamamı, akış boyunca sık örneklenir → film kamerasının hareket izi"""
    u = v * .5
    F = akis_cifti(a, int(min(max(q, 0), len(a) - 2)), akis)[0]
    n = int(min(12, max(3, round(np.percentile(np.abs(F[::8, ::8]).max(2), 97) * u / 2.2))))
    top = np.zeros(a.shape[1:], np.float32)
    for j in range(n):
        top += arakare(a, q + u * j / (n - 1), akis)
    return (top / n + .5).astype(np.uint8)


def ucus(src, P, q, v, on):
    """hızlı harita uçuşu: örtücü açıkken kameranın gerçek yolu (zemin düzleminin dönüşümleri) boyunca örnekle; kopya kopya iz kalmaz"""
    from scipy.linalg import expm, logm
    h, w = src.shape[1:3]
    S = np.diag([w / 720, w / 720, 1.])
    n = int(min(16, max(4, round(v * .5 * 6))))
    top = np.zeros((h, w, 3), np.float32)
    for j in range(n):
        t = float(min(max(q + v * .5 * j / (n - 1), 0), len(src) - 1.001))
        k = int(t)
        if k not in on:
            T = P[k + 1] @ np.linalg.inv(P[k])
            on[k] = np.real(logm(T / np.cbrt(np.linalg.det(T))))
        M = S @ np.real(expm(on[k] * (t - k))) @ np.linalg.inv(S)
        top += cv2.warpPerspective(src[k], M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    return (top / n).astype(np.uint8)


# ---------------------------------------------------------------- kamera
def gurultu(t, s):
    return sum(math.sin(t * w + s * k) * a for w, k, a in ((1.9, 1.3, .5), (3.7, 2.9, .3), (7.1, 4.7, .14), (12.3, 7.9, .06)))


def poz(c, a, b, i):
    """i (kesirli film karesi) anındaki dönüşüm: ölçek, dx, dy, açı"""
    u = min(1., max(0., (i - a) / max(1, b - a)))
    e = u if c.get('duz') else ss(0, 1, u) * .5 + u * .5
    o0, o1 = c.get('ol', (1., 1.05))
    s = o0 * (o1 / o0) ** e
    x = c.get('x', (0, 0))[0] * (1 - e) + c.get('x', (0, 0))[1] * e
    y = c.get('y', (0, 0))[0] * (1 - e) + c.get('y', (0, 0))[1] * e
    r = c.get('don', (0, 0))[0] * (1 - e) + c.get('don', (0, 0))[1] * e
    t = i / FPS
    el = c.get('el', .0)
    x += gurultu(t, 1.) * .0030 * el
    y += gurultu(t, 5.) * .0036 * el
    r += gurultu(t * .8, 9.) * .16 * el
    v = c.get('vur', 0.)
    if v:                                       # şarkının vuruşunda küçük yakınlaşma + sarsıntı
        for q in Z.VURUS:
            d = t - q
            if -.001 <= d < .5:
                k = math.exp(-d / .085) * v
                s *= 1 + .040 * k
                x += math.sin(d * 95 + q * 7) * .0050 * k
                y += math.cos(d * 83 + q * 3) * .0060 * k
    for d, g in ((i - a, c.get('gir', 'kes')), (b - i, c.get('cik', 'kes'))):
        giris = d == i - a
        n = 6. if giris else 5.
        if d < n:
            k = (1 - d / n) ** 2.4 if giris else (1 - d / n) ** 3
            yon = -1 if giris else 1
            if g in ('sola', 'saga'):           # savururken hafif yakınlaş: kare kenarının dışı (ayna görüntüsü) görünmesin
                s *= 1 + min(.38, 1.95 * k)
            elif g in ('yukari', 'asagi'):
                s *= 1 + min(.30, 1.12 * k)
            if g == 'sola':
                x -= yon * k * .95
            elif g == 'saga':
                x += yon * k * .95
            elif g == 'yukari':
                y -= yon * k * .95
            elif g == 'asagi':
                y += yon * k * .95
            elif g == 'ileri':                  # içinden geçme: A büyür, B büyükten oturur
                s *= 1 + k * (.55 if giris else 1.2)
                r += yon * k * 5
            elif g == 'geri':
                s *= 1 + k * (1.1 if giris else .45)
                r -= yon * k * 6
    return max(s, 1.0), x, y, r


def mat(p, w, h):
    s, x, y, r = p
    k = W / w * s
    c, d = math.cos(math.radians(r)) * k, math.sin(math.radians(r)) * k
    return np.array([[c, -d, W / 2 + x * W - c * w / 2 + d * h / 2], [d, c, H / 2 + y * W - d * w / 2 - c * h / 2]], np.float32)


def cek(src, c, a, b, i):
    """hareket bulanıklığı: örtücü açıkken kameranın gerçek yolu boyunca örnekle"""
    h, w = src.shape[:2]
    p0, p1 = poz(c, a, b, i), poz(c, a, b, i + .5)
    yol = math.hypot(p1[1] - p0[1], p1[2] - p0[2]) * W + abs(p1[0] / p0[0] - 1) * 900 + abs(p1[3] - p0[3]) * 14
    n = int(min(24, max(1, round(yol / 5))))
    fl = cv2.INTER_LANCZOS4 if n == 1 else cv2.INTER_LINEAR
    if n == 1:
        return cv2.warpAffine(src, mat(p0, w, h), (W, H), flags=fl, borderMode=cv2.BORDER_REFLECT_101).astype(np.float32) / 255
    top = np.zeros((H, W, 3), np.float32)
    for j in range(n):
        top += cv2.warpAffine(src, mat(poz(c, a, b, i + .5 * j / (n - 1)), w, h), (W, H), flags=fl, borderMode=cv2.BORDER_REFLECT_101)
    kx, ky = (int(abs(p1[j] - p0[j]) * W / (n - 1)) for j in (1, 2))      # savurma: örnekler arasındaki boşluğu da doldur (kopya kopya iz kalmasın)
    if max(kx, ky) > 3:
        top = cv2.blur(cv2.blur(top, (kx | 1, ky | 1), borderType=cv2.BORDER_REFLECT_101), ((kx // 2) | 1, (ky // 2) | 1), borderType=cv2.BORDER_REFLECT_101)
    return top / (255. * n)


# ---------------------------------------------------------------- görüntü işleme (BGR, 0..1)
def keskin(x, g=.55):
    k = cv2.GaussianBlur(x, (0, 0), 1.3)
    d = x - k
    k2 = cv2.GaussianBlur(x, (0, 0), 3.2)
    return x + np.clip(d * g, -.06, .06) + np.clip((k - k2) * g * .35, -.04, .04)


def egri(x, kon=.18, gam=1.):
    x = np.clip(x, 0, 1.4)
    if gam != 1.:
        x = np.power(x, gam)
    s = x * x * (3 - 2 * np.minimum(x, 1.2))
    return x * (1 - kon) + s * kon


def renkle(x, c):
    k = dict(kon=.16, doy=1.04, sic=.0, gam=1., par=1.)
    k.update(c.get('renk', {}))
    x = egri(x * k['par'], k['kon'], k['gam'])
    y = (x @ np.array([.114, .587, .299], np.float32))[..., None]
    x = y + (x - y) * k['doy']
    # gölgede hafif çelik mavisi, ışıkta altın (bütün kaynakları tek filme bağlar)
    g, i_ = np.clip(1 - y * 2.6, 0, 1), np.clip(y * 1.6 - .5, 0, 1)
    x = x + g * np.array([.010, .003, -.006], np.float32) + i_ * np.array([-.018 - .03 * k['sic'], .002, .014 + .02 * k['sic']], np.float32)
    return x


def parla(x, gu=.16, cizgi=.10):
    """ışık taşması + yatay anamorfik çizgi (mercek yansıması)"""
    k = cv2.resize(x, (W // 6, H // 6), interpolation=cv2.INTER_AREA)
    y = k.max(2, keepdims=True)
    m = np.clip((y - .80) / .24, 0, 1) ** 1.5
    p = k * m
    b1, b2 = cv2.GaussianBlur(p, (0, 0), 5), cv2.GaussianBlur(p, (0, 0), 20)
    ck = np.clip((y - .93) / .10, 0, 1) ** 2 * k
    c = cv2.blur(cv2.blur(ck, (101, 1)), (61, 3))
    e = b1 * .55 * gu + b2 * gu * np.array([.62, .86, 1.12], np.float32) + c * cizgi * np.array([1.25, .92, .62], np.float32)
    return x + cv2.resize(e, (W, H), interpolation=cv2.INTER_LINEAR) * (1 - np.clip(x, 0, 1) * .75)


_iz = {}


def mercek(x, px, py, g):
    """güneş merceğe vurur: hayalet halkalar + sıcak sızıntı; merkeze göre kayar"""
    if g <= .004:
        return x
    w, h = W // 4, H // 4
    if 'g' not in _iz:
        _iz['g'] = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    X, Y = _iz['g']
    e = np.zeros((h, w, 3), np.float32)
    sx, sy = px * w, py * h
    cx, cy = w / 2, h / 2
    d = np.hypot(X - sx, Y - sy) / w
    e += (np.exp(-d / .20) * .55 + np.exp(-(d / .05) ** 2) * .5)[..., None] * np.array([.42, .72, 1.], np.float32)
    e += (np.exp(-np.abs(Y - sy) / (h * .0045)) * np.exp(-np.abs(X - sx) / (w * .42)) * .45)[..., None] * np.array([.95, .80, .70], np.float32)
    for k, r, a, ren in ((-.35, .055, .10, (.35, .75, 1.)), (-.72, .10, .055, (.9, .75, .35)), (.42, .030, .13, (.4, .9, .9)), (-1.25, .17, .040, (.35, .55, 1.)), (.72, .018, .16, (1., .8, .5))):
        q = np.hypot(X - (cx + (sx - cx) * k), Y - (cy + (sy - cy) * k)) / w
        e += (np.clip((r - q) / .008, 0, 1) * (.35 + .65 * np.clip(q / r, 0, 1) ** 3) * a)[..., None] * np.array(ren, np.float32)
    e = cv2.resize(cv2.GaussianBlur(e, (0, 0), 1.2), (W, H), interpolation=cv2.INTER_LINEAR) * g
    return x + e * (1 - np.clip(x, 0, 1) * .8)


def fbm(w, h, t, tohum=0, okt=5, f0=2.6):
    """zamanla akan bulutsu gürültü (toz/bulut perdesi)"""
    r = np.random.default_rng(tohum)
    y = np.zeros((h, w), np.float32)
    top = 0
    for o in range(okt):
        k = f0 * 2 ** o / w                      # hücre/piksel; her oktav kendi açısında döner (ızgara izi kalmaz)
        n = int(k * math.hypot(w, h)) + 6
        a, b = r.random((2, n, n), np.float32)
        q = .5 - .5 * math.cos(min(1, max(0, t)) * math.pi)
        g = a * (1 - q) + b * q
        c_, s_ = math.cos(.6 + o * 1.1) * k, math.sin(.6 + o * 1.1) * k
        M_ = np.array([[c_, -s_, n / 2 - c_ * w / 2 + s_ * h / 2 + .35 * math.sin(t * 2.1 + o)], [s_, c_, n / 2 - s_ * w / 2 - c_ * h / 2 + .6 * t]], np.float32)
        y += cv2.warpAffine(g, M_, (w, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT_101) * .5 ** o
        top += .5 ** o
    return y / top


def perde(x, k, t, renk0, renk1, tohum=3):
    """toz/bulut perdesi: k = 0 açık, 1 tam kaplı. Kabarık biçim + soldan gelen güneşle kendi gölgesi"""
    if k <= .002:
        return x
    w, h = W // 4, H // 4
    n = fbm(w, h, t, tohum, 6, 2.2)
    n2 = fbm(w, h, t * 1.4 + .2, tohum + 9, 5, 1.3)
    v = np.clip((n * .55 + n2 * .45 - .28) / .44, 0, 1)
    a = np.clip((v - (1 - k) * 1.25 + .25) / .40, 0, 1)
    a = a * a * (3 - 2 * a)
    a = np.maximum(a, ss(.88, 1., k))
    y = cv2.GaussianBlur(n * .62 + n2 * .38, (0, 0), 1.2)
    g = np.zeros_like(y)
    for d, ag in ((5, .5), (13, .32), (30, .18)):               # ışık yönünde yoğunluk farkı = kabarıklığın aydınlık yüzü
        g += ag * (y - cv2.warpAffine(y, np.float32([[1, 0, d], [0, 1, d * .8]]), (w, h), borderMode=cv2.BORDER_REFLECT_101)) / (.018 + .0016 * d)
    sh = np.clip(.52 + .42 * np.tanh(g * .55) + (v - .5) * .30, 0, 1)[..., None]
    c = np.array(renk0, np.float32) * (1 - sh) + np.array(renk1, np.float32) * sh
    a = cv2.resize(a, (W, H), interpolation=cv2.INTER_CUBIC)[..., None].clip(0, 1)
    c = cv2.resize(c, (W, H), interpolation=cv2.INTER_CUBIC)
    return x * (1 - a) + c * a


_gr = []


def gren(x, i, g=.020):
    if not _gr:
        r = np.random.default_rng(5)
        for _ in range(4):
            a = r.standard_normal((H + 128, W + 128), np.float32)
            _gr.append(cv2.GaussianBlur(a, (0, 0), .75) * 1.7)
    r = np.random.default_rng(i * 7 + 1)
    a, b = r.integers(0, 128, 2)
    y = (x @ np.array([.114, .587, .299], np.float32))
    k = _gr[i % 4][a:a + H, b:b + W] * g * (.35 + 1.2 * np.sqrt(np.clip(y, 0, 1)) * (1 - np.clip(y, 0, 1) * .75))
    return x + k[..., None]


def kose(x, g=.20):
    if 'v' not in _iz:
        X, Y = np.meshgrid(np.linspace(-1, 1, W, dtype=np.float32), np.linspace(-1, 1, H, dtype=np.float32))
        _iz['v'] = (np.clip((X * X * .75 + Y * Y * .85 - .45) / 1.15, 0, 1) ** 1.4)[..., None]
    return x * (1 - g * _iz['v'])


# ---------------------------------------------------------------- çekim
def kaynak_zamani(c, n):
    """hız eğrisini tümle: her film karesinin kaynak karesi"""
    v = c.get('hiz', [(0, 1.), (1, 1.)])
    u = (np.arange(n * 8) + .5) / (n * 8)
    q = np.interp(u, *zip(*v)) / 8
    return c.get('bas', 0) + np.r_[0, np.cumsum(q)][:-1][::8], np.interp((np.arange(n) + .5) / n, *zip(*v))


def cekim(ad, klasor, yaz, sec=None):
    a, b = Z.K[ad]
    c = C[ad]
    if c.get('kareler'):                        # render kareleri klasörü (jpg/png)
        import glob
        fs = sorted(glob.glob(c['kareler']))
        src = None
    else:
        yol = os.path.join(klasor, c['f'] + '.mp4')
        dudakli = c.get('dudak') and os.path.exists(yol.replace('.mp4', '_d.mp4'))              # konuşan çekim: ağzı hecelere oturtulmuş sürüm (dudak.py)
        if dudakli:
            yol = yol.replace('.mp4', '_d.mp4')
        if not os.path.exists(yol) and c.get('yedek'):          # klip henüz yoksa ana kareyle taslak
            k = cv2.imread(os.path.join(klasor, '..', c['yedek']))
            src = cv2.resize(k, (720, 1280), interpolation=cv2.INTER_AREA)[None].repeat(2, 0)
        else:
            src = coz(yol, *c.get('boy', (720, 1280)))
        fs = None
    yol_ = os.path.join(klasor, c['yol']) if c.get('yol') else None
    P = np.load(yol_) if yol_ and os.path.exists(yol_) else None
    if c.get('ters'):
        src = src[::-1]
        P = P[::-1] if P is not None else None
    qs, vs = kaynak_zamani(c, b - a)
    if c.get('f') and dudakli:                  # kare kare çekimin kendi uzunluğunda
        qs, vs = np.arange(b - a, dtype=float), np.ones(b - a)
    akis = {}
    for i in range(a, b):
        if sec and i not in sec:
            continue
        q, v = qs[i - a], abs(vs[i - a])
        if fs:
            k = cv2.imread(fs[int(min(len(fs) - 1, max(0, round(q))))])
        elif P is not None:
            k = ucus(src, P, q, v, akis)
        elif v > 1.25:                          # hızlı akış: doğal hareket izi
            k = hizli(src, q, v, akis)
        else:                                   # normal hız: ham kare; ağır çekim: akışla ara kare
            k = arakare(src, round(q) if abs(v - 1) < .13 else q, akis)
        x = cek(k, c, a, b, i)
        x = keskin(x, c.get('keskin', .55))
        x = renkle(x, c)
        u = (i - a) / (b - a)
        for f in c.get('fx', ()):
            x = f(x, u, i, sys.modules[__name__])
        x = parla(x, *c.get('parla', (.16, .10)))
        if 'isik' in c:
            px, py, g = c['isik'][:3]
            dx, dy = c['isik'][3:5] if len(c['isik']) > 3 else (0, 0)
            x = mercek(x, px + dx * u, py + dy * u, g * (.85 + .15 * math.sin(i * .9)) * (1 if c.get('isik_ani') else ss(0, .15, u) if c.get('gir', 'kes') == 'kes' else ss(.08, .30, u)))
        t = i / FPS
        # vuruş parlaması: drop ve seçili kesmeler
        for q_, g, d_ in c.get('flas', ()):
            d = t - q_
            if d >= -.001:
                k_ = g * math.exp(-d / d_)
                x = x * (1 + .8 * k_) + np.array([.55, .80, 1.], np.float32) * k_ * .55
        x = kose(x, c.get('kose', .20))
        x = np.clip(x, 0, None)
        x = np.where(x > .82, .82 + .18 * np.tanh((x - .82) / .18), x).astype(np.float32)      # yumuşak beyaz
        x = gren(x, i, c.get('gren', .011))
        x = np.ascontiguousarray(x)
        yazi.bas(x, i)
        yaz(i, (np.clip(x, 0, 1) * 255 + np.random.default_rng(i).random((H, W, 1), np.float32)).clip(0, 255).astype(np.uint8))


def isci(arg):
    ad, klasor, ayar, tek = arg
    cv2.setNumThreads(3)
    ayar_yukle(ayar)
    os.makedirs(TMP, exist_ok=True)
    if tek:
        a, b = Z.K[ad]
        sec = [i for i in tek if a <= i < b]
        if sec:
            cekim(ad, klasor, lambda i, k: cv2.imwrite(f'{TMP}/k{i:04d}.jpg', k, [cv2.IMWRITE_JPEG_QUALITY, 93]), sec)
        return ad
    f = f'{TMP}/{ad}.mp4'
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '9',
                          '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', f], stdin=subprocess.PIPE)
    cekim(ad, klasor, lambda i, k: p.stdin.write(k.tobytes()))
    p.stdin.close()
    assert p.wait() == 0
    return ad


def main():
    A = [x for x in sys.argv[1:] if not x.startswith('--')]
    O = dict(x[2:].split('=', 1) for x in sys.argv[1:] if x.startswith('--') and '=' in x)
    klasor, ses, cikti = A[:3]
    ayar = O.get('ayar', os.path.join(D, 'cekimler.py'))
    ayar_yukle(ayar)
    adlar = [k[0] for k in Z.KESME if k[0] in C]
    sec = O['cekim'].split(',') if 'cekim' in O else adlar
    tek = [int(x) for x in O['kare'].split(',')] if 'kare' in O else None
    with mp.Pool(int(O.get('is', 5))) as P:
        for ad in P.imap_unordered(isci, [(s, klasor, ayar, tek) for s in sec if not tek or any(Z.K[s][0] <= i < Z.K[s][1] for i in tek)]):
            print('çekim', ad, flush=True)
    if tek or '--montajsiz' in sys.argv:
        return
    L = f'{TMP}/liste.txt'
    open(L, 'w').write(''.join(f"file '{TMP}/{k[0]}.mp4'\n".replace('\\', '/') for k in Z.KESME))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', L, '-i', ses, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-maxrate', '28M', '-bufsize', '40M',
                    '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p', '-g', '48', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                    '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-t', '39', '-movflags', '+faststart', cikti], check=True)
    print('bitti', cikti, round(os.path.getsize(cikti) / 1e6, 1), 'MB')


if __name__ == '__main__':
    main()
