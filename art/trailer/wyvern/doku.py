# Çelik aşınma dokusu (döşenebilir): R ince çizikler, G darbe/ezik yüksekliği, B pas-kir.   python doku.py ÇIKTI.png
import sys, math
import numpy as np, cv2
r = np.random.default_rng(4)
S = 3072


def wrapline(img, p, q, val, w):
    for ox in (-S, 0, S):
        for oy in (-S, 0, S):
            a, b = p + (ox, oy), q + (ox, oy)
            if max(a[0], b[0]) < -9 or min(a[0], b[0]) > S + 9 or max(a[1], b[1]) < -9 or min(a[1], b[1]) > S + 9:
                continue
            cv2.line(img, tuple(int(k * 16) for k in a), tuple(int(k * 16) for k in b), float(val), w, cv2.LINE_AA, 4)


scr = np.zeros((S, S), np.float32)
layers = [(7000, 40, 260, .10, .35, 1), (1500, 120, 700, .3, .7, 1), (260, 100, 900, .7, 1., 2), (60, 60, 500, .9, 1., 4)]
for n, l0, l1, v0, v1, w in layers:
    lay = np.zeros_like(scr)
    for _ in range(n):
        p = r.random(2) * S
        a = r.normal(0, .55) + (r.random() < .25) * r.uniform(-1.5, 1.5)
        L = math.exp(r.uniform(math.log(l0), math.log(l1)))
        bend = r.normal(0, .18)
        k = 5
        v = r.uniform(v0, v1)
        for i in range(k):
            q = p + np.array((math.cos(a), math.sin(a))) * L / k
            wrapline(lay, p, q, v * (1 - abs(i - k / 2 + .5) / k), w)
            p, a = q, a + bend / k
    scr = np.maximum(scr, lay)


def fb(o0, octv, g=.5):
    s = np.zeros((S, S), np.float32)
    for o in range(octv):
        k = o0 * 2 ** o
        q = r.random((k, k)).astype(np.float32)
        q = np.pad(q, 2, mode='wrap')
        m = cv2.resize(q, None, fx=S / k, fy=S / k, interpolation=cv2.INTER_CUBIC)
        z = int(2 * S / k)
        s += m[z:z + S, z:z + S] * g ** o
    return (s - s.min()) / (s.max() - s.min())


dent = np.zeros((S, S), np.float32)
y, x = np.mgrid[0:S, 0:S].astype(np.float32)
for _ in range(120):
    c, R = r.random(2) * S, math.exp(r.uniform(math.log(24), math.log(190)))
    dx, dy = (x - c[0] + S / 2) % S - S / 2, (y - c[1] + S / 2) % S - S / 2
    a = r.uniform(0, 3.14)
    u, v = dx * math.cos(a) + dy * math.sin(a), (-dx * math.sin(a) + dy * math.cos(a)) * r.uniform(1, 2.6)
    dent -= np.exp(-(u * u + v * v) / (R * R)) * r.uniform(.25, 1.) * min(1, R / 90)
dent = (dent - dent.min()) / (dent.max() - dent.min())
rust = np.clip((fb(5, 8, .62) - .50) / .20, 0, 1) * np.clip((fb(24, 6, .6) - .36) / .3, 0, 1)
cv2.imwrite(sys.argv[1], (np.stack([rust, dent, np.clip(scr, 0, 1)], -1) * 255).astype(np.uint8))
