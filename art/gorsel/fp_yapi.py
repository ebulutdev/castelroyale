"""Komutan gözünün yapıları: kuşbakışıyla aynı model (kale.py, kaya_kitapligi.py, cevre.py). Sade gövdeyi araçlar kendileri bırakır (orgu.py Yapi.D);
taşın, kiremidin, tahtanın rengi ve kabartması yoğun modelden ona pişirilir → client/assets/fp/struct_<ad>.kfp + .webp (renk) + _n.webp (normal).
Koşturma: blender -b --factory-startup -P art/gorsel/fp_yapi.py -- adlar=tower_1,def_archer [cikti=<klasör>] [bak=1]"""
import os, sys, math, json, struct, time
_B = os.path.dirname(os.path.abspath(__file__)); _KOK = os.path.dirname(os.path.dirname(_B)); sys.path[:0] = [_B]
AR = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:] if '=' in x)
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import orgu as Q, kale, cevre as CV, kaya_kitapligi as kurt_ini, kamp, doga, pisir, onizle, sarmasik as S
from doldur import doldur

CIKTI = AR.get('cikti') or os.path.join(_KOK, 'client', 'assets', 'fp')
YON, KURT_YON = 90.0, 135.0                    # kus.py ile aynı: kapı oyunun +gy yüzünde, inin ağzı ekranda aşağı
# kayıttaki ad: model adı (sur kolları oyunun eksenlerine çevrilir, kus.py AD ile aynı)
ADLAR = {**{(f'camp_{t}' if t in ('knight', 'archer', 'mine', 'cook') else t) + f'_{i}': f'kamp_{t}_{i}' for t in kamp.YAPI for i in range(1, 6)}, 'den': 'k_in', 'den_ruined': 'k_in_yikik', 'trap': 'k_kapan', 'trap_sprung': 'k_kapan_kapali', 'totem': 'k_totem', **{f'wall_{k}': k for k in kale.YAP if k.startswith('kanat')}, **{f'wall_{m}_{y}': f'wall_{m}_{k}' for m in ('stone', 'wood') for k, y in (('px', 'py'), ('nx', 'ny'), ('py', 'px'), ('ny', 'nx'))}}
BOY = lambda ad: 2048 if ad.startswith('tower') else 1024 if ad.startswith(('def', 'den')) or ADLAR.get(ad, '').startswith('kamp') else 512
# malzeme sınıfı (structures.js: 1 taş 2 kaya 3 ahşap 4 kiremit 5 kumaş 6 metal 7 sıva 8 ışıyan), metal, pürüz
SINIF = {'tas': (1, 0, .90), 'tas2': (1, 0, .86), 'harc': (1, 0, .95), 'moloz': (2, 0, .92), 'kayalik': (2, 0, .90), 'dagtasi': (2, 0, .90), 'runisik': (8, 0, .5), 'bez': (5, 0, .851), 'kurk': (0, 0, .95), 'demir': (6, .9, .55), 'pas': (6, .7, .75), 'altin': (6, .95, .38), 'yaldiz': (6, .55, .45), 'kursun': (6, .6, .55), 'cam': (8, 0, .4), 'kurtgoz': (8, 0, .4), 'kor': (8, 0, .8), 'kemik': (7, 0, .62), 'halat': (0, 0, .95)}
sinif = lambda m: SINIF.get(m) or ((3, 0, .84) if m.startswith('ahsap') else (4, 0, .78) if m.startswith(('cati', 'kiremit', 'pedavra')) else (0, 0, .92))
UZAK = (0.0, 90.0, 0.0)
R2 = math.sqrt(.5); UC = np.array([[-R2, R2, 0], [0, 0, 1], [R2, R2, 0]])      # Blender → istemci (common.py world_to_three)


def _seyrel(V, F, hedef):
    """Ham ağı (kaya, çömlek, kemik) hedef üçgene indirir"""
    if len(F) <= hedef: return V, F
    me = bpy.data.meshes.new('_h'); me.from_pydata(V.tolist(), [], F.tolist()); o = bpy.data.objects.new('_h', me); bpy.context.scene.collection.objects.link(o)
    w = o.modifiers.new('w', 'WELD'); w.merge_threshold = max(1e-5, float(np.ptp(V, 0).max()) * 1e-4); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = hedef / len(F); d.use_collapse_triangulate = True
    bpy.context.view_layer.update(); q = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); q.calc_loop_triangles()
    V2 = np.array([v.co[:] for v in q.vertices], np.float32).reshape(-1, 3); F2 = np.array([t.vertices[:] for t in q.loop_triangles], np.int64).reshape(-1, 3); bpy.data.objects.remove(o, do_unlink=True); bpy.data.meshes.remove(me); bpy.data.meshes.remove(q); return V2, F2


def _adacik(n, F):
    """Köşenin ada no'su: komşuluk üzerinden en küçük numara yayılır"""
    e = np.arange(n)
    while True:
        m = e[F].min(1); y = e.copy(); np.minimum.at(y, F.ravel(), np.repeat(m, 3)); y = y[y]
        if (y == e).all(): return e
        e = y


def govde(D):
    """Parçaları tek ağda toplar → V, F, üçgenin parçası, parçanın (malzeme, tür)"""
    V, F, K, T, n, p = [], [], [], [], 0, 0
    for mat, v, f, tur in D:
        if mat in ('toprak',): continue
        if isinstance(tur, int):
            q = v[f] - v.mean(0)
            if np.einsum('ij,ij->', q[:, 0], np.cross(q[:, 1], q[:, 2])) < 0: f = f[:, ::-1]        # hacimden çıkan ağ içe bakıyor
            v, f = _seyrel(v, f, tur); tur = 'ham'
        if not len(f): continue
        ada = np.unique(_adacik(len(v), f), return_inverse=True)[1].ravel() if tur in ('kutu', 'yaprak') else np.zeros(len(v), int); k = ada[f[:, 0]]; g = np.unique(k, return_inverse=True)[1].ravel()
        V.append(v); F.append(f + n); K.append(g + p); T += [(mat, tur)] * (int(g.max()) + 1); n += len(v); p += int(g.max()) + 1
    return np.concatenate(V), np.concatenate(F), np.concatenate(K), T


def _yelpaze(n):
    i = np.arange(n) + .5; z = 1 - i / n * .97; a = i * math.pi * (3 - math.sqrt(5)); r = np.sqrt(1 - z * z); return np.stack([r * np.cos(a), r * np.sin(a), z], 1)


def gorunen(V, F, K, T):
    """Hiç bir yerden görünmeyen yüzler atılır; yalnız arkası görünen açık yüzey çevrilir. Göz yerden .3 m yüksekten aşağı inmez"""
    agac = BVHTree.FromPolygons(V.tolist(), F.tolist()); A, B, C = (V[F[:, i]].astype(float) for i in range(3)); N = np.cross(B - A, C - A); L = np.linalg.norm(N, axis=1); N /= np.maximum(L, 1e-12)[:, None]; D = _yelpaze(44)
    en = np.max([np.linalg.norm(B - A, axis=1), np.linalg.norm(C - B, axis=1), np.linalg.norm(A - C, axis=1)], 0); KN = {n: np.array([(i + 1 / 3, j + 1 / 3) for i in range(n) for j in range(n - i)] + [(i + 2 / 3, j + 2 / 3) for i in range(n - 1) for j in range(n - 1 - i)]) / n for n in range(1, 11)}         # üçgen içi noktalar: boyuna göre sık
    def acik(i, s):
        k = KN[int(min(10, max(2, en[i] / .055)))]; O = A[i] + (B[i] - A[i]) * k[:, :1] + (C[i] - A[i]) * k[:, 1:]; m = len(O); n = N[i] * s; x = np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0)); x /= np.linalg.norm(x); y = np.cross(n, x)
        for j in range(max(44, m * 5)):
            d = D[(j * 7) % 44]; r = x * d[0] + y * d[1] + n * d[2]; o = O[j % m] + n * .0025; uz = 12.0
            if r[2] < 0:
                if o[2] < .3: continue
                uz = min(uz, (o[2] - .3) / -r[2])
            if agac.ray_cast(Vector(o), Vector(r), uz)[0] is None: return True
        return False
    kal, F = np.zeros(len(F), bool), F.copy(); z = V[F][..., 2].max(1)
    for i in range(len(F)):
        if L[i] < 1e-9 or z[i] < -.045: continue
        if T[K[i]][1] in ('bez', 'yaprak'): kal[i] = True
        elif acik(i, 1): kal[i] = True
        elif T[K[i]][1] in ('deri', 'ham') and acik(i, -1): kal[i] = True; F[i] = F[i][::-1]
    return F[kal], K[kal]


def _raf(w, h, S):
    """Dikdörtgenleri raflara dizer; sığmazsa None"""
    s = np.lexsort((-w, -h)); X, Y_ = np.empty(len(w)), np.empty(len(w)); x = y = raf = 0.0
    for i in s:
        if w[i] > S: return None
        if x + w[i] > S: y += raf; x = raf = 0.0
        if raf == 0: raf = h[i]
        if y + h[i] > S: return None
        X[i], Y_[i] = x, y; x += w[i]
    return X, Y_


def doku_ac(ob, F, agirlik, boy, pay=2.0):
    """smart_project adaları, metreye göre eşit yoğunlukta raflara dizilir (binlerce küçük yüzde Blender'ın paketleyicisinden hızlı ve sıkı)"""
    me = ob.data; me.uv_layers.new(name='UVMap'); pisir._sec([ob], ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0, area_weight=0, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    n = len(F); U = np.empty(n * 6, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(n, 3, 2).astype(float); P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); q = np.round(U * 1e5).astype(np.int64)
    es, bag = {}, []
    for i in range(3):
        j = (i + 1) % 3
        for t, (a, b, ua, ub) in enumerate(zip(F[:, i].tolist(), F[:, j].tolist(), map(tuple, q[:, i].tolist()), map(tuple, q[:, j].tolist()))):
            k = (a, b, ua, ub) if a < b else (b, a, ub, ua); o = es.setdefault(k, t)
            if o != t: bag.append((o, t))
    e = np.arange(n); bag = np.array(bag, int).reshape(-1, 2)
    while len(bag):
        m = np.minimum(e[bag[:, 0]], e[bag[:, 1]]); y = e.copy(); np.minimum.at(y, bag.ravel(), np.repeat(m, 2)); y = y[y]
        if (y == e).all(): break
        e = y
    ada = np.unique(e, return_inverse=True)[1].ravel(); m = ada.max() + 1
    al = lambda X: (lambda p, q: np.abs(p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]) if X.shape[-1] == 2 else np.linalg.norm(np.cross(p, q), axis=1))(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0])
    au, ap = np.bincount(ada, al(U), m), np.bincount(ada, al(P[F]), m); w_ = np.zeros(m); np.maximum.at(w_, ada, agirlik); k = np.sqrt(ap / np.maximum(au, 1e-14)); orta = float(np.average(k[ap > np.percentile(ap, 40)], weights=ap[ap > np.percentile(ap, 40)])); k = np.clip(k, orta * .75, orta * 1.5) * w_; U = U * k[ada][:, None, None]
    lo, hi = np.full((m, 2), 1e9), np.full((m, 2), -1e9); np.minimum.at(lo, ada, U.min(1)); np.maximum.at(hi, ada, U.max(1)); d = hi - lo; U = U - lo[ada][:, None]; t = d[:, 1] > d[:, 0]; U[t[ada]] = U[t[ada]][..., ::-1]; d[t] = d[t][:, ::-1]
    a, b, son = 20.0, 3000.0, None
    for _ in range(22):
        s = math.sqrt(a * b); r = _raf(d[:, 0] * s + pay * 2 + 1, d[:, 1] * s + pay * 2 + 1, boy)
        if r: a, son = s, (s, r)
        else: b = s
    s, (X, Y_) = son; U = (U * s + np.stack([X, Y_], 1)[ada][:, None] + pay + .5) / boy; me.uv_layers[0].data.foreach_set('uv', U.astype(np.float32).ravel()); me.update(); return s, m


def _dusler(kol):
    for m in {s.material for o in kol.all_objects for s in o.material_slots if s.material}: yield m


def pis(kaynak, ob, boy, duvar=None):
    """Renk, nesne uzayında normal, ortam gölgesi (hepsi yoğun modelden). duvar: sarmaşığın üstüne basılacağı yüzler"""
    sc = bpy.context.scene; img = bpy.data.images.new('_pis', boy, boy, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; m = bpy.data.materials.new('_hedef'); m.use_nodes = True; ti = m.node_tree.nodes.new('ShaderNodeTexImage'); ti.image = img; m.node_tree.nodes.active = ti; ob.data.materials.clear(); ob.data.materials.append(m)
    b = sc.render.bake; b.use_selected_to_active, b.use_cage, b.cage_extrusion, b.max_ray_distance = True, False, .020, .062; b.margin, b.margin_type, b.use_clear, b.target = 3, 'EXTEND', True, 'IMAGE_TEXTURES'; b.normal_space, b.normal_r, b.normal_g, b.normal_b = 'OBJECT', 'POS_X', 'POS_Y', 'POS_Z'
    mats = [q for q in {s.material for o in kaynak for s in o.material_slots if s.material} if any(n.bl_idname == 'ShaderNodeBsdfPrincipled' for n in q.node_tree.nodes)]; ob.visible_shadow = ob.visible_diffuse = False; sc.world.light_settings.distance = .55
    for o in bpy.data.objects: o.hide_render = not (o is ob or o in kaynak)
    bitki = [o for o in kaynak if o.name.split('.')[0].endswith(('_' + S.YAPRAK, '_' + S.CICEK, '_' + S.DAL)) and not o.name.startswith('ornek')]; kaynak = [o for o in kaynak if o not in bitki]          # yaprak duvara ayrı geçişte basılır
    def cek(tur, ornek, giris=None):
        al = pisir._yay(mats, giris) if giris else None; sc.cycles.samples = ornek; pisir._sec([*kaynak, ob], ob)
        try:
            for _ in range(5):
                bpy.ops.object.bake(type=tur); a = np.empty(boy * boy * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(boy, boy, 4)[..., :3].copy()
                if a.max() > 0: return a
                time.sleep(1)
        finally:
            if al: al()
        raise RuntimeError(f'{tur} siyah döndü')
    K = dict(renk=(lambda q: q / np.maximum(q.max(-1, keepdims=True), 1))(cek('EMIT', 16, 'Base Color')), nrm=cek('NORMAL', 8), ao=cek('AO', 40))
    if bitki and duvar is not None:          # yaprak duvardan 6 cm dışarı çıkar: ışın oradan başlar, değdiği yerde taşın yerini alır
        asil, kaynak = kaynak, bitki; b.cage_extrusion, b.max_ray_distance, b.margin = .062, .066, 0;          # pay 0: yoksa yaprak değmeyen taşa 3 piksel yayılır
        B2 = dict(renk=(lambda q: q / np.maximum(q.max(-1, keepdims=True), 1))(cek('EMIT', 16, 'Base Color')), nrm=cek('NORMAL', 8), ao=cek('AO', 40)); kaynak = asil; b.margin = 3; b.use_selected_to_active = False
        ob.data.attributes.new('duvar', 'FLOAT', 'FACE').data.foreach_set('value', duvar.astype(np.float32)); nt = m.node_tree; q = nt.nodes.new('ShaderNodeAttribute'); q.attribute_name = 'duvar'; e = nt.nodes.new('ShaderNodeEmission'); cik = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial'); eski = cik.inputs['Surface'].links[0].from_socket; nt.links.new(q.outputs['Fac'], e.inputs[0]); nt.links.new(e.outputs[0], cik.inputs['Surface']); yer = cek('EMIT', 1)[..., 0] > .5; nt.links.new(eski, cik.inputs['Surface'])
        vur = yer & (np.abs(B2['nrm']).sum(-1) > .02); print(f'[fp] duvara basılan sarmaşık: dokunun %{vur.mean() * 100:.1f}', flush=True)
        B2['renk'] = B2['renk'] * .72          # kartların arkasında kalan alt kat: gölgede
        for q in B2: K[q] = np.where(vur[..., None], B2[q], K[q])
    b.use_selected_to_active = False; K['yon'] = cek('NORMAL', 1); bpy.data.images.remove(img); ob.data.materials.clear(); bpy.data.materials.remove(m); return K


def parca_tablosu(V, F, K, T, top):
    """Parça başına: sınıf, damar ekseni, büyük yüz mü, taban, tavan, kopma sırası, tohum, 0 (biçim: art/fp/export_structs.py)"""
    N = len(T); G = np.stack([V[:, 1], V[:, 2], V[:, 0]], 1); lo, hi = np.full((N, 3), 1e9), np.full((N, 3), -1e9); np.minimum.at(lo, K, G[F].min(1)); np.maximum.at(hi, K, G[F].max(1)); cls = np.array([sinif(m)[0] for m, _ in T]); ax = np.zeros(N, int); sira = np.argsort(K, kind='stable'); uc = np.searchsorted(K[sira], np.arange(N + 1))
    for k in np.flatnonzero(cls == 3):
        q = G[F[sira[uc[k]:uc[k + 1]]].ravel()]
        if len(q): q = q - q.mean(0); ax[k] = np.abs(np.linalg.eigh(q.T @ q)[1][:, -1]).argmax()
    ax[[t == 'sarmasik' for _, t in T]] = 2          # yaprak kartının işareti (sınıf 0, eksen 2 → istemcide kod 5): uzak ağa girmez
    boy = np.sort(hi - lo, 1); kutu = np.array([t == 'kutu' for _, t in T]); aday = kutu & (boy[:, 2] < .62) & (boy[:, 1] < .42) & np.isin(cls, (1, 2, 3, 4)) & (lo[:, 1] > .18) & np.array([m != S.GOVDE for m, _ in T])
    w = [np.minimum(hi[:, None, a], hi[None, :, a]) - np.maximum(lo[:, None, a], lo[None, :, a]) for a in (0, 2)]; ust = (w[0] > .004) & (w[1] > .004) & (np.abs(hi[:, None, 1] - lo[None, :, 1]) < .03); np.fill_diagonal(ust, False)       # ust[j, k]: k, j'nin üstünde
    g = np.random.RandomState(7); canli = np.ones(N, bool); bitti = []; sir = g.permutation(np.flatnonzero(aday))
    for _ in range(3):
        for k in sir:
            if canli[k] and len(bitti) < len(sir) * .4 and not (ust[k] & canli).any(): canli[k] = False; bitti.append(k)
    TT = np.zeros((N, 8), np.uint8); TT[:, 0], TT[:, 1], TT[:, 2] = cls, ax, ~kutu; TT[:, 3], TT[:, 4] = np.clip(lo[:, 1] / top * 255, 0, 255), np.clip(hi[:, 1] / top * 255, 0, 255); TT[:, 6] = g.randint(0, 256, N)
    TT[:, 7] = [t in ('bez', 'yaprak') or m in ('bez', 'yaprak', 'ot', 'kurk') for m, t in T]             # iki yüzlü
    for i, k in enumerate(bitti): TT[k, 5] = 1 + int(i / max(1, len(bitti) - 1) * 254)
    return TT


def _dokum(F, K, T):
    """Üçgenler hangi malzeme ve türden geliyor"""
    d = {}
    for k, n in zip(*np.unique(K, return_counts=True)): q = d.setdefault(T[k], [0, 0]); q[0] += int(n); q[1] += 1
    print('[döküm] ' + ' · '.join(f'{m}/{t} {a}ü {b}p' for (m, t), (a, b) in sorted(d.items(), key=lambda x: -x[1][0])[:14]), flush=True)


def _kartlar(Y):
    """Sarmaşığın yaprak ve çiçek kartlarını sade gövdeden ayırır → [(türü, köşeler n×k×3)]"""
    kart = lambda d: isinstance(d[3], str) and d[3] == 'sarmasik'; L = [(t, v.reshape(-1, len(S.SEKIL(t)[0]), 3)) for m, v, f, _ in filter(kart, Y.D) for t in [S.KART.index(m)]]; Y.D = [d for d in Y.D if not kart(d)]; return L


def _ornekler(P_, kol):
    """Kartların ortak resimleri: her tür × yön dilimi için binadan uzakta tek kart ve üstünde ayrıntılı yaprak öbeği. Binlerce kart bu küçük resimleri paylaşır.
    → nesneler, köşeler, üçgenler, {(tür, dilim, eğim): ilk üçgeni}"""
    U = sorted({(t, int(a), int(e)) for p in P_ for t, v in p[1].kart for a, e in zip(*S.kart_dilimi(S.kart_yon(v, t)))})
    if not U: return None
    Y = Q.Yapi('ornek', 3); V, F, no, n = [], [], {}, 0
    for i, (t, a, e) in enumerate(U): no[t, a, e] = sum(map(len, F)); q = S.ornek(Y, t, a, e, (i % 12 * .8, -60.0 - i // 12 * .8, 1.0)); V.append(q); F.append(S.SEKIL(t)[1] + n); n += len(q)
    return Y.bitir(kol), np.concatenate(V), np.concatenate(F), no


def modeli_kur(kayit, kol):
    """→ Yapi, dönüş, sade gövde (V, F, parça, tür)"""
    ad = ADLAR.get(kayit, kayit); Q.SADE = True; parca = ad in CV.PARCA; dg = ad.startswith('dg_')
    don = 0.0 if dg else (KURT_YON if ad in ('k_totem', 'k_les', 'k_kemik') else 0.0) if parca else 0.0 if ad.startswith('wall') and ad[-2:] in kale.YON else KURT_YON if ad.startswith('k_') else 0.0 if ad.startswith('kanat') else kale.KAPI_DON.get(ad[-3:], YON)
    Y = doga.sade(ad[3:], kol) if dg else kamp.kur(ad, kol, 'mavi', don=don) if ad.startswith('kamp') else CV.kur(ad, kol, don=don) if parca else (kurt_ini if ad in kurt_ini.BUYUK else kale).kur(ad, kol, 'mavi', don=don, zemin=False); Q.SADE = False
    Y.kart = _kartlar(Y); V, F, K, T = govde(Y.D); n0 = len(F) + sum(len(v) * len(S.SEKIL(t)[1]) for t, v in Y.kart); F, K = gorunen(V, F, K, T); k, K = np.unique(K, return_inverse=True); v, F = np.unique(F, return_inverse=True); return Y, don, (V[v], F.reshape(-1, 3), K.ravel(), [T[i] for i in k]), n0


def aktar(kayitlar, atlas=None, boy=None):
    """Bir yapı ya da (atlas verilirse) aynı dokuyu paylaşan eşyalar"""
    t0 = time.time(); kol = bpy.data.collections.new('fp'); bpy.context.scene.collection.children.link(kol); P_ = []; nesne = []; yogun = 0
    for i, kayit in enumerate(kayitlar):
        Y, don, g, n0 = modeli_kur(kayit, kol); kay = np.array([(i % 6) * 5.0, (i // 6) * 5.0, 0.0]); P_.append((kayit, Y, don, g, n0, kay)); nesne += Y.nesne; yogun += sum(len(o.data.polygons) for o in Y.nesne)
        for o in Y.nesne: o.location = Vector(kay)
    n = np.cumsum([0] + [len(p[3][0]) for p in P_]); V = np.concatenate([p[3][0] + p[5] for p in P_]); F = np.concatenate([p[3][1] + a for p, a in zip(P_, n)]); T = [t for p in P_ for t in p[3][3]]; m = np.cumsum([0] + [len(p[3][3]) for p in P_]); K = np.concatenate([p[3][2] + a for p, a in zip(P_, m)]); _dokum(F, K, T)
    orn = _ornekler(P_, kol); nd = len(F); gv = np.unique(F[np.array([q == S.GOVDE for q, _ in T])[K]])          # kalın gövde binadan uzakta pişer: rengi duvara bulaşmaz
    if len(gv):
        V = V.copy(); V[gv] += UZAK
        for o in nesne:
            if o.name.split('.')[0].endswith('_' + S.GOVDE): o.location += Vector(UZAK)
    if orn: nesne += orn[0]; F = np.concatenate([F, orn[2] + len(V)]); V = np.concatenate([V, orn[1]]); K = np.concatenate([K, np.full(len(orn[2]), len(T))]); T = T + [('sarmasik', 'ornek')]
    me = bpy.data.meshes.new('fp_sade'); me.from_pydata(V.tolist(), [], F.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.update()
    if len(me.polygons) != len(F): raise RuntimeError('yüz sayısı değişti')
    me.set_sharp_from_angle(angle=math.radians(42)); ob = bpy.data.objects.new('fp_sade', me); kol.objects.link(ob); C = np.array([sinif(q)[0] for q, _ in T]); ny = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); ny /= np.maximum(np.linalg.norm(ny, axis=1, keepdims=True), 1e-12)
    ag = np.where(C[K] == 5, 1.35, 1.0) * np.where(ny[:, 2] < -.6, .55, 1.0) * np.where((ny[:, 2] > .8) & (V[F][..., 2].min(1) > 1.4), .7, 1.0) * np.where(np.array([q in ('yaprak', 'ot') for q, _ in T])[K], .6, 1.0) * np.where(np.arange(len(F)) >= nd, 3.4, 1.0); boy = boy or BOY(kayitlar[0]); t1 = time.time(); yog, ada = doku_ac(ob, F, ag, boy); t2 = time.time(); K2 = pis(nesne, ob, boy, np.array([q in S.TIRMANIR or q in ('ahsap0', 'ahsap1', 'ahsap2') for q, _ in T])[K]); t3 = time.time()
    r = np.clip(K2['renk'], 0, 1); isik = ((r[..., 0] > .8) & (r[..., 2] < .35)) | ((r[..., 2] > .8) & (r[..., 0] < .35)); ao = np.where(isik, 1, .32 + .68 * np.clip(K2['ao'][..., 0], 0, 1)); lin = r * ao[..., None]; srgb = np.where(lin <= .0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-6), 1 / 2.4) - .055)
    t = ((K2['nrm'] * 2 - 1) * (K2['yon'] * 2 - 1)).sum(-1) < 0; K2['nrm'][t] = 1 - K2['nrm'][t]            # yoğun modelde içe bakan yüz (kumaş)
    N_ = (K2['nrm'] * 2 - 1) @ UC.T.astype(np.float32); N_ /= np.maximum(np.linalg.norm(N_, axis=-1, keepdims=True), 1e-6); bos = np.abs(K2['nrm']).sum(-1) < .02; srgb, N_ = doldur(srgb, ~bos), doldur(N_, ~bos); os.makedirs(CIKTI, exist_ok=True); yol = os.path.join(CIKTI, 'struct_' + (atlas or kayitlar[0])); pisir._webp(srgb, yol + '.webp', 88); N_ = N_.reshape(boy // 2, 2, boy // 2, 2, 3).mean((1, 3)) if ADLAR.get(kayitlar[0], '').startswith('kamp') else N_; pisir._webp(N_ * .5 + .5, yol + '_n.webp', 90)
    LN = np.empty(len(F) * 9, np.float32); me.corner_normals.foreach_get('vector', LN); LN = LN.reshape(-1, 3, 3) @ UC.T; LU = np.empty(len(F) * 6, np.float32); me.uv_layers[0].data.foreach_get('uv', LU); LU = LU.reshape(-1, 3, 2); fn = np.cumsum([0] + [len(p[3][1]) for p in P_])
    for i, (kayit, Y, don, (v, f, k, tur), n0, kay) in enumerate(P_):
        ln, lu = LN[fn[i]:fn[i + 1]], LU[fn[i]:fn[i + 1]]
        for t, kv in Y.kart:          # yaprak kartları: resim ortak, geometri ve gölgeleme yönü kendisinin
            y_ = S.kart_yon(kv, t); kf = S.SEKIL(t)[1]; m_ = len(kf); ilk = np.array([orn[3][t, int(a), int(e)] for a, e in zip(*S.kart_dilimi(y_))]) + nd
            f = np.concatenate([f, (kf[None] + (np.arange(len(kv)) * kv.shape[1])[:, None, None]).reshape(-1, 3) + len(v)]); v = np.concatenate([v, kv.reshape(-1, 3)]); k = np.concatenate([k, np.full(len(kv) * m_, len(tur))]); tur = tur + [(S.KART[t], 'sarmasik')]
            ln = np.concatenate([ln, np.repeat(y_ @ UC.T, m_ * 3, 0).reshape(-1, 3, 3)]); lu = np.concatenate([lu, LU[(ilk[:, None] + np.arange(m_)).ravel()]])
        nk, bayt = yaz(kayit, Y, don, v, f, k, tur, ln, lu, atlas); print(f'[fp] {kayit}: sade {n0} → {len(f)} üçgen, {nk} köşe, {len(tur)} parça, {bayt // 1024}KB', flush=True)
    print(f"[fp] {atlas or kayitlar[0]}: yoğun {yogun} yüz · doku {boy}, {yog:.0f} px/m, {ada} ada, boş %{bos.mean() * 100:.0f} · AO {ao.mean():.2f} · " + ' '.join(f'{os.path.getsize(yol + e) // 1024}KB' for e in ('.webp', '_n.webp')) + f' · kur {t1 - t0:.0f} aç {t2 - t1:.0f} pişir {t3 - t2:.0f} sn', flush=True)
    for o in list(kol.all_objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(kol); bpy.ops.outliner.orphans_purge(do_recursive=True); Q._kurulu.clear()


def yaz(kayit, Y, don, V, F, K, T, N, U, atlas):
    """Köşeler Blender köşesinden (loop) tekilleştirilir → struct_<ad>.kfp"""
    P = V[F.ravel()] @ UC.T; N, U, L = N.reshape(-1, 3), U.reshape(-1, 2), np.repeat(K, 3); pr = np.array([sinif(q)[1:] for q, _ in T], float)
    for i, (q, t) in enumerate(T):
        if q == 'bez' and t != 'bez': pr[i, 1] = .80                              # kalkan, çuval, şerit: rüzgârda dalgalanmaz (dalganın işareti pürüzün kendisidir: 217)
    takim = np.array([sinif(q)[0] != 8 for q, _ in T]); EX = np.stack([pr[L, 0] * 255, pr[L, 1] * 255, np.where(takim[L], 255, 0), 0 * L], 1)
    ext = float(np.abs(P).max()); H = np.concatenate([np.round(P / ext * 32767), np.clip(np.round(N * 127), -127, 127), np.round(EX), np.clip(np.round(U * 65535), 0, 65535), L[:, None]], 1).astype(np.int64); _, ilk, ters = np.unique(H, axis=0, return_index=True, return_inverse=True); H = H[ilk]; I = ters.ravel(); top = float(P[:, 1].max())
    pk = pisir.Paket(); pk.koy('pos', H[:, :3].astype(np.int16).ravel()); pk.koy('nrm', H[:, 3:6].astype(np.int8).ravel()); pk.koy('ext', H[:, 6:10].astype(np.uint8).ravel()); pk.koy('uv', H[:, 10:12].astype(np.uint16).ravel()); pk.koy('idx', I.astype(np.uint16 if len(H) < 65536 else np.uint32)); pk.koy('part', K.astype(np.uint16)); pk.koy('prt', parca_tablosu(V, F, K, T, top).ravel())
    a = math.radians(don); D = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); yer = lambda p: [round(float(x), 3) for x in UC @ (D @ np.array(p[:3], float))]
    pk.meta = {'ext': ext, 'tris': len(F), 'top': round(top, 3), 'rad': round(float(np.hypot(P[:, 0], P[:, 2]).max()), 3), 'kabartma': 1, **({'doku': atlas} if atlas else {}), 'ates': [yer(p) + [round(float(p[3]), 3) if len(p) > 3 else .20] for p in getattr(Y, 'ates', [])], 'baca': yer(Y.baca) if getattr(Y, 'baca', None) else None}
    if '_gate_' in kayit: pk.meta['kanat'] = [[f'wall_{q}', *[yer((x, y, 0))[j] for j in (0, 2)], round(math.radians(don + b), 5), s] for q, x, y, b, s in kale.KANAT(kayit)]          # kanadın modeli, menteşe x, z, kapalıyken dönüşü (rad), açılış yönü
    yol = os.path.join(CIKTI, f'struct_{kayit}.kfp'); pk.yaz(yol); return len(H), os.path.getsize(yol)


DOGA = [f'dg_{t}_{i}' for t, n in (('dag', 6), ('kaya', 7), ('kutuk', 4)) for i in range(n)] + [f'dg_{t}_{i}' for t, (n, _) in doga.OZEL.items() for i in range(n)] + ['dg_kanat_0']
ESYA = [k for k in CV.PARCA if k.startswith('p_')] + ['k_kemik', 'k_les', 'k_kaya', 'k_kaya2', 'k_agac', 'k_kazik', 'totem', 'trap', 'trap_sprung', 'y_ot', 'y_ot2']
SUR = [f'wall_{m}_{k}' for m in ('stone', 'wood') for k in ('post', 'px', 'nx', 'py', 'ny')] + ['wall_stone_ara', 'wall_stone_burc']
KAPI = [f'wall_{m}_gate_{y}' for m in ('stone', 'wood', 'tower2') for y in ('gx', 'gy')] + [f'wall_kanat_{m}_{y}' for m in ('stone', 'wood', 'tower') for y in 'lr']
if AR.get('say'):                               # yalnız üçgen dökümü: pişirme yok
    for ad in {'esya': ESYA, 'sur': SUR, 'kapi': KAPI, 'doga': DOGA}.get(AR['say'], AR['say'].split(',')):
        kol = bpy.data.collections.new('s'); bpy.context.scene.collection.children.link(kol); Y, _, (V, F, K, T), n0 = modeli_kur(ad, kol); kt = [(len(v), len(v) * len(S.SEKIL(t)[1])) for t, v in Y.kart]; print(f'[say] {ad}: {n0} → {len(F) + sum(b for _, b in kt)} (kart {sum(a for a, _ in kt)}, {sum(b for _, b in kt)} üçgen)'); _dokum(F, K, T)
        for o in list(kol.all_objects): bpy.data.objects.remove(o, do_unlink=True)
        Q._kurulu.clear()

if AR.get('adlar'):
    onizle.motor(64, 64, 16); Q.pencere_isigi(1.0)
    for ad in AR['adlar'].split(','): aktar(ESYA, 'esya', 2048) if ad == 'esya' else aktar(SUR, 'sur', 2048) if ad == 'sur' else aktar(KAPI, 'kapi', 2048) if ad == 'kapi' else aktar(DOGA, 'doga', 4096) if ad == 'doga' else aktar([ad])
