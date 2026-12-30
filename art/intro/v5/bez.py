# Açılış filmi v5 — sancak kumaşı benzetimi: küçük adımlı XPBD (esneme, kayma, bükülme) + yüzey normaline göre rüzgâr baskısı + sürüklenen türbülans.
#   python art/intro/v5/bez.py [sakin dortnal]      → %LOCALAPPDATA%/Temp/intro_v5/bez_<ad>.npz (P: kare×köşe×3, F, UV). Direk +z, kumaş +x yönünde; 24 kare/sn
import os, sys, math, time
import numpy as np
CIK = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5'); os.makedirs(CIK, exist_ok=True)
EN, BOY, NU, NV = 1.75, 1.05, 106, 64
AYAR = {'sakin': dict(ruzgar=(5.6, 1.1, .35), tur=2.6, kare=230, isin=60, alt=44, tohum=3), 'dortnal': dict(ruzgar=(11.5, 1.2, .6), tur=5.0, kare=150, isin=48, alt=60, tohum=5)}


def gur(P, t):          # düzgün rastgele alan: farklı yönde ve hızda kayan dalgalar, −1..1 (3 bileşen)
    return np.stack([sum(a * np.sin(P @ k + w * t + f) for k, w, f, a in D) for D in DALGA], -1)


def sim(ad):
    global DALGA
    A = AYAR[ad]; r = np.random.default_rng(A['tohum']); V0 = np.array(A['ruzgar']); DALGA = []; t0 = time.time()
    for _ in range(3):
        L = []
        for _ in range(9): k = r.normal(size=3) * [1, 1, .8]; k = k / np.linalg.norm(k) * 2 * math.pi / r.uniform(.55, 3.2); L.append((k, -k @ V0 * r.uniform(.55, .85), r.uniform(0, 6.28), .42 * (2 * math.pi / np.linalg.norm(k) / 3.2) ** .5))
        DALGA.append(L)
    u, v = np.meshgrid(np.linspace(0, 1, NU), np.linspace(0, 1, NV), indexing='ij'); cat = .30 * np.clip((u - .70) / .30, 0, 1) * (1 - np.abs(2 * v - 1)); X = np.stack([u * EN * (1 - cat), .015 * np.sin(u * 7 + v * 3) * u, -v * BOY], -1); R0 = X.copy(); R0[..., 1] = 0; V = np.zeros_like(X)
    dx, dy = EN / (NU - 1), BOY / (NV - 1); ro = .24; m = ro * dx * dy; w = np.full((NU, NV), 1 / m); w[0] = 0; h = 1 / 24 / A['alt']; K = []
    def ekle(a, b, uy):          # a, b: dilimler; aynı kümede ortak köşe yok
        L = np.linalg.norm(R0[a] - R0[b], axis=-1); wa, wb = w[a], w[b]; K.append((a, b, L, wa, wb, uy / h ** 2))
    s = slice
    for o in (0, 1):
        n = (NU - o) // 2 * 2; ekle((s(o, o + n, 2), s(None)), (s(o + 1, o + n, 2), s(None)), 2e-6); n = (NV - o) // 2 * 2; ekle((s(None), s(o, o + n, 2)), (s(None), s(o + 1, o + n, 2)), 2e-6)
        n = (NU - o) // 2 * 2; ekle((s(o, o + n, 2), s(0, -1)), (s(o + 1, o + n, 2), s(1, None)), 4e-4); ekle((s(o, o + n, 2), s(1, None)), (s(o + 1, o + n, 2), s(0, -1)), 4e-4)
    for o in range(4):          # bükülme: iki atlamalı uzaklık
        n = max(0, (NU - o - 2 + 3) // 4); ekle((s(o, o + 4 * n, 4), s(None)), (s(o + 2, None, 4), s(None)), 2.5e-2) if len(range(o, o + 4 * n, 4)) == len(range(o + 2, NU, 4)) else ekle((s(o, NU - 2, 4), s(None)), (s(o + 2, NU, 4), s(None)), 2.5e-2); ekle((s(None), s(o, NV - 2, 4)), (s(None), s(o + 2, NV, 4)), 2.5e-2)
    C = []; t = 0
    for f in range(A['kare']):
        for _ in range(A['alt']):
            t += h; a, b, c, d = X[:-1, :-1], X[1:, :-1], X[1:, 1:], X[:-1, 1:]; n = np.cross(c - a, d - b) * .5; al = np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9; nn = n / al
            if _ % 4 == 0: Wm = V0 * (1 + .22 * math.sin(t * 1.7) + .12 * math.sin(t * 4.1 + 1)) + A['tur'] * gur((a + c) * .5, t)
            vr = Wm - (V[:-1, :-1] + V[1:, :-1] + V[1:, 1:] + V[:-1, 1:]) * .25; vn = (vr * nn).sum(-1, keepdims=True); F = (.5 * 1.2 * 1.9 * np.abs(vn) * vn * al) * nn + .5 * 1.2 * .06 * np.linalg.norm(vr, axis=-1, keepdims=True) * (vr - vn * nn) * al; G = np.zeros_like(X)
            for i, j in ((s(0, -1), s(0, -1)), (s(1, None), s(0, -1)), (s(1, None), s(1, None)), (s(0, -1), s(1, None))): G[i, j] += F * .25
            V = V + h * (G * w[..., None] + np.array([0, 0, -9.81]) * (w[..., None] > 0)); hz = np.linalg.norm(V, axis=-1, keepdims=True); V *= np.minimum(1, 14 / (hz + 1e-9)); P = X + h * V
            for a, b, L, wa, wb, al_ in K:
                e = P[a] - P[b]; q = np.linalg.norm(e, axis=-1) + 1e-12; l = -(q - L) / (wa + wb + al_ + 1e-12); e = e * (l / q)[..., None]; P[a] += e * wa[..., None]; P[b] -= e * wb[..., None]
            V = (P - X) / h * .9995; X = P
        if f >= A['isin']: C.append(X.reshape(-1, 3).astype(np.float32).copy())
        if not np.isfinite(X).all(): raise SystemExit('dağıldı')
    i = np.arange(NU * NV).reshape(NU, NV); Fc = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); Q = np.array(C); np.savez(os.path.join(CIK, f'bez_{ad}.npz'), P=Q, F=Fc, UV=np.stack([u, 1 - v], -1).reshape(-1, 2), sekil=(NU, NV)); d = np.linalg.norm(np.diff(Q, axis=0), axis=2)
    print('[bez]', ad, Q.shape, 'kutu', Q.min((0, 1)).round(2), Q.max((0, 1)).round(2), 'm/kare', d.mean().round(3), d.max().round(3), round(time.time() - t0), 'sn', flush=True)


if __name__ == '__main__':
    for ad in sys.argv[1:] or AYAR: sim(ad)
