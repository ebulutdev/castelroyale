# İskeletler: eklemli insan ve at. Eklem konumları sabittir (animasyonlar bunlara göre yazıldı);
# görünüm cfg sözlüğünden gelir ve teçhizat (gear.py) eklem çerçevelerine dağıtılır.
#   insan: pelvis > spine > torso > head · omuz > dirsek > bilek(eşya) · kalça > diz > ayak bileği(çizme)
#   at:    hbody > hneck > hhead · htail · h_fl/fr/bl/br > hk_* · saddle (binici buraya oturur)
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler)

CAPE_PIVOT = (0.0, -0.12, 0.3)   # pelerinin omuz arkasındaki asılma noktası (gövde çerçevesi)
L_THIGH, L_SHIN, ANK_H = 0.21, 0.2, 0.05   # uyluk, baldır (diz→ayak bileği), ayak bileğinin tabandan yüksekliği

def person_rig(coll, cfg, parent, base=(0, 0, HZ), J=None):
    ensure_materials()
    J = {} if J is None else J
    pre = cfg.get('pre', '')
    cloth = cfg['cloth']
    skin = cfg.get('skin', (0.85, 0.62, 0.48))
    pelvis = empty(pre + 'pelvis', coll, base, parent)
    spine = empty(pre + 'spine', coll, (0, 0, 0), pelvis)
    J[pre + 'pelvis'] = pelvis
    J[pre + 'spine'] = spine
    # ---- gövde ve üstündeki zırh katmanları
    t = MB()
    torso_base(t, cloth)
    armor = cfg.get('armor')
    if armor == 'gambeson':
        gambeson(t, cfg['cloth'])
    elif armor == 'mail':
        mail_shirt(t)
    elif armor == 'plate':
        mail_shirt(t)
        cuirass(t)
    if cfg.get('tabard'):
        tabard(t, cfg['tabard'], cfg.get('trim', GOLD), cfg.get('emb', GOLD), 0.012 if armor == 'plate' else 0.0)
    if cfg.get('jerkin'):
        jerkin(t, cfg['jerkin'])
    if cfg.get('knife'):
        knife(t)
    if cfg.get('apron'):
        t.add([(-0.11, 0.152, 0.2), (0.11, 0.152, 0.2), (0.13, 0.17, -0.2), (-0.13, 0.17, -0.2)], [(0, 1, 2, 3), (3, 2, 1, 0)], (0.93, 0.92, 0.88), 'cloth')
    belt(t, 0.0, cfg.get('belt', LEATHER), pouch=cfg.get('pouch', True), scabbard=cfg.get('scabbard', False))
    if cfg.get('quiver'):
        quiver(t)
    if cfg.get('bag'):
        t.sphere((-0.12, -0.12, -0.05), 0.08, (1, 1, 1.1), (0.55, 0.42, 0.26), 'cloth', 10, 6)
    if cfg.get('mantle'):
        mantle(t, cfg['mantle'], cfg.get('trim', cfg['mantle']))
    if cfg.get('pauldrons'):
        for sx in (-1, 1):
            pauldron(t, sx)
    elif cfg.get('spaulders'):   # deri omuzluk: üst üste binen iki katman
        for sx in (-1, 1):
            t.sphere((sx * 0.14, 0, 0.27), 0.074, (1.05, 1.1, 0.7), cfg['spaulders'], 'leather', 14, 8)
            t.sphere((sx * 0.155, 0, 0.235), 0.07, (1.05, 1.12, 0.45), cfg['spaulders'], 'leather', 14, 6)
            rivets(t, [(sx * 0.17, sy * 0.05, 0.29) for sy in (-1, 1)], 0.006, DSTEEL, 'steel')
    else:
        for sx in (-1, 1):
            t.sphere((sx * 0.13, 0, 0.27), 0.068, (1, 1, 0.8), cfg.get('shoulder', cloth), 'cloth', 12, 7)
    torso = t.build(pre + 'torso', coll, bevel=0.004, parent=spine)
    if cfg.get('cape'):
        # pelerin omuz arkasından asılı ayrı parça: hareket ederken gecikmeli savrulur (CAPE_PIVOT etrafında döner)
        cp = MB()
        cape(cp, cfg['cape'], cfg.get('cape_trim'), long=cfg.get('cape_long', False))
        piv = empty(pre + 'cape', coll, CAPE_PIVOT, spine)
        J[pre + 'cape'] = piv
        ob = cp.build(pre + 'capem', coll, bevel=0.0, parent=piv)
        ob.location = (-CAPE_PIVOT[0], -CAPE_PIVOT[1], -CAPE_PIVOT[2])
    # ---- baş
    head = empty(pre + 'head', coll, (0, 0, 0.34), torso)
    J[pre + 'head'] = head
    h = MB()
    helm = cfg.get('helm')
    if helm != 'great':
        face(h, skin, cfg.get('beard'), cfg.get('stern', False))
    if helm == 'nasal':
        helm_nasal(h, cfg['paint'], cfg.get('plume', True))
    elif helm == 'great':
        h.sphere((0, 0, 0.1), 0.09, (1, 1, 1), skin, 'skin', 10, 6)
        helm_great(h, cfg['paint'])
    elif helm == 'hood':
        hood(h, cfg.get('hood', cloth), cfg.get('trim', cloth))
    elif helm == 'miner':
        h.lathe([(0.115, 0.0), (0.112, 0.05), (0.09, 0.09), (0.0, 0.11)], (0, 0, 0.11), 16, (0.75, 0.6, 0.22), 'tile')
        h.lathe([(0.15, -0.005), (0.155, 0.0), (0.12, 0.015)], (0, 0, 0.11), 16, (0.7, 0.55, 0.2), 'tile', closed=True)
        h.cyl((0, 0.1, 0.17), (0, 0.13, 0.17), 0.028, None, 10, (0.2, 0.2, 0.2), 'metal')
        h.cyl((0, 0.13, 0.17), (0, 0.135, 0.17), 0.022, None, 10, (1.0, 0.9, 0.6), 'lamp')
    elif helm == 'chef':
        h.lathe([(0.1, 0.0), (0.1, 0.1), (0.0, 0.1)], (0, 0, 0.14), 16, (0.95, 0.95, 0.93), 'cloth')
        h.sphere((0, 0, 0.27), 0.12, (1, 1, 0.65), (0.97, 0.97, 0.95), 'cloth', 14, 8)
    h.build(pre + 'headm', coll, bevel=0.002, parent=head)
    # ---- kollar: omuz → üst kol · dirsek → ön kol + el · bilek → eşya
    sleeve = cfg.get('sleeve', cloth)
    glove = cfg.get('glove', skin)
    gmat = 'skin' if 'glove' not in cfg else 'leather'
    amat = 'steel' if armor == 'plate' else ('mail' if armor == 'mail' else 'cloth')
    for side, sx in (('R', 1), ('L', -1)):
        sh = empty(pre + 'sh' + side, coll, (sx * 0.175, 0, 0.26), torso)
        a = MB()
        a.cyl((0, 0, 0.02), (0, 0, -0.15), 0.044, 0.039, 12, sleeve, amat)
        a.sphere((0, 0, -0.15), 0.038, (1, 1, 1), sleeve, amat, 10, 6)
        if armor == 'plate':
            a.sphere((0, 0.01, -0.15), 0.045, (1, 1.1, 0.8), STEEL, 'steel', 12, 7)
        a.build(pre + 'uarm' + side, coll, parent=sh)
        el = empty(pre + 'el' + side, coll, (0, 0, -0.15), sh)
        b = MB()
        b.cyl((0, 0, 0.0), (0, 0, -0.12), 0.037, 0.033, 12, cfg.get('forearm', glove), 'steel' if armor == 'plate' else gmat)
        if cfg.get('bracer') and side == 'L':
            b.cyl((0, 0, -0.03), (0, 0, -0.11), 0.041, 0.037, 12, LEATHER, 'leather')
        b.sphere((0, 0, -0.14), 0.038, (1, 1.05, 1), glove, gmat, 12, 7)
        b.build(pre + 'farm' + side, coll, parent=el)
        wr = empty(pre + 'wr' + side, coll, (0, 0, -0.14), el)
        kind = cfg.get('item' + side)
        if kind:
            w = MB()
            ITEMS[kind](w, cfg)
            w.build(pre + 'item' + side, coll, bevel=0.002, parent=wr)
        J[pre + 'sh' + side] = sh
        J[pre + 'el' + side] = el
        J[pre + 'wr' + side] = wr
    # ---- bacaklar: kalça → uyluk · diz → baldır · ayak bileği → çizme
    pants = cfg.get('pants', (0.22, 0.17, 0.13))
    bootc = cfg.get('boot', (0.24, 0.14, 0.07))
    for side, sx in (('R', 1), ('L', -1)):
        hp = empty(pre + 'hip' + side, coll, (sx * 0.075, 0, 0.0), pelvis)
        l = MB()
        l.cyl((0, 0, 0.02), (0, 0, -L_THIGH), 0.058, 0.048, 12, pants, 'mail' if armor == 'plate' else 'cloth')
        l.sphere((0, 0, -L_THIGH), 0.047, (1, 1, 1), pants, 'cloth', 10, 6)
        l.build(pre + 'thigh' + side, coll, parent=hp)
        kn = empty(pre + 'kn' + side, coll, (0, 0, -L_THIGH), hp)
        s = MB()
        s.cyl((0, 0, 0.0), (0, 0, -0.1), 0.047, 0.044, 12, pants, 'cloth')
        s.cyl((0, 0, -0.08), (0, 0, -L_SHIN), 0.052, 0.049, 12, bootc, 'leather')
        s.lathe([(0.055, -0.08), (0.06, -0.075), (0.06, -0.06), (0.054, -0.055)], (0, 0, 0), 12, (bootc[0] * 0.8, bootc[1] * 0.8, bootc[2] * 0.8), 'leather', closed=True)
        if cfg.get('greaves'):
            s.cyl((0, 0.012, -0.03), (0, 0.012, -0.17), 0.05, 0.047, 12, STEEL, 'steel')
            s.sphere((0, 0.035, -0.005), 0.035, (1.1, 0.8, 1), STEEL, 'steel', 10, 6)
        s.build(pre + 'shin' + side, coll, parent=kn)
        an = empty(pre + 'an' + side, coll, (0, 0, -L_SHIN), kn)
        ft = MB()
        boot(ft, bootc)
        ft.build(pre + 'foot' + side, coll, bevel=0.004, parent=an)
        J[pre + 'hip' + side] = hp
        J[pre + 'kn' + side] = kn
        J[pre + 'an' + side] = an
    items = {s: next((o for o in coll.objects if o.name.startswith(pre + 'item' + s)), None) for s in 'RL'}
    if cfg.get('itemL') == 'bow':
        bow_hook(coll, pre, items['L'], J[pre + 'wrR'])
    if not pre:
        drop_hook(items, cfg, parent)
    return J

def bow_hook(coll, pre, bow, hand):
    """Kiriş: yay uçlarından nok noktasına iki parça; çekişte nok sağ ele gider, yay kolları bükülür, ok görünür."""
    cu = bpy.data.curves.new(pre + 'bowstring', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.0026
    cu.bevel_resolution = 1
    sp = cu.splines.new('POLY')
    sp.points.add(2)
    cu.materials.append(string_mat())
    so = bpy.data.objects.new(pre + 'bowstring', cu)
    coll.objects.link(so)
    am = MB()
    arrow(am)
    ao = am.build(pre + 'nocked', coll, parent=None)
    ao.parent = None
    so.parent = None
    t0, t1 = BOW_PTS[0], BOW_PTS[-1]

    def hook(P):
        d = max(0.0, min(1.0, P.vars.get('draw', 0.0)))
        sc_ = Vector((1.0, 1.0 - 0.07 * d, 1.0 + 0.5 * d))
        bow.scale = sc_
        Mb = bow.parent.matrix_world @ Matrix.LocRotScale(None, None, sc_)
        a = Mb @ t0
        b = Mb @ t1
        rest = (a + b) / 2
        nock = rest.lerp(hand.matrix_world.translation, d)
        for i, p in enumerate((a, nock, b)):
            sp.points[i].co = (p.x, p.y, p.z, 1.0)
        show = d > 0.3 and P.vars.get('arrow', True)
        ao.hide_render = not show
        if show:
            grip = bow.parent.matrix_world.translation
            dirv = (grip - nock).normalized()
            ao.matrix_world = Matrix.Translation(nock) @ dirv.to_track_quat('Y', 'Z').to_matrix().to_4x4()
        else:
            ao.matrix_world = Matrix.Translation(rest)
    RIG_HOOKS.append(hook)

def lay_matrix(src_axes, dst_axes, src_pt, dst_pt):
    """Eşyayı yere yatıran dönüşüm: kaynak eksenler (a, b) hedef eksenlere (a', b'), kaynak nokta hedef noktaya."""
    (a, b), (a2, b2) = src_axes, dst_axes
    S = Matrix((a, b, a.cross(b))).transposed()
    T = Matrix((a2, b2, a2.cross(b2))).transposed()
    Rm = T @ S.inverted()
    loc = Vector(dst_pt) - Rm @ Vector(src_pt)
    return Matrix.Translation(loc) @ Rm.to_4x4()

def drop_hook(items, cfg, root):
    """Ölümde silah ve kalkan elden fırlar, havada döner, yere yatar (P.vars['drop'] 0→1)."""
    lays = []
    sw, sh = items.get('R'), items.get('L')
    if sw is not None and cfg.get('itemR') == 'sword':
        nrm = FWD.cross(Vector((1, 0, 0))).normalized()
        lays.append((sw, lay_matrix((FWD, nrm), (Vector((0.85, 0.35, 0)).normalized(), Vector((0, 0, 1))), (0, 0, 0), (0.24, 0.12, 0.02))))
    if sh is not None and cfg.get('itemL', '').startswith('shield'):
        n = Vector((-0.55, 0.83, 0)).normalized()
        c = (-0.06, 0.06, 0.08)
        lays.append((sh, lay_matrix((n, Vector((0, 0, 1))), (Vector((0, 0, 1)), Vector((-0.4, 0.9, 0)).normalized()), c, (-0.34, 0.1, 0.03))))
    if not lays:
        return

    def hook(P):
        d = max(0.0, min(1.0, P.vars.get('drop', 0.0)))
        for ob, Mg_local in lays:
            ob.matrix_basis = Matrix.Identity(4)
            if d <= 0:
                continue
            # sahnedeki MIRROR yansıma içerdiğinden harmanlama kökün yerel uzayında yapılır
            Rw = root.matrix_world
            Mh = Rw.inverted() @ ob.parent.matrix_world
            loc = Mh.translation.lerp(Mg_local.translation, d) + Vector((0, 0, 0.07 * math.sin(math.pi * d)))
            q = Mh.to_quaternion().slerp(Mg_local.to_quaternion(), smooth(d))
            ob.matrix_world = Rw @ Matrix.LocRotScale(loc, q, None)
    RIG_HOOKS.append(hook)

# ================================================================ at
HORSE_COATS = {
    # takım: (beden, koyu uçlar/yele, bacak alt rengi)
    'red': ((0.2, 0.1, 0.045), (0.06, 0.04, 0.03), (0.08, 0.05, 0.035)),   # doru: kahverengi beden, siyah yele ve bacak uçları
    'blue': ((0.8, 0.79, 0.77), (0.32, 0.31, 0.32), (0.78, 0.77, 0.75)),    # kır: açık gri beden, koyu gri yele
}

def horse_rig(coll, team, root, J, armored=True):
    ensure_materials()
    coat, dark, low = HORSE_COATS[team]
    body = empty('hbody', coll, (0, 0, 0.58), root)
    J['hbody'] = body
    m = MB()
    horse_body(m, coat)
    saddle(m, team)
    m.build('horse', coll, bevel=0.003, parent=body)
    # boyun → baş
    neck = empty('hneck', coll, (0, 0.3, 0.06), body)
    J['hneck'] = neck
    n = MB()
    n.cyl((0, -0.04, -0.05), (0, 0.12, 0.26), 0.13, 0.075, 18, coat, 'coat')
    n.sphere((0, 0.0, 0.08), 0.1, (0.75, 1.2, 1.25), coat, 'coat', 14, 9)
    mane(n, dark)
    n.build('hneckm', coll, parent=neck)
    hhead = empty('hhead', coll, (0, 0.12, 0.26), neck)
    J['hhead'] = hhead
    hd = MB()
    hd.sphere((0, 0.0, 0.035), 0.08, (0.92, 1.05, 0.95), coat, 'coat', 16, 10)
    hd.cyl((0, 0.02, 0.03), (0, 0.18, -0.07), 0.072, 0.048, 16, coat, 'coat')
    hd.sphere((0, 0.19, -0.082), 0.054, (0.98, 1.08, 0.88), (coat[0] * 0.75, coat[1] * 0.72, coat[2] * 0.72), 'coat', 14, 8)
    hd.sphere((0, 0.11, -0.07), 0.05, (0.85, 1.4, 0.6), coat, 'coat', 12, 7)  # alt çene
    for sx in (-1, 1):
        hd.cyl((sx * 0.034, -0.02, 0.095), (sx * 0.046, -0.035, 0.18), 0.024, 0.004, 8, coat, 'coat')
        hd.sphere((sx * 0.06, 0.045, 0.045), 0.015, (1, 1, 1), (0.03, 0.02, 0.02), 'plain', 8, 5)
        hd.sphere((sx * 0.024, 0.236, -0.083), 0.011, (1, 1, 1.3), (0.04, 0.03, 0.03), 'plain', 6, 4)
    hd.sphere((0, 0.02, 0.105), 0.035, (0.9, 1.3, 0.55), dark, 'hair', 8, 5)  # perçem
    bridle(hd, team)
    if armored:
        chanfron(hd)
    hd.build('hheadm', coll, bevel=0.002, parent=hhead)
    # kuyruk
    tl_e = empty('htail', coll, (0, -0.4, 0.07), body)
    J['htail'] = tl_e
    tl = MB()
    tail(tl, dark)
    tl.build('htailm', coll, parent=tl_e)
    # bacaklar: ön (diz geriye katlanır), arka (topuk öne)
    for name, (lx, ly, lz) in (('fl', (-0.1, 0.24, -0.08)), ('fr', (0.1, 0.24, -0.08)), ('bl', (-0.1, -0.27, -0.08)), ('br', (0.1, -0.27, -0.08))):
        hind = name[0] == 'b'
        hp = empty('h_' + name, coll, (lx, ly, lz), body)
        u = MB()
        if hind:
            u.sphere((0, -0.02, 0.0), 0.095, (0.8, 1.05, 1.3), coat, 'coat', 14, 9)
            u.cyl((0, -0.01, 0.0), (0, 0, -0.24), 0.075, 0.04, 12, coat, 'coat')
        else:
            u.sphere((0, 0.01, 0.0), 0.08, (0.85, 1.0, 1.25), coat, 'coat', 14, 9)
            u.cyl((0, 0, 0.05), (0, 0, -0.24), 0.066, 0.038, 12, coat, 'coat')
        u.sphere((0, 0, -0.24), 0.04, (1, 1.1, 1), coat, 'coat', 10, 6)
        u.build('hup_' + name, coll, parent=hp)
        kn = empty('hk_' + name, coll, (0, 0, -0.24), hp)
        lo = MB()
        lo.cyl((0, 0, 0), (0, 0, -0.2), 0.032, 0.028, 10, low, 'coat')
        hoof(lo, dark, feather=dark if team == 'red' else (0.68, 0.67, 0.66))
        lo.build('hlo_' + name, coll, parent=kn)
        J['h_' + name] = hp
        J['hk_' + name] = kn
    saddle_e = empty('saddle', coll, (0, -0.04, 0.33), body)
    J['saddle'] = saddle_e
    return J
