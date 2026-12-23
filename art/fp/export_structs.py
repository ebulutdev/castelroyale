# Yapılar → client/assets/fp/struct_<ad>.kfp + struct_<ad>.webp (baz renk × ortam gölgesi)
#   blender -b -P art/fp/export_structs.py -- [--part=1/4] [--only=tower_1,...]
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
    L.append((f'tower_{lv}', lambda c, lv=lv: tower(c, lv), (7.0, 7.0), 16000, 1024))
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
    L.append((f'wall_{m}_post', lambda c, f=post, bev=bev: from_mb(lambda mb: f(mb, random.Random(5)), 'w', c, bev), (0, 0), 1500, 256))
    for i, (key, d) in enumerate(ARMS.items()):
        L.append((f'wall_{m}_{key}', lambda c, f=arm, d=d, i=i, bev=bev: from_mb(lambda mb: f(mb, d, random.Random(30 + i)), 'w', c, bev), (0, 0), 1500, 256))
for kind, b in BARRIER_TOWERS:
    L.append((f'def_{kind}', lambda c, b=b: from_mb(lambda mb: b(mb, 'blue', random.Random(9)), 'd', c, 0.006), (0, 0), 10000, 512))
L.append(('den', lambda c: _build_wolf_den(c, ruined=False), (0, 0), 14000, 1024))
L.append(('den_ruined', lambda c: _build_wolf_den(c, ruined=True), (0, 0), 12000, 1024))
L.append(('totem', lambda c: _build_wolf_totem(c), (0, 0), 3000, 256))
L.append(('trap', lambda c: _build_wolf_trap(c, sprung=False), (0, 0), 3000, 256))
L.append(('trap_sprung', lambda c: _build_wolf_trap(c, sprung=True), (0, 0), 3000, 256))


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
    n0 = tri_count(ob.data)
    if n0 > budget:
        weld(ob, 0.0008)
        decimate(ob, budget)
    world_to_three(ob)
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
    pk.save(f'struct_{name}.kfp')
    print(f'[fp] {name}: {n0} → {len(idx) // 3} üçgen, takım %{100 * (ex[:, 2] > 0).mean():.0f}, {time.time() - t0:.1f}s')
    drop_coll(tmp); drop_coll(coll)


setup_scene()
only = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')), None)
part = next((a.split('=', 1)[1].split('/') for a in ARGS if a.startswith('--part=')), None)
for i, it in enumerate(L):
    if (only and it[0] not in only) or (part and i % int(part[1]) != int(part[0]) - 1):
        continue
    export(*it)
