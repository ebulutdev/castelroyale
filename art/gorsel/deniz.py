"""Dalga dokusu: iki bakışın da denizi, gölü bunu okur (client/js/su.js, client/js/fp/water.js).

Okyanus dalga tayfından (Phillips) ters Fourier ile üretilir: kenarı kesintisiz döşenir, dalga sırtları rüzgâra diktir.
  R, G  yüzeyin x ve z eğimi (0,5 = düz; ±EGIM)     B  köpük tutan dalga başı     A  köpük danteli (hücreli)
Çalıştırma: python art/gorsel/deniz.py
"""
import numpy as np
from PIL import Image

N, L = 512, 16.0                        # örnek, dokunun dünyadaki eni (m)
RUZGAR = np.array([0.83, 0.558])        # client/js/weather.js WIND_X, WIND_Z
EGIM = 0.55                             # 1,0 değerinin karşılığı eğim
rng = np.random.default_rng(1453)

k1 = np.fft.fftfreq(N, d=L / N) * 2 * np.pi
kx, kz = np.meshgrid(k1, k1)            # sütun = x, satır = z
k = np.hypot(kx, kz); k[0, 0] = 1
yon = (kx * RUZGAR[0] + kz * RUZGAR[1]) / k
LP = 0.62                               # en iri dalganın ölçüsü (m): boyu yaklaşık 4–5 m
tayf = np.exp(-1 / (k * LP) ** 2) / k ** 4.3 * (0.05 + np.abs(yon) ** 5) * np.where(yon < 0, 0.12, 1.0) * np.exp(-(k * 0.045) ** 2)
tayf[0, 0] = 0
h = np.sqrt(tayf) * (rng.normal(size=(N, N)) + 1j * rng.normal(size=(N, N)))


def ters(a):
    return np.real(np.fft.ifft2(a)) * N * N


sx, sz = ters(1j * kx * h), ters(1j * kz * h)
olcek = 0.17 / np.sqrt((sx ** 2 + sz ** 2).mean() / 2)      # eğimin ortalama sapması
sx, sz, h = sx * olcek, sz * olcek, h * olcek
# Dalga başı sıkışması (yatay kayma): sırtlar sivrilir, köpük orada tutunur
dxx, dzz, dxz = ters(kx * kx / k * h), ters(kz * kz / k * h), ters(kx * kz / k * h)
c = 1.15
J = (1 - c * dxx) * (1 - c * dzz) - (c * dxz) ** 2
esik = np.percentile(J, [1.2, 14])
bas = np.clip((esik[1] - J) / (esik[1] - esik[0]), 0, 1) ** 1.4
for _ in range(2):                      # köpük rüzgârın ardında iz bırakır
    bas = np.maximum(bas, 0.86 * np.roll(np.roll(bas, -1, 0), -1, 1))


def hucre(n, tohum):
    """Döşenen hücre deseni: en yakın iki noktaya uzaklık farkı (damarlı köpük)"""
    r = np.random.default_rng(tohum); p = r.random((n, n, 2)); g = (np.arange(N) + 0.5) / N * n
    X, Y = np.meshgrid(g, g); ix, iy = X.astype(int), Y.astype(int); a = np.full((N, N), 9.0); b = a.copy()
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            q = p[(iy + dy) % n, (ix + dx) % n]; d = np.hypot(ix + dx + q[..., 0] - X, iy + dy + q[..., 1] - Y)
            b = np.where(d < a, a, np.minimum(b, d)); a = np.minimum(a, d)
    return b - a


dantel = np.clip(1 - 0.62 * hucre(9, 3) * 2.0 - 0.38 * hucre(23, 5) * 2.0, 0, 1)
kod = lambda s: np.clip(s / EGIM * 0.5 + 0.5, 0, 1)
im = (np.dstack([kod(sx), kod(sz), bas, dantel]) * 255 + 0.5).astype(np.uint8)
Image.fromarray(im, 'RGBA').save('client/assets/fx/dalga.webp', quality=92, alpha_quality=88, exact=True, method=6)
print('eğim sapması', sx.std().round(3), sz.std().round(3), 'baş', bas.mean().round(3), 'dantel', dantel.mean().round(3))
