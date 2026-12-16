# Kule İttifakı fragmanı — render girişi
#   blender -b -P art/trailer/render.py -- --engine=cycles|eevee --frames=0-899 [--step=1] [--scale=50] [--samples=48] [--tag=ad] [--nofx]
# Kareler proje (OneDrive) DIŞINA yazılır: %LOCALAPPDATA%\Temp\firstgame_trailer_tmp\<tag>\
import os, sys, time

_HERE = os.path.dirname(os.path.abspath(__file__))
_ART = os.path.dirname(_HERE)
OPT = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in sys.argv[sys.argv.index('--') + 1:] if a.startswith('--'))
sys.path.insert(0, _HERE)
import beats

# Oyunun varlık kodunu aynı ad alanına yükle; yalnızca en sondaki main() çağrısı çalıştırılmaz.
_src = open(os.path.join(_ART, 'build_assets.py'), encoding='utf-8').read().rstrip()
assert _src.endswith('\nmain()'), 'build_assets.py beklenen main() çağrısıyla bitmiyor'
__file__ = os.path.join(_ART, 'build_assets.py')
exec(compile(_src[:-len('main()')], __file__, 'exec'))
for _m in ('army', 'stage', 'fx', 'camera'):
    _p = os.path.join(_HERE, _m + '.py')
    exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))

TMP_OUT = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'firstgame_trailer_tmp')


def configure(engine, samples, scale):
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = beats.W, beats.H, scale
    r.fps = beats.FPS
    r.film_transparent = False
    r.use_motion_blur, r.motion_blur_shutter = True, 0.5        # 180° obtüratör
    r.image_settings.file_format, r.image_settings.color_depth = 'PNG', '8'
    r.image_settings.compression = 30
    r.use_persistent_data = True
    sc.view_settings.exposure = 0.35
    if engine == 'cycles':
        r.engine = 'CYCLES'
        c = sc.cycles
        c.samples, c.adaptive_threshold, c.adaptive_min_samples = samples, 0.03, 8
        c.use_animated_seed = True
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 4, 2, 2, 24
        c.use_denoising = True
        c.sample_clamp_direct, c.sample_clamp_indirect = 10.0, 3.0        # hızlı harekette metal parıltı noktaları titremesin
    else:
        r.engine = 'BLENDER_EEVEE'
        e = sc.eevee
        for k, v in (('taa_render_samples', samples), ('use_raytracing', True), ('use_shadows', True),
                     ('motion_blur_steps', 2), ('use_fast_gi', True)):
            try:
                setattr(e, k, v)
            except Exception as ex:
                print('eevee', k, ex)


def main_trailer():
    t0 = time.time()
    setup_scene()
    build_stage()
    coll = new_coll('army')
    A = build_army(coll)
    A['drone'] = None
    A['cam_pos'] = lambda f: A['drone'].at(f)[0]
    movers = build_fx(new_coll('fx'), A)
    A['drone'] = drone = Drone(A)
    cam = build_camera(A)
    units = A['units']
    key = Keyer()
    for u in units:
        for o in u.objs:
            key.add(o)
    for m in movers:
        key.add(m.ob)
    key.add(cam)
    build_compositor()
    configure(OPT.get('engine', 'cycles'), int(OPT.get('samples', 96)), int(OPT.get('scale', 100)))
    print('SETUP', round(time.time() - t0, 1), 'sn', len(key.fcs) // 7, 'hareketli nesne')
    whole, still = A['swap']

    def pose(fr):
        f = fr * beats.DT                           # film karesi → müzik birimi
        off = beats.scene_frame(f) - f          # bulut geçişinden sonra sahne döngü başına bağlı (negatif zaman)
        A['off'] = -off
        Ls, Qs = [], []
        for ff in (f - beats.DT, f, f + beats.DT):
            t = beats.unit_time(ff + off)
            L, Q = [], []
            for u in units:
                l, q, _, _ = u.pose(t)
                L.append(l)
                Q.append(q)
            ml = [m.fn(ff if m.real else ff + off) for m in movers]
            p, q, _, _ = drone.at(ff)
            ml.append((p, q))
            L.append(np.array([tuple(a) for a, _ in ml]))
            Q.append(np.array([tuple(b) for _, b in ml]))
            Ls.append(np.concatenate(L))
            Qs.append(np.concatenate(Q))
        sf = f + off
        for u in units:
            u.set_static(beats.unit_time(sf))
        for m in movers:
            if m.state:
                v, s, a = m.state(f if m.real else sf)
                m.ob.hide_render = not v or a < 0.004
                m.ob.scale = (s,) * 3
                m.ob.color = (1, 1, 1, a)
        for o in whole:
            o.hide_render = sf >= beats.BLAST
        for o in still:
            o.hide_render = sf < beats.BLAST
        A['flash'](sf)
        _, _, lens, focus = drone.at(f)
        cam.data.lens, cam.data.dof.focus_distance = lens, focus
        WHITE.default_value = A['cloud'](f)
        key.write(fr, np.array(Ls), np.array(Qs))
        sc.frame_set(fr)

    if 'list' in OPT:
        frames = [int(x) for x in OPT['list'].split(',')]
    else:
        a, b = (int(x) for x in OPT.get('frames', f'0-{beats.FRAMES - 1}').split('-'))
        frames = list(range(a, b + 1, int(OPT.get('step', 1))))
    out = os.path.join(TMP_OUT, OPT.get('tag', 'film'))
    os.makedirs(out, exist_ok=True)
    if 'check' in OPT:
        bad = []
        for f in frames:
            pose(f)
            bad.append(check_clearance(drone, f * beats.DT, f))
        print('CLEARANCE', [b for b in bad if b] or 'temiz')
        return
    if 'resume' in OPT:
        frames = [f for f in frames if not os.path.exists(os.path.join(out, f'{f:04d}.png'))]
    for f in frames:
        t1 = time.time()
        pose(f)
        t2 = time.time()
        sc.render.filepath = os.path.join(out, f'{f:04d}.png')
        bpy.ops.render.render(write_still=True)
        print(f'FRAME {f} poz {t2 - t1:.2f} render {time.time() - t2:.2f}', flush=True)
    print('TRAILER DONE', len(frames), 'kare', round(time.time() - t0, 1), 'sn', out)


main_trailer()
