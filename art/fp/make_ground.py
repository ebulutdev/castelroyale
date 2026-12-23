# Göz hizasında zemin ayrıntısı → client/assets/fp/ground_detail.webp (istemci: client/js/fp/ground.js)
#   python art/fp/make_ground.py
# 6 döşenebilir katman (alt alta): çim, toprak, kaya, kar, yaprak örtüsü, çakıl. Her katman 1024×1024, yan yana 3 gri düzlem:
#   parlaklık oranı (0.5 = ortalama), renk (0 serin/koyu ton .. 1 sıcak/açık ton), yükseklik (normali istemci bundan çıkarır).
# Renk haritanın mevsim dokusundan gelir; bu dosya yalnız ORAN taşır, böylece uzaktan 2B haritayla aynı renk kalır.
import os
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

N = 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'client', 'assets', 'fp', 'ground_detail.webp')
rng = np.random.default_rng(7)


def noise(beta, lo=1, hi=N, aniso=(1.0, 1.0)):
    """Döşenebilir gürültü (Fourier): 1/f^beta, lo..hi frekans bandı, 0..1"""
    f = np.fft.fftfreq(N) * N
    r = np.hypot(f[None, :] * aniso[0], f[:, None] * aniso[1])
    amp = np.where((r >= lo) & (r <= hi), 1.0 / np.maximum(r, 1) ** beta, 0)
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    return norm(a)


def norm(a, p=0.5):
    lo, hi = np.percentile(a, [p, 100 - p])
    return np.clip((a - lo) / (hi - lo), 0, 1)


def blur(a, s):
    f = np.fft.fftfreq(N)
    g = np.exp(-2 * (np.pi * s) ** 2 * (f[None, :] ** 2 + f[:, None] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * g).real


class Layer:
    def __init__(self, h, lum, hue):
        self.h, self.lum, self.hue = h.astype(np.float32), lum.astype(np.float32), hue.astype(np.float32)

    def splat(self, x, y, h, lum, hue):
        """Noktaları yükseklik sırasıyla yaz: en üstteki kazanır (kenarda sarar)"""
        ix, iy = np.floor(x).astype(np.int64) % N, np.floor(y).astype(np.int64) % N
        o = np.argsort(h, kind='stable')
        k = (iy * N + ix)[o]
        keep = h[o] > self.h.ravel()[k]
        k, o = k[keep], o[keep]
        self.h.ravel()[k], self.lum.ravel()[k], self.hue.ravel()[k] = h[o], lum[o], hue[o]

    def blades(self, n, length, width, top, lum, hue, dens=None, curl=0.7):
        """Kıvrık, uca doğru incelen çim yaprakları"""
        x, y = rng.uniform(0, N, n), rng.uniform(0, N, n)
        if dens is not None:
            keep = rng.uniform(0, 1, n) < dens[y.astype(int), x.astype(int)]
            x, y = x[keep], y[keep]; n = len(x)
        L = rng.uniform(*length, n); a = rng.uniform(0, 6.283, n); bend = rng.normal(0, curl, n)
        W = rng.uniform(*width, n); T = rng.uniform(*top, n); B = rng.uniform(*lum, n); U = np.clip(rng.normal(hue[0], hue[1], n), 0, 1)
        s = int(length[1] * 1.6); w = int(np.ceil(width[1])) * 2 + 1
        t = np.linspace(0, 1, s)[None, :, None]; v = np.linspace(-1, 1, w)[None, None, :]
        ang = a[:, None, None] + bend[:, None, None] * t
        px = x[:, None, None] + np.cos(ang) * L[:, None, None] * t
        py = y[:, None, None] + np.sin(ang) * L[:, None, None] * t
        hw = W[:, None, None] * 0.5 * np.sqrt(np.clip(1 - t, 0, 1)) + 0.25
        px = px - np.sin(ang) * hw * v; py = py + np.cos(ang) * hw * v
        h = T[:, None, None] * np.sin(np.minimum(t * 2.1, 1.57)) * (1 - 0.18 * np.abs(v))
        lu = B[:, None, None] * (0.42 + 0.72 * np.minimum(t * 1.5, 1)) * (1.08 - 0.3 * (v > 0.2) - 0.12 * (np.abs(v) < 0.2))
        self.splat(*[np.broadcast_to(q, px.shape).ravel() for q in (px, py, h, lu, U[:, None, None] * np.ones_like(px))])

    def stones(self, n, rad, top, lum, hue, flat=0.6, rough=None):
        """Köşeli yassı taşlar"""
        for _ in range(n):
            r = np.exp(rng.uniform(np.log(rad[0]), np.log(rad[1]))); R = int(r * 1.5) + 2
            cx, cy = rng.uniform(0, N, 2); q = np.arange(-R, R + 1)
            X, Y = np.meshgrid(q, q)
            # Dışbükey çokgen: rastgele yönlü kenarların kesişimi
            an = np.arange(k := rng.integers(5, 9)) * 2 * np.pi / k + rng.uniform(-0.35, 0.35, k); w = rng.uniform(0.62, 1, k)
            f = np.stack([(X * np.cos(t) + Y * np.sin(t)) / (r * u) for t, u in zip(an, w)])
            d = np.maximum((np.clip(f, 0, None) ** 7).sum(0) ** (1 / 7), 0)
            m = d < 1
            tilt = rng.normal(0, 0.16, 2)
            z = np.clip((1 - d ** 3.0), 0, 1) ** flat
            h = (rng.uniform(*top) * (0.35 + 0.65 * z) * (r / rad[1]) ** 0.3 + (X * tilt[0] + Y * tilt[1]) / r * 0.12 * z)
            lu = rng.uniform(*lum) * (0.55 + 0.45 * z ** 0.5)
            hu = np.clip(rng.normal(*hue), 0, 1)
            self.splat((X + cx)[m], (Y + cy)[m], h[m], np.broadcast_to(lu, X.shape)[m], np.full(m.sum(), hu))

    def leaves(self, n, size, top, lum, hue):
        for _ in range(n):
            L = rng.uniform(*size); R = int(L) + 2; q = np.arange(-R, R + 1); X, Y = np.meshgrid(q, q)
            a = rng.uniform(0, 6.28); c, s = np.cos(a), np.sin(a); u = (X * c + Y * s) / L; v = (Y * c - X * s) / L
            wv = 0.42 * np.sqrt(np.clip(1 - u * u, 0, 1)) * (1 + 0.07 * np.cos(u * 14)) * (1 - 0.35 * u)
            m = (np.abs(u) < 1) & (np.abs(v) < wv)
            if not m.any(): continue
            curl = rng.uniform(-0.2, 0.4); t = rng.normal(0, 0.12, 2)
            h = rng.uniform(*top) + curl * (v / np.maximum(wv, 0.05)) ** 2 * 0.18 + u * t[0] + v * t[1]
            vein = (np.abs(v) < 0.035) | (np.abs(((u * 5 + np.abs(v) * 6) % 1) - 0.5) > 0.46)
            lu = rng.uniform(*lum) * (1 - 0.20 * vein) * (1 + 0.16 * np.sign(v) * np.sign(curl))
            cx, cy = rng.uniform(0, N, 2)
            self.splat((X + cx)[m], (Y + cy)[m], h[m], lu[m], np.full(m.sum(), np.clip(rng.normal(*hue), 0, 1)))

    def done(self, ao=0.6, soft=0.6, contrast=1.0, relief=1.0):
        """Oyukları karart, ortalamayı 1 orana getir"""
        h = blur(self.h, soft)
        occ = sum(np.clip(blur(h, s) - h, 0, 1) * k for s, k in ((3, 1.4), (9, 1.2), (24, 0.8)))
        lum = blur(self.lum, 0.45) * np.exp(-ao * 4.0 * occ)
        lum = np.maximum(lum / lum.mean(), 0.02) ** contrast
        lum /= lum.mean()
        return np.clip(np.sqrt(lum) * 0.5, 0, 1), np.clip(blur(self.hue, 0.6), 0, 1), np.clip(0.5 + (h - h.mean()) * relief, 0, 1)


def soil_base(lumv=0.35):
    big, fine = noise(1.6, 2, 60), noise(0.7, 20)
    h = 0.20 * big + 0.13 * fine
    return Layer(h, 0.75 + lumv * (0.5 * big + 0.5 * fine), 0.35 + 0.3 * big)


# --- çim: altta toprak, üstünde üç boy yaprak, seyrek yonca ve kuru sap
g = soil_base(); g.lum *= 0.42
clump = noise(1.7, 2, 22)
g.blades(56000, (18, 40), (1.7, 3.0), (0.35, 0.65), (0.50, 0.95), (0.35, 0.16), curl=0.4)
g.blades(32000, (28, 60), (1.9, 3.5), (0.55, 0.95), (0.75, 1.25), (0.50, 0.20), dens=0.25 + 0.75 * clump, curl=0.45)
g.blades(2600, (30, 62), (1.8, 3.0), (0.8, 1.1), (1.25, 1.75), (0.95, 0.08), dens=0.2 + 0.8 * (1 - clump))
g.leaves(900, (5, 9), (0.55, 0.85), (0.9, 1.3), (0.15, 0.08))
grass = g.done(ao=0.75, contrast=0.92, relief=0.9)

# --- toprak: kesek, ince çatlak, çakıl, tek tük ot
s = soil_base(0.7)
crack = np.abs(noise(1.25, 4, 90) - 0.5) * 2
cm = np.clip(1 - crack * 16, 0, 1) * np.clip(noise(1.5, 2, 14) * 4 - 2.2, 0, 1)
s.h += 0.16 * (noise(1.3, 8, 80) - 0.5) - 0.07 * cm; s.lum -= 0.22 * cm
s.stones(900, (3, 9), (0.30, 0.46), (0.7, 1.15), (0.55, 0.2))
s.stones(130, (9, 24), (0.34, 0.55), (0.85, 1.35), (0.35, 0.2))
s.blades(2600, (14, 34), (1.8, 3.0), (0.4, 0.6), (0.8, 1.3), (0.9, 0.1), dens=np.clip(clump * 1.6 - 0.6, 0, 1))
soil = s.done(ao=0.7, contrast=0.95)

# --- kaya: üç boy kırık düzlem, tabaka çizgileri, ince çatlak, liken
warp = noise(1.7, 1, 24); warp2 = noise(1.7, 1, 24); yy, xx = np.mgrid[0:N, 0:N] / N


def facets(n, amp, squash):
    """Eğik kırık düzlemleri (döşenebilir Voronoi): yükseklik, kenara uzaklık (hücre boyu), düzlem tonu"""
    pts = rng.uniform(0, 1, (n, 2)); t = rng.uniform(-1, 1, (n, 3))
    tile = np.concatenate([pts + (i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    w = np.stack([xx + amp * (warp - 0.5), yy + amp * (warp2 - 0.5)], -1)
    d, i = cKDTree(tile * (1, squash)).query(w * (1, squash), k=2, workers=-1)
    f = i[..., 0]; o = (w - tile[f]) * np.sqrt(n); t = t[f % n]
    return t[..., 2] * 0.5 + (o[..., 0] * t[..., 0] + o[..., 1] * squash * t[..., 1]) * 0.8, (d[..., 1] - d[..., 0]) * np.sqrt(n), t[..., 2]


h1, e1, t1 = facets(26, 0.22, 1.7); h2, e2, t2 = facets(190, 0.12, 1.5); h3, e3, t3 = facets(1500, 0.05, 1.3)
grain = noise(0.6, 40); mid = noise(1.3, 4, 200); ridge = 1 - 2 * np.abs(noise(1.25, 5, 140) - 0.5)
strata = noise(1.25, 5, 240, aniso=(2.0, 0.7)); broken = np.clip(noise(1.4, 2, 24) * 3 - 1, 0, 1)
crack = np.clip(1 - e1 / 0.05, 0, 1) * broken + 0.6 * np.clip(1 - e2 / 0.07, 0, 1) * np.clip(noise(1.4, 3, 40) * 3.4 - 1.7, 0, 1)
h = 0.45 + 0.15 * h1 + 0.085 * h2 + 0.034 * h3 * (0.4 + broken) + 0.11 * (strata - .5) + 0.13 * (ridge - .5) ** 2 + 0.05 * (grain - .5) - 0.10 * crack
lum = (0.78 + 0.20 * mid + 0.30 * (grain - .5) + 0.20 * (strata - .5) + 0.10 * t1 + 0.13 * t2 + 0.07 * t3) * (1 - 0.45 * crack)
lichen = np.clip(noise(1.3, 6, 160) * 3.4 - 2.3, 0, 1) * (0.5 + 0.5 * grain)
rock = Layer(h, lum * (1 + 0.28 * lichen), 0.4 + 0.3 * (strata - .5) + 0.5 * lichen).done(ao=0.75, soft=0.5, contrast=1.15, relief=1.3)

# --- kar: rüzgâr dalgası, kabuk, iri taneler
drift = noise(1.9, 2, 26, aniso=(1.0, 2.4)); crust = noise(1.3, 12, 200); fine = noise(0.45, 90)
wave = np.clip(noise(1.9, 3, 60, aniso=(0.8, 1.7)) * 1.5 - 0.25, 0, 1) ** 1.3      # rüzgârın oyduğu sırtlar
h = 0.36 + 0.28 * drift + 0.13 * wave + 0.10 * crust + 0.05 * fine
sp = (rng.uniform(0, 1, (N, N)) > 0.9985).astype(float)
snow = Layer(h, 0.90 + 0.08 * drift + 0.05 * wave + 0.09 * crust + 0.06 * fine + blur(sp, 0.7) * 1.8, 0.35 + 0.4 * drift).done(ao=0.4, contrast=0.9, relief=1.1)

# --- yaprak örtüsü (sonbahar)
l = soil_base(); l.lum *= 0.6
l.blades(16000, (16, 40), (1.8, 3.0), (0.3, 0.5), (0.5, 0.9), (0.2, 0.1))
l.leaves(4300, (9, 19), (0.42, 0.70), (0.55, 1.15), (0.45, 0.28))
l.leaves(1100, (11, 22), (0.66, 0.92), (0.95, 1.55), (0.72, 0.22))
leaf = l.done(ao=0.6, contrast=0.95, relief=0.8)

# --- çakıl (kıyı)
p = soil_base(0.5); p.h *= 0.5
p.stones(4200, (4, 12), (0.25, 0.6), (0.6, 1.2), (0.45, 0.22))
p.stones(420, (12, 32), (0.5, 0.9), (0.7, 1.35), (0.4, 0.22))
pebble = p.done(ao=0.7, contrast=0.95, relief=0.95)

img = np.vstack([np.hstack(k) for k in (grass, soil, rock, snow, leaf, pebble)])
Image.fromarray((img * 255 + 0.5).astype(np.uint8)).convert('RGB').save(OUT, quality=80, method=6)
print(img.shape, os.path.getsize(OUT) // 1024, 'KB')
