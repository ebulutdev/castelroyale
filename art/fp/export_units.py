# Birlikler → client/assets/fp/unit_<ad>.kfp
#   blender -b -P art/fp/export_units.py -- [--only=soldier,commander] [--out=klasör]
# Her birlik: iskelet eklemlerine rijit bağlı tek mesh (yakın + uzak ayrıntı) + pişmiş eklem matrisleri (kare × eklem × 3×4).
import os
_FP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "common.py")
__file__ = _FP
exec(compile(open(_FP, encoding="utf-8").read(), _FP, "exec"))

SAMPLES = 20
UNITS = {   # birlik: (klipler, yakın üçgen, uzak üçgen)
    'soldier': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 12000, 1000),
    'archer': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 12000, 1000),
    'paladin': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 12000, 1000),
    'knight': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 12000, 1500),
    'commander': (('idle', 'walk', 'run', 'attack', 'skill', 'hurt', 'death'), 45000, 6000),
    'wolf': (('idle', 'walk', 'run', 'attack', 'hurt', 'death', 'idle2'), 12000, 1400),
    'wolf_alpha': (('idle', 'walk', 'run', 'attack', 'hurt', 'death', 'idle2'), 12000, 1500),
}

# malzeme adı → (metal, pürüz). Pürüz aynı zamanda SINIF kodudur: client/js/fp/units_mat.js yakın ayrıntıyı ve
# örnek başına ton farkını bu değerlerden tanır (zincir .50, at tüyü .55, deri .62, kıl .70, ahşap .74, kürk .80, kumaş .86).
SINIF = [('undercoat', 0.0, 0.80), ('fur', 0.0, 0.80), ('eye', 0.0, 0.15), ('gem', 0.1, 0.1), ('mail', 0.80, 0.50),
         ('steel', 0.94, 0.30), ('gold', 0.95, 0.27), ('trim', 0.9, 0.36), ('iron', 0.85, 0.44), ('metal', 0.9, 0.38),
         ('leather', 0.0, 0.62), ('hoof', 0.0, 0.46), ('coat', 0.0, 0.55), ('cape', 0.0, 0.86), ('cloth', 0.0, 0.86),
         ('lining', 0.0, 0.86), ('hair', 0.0, 0.70), ('mane', 0.0, 0.70), ('skin', 0.0, 0.52), ('wood', 0.0, 0.74)]


def mat_props(name):
    n = name.lower()
    return next(((m, r, False) for k, m, r in SINIF if k in n), (0.0, 0.82, False))


# Üçgen payı: göz yüze, miğfere ve silaha bakar; ayağın altına değil
PAY = (('head', 1.7), ('itemL', 1.2), ('itemR', 1.2), ('an', 0.6), ('h_', 0.8), ('hk_', 0.6))


def share(counts, budget):
    """Parça bütçeleri: küçük parça tam kalır, kalan pay büyüklere (üçgen^0.75 × önem) dağılır."""
    w = {k: n ** 0.75 * (1.0 if 'hhead' in counts and 'r_cape' in counts else next((v for p, v in PAY if k.replace('r_', '').startswith(p)), 1.0)) for k, n in counts.items()}
    lo, hi = 0.0, 1e4
    for _ in range(60):
        c = (lo + hi) / 2
        if sum(min(n, max(12, c * w[k])) for k, n in counts.items()) > budget:
            hi = c
        else:
            lo = c
    return {k: int(min(n, max(12, lo * w[k]))) for k, n in counts.items()}


def reduce_to(ob, target):
    for _ in range(4):
        n = tri_count(ob.data)
        if n <= target * 1.02:
            return
        md = ob.modifiers.new('dec', 'DECIMATE')
        md.ratio = target / n
        md.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='dec')


def split_tufts(ob, keep, copies, wide, coll):
    """Kurt kürkü: 15 köşeli (5 halka × 3) tutamlar gövdeden ayrılır, her biri 'copies' ince yaprakla (iki üçgen) yeniden kurulur.
    Sadeleştirici tutamı kırık üçgene çevirir; yaprak ise sivri kalır, aynı üçgenle post daha sık görünür."""
    me = ob.data
    nv = len(me.vertices)
    if 'fur_t' not in me.attributes:
        return None
    ed = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2)
    lab = np.arange(nv)
    while True:                                   # bağlı parça etiketleri
        m = np.minimum(lab[ed[:, 0]], lab[ed[:, 1]])
        new = lab.copy()
        np.minimum.at(new, ed[:, 0], m); np.minimum.at(new, ed[:, 1], m)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    root, size = np.unique(lab, return_counts=True)
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    ln = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', ln)
    vn = np.zeros((nv, 3), np.float32); np.add.at(vn, vi, ln.reshape(-1, 3))
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
    lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
    vmat = np.zeros(nv, np.int32); vmat[vi] = np.repeat(mi, lt)
    is_ = lambda i, *w: bool(me.materials[i]) and any(x in me.materials[i].name for x in w)
    tufts = [r for r, s in zip(root, size) if s == 15 and is_(vmat[r], 'fur')]
    if not tufts:
        return None
    rng = np.random.default_rng(7)
    keys_ = [a.name for a in me.attributes if a.name.startswith('fur_') and a.domain == 'POINT' and a.data_type == 'FLOAT']
    vals = {k: np.empty(nv, np.float32) for k in keys_}
    for k in keys_:
        me.attributes[k].data.foreach_get('value', vals[k])
    V, F, Nr, src, tt, rr = [], [], [], [], [], []
    for r in tufts:
        if rng.random() > keep:
            continue
        ix = np.nonzero(lab == r)[0]              # eğriden ağa: köşeler halka halka sıralı
        ring = co[ix].reshape(5, 3, 3)
        a, m, t = ring[0].mean(0), ring[2].mean(0), ring[4].mean(0)
        out = vn[ix].mean(0); out /= np.linalg.norm(out) + 1e-9
        ax = t - a; ln_ = np.linalg.norm(ax) + 1e-9
        side = np.cross(ax / ln_, out); side /= np.linalg.norm(side) + 1e-9
        rad = np.linalg.norm(ring[0] - a, axis=1).mean() * wide
        for c in range(copies):
            j = (0, 0) if c == 0 else (rng.uniform(-1, 1) * rad * 2.0, rng.uniform(-0.5, 0.35) * ln_)
            o = a + side * j[0] + ax / ln_ * j[1]
            L, w = rng.uniform(0.8, 1.2), rad * rng.uniform(0.75, 1.15)
            yaw = side * rng.uniform(-0.2, 0.2) * ln_
            up = out * rng.uniform(0.012, 0.026)
            b = len(V)
            mid = o + (m - a) * L * 0.8 + yaw * 0.4
            V += [o - out * 0.004, mid + side * w + up * 0.75, o + (t - a) * L + yaw + up, mid - side * w + up * 0.75]
            F += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
            Nr += [out, out + side * 0.55, out + ax / ln_ * 0.3, out - side * 0.55]
            src += [ix[0]] * 4; tt += [0.12, 0.55, 1.0, 0.55]; rr += [rng.random()] * 4
    nm = bpy.data.meshes.new(ob.name + '_tutam')
    nm.from_pydata([tuple(map(float, p)) for p in V], [], F)
    for m in me.materials:
        nm.materials.append(m)
    nm.polygons.foreach_set('material_index', np.full(len(F), vmat[tufts[0]], np.int32))
    src = np.array(src)
    for k in keys_:
        v = {'fur_t': np.array(tt), 'fur_rand': np.array(rr)}.get(k, vals[k][src]).astype(np.float32)
        nm.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', v)
    N = np.array(Nr, np.float32); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    nvi = np.empty(len(nm.loops), np.int32); nm.loops.foreach_get('vertex_index', nvi)
    nm.attributes.new('nfix', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', N[nvi].ravel())
    t = bpy.data.objects.new(nm.name, nm); coll.objects.link(t)
    # Kürkün altındaki deri biraz içeri çekilir: tutamlar arasından çıplak gövde değil gölge görünür
    drop = np.isin(lab, tufts)
    under = np.array([is_(i, 'undercoat', 'fur') for i in range(len(me.materials))])[vmat] & ~drop
    co[under] -= vn[under] * 0.010
    me.vertices.foreach_set('co', co.ravel())
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(drop)[0]], context='VERTS')
    bm.to_mesh(me); bm.free()
    if 'custom_normal' in me.attributes:
        me.attributes.remove(me.attributes['custom_normal'])
    return t


def bake_ao(ob, dist):
    """Pozlanmış bütün gövdede oyuk karartısı → [loop]"""
    m = bpy.data.materials.new('fpu_ao'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    ao, em, out = nt.nodes.new('ShaderNodeAmbientOcclusion'), nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeOutputMaterial')
    ao.samples = 32; ao.inputs['Distance'].default_value = dist
    nt.links.new(ao.outputs['AO'], em.inputs[0]); nt.links.new(em.outputs[0], out.inputs['Surface'])
    old = [s.material for s in ob.material_slots]
    for s in ob.material_slots:
        s.material = m
    a = bake_colors(ob)[:, 0]
    ob.data.color_attributes.remove(ob.data.color_attributes['Bake'])
    for s, o in zip(ob.material_slots, old):
        s.material = o
    bpy.data.materials.remove(m)
    return a


def average(vals, *keys):
    """Aynı köşe + malzeme + yüz renginde pişirme gürültüsünü ortalar: köşe ikizlenmez, düz yüzey benekli görünmez."""
    k = np.stack([np.asarray(x, np.int64) for x in keys], 1)
    _, inv = np.unique(k, axis=0, return_inverse=True)
    inv = inv.ravel(); n = np.bincount(inv)
    v = vals.reshape(len(vals), -1)
    return np.stack([np.bincount(inv, v[:, c]) / n for c in range(v.shape[1])], 1)[inv].reshape(vals.shape).astype(np.float32)


def catmull(a, u, loop):
    K = len(a)
    x = u * K if loop else u * (K - 1)
    i = np.floor(x).astype(int)
    if not loop:
        i = np.minimum(i, K - 2)
    w = (x - i).reshape((-1,) + (1,) * (a.ndim - 1))
    ix = (lambda j: j % K) if loop else (lambda j: np.clip(j, 0, K - 1))
    p0, p1, p2, p3 = a[ix(i - 1)], a[ix(i)], a[ix(i + 1)], a[ix(i + 2)]
    return 0.5 * (2 * p1 + (p2 - p0) * w + (2 * p0 - 5 * p1 + 4 * p2 - p3) * w ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * w ** 3)


def export_unit(pk, name):
    t0 = time.time()
    clips, n_hi, n_lo = UNITS[name]
    key = name if name.startswith('wolf') else name + '_blue'
    ensure_materials()
    builder, anims = unit_table()[key][:2]
    coll = new_coll('fpu_' + name)
    root, J = builder(coll)
    pose = Pose(J)
    names = list(J)
    fn, n = anims['idle'][0], anims['idle'][1]
    pose.reset(); fn(pose, 0, n); bpy.context.view_layer.update(); pose.finish()
    rs = root.scale[0]
    Ri = root.matrix_world.inverted()
    S = Matrix.Scale(rs, 4)
    if name == 'commander':                          # 856 bin üçgeni ezmek plakaları yırtıyor: alt bölme kapatılır, düzgün topoloji kalır
        for o in coll.all_objects:
            for m in o.modifiers:
                if m.type == 'SUBSURF':
                    m.levels = 0
        bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    jset = {o: k for k, o in J.items()}
    parts = {k: [] for k in ['root'] + names}
    tmp = new_coll('fpu_tmp')
    for o in list(coll.all_objects):
        if o.type not in ('MESH', 'CURVE') or o.hide_render:
            continue
        p = o
        while p is not None and p not in jset and p is not root:
            p = p.parent
        jn = jset.get(p, 'root')
        jm = J[jn].matrix_world if jn != 'root' else root.matrix_world
        # eklem yerelinde (kök ölçeği dâhil) mesh; dünyadaki ayna (MIRROR) böylece devre dışı → sağ elini kullanan model
        parts[jn].append(to_mesh_object(o, tmp, f'{name}_{o.name}', S @ (jm.inverted() @ o.matrix_world), dg))
    bones = [k for k in ['root'] + names]
    merged = {}
    for k, lst in parts.items():
        if lst:
            merged[k] = join(lst, f'{name}__{k}')
    total = sum(tri_count(o.data) for o in merged.values())
    # Dinlenme pozu, kök çerçevesinde (metre): renk ve gölge pişerken parçalar gerçek yerinde durur, iç içe yığılmaz
    rest = {k: S @ Ri @ (J[k].matrix_world if k != 'root' else root.matrix_world) @ S.inverted() for k in merged}

    def geo(level, budget):
        near = level == 'hi'
        solid, extra = {}, []
        for k, ob0 in merged.items():
            ob = ob0.copy(); ob.data = ob0.data.copy(); tmp.objects.link(ob)
            t = split_tufts(ob, (0.94 if name == 'wolf_alpha' else 1.0) if near else 0.42, 3 if near else 1, 1.0 if near else 1.9, tmp) if name.startswith('wolf') else None
            if t:
                extra.append((k, t))
            weld(ob, 0.0006)
            if len(ob.data.polygons):
                solid[k] = ob
        room = budget - sum(tri_count(t.data) for _, t in extra)
        want = share({k: tri_count(o.data) for k, o in solid.items()}, max(room, budget * 0.25))
        obs = []
        for k, ob in solid.items():
            reduce_to(ob, want[k])
            me = ob.data
            me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
            me.set_sharp_from_angle(angle=math.radians(40 if near else 58))
            if near:                                 # geniş yüz normali belirler: sadeleşen levha lekesiz parlar
                md = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); md.keep_sharp = True; md.weight = 60
                bpy.context.view_layer.objects.active = ob
                bpy.ops.object.modifier_apply(modifier='wn')
        for k, ob in list(solid.items()) + extra:
            at_ = ob.data.attributes.new('bone', 'INT', 'FACE')
            at_.data.foreach_set('value', np.full(len(ob.data.polygons), bones.index(k), np.int32))
            obs.append((k, ob))
        ob = join([o for _, o in obs], f'{name}_{level}')
        # Pişirme kopyası: aynı köşe sırası, parçalar dinlenme yerinde
        ps = ob.copy(); ps.data = ob.data.copy(); tmp.objects.link(ps)
        pm = ps.data
        if 'custom_normal' in pm.attributes:
            pm.attributes.remove(pm.attributes['custom_normal'])
        bn = np.empty(len(pm.polygons), np.int32); pm.attributes['bone'].data.foreach_get('value', bn)
        lt = np.empty(len(pm.polygons), np.int32); pm.polygons.foreach_get('loop_total', lt)
        vi = np.empty(len(pm.loops), np.int32); pm.loops.foreach_get('vertex_index', vi)
        vb = np.zeros(len(pm.vertices), np.int32); vb[vi] = np.repeat(bn, lt)
        co = np.empty(len(vb) * 3, np.float32); pm.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        for k, m in rest.items():
            at, A = vb == bones.index(k), np.array(m, np.float32)
            co[at] = co[at] @ A[:3, :3].T + A[:3, 3]
        pm.vertices.foreach_set('co', co.ravel()); pm.update()
        ao = bake_ao(ps, 0.13)
        col = bake_colors(ps)
        me = ob.data
        nl = len(me.loops)
        vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
        mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
        lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
        bn = np.empty(len(me.polygons), np.int32); me.attributes['bone'].data.foreach_get('value', bn)
        ml = np.repeat(mi, lt)
        ca = me.color_attributes.get('Col')
        face = np.zeros(nl)
        if ca and ca.domain == 'CORNER':
            cc = np.empty(nl * 4, np.float32); ca.data.foreach_get('color', cc)
            face = (np.round(cc.reshape(-1, 4)[:, :3] * 63) @ np.array([4096, 64, 1])).astype(np.int64)
        col = average(col, vi, ml, face)
        ao = average(ao, vi)
        team = is_team(col) & (not name.startswith('wolf'))
        # Kumaş/desen sınırında yarı mavi kalan köşe: kırmızı ordunun örtüsünde mavi leke olmasın
        half = (~team) & (col[:, 2] > col[:, 0] * 1.2) & (col[:, 2] > col[:, 1] * 1.05) & np.array([any(k in (s.material.name if s.material else '').lower() for k in ('cloth', 'cape', 'lining', 'heraldry', 'pennon', 'border', 'plain')) for s in ob.material_slots])[ml]
        col = np.where(half[:, None], (col @ np.array([0.2126, 0.7152, 0.0722]))[:, None], col).astype(np.float32)
        soft = np.array([any(k in (s.material.name if s.material else '').lower() for k in ('skin', 'hair', 'eye')) for s in ob.material_slots])[ml]
        col = col * np.where(soft, 0.82 + 0.18 * ao, 0.42 + 0.58 * np.clip(ao * 1.12, 0, 1))[:, None]     # yüz miğferin altında kaybolmasın
        props = np.array([mat_props(s.material.name if s.material else '') for s in ob.material_slots] or [(0, .8, 0)], np.float32)
        ml = np.minimum(ml, len(props) - 1)
        ex = np.zeros((nl, 4), np.uint8)
        ex[:, 0] = np.repeat(bn, lt)
        ex[:, 1] = np.round(props[ml, 0] * 255)
        ex[:, 2] = np.round(props[ml, 1] * 255)
        ex[:, 3] = np.where(team, 255, 0)
        if 'nfix' in me.attributes:
            fx = np.empty(nl * 3, np.float32); me.attributes['nfix'].data.foreach_get('vector', fx); fx = fx.reshape(-1, 3)
            cn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
            me.normals_split_custom_set(np.where(np.abs(fx).sum(1, keepdims=True) > 0.1, fx, cn).tolist())
        P, Nn, C, X, idx, _ = loops_to_arrays(me, col, ex)
        bpy.data.objects.remove(ob, do_unlink=True); bpy.data.objects.remove(ps, do_unlink=True)
        base = len(P)
        ext = float(np.abs(P).max())
        # (x, y, z) Blender yerel (öne +y, yukarı +z) → three (x, z, -y)
        P = P[:, [0, 2, 1]] * np.array([1, 1, -1], np.float32)
        Nn = Nn[:, [0, 2, 1]] * np.array([1, 1, -1], np.int8)
        pre = f'{name}.{level}.'
        pk.put(pre + 'pos', np.round(P / ext * 32767).astype(np.int16))
        pk.put(pre + 'nrm', Nn.astype(np.int8))
        pk.put(pre + 'col', C)
        pk.put(pre + 'ext', X)
        pk.put(pre + 'idx', idx.astype(np.uint16) if base < 65536 else idx)
        return {'ext': ext, 'verts': base, 'tris': len(idx) // 3}

    hi, lo = geo('hi', n_hi), geo('lo', n_lo)

    # Klipler: eklem matrisleri kök çerçevesinde (metre)
    F = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    Fi = F.inverted()
    rows, cinfo, at = [], {}, 0
    for cn in clips:
        fn, n, loop, fps, hit = (list(anims[cn]) + [None] * 5)[:5]
        L, Q = [], []
        for o in J.values():
            o.rotation_mode = 'XYZ'
        for f in range(n):
            pose.reset(); fn(pose, f, n)
            L.append([tuple(J[k].location) for k in names])
            Q.append([tuple(J[k].rotation_euler.to_quaternion()) for k in names])
        L, Q = np.array(L), np.array(Q)
        for i in range(1, len(Q)):
            Q[i][np.sum(Q[i] * Q[i - 1], axis=-1) < 0] *= -1
        u = np.arange(SAMPLES) / (SAMPLES if loop else SAMPLES - 1)
        Ls = catmull(L, u, loop)
        lq = loop and not np.any(np.sum(Q[0] * Q[-1], axis=-1) < 0)
        Qs = catmull(Q, u, lq)
        Qs /= np.linalg.norm(Qs, axis=-1, keepdims=True)
        for o in J.values():
            o.rotation_mode = 'QUATERNION'
        for s in range(SAMPLES):
            for k, nm in enumerate(names):
                J[nm].location = Ls[s, k]
                J[nm].rotation_quaternion = Qs[s, k]
            bpy.context.view_layer.update()
            Rinv = root.matrix_world.inverted()
            fr = []
            for b in bones:
                M = (Rinv @ (J[b].matrix_world if b != 'root' else root.matrix_world))
                M = Matrix.Translation(M.to_translation() * rs) @ M.to_3x3().normalized().to_4x4()
                M = F @ M @ Fi
                fr.append([list(M[r]) for r in range(3)])
            rows.append(fr)
        for o in J.values():
            o.rotation_mode = 'XYZ'
        cinfo[cn] = {'at': at, 'n': SAMPLES, 'loop': bool(loop), 'dur': round(n / fps, 4), 'hit': None if hit is None else round(hit / n, 3)}
        at += SAMPLES
    pk.put(name + '.anim', np.array(rows, np.float32))
    pk.meta.setdefault('units', {})[name] = {'hi': hi, 'lo': lo, 'bones': bones, 'frames': at, 'clips': cinfo,
                                             'speed': {k: round(float(v), 3) for k, v in anim_speeds(key).items()}}
    drop_coll(tmp); drop_coll(coll); release_materials()
    print(f'[fp] {name}: {total} → {hi["tris"]}/{lo["tris"]} üçgen, {len(bones)} eklem, {time.time() - t0:.1f}s')


setup_scene()
FP_OUT = next((a.split('=', 1)[1] for a in ARGS if a.startswith('--out=')), FP_OUT)
only = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')), None)
for u in UNITS:
    if not only or u in only:
        pk = Pack()
        export_unit(pk, u)
        pk.save(f'unit_{u}.kfp')
