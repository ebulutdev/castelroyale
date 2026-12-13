# Görselleri gri zemine dizip tek önizleme PNG'si yapar: blender -b -P art/preview.py -- out.png a.png b.png ...
import bpy, sys, numpy as np
args = sys.argv[sys.argv.index('--')+1:]
out, files = args[0], args[1:]
imgs = []
for p in files:
    im = bpy.data.images.load(p); w, h = im.size
    a = np.empty(w*h*4, np.float32); im.pixels.foreach_get(a); imgs.append(a.reshape(h, w, 4)[::-1]); bpy.data.images.remove(im)
H = max(i.shape[0] for i in imgs) + 8; W = sum(i.shape[1] + 8 for i in imgs) + 8
sheet = np.zeros((H, W, 4), np.float32); sheet[..., :3] = 0.45; sheet[..., 3] = 1
x = 8
for i in imgs:
    h, w = i.shape[:2]; a = i[..., 3:4]
    sheet[4:4+h, x:x+w, :3] = i[..., :3]*a + sheet[4:4+h, x:x+w, :3]*(1-a); x += w + 8
o = bpy.data.images.new('o', W, H); o.pixels.foreach_set(sheet[::-1].ravel()); o.filepath_raw = out; o.file_format = 'PNG'; o.save()
