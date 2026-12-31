# Giriş ekranının canlı atlısı: bekleyis.blend'in 192 karesi (yalnız atlının penceresi) kahraman karesinin üstüne konur, son işlemden geçer, döngü videosu olur.
#   film5.py --cekim=4 --bekleyis → bekleyis.blend · ciz5.py --liste=0 --keskin --en=2560 --ornek=400 --esik=.006 --cik=bek_tam (tam kare)
#   ciz5.py --kare=0-191 --keskin --en=2560 --ornek=144 --esik=.012 --pencere=.60,.885,.06,1 --cik=bek_k (atlı)
#   python art/_tmp/canli/gpu_kilit.py 4 python art/intro/v5/dongu.py islet     → dongu.mkv, bek_tam/kahraman.png        (ekran kartı)
#   python art/intro/v5/dongu.py sikistir                                        → client/assets/video/giris_dongu.*.mp4, client/assets/ui/giris_kahraman*.webp
import os, subprocess, sys, time
import numpy as np, torch
import isle as I
GEC = I.GEC; N = 192; ANA = os.path.join(GEC, 'dongu.mkv'); KOK = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
PEN = (.60, .885, .06, 1.0)          # ciz5.py --pencere


def islet():
    I.D = 'cuda'; t0 = time.time(); ic = lambda k: np.load(os.path.join(GEC, 'bek_k', f'{I.BAS[4] + k:04d}.npz')); d = dict(np.load(os.path.join(GEC, 'bek_tam', f'{I.BAS[4]:04d}.npz'))); H, W = d['z'].shape; e = 6
    x0, x1, y0, y1 = int(PEN[0] * W) + e, int(PEN[1] * W) - e, int((1 - PEN[3]) * H), int((1 - PEN[2]) * H) - e; S = (slice(y0, y1), slice(x0, x1)); tam = I.T(d['g'][S]); ton = lambda g: torch.log2(g.clamp(min=0).mean(-1, keepdim=True) + .02)
    # oynayan yer: turun herhangi bir karesinde rengi belirgin değişen nokta. Dışı bütün karelerde kahraman karesinin kendisidir: ot ve gök kıpırdamaz
    m = torch.zeros((y1 - y0, x1 - x0, 1), device=I.D); ref = I.bulanik(ton(tam), 2.0)
    for k in range(0, N, 3): m = torch.maximum(m, (I.bulanik(ton(I.T(ic(k)['g'][S])), 2.0) - ref).abs())
    m = (m > .16).float(); m = (I.bulanik(m, 5.) > .10).float(); m = I.bulanik(m, 7.).clamp(0, 1); m = ((m - .25) / .6).clamp(0, 1); print('[döngü] oynayan yer %', round(float(m.mean()) * 100), flush=True)
    kn = torch.ones_like(m); q = 24; r = torch.linspace(0, 1, q, device=I.D)[:, None]; kn[:, :q] *= r.T[..., None]; kn[:, -q:] *= r.flip(0).T[..., None]; kn[-q:] *= r.flip(0)[..., None]; m = m * kn
    import cv2; y = I.kare(d, I.TOPLAM - 1, False); cv2.imwrite(os.path.join(GEC, 'bek_tam', 'kahraman.png'), (y.cpu().numpy()[..., ::-1] * 255 + .5).astype(np.uint8))
    P = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p10le', '-c:v', 'ffv1', '-level', '3', ANA], stdin=subprocess.PIPE)
    for k in range(N):
        c = ic(k); g, z = d['g'].copy(), d['z'].copy(); g[S] = (tam * (1 - m) + I.T(c['g'][S]) * m).cpu().numpy(); u = m[..., 0].cpu().numpy() > .5; z[S] = np.where(u, c['z'][S], z[S])
        y = I.kare(dict(d, g=g, z=z), I.TOPLAM - 1, False); P.stdin.write((y * 65535 + .5).clamp(0, 65535).cpu().numpy().astype('<u2').tobytes())
    P.stdin.close(); P.wait(); print('[döngü]', N, 'kare', round(time.time() - t0), 'sn', flush=True)


def sikistir():
    import uret as U
    from PIL import Image
    r = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-an', '-movflags', '+faststart']; V, G = os.path.join(KOK, 'client', 'assets', 'video'), os.path.join(KOK, 'client', 'assets', 'ui')
    A = [('giris_dongu.av1.mp4', ['-c:v', 'libsvtav1', '-preset', '3', '-crf', os.environ.get('AV1_CRF', '36'), '-pix_fmt', 'yuv420p10le', '-g', '240', '-svtav1-params', 'tune=0']), ('giris_dongu.h264.mp4', ['-vf', 'scale=1920:-2:flags=lanczos:in_range=tv:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', os.environ.get('H264_CRF', '24'), '-profile:v', 'high', '-level', '4.1', '-g', '240'])]
    ps = [subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-i', ANA, *k, *r, os.path.join(GEC, a)]) for a, k in A]; [p.wait() for p in ps]
    for a, _ in A: b = os.path.join(GEC, a); print('[döngü]', a, round(os.path.getsize(b) / 1e6, 2), 'MB', flush=True); os.replace(b, os.path.join(V, a))
    h = Image.open(os.path.join(GEC, 'bek_tam', 'kahraman.png')).convert('RGB'); U.webp(h, f'{G}/giris_kahraman.webp', 450); U.webp(h, f'{G}/giris_kahraman_kucuk.webp', 130, 1280)


if __name__ == '__main__': {'islet': islet, 'sikistir': sikistir}[sys.argv[1]]()
