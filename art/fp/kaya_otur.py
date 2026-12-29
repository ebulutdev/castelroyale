"""Komutan gözünde kayalar zemine oturur: sivri tepeye şapka gibi konmuş ya da yamaçtan sarkmış kaya, eteği toprağa girene dek
aşağı uzar (dağ kütlesi) ya da iner (taş, kütük). Kuşbakışındaki dış çizgisi değişmez. Yerler harita paketindedir (meta: kaya);
görüntü (kayalar.js) ve çarpışma (motion_data.js) aynı satırları okur. İkinci kez koşunca bir şey değişmez.
Koşturma: python art/fp/kaya_otur.py [harita…]   (art/fp/export_map.py sonunda kendisi çağırır)"""
import json, math, os, struct, sys
import numpy as np

FP = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'client', 'assets', 'fp')
PAY = 0.08          # m: eteğin toprağa en az gömülmesi


def ac(yol):
    b = open(yol, 'rb').read(); n = struct.unpack('<I', b[4:8])[0]
    return json.loads(b[8:8 + n]), b[8 + n:]


def otur(kaya, parca, yer):
    """kaya satırları [ad, x, z, y, dönüş, sx, sy, sz, ton] → (yeni satırlar, oynayan kaya sayısı)"""
    out, n = [], 0
    for r in kaya:
        ad, x, z, y, don, sx, sy, sz, *ton = r; p = parca.get(ad)
        if p:
            R = p['r'] * max(sx, sz) * .6; h = sorted([yer(x, z)] + [yer(x + math.cos(a) * R, z + math.sin(a) * R) for a in np.arange(12) * math.tau / 12])
            dag = ad.startswith('dag'); alt = y + max(p['low'] * sy, -.4); dik = h[-1] - h[0] > .7; dus = alt - ((h[0] if dag or dik else h[3]) - PAY)
            if dus > .02:
                n += 1; ust = y + p['top'] * sy
                if dag:      # tepe biraz iner, etek toprağa kadar uzar
                    ust -= .30 * dus; k = min(1.9 * sy, (ust - (alt - dus)) / (p['top'] - p['low'])); sy, y = max(sy, k), alt - dus - max(p['low'] * max(sy, k), -.4)
                else:
                    y -= dus
        out.append([ad, x, z, round(y, 2), don, sx, round(sy, 2), sz, *ton])
    return out, n


def isle(harita, klasor=FP):
    yol = os.path.join(klasor, f'map_{harita}.kfp'); M, veri = ac(yol); parca = ac(os.path.join(FP, 'doga_set.kfp'))[0]['parts']
    c, r = M['cols'], M['rows']; t, of, n = M['arrays']['height']; H = np.frombuffer(veri, '<i2', n, of).reshape(r, c) / M['hScale']

    def yer(x, z):
        u = min(c - 1.001, max(0, (x - M['x0']) / (M['x1'] - M['x0']) * (c - 1))); v = min(r - 1.001, max(0, (z - M['z0']) / (M['z1'] - M['z0']) * (r - 1)))
        i, j = int(u), int(v); a, b = u - i, v - j
        return float((H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b)

    M['kaya'], n = otur(M['kaya'], parca, yer)
    j = json.dumps(M, separators=(',', ':')).encode(); j += b' ' * (-(8 + len(j)) % 4)
    open(yol, 'wb').write(b'KFP1' + struct.pack('<I', len(j)) + j + veri); print(f'[fp] {harita}: {n}/{len(M["kaya"])} kaya zemine oturtuldu')


if __name__ == '__main__':
    for h in sys.argv[1:] or ('m2', 'm3', 'm6', 'm8'):
        isle(h)
