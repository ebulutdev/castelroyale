# Açılış filmi v5 — altın saat göğü (art/trailer/wyvern/gok.py yönteminden): güneş azimutu 0, yükseklik 8.5°. Sahne göğü istenen yöne döndürür.
# Hacimsel kümülüs gökyüzü: 3B gürültü dokularıyla ışın yürütme → üst yarıküre panoraması (RGB: bulutun saçtığı ışık, A: geçirgenlik)
#   python art/_tmp/canli/gpu_kilit.py 4 python art/intro/v5/gok5.py ÇIKTI.npy          filmde kullanılan: z0=2400 z1=3300 ol=2600 es=.30 ac=.24 as=.60 ci=.45 tohum=11
import sys, math
import numpy as np, torch, torch.nn.functional as F
dev = 'cuda'
A = dict(x.split('=') for x in sys.argv[2:])          # z0 z1 taban üst (m) · ol yatay ölçek · es örtü eşiği · ac tepedeki açıklık · as aşındırma · w en (piksel) · tohum
g_ = lambda k, d: float(A.get(k, d))
torch.manual_seed(int(g_('tohum', 7)))
SUN_AZ, SUN_EL = 0., 8.5       # +y'den +x'e doğru azimut
a, e = math.radians(SUN_AZ), math.radians(SUN_EL)
S = torch.tensor((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)), device=dev)
N = 128


def worley(k):
    p = (torch.rand((k, k, k, 3), device=dev))
    g = torch.stack(torch.meshgrid(*[(torch.arange(N, device=dev) + .5) / N * k] * 3, indexing='ij'), -1)
    c = g.floor().long()
    d = torch.full(g.shape[:3], 9., device=dev)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for l in (-1, 0, 1):
                q = c + torch.tensor((i, j, l), device=dev)
                w = q % k
                d = torch.minimum(d, ((p[w[..., 0], w[..., 1], w[..., 2]] + q - g) ** 2).sum(-1))
    return 1 - d.sqrt().clamp(0, 1)


def value(k, dim=3):
    r = torch.rand((1, 1) + (k,) * dim, device=dev)
    r = F.pad(r, (2, 2) * dim, mode='circular')
    m = F.interpolate(r, scale_factor=N // k, mode='trilinear' if dim == 3 else 'bicubic', align_corners=False)
    q = 2 * (N // k)
    return m[(0, 0) + (slice(q, q + N),) * dim]


per = sum(value(4 * 2 ** i) * .5 ** i for i in range(4)) / 1.875
wf = lambda k: worley(k) * .625 + worley(2 * k) * .25 + worley(4 * k) * .125
w0 = wf(5)
base = ((per - (1 - w0) * .0) * .55 + w0 * .62 - .12).clamp(0, 1)
det = wf(7)
cov = sum(value(4 * 2 ** i, 2) * .55 ** i for i in range(5))
cov = (cov - cov.min()) / (cov.max() - cov.min())


def tex(v, p):
    """tekrarlı 3B örnekleme; p [n,3] doku birimi"""
    q = (p % 1.) * 2 - 1
    return F.grid_sample(v[None, None], q.flip(-1)[None, None, None], mode='bilinear', padding_mode='reflection', align_corners=False).view(-1)


def tex2(v, p):
    q = (p % 1.) * 2 - 1
    return F.grid_sample(v[None, None], q.flip(-1)[None, None], mode='bilinear', padding_mode='reflection', align_corners=False).view(-1)


Z0, Z1 = g_('z0', 1300), g_('z1', 3000)


def dens(p, fine=True):
    h = ((p[:, 2] - Z0) / (Z1 - Z0))
    c = tex2(cov, p[:, :2] / (5. * g_('ol', 4200)) + g_('kay', .13))
    rr = p[:, :2].norm(dim=1)
    c = ((c - g_('es', .37) - g_('ac', .34) * torch.exp(-(rr / 6500.) ** 2)) / .42).clamp(0, 1)      # kapalılık; savaş alanının tepesi açık
    top = .30 + .70 * c
    g = (h / .09).clamp(0, 1) * ((top - h) / (.62 * top)).clamp(0, 1)
    b = tex(base, p / torch.tensor((g_('ol', 4200), g_('ol', 4200) * .72, g_('ol', 4200)), device=dev))
    d = (b - (1 - c * .98 * g ** .55)).clamp(0, 1) * 2.4
    if fine:
        k = tex(det, p / torch.tensor((900., 900., 760.), device=dev))
        k2 = tex(det, p / 250. + .37)
        k3 = tex(det, p / 85. + .71)
        er = g_('as', .40) * (1 - (k * .55 + k2 * .30 + k3 * .15))
        d = ((d - er * (1 - d.clamp(0, 1)) ** .6) / (1 - er)).clamp(0, 1)
    return d


def march(d):
    n = len(d)
    R = 6.36e6
    # küresel kabuk: ufka doğru bulutlar alçalır
    def hit(z):
        b = d[:, 2] * R
        return -b + torch.sqrt(b * b + 2 * R * z)
    t0, t1 = hit(Z0), hit(Z1)
    far = t0 > 70000
    ns = 60
    dt = ((t1 - t0) / ns).clamp(max=420.)
    T = torch.ones(n, device=dev)
    L = torch.zeros((n, 3), device=dev)
    mu = d @ S
    hg = lambda g: (1 - g * g) / (1 + g * g - 2 * g * mu).clamp_min(1e-4) ** 1.5 / (4 * math.pi)
    ph = .72 * hg(.62) + .28 * hg(-.18)
    ph2 = .5 * hg(.25) + .5 * hg(-.1)
    sunc = torch.tensor((1., .60, .30), device=dev)
    amb0, amb1 = torch.tensor((.115, .115, .160), device=dev), torch.tensor((.17, .22, .36), device=dev)
    jit = torch.rand(n, device=dev)
    dist = torch.zeros(n, device=dev)
    for i in range(ns):
        t = t0 + (i + jit) * dt
        p = d * t[:, None]
        p = torch.cat([p[:, :2], (p[:, 2] + (p[:, 0] ** 2 + p[:, 1] ** 2) / (2 * R))[:, None]], 1)
        s = dens(p)
        s = torch.where(far, torch.zeros_like(s), s)
        m = (s > .002) & (T > .01)
        if not m.any():
            continue
        q = p[m]
        od = torch.zeros(len(q), device=dev)
        st = 55.
        x = q
        for j in range(6):
            x = x + S * st
            od = od + dens(x, j < 3) * st
            st *= 1.75
        sig = .030
        o = od * sig
        beer = torch.exp(-o) * ph[m] * 1.0 + .55 * torch.exp(-.28 * o) * ph2[m] + .22 * torch.exp(-.09 * o) * .08
        hh = ((q[:, 2] - Z0) / (Z1 - Z0)).clamp(0, 1)[:, None]
        am = amb0 * (1 - hh) + amb1 * hh
        J = sunc * (beer * 9.6)[:, None] + am * (.30 + .55 * hh)
        a_ = 1 - torch.exp(-s[m] * sig * dt[m])
        L[m] += (T[m] * a_)[:, None] * J
        dist[m] += T[m] * a_ * t[m]
        T[m] = T[m] * (1 - a_)
    al = 1 - T
    dm = dist / al.clamp_min(1e-4)
    hz = 1 - torch.exp(-dm / 26000.)                  # uzak bulut ufuk pusuna karışır
    glow = (.5 + .5 * mu) ** 4
    hc = torch.tensor((.36, .40, .52), device=dev)[None] * .55 + torch.tensor((1., .56, .26), device=dev)[None] * (1.05 * glow)[:, None]
    L = L * (1 - hz)[:, None] + hc * (al * hz)[:, None]
    # ince sirrus örtüsü
    qx = d[:, :2] / d[:, 2:].clamp_min(.02)
    ci = tex2(cov, torch.stack([qx[:, 0] * .10 + qx[:, 1] * .05, qx[:, 1] * .022], 1) + .4) * tex2(cov, torch.stack([qx[:, 0] * .9 + qx[:, 1] * .5, qx[:, 1] * .10], 1))
    ca = ((ci - .26) / .34).clamp(0, 1) * g_('ci', .30) * (d[:, 2] / .22).clamp(0, 1)
    cc = torch.tensor((.98, .70, .52), device=dev) * (.38 + 1.5 * glow)[:, None]
    L = L + cc * (ca * T)[:, None]
    T = T * (1 - ca)
    return torch.cat([L, T[:, None]], 1)


W = int(g_('w', 8192)); H = W // 4
el = (torch.arange(H, device=dev) + .5) / H * math.pi / 2
az = (torch.arange(W, device=dev) + .5) / W * 2 * math.pi - math.pi      # sütun → atan2(y, x)
out = np.empty((H, W, 4), np.float16)
SS = 2
for y in range(0, H, 32):
    acc = 0
    for q in range(SS):
        ee = el[y:y + 32, None].expand(-1, W) + (q / SS - .25) * math.pi / 2 / H
        aa = az[None].expand(len(ee), -1) + (q / SS - .25) * 2 * math.pi / W
        d = torch.stack([ee.cos() * aa.cos(), ee.cos() * aa.sin(), ee.sin()], -1).reshape(-1, 3)
        acc = acc + march(d)
    out[y:y + 32] = (acc / SS).view(-1, W, 4).cpu().numpy()
import cv2
# kopuk küçük bulut parçaları silinir, kenarlar hafif yumuşar (mısır patlağı görünümü kalkar)
k = np.pad(1 - out[..., 3].astype(np.float32), ((0, 0), (64, 64)), mode='wrap'); n, l, s, _ = cv2.connectedComponentsWithStats((k > .16).astype(np.uint8)); kucuk = (s[:, 4] < 60000 * (W / 8192) ** 2)[l]; kucuk[l == 0] = False
m = cv2.GaussianBlur(cv2.dilate(kucuk.astype(np.uint8), np.ones((25, 25), np.uint8)).astype(np.float32), (0, 0), 5)[:, 64:-64, None]; q = out.astype(np.float32); q[..., :3] *= 1 - m; q[..., 3:] = 1 - (1 - q[..., 3:]) * (1 - m); q = np.pad(q, ((0, 0), (64, 64), (0, 0)), mode='wrap'); q = cv2.GaussianBlur(q, (0, 0), 2.2 * W / 8192)[:, 64:-64]; out = q.astype(np.float16)
np.save(sys.argv[1], out)
im = out[::-1, :, 2::-1].astype(np.float32) + out[::-1, :, 3:].astype(np.float32) * np.array((.75, .42, .20), np.float32)[None, None] * .55
cv2.imwrite(sys.argv[1].replace('.npy', '.jpg'), np.clip(cv2.resize(im, (2048, 512), interpolation=cv2.INTER_AREA) / 1.25, 0, 1) ** (1 / 2.2) * 255 + 0)
print('gök', out.shape, out[..., :3].max(), 1 - out[..., 3].mean())
