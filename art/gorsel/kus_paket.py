"""Kuşbakışı bina resimlerini oyuna yazar (Blender dışı, Pillow): kus.py çıktısı → client/assets/sprites/*.webp + manifest.json
    python art/gorsel/kus_paket.py <klasör> [oyun]     ('oyun' yoksa yalnız <klasör>/paket altına yazar)
    Çevre atlası (cevre.webp) klasördeki p_, y_, k_ parçalarından baştan kurulur: hepsi aynı klasörde olmalı, eksik varsa oyuna yazmaz
    Klasörde sus.json varsa (kus.py sus=…) bölge süsleri ve değirmen ayrı atlasa girer: sus.webp + sus_kar.webp, yerleri manifest.sus
Kar katmanı: yatay yüzeye kar oturur; kenarı gürültüyle erir, yarı çözünürlüktedir ve istemci onu yalnız kışın indirir."""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); K = sys.argv[1]; OYUN = 'oyun' in sys.argv[2:]; CIK = os.path.join(KOK, 'client', 'assets', 'sprites') if OYUN else os.path.join(K, 'paket'); os.makedirs(CIK, exist_ok=True)
r = lambda ad: np.asarray(Image.open(os.path.join(K, ad)).convert('RGBA'), np.float32) / 255
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def gurultu(h, w, olc, tohum):
    g, o, a, t = np.random.default_rng(tohum), np.zeros((h, w), np.float32), 1.0, 0
    for k in range(5): n = Image.fromarray((g.random((max(2, int(h / olc) + 2), max(2, int(w / olc) + 2))) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC); o += a * np.asarray(n, np.float32) / 255; t += a; a *= .6; olc = max(1.5, olc / 2)
    return o / t


def kar(ad, yer, info):
    """→ (RGBA yarı boy): beyaz çizimin rengi × örtü"""
    a, n, b = r(ad + '.png'), r(ad + '_n.webp'), r(ad + '_beyaz.png'); h, w = a.shape[:2]; g = gurultu(h, w, 46, 7 + sum(map(ord, ad)))
    if yer:          # yerde: dışa doğru tam kar, kapı önü ve bina dibi çiğnenmiş
        y, x = np.mgrid[:h, :w]; d = np.hypot((x - info['ax']) / 1.0, (y - info['ay']) / .707) / (info['k'] * 67.88); R = (.55 if 'rune' in ad else 1.0 if 'goblin' in ad else .35) if ad[:4] == 'sus_' else 1.36 if 'tower' in ad or 'kurt_in' in ad else .74 if 'kamp' in ad else .30 if 'kapan' in ad else .46 if ad[:2] != 'y_' else .16; ort = ss(.36, .60, g + .42 * (d - R * 1.32) / (R * .5 + .2)); m = n[..., 3] * ort * .96
    else:
        nz = np.sqrt(np.clip(1 - (n[..., 0] * 2 - 1) ** 2 - (n[..., 1] * 2 - 1) ** 2, 0, 1)); m = n[..., 3] * ss(.10, .52, n[..., 2] * (.55 + .9 * g)) * ss(.30, .62, nz)
    yesil = ss(.02, .10, a[..., 1] - np.maximum(a[..., 0], a[..., 2])) * a[..., 3]
    if not yer and ad.startswith(('tower_', 'kamp_')) and ad[-1] in '2345':          # sarmaşık: dik yaprak karı az tutar, yoksa duvarda beyaz leke olur
        m = np.maximum(m * (1 - .45 * yesil * (1 - ss(.45, .75, n[..., 2]))), yesil * (.16 + .48 * ss(.42, .72, g)))
    else: m = np.maximum(m, yesil * (.55 + .4 * g))          # ot kırağı tutar
    m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), np.float32) / 255; c = np.where(b[..., 3:] > .02, b[..., :3], .8); L_ = c @ np.array([.3, .59, .11]); c = np.clip(L_[..., None] * (np.array([.86, .93, 1.02]) if yer else np.array([.985, 1.0, 1.02])), 0, 1); o = np.concatenate([c * m[..., None], m[..., None]], -1)
    q = [np.asarray(Image.fromarray(o[..., i]).resize((max(1, round(w / 2)), max(1, round(h / 2))), Image.BOX)) for i in range(4)]; al = np.maximum(q[3], 1e-4); return Image.fromarray((np.clip(np.stack([q[0] / al, q[1] / al, q[2] / al, q[3]], -1), 0, 1) * 255).round().astype(np.uint8), 'RGBA')


def kirmizi(im):
    """Takım gölgelendiricisi çalışmayan cihaz için: mavi kumaş ve çatıyı kırmızıya çevirir (base.js'teki maskenin aynısı)"""
    a = np.asarray(im, np.float32) / 255; c = a[..., :3]; mx, mn = c.max(-1), c.min(-1); d = mx - mn + 1e-5; r_, g_, b_ = c[..., 0], c[..., 1], c[..., 2]; h = np.where(mx == r_, ((g_ - b_) / d) % 6, np.where(mx == g_, (b_ - r_) / d + 2, (r_ - g_) / d + 4)) / 6; s_ = d / (mx + 1e-5); lit = ss(.26, .56, mx); e0, e1 = .52 + (.08 - .52) * lit, .72 + (.21 - .72) * lit
    m = (1 - ss(.085, .148, np.abs(h - .605))) * ss(0, 1, (s_ - e0) / (e1 - e0)) * ss(.025, .11, b_ - np.maximum(r_, g_ * .94)) * ss(.05, .13, b_ - r_); k = np.clip(mx * 1.05, 0, 1); y = np.stack([k, k * (1 - np.minimum(s_ ** .68, .9)), k * (1 - np.minimum(s_ ** .68, .9) * .98)], -1); return Image.fromarray((np.dstack([c + (y - c) * m[..., None], a[..., 3]]) * 255).round().astype(np.uint8), 'RGBA')


def atlas(L, en, us=False):
    """[(ad, resim, ax, ay)] → (atlas, {ad: [x, y, w, h, ax, ay]}); 8 px pay: küçültülmüş basamaklarda komşu sızmaz"""
    x = y = 8; rh = 0; F = {}
    for ad, im, ax, ay in sorted(L, key=lambda t: -t[1].height):
        if x + im.width + 8 > en: x, y, rh = 8, y + rh + 8, 0
        F[ad] = [x, y, im.width, im.height, ax, ay]; x += im.width + 8; rh = max(rh, im.height)
    boy = 256
    while boy < y + rh + 8: boy = boy * 2 if us else boy + 128          # us: 2'nin kuvveti (küçültülmüş basamaklar için yeniden örneklenmez)
    A = Image.new('RGBA', (en, boy)); [A.paste(im, tuple(F[ad][:2])) for ad, im, *_ in L]; return A, F


def sus():
    """Bölge süsleri: manifest.sus.f[ad] = [x, y, en, boy, dayanak x, dayanak y, derinlik (gx + gy; null: yere yatık), çizim ölçeği]"""
    J = json.load(open(os.path.join(K, 'sus.json'), encoding='utf-8')); mp = os.path.join(KOK, 'client', 'assets', 'manifest.json'); L, KR = [], {}; KU = {}
    for ad in J: y, x = np.where(np.asarray(Image.open(os.path.join(K, ad + '.png')).convert('RGBA'))[..., 3] > 3); KU[ad] = (x.min() // 2 * 2, y.min() // 2 * 2, x.max() + 1, y.max() + 1)
    DG = [KU[a] for a in KU if a.startswith('degirmen')]          # değirmenin kareleri eş boyda: istemci yalnız kareyi değiştirir
    if DG: q = (*np.min(DG, 0)[:2], *np.max(DG, 0)[2:]); KU.update({a: q for a in KU if a.startswith('degirmen')})
    for ad, i in J.items():
        im = Image.open(os.path.join(K, ad + '.png')).convert('RGBA'); q = kar(ad, i.get('d', 0) is None, i); x0, y0, x1, y1 = (int(v) for v in KU[ad])
        # atlas 2048×2048'e sığsın diye küçültülür (haritanın kendisi 1 kattır); resmin boyu yuvarlandığı için ölçek de ondan bulunur
        a = im.crop((x0, y0, x1, y1)); o = (1.3 if ad.startswith('degirmen') else 1.5) / i['k']; b = (max(2, round(a.width * o / 2) * 2), max(2, round(a.height * o / 2) * 2)); ox, oy = b[0] / a.width, b[1] / a.height; al = a.convert('RGBa').resize(b, Image.LANCZOS).convert('RGBA'); q = q.crop((x0 // 2, y0 // 2, (x1 + 1) // 2, (y1 + 1) // 2)).convert('RGBa').resize((b[0] // 2, b[1] // 2), Image.BOX).convert('RGBA')
        L.append((ad.replace('sus_', ''), al, (i['ax'] - x0) * ox, (i['ay'] - y0) * oy)); KR[ad.replace('sus_', '')] = (q, i.get('d', 0.0), round(i['k'] * (ox + oy) / 2, 3))
    A1, F = atlas(L, 2048); A2 = Image.new('RGBA', (A1.width // 2, A1.height // 2)); [A2.paste(q, (F[ad][0] // 2, F[ad][1] // 2)) for ad, (q, _, _) in KR.items()]; print('sus atlası', A1.size, len(L), 'parça')
    A1.save(os.path.join(CIK, 'sus.webp'), quality=88, alpha_quality=92, method=6); A2.save(os.path.join(CIK, 'sus_kar.webp'), quality=82, alpha_quality=86, method=6)
    if not OYUN: return
    M = json.load(open(mp, encoding='utf-8')); M['sprites']['sus'] = {'w': A1.width, 'h': A1.height, 'ax': 0, 'ay': 0, 'k': 2, 'file': 'assets/sprites/sus.webp'}; M['sprites']['sus_kar'] = {'w': A2.width, 'h': A2.height, 'ax': 0, 'ay': 0, 'k': 1, 'file': 'assets/sprites/sus_kar.webp'}
    M['sus'] = {'f': {ad: [round(float(v), 1) for v in F[ad]] + [KR[ad][1], KR[ad][2]] for ad in sorted(F)}}; json.dump(M, open(mp, 'w', encoding='utf-8', newline='\n'), indent=1)


def main():
    if os.path.exists(os.path.join(K, 'sus.json')): return sus()
    J = json.load(open(os.path.join(K, 'kus.json'), encoding='utf-8')); mp = os.path.join(KOK, 'client', 'assets', 'manifest.json'); M = json.load(open(mp, encoding='utf-8')); B = M.setdefault('bina', {}); top = 0; PA, PK, tasi = [], {}, []
    parca = {ad for ad, (i, _) in J.items() if ad[:2] in ('p_', 'y_', 'k_') and not i['ad'].startswith('kurt_')}; eksik = sorted(set((M.get('cevre') or {}).get('f', {})) - parca)
    if OYUN and parca and eksik and 'eksilt' not in sys.argv: raise SystemExit(f'hiçbir şey yazılmadı: çevre atlasının şu parçaları klasörde yok, oyundan silinirdi: {eksik}')
    for ad, (i, nk) in J.items():
        yer = ad.endswith('#yer') or ad.startswith(('y_', 'kamp_yer')); dosya = i['ad']; im = Image.open(os.path.join(K, dosya + '.png')).convert('RGBA')
        if ad[:2] in ('p_', 'y_', 'k_') and not dosya.startswith('kurt_'):          # çevre parçası: kendi dosyası yok, atlasa girer
            x0, y0, x1, y1 = im.getbbox(); x0, y0 = x0 // 2 * 2, y0 // 2 * 2; q = kar(dosya, yer, i); PA.append((ad, im.crop((x0, y0, x1, y1)), i['ax'] - x0, i['ay'] - y0)); PK[ad] = q.crop((x0 // 2, y0 // 2, (x1 + 1) // 2, (y1 + 1) // 2))
            if OYUN: continue
        kes = None
        if yer:          # zeminin çevresindeki boşluk (gölge payı) atılır: ekran kartında bir küçük 2'nin kuvvetine sığar
            x0, y0, x1, y1 = im.getbbox(); x0, y0, x1, y1 = kes = (max(0, x0 // 2 * 2 - 2), max(0, y0 // 2 * 2 - 2), min(im.width // 2 * 2, (x1 + 1) // 2 * 2 + 2), min(im.height // 2 * 2, (y1 + 1) // 2 * 2 + 2)); im = im.crop(kes); tam, i = i, {**i, 'w': im.width, 'h': im.height, 'ax': round(i['ax'] - x0, 2), 'ay': round(i['ay'] - y0, 2)}
        yol = os.path.join(CIK, dosya + '.webp'); im.save(yol, quality=90, alpha_quality=95, method=6, exact=False); top += os.path.getsize(yol)
        for eski in (dosya + '.png', dosya + '_n.png', dosya + '_n.webp'):
            if OYUN and os.path.exists(os.path.join(CIK, eski)): os.remove(os.path.join(CIK, eski))
        e = {q: i[q] for q in ('w', 'h', 'ax', 'ay', 'k')} | {'file': f'assets/sprites/{dosya}.webp'}
        if os.path.exists(os.path.join(K, dosya + '_beyaz.png')):
            q = kar(dosya, yer, tam if kes else i); q = q.crop([v // 2 for v in kes]) if kes else q; q.save(os.path.join(CIK, dosya + '_kar.webp'), quality=84, alpha_quality=88, method=6); top += os.path.getsize(os.path.join(CIK, dosya + '_kar.webp')); M['sprites'][dosya + '_kar'] = {'w': q.width, 'h': q.height, 'ax': round(i['ax'] * q.width / i['w'], 2), 'ay': round(i['ay'] * q.height / i['h'], 2), 'k': i['k'] / 2, 'file': f'assets/sprites/{dosya}_kar.webp', 'kar': 1}
        M['sprites'][dosya] = e
        if '_blue' in dosya and not yer:
            q = kirmizi(im); kd = dosya.replace('_blue', '_red'); q.save(os.path.join(CIK, kd + '.webp'), quality=88, method=6); M['sprites'][kd] = {**e, 'file': f'assets/sprites/{kd}.webp'}
            for eski in (kd + '.png', kd + '_n.png', kd + '_n.webp'):
                if OYUN and os.path.exists(os.path.join(CIK, eski)): os.remove(os.path.join(CIK, eski))
        if not yer: B[dosya] = {q: v for q, v in nk.items() if v is not None}
    if PA:
        A1, F = atlas(PA, 2048, True); A2 = Image.new('RGBA', (A1.width // 2, A1.height // 2)); [A2.paste(q, (F[ad][0] // 2, F[ad][1] // 2)) for ad, q in PK.items()]          # kar atlası aynı dizilişin yarı boyu
        for A, ad, ka, kb in ((A1, 'cevre', 90, 95), (A2, 'cevre_kar', 84, 88)): yol = os.path.join(CIK, ad + '.webp'); A.save(yol + '.yeni', 'WEBP', quality=ka, alpha_quality=kb, method=6); tasi.append((yol + '.yeni', yol))
        M['cevre'] = {'file': 'assets/sprites/cevre.webp', 'kar': 'assets/sprites/cevre_kar.webp', 'k': 2, 'f': {ad: [round(v, 1) for v in f] for ad, f in F.items()}}; print('atlas', A1.size, A2.size, len(F), 'kare')
    if not OYUN: json.dump({**{q: M['sprites'][q] for q in M['sprites'] if os.path.exists(os.path.join(CIK, q + '.webp'))}, '#cevre': M.get('cevre'), '#bina': M['bina']}, open(os.path.join(CIK, 'm.json'), 'w'))
    if OYUN:
        with open(mp + '.yeni', 'w', encoding='utf-8', newline='\n') as f: json.dump(M, f, indent=1)
        tasi.append((mp + '.yeni', mp))
    for a, b in tasi: os.replace(a, b)          # atlas ile manifest birlikte değişir
    print('yazildi', len(J), 'resim', round(top / 1e6, 2), 'MB')


if __name__ == '__main__': main()
