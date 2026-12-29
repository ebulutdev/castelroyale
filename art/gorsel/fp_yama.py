"""Komutan gözünde yapıların altındaki toprak, taş döşeme ve patika: kuşbakışındaki modelin tam tepeden, ışıksız çizimi.
Çıktı: client/assets/fp/yama.webp (renk + saydamlık), yama_n.webp (kabartma: x, z normali; yarı boy), yama.json {boyX, boyY, f: {ad: [x, y, en, yarı boy m]}} (px; resmin ortası = yapının ortası, yukarı = ekranda yukarı)
Koşturma: blender -b --factory-startup -P art/gorsel/fp_yama.py -- [cikti=<klasör>] [adlar=y_y1a,yer_kamp_3: deneme, yalnız bunlar] [ornek=64] [kucult=2: normal dokunun küçültmesi]"""
import os, sys, math, json
_B = os.path.dirname(os.path.abspath(__file__)); _KOK = os.path.dirname(os.path.dirname(_B)); sys.path[:0] = [_B]
AR = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:] if '=' in x)
import bpy
import numpy as np
import OpenImageIO as oiio
import orgu as Q, kale, cevre as CV, kaya_kitapligi as kurt_ini, yer as ZM, pisir, onizle

CIKTI = AR.get('cikti') or os.path.join(_KOK, 'client', 'assets', 'fp'); BOYX, BOYY = 2048, 4096          # atlas dolduğu kadar kısalır (256'lık basamak)
YON, KURT_YON = 90.0, 135.0
# ad → (yarı boy m, px/m)
LISTE = {**{f'yer_kamp_{i}': (1.80, 126) for i in range(1, 6)}, **{f'y_y{i}{c}': (1.05, 160) for i in range(1, 6) for c in 'abc'}, **{k: (1.05, 160) for k in ('y_a', 'y_b', 'y_c', 'y_tas', 'y_tas2', 'y_kurt', 'y_kurt2')}, 'y_d': (1.25, 134), 'y_iz': (.62, 200), **{f'yer_tower_{i}': (2.55, 118) for i in range(1, 6)}, **{f'yer_{k}': (1.15, 145) for k in ('def_archer', 'def_fire', 'def_double', 'def_catapult')}, 'yer_den': (2.55, 98), 'yer_den_ruined': (2.55, 98)}


def oku(yol):
    i = oiio.ImageInput.open(yol); q = i.spec(); a = np.asarray(i.read_image(oiio.FLOAT)).reshape(q.height, q.width, q.nchannels)[..., :4].copy(); i.close(); return a


def yay(mats, normal):
    """Işıksız çizim: renk (ortam gölgesiyle) ya da normal ışımaya bağlanır, saydamlık korunur. Geri alma işlevi döner"""
    geri = []
    for m in mats:
        nt = m.node_tree; bs = next((n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled'), None); cik = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial')
        if not bs: continue
        N, L = nt.nodes.new, nt.links.new; e, sy, kar = N('ShaderNodeEmission'), N('ShaderNodeBsdfTransparent'), N('ShaderNodeMixShader'); ek = [e, sy, kar]; al = bs.inputs['Alpha']; g = bs.inputs['Normal' if normal else 'Base Color']
        if normal:
            q = N('ShaderNodeVectorMath'); q.operation = 'MULTIPLY_ADD'; q.inputs[1].default_value = q.inputs[2].default_value = (.5, .5, .5); ek.append(q); L(q.outputs[0], e.inputs[0])
            if g.is_linked: L(g.links[0].from_socket, q.inputs[0])
            else: w = N('ShaderNodeNewGeometry'); ek.append(w); L(w.outputs['Normal'], q.inputs[0])
        else:
            q = N('ShaderNodeAmbientOcclusion'); q.samples = 12; q.inputs['Distance'].default_value = .10; q.only_local = m.name.startswith('KI_yoltas');          # yarı saydam toprağın altında kalan taş kararmasın
            ek.append(q); w = N('ShaderNodeMapRange'); w.inputs['To Min'].default_value = .30; ek.append(w); L(q.outputs['AO'], w.inputs['Value']); L(w.outputs[0], e.inputs[1])
            if g.is_linked: L(g.links[0].from_socket, e.inputs[0])
            else: e.inputs[0].default_value = tuple(g.default_value)
        if al.is_linked: L(al.links[0].from_socket, kar.inputs[0])
        else: kar.inputs[0].default_value = al.default_value
        L(sy.outputs[0], kar.inputs[1]); L(e.outputs[0], kar.inputs[2]); L(kar.outputs[0], cik.inputs['Surface']); geri.append((nt, bs, cik, ek))
    def al_():
        for nt, bs, cik, ek in geri:
            nt.links.new(bs.outputs[0], cik.inputs['Surface'])
            for n in ek: nt.nodes.remove(n)
    return al_


def ciz(ad):
    yari, k = LISTE[ad]; kol = bpy.data.collections.new(ad); bpy.context.scene.collection.children.link(kol); m = ad[4:]
    if ad.startswith('y_'): CV.kur(ad, kol)
    elif m.startswith(('kamp', 'tower')): ZM.kur(m.replace('kamp', 'kamp_yer'), kol, don=YON)
    elif m.startswith('den'): kurt_ini.kur({'den': 'k_in', 'den_ruined': 'k_in_yikik'}[m], kol, don=KURT_YON, zemin=True)
    else: kale.kur(m, kol, 'mavi', don=YON, zemin=True, govde=False)
    for o in list(kol.all_objects):                       # ot ekranda üç boyutlu biter; yere yapışık resmi olmaz
        if any(s.material and s.material.name.startswith(('KI_ot', 'KI_yaprak', 'KI_bez', 'KI_yun')) for s in o.material_slots): bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene; n = int(round(yari * 2 * k)); sc.render.resolution_x = sc.render.resolution_y = n; sc.render.resolution_percentage = 100; cam = sc.camera; cam.data.type = 'ORTHO'; cam.data.ortho_scale = yari * 2; cam.location = (0, 0, 6); cam.rotation_euler = (0, 0, math.radians(135))          # ekranda sağ = oyunun sahne x'i
    mats = {q.material for o in kol.all_objects for q in o.material_slots if q.material}; yol = os.path.join(CIKTI, '_yama.exr'); G = []
    for nr in (False, True):
        geri = yay(mats, nr); sc.render.filepath = yol; bpy.ops.render.render(write_still=True); geri(); G.append(oku(yol)); os.remove(yol)
    A = np.clip(G[0][..., 3], 0, 1); C = G[0][..., :3] / np.maximum(A, .02)[..., None]; N = G[1][..., :3] / np.maximum(G[1][..., 3:], .02) * 2 - 1
    c, s = math.cos(math.radians(135)), math.sin(math.radians(135)); X, Y = np.array([c, s, 0]), np.array([-s, c, 0]); N = np.stack([N @ X, N @ -Y, N[..., 2]], -1); l = np.linalg.norm(N, axis=-1, keepdims=True); N = np.where(l > .2, N / np.maximum(l, 1e-6), (0, 0, 1)); N = N * [1, 1, 1] * A[..., None] + (1 - A[..., None]) * [0, 0, 1]
    for o in list(kol.all_objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(kol); Q._kurulu.clear(); return np.clip(C, 0, 1), A, N


onizle.motor(256, 256, 48); sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
k_ = bpy.data.objects.new('k', bpy.data.cameras.new('k')); sc.collection.objects.link(k_); sc.camera = k_; sc.render.film_transparent = True; 
sc.world = None; f = sc.render.image_settings; f.file_format = 'OPEN_EXR'; f.color_mode = 'RGBA'; f.color_depth = '32'; sc.cycles.use_denoising = False; sc.cycles.samples = int(AR.get('ornek', 64))
if AR.get('adlar'): LISTE = {k: LISTE[k] for k in AR['adlar'].split(',')}
R = {ad: ciz(ad) for ad in LISTE}; sira = sorted(R, key=lambda a: -R[a][1].shape[0]); W, NN, F = np.zeros((BOYY, BOYX, 4), np.float32), np.zeros((BOYY, BOYX, 3), np.float32) + (.5, .5, 1), {}; x = y = raf = 0
for ad in sira:
    C, A, N = R[ad]; n = len(A)
    if x + n > BOYX: x, y, raf = 0, y + raf + 4, 0
    if y + n > BOYY: raise SystemExit(f'yama atlası doldu: {ad}')
    # saydam yerlerin rengi komşusundan: kenarda koyu çizgi olmasın
    D = C.copy(); M = (A > .12).astype(np.float32); top_, say = D * M[..., None], M.copy()
    for a in (1, 2, 4, 8, 16, 32):
        t, q = top_.copy(), say.copy()
        for dx, dy in ((a, 0), (-a, 0), (0, a), (0, -a)): t += np.roll(top_, (dy, dx), (0, 1)); q += np.roll(say, (dy, dx), (0, 1))
        bos = say == 0; top_[bos], say[bos] = t[bos], q[bos]
    D = np.where(M[..., None] > 0, D, top_ / np.maximum(say, 1e-6)[..., None]); W[y:y + n, x:x + n, :3] = D; W[y:y + n, x:x + n, 3] = A; NN[y:y + n, x:x + n] = N * .5 + .5; F[ad] = [x, y, n, round(LISTE[ad][0], 3)]; x += n + 4; raf = max(raf, n)
dolu = y + raf; BOYY = min(BOYY, math.ceil(dolu / 256) * 256); W, NN = W[:BOYY], NN[:BOYY]; KB = int(AR.get('kucult', 2)); NN = NN.reshape(BOYY // KB, KB, BOYX // KB, KB, 3).mean((1, 3)); NN = NN * 2 - 1; NN = NN / np.maximum(np.linalg.norm(NN, axis=-1, keepdims=True), 1e-6) * .5 + .5
srgb = np.where(W[..., :3] <= .0031308, W[..., :3] * 12.92, 1.055 * np.power(np.maximum(W[..., :3], 1e-6), 1 / 2.4) - .055)
sys.path.insert(0, os.path.dirname(_B))


def yazdir(a, yol, kalite):
    """Üstten alta satırlar → webp (alfa korunur)"""
    s = oiio.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oiio.UINT8); s.attribute('compression', f'webp:{kalite}'); s.attribute('oiio:UnassociatedAlpha', 1); o = oiio.ImageOutput.create(yol); o.open(yol, s); o.write_image((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); o.close()


yazdir(np.concatenate([srgb, W[..., 3:]], -1).astype(np.float32), os.path.join(CIKTI, 'yama.webp'), 86); yazdir(NN, os.path.join(CIKTI, 'yama_n.webp'), 88)
json.dump({'boyX': BOYX, 'boyY': BOYY, 'f': F}, open(os.path.join(CIKTI, 'yama.json'), 'w'), separators=(',', ':')); print('[yama]', len(F), 'parça', (BOYX, BOYY), 'dolan satır', dolu, 'doluluk %%%.0f' % (sum(f[2] ** 2 for f in F.values()) / BOYX / BOYY * 100), {k: os.path.getsize(os.path.join(CIKTI, k)) // 1024 for k in ('yama.webp', 'yama_n.webp')})
