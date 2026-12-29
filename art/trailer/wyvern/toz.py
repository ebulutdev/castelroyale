# İniş tozu: GPU'da sıkıştırılamaz akışkan çözücü (MacCormack taşınım + spektral izdüşüm + girdap tutma). Kare başına yoğunluk → uint8 sıkıştırılmış.
#   python toz.py ÇIKTI_KLASÖRÜ [önizleme]
import sys, os, math, time
import numpy as np, torch, torch.nn.functional as F
import concurrent.futures as cf
dev = 'cuda'
torch.manual_seed(5)
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
FPS, T0, T1, IMP = 60, 25.9, 37.6, 27.341
C0 = (2., 15.)                     # iniş noktası
DX = .27
NX, NY, NZ = 272, 272, 72         # 73 x 73 x 19 m
NZ2 = NZ * 2                      # zemine göre ayna: geçirimsiz taban
ax = lambda n: (torch.arange(n, device=dev) + .5) * DX
X, Y, Z = torch.meshgrid(ax(NX) - NX * DX / 2, ax(NY) - NY * DX / 2, ax(NZ), indexing='ij')
R = torch.hypot(X, Y)
TH = torch.atan2(Y, X)
u = torch.zeros((3, NX, NY, NZ), device=dev)
d = torch.zeros((NX, NY, NZ), device=dev)
base = torch.stack(torch.meshgrid(*[torch.arange(n, device=dev).float() for n in (NX, NY, NZ)], indexing='ij'), 0)
SZ = torch.tensor((NX, NY, NZ), device=dev).view(3, 1, 1, 1)
kx, ky, kz = (torch.fft.fftfreq(n, d=DX, device=dev) * 2 * math.pi for n in (NX, NY, NZ2))
KX, KY, KZ = torch.meshgrid(kx, ky, kz[:NZ2 // 2 + 1].abs(), indexing='ij')
K2 = KX ** 2 + KY ** 2 + KZ ** 2
FIL = torch.exp(-1.6 * (K2.sqrt() / (math.pi / DX)) ** 4)         # dama tahtası kipini söndürür
K2[0, 0, 0] = 1


def samp(q, p):
    """q [c,nx,ny,nz], p hücre koordinatı"""
    g = (p + .5) / SZ * 2 - 1
    return F.grid_sample(q[None], g.flip(0).permute(1, 2, 3, 0)[None], mode='bilinear', padding_mode='border', align_corners=False)[0]


def advect(q, v, dt):
    p = base - v * dt / DX
    a = samp(q, p)
    b = samp(a, base + v * dt / DX)
    c = a + .5 * (q - b)
    lo = -F.max_pool3d(-q[None], 3, 1, 1)[0]
    hi = F.max_pool3d(q[None], 3, 1, 1)[0]
    lo, hi = samp(lo, p), samp(hi, p)
    return torch.minimum(torch.maximum(c, lo), hi)


def project(v):
    m = lambda q, s: torch.cat([q, s * q.flip(-1)], -1)
    U = [torch.fft.rfftn(m(v[i], -1. if i == 2 else 1.)) for i in range(3)]
    dv = (KX * U[0] + KY * U[1] + KZ * U[2]) / K2
    out = [torch.fft.irfftn((U[i] - k * dv) * FIL, s=(NX, NY, NZ2))[..., :NZ] for i, k in enumerate((KX, KY, KZ))]
    return torch.stack(out)


def curl(v):
    g = lambda q, a: (torch.roll(q, -1, a) - torch.roll(q, 1, a)) / (2 * DX)
    return torch.stack([g(v[2], 1) - g(v[1], 2), g(v[0], 2) - g(v[2], 0), g(v[1], 0) - g(v[0], 1)])


def fractal(seed):
    torch.manual_seed(seed)
    s = 0
    for o, k in enumerate((8, 16, 32, 64)):
        s = s + F.interpolate(torch.randn((1, 1, k, k, max(4, k // 4)), device=dev), size=(NX, NY, NZ), mode='trilinear')[0, 0] * .6 ** o
    return s / 1.4


N1, N2, N3 = fractal(1), fractal(2), fractal(3)
edge = ((1 - (R / (NX * DX / 2)).clamp(0, 1)) * 6).clamp(0, 1) * ((1 - Z / (NZ * DX)) * 5).clamp(0, 1)
FLAPS = (26.35, 26.95)
pool = cf.ThreadPoolExecutor(6)


def save(f, a):
    np.savez_compressed(os.path.join(OUT, f'{f:04d}.npz'), d=a)


t0 = time.time()
f0, f1 = round(T0 * FPS), round(T1 * FPS)
dt = 1 / FPS
jobs = []
for f in range(f0, f1 + 1):
    t = f / FPS
    fo = torch.zeros_like(u)
    er = torch.stack([X / (R + .3), Y / (R + .3)])
    # kanat freni: aşağı basınç, yerde dışa üfleme
    for q in FLAPS:
        w = math.exp(-((t - q) / .10) ** 2)
        if w > .01:
            g = torch.exp(-((R - 5) / 4.5) ** 2) * torch.exp(-Z / 1.6) * w
            fo[:2] += er * g * 70 * (1 + .5 * N1)
            d = d + dt * 3.2 * torch.exp(-((R - 7) / 3.5) ** 2) * torch.exp(-(Z / .55) ** 2) * w * (1 + 1.2 * N2).clamp(0)
    # çarpma: yoğun halka + dışa patlama
    a = t - IMP
    if 0 <= a < .30:
        k = math.exp(-a / .09)
        rr = 3.2 + a * 17
        g = torch.exp(-((R - rr) / 1.9) ** 2)
        lob = (1 + .55 * torch.sin(TH * 5 + 1.3) * torch.cos(TH * 3 + .4) + .8 * N1).clamp(.15, 1.75)
        fo[:2] += er * g * torch.exp(-Z / 2.6) * 760 * k * lob
        fo[2] += g * torch.exp(-Z / 5.5) * 400 * k * lob ** 1.4
        d = d + dt * 46 * k * g * torch.exp(-(Z / (1.0 + 1.3 * lob)) ** 2) * lob * (1 + 1.3 * N2).clamp(0)
    if .0 <= a < 3.2:                 # sarsılan zeminden kalkan ince toz, dalga cephesiyle ilerler
        rr = 4 + 21 * (1 - math.exp(-a * 1.15))
        d = d + dt * 2.2 * math.exp(-a / .8) * torch.exp(-((R - rr) / 2.2) ** 2) * torch.exp(-(Z / .5) ** 2) * (1 + 1.5 * N3).clamp(0)
    for q in (31.35, 32.6):           # kükrerken kanat silkişi tozu iter
        w = math.exp(-((t - q) / .16) ** 2)
        if w > .01:
            fo[:2] += er * torch.exp(-((R - 6) / 5) ** 2) * torch.exp(-Z / 3.5) * w * 34
    # serbest türbülans, hafif rüzgar, toz ağırlığı
    sh = f * 3 % NX
    fo[0] += .55 * (torch.roll(N1, sh, 0)) + .35 * ((1.1 - u[0]))
    fo[1] += .55 * (torch.roll(N2, sh, 1)) + .35 * ((-.5 - u[1]))
    fo[2] += .45 * torch.roll(N3, sh, 0) + (.55 * math.exp(-max(a, 0) / 1.2) - .24) * d.clamp(max=2.5) + .06
    w = curl(u)
    m = w.norm(dim=0)
    g = lambda q, a_: (torch.roll(q, -1, a_) - torch.roll(q, 1, a_)) / (2 * DX)
    n = torch.stack([g(m, 0), g(m, 1), g(m, 2)])
    n = n / (n.norm(dim=0) + 1e-4)
    fo += .30 * DX * torch.linalg.cross(n, w, dim=0) * 9
    u = (u + fo * dt).clamp(-26, 26) * (.5 + .5 * edge)
    u = project(u)
    u = advect(u, u, dt) * math.exp(-dt * .42)
    d = (advect(d[None], u, dt)[0] * math.exp(-dt / (9. if a < .7 else 3.4 if a < 5.6 else 2.2))).clamp(0) * (.85 + .15 * edge)
    if f % 3 == 0:
        d = d * .82 + .18 * F.avg_pool3d(F.pad(d[None, None], (1,) * 6, mode='replicate'), 3, 1)[0, 0]
    out = (d.clamp(0, 6) / 6).sqrt()
    jobs.append(pool.submit(save, f, (out * 255 + .5).byte().cpu().numpy()))
    if len(jobs) > 24:
        jobs.pop(0).result()
    if f % 60 == 0:
        print(round(t, 2), 'maks', round(float(d.max()), 2), 'hız', round(float(u.abs().max()), 1), 'toplam', round(float(d.sum()) * DX ** 3), round(time.time() - t0), 'sn', flush=True)
for j in jobs:
    j.result()
import cv2
rows = []
for q in (27.0, 27.5, 27.9, 28.6, 29.8, 31.5, 34.0):
    a = np.load(os.path.join(OUT, f'{round(q * FPS):04d}.npz'))['d'].astype(np.float32) / 255
    a = a * a * 6
    od = a.sum(1) * DX * .5
    rows.append(np.flipud((1 - np.exp(-od)).T))
cv2.imwrite(os.path.join(OUT, 'onizleme.jpg'), np.vstack(rows) * 255)
