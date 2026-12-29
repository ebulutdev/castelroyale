"""
Vowguard V3 Blockbuster Cinematic — Golden-Hour Volumetric Cumulus Sky Dome.
Generates %LOCALAPPDATA%/Temp/wyv/gok_sunset.npy (2048x512 float16 RGBA)
with low dramatic 13.5-deg golden sunset sun (-52 deg azimuth), fuller sculpted
cumulus clouds catching warm amber-gold silver linings, and deep alpine twilight shadows.
"""
import math
import os
import time
import cv2
import numpy as np

TMP = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'wyv')
os.makedirs(TMP, exist_ok=True)
OUT = os.path.join(TMP, 'gok_sunset.npy')


def _trilin3d(vol, p):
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


def main():
    t0 = time.time()
    print('[sunset_sky] building dramatic golden-hour cumulus volume...', flush=True)
    rng = np.random.default_rng(19)
    SUN_AZ, SUN_EL = math.radians(-52.0), math.radians(13.5)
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
        return _trilin3d(r, np.stack([gx, gy, gz_], axis=-1)).astype(np.float32)

    def val2d(k, size=128):
        r = rng.random((k, k), dtype=np.float32)
        r = np.pad(r, 2, mode='wrap')
        up = cv2.resize(r, None, fx=size / k, fy=size / k, interpolation=cv2.INTER_CUBIC)
        q = int(2 * size / k)
        return up[q:q + size, q:q + size].astype(np.float32)

    per = sum(val3d(4 * (2 ** i)) * (0.5 ** i) for i in range(4)) / 1.875
    w0 = worley3d(4) * 0.625 + worley3d(8) * 0.25 + worley3d(16) * 0.125
    base = np.clip(per * 0.55 + w0 * 0.64 - 0.10, 0.0, 1.0).astype(np.float32)
    det = (worley3d(6) * 0.625 + worley3d(12) * 0.375).astype(np.float32)
    cov = sum(val2d(4 * (2 ** i), 128) * (0.55 ** i) for i in range(5))
    cov = ((cov - cov.min()) / (cov.max() - cov.min() + 1e-6)).astype(np.float32)

    Z0, Z1 = 1250.0, 3250.0
    R_earth = 6.36e6
    # Vivid golden-hour sunset cloud scatter palette (warm amber-gold lit edges, cool stormy indigo undersides!)
    sunc = np.array([1.18, 0.68, 0.34], dtype=np.float32)
    amb0 = np.array([0.14, 0.16, 0.24], dtype=np.float32)
    amb1 = np.array([0.28, 0.36, 0.56], dtype=np.float32)
    inv_det_scale = np.array([1.0 / 880.0, 1.0 / 880.0, 1.0 / 740.0], dtype=np.float32)

    def dens(p, fine=True):
        h = (p[:, 2] - Z0) / (Z1 - Z0)
        c = _bilin2d(cov, p[:, :2] * (1.0 / 19000.0) + 0.21)
        rr = np.hypot(p[:, 0], p[:, 1])
        # Rich dramatic epic cloud formations crowning the alpine peaks
        c = np.clip((c - 0.27 - 0.18 * np.exp(-((rr / 4800.0) ** 2))) / 0.44, 0.0, 1.0)
        top = 0.34 + 0.66 * c
        g = np.clip(h / 0.10, 0.0, 1.0) * np.clip((top - h) / (0.60 * top + 1e-5), 0.0, 1.0)
        b = _trilin3d(base, p * (1.0 / 4000.0))
        d = np.clip(b - (1.0 - c * 1.02 * (g ** 0.52)), 0.0, 1.0) * 2.6
        if fine:
            k = _trilin3d(det, p * inv_det_scale)
            k2 = _trilin3d(det, p * (1.0 / 240.0) + 0.37)
            er = 0.36 * (1.0 - (k * 0.62 + k2 * 0.38))
            d = np.clip((d - er * (1.0 - np.clip(d, 0.0, 1.0)) ** 0.6) / (1.0 - er + 1e-5), 0.0, 1.0)
        return d

    def march(d):
        n = len(d)
        b_ = d[:, 2] * R_earth
        t0_ = -b_ + np.sqrt(b_ * b_ + 2.0 * R_earth * Z0)
        t1_ = -b_ + np.sqrt(b_ * b_ + 2.0 * R_earth * Z1)
        far = t0_ > 74000.0
        ns = 44
        dt = np.minimum((t1_ - t0_) / ns, 480.0)
        T = np.ones(n, dtype=np.float32)
        L = np.zeros((n, 3), dtype=np.float32)
        dist = np.zeros(n, dtype=np.float32)
        mu = d @ S

        def hg(g_):
            return (1.0 - g_ * g_) / (np.maximum(1.0 + g_ * g_ - 2.0 * g_ * mu, 1e-4) ** 1.5 * (4.0 * math.pi))

        ph = (0.76 * hg(0.66) + 0.24 * hg(-0.18)).astype(np.float32)
        ph2 = (0.50 * hg(0.28) + 0.50 * hg(-0.10)).astype(np.float32)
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
            sig = 0.032
            o = od * sig
            beer = np.exp(-o) * ph[m] * 1.15 + 0.58 * np.exp(-0.26 * o) * ph2[m] + 0.20 * np.exp(-0.08 * o) * 0.07
            hh = np.clip((q[:, 2] - Z0) / (Z1 - Z0), 0.0, 1.0)[:, None]
            am = amb0 * (1.0 - hh) + amb1 * hh
            J = sunc[None, :] * (beer * 10.5)[:, None] + am * (0.26 + 0.52 * hh)
            a_ = 1.0 - np.exp(-s[m] * sig * dt[m])
            L[m] += (T[m] * a_)[:, None] * J
            dist[m] += T[m] * a_ * t[m]
            T[m] *= (1.0 - a_)

        al = 1.0 - T
        dm = dist / np.maximum(al, 1e-4)
        hz = 1.0 - np.exp(-dm / 25000.0)
        glow = (0.5 + 0.5 * mu) ** 3.5
        hc = np.array([0.34, 0.44, 0.64], dtype=np.float32)[None, :] * 0.55 + np.array([1.15, 0.64, 0.30], dtype=np.float32)[None, :] * (0.58 * glow)[:, None]
        L = L * (1.0 - hz)[:, None] + hc * (al * hz)[:, None]

        # Warm golden-lit high cirrus streaks
        qx = d[:, :2] / np.maximum(d[:, 2:3], 0.02)
        ci = _bilin2d(cov, np.stack([qx[:, 0] * 0.11 + qx[:, 1] * 0.05, qx[:, 1] * 0.024], axis=1) + 0.3) * _bilin2d(
            cov, np.stack([qx[:, 0] * 0.9 + qx[:, 1] * 0.5, qx[:, 1] * 0.10], axis=1)
        )
        ca = np.clip((ci - 0.24) / 0.34, 0.0, 1.0) * 0.20 * np.clip(d[:, 2] / 0.22, 0.0, 1.0)
        cc = np.array([1.05, 0.78, 0.54], dtype=np.float32)[None, :] * (0.48 + 1.05 * glow)[:, None]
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
            print(f'  [sunset_sky] row {y}/{H} ({time.time() - t0:.1f}s)', flush=True)

    np.save(OUT, out_arr)
    im = out_arr[::-1, :, 2::-1].astype(np.float32) + out_arr[::-1, :, 3:].astype(np.float32) * np.array([0.48, 0.26, 0.14], np.float32)[None, None, :] * 0.55
    cv2.imwrite(OUT.replace('.npy', '.jpg'), (np.clip(im / 1.35, 0.0, 1.0) ** (1.0 / 2.2) * 255).astype(np.uint8))
    print(f'[sunset_sky] saved {OUT} in {time.time() - t0:.1f}s (maxL={float(out_arr[...,:3].max()):.2f}, cloud_cov={float(1 - out_arr[...,3].mean()):.2f})', flush=True)


if __name__ == '__main__':
    main()
