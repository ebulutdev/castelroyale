# Birlikler → client/assets/fp/unit_<ad>.kfp
#   blender -b -P art/fp/export_units.py -- [--only=soldier,commander]
# Her birlik: iskelet eklemlerine rijit bağlı tek mesh (yakın + uzak ayrıntı) + pişmiş eklem matrisleri (kare × eklem × 3×4).
import os
_FP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "common.py")
__file__ = _FP
exec(compile(open(_FP, encoding="utf-8").read(), _FP, "exec"))

SAMPLES = 20
UNITS = {   # birlik: (klipler, yakın üçgen, uzak üçgen)
    'soldier': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 9000, 1500),
    'archer': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 9000, 1500),
    'paladin': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 9000, 1500),
    'knight': (('idle', 'walk', 'run', 'attack', 'hurt', 'death'), 14000, 2400),
    'commander': (('idle', 'walk', 'run', 'attack', 'skill', 'hurt', 'death'), 60000, 5000),
    'wolf': (('idle', 'walk', 'run', 'attack', 'hurt', 'death', 'idle2'), 8000, 1500),
    'wolf_alpha': (('idle', 'walk', 'run', 'attack', 'hurt', 'death', 'idle2'), 9000, 1600),
}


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
    dg = bpy.context.evaluated_depsgraph_get()
    joint_of = {}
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

    def geo(level, budget):
        obs = []
        for k, ob0 in merged.items():
            ob = ob0.copy(); ob.data = ob0.data.copy(); tmp.objects.link(ob)
            weld(ob, 0.0006)
            decimate(ob, max(16, int(tri_count(ob.data) * min(1.0, budget / total))))
            at_ = ob.data.attributes.new('bone', 'INT', 'FACE')
            at_.data.foreach_set('value', np.full(len(ob.data.polygons), bones.index(k), np.int32))
            obs.append(ob)
        ob = join(obs, f'{name}_{level}')
        col = bake_colors(ob)
        me = ob.data
        nl = len(me.loops)
        mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
        lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
        bn = np.empty(len(me.polygons), np.int32); me.attributes['bone'].data.foreach_get('value', bn)
        ml = np.repeat(mi, lt)
        props = np.array([mat_props(s.material.name if s.material else '') for s in ob.material_slots] or [(0, .8, 0)], np.float32)
        ml = np.minimum(ml, len(props) - 1)
        ex = np.zeros((nl, 4), np.uint8)
        ex[:, 0] = np.repeat(bn, lt)
        ex[:, 1] = np.round(props[ml, 0] * 255)
        ex[:, 2] = np.round(props[ml, 1] * 255)
        ex[:, 3] = np.where(is_team(col), 255, 0) if not name.startswith('wolf') else 0
        P, Nn, C, X, idx, _ = loops_to_arrays(me, col, ex)
        bpy.data.objects.remove(ob, do_unlink=True)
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
only = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')), None)
for u in UNITS:
    if not only or u in only:
        pk = Pack()
        export_unit(pk, u)
        pk.save(f'unit_{u}.kfp')
