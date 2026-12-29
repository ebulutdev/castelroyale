"""
Vowguard Pro Intro — Asset Prep (Pure NumPy + OpenCV, zero PyTorch required).
Generates the exact cache files expected by art/trailer/wyvern/sahne.py & sovalye.py:
  1. %LOCALAPPDATA%/Temp/wyv/celik.png  (scratched/dented/rusted armor texture via doku.py)
  2. %LOCALAPPDATA%/Temp/wyv/arazi.npz  (24 km hydraulically eroded alpine mountains + mid ring + muddy battlefield)
  3. %LOCALAPPDATA%/Temp/wyv/gok.npy    (ray-marched volumetric cumulus cloud sky dome panorama)
"""
import math
import os
import subprocess
import sys
import time
import cv2
import numpy as np
from scipy.ndimage import map_coordinates

TMP = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'wyv')
os.makedirs(TMP, exist_ok=True)
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DOKU_PY = os.path.join(REPO_ROOT, 'art', 'trailer', 'wyvern', 'doku.py')


# ============================================================================
# 1. Scratched / Dented / Weathered Battle Steel (celik.png)
# ============================================================================
def build_steel():
    out = os.path.join(TMP, 'celik.png')
    if os.path.exists(out) and os.path.getsize(out) > 200_000:
        print(f'[steel] cached: {out}', flush=True)
        return
    t0 = time.time()
    print('[steel] generating celik.png via doku.py...', flush=True)
    subprocess.run([sys.executable, DOKU_PY, out], check=True)
    print(f'[steel] done in {time.time() - t0:.1f}s ({os.path.getsize(out)//1024} KB)', flush=True)


# ============================================================================
# 2. Hydraulically Eroded Alpine Mountain Valley (arazi.npz)
# ============================================================================
def perlin2d(X, Y, seed):
    xi = np.floor(X).astype(np.int64)
    yi = np.floor(Y).astype(np.int64)
    xf = (X - xi).astype(np.float32)
    yf = (Y - yi).astype(np.float32)

    def grad(ix, iy):
        h = (ix * 374761393 + iy * 668265263 + seed * 1274126177) & 0x7fffffff
        h = ((h ^ (h >> 13)) * 1103515245) & 0x7fffffff
        a = (h & 65535).astype(np.float32) * (2.0 * math.pi / 65535.0)
        return np.cos(a), np.sin(a)

    u = xf * xf * xf * (xf * (xf * 6.0 - 15.0) + 10.0)
    v = yf * yf * yf * (yf * (yf * 6.0 - 15.0) + 10.0)
    d = np.zeros_like(xf)
    for i, wu in ((0, 1.0 - u), (1, u)):
        for j, wv in ((0, 1.0 - v), (1, v)):
            c, s = grad(xi + i, yi + j)
            d += wu * wv * (c * (xf - i) + s * (yf - j))
    return d * 1.5


def fbm2d(X, Y, L, octv, seed=0, gain=0.5, ridged=False):
    a = 1.0
    s = np.zeros_like(X, dtype=np.float32)
    norm = 0.0
    w = np.ones_like(X, dtype=np.float32)
    invL = 1.0 / L
    for o in range(octv):
        freq = invL * (2 ** o)
        k = perlin2d(X * freq + 17.3 * o, Y * freq + 9.1 * o, seed + o)
        if ridged:
            k = np.maximum(1.0 - np.abs(k) * 1.6, 0.0) ** 2
            s += a * k * w
            w = np.clip(k * 1.8, 0.0, 1.0)
        else:
            s += a * k
        norm += a
        a *= gain
    return s / norm


def ss(a, b, x):
    u = np.clip((x - a) / (b - a), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def yakin_height(X, Y):
    """Battlefield and surrounding foothills: gentle rolling meadow, raised citadel ridge."""
    r = np.hypot(X, Y)
    z = fbm2d(X, Y, 95.0, 4, 40) * 1.5 + fbm2d(X, Y, 380.0, 3, 44) * 7.0 * ss(90.0, 420.0, r)
    z = z * ss(6.0, 60.0, r) * 0.75 + z * 0.25
    z = z + 5.5 * ss(-70.0, -150.0, Y) * ss(170.0, 60.0, np.abs(X))
    return z.astype(np.float32)


def build_terrain():
    out = os.path.join(TMP, 'arazi.npz')
    if os.path.exists(out) and os.path.getsize(out) > 2_000_000:
        print(f'[terrain] cached: {out}', flush=True)
        return
    t0 = time.time()
    print('[terrain] building 24 km alpine mountain ring + hydraulic erosion...', flush=True)
    M, CELL = 1024, 24.0
    c = (np.arange(M, dtype=np.float32) - M / 2.0 + 0.5) * CELL
    Y, X = np.meshgrid(c, c, indexing='ij')

    wx = fbm2d(X, Y, 3800.0, 4, 90) * 900.0
    wy = fbm2d(X, Y, 3800.0, 4, 95) * 900.0
    r = np.hypot(X + wx * 0.6, Y + wy * 0.6)
    az = np.arctan2(X, Y)
    m = ss(1050.0, 4800.0, r)
    ridge = fbm2d(X + wx, Y + wy, 5000.0, 7, 10, 0.52, True)
    # Dramatic northern valley pass opening while towering peaks frame left, right, and horizon
    gate = 1.0 - 0.58 * np.exp(-((az + 0.10) / 0.34) ** 2) * ss(9200.0, 2900.0, r)
    h = (
        yakin_height(X, Y)
        + m * gate * (ridge ** 1.15 * 2420.0 + 170.0)
        + ss(260.0, 1700.0, r) * (fbm2d(X, Y, 900.0, 5, 20) * 72.0 + 48.0)
    ).astype(np.float32)

    # Pipe-model hydraulic erosion (vectorized NumPy, 180 iterations -> crisp gullies & ridges)
    rng = np.random.default_rng(3)
    wat = np.zeros_like(h)
    sed = np.zeros_like(h)
    fl = np.zeros((4, M, M), dtype=np.float32)
    dt, g, KC, KS, KD, KE = 0.042, 9.81, 0.58, 0.36, 0.28, 0.012
    b = (h / CELL).astype(np.float32)
    D = ((1, 1), (-1, 1), (1, 0), (-1, 0))
    mask = ss(980.0, 2300.0, np.hypot(X, Y)).astype(np.float32)
    gx_idx = np.arange(M, dtype=np.float32)[None, :]
    gy_idx = np.arange(M, dtype=np.float32)[:, None]

    for it in range(180):
        wat += dt * 0.012 * (0.4 + rng.random((M, M), dtype=np.float32) * 1.2)
        Htot = b + wat
        for k, (s_, ax) in enumerate(D):
            fl[k] = np.maximum(fl[k] + dt * g * (Htot - np.roll(Htot, s_, ax)), 0.0)
        fsum = fl.sum(axis=0)
        K = np.minimum(wat / (fsum * dt + 1e-6), 1.0)
        fl *= K
        inn = (
            np.roll(fl[1], 1, 1)
            + np.roll(fl[0], -1, 1)
            + np.roll(fl[3], 1, 0)
            + np.roll(fl[2], -1, 0)
        )
        w2 = np.maximum(wat + dt * (inn - fsum), 0.0)
        wm = (wat + w2) * 0.5 + 1e-3
        vx = (np.roll(fl[1], 1, 1) - fl[0] + fl[1] - np.roll(fl[0], -1, 1)) * 0.5 / wm
        vy = (np.roll(fl[3], 1, 0) - fl[2] + fl[3] - np.roll(fl[2], -1, 0)) * 0.5 / wm
        wat = w2
        sp = np.minimum(np.hypot(vx, vy), 6.0)
        gx = (np.roll(b, -1, 1) - np.roll(b, 1, 1)) * 0.5
        gy = (np.roll(b, -1, 0) - np.roll(b, 1, 0)) * 0.5
        sl = np.sqrt(gx * gx + gy * gy)
        C = KC * np.maximum(sl / np.sqrt(1.0 + sl * sl), 0.03) * sp * np.minimum(wat * 8.0, 1.0)
        e = np.where(C > sed, KS * (C - sed), KD * (C - sed)) * (dt * 3.4)
        b -= e
        sed += e
        if it % 3 == 0:
            sx = np.clip(gx_idx - vx * (dt * 3.0), 0.0, M - 1.001)
            sy = np.clip(gy_idx - vy * (dt * 3.0), 0.0, M - 1.001)
            sed = map_coordinates(sed, [sy, sx], order=1, mode='nearest')
        wat *= (1.0 - KE)
        if it % 5 == 0:
            for s_, ax in D:
                diff = b - np.roll(b, s_, ax)
                q = np.maximum(diff - 1.05, 0.0) * 0.24
                b -= q
                b += np.roll(q, -s_, ax)

    b += sed
    h2 = np.nan_to_num(b * CELL, nan=0.0).astype(np.float32)
    h2 = h * (1.0 - mask) + h2 * mask
    print(f'[terrain] eroded mountain peaks: min={h2.min():.1f}m max={h2.max():.1f}m mean_diff={np.abs(h2 - h).mean():.2f}m ({time.time()-t0:.1f}s)', flush=True)
    flow = np.clip(wat / (np.quantile(wat.ravel()[::97], 0.98) + 1e-6), 0.0, 1.0)

    def sample_far(xq, yq):
        u = np.clip(xq / CELL + M / 2.0 - 0.5, 0.0, M - 1.001)
        v = np.clip(yq / CELL + M / 2.0 - 0.5, 0.0, M - 1.001)
        return map_coordinates(h2, [v, u], order=3, mode='nearest').astype(np.float32)

    # Mid ring: 1.8 km, 3.0 m spacing
    n2, c2 = 600, 3.0
    a2 = (np.arange(n2, dtype=np.float32) - n2 / 2.0 + 0.5) * c2
    Y2, X2 = np.meshgrid(a2, a2, indexing='ij')
    R2 = np.hypot(X2, Y2)
    w_mid = ss(300.0, 800.0, R2)
    z2 = (yakin_height(X2, Y2) * (1.0 - w_mid) + sample_far(X2, Y2) * w_mid).astype(np.float32)

    # Near battlefield patch: 210 m, 0.21 m spacing
    n3, c3 = 1000, 0.21
    a3 = (np.arange(n3, dtype=np.float32) - n3 / 2.0 + 0.5) * c3
    Y3, X3 = np.meshgrid(a3, a3, indexing='ij')
    z3 = yakin_height(X3, Y3)
    tro = ss(34.0, 6.0, np.abs(Y3 - 4.0 + 5.0 * fbm2d(X3, Y3, 30.0, 3, 60))) * ss(95.0, 50.0, np.abs(X3))
    yol = ss(4.6, 2.2, np.abs(X3 + 3.0 * np.sin(Y3 / 17.0) * ss(-62.0, -30.0, Y3) + 1.0 * fbm2d(X3, Y3, 9.0, 3, 61))) * ss(0.0, -20.0, Y3)
    dirt = np.clip(tro * (0.40 + 1.15 * fbm2d(X3, Y3, 11.0, 5, 63) + 0.25) + yol, 0.0, 1.0).astype(np.float32)
    klod = fbm2d(X3, Y3, 1.3, 5, 70, 0.62)
    ayak = fbm2d(X3, Y3, 0.55, 3, 72, 0.60)
    z3 = (z3 + dirt * (klod * 0.085 - 0.05 + ayak * 0.035) + (1.0 - dirt) * fbm2d(X3, Y3, 2.4, 4, 74) * 0.07).astype(np.float32)

    np.savez(
        out,
        far=h2, far_c=np.float32(CELL), flow=flow.astype(np.float16),
        mid=z2, mid_c=np.float32(c2),
        near=z3, near_c=np.float32(c3), dirt=dirt,
    )
    gx, gy = np.gradient(h2)
    hill = np.clip(128.0 + (gy - gx) * 5.0, 0, 255).astype(np.uint8)
    cv2.imwrite(out.replace('.npz', '.jpg'), hill)
    print(f'[terrain] saved {out} in {time.time() - t0:.1f}s ({os.path.getsize(out)//1024} KB)', flush=True)


# ============================================================================
# 3. Ray-Marched Volumetric Cumulus Cloud Sky Dome (gok.npy)
# ============================================================================
def _trilin3d(vol, p):
    """Fast periodic trilinear sampling on [N,N,N] float32 volume for p [..., 3]."""
    N = vol.shape[0]
    u = (p % 1.0) * N
    i0 = np.floor(u).astype(np.int32)
    f = (u - i0).astype(np.float32)
    i0 %= N
    i1 = (i0 + 1) % N
    fx, fy, fz = f[..., 0], f[..., 1], f[..., 2]
    x0, y0, z0 = i0[..., 0], i0[..., 1], i0[..., 2]
    x1, y1, z1 = i1[..., 0], i1[..., 1], i1[..., 2]
    c00 = vol[x0, y0, z0] * (1.0 - fx) + vol[x1, y0, z0] * fx
    c01 = vol[x0, y0, z1] * (1.0 - fx) + vol[x1, y0, z1] * fx
    c10 = vol[x0, y1, z0] * (1.0 - fx) + vol[x1, y1, z0] * fx
    c11 = vol[x0, y1, z1] * (1.0 - fx) + vol[x1, y1, z1] * fx
    c0 = c00 * (1.0 - fy) + c10 * fy
    c1 = c01 * (1.0 - fy) + c11 * fy
    return c0 * (1.0 - fz) + c1 * fz


def _bilin2d(img, p):
    N = img.shape[0]
    u = (p % 1.0) * N
    i0 = np.floor(u).astype(np.int32)
    f = (u - i0).astype(np.float32)
    i0 %= N
    i1 = (i0 + 1) % N
    fx, fy = f[..., 0], f[..., 1]
    x0, y0 = i0[..., 0], i0[..., 1]
    x1, y1 = i1[..., 0], i1[..., 1]
    c0 = img[x0, y0] * (1.0 - fx) + img[x1, y0] * fx
    c1 = img[x0, y1] * (1.0 - fx) + img[x1, y1] * fx
    return c0 * (1.0 - fy) + c1 * fy


def build_sky():
    out = os.path.join(TMP, 'gok.npy')
    if os.path.exists(out) and os.path.getsize(out) > 2_000_000:
        print(f'[sky] cached: {out}', flush=True)
        return
    t0 = time.time()
    print('[sky] building 3D cloud volumes & ray-marching volumetric cumulus sky...', flush=True)
    rng = np.random.default_rng(7)
    SUN_AZ, SUN_EL = math.radians(-44.0), math.radians(25.0)
    S = np.array([math.cos(SUN_EL) * math.sin(SUN_AZ), math.cos(SUN_EL) * math.cos(SUN_AZ), math.sin(SUN_EL)], dtype=np.float32)

    N = 64

    def worley3d(k):
        pts = rng.random((k, k, k, 3), dtype=np.float32)
        ax = (np.arange(N, dtype=np.float32) + 0.5) / N * k
        gx, gy, gz_ = np.meshgrid(ax, ax, ax, indexing='ij')
        cx, cy, cz = np.floor(gx).astype(np.int32), np.floor(gy).astype(np.int32), np.floor(gz_).astype(np.int32)
        d2 = np.full((N, N, N), 9.0, dtype=np.float32)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    qx, qy, qz = cx + dx, cy + dy, cz + dz
                    px = pts[qx % k, qy % k, qz % k]
                    dd = (px[..., 0] + qx - gx) ** 2 + (px[..., 1] + qy - gy) ** 2 + (px[..., 2] + qz - gz_) ** 2
                    d2 = np.minimum(d2, dd)
        return (1.0 - np.clip(np.sqrt(d2), 0.0, 1.0)).astype(np.float32)

    def val3d(k):
        r = rng.random((k, k, k), dtype=np.float32)
        ax = (np.arange(N, dtype=np.float32) + 0.5) / N
        gx, gy, gz_ = np.meshgrid(ax, ax, ax, indexing='ij')
        p = np.stack([gx, gy, gz_], axis=-1)
        return _trilin3d(r, p).astype(np.float32)

    def val2d(k, size=128):
        r = rng.random((k, k), dtype=np.float32)
        r = np.pad(r, 2, mode='wrap')
        up = cv2.resize(r, None, fx=size / k, fy=size / k, interpolation=cv2.INTER_CUBIC)
        q = int(2 * size / k)
        return up[q:q + size, q:q + size].astype(np.float32)

    per = sum(val3d(4 * (2 ** i)) * (0.5 ** i) for i in range(4)) / 1.875
    w0 = worley3d(4) * 0.625 + worley3d(8) * 0.25 + worley3d(16) * 0.125
    base = np.clip(per * 0.55 + w0 * 0.62 - 0.12, 0.0, 1.0).astype(np.float32)
    det = (worley3d(6) * 0.625 + worley3d(12) * 0.375).astype(np.float32)
    cov = sum(val2d(4 * (2 ** i), 128) * (0.55 ** i) for i in range(5))
    cov = ((cov - cov.min()) / (cov.max() - cov.min() + 1e-6)).astype(np.float32)

    Z0, Z1 = 1300.0, 3000.0
    R_earth = 6.36e6
    sunc = np.array([1.0, 0.86, 0.68], dtype=np.float32)
    amb0 = np.array([0.20, 0.235, 0.30], dtype=np.float32)
    amb1 = np.array([0.30, 0.42, 0.62], dtype=np.float32)
    inv_det_scale = np.array([1.0 / 900.0, 1.0 / 900.0, 1.0 / 760.0], dtype=np.float32)

    def dens(p, fine=True):
        h = (p[:, 2] - Z0) / (Z1 - Z0)
        c = _bilin2d(cov, p[:, :2] * (1.0 / 21000.0) + 0.13)
        rr = np.hypot(p[:, 0], p[:, 1])
        c = np.clip((c - 0.40 - 0.28 * np.exp(-((rr / 5200.0) ** 2))) / 0.40, 0.0, 1.0)
        top = 0.30 + 0.70 * c
        g = np.clip(h / 0.09, 0.0, 1.0) * np.clip((top - h) / (0.62 * top + 1e-5), 0.0, 1.0)
        b = _trilin3d(base, p * (1.0 / 4200.0))
        d = np.clip(b - (1.0 - c * 0.98 * (g ** 0.55)), 0.0, 1.0) * 2.4
        if fine:
            k = _trilin3d(det, p * inv_det_scale)
            k2 = _trilin3d(det, p * (1.0 / 250.0) + 0.37)
            er = 0.38 * (1.0 - (k * 0.62 + k2 * 0.38))
            d = np.clip((d - er * (1.0 - np.clip(d, 0.0, 1.0)) ** 0.6) / (1.0 - er + 1e-5), 0.0, 1.0)
        return d

    def march(d):
        n = len(d)
        b_ = d[:, 2] * R_earth
        t0_ = -b_ + np.sqrt(b_ * b_ + 2.0 * R_earth * Z0)
        t1_ = -b_ + np.sqrt(b_ * b_ + 2.0 * R_earth * Z1)
        far = t0_ > 70000.0
        ns = 44
        dt = np.minimum((t1_ - t0_) / ns, 460.0)
        T = np.ones(n, dtype=np.float32)
        L = np.zeros((n, 3), dtype=np.float32)
        dist = np.zeros(n, dtype=np.float32)
        mu = d @ S

        def hg(g_):
            return (1.0 - g_ * g_) / (np.maximum(1.0 + g_ * g_ - 2.0 * g_ * mu, 1e-4) ** 1.5 * (4.0 * math.pi))

        ph = (0.72 * hg(0.62) + 0.28 * hg(-0.18)).astype(np.float32)
        ph2 = (0.50 * hg(0.25) + 0.50 * hg(-0.10)).astype(np.float32)
        jit = rng.random(n, dtype=np.float32)

        for i in range(ns):
            t = t0_ + (i + jit) * dt
            p = d * t[:, None]
            p[:, 2] += (p[:, 0] ** 2 + p[:, 1] ** 2) / (2.0 * R_earth)
            s = dens(p, True)
            s[far] = 0.0
            m = (s > 0.0025) & (T > 0.015)
            if not np.any(m):
                continue
            q = p[m]
            od = np.zeros(len(q), dtype=np.float32)
            st = 60.0
            x = q.copy()
            for j in range(5):
                x += S * st
                od += dens(x, j < 2) * st
                st *= 1.80
            sig = 0.030
            o = od * sig
            beer = np.exp(-o) * ph[m] * 1.0 + 0.55 * np.exp(-0.28 * o) * ph2[m] + 0.22 * np.exp(-0.09 * o) * 0.08
            hh = np.clip((q[:, 2] - Z0) / (Z1 - Z0), 0.0, 1.0)[:, None]
            am = amb0 * (1.0 - hh) + amb1 * hh
            J = sunc[None, :] * (beer * 9.6)[:, None] + am * (0.30 + 0.55 * hh)
            a_ = 1.0 - np.exp(-s[m] * sig * dt[m])
            L[m] += (T[m] * a_)[:, None] * J
            dist[m] += T[m] * a_ * t[m]
            T[m] *= (1.0 - a_)

        al = 1.0 - T
        dm = dist / np.maximum(al, 1e-4)
        hz = 1.0 - np.exp(-dm / 26000.0)
        glow = (0.5 + 0.5 * mu) ** 4
        hc = np.array([0.50, 0.62, 0.80], dtype=np.float32)[None, :] * 0.62 + np.array([1.0, 0.80, 0.55], dtype=np.float32)[None, :] * (0.42 * glow)[:, None]
        L = L * (1.0 - hz)[:, None] + hc * (al * hz)[:, None]

        # Fine high-altitude cirrus veil
        qx = d[:, :2] / np.maximum(d[:, 2:3], 0.02)
        ci = _bilin2d(cov, np.stack([qx[:, 0] * 0.10 + qx[:, 1] * 0.05, qx[:, 1] * 0.022], axis=1) + 0.4) * _bilin2d(
            cov, np.stack([qx[:, 0] * 0.9 + qx[:, 1] * 0.5, qx[:, 1] * 0.10], axis=1)
        )
        ca = np.clip((ci - 0.26) / 0.34, 0.0, 1.0) * 0.15 * np.clip(d[:, 2] / 0.25, 0.0, 1.0)
        cc = np.array([0.92, 0.92, 0.95], dtype=np.float32)[None, :] * (0.55 + 0.9 * glow)[:, None]
        L += cc * (ca * T)[:, None]
        T *= (1.0 - ca)
        return np.concatenate([L, T[:, None]], axis=1)

    W, H = 2048, 512
    el = (np.arange(H, dtype=np.float32) + 0.5) / H * (math.pi / 2.0)
    az = (np.arange(W, dtype=np.float32) + 0.5) / W * (2.0 * math.pi) - math.pi
    out_arr = np.empty((H, W, 4), dtype=np.float16)
    for y in range(0, H, 32):
        ee = el[y:y + 32, None]
        aa = az[None, :]
        ce = np.cos(ee)
        d = np.stack([ce * np.cos(aa), ce * np.sin(aa), np.broadcast_to(np.sin(ee), (len(ee), W))], axis=-1).reshape(-1, 3)
        out_arr[y:y + 32] = march(d).reshape(len(ee), W, 4).astype(np.float16)
        if y % 128 == 0:
            print(f'  [sky] row {y}/{H} ({time.time() - t0:.1f}s)', flush=True)

    np.save(out, out_arr)
    im = out_arr[::-1, :, 2::-1].astype(np.float32) + out_arr[::-1, :, 3:].astype(np.float32) * np.array([0.75, 0.42, 0.20], np.float32)[None, None, :] * 0.55
    cv2.imwrite(out.replace('.npy', '.jpg'), (np.clip(im / 1.25, 0.0, 1.0) ** (1.0 / 2.2) * 255).astype(np.uint8))
    print(f'[sky] saved {out} in {time.time() - t0:.1f}s (maxL={float(out_arr[...,:3].max()):.2f}, cloud_cov={float(1 - out_arr[...,3].mean()):.2f})', flush=True)


if __name__ == '__main__':
    build_steel()
    build_terrain()
    build_sky()
    print('[prep] ALL PRO ASSETS READY!', flush=True)
