"""Otomatik kapıların karelerini oyuna yazar (Blender dışı, Pillow): kus.py kapi=… çıktısı → client/assets/sprites/b_*_kapi_*.webp + manifest.json
    python art/gorsel/kapi_paket.py <klasör> [oyun]     ('oyun' yoksa yalnız <klasör>/paket altına yazar)
Her kapı dört levhadır, hepsinde kareler aynı dizilişte (SUTUN sütun, 0 kapalı … son açık): gündüz resmi, kar örtüsü (yarı boy, kar.js dokuya karar),
_isik (gece: yalnız meşaleler) ve _safak (alçak güneş). Son ikisi gündüz resminin üstüne eklenen ışıktır; yarı boydur, karanlık yeri saydamdır."""
import glob, json, os, sys
import numpy as np
from PIL import Image
import kus_paket as P
K, OYUN = P.K, P.OYUN; SUTUN = 4; CIK = os.path.join(P.KOK, 'client', 'assets', 'sprites') if OYUN else os.path.join(K, 'paket'); os.makedirs(CIK, exist_ok=True)
_g = {}
def gurultu(h, w, olc, tohum, ham=P.gurultu): return _g.setdefault((h, w, olc), ham(h, w, olc, 7))      # kar her karede aynı yerde durur
P.gurultu = gurultu


def levha(L, w, h):
    n = -(-len(L) // SUTUN); A = Image.new('RGBA', (w * SUTUN, h * n)); [A.paste(im, ((i % SUTUN) * w, (i // SUTUN) * h)) for i, im in enumerate(L)]; return A


def isik(yol, kutu):
    """Siyah üstündeki ışık → saydam zeminde ışık (ekleme karışımı), yarı boy"""
    a = np.asarray(Image.open(yol).convert('RGBA').crop(kutu), np.float32) / 255; c = a[..., :3] * a[..., 3:]; h, w = c.shape[0] // 2, c.shape[1] // 2; c = c.reshape(h, 2, w, 2, 3).mean((1, 3)); m = c.max(-1); m = np.where(m < .012, 0, m)
    return Image.fromarray((np.dstack([np.where(m[..., None] > 0, c / np.maximum(m[..., None], 1e-4), 0), m]).clip(0, 1) * 255).round().astype(np.uint8), 'RGBA')


def main():
    mp = os.path.join(P.KOK, 'client', 'assets', 'manifest.json'); M = json.load(open(mp, encoding='utf-8')); top = 0; Y = {}
    for j in sorted(glob.glob(os.path.join(K, 'b_*_kapi_g?.json'))):
        ad = os.path.basename(j)[:-5]; i = json.load(open(j, encoding='utf-8')); n = len(glob.glob(os.path.join(K, ad + '_[0-9].png'))); B = [Image.open(os.path.join(K, f'{ad}_{q}.png')).convert('RGBA') for q in range(n)]
        # bütün karelerin ortak dolu alanı; 4'ün katı ki yarı boy levhalar tam otursun, çevrede 8 px pay (küçük basamakta komşu kare sızmaz)
        q = [Image.fromarray(((np.asarray(b)[..., 3] > 5) * 255).astype(np.uint8)).getbbox() for b in B]; W, H = B[0].size; x0, y0, x1, y1 = min(b[0] for b in q) - 8, min(b[1] for b in q) - 8, max(b[2] for b in q) + 8, max(b[3] for b in q) + 8; x0, y0 = max(0, x0 // 4 * 4), max(0, y0 // 4 * 4); w, h = min(W, x1) - x0, min(H, y1) - y0; w, h = -(-w // 4) * 4, -(-h // 4) * 4; kutu = (x0, y0, x0 + w, y0 + h)
        ks = [P.kar(f'{ad}_{q}', False, i) for q in range(n)]; ks = [k.resize((-(-W // 2), -(-H // 2))).crop((x0 // 2, y0 // 2, (x0 + w) // 2, (y0 + h) // 2)) for k in ks]
        T = {'': levha([b.crop(kutu) for b in B], w, h), '_kar': levha(ks, w // 2, h // 2), **{e: levha([isik(os.path.join(K, f'{ad}_{q}{e}.png'), kutu) for q in range(n)], w // 2, h // 2) for e in ('_isik', '_safak')}}
        for e, im in T.items():
            s = 1 if not e else .5; yol = os.path.join(CIK, ad + e + '.webp'); im.save(yol, quality=90 if not e else 84, alpha_quality=95 if not e else 88, method=6, exact=False); top += os.path.getsize(yol)
            Y[ad + e] = {'w': round(w * s), 'h': round(h * s), 'ax': round((i['ax'] - x0) * s, 2), 'ay': round((i['ay'] - y0) * s, 2), 'k': i['k'] * s, 'file': f'assets/sprites/{ad}{e}.webp', **({'kar': 1} if e == '_kar' else {}), 'kare': n, 'sutun': SUTUN}
        M['bina'][ad] = i['nokta']; print(ad, n, 'kare', T[''].size, {e or 'gündüz': os.path.getsize(os.path.join(CIK, ad + e + '.webp')) // 1024 for e in T}, 'KB')
    M['sprites'].update(Y)
    if OYUN: json.dump(M, open(mp, 'w', encoding='utf-8', newline='\n'), indent=1)
    print('yazıldı', len(Y), 'levha', round(top / 1e6, 2), 'MB')


if __name__ == '__main__': main()
