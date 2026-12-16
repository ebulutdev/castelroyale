# Son direniş sahnesi: sarılmış komutan, düşman çemberi, tepeden inen destek ordusu → kusatma.npz
#   python kusatma.py dunya2.npz çıktı.npz
import sys, os, math
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zaman2 as Z
W = np.load(sys.argv[1])
TH, h, F0 = W['TH'], W['h'], int(W['F0'])
KINDS = ['knight', 'arms', 'spear', 'archer', 'banner', 'torch', 'h_knight', 'h_spear', 'h_banner']
CLIP = ['idle', 'walk', 'run', 'attack', 'slash', 'block', 'cheer', 'shoot', 'death', 'death2', 'hidle', 'gallop', 'hattack', 'hwalk']
CI = {c: i for i, c in enumerate(CLIP)}
KI = {c: i for i, c in enumerate(KINDS)}
rng = np.random.default_rng(21)
K, KOM = 0, np.array((-24., 90.))                  # mavi krallık; komutanın yerel konumu
wrap = lambda a: (a + math.pi) % (2 * math.pi) - math.pi
a = TH[K] + math.pi / 2
R2 = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])
O = 258. * np.array((math.cos(TH[K]), math.sin(TH[K])))
w_ = lambda p: p @ R2 + O                           # yerel → dünya
P, kd, kg, rol = [], [], [], []                     # rol 0 düşman 1 destek 2 ölü
# ---- düşman çemberi
pts = []
while len(pts) < 400:
    r, q = 11.5 + 27 * rng.random() ** .75, math.radians(rng.uniform(-32, 212))
    p = KOM + (r * math.cos(q), r * math.sin(q))
    if p[1] > 79 and all((p[0] - s[0]) ** 2 + (p[1] - s[1]) ** 2 > 1.15 for s in pts):
        pts.append(p)
for p in pts:
    P.append(p)
    kd.append(KI[rng.choice(['arms', 'knight', 'spear', 'torch', 'banner'], p=(.46, .22, .20, .085, .035))])
    kg.append(1 if rng.random() < .5 + .012 * (p[0] + 24) else 4)
    rol.append(0)
# ---- destek ordusu: sırtın ardında dizili
d = np.array((.94, .34))
s = np.array((-d[1], d[0]))
C = np.array((-83., 69.))
for j in range(5):
    for i in range(22):
        u = (i - 10.5) * 2.5 + rng.normal(0, .25)
        P.append(C + s * u - d * (j * 4.4 + rng.normal(0, .5) + .012 * u * u))
        kd.append(KI['h_banner' if (i % 5 == 2 and j < 3) else 'h_knight' if (i + j) % 2 else 'h_spear'])
        kg.append(0)
        rol.append(1)
for j in range(17):
    for i in range(38):
        u = (i - 18.5) * 1.5 + rng.normal(0, .15)
        P.append(C + s * u - d * (24 + j * 2.0 + rng.normal(0, .2)))
        kd.append(KI['torch' if (i + 2 * j) % 5 == 0 else 'banner' if (i * 3 + j * 7) % 29 == 0 else 'knight' if j % 3 == 0 else 'arms' if j % 3 == 1 else 'spear'])
        kg.append(3 if i < 19 else 0)
        rol.append(1)
# ---- yerdeki ölüler
for i in range(75):
    r, q = 4 + 26 * rng.random() ** .7, math.radians(rng.uniform(-40, 220))
    P.append(KOM + (r * math.cos(q), r * math.sin(q)))
    kd.append(KI[rng.choice(['arms', 'knight', 'spear'])])
    kg.append(0 if rng.random() < .72 else int(rng.choice((1, 4))))
    rol.append(2)
P, kd, kg, rol = np.array(P), np.array(kd), np.array(kg), np.array(rol)
N = len(P)
cav = kd >= 6
foeM, relM, dead0 = rol == 0, rol == 1, rol == 2
NF = len(W['p'])
tI = Z.S(Z.INTIKAM)
tA, tB = Z.S(38.9), Z.S(43.6)                        # çember daralır
pos, vel = P.copy(), np.zeros((N, 2))
pos[foeM] = KOM + (P[foeM] - KOM) * 1.0
yaw = np.arctan2(-(KOM - P)[:, 0], (KOM - P)[:, 1])
yaw[relM] = math.atan2(-d[0], d[1])
yaw[dead0] = rng.uniform(0, 6.28, dead0.sum())
state = np.where(dead0, 3, 0)
clip, ph = np.zeros(N, int), rng.random(N)
clip[dead0], ph[dead0] = np.where(rng.random(dead0.sum()) < .5, CI['death'], CI['death2']), 1.
t_state, swing, swc = np.full(N, -9.), np.full(N, -9.), np.zeros(N, int)
vm = np.where(cav, rng.uniform(10.6, 12.2, N), rng.uniform(7.0, 8.2, N))
react = tI + rng.uniform(.3, 2.2, N)
op, oy, oc, of = np.zeros((NF, N, 2), np.float32), np.zeros((NF, N), np.float32), np.zeros((NF, N), np.uint8), np.zeros((NF, N), np.float32)
hits, deaths, dt, PER = [], 0, 1 / 30, 3 * Z.BEAT
fmin = np.clip((np.hypot(*(P - KOM).T) - 11.5) * .80 + 5.8, 5.6, None)      # daralan çemberde herkesin duracağı yer
for f in range(NF):
    t = (F0 + f) / 30
    if t > Z.S(34.):
        al = state != 3
        v = np.zeros((N, 2))
        toK = KOM - pos
        rK = np.maximum(np.hypot(*toK.T), .1)
        # düşman: ağır ağır yaklaşır, sonra tepeye döner
        ap = foeM & al & (t > tA) & (t < react) & (rK > fmin)
        v[ap] = (toK / rK[:, None])[ap] * .95
        A = np.flatnonzero(foeM & al)
        B = np.flatnonzero(relM & al)
        foe = np.full(N, -1)
        dist = np.full(N, 1e9)
        if len(A) and len(B):
            dd, j = cKDTree(pos[A]).query(pos[B])
            foe[B], dist[B] = A[j], dd
            dd, j = cKDTree(pos[B]).query(pos[A])
            foe[A], dist[A] = B[j], dd
        go = relM & al & (t > tI - .9)
        df = np.where((foe >= 0)[:, None], pos[foe] - pos, 0)
        u = df / np.maximum(np.hypot(*df.T), .1)[:, None]
        near = float(len(A)) > 0
        w = np.clip((30 - dist) / 14, 0, 1)[:, None]
        dirv = d * (1 - w) + u * w
        away = -toK / rK[:, None]
        dirv += away * np.clip((5.0 - rK) / 2.5, 0, 1.4)[:, None] + np.stack([-away[:, 1], away[:, 0]], 1) * np.clip((6.5 - rK) / 3, 0, 1)[:, None]
        sp = vm * np.clip((t - tI + .9) / 1.2, 0, 1)
        v[go] = (dirv / np.maximum(np.hypot(*dirv.T), .1)[:, None] * sp[:, None])[go]
        rea = foeM & al & (t > react)
        broke = deaths > .42 * foeM.sum()
        cou = rea & (dist < 13) & ~broke
        v[cou] = u[cou] * 4.6
        if broke:
            v[rea] = (-d * 0 + np.array((.55, .83)))[None] * 6.2 - u[rea] * 1.5
        fight = al & (dist < np.where(cav, 2.3, 1.5)) & (foe >= 0) & ~(foeM & broke)
        hold = fight & ~cav
        v[hold] *= .12
        # itişme
        ai = np.flatnonzero(al)
        pr = cKDTree(pos[ai]).query_pairs(2.2, output_type='ndarray')
        if len(pr):
            i_, j_ = ai[pr[:, 0]], ai[pr[:, 1]]
            q = pos[i_] - pos[j_]
            L = np.maximum(np.hypot(*q.T), 1e-3)
            rad = np.where(cav, 1.05, .47)
            m = rad[i_] + rad[j_] - L
            g = m > 0
            fp = q[g] / L[g][:, None] * m[g][:, None] * 4.5
            mv = np.zeros((N, 2))
            np.add.at(mv, i_[g], fp * np.where(cav[i_[g]], .35, 1)[:, None])
            np.add.at(mv, j_[g], -fp * np.where(cav[j_[g]], .35, 1)[:, None])
            mv *= np.minimum(1, 2.4 / np.maximum(np.hypot(*mv.T), 1e-3))[:, None]
            mv[(rK < 30) & (t < tI)] *= .25
            v += mv
        k = np.where(hold, .35, .18)[:, None]
        vel += (v - vel) * k
        vel[dead0] = 0
        fl = (state == 3) & ~dead0
        vel[fl] *= .985 ** 1 * .90
        pos += vel * dt
        spd = np.hypot(*vel.T)
        face = np.where(hold[:, None], df, np.where((spd > .8)[:, None], vel, np.where((foeM & (t > react))[:, None], df, toK)))
        turn = al & ~(relM & (spd < .5) & ~hold)
        dy = wrap(np.arctan2(-face[:, 0], face[:, 1]) - yaw)
        yaw += np.where(turn, np.clip(dy, -.17, .17), 0)
        # klipler
        rn = al & ~hold
        slow, fast = rn & (spd > .25) & (spd < 2.4), rn & (spd >= 2.4)
        idle = rn & (spd <= .25)
        clip[idle] = np.where(cav[idle], CI['hidle'], np.where((np.flatnonzero(idle) % 3 == 0) & foeM[idle], CI['block'], CI['idle']))
        b_ = idle & (clip == CI['block'])
        ph[idle] += dt / 3.2
        ph[b_] = .35 + .1 * np.sin(t * 1.3 + np.flatnonzero(b_))
        clip[slow] = np.where(cav[slow], CI['hwalk'], CI['walk'])
        ph[slow] += np.maximum(spd[slow], .7) * dt / 1.45
        clip[fast] = np.where(cav[fast], CI['gallop'], CI['run'])
        ph[fast] += spd[fast] * dt / np.where(cav[fast], 5.2, 2.75)
        ca = al & cav & fight
        clip[ca] = CI['hattack']
        ft = np.flatnonzero(fight)
        new = ft[t - swing[ft] >= PER]
        swing[new] = t - rng.uniform(0, .25, len(new))
        swc[new] = rng.choice((CI['attack'], CI['slash']), len(new))
        ph[ft] = np.clip((t - swing[ft]) / PER, 0, 1)
        clip[ft] = np.where(cav[ft], CI['hattack'], swc[ft])
        hit = ft[(ph[ft] >= .5) & (ph[ft] - dt / PER < .5)]
        tram = np.flatnonzero(al & cav & (dist < 1.7) & (spd > 5))
        for i in np.r_[hit, tram]:
            e = foe[i]
            if e < 0 or state[e] == 3:
                continue
            pk = (.95 if cav[i] else .62) if relM[i] else (.05 if not cav[e] else 0)
            kill = rng.random() < pk
            hits.append((t, *w_(pos[i] * .4 + pos[e] * .6), kill))
            if kill:
                state[e], t_state[e] = 3, t
                deaths += foeM[e]
                clip[e] = CI['death'] if rng.random() < .6 else CI['death2']
                u_ = (pos[e] - pos[i]) / max(np.hypot(*(pos[e] - pos[i])), .1)
                vel[e] = u_ * (7.5 if cav[i] else 2.6)
                yaw[e] = math.atan2(u_[0], -u_[1])
        m = (state == 3) & ~dead0
        ph[m] = np.clip((t - t_state[m]) / 1.1, 0, 1)
        if f % 30 == 0:
            q = pos[relM & cav & al]
            print(f'film {Z.film_t(t):5.1f} düşman {int((foeM & al).sum())} destek {int((relM & al).sum())} atlı-komutan {np.hypot(*(q - KOM).T).min():.0f} m  çember iç {np.sort(rK[foeM & al])[:5].mean() if (foeM & al).any() else 0:.1f}')
    op[f], oy[f], oc[f], of[f] = w_(pos), yaw, clip, ph
np.savez(sys.argv[2], kind=kd, king=kg, rol=rol, p=op, y=oy + a, c=oc, f=of, hits=np.array(hits), kom=w_(KOM), koma=a)
