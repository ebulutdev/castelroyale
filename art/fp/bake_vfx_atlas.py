# Yetenek efekt dokuları: vfx_atlas.webp (1024², 8×8 kare) ve vfx_crack.webp (512²).
#
#   python art/fp/bake_vfx_atlas.py catlak              çatlak dokusu (Blender gerekmez)
#   blender -b -P art/fp/bake_vfx_atlas.py -- duman     Mantaflow + Cycles kareleri: duman | toz
#   python art/fp/bake_vfx_atlas.py alev fiskiye        alev duvarı (torch, ekran kartı) ve toprak fıskiyesi (numpy)
#   python art/fp/bake_vfx_atlas.py paket               kareleri tek atlasa dizer; eksik ara dosyayı önce kendisi pişirir (Blender'ı da çağırır)
#
# Ara dosyalar git'te yoktur: ARA klasörü silinmişse tek komut yeter, hepsi baştan pişer (~10-20 dakika).
# Deneme için: VFX_ARA ara klasörü, VFX_CIKTI çıktı klasörünü, BLENDER Blender'ın yolunu değiştirir.
#
# Atlas kanalları: R yükselip dağılan duman (64 kare), B yere yayılan toz (64 kare); siyah zemin, kare 0 sol üstte, satır satır.
# G: 0-23 ve 24-47 iki ayrı alev (çizgi boyunca tutuşur, dillenir, kopup söner; değer = ısı^0,7), 48-63 havaya savrulan toprak (değer = örtme).
# Alev karesi 0,81 en/boy oranında sıkıştırılmıştır; kare dibi yer çizgisidir.
# Çatlak kanalları: R derinlik, G açılma sırası (0 merkez → 1 uç, dal boyunca sürekli), B yanık lekesi.
import os, sys, math, glob, shutil, subprocess, time
import numpy as np

KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARA = os.environ.get('VFX_ARA') or os.path.join(KOK, 'art', '_tmp', 'yetenek', 'a7')
ALEV_N, FIS_N = 24, 16                  # G kanalı: iki alevin ve toprak fıskiyesinin kare sayısı
CIKTI = os.environ.get('VFX_CIKTI') or os.path.join(KOK, 'client', 'assets', 'fp')
KARE, SUTUN, PAY = 128, 8, 5            # kare boyu, satırdaki kare, kenarda boş bırakılan piksel
IS = (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]) or ['catlak']


# ── Çatlak ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def gurultu(n, taban, tohum, kat=5):
    """Yumuşak kesirli gürültü, 0..1, n×n"""
    from scipy.ndimage import zoom
    rng, s, k = np.random.default_rng(tohum), np.zeros((n, n)), 1.0
    for i in range(kat):
        m = taban * 2 ** i
        g = rng.random((m + 3, m + 3))
        s += k * zoom(g, n / m, order=3)[n // m:n // m + n, n // m:n // m + n]
        k *= 0.55
    return (s - s.min()) / (s.max() - s.min())


def catlak(N=1024, tohum=23):
    """Toprağın kuruyup ayrıldığı çizgiler çokgen hücre kenarlarıdır: hücre ağında merkezden uçlara en kısa yollar
    doğal bir dal ağacı verir; dalın kalınlığı taşıdığı uç sayısından gelir."""
    from scipy.spatial import Voronoi
    from scipy.sparse import csr_matrix
    from scipy.sparse.csgraph import dijkstra
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    from PIL import Image
    rng = np.random.default_rng(tohum)
    # hücreler merkezde küçük, dışarıda iri
    r = 0.62 * rng.random(620) ** 0.72; a = rng.random(620) * 2 * math.pi
    vor = Voronoi(np.stack([r * np.cos(a), r * np.sin(a)], 1))
    V = vor.vertices
    V = V - V[np.argmin(np.linalg.norm(V, axis=1))]              # kök tam ortada
    E = np.array([e for e in vor.ridge_vertices if e[0] >= 0 and e[1] >= 0])
    E = E[(np.linalg.norm(V[E], axis=2) < 0.56).all(1)]
    L = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1)
    W = L * rng.uniform(0.6, 1.9, len(L)) + 1e-4
    G = csr_matrix((np.r_[W, W], (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(len(V), len(V)))
    kok = int(np.argmin(np.linalg.norm(V, axis=1)))
    _, once = dijkstra(G, indices=kok, return_predecessors=True)
    R = np.linalg.norm(V, axis=1); T = np.arctan2(V[:, 1], V[:, 0])
    # uçlar: yönlere eşit dağılır, boyları farklıdır
    uclar = []
    for i in range(46):
        ta = (i + rng.uniform(-0.4, 0.4)) / 46 * 2 * math.pi
        tr = (0.455 if i % 4 == 0 else rng.uniform(0.17, 0.43))
        d = np.hypot(V[:, 0] - tr * math.cos(ta), V[:, 1] - tr * math.sin(ta))
        d[(once < 0) | (R > 0.47)] = 9
        uclar.append(int(np.argmin(d)))
    yuk, yol = {}, {kok: 0.0}
    for u in set(uclar):
        zincir = [u]
        while zincir[-1] != kok:
            zincir.append(int(once[zincir[-1]]))
        for c, p in zip(zincir[:-1], zincir[1:]):
            yuk[(p, c)] = yuk.get((p, c), 0) + 1
        for p, c in zip(zincir[::-1][:-1], zincir[::-1][1:]):
            yol[c] = yol[p] + float(np.linalg.norm(V[p] - V[c]))
    en = max(yol.values())
    kal = {kok: 0.0125}
    for (p, c), n in yuk.items():
        kal[c] = max(kal.get(c, 0), 0.0017 + 0.0021 * n ** 0.62)
    for u in set(uclar):
        if not any(p == u for p, _ in yuk):
            kal[u] = 0.0004                     # ince uç
    der, sira = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)

    def parca(p, q, w0, w1, g0, g1):
        w = max(w0, w1) + 2 / N
        x0, x1 = (np.array([min(p[0], q[0]) - w, max(p[0], q[0]) + w]) + 0.5) * N
        y0, y1 = (np.array([min(p[1], q[1]) - w, max(p[1], q[1]) + w]) + 0.5) * N
        x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(N, int(x1) + 2), min(N, int(y1) + 2)
        X, Y = np.meshgrid((np.arange(x0, x1) + 0.5) / N - 0.5, (np.arange(y0, y1) + 0.5) / N - 0.5)
        d = q - p; t = np.clip(((X - p[0]) * d[0] + (Y - p[1]) * d[1]) / max(1e-12, d @ d), 0, 1)
        u = np.hypot(X - p[0] - t * d[0], Y - p[1] - t * d[1]) / (w0 + (w1 - w0) * t)
        # dik kenar, düz dip; ince dal sığdır
        h = np.clip((1 - u) * 1.9, 0, 1) * np.clip(0.42 + (w0 + (w1 - w0) * t) * 62, 0, 1)
        D, S = der[y0:y1, x0:x1], sira[y0:y1, x0:x1]
        m = h > D
        D[m] = h[m]; S[m] = (g0 + (g1 - g0) * t)[m]

    def kirik(p, q, kat):
        """Kenarı orta noktasından kaydırarak pürüzlendirir"""
        if kat == 0:
            return [p, q]
        d = q - p
        o = (p + q) / 2 + np.array([-d[1], d[0]]) * rng.normal(0, 0.10)
        return kirik(p, o, kat - 1)[:-1] + kirik(o, q, kat - 1)

    # merkeze yakın dallar arasında kapanan ince çatlaklar: toprak levhalara ayrılır
    for p, c in E:
        if p in yol and c in yol and (p, c) not in yuk and (c, p) not in yuk and rng.random() < 1.25 - (R[p] + R[c]) * 1.9:
            yuk[(p, c)] = 0
    for (p, c), n in yuk.items():
        if n == 0:                                                  # ağaca bağlı iki uç arası: kendi ince kalınlığı
            K = kirik(V[p], V[c], 3)
            for i in range(8):
                g = lambda s: (yol[p] + (yol[c] - yol[p]) * s / 8) / en
                w = lambda s: 0.0019 + 0.0014 * abs(s / 4 - 1)
                parca(K[i], K[i + 1], w(i), w(i + 1), g(i), g(i + 1))
            continue
        K = kirik(V[p], V[c], 3)
        m = len(K) - 1
        for i in range(m):
            f = lambda A, s: A[p] + (A[c] - A[p]) * s / m
            z = rng.uniform(0.75, 1.3)
            parca(K[i], K[i + 1], f(kal, i) * (z if i else 1), f(kal, i + 1), f(yol, i) / en, f(yol, i + 1) / en)
            if i in (3, 5) and rng.random() < 0.22:                  # kılcal yan çatlak
                b = K[i].copy(); yon = K[i + 1] - K[i]; yon = yon / np.linalg.norm(yon); s = rng.choice([-1, 1]) * rng.uniform(0.6, 1.2)
                yon = np.array([yon[0] * math.cos(s) - yon[1] * math.sin(s), yon[0] * math.sin(s) + yon[1] * math.cos(s)])
                g, B = f(yol, i), rng.uniform(0.012, 0.035)
                if np.linalg.norm(b + yon * B) < 0.47:
                    k = kirik(b, b + yon * B, 2)
                    for j in range(4):
                        parca(k[j], k[j + 1], 0.0021 * (1 - j / 4) + 0.0004, 0.0021 * (1 - (j + 1) / 4) + 0.0004, min(1, (g + B * j / 4) / en), min(1, (g + B * (j + 1) / 4) / en))
    # sıra değeri çatlağın dışına yayılır: süzme sırasında kenarda merkez değeri sızmaz
    ic = distance_transform_edt(der <= 0.02, return_distances=False, return_indices=True)
    sira = gaussian_filter(sira[ic[0], ic[1]], 1.2)
    Y, X = np.mgrid[0:N, 0:N]; X = (X + 0.5) / N - 0.5; Y = (Y + 0.5) / N - 0.5
    rr = np.hypot(X, Y)
    kenar = np.clip((0.488 - rr) / 0.05, 0, 1)
    n1, n2 = gurultu(N, 5, 5), gurultu(N, 24, 9, 4)
    leke = 0.9 * np.clip(1.12 - (rr + (n1 - 0.5) * 0.26) / 0.40, 0, 1) ** 1.25 * (0.62 + 0.5 * n2)
    yakin = gaussian_filter(der, 7) * 0.75                          # çatlak boyunca ısı yanığı
    leke = np.clip(leke + yakin * np.clip(1.25 - rr / 0.42, 0, 1), 0, 1) * np.clip((0.485 - rr) / 0.09, 0, 1)
    im = np.stack([der * np.clip(kenar * 3, 0, 1), sira, leke], 2)
    im = im.reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3))
    q = np.round(np.clip(im, 0, 1) * 255).astype(np.uint8)
    q[..., 1:] = q[..., 1:] // 2 * 2                              # göze görünmeyen son bit atılır, dosya küçülür
    q[0] = q[-1] = 0; q[:, 0] = q[:, -1] = 0
    yol_ = os.path.join(CIKTI, 'vfx_crack.webp')
    Image.fromarray(q).save(yol_, lossless=True, quality=100, method=6)     # kayıpsız: kayıplı sıkıştırma kanalları birbirine karıştırır
    print('[vfx] çatlak', q.shape, os.path.getsize(yol_) // 1024, 'KB')


# ── Duman ve toz: Mantaflow benzetimi, Cycles hacim çizimi ──────────────────────────────────────────────────────
# en: alanın eni/boyu (m), yuk: yüksekliği, sure: benzetim karesi (64'e seyreltilir), ek: kamera yükselişi (derece)
AYAR = {
    'duman': dict(en=6.4, yuk=6.8, sure=110, coz=152, ek=4, yog=4.5),
    'toz': dict(en=9.0, yuk=3.6, sure=100, coz=176, ek=8, yog=4.0),
}
BOY = 256                                                          # çizim boyu; paketlerken küçültülür


def benzet(ad):
    import bpy, shutil
    from mathutils import Vector
    A = AYAR[ad]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30; sc.frame_start = 1; sc.frame_end = A['sure']
    onb = os.path.join(ARA, 'onbellek_' + ad); shutil.rmtree(onb, ignore_errors=True)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, A['yuk'] / 2)); alan = bpy.context.object
    alan.scale = (A['en'], A['en'], A['yuk']); bpy.ops.object.transform_apply(location=False, scale=True)
    m = alan.modifiers.new('f', 'FLUID'); m.fluid_type = 'DOMAIN'; d = m.domain_settings
    d.domain_type = 'GAS'; d.cache_directory = onb; d.resolution_max = A['coz']; d.cache_type = 'ALL'
    d.cache_frame_start, d.cache_frame_end = 1, A['sure']
    d.use_adaptive_domain = False; d.use_noise = False; d.use_dissolve_smoke = True; d.use_dissolve_smoke_log = True
    d.use_adaptive_timesteps = True; d.cfl_condition = 3
    d.use_collision_border_bottom = ad == 'toz'
    if ad == 'duman':
        d.alpha, d.beta, d.vorticity, d.dissolve_speed = 0.25, 2.4, 0.28, 115
        # ayrı yumrular: duman tek küre değil, iç içe kıvrılan toplar olarak kalkıp yana açılır
        kay = []
        rng = np.random.default_rng(12)
        for i in range(20):
            t = i * 2.39996; z = 1 - (i + 0.5) / 20 * 2; q = math.sqrt(1 - z * z); y = Vector((q * math.cos(t), q * math.sin(t), z))
            kay.append((tuple(Vector((0, 0, 1.45)) + Vector((y.x * 0.46, y.y * 0.46, y.z * 0.62)) * rng.uniform(0.75, 1.1)), rng.uniform(0.15, 0.31),
                        (y.x * rng.uniform(0.6, 2.4), y.y * rng.uniform(0.6, 2.4), 1.6 + 2.2 * y.z + rng.uniform(-0.6, 0.9))))
        bit = 12
    else:
        d.alpha, d.beta, d.vorticity, d.dissolve_speed = 0.5, 0.42, 0.30, 120
        kay = []
        rng = np.random.default_rng(8)
        for i in range(26):                                      # dolu daire: içteki yumrular yavaş, dıştakiler hızlı
            t = i * 2.39996; q = math.sqrt((i + 0.5) / 26); y = Vector((math.cos(t), math.sin(t), 0))
            kay.append((tuple(y * q * 0.85 + Vector((0, 0, 0.18))), rng.uniform(0.17, 0.30), tuple(y * q * rng.uniform(3.6, 6.4) + Vector((0, 0, rng.uniform(1.6, 5.0) * (1.3 - q))))))
        bit = 9
    doku = bpy.data.textures.new('g', 'CLOUDS'); doku.noise_scale = 0.22; doku.noise_depth = 3; doku.contrast = 1.8
    for yer, r, hiz in kay:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=yer); o = bpy.context.object
        f = o.modifiers.new('f', 'FLUID'); f.fluid_type = 'FLOW'; w = f.flow_settings
        w.flow_type = 'SMOKE'; w.flow_behavior = 'INFLOW'
        w.density = 1.0; w.temperature = 1.0; w.volume_density = 1.0
        w.use_initial_velocity = True; w.velocity_coord = hiz
        w.use_texture = True; w.noise_texture = doku; w.texture_map_type = 'AUTO'; w.texture_size = 0.6; w.surface_distance = 0.6
        w.use_inflow = True; w.keyframe_insert('use_inflow', frame=1)
        w.use_inflow = False; w.keyframe_insert('use_inflow', frame=bit)
        o.hide_render = True
    bpy.context.view_layer.objects.active = alan
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ARA, ad + '.blend'))
    bpy.ops.fluid.bake_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ARA, ad + '.blend'))
    print('[vfx] benzetim bitti', ad, flush=True)


def ciz(ad):
    import bpy
    from mathutils import Vector
    A = AYAR[ad]
    bpy.ops.wm.open_mainfile(filepath=os.path.join(ARA, ad + '.blend'))
    sc = bpy.context.scene
    alan = next(o for o in bpy.data.objects if any(m.type == 'FLUID' and m.fluid_type == 'DOMAIN' for m in o.modifiers))
    mt = bpy.data.materials.new('hacim'); mt.use_nodes = True; nt = mt.node_tree; nt.nodes.clear()
    cik = nt.nodes.new('ShaderNodeOutputMaterial'); pv = nt.nodes.new('ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (0.92, 0.92, 0.92, 1); pv.inputs['Anisotropy'].default_value = 0.15
    pv.inputs['Density Attribute'].default_value = 'density'; pv.inputs['Density'].default_value = A['yog']
    nt.links.new(pv.outputs[0], cik.inputs['Volume'])
    alan.data.materials.clear(); alan.data.materials.append(mt)
    sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for v in pr.devices:
        v.use = v.type == 'OPTIX'
    sc.cycles.device = 'GPU'; sc.cycles.samples = 160; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.volume_bounces = 2; sc.cycles.max_bounces = 4
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = BOY
    sc.view_settings.view_transform = 'Raw'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.22; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    L = bpy.data.lights.new('g', 'SUN'); L.energy = 5.0; L.angle = 0.2; lo = bpy.data.objects.new('g', L); sc.collection.objects.link(lo)
    lo.rotation_euler = Vector((-0.75, -0.25, 1.0)).to_track_quat('Z', 'Y').to_euler()
    cd = bpy.data.cameras.new('k'); cd.type = 'ORTHO'; cd.ortho_scale = max(A['en'], A['yuk']); cam = bpy.data.objects.new('k', cd); sc.collection.objects.link(cam); sc.camera = cam
    e = math.radians(A['ek']); y = Vector((0, -math.cos(e), math.sin(e)))
    cam.location = Vector((0, 0, A['yuk'] / 2)) + y * 30; cam.rotation_euler = y.to_track_quat('Z', 'Y').to_euler(); cd.clip_end = 100
    st = sc.render.image_settings; st.file_format = 'OPEN_EXR'; st.color_mode = 'RGBA'; st.color_depth = '16'
    tum = np.zeros((64, BOY, BOY, 2), np.float32)
    adim = 8 if '--ornek' in IS else 1
    for i in range(0, 64, adim):
        # ilk anlar sık, sonrası seyrek örneklenir: patlama hızlı, dağılma yavaş okunur
        k = 3 + (A['sure'] - 3) * (i / 63) ** 1.25
        sc.frame_set(int(round(k)))
        sc.render.filepath = os.path.join(ARA, f'_{ad}.exr'); bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(sc.render.filepath, check_existing=False)
        a = np.empty(BOY * BOY * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
        a = a.reshape(BOY, BOY, 4)[::-1]
        tum[i, ..., 0] = a[..., :3].mean(2); tum[i, ..., 1] = a[..., 3]
    np.save(os.path.join(ARA, ad + '.npy'), tum)
    print('[vfx] çizildi', ad, tum[..., 0].max(), tum[..., 1].max(), flush=True)


# ── Alev: üç boyutlu benzetim (torch, ekran kartı) ───────────────────────────────────────────────────────────────────
# Mantaflow'un alev alanı geç karelerde dikey tarak izi bırakıyordu. Burada basınç tayf uzayında tam çözülür: iz yok, 5 saniye sürer.
def alev_benzet(tohum, nk=ALEV_N, T_son=1.0, dt=1 / 220, buoy=58.0, soguma=1.7, vort=0.34, genis=0.74, hiz=3.6, T_yak=0.92):
    """Yerdeki bir çizgi boyunca tutuşan yakıt → (kare, 2, y, x): önden görünen ısı ve örtme. Üst satır yukarısı"""
    import torch
    import torch.nn.functional as F
    dev, H, W, D, h = 'cuda', 256, 208, 80, 1 / 120                  # y, x, z hücre; hücre boyu (m)
    rng = np.random.default_rng(tohum); torch.manual_seed(tohum)
    y, x, z = [a.float() for a in torch.meshgrid(torch.arange(H, device=dev), torch.arange(W, device=dev), torch.arange(D, device=dev), indexing='ij')]
    u = torch.zeros(3, H, W, D, device=dev); T = torch.zeros(1, H, W, D, device=dev)
    ky = torch.fft.fftfreq(H, device=dev)[:, None, None] * 2 * math.pi; kx = torch.fft.fftfreq(W, device=dev)[None, :, None] * 2 * math.pi; kz = torch.fft.rfftfreq(D, device=dev)[None, None, :] * 2 * math.pi
    k2 = ky**2 + kx**2 + kz**2; suz = torch.exp(-(k2.sqrt() / 2.4) ** 8); k2[0, 0, 0] = 1
    base = torch.stack([z * 2 / (D - 1) - 1, x * 2 / (W - 1) - 1, y * 2 / (H - 1) - 1], -1); olc = torch.tensor([2 / (D - 1), 2 / (W - 1), 2 / (H - 1)], device=dev)
    def tasi(q, v, s):
        return F.grid_sample(q[None], (base - torch.stack([v[2], v[1], v[0]], -1) * (s * dt / h) * olc)[None], mode='bilinear', padding_mode='border', align_corners=True)[0]
    def mac(q, v):
        a = tasi(q, v, 1); b = tasi(a, v, -1); r = a + 0.5 * (q - b)
        m = F.max_pool3d(q[None], 3, 1, 1)[0]; nn = -F.max_pool3d(-q[None], 3, 1, 1)[0]
        return torch.minimum(torch.maximum(r, tasi(nn, v, 1)), tasi(m, v, 1))
    def girdapli(u, T, eps):
        U = [torch.fft.rfftn(q) for q in u]; ik = [1j * ky, 1j * kx, 1j * kz]
        w = [torch.fft.irfftn(ik[1] * U[2] - ik[2] * U[1], s=(H, W, D)), torch.fft.irfftn(ik[2] * U[0] - ik[0] * U[2], s=(H, W, D)), torch.fft.irfftn(ik[0] * U[1] - ik[1] * U[0], s=(H, W, D))]
        wm = torch.sqrt(w[0] ** 2 + w[1] ** 2 + w[2] ** 2 + 1e-9); G = torch.fft.rfftn(wm) * suz; g = [torch.fft.irfftn(ik[i] * G, s=(H, W, D)) for i in range(3)]; gm = torch.sqrt(g[0] ** 2 + g[1] ** 2 + g[2] ** 2) + 1e-4; g = [q / gm for q in g]
        f = eps * dt / h * 0.12
        return u + f * torch.stack([g[1] * w[2] - g[2] * w[1], g[2] * w[0] - g[0] * w[2], g[0] * w[1] - g[1] * w[0]])
    def bas(u, T):
        U = [torch.fft.rfftn(q) for q in u]; ik = [1j * ky, 1j * kx, 1j * kz]
        dv = ik[0] * U[0] + ik[1] * U[1] + ik[2] * U[2] - torch.fft.rfftn((T[0] > 0.8).float() * 0.008)
        P = dv / -k2; P[0, 0, 0] = 0
        return torch.stack([torch.fft.irfftn((U[i] - ik[i] * P) * suz, s=(H, W, D)) for i in range(3)])
    # kaynak: çizgi boyunca, yeri ve gücü gürültüyle gezen tek şerit (ayrı bacalar mantar başı yapar)
    ZN = 24; ag = torch.tensor(rng.random((1, 2, ZN, W // 13 + 3)), dtype=torch.float32, device=dev)
    ag = F.interpolate(ag, size=(ZN * 12, W), mode='bicubic', align_corners=True)[0]
    X = torch.arange(W, device=dev).float(); zarf = torch.exp(-((X - W / 2 + rng.uniform(-8, 8)) / (W * genis * 0.5)) ** 4)
    tepe = 0.55 + 0.45 * torch.exp(-((X - W / 2 - rng.uniform(-22, 22)) / 34) ** 2)
    adim = int(T_son / dt); kare = []; al = [int(round((i + 1.6) / (nk + 0.8) * adim)) for i in range(nk)]
    def gurultu(o): return F.interpolate(torch.randn(1, 3, H // o, W // o, D // o, device=dev), size=(H, W, D), mode='trilinear')[0]
    g1, g2 = gurultu(16), gurultu(16)
    u[0] += 2.2 * torch.exp(-((z - D / 2) / 16) ** 2) * torch.exp(-((x - W / 2) / 85) ** 4) * torch.exp(-y / 110); u += g1 * 0.35 * torch.exp(-((z - D / 2) / 22) ** 2)
    u = bas(u, T)
    for s in range(adim + 1):
        t = s * dt
        e = min(1, t / 0.05) * (1 - min(1, max(0, (t - 0.16) / (T_yak - 0.16))) ** 1.4)
        if e > 0.01:
            i = min(ZN * 12 - 1, int(t / T_son * ZN * 12 * 0.8)); g = ((ag[0, i] - 0.34) * 2.4).clamp(0, 1) * zarf * tepe * e; oz = (ag[1, i] - 0.5) * 34
            g3 = g[None, :, None]; r = 3.0 + 7.5 * g3
            m = torch.exp(-((z - D / 2 - oz[None, :, None]) / r) ** 2 - ((y - 7) / (2.5 + 5 * g3)) ** 2) * (g3 > 0.03)
            T[0] = torch.maximum(T[0], m * (0.62 + 0.45 * g3)); u[0] += m * (hiz * g3 + 0.8 - u[0]) * 0.3
        if s in al: kare.append(alev_ciz(T[0]))
        a = math.sin(t * 9) * 0.5 + 0.5
        u[0] += buoy * dt * T[0].clamp(0, 1.1); u += (g1 * a + g2 * (1 - a)) * dt * 14.0 * T.clamp(0, 1)
        u = girdapli(u, T, vort); u = bas(u, T)
        u[0, :4] = u[0, :4].clamp(min=0); u[:, -16:] *= 0.85; u *= 0.998
        v = u.clone(); u = mac(u, v); T = mac(T, v).clamp(0, 1.3)
        T = (T - dt * (soguma * T ** 3 + 0.55 * T + 0.12)).clamp(min=0); T[:, -12:] *= 0.8
    return torch.stack(kare)


def alev_ciz(T):
    """Önden arkaya toplam: yüzeyin ısısı; ince yer saydam kalır, arkasındaki dil görünür"""
    import torch
    import torch.nn.functional as F
    T = F.avg_pool3d(T[None, None], 3, 1, 1)[0, 0] * 0.5 + T * 0.5
    a = 1 - torch.exp(-((T - 0.10).clamp(min=0) / 0.5) ** 1.5 * 0.17)
    tr = torch.cumprod(torch.cat([torch.ones_like(a[..., :1]), 1 - a], -1), -1)[..., :-1]
    return torch.stack([(tr * a * T.clamp(0, 1.1)).sum(-1), (tr * a).sum(-1)]).flip(1)


def alev():
    from scipy.ndimage import gaussian_filter1d
    R = []
    for s in (3, 15):
        k = alev_benzet(s).cpu().numpy()[:, 0]
        k = k / 0.80
        # dip düz çizgi kalmasın: her sütun ayrı yükseklikten başlar, alevin dibi zaten saydamdır
        rng = np.random.default_rng(s + 100); W = k.shape[2]; dip = gaussian_filter1d(rng.normal(size=W * 3), 5)[W:2 * W]; dip = 10 + 9 * dip / np.abs(dip).max() + 3 * rng.random(W)
        Y = np.arange(k.shape[1])[::-1, None]
        t = np.clip((Y - 3) / dip[None, :], 0, 1); k = k * (t * t * (3 - 2 * t))[None]
        R.append(k); print('[vfx] alev', s, k.shape, round(float(k.max()), 2))
    np.save(os.path.join(ARA, 'alev.npy'), np.stack(R).astype(np.float32))


def fiskiye(tohum=5, B=512, n=26000):
    """Yerden savrulan toprak: ufak taneler, aralarında topaklar ve ince toz; hepsi kendi yolunda yükselip düşer"""
    from scipy.ndimage import gaussian_filter
    rng = np.random.default_rng(tohum); g, en = 9.8, 1.7
    # ayrı püskürme kolları: tek huni değil, boyu ve yönü başka fışkırmalar
    m = 11; kol = rng.integers(0, m, n); ac = rng.uniform(-0.75, 0.75, m); guc = rng.uniform(0.45, 1.0, m) * np.cos(ac * 0.8); guc[0], ac[0] = 1.0, 0.07; guc[1], ac[1] = 0.86, -0.16
    v = 5.0 * guc[kol] * rng.beta(1.6, 1.5, n); a = ac[kol] + rng.normal(0, 0.05 + 0.09 * rng.random(n), n)
    vx, vy, x0, t0 = np.sin(a) * v, np.cos(a) * v, ac[kol] * 0.16 + rng.normal(0, 0.04, n), rng.uniform(0, 0.07, n)
    topak = np.nonzero(rng.random(n) < 0.012)[0]; boy = 1.6 + 5.0 * rng.random(len(topak)) ** 3
    Y, X = np.mgrid[0:B, 0:B]; K = []
    for i in range(FIS_N):
        t = 0.03 + (i / (FIS_N - 1)) ** 1.1 * 0.98; tane, kati = np.zeros((B, B), np.float32), np.zeros((B, B), np.float32)
        for alt in range(6):                                          # kısa pozlama: taneler yolunca uzar
            q = t - 0.020 * alt / 5 - t0; z = (1 - np.exp(-0.9 * q)) / 0.9
            px = (x0 + vx * z) / en * B + B / 2; py = B - 12 - (vy * z - 0.5 * g * q * q) / en * B
            ok = (q > 0) & (py < B - 10) & (py > 2) & (px > 2) & (px < B - 3)
            np.add.at(tane, (py[ok].astype(int), px[ok].astype(int)), 1 / 6)
            for r, j in zip(boy, topak):
                if not ok[j]: continue
                k = int(r + 2); ix, iy = int(px[j]), int(py[j]); y0, y1, x1, x2 = max(0, iy - k), min(B, iy + k + 1), max(0, ix - k), min(B, ix + k + 1)
                kati[y0:y1, x1:x2] = np.maximum(kati[y0:y1, x1:x2], np.clip(r - np.hypot(X[y0:y1, x1:x2] - px[j], Y[y0:y1, x1:x2] - py[j]) + 0.6, 0, 1))
        ince = gaussian_filter(tane, 7 + 12 * t); ince = ince / (ince + 0.030 + 0.05 * t) * (1 - 0.55 * t)
        im = 1 - (1 - np.clip(gaussian_filter(tane, 0.8) * 3.0, 0, 0.85)) * (1 - kati) * (1 - 0.62 * ince)
        K.append(im.reshape(B // 2, 2, B // 2, 2).mean((1, 3)) * min(1, (1.08 - t) / 0.30))
    np.save(os.path.join(ARA, 'fiskiye.npy'), np.stack(K).astype(np.float32)); print('[vfx] fiskiye', len(K))


# ── Eksik ara dosyalar ───────────────────────────────────────────────────────────────────────────────────────────────
def blender():
    yol = os.environ.get('BLENDER') or shutil.which('blender')
    if not yol:                                                   # en yeni sürüm
        yol = max(glob.glob('C:/Program Files/Blender Foundation/Blender */blender.exe'), default=None, key=lambda y: [int(k) if k.isdigit() else 0 for k in y.split('Blender ')[-1].split(os.sep)[0].split('/')[0].split('.')])
    if not yol:
        raise SystemExit('[vfx] Blender bulunamadı: BLENDER ortam değişkenine yolunu yazın')
    return yol


def blenderla(ad):
    """duman ya da toz karelerini Blender'da pişirir; aynı anda tek Blender çalışsın diye logs/blender.kilit alınır"""
    kilit = os.path.join(KOK, 'logs', 'blender.kilit'); os.makedirs(os.path.dirname(kilit), exist_ok=True)
    while True:
        try:
            os.mkdir(kilit); break
        except FileExistsError:
            try:
                if time.time() - os.path.getmtime(kilit) > 1800:
                    os.rmdir(kilit); continue
            except OSError:
                pass
            time.sleep(10)
    try:
        subprocess.run([blender(), '-b', '-P', os.path.abspath(__file__), '--', ad], check=True)
    finally:
        try:
            os.rmdir(kilit)
        except OSError:
            pass


def ara(ad):
    """ARA/ad.npy; yoksa önce pişirir"""
    yol = os.path.join(ARA, ad + '.npy')
    if not os.path.exists(yol):
        print('[vfx]', ad, 'ara dosyası yok, baştan pişiyor', flush=True)
        {'alev': alev, 'fiskiye': fiskiye}.get(ad, lambda: blenderla(ad))()
    return np.load(yol)


# ── Atlas ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def paket():
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    atlas = np.zeros((KARE * SUTUN, KARE * SUTUN, 3), np.float32)
    ic = KARE - 2 * PAY
    kenar = np.minimum(np.arange(ic) + 0.5, ic - np.arange(ic) - 0.5)
    for kanal, ad in ((0, 'duman'), (2, 'toz')):
        t = ara(ad); isik, alfa = t[..., 0], t[..., 1]
        n = np.arange(64) / 63
        # saydamlık × ışık: kıvrımlar okunur ama gölgede kalan duman delik gibi görünmez
        a = np.stack([gaussian_filter(k, 1.2) for k in alfa])
        tas = np.percentile(isik[a > 0.5], 97)
        v = np.clip(a, 0, 1) * 0.30 + np.clip(isik / tas, 0, 1.15) * 0.72
        v = np.where(a > 0.003, v, 0)
        v *= (1 - 0.80 * n ** 2)[:, None, None]     # sonda incelip söner
        # Pencere boyu bütün karelerde tek: büyüme görünür, kare kare oynamaz. Dumanda pencere öbeğin ortasını
        # yumuşakça izler (öbek karenin ortasından taşmasın); tozda yer çizgisi yerinde durur.
        if ad != 'toz':
            Y = np.arange(BOY); ort = np.array([(k.sum(1) * Y).sum() / max(1e-6, k.sum()) for k in v])
            ort = np.polyval(np.polyfit(n, ort, 3), n); kay = np.round((ort[-1] - ort) * 0.7).astype(int)
            v = np.pad(v, ((0, 0), (BOY // 2, BOY // 2), (0, 0))); v = np.stack([np.roll(k, d, 0) for k, d in zip(v, kay)])
        iz = np.argwhere(v.max(0) > 0.035); (y0, x0), (y1, x1) = iz.min(0), iz.max(0) + 1
        boy = max(y1 - y0, x1 - x0) * 1.04; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        kutu = (cx - boy / 2, cy - boy / 2, cx + boy / 2, cy + boy / 2)
        q = np.clip(np.minimum.outer(kenar, kenar) / 7, 0, 1); q = q * q * (3 - 2 * q)
        for i in range(64):
            k = Image.fromarray(v[i].astype(np.float32)).transform((ic * 2, ic * 2), Image.EXTENT, kutu, Image.BICUBIC).resize((ic, ic), Image.BOX)
            k = np.clip((np.asarray(k) - 0.012) / 0.988, 0, 1) * q
            y, x = i // SUTUN * KARE + PAY, i % SUTUN * KARE + PAY
            atlas[y:y + ic, x:x + ic, kanal] = k
        print('[vfx]', ad, 'pencere', [round(float(z)) for z in kutu], 'tepe', [round(float(atlas[(i // 8) * 128:(i // 8 + 1) * 128, (i % 8) * 128:(i % 8 + 1) * 128, kanal].max()), 2) for i in range(0, 64, 9)])
    # G: iki alev + toprak fıskiyesi. Yanda ve üstte yumuşak kenar; dip yer çizgisidir, kesilmez
    al, fis = ara('alev'), ara('fiskiye')
    m = np.clip(kenar / 9, 0, 1); m = m * m * (3 - 2 * m); ust = np.where(np.arange(ic) < ic / 2, m, 1)
    for i, k in enumerate([*al[0], *al[1], *fis]):
        k = np.asarray(Image.fromarray(k.astype(np.float32)).resize((ic, ic), Image.LANCZOS)); y, x = i // SUTUN * KARE + PAY, i % SUTUN * KARE + PAY
        atlas[y:y + ic, x:x + ic, 1] = np.clip((k - 0.008) / 0.992, 0, 1) ** (0.7 if i < 2 * ALEV_N else 1) * np.outer(ust, m)      # sönük alev de 8 bite sığsın
    sev = 2                                                      # 128 düzey: gözle ayrılmaz, kayıpsız dosyayı küçültür
    q = np.clip(np.round(atlas * 255 / sev) * sev, 0, 255).astype(np.uint8)
    hedef = os.path.join(CIKTI, 'vfx_atlas.webp')
    Image.fromarray(q).save(hedef, lossless=True, quality=100, method=6)
    print('[vfx] atlas kayıpsız', os.path.getsize(hedef) // 1024, 'KB')
    np.save(os.path.join(ARA, 'atlas.npy'), atlas)


if __name__ == '__main__':
    os.makedirs(ARA, exist_ok=True)
    if 'catlak' in IS:
        catlak()
    if 'alev' in IS:
        alev()
    if 'fiskiye' in IS:
        fiskiye()
    if 'paket' in IS:
        paket()
    for ad in AYAR:
        if ad in IS:
            if '--ciz' not in IS:
                benzet(ad)
            ciz(ad)
