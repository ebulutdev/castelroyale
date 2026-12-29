# Çizim denetimi: boş, siyah, tek renk, kesik, bozuk, yanlış boyutlu ve normali ters görselleri yakalar.
# Blender gerekmez (Pillow + numpy); EXR/NaN denetimi için cv2 ya da Blender Python'u yeter.
#
#   python art/check_renders.py                         → client/assets/manifest.json (oyunun kullandığı her şey)
#   python art/check_renders.py <klasör|manifest|dosya> …
#   seçenekler: --json=çıktı.json · --orphans (manifestte olmayanları listele) · --quiet (yalnız hatalar) · --since=<unix sn>
#
# Çıkış kodu: hata varsa 1, yalnız uyarı varsa 0. Toplu çizim betikleri (run_*) bitişte çağırır.
import glob
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor

os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '1')
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CLIENT = os.path.join(os.path.dirname(HERE), 'client')
IMG_EXT = ('.webp', '.png', '.jpg', '.jpeg', '.exr')
ERR, WARN = 'HATA', 'UYARI'
# Kameraya doğru dünya yönü (build_assets.py → D); üstten 45°, x ve y'de bakışımlı olduğundan aynalamadan etkilenmez
CAM = np.array([0.5, 0.5, 0.70710678], np.float32)


# ---------------------------------------------------------------- okuma
def load(path, step=1):
    """(görsel (H, W, 4) float32 [0..1] üst→alt, alfa var mı, (genişlik, yükseklik)). EXR'da NaN dahil değerler olduğu gibi kalır.
    step > 1: büyük karoda her step'inci piksel (dosya yine baştan sona çözülür, yarım dosya yakalanır)."""
    if path.lower().endswith('.exr'):
        import cv2
        a = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        if a is None:
            raise ValueError('EXR çözülemedi')
        a = a[..., None] if a.ndim == 2 else a
        a = a[..., [2, 1, 0, 3]] if a.shape[2] == 4 else (a[..., ::-1] if a.shape[2] == 3 else np.repeat(a[..., :1], 3, 2))
        a = a.astype(np.float32)
        a = a if a.shape[2] == 4 else np.dstack([a, np.ones(a.shape[:2], np.float32)])
        return a[::step, ::step], True, (a.shape[1], a.shape[0])
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(path) as im:
        im.load()                       # yarım yazılmış dosya burada istisna atar
        has_a = im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info
        return np.asarray(im.convert('RGBA'))[::step, ::step].astype(np.float32) / 255.0, has_a, im.size


def lum(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


# ---------------------------------------------------------------- tek görsel denetimleri
def edge_runs(alpha, thr):
    """Her kenarda alfası thr üstünde kalan en uzun kesintisiz parça (kenar uzunluğuna oranı)."""
    out = {}
    for nm, line in (('üst', alpha[0]), ('alt', alpha[-1]), ('sol', alpha[:, 0]), ('sağ', alpha[:, -1])):
        on = np.concatenate([[0], (line > thr).astype(np.int8), [0]])
        d = np.diff(on)
        s, e = np.where(d == 1)[0], np.where(d == -1)[0]
        n = int((e - s).max()) if len(s) else 0
        if n:
            out[nm] = n / len(line)
    return out


def check_pixels(a, has_a, *, tile=False, soft=False, dark_ok=False):
    """Renk görseli. tile: kenara kadar dolu olması beklenir (karo, zemin, atlas); soft: tek renk/soluk olabilir (sis, maske)."""
    out = []
    if not np.isfinite(a).all():
        out.append((ERR, 'nan', f'{int((~np.isfinite(a)).any(-1).sum())} pikselde NaN/sonsuz'))
        a = np.nan_to_num(a, posinf=0, neginf=0)
    al = a[..., 3]
    vis = al > 0.03
    if vis.mean() < 0.0005 or al.max() < 0.05:
        # Kıyısı olmayan deniz karosu boş olabilir: oyunu bozmaz ama boşuna indirilir
        return out + [(WARN if tile else ERR, 'bos', f'boş (en yüksek alfa {al.max():.2f}, görünür %{vis.mean() * 100:.2f})')]
    L = lum(a)
    solid = al > 0.6
    body = solid if solid.mean() > 0.002 else vis
    p99 = float(np.percentile(L[body], 99))
    if p99 < 0.035 and not dark_ok:
        out.append((ERR, 'siyah', f'siyah (parlaklık p99 {p99:.3f})'))
    elif not soft and float(a[..., :3][body].std(0).max()) < 0.006:
        out.append((ERR, 'tekrenk', 'tek renk (renk sapması < 0.006)'))
    if has_a and not tile:
        hard = {k: v for k, v in edge_runs(al, 0.62).items() if v > 0.02}
        if hard:
            out.append((ERR, 'kesik', 'gövde kare kenarında kesik: ' + ', '.join(f'{k} %{v * 100:.0f}' for k, v in hard.items())))
        else:
            shade = {k: v for k, v in edge_runs(al, 0.10).items() if v > 0.06}
            if shade:
                out.append((WARN, 'golgekesik', 'gölge/yumuşak kenar karede kesik: ' + ', '.join(f'{k} %{v * 100:.0f}' for k, v in shade.items())))
    if min(a.shape[:2]) > 8 and not (tile and soft):
        # Ölü piksel: parlak komşular arasında tam siyah opak ya da delik (NaN örneği, gürültü gidericinin kaçırdığı)
        c = L[1:-1, 1:-1]
        lit = np.ones(c.shape, bool)
        for m, t in ((L, 0.16), (al, 0.97)):
            for nb in (m[:-2, 1:-1], m[2:, 1:-1], m[1:-1, :-2], m[1:-1, 2:]):
                lit &= nb > t
        dead = int((lit & ((c < 0.004) | (al[1:-1, 1:-1] < 0.05))).sum())
        if dead > 40:                   # birkaç tanesi gerçek ince aralıktır (merdiven, mazgal)
            out.append((WARN, 'olupiksel', f'{dead} ölü (siyah/delik) piksel'))
        if has_a and not soft:
            f = fringe(a, L, al)
            if f:
                out.append((WARN, 'sacak', f))
    return out


def fringe(a, L, al):
    """Yarı saydam kenarın, dibindeki opak piksele göre rengi. Alfayla birlikte koyulaşıyorsa renk iki kez çarpılmıştır."""
    H, W = al.shape
    opq = al > 0.985
    best = np.zeros((H, W), np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        s = np.roll(np.where(opq, L, 0.0), (dy, dx), (0, 1))
        best = np.maximum(best, s)
    # Işıklı tarafa bakan üst kenarlar: altta gölge yarı saydamı da vardır, onu katma
    up = np.zeros((H, W), bool)
    up[:-1] = opq[1:]
    e = up & (al > 0.25) & (al < 0.75) & (best > 0.18)
    if e.sum() < 150:
        return None
    r, x = L[e] / best[e], al[e]
    m = float(np.median(r))
    cor = float(np.corrcoef(r, x)[0, 1]) if r.std() > 1e-4 else 0.0
    if m < 0.62 and cor > 0.45:
        return f'kenar rengi alfayla kararıyor (oran {m:.2f}, ilişki {cor:.2f}): önçarpım iki kez uygulanmış olabilir'
    if m > 1.45:
        return f'kenar gövdeden parlak (oran {m:.2f}): açık renkli saçak'
    return None


def check_normal(a, nfmt=None):
    """Dünya normali. nfmt 1: RGB = normal; nfmt 2: RG = yatay normal, B = kar maskesi (encode_world_normal_v2)."""
    out = []
    al = a[..., 3]
    m = al > 0.9
    if m.mean() < 0.0005:
        return [(ERR, 'bos', 'normal haritası boş')]
    xy = a[..., :2][m] * 2.0 - 1.0
    if float(xy.std(0).max()) < 0.01:
        return [(ERR, 'tekrenk', 'normal haritası tek yönlü (bilgi yok)')]
    ln2 = (xy ** 2).sum(-1)
    z1 = a[..., 2][m] * 2.0 - 1.0
    if nfmt is None:                    # biçimi verilmemişse uzunluktan bul: v1'de |n| ≈ 1
        nfmt = 1 if float(np.median(np.abs(np.sqrt(ln2 + z1 ** 2) - 1.0))) < 0.06 else 2
    z = z1 if nfmt == 1 else np.sqrt(np.clip(1.0 - ln2, 0.0, 1.0))
    if nfmt == 1:
        off = float(np.mean(np.abs(np.sqrt(ln2 + z ** 2) - 1.0) > 0.25))
        if off > 0.25:
            out.append((WARN, 'normalboy', f'normallerin %{off * 100:.0f} kadarı birim uzunlukta değil (yanlış renk alanı?)'))
    facing = xy @ CAM[:2] + z * CAM[2]
    back = float((facing < -0.12).mean())
    if back > 0.18 or float(np.median(facing)) < 0.0:
        out.append((ERR, 'normalters', f'normaller kameraya ters (piksellerin %{back * 100:.0f} kadarı arkaya bakıyor)'))
    # Dik yüzeyler: ekranda görünen yüzey kameraya yatayda da dönüktür
    wall = z < 0.6
    if wall.mean() > 0.05 and float((xy[wall] @ CAM[:2]).mean()) < -0.08:
        out.append((ERR, 'normalters', 'dik yüzeylerin yatay normali ters (R/G yönü)'))
    # Ekranın sağındaki yüzeyler sağa bakar; ilişki belirgin eksi ise yatay ayna
    ys, xs = np.where(m)
    if len(xs) > 400:
        side = (xy[:, 1] - xy[:, 0]) * 0.70710678
        c = float(np.corrcoef(xs, side)[0, 1]) if side.std() > 1e-4 else 0.0
        if abs(c) > 0.3:
            out.append(('YON', 'ayna', c))
    return out


# ---------------------------------------------------------------- iş listesi
class Job:
    __slots__ = ('path', 'kind', 'size', 'opt', 'pair', 'nfmt', 'frames', 'grid')

    def __init__(self, path, kind='color', size=None, pair=None, nfmt=None, frames=None, grid=None, **opt):
        self.path, self.kind, self.size, self.pair, self.nfmt, self.frames, self.grid, self.opt = path, kind, size, pair, nfmt, frames, grid, opt


def guess(path):
    """Dosya adından tür: kenarı dolu karo mu, normal mi, yumuşak mı."""
    p = path.replace('\\', '/').lower()
    b = os.path.basename(p)
    kind = 'normal' if re.search(r'_n\.(webp|png)$', b) else 'color'
    opt = {}
    if re.search(r'/(biomes|continent[^/]*|parchment|ground_tex)/', p) or re.match(r'(ground|river|map_|detail_|fog_noise)', b) or '/fp/' in p:
        opt['tile'] = True
    if re.search(r'mask|noise|glow|cloud|wisp|caustic|caps|snow|/biomes/|parchment|/continent|/fp/', p):
        opt['soft'] = True
    if '/fp/' in p and kind == 'normal':
        kind, opt['soft'] = 'color', True     # göz modunun yüzey normalleri teğet uzayındadır, bu denetim dünya normali içindir
    return kind, opt


def jobs_from_manifest(mpath):
    root = os.path.dirname(os.path.dirname(os.path.abspath(mpath)))      # manifest yolları 'assets/…' ile başlar
    man = json.load(open(mpath, encoding='utf-8'))
    J, seen = [], set()

    def add(relp, kind=None, **kw):
        if not relp or not isinstance(relp, str):
            return
        p = os.path.normpath(os.path.join(root, relp))
        if p in seen or not p.lower().endswith(IMG_EXT):
            return
        seen.add(p)
        k, o = guess(p)
        o.update(kw.pop('opt', {}))
        J.append(Job(p, kind or k, **kw, **o))

    def entry(e):
        wh = (e['w'], e['h']) if 'w' in e and 'h' in e else None
        if wh and 'pl' in e:                                              # kıta karosu: komşudan alınan pay dosyaya dahildir
            wh = (e['w'] + e['pl'] + e['pr'], e['h'] + e['pt'] + e['pb'])
        if wh and 'kare' in e and 'sutun' in e:                           # kapının açılma kareleri: w ve h tek karenindir
            add(e.get('file'), grid=(e['sutun'], math_ceil(e['kare'], e['sutun']), e['w'], e['h'], e['kare']))
            return
        if 'fw' in e and 'frames' in e:                                   # animasyon sayfası
            cols = e.get('cols')
            f = e.get('file') or e.get('atlas')
            grid = (cols, math_ceil(e['frames'], cols), e['fw'], e['fh'], e['frames']) if cols else None
            add(f, grid=grid, opt={'tile': True})
            return
        if 'atlas' in e:
            fr = None
            js = os.path.join(root, e.get('json', ''))
            if e.get('json') and os.path.exists(js):
                fr = json.load(open(js, encoding='utf-8'))
            add(e['atlas'], frames=fr, opt={'tile': True})
            if e.get('normal'):
                add(e['normal'], kind='normal', frames=fr, nfmt=e.get('nfmt', 1), pair=os.path.join(root, e['atlas']), opt={'tile': True})
            return
        add(e.get('file'), size=wh)
        if e.get('normal') and e.get('file'):
            add(e['normal'], kind='normal', nfmt=e.get('nfmt'), pair=os.path.join(root, e['file']))

    def walk(o, key=''):
        if isinstance(o, dict):
            if ('file' in o or 'atlas' in o) and key not in ('ground', 'river'):
                entry(o)
            for k, v in o.items():
                walk(v, k)
        elif isinstance(o, list):
            for v in o:
                walk(v, key)
        elif isinstance(o, str) and o.startswith('assets/'):
            if o.endswith('.json'):
                p = os.path.join(root, o)
                if 'continent' in o and os.path.exists(p):
                    walk(json.load(open(p, encoding='utf-8')), 'continent')
            else:
                add(o)
    walk(man)
    return J, seen, root


def math_ceil(n, c):
    return (n + c - 1) // c


def jobs_from_dir(d):
    J = []
    for p in sorted(glob.glob(os.path.join(d, '**', '*'), recursive=True)):
        if p.lower().endswith(IMG_EXT) and os.path.isfile(p):
            kind, opt = guess(p)
            pair = None
            if kind == 'normal':
                stem = re.sub(r'_n\.(webp|png)$', '', p, flags=re.I)
                pair = next((stem + e for e in ('.png', '.webp') if os.path.exists(stem + e)), None)
            fr = None
            js = re.sub(r'(_n)?\.(webp|png)$', '.json', p, flags=re.I)
            if os.path.exists(js):
                try:
                    fr = json.load(open(js, encoding='utf-8'))
                    fr = fr if isinstance(fr, dict) and 'frames' in fr and isinstance(fr['frames'], dict) else None
                except ValueError:
                    fr = None
            if fr:
                opt['tile'] = True
            J.append(Job(p, kind, pair=pair, frames=fr, **opt))
    return J


def frame_checks(j, a, has_a):
    """Atlasın her karesi ayrı denetlenir: tek siyah/boş kare bütün atlasın ortalamasında kaybolur."""
    out, bad, clip = [], [], []
    cells = []
    if j.frames:
        size = j.frames.get('meta', {}).get('size', {})
        if size and (size.get('w'), size.get('h')) != (a.shape[1], a.shape[0]):
            out.append((ERR, 'boyut', f"atlas {a.shape[1]}×{a.shape[0]}, json {size.get('w')}×{size.get('h')} diyor"))
        for nm, f in j.frames['frames'].items():
            r, s, src = f['frame'], f.get('spriteSourceSize'), f.get('sourceSize')
            cells.append((nm, r['x'], r['y'], r['w'], r['h']))
            if s and src and j.kind == 'color' and r['w'] > 4 and r['h'] > 4:
                # Kırpılmış kare kaynak karenin sınırına dayanıyorsa kol/kılıç/gölge dışarıda kalmıştır
                al = a[r['y']:r['y'] + r['h'], r['x']:r['x'] + r['w'], 3]
                for hit, line in ((s['x'] <= 0, al[:, 0]), (s['y'] <= 0, al[0]), (s['x'] + s['w'] >= src['w'], al[:, -1]), (s['y'] + s['h'] >= src['h'], al[-1])):
                    if hit and line.size and (line > 0.6).sum() >= 3:
                        clip.append(nm)
                        break
    elif j.grid:
        cols, rows, fw, fh, n = j.grid
        if (cols * fw, rows * fh) != (a.shape[1], a.shape[0]):
            out.append((ERR, 'boyut', f'sayfa {a.shape[1]}×{a.shape[0]}, beklenen {cols * fw}×{rows * fh}'))
        cells = [(str(i), (i % cols) * fw, (i // cols) * fh, fw, fh) for i in range(n)]
    lums, esik = {}, 0.1 if re.search(r'_(isik|safak)\.', j.path) else 0.6          # ışık katmanı baştan yumuşaktır, dolu gövdesi olmaz
    for nm, x, y, w, h in cells:
        c = a[y:y + h, x:x + w]
        if not c.size:
            bad.append(f'{nm} (atlas dışında)')
            continue
        vis = c[..., 3] > esik
        if w <= 2 or h <= 2 or vis.sum() < 12:
            bad.append(f'{nm} (boş)')
            continue
        if j.kind == 'color':
            lums[nm] = float(lum(c)[vis].mean())
            if lums[nm] < 0.02:
                bad.append(f'{nm} (siyah)')
    if lums:
        # Komşularından çok koyu kare: gürültü giderici/GPU hatası çoğu zaman tek kareyi bozar
        med = float(np.median(list(lums.values())))
        bad += [f'{nm} (koyu {v:.2f}/{med:.2f})' for nm, v in lums.items() if 0.02 <= v < med * 0.45]
    if bad:
        out.append((ERR, 'kare', f'{len(bad)} bozuk kare: ' + ', '.join(bad[:6])))
    if clip:
        out.append((ERR, 'kesik', f'{len(clip)} karede gövde kesik: ' + ', '.join(clip[:6])))
    return out


def run_job(j):
    if not os.path.exists(j.path):
        return j, [(ERR, 'yok', 'dosya yok')]
    if os.path.getsize(j.path) < 64:
        return j, [(ERR, 'okunmadi', f'dosya {os.path.getsize(j.path)} bayt')]
    try:
        big = j.opt.get('tile') and not j.frames and not j.grid and j.kind == 'color' and os.path.getsize(j.path) > 60000
        a, has_a, size = load(j.path, 4 if big else 1)
    except ImportError as e:
        return j, [(WARN, 'atlandi', f'okuyucu yok: {e}')]
    except Exception as e:
        return j, [(ERR, 'okunmadi', f'çözülemedi ({type(e).__name__}: {e})')]
    out = []
    if j.size and (round(j.size[0]), round(j.size[1])) != size:
        out.append((ERR, 'boyut', f'{size[0]}×{size[1]}, manifest {j.size[0]}×{j.size[1]} diyor'))
    if j.kind == 'normal':
        if j.pair and os.path.exists(j.pair):
            from PIL import Image
            with Image.open(j.pair) as im:
                if im.size != (a.shape[1], a.shape[0]):
                    out.append((ERR, 'boyut', f'normal {a.shape[1]}×{a.shape[0]}, renk görseli {im.size[0]}×{im.size[1]}'))
        res = check_normal(a, j.nfmt)
        out += [r for r in res if r[0] != 'YON']
        c = next((r[2] for r in res if r[0] == 'YON'), 0.0)
        if c < -0.3 and not j.frames:
            out.append((WARN, 'normalayna', f'sağ/sol normal ters görünüyor (ilişki {c:.2f})'))
    else:
        out += check_pixels(a, has_a, **j.opt)
    if j.frames or j.grid:
        out += frame_checks(j, a, has_a)
    return j, out


def safe_job(j):
    """Bellek yetmezse (yanında Blender çalışıyor olabilir) iş kaybolmaz: None döner, ana süreç sırayla yeniden dener."""
    try:
        return run_job(j)
    except MemoryError:
        return j, None


def main(argv):
    args = [x for x in argv if not x.startswith('--')]
    opt = dict((x[2:].split('=', 1) + [''])[:2] for x in argv if x.startswith('--'))
    args = args or [os.path.join(CLIENT, 'assets', 'manifest.json')]
    jobs, used, roots = [], set(), []
    for x in args:
        if os.path.isdir(x):
            jobs += jobs_from_dir(x)
        elif x.lower().endswith('.json'):
            try:
                J, s, root = jobs_from_manifest(x)
            except ValueError as e:
                print(f'{ERR}  {x}: manifest okunamadı ({e})')
                return 1
            jobs += J
            used |= s
            roots.append(os.path.dirname(os.path.abspath(x)))
        else:
            kind, o = guess(x)
            jobs.append(Job(x, kind, **o))
    if 'since' in opt:
        t = float(opt['since'])
        jobs = [j for j in jobs if not os.path.exists(j.path) or os.path.getmtime(j.path) >= t]
    base = os.path.dirname(CLIENT)
    rep = lambda p: os.path.relpath(p, base).replace('\\', '/') if os.path.splitdrive(p)[0].lower() == os.path.splitdrive(base)[0].lower() else p
    rows = []
    with ProcessPoolExecutor(max_workers=max(1, min(6, (os.cpu_count() or 4) // 2, len(jobs)))) as ex:
        done = list(ex.map(safe_job, jobs, chunksize=4))
    for j, res in done:
        if res is None:
            j, res = safe_job(j)
            res = [(ERR, 'denetlenmedi', 'bellek yetmedi')] if res is None else res
        if res:
            rows += [{'file': rep(os.path.abspath(j.path)), 'level': lv, 'code': c, 'msg': msg} for lv, c, msg in res]
    rows.sort(key=lambda r: (r['level'] != ERR, r['code'], r['file']))
    n_err = sum(r['level'] == ERR for r in rows)
    for r in rows:
        if r['level'] == ERR or 'quiet' not in opt:
            print(f"{r['level']:5} {r['code']:<11} {r['file']}: {r['msg']}")
    orphans = []
    if 'orphans' in opt and roots:
        for root in roots:
            for p in glob.glob(os.path.join(root, '**', '*'), recursive=True):
                n = os.path.normpath(p)
                if n.lower().endswith(IMG_EXT) and n not in used and f'{os.sep}fp{os.sep}' not in n:
                    orphans.append((rep(n), os.path.getsize(n)))
        by = {}
        for p, sz in orphans:
            d = os.path.dirname(p)
            by.setdefault(d, [0, 0])
            by[d][0] += 1
            by[d][1] += sz
        for d, (n, sz) in sorted(by.items()):
            print(f'YETİM {d}: {n} dosya, {sz / 1e6:.1f} MB (manifestte yok; istemci ada göre yüklüyor olabilir)')
    if 'json' in opt and opt['json']:
        json.dump({'checked': len(jobs), 'errors': n_err, 'rows': rows, 'orphans': orphans}, open(opt['json'], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'[denetim] {len(jobs)} görsel · {n_err} hata · {len(rows) - n_err} uyarı')
    return 1 if n_err else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]))
