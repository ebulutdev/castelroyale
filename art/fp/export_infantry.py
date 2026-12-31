# Piyade (kılıçlı, okçu, paladin) → client/assets/fp/unit_<ad>.kfp + unit_<ad>_base|nrm|orm.webp
# Atlı ve Baş Komutan da buradan çıkar (tur=knight | commander; modeller art/gorsel/binek.py, klipler klip_at.py): binici ile at aynı ağda, tek iskelettedir.
#   blender -b --factory-startup -P art/fp/export_infantry.py -- tur=soldier [boy=1536] [cikti=klasör] [adim=klip|uzak]   (klip: yalnız animasyonu, uzak: yalnız orta, uzak ve gölge ağını yeniler)
# export_units.py'nin yerini bu beş birlikte alır.
#
# Yakın ağ: UV + pişmiş doku, köşe başına dört kemik (bnd = kemikler, wgt = ağırlıklar). Orta (lo), uzak (far) ve gölge (shade) ağlarını birlik_uzak.py ondan türetir, aynı dokuyu giyerler.
# Kurdun orta ağı buradan çıkar: köşe rengi, tek kemik (LO bütçesi yalnız onun içindir).
# Doku: base = takım dışı renk · team = takım kumaşının payı p (son renk = base + p²·1.6·sahip rengi) · nrm = normal · orm = AO, pürüz, metal
# Köşeler dinlenme pozunda durur, animasyon satırları deri matrisidir (dinlenme → poz); meta.skin = 1 bunu istemciye bildirir.
import os, sys, math, json, shutil, subprocess, time
BURA = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(BURA), 'gorsel'))
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import pisir as PS, onizle as O, asker as K, piyade as PY, klipler as KL, binek as BNK, klip_at as KA, at as AT, kurt as KU
from asker import AD, NO, EK
A = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:]); TUR = A['tur']; BOY = int(A.get('boy', 2048 if A['tur'] in ('knight', 'commander') else 1536)); CIK = A.get('cikti') or os.path.join(os.path.dirname(os.path.dirname(BURA)), 'client', 'assets', 'fp')
KURT = TUR.startswith('wolf'); BIN = TUR in ('knight', 'commander'); KOM = TUR == 'commander'; YAN = 3.0          # YAN: binici pişerken atın üstünden bu kadar yana alınır
KEMIK = KU.KEMIK if KURT else BNK.KEMIK if BIN else AD + ['kiris', 'ok']; NK = {k: i for i, k in enumerate(KEMIK)}; HI, LO = int(A.get('hi', 42000 if KOM else 14500 if KURT else 16500)), int(A.get('lo', 5200 if KOM else 1900 if BIN else 1500 if KURT else 1700)); OLCEK = {'wolf': .72, 'wolf_alpha': .93}[TUR] if KURT else 1 / 1.75 * (1.06 if TUR == 'paladin' else 1.14 if TUR == 'commander' else 1); TAKIM_K = 1.6
t0 = time.time(); sn = lambda: f'{time.time() - t0:.0f} sn'; adyol = lambda s: os.path.join(CIK, f'unit_{TUR}{s}')

# hücre: (üçgen payı, doku payı, sınıf [metal, pürüz kodu], düşük modeli veren parçalar, yalnız dokuya işleyen parçalar). Adlar önekle eşlenir.
HUCRE = {
    'bas': (1.7, 1.9, (0, .52), ('ten', 'goz'), ('kirpik', 'kas', 'sakal', 'sac', 'cene_kayis')),
    'migfer': (1.5, 1.6, (.94, .30), ('kubbe', 'burunluk', 'alinlik'), ('kusak', 'per', 'astar')), 'enselik': (1.0, 1.3, (.80, .50), ('enselik',), ()),
    'ustluk': (1.25, 1.25, (0, .86), ('ustluk',), ()), 'zincir': (.9, 1.1, (.80, .50), ('zincir',), ()), 'kapitone': (.9, 1.0, (0, .86), ('kapitone',), ()), 'pantolon': (.7, .8, (0, .86), ('pantolon',), ()),
    'kemer': (.7, 1.1, (0, .62), ('kemer',), ('toka', 'dil', 'kemer_uc')), 'kese': (.7, 1.0, (0, .62), ('kese',), ('kese_kapak', 'kese_dugme')), 'kin': (.7, 1.0, (0, .62), ('kin',), ('kb',)),
    'cizmeR': (.9, 1.0, (0, .62), ('cizmeR', 'tabanR'), ('kayis0R', 'kayis1R', 'ktoka0R', 'ktoka1R')), 'cizmeL': (.9, 1.0, (0, .62), ('cizmeL', 'tabanL'), ('kayis0L', 'kayis1L', 'ktoka0L', 'ktoka1L')),
    'kollukR': (1.0, 1.4, (0, .62), ('kollukR',), ('cubukR', 'cpR', 'kolkayisR', 'ktkR')), 'kollukL': (.9, 1.2, (0, .62), ('kollukL',), ('cubukL', 'cpL', 'kolkayisL', 'ktkL')),
    'elR': (1.5, 1.5, (0, .62), ('elR',), ()), 'elL': (1.3, 1.3, (0, .62), ('elL',), ()),
    'namlu': (.8, 1.3, (.94, .30), ('namlu',), ()), 'balcak': (1.0, 1.4, (.95, .36), ('balcak', 'kabza', 'topuz'), ()), 'kalkan': (1.0, 1.15, (0, .74), ('kalkan', 'cember'), ('kp',)), 'kulp': (.5, .8, (0, .62), ('kulp',), ()),
    'dizlikR': (.9, 1.2, (.94, .30), ('dizlikR',), ('dkayisR',)), 'dizlikL': (.9, 1.2, (.94, .30), ('dizlikL',), ('dkayisL',)), 'omuzluk': (1.0, 1.3, (.94, .30), ('omuzluk',), ()), 'pelerin': (.9, .85, (0, .86), ('pelerin',), ()),
    'yay': (1.1, 1.4, (0, .74), ('yay', 'yay_sap', 'yay_uc'), ()), 'kiris': (.35, .5, (0, .86), ('kiris',), ()), 'okluk': (.8, 1.0, (0, .62), ('okluk',), ('ok_kusak',)), 'dok': (.55, .8, (0, .74), ('dok', 'dtuy'), ()), 'ok': (.6, .8, (0, .74), ('ok', 'ok_uc', 'ok_tuy'), ()),
}

CELIK, YUN, DERI = (.94, .30), (0, .86), (0, .62)
if BIN:
    yan = lambda *a: {t: tuple(x + t for x in a) for t in 'RL'}
    KOLD, KOLK = yan('pazu', 'dirseklik', 'kanat', 'onkol', 'huni'), yan('kpazu', 'kdirseklik', 'kkanat', 'konkol', 'khuni', 'kanatper', 'onkolper'); BACD, BACK = yan('baldir', 'demirayak', 'butluk', 'dizcanak', 'dizek', 'dizkanat', 'mahmuz'), yan('kbaldir', 'kbutluk', 'kdizcanak', 'kdizek', 'kdizkanat', 'mentese', 'dizper'); ELD = yan('el', 'elsirt', 'parmak', 'basparmak')
    HUCRE = {'at': (2.4, 1.15, (0, .55), ('at', 'goz'), ()), 'kil': (1.0, .95, (0, .70), ('yele', 'kuyruk'), ()), 'ortu': (1.5, 1.15, YUN, ('ortu',), ()), 'eyer': (.8, .8, DERI, ('eyer', 'uzkayis'), ('eyerkas',)), 'uzengi': (.5, .7, (.95, .36), ('uzengi',), ()),
        'kosum': (.5, 1.0, DERI, ('burunluk', 'alinkayis', 'yanak', 'dizgin', 'gem'), ()), 'alinz': (1.1, 1.3, CELIK, ('alinzirhi', 'cicek'), ()), 'attug': (.5, .7, YUN, ('attug',), ()),
        'migfer': (1.6, 1.8, CELIK, ('kubbe', 'siper', 'tac'), ('altkusak', 'mil', 'tugyuva', 'astar')), 'ic': (.3, .3, YUN, ('boyunic',), ()), 'tug': (.6, .8, YUN, ('tug',), ()), 'gogus': (1.3, 1.45, CELIK, ('gogus', 'boyunluk', 'etekplaka'), ('kboyunluk', 'ketekplaka')), 'omuzluk': (1.0, 1.2, CELIK, ('omuzluk',), ('komuzluk', 'ompercin')),
        'zincir': (.8, 1.0, (.80, .50), ('zincir', 'kolici'), ()), 'pantolon': (.5, .6, YUN, ('pantolon',), ()), 'ustluk': (1.2, 1.2, YUN, ('ustluk',), ()), 'kemer': (.6, 1.0, DERI, ('kemer',), ('toka', 'dil', 'kemer_uc')), 'kese': (.5, .8, DERI, ('kese',), ('kese_kapak', 'kese_dugme')), 'kusak': (.8, .9, YUN, ('kusak',), ()), 'pelerin': (1.0, .85, YUN, ('pelerin',), ()),
        **{'kol' + t: (1.0, 1.25, CELIK, KOLD[t], KOLK[t]) for t in 'RL'}, **{'el' + t: (1.1, 1.2, CELIK, ELD[t], ('kelsirt' + t,)) for t in 'RL'}, **{'bacak' + t: (1.0, 1.15, CELIK, BACD[t], BACK[t]) for t in 'RL'},
        'mizrak': (.7, .9, (0, .74), ('mizrak',), ()), 'mizrakuc': (.9, 1.2, CELIK, ('mizrakuc', 'bilezik'), ()), 'flama': (.8, 1.0, YUN, ('flama',), ()), 'namlu': (.8, 1.2, CELIK, ('namlu',), ()), 'balcak': (1.0, 1.3, (.95, .36), ('balcak', 'kabza', 'topuz'), ()), 'kalkan': (1.0, 1.15, (0, .74), ('kalkan', 'cember'), ('kp',)), 'kulp': (.5, .8, DERI, ('kulp',), ())}
else:
    yan = lambda *a: {t: tuple(x + t for x in a) for t in 'RL'}
    HUCRE.update({'migB': (1.0, 1.2, CELIK, ('mb_kubbe', 'mb_alinlik'), ('mb_kusak', 'mb_per', 'mb_astar', 'mb_hac')), 'migC': (1.0, 1.2, CELIK, ('mc_kubbe', 'mc_alinlik'), ('mc_kusak', 'mc_per')), 'baslik': (1.0, 1.1, YUN if TUR == 'archer' else (.80, .50), ('baslik',), ()), 'brig': (1.2, 1.2, YUN, ('by_brig',), ('by_brigper',)), 'bicak': (.5, .8, DERI, ('bkin', 'bsap'), ('bbalcak',)),
        'balta': (.8, 1.2, CELIK, ('balta_agiz', 'balta_sap'), ()), 'gurz': (.8, 1.1, CELIK, ('gurz_bas', 'gurz_sap', 'gurz_yaprak'), ()), 'kalkanY': (.8, 1.0, (0, .74), ('ky_tahta', 'ky_cember', 'ky_gobek'), ()), 'kalkanD': (.8, 1.0, (0, .74), ('kd_tahta', 'kd_cember'), ())})
    if TUR == 'paladin':
        [HUCRE.pop(k) for k in ('kollukR', 'kollukL', 'dizlikR', 'dizlikL', 'cizmeR', 'cizmeL', 'elR', 'elL')]; a_, b_, c_, d_ = yan('pazu', 'dirseklik', 'kanat', 'onkol', 'huni'), yan('kpazu', 'kdirseklik', 'kkanat', 'konkol', 'khuni', 'kanatper', 'onkolper'), yan('baldir', 'demirayak', 'butluk', 'dizcanak', 'dizek', 'dizkanat', 'mahmuz'), yan('kbaldir', 'kbutluk', 'kdizcanak', 'kdizek', 'kdizkanat', 'mentese', 'dizper'); e_ = yan('el', 'elsirt', 'parmak', 'basparmak')
        HUCRE.update({'migfer': (1.2, 1.4, CELIK, ('kubbe',), ('altkusak', 'tugyuva', 'astar')), 'siper': (1.2, 1.5, CELIK, ('siper',), ('mil',)), 'tug': (.5, .7, YUN, ('tug',), ()), 'gogus': (1.1, 1.3, CELIK, ('gogus', 'etekplaka'), ('ketekplaka',)), 'boyunluk': (.8, 1.0, CELIK, ('boyunluk',), ('kboyunluk',)), 'omuzluk': (1.0, 1.2, CELIK, ('omuzluk',), ('komuzluk', 'ompercin')),
            **{'kol' + t: (1.0, 1.2, CELIK, a_[t], b_[t]) for t in 'RL'}, **{'el' + t: (1.1, 1.2, CELIK, e_[t], ('kelsirt' + t,)) for t in 'RL'}, **{'bacak' + t: (1.0, 1.1, CELIK, c_[t], d_[t]) for t in 'RL'}})
if KURT:          # kürk kartları (kart) 6 üçgenlik şerittir; telleri (kurk) dokuya, boşluğu team dokusuna maske olarak pişer
    HUCRE = {'govde': (2.4, 1.7, (0, .80), ('govde',), ()), 'goz': (.5, .8, (0, .25), ('goz',), ()), 'cene': (.8, 1.4, (0, .70), ('cene', 'dil'), ()), 'dis': (.6, .7, (0, .40), ('disbas', 'discene'), ()), 'tirnak': (.3, .5, (0, .50), ('tirnakff', 'tirnakhf'), ()), 'kurk': (0, 1.0, (0, .80), ('kart',), ('kurk',))}
KOD = {} if BIN or KURT else PY.CESIT[TUR]          # hücre → görünürlük kodu (piyade.py)
ATIN = ('at', 'kil', 'ortu', 'eyer', 'uzengi', 'kosum', 'alinz', 'attug'); KUMAS = ('ustluk', 'pelerin', 'kalkan', 'ortu', 'tug', 'attug', 'kusak', 'flama', 'mizrak', 'brig', 'kalkanY', 'kalkanD')


def hucre(ad):
    """Nesne adı → (hücre, düşük modele girer mi)"""
    q = ad[len(TUR) + 1:] if ad.startswith(TUR + '_') else ad.split('_', 1)[1] if ad.startswith('kirmizi_') else ad; q = q.split('.0')[0] if q.count('.0') and not q.startswith('cp') else q; y = q[-1] if q[-1] in 'RL' else ''; g = q[:-1] if y else q; g0 = g.rstrip('0123456789.-')
    for tam in (q, g0 + y, g0):
        for h, (_, _, _, dus, doku) in HUCRE.items():
            if tam in dus: return h, True
            if tam in doku: return h, False
    return None, False


def agirliklar(me, gad, n=4):
    """Köşe → en ağır n kemik ve ağırlık (0..255, toplam 255)"""
    B, W = np.zeros((len(me.vertices), n), np.int32), np.zeros((len(me.vertices), n), np.float64)
    for i, v in enumerate(me.vertices):
        g = sorted(((x.weight, NK[gad[x.group]]) for x in v.groups if x.weight > .004 and x.group < len(gad)), reverse=True)[:n]
        for j, (w, b) in enumerate(g): B[i, j], W[i, j] = b, w
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9); Q = np.floor(W * 255); Q[np.arange(len(Q)), 0] += 255 - Q.sum(1); return B.astype(np.uint8), Q.astype(np.uint8)


def kil(o, en_cok, kal):
    """Kıl eğrileri → ince üçgen çubuk ağı (dokuya pişer)"""
    d = o.data; P = np.empty(len(d.points) * 3, np.float32); d.points.foreach_get('position', P); P = P.reshape(-1, 3); ilk = np.array([c.first_point_index for c in d.curves]); say = np.array([c.points_length for c in d.curves]); r = np.random.default_rng(1); sec = r.permutation(len(ilk))[:en_cok]; V, F = [], []; M_ = np.array(o.matrix_world)
    P = P @ M_[:3, :3].T + M_[:3, 3]
    for c in sec:
        q = P[ilk[c]:ilk[c] + say[c]][::max(1, say[c] // 6)]
        if len(q) < 2: continue
        t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9; a = np.cross(t, [.3, .5, .81]); a /= np.linalg.norm(a, axis=1)[:, None] + 1e-9; b = np.cross(t, a); b0 = len(V) * 1
        for i in range(len(q)):
            kr = kal * (1 - .6 * i / len(q))
            for w in (0, 2.094, 4.189): V.append(q[i] + (a[i] * math.cos(w) + b[i] * math.sin(w)) * kr)
        for i in range(len(q) - 1):
            for j in range(3): k = (j + 1) % 3; F.append((b0 + i * 3 + j, b0 + i * 3 + k, b0 + i * 3 + 3 + k, b0 + i * 3 + 3 + j))
    me = bpy.data.meshes.new('kil'); me.from_pydata([tuple(map(float, v)) for v in V], [], F); n = bpy.data.objects.new(o.name.split('.')[0], me); KOL.objects.link(n); m = bpy.data.materials.new('kil'); m.use_nodes = True; bs = m.node_tree.nodes['Principled BSDF']; renk = kil_rengi(o); bs.inputs['Base Color'].default_value = (*renk, 1); bs.inputs['Roughness'].default_value = .7; me.materials.append(m); return n


def kil_rengi(o):
    a = o.material_slots[0].material.name.replace('KI_kil_', '').split('_'); return [min(.5, float('.'.join(x.split('.')[:2])) * 1.9 + .006) for x in a[:3]]


def temiz(me):
    for k in [x.name for x in me.attributes if not x.is_required and not x.is_internal]:
        if k in me.attributes: me.attributes.remove(me.attributes[k])
    me.materials.clear()


# ================================================================ klipler
def klipler():
    """→ (kare × kemik × 3×4), klip tablosu. Ölümde ve vuruşta en alçak nokta yere oturtulur."""
    F = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]]); Fi = np.linalg.inv(F); satir, bilgi, at = [], {}, 0; gL, KR, YON = K.EK['esyaL'][1], None, None
    if TUR == 'archer':
        m, f = K.EL_M * [-1, 1, 1], K.EL_G * [-1, 1, 1]; a = K.birim(K.EL_A * [-1, 1, 1] - f * (K.EL_G @ K.EL_A)); KR, YON = gL - a * .165, a
    V, B, W = YER; oturt = lambda Z, y, k=1.0: min(float(np.percentile(Z, y)) * k, float(Z.min()) + .008)          # atlı ve kurt ölümü: gövde yere oturur, hiçbir nokta 8 mm'den derine girmez
    if KURT:
        for ad, c in KU.KLIP.items():
            for x in np.arange(c['n']) / (c['n'] if c['loop'] else c['n'] - 1):
                S_ = KU.matrisler(c['f'](float(x))); S = np.stack([S_[k] for k in KEMIK])
                if ad == 'death': S[:, 2, 3] -= oturt(np.einsum('vk,vkj,vj->v', W, S[B][:, :, 2, :], np.c_[V, np.ones(len(V))]), .4, float(K.ss(.10, .30, x)))
                q = F @ S @ Fi; q[:, :3, 3] *= OLCEK; satir.append(q[:, :3, :])
            bilgi[ad] = dict(at=at, n=c['n'], loop=bool(c['loop']), dur=c['dur'], hit=c.get('hit')); at += c['n']
        return np.array(satir, np.float32), bilgi
    if BIN:
        binici = B[:, 0] < NK['pel2'] + 1
        for ad, c in KA.KLIP[TUR].items():
            for x in np.arange(c['n']) / (c['n'] if c['loop'] else c['n'] - 1):
                a_, b_, kok = c['f'](float(x)); S_ = BNK.matrisler(a_, b_, kok); S = np.stack([S_[k] for k in KEMIK])
                if ad == 'death':          # at hep yere oturur; binici yalnız toprağa girerse kaldırılır, sonunda o da oturur
                    Z = np.einsum('vk,vkj,vj->v', W, S[B][:, :, 2, :], np.c_[V, np.ones(len(V))]); ai, bi = (oturt(Z[m], .3) for m in (~binici, binici)); son = K.ss(.72, .82, x); S[NK['at']:, 2, 3] -= ai; S[:NK['pel2'] + 1, 2, 3] += max(0, -bi) if bi < 0 else -bi * son
                q = F @ S @ Fi; q[:, :3, 3] *= OLCEK; satir.append(q[:, :3, :])
            bilgi[ad] = dict(at=at, n=c['n'], loop=bool(c['loop']), dur=c['dur'], hit=c.get('hit'), **{k: round(c[k] * OLCEK, 3) for k in ('yol', 'itis') if k in c}); at += c['n']
        return np.array(satir, np.float32), bilgi
    for ad, c in KL.KLIP[TUR].items():
        u = np.arange(c['n']) / (c['n'] if c['loop'] else c['n'] - 1); once = None
        for x in u:
            p = dict(c['f'](float(x))); kr, ok = p.pop('kiris', 0), p.pop('ok', 0); M_ = K.coz(p); S = np.stack([M_[k] @ K._m4(None, -EK[k][1]) for k in AD] + [np.eye(4)] * 2)
            if KR is not None:
                el = S[NO['esyaR']]; ka = (M_['esyaR'] @ np.r_[0, 0, 0, 1])[:3] + 0; yy = S[NO['esyaL']]; sak = (yy @ np.r_[gL, 1])[:3]; geri = ka if kr else (yy @ np.r_[KR, 1])[:3]
                S[NK['kiris']] = K._m4(None, geri - KR); kr and None
                if ok:
                    if kr: d1 = K.birim(sak + yy[:3, :3] @ (YON * 0) - geri); R = K._cer(d1, yy[:3, :3] @ (K.EL_G * [-1, 1, 1])) @ K._cer(YON, K.EL_G * [-1, 1, 1]).T; S[NK['ok']] = K._m4(R, geri) @ K._m4(None, -KR)
                    else: g1 = el[:3, :3] @ (K.EL_G); R = K._cer(-g1 if x < .2 else g1, el[:3, :3] @ K.EL_A) @ K._cer(YON, K.EL_G * [-1, 1, 1]).T; S[NK['ok']] = K._m4(R, ka) @ K._m4(None, -(KR + YON * .06))
                else: S[NK['ok']] = K._m4(np.eye(3) * 1e-4, sak)
            else: S[NK['kiris']] = S[NK['ok']] = K._m4(np.eye(3) * 1e-4)
            if ad.startswith('death') or ad == 'attack':          # yere gömülme ya da havada kalma düzeltilir
                Z = np.einsum('vk,vkj,vj->v', W, S[B][:, :, 2, :], np.c_[V, np.ones(len(V))]); al = float(np.percentile(Z, .25)); kay = -al if ad.startswith('death') else max(0, -al - .004); S[:, 2, 3] += kay
            q = F @ S @ Fi; q[:, :3, 3] *= OLCEK; satir.append(q[:, :3, :])
        bilgi[ad] = dict(at=at, n=c['n'], loop=bool(c['loop']), dur=c['dur'], hit=c.get('hit'), **{k: round(c[k] * OLCEK, 3) for k in ('yol', 'itis') if k in c}); at += c['n']
    return np.array(satir, np.float32), bilgi


def hizlar(bilgi):
    """→ (oyun ölçeğinde m/sn, tempo ve koşunun başladığı hız). Klibin bir çevrimde aldığı yoldan hesaplanır; klip_yenile.py de bunu çağırır"""
    BY = (KU if KURT else KA if BIN else KL).BOY; w = {k: round(BY[k] * OLCEK / bilgi[k]['dur'], 3) for k in ('walk', 'trot', 'run') if k in BY and k in bilgi}
    return w, dict(runFrom=4.2, trotFrom=1.4) if BIN else dict(runFrom=round(w['trot'] * 1.45, 3), trotFrom=round(w['walk'] * 1.35, 3)) if KURT else dict(runFrom=2.1, trotFrom=1.35) if 'trot' in w else dict(runFrom=1.7)


def paket_yaz(hi, lo, diz, clips, kare):
    pk = PS.Paket()
    for k, a in diz.items(): pk.koy(k, a)
    an, bilgi = clips; pk.koy(f'{TUR}.anim', an); w, esik = hizlar(bilgi); bs, by, bm_ = (('bas', 'cene'), KU.EKLEM['n2'][1], KU.EKLEM['bas'][1]) if KURT else (('head', 'migfer'), EK['neck'][1] + np.array([0, .004, .030]), K.v3(0, .005, 1.640))
    pk.meta['units'] = {TUR: dict(hi=hi, lo=lo, bones=KEMIK, frames=len(an), clips=bilgi, speed=w, skin=1, **(dict(at=1) if BIN else dict(at=1, fur=1) if KURT else {}), **esik, team=TAKIM_K, head=[NK[k] for k in bs], neck=[float(v) for v in PS.three(by[None] * OLCEK)[0]], headAt=[float(v) for v in PS.three(bm_[None] * OLCEK)[0]])}
    os.makedirs(CIK, exist_ok=True); pk.yaz(adyol('.kfp')); print('PAKET', TUR, hi, lo, 'kare', len(an), f'{os.path.getsize(adyol(".kfp")) / 1e6:.2f} MB', sn(), flush=True)


def uzak():
    """Yalnız kurt: paketteki orta ağı bütçesine (LO) indirir. Asker ve atlıda kullanılmaz: ortak bütçe küçük kapalı parçalara gider, bacak ve örtü yok olur. Kırıntılar atılır, katmanlar kaynar; renk, malzeme ve kemik en yakın eski yüzden alınır. Silah ve kalkan ayrı sadeleşir."""
    m, al = PS.Paket.oku(adyol('.kfp')); u = m['units'][TUR]; on = f'{TUR}.lo.'; P = al(on + 'pos').reshape(-1, 3).astype(np.float32) / 32767 * u['lo']['ext']; I = al(on + 'idx').reshape(-1, 3).astype(int); C, X = al(on + 'col').reshape(-1, 3), al(on + 'ext').reshape(-1, 4); X = np.c_[X, al(on + 'kod') if on + 'kod' in m['arrays'] else np.zeros(len(X), np.uint8)]; n0 = len(I)
    esya = np.isin(X[:, 0], [NK[k] for k in ('esyaR', 'esyaL', 'kalkanL', 'kalkanR', 'kiris', 'ok', 'dizgin') if k in NK]); Pn, Nn, Cn, Xn = [], [], [], []
    grup_ = [(int(e), int(kd)) for e in (0, 1) for kd in np.unique(X[:, 4])]
    for par, kd in grup_:
        F = I[(esya[I[:, 0]] == bool(par)) & (X[I[:, 0], 4] == kd)]
        if not len(F): continue
        TUM = I; I = F; eski = BVHTree.FromPolygons([Vector(map(float, v)) for v in P], I.tolist())
        hedef = int(LO * .20) if par else int(LO * .80 * len(F) / max(1, (~esya[TUM[:, 0]]).sum())); km, kc = np.unique(np.round(P[F.ravel()], 5), axis=0, return_inverse=True); kc = kc.ravel().reshape(-1, 3); me = bpy.data.meshes.new('u'); me.from_pydata(km.tolist(), [], [t for t in kc.tolist() if len(set(t)) == 3]); o = bpy.data.objects.new('u', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
        if not par:
            bm = bmesh.new(); bm.from_mesh(me); gor, kir = set(), []
            for v in bm.verts:
                if v in gor: continue
                yig, g = [v], [v]; gor.add(v)
                while yig:
                    for e in yig.pop().link_edges:
                        for y in e.verts:
                            if y not in gor: gor.add(y); g.append(y); yig.append(y)
                if np.ptp(np.array([x.co for x in g]), 0).max() < .034: kir += g
            bmesh.ops.delete(bm, geom=kir, context='VERTS'); bm.to_mesh(me); bm.free()
        for i in range(7):
            k = len(o.data.polygons)
            if k <= hedef * 1.06: break
            if i and not par and len(F) > 90: q = o.modifiers.new('w', 'WELD'); q.merge_threshold = .0035 * 1.35 ** i; bpy.ops.object.modifier_apply(modifier='w'); k = len(o.data.polygons)
            q = o.modifiers.new('d', 'DECIMATE'); q.ratio = min(1, hedef / k); q.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
        me = o.data; me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(74)); me.calc_loop_triangles(); kemik = []
        for v in me.vertices:          # kemik köşe başına tek: yoksa ortak köşede yırtılır
            _, _, f, _ = eski.find_nearest(v.co); t = I[f]; kemik.append(int(X[t[np.argmin(np.linalg.norm(P[t] - np.array(v.co), axis=1))], 0]))
        nn = [tuple(x.vector) for x in me.corner_normals]
        for t in me.loop_triangles:
            M_ = t.center; g = t.normal
            for l, vi in zip(t.loops, t.vertices):
                c = me.vertices[vi].co; h = c.lerp(M_, .22); a_ = eski.find_nearest_range(h, .02); a_ = [x for x in a_ if x[1].dot(g) > .3] or [eski.find_nearest(h)]; a_.sort(key=lambda x: x[3]); e = I[a_[0][2]]; j = e[np.argmin(np.linalg.norm(P[e] - np.array(h), axis=1))]
                yk = [I[x[2]][0] for x in a_[:9] if X[I[x[2]][0], 3] == X[j, 3] and abs(int(X[I[x[2]][0], 1]) - int(X[j, 1])) < 40] or [j]; Pn.append(tuple(c)); Nn.append(nn[l]); Cn.append(np.mean([C[y] for y in yk], 0) if len(yk) > 2 else C[j]); Xn.append((kemik[vi], *X[j, 1:]))
        bpy.data.objects.remove(o); I = TUM
    Pn = np.array(Pn, np.float32); ext = float(np.abs(Pn).max()); q = np.concatenate([np.round(Pn / ext * 32767), np.clip(np.round(np.array(Nn) * 127), -127, 127), np.round(np.array(Cn)), np.array(Xn)], 1).astype(np.int32); _, ilk, ters = np.unique(q, axis=0, return_index=True, return_inverse=True); t_ = ters.ravel().reshape(-1, 3); t_ = t_[(t_[:, 0] != t_[:, 1]) & (t_[:, 1] != t_[:, 2]) & (t_[:, 0] != t_[:, 2])]; q = q[ilk]
    diz = {k: al(k) for k in m['arrays'] if not k.startswith(on) and not k.endswith('.anim')}; diz[on + 'pos'] = q[:, :3].astype(np.int16); diz[on + 'nrm'] = q[:, 3:6].astype(np.int8); diz[on + 'idx'] = t_.ravel().astype(np.uint16); diz[on + 'col'] = q[:, 6:9].astype(np.uint8); diz[on + 'ext'] = q[:, 9:13].astype(np.uint8); diz[on + 'kod'] = q[:, 13].astype(np.uint8)
    u['lo'] = dict(ext=ext, verts=len(ilk), tris=len(t_)); pk = PS.Paket()
    for k, a in diz.items(): pk.koy(k, a)
    pk.koy(f'{TUR}.anim', al(f'{TUR}.anim')); m.pop('arrays'); pk.meta.update(m); pk.yaz(adyol('.kfp')); print('UZAK', TUR, n0, '→', len(t_), 'üçgen', sn(), flush=True)


def turet():
    """Orta, uzak ve gölge ağını yakın ağdan türetir (kurtta uzak ve gölgeyi orta ağdan). Blender'ın Python'unda scipy ve PIL yoktur: sistemdekiyle koşar."""
    subprocess.run([shutil.which('python') or 'python', os.path.join(BURA, 'birlik_uzak.py'), TUR, f'kaynak={CIK}', f'cikti={CIK}'], check=True, env={k: v for k, v in os.environ.items() if not k.startswith('PYTHON')})


bpy.ops.wm.read_factory_settings(use_empty=True)
if A.get('adim') == 'uzak': turet(); sys.exit()
if A.get('adim') == 'klip':
    m, al = PS.Paket.oku(adyol('.kfp')); u = m['units'][TUR]; on = f'{TUR}.hi.'; YER = (PS.blend(al(on + 'pos').reshape(-1, 3).astype(np.float32) / 32767 * u['hi']['ext']) / OLCEK, al(on + 'bnd').reshape(-1, 4).astype(int), al(on + 'wgt').reshape(-1, 4) / 255.0)
    paket_yaz(u['hi'], u['lo'], {k: al(k) for k in m['arrays'] if not k.endswith('.anim')}, klipler(), 0); turet(); sys.exit()

KOL = bpy.data.collections.new('br'); bpy.context.scene.collection.children.link(KOL); O.motor(64, 64, 16); T_ = BNK.kur(TUR, KOL, vox=float(A.get('vox', .0032))) if BIN else None; a = T_.b if BIN else KU.kur(TUR, KOL, vox=float(A.get('vox', .0028)), pis=True) if KURT else PY.kur(TUR, KOL, vox=float(A.get('vox', .0028))); bpy.context.view_layer.update()
if BIN:
    for o in a.N.values(): o.matrix_world = Matrix.Translation((YAN, 0, 0)) @ o.matrix_world
bpy.context.view_layer.update(); print('KURULDU', TUR, sn(), flush=True)
grup = {h: ([], []) for h in HUCRE}
for o in list(KOL.objects):
    if o.type not in ('MESH', 'CURVES'): continue
    h, d = hucre(o.name)
    if h is None: print('ATLANDI', o.name); continue
    if o.type == 'CURVES': o2 = kil(o, 9000 if 'sakal' in o.name or 'sac' in o.name else 700, .00042 if 'sakal' in o.name else .00030); o.hide_render = True; o = o2
    for m in o.modifiers:
        if m.type in ('ARMATURE', 'CORRECTIVE_SMOOTH'): m.show_viewport = m.show_render = False
    grup[h][0 if d else 1].append(o)
grup = {h: g for h, g in grup.items() if g[0]}; HAD = list(grup); print('HÜCRE', {h: (len(g[0]), len(g[1])) for h, g in grup.items()}, flush=True); bpy.context.view_layer.update(); 
KAL = [m for g in grup.values() for l in g for o in l for m in o.modifiers if m.type == 'SOLIDIFY']          # sac ve kumaş tek katlıdır: kalınlığı yalnız pişen modelde
for m in KAL: m.show_viewport = False
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()

# --- düşük model: parça parça ara çözünürlük → görünmeyen yüz atılır → son bütçe
ara = []
for h in HAD:
    for o in grup[h][0]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world); temiz(me); d = bpy.data.objects.new('d_' + o.name, me); KOL.objects.link(d)
        for g in o.vertex_groups: d.vertex_groups.new(name=g.name)
        n = len(me.polygons); hd = {'at': 30000, 'ortu': 16000, 'pelerin': 9000}.get(h, 6000) if BIN else {'govde': 40000, 'kurk': 1e9}.get(h, 6000) if KURT else 6000; w = d.modifiers.new('w', 'WELD') if h != 'kurk' else None
        if w: w.merge_threshold = 1.5e-4
        if n > hd: q = d.modifiers.new('d', 'DECIMATE'); q.ratio = hd / n; q.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = d
        for m in list(d.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        if h == 'siper' or BIN and h == 'migfer' or TUR == 'paladin' and h == 'migB':          # göz yarığı ve nefes delikleri dokudadır: sac kapalı kalır
            bm = bmesh.new(); bm.from_mesh(d.data); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=170); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(d.data); bm.free()
        ara.append((h, d, [g.name for g in d.vertex_groups])); print('ARA', o.name, n, '→', len(d.data.polygons), sn(), flush=True)
def agac_kur(L):
    V, F = [], []
    for d in L: k = len(V); V += [v.co[:] for v in d.data.vertices]; F += [[k + i for i in p.vertices] for p in d.data.polygons]
    return BVHTree.FromPolygons(V, F) if F else None
AGAC = {kd: agac_kur([d for h, d, _ in ara if KOD.get(h, 0) == kd]) for kd in {KOD.get(h, 0) for h, _, _ in ara}}; acik = lambda kd, b, g: not kd or bool(kd & 7 & (g if 7 < kd < 16 else b)); BIRLESIM = [(b, g) for b in (1, 2, 4) for g in (1, 2)] if KOD else [(1, 1)]
r = np.random.default_rng(2); YONLER = r.normal(size=(26, 3)); YONLER /= np.linalg.norm(YONLER, axis=1)[:, None]; top_ = at = 0
for h, d, _ in ara:
    if KURT or h in ('namlu', 'balcak', 'balta', 'gurz', 'kalkan', 'kalkanY', 'kalkanD', 'yay', 'kiris', 'ok', 'pelerin', 'dok', 'ortu', 'kil', 'kosum', 'attug', 'tug', 'kusak', 'flama', 'mizrak', 'mizrakuc', 'uzengi'): continue
    bm = bmesh.new(); bm.from_mesh(d.data); sil = []; kis = (.12 if h in ('at', 'eyer') else .20) if BIN else .11 if h in ('pantolon', 'kapitone', 'zincir') else .05          # etek altı bacak hareketinde görünür: orada yalnız yapışık örtü sayılır
    for f in bm.faces:
        c, n = f.calc_center_median(), f.normal; ac = 0
        if BIN and h == 'at' and (c.z < .98 or c.y > .55): continue
        if not BIN and h == 'pantolon' and c.z < .72 or h == 'kapitone' and c.z < .66: continue
        say = {k: 0 for k in BIRLESIM if acik(KOD.get(h, 0), *k)}          # görünen her başlık-gövde birleşimi ayrı sayılır: birinde görünen yüz kalır
        for y in YONLER:
            y = Vector(y) if n.dot(Vector(y)) > 0 else -Vector(y)
            if n.dot(y) < .12: continue
            if AGAC[0].ray_cast(c + n * .0009, y, kis)[0] is not None: continue
            dol = {kd: t.ray_cast(c + n * .0009, y, kis)[0] is not None for kd, t in AGAC.items() if kd}
            for k in say: say[k] += not any(v and acik(kd, *k) for kd, v in dol.items())
            ac = max(say.values())
            if ac >= 2: break
        if ac < 2: sil.append(f)
    top_ += len(bm.faces); at += len(sil); bmesh.ops.delete(bm, geom=sil, context='FACES'); bm.to_mesh(d.data); bm.free()
print('GÖRÜNMEYEN', at, '/', top_, sn(), flush=True); ara = [x for x in ara if len(x[1].data.polygons)]
alan = np.array([sum(p.area for p in d.data.polygons) for _, d, _ in ara]); pay = np.array([HUCRE[h][0] for h, _, _ in ara]) * np.maximum(alan, 2e-4) ** .56; n = np.array([len(d.data.polygons) for _, d, _ in ara]); lo_, hi_ = 0, 1e7
for _ in range(60): c = (lo_ + hi_) / 2; lo_, hi_ = (c, hi_) if np.minimum(n, np.maximum(24, c * pay)).sum() < HI - (n[pay == 0].sum() if KURT else 0) else (lo_, c)
for (h, d, _), hd in zip(ara, np.maximum(24, lo_ * pay)):
    for _ in range(3 * (h != 'kurk')):
        k = len(d.data.polygons)
        if k <= hd * 1.04: break
        q = d.modifiers.new('d', 'DECIMATE'); q.ratio = hd / k; q.use_collapse_triangulate = True; q.use_symmetry = False; bpy.context.view_layer.objects.active = d; bpy.ops.object.modifier_apply(modifier='d')
    d.data.polygons.foreach_set('use_smooth', np.ones(len(d.data.polygons), bool)); d.data.set_sharp_from_angle(angle=math.radians(62))
BN, WG, HU = [], [], []
for h, d, gad in ara: b_, w_ = agirliklar(d.data, gad); BN.append(b_); WG.append(w_); HU += [HAD.index(h)] * len(b_)
BN, WG, HU = np.concatenate(BN), np.concatenate(WG), np.array(HU)
def tek_kemik(h, ad): m = HU == HAD.index(h); BN[m] = 0; WG[m] = 0; BN[m, 0] = NK[ad]; WG[m, 0] = 255
if TUR == 'archer': tek_kemik('ok', 'ok')

# --- UV: parça başına aç, doku payıyla ölçekle, birlikte yerleştir
for h, d, _ in ara:
    me = d.data; me.uv_layers.new(name='UVMap'); PS._sec([d], d); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0, area_weight=.4, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    me.calc_loop_triangles(); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2); L = np.array([t.loops for t in me.loop_triangles]); ua = np.abs(np.cross(U[L[:, 1]] - U[L[:, 0]], U[L[:, 2]] - U[L[:, 0]])).sum() / 2; U *= math.sqrt(sum(p.area for p in me.polygons) / max(ua, 1e-9)) * HUCRE[h][1] * .2; me.uv_layers[0].data.foreach_set('uv', U.ravel())
L = [d for _, d, _ in ara]; PS._sec(L, L[0]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', shape_method=A.get('sekil', 'CONVEX'), margin_method='FRACTION', margin=2.5 / BOY); bpy.ops.object.mode_set(mode='OBJECT')
with bpy.context.temp_override(active_object=L[0], object=L[0], selected_objects=L, selected_editable_objects=L): bpy.ops.object.join()
tek = L[0]; tek.vertex_groups.clear(); print('DÜŞÜK', len(tek.data.polygons), 'üçgen', sn(), flush=True)

for m in KAL: m.show_viewport = True
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
# --- pişirme: hücreler birbirinden uzaklaştırılır (PS._pisir parça listesi hücre başına tek nesne ister → kaynaklar hücre başına birleşir)
kaynak = []
for h in HAD:
    Q = []
    for o in grup[h][0] * (h != 'kurk') + grup[h][1]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world); q = bpy.data.objects.new('k_' + o.name, me); KOL.objects.link(q); Q.append(q)
    if len(Q) > 1:
        with bpy.context.temp_override(active_object=Q[0], object=Q[0], selected_objects=Q, selected_editable_objects=Q): bpy.ops.object.join()
    kaynak.append(Q[0]); Q[0].vertex_groups.clear()
for o in [o for g in grup.values() for l in g for o in l]: bpy.data.objects.remove(o)
P0 = np.array([v.co[:] for v in tek.data.vertices], np.float32); bpy.context.view_layer.update(); MES = float(A.get('mesafe', .016)); K1 = PS._pisir(kaynak, tek, HU, BOY, MES, gecis=[[acik(KOD.get(h, 0), *k) for h in HAD] for k in ((1, 1), (2, 2), (4, 1))] if KOD else None, maske=KURT)
# takım payı: 'boya' özniteliğinde takım renginin bulunduğu yerler karartılıp yeniden pişer, fark = takımın katkısı
rk = np.array(a.renk, float); deg = 0
for o in kaynak:
    z = o.data.attributes.get('boya')
    if not z: continue
    C = np.empty(len(z.data) * 4, np.float32); z.data.foreach_get('color', C); C = C.reshape(-1, 4); b_ = np.linalg.norm(C[:, :3], axis=1); m = (C[:, :3] @ rk / np.linalg.norm(rk) > b_ * .9985) & (b_ > 1e-4); C[m, :3] = 0; z.data.foreach_set('color', C.ravel()); o.data.update(); deg += int(m.sum())
B2 = PS._pisir(kaynak, tek, HU, BOY, MES, yalniz_renk=True)['base']; D_ = np.maximum(K1['base'] - B2, 0); s = (D_ @ rk) / float(rk @ rk); s[s < .02] = 0; print('TAKIM', deg, 'köşe · en çok pay %.2f' % s.max(), 'kapsam %.3f' % (s > .1).mean(), sn(), flush=True)
alfa = np.clip(s / TAKIM_K, 0, 1); srgb = lambda b: np.where(b <= .0031308, b * 12.92, 1.055 * np.power(np.maximum(b, 1e-6), 1 / 2.4) - .055); renk = srgb(np.maximum(B2, 0))
if KURT:          # kart boşluğu saydamdır; kenar pikseli tel rengini taşır (siyah saçak olmasın)
    et_ = PS._etiket(tek.data, HU, BOY, 0); alfa = np.where(et_ == HAD.index('kurk'), np.clip(K1['maske'][..., 0] / .5, 0, 1), 1).astype(np.float32)

# --- yakın ağ
me = tek.data; me.calc_loop_triangles(); T = len(me.loop_triangles); L = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get('loops', L); v = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', v); N = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2)
sinif = np.array([HUCRE[h][2] for h in HAD]); kumas = np.array([h in KUMAS for h in HAD]); diz = {}
P1 = P0.copy(); binici_ = np.array([BIN and h not in ATIN for h in HAD]); P1[binici_[HU], 0] -= YAN; kurk_ = np.array([h == 'kurk' for h in HAD])[HU]; P1[kurk_] = KU.topla(P1[kurk_]); bas_ = np.array([h == 'bas' for h in HAD]); kodh = np.array([KOD.get(h, 0) for h in HAD])
def kodla(P, hu):          # üçgen başına görünürlük kodu; kapalı miğferde yüz çizilmez, boyun kalır
    k = kodh[hu]; m = P.reshape(-1, 3, 3).mean(1); y = np.repeat((m[:, 2] > 1.50) | (m[:, 1] > .05) & (m[:, 2] > 1.44), 3) & bas_[hu] & (TUR == 'paladin'); return np.where(y, 4, k).astype(np.int32)
donpay = lambda P, hu: np.where(np.array([h == 'at' for h in HAD])[hu], np.round(AT.don_payi(P) * 127), 0).astype(np.int32) if BIN else np.zeros(len(P), np.int32)
def yaz(sev, P, N_, U_, B, W, hu, tek_k):
    p, nn = PS.three(P * OLCEK), PS.three(N_); ext = float(np.abs(p).max()); q = np.concatenate([np.round(p / ext * 32767), np.clip(np.round(nn * 127), -127, 127), np.clip(np.round(U_ * 65535), 0, 65535), B, W, hu[:, None], donpay(P, hu)[:, None], kodla(P, hu)[:, None]], 1).astype(np.int32)
    if tek_k:          # renk köşeden: çevresinin ortalaması (tek teksel gürültülüdür), iç yüzey boş kalmasın
        x, y = (np.clip((U_[:, i] * KUC.shape[1]).astype(int), 0, KUC.shape[1] - 1) for i in (0, 1)); c = KUC[y, x]; tk = (c[:, 3] > .16) & kumas[hu]; k_ = c[:, 3] * TAKIM_K; k_ = k_ / np.maximum(1.4 - .4 * k_, .4); rgb = np.where(tk[:, None], np.repeat(.121 * k_[:, None], 3, 1), c[:, :3] * (.55 + .45 * c[:, 4:5])); ek = np.concatenate([np.round(np.clip(srgb(rgb), 0, 1) * 255), tk[:, None] * 255], 1).astype(np.int32); q = np.concatenate([q[:, :6], B[:, :1], hu[:, None], ek, donpay(P, hu)[:, None] > 63, kodla(P, hu)[:, None]], 1).astype(np.int32)
    _, ilk, ters = np.unique(q, axis=0, return_index=True, return_inverse=True); on = f'{TUR}.{sev}.'; I = ters.ravel(); t_ = I.reshape(-1, 3); t_ = t_[(t_[:, 0] != t_[:, 1]) & (t_[:, 1] != t_[:, 2]) & (t_[:, 0] != t_[:, 2])]; q = q[ilk]; diz[on + 'pos'] = q[:, :3].astype(np.int16); diz[on + 'nrm'] = q[:, 3:6].astype(np.int8); diz[on + 'idx'] = t_.ravel().astype(np.uint16)
    if tek_k: diz[on + 'col'] = q[:, 8:11].astype(np.uint8); sn_ = sinif[q[:, 7]]; diz[on + 'ext'] = np.stack([q[:, 6], np.round(sn_[:, 0] * 255), np.round(np.where(BIN & (sn_[:, 1] == .55) & (q[:, 12] == 0), .58, sn_[:, 1]) * 255), q[:, 11]], 1).astype(np.uint8); diz[on + 'kod'] = q[:, 13].astype(np.uint8)
    else: diz[on + 'uv'] = q[:, 6:8].astype(np.uint16); diz[on + 'bnd'] = q[:, 8:12].astype(np.uint8); diz[on + 'wgt'] = q[:, 12:16].astype(np.uint8); BIN and diz.__setitem__(on + 'don', q[:, 17].astype(np.uint8)); KOD and diz.__setitem__(on + 'kod', q[:, 18].astype(np.uint8))
    return dict(ext=ext, verts=len(ilk), tris=len(t_))
hi = yaz('hi', P1[v[L]], N[L], U[L], BN[v[L]], WG[v[L]], HU[v[L]], False); YER = (P1, BN.astype(int), WG / 255.0)
# --- orta ağ: yakın ağdan sadeleşir; rengini dokunun küçültülmüş hâlinden alır
g = max(1, BOY // 256); dolu = (K1['puruz'][..., 0] > 0).astype(np.float32); kt = np.concatenate([B2, alfa[..., None], K1['ao'][..., :1]], -1) * dolu[..., None]; h_ = BOY // g; blok = lambda x: x[:h_ * g, :h_ * g].reshape(h_, g, h_, g, -1).sum((1, 3)); KUC = blok(kt) / np.maximum(blok(dolu[..., None]), 1e-3)
km, kc = np.unique(np.round(P0[v[L]], 5), axis=0, return_inverse=True); kc = kc.ravel(); lm = bpy.data.meshes.new('lo'); kart_ = kurk_[v[L]].reshape(-1, 3)[:, 0]; lm.from_pydata(km.tolist(), [], [tuple(x) for x, y in zip(kc.reshape(-1, 3).tolist(), kart_) if len(set(x)) == 3 and not y])
gec = [i for i, (x, y) in enumerate(zip(kc.reshape(-1, 3).tolist(), kart_)) if len(set(x)) == 3 and not y]; lm.uv_layers.new(name='UVMap').data.foreach_set('uv', U[L].reshape(-1, 3, 2)[gec].astype(np.float32).ravel()); ilkv = np.zeros(len(km), int); ilkv[kc] = v[L]; lo_o = bpy.data.objects.new('lo', lm); KOL.objects.link(lo_o)
for i, k in enumerate(KEMIK): lo_o.vertex_groups.new(name=k)
for i, x in enumerate(ilkv):
    for b_, w_ in zip(BN[x], WG[x]):
        if w_: lo_o.vertex_groups[int(b_)].add([i], float(w_) / 255, 'REPLACE')
hc = lm.attributes.new('hucre', 'INT', 'FACE'); hc.data.foreach_set('value', HU[v[L]].reshape(-1, 3)[gec][:, 0].astype(np.int32)); oncelik = lo_o.vertex_groups.new(name='onem'); m = np.isin(HU[ilkv], [HAD.index(h) for h in ('bas', 'migfer', 'namlu', 'kalkan', 'yay', 'balcak', 'mizrak', 'mizrakuc', 'tug', 'kosum') if h in HAD]); oncelik.add(np.nonzero(m)[0].tolist(), 1.0, 'REPLACE')
for hd in (LO * 1.6, LO):
    q = lo_o.modifiers.new('d', 'DECIMATE'); q.ratio = hd / max(1, len(lm.polygons)); q.use_collapse_triangulate = True; q.vertex_group = 'onem'; q.invert_vertex_group = True; q.vertex_group_factor = .6; bpy.context.view_layer.objects.active = lo_o; bpy.ops.object.modifier_apply(modifier='d')
lm = lo_o.data; lo_o.vertex_groups.remove(lo_o.vertex_groups['onem']); lm.polygons.foreach_set('use_smooth', np.ones(len(lm.polygons), bool)); lm.set_sharp_from_angle(angle=math.radians(72)); lm.calc_loop_triangles(); l = np.array([t.loops for t in lm.loop_triangles]).ravel(); fi = np.array([t.polygon_index for t in lm.loop_triangles]); vv = np.array([x.vertex_index for x in lm.loops]); pp = np.array([x.co[:] for x in lm.vertices], np.float32); nn = np.array([x.vector[:] for x in lm.corner_normals], np.float32); uu = np.array([x.uv[:] for x in lm.uv_layers[0].data], np.float32); hf = np.array([x.value for x in lm.attributes['hucre'].data]); b2, w2 = agirliklar(lm, KEMIK)
pp = pp[vv[l]]; pp[binici_[np.repeat(hf[fi], 3)], 0] -= YAN; lo = yaz('lo', pp, nn[l], uu[l], b2[vv[l]], w2[vv[l]], np.repeat(hf[fi], 3), True)
paket_yaz(hi, lo, diz, klipler(), 0); KURT and uzak()
# --- dokular
PS._webp(renk, adyol('_base.webp'), 88); al_ = (alfa if KURT else np.sqrt(alfa))[..., None]; al_ = al_.reshape(BOY // 2, 2, BOY // 2, 2, 1).mean((1, 3)) if BIN else al_; PS._webp(np.repeat(al_, 3, -1), adyol('_team.webp'), 88); PS._webp(K1['nrm'], adyol('_nrm.webp'), 90); h2 = BOY // 2; orm = np.stack([K1['ao'][..., 0], K1['puruz'][..., 0], K1['metal'][..., 0]], -1); orm = orm.reshape(h2, 2, h2, 2, 3).mean((1, 3)); PS._webp(orm, adyol('_orm.webp'), 86)
turet()          # dokular yazıldıktan sonra: orta ağın köşe rengi onlardan okunur
x = (U[L].reshape(-1, 3, 2).mean(1) * BOY).astype(int).clip(0, BOY - 1); bos = K1['puruz'][x[:, 1], x[:, 0], 0] == 0; hh = HU[v[L]].reshape(-1, 3)[:, 0]
print('BOŞ', {HAD[i]: round(float(bos[hh == i].mean()), 3) for i in range(len(HAD)) if (hh == i).any() and bos[hh == i].mean() > .01}); print('BITTI', TUR, {s: round(os.path.getsize(adyol(s)) / 1e6, 2) for s in ('.kfp', '_base.webp', '_team.webp', '_nrm.webp', '_orm.webp')}, sn())
