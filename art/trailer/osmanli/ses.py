# Ses kurgusu: şarkı (konuşmada yavaşça kısılır, 12.00'den sonra yükselir, 13.00'te drop) + Türkçe diyalog + oyunun kendi efektleri + kös
#   python ses.py şarkı.mp3 diyalog.wav çıktı.wav
import os, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfilt
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman as Z
SR = 48000
N = int(round(Z.N / Z.FPS * SR))
R = np.random.default_rng(1396)
fr = lambda s: int(round(s * SR))
SFX = os.path.join(D, '..', '..', '..', 'client', 'assets', 'audio', 'sfx')
AMB = os.path.join(SFX, '..')
db = lambda x: 10 ** (x / 20)
t = np.arange(N) / SR
ss = lambda a, b, x: (lambda q: q * q * (3 - 2 * q))(np.clip((x - a) / (b - a), 0, 1))


def load(path, t0=0., dur=None, ch=2):
    a = ['ffmpeg', '-v', 'error', '-ss', f'{t0:.4f}'] + (['-t', f'{dur:.3f}'] if dur else [])
    raw = subprocess.run(a + ['-i', path, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, ch).astype(float)
    assert len(x), path
    return x


def filt(x, lo=None, hi=None, o=2):
    if lo and hi:
        return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)
    return sosfilt(butter(o, lo or hi, 'high' if lo else 'low', fs=SR, output='sos'), x, axis=0)


def env(n, a, d):
    q = np.arange(n) / SR
    return np.minimum(q / max(a, 1e-4), 1) * np.exp(-q / d)


nz = lambda n: R.standard_normal(n)


class Bus:
    def __init__(s):
        s.x = np.zeros((N, 2))

    def put(s, y, at, g=0., pan=0.):
        y = np.asarray(y, float)
        if y.ndim == 1:
            y = y[:, None] * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414
        a = fr(at)
        if a < 0:
            y, a = y[-a:], 0
        y = y[:max(0, N - a)]
        s.x[a:a + len(y)] += y * db(g)


def norm(y, hedef=-14.):
    """etkin kısmın RMS düzeyini eşitle: efektler birbirine göre öngörülebilir olsun"""
    e = np.abs(y).max(axis=-1) if y.ndim == 2 else np.abs(y)
    m = e > e.max() * .08
    return y * db(hedef) / (np.sqrt(np.mean(y[m] ** 2)) + 1e-9)


oyun = lambda ad, h=-14.: norm(load(os.path.join(SFX, ad + '.mp3')), h)


# ---------------------------------------------------------------- sentez
def oda(y, sn=1.1, isl=.22, hi=3800):
    n = fr(sn)
    q = np.arange(n) / SR
    h = np.stack([filt(nz(n), 120, hi) * np.exp(-q * 6.9 / sn) for _ in range(2)], -1)
    h /= np.sqrt((h ** 2).sum(0)).max()
    y2 = y if y.ndim == 2 else np.stack([y, y], -1)
    w = np.stack([fftconvolve(y2[:, c], h[:, c]) for c in (0, 1)], -1)
    w[:len(y2)] += y2 / isl
    return w * isl


def kos(f=54., d=.62):
    """mehter kösü: gergin deri zarının gerçek mod oranları + tokmak teması"""
    n = fr(2.2)
    q = np.arange(n) / SR
    duş = 1 + .85 * np.exp(-q / .035)
    y = sum(a * np.sin(2 * np.pi * np.cumsum(f * k * duş) / SR + ph) * np.exp(-q / (d * kk)) for k, a, kk, ph in
            ((1, 1., 1, 0), (1.59, .55, .62, .4), (2.14, .42, .45, 1.1), (2.30, .30, .40, 2.), (2.92, .22, .30, .7), (3.60, .14, .22, 1.9)))
    y = y * np.minimum(q / .0012, 1) + filt(nz(n), 160, 1500) * env(n, .0008, .030) * 1.1 + filt(nz(n), 1500, 6500) * env(n, .0005, .010) * .5
    return oda(np.tanh(y * 1.5) * .7, 1.5, .30)


def ucus(sn, lo, hi, tepe=.5, k=2.):
    n = fr(sn)
    u = np.arange(n) / n
    e = np.where(u < tepe, (u / tepe) ** k, ((1 - u) / (1 - tepe)) ** k)
    y = np.stack([(filt(nz(n), lo, lo * 2.4) * (1 - .6 * e) + filt(nz(n), hi, min(hi * 2.2, 20000)) * e) * e for _ in (0, 1)], -1)
    return y / (np.abs(y).max() + 1e-9)


def yukselen(sn, f0=140, f1=2600):
    n = fr(sn)
    u = np.arange(n) / n
    ton = sum(np.sin(2 * np.pi * np.cumsum(f0 * k * (f1 / f0) ** (u ** 1.3)) / SR) * a for k, a in ((1, .5), (1.5, .3), (2.01, .2)))
    y = np.stack([filt(nz(n), 400, 9000) * .5 + ton * .28 for _ in (0, 1)], -1) * (u ** 2.4)[:, None]
    return y / np.abs(y).max()


def dalgalanan_sancak(sn, hiz=5.2):
    """rüzgârda ipek sancak: düzensiz şaklamalar"""
    n = fr(sn)
    y = np.zeros(n)
    q = 0.
    while q < sn:
        m = fr(.16)
        a = fr(q)
        s_ = filt(nz(m), 180, 2600) * env(m, .012, .030) * R.uniform(.35, 1)
        y[a:a + m] += s_[:max(0, n - a)]
        q += R.uniform(.55, 1.5) / hiz
    return y / (np.abs(y).max() + 1e-9)


def nal(agir=1.):
    n = fr(.16)
    q = np.arange(n) / SR
    return filt(nz(n), 90, 800) * env(n, .001, .024) * 1.5 + np.sin(2 * np.pi * 68 / agir * q) * env(n, .001, .040) * agir


def dortnal(sn, at=26, adim=.46, agir=1.):
    """kalabalık süvari: her at 4 vuruşlu dörtnal, hafif tempo farkı"""
    n = fr(sn)
    y = np.zeros((n + fr(.3), 2))
    for i in range(at):
        p, q, g = R.uniform(-.9, .9), R.uniform(0, adim), R.uniform(.25, 1) ** 1.5
        w = np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)])
        ad = adim * R.uniform(.93, 1.08)
        while q < sn:
            for o_, k in ((0, .7), (.11, .9), (.20, 1.), (.31, .75)):
                a = fr(q + o_ * ad / .46 + R.uniform(0, .012))
                if a < n:
                    h = nal(agir)
                    y[a:a + len(h)] += (h * g * k)[:, None] * w
            q += ad
    return y / (np.abs(y).max() + 1e-9)


def kalabalik(sn, lo=180, hi=900, konus=3.2):
    """uzaktaki ordunun uğultusu"""
    n = fr(sn)
    y = np.zeros((n, 2))
    for f in np.geomspace(lo, hi, 9):
        for c in (0, 1):
            m = uniform_filter1d(np.abs(filt(nz(n), None, konus)), fr(.05))
            y[:, c] += filt(nz(n), f * .86, f * 1.16) * m / (m.max() + 1e-9)
    return y / np.abs(y).max()


def cinla(f0, sn=2.2):
    n = fr(sn)
    q = np.arange(n) / SR
    y = sum(a * np.sin(2 * np.pi * f0 * k * q * (1 + 1e-4 * i)) * np.exp(-q / (sn / (1.5 + k))) for i, (k, a) in enumerate(((1, 1), (1.503, .5), (2.32, .6), (2.89, .4), (4.13, .35), (5.4, .2))))
    return oda(y / np.abs(y).max() * np.minimum(q / .004, 1), 1.6, .4)


def muzik(yol):
    m = load(yol, 0, Z.N / Z.FPS + .5)
    m = np.r_[np.zeros((fr(Z.SARKI_GECIKME), 2)), m][:N]
    # telefon hoparlörü 50 Hz çalamaz: drop'un basına üst armonikler ekle
    bas = filt(m, None, 150, 4)
    har = filt(np.tanh(bas * 3.2), 170, 1700, 2)
    dr = ss(12.90, 12.97, t)[:, None]
    m = m - .42 * filt(m, None, 58, 2) * dr + har * .62 * dr
    # konuşma: şarkı yavaş yavaş uzaklaşır (alçak geçiren + kısma), 12.00'den sonra geri gelir
    k = ss(.9, 2.5, t) * (1 - ss(11.95, 12.90, t))
    uz = filt(m, None, 1500, 2)
    m = m * (1 - .72 * k)[:, None] + uz * (.72 * k)[:, None]
    g = np.interp(t, [0, .6, 2.4, 6.2, 11.8, 12.35, 12.86, 12.93, 12.97, 13.0, 37.9, 38.75, 39.0],
                  [4.5, 4.0, -8.5, -11., -11., -3., 5., 3., -9., -5.2, -5.2, -12., -40.])
    return m * db(g)[:, None]


def main(sarki, diyalog, cikti):
    mus = muzik(sarki)
    v = load(diyalog)[:N]
    v = np.r_[v, np.zeros((N - len(v), 2))]
    v = v + .45 * filt(v, 2300, 5600)                                                # konuşma netliği (telefon hoparlörü)
    b = Bus()
    S = Z.sn
    # 1. açılış: bulutların içinden dalış
    b.put(ucus(1.75, 220, 2600, .74, 2.2), -.05, -9)
    b.put(kos(46, .7), S('tepe') - .02, -9)
    # ova: rüzgâr, sancaklar, uzaktaki ordular
    ru = norm(load(os.path.join(AMB, 'amb_wind_warm.ogg'), 1., 12.6), -20)
    ru *= (ss(0, .9, np.arange(len(ru)) / SR) * (1 - ss(10.8, 12., np.arange(len(ru)) / SR)))[:, None]
    b.put(ru, 1.0, -9)
    b.put(dalgalanan_sancak(3.6), 1.3, -27, -.4)
    b.put(dalgalanan_sancak(1.7), S('pprofil'), -26, .5)
    b.put(dalgalanan_sancak(2.4), S('pon'), -27, -.5)
    kl = kalabalik(10.8)
    kl *= np.interp(np.arange(len(kl)) / SR + 1.3, [1.3, 2.2, 6.0, 6.25, 6.5, 7.7, 8.1, 11.5, 12.1], [0, .5, .35, .8, .24, .24, .28, .35, 0])[:, None]
    b.put(kl, 1.3, -23)
    b.put(filt(oyun('horn_0'), None, 900), S('haclipan') - .20, -26, .35)          # uzaktan haçlı borusu
    b.put(ucus(.5, 300, 1800, .6), S('haclipan') - .3, -24)
    b.put(filt(dortnal(1.9, 14, .62, 1.2), None, 700), S("haclipan") - .05, -30)
    # 2. konuşma biter, gerilim kurulur
    b.put(yukselen(1.02), 11.93, -11)
    b.put(ucus(.62, 160, 900, .92, 3), 12.32, -13)
    # 3. DROP: kös
    b.put(kos(50, .85), 13.0, 1.5)
    b.put(oyun('crumble_0', -20), 13.02, -10)
    b.put(kos(58, .55), 13.42, -3)
    b.put(ucus(.5, 300, 3200, .8), Z.sn('masa') - .38, -12)
    # 4. sefer masası
    b.put(kos(48, .6), S('masa'), -7)
    for q, g in ((14.66, -12), (15.50, -11), (16.33, -13)):
        b.put(oyun('click_1', -16), q, g, R.uniform(-.4, .4))
        b.put(filt(nz(fr(.32)), 500, 3000) * env(fr(.32), .06, .09), q - .24, -30)
    b.put(ucus(.7, 260, 3000, .85), S('kazik') - .60, -10)
    # 5. kazıklar ve yaylım
    b.put(kos(52, .5), S('kazik'), -8)
    b.put(ucus(1.5, 180, 1500, .55, 1.4), S('kazik'), -14)
    b.put(oyun('order_0', -18), S('kazik') + .55, -9, -.2)
    for i in range(3):
        b.put(oyun(f'volley_{i}', -14), S('yaylim') + .02 + .17 * i, -6 - 2 * i, (-.5, .4, 0)[i])
    for i in range(9):
        b.put(oyun(f'bow_{i % 3}', -16), S('yaylim') + R.uniform(0, .5), -12, R.uniform(-.9, .9))
        b.put(ucus(R.uniform(.5, .9), 1300, 4200, .6), S('yaylim') + R.uniform(.05, .5), -22)
    # 6. haçlılar: siperlik iner, atlar
    b.put(oyun('shield_1', -14), S('vizor') + .12, -5)
    b.put(cinla(1240, 1.1), S('vizor') + .12, -21)
    b.put(kos(46, .6), S('hacliyak'), -8)
    b.put(oyun('horn_0', -16), S('hacliyak') + .02, -7, .2)
    b.put(filt(dortnal(1.4, 8, .8, 1.3), None, 1200), S('hacliyak'), -17)
    # 7. sancak ve kılıç
    b.put(dalgalanan_sancak(1.4, 8), S('sancak') - .05, -10)
    b.put(ucus(1.0, 200, 1100, .4), S('sancak') - .12, -14)
    b.put(oyun('sword_1', -14), S('kilic') + .10, -7)
    b.put(cinla(1660, 2.4), S('kilic') + .42, -14)
    b.put(oyun('warcry_0', -14), S('kilic') + .55, -6, -.1)
    # 8. hücum
    d = dortnal(2.9, 34, .44)
    b.put(d, S('sipahi') - .10, -8)
    b.put(oyun('warcry_1', -14), S('sipahi') + .35, -10, -.3)
    b.put(kos(50, .6), S('sipahi'), -6)
    b.put(ucus(.6, 260, 2400, .8), S('sipahi', 1) - .5, -13)
    d = dortnal(2.9, 34, .47, 1.35)
    b.put(d, S('sovalye') - .08, -7)
    b.put(kos(44, .7), S('sovalye'), -6)
    b.put(oyun('horn_0', -16), S('sovalye') + .1, -10, .4)
    b.put(ucus(.6, 260, 2400, .8), S('vinc') - .5, -12)
    # 9. iki ordu ortaya akar, kamera yükselir: savaş uzaklaşır, rüzgâr büyür
    sv = norm(load(os.path.join(AMB, 'amb_battle.ogg'), 2., 9.2), -16)
    q = np.arange(len(sv)) / SR
    sv = sv * np.interp(q, [0, .25, 2.6, 4.4, 7., 9.1], [0, 1, 1.1, .5, .16, .04])[:, None]
    b.put(sv, S('vinc') - .1, -4)
    d = dortnal(4.2, 40, .45)
    d *= np.interp(np.arange(len(d)) / SR, [0, .3, 2.2, 4.4], [.7, 1, .8, 0])[:, None]
    b.put(d, S('vinc') - .1, -8)
    b.put(oyun('warcry_0', -14), S('vinc') + .1, -6, -.35)
    b.put(oyun('warcry_1', -14), S('vinc') + .55, -7, .35)
    b.put(kos(48, .7), S('vinc'), -5)
    for i, q in enumerate(np.arange(32.55, 34.6, .16)):
        b.put(oyun(('sword_0', 'shield_0', 'sword_2', 'clash_1', 'sword_3', 'shield_2')[i % 6], -16), q + R.uniform(0, .05), -10 - 5 * ss(33.2, 34.6, q), R.uniform(-.8, .8))
    b.put(ucus(1.3, 200, 2200, .7, 1.8), S('harita') - .95, -9)
    b.put(kos(42, .9), S('harita') + .02, -6)
    ru = norm(load(os.path.join(AMB, 'amb_wind_gusty.ogg'), 3., 5.9), -18)
    ru *= np.interp(np.arange(len(ru)) / SR, [0, 1.6, 5.2, 5.85], [0, 1, 1, .1])[:, None]
    b.put(ru, S('harita') - .4, -8)
    b.put(ucus(1.1, 220, 2600, .97, 2.4), 37.92, -13)                                 # döngü: başa bağlanan rüzgâr

    # konuşma sırasında efektler de geri çekilir
    vz = uniform_filter1d(maximum_filter1d(np.abs(v).max(1), fr(.09)), fr(.12))
    kis = 1 - .62 * np.clip(vz / .08, 0, 1)
    x = mus * (1 - .30 * np.clip(vz / .10, 0, 1))[:, None] + b.x * kis[:, None] + v * db(6.)
    x = np.nan_to_num(x)
    # yumuşak doyum + öngörülü sınırlayıcı (-1 dB)
    x = np.tanh(x * .92) / .92
    tav = db(-1.2)
    p = maximum_filter1d(np.abs(x).max(1), fr(.004))
    g = np.minimum(1, tav / np.maximum(p, 1e-6))
    g = uniform_filter1d(np.minimum(g, uniform_filter1d(g, fr(.03))), fr(.003))
    x = np.clip(x * g[:, None], -tav, tav)
    a = fr(.004)
    x[:a] *= np.linspace(0, 1, a)[:, None]
    x[-a:] *= np.linspace(1, 0, a)[:, None]
    wavfile.write(cikti, SR, (x * 32767).astype(np.int16))
    r = lambda a_, b_: 20 * np.log10(np.sqrt(np.mean(x[fr(a_):fr(b_)] ** 2)) + 1e-9)
    print('süre', len(x) / SR, 'tepe', round(float(np.abs(x).max()), 3), {k: round(r(*q), 1) for k, q in dict(giris=(0, 1), konusma=(2.1, 12), yukselis=(12.2, 12.9), drop=(13, 14), masa=(14.1, 17.3), hucum=(24.7, 30), final=(34, 38)).items()})


if __name__ == '__main__':
    main(*sys.argv[1:4])
