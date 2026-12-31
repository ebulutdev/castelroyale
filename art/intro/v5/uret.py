# Açılış filmi v5 — tamamını üretir; yarıda kalırsa kaldığı yerden sürer. Ekran kartı işleri kilitle ve en çok 3 dakikalık parçalarla koşar.
#   python art/intro/v5/uret.py [sahne] [ciz] [kahraman] [film] [sikistir] [gorsel] [olc]     (boşsa hepsi; önce kisiler.py, kale5.py, gok5.py, bez.py, lut.py bir kez koşmuş olmalı)
import os, subprocess, sys, time
BURA = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.abspath(os.path.join(BURA, '..', '..', '..')); GEC = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5').replace('\\', '/')
BL = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'; KILIT = [sys.executable, os.path.join(KOK, 'art', '_tmp', 'canli', 'gpu_kilit.py'), '4']; V, G = os.path.join(KOK, 'client', 'assets', 'video'), os.path.join(KOK, 'client', 'assets', 'ui')
UZUN = {1: 50, 2: 56, 3: 88, 4: 66}; BAS = {1: 0, 2: 50, 3: 106, 4: 194}; ORNEK = {1: 256, 2: 224, 3: 224, 4: 256}; ESIK = {1: .01, 2: .012, 3: .012, 4: .01}; EN = 1920; ANA = f'{GEC}/ana.mkv'


def kos(k, **a): print('>', ' '.join(str(x) for x in k)[-170:], flush=True); return subprocess.run([str(x) for x in k], cwd=KOK, **a)


def sahne():
    ps = [subprocess.Popen([BL, '-b', '-P', f'{BURA}/film5.py', '--', f'--cekim={c}'], cwd=KOK, stdout=subprocess.DEVNULL) for c in UZUN]; [p.wait() for p in ps]


def eksik(c): return [k for k in range(UZUN[c]) if not os.path.exists(f'{GEC}/kare/{BAS[c] + k:04d}.npz')]


def ciz():
    for c in (4, 1, 3, 2):
        while (e := eksik(c)):
            t = time.time(); kos([*KILIT, BL, '-b', f'{GEC}/cekim{c}.blend', '-P', f'{BURA}/ciz5.py', '--', '--surdur', f'--ornek={ORNEK[c]}', f'--esik={ESIK[c]}', f'--en={EN}', '--sure=160'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); y = eksik(c); print(f'[üret] çekim {c}: {len(e) - len(y)} kare, kalan {len(y)}, {time.time() - t:.0f} sn (bekleme dahil)', flush=True)
            if len(y) == len(e): raise SystemExit(f'çekim {c} ilerlemiyor')
            time.sleep(3)          # ötekiler araya girsin


def kahraman():
    y = f'{GEC}/kahraman/0259.npz'
    if not os.path.exists(y): kos([*KILIT, BL, '-b', f'{GEC}/cekim4.blend', '-P', f'{BURA}/ciz5.py', '--', '--liste=65', '--en=2560', '--ornek=400', '--esik=.006', f'--cik={GEC}/kahraman'], stdout=subprocess.DEVNULL)
    kos([*KILIT, sys.executable, f'{BURA}/isle.py', 'resim', y, 'gpu=1', 'gren=0'])


def film(): kos([*KILIT, sys.executable, f'{BURA}/isle.py', 'film', ANA, 'gpu=1'])


def sikistir():
    os.makedirs(V, exist_ok=True); r = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-an', '-movflags', '+faststart']
    kos(['ffmpeg', '-v', 'error', '-y', '-i', ANA, '-c:v', 'libsvtav1', '-preset', '2', '-crf', AV1_CRF, '-pix_fmt', 'yuv420p10le', '-g', '240', '-svtav1-params', 'tune=0:film-grain=6:film-grain-denoise=0:enable-overlays=1:scd=1:enable-variance-boost=1', *r, f'{GEC}/acilis.av1.mp4'])
    kos(['ffmpeg', '-v', 'error', '-y', '-i', ANA, '-vf', 'scale=in_range=tv:out_range=tv:sws_dither=ed,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', H264_CRF, '-profile:v', 'high', '-level', '4.1', '-tune', 'film', '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=0,0:keyint=240', *r, f'{GEC}/acilis.h264.mp4'])
    import shutil
    for a, s in (('acilis.av1.mp4', 3.5), ('acilis.h264.mp4', 5.9)):
        b = os.path.getsize(f'{GEC}/{a}') / 1e6; print(f'[sıkıştır] {a} {b:.2f} MB (sınır {s})', flush=True)
        if b <= s: shutil.copyfile(f'{GEC}/{a}', f'{V}/{a}.y'); os.replace(f'{V}/{a}.y', f'{V}/{a}')
        else: print('[sıkıştır] sınır aşıldı, yazılmadı')


AV1_CRF, H264_CRF = os.environ.get('AV1_CRF', '41'), os.environ.get('H264_CRF', '25.4')


def webp(im, yol, sinir, en=None):
    from PIL import Image
    im = im if en is None else im.resize((en, en * 9 // 16), Image.LANCZOS)
    for q in range(92, 30, -2):
        im.save(yol + '.y', 'WEBP', quality=q, method=6)
        if os.path.getsize(yol + '.y') <= sinir * 1000: break
    os.replace(yol + '.y', yol); print(f'[webp] {os.path.basename(yol)} {im.size} q{q} {os.path.getsize(yol) / 1000:.0f} KB', flush=True)


def gorsel():
    from PIL import Image
    h = Image.open(f'{GEC}/kahraman/0259.png').convert('RGB'); webp(h, f'{G}/giris_kahraman.webp', 450); webp(h, f'{G}/giris_kahraman_kucuk.webp', 130, 1280); p = f'{GEC}/ilk.png'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', ANA, '-frames:v', '1', p], check=True); webp(Image.open(p).convert('RGB'), f'{V}/acilis_ilk.webp', 60)


def olc():
    """SSIM/VMAF ve son kare ile kahraman görselin farkı, kayması"""
    import numpy as np, cv2
    for a in ('acilis.av1.mp4', 'acilis.h264.mp4'):
        r = subprocess.run(['ffmpeg', '-hide_banner', '-i', f'{V}/{a}', '-i', ANA, '-lavfi', '[0:v]format=yuv420p10le,setpts=N/24/TB,split[a][b];[1:v]format=yuv420p10le,setpts=N/24/TB,split[c][d];[a][c]ssim;[b][d]libvmaf=n_threads=12', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf8', errors='ignore').stderr; print('[ölç]', a, [s.split('] ')[-1].strip()[:90] for s in r.splitlines() if 'All:' in s or 'VMAF score' in s], flush=True)
        p = f'{GEC}/son_{a[7:10]}.png'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-sseof', '-0.2', '-i', f'{V}/{a}', '-update', '1', p], check=True); x = cv2.imread(p).astype(np.float32); y = cv2.resize(cv2.imread(f'{G}/giris_kahraman.webp'), (x.shape[1], x.shape[0]), interpolation=cv2.INTER_AREA).astype(np.float32); g = [cv2.cvtColor(q, cv2.COLOR_BGR2GRAY) for q in (x, y)]; k, c = cv2.phaseCorrelate(*g, cv2.createHanningWindow(g[0].shape[::-1], cv2.CV_32F)); f = np.abs(x - y); print(f'[ölç] son kare × kahraman görsel: kayma {k[0]:.3f}, {k[1]:.3f} piksel · ortalama fark {f.mean():.2f}/255 · yüzde 99 {np.percentile(f, 99):.1f} · parlaklık farkı {(x - y).mean():+.2f}', flush=True)


if __name__ == '__main__':
    IS = dict(sahne=sahne, ciz=ciz, kahraman=kahraman, film=film, sikistir=sikistir, gorsel=gorsel, olc=olc)
    for a in sys.argv[1:] or IS: IS[a]()
