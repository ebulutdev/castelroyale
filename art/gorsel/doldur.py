"""Doku adalarının arası komşu renkle doldurulur (it-çek): uzaktan bakınca küçülen dokuda siyah kenar oluşmasın."""
import numpy as np


def doldur(a, dolu):
    """a (H×W×K, 0..1), dolu (H×W): geçerli piksel. H ve W ikinin kuvveti"""
    P = [(a * dolu[..., None], dolu.astype(np.float32))]
    while P[-1][0].shape[0] > 1:
        r, w = P[-1]; h = r.shape[0] // 2; r2 = r.reshape(h, 2, h, 2, -1).sum((1, 3)); w2 = w.reshape(h, 2, h, 2).sum((1, 3)); k = np.maximum(w2, 1e-6); P.append((r2 / k[..., None] * (w2 > 0)[..., None], (w2 > 0).astype(np.float32)))
    alt = P[-1][0]
    for r, w in P[-2::-1]: alt = np.where(w[..., None] > 0, r / np.maximum(w, 1e-6)[..., None], alt.repeat(2, 0).repeat(2, 1))
    return alt


if __name__ == '__main__':          # pişmiş dosyaları yerinde düzeltir: python doldur.py <klasör> <ad>…
    import sys
    from PIL import Image
    for ad in sys.argv[2:]:
        y = f'{sys.argv[1]}/struct_{ad}'; c = np.asarray(Image.open(y + '.webp').convert('RGB')).astype(np.float32) / 255; n = np.asarray(Image.open(y + '_n.webp').convert('RGB')).astype(np.float32) / 255
        dolu = ~((c.max(-1) < .035) & (np.abs(n - [.5, 1, .5]).max(-1) < .06)); dolu &= np.roll(dolu, 1, 0) & np.roll(dolu, 1, 1) & np.roll(dolu, -1, 0) & np.roll(dolu, -1, 1)
        for a, e, k in ((c, '.webp', 90), (n, '_n.webp', 91)): Image.fromarray((np.clip(doldur(a, dolu), 0, 1) * 255 + .5).astype(np.uint8)).save(y + e, quality=k, method=6)
        print(ad, 'dolu %', round(float(dolu.mean()) * 100))
