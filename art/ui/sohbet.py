# Sohbet madalyonunun simgesi: tunç çerçeveli, parşömen yüzlü konuşma balonu, üç kırmızı mühür (ab_*.webp ile aynı dil: önden bakış, 160x160, saydam)
#   blender -b -P art/ui/sohbet.py -- --out=client/assets/ui/btn_sohbet.webp
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = next((a[6:] for a in sys.argv if a.startswith('--out=')), os.path.join(HERE, '..', '..', 'client', 'assets', 'ui', 'btn_sohbet.webp'))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mat(ad, renk, metal=0.0, puruz=0.6, leke=0.0):
    m = bpy.data.materials.new(ad)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = puruz
    b.inputs['Base Color'].default_value = (*renk, 1)
    if leke:
        g = n.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = 5.5; g.inputs['Detail'].default_value = 5
        r = n.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .36, .66
        r.color_ramp.elements[0].color = (*[c * (1 - leke) for c in renk], 1)
        r.color_ramp.elements[1].color = (*renk, 1)
        l.new(g.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color'])
    return m


def balon(w, h, r, kuyruk):
    """Yuvarlak köşeli balonun saat yönü tersine dış çizgisi; kuyruk sol altta"""
    p = []
    for cx, cy, a0 in ((w - r, h - r, 0), (-w + r, h - r, 90), (-w + r, -h + r, 180)):
        p += [(cx + r * math.cos(math.radians(a0 + i * 9)), cy + r * math.sin(math.radians(a0 + i * 9))) for i in range(11)]
    p += [(-w * .52, -h), (-w * .70, -h - kuyruk), (-w * .02, -h)]
    p += [(w - r + r * math.cos(math.radians(270 + i * 9)), -h + r + r * math.sin(math.radians(270 + i * 9))) for i in range(11)]
    return p


def levha(ad, nokta, z, kalin, pah, m):
    c = bpy.data.curves.new(ad, 'CURVE')
    c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', kalin, pah, 4
    s = c.splines.new('POLY'); s.points.add(len(nokta) - 1); s.use_cyclic_u = True
    for q, (x, y) in zip(s.points, nokta):
        q.co = (x, y, 0, 1)
    o = bpy.data.objects.new(ad, c); o.location.z = z; o.data.materials.append(m)
    sc.collection.objects.link(o)
    return o


tunc = mat('tunc', (.34, .235, .075), 1.0, .34, .5)
parsomen = mat('parsomen', (.80, .62, .36), 0, .8, .22)
kirmizi = mat('kirmizi', (.62, .035, .02), 0, .36)

levha('cerceve', balon(1.36, 1.0, .42, .62), 0, .12, .07, tunc)
levha('yuz', [(x, y + .015) for x, y in balon(1.13, .77, .27, .40)], .17, .05, .03, parsomen)
for x in (-.62, 0, .62):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.235, location=(x, .02, .22), segments=48, ring_count=24)
    o = bpy.context.object; o.scale.z = .62; o.data.materials.append(kirmizi); bpy.ops.object.shade_smooth()

for ad, yer, guc, boy, renk in (('ana', (-3, 4, 6), 520, 2.2, (1, .95, .86)), ('dolgu', (4, -1, 5), 130, 4, (.74, .85, 1)), ('kenar', (1, -5, 3), 120, 2, (1, .8, .55))):
    L = bpy.data.lights.new(ad, 'AREA'); L.energy, L.size, L.color = guc, boy, renk
    o = bpy.data.objects.new(ad, L); o.location = yer; sc.collection.objects.link(o)
    o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .72, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = .55

k = bpy.data.cameras.new('k'); k.type, k.ortho_scale = 'ORTHO', 3.25
o = bpy.data.objects.new('k', k); o.location = (0, -.27, 10); sc.collection.objects.link(o); sc.camera = o
sc.render.engine = 'CYCLES'; sc.cycles.samples = 256; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = 160
sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format, sc.render.image_settings.color_mode, sc.render.image_settings.quality = 'WEBP', 'RGBA', 92
sc.render.filepath = os.path.abspath(OUT)
bpy.ops.render.render(write_still=True)
print('[sohbet] yazıldı', sc.render.filepath)
