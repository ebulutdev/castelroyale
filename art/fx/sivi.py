# Ekran kartında küçük sıvı çözücü ve hacim çizici (torch). kus_fx.py kullanır.
#
# Eksenler: x ekran sağı, y ekrandan içeri (yerde, kameradan uzağa), z yukarı; birim metre. Alanlar [kanal, z, y, x].
# Kamera 45° ortografik (basıklık 0,707). Güneş art/build_assets.py → SUN ile aynı: soldan, hafif önden, yüksekten.
import math
import numpy as np
import torch
import torch.nn.functional as F

AYGIT = 'cuda' if torch.cuda.is_available() else 'cpu'
GUNES = (-0.607, -0.231, 0.760)
K = math.sqrt(0.5)


def tohumla(s):
    torch.manual_seed(s)
    np.random.seed(s)


def bant_gurultu(sekil, dalga, h, kanal=1, egim=1.7, enk=0.0):
    """Döngülü kesirli gürültü [kanal, z, y, x], ort. 0, sapma 1. dalga: en iri desenin boyu (m), enk: en ince"""
    kz, ky, kx = [torch.fft.fftfreq(n, h, device=AYGIT) for n in sekil[:2]] + [torch.fft.rfftfreq(sekil[2], h, device=AYGIT)]
    k = torch.sqrt(kz[:, None, None] ** 2 + ky[None, :, None] ** 2 + kx[None, None, :] ** 2)
    k0 = 1 / dalga
    g = torch.where(k > k0 * 0.6, (k / k0).clamp(min=1e-3) ** -(egim + 1), torch.zeros_like(k))
    if enk > 0:
        g = g * torch.exp(-(k * enk) ** 2)
    c = []
    for _ in range(kanal):
        w = torch.fft.rfftn(torch.randn(sekil, device=AYGIT)) * g
        v = torch.fft.irfftn(w, s=sekil)
        c.append(v / v.std())
    return torch.stack(c)


def rotasyonel(a, h):
    """Vektör alanının dönmesi: ıraksamasız çalkantı"""
    d = lambda f, e: (torch.roll(f, -1, e) - torch.roll(f, 1, e)) / (2 * h)       # e: 0 z, 1 y, 2 x
    ax, ay, az = a
    r = torch.stack([d(az, 1) - d(ay, 0), d(ax, 0) - d(az, 2), d(ay, 2) - d(ax, 1)])
    return r / r.std()


class Sivi:
    def __init__(s, en, boy, yuk, h):
        """en, boy, yuk: metre; h: hücre (m). Yer z = 0, merkez x = y = 0."""
        s.nx, s.ny, s.nz = [int(math.ceil(v / h / 16) * 16) for v in (en, boy, yuk)]
        s.h = h
        s.sekil = (s.nz, s.ny, s.nx)
        s.u = torch.zeros((3, *s.sekil), device=AYGIT)
        s.x = (torch.arange(s.nx, device=AYGIT) + 0.5 - s.nx / 2) * h
        s.y = (torch.arange(s.ny, device=AYGIT) + 0.5 - s.ny / 2) * h
        s.z = (torch.arange(s.nz, device=AYGIT) + 0.5) * h
        s.X, s.Y, s.Z = s.x[None, None, :], s.y[None, :, None], s.z[:, None, None]
        s.I = torch.stack(torch.meshgrid(*[torch.arange(n, device=AYGIT, dtype=torch.float32) for n in s.sekil], indexing='ij')[::-1])
        kz = torch.fft.fftfreq(2 * s.nz, h, device=AYGIT) * 2 * math.pi
        ky = torch.fft.fftfreq(s.ny, h, device=AYGIT) * 2 * math.pi
        kx = torch.fft.rfftfreq(s.nx, h, device=AYGIT) * 2 * math.pi
        s.k = (kx[None, None, :], ky[None, :, None], kz[:, None, None])
        s.k2 = s.k[0] ** 2 + s.k[1] ** 2 + s.k[2] ** 2
        s.k2[0, 0, 0] = 1

    def alan(s, c=1):
        return torch.zeros((c, *s.sekil), device=AYGIT)

    def _ornek(s, f, P, kip='bilinear'):
        n = torch.tensor([s.nx - 1, s.ny - 1, s.nz - 1], device=AYGIT, dtype=torch.float32).view(3, 1, 1, 1)
        g = (P / n * 2 - 1).permute(1, 2, 3, 0)[None]
        return F.grid_sample(f[None], g, mode=kip, padding_mode='border', align_corners=True)[0]

    def geri(s, dt):
        a = dt / s.h
        orta = s._ornek(s.u, s.I - 0.5 * a * s.u)
        return s.I - a * orta, s.I + a * orta

    def tasi(s, f, yol, keskin=True):
        """MacCormack: düz yarı-Lagrange'dan çok daha az bulanıklaşır, taşma sınırlanır"""
        geri, ileri = yol
        a = s._ornek(f, geri)
        if not keskin:
            return a
        b = a + 0.5 * (f - s._ornek(a, ileri))
        # aşımı komşu değerlerle sınırla
        lo, hi = -F.max_pool3d(-a[None], 3, 1, 1)[0], F.max_pool3d(a[None], 3, 1, 1)[0]
        return torch.minimum(torch.maximum(b, lo), hi)

    def izdus(s, sis=None):
        """Iraksamayı siler; yerde ve tavanda dik hız sıfır (ayna). sis: istenen ıraksama (1/sn), kabaran bulut"""
        ux, uy, uz = s.u
        U = [torch.fft.rfftn(torch.cat([ux, ux.flip(0)])), torch.fft.rfftn(torch.cat([uy, uy.flip(0)])), torch.fft.rfftn(torch.cat([uz, -uz.flip(0)]))]
        d = U[0] * s.k[0] + U[1] * s.k[1] + U[2] * s.k[2]
        if sis is not None:
            d = d + 1j * torch.fft.rfftn(torch.cat([sis, sis.flip(0)]))
        d = d / s.k2
        s.u = torch.stack([torch.fft.irfftn(U[i] - d * s.k[i], s=(2 * s.nz, s.ny, s.nx))[:s.nz] for i in range(3)])

    def girdap(s, guc):
        """Küçük girdapları canlı tutar (vorticity confinement)"""
        h = s.h
        d = lambda f, e: (torch.roll(f, -1, e) - torch.roll(f, 1, e)) / (2 * h)
        ux, uy, uz = s.u
        w = torch.stack([d(uz, 1) - d(uy, 0), d(ux, 0) - d(uz, 2), d(uy, 2) - d(ux, 1)])
        m = w.norm(dim=0)
        n = torch.stack([d(m, 2), d(m, 1), d(m, 0)])
        n = n / (n.norm(dim=0) + 1e-4)
        f = torch.stack([n[1] * w[2] - n[2] * w[1], n[2] * w[0] - n[0] * w[2], n[0] * w[1] - n[1] * w[0]])
        f[:, 0] = 0; f[:, -1] = 0
        return guc * h * f


# ── Çizim ────────────────────────────────────────────────────────────────────────────────────────────────────────────
def isik_yolu(yog, h, yon, yumusat=0.0):
    """Her hücreden yon'a (z > 0) giden yoldaki optik derinlik; tavandan yere dilim dilim, kaydırarak"""
    nz, ny, nx = yog.shape
    kx, ky = yon[0] / yon[2], yon[1] / yon[2]
    ds = h / yon[2]
    yy, xx = torch.meshgrid(torch.linspace(-1, 1, ny, device=AYGIT), torch.linspace(-1, 1, nx, device=AYGIT), indexing='ij')
    g = torch.stack([xx + kx * 2 / (nx - 1), yy + ky * 2 / (ny - 1)], -1)[None]
    tau = torch.zeros_like(yog)
    c = torch.zeros((1, 1, ny, nx), device=AYGIT)
    for k in range(nz - 2, -1, -1):
        c = F.grid_sample(c + yog[None, None, k + 1] * ds, g, mode='bilinear', padding_mode='zeros', align_corners=True)
        if yumusat and k % 6 == 0:
            c = F.avg_pool2d(c, 3, 1, 1) * yumusat + c * (1 - yumusat)
        tau[k] = c[0, 0]
    return tau + 0.5 * yog * ds


class Kamera:
    def __init__(s, fw, fh, ppm, ax, ay, ss=2):
        s.fw, s.fh, s.ppm, s.ax, s.ay, s.ss = fw, fh, ppm, ax, ay, ss
        s.X = ((torch.arange(fw * ss, device=AYGIT) + 0.5) / ss - ax) / ppm
        s.S = (ay - (torch.arange(fh * ss, device=AYGIT) + 0.5) / ss) / ppm

    def ornekle(s, sv, f, k, alt):
        """k. yükseklik diliminin görüntüdeki karşılığı: y = s/0,707 - z"""
        z = (k + 0.5) / alt * sv.h
        gx = s.X / (sv.nx * sv.h / 2)
        gy = (s.S / K - z) / (sv.ny * sv.h / 2)
        gz = z / (sv.nz * sv.h) * 2 - 1
        G = torch.stack(torch.meshgrid(torch.tensor([gz], device=AYGIT, dtype=torch.float32), gy, gx, indexing='ij')[::-1], -1)[None]
        return F.grid_sample(f[None], G, mode='bilinear', padding_mode='zeros', align_corners=False)[0, :, 0]

    def kucult(s, im):
        return F.avg_pool2d(im[None], s.ss)[0]


def hacim_ciz(sv, kam, yog, renk, sigma, gunes=(1.0, 0.94, 0.83), gunes_k=3.0, gok=(0.62, 0.74, 0.95), gok_k=1.1, zemin=(0.5, 0.5, 0.36), zemin_k=0.35,
              isima=None, isima_k=1.0, alt=1, faz=0.25):
    """Tek saçılma + çok saçılma yaklaşımı (üç kat), gök ve yer ışığı, isteğe bağlı ışıma.
    yog [z,y,x], renk [3,z,y,x] ya da 3'lü, isima [3,z,y,x] (çarpılmış). Döner: ön çarpımlı doğrusal renk, saydamlık."""
    s = yog * sigma
    tg = F.avg_pool3d(isik_yolu(s, sv.h, GUNES, 0.35)[None], 3, 1, 1, count_include_pad=False)[0]     # hücre basamağı gölgede iz bırakmasın
    ta = sum(torch.exp(-0.55 * isik_yolu(F.avg_pool3d(s[None], 3, 1, 1)[0], sv.h, y, 0.8)) for y in
             ((0, 0, 1), (0.7, 0, 0.7), (-0.7, 0, 0.7), (0, 0.7, 0.7), (0, -0.7, 0.7))) / 5
    # öne saçılma (faz) kısılmış yanal ışık; b ve a: Wrenninge katları
    L = 0
    for a, b in ((1.0, 1.0), (0.42, 0.32), (0.16, 0.09)):
        L = L + a * torch.exp(-b * tg)
    L = L / 1.58 * (1 - faz + faz * torch.exp(-0.5 * tg) * (1 - torch.exp(-3 * tg - 0.15)))
    yer = torch.exp(-sv.Z / 0.8) * zemin_k * ta
    G, A, Y = [torch.tensor(v, device=AYGIT).view(3, 1, 1, 1) for v in (gunes, gok, zemin)]
    if not torch.is_tensor(renk):
        renk = torch.tensor(renk, device=AYGIT).view(3, 1, 1, 1)
    J = renk * (G * gunes_k * L + A * gok_k * ta + Y * yer) / 3.0
    paket = torch.cat([J * s, s[None]] + ([isima * isima_k] if isima is not None else []))
    C = torch.zeros((3, len(kam.S), len(kam.X)), device=AYGIT)
    T = torch.ones((1, len(kam.S), len(kam.X)), device=AYGIT)                  # yukarıdan (kameradan) aşağı doğru
    ds = sv.h / alt / K
    for k in range(sv.nz * alt - 1, -1, -1):
        p = kam.ornekle(sv, paket, k, alt)
        sg = p[3:4]
        a = 1 - torch.exp(-sg * ds)
        C = C + T * p[:3] / (sg + 1e-5) * a
        if isima is not None:
            C = C + T * p[4:7] * ds
        T = T * (1 - a)
    return kam.kucult(C), kam.kucult(1 - T)[0]


def srgb(x):
    x = x.clamp(0, 1)
    return torch.where(x <= 0.0031308, x * 12.92, 1.055 * x.clamp(min=1e-6) ** (1 / 2.4) - 0.055)


def filmik(x):
    """ACES benzeri eğri: parlak yer beyaza değil önce doygun renge gider"""
    return ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)).clamp(0, 1)
