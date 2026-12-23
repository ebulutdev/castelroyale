# Yeniden çizmeden düzeltme: kare kenarında düz çizgi hâlinde kesilen pişmiş gölgeyi yumuşatır.
# Yalnız yarı saydam koyu (gölge) piksellerin alfası kenara doğru sıfıra iner; gövde, renk, boyut ve çapa değişmez.
#
#   python art/run_fix_shadow_edges.py --out=KLASÖR      → düzeltilmiş kopyalar (oyuna dokunmaz)
#   python art/run_fix_shadow_edges.py --write           → client/assets içindekileri yerinde düzeltir
#
# Yeni çizimlerde gerek yoktur (build_assets.py → shadow_spill / edge_fade).
import os
import sys

import numpy as np
from PIL import Image

from check_renders import CLIENT, Job, jobs_from_manifest, run_job

FADE = 26       # piksel (k = 2.0'da ~0.19 m)


def fix(path):
    a = np.asarray(Image.open(path).convert('RGBA')).copy()
    h, w = a.shape[:2]
    r = lambda n: np.clip((np.minimum(np.arange(n), np.arange(n)[::-1])) / FADE, 0.0, 1.0)
    f = np.minimum(r(h)[:, None], r(w)[None, :])
    f = f * f * (3.0 - 2.0 * f)
    al = a[..., 3].astype(np.float32) / 255.0
    shade = (al < 0.68) & (a[..., :3].max(-1) < 90)
    a[..., 3] = np.where(shade, np.round(al * f * 255.0), a[..., 3]).astype(np.uint8)
    return Image.fromarray(a)


def main():
    out = next((x[6:] for x in sys.argv if x.startswith('--out=')), None)
    if not out and '--write' not in sys.argv:
        sys.exit('--out=KLASÖR ya da --write verin')
    jobs, _, root = jobs_from_manifest(os.path.join(CLIENT, 'assets', 'manifest.json'))
    n = size = 0
    for j in jobs:
        if j.kind != 'color' or not j.path.lower().endswith('.png') or not any(c == 'golgekesik' for _, c, _ in run_job(j)[1]):
            continue
        dst = os.path.join(out, os.path.relpath(j.path, root)) if out else j.path
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        fix(j.path).save(dst + '.tmp', format='PNG', optimize=True)
        os.replace(dst + '.tmp', dst)
        left = [c for _, c, _ in run_job(Job(dst, **j.opt))[1]]
        if left:
            print('kaldı:', os.path.basename(dst), left)
        n += 1
        size += os.path.getsize(dst)
    print(f'[gölge kenarı] {n} görsel düzeltildi, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
