# İskeletler: eklemli insan ve savaş atı. Sınıf silüeti (body), esneyen uzun yay (bow_hook),
# akıcı pileli pelerin, ölümde tüm silahların (yay dahil) düşmesi (drop_hook).
#   insan: pelvis > spine > torso > head · omuz > dirsek > bilek(eşya) · kalça > diz > ayak bileği(çizme)
#   at:    hbody > hneck > hhead · htail · h_fl/fr/bl/br > hk_* · saddle (binici buraya oturur)
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler)

CAPE_PIVOT = (0.0, -0.122, 0.305)   # pelerinin omuz arkasındaki asılma noktası (gövde çerçevesi)
L_THIGH, L_SHIN, ANK_H = 0.21, 0.2, 0.05   # uyluk, baldır (diz→ayak bileği), ayak bileğinin tabandan yüksekliği

def person_rig(coll, cfg, parent, base=(0, 0, HZ), J=None):
    ensure_materials()
    J = {} if J is None else J
    pre = cfg.get('pre', '')
    cloth = cfg['cloth']
    skin = cfg.get('skin', (0.85, 0.62, 0.48))
    body = cfg.get('body', {})
    sx_b = body.get('sx', 1.0)
    limb = body.get('limb', 1.0)
    pelvis = empty(pre + 'pelvis', coll, base, parent)
    spine = empty(pre + 'spine', coll, (0, 0, 0), pelvis)
    J[pre + 'pelvis'] = pelvis
    J[pre + 'spine'] = spine

    # ---- gövde ve sınıf zırh katmanları
    t = MB()
    torso_base(t, cloth, body)
    armor = cfg.get('armor')
    if armor == 'gambeson':
        gambeson(t, cfg['cloth'], body)
    elif armor == 'mail':
        mail_shirt(t, body)
    elif armor == 'plate':
        mail_shirt(t, body)
        cuirass(t, body=body)
    if cfg.get('tabard'):
        tabard(t, cfg['tabard'], cfg.get('trim', GOLD), cfg.get('emb', GOLD), 0.012 if armor == 'plate' else 0.0, body)
    if cfg.get('jerkin'):
        jerkin(t, cfg['jerkin'], body)
    if cfg.get('knife'):
        knife(t)
    if cfg.get('apron'):
        apron_wrapped(t, cfg.get('apron_col', (0.95, 0.94, 0.90)), cfg.get('belt', LEATHER), body, mat=cfg.get('apron_mat', 'cloth'))
    if not cfg.get('apron'):
        belt(t, 0.0, cfg.get('belt', LEATHER), pouch=cfg.get('pouch', True), scabbard=cfg.get('scabbard', False), body=body)
    if cfg.get('quiver'):
        quiver(t, cfg.get('paint'))
    if cfg.get('ore_pack'):
        ore_backpack(t, body)
    elif cfg.get('bag'):
        t.sphere((-0.12, -0.12, -0.05), 0.08, (1, 1, 1.1), (0.55, 0.42, 0.26), 'cloth', 10, 6)
    if cfg.get('mantle'):
        mantle(t, cfg['mantle'], cfg.get('trim', cfg['mantle']), body)
    if cfg.get('pauldrons'):
        for sx in (-1, 1):
            pauldron(t, sx, body=body)
    elif cfg.get('spaulders'):
        # Korucu katmanlı deri omuzluk (yay omzunda daha belirgin)
        for sx in (-1, 1):
            w_s = 1.08 if sx < 0 else 0.94
            t.sphere((sx * 0.138 * sx_b, 0, 0.272), 0.070 * w_s, (1.06, 1.10, 0.68), cfg['spaulders'], 'leather', 14, 8)
            t.sphere((sx * 0.152 * sx_b, 0, 0.236), 0.064 * w_s, (1.06, 1.12, 0.44), DLEATHER, 'leather', 14, 6)
            rivets(t, [(sx * 0.168 * sx_b, sy * 0.045, 0.286) for sy in (-1, 1)], 0.0055, GOLD, 'gold')
    else:
        for sx in (-1, 1):
            t.sphere((sx * 0.132 * sx_b, 0, 0.268), 0.066 * limb, (1, 1, 0.8), cfg.get('shoulder', cloth), 'cloth', 12, 7)
    torso = t.build(pre + 'torso', coll, bevel=0.004, parent=spine)

    if cfg.get('cape'):
        cp = MB()
        cape(cp, cfg['cape'], cfg.get('cape_trim'), long=cfg.get('cape_long', False), split=cfg.get('cape_split', False))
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
        face(h, skin, cfg.get('beard'), cfg.get('stern', False), cfg.get('mustache'))
    if helm == 'nasal':
        helm_nasal(h, cfg['paint'], cfg.get('plume', True))
    elif helm == 'great':
        h.sphere((0, 0, 0.1), 0.09, (1, 1, 1), skin, 'skin', 10, 6)
        helm_great(h, cfg['paint'])
    elif helm == 'hood':
        hood(h, cfg.get('hood', cloth), cfg.get('trim', DLEATHER))
    elif helm == 'miner':
        helm_miner(h)
    elif helm == 'chef':
        helm_chef(h)
    h.build(pre + 'headm', coll, bevel=0.002, parent=head)

    # ---- kollar: omuz → üst kol · dirsek → ön kol + el · bilek → eşya
    sleeve = cfg.get('sleeve', cloth)
    glove = cfg.get('glove', skin)
    gmat = 'skin' if 'glove' not in cfg else ('steel' if armor == 'plate' else 'leather')
    amat = 'steel' if armor == 'plate' else ('mail' if armor == 'mail' else 'cloth')
    sh_x = 0.168 * sx_b
    for side, sx in (('R', 1), ('L', -1)):
        sh = empty(pre + 'sh' + side, coll, (sx * sh_x, 0, 0.26), torso)
        a = MB()
        # Organik kaslı kol daralması (düz boru yerine omuz→dirsek yumuşak geçiş)
        a.sphere((0, 0, 0.005), 0.046 * limb, (1.0, 1.04, 1.05), sleeve, amat, 12, 7)
        a.cyl((0, 0, 0.015), (0, 0, -0.15), 0.044 * limb, 0.036 * limb, 14, sleeve, amat)
        a.sphere((0, 0, -0.15), 0.036 * limb, (1, 1, 1), sleeve, amat, 10, 6)
        if armor == 'plate':
            a.sphere((0, 0.01, -0.15), 0.044 * limb, (1, 1.1, 0.8), STEEL, 'steel', 12, 7)
        a.build(pre + 'uarm' + side, coll, parent=sh)
        el = empty(pre + 'el' + side, coll, (0, 0, -0.15), sh)
        b = MB()
        b.cyl((0, 0, 0.0), (0, 0, -0.125), 0.036 * limb, 0.029 * limb, 14, cfg.get('forearm', glove), 'steel' if armor == 'plate' else gmat)
        if cfg.get('bracer') and side == 'L':
            # Okçu deri kolçak + iki altın/deri kayış
            b.cyl((0, 0, -0.025), (0, 0, -0.115), 0.040 * limb, 0.034 * limb, 14, LEATHER, 'leather')
            for zb in (-0.045, -0.092):
                b.lathe([(0.039 * limb, zb - 0.006), (0.042 * limb, zb), (0.039 * limb, zb + 0.006)], (0, 0, 0), 12, DLEATHER, 'leather', closed=True)
        # Eldiven bilek manşeti + el
        if 'glove' in cfg:
            b.lathe([(0.032 * limb, -0.10), (0.038 * limb, -0.105), (0.035 * limb, -0.125)], (0, 0, 0), 12, glove, gmat, closed=True)
        b.sphere((0, 0, -0.14), 0.035 * limb, (0.96, 1.06, 1.0), glove, gmat, 12, 7)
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
        l.cyl((0, 0, 0.02), (0, 0, -L_THIGH), 0.056 * limb, 0.045 * limb, 14, pants, 'mail' if armor == 'plate' else 'cloth')
        l.sphere((0, 0, -L_THIGH), 0.044 * limb, (1, 1, 1), pants, 'cloth', 10, 6)
        l.build(pre + 'thigh' + side, coll, parent=hp)
        kn = empty(pre + 'kn' + side, coll, (0, 0, -L_THIGH), hp)
        s = MB()
        s.cyl((0, 0, 0.0), (0, 0, -0.10), 0.044 * limb, 0.040 * limb, 14, pants, 'cloth')
        s.cyl((0, 0, -0.075), (0, 0, -L_SHIN), 0.049 * limb, 0.045 * limb, 14, bootc, 'leather')
        # Kıvrık çizme manşeti
        s.lathe([(0.050 * limb, -0.082), (0.058 * limb, -0.075), (0.058 * limb, -0.056), (0.050 * limb, -0.050)],
                (0, 0, 0), 14, (bootc[0] * 0.78, bootc[1] * 0.78, bootc[2] * 0.78), 'leather', closed=True)
        if cfg.get('greaves'):
            s.cyl((0, 0.012, -0.03), (0, 0.012, -0.17), 0.048 * limb, 0.045 * limb, 14, STEEL, 'steel')
            s.sphere((0, 0.036, -0.005), 0.035 * limb, (1.1, 0.8, 1), STEEL, 'steel', 12, 6)
        elif cfg.get('knee_pad'):
            s.sphere((0, 0.032, -0.006), 0.030 * limb, (1.05, 0.75, 0.95), DSTEEL, 'steel', 10, 6)
        s.build(pre + 'shin' + side, coll, parent=kn)
        an = empty(pre + 'an' + side, coll, (0, 0, -L_SHIN), kn)
        ft = MB()
        boot(ft, bootc)
        ft.build(pre + 'foot' + side, coll, bevel=0.004, parent=an)
        J[pre + 'hip' + side] = hp
        J[pre + 'kn' + side] = kn
        J[pre + 'an' + side] = an

    items = {s: next((o for o in coll.objects if o.name.startswith(pre + 'item' + s)), None) for s in 'RL'}
    # Önce drop_hook (ölümde silah/yay yere düşer), sonra bow_hook (yay gövdesi ve kiriş düşen yayı takip eder!)
    if not pre:
        drop_hook(items, cfg, parent)
    if cfg.get('itemL') == 'bow':
        bow_hook(coll, pre, items['L'], J[pre + 'wrR'], cfg.get('paint'))
    return J

def bow_hook(coll, pre, bow, hand, team_col=None):
    """Gerçek esneyen uzun/recurve yay + kiriş + tüylü ok:
    - Yay kolları çekişle (draw 0..1) geriye bükülür (CURVE noktaları her karede anahtarlanır),
    - Kiriş uçlardan sağ eldeki nok noktasına uzanır,
    - Ok noktan başlayıp doğrudan yay kabzasının üstünden hedefe nişan alır,
    - Ölümde yay yere düşerken kiriş ve gövde birlikte yere yatar."""
    # 1) Esneyen yay gövdesi (21 noktalı konik 3B eğri)
    n_pts = 21
    bcu = bpy.data.curves.new(pre + 'bowstave', 'CURVE')
    bcu.dimensions = '3D'
    bcu.bevel_depth = 0.0115
    bcu.bevel_resolution = 3
    bcu.use_fill_caps = True
    bsp = bcu.splines.new('POLY')
    bsp.points.add(n_pts - 1)
    # Orta kabzadan uçlara doğru zarifçe incelen yay kolları
    for i in range(n_pts):
        u = abs((i / (n_pts - 1)) * 2.0 - 1.0)
        bsp.points[i].radius = 1.05 - 0.45 * (u ** 1.4)
    bcu.materials.append(bow_wood_mat())
    bso = bpy.data.objects.new(pre + 'bowstave', bcu)
    coll.objects.link(bso)
    bso.parent = None

    # 2) Kiriş (3 noktalı gergin eğri)
    cu = bpy.data.curves.new(pre + 'bowstring', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.0028
    cu.bevel_resolution = 1
    sp = cu.splines.new('POLY')
    sp.points.add(2)
    cu.materials.append(string_mat())
    so = bpy.data.objects.new(pre + 'bowstring', cu)
    coll.objects.link(so)
    so.parent = None

    # 3) Tüylü ok
    am = MB()
    arrow(am, team_col)
    ao = am.build(pre + 'nocked', coll, parent=None)
    ao.parent = None

    def hook(P):
        drop = P.vars.get('drop', 0.0)
        d = 0.0 if drop > 0.02 else max(0.0, min(1.0, P.vars.get('draw', 0.0)))
        Mb = bow.matrix_world
        local_pts = bow_curve_pts(d, n_pts)
        wpts = [Mb @ p for p in local_pts]
        for i, p in enumerate(wpts):
            bsp.points[i].co = (p.x, p.y, p.z, 1.0)
        a, b = wpts[0], wpts[-1]
        rest = (a + b) * 0.5
        nock = rest.lerp(hand.matrix_world.translation, d)
        for i, p in enumerate((a, nock, b)):
            sp.points[i].co = (p.x, p.y, p.z, 1.0)
        show = d > 0.16 and drop <= 0.02 and P.vars.get('arrow', True)
        ao.hide_render = not show
        if show:
            # Ok, kirişteki nok noktasından yay kabzasının hemen yanındaki ok yatağına uzanır
            arrow_rest = Mb @ Vector((0.022, 0.025, 0.0))
            dirv = arrow_rest - nock
            if dirv.length < 0.04:
                dirv = (Mb.to_3x3() @ Vector((0, 0, -1))).normalized()
            else:
                dirv.normalize()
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
    """Ölümde silah, kalkan ve yay elden fırlar, havada dönüp yere yatar (P.vars['drop'] 0→1)."""
    lays = []
    sw, sh = items.get('R'), items.get('L')
    if sw is not None and cfg.get('itemR') == 'sword':
        nrm = FWD.cross(Vector((1, 0, 0))).normalized()
        lays.append((sw, lay_matrix((FWD, nrm), (Vector((0.85, 0.35, 0)).normalized(), Vector((0, 0, 1))), (0, 0, 0), (0.24, 0.12, 0.02))))
    if sh is not None and cfg.get('itemL', '').startswith('shield'):
        n = Vector((-0.55, 0.83, 0)).normalized()
        c = (-0.055, 0.055, 0.075)
        lays.append((sh, lay_matrix((n, Vector((0, 0, 1))), (Vector((0, 0, 1)), Vector((-0.4, 0.9, 0)).normalized()), c, (-0.34, 0.1, 0.03))))
    if sh is not None and cfg.get('itemL') == 'bow':
        # Yay yerel +Y boyunca uzanır, +Z kavis yönüdür → yatay zemine serilir
        lays.append((sh, lay_matrix((Vector((0, 1, 0)), Vector((1, 0, 0))),
                                    (Vector((-0.55, 0.83, 0)).normalized(), Vector((0, 0, 1))), (0, 0, 0), (-0.30, 0.18, 0.025))))
    if not lays:
        return

    def hook(P):
        d = max(0.0, min(1.0, P.vars.get('drop', 0.0)))
        for ob, Mg_local in lays:
            ob.matrix_basis = Matrix.Identity(4)
            if d <= 0:
                continue
            Rw = root.matrix_world
            Mh = Rw.inverted() @ ob.parent.matrix_world
            loc = Mh.translation.lerp(Mg_local.translation, d) + Vector((0, 0, 0.075 * math.sin(math.pi * d)))
            q = Mh.to_quaternion().slerp(Mg_local.to_quaternion(), smooth(d))
            ob.matrix_world = Rw @ Matrix.LocRotScale(loc, q, None)
    RIG_HOOKS.append(hook)

# ================================================================ at
HORSE_COATS = {
    # takım: (beden, koyu uçlar/yele, bacak alt rengi)
    'red': ((0.22, 0.11, 0.048), (0.055, 0.035, 0.025), (0.08, 0.048, 0.032)),   # parlak doru savaş atı
    'blue': ((0.82, 0.81, 0.79), (0.30, 0.30, 0.32), (0.76, 0.75, 0.74)),        # asil kır savaş atı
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

    # Boyun → baş (organik çok kesitli boyun ve baş + süpürülmüş yele)
    neck = empty('hneck', coll, (0, 0.28, 0.07), body)
    J['hneck'] = neck
    n = MB()
    horse_neck(n, coat, dark)
    n.build('hneckm', coll, parent=neck)

    hhead = empty('hhead', coll, (0, 0.12, 0.26), neck)
    J['hhead'] = hhead
    hd = MB()
    horse_head_mesh(hd, coat, dark)
    bridle(hd, team)
    if armored:
        chanfron(hd, TEAM[team]['paint'])
    hd.build('hheadm', coll, bevel=0.002, parent=hhead)

    # Kuyruk
    tl_e = empty('htail', coll, (0, -0.41, 0.07), body)
    J['htail'] = tl_e
    tl = MB()
    tail(tl, dark)
    tl.build('htailm', coll, parent=tl_e)

    # Bacaklar: ön (diz geriye katlanır), arka (topuk öne)
    for name, (lx, ly, lz) in (('fl', (-0.1, 0.24, -0.08)), ('fr', (0.1, 0.24, -0.08)), ('bl', (-0.1, -0.27, -0.08)), ('br', (0.1, -0.27, -0.08))):
        hind = name[0] == 'b'
        hp = empty('h_' + name, coll, (lx, ly, lz), body)
        u = MB()
        if hind:
            u.sphere((0, -0.02, 0.0), 0.095, (0.80, 1.08, 1.32), coat, 'coat', 14, 9)
            u.cyl((0, -0.01, 0.0), (0, 0, -0.24), 0.076, 0.039, 14, coat, 'coat')
        else:
            u.sphere((0, 0.01, 0.0), 0.082, (0.84, 1.02, 1.26), coat, 'coat', 14, 9)
            u.cyl((0, 0, 0.05), (0, 0, -0.24), 0.068, 0.037, 14, coat, 'coat')
        u.sphere((0, 0, -0.24), 0.038, (1, 1.1, 1), coat, 'coat', 10, 6)
        u.build('hup_' + name, coll, parent=hp)
        kn = empty('hk_' + name, coll, (0, 0, -0.24), hp)
        lo = MB()
        lo.cyl((0, 0, 0), (0, 0, -0.2), 0.031, 0.026, 12, low, 'coat')
        hoof(lo, dark, feather=dark if team == 'red' else (0.68, 0.67, 0.66))
        lo.build('hlo_' + name, coll, parent=kn)
        J['h_' + name] = hp
        J['hk_' + name] = kn

    saddle_e = empty('saddle', coll, (0, -0.04, 0.33), body)
    J['saddle'] = saddle_e
    return J
