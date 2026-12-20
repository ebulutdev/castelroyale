# KIŞ SANCAĞI son işlem: şarkının kick zarfına bağlı Mylancore titreşimi (zoom vuruşu, sarsıntı, renk ayrışması),
# drop flaşı, renk grade, gren, Türkçe yazılar ve logo kartı.
#   python post4.py kare_klasörü çıktı_klasörü şarkı.mp3 [--ilk=a --son=b]
import os, sys, math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from multiprocessing import Pool
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman4 as Z
src, dst, song = sys.argv[1:4]
OPT = dict(a[2:].split('=', 1) for a in sys.argv[4:] if a.startswith('--') and '=' in a)
os.makedirs(dst, exist_ok=True)
W, H = Z.W, Z.H
FPS = Z.FPS
ss = lambda a, b, x: float(np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1)))
FONT = 'C:/Windows/Fonts/georgiab.ttf'
FONT2 = 'C:/Windows/Fonts/seguibl.ttf'

# ---- kick zarfı (şarkının 30 sn'lik kesitinden, 30 fps'ye)
_KF = os.path.join(dst, '_kick.npy')
if not os.path.exists(_KF):
    from scipy.signal import butter, sosfilt
    sr = 22050
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{Z.SARKI_OFS:.4f}', '-t', f'{Z.END + .2:.3f}', '-i', song, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True).stdout
    y = np.frombuffer(raw, np.float32).astype(float)
    lo = np.abs(sosfilt(butter(3, 140, 'low', fs=sr, output='sos'), y))
    hop = sr // 240
    e = np.array([lo[i:i + hop].mean() for i in range(0, len(lo) - hop, hop)])
    on = np.maximum(0, np.diff(e, prepend=e[0]))
    on /= np.percentile(on[on > 0], 99.5) + 1e-9
    k = np.zeros_like(on)                      # tepe + sönüm (240 Hz)
    for i in range(len(on)):
        k[i] = max(min(on[i], 1.4), (k[i - 1] if i else 0) * math.exp(-1 / (240 * .085)))
    np.save(_KF, k)
KICK = np.load(_KF)
kick = lambda t: float(np.interp(t * 240, np.arange(len(KICK)), KICK))


def vib(t):
    """titreşim şiddeti: yükselişte orta, donmada az, sessizlikte yok, riser'da artar, drop'ta tam, logoda söner"""
    v = .55 + .25 * ss(0, 3.8, t)
    v *= 1 - .75 * ss(Z.DONMA - .3, Z.DONMA + .3, t) * (1 - ss(Z.COZ, Z.COZ + .2, t))
    v *= 1 - ss(Z.SESSIZ0 - .1, Z.SESSIZ0 + .1, t) * (1 - ss(Z.SESSIZ1 - .05, Z.DROP, t))
    v = max(v, ss(Z.SESSIZ1, Z.DROP, t) ** 2 * .9 * (t < Z.DROP))
    if t >= Z.DROP:
        v = 1.15 * (1 - .65 * ss(Z.LOGO - .3, Z.LOGO + .8, t))
    return v


def hsh(x, s):
    return (math.sin(x * 127.1 + s * 311.7) * 43758.5453) % 1 * 2 - 1


def vn(x, s):
    i = math.floor(x)
    u = x - i
    w = u * u * (3 - 2 * u)
    return hsh(i, s) * (1 - w) + hsh(i + 1, s) * w


# ---- yazılar: (başlangıç, bitiş, metin, boy, y oranı, ağırlık)  — minimalist, beyaz, SF benzeri (Segoe UI Variable Display)
FONTV = 'C:/Windows/Fonts/SegUIVar.ttf'
YAZI = [   # (başlangıç, bitiş, İngilizce, Türkçe, boy, y oranı)
    (.15, 1.85, 'Winter falls.', 'Kış geldi.', 72, .16),
    (1.92, 3.80, 'Only one banner\nwill stand.', 'Kıtada yalnızca bir sancak kalacak.', 64, .15),
    (Z.DIKILDI - .02, Z.DIKILDI + 1.9, 'Plant your banner.\nClaim the land.', 'Sancağını dik, bölgeni al.', 62, .14),
    (Z.M_ALACA, Z.M_KAR - .05, 'Seasons turn,', 'Mevsimler döner,', 66, .15),
    (Z.M_KAR, Z.M_GECE - .15, 'alliances are tested.', 'ittifaklar sınanır.', 66, .15),
    (Z.DROP, Z.DROP + 1.6, 'And war begins.', 'Ve savaş başlar.', 70, .15),
    (Z.SHOT_T['yikim'][0] + .1, Z.SHOT_T['yikim'][1], 'Towers fall.', 'Kuleler yıkılır.', 70, .15),
    (Z.SHOT_T['girdap'][0], Z.SHOT_T['girdap'][1] - .1, 'One alliance\nwill take the continent.', 'Kıtayı tek bir ittifak fetheder.', 62, .14),
]


def font(size, wt):
    f = ImageFont.truetype(FONTV, size)
    try:
        f.set_variation_by_name(wt)
    except Exception:
        pass
    return f


def text_layer(txt, size, wt='Semibold Display', track=-.012, col=(1., 1., 1.)):
    """beyaz metin + çok yumuşak gölge. track: em cinsinden harf aralığı (negatif = SF gibi sıkı)"""
    f = font(size, wt)
    lines = txt.split('\n')
    tr = size * track
    def lw(ln):
        if abs(tr) < .5:
            return f.getlength(ln)
        return sum(f.getlength(c) + tr for c in ln) - tr
    ws = [lw(ln) for ln in lines]
    lh = int(size * 1.18)
    pad = 60
    w, h = int(max(ws)) + 2 * pad, lh * len(lines) + 2 * pad
    mask = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(mask)
    for j, ln in enumerate(lines):
        x = (w - ws[j]) / 2
        if abs(tr) < .5:
            d.text((x, pad + j * lh), ln, font=f, fill=255)
        else:
            for i, c in enumerate(ln):
                d.text((x, pad + j * lh), c, font=f, fill=255)
                x += f.getlength(c) + tr
    m = np.asarray(mask, float) / 255
    colA = np.ones((h, w, 3)) * np.array(col)
    shadow = np.asarray(mask.filter(ImageFilter.GaussianBlur(size * .22)), float) / 255
    return dict(m=m, col=colA, shadow=shadow)


_TL = {}


def comp_text(a, L, cx, cy, sc_, al, sh_k=.42):
    if al <= .003:
        return a
    m, col, sh = L['m'], L['col'], L['shadow']
    h, w = m.shape
    if abs(sc_ - 1) > .003:
        nw, nh = max(2, int(w * sc_)), max(2, int(h * sc_))
        rs = lambda x: np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).resize((nw, nh), Image.BICUBIC), float) / 255
        m, sh = rs(m), rs(sh)
        col = np.asarray(Image.fromarray((col * 255).astype(np.uint8)).resize((nw, nh), Image.BICUBIC), float) / 255
        h, w = nh, nw
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xb <= xa or yb <= ya:
        return a
    sl = (slice(ya - y0, yb - y0), slice(xa - x0, xb - x0))
    reg = a[ya:yb, xa:xb]
    reg = reg * (1 - (sh[sl] * sh_k * al)[..., None])
    reg = reg * (1 - (m[sl] * al)[..., None]) + col[sl] * (m[sl] * al)[..., None]
    a[ya:yb, xa:xb] = reg
    return a


def ikili(a, key, en, tr, size, cx, cy, al, al2=None):
    """büyük İngilizce satır + altında küçük, parantez içinde Türkçe çeviri"""
    if key not in _TL:
        _TL[key] = (text_layer(en, size, 'Semibold Display', -.015),
                    text_layer(f'({tr})', int(size * .46), 'Regular Text', .01, (.86, .86, .86)))
    A, B = _TL[key]
    a = comp_text(a, A, cx, cy, 1., al)
    hA, hB = A['m'].shape[0] - 120, B['m'].shape[0] - 120
    a = comp_text(a, B, cx, cy + hA / 2 + size * .20 + hB / 2, 1., al if al2 is None else al2, .30)
    return a


def logo(a, t):
    u = ss(Z.LOGO, Z.LOGO + .55, t)
    if u <= 0:
        return a
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3 + 12 * u))
    bl = np.asarray(im, float) / 255
    a = a * (1 - u) + bl * u * (1 - .55 * u)
    e = 1 - ss(Z.LOGO, Z.LOGO + .6, t)
    a2 = ss(Z.LOGO + .35, Z.LOGO + .85, t)
    a = ikili(a, 'son', 'Coming soon\nto all platforms', 'Çok yakında tüm platformlarda', 84, W / 2, H * .45 + 16 * e, u, a2)
    return a


def grade(a, t):
    l = a.mean(-1, keepdims=True)
    sh = np.clip(1 - l * 2.2, 0, 1)
    hi = np.clip(l * 1.6 - .5, 0, 1)
    a = a + sh * np.array((-.010, .004, .016)) + hi * np.array((.018, .006, -.016))
    a = np.clip(a, 0, 1)
    a = a * a * (3 - 2 * a) * .22 + a * .78                       # yumuşak S eğrisi
    return a


yy_, xx_ = np.mgrid[0:H, 0:W]
RN = np.hypot((xx_ - W / 2) / (W / 2), (yy_ - H / 2) / (H / 2)) / 1.414
VIG = (np.clip(RN, 0, 1) ** 2.2)[..., None]


def xform(im, z, dx, dy, rot):
    """merkez etrafında ölçek + kaydırma + dönme (kenarlar dolu kalsın diye z ≥ 1.04)"""
    c, s = math.cos(rot), math.sin(rot)
    a_, b_ = c / z, s / z
    d_, e_ = -s / z, c / z
    cx, cy = W / 2 + dx, H / 2 + dy
    return im.transform((W, H), Image.AFFINE, (a_, b_, W / 2 - a_ * cx - b_ * cy, d_, e_, H / 2 - d_ * cx - e_ * cy), resample=Image.BICUBIC)


def isle(f):
    t = (f + .5) / FPS
    p = os.path.join(src, f'{f:04d}.png')
    im = Image.open(p).convert('RGB')
    if im.size != (W, H):
        im = im.resize((W, H), Image.BICUBIC)
    k = kick(t)
    v = vib(t)
    e = min(k, 1.3) * v
    dp = math.exp(-max(t - Z.DROP, 0) / .30) * (t >= Z.DROP)
    z = 1.045 + .055 * e + .10 * dp + .02 * math.exp(-max(t - Z.DIKILDI, 0) / .25) * (t >= Z.DIKILDI)
    sgn = 1 if int(t / Z.BEAT) % 2 else -1
    dx = (16 * e + 30 * dp) * vn(t * 38, 1) + 2.2 * v * vn(t * 11, 5)
    dy = (16 * e + 30 * dp) * vn(t * 41, 2) + 2.2 * v * vn(t * 13, 6)
    rot = math.radians(.75) * e * sgn + math.radians(1.6) * dp * vn(t * 30, 3)
    base = xform(im, z, dx, dy, rot)
    a = np.asarray(base, float) / 255
    # renk ayrışması: R dışa, B içe (vuruşta)
    ca = .0028 + .0075 * e + .012 * dp
    if ca > .003:
        r_ = np.asarray(xform(im, z * (1 + ca), dx, dy, rot), float)[..., 0] / 255
        b_ = np.asarray(xform(im, z * (1 - ca * .8), dx, dy, rot), float)[..., 2] / 255
        a = np.stack([r_, a[..., 1], b_], -1)
    a = grade(a, t)
    # flaşlar: drop beyaz, sancak altın, kesmelerde kısa parlama
    w = .75 * dp ** 1.5
    w2 = .35 * math.exp(-max(t - Z.DIKILDI, 0) / .14) * (t >= Z.DIKILDI)
    if w > .01:
        a = a + (1 - a) * w
    if w2 > .01:
        a = a + (np.array((1., .78, .42)) - a) * w2 * .6
    for c_ in [s[1] for s in Z.SHOTS[2:]]:
        q = t - c_
        if 0 <= q < .12:
            a = a + (1 - a) * .18 * (1 - q / .12)
    a = a * (1 - (.30 + .12 * e) * VIG)
    # gren
    g = np.random.default_rng(f).standard_normal((H // 2, W // 2)).astype(np.float32)
    g = np.asarray(Image.fromarray(g).resize((W, H), Image.BILINEAR))[..., None]
    a = a + g * .012
    # açılış: siyahtan bir vuruşla
    a = a * min(1., .15 + t / .18)
    # yazılar: vuruşta "pop" ile girer
    for i, (t0, t1, en, tr, sz, yr) in enumerate(YAZI):
        if t0 <= t < t1:
            u = t - t0
            ui = ss(0, .28, u)
            al = ui * (1 - ss(t1 - .22, t1, t))
            a2 = ss(.12, .45, u) * (1 - ss(t1 - .22, t1, t))
            rise = 14 * (1 - ui)
            a = ikili(a, i, en, tr, sz, W / 2 + dx * .15, H * yr + rise + dy * .15, al, a2)
    a = logo(a, t)
    a = a * (1 - ss(Z.END - .35, Z.END, t))
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(dst, f'{f:04d}.png'), compress_level=1)
    return f


if __name__ == '__main__':
    a, b = int(OPT.get('ilk', 0)), int(OPT.get('son', Z.FRAMES - 1))
    fs = [f for f in range(a, b + 1) if os.path.exists(os.path.join(src, f'{f:04d}.png'))]
    with Pool(10) as pl:
        for i, f in enumerate(pl.imap_unordered(isle, fs, 4)):
            if i % 100 == 0:
                print(i, len(fs), flush=True)
    print('son işlem tamam', len(fs))
