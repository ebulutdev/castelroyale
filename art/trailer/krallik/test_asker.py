# Asker stüdyosu: blender -b -P test_asker.py -- çıktı.png kind:klip:faz ...
import bpy, sys, os, math
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import asker as A, malzeme as Z
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.35, .45, .62, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = .55
sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'OPTIX'
p.get_devices()
for d in p.devices:
    d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'
sc.cycles.samples = 48
sc.cycles.use_denoising = True
air = Z.make_air()
img = Z.heraldry('')
mats = Z.soldiers(img)
it = [a.split(':') for a in argv[1:] if ':' in a]
g = bpy.data.meshes.new('g')
g.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
go = bpy.data.objects.new('g', g)
sc.collection.objects.link(go)
big = any('h' == k[0] for _, k, _ in it)
gap = 2.6 if big else 1.25
per = 6
for i, (kind, clip, ph) in enumerate(it):
    msh = A.rider(kind[2:]) if kind.startswith('h_') else A.human(kind)
    V = A.skin(msh, A.CLIPS[clip](float(ph), kind.replace('h_', '')))
    me = Z.to_mesh(kind, V, msh['F'], msh['M'], mats, msh['V'], msh['UV'])
    o = bpy.data.objects.new(kind, me)
    o.color = (*Z.kcol(i % 8), (i % 8) / 10)
    o.location = ((i % per - (min(len(it), per) - 1) / 2) * gap, (i // per) * 3.0, 0)
    o.rotation_euler.z = math.pi + .55
    sc.collection.objects.link(o)
    print(kind, len(V), 'nokta')
s = bpy.data.lights.new('s', 'SUN')
s.energy, s.color, s.angle = 4, (1, .80, .58), .02
so = bpy.data.objects.new('s', s)
so.rotation_euler = (math.radians(58), 0, math.radians(-50))
sc.collection.objects.link(so)
c = bpy.data.cameras.new('c')
co = bpy.data.objects.new('c', c)
sc.collection.objects.link(co)
w = min(len(it), per) * gap
c.lens = 60
dist = w * 60 / 36 * 1.05
z = float(argv[-1]) if ':' not in argv[-1] else (1.2 if big else 1.0)
co.location, co.rotation_euler = (0, -dist, z + .25), (math.radians(90 - math.degrees(math.atan2(.25, dist))), 0, 0)
sc.camera = co
rows = (len(it) + per - 1) // per
sc.render.resolution_x, sc.render.resolution_y = 1800, int(1800 * (2.7 if big else 2.5) / w * (1 if rows == 1 else 1.25))
sc.view_settings.view_transform = 'AgX'
sc.render.filepath = argv[0]
bpy.ops.render.render(write_still=True)
