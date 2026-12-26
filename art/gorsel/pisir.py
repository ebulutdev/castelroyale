# Kule İttifakı — yüksek ayrıntılı modelden oyun modeline: sadeleştir → UV aç → pişir → .kfp + webp.
#
#   import pisir
#   pisir.pisir(kol.all_objects, 'kalkan', klasor, boy=1024, ucgen=(6000, 1800))
#   pisir.geri_oku('kalkan', klasor)          paketi ve dokuları diskten okuyup Blender nesnesi yapar (gözle denetim)
#
# Çıktı fp_rider biçimiyle aynıdır (client/js/fp/pack.js okur):
#   <ad>.kfp           <ad>.hi|lo. → pos i2×3 · nrm i1×3 · col u1×3 · ext u1×4 (kemik, metal, pürüz, takım) · uv u2×2 · skin u1×4 · idx
#   <ad>_base.webp     renk (sRGB)     <ad>_nrm.webp  normal (OpenGL, +Y yukarı)     <ad>_orm.webp  AO · pürüz · metal
# Her parça yalnız kendi ayrıntısını görsün diye pişirirken parçalar birbirinden uzağa taşınır (AO hariç).
import bpy, bmesh, json, math, os, struct, time
import numpy as np

TIP = {'float32': 'f4', 'uint32': 'u4', 'uint16': 'u2', 'int16': 'i2', 'uint8': 'u1', 'int8': 'i1'}
NP = {v: np.dtype(k) for k, v in TIP.items()}
three = lambda P: P[:, [0, 2, 1]] * np.array([1, 1, -1], np.float32)          # Blender (z yukarı) → three.js (y yukarı)
blend = lambda P: P[:, [0, 2, 1]] * np.array([1, -1, 1], np.float32)


class Paket:
    def __init__(s): s.meta, s.arr, s.blob = {}, {}, bytearray()

    def koy(s, ad, a):
        a = np.ascontiguousarray(a); s.blob += b'\0' * (-len(s.blob) % 4)
        s.arr[ad] = [TIP[a.dtype.name], len(s.blob), int(a.size)]; s.blob += a.tobytes()

    def yaz(s, yol):
        j = json.dumps({**s.meta, 'arrays': s.arr}, separators=(',', ':')).encode(); j += b' ' * (-(8 + len(j)) % 4)
        with open(yol, 'wb') as f: f.write(b'KFP1' + struct.pack('<I', len(j)) + j + bytes(s.blob))

    @staticmethod
    def oku(yol):
        b = open(yol, 'rb').read()
        if b[:4] != b'KFP1': raise ValueError(f'{yol}: KFP1 değil')
        n = struct.unpack('<I', b[4:8])[0]; m = json.loads(b[8:8 + n]); return m, lambda ad: np.frombuffer(b, NP[m['arrays'][ad][0]], m['arrays'][ad][2], 8 + n + m['arrays'][ad][1])


def _sec(nesneler, etkin):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in nesneler: o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = etkin


def _sade(kaynak, hedef, kol, ad):
    """Her parçayı yüzey alanına göre pay vererek sadeleştirir, tek ağda birleştirir. Dönen: (nesne, köşenin parça no)"""
    dg = bpy.context.evaluated_depsgraph_get(); par, alan = [], []
    for o in kaynak:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg); me.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0: me.flip_normals()
        me.calc_loop_triangles(); par.append(me); alan.append(sum(p.area for p in me.polygons))
    pay = np.array(alan) ** .62; pay = pay / pay.sum() * hedef; hep = bmesh.new(); no = []
    for i, me in enumerate(par):
        n = len(me.loop_triangles); h = max(20, int(pay[i])); t = bpy.data.objects.new('_s', me); kol.objects.link(t)
        if n > h:
            w = t.modifiers.new('w', 'WELD'); w.merge_threshold = max(t.dimensions) * 2e-4
            d = t.modifiers.new('d', 'DECIMATE'); d.ratio = h / n; d.use_collapse_triangulate = True
        bpy.context.view_layer.update(); q = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        k = len(hep.verts); hep.from_mesh(q); no += [i] * (len(hep.verts) - k)
        bpy.data.objects.remove(t, do_unlink=True); bpy.data.meshes.remove(me); bpy.data.meshes.remove(q)
    bmesh.ops.triangulate(hep, faces=hep.faces[:])
    for f in hep.faces: f.smooth = True
    me = bpy.data.meshes.new(ad); hep.to_mesh(me); hep.free(); me.materials.clear()
    for k in [a.name for a in me.attributes if not a.is_required and not a.is_internal]:
        if k in me.attributes: me.attributes.remove(me.attributes[k])
    me.set_sharp_from_angle(angle=math.radians(62)); o = bpy.data.objects.new(ad, me); kol.objects.link(o)
    return o, np.array(no)


def _uv_ac(o, boy):
    me = o.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap'); _sec([o], o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(64), island_margin=0, area_weight=.4, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=3.0 / boy)
    bpy.ops.object.mode_set(mode='OBJECT')


def _yay(mats, giris):
    """Principled girişini ışımaya bağlar (EMIT pişirme). Geri alma işlevi döner."""
    geri = []
    for m in mats:
        nt = m.node_tree; bs = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled'); cik = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission'); g = bs.inputs[giris]
        ek = [e]
        if giris == 'Metallic':                                  # metal kırmızıda, pürüz yeşilde: tek geçiş
            q = nt.nodes.new('ShaderNodeCombineColor'); ek.append(q); nt.links.new(q.outputs[0], e.inputs[0])
            for g, h in ((g, q.inputs[0]), (bs.inputs['Roughness'], q.inputs[1])):
                if g.is_linked: nt.links.new(g.links[0].from_socket, h)
                else: h.default_value = g.default_value
        elif g.is_linked: nt.links.new(g.links[0].from_socket, e.inputs[0])
        else: e.inputs[0].default_value = tuple(g.default_value)
        nt.links.new(e.outputs[0], cik.inputs['Surface']); geri.append((nt, bs, cik, ek))
    def al():
        for nt, bs, cik, ek in geri:
            nt.links.new(bs.outputs[0], cik.inputs['Surface'])
            for n in ek: nt.nodes.remove(n)
    return al


def _etiket(me, no, boy, pay=8):
    """Dokunun her pikseli hangi parçanın? (UV üçgenleri taranır, kenarlar pay kadar taşar) → boy×boy, boş = -1"""
    me.calc_loop_triangles(); U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2) * boy - .5; E = np.full((boy, boy), -1, np.int16)
    for t in me.loop_triangles:
        a, b, c = U[list(t.loops)]; x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0); x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, boy); d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); u = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d; v = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d; E[y0:y1, x0:x1][(u > -.02) & (v > -.02) & (u + v < 1.02)] = no[t.vertices[0]]
    for _ in range(pay):
        for ek, k in ((0, 1), (0, -1), (1, 1), (1, -1)): Q = np.roll(E, k, ek); m = (E < 0) & (Q >= 0); E[m] = Q[m]
    return E


def _pisir(kaynak, dusuk, no, boy, mesafe, yalniz_renk=False, kenar=6, ayri=False, gecis=None, maske=False):          # gecis: birlikte görünen parça kümeleri [bool dizi]; gölge her küme için ayrı pişer
    sc = bpy.context.scene; mats = list({s.material for o in kaynak for s in o.material_slots if s.material})
    if len(mats) and any(not o.material_slots or not o.material_slots[0].material for o in kaynak): raise ValueError('malzemesiz kaynak nesne var')
    img = bpy.data.images.new('_pis', boy, boy, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('_hedef'); m.use_nodes = True; nt = m.node_tree; ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = img; nt.nodes.active = ti
    dusuk.data.materials.clear(); dusuk.data.materials.append(m)
    me = dusuk.data; P0 = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P0); P0 = P0.reshape(-1, 3)
    b = sc.render.bake; b.use_selected_to_active = True; b.use_cage = False; b.cage_extrusion = mesafe; b.max_ray_distance = mesafe * 2.6; b.margin = kenar; b.margin_type = 'EXTEND'; b.use_clear = True; b.target = 'IMAGE_TEXTURES'; b.normal_space = 'TANGENT'
    n = len(kaynak); en = int(math.ceil(math.sqrt(n))); ad = float(np.ptp(P0, 0).max()) * 1.6; KA = np.array([((i % en) * ad, (i // en) * ad, 0) for i in range(n)], np.float32); yer = [o.matrix_world.copy() for o in kaynak]
    def ayir(ac):
        me.vertices.foreach_set('co', (P0 + (KA[no] if ac else 0)).astype(np.float32).ravel()); me.update()
        for o, M, k in zip(kaynak, yer, KA): N = M.copy(); N.translation = M.translation + (type(M.translation)(k.tolist()) if ac else M.translation * 0); o.matrix_world = N
        bpy.context.view_layer.update()
    sakli = [o for o in bpy.data.objects if o not in kaynak and o is not dusuk and not o.hide_render]
    gizli = [o for o in kaynak if o.hide_render]
    for o in sakli: o.hide_render = True
    for o in gizli: o.hide_render = False
    def cek(tur, ornek, giris=None, yalniz=False):
        t = time.time(); al = _yay(mats, giris) if giris else None; sc.cycles.samples = ornek; _sec([dusuk] if yalniz else [*kaynak, dusuk], dusuk)
        try:
            for _ in range(6):                                  # ilk pişirme (ya da ekran kartı başka işle doluyken) sessizce siyah dönebiliyor
                bpy.ops.object.bake(type=tur); a = np.empty(boy * boy * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(boy, boy, 4)[..., :3].copy()
                if a.max() > 0: break
                time.sleep(1.5)
            else: raise RuntimeError(f'{giris or tur} pişirilemedi (siyah)')
        finally:
            if al: al()
        print(f'[pisir] {giris or tur} {time.time() - t:.1f} sn', flush=True); return a
    try:
        ayir(True)
        if yalniz_renk: return dict(base=cek('EMIT', 24, 'Base Color'))
        mr = cek('EMIT', 12, 'Metallic'); K = dict(base=cek('EMIT', 24, 'Base Color'), metal=mr[..., :1], puruz=mr[..., 1:2], nrm=cek('NORMAL', 12))
        if maske: b.margin = 0; K['maske'] = cek('EMIT', 12, 'Metallic')[..., 1:2]; b.margin = kenar          # kenar taşırılmadan: ışının modele değdiği pikseller
        ayir(ayri)          # ayri: parçalar tek bir şeyin üyesi değil (eşya takımı) → birbirini gölgelemesin
        b.use_selected_to_active = False
        for o in kaynak: o.hide_render = True                   # yoksa aynı yerdeki kaynak model her yeri gölgeler
        if gecis is None or len(gecis) < 2: K['ao'] = cek('AO', 96, yalniz=True)
        else:
            E = _etiket(me, no, boy); top, say = np.zeros((boy, boy, 3), np.float32), np.zeros((boy, boy, 1), np.float32)
            for g in gecis:
                g = np.asarray(g, bool); P = P0.copy(); P[~g[no], 2] -= 60; me.vertices.foreach_set('co', P.ravel()); me.update(); bpy.context.view_layer.update(); gor = (E < 0) | g[np.maximum(E, 0)]; a = cek('AO', 64, yalniz=True); top += a * gor[..., None]; say += gor[..., None]
            K['ao'] = top / np.maximum(say, 1)
    finally:
        ayir(False); b.use_selected_to_active = False
        for o in (*sakli, *kaynak): o.hide_render = False
        for o in gizli: o.hide_render = True
    dusuk.data.materials.clear(); bpy.data.materials.remove(m); bpy.data.images.remove(img)
    return K


def genislet(K, dolu, n=8):
    """Adaların kenar pikselini boşluğa taşır (küçültülünce kenarda siyah çizgi çıkmasın)"""
    for _ in range(n):
        yeni = np.zeros_like(dolu); top = {k: np.zeros_like(a) for k, a in K.items()}; say = np.zeros(dolu.shape, np.float32)
        for e, y in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(dolu, y, e); say += m
            for k, a in K.items(): top[k] += np.roll(a, y, e) * m[..., None]
        yeni = (say > 0) & ~dolu
        for k, a in K.items(): a[yeni] = top[k][yeni] / say[yeni][:, None]
        dolu = dolu | yeni
    return K


def _yon_aktar(yakin, uzak):
    """Uzak modelin köşe yönlerini yakın modelden alır (normal dokusu yakın modelin yönlerine göre pişti).
    İnce sacda en yakın yüz iç taraf olabilir: yalnız aynı yöne bakan yüzler aranır."""
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    from mathutils import Vector
    V = [v.co.copy() for v in yakin.vertices]; F = [tuple(p.vertices) for p in yakin.polygons]; agac = BVHTree.FromPolygons(V, F); kn = [Vector(n.vector) for n in yakin.corner_normals]; boy = max((v.co.length for v in yakin.vertices), default=1)
    N = [Vector(n.vector) for n in uzak.corner_normals]
    for p in uzak.polygons:
        for li in p.loop_indices:
            # köşenin biraz içinden bak: komşu yüzün değil kendi yüzünün karşılığı bulunsun
            c = uzak.vertices[uzak.loops[li].vertex_index].co.lerp(p.center, .04); iyi = None
            for k in (.006, .02, .06):
                for q, n, i, d in agac.find_nearest_range(c, boy * k):
                    puan = d + boy * .02 * (1 - n.dot(p.normal))
                    if n.dot(p.normal) > .35 and (iyi is None or puan < iyi[0]): iyi = (puan, q, i)
                if iyi: break
            if iyi:
                f = yakin.polygons[iyi[2]]; a, b, e = f.loop_indices; m = barycentric_transform(iyi[1], *(V[j] for j in f.vertices), kn[a], kn[b], kn[e])
                if m.length > 1e-6 and m.normalized().dot(p.normal) > .1: N[li] = m.normalized()
    uzak.normals_split_custom_set([tuple(n) for n in N])


def _webp(a, yol, kalite):
    a = np.clip(a, 0, 1); h, w = a.shape[:2]; im = bpy.data.images.new('_w', w, h); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], -1).astype(np.float32).ravel()); im.file_format = 'WEBP'; im.save(filepath=yol, quality=kalite); bpy.data.images.remove(im)


def _seviye(pk, ad, sev, me, K, boy, takim):
    me.calc_loop_triangles(); T = len(me.loop_triangles); L = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get('loops', L)
    v = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', v); P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)[v[L]]
    N = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)[L]; U = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2)[L]
    P, N = three(P), three(N); ext = float(np.abs(P).max()); x, y = (np.clip((U[:, i] * boy).astype(int), 0, boy - 1) for i in (0, 1))
    Q = np.concatenate([np.round(P / ext * 32767), np.clip(np.round(N * 127), -127, 127), np.clip(np.round(U * 65535), 0, 65535)], 1).astype(np.int32)
    _, ilk, ters = np.unique(Q, axis=0, return_index=True, return_inverse=True); I = ters.ravel(); x, y = x[ilk], y[ilk]; n = len(ilk)
    EX = np.stack([np.zeros(n), K['metal'][y, x, 0] * 255, np.clip(K['puruz'][y, x, 0] * 254, 0, 254), np.full(n, 255 if takim else 0)], 1)
    on = f'{ad}.{sev}.'
    for k, a in (('pos', Q[ilk, :3].astype(np.int16)), ('nrm', Q[ilk, 3:6].astype(np.int8)), ('col', np.round(np.clip(K['srgb'][y, x], 0, 1) * 255).astype(np.uint8)), ('ext', np.round(EX).astype(np.uint8)), ('uv', Q[ilk, 6:8].astype(np.uint16)), ('skin', np.zeros((n, 4), np.uint8)), ('idx', I.astype(np.uint16 if n < 65536 else np.uint32))): pk.koy(on + k, a)
    return {'ext': ext, 'verts': n, 'tris': T}


def pisir(nesneler, ad, klasor, boy=1024, ucgen=(6000, 1800), dusuk=None, takim=False):
    """nesneler: yüksek ayrıntılı ağlar · dusuk: elle yapılmış oyun modeli (tek nesne; verilmezse sadeleştirilir). Dönen: ölçü tablosu"""
    import onizle
    t0 = time.time(); os.makedirs(klasor, exist_ok=True); kaynak = [o for o in nesneler if o.type == 'MESH' and len(o.data.polygons)]
    if not kaynak: raise ValueError(f'{ad}: pişirilecek ağ yok')
    onizle.motor(64, 64, 16); kol = bpy.data.collections.get('KI_pisir') or bpy.data.collections.new('KI_pisir')
    if kol.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(kol)
    if dusuk is None: ob, no = _sade(kaynak, ucgen[0], kol, ad)
    else:
        ob = dusuk
        if ob.matrix_world != type(ob.matrix_world)(): raise ValueError('elle yapılan modelin dönüşümü uygulanmış olmalı')
        no = np.zeros(len(ob.data.vertices), int)
        if len(kaynak) > 1: print('[pisir] uyarı: elle verilen modelde parçalar ayrılmaz; iç içe parçalar birbirinin rengini alabilir')
    if dusuk is None or not ob.data.uv_layers: _uv_ac(ob, boy)
    P = np.array([v.co[:] for v in ob.data.vertices]); K = _pisir(kaynak, ob, no if dusuk is None else np.zeros(len(P), int), boy, float(np.ptp(P, 0).max()) * .010)
    b = np.maximum(K['base'], 0); K['srgb'] = np.where(b <= .0031308, b * 12.92, 1.055 * np.power(np.maximum(b, 1e-6), 1 / 2.4) - .055)
    lo = bpy.data.objects.new(ad + '_lo', ob.data.copy()); kol.objects.link(lo); d = lo.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, ucgen[1] / max(1, len(ob.data.polygons))); d.use_collapse_triangulate = True
    bpy.context.view_layer.update(); lm = bpy.data.meshes.new_from_object(lo.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(lo, do_unlink=True); _yon_aktar(ob.data, lm)
    pk = Paket(); hi, al = _seviye(pk, ad, 'hi', ob.data, K, boy, takim), _seviye(pk, ad, 'lo', lm, K, boy, takim)
    pk.meta['units'] = {ad: {'hi': hi, 'lo': al, 'bones': ['kok'], 'parents': [-1], 'pivots': {'kok': [0, 0, 0]}}}
    yol = lambda s: os.path.join(klasor, ad + s); pk.yaz(yol('.kfp')); orm = np.stack([K['ao'][..., 0], K['puruz'][..., 0], K['metal'][..., 0]], -1)
    _webp(K['srgb'], yol('_base.webp'), 90); _webp(K['nrm'], yol('_nrm.webp'), 93); _webp(orm, yol('_orm.webp'), 88)
    x = np.array([l.uv[:] for l in ob.data.uv_layers[0].data]); f = x.reshape(-1, 3, 2); s = (f.mean(1) * boy).astype(int).clip(0, boy - 1); bos = float((K['puruz'][s[:, 1], s[:, 0], 0] == 0).mean())
    alan = float(np.abs(np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])).sum() / 2)
    r = dict(ad=ad, kaynak_ucgen=int(sum(len(o.data.polygons) for o in kaynak)), hi=hi['tris'], lo=al['tris'], boy=boy, uv_doluluk=round(alan, 3), iska=round(bos, 4), kb={k: os.path.getsize(yol(k)) // 1024 for k in ('.kfp', '_base.webp', '_nrm.webp', '_orm.webp')}, sn=round(time.time() - t0, 1))
    if bos > .02: raise RuntimeError(f'{ad}: üçgenlerin %{bos * 100:.1f} kadarı kaynağa isabet etmedi (cage mesafesi ya da ters yüzey)')
    print('[pisir]', json.dumps(r, ensure_ascii=False), flush=True); return r


def geri_oku(ad, klasor, sev='hi', kol=None):
    """Oyunun göreceği hâl: paketi ve dokuları diskten okuyup nesne yapar"""
    m, al = Paket.oku(os.path.join(klasor, ad + '.kfp')); u = m['units'][ad][sev]; on = f'{ad}.{sev}.'
    P = blend(al(on + 'pos').reshape(-1, 3).astype(np.float32) / 32767 * u['ext']); N = blend(al(on + 'nrm').reshape(-1, 3).astype(np.float32) / 127); U = al(on + 'uv').reshape(-1, 2).astype(np.float32) / 65535; I = al(on + 'idx').astype(int)
    me = bpy.data.meshes.new(ad + '_oyun'); me.from_pydata(P.tolist(), [], I.reshape(-1, 3).tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', U[I].ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(I) // 3, bool)); me.normals_split_custom_set(N[I].tolist())
    mt = bpy.data.materials.new(ad + '_oyun'); mt.use_nodes = True; nt = mt.node_tree; bs = nt.nodes['Principled BSDF']; L = nt.links.new
    def doku(s, renk): t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(klasor, f'{ad}_{s}.webp'), check_existing=False); t.image.colorspace_settings.name = renk; return t.outputs[0]
    ay = nt.nodes.new('ShaderNodeSeparateColor'); L(doku('orm', 'Non-Color'), ay.inputs[0]); L(doku('base', 'sRGB'), bs.inputs['Base Color']); L(ay.outputs[1], bs.inputs['Roughness']); L(ay.outputs[2], bs.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; L(doku('nrm', 'Non-Color'), nm.inputs['Color']); L(nm.outputs[0], bs.inputs['Normal']); me.materials.append(mt)
    o = bpy.data.objects.new(ad + '_oyun', me); (kol or bpy.context.scene.collection).objects.link(o); return o
