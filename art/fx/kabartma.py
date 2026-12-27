# Kabartma sayfası pişirici: kuşbakışı işaretlerinin ışık ALAN dokuları (client/js/scene/kabartma.js).
# Her parça üç kez çekilir: renk (yönsüz ışık + köşe gölgesi), dünya normali, metal/ışıma. Güneşi oyun verir: parça döner, gece olur, kar yağar; hep doğru ışık alır.
#   1) Kendi betiğin (art/fx/kab_<sayfa>.py):
#        import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import kabartma as K
#        K.sahne('nisan'); tunc = K.malz('tunc', (.42, .29, .09), metal=1, puruz=.35, leke=.4, pas=.02)
#        ... bpy ile modelle (eksen: x sağ, y İÇERİ/kuzey, z yukarı; metre) ...
#        K.pisir('ok_ucu', [nesneler], en=1.4, boy=1.0)                                   # yere yatan: kamera tam tepeden, sağı ileri
#        K.pisir('flama', [nesneler], en=1.2, boy=2.2, dik=True, kare=16, hazirla=fn)      # dikilen: oyunun 45° kamerası, dibi (0,0,0)
#      blender -b -P art/fx/kab_<sayfa>.py -- [yalnız bu parçalar]
#   2) python art/fx/kabartma.py paketle <sayfa> [--en=1024] [--kalite=92]      → client/assets/fx/kab_<sayfa>{.webp,_n.webp,.json}
# Ara dosyalar art/_tmp/kab/<sayfa>/ (git dışı).
import json, math, os, sys
KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
try:
    import bpy
    from mathutils import Vector
except ImportError:
    bpy = None
S = math.sqrt(0.5)
SAYFA = ARA = None
ISTEK = [a for a in sys.argv[sys.argv.index('--') + 1:] if not a.startswith('-')] if '--' in sys.argv else []


def sahne(sayfa, ornek=64):
    global SAYFA, ARA
    SAYFA = sayfa; ARA = os.path.join(KOK, 'art', '_tmp', 'kab', sayfa); os.makedirs(ARA, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = t; p.get_devices()
            for d in p.devices: d.use = d.type != 'CPU'
            sc.cycles.device = 'GPU'; break
        except Exception: pass
    sc.cycles.samples = ornek; sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.compression = 15
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    c = bpy.data.cameras.new('K'); c.type = 'ORTHO'; o = bpy.data.objects.new('K', c); sc.collection.objects.link(o); sc.camera = o
    return sc


def malz(ad, renk, metal=0.0, puruz=0.6, isi=0.0, leke=0.0, olcek=6.0, pas=0.0, pas_olcek=22.0, renk2=None):
    """isi 0..1: oyunda ısı verildiğinde ışıyan yer. leke: renkte benek (renk2'ye doğru). pas: yüzey pürüzü (m), normalde görünür"""
    m = bpy.data.materials.new(ad); m.use_nodes = True
    nt = m.node_tree; n, l = nt.nodes, nt.links
    b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (*renk, 1); b.inputs['Metallic'].default_value = metal * 0.55; b.inputs['Roughness'].default_value = max(puruz, 0.45)
    geo = n.new('ShaderNodeNewGeometry'); kaynak = geo.outputs['Normal']; tc = n.new('ShaderNodeTexCoord')
    if leke:
        g = n.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = olcek; g.inputs['Detail'].default_value = 6; l.new(tc.outputs['Object'], g.inputs['Vector'])
        r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .35, .66
        r.color_ramp.elements[0].color = (*(renk2 or [c * (1 - leke) for c in renk]), 1); r.color_ramp.elements[1].color = (*renk, 1)
        l.new(g.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color'])
    if pas:
        g = n.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = pas_olcek; g.inputs['Detail'].default_value = 5; l.new(tc.outputs['Object'], g.inputs['Vector'])
        u = n.new('ShaderNodeBump'); u.inputs['Distance'].default_value = pas; u.inputs['Strength'].default_value = 1; l.new(g.outputs['Fac'], u.inputs['Height'])
        l.new(u.outputs['Normal'], b.inputs['Normal']); kaynak = u.outputs['Normal']
    v = n.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5, .5, .5); v.inputs[2].default_value = (.5, .5, .5); l.new(kaynak, v.inputs[0])
    e = n.new('ShaderNodeEmission'); e.name = 'NRM'; l.new(v.outputs[0], e.inputs['Color'])
    k = 0.5 + 0.5 * isi if isi else 0.5 * metal
    f = n.new('ShaderNodeEmission'); f.name = 'MSK'; f.inputs['Color'].default_value = (k, k, k, 1)
    return m


def _kip(kip):
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        n, l = m.node_tree.nodes, m.node_tree.links; ck = next((x for x in n if x.type == 'OUTPUT_MATERIAL'), None)
        if ck is None: continue
        src = n.get('Principled BSDF') if kip == 'r' else n.get('NRM' if kip == 'n' else 'MSK')
        if src: l.new(src.outputs[0], ck.inputs['Surface'])
    sc = bpy.context.scene
    sc.view_settings.view_transform = 'Standard' if kip == 'r' else 'Raw'
    sc.cycles.samples = 64 if kip == 'r' else 16; sc.cycles.use_denoising = kip == 'r'


def pisir(ad, nesneler, en, boy, dik=False, ppm=128, capa=None, kare=1, hazirla=None, fps=12):
    """en, boy: karenin metresi. capa: (x, y) metre, karenin SOL ÜST köşesinden çapa noktasına; verilmezse yerde orta, dikte altta orta (altta %8 pay)"""
    if ISTEK and ad not in ISTEK: return
    sc = bpy.context.scene; cam = sc.camera
    sc.render.resolution_x, sc.render.resolution_y = max(4, round(en * ppm)), max(4, round(boy * ppm)); sc.render.resolution_percentage = 100
    cx, cy = capa or ((en / 2, boy / 2) if not dik else (en / 2, boy * 0.92))
    cam.data.ortho_scale = max(en, boy); cam.data.clip_end = 200
    sag, ust = en / 2 - cx, cy - boy / 2                   # karenin ortası çapaya göre: sağa, yukarı (ekran metresi)
    if dik: cam.rotation_euler = (math.radians(45), 0, 0); cam.location = Vector((sag, 0, 0)) + Vector((0, S, S)) * ust + Vector((0, -S, S)) * 60
    else: cam.rotation_euler = (0, 0, 0); cam.location = (sag, ust, 60)
    secili = set(nesneler)
    for o in sc.objects:
        if o.type not in ('CAMERA', 'LIGHT'): o.hide_render = o not in secili
    for i in range(kare):
        if hazirla: hazirla(i); bpy.context.view_layer.update()
        for kip in 'rnm':
            _kip(kip); sc.render.filepath = os.path.join(ARA, f'{ad}_{i}_{kip}.png'); bpy.ops.render.render(write_still=True)
    _kip('r')
    json.dump({'dik': dik, 'ppm': ppm, 'ax': cx * ppm, 'ay': cy * ppm, 'n': kare, 'fps': fps}, open(os.path.join(ARA, f'{ad}.json'), 'w'))
    print('[kab] pişti', ad, kare, 'kare')


def paketle(sayfa, gen=1024, kalite=92):
    import numpy as np
    from PIL import Image
    ara = os.path.join(KOK, 'art', '_tmp', 'kab', sayfa); L = []
    for f in sorted(os.listdir(ara)):
        if not f.endswith('.json'): continue
        ad, j = f[:-5], json.load(open(os.path.join(ara, f))); K = []
        for i in range(j['n']):
            r = np.asarray(Image.open(os.path.join(ara, f'{ad}_{i}_r.png')).convert('RGBA')).copy(); n = np.asarray(Image.open(os.path.join(ara, f'{ad}_{i}_n.png')).convert('RGBA')).astype(float); m = np.asarray(Image.open(os.path.join(ara, f'{ad}_{i}_m.png')).convert('RGBA'))
            q = np.dstack([n[..., 0], 255 - n[..., 1], m[..., 0].astype(float)])          # y: oyunda aşağı
            bos = r[..., 3] < 8; q[bos] = (128, 128, 0)
            # Kenar: saydam komşulara rengi yay, küçültünce koyu kontur çıkmasın
            for _ in range(3):
                b = r[..., 3] < 8 if _ == 0 else b2
                for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                    s = np.roll(q, (dy, dx), (0, 1)); sb = np.roll(b, (dy, dx), (0, 1)); al = b & ~sb; q[al] = s[al]
                    b = b & ~al
                b2 = b
            K.append((r, q.astype('uint8')))
        L.append((ad, j, K))
    # Raf yerleşimi: yüksekten alçağa
    P = 4; x = y = P; raf = 0; Y = {}
    L.sort(key=lambda t: -t[2][0][0].shape[0])
    for ad, j, K in L:
        h, w = K[0][0].shape[:2]; cols = max(1, min(j['n'], (gen - 2 * P) // w)); sat = -(-j['n'] // cols); W, H = cols * w, sat * h
        if x + W + P > gen: x = P; y += raf + P; raf = 0
        Y[ad] = (x, y, w, h, cols); x += W + P; raf = max(raf, H)
    boy = y + raf + P
    R = np.zeros((boy, gen, 4), 'uint8'); N = np.zeros((boy, gen, 3), 'uint8'); N[...] = (128, 128, 0); out = {}
    for ad, j, K in L:
        x, y, w, h, cols = Y[ad]
        for i, (r, q) in enumerate(K):
            X, Z = x + (i % cols) * w, y + (i // cols) * h; R[Z:Z + h, X:X + w] = r; N[Z:Z + h, X:X + w] = q
        out[ad] = {'x': x, 'y': y, 'w': w, 'h': h, 'ax': round(j['ax'], 2), 'ay': round(j['ay'], 2), 'ppm': j['ppm'], **({'n': j['n'], 'cols': cols, 'fps': j['fps']} if j['n'] > 1 else {}), **({'dik': 1} if j['dik'] else {})}
    y = os.path.join(KOK, 'client', 'assets', 'fx', f'kab_{sayfa}')
    Image.fromarray(R).save(y + '.webp', quality=kalite, method=6, alpha_quality=95); Image.fromarray(N).save(y + '_n.webp', quality=95, method=6)
    json.dump({'w': gen, 'h': boy, 'k': out}, open(y + '.json', 'w'), separators=(',', ':'))
    print('[kab]', sayfa, gen, 'x', boy, len(L), 'parça', round(os.path.getsize(y + '.webp') / 1024), '+', round(os.path.getsize(y + '_n.webp') / 1024), 'KB')


if __name__ == '__main__' and bpy is None:
    o = lambda k, d: next((int(a.split('=')[1]) for a in sys.argv if a.startswith(f'--{k}=')), d)
    if len(sys.argv) > 2 and sys.argv[1] == 'paketle': paketle(sys.argv[2], o('en', 1024), o('kalite', 92))
    else: print(__doc__ or 'kullanım: python art/fx/kabartma.py paketle <sayfa>')
