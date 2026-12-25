# Kule İttifakı — onay görselleri: bir Blender koleksiyonundan dört standart görseli tek komutla üretir.
#
#   blender -b sahne.blend -P art/gorsel/onizle.py -- --kol=Kale --no=2 --ref=6 [--taslak]
#   from onizle import onizle; onizle('Kale', no=2, ref=6)
#
# Çıktı: art/_tmp/gorsel/onay/a<no>/ 01_yan_yana · 02_dort_yon · 03_yakin · 04_isiklar (.jpg)
# Her karede siyah/bozuk kare denetimi, başta ters yüzey denetimi yapılır; sorun varsa hata verip durur.
# Bilerek iki yüzü de görünen nesneye ob['iki_yuz'] = 1 yaz (kumaş, yaprak): ters yüzey denetimi onu atlar.
import bpy, math, os, sys, time, subprocess, json
import numpy as np
from mathutils import Vector

BURA = os.path.dirname(os.path.abspath(__file__))
if BURA not in sys.path: sys.path.insert(0, BURA)
KOK = os.path.abspath(os.path.join(BURA, '..', '..'))
IS = os.path.join(KOK, 'art', '_tmp', 'gorsel')
KILIT = os.path.join(IS, 'gpu.lock')


class BozukKare(RuntimeError):
    pass


def kilit(no):
    """Ekran kartı ortaktır: kilit başkasınınsa çizme"""
    os.makedirs(IS, exist_ok=True)
    if os.path.exists(KILIT):
        kim = open(KILIT, encoding='utf-8').read().strip()
        if kim and kim != str(no): raise RuntimeError(f'Ekran kartı Ajan {kim} tarafından kullanılıyor (gpu.lock)')
    open(KILIT, 'w', encoding='utf-8').write(str(no))


def motor(en, boy, ornek=64, esik=.02):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'OPTIX'; p.get_devices()
        for d in p.devices: d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('[onizle] OptiX açılamadı, işlemciyle çizilecek:', e)
    c = sc.cycles
    c.samples = ornek; c.use_adaptive_sampling = True; c.adaptive_threshold = esik; c.use_denoising = True
    try: c.denoiser = 'OPTIX'
    except TypeError: c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = 6; c.diffuse_bounces = 3; c.glossy_bounces = 4; c.transmission_bounces = 4; c.transparent_max_bounces = 24; c.volume_bounces = 1
    c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = en, boy, 100
    sc.render.film_transparent = False; sc.render.use_persistent_data = True
    return sc


def gorunum(pozlama=0.0, kontrast='AgX - Medium High Contrast'):
    v = bpy.context.scene.view_settings
    v.view_transform = 'AgX'; v.exposure = pozlama; v.gamma = 1.0
    for k in (kontrast, 'AgX - Medium High Contrast', 'None'):
        try: v.look = k; break
        except TypeError: pass


def _parlama(a, guc, esik=1.2):
    """Parlak yerlerin çevresine yumuşak ışıma (doğrusal renkte, üç genişlik)"""
    h, w = a.shape[:2]
    l = a.max(-1, keepdims=True); par = a * np.clip((l - esik) / np.maximum(l, 1e-4), 0, 1); par = np.minimum(par, 30)
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    top = np.zeros_like(a); f2 = fx * fx + fy * fy
    for s, k in ((h * .004, .5), (h * .016, .3), (h * .06, .2)):
        g = np.exp(-2 * (math.pi * s) ** 2 * f2)
        for c in range(3): top[..., c] += k * np.fft.irfft2(np.fft.rfft2(par[..., c]) * g, s=(h, w))
    return a + guc * np.maximum(top, 0)


def _oku(yol):
    """Çok katmanlı EXR → (renk h×w×3, uzaklık h×w; gökyüzü = 1)"""
    import OpenImageIO as oiio
    g = oiio.ImageInput.open(yol)
    if g is None: raise BozukKare('EXR açılamadı: ' + oiio.geterror())
    k, i = {}, 0                                    # Blender 5 her katmanı ayrı parçaya yazar
    while g.seek_subimage(i, 0):
        sp = g.spec(); a = np.asarray(g.read_image(i, 0, 0, sp.nchannels, 'float')).reshape(sp.height, sp.width, -1)
        for j, ad in enumerate(sp.channelnames): k['.'.join(ad.split('.')[-2:])] = a[..., j]
        i += 1
    g.close()
    return np.stack([k['Combined.R'], k['Combined.G'], k['Combined.B']], -1), k['Mist.Z'].copy()


def ciz(yol, kamera=None, parlama=.35, kose=.25, denetle=True, sis=True):
    """Çiz → sis, yağmur, yıldız, ışıma, köşe kararması (doğrusal renkte) → JPG. Siyah ya da bozuk karede BozukKare."""
    import isik
    sc = bpy.context.scene; t0 = time.time()
    if kamera: sc.camera = kamera
    isik.kameraya_don(sc.camera)
    ham = os.path.join(IS, 'a01', f'_ham_{os.getpid()}.exr'); os.makedirs(os.path.dirname(ham), exist_ok=True); os.makedirs(os.path.dirname(yol), exist_ok=True)
    im = sc.render.image_settings; bpy.context.view_layer.use_pass_mist = True
    if sc.world:
        q = sc.world.mist_settings; q.start, q.depth, q.falloff = 0, isik.UZAK, 'LINEAR'
    if hasattr(im, 'media_type'): im.media_type = 'MULTI_LAYER_IMAGE'
    im.file_format = 'OPEN_EXR_MULTILAYER'; im.color_depth = '16'; sc.render.filepath = ham
    bpy.ops.render.render(write_still=True)
    a, uz = _oku(ham); os.remove(ham); h, w = uz.shape
    if denetle: kare_denetle(a, os.path.basename(yol))
    if not sis: uz = np.where(uz < .985, 0.0, uz)          # yakın sahne: sis yok, alan derinliğinde kenar halesi olmaz
    a = isik.hava(a, uz, sc.camera)
    if parlama: a = _parlama(a, parlama)
    if kose:
        y, x = np.mgrid[0:h, 0:w]; r = ((x / w - .5) ** 2 + ((y / h - .5) * h / w) ** 2) / .32
        a = a * (1 - kose * np.clip(r, 0, 1) ** 1.4)[..., None]
    g = bpy.data.images.new('_son', w, h, float_buffer=True)
    g.pixels.foreach_set(np.concatenate([a[::-1], np.ones((h, w, 1))], -1).astype(np.float32).ravel()); g.update()
    if hasattr(im, 'media_type'): im.media_type = 'IMAGE'
    im.file_format = 'JPEG'; im.color_mode = 'RGB'; im.quality = 93
    g.save_render(yol, scene=sc)
    bpy.data.images.remove(g)
    print(f'[onizle] {os.path.basename(yol)} {w}x{h} {time.time() - t0:.1f} sn', flush=True)
    return yol


def kare_denetle(a, ad):
    if not np.isfinite(a).all(): raise BozukKare(f'{ad}: sayı olmayan piksel var')
    l = a @ np.array([.2126, .7152, .0722], np.float32)
    if np.percentile(l, 99) < .004: raise BozukKare(f'{ad}: kare siyah (en parlak %1 = {np.percentile(l, 99):.5f})')
    if l.std() < 1e-4: raise BozukKare(f'{ad}: kare tek renk')


def ters_yuzey(nesneler):
    """Dışa bakmayan yüzleri bulur: her yüzden normal yönünde ışın atılır; kapalı parçada içeri bakan yüz kendi ağına tek sayıda çarpar."""
    from mathutils.bvhtree import BVHTree
    sorun = []
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in nesneler:
        if ob.type != 'MESH' or ob.get('iki_yuz') or not len(ob.data.polygons): continue
        ev = ob.evaluated_get(dg); me = ev.to_mesh()
        say = {}
        for e in (k for p in me.polygons for k in p.edge_keys): say[e] = say.get(e, 0) + 1
        acik = sum(1 for v in say.values() if v == 1)
        if acik > .02 * len(say):          # açık yüzey: içi dışı belirsiz, denetlenemez
            ev.to_mesh_clear(); continue
        V = [v.co.copy() for v in me.vertices]; F = [tuple(p.vertices) for p in me.polygons]; agac = BVHTree.FromPolygons(V, F)
        olc = max(ob.dimensions) or 1; sec = range(0, len(F), max(1, len(F) // 240)); kotu = 0
        for i in sec:
            p = me.polygons[i]; o = p.center + p.normal * olc * 1e-4; n = 0
            d = (p.normal + Vector((.013, .017, .011))).normalized()
            while n < 40:
                k = agac.ray_cast(o, d)
                if k[0] is None: break
                n += 1; o = k[0] + d * olc * 1e-4
            kotu += n % 2
        if kotu > .35 * len(sec): sorun.append((ob.name, round(kotu / len(sec), 2)))
        ev.to_mesh_clear()
    return sorun


def sinir(nesneler):
    P = np.array([ob.matrix_world @ Vector(c) for ob in nesneler if ob.type == 'MESH' for c in ob.bound_box])
    return P.min(0), P.max(0)


def kamera(ad, yer, hedef, mm=50, orto=None):
    c = bpy.data.cameras.new(ad); c.lens = mm; c.clip_end = 600; c.clip_start = .02
    if orto: c.type = 'ORTHO'; c.ortho_scale = orto
    o = bpy.data.objects.new(ad, c); bpy.context.scene.collection.objects.link(o)
    o.location = yer; o.rotation_euler = (Vector(hedef) - Vector(yer)).to_track_quat('-Z', 'Y').to_euler()
    return o


def pano(is_):
    """Kareleri başlıklı tek görselde birleştirir (pano.py, sistem Python'u + Pillow)"""
    r = subprocess.run(['python', os.path.join(BURA, 'pano.py')], input=json.dumps(is_), text=True, encoding='utf-8', capture_output=True)
    if r.returncode: raise RuntimeError(r.stderr)
    print(r.stdout.strip(), flush=True)


def onizle(kol, no, ref, taslak=False, on=(0, -1, 0), zemin=True, cikti=None):
    """kol: koleksiyon ya da adı · no: ajan · ref: referans numarası (1–7) · on: modelin ön yönü"""
    import isik
    kol = bpy.data.collections[kol] if isinstance(kol, str) else kol
    ob = [o for o in kol.all_objects if o.type == 'MESH']
    if not ob: raise ValueError(f'{kol.name}: çizilecek ağ yok')
    kotu = ters_yuzey(ob)
    if kotu: raise BozukKare(f'ters yüzey: {kotu}')
    kilit(no)
    cik = cikti or os.path.join(IS, 'onay', f'a{no:02d}'); gec = os.path.join(IS, f'a{no:02d}'); os.makedirs(gec, exist_ok=True)
    a, b = sinir(ob); m = Vector((a + b) / 2); R = float(np.linalg.norm(b - a)) / 2
    f = Vector(on).normalized(); s = Vector((-f.y, f.x, 0)); u = Vector((0, 0, 1)); k = .5 if taslak else 1
    en, boy = int(960 * k), int(540 * k); orn = 32 if taslak else 96
    def kam(ad, yon, uz=1.0, mm=50, h=m): return kamera(ad, h + yon.normalized() * R * 2.95 * (mm / 36) * uz, h, mm)
    K = {'ön': kam('on', f + u * .12), 'yan': kam('yan', s + u * .12), 'arka': kam('arka', -f + u * .12), 'kuşbakışı': kam('ust', f + u)}
    cap = kam('capraz', f + s * .55 + u * .22); yak = kamera('yakin', m + (f + s * .35 + u * .15).normalized() * max(.5, min(1.0, R * .8)) + f * R * .5, m, 50)
    REF_ISIK = {1: 'bulutlu_gun', 2: 'bulutlu_gun', 3: 'yagmurlu_aksam', 4: 'yagmurlu_aksam', 5: 'bulutlu_gun', 6: 'yildizli_gece', 7: 'yangin'}
    motor(en, boy, orn)
    def kur(ad): isik.kur(ad, merkez=m, yaricap=max(R, 1.0), taban=float(a[2]) if zemin else None)
    kur('bulutlu_gun'); yol = lambda n: os.path.join(gec, n + '.jpg')
    kare = [[ad, ciz(yol('yon_%d' % i), c)] for i, (ad, c) in enumerate(K.items())]
    pano(dict(cikti=os.path.join(cik, '02_dort_yon.jpg'), sutun=2, kare=kare))
    motor(int(1920 * k), int(1080 * k), orn); ciz(os.path.join(cik, '03_yakin.jpg'), yak)
    motor(en, boy, orn); isikli = []
    for ad, et in (('bulutlu_gun', 'bulutlu gün'), ('yagmurlu_aksam', 'yağmurlu alacakaranlık'), ('yildizli_gece', 'yıldızlı gece, ateş'), ('yangin', 'yangın')):
        kur(ad); isikli.append([et, ciz(yol('isik_' + ad), cap)])
    pano(dict(cikti=os.path.join(cik, '04_isiklar.jpg'), sutun=2, kare=isikli))
    secim = isikli[['bulutlu_gun', 'yagmurlu_aksam', 'yildizli_gece', 'yangin'].index(REF_ISIK[ref])][1]
    pano(dict(cikti=os.path.join(cik, '01_yan_yana.jpg'), sutun=2, kare=[[f'referans R{ref}', os.path.join(IS, 'ref', f'{ref}.jpg')], ['bizimki', secim]]))
    return cik


if __name__ == '__main__' and '--' in sys.argv:
    A = dict((x.lstrip('-').split('=', 1) + ['1'])[:2] for x in sys.argv[sys.argv.index('--') + 1:])
    if 'kol' in A: onizle(A['kol'], int(A['no']), int(A.get('ref', 1)), 'taslak' in A)
