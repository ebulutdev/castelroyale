# Oyunun GERÇEK 3B kıta sahnesini (art/world/continent.py) fragman için kurar ve .blend olarak saklar.
#   blender -b --factory-startup -P kita.py -- [--season=autumn] [--fast]
# Oyunun dosyalarına YAZMAZ: main() çağrılmaz (manifest.json), gezinme ızgarası dışa aktarımı kapalıdır (server/*.json).
import bpy, json, math, os, sys, time
import numpy as np
from mathutils import Vector

BURASI = os.path.dirname(os.path.abspath(__file__))
ART = os.path.abspath(os.path.join(BURASI, '..', '..'))
VERI = os.environ['LOCALAPPDATA'].replace('\\', '/') + '/Temp/osm'
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(k, d=None):
    return next((a.split('=', 1)[1] for a in A if a.startswith(f'--{k}=')), d)


def yukle(fast=False):
    """build_assets.py'yi main() satırı olmadan ayrı bir ad alanında çalıştırır"""
    eski = sys.argv
    sys.argv = [eski[0], '--', 'yok', '--quality=high'] + (['--fast'] if fast else [])
    src = open(ART + '/build_assets.py', encoding='utf-8').read().rstrip()
    assert src.endswith('\nmain()'), 'build_assets.py sonu beklenen gibi değil'
    g = {'__name__': 'kita_yukleyici', '__file__': ART + '/build_assets.py'}
    exec(compile(src[:-len('main()')], ART + '/build_assets.py', 'exec'), g)
    g['_export_nav_obstacles'] = lambda *a, **k: None
    sys.argv = eski
    return g


def deniz(z=-.87, r=2600.):
    """Sonsuz okyanus: derin lacivert, güneş yolunu yansıtan ince dalgalar"""
    m = bpy.data.materials.new('okyanus')
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (.006, .030, .052, 1)
    b.inputs['Roughness'].default_value = .24
    b.inputs['IOR'].default_value = 1.333
    g = N.new('ShaderNodeNewGeometry')
    son = None
    for sc_, dist, str_ in ((.035, 1.6, .5), (.21, .42, .55), (1.3, .085, .6)):
        t = N.new('ShaderNodeTexNoise')
        t.inputs['Scale'].default_value, t.inputs['Detail'].default_value, t.inputs['Roughness'].default_value = sc_, 5, .6
        L.new(g.outputs['Position'], t.inputs['Vector'])
        bp = N.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = str_, dist
        L.new(t.outputs[0], bp.inputs['Height'])
        if son:
            L.new(son.outputs[0], bp.inputs['Normal'])
        son = bp
    L.new(son.outputs[0], b.inputs['Normal'])
    me = bpy.data.meshes.new('okyanus')
    me.from_pydata([(-r, -r, z), (r, -r, z), (r, r, z), (-r, r, z)], [], [(0, 1, 2, 3)])
    me.materials.append(m)
    o = bpy.data.objects.new('okyanus', me)
    bpy.context.scene.collection.objects.link(o)
    return o


def kaleler(g, geo, col, merkez):
    """Oyunun kendi kale (5. kademe), karakol ve gözcü kulesi modelleri: güney kızıl, kuzey mavi çatılı"""
    sys.path.insert(0, BURASI)
    from haritaordu import Arazi
    H = Arazi(merkez)
    gcy, gcx = merkez

    def yerlestir(ad, uret, kirmizi):
        c = g['new_coll']('_p_' + ad)
        uret(c)
        obs = [o for o in c.all_objects if o.type == 'MESH']
        if kirmizi:                                # mavi baskın köşe renklerini kızıla çevir
            for o in obs:
                at = o.data.color_attributes.get('Col')
                if at:
                    v = np.empty(len(at.data) * 4, np.float32)
                    at.data.foreach_get('color', v)
                    v = v.reshape(-1, 4)
                    m = (v[:, 2] > 1.45 * v[:, 0]) & (v[:, 2] > .2)
                    v[m] = np.c_[v[m, 2] * 1.05, v[m, 0] * .42, v[m, 0] * .38, v[m, 3]]
                    at.data.foreach_set('color', v.ravel())
        c.hide_render = True
        return obs
    kal = {k: yerlestir(f'kale{k}', lambda c: g['_build_castle_keep'](c, 5), k) for k in (0, 1)}
    kar = {k: yerlestir(f'karakol{k}', lambda c: g['_build_outpost'](c, 0., 4), k) for k in (0, 1)}
    kul = {k: yerlestir(f'kule{k}', lambda c: g['_build_scout_tower'](c, 4), k) for k in (0, 1)}
    say = 0
    for z in geo['zones']:
        gx, gy = g['_l_to_g'](z['cx'], z['cy'])
        r, n = ((gx - gcx) - (gy - gcy)) / math.sqrt(2), -((gx - gcx) + (gy - gcy)) / math.sqrt(2)
        k = int(n < 0)
        if z['isSpawn']:
            P, dx, dy, s_ = kal[k], 0., 0., 2.0
        elif z['ring'] == 'mid' and z['biome'] in ('mine', 'fertile', 'plains'):
            P, dx, dy, s_ = kar[k], 2.4, -2.0, 1.35
        elif z['ring'] == 'mid' and z['biome'] in ('goblin', 'forest'):
            P, dx, dy, s_ = kul[k], -2.6, 1.8, 1.45
        else:
            continue
        gx, gy = gx + dx, gy + dy
        r, n = ((gx - gcx) - (gy - gcy)) / math.sqrt(2), -((gx - gcx) + (gy - gcy)) / math.sqrt(2)
        for o in P:
            q = o.copy()
            q.location, q.scale = (gx, gy, float(H(r, n)) - .04), (s_,) * 3
            col.objects.link(q)
            say += 1
    print('KALELER', say, 'nesne; ebeveyn', P[0].parent)


if __name__ == '__main__':
    t0 = time.time()
    os.makedirs(VERI, exist_ok=True)
    sezon, fast = arg('season', 'autumn'), '--fast' in A
    g = yukle(fast)
    g['setup_scene']()
    geo = g['_load_continent_geo']('m8')
    col = g['new_coll']('kita')
    anc, hu, hv = g['_build_continent_scene'](col, geo, season=sezon)
    # gölge yakalayıcı ve iz karelerini kaldır
    for c in list(bpy.data.collections):
        if c.name.startswith('catcher'):
            g['drop_coll'](c)
    kaleler(g, geo, col, tuple(reversed(g['_l_to_g'](geo['worldW'] / 2, geo['worldH'] / 2))))
    # bölge verisi Blender koordinatında (aynalı: (X, Y) = oyun (gy, gx))
    K = lambda x, y: tuple(reversed(g['_l_to_g'](x, y)))
    mk = K(geo['worldW'] / 2, geo['worldH'] / 2)
    RN = lambda p: (round((-(p[0] - mk[0]) + (p[1] - mk[1])) / math.sqrt(2), 3), round((-(p[0] - mk[0]) - (p[1] - mk[1])) / math.sqrt(2), 3))
    bol = [dict(rn=RN(K(z['cx'], z['cy'])), prn=[RN(K(*p)) for p in z['poly']], id=z['id'], c=K(z['cx'], z['cy']), biome=z['biome'], ring=z['ring'], spawn=bool(z['isSpawn']), poly=[K(*p) for p in z['poly']]) for z in geo['zones']]
    ken = [dict(a=e['zoneA'], b=e['zoneB'], kind=e['kind'], path=[K(*p) for p in e['path']]) for e in geo['edges']]
    json.dump(dict(merkez=K(geo['worldW'] / 2, geo['worldH'] / 2), hu=hu, hv=hv, bolgeler=bol, kenarlar=ken, yollar=geo['roads']), open(f'{VERI}/kita_{sezon}.json', 'w'))
    deniz()
    bpy.ops.wm.save_as_mainfile(filepath=f'{VERI}/kita_{sezon}{"_hizli" if fast else ""}.blend', compress=True)
    print('KITA HAZIR', round(time.time() - t0), 'sn', [round(v) for v in anc], round(hu), round(hv))
