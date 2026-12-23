# Kıta arazisi → client/assets/fp/map_<harita>.kfp (yükseklik + ağaç yerleri) + map_<harita>_<mevsim>.kfp (ağaç/kaya/köprü)
#                 + map_<harita>_<mevsim>.webp (zemin rengi, tam tepeden)
#   blender -b -P art/fp/export_map.py -- --layout=m8 [--only=summer]
# Yükseklik, ağaç, kaya ve köprüler haritanın kendi kurucusundan gelir → 2B haritayla birebir aynı yerde.
import os
_FP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "common.py")
__file__ = _FP
exec(compile(open(_FP, encoding="utf-8").read(), _FP, "exec"))

# Bu script yalnız okur: sunucu engel ızgarası yeniden YAZILMAZ, çim öbekleri kurulmaz (istemci kendi çimini çizer)
_export_nav_obstacles = lambda *a, **k: None
_scatter_points = lambda *a, **k: None
TREES = []


def _rec(fn):
    def w(tb, tx, ty, z0, s, *a, **k):
        TREES.append((tx, ty, s))
        return fn(tb, tx, ty, z0, s, *a, **k)
    return w


nordic_pine, nordic_autumn_tree = _rec(nordic_pine), _rec(nordic_autumn_tree)

lid = _cont_layout_id()
geo = _load_continent_geo(lid)
only = next((a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')), None)
setup_scene()
for o in bpy.data.objects:          # gölge yakalayıcı düzlem (z = 0) çukurları ve denizi örter
    if o.name.startswith('catcher'):
        o.hide_render = True
pk = Pack()
seasons = only or ['spring', 'summer', 'autumn', 'frost', 'winter']
for si, season in enumerate(seasons):
    t0 = time.time()
    TREES.clear()
    coll = new_coll('fpm_' + season)
    _build_continent_scene(coll, geo, season=season)
    bpy.context.view_layer.update()
    terr = bpy.data.objects['cont_terrain'] if 'cont_terrain' in bpy.data.objects else next(o for o in coll.objects if o.name.startswith('cont_terrain'))
    if si == 0:
        me = terr.data
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        X, Z = (co[:, 0] - co[:, 1]) / SQ2, (co[:, 0] + co[:, 1]) / SQ2
        nw = int(np.argmax(np.abs(X - X[0]) > 0.02))
        nu = len(co) // nw
        H = co[:, 2].reshape(nu, nw)[::2, ::2]
        x, z = X.reshape(nu, nw)[::2, 0], Z.reshape(nu, nw)[0, ::2]
        pk.put('height', np.round(H.T * 4000).astype(np.int16))      # satır = Z, sütun = X
        pk.meta.update(mapId=lid, seed=geo['seed'], worldW=geo['worldW'], worldH=geo['worldH'], waterY=-0.85, hScale=4000,
                       cols=len(x), rows=len(z), x0=float(x[0]), x1=float(x[-1]), z0=float(z[0]), z1=float(z[-1]), props={})
        pk.meta['trees'] = [[round((a - b) / SQ2, 2), round((a + b) / SQ2, 2), round(s, 2)] for a, b, s in TREES]
    # Zemin rengi: tepeden ortografik, ışıksız baz renk
    m = terr.data.materials[0]
    restore = emit_basecolor([m])
    for o in coll.objects:
        o.hide_render = o is not terr
    cam = sc.camera
    M = pk.meta
    w, h = M['x1'] - M['x0'], M['z1'] - M['z0']
    cx, cz = (M['x0'] + M['x1']) / 2, (M['z0'] + M['z1']) / 2
    k = 1 / SQ2
    cam.data.type, cam.data.ortho_scale = 'ORTHO', max(w, h)
    cam.data.clip_start, cam.data.clip_end = 1.0, 200.0
    cam.matrix_world = Matrix(((-k, -k, 0, k * (cz - cx)), (k, -k, 0, k * (cz + cx)), (0, 0, 1, 60), (0, 0, 0, 1)))
    rw = int(round(3072 * max(0.55, min(1.0, w / 232.0)) / 4) * 4)
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = rw, int(round(rw * h / w)), 100
    r.film_transparent = False
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0
    sc.view_settings.view_transform, sc.view_settings.look = 'Standard', 'None'
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = 'PNG', 'RGB', '8'
    sc.cycles.samples, sc.cycles.use_denoising = 12, False
    p = os.path.join(TMP, f'_fp_{lid}_{season}.png')
    r.filepath = p
    bpy.ops.render.render(write_still=True)
    a = _read_img_arr(p)
    im = np.ones((*a.shape[:2], 4), np.float32); im[..., :3] = a[..., :3]
    save_rgba_webp(im, os.path.join(FP_OUT, f'map_{lid}_{season}.webp'), quality=84, mode='RGB')
    os.remove(p)
    restore()
    # Ağaç / kaya / köprü: tek mesh, köşe rengi
    dg = bpy.context.evaluated_depsgraph_get()
    tmp = new_coll('fpm_tmp')
    obs = []
    for o in coll.objects:
        o.hide_render = False
        if o.name.split('.')[0] in ('cont_forest', 'cont_rocks', 'cont_props'):
            obs.append(to_mesh_object(o, tmp, 'p', o.matrix_world, dg))
    ob = join(obs, 'props')
    col = bake_colors(ob)
    world_to_three(ob)
    P, Nn, C, _, idx, _ = loops_to_arrays(ob.data, col)
    ext = float(np.abs(P).max())
    # Mevsim nesneleri ayrı dosyada: istemci yalnız gereken mevsimi indirir
    sp = Pack()
    sp.put('pos', P.astype(np.float32)); sp.put('nrm', Nn); sp.put('col', C); sp.put('idx', idx)
    sp.meta = {'verts': len(P), 'tris': len(idx) // 3}
    sp.save(f'map_{lid}_{season}.kfp')
    pk.meta['props'][season] = {'verts': len(P), 'tris': len(idx) // 3}
    print(f'[fp] {lid} {season}: ızgara {M["cols"]}×{M["rows"]}, zemin {r.resolution_x}×{r.resolution_y}, nesne {len(idx) // 3} üçgen, ağaç {len(TREES)}, {time.time() - t0:.1f}s')
    drop_coll(tmp); drop_coll(coll)
pk.save(f'map_{lid}.kfp' if not only else f'map_{lid}_test.kfp')
