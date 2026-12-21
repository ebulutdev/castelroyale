from mathutils import Vector, Matrix, Quaternion
# At + binici hareketleri: bekleme, otlama, yürüyüş, dörtnal, saldırı, hücum, ölüm
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, empty, TEAM, render_view ... build_assets.py içinden gelir)

# ================================================================ 3b) HAREKET: at + binici
def leg_cycle(phase, duty, amp, flex):
    """Bir bacağın adım döngüsü: yerde (öne→arkaya süpürür) ve havada (katlanıp öne gelir)."""
    phase %= 1.0
    if phase < duty:
        u = phase / duty
        return amp * (1 - 2 * u), 0.0
    u = (phase - duty) / (1 - duty)
    return amp * (-1 + 2 * smooth(u)), flex * math.sin(math.pi * u)

HORSE_REST = {'fl': (0.0, 0.0), 'fr': (0.0, 0.0), 'bl': (-0.22, 0.32), 'br': (-0.22, 0.32)}

def horse_legs(P, t, offs, duty, amp, ff, hf):
    for leg, off in offs.items():
        hip, kn = leg_cycle(t + off, duty, amp, ff if leg[0] == 'f' else hf)
        r0, k0 = HORSE_REST[leg]
        P.rot('h_' + leg, x=r0 + hip)
        P.rot('hk_' + leg, x=k0 + kn)

# ---------------------------------------------------------------- at bacak IK (toynak basış evresinde yere çivili)
H_L1 = 0.24                                   # kalça/omuz → diz (hk_)
H_V2 = Vector((0.0, 0.016, -0.2575))          # diz → toynak tabanı (alt bacak çerçevesi)
H_L2 = H_V2.length
H_OFF2 = math.atan2(H_V2.y, -H_V2.z)          # alt kemiğin düz aşağıdan sapması
H_REACH = 0.985 * (H_L1 + H_L2)               # tam gerilmeden biraz kısa: diz kilitlenip titremesin
H_BODY = 0.58                                 # gövde yüksekliği (dinlenme)
LEG_ROOT = {'fl': Vector((-0.1, 0.24, -0.08)), 'fr': Vector((0.1, 0.24, -0.08)),
            'bl': Vector((-0.1, -0.27, -0.08)), 'br': Vector((0.1, -0.27, -0.08))}
LEG_BEND = {'fl': -1, 'fr': -1, 'bl': 1, 'br': 1}   # ön diz (karpus) geriye, arka topuk (hock) öne katlanır
HOOF_Z = 0.004

def _rx(a):
    return Matrix.Rotation(a, 3, 'X')

def rest_foot(leg):
    """Dinlenme pozunda toynak tabanının kök çerçevesindeki (y, z) konumu."""
    r0, k0 = HORSE_REST[leg]
    hip = Vector((0, 0, H_BODY)) + LEG_ROOT[leg]
    p = hip + _rx(r0) @ Vector((0, 0, -H_L1)) + _rx(r0 + k0) @ H_V2
    return p.y, p.z

def horse_leg_ik(P, leg, foot, body_z, pitch):
    """İki kemikli analitik IK: toynak tabanı foot=(y, z) (kök çerçevesi) noktasına gelir."""
    hip = Vector((0, 0, body_z)) + _rx(pitch) @ LEG_ROOT[leg]
    v = _rx(-pitch) @ (Vector((LEG_ROOT[leg].x, foot[0], foot[1])) - hip)
    d = min(max(math.hypot(v.y, v.z), 0.1), H_L1 + H_L2 - 1e-4)
    base = math.atan2(v.y, -v.z)
    ck = (H_L1 ** 2 + H_L2 ** 2 - d * d) / (2 * H_L1 * H_L2)
    ct = (H_L1 ** 2 + d * d - H_L2 ** 2) / (2 * H_L1 * d)
    flex = math.pi - math.acos(max(-1.0, min(1.0, ck)))
    top = math.acos(max(-1.0, min(1.0, ct)))
    b = LEG_BEND[leg]
    P.rot('h_' + leg, x=base - b * top)
    P.rot('hk_' + leg, x=b * flex - H_OFF2)

def hoof_path(p, G):
    """Döngü fazı p için toynağın dinlenme noktasına göre (dy, kalkış). Basışta doğrusal geri akış (gövde hızıyla eşit)."""
    S, duty = G['S'], G['duty']
    p %= 1.0
    if p < duty:
        return S * (0.5 - p / duty), 0.0
    u = (p - duty) / (1.0 - duty)
    return -S * 0.5 + S * smooth(u), G['lift'] * math.sin(math.pi * u) ** 0.8

def stance(p, G):
    return (p % 1.0) < G['duty']

# Yürüyüş: 4 vuruş (16 kare ipeksi yürüyüş). Dörtnal: 12 kare akıcı dörtnal (arka çift → ön çift → havada evre).
# S = basış evresinde toynağın gövdeye göre süpürdüğü yol; hız = S / (duty · n / fps) → ayak kayması yok.
H_WALK = {'S': 0.2955, 'duty': 0.62, 'lift': 0.082, 'n': 16, 'fps': 16,
          'offs': {'bl': 0.0, 'fl': 0.25, 'br': 0.5, 'fr': 0.75}}
H_RUN = {'S': 0.41, 'duty': 0.34, 'lift': 0.165, 'n': 12, 'fps': 22,
         'offs': {'bl': 0.0, 'br': 0.1, 'fl': 0.4, 'fr': 0.5}}

def horse_gait(P, t, G, body_z, pitch):
    """Toynakları yerleştirir; basan bacaklar gövdeyi taşıyamayacak kadar gerilirse gövde alçalır. Gövde z'sini döndürür."""
    feet = {}
    for leg, off in G['offs'].items():
        y0, z0 = rest_foot(leg)
        dy, lift = hoof_path(t + off, G)
        feet[leg] = (y0 + dy, HOOF_Z + lift, stance(t + off, G))
    for _ in range(4):
        worst = 0.0
        for leg, (fy, fz, st) in feet.items():
            if not st:
                continue
            hip = Vector((0, 0, body_z)) + _rx(pitch) @ LEG_ROOT[leg]
            dd = math.hypot(fy - hip.y, fz - hip.z)
            worst = max(worst, dd - H_REACH)
        if worst <= 0:
            break
        body_z -= worst * 1.1
    P.loc('hbody', z=body_z)
    P.rot('hbody', x=pitch)
    for leg, (fy, fz, _) in feet.items():
        horse_leg_ik(P, leg, (fy, fz), body_z, pitch)
    return body_z

def secondary(P, ph, amp, pre='r_'):
    """İkincil hareket: kuyruk, yele/boyun ve binici pelerini gövdenin ardından gecikmeyle savrulur (follow-through)."""
    lag1 = math.sin(ph - 0.85)
    lag2 = math.sin(2 * ph - 1.35)
    P.rot('htail', x=0.2 + 0.25 * amp * (0.5 + 0.5 * lag2), z=0.16 * amp * lag1)
    if pre + 'cape' in P.J:
        P.rot(pre + 'cape', x=-(0.12 * amp + 0.16 * amp * (0.5 + 0.5 * lag2)), z=0.06 * amp * lag1)   # eksi: geriye savrulur

def horse_stand(P):
    for leg, (r0, k0) in HORSE_REST.items():
        P.rot('h_' + leg, x=r0)
        P.rot('hk_' + leg, x=k0)

def rider_seat(P, lean=-0.05, sword_x=0.5):
    """Binicinin eyerdeki temel duruşu."""
    P.rot('r_hipL', x=0.75, y=0.5)
    P.rot('r_hipR', x=0.75, y=-0.5)
    P.rot('r_knL', x=-1.15)
    P.rot('r_knR', x=-1.15)
    P.rot('r_spine', x=lean)
    P.rot('r_shR', x=sword_x, y=-0.2)
    P.rot('r_elR', x=0.6)
    P.rot('r_wrR', x=-1.1)
    P.rot('r_shL', x=0.5, y=0.1)
    P.rot('r_elL', x=1.1)

def k_idle(P, f, n):
    ph = 2 * math.pi * f / n
    horse_stand(P)
    P.rot('h_br', x=-0.12)
    P.rot('hk_br', x=0.55)  # bir arka ayağını dinlendirir
    P.loc('hbody', z=0.575 + 0.004 * math.sin(ph))
    P.rot('hneck', x=0.05 * math.sin(ph))
    P.rot('hhead', x=-0.08 + 0.06 * math.sin(ph + 1), z=0.1 * math.sin(ph * 0.5))
    P.rot('htail', z=0.3 * math.sin(ph), x=0.05)
    rider_seat(P, lean=-0.02 + 0.02 * math.sin(ph))
    P.rot('r_head', z=0.2 * math.sin(ph * 0.5))

def k_graze(P, f, n):
    # Otlama: boyun yere iner, baş ısırır gibi oynar, kuyruk sallanır; binici gevşer
    ph = 2 * math.pi * f / n
    horse_stand(P)
    P.rot('h_fl', x=0.12)
    P.rot('h_fr', x=-0.06)
    P.rot('hbody', x=-0.05)
    P.loc('hbody', z=0.57)
    P.rot('hneck', x=-1.35 + 0.04 * math.sin(ph * 2))
    P.rot('hhead', x=-0.35 + 0.1 * max(0, math.sin(ph * 2)), z=0.08 * math.sin(ph))
    P.rot('htail', z=0.45 * math.sin(ph), x=0.08)
    rider_seat(P, lean=0.12, sword_x=0.15)
    P.rot('r_elR', x=0.3)
    P.rot('r_head', x=-0.2, z=0.25 * math.sin(ph * 0.5))

def k_walk(P, f, n):
    # 4 vuruşlu yürüyüş, IK ile toynaklar basışta sabit; baş-boyun her adımda başını sallar (denge)
    t = f / n
    ph = 2 * math.pi * t
    bz = horse_gait(P, t, H_WALK, H_BODY + 0.006 * math.cos(ph * 2), 0.015 * math.cos(ph * 2))
    P.rot('hneck', x=0.09 * math.sin(ph * 2 - 0.5))
    P.rot('hhead', x=-0.05 - 0.06 * math.sin(ph * 2 - 0.9))
    secondary(P, ph, 0.5)
    rider_seat(P)
    # Binici atın adım ritmini kalçasıyla emer: gövde hafif yalpalar, baş sabit kalır, kılıç bileği salınır
    P.rot('r_spine', x=-0.04 + 0.03 * math.sin(ph * 2 - 0.6), z=-0.04 * math.sin(ph))
    P.rot('r_pelvis', z=0.03 * math.sin(ph), y=0.025 * math.sin(ph - 0.4))
    P.rot('r_head', x=-0.02 * math.sin(ph * 2 - 0.6), z=0.03 * math.sin(ph))
    P.rot('r_wrR', x=-1.1 + 0.10 * math.sin(ph * 2 - 1.2))

def k_run(P, f, n):
    # Dörtnal: arka çift itiş → ön çift → havada evre; gövde yunuslar, binici üzengide öne eğilip hücuma kalkar
    t = f / n
    ph = 2 * math.pi * t
    pitch = 0.115 * math.sin(ph - 0.6)
    bz = horse_gait(P, t, H_RUN, H_BODY + 0.036 * math.sin(ph * 2 - 1.2), pitch)
    P.rot('hneck', x=-0.38 - pitch * 1.7)
    P.rot('hhead', x=0.14 + pitch * 1.1)
    secondary(P, ph, 1.55)
    # Binici atın yunuslamasını gecikmeli emer (gövde %60 takip eder), baş ufka sabit, kılıç bileği ritimle salınır
    pitch_lag = 0.115 * math.sin(ph - 1.1)
    rider_seat(P, lean=-0.36 - 0.6 * pitch_lag, sword_x=1.08 + 0.12 * math.sin(ph * 2 - 0.9))
    P.rot('r_head', x=0.20 + 0.8 * pitch_lag)
    P.rot('r_wrR', x=-1.1 + 0.16 * math.sin(ph * 2 - 1.5))
    P.loc('r_pelvis', z=0.036 - 0.5 * (bz - H_BODY - 0.036 * math.sin(ph * 2 - 1.2)) + 0.024 * math.sin(ph * 2 - 2.0), rel=True)
    P.rot('r_elR', x=0.18)
    P.add('r_shL', x=0.12, y=0.14)

def k_attack(P, f, n):
    # 10 kare: hazırlık (kılıç geride, gövde bükülür) → vuruş 5 (at ön toynağıyla eşzamanlı yere vurur) → takip → toparlanma
    horse_stand(P)
    paw = keys([0, 0.15, 0.4, 0.55, 0.35, 0.0, 0.0, 0.0, 0.0, 0.0], f)
    P.rot('h_fr', x=paw * 0.8)
    P.rot('hk_fr', x=-paw * 2.0)
    P.rot('hbody', x=paw * 0.12)
    P.rot('hneck', x=0.1 * paw - 0.1)
    P.rot('htail', z=0.2)
    rider_seat(P)
    shR = [0.5, 1.2, 2.3, 2.95, 2.7, 1.0, 0.25, 0.2, 0.35, 0.45]
    elR = [0.5, 0.8, 1.1, 1.3, 0.9, 0.05, 0.1, 0.3, 0.45, 0.5]
    wrR = [-0.9, -0.6, -0.2, 0.1, -0.2, -1.5, -1.75, -1.5, -1.15, -0.95]
    spz = [0.0, -0.18, -0.38, -0.48, -0.2, 0.35, 0.42, 0.25, 0.08, 0.0]
    spx = [0.0, 0.04, 0.1, 0.14, 0.02, -0.28, -0.34, -0.2, -0.07, 0.0]
    P.rot('r_shR', x=keys(shR, f), y=-0.25)
    P.rot('r_elR', x=keys(elR, f))
    P.rot('r_wrR', x=keys(wrR, f))
    P.rot('r_spine', x=keys(spx, f), z=keys(spz, f))
    if 'r_cape' in P.J:
        P.rot('r_cape', x=-0.15 - 0.25 * keys([0, 0, 0.1, 0.2, 0.2, 0.6, 0.8, 0.5, 0.25, 0.1], f))

def k_hurt(P, f, n):
    k = [0.3, 1.0, 0.7, 0.25][min(f, 3)]
    horse_stand(P)
    P.rot('hbody', x=0.08 * k)
    P.rot('hneck', x=0.35 * k)
    P.rot('hhead', x=0.3 * k, z=0.2 * k)
    rider_seat(P, lean=0.3 * k)
    P.rot('r_head', x=0.35 * k)
    P.add('r_shL', y=0.4 * k)

def k_stun(P, f, n):
    ph = 2 * math.pi * f / n
    horse_stand(P)
    P.rot('h_fl', x=0.1, y=0.08)
    P.rot('h_fr', x=0.05, y=-0.08)
    P.rot('hbody', y=0.05 * math.sin(ph), x=-0.04)
    P.rot('hneck', x=-0.7 + 0.08 * math.sin(ph))
    P.rot('hhead', z=0.3 * math.sin(ph), x=-0.2)
    rider_seat(P, lean=-0.45, sword_x=0.1)
    P.rot('r_head', x=-0.5, z=0.3 * math.sin(ph))
    P.rot('r_spine', y=0.1 * math.sin(ph))

def k_death(P, f, n):
    # 14 kare: at sendeler → ön dizler katlanır → yan yatar; binici savrulup yanına düşer
    t = f / (n - 1)
    stag = ease_seq([(0, 0), (0.12, 1), (0.25, 0.4), (1, 0)], t)
    kneel = ease_seq([(0.15, 0), (0.45, 1), (1, 1)], t)
    roll = ease_seq([(0.45, 0), (0.85, 1.0), (0.92, 1.06), (1, 1.0)], t)
    throw = ease_seq([(0.25, 0), (0.75, 1), (1, 1)], t)
    horse_stand(P)
    for leg in ('fl', 'fr'):
        P.rot('h_' + leg, x=0.55 * kneel * (1 - roll) + 0.3 * roll)
        P.rot('hk_' + leg, x=-2.1 * kneel * (1 - roll) - 0.3 * roll)
    for leg in ('bl', 'br'):
        P.rot('h_' + leg, x=-0.22 + 0.45 * kneel * (1 - roll) + 0.2 * roll)
        P.rot('hk_' + leg, x=0.32 + 0.9 * kneel * (1 - roll))
    P.rot('hbody', x=0.15 * stag - 0.18 * kneel * (1 - roll), y=1.32 * roll)
    P.loc('hbody', z=lerp(lerp(0.58, 0.36, kneel), 0.2, roll))
    P.rot('hneck', x=0.4 * stag - 0.3 * kneel - 0.4 * roll)
    P.rot('hhead', x=0.3 * stag - 0.3 * roll)
    P.rot('htail', z=0.3 * stag, x=-0.2 * roll)
    rider_seat(P, lean=0.4 * stag)
    Mi = P.J['hbody'].rotation_euler.to_matrix().inverted()
    q = Quaternion().slerp(Mi.to_quaternion(), throw)
    P.J['saddle'].rotation_euler = q.to_euler()
    rest = Vector(P.rest['saddle'])
    hop = Vector((0, 0, 0.16 * math.sin(math.pi * throw)))
    P.J['saddle'].location = rest.lerp(Mi @ (Vector((0.5, -0.1, -0.05)) + hop), throw)
    P.rot('r_pelvis', x=1.25 * throw, y=-0.6 * throw)
    P.rot('r_head', x=0.4 * stag + 0.3 * throw, z=0.5 * throw)
    P.rot('r_shR', x=0.9 * stag + 0.5 * throw, y=-1.2 * throw)
    P.rot('r_shL', x=0.7 * stag + 0.4 * throw, y=1.1 * throw)
    P.rot('r_hipL', x=0.75 * (1 - throw) + 0.2 * throw, y=0.5 * (1 - throw) + 0.15 * throw)
    P.rot('r_hipR', x=0.75 * (1 - throw) + 0.4 * throw, y=-0.5 * (1 - throw) - 0.1 * throw)
    P.rot('r_knL', x=-1.15 * (1 - throw) - 0.2 * throw)
    P.rot('r_knR', x=-1.15 * (1 - throw) - 0.6 * throw)

def k_charge(P, f, n):
    # Hücum: at şaha kalkar (arka ayaklar üstünde), ön ayaklar havayı döver, binici kılıcı indirir (VURUŞ 7)
    t = f / (n - 1)
    rear = ease_seq([(0, 0), (0.3, 0.75), (0.6, 0.7), (0.78, 0.0), (1, 0)], t)
    P.rot('hbody', x=rear)
    P.loc('hbody', z=0.58 + 0.27 * math.sin(rear) + 0.02)
    P.loc('hbody', y=-0.18 * math.sin(rear))
    for leg in ('bl', 'br'):
        P.rot('h_' + leg, x=-0.22 - rear)
        P.rot('hk_' + leg, x=0.32 + 0.15 * rear)
    paw = math.sin(t * math.pi * 4)
    P.rot('h_fl', x=rear * (0.9 + 0.3 * paw))
    P.rot('hk_fl', x=-rear * (1.9 - 0.4 * paw))
    P.rot('h_fr', x=rear * (0.9 - 0.3 * paw))
    P.rot('hk_fr', x=-rear * (1.9 + 0.4 * paw))
    P.rot('hneck', x=-0.3 * rear + 0.2)
    P.rot('hhead', x=0.3 * rear)
    P.rot('htail', x=-0.3 * rear)
    rider_seat(P, lean=-0.55 * rear)
    shR = [0.6, 1.4, 2.4, 2.9, 3.0, 3.0, 2.6, 1.0, 0.4, 0.5]
    elR = [0.5, 0.8, 1.1, 1.2, 1.2, 1.1, 0.8, 0.1, 0.3, 0.5]
    P.rot('r_shR', x=keys(shR, f), y=-0.2)
    P.rot('r_elR', x=keys(elR, f))
    P.rot('r_wrR', x=keys([-1.0, -0.6, -0.2, 0.0, 0.0, 0.0, -0.3, -1.5, -1.3, -1.1], f))
    P.add('r_spine', x=-0.25 * (f >= 7))


def horse_speed(amp, duty, n, fps, leg=0.5):
    """Basış evresinde toynak gövdeye göre 2·leg·sin(amp) yol alır; döngü n/fps saniye."""
    return 2 * leg * math.sin(amp) / (duty * n / fps)

KNIGHT_SPEED = {g: round(G['S'] / (G['duty'] * G['n'] / G['fps']), 3) for g, G in (('walk', H_WALK), ('run', H_RUN))}
