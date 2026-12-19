"""Kusursuz döşenen (seamless) eski parşömen dokusu üretir.
FFT ile filtrelenmiş gürültü doğal olarak periyodiktir → kenar dikişi olmaz.
Çıktı: client/assets/ui/parchment/parchment_tile.webp (512 px), parchment_dark.webp (kenar/başlık bandı)
Çalıştır: python art/ui/parchment.py
"""
import numpy as np
from PIL import Image
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'client' / 'assets' / 'ui' / 'parchment'
OUT.mkdir(parents=True, exist_ok=True)
N = 512
rng = np.random.default_rng(1207)


def fnoise(beta, aniso=(1.0, 1.0), seed=None):
    """1/f^beta spektrumlu periyodik gürültü, 0..1"""
    r = np.random.default_rng(seed)
    fx = np.fft.fftfreq(N)[None, :] * aniso[0]
    fy = np.fft.fftfreq(N)[:, None] * aniso[1]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    spec = (r.normal(size=(N, N)) + 1j * r.normal(size=(N, N))) / f ** beta
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec))
    n -= n.min(); n /= n.max()
    return n


def make(base, seed):
    mott = fnoise(1.9, seed=seed)                    # büyük lekeler
    mid = fnoise(1.3, seed=seed + 1)                 # orta doku
    fib = fnoise(0.9, aniso=(0.18, 1.6), seed=seed + 2)  # yatay lif (kâğıt hamuru)
    speck = fnoise(0.2, seed=seed + 3)               # ince benek
    stain = np.clip((fnoise(2.2, seed=seed + 4) - 0.62) * 4.0, 0, 1)  # çay/su lekesi halkaları
    ring = np.exp(-((stain - 0.35) ** 2) / 0.006) * (stain > 0)

    lum = (0.86 + 0.11 * (mott - 0.5) + 0.07 * (mid - 0.5) + 0.05 * (fib - 0.5)
           - 0.02 * stain - 0.022 * ring)
    lum -= 0.22 * np.clip((speck - 0.82) * 6, 0, 1)   # koyu benekler
    lum = np.clip(lum, 0, 1.05)
    warm = 0.5 + 0.5 * (mott - 0.5) * 1.4             # sıcak/soğuk ton kayması
    b = np.array(base, dtype=np.float32) / 255.0
    rgb = np.empty((N, N, 3), np.float32)
    rgb[..., 0] = lum * (b[0] + 0.03 * warm)
    rgb[..., 1] = lum * (b[1] - 0.012 * warm - 0.02 * stain)
    rgb[..., 2] = lum * (b[2] - 0.05 * warm)
    return (np.clip(rgb, 0, 1) * 255).astype(np.uint8)


Image.fromarray(make((246, 228, 186), 11)).save(OUT / 'parchment_tile.webp', quality=88, method=6)
Image.fromarray(make((214, 186, 136), 23)).save(OUT / 'parchment_dark.webp', quality=88, method=6)
print('ok', OUT)
