# Sahne: gökyüzü, güneş, erozyonlu arazi, çayır, orman, kaya, kale, hava perspektifi, Cycles ayarları.
import bpy, math, os, sys, colorsys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
sys.path.insert(0, os.path.join(D, '..', 'krallik'))
import malzeme as ML, yapi as Y, doga as DG
TAU = 2 * math.pi
TMP = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'wyv')
SUN_AZ, SUN_EL = math.radians(-44.), math.radians(25.)
SUN = np.array((math.cos(SUN_EL) * math.sin(SUN_AZ), math.cos(SUN_EL) * math.cos(SUN_AZ), math.sin(SUN_EL)))
SUN_C = (1., .855, .665)


def ss(a, b, x):
    u = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


COL = {}


def coll(n):
    if n not in COL:
        COL[n] = bpy.data.collections.new(n)
        bpy.context.scene.collection.children.link(COL[n])
    return COL[n]


def obj(me, c, loc=(0, 0, 0), rz=0., scale=1., color=None):
    o = bpy.data.objects.new(me.name, me)
    o.location = loc
    o.rotation_euler = (0, 0, rz) if np.size(rz) == 1 else rz
    o.scale = (scale,) * 3 if np.size(scale) == 1 else scale
    if color is not None:
        o.color = color
    coll(c).objects.link(o)
    return o


# ================================================================ arazi
_z = np.load(os.path.join(TMP, 'arazi.npz'))
NEAR, MID, FAR, DIRT = _z['near'], _z['mid'], _z['far'], _z['dirt']
CN, CM, CF = float(_z['near_c']), float(_z['mid_c']), float(_z['far_c'])


def bil(g, c, x, y):
    n = g.shape[0]
    u, v = np.clip(np.asarray(x) / c + n / 2 - .5, 0, n - 1.001), np.clip(np.asarray(y) / c + n / 2 - .5, 0, n - 1.001)
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    return (g[j, i] * (1 - a) + g[j, i + 1] * a) * (1 - b) + (g[j + 1, i] * (1 - a) + g[j + 1, i + 1] * a) * b


LN, LM = NEAR.shape[0] * CN / 2 - CN, MID.shape[0] * CM / 2 - CM


def H(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    m = np.maximum(np.abs(x), np.abs(y))
    return np.where(m < LN, bil(NEAR, CN, x, y), np.where(m < LM, bil(MID, CM, x, y), bil(FAR, CF, x, y)))


def dirt(x, y):
    m = np.maximum(np.abs(x), np.abs(y))
    return np.where(m < LN, bil(DIRT, CN, x, y), 0.)


gz = lambda p: float(H(p[0], p[1]))


def grid(name, g, c, mat, a=None, hole=None, sink=0., step=1, box=None):
    """step: seyreltme; box: (x0, x1, y0, y1) kırpma; hole: iç boşluk (yarıçap ya da kutu)"""
    n0 = g.shape[0]
    q = (np.arange(n0) - n0 / 2 + .5) * c
    ii = np.arange(0, n0, step)
    ii = ii if ii[-1] == n0 - 1 else np.r_[ii, n0 - 1]
    ix_, iy_ = ii, ii
    if box:
        ix_, iy_ = ii[(q[ii] >= box[0]) & (q[ii] <= box[1])], ii[(q[ii] >= box[2]) & (q[ii] <= box[3])]
    X, Y_ = np.meshgrid(q[ix_], q[iy_])
    z = g[np.ix_(iy_, ix_)] - sink
    a = None if a is None else a[np.ix_(iy_, ix_)]
    ix = np.arange(X.size).reshape(X.shape)
    f = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1).reshape(-1, 4)
    if hole:
        if np.size(hole) == 4:
            k = ((X < hole[0]) | (X > hole[1]) | (Y_ < hole[2]) | (Y_ > hole[3])).ravel()
            f = f[k[f].any(1)]
        else:
            k = np.maximum(np.abs(X), np.abs(Y_)).ravel()
            f = f[(k[f] > hole).any(1)]
    me = ML.to_mesh(name, np.stack([X, Y_, z], -1).reshape(-1, 3), f, np.zeros(len(f)), [mat], smooth=True, sharp=0)
    if a is not None:
        me.attributes.new('a', 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(a, np.float32).ravel())
    return me


def mat_yer(near):
    n = ML.N('s_yer' + str(int(near)))
    p = n.pos()
    m, f, ff = n.noise(p, .11, 6, .62), n.noise(p, 1.4, 7, .66), n.noise(p, 13, 6, .7)
    g = n.mix(n.rng(n.noise(p, .02, 5, .6), .35, .65), (.052, .078, .020), (.105, .105, .032))
    g = n.mix(n.math('MULTIPLY', n.rng(m, .44, .68), .8), g, (.125, .102, .040))
    g = n.mix(1., g, n.mix(f, (.40, .40, .40), (1.35, 1.35, 1.35)), 'MULTIPLY')
    if near:
        a = n.attr('a', 'Fac')
        dr = n.mix(f, (.050, .034, .022), (.150, .106, .068))
        dr = n.mix(1., dr, n.mix(ff, (.6, .6, .6), (1.35, 1.35, 1.35)), 'MULTIPLY')
        peb = n.n('ShaderNodeTexVoronoi', feature='F1')
        n.set(peb.inputs['Vector'], p)
        peb.inputs['Scale'].default_value = 21.
        pc = n.sep(peb.outputs['Color'])[0]
        pk = n.math('MULTIPLY', n.rng(peb.outputs[0], .30, .22), n.rng(pc, .86, .88))
        dr = n.mix(pk, dr, n.mix(n.noise(p, 30, 2), (.060, .052, .045), (.170, .150, .125)))
        wet = n.rng(n.noise(p, .35, 4), .54, .66)                       # nemli çamur: koyu ve parlak
        dr = n.mix(n.math('MULTIPLY', wet, .55), dr, (.026, .018, .012))
        k = n.rng(n.math('ADD', a, n.math('MULTIPLY_ADD', f, .5, -.25)), .30, .58)
        c = n.mix(k, g, dr)
        ro = n.mixf(n.math('MULTIPLY', k, wet), .95, .62)
        h = n.math('ADD', n.math('MULTIPLY', ff, .6), n.math('ADD', n.math('MULTIPLY', f, 1.4), n.math('MULTIPLY', pk, .8)))
        n.surf(c, ro, 0., n.bump(h, .8, .035), snow=0., spec=.4)
        return n.m
    # orta/uzak: orman, kaya, kar
    z = n.sep(p)[2]
    up = n.up()
    w = n.noise(p, .0016, 6, .6)
    forest = n.math('MULTIPLY', n.rng(n.math('ADD', w, n.math('MULTIPLY', n.math('SUBTRACT', n.noise(p, .012, 5, .65), .5), .35)), .44, .52), n.rng(z, 880., 560.))
    forest = n.math('MULTIPLY', forest, n.rng(up, .60, .74))
    tr = n.n('ShaderNodeTexVoronoi', feature='F1')
    n.set(tr.inputs['Vector'], n.vm('MULTIPLY', p, (1, 1, .25)))
    tr.inputs['Scale'].default_value = .16
    fc = n.mix(n.sep(tr.outputs['Color'])[0], (.010, .020, .009), (.030, .046, .016))
    fc = n.mix(n.rng(tr.outputs[0], .2, .8), fc, (.004, .008, .004))
    c = n.mix(forest, g, fc)
    st = n.noise(n.vm('MULTIPLY', p, (.004, .004, .030)), 1., 8, .68, .4)
    cr = n.noise(n.vm('MULTIPLY', p, (.022, .022, .004)), 1., 8, .70, .6)
    rock = n.mix(n.math('ADD', n.math('MULTIPLY', n.rng(st, .36, .64), .5), n.math('MULTIPLY', n.rng(cr, .36, .62), .5)), (.052, .050, .052), (.27, .25, .235))
    sl = n.rng(n.math('ADD', up, n.math('MULTIPLY_ADD', n.noise(p, .008, 6, .65), .40, -.20)), .84, .70)
    sl = n.math('MAXIMUM', sl, n.rng(n.math('ADD', z, n.math('MULTIPLY_ADD', w, 700., -350.)), 760., 1150.))
    c = n.mix(sl, c, rock)
    snow = n.math('MULTIPLY', n.rng(n.math('ADD', z, n.math('MULTIPLY_ADD', n.noise(p, .0045, 7, .68), 900., -450.)), 1180., 1420.), n.rng(n.math('ADD', up, n.math('MULTIPLY_ADD', cr, .30, -.15)), .52, .70))
    c = n.mix(snow, c, (.78, .82, .90))
    h = n.math('ADD', n.math('MULTIPLY', forest, n.math('SUBTRACT', 1., tr.outputs[0])), n.math('MULTIPLY', sl, n.math('ADD', st, n.math('MULTIPLY', cr, 1.5))))
    n.surf(c, .92, 0., n.bump(h, .8, 9.), snow=0., spec=.2)
    return n.m


# ================================================================ çimen
def cim_koku(r, p, boy=1.):
    """bıçak kökleri → sabit özellikler"""
    n = len(p)
    cl = np.sin(p[:, 0] * 2.1 + 1.7 * np.sin(p[:, 1] * 1.3)) * np.cos(p[:, 1] * 1.9 + 1.1 * np.sin(p[:, 0] * 1.7))
    h = r.uniform(.13, .36, n) * (1 + .45 * cl) * boy
    tall = r.random(n) < .03
    h[tall] *= 1.9
    a = r.uniform(0, TAU, n)
    return dict(p=p, h=h, a=a, w=r.uniform(.0028, .0062, n) * (1 + .5 * (h > .3)), b=r.uniform(.15, .75, n), r=r.random(n), tall=tall)


NS = 4


def cim_v(k, bend=None):
    """bıçaklar → köşeler. bend [n,2]: rüzgar/basınç yatay eğilmesi (boy oranı)"""
    p, h, a, w = k['p'], k['h'], k['a'], k['w']
    n = len(p)
    s = np.stack([np.cos(a), np.sin(a), 0 * a], -1) * w[:, None]
    lean = np.stack([-np.sin(a), np.cos(a)], -1) * k['b'][:, None]
    if bend is not None:
        lean = lean + bend
    m = np.linalg.norm(lean, axis=1)
    ang = np.arctan(m) * 1.15                     # toplam bükülme açısı
    d = lean / (m[:, None] + 1e-6)
    t = np.linspace(0, 1, NS + 1)
    th = ang[:, None] * t[None] * 1.35
    seg = h[:, None] / NS
    X = np.cumsum(np.c_[np.zeros(n), np.sin((th[:, 1:] + th[:, :-1]) / 2) * seg], 1)
    Z = np.cumsum(np.c_[np.zeros(n), np.cos((th[:, 1:] + th[:, :-1]) / 2) * seg], 1)
    C = np.empty((n, NS + 1, 3))
    C[..., :2] = p[:, None, :2] + d[:, None] * X[..., None]
    C[..., 2] = p[:, None, 2] + Z - .02
    W = (1 - t ** 1.7) ** .8
    L = C[:, :NS] - s[:, None] * W[None, :NS, None]
    R = C[:, :NS] + s[:, None] * W[None, :NS, None]
    return np.concatenate([np.stack([L, R], 2).reshape(n, -1, 3), C[:, NS:]], 1)


def cim_f(n):
    k = 2 * NS + 1
    f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(NS - 1)] + [(2 * NS - 2, 2 * NS - 1, 2 * NS, 2 * NS - 2)]
    return (np.arange(n)[:, None, None] * k + np.array(f)[None]).reshape(-1, 4)


def cim_uv(k):
    t = np.r_[np.repeat(np.arange(NS) / NS, 2), 1.]
    return np.stack(np.broadcast_arrays(t[None], (k['r'] + k['tall'] * 2)[:, None]), -1).reshape(-1, 2)


def mat_cim():
    n = ML.N('s_cim')
    uv = n.sep(n.attr('uv'))
    tall = n.rng(uv[1], 1.2, 1.4)
    r = n.math('FRACT', uv[1])
    p = n.pos()
    big, md = n.noise(p, .10, 5, .6), n.noise(p, .9, 4)
    tip = n.mix(r, (.115, .175, .034), (.215, .245, .062))
    dry = n.mix(r, (.27, .225, .095), (.36, .29, .13))
    k = n.rng(n.math('ADD', n.math('MULTIPLY', n.rng(big, .38, .66), .55), n.math('MULTIPLY', n.rng(r, .70, .95), .75)), .35, .95)
    c = n.mix(n.math('MAXIMUM', k, tall), tip, dry)
    c = n.mix(n.rng(uv[0], .0, .65), n.mix(1., c, (.18, .21, .16), 'MULTIPLY'), c)
    c = n.mix(1., c, n.mix(md, (.75, .75, .75), (1.2, 1.2, 1.2)), 'MULTIPLY')
    bs = n.n('ShaderNodeBsdfPrincipled')
    n.set(bs.inputs['Base Color'], c)
    bs.inputs['Roughness'].default_value, bs.inputs['Specular IOR Level'].default_value = .42, .45
    tl, mx, o = n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial')
    n.set(tl.inputs[0], n.mix(1., c, (1.55, 1.45, .75), 'MULTIPLY'))
    mx.inputs[0].default_value = .45
    n.t.links.new(bs.outputs[0], mx.inputs[1])
    n.t.links.new(tl.outputs[0], mx.inputs[2])
    n.t.links.new(mx.outputs[0], o.inputs[0])
    return n.m


# ================================================================ hava perspektifi
def fog_group():
    n = ML.N('', bpy.data.node_groups.new('Pus', 'ShaderNodeTree'))
    g = n.t
    g.interface.new_socket(name='S', in_out='INPUT', socket_type='NodeSocketShader')
    g.interface.new_socket(name='S', in_out='OUTPUT', socket_type='NodeSocketShader')
    gi, go = n.n('NodeGroupInput'), n.n('NodeGroupOutput')
    geo = n.n('ShaderNodeNewGeometry')
    d = n.n('ShaderNodeCameraData').outputs['View Distance']
    inc = geo.outputs['Incoming']
    z1 = n.sep(geo.outputs['Position'])[2]
    dz = n.math('MULTIPLY', n.sep(inc)[2], d)                    # kamera z - nokta z
    z0 = n.math('ADD', z1, dz)
    HH = 95.
    e0 = n.math('EXPONENT', n.math('DIVIDE', n.math('MULTIPLY', n.math('MAXIMUM', z0, -5.), -1.), HH))
    e1 = n.math('EXPONENT', n.math('DIVIDE', n.math('MULTIPLY', n.math('MAXIMUM', z1, -5.), -1.), HH))
    ad = n.math('ABSOLUTE', dz)
    avg = n.mixf(n.math('GREATER_THAN', ad, 1.), n.math('MULTIPLY', n.math('ADD', e0, e1), .5),
                 n.math('DIVIDE', n.math('MULTIPLY', n.math('ABSOLUTE', n.math('SUBTRACT', e0, e1)), HH), n.math('MAXIMUM', ad, 1.)))
    dens = n.n('ShaderNodeValue')
    dens.label = 'yogunluk'
    dens.outputs[0].default_value = 1.
    tau = n.math('MULTIPLY', d, n.math('ADD', 1 / 14500., n.math('MULTIPLY', avg, 1 / 2000.)))
    tau = n.math('MULTIPLY', tau, dens.outputs[0])
    a = n.math('SUBTRACT', 1., n.math('EXPONENT', n.math('MULTIPLY', tau, -1.)))
    lp = n.n('ShaderNodeLightPath')
    a = n.math('MULTIPLY', a, lp.outputs['Is Camera Ray'])
    mu = n.math('MAXIMUM', n.math('MULTIPLY', n.vm('DOT_PRODUCT', inc, tuple(SUN), out=1), -1.), 0.)
    c = n.mix(n.math('MULTIPLY', n.math('POWER', mu, 6.), .60), (.285, .395, .575), (1.02, .86, .66))
    em, mx = n.n('ShaderNodeEmission'), n.n('ShaderNodeMixShader')
    n.set(em.inputs[0], c)
    em.inputs[1].default_value = 1.0
    n.set(mx.inputs[0], a)
    n.t.links.new(gi.outputs[0], mx.inputs[1])
    n.t.links.new(em.outputs[0], mx.inputs[2])
    n.t.links.new(mx.outputs[0], go.inputs[0])
    return g, dens.outputs[0]


def fog_all(skip=('p_', 'h_', 'v_')):
    """bütün malzemelere hava perspektifi ekle (saydam parçacıklar hariç)"""
    g, dens = fog_group()
    for m in bpy.data.materials:
        if not m.node_tree or m.name.startswith(skip) or m.name in ('a_flame',):
            continue
        t = m.node_tree
        o = next((x for x in t.nodes if x.type == 'OUTPUT_MATERIAL'), None)
        if o is None or not o.inputs[0].links:
            continue
        l = o.inputs[0].links[0]
        src, dst = l.from_socket, o.inputs[0]
        if m.name == 'w_zar':                    # yırtıklar saydam kalsın: pus alfa karışımından önce
            mx = l.from_node
            src, dst = mx.inputs[2].links[0].from_socket, mx.inputs[2]
        x = t.nodes.new('ShaderNodeGroup')
        x.node_tree = g
        t.links.new(src, x.inputs[0])
        t.links.new(x.outputs[0], dst)
    return dens


# ================================================================ gökyüzü
def world(sc):
    w = bpy.data.worlds.new('gok')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes.clear()
    n = ML.N('', w.node_tree)
    exr = os.path.join(TMP, 'gok.exr')
    if not os.path.exists(exr) or os.path.getmtime(exr) < os.path.getmtime(os.path.join(TMP, 'gok.npy')):
        a = np.load(os.path.join(TMP, 'gok.npy')).astype(np.float32)
        im = bpy.data.images.new('gok', a.shape[1], a.shape[0], alpha=True, float_buffer=True)
        im.alpha_mode = 'CHANNEL_PACKED'
        im.pixels.foreach_set(a.ravel())
        im.filepath_raw, im.file_format = exr, 'OPEN_EXR'
        im.save()
        bpy.data.images.remove(im)
    im = bpy.data.images.load(exr)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.colorspace_settings.name = 'Linear Rec.709'
    d = n.vm('NORMALIZE', n.n('ShaderNodeTexCoord').outputs['Generated'])
    s = n.sep(d)
    u = n.math('MULTIPLY_ADD', n.math('ARCTAN2', s[1], s[0]), 1 / TAU, .5)
    v = n.math('DIVIDE', n.math('ARCSINE', n.math('MAXIMUM', s[2], .001)), math.pi / 2)
    t = n.n('ShaderNodeTexImage', extension='EXTEND', interpolation='Linear')
    t.image = im
    n.set(t.inputs[0], n.comb(u, v, 0.))
    sky = n.n('ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False, sun_elevation=SUN_EL, sun_rotation=SUN_AZ, altitude=400., air_density=1.15, aerosol_density=.9, ozone_density=1.6)
    n.set(sky.inputs[0], n.comb(s[0], s[1], n.math('MAXIMUM', s[2], .004)))
    bl = n.vm('SCALE', sky.outputs[0])
    bl.node.inputs['Scale'].default_value = SKY_K
    c = n.vm('ADD', n.vm('MULTIPLY', bl, n.comb(t.outputs[1], t.outputs[1], t.outputs[1])), n.vm('MULTIPLY', t.outputs[0], (BULUT_K,) * 3))
    # güneş çevresi halesi + ufuk pusu
    mu = n.math('MAXIMUM', n.vm('DOT_PRODUCT', d, tuple(SUN), out=1), 0.)
    halo = n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu, 900.), 9.), n.math('ADD', n.math('MULTIPLY', n.math('POWER', mu, 60.), .55), n.math('MULTIPLY', n.math('POWER', mu, 8.), .16)))
    c = n.vm('ADD', c, n.vm('MULTIPLY', n.comb(halo, halo, halo), n.vm('MULTIPLY', (1., .84, .62), n.comb(t.outputs[1], t.outputs[1], t.outputs[1]))))
    hz = n.math('POWER', n.math('SUBTRACT', 1., n.math('MAXIMUM', s[2], 0.)), 22.)
    fc = n.mix(n.math('MULTIPLY', n.math('POWER', mu, 6.), .60), (.285, .395, .575), (1.02, .86, .66))
    c = n.mix(n.math('MULTIPLY', hz, .80), c, fc)
    bg, o = n.n('ShaderNodeBackground'), n.n('ShaderNodeOutputWorld')
    n.set(bg.inputs[0], c)
    n.t.links.new(bg.outputs[0], o.inputs[0])
    w.cycles.sampling_method = 'MANUAL'
    w.cycles.sample_map_resolution = 1024
    return w


SKY_K, BULUT_K = .10, .95


def cycles(sc, samples=96, scale=100, res=(1080, 1920)):
    sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'
    pr.get_devices()
    for d in pr.devices:
        d.use = d.type == 'OPTIX'
    c = sc.cycles
    c.device = 'GPU'
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.adaptive_min_samples = samples, True, .02, 16
    c.use_denoising, c.denoiser = True, 'OPTIX'
    c.denoising_input_passes, c.denoising_prefilter = 'RGB_ALBEDO_NORMAL', 'ACCURATE'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces, c.volume_bounces = 6, 3, 4, 3, 96, 1
    c.sample_clamp_direct, c.sample_clamp_indirect = 30, 5
    c.caustics_reflective = c.caustics_refractive = False
    c.use_light_tree = True
    c.volume_step_rate = 1.5
    c.volume_max_steps = 256
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = *res, scale
    sc.render.fps = 60
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = .5
    sc.render.motion_blur_position = 'START'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = .22
    sc.render.use_persistent_data = False
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 96


def bloom(sc):
    """objektif parlaması + hafif kenar kararması"""
    ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree')
    sc.compositing_node_group = ng
    ng.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    rl, gl, go = ng.nodes.new('CompositorNodeRLayers'), ng.nodes.new('CompositorNodeGlare'), ng.nodes.new('NodeGroupOutput')
    gl.inputs['Type'].default_value = 'Bloom'
    gl.inputs['Threshold'].default_value = 1.6
    gl.inputs['Strength'].default_value = .20
    gl.inputs['Size'].default_value = .55
    ng.links.new(rl.outputs[0], gl.inputs['Image'])
    ng.links.new(gl.outputs[0], go.inputs[0])


# ================================================================ kurulum
ITT, DUS = 0, 1                            # ittifak mavi, düşman kızıl
KC = [(*ML.kcol(k), k / 10) for k in range(8)]
KC[0] = (.018, .058, .165, 0.)                    # ittifak: koyu kraliyet mavisi
KC[1] = (.200, .016, .014, .1)
FIRES, FLAGS, POSTS = [], [], []


def yap(key, g, x, y, a=0., k=0, z=None, s=1.):
    z = gz((x, y)) if z is None else z
    o = obj(ML.build_mesh(key, g, M_YP) if isinstance(g, dict) else g, 'yapi', (x, y, z), a, s, KC[k])
    if isinstance(g, dict):
        ca, sa = math.cos(a), math.sin(a)
        w = lambda p: np.array((x + (ca * p[0] - sa * p[1]) * s, y + (sa * p[0] + ca * p[1]) * s, z + p[2] * s))
        for p, q in g['fires']:
            FIRES.append((w(p), q * s))
        for p, h, _ in g['flags']:
            FLAGS.append((w(p), h * s, k))
        for p, aa in g['posts']:
            POSTS.append((w(p), aa + a, k))
    return o


def kur(sc, orman=True):
    global M_YP, AIR, IMG
    AIR = ML.make_air()
    AIR['Kar'].default_value, AIR['Islak'].default_value = 0., .05
    IMG = ML.heraldry('')
    world(sc)
    sn = bpy.data.lights.new('gunes', 'SUN')
    sn.energy, sn.angle, sn.color = 5.2, math.radians(.6), SUN_C
    so = bpy.data.objects.new('gunes', sn)
    from mathutils import Vector
    so.rotation_euler = Vector(SUN).to_track_quat('Z', 'Y').to_euler()
    coll('isik').objects.link(so)
    # arazi
    my, IC = mat_yer(True), (-34., 34., -30., 38.)
    obj(grid('yer_ic', NEAR, CN, my, DIRT, box=IC), 'arazi')
    obj(grid('yer_yakin', NEAR, CN, my, DIRT, step=3, hole=(IC[0] + .8, IC[1] - .8, IC[2] + .8, IC[3] - .8), sink=.03), 'arazi')
    mu = mat_yer(False)
    obj(grid('yer_orta', MID, CM, mu, None, LN - 3, .10, step=2), 'arazi')
    obj(grid('yer_dag', FAR, CF, mu, None, LM - 40, 1.5, box=(-5200, 5200, -5200, 5200)), 'arazi')
    obj(grid('yer_uzak', FAR, CF, mu, None, 5100, 6., step=2), 'arazi')
    # kaya
    rm = mat_kaya()
    rks = [DG.rockmesh(i, rm) for i in range(9)]
    r = np.random.default_rng(3)
    n = 0
    while n < 330:
        x, y = r.uniform(-125, 125), r.uniform(-62, 210)
        if math.hypot(x, y - 6) < 13 and r.random() < .8 or abs(x) < 6 and y < 0:
            continue
        s = min(1.9, .16 * (1 / (1 - r.random() * .985)) ** .62)
        if abs(x) < 45 and -30 < y < 60:
            s = min(s, .75)
        for q in range(1 if s < .5 else 3):          # irileri küçük kırıklar çevreler
            sx, sy, s2 = (x, y, s) if q == 0 else (x + r.normal(0, s * 1.6), y + r.normal(0, s * 1.6), s * r.uniform(.12, .35))
            obj(rks[r.integers(9)], 'kaya', (sx, sy, gz((sx, sy)) + s2 * .12), (r.normal(0, .3), r.normal(0, .3), r.uniform(0, 6.28)), (s2 * r.uniform(.8, 1.2), s2 * r.uniform(.8, 1.2), s2 * r.uniform(.6, 1.)))
        n += 1
    global ROCKS, RKS
    RKS = rks
    # orman
    if orman:
        bark = ML.N('d_kabuk')
        bark.surf(bark.mix(bark.noise(bark.pos(), 6, 6), (.035, .024, .016), (.105, .074, .050)), .9, 0., bark.bump(bark.noise(bark.vm('MULTIPLY', bark.pos(), (8, 8, 1.2)), 1.5, 6), .7, .04), snow=0.)
        lf = DG.mat_leaf('d_igne', (.014, .030, .012), (.046, .068, .022), snow=0.) if False else mat_igne()
        cams = [DG.conifer(i, [bark.m, lf]) for i in range(6)]
        m = 0
        while m < 5200:
            q = r.random()
            R_, a_ = 95 + 900 * r.random() ** 1.25, r.uniform(0, TAU)
            x, y = R_ * math.sin(a_), R_ * math.cos(a_) + 20
            cl = math.sin(x * .013 + 2 * math.sin(y * .009)) * math.cos(y * .011 + 1.3)
            if cl < -.05 + r.normal(0, .18) or (abs(x) < 85 and y < 330) or (abs(x) < 75 and -190 < y < 0):
                continue
            s = r.uniform(.65, 1.5)
            obj(cams[r.integers(6)], 'orman', (x, y, gz((x, y)) - .2), r.uniform(0, 6.28), (s * r.uniform(.85, 1.1), s * r.uniform(.85, 1.1), s))
            m += 1
    # kale
    M_YP = ML.buildings(IMG)
    WY = -66.
    seg = Y.hat_suru(24, 8.5)
    me = ML.build_mesh('sur', seg, M_YP)
    for x in (-68, -44, 44, 68):
        yap('sur', me, x, WY, 0. if True else 0, ITT, z=gz((x, WY)) - .8)
    for x in (-20, 20):
        yap('sur2', me, x, WY, 0., ITT, z=gz((x, WY)) - .8)
    yap('kapi', Y.hat_kapisi(), 0, WY, KAPI_A, ITT, z=gz((0, WY)) - .4)
    ck = Y.cift_kule()
    for x in (-33, 33, -82, 82):
        yap('cift', ck, x, WY + 1, KAPI_A, ITT, z=gz((x, WY)) - .8)
    ok = Y.okcu_kulesi()
    for x, y in OKCU:
        yap('okcu', ok, x, y, KAPI_A, ITT, z=gz((x, y)) - .25)
    yap('kale', Y.kale(0), 0, -132, KAPI_A, ITT, z=gz((0, -132)) - 1.2)
    return AIR


KAPI_A = 0.
OKCU = [(-17, -31), (18, -33), (-40, -36), (41, -35)]


def mat_kaya():
    n = ML.N('d_kaya')
    p = n.pos()
    a, b, c_ = n.noise(p, .9, 7, .65), n.noise(p, 7, 7, .7), n.noise(p, 34, 5, .7)
    c = n.mix(n.rng(a, .3, .7), (.135, .130, .122), (.30, .285, .262))
    c = n.mix(1., c, n.mix(b, (.50, .50, .50), (1.4, 1.4, 1.4)), 'MULTIPLY')
    lich = n.math('MULTIPLY', n.rng(n.noise(p, 3.1, 6, .7), .56, .64), n.rng(n.up(), .1, .7))
    c = n.mix(n.math('MULTIPLY', lich, .7), c, (.155, .165, .075))
    c = n.mix(n.math('MULTIPLY', n.rng(n.up(), .1, -.4), .6), c, (.055, .045, .034))
    n.surf(c, n.rng(b, .3, .7, .68, .92), 0., n.bump(n.math('ADD', n.math('MULTIPLY', c_, .5), n.math('ADD', b, n.math('MULTIPLY', a, 1.5))), .8, .07), snow=0.)
    return n.m


def mat_igne():
    n = ML.N('d_igne')
    p = n.pos()
    rnd = n.n('ShaderNodeObjectInfo').outputs['Random']
    c = n.mix(n.noise(p, 1.6, 4), (.010, .024, .009), (.040, .062, .018))
    c = n.mix(n.math('MULTIPLY', rnd, .6), c, (.050, .056, .014))
    bs, tl, mx, o = n.n('ShaderNodeBsdfPrincipled'), n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial')
    n.set(bs.inputs['Base Color'], c)
    bs.inputs['Roughness'].default_value = .55
    n.set(tl.inputs[0], n.mix(1., c, (1.6, 1.5, .7), 'MULTIPLY'))
    mx.inputs[0].default_value = .3
    for a, b in ((bs, 1), (tl, 2)):
        n.t.links.new(a.outputs[0], mx.inputs[b])
    n.t.links.new(mx.outputs[0], o.inputs[0])
    return n.m
