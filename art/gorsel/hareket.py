# Kule İttifakı — hareket: anahtar pozlar, yumuşak ara değer, savuruş ve başsız çöküş, fırlayan parça, kayma ve eklem ölçümü.
# Zaman saniyedir; darbe anı t = 0. Pozlar asker.py'deki coz() sözlüğüdür.
import math
import numpy as np
import asker as K
from asker import don, v3, birim, _m4, EK

SIRA = dict(pelvis=-.045, kalca=-.045, spine=-.025, spine2=-.010, clR=0, elR=0, dirsekR=0, silahR=.012, elL=.02, kalkan=.03, dirsekL=.02, neck=.02, head=.03)      # kalça önce, silah en son


def _pchip(T, Y, t):
    """Aşmasız kübik ara değer: eşit anahtarlar arasında tam sabit (basan ayak kaymaz)"""
    if t <= T[0]: return Y[0]
    if t >= T[-1]: return Y[-1]
    h = np.diff(T); d = np.diff(Y, axis=0) / h[:, None]; m = np.zeros_like(Y); a, b = d[:-1], d[1:]; w1, w2 = (2 * h[1:] + h[:-1])[:, None], (h[1:] + 2 * h[:-1])[:, None]
    with np.errstate(divide='ignore', invalid='ignore'): m[1:-1] = np.where(a * b > 0, (w1 + w2) / (w1 / a + w2 / b), 0)
    i = int(np.searchsorted(T, t, 'right') - 1); u = (t - T[i]) / h[i]; return Y[i] * (1 + 2 * u) * (1 - u) ** 2 + m[i] * h[i] * u * (1 - u) ** 2 + Y[i + 1] * u * u * (3 - 2 * u) + m[i + 1] * h[i] * u * u * (u - 1)


class Klip:
    """anahtar: [(t, poz)…]; pozda yazılmayan değer önceki anahtardan sürer"""
    def __init__(s, anahtar, sira=SIRA, **sabit):
        s.sabit = sabit; s.sira = sira; tum = {}
        for t, p in anahtar:
            for k, v in p.items(): tum.setdefault(k, []).append((t, np.atleast_1d(np.asarray(v, float))))
        s.iz = {k: (np.array([a for a, _ in q]), np.array([b for _, b in q])) for k, q in tum.items()}

    def __call__(s, t):
        p = {k: _pchip(T, Y, t - s.sira.get(k, 0)) for k, (T, Y) in s.iz.items()}; p = {k: (float(v[0]) if len(v) == 1 else v) for k, v in p.items()}; return {**p, **s.sabit}


H = {k: v for k, v in K.DURUS['hazir'].items() if k != 'silahL'}          # kalkan tutan el ön kolla döner
# --- savuran: sağ geriden sola, boyun hizasında; sağ ayak öne geçer
SAVUR = [(-1.10, H), (-.80, {**H, 'kalca': (0, .01, -.055)}),
    (-.42, dict(kalca=(0, -.05, -.070), pelvis=(2, 0, -34), spine=(3, 0, -12), spine2=(3, 0, -14), neck=(0, 0, 24), head=(-1, 0, 26), elR=(.400, -.200, 1.500), dirsekR=(.8, -.45, -.8), silahR=(.35, -.62, .70), elL=(-.080, .400, 1.200), dirsekL=(-1, .1, -.5), kalkan=(-.45, 1, .05, .06, -.05, 1), ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2), toeR=0)),
    (-.26, dict(kalca=(0, -.03, -.085), pelvis=(1, 0, -30), spine=(2, 0, -13), spine2=(2, 0, -16), elR=(.455, -.110, 1.520), silahR=(.62, -.60, .50), ayakR=(.180, -.200, .085), tabanR=(0, -44))),
    (-.13, dict(kalca=(.01, .10, -.080), pelvis=(-2, 0, -2), spine=(0, 0, -8), spine2=(0, 0, -14), neck=(1, 0, 12), head=(0, 0, 14), elR=(.470, .450, 1.470), dirsekR=(.15, -.4, -1), silahR=(.96, .02, .20), elL=(-.250, .200, 1.110), kalkan=(-.9, .55, .05, .06, -.05, 1), ayakR=(.200, .080, .170), tabanR=(-14, -28), toeR=10)),
    (-.06, dict(elR=(.355, .720, 1.400), dirsekR=(-.10, -.3, -1), silahR=(.80, .60, .05))),
    (0, dict(kalca=(.02, .22, -.085), pelvis=(-4, 0, 22), spine=(-2, 0, 5), spine2=(-2, 0, 4), neck=(2, 0, -12), head=(0, 0, -16), elR=(.160, .885, 1.345), dirsekR=(-.25, -.2, -1), silahR=(.40, .91, -.06), elL=(-.340, .080, 1.060), dirsekL=(-1, -.6, -.3), kalkan=(-1, .15, .05, .10, .05, 1), ayakR=(.175, .430, .085), tabanR=(0, -10), toeR=0, ayakL=(-.115, .210, .085), tabanL=(0, 2))),
    (.06, dict(pelvis=(-4, 0, 29), spine=(-2, 0, 9), spine2=(-2, 0, 9), elR=(-.105, .905, 1.335), dirsekR=(-.25, -.2, -1), silahR=(.0, 1, -.06))),
    (.17, dict(kalca=(.01, .27, -.095), pelvis=(-5, 0, 36), spine=(-3, 0, 12), spine2=(-3, 0, 13), neck=(3, 0, -22), head=(1, 0, -26), elR=(-.350, .755, 1.300), dirsekR=(-.05, -.2, -1), silahR=(-.45, .88, -.10), elL=(-.420, -.020, 1.020), ayakR=(.175, .430, .085), tabanR=(0, -10), ayakL=(-.115, .210, .085), tabanL=(0, 2))),
    (.36, dict(kalca=(0, .28, -.090), pelvis=(-4, 0, 38), spine=(-4, 0, 13), spine2=(-4, 0, 13), neck=(4, 0, -24), head=(4, 0, -28), elR=(-.395, .610, 1.200), dirsekR=(.25, -.1, -1), silahR=(-.78, .60, .04))),
    (.95, dict(kalca=(0, .24, -.055), pelvis=(-2, 0, 14), spine=(-2, 0, 5), spine2=(-3, 0, 5), neck=(6, 0, -8), head=(9, 0, -10), elR=(.190, .560, 1.100), dirsekR=(.7, -.5, -.8), silahR=(-.35, .60, .72), elL=(-.330, .240, 1.040), dirsekL=(-1, -.3, -.4), kalkan=(-.8, .6, .05, .06, -.05, 1))),
    (1.5, dict(kalca=(0, .23, -.045), pelvis=(-1, 0, 10), elR=(.230, .540, 1.040), silahR=(-.22, .72, .62), neck=(-6, 0, -6), head=(-14, 0, -8)))]
# --- vurulan: kılıcını kaldırmışken boynu açılır; bir an ayakta, diz üstü, yüzüstü
COK = [(-1.10, {**H, 'elR': (.345, .110, 1.215)}), (-.70, H),
    (-.30, dict(kalca=(0, .03, -.040), pelvis=(1, 0, -26), spine=(3, 0, -7), spine2=(4, 0, -8), neck=(0, 0, 18), head=(-1, 0, 20), elR=(.300, -.080, 1.640), dirsekR=(1, .1, -.1), silahR=(-.06, -.55, .80), elL=(-.380, .110, .950), dirsekL=(-1, -.5, -.2), kalkan=(-1, .35, -.10, .20, .10, 1))),
    (0, dict(kalca=(0, .05, -.045), pelvis=(-1, 0, -20), spine=(0, 0, -4), spine2=(1, 0, -4), neck=(0, 0, 11), head=(0, 0, 14), elR=(.290, .020, 1.690), silahR=(-.10, -.40, .88), elL=(-.400, .040, .930), dirsekL=(-1, -.6, 0), kalkan=(-1, .15, -.12, .25, .20, 1), ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2), toeR=0, toeL=0)),
    (.09, dict(kalca=(.025, .045, -.055), pelvis=(0, 3, -17), spine=(1, 6, -3), spine2=(2, 7, -2), neck=(0, 6, 4), elR=(.330, .060, 1.660), silahR=(-.02, -.50, .80))),
    (.26, dict(kalca=(.030, .040, -.075), pelvis=(1, 2, -14), spine=(2, 4, -2), spine2=(3, 5, 0), neck=(2, 4, 2), elR=(.440, .130, 1.420), dirsekR=(.8, -.6, -.3), silahR=(.42, .10, .60), elL=(-.400, .040, .920), kalkan=(-1, .05, -.10, .25, .25, 1))),
    (.44, dict(kalca=(.020, .040, -.200), pelvis=(-3, 0, -10), spine=(-4, 2, 0), spine2=(-4, 2, 0), neck=(-6, 0, 0), elR=(.390, .170, 1.020), dirsekR=(.8, -.7, 0), silahR=(.30, .80, -.20), elL=(-.400, .070, .800), kalkan=(-1, .05, .05, .20, .35, 1), ayakR=(.180, -.200, .085), tabanR=(0, -44), ayakL=(-.115, .210, .085), tabanL=(0, 2))),
    (.66, dict(kalca=(.010, .060, -.450), pelvis=(-4, -2, -4), spine=(-10, -3, 0), spine2=(-10, -3, 0), neck=(-12, 0, 0), elR=(.330, .200, .640), dirsekR=(.8, -.8, .1), elL=(-.340, .190, .560), dirsekL=(-.8, -.8, .1), kalkan=(-1, .1, .25, .1, .5, 1), ayakR=(.150, -.330, .130), tabanR=(-58, -22), toeR=52, ayakL=(-.115, -.270, .130), tabanL=(-58, 6), toeL=52)),
    (.88, dict(kalca=(0, .090, -.470), pelvis=(-9, -3, 0), spine=(-13, -4, 0), spine2=(-11, -4, 0), elR=(.300, .280, .580), elL=(-.330, .260, .500))),
    (1.10, dict(kalca=(-.010, .230, -.560), pelvis=(-42, -5, 4), spine=(-12, -4, 2), spine2=(-8, -3, 2), elR=(.400, .620, .300), dirsekR=(1, -.3, .3), silahR=(.5, .8, -.1), elL=(-.360, .560, .260), dirsekL=(-1, -.3, .3), kalkan=(-.6, .0, .9, .3, .9, .2), ayakR=(.150, -.330, .130), ayakL=(-.115, -.270, .130))),
    (1.30, dict(kalca=(-.020, .330, -.770), pelvis=(-83, -6, 8), spine=(-3, 0, 4), spine2=(0, 0, 4), neck=(6, 0, 0), elR=(.500, .900, .085), dirsekR=(1, 0, .2), silahR=(.62, .78, 0), elL=(-.440, .800, .085), dirsekL=(-1, -.1, .2), kalkan=(-.10, -.05, 1, .5, .85, .05), ayakR=(.150, -.440, .100), tabanR=(-74, -24), toeR=30, ayakL=(-.120, -.400, .100), tabanL=(-74, 8), toeL=30)),
    (1.42, dict(kalca=(-.020, .335, -.763), pelvis=(-81, -6, 8))), (1.55, dict(kalca=(-.020, .335, -.772), pelvis=(-83, -6, 8)))]


def firlat(c0, v0, R0, w0, r, t, zemin=0.0, sek=.34, dt=1 / 600):
    """Küre gibi fırlayıp seken, sonra yuvarlanıp duran parça → (merkez, dönme)"""
    c, v, R, w = np.array(c0, float), np.array(v0, float), np.array(R0, float), np.array(w0, float); k = 0.0
    while k < t - 1e-9:
        h = min(dt, t - k); v[2] -= 9.81 * h; c = c + v * h; a = np.linalg.norm(w); R = K._eksen(w, a * h) @ R if a > 1e-6 else R
        if c[2] < zemin + r:
            c[2] = zemin + r
            if v[2] < 0: v[2] = -sek * v[2] if v[2] < -.35 else 0.0
            yuv = np.array([-v[1], v[0], 0]) / r; w += (yuv - w) * min(1, 28 * h); s = np.exp(-2.6 * h); v[:2] *= s
            if np.hypot(*v[:2]) < .05: v[:2] = 0; w *= .8
        k += h
    return c, R


def olc(klip, t0, t1, n=240, taraf='RL'):
    """Kayma ve eklem ölçümü: basan ayağın en çok kayması (mm), kabza–avuç açıklığı (mm), bilek ve ön kol açısı (°), dirsek açısı (°), hedefe yetişmeyen el (mm)"""
    o = dict(ayak_mm=0.0, kabza_mm=0.0, bilek=0.0, onkol=0.0, dirsek_en_dar=180.0, el_sapma_mm=0.0, omuz_kopma_mm=0.0, silah_sapma=0.0, el_donme_hizi=0.0); once = None; Ro = {}; dt = (t1 - t0) / (n - 1)
    for t in np.linspace(t0, t1, n):
        p = klip(t); W = K.coz(p); say = {}
        for k in taraf:
            a = W['an' + k][:3, 3]; pd = np.asarray(p.get('ayak' + k, EK['an' + k][1])); say[k] = (a, pd)
            if once and np.allclose(pd, once[k][1], atol=1e-9): o['ayak_mm'] = max(o['ayak_mm'], 1000 * float(np.linalg.norm(a - once[k][0])))
            g = (W['wr' + k] @ np.r_[EK['esya' + k][1] - EK['wr' + k][1], 1])[:3]; o['kabza_mm'] = max(o['kabza_mm'], 1000 * float(np.linalg.norm(g - W['esya' + k][:3, 3])))
            N = K.ND * [1 if k == 'R' else -1, 1, 1]; R = W['el' + k][:3, :3].T @ W['wr' + k][:3, :3]; b = K._bur(R, N); o['onkol'] = max(o['onkol'], abs(math.degrees(b))); o['bilek'] = max(o['bilek'], math.degrees(K._aci(K._eksen(N, -b) @ R)[1]))
            if 'silah' + k in p: f1 = W['root'][:3, :3] @ birim(p['silah' + k]); o['silah_sapma'] = max(o['silah_sapma'], math.degrees(math.acos(np.clip(f1 @ (W['wr' + k][:3, :3] @ (K.EL_G * [1 if k == 'R' else -1, 1, 1])), -1, 1))))
            if k in Ro:
                hz = math.degrees(K._aci(Ro[k].T @ W['wr' + k][:3, :3])[1]) / dt
                if hz > o['el_donme_hizi']: o['el_donme_hizi'], o['hiz_ani'] = hz, t
            Ro[k] = W['wr' + k][:3, :3]
            sh, el, wr = (W[j + k][:3, 3] for j in ('sh', 'el', 'wr')); o['dirsek_en_dar'] = min(o['dirsek_en_dar'], math.degrees(math.acos(np.clip(birim(sh - el) @ birim(wr - el), -1, 1)))); o['omuz_kopma_mm'] = max(o['omuz_kopma_mm'], 1000 * float(np.linalg.norm((W['omz' + k] @ np.r_[0, 0, 0, 1])[:3] - sh)))
            h = (W['root'] @ np.r_[np.asarray(p.get('el' + k, EK['wr' + k][1])), 1])[:3]; o['el_sapma_mm'] = max(o['el_sapma_mm'], 1000 * float(np.linalg.norm(h - wr)))
        once = say
    return {k: round(float(v), 2) for k, v in o.items()}
