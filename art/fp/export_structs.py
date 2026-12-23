# Yapılar → client/assets/fp/struct_<ad>.kfp + struct_<ad>.webp (baz renk × ortam gölgesi)
#   blender -b -P art/fp/export_structs.py -- [--part=1/4] [--only=tower_1,...] [--parca] [--ayrinti]
# --ayrinti: yalnız döşenen yakın ayrıntı dokusunu üretir → client/assets/fp/detail_struct.webp (gri; sol yarı yükseklik, sağ yarı renk çarpanı;
#   yukarıdan aşağıya katmanlar: 0 taş yüzeyi, 1 taş örgü, 2 ahşap, 3 kiremit, 4 kumaş, 5 metal, 6 sıva, 7 çatlak)
# --parca: yeniden pişirmez; var olan .kfp dosyalarına yalnız parça bilgisini (part, prt) ekler.
#   part (u2, üçgen başına parça no) · prt (u1×8, parça başına): malzeme sınıfı, damar ekseni (0 gx, 1 yukarı, 2 gy), büyük yüz mü,
#   tabanı ve tavanı (top/255), kopma sırası (0 = kopmaz, 1 = ilk kopan), tohum, 0
import os
_FP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "common.py")
__file__ = _FP
exec(compile(open(_FP, encoding="utf-8").read(), _FP, "exec"))


def from_mb(fn, name, coll, bevel):
    mb = MB()
    fn(mb)
    mb.build(name, coll, bevel=bevel)


def tower(coll, lv):
    # Oyunun kalesi yalnız kameraya bakan iki yüzde ayrıntılı: fragmanın arka yüz tamamlayıcısı 360° görünüm verir
    build_tower(coll, 'blue', lv)
    tower_backfill(coll, 'blue', lv)


_stage = open(os.path.join(_ART, 'trailer', 'stage.py'), encoding='utf-8').read()
_i = _stage.index('def tower_backfill(')
_j = _stage.index('\ndef ', _i + 5)
exec(compile(_stage[_i:_j], 'stage.tower_backfill', 'exec'))

L = []   # (ad, kurucu(coll), çapa (gx, gy), üçgen bütçesi, doku boyu)
for lv in range(1, 6):
    L.append((f'tower_{lv}', lambda c, lv=lv: tower(c, lv), (7.0, 7.0), 30000, 2048))
for kind, b in CAMPS:
    if kind != 'scout':
        L.append((f'camp_{kind}_1', lambda c, b=b, k=kind: from_mb(lambda mb: b(mb, 'blue', random.Random(17)), k, c, 0.006), (0, 0), 14000, 1024))
for kind, b in TIERED_CAMPS:
    for t in (2, 3, 4, 5):
        def _mk(c, b=b, t=t, k=kind):
            mb = MB()
            b(mb, 'blue', random.Random(17 + t * 7), t, coll=c)
            mb.build(k, c, bevel=0.006)
        L.append((f'camp_{kind}_{t}', _mk, (0, 0), 14000, 1024))
for lv in range(1, 6):
    L.append((f'scout_{lv}', lambda c, lv=lv: _build_scout_tower(c, lv), (0, 0), 12000, 1024))
    L.append((f'lumber_{lv}', lambda c, lv=lv: _build_c_lumber(c, lv), (0, 0), 12000, 1024))
    L.append((f'outpost_{lv}', lambda c, lv=lv: _build_outpost(c, 0.0, lv), (0, 0), 14000, 1024))
for m, post, arm, bev in (('wood', wood_post, wood_arm, 0.0), ('stone', stone_post, stone_arm, 0.01)):
    L.append((f'wall_{m}_post', lambda c, f=post, bev=bev: from_mb(lambda mb: f(mb, random.Random(5)), 'w', c, bev), (0, 0), 1500, 512))
    for i, (key, d) in enumerate(ARMS.items()):
        L.append((f'wall_{m}_{key}', lambda c, f=arm, d=d, i=i, bev=bev: from_mb(lambda mb: f(mb, d, random.Random(30 + i)), 'w', c, bev), (0, 0), 1500, 512))
for kind, b in BARRIER_TOWERS:
    L.append((f'def_{kind}', lambda c, b=b: from_mb(lambda mb: b(mb, 'blue', random.Random(9)), 'd', c, 0.006), (0, 0), 10000, 1024))
L.append(('den', lambda c: _build_wolf_den(c, ruined=False), (0, 0), 14000, 1024))
L.append(('den_ruined', lambda c: _build_wolf_den(c, ruined=True), (0, 0), 12000, 1024))
L.append(('totem', lambda c: _build_wolf_totem(c), (0, 0), 3000, 256))
L.append(('trap', lambda c: _build_wolf_trap(c, sprung=False), (0, 0), 3000, 256))
L.append(('trap_sprung', lambda c: _build_wolf_trap(c, sprung=True), (0, 0), 3000, 256))


# ---- Parçalar: yakın ayrıntı dokusunun türü ve yönü, hasarda kopanlar, yıkılışta tek tek düşenler
SINIF = {'stone': 1, 'rock': 2, 'cliff': 2, 'wood': 3, 'woodh': 3, 'tile': 4, 'cloth': 5, 'metal': 6, 'gold': 6, 'plaster': 7, 'lamp': 8, 'glass': 8}
R2 = math.sqrt(0.5)


def fix_winding(ob):
    """Kaynakta bazı kutu ve prizmalar ters sarımlı (Blender iki yüzü de çizer, oyun arka yüzü çizmez): kapı, kemer taşı ve pencere camı
    birinci şahısta görünmüyordu. İçe bakan parçaların yüzleri çevrilir."""
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    n = len(bm.verts)
    co = np.array([v.co[:] for v in bm.verts])
    same = np.unique(np.round(co * 2500).astype(np.int64), axis=0, return_inverse=True)[1]
    par = list(range(same.max() + 1))

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    for f in bm.faces:
        a = find(same[f.verts[0].index])
        for v in f.verts[1:]:
            b = find(same[v.index])
            if a != b:
                par[b] = a
    groups = {}
    for f in bm.faces:
        groups.setdefault(find(same[f.verts[0].index]), []).append(f)
    def center(fs):
        return sum((f.calc_center_median() * f.calc_area() for f in fs), Vector()) / max(sum(f.calc_area() for f in fs), 1e-12)

    def outward(fs, c):
        """(dışa bakma toplamı, hacimlilik): düz levhanın kendi merkezine göre hacimliliği 0'dır"""
        d = [(f.calc_center_median() - c).dot(f.normal) * f.calc_area() for f in fs]
        return sum(d), sum(abs(x) for x in d) / max(sum(f.calc_area() for f in fs), 1e-12) ** 1.5
    before = [f.normal.copy() for f in bm.faces]
    # Kenarla bağlı adacıklar: prizmanın yanları ile kapağı kendi içinde ters olabilir; silindirin kapağı ayrı adacıktır
    isle, isles = {}, []
    for f in bm.faces:
        if f in isle:
            continue
        run, k = [f], len(isles)
        isle[f] = k
        for g in run:
            for e in g.edges:
                for h in e.link_faces:
                    if h not in isle:
                        isle[h] = k; run.append(h)
        isles.append(run)
    body = {f: k for k, fs in groups.items() for f in fs}
    solid = [fs for fs in isles if len(fs) > 3 and outward(fs, center(fs))[1] > 0.004]
    bmesh.ops.recalc_face_normals(bm, faces=[f for fs in solid for f in fs])
    bm.normal_update()
    own, flip = {id(fs) for fs in solid}, []
    mids = {k: center(fs) for k, fs in groups.items()}
    for fs in isles:
        k = body[fs[0]]
        if id(fs) not in own and len(groups[k]) <= len(fs):
            continue                                                    # tek başına düz levha: yönüne dokunma
        if outward(fs, center(fs) if id(fs) in own else mids[k])[0] < -1e-9:
            flip += fs
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.normal_update()
    turned = sum(f.normal.dot(q) < 0 for f, q in zip(bm.faces, before))
    bm.to_mesh(ob.data); bm.free()
    print(f'[fp] ters sarım: {len(groups)} parçada {turned}/{len(before)} yüz çevrildi')


def source_parts(ob, top):
    """Birleştirilmiş, henüz sadeleştirilmemiş ağ (three eksenleri) → (yüz ağacı, yüz → parça, parça tablosu)"""
    me = ob.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    # Aynı yerdeki köşeler aynı parçadır (silindir kapağı ayrı eklenir)
    _, same = np.unique(np.round(co * 2500).astype(np.int64), axis=0, return_inverse=True)
    par = np.arange(same.max() + 1)

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    polys = [tuple(p.vertices) for p in me.polygons]
    for vs in polys:
        a = find(same[vs[0]])
        for v in vs[1:]:
            b = find(same[v])
            if a != b:
                par[b] = a
    pid = np.array([find(same[vs[0]]) for vs in polys])
    roots, pid = np.unique(pid, return_inverse=True)
    N = len(roots)
    names = [s.material.name.split('.')[0].lower() if s.material else '' for s in ob.material_slots] or ['']
    pc = np.array([SINIF.get(names[p.material_index], 0) for p in me.polygons], np.int32)
    skin = np.array([names[p.material_index] == 'skin' for p in me.polygons])
    G = np.stack([(co[:, 0] + co[:, 2]) * R2, co[:, 1], (co[:, 2] - co[:, 0]) * R2], 1)          # ızgara eksenleri: gx, yukarı, gy
    lo, hi = np.full((N, 3), 1e9), np.full((N, 3), -1e9)
    cls, ax, who = np.zeros(N, int), np.zeros(N, int), np.zeros(N, bool)
    faces = [[] for _ in range(N)]
    for f, k in enumerate(pid):
        faces[k].append(f)
    for k in range(N):
        v = np.unique(np.concatenate([polys[f] for f in faces[k]]))
        q = G[v]
        lo[k], hi[k] = q.min(0), q.max(0)
        cls[k] = np.bincount(pc[faces[k]]).argmax()
        who[k] = skin[faces[k]].any()
        d = q - q.mean(0)
        ax[k] = np.abs(np.linalg.eigh(d.T @ d)[1][:, -1]).argmax()
    size = np.sort(hi - lo, 1)
    area = np.zeros(N)
    np.maximum.at(area, pid, [p.area for p in me.polygons])
    big = (size[:, 1] > 0.5) & (cls <= 2) & (cls > 0) & (area > 0.12)          # örgü taş: geniş düz yüz (kemer taşı, kaya değil)
    # Kopma sırası: küçük taş, kiremit ve tahtalar; kalan her parça yere bağlı kalmalı
    pad = 0.012
    A = np.ones((N, N), bool)
    for a in range(3):
        A &= (lo[:, None, a] <= hi[None, :, a] + pad) & (lo[None, :, a] <= hi[:, None, a] + pad)
    np.fill_diagonal(A, False)
    mid = (lo + hi) / 2
    near_man = np.zeros(N, bool)
    for k in np.nonzero(who)[0]:                                    # nöbetçinin gövdesi, yayı, başlığı kopmaz
        near_man |= np.linalg.norm(mid - mid[k], axis=1) < 0.42
    dec = np.isin(cls, (5, 6, 8)) | who                             # bayrak, demir, lamba taşıyan parça yerinde kalır
    small = (size[:, 2] < 0.62) & (size[:, 1] < 0.42)
    cand = small & np.isin(cls, (1, 2, 3, 4, 7)) & ~near_man & (hi[:, 1] > 0.18) & ~((A & dec[None, :]).any(1) & (cls != 4))
    rng = np.random.RandomState(7)
    order = rng.permutation(np.nonzero(cand)[0])
    rank = np.zeros(N, int)
    alive = np.ones(N, bool)
    ground = lo[:, 1] < 0.06

    def held():
        seen = ground & alive
        edge = seen
        while edge.any():
            nxt = A[edge].any(0) & alive & ~seen
            seen = seen | nxt; edge = nxt
        return seen
    loose = alive & ~held()                                         # kaynakta zaten boşta duran (dokunma)
    # Alttan dayanan: j'nin üstü k'nin tabanında ve k'nin izinin en az çeyreğini taşıyor
    w = [np.minimum(hi[:, None, a], hi[None, :, a]) - np.maximum(lo[:, None, a], lo[None, :, a]) for a in (0, 2)]
    foot = np.maximum((hi[:, 0] - lo[:, 0]) * (hi[:, 2] - lo[:, 2]), 1e-6)
    under = (w[0] > 0) & (w[1] > 0) & (w[0] * w[1] > 0.25 * foot[None, :]) & (np.abs(hi[:, None, 1] - lo[None, :, 1]) < 0.045)
    np.fill_diagonal(under, False)
    want, done = max(1, int(len(order) * 0.4)), []
    for k in order:
        if len(done) >= want:
            break
        alive[k] = False
        rests = under[k] & alive                                    # üstünde duranların başka dayanağı kaldı mı
        if (rests & ~(under & alive[:, None]).any(0)).any() or (alive & ~held() & ~loose).any():
            alive[k] = True
        else:
            done.append(k)
    for i, k in enumerate(done):
        rank[k] = 1 + int(i / max(1, len(done) - 1) * 254)
    T = np.zeros((N, 8), np.uint8)
    T[:, 0], T[:, 1], T[:, 2] = cls, ax, big
    T[:, 3], T[:, 4] = np.clip(lo[:, 1] / top * 255, 0, 255), np.clip(hi[:, 1] / top * 255, 0, 255)
    T[:, 5], T[:, 6] = rank, rng.randint(0, 256, N)
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons([tuple(c) for c in co], polys)
    return tree, pid, T


def tag(P, idx, src, name):
    """Son ağın her üçgenine kaynaktaki parçasını yazar: yakın yüzler içinde normali en uygun olan"""
    tree, pid, T = src
    tri = P[idx.reshape(-1, 3)]
    c, n = tri.mean(1), np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    out, miss = np.zeros(len(tri), np.uint16), 0
    for i in range(len(tri)):
        q = Vector(c[i])
        best, bs = None, -1e9
        for co, no, f, d in tree.find_nearest_range(q, 0.02):
            s = no.dot(Vector(n[i])) - d * 30
            if s > bs:
                bs, best = s, f
        if best is None:
            miss += 1
            best = tree.find_nearest(q)[2]
        out[i] = pid[best]
    used, inv = np.unique(out, return_inverse=True)
    T = T[used]
    print(f'[fp] {name}: {len(T)} parça, uzak {miss}/{len(tri)}, kopabilir {int((T[:, 5] > 0).sum())}, sınıf {np.bincount(T[:, 0], minlength=9).tolist()}')
    return inv.astype(np.uint16), T


def read_pack(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[4:8])[0]
    meta = json.loads(b[8:8 + n])
    D = {'f4': np.float32, 'u4': np.uint32, 'u2': np.uint16, 'i2': np.int16, 'u1': np.uint8, 'i1': np.int8}
    pk = Pack()
    for k, (t, at, m) in meta.pop('arrays').items():
        pk.put(k, np.frombuffer(b, D[t], m, 8 + n + at).copy())
        pk.__dict__.setdefault('raw', {})[k] = np.frombuffer(b, D[t], m, 8 + n + at).copy()
    pk.meta = meta
    return pk


def export(name, fn, anchor, budget, tex):
    t0 = time.time()
    coll = new_coll('fps_' + name)
    fn(coll)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    tmp = new_coll('fps_tmp')
    A = Matrix.Translation(-Vector(B((anchor[0], anchor[1], 0))))
    obs = []
    for o in list(coll.all_objects):
        if o.type != 'MESH' or o.hide_render:
            continue
        ob = to_mesh_object(o, tmp, name, A @ o.matrix_world, dg)
        if any(d > 40 for d in ob.dimensions):          # sahne zemini / hacim kutusu değil
            bpy.data.objects.remove(ob, do_unlink=True)
            continue
        obs.append(ob)
    ob = join(obs, name)
    # yarı saydam zemin pedi yüzleri atılır (3B'de arazi zaten var)
    pad = [i for i, s in enumerate(ob.material_slots) if s.material and s.material.name.startswith('ground')]
    if pad:
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in pad], context='FACES')
        bm.to_mesh(ob.data); bm.free()
    fix_winding(ob)
    if '--parca' in ARGS:
        world_to_three(ob)
        old = read_pack(os.path.join(FP_OUT, f'struct_{name}.kfp'))
        P, idx = old.raw['pos'].reshape(-1, 3) / 32767 * old.meta['ext'], old.raw['idx'].astype(np.int64)
        part, T = tag(P, idx, source_parts(ob, old.meta['top']), name)
        pk = Pack(); pk.meta = old.meta
        for k, a in old.raw.items():
            if k not in ('part', 'prt'):
                pk.put(k, a)
        pk.put('part', part); pk.put('prt', T)
        pk.save(f'struct_{name}.kfp')
        drop_coll(tmp); drop_coll(coll)
        return
    n0 = tri_count(ob.data)
    kaynak = ob.copy(); kaynak.data = ob.data.copy()                # parça bilgisi sadeleştirmeden önceki ağdan okunur
    if n0 > budget:
        weld(ob, 0.0008)
        decimate(ob, budget)
    world_to_three(ob); world_to_three(kaynak)
    # Doku: açılım + baz renk + ortam gölgesi
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.new(name='fp'); ob.data.uv_layers.active = ob.data.uv_layers['fp']
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003, area_weight=0.6)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = {}
    sc.render.bake.target, sc.render.bake.margin = 'IMAGE_TEXTURES', 4
    mats = [s.material for s in ob.material_slots if s.material]
    for kind in ('EMIT', 'AO'):
        im = bpy.data.images.new(f'{name}_{kind}', tex, tex, float_buffer=True)
        nodes = []
        for m in set(mats):
            n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im
            m.node_tree.nodes.active = n
            nodes.append((m, n))
        restore = emit_basecolor(mats) if kind == 'EMIT' else (lambda: None)
        sc.cycles.samples = 12 if kind == 'EMIT' else 48
        bpy.ops.object.bake(type=kind)
        restore()
        for m, n in nodes:
            m.node_tree.nodes.remove(n)
        px = np.empty(tex * tex * 4, np.float32); im.pixels.foreach_get(px)
        img[kind] = px.reshape(tex, tex, 4)
        bpy.data.images.remove(im)
    lin = np.clip(img['EMIT'][..., :3], 0, 1) * (0.32 + 0.68 * np.clip(img['AO'][..., :1], 0, 1))
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-6), 1 / 2.4) - 0.055)
    out = np.ones((tex, tex, 4), np.float32); out[..., :3] = srgb
    save_rgba_webp(out, os.path.join(FP_OUT, f'struct_{name}.webp'), quality=86, mode='RGB')

    me = ob.data
    nl = len(me.loops)
    uv = np.empty(nl * 2, np.float32); me.uv_layers['fp'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    col = np.full((nl, 4), 0.5, np.float32)
    ca = me.color_attributes.get('Col')
    if ca is not None and ca.domain == 'CORNER':
        buf = np.empty(nl * 4, np.float32); ca.data.foreach_get('color', buf); col = buf.reshape(-1, 4)
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
    lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
    ml = np.repeat(mi, lt)
    props = np.array([mat_props(s.material.name if s.material else '') for s in ob.material_slots], np.float32)
    ex = np.zeros((nl, 8), np.int32)
    ex[:, 0] = np.round(props[ml, 0] * 255); ex[:, 1] = np.round(props[ml, 1] * 255)
    ex[:, 2] = np.where(is_team(col[:, :3]), 255, 0); ex[:, 3] = props[ml, 2] * 255
    ex[:, 4:6] = np.round(np.clip(uv, 0, 1) * 65535)
    P, Nn, _, X, idx, _ = loops_to_arrays(me, np.zeros((nl, 3), np.float32), ex)
    pk = Pack()
    ext = float(np.abs(P).max())
    pk.put('pos', np.round(P / ext * 32767).astype(np.int16)); pk.put('nrm', Nn)
    pk.put('ext', X[:, :4].astype(np.uint8)); pk.put('uv', X[:, 4:6].astype(np.uint16))
    pk.put('idx', idx.astype(np.uint16) if len(P) < 65536 else idx)
    pk.meta = {'ext': ext, 'tris': len(idx) // 3, 'top': round(float(P[:, 1].max()), 3), 'rad': round(float(np.hypot(P[:, 0], P[:, 2]).max()), 3)}
    part, T = tag(P, idx.astype(np.int64), source_parts(kaynak, pk.meta['top']), name)
    pk.put('part', part); pk.put('prt', T)
    bpy.data.objects.remove(kaynak, do_unlink=True)
    pk.save(f'struct_{name}.kfp')
    print(f'[fp] {name}: {n0} → {len(idx) // 3} üçgen, takım %{100 * (ex[:, 2] > 0).mean():.0f}, {time.time() - t0:.1f}s')
    drop_coll(tmp); drop_coll(coll)


# ---- Yakın ayrıntı dokuları (hepsi kenarsız döşenir)
def ayrinti(S=512):
    rng = np.random.RandomState(41)
    yy, xx = np.mgrid[0:S, 0:S] / S                                                   # satır = v (aşağı doğru), sütun = u

    def noise(fx, fy=None, seed=0, u=xx, v=yy):
        """Dönemli gradyan gürültüsü, −1..1 (fx × fy hücre)"""
        fy = fy or fx
        a = np.random.RandomState(seed + fx * 131 + fy * 17).uniform(0, 2 * np.pi, (fy, fx))
        x, y = u * fx, v * fy
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        f, g = x - i, y - j
        s, t = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10)
        d = lambda q, w: np.cos(a[(j + w) % fy, (i + q) % fx]) * (f - q) + np.sin(a[(j + w) % fy, (i + q) % fx]) * (g - w)
        return ((d(0, 0) * (1 - s) + d(1, 0) * s) * (1 - t) + (d(0, 1) * (1 - s) + d(1, 1) * s) * t) * 1.5

    def fbm(f, n=5, seed=0, gain=0.5, fy=None, **k):
        out, amp, tot = 0, 1.0, 0
        for o in range(n):
            out = out + amp * noise(f * 2 ** o, (fy or f) * 2 ** o, seed + o * 7, **k); tot += amp; amp *= gain
        return out / tot

    def cells(n, seed=0, jit=0.9, u=xx, v=yy):
        """Dönemli hücre gürültüsü → (en yakın uzaklık, ikinciyle fark, hücre rastgeleliği), hücre boyu birim"""
        r = np.random.RandomState(seed); P = 0.5 + (r.rand(n, n, 2) - 0.5) * jit; R = r.rand(n, n)
        x, y = u * n, v * n
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        d1, d2, id1 = np.full(x.shape, 9.0), np.full(x.shape, 9.0), np.zeros(x.shape)
        for q in (-1, 0, 1):
            for w in (-1, 0, 1):
                a, b = (i + q) % n, (j + w) % n
                d = np.hypot(i + q + P[b, a, 0] - x, j + w + P[b, a, 1] - y)
                m = d < d1
                d2 = np.where(m, d1, np.minimum(d2, d)); id1 = np.where(m, R[b, a], id1); d1 = np.where(m, d, d1)
        return d1, d2 - d1, id1

    def grain(seed):
        """Izgarasız ince kum: hafif yumuşatılmış beyaz gürültü"""
        g = np.random.RandomState(seed).normal(0, 1, (S, S))
        for a in (0, 1):
            g = g * 0.5 + np.roll(g, 1, a) * 0.25 + np.roll(g, -1, a) * 0.25
        return np.clip(g * 1.3, -1.5, 1.5)
    st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    L = []                                                                                     # (yükseklik 0..1, renk çarpanı 0..1; 0.5 = değişmez)

    def tas(seed):
        w = fbm(4, 4, seed) * 0.05
        _, e, r = cells(7, seed + 3, u=xx + w, v=yy + fbm(4, 4, seed + 9) * 0.05)
        _, e2, r2 = cells(17, seed + 5, u=xx + w, v=yy - w)
        chip = (r - 0.5) * 0.30 * st(0.0, 0.10, e) + (r2 - 0.5) * 0.12 * st(0.0, 0.14, e2)       # yontulmuş yüzeyler
        pits = -0.20 * st(0.38, 0.70, fbm(19, 4, seed + 8, 0.72)) * st(-0.25, 0.35, noise(5, seed=seed + 14))
        h = 0.55 + chip + 0.16 * fbm(6, 6, seed + 1, 0.6) + pits + 0.03 * grain(seed + 2)
        c = 0.5 + 0.13 * fbm(3, 5, seed + 11, 0.6) + (r - 0.5) * 0.10 + (r2 - 0.5) * 0.05 + pits * 0.45 + 0.05 * grain(seed + 4)
        return h, c
    h0, c0 = tas(1)
    L.append((h0, c0))
    # Taş örgü: 6 sıra, şaşırtmalı kesme taş; derz çökük ve toprak dolgu
    h, c, rows = np.zeros((S, S)), np.zeros((S, S)), 6
    h1, c1 = tas(23)
    wx, wy = xx + 0.004 * fbm(8, 4, 5), yy + 0.004 * fbm(8, 4, 6)
    for k in range(rows):
        n = 3 if k % 2 else 4
        cut = np.cumsum(rng.uniform(0.75, 1.25, n)); cut = cut / cut[-1] + rng.rand()
        inrow = (np.floor(wy * rows) % rows).astype(int) == k
        ly = np.minimum(wy * rows % 1, 1 - wy * rows % 1) / rows
        for q in range(n):
            a, b = cut[q - 1] - (1 if q == 0 else 0), cut[q]
            lx = (wx - a) % 1
            m = inrow & (lx < b - a)
            ed = np.minimum(np.minimum(lx, b - a - lx), ly)
            rad = 0.013 + 0.007 * rng.rand()
            body = st(0.002, rad, ed - 0.0025 * (1 + noise(24, seed=k * 9 + q)))                          # yuvarlanmış kenar
            tilt = ((wy * rows % 1) - 0.5) * rng.uniform(-0.10, 0.10) + (lx / (b - a) - 0.5) * rng.uniform(-0.10, 0.10)
            tone = rng.uniform(-0.13, 0.12)
            h[m] = (0.16 + 0.05 * h1 + body * (0.40 + tilt + rng.uniform(-0.07, 0.07) + 0.42 * (h1 - 0.5)))[m]
            c[m] = (0.34 + 0.12 * fbm(20, 3, 3) + body * (0.17 + tone + 0.8 * (c1 - 0.5)))[m]
    L.append((h, c))
    # Ahşap: damar v boyunca; budak çevresinde akar
    u = xx + 0.030 * noise(2, 1, 3) + 0.012 * noise(5, 3, 4)
    for bx, by, k in ((0.22, 0.30, 0.030), (0.71, 0.77, 0.024), (0.55, 0.12, 0.016)):
        dx, dy = (xx - bx + 0.5) % 1 - 0.5, (yy - by + 0.5) % 1 - 0.5
        u = u + np.sign(dx) * k * np.exp(-(dx / 0.10) ** 2 - (dy / 0.16) ** 2) * st(0, 0.02, abs(dx))
    ring = 0.5 + 0.5 * np.sin(2 * np.pi * (u * 13 + 0.8 * noise(4, 1, 9, u=u)))
    fine = fbm(46, 3, 12, 0.6, fy=2, u=u) + 0.6 * noise(110, 5, 13, u=u)
    crack = st(0.70, 0.90, noise(26, 2, 17, u=u) * 0.5 + 0.5 + 0.10 * noise(60, 6, 18, u=u)) * st(-0.1, 0.3, noise(3, 2, 19))
    knot = sum(np.exp(-(((xx - bx + 0.5) % 1 - 0.5) / 0.022) ** 2 - (((yy - by + 0.5) % 1 - 0.5) / 0.034) ** 2) for bx, by in ((0.22, 0.30), (0.71, 0.77), (0.55, 0.12)))
    L.append((0.62 + 0.13 * ring + 0.16 * fine - 0.45 * crack - 0.25 * knot, 0.53 + 0.09 * ring + 0.13 * fine - 0.30 * crack - 0.26 * knot + 0.05 * fbm(3, 2, 30)))
    # Kiremit / arduvaz: ince damarlı kırık yüzey, yukarıdan aşağı su izi
    d, e, r = cells(5, 61, u=xx + 0.06 * fbm(4, 3, 62), v=yy + 0.06 * fbm(4, 3, 63))
    pit = st(0.28, 0.60, fbm(34, 3, 66, 0.7))
    L.append((0.55 + (r - 0.5) * 0.18 * st(0, 0.06, e) + 0.18 * fbm(9, 5, 64, 0.62) - 0.22 * pit, 0.5 + (r - 0.5) * 0.10 + 0.14 * fbm(22, 3, 65, fy=3) + 0.10 * fbm(6, 5, 67, 0.65) - 0.13 * pit))
    # Kumaş: bez ayağı dokuma, hafif kırışık
    n = 96
    a, b = np.sin(np.pi * n * xx + 0.5 * noise(20, seed=71)), np.sin(np.pi * n * yy + 0.5 * noise(20, seed=72))
    over = ((np.floor(n * xx) + np.floor(n * yy)) % 2).astype(bool)
    weave = np.where(over, np.abs(a) ** 0.7, np.abs(b) ** 0.7)
    fold = fbm(3, 3, 73, fy=2)
    slub = noise(90, 6, 74) * 0.5 + noise(6, 90, 75) * 0.5
    L.append((0.35 + 0.34 * weave + 0.30 * fold, 0.36 + 0.20 * weave + 0.10 * slub + 0.10 * fold))
    # Metal: çekiç izi, çizik, pas lekesi
    d, e, r = cells(9, 81)
    scr = np.zeros((S, S))
    for k in range(70):
        t, o, w = rng.uniform(-0.5, 0.5), rng.rand(2), rng.uniform(0.0008, 0.0022)
        dx, dy = (xx - o[0] + 0.5) % 1 - 0.5, (yy - o[1] + 0.5) % 1 - 0.5
        scr = np.maximum(scr, st(w, 0, abs(dx * np.sin(t) + dy * np.cos(t))) * st(0.16, 0.10, abs(dx)) * rng.uniform(0.3, 1))
    rust = st(0.12, 0.42, fbm(5, 5, 83, 0.6))
    L.append((0.45 + 0.30 * np.clip(d, 0, 1) ** 2 - 0.12 * scr + 0.05 * fbm(24, 3, 84) + 0.05 * rust, 0.52 + 0.16 * scr - 0.16 * rust + 0.06 * fbm(30, 3, 85)))
    # Sıva: mala izi, kabarcık, kılcal çatlak
    e = cells(4, 91, u=xx + 0.09 * fbm(5, 4, 92), v=yy + 0.09 * fbm(5, 4, 93))[1]
    hair = st(0.030, 0.004, e) * st(-0.1, 0.25, noise(5, seed=94))
    L.append((0.55 + 0.22 * fbm(5, 5, 95, 0.58) + 0.10 * fbm(26, 3, 96, fy=9) - 0.35 * hair, 0.52 + 0.13 * fbm(4, 5, 97, 0.62) - 0.22 * hair + 0.03 * grain(98)))
    # Çatlak: kalın ana kırık + ince kollar; renk kanalı = kırığa yakınlık (kopuk sıva/taş payı)
    u, v = xx + 0.070 * fbm(5, 5, 101, 0.6), yy + 0.070 * fbm(5, 5, 102, 0.6)
    e1, e2 = cells(3, 103, 0.95, u, v)[1], cells(8, 104, 0.95, u + 0.02 * noise(30, seed=105), v)[1]
    w1 = 0.020 * (0.25 + 1.1 * np.clip(noise(6, seed=106) * 0.9 + 0.5, 0, 1.2))
    big, thin = st(w1, w1 * 0.25, e1), st(0.030, 0.006, e2) * st(-0.05, 0.30, noise(5, seed=107)) * st(0.55, 0.12, e1)
    ck = np.maximum(big, thin * 0.75)
    L.append((0.8 - 0.75 * ck + 0.05 * h0, np.clip(np.maximum(st(0.34, 0.0, e1) * 0.8, ck), 0, 1)))
    sheet = np.concatenate([np.concatenate([np.clip(h, 0, 1), np.clip(c, 0, 1)], 1) for h, c in L], 0)
    out = np.repeat(sheet[::-1, :, None], 3, 2).astype(np.float32)                                  # save alt→üst ister
    save_rgba_webp(out, os.path.join(FP_OUT, 'detail_struct.webp'), quality=88, mode='RGB')
    print('[fp] detail_struct.webp', sheet.shape, os.path.getsize(os.path.join(FP_OUT, 'detail_struct.webp')) // 1024, 'KB', [f'{h.min():.2f}..{h.max():.2f}/{c.mean():.2f}' for h, c in L])


setup_scene()
# 'stone' malzemesinin tuğla deseni yatay düzlemde hesaplanır; dik duvarda aşağı akan şeritler bırakıyordu. Örgüyü yakın ayrıntı dokusu verir
_kw, _wear = WORLD_MATS['stone']
MAT['stone'] = mat_base('stone', **{k: v for k, v in _kw.items() if k != 'brick'})
layer_wear(MAT['stone'], _wear.get('cavity', 0), _wear.get('edge', 0), _wear.get('moss', 0), coat=_wear.get('coat', 0), **WEAR_W)
if '--ayrinti' in ARGS:
    ayrinti()
    L = []
only = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')), None)
part = next((a.split('=', 1)[1].split('/') for a in ARGS if a.startswith('--part=')), None)
for i, it in enumerate(L):
    if (only and it[0] not in only) or (part and i % int(part[1]) != int(part[0]) - 1):
        continue
    export(*it)
