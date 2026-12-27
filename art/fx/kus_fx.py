# Kuşbakışı yetenek dokuları: client/assets/fx/kus_madde.webp, kus_isik.webp, kus_fx.json (docs/KUSBAKISI_EFEKT.md §3)
#
#   python art/fx/kus_fx.py toz_halka alev ...   klibi üretir (ara dosya: art/_tmp/yetenek/v2_doku/<ad>.npz)
#   blender -b -P art/fx/kus_blender.py -- tas   katı cisimler (tas ezik sinir)
#   python art/fx/kus_fx.py paket                bütün klipleri iki sayfaya dizer, json'u yazar
#   python art/fx/kus_fx.py bak toz_halka        kare dizisini oyun zemininin üstünde gösterir
#   python art/fx/kus_fx.py tablo                tanıtım tablosu
#
# Kare adımı fw × fh'dir: boşluk karenin içindedir (içerik her kenardan en az 2 px içeride biter).
import json, math, os, sys, time
import numpy as np

KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARA = os.path.join(KOK, 'art', '_tmp', 'yetenek', 'v2_doku')
CIKTI = os.path.join(KOK, 'client', 'assets', 'fx')
ZEMIN = os.path.join(KOK, 'art', '_tmp', 'yetenek', 't2', 'k3_once.jpg')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.makedirs(ARA, exist_ok=True)

MADDE = ['toz_halka', 'toz_puf', 'duman', 'tas', 'toprak', 'yanik', 'ezik', 'sinir']          # sancak, mızrak, kalkan ışık alan sayfada (kus_yer.py, kab_koruma.py)
ISIK = ['alev', 'alev_halka', 'simsek', 'simsek_yer', 'sok', 'kor', 'sinir_isik']
KLIP = {}


def klip(f):
    KLIP[f.__name__] = f
    return f


def yaz(ad, kareler, fps, ax, ay, ppm, **ek):
    """kareler: [n, fh, fw, 4|3] 0..1 kayan sayı (saydamlık çarpılmamış)"""
    k = (np.clip(kareler, 0, 1) * 255 + 0.5).astype(np.uint8)
    np.savez_compressed(os.path.join(ARA, ad + '.npz'), k=k, m=json.dumps(dict(fps=fps, ax=ax, ay=ay, ppm=ppm, **ek)))
    print(ad, k.shape, flush=True)


def kenar(fh, fw, pay=2, gen=10):
    """Kare kenarında yumuşak sıfırlanma"""
    f = lambda n: np.clip((np.minimum(np.arange(n), n - 1 - np.arange(n)) - pay + 0.0) / gen, 0, 1)
    y, x = f(fh), f(fw)
    m = np.minimum(y[:, None], x[None])
    return m * m * (3 - 2 * m)


def duz_renk(C, A):
    """Ön çarpımlı doğrusal renk + saydamlık → çarpılmamış srgb; saydam yere komşu rengi taşır (hale olmasın)"""
    import torch
    from sivi import srgb
    import torch.nn.functional as F
    c, a = C[None].clone(), A[None, None].clone()
    top, tw = c.clone(), a.clone()
    out = c / a.clamp(min=1e-4)
    m = (a / 0.05).clamp(0, 1)
    for i in range(1, 7):                                   # piramit: boş yeri giderek geniş komşuluktan doldur
        r = 2 ** i
        cb = F.interpolate(F.avg_pool2d(c, r, r, ceil_mode=True), a.shape[2:], mode='bilinear')
        ab = F.interpolate(F.avg_pool2d(a, r, r, ceil_mode=True), a.shape[2:], mode='bilinear')
        mb = (ab / 0.02).clamp(0, 1) * (1 - m)
        out = out * m + (1 - m) * (cb / ab.clamp(min=1e-5) * (mb > 0) + out * (mb <= 0))
        m = (m + mb).clamp(0, 1)
    return srgb(out[0]).permute(1, 2, 0).cpu().numpy()


# ── Toz ve duman ─────────────────────────────────────────────────────────────────────────────────────────────────────
def yumus(a, b, x):
    import torch
    t = ((x - a) / (b - a)).clamp(0, 1)
    return t * t * (3 - 2 * t)


def ince_desen(sv, ko, *gur):
    """Akışla taşınan koordinatta örneklenmiş ince gürültüler"""
    import torch
    P = torch.stack([(ko[j] / sv.h) % n for j, n in enumerate((sv.nx - 1, sv.ny - 1, sv.nz - 1))])
    return sv._ornek(torch.stack(gur), P)


def pus(yog, k):
    """Bulutun çevresindeki ince pus: kabarık kenar pamuk gibi kesilmez, havaya karışır"""
    import torch.nn.functional as F
    a = yog[None, None]
    b = F.interpolate(F.avg_pool3d(F.pad(a, (4,) * 6, mode='replicate')[..., :], 8, 4), a.shape[2:], mode='trilinear')[0, 0]
    return b * k


TOZ_A, TOZ_B = (0.52, 0.435, 0.315), (0.205, 0.155, 0.105)        # kuru toz, nemli toprak (doğrusal)


@klip
def toz_halka(hiz=1):
    """Darbe yerden halka hâlinde toz kaldırır: hızlı dışa koşan taban dalgası, kendi üstüne kıvrılan kenar, boşalan iç"""
    import torch
    from sivi import Sivi, Kamera, bant_gurultu, rotasyonel, hacim_ciz, tohumla
    tohumla(5)
    N, FW, FH, PPM, fps = 16, 352, 264, 32.0, 14
    AX, AY = FW / 2, 148
    h = 0.034 if hiz == 1 else 0.07
    sv = Sivi(11.0, 11.0, 2.9, h)
    kam = Kamera(FW, FH, PPM, AX, AY, 2)
    R = torch.sqrt(sv.X ** 2 + sv.Y ** 2) + 1e-4
    er = torch.stack([(sv.X / R).expand(*sv.sekil), (sv.Y / R).expand(*sv.sekil), torch.zeros(sv.sekil, device=R.device)])
    calk = rotasyonel(bant_gurultu(sv.sekil, 1.3, h, 3, 1.5, 0.05), h)
    lek = bant_gurultu(sv.sekil, 1.1, h, 1, 1.0)[0]
    ince, kil = bant_gurultu(sv.sekil, 0.62, h, 1, 0.9)[0], bant_gurultu(sv.sekil, 0.26, h, 1, 0.6)[0]
    aci = torch.atan2(sv.Y, sv.X)
    # yön yön farklı kol: bazı yöne toz daha ileri fışkırır
    kol = 1 + 0.030 * torch.sin(3 * aci + 1.1) + 0.030 * torch.sin(7 * aci + 4.0) + 0.040 * torch.sin(13 * aci + 2.0) + 0.045 * torch.sin(22 * aci + 0.6) + 0.035 * torch.sin(37 * aci + 3.0)
    al = {'yog': sv.alan(), 'ko': torch.stack([sv.X.expand(*sv.sekil), sv.Y.expand(*sv.sekil), sv.Z.expand(*sv.sekil)])}
    RS = 3.15

    def kaynak(t, dt):
        rf = 0.25 + RS * (1 - math.exp(-t * 9.0)); vf = RS * 9.0 * math.exp(-t * 9.0); g = math.exp(-t * 7.5)
        en = 0.22 + 0.16 * min(1, rf / 3)
        bant = torch.exp(-((R / kol - rf) / en) ** 2)
        n = torch.roll(lek, int(t * 2.0 / sv.h), 2)
        al['yog'][0] += bant * torch.exp(-(sv.Z / 0.20) ** 2) * yumus(-0.9, 0.9, n + 0.4 * ince) * dt * 150 * g
        it = (bant * torch.exp(-(sv.Z / 0.36) ** 2)).clamp(0, 1) * min(1, 30 * dt) * (1 if t < 0.34 else 0)
        hed = er * (vf * 0.75 + 3.2 * g) * kol ** 2
        hed[2] = hed[2] + (0.9 + 3.6 * g) * (1 + 0.6 * n)
        sv.u = sv.u + (hed - sv.u) * it
        d = al['yog'][0].clamp(max=1.5)
        sv.u = (sv.u + dt * (sv.girdap(8.0) + calk * d * (4.0 + 14.0 * g))) * math.exp(-dt * 1.7)
        sv.u[2] += dt * 0.55 * d * (1 - 2.2 * min(1, t / 0.9))
        al['sis'] = d * (0.5 + 5.0 * g)

    def tasi(yol, dt):
        al['yog'] = sv.tasi(al['yog'], yol).clamp(min=0) * math.exp(-dt * 0.5)
        al['ko'] = sv.tasi(al['ko'], yol, False)

    def ciz(i):
        u = i / (N - 1)
        dn, dk = ince_desen(sv, al['ko'], ince, kil)
        d = al['yog'][0] * (1 + 0.55 * dn + 0.35 * dk).clamp(0.05, 2.6)
        d = (d - 0.05 - 0.50 * max(0, u - 0.12) ** 1.15 * (1 + 0.6 * dn + 0.4 * dk).clamp(min=0.15)).clamp(min=0)
        d = d + pus(al['yog'][0], 0.075 * (1 - 0.5 * u))
        # yere yakın ve yoğun yer koyu toprak, tepe açık toz
        w = (0.30 + 0.75 * sv.Z / 0.9 + 0.16 * lek).clamp(0, 1)
        A_, B_ = torch.tensor(TOZ_A, device=R.device).view(3, 1, 1, 1), torch.tensor(TOZ_B, device=R.device).view(3, 1, 1, 1)
        C, A = hacim_ciz(sv, kam, d, A_ * w + B_ * (1 - w), 7.5 * (1 - 0.72 * u), alt=1 if hiz != 1 else 2, gunes_k=4.1, gok_k=0.55)
        s = 1 - max(0, (u - 0.62) / 0.38) ** 1.5 * 0.72
        return np.dstack([duz_renk(C * s, A * s), (A * s).cpu().numpy() * kenar(FH, FW)])
    yaz('toz_halka', _sutun(5, sv, kam, N, fps, {'tasi': tasi, 'al': al}, kaynak, ciz), fps, AX, AY, PPM, r=4.2)


def _sutun(tohum, sv, kam, N, fps, olc, kaynak, kare_ciz, dt=1 / 120, ilk=0.6):
    # fps burada benzetim hızıdır; oynatma hızı yaz()'daki fps
    """Ortak benzetim döngüsü: kaynak(t, dt, alanlar) → alanları ve hızı besler; kare_ciz(i, alanlar) → görüntü"""
    kareler, t = [], 0.0
    while len(kareler) < N:
        kaynak(t, dt)
        sv.izdus(olc['al'].get('sis') if 'al' in olc else None)
        yol = sv.geri(dt)
        olc['tasi'](yol, dt)
        sv.u = sv.tasi(sv.u, yol, False)
        t += dt
        if t >= (len(kareler) + ilk) / fps:
            kareler.append(kare_ciz(len(kareler)))
    return np.stack(kareler)


@klip
def toz_puf(hiz=1):
    """Tek toz bulutu: yere vuran nalın ya da taşın altından yanlara kabarır, yükselip dağılır"""
    import torch
    from sivi import Sivi, Kamera, bant_gurultu, rotasyonel, hacim_ciz, tohumla
    tohumla(24)
    N, FW, FH, PPM, fps = 12, 160, 144, 56.0, 14
    AX, AY = FW / 2, 98
    h = 0.018 if hiz == 1 else 0.034
    sv = Sivi(3.0, 3.0, 2.1, h); kam = Kamera(FW, FH, PPM, AX, AY, 2)
    R = torch.sqrt(sv.X ** 2 + sv.Y ** 2) + 1e-4
    calk = rotasyonel(bant_gurultu(sv.sekil, 0.7, h, 3, 1.5, 0.03), h)
    lek = bant_gurultu(sv.sekil, 0.55, h, 1, 1.0)[0]
    ince, kil = bant_gurultu(sv.sekil, 0.30, h, 1, 0.9)[0], bant_gurultu(sv.sekil, 0.13, h, 1, 0.6)[0]
    aci = torch.atan2(sv.Y, sv.X)
    kol = 1 + 0.06 * torch.sin(3 * aci + 0.6) + 0.06 * torch.sin(7 * aci + 2.2) + 0.08 * torch.sin(12 * aci)
    al = {'yog': sv.alan(), 'ko': torch.stack([sv.X.expand(*sv.sekil), sv.Y.expand(*sv.sekil), sv.Z.expand(*sv.sekil)])}

    def kaynak(t, dt):
        g = math.exp(-t * 11)
        k = torch.exp(-(R / kol / (0.24 + 1.4 * min(t, 0.2))) ** 2 - (sv.Z / 0.13) ** 2) * yumus(-0.7, 0.8, lek)
        al['yog'][0] += k * dt * 130 * g
        it = k.clamp(0, 1) * min(1, 36 * dt) * (1 if t < 0.2 else 0)
        hed = torch.stack([(sv.X / R * 11.0 * g * kol ** 2).expand(*sv.sekil), (sv.Y / R * 11.0 * g * kol ** 2).expand(*sv.sekil), 6.6 * g * (1 + 0.7 * lek)])
        sv.u = sv.u + (hed - sv.u) * it
        d = al['yog'][0].clamp(max=1.5)
        sv.u = (sv.u + dt * (sv.girdap(7.0) + calk * d * (2.4 + 9.0 * g))) * math.exp(-dt * 1.7)
        sv.u[2] += dt * 1.3 * d
        al['sis'] = d * (0.9 + 8.0 * g)

    def tasi(yol, dt):
        al['yog'] = sv.tasi(al['yog'], yol).clamp(min=0) * math.exp(-dt * 0.6)
        al['ko'] = sv.tasi(al['ko'], yol, False)

    def ciz(i):
        u = i / (N - 1)
        dn, dk = ince_desen(sv, al['ko'], ince, kil)
        d = al['yog'][0] * (1 + 0.55 * dn + 0.35 * dk).clamp(0.05, 2.6)
        d = (d - 0.04 - 0.46 * max(0, u - 0.1) ** 1.2 * (1 + 0.6 * dn + 0.4 * dk).clamp(min=0.15)).clamp(min=0) + pus(al['yog'][0], 0.13 * (1 - 0.5 * u))
        w = (0.35 + 0.8 * sv.Z / 0.6 + 0.15 * lek).clamp(0, 1)
        A_, B_ = torch.tensor(TOZ_A, device=R.device).view(3, 1, 1, 1), torch.tensor(TOZ_B, device=R.device).view(3, 1, 1, 1)
        C, A = hacim_ciz(sv, kam, d, A_ * w + B_ * (1 - w), 8.5 * (1 - 0.72 * u), alt=1 if hiz != 1 else 2, gunes_k=4.1, gok_k=0.55)
        s = 1 - max(0, (u - 0.55) / 0.45) ** 1.4 * 0.78
        return np.dstack([duz_renk(C * s, A * s), (A * s).cpu().numpy() * kenar(FH, FW)])
    yaz('toz_puf', _sutun(21, sv, kam, N, fps, {'tasi': tasi, 'al': al}, kaynak, ciz, ilk=0.5), fps, AX, AY, PPM)


@klip
def duman(hiz=1):
    """İnce koyu duman sütunu: yerden kabarır, kıvrılarak yükselir, tepede dağılır. Hücresinin içinde kalır: yan kolu yoktur, kenarı geniş payla söner"""
    import torch
    from sivi import Sivi, Kamera, bant_gurultu, rotasyonel, hacim_ciz, tohumla
    tohumla(33)
    N, FW, FH, PPM, fps = 16, 144, 240, 40.0, 10
    AX, AY = FW / 2, 212
    h = 0.032 if hiz == 1 else 0.06
    sv = Sivi(5.0, 5.0, 8.0, h); kam = Kamera(FW, FH, PPM, AX, AY, 2)
    R2 = sv.X ** 2 + sv.Y ** 2
    calk = rotasyonel(bant_gurultu(sv.sekil, 1.2, h, 3, 1.6, 0.05), h)
    lek = bant_gurultu(sv.sekil, 0.9, h, 1, 1.0)[0]
    ince, kil = bant_gurultu(sv.sekil, 0.50, h, 1, 0.9)[0], bant_gurultu(sv.sekil, 0.21, h, 1, 0.6)[0]
    K0 = torch.stack([sv.X.expand(*sv.sekil), sv.Y.expand(*sv.sekil), sv.Z.expand(*sv.sekil)])
    al = {'yog': sv.alan(), 'isi': sv.alan(), 'ko': K0.clone()}

    def kaynak(t, dt):
        g = 1.0 if t < 0.45 else math.exp(-(t - 0.45) * 1.9)
        n = torch.roll(lek, int(t * 3.0 / h), 0)
        k = torch.exp(-R2 / (0.19 + 0.10 * g) ** 2 - (sv.Z / 0.30) ** 2) * yumus(-0.8, 0.7, n)
        al['yog'][0] += k * dt * 40 * g
        al['isi'][0] = torch.maximum(al['isi'][0], k * 1.25 * g)
        T = al['isi'][0]
        sv.u = (sv.u + dt * (sv.girdap(9.0) + calk * (T + 0.25 * al['yog'][0]).clamp(max=1) * 9.0)) * math.exp(-dt * 0.45)
        sv.u[2] += dt * 19.0 * T
        it = k.clamp(0, 1) * min(1, 20 * dt) * g
        sv.u[2] = sv.u[2] + (6.0 * (1 + 0.5 * n) - sv.u[2]) * it
        sv.u[0] += dt * 0.10 * (sv.Z / 3)                       # hafif rüzgâr
        sv.u[:2] = sv.u[:2] - torch.stack([sv.X.expand(*sv.sekil), sv.Y.expand(*sv.sekil)]) * (R2 / 1.7 ** 2).clamp(max=1.6) * dt * 2.6 / 1.0          # uzaklaşan kol sütuna geri döner
        al['sis'] = T * 1.3 * math.exp(-t * 1.0)
        al['ko'] = al['ko'] + (K0 - torch.tensor([0, 0, 2.5 * t], device=T.device).view(3, 1, 1, 1) - al['ko']) * k.clamp(0, 1)

    def tasi(yol, dt):
        al['yog'] = sv.tasi(al['yog'], yol).clamp(min=0) * math.exp(-dt * 0.12)
        al['isi'] = sv.tasi(al['isi'], yol).clamp(min=0) * math.exp(-dt * 0.9)
        al['ko'] = sv.tasi(al['ko'], yol, False)

    def ciz(i):
        u = i / (N - 1)
        dn, dk = ince_desen(sv, al['ko'], ince, kil)
        d = al['yog'][0] * (1 + 0.70 * dn + 0.50 * dk).clamp(0.05, 2.8)
        d = (d - 0.04 - 0.26 * max(0, u - 0.25) ** 1.3 * (1 + 0.6 * dn + 0.4 * dk).clamp(min=0.15)).clamp(min=0) + pus(al['yog'][0], 0.07 * (1 - 0.4 * u))
        C, A = hacim_ciz(sv, kam, d, (0.060, 0.057, 0.057), 9.0 * (1 - 0.5 * u), alt=1 if hiz != 1 else 2, gunes_k=5.4, gok_k=0.55)
        s = 1 - max(0, (u - 0.62) / 0.38) ** 1.4 * 0.80
        return np.dstack([duz_renk(C * s, A * s), (A * s).cpu().numpy() * kenar(FH, FW, 2, 30)])
    yaz('duman', _sutun(33, sv, kam, N, 7.5, {'tasi': tasi, 'al': al}, kaynak, ciz), fps, AX, AY, PPM)


# ── Fışkıran toprak ──────────────────────────────────────────────────────────────────────────────────────────────────
@klip
def toprak(hiz=1):
    """Darbede fışkıran toprak: her fıskiye dipten uca uzanan ince bir iplik demetidir; hızla kalkar, tepede açılıp dağılır, perde gibi dökülür.
    Üç tür tanecik: ince toprak (hızı boyunca uzar), geride kalan toz (yumuşak), ayrı uçan kesek (ışık alan küçük kütle). Gölgesi kendi üstüne ve yere düşer"""
    import torch
    from sivi import tohumla
    tohumla(23)
    D = 'cuda' if torch.cuda.is_available() else 'cpu'; rn = np.random.default_rng(23)
    N, FW, FH, PPM, fps, S2, KAT, KES_ = 14, 176, 216, 56.0, 20, 3, 28, math.sqrt(0.5)
    AX, AY = FW / 2, 186; W, H = FW * S2, FH * S2; q = PPM * S2
    G = torch.tensor([-0.607, -0.231, 0.760], device=D)
    P, V, R, TUR, C, SU = [], [], [], [], [], []           # yer, hız, yarıçap, tür, renk, sürtünme
    A, B, T1, T2 = [np.array(c) for c in ((0.022, 0.012, 0.006), (0.100, 0.061, 0.032), (0.105, 0.074, 0.045), (0.165, 0.118, 0.074))]
    J = 40
    for j in range(J):
        f = ((j + rn.random()) / J) ** 0.80; a = j * 2.39996 + rn.uniform(-.6, .6); v0 = rn.uniform(5.6, 14.6) * (1 - 0.42 * f)
        d = np.array([math.cos(a) * 0.52 * f, math.sin(a) * 0.52 * f, 1.0]); d /= np.linalg.norm(d); koy = rn.random()
        n = int(rn.uniform(900, 2100) / hiz); h = 0.10 + 0.90 * rn.random(n) ** 0.70; sap = rn.normal(0, 1, (n, 3)) * (0.008 + (0.075 if rn.random() < .35 else 0.036) * rn.random(n) ** 2.4)[:, None]
        P.append(np.array([math.cos(a), math.sin(a), 0]) * 0.15 * f + rn.normal(0, .022, (n, 3)) * [1, 1, .3]); V.append((d + sap) * (v0 * h)[:, None]); R.append(0.006 + 0.012 * rn.random(n) ** 3); TUR.append(np.zeros(n)); C.append(A + (B - A) * (np.clip(koy * .80 + .28 * rn.random(n) - .06, 0, 1)[:, None])); SU.append(0.5 + 1.3 * rn.random(n) ** 2)
        n = int(rn.uniform(40, 80) / hiz); h = 0.10 + 0.75 * rn.random(n)                                                                        # toz
        P.append(np.array([math.cos(a), math.sin(a), 0]) * 0.22 * f + rn.normal(0, .06, (n, 3)) * [1, 1, .3]); V.append((d + rn.normal(0, .05, (n, 3))) * (v0 * h)[:, None]); R.append(0.050 + 0.055 * rn.random(n)); TUR.append(np.ones(n)); C.append(T1 + (T2 - T1) * rn.random(n)[:, None]); SU.append(2.2 + 2.2 * rn.random(n))
    n = 64; a = rn.random(n) * 2 * math.pi; e = 0.50 * rn.random(n) ** 0.8; d = np.c_[np.cos(a) * e, np.sin(a) * e, np.ones(n)]; d /= np.linalg.norm(d, axis=1)[:, None]                 # kesek
    P.append(rn.normal(0, .08, (n, 3)) * [1, 1, .2]); V.append(d * (rn.uniform(5.0, 12.8, n) * (1 - .35 * e))[:, None]); R.append(0.022 + 0.050 * rn.random(n) ** 2.4); TUR.append(np.full(n, 2)); C.append(A * 1.3 + (B * 1.2 - A) * rn.random(n)[:, None]); SU.append(np.full(n, 0.25))
    t_ = lambda L: torch.tensor(np.concatenate(L), dtype=torch.float32, device=D)
    P, V, R, TUR, C, SU = map(t_, (P, V, R, TUR, C, SU)); n = len(R); dur = torch.zeros(n, dtype=torch.bool, device=D)
    faz = torch.tensor(rn.random(n) * 6.28, dtype=torch.float32, device=D); savr = torch.tensor(rn.normal(0, 1, (n, 3)), dtype=torch.float32, device=D)
    IZ = [4, 1, 1]; EL = 0.034                                # iz: açık kalma süresi (sn)
    GN = 56; KU = 4.6 / GN                         # ışık için kaba yoğunluk ızgarası

    def serp(hedef, x, y, k, r_px, mal, renk):               # yuvarlak, yumuşak kenarlı benek. hedef: [KAT, H, W, 4]
        for boy in (2, 4, 8, 14):
            m = (r_px <= boy) & (r_px > (0 if boy == 2 else boy / 2 if boy < 14 else 8))
            if not m.any(): continue
            xs, ys, ks, rs, ms, cs = x[m], y[m], k[m], r_px[m], mal[m], renk[m]; o = torch.arange(-boy, boy + 1, device=D)
            for dy in o:
                for dx in o:
                    ix, iy = (xs + dx).floor(), (ys + dy).floor(); u2 = ((ix + .5 - xs) ** 2 + (iy + .5 - ys) ** 2) / rs ** 2; w = ms * (1 - u2).clamp(min=0) ** 1.3; g = (w > 0) & (ix >= 0) & (ix < W) & (iy >= 0) & (iy < H)
                    if g.any(): hedef.index_put_((ks[g], iy[g].long(), ix[g].long()), torch.cat([cs[g] * w[g, None], w[g, None]], 1), accumulate=True)

    def nokta(hedef, x, y, k, mal, renk):                    # yumuşak tanecik: tek noktaya yazılır, katman sonra bulanır
        g = (x >= 0) & (x < W) & (y >= 0) & (y < H); hedef.index_put_((k[g], y[g].long(), x[g].long()), torch.cat([renk[g] * mal[g, None], mal[g, None]], 1), accumulate=True)

    def bula(T, s_):
        b = int(s_ * 3); o = torch.arange(-b, b + 1, device=D).float(); g = torch.exp(-o * o / 2 / s_ / s_); g = g / g.sum(); t = T.permute(3, 0, 1, 2).reshape(-1, 1, H, W)
        t = torch.nn.functional.conv2d(torch.nn.functional.conv2d(t, g.view(1, 1, 1, -1), padding=(0, b)), g.view(1, 1, -1, 1), padding=(b, 0)); return t.view(4, -1, H, W).permute(1, 2, 3, 0)

    def ciz(i):
        u = i / (N - 1); yas = 1 - 0.75 * max(0, (u - .45) / .55) ** 1.3
        gr = torch.zeros(GN, GN, GN, device=D); ix = ((P + torch.tensor([2.3, 2.3, 0.1], device=D)) / KU).long().clamp(0, GN - 1); gr.index_put_((ix[:, 0], ix[:, 1], ix[:, 2]), (R * R * torch.where(TUR == 1, 0.16, 1.0)) * (~dur), accumulate=True)
        gr = torch.nn.functional.avg_pool3d(gr[None, None], 3, 1, 1)[0, 0]; yol = torch.zeros(n, device=D)
        for s in range(1, 13):
            ix = ((P + G * s * KU * 1.4 + torch.tensor([2.3, 2.3, 0.1], device=D)) / KU).long(); g = ((ix >= 0) & (ix < GN)).all(1); ix = ix.clamp(0, GN - 1); yol += gr[ix[:, 0], ix[:, 1], ix[:, 2]] * g
        gun = torch.exp(-yol * 150)
        yan = (P[:, 0] * -0.8 + P[:, 1] * -0.3) / (0.22 + 0.4 * P[:, 2].clamp(min=0))                                                            # demetin güneşe bakan yanı
        isik = 0.40 + 2.5 * gun * (0.55 + 0.45 * yan.clamp(-1, 1)) + 0.30 * (P[:, 2] / 1.5).clamp(0, 1)
        L = torch.zeros(KAT, H, W, 4, device=D); GO, TO = torch.zeros(1, H, W, 4, device=D), torch.zeros(KAT // 4, H, W, 4, device=D)
        for tur in (0, 1, 2):
            m = TUR == tur
            for z in range(IZ[tur]):
                p = P[m] - V[m] * EL * (z / IZ[tur]) * (~dur[m])[:, None]; hz = p[:, 2] > -0.01; p = p[hz]
                x, y = p[:, 0] * q + AX * S2, AY * S2 - (p[:, 1] + p[:, 2]) * KES_ * q; k = ((-p[:, 1] + p[:, 2]) * KES_ / 3.6 * KAT + KAT * .32).long().clamp(0, KAT - 1); r_ = R[m][hz]; al = (~dur[m][hz]).float() * 0.75 + 0.25
                r_px = (r_ * (1 + (1.9 * u if tur == 1 else 0))) * q; mal = {0: 1.35 * yas, 1: 0.050 * yas * (1 - .55 * u), 2: 2.4}[tur] * al * (1 if tur == 1 else torch.ones_like(r_)) * (1.0 if tur != 0 else (1.0 if z == 0 else 0.62))
                c = C[m][hz] * isik[m][hz][:, None]
                if tur == 2:                                  # kesek: dört benekten yamuk bir kütle, alt yanı karanlık
                    f_ = faz[m][hz]
                    for e in range(4):
                        o_ = f_ + e * 1.9 + u * 5; kx, ky = torch.cos(o_) * r_px * .55, torch.sin(o_ * 1.3) * r_px * .42; r2 = (r_px * (.78 - .11 * e)).clamp(min=1.1)
                        serp(L, x + kx + r_px * .22, y + ky + r_px * .34, k, r2, mal, c * .22); serp(L, x + kx - r_px * .14, y + ky - r_px * .20, (k + 1).clamp(max=KAT - 1), r2 * .80, mal * 1.5, c * 1.25)
                elif tur == 1: nokta(TO, x, y, k // 4, mal * r_px ** 2, c)
                else: serp(L, x, y, k, r_px.clamp(min=1.15), mal, c)
                if z == 0:
                    s_ = p - G * (p[:, 2] / G[2])[:, None]; nokta(GO, s_[:, 0] * q + AX * S2, AY * S2 - s_[:, 1] * KES_ * q, k * 0, (r_ * q) ** 2 * (0.5 if tur != 1 else 0.05) * torch.exp(-p[:, 2].clamp(min=0) * 0.9), c * 0)
        ren, al = torch.zeros(H, W, 3, device=D), torch.zeros(H, W, 1, device=D)
        GO, TO = bula(GO, 9.0), bula(TO, 9.0 + 9.0 * u)
        for k in range(KAT // 4): L[k * 4 + 2] += TO[k]
        a0 = (1 - torch.exp(-GO[0, ..., 3:] * 1.4)) * 0.55; ren, al = torch.tensor([0.006, 0.005, 0.004], device=D) * a0, a0
        for k in range(KAT):
            w = L[k, ..., 3:]; a = 1 - torch.exp(-w); c = L[k, ..., :3] / w.clamp(min=1e-5); ren, al = ren * (1 - a) + c * a, al * (1 - a) + a
        o = torch.cat([ren, al], -1).view(FH, S2, FW, S2, 4).mean((1, 3)); a = o[..., 3:]; c = o[..., :3] / a.clamp(min=1e-4)
        c = torch.where(c <= 0.0031308, c * 12.92, 1.055 * c.clamp(min=1e-6) ** (1 / 2.4) - 0.055); s = 1 - max(0, (u - .60) / .40) ** 1.5 * .95
        return np.dstack([c.cpu().numpy(), a.cpu().numpy() * kenar(FH, FW, 2, 26)[..., None] ** .6 * s])

    kareler, adim, dt = [], 10, 0.066 / 10
    for i in range(N):
        for _ in range(adim if i else 7):
            V[:, 2] -= 13.5 * dt * torch.where(TUR == 1, 0.35, 1.0); V *= (1 - SU * dt)[:, None]; V += savr * dt * torch.where(TUR == 1, 1.6, 0.9)[:, None] * min(1, i / 5); P += V * dt * (~dur)[:, None]
            yer = (P[:, 2] < 0.0) & (V[:, 2] < 0); dur |= yer; P[yer, 2] = 0.0
        kareler.append(ciz(i))
    yaz('toprak', np.stack(kareler), fps, AX, AY, PPM)


# ── Alev ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
def alev_rengi(T):
    """Sıcaklık → ışıma: koyu kızıl kenar, turuncu gövde, sarı öz (kırmızı en geniş, mavi yalnız en sıcakta)"""
    import torch
    r = yumus(0.06, 0.55, T) * (0.16 + 1.9 * T ** 2)
    g = yumus(0.22, 1.00, T) * (0.05 + 1.10 * T ** 2.6)
    b = yumus(0.70, 1.55, T) ** 2 * 0.70
    return torch.stack([r, g, b])


def ates_kare(sv, kam, T, is_, guc, fw, fh, alt=1):
    import torch
    from sivi import filmik, srgb
    im = 0; Tr = 1
    E = torch.cat([alev_rengi(T), is_[None]])
    ds = sv.h / alt * math.sqrt(2)
    for k in range(sv.nz * alt - 1, -1, -1):
        p = kam.ornekle(sv, E, k, alt)
        im = im + Tr * p[:3] * ds
        Tr = Tr * torch.exp(-p[3:4] * ds)
    im = srgb(filmik(kam.kucult(im) * guc)).permute(1, 2, 0).cpu().numpy()
    im = np.clip((im - 0.012) / 0.988, 0, 1)
    return im * kenar(fh, fw)[..., None]


@klip
def alev(hiz=1):
    """Yerden fışkıran alev dili: patlayarak yükselir, dillere ayrılır, kızarıp söner"""
    import torch
    from sivi import Sivi, Kamera, bant_gurultu, rotasyonel, tohumla
    tohumla(8)
    N, FW, FH, PPM, fps = 16, 144, 232, 78.0, 18
    AX, AY = FW / 2, 206
    h = 0.016 if hiz == 1 else 0.034
    sv = Sivi(2.3, 2.3, 4.6, h); kam = Kamera(FW, FH, PPM, AX, AY, 2)
    R = torch.sqrt(sv.X ** 2 + sv.Y ** 2) + 1e-4
    calk = rotasyonel(bant_gurultu(sv.sekil, 0.60, h, 3, 1.4, 0.03), h)
    lek = bant_gurultu(sv.sekil, 0.40, h, 1, 1.0)[0]
    ince, kil = bant_gurultu(sv.sekil, 0.30, h, 1, 0.9)[0], bant_gurultu(sv.sekil, 0.13, h, 1, 0.7)[0]
    K0 = torch.stack([sv.X.expand(*sv.sekil), sv.Y.expand(*sv.sekil), (sv.Z * 0.45).expand(*sv.sekil)])      # desen dikeyde uzar: dil dil
    al = {'T': sv.alan(), 'ko': K0.clone()}

    def kaynak(t, dt):
        g = 1.0 if t < 0.30 else math.exp(-(t - 0.30) * 6.0)
        n = torch.roll(lek, (int(t * 7.0 / h), int(t * 1.0 / h)), (0, 1))
        k = torch.exp(-(R / (0.12 + 0.16 * g)) ** 4 - (sv.Z / 0.20) ** 2) * yumus(-0.45, 0.65, n)
        al['T'][0] = torch.maximum(al['T'][0], k * 1.65 * g ** 0.5)
        it = k.clamp(0, 1) * min(1, 50 * dt) * g
        sv.u[2] = sv.u[2] + (20.0 * g * (1 + 0.55 * n) - sv.u[2]) * it
        T = al['T'][0].clamp(max=1.6)
        sv.u = (sv.u + dt * (sv.girdap(11.0) + torch.roll(calk, int(t * 3.0 / h), 0) * T * 20.0)) * math.exp(-dt * 1.0)
        sv.u[2] += dt * 24.0 * T
        al['sis'] = T * 0.7 * g
        al['ko'] = al['ko'] + (K0 - torch.tensor([0, 0, 3.0 * t], device=T.device).view(3, 1, 1, 1) - al['ko']) * k.clamp(0, 1)

    def tasi(yol, dt):
        T = sv.tasi(al['T'], yol).clamp(min=0)
        al['T'] = (T - dt * (0.85 + 1.7 * T)).clamp(min=0)
        al['ko'] = sv.tasi(al['ko'], yol, False)

    def ciz(i):
        u = i / (N - 1)
        dn, dk = ince_desen(sv, al['ko'], ince, kil)
        T = al['T'][0]
        T = (T * (1 + 0.42 * dn + 0.24 * dk).clamp(0.1, 1.9) - 0.10 - 0.12 * u).clamp(min=0)
        return ates_kare(sv, kam, T, T * 1.5, 2.1, FW, FH, 1 if hiz != 1 else 2)
    yaz('alev', _sutun(8, sv, kam, N, 23, {'tasi': tasi, 'al': al}, kaynak, ciz, 1 / 184), fps, AX, AY, PPM)


@klip
def alev_halka(hiz=1):
    """Dışa koşan alev ve kor cephesi"""
    import torch
    from sivi import Sivi, Kamera, bant_gurultu, rotasyonel, tohumla
    tohumla(14)
    N, FW, FH, PPM, fps = 16, 344, 256, 31.0, 18
    AX, AY = FW / 2, 144
    h = 0.035 if hiz == 1 else 0.07
    sv = Sivi(11.0, 11.0, 2.9, h); kam = Kamera(FW, FH, PPM, AX, AY, 2)
    R = torch.sqrt(sv.X ** 2 + sv.Y ** 2) + 1e-4
    aci = torch.atan2(sv.Y, sv.X)
    kol = 1 + 0.030 * torch.sin(3 * aci + 0.4) + 0.030 * torch.sin(8 * aci + 2.0) + 0.040 * torch.sin(15 * aci + 5.0) + 0.040 * torch.sin(26 * aci + 1.0)
    calk = rotasyonel(bant_gurultu(sv.sekil, 1.0, h, 3, 1.4, 0.05), h)
    lek = bant_gurultu(sv.sekil, 0.75, h, 1, 1.0)[0]
    ince, kil = bant_gurultu(sv.sekil, 0.55, h, 1, 0.9)[0], bant_gurultu(sv.sekil, 0.24, h, 1, 0.7)[0]
    er = torch.stack([(sv.X / R).expand(*sv.sekil), (sv.Y / R).expand(*sv.sekil), torch.zeros(sv.sekil, device=R.device)])
    K0 = torch.stack([sv.X.expand(*sv.sekil), sv.Y.expand(*sv.sekil), (sv.Z * 0.5).expand(*sv.sekil)])
    al = {'T': sv.alan(), 'ko': K0.clone()}
    RS, KH = 3.9, 5.0

    def kaynak(t, dt):
        rf = 0.15 + RS * (1 - math.exp(-t * KH)); vf = RS * KH * math.exp(-t * KH)
        g = 1.0 if t < 0.18 else math.exp(-(t - 0.18) * 4.2)
        n = torch.roll(lek, (int(t * 5.0 / h), int(t * 2.0 / h)), (0, 1))
        bant = torch.exp(-((R / kol - rf) / 0.24) ** 2)
        k = bant * torch.exp(-(sv.Z / 0.22) ** 2) * yumus(-0.35, 0.75, n)
        al['T'][0] = torch.maximum(al['T'][0], k * 1.75 * g ** 0.5)
        it = (bant * torch.exp(-(sv.Z / 0.35) ** 2)).clamp(0, 1) * min(1, 30 * dt) * g
        hed = er * (vf * 0.95 + 1.5) * kol ** 2; hed[2] = hed[2] + 5.0 * (0.25 + g) * (1 + 0.7 * n)
        sv.u = sv.u + (hed - sv.u) * it
        T = al['T'][0].clamp(max=1.6)
        sv.u = (sv.u + dt * (sv.girdap(10.0) + calk * T * 18.0)) * math.exp(-dt * 1.1)
        sv.u[2] += dt * 13.0 * T
        al['sis'] = T * 1.5 * g
        al['ko'] = al['ko'] + (K0 - torch.tensor([0, 0, 2.0 * t], device=T.device).view(3, 1, 1, 1) - al['ko']) * k.clamp(0, 1)

    def tasi(yol, dt):
        T = sv.tasi(al['T'], yol).clamp(min=0)
        al['T'] = (T - dt * (0.55 + 1.9 * T)).clamp(min=0)
        al['ko'] = sv.tasi(al['ko'], yol, False)

    def ciz(i):
        u = i / (N - 1)
        dn, dk = ince_desen(sv, al['ko'], ince, kil)
        T = al['T'][0]
        T = (T * (1 + 0.42 * dn + 0.24 * dk).clamp(0.1, 1.9) - 0.08 - 0.10 * u).clamp(min=0)
        return ates_kare(sv, kam, T, T * 0.9, 2.2, FW, FH, 1 if hiz != 1 else 2)
    yaz('alev_halka', _sutun(14, sv, kam, N, fps, {'tasi': tasi, 'al': al}, kaynak, ciz), fps, AX, AY, PPM, r=4.2)


# ── Şimşek ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def kirik_yol(rng, p, q, kat, sap):
    """Orta noktasından kaydırılarak kırılan yol"""
    P = [np.array(p, float), np.array(q, float)]
    for _ in range(kat):
        Y = [P[0]]
        for a, b in zip(P[:-1], P[1:]):
            d = b - a
            Y += [(a + b) / 2 + np.array([-d[1], d[0]]) * rng.normal(0, sap) + d * rng.uniform(-0.12, 0.12), b]
        P = Y
    return np.array(P)


def dallan(rng, yol, kal, der, cik, kisalma=0.42, aci=(18, 52), sik=0.05, t0=0.0, t1=1.0, yer=()):
    """yol boyunca dal çıkarır; cik: [(p, q, kalınlık, varış zamanı)]"""
    n = len(yol) - 1
    boy = np.linalg.norm(np.diff(yol, axis=0), axis=1).sum()
    kv = np.interp(np.arange(n), np.linspace(0, n, n // 5 + 2), rng.uniform(0.6, 1.45, n // 5 + 2))        # kalınlık kanal boyunca değişir
    yer = {int(u * n) for u in yer}
    for i in range(n):
        u = i / n
        w = kal * (1 - 0.35 * u if der == 0 else (1 - u) ** 0.7) * rng.uniform(0.85, 1.15) * kv[i]
        cik.append((yol[i], yol[i + 1], w, t0 + (t1 - t0) * u))
        if i in yer or (not yer and der < 3 and 0.03 < u < 0.92 and rng.random() < sik):
            d = yol[min(n, i + 6)] - yol[max(0, i - 2)]; d = d / (np.linalg.norm(d) + 1e-9)
            a = math.radians(rng.uniform(*aci)) * rng.choice([-1, 1])
            d = np.array([d[0] * math.cos(a) - d[1] * math.sin(a), d[0] * math.sin(a) + d[1] * math.cos(a)])
            L = boy * kisalma * rng.uniform(0.35, 1.0) * (1 - 0.6 * u if der == 0 else 1)
            y = kirik_yol(rng, yol[i], yol[i] + d * L, 6 if der == 0 else 5, 0.13)
            dallan(rng, y, w * rng.uniform(0.32, 0.55), der + 1, cik, kisalma, aci, sik * 1.25, t0 + (t1 - t0) * u, min(1.2, t0 + (t1 - t0) * u + (t1 - t0) * L / boy))


def cizgiler(parca, w, h, ss, kes=lambda t: 1.0):
    """Parçaları (uç, uç, kalınlık, zaman[, parlaklık]) uzaklık alanıyla çizer; en büyüğü alınır, eklemde boğum olmaz. Döner [h*ss, w*ss]"""
    import torch
    from sivi import AYGIT
    P = np.array([[*q[0], *q[1], q[2], kes(q[3]) * (q[4] if len(q) > 4 else 1)] for q in parca if kes(q[3]) > 0.003], np.float32)
    im = torch.zeros((h * ss, w * ss), device=AYGIT)
    if not len(P):
        return im
    P = torch.tensor(P, device=AYGIT)
    Y, X = torch.meshgrid((torch.arange(h * ss, device=AYGIT) + 0.5) / ss, (torch.arange(w * ss, device=AYGIT) + 0.5) / ss, indexing='ij')
    for i in range(0, len(P), 48):
        ax, ay, bx, by, k, g = [v[:, None, None] for v in P[i:i + 48].T]
        dx, dy = bx - ax, by - ay
        t = (((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy + 1e-9)).clamp(0, 1)
        d = torch.hypot(X - ax - t * dx, Y - ay - t * dy)
        ke = k.clamp(min=0.42)                              # pikselden ince dal incelmez, soluklaşır
        im = torch.maximum(im, (g * (k / ke).clamp(max=1) * torch.exp(-(d / ke) ** 2 * 1.4)).amax(0))
    return im


def bulanik(im, s):
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(im, s)


def simsek_rengi(oz, ss, guc=1.0, isi=1.0, ek=None):
    """öz + kat kat ışıltı; öz beyaz, hemen çevresi soluk mor, dışı koyu çivit. ek: yere vuran parlama"""
    import torch
    import torch.nn.functional as F
    from sivi import filmik, srgb
    a = F.avg_pool2d(oz[None, None], ss)[0, 0].cpu().numpy()
    if ek is not None:
        a = a + ek
    L = np.zeros((*a.shape, 3))
    for s, k, r in ((0, 3.4, (0.92, 0.95, 1)), (1.0, 1.4, (0.55, 0.60, 1.0)), (3.0, 1.2 * isi, (0.27, 0.29, 0.90)), (9, 1.2 * isi, (0.12, 0.14, 0.52)), (26, 1.0 * isi, (0.07, 0.085, 0.30))):
        L += (bulanik(a, s) if s else a)[..., None] * np.array(r) * k
    im = srgb(filmik(torch.tensor(L * guc))).numpy()
    return np.clip((im - 0.014) / 0.986, 0, 1)


@klip
def simsek(hiz=1):
    """Gökten yere dallı şimşek: basamaklı öncü iner, ana boşalma, ikinci vuruş, kanal boncuk boncuk söner"""
    N, FW, FH, PPM, fps = 8, 192, 384, 48.0, 16
    AX, AY = FW / 2, 360
    rng = np.random.default_rng(19)
    kaba = kirik_yol(rng, (AX + 22, 2), (AX, AY), 3, 0.10)
    ana = np.concatenate([kirik_yol(rng, a, b, 4, 0.17)[:-1] for a, b in zip(kaba[:-1], kaba[1:])] + [kaba[-1:]])
    def agac(yol, tohum, yer, sik, kis):
        r = np.random.default_rng(tohum); P = []
        dallan(r, yol, 1.0, 0, P, kis, (18, 48), sik, yer=yer)
        # ince dal hem dar hem sönük: göz ana kanalı izler
        return [(a, b, k, t, min(1, 0.12 + 0.95 * k ** 1.1)) for a, b, k, t in P]
    P = agac(ana, 5, (0.13, 0.19, 0.27, 0.36, 0.42, 0.53, 0.60, 0.71, 0.80, 0.88), 0.045, 0.46)
    rng2 = np.random.default_rng(40)
    ana2 = ana + np.interp(np.arange(len(ana)), np.linspace(0, len(ana) - 1, 14), rng2.normal(0, 2.0, 14) * np.r_[1, np.ones(12), 0])[:, None] * [1, 0.2]
    P2 = agac(ana2, 9, (0.22, 0.47, 0.66, 0.83), 0.045, 0.30)
    bon = np.interp(np.linspace(0, 1.3, 260), np.linspace(0, 1.3, 46), rng2.random(46))
    bk = lambda t: float(np.interp(t, np.linspace(0, 1.3, 260), bon))
    Y, X = np.meshgrid(np.arange(FH) + 0.5 - AY, np.arange(FW) + 0.5 - AX, indexing='ij')
    yer = lambda r, g: g * np.exp(-((X / r) ** 2 + (Y / r / 0.6) ** 2))
    tepe = np.clip((np.arange(FH) - 2) / 90, 0, 1)[:, None, None] ** 1.3        # bulutun içinden çıkar
    S = [(P, lambda t: float(t < 0.70) * (0.16 + 0.8 * max(0, 1 - (0.70 - t) / 0.16)), 0.85, 0.55, 0.5, None),
         (P, lambda t: 1.0, 1.55, 1.5, 1.5, yer(7, 1.6)), (P, lambda t: 1.0 - 0.25 * t, 1.15, 1.05, 1.1, yer(6, 1.1)), (P, lambda t: 0.55 - 0.2 * t, 0.8, 0.6, 0.7, yer(5, 0.4)),
         (P2, lambda t: 1.0, 1.35, 1.25, 1.35, yer(6, 1.3)), (P2, lambda t: 0.7, 0.95, 0.8, 0.8, yer(5, 0.6)),
         (P2, lambda t: 0.62 * bk(t) ** 1.3, 0.8, 0.55, 0.5, yer(4, 0.2)), (P2, lambda t: max(0, bk(t) - 0.50) * 0.75, 0.7, 0.40, 0.35, None)]
    kareler = []
    for Q, f, kal, guc, isi, ek in S:
        im = cizgiler([(a, b, k * kal, t, g) for a, b, k, t, g in Q], FW, FH, 3, f)
        kareler.append(simsek_rengi(im, 3, guc, isi, ek) * tepe * kenar(FH, FW, 1, 14)[..., None])
    yaz('simsek', np.stack(kareler), fps, AX, AY, PPM)


@klip
def simsek_yer(hiz=1):
    """Yere yayılan ince kollar: merkezden dışa kıvrılarak koşar, yer yer kopar, uçları söner"""
    N, FW, FH, PPM, fps = 8, 224, 160, 36.0, 16
    AX, AY = FW / 2, FH / 2
    kareler = []
    for i in range(N):
        rng = np.random.default_rng(90 + (i + 1) // 2)
        P = []; n = 7
        for j in range(n):
            a = (j + rng.uniform(-0.42, 0.42)) / n * 2 * math.pi; L = rng.uniform(46, 96)
            y = kirik_yol(rng, (math.cos(a) * 3, math.sin(a) * 3), (math.cos(a) * L, math.sin(a) * L), 6, 0.17)
            dallan(rng, y, 0.80, 1, P, 0.42, (20, 58), 0.095)
        P = [(a * [1, 0.707] + [AX, AY], b * [1, 0.707] + [AX, AY], k, t, min(1, 0.15 + 0.9 * k)) for a, b, k, t in P]
        on = [0.42, 0.95, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8][i]; ic = [-1, -1, -0.45, -0.1, 0.12, 0.30, 0.48, 0.62][i]; g = [1.2, 1.25, 0.95, 0.8, 0.75, 0.55, 0.42, 0.30][i]
        kop = np.interp(np.linspace(0, 1.4, 300), np.linspace(0, 1.4, 30), rng.random(30))
        im = cizgiler(P, FW, FH, 3, lambda t: float(np.clip((on - t) / 0.25, 0, 1) * np.clip((t - ic) / 0.3, 0, 1)) * (1 - 0.35 * min(1, t)) * (1 - 0.6 * (i > 2) * float(np.interp(t, np.linspace(0, 1.4, 300), kop))))
        kareler.append(simsek_rengi(im, 3, g, 0.8 * g) * kenar(FH, FW, 1, 14)[..., None])
    yaz('simsek_yer', np.stack(kareler), fps, AX, AY, PPM)


# ── Yer dokuları ve küçük ışıklar ────────────────────────────────────────────────────────────────────────────────────
def g2(h, w, dalga, tohum, egim=1.6, enk=0.0, kanal=1):
    """İki boyutlu döngülü gürültü (piksel dalga boyu), sapma 1"""
    rng = np.random.default_rng(tohum)
    k = np.hypot(np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None])
    g = np.where(k > 0.6 / dalga, np.maximum(k * dalga, 1e-3) ** -egim, 0) * np.exp(-(k * enk) ** 2)
    o = []
    for _ in range(kanal):
        v = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * g, s=(h, w)); o.append(v / v.std())
    return o[0] if kanal == 1 else np.stack(o)


def st(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


@klip
def sok(hiz=1):
    """İnce hava dalgası: üst üste binen birkaç kopuk cephe, dibi keskin, yukarı doğru eriyen alçak duvar; ardında ince pus"""
    from scipy.ndimage import map_coordinates
    N, FW, FH, PPM, fps, S = 12, 256, 184, 29.0, 20, 3
    AX, AY = FW / 2, FH / 2 + 5
    X0, Y0 = (np.arange(FW * S) + 0.5) / S - AX, (np.arange(FH * S) + 0.5) / S - AY
    W = 2048
    ns = [g2(512, W, d, t, e, 34) for d, t, e in ((520, 1, 1.7), (170, 2, 1.5), (70, 3, 1.2))]
    kareler = []
    for i in range(N):
        u = (i + 0.7) / (N + 0.8); rf = 4.05 * (1 - math.exp(-3.0 * u)) / (1 - math.exp(-3.0)); g = (1 - u) ** 1.15 * min(1, 0.55 + i * 0.3)
        L = 0
        for kat in range(9):                                                   # alçak hava duvarı: yükseklik katları
            z = kat * 0.05; agr = math.exp(-z / 0.13) * (1.0 if kat else 1.5) / 3.2
            Y, X = np.meshgrid(-(Y0 / PPM / math.sqrt(0.5)) - z, X0 / PPM, indexing='ij')
            r, a = np.hypot(X, Y), np.arctan2(Y, X) / (2 * math.pi) % 1
            al = lambda n, q, ko: map_coordinates(n, [np.full(a.shape, (q * 22 + ko) % 512), a * W], order=1, mode='wrap')
            for c, (geri_, sap, guc, ko) in enumerate(((0.0, 0.030, 1.0, 0), (0.16 + 0.10 * u, 0.045, 0.50, 170), (0.42 + 0.2 * u, 0.060, 0.26, 340))):
                n0, n1, n2 = al(ns[0], rf, ko), al(ns[1], rf, ko + 60), al(ns[2], rf * 1.5, ko + 90)
                d = r * (1 + sap * n0 + sap * 0.45 * n1 + 0.0025 * n2) + 0.45 * z * z - (rf - geri_)
                kal = 0.030 + 0.035 * st(-0.8, 1.6, n1)
                par = st(-0.9, 1.5, n0 * 0.75 + n1 * 0.75 + 0.10 * n2) ** 1.4
                L = L + agr * guc * (par * np.where(d > 0, np.exp(-(d / kal) ** 2), np.exp(d / (kal * 2.6))) + 0.07 * st(-1.2, 1.6, n0) * np.where(d < 0, np.exp(d / 0.50), 0))
        L = L * g * 2.6
        im = np.stack([1 - np.exp(-L * c) for c in (1.22, 1.12, 1.0)], -1).reshape(FH, S, FW, S, 3).mean((1, 3))
        kareler.append(np.clip(im - 0.006, 0, 1) * kenar(FH, FW)[..., None])
    yaz('sok', np.stack(kareler), fps, AX, AY, PPM, r=4.0)


@klip
def kor(hiz=1):
    """Yükselen kıvılcım ve kor taneleri: hız izi bırakır, girdapta savrulur, sarıdan kızıla soğur"""
    rng = np.random.default_rng(4)
    N, FW, FH, PPM, fps = 12, 144, 176, 52.0, 14
    AX, AY = FW / 2, 154
    n = 150; alt = 6; dt = 1 / (fps * alt)
    p = np.stack([rng.normal(0, 0.22, n), rng.normal(0, 0.22, n), rng.uniform(0, 0.1, n)], 1)
    a = rng.uniform(0, 2 * math.pi, n); q = np.abs(rng.normal(0, 1, n))
    v = np.stack([np.cos(a) * q * 1.5, np.sin(a) * q * 1.5, rng.uniform(0.8, 7.6, n) * np.exp(-0.25 * q)], 1)
    om = rng.uniform(0.35, 1.0, n) ** 0.8; boy = 0.38 + 0.95 * rng.random(n) ** 4; dog = rng.uniform(0, 0.16, n) ** 1.1
    fz = rng.uniform(0, 6.28, (n, 4)); t, kareler = 0, []
    ek = lambda P: np.stack([P[:, 0] * PPM + AX, AY - (P[:, 1] + P[:, 2]) * PPM * math.sqrt(0.5)], 1)
    for i in range(N):
        iz = []
        for _ in range(alt):
            s = np.stack([np.sin(p[:, 2] * 3.1 + 1.2 + p[:, 1] * 2 - t * 5) + 0.7 * np.sin(fz[:, 0] + t * 12), np.sin(p[:, 2] * 2.7 + p[:, 0] * 2 + t * 4) + 0.7 * np.sin(fz[:, 1] + t * 13), 0.6 * np.sin(p[:, 0] * 4 + t * 7)], 1) * 6
            c = t > dog
            v += (s - v * 2.4 + [0.4, 0, 2.0]) * dt * c[:, None]
            e = p.copy(); p += v * dt * c[:, None]; t += dt
            iz.append((ek(e), ek(p)))
        om_ = np.clip(1 - (t - dog) / (om * N / fps * 1.1), 0, 1)
        L = np.zeros((FH, FW, 3))
        for g, rk in enumerate(((2.6, 1.75, 0.80), (2.5, 0.95, 0.18), (1.7, 0.30, 0.03))):
            P = []
            for e2, y2 in iz[2:]:
                for j in range(n):
                    k = om_[j] * (0.75 + 0.25 * math.sin(fz[j, 3] + t * 40))
                    if t > dog[j] and om_[j] > 0 and (0 if k > 0.62 else 1 if k > 0.30 else 2) == g:
                        P.append((e2[j], y2[j], boy[j] * (0.6 + 0.5 * k), min(1, 0.30 + k)))
            im = cizgiler(P, FW, FH, 3, lambda t: t).cpu().numpy().reshape(FH, 3, FW, 3).mean((1, 3))
            L += (im * 2.0 + bulanik(im, 1.4) * 1.3 + bulanik(im, 4.5) * 1.3)[..., None] * np.array(rk)
        kareler.append(np.clip(1 - np.exp(-L) - 0.006, 0, 1) * kenar(FH, FW)[..., None])
    yaz('kor', np.stack(kareler), fps, AX, AY, PPM)


def isikla(H, ppm, egik=1.0):
    """Yükseklik haritası (m, yer düzlemi) → güneş çarpanı (kısa gölgeyle)"""
    gy, gx = np.gradient(H * ppm * egik)
    n = np.stack([-gx, gy, np.ones_like(H)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.clip(n @ np.array([-0.607, -0.231, 0.760]), 0, 1)


@klip
def yanik(hiz=1):
    """Yanık toprak: ortası kömür, kenarı düzensiz kavruk, içinde kül ve küçük çatlak"""
    from PIL import Image
    N, FW, FH, PPM, S = 2, 288, 204, 48.0, 3
    kareler = []
    for i in range(N):
        n = FW * S; m = int(FH * S / math.sqrt(0.5))
        Y, X = np.meshgrid((np.arange(m) + 0.5) / n * 6 - m / n * 3, (np.arange(n) + 0.5) / n * 6 - 3, indexing='ij')
        r, a = np.hypot(X, Y), np.arctan2(Y, X)
        G = [g2(m, n, d, 100 * i + k, 1.5) for k, d in enumerate((300, 90, 30, 10))]
        isn = np.interp(a, np.linspace(-math.pi, math.pi, 73), np.r_[(v := np.random.default_rng(i + 3).random(72)), v[0]])
        R = r / 2.55 + 0.10 * G[0] + 0.07 * G[1] + 0.035 * G[2] - 0.16 * (isn - 0.4) * st(0.4, 1.0, r / 2.4)
        A = (1 - st(0.62, 0.98, R)) * (0.93 - 0.25 * st(0.2, 0.8, R) * (0.5 + 0.5 * np.tanh(G[2])))
        H = 0.012 * G[2] + 0.006 * G[3] - 0.03 * (1 - st(0, 0.7, R))
        L = 0.35 + 0.95 * isikla(H, n / 6)
        kul = st(0.7, 1.9, G[1] * 0.6 + G[3] * 0.6) * st(0.75, 0.25, R)
        c = np.array([0.013, 0.011, 0.010]) * (1 - st(0.35, 0.95, R))[..., None] + np.array([0.060, 0.040, 0.026]) * st(0.35, 0.95, R)[..., None]
        c = (c + kul[..., None] * np.array([0.085, 0.08, 0.075])) * L[..., None]
        rgb = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
        im = np.dstack([rgb * A[..., None], A])
        im = np.stack([np.asarray(Image.fromarray(im[..., k].astype(np.float32)).resize((FW, FH), Image.BOX)) for k in range(4)], -1)
        al = im[..., 3:]
        kareler.append(np.dstack([im[..., :3] / np.maximum(al, 1e-3), al[..., 0] * kenar(FH, FW)]))
    yaz('yanik', np.stack(kareler), 1, FW / 2, FH / 2, PPM, r=2.4)


SINIR_W, SINIR_H, SINIR_PPM = 1024, 72, 48.0


def iz_alani(S, tohum=6):
    """Yatayda dikişsiz kazılmış iz (kus_blender.py de kullanır). Döner: X, Y (m), oluk derinliği 0..1, damar 0..1, orta, yarı genişlik (m)"""
    n, m = SINIR_W * S, SINIR_H * S; ppm = SINIR_PPM * S
    Y, X = np.meshgrid((np.arange(m) + 0.5) / ppm - m / ppm / 2, (np.arange(n) + 0.5) / ppm, indexing='ij')
    b = lambda d, t, e=1.6: g2(1, n, d * ppm, t, e)[0]
    orta = 0.055 * b(4.5, 1) + 0.030 * b(1.1, 2)                                # iz ip gibi düz değil
    gen = 0.085 * np.clip(1 + 0.42 * b(2.4, 3) + 0.30 * b(0.55, 4, 1.2), 0.10, 2.2)   # yer yer incelip kopar
    n1, n2 = g2(m, n, 0.32 * ppm, 8, 1.4), g2(m, n, 0.09 * ppm, 18, 1.2)
    e = np.abs(Y - orta) / gen + 0.30 * n1 + 0.14 * n2
    oluk = st(1.25, 0.55, e)
    dv = np.minimum(np.abs(g2(m, n, 0.50 * ppm, 28, 1.5)) / 0.085, np.abs(g2(m, n, 0.34 * ppm, 38, 1.5)) / 0.065)
    damar = np.exp(-dv ** 2) * st(2.3, 0.7, e)                                  # oluğun içinde ve kıyısında kılcal çatlak
    return X, Y, oluk, damar, orta, gen


@klip
def sinir_isik(hiz=1):
    """sinir ile aynı boyda, oluğun dibindeki kor (beyaz-gri; boyanır)"""
    from scipy.ndimage import gaussian_filter
    S = 3
    X, Y, oluk, damar, _, _ = iz_alani(S)
    n = oluk.shape[1]; m = oluk.shape[0]
    canli = st(-1.5, 0.9, g2(1, n, 1.6 * SINIR_PPM * S, 77, 1.5)[0]) * 0.75 + 0.25                       # kor yer yer sönük
    L = (oluk ** 2 * (0.05 + 0.42 * st(0.0, 2.0, g2(m, n, 0.16 * SINIR_PPM * S, 78, 1.2)) ** 2) + damar * 1.7) * canli
    b = lambda s: gaussian_filter(L, s * S, mode=('constant', 'wrap'))
    L = L * 1.3 + b(0.8) * 0.8 + b(2.6) * 0.65 + b(8.0) * 0.70
    im = (1 - np.exp(-L * 1.25)).reshape(SINIR_H, S, SINIR_W, S).mean((1, 3))
    im = im * np.clip(np.minimum(np.arange(SINIR_H), SINIR_H - 1 - np.arange(SINIR_H)) / 14 - 0.12, 0, 1)[:, None]
    yaz('sinir_isik', np.dstack([im, im, im])[None], 1, 0, SINIR_H / 2, SINIR_PPM)


# ── Paket ────────────────────────────────────────────────────────────────────────────────────────────────────────────
def oku(ad):
    d = np.load(os.path.join(ARA, ad + '.npz'), allow_pickle=False)
    return d['k'], json.loads(str(d['m']))


def zemin(w, h, ox=560, oy=520):
    from PIL import Image
    im = Image.open(ZEMIN).convert('RGB')
    return np.asarray(im.crop((ox, oy, ox + w, oy + h)).copy()).astype(np.float32) / 255


def bak(ad, k=1.0, sut=0, renk=None):
    """Kareler oyun zemininin üstünde yan yana; küçük klipler iki kat büyük"""
    from PIL import Image
    kr, m = oku(ad)
    n, fh, fw = kr.shape[:3]
    k = 3 if fh * fw * n < 26000 or fw < 60 else 2 if fh * fw * n < 330000 and fw < 600 else 1
    if ad == 'sinir' or ad == 'sinir_isik':
        kr = np.concatenate([kr[:, :, -300:], kr[:, :, :600]], 2); fw = 900; k = 2     # dikiş ortada görünsün
    sut = sut or min(n, max(1, 1900 // (fw * k)))
    sat = -(-n // sut)
    fw, fh = fw * k, fh * k
    T = np.zeros((sat * fh, sut * fw, 3), np.float32)
    z = zemin(900 if fw > 900 else 420, 300, 560 if fw < 900 else 200, 520 if fw < 900 else 640)
    z = np.tile(z, (-(-fh // z.shape[0]), -(-fw // z.shape[1]), 1))[:fh, :fw]
    for i in range(n):
        f = kr[i].astype(np.float32) / 255
        if f.shape[-1] == 4:
            f = np.dstack([f[..., :3] * f[..., 3:], f[..., 3]])
        if k > 1:
            f = np.stack([np.asarray(Image.fromarray(f[..., c]).resize((fw, fh), Image.BICUBIC)) for c in range(f.shape[-1])], -1)
        g = z * (1 - f[..., 3:]) + f[..., :3] * (renk or 1) if f.shape[-1] == 4 else z + f * (renk or 1)
        y, x = i // sut * fh, i % sut * fw
        T[y:y + fh, x:x + fw] = np.clip(g, 0, 1)
    p = os.path.join(ARA, 'bak_' + ad + '.jpg')
    Image.fromarray((T * 255).astype(np.uint8)).save(p, quality=92)
    print(p, (T.shape[1], T.shape[0]))


def dizi(boylar, GEN=2048, BOY=2048, dene=6000, tohum=1):
    """Klip dikdörtgenlerini (n kare, sütun sayısı serbest) sayfaya yerleştirir: rastgele sıra + gök çizgisi, en kısa sayfa"""
    import random
    rn = random.Random(tohum); en_iyi = None
    ad = list(boylar)
    for d in range(dene):
        sira = sorted(ad, key=lambda a: -boylar[a][1] * boylar[a][2] * boylar[a][0] * rn.uniform(0.3, 1.7)) if d else sorted(ad, key=lambda a: -boylar[a][2])
        ufuk = [(0, 0, GEN)]                                    # (x, y, genişlik)
        yer = {}; tepe = 0
        for a in sira:
            n, fw, fh = boylar[a]; ey = None
            for c in range(1, n + 1):
                w, h = c * fw, -(-n // c) * fh
                if w > GEN or (c > 1 and -(-n // c) == -(-n // (c - 1)) and n % c == 0 and False):
                    continue
                for i, (x, _, _) in enumerate(ufuk):
                    if x + w > GEN:
                        continue
                    y, kal, j = 0, w, i
                    while kal > 0 and j < len(ufuk):
                        y = max(y, ufuk[j][1]); kal -= ufuk[j][2] - (0); j += 1
                    if kal > 0 or y + h > BOY:
                        continue
                    bos = sum(max(0, min(x + w, X + W) - max(x, X)) * (y - Y) for X, Y, W in ufuk)      # altta kalan boşluk
                    p = (y + h) * 0.25 + bos / 420 + (c * fh * -(-n // c) * fw - n * fw * fh) / 420 + rn.random() * 20
                    if ey is None or p < ey[0]:
                        ey = (p, x, y, w, h, c)
            if ey is None:
                yer = None; break
            _, x, y, w, h, c = ey; yer[a] = (x, y, c); tepe = max(tepe, y + h)
            yeni = []
            for X, Y, W in ufuk:
                if X < x: yeni.append((X, Y, min(W, x - X)))
                if X + W > x + w: yeni.append((max(X, x + w), Y, X + W - max(X, x + w)))
            yeni.append((x, y + h, w)); yeni.sort(); ufuk = []
            for q in yeni:
                if ufuk and ufuk[-1][1] == q[1]:
                    ufuk[-1] = (ufuk[-1][0], q[1], ufuk[-1][2] + q[2])
                else:
                    ufuk.append(q)
        if yer and (en_iyi is None or tepe < en_iyi[0]):
            en_iyi = (tepe, yer)
    return en_iyi


def paket():
    from PIL import Image
    J, yazilan = {}, []
    for sayfa, adlar, kn, kal in (('madde', MADDE, 4, 92), ('isik', ISIK, 3, 0)):
        var = {a: oku(a) for a in adlar if os.path.exists(os.path.join(ARA, a + '.npz'))}
        eksik = [a for a in adlar if a not in var]
        ser = lambda a: 2 if a.startswith('sinir') else 0          # şeridin iki ucuna 2 px sarma: süzgeç dikişte komşuya bulaşmaz
        r = dizi({a: (k.shape[0], k.shape[2] + 2 * ser(a), k.shape[1]) for a, (k, m) in var.items()})
        if r is None:
            raise SystemExit(sayfa + ': 2048x2048 sayfaya sığmadı')
        H = -(-r[0] // 4) * 4
        T = np.zeros((H, 2048, kn), np.uint8); C = {}
        for a, (k, m) in var.items():
            x, y, c = r[1][a]; n, fh, fw = k.shape[:3]
            if ser(a):
                T[y:y + fh, x:x + fw + 4] = np.concatenate([k[0, :, -2:], k[0], k[0, :, :2]], 1)[..., :kn]
                x += 2
            if n > 1:                                           # yan yana kareler sızmasın (şeritler hariç)
                assert k[:, 0].max() == 0 or kn == 4 and k[:, 0, :, 3].max() == 0, a + ': kare kenarı dolu'
            for i in range(n):
                yy, xx = y + i // c * fh, x + i % c * fw
                T[yy:yy + fh, xx:xx + fw] = k[i, ..., :kn]
            C[a] = dict(x=x, y=y, fw=fw, fh=fh, n=n, cols=c, fps=m['fps'], ax=round(m['ax'], 2), ay=round(m['ay'], 2), ppm=round(m['ppm'], 2))
            if 'r' in m:
                C[a]['r'] = m['r']
        J[sayfa] = dict(w=2048, h=H, clips=C)
        p = os.path.join(CIKTI, f'kus_{sayfa}.webp')
        # ışık sayfası kayıpsız: toplamalı karışımda siyah zemin tam 0 kalmalı (kayıplı sıkıştırma alev çevresine 20-30'luk leke bırakıyor)
        ek = dict(quality=kal, alpha_quality=100, exact=True) if kal else dict(lossless=True, quality=100)
        Image.fromarray(T).save(p + '.tmp', 'WEBP', method=6, **ek)
        yazilan.append(p)
        print(sayfa, '2048 x', H, round(os.path.getsize(p + '.tmp') / 1024), 'KB', 'eksik: ' + ' '.join(eksik) if eksik else '')
    p = os.path.join(CIKTI, 'kus_fx.json')
    with open(p + '.tmp', 'w', encoding='utf8') as f:
        json.dump(J, f, separators=(',', ':'))
    for q in yazilan + [p]:
        os.replace(q + '.tmp', q)


def koy(T, ad, kare, x, y, pm, k=1.0, renk=None, guc=1.0):
    """Klip karesini sahneye oyundaki gibi bindirir: (x, y) yerdeki nokta, pm sahnenin 1 metresi (piksel), k ek ölçek"""
    from scipy.ndimage import map_coordinates
    kr, m = oku(ad); f = kr[min(kare, len(kr) - 1)].astype(np.float32) / 255; o = pm / m['ppm'] * k
    if f.shape[-1] == 4:
        f = np.dstack([f[..., :3] * f[..., 3:], f[..., 3]])
    fh, fw = f.shape[:2]
    x0, y0 = int(x - m['ax'] * o), int(y - m['ay'] * o); x1, y1 = int(x0 + fw * o) + 2, int(y0 + fh * o) + 2
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(T.shape[1], x1), min(T.shape[0], y1)
    if X1 <= X0 or Y1 <= Y0:
        return
    Y, X = np.meshgrid((np.arange(Y0, Y1) + 0.5 - y) / o + m['ay'] - 0.5, (np.arange(X0, X1) + 0.5 - x) / o + m['ax'] - 0.5, indexing='ij')
    if o < 0.75:                                                # küçültürken mipmap yerine önce yumuşat
        from scipy.ndimage import gaussian_filter
        f = gaussian_filter(f, (0.42 / o, 0.42 / o, 0))
    g = np.stack([map_coordinates(f[..., c], [Y, X], order=1, mode='constant') for c in range(f.shape[-1])], -1)
    D = T[Y0:Y1, X0:X1]; c = g[..., :3] * (np.array(renk) if renk else 1)
    D[:] = np.clip(D * (1 - g[..., 3:] * guc) + c * guc, 0, 1) if g.shape[-1] == 4 else np.clip(D + c * guc, 0, 1)


def halka_ser(T, ad, x, y, pm, R, renk, guc=1.0):
    """sinir / sinir_isik şeridini R metrelik yer dairesine sarar"""
    from scipy.ndimage import map_coordinates
    kr, m = oku(ad); f = kr[0].astype(np.float32) / 255
    if f.shape[-1] == 4:
        f = np.dstack([f[..., :3] * f[..., 3:], f[..., 3]])
    Y, X = np.meshgrid((np.arange(T.shape[0]) + 0.5 - y) / pm * math.sqrt(2), (np.arange(T.shape[1]) + 0.5 - x) / pm, indexing='ij')
    d = np.hypot(X, Y); u = np.arctan2(Y, X) / (2 * math.pi) % 1
    tur = max(1, round(2 * math.pi * R * m['ppm'] / f.shape[1])) if 2 * math.pi * R * m['ppm'] > f.shape[1] * 0.6 else 0.5
    v = (R - d) * m['ppm'] + f.shape[0] / 2 - 0.5
    g = np.stack([map_coordinates(f[..., c], [v, (u * tur * f.shape[1]) % f.shape[1]], order=1, mode='constant') for c in range(f.shape[-1])], -1)
    c = g[..., :3] * np.array(renk)
    T[:] = np.clip(T * (1 - g[..., 3:] * guc) + c * guc, 0, 1) if g.shape[-1] == 4 else np.clip(T + c * guc, 0, 1)


def leke(T, x, y, r, renk, guc):
    Y, X = np.meshgrid((np.arange(T.shape[0]) - y) * math.sqrt(2), np.arange(T.shape[1]) - x, indexing='ij')
    g = np.exp(-(X ** 2 + Y ** 2) / (r * r))[..., None] * guc
    T[:] = np.clip(T * (1 + g * np.array(renk) * 2.2) + g * np.array(renk) * 0.10, 0, 1)


def cimen(w, h, k=0.55):
    """Oyunun bahar zemini, kuşbakışı görüntüdeki renge çekilmiş (temiz fon)"""
    from PIL import Image
    im = Image.open(os.path.join(KOK, 'client', 'assets', 'ground_spring.webp')).convert('RGB')
    im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
    g = np.asarray(im).astype(np.float32) / 255
    g = g[150:390, 330:720]                                     # kayasız, ağaçsız yer; aynalanarak döşenir
    g = np.concatenate([g, g[:, ::-1]], 1); g = np.concatenate([g, g[::-1]], 0)
    g = np.tile(g, (-(-h // g.shape[0]), -(-w // g.shape[1]), 1))[:h, :w]
    hed = np.asarray(Image.open(ZEMIN).convert('RGB').crop((570, 540, 720, 690))).astype(np.float32) / 255
    return np.clip((g - g.mean((0, 1))) * (hed.std() / g.std()) + hed.mean((0, 1)), 0, 1)


def tablo():
    """Tanıtım tablosu: her klipten seçme kareler + oyundaki boyda dört an"""
    from PIL import Image, ImageDraw, ImageFont
    W = 1860
    sahne()
    ust = np.asarray(Image.open(os.path.join(ARA, 'sahne.jpg')).convert('RGB')).astype(np.float32) / 255
    satir = [(('toz_halka', (1, 3, 6, 9, 12), 1.0),), (('alev_halka', (1, 3, 6, 9, 12), 1.0),), (('alev', (1, 4, 6, 8, 10, 12), 1.0), ('duman', (3, 5, 8, 11, 13), 0.96)),
             (('simsek', (0, 1, 3, 5, 6), 0.72), ('simsek_yer', (0, 1, 3, 5), 1.0),), (('sok', (0, 2, 4, 7), 1.0), ('toz_puf', (1, 3, 5, 7, 9), 1.0)),
             (('tas', (1, 3, 5, 8), 1.0), ('kor', (1, 3, 5, 7, 9, 11), 1.0)), (('kumas', (0, 3, 6, 9, 12), 1.0), ('kalkan', (0, 1, 2, 3, 7), 1.1), ('direk', (0,), 0.62), ('mizrak', (0,), 1.0)),
             (('yanik', (0, 1), 1.0), ('ezik', (0, 1), 1.0)), (('sinir', (0,), 1.0),), (('sinir_isik', (0,), 1.0),)]
    P = [ust]; yazi = []; y = ust.shape[0] + 8
    for st_ in satir:
        h = max(int(oku(a)[0].shape[1] * o) for a, _, o in st_) + 8
        T = cimen(W, h) * (0.55 if st_[0][0] in ISIK else 1.0); x = 6
        for a, ks, o in st_:
            kr, m = oku(a); yazi.append((x + 4, y + 4, a))
            for i in ks:
                koy(T, a, i, x + m['ax'] * o, 4 + m['ay'] * o, m['ppm'] * o, 1.0, (0.62, 0.30, 1.0) if a == 'kumas' else (1.0, 0.25, 0.12) if a == 'sinir_isik' else None)
                x += int(kr.shape[2] * o) + 4
            x += 16
        P += [np.zeros((8, W, 3), np.float32), T]; y += h + 8
    im = Image.fromarray((np.concatenate(P) * 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    f = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 15)
    for x, y, a in yazi:
        d.text((x + 1, y + 1), a, (0, 0, 0), f); d.text((x, y), a, (235, 235, 225), f)
    p = os.path.join(ARA, 'tablo.jpg'); im.save(p, quality=92); print(p, im.size)


def sahne(pm=42.0, ad='sahne'):
    """Oyun zemininde, oyundaki boyda dört an: darbe, kıyamet, duvar + sancak, düşman sınırı"""
    from PIL import Image
    kes = cimen(930, 560)
    P = []
    for an in range(4):
        T = kes.copy(); H, W = T.shape[:2]; x, y = W / 2, H * 0.56
        if an == 0:
            koy(T, 'ezik', 0, x, y, pm, 1.5, None, 0.8); koy(T, 'yanik', 0, x, y, pm, 0.8)
            leke(T, x, y, 240, (1, .8, .5), 0.5)
            koy(T, 'toz_halka', 4, x, y, pm, 1.1); koy(T, 'tas', 3, x, y, pm, 1.3); koy(T, 'sok', 4, x, y, pm, 1.15, None, 0.8)
        if an == 1:
            koy(T, 'yanik', 1, x, y, pm, 1.6); leke(T, x, y, 330, (1, .55, .22), 1.0)
            koy(T, 'duman', 6, x + 70, y - 10, pm, 0.9)
            koy(T, 'alev_halka', 7, x, y, pm, 1.3)
            for i, (dx, dy, f) in enumerate(((-120, -30, 6), (95, 40, 8), (20, -70, 9), (-40, 52, 5))):
                koy(T, 'alev', f, x + dx, y + dy, pm, 0.62)
            koy(T, 'simsek_yer', 2, x, y, pm, 1.2); koy(T, 'simsek', 1, x, y, pm, 0.9); koy(T, 'kor', 5, x + 150, y + 20, pm, 1.0); koy(T, 'kor', 7, x - 180, y + 10, pm, 1.0)
        if an == 2:
            for i in range(9):
                a = math.pi * (0.06 + 0.88 * i / 8); koy(T, 'toz_puf', 5, x - 190 + math.cos(a) * 2.9 * pm, y + math.sin(a) * 2.9 * pm * 0.707, pm, 0.6, None, 0.55)
            for i in range(9):
                a = math.pi * (0.06 + 0.88 * i / 8); koy(T, 'kalkan', 7, x - 190 + math.cos(a) * 2.9 * pm, y + math.sin(a) * 2.9 * pm * 0.707, pm)
            koy(T, 'direk', 0, x + 160, y + 60, pm); koy(T, 'kumas', 3, x + 160, y + 60, pm, 1, (0.50, 0.24, 0.95))
            koy(T, 'mizrak', 0, x + 330, y + 40, pm); koy(T, 'toz_puf', 6, x + 330, y + 40, pm, 0.8)
        if an == 3:
            halka_ser(T, 'sinir', x, y, pm, 4.57, (0.95, 0.62, 0.52)); halka_ser(T, 'sinir_isik', x, y, pm, 4.57, (1.0, 0.20, 0.10), 1.0)
            halka_ser(T, 'sinir', x, y, pm, 2.0, (0.9, 0.8, 0.6), 0.8); halka_ser(T, 'sinir_isik', x, y, pm, 2.0, (1.0, 0.62, 0.22), 0.45)
        P.append(T)
    G = np.concatenate([np.concatenate(P[:2], 1), np.concatenate(P[2:], 1)], 0)
    p = os.path.join(ARA, ad + '.jpg'); Image.fromarray((G * 255).astype(np.uint8)).save(p, quality=93); print(p, G.shape)


def sahne_uzak():
    sahne(20.4, 'sahne_uzak')


if __name__ == '__main__':
    A = sys.argv[1:]
    hiz = 2 if '--hizli' in A else 1
    A = [a for a in A if not a.startswith('--')]
    if A and A[0] == 'bak':
        for a in A[1:]:
            bak(a)
    else:
        for a in A:
            t0 = time.time()
            if a in KLIP:
                KLIP[a](hiz)
                bak(a)
            else:
                globals()[a]()
            print(a, round(time.time() - t0, 1), 'sn', flush=True)
