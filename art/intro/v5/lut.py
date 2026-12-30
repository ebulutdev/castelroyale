# Açılış filmi v5 — Blender'ın AgX görünümünü 3B tabloya döker: log2 kodlu 65³ ızgara → %LOCALAPPDATA%/Temp/intro_v5/lut_<ad>.npy (sRGB görüntü değeri, float32)
#   blender -b -P art/intro/v5/lut.py
import bpy, os, numpy as np
GEC = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5'); n = 65; ALT, UST = -12.47393, 6.5
sc = bpy.context.scene; q = .18 * 2 ** (np.linspace(0, 1, n) * (UST - ALT) + ALT); q[0] = 0; b, g, r = np.meshgrid(q, q, q, indexing='ij'); a = np.ones((n * n, n, 4), np.float32); a[..., 0], a[..., 1], a[..., 2] = r.reshape(n * n, n), g.reshape(n * n, n), b.reshape(n * n, n)
im = bpy.data.images.new('i', n, n * n, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(a.ravel()); im.update()
sc.display_settings.display_device = 'sRGB'; sc.view_settings.view_transform = 'AgX'; print([x for x in ('AgX - Base Contrast', 'AgX - Medium High Contrast', 'AgX - High Contrast', 'AgX - Punchy')])
for ad, look in (('taban', 'None'), ('orta', 'AgX - Medium High Contrast'), ('punchy', 'AgX - Punchy')):
    sc.view_settings.look = look; s = sc.render.image_settings; s.file_format = 'PNG'; s.color_depth = '16'; s.color_mode = 'RGB'; y = os.path.join(GEC, f'_{ad}.png'); im.save_render(y, scene=sc); import OpenImageIO as o; i = o.ImageInput.open(y); p = np.asarray(i.read_image('float'))[::-1].copy(); i.close(); os.remove(y); p = p.reshape(n, n, n, 3); np.save(os.path.join(GEC, f'lut_{ad}.npy'), p); print('[lut]', ad, p.shape, 'orta gri', p[int(round(-ALT / (UST - ALT) * (n - 1)))].reshape(n, n, 3)[(42,) * 2], p.min(), p.max(), flush=True)
