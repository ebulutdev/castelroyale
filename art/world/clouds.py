# Kule İttifakı — SAVAŞ SİSİ BULUTLARI (build_assets.py tarafından aynı ad alanında exec edilir)
# 3B diorama / maket bulut yastıkları: hacimsel duman yok, gürültü yok.
#  - Geometri: 7–9 elipsoit metaball tek, pürüzsüz yüzeyde kaynaşır (küreler arası kirli gri kesişim çizgisi
#    oluşmaz). Alttaki tek negatif metaball tabanı düzleştirir: bulut haritanın üstünde bir maket rafı gibi oturur.
#  - Yüzey: MESH'e çevrildikten sonra iri ölçekli yumuşak Displace + Smooth → balon kabuğu değil, el yontması
#    kümülüs. Kum gibi ince gürültü yok.
#  - Malzeme: mat kil/keçe + düşük subsurface (boğumlar birbirine gölge düşürür). Renk yüksekliğe göre: tepeler sıcak fildişi
#    (çiğ beyaz değil; ekranın yarısını kaplayınca gözü yormasın), alt kıvrımlar çimen/nehir yansımalı adaçayı-gri.
#  - Dış kontur yok ve kenar jilet gibi kesilmez: yalnız en dış teğet kenarlar hafifçe saydamlaşır
#    (Layer Weight → Facing), arka yüzler gizlenir (iç yüzey lekesi görünmez).
# Saydam zeminli, oyunun izometrik kamerasından; istemci (client/js/fog.js) bunları parça parça dizer.
CLOUD_VARIANTS = 5
CLOUD_FIT = 512
CLOUD_EXPOSURE = 0.68
CLOUD_DIR = os.path.join(OUT, 'clouds')

def set_in(node, names, val):
    """Blender sürümleri arasında yuva adı değişen girişler için (ör. 'Subsurface' → 'Subsurface Weight')."""
    for k in names:
        if k in node.inputs:
            node.inputs[k].default_value = val
            return

def diorama_cloud_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    N = nt.nodes.new
    L = nt.links.new
    out = N('ShaderNodeOutputMaterial')
    bsdf = N('ShaderNodeBsdfPrincipled')
    # mat kil yüzey, neredeyse parlamasız. Subsurface düşük: yüksek değer boğumlar arası gölgeyi silip bulutu
    # tek parça düz hamura çeviriyordu; güneş her boğumun gölgesini komşusuna net düşürsün.
    set_in(bsdf, ['Roughness'], 0.92)
    set_in(bsdf, ['Specular IOR Level', 'Specular'], 0.04)
    set_in(bsdf, ['Subsurface Weight', 'Subsurface'], 0.15)
    set_in(bsdf, ['Subsurface Scale'], 0.35)
    set_in(bsdf, ['Subsurface Radius'], (0.88, 0.94, 1.0))
    # yüksekliğe göre yumuşak geçiş: alt adaçayı-gri, tepe sıcak fildişi
    tc = N('ShaderNodeTexCoord')
    sep = N('ShaderNodeSeparateXYZ')
    ramp = N('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'EASE'
    ramp.color_ramp.elements[0].position = 0.08
    ramp.color_ramp.elements[0].color = (0.76, 0.82, 0.81, 1.0)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = (0.965, 0.945, 0.90, 1.0)
    L(tc.outputs['Object'], sep.inputs['Vector'])
    L(sep.outputs['Z'], ramp.inputs['Fac'])
    L(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    # yumuşak dış kenar: yalnız kameraya teğet (grazing) kenarlar saydamlaşır
    lw = N('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.25
    er = N('ShaderNodeValToRGB')
    er.color_ramp.interpolation = 'EASE'
    er.color_ramp.elements[0].position = 0.72
    er.color_ramp.elements[0].color = (0, 0, 0, 1)
    er.color_ramp.elements[1].position = 1.0
    er.color_ramp.elements[1].color = (1, 1, 1, 1)
    tr = N('ShaderNodeBsdfTransparent')
    mix = N('ShaderNodeMixShader')
    geo = N('ShaderNodeNewGeometry')
    tr2 = N('ShaderNodeBsdfTransparent')
    mix2 = N('ShaderNodeMixShader')
    L(lw.outputs['Facing'], er.inputs['Fac'])
    L(er.outputs['Color'], mix.inputs['Fac'])
    L(bsdf.outputs['BSDF'], mix.inputs[1])
    L(tr.outputs['BSDF'], mix.inputs[2])
    L(geo.outputs['Backfacing'], mix2.inputs['Fac'])
    L(mix.outputs['Shader'], mix2.inputs[1])
    L(tr2.outputs['BSDF'], mix2.inputs[2])
    L(mix2.outputs['Shader'], out.inputs['Surface'])
    return m

def build_metaball_cloud(coll, idx, rng, mat):
    mb = bpy.data.metaballs.new(f'mb_cloud_{idx}')
    mb.resolution = 0.08
    mb.render_resolution = 0.045  # Displace için biraz daha sık ağ
    mb.threshold = 0.62

    # Ortada iri kubbe, çevresinde sıkı omuz kubbeleri, altta geniş taban. Boğumlar merkeze yakın
    # (dist 0.32..0.72): dışarı ince boyunlu "balon hayvan / amip" kolları uzanmaz.
    # Boğumlar merkez kubbeden küçük tutulur ki yüzeyden taşıp kendi yuvarlağını göstersin (iri boğum
    # küçüğü yutar → tek patates kütlesi). Toplam 12 elipsoit.
    lobes = [(0.0, 0.0, 0.45, 0.95, 0.85, 0.7)]
    nb = 6  # taban: kıyıda boğumlu (scalloped) siluet veren basık kubbeler
    for j in range(nb):
        ang = (j / nb) * 6.283 + rng.uniform(-0.22, 0.22)
        dist = rng.uniform(0.6, 0.72)
        lobes.append((math.cos(ang) * dist, math.sin(ang) * dist * 0.8, rng.uniform(0.1, 0.25),
                      rng.uniform(0.55, 0.68), rng.uniform(0.5, 0.62), rng.uniform(0.4, 0.5)))
    ns = 5  # omuz kubbeleri: merkeze yakın, tepesi merkez kubbenin üstüne taşar
    for j in range(ns):
        ang = (j / ns) * 6.283 + rng.uniform(-0.3, 0.3) + 0.5
        dist = rng.uniform(0.3, 0.5)
        lobes.append((math.cos(ang) * dist, math.sin(ang) * dist * 0.8, rng.uniform(0.7, 0.95),
                      rng.uniform(0.45, 0.58), rng.uniform(0.42, 0.54), rng.uniform(0.42, 0.52)))
    for (x, y, z, rx, ry, rz) in lobes:
        el = mb.elements.new(type='ELLIPSOID')
        el.co = (x, y, z)
        el.radius = 1.0   # varsayılan 2.0: size_* iki katına çıkar, boğumlar tek bir kütlede erirdi
        el.size_x, el.size_y, el.size_z = rx, ry, rz
        el.stiffness = 4.5  # yüksek sertlik: her kubbe kendi yuvarlağını korur, aralarında boğum çizgisi kalır
    # alt düzleştirici negatif elipsoit: temiz, düz maket tabanı
    cut = mb.elements.new(type='ELLIPSOID')
    cut.use_negative = True
    cut.co = (0.0, 0.0, -0.55)
    cut.radius = 1.0
    cut.size_x, cut.size_y, cut.size_z = 2.6, 2.2, 0.55
    cut.stiffness = 1.8

    meta_ob = bpy.data.objects.new(f'meta_tmp_{idx}', mb)
    coll.objects.link(meta_ob)
    bpy.context.view_layer.update()
    # render_view'in sınır kutusu hesabı için pürüzsüz bir MESH'e çevir
    deps = bpy.context.evaluated_depsgraph_get()
    mesh_data = bpy.data.meshes.new_from_object(meta_ob.evaluated_get(deps))
    for poly in mesh_data.polygons:
        poly.use_smooth = True
    coll.objects.unlink(meta_ob)
    bpy.data.objects.remove(meta_ob)
    bpy.data.metaballs.remove(mb)

    ob = bpy.data.objects.new(f'cloud_{idx}', mesh_data)
    coll.objects.link(ob)
    ob.parent = MIRROR
    # uzun ekseni ekranın yatayına (u = x − y, Blender'da −45°) hizala: sırtlar nehre paralel uzanır
    ob.rotation_euler = (0, 0, -math.pi / 4 + rng.uniform(-0.12, 0.12))
    # heykelsi yüzey: iri, yumuşak Displace (kum gürültüsü yok) + Smooth; sonra ağa uygulanır
    tex = bpy.data.textures.new(f'cloudtex_{idx}', type='CLOUDS')
    tex.noise_scale = 0.45
    tex.nabla = 0.05
    tex.noise_depth = 1
    disp = ob.modifiers.new('disp', 'DISPLACE')
    disp.texture = tex
    disp.strength = 0.14
    disp.mid_level = 0.5
    sm = ob.modifiers.new('smooth', 'SMOOTH')
    sm.factor = 0.6
    sm.iterations = 2
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    ob.modifiers.clear()
    ob.data = baked
    for poly in baked.polygons:
        poly.use_smooth = True
    bpy.data.meshes.remove(mesh_data)
    bpy.data.textures.remove(tex)
    ob.data.materials.append(mat)
    print('CLOUD MESH', idx, len(baked.vertices), 'verts')

def render_clouds(man):
    os.makedirs(CLOUD_DIR, exist_ok=True)
    saved_samples = sc.cycles.samples
    saved_exp = sc.view_settings.exposure
    sc.cycles.samples = 64           # katı yüzey: 64 örnek + gürültü giderici yeterli
    sc.view_settings.exposure = CLOUD_EXPOSURE
    # gökyüzü ışığı mavi: subsurface onu yastığın içine yayar ve bulut buz mavisi olur. Render süresince
    # ortam ışığı sıcak-nötr ve kısık; biçimi oyunun güneşi verir (binalarla aynı ışık yönü).
    bgn = sc.world.node_tree.nodes['Background']
    saved_bg = (tuple(bgn.inputs[0].default_value), bgn.inputs[1].default_value)
    bgn.inputs[0].default_value = (0.93, 0.9, 0.84, 1)
    bgn.inputs[1].default_value = saved_bg[1] * 0.28
    mat = diorama_cloud_material('cloud_diorama_mat')
    man['clouds'] = []
    for i in range(CLOUD_VARIANTS):
        rng = random.Random(520 + i * 43)
        coll = new_coll(f'clouds_{i}')
        build_metaball_cloud(coll, i, rng, mat)
        png = os.path.join(CLOUD_DIR, f'cloud_{i}.png')
        info = render_view(png, [coll], (0, 0, 0), shadow=False, pad=8, fit=CLOUD_FIT)
        webp = to_webp(png)
        os.remove(png)
        man['clouds'].append({'file': rel(webp), 'w': info['w'], 'h': info['h'], 'kind': 'puff'})
        drop_coll(coll)
        print('CLOUD', i, info['w'], 'x', info['h'])
    # eski hacimsel sürümden kalan görseller (cloud_5..8) artık kullanılmaz
    for j in range(CLOUD_VARIANTS, 12):
        old = os.path.join(CLOUD_DIR, f'cloud_{j}.webp')
        if os.path.exists(old):
            os.remove(old)
    bpy.data.materials.remove(mat)
    sc.cycles.samples = saved_samples
    sc.view_settings.exposure = saved_exp
    bgn.inputs[0].default_value, bgn.inputs[1].default_value = saved_bg
