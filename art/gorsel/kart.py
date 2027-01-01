"""İnşa kartlarının resimleri: kartta görünen, haritaya konan modelin kendisidir (kamplar 1. seviye).
1) blender -b --factory-startup -P art/gorsel/kart.py -- cikti=<klasör>      2) python art/gorsel/kart.py <klasör>   (kart=camp_knight,...: yalnız o kartlar) → client/assets/cards/*.webp + manifest.cards"""
import os, sys, json
_B = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.dirname(os.path.dirname(_B)); BOY = 460
KAMP, KULE, SUR = ('knight', 'archer', 'mine', 'cook', 'scout', 'lumber', 'outpost'), ('archer', 'fire', 'double', 'catapult'), ('stone', 'wood')


def ciz():
    G = {'__name__': 'kus', '__file__': os.path.join(_B, 'kus.py')}; exec(compile(open(G['__file__'], encoding='utf-8').read(), G['__file__'], 'exec'), G); K = G['AR']['cikti']; os.makedirs(K, exist_ok=True); kale, kamp = G['kale'], G['kamp']; G['setup_scene'](); G['render_profile']('world'); G['Q'].pencere_isigi(24.0)
    sec = G['AR'].get('kart'); sec = sec and sec.split(',')
    def resim(ad, kur):
        if sec and ad not in sec: return
        col = G['new_coll']('kart_' + ad); Y = kur(col)
        if Y is not None: G['isiklar'](Y, col, G['YON'])
        G['render_view'](os.path.join(K, ad + '.png'), [col], (0.0, 0.0, 0.0), shadow=False, pad=6, fit=BOY); G['drop_coll'](col); print('ÇİZİLDİ', ad, flush=True)
    for t in KAMP:
        def kur(col, t=t): kamp.kur('kamp_yer_1', col, 'mavi', don=G['YON']); return kamp.kur(f'kamp_{t}_1', col, 'mavi', don=G['YON'])
        resim(f'camp_{t}', kur)
    for t in KULE:
        def kur(col, t=t): Y = kale.kur(f'def_{t}', col, 'mavi', don=G['YON'], zemin=True); G['nobetciler'](f'def_{t}', col, G['YON']); return Y
        resim(f'tower_{t}', kur)
    for m in SUR:
        def kur(col, m=m):
            for y in (-1, 0, 1):
                kale.kur(f'wall_{m}_' + ('ara' if m == 'stone' and y == 0 else 'post'), col, 'mavi', kay=(0, y, 0), tohum=3 + y)
                for k in ('ny', 'py'):
                    if (k == 'py') if y < 0 else (k == 'ny') if y > 0 else True: kale.kur(f'wall_{m}_{k}', col, 'mavi', kay=(0, y, 0), tohum=3 + y)
        resim(f'wall_{m}', kur)


def paketle(K):
    from PIL import Image
    sys.argv = ['', K]; sys.path.insert(0, _B); from kus_paket import kirmizi
    mp = os.path.join(KOK, 'client', 'assets', 'manifest.json'); M = json.load(open(mp, encoding='utf-8')); C = M['cards']; top = 0
    def yaz(im, ad):
        nonlocal top; yol = os.path.join(KOK, 'client', 'assets', 'cards', ad + '.webp'); im.save(yol, quality=90, alpha_quality=95, method=6); top += os.path.getsize(yol); C[ad] = {'file': f'assets/cards/{ad}.webp', 'w': im.width, 'h': im.height}
    for ad in [f'camp_{t}' for t in KAMP] + [f'tower_{t}' for t in KULE]:
        if not os.path.exists(os.path.join(K, ad + '.png')): continue          # süzülmüş çizim: öteki kartlar olduğu gibi kalır
        im = Image.open(os.path.join(K, ad + '.png')).convert('RGBA'); im = im.crop(im.getbbox()); yaz(im, ad + '_blue'); yaz(kirmizi(im), ad + '_red')
    for m in SUR:
        if not os.path.exists(os.path.join(K, f'wall_{m}.png')): continue
        im = Image.open(os.path.join(K, f'wall_{m}.png')).convert('RGBA'); yaz(im.crop(im.getbbox()), f'wall_{m}')
    json.dump(M, open(mp, 'w', encoding='utf-8', newline='\n'), indent=1); print('kart', len(C), round(top / 1e6, 2), 'MB')


if __name__ == '__main__':
    try: import bpy; ciz()
    except ModuleNotFoundError: paketle(sys.argv[1])
