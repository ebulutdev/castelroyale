# Teçhizat kütüphanesi: miğferler, zırhlar, silahlar, kalkanlar, pelerinler, savaş atı anatomisi ve takımı.
# Her parça bir MB'ye (mesh kurucu) kendi çerçevesinde eklenir; iskelet (rig.py) parçaları eklem çerçevelerine dağıtır.
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, MAT, mat_base, TEAM ... build_assets.py içinden gelir)

GOLD = (0.86, 0.66, 0.22)
STEEL = (0.72, 0.74, 0.79)
DSTEEL = (0.40, 0.42, 0.47)
LEATHER = (0.34, 0.19, 0.09)
DLEATHER = (0.19, 0.10, 0.045)

# ---------------------------------------------------------------- birlik malzemeleri
UNIT_MATS = {
    #  ad:      mat_base argümanları                                                                cavity edge  ekstra
    'plain':   (dict(rough=0.58, namt=0.05, bump=0),                                                0.35, 0.10, {}),
    'cloth':   (dict(rough=0.84, rough_var=0.07, nscale=105, namt=0.12, bump=0.28),                 0.54, 0.12, {'Sheen Weight': 0.88, 'Sheen Roughness': 0.32}),
    'skin':    (dict(rough=0.44, rough_var=0.05, nscale=26, namt=0.05, bump=0.05),                  0.30, 0.0, {'Subsurface Weight': 0.25, 'Subsurface Scale': 0.024}),
    'gold':    (dict(rough=0.18, rough_var=0.06, metal=1.0, nscale=150, namt=0.06, bump=0.16),      0.56, 0.48, {'Coat Weight': 0.36, 'Coat Roughness': 0.05}),
    'metal':   (dict(rough=0.23, rough_var=0.09, metal=1.0, nscale=150, namt=0.08, bump=0.22),      0.56, 0.48, {'Coat Weight': 0.28, 'Coat Roughness': 0.08}),
    'steel':   (dict(rough=0.16, rough_var=0.07, metal=1.0, nscale=180, namt=0.07, bump=0.24),      0.62, 0.58, {'Coat Weight': 0.40, 'Coat Roughness': 0.04}),
    'mail':    (dict(rough=0.40, rough_var=0.12, metal=1.0, nscale=360, namt=0.52, bump=1.45),      0.74, 0.34, {'Coat Weight': 0.14}),
    'leather': (dict(rough=0.44, rough_var=0.13, nscale=34, namt=0.26, bump=0.48),                  0.58, 0.42, {'Coat Weight': 0.18, 'Coat Roughness': 0.26}),
    'wood':    (dict(rough=0.68, rough_var=0.13, nscale=1.3, namt=0.38, bump=0.48, stretch=(14, 14, 1.2)), 0.52, 0.32, {}),
    'woodh':   (dict(rough=0.68, rough_var=0.13, nscale=1.3, namt=0.38, bump=0.48, stretch=(1.2, 14, 14)), 0.52, 0.32, {}),
    'tile':    (dict(rough=0.54, rough_var=0.12, nscale=13, namt=0.18, bump=0.38),                  0.46, 0.28, {}),
    'coat':    (dict(rough=0.40, rough_var=0.07, nscale=72, namt=0.10, bump=0.12, sheen=0.48),      0.42, 0.0, {'Sheen Roughness': 0.26}),
    'wolf_undercoat': (dict(rough=0.84, rough_var=0.08, nscale=14.0, namt=0.22, bump=0.48, stretch=(2.0, 16.0, 2.0), sheen=0.86), 0.62, 0.0, {'Sheen Roughness': 0.44}),
    'wolf_scar':      (dict(rough=0.56, rough_var=0.08, nscale=36.0, namt=0.14, bump=0.28), 0.48, 0.0, {}),
    'wolf_eye_alpha': (dict(rough=0.18, namt=0.0, bump=0.0, emission=5.8), 0.0, 0.0, {}),
    'hair':    (dict(rough=0.44, rough_var=0.08, nscale=2.6, namt=0.40, bump=0.62, stretch=(16, 16, 1.0), sheen=0.52), 0.56, 0.0, {}),
    'hoof':    (dict(rough=0.30, rough_var=0.08, nscale=44, namt=0.12, bump=0.20),                  0.36, 0.26, {}),
    'lamp':    (dict(rough=0.3, namt=0.0, bump=0, emission=16.0),                                   0.0, 0.0, {}),
}

# Mikro katmanlar (layer_detail) ve boşluk kiri. Birlikler oyunda metre başına ~120 piksel: örgü aralığı 3–4 piksel,
# daha incesi titrer. Kürk, deri (ten) ve ışıyan malzemeler kendi düğümlerinde kalır.
# rough/set: parlak çelikte beyaza patlayan leke ve kumaşı pembeye çeviren kadife parlaması azalır; takım rengi okunur.
UNIT_DETAIL = {
    'cloth':   {'weave': (0.026, 0.035, 0.12), 'fade': (5.0, 0.09), 'grime': 0.40, 'set': {'Sheen Weight': 0.34}},
    'steel':   {'dents': (24.0, 0.20), 'scratch': 0.16, 'grime': 0.60, 'rough': 0.27, 'set': {'Coat Weight': 0.14, 'Coat Roughness': 0.16}},
    'metal':   {'dents': (24.0, 0.18), 'scratch': 0.18, 'grime': 0.60, 'rough': 0.30, 'set': {'Coat Weight': 0.12, 'Coat Roughness': 0.16}},
    'gold':    {'scratch': 0.09, 'grime': 0.60},
    'mail':    {'grime': 0.50},
    'leather': {'crease': (30.0, 0.22, 0.30), 'fade': (6.0, 0.10), 'grime': 0.40},
    'wood':    {'fade': (4.0, 0.10), 'grime': 0.40},
    'woodh':   {'fade': (4.0, 0.10), 'grime': 0.40},
}

def _make_wolf_fur_mat(name, is_alpha=False):
    """3-Bantlı Agouti (kök kömür -> orta sıcak boz -> uç koruyucu koyu kıl) + Anatomik Ters Gölgeleme
    (sırt koyu arduvaz -> yanlar boz -> karın/boğaz buz kremi) + Alfa gümüş-beyaz savaş yelesi Cycles kürk materyali."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')

    # Geometry Nodes'tan gelen öznitelikler: fur_t (0..1 kök->uç), fur_nz (-1..+1 karın->sırt), fur_rand (0..1), fur_zone (0..1 yele)
    a_t = N.new('ShaderNodeAttribute'); a_t.attribute_name = 'fur_t'
    a_nz = N.new('ShaderNodeAttribute'); a_nz.attribute_name = 'fur_nz'
    a_rnd = N.new('ShaderNodeAttribute'); a_rnd.attribute_name = 'fur_rand'
    a_zone = N.new('ShaderNodeAttribute'); a_zone.attribute_name = 'fur_zone'

    # 1) Anatomik Ters Gölgeleme (Counter-Shading): fur_nz (-1..+1 -> 0..1)
    nz_map = N.new('ShaderNodeMapRange')
    nz_map.clamp = True
    nz_map.inputs['From Min'].default_value = -0.85
    nz_map.inputs['From Max'].default_value = 0.85
    Lk.new(a_nz.outputs['Fac'], nz_map.inputs['Value'])

    cs_ramp = N.new('ShaderNodeValToRGB')
    cs_ramp.color_ramp.interpolation = 'B_SPLINE'
    cr = cs_ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[1].position = 1.0
    e_mid = cr.elements.new(0.46)
    e_hi = cr.elements.new(0.74)
    if not is_alpha:
        cr.elements[0].color = (0.62, 0.56, 0.45, 1.0)    # karın / boğaz / çene altı: sıcak buz kremi
        e_mid.color          = (0.24, 0.195, 0.145, 1.0)  # böğürler: zengin kuzey boz-kahve orman kurdu
        e_hi.color           = (0.115, 0.105, 0.098, 1.0) # üst omuz koyulaşması
        cr.elements[1].color = (0.042, 0.044, 0.052, 1.0) # sırt omurgası (+Z): derin arduvaz-kömür
    else:
        cr.elements[0].color = (0.34, 0.36, 0.40, 1.0)    # Alfa karın/boğaz: soğuk kül grisi
        e_mid.color          = (0.068, 0.072, 0.084, 1.0) # Alfa böğür: derin demir-kömür
        e_hi.color           = (0.032, 0.034, 0.042, 1.0)
        cr.elements[1].color = (0.018, 0.020, 0.026, 1.0) # Alfa sırt: saf obsidyen-antrasit!
    Lk.new(nz_map.outputs['Result'], cs_ramp.inputs['Fac'])
    base_col = cs_ramp.outputs['Color']

    # Alfa Kurt omuz/ense gümüş-beyaz savaş yelesi (fur_zone = 1 -> parlak kuzey gümüşü!)
    if is_alpha:
        base_col = mix_color(nt, a_zone.outputs['Fac'], base_col, (0.84, 0.88, 0.95))
    else:
        # Normal kurtta yele/kuyruk tutamlarına sıcak kül-boz derinlik
        base_col = mix_color(nt, a_zone.outputs['Fac'], base_col, (0.20, 0.175, 0.145))

    # 2) Kökten Uca Agouti 3-Bantlı Geçiş (0.0-0.30 koyu kök -> 0.30-0.82 sıcak gövde -> 0.82-1.0 koyu koruyucu uç)
    ag_ramp = N.new('ShaderNodeValToRGB')
    ag_ramp.color_ramp.interpolation = 'LINEAR'
    ar = ag_ramp.color_ramp
    ar.elements[0].position = 0.0
    ar.elements[0].color = (0.28, 0.27, 0.30, 1.0)
    ar.elements[1].position = 1.0
    ar.elements[1].color = (0.44, 0.45, 0.50, 1.0) if not is_alpha else (0.58, 0.60, 0.66, 1.0)
    a1 = ar.elements.new(0.28); a1.color = (0.42, 0.40, 0.42, 1.0)
    a2 = ar.elements.new(0.46); a2.color = (1.24, 1.18, 1.08, 1.0) if not is_alpha else (1.16, 1.18, 1.24, 1.0)
    a3 = ar.elements.new(0.78); a3.color = (1.12, 1.06, 0.98, 1.0) if not is_alpha else (1.22, 1.25, 1.32, 1.0)
    Lk.new(a_t.outputs['Fac'], ag_ramp.inputs['Fac'])

    col = mul_color(nt, base_col, ag_ramp.outputs['Color'])

    # 3) Tutam başına doğal ton çeşitliliği (fur_rand 0..1 -> 0.82..1.18)
    col = mul_color(nt, col, mix_color(nt, a_rnd.outputs['Fac'], (0.82, 0.80, 0.78), (1.18, 1.16, 1.14)))

    # 4) İnce boyuna kıl lif kabartması (tutam normalini bozmadan kıl dokusu hissi)
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (4.0, 28.0, 4.0)
    Lk.new(tc.outputs['Object'], mp.inputs['Vector'])
    nf = noise(nt, mp.outputs['Vector'], 12.0, detail=6, rough=0.60)
    col = mul_color(nt, col, maprange(nt, nf, 0.90, 1.10))

    # Kök bölgelerinde hafif Ambient Occlusion derinliği (küme gölge vadileri!)
    ao = N.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = 0.08
    Lk.new(col, ao.inputs['Color'])
    dark = mul_color(nt, col, maprange(nt, ao.outputs['AO'], 0.45, 1.0))
    Lk.new(dark, bs.inputs['Base Color'])

    # Fiziksel Kürk / Anizotropik Parıltı (Soğuk kuzey Rim Light kürk uçlarında ışıldarken koyu sırtı soluklaştırmaz!)
    bs.inputs['Roughness'].default_value = 0.68 if not is_alpha else 0.60
    set_in(bs, 'Specular IOR Level', 0.28)
    set_in(bs, 'Sheen Weight', 0.56 if not is_alpha else 0.65)
    set_in(bs, 'Sheen Roughness', 0.34)
    set_in(bs, 'Sheen Tint', (0.82, 0.86, 0.94, 1.0) if not is_alpha else (0.78, 0.86, 1.0, 1.0))
    set_in(bs, 'Subsurface Weight', 0.05)
    set_in(bs, 'Subsurface Scale', 0.012)

    # Hafif kıl kabartması (özel 70/30 Geometry Nodes normalini korur, üzerine %12 mikro lif ekler)
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.14
    set_in(bp, 'Distance', 0.008)
    Lk.new(nf, bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])

    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m

def ensure_materials():
    """Birlik malzemelerini kurar ve genel adları u_* malzemelerine yönlendirir."""
    if 'u_steel' not in MAT:
        for name, (kw, cavity, edge, extra) in UNIT_MATS.items():
            det = dict(UNIT_DETAIL.get(name, {})) if NEW_LOOK else {}
            grime = det.pop('grime', 0.0)
            if 'rough' in det:
                kw = {**kw, 'rough': det.pop('rough')}
            extra = {**extra, **det.pop('set', {})}
            m = mat_base('u_' + name, **kw)
            if det:
                layer_detail(m, **det)
            if cavity > 0 or edge > 0:
                layer_wear(m, cavity, edge, grime=grime)
            bs = next(n for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
            for k, v in extra.items():
                set_in(bs, k, v)
            if name == 'skin':
                set_in(bs, 'Subsurface Radius', (1.0, 0.45, 0.25))
            MAT['u_' + name] = m
        MAT['u_wolf_fur'] = _make_wolf_fur_mat('u_wolf_fur', is_alpha=False)
        MAT['u_wolf_fur_alpha'] = _make_wolf_fur_mat('u_wolf_fur_alpha', is_alpha=True)
        for k in ('mail', 'steel', 'leather', 'coat', 'hair', 'hoof', 'wolf_undercoat', 'wolf_scar', 'wolf_eye_alpha', 'wolf_fur', 'wolf_fur_alpha'):
            MAT.setdefault(k, MAT['u_' + k])
    MAT_REMAP.clear()
    MAT_REMAP.update({k: 'u_' + k for k in UNIT_MATS})
    MAT_REMAP['wolf_fur'] = 'u_wolf_fur'
    MAT_REMAP['wolf_fur_alpha'] = 'u_wolf_fur_alpha'

def release_materials():
    MAT_REMAP.clear()

def emblem_color(team):
    return GOLD if team == 'red' else (0.90, 0.91, 0.95)

def rivets(mb, pts, r=0.006, color=GOLD, mat='gold'):
    for p in pts:
        mb.sphere(p, r, (1, 1, 1), color, mat, 6, 4)

def ring_pts(c, r, n, z=0.0, a0=0.0):
    return [(c[0] + r * math.cos(a0 + 2 * math.pi * i / n), c[1] + r * math.sin(a0 + 2 * math.pi * i / n), c[2] + z) for i in range(n)]

def loft_rings(mb, rings, color, mat, smooth=True, cap_start=False, cap_end=False):
    """Birden çok halka profilini (her biri aynı uzunlukta nokta listesi) pürüzsüz organik gövdeye birleştirir."""
    m = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = []
    for r in range(len(rings) - 1):
        b0, b1 = r * m, (r + 1) * m
        for j in range(m):
            j2 = (j + 1) % m
            faces.append((b0 + j, b0 + j2, b1 + j2, b1 + j))
    if cap_start:
        faces.append(list(range(m))[::-1])
    if cap_end:
        b = (len(rings) - 1) * m
        faces.append([b + j for j in range(m)])
    mb.add(verts, faces, color, mat, smooth=smooth)

def plume_crest(mb, pts, heights, widths, color, mat='hair'):
    """Süpürülmüş pürüzsüz at kılı miğfer sorgucu (kopuk boncuk kürelerin yerine akıcı 3B şerit)."""
    n = len(pts)
    rings = []
    for i in range(n):
        p = Vector(pts[i])
        t = (Vector(pts[min(n - 1, i + 1)]) - Vector(pts[max(0, i - 1)])).normalized()
        up = Vector((0, 0, 1))
        side = t.cross(up)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = side.cross(t).normalized()
        h, w = heights[i], widths[i]
        # Damla / yele kesiti (6 nokta): tabandan tepeye ince sırt
        ring = [
            p - side * (w * 0.45),
            p + side * (w * 0.45),
            p + side * w + up * (h * 0.42),
            p + side * (w * 0.35) + up * (h * 0.92),
            p + up * h,
            p - side * (w * 0.35) + up * (h * 0.92),
            p - side * w + up * (h * 0.42),
        ]
        ring.reverse()   # dışa bakan yüzey normalleri (parlak takım rengi)
        rings.append(ring)
    loft_rings(mb, rings, color, mat, smooth=True, cap_start=True, cap_end=True)

# ---------------------------------------------------------------- baş (baş çerçevesi: kafa merkezi (0,0,0.1))
def helm_nasal(mb, paint, plume):
    """Burun korumalı orta çağ savaşçı miğferi: perçinli alın bandı, yanak siperleri, akıcı at kılı sorguç."""
    c = (0, 0, 0.1)
    mb.lathe([(0.114, -0.004), (0.112, 0.048), (0.098, 0.086), (0.066, 0.112), (0.028, 0.125), (0.0, 0.128)], c, 26, STEEL, 'steel', cap_top=False)
    mb.lathe([(0.117, -0.010), (0.124, -0.004), (0.124, 0.020), (0.116, 0.025)], c, 26, DSTEEL, 'steel', closed=True)
    # Altın alın şeridi ve perçinler
    mb.lathe([(0.1245, 0.004), (0.126, 0.008), (0.1245, 0.012)], c, 26, GOLD, 'gold', closed=True)
    rivets(mb, [(0.123 * math.cos(a), 0.123 * math.sin(a), 0.108) for a in [i * math.pi / 6 for i in range(12)]], 0.0052, GOLD)
    # Tepe sırtı ve sorguç yuvası
    mb.obox((0, 0, 0.212), Vector((0, 0.105, 0)), Vector((0.009, 0, 0)), Vector((0, 0, 0.014)), DSTEEL, 'steel')
    # Burun siperi (hafif eğimli)
    mb.obox((0, 0.124, 0.068), Vector((0.012, 0, 0)), Vector((0, 0.006, 0)), Vector((0, 0, 0.048)), DSTEEL, 'steel')
    rivets(mb, [(0, 0.129, 0.106), (0, 0.129, 0.072)], 0.0045, GOLD)
    # Yanak siperleri + ense eteği
    for sx in (-1, 1):
        mb.prism([(-0.035, 0.0), (0.04, 0.0), (0.032, -0.078), (-0.018, -0.088)], (sx * 0.112, 0.026, 0.1),
                 Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((sx, 0, 0)), -0.005, 0.005, STEEL, 'steel')
        rivets(mb, [(sx * 0.118, 0.028, 0.078)], 0.005)
    # Arkada kısa örgü ense koruması (aventail)
    wrap(mb, [(0.114, 0.01), (0.122, -0.06), (0.126, -0.10)], 205, 335, (0.34, 0.35, 0.39), 'mail', n=14, c=c)
    if plume:
        # Pürüzsüz kıvrımlı at kılı sorguç
        pts = [(0, 0.075 - t * 0.24, 0.220 + 0.032 * math.sin(t * math.pi) - 0.095 * (t ** 1.7)) for t in [i / 9 for i in range(10)]]
        hs = [0.018 + 0.048 * math.sin((i / 9) ** 0.75 * math.pi) for i in range(10)]
        ws = [0.008 + 0.014 * math.sin((i / 9) ** 0.8 * math.pi) for i in range(10)]
        plume_crest(mb, pts, hs, ws, paint, 'cloth')

def helm_great(mb, paint):
    """Şövalye büyük miğferi: oluklu çelik başlık, altın haç kabartması, nefes yarıkları, görkemli sorguç."""
    c = (0, 0, 0.1)
    mb.lathe([(0.118, -0.078), (0.124, 0.0), (0.122, 0.065), (0.110, 0.112), (0.072, 0.132), (0.0, 0.136)], c, 26, STEEL, 'steel')
    # Göz yarığı + çerçeve
    mb.box(-0.094, 0.106, 0.094, 0.094, 0.127, 0.114, (0.025, 0.025, 0.03), 'plain')
    mb.obox((0, 0.125, 0.062), Vector((0.014, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.106)), GOLD, 'gold')
    mb.obox((0, 0.124, 0.126), Vector((0.104, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.010)), GOLD, 'gold')
    mb.lathe([(0.123, -0.076), (0.128, -0.070), (0.128, -0.056), (0.122, -0.052)], c, 26, GOLD, 'gold', closed=True)
    for sx in (-1, 1):
        for j in range(3):
            mb.sphere((sx * (0.042 + 0.017 * j), 0.121, 0.028 + 0.013 * j), 0.0055, (1, 0.5, 1), (0.02, 0.02, 0.02), 'plain', 6, 4)
    # Görkemli süpürülmüş şövalye sorgucu
    mb.cyl((0, 0.01, 0.228), (0, 0.01, 0.255), 0.018, 0.012, 10, GOLD, 'gold')
    pts = [(0, 0.055 - t * 0.30, 0.242 + 0.045 * math.sin(t * math.pi) - 0.135 * (t ** 1.6)) for t in [i / 10 for i in range(11)]]
    hs = [0.022 + 0.062 * math.sin((i / 10) ** 0.72 * math.pi) for i in range(11)]
    ws = [0.010 + 0.018 * math.sin((i / 10) ** 0.75 * math.pi) for i in range(11)]
    plume_crest(mb, pts, hs, ws, paint, 'cloth')

def hood(mb, cloth, trim):
    """Tek parça pürüzsüz orta çağ korucu kukuletası: alında gölgeli siper, yanak kenarında deri biye,
    arkaya doğru zarifçe daralan keskin korucu tepesi (dikiş yarığı yok, palyaço kuyruğu yok)."""
    c = Vector((0, -0.010, 0.10))
    # 1) Tek parça kesintisiz kubbe + arka sivrime (alından arkaya pürüzsüz geçiş)
    n_ang = 24
    # katmanlar: (z_off, rx, ry_front, ry_back, y_shift) — üstte öne eğimli, arkada zarif konik tepe
    layers = [
        (-0.072, 0.118, 0.088, 0.122, -0.010),
        (-0.025, 0.122, 0.095, 0.126, -0.008),
        ( 0.030, 0.122, 0.104, 0.132, -0.006),
        ( 0.076, 0.114, 0.114, 0.132, -0.004),
        ( 0.104, 0.092, 0.108, 0.126, -0.008),
        ( 0.122, 0.064, 0.076, 0.112, -0.016),
        ( 0.132, 0.032, 0.036, 0.082, -0.028),
        ( 0.136, 0.006, 0.008, 0.020, -0.044),
    ]
    # Yüz açıklığı: yalnız alt 4 katmanda ön yüz (a = 52°..128°) açıktır; üst 4 katman tam 360° kapalıdır!
    # A) Alt bölüm (açık ön yüz: 128°..412°)
    lower_rings = []
    for z, rx, ryf, ryb, ys in layers[:5]:
        ring = []
        for i in range(n_ang + 1):
            a = math.radians(128.0 + 284.0 * i / n_ang)
            ca, sa = math.cos(a), math.sin(a)
            ry = ryf if sa > 0 else ryb
            ring.append((c.x + rx * ca, c.y + ys + ry * sa, c.z + z))
        lower_rings.append(ring)
    m = n_ang + 1
    lv = [p for r in lower_rings for p in r]
    lf = []
    for r in range(len(lower_rings) - 1):
        for j in range(m - 1):
            a0 = r * m + j
            lf.append((a0, a0 + 1, a0 + m + 1, a0 + m))
    mb.add(lv, lf, cloth, 'cloth', smooth=True)

    # B) Üst tam kapalı başlık (katman 3..7 arası 360° pürüzsüz kubbe + hafif sivri alın siperi)
    upper_rings = []
    for idx_l, (z, rx, ryf, ryb, ys) in enumerate(layers[3:]):
        ring = []
        for i in range(n_ang):
            a = 2.0 * math.pi * i / n_ang
            ca, sa = math.cos(a), math.sin(a)
            ry = ryf if sa > 0 else ryb
            # Alın ortasında (sa ~ 1) hafif zarif korucu sivrisi
            peak = (0.014 * max(0.0, sa) ** 3) if idx_l <= 2 else 0.0
            ring.append((c.x + rx * ca, c.y + ys + (ry + peak) * sa, c.z + z + peak * 0.45))
        upper_rings.append(ring)
    loft_rings(mb, upper_rings, cloth, 'cloth', smooth=True, cap_end=True)

    # C) Kısa, oturaklı arka kukuleta ucu (arkaya doğru daralan konik uç)
    mb.cyl((0.0, -0.105, 0.242), (0.0, -0.195, 0.195), 0.040, 0.008, 12, cloth, 'cloth')

    # D) Yüz çevresinde temiz deri kenar biyesi
    brow_pts = []
    for i in range(11):
        u = i / 10
        a = math.radians(52.0 + 76.0 * u)
        ca, sa = math.cos(a), math.sin(a)
        peak = 0.014 * (max(0.0, sa) ** 3)
        brow_pts.append(Vector((c.x + 0.119 * ca, c.y - 0.002 + (0.118 + peak) * sa, c.z + 0.078 + peak * 0.45)))
    for p0, p1 in zip(brow_pts, brow_pts[1:]):
        mb.cyl(p0, p1, 0.008, 0.008, 6, trim, 'leather')
    for sx in (-1, 1):
        a = math.radians(52.0 if sx > 0 else 128.0)
        ca, sa = math.cos(a), math.sin(a)
        p0 = Vector((c.x + 0.119 * ca, c.y - 0.002 + 0.118 * sa, c.z + 0.078))
        p1 = Vector((c.x + 0.125 * ca, c.y - 0.008 + 0.104 * sa, c.z + 0.025))
        p2 = Vector((c.x + 0.120 * ca, c.y - 0.012 + 0.088 * sa, c.z - 0.070))
        mb.cyl(p0, p1, 0.008, 0.008, 6, trim, 'leather')
        mb.cyl(p1, p2, 0.008, 0.009, 6, trim, 'leather')

def helm_miner(mb):
    """Orta çağ madenci deri başlığı: demir takviye şeritleri, perçinler, pirinç yağ feneri + sıcak alev."""
    c = (0, 0, 0.105)
    # Deri kubbe (modern sarı baret değil, orta çağ demir kuşaklı deri madenci başlığı)
    mb.lathe([(0.112, -0.005), (0.110, 0.045), (0.094, 0.084), (0.060, 0.108), (0.0, 0.118)], c, 20, (0.28, 0.17, 0.09), 'leather')
    mb.lathe([(0.114, -0.010), (0.128, -0.004), (0.126, 0.012), (0.114, 0.016)], c, 20, (0.22, 0.13, 0.07), 'leather', closed=True)
    # Kubbeye tam oturan kavisli demir takviye bantları
    for ang_band in (0.0, math.pi / 2):
        ca, sa = math.cos(ang_band), math.sin(ang_band)
        bpts = [Vector((ca * 0.114 * math.sin(t), sa * 0.114 * math.sin(t), 0.105 + 0.118 * math.cos(t)))
                for t in [(-1.35 + 2.70 * i / 8) for i in range(9)]]
        for p0, p1 in zip(bpts, bpts[1:]):
            mb.cyl(p0, p1, 0.007, 0.007, 6, DSTEEL, 'metal')
    rivets(mb, [(0.118 * math.cos(a), 0.118 * math.sin(a), 0.11) for a in [i * math.pi / 4 for i in range(8)]], 0.005, GOLD)
    # Pirinç yağ feneri
    mb.cyl((0, 0.102, 0.165), (0, 0.138, 0.165), 0.032, 0.028, 12, GOLD, 'gold')
    mb.cyl((0, 0.134, 0.165), (0, 0.146, 0.165), 0.022, 0.020, 12, (1.0, 0.84, 0.45), 'lamp')
    mb.lathe([(0.026, 0.0), (0.034, 0.006), (0.026, 0.012)], (0, 0, 0), 12, (0.6, 0.45, 0.15), 'gold', closed=True,
             xf=Matrix.Translation((0, 0.138, 0.165)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))

def helm_chef(mb):
    """Pileli, kabarık klasik aşçı başlığı (toque)."""
    mb.lathe([(0.104, 0.0), (0.108, 0.03), (0.106, 0.095), (0.100, 0.105)], (0, 0, 0.135), 20, (0.94, 0.93, 0.90), 'cloth')
    # Kabarık kıvrımlı tepe (6 yumuşak pileli lob)
    mb.sphere((0, 0, 0.265), 0.115, (1.05, 1.05, 0.72), (0.98, 0.97, 0.94), 'cloth', 16, 9)
    for i in range(6):
        a = i * math.pi / 3
        mb.sphere((0.052 * math.cos(a), 0.052 * math.sin(a), 0.280), 0.068, (1.0, 1.0, 0.82), (0.99, 0.98, 0.95), 'cloth', 10, 6)

def face(mb, skin, beard=None, stern=False, mustache=None):
    # Hafif köşeli çene + elmacık konturu (düz top değil)
    mb.sphere((0, 0, 0.102), 0.093, (0.96, 1.0, 1.04), skin, 'skin', 20, 12)
    mb.sphere((0, 0.025, 0.048), 0.064, (0.92, 0.88, 0.82), skin, 'skin', 14, 8)   # çene hattı
    # Burun köprüsü
    mb.cyl((0, 0.084, 0.118), (0, 0.102, 0.088), 0.010, 0.015, 8, (skin[0] * 0.94, skin[1] * 0.88, skin[2] * 0.86), 'skin')
    for sx in (-1, 1):
        # Göz akı + koyu iris
        mb.sphere((sx * 0.032, 0.084, 0.114), 0.012, (1.05, 0.6, 0.85), (0.94, 0.92, 0.88), 'plain', 8, 5)
        mb.sphere((sx * 0.032, 0.090, 0.114), 0.0075, (1.0, 0.8, 1.0), (0.05, 0.04, 0.035), 'plain', 6, 4)
        if stern:
            mb.beam((sx * 0.058, 0.085, 0.140), (sx * 0.012, 0.096, 0.125), 0.014, 0.008, Vector((0, 1, 0.3)), beard or (0.14, 0.09, 0.05), 'hair')
            mb.sphere((sx * 0.033, 0.079, 0.120), 0.020, (1.2, 0.45, 0.65), (skin[0] * 0.72, skin[1] * 0.62, skin[2] * 0.58), 'skin', 8, 5)
        else:
            mb.beam((sx * 0.052, 0.086, 0.134), (sx * 0.014, 0.093, 0.132), 0.010, 0.006, Vector((0, 1, 0.2)), beard or mustache or (0.24, 0.14, 0.07), 'hair')
        mb.sphere((sx * 0.091, -0.005, 0.098), 0.019, (0.48, 0.95, 1.2), skin, 'skin', 6, 4)
    if beard and stern:
        # Keskin hatlı korucu sakalı + bıyık
        mb.sphere((0, 0.052, 0.042), 0.074, (1.02, 0.72, 0.72), beard, 'hair', 14, 8)
        mb.cyl((0, 0.068, 0.032), (0, 0.078, -0.022), 0.048, 0.022, 10, beard, 'hair')
        for sx in (-1, 1):
            mb.beam((sx * 0.004, 0.102, 0.075), (sx * 0.046, 0.088, 0.056), 0.016, 0.012, Vector((0, 1, 0.2)), beard, 'hair')
            mb.sphere((sx * 0.076, 0.028, 0.058), 0.028, (0.58, 1.0, 1.3), beard, 'hair', 8, 5)
    elif beard:
        # Gür madenci sakalı
        mb.sphere((0, 0.058, 0.036), 0.078, (1.06, 0.76, 0.84), beard, 'hair', 14, 8)
        mb.cyl((0, 0.072, 0.025), (0, 0.080, -0.048), 0.058, 0.028, 10, beard, 'hair')
        for sx in (-1, 1):
            mb.beam((sx * 0.004, 0.102, 0.074), (sx * 0.052, 0.086, 0.054), 0.018, 0.012, Vector((0, 1, 0.2)), beard, 'hair')
    elif mustache:
        # Aşçı pala bıyığı + pembe yanaklar
        for sx in (-1, 1):
            mb.cyl((sx * 0.006, 0.098, 0.076), (sx * 0.056, 0.084, 0.068), 0.014, 0.006, 8, mustache, 'hair')
            mb.sphere((sx * 0.058, 0.068, 0.082), 0.018, (1, 0.6, 0.8), (min(1, skin[0] * 1.05), skin[1] * 0.78, skin[2] * 0.78), 'skin', 8, 5)

# ---------------------------------------------------------------- gövde (gövde çerçevesi: bel 0, omuz ~0.27)
# Sınıf silüeti çarpanları (sx: omuz/göğüs genişliği, wx: bel/karın, hx: kalça)
def _sc_prof(prof, sx=1.0, wx=1.0, hx=1.0):
    out = []
    for r, z in prof:
        if z >= 0.16:
            f = sx
        elif z >= -0.02:
            t = (z + 0.02) / 0.18
            f = wx + (sx - wx) * t
        else:
            t = max(0.0, min(1.0, (-0.02 - z) / 0.14))
            f = wx + (hx - wx) * t
        out.append((r * f, z))
    return out

TORSO_PROF = [(0.0, -0.13), (0.155, -0.13), (0.136, 0.0), (0.130, 0.12), (0.148, 0.25), (0.085, 0.33), (0.0, 0.34)]

def torso_base(mb, cloth, body=None):
    b = body or {}
    prof = _sc_prof(TORSO_PROF, b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    mb.lathe(prof, (0, 0, 0), 22, cloth, 'cloth')

def mail_shirt(mb, body=None):
    """Örgü zırh: omuzda geniş, belde oturan V-gövde + uyluğa inen etek."""
    b = body or {}
    prof = _sc_prof([(0.168, -0.21), (0.162, -0.11), (0.142, 0.0), (0.136, 0.12), (0.154, 0.25), (0.088, 0.335), (0.032, 0.345)],
                    b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    mb.lathe(prof, (0, 0, 0), 24, (0.37, 0.38, 0.42), 'mail')

def wrap(mb, prof, a0, a1, color, mat, n=12, c=(0, 0, 0), wave=0.0):
    """Gövdeyi saran kumaş/zırh parçası (90° = ön, 270° = arka); wave > 0 ise etekte kumaş kıvrımı verir."""
    m = len(prof)
    verts = []
    for i in range(n + 1):
        u = i / n
        a = math.radians(a0 + (a1 - a0) * u)
        for j, (r, z) in enumerate(prof):
            fl = wave * math.sin(u * math.pi * 4.0) * max(0.0, (0.05 - z) / 0.30) if wave else 0.0
            verts.append((c[0] + (r + fl) * math.cos(a), c[1] + (r + fl) * math.sin(a), c[2] + z))
    faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(n) for j in range(m - 1)]
    mb.add(verts, faces, color, mat, smooth=True)

TABARD_PROF = [(0.184, -0.26), (0.172, -0.12), (0.152, 0.0), (0.144, 0.12), (0.160, 0.25), (0.104, 0.325)]

def tabard(mb, cloth, trim, emb, grow=0.0, body=None):
    """Ön ve arka panelli dalgalı etekli cüppe + göğüste kabartma arma."""
    b = body or {}
    prof = _sc_prof([(r + grow, z) for r, z in TABARD_PROF], b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    tmat = 'gold' if trim == GOLD else 'cloth'
    for mid in (90, 270):
        wrap(mb, prof, mid - 34, mid + 34, cloth, 'cloth', n=14, wave=0.010)
        wrap(mb, [(prof[0][0] + 0.003, -0.262), (prof[0][0], -0.224)], mid - 34, mid + 34, trim, tmat, n=14, wave=0.010)
    y = prof[3][0] + 0.008
    mb.obox((0, y, 0.095), Vector((0.017, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.102)), emb, 'gold' if emb == GOLD else 'cloth')
    mb.obox((0, y - 0.001, 0.136), Vector((0.070, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.017)), emb, 'gold' if emb == GOLD else 'cloth')

def gambeson(mb, color, body=None):
    """Atletik kapitone korucu ceketi: belde daralan dikişli dilimler, yürüyüşte açılan yan yırtmaçlı etek."""
    b = body or {}
    rows = _sc_prof([(0.154, -0.19), (0.146, -0.12), (0.136, -0.05), (0.128, 0.02),
                     (0.128, 0.09), (0.132, 0.16), (0.140, 0.22), (0.144, 0.26)],
                    b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    for (r0, z0), (r1, z1) in zip(rows, rows[1:]):
        zm, rm = (z0 + z1) / 2, max(r0, r1) + 0.005
        mb.lathe([(r0, z0), (rm, zm), (r1, z1)], (0, 0, 0), 22, color, 'cloth')
    top_r = rows[-1][0]
    mb.lathe([(top_r, 0.26), (top_r * 0.90, 0.30), (0.08, 0.335), (0.03, 0.345)], (0, 0, 0), 22, color, 'cloth')

def jerkin(mb, color=LEATHER, body=None):
    """Atletik kesimli kolsuz deri korucu yeleği: önde çapraz bağcıklı V yaka, omuz perçinleri."""
    b = body or {}
    prof = _sc_prof([(0.162, -0.18), (0.152, -0.09), (0.138, 0.0), (0.136, 0.12), (0.148, 0.23), (0.108, 0.305)],
                    b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    for a0, a1 in ((102, 210), (-30, 78), (215, 325)):
        wrap(mb, prof, a0, a1, color, 'leather', n=10)
    # Alt kenar deri biye
    for a0, a1 in ((102, 210), (-30, 78)):
        wrap(mb, [(prof[0][0] + 0.003, -0.185), (prof[0][0] + 0.003, -0.165)], a0, a1, DLEATHER, 'leather', n=8)
    # Ön bağcıklar (çapraz X ipleri)
    yf = prof[2][0] + 0.008
    for i in range(4):
        z0 = -0.10 + i * 0.072
        mb.cyl((-0.024, yf, z0), (0.024, yf, z0 + 0.042), 0.004, None, 5, (0.86, 0.78, 0.58), 'cloth')
        mb.cyl((0.024, yf, z0), (-0.024, yf, z0 + 0.042), 0.004, None, 5, (0.86, 0.78, 0.58), 'cloth')

def mantle(mb, color, trim, body=None):
    """Kukuleta omuz pelerini (chaperon): boynu saran, kıvrımlı dişli etekli omuz atkısı."""
    b = body or {}
    sx = b.get('sx', 1.0)
    prof = [(0.172 * sx, 0.205), (0.164 * sx, 0.248), (0.134 * sx, 0.295), (0.090, 0.330), (0.068, 0.348)]
    wrap(mb, prof, 118, 422, color, 'cloth', n=20, wave=0.008)
    # Dişli (dagged) orta çağ kenar şeridi
    for i in range(11):
        a = math.radians(126 + i * 28.5)
        p = Vector((0.171 * sx * math.cos(a), 0.171 * sx * math.sin(a), 0.208))
        mb.cyl(p, p + Vector((0.008 * math.cos(a), 0.008 * math.sin(a), -0.036)), 0.020, 0.003, 5, color, 'cloth')
    wrap(mb, [(0.175 * sx, 0.214), (0.174 * sx, 0.204)], 118, 422, trim, 'leather', n=20)
    # Göğüs tokası (broş)
    mb.sphere((0, 0.148 * sx, 0.275), 0.016, (1.2, 0.6, 1.0), GOLD, 'gold', 8, 5)

def apron_wrapped(mb, color=(0.95, 0.94, 0.90), tie_color=LEATHER, body=None, mat='cloth'):
    """Gövdeyi doğal saran bağcıklı önlük (havada duran 4 köşeli kâğıt levha değil, belde tam oturur)."""
    b = body or {}
    prof = _sc_prof([(0.166, -0.23), (0.156, -0.10), (0.144, 0.0), (0.138, 0.11), (0.146, 0.21)],
                    b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    wrap(mb, prof, 36, 144, color, mat, n=14, wave=0.005)
    yf = prof[1][0] + 0.005
    mb.obox((0.0, yf, -0.09), Vector((0.052, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.040)),
            (color[0] * 0.91, color[1] * 0.91, color[2] * 0.89), mat)
    for sx in (-1, 1):
        mb.cyl((sx * 0.075, prof[4][0] * 0.72, 0.205), (sx * 0.058, 0.075, 0.33), 0.008, None, 6, tie_color, mat)
    # Bel kuşağı (gövdeye sıkı oturur)
    r_belt = prof[2][0] + 0.002
    mb.lathe([(r_belt - 0.004, -0.012), (r_belt + 0.007, -0.004), (r_belt + 0.007, 0.032), (r_belt - 0.004, 0.038)], (0, 0, 0), 22, tie_color, mat, closed=True)

def ore_backpack(mb, body=None):
    """Madencinin sırtında ahşap çerçeveli örgü sepet + parıldayan altın cevheri ve taş parçaları."""
    b = body or {}
    wx = b.get('wx', 1.0)
    y0 = -0.165 * wx
    # Sepet gövdesi
    mb.lathe([(0.0, 0.0), (0.095, 0.0), (0.112, 0.14), (0.122, 0.26), (0.116, 0.27)], (0, y0 - 0.07, -0.02), 16, (0.46, 0.31, 0.15), 'wood')
    # Demir/deri çemberler
    for zc, rc in ((0.06, 0.106), (0.20, 0.121)):
        mb.lathe([(rc, zc - 0.01), (rc + 0.006, zc), (rc, zc + 0.01)], (0, y0 - 0.07, -0.02), 16, DLEATHER, 'leather', closed=True)
    # Omuz kayışları
    for sx in (-1, 1):
        mb.beam((sx * 0.07, y0 - 0.02, 0.22), (sx * 0.11, 0.08, 0.29), 0.024, 0.008, Vector((0, 0, 1)), DLEATHER, 'leather')
        mb.beam((sx * 0.11, 0.08, 0.29), (sx * 0.12, 0.12, 0.04), 0.024, 0.008, Vector((0, 1, 0)), DLEATHER, 'leather')
    # Sepetten taşan altın cevheri parçaları
    rng = random.Random(42)
    for ox, oy, oz, is_gold in [(-0.04, 0.0, 0.26, True), (0.04, -0.02, 0.27, True), (0.0, 0.03, 0.28, True),
                                (-0.03, -0.04, 0.25, False), (0.05, 0.03, 0.25, False), (0.01, -0.02, 0.30, True)]:
        col = (1.0, 0.78, 0.22) if is_gold else (0.45, 0.43, 0.40)
        mb.rock((ox, y0 - 0.07 + oy, oz), (0.042, 0.038, 0.036), col, 'gold' if is_gold else 'metal', 1, rng)

def knife(mb, z=0.0):
    a = Vector((0.12, 0.09, z - 0.01))
    b = a + Vector((0.02, 0.03, -0.15))
    mb.cyl(a, b, 0.016, 0.009, 8, DLEATHER, 'leather')
    mb.cyl(a, a + Vector((-0.006, -0.01, 0.065)), 0.011, None, 6, (0.4, 0.25, 0.11), 'wood')
    mb.sphere(a + Vector((-0.006, -0.01, 0.07)), 0.014, (1, 1, 1), GOLD, 'gold', 6, 4)

def belt(mb, z=0.0, color=LEATHER, pouch=True, scabbard=False, body=None):
    b = body or {}
    wx = b.get('wx', 1.0)
    rb = 0.145 * wx
    mb.lathe([(rb, z - 0.006), (rb + 0.009, z), (rb + 0.009, z + 0.042), (rb, z + 0.048)], (0, 0, 0), 22, color, 'leather', closed=True)
    mb.obox((0, rb + 0.010, z + 0.021), Vector((0.024, 0, 0)), Vector((0, 0.006, 0)), Vector((0, 0, 0.024)), GOLD, 'gold')
    if pouch:
        mb.box(0.075 * wx, 0.095 * wx, z - 0.072, 0.132 * wx, 0.138 * wx, z + 0.01, DLEATHER, 'leather')
        mb.box(0.073 * wx, 0.093 * wx, z - 0.006, 0.134 * wx, 0.140 * wx, z + 0.014, color, 'leather')
        rivets(mb, [(0.103 * wx, 0.141 * wx, z + 0.004)], 0.005, GOLD)
    if scabbard:
        a = Vector((-0.148 * wx, 0.055, z + 0.01))
        b_ = a + Vector((-0.05, -0.22, -0.31))
        mb.cyl(a, b_, 0.022, 0.015, 10, DLEATHER, 'leather')
        mb.cyl(b_, b_ + (b_ - a).normalized() * 0.032, 0.016, 0.004, 8, GOLD, 'gold')
        mb.cyl(a, a + (a - b_).normalized() * 0.022, 0.025, None, 10, GOLD, 'gold')

def pauldron(mb, sx, color=STEEL, trim=GOLD, body=None):
    b = body or {}
    s = b.get('sx', 1.0)
    c = (sx * 0.145 * s, 0, 0.278)
    # 3 kademeli gotik çelik omuzluk + altın şerit ve perçinler
    mb.sphere(c, 0.080, (1.06, 1.12, 0.72), color, 'steel', 16, 9)
    mb.sphere((c[0] + sx * 0.016, 0, c[2] - 0.034), 0.074, (1.10, 1.16, 0.44), color, 'steel', 16, 7)
    mb.sphere((c[0] + sx * 0.026, 0, c[2] - 0.062), 0.064, (1.08, 1.12, 0.36), DSTEEL, 'steel', 14, 6)
    rivets(mb, [(c[0] + sx * 0.036, sy * 0.058, c[2] + 0.018) for sy in (-1, 1)], 0.006, trim)

def cuirass(mb, color=STEEL, body=None):
    b = body or {}
    prof = _sc_prof([(0.160, -0.08), (0.146, 0.0), (0.142, 0.10), (0.158, 0.21), (0.138, 0.28), (0.074, 0.315)],
                    b.get('sx', 1.0), b.get('wx', 1.0), b.get('hx', 1.0))
    mb.lathe(prof, (0, 0, 0), 24, color, 'steel')
    mb.obox((0, prof[3][0] + 0.004, 0.13), Vector((0.007, 0, 0)), Vector((0, 0.007, 0)), Vector((0, 0, 0.125)), DSTEEL, 'steel')
    mb.lathe([(prof[0][0] + 0.005, -0.092), (prof[0][0] + 0.012, -0.086), (prof[0][0] + 0.012, -0.064), (prof[0][0] + 0.005, -0.058)],
             (0, 0, 0), 24, GOLD, 'gold', closed=True)

def quiver(mb, team_col=None):
    """Orta çağ uzun yaycı bel/kalça sadağı (sağ kalçada arkaya eğik → pelerinle hiç çakışmaz, oklar net görünür)."""
    q = Vector((0.155, -0.11, -0.23))
    top = Vector((0.165, 0.03, 0.02))
    d = (top - q).normalized()
    mb.cyl(q, top, 0.038, 0.048, 14, LEATHER, 'leather')
    mb.cyl(top - d * 0.022, top, 0.052, 0.052, 14, GOLD, 'gold')
    mb.cyl(q + d * 0.07, q + d * 0.095, 0.044, 0.044, 14, DLEATHER, 'leather')
    # Kemere bağlanan askı + çapraz göğüs kayışı ve pirinç toka
    mb.cyl((0.145, 0.01, 0.02), (0.125, 0.02, 0.04), 0.010, 0.010, 6, DLEATHER, 'leather')
    mb.beam((0.11, 0.132, 0.27), (-0.11, 0.138, -0.02), 0.022, 0.008, Vector((0, 1, 0.2)), DLEATHER, 'leather')
    mb.obox((0.01, 0.145, 0.14), Vector((0.015, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.015)), GOLD, 'gold')
    fletch = team_col or (0.85, 0.18, 0.12)
    for i in range(7):
        ang = i * 2.399
        rad = 0.022 * (0.35 + 0.65 * (i / 6.0))
        o = Vector((math.cos(ang) * rad * 0.7, math.sin(ang) * rad, 0))
        ad = (d + Vector((math.cos(ang) * 0.06, math.sin(ang) * 0.06, 0.10))).normalized()
        mb.cyl(top + o, top + o + ad * 0.135, 0.0042, None, 5, (0.62, 0.46, 0.26), 'wood')
        mb.cyl(top + o + ad * 0.085, top + o + ad * 0.142, 0.014, 0.003, 5, (0.96, 0.94, 0.88) if i % 2 else fletch, 'cloth')

def cape(mb, color, trim=None, long=False, split=False):
    """Çok segmentli, pileli ve dalgalı 3B kumaş pelerin (eski düz 4 köşeli karton levhanın yerine)."""
    z_top = 0.305
    z_bot = -0.28 if long else -0.17
    nu, nv = 10, 7
    verts = []
    for iv in range(nv + 1):
        v = iv / nv                                      # 0 = omuz, 1 = etek ucu
        z = z_top + (z_bot - z_top) * v
        # Omuzda dar, aşağı doğru zarifçe açılan etek + doğal dışbükey yay
        half_w = 0.132 + 0.088 * (v ** 0.85)
        y_base = -0.122 - 0.105 * (v ** 1.15) - 0.018 * math.sin(v * math.pi)
        for iu in range(nu + 1):
            u = (iu / nu) * 2.0 - 1.0                    # -1 .. +1
            x = u * half_w
            # Omuz sarımı (u uçları hafif öne kıvrılır) + 3 doğal kumaş pilesi
            wrap_y = 0.032 * (u * u) * (1.0 - 0.55 * v)
            pleat = (0.016 * v) * math.cos(u * math.pi * 2.5)
            # Etek ucu ortada hafifçe uzar (korucu/şövalye kesimi)
            z_hem = -0.028 * (1.0 - u * u) * (v ** 2) if split else 0.0
            verts.append((x, y_base + wrap_y + pleat, z + z_hem))
    stride = nu + 1
    # Gerçek 5 mm kumaş kalınlığı (ön + arka yüzey; üst üste binen çift yüzlü Z-fighting sıfır!)
    verts_in = [(x, y + 0.006, z) for (x, y, z) in verts]
    n_tot = len(verts)
    faces = []
    for iv in range(nv):
        for iu in range(nu):
            a = iv * stride + iu
            faces.append((a, a + 1, a + stride + 1, a + stride))
            b = n_tot + a
            faces.append((b + stride, b + stride + 1, b + 1, b))
    # Kenar dikişleri (sol, sağ, alt)
    for iv in range(nv):
        a0, a1 = iv * stride, (iv + 1) * stride
        faces.append((a0, a1, n_tot + a1, n_tot + a0))
        r0, r1 = iv * stride + nu, (iv + 1) * stride + nu
        faces.append((r0, n_tot + r0, n_tot + r1, r1))
    for iu in range(nu):
        b0, b1 = nv * stride + iu, nv * stride + iu + 1
        faces.append((b0, n_tot + b0, n_tot + b1, b1))
    mb.add(verts + verts_in, faces, color, 'cloth', smooth=True)
    if trim:
        # Alt etek altın/deri şeridi (pelerinin dış yüzeyinden 3 mm taşar → sıfır Z-fighting)
        tmat = 'gold' if trim == GOLD else 'leather'
        t_verts = []
        for iv_off in (nv - 1, nv):
            for iu in range(nu + 1):
                p = verts[iv_off * stride + iu]
                t_verts.append((p[0], p[1] - 0.0035, p[2]))
        t_faces = [(iu, iu + 1, stride + iu + 1, stride + iu) for iu in range(nu)]
        mb.add(t_verts, t_faces, trim, tmat, smooth=True)

# ---------------------------------------------------------------- silahlar (bilek çerçevesi: el (0,0,0); kol sarkıkken fwd öne-yukarı)
FWD = Vector((0, 0.92, 0.38)).normalized()

def sword(mb, L=0.46, team=None):
    """Orta çağ şövalye/piyade kılıcı: kanallı ağız, kıvrık altın balçak, sargılı kabza, tekerlek topuz."""
    g0 = Vector((0, 0, 0))
    f = FWD
    sv = Vector((1, 0, 0))
    nrm = f.cross(sv)
    for i in range(4):
        mb.cyl(g0 - f * (0.058 - i * 0.027), g0 - f * (0.036 - i * 0.027), 0.017, None, 8, DLEATHER if i % 2 else LEATHER, 'leather')
    mb.cyl(g0 - f * 0.080, g0 - f * 0.062, 0.026, None, 12, GOLD, 'gold')
    for s in (-1, 1):
        a = g0 + f * 0.056
        mb.cyl(a, a + sv * s * 0.078 + f * 0.014, 0.010, 0.006, 6, GOLD, 'gold')
        mb.sphere(a + sv * s * 0.080 + f * 0.015, 0.011, (1, 1, 1), GOLD, 'gold', 6, 4)
    mb.obox(g0 + f * 0.056, f * 0.013, sv * 0.022, nrm * 0.013, GOLD, 'gold')
    b0 = g0 + f * 0.068
    V = [b0 - sv * 0.026, b0 + sv * 0.026, b0 + f * L + sv * 0.019, b0 + f * (L + 0.068), b0 + f * L - sv * 0.019]
    t = 0.0058
    mb.add([p + nrm * t for p in V] + [p - nrm * t for p in V],
           [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)], (0.91, 0.92, 0.96), 'steel')
    for s in (1, -1):
        mb.obox(b0 + f * (L * 0.42) + nrm * s * t, f * (L * 0.38), sv * 0.0055, nrm * 0.0014, (0.42, 0.44, 0.50), 'steel')

def shield_round(mb, paint, emb):
    """Yuvarlak kalkan: ahşap tahtalar, perçinli çelik çember, kabartma göbek, takım haç arması."""
    c = Vector((-0.055, 0.055, 0.075))
    n = Vector((-0.55, 0.83, 0)).normalized()
    up = Vector((0, 0, 1))
    rt = n.cross(up).normalized()
    R = 0.195
    mb.cyl(c - n * 0.014, c + n * 0.012, R + 0.010, None, 32, DSTEEL, 'steel')
    mb.cyl(c - n * 0.010, c + n * 0.017, R - 0.006, None, 32, paint, 'woodh')
    for k in (-2, -1, 0, 1, 2):
        mb.obox(c + n * 0.0175 + rt * (k * 0.072), up * (math.sqrt(max(0, R * R - (k * 0.072) ** 2)) - 0.01),
                rt * 0.002, n * 0.0008, (paint[0] * 0.45, paint[1] * 0.45, paint[2] * 0.45), 'woodh')
    mb.obox(c + n * 0.019, up * (R - 0.012), rt * 0.024, n * 0.0025, emb, 'gold' if emb == GOLD else 'cloth')
    mb.obox(c + n * 0.019 + up * 0.032, rt * (R - 0.030), up * 0.024, n * 0.0025, emb, 'gold' if emb == GOLD else 'cloth')
    mb.lathe([(0.054, 0.0), (0.048, 0.022), (0.030, 0.038), (0.0, 0.046)], (0, 0, 0), 18, STEEL, 'steel',
             xf=Matrix.Translation(c + n * 0.017) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    rivets(mb, [c + n * 0.018 + (rt * math.cos(a) + up * math.sin(a)) * (R - 0.010) for a in [i * math.pi / 8 for i in range(16)]], 0.0058, GOLD, 'gold')

def shield_kite(mb, paint, emb):
    c = Vector((-0.055, 0.055, 0.075))
    n = Vector((-0.55, 0.83, 0)).normalized()
    up = Vector((0, 0, 1))
    rt = n.cross(up).normalized()
    prof = [(-0.14, 0.17), (0.14, 0.17), (0.145, 0.0), (0.0, -0.24), (-0.145, 0.0)]
    mb.prism([(x * 1.07, y * 1.05) for x, y in prof], c - n * 0.004, rt, up, n, -0.012, 0.005, DSTEEL, 'steel')
    mb.prism(prof, c, rt, up, n, -0.010, 0.014, paint, 'woodh')
    for s in (-1, 1):
        a = c + n * 0.015 + up * 0.045
        b = c + n * 0.015 + rt * (s * 0.128) + up * -0.075
        mb.beam(a, b, 0.038, 0.003, n, emb, 'gold' if emb == GOLD else 'cloth')
    mb.sphere(c + n * 0.016 + up * 0.095, 0.024, (1, 1, 0.5), GOLD, 'gold', 10, 6)
    rivets(mb, [c + n * 0.015 + rt * x * 0.91 + up * y * 0.91 for x, y in prof], 0.0065, GOLD)

# ---------------------------------------------------------------- esnek uzun/recurve yay (wrL yerel çerçevesi)
# Kol hedefe uzandığında (shL.x = pi/2): yerel +Y = DÜNYA YUKARI (+Z), yerel -Z = DÜNYA İLERİ (+Y hedef),
# yerel +Z = OKÇUYA DOĞRU (kirişin çekildiği yön). Yay boyu ~0.94 m (gerçek orta çağ recurve uzun yayı).
def bow_curve_pts(draw=0.0, n=21):
    """Çekiş miktarına (draw 0..1) göre esneyen recurve yay noktaları (wrL yerel uzayında)."""
    pts = []
    for i in range(n):
        u = (i / (n - 1)) * 2.0 - 1.0                   # -1 (alt uç) .. +1 (üst uç)
        au = abs(u)
        # Uzunluk çekişte uçlarda hafif kısalır; kollar geriye (+Z) bükülür
        half_len = 0.47 - 0.045 * draw
        y = half_len * math.sin(u * 1.18) / math.sin(1.18)
        # Ana yay kavis + çekiş esnemesi (kabza 0, uçlar geriye +Z)
        bend = (0.145 + 0.135 * draw) * (au ** 1.85)
        # Recurve uç kıvrımı: en uçlarda hafif öne (-Z) kıvrılan zarif boynuz uçlar
        recurve = -0.026 * max(0.0, (au - 0.72) / 0.28) ** 2 * (1.0 - 0.45 * draw)
        z = bend + recurve
        pts.append(Vector((0.0, y, z)))
    return pts

BOW_PTS = bow_curve_pts(0.0)

def arrow(mb, team_col=None):
    """Ok (yerel +y boyunca, nock 0 → uç 0.64 m): ahşap gövde, çelik yaprak uç, 3 tüylü yelek."""
    mb.cyl((0, -0.02, 0), (0, 0.56, 0), 0.0050, 0.0046, 6, (0.64, 0.48, 0.28), 'wood')
    # Çelik yaprak ok ucu
    mb.cyl((0, 0.555, 0), (0, 0.635, 0), 0.015, 0.0, 6, STEEL, 'steel')
    mb.cyl((0, 0.538, 0), (0, 0.562, 0), 0.0075, 0.0075, 6, DSTEEL, 'steel')
    # Nock (kiriş çentiği)
    mb.cyl((0, -0.026, 0), (0, -0.008, 0), 0.006, 0.006, 6, (0.85, 0.80, 0.68), 'plain')
    fcol = team_col or (0.62, 0.08, 0.05)
    for k in range(3):
        a = 2 * math.pi * k / 3
        d = Vector((math.cos(a), 0, math.sin(a))) * 0.022
        col = (0.94, 0.92, 0.86) if k else fcol
        mb.add([(0, -0.012, 0), (0, 0.095, 0), Vector((0, 0.075, 0)) + d, Vector((0, -0.005, 0)) + d],
               [(0, 1, 2, 3), (3, 2, 1, 0)], col, 'cloth')

def string_mat():
    if 'u_string' not in MAT:
        m = bpy.data.materials.new('u_string')
        m.use_nodes = True
        bs = m.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value = (0.90, 0.86, 0.74, 1)
        bs.inputs['Roughness'].default_value = 0.55
        MAT['u_string'] = m
    return MAT['u_string']

def bow_wood_mat():
    if 'u_bowwood' not in MAT:
        m = mat_base('u_bowwood', rough=0.52, nscale=14, namt=0.22, bump=0.25)
        # Vertex color yerine sabit sıcak porsuk ağacı rengi (CURVE nesnelerinde vertex color olmaz)
        nt = m.node_tree
        bs = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
        for lk in list(bs.inputs['Base Color'].links):
            nt.links.remove(lk)
        bs.inputs['Base Color'].default_value = (0.44, 0.24, 0.09, 1.0)
        set_in(bs, 'Coat Weight', 0.14)
        set_in(bs, 'Coat Roughness', 0.28)
        MAT['u_bowwood'] = m
    return MAT['u_bowwood']

def longbow_grip(mb):
    """Yayın eldeki deri kabzası (esneyen ahşap kollar bow_hook tarafından CURVE olarak eklenir)."""
    mb.cyl((0, -0.072, 0), (0, 0.072, 0), 0.0145, 0.0145, 10, DLEATHER, 'leather')
    for y in (-0.068, 0.068):
        mb.cyl((0, y - 0.008, 0), (0, y + 0.008, 0), 0.016, 0.016, 10, GOLD, 'gold')

def pickaxe(mb):
    """Dövme demir orta çağ kazması: eğri kavisli çift uç + ahşap sap + demir bilezik."""
    g0 = Vector((0, 0, 0))
    f = FWD
    mb.cyl(g0 - f * 0.10, g0 + f * 0.44, 0.017, 0.015, 8, (0.44, 0.28, 0.14), 'wood')
    hd = g0 + f * 0.41
    up = f.cross(Vector((1, 0, 0))).normalized()
    mb.box(-0.022, hd.y - 0.025, hd.z - 0.025, 0.022, hd.y + 0.025, hd.z + 0.025, DSTEEL, 'steel') if False else None
    mb.cyl(hd - f * 0.025, hd + f * 0.025, 0.024, 0.024, 8, DSTEEL, 'steel')
    # İki yana hafif geriye eğri sivri uç + düz keski ucu
    mb.cyl(hd, hd + up * 0.17 - f * 0.055, 0.022, 0.003, 8, STEEL, 'steel')
    mb.cyl(hd, hd - up * 0.14 - f * 0.045, 0.022, 0.009, 8, STEEL, 'steel')

def ladle(mb):
    """Oyma ahşap büyük kepçe."""
    g0 = Vector((0, 0, 0))
    f = FWD
    mb.cyl(g0 - f * 0.06, g0 + f * 0.40, 0.012, 0.010, 8, (0.48, 0.32, 0.16), 'wood')
    c = g0 + f * 0.44
    mb.lathe([(0.0, -0.028), (0.045, -0.020), (0.062, 0.008), (0.056, 0.012), (0.036, -0.012), (0.0, -0.016)],
             (0, 0, 0), 14, (0.52, 0.34, 0.17), 'wood',
             xf=Matrix.Translation(c) @ f.to_track_quat('Y', 'Z').to_matrix().to_4x4())

ITEMS = {
    'sword': lambda mb, cfg: sword(mb, cfg.get('blade', 0.46)),
    'shield_round': lambda mb, cfg: shield_round(mb, cfg['paint'], cfg['emb']),
    'shield_kite': lambda mb, cfg: shield_kite(mb, cfg['paint'], cfg['emb']),
    'bow': lambda mb, cfg: longbow_grip(mb),
    'pick': lambda mb, cfg: pickaxe(mb),
    'ladle': lambda mb, cfg: ladle(mb),
}

# ---------------------------------------------------------------- bacak / ayak (bilek çerçevesi: bilek (0,0,0), taban -0.05)
def boot(mb, color, cuff=None):
    mb.sphere((0, 0.0, -0.005), 0.048, (0.98, 1.05, 0.90), color, 'leather', 12, 7)
    mb.box(-0.046, -0.054, -0.048, 0.046, 0.082, -0.010, color, 'leather')
    mb.sphere((0, 0.082, -0.030), 0.046, (0.98, 0.72, 0.44), color, 'leather', 12, 6)
    mb.box(-0.049, -0.058, -0.052, 0.049, 0.102, -0.043, DLEATHER, 'plain')

# ---------------------------------------------------------------- savaş atı (gövde çerçevesi: at gövde merkezi)
def horse_body(mb, coat):
    """Pürüzsüz çok halkalı anatomik savaş atı gövdesi: geniş göğüs, kıvrımlı bel, kaslı sağrı, cidago."""
    # Y ekseni boyunca (arkadan öne) 11 anatomik kesit halkası (18 köşe)
    n = 18
    # (y, z_center, rx_width, rz_top, rz_bot)
    sections = [
        (-0.44,  0.03, 0.045, 0.045, 0.045),
        (-0.40,  0.03, 0.125, 0.115, 0.110),
        (-0.32,  0.03, 0.185, 0.160, 0.150),   # sağrı (hindquarters)
        (-0.20,  0.01, 0.182, 0.155, 0.162),
        (-0.06, -0.01, 0.174, 0.145, 0.165),   # bel / karın
        ( 0.08,  0.00, 0.182, 0.168, 0.176),   # derin göğüs kafesi
        ( 0.18,  0.03, 0.188, 0.190, 0.168),   # cidago (withers) + omuz
        ( 0.28,  0.02, 0.165, 0.160, 0.152),   # göğüs önü
        ( 0.36,  0.00, 0.112, 0.105, 0.105),
        ( 0.40, -0.01, 0.042, 0.040, 0.040),
    ]
    rings = []
    for y, zc, rx, rzt, rzb in sections:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            # Sağrıda hafif çift lop kas çukuru
            dip = -0.012 * (sa ** 4) if -0.36 <= y <= -0.18 and sa > 0 else 0.0
            ring.append((rx * ca, y, zc + rz * sa + dip))
        rings.append(ring)
    loft_rings(mb, rings, coat, 'coat', smooth=True, cap_start=True, cap_end=True)

def horse_neck(mb, coat, dark):
    """Kavisli, kaslı savaş atı boynu + süpürülmüş akıcı yele."""
    n = 16
    # (y, z, rx, ry_fwd, ry_back)
    sec = [
        (-0.04, -0.06, 0.132, 0.145, 0.135),
        ( 0.00,  0.02, 0.118, 0.135, 0.125),
        ( 0.05,  0.11, 0.098, 0.118, 0.108),
        ( 0.09,  0.19, 0.082, 0.100, 0.090),
        ( 0.12,  0.26, 0.068, 0.084, 0.075),
    ]
    rings = []
    for y, z, rx, ryf, ryb in sec:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            ry = ryf if sa >= 0 else ryb
            ring.append((rx * ca, y + ry * sa, z))
        rings.append(ring)
    loft_rings(mb, rings, coat, 'coat', smooth=True, cap_start=True, cap_end=True)
    mane(mb, dark)

def horse_head_mesh(mb, coat, dark):
    """Zarif anatomik at başı: alın, elmacık, daralan burun, yumuşak burun ucu, dik kulaklar, gözler."""
    # Baş ekseni boyunca (enseden burun ucuna) loft: (y, z, rx, rz_top, rz_bot)
    n = 16
    sec = [
        (-0.04,  0.055, 0.058, 0.055, 0.052),
        ( 0.01,  0.042, 0.078, 0.066, 0.078),   # yanak / çene genişliği
        ( 0.07,  0.005, 0.064, 0.055, 0.062),
        ( 0.14, -0.042, 0.052, 0.046, 0.048),
        ( 0.20, -0.078, 0.048, 0.044, 0.042),   # burun ucu
        ( 0.23, -0.092, 0.032, 0.028, 0.026),
    ]
    rings = []
    for y, z, rx, rzt, rzb in sec:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            ring.append((rx * ca, y, z + rz * sa))
        rings.append(ring)
    loft_rings(mb, rings, coat, 'coat', smooth=True, cap_start=True, cap_end=True)
    # Yumuşak kadife burun ucu
    mb.sphere((0, 0.205, -0.084), 0.048, (0.98, 1.05, 0.88), (coat[0] * 0.72, coat[1] * 0.70, coat[2] * 0.70), 'coat', 14, 8)
    for sx in (-1, 1):
        # Dik ve kıvrımlı at kulakları
        mb.cyl((sx * 0.036, -0.015, 0.095), (sx * 0.048, -0.010, 0.185), 0.022, 0.004, 8, coat, 'coat')
        # Parlak gözler + kaş çıkıntısı
        mb.sphere((sx * 0.062, 0.048, 0.046), 0.016, (0.9, 1.0, 1.0), (0.03, 0.02, 0.02), 'plain', 8, 5)
        mb.sphere((sx * 0.025, 0.238, -0.084), 0.010, (1, 1, 1.3), (0.04, 0.03, 0.03), 'plain', 6, 4)
    # Perçem
    mb.cyl((0, 0.015, 0.105), (0, 0.085, 0.065), 0.026, 0.006, 8, dark, 'hair')

def saddle(mb, team):
    """Şövalye eyeri + pileli kumaş turnuva örtüsü (caparison): göğüs ve sağrıya kıvrımla dökülen
    simli kenarlı zırh örtüsü, deri eyer, kolan ve altın madalyonlu göğüslük."""
    tc = TEAM[team]
    emb = emblem_color(team)
    # 1) Pileli eyer ve sağrı örtüsü (eski sert silindir kabuğun yerine kıvrımlı etek)
    drape_pleated(mb, -0.45, -0.11, 0.03, 0.220, 0.200, -0.38, math.pi + 0.38, tc['cloth'], emb)
    # 2) Ön göğüs turnuva örtüsü (atın göğsünden dökülen pileli etek)
    drape_pleated(mb, 0.10, 0.37, 0.01, 0.210, 0.188, -0.30, math.pi + 0.30, tc['cloth'], emb, front=True)
    # Orta eyer altı örtüsü
    for sx in (-1, 1):
        q = [(sx * 0.05, 0.12, 0.185), (sx * 0.05, -0.18, 0.185), (sx * 0.215, -0.20, -0.02), (sx * 0.215, 0.14, -0.02)]
        f = (0, 1, 2, 3) if sx > 0 else (3, 2, 1, 0)
        mb.add(q, [f], tc['cloth'], 'cloth', smooth=True)
        mb.add([(sx * 0.216, 0.14, 0.0), (sx * 0.216, -0.20, 0.0), (sx * 0.218, -0.202, -0.028), (sx * 0.218, 0.142, -0.028)], [f], emb, 'gold')
    mb.box(-0.05, -0.2, 0.178, 0.05, 0.1, 0.19, tc['cloth'], 'cloth')
    # Deri eyer oturak, yüksek ön ve arka kaşlar
    mb.sphere((0, -0.04, 0.202), 0.102, (1.05, 1.48, 0.30), LEATHER, 'leather', 18, 9)
    mb.cyl((0, 0.10, 0.21), (0, 0.118, 0.305), 0.052, 0.030, 12, LEATHER, 'leather')
    mb.sphere((0, 0.120, 0.310), 0.032, (1, 1, 0.8), GOLD, 'gold', 10, 6)
    wrap(mb, [(0.088, 0.0), (0.094, 0.055), (0.078, 0.092)], 200, 340, LEATHER, 'leather', n=12, c=(0, -0.10, 0.20))
    for sx in (-1, 1):
        mb.box(sx * 0.10 - 0.006, -0.14, 0.06, sx * 0.10 + 0.006, 0.06, 0.20, DLEATHER, 'leather')
        mb.beam((sx * 0.195, 0.03, 0.10), (sx * 0.125, 0.03, -0.17), 0.042, 0.009, Vector((sx, 0, 0)), DLEATHER, 'leather')
    # Göğüslük kayışı, çelik göğüs zırhı (peytral) ve altın hanedan madalyonu
    pts = [(-0.195, 0.12, 0.12), (-0.125, 0.32, -0.01), (0.0, 0.39, -0.04), (0.125, 0.32, -0.01), (0.195, 0.12, 0.12)]
    for a, b in zip(pts, pts[1:]):
        mb.beam(a, b, 0.036, 0.010, Vector((0, 1, 0.2)), DLEATHER, 'leather')
    # Çelik savaş atı göğüs zırh plakaları (peytral) + altın perçinler
    wrap(mb, [(0.214, -0.09), (0.224, -0.01), (0.210, 0.07)], 38, 142, STEEL, 'steel', n=14, c=(0, 0.19, 0.0))
    wrap(mb, [(0.218, -0.094), (0.220, -0.076)], 38, 142, GOLD, 'gold', n=14, c=(0, 0.19, 0.0))
    rivets(mb, [(0.225 * math.cos(math.radians(a)), 0.19 + 0.225 * math.sin(math.radians(a)), 0.05) for a in (52, 74, 106, 128)], 0.007, GOLD)
    mb.cyl((0, 0.405, -0.03), (0, 0.422, -0.03), 0.044, None, 16, GOLD, 'gold')
    mb.cyl((0, 0.422, -0.03), (0, 0.429, -0.03), 0.025, None, 16, tc['cloth'], 'cloth')

def drape_pleated(mb, y0, y1, cz, rx, rz, a0, a1, color, trim, front=False):
    """Atın sağrısına ve göğsüne dökülen pileli, altın biyeli kumaş örtü (caparison)."""
    ny, na = 7, 18
    verts = []
    for iy in range(ny + 1):
        vy = iy / ny
        y = y0 + (y1 - y0) * vy
        # Uçlara doğru doğal hafif daralma (gövdeye sarılır)
        taper = 1.0 - 0.14 * ((vy - 0.5) * 2.0) ** 2
        for ia in range(na + 1):
            a = a0 + (a1 - a0) * (ia / na)
            # Yan eteklerde (a uçlarında) kumaş pile dalgası
            skirt = max(0.0, 1.0 - max(0.0, math.sin(a)) * 1.4)
            pleat = 0.014 * skirt * math.sin(vy * math.pi * 4.0)
            flare = 0.018 * skirt
            r_x = (rx * taper) + flare + pleat
            r_z = rz * taper
            # Etek ucu hafif aşağı uzar
            z_drop = -0.045 * skirt * (0.85 + 0.15 * math.cos(vy * math.pi * 4.0))
            verts.append((r_x * math.cos(a), y, cz + r_z * math.sin(a) + z_drop))
    stride = na + 1
    faces = []
    for iy in range(ny):
        for ia in range(na):
            p = iy * stride + ia
            faces.append((p, p + 1, p + stride + 1, p + stride))
    mb.add(verts, faces, color, 'cloth', smooth=True)
    # Altın kenar şeridi (iki yan etek ucunda, dış yüzeyden 4 mm taşar)
    for ia_idx in (0, na - 1):
        tv, tf = [], []
        for iy in range(ny + 1):
            p0 = verts[iy * stride + ia_idx]
            p1 = verts[iy * stride + ia_idx + 1]
            s = 1.0 if p0[0] >= 0 else -1.0
            tv.append((p0[0] + s * 0.004, p0[1], p0[2]))
            tv.append((p1[0] + s * 0.004, p1[1], p1[2]))
        for iy in range(ny):
            a = iy * 2
            tf.append((a, a + 1, a + 3, a + 2))
        mb.add(tv, tf, trim, 'gold', smooth=True)

def bridle(mb, team):
    """Başlık: yanak kayışları, alın bandı, burunluk, gem halkaları, dizgin."""
    tc = TEAM[team]
    for sx in (-1, 1):
        mb.beam((sx * 0.072, 0.02, 0.07), (sx * 0.056, 0.16, -0.06), 0.014, 0.006, Vector((sx, 0, 0)), DLEATHER, 'leather')
        mb.cyl((sx * 0.056, 0.17, -0.07), (sx * 0.064, 0.17, -0.07), 0.017, None, 12, GOLD, 'gold')
        mb.cyl((sx * 0.058, 0.165, -0.075), (sx * 0.10, -0.08, -0.16), 0.005, None, 5, DLEATHER, 'leather')
    mb.lathe([(0.081, -0.008), (0.086, 0.0), (0.081, 0.008)], (0, 0.035, 0.065), 16, tc['cloth'], 'cloth', closed=True,
             xf=Matrix.Translation((0, 0.035, 0.065)) @ Matrix.Rotation(-0.5, 4, 'X') @ Matrix.Translation((0, -0.035, -0.065)))
    mb.lathe([(0.058, -0.007), (0.062, 0.0), (0.058, 0.007)], (0, 0.14, -0.048), 16, DLEATHER, 'leather', closed=True,
             xf=Matrix.Translation((0, 0.14, -0.048)) @ Matrix.Rotation(-0.6, 4, 'X') @ Matrix.Translation((0, -0.14, 0.048)))

def chanfron(mb, paint=None):
    """Savaş atı yüz zırhı: oluklu çelik alın plakası, yanak zırhları, altın alın mahmuzu, perçinler ve sorguç."""
    up = Vector((0, 0.6, 0.8)).normalized()
    mb.prism([(-0.054, 0.088), (0.054, 0.088), (0.038, -0.128), (0.0, -0.158), (-0.038, -0.128)], (0, 0.075, 0.055),
             Vector((1, 0, 0)), Vector((0, 0.85, -0.53)), up, -0.004, 0.008, STEEL, 'steel')
    # Orta altın sırt şeridi + alın mahmuzu (rondel spike)
    mb.beam((0, 0.035, 0.095), (0, 0.200, -0.040), 0.014, 0.008, up, GOLD, 'gold')
    mb.cyl((0, 0.115, 0.035), (0, 0.145, 0.075), 0.012, 0.002, 8, GOLD, 'gold')
    # Çelik yanak siperlikleri
    for sx in (-1, 1):
        mb.obox((sx * 0.068, 0.058, 0.030), Vector((0.006, 0, 0)), Vector((0, 0.042, -0.022)), Vector((0, 0.012, 0.026)), DSTEEL, 'steel')
    rivets(mb, [(sx * 0.044, 0.032, 0.090) for sx in (-1, 1)] + [(0, 0.205, -0.042)], 0.0065, GOLD)
    mb.cyl((0, 0.0, 0.105), (0, -0.01, 0.158), 0.014, 0.010, 8, GOLD, 'gold')
    if paint:
        pts = [(0, -0.008 - t * 0.095, 0.158 + 0.028 * math.sin(t * math.pi) - 0.032 * t) for t in (0, 0.35, 0.7, 1.0)]
        plume_crest(mb, pts, [0.016, 0.036, 0.032, 0.012], [0.007, 0.014, 0.011, 0.004], paint, 'cloth')

def mane(mb, dark, n=12):
    """Yele: boyun sırtı boyunca savrulan gür saç tutamları."""
    pts = [(0, -0.095 + t * 0.19, 0.01 + t * 0.27) for t in [i / 8 for i in range(9)]]
    hs = [0.028 + 0.034 * math.sin((i / 8) * math.pi) for i in range(9)]
    ws = [0.016 + 0.014 * math.sin((i / 8) * math.pi) for i in range(9)]
    plume_crest(mb, pts, hs, ws, dark, 'hair')
    rng = random.Random(7)
    for i in range(n):
        t = i / (n - 1)
        base = Vector((0, -0.08 + t * 0.18, 0.02 + t * 0.26))
        side = 0.042 if i % 2 else -0.022
        tip = base + Vector((side + rng.uniform(-0.01, 0.01), -0.045, -0.085 - 0.035 * rng.random()))
        mb.cyl(base, tip, 0.026, 0.005, 6, dark, 'hair')

def tail(mb, dark):
    """Gür, akıcı at kuyruğu."""
    pts = [(0, -0.02 - t * 0.16, -0.01 - t * 0.33) for t in [i / 6 for i in range(7)]]
    hs = [0.022, 0.042, 0.056, 0.060, 0.048, 0.030, 0.010]
    ws = [0.018, 0.034, 0.044, 0.046, 0.036, 0.022, 0.006]
    plume_crest(mb, pts, hs, ws, dark, 'hair')
    rng = random.Random(3)
    for i in range(6):
        a = Vector((rng.uniform(-0.02, 0.02), -0.07, -0.08))
        b = a + Vector((rng.uniform(-0.045, 0.045), -0.06 + rng.uniform(-0.02, 0.02), -0.29 + rng.uniform(-0.03, 0.03)))
        mb.cyl(a, b, 0.024, 0.004, 6, dark, 'hair')

def hoof(mb, dark, feather=None):
    """Toynak: bukağı, saç püskülü, eğimli toynak."""
    mb.sphere((0, 0.004, -0.2), 0.035, (1, 1.05, 1), feather or dark, 'coat', 10, 6)
    if feather:
        mb.cyl((0, -0.01, -0.195), (0, -0.022, -0.246), 0.030, 0.012, 8, feather, 'hair')
    mb.cyl((0, 0.008, -0.212), (0, 0.016, -0.257), 0.037, 0.046, 14, (0.11, 0.085, 0.068), 'hoof')
