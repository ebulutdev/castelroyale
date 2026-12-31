# Piyade paketinin yalnız hareketlerini yeniler (ağ ve doku aynı kalır): art/gorsel/klipler.py değişince birkaç saniyede oturur.
#   blender -b --factory-startup -P art/fp/klip_yenile.py -- tur=soldier [kaynak=klasör] [cikti=klasör]
import os, sys, time
BURA = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(BURA), 'gorsel'))
import numpy as np
import pisir as PS
A = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:]); FP = os.path.join(os.path.dirname(os.path.dirname(BURA)), 'client', 'assets', 'fp'); t0 = time.time()
KAYNAK = open(os.path.join(BURA, 'export_infantry.py'), encoding='utf-8').read(); BAS = KAYNAK[KAYNAK.index('# ================================================================ klipler'):KAYNAK.index('def paket_yaz')]


def yenile(tur, kaynak, cikti):
    import asker as K, piyade as PY, klipler as KL, binek as BNK, klip_at as KA, at as AT, kurt as KU
    KURT, BIN = tur.startswith('wolf'), tur in ('knight', 'commander'); m, al = PS.Paket.oku(os.path.join(kaynak, f'unit_{tur}.kfp')); u = m['units'][tur]; KEMIK = u['bones']; OLCEK = {'wolf': .72, 'wolf_alpha': .93}[tur] if KURT else 1 / 1.75 * {'paladin': 1.06, 'commander': 1.14}.get(tur, 1); on = f'{tur}.hi.'
    P = PS.blend(al(on + 'pos').reshape(-1, 3) / 32767 * u['hi']['ext']) / OLCEK
    ns = dict(np=np, K=K, KL=KL, KA=KA, KU=KU, BNK=BNK, AD=K.AD, NO=K.NO, EK=K.EK, TUR=tur, KURT=KURT, BIN=BIN, KEMIK=KEMIK, NK={k: i for i, k in enumerate(KEMIK)}, OLCEK=OLCEK, YER=(P, al(on + 'bnd').reshape(-1, 4).astype(int), al(on + 'wgt').reshape(-1, 4) / 255.0))
    exec(compile(BAS, 'export_infantry.py', 'exec'), ns); an, bilgi = ns['klipler'](); eski = u['clips']; pk = PS.Paket(); pk.meta = {k: v for k, v in m.items() if k != 'arrays'}; u.update(clips=bilgi, frames=len(an)); u['speed'], es = ns['hizlar'](bilgi); u.update(es)
    fark = {k: [eski[k]['n'], bilgi[k]['n']] for k in eski if k in bilgi and (eski[k]['n'] != bilgi[k]['n'] or eski[k]['dur'] != bilgi[k]['dur'] or eski[k].get('hit') != bilgi[k].get('hit'))}
    for ad in m['arrays']: pk.koy(ad, an if ad == f'{tur}.anim' else al(ad))
    y = os.path.join(cikti, f'unit_{tur}.kfp'); pk.yaz(y); print('KLIP', tur, len(an), 'kare', list(bilgi), 'süresi değişen', fark, 'silinen', [k for k in eski if k not in bilgi], f'{os.path.getsize(y) / 1e6:.2f} MB', f'{time.time() - t0:.0f} sn', flush=True)


if __name__ == '__main__' or 'tur' in A:
    for t in A['tur'].split(','): yenile(t, A.get('kaynak', FP), A.get('cikti', FP))
    print('BITTI')
