# Açılış filmi v5 — oyuncuları sahneye alır, oyunun kendi hareketlerini (art/gorsel klipleri) kemik anahtarlarına çevirir; sancak ve atılan nesneler.
import bpy, math, os, sys
import numpy as np
from mathutils import Matrix, Quaternion
BURA = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.abspath(os.path.join(BURA, '..', '..', '..')); GEC = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5')
_p = os.path.join(KOK, 'art', 'gorsel'); sys.path.insert(0, _p)
import klip_at as KA, klipler as KP, binek as BN, asker as K, at as AT, hareket as HR  # noqa: E402
sys.path.remove(_p)
for _m in ('malzeme', 'asker'): sys.modules.pop(_m, None)          # art/trailer/krallik'taki adaşları sahne5 yüklesin
_m4, don, v3 = K._m4, K.don, K.v3
YER = {**{k: K.EK[k][1] for k in K.AD}, 'pel2': (0, -.36, 1.10), 'dizgin': BN.EL0, **{k: AT.EKLEM[k][1] for k in AT.AAD}}
TB = np.stack([_m4(None, YER[k]) for k in BN.KEMIK]); TBi = np.stack([_m4(None, -np.asarray(YER[k])) for k in BN.KEMIK])
_kit = {}; KIR = {'kahraman': (-.10, .14, .28, False), 'kahraman_o': (.60, .26, .28), 'atli_mavi': (.80, .35, .25), 'atli_kirmizi': (.80, .35, .25)}          # çamur yüksekliği, toz, solma[, atın bacağı koyulaşsın mı: kahramanın rengi modelden (bacak.py)]


def zemine(x, y, z, yaw, egim=0.0, yat=0.0): return _m4(don(0, 0, yaw) @ don(egim, yat, 0), (x, y, z))          # yaw: derece, 0 = +y'ye bakar


class Oyuncu:
    """Kitaplıktan bir oyuncu. canlandir(kareler, f): f(kare) → (dünya matrisi, at pozu | None, asker pozu)"""
    def __init__(s, ad, isim, kol='oyuncu'):
        import sahne5 as Z
        if ad not in _kit:
            with bpy.data.libraries.load(os.path.join(GEC, 'kisi', ad + '.blend'), link=False) as (a, b): b.objects = list(a.objects)
            _kit[ad] = [o for o in b.objects if o.type == 'MESH'][0], [o for o in b.objects if o.type == 'ARMATURE'][0]; kirlet(_kit[ad][0].data, *KIR.get(ad, KIR.get(ad[:-2], (.45, .35, .25))))
        me, ar = _kit[ad]; s.o, s.a = me.copy(), ar.copy(); s.a.data = ar.data; s.o.name, s.a.name = isim, isim + '_isk'; s.ad = ad
        for q in (s.o, s.a): Z.coll(kol).objects.link(q)
        s.o.modifiers['iskelet'].object = s.a; s.a.hide_render = True; s.M = {}

    def S(s, f, w, ap, bp):
        S = BN.matrisler(ap, bp) if ap is not None else s._yaya(bp); A = np.stack([w @ S[k] for k in BN.KEMIK]); s.M[f] = dict(zip(BN.KEMIK, A)); return A

    @staticmethod
    def _yaya(bp):
        Q = K.coz(bp); S = {k: Q[k] @ _m4(None, -K.EK[k][1]) for k in K.AD}; c = v3(0, -.36, 1.10); S['pel2'] = S['cape'] @ _m4(None, c) @ _m4(don(*bp.get('pel2', (0, 0, 0)))) @ _m4(None, -c)
        for k in BN.KEMIK: S.setdefault(k, np.eye(4))
        return S

    def canlandir(s, kareler, f):
        kareler = list(kareler); B = np.empty((len(kareler), len(BN.KEMIK), 7)); on = None
        for i, k in enumerate(kareler):
            A = TBi @ s.S(k, *f(k)) @ TB; q = np.array([Matrix(m[:3, :3].tolist()).to_quaternion()[:] for m in A])
            if on is not None: q *= np.where((q * on).sum(1) < 0, -1, 1)[:, None]
            on = q; B[i, :, :3], B[i, :, 3:] = A[:, :3, 3], q
        kaydet(s.a, kareler, [(f'pose.bones["{k}"].location', B[:, j, :3]) for j, k in enumerate(BN.KEMIK)] + [(f'pose.bones["{k}"].rotation_quaternion', B[:, j, 3:]) for j, k in enumerate(BN.KEMIK)]); return s

    def nokta(s, f, kemik, p): return (s.M[f][kemik] @ np.r_[p, 1])[:3]


def kaydet(ob, kareler, yollar, tur='OBJECT'):
    """Doğrusal anahtar kareler: yollar = [(özellik yolu, kare×bileşen)]"""
    ob.animation_data_create(); a = bpy.data.actions.new(ob.name + '_h'); sl = a.slots.new(id_type=tur, name=ob.name); st = a.layers.new('L').strips.new(type='KEYFRAME'); cb = st.channelbag(sl, ensure=True); n = len(kareler); X = np.asarray(kareler, np.float32)
    for yol, V in yollar:
        V = np.asarray(V, float); V = V[:, None] if V.ndim == 1 else V; tek = V.shape[1] == 1
        for i in range(V.shape[1]):
            fc = cb.fcurves.new(yol, index=0 if tek else i); fc.keyframe_points.add(n); fc.keyframe_points.foreach_set('co', np.c_[X, V[:, i]].astype(np.float32).ravel())
            for p in fc.keyframe_points: p.interpolation = 'LINEAR'
            fc.update()
    ob.animation_data.action = a; ob.animation_data.action_slot = sl


# ================================================================ kir, çiy, savrulan parçalar
def kirlet(me, camur=.55, toz=.35, solma=.25, koyu=True):
    """Oyuncu malzemelerine etekten yukarı seyrelen çamur, genel toz ve kumaşta solma ekler; dinlenme duruşundaki yere göre (yerinde durur)"""
    import sahne5 as Z
    if 'dnl' not in me.attributes: q = np.empty(len(me.vertices) * 3, np.float32); me.attributes['position'].data.foreach_get('vector', q); me.attributes.new('dnl', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', q)
    for m in me.materials:
        if m is None or m.get('kirli') or not m.node_tree: continue
        m['kirli'] = 1; n = Z.ML.N('', m.node_tree); p = n.attr('dnl', 'Vector'); z = n.sep(p)[2]; g1, g2, g3 = n.noise(p, 3.1, 6, .68), n.noise(p, 17., 6, .72), n.noise(p, 1.1, 3, .6); kum = '_yun' in m.name or '_boya' in m.name; at_ = '_kil' in m.name; mat = '_celik' in m.name or '_pirinc' in m.name or '_zincir' in m.name
        yuk = n.math('ADD', z, n.math('MULTIPLY_ADD', g1, -1.1, .55)); k1 = n.math('MULTIPLY', n.rng(yuk, camur + .30, camur - .35), n.rng(n.math('ADD', g2, n.math('MULTIPLY', n.rng(yuk, camur + .2, .05), .45)), .46, .62)); siz = n.math('MULTIPLY', n.rng(g2, .64, .70), n.rng(z, 2.3, .5, .05, .8)); k = n.math('MAXIMUM', k1, siz); tz = n.math('MULTIPLY', n.rng(g1, .30, .75), toz * (.55 if mat else 1.))
        for b in [x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED']:
            def al(ad, f):
                s = b.inputs[ad]; e = s.links[0].from_socket if s.links else (tuple(s.default_value)[:3] if hasattr(s.default_value, '__len__') else s.default_value); n.set(s, f(e))
            def renk(e):
                c = n.n('ShaderNodeHueSaturation'); n.set(c.inputs['Color'], e); c.inputs['Saturation'].default_value = 1 - (solma if kum else .1); n.set(c.inputs['Value'], n.mixf(g3, .62, 1.08) if kum else 1.0); cc = c.outputs[0]; cc = n.mix(n.rng(n.math('ADD', z, n.math('MULTIPLY_ADD', g1, .30, -.15)), .78, .42), n.mix(1., cc, n.mix(g1, (.42, .40, .38), (.80, .76, .72)), 'MULTIPLY'), (.012, .009, .008)) if at_ and koyu else n.mix(1., cc, n.mix(g1, (.62, .60, .57), (.95, .92, .88)), 'MULTIPLY') if at_ else cc; return n.mix(k, n.mix(tz, cc, (.150, .112, .076)), n.mix(g2, (.055, .036, .022), (.150, .102, .062)))
            al('Base Color', renk); al('Roughness', lambda e: n.mixf(k, n.mixf(tz, e, .62), .86)); al('Metallic', lambda e: n.math('MULTIPLY', e, n.math('SUBTRACT', 1., n.math('MAXIMUM', k, n.math('MULTIPLY', tz, .6)))))
            for w in ('Coat Weight', 'Sheen Weight'): s = b.inputs[w]; al(w, lambda e: n.math('MULTIPLY', e, n.math('SUBTRACT', 1., k)))


def ciy(oy, kemikler, kutu, adet=5200, boy=(.0007, .0026), tohum=4):
    """Zırh üstünde çiy damlaları: rastgele yüzey noktalarına yassı su damlaları; oyuncunun iskeletine bağlı tek ağ. kutu: dinlenme duruşunda (x0, x1, y0, y1, z0, z1)"""
    import sahne5 as Z
    me = oy.o.data; nv = len(me.vertices); P = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); Nr = np.empty(nv * 3, np.float32); me.vertex_normals.foreach_get('vector', Nr); Nr = Nr.reshape(-1, 3); L = np.empty(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', L); mi = np.empty(len(me.polygons), int); me.polygons.foreach_get('material_index', mi); ls = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_start', ls)
    metal = np.array([('_celik' in m.name or '_pirinc' in m.name) for m in me.materials]); vm = np.zeros(nv, bool); vm[L[ls[metal[mi]]]] = True; k = vm & (P[:, 0] > kutu[0]) & (P[:, 0] < kutu[1]) & (P[:, 1] > kutu[2]) & (P[:, 1] < kutu[3]) & (P[:, 2] > kutu[4]) & (P[:, 2] < kutu[5]) & (Nr[:, 2] > -.35); ad = {g.index: g.name for g in oy.o.vertex_groups}; r = np.random.default_rng(tohum); s = r.permutation(np.nonzero(k)[0]); al, gr, son = [], [], {}
    for i in s:
        h = tuple((P[i] / .0042).astype(int)); q = max(me.vertices[int(i)].groups, key=lambda g: g.weight, default=None)
        if q is None or ad[q.group] not in kemikler or son.get(h, 0): continue
        son[h] = 1; al.append(i); gr.append([(ad[g.group], g.weight) for g in me.vertices[int(i)].groups if g.weight > .02])
        if len(al) >= adet: break
    n = len(al); P, Nr = P[al], Nr[al]; t1 = np.cross(Nr, [.3, .5, .8]); t1 /= np.linalg.norm(t1, axis=1)[:, None]; t2 = np.cross(Nr, t1); a = np.arange(8) * math.tau / 8; hal = [(1.0, -.10), (.96, .22), (.62, .56), (0, .72)]; B = boy[0] + (boy[1] - boy[0]) * r.random(n) ** 3.2; V = []
    for ra, yu in hal[:3]: V.append(P[:, None] + B[:, None, None] * (ra * (np.cos(a)[None, :, None] * t1[:, None] * 1.0 + np.sin(a)[None, :, None] * t2[:, None]) + yu * Nr[:, None]))
    V = np.concatenate(V + [P[:, None] + B[:, None, None] * hal[3][1] * Nr[:, None]], 1); i8 = np.arange(8); j8 = (i8 + 1) % 8; F1 = np.concatenate([np.stack([i8 + 8 * q, j8 + 8 * q, j8 + 8 * q + 8, i8 + 8 * q + 8], -1) for q in (0, 1)] + [np.stack([i8 + 16, j8 + 16, np.full(8, 24), np.full(8, 24)], -1)]); m = Z.ML.N('o_ciy'); m.surf((.95, .96, .97), .02, 0., None, snow=0., spec=.8); [setattr(b.inputs['Transmission Weight'], 'default_value', .88) or setattr(b.inputs['IOR'], 'default_value', 1.33) for b in m.t.nodes if b.type == 'BSDF_PRINCIPLED']
    F = (F1[None] + np.arange(n)[:, None, None] * 25).reshape(-1, 4); d = bpy.data.meshes.new('ciy'); d.from_pydata(V.reshape(-1, 3).tolist(), [], [[int(x) for x in dict.fromkeys(f)] for f in F]); d.materials.append(m.m); d.shade_smooth(); o = bpy.data.objects.new('ciy', d); Z.coll('oyuncu').objects.link(o); W = {}
    for i, q in enumerate(gr):
        for g, w in q: W.setdefault(g, []).append((i, w))
    for g, q in W.items():
        v = o.vertex_groups.new(name=g)
        for i, w in q: v.add(list(range(i * 25, i * 25 + 25)), w, 'REPLACE')
    mo = o.modifiers.new('iskelet', 'ARMATURE'); mo.object = oy.a; print('[ciy]', n, {g: len(q) for g, q in W.items()}, flush=True); return o


def savrulan(ad, kareler, t_, T0, P0, V0, omur, boy, mal, yer=None, uzat=0., surt=.4, yerc=9.81, tohum=1):
    """Savrulan parçalar tek ağda: her kare konumu mutlak şekil anahtarı. uzat > 0: hıza doğru uzayan kıvılcım (sn). t_(kare) → saniye"""
    import sahne5 as Z
    n = len(P0); r = np.random.default_rng(tohum); ks = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float); Y = np.array([(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]); sek = r.uniform(.55, 1.35, (n, 6, 1)); eks = r.normal(0, 1, (n, 3)); eks /= np.linalg.norm(eks, axis=1)[:, None]; hiz = r.uniform(-14, 14, n); K_ = []
    for f in kareler:
        t = t_(f) - T0; a = np.clip(t, 0, None); g = (1 - np.exp(-surt * a)) / max(surt, 1e-6); P = P0 + V0 * g[:, None] + np.array([0, 0, -.5 * yerc]) * (a ** 2)[:, None]; V = V0 * np.exp(-surt * a)[:, None] + np.array([0, 0, -yerc]) * a[:, None]; acik = (t > 0) & (t < omur); b = boy * acik * (np.clip((omur - t) / (omur * .4), 0, 1) ** .5 if uzat else 1.)
        if yer is not None: z = yer(P[:, 0], P[:, 1]); alt = P[:, 2] < z; P[:, 2] = np.maximum(P[:, 2], z); b = np.where(alt & (t > .02), b * .8, b)
        if uzat:
            v = np.linalg.norm(V, axis=1)[:, None] + 1e-6; u = V / v; w = np.cross(u, [.2, .3, .9]); w /= np.linalg.norm(w, axis=1)[:, None]; q = np.cross(u, w); L = np.minimum(v[:, 0] * uzat, a * v[:, 0] + .004) * acik; X = P[:, None] + ks[None, :, :1] * w[:, None] * b[:, None, None] + ks[None, :, 1:2] * q[:, None] * b[:, None, None] + (ks[None, :, 2:] - .8) * .5 * u[:, None] * L[:, None, None]
        else:
            c, s = np.cos(hiz * a)[:, None, None], np.sin(hiz * a)[:, None, None]; k = ks[None] * sek; e = eks[:, None]; X = P[:, None] + b[:, None, None] * (k * c + np.cross(e, k) * s + e * (k * e).sum(-1, keepdims=True) * (1 - c))
        K_.append(X.reshape(-1, 3))
    F = (Y[None] + np.arange(n)[:, None, None] * 6).reshape(-1, 3); d = bpy.data.meshes.new(ad); d.from_pydata(K_[0].tolist(), [], F.tolist()); d.materials.append(mal); o = bpy.data.objects.new(ad, d); Z.coll('oyuncu').objects.link(o)
    for i, q in enumerate([K_[0]] + K_): s = o.shape_key_add(name=f'k{i}', from_mix=False); s.data.foreach_set('co', q.astype(np.float32).ravel())
    sk = d.shape_keys; sk.use_relative = False; fr = np.array([b.frame for b in sk.key_blocks]); kaydet(sk, list(kareler), [('eval_time', fr[1:])], 'KEY'); return o


# ================================================================ sancak
def el_mat():
    m, f = K.EL_M, K.EL_G; a = K.birim(K.EL_A - f * (K.EL_G @ K.EL_A)); R = np.stack([a, m, -f], 1); R[:, 1] *= np.sign(np.linalg.det(R)); return _m4(R, K.EK['esyaR'][1])          # asker._el_mat('R')


EM = el_mat()
def mizrak(oy, f, z): return (oy.M[f]['esyaR'] @ EM @ np.array([0, 0, z, 1.]))[:3]          # mızrak üstündeki nokta: z = −2.38 uç, .78 dip


def arma_resmi():
    """Sancak yüzü: takım mavisi, altın bordür ve kule arması (asker.kule), dokuma ve yıpranma; RGB + A (altın payı)"""
    yol = os.path.join(GEC, 'sancak.png')
    if os.path.exists(yol): return yol
    n, m = 2048, 1228; u, v = np.meshgrid((np.arange(n) + .5) / n * 1.75, (np.arange(m) + .5) / m * 1.05); r = np.random.default_rng(2); T = np.array(K.TAKIM['mavi']) * [1.05, 1.15, 1.35]; C = np.repeat(np.repeat(T[None, None], m, 0), n, 1)
    al, ko = K.ornekle(lambda a, b: K.kule(a - .66, b - .535, 3.7)[0], u, v, e=.0006), K.ornekle(lambda a, b: K.kule(a - .66, b - .535, 3.7)[1], u, v, e=.0006); ke = np.minimum(np.minimum(v, 1.05 - v), u); bor = np.clip(.5 + np.minimum(ke - .035, .062 - ke) / .0014, 0, 1); ince = np.clip(.5 + np.minimum(ke - .076, .083 - ke) / .0014, 0, 1); g = np.maximum(np.maximum(al, bor), ince)
    C = C * (1 - .7 * ko)[..., None]; C = C * (1 - g)[..., None] + np.array([.56, .33, .075]) * g[..., None]; C *= (1 + .05 * r.normal(size=(m, n)))[..., None]; im = bpy.data.images.new('sancak', n, m, alpha=True, float_buffer=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(np.concatenate([np.clip(C, 0, 1), g[..., None]], -1).astype(np.float32).ravel()); im.filepath_raw = yol.replace('.png', '.exr'); im.file_format = 'OPEN_EXR'; im.save(); return im.filepath_raw


def sancak(kareler, taban, benzetim='sakin', bas=0, hiz=None, ad='sancak', olcek=1.0, dongu=None):
    """taban(kare) → (üst bağ noktası, alt bağ noktası, rüzgâr yönü). hiz(kare) → benzetimde kaçıncı kare (ondalıklı olabilir)"""
    import sahne5 as Z
    z = np.load(os.path.join(GEC, f'bez_{benzetim}.npz')); P, F, UV = z['P'], z['F'], z['UV']; me = Z.ML.to_mesh(ad, P[0], F, np.zeros(len(F)), [sancak_mal()], uv=UV, smooth=True, sharp=0); o = bpy.data.objects.new(ad, me); Z.coll('oyuncu').objects.link(o); K_ = []
    def bez(g): g = np.clip(g, 0, len(P) - 1.001); i = int(g); return (P[i] * (1 - g + i) + P[i + 1] * (g - i)) * olcek
    for f in kareler:
        a, b, w = (np.asarray(q, float) for q in taban(f)); q = bez(bas + (hiz(f) if hiz else f))
        if dongu and f > dongu[0] - dongu[1]: t = float(np.clip((f - dongu[0]) / dongu[1] + 1, 0, 1)); t = t * t * (3 - 2 * t); q = q * (1 - t) + bez(bas + hiz(f - dongu[0])) * t          # dongu: (tur, geçiş) kare; turun sonu başına karışır
        dz = K.birim(a - b); dx = K.birim(w - dz * (w @ dz)); dy = np.cross(dz, dx); boy = np.linalg.norm(a - b) / (1.05 * olcek); K_.append(a + q[:, :1] * dx + q[:, 1:2] * dy + q[:, 2:] * boy * dz)
    for i, q in enumerate([K_[0]] + K_): s = o.shape_key_add(name=f'k{i}', from_mix=False); s.data.foreach_set('co', q.astype(np.float32).ravel())
    sk = me.shape_keys; sk.use_relative = False; fr = np.array([b.frame for b in sk.key_blocks]); kaydet(sk, list(kareler), [('eval_time', fr[1:])], 'KEY')
    m = o.modifiers.new('alt', 'SUBSURF'); m.levels = m.render_levels = 1; m = o.modifiers.new('kal', 'SOLIDIFY'); m.thickness = .0025; return o, K_


_sm = []
def sancak_mal():
    if _sm: return _sm[0]
    import sahne5 as Z
    n = Z.ML.N('o_sancak'); uv = n.attr('uv'); t = n.n('ShaderNodeTexImage', extension='EXTEND', interpolation='Cubic'); im = bpy.data.images.load(arma_resmi()); im.alpha_mode = 'CHANNEL_PACKED'; im.colorspace_settings.name = 'Linear Rec.709'; t.image = im; n.set(t.inputs[0], uv); s = n.sep(uv); g = t.outputs[1]
    ip = n.math('ADD', n.math('SINE', n.math('MULTIPLY', s[0], 1.75 * 2600.)), n.math('SINE', n.math('MULTIPLY', s[1], 1.05 * 2600.))); kir = n.noise(n.vm('MULTIPLY', uv, (3.5, 2., 1.)), 1.6, 7, .65); c = n.mix(n.rng(kir, .48, .74, 0, .45), t.outputs[0], n.mix(1., t.outputs[0], (.42, .38, .34), 'MULTIPLY')); c = n.mix(n.math('MULTIPLY', n.rng(s[0], .72, 1.), n.rng(kir, .35, .6, 0, .5)), c, (.055, .042, .030))
    bs = n.n('ShaderNodeBsdfPrincipled'); n.set(bs.inputs['Base Color'], c); n.set(bs.inputs['Roughness'], n.mixf(g, .82, .42)); n.set(bs.inputs['Metallic'], n.math('MULTIPLY', g, .55)); bs.inputs['Sheen Weight'].default_value = .35; bs.inputs['Sheen Roughness'].default_value = .4; n.set(bs.inputs['Normal'], n.bump(ip, .35, .0006, n.bump(kir, .3, .01)))
    tl, mx, o = n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial'); n.set(tl.inputs[0], n.mix(1., c, (1.25, 1.15, 1.1), 'MULTIPLY')); n.set(mx.inputs[0], n.mixf(g, .32, .10)); n.t.links.new(bs.outputs[0], mx.inputs[1]); n.t.links.new(tl.outputs[0], mx.inputs[2]); n.t.links.new(mx.outputs[0], o.inputs[0]); _sm.append(n.m); return n.m
