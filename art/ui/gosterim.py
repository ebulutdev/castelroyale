# Arayüzün savaş takımı: dövme tunç, deri ve çelikten pişmiş madalyonlar, levhalar, kayışlar → client/assets/ui/gosterim/
#   1) blender -b --factory-startup -P art/ui/gosterim.py -- [parça adları] [--taslak]      ara kareler: art/_tmp/arayuz/
#        parçalar: m_<yetenek|yuz|goz> (madalyon: soğuk + sıcak hâl), l_<levha>, r_<yetenek> (görev kartının resmi), p_<asker> (birlik şeridi)
#   2) python art/ui/gosterim.py paketle [madalyon|levha|resim|kadro]
# Modeller art/gorsel kitaplığıyla kurulur (alan.py uzaklık alanı, malzeme.py PBR); atlı ve askerler oyundaki paketlerin aynısıdır (paketten.py).
# Kumaşın boyanacak yeri maske olarak ayrı pişer: oyun açılınca oyuncunun krallık rengiyle boyanır (client/js/takim.js).
import json, math, os, sys
KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARA = os.path.join(KOK, 'art', '_tmp', 'arayuz'); CIKTI = os.path.join(KOK, 'client', 'assets', 'ui', 'gosterim')
YETENEK = ['warcry', 'shieldwall', 'quake', 'rally', 'breach', 'spear', 'banner', 'doom']
MADALYON = YETENEK + ['yuz', 'goz']
os.makedirs(ARA, exist_ok=True)
try:
    import bpy
except ImportError:
    bpy = None
if bpy:
    sys.path.insert(0, os.path.join(KOK, 'art', 'gorsel'))
    import numpy as np
    from mathutils import Matrix, Vector
    import ag, malzeme as M
    from alan import Alan, elips, kapsul, zincir_, kutu as akutu, yarim, ayna
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ISTEK, TASLAK = [a for a in A if not a.startswith('--')], '--taslak' in A
S = .25                                              # madalyonun yarıçapı (m); biçimler yarıçap biriminde kurulur
KENAR = .86                                          # madalyonun karedeki payı: gerisi gölge ve parıltı


# ================================================================ sahne
def sahne(ornek=160):
    global SC, KOL
    bpy.ops.wm.read_factory_settings(use_empty=True); M._hazir.clear()
    SC = bpy.context.scene; KOL = SC.collection; SC.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = t; p.get_devices()
            for d in p.devices: d.use = d.type != 'CPU'
            SC.cycles.device = 'GPU'; break
        except Exception: pass
    SC.cycles.samples = 40 if TASLAK else ornek; SC.cycles.use_denoising = True; SC.render.film_transparent = True; SC.cycles.max_bounces = 6; SC.cycles.transparent_max_bounces = 96
    SC.render.image_settings.file_format = 'PNG'; SC.render.image_settings.color_mode = 'RGBA'; SC.render.image_settings.compression = 15
    SC.view_settings.view_transform = 'Khronos PBR Neutral'; SC.view_settings.look = 'None'
    w = bpy.data.worlds.new('W'); SC.world = w; w.use_nodes = True
    c = bpy.data.cameras.new('K'); c.type = 'ORTHO'; o = bpy.data.objects.new('K', c); KOL.objects.link(o); SC.camera = o; c.clip_end = 100


def gok(guc=1.0, zemin=.05, sol=(1.0, .93, .82), sag=(.42, .55, .78)):
    """Metalin yansıttığı çevre: sol üstte geniş ışık perdesi, sağ altta soğuk karşı ışık, gerisi loş. Tunç ancak böyle kontrastlı okunur"""
    nt = SC.world.node_tree; N, L = nt.nodes, nt.links; N.clear(); ck = N.new('ShaderNodeOutputWorld'); bg = N.new('ShaderNodeBackground'); L.new(bg.outputs[0], ck.inputs[0]); tc = N.new('ShaderNodeTexCoord')
    def leke(yon, dar, renk, k):
        d = N.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; L.new(tc.outputs['Generated'], d.inputs[0]); d.inputs[1].default_value = Vector(yon).normalized()
        r = N.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; L.new(d.outputs['Value'], r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = dar
        v = N.new('ShaderNodeVectorMath'); v.operation = 'SCALE'; v.inputs[0].default_value = renk; m = N.new('ShaderNodeMath'); m.operation = 'MULTIPLY'; m.inputs[1].default_value = k; L.new(r.outputs[0], m.inputs[0]); L.new(m.outputs[0], v.inputs['Scale']); return v.outputs[0]
    par = [leke((-.55, .65, .62), (.70, .94), sol, 3.2 * guc), leke((.75, -.55, .38), (.80, .96), sag, 1.5 * guc), leke((0, 0, 1), (-.2, 1.0), (.75, .80, .90), .42 * guc), leke((0, .9, .25), (.86, .97), sol, 1.1 * guc)]
    t = None
    for q in par:
        if t is None: t = q; continue
        a = N.new('ShaderNodeVectorMath'); L.new(t, a.inputs[0]); L.new(q, a.inputs[1]); t = a.outputs[0]
    a = N.new('ShaderNodeVectorMath'); L.new(t, a.inputs[0]); a.inputs[1].default_value = (zemin,) * 3; L.new(a.outputs[0], bg.inputs[0])


def isik(ad, tur, yer, guc, renk=(1, 1, 1), boy=.2, hedef=(0, 0, 0)):
    l = bpy.data.lights.new(ad, tur); l.energy, l.color = guc, renk
    if tur == 'AREA': l.size = boy
    elif tur == 'SUN': l.angle = boy
    else: l.shadow_soft_size = boy
    o = bpy.data.objects.new(ad, l); o.location = yer; o.rotation_euler = (Vector(hedef) - Vector(yer)).to_track_quat('-Z', 'Y').to_euler(); KOL.objects.link(o); return o


def isima(ad, renk, guc):
    m = bpy.data.materials.new(ad); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); ck = N.new('ShaderNodeOutputMaterial'); e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = (*renk, 1); e.inputs[1].default_value = guc; L.new(e.outputs[0], ck.inputs[0]); return m


# ---------------------------------------------------------------- malzemeler
TUNC, ALTIN, CELIK, DERI, KEMIK, KUMAS = (.33, .165, .060), (.78, .47, .125), (.56, .57, .60), (.105, .038, .016), (.70, .58, .40), (.72, .72, .72)
MASKE = []                                           # krallık rengiyle boyanan nesneler


def giy(o, ad, renk=None, takim=False, **k):
    """Nesneyi giydir: ad malzeme.py'den; 'tunc' dövme tunç"""
    if ad == 'tunc': M.olcu(o); o.data.materials.clear(); o.data.materials.append(tunc(renk or TUNC, **k))
    elif ad in ('tas', 'kumas'): M.olcu(o); o.data.materials.clear(); o.data.materials.append(tas_mal(renk) if ad == 'tas' else kumas_mal(renk or KUMAS))
    else: M.giydir(o, ad, renk, **k)
    if takim: MASKE.append(o)
    return o


def tunc(renk, cekic=.5, pas=.5, puruz=0.0, sicak=0.0):
    """Dövme tunç: çekiç izi, çukurda yeşile çalan koyu pas, kenarda parlak aşınma. sicak: kızgın (kor) pay"""
    b = M.Dugum('G_tunc'); c1 = b.hucre(b.yer(), 30, 'SMOOTH_F1'); ince = b.gurultu(b.yer(), 150, 5, .7); iri = b.gurultu(b.yer(), 14, 6, .65)
    ao = b.n('ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = .016; ao = ao.outputs['AO']; cukur = b.ara(ao, .30, .92, 1, 0)
    c = b.renk(b.ara(iri, .35, .7), tuple(x * .62 for x in renk), renk)
    pk = b.kis(b.topla(b.carp(cukur, .55 + pas), b.carp(b.ara(iri, .60 - .10 * pas, .74), pas * .8))); c = b.renk(b.carp(pk, .92), c, b.renk(iri, (.030, .026, .015), (.060, .055, .034)))
    pn = b.n('ShaderNodeBevel', samples=6); pn.inputs['Radius'].default_value = .0035; gm = b.n('ShaderNodeNewGeometry'); nk = b.n('ShaderNodeVectorMath', operation='DOT_PRODUCT'); b.koy(nk.inputs[0], pn.outputs[0]); b.koy(nk.inputs[1], gm.outputs['Normal'])
    ken = b.carp(b.ara(nk.outputs['Value'], .992, .88, 0, 1), b.ara(ao, .5, .8), b.ara(ince, .30, .55)); c = b.renk(b.carp(ken, .85), c, tuple(min(1, x * 1.55 + .10) for x in renk))
    b.bsdf('Base Color', c); b.bsdf('Metallic', b.sayi(b.carp(pk, .7), 1.0, .3)); b.bsdf('Roughness', b.kis(b.topla(b.sayi(ken, b.sayi(iri, .40 + puruz, .60 + puruz), .27), b.carp(pk, .32))))
    b.bsdf('Normal', b.kabart(b.topla(b.carp(c1, cekic), b.carp(ince, .10)), .0042, .85))
    if sicak: b.bsdf('Emission Color', b.renk(iri, (1, .16, .02), (1, .42, .08))); b.bsdf('Emission Strength', b.carp(b.ara(iri, .25, .75, .3, 1), sicak))
    return b.m


def tas_mal(renk, isli=0.0):
    """Kırık taş: iri leke, ince gözenek, kırık kenarda açık yüz"""
    b = M.Dugum('G_tas'); iri = b.gurultu(b.yer(), 9, 6, .65); ince = b.gurultu(b.yer(), 70, 6, .7); ao = b.n('ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = .02
    pn = b.n('ShaderNodeBevel', samples=6); pn.inputs['Radius'].default_value = .004; gm = b.n('ShaderNodeNewGeometry'); nk = b.n('ShaderNodeVectorMath', operation='DOT_PRODUCT'); b.koy(nk.inputs[0], pn.outputs[0]); b.koy(nk.inputs[1], gm.outputs['Normal']); ken = b.carp(b.ara(nk.outputs['Value'], .99, .86, 0, 1), b.ara(ince, .32, .55))
    c = b.renk(b.ara(iri, .3, .7), tuple(x * .55 for x in renk), renk); c = b.renk(b.carp(ken, .8), c, tuple(min(1, x * 2.1 + .02) for x in renk)); c = b.renk(b.ara(ao.outputs['AO'], .3, .9, .75, 0), c, (.012, .009, .008))
    b.bsdf('Base Color', c); b.bsdf('Roughness', .86); b.bsdf('Normal', b.kabart(b.topla(iri, b.carp(ince, .45)), .006, .9)); return b.m


def kumas_mal(renk):
    """Kalın yün dokuma: iplik kabartısı, kat yerinde koyulaşma"""
    b = M.Dugum('G_kumas'); u, v = b.uv(); dok = b.topla(b.carp(b.h('SINE', b.carp(u, 2400)), .5), b.carp(b.h('SINE', b.carp(v, 2400)), .5)); g = b.gurultu(b.yer(), 14, 5, .6); ao = b.n('ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = .03
    c = b.renk(b.ara(g, .3, .7), tuple(x * .82 for x in renk), renk); c = b.renk(b.ara(ao.outputs['AO'], .35, .95, .6, 0), c, tuple(x * .25 for x in renk)); b.bsdf('Base Color', c); b.bsdf('Roughness', .82); b.bsdf('Sheen Weight', .25); b.bsdf('Normal', b.kabart(b.topla(b.carp(dok, .3), g), .0012, .6)); return b.m


def nesne(ad, V, F, olc=S, yumusak=True):
    o = ag.koy(ad, np.asarray(V, float), [tuple(int(i) for i in f) for f in F], KOL, None, yumusak); o.scale = (olc,) * 3; bpy.context.view_layer.update(); return o


def keskin(o, aci=40): o.data.set_sharp_from_angle(angle=math.radians(aci)); return o


def alan(ad, kur, lo, hi, vox=.011, duz=1): a = Alan(lo, hi, vox); kur(a); return nesne(ad, *a.ag(duz))


def levha(ad, P, kalin, pah, z=0.0, duz=False, delik=()):
    """2B çokgenden pahlı kalın levha (yarıçap birimi). duz=False: köşeler yumuşak geçer"""
    c = bpy.data.curves.new(ad, 'CURVE'); c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', kalin / 2, pah, 3
    for Q in (P, *delik):
        s = c.splines.new('POLY'); s.points.add(len(Q) - 1); s.use_cyclic_u = True
        for q, (x, y) in zip(s.points, Q): q.co = (x, y, 0, 1)
    o = bpy.data.objects.new(ad, c); KOL.objects.link(o); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    n = bpy.data.objects.new(ad, me); KOL.objects.link(n); n.scale = (S,) * 3; n.location = (0, 0, z * S); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); keskin(n, 32); bpy.context.view_layer.update(); return n


def tasi(o, x=0, y=0, z=0, don=0, egX=0, egY=0, k=1):
    """Nesneyi yerine koy (yarıçap birimi, derece)"""
    o.matrix_world = Matrix.Translation((x * S, y * S, z * S)) @ Matrix.Rotation(math.radians(don), 4, 'Z') @ Matrix.Rotation(math.radians(egX), 4, 'X') @ Matrix.Rotation(math.radians(egY), 4, 'Y') @ Matrix.Scale(S * k, 4); return o


def kutupsal(ad, fn, r0, r1, nr=60, nt=540):
    """Kutupsal yükseklik yüzeyi: fn(r, açı) → z"""
    R = np.linspace(r0, r1, nr); T = np.linspace(0, 2 * np.pi, nt, endpoint=False); rr, tt = np.meshgrid(R, T, indexing='ij'); Z = fn(rr, tt)
    V = np.stack([rr * np.cos(tt), rr * np.sin(tt), Z], -1).reshape(-1, 3); i = np.arange(nr - 1)[:, None] * nt; j = np.arange(nt)[None]; k = (j + 1) % nt
    F = np.stack([i + j, i + nt + j, i + nt + k, i + k], -1).reshape(-1, 4); return nesne(ad, V, F)


ss = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def tepe(x, m, g): return np.exp(-((x - m) / g) ** 2)


# ================================================================ madalyon gövdesi
def govde(sicak=0, demir=False, tohum=1):
    """Çelik kasnak, dövme tunç çember (oluk, perçin, darbe izi), ortası dikişli deri. sicak: çemberin iç oluğunda kor, deride kızıl ışık. demir: ulti için kara demir ve pençeler"""
    g = np.random.default_rng(tohum); D = [(g.uniform(0, 2 * np.pi), g.uniform(.84, .98), g.uniform(.010, .028), g.uniform(.025, .065)) for _ in range(60)]
    def cember(r, t):
        z = .05 + .15 * ss(r, .795, .825) * (1 - ss(r, .965, .998)) - .040 * tepe(r, .925, .016) + .020 * tepe(r, .842, .013)
        for a, m, d, w in D: q = np.hypot((np.angle(np.exp(1j * (t - a)))) * m, r - m); z = z - d * np.exp(-(q / w) ** 2)
        return z + .006 * np.sin(t * 23 + 3 * np.sin(t * 5))
    o = kutupsal('cember', cember, .785, .998, 90, 900); giy(o, 'tunc', (.085, .078, .076) if demir else TUNC, cekic=.8, pas=.40)
    k = kutupsal('kasnak', lambda r, t: .11 - .13 * ss(r, 1.01, 1.045) - .05 * (1 - ss(r, .985, 1.0)), .985, 1.05, 24, 360); giy(k, 'demir', (.040, .040, .045), kir=.1, asinma=.5)
    def deri(r, t):
        x, y = r * np.cos(t), r * np.sin(t); return .035 - .028 * tepe(r, .745, .016) + .020 * ss(r, .765, .80) + .012 * np.sin(x * 7 + 2 * np.sin(y * 5)) * np.sin(y * 6 - 1)
    d = kutupsal('deri', deri, 0.0, .80, 90, 360); giy(d, 'deri', (.105, .024, .010) if sicak else (.055, .020, .010) if not demir else (.020, .012, .010), kir=.12, asinma=.2)
    ip = isima('ip', (1, .46, .06), 1.0) if sicak else None
    for i in range(34):
        a = i / 34 * 2 * math.pi; r = .745; v, n = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)); q, _ = ag.boru('dikis', [(v[0] * r + n[0] * s, v[1] * r + n[1] * s, z) for s, z in ((-.045, .012), (-.028, .036), (.028, .036), (.045, .012))], .0115, KOL, n=8, alt=4); q.scale = (S,) * 3
        bpy.context.view_layer.update()
        if ip: q.data.materials.append(ip)
        else: giy(q, 'kemik', (.36, .24, .12), kir=.3)
    n = 8 if demir else 6
    for i in range(n):
        a = (i + .5) / n * 2 * math.pi
        if demir:                                     # pençe: çemberi dıştan kavrayan sivri demir
            P = [(.80, 0), (.86, .040), (.99, .070), (1.065, .040), (1.075, 0), (1.065, -.040), (.99, -.070), (.86, -.040)]
            q = levha('pence', P, .10, .03); giy(q, 'tunc', ALTIN if sicak else (.40, .21, .07), pas=.35); q.matrix_world = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((0, 0, .20 * S)) @ Matrix.Scale(S, 4)
        q, uv = ag.kure('percin', .044, KOL, bol=4); q.scale = (S, S, S * .8); q.location = (math.cos(a) * .888 * S, math.sin(a) * .888 * S, (.265 if demir else .19) * S); bpy.context.view_layer.update(); giy(q, 'tunc', ALTIN, cekic=.2, pas=.2)
    if sicak: kor = kutupsal('kor', lambda r, t: .10 + 0 * r, .772, .803, 6, 240); kor.data.materials.append(isima('kor', (1, .30, .018), 1.0))


def isiklar(sicak=0):
    gok(1.15 if sicak else 1.0)
    isik('ana', 'AREA', (-.55, .62, .85), 9.5 if not sicak else 11, (1, .93, .82), .26)
    isik('karsi', 'AREA', (.8, -.55, .5), 3.0, (.55, .70, 1) if not sicak else (1, .55, .25), .4)
    if sicak: isik('ates', 'POINT', (0, -.05, .22), .8, (1, .33, .05), .10); isik('ates2', 'AREA', (0, -.6, .25), 2.6, (1, .42, .10), .3)


def cek(ad, en, boy, px, maske=True, yakin=None):
    """en, boy: karenin metresi; px: enin pikseli. Renk ve (varsa) krallık maskesi"""
    cam = SC.camera; cam.data.ortho_scale = max(en, boy); cam.location = (0, 0, 5) if yakin is None else (yakin[0], yakin[1], 5); cam.rotation_euler = (0, 0, 0)
    SC.render.resolution_x, SC.render.resolution_y = px, round(px * boy / en); SC.render.resolution_percentage = 50 if TASLAK else 100
    SC.render.filepath = os.path.join(ARA, ad + '.png'); bpy.ops.render.render(write_still=True)
    if maske and MASKE: maske_cek(ad)
    print('[arayuz] pişti', ad, flush=True)


def maske_cek(ad):
    ak, kara = isima('ak', (1, 1, 1), 1), isima('kara', (0, 0, 0), 1); eski = {}
    def takimli(m):                                  # oyundan gelen birlikte maske takım dokusunun kendisidir (kırpması korunur)
        k = m.copy(); N, L = k.node_tree.nodes, k.node_tree.links; bs = N['Principled BSDF']; t = next(n for n in N if n.type == 'TEX_IMAGE' and '_team' in n.image.name); c = N.new('ShaderNodeVectorMath'); c.operation = 'MULTIPLY'; L.new(t.outputs[0], c.inputs[0]); L.new(t.outputs[0], c.inputs[1])
        for a in ('Base Color', 'Metallic', 'Roughness', 'Normal'):
            for l in list(bs.inputs[a].links): L.remove(l)
        bs.inputs['Base Color'].default_value = (0, 0, 0, 1); bs.inputs['Specular IOR Level'].default_value = 0; L.new(c.outputs[0], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 1; return k
    for o in SC.objects:
        if o.type == 'MESH' and len(o.data.materials): eski[o] = list(o.data.materials); o.data.materials.clear(); o.data.materials.append(takimli(eski[o][0]) if o in MASKE and o.get('kfp') else ak if o in MASKE else kara)
    v, l, n, d, yol = SC.view_settings.view_transform, SC.view_settings.look, SC.cycles.samples, SC.cycles.use_denoising, SC.render.filepath
    SC.view_settings.look = 'None'; SC.view_settings.view_transform = 'Raw'; SC.cycles.samples = 24; SC.cycles.use_denoising = False; SC.render.filepath = os.path.join(ARA, ad + '_m.png'); bpy.ops.render.render(write_still=True)
    SC.view_settings.view_transform, SC.view_settings.look, SC.cycles.samples, SC.cycles.use_denoising, SC.render.filepath = v, l, n, d, yol
    for o, m in eski.items():
        o.data.materials.clear()
        for x in m: o.data.materials.append(x)


# ================================================================ kabartmalar (yarıçap birimi; deri z = .04)
def k_warcry(sicak):
    """Kükreyen aslan başı: koyu tunç yele (saç teli oyuk), altın yüz, çatık kaş, ardına dek açık ağız"""
    def yele(a):
        g = np.random.default_rng(5)
        for kat, (n, r0, r1, z0, z1, w, dev) in enumerate(((17, .40, .90, .12, .05, .115, .20), (15, .36, .74, .24, .14, .105, -.18), (13, .32, .60, .34, .26, .090, .14))):
            for i in range(n):
                t = (i + .5 * (kat % 2)) / n * 2 * math.pi + g.uniform(-.06, .06); L = r1 * g.uniform(.90, 1.04) * (1.0 if math.sin(t) > -.3 else .95)
                P = [((r0 + (L - r0) * q) * math.cos(t + dev * q * q), (r0 + (L - r0) * q) * math.sin(t + dev * q * q), z0 + (z1 - z0) * q + .06 * math.sin(q * math.pi)) for q in np.linspace(0, 1, 7)]
                a.ekle(zincir_(P, [w * q for q in (.72, .92, .95, .82, .60, .33, .05)]), .006)
        a.ekle(elips((0, 0, .10), (.55, .58, .20)), .02)
        def tel(x, y, z): t, r = np.arctan2(y, x), np.hypot(x, y); return .0135 * np.sin(t * 74 + 9 * np.sin(r * 9) + 3 * np.sin(t * 7)) * ss(r, .40, .52) + .006 * np.sin(t * 143 + 14 * r) * ss(r, .4, .5)
        a.kabart(tel)
    o = alan('yele', yele, (-1.0, -1.0, .0), (1.0, 1.0, .50), .0095, 0); giy(o, 'tunc', (.40, .185, .055), cekic=.05, pas=.75); tasi(o, y=.0, k=.96)
    def yuz(a):
        a.ekle(elips((0, .04, .30), (.40, .46, .24)), .03)
        for s in (-1, 1):
            a.ekle(elips((s * .37, .42, .34), (.115, .145, .08)), .02); a.cikar(elips((s * .375, .415, .42), (.058, .085, .055)), .015)
            a.ekle(zincir_([(s * .05, .10, .60), (s * .19, .20, .55), (s * .35, .33, .42)], [.066, .070, .040]), .02); a.ekle(elips((s * .275, -.05, .42), (.145, .12, .12)), .04)     # kaş, elmacık
            a.ekle(elips((s * .125, -.185, .60), (.150, .110, .135)), .03); a.ekle(elips((s * .255, -.30, .44), (.085, .14, .09)), .03)
            a.cikar(elips((s * .185, .085, .575), (.092, .046, .10)), .010)
            for q in range(3): a.cikar(kapsul((s * (.13 + q * .035), -.15 - q * .038, .745 - q * .012), (s * (.24 + q * .02), -.135 - q * .052, .66), .008), .006)     # bıyık çukuru
        a.ekle(zincir_([(0, .36, .48), (0, .14, .60), (0, -.04, .72)], [.085, .078, .095]), .03); a.ekle(elips((0, -.065, .775), (.120, .068, .062)), .015); a.cikar(kapsul((0, -.12, .80), (0, -.22, .76), .012), .008)
        for s in (-1, 0, 1): a.cikar(kapsul((s * .075, .27 + .05 * abs(s), .56), (s * .11, .42, .49), .012), .02)                    # alın kırışığı
        a.cikar(elips((0, -.405, .58), (.205, .185, .30)), .02)
        a.ekle(zincir_([(-.235, -.33, .40), (-.185, -.56, .48), (0, -.655, .52), (.185, -.56, .48), (.235, -.33, .40)], [.055, .066, .080, .066, .055]), .025)
        for s, u in ((-.13, -.80), (-.045, -.90), (.045, -.90), (.13, -.80)): a.ekle(zincir_([(s, -.66, .46), (s * 1.25, (u - .66) / 2, .36), (s * 1.3, u, .22)], [.066, .052, .008]), .012)
        for s in (-1, 1): a.ekle(elips((s * .185, .080, .525), (.050, .036, .034)), .004)
    o = alan('aslan', yuz, (-.62, -.98, .02), (.62, .72, .90), .0085, 1); giy(o, 'tunc', ALTIN, cekic=.10, pas=.62); tasi(o, y=.05, k=.96)
    for s in (-1, 1):
        for (x, y, z), (u, v, w), r in (((.125, -.235, .69), (.112, -.425, .70), .040), ((.105, -.585, .58), (.098, -.445, .62), .032)):
            q, _ = ag.boru('dis', [(s * x, y, z), (s * (x + u) / 2, (y + v) / 2, (z + w) / 2), (s * u, v, w)], [r, r * .72, .004], KOL, n=12); giy(tasi(q, y=.05, k=.96), 'kemik', (.95, .88, .70), kir=.03)
    b = alan('bogaz', lambda a: a.ekle(elips((0, -.40, .37), (.235, .20, .10))), (-.3, -.66, .2), (.3, -.1, .5), .014); tasi(b, y=.05, k=.96)
    if sicak: b.data.materials.append(isima('b', (1, .24, .012), 1.0))
    else: giy(b, 'boya', (.16, .010, .005), kir=.2)
    for s in (-1, 1): q, _ = ag.kure('goz', .034, KOL, bol=3); tasi(q, s * .176, .127, .545); q.data.materials.append(isima('g', (1, .55, .08), 1.2 if sicak else .8))


def kalkan(ad, boy=1.0, takim=True, armali=True, x=0, y=0, z=0, don=0, egY=0, egX=0):
    """Isıtma kalkanı: ahşap üstü boyalı deri, tunç kenar ve perçin, çelik haç kuşak, tunç göbek"""
    n = 180; T = np.linspace(0, 2 * np.pi, n, endpoint=False)
    U = [(-.52, .50), (-.27, .565), (0, .585), (.27, .565), (.52, .50), (.535, .20), (.485, -.10), (.36, -.38), (.19, -.60), (0, -.74), (-.19, -.60), (-.36, -.38), (-.485, -.10), (-.535, .20)]
    Q = np.array(U + U[:1]); d = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]; t = np.linspace(0, d[-1], n, endpoint=False); K = np.stack([np.interp(t, d, Q[:, 0]), np.interp(t, d, Q[:, 1])], 1)
    for _ in range(3): K = (np.roll(K, 1, 0) + 2 * K + np.roll(K, -1, 0)) / 4
    def yuz(s0, s1, h, m=26, ust=0.0):
        s = np.linspace(s0, s1, m)[:, None, None]; P = K[None] * s; kub = .20 * (1 - (P[..., 0] / .60) ** 2) + .03 * (1 - (P[..., 1] / .8) ** 2); Z = kub + h(s[..., 0]) * np.ones(P.shape[:2]); V = np.concatenate([P, Z[..., None]], -1).reshape(-1, 3)
        i = np.arange(m - 1)[:, None] * n; j = np.arange(n)[None]; k = (j + 1) % n; return V, np.stack([i + j, i + n + j, i + n + k, i + k], -1).reshape(-1, 4)
    mt = Matrix.Translation((x * S, y * S, z * S)) @ Matrix.Rotation(math.radians(don), 4, 'Z') @ Matrix.Rotation(math.radians(egY), 4, 'Y') @ Matrix.Rotation(math.radians(egX), 4, 'X') @ Matrix.Scale(S * boy, 4)
    def ko(o): o.matrix_world = mt @ o.matrix_world_yerel if hasattr(o, 'matrix_world_yerel') else mt; bpy.context.view_layer.update(); return o
    P = [giy(ko(nesne(ad + '_yuz', *yuz(0.0, .90, lambda s: 0 * s))), 'boya' if takim else 'ahsap', KUMAS if takim else None, takim=takim, kir=.10, asinma=.25)]
    P.append(giy(ko(nesne(ad + '_kenar', *yuz(.855, 1.0, lambda s: .012 + .055 * ss(s, .855, .885) * (1 - ss(s, .965, 1.0)) - .10 * ss(s, .985, 1.0), 26))), 'tunc', ALTIN if armali else TUNC, cekic=.35, pas=.35))
    def serit(ad2, Pl, kal, mal, renk=None):                      # yüzeye oturan kuşak
        o = levha(ad2, Pl, .02, .012); me = o.data; V = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
        import bmesh as bmm; bm = bmm.new(); bm.from_mesh(me)
        for _ in range(3): bmm.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .05], cuts=1)
        for v in bm.verts: v.co.z += .20 * (1 - (v.co.x / .60) ** 2) + .03 * (1 - (v.co.y / .8) ** 2) + kal
        bm.to_mesh(me); bm.free(); return giy(ko(o), mal, renk, **(dict(cekic=.4, pas=.3) if mal == 'tunc' else dict(kir=.12, asinma=.4)))
    if armali:
        w = .058; P.append(serit(ad + '_dik', [(-w, .50), (w, .50), (w, -.60), (0, -.655), (-w, -.60)], .014, 'celik', CELIK)); P.append(serit(ad + '_yat', [(-.465, .05 + w), (.465, .05 + w), (.455, .05 - w), (-.455, .05 - w)], .012, 'celik', CELIK))
    def koy(o, px, py, pz, k=1): o.matrix_world = mt @ Matrix.Translation((px, py, pz)) @ Matrix.Scale(k, 4); bpy.context.view_layer.update(); return o
    if armali:
        g, _, _ = ag.donel(ad + '_gobek', [(.19, .0), (.185, .035), (.135, .045), (.128, .06), (.105, .13), (.055, .175), (0, .19)], KOL, n=64); P.append(giy(koy(g, 0, .05, .225, 1.05), 'tunc', ALTIN, cekic=.35, pas=.25))
        for a in range(6): q, _ = ag.kure('p', .018, KOL, bol=3); P.append(giy(koy(q, .165 * math.cos(a * math.pi / 3), .05 + .165 * math.sin(a * math.pi / 3), .262), 'celik', CELIK))
    for i in range(14):
        c = K[int((i + .5) / 14 * n) % n] * .925; q, _ = ag.kure('p', .021, KOL, bol=3); P.append(giy(koy(q, c[0], c[1], .20 * (1 - (c[0] / .6) ** 2) + .03 + .062), 'celik', CELIK))
    return P


def k_shieldwall(sicak):
    kalkan('sol', .86, armali=False, x=-.40, y=.02, z=.05, don=10, egY=-24); kalkan('sag', .86, armali=False, x=.40, y=.02, z=.05, don=-10, egY=24)
    kalkan('on', 1.10, x=0, y=.045, z=.24, egX=-6)


def tas_plaka(ad, P, z, kalin=.16, egX=0, egY=0, tohum=0, renk=(.150, .112, .082)):
    o = levha(ad, P, kalin, .028); m = np.mean(P, 0); import bmesh as bmm; bm = bmm.new(); bm.from_mesh(o.data)
    for _ in range(3): bmm.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .06], cuts=1, use_grid_fill=True)
    from mathutils import noise
    for v in bm.verts: q = noise.noise_vector(v.co * 5 + Vector((tohum, tohum * 2, 0))) * .030 + noise.noise_vector(v.co * 17 + Vector((tohum, 0, 0))) * .012; v.co += q
    bm.to_mesh(o.data); bm.free(); keskin(o, 38)
    o.matrix_world = Matrix.Translation((m[0] * S, m[1] * S, z * S)) @ Matrix.Rotation(math.radians(egX), 4, 'X') @ Matrix.Rotation(math.radians(egY), 4, 'Y') @ Matrix.Scale(S, 4) @ Matrix.Translation((-m[0], -m[1], 0)); bpy.context.view_layer.update()
    return giy(o, 'tas', renk)


def yarik(merkez, n, r, tohum, ic=.10, alt=-90, ust=270):
    """Merkezden dışa açılan yarıklı taş dilimleri (aralarından kor görünür)"""
    g = np.random.default_rng(tohum); A_ = np.linspace(alt, ust, n + 1) + np.r_[0, g.uniform(-9, 9, n - 1), 0]; O = []
    for i in range(n):
        a, b = math.radians(A_[i] + 3.4), math.radians(A_[i + 1] - 3.4); R = [r * g.uniform(.88, 1.06) for _ in range(4)]; w = np.linspace(a, b, 4); i0 = ic * g.uniform(.8, 1.5)
        P = [(merkez[0] + i0 * math.cos((a + b) / 2), merkez[1] + i0 * math.sin((a + b) / 2))] + [(merkez[0] + q * math.cos(t), merkez[1] + q * math.sin(t)) for q, t in zip(R, w)]
        m = (a + b) / 2; O.append(tas_plaka(f'tas{i}', P, .13 + .03 * g.uniform(), .15, egX=-math.sin(m) * -9, egY=-math.cos(m) * 9, tohum=tohum + i))
    return O


def kor_zemin(r, sicak, merkez=(0, 0), z=.055, guc=None):
    m = bpy.data.materials.new('korz'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); ck = N.new('ShaderNodeOutputMaterial'); e = N.new('ShaderNodeEmission'); L.new(e.outputs[0], ck.inputs[0]); tc = N.new('ShaderNodeTexCoord'); g = N.new('ShaderNodeTexNoise'); L.new(tc.outputs['Object'], g.inputs[0]); g.inputs['Scale'].default_value = 5
    rp = N.new('ShaderNodeValToRGB'); L.new(g.outputs[0], rp.inputs[0]); E_ = rp.color_ramp.elements; E_[0].position, E_[1].position = .30, .72; E_[0].color, E_[1].color = (.85, .10, .004, 1), (1, .46, .05, 1); L.new(rp.outputs[0], e.inputs[0]); e.inputs[1].default_value = guc if guc is not None else (1.05 if sicak else .7)
    o = kutupsal('korz', lambda q, t: z + 0 * q, 0, r, 4, 64); o.location = (merkez[0] * S, merkez[1] * S, 0); o.data.materials.append(m); return o


def k_quake(sicak):
    """Yere inen savaş çekici, altında ışınsal yarılan toprak"""
    kor_zemin(.60, sicak, (0, -.20)); yarik((0, -.20), 9, .60, 3, .13)
    # Baş: köşeleri kırık çelik kütle, iki ucunda tunç bilezik, yüzde kabartma
    bas = lambda x, en: [(-en, -.19), (-en + .05, -.235), (en - .05, -.235), (en, -.19), (en, .19), (en - .05, .235), (-en + .05, .235), (-en, .19)]
    G = Matrix.Translation((.02 * S, -.02 * S, .50 * S)) @ Matrix.Rotation(math.radians(-24), 4, 'Z') @ Matrix.Rotation(math.radians(-30), 4, 'X') @ Matrix.Scale(S * 1.12, 4)
    def ko(o): o.matrix_world = G @ o.matrix_basis if False else G; bpy.context.view_layer.update(); return o
    o = ko(levha('bas', bas(0, .40), .40, .035)); giy(o, 'celik_dovme', (.44, .45, .47), kir=.10, asinma=.9)
    for s in (-1, 1):
        q = levha('bilezik', [(s * .28, -.262), (s * .40, -.262), (s * .425, -.23), (s * .425, .23), (s * .40, .262), (s * .28, .262)], .45, .022); giy(ko(q), 'tunc', ALTIN, cekic=.5, pas=.3)
    q = levha('kabara', [(0, .15), (.13, 0), (0, -.15), (-.13, 0)], .46, .03); giy(ko(q), 'tunc', ALTIN, cekic=.2, pas=.3)
    q, _ = ag.boru('sap', [(0, .20, 0), (0, .60, 0), (0, 1.02, 0)], [.062, .056, .060], KOL, n=20); giy(ko(q), 'ahsap', (.25, .13, .058), eksen=1, kir=.1)
    for y in (.30, .92):
        q, _ = ag.boru('halka', [(0, y - .045, 0), (0, y, 0), (0, y + .045, 0)], [.078, .084, .078], KOL, n=24); giy(ko(q), 'tunc', ALTIN, pas=.3)
    for i in range(7):
        y = .42 + i * .055; q, _ = ag.boru('sarim', [(.063 * math.cos(t), y + .03 * t / 6.283, .063 * math.sin(t)) for t in np.linspace(0, 6.283, 14)], .017, KOL, n=8, alt=2); giy(ko(q), 'deri', (.12, .045, .02))


def k_rally(sicak):
    """Savaş borusu: kıvrılan boynuz, tunç ağızlık ve bilezikler, kayışında küçük flama"""
    T = np.linspace(0, 1, 60); a = np.radians(205 + 175 * T); Rx = .62 - .02 * T; P = np.stack([Rx * np.cos(a) - .01, .64 * np.sin(a) + .27 + .12 * T, .20 + .18 * T], 1)
    r = .050 + .215 * T ** 1.55; pr = r + .006 * np.sin(T * 60) * (1 - T)
    o, uv = ag.boru('boynuz', P.tolist(), (pr * (1 + .0 * T)).tolist(), KOL, n=36, alt=2, kapak=False); giy(tasi(o, 0, 0, .06), 'kemik', (.80, .66, .44), kir=.22)
    def halka(t, gen, kalin, renk=ALTIN, uz=.05):
        i = int(t * 59); j = max(1, min(58, i)); d = Vector(P[j + 1] - P[j - 1]).normalized(); c = Vector(P[i]); q, _ = ag.boru('halka', [c - d * uz, c - d * uz * .5, c + d * uz * .5, c + d * uz], [r[i] + kalin * .4, r[i] + kalin, r[i] + kalin, r[i] + kalin * .4], KOL, n=36); giy(tasi(q, 0, 0, .06), 'tunc', renk, cekic=.35, pas=.35)
    halka(.30, 0, .026); halka(.62, 0, .032, uz=.06); halka(.02, 0, .030, uz=.06)
    d = Vector(P[-1] - P[-3]).normalized(); c = Vector(P[-1]); q, _ = ag.boru('agiz', [c - d * .10, c - d * .02, c + d * .06, c + d * .095, c + d * .085, c - d * .02], [r[-1] + .012, r[-1] + .030, r[-1] + .062, r[-1] + .055, r[-1] + .02, r[-1] - .03], KOL, n=48, kapak=False); giy(tasi(q, 0, 0, .06), 'tunc', ALTIN, cekic=.5, pas=.3)
    ic, _ = ag.boru('ic', [c - d * .25, c + d * .03], [r[-1] * .55, r[-1] * .99], KOL, n=36); tasi(ic, 0, 0, .06); ic.data.materials.append(isima('i', (1, .30, .02), .9)) if sicak else giy(ic, 'boya', (.02, .012, .008))
    # Flama: borunun karnından sarkar
    def kumas(u, v):
        x = (u - .5) * .52 * (1 - .10 * v); y = -.02 - v * .60 + .10 * abs(u - .5) * 2 * 0; kes = .16 * max(0, 1 - abs(u - .5) * 3.4) * v ** 3 * 1.5; return (x + .03 * math.sin(v * 6), y + kes, .20 + .045 * math.sin(u * 10 + v * 3) * (.3 + v))
    f, uv = ag.yuzey('flama', kumas, 40, 40, KOL, kalin=.012); giy(tasi(f, .03, -.12, .04, k=1.0), 'kumas', KUMAS, takim=True)
    for x in (-.24, .24):
        q, _ = ag.boru('serit', [kumas(.5 + x / .52 * s, v)[:2] + (kumas(.5 + x / .52 * s, v)[2] + .016,) for v, s in zip(np.linspace(0, .97, 12), np.ones(12))], .017, KOL, n=8, alt=2); giy(tasi(q, .03, -.12, .04, k=1.0), 'tunc', ALTIN, cekic=.1, pas=.1)
    q, _ = ag.boru('kiris', [(-.31, 0, .20), (0, 0, .22), (.31, 0, .20)], .032, KOL, n=14); giy(tasi(q, .03, -.12, .04, k=1.0), 'tunc', ALTIN, pas=.2)
    for s in (-1, 1): q, _ = ag.boru('kayis', [(s * .26 + .03, -.12, .24), (s * .40, .02, .26), (s * .50, .13, .24)], .020, KOL, n=8); giy(tasi(q), 'deri', (.16, .06, .025))


def atli(sicak, klip, an, yon, olcek, x, y, z, egim, kirp=.795, tasan=None, basik=1.0):
    """Oyundaki komutanın kendisi (dokusuyla), kabartma gibi madalyona yatırılmış. kirp: çemberin içinde kalan yarıçap; tasan(x, y): kırpılmadan çemberin üstüne taşan yer (düğüm kurar)"""
    from paketten import Birlik
    b = Birlik('commander', os.path.join(KOK, 'client', 'assets', 'fp'), kol=KOL, takim=(.45, .45, .45)); b.poz(b.kare(klip, an), math.radians(yon)); o = b.o
    o.matrix_world = Matrix.Translation((x * S, y * S, z * S)) @ Matrix.Diagonal((1, 1, basik, 1)) @ Matrix.Rotation(math.radians(egim), 4, 'X') @ Matrix.Scale(S * olcek, 4); bpy.context.view_layer.update()
    m = o.data.materials[0]; nt = m.node_tree; N, L = nt.nodes, nt.links; bs = N['Principled BSDF']; g = N.new('ShaderNodeNewGeometry'); a = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Position'], a.inputs[0])
    def mt(op, p, q): n = N.new('ShaderNodeMath'); n.operation = op; [(L.new(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v)) for i, v in enumerate((p, q))]; return n.outputs[0]
    X, Y = mt('DIVIDE', a.outputs[0], S), mt('DIVIDE', a.outputs[1], S); r = mt('POWER', mt('ADD', mt('MULTIPLY', X, X), mt('MULTIPLY', Y, Y)), .5); gor = mt('LESS_THAN', r, kirp)
    if tasan: gor = mt('MAXIMUM', gor, tasan(mt, X, Y, r))
    L.new(gor, bs.inputs['Alpha']); MASKE.append(o); o['kfp'] = 1; return b


def k_spear(sicak):
    """Gök Mızrağı: geniş çelik temren, tunç boğaz, sarılı sap; çevresinde dallanan yıldırım"""
    G = Matrix.Translation((.0, .0, .34 * S)) @ Matrix.Rotation(math.radians(-45), 4, 'Z') @ Matrix.Rotation(math.radians(7), 4, 'X') @ Matrix.Scale(S * 1.02, 4)
    def ko(o): o.matrix_world = G; bpy.context.view_layer.update(); return o
    n = 40; V = []; F = []
    for i in range(n + 1):                           # temren: ortası sırtlı yaprak
        s = i / n; y = .16 + s * .86; w = .215 * (math.sin(min(1, s * 1.9 + .13) * math.pi / 2) if s < .30 else ((1 - s) / .70) ** .80) + .001; w = max(w, .001); h = .070 * (1 - s) ** .5 + .004
        V += [(-w, y, 0), (-w * .55, y, h * .42), (0, y, h), (w * .55, y, h * .42), (w, y, 0), (0, y, -h)]
    for i in range(n):
        for k in range(6): F.append((i * 6 + k, i * 6 + (k + 1) % 6, i * 6 + 6 + (k + 1) % 6, i * 6 + 6 + k))
    o = nesne('temren', V, F, yumusak=True); keskin(o, 14); giy(ko(o), 'celik', (.70, .72, .76), kir=.03, asinma=.3)
    q, _ = ag.boru('bogaz', [(0, -.06, 0), (0, .02, 0), (0, .10, 0), (0, .20, 0)], [.075, .085, .066, .050], KOL, n=24); giy(ko(q), 'tunc', ALTIN, cekic=.4, pas=.3)
    q, _ = ag.boru('sap', [(0, -1.0, 0), (0, -.5, 0), (0, 0, 0)], [.046, .052, .054], KOL, n=20); giy(ko(q), 'ahsap', (.28, .15, .065), eksen=1, kir=.1)
    for y in (-.62, -.93): q, _ = ag.boru('h', [(0, y - .04, 0), (0, y, 0), (0, y + .04, 0)], [.062, .072, .062], KOL, n=20); giy(ko(q), 'tunc', ALTIN, pas=.3)
    for i in range(8): q, _ = ag.boru('s', [(.055 * math.cos(t), -.52 + i * .05 + .03 * t / 6.283, .055 * math.sin(t)) for t in np.linspace(0, 6.283, 14)], .016, KOL, n=8, alt=2); giy(ko(q), 'boya', KUMAS, takim=True, kir=.1)
    y_ = isima('yil', (.58, .80, 1.0), 1.5 if sicak else 1.0); g = np.random.default_rng(4)
    def dal(a, b, w, der=0):
        P = [np.array(a, float), np.array(b, float)]; L = np.linalg.norm(P[1] - P[0])
        for k in range(3):                           # orta nokta kaydırma: keskin köşeli kırık yol
            Q = [P[0]]
            for p, q in zip(P, P[1:]): t = q - p; n_ = np.array([-t[1], t[0], 0]); Q += [(p + q) / 2 + n_ * g.uniform(.12, .30) * g.choice((-1, 1)), q]
            P = Q
        m = len(P); q, _ = ag.boru('yil', [tuple(p) for p in P], [w * (1 - .80 * t) for t in np.linspace(0, 1, m)], KOL, n=6, alt=1); tasi(q); q.data.materials.append(y_)
        if der < 1:
            for t in (3, 5): e = P[t] + np.r_[(P[m - 1] - P[0])[:2] * .42 + g.normal(0, .13, 2), 0]; dal(P[t], e, w * .55, 1)
    for a, b in (((.18, .40, .44), (-.52, .52, .24)), ((.42, .12, .44), (.40, -.60, .24)), ((.02, .10, .44), (-.62, -.02, .24)), ((.02, -.14, .44), (-.02, -.66, .24)), ((.52, .28, .44), (.70, -.16, .30))): dal(a, b, .023)


def k_banner(sicak):
    """Dikili sancak: temrenli direk, dalgalanan çatal kumaş, altın saçak, üstünde kale arması; dibinde ezilmiş toprak"""
    G = lambda o, **k: tasi(o, -.36, 0, .30, don=-4, **k)
    q, _ = ag.boru('direk', [(0, -.74, 0), (0, 0, 0), (0, .66, 0)], [.040, .038, .036], KOL, n=18); giy(G(q), 'ahsap', (.26, .14, .06), eksen=1)
    o = levha('uc', [(0, .30), (.085, .10), (.05, 0), (-.05, 0), (-.085, .10)], .03, .02); o.matrix_world = Matrix.Translation((-.36 * S + math.sin(math.radians(4)) * .64 * S, .62 * S, .31 * S)) @ Matrix.Rotation(math.radians(-4), 4, 'Z') @ Matrix.Scale(S, 4); giy(o, 'tunc', ALTIN, pas=.2)
    dz = lambda u, v: .10 * math.sin(u * 7.2 + v * 1.2) * (.25 + u)
    def kumas(u, v):
        x = .03 + u * .98; y = .56 - v * .66 * (1 - .10 * u) + .07 * math.sin(u * 5.2 + .6) * u - .05 * u; x -= .24 * u ** 6 * max(0, 1 - abs(v - .5) * 2.0); return (x, y, dz(u, v))
    f, _ = ag.yuzey('kumas', kumas, 90, 40, KOL, kalin=.014); giy(G(f), 'kumas', KUMAS, takim=True)
    for v in (.035, .965): q, _ = ag.boru('sacak', [(lambda p: (p[0], p[1], p[2] + .012))(kumas(u, v)) for u in np.linspace(0, .985, 26)], .024, KOL, n=8, alt=2); giy(G(q), 'tunc', ALTIN, cekic=.1, pas=.1)
    q, _ = ag.boru('sacak', [(lambda p: (p[0] - .012, p[1], p[2] + .012))(kumas(.995, v)) for v in np.linspace(.03, .97, 22)], .024, KOL, n=8, alt=2); giy(G(q), 'tunc', ALTIN, cekic=.1, pas=.1)
    # Kale arması (oyundaki armayla aynı biçim), kumaşın dalgasına oturur
    K = [(-.13, -.17), (-.045, -.17), (-.045, -.07), (.045, -.07), (.045, -.17), (.13, -.17), (.13, -.13), (.105, -.10), (.105, .055), (.145, .085), (.145, .175), (.085, .175), (.085, .125), (.03, .125), (.03, .175), (-.03, .175), (-.03, .125), (-.085, .125), (-.085, .175), (-.145, .175), (-.145, .085), (-.105, .055), (-.105, -.10), (-.13, -.13)]
    o = levha('arma', [(x * 1.25, y * 1.25) for x, y in K], .018, .010); import bmesh as bmm; bm = bmm.new(); bm.from_mesh(o.data)
    for _ in range(3): bmm.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .04], cuts=1)
    for v in bm.verts: X = v.co.x + .43; v.co = Vector((X, v.co.y + .245, v.co.z + dz((X - .03) / .98, .5) + .030))
    bm.to_mesh(o.data); bm.free(); giy(G(o), 'tunc', ALTIN, cekic=.15, pas=.15)
    g = np.random.default_rng(3)
    for i in range(9): a = g.uniform(0, 6.28); r = g.uniform(.03, .20); h = g.uniform(.07, .13); q = ag.kutu('tas', (h, h * .8, h * .7), KOL, pah=h * .2, bol=1, puruz=h * .25, tohum=i, frekans=6); tasi(q, -.31 + r * math.cos(a) * 1.5, -.70 + r * math.sin(a) * .6, .16, don=g.uniform(0, 90), egX=20); giy(q, 'tas', (.17, .12, .08))


def k_doom(sicak):
    """Kıyamet: toprağa saplanmış koca kılıç; çevresinde iç içe üç halka hâlinde kalkıp yarılan yer ve aralarından fışkıran kor (üç dalga)"""
    MZ, EG = (0, -.30), 46; kor_zemin(.62, sicak, (0, -.22), z=.055, guc=1.1 if sicak else .05); g = np.random.default_rng(12)
    T = Matrix.Translation((MZ[0] * S, MZ[1] * S, .16 * S)) @ Matrix.Rotation(math.radians(-EG), 4, 'X')
    for k, (r0, r1, n, yuk) in enumerate(((.17, .36, 7, .18), (.47, .69, 11, .12), (.80, 1.02, 15, .06))):
        A_ = np.linspace(0, 360, n + 1) + g.uniform(-7, 7) + np.r_[g.uniform(-6, 6, n), 0]; A_[-1] = A_[0] + 360
        for i in range(n):
            pay = 2.2 / (r0 + .2) * .7; a, b = A_[i] + pay, A_[i + 1] - pay; w = np.radians(np.linspace(a, b, 5)); d_ = lambda r, lo, hi: [((r * g.uniform(lo, hi)) * math.cos(t), (r * g.uniform(lo, hi)) * math.sin(t)) for t in w]
            P = d_(r1, .95, 1.05) + d_(r0, .93, 1.08)[::-1]; m = math.radians((a + b) / 2); rm = (r0 + r1) / 2; c = (rm * math.cos(m), rm * math.sin(m))
            wx, wy = c[0] + MZ[0], c[1] * math.cos(math.radians(EG)) + MZ[1]
            if math.hypot(wx, wy) > .80: continue
            o = tas_plaka(f'h{k}{i}', P, yuk, .15, tohum=k * 20 + i, renk=(.085, .066, .056)); eg = 26 - 6 * k
            o.matrix_world = T @ Matrix.Translation((c[0] * S, c[1] * S, yuk * S)) @ Matrix.Rotation(math.radians(eg), 4, Vector((math.sin(m), -math.cos(m), 0))) @ Matrix.Scale(S, 4) @ Matrix.Translation((-c[0], -c[1], 0)); bpy.context.view_layer.update()
    for i in range(12):                              # savrulan parçalar
        t = g.uniform(.15, math.pi - .15); r = g.uniform(.45, .78); h = g.uniform(.05, .10); q = ag.kutu('parca', (h, h * .8, h * .7), KOL, pah=h * .2, bol=1, puruz=h * .3, tohum=i, frekans=6); tasi(q, r * math.cos(t), MZ[1] + r * math.sin(t) * .9, .34, don=g.uniform(0, 90), egX=30); giy(q, 'tas', (.10, .075, .06))
    G = Matrix.Translation((0, 0, .52 * S)) @ Matrix.Rotation(math.radians(4), 4, 'Z') @ Matrix.Rotation(math.radians(-10), 4, 'X') @ Matrix.Scale(S, 4)
    def ko(o): o.matrix_world = G; bpy.context.view_layer.update(); return o
    n = 30; V = []; F = []
    for i in range(n + 1):                           # namlu: oluklu, sırtlı; ucu toprakta
        q = i / n; y = .46 - q * .80; w = .118 * (1 - .28 * q); V += [(-w, y, 0), (-w * .55, y, .034), (-w * .22, y, .030), (0, y, .016), (w * .22, y, .030), (w * .55, y, .034), (w, y, 0), (0, y, -.03)]
    for i in range(n):
        for k in range(8): F.append((i * 8 + k, i * 8 + (k + 1) % 8, i * 8 + 8 + (k + 1) % 8, i * 8 + 8 + k))
    o = nesne('namlu', V, F); keskin(o, 12); giy(ko(o), 'celik', (.74, .75, .78), kir=.02, asinma=.4)
    q, _ = ag.boru('siper', [(-.33, .50, -.01), (-.22, .485, .01), (0, .50, .02), (.22, .485, .01), (.33, .50, -.01)], [.050, .046, .062, .046, .050], KOL, n=20); giy(ko(q), 'tunc', ALTIN, cekic=.3, pas=.3)
    for s in (-1, 1): q, _ = ag.kure('u', .062, KOL, bol=4); q.matrix_world = G @ Matrix.Translation((s * .335, .50, -.01)); giy(q, 'tunc', ALTIN, cekic=.3, pas=.3)
    q, _ = ag.boru('kabza', [(0, .52, .01), (0, .68, .01), (0, .84, .01)], [.052, .056, .046], KOL, n=18); giy(ko(q), 'deri', (.13, .030, .016), kir=.05)
    for i in range(7): q, _ = ag.boru('tel', [(.056 * math.cos(t), .55 + i * .04 + .03 * t / 6.283, .01 + .056 * math.sin(t)) for t in np.linspace(0, 6.283, 14)], .008, KOL, n=6, alt=2); giy(ko(q), 'tunc', ALTIN, cekic=0, pas=.1)
    q, _ = ag.kure('topuz', .092, KOL, bol=5); q.matrix_world = G @ Matrix.Translation((0, .90, .01)) @ Matrix.Diagonal((1, 1, .8, 1)); giy(q, 'tunc', ALTIN, cekic=.3, pas=.3)
    q, _ = ag.kure('tas', .046, KOL, bol=4); q.matrix_world = G @ Matrix.Translation((0, .90, .065)); q.data.materials.append(isima('yakut', (1, .10, .02), 1.0 if sicak else .35))
    if sicak: isik('krater', 'POINT', (0, MZ[1] * S, .22), 1.6, (1, .28, .03), .05)


def k_breach(sicak):
    """Yarma: zırhlı at başı ve ileri uzanan flamalı mızrak (oyundaki komutanın atı)"""
    atli(sicak, *BR)


def k_yuz(sicak): atli(sicak, 'idle', .1, 180 + 26, 3.3, -.05, -4.66, .30, -90, basik=.5, tasan=lambda mt, X, Y, r: mt('MULTIPLY', mt('GREATER_THAN', Y, .45), mt('LESS_THAN', r, 1.02)))
def k_goz(sicak):
    """Komutanın gözü: kapalı büyük miğfer; siperin yarığından bakan kor gibi iki göz"""
    def kur(a):
        a.ekle(elips((0, .22, .10), (.60, .50, .52)), .02); a.ekle(akutu((0, -.18, .02), (.52, .46, .30), .28), .10); a.ekle(elips((0, -.20, .10), (.575, .60, .50)), .05)
        a.ekle(kapsul((0, .68, .30), (0, -.70, .52), .05, .07), .10)                                     # önde sırt
        for s in (-1, 1):
            a.cikar(akutu((s * .285, .10, .55), (.205, .052, .40), .03), .012)                          # göz yarığı
            for i in range(3):
                for j in range(3 - (i > 1)): a.cikar(elips((s * (.17 + j * .115), -.24 - i * .115, .60), (.030, .042, .40)), .006)
    o = alan('migfer', kur, (-.72, -.84, -.02), (.72, .80, .76), .0095, 1); giy(o, 'celik', (.60, .61, .64), kir=.10, asinma=.6)
    ic = alan('ic', lambda a: a.ekle(elips((0, .0, .10), (.50, .60, .34))), (-.6, -.7, -.1), (.6, .7, .5), .02); giy(ic, 'boya', (.010, .006, .005), kir=0)
    def yuk(x, y):
        v, k, *_ = o.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1))); return k.z if v else .2
    def serit(P, w):                                                                                   # miğferin yüzüne perçinli tunç kuşak
        q, _ = ag.boru('kusak', [(x, y, yuk(x, y) + .004) for x, y in P], w, KOL, n=12, alt=2); tasi(q); return giy(q, 'tunc', ALTIN, cekic=.35, pas=.3)
    serit([(0, y) for y in np.linspace(.66, -.74, 22)], .058); serit([(x, .205) for x in np.linspace(-.565, .565, 26)], .040); serit([(x, -.005) for x in np.linspace(-.565, .565, 26)], .036)
    for x, y in [(s * k, .205) for s in (-1, 1) for k in (.16, .30, .44)] + [(s * k, -.005) for s in (-1, 1) for k in (.16, .30, .44)] + [(0, y) for y in (.50, .35, -.16, -.32, -.48, -.62)]: q, _ = ag.kure('p', .021, KOL, bol=3); tasi(q, x, y, yuk(x, y) + .045); giy(q, 'celik', CELIK)
    for s in (-1, 1):
        q, _ = ag.kure('goz', .062, KOL, bol=4); tasi(q, s * .245, .098, .455); q.data.materials.append(isima('g', (1, .34, .02), 1.1 if sicak else .75))
        q, _ = ag.kure('bebek', .026, KOL, bol=4); tasi(q, s * .240, .098, .505); q.data.materials.append(isima('g2', (1, .80, .36), 1.6 if sicak else 1.1))


BR = ('run', .35, -90 - 35, 2.5, -1.72, -2.74, .34, -90, .80, lambda mt, X, Y, r: mt('MULTIPLY', mt('MULTIPLY', mt('GREATER_THAN', X, .40), mt('GREATER_THAN', Y, -.10)), mt('LESS_THAN', r, 1.16)))


# ================================================================ levhalar (ölçüler ekrandaki piksel; kare 2 kat çözünürlükte pişer)
PX = .0021
def dik(w, h, r, n=8, cx=0, cy=0, pay=0):
    """Köşesi yuvarlak dikdörtgen çokgeni"""
    w, h = w / 2 - pay, h / 2 - pay; r = max(.5, r - pay); return [(cx + sx * (w - r) + r * math.cos(a), cy + sy * (h - r) + r * math.sin(a)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in np.radians(np.linspace(a0, a0 + 90, n))]


def plev(ad, P, kalin, pah, z=0, delik=()):
    k = PX / S; return levha(ad, [(x * k, y * k) for x, y in P], kalin * k, pah * k, z * k, delik=[[(x * k, y * k) for x, y in q[::-1]] for q in delik])


def pkure(x, y, z, r, mal='tunc', renk=None, basik=.7):
    q, _ = ag.kure('p', r * PX, KOL, bol=4); q.scale = (1, 1, basik); q.location = (x * PX, y * PX, z * PX); bpy.context.view_layer.update(); return giy(q, mal, renk or (ALTIN if mal == 'tunc' else CELIK), **(dict(cekic=.2, pas=.2) if mal == 'tunc' else {}))


def pboru(P, r, mal='tunc', renk=None, n=12, **k):
    q, _ = ag.boru('b', [(x * PX, y * PX, z * PX) for x, y, z in P], r * PX if np.isscalar(r) else [v * PX for v in r], KOL, n=n, alt=2, kapak=True); return giy(q, mal, renk, **k)


def pderi(w, h, r, z=4, renk=(.024, .0095, .0050), cx=0, cy=0, dalga=1.2, ad='deri', **k):
    """Kabarık deri yüzey: kenarı çökük, hafif dalgalı"""
    nx, ny = max(12, int(w / 3)), max(12, int(h / 3))
    def fn(u, v):
        x, y = (u - .5) * w, (v - .5) * h; e = min(w / 2 - abs(x), h / 2 - abs(y)); return ((cx + x) * PX, (cy + y) * PX, (z + 3.0 * (1 - math.exp(-e / 7)) + dalga * math.sin(x * .055 + 2 * math.sin(y * .04)) * math.sin(y * .062 + 1)) * PX)
    q, _ = ag.yuzey(ad, fn, nx, ny, KOL); return giy(q, 'deri', renk, **(dict(kir=.12, asinma=.2) | k))


def dikis(P, bosluk=11, boy=6.5, r=1.25, z=8, renk=(.42, .28, .14), kapali=True):
    """Çokgen boyunca kalın iplik dikişi"""
    Q = np.array(P + P[:1] if kapali else P, float); L = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]; n = max(1, round(L[-1] / bosluk)); f = lambda t: np.array([np.interp(t % L[-1] if kapali else np.clip(t, 0, L[-1]), L, Q[:, i]) for i in (0, 1)])
    for i in range(n):
        c = (i + .5) * L[-1] / n; pboru([(*f(c - boy / 2), z - 2.2), (*f(c - boy / 4), z), (*f(c + boy / 4), z), (*f(c + boy / 2), z - 2.2)], r, 'kemik', renk, n=8, kir=.3)


def cita(w, h, r, en, z=0, kalin=12, renk=TUNC, ad='cita', **k):
    """Dövme çerçeve: dış çıta + iç ince kordon"""
    giy(plev(ad, dik(w, h, r), kalin * .5, en * .44, z, [dik(w, h, r, pay=en)]), 'tunc', renk, **(dict(cekic=.7, pas=.40) | k)); giy(plev(ad + 'k', dik(w, h, r, pay=en - .6), kalin * .72, 1.0, z, [dik(w, h, r, pay=en + 2.2)]), 'tunc', ALTIN, cekic=.15, pas=.25)


def zemin_demir(w, h, r): giy(plev('demir', dik(w, h, r), 8, 2.0, -10), 'demir', (.040, .040, .045), kir=.1, asinma=.5)


def kose(w, h, k, z=8, renk=ALTIN, percin=True, ic=6):
    """Köşebent: üç dilimli kavrama, ortasında perçin"""
    for sx in (-1, 1):
        for sy in (-1, 1):
            P = [(0, 0), (k, 0), (k + ic * .5, -ic * .9), (k, -ic * 1.8), (k * .62, -ic * 1.7), (k * .50, -k * .50), (ic * 1.7, -k * .62), (ic * 1.8, -k), (ic * .9, -k - ic * .5), (0, -k)]
            Q = [(sx * (x - w / 2), sy * (y + h / 2)) for x, y in P]; Q = Q if sx * sy > 0 else Q[::-1]; giy(plev('kose', Q, 3.4, 2.6, z), 'tunc', renk, cekic=.6, pas=.40)
            if percin: pkure(sx * (k * .27 - w / 2), sy * (h / 2 - k * .27), z + 3.4, k * .125, 'celik')


def l_levha(sicak=0):
    zemin_demir(316, 96, 12); pderi(296, 76, 8, 2); cita(310, 90, 10, 7.5, 5, 10); dikis(dik(310, 90, 10, pay=16), z=6.5); kose(314, 94, 26, 10); return 320, 100


def l_cerceve(sicak=0):
    zemin_demir(232, 232, 44); pderi(196, 196, 30, 1, (.090, .018, .006) if sicak else (.024, .0095, .0050)); cita(228, 228, 42, 15, 5, 14)
    if sicak: q = plev('kor', dik(228, 228, 42, pay=16), 3, .5, 5, [dik(228, 228, 42, pay=23)]); q.data.materials.append(isima('k', (1, .33, .02), 1.0))
    else: dikis(dik(228, 228, 42, pay=27), 13, 8, 1.7, 6)
    for sx in (-1, 1):
        for sy in (-1, 1): pkure(sx * 93, sy * 93, 11, 7)
    for x, y in ((0, 106.5), (0, -106.5), (106.5, 0), (-106.5, 0)): pkure(x, y, 11, 5)
    return 240, 240


def l_kart(sicak=0):
    zemin_demir(314, 314, 16); pderi(290, 290, 12, 1, (.028, .011, .0055)); cita(308, 308, 14, 11, 5, 12); dikis(dik(308, 308, 14, pay=20), 12, 7, 1.4, 7); kose(312, 312, 46, 12, ic=10); return 320, 320


def l_kayis(sicak=0):
    """Deri kayış: üstü yazı alanı, altında tunç kenarlı oluk (içine kızgın demir oturur), ucunda tunç dil"""
    P = [(-140, -34), (118, -34), (142, -14), (150, 0), (142, 14), (118, 34), (-140, 34)]; giy(plev('kayis', P[::1], 9, 3.0, 0), 'deri', (.050, .018, .008), kir=.12, asinma=.35)
    dikis([(-146, 27), (112, 27)], 11, 6.5, 1.25, 6.5, kapali=False); dikis([(-146, -27.5), (112, -27.5)], 11, 6.5, 1.25, 6.5, kapali=False)
    giy(plev('dil', [(112, -37), (124, -37), (146, -16), (155, 0), (146, 16), (124, 37), (112, 37), (120, 0)], 7, 2.2, 5), 'tunc', ALTIN, cekic=.5, pas=.35); pkure(134, 0, 10, 5, 'celik')
    giy(plev('oluk', dik(236, 17, 7, cx=-10, cy=-13), 6, 1.8, 5, [dik(228, 9, 4, cx=-10, cy=-13)]), 'tunc', TUNC, cekic=.4, pas=.3); giy(plev('dip', dik(230, 11, 4, cx=-10, cy=-13), 2, .3, 4.4), 'demir', (.02, .018, .018), kir=0); return 320, 80


def l_tus(sicak=0):
    zemin_demir(58, 54, 11); giy(plev('govde', dik(54, 50, 10), 12, 3.4, 4), 'tunc', TUNC, cekic=.4, pas=.35); giy(plev('yuz', dik(45, 41, 8, cy=1), 10, 2.6, 9), 'kemik', (.86, .74, .52), kir=.14); return 64, 60


def l_cubuk(sicak=0):
    """Can oluğu: iki ucu tunç başlıklı çelik yatak"""
    giy(plev('dip', dik(300, 30, 8), 4, 1, -2), 'demir', (.016, .014, .016), kir=.1); cita(312, 44, 12, 7, 5, 11, (.20, .19, .19)); 
    for s in (-1, 1):
        giy(plev('baslik', [(s * 158, -22), (s * 158, 22), (s * 146, 24), (s * 136, 18), (s * 140, 0), (s * 136, -18), (s * 146, -24)][::s], 8, 2.2, 8), 'tunc', ALTIN, cekic=.5, pas=.3); pkure(s * 149, 0, 13, 4.5, 'celik')
    return 320, 52


def l_etiket(sicak=0):
    """İsim levhası: uçları sivri, tunç kenarlı koyu deri"""
    P = lambda k: [(-98 - k, 0), (-86 - k * .4, 18 + k), (86 + k * .4, 18 + k), (98 + k, 0), (86 + k * .4, -18 - k), (-86 - k * .4, -18 - k)][::-1]
    giy(plev('alt', P(6), 7, 2.4, 0, [P(-1)]), 'tunc', TUNC, cekic=.5, pas=.35); giy(plev('deri', P(1), 5, .6, 0), 'deri', (.150, .034, .009) if sicak else (.022, .009, .005), kir=.1, asinma=.2)
    if sicak: q = plev('kor', P(0), 3, .5, 4, [P(-3.2)]); q.data.materials.append(isima('k', (1, .42, .05), 1.0))
    return 220, 56


def l_halka(sicak=0):
    """Küçük haritanın halkası: çelik kasnak, tunç çember, dört yönde pençe"""
    R = 120 * PX / S
    o = kutupsal('halka', lambda r, t: (.03 + .09 * ss(r, .875, .895) * (1 - ss(r, .965, .985)) - .028 * tepe(r, .930, .011)) * R, .868, 1.0, 60, 900); o.scale = (R * S, R * S, S); bpy.context.view_layer.update(); giy(o, 'tunc', TUNC, cekic=.7, pas=.4)
    k = kutupsal('kasnak', lambda r, t: (.05 - .06 * ss(r, 1.01, 1.03)) * R, .98, 1.035, 16, 360); k.scale = (R * S, R * S, S); bpy.context.view_layer.update(); giy(k, 'demir', (.04, .04, .045), kir=.1, asinma=.5)
    for i in range(24):
        a = i / 24 * 2 * math.pi
        if i % 6: pkure(111.6 * math.cos(a), 111.6 * math.sin(a), 13, 2.6)
    for i in range(4):
        q = plev('pence', [(-9, 8), (-13, 0), (-9, -10), (0, -15), (9, -10), (13, 0), (9, 8), (0, 12)][::-1], 8, 2.4, 0); a = i * math.pi / 2; q.matrix_world = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((0, 113 * PX, 15 * PX)) @ Matrix.Scale(S, 4); giy(q, 'tunc', ALTIN, cekic=.4, pas=.3)
    return 256, 256


def l_rozet(sicak=0):
    """Sayı rozeti: tunç kenarlı koyu mine; ortası uzar"""
    giy(plev('cember', dik(52, 38, 19), 7, 2.6, 2, [dik(44, 30, 15)]), 'tunc', ALTIN, cekic=.5, pas=.3); giy(plev('mine', dik(47, 33, 16.5), 5, 1.4, 0), 'boya', (.030, .012, .006), kir=.05); return 56, 42


def l_muhur(sicak=0):
    """Yuvarlak mühür (yapı bedeli, bölük): tunç çember, ortasında kızıl deri"""
    D = lambda r: [(r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)]
    giy(plev('cember', D(34), 7, 3.0, 2, [D(25)]), 'tunc', TUNC, cekic=.7, pas=.35); giy(plev('ic', D(27.5), 6, 1.2, 3, [D(24)]), 'tunc', ALTIN, cekic=.2, pas=.2); giy(plev('mine', D(28), 5, .8, 0), 'deri', (.085, .012, .008), kir=.1, asinma=.2)
    for i in range(8): pkure(29.6 * math.cos(i * math.pi / 4 + .39), 29.6 * math.sin(i * math.pi / 4 + .39), 7, 2.3)
    return 74, 74


def l_sec(sicak=0):
    """Kutu seçimi: dört dövme köşebent, ortada çivi"""
    for sx in (-1, 1):
        for sy in (-1, 1):
            P = [(30, 30), (30, 8), (25, 5), (20, 8), (20, 20), (8, 20), (5, 25), (8, 30)]; Q = [(sx * x, sy * y) for x, y in P]; giy(plev('kose', Q if sx * sy < 0 else Q[::-1], 8, 2.8, 2), 'tunc', ALTIN, cekic=.5, pas=.25)
    pkure(0, 0, 4, 8, 'tunc', ALTIN); return 68, 68


def l_ok(sicak=0): giy(plev('ok', [(-15, 9), (15, 9), (11, 0), (0, -13), (-11, 0)][::-1], 8, 2.6, 2), 'tunc', ALTIN, cekic=.4, pas=.3); return 40, 32


def l_kor(sicak=0):
    """Kızgın demir çubuk: ucu akkor, dibi kızıl"""
    m = bpy.data.materials.new('kor'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); ck = N.new('ShaderNodeOutputMaterial'); e = N.new('ShaderNodeEmission'); L.new(e.outputs[0], ck.inputs[0]); tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sp.inputs[0]); g = N.new('ShaderNodeTexNoise'); L.new(tc.outputs['Object'], g.inputs[0]); g.inputs['Scale'].default_value = 26; g.inputs['Detail'].default_value = 5
    t = N.new('ShaderNodeMath'); t.operation = 'ADD'; L.new(sp.outputs[0], t.inputs[0]); q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY_ADD'; L.new(g.outputs[0], q.inputs[0]); q.inputs[1].default_value, q.inputs[2].default_value = .5, -.25; L.new(q.outputs[0], t.inputs[1])
    rp = N.new('ShaderNodeValToRGB'); L.new(t.outputs[0], rp.inputs[0]); E_ = rp.color_ramp.elements; E_[0].position, E_[1].position = 0, 1; E_[0].color, E_[1].color = (.62, .055, .004, 1), (1, .88, .55, 1); k = E_.new(.55); k.color = (1, .27, .012, 1); k = E_.new(.86); k.color = (1, .55, .08, 1)
    ko = N.new('ShaderNodeLayerWeight'); ko.inputs[0].default_value = .5; mx = N.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; L.new(rp.outputs[0], mx.inputs[0]); mr = N.new('ShaderNodeMapRange'); L.new(ko.outputs['Facing'], mr.inputs[0]); mr.inputs[3].default_value, mr.inputs[4].default_value = 1.05, .40; L.new(mr.outputs[0], mx.inputs['Scale']); L.new(mx.outputs[0], e.inputs[0])
    q, _ = ag.boru('cubuk', [(-128 * PX, 0, 0), (0, 0, 0), (120 * PX, 0, 0), (127 * PX, 0, 0)], [8.2 * PX, 8.2 * PX, 8.2 * PX, 4 * PX], KOL, n=24); q.data.materials.append(m); return 256, 16


def l_deste(sicak=0):
    """Yapı kartı: deri alan, altında isim yeri; tepesinde perçinli tunç kaş"""
    zemin_demir(230, 306, 20); pderi(206, 282, 14, 1); cita(226, 302, 18, 13, 5, 13); giy(plev('ara', [(-102, -92), (102, -92), (102, -101), (-102, -101)][::-1], 7, 2.4, 5), 'tunc', TUNC, cekic=.6, pas=.4)
    dikis(dik(182, 220, 12, cy=22), 12, 7, 1.4, 6.5); kose(230, 306, 40, 12, ic=8); giy(plev('kas', [(-34, 158), (34, 158), (28, 134), (0, 126), (-28, 134)][::-1], 5, 2.6, 13), 'tunc', ALTIN, cekic=.5, pas=.35); pkure(0, 144, 18, 6.5, 'celik'); return 241, 320


def l_dugme(sicak=0):
    """Komut düğmesi: tunç kasnakta kabarık deri (sıcak: kızıl deri, içinde kor çizgi), iki ucunda perçin"""
    w, h, r = 216, 68, 13; zemin_demir(w + 2, h + 2, r + 1); pderi(w - 14, h - 14, 8, 3, (.135, .026, .010) if sicak else (.052, .021, .0085), dalga=.8, kir=.10, asinma=.35); cita(w, h, r, 6.5, 5, 11, ALTIN if sicak else TUNC)
    if sicak: q = plev('kor', dik(w, h, r, pay=7), 3, .5, 6, [dik(w, h, r, pay=9.6)]); q.data.materials.append(isima('k', (1, .33, .02), .8))
    else: dikis(dik(w, h, r, pay=12.5), 10, 6, 1.1, 7)
    for s in (-1, 1): pkure(s * (w / 2 - 3.6), 0, 11, 4.4, 'celik')
    return 224, 76


def l_plaka(sicak=0):
    """Asıl komut (yükselt): bütünü dövme tunç, kenarı parlak kordon, dört köşesi perçinli"""
    w, h, r = 216, 68, 13; zemin_demir(w + 2, h + 2, r + 1); giy(plev('yuz', dik(w - 10, h - 10, 9), 9, 2.4, 2), 'tunc', (.30, .088, .018), cekic=1.0, pas=.45); cita(w, h, r, 6.5, 5, 11, ALTIN)
    for sx in (-1, 1):
        for sy in (-1, 1): pkure(sx * (w / 2 - 13), sy * (h / 2 - 13), 9, 3.4, 'celik')
    return 224, 76


def l_sergi(sicak=0):
    """Yapı sergisi: tunç kasnakta güneş vurmuş güderi fon, önünde yapının oturduğu taş eşik (sıcak: gelecek seviye; fon altın, içinde kor çizgi)"""
    w, h, r = 208, 176, 20; zemin_demir(w + 4, h + 4, r + 2); pderi(w - 16, h - 16, 12, -2, (.33, .170, .046) if sicak else (.205, .125, .062), dalga=.9, kir=.10, asinma=.12)
    for i, (x, en) in enumerate(((-66, 60), (1, 70), (68, 60))): giy(plev(f'esik{i}', dik(en, 40, 4, cx=x, cy=-60), 9, 3.2, 1.5), 'tas', (.40, .33, .24) if sicak else (.27, .24, .20))
    cita(w, h, r, 10, 9, 15, ALTIN if sicak else TUNC)
    if sicak: q = plev('kor', dik(w, h, r, pay=11), 3, .5, 10, [dik(w, h, r, pay=14.4)]); q.data.materials.append(isima('k', (1, .42, .05), 1.0))
    for sx in (-1, 1):
        for sy in (-1, 1): pkure(sx * (w / 2 - 9), sy * (h / 2 - 9), 17, 4.6, 'celik')
    return 216, 184


LEVHA = ['levha', 'cerceve', 'cerceve_s', 'kart', 'kayis', 'tus', 'cubuk', 'etiket', 'etiket_s', 'halka', 'ok', 'kor', 'deste', 'rozet', 'sec', 'muhur', 'dugme', 'dugme_s', 'plaka', 'sergi', 'sergi_s']
def levha_pisir(ad):
    k, _, h = ad.partition('_'); sahne(); MASKE.clear(); w, y = globals()['l_' + k](1 if h == 's' else 0); isiklar(0)
    for o in SC.objects:                              # madalyondan geniş parçada ışık yanda sönmesin: uzaktan ve büyük
        if o.type == 'LIGHT': o.location = [v * 4 for v in o.location]; o.data.energy *= 9; o.data.size *= 3.2
    cek('l_' + ad, w * PX, y * PX, w * 2, maske=False)


def madalyon(ad):
    for sicak in (0, 1):
        sahne(); MASKE.clear(); govde(sicak, demir=ad == 'doom', tohum=MADALYON.index(ad) + 1); globals()['k_' + ad](sicak); isiklar(sicak)
        cek(f'm_{ad}_{"s" if sicak else "n"}', 2 * S * 1.05 / KENAR, 2 * S * 1.05 / KENAR, 512)


# ================================================================ görev kartının resimleri: oyundaki askerlerle küçük sahneler (560 × 236)
UFUK = (.6, .3, .12)
def gok_resim(ufuk=(.62, .30, .12), tepe=(.035, .045, .075), guc=1.0):
    global UFUK
    UFUK = tuple(u * guc for u in ufuk)
    nt = SC.world.node_tree; N, L = nt.nodes, nt.links; N.clear(); ck = N.new('ShaderNodeOutputWorld'); bg = N.new('ShaderNodeBackground'); L.new(bg.outputs[0], ck.inputs[0]); tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sp.inputs[0])
    g = N.new('ShaderNodeTexNoise'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2.2, 2.2, 7); L.new(tc.outputs['Generated'], mp.inputs[0]); L.new(mp.outputs[0], g.inputs[0]); g.inputs['Detail'].default_value = 7; g.inputs['Scale'].default_value = 1.6
    m = N.new('ShaderNodeMath'); m.operation = 'MULTIPLY_ADD'; L.new(g.outputs[0], m.inputs[0]); m.inputs[1].default_value = .42; m.inputs[2].default_value = -.21; t = N.new('ShaderNodeMath'); L.new(sp.outputs[2], t.inputs[0]); L.new(m.outputs[0], t.inputs[1])
    rp = N.new('ShaderNodeValToRGB'); L.new(t.outputs[0], rp.inputs[0]); E_ = rp.color_ramp.elements; E_[0].position, E_[1].position = 0, .42; E_[0].color, E_[1].color = (*ufuk, 1), (*tepe, 1); k = E_.new(.15); k.color = (*(.50 * u + .50 * w for u, w in zip(ufuk, tepe)), 1); L.new(rp.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = guc


def yer(yarik=None, renk=(.105, .070, .042), guc=1.5):
    """Çiğnenmiş toprak. yarik: (merkez x, y, yarıçap, halkalar) → çatlaklarından kor ışıyan yer"""
    b = M.Dugum('G_yer'); P = b.n('ShaderNodeNewGeometry').outputs['Position']; iri = b.gurultu(P, 1.6, 6, .6); ince = b.gurultu(P, 14, 6, .7); cak = b.hucre(P, 22, 'F1'); c = b.renk(b.ara(iri, .3, .7), tuple(x * .5 for x in renk), renk); c = b.renk(b.carp(b.ara(ince, .55, .75), .7), c, (.085, .10, .030)); b.bsdf('Base Color', c); b.bsdf('Roughness', .92); yuk = b.topla(b.topla(b.carp(iri, 1.4), b.carp(ince, .35)), b.carp(b.ara(cak, .05, .30, 1, 0), .16))
    if yarik:
        N, L = b.m.node_tree.nodes, b.m.node_tree.links; mx, my, R, H = yarik; sp = N.new('ShaderNodeSeparateXYZ'); L.new(P, sp.inputs[0])
        def mt(op, p, q=0.0): n = N.new('ShaderNodeMath'); n.operation = op; [(L.new(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v)) for i, v in enumerate((p, q))]; return n.outputs[0]
        dx, dy = mt('SUBTRACT', sp.outputs[0], mx), mt('SUBTRACT', sp.outputs[1], my); r = mt('POWER', mt('ADD', mt('MULTIPLY', dx, dx), mt('MULTIPLY', dy, dy)), .5); r2 = mt('ADD', r, mt('MULTIPLY', mt('SUBTRACT', b.gurultu(P, 2.6, 4, .6), .5), .5))
        v = N.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = 1.9; bz = N.new('ShaderNodeVectorMath'); g = N.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = 3; L.new(P, g.inputs[0]); L.new(P, bz.inputs[0]); sc = N.new('ShaderNodeVectorMath'); sc.operation = 'SCALE'; L.new(g.outputs['Color'], sc.inputs[0]); sc.inputs['Scale'].default_value = .35; L.new(sc.outputs[0], bz.inputs[1]); L.new(bz.outputs[0], v.inputs[0])
        cat = b.carp(b.ara(v.outputs[0], .012, .075, 1, 0), b.ara(r, R * .55, R, 1, 0))
        for h in H: cat = mt('MAXIMUM', cat, b.ara(mt('ABSOLUTE', mt('SUBTRACT', r2, h)), .02, .10, 1, 0))
        b.bsdf('Emission Color', b.renk(cat, (.9, .06, .002), (1, .42, .05))); b.bsdf('Emission Strength', b.carp(cat, guc)); yuk = b.topla(yuk, b.carp(cat, -2.2))
    b.bsdf('Normal', b.kabart(yuk, .05, .9)); q = nesne('yer', [(-60, -8, 0), (60, -8, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], 1); q.data.materials.append(b.m)
    # Uzaklık sisi: yer ufka doğru göğün rengine karışır; ardında sırt sırta tepeler ve orman karaltısı
    N, L = b.m.node_tree.nodes, b.m.node_tree.links; ck = next(n for n in N if n.type == 'OUTPUT_MATERIAL'); bs = ck.inputs[0].links[0].from_socket; mx = N.new('ShaderNodeMixShader'); e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = (*(u * .80 for u in UFUK), 1); sp2 = N.new('ShaderNodeSeparateXYZ'); L.new(P, sp2.inputs[0]); mr = N.new('ShaderNodeMapRange'); L.new(sp2.outputs[1], mr.inputs[0]); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[4].default_value = 1.5, 20, .92; L.new(mr.outputs[0], mx.inputs[0]); L.new(bs, mx.inputs[1]); L.new(e.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], ck.inputs[0])
    g = np.random.default_rng(7)
    for uz, yuks, pay, sivri in ((44, 4.6, .74, 0), (32, 2.9, .50, 0), (22, 1.35, .30, 1)):
        x = np.linspace(-40, 40, 500); h = yuks * (.62 + .22 * np.sin(x * .19 + uz) + .12 * np.sin(x * .43 + uz * 2)) + (np.abs(g.normal(size=500)) * .30 + .55 * np.abs(np.sin(x * 2.6 + 2 * np.sin(x * .7)))) * sivri * .8; V = [(a, uz, -1) for a in x] + [(a, uz, b) for a, b in zip(x, h)]; k = nesne('tepe', V, [(i, i + 1, 501 + i, 500 + i) for i in range(499)], 1); k.data.materials.append(isima('t', tuple(u * pay + .012 * (1 - pay) for u in UFUK), 1))
    return q


def er(tur, klip, t, x, y, yon, dost=True, z=0, devir=(0, 0), secim=(0, 0, 0, 0), don='doru'):
    """Oyundaki asker; yon derece: 180 kameraya, -90 sağa bakar. devir: öne/yana yatma (savrulan). Düşman kara giyer: hiçbir krallık rengiyle karışmaz"""
    from paketten import Birlik
    b = Birlik(tur, os.path.join(KOK, 'client', 'assets', 'fp'), kol=KOL, takim=(.45, .45, .45) if dost else (.016, .015, .018), secim=secim, don=don); b.poz(b.kare(klip, t), 0); o = b.o
    o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yon), 4, 'Z') @ Matrix.Rotation(math.radians(devir[0]), 4, 'X') @ Matrix.Rotation(math.radians(devir[1]), 4, 'Y')
    if dost: MASKE.append(o); o['kfp'] = 1
    return o


def ok_(p, yon, boy=.62):
    """Kalın gövdeli, tüylü ok"""
    y = Vector(yon).normalized(); p = Vector(p); G = p - y * boy; q, _ = ag.boru('ok', [tuple(G), tuple(p - y * .06)], .0085, KOL, n=8); giy(q, 'ahsap', (.34, .19, .08)); q, _ = ag.boru('ucu', [tuple(p - y * .075), tuple(p - y * .05), tuple(p)], [.006, .021, .002], KOL, n=8); giy(q, 'celik', CELIK)
    q, _ = ag.boru('tuy', [tuple(G), tuple(G + y * .03), tuple(G + y * .12)], [.006, .026, .008], KOL, n=3, alt=1); giy(q, 'kemik', (.85, .80, .70))


def simsek(a, b, w, tohum, kol=5):
    g = np.random.default_rng(tohum); m = isima('yil', (.62, .82, 1.0), 9)
    def dal(a, b, w, der):
        P = [np.array(a, float), np.array(b, float)]
        for k in range(4):
            Q = [P[0]]
            for p, q in zip(P, P[1:]): L = np.linalg.norm(q - p); Q += [(p + q) / 2 + g.normal(0, .13, 3) * L * (1, .4, .5), q]
            P = Q
        n = len(P); q, _ = ag.boru('yil', [tuple(p) for p in P], [w * (1 - .55 * t) for t in np.linspace(0, 1, n)], KOL, n=6, alt=1); q.data.materials.append(m)
        if der < 1:
            for i in range(kol): j = g.integers(3, n - 3); L = np.linalg.norm(P[-1] - P[0]); dal(P[j], P[j] + (P[-1] - P[0]) * .22 + g.normal(0, .18, 3) * L * (1, .3, .4), w * .4, 1)
    dal(a, b, w, 0)


def kamera(yer_, hedef, mercek=50):
    c = SC.camera; c.data.type = 'PERSP'; c.data.lens = mercek; c.location = yer_; c.rotation_euler = (Vector(hedef) - Vector(yer_)).to_track_quat('-Z', 'Y').to_euler(); c.data.dof.use_dof = True; c.data.dof.focus_distance = (Vector(hedef) - Vector(yer_)).length; c.data.dof.aperture_fstop = 1.6


def toz(n, x, y, z, yay, r, tohum, renk=(.30, .20, .12)):
    """Savrulan toprak parçaları"""
    g = np.random.default_rng(tohum)
    for i in range(n): h = r * g.uniform(.4, 1.3); q = ag.kutu('parca', (h, h * .8, h * .7), KOL, pah=h * .2, bol=1, puruz=h * .3, tohum=i, frekans=6); q.location = (x + g.normal() * yay, y + g.normal() * yay * .7, max(.02, z * g.uniform(.1, 1.6))); q.rotation_euler = g.uniform(0, 6, 3); giy(q, 'tas', renk)


def gunes(guc=5.5, renk=(1, .72, .42), yon=(-2.2, 2.0, 1.5), dolgu=26, dolgu_renk=(.75, .82, 1)):
    isik('gunes', 'SUN', yon, guc, renk, .04); isik('dolgu', 'AREA', (1.6, -4.5, 3.2), dolgu * 5, dolgu_renk, 2.5, (0, 0, .6)); isik('on', 'AREA', (-3.2, -3.4, 2.6), dolgu * 6, (1, .86, .68), 1.6, (0, 0, .7))


KAM_ = dict(warcry=((0, -5.9, .95), (.05, 0, 1.08), 44), banner=((.1, -5.7, .95), (.1, 0, 1.06), 44), doom=((0, -6.3, 1.25), (0, 0, 1.05), 42), quake=((0, -5.8, 1.55), (0, 0, .86), 44), breach=((.15, -5.8, .95), (.28, 0, .88), 44), spear=((-.05, -6.0, 1.15), (.05, 0, .98), 43), rally=((.1, -5.4, 1.1), (.15, 0, .80), 43), shieldwall=((-.1, -4.2, .92), (0, 0, .66), 44))
def r_warcry():
    gok_resim((.80, .26, .07)); yer(); gunes(7); er('commander', 'skill', .30, -.05, .1, -128)
    for i, (x, y, yon, t) in enumerate(((-1.15, -.25, -150, .5), (-1.75, .45, -140, .42), (-.95, .85, -150, .6), (1.05, -.30, 158, .48), (1.62, .40, 150, .56), (.85, .95, 160, .40), (-2.35, -.1, -140, .52), (2.25, -.05, 145, .5))): er('soldier', 'roar', t, x, y, yon)
    isik('kor', 'POINT', (0, .9, .5), 60, (1, .38, .08), .4)


def r_shieldwall():
    gok_resim((.52, .47, .42), (.05, .075, .12)); yer(); gunes(5, (1, .84, .62), (-2.4, -.8, 1.7))
    for i in range(7): er('soldier', 'guard', .13 * i, -1.38 + i * .40, .04 * (i % 2), 157 + 2 * (i % 3))
    for i in range(6): er('soldier', 'guard', .2 * i + .1, -1.20 + i * .42, .62, 160)
    er('commander', 'idle', .2, .15, 1.75, 150)
    for x, y, z in ((1.30, -1.10, 1.05), (.62, -1.00, .86), (1.72, -.95, .74), (-.12, -1.2, 1.12), (1.02, -1.35, .52), (-.72, -1.0, .98), (1.85, -1.2, 1.30)): ok_((x, y, z), (-.66, .72, -.20), .62)
    for x, z in ((-.86, .62), (-.03, .55), (.38, .70), (.78, .48)): ok_((x, -.30, z), (-.45, .86, -.22), .40)


def r_quake():
    gok_resim((.50, .28, .14)); yer((0, -.05, 2.3, ())); gunes(5); er('commander', 'skill', .68, -.05, .15, -118); toz(46, 0, -.1, .45, .95, .085, 3)
    er('soldier', 'death', .45, 1.35, -.45, 60, False); er('soldier', 'hurt', .6, 1.55, .65, 100, False); er('soldier', 'death2', .5, -1.45, -.35, -60, False); er('soldier', 'stun', .3, -1.70, .70, -110, False)
    isik('kor', 'POINT', (0, -.25, .25), 45, (1, .32, .05), .3)


def r_rally():
    gok_resim((.62, .38, .18)); yer(); gunes(6)
    er('commander', 'skill', .30, -1.62, .75, -110)
    for i, (x, y, t) in enumerate(((-.95, -.35, .1), (-.35, .30, .45), (-.10, -.55, .7), (.42, -.05, .25), (.55, .70, .6), (-1.75, -.45, .85), (1.02, -.45, .9))): er('soldier', 'charge', t, x, y, -98)
    er('paladin', 'guard', .2, 2.05, .05, 96, False); er('soldier', 'hurt', .3, 2.35, .75, 100, False)


def r_breach():
    gok_resim((.66, .34, .14)); yer(); gunes(6.5); er('commander', 'run', .35, -.55, .05, -104); toz(40, -1.5, .1, .35, .55, .075, 5); toz(16, 1.3, -.1, .8, .35, .05, 8)
    er('soldier', 'death', .30, 1.28, -.35, 80, False, z=.38, devir=(38, 18)); er('soldier', 'death2', .32, 1.55, .62, 110, False, z=.22, devir=(30, -24)); er('soldier', 'hurt', .5, 2.12, .05, 95, False); er('soldier', 'hurt', .8, 2.30, .85, 110, False)


def r_spear():
    gok_resim((.16, .20, .30), (.012, .016, .035), .9); yer((1.05, -.05, 1.35, ())); gunes(1.6, (.62, .74, 1), (2, 2, 2), 13); er('commander', 'attack', .42, -1.25, .15, -104)
    simsek((.85, .3, 3.2), (1.05, -.05, .02), .040, 5); er('soldier', 'death', .35, 1.72, -.35, -60, False, z=.20, devir=(24, 20)); er('soldier', 'death2', .35, .42, .30, 60, False, z=.12, devir=(18, -16)); er('soldier', 'hurt', .5, 1.60, .85, 40, False); toz(30, 1.05, -.05, .55, .32, .06, 9)
    isik('cak', 'POINT', (1.05, -.35, .75), 210, (.62, .80, 1), .10)


def r_banner():
    gok_resim((.70, .42, .18)); yer(); gunes(6)
    q, _ = ag.boru('direk', [(0, 0, -.05), (0, 0, 1.0), (0, 0, 1.92)], [.032, .030, .026], KOL, n=16); giy(q, 'ahsap', (.26, .14, .06), eksen=2); q, _ = ag.boru('uc', [(0, 0, 1.90), (0, 0, 1.98), (0, 0, 2.10)], [.028, .060, .003], KOL, n=4, alt=1); giy(q, 'tunc', ALTIN)
    dz = lambda u, v: .10 * math.sin(u * 7.5 + v * 1.2) * (.2 + u); kes = lambda u, v: .22 * u ** 6 * max(0, 1 - abs(v - .5) * 2)
    ku = lambda u, v: (.02 + u * 1.02 - kes(u, v), dz(u, v) - .02, 1.82 - v * .72 + .05 * math.sin(u * 5) * u)
    f, _ = ag.yuzey('kumas', ku, 70, 34, KOL, kalin=.012); giy(f, 'kumas', KUMAS, takim=True)
    for v in (.03, .97): q, _ = ag.boru('sacak', [ku(u, v) for u in np.linspace(0, .99, 24)], .020, KOL, n=8, alt=2); giy(q, 'tunc', ALTIN, cekic=.1, pas=.1)
    K = [(-.13, -.17), (-.045, -.17), (-.045, -.07), (.045, -.07), (.045, -.17), (.13, -.17), (.105, -.10), (.105, .055), (.145, .085), (.145, .175), (.085, .175), (.085, .125), (.03, .125), (.03, .175), (-.03, .175), (-.03, .125), (-.085, .125), (-.085, .175), (-.145, .175), (-.145, .085), (-.105, .055), (-.105, -.10)]
    o = levha('arma', [(x * 1.35, y * 1.35) for x, y in K], .02, .01); o.matrix_world = Matrix.Translation((.44, -.105, 1.49)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(-14), 4, 'Y'); giy(o, 'tunc', ALTIN, cekic=.1, pas=.1)
    for x, y, yon, k, t in ((-.75, -.35, -150, 'guard', .2), (-1.35, .25, -140, 'idle', .5), (.80, -.40, 155, 'guard', .6), (1.45, .15, 145, 'idle', .2), (-2.0, -.3, -135, 'idle', .8), (2.1, -.35, 140, 'idle', .4), (-.65, .75, -160, 'idle', .3), (1.0, .85, 165, 'idle', .1)): er('soldier', k, t, x, y, yon)
    isik('sicak', 'POINT', (0, -.55, .30), 70, (1, .62, .24), .35); toz(12, 0, 0, .05, .16, .09, 4)


def r_doom():
    gok_resim((.55, .11, .02), (.022, .012, .014)); yer((0, .1, 3.4, (.75, 1.45, 2.2)), (.060, .042, .032), 1.7); gunes(2.6, (1, .42, .16), dolgu=15); er('commander', 'skill', .30, 0, .10, -130, don='yagiz')
    er('soldier', 'death', .30, 1.35, -.40, -50, False, z=.42, devir=(40, 22)); er('soldier', 'death2', .3, -1.40, -.25, 55, False, z=.40, devir=(36, -26)); er('soldier', 'death3', .4, 2.05, .75, -70, False, z=.15); er('soldier', 'death', .5, -2.1, .8, 70, False, z=.12); toz(60, 0, 0, .8, 1.3, .08, 6, (.10, .07, .055))
    isik('kor', 'POINT', (0, -.7, .30), 95, (1, .27, .03), .3); isik('kor2', 'POINT', (0, 1.4, .5), 120, (1, .27, .03), .4)


def resim(ad):
    sahne(200); SC.render.film_transparent = False; MASKE.clear(); globals()['r_' + ad](); kamera(*KAM_[ad]); SC.render.resolution_x, SC.render.resolution_y = 1120, 472; SC.render.resolution_percentage = 50 if TASLAK else 100
    SC.render.filepath = os.path.join(ARA, 'r_' + ad + '.png'); bpy.ops.render.render(write_still=True); gok_resim((0, 0, 0), (0, 0, 0), 0); maske_cek('r_' + ad); print('[arayuz] pişti r_' + ad, flush=True)


# ================================================================ birlik şeridinin portreleri: oyundaki askerin göğüsten yukarısı (saydam zemin)
# tür: (klip, an, yön, bakılan nokta, karenin boyu m)
PORTRE = dict(soldier=('idle', .20, 150, (.035, 0, .805), .53), archer=('attack', .45, -150, (.035, 0, .815), .56), knight=('skill', .30, 140, (-.045, 0, 1.13), .84), paladin=('idle', .20, 150, (.065, 0, .885), .60), commander=('idle', .10, 152, (.055, 0, 1.285), .72))
def portre(ad):
    sahne(160); MASKE.clear(); gok_resim((.50, .42, .33), (.26, .30, .38), 1.0); klip, an, yon, h, boy = PORTRE[ad]; er(ad, klip, an, 0, 0, yon)
    isik('ana', 'AREA', (-1.7, -2.2, 2.5), 150, (1, .90, .74), .8, h); isik('on', 'AREA', (1.2, -2.8, 1.0), 42, (1, .88, .72), 1.6, h); isik('sirt', 'AREA', (1.5, 1.5, 2.2), 150, (1, .74, .42), .5, h); isik('sirt2', 'AREA', (-1.7, 1.3, 1.6), 70, (.60, .78, 1), .5, h)
    c = SC.camera; c.data.type = 'PERSP'; c.data.lens = 85; c.data.sensor_width = 36; d = boy * 85 / 36; c.location = (h[0], h[1] - d * .985, h[2] + d * .17); c.rotation_euler = (Vector(h) - c.location).to_track_quat('-Z', 'Y').to_euler()
    SC.render.resolution_x = SC.render.resolution_y = 384; SC.render.resolution_percentage = 50 if TASLAK else 100; SC.render.filepath = os.path.join(ARA, 'p_' + ad + '.png'); bpy.ops.render.render(write_still=True); maske_cek('p_' + ad); print('[arayuz] pişti p_' + ad, flush=True)


if bpy and __name__ == '__main__':
    for ad in ISTEK:
        tur, _, k = ad.partition('_')
        if tur == 'm':
            for x in (MADALYON if k == 'hepsi' else [k]): madalyon(x)
        if tur == 'l':
            for x in (LEVHA if k == 'hepsi' else [k]): levha_pisir(x)
        if tur == 'r':
            for x in (YETENEK if k == 'hepsi' else [k]): resim(x)
        if tur == 'p':
            for x in (PORTRE if k == 'hepsi' else [k]): portre(x)


# ================================================================ paketleme (sistem Python'u)
HUCRE, SUTUN = 176, 5
KADRO, PORTRE_AD = 128, ['soldier', 'archer', 'knight', 'paladin', 'commander']
def paketle(ne):
    import numpy as np
    from PIL import Image, ImageFilter
    os.makedirs(CIKTI, exist_ok=True); ac = lambda ad: Image.open(os.path.join(ARA, ad + '.png')).convert('RGBA')
    def kucult(im, w, h, keskin=70):
        a = np.asarray(im, np.float32) / 255; a[..., :3] *= a[..., 3:]; c = [Image.fromarray(a[..., i], 'F').resize((w, h), Image.LANCZOS) for i in range(4)]; a = np.stack([np.asarray(x) for x in c], -1).clip(0, 1); al = a[..., 3:]; a[..., :3] = np.where(al > .004, a[..., :3] / np.maximum(al, .004), 0).clip(0, 1)
        o = Image.fromarray((a * 255 + .5).astype(np.uint8), 'RGBA')
        if keskin: rgb = o.convert('RGB').filter(ImageFilter.UnsharpMask(.8, keskin, 2)); rgb.putalpha(o.getchannel('A')); o = rgb
        return o
    def yaz(im, ad, q=90, **k): y = os.path.join(CIKTI, ad + '.webp'); im.save(y, quality=q, method=6, **k); print(f'{ad}.webp {im.width}x{im.height} {os.path.getsize(y) / 1024:.0f} KB')
    def bul(a, r): return np.asarray(Image.fromarray((a * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
    if ne in ('madalyon', 'hepsi'):
        n = len(MADALYON); st = -(-n // SUTUN); W = Image.new('RGBA', (SUTUN * HUCRE, 2 * st * HUCRE)); MK = Image.new('L', W.size)
        for i, ad in enumerate(MADALYON):
            for h, ek in enumerate('ns'):
                # 54 pikselde koyu kalmasın diye biraz açılır
                im = kucult(ac(f'm_{ad}_{ek}'), HUCRE, HUCRE, 90); a = np.asarray(im, np.float32) / 255; al = a[..., 3]; a[..., :3] = np.clip(a[..., :3] ** .84 * 1.05, 0, 1); gol = np.roll(bul(al, 5), 5, 0) * .62 * (1 - al)      # yere düşen gölge
                son = al + gol; rgb = a[..., :3] * (al / np.maximum(son, 1e-4))[..., None]
                if ek == 's':                         # kor ışığı: çemberin dışına taşan sıcak hale ve parlak yerlerin saçılması
                    yy, xx = np.mgrid[0:HUCRE, 0:HUCRE] - (HUCRE - 1) / 2; r = np.hypot(xx, yy) / (HUCRE / 2); hale = np.clip((1.0 - r) / .15, 0, 1) ** 1.6 * (1 - al) * .95; parlak = np.maximum(0, a[..., 0] - .75) * 4 * (a[..., 2] < .45) * al; sac = bul(parlak, 7)
                    rgb = 1 - (1 - rgb) * (1 - (sac * .55 * al)[..., None] * np.array([1, .50, .12])); t = np.maximum(son, hale); rgb = np.where((hale > gol)[..., None], np.array([1, .52, .12]) * (1 - al[..., None]) + a[..., :3] * al[..., None], rgb); son = t
                yer_ = ((i % SUTUN) * HUCRE, (i // SUTUN + h * st) * HUCRE); W.paste(Image.fromarray((np.dstack([rgb, son]).clip(0, 1) * 255 + .5).astype(np.uint8), 'RGBA'), yer_)
                m = os.path.join(ARA, f'm_{ad}_{ek}_m.png')
                if os.path.exists(m): MK.paste(Image.open(m).convert('L').resize((HUCRE, HUCRE), Image.LANCZOS), yer_)
        yaz(W, 'takim', 88, alpha_quality=90); maske_yaz(MK, 'takim_m', yaz)
        with open(os.path.join(CIKTI, 'takim.json'), 'w') as f: json.dump({'hucre': HUCRE, 'sutun': SUTUN, 'satir': 2 * st, 'sira': MADALYON}, f)
    if ne in ('levha', 'hepsi'):
        for ad in LEVHA_AD:
            im = ac('l_' + ad); k = 1 if ad == 'halka' else 2; yaz(kucult(im, im.width // k, im.height // k), ad, 90)
    if ne in ('kadro', 'hepsi'):                      # birlik şeridi: beş asker yan yana
        n = len(PORTRE_AD); W = Image.new('RGBA', (n * KADRO, KADRO)); MK = Image.new('L', W.size)
        for i, ad in enumerate(PORTRE_AD):
            a = np.asarray(kucult(ac('p_' + ad), KADRO, KADRO, 110), np.float32) / 255; a[..., :3] = np.clip(a[..., :3] ** .82 * 1.08, 0, 1); a[..., 3] *= np.clip(np.minimum(np.arange(KADRO), KADRO - 1 - np.arange(KADRO)) / 9, 0, 1); cev = (lambda q: q.transpose(Image.FLIP_LEFT_RIGHT)) if ad == 'knight' else (lambda q: q)      # atlının miğferi sola gelsin: sağ üst köşe sayı rozetinindir
            W.paste(cev(Image.fromarray((a * 255 + .5).astype(np.uint8), 'RGBA')), (i * KADRO, 0)); MK.paste(cev(Image.open(os.path.join(ARA, f'p_{ad}_m.png')).convert('L').resize((KADRO, KADRO), Image.LANCZOS)), (i * KADRO, 0))
        yaz(W, 'kadro', 86, alpha_quality=88); maske_yaz(MK, 'kadro_m', yaz)
    if ne in ('resim', 'hepsi'):
        for ad in YETENEK:
            im = ac('r_' + ad).convert('RGB').resize((560, 236), Image.LANCZOS).filter(ImageFilter.UnsharpMask(.9, 60, 2)); a = np.asarray(im, np.float32) / 255; yy, xx = np.mgrid[-1:1:236j, -1:1:560j]; a = a * (1 - .42 * np.clip((np.hypot(xx * .8, yy * .9) - .55) / .7, 0, 1) ** 1.5)[..., None]; a = (a - .02) * 1.10      # kenar kararması, biraz karşıtlık
            yaz(Image.fromarray((a.clip(0, 1) * 255).astype(np.uint8)), 'r_' + ad, 82); maske_yaz(Image.open(os.path.join(ARA, f'r_{ad}_m.png')).convert('L').resize((560, 236), Image.LANCZOS), f'r_{ad}_m', yaz)


LEVHA_AD = ['levha', 'cerceve', 'cerceve_s', 'kart', 'kayis', 'tus', 'cubuk', 'etiket', 'etiket_s', 'halka', 'ok', 'kor', 'deste', 'rozet', 'sec', 'muhur', 'dugme', 'dugme_s', 'plaka', 'sergi', 'sergi_s']
def maske_yaz(L, ad, yaz):
    from PIL import Image
    o = Image.new('RGBA', L.size, (255, 255, 255, 0)); o.putalpha(L.point([round(255 * (v / 255) ** .6) for v in range(256)])); yaz(o, ad, 60, alpha_quality=70, exact=False)


if not bpy and __name__ == '__main__': paketle(sys.argv[2] if len(sys.argv) > 2 else 'hepsi')
