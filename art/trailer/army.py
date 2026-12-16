# Ordu: oyunun birlik iskeletlerinden (art/units) hareket klipleri pişirir, birimleri paylaşılan mesh'lerle çoğaltır.
# (render.py bu dosyayı build_assets.py ad alanında yükler: MB, Pose, unit_table, new_coll ... hazır)
#
# Alembic / disk önbelleği yok. Poz = saf fonksiyon(birim, zaman). Her karede yalnızca f-1, f, f+1 anahtarları
# bellekteki TEK Action'a yazılır (Keyer); 180° motion blur bu üç anahtardan hesaplanır.

CLIP_SAMPLES = 48


def t_block(P, f, n, st):
    """Kalkan bloğu: darbeyi karşıla (3-5. kare), geri it, toparlan."""
    k = keys([0.25, 0.55, 0.9, 1.0, 1.1, 1.25, 0.95, 0.7, 0.45, 0.3], f)
    jolt = keys([0, 0, 0, 0, 0.3, 1.0, 0.55, 0.2, 0, 0], f)
    zp = HZ - 0.02 - 0.045 * k
    P.loc('pelvis', y=-0.03 * jolt, z=zp)
    plant_legs(P, {'L': (0.12, ANK_H, 0.0), 'R': (-0.13, ANK_H, 0.0)}, (0.0, -0.03 * jolt, zp), (0.0, 0.0, 0.0))
    P.rot('spine', x=-0.10 * k + 0.16 * jolt, z=-0.30 * k)
    P.rot('head', x=0.05, z=0.26 * k)
    P.rot('shL', x=0.55 + 0.62 * k - 0.25 * jolt, y=-0.22 * k)
    P.rot('elL', x=1.05 + 0.25 * k)
    P.rot('shR', x=0.35 - 0.45 * k, y=-0.35)
    P.rot('elR', x=0.8)
    P.rot('wrR', x=-0.7)
    cape_sway(P, back=0.15 + 0.2 * jolt)


def quat_align(q):
    """Ardışık kuaternionları aynı yarıküreye çeker."""
    for i in range(1, len(q)):
        flip = np.sum(q[i] * q[i - 1], axis=-1) < 0
        q[i][flip] *= -1
    return q


def catmull(a, u, loop):
    """a: [K, ...] anahtarlar, u: 0..1 → Catmull-Rom ile ara değerler (oyunun 10 karelik pozları ağır çekimde takılmaz)."""
    K = len(a)
    x = u * K if loop else u * (K - 1)
    i = np.floor(x).astype(int)
    if not loop:
        i = np.minimum(i, K - 2)
    w = (x - i).reshape((-1,) + (1,) * (a.ndim - 1))
    ix = (lambda j: j % K) if loop else (lambda j: np.clip(j, 0, K - 1))
    p0, p1, p2, p3 = a[ix(i - 1)], a[ix(i)], a[ix(i + 1)], a[ix(i + 2)]
    return 0.5 * (2 * p1 + (p2 - p0) * w + (2 * p0 - 5 * p1 + 4 * p2 - p3) * w ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * w ** 3)


class Template:
    """Bir birlik tipi: paylaşılan mesh parçaları + pişmiş klipler (parça dönüşümleri kök çerçevesinde)."""

    def __init__(self, name, clips, hero=False):
        builder, anims = unit_table()[name][:2]
        anims = dict(anims)
        if name.startswith('soldier'):
            anims['block'] = (H(t_block, 'sword'), 10, True, 14, 5)
        coll = new_coll('tpl_' + name)
        root, J = builder(coll)
        pose = Pose(J)
        bpy.context.view_layer.update()
        parts = [o for o in coll.all_objects if o.type == 'MESH']
        curves = [o for o in coll.all_objects if o.type == 'CURVE']
        self.name, self.meshes = name, []
        dg = bpy.context.evaluated_depsgraph_get()
        for o in parts:
            for md in o.modifiers:
                if md.type == 'BEVEL' and hero:
                    md.segments = 3
                    md.width *= 1.5
            self.meshes.append(None)
        dg.update()
        for i, o in enumerate(parts):
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
            me.name = f'tr_{name}_{o.name}'
            me.use_fake_user = True
            self.meshes[i] = me
        self.part_names = [o.name for o in parts]
        self.clips = {}
        self.curve_mats = [c.data.materials[0] for c in curves]
        self.curve_rad = [(c.data.bevel_depth, [p.radius for p in c.data.splines[0].points]) for c in curves]
        names = list(J)
        for cn in clips:
            fn, n, loop, fps, hit = anims[cn]
            L, Q, V = [], [], []
            for o in J.values():
                o.rotation_mode = 'XYZ'
            for f in range(n):
                pose.reset()
                root.rotation_euler = (0, 0, 0)
                fn(pose, f, n)
                L.append([tuple(J[k].location) for k in names])
                Q.append([tuple(J[k].rotation_euler.to_quaternion()) for k in names])
                V.append([pose.vars.get('draw', 0.0), pose.vars.get('drop', 0.0)])
            L, Q, V = np.array(L), quat_align(np.array(Q)), np.array(V)
            S = CLIP_SAMPLES
            u = np.arange(S) / (S if loop else S - 1)
            if loop and np.any(np.sum(Q[0] * Q[-1], axis=-1) < 0):
                # tam tur dönen eklem (dönerek vuruş): döngü dikişinde işaret değişir, tek yönlü örnekle
                loop_q = False
            else:
                loop_q = loop
            Ls = catmull(L, u, loop)
            Qs = catmull(Q, u, loop_q)
            Qs /= np.linalg.norm(Qs, axis=-1, keepdims=True)
            Vs = np.stack([np.interp(u * (n if loop else n - 1), np.arange(n), V[:, j]) for j in range(2)], 1)
            for o in J.values():
                o.rotation_mode = 'QUATERNION'
            loc, quat, vis = np.zeros((S, len(parts), 3)), np.zeros((S, len(parts), 4)), np.ones((S, len(parts)), bool)
            cpts = []
            for s in range(S):
                pose.vars = {'draw': float(Vs[s, 0]), 'drop': float(Vs[s, 1])}
                for k, name_ in enumerate(names):
                    J[name_].location = Ls[s, k]
                    J[name_].rotation_quaternion = Qs[s, k]
                bpy.context.view_layer.update()
                pose.finish()
                for i, o in enumerate(parts):
                    l, q, _ = o.matrix_world.decompose()
                    loc[s, i], quat[s, i], vis[s, i] = l, q, not o.hide_render
                cpts.append([[tuple(p.co)[:3] for p in c.data.splines[0].points] for c in curves])
            quat_align(quat)
            self.clips[cn] = {'loc': loc, 'quat': quat, 'vis': vis, 'curves': cpts, 'loop': loop, 'n': n,
                              'hit': None if hit is None else hit / n, 'fps': fps}
        for o in J.values():
            o.rotation_mode = 'XYZ'
        drop_coll(coll)
        print('TEMPLATE', name, len(parts), 'parça', sum(len(m.polygons) for m in self.meshes), 'yüz', list(self.clips))

    def sample(self, cn, ph):
        c = self.clips[cn]
        S = CLIP_SAMPLES
        if c['loop']:
            x = (ph % 1.0) * S
            i = int(x) % S
            j = (i + 1) % S
        else:
            x = min(max(ph, 0.0), 1.0) * (S - 1)
            i = min(int(x), S - 2)
            j = i + 1
        w = x - int(x) if c['loop'] else x - i
        q1, q2 = c['quat'][i], c['quat'][j]
        sgn = np.where(np.sum(q1 * q2, -1, keepdims=True) < 0, -1.0, 1.0)
        q = q1 * (1 - w) + q2 * sgn * w
        return c['loc'][i] * (1 - w) + c['loc'][j] * w, q / np.linalg.norm(q, axis=-1, keepdims=True), c['vis'][i], i


def qmul(a, b):
    w1, x1, y1, z1 = np.moveaxis(np.asarray(a), -1, 0)
    w2, x2, y2, z2 = np.moveaxis(np.asarray(b), -1, 0)
    return np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                     w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], -1)


class Unit:
    """Sahnedeki tek asker/atlı. brain(t) → (x, y, z, yaw, [(klip, faz, ağırlık), ...])"""

    def __init__(self, tpl, brain, coll, scale=1.0):
        self.tpl, self.brain, self.scale = tpl, brain, scale
        self.objs = []
        for i, me in enumerate(tpl.meshes):
            o = bpy.data.objects.new(f'{tpl.name}.{tpl.part_names[i]}', me)
            o.scale = (scale,) * 3
            coll.objects.link(o)
            self.objs.append(o)
        self.curves = []
        for (depth, rads), mat in zip(tpl.curve_rad, tpl.curve_mats):
            cu = bpy.data.curves.new('tr_bow', 'CURVE')
            cu.dimensions, cu.bevel_depth, cu.bevel_resolution = '3D', depth, 3
            sp = cu.splines.new('POLY')
            sp.points.add(len(rads) - 1)
            for p, r in zip(sp.points, rads):
                p.radius = r
            cu.materials.append(mat)
            o = bpy.data.objects.new('tr_bow', cu)
            coll.objects.link(o)
            self.curves.append(o)
        self.loose = []

    def fling(self, part, t0, vel, spin, axis=(0.5, 0.2, 1.0)):
        """Parçayı (kalkan, kılıç) t0'da elden koparıp havaya fırlatır; yere düşünce yatar."""
        i = next(i for i, n in enumerate(self.tpl.part_names) if n.startswith(part))
        m0 = self.part_world(part, t0)
        vs = np.zeros(len(self.tpl.meshes[i].vertices) * 3)
        self.tpl.meshes[i].vertices.foreach_get('co', vs)
        vs = vs.reshape(-1, 3)
        c = Vector((vs.max(0) + vs.min(0)) / 2)         # parça kendi merkezi etrafında döner
        self.loose.append((i, t0, m0 @ c, m0.to_quaternion(), c, Vector(vel), spin, Vector(axis).normalized()))

    def apply_loose(self, t, loc, q):
        for i, t0, p0, q0, c, v, spin, ax in self.loose:
            if t < t0:
                continue
            s = (t - t0) / beats.UPS
            g = 7.0
            tl = (v.z + math.sqrt(v.z ** 2 + 2 * g * (p0.z - 0.06))) / g
            a = min(s, tl)
            p = p0 + v * a - Vector((0, 0, 0.5 * g * a * a))
            qq = Quaternion(ax, spin * a) @ q0
            if s > tl:
                e = min((s - tl) / 0.3, 1.0)
                n = qq @ Vector((0, 1, 0))
                qq = qq.slerp(n.rotation_difference(Vector((0, 0, 1 if n.z > 0 else -1))) @ qq, e)
                p.z = 0.06 + 0.10 * math.sin(math.pi * e)
            loc[i], q[i] = p - qq @ (c * self.scale), qq

    def root(self, t):
        return self.brain(t)[:4]

    def pose(self, t):
        x, y, z, yaw, mix = self.brain(t)
        l = q = None
        tot = 0.0
        top = max(mix, key=lambda m: m[2])
        for cn, ph, w in mix:
            if w <= 1e-4:
                continue
            l2, q2, v2, si2 = self.tpl.sample(cn, ph)
            if (cn, ph, w) == top:
                vis, si = v2, si2
            tot += w
            if l is None:
                l, q = l2, q2
            else:
                k = w / tot
                sg = np.where(np.sum(q * q2, -1, keepdims=True) < 0, -1.0, 1.0)
                l, q = l * (1 - k) + l2 * k, q * (1 - k) + q2 * sg * k
                q = q / np.linalg.norm(q, axis=-1, keepdims=True)
        c, s = math.cos(yaw), math.sin(yaw)
        l = l * self.scale
        loc = np.stack([x + c * l[:, 0] - s * l[:, 1], y + s * l[:, 0] + c * l[:, 1], z + l[:, 2]], -1)
        q = qmul(np.array([math.cos(yaw / 2), 0, 0, math.sin(yaw / 2)]), q)
        if self.loose:
            self.apply_loose(t, loc, q)
        return loc, q, vis, (top[0], si, x, y, z, yaw)

    def set_static(self, t):
        """Anahtarlanmayan durum: görünürlük ve yay eğrisi."""
        _, _, vis, (cn, si, x, y, z, yaw) = self.pose(t)
        for o, v in zip(self.objs, vis):
            o.hide_render = not v
        for k, o in enumerate(self.curves):
            for p, co in zip(o.data.splines[0].points, self.tpl.clips[cn]['curves'][si][k]):
                p.co = (*co, 1.0)
            o.location, o.rotation_euler, o.scale = (x, y, z), (0, 0, yaw), (self.scale,) * 3

    def part_world(self, part, t):
        loc, q, _, _ = self.pose(t)
        i = next(i for i, n in enumerate(self.tpl.part_names) if n.startswith(part))
        return Matrix.LocRotScale(Vector(loc[i]), Quaternion(q[i]), Vector((self.scale,) * 3))


class Keyer:
    """Tüm hareketli nesneler için tek Action; her karede f-1, f, f+1 anahtarlarını yeniden yazar."""

    def __init__(self):
        self.act = bpy.data.actions.new('TRAILER')
        self.strip = self.act.layers.new('L').strips.new(type='KEYFRAME')
        self.fcs = []

    def add(self, ob):
        ob.rotation_mode = 'QUATERNION'
        slot = self.act.slots.new(id_type='OBJECT', name=f'o{len(self.fcs) // 7}')
        ad = ob.animation_data_create()
        ad.action = self.act
        ad.action_slot = slot
        bag = self.strip.channelbag(slot, ensure=True)
        for path, n in (('location', 3), ('rotation_quaternion', 4)):
            for i in range(n):
                fc = bag.fcurves.new(path, index=i)
                fc.keyframe_points.add(3)
                for k in fc.keyframe_points:
                    k.interpolation = 'LINEAR'
                self.fcs.append(fc)

    def write(self, f, loc, quat):
        """loc: [3, N, 3], quat: [3, N, 4] (zaman f-1, f, f+1)"""
        for i in (1, 2):
            flip = np.sum(quat[i] * quat[i - 1], -1) < 0
            quat[i][flip] *= -1
        ch = np.concatenate([loc, quat], -1).reshape(3, -1)     # [3, N*7]
        co = np.empty(6)
        co[0::2] = (f - 1, f, f + 1)
        for k, fc in enumerate(self.fcs):
            co[1::2] = ch[:, k]
            fc.keyframe_points.foreach_set('co', co)
            fc.update()
        self.act.update_tag()


# ---------------------------------------------------------------- davranışlar (t: birlik zamanı, kare)
V_RUN, V_GALLOP, V_CHARGE = 2.36, 3.2, 4.2         # m/sn; ayak döngüsü hıza kilitlidir, kayma yok
COL = lambda k: (k + 0.5) * 1.75    # düello sütunları; atlılar ve kamera aradaki şeritlerden (k * 1.75) geçer
ROWS = (7.6, 10.2, 12.8)
TARGET_AT = (0.0, 16.4)
CLASH_AT = (8.4, 14.0)
# (sıra, sütun): (tür, birlik zamanı, kaybeden) — kamera şeritten geçerken her vuruşta biri düşer
DUEL_EVENTS = {(1, 3): ('kill', 290, 'blue'), (2, 2): ('stun', 290, 'red'), (1, 2): ('kill', 300, 'red'), (2, 1): ('kill', 300, 'blue'),
               (1, 1): ('stun', 310, 'blue'), (2, 0): ('kill', 310, 'red'), (1, 0): ('kill', 320, 'blue'), (2, -1): ('hero', 330, 'blue'),
               (1, -2): ('kill', 340, 'blue'), (2, -3): ('stun', 340, 'blue'), (1, -4): ('kill', 350, 'red'), (0, -3): ('kill', 360, 'blue'),
               (0, 2): ('kill', 360, 'red'), (2, 4): ('kill', 370, 'blue'), (0, -1): ('stun', 340, 'blue'), (2, -5): ('kill', 370, 'blue')}
TOWER2 = (-11.0, 5.2)


def z_at(x, y):
    return float(relief(np.array([x]), np.array([y]))[0]) if math.hypot(x, y - 9) > 23 else 0.0


def ph_duel(u):
    """Saldırı döngüsü fazı + vuruş anında 2 karelik hitstop."""
    hs = 0.5
    if hs < u < hs + 0.10:
        return hs + (u - hs) * 0.12
    if u >= hs + 0.10:
        return hs + 0.012 + (u - hs - 0.10) * (1 - hs - 0.012) / (1 - hs - 0.10)
    return u


class Script:
    """Zamanlı davranış zinciri. Parça: (t0, tür, ayarlar)
      duel: nöbetleşe saldırı/blok (first, shift) · loop: klip döngüsü (clip, cyc, ph0) · once: tek sefer (clip, dur, ph0)
      hepsi v (m/sn) ve yaw alır; parçalar arasında 6 karelik yumuşak geçiş."""
    BLEND = 6.0

    def __init__(self, x, y, yaw, segs, z=None, hops=()):
        self.segs, self.hops = [], hops      # hops: [(t0, t1, yükseklik)]
        px, py = x, y
        for i, (t0, kind, o) in enumerate(segs):
            o = dict(o)
            o.setdefault('yaw', yaw if i == 0 else self.segs[-1][2]['yaw'])
            o.setdefault('v', 0.0)
            o.setdefault('dir', o['yaw'])           # gövdenin baktığı yönden farklı savrulma yönü
            if i:
                pt, _, po, _ = self.segs[-1]
                d = po['v'] * (t0 - pt) / beats.UPS
                px, py = px - math.sin(po['dir']) * d, py + math.cos(po['dir']) * d
            self.segs.append((t0, kind, o, (px, py)))
        self.z = z

    def clips(self, i, t):
        t0, kind, o, _ = self.segs[i]
        if kind == 'duel':
            u = ((t + o['shift']) / (4 * beats.BEAT)) % 1.0 * 2.0
            att = (u < 1.0) == o['first']
            ph = ph_duel(u % 1.0)
            a, b = ('attack', 'block') if att else ('block', 'attack')
            e, w = 0.16, 0.0
            if ph < e:
                w = 0.5 * (1 - smooth(ph / e))
            elif ph > 1 - e:
                w = 0.5 * smooth((ph - 1 + e) / e)
            return [(a, ph, 1 - w), (b, ph, w)]
        if kind == 'loop':
            return [(o['clip'], (t - t0) / o['cyc'] + o.get('ph0', 0.0), 1.0)]
        return [(o['clip'], min(max(o.get('ph0', 0.0) + (t - t0) / o['dur'], 0.0), 0.9999), 1.0)]

    def __call__(self, t):
        i = 0
        while i + 1 < len(self.segs) and t >= self.segs[i + 1][0]:
            i += 1
        t0, _, o, (px, py) = self.segs[i]
        d = o['v'] * (t - t0) / beats.UPS
        yaw, mix = o['yaw'], self.clips(i, t)
        x, y = px - math.sin(o['dir']) * d, py + math.cos(o['dir']) * d
        w = 1.0 if i == 0 else smooth((t - t0) / self.BLEND)
        if w < 1.0:
            pyaw = self.segs[i - 1][2]['yaw']
            dy = (yaw - pyaw + math.pi) % (2 * math.pi) - math.pi
            yaw = pyaw + dy * w
            mix = [(c, p, k * (1 - w)) for c, p, k in self.clips(i - 1, t)] + [(c, p, k * w) for c, p, k in mix]
        z = z_at(x, y) if self.z is None else self.z
        for a, b, h in self.hops:
            if a < t < b:
                u = (t - a) / (b - a)
                z += 4 * h * u * (1 - u)
        return x, y, z, yaw, mix


def run_seg(v=V_RUN, ph0=0.0, **k):
    return dict(clip='run', v=v, cyc=12 / 30 * beats.UPS * V_RUN / v, ph0=ph0, **k)


def gallop(v=V_GALLOP, ph0=0.0, **k):
    return dict(clip='run', v=v, cyc=8 / 16 * beats.UPS * 2.353 / v, ph0=ph0, **k)


def idle_seg(rng, knight=False):
    return dict(clip='idle', cyc=rng.uniform(38, 50), ph0=rng.random())


def build_army(coll):
    """Hikâye: düello hattı → atlı çarpışması (sağ kanat) → yedek süvari hücumu → mavilerin geri çekilişi."""
    rng = random.Random(11)
    T_ = beats.unit_time
    T = {}
    for team in ('red', 'blue'):
        T['soldier_' + team] = Template('soldier_' + team, ['attack', 'block', 'run', 'death', 'idle', 'stun', 'skill'], hero=True)
        T['knight_' + team] = Template('knight_' + team, ['run', 'attack', 'idle', 'skill', 'death'], hero=True)
    T['archer_red'] = Template('archer_red', ['attack', 'idle'], hero=True)
    A = {'units': [], 'duels': [], 'archers': [], 'horses': [], 'deaths': [], 'T': T}

    def add(tn, brain, **k):
        u = Unit(T[tn], brain, coll, **k)
        A['units'].append(u)
        return u
    t_charge = T_(beats.CHARGE)

    # 1) Düello hattı: 3 sıra x 10 sütun
    i = 0
    for row, ry in enumerate(ROWS):
        for k in range(-5, 5):
            x = COL(k) + rng.uniform(-0.12, 0.12)
            y = ry + rng.uniform(-0.12, 0.12)
            if row == 2 and k in (-2, 0):           # kahramanın çevresinde kameraya yer
                x += 0.8 if k == 0 else -0.8
            a = rng.uniform(-0.24, 0.24)
            gap = 0.45
            dx, dy = -math.sin(a) * gap, math.cos(a) * gap
            sh = beats.BEAT * (i % 4)
            first = i % 2 == 0
            reach = t_charge + (y - 3.6) / V_CHARGE * beats.UPS        # süvarinin bu sıraya varışı
            flee = reach - rng.uniform(14, 34)
            ev = DUEL_EVENTS.get((row, k))
            hero = ev is not None and ev[0] == 'hero'
            red = [(-999, 'duel', dict(first=first, shift=sh))]
            blue = [(-999, 'duel', dict(first=not first, shift=sh))]
            hops_r, hops_b, fl, end = [], [], None, min(flee, reach)
            away = rng.uniform(16, 40)
            follow = (reach + away, 'loop', run_seg(v=rng.uniform(2.3, 2.9), ph0=rng.random(), yaw=0.0))
            run_off = (flee, 'loop', run_seg(v=rng.uniform(2.5, 3.2), ph0=rng.random(), yaw=rng.uniform(-0.12, 0.12)))
            if ev:
                kind, te, victim = ev
                te = float(te) + round(T_(beats.KILL)) - 330
                sh, r_att = (10 - int(te)) % 40, victim == 'blue'       # saldıranın darbesi tam te anında
                red[0] = (-999, 'duel', dict(first=r_att, shift=sh))
                blue[0] = (-999, 'duel', dict(first=not r_att, shift=sh))
                lose, win = (blue, red) if r_att else (red, blue)
                if kind == 'stun':          # sersemler, sonra yığılır
                    lose += [(te, 'loop', dict(clip='stun', cyc=34)), (te + 50, 'once', dict(clip='death', dur=30.0))]
                else:
                    lose.append((te, 'once', dict(clip='death', dur=30.0)))
                A['deaths'].append((x + dx, y + dy, te + (50 if kind == 'stun' else 0)))
                if kind == 'hero':
                    win += [(te + 10, 'once', dict(clip='skill', dur=20.0)), (te + 30, 'loop', idle_seg(rng))]
                    hops_r.append((te - 13, te + 2, 0.62))              # sıçrayarak vuruş
                else:
                    win += [(te + 12, 'loop', idle_seg(rng))]
                win.append(follow if r_att else run_off)
                fl = (lose is blue, te, kind)
                end = te
            elif rng.random() < 0.42:       # hücumda atlıların savurduğu askerler
                hit_t = round((reach + 2) / 10) * 10
                push = rng.uniform(-0.5, 0.5)
                blue += [(hit_t, 'once', dict(clip='death', dur=26.0, v=rng.uniform(2.0, 3.4), dir=push)),
                         (hit_t + 20, 'once', dict(clip='death', dur=1.0, ph0=0.77, dir=push))]
                blue[-1] = (hit_t + 20, 'once', dict(clip='death', dur=26.0, ph0=20 / 26.0, dir=push))
                hops_b.append((hit_t, hit_t + 20, rng.uniform(0.35, 0.8)))
                A['deaths'].append((x + dx, y + dy, hit_t))
                fl = (True, hit_t, 'charge')
                red.append(follow)
            else:
                blue.append(run_off)
                red.append(follow)
            r = add('soldier_red', Script(x - dx, y - dy, a, red, hops=hops_r), scale=rng.uniform(0.97, 1.04))
            b = add('soldier_blue', Script(x + dx, y + dy, a + math.pi, blue, hops=hops_b), scale=rng.uniform(0.97, 1.04))
            if fl:
                who = b if fl[0] else r
                up = {'hero': 4.6, 'charge': 4.2}.get(fl[2], rng.uniform(3.2, 4.2))
                side = (1 if fl[0] else -1)
                who.fling('itemL', fl[1], (rng.uniform(-0.7, 0.7), side * rng.uniform(0.2, 0.9), up), rng.uniform(9, 14))
                if fl[2] != 'stun':
                    who.fling('itemR', fl[1] + 1, (rng.uniform(-1.4, 1.4), side * rng.uniform(0.3, 1.2), up * rng.uniform(0.6, 0.9)), rng.uniform(10, 16), (1, 0.3, 0.2))
            A['duels'].append({'x': x, 'y': y, 'sh': sh, 'end': end, 'hero': hero, 'first_hit': None})
            if hero:
                A['hero_duel'] = (r, b)
                A['hero_at'] = (x, y)
            i += 1
    # 2) Mavi destek safı: koşarak gelir, bekler, sonra kaçar
    for k in range(-5, 6):
        if -1 <= k <= 1:
            continue
        x, stop = k * 1.2 + rng.uniform(-.2, .2), rng.uniform(16.2, 18.0)
        t_in = rng.uniform(50, 80)
        add('soldier_blue', Script(x, stop + V_RUN * t_in / beats.UPS, math.pi, [
            (0, 'loop', run_seg(ph0=rng.random())), (t_in, 'loop', idle_seg(rng)),
            (t_charge + (stop - 3.6) / V_CHARGE * beats.UPS - rng.uniform(12, 34), 'loop', run_seg(v=rng.uniform(2.6, 3.2), yaw=rng.uniform(-.15, .15)))]))
    # 3) Kırmızı destek: kale önünde hazır bekler, süvarinin ardından koşar
    for k in (-4, -3, -2, 1, 2, 3):
        add('soldier_red', Script(COL(k) + rng.uniform(-.1, .1), 5.3 + rng.uniform(-.2, .2), 0.0, [
            (-999, 'loop', idle_seg(rng)), (t_charge + 26 + rng.uniform(0, 14), 'loop', run_seg(v=2.7, ph0=rng.random()))]))
    # 4) Okun hedefi: kalkanını kaldırır, DROP'ta darbeyi yer
    t_hit = T_(beats.DROP)
    tx, ty = TARGET_AT
    A['target'] = add('soldier_blue', Script(tx, ty, math.pi + 0.06, [
        (-999, 'loop', dict(clip='idle', cyc=44)), (T_(beats.RELEASE) + 6, 'once', dict(clip='block', dur=85.0, ph0=0.08)),
        (t_hit, 'once', dict(clip='block', dur=34.0, ph0=0.5)), (t_hit + 18, 'loop', dict(clip='idle', cyc=44)),
        (t_charge + 20, 'loop', run_seg(v=3.0, yaw=0.35))]))
    # 5) Sağ kanat süvari kolu: kalenin arkasından gelir, şaha kalkmış atlılar CLASH'te çarpışır
    t_cl = T_(beats.CLASH)
    cx, cy = CLASH_AT
    t_arr = t_cl - 23.1
    back = (0.0, 4.0, 5.9, 7.8, 9.7)
    for team, sgn, yaw in (('red', -1, 0.0), ('blue', 1, math.pi)):
        for r, bk in enumerate(back):
            for side in (-1, 1):
                x = cx + side * 1.0
                y_stop = cy + sgn * (0.86 + bk)
                y0 = y_stop + sgn * V_GALLOP * t_arr / beats.UPS
                tn = 'knight_' + team
                segs = [(0, 'loop', gallop(ph0=rng.random()))]
                if r == 0:
                    segs.append((t_arr, 'once', dict(clip='skill', dur=31.2)))
                    if team == 'blue' and side == -1:
                        segs.append((t_cl, 'once', dict(clip='death', dur=36.0)))
                        A['deaths'].append((x, y_stop, t_cl))
                    else:
                        segs.append((t_cl + 6, 'loop', dict(clip='attack', cyc=20.0, ph0=0.8)))      # sonraki darbeler de vuruşta
                else:
                    segs.append((t_arr + rng.uniform(-3, 3), 'loop', idle_seg(rng)))
                if not (team == 'blue' and r == 0 and side == -1):
                    fl = t_charge - (10 if team == 'blue' else -20) + rng.uniform(0, 14)
                    segs.append((fl, 'loop', gallop(v=rng.uniform(3.8, 4.5), ph0=rng.random(), yaw=0.0)))
                A['horses'].append((add(tn, Script(x, y0, yaw, segs)), 0, t_arr))
    # 6) Yedek süvari: kale önünde hazır, CHARGE'da hücum (kamera orta şeritten geçer)
    A['charge'] = []
    for r, y in enumerate((3.4, 1.0)):
        for k in ((-3, -2, -1, 1, 2, 3) if r == 0 else (-4, -3, 3, 4)):      # arka sıra kule ve okçu platformlarının yanından
            x = k * 1.75
            s = t_charge + r * 4 + abs(k) * 1.5
            u = add('knight_red', Script(x, y + rng.uniform(-.1, .1), 0.0, [
                (-999, 'loop', idle_seg(rng)), (s, 'loop', gallop(v=V_CHARGE, ph0=rng.random()))]))
            A['horses'].append((u, s, 9e9))
            A['charge'].append(u)
    # 6b) Patlayan kulenin nöbetçileri: BLAST'ta havaya savrulur
    tb = T_(beats.BLAST)
    for gx, gy, yw in ((-9.2, 6.9, -0.6), (-9.0, 4.6, -1.1), (-10.6, 7.6, -0.2), (-8.4, 5.9, -0.9)):
        d = math.atan2(-(gx - TOWER2[0]), gy - TOWER2[1] + 0.6)
        u = add('soldier_red', Script(gx, gy, yw, [
            (-999, 'loop', idle_seg(rng)), (tb + 1, 'once', dict(clip='death', dur=30.0, v=rng.uniform(3.0, 4.4), dir=d)),
            (tb + 23, 'once', dict(clip='death', dur=30.0, ph0=22 / 30.0, dir=d))], hops=[(tb + 1, tb + 23, rng.uniform(0.9, 1.7))]))
        u.fling('itemL', tb + 2, (-math.sin(d) * 2.2, math.cos(d) * 2.2, 5.5), 12)
        u.fling('itemR', tb + 3, (-math.sin(d) * 3.0, math.cos(d) * 2.0, 4.4), 14, (1, 0.2, 0.3))
        A['deaths'].append((gx, gy, tb + 10))
    # 7) Kule okçuları: iki yaylım da tam vuruşta
    r1, r2 = T_(beats.RELEASE), T_(beats.VOLLEY2)
    hit = 0.7
    for (px, py) in ARCHER_POSTS:
        for dx in (-0.27, 0.27):
            segs = []
            for r_ in (r1, r2):
                segs += [(r_ - 34, 'once', dict(clip='attack', dur=34 / (hit - 0.10), ph0=0.04)),
                         (r_, 'once', dict(clip='attack', dur=24 / (1 - hit), ph0=hit - 0.005)),
                         (r_ + 24, 'loop', dict(clip='idle', cyc=44, ph0=rng.random()))]
            segs.insert(0, (-999, 'loop', dict(clip='idle', cyc=44, ph0=rng.random())))
            A['archers'].append(add('archer_red', Script(px + dx, py + 0.18, 0.0, segs, z=POST_Z)))
    print('ARMY', len(A['units']), 'birlik,', sum(len(u.objs) for u in A['units']), 'parça')
    return A
