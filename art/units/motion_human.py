# İnsan hareketleri: bekleme, yürüyüş, koşu, saldırı, acı, sersemleme, ölüm, özel güçler
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, empty, TEAM, render_view ... build_assets.py içinden gelir)

# ================================================================ 3) HAREKET: insan
# Silah tarzı: 'sword' (kılıç+kalkan), 'bow', 'pick', 'ladle'
def arms_carry(P, st, swing, pre=''):
    """Yürürken kolların taşıma duruşu; swing: −1..1 kol salınımı."""
    if st == 'sword':
        P.rot(pre + 'shR', x=0.28 + 0.2 * swing, y=-0.22)
        P.rot(pre + 'elR', x=0.55 + 0.12 * max(0, swing))
        P.rot(pre + 'wrR', x=-1.25 - 0.1 * swing)
        P.rot(pre + 'shL', x=0.45 - 0.07 * swing, y=0.1)
        P.rot(pre + 'elL', x=1.1)
    elif st == 'bow':
        P.rot(pre + 'shL', x=0.25 - 0.2 * swing)
        P.rot(pre + 'elL', x=0.35 + 0.1 * max(0, -swing))
        P.rot(pre + 'wrL', x=0.95)
        P.rot(pre + 'shR', x=0.38 * swing)
        P.rot(pre + 'elR', x=0.3 + 0.25 * max(0, swing))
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
    """Bekleme: ayaklar yere basılı, ağırlık yavaşça bir bacaktan diğerine geçer, nefesle göğüs ve omuzlar kalkar."""
    ph = 2 * math.pi * f / n
    w = math.sin(ph)                       # ağırlık: >0 sağ bacak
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

def h_idle2(P, f, n, st):
    # Etrafı kollar: başını bir yana sonra öbür yana çevirir, ağırlığını ayak değiştirir, silahını yeniden kavrar
    t = f / n
    ph = 2 * math.pi * t
    look = ease_seq([(0, 0), (0.18, 0.9), (0.42, 0.9), (0.58, -0.75), (0.84, -0.75), (1, 0)], t)
    shift = math.sin(ph)
    h_idle(P, 0, 8, st)
    P.rot('head', z=0.6 * look, x=0.06 * abs(look))
    P.rot('spine', z=0.18 * look, x=-0.02)
    P.loc('pelvis', x=0.025 * shift, z=HZ - 0.01)
    P.rot('hipL', y=0.07 + 0.05 * shift)
    P.rot('hipR', y=-0.07 + 0.05 * shift, x=0.04)
    P.rot('knL', x=-0.04 - 0.14 * max(0.0, -shift))
    P.rot('knR', x=-0.08 - 0.14 * max(0.0, shift))
    grip = math.sin(ph * 2)
    if st == 'sword':
        P.add('wrR', x=0.3 * grip)
        P.add('shL', x=0.1 * max(0.0, grip))
    elif st == 'bow':
        P.add('wrL', x=0.15 * grip)
        P.add('shR', x=0.2 * max(0.0, grip))

# ---------------------------------------------------------------- yürüyüş mekaniği (ters kinematik)
# Her ayak döngüde iki evreden geçer:
#   basış (p < duty): ayak yerde sabit; gövde ilerlerken ayak gövdeye göre sabit hızla geriye kayar → kaymaz.
#     topuk vuruşu (topuk üzerinde döner) → düz taban → parmak itişi (topuk kalkar, parmak üzerinde döner)
#   salınım: parmak itişinden topuk vuruşuna Hermite eğrisiyle; ayak yerden kalkar, sonunda hafif geri çekilir.
# Kalça yüksekliği basan bacağın erişiminden hesaplanır (ters sarkaç): çift basışta alçalır, orta basışta yükselir.
from mathutils import Euler
HEEL, TOE = 0.055, 0.11
WALK = {'S': 0.44, 'duty': 0.6, 'lift': 0.06, 'strike': 0.25, 'push': -0.65, 'load': 0.1, 'roll': 0.15, 'n': 16, 'fps': 34}
RUN = {'S': 0.34, 'duty': 0.36, 'lift': 0.16, 'strike': 0.08, 'push': -0.9, 'load': 0.06, 'roll': 0.12, 'n': 12, 'fps': 30}

def gait_speed(G):
    """Animasyon normal hızda oynarken gövdenin ilerleme hızı (m/sn) — istemci adım hızını buna göre ayarlar."""
    return G['S'] / G['duty'] * G['fps'] / G['n']

def foot_ankle(yg, pitch, pivot):
    """Ayağın zemin noktası (bilek altı) yg, eğimi ve dönme noktasından ayak bileği konumu (ileri, yukarı)."""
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
    """Döngüdeki p (0 = topuk vuruşu) için ayak bileği hedefi (y, z), ayak eğimi ve basıyor mu."""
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

HIP_X = 0.075   # kalça ekleminin yana uzaklığı (rig.py ile aynı)

def leg_ik(P, side, dy, dz, pitch, pre='', dx=0.0):
    """İki kemikli ters kinematik, kalça ekleminin kendi çerçevesinde: ayak bileği (dx yana, dy ileri, dz yukarı) hedefine.
    Yanal sapma bacak düzlemini kalçada yana yatırarak karşılanır; ayak tabanı 'pitch' eğiminde ve yere paralel kalır."""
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
    """Ayak hedefleri model çerçevesinde verilir; leğenin dönüşü/eğimi/kayması hesaba katılarak kalça çerçevesine çevrilir.
    Böylece leğen sallansa da ayak yerde aynı noktada kalır. feet: {'L': (y, z, eğim), 'R': ...}"""
    Rinv = Euler(pelvis_rot, 'XYZ').to_matrix().inverted()
    O = Vector(pelvis_pos)
    for side, sx in (('L', -1), ('R', 1)):
        y, z, pitch = feet[side]
        loc = Rinv @ (Vector((sx * HIP_X, y, z)) - O) - Vector((sx * HIP_X, 0, 0))
        leg_ik(P, side, loc.y, loc.z, pitch, pre, dx=loc.x)

def gait(P, t, G, st, lean, arm_amp=1.0, run=False):
    """Sol bacak t, sağ bacak t+0.5 fazında; kalça yüksekliği, leğen dönüşü/eğimi, gövde karşı dönüşü, kol salınımı."""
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
    fwd = (L[0] - R[0]) / G['S']          # >0: sol ayak önde
    lift = R[1] - L[1]                     # >0: sağ ayak havada (sol basıyor)
    px = -max(-0.014, min(0.014, 0.22 * lift))
    rot = (0.0, max(-0.05, min(0.05, 0.55 * lift)), -0.085 * fwd)
    P.loc('pelvis', x=px, z=zp)
    P.rot('pelvis', x=rot[0], y=rot[1], z=rot[2])
    P.rot('spine', x=lean, z=0.15 * fwd, y=-max(-0.04, min(0.04, 0.45 * lift)))
    P.rot('head', z=-0.06 * fwd, x=-lean * 0.6)
    plant_legs(P, {'L': (L[0], L[1], L[2]), 'R': (R[0], R[1], R[2])}, (px, 0.0, zp), rot)
    arms_carry(P, st, fwd * arm_amp)

def h_walk(P, f, n, st):
    gait(P, f / n, WALK, st, lean=-0.07)

def h_run(P, f, n, st):
    gait(P, f / n, RUN, st, lean=-0.26, arm_amp=1.5, run=True)
    P.add('elR', x=0.55)
    P.add('elL', x=0.45 if st != 'sword' else 0.0)

def h_attack(P, f, n, st):
    if st == 'bow':
        return h_shoot(P, f, n)
    if st in ('pick', 'ladle'):
        return h_work(P, f, n, st)
    # 10 kare: hazır → gerilme (gövde geri burulur, ağırlık arkada) → tepe → hızlı iniş → VURUŞ(5) → takip (aşma)
    #          → geri sekme → toparlanma. Kalça vuruşu önden başlatır, ön ayak adım atar.
    shR = [0.5, 1.2, 2.3, 2.8, 2.2, 0.75, 0.25, 0.42, 0.5, 0.5]
    elR = [0.5, 0.8, 1.2, 1.35, 0.7, 0.05, 0.1, 0.3, 0.45, 0.5]
    wrR = [-0.9, -0.6, -0.2, 0.05, -0.5, -1.4, -1.65, -1.3, -1.0, -0.9]
    spx = [0.0, 0.04, 0.12, 0.16, -0.05, -0.28, -0.34, -0.22, -0.08, 0.0]
    spz = [0.0, -0.2, -0.42, -0.48, -0.1, 0.32, 0.4, 0.26, 0.08, 0.0]
    pez = [0.0, -0.08, -0.16, -0.18, 0.0, 0.16, 0.2, 0.12, 0.04, 0.0]
    py = [0.0, -0.01, -0.03, -0.035, 0.0, 0.05, 0.06, 0.045, 0.02, 0.0]
    dip = [0.015, 0.02, 0.03, 0.035, 0.03, 0.055, 0.06, 0.045, 0.025, 0.015]
    fly = [0.06, 0.06, 0.04, 0.04, 0.12, 0.2, 0.2, 0.2, 0.14, 0.06]
    flz = [0.0, 0.0, 0.0, 0.02, 0.05, 0.0, 0.0, 0.0, 0.02, 0.0]
    shL = [0.55, 0.65, 0.75, 0.75, 0.6, 0.42, 0.4, 0.45, 0.52, 0.55]
    k = lambda q: keys(q, f)
    zp = HZ - k(dip)
    rot = (0.0, 0.0, k(pez))
    P.loc('pelvis', y=k(py), z=zp)
    P.rot('pelvis', z=rot[2])
    plant_legs(P, {'L': (k(fly), ANK_H + k(flz), 0.0), 'R': (-0.08, ANK_H, 0.0)}, (0.0, k(py), zp), rot)
    P.rot('shR', x=k(shR), y=-0.15)
    P.rot('elR', x=k(elR))
    P.rot('wrR', x=k(wrR))
    P.rot('spine', x=k(spx), z=k(spz) - k(pez))
    P.rot('shL', x=k(shL), y=0.12)
    P.rot('elL', x=1.05)
    P.rot('head', x=-0.12 * (f in (5, 6)), z=-0.45 * k(spz))

def h_shoot(P, f, n):
    # 10 kare: ok tak → ger → nişan → BIRAK(7) → takip
    elR = [0.3, 0.7, 1.2, 1.8, 2.3, 2.6, 2.65, 0.5, 0.35, 0.3]
    shRy = [0.0, 0.1, 0.25, 0.42, 0.55, 0.6, 0.6, 0.35, 0.1, 0.0]
    P.vars['draw'] = keys([0.0, 0.08, 0.25, 0.5, 0.75, 0.93, 1.0, 0.0, 0.0, 0.0], f)
    P.rot('shL', x=1.45, y=-0.12)
    P.rot('elL', x=0.05)
    P.rot('shR', x=1.42, y=keys(shRy, f))
    P.rot('elR', x=keys(elR, f))
    tw = [0.0, 0.08, 0.16, 0.22, 0.26, 0.28, 0.28, 0.12, 0.05, 0.0]
    P.rot('spine', z=keys(tw, f), x=0.04)
    P.rot('head', z=-keys(tw, f))
    P.rot('hipL', x=0.25, y=0.05)
    P.rot('knL', x=-0.15)
    P.rot('hipR', x=-0.2, y=-0.08)
    P.loc('pelvis', z=HZ - 0.02)

def h_work(P, f, n, st):
    if st == 'pick':
        P.rot('shR', x=keys([0.3, 1.9, 2.9, 2.9, 0.8, 0.2, 0.25, 0.3], f))
        P.rot('elR', x=keys([0.4, 0.6, 0.8, 0.5, 0.05, 0.1, 0.3, 0.4], f))
        P.rot('shL', x=keys([0.3, 1.6, 2.6, 2.6, 0.9, 0.3, 0.3, 0.3], f))
        P.rot('elL', x=0.4)
        P.rot('spine', x=keys([0.0, 0.08, 0.15, 0.0, -0.4, -0.3, -0.1, 0.0], f))
        P.rot('hipL', x=0.3)
        P.rot('knL', x=-0.35)
        P.rot('hipR', x=-0.3)
        P.loc('pelvis', z=HZ - 0.02 - 0.04 * (f in (4, 5)))
    else:
        ph = 2 * math.pi * f / n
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

def h_death(P, f, n, st):
    # 12 kare: darbe (geri savrulur) → dizleri çöker → sırt üstü düşer → yere oturur
    t = f / (n - 1)
    hit = ease_seq([(0, 0), (0.12, 1), (0.3, 0.3), (1, 0)], t)
    kneel = ease_seq([(0.1, 0), (0.4, 1), (0.62, 0.6), (1, 0.15)], t)
    fall = ease_seq([(0.35, 0), (0.85, 1.0), (0.93, 1.05), (1, 1.0)], t)
    P.vars['drop'] = ease_seq([(0.18, 0.0), (0.6, 1.0)], t)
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

def h_stun(P, f, n, st):
    # Bayılma: dizler bükülür, baş düşer, gövde sendeleyerek döner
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

def h_whirl(P, f, n, st):
    # Kılıç Fırtınası: geniş duruşta tam tur dönüş, kılıç yana açık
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

def h_volley(P, f, n, st):
    # Ok Yağmuru: gövde geriye yaslanır, yay gökyüzüne, BIRAK(6)
    P.rot('shL', x=2.25, y=-0.1)
    P.rot('elL', x=0.05)
    P.rot('shR', x=2.2, y=keys([0.0, 0.15, 0.35, 0.5, 0.6, 0.6, 0.25, 0.1, 0.05, 0.0], f))
    P.rot('elR', x=keys([0.4, 0.9, 1.6, 2.3, 2.6, 2.65, 0.4, 0.3, 0.3, 0.3], f))
    P.vars['draw'] = keys([0.0, 0.15, 0.4, 0.7, 0.92, 1.0, 0.0, 0.0, 0.0, 0.0], f)
    P.rot('spine', x=keys([0.0, 0.08, 0.16, 0.22, 0.25, 0.25, 0.15, 0.08, 0.03, 0.0], f), z=0.2)
    P.rot('head', x=0.35, z=-0.2)
    P.rot('hipL', x=0.3)
    P.rot('knL', x=-0.3)
    P.rot('hipR', x=-0.25)
    P.loc('pelvis', z=HZ - 0.03)

