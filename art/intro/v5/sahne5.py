# Açılış filmi v5 — sahne: altın saat göğü, vadi ve dağlar, orman, sarmaşıklı kale, çekim başına ince ayrıntılı zemin (çamur, su birikintisi, nal izi, çakıl, ot).
# Arazi verisi ve bazı kurucular art/trailer/wyvern ile ortaktır (yalnız okunur). Kuzey +y, metre.
import bpy, math, os, sys
import numpy as np
from mathutils import Vector, Matrix
BURA = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.abspath(os.path.join(BURA, '..', '..', '..'))
for q in ('art/trailer/wyvern', 'art/trailer/krallik'): sys.path.insert(0, os.path.join(KOK, q))
import sahne as S
ML, DG = S.ML, S.DG
GEC = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5')
ss, obj, coll, TAU = S.ss, S.obj, S.coll, 2 * math.pi
GUNES_AZ, GUNES_EL = -4.0, 8.5          # göğün ve lambanın yönü (derece; +y'den +x'e)
DAG_K = .52                              # uzak dağların düşey ölçeği: güneş vadinin üstünde kalsın
KALE = (-30.5, 186.0)                    # kalenin yeri
KALE_S, KALE_DON = 4.1, 7.0
yon = lambda az, el: np.array((math.cos(math.radians(el)) * math.sin(math.radians(az)), math.cos(math.radians(el)) * math.cos(math.radians(az)), math.sin(math.radians(el))))
GUN = yon(GUNES_AZ, GUNES_EL)


# ================================================================ gürültü (numpy)
def _kar(ix, iy, t): h = (ix * 374761393 + iy * 668265263 + t * 1274126177) & 0x7fffffff; h = ((h ^ (h >> 13)) * 1103515245) & 0x7fffffff; return ((h ^ (h >> 16)) & 0xffff) / 65535.


def deg(x, y, t=0):
    """Düzgün değer gürültüsü 0..1"""
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64); u, v = x - i, y - j; u, v = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
    return (_kar(i, j, t) * (1 - u) + _kar(i + 1, j, t) * u) * (1 - v) + (_kar(i, j + 1, t) * (1 - u) + _kar(i + 1, j + 1, t) * u) * v


def fbm(x, y, boy, kat=5, t=0, k=.5, sivri=False):
    s, a, top = 0, 1., 0
    for i in range(kat):
        n = deg(x / boy + 17.3 * i, y / boy - 9.1 * i, t + i * 13); n = 1 - np.abs(2 * n - 1) if sivri else n; s = s + n * a; top += a; a *= k; boy = boy / 2.03
    return s / top


# ================================================================ yükselti
def tepe(x, y):
    """Kale tepesi + soldaki ağaçlı karanlık yamaç"""
    d = np.hypot((x - KALE[0]) / 1.25, y - KALE[1] - 12); h = 13.5 * ss(98, 34, d) + 3.0 * ss(60, 20, np.hypot(x - KALE[0], y - KALE[1] - 24))
    yol = np.exp(-((x - KALE[0] - 7 * np.sin((y - 60) / 30.)) / 5.) ** 2) * ss(150, 120, y) * ss(40, 80, y); h = h - .8 * yol
    az, r = np.degrees(np.arctan2(x, y + 8)), np.hypot(x, y + 8); sol = 50 * ss(-16.5, -36, az) * ss(-125, -75, az) * ss(42, 190, r) * ss(1100, 480, r) * (.60 + .80 * fbm(x, y, 95, 4, 5)); sag = 34 * ss(95, 330, x) * ss(120, 300, y) * ss(900, 420, y) * (.6 + .8 * fbm(x, y, 120, 4, 8)); return h + sol + sag


def hazirla():
    """Ortak yükselti ızgaralarını bu filme göre değiştirir (bellekte)"""
    def ek(g, c): n = g.shape[0]; q = (np.arange(n) - n / 2 + .5) * c; X, Y = np.meshgrid(q, q); return X, Y
    X, Y = ek(S.FAR, S.CF); r = np.hypot(X, Y); S.FAR = (S.FAR * (1 - (1 - DAG_K) * ss(700, 2600, r)) + tepe(X, Y)).astype(np.float32)
    X, Y = ek(S.MID, S.CM); S.MID = (S.MID + tepe(X, Y)).astype(np.float32); X, Y = ek(S.NEAR, S.CN); S.NEAR = (S.NEAR + tepe(X, Y)).astype(np.float32)


H = lambda x, y: S.H(x, y)
gz = lambda x, y: float(S.H(x, y))


# ================================================================ hava: uzaklık pusu, güneşe doğru sıcak
PUS_S, PUS_G = (.150, .185, .275), (1.30, .66, .27)          # soğuk pus, güneş yönünde sıcak pus
def pus_renk(n, mu): return n.mix(n.math('MULTIPLY', n.math('POWER', mu, 9.), .55), n.mix(n.math('MULTIPLY', n.math('POWER', mu, 2.5), .55), PUS_S, (.50, .33, .25)), PUS_G)


def pus(yogun=1.0, HH=70., d0=1 / 13000., d1=1 / 1800.):
    """Bütün malzemelere hava perspektifi (yalnız kamera ışını; gren yapmaz)"""
    n = ML.N('', bpy.data.node_groups.new('Pus5', 'ShaderNodeTree')); g = n.t
    for io in ('INPUT', 'OUTPUT'): g.interface.new_socket(name='S', in_out=io, socket_type='NodeSocketShader')
    gi, go = n.n('NodeGroupInput'), n.n('NodeGroupOutput'); geo = n.n('ShaderNodeNewGeometry'); d = n.n('ShaderNodeCameraData').outputs['View Distance']; inc = geo.outputs['Incoming']; z1 = n.sep(geo.outputs['Position'])[2]
    dz = n.math('MULTIPLY', n.sep(inc)[2], d); z0 = n.math('ADD', z1, dz); e = lambda z: n.math('EXPONENT', n.math('DIVIDE', n.math('MULTIPLY', n.math('MAXIMUM', z, -5.), -1.), HH)); e0, e1 = e(z0), e(z1); ad = n.math('ABSOLUTE', dz)
    avg = n.mixf(n.math('GREATER_THAN', ad, 1.), n.math('MULTIPLY', n.math('ADD', e0, e1), .5), n.math('DIVIDE', n.math('MULTIPLY', n.math('ABSOLUTE', n.math('SUBTRACT', e0, e1)), HH), n.math('MAXIMUM', ad, 1.)))
    tau = n.math('MULTIPLY', n.math('MULTIPLY', n.math('MAXIMUM', n.math('SUBTRACT', d, 6.), 0.), n.math('ADD', d0, n.math('MULTIPLY', avg, d1))), yogun); a = n.math('MULTIPLY', n.math('SUBTRACT', 1., n.math('EXPONENT', n.math('MULTIPLY', tau, -1.))), n.n('ShaderNodeLightPath').outputs['Is Camera Ray'])
    mu = n.math('MAXIMUM', n.math('MULTIPLY', n.vm('DOT_PRODUCT', inc, tuple(GUN), out=1), -1.), 0.); em, mx = n.n('ShaderNodeEmission'), n.n('ShaderNodeMixShader'); n.set(em.inputs[0], pus_renk(n, mu)); n.set(mx.inputs[0], a)
    n.t.links.new(gi.outputs[0], mx.inputs[1]); n.t.links.new(em.outputs[0], mx.inputs[2]); n.t.links.new(mx.outputs[0], go.inputs[0])
    for m in bpy.data.materials:
        m.cycles.emission_sampling = 'NONE'          # pus ışıması ışık kaynağı sayılmasın: yoksa 25 milyon üçgenlik ışık ağacı kurulur (kare başına 13 sn, 4,7 GB)
        if not m.node_tree or m.name.startswith('p_') or m.users == 0: continue
        o = next((x for x in m.node_tree.nodes if x.type == 'OUTPUT_MATERIAL' and x.is_active_output), None) or next((x for x in m.node_tree.nodes if x.type == 'OUTPUT_MATERIAL'), None)
        if o is None or not o.inputs[0].links: continue
        src = o.inputs[0].links[0].from_socket; x = m.node_tree.nodes.new('ShaderNodeGroup'); x.node_tree = g; m.node_tree.links.new(src, x.inputs[0]); m.node_tree.links.new(x.outputs[0], o.inputs[0])


# ================================================================ gök
GOK_K, BULUT_K = .115, .82
def gok(sc, dolgu=1.0):
    """Atmosfer modeli + hacimsel bulut panoraması. dolgu: aydınlatan ışığın çarpanı (kameranın gördüğü gök değişmez)"""
    w = bpy.data.worlds.new('gok'); sc.world = w; w.use_nodes = True; w.node_tree.nodes.clear(); n = ML.N('', w.node_tree); exr = os.path.join(GEC, 'gok.exr'); npy = os.path.join(GEC, 'gok.npy')
    if not os.path.exists(exr) or os.path.getmtime(exr) < os.path.getmtime(npy):
        a = np.load(npy).astype(np.float32); im = bpy.data.images.new('gok', a.shape[1], a.shape[0], alpha=True, float_buffer=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(a.ravel()); im.filepath_raw, im.file_format = exr, 'OPEN_EXR'; im.save(); bpy.data.images.remove(im)
    im = bpy.data.images.load(exr); im.alpha_mode = 'CHANNEL_PACKED'; im.colorspace_settings.name = 'Linear Rec.709'
    d = n.vm('NORMALIZE', n.n('ShaderNodeTexCoord').outputs['Generated']); s = n.sep(d); u = n.math('FRACT', n.math('ADD', n.math('MULTIPLY_ADD', n.math('ARCTAN2', s[1], s[0]), 1 / TAU, .5), 1 + GUNES_AZ / 360.)); v = n.math('DIVIDE', n.math('ARCSINE', n.math('MAXIMUM', s[2], .001)), math.pi / 2)
    t = n.n('ShaderNodeTexImage', extension='EXTEND', interpolation='Cubic'); t.image = im; n.set(t.inputs[0], n.comb(u, v, 0.))
    sky = n.n('ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False, sun_elevation=math.radians(GUNES_EL * .72), sun_rotation=math.radians(GUNES_AZ), altitude=350., air_density=1.25, aerosol_density=1.7, ozone_density=1.9); n.set(sky.inputs[0], n.comb(s[0], s[1], n.math('MAXIMUM', s[2], .004)))
    ge = n.comb(t.outputs[1], t.outputs[1], t.outputs[1]); c = n.vm('ADD', n.vm('MULTIPLY', n.vm('MULTIPLY', sky.outputs[0], (GOK_K * 1.07, GOK_K * .95, GOK_K * .80)), ge), n.vm('MULTIPLY', t.outputs[0], (BULUT_K,) * 3)); mu = n.math('MAXIMUM', n.vm('DOT_PRODUCT', d, tuple(GUN), out=1), 0.)
    disk = n.math('MULTIPLY', n.rng(mu, math.cos(math.radians(.42)), math.cos(math.radians(.30))), 700.); hal = n.math('ADD', n.math('ADD', disk, n.math('MULTIPLY', n.math('POWER', mu, 1500.), 12.)), n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu, 90.), 1.15), n.math('MULTIPLY', n.math('POWER', mu, 10.), .22)))
    gec = n.mixf(.12, t.outputs[1], 1.); c = n.vm('ADD', c, n.vm('MULTIPLY', n.comb(hal, hal, hal), n.vm('MULTIPLY', (1., .60, .28), n.comb(gec, gec, gec)))); hz = n.math('POWER', n.math('SUBTRACT', 1., n.math('MAXIMUM', s[2], 0.)), 16.); c = n.mix(n.math('MULTIPLY', hz, .72), c, pus_renk(n, mu))
    alt = n.rng(s[2], -.02, -.25); c = n.mix(alt, c, (.030, .026, .022)); bg, o = n.n('ShaderNodeBackground'), n.n('ShaderNodeOutputWorld'); n.set(bg.inputs[0], c); n.set(bg.inputs[1], n.mixf(n.n('ShaderNodeLightPath').outputs['Is Camera Ray'], dolgu, 1.)); n.t.links.new(bg.outputs[0], o.inputs[0]); w.cycles.sampling_method = 'MANUAL'; w.cycles.sample_map_resolution = 1024
    l = bpy.data.lights.new('gunes', 'SUN'); l.energy, l.angle, l.color = 6.4, math.radians(.75), (1., .60, .30); so = bpy.data.objects.new('gunes', l); so.rotation_euler = Vector(GUN).to_track_quat('Z', 'Y').to_euler(); coll('isik').objects.link(so); return so


# ================================================================ uzak arazi malzemesi (sahne.mat_yer(False), düşey ölçek düzeltilmiş)
def mat_uzak():
    n = ML.N('s_uzak'); p = n.pos(); z = n.math('DIVIDE', n.sep(p)[2], DAG_K); up = n.up(); up = n.math('SUBTRACT', 1., n.math('MULTIPLY', n.math('SUBTRACT', 1., up), 2.4)); m, f = n.noise(p, .11, 6, .62), n.noise(p, 1.4, 7, .66); w = n.noise(p, .0016, 6, .6)
    g = n.mix(n.rng(n.noise(p, .02, 5, .6), .35, .65), (.050, .070, .020), (.110, .100, .032)); g = n.mix(n.math('MULTIPLY', n.rng(m, .44, .68), .8), g, (.135, .100, .040)); g = n.mix(1., g, n.mix(f, (.4,) * 3, (1.35,) * 3), 'MULTIPLY')
    fo = n.math('MULTIPLY', n.rng(n.math('ADD', w, n.math('MULTIPLY', n.math('SUBTRACT', n.noise(p, .012, 5, .65), .5), .35)), .40, .48), n.rng(z, 980., 620.)); fo = n.math('MULTIPLY', fo, n.rng(up, .42, .60)); tr = n.n('ShaderNodeTexVoronoi', feature='F1'); n.set(tr.inputs['Vector'], n.vm('MULTIPLY', p, (1, 1, .25))); tr.inputs['Scale'].default_value = .16
    fc = n.mix(n.sep(tr.outputs['Color'])[0], (.010, .018, .010), (.030, .042, .016)); fc = n.mix(n.rng(tr.outputs[0], .2, .8), fc, (.004, .007, .004)); c = n.mix(fo, g, fc)
    st = n.noise(n.vm('MULTIPLY', p, (.004, .004, .050)), 1., 8, .68, .4); cr = n.noise(n.vm('MULTIPLY', p, (.022, .022, .006)), 1., 8, .70, .6); rock = n.mix(n.math('ADD', n.math('MULTIPLY', n.rng(st, .36, .64), .5), n.math('MULTIPLY', n.rng(cr, .36, .62), .5)), (.050, .046, .046), (.27, .24, .215))
    sl = n.math('MAXIMUM', n.rng(n.math('ADD', up, n.math('MULTIPLY_ADD', n.noise(p, .008, 6, .65), .40, -.20)), .72, .52), n.rng(n.math('ADD', z, n.math('MULTIPLY_ADD', w, 700., -350.)), 760., 1150.)); c = n.mix(sl, c, rock)
    kar = n.math('MULTIPLY', n.rng(n.math('ADD', z, n.math('MULTIPLY_ADD', n.noise(p, .0045, 7, .68), 900., -450.)), 1180., 1420.), n.rng(n.math('ADD', up, n.math('MULTIPLY_ADD', cr, .30, -.15)), .22, .44)); c = n.mix(kar, c, (.78, .80, .86))
    h = n.math('ADD', n.math('MULTIPLY', fo, n.math('SUBTRACT', 1., tr.outputs[0])), n.math('MULTIPLY', sl, n.math('ADD', st, n.math('MULTIPLY', cr, 1.5)))); n.surf(c, .92, 0., n.bump(h, .8, 9.), snow=0., spec=.2); return n.m


# ================================================================ yakın zemin: ince ağ, su birikintisi, nal izi
def nal_izi(X, Y, z, izler):
    """At nalı basıkları. izler: (x, y, yön, derinlik)"""
    for x, y, a, d in izler:
        k = (np.abs(X - x) < .22) & (np.abs(Y - y) < .22)
        if not k.any(): continue
        u, v = (X[k] - x) * math.cos(a) + (Y[k] - y) * math.sin(a), -(X[k] - x) * math.sin(a) + (Y[k] - y) * math.cos(a); r = np.hypot(u, v * .92); ic = ss(.078, .060, r); nal = np.exp(-((r - .062) / .012) ** 2) * (v > -.045); kab = np.exp(-((r - .100) / .024) ** 2) * (.6 + .6 * (v < 0)); z[k] += -d * (ic * .55 + nal * .55) + d * .55 * kab
    return z


def zemin(ad, kutu, adim, cam, su=.5, izler=(), kaba=1.0, tohum=0, dirt=None):
    """kutu: x0, x1, y0, y1. cam(x, y) → 0..1 çamur payı (1 çıplak çamur, 0 çayır). su: birikinti payı. Döner: (nesne, yükseklik işlevi)"""
    x = np.arange(kutu[0], kutu[1] + adim / 2, adim); y = np.arange(kutu[2], kutu[3] + adim / 2, adim); X, Y = np.meshgrid(x, y); D = np.clip(cam(X, Y), 0, 1); kn = np.minimum.reduce([X - kutu[0], kutu[1] - X, Y - kutu[2], kutu[3] - Y]); ke = ss(0, .8, kn); h0 = S.H(X, Y)
    klod = fbm(X, Y, .42, 5, 70 + tohum, .60) - .5; ince = fbm(X, Y, .085, 4, 77 + tohum, .6) - .5; sirt = fbm(X, Y, .23, 3, 81 + tohum, .5, True) - .6; iri = fbm(X, Y, 1.7, 3, 74 + tohum) - .5; tas_ = ss(.72, .80, deg(X / .11, Y / .11, 91 + tohum)) * ss(.45, .62, deg(X / .8, Y / .8, 92))
    z = h0 + ke * kaba * (D * (iri * .20 + klod * .125 + sirt * .055 + ince * .034 + tas_ * .010) + (1 - D) * (iri * .13 + klod * .055 + ince * .02)); z = nal_izi(X, Y, z, izler)
    dz = z - h0; sv = np.quantile(dz[(D > .6) & (ke > .9)], su * .32) if su and ((D > .6) & (ke > .9)).any() else -9; suy = h0 + sv; w = np.clip((suy - z) / .010, 0, 1) * (D > .35) * ke; nem = np.clip(1 - (z - suy) / .075, 0, 1) * D; z = np.where(w > 0, np.maximum(z, suy), z)
    ix = np.arange(X.size).reshape(X.shape); f = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1).reshape(-1, 4); me = ML.to_mesh('yer_' + ad, np.stack([X, Y, z], -1).reshape(-1, 3), f, np.zeros(len(f)), [mat_zemin()], smooth=True, sharp=0)
    for k, v in (('a', D), ('su', w), ('nem', nem)): me.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(v, np.float32).ravel())
    def yuk(px, py):
        u, v = np.clip((np.asarray(px) - kutu[0]) / adim, 0, len(x) - 1.001), np.clip((np.asarray(py) - kutu[2]) / adim, 0, len(y) - 1.001); i, j = u.astype(int), v.astype(int); a, b = u - i, v - j; return (z[j, i] * (1 - a) + z[j, i + 1] * a) * (1 - b) + (z[j + 1, i] * (1 - a) + z[j + 1, i + 1] * a) * b
    return obj(me, 'arazi'), yuk


_mz = []
def mat_zemin():
    """Islak çamur, çakıl, saman kırıntısı, çayır dibi; birikintide ayna gibi su"""
    if _mz: return _mz[0]
    n = ML.N('s_zemin5'); p = n.pos(); a, su, nem = n.attr('a', 'Fac'), n.attr('su', 'Fac'), n.attr('nem', 'Fac'); b1, b2, b3 = n.noise(p, 2.3, 7, .66), n.noise(p, 19, 7, .70), n.noise(p, 95, 5, .7)
    c = n.mix(n.rng(b1, .32, .68), (.060, .038, .024), (.165, .112, .068)); c = n.mix(n.math('MULTIPLY', n.rng(b2, .40, .70), .65), c, (.215, .158, .102)); c = n.mix(1., c, n.mix(b3, (.62,) * 3, (1.34,) * 3), 'MULTIPLY')
    vo = n.n('ShaderNodeTexVoronoi', feature='F1'); n.set(vo.inputs['Vector'], p); vo.inputs['Scale'].default_value = 34.; pk = n.math('MULTIPLY', n.rng(vo.outputs[0], .30, .20), n.rng(n.sep(vo.outputs['Color'])[0], .80, .84)); c = n.mix(pk, c, n.mix(n.sep(vo.outputs['Color'])[1], (.070, .062, .054), (.235, .205, .170)))
    lif = n.rng(n.noise(n.vm('MULTIPLY', p, (150, 9, 40)), 1., 4, .7), .70, .75); c = n.mix(n.math('MULTIPLY', lif, .6), c, (.30, .22, .11)); c = n.mix(n.math('MULTIPLY', nem, .82), c, n.mix(1., c, (.30, .27, .25), 'MULTIPLY'))
    g = n.mix(n.rng(b1, .3, .7), (.040, .040, .016), (.095, .075, .034)); g = n.mix(1., g, n.mix(b2, (.45,) * 3, (1.4,) * 3), 'MULTIPLY'); k = n.rng(n.math('ADD', a, n.math('MULTIPLY_ADD', b1, .5, -.25)), .28, .60); c = n.mix(k, g, c); c = n.mix(su, c, (.012, .010, .008))
    ro = n.mixf(n.math('MULTIPLY', nem, k), .90, n.mixf(b2, .24, .46)); ro = n.mixf(su, ro, .035); h = n.math('ADD', n.math('MULTIPLY', b3, .16), n.math('ADD', n.math('MULTIPLY', b2, .8), n.math('MULTIPLY', pk, .7))); gu = n.math('MULTIPLY', n.math('SUBTRACT', 1., su), .85); dal = n.noise(p, 3.2, 2, .5)
    nb = n.bump(dal, n.math('MULTIPLY', su, .10), .004, n.bump(h, gu, .016)); bs = n.surf(c, ro, 0., nb, snow=0., spec=.5); _mz.append(n.m); return n.m


# ================================================================ serpme: nokta bulutuna örnek (geometri düğümü)
def serp(ad, P, don, boy, sec, asillar, kol='cimen'):
    """P n×3, don n×3 (euler), boy n ya da n×3, sec: asıl no. Örnekler bellekte tek kopyadır"""
    c = bpy.data.collections.new('_' + ad)
    for i, o in enumerate(asillar): o.name = f'{ad}_{i:02d}'; c.objects.link(o)
    me = bpy.data.meshes.new(ad); me.vertices.add(len(P)); me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel()); boy = np.repeat(np.asarray(boy, np.float32)[:, None], 3, 1) if np.ndim(boy) == 1 else np.asarray(boy, np.float32)
    for k, v in (('don', don), ('boy', boy)): me.attributes.new(k, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.asarray(v, np.float32).ravel())
    me.attributes.new('sec', 'INT', 'POINT').data.foreach_set('value', np.asarray(sec, np.int32)); o = bpy.data.objects.new(ad, me); coll(kol).objects.link(o); g = bpy.data.node_groups.new('serp_' + ad, 'GeometryNodeTree')
    g.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry'); N = g.nodes.new; gi, go, ip, ci = N('NodeGroupInput'), N('NodeGroupOutput'), N('GeometryNodeInstanceOnPoints'), N('GeometryNodeCollectionInfo')
    ci.inputs['Collection'].default_value = c; ci.inputs['Separate Children'].default_value = True; ci.inputs['Reset Children'].default_value = True; ip.inputs['Pick Instance'].default_value = True; L = g.links.new; L(gi.outputs[0], ip.inputs['Points']); L(ci.outputs[0], ip.inputs['Instance'])
    for k, tip, s in (('don', 'FLOAT_VECTOR', 'Rotation'), ('boy', 'FLOAT_VECTOR', 'Scale'), ('sec', 'INT', 'Instance Index')):
        a = N('GeometryNodeInputNamedAttribute'); a.data_type = tip; a.inputs['Name'].default_value = k; L(a.outputs['Attribute'], ip.inputs[s])
    L(ip.outputs[0], go.inputs[0]); m = o.modifiers.new('serp', 'NODES'); m.node_group = g; return o


def ot_obekleri(mat, adet=14, tohum=3, boy=1.0, sik=110, yari=.17):
    """Bıçak bıçak ot öbekleri: karışık boy, yaşlı sarı uçlar"""
    r = np.random.default_rng(tohum); C = []
    for i in range(adet):
        n = int(sik * r.uniform(.7, 1.3)); q = r.normal(0, yari * .5, (n, 2)); K = S.cim_koku(r, np.c_[q, np.zeros(n)], boy * r.uniform(.75, 1.25)); K['h'] *= np.exp(-(np.hypot(*q.T) / yari) ** 2 * .5); K['w'] *= .82; e = q / (np.hypot(*q.T)[:, None] + .05) * .45 + r.normal(0, .10, 2); me = ML.to_mesh(f'ob{tohum}_{i}', S.cim_v(K, e).reshape(-1, 3), S.cim_f(n), np.zeros(n * S.NS), [mat], uv=S.cim_uv(K), smooth=True, sharp=0); C.append(bpy.data.objects.new(me.name, me))
    return C


def cayir(ad, kutu, sik, payi, yuk, obek, boy=(.7, 1.3), tohum=1, cam=None):
    """Çayır: sik öbek/m². payi(x, y) → 0..1"""
    r = np.random.default_rng(tohum); n = int((kutu[1] - kutu[0]) * (kutu[3] - kutu[2]) * sik); x, y = r.uniform(kutu[0], kutu[1], n), r.uniform(kutu[2], kutu[3], n); k = r.random(n) < payi(x, y); x, y = x[k], y[k]; n = len(x); b = r.uniform(*boy, n) * (.72 + .56 * deg(x / 2.1, y / 2.1, 6)); print(f'[ot] {ad} {n} öbek', flush=True)
    return serp(ad, np.c_[x, y, yuk(x, y) - .015], np.c_[r.normal(0, .10, (n, 2)), r.uniform(0, TAU, n)], b, r.integers(0, len(obek), n), obek)


def cam_agaci(no, mal, boy=17.):
    """Ladin: gövde, halka halka sarkan dallar, dal boyunca iğne püskülleri (uzun ince yapraklar)"""
    r = np.random.default_rng(40 + no); V, Fc, M = [], [], []; n = 9; zz = np.linspace(-.6, boy, 14); yr = .24 * (1 - np.clip(zz / boy, 0, 1)) ** .85 + .012; a = np.arange(n) * TAU / n; V.append(np.stack([np.cos(a)[None] * yr[:, None], np.sin(a)[None] * yr[:, None], np.repeat(zz[:, None], n, 1)], -1).reshape(-1, 3)); i = np.arange(14 * n).reshape(14, n); Fc.append(np.stack([i[:-1], np.roll(i, -1, 1)[:-1], np.roll(i, -1, 1)[1:], i[1:]], -1).reshape(-1, 4)); M.append(np.zeros(13 * n, int)); say = 14 * n
    nb = 250; h = np.sort(r.uniform(.055, .995, nb) ** .92); az = np.arange(nb) * 2.399 + r.normal(0, .35, nb); L = (3.1 * (1 - h) ** .78 + .16) * r.uniform(.62, 1.15, nb) * (1 - .55 * (r.random(nb) < .07)); eg = np.radians(-24 + 58 * h ** 1.6 + r.normal(0, 6, nb)); P, Dr, Uz = [], [], []
    for k in range(nb):
        m = int(9 + 15 * L[k] / 3.1); s = np.linspace(.10, 1, m); yat = L[k] * s; dus = -.13 * L[k] * np.sin(s * math.pi * .62) + .10 * L[k] * s ** 3; ek = np.array([math.cos(az[k]), math.sin(az[k])]); q = np.stack([ek[0] * yat * math.cos(eg[k]), ek[1] * yat * math.cos(eg[k]), h[k] * boy + yat * math.sin(eg[k]) + dus], -1); tan = np.gradient(q, axis=0); tan /= np.linalg.norm(tan, axis=1)[:, None]; yan = np.array([-ek[1], ek[0], 0])
        for sg in (-1, 1, 0): w = tan * (.62 + .3 * r.random((m, 1))) + sg * yan * r.uniform(.55, 1.0, (m, 1)) + np.array([0, 0, -1]) * r.uniform(.05, .55, (m, 1)) * (1 if sg else 1.6); w /= np.linalg.norm(w, axis=1)[:, None]; P.append(q); Dr.append(w); Uz.append((.30 + .62 * (1 - s) ** .7 * min(1, L[k] / 2)) * r.uniform(.65, 1.2, m) * (.55 + .45 * min(1, L[k] / 1.6)))
    P, Dr, Uz = np.concatenate(P), np.concatenate(Dr), np.concatenate(Uz); m = len(P); y = np.cross(Dr, r.normal(0, 1, (m, 3)) * .5 + [0, 0, 1]); y /= np.linalg.norm(y, axis=1)[:, None]; g = Uz[:, None] * .085; u1, u2 = P + Dr * Uz[:, None] * .38 + [0, 0, -.02], P + Dr * Uz[:, None] + np.array([0, 0, -.10]) * Uz[:, None]; V.append(np.stack([P - y * g * .35, P + y * g * .35, u1 + y * g, u2 + y * g * .12, u2 - y * g * .12, u1 - y * g], 1).reshape(-1, 3)); q = np.arange(m)[:, None] * 6 + say; Fc.append(np.concatenate([q + [0, 1, 2, 5], q + [5, 2, 3, 4]])); M.append(np.ones(2 * m, int)); return ML.to_mesh(f'cam{no}', np.concatenate(V), np.concatenate(Fc), np.concatenate(M), mal, smooth=True, sharp=0)


def orman(kamera=(0, -8), adet=6400, tohum=3, sol=(-90, -17.5), yakin=58.):
    r = np.random.default_rng(tohum); bark = ML.N('d_kabuk'); bark.surf(bark.mix(bark.noise(bark.pos(), 6, 6), (.035, .024, .016), (.105, .074, .050)), .9, 0., bark.bump(bark.noise(bark.vm('MULTIPLY', bark.pos(), (8, 8, 1.2)), 1.5, 6), .7, .04), snow=0.); lf = S.mat_igne(); asil = [bpy.data.objects.new(f'c{i}', cam_agaci(i, [bark.m, lf])) for i in range(6)]; X = []
    while len(X) < adet:
        a = r.uniform(-72, 52); R = 52 + 780 * r.random() ** 1.15; x, y = kamera[0] + R * math.sin(math.radians(a)), kamera[1] + R * math.cos(math.radians(a)); cl = fbm(np.array([x]), np.array([y]), 70, 3, 21)[0]; d = math.hypot((x - KALE[0]) / 1.25, y - KALE[1] - 12); orm = sol[0] < a < sol[1] - 2.5 * (deg(np.array([R / 14.]), np.array([.3]), 7)[0])
        if d < 62 or cl < (.36 if orm else .56) or (not orm and (R < 215 or (-60 < x < 74 and y < 290))) or R < yakin: continue
        s = r.uniform(.6, 1.25) * (.72 if r.random() < .22 else 1.); X.append((x, y, gz(x, y) - .25, r.uniform(0, TAU), s * r.uniform(.85, 1.15), s, r.integers(6)))
    X = np.array(X); return serp('orman', X[:, :3], np.c_[r.normal(0, .02, (adet, 2)), X[:, 3]], np.c_[X[:, 4], X[:, 4], X[:, 5]], X[:, 6], asil, 'orman')


def golgelik(x0, x1, y0, y1, uz=70., z=0.):
    """Bulut gölgesi: yerdeki dikdörtgeni güneşten saklayan, kamerada görünmeyen perde"""
    P = [np.array([x, y, z]) + GUN * uz for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]; o = obj(ML.to_mesh('golgelik', np.array(P), np.array([[0, 1, 2, 3]]), np.zeros(1, int), [bpy.data.materials.new('p_perde')], smooth=False, sharp=0), 'isik'); o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_transmission = False; return o


def kayalar(kutu, adet, yuk, iri=(.05, .6), tohum=5, sec=None):
    r = np.random.default_rng(tohum); m = S.mat_kaya(); asil = [bpy.data.objects.new(f'k{i}', DG.rockmesh(i, m)) for i in range(8)]; x, y = r.uniform(kutu[0], kutu[1], adet), r.uniform(kutu[2], kutu[3], adet); s = np.minimum(iri[1], iri[0] / (1 - r.random(adet) * .97) ** .62)
    if sec is not None: k = sec(x, y, s); x, y, s = x[k], y[k], s[k]
    n = len(x); return serp(f'kaya{tohum}', np.c_[x, y, yuk(x, y) + s * .08], np.c_[r.normal(0, .3, (n, 2)), r.uniform(0, TAU, n)], s[:, None] * r.uniform(.75, 1.2, (n, 3)) * [1, 1, .8], r.integers(0, 8, n), asil, 'kaya')


# ================================================================ kale
def kale():
    with bpy.data.libraries.load(os.path.join(GEC, 'kale.blend'), link=False) as (a, b): b.collections = ['kale_ana', 'kale_sur']
    for m in {m for c in b.collections for o in c.all_objects for m in o.data.materials}:          # sarmaşık ve çatı: doğal, solgun renk
        doy, par = (.42, .36) if 'sarmasik' in m.name else (.55, .62) if 'cati' in m.name else (.85, .9)
        for q in [x for x in m.node_tree.nodes if x.type in ('BSDF_PRINCIPLED', 'BSDF_TRANSLUCENT')]: n = ML.N('', m.node_tree); s_ = q.inputs[0]; e = s_.links[0].from_socket if s_.links else tuple(s_.default_value)[:3]; h = n.n('ShaderNodeHueSaturation'); n.set(h.inputs['Color'], e); h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = doy, par; n.set(s_, h.outputs[0])
    z = gz(*KALE); s = KALE_S; R = math.radians(KALE_DON)
    for c, (dx, dy, dz, k, dn) in zip(b.collections, ((.55, 4.6, .95, 1.18, 0), (0, 0, 0, 1, 0))):
        e = bpy.data.objects.new(c.name, None); e.instance_type = 'COLLECTION'; e.instance_collection = c; e.location = (KALE[0] + (dx * math.cos(R) - dy * math.sin(R)) * s, KALE[1] + (dx * math.sin(R) + dy * math.cos(R)) * s, z + dz * s - .3); e.rotation_euler = (0, 0, R); e.scale = (s * k,) * 3; e.visible_shadow = False; coll('yapi').objects.link(e)          # uzak kale oyuncuları gölgede bırakmasın
    r = np.random.default_rng(6); n = 700; m = S.mat_igne(); asil = [bpy.data.objects.new(f'cali{i}', cam_agaci(20 + i, [m, m], 7.)) for i in range(3)]; x, y = r.uniform(-95, 80, n), r.uniform(62, 178, n); k = (fbm(x, y, 16, 3, 44) > .53) & (np.abs(x - KALE[0] - 7 * np.sin((y - 60) / 30.)) > 4); x, y = x[k], y[k]; n = len(x); b_ = .10 + .22 * r.random(n) ** 2.5; serp('cali', np.c_[x, y, H(x, y) - .1], np.c_[r.normal(0, .1, (n, 2)), r.uniform(0, TAU, n)], np.c_[b_ * 1.5, b_ * 1.5, b_], r.integers(0, 3, n), asil, 'orman')
    return z


def arazi(bos=None):
    """Orta ve uzak halka; bos: ince zeminin oturduğu kutu (yakın ağda delik)"""
    my, mu = S.mat_yer(True), mat_uzak(); obj(S.grid('yer_yakin', S.NEAR, S.CN, my, S.DIRT, hole=bos, step=1), 'arazi'); obj(S.grid('yer_orta', S.MID, S.CM, mu, None, S.LN - 3, .10), 'arazi'); obj(S.grid('yer_dag', S.FAR, S.CF, mu, None, S.LM - 40, 1.5, box=(-5600, 5600, -300, 9000)), 'arazi'); obj(S.grid('yer_uzak', S.FAR, S.CF, mu, None, 5500, 6., step=2), 'arazi')


def motor(sc, ornek=96, en=1920, boy=1080, yuzde=100, bulanik=True):
    S.cycles(sc, ornek, yuzde, (en, boy)); sc.render.fps = 24; sc.render.motion_blur_position = 'CENTER'; sc.render.motion_blur_shutter = .5; sc.render.use_motion_blur = bulanik; c = sc.cycles; c.adaptive_threshold = .015; c.sample_clamp_direct, c.sample_clamp_indirect = 60, 6; c.transparent_max_bounces = 24; c.max_bounces = 7; c.blur_glossy = .6; c.use_guiding = False; c.film_exposure = 1.0
    im = sc.render.image_settings
    if hasattr(im, 'media_type'): im.media_type = 'MULTI_LAYER_IMAGE'
    im.file_format = 'OPEN_EXR_MULTILAYER'; im.color_depth = '16'; im.exr_codec = 'DWAA' if hasattr(im, 'exr_codec') else im.exr_codec; vl = bpy.context.view_layer; vl.use_pass_z = True; sc.render.use_persistent_data = True


def yazi_baslat():
    air = ML.make_air(); air['Kar'].default_value, air['Islak'].default_value = 0., .05; hazirla()
