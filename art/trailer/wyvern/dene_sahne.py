import bpy, sys, os, math, time
import numpy as np
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D)
bpy.ops.wm.read_factory_settings(use_empty=True)
import sahne as S, malzeme as ML, asker as A, sovalye as SV, ejder as E
from mathutils import Vector
SV.TMP = S.TMP
sc = bpy.context.scene
S.cycles(sc, 48, 50); S.bloom(sc)
sc.render.use_motion_blur = False
t0 = time.time(); S.kur(sc); print('sahne', time.time() - t0)
m_as = ML.soldiers(S.IMG)
t0 = time.time(); B = SV.kur(); mh = m_as + SV.malzemeler()
P = A.CLIPS['idle'](0., 'knight')
hv = A.skin(B, P)
hero = S.obj(ML.to_mesh('kahraman', hv, B['F'], B['M'], mh, B['V'], B['UV'], sharp=0), 'kahraman', (0, -8, S.gz((0, -8))), 0., 1., S.KC[0])
print('kahraman', len(hv), time.time() - t0)
r = np.random.default_rng(1)
for i, k in enumerate(('knight', 'arms', 'spear', 'archer', 'spear', 'knight')):
    b = A.human(k)
    x, y = 2.0 + i * 1.1, -5.6 + (i % 2) * .8
    S.obj(ML.to_mesh(k, A.skin(b, A.CLIPS['idle'](.2 * i, k)), b['F'], b['M'], m_as, b['V'], b['UV']), 'asker', (x, y, S.gz((x, y))), .3, 1., S.KC[i % 2])
# çimen
mc = S.mat_cim()
q = r.uniform((-7, -10), (9, 14), (150000, 2)); q = q[(S.dirt(q[:, 0], q[:, 1]) < r.uniform(.15, .6, len(q)))]
k = S.cim_koku(r, np.c_[q, S.H(q[:, 0], q[:, 1])])
S.obj(ML.to_mesh('cim', S.cim_v(k).reshape(-1, 3), S.cim_f(len(q)), np.zeros(len(q) * S.NS), [mc], None, S.cim_uv(k), sharp=0), 'cim')
S.fog_all()
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 36
cam.data.clip_end = 40000; cam.data.clip_start = .03
z = S.gz((0, -8))
V = {'ots': ((.42, -9.25, z + 1.62), (.9, 30, z + 9), 30, 1.3), 'miger': ((.75, -8.75, z + 1.75), (0, -8, z + 1.60), 60, 1.0), 'on': ((-1.1, -5.4, z + 1.5), (.6, -8., z + 1.35), 40, 2.6), 'drone': ((30, 60, 34), (0, -50, 0), 26, 90), 'vadi': ((-6, -40, 16), (0, 60, 9), 24, 90)}
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for nm, (c, t, l, fd) in V.items():
    if only and nm not in only: continue
    cam.location = c; cam.data.lens = l
    cam.rotation_euler = (Vector(t) - Vector(c)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.dof.use_dof = True; cam.data.dof.focus_distance = fd; cam.data.dof.aperture_fstop = 5.6
    sc.render.filepath = f'{S.TMP}/s_{nm}.jpg'
    t0 = time.time(); bpy.ops.render.render(write_still=True); print(nm, round(time.time() - t0, 1), flush=True)
