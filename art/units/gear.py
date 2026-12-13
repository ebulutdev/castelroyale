# Teçhizat kütüphanesi: miğferler, zırhlar, silahlar, kalkanlar, at takımı.
# Her parça bir MB'ye (mesh kurucu) kendi çerçevesinde eklenir; iskelet (rig.py) parçaları eklem çerçevelerine dağıtır.
# Yeni bir teçhizat eklemek için: buraya bir fonksiyon yaz, rig.py'deki cfg anahtarına bağla.
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, MAT, mat_base, TEAM ... build_assets.py içinden gelir)

GOLD = (0.82, 0.62, 0.2)
STEEL = (0.7, 0.71, 0.75)
DSTEEL = (0.42, 0.43, 0.47)
LEATHER = (0.33, 0.19, 0.09)
DLEATHER = (0.2, 0.11, 0.05)

# ---------------------------------------------------------------- birlik malzemeleri
# mat_base üzerine katmanlar: girinti kirlenmesi (AO), kenar aşınması (içten AO = dış bükey kenar), malzemeye özel
# BSDF ayarları (ten: alt yüzey saçılması, kumaş: kadifemsi parlaklık, metal: ince vernik + mikro çizik).
UNIT_MATS = {
    #  ad:      mat_base argümanları                                                     cavity edge  ekstra
    'plain':   (dict(rough=0.6, namt=0.05, bump=0),                                      0.35, 0.10, {}),
    'cloth':   (dict(rough=0.85, nscale=90, namt=0.08, bump=0.18),                       0.45, 0.06, {'Sheen Weight': 0.65, 'Sheen Roughness': 0.4}),
    'skin':    (dict(rough=0.48, nscale=24, namt=0.05, bump=0.04),                       0.3, 0.0, {'Subsurface Weight': 0.18, 'Subsurface Scale': 0.02}),
    'gold':    (dict(rough=0.24, metal=1.0, nscale=140, namt=0.04, bump=0.12),           0.5, 0.35, {'Coat Weight': 0.2, 'Coat Roughness': 0.08}),
    'metal':   (dict(rough=0.3, metal=1.0, nscale=140, namt=0.06, bump=0.15),            0.5, 0.35, {'Coat Weight': 0.15}),
    'steel':   (dict(rough=0.22, metal=1.0, nscale=160, namt=0.05, bump=0.18),           0.5, 0.45, {'Coat Weight': 0.25, 'Coat Roughness': 0.06}),
    'mail':    (dict(rough=0.5, metal=1.0, nscale=320, namt=0.45, bump=1.2),             0.65, 0.2, {}),
    'leather': (dict(rough=0.55, nscale=28, namt=0.18, bump=0.35),                       0.5, 0.3, {'Coat Weight': 0.08}),
    'wood':    (dict(rough=0.75, nscale=1.2, namt=0.32, bump=0.35, stretch=(14, 14, 1.2)), 0.45, 0.25, {}),
    'woodh':   (dict(rough=0.75, nscale=1.2, namt=0.32, bump=0.35, stretch=(1.2, 14, 14)), 0.45, 0.25, {}),
    'tile':    (dict(rough=0.6, nscale=12, namt=0.16, bump=0.3),                         0.4, 0.2, {}),
    'coat':    (dict(rough=0.48, nscale=60, namt=0.07, bump=0.06, sheen=0.3),             0.35, 0.0, {'Sheen Roughness': 0.35}),
    'hair':    (dict(rough=0.5, nscale=2.2, namt=0.35, bump=0.5, stretch=(16, 16, 1.0), sheen=0.4), 0.5, 0.0, {}),
    'hoof':    (dict(rough=0.35, nscale=40, namt=0.1, bump=0.15),                        0.3, 0.2, {}),
}

def ensure_materials():
    """Birlik malzemelerini kurar (sahne her kurulduğunda MAT sıfırlanır) ve genel adları bunlara yönlendirir."""
    if 'u_steel' not in MAT:
        for name, (kw, cavity, edge, extra) in UNIT_MATS.items():
            m = mat_base('u_' + name, **kw)
            layer_wear(m, cavity, edge)
            bs = next(n for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
            for k, v in extra.items():
                set_in(bs, k, v)
            if name == 'skin':
                set_in(bs, 'Subsurface Radius', (1.0, 0.45, 0.25))
            MAT['u_' + name] = m
        for k in ('mail', 'steel', 'leather', 'coat', 'hair', 'hoof'):
            MAT.setdefault(k, MAT['u_' + k])
    MAT_REMAP.clear()
    MAT_REMAP.update({k: 'u_' + k for k in UNIT_MATS})

def release_materials():
    MAT_REMAP.clear()

def emblem_color(team):
    return GOLD if team == 'red' else (0.88, 0.89, 0.92)

def rivets(mb, pts, r=0.006, color=GOLD, mat='gold'):
    for p in pts:
        mb.sphere(p, r, (1, 1, 1), color, mat, 6, 4)

def ring_pts(c, r, n, z=0.0, a0=0.0):
    return [(c[0] + r * math.cos(a0 + 2 * math.pi * i / n), c[1] + r * math.sin(a0 + 2 * math.pi * i / n), c[2] + z) for i in range(n)]

# ---------------------------------------------------------------- baş (baş çerçevesi: kafa merkezi (0,0,0.1))
def helm_nasal(mb, paint, plume):
    """Burun korumalı yuvarlak miğfer: perçinli alın bandı, yanak siperleri, takım renginde sorguç."""
    c = (0, 0, 0.1)
    mb.lathe([(0.113, 0.0), (0.111, 0.045), (0.097, 0.082), (0.066, 0.108), (0.03, 0.12), (0.0, 0.123)], c, 24, STEEL, 'steel', cap_top=False)
    mb.lathe([(0.117, -0.008), (0.122, -0.004), (0.122, 0.018), (0.116, 0.022)], c, 24, DSTEEL, 'steel', closed=True)
    rivets(mb, [(0.121 * math.cos(a), 0.121 * math.sin(a), 0.105) for a in [i * math.pi / 5 for i in range(10)]], 0.0055, GOLD)
    # tepe sırtı
    mb.obox((0, 0, 0.2), Vector((0, 0.1, 0)), Vector((0.006, 0, 0)), Vector((0, 0, 0.012)), DSTEEL, 'steel')
    # burun siperi
    mb.obox((0, 0.122, 0.07), Vector((0.011, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.042)), DSTEEL, 'steel')
    # yanak siperleri
    for sx in (-1, 1):
        mb.prism([(-0.03, 0.0), (0.035, 0.0), (0.03, -0.075), (-0.015, -0.085)], (sx * 0.112, 0.03, 0.1),
                 Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((sx, 0, 0)), -0.004, 0.004, STEEL, 'steel')
        rivets(mb, [(sx * 0.117, 0.03, 0.08)], 0.005)
    if plume:
        for i in range(9):
            t = i / 8
            mb.sphere((0, 0.055 - t * 0.17, 0.235 + 0.03 * math.sin(t * math.pi) - t * 0.05), 0.03 - 0.008 * t, (0.55, 1.4, 1.0), paint, 'cloth', 8, 5)

def helm_great(mb, paint):
    """Şövalye büyük miğferi: düz tepe, göz yarığı, nefes delikleri, haç takviyesi, sorguç."""
    c = (0, 0, 0.1)
    mb.lathe([(0.118, -0.07), (0.122, 0.0), (0.12, 0.06), (0.108, 0.105), (0.07, 0.125), (0.0, 0.13)], c, 24, STEEL, 'steel')
    mb.box(-0.09, 0.104, 0.095, 0.09, 0.124, 0.112, (0.03, 0.03, 0.03), 'plain')
    mb.obox((0, 0.123, 0.06), Vector((0.012, 0, 0)), Vector((0, 0.004, 0)), Vector((0, 0, 0.1)), GOLD, 'gold')
    mb.obox((0, 0.122, 0.13), Vector((0.1, 0, 0)), Vector((0, 0.004, 0)), Vector((0, 0, 0.008)), GOLD, 'gold')
    for sx in (-1, 1):
        for j in range(3):
            mb.sphere((sx * (0.04 + 0.016 * j), 0.118, 0.03 + 0.012 * j), 0.005, (1, 0.5, 1), (0.02, 0.02, 0.02), 'plain', 6, 4)
    for i in range(10):
        t = i / 9
        mb.sphere((0, 0.04 - t * 0.2, 0.25 + 0.04 * math.sin(t * math.pi) - t * 0.06), 0.034 - 0.01 * t, (0.6, 1.4, 1.0), paint, 'cloth', 8, 5)

def hood(mb, cloth, trim):
    """Kukuleta: yüzün önü açık, alnın üstünde kenar şeridi, arkada sarkan sivri uç."""
    c = (0, -0.012, 0.1)
    wrap(mb, [(0.112, -0.06), (0.118, 0.02), (0.112, 0.07), (0.09, 0.11), (0.055, 0.135), (0.0, 0.142)], 140, 400, cloth, 'cloth', n=20, c=c)
    wrap(mb, [(0.0, 0.142), (0.055, 0.135), (0.085, 0.112), (0.098, 0.09)], 40, 140, cloth, 'cloth', n=8, c=c)
    wrap(mb, [(0.1, 0.092), (0.104, 0.084)], 40, 140, trim, 'cloth', n=8, c=c)
    for a in (40, 140):
        r = math.radians(a)
        mb.cyl((0.106 * math.cos(r), -0.012 + 0.106 * math.sin(r), 0.19), (0.114 * math.cos(r), -0.012 + 0.114 * math.sin(r), 0.04), 0.008, 0.008, 6, trim, 'cloth')
    mb.cyl((0, -0.1, 0.2), (0, -0.18, 0.09), 0.035, 0.006, 10, cloth, 'cloth')

def face(mb, skin, beard=None, stern=False):
    mb.sphere((0, 0, 0.1), 0.095, (1, 1, 1.03), skin, 'skin', 20, 12)
    mb.sphere((0, 0.093, 0.088), 0.017, (1, 1.1, 1), (skin[0] * 0.95, skin[1] * 0.9, skin[2] * 0.9), 'skin', 8, 5)
    for sx in (-1, 1):
        mb.sphere((sx * 0.034, 0.084, 0.114), 0.011, (1, 0.8, 1), (0.04, 0.03, 0.025), 'plain', 6, 4)
        if stern:   # çatık kaş: içe doğru alçalan kalın kaş, gölgeli göz çukuru
            mb.beam((sx * 0.056, 0.083, 0.14), (sx * 0.014, 0.093, 0.126), 0.012, 0.007, Vector((0, 1, 0.3)), beard or (0.12, 0.08, 0.05), 'hair')
            mb.sphere((sx * 0.034, 0.08, 0.12), 0.019, (1.2, 0.5, 0.7), (skin[0] * 0.7, skin[1] * 0.62, skin[2] * 0.6), 'skin', 8, 5)
        else:
            mb.obox((sx * 0.034, 0.088, 0.132), Vector((0.016, 0, 0)), Vector((0, 0.004, 0)), Vector((0, 0, 0.003)), (0.25, 0.15, 0.08), 'plain')
        mb.sphere((sx * 0.094, 0.0, 0.098), 0.02, (0.5, 1, 1.2), skin, 'skin', 6, 4)
    if beard and stern:   # dolgun sakal, bıyık, köşeli çene
        mb.sphere((0, 0.055, 0.04), 0.078, (1.08, 0.75, 0.75), beard, 'hair', 14, 8)
        mb.sphere((0, 0.07, 0.0), 0.05, (1.0, 0.8, 0.9), beard, 'hair', 10, 6)
        for sx in (-1, 1):
            mb.beam((sx * 0.004, 0.1, 0.075), (sx * 0.042, 0.088, 0.058), 0.016, 0.012, Vector((0, 1, 0.2)), beard, 'hair')
            mb.sphere((sx * 0.08, 0.03, 0.06), 0.03, (0.6, 1.0, 1.3), beard, 'hair', 8, 5)
    elif beard:
        mb.sphere((0, 0.06, 0.035), 0.072, (1.05, 0.7, 0.8), beard, 'hair', 12, 7)

# ---------------------------------------------------------------- gövde (gövde çerçevesi: bel 0, omuz ~0.27)
TORSO_PROF = [(0.0, -0.13), (0.165, -0.13), (0.148, 0.0), (0.13, 0.14), (0.138, 0.26), (0.08, 0.33), (0.0, 0.34)]

def torso_base(mb, cloth):
    mb.lathe(TORSO_PROF, (0, 0, 0), 22, cloth, 'cloth')

def mail_shirt(mb):
    """Örgü zırh: gövdeyi saran halka dokulu katman + belin altına inen etek."""
    mb.lathe([(0.168, -0.2), (0.17, -0.12), (0.152, 0.0), (0.134, 0.14), (0.142, 0.26), (0.084, 0.335), (0.03, 0.345)], (0, 0, 0), 22, (0.36, 0.37, 0.4), 'mail')

def wrap(mb, prof, a0, a1, color, mat, n=12, c=(0, 0, 0)):
    """Gövdeyi saran kumaş/zırh parçası: profilin a0..a1 açıları arasındaki döner yüzeyi (90° = ön, 270° = arka)."""
    m = len(prof)
    verts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        for r, z in prof:
            verts.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a), c[2] + z))
    faces = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(n) for j in range(m - 1)]
    mb.add(verts, faces, color, mat, smooth=True)

TABARD_PROF = [(0.182, -0.25), (0.178, -0.13), (0.162, 0.0), (0.146, 0.14), (0.152, 0.26), (0.1, 0.325)]

def tabard(mb, cloth, trim, emb, grow=0.0):
    """Ön ve arka panelli cüppe (yanlar açık, zırh görünür): takım rengi, alt kenar şeridi, göğüste haç."""
    prof = [(r + grow, z) for r, z in TABARD_PROF]
    tmat = 'gold' if trim == GOLD else 'cloth'
    for mid in (90, 270):
        wrap(mb, prof, mid - 33, mid + 33, cloth, 'cloth')
        wrap(mb, [(0.184 + grow, -0.252), (0.181 + grow, -0.215)], mid - 33, mid + 33, trim, tmat)
    y = 0.149 + grow
    mb.obox((0, y, 0.09), Vector((0.016, 0, 0)), Vector((0, 0.004, 0)), Vector((0, 0, 0.1)), emb, 'cloth')
    mb.obox((0, y - 0.002, 0.13), Vector((0.068, 0, 0)), Vector((0, 0.004, 0)), Vector((0, 0, 0.016)), emb, 'cloth')

def gambeson(mb, color):
    """Kapitone dolgulu ceket: dikiş hatlarında içe giren yatay şişkin dilimler, uyluğa inen etek."""
    rows = [(-0.2, 0.156), (-0.13, 0.152), (-0.06, 0.146), (0.01, 0.139), (0.08, 0.133), (0.15, 0.13), (0.21, 0.134), (0.26, 0.14)]
    for (z0, r0), (z1, r1) in zip(rows, rows[1:]):
        zm, rm = (z0 + z1) / 2, max(r0, r1) + 0.005
        mb.lathe([(r0, z0), (rm, zm), (r1, z1)], (0, 0, 0), 22, color, 'cloth')
    mb.lathe([(0.14, 0.26), (0.13, 0.3), (0.08, 0.335), (0.03, 0.345)], (0, 0, 0), 22, color, 'cloth')
    dk = (color[0] * 0.6, color[1] * 0.6, color[2] * 0.6)
    mb.obox((0, 0.16, 0.0), Vector((0.006, 0, 0)), Vector((0, 0.004, 0)), Vector((0, 0, 0.22)), dk, 'cloth')

def jerkin(mb, color=LEATHER):
    """Kolsuz deri yelek: önde bağcıklı yarık, kenar dikişi."""
    prof = [(0.166, -0.18), (0.162, -0.1), (0.15, 0.0), (0.14, 0.12), (0.144, 0.22), (0.11, 0.3)]
    for a0, a1 in ((100, 210), (-30, 80), (215, 325)):
        wrap(mb, prof, a0, a1, color, 'leather', n=10)
    for i in range(5):
        z = -0.12 + i * 0.075
        r = 0.186 - 0.0 * i
        mb.obox((0, 0.163 - i * 0.004, z), Vector((0.03, 0, 0)), Vector((0, 0.003, 0)), Vector((0, 0, 0.003)), (0.85, 0.78, 0.6), 'cloth')

def mantle(mb, color, trim):
    """Kukuletanın omuz pelerini: boynu saran, omuz başına kadar inen dişli kenarlı kısa yaka (önü açık)."""
    prof = [(0.178, 0.215), (0.168, 0.25), (0.135, 0.295), (0.09, 0.33), (0.065, 0.345)]
    wrap(mb, prof, 115, 425, color, 'cloth', n=18)
    for i in range(9):
        a = math.radians(125 + i * 36)
        p = Vector((0.176 * math.cos(a), 0.176 * math.sin(a), 0.215))
        mb.cyl(p, p + Vector((0.006 * math.cos(a), 0.006 * math.sin(a), -0.03)), 0.022, 0.003, 5, color, 'cloth')
    wrap(mb, [(0.181, 0.222), (0.18, 0.212)], 115, 425, trim, 'cloth', n=18)

def knife(mb, z=0.0):
    a = Vector((0.12, 0.1, z - 0.01))
    b = a + Vector((0.02, 0.03, -0.14))
    mb.cyl(a, b, 0.016, 0.01, 8, DLEATHER, 'leather')
    mb.cyl(a, a + Vector((-0.006, -0.01, 0.06)), 0.011, None, 6, (0.4, 0.26, 0.12), 'wood')
    mb.sphere(a + Vector((-0.006, -0.01, 0.065)), 0.013, (1, 1, 1), STEEL, 'steel', 6, 4)

def belt(mb, z=0.0, color=LEATHER, pouch=True, scabbard=False):
    mb.lathe([(0.152, z - 0.005), (0.158, z), (0.158, z + 0.04), (0.152, z + 0.045)], (0, 0, 0), 22, color, 'leather', closed=True)
    mb.obox((0, 0.159, z + 0.02), Vector((0.022, 0, 0)), Vector((0, 0.005, 0)), Vector((0, 0, 0.022)), GOLD, 'gold')
    if pouch:
        mb.box(0.08, 0.1, z - 0.07, 0.135, 0.14, z + 0.01, DLEATHER, 'leather')
        mb.box(0.078, 0.098, z - 0.005, 0.137, 0.142, z + 0.012, color, 'leather')
    if scabbard:
        a = Vector((-0.15, 0.06, z + 0.01))
        b = a + Vector((-0.05, -0.22, -0.3))
        mb.cyl(a, b, 0.022, 0.016, 10, DLEATHER, 'leather')
        mb.cyl(b, b + (b - a).normalized() * 0.03, 0.017, 0.004, 8, GOLD, 'gold')
        mb.cyl(a, a + (a - b).normalized() * 0.02, 0.025, None, 10, GOLD, 'gold')

def pauldron(mb, sx, color=STEEL, trim=GOLD):
    c = (sx * 0.14, 0, 0.275)
    mb.sphere(c, 0.078, (1.05, 1.1, 0.75), color, 'steel', 16, 9)
    mb.sphere((c[0] + sx * 0.015, 0, c[2] - 0.035), 0.072, (1.1, 1.15, 0.45), color, 'steel', 16, 7)
    rivets(mb, [(c[0] + sx * 0.03, sy * 0.06, c[2] + 0.02) for sy in (-1, 1)], 0.006, trim)

def cuirass(mb, color=STEEL):
    mb.lathe([(0.16, -0.08), (0.15, 0.0), (0.142, 0.1), (0.15, 0.2), (0.135, 0.27), (0.07, 0.31)], (0, 0, 0), 22, color, 'steel')
    mb.obox((0, 0.152, 0.13), Vector((0.006, 0, 0)), Vector((0, 0.006, 0)), Vector((0, 0, 0.12)), DSTEEL, 'steel')
    mb.lathe([(0.166, -0.09), (0.172, -0.085), (0.172, -0.065), (0.166, -0.06)], (0, 0, 0), 22, GOLD, 'gold', closed=True)

def quiver(mb):
    q = Vector((0.06, -0.15, 0.05))
    top = q + Vector((-0.1, -0.02, 0.3))
    mb.cyl(q, top, 0.046, 0.052, 12, LEATHER, 'leather')
    mb.cyl(top - (top - q).normalized() * 0.02, top, 0.055, 0.055, 12, GOLD, 'gold')
    mb.beam((0.14, 0.12, 0.3), (-0.12, -0.15, -0.05), 0.022, 0.006, Vector((0, 1, 0.4)), DLEATHER, 'leather')
    for i in range(6):
        o = Vector((0.016 * (i - 2.5), 0.012 * (i % 2), 0))
        mb.cyl(top + o, top + o + Vector((-0.02, -0.005, 0.12)), 0.004, None, 4, (0.6, 0.45, 0.25), 'wood')
        mb.cyl(top + o + Vector((-0.015, -0.004, 0.085)), top + o + Vector((-0.022, -0.006, 0.135)), 0.013, 0.003, 4, (0.95, 0.94, 0.9), 'cloth')

def cape(mb, color, trim=None, long=False):
    z1 = -0.25 if long else -0.12
    mb.add([(-0.13, -0.12, 0.3), (0.13, -0.12, 0.3), (0.18, -0.21, z1), (-0.18, -0.21, z1)], [(0, 1, 2, 3), (3, 2, 1, 0)], color, 'cloth')
    if trim:
        mb.add([(-0.18, -0.211, z1 + 0.025), (0.18, -0.211, z1 + 0.025), (0.18, -0.212, z1), (-0.18, -0.212, z1)], [(0, 1, 2, 3), (3, 2, 1, 0)], trim, 'gold')

# ---------------------------------------------------------------- silahlar (bilek çerçevesi: el (0,0,0); kol sarkıkken fwd öne-yukarı)
FWD = Vector((0, 0.92, 0.38)).normalized()

def sword(mb, L=0.44, team=None):
    """Kılıç: oluklu ağız, kıvrık balçak, deri sargılı kabza, tekerlek topuz."""
    g0 = Vector((0, 0, 0))
    f = FWD
    sv = Vector((1, 0, 0))
    nrm = f.cross(sv)
    for i in range(4):
        mb.cyl(g0 - f * (0.055 - i * 0.026), g0 - f * (0.035 - i * 0.026), 0.0165, None, 8, DLEATHER if i % 2 else LEATHER, 'leather')
    mb.cyl(g0 - f * 0.075, g0 - f * 0.06, 0.024, None, 12, GOLD, 'gold')
    for s in (-1, 1):
        a = g0 + f * 0.055
        mb.cyl(a, a + sv * s * 0.07 + f * 0.012, 0.009, 0.006, 6, GOLD, 'gold')
        mb.sphere(a + sv * s * 0.072 + f * 0.013, 0.01, (1, 1, 1), GOLD, 'gold', 6, 4)
    mb.obox(g0 + f * 0.055, f * 0.012, sv * 0.02, nrm * 0.012, GOLD, 'gold')
    b0 = g0 + f * 0.066
    V = [b0 - sv * 0.024, b0 + sv * 0.024, b0 + f * L + sv * 0.019, b0 + f * (L + 0.06), b0 + f * L - sv * 0.019]
    t = 0.0055
    mb.add([p + nrm * t for p in V] + [p - nrm * t for p in V],
           [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)], (0.9, 0.91, 0.95), 'steel')
    for s in (1, -1):
        mb.obox(b0 + f * (L * 0.42) + nrm * s * t, f * (L * 0.38), sv * 0.005, nrm * 0.0012, (0.45, 0.46, 0.5), 'steel')

def shield_round(mb, paint, emb):
    """Yuvarlak kalkan: tahta tahtalar, demir kenar, perçinler, göbek, takım arması."""
    c = Vector((-0.06, 0.06, 0.08))
    n = Vector((-0.55, 0.83, 0)).normalized()
    up = Vector((0, 0, 1))
    rt = n.cross(up).normalized()
    M = Matrix.Translation(c) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    R = 0.185
    mb.cyl(c - n * 0.014, c + n * 0.012, R + 0.008, None, 32, DSTEEL, 'steel')
    mb.cyl(c - n * 0.01, c + n * 0.016, R - 0.006, None, 32, paint, 'woodh')
    for k in (-2, -1, 0, 1, 2):
        mb.obox(c + n * 0.0165 + rt * (k * 0.072), up * (math.sqrt(max(0, R * R - (k * 0.072) ** 2)) - 0.01), rt * 0.0018, n * 0.0006, (paint[0] * 0.5, paint[1] * 0.5, paint[2] * 0.5), 'woodh')
    mb.obox(c + n * 0.018, up * (R - 0.01), rt * 0.022, n * 0.002, emb, 'cloth')
    mb.obox(c + n * 0.018 + up * 0.035, rt * (R - 0.03), up * 0.022, n * 0.002, emb, 'cloth')
    mb.lathe([(0.05, 0.0), (0.045, 0.02), (0.03, 0.035), (0.0, 0.042)], (0, 0, 0), 16, STEEL, 'steel', xf=Matrix.Translation(c + n * 0.016) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    rivets(mb, [c + n * 0.016 + (rt * math.cos(a) + up * math.sin(a)) * (R - 0.012) for a in [i * math.pi / 8 for i in range(16)]], 0.0055, STEEL, 'steel')

def shield_kite(mb, paint, emb):
    c = Vector((-0.06, 0.06, 0.08))
    n = Vector((-0.55, 0.83, 0)).normalized()
    up = Vector((0, 0, 1))
    rt = n.cross(up).normalized()
    prof = [(-0.13, 0.16), (0.13, 0.16), (0.135, 0.0), (0.0, -0.22), (-0.135, 0.0)]
    mb.prism([(x * 1.07, y * 1.05) for x, y in prof], c - n * 0.004, rt, up, n, -0.012, 0.004, DSTEEL, 'steel')
    mb.prism(prof, c, rt, up, n, -0.01, 0.012, paint, 'woodh')
    # şerit (chevron)
    for s in (-1, 1):
        a = c + n * 0.013 + up * 0.04
        b = c + n * 0.013 + rt * (s * 0.12) + up * -0.07
        mb.beam(a, b, 0.035, 0.002, n, emb, 'cloth')
    mb.sphere(c + n * 0.014 + up * 0.09, 0.022, (1, 1, 0.5), STEEL, 'steel', 10, 6)
    rivets(mb, [c + n * 0.013 + rt * x * 0.92 + up * y * 0.92 for x, y in prof], 0.006, GOLD)

BOW_PTS = [Vector((0, 0.32 * math.sin(math.radians(-64 + i * 6.4)), 0.11 * (1 - math.cos(math.radians(-64 + i * 6.4))))) for i in range(21)]

def arrow(mb):
    """Ok (yerel +y boyunca): gövde, demir uç, üç tüy."""
    mb.cyl((0, -0.02, 0), (0, 0.56, 0), 0.0045, None, 6, (0.62, 0.47, 0.27), 'wood')
    mb.cyl((0, 0.555, 0), (0, 0.615, 0), 0.012, 0.0, 6, DSTEEL, 'steel')
    for k in range(3):
        a = 2 * math.pi * k / 3
        d = Vector((math.cos(a), 0, math.sin(a))) * 0.018
        col = (0.9, 0.88, 0.82) if k else (0.55, 0.08, 0.05)
        mb.add([(0, -0.015, 0), (0, 0.075, 0), Vector((0, 0.06, 0)) + d, Vector((0, -0.01, 0)) + d], [(0, 1, 2, 3)], col, 'cloth')

def string_mat():
    if 'u_string' not in MAT:
        m = bpy.data.materials.new('u_string')
        m.use_nodes = True
        bs = m.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value = (0.86, 0.82, 0.7, 1)
        bs.inputs['Roughness'].default_value = 0.6
        MAT['u_string'] = m
    return MAT['u_string']

def longbow(mb, string=True):
    g0 = Vector((0, 0, 0))
    pts = [g0 + Vector((0, 0.32 * math.sin(math.radians(-64 + i * 6.4)), 0.11 * (1 - math.cos(math.radians(-64 + i * 6.4))))) for i in range(21)]
    for i, (p0, p1) in enumerate(zip(pts, pts[1:])):
        r = 0.0105 if 7 <= i <= 12 else 0.0085
        mb.cyl(p0, p1, r, None, 8, (0.42, 0.24, 0.1), 'wood')
    mb.cyl(pts[8], pts[12], 0.0125, None, 8, DLEATHER, 'leather')
    if string:
        mb.cyl(pts[0], pts[-1], 0.0022, None, 4, (0.92, 0.9, 0.8), 'cloth')
    for p in (pts[0], pts[-1]):
        mb.sphere(p, 0.008, (1, 1, 1), (0.85, 0.8, 0.7), 'plain', 6, 4)

def pickaxe(mb):
    g0 = Vector((0, 0, 0))
    f = FWD
    mb.cyl(g0 - f * 0.08, g0 + f * 0.42, 0.016, None, 8, (0.45, 0.3, 0.15), 'wood')
    hd = g0 + f * 0.4
    up = f.cross(Vector((1, 0, 0))).normalized()
    mb.cyl(hd - up * 0.15 - f * 0.03, hd + up * 0.15 - f * 0.03, 0.022, 0.004, 8, DSTEEL, 'steel')

def ladle(mb):
    g0 = Vector((0, 0, 0))
    f = FWD
    mb.cyl(g0 - f * 0.05, g0 + f * 0.4, 0.011, None, 6, (0.5, 0.35, 0.18), 'wood')
    mb.sphere(g0 + f * 0.43, 0.05, (1, 1, 0.6), (0.55, 0.38, 0.2), 'wood', 10, 6)

ITEMS = {
    'sword': lambda mb, cfg: sword(mb, cfg.get('blade', 0.44)),
    'shield_round': lambda mb, cfg: shield_round(mb, cfg['paint'], cfg['emb']),
    'shield_kite': lambda mb, cfg: shield_kite(mb, cfg['paint'], cfg['emb']),
    'bow': lambda mb, cfg: longbow(mb, string=False),
    'pick': lambda mb, cfg: pickaxe(mb),
    'ladle': lambda mb, cfg: ladle(mb),
}

# ---------------------------------------------------------------- bacak / ayak (bilek çerçevesi: bilek (0,0,0), taban -0.05)
def boot(mb, color, cuff=None):
    mb.sphere((0, 0.0, -0.005), 0.05, (1, 1.05, 0.9), color, 'leather', 12, 7)
    mb.box(-0.048, -0.055, -0.05, 0.048, 0.085, -0.01, color, 'leather')
    mb.sphere((0, 0.085, -0.03), 0.048, (1, 0.7, 0.42), color, 'leather', 12, 6)
    mb.box(-0.05, -0.06, -0.052, 0.05, 0.105, -0.043, DLEATHER, 'plain')

# ---------------------------------------------------------------- at takımı (gövde çerçevesi: at gövde merkezi)
def horse_body(mb, coat):
    """Anatomik gövde: göğüs, kürek, karın, sağrı (iki lop), cidago."""
    mb.sphere((0, 0.2, 0.0), 0.175, (0.95, 1.05, 1.08), coat, 'coat', 22, 14)
    mb.sphere((0, -0.02, -0.01), 0.19, (0.95, 1.75, 0.95), coat, 'coat', 24, 14)
    for sx in (-1, 1):
        mb.sphere((sx * 0.06, -0.26, 0.03), 0.15, (0.85, 1.05, 1.0), coat, 'coat', 18, 11)
    mb.sphere((0, 0.14, 0.13), 0.09, (0.7, 1.2, 0.7), coat, 'coat', 12, 8)
    mb.sphere((0, -0.05, -0.1), 0.14, (0.85, 1.6, 0.6), coat, 'coat', 16, 9)

def saddle(mb, team):
    """Eyer: oturak, yüksek ön kaş ve arka kaş, deri etekler; altında takım renginde, simli kenarlı eyer örtüsü; kolan ve göğüslük."""
    tc = TEAM[team]
    emb = emblem_color(team)
    # eyer örtüsü (iki yana sarkar)
    for sx in (-1, 1):
        q = [(sx * 0.05, 0.1, 0.185), (sx * 0.05, -0.2, 0.185), (sx * 0.215, -0.22, -0.02), (sx * 0.215, 0.12, -0.02)]
        f = (0, 1, 2, 3) if sx > 0 else (3, 2, 1, 0)
        mb.add(q, [f], tc['cloth'], 'cloth')
        mb.add([(sx * 0.216, 0.12, -0.0), (sx * 0.216, -0.22, -0.0), (sx * 0.218, -0.222, -0.03), (sx * 0.218, 0.122, -0.03)], [f], emb, 'gold')
    mb.box(-0.05, -0.2, 0.178, 0.05, 0.1, 0.19, tc['cloth'], 'cloth')
    # oturak ve kaşlar
    mb.sphere((0, -0.04, 0.2), 0.1, (1.05, 1.45, 0.3), LEATHER, 'leather', 18, 9)
    mb.cyl((0, 0.1, 0.21), (0, 0.115, 0.29), 0.05, 0.03, 12, LEATHER, 'leather')
    mb.sphere((0, 0.118, 0.295), 0.03, (1, 1, 0.8), DLEATHER, 'leather', 10, 6)
    wrap(mb, [(0.085, 0.0), (0.09, 0.05), (0.075, 0.085)], 200, 340, LEATHER, 'leather', n=10, c=(0, -0.1, 0.2))
    for sx in (-1, 1):
        mb.box(sx * 0.1 - 0.005, -0.14, 0.06, sx * 0.1 + 0.005, 0.06, 0.2, DLEATHER, 'leather')
        # kolan
        mb.beam((sx * 0.19, 0.03, 0.1), (sx * 0.12, 0.03, -0.17), 0.04, 0.008, Vector((sx, 0, 0)), DLEATHER, 'leather')
    # göğüslük kayışı ve madalyon
    pts = [(-0.19, 0.12, 0.12), (-0.12, 0.3, -0.02), (0.0, 0.36, -0.05), (0.12, 0.3, -0.02), (0.19, 0.12, 0.12)]
    for a, b in zip(pts, pts[1:]):
        mb.beam(a, b, 0.032, 0.008, Vector((0, 1, 0.2)), DLEATHER, 'leather')
    mb.cyl((0, 0.36, -0.05), (0, 0.372, -0.05), 0.035, None, 16, GOLD, 'gold')
    mb.cyl((0, 0.372, -0.05), (0, 0.376, -0.05), 0.02, None, 16, tc['cloth'], 'cloth')
    # sağrı örtüsü: sırta serilip iki yana sarkan kumaş, simli alt kenar
    drape(mb, -0.43, -0.13, 0.03, 0.225, 0.205, -0.3, math.pi + 0.3, tc['cloth'], 'cloth')
    for a0, a1 in ((-0.3, -0.18), (math.pi + 0.18, math.pi + 0.3)):
        drape(mb, -0.432, -0.128, 0.03, 0.227, 0.207, a0, a1, emb, 'gold', n=2)

def drape(mb, y0, y1, cz, rx, rz, a0, a1, color, mat, n=16):
    """y ekseni boyunca kısmi silindir yüzey (ata serilen örtü); çift yüzlü."""
    verts = []
    for y in (y0, y1):
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            verts.append((rx * math.cos(a), y, cz + rz * math.sin(a)))
    faces = [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)]
    mb.add(verts, faces, color, mat, smooth=True)

def bridle(mb, team):
    """Başlık (baş çerçevesi): yanak kayışları, alın bandı, burunluk, gem halkaları, boyna dolanan dizgin."""
    tc = TEAM[team]
    for sx in (-1, 1):
        mb.beam((sx * 0.07, 0.02, 0.07), (sx * 0.06, 0.15, -0.06), 0.014, 0.006, Vector((sx, 0, 0)), DLEATHER, 'leather')
        mb.cyl((sx * 0.06, 0.165, -0.07), (sx * 0.066, 0.165, -0.07), 0.016, None, 12, STEEL, 'steel')
        mb.cyl((sx * 0.062, 0.16, -0.075), (sx * 0.1, -0.08, -0.16), 0.0045, None, 5, DLEATHER, 'leather')
    mb.lathe([(0.081, -0.008), (0.086, 0.0), (0.081, 0.008)], (0, 0.035, 0.065), 16, tc['cloth'], 'cloth', closed=True,
             xf=Matrix.Translation((0, 0.035, 0.065)) @ Matrix.Rotation(-0.5, 4, 'X') @ Matrix.Translation((0, -0.035, -0.065)))
    mb.lathe([(0.062, -0.007), (0.066, 0.0), (0.062, 0.007)], (0, 0.13, -0.045), 16, DLEATHER, 'leather', closed=True,
             xf=Matrix.Translation((0, 0.13, -0.045)) @ Matrix.Rotation(-0.6, 4, 'X') @ Matrix.Translation((0, -0.13, 0.045)))

def chanfron(mb):
    """Savaş atı yüz zırhı: alın plakası, göz siperleri, küçük sorguç yuvası."""
    up = Vector((0, 0.6, 0.8)).normalized()
    mb.prism([(-0.05, 0.08), (0.05, 0.08), (0.035, -0.12), (0.0, -0.15), (-0.035, -0.12)], (0, 0.075, 0.055),
             Vector((1, 0, 0)), Vector((0, 0.85, -0.53)), up, -0.004, 0.006, STEEL, 'steel')
    rivets(mb, [(sx * 0.04, 0.03, 0.09) for sx in (-1, 1)] + [(0, 0.2, -0.04)], 0.006, GOLD)
    mb.cyl((0, 0.0, 0.11), (0, -0.01, 0.15), 0.012, 0.008, 8, GOLD, 'gold')

def mane(mb, dark, n=11):
    """Yele (boyun çerçevesi): uzunlukları değişen, hafif savrulan perçemler."""
    rng = random.Random(7)
    for i in range(n):
        t = i / (n - 1)
        base = Vector((0, -0.05 + t * 0.16, 0.05 + t * 0.24))
        side = 0.035 if i % 2 else -0.01
        tip = base + Vector((side + rng.uniform(-0.01, 0.01), -0.04, -0.07 - 0.03 * rng.random()))
        mb.cyl(base, tip, 0.028, 0.006, 6, dark, 'hair')
    mb.cyl((0, 0.12, 0.3), (0, 0.18, 0.24), 0.022, 0.006, 6, dark, 'hair')

def tail(mb, dark):
    rng = random.Random(3)
    mb.cyl((0, 0, 0), (0, -0.08, -0.08), 0.042, 0.034, 8, dark, 'hair')
    for i in range(7):
        a = Vector((rng.uniform(-0.02, 0.02), -0.08, -0.08))
        b = a + Vector((rng.uniform(-0.04, 0.04), -0.05 + rng.uniform(-0.02, 0.02), -0.27 + rng.uniform(-0.03, 0.03)))
        mb.cyl(a, b, 0.024, 0.004, 6, dark, 'hair')

def hoof(mb, dark, feather=None):
    """Toynak (alt bacak çerçevesi, bilek -0.2): bukağı, saç püskülü, toynak."""
    mb.sphere((0, 0.004, -0.2), 0.036, (1, 1.05, 1), feather or dark, 'coat', 10, 6)
    if feather:
        mb.cyl((0, -0.01, -0.195), (0, -0.02, -0.245), 0.03, 0.012, 8, feather, 'hair')
    mb.cyl((0, 0.008, -0.212), (0, 0.016, -0.257), 0.038, 0.046, 14, (0.12, 0.09, 0.07), 'hoof')
