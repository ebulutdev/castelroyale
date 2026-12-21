# SON NEFES son işlem: göz kapakları, rüya bulanıklığı ve vinyet, eşleşen kesmede beyaz parlama, isabet sarsıntısı, kararma
#   python post3.py kare_klasörü çıktı_klasörü
import os, sys
import numpy as np
from PIL import Image, ImageFilter
from multiprocessing import Pool
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman3 as Z
src, dst = sys.argv[1:3]
os.makedirs(dst, exist_ok=True)
W, H = Z.W, Z.H
yy, xx = np.mgrid[0:H, 0:W]
r = np.hypot((xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2)) / 1.414
VIG = np.clip(r, 0, 1)[..., None]
ss = lambda a, b, x: float(np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1)))


def kapak(img, k):
    """k: 0 açık → 1 kapalı. Yumuşak kenarlı, kavisli göz kapakları"""
    if k <= 0:
        return img
    c = (H / 2) * (1 - k)
    curve = (1 - ((xx - W / 2) / (W * .62)) ** 2) * H * .06
    d = np.abs(yy - H / 2) - (c + curve * (1 - k))
    m = np.clip(d / (H * .05) + .5, 0, 1)[..., None]
    return img * (1 - m)


def isle(f):
    t = (f + .5) / Z.FPS
    p = os.path.join(src, f'{f:04d}.png')
    im = Image.open(p).convert('RGB')
    a = np.asarray(im, float) / 255
    # rüya: kenarlar kararır, görüntü bulanıklaşır
    bl = ss(Z.KARAR, Z.KAPAN + .3, t) * (t < Z.UYAN)
    if bl > 0:
        b = np.asarray(im.filter(ImageFilter.GaussianBlur(2 + 14 * bl)), float) / 255
        a = a * (1 - bl * .85) + b * bl * .85
    v = .28 + .55 * ss(Z.KARAR, Z.UYAN - .2, t) * (Z.GECIS <= t < Z.UYAN) + .25 * (Z.POV <= t < Z.GECIS) + .25 * ss(Z.SAVAS_SON + 2, Z.END, t)
    a = a * (1 - v * VIG ** 2.2)
    # isabet: kırmızı nabız
    h = np.exp(-((t - Z.ISABET) / .12) ** 2)
    if h > .01:
        a = a * (1 - .25 * h) + np.array((.45, .02, .01)) * .25 * h * VIG
    # göz kapakları
    k = 0.
    if Z.DUSUS - .25 <= t < Z.POV + .5:
        k = 1 - ss(Z.POV - .05, Z.POV + .45, t) if t >= Z.POV - .05 else ss(Z.DUSUS - .25, Z.POV - .05, t)
        if t >= Z.POV + .1:
            k = max(k, .35 * np.exp(-((t - Z.POV - .25) / .12) ** 2))
    if Z.EL + 1.3 <= t < Z.GECIS:              # ağırlaşan göz kırpması
        k = max(k, .85 * np.exp(-((t - (Z.EL + 1.6)) / .09) ** 2))
    if Z.KAPAN - .25 <= t < Z.UYAN:
        k = max(k, ss(Z.KAPAN - .25, Z.UYAN - .45, t))
    if Z.UYAN <= t < Z.UYAN + .35:
        k = max(k, 1 - ss(Z.UYAN, Z.UYAN + .22, t))
    a = kapak(a, k)
    # eşleşen kesme: beyaz parlama
    w = np.exp(-((t - Z.GECIS) / .09) ** 2)
    if w > .01:
        a = a + (1 - a) * .85 * w
    # drop: kısa beyaz-turuncu patlama
    w = np.exp(-((t - Z.UYAN - .25) / .07) ** 2)
    if w > .01:
        a = a + (np.array((1., .8, .55)) - a) * .45 * w
    # açılış ve kapanış
    a = a * ss(0, .4, t) * (1 - ss(Z.KARAR_SON, Z.END - .1, t))
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(dst, f'{f:04d}.png'), compress_level=1)
    return f


if __name__ == '__main__':
    fs = [f for f in range(Z.FRAMES) if os.path.exists(os.path.join(src, f'{f:04d}.png'))]
    with Pool(12) as pl:
        for i, f in enumerate(pl.imap_unordered(isle, fs, 8)):
            if i % 100 == 0:
                print(i, len(fs), flush=True)
    print('son işlem tamam', len(fs))
