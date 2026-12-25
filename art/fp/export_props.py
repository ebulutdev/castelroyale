# Savaş alanı parçaları → client/assets/fp/prop_set.kfp + prop_base|nrm|orm.webp (hepsi tek atlasta: tek çizim çağrısı)
#   blender -b --factory-startup -P art/fp/export_props.py -- kaynak=<parça .blend'leri klasörü> [boy=2048] [cikti=klasör]
# Kaynaklar art/world/battlefield.py (kemik, agac, artik, kiyi) ile üretilir; ölüler ve asılı figür art/world/fallen.py'den (olu, zirh).
# Paket: <parça>.hi|lo. → pos i2×3 · nrm i1×3 · uv u2×2 · idx.  meta.parts[ad] = { r, top, hi:{ext, tris}, lo:{…} } (oyun ölçeği: gerçek metre × .571)
import os, sys, math, json, time
BURA = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(BURA), 'gorsel'))
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import pisir as PS, onizle as O
A = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:]); KAY = A['kaynak']; BOY = int(A.get('boy', 2048)); CIK = A.get('cikti') or os.path.join(os.path.dirname(os.path.dirname(BURA)), 'client', 'assets', 'fp'); S = .571
# parça: (yakın üçgen, uzak üçgen, atlas payı)
PARCA = {
    'agac': dict(kuru_agac=(6400, 1500, 1.0), karga=(520, 90, 1.1)),
    'kemik': dict(kafa_tam=(900, 130, 1.8), kafa_cenesiz=(760, 110, 1.6), kafa_kirik=(760, 110, 1.6), kafes=(1700, 260, 1.0), kafes_eksik=(1300, 200, 1.0), omurga_parca=(500, 60, 1.1), legen_kemigi=(520, 80, 1.2), uyluk=(240, 40, 1.3), kaval=(200, 36, 1.3), pazu=(200, 36, 1.3)),
    'artik': dict(ok_kumesi=(900, 180, 1.2), ok_tek=(170, 40, 1.3), kirik_mizrak=(260, 50, 1.2), mizrak=(240, 50, 1.2), kirik_kalkan=(700, 110, 1.1), sancak=(900, 170, 1.0), kirik_cark=(1100, 190, .9), devrik_araba=(2600, 480, .8), barikat=(1500, 260, .8), saman=(1100, 180, .9)),
    'kiyi': dict(yelkenli=(4200, 800, .62), kirik_tekne=(3000, 560, .66), varil=(620, 110, 1.0), halat_kangal=(800, 110, 1.0), balya=(420, 70, 1.0)),
    'olu': dict(olu_yuzustu=(5400, 700, 1.25), olu_sirtustu=(5400, 700, 1.25), olu_yan=(5400, 700, 1.25), asili=(4600, 600, 1.25), yer_kilic=(320, 60, 1.3), yer_kalkan=(560, 90, 1.15)),
    'zirh': dict(zirhli_iskelet=(3600, 480, 1.1), yer_migfer=(700, 110, 1.4)),
}
if 'yalniz' in A: PARCA = {k: {a: v for a, v in p.items() if a in A['yalniz'].split(',')} for k, p in PARCA.items()}


def ac(me, ad):
    """Ağı hazırla: üçgen, malzemesiz, yumuşak"""
    o = bpy.data.objects.new(ad, me); KOL.objects.link(o); return o


def uygula(o, tur, **k):
    m = o.modifiers.new('m', tur)
    for a, v in k.items(): setattr(m, a, v)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='m')


def seyrelt(o, hedef):
    """Saman gibi binlerce kopuk telden oluşan parça: gövde kalır, tellerin rastgele bir bölümü kalınlaşarak kalır"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); no = np.full(len(bm.verts), -1); ada = []
    for v in bm.verts:
        if no[v.index] >= 0: continue
        yig, g = [v], []; no[v.index] = len(ada)
        while yig:
            x = yig.pop(); g.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if no[y.index] < 0: no[y.index] = len(ada); yig.append(y)
        ada.append(g)
    b = max(range(len(ada)), key=lambda i: len(ada[i])); r = np.random.default_rng(5); tel = [i for i in range(len(ada)) if i != b]; r.shuffle(tel); f = sum(len(v.link_faces) for i in tel for v in ada[i]) / 3 / max(1, len(tel)); kal = tel[:int(hedef * .62 / max(f, 1))]
    for i in kal:
        c = sum((v.co for v in ada[i]), Vector()) / len(ada[i]); P = np.array([v.co - c for v in ada[i]]); yon = Vector(np.linalg.svd(P, full_matrices=False)[2][0])
        for v in ada[i]: d = v.co - c; u = yon * d.dot(yon); v.co = c + u + (d - u) * 2.6
    bmesh.ops.delete(bm, geom=[v for i in tel[len(kal):] for v in ada[i]], context='VERTS'); bm.to_mesh(o.data); bm.free(); print('SEYRELT', len(tel), 'tel →', len(kal), 'gövde', len(o.data.polygons)); return o


def dallar(o, hedef):
    """Ağaç: gövde ağı sadeleşir; ince dallar (7 köşeli halkalardan borular) parçalanmasın diye 3 köşeli yeni boru olarak kurulur"""
    me = o.data; V = np.array([v.co[:] for v in me.vertices]); E = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2); et = np.arange(len(V))
    while True:          # bağlı parçalar: en küçük komşu numarası yayılır
        y = et.copy(); np.minimum.at(y, E[:, 0], et[E[:, 1]]); np.minimum.at(y, E[:, 1], et[E[:, 0]]); y = y[y]
        if (y == et).all(): break
        et = y
    kok, say = np.unique(et, return_counts=True); B = []
    for k, n in zip(kok, say):
        P = V[et == k]
        if n % 7 or n < 21 or n > 700: continue
        H = P.reshape(-1, 7, 3); c = H.mean(1); ya = np.linalg.norm(H - c[:, None], axis=2).mean(1)
        if ya.max() > .05 or np.linalg.norm(H - c[:, None], axis=2).std(1).max() > .004: continue
        B.append((k, c, ya, np.linalg.norm(np.diff(c, axis=0), axis=1).sum()))
    B.sort(key=lambda b: -b[3] * b[2].max()); at = set(b[0] for b in B); govde = max(1200, int(hedef * .5)); Vn, Fn, kalan = [], [], hedef - govde
    for k, c, ya, L in B:
        m = 5 if L > 1.1 else 4 if L > .5 else 3; f = (m - 1) * 6 - 2
        if kalan < f: break
        kalan -= f; i = np.round(np.linspace(0, len(c) - 1, m)).astype(int); c, ya = c[i], np.maximum(ya[i] * 1.22, .0052); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; a = np.cross(t[0], (0, 0, 1) if abs(t[0][2]) < .9 else (1, 0, 0)); n0 = len(Vn)
        for q in range(m):
            a = a - t[q] * (a @ t[q]); a /= np.linalg.norm(a); b = np.cross(t[q], a)
            if q == m - 1: Vn.append(c[q]); continue
            Vn += [c[q] + (a * math.cos(w) + b * math.sin(w)) * ya[q] for w in (0, 2.0944, 4.1888)]
        for q in range(m - 2):
            for w in range(3): x, y = n0 + q * 3 + w, n0 + q * 3 + (w + 1) % 3; Fn += [(x, y, y + 3), (x, y + 3, x + 3)]
        for w in range(3): Fn.append((n0 + (m - 2) * 3 + w, n0 + (m - 2) * 3 + (w + 1) % 3, n0 + (m - 1) * 3))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[v for v in bm.verts if et[v.index] in at], context='VERTS'); bm.to_mesh(me); bm.free(); uygula(o, 'WELD', merge_threshold=2e-4); sade(o, govde)
    q = o.data; Vg = [v.co[:] for v in q.vertices]; q.calc_loop_triangles(); Fg = [tuple(t.vertices) for t in q.loop_triangles]; n = len(Vg); yeni = bpy.data.meshes.new('d'); yeni.from_pydata(Vg + [tuple(v) for v in Vn], [], Fg + [tuple(x + n for x in f) for f in Fn]); o.data = yeni; print('DALLAR', len(B), 'boru · gövde', len(Fg), 'dal', len(Fn)); return o


def giysili(o, hedef):
    """Ölüler: üst üste giysi katmanları. Önce ara çözünürlük, sonra kırıntılar ve dışarıdan görünmeyen yüzler atılır, bütçe görünene kalır"""
    n = len(o.data.polygons); uygula(o, 'DECIMATE', ratio=min(1, 90000 / n), use_collapse_triangulate=True); me = o.data; V = [v.co[:] for v in me.vertices]; F = [tuple(p.vertices) for p in me.polygons]; agac = BVHTree.FromPolygons(V, F); r = np.random.default_rng(3); Y = r.normal(size=(22, 3)); Y /= np.linalg.norm(Y, axis=1)[:, None]; Y = [Vector(y) for y in Y]
    bm = bmesh.new(); bm.from_mesh(me); sil = []
    for f in bm.faces:
        c, nn, ac_ = f.calc_center_median(), f.normal, 0
        for y in Y:
            y = y if nn.dot(y) > 0 else -y
            if nn.dot(y) < .1: continue
            if agac.ray_cast(c + nn * .0012, y, .35)[0] is None: ac_ += 1
            if ac_ >= 2: break
        if ac_ < 2: sil.append(f)
    k = len(bm.faces); bmesh.ops.delete(bm, geom=sil, context='FACES'); gor = set(); kir = []
    for v in bm.verts:
        if v in gor: continue
        yig, g = [v], [v]; gor.add(v)
        while yig:
            for e in yig.pop().link_edges:
                for y in e.verts:
                    if y not in gor: gor.add(y); g.append(y); yig.append(y)
        P = np.array([x.co for x in g])
        if len(g) < 5 or np.ptp(P, 0).max() < .016: kir += g
    bmesh.ops.delete(bm, geom=kir, context='VERTS'); bm.to_mesh(me); bm.free(); print('GİYSİLİ', n, '→', k, '→ görünen', len(me.polygons), flush=True)
    for _ in range(4):
        k = len(o.data.polygons)
        if k <= hedef * 1.05: break
        uygula(o, 'DECIMATE', ratio=hedef / k, use_collapse_triangulate=True)
    return o


def uzak_agac(o, hedef):
    """Uzak ağaç: gövde sadeleşir, dallardan yalnız en uzunları (oldukları gibi) kalır"""
    def adalar(bm):
        gor, L = set(), []
        for v in bm.verts:
            if v in gor: continue
            yig, g = [v], [v]; gor.add(v)
            while yig:
                for e in yig.pop().link_edges:
                    for y in e.verts:
                        if y not in gor: gor.add(y); g.append(y); yig.append(y)
            L.append(g)
        return L
    dal = o.copy(); dal.data = o.data.copy(); KOL.objects.link(dal); govde = int(hedef * .52)
    for x, dalmi in ((o, 0), (dal, 1)):
        bm = bmesh.new(); bm.from_mesh(x.data); L = adalar(bm); T = sorted((g for g in L if len(g) < 16), key=lambda g: -(max((a.co - g[0].co).length for a in g))); kal, say = [], 0
        for g in T:
            f = len({f for v in g for f in v.link_faces})
            if say + f > hedef - govde: break
            say += f; kal.append(g)
        sil = [v for g in (L if dalmi else T) for v in g if not dalmi or not any(g is k for k in kal)]; bmesh.ops.delete(bm, geom=sil, context='VERTS'); bm.to_mesh(x.data); bm.free()
    sade(o, govde)
    with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o, dal], selected_editable_objects=[o, dal]): bpy.ops.object.join()
    return o


def sade(o, hedef):
    for i in range(5):
        n = len(o.data.polygons)
        if n <= hedef * 1.05: break
        uygula(o, 'DECIMATE', ratio=hedef / n, use_collapse_triangulate=True)
        if len(o.data.polygons) > n * .97: uygula(o, 'WELD', merge_threshold=.002 * 1.8 ** i)          # takıldı: kabuk sınırları birleşsin
    return o


def yakin(o, me, ad, hedef):
    """Yakın ağ. Sadeleştirme pahalıdır (1 milyon üçgen), sonucu kaynak klasöründe saklanır"""
    yol = os.path.join(KAY, 'sade', f'{ad}_{hedef}.npz')
    if os.path.exists(yol): z = np.load(yol); me = bpy.data.meshes.new('d'); me.from_pydata(z['v'].tolist(), [], z['f'].tolist()); return ac(me, 'd_' + ad)
    d = ac(me, 'd_' + ad); d = dallar(d, hedef) if ad == 'kuru_agac' else d; uygula(d, 'WELD', merge_threshold=2e-4); d = d if ad == 'kuru_agac' else giysili(d, hedef) if ad.startswith('olu_') or ad == 'asili' else sade(seyrelt(d, hedef) if ad == 'saman' else d, hedef); m = d.data; m.calc_loop_triangles(); os.makedirs(os.path.dirname(yol), exist_ok=True)
    np.savez(yol, v=np.array([v.co[:] for v in m.vertices]), f=np.array([t.vertices[:] for t in m.loop_triangles])); return d


bpy.ops.wm.read_factory_settings(use_empty=True); KOL = bpy.data.collections.new('pr'); bpy.context.scene.collection.children.link(KOL); O.motor(64, 64, 16); t0 = time.time()
dusuk, pay, META, YER = [], [], {}, {}
BUYUK = int(A.get('buyuk', 900000))          # bir seferde bellekte duran kaynak üçgen (aşarsa grup bölünür); saman ayrı pişer: telleri gövdeden uzakta durur, ışın uzun atılır


def getir(dosya, adlar):
    """Kaynak parçalar (tam ayrıntı), dünya merkezinde"""
    with bpy.data.libraries.load(os.path.join(KAY, dosya + '.blend')) as (a, b): b.objects = [n for n in a.objects if n in adlar]
    for o in b.objects: KOL.objects.link(o); o.parent = None; o.matrix_world = Matrix()
    bpy.context.view_layer.update(); return {o.name.split('.')[0]: o for o in b.objects}


def birak(L):
    for o in L:
        me = o.data; bpy.data.objects.remove(o)
        if me.users == 0: bpy.data.meshes.remove(me)
    bpy.data.orphans_purge(do_recursive=True)


for dosya, p in PARCA.items():          # 1) sadeleştir; kaynak hemen bırakılır
    bilgi = os.path.join(KAY, 'sade', dosya + '.json'); B_ = json.load(open(bilgi)) if os.path.exists(bilgi) else {}
    for ad, (hi, lo, py) in p.items():
        if ad not in B_ or not os.path.exists(os.path.join(KAY, 'sade', f'{ad}_{hi}.npz')):
            o = getir(dosya, [ad])[ad]; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); B_[ad] = dict(ucgen=len(me.polygons), boyun=[float(v) for v in o['boyun']] if 'boyun' in o else None)
            for k in [x.name for x in me.attributes if not x.is_required and not x.is_internal]:
                if k in me.attributes: me.attributes.remove(me.attributes[k])
            me.materials.clear(); d = yakin(o, me, ad, hi); birak([o]); os.makedirs(os.path.dirname(bilgi), exist_ok=True); json.dump(B_, open(bilgi, 'w'))
        else: d = yakin(None, None, ad, hi)
        if B_[ad]['boyun']: META['asili_boyun'] = B_[ad]['boyun']
        d.data.polygons.foreach_set('use_smooth', np.ones(len(d.data.polygons), bool)); d.data.set_sharp_from_angle(angle=math.radians(58)); dusuk.append(d); pay.append((ad, py, lo)); YER[ad] = (dosya, B_[ad]['ucgen']); print('SADE', ad, B_[ad]['ucgen'], '→', len(d.data.polygons), f'{time.time() - t0:.0f} sn', flush=True)
if A.get('adim') == 'sade': sys.exit()
print('UV', f'{time.time() - t0:.0f} sn', flush=True)
# ortak UV: parça başına aç, payına göre ölçekle, birlikte yerleştir
for d, (ad, py, _) in zip(dusuk, pay):
    me = d.data; me.uv_layers.new(name='UVMap'); PS._sec([d], d); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(64), island_margin=0, area_weight=.4, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    me.calc_loop_triangles(); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2); L = np.array([t.loops for t in me.loop_triangles]); uvA = np.abs(np.cross(U[L[:, 1]] - U[L[:, 0]], U[L[:, 2]] - U[L[:, 0]])).sum() / 2; alan = sum(f.area for f in me.polygons)
    U *= math.sqrt(alan / max(uvA, 1e-9)) * py * .1; me.uv_layers[0].data.foreach_set('uv', U.ravel())          # doku yoğunluğu gerçek yüzeye eşit, pay ile büyür
print('PAKETLE', f'{time.time() - t0:.0f} sn', flush=True); PS._sec(dusuk, dusuk[0]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', shape_method=A.get('sekil', 'CONVEX'), margin_method='FRACTION', margin=2.5 / BOY); bpy.ops.object.mode_set(mode='OBJECT')
# hepsi tek ağ: köşe → parça no
n0 = [len(d.data.vertices) for d in dusuk]; NO = np.repeat(np.arange(len(dusuk)), n0); f0 = [len(d.data.polygons) for d in dusuk]; FN = np.repeat(np.arange(len(dusuk)), f0)
with bpy.context.temp_override(active_object=dusuk[0], object=dusuk[0], selected_objects=dusuk, selected_editable_objects=dusuk): bpy.ops.object.join()
tek = dusuk[0]; print('PISIR', len(tek.data.polygons), 'üçgen', f'{time.time() - t0:.0f} sn', flush=True)
K = dict(base=np.zeros((BOY, BOY, 3), np.float32), metal=np.zeros((BOY, BOY, 1), np.float32), puruz=np.zeros((BOY, BOY, 1), np.float32), nrm=np.zeros((BOY, BOY, 3), np.float32), ao=np.zeros((BOY, BOY, 3), np.float32)); GRUP = [[]]; top_ = 0
for i, (ad, _, _) in enumerate(pay):          # 2) grup grup pişir: bellekte yalnız o grubun kaynağı durur
    u = YER[ad][1]
    if GRUP[-1] and ('saman' in (ad, pay[GRUP[-1][-1]][0]) or top_ + u > BUYUK or YER[pay[GRUP[-1][-1]][0]][0] != YER[ad][0] and top_ > BUYUK / 2): GRUP.append([]); top_ = 0
    GRUP[-1].append(i); top_ += u
for g in GRUP:
    print('BAŞLA', [pay[i][0] for i in g], flush=True)
    par = tek.copy(); par.hide_render = False; par.data = tek.data.copy(); KOL.objects.link(par); bm = bmesh.new(); bm.from_mesh(par.data); kal = np.isin(NO, g); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not kal[v.index]], context='VERTS'); bm.to_mesh(par.data); bm.free(); no = np.searchsorted(g, NO[kal]); O_ = {}
    for ds in dict.fromkeys(YER[pay[i][0]][0] for i in g): O_ |= getir(ds, [pay[i][0] for i in g if YER[pay[i][0]][0] == ds])
    tek.hide_render = True; k_ = PS._pisir([O_[pay[i][0]] for i in g], par, no, BOY, .07 if pay[g[0]][0] == 'saman' else float(A.get('mesafe', .02)), kenar=0, ayri=True)
    m = k_['puruz'][..., 0] > 0
    for a in K: K[a][m] = k_[a][m]
    birak([par, *O_.values()]); print('GRUP', [pay[i][0] for i in g], f'{time.time() - t0:.0f} sn', flush=True)
dolu = K['puruz'][..., 0] > 0; iska0 = ~dolu; PS.genislet(K, dolu); b = np.maximum(K['base'], 0); K['srgb'] = np.where(b <= .0031308, b * 12.92, 1.055 * np.power(np.maximum(b, 1e-6), 1 / 2.4) - .055)
me = tek.data; me.calc_loop_triangles(); T = len(me.loop_triangles); L = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get('loops', L); pi = np.empty(T, np.int32); me.loop_triangles.foreach_get('polygon_index', pi); v = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', v)
P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2); N = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)
x = (U[L].reshape(-1, 3, 2).mean(1) * BOY).astype(int).clip(0, BOY - 1); iska = iska0[x[:, 1], x[:, 0]]
for i, (ad, _, _) in enumerate(pay):
    q = iska[FN[pi] == i].mean()
    if q > .01: print('ISKA', ad, round(float(q), 3))
pk = PS.Paket(); parts = {}


def yaz(ad, sev, P_, N_, U_):
    p, n = PS.three(P_ * S), PS.three(N_); ext = float(np.abs(p).max()); Q = np.concatenate([np.round(p / ext * 32767), np.clip(np.round(n * 127), -127, 127), np.clip(np.round(U_ * 65535), 0, 65535)], 1).astype(np.int32); _, ilk, ters = np.unique(Q, axis=0, return_index=True, return_inverse=True); on = f'{ad}.{sev}.'
    pk.koy(on + 'pos', Q[ilk, :3].astype(np.int16)); pk.koy(on + 'nrm', Q[ilk, 3:6].astype(np.int8)); pk.koy(on + 'uv', Q[ilk, 6:8].astype(np.uint16)); pk.koy(on + 'idx', ters.ravel().astype(np.uint16)); return dict(ext=ext, verts=len(ilk), tris=len(Q) // 3), p


for i, (ad, _, lo) in enumerate(pay):
    m = np.repeat(FN[pi] == i, 3); hi, p = yaz(ad, 'hi', P[v[L[m]]], N[L[m]], U[L[m]])
    V = P[v[L[m]]]; k, ters = np.unique(np.round(V, 5), axis=0, return_inverse=True); q = bpy.data.meshes.new('l'); q.from_pydata(k.tolist(), [], ters.reshape(-1, 3).tolist()); uv = U[L[m]]
    if len(q.loops) != len(uv):          # çakışan yüz atılmasın
        raise RuntimeError(ad)
    q.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel()); d = ac(q, 'l_' + ad); (uzak_agac if ad == 'kuru_agac' else sade)(d, lo); q = d.data; q.polygons.foreach_set('use_smooth', np.ones(len(q.polygons), bool)); q.set_sharp_from_angle(angle=math.radians(70)); q.calc_loop_triangles(); l = np.array([t.loops for t in q.loop_triangles]).ravel(); vv = np.array([x.vertex_index for x in q.loops]); pp = np.array([x.co[:] for x in q.vertices], np.float32); nn = np.array([x.vector[:] for x in q.corner_normals], np.float32); uu = np.array([x.uv[:] for x in q.uv_layers[0].data], np.float32)
    al, _ = yaz(ad, 'lo', pp[vv[l]], nn[l], uu[l]); parts[ad] = dict(r=round(float(np.linalg.norm(p[:, [0, 2]], axis=1).max()), 3), top=round(float(p[:, 1].max()), 3), low=round(float(p[:, 1].min()), 3), hi=hi, lo=al)
by = META.get('asili_boyun'); pk.meta = dict(parts=parts, scale=S, hang=[1.95 * S, 4.165 * S, .075 * S], neck=[by[0] * S, by[2] * S, -by[1] * S] if by else None)
os.makedirs(CIK, exist_ok=True); yol = lambda s: os.path.join(CIK, 'prop_' + s); pk.yaz(yol('set.kfp')); h = BOY // 2; orm = np.stack([K['ao'][..., 0], K['puruz'][..., 0], K['metal'][..., 0]], -1).reshape(h, 2, h, 2, 3).mean((1, 3))
PS._webp(K['srgb'], yol('base.webp'), 86); PS._webp(K['nrm'], yol('nrm.webp'), 88); PS._webp(orm, yol('orm.webp'), 84)
print('BITTI', sum(p['hi']['tris'] for p in parts.values()), sum(p['lo']['tris'] for p in parts.values()), {s: round(os.path.getsize(yol(s)) / 1e6, 2) for s in ('set.kfp', 'base.webp', 'nrm.webp', 'orm.webp')}, 'boş üçgen %.4f' % iska.mean(), f'{time.time() - t0:.0f} sn')
