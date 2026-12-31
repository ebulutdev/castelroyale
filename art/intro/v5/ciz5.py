# Açılış filmi v5 — kurulu çekim sahnesinden kare çizer (ekran kartı; kilitle koşar). Kareler npz olarak yazılır (g: RGB yarım duyarlık, z: uzaklık, k: kamera).
#   python art/_tmp/canli/gpu_kilit.py 4 blender -b %LOCALAPPDATA%/Temp/intro_v5/cekim4.blend -P art/intro/v5/ciz5.py -- [--kare=a-b | --liste=3,9] [--ornek=128] [--en=1920] [--sure=160] [--surdur] [--cik=klasör] [--pencere=x0,x1,y0,y1]
#   --sure: süreç başladıktan bu kadar saniye sonra yeni kareye başlamaz (kilit en çok 3 dakika); --surdur: var olan kareleri atlar
import bpy, os, sys, time
import numpy as np, OpenImageIO as oiio
t0 = time.time(); ARG = dict((a[2:].split('=', 1) + ['1'])[:2] for a in sys.argv[sys.argv.index('--') + 1:]); sc = bpy.context.scene; r = sc.render; C, BAS, N = sc['cekim'], sc['bas'], sc.frame_end + 1
P = bpy.context.preferences.addons['cycles'].preferences; P.compute_device_type = 'OPTIX'; P.refresh_devices()
for d in P.devices: d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'; en = int(ARG.get('en', 1920)); r.resolution_x, r.resolution_y, r.resolution_percentage = en, en * 9 // 16, 100; sc.cycles.samples = int(ARG.get('ornek', 128)); r.use_motion_blur = 'keskin' not in ARG
if 'esik' in ARG: sc.cycles.adaptive_threshold = float(ARG['esik'])
if 'pencere' in ARG: r.use_border = True; r.use_crop_to_border = False; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = map(float, ARG['pencere'].split(','))          # yalnız bu bölge çizilir (x0,x1,y0,y1; alttan, 0..1), dışı siyah kalır
cik = ARG.get('cik') or os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5', 'kare'); os.makedirs(cik, exist_ok=True); yol = lambda k: os.path.join(cik, f'{BAS + k:04d}.npz')
if 'liste' in ARG: K = [int(x) for x in ARG['liste'].split(',')]
else: a, b = map(int, ARG.get('kare', f'0-{N - 1}').split('-')); K = list(range(a, b + 1))
if 'surdur' in ARG: K = [k for k in K if not os.path.exists(yol(k))]


def sakla(exr, cikti, k):
    """EXR → npz: yarım duyarlıklı RGB, float16 uzaklık (km), kamera"""
    im = oiio.ImageInput.open(exr); B, i = {}, 0          # katmanlar ayrı bölümlerde
    while im.seek_subimage(i, 0): s = im.spec(); q = np.asarray(im.read_image(i, 0, 0, s.nchannels, 'float')); B.update({x: q[..., j] for j, x in enumerate(s.channelnames)}); i += 1
    im.close(); os.remove(exr); al = lambda *son: next((v for x, v in B.items() if x.endswith(son)), None); a = np.stack([al('Combined.' + c) for c in 'RGB'], -1); z = al('Depth.Z', 'Depth.V', 'Depth.X'); e = sc.camera.evaluated_get(bpy.context.evaluated_depsgraph_get())
    if z is None: print('[ciz] uzaklık yok:', list(B)); z = np.zeros(a.shape[:2])
    np.savez(cikti + '.y.npz', g=np.minimum(a, 60000.).astype(np.float16), z=np.minimum(z, 60000.).astype(np.float16), k=np.array(e.matrix_world), mm=e.data.lens, f=k); os.replace(cikti + '.y.npz', cikti)


S = []; sure = float(ARG.get('sure', 1e9))
for k in K:
    if S and time.time() - t0 > sure - 1.2 * max(S[1:] or S): break
    t = time.time(); sc.frame_set(k); ara = yol(k)[:-4] + '_y.exr'; r.filepath = ara; bpy.ops.render.render(write_still=True); sakla(ara, yol(k), k); S.append(time.time() - t); print(f'[ciz] çekim {C} kare {k} -> {BAS + k:04d} {S[-1]:.1f} sn', flush=True)
print('[ciz] kalan', len(K) - len(S), flush=True)
