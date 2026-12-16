# Detaylı 3B Kuzey Kurdu (Yabani Kurt) iskeleti, organik kürk/anatomi, 4 bacak IK yürüyüş/koşu ve animasyonları
# (art/units_anim.py bu dosyayı sırayla aynı ad alanına yükler; MB, empty, loft_rings, plume_crest, smooth, ease_seq ... oradan gelir)

from mathutils import Vector, Matrix

# Kuzey kurdu renk paleti (doğal orman/kuzey kurdu: koyu arduvaz sırt, sıcak gümüş-boz yan kürk, açık krem göğüs/karın, kehribar gözler)
WOLF_MID   = (0.28, 0.27, 0.25)   # ana yan kürk (zengin kuzey boz-grisi)
WOLF_DARK  = (0.10, 0.10, 0.12)   # koyu sırt kürkü, kulak ucu, kuyruk ucu
WOLF_SHD   = (0.19, 0.18, 0.18)   # geçiş tonu (omuz yelesi & arka but geçişi)
WOLF_LIGHT = (0.62, 0.59, 0.54)   # göğüs yelesi, karın, çene altı ve patiler
WOLF_NOSE  = (0.03, 0.03, 0.035)  # ıslak siyah burun ve pençeler
WOLF_EYE   = (0.98, 0.62, 0.08)   # parlak kehribar kurt gözü
WOLF_FANG  = (0.95, 0.93, 0.87)   # keskin fildişi köpek dişleri
WOLF_MOUTH = (0.58, 0.16, 0.18)   # dil ve ağız içi


def wolf_body_mesh(mb):
    """Kaslı, ince belli, derin göğüslü organik kurt gövdesi + kabarık omuz yelesi ve pürüzsüz koyu sırt kürkü."""
    n = 20
    # (y, z_center, rx_width, rz_top, rz_bot)
    sections = [
        (-0.34,  0.03, 0.042, 0.042, 0.040),
        (-0.30,  0.03, 0.102, 0.096, 0.088),
        (-0.22,  0.02, 0.136, 0.122, 0.112),   # güçlü kaslı arka sağrı
        (-0.12,  0.01, 0.114, 0.108, 0.084),   # ince yırtıcı bel (tuck)
        (-0.02,  0.00, 0.110, 0.114, 0.090),
        ( 0.09,  0.00, 0.138, 0.138, 0.132),   # derin göğüs kafesi
        ( 0.19,  0.02, 0.154, 0.158, 0.146),   # güçlü geniş omuz + cidago
        ( 0.28,  0.01, 0.132, 0.134, 0.124),   # ön göğüs
        ( 0.34,  0.00, 0.074, 0.076, 0.072),
        ( 0.37, -0.01, 0.030, 0.030, 0.030),
    ]
    rings = []
    for y, zc, rx, rzt, rzb in sections:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            ring.append((rx * ca, y, zc + rz * sa))
        rings.append(ring)
    loft_rings(mb, rings, WOLF_MID, 'coat', smooth=True, cap_start=True, cap_end=True)

    # Pürüzsüz koyu sırt eyeri (dorsal saddle) — keskin şerit yerine organik kürk örtüsü
    saddle_rings = []
    saddle_sec = [
        (-0.28,  0.04, 0.098, 0.096),
        (-0.18,  0.03, 0.126, 0.120),
        (-0.06,  0.02, 0.112, 0.112),
        ( 0.08,  0.02, 0.138, 0.138),
        ( 0.19,  0.04, 0.156, 0.160),
        ( 0.27,  0.03, 0.130, 0.134),
    ]
    m_arc = 11
    for y, zc, rx, rz in saddle_sec:
        ring = []
        for i in range(m_arc):
            a = math.radians(24.0 + 132.0 * i / (m_arc - 1))
            ring.append((rx * math.cos(a), y, zc + rz * math.sin(a)))
        saddle_rings.append(ring)
    sv = [p for r in saddle_rings for p in r]
    sf = []
    for r in range(len(saddle_rings) - 1):
        for j in range(m_arc - 1):
            a0 = r * m_arc + j
            sf.append((a0, a0 + m_arc, a0 + m_arc + 1, a0 + 1))
    mb.add(sv, sf, WOLF_DARK, 'coat', smooth=True)

    # Sırt ortasında yumuşak kabarık cidago yelesi (yalnız omuz-sırt tepesi)
    dorsal_pts = [(0, -0.22 + t * 0.48, 0.120 + 0.046 * math.sin(t * math.pi * 0.88) + 0.014 * t)
                  for t in [i / 8 for i in range(9)]]
    d_h = [0.016, 0.024, 0.030, 0.036, 0.044, 0.056, 0.062, 0.048, 0.022]
    d_w = [0.024, 0.032, 0.038, 0.044, 0.054, 0.068, 0.072, 0.056, 0.028]
    plume_crest(mb, dorsal_pts, d_h, d_w, WOLF_DARK, 'hair')

    # Açık krem göğüs yelesi ve karın
    mb.sphere((0, 0.24, -0.042), 0.132, (0.98, 1.15, 0.88), WOLF_LIGHT, 'coat', 16, 10)
    mb.sphere((0, 0.08, -0.058), 0.104, (0.88, 1.48, 0.56), WOLF_LIGHT, 'coat', 14, 8)
    # Ön omuz yelesi katmanı (sadece omuz-göğüs çevresinde yumuşak kürk)
    for sx in (-1, 1):
        mb.sphere((sx * 0.092, 0.21, 0.035), 0.088, (0.78, 1.25, 1.05), WOLF_SHD, 'coat', 12, 8)
        mb.cyl((sx * 0.052, 0.27, -0.02), (sx * 0.078, 0.18, -0.095), 0.042, 0.010, 7, WOLF_LIGHT, 'hair')


def wolf_neck_mesh(mb):
    """Kısa, güçlü, gür kürk yakalı kurt boynu."""
    n = 16
    sec = [
        (-0.04, -0.04, 0.128, 0.132, 0.124),
        ( 0.02,  0.02, 0.116, 0.122, 0.114),
        ( 0.07,  0.06, 0.100, 0.108, 0.098),
        ( 0.12,  0.095, 0.086, 0.092, 0.084),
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
    loft_rings(mb, rings, WOLF_MID, 'coat', smooth=True, cap_start=True, cap_end=True)

    # Boğaz ve ense kabarık kürk yakası (organik dolgun ruff)
    for ang_deg in range(-150, 151, 30):
        a = math.radians(ang_deg)
        sa, ca = math.sin(a), math.cos(a)
        col = WOLF_DARK if ca > 0.25 else (WOLF_LIGHT if ca < -0.20 else WOLF_SHD)
        p0 = (0.102 * sa, 0.050 - 0.020 * ca, 0.040 + 0.086 * ca)
        p1 = (0.138 * sa, -0.050 - 0.040 * ca, 0.012 + 0.092 * ca)
        mb.cyl(p0, p1, 0.044, 0.010, 7, col, 'hair')


def wolf_head_mesh(mb):
    """Keskin kama biçimli kurt başı: yanak yelesi, uzun burun, siyah ıslak burun ucu, dik kulaklar, kehribar gözler, üst dişler."""
    n = 16
    sec = [
        (-0.05,  0.025, 0.082, 0.074, 0.060),
        ( 0.01,  0.030, 0.098, 0.080, 0.058),
        ( 0.07,  0.022, 0.078, 0.064, 0.042),
        ( 0.13,  0.008, 0.052, 0.045, 0.024),
        ( 0.20,  0.000, 0.039, 0.035, 0.018),
        ( 0.258, -0.004, 0.028, 0.026, 0.014),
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
    loft_rings(mb, rings, WOLF_MID, 'coat', smooth=True, cap_start=True, cap_end=True)

    # Koyu alın ve burun sırtı maskesi
    mb.sphere((0, 0.035, 0.076), 0.070, (0.95, 1.35, 0.55), WOLF_DARK, 'coat', 12, 7)
    mb.cyl((0, 0.08, 0.053), (0, 0.238, 0.022), 0.029, 0.018, 10, WOLF_DARK, 'coat')

    # Siyah parlak burun ucu
    mb.sphere((0, 0.266, 0.002), 0.026, (1.12, 0.92, 0.88), WOLF_NOSE, 'hoof', 12, 8)

    # Ağız içi üst damak + keskin üst köpek dişleri
    mb.box(-0.032, 0.08, -0.018, 0.032, 0.23, 0.004, WOLF_MOUTH, 'plain')
    for sx in (-1, 1):
        mb.cyl((sx * 0.026, 0.210, -0.012), (sx * 0.024, 0.216, -0.050), 0.0078, 0.0018, 6, WOLF_FANG, 'hoof')
        mb.cyl((sx * 0.030, 0.168, -0.012), (sx * 0.028, 0.170, -0.033), 0.0065, 0.002, 5, WOLF_FANG, 'hoof')
        mb.cyl((sx * 0.032, 0.134, -0.010), (sx * 0.030, 0.136, -0.028), 0.0065, 0.002, 5, WOLF_FANG, 'hoof')

    for sx in (-1, 1):
        # Kabarık açık renk yanak yelesi
        mb.cyl((sx * 0.078, 0.018, 0.008), (sx * 0.128, -0.062, -0.018), 0.042, 0.008, 7, WOLF_LIGHT, 'hair')
        mb.cyl((sx * 0.068, 0.042, -0.006), (sx * 0.112, -0.030, -0.026), 0.034, 0.007, 6, WOLF_LIGHT, 'hair')
        # Dik sivri kulak (dış koyu + iç açık)
        mb.cyl((sx * 0.052, -0.005, 0.086), (sx * 0.078, 0.018, 0.208), 0.035, 0.006, 8, WOLF_DARK, 'coat')
        mb.cyl((sx * 0.054, 0.008, 0.096), (sx * 0.074, 0.025, 0.188), 0.021, 0.004, 6, WOLF_LIGHT, 'coat')
        # Çatık kaş sırtı + parlak kehribar göz + siyah göz bebeği
        mb.beam((sx * 0.030, 0.094, 0.068), (sx * 0.078, 0.068, 0.064), 0.015, 0.010, Vector((0, 0.4, 0.9)), WOLF_DARK, 'coat')
        mb.sphere((sx * 0.056, 0.096, 0.048), 0.020, (0.92, 1.0, 0.85), WOLF_EYE, 'gold', 10, 6)
        mb.sphere((sx * 0.062, 0.110, 0.048), 0.009, (0.55, 0.9, 1.15), (0.02, 0.02, 0.02), 'plain', 8, 5)


def wolf_jaw_mesh(mb):
    """Hareketli alt çene: ısırma ve ulumada geniş açılır."""
    mb.cyl((0, 0.0, -0.006), (0, 0.178, -0.002), 0.046, 0.022, 10, WOLF_LIGHT, 'coat')
    mb.sphere((0, 0.178, -0.002), 0.022, (1.05, 1.1, 0.72), WOLF_LIGHT, 'coat', 8, 5)
    mb.sphere((0, 0.095, 0.010), 0.024, (0.92, 2.35, 0.36), WOLF_MOUTH, 'skin', 10, 6)
    for sx in (-1, 1):
        mb.cyl((sx * 0.020, 0.146, 0.006), (sx * 0.018, 0.152, 0.038), 0.0068, 0.0016, 6, WOLF_FANG, 'hoof')
        mb.cyl((sx * 0.024, 0.105, 0.006), (sx * 0.022, 0.107, 0.025), 0.0055, 0.0018, 5, WOLF_FANG, 'hoof')


def wolf_tail_mesh(mb):
    """Doğal aşağı kavisli, gür kabarık kurt kuyruğu: koyu sırt ucu ve açık alt kürk."""
    n = 14
    sec = [
        ( 0.00,  0.00, 0.036, 0.036),
        (-0.07, -0.04, 0.056, 0.058),
        (-0.15, -0.11, 0.068, 0.072),
        (-0.24, -0.18, 0.062, 0.066),
        (-0.33, -0.23, 0.044, 0.046),
        (-0.41, -0.25, 0.022, 0.024),
        (-0.45, -0.25, 0.008, 0.008),
    ]
    rings = []
    for y, z, rx, rz in sec:
        rings.append([(rx * math.cos(2 * math.pi * i / n), y, z + rz * math.sin(2 * math.pi * i / n)) for i in range(n)])
    loft_rings(mb, rings, WOLF_MID, 'coat', smooth=True, cap_start=True, cap_end=True)
    # Koyu kuyruk ucu ve alt açık kürk
    mb.cyl((0, -0.22, -0.155), (0, -0.45, -0.252), 0.050, 0.008, 10, WOLF_DARK, 'hair')
    mb.cyl((0, -0.06, -0.058), (0, -0.27, -0.205), 0.044, 0.018, 8, WOLF_LIGHT, 'hair')


def wolf_paw_mesh(mb):
    """Yumuşak tüylü kurt patisi ve koyu pençeler."""
    mb.sphere((0, 0.018, -0.202), 0.035, (0.95, 1.35, 0.62), WOLF_LIGHT, 'coat', 10, 6)
    for sx in (-1, 0, 1):
        mb.cyl((sx * 0.016, 0.046, -0.206), (sx * 0.018, 0.066, -0.214), 0.006, 0.0018, 5, WOLF_NOSE, 'hoof')


def wolf_rig(coll, root, J):
    ensure_materials()
    body = empty('wbody', coll, (0, 0, W_BODY), root)
    J['wbody'] = body
    m = MB()
    wolf_body_mesh(m)
    m.build('wolf_body', coll, bevel=0.002, parent=body)

    neck = empty('wneck', coll, (0, 0.25, 0.05), body)
    J['wneck'] = neck
    nk = MB()
    wolf_neck_mesh(nk)
    nk.build('wolf_neck', coll, parent=neck)

    head = empty('whead', coll, (0, 0.125, 0.095), neck)
    J['whead'] = head
    hd = MB()
    wolf_head_mesh(hd)
    hd.build('wolf_head', coll, bevel=0.0015, parent=head)

    jaw = empty('wjaw', coll, (0, 0.055, -0.016), head)
    J['wjaw'] = jaw
    jw = MB()
    wolf_jaw_mesh(jw)
    jw.build('wolf_jaw', coll, parent=jaw)

    tl_e = empty('wtail', coll, (0, -0.32, 0.042), body)
    J['wtail'] = tl_e
    tl = MB()
    wolf_tail_mesh(tl)
    tl.build('wolf_tail', coll, parent=tl_e)

    # 4 bacak: ön omuz/dirsek, arka kaslı uyluk/topuk (gövdeye yumuşak oturan eklem)
    for name, (lx, ly, lz) in (('fl', (-0.092, 0.20, -0.045)), ('fr', (0.092, 0.20, -0.045)),
                               ('bl', (-0.095, -0.21, -0.035)), ('br', (0.095, -0.21, -0.035))):
        hind = name[0] == 'b'
        hp = empty('w_' + name, coll, (lx, ly, lz), body)
        u = MB()
        if hind:
            u.sphere((0, -0.012, 0.010), 0.084, (0.78, 1.18, 1.30), WOLF_MID, 'coat', 14, 9)
            u.cyl((0, -0.01, 0.01), (0, 0, -W_L1), 0.066, 0.032, 12, WOLF_MID, 'coat')
        else:
            u.sphere((0, 0.008, 0.010), 0.072, (0.82, 1.08, 1.24), WOLF_MID, 'coat', 14, 9)
            u.cyl((0, 0, 0.03), (0, 0, -W_L1), 0.056, 0.030, 12, WOLF_MID, 'coat')
        u.sphere((0, 0, -W_L1), 0.031, (1, 1.05, 1), WOLF_MID, 'coat', 9, 6)
        u.build('wup_' + name, coll, parent=hp)

        kn = empty('wk_' + name, coll, (0, 0, -W_L1), hp)
        lo = MB()
        lo.cyl((0, 0, 0), (0, 0.012, -0.195), 0.028, 0.022, 10, WOLF_LIGHT, 'coat')
        wolf_paw_mesh(lo)
        lo.build('wlo_' + name, coll, parent=kn)
        J['w_' + name] = hp
        J['wk_' + name] = kn

    return J


def mk_wolf():
    def build(coll):
        J = {}
        root = empty('root', coll)
        wolf_rig(coll, root, J)
        return root, J
    return build


# ================================================================ kurt bacak IK & hareketleri
W_L1 = 0.205
W_V2 = Vector((0.0, 0.020, -0.218))
W_L2 = W_V2.length
W_OFF2 = math.atan2(W_V2.y, -W_V2.z)
W_REACH = 0.985 * (W_L1 + W_L2)
W_BODY = 0.44
W_LEG_ROOT = {
    'fl': Vector((-0.092,  0.20, -0.045)), 'fr': Vector((0.092,  0.20, -0.045)),
    'bl': Vector((-0.095, -0.21, -0.035)), 'br': Vector((0.095, -0.21, -0.035)),
}
W_LEG_BEND = {'fl': -1, 'fr': -1, 'bl': 1, 'br': 1}
WOLF_REST = {'fl': (0.04, -0.06), 'fr': (0.04, -0.06), 'bl': (-0.28, 0.42), 'br': (-0.28, 0.42)}
PAW_Z = 0.004


def w_rest_foot(leg):
    r0, k0 = WOLF_REST[leg]
    hip = Vector((0, 0, W_BODY)) + W_LEG_ROOT[leg]
    p = hip + _rx(r0) @ Vector((0, 0, -W_L1)) + _rx(r0 + k0) @ W_V2
    return p.y, p.z


def wolf_leg_ik(P, leg, foot, body_z, pitch):
    hip = Vector((0, 0, body_z)) + _rx(pitch) @ W_LEG_ROOT[leg]
    v = _rx(-pitch) @ (Vector((W_LEG_ROOT[leg].x, foot[0], foot[1])) - hip)
    d = min(max(math.hypot(v.y, v.z), 0.08), W_L1 + W_L2 - 1e-4)
    base = math.atan2(v.y, -v.z)
    ck = (W_L1 ** 2 + W_L2 ** 2 - d * d) / (2 * W_L1 * W_L2)
    ct = (W_L1 ** 2 + d * d - W_L2 ** 2) / (2 * W_L1 * d)
    flex = math.pi - math.acos(max(-1.0, min(1.0, ck)))
    top = math.acos(max(-1.0, min(1.0, ct)))
    b = W_LEG_BEND[leg]
    P.rot('w_' + leg, x=base - b * top)
    P.rot('wk_' + leg, x=b * flex - W_OFF2)


W_WALK = {'S': 0.28, 'duty': 0.60, 'lift': 0.075, 'n': 12, 'fps': 16,
          'offs': {'bl': 0.0, 'fl': 0.25, 'br': 0.5, 'fr': 0.75}}
W_RUN  = {'S': 0.42, 'duty': 0.34, 'lift': 0.145, 'n': 10, 'fps': 20,
          'offs': {'bl': 0.0, 'br': 0.08, 'fl': 0.44, 'fr': 0.52}}


def wolf_gait(P, t, G, body_z, pitch):
    feet = {}
    for leg, off in G['offs'].items():
        y0, _ = w_rest_foot(leg)
        dy, lift = hoof_path(t + off, G)
        feet[leg] = (y0 + dy, PAW_Z + lift, stance(t + off, G))
    for _ in range(4):
        worst = 0.0
        for leg, (fy, fz, st) in feet.items():
            if not st:
                continue
            hip = Vector((0, 0, body_z)) + _rx(pitch) @ W_LEG_ROOT[leg]
            dd = math.hypot(fy - hip.y, fz - hip.z)
            worst = max(worst, dd - W_REACH)
        if worst <= 0:
            break
        body_z -= worst * 1.1
    P.loc('wbody', z=body_z)
    P.rot('wbody', x=pitch)
    for leg, (fy, fz, _) in feet.items():
        wolf_leg_ik(P, leg, (fy, fz), body_z, pitch)
    return body_z


def wolf_stand(P):
    for leg, (r0, k0) in WOLF_REST.items():
        P.rot('w_' + leg, x=r0)
        P.rot('wk_' + leg, x=k0)


def w_idle(P, f, n):
    """Tetikte kurt beklemesi: nefes alma, kulak/baş taraması, doğal kuyruk salınımı."""
    ph = 2 * math.pi * f / n
    wolf_stand(P)
    P.loc('wbody', z=W_BODY - 0.012 + 0.008 * math.sin(ph))
    P.rot('wbody', x=-0.03 + 0.02 * math.sin(ph))
    P.rot('wneck', x=-0.10 + 0.05 * math.sin(ph), z=0.06 * math.sin(ph * 0.5))
    P.rot('whead', x=0.06 - 0.04 * math.sin(ph), z=0.14 * math.sin(ph * 0.5))
    P.rot('wjaw', x=-0.07 - 0.04 * (0.5 + 0.5 * math.sin(ph)))
    P.rot('wtail', x=0.06 * math.sin(ph), z=0.22 * math.sin(ph))


def w_howl(P, f, n):
    """Kuzey kurdu uluması (idle2): arka çöker, baş göğe kalkar, çene geniş açılır."""
    t = f / n
    up = ease_seq([(0.0, 0.0), (0.22, 1.0), (0.68, 1.0), (1.0, 0.0)], t)
    vib = math.sin(t * math.pi * 8) * 0.03 * up
    wolf_stand(P)
    P.loc('wbody', z=W_BODY - 0.03 * up)
    P.rot('wbody', x=0.20 * up)
    P.rot('w_bl', x=-0.42 * up - 0.28)
    P.rot('wk_bl', x=0.42 + 0.52 * up)
    P.rot('w_br', x=-0.42 * up - 0.28)
    P.rot('wk_br', x=0.42 + 0.52 * up)
    P.rot('wneck', x=0.58 * up + vib)
    P.rot('whead', x=0.46 * up - vib)
    P.rot('wjaw', x=-0.05 - 0.48 * up)
    P.rot('wtail', x=-0.10 * up, z=0.12 * math.sin(t * math.pi * 2))


def w_walk(P, f, n):
    """Avcı tırıs / devriye yürüyüşü: baş alçak, adımlar kaymasız IK."""
    t = f / n
    ph = 2 * math.pi * t
    wolf_gait(P, t, W_WALK, W_BODY - 0.014 + 0.008 * math.cos(ph * 2), 0.025 * math.cos(ph * 2))
    P.rot('wneck', x=-0.26 + 0.06 * math.sin(ph * 2))
    P.rot('whead', x=0.20 - 0.05 * math.sin(ph * 2))
    P.rot('wjaw', x=-0.08)
    P.rot('wtail', x=0.12 + 0.05 * math.sin(ph * 2), z=0.18 * math.sin(ph))


def w_run(P, f, n):
    """Hızlı sıçrayan kurt koşusu: omurga yaylanır, bacak çiftleri sıçrar, kuyruk yatay savrulur."""
    t = f / n
    ph = 2 * math.pi * t
    pitch = 0.16 * math.sin(ph - 0.55)
    wolf_gait(P, t, W_RUN, W_BODY + 0.032 * math.sin(ph * 2 - 1.1), pitch)
    P.rot('wneck', x=-0.34 - pitch * 1.15)
    P.rot('whead', x=0.26 + pitch * 0.95)
    P.rot('wjaw', x=-0.18 - 0.08 * max(0.0, math.sin(ph)))
    P.rot('wtail', x=0.42 + 0.16 * math.sin(ph - 0.9), z=0.10 * math.sin(ph))


def w_attack(P, f, n):
    """10 karelik vahşi kurt atılımı & ısırma (VURUŞ 5): çömelir -> öne sıçrar -> çene sonuna kadar açılıp ısırır -> geri iner."""
    t = f / (n - 1)
    coil  = ease_seq([(0.0, 0.0), (0.22, 1.0), (0.36, 0.0), (1.0, 0.0)], t)
    lunge = ease_seq([(0.22, 0.0), (0.48, 1.0), (0.62, 0.85), (0.88, 0.0), (1.0, 0.0)], t)
    bite  = ease_seq([(0.25, 0.0), (0.44, 1.0), (0.56, 0.10), (0.72, 0.0), (1.0, 0.0)], t)
    wolf_stand(P)
    P.loc('wbody', y=-0.10 * coil + 0.22 * lunge, z=W_BODY - 0.08 * coil + 0.10 * lunge)
    P.rot('wbody', x=-0.24 * coil + 0.34 * lunge)
    for leg in ('fl', 'fr'):
        P.rot('w_' + leg, x=0.04 - 0.35 * coil + 0.95 * lunge)
        P.rot('wk_' + leg, x=-0.06 - 0.55 * coil - 0.45 * lunge)
    for leg in ('bl', 'br'):
        P.rot('w_' + leg, x=-0.28 + 0.45 * coil - 0.72 * lunge)
        P.rot('wk_' + leg, x=0.42 + 0.65 * coil - 0.15 * lunge)
    P.rot('wneck', x=0.25 * coil - 0.42 * lunge)
    P.rot('whead', x=-0.10 * coil + 0.26 * lunge)
    P.rot('wjaw', x=-0.08 - 0.72 * bite)
    P.rot('wtail', x=0.52 * lunge - 0.05 * coil, z=0.12 * math.sin(t * math.pi * 2))


def w_hurt(P, f, n):
    k = [0.35, 1.0, 0.65, 0.20][min(f, 3)]
    wolf_stand(P)
    P.loc('wbody', y=-0.06 * k, z=W_BODY - 0.03 * k)
    P.rot('wbody', x=0.16 * k)
    P.rot('wneck', x=0.38 * k, z=0.20 * k)
    P.rot('whead', x=0.28 * k, z=0.24 * k)
    P.rot('wjaw', x=-0.42 * k)
    P.rot('wtail', x=-0.40 * k)


def w_death(P, f, n):
    """10 karelik ölüm: sendeler -> bacaklar bükülür -> yan yatar, çene ve kuyruk yere iner."""
    t = f / (n - 1)
    stag = ease_seq([(0.0, 0.0), (0.18, 1.0), (0.38, 0.2), (1.0, 0.0)], t)
    roll = ease_seq([(0.22, 0.0), (0.85, 1.0), (0.93, 1.05), (1.0, 1.0)], t)
    wolf_stand(P)
    P.loc('wbody', z=lerp(W_BODY, 0.13, roll))
    P.rot('wbody', x=0.18 * stag - 0.10 * roll, y=1.42 * roll)
    for leg in ('fl', 'fr'):
        P.rot('w_' + leg, x=0.04 + 0.45 * roll)
        P.rot('wk_' + leg, x=-0.06 - 0.75 * roll)
    for leg in ('bl', 'br'):
        P.rot('w_' + leg, x=-0.28 + 0.35 * roll)
        P.rot('wk_' + leg, x=0.42 + 0.45 * roll)
    P.rot('wneck', x=0.35 * stag - 0.30 * roll)
    P.rot('whead', x=0.25 * stag - 0.18 * roll)
    P.rot('wjaw', x=-0.24 * roll)
    P.rot('wtail', x=-0.25 * roll)


WOLF_ANIMS = {
    'idle':   (w_idle,   8,  True,  6,  None),
    'idle2':  (w_howl,   10, True,  8,  None),
    'walk':   (w_walk,   W_WALK['n'], True, W_WALK['fps'], None),
    'run':    (w_run,    W_RUN['n'],  True, W_RUN['fps'],  None),
    'attack': (w_attack, 10, True,  14, 5),
    'hurt':   (w_hurt,   4,  False, 16, None),
    'death':  (w_death,  10, False, 12, None),
}

WOLF_SPEED = {g: round(G['S'] / (G['duty'] * G['n'] / G['fps']), 3) for g, G in (('walk', W_WALK), ('run', W_RUN))}
