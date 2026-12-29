# Yazılar: Apple tarzı (Inter) küçük İngilizce altyazı ve parantezli bilgi notları → saydam katman
import functools, os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import zaman as Z

YAZI = os.environ.get('OSM_FONT', 'C:/Program Files/Blender Foundation/Blender 5.3/5.3/datafiles/fonts/Inter.woff2')


@functools.lru_cache(None)
def font(px, kalin):
    f = ImageFont.truetype(YAZI, px)
    f.set_variation_by_axes([min(32, max(14, px * .72)), kalin])
    return f


@functools.lru_cache(None)
def katman(metin, px, kalin, konum, hiza, aralik=-.012, golge=.62):
    """(y0, x0, renk*alfa, alfa): harf aralığı sıkı, kutu yok, yumuşak gölge"""
    f = font(px, kalin)
    sat = metin.split('\n')
    ls, sa = px * aralik, round(px * 1.30)
    gen = [sum(f.getlength(c) + ls for c in s) - ls for s in sat]
    pay = px * 2
    w, h = int(max(gen) + 2 * pay), sa * len(sat) + 2 * pay
    al = Image.new('L', (w * 2, h * 2), 0)
    f2 = font(px * 2, kalin)
    d = ImageDraw.Draw(al)
    for i, s in enumerate(sat):
        x = {'orta': (w - gen[i]) / 2, 'sol': pay}[hiza] * 2
        for j, c in enumerate(s):
            d.text((x, (pay + i * sa) * 2), c, 255, f2)
            # çift aralığı (kerning) koru
            x += (f2.getlength(s[j:j + 2]) - f2.getlength(s[j + 1:j + 2]) if j + 1 < len(s) else 0) + ls * 2
    al = al.resize((w, h), Image.LANCZOS)
    g1 = np.asarray(al.filter(ImageFilter.GaussianBlur(px * .30)), np.float32) / 255
    g2 = np.asarray(al.filter(ImageFilter.GaussianBlur(px * .07)), np.float32) / 255
    g3 = np.asarray(al.filter(ImageFilter.GaussianBlur(px * .85)), np.float32) / 255          # geniş, belli belirsiz koyuluk: kalabalık zeminde okunurluk
    a = np.asarray(al, np.float32) / 255
    sh = np.clip(g1 * 1.25 * golge + g2 * .55 * golge + g3 * .95 * golge, 0, .82)
    A = a + sh * (1 - a)                        # beyaz yazı + siyah gölge, önceden çarpılmış
    x0 = {'orta': Z.W // 2 - w // 2, 'sol': konum[0] - pay}[hiza]
    # yazının biçimini izleyen çok yumuşak alan: arkasındaki ince doku (zırh halkası, işleme) netsizleşir, kutu görünmez
    b = np.asarray(al.filter(ImageFilter.GaussianBlur(px * .55)), np.float32) / 255
    b = np.clip(b * 3.2, 0, 1)
    b = b * b * (3 - 2 * b)
    return konum[1] - pay, x0, a[..., None], A[..., None], b[..., None]


def bas(kare, i):
    """kare: float32 [H,W,3] 0..1; i: film karesi"""
    t = (i + .5) / Z.FPS
    for metin, a, b in Z.ALTYAZI:
        if a <= t < b:
            yaz(kare, katman(metin, 37, 590, (0, 1452), 'orta'), min(1, (t - a) / .10, (b - t) / .12), .97)
    for metin, a, b, *yer in Z.NOT:
        if a <= t < b:
            yaz(kare, katman(metin, 25, 500, yer[0] if yer else (62, 1372), 'sol', .002, .70), min(1, (t - a) / .18, (b - t) / .16), .86)
    return kare


def yaz(kare, k, op, renk):
    y, x, a, A, b = k
    h, w = a.shape[:2]
    op = max(0., op) ** .8
    r = kare[y:y + h, x:x + w]
    r += (cv2.GaussianBlur(r, (0, 0), 7) * .90 - r) * b * (.85 * op)
    r *= 1 - A * op
    r += a * renk * op
