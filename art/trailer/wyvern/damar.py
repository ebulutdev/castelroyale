# Kanat zarı dokusu: her panel için dallanan damar ağı, yırtık kenar ve lekeler. Çıktı 4 panel yan yana (R: damar, G: leke, B: opaklık)
#   python damar.py ÇIKTI.png      u: panel boyunca (kaburgadan kaburgaya), v: aşağı (0 = bilek/kol, 1 = arka kenar)
import sys, math
import numpy as np, cv2

W, H, SS = 1024, 1536, 2
r = np.random.default_rng(12)


def dal(img, x, y, a, w, n, depth, bias):
    """rastgele yürüyüşle damar çizer, yanlara ince dallar atar"""
    pts = [(x, y)]
    st = 11 * SS
    for i in range(n):
        a += r.normal(0, .11) + (bias - a) * .035
        x += math.cos(a) * st
        y += math.sin(a) * st
        if not (-40 < x < W * SS + 40 and -40 < y < H * SS + 40):
            break
        pts.append((x, y))
        ww = max(1., w * (1 - i / n) ** .7)
        cv2.line(img, tuple(int(q * 8) for q in pts[-2]), tuple(int(q * 8) for q in pts[-1]), 255, max(1, int(round(ww * SS))), cv2.LINE_AA, 3)
        if depth < 4 and r.random() < (.17, .15, .13, .10)[depth]:
            s = r.choice((-1, 1))
            na = a + s * r.uniform(.45, 1.0)
            dal(img, x, y, na, ww * .60, int((n - i) * r.uniform(.45, .85)) + 5, depth + 1, na + s * .1)


out = []
for p in range(4):
    d = np.zeros((H * SS, W * SS), np.uint8)
    for k in range(5):              # bilekten yelpaze gibi açılan ana damarlar
        x0 = W * SS * (.06 + .88 * (k + .5) / 5)
        dal(d, x0 if p == 0 else W * SS * (.35 + .06 * k), -10, math.pi / 2 + (0 if p == 0 else (k - 2) * .16), 6.5, 170, 0, math.pi / 2 + (k - 2) * .10)
    for k in range(13):             # iki kaburgadan içeri giren yan damarlar
        y0 = H * SS * (.04 + .9 * (k + r.uniform(.2, .8)) / 13)
        dal(d, -6, y0, .75, 4.4, 70, 1, .85)
        dal(d, W * SS + 6, y0, math.pi - .75, 4.4, 70, 1, math.pi - .85)
    d = cv2.resize(d, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    d = np.clip(d * .8 + cv2.GaussianBlur(d, (0, 0), 3) * .9, 0, 1)
    # leke: çok ölçekli gürültü
    n = np.zeros((H, W), np.float32)
    for o in range(6):
        g = 4 * 2 ** o
        n += cv2.resize(r.random((g * 3 // 2, g)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC) * .5 ** o
    n = np.clip((n - n.min()) / (n.max() - n.min()), 0, 1)
    # opaklık: arka kenarda ince saçaklar, birkaç yırtık ve delik
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    e = np.zeros(W, np.float32)
    for o in range(5):
        g = 9 * 2 ** o
        e += np.interp(np.arange(W), np.linspace(0, W, g), r.random(g)) * .55 ** o
    e = (e - e.min()) / (e.max() - e.min())
    a = np.clip((H - 4 - e[None] * 34 - y) / 2.5, 0, 1)
    for k in range(r.integers(4, 7)):       # V yırtık
        cx, dep, wd = r.uniform(.12, .88) * W, r.uniform(45, 190), r.uniform(8, 26)
        yy = np.clip((y - (H - 40 - dep)) / dep, 0, 1.4)
        wob = np.interp(np.arange(H), np.linspace(0, H, 160), r.normal(0, 5, 160))[:, None]
        a = np.minimum(a, np.clip((np.abs(x - cx - wob) - wd * yy ** 1.6) / 1.8, 0, 1) + (yy <= 0))
    for k in range(r.integers(2, 5)):       # delik
        cx, cy, R = r.uniform(.15, .85) * W, r.uniform(.5, .9) * H, r.uniform(6, 20)
        th = np.arctan2(y - cy, x - cx)
        rr = np.hypot(x - cx, (y - cy) * .7) / (1 + .25 * np.sin(3 * th + k) + .13 * np.sin(7 * th))
        a = np.minimum(a, np.clip((rr - R) / 1.8, 0, 1))
        n = np.maximum(n, np.clip(1 - (rr - R) / 26, 0, 1) * .95)
    out.append(np.stack([a, n, d], -1))             # cv2 BGR
cv2.imwrite(sys.argv[1], (np.concatenate(out, 1) * 255).astype(np.uint8))
