# İmparatorluk ölçeğinde yapılar (metre): iç içe surlu kale, ön savunma hattı, oyundaki bütün kule türlerinin gerçekçi karşılıkları.
# Saf numpy. UV metre cinsindendir (taş ve kiremit örgüsü buna göre döşenir). Yerel eksen: +y = düşman (ada ortası).
import math
import numpy as np

TAU = 2 * math.pi
MATS = ['stone', 'trim', 'roof', 'timber', 'plank', 'plaster', 'iron', 'glass', 'cloth', 'dark', 'gold', 'canvas', 'thatch', 'coal', 'ground', 'rope']
MI = {m: i for i, m in enumerate(MATS)}


def rz(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])


class G:
    def __init__(self, seed=0):
        self.V, self.F, self.M, self.UV, self.n = [], [], [], [], 0
        self.r = np.random.default_rng(seed)
        self.flags, self.fires, self.posts, self.lamps = [], [], [], []      # (konum, boy) · (konum, boy) · (konum, yön) · (konum)
        self.st = [(np.eye(3), np.zeros(3))]

    def push(self, p=(0, 0, 0), a=0.0, s=1.0):
        R, T = self.st[-1]
        self.st.append((R @ rz(a) * s, R @ np.asarray(p, float) + T))
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.st.pop()

    def at(self, p):
        R, T = self.st[-1]
        return np.asarray(p, float) @ R.T + T

    def add(self, v, f, mat, uv):
        v = self.at(np.asarray(v, float).reshape(-1, 3))
        f = np.asarray(f, int).reshape(-1, 4)
        self.V.append(v)
        self.F.append(f + self.n)
        self.M.append(np.full(len(f), MI[mat]) if isinstance(mat, str) else mat)
        self.UV.append(np.asarray(uv, float).reshape(-1, 2))
        self.n += len(v)

    def flag(self, p, h=4.0):
        self.flags.append((self.at(p), h, math.atan2(self.st[-1][0][1, 0], self.st[-1][0][0, 0])))

    def fire(self, p, s=1.0):
        self.fires.append((self.at(p), s))

    def post(self, p, a=0.0):
        self.posts.append((self.at(p), a + math.atan2(self.st[-1][0][1, 0], self.st[-1][0][0, 0])))

    # ------------------------------------------------ temel biçimler
    def box(self, c, h, mat, R=None, taper=1.0, off=0.0):
        c, h = np.asarray(c, float), np.asarray(h, float)
        v, uv, f = [], [], []
        for ax in range(3):
            for s in (-1, 1):
                a, b = (ax + 1) % 3, (ax + 2) % 3
                if ax == 1:
                    a, b = 0, 2
                if ax == 2:
                    a, b = 0, 1
                q = []
                for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = np.zeros(3)
                    p[ax], p[a], p[b] = s * h[ax], i * h[a], j * h[b]
                    q.append(p)
                k = len(v)
                v += q
                uv += [(p[a] + c[a] + off, p[b] + c[b]) for p in q]
                f.append((k, k + 1, k + 2, k + 3) if (s > 0) != (ax == 1) else (k + 3, k + 2, k + 1, k))
        v = np.array(v)
        if taper != 1.0:
            m = v[:, 2] > 0
            v[m, :2] *= taper
        if R is not None:
            v = v @ np.asarray(R).T
        self.add(v + c, f, mat, uv)

    def beam(self, a, b, w, mat='timber', t=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = b - a
        L = np.linalg.norm(d)
        d /= L
        s = np.array([0, 0, 1.]) if abs(d[2]) < .95 else np.array([1., 0, 0])
        x = np.cross(d, s)
        x /= np.linalg.norm(x)
        self.box((a + b) / 2, (w / 2, L / 2, (t or w) / 2), mat, R=np.stack([x, d, np.cross(x, d)], 1))

    def rev(self, prof, mat, c=(0, 0), seg=28, a0=0.0, a1=TAU, jitter=0.0, uvr=None):
        """prof: [(yarıçap, z)] → dönel yüzey; uv = (yay boyu, z)"""
        P = np.array(prof, float)
        full = abs(a1 - a0 - TAU) < 1e-6
        a = np.linspace(a0, a1, seg + 1)
        R = uvr or P[:, 0].max()
        v = np.stack([c[0] + P[:, 0:1] * np.cos(a), c[1] + P[:, 0:1] * np.sin(a), np.repeat(P[:, 1:2], seg + 1, 1)], -1)
        if jitter:
            j = self.r.normal(0, jitter, (len(P), seg + 1))
            j[:, -1] = j[:, 0] if full else j[:, -1]
            v[..., :2] += (v[..., :2] - np.array(c)) / np.maximum(P[:, 0:1, None], .1) * j[..., None]
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        uv = np.stack([np.repeat((a * R)[None], len(P), 0), np.repeat((L + P[0, 1])[:, None], seg + 1, 1)], -1)
        ix = np.arange(len(P) * (seg + 1)).reshape(len(P), seg + 1)
        f = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1)
        self.add(v.reshape(-1, 3), f.reshape(-1, 4), mat, uv)

    def quad(self, p, mat, uv=None):
        p = np.asarray(p, float)
        if uv is None:
            e = p[1] - p[0]
            e = e / np.linalg.norm(e)
            n = np.cross(e, p[3] - p[0])
            g = np.cross(n / np.linalg.norm(n), e)
            uv = [((q - p[0]) @ e, (q - p[0]) @ g) for q in p]
        self.add(p, [(0, 1, 2, 3)], mat, uv)

    def tri(self, p, mat):
        p = np.asarray(p, float)
        e = p[1] - p[0]
        e = e / np.linalg.norm(e)
        n = np.cross(e, p[2] - p[0])
        g = np.cross(n / np.linalg.norm(n), e)
        self.add(p, [(0, 1, 2, 0)], mat, [((q - p[0]) @ e, (q - p[0]) @ g) for q in p])

    # ------------------------------------------------ mimari parçalar
    def window(self, p, a, w=.7, h=1.5, lit=True, arch=True):
        """p: duvar yüzeyinde nokta, a: dışa bakan yön (radyan)"""
        with self.push(p, a - math.pi / 2):         # yerel +y = dışarı
            self.box((0, -.02, 0), (w / 2, .06, h / 2), 'glass' if lit else 'dark')
            for s in (-1, 1):
                self.box((s * (w / 2 + .12), .04, 0), (.12, .14, h / 2 + .1), 'trim')
            self.box((0, .06, -h / 2 - .12), (w / 2 + .34, .20, .10), 'trim')
            if arch:
                n = 7
                for i in range(n):
                    t = math.pi * (i + .5) / n
                    q = np.array((math.cos(t) * (w / 2 + .14), .04, h / 2 + math.sin(t) * (w / 2 + .14)))
                    R = np.array([[math.cos(t), 0, -math.sin(t)], [0, 1, 0], [math.sin(t), 0, math.cos(t)]])
                    self.box(q, (.15, .14, (w / 2 + .3) * math.pi / n / 2), 'trim', R=R)
                self.add([(0, .03, h / 2)] + [(math.cos(math.pi * i / 8) * w / 2, .03, h / 2 + math.sin(math.pi * i / 8) * w / 2) for i in range(9)],
                         [(0, i + 1, i + 2, 0) for i in range(8)], 'glass' if lit else 'dark', np.zeros((10, 2)))
            else:
                self.box((0, .06, h / 2 + .12), (w / 2 + .24, .16, .12), 'trim')
            self.box((0, .05, 0), (.03, .03, h / 2), 'iron')
            self.box((0, .05, .1), (w / 2, .03, .03), 'iron')

    def slit(self, p, a, h=1.3):
        with self.push(p, a - math.pi / 2):
            self.box((0, .0, 0), (.07, .04, h / 2), 'dark')
            self.box((0, .0, .1), (.24, .04, .07), 'dark')

    def banner(self, p, a, w=2.0, h=6.0):
        """Duvardan sarkan armalı krallık sancağı"""
        with self.push(p, a - math.pi / 2):
            n, m = 12, 7
            t, u = np.linspace(0, 1, n)[:, None], np.linspace(-1, 1, m)[None]
            tail = np.where(t > .86, (t - .86) / .14, 0) * (1 - np.abs(u)) * .9
            P = np.stack([u * w / 2 * np.ones((n, 1)), .25 + .10 * np.sin(t * 7 + u * 2) * t, -t * h + tail], -1)
            ix = np.arange(n * m).reshape(n, m)
            f = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1)
            s = w * .86
            uv = np.stack([.5 - P[..., 0] / s, .5 + (P[..., 2] + h * .40) / s], -1)
            self.add(P.reshape(-1, 3), f.reshape(-1, 4), 'cloth', uv)
            self.beam((-w / 2 - .25, .25, .05), (w / 2 + .25, .25, .05), .12)
            for s_ in (-1, 1):
                self.box((s_ * (w / 2 + .3), .25, .05), (.1, .1, .1), 'gold')

    def crenels(self, p0, p1, z, w=1.05, gap=.75, h=1.15, t=.36, cap=True):
        """Mazgal dişleri (p0→p1 hattında)"""
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        L = np.linalg.norm(p1 - p0)
        n = max(1, int(L / (w + gap)))
        d = (p1 - p0) / L
        a = math.atan2(d[1], d[0])
        for i in range(n):
            c = p0 + d * (L * (i + .5) / n)
            with self.push((c[0], c[1], 0), a):
                j = self.r.uniform(-.05, .05)
                self.box((0, 0, z + h / 2 + j / 2), (w / 2, t, h / 2 + j / 2), 'stone', off=c[0] + i)
                if cap:
                    self.box((0, 0, z + h + j + .05), (w / 2 + .07, t + .07, .07), 'trim')

    def ring_crenels(self, r, z, c=(0, 0), w=1.0, gap=.7, h=1.1, t=.34):
        n = int(TAU * r / (w + gap))
        for i in range(n):
            a = TAU * i / n
            with self.push((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, 0), a - math.pi / 2):
                self.box((0, 0, z + h / 2), (w / 2, t, h / 2), 'stone', off=a * r)
                self.box((0, 0, z + h + .05), (w / 2 + .07, t + .07, .07), 'trim')

    def wall(self, p0, p1, h, th=2.4, batter=.9, slits=True, hoard=False):
        """Sur: eğimli taban, yürüyüş yolu, iki yana korkuluk, dışa mazgal. Dışarı = p0→p1'in sağı."""
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        L = np.linalg.norm(p1 - p0)
        a = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
        with self.push((p0[0], p0[1], 0), a):            # yerel x: boy, -y: dışarı
            o = self.r.uniform(0, 5)
            y = -th / 2
            uv = lambda q: [(x + o, z) for x, z in q]
            self.quad([(0, y - batter, -2), (L, y - batter, -2), (L, y, 2.6), (0, y, 2.6)], 'stone')
            self.add([(0, y, 2.6), (L, y, 2.6), (L, y, h), (0, y, h)], [(0, 1, 2, 3)], 'stone', uv([(0, 2.6), (L, 2.6), (L, h), (0, h)]))
            self.add([(L, -y, -2), (0, -y, -2), (0, -y, h), (L, -y, h)], [(0, 1, 2, 3)], 'stone', uv([(L, -2), (0, -2), (0, h), (L, h)]))
            self.quad([(0, y, h), (L, y, h), (L, -y, h), (0, -y, h)], 'trim')
            self.box((L / 2, y - .10, h - .25), (L / 2, .28, .16), 'trim')
            n = int(L / 1.6)
            for i in range(n):              # konsol taşları
                self.box((L * (i + .5) / n, y - .16, h - .62), (.16, .22, .26), 'trim')
            self.box((L / 2, y + .18, h + .5), (L / 2, .30, .5), 'stone', off=o)
            self.box((L / 2, -y - .15, h + .35), (L / 2, .15, .35), 'stone', off=o)
            self.crenels((0, y + .18), (L, y + .18), h + 1.0, t=.30)
            if slits:
                for i in range(int(L / 5)):
                    self.slit(((i + .5) * L / int(L / 5), y - .02, h * .55), -math.pi / 2)
            if hoard:                       # ahşap savunma galerisi
                n = int(L / 2.2)
                for i in range(n + 1):
                    x = L * i / n
                    self.beam((x, y + .4, h - .5), (x, y - 1.9, h - .5), .22)
                    self.beam((x, y - .0, h - 2.0), (x, y - 1.6, h - .6), .18)
                    self.beam((x, y - 1.8, h - .5), (x, y - 1.8, h + 2.3), .18)
                self.box((L / 2, y - 1.0, h - .34), (L / 2, 1.0, .06), 'plank')
                self.box((L / 2, y - 1.86, h + .45), (L / 2, .06, .75), 'plank')
                self.quad([(0, y - 2.5, h + 2.1), (L, y - 2.5, h + 2.1), (L, y + .9, h + 3.6), (0, y + .9, h + 3.6)], 'roof')
                self.quad([(L, y - 2.5, h + 2.0), (0, y - 2.5, h + 2.0), (0, y + .9, h + 3.5), (L, y + .9, h + 3.5)], 'plank')

    def cone(self, r, z, h, c=(0, 0), seg=28, flare=1.0):
        """Saçaklı konik kiremit çatı + altın alem"""
        t = np.linspace(0, 1, 9)
        rr = r * (1 - t) * (1 - .10 * np.sin(t * math.pi)) + .25 * r * flare * np.maximum(0, .22 - t) / .22 * .55
        self.rev(np.stack([rr + .02, z + h * t], -1), 'roof', c, seg, uvr=r)
        self.rev([(r * 1.12, z + .02), (r * .6, z + .05), (.01, z + .05)], 'plank', c, seg)
        for i in range(0, seg, 2):
            a = TAU * i / seg
            self.beam((c[0] + math.cos(a) * r * .8, c[1] + math.sin(a) * r * .8, z - .5), (c[0] + math.cos(a) * r * 1.1, c[1] + math.sin(a) * r * 1.1, z + .02), .14)
        self.rev([(.02, z + h - .1), (.16, z + h + .1), (.22, z + h + .35), (.10, z + h + .6), (.04, z + h + .9), (.01, z + h + 1.7)], 'gold', c, 10)

    def tower(self, c, r, h, roof=None, seg=28, lit=True, gate_a=None, band=True, cren=True, batter=1.3):
        """Yuvarlak sur kulesi: eğimli kaide, silme, konsollu taşma, mazgal, isteğe bağlı konik çatı (çatı = yükseklik)"""
        self.rev([(r * 1.0 + batter, -2.5), (r + batter * .35, 1.2), (r, 3.6), (r * .985, h - 1.4)], 'stone', c, seg, jitter=.015)
        if band:
            for zb in np.arange(5.2, h - 3, 5.4):
                self.rev([(r, zb - .16), (r + .16, zb - .10), (r + .16, zb + .10), (r, zb + .18)], 'trim', c, seg)
        n = int(TAU * r / 1.25)
        R = r + .62
        for i in range(n):
            a = TAU * i / n
            with self.push((c[0], c[1], 0), a):
                self.box((r + .25, 0, h - 1.15), (.30, .17, .22), 'trim')
                self.box((r + .42, 0, h - .78), (.42, .19, .20), 'trim')
        self.rev([(r * .98, h - .62), (R, h - .58), (R, h + .9)], 'stone', c, seg)
        self.rev([(R, h + .9), (R - .5, h + .9), (R - .5, h + .02), (.01, h + .02)], 'trim', c, seg)
        if cren:
            self.ring_crenels(R - .26, h + .9, c, t=.26)
        m = max(3, int(r * 1.3))
        for lv, zz in enumerate(np.arange(4.6, h - 3.0, 5.4)):
            for i in range(m):
                a = TAU * (i + .5 * (lv % 2)) / m + .2
                q = (c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, zz + 2.2)
                if lit and (i * 7 + lv * 3) % 3 == 0 and lv > 0:
                    self.window(q, a, .55, 1.2)
                else:
                    self.slit(q, a)
        if roof:
            rr = R - .9
            self.rev([(rr, h), (rr, h + 3.4)], 'stone', c, seg)
            for i in range(6):
                a = TAU * i / 6 + .3
                self.window((c[0] + math.cos(a) * rr, c[1] + math.sin(a) * rr, h + 2.1), a, .7, 1.3, lit)
            self.cone(R + .25, h + 3.3, roof, c, seg)
            self.flag((c[0], c[1], h + 3.3 + roof + .8), 4.2)
        else:
            self.beam((c[0], c[1], h), (c[0], c[1], h + 6.8), .16)
            self.flag((c[0], c[1], h + 6.8), 4.2)
            for k in range(3):
                a = k * 2.1 + .5
                self.post((c[0] + math.cos(a) * (R - .9), c[1] + math.sin(a) * (R - .9), h + .02), a - math.pi / 2)

    def gable(self, c, hw, hl, z, h, rh, a=0.0, body='plaster', lit=True, frame=True, over=.6, roof='roof', chimney=True):
        """Beşik çatılı bina. hw: yarı en (x), hl: yarı boy (y)"""
        with self.push((c[0], c[1], 0), a):
            self.box((0, 0, z + h / 2), (hw, hl, h / 2), body)
            zt = z + h
            for s in (-1, 1):
                self.tri([(hw * -s, s * hl, zt), (hw * s, s * hl, zt), (0, s * hl, zt + rh)][::1] if s < 0 else [(hw, hl, zt), (-hw, hl, zt), (0, hl, zt + rh)], body)
                e = over
                k = rh / hw
                for q in (0, 1):
                    dz = -.14 * q
                    P = [(s * (hw + e), -hl - e, zt - k * e + dz), (s * (hw + e), hl + e, zt - k * e + dz), (0, hl + e, zt + rh + dz), (0, -hl - e, zt + rh + dz)]
                    if (s > 0) == (q == 1):
                        P = [P[1], P[0], P[3], P[2]]
                    self.quad(P, roof if q == 0 else 'plank')
                for yy in (-hl - e, hl + e):
                    self.beam((s * (hw + e), yy, zt - k * e - .05), (0, yy, zt + rh - .05), .22)
            self.beam((0, -hl - over, zt + rh + .05), (0, hl + over, zt + rh + .05), .24)
            if frame:
                nx, ny = max(1, round(hw * 2 / 2.2)), max(1, round(hl * 2 / 2.4))
                for s in (-1, 1):
                    for i in range(nx + 1):
                        x = -hw + 2 * hw * i / nx
                        self.beam((x, s * (hl + .05), z), (x, s * (hl + .05), zt + (rh * (1 - abs(x) / hw) if i not in (0, nx) else 0)), .22)
                    for i in range(ny + 1):
                        y = -hl + 2 * hl * i / ny
                        self.beam((s * (hw + .05), y, z), (s * (hw + .05), y, zt), .22)
                        if i < ny and i % 2 == 0:
                            self.beam((s * (hw + .06), y, z), (s * (hw + .06), y + 2 * hl / ny, zt), .16)
                    for zz in (z + .1, z + h * .5, zt):
                        self.beam((-hw, s * (hl + .06), zz), (hw, s * (hl + .06), zz), .20)
                        self.beam((s * (hw + .06), -hl, zz), (s * (hw + .06), hl, zz), .20)
            for s in (-1, 1):
                for i in range(max(1, int(hl / 1.6))):
                    y = -hl + 2 * hl * (i + .5) / max(1, int(hl / 1.6))
                    self.window((s * (hw + .02), y, z + h * .62), 0 if s > 0 else math.pi, .7, .95, lit and self.r.random() < .75, arch=False)
                self.window((0, s * (hl + .02), z + h * .95), s * math.pi / 2, .8, 1.0, lit, arch=False)
            if chimney:
                self.box((hw * .45, hl * .4, zt + rh * .8), (.45, .45, rh * .55 + .5), 'stone')

    def gate(self, c, w=4.2, h=6.0, depth=1.2, a=0.0, bars=True):
        """Kemerli kapı: derin karanlık geçit, kama taşları, demir parmaklık. c: duvar dış yüzünde zemin noktası, +y dışarı"""
        with self.push(c, a):
            r = w / 2
            zs = h - r
            self.box((0, -depth * .2, zs / 2), (r, .05 + depth * .2, zs / 2), 'dark')
            pts = [(0, .05, zs)] + [(math.cos(math.pi * i / 14) * r, .05, zs + math.sin(math.pi * i / 14) * r) for i in range(15)]
            self.add(pts, [(0, i + 1, i + 2, 0) for i in range(14)], 'dark', np.zeros((16, 2)))
            for i in range(13):
                t = math.pi * (i + .5) / 13
                R = np.array([[math.cos(t), 0, -math.sin(t)], [0, 1, 0], [math.sin(t), 0, math.cos(t)]])
                self.box((math.cos(t) * (r + .32), .16, zs + math.sin(t) * (r + .32)), (.36, .30, (r + .6) * math.pi / 26 * .94), 'trim', R=R)
            for s in (-1, 1):
                for i in range(int(zs / .6)):
                    self.box((s * (r + .30), .16, .3 + i * .6), (.36 - .06 * (i % 2), .30, .28), 'trim')
            if bars:
                for i in range(9):
                    x = -r + w * (i + .5) / 9
                    top = zs + math.sqrt(max(r * r - x * x, 0))
                    self.box((x, .14, (top + 2.2) / 2), (.05, .05, (top - 2.2) / 2), 'iron')
                for z in np.arange(2.5, h - .4, .6):
                    hw = r if z < zs else math.sqrt(max(r * r - (z - zs) ** 2, .01))
                    self.box((0, .14, z), (hw, .045, .05), 'iron')

    def torch(self, p, a):
        with self.push(p, a - math.pi / 2):
            self.beam((0, 0, -.3), (0, .55, .25), .09, 'iron')
            self.rev([(.06, .10), (.17, .28), (.19, .42), (.10, .40)], 'iron', (0, .55), 8)
            self.fire((0, .55, .42), .55)

    def brazier(self, p, s=1.0):
        with self.push(p):
            for i in range(4):
                a = TAU * i / 4 + .4
                self.beam((math.cos(a) * .75 * s, math.sin(a) * .75 * s, 0), (math.cos(a) * .42 * s, math.sin(a) * .42 * s, 1.1 * s), .09 * s, 'iron')
            self.rev([(.12 * s, .72 * s), (.62 * s, .95 * s), (.82 * s, 1.35 * s), (.70 * s, 1.32 * s), (.01, 1.15 * s)], 'iron', (0, 0), 14)
            for i in range(9):
                a, q = self.r.uniform(0, TAU), self.r.uniform(0, .5) * s
                self.box((math.cos(a) * q, math.sin(a) * q, 1.32 * s), (.13 * s, .13 * s, .09 * s), 'coal', R=rz(a))
            self.fire((0, 0, 1.35 * s), 1.35 * s)

    def done(self):
        return dict(V=np.concatenate(self.V), F=np.concatenate(self.F), M=np.concatenate(self.M), UV=np.concatenate(self.UV),
                    flags=self.flags, fires=self.fires, posts=self.posts)


# ---------------------------------------------------------------- SAVUNMA KULELERİ (oyundaki türler)
def okcu_kulesi():
    """tower_archer: taş ayaklı ahşap okçu kulesi"""
    g = G(11)
    H = 9.5
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.box((sx * 2.6, sy * 2.6, .3), (.75, .75, 1.3), 'stone', taper=.8)
            g.beam((sx * 2.6, sy * 2.6, .8), (sx * 1.95, sy * 1.95, H + 4.6), .42)
    lv = [1.4, 4.2, 7.0, H - .3]
    w = lambda z: 2.6 - .65 * z / (H + 4)
    for z0, z1 in zip(lv, lv[1:]):
        for a in range(4):
            with g.push((0, 0, 0), a * math.pi / 2):
                g.beam((-w(z0), w(z0), z0), (w(z0), w(z0), z0), .26)
                g.beam((-w(z0), w(z0) + .05, z0), (w(z1), w(z1) + .05, z1), .20)
                g.beam((w(z0), w(z0) - .12, z0), (-w(z1), w(z1) - .12, z1), .20)
    g.box((0, 0, H), (3.0, 3.0, .14), 'plank')
    for a in range(4):
        with g.push((0, 0, 0), a * math.pi / 2):
            for i in range(6):
                g.beam((-2.6 + i * 1.04, 2.2, H - .3), (-2.6 + i * 1.04, 3.2, H - .3), .18)
            for i in range(14):
                x = -2.85 + i * .438
                g.box((x, 2.95, H + .78 + .06 * (i % 3)), (.20, .06, .68 + .06 * (i % 3)), 'plank')
            g.box((0, 2.86, H + 1.1), (2.95, .07, .09), 'timber')
            g.beam((-1.75, 1.75, H + 3.6), (1.75, 1.75, H + 3.6), .26)
    g.quad([(-3.3, -3.3, H + 3.7), (3.3, -3.3, H + 3.7), (.0, 0, H + 7.2), (.0, 0, H + 7.2)], 'roof')
    for a in range(1, 4):
        with g.push((0, 0, 0), a * math.pi / 2):
            g.quad([(-3.3, -3.3, H + 3.7), (3.3, -3.3, H + 3.7), (.0, 0, H + 7.2), (.0, 0, H + 7.2)], 'roof')
    g.box((0, 0, H + 3.66), (3.2, 3.2, .04), 'plank')
    g.flag((0, 0, H + 7.4), 3.6)
    g.banner((0, 3.02, H + .2), math.pi / 2, 1.8, 4.6)
    for q in ((-1.4, 2.1), (0.1, 2.2), (1.5, 2.1), (2.1, .3), (-2.1, .3)):
        g.post((*q, H + .14), 0 if abs(q[0]) < 2 else -math.copysign(1.3, q[0]))
    g.torch((2.2, 2.35, H - 1.9), math.pi / 4)
    g.torch((-2.2, 2.35, H - 1.9), 3 * math.pi / 4)
    for i in range(12):                 # merdiven
        g.beam((2.9, -.35, .6 + i * .75), (2.9, .35, .6 + i * .75), .09)
    for s in (-1, 1):
        g.beam((3.1, s * .4, 0), (2.75, s * .4, H), .12)
    return g.done()


def ates_kulesi():
    """tower_fire: tepesinde dev mangal yanan taş kule"""
    g = G(12)
    g.tower((0, 0), 3.6, 13.0, None, 26)
    g.flags.pop()
    g.brazier((0, 0, 13.0), 1.9)
    g.beam((2.6, -2.6, 13), (2.6, -2.6, 19.5), .16)
    g.flag((2.6, -2.6, 19.5), 3.8)
    g.banner((0, 4.1, 11.2), math.pi / 2, 2.0, 5.6)
    g.gate((0, 4.25, 0), 1.7, 3.0, bars=False)
    for s in (-1, 1):
        g.torch((s * 1.7, 3.6, 3.0), math.pi / 2)
    return g.done()


def cift_kule():
    """tower_double: iki katlı kare burç, alt balkon + üst mazgal + sivri çatı"""
    g = G(13)
    w = 4.2
    for z0, z1, q in ((-2, 2.6, 1.10), (2.6, 11, 1.0), (11, 19.5, .86)):
        W = w * q
        g.box((0, 0, (z0 + z1) / 2), (W, W, (z1 - z0) / 2), 'stone')
        g.box((0, 0, z1), (W + .25, W + .25, .20), 'trim')
        for sx in (-1, 1):                      # köşe payandaları
            for sy in (-1, 1):
                for i in range(int((z1 - z0) / .7)):
                    k = .10 * (i % 2)
                    g.box((sx * (W + .02), sy * (W + .02), z0 + .35 + i * .7), (.48 + k, .58 - k, .33), 'trim')
    for a in range(4):
        with g.push((0, 0, 0), a * math.pi / 2):
            for i in range(5):
                g.box((-3.4 + i * 1.7, w + .55, 10.3), (.20, .75, .28), 'trim')
            g.box((0, w + .75, 11.1), (w + 1.5, .80, .22), 'trim')
            g.box((0, w + 1.35, 11.8), (w + 1.5, .26, .55), 'stone')
            g.crenels((-w - 1.4, w + 1.35), (w + 1.4, w + 1.35), 12.35, h=.95, t=.26)
            W = w * .86
            for i in range(5):
                g.box((-2.8 + i * 1.4, W + .25, 18.8), (.18, .45, .28), 'trim')
            g.box((0, W + .35, 19.9), (W + .8, .30, .7), 'stone')
            g.crenels((-W - .7, W + .35), (W + .7, W + .35), 20.6, h=1.0, t=.28)
            for x in (-1.6, 1.6):
                g.slit((x, w + .01, 6.4), math.pi / 2)
                g.window((x, W + .01, 15.4), math.pi / 2, .7, 1.7)
            g.post((-1.5, w + .7, 11.35), 0)
            g.post((1.6, w + .7, 11.35), 0)
            g.post((.2, W - .3, 20.0), 0)
    g.box((0, 0, 20.9), (2.3, 2.3, 1.6), 'stone')
    for a in range(4):
        with g.push((0, 0, 0), a * math.pi / 2):
            g.quad([(-2.9, -2.9, 22.4), (2.9, -2.9, 22.4), (0, 0, 29.5), (0, 0, 29.5)], 'roof')
            g.window((0, 2.31, 21.2), math.pi / 2, .8, 1.1, arch=False)
    g.flag((0, 0, 29.6), 4.2)
    g.banner((0, w + .02, 9.6), math.pi / 2, 2.2, 5.4)
    g.gate((0, w + .42, 0), 1.9, 3.2, bars=False)
    for s in (-1, 1):
        g.torch((s * 2.4, w, 3.4), math.pi / 2)
    return g.done()


def mancinik(g, s=1.0):
    """Karşı ağırlıklı trebuşe gövdesi (kol ayrı nesne: dönerek atar)"""
    with g.push((0, 0, 0), 0, s):
        for x in (-1.3, 1.3):
            g.beam((x, -3.6, .25), (x, 3.6, .25), .38)
            g.beam((x, -2.6, .4), (x * .72, 0, 5.2), .34)
            g.beam((x, 2.6, .4), (x * .72, 0, 5.2), .34)
            g.beam((x, 0, .4), (x * .72, 0, 5.2), .30)
            g.beam((x * .9, -1.3, 2.6), (x * .9, 1.3, 2.6), .20)
            g.beam((x * 2.1, 0, .25), (x * .8, 0, 3.6), .20)
        for y in (-3.2, -1.2, 1.2, 3.2):
            g.beam((-1.9, y, .25), (1.9, y, .25), .30)
        g.beam((-2.7, 0, .25), (2.7, 0, .25), .26)
        g.rev([(.0, 0), (.24, 0)], 'iron', (0, 0), 8)
        g.beam((-1.25, 0, 5.2), (1.25, 0, 5.2), .26, 'iron')
        for x in (-1.75, 1.75):                # çıkrık tekerleri
            with g.push((x, -2.5, 1.2)):
                for i in range(8):
                    a = TAU * i / 8
                    g.beam((0, 0, 0), (0, math.cos(a) * 1.05, math.sin(a) * 1.05), .10)
                    b = a + TAU / 8
                    g.beam((0, math.cos(a) * 1.02, math.sin(a) * 1.02), (0, math.cos(b) * 1.02, math.sin(b) * 1.02), .16)
        g.beam((-1.8, -2.5, 1.2), (1.8, -2.5, 1.2), .30, 'rope')


def mancinik_kolu(s=1.0):
    """Trebuşe kolu: eksen orijinde; uzun uç -y (kurulu), ağırlık +y"""
    g = G(3)
    with g.push((0, 0, 0), 0, s):
        g.beam((0, 1.7, 0), (0, -2.5, 0), .36)
        g.beam((0, -2.4, 0), (0, -6.2, 0), .24)
        for y in (-.9, -1.9, -3.2):
            g.box((0, y, 0), (.20, .12, .20), 'rope')
        g.box((0, 1.75, -1.35), (.85, .80, .85), 'plank')
        for x in (-.88, .88):
            g.box((x, 1.75, -1.35), (.05, .16, .9), 'iron')
            g.beam((x * .3, 1.7, 0), (x * .6, 1.75, -.6), .12, 'iron')
        g.box((0, 1.75, -.45), (.7, .65, .18), 'coal')
        g.beam((0, -6.1, 0), (0, -6.5, -.5), .10, 'iron')
    return g.done()


def mancinik_kulesi():
    """tower_catapult: geniş alçak top kulesi, üstünde trebuşe"""
    g = G(14)
    g.tower((0, 0), 6.0, 9.5, None, 36)
    g.flags.pop()
    g.posts.clear()
    with g.push((0, 0, 9.5)):
        mancinik(g, .95)
    for k in range(7):
        a, q = g.r.uniform(2.6, 3.9), g.r.uniform(4.0, 5.0)
        g.rev([(.01, -.42), (.30, -.30), (.42, 0), (.30, .30), (.01, .42)], 'coal', (0, 0), 8) if 0 else g.box((math.cos(a) * q, math.sin(a) * q, 9.9), (.34, .32, .30), 'stone', R=rz(a), taper=.7)
    g.beam((4.6, -3.2, 9.5), (4.6, -3.2, 17), .16)
    g.flag((4.6, -3.2, 17), 4.0)
    g.banner((0, 6.55, 8.2), math.pi / 2, 2.6, 5.4)
    for a in (.9, 2.2):
        g.torch((math.cos(a) * 6.0, math.sin(a) * 6.0, 4.0), a)
    for q in ((4.4, 3.0, -.8), (-4.4, 3.0, .8)):
        g.post((q[0], q[1], 9.52), q[2])
    return g.done()


def fener_kulesi():
    """scout_tower 4-5: uzun gözcü/işaret kulesi"""
    g = G(15)
    g.tower((0, 0), 2.7, 21.0, None, 22)
    g.flags.pop()
    for i in range(4):
        a = TAU * i / 4 + .78
        g.beam((math.cos(a) * 2.1, math.sin(a) * 2.1, 21), (math.cos(a) * 1.9, math.sin(a) * 1.9, 25.2), .26)
    g.cone(2.9, 25.2, 5.2, seg=20)
    g.flag((0, 0, 31.2), 3.8)
    g.brazier((0, 0, 21), 1.25)
    g.banner((0, 3.2, 18.6), math.pi / 2, 1.6, 6.0)
    return g.done()


def hat_suru(L, h=6.5):
    """Ön savunma hattı suru"""
    g = G(int(L * 10))
    g.wall((L / 2, 0), (-L / 2, 0), h, 2.6, hoard=False)
    n = max(1, int(L / 5.5))
    for i in range(n):
        g.post((-L / 2 + L * (i + .5) / n, .3, h), 0)
    for s in (-1, 1):
        g.torch((s * L * .25, 1.3, h * .62), math.pi / 2)
    return g.done()


def hat_kapisi():
    """Savunma hattının ortasındaki ikiz kuleli zafer kapısı"""
    g = G(21)
    for s in (-1, 1):
        g.tower((s * 6.2, 0), 3.7, 15.5, 7.5, 26)
        g.banner((s * 6.2, 4.35, 13.6), math.pi / 2, 2.2, 7.5)
        g.torch((s * 2.9, 2.6, 4.4), math.pi / 2)
    g.box((0, 0, 4.5), (3.4, 2.5, 6.6), 'stone')
    g.gate((0, 2.5, 0), 4.4, 6.6)
    g.gate((0, -2.5, 0), 4.4, 6.6, a=math.pi, bars=False)
    g.box((0, 0, 11.2), (3.4, 2.9, .22), 'trim')
    for y in (-2.6, 2.6):
        g.crenels((-3, y), (3, y), 11.4)
    for x in (-1.8, 0, 1.8):
        g.post((x, 1.6, 11.4), 0)
        g.window((x, 2.52, 8.6), math.pi / 2, .6, 1.3)
    g.banner((0, 2.6, 8.0), math.pi / 2, .01, .01) if 0 else None
    return g.done()


def kazik_hatti(L):
    """Süvariye karşı sivri kazıklar"""
    g = G(int(L * 7) + 5)
    n = int(L / .75)
    for i in range(n):
        x = -L / 2 + i * .75 + g.r.uniform(-.1, .1)
        a, b = np.array((x, -.5, -.2)), np.array((x + g.r.uniform(-.2, .2), 1.1, 1.55 + g.r.uniform(-.15, .15)))
        g.beam(a, b, .17)
        g.beam(b, b + (b - a) * .16, .07)
    g.beam((-L / 2, .25, .7), (L / 2, .25, .7), .14)
    return g.done()


def kusatma_mancinigi():
    g = G(31)
    mancinik(g, 1.15)
    for i in range(9):
        g.box((2.9 + .55 * (i % 3), -3.2 + .55 * (i // 3), .3 + (.0)), (.28, .26, .28), 'stone', R=rz(i * 1.3), taper=.7)
    return g.done()


def cadir(sz=1.0, pavilion=False):
    g = G(41 + int(pavilion))
    with g.push((0, 0, 0), 0, sz):
        if pavilion:                  # komutan otağı: krallık renginde
            t = np.linspace(0, 1, 5)
            n = 16
            g.rev([(3.4, 0), (3.2, 2.5)], 'cloth', (0, 0), n)
            g.rev([(3.6, 2.35), (2.4, 3.3), (1.2, 4.4), (.12, 6.2)], 'canvas', (0, 0), n)
            g.rev([(3.62, 2.36), (3.6, 1.9)], 'cloth', (0, 0), n)
            g.beam((0, 0, 0), (0, 0, 6.9), .14)
            g.flag((0, 0, 6.9), 2.6)
            g.box((0, 3.32, 1.1), (.7, .08, 1.1), 'dark')
            for i in range(8):
                a = TAU * i / 8
                g.beam((math.cos(a) * 3.5, math.sin(a) * 3.5, 2.4), (math.cos(a) * 5.0, math.sin(a) * 5.0, 0), .04, 'rope')
        else:
            g.gable((0, 0), 1.7, 2.4, 0, .5, 2.0, body='canvas', frame=False, lit=False, over=.1, roof='canvas', chimney=False) if 0 else None
            for s in (-1, 1):
                P = [(s * 1.8, -2.4, 0), (s * 1.8, 2.4, 0), (0, 2.4, 2.4), (0, -2.4, 2.4)]
                g.quad(P if s > 0 else [P[1], P[0], P[3], P[2]], 'canvas')
                g.tri([(1.75 * s, s * 2.35, 0), (-1.75 * s, s * 2.35, 0), (0, s * 2.35, 2.35)], 'canvas')
            g.beam((0, -2.7, 2.42), (0, 2.7, 2.42), .10)
            for y in (-2.5, 2.5):
                g.beam((0, y, 0), (0, y, 2.6), .10)
            g.box((0, 2.38, .8), (.35, .03, .8), 'dark')
    return g.done()


def ev(k):
    g = G(60 + k)
    hw, hl, h = [(3.0, 4.2, 5.2), (2.6, 3.6, 4.6), (3.6, 5.4, 6.4)][k % 3]
    g.box((0, 0, .4), (hw + .15, hl + .15, 1.0), 'stone')
    g.gable((0, 0), hw, hl, 1.3, h, hw * 1.35)
    g.box((0, hl + .06, 1.9), (.55, .06, 1.05), 'plank')
    return g.done()


def degirmen():
    g = G(70)
    g.rev([(4.2, -1), (3.9, 2), (3.2, 10.5)], 'stone', (0, 0), 20)
    g.cone(3.9, 10.5, 4.4, seg=18)
    for i in range(5):
        g.window((math.cos(i * 1.3) * 3.65, math.sin(i * 1.3) * 3.65, 3.2 + i * 1.3), i * 1.3, .7, 1.0)
    return g.done()


# ---------------------------------------------------------------- KALE
def kale(k):
    """Krallık k'nın başkenti: dış sur (kuleli), iç sur (yüksek teras), merkezde dev iç kale, saray, şapel, şehir evleri."""
    g = G(100 + k)
    r = g.r
    n = (7, 8, 6, 9, 7, 8, 6, 9)[k]                # dış kule sayısı
    Ro, Ri = 43.0, 23.0
    ho, hi = (9.5, 11, 10, 9, 11, 10, 10.5, 9.5)[k], (15, 14, 17, 14, 16, 15, 14, 17)[k]
    steep = (1.0, 1.35, .85, 1.1, 1.5, .9, 1.2, 1.0)[k]
    ga = TAU / n / 2 * .62
    ang = [math.pi / 2 + ga] + [math.pi / 2 + ga + (TAU - 2 * ga) * i / (n - 1) for i in range(1, n - 1)] + [math.pi / 2 - ga + TAU]
    P = [(math.cos(a) * Ro, math.sin(a) * Ro) for a in ang]
    # dış sur: saat yönünün tersine giderken dışarı sağda
    for i in range(n - 1):
        g.wall(P[i], P[i + 1], ho, 2.8, hoard=(i + k) % 3 == 1)
        for t in (.25, .5, .75):
            q = np.array(P[i]) * (1 - t) + np.array(P[i + 1]) * t
            a = math.atan2(q[1], q[0])
            g.post((*(q * (1 - .4 / Ro)), ho), a - math.pi / 2)
        q = (np.array(P[i]) + np.array(P[i + 1])) / 2
        a = math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]) - math.pi / 2
        for t in (.2, .8):
            q2 = np.array(P[i]) * (1 - t) + np.array(P[i + 1]) * t + 1.42 * np.array((math.cos(a), math.sin(a)))
            g.torch((*q2, ho * .6), a)
        if (i + k) % 2 == 0:
            g.banner((*(q + 1.75 * np.array((math.cos(a), math.sin(a)))), ho - .8), a, 2.4, 6.2)
    for i, p in enumerate(P):
        big = i in (0, n - 1)
        g.tower(p, 5.0 if big else 4.3, ho + (7.5 if big else 5.0), (9.0 if big else 7.5) * steep if (i + k) % 4 != 2 or big else None, 28)
    # dış kapı binası
    y0 = P[0][1]
    g.box((0, y0 - 1.0, 5.2), (abs(P[0][0]) - 3.5, 4.2, 7.2), 'stone')
    g.gate((0, y0 + 3.2, 0), 5.0, 7.6)
    g.gate((0, y0 - 5.2, 0), 5.0, 7.6, a=math.pi, bars=False)
    g.box((0, y0 - 1, 12.5), (abs(P[0][0]) - 3.4, 4.6, .22), 'trim')
    g.crenels((-abs(P[0][0]) + 4, y0 + 3.2), (abs(P[0][0]) - 4, y0 + 3.2), 12.7)
    for s in (-1, 1):
        g.torch((s * 3.6, y0 + 3.2, 5.2), math.pi / 2)
        g.banner((s * 3.4, y0 + 3.25, 12.0), math.pi / 2, 1.5, 5.0)
    g.window((0, y0 + 3.22, 10.2), math.pi / 2, 1.0, 1.6)
    # iç teras + iç sur
    m = 6 if k % 2 else 5
    g.rev([(Ri + 2.8, -1), (Ri + 1.0, 4.0), (.1, 4.0)], 'stone', (0, -5), m * 4, a0=.3, a1=.3 + TAU)
    Q = [(math.cos(math.pi / 2 + math.pi / m + TAU * i / m) * Ri, -5 + math.sin(math.pi / 2 + math.pi / m + TAU * i / m) * Ri) for i in range(m)]
    with g.push((0, 0, 3.0)):
        for i in range(m):
            g.wall(Q[i], Q[(i + 1) % m], hi - 3, 2.4)
            q = (np.array(Q[i]) + np.array(Q[(i + 1) % m])) / 2
            a = math.atan2(q[1] + 5, q[0])
            if i != m - 1:
                g.banner((*(q + 1.5 * np.array((math.cos(a), math.sin(a)))), hi - 4), a, 2.4, 7)
        for i, p in enumerate(Q):
            g.tower(p, 3.7, hi + 4.5, 8.5 * steep, 26)
        yq = -5 + Ri * math.cos(math.pi / m)
        g.gate((0, yq + 1.3, .4), 4.2, 6.2)
        for s in (-1, 1):
            g.torch((s * 3.2, yq + 1.3, 4.6), math.pi / 2)
            g.banner((s * 4.8, yq + 1.5, hi - 4), math.pi / 2, 2.0, 7.0)
    # ---- iç kale
    with g.push((0, -7, 4.0)):
        H = (30, 34, 27, 32, 36, 29, 31, 35)[k]
        w = (7.5, 6.8, 8.6, 7.2, 7.0, 8.0, 7.6, 7.0)[k]
        if k % 4 == 3:                      # yuvarlak baş kule
            g.tower((0, 0), w + .6, H, 13 * steep, 40)
        else:
            g.box((0, 0, 1.5), (w * 1.09, w * 1.09, 3.5), 'stone', taper=.93)
            g.box((0, 0, H / 2), (w, w, H / 2), 'stone')
            for zb in (H * .33, H * .62, H - .6):
                g.box((0, 0, zb), (w + .22, w + .22, .22), 'trim')
            for a in range(4):
                with g.push((0, 0, 0), a * math.pi / 2):
                    for x in (-w * .5, 0, w * .5):
                        for zz, hh in ((H * .22, 2.0), (H * .47, 2.6), (H * .78, 2.2)):
                            g.window((x, w + .02, zz), math.pi / 2, 1.0, hh, r.random() < .8)
                    nb = int(w * 2 / 1.3)
                    for i in range(nb + 1):
                        g.box((-w + 2 * w * i / nb, w + .35, H - .95), (.18, .55, .32), 'trim')
                    g.box((0, w + .55, H + .4), (w + 1.1, .34, .9), 'stone')
                    g.crenels((-w - 1, w + .55), (w + 1, w + .55), H + 1.3, t=.30)
                    g.banner((-w * .26 if a else 0, w + .3, H * .74), math.pi / 2, 2.6, 9.0)
            for sx in (-1, 1):
                for sy in (-1, 1):              # köşe kuleleri
                    g.tower((sx * w, sy * w), 2.5, H + (5.0 if sx * sy > 0 else 3.2), 7.5 * steep, 20, batter=.3)
            rh = 8.5 * steep
            g.box((0, 0, H + 1.6), (w * .78, w * .78, 1.8), 'stone')
            for a in range(4):
                with g.push((0, 0, 0), a * math.pi / 2):
                    g.quad([(-w * .86, -w * .86, H + 3.3), (w * .86, -w * .86, H + 3.3), (w * .18, 0 - w * .05, H + 3.3 + rh), (-w * .18, 0 - w * .05, H + 3.3 + rh)], 'roof')
            g.tower((0, 0), 1.9, H + 3.3 + rh, 6.0 * steep, 18, batter=0, band=False)
    # ---- saray salonu, şapel, kışlalar
    with g.push((0, 0, 4.0)):
        g.gable((-13, 2), 4.2, 8.0, 0, 7.5, 6.2, a=.25, body='stone', frame=False)
        g.gable((13.5, 1), 3.6, 7.0, 0, 6.5, 5.6, a=-.25, body='stone', frame=False)
        g.tower((15, -8), 2.2, 15, 9.0, 18, batter=.2)
    # ---- şehir: iki sur arasında halka halka evler
    for ring, rr in ((0, 35.5), (1, 29.5)):
        cnt = 17 if ring == 0 else 11
        for i in range(cnt):
            a = math.pi / 2 + TAU * (i + .5) / cnt
            if abs(math.sin((a - math.pi / 2) / 2)) < .16:
                continue
            x, y = math.cos(a) * rr, math.sin(a) * rr * .97 - (0 if ring == 0 else 1.5)
            if math.hypot(x, y + 5) < Ri + 5.5:
                continue
            j = r.uniform(-.06, .06)
            g.gable((x, y), r.uniform(2.3, 2.9), r.uniform(2.8, 3.6), -.3, r.uniform(4.2, 6.6), r.uniform(3.2, 4.2), a=a + j + (math.pi / 2 if r.random() < .5 else 0),
                    body='plaster', frame=True)
    return g.done()
