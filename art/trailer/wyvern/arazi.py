# Arazi: 24 km'lik dağ halkası (GPU'da su aşındırması) + orta halka + savaş alanı iç yaması. Çıktı arazi.npz
import sys, math
import numpy as np, torch, torch.nn.functional as F
dev = 'cuda'
torch.manual_seed(3)


def perlin(X, Y, seed):
    """X, Y tensör; düzgün değer gürültüsü -1..1 (gradyan)"""
    xi, yi = X.floor().long(), Y.floor().long()
    xf, yf = X - xi, Y - yi

    def g(ix, iy):
        h = (ix * 374761393 + iy * 668265263 + seed * 1274126177) & 0x7fffffff
        h = ((h ^ (h >> 13)) * 1103515245) & 0x7fffffff
        a = (h & 65535).float() / 65535 * 2 * math.pi
        return a.cos(), a.sin()
    u, v = xf ** 3 * (xf * (xf * 6 - 15) + 10), yf ** 3 * (yf * (yf * 6 - 15) + 10)
    d = 0
    for i, wu in ((0, 1 - u), (1, u)):
        for j, wv in ((0, 1 - v), (1, v)):
            c, s = g(xi + i, yi + j)
            d = d + wu * wv * (c * (xf - i) + s * (yf - j))
    return d * 1.5


def fbm(X, Y, L, octv, seed=0, gain=.5, ridged=False):
    a, s, n = 1., 0., 0.
    w = 1.
    for o in range(octv):
        k = perlin(X / L * 2 ** o * 1.0 + 17.3 * o, Y / L * 2 ** o + 9.1 * o, seed + o)
        if ridged:
            k = (1 - k.abs() * 1.6).clamp_min(0) ** 2
            s = s + a * k * w
            w = (k * 1.8).clamp(0, 1)
        else:
            s = s + a * k
        n += a
        a *= gain
    return s / n


ss = lambda a, b, x: (lambda u: u * u * (3 - 2 * u))(((x - a) / (b - a)).clamp(0, 1))


def yakin(X, Y):
    """savaş alanı ve çevresi: hafif dalgalı çayır, kalenin altında sırt"""
    z = fbm(X, Y, 95, 4, 40) * 1.5 + fbm(X, Y, 380, 3, 44) * 7 * ss(90, 420, torch.hypot(X, Y))
    r = torch.hypot(X, Y)
    z = z * ss(6, 60, r) * .75 + z * .25
    z = z + 5.5 * ss(-70, -150, Y) * ss(170, 60, X.abs())                   # iç kale tepesi
    return z


# ---- dağ ızgarası
M, CELL = 1536, 16.
c = (torch.arange(M, device=dev) - M / 2 + .5) * CELL
Y, X = torch.meshgrid(c, c, indexing='ij')
wx, wy = fbm(X, Y, 3800, 4, 90) * 900, fbm(X, Y, 3800, 4, 95) * 900
r = torch.hypot(X + wx * .6, Y + wy * .6)
az = torch.atan2(X, Y)
m = ss(1100, 5200, r)
ridge = fbm(X + wx, Y + wy, 5200, 7, 10, .5, True)
gate = 1 - .62 * torch.exp(-((az + .10) / .34) ** 2) * ss(9500, 3000, r)      # kuzeyde vadi açıklığı
h = yakin(X, Y) + m * gate * (ridge ** 1.15 * 2350 + 160) + ss(260, 1700, r) * (fbm(X, Y, 900, 5, 20) * 70 + 46)
# ---- boru modeli su aşındırması
wat = torch.zeros_like(h)
sed = torch.zeros_like(h)
fl = torch.zeros((4, M, M), device=dev)
dt, g, KC, KS, KD, KE = .035, 9.81, .55, .32, .28, .012
b = h / CELL
sh = lambda a, d: torch.roll(a, *d)
D = ((1, 1), (-1, 1), (1, 0), (-1, 0))                # sol, sağ, üst, alt komşu
r0 = b.clone()
mask = ss(1000, 2400, torch.hypot(X, Y))
for it in range(900):
    wat = wat + dt * .010 * (.4 + torch.rand_like(wat) * 1.2)
    H = b + wat
    for k, (s_, ax) in enumerate(D):
        fl[k] = (fl[k] + dt * g * (H - torch.roll(H, s_, ax)) * 1.).clamp_min(0)
    K = (wat / (fl.sum(0) * dt + 1e-6)).clamp(max=1.)
    fl *= K
    inn = torch.roll(fl[1], 1, 1) + torch.roll(fl[0], -1, 1) + torch.roll(fl[3], 1, 0) + torch.roll(fl[2], -1, 0)
    w2 = (wat + dt * (inn - fl.sum(0))).clamp_min(0)
    wm = (wat + w2) * .5 + 1e-3
    vx = (torch.roll(fl[1], 1, 1) - fl[0] + fl[1] - torch.roll(fl[0], -1, 1)) * .5 / wm
    vy = (torch.roll(fl[3], 1, 0) - fl[2] + fl[3] - torch.roll(fl[2], -1, 0)) * .5 / wm
    wat = w2
    sp = torch.hypot(vx, vy).clamp(max=6.)
    gx, gy = (torch.roll(b, -1, 1) - torch.roll(b, 1, 1)) * .5, (torch.roll(b, -1, 0) - torch.roll(b, 1, 0)) * .5
    sl = torch.sqrt(gx ** 2 + gy ** 2)
    C = KC * (sl / torch.sqrt(1 + sl * sl)).clamp_min(.03) * sp * (wat * 8).clamp(max=1.)
    e = torch.where(C > sed, KS * (C - sed), KD * (C - sed)) * dt * 3
    b = b - e
    sed = sed + e
    # tortu taşınımı (yarı-Lagrange)
    if it % 2 == 0:
        gxn = (torch.arange(M, device=dev)[None] - vx * dt * 2).clamp(0, M - 1) / (M - 1) * 2 - 1
        gyn = (torch.arange(M, device=dev)[:, None] - vy * dt * 2).clamp(0, M - 1) / (M - 1) * 2 - 1
        sed = F.grid_sample(sed[None, None], torch.stack([gxn, gyn], -1)[None], align_corners=True, padding_mode='border')[0, 0]
    wat = wat * (1 - KE)
    if it % 6 == 0:                                      # yamaç göçüğü
        for s_, ax in D:
            d = b - torch.roll(b, s_, ax)
            q = (d - 1.15).clamp_min(0) * .22
            b = b - q
            b = b + torch.roll(q, -s_, ax)
b = b + sed
h2 = torch.nan_to_num(b * CELL, 0.)
h2 = h * (1 - mask) + h2 * mask
print('dağ', float(h2.min()), float(h2.max()), 'aşınma', float((h2 - h).abs().mean()))
flow = (wat / wat.flatten()[::97].quantile(.98)).clamp(0, 1)


def ornek(x, y):
    """dağ ızgarasından bikübik örnek"""
    q = torch.stack([x / (M * CELL / 2), y / (M * CELL / 2)], -1)
    return F.grid_sample(h2[None, None], q[None], mode='bicubic', align_corners=False)[0, 0]


# ---- orta halka: 1.8 km, 2.5 m
n2, c2 = 720, 2.5
a = (torch.arange(n2, device=dev) - n2 / 2 + .5) * c2
Y2, X2 = torch.meshgrid(a, a, indexing='ij')
R2 = torch.hypot(X2, Y2)
z2 = yakin(X2, Y2) * (1 - ss(300, 800, R2)) + ornek(X2, Y2) * ss(300, 800, R2)
# ---- iç yama: 210 m, 0.17 m
n3, c3 = 1240, .17
a = (torch.arange(n3, device=dev) - n3 / 2 + .5) * c3
Y3, X3 = torch.meshgrid(a, a, indexing='ij')
z3 = yakin(X3, Y3)
R3 = torch.hypot(X3, Y3)
# çiğnenmişlik: ön hat boyunca yoğun, kale kapısından yola
tro = ss(34, 6, (Y3 - 4 + 5 * fbm(X3, Y3, 30, 3, 60)).abs()) * ss(95, 50, X3.abs())
yol = ss(4.6, 2.2, (X3 + 3.0 * torch.sin(Y3 / 17.) * ss(-62, -30, Y3) + 1.0 * fbm(X3, Y3, 9, 3, 61)).abs()) * ss(0, -20, Y3)
dirt = (tro * (.40 + 1.15 * fbm(X3, Y3, 11, 5, 63) + .25) + yol).clamp(0, 1)
klod = fbm(X3, Y3, 1.3, 5, 70, .62)
ayak = fbm(X3, Y3, .55, 3, 72, .6)
z3 = z3 + dirt * (klod * .085 - .05 + ayak * .035) + (1 - dirt) * fbm(X3, Y3, 2.4, 4, 74) * .07
edge = ss(100, 92, torch.maximum(X3.abs(), Y3.abs()))
np.savez(sys.argv[1], far=h2.cpu().numpy().astype(np.float32), far_c=CELL, flow=flow.cpu().numpy().astype(np.float16),
         mid=z2.cpu().numpy().astype(np.float32), mid_c=c2, near=z3.cpu().numpy().astype(np.float32), near_c=c3, dirt=dirt.cpu().numpy().astype(np.float32))
import cv2
gx = np.gradient(h2.cpu().numpy())
cv2.imwrite(sys.argv[1].replace('.npz', '.jpg'), np.clip(128 + (gx[1] - gx[0]) * 6, 0, 255)[::2, ::2])
