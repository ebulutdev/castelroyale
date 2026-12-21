# İnsan hareketleri: bekleme, yürüyüş, koşu, okçuluk (gerçek yan duruş + kol IK), kılıç saldırısı,
# acı, sersemleme, ölüm, özel güçler ve pelerin ikincil salınımı.
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, empty, TEAM, render_view ... build_assets.py içinden gelir)

from mathutils import Euler

# ================================================================ 3) HAREKET: insan
# Silah tarzı: 'sword' (kılıç+kalkan), 'bow', 'pick', 'ladle'
L_UARM, L_FARM = 0.15, 0.14   # omuz→dirsek, dirsek→bilek (rig.py ile aynı)

def cape_sway(P, back=0.0, side=0.0, pre=''):
    """Pelerin varsa (korucu okçu / şövalye) hareket ivmesine göre gecikmeli savurur."""
    if pre + 'cape' in P.J:
        P.rot(pre + 'cape', x=-back, z=side)

def arm_ik(P, side, target_torso, pole_torso, pre=''):
    """İki kemikli tam analitik kol ters kinematiği (gövde/torso yerel çerçevesinde):
    bileği target_torso noktasına, dirseği pole_torso yönüne tam olarak yerleştirir.
    Okçulukta çekiş elini yanağa, yay elini doğrudan hedef eksenine milimetrik hizalar."""
    sh_obj = P.J.get(pre + 'sh' + side)
    if sh_obj is None:
        return
    sh_pos = Vector(P.rest[pre + 'sh' + side])
    v = Vector(target_torso) - sh_pos
    D = min(max(v.length, 0.055), L_UARM + L_FARM - 1e-4)
    u = v.normalized()
    pole = Vector(pole_torso)
    # u'ya dik kutup vektörü (dirseğin dışarı kırılacağı yön)
    p_perp = pole - u * pole.dot(u)
    if p_perp.length < 1e-4:
        p_perp = u.orthogonal()
    p_perp.normalize()
    c_flex = max(-1.0, min(1.0, (L_UARM ** 2 + L_FARM ** 2 - D * D) / (2 * L_UARM * L_FARM)))
    c_alp = max(-1.0, min(1.0, (L_UARM ** 2 + D * D - L_FARM ** 2) / (2 * L_UARM * D)))
    flex = math.pi - math.acos(c_flex)
    alpha = math.acos(c_alp)
    # -z_axis = üst kol doğrultusu; +y_axis = ön kolun dirsek bükülünce gittiği yön
    u_upper = u * math.cos(alpha) + p_perp * math.sin(alpha)
    z_ax = -u_upper
    y_ax = (u * math.sin(alpha) - p_perp * math.cos(alpha)).normalized()
    x_ax = y_ax.cross(z_ax).normalized()
    y_ax = z_ax.cross(x_ax).normalized()
    R = Matrix((x_ax, y_ax, z_ax)).transposed()
    eu = R.to_euler('XYZ')
    P.rot(pre + 'sh' + side, x=eu.x, y=eu.y, z=eu.z)
    P.rot(pre + 'el' + side, x=flex, y=0.0, z=0.0)
    return R

def arms_carry(P, st, swing, pre=''):
    """Yürürken kolların taşıma duruşu; swing: −1..1 kol salınımı."""
    if st == 'sword':
        P.rot(pre + 'shR', x=0.28 + 0.22 * swing, y=-0.22)
        P.rot(pre + 'elR', x=0.55 + 0.14 * max(0, swing))
        P.rot(pre + 'wrR', x=-1.25 - 0.1 * swing)
        P.rot(pre + 'shL', x=0.45 - 0.08 * swing, y=0.1)
        P.rot(pre + 'elL', x=1.1)
    elif st == 'bow':
        # Korucu yayı yanında rahat ama hazır taşır (yay yere sürtmez, uçlar dikey-çapraz)
        P.rot(pre + 'shL', x=0.42 - 0.16 * swing, y=0.14)
        P.rot(pre + 'elL', x=0.62 + 0.10 * max(0, -swing))
        P.rot(pre + 'wrL', x=0.52, y=-0.12)
        P.rot(pre + 'shR', x=0.42 * swing, y=-0.08)
        P.rot(pre + 'elR', x=0.32 + 0.28 * max(0, swing))
    elif st == 'pick':
        P.rot(pre + 'shR', x=0.5 + 0.06 * swing)
        P.rot(pre + 'elR', x=1.2)
        P.rot(pre + 'shL', x=-0.38 * swing)
        P.rot(pre + 'elL', x=0.3 + 0.2 * max(0, -swing))
    else:
        P.rot(pre + 'shR', x=0.35 * swing)
        P.rot(pre + 'elR', x=0.35 + 0.2 * max(0, swing))
        P.rot(pre + 'wrR', x=-0.6)
        P.rot(pre + 'shL', x=-0.35 * swing)
        P.rot(pre + 'elL', x=0.35 + 0.2 * max(0, -swing))

def h_idle(P, f, n, st):
    """Bekleme: ayaklar yere basılı, ağırlık yavaşça bir bacaktan diğerine geçer, nefes ve hafif pelerin esintisi."""
    ph = 2 * math.pi * f / n
    w = math.sin(ph)
    px = 0.016 * w
    zp = HZ - 0.016 + 0.004 * math.sin(2 * ph) - 0.006 * abs(w)
    rot = (0.0, -0.045 * w, 0.04 * math.sin(ph + 0.6))
    P.loc('pelvis', x=px, z=zp)
    P.rot('pelvis', x=rot[0], y=rot[1], z=rot[2])
    plant_legs(P, {'L': (0.05, ANK_H, 0.0), 'R': (-0.05, ANK_H, 0.0)}, (px, 0.0, zp), rot)
    P.rot('spine', x=-0.035 + 0.02 * math.sin(2 * ph), y=0.05 * w, z=-0.03 * math.sin(ph + 0.6))
    P.rot('head', z=0.14 * math.sin(ph + 1.2), x=0.03 * math.sin(2 * ph), y=-0.03 * w)
    arms_carry(P, st, 0.05 * math.sin(ph))
    P.add('shR', x=0.03 * math.sin(2 * ph))
    P.add('shL', x=0.03 * math.sin(2 * ph + 1), y=0.03 * w)
    cape_sway(P, back=0.06 + 0.04 * math.sin(ph - 0.6), side=0.05 * math.sin(ph - 0.9))

def h_idle2(P, f, n, st):
    """Etrafı kollar: başını iki yana çevirir, ağırlığını ayak değiştirir, silah/yayını kontrol eder."""
    t = f / n
    ph = 2 * math.pi * t
    look = ease_seq([(0, 0), (0.18, 0.9), (0.42, 0.9), (0.58, -0.75), (0.84, -0.75), (1, 0)], t)
    shift = math.sin(ph)
    px = 0.022 * shift
    zp = HZ - 0.018
    rot = (0.0, -0.04 * shift, 0.06 * look)
    P.loc('pelvis', x=px, z=zp)
    P.rot('pelvis', x=rot[0], y=rot[1], z=rot[2])
    plant_legs(P, {'L': (0.05, ANK_H, 0.0), 'R': (-0.05, ANK_H, 0.0)}, (px, 0.0, zp), rot)
    P.rot('head', z=0.58 * look, x=0.05 * abs(look))
    P.rot('spine', z=0.18 * look, x=-0.02)
    arms_carry(P, st, 0.05 * shift)
    grip = math.sin(ph * 2)
    if st == 'sword':
        P.add('wrR', x=0.28 * grip)
        P.add('shL', x=0.10 * max(0.0, grip))
    elif st == 'bow':
        P.add('shL', x=0.14 * max(0.0, grip))
        P.add('shR', x=0.22 * max(0.0, grip))
    cape_sway(P, back=0.08 + 0.05 * abs(look), side=-0.10 * look)

# ---------------------------------------------------------------- yürüyüş mekaniği (ters kinematik — akıcı & ağırlıklı adımlar)
HEEL, TOE = 0.055, 0.11
WALK = {'S': 0.46, 'duty': 0.60, 'lift': 0.075, 'strike': 0.28, 'push': -0.68, 'load': 0.10, 'roll': 0.15, 'n': 16, 'fps': 32}
RUN = {'S': 0.36, 'duty': 0.36, 'lift': 0.175, 'strike': 0.10, 'push': -0.92, 'load': 0.06, 'roll': 0.12, 'n': 14, 'fps': 32}

def gait_speed(G):
    return G['S'] / G['duty'] * G['fps'] / G['n']

def foot_ankle(yg, pitch, pivot):
    if pivot == 'toe':
        oy, py = -TOE, yg + TOE
    elif pivot == 'heel':
        oy, py = HEEL, yg - HEEL
    else:
        return yg, ANK_H
    c, s_ = math.cos(pitch), math.sin(pitch)
    return py + oy * c - ANK_H * s_, oy * s_ + ANK_H * c

def hermite(y0, y1, m0, m1, u):
    u2, u3 = u * u, u * u * u
    return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * m1

def gait_foot(p, G):
    S, duty = G['S'], G['duty']
    p %= 1.0
    if p < duty:
        yg = S / 2 - S * (p / duty)
        if p < G['load']:
            h, pv = G['strike'] * (1 - smooth(p / G['load'])), 'heel'
        elif p > duty - G['roll']:
            h, pv = G['push'] * smooth((p - (duty - G['roll'])) / G['roll']), 'toe'
        else:
            h, pv = 0.0, 'flat'
        y, z = foot_ankle(yg, h, pv)
        return y, z, h, True
    u = (p - duty) / (1 - duty)
    y0, z0 = foot_ankle(-S / 2, G['push'], 'toe')
    y1, z1 = foot_ankle(S / 2, G['strike'], 'heel')
    m = -S / duty * (1 - duty) * 0.55
    y = hermite(y0, y1, m, m, u)
    z = lerp(z0, z1, u) + G['lift'] * math.sin(math.pi * u) ** 0.9
    h = ease_seq([(0, G['push']), (0.45, 0.15), (1, G['strike'])], u)
    return y, z, h, False

HIP_X = 0.075

def leg_ik(P, side, dy, dz, pitch, pre='', dx=0.0):
    L1, L2 = L_THIGH, L_SHIN
    roll = -math.atan2(dx, -dz) if abs(dx) > 1e-5 else 0.0
    dz = -math.hypot(dx, dz) if abs(dx) > 1e-5 else dz
    D = min(max(math.hypot(dy, dz), 0.05), L1 + L2 - 1e-4)
    a = math.atan2(dy, -dz)
    flex = math.pi - math.acos(max(-1.0, min(1.0, (L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2))))
    alpha = math.acos(max(-1.0, min(1.0, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))))
    hip = a + alpha
    P.rot(pre + 'hip' + side, x=hip, y=roll)
    P.rot(pre + 'kn' + side, x=-flex)
    P.rot(pre + 'an' + side, x=pitch - hip + flex, y=-roll)

def plant_legs(P, feet, pelvis_pos, pelvis_rot, pre=''):
    """Ayak hedefleri model çerçevesinde verilir: {'L': (y, z, pitch)} veya {'L': (x, y, z, pitch)}."""
    Rinv = Euler(pelvis_rot, 'XYZ').to_matrix().inverted()
    O = Vector(pelvis_pos)
    for side, sx in (('L', -1), ('R', 1)):
        ft = feet[side]
        if len(ft) == 4:
            fx, y, z, pitch = ft
        else:
            fx, (y, z, pitch) = sx * HIP_X, ft
        loc = Rinv @ (Vector((fx, y, z)) - O) - Vector((sx * HIP_X, 0, 0))
        leg_ik(P, side, loc.y, loc.z, pitch, pre, dx=loc.x)

def gait(P, t, G, st, lean, arm_amp=1.0, run=False):
    L = gait_foot(t, G)
    R = gait_foot(t + 0.5, G)
    reach = L_THIGH + L_SHIN
    zp = 0.405 - 0.028 * math.cos(4 * math.pi * (t - G['duty'] / 2)) if run else 9.0
    for y, z, h, stance in (L, R):
        if stance:
            Lr = reach * (0.965 + 0.032 * min(1.0, abs(y) / (G['S'] / 2)))
            zp = min(zp, z + math.sqrt(max(0.0, Lr * Lr - y * y)))
    if zp > 5:
        zp = HZ - 0.02
    fwd = (L[0] - R[0]) / G['S']
    lift = R[1] - L[1]
    px = -max(-0.014, min(0.014, 0.22 * lift))
    rot = (0.0, max(-0.05, min(0.05, 0.55 * lift)), -0.085 * fwd)
    P.loc('pelvis', x=px, z=zp)
    P.rot('pelvis', x=rot[0], y=rot[1], z=rot[2])
    P.rot('spine', x=lean, z=0.15 * fwd, y=-max(-0.04, min(0.04, 0.45 * lift)))
    P.rot('head', z=-0.06 * fwd, x=-lean * 0.6)
    plant_legs(P, {'L': (L[0], L[1], L[2]), 'R': (R[0], R[1], R[2])}, (px, 0.0, zp), rot)
    arms_carry(P, st, fwd * arm_amp)
    ph = 2 * math.pi * t
    # Adım ritminde gövde eğimi nefesi + baş dengelemesi (göz hizası sabit kalır, kafa sallanmaz)
    bob = math.sin(2 * ph - 0.6)
    P.add('spine', x=(0.045 if run else 0.018) * bob)
    P.add('head', x=-(0.040 if run else 0.016) * bob)
    if run:
        cape_sway(P, back=0.36 + 0.14 * math.sin(2 * ph - 1.1), side=0.10 * math.sin(ph - 0.8))
    else:
        cape_sway(P, back=0.14 + 0.07 * math.sin(2 * ph - 1.0), side=0.07 * math.sin(ph - 0.8))

def h_walk(P, f, n, st):
    t = f / n
    gait(P, t, WALK, st, lean=-0.09, arm_amp=1.12)
    if st == 'sword':
        # Kılıç kolu salınımını bilek gecikmeli izler (kılıç kaskatı yatay durmaz, ağırlığı hissedilir)
        P.add('wrR', x=0.16 * math.sin(2 * math.pi * t - 0.7))
        P.add('shR', x=0.08 * math.sin(2 * math.pi * t))

def h_run(P, f, n, st):
    gait(P, f / n, RUN, st, lean=-0.30, arm_amp=1.62, run=True)
    P.add('elR', x=0.60)
    if st == 'sword':
        # Hücumda kalkanı göğüs önüne siper alır; kılıç yukarı-çapraz hazır tutulur ve kolla birlikte pompalanır
        t = f / n
        P.add('shL', x=0.18, y=0.22)
        P.add('elL', x=0.24)
        P.add('wrR', x=0.58 + 0.20 * math.sin(2 * math.pi * t - 0.7))
        P.add('shR', y=-0.10)
    else:
        P.add('elL', x=0.38)

def h_attack(P, f, n, st):
    if st == 'bow':
        return h_shoot(P, f, n)
    if st in ('pick', 'ladle'):
        return h_work(P, f, n, st)
    # 10 kare: hazır → derin gerilme (Anticipation) → tepe → patlayıcı iniş → TOK VURUŞ(5) → savurma takibi → toparlanma
    shR = [0.50, 1.35, 2.58, 3.05, 2.25, 0.58, 0.14, 0.36, 0.48, 0.50]
    elR = [0.50, 0.92, 1.32, 1.48, 0.62, 0.02, 0.06, 0.28, 0.44, 0.50]
    wrR = [-0.90, -0.55, -0.12, 0.16, -0.58, -1.60, -1.82, -1.35, -1.02, -0.90]
    spx = [0.00, 0.06, 0.16, 0.22, -0.08, -0.36, -0.42, -0.24, -0.08, 0.00]
    spz = [0.00, -0.26, -0.52, -0.58, -0.10, 0.40, 0.48, 0.28, 0.08, 0.00]
    pez = [0.00, -0.10, -0.20, -0.22, 0.00, 0.20, 0.24, 0.14, 0.04, 0.00]
    py = [0.00, -0.015, -0.04, -0.045, 0.005, 0.068, 0.078, 0.050, 0.022, 0.00]
    dip = [0.015, 0.022, 0.036, 0.042, 0.032, 0.068, 0.072, 0.048, 0.026, 0.015]
    fly = [0.06, 0.05, 0.03, 0.03, 0.13, 0.23, 0.23, 0.22, 0.14, 0.06]
    flz = [0.0, 0.0, 0.0, 0.02, 0.055, 0.0, 0.0, 0.0, 0.02, 0.0]
    shL = [0.55, 0.72, 0.86, 0.88, 0.58, 0.36, 0.34, 0.44, 0.52, 0.55]
    k = lambda q: keys(q, f)
    zp = HZ - k(dip)
    rot = (0.0, 0.0, k(pez))
    P.loc('pelvis', y=k(py), z=zp)
    P.rot('pelvis', z=rot[2])
    plant_legs(P, {'L': (k(fly), ANK_H + k(flz), 0.0), 'R': (-0.08, ANK_H, 0.0)}, (0.0, k(py), zp), rot)
    P.rot('shR', x=k(shR), y=-0.16)
    P.rot('elR', x=k(elR))
    P.rot('wrR', x=k(wrR))
    P.rot('spine', x=k(spx), z=k(spz) - k(pez))
    P.rot('shL', x=k(shL), y=0.14)
    P.rot('elL', x=1.08)
    P.rot('head', x=-0.14 * (f in (5, 6)), z=-0.48 * k(spz))
    cape_sway(P, back=0.12 + 0.26 * (f in (4, 5, 6)), side=-0.22 * k(spz))

# ---------------------------------------------------------------- GERÇEK OKÇULUK MEKANİĞİ (yan duruş + 2 kol IK)
def _archery_pose(P, draw, elev, recoil, pel_turn, sp_turn, sp_pitch, dip):
    """Gerçek orta çağ yan duruşlu okçuluk pozu:
    - Leğen ve gövde sağa döner (-Z): sol omuz hedefe (+Y) kilitlenir, ayaklar plant_legs IK ile yere basar.
    - Sol kol (yay) hedef eksenine elev açısıyla uzanır, yay dikey nişan düzleminde tam dik durur.
    - Sağ kol (çekiş) arm_ik ile doğrudan ok hattı boyunca yanağa/çeneye çekilir, dirsek yüksek ve sağlamdır.
    - Bırakışta (recoil > 0) sağ el kulak arkasına fırlar, yay hafif geri teper, pelerin dalgalanır."""
    zp = HZ - dip
    pel_rot = (0.0, 0.0, pel_turn)
    P.loc('pelvis', y=0.0, z=zp)
    P.rot('pelvis', x=0.0, y=0.0, z=pel_turn)
    # Geniş, sağlam yan duruşlu okçu ayak yerleşimi (0 mm kayma/havada kalma)
    plant_legs(P, {
        'L': (-0.085,  0.145, ANK_H, 0.0),
        'R': ( 0.115, -0.145, ANK_H, 0.0),
    }, (0.0, 0.0, zp), pel_rot)

    P.rot('spine', x=sp_pitch, y=0.0, z=sp_turn)
    # Baş hedefe (+Y) ve elevasyon açısına kilitlenir
    P.rot('head', x=elev * 0.48 - sp_pitch * 0.65, y=0.0, z=-(pel_turn + sp_turn) * 0.94)

    # Gövde dönüş matrisi (model uzayı → torso yerel uzayı)
    R_pel = Euler(pel_rot, 'XYZ').to_matrix()
    R_sp = Euler((sp_pitch, 0.0, sp_turn), 'XYZ').to_matrix()
    R_torso = R_pel @ R_sp
    R_tinv = R_torso.inverted()

    # Nişan doğrultusu (model çerçevesinde +Y ileri, elev kadar yukarı)
    aim_dir = Vector((0.0, math.cos(elev), math.sin(elev))).normalized()
    aim_up = Vector((0.0, -math.sin(elev), math.cos(elev))).normalized()

    # Sol omuz (model uzayında)
    shL_loc = Vector(P.rest['shL'])
    shL_w = R_torso @ shL_loc

    # Yay eli (wrL) hedefi: omuzdan hedef doğrultusunda uzanmış + bırakışta hafif geri tepme
    bow_reach = 0.278 - 0.012 * recoil
    grip_w = shL_w + aim_dir * bow_reach + aim_up * (0.025 + 0.045 * recoil)
    grip_t = R_tinv @ grip_w
    poleL_t = R_tinv @ Vector((-0.8, 0.0, -0.35))
    R_shL = arm_ik(P, 'L', grip_t, poleL_t)

    # Yayı tam nişan düzleminde dik tut (wrL: yerel +Y → aim_up, yerel -Z → aim_dir, yerel +X → sağ)
    # Bilek dünya matrisi = R_torso @ R_shL @ Rx(elL.x) @ R_wrL
    elL_x = P.J['elL'].rotation_euler.x
    R_farmL = R_torso @ R_shL @ Euler((elL_x, 0.0, 0.0), 'XYZ').to_matrix()
    # İstediğimiz yay eksenleri (model uzayında): x = +X (hafif okçu eğimi 6°), y = aim_up, z = -aim_dir
    cant = 0.10
    bx = (Vector((math.cos(cant), 0.0, -math.sin(cant)))).normalized()
    bz = -aim_dir
    by = bz.cross(bx).normalized()
    bx = by.cross(bz).normalized()
    R_bow_want = Matrix((bx, by, bz)).transposed()
    R_wrL = R_farmL.inverted() @ R_bow_want
    ew = R_wrL.to_euler('XYZ')
    P.rot('wrL', x=ew.x, y=ew.y, z=ew.z)

    # Sağ el (çekiş eli) hedefi: doğrudan yaydan geriye doğru (-aim_dir) çene/yanak çıpasına!
    if recoil > 0.01:
        # Bırakış takibi: sağ el kulak/omuz hizasının gerisine açılır
        handR_w = grip_w - aim_dir * (0.36 + 0.08 * recoil) + Vector((0.12 * recoil, 0.0, -0.02 * recoil))
    else:
        # Çekiş boyunca el kirişin dinlenme yerinden (0.14 m geride) tam çekiş çıpasına (0.43 m geride) düz kayar
        pull_dist = 0.14 + 0.29 * draw
        handR_w = grip_w - aim_dir * pull_dist + Vector((0.020 * (1.0 - draw), 0.0, 0.012 * draw))
    handR_t = R_tinv @ handR_w
    # Yüksek, güçlü okçu dirseği (sağa-arkaya-hafif yukarı bakar)
    poleR_t = R_tinv @ Vector((0.85, -0.55, 0.30 + 0.25 * draw))
    arm_ik(P, 'R', handR_t, poleR_t)

    P.vars['draw'] = draw
    cape_sway(P, back=0.14 + 0.16 * draw + 0.18 * recoil, side=0.14 * draw - 0.12 * recoil)

def h_shoot(P, f, n):
    """10 kare gerçek ok atışı: yan duruşa geç → oku tak → ger → tam nişan → BIRAK(7) → geri tepme → toparlan."""
    draw   = [0.00, 0.14, 0.36, 0.62, 0.85, 0.98, 1.00, 0.00, 0.00, 0.00]
    recoil = [0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.95, 0.50, 0.12]
    pturn  = [-0.30, -0.45, -0.50, -0.52, -0.52, -0.52, -0.52, -0.48, -0.40, -0.30]
    sturn  = [-0.25, -0.42, -0.50, -0.54, -0.56, -0.56, -0.56, -0.46, -0.36, -0.25]
    spitch = [ 0.00,  0.02,  0.04,  0.06,  0.07,  0.08,  0.08,  0.02,  0.00,  0.00]
    dip    = [0.022, 0.028, 0.032, 0.036, 0.038, 0.040, 0.040, 0.032, 0.026, 0.022]
    k = lambda q: keys(q, f)
    _archery_pose(P, k(draw), 0.06, k(recoil), k(pturn), k(sturn), k(spitch), k(dip))

def h_volley(P, f, n, st):
    """Ok Yağmuru (10 kare): yan duruşta gökyüzüne 42° nişan → güçlü çekiş → BIRAK(6) → yüksek takip."""
    draw   = [0.05, 0.25, 0.52, 0.78, 0.96, 1.00, 0.00, 0.00, 0.00, 0.00]
    recoil = [0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 1.00, 0.65, 0.25, 0.05]
    elev   = [0.35, 0.58, 0.70, 0.75, 0.78, 0.78, 0.84, 0.72, 0.50, 0.35]
    pturn  = [-0.40, -0.50, -0.52, -0.54, -0.54, -0.54, -0.48, -0.42, -0.36, -0.30]
    sturn  = [-0.36, -0.48, -0.52, -0.54, -0.54, -0.54, -0.46, -0.40, -0.32, -0.26]
    spitch = [ 0.08,  0.14,  0.20,  0.24,  0.26,  0.26,  0.18,  0.12,  0.06,  0.02]
    dip    = [0.026, 0.032, 0.038, 0.042, 0.044, 0.044, 0.034, 0.028, 0.024, 0.022]
    k = lambda q: keys(q, f)
    _archery_pose(P, k(draw), k(elev), k(recoil), k(pturn), k(sturn), k(spitch), k(dip))

def h_work(P, f, n, st):
    if st == 'pick':
        zp = HZ - 0.02 - 0.04 * (f in (4, 5))
        P.loc('pelvis', z=zp)
        plant_legs(P, {'L': (0.10, ANK_H, 0.0), 'R': (-0.11, ANK_H, 0.0)}, (0.0, 0.0, zp), (0.0, 0.0, 0.0))
        P.rot('shR', x=keys([0.3, 1.9, 2.9, 2.9, 0.8, 0.2, 0.25, 0.3], f))
        P.rot('elR', x=keys([0.4, 0.6, 0.8, 0.5, 0.05, 0.1, 0.3, 0.4], f))
        P.rot('shL', x=keys([0.3, 1.6, 2.6, 2.6, 0.9, 0.3, 0.3, 0.3], f))
        P.rot('elL', x=0.4)
        P.rot('spine', x=keys([0.0, 0.08, 0.15, 0.0, -0.4, -0.3, -0.1, 0.0], f))
    else:
        ph = 2 * math.pi * f / n
        zp = HZ - 0.015
        P.loc('pelvis', z=zp)
        plant_legs(P, {'L': (0.05, ANK_H, 0.0), 'R': (-0.05, ANK_H, 0.0)}, (0.0, 0.0, zp), (0.0, 0.0, 0.0))
        P.rot('shR', x=0.95 + 0.25 * math.sin(ph), z=0.35 * math.cos(ph))
        P.rot('elR', x=0.8)
        P.rot('shL', x=0.5)
        P.rot('elL', x=1.4)
        P.rot('spine', x=-0.15 - 0.04 * math.sin(ph))
        P.rot('head', x=-0.15)

def h_hurt(P, f, n, st):
    k = [0.25, 1.0, 0.7, 0.25][min(f, 3)]
    arms_carry(P, st, 0.0)
    P.rot('spine', x=0.3 * k, z=0.12 * k)
    P.rot('head', x=0.35 * k)
    P.add('shR', x=0.5 * k, y=-0.4 * k)
    P.add('shL', x=0.4 * k, y=0.4 * k)
    P.rot('hipR', x=0.25 * k)
    P.rot('knR', x=-0.2 * k)
    P.rot('hipL', x=-0.15 * k)
    P.loc('pelvis', z=HZ - 0.02 * k)
    cape_sway(P, back=0.35 * k, side=0.18 * k)

def h_death(P, f, n, st):
    # 12 kare: darbe → dizler çöker → sırt üstü düşer → yere oturur (silah/kalkan/yay elden fırlar)
    t = f / (n - 1)
    hit = ease_seq([(0, 0), (0.12, 1), (0.3, 0.3), (1, 0)], t)
    kneel = ease_seq([(0.1, 0), (0.4, 1), (0.62, 0.6), (1, 0.15)], t)
    fall = ease_seq([(0.35, 0), (0.85, 1.0), (0.93, 1.05), (1, 1.0)], t)
    P.vars['drop'] = ease_seq([(0.16, 0.0), (0.58, 1.0)], t)
    P.loc('pelvis', z=lerp(lerp(HZ, 0.27, kneel), 0.13, fall), y=-0.12 * fall)
    P.rot('pelvis', x=1.5 * fall)
    P.rot('spine', x=0.35 * hit - 0.25 * kneel * (1 - fall), z=0.2 * hit)
    P.rot('head', x=0.45 * hit + 0.25 * fall, z=0.5 * fall)
    P.rot('hipL', x=1.0 * kneel * (1 - fall) + 0.15 * fall, y=0.15 + 0.15 * fall)
    P.rot('hipR', x=0.7 * kneel * (1 - fall) + 0.35 * fall, y=-0.15 - 0.1 * fall)
    P.rot('knL', x=-1.5 * kneel * (1 - fall) - 0.15 * fall)
    P.rot('knR', x=-1.2 * kneel * (1 - fall) - 0.55 * fall)
    P.rot('shR', x=0.9 * hit + 0.6 * fall, y=-0.5 * hit - 1.2 * fall)
    P.rot('elR', x=0.3 + 0.2 * fall)
    P.rot('shL', x=0.8 * hit + 0.4 * fall, y=0.5 * hit + 1.1 * fall)
    P.rot('elL', x=0.4 + 0.3 * fall)
    cape_sway(P, back=0.28 * hit + 0.05 * fall)

def h_stun(P, f, n, st):
    ph = 2 * math.pi * f / n
    P.loc('pelvis', z=0.36 + 0.01 * math.sin(ph * 2))
    P.rot('pelvis', y=0.1 * math.sin(ph), z=0.12 * math.cos(ph))
    P.rot('spine', x=-0.32 + 0.05 * math.sin(ph), y=-0.12 * math.sin(ph))
    P.rot('head', x=-0.45 + 0.1 * math.cos(ph), z=0.3 * math.sin(ph))
    P.rot('hipL', x=0.45, y=0.12)
    P.rot('hipR', x=0.3, y=-0.12)
    P.rot('knL', x=-0.75)
    P.rot('knR', x=-0.6)
    P.rot('shR', x=0.15 + 0.08 * math.sin(ph), y=-0.12)
    P.rot('elR', x=0.25)
    P.rot('shL', x=0.15 + 0.08 * math.cos(ph), y=0.12)
    P.rot('elL', x=0.3)
    cape_sway(P, back=0.08, side=0.12 * math.sin(ph))

def h_whirl(P, f, n, st):
    t = f / n
    P.rot('pelvis', z=2 * math.pi * t)
    P.loc('pelvis', z=HZ - 0.06)
    P.rot('hipL', x=0.15, y=0.32)
    P.rot('hipR', x=-0.1, y=-0.32)
    P.rot('knL', x=-0.3)
    P.rot('knR', x=-0.3)
    P.rot('spine', x=-0.12, z=0.35)
    P.rot('shR', x=0.4, y=-1.45)
    P.rot('elR', x=0.1)
    P.rot('wrR', x=-1.8)
    P.rot('shL', x=0.6, y=0.9)
    P.rot('elL', x=1.0)
    P.rot('head', z=-0.3)
