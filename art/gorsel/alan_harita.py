"""Savaş alanı eşyaları (kuru ağaç, iskelet, devrik araba, barikat, kırık tekne, oklar…) haritanın kendi resminde. Parçalar ve yerler komutan
gözününkilerdir: client/assets/fp/prop_set.kfp + set_<harita>.json (scripts/place_props.js); duruşları client/js/fp/props.js ile aynıdır.
Ölüler ve asılı adam haritaya çizilmez: kan ayarı kapalıyken görünmezler, istemci onları ayrı resim olarak koyar (kus.py sus=olu)."""
import json, math, os
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
import malzeme as M
import pisir

FP = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'client', 'assets', 'fp')
# props.js'teki tablolar
TILT = {'yer_kilic', 'yer_kalkan', 'kirik_kalkan', 'uyluk', 'kaval', 'pazu', 'omurga_parca', 'legen_kemigi', 'zirhli_iskelet', 'devrik_araba', 'barikat', 'saman', 'balya', 'varil', 'halat_kangal', 'kirik_cark'}
SINK = dict(olu_yuzustu=.012, olu_sirtustu=.012, olu_yan=.012, kirik_cark=.02, uyluk=.012, kaval=.012, pazu=.012, omurga_parca=.01, legen_kemigi=.03, kafa_tam=.012, kafa_cenesiz=.02, kafa_kirik=.02, kafes=.02, kafes_eksik=.03, yelkenli=.10, kirik_tekne=.10, saman=.02)
LAY = dict(uyluk=(90, .018), kaval=(90, .014), pazu=(90, .013), omurga_parca=(82, .025), kafes=(74, .075), kafes_eksik=(80, .07), legen_kemigi=(58, .03), kafa_cenesiz=(-14, 0), kafa_kirik=(-10, 0), kirik_cark=(83, .03))
ROPE_LEN, R = 1.55, math.sqrt(.5)
D3 = Matrix(((-R, 0, R, 0), (R, 0, R, 0), (0, 1, 0, 0), (0, 0, 0, 1)))          # istemci (X, Y yukarı, Z) → haritanın Blender ekseni (gy, gx, z)
_p = None


def paket():
    global _p
    if _p is None: _p = pisir.Paket.oku(os.path.join(FP, 'prop_set.kfp'))
    return _p


def malzeme_():
    m = bpy.data.materials.get('KI_savas')
    if m: return m
    b = M.Dugum('KI_savas'); n, l = b.nt.nodes, b.nt.links.new; bs = next(q for q in n if q.type == 'BSDF_PRINCIPLED')
    def doku(ek, renk): q = n.new('ShaderNodeTexImage'); q.image = bpy.data.images.load(os.path.join(FP, f'prop_{ek}.webp'), check_existing=True); q.image.colorspace_settings.name = 'sRGB' if renk else 'Non-Color'; q.interpolation = 'Cubic'; return q
    t, o, g = doku('base', True), doku('orm', False), doku('nrm', False); ay = n.new('ShaderNodeSeparateColor'); nm = n.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'
    l(t.outputs[0], bs.inputs['Base Color']); l(o.outputs[0], ay.inputs[0]); l(ay.outputs[1], bs.inputs['Roughness']); l(ay.outputs[2], bs.inputs['Metallic']); l(g.outputs[0], nm.inputs['Color']); l(nm.outputs[0], bs.inputs['Normal'])
    m = b.m; out = next(q for q in n if q.type == 'OUTPUT_MATERIAL' and q.is_active_output)
    if not out.inputs['Surface'].links: l(bs.outputs[0], out.inputs['Surface'])
    return m


def ag(ad, mal):
    """Parçanın ağı istemci ekseninde (Y yukarı)"""
    k = f'sv_{ad}_{mal.name}'; me = bpy.data.meshes.get(k)          # sahne silinince ağ da silinir: ada bakılır
    if not me:
        m, al = paket(); p = m['parts'][ad]['hi']; V = al(f'{ad}.hi.pos').reshape(-1, 3) / 32767 * p['ext']; F = al(f'{ad}.hi.idx').astype(np.int32).reshape(-1, 3); U = al(f'{ad}.hi.uv').reshape(-1, 2) / 65535; N = al(f'{ad}.hi.nrm').reshape(-1, 3) / 127
        me = bpy.data.meshes.new(k); me.from_pydata(V.tolist(), [], F.tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', U[F.ravel()].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.normals_split_custom_set_from_vertices((N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)).tolist()); me.materials.append(mal)
    return me


def nesne(kol, ad, yer, mal): o = bpy.data.objects.new('savas_' + ad, ag(ad, mal)); o.matrix_world = D3 @ yer; kol.objects.link(o); return o


def durus(ad, x, y, z, rot, s=1.0, normal=None):
    q = Quaternion((0, 1, 0), math.radians(rot)); lay = LAY.get(ad)
    if lay: q = q @ Quaternion((1, 0, 0), math.radians(lay[0]))
    if normal is not None and ad in TILT: q = Vector((0, 1, 0)).rotation_difference(normal) @ q
    return Matrix.LocRotScale(Vector((x, y - SINK.get(ad, 0) + (lay[1] if lay else 0), z)), q, Vector((s, s, s)))


def yerler(harita):
    # Havuz çeşitleri (m8b…) git dışındaki klasördedir: server/map_pool.js → MAP_ASSETS_DIR
    havuz = os.path.join(os.environ.get('MAP_ASSETS_DIR') or os.path.join(FP, '..', '..', '..', 'map_assets'), 'assets', 'fp')
    yol = next((p for p in (os.path.join(k, f'set_{harita}.json') for k in (FP, havuz)) if os.path.exists(p)), os.path.join(havuz, f'set_{harita}.json'))
    return json.load(open(yol, encoding='utf-8'))


def kur(kol, harita, mevsim, tohum, yuk):
    """yuk(gx, gy) → zemin yüksekliği (m)"""
    import doga; mal = doga.karla(malzeme_(), mevsim); say = 0
    H = lambda x, z: float(yuk((x + z) * R, (z - x) * R))
    for it in yerler(harita)['items']:
        ad, x, z, rot = it[:4]; s, dy = (it[4] if len(it) > 4 else 1), (it[5] if len(it) > 5 else 0)
        if ad.startswith('olu_'): continue
        e = .15; n = Vector((H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e))).normalized(); nesne(kol, ad, durus(ad, x, H(x, z) + dy, z, rot, s, n), mal); say += 1
    print(f'[savaş] {harita} {mevsim}: {say} parça')


def asili(kol, rot, mal, x=0.0, y=0.0, z=0.0):
    """Asılı adam ve ipi: düğüm noktası verilen dönüşteki ağacın dalında (props.js, salınımsız)"""
    m = paket()[0]; S, h, b = m['scale'], m['hang'], m['neck']; a = math.radians(rot); c, s = math.cos(a), math.sin(a); X, Y_, Z = x + h[0] * c + h[2] * s, y + h[1], z - h[0] * s + h[2] * c
    dug = Matrix.Translation((X, Y_, Z)) @ Matrix.Rotation(a + .24, 4, 'Y'); nesne(kol, 'asili', dug @ Matrix.Translation((0, -ROPE_LEN * S, 0)) @ Matrix.Rotation(math.radians(200), 4, 'Y') @ Matrix.Translation((-b[0] + .03 * S, -b[1] - .115 * S, -b[2] + .055 * S)), mal)
    bpy.ops.mesh.primitive_cylinder_add(vertices=9, radius=.0125, depth=ROPE_LEN * S + .03); o = bpy.context.object; [q.objects.unlink(o) for q in list(o.users_collection)]; kol.objects.link(o); o.matrix_world = D3 @ Matrix.Translation((X, Y_ + .015 - ROPE_LEN * S / 2, Z)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    i = M.Dugum('KI_ip'); next(q for q in i.nt.nodes if q.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.30, .22, .13, 1); o.data.materials.append(i.m)
