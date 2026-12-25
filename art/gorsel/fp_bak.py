"""Pişmiş komutan gözü modelini (struct_<ad>.kfp + dokular) dört yandan gösterir: blender -b -P art/gorsel/fp_bak.py -- adlar=.. kls=.. cikti=.. [kafes=1]"""
import os, sys, math, json
_B = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [_B]
AR = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:] if '=' in x)
import bpy
import numpy as np
from mathutils import Vector
import pisir, onizle
UC = np.array([[-math.sqrt(.5), math.sqrt(.5), 0], [0, 0, 1], [math.sqrt(.5), math.sqrt(.5), 0]])


TIP = {'f4': np.float32, 'u4': np.uint32, 'u2': np.uint16, 'i2': np.int16, 'u1': np.uint8, 'i1': np.int8}


def oku(yol):
    b = open(yol, 'rb').read(); n = int.from_bytes(b[4:8], 'little'); j = json.loads(b[8:8 + n]); p = {k: np.frombuffer(b, TIP[q[0]], q[2], 8 + n + q[1]) for k, q in j['arrays'].items()}; p['meta'] = j.get('meta', j); return p


def yukle(ad, kls):
    p = oku(os.path.join(kls, f'struct_{ad}.kfp')); V = p['pos'].reshape(-1, 3) / 32767 * p['meta']['ext'] @ UC; F = p['idx'].reshape(-1, 3); me = bpy.data.meshes.new(ad); me.from_pydata(V.tolist(), [], F.tolist()); u = p['uv'].reshape(-1, 2) / 65535; me.uv_layers.new(name='UVMap'); me.uv_layers[0].data.foreach_set('uv', u[F.ravel()].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.normals_split_custom_set_from_vertices((p['nrm'].reshape(-1, 3) / 127 @ UC).tolist())
    o = bpy.data.objects.new(ad, me); bpy.context.scene.collection.objects.link(o); m = bpy.data.materials.new(ad); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(kls, f'struct_{ad}.webp')); nt.links.new(t.outputs[0], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .85
    q = nt.nodes.new('ShaderNodeTexImage'); q.image = bpy.data.images.load(os.path.join(kls, f'struct_{ad}_n.webp')); q.image.colorspace_settings.name = 'Non-Color'
    # istemci uzayı → Blender: her eksen ayrı nokta çarpımı
    a = nt.nodes.new('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = (2, 2, 2); a.inputs[2].default_value = (-1, -1, -1); nt.links.new(q.outputs[0], a.inputs[0]); c = nt.nodes.new('ShaderNodeCombineXYZ')
    for i in range(3): d = nt.nodes.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; d.inputs[1].default_value = UC[:, i]; nt.links.new(a.outputs[0], d.inputs[0]); nt.links.new(d.outputs['Value'], c.inputs[i])
    nt.links.new(c.outputs[0], bs.inputs['Normal']); me.materials.append(m)
    if AR.get('kafes'): w = o.modifiers.new('w', 'WIREFRAME'); w.thickness = .004; w.use_replace = False
    return o, p['meta']


sc = bpy.context.scene; onizle.motor(900, 900, 48)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .65, .8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55; sc.world = w; l = bpy.data.objects.new('g', bpy.data.lights.new('g', 'SUN')); l.data.energy = 3.2; l.data.angle = .02; l.rotation_euler = (math.radians(50), 0, math.radians(-40)); sc.collection.objects.link(l); k = bpy.data.objects.new('k', bpy.data.cameras.new('k')); sc.collection.objects.link(k); sc.camera = k; k.data.lens = 40
bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.data.materials.append(bpy.data.materials.new('z')); bpy.data.materials['z'].diffuse_color = (.2, .22, .12, 1)
for ad in AR['adlar'].split(','):
    o, meta = yukle(ad, AR['kls']); top, rad = meta['top'], meta['rad']
    for i, (aci, uz, z) in enumerate(((float(AR.get('aci', 115)), 1.0, .95), (float(AR.get('aci', 115)) + 95, .42, .85))):
        a = math.radians(aci); u = max(top, rad * 1.6) * 1.75 * uz + .5; k.location = (math.cos(a) * u, math.sin(a) * u, z); h = Vector((0, 0, top * (.48 if i == 0 else .40))); k.rotation_euler = (h - k.location).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(AR['cikti'], f'bak_{ad}_{i}.png'); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(o)
