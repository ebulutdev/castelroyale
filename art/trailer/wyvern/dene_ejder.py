import bpy, sys, os, math
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D)
import ejder as E, malzeme as ML
from mathutils import Vector
TMP = 'C:/Users/pc/AppData/Local/Temp/wyv'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
ML.make_air()
W = E.yukle(TMP, sc.collection)
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy, sun.data.angle, sun.data.color = 4.5, .01, (1, .86, .68)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (.28, .42, .68, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for d in pr.devices: d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'; sc.cycles.samples = 48; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPTIX'
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.resolution_x, sc.render.resolution_y = 900, 700
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
gm = bpy.data.meshes.new('g'); gm.from_pydata([(-60,-60,0),(60,-60,0),(60,60,0),(-60,60,0)], [], [(0,1,2,3)])
m = bpy.data.materials.new('g'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.10,.12,.05,1); gm.materials.append(m)
g = bpy.data.objects.new('g', gm); sc.collection.objects.link(g)
P = E.Pose(); P.p = E.V(0, 0, 12); P.wR = P.wL = E.GLIDE
P.leg = {s: (-1.0, -.55, .55, .5, .05) for s in 'RL'}
Q = E.Pose(); Q.p = E.V(0, 0, 3.05); Q.wR = Q.wL = E.DIKILI; Q.R = E.Rx(.16)
Q.boyun[:, 0] = (.12, .10, .02, -.14, -.22); Q.kafa = (-.42, 0, 0); Q.cene = .55
Q.leg = {'R': (.0, 0, 0, 0, .12), 'L': (.0, 0, 0, 0, .12)}
Q.kuyruk[:, 0] = np.linspace(.10, .02, 10)
U = E.Pose(); U.p = E.V(0, 0, 12); U.wR = U.wL = E.flap(.30)
U.leg = P.leg
shots = [('ucus_alt', P, (-7, 14, 3.), (0, 0, 12), 26, (.5, -.3, .75)), ('ucus_ust', P, (-9, 13, 19), (0, 0, 12), 26, (-.6, .5, .9)),
         ('dik', Q, (6.5, 13.5, 1.7), (0, .5, 3.4), 26, (-.5, .35, .55)), ('kafa', Q, (2.6, 8.2, 4.6), (.0, 5.1, 5.2), 50, (.5, .7, .6)), ('vurus', U, (12, -9, 10), (0, 0, 12), 24, (-.7, .5, .5))]
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for nm, P_, c, t, l, s in shots:
    if only and nm not in only: continue
    W.write(P_)
    cam.location = c; cam.data.lens = l
    cam.rotation_euler = (Vector(t) - Vector(c)).to_track_quat('-Z', 'Y').to_euler()
    sun.rotation_euler = Vector(s).to_track_quat('Z', 'Y').to_euler()
    sc.render.filepath = f'{TMP}/e_{nm}.png'
    bpy.ops.render.render(write_still=True)
