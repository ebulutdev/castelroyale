# Açılış filmi v5 — son işlem (doğrusal ışıkta): toz, nefes ve sis zerreleri (derinliğe göre), güneş huzmesi, mercek yansıması, ışık taşması, hafif gren; AgX tablosu.
#   python art/intro/v5/isle.py resim <kare.npz …> [cik=klasör] [en=960] [gpu=1]        → PNG (gözden geçirme ve kahraman görsel)
#   python art/intro/v5/isle.py film <çıktı.mkv> [gpu=1] [bas=0] [son=259]              → 10 bit ana kopya (x265 kayıpsıza yakın)
# gpu=1 yalnız gpu_kilit.py altında kullanılır.
import os, sys, math, subprocess, time
import numpy as np, torch, torch.nn.functional as F
GEC = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5'); GUNES_AZ, GUNES_EL = -4.0, 8.5; ALT, UST = -12.47393, 6.5
BAS = {1: 0, 2: 50, 3: 106, 4: 194}; TOPLAM = 260; D = 'cpu'; UZAK = 9000.
GUN = np.array((math.cos(math.radians(GUNES_EL)) * math.sin(math.radians(GUNES_AZ)), math.cos(math.radians(GUNES_EL)) * math.cos(math.radians(GUNES_AZ)), math.sin(math.radians(GUNES_EL))))
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)); T = lambda a: torch.tensor(np.asarray(a, np.float32), device=D)
cekim = lambda f: 4 if f >= BAS[4] else 3 if f >= BAS[3] else 2 if f >= BAS[2] else 1


def lut(x, ad='orta'):
    global _L
    if '_L' not in globals(): _L = {}
    L = _L.get(ad); L = L if L is not None else _L.setdefault(ad, T(np.load(os.path.join(GEC, f'lut_{ad}.npy'))).permute(3, 0, 1, 2)[None])
    c = ((torch.log2(x.clamp(min=1e-9) / .18) - ALT) / (UST - ALT)).clamp(0, 1) * 2 - 1; return F.grid_sample(L, c[None, None], mode='bilinear', padding_mode='border', align_corners=True)[0, :, 0].permute(1, 2, 0)


def bulanik(x, s):
    """Ayrık Gauss (h, w, k)"""
    n = max(1, int(s * 3)); k = torch.exp(-.5 * (torch.arange(-n, n + 1, device=D, dtype=x.dtype) / s) ** 2); k = k / k.sum(); c = x.shape[2]; y = x.permute(2, 0, 1)[None]; y = F.conv2d(F.pad(y, (n, n, 0, 0), 'replicate'), k.view(1, 1, 1, -1).expand(c, 1, 1, -1), groups=c); return F.conv2d(F.pad(y, (0, 0, n, n), 'replicate'), k.view(1, 1, -1, 1).expand(c, 1, -1, 1), groups=c)[0].permute(1, 2, 0)


kucult = lambda x, h, w: F.interpolate(x.permute(2, 0, 1)[None], (h, w), mode='area')[0].permute(1, 2, 0)
buyut = lambda x, h, w: F.interpolate(x.permute(2, 0, 1)[None], (h, w), mode='bicubic', align_corners=False)[0].permute(1, 2, 0)


def gurultu(P, t):
    """Yumuşak 3B gürültü (dalga toplamı), −1..1 dolayı"""
    r = np.random.default_rng(t); s = 0; a = 1.; fr = 1.
    for _ in range(4):
        for _ in range(3): k = r.normal(size=3); k = k / np.linalg.norm(k) * 2 * math.pi * fr; s = s + a * torch.sin((P * T(k)).sum(-1) + float(r.uniform(0, 6.28)) + 1.2 * torch.sin((P * T(k[[1, 2, 0]] * .7)).sum(-1)))
        a *= .55; fr *= 2.1
    return s / 3.4


class Bakis:
    def __init__(s, k, mm, h, w): s.k, s.R, s.p, s.f, s.h, s.w = k, k[:3, :3] / np.linalg.norm(k[:3, :3], axis=0), k[:3, 3], mm / 36 * w, h, w
    def yon(s, d): v = s.R.T @ d; return (None if v[2] > -1e-3 else (s.w / 2 + v[0] / -v[2] * s.f, s.h / 2 - v[1] / -v[2] * s.f))
    def nokta(s, P): v = (np.asarray(P) - s.p) @ s.R; return s.w / 2 + v[:, 0] / -v[:, 2] * s.f, s.h / 2 - v[:, 1] / -v[:, 2] * s.f, -v[:, 2]
    def isin(s): y, x = torch.meshgrid(torch.arange(s.h, device=D) + .5, torch.arange(s.w, device=D) + .5, indexing='ij'); d = torch.stack([(x - s.w / 2) / s.f, -(y - s.h / 2) / s.f, -torch.ones_like(x)], -1); n = d.norm(dim=-1, keepdim=True); return (d @ T(s.R.T)), n[..., 0]


def zerre(x, z, B, P, r, op, renk, kat=1.0, tohum=0, don=0., yum=.6, boz=.55, bk=1., gen=2.6):
    """Toz/buhar öbekleri: P n×3 dünya, r yarıçap m, op yoğunluk 0..1, renk (n×3 ya da 3) ışınım. Yarı çözünürlükte toplanır, uzaklığa göre yumuşak kesilir."""
    if not len(P): return x
    H, W = x.shape[:2]; h, w = H // 2, W // 2; X, Y, d = B.nokta(P); X, Y = X * w / W, Y * h / H; R = r * B.f * (w / W) / np.maximum(d, .05); k = (d > .12) & (X > -R) & (X < w + R) & (Y > -R) & (Y < h + R) & (op > .002)
    if not k.any(): return x
    dl = np.geomspace(max(.1, d[k].min() * .97), d[k].max() * 1.03, 14); us = torch.log(kucult(z[..., None].clamp(max=2000.), h, w)[..., 0].clamp(min=.05)); adm = math.log(dl[1] / dl[0]); gen = max(1.0, gen * w / 960); M_ = [bulanik(((us - math.log(q)) / max(adm * yum, .02) + .5).clamp(0, 1)[..., None], gen)[..., 0] for q in dl]          # derinlik gürültülü (mercek ve hareket bulanıklığı): görünürlük dilim dilim yumuşatılır
    A = torch.zeros((h, w), device=D); C = torch.zeros((h, w, 3), device=D); renk = np.broadcast_to(np.asarray(renk, float), (len(P), 3)); rr = np.random.default_rng(tohum); gz = _doku(tohum); fa = rr.uniform(0, 1, (len(P), 3))
    for i in np.nonzero(k)[0]:
        q = R[i]; x0, x1, y0, y1 = max(0, int(X[i] - q)), min(w, int(X[i] + q) + 2), max(0, int(Y[i] - q)), min(h, int(Y[i] + q) + 2)
        if x1 <= x0 or y1 <= y0: continue
        u, v = torch.meshgrid((torch.arange(y0, y1, device=D) + .5 - Y[i]) / q, (torch.arange(x0, x1, device=D) + .5 - X[i]) / q, indexing='ij'); m = u * u + v * v; a = fa[i, 2] * 6.283 + don * (fa[i, 1] - .5); cu, su = math.cos(a), math.sin(a); g = F.grid_sample(gz, torch.stack([((u * su + v * cu) * .33 * bk + fa[i, 0] * 2 - 1), ((u * cu - v * su) * .33 * bk + fa[i, 1] * 2 - 1)], -1)[None], mode='bilinear', padding_mode='reflection', align_corners=False)[0, 0]
        s = min(12.999, max(0., math.log(d[i] / dl[0]) / adm)); j = int(s); gor = M_[j][y0:y1, x0:x1] * (1 - s + j) + M_[j + 1][y0:y1, x0:x1] * (s - j); e = (1 - (m + boz * (g - .45) * 1.6).clamp(0, 1)) ** 1.6 * (1 - m).clamp(0, 1) * float(op[i]) * gor; A[y0:y1, x0:x1] += e; C[y0:y1, x0:x1] += e[..., None] * T(renk[i])
    al = 1 - torch.exp(-A * kat); c = C / A.clamp(min=1e-5)[..., None]; al, c = buyut(al[..., None], H, W).clamp(0, 1), buyut(c, H, W).clamp(min=0); return x * (1 - al) + c * al


_dk = {}
def _doku(t):
    if t not in _dk:
        r = torch.Generator().manual_seed(t); s = 0; a = 1.
        for n in (4, 8, 16, 32, 64, 128): s = s + a * F.interpolate(torch.rand((1, 1, n, n), generator=r), (512, 512), mode='bicubic', align_corners=False); a *= .58
        s = (s - s.min()) / (s.max() - s.min()); _dk[t] = s.to(D)
    return _dk[t]


def huzme(x, z, B, guc):
    """Güneşin çevresindeki parlak gökten ekranda dışa yayılan ışık huzmesi; önündeki her şey gölge bırakır"""
    g = B.yon(GUN)
    if g is None or guc <= 0: return x
    H, W = x.shape[:2]; h, w = H // 4, W // 4; gx, gy = g[0] * w / W, g[1] * h / H; uz = max(abs(gx / w - .5), abs(gy / h - .5)); sol = float(1 - ss(.75, 1.25, uz))
    if sol <= 0: return x
    ac = (B.isin()[0] / B.isin()[1][..., None] @ T(GUN)).clamp(0, 1); par = (x.clamp(max=3.5) * (z > UZAK * .6)[..., None] * (ac ** 26)[..., None]); q = kucult(par, h, w); v, u = torch.meshgrid(torch.arange(h, device=D) + .5, torch.arange(w, device=D) + .5, indexing='ij'); s = torch.zeros_like(q); top = 0
    for i in range(72):
        t = i / 72 * .94; a = (1 - i / 72) ** 1.35; top += a; s += a * F.grid_sample(q.permute(2, 0, 1)[None], torch.stack([(u + (gx - u) * t) / w * 2 - 1, (v + (gy - v) * t) / h * 2 - 1], -1)[None], mode='bilinear', padding_mode='zeros', align_corners=False)[0].permute(1, 2, 0)
    s = bulanik(s / top, 1.6); return x + buyut(s, H, W).clamp(min=0) * guc * sol * T([1., .80, .55]) * buyut(bulanik(kucult((.35 + .65 * (1 - torch.exp(-z / 40.)))[..., None], h, w), 6. * w / 480), H, W)


def mercek(x, z, B, guc):
    """Ölçülü mercek yansıması: yatay ışık çizgisi ve eksen boyunca birkaç soluk halka (güneş açıkken)"""
    g = B.yon(GUN)
    if g is None or guc <= 0: return x
    H, W = x.shape[:2]; gx, gy = g
    if not (-W * .1 < gx < W * 1.1 and -H * .1 < gy < H * 1.1): return x
    r = int(W * .012); X0, Y0 = int(np.clip(gx, r, W - r - 1)), int(np.clip(gy, r, H - r - 1)); acik = float((z[Y0 - r:Y0 + r + 1, X0 - r:X0 + r + 1] > UZAK * .6).float().mean()) * guc
    if acik < .01: return x
    h, w = H // 2, W // 2; v, u = torch.meshgrid((torch.arange(h, device=D) + .5) * 2, (torch.arange(w, device=D) + .5) * 2, indexing='ij'); s = torch.zeros((h, w, 3), device=D); dx, dy = (u - gx) / W, (v - gy) / W
    s += (torch.exp(-(dy / .0045) ** 2) * torch.exp(-dx.abs() / .10))[..., None] * T([.050, .032, .018]); s += (torch.exp(-(dx ** 2 + dy ** 2).sqrt() / .035))[..., None] * T([.55, .30, .12])
    for k, rad, c, a in ((.45, .020, (.9, .55, .25), .040), (1.28, .034, (.35, .60, .50), .022), (1.62, .012, (.9, .45, .30), .050), (2.05, .070, (.40, .45, .75), .016)):
        cx, cy = gx + (W / 2 - gx) * k, gy + (H / 2 - gy) * k; q = (((u - cx) / W) ** 2 + ((v - cy) / W) ** 2).sqrt() / rad; s += ((1 - q).clamp(0, 1) ** 1.1 * (q < 1))[..., None] * T(c) * a
    return x + buyut(s, H, W).clamp(min=0) * acik


def tasma(x, guc=.055):
    """Işık taşması: birkaç ölçekte Gauss"""
    H, W = x.shape[:2]; h, w = H // 2, W // 2; y = kucult(x.clamp(max=150.), h, w); s = 0; top = 0
    for i, (k, a) in enumerate(((1, 1.), (2, .9), (4, .75), (8, .6), (16, .5))): q = bulanik(kucult(y, max(4, h // k), max(4, w // k)) if k > 1 else y, 2.2 * W / 1920 * (1.0 if k == 1 else 1.4)); s = s + a * buyut(q, H, W); top += a
    return x * (1 - guc) + s / top * guc * T([1.12, 1.0, .86])


POZ = {1: 1.0, 2: 1.0, 3: 1.0, 4: 1.12}; HUZ = {1: .25, 2: .4, 3: .4, 4: .45}; MER = {1: .8, 2: 1., 3: .8, 4: 1.}
_ol = {}
def olay(c): return _ol.setdefault(c, dict(np.load(os.path.join(GEC, f'olay{c}.npz'))))


def havadaki(x, z, B, tohum, n, uz, k, renk, boy=.004, hiz=(.12, .05, .03)):
    """Işıkta asılı ince toz ve polen: güneşe karşı parlayan küçük, yumuşak noktalar"""
    r = np.random.default_rng(tohum); kut = np.array([uz * 1.3, uz, uz * .8]); P = r.uniform(0, 1, (n, 3)) * kut + np.array(hiz) * k * r.uniform(.4, 1.4, (n, 1)) + .05 * np.sin(k * .09 * r.uniform(.5, 1.5, (n, 3)) + r.uniform(0, 6.28, (n, 3))); m = B.p - B.R[:, 2] * uz * .5 - kut / 2; P = (P - m) % kut + m; X, Y, d = B.nokta(P); H, W = z.shape; s = torch.zeros((H, W), device=D); ac = (P - B.p) @ GUN / np.linalg.norm(P - B.p, axis=1); par = .02 + 1.4 * np.clip(ac, 0, 1) ** 14
    for i in np.nonzero((d > .25) & (X > 4) & (X < W - 4) & (Y > 4) & (Y < H - 4))[0]:
        q = max(1.0, boy * r.uniform(.5, 1.6) * B.f / d[i] + 3.2 * W / 1920 * abs(1 / d[i] - 1 / (uz * .5)) * 1.6); n_ = int(q * 2) + 1; x0, y0 = int(X[i]), int(Y[i]); a, b, c_, e = max(0, y0 - n_), min(H, y0 + n_ + 1), max(0, x0 - n_), min(W, x0 + n_ + 1)
        if float(z[min(H - 1, y0), min(W - 1, x0)]) < d[i]: continue
        v, u = torch.meshgrid(torch.arange(a, b, device=D) + .5 - Y[i], torch.arange(c_, e, device=D) + .5 - X[i], indexing='ij'); s[a:b, c_:e] += (1 - ((u * u + v * v).sqrt() / (q * 1.4) - .3).clamp(0, 1)) * float(par[i]) / q ** 1.3
    return x + s[..., None] * T(renk)


def ozel1(x, z, B, k):          # nefes buharı (miğfer deliklerinden) ve asılı zerreler
    o = olay(1); r = np.random.default_rng(3); P, R, Op = [], [], []
    for bas, m in ((-30, 26), (14, 46)):          # iki soluk
        t0 = bas + np.sort(r.uniform(0, 16, m)); yas = (k - t0) / 24; q = r.normal(0, 1, (m, 3)); bo = r.uniform(.7, 1.3, m)
        for i in np.nonzero((yas > 0) & (yas < 1.9))[0]: j = int(np.clip(t0[i], 0, len(o['agiz']) - 1)); a = yas[i]; P.append(o['agiz'][j] + o['on'][j] * (.07 + .20 * (1 - math.exp(-a * 2.4))) + np.array([.05, -.15, .015]) * a + q[i] * (.012 + .045 * a)); R.append((.022 + .095 * a ** .8) * bo[i]); Op.append(.30 * min(1, a / .10) * (1 - a / 1.9) ** 1.7)
    if P: x = zerre(x, z, B, np.array(P), np.array(R), np.array(Op), np.array([1.25, .98, .76]) * .95, 1.0, 5, 0., 1.0, 1.5, .9, 7.)
    return havadaki(x, z, B, 21, 420, 3.4, k, [.85, .55, .28], .0016)


def ozel2(x, z, B, k):          # nallardan kalkan toz ve çamur buğusu, ardı ardına yumaklar
    o = olay(2)['olay']; r = np.random.default_rng(7); n = 8; E = np.repeat(o, n, 0); m = len(E); q = r.normal(0, 1, (m, 3)); bo = r.uniform(.7, 1.45, m); kay = r.uniform(0, 5, m); yas = (k - E[:, 0] - kay) / 24; s = (yas > 0) & (yas < 2.6); a = np.clip(yas, 0, 9); P = E[:, 1:4] + q * [.45, .60, .05] + np.stack([.55 * q[:, 0] * a + .30 * a, -3.4 * (1 - np.exp(-a * 1.5)) + .2 * q[:, 1] * a, .12 + .85 * np.abs(q[:, 2]) * (1 - np.exp(-a * 1.8)) + .32 * a], -1); R = (.16 + 1.05 * (1 - np.exp(-a * 1.5))) * bo; Op = .24 * np.clip(a / .09, 0, 1) * np.clip(1 - a / 2.6, 0, 1) ** 1.5 * np.where(E[:, 5] < 3, 1, 1.2)
    ac = np.clip((P - B.p) @ GUN / np.linalg.norm(P - B.p, axis=1), 0, 1)[:, None]; C = np.array([.30, .235, .185]) + np.array([1.25, .72, .35]) * (ac ** 5); x = zerre(x, z, B, P[s], R[s], Op[s], C[s], 1.0, 9, 1.2, .8, 1.0, 1.2); return havadaki(x, z, B, 22, 380, 7., k, [.80, .48, .22], .0035, (.2, .9, .1))


def ozel3(x, z, B, k):          # savaş alanının tozu, sis gibi alçak buğu ve darbedeki toz
    o = olay(3); t = float(o['zaman'][k]) / 24; r = np.random.default_rng(11); m = 150; P = np.stack([r.uniform(-9, 9, m) + .5 * t, r.uniform(7.2, 19, m), .15 + 1.0 * r.random(m) ** 1.6], -1); R = r.uniform(.55, 1.6, m); Op = r.uniform(.03, .13, m); q = r.normal(0, 1, (70, 3)); hz = t - r.uniform(0, 1.3, 70); a = t - hz; P2 = np.stack([float(o['hx']) + q[:, 0] * .7, float(o['hy'][k]) + a * 8.0 + q[:, 1] * .35, .2 + .5 * np.abs(q[:, 2]) * np.minimum(a * 2, 1)], -1); R2 = .22 + .75 * np.sqrt(a); O2 = .20 * np.clip(a / .1, 0, 1) * (1 - a / 1.3)
    n = 26; P3, R3, O3 = [], [], []          # her darbede kalkandan kalkan toz
    for i, (dg, tv) in enumerate(zip(o['degme'].reshape(-1, 3), np.atleast_1d(o['tv']))): ta = t - float(tv) / 24; q = np.random.default_rng(4 + i).normal(0, 1, (n, 3)); q /= np.linalg.norm(q, axis=1)[:, None]; P3.append(dg + q * (.05 + .34 * (1 - math.exp(-max(ta, 0) * 9))) if ta > 0 else np.zeros((n, 3))); O3.append(np.full(n, .16 * math.exp(-max(ta, 0) * 3.4) if ta > 0 else 0)); R3.append(np.full(n, .06 + .20 * (1 - math.exp(-max(ta, 0) * 7))))
    P3, R3, O3 = map(np.concatenate, (P3, R3, O3)); P = np.concatenate([P, P2, P3]); R = np.concatenate([R, R2, R3]); Op = np.concatenate([Op, O2, O3])
    ac = np.clip((P - B.p) @ GUN / np.linalg.norm(P - B.p, axis=1), 0, 1)[:, None]; C = np.array([.26, .21, .17]) + np.array([1.05, .62, .32]) * ac ** 6; x = zerre(x, z, B, P, R, Op, C, 1.0, 12, .4, .9, .9, 1.1); return havadaki(x, z, B, 23, 420, 5., t * 24, [.85, .52, .25], .0028)


def ozel4(x, z, B, k):          # ağaç dibinde ve tepenin eteğinde yatan ince sis
    k = min(k, 65); r = np.random.default_rng(17); m = 300; az = np.radians(r.uniform(-48, -12, m)); R0 = r.uniform(46, 130, m); P = np.stack([R0 * np.sin(az) + .02 * k, -8 + R0 * np.cos(az), .3 + 4.5 * r.random(m) ** 2.4 * R0 / 90], -1); R = r.uniform(5, 14, m); Op = r.uniform(.010, .032, m) * ss(44, 80, R0); m2 = 110; P2 = np.stack([r.uniform(-45, 60, m2) + .02 * k, r.uniform(55, 150, m2), np.zeros(m2)], -1); P2[:, 2] = .5 + 13 * ss(98, 34, np.hypot((P2[:, 0] + 30.5) / 1.25, P2[:, 1] - 198)); P = np.concatenate([P, P2]); R = np.concatenate([R, r.uniform(5, 11, m2)]); Op = np.concatenate([Op, r.uniform(.012, .04, m2)])
    ac = np.clip((P - B.p) @ GUN / np.linalg.norm(P - B.p, axis=1), 0, 1)[:, None]; C = np.array([.085, .092, .105]) + np.array([.95, .55, .27]) * ac ** 20; x = zerre(x, z, B, P, R, Op, C, 1.0, 19, 0., 1.0, 1.1, .8); return havadaki(x, z, B, 24, 170, 9., k, [.42, .26, .12], .004, (.10, .03, .02))


OZEL = {1: ozel1, 2: ozel2, 3: ozel3, 4: ozel4}          # çekim no → zerreler


def kare(d, f, grenli=True, ara=None):
    x, z = T(d['g']), T(d['z']); H, W = z.shape; c = cekim(f); B = Bakis(d['k'], float(d['mm']), H, W); z = torch.where(z <= 0, torch.full_like(z, 60000.), z); x = x.clamp(0, 400)
    if c in OZEL: x = OZEL[c](x, z, B, f - BAS[c])
    x = huzme(x, z, B, HUZ[c]); x = tasma(x); x = mercek(x, z, B, MER[c]); v, u = torch.meshgrid(torch.linspace(-1, 1, H, device=D), torch.linspace(-1, 1, W, device=D), indexing='ij'); x = x * (1 - .26 * ((u * .92) ** 2 + (v * .70) ** 2).clamp(0, 1.4) ** 1.3)[..., None]; y = lut(x * POZ[c])
    l = (y * T([.2126, .7152, .0722])).sum(-1, keepdim=True); y = l + (y - l) * 1.12; y = y - .010; y = y + .30 * (y - .40) * (y * (1 - y)).clamp(min=0) * 2.2
    if grenli: r = torch.Generator(device=D).manual_seed(f * 7 + 1); n = torch.randn((H, W, 1), generator=r, device=D) * .8 + torch.randn((H, W, 3), generator=r, device=D) * .25; y = y + n * (.0042 * (1 - .5 * l))
    return y.clamp(0, 1)


def main():
    global D
    A = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a); G = [a for a in sys.argv[2:] if '=' not in a]; D = 'cuda' if A.get('gpu') == '1' else 'cpu'
    if sys.argv[1] == 'film': return film(A, G[0])
    if sys.argv[1] == 'resim':
        import cv2
        for p in G:
            d = np.load(p); f = int(os.path.basename(p)[:4]); y = kare(d, f, A.get('gren', '1') == '1'); y = kucult(y, int(A['en']) * 9 // 16, int(A['en'])) if 'en' in A else y; o = os.path.join(A.get('cik', os.path.dirname(p)), f'{f:04d}.png'); os.makedirs(os.path.dirname(o), exist_ok=True); cv2.imwrite(o, (y.cpu().numpy()[..., ::-1] * 255 + np.random.default_rng(1).uniform(0, 1, y.shape)).clip(0, 255).astype(np.uint8)); print(o, 'ortalama', round(float(y.mean()), 3))


def film(A, cikti):
    """Bütün kareler → 10 bit kayıpsız ana kopya (FFV1). Son kare, varsa 2560'lık kahraman görselin küçültülmüşüdür."""
    b, s = int(A.get('bas', 0)), int(A.get('son', TOPLAM - 1)); kk = A.get('kare', os.path.join(GEC, 'kare')); P = None; t0 = time.time(); kah = os.path.join(GEC, 'kahraman', f'{TOPLAM - 1:04d}.npz')
    for f in range(b, s + 1):
        y = kare(np.load(os.path.join(kk, f'{f:04d}.npz')), f)
        if f == TOPLAM - 1 and os.path.exists(kah): H, W = y.shape[:2]; y = kucult(kare(np.load(kah), f, False), H, W)
        H, W = y.shape[:2]
        if P is None: P = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p10le', '-c:v', 'ffv1', '-level', '3', '-g', '1', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', cikti], stdin=subprocess.PIPE)
        P.stdin.write((y * 65535 + .5).clamp(0, 65535).cpu().numpy().astype('<u2').tobytes())
    P.stdin.close(); P.wait(); print('[film]', cikti, s - b + 1, 'kare', round(time.time() - t0), 'sn', 'kod', P.returncode)


if __name__ == '__main__': main()
