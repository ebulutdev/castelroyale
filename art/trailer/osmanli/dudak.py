# Dudak eşleme: konuşan çekimde her çıktı karesinin ağzını, aynı klibin ağız açıklığı tam o hecenin istediği kadar olan karesinden alır.
# Beden, baş, ışık ve kamera klibin kendi akışında kalır; yalnız dudak+çene, yüze sabitlenmiş yumuşak bir maskeyle taşınır.
#   python dudak.py klip.mp4 diyalog.wav <çekim adı> "metin" baş,son x0,y0,x1,y1 fx0,fy0,fx1,fy1 çıktı.mp4 [--bas=8] [--son=60] [--poz=.0035] [--koyu] [--ciz=kontrol.jpg]
#   (baş,son: cümlenin filmdeki saniyeleri; x: ağız kutusu, f: yüzde sabit kalan bölge = burun/göz; ikisi de 720x1280 klibin ilk karesinde)
import os, subprocess, sys
import cv2
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman as Z
sys.stdout.reconfigure(encoding='utf8')
W, H = 720, 1280
# Türkçe yazıldığı gibi okunur: harf → dudak açıklığı (0 kapalı, 1 tam açık)
AC = dict(a=1., â=.95, e=.74, ı=.45, i=.36, o=.66, ö=.58, u=.32, ü=.30, m=0., b=0., p=0., f=.08, v=.10, y=.26, n=.18, l=.20, r=.26, k=.26, g=.26, ğ=.45, h=.42, s=.14, z=.16, ş=.18, ç=.16, c=.16, j=.16, t=.13, d=.17)
GEN = dict(a=.55, â=.55, e=.72, ı=.75, i=.85, o=.12, ö=.12, u=.05, ü=.05)                 # dudak genişliği (0 yuvarlak, 1 yayık); yazılmayan harf .5
UNLU, STOP, HIS = set('aâeıioöuü'), set('ktpbdgçc'), set('sşzçcjfh')


def oku(f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True).stdout
    return np.frombuffer(r, np.uint8).reshape(-1, H, W, 3)


def harf_zamani(wav, metin, t0, t1, dt=.01):
    """harfleri sese hizalar: ünlü = yüksek enerji, ıslıklı = tiz, patlamalı = sessizlik (süre öncüllü dinamik programlama)"""
    import scipy.io.wavfile as wf
    from scipy.signal import butter, sosfiltfilt
    sr, y = wf.read(wav)
    y = y.astype(float)
    y = y.mean(1) if y.ndim > 1 else y
    i0, i1 = int(t0 * sr), int(t1 * sr)

    def en(a, b):
        z = sosfiltfilt(butter(3, [a, b], 'band', fs=sr, output='sos'), y)
        n = int((t1 - t0) / dt)
        w = int(.012 * sr)
        r = np.array([np.sqrt((z[max(0, int(i0 + (i + .5) * dt * sr) - w):int(i0 + (i + .5) * dt * sr) + w] ** 2).mean()) for i in range(n)])
        return np.clip(r / np.percentile(r, 95), 0, 1.2)
    E, T = en(250, 2800) ** .6, en(3800, min(9000, sr / 2 - 200)) ** .7
    h = [c for c in metin.lower().replace('i̇', 'i') if c in AC or c in ',. …']
    L = []
    for c in h:                                                              # noktalama ve sözcük arası: isteğe bağlı sessizlik
        s = '_' if c in ',. …' else c
        if not (s == '_' and L and L[-1] == '_'):
            L.append(s)
    L = ['_'] + L + (['_'] if L[-1] != '_' else [])
    n = len(E)
    mal = {'u': (1.05 - E).clip(0) ** 2, 'h': .55 * (1 - T).clip(0) ** 2 + .25 * E ** 2, 's': (E - .12).clip(0) ** 2, 'n': .8 * (E - .6) ** 2, '_': 1.3 * E ** 2}
    tur = lambda c: '_' if c == '_' else 'u' if c in UNLU else 's' if c in STOP else 'h' if c in HIS else 'n'
    ort = dict(u=8.5, h=8., s=6., n=5.5, _=5.)
    INF = 1e9
    F = np.full((len(L) + 1, n + 1), INF)
    G = np.zeros((len(L) + 1, n + 1), int)
    F[0, 0] = 0
    for k, c in enumerate(L):
        q = tur(c)
        cs = np.r_[0, np.cumsum(mal[q])]
        lo, hi = (0, 60) if q == '_' else (3, 26)
        for t in range(n + 1):
            if F[k, t] >= INF:
                continue
            for d in range(lo, min(hi, n - t) + 1):
                sp = 0 if q == '_' else .22 * np.log(max(d, 1) / ort[q]) ** 2
                v = F[k, t] + cs[t + d] - cs[t] + sp
                if v < F[k + 1, t + d]:
                    F[k + 1, t + d] = v
                    G[k + 1, t + d] = t
    s, t = [], n
    for k in range(len(L), 0, -1):
        a = G[k, t]
        s.append((L[k - 1], t0 + a * dt, t0 + t * dt))
        t = a
    return s[::-1], E


def hedef(harf, a, b, once=.035):
    """çıktı karelerinin dudak açıklığı: hece açıklıkları kaynaşır, m/b/p'de dudak gerçekten kapanır"""
    dt = .004
    t = np.arange((a - 6) / Z.FPS, (b + 6) / Z.FPS, dt)
    y, g = np.zeros(len(t)), np.full(len(t), .5)
    for c, s, e in harf:
        if c != '_':
            y[(t >= s) & (t < e)] = AC[c]
            g[(t >= s) & (t < e)] = GEN.get(c, .5)
    k = np.exp(-.5 * (np.arange(-40, 41) * dt / .023) ** 2)
    y = np.convolve(y, k / k.sum(), 'same')
    k = np.exp(-.5 * (np.arange(-60, 61) * dt / .050) ** 2)
    g = np.convolve(np.pad(g, 60, 'edge'), k / k.sum(), 'valid')
    for c, s, e in harf:                                                     # dudak ünsüzleri kaynaşmaya yenilmesin
        if c in 'mbp':
            y *= 1 - .92 * np.exp(-.5 * ((t - (s + e) / 2) / .030) ** 2)
    f = (np.arange(a, b) + .5) / Z.FPS + once
    return np.interp(f, t, y), np.interp(f, t, g)


def yuz_izi(V, yz):
    """ilk kareden her kareye yüzün benzerlik dönüşümü (burun/göz/alın noktalarından)"""
    g = [cv2.cvtColor(v, cv2.COLOR_BGR2GRAY) for v in V]
    a, b, c, d = yz
    kut = np.float32([[a, b - .35 * (d - b)], [c, b - .35 * (d - b)], [c, d], [a, d]])
    A, en = [np.float32([[1, 0, 0], [0, 1, 0]])], 999
    lk = lambda x, y, p: cv2.calcOpticalFlowPyrLK(x, y, p, None, winSize=(23, 23), maxLevel=3)
    for i in range(1, len(V)):                                               # her adımda yüz bölgesinde taze noktalar, kareden kareye zincir
        m = np.zeros((H, W), np.uint8)
        cv2.fillConvexPoly(m, cv2.transform(kut[None], A[-1])[0].astype(np.int32), 255)
        p = cv2.goodFeaturesToTrack(g[i - 1], 300, .005, 5, mask=m)
        q, st, _ = lk(g[i - 1], g[i], p)
        r, _, _ = lk(g[i], g[i - 1], q)
        ok = (st[:, 0] == 1) & (np.linalg.norm(r - p, axis=2)[:, 0] < .7)
        M, ic = cv2.estimateAffinePartial2D(p[ok], q[ok], method=cv2.RANSAC, ransacReprojThreshold=1.2)
        en = min(en, int(ic.sum()))
        A.append(np.float32((np.vstack([M, [0, 0, 1]]) @ np.vstack([A[-1], [0, 0, 1]]))[:2]))
    from scipy.ndimage import gaussian_filter1d
    A = np.array(A)
    return gaussian_filter1d(A, .8, axis=0, mode='nearest'), en


def biyik_izi(V, A, ag):
    """üst dudağın yüze göre kayması (baş eğilip dönerken): burun altı–bıyık şeridinin ortanca hareketi"""
    from scipy.ndimage import gaussian_filter1d
    x0, y0, x1, y1 = ag
    w, h = x1 - x0, y1 - y0
    kut = np.float32([[x0, y0 - .75 * h], [x1 - .1 * w, y0 - .75 * h], [x1 - .1 * w, y0 + .22 * h], [x0, y0 + .22 * h]])
    g = [cv2.cvtColor(v, cv2.COLOR_BGR2GRAY) for v in V]
    T = [np.zeros(2)]
    for i in range(1, len(V)):
        m = np.zeros((H, W), np.uint8)
        cv2.fillConvexPoly(m, cv2.transform((kut + np.float32(T[-1]))[None], A[i - 1])[0].astype(np.int32), 255)
        p = cv2.goodFeaturesToTrack(g[i - 1], 200, .004, 4, mask=m)
        q, st, _ = cv2.calcOpticalFlowPyrLK(g[i - 1], g[i], p, None, winSize=(19, 19), maxLevel=3)
        r, _, _ = cv2.calcOpticalFlowPyrLK(g[i], g[i - 1], q, None, winSize=(19, 19), maxLevel=3)
        ok = (st[:, 0] == 1) & (np.linalg.norm(r - p, axis=2)[:, 0] < .7)
        I0, I1 = [cv2.invertAffineTransform(A[k]) for k in (i - 1, i)]
        T.append(T[-1] + np.median(cv2.transform(q[ok], I1)[:, 0] - cv2.transform(p[ok], I0)[:, 0], 0))
    return gaussian_filter1d(np.array(T), 1.5, axis=0, mode='nearest')


MASKE = []                                                                   # denetim için: karelerin dudak maskeleri


def aciklik(V, A, ag, koyu=False):
    """bıyığa sabitlenmiş kutuda dudak rengi (Lab: a − .55·b; sakal ve ten elenir) → alt dudağın indiği yer = açıklık; genişliği"""
    from scipy.ndimage import gaussian_filter1d, median_filter
    x0, y0, x1, y1 = ag
    w, h = x1 - x0, y1 - y0
    X0, Y0, w2, h2 = x0 - int(.1 * w), y0 - int(.10 * h), int(1.2 * w), int(1.45 * h)
    P, D_ = [], []
    for v, M in zip(V, A):
        K = M @ np.float32([[1, 0, X0], [0, 1, Y0], [0, 0, 1]])
        P.append(cv2.warpAffine(v, K, (w2, h2), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP))
        if koyu:                                                             # beyaz sakal: dudak rengi ayrışmaz, ağız içinin koyu alanı ölçülür
            g = cv2.GaussianBlur(cv2.cvtColor(P[-1], cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.1)
            i = np.zeros(g.shape, bool)
            i[int(.10 * h2):int(.62 * h2), int(.12 * w2):int(.72 * w2)] = True
            z = i & (g < .50 * np.median(g[i]))
            X = np.where(z.any(0))[0]
            D_.append((np.mean([z[:, q].argmax() * -1. + h2 - z[::-1, q].argmax() for q in X[int(.2 * len(X)):int(.8 * len(X)) + 1]]) if len(X) else 0, np.ptp(X) if len(X) else 0))      # koyu şeridin kalınlığı
            MASKE.append(z)
            continue
        L = cv2.cvtColor(P[-1], cv2.COLOR_BGR2LAB).astype(np.float32) - 128
        r = cv2.GaussianBlur(L[..., 1] - .55 * L[..., 2], (0, 0), 1.6)
        i = r[int(.08 * h2):int(.8 * h2), int(.05 * w2):int(.75 * w2)]
        a, b = np.percentile(i, [40, 97.5])
        m = cv2.morphologyEx((r > a + .40 * (b - a)).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((13, 7), np.uint8))
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 5), np.uint8))
        n, L, st, ce = cv2.connectedComponentsWithStats(m)
        c0 = (w2 * .42, h2 * .40)
        w_ = lambda i: st[i, 4] * np.exp(-(((ce[i][0] - c0[0]) / (.35 * w2)) ** 2 + ((ce[i][1] - c0[1]) / (.45 * h2)) ** 2))
        k = 1 + int(np.argmax([w_(i) for i in range(1, n)])) if n > 1 else 0
        z = L == k
        for _ in range(2):                                                   # üst ve alt dudak ayrı parçaysa (ağız açıkken) birleştir: yatayda örtüşen, dikeyde yakın lekeler
            for i in range(1, n):
                if not (z & (L == i)).any() and st[i, 4] > .004 * w2 * h2:
                    X = np.where(z.any(0))[0]
                    or_ = min(X.max(), st[i, 0] + st[i, 2]) - max(X.min(), st[i, 0])
                    Yz = np.where(z.any(1))[0]
                    ara = max(st[i, 1] - Yz.max(), Yz.min() - st[i, 1] - st[i, 3])
                    if or_ > .45 * min(st[i, 2], X.max() - X.min()) and ara < .34 * h2 and st[i, 2] > .16 * w2:
                        z |= L == i
        xs = np.where(z.any(0))[0]
        a_, b_ = np.percentile(np.repeat(xs, z.sum(0)[xs]), [3, 97])
        mid = [q for q in np.arange(int(a_ + .25 * (b_ - a_)), int(a_ + .75 * (b_ - a_)) + 1) if z[:, q].any()]
        D_.append((np.median([h2 - z[::-1, q].argmax() for q in mid]), b_ - a_))                          # alt dudağın alt kenarı: kutu üst dudağa sabit, demek ki çene açıklığı
        MASKE.append(z)
    D_ = np.array(D_, float)
    if koyu:                                                                 # ışık yavaşça değişir: kapalı ağzın taban kalınlığını çıkar
        from scipy.ndimage import minimum_filter1d
        D_[:, 0] -= gaussian_filter1d(minimum_filter1d(gaussian_filter1d(D_[:, 0], .7), 25), 5)
    n = lambda z: np.clip((z - np.percentile(z, 5)) / (np.percentile(z, 97) - np.percentile(z, 5) + 1e-6), 0, 1)
    q = np.stack([cv2.resize(p, (30, 22), interpolation=cv2.INTER_AREA).astype(np.float32) for p in P]).reshape(len(P), -1)
    u = np.sqrt(((q[:, None] - q[None]) ** 2).mean(2))
    y = D_[:, 0].copy()
    for i in range(len(y)):                                                  # görünüşçe en yakın 7 karenin ortancasından çok sapan ölçüm hatalıdır
        j = np.argsort(u[i])[1:8]
        o = np.median(D_[j, 0])
        if abs(o - D_[i, 0]) > .22 * (np.percentile(D_[:, 0], 97) - np.percentile(D_[:, 0], 5)):
            y[i] = o
    return n(y), n(gaussian_filter1d(D_[:, 1], 1.)), P


def sec(O, G_, P, e, g, taban, poz=.0035):
    """her çıktı karesi için ağız karesi: açıklık tutsun, komşu kareler birbirine benzesin, poz tabana yakın olsun"""
    m = len(O)
    q = np.stack([cv2.resize(p, (24, 18), interpolation=cv2.INTER_AREA) for p in P]).reshape(m, -1)
    F = np.sqrt(((q[:, None] - q[None]) ** 2).mean(2))
    F = F / np.percentile(F, 95)
    dj = np.abs(np.arange(m)[:, None] - np.arange(m)[None])
    G = .10 * F + .02 * (dj == 0)                                            # aynı karede donup kalma
    y = lambda t: 7 * (O - e[t]) ** 2 + .9 * (G_ - g[t]) ** 2 + poz * np.abs(np.arange(m) - taban[t])
    M, iz = y(0), []
    for t in range(1, len(e)):
        K = M[:, None] + G
        iz.append(K.argmin(0))
        M = K.min(0) + y(t)
    j = [int(M.argmin())]
    for r in iz[::-1]:
        j.append(int(r[j[-1]]))
    return np.array(j[::-1])


def ara_agiz(a, b, q):
    """iki ağız biçiminin arası: optik akışla q kadar a → b"""
    ga, gb = (cv2.cvtColor(x.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY) for x in (a, b))
    d = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    F, B = (cv2.GaussianBlur(d.calc(p, r, None), (0, 0), 2.) for p, r in ((ga, gb), (gb, ga)))
    h, w = ga.shape
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    p = cv2.remap(a, gx - F[..., 0] * q, gy - F[..., 1] * q, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    r = cv2.remap(b, gx - B[..., 0] * (1 - q), gy - B[..., 1] * (1 - q), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return p * (1 - q) + r * q


def tasi(V, A, j, taban, ag, gen=(.66, .86), kay=.10, O=None):
    """ağız bölgesini kaynak kareden taban karenin yüzüne taşır (yumuşak kenar, yerel ışık eşitlemesi; ani açılıp kapanmada ara biçim)"""
    es = [(None, 0.)] * len(j)
    if O is not None:                                                        # dudak bir karede kapalıdan açığa sıçramaz: açıklığı yumuşat, farkı komşu ağız biçimine doğru kapat
        o = O[j]
        y = np.convolve(np.pad(o, 1, 'edge'), [.24, .52, .24], 'valid')
        for t in range(len(j)):
            k = max((x for x in (t - 1, t + 1) if 0 <= x < len(j)), key=lambda x: (o[x] - o[t]) * np.sign(y[t] - o[t]))
            if abs(o[k] - o[t]) > .16 and (o[k] - o[t]) * (y[t] - o[t]) > 0:
                es[t] = (j[k], float(np.clip((y[t] - o[t]) / (o[k] - o[t]), 0, .5)))
    x0, y0, x1, y1 = ag
    cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2 + kay * (y1 - y0), x1 - x0, y1 - y0
    Y, X = np.mgrid[0:H, 0:W].astype(np.float32)
    e3 = lambda M: np.vstack([M, [0, 0, 1]])
    c = []
    for t, k in enumerate(j):
        b = float(taban[t])
        b0 = int(min(len(V) - 1, round(b)))
        T = A[b0]
        f = V[b0].astype(np.float32)
        k2, q2 = es[t]
        if k == b0 and q2 < .04:
            c.append(V[b0])
            continue
        getir = lambda z: cv2.warpPerspective(V[z], e3(A[z]) @ np.linalg.inv(e3(T)), (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)      # taban → kaynak
        s = getir(k)
        if q2 >= .04:
            uc = np.array([[cx - w, cy - h * 1.1], [cx + w, cy + h * 1.1], [cx - w, cy + h * 1.1], [cx + w, cy - h * 1.1]]) @ T[:, :2].T + T[:, 2]
            a0, b0_ = np.clip(uc.min(0), 0, [W, H]).astype(int), np.clip(uc.max(0), 0, [W, H]).astype(int)
            d_ = np.s_[a0[1]:b0_[1], a0[0]:b0_[0]]
            s[d_] = ara_agiz(s[d_], getir(k2)[d_], q2)
        I = np.linalg.inv(e3(T))
        u, v = I[0, 0] * X + I[0, 1] * Y + I[0, 2], I[1, 0] * X + I[1, 1] * Y + I[1, 2]
        r = np.sqrt(((u - cx) / (gen[0] * w)) ** 2 + ((v - cy) / (gen[1] * h)) ** 2)
        m = np.clip((1.12 - r) / .42, 0, 1)
        m = m * m * (3 - 2 * m)
        hal = (np.exp(-((r - 1.02) / .12) ** 2) + 1e-6)[..., None]           # maske kenarında ışık farkı
        d = (hal * (f - s)).sum((0, 1)) / hal.sum((0, 1))
        c.append(np.clip(f * (1 - m[..., None]) + (s + d) * m[..., None], 0, 255).astype(np.uint8))
    return c


if __name__ == '__main__':
    a_ = [a for a in sys.argv[1:] if not a.startswith('--')]
    o_ = dict((a[2:].split('=') + ['1'])[:2] for a in sys.argv[1:] if a.startswith('--'))
    f, wav, ad, metin, sn, ag, yz, cik = a_
    ag, yz = [tuple(map(int, x.split(','))) for x in (ag, yz)]
    a, b = Z.K[ad]
    n = b - a
    V = oku(f)[:int(o_.get('son', 999))]                                     # --son: klibin yalnız ilk şu kadar karesi kullanılsın
    A, iz = yuz_izi(V, yz)
    yer = biyik_izi(V, A, ag)
    A = np.stack([M @ np.float32([[1, 0, x], [0, 1, y], [0, 0, 1]]) for M, (x, y) in zip(A, yer)])                       # yüz izi + üst dudağın kendi kayması
    O, G_, P = aciklik(V, A, ag, 'koyu' in o_)
    harf, _ = harf_zamani(wav, metin, *map(float, sn.split(',')))
    e, ge = hedef(harf, a, b)
    bas = float(o_.get('bas', 0))
    hiz = min(1., (len(V) - 1 - bas) / max(1, n - 1))
    taban = bas + np.arange(n) * hiz
    j = sec(O, G_, P, e, ge, taban, float(o_.get('poz', .0035)))
    C_ = tasi(V, A, j, taban, ag, O=O)
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '8', '-pix_fmt', 'yuv444p', cik], stdin=subprocess.PIPE)
    [p.stdin.write(x.tobytes()) for x in C_]
    p.stdin.close()
    p.wait()
    print(ad, 'kare', len(V), '→', n, '| yüz noktası', iz, '| ağız kayması %.0f px' % np.abs(yer).max(), '| hedef-dudak uyumu %.2f' % np.corrcoef(O[j], e)[0, 1], '| harfler', ' '.join('%s%.2f' % (c, s) for c, s, _ in harf if c != '_'))
    if 'ciz' in o_:
        w, h = ag[2] - ag[0], ag[3] - ag[1]
        s = np.argsort(O)[::max(1, len(O) // 16)][:16]
        ust = np.concatenate([cv2.resize(P[k], (150, 114)).astype(np.uint8) for k in s], 1)              # kapalıdan açığa sıralı ağızlar: ölçüm doğru mu?
        g = np.full((150, ust.shape[1], 3), 255, np.uint8)
        for d, r in ((e, (40, 40, 220)), (O[j], (200, 120, 20))):
            cv2.polylines(g, [np.array([[(i + .5) * g.shape[1] / n, 140 - v * 130] for i, v in enumerate(d)], np.int32)], False, r, 2, cv2.LINE_AA)
        for c, s0, s1 in harf:
            if c != '_':
                cv2.putText(g, {'ı': 'i', 'â': 'a', 'ü': 'u', 'ö': 'o', 'ş': 's', 'ç': 'c', 'ğ': 'g'}.get(c, c), (int(((s0 + s1) / 2 * Z.FPS - a) * g.shape[1] / n) - 6, 147), 0, .5, (0, 0, 0), 1, cv2.LINE_AA)
        q = []
        for t in range(0, n, max(1, n // 30)):
            M = A[int(min(len(V) - 1, round(taban[t])))]
            K = M @ np.float32([[1.6, 0, ag[0] - .3 * w], [0, 1.6 * h / w * 114 / 114, ag[1] - .3 * h], [0, 0, 1]])
            q.append(cv2.resize(cv2.warpAffine(C_[t], K, (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP), (160, 150)))
        q = [np.concatenate(q[i:i + 15], 1) for i in range(0, len(q) // 15 * 15, 15)]
        cv2.imwrite(o_['ciz'], np.concatenate([ust, g] + [cv2.resize(x, (ust.shape[1], 150)) for x in q]), [1, 92])
