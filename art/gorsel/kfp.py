"""Komutan gözündeki asker paketini (client/assets/fp/unit_*.kfp + dokular) Blender'a alır: kuşbakışı resimler aynı askerden çizilir.
    A = Kfp('archer', takim); o = A.nesne(kol); A.poz(o, 'attack', .5)      # poz: klip ve 0..1 arası an"""
import os, json, struct
import bpy
import numpy as np
FP = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'client', 'assets', 'fp')
TIP = {'f4': np.float32, 'u4': np.uint32, 'u2': np.uint16, 'i2': np.int16, 'u1': np.uint8, 'i1': np.int8}
BL = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)          # three (x, y yukarı, z) → Blender (x, −z, y)


class Kfp:
    def __init__(s, tur, takim=(.055, .165, .620), kat='hi'):
        s.tur, s.takim = tur, takim; b = open(os.path.join(FP, f'unit_{tur}.kfp'), 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; j = json.loads(b[8:8 + n]); s.m = j['units'][tur]; bas = 8 + n
        al = lambda ad: (lambda q: np.frombuffer(b, TIP[q[0]], q[2], bas + q[1]))(j['arrays'][f'{tur}.{ad}'])
        s.V = al(f'{kat}.pos').reshape(-1, 3).astype(np.float32) / 32767 * s.m[kat]['ext']; s.F = al(f'{kat}.idx').reshape(-1, 3).astype(np.int32); s.uv = al(f'{kat}.uv').reshape(-1, 2) / 65535.0; s.B = al(f'{kat}.bnd').reshape(-1, 4).astype(int); s.W = al(f'{kat}.wgt').reshape(-1, 4) / 255.0; s.W = s.W / s.W.sum(1, keepdims=True)
        s.A = al('anim').reshape(s.m['frames'], len(s.m['bones']), 3, 4); s.N = al(f'{kat}.nrm').reshape(-1, 3) / 127.0; s._mal = None

    def klip(s, ad): return s.m['clips'][ad]

    def kare(s, ad, t):
        """Klibin t (0..1) anındaki köşe yerleri; iki satır arasında karışım"""
        c = s.m['clips'][ad]; x = (t % 1.0) * c['n'] if c['loop'] else min(max(t, 0), 1) * (c['n'] - 1); i = int(x); k = x - i; j = (i + 1) % c['n'] if c['loop'] else min(i + 1, c['n'] - 1); M = s.A[c['at'] + i] * (1 - k) + s.A[c['at'] + j] * k
        return np.einsum('vk,vkij,vj->vi', s.W, M[s.B], np.c_[s.V, np.ones(len(s.V))])

    def malzeme(s):
        if s._mal: return s._mal
        m = bpy.data.materials.new('kfp_' + s.tur); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links.new; bs = N['Principled BSDF']
        def doku(ek, renk):
            q = N.new('ShaderNodeTexImage'); q.image = bpy.data.images.load(os.path.join(FP, f'unit_{s.tur}_{ek}.webp'), check_existing=True); q.image.colorspace_settings.name = 'sRGB' if renk else 'Non-Color'; q.interpolation = 'Cubic'; return q
        b, t, n, o = doku('base', True), doku('team', False), doku('nrm', False), doku('orm', False)
        kare_ = N.new('ShaderNodeMath'); kare_.operation = 'MULTIPLY'; L(t.outputs[0], kare_.inputs[0]); L(t.outputs[0], kare_.inputs[1]); kat = N.new('ShaderNodeVectorMath'); kat.operation = 'SCALE'; kat.inputs[0].default_value = tuple(1.6 * x for x in s.takim); L(kare_.outputs[0], kat.inputs['Scale'])
        top = N.new('ShaderNodeVectorMath'); top.operation = 'ADD'; L(b.outputs[0], top.inputs[0]); L(kat.outputs[0], top.inputs[1]); L(top.outputs[0], bs.inputs['Base Color'])
        ay = N.new('ShaderNodeSeparateColor'); L(o.outputs[0], ay.inputs[0]); L(ay.outputs[1], bs.inputs['Roughness']); L(ay.outputs[2], bs.inputs['Metallic']); nm = N.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; L(n.outputs[0], nm.inputs['Color']); L(nm.outputs[0], bs.inputs['Normal']); s._mal = m; return m

    def nesne(s, kol, ad=None):
        me = bpy.data.meshes.new(ad or s.tur); nv, nf = len(s.V), len(s.F); me.vertices.add(nv); me.loops.add(nf * 3); me.polygons.add(nf); me.vertices.foreach_set('co', BL(s.V).astype(np.float32).ravel()); me.loops.foreach_set('vertex_index', s.F.ravel()); me.polygons.foreach_set('loop_start', np.arange(nf, dtype=np.int32) * 3); me.polygons.foreach_set('use_smooth', np.ones(nf, bool))
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', s.uv[s.F.ravel()].astype(np.float32).ravel()); me.update(); me.validate(); me.materials.append(s.malzeme()); o = bpy.data.objects.new(ad or s.tur, me); kol.objects.link(o); s._kaynak(o); return o

    def _kaynak(s, o):
        """Doku dikişinde ayrılmış köşeler aynı normali paylaşsın: özel normaller dinlenme ağından, her pozda yeniden döndürülür"""
        o['kfp'] = 1

    def poz(s, o, ad, t):
        P = s.kare(ad, t); c = s.m['clips'][ad]; x = (t % 1.0) * c['n'] if c['loop'] else min(max(t, 0), 1) * (c['n'] - 1); M = s.A[c['at'] + min(int(x), c['n'] - 1)]
        n = np.einsum('vk,vkij,vj->vi', s.W, M[s.B][..., :3], s.N); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6); me = o.data; me.vertices.foreach_set('co', BL(P).astype(np.float32).ravel()); me.normals_split_custom_set_from_vertices(BL(n).tolist()); me.update(); return P
