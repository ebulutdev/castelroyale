# Yapı stüdyosu: blender -b -P test_yapi.py -- çıktı.png kale|kuleler [k]
import bpy, sys, os, math
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import yapi as Y, malzeme as Z
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.world = bpy.data.worlds.new('w')
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.35, .45, .62, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = .5
sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'OPTIX'
p.get_devices()
for d in p.devices:
    d.use = d.type == 'OPTIX'
sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising = 'GPU', 48, True
air = Z.make_air()
air['Kar'].default_value = float(os.environ.get('KAR', 0))
air['Islak'].default_value = .5
img = Z.heraldry('')
mats = Z.buildings(img)


def put(g, loc, k=0):
    o = bpy.data.objects.new('y', Z.build_mesh('y', g, mats))
    o.color, o.location = (*Z.kcol(k), k / 10), loc
    o.rotation_euler.z = math.pi
    sc.collection.objects.link(o)
    print(len(g['V']), 'nokta', len(g['flags']), 'bayrak', len(g['fires']), 'ateş', len(g['posts']), 'nöbetçi')


g = bpy.data.meshes.new('g')
g.from_pydata([(-900, -900, 0), (900, -900, 0), (900, 900, 0), (-900, 900, 0)], [], [(0, 1, 2, 3)])
g.materials.append(bpy.data.materials['y_ground'])
sc.collection.objects.link(bpy.data.objects.new('g', g))
c = bpy.data.cameras.new('c')
co = bpy.data.objects.new('c', c)
c.clip_end = 2000
sc.collection.objects.link(co)
sc.camera = co
from mathutils import Vector
if argv[1] == 'kale':
    for i, a in enumerate(argv[2:]):
        put(Y.kale(int(a)), (i * 110 - 55 * (len(argv) - 3), 0, 0), int(a))
    co.location = Vector((-40, -120 - 30 * (len(argv) - 3), 58))
    tg = Vector((0, 0, 14))
else:
    for i, f in enumerate((Y.okcu_kulesi, Y.ates_kulesi, Y.cift_kule, Y.mancinik_kulesi, Y.fener_kulesi, Y.hat_kapisi)):
        put(f(), (i * 17 - 45, 0, 0), i)
    put(Y.kusatma_mancinigi(), (-30, -18, 0), 1)
    put(Y.cadir(1, True), (-10, -18, 0), 2)
    put(Y.cadir(), (0, -18, 0), 3)
    put(Y.ev(0), (14, -18, 0), 3)
    put(Y.kazik_hatti(14), (34, -18, 0), 3)
    co.location, tg = Vector((-18, -82, 24)), Vector((0, 0, 10))
co.rotation_euler = (tg - co.location).to_track_quat('-Z', 'Y').to_euler()
c.lens = 38 if argv[1] == 'kale' else 32
s = bpy.data.lights.new('s', 'SUN')
s.energy, s.color, s.angle = 4.5, (1, .72, .48), .02
so = bpy.data.objects.new('s', s)
so.rotation_euler = (math.radians(66), 0, math.radians(-55))
sc.collection.objects.link(so)
sc.render.resolution_x, sc.render.resolution_y = 1800, 1100
sc.render.filepath = argv[0]
bpy.ops.render.render(write_still=True)
