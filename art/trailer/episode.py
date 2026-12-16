# Hikâye motoru (2/2): bölümün saati, birlikleri, efektleri, vuruşta kesilen çekimleri ve render döngüsü.

class Episode:
    def __init__(self, anchors):
        """anchors: [(müzik birimi, birlik zamanı)] — aralarındaki eğim ağır çekimi belirler."""
        self.anch = np.array(anchors, float)
        self.coll, self.fxc = new_coll('army'), new_coll('fx')
        self.full, self.movers, self.tpl, self.lights = [], [], {}, []
        self.crowd = Crowd(self.coll)
        self.rng = random.Random(17)
        self.shakes, self.cur, self.keep = [], 0.0, []      # keep: mercek dibinde bile gizlenmeyecek başroller
        ensure_materials()
        self._mats()

    def T(self, u):
        a = self.anch
        if u <= a[0, 0]:
            return float(a[0, 1] + (u - a[0, 0]))
        if u >= a[-1, 0]:
            return float(a[-1, 1] + (u - a[-1, 0]))
        return float(np.interp(u, a[:, 0], a[:, 1]))

    def load(self, name, clips):
        self.tpl[name] = Template(name, clips, hero=True)

    def unit(self, name, brain, scale=1.0, win=None):
        u = Unit(self.tpl[name], brain, self.coll, scale)
        u.win = win or (-1e9, 1e9)
        self.full.append(u)
        return u

    def mob(self, name, brain, scale=1.0):
        return self.crowd.add(self.tpl[name], brain, scale)

    # -------------------------------------------- efekt malzemeleri
    def _mesh(self, mb, name, mat=None):
        tmp = mb.build(name, self.fxc)
        me = tmp.data
        bpy.data.objects.remove(tmp)
        if mat:
            me.materials.clear()
            me.materials.append(mat)
        me.use_fake_user = True        # drop_coll kullanılmayan mesh'leri siler
        return me

    def _mats(self):
        mb = MB()
        arrow(mb, TEAM['red']['paint'])
        self.a_me = self._mesh(mb, 'arrow_src')
        mb = MB()
        mb.sphere((0, 0, 0), 1.0, (0.0028, 0.045, 0.0028), (1, 0.6, 0.2), 'plain', 6, 5)
        self.s_me = self._mesh(mb, 'spark_src', mat_spark())

        def quad(mat):
            me = bpy.data.meshes.new('dust')
            me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
            me.materials.append(mat)
            me.use_fake_user = True
            return me
        dc = THEME.get('dust', ((0.46, 0.34, 0.24), (0.75, 0.44, 0.26), 0.16))
        self.q = {'dust': quad(mat_dust('dust', *dc)), 'smoke': quad(mat_dust('smoke', (0.10, 0.085, 0.08), (0.5, 0.2, 0.1), THEME.get('smoke_glow', 0.04))),
                  'fire': quad(mat_dust('fire', (0.2, 0.05, 0.01), (1.0, 0.22, 0.03), THEME.get('fire', 6.0)))}
        flake = bpy.data.materials.new('flake')
        flake.use_nodes = True
        bs = next(n for n in flake.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        c, e = THEME.get('flake', ((1, 1, 1), 0.4))
        bs.inputs['Base Color'].default_value = (*c, 1)
        bs.inputs['Emission Color'].default_value, bs.inputs['Emission Strength'].default_value = (*c, 1), e
        mb = MB()
        mb.sphere((0, 0, 0), 1.0, (1, 1, 1), (1, 1, 1), 'plain', 6, 4)
        self.fl_me = self._mesh(mb, 'flake_src', flake)

    # -------------------------------------------- efektler (fn'ler müzik birimi alır)
    def mover(self, me, fn, st=None, shadow=True):
        ob = bpy.data.objects.new('fx', me)
        ob.visible_shadow = shadow
        self.fxc.objects.link(ob)
        m = Mover(ob, fn, st)
        self.movers.append(m)
        return m

    def cam_pos(self, u):
        return self.camera(u)[0]

    def bill(self, p, u):
        return (self.cam_pos(u) - p).to_track_quat('Z', 'Y')

    def arrow(self, p0, p1, u0, u1, rise=1.0, scale=1.0, fire=False, stick=None):
        """Ok: müzik biriminde u0'da çıkar, tam u1'de saplanır. stick: fn(u) → saplandıktan sonra izlenen dönüşüm."""
        p0, p1 = Vector(p0), Vector(p1)
        T0, T1 = self.T(u0), self.T(u1)

        def fn(u):
            s = (self.T(u) - T0) / (T1 - T0) if T1 - T0 > 4 else (u - u0) / (u1 - u0)
            s = min(max(s, 0), 1)
            if stick and u >= u1:
                l, q, _ = (stick(u) @ rel).decompose()
                return l, q
            d = (p1 - p0) + Vector((0, 0, 4 * rise * (1 - 2 * s)))
            return p0.lerp(p1, s) + Vector((0, 0, 4 * rise * s * (1 - s))) - d.normalized() * 0.4 * s, look_quat(d)
        if stick:
            keep, stick = stick, None
            l, q = fn(u1)
            rel = keep(u1).inverted() @ Matrix.LocRotScale(l, q, None)
            stick = keep
        self.mover(self.a_me, fn, lambda u: (u >= u0, scale, 1.0))
        if fire:
            tip = lambda u: fn(u)[0] + fn(u)[1] @ Vector((0, 0.5 * scale, 0))
            self.mover(self.q['fire'], lambda u: (tip(u), self.bill(tip(u), u)),
                       lambda u: (u0 <= u < u1 + 26, (0.12 if u < u1 else 0.22 * (1 - (u - u1) / 26)) * (1 + 0.2 * math.sin(u * 5 + p0.x * 9)), 1.0), shadow=False)
        return fn

    def spark(self, origin, times, count=8, power=3.4, size=0.8, life=8.0):
        origin = Vector(origin)
        seed = self.rng.random()
        for k in range(count):
            r = random.Random(f'{seed}{k}')
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), abs(r.gauss(0.5, 0.8)))).normalized() * power * r.uniform(0.45, 1.25)
            lf = life * r.uniform(0.5, 1.0)

            def ev(u):
                t = self.T(u)
                e = max((x for x in times if x <= t + 1e-6), default=None)
                return None if e is None else t - e

            def fn(u, v=v, lf=lf):
                a = ev(u)
                s = 0.0 if a is None else min(a, lf) / beats.UPS
                return origin + v * s + GRAV * (0.5 * s * s), look_quat(v + GRAV * s)

            def st(u, lf=lf):
                a = ev(u)
                return (False, 1.0, 1.0) if a is None or a >= lf else (True, size * (1.0 - 0.7 * a / lf), 1.0)
            self.mover(self.s_me, fn, st, shadow=False)

    def puffs(self, kind, emit, interval, life, size, alpha, active=(-1e9, 1e9), rise=0.012, spread=0.15):
        K = int(math.ceil(life / interval))
        seed = self.rng.randrange(1 << 20)
        for k in range(K):
            def info(u, k=k):
                t = self.T(u)
                j = math.floor((t / interval - k) / K)
                born = (j * K + k) * interval
                return t - born, born, random.Random(seed * 7919 + j * K + k)

            def fn(u):
                a, born, r = info(u)
                p = Vector(emit(born)) + Vector((r.uniform(-1, 1), r.uniform(-1, 1), 0)) * spread + Vector((0, 0, 0.10 + rise * a))
                p += Vector((r.uniform(-.006, .006), r.uniform(-.006, .006), 0)) * a
                return p, self.bill(p, u)

            def st(u):
                a, born, r = info(u)
                if not active[0] <= born <= active[1]:
                    return False, 1.0, 0.0
                w = min(a / life, 1.0)
                near = min(1.0, max(0.0, (self.cam_pos(u) - fn(u)[0]).length - 0.5) / 0.9)
                return True, size * (0.35 + 0.9 * w ** 0.6) * r.uniform(0.8, 1.2), alpha * min(1, w * 6) * (1 - w) ** 1.3 * near
            self.mover(self.q[kind], fn, st, shadow=False)

    def burst(self, kind, origin, t0, count=6, life=34, size=0.8, alpha=0.5, speed=1.6, up=0.6):
        origin = Vector(origin)
        seed = self.rng.randrange(1 << 20)
        for k in range(count):
            r = random.Random(seed * 131 + k)
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.3, 0.6) * up)).normalized() * speed * r.uniform(0.3, 1.1)
            lf = life * r.uniform(0.6, 1.0)

            def fn(u, v=v, lf=lf):
                a = min(max(self.T(u) - t0, 0.0), lf) / beats.UPS
                p = origin + v * (1 - math.exp(-a * 3.2)) / 3.2 + Vector((0, 0, 0.35 * a))
                p.z = max(p.z, origin.z - 0.1)
                return p, self.bill(p, u)

            def st(u, lf=lf, sz=size * r.uniform(0.6, 1.2)):
                w = (self.T(u) - t0) / lf
                if not 0 <= w < 1:
                    return False, 1.0, 0.0
                near = min(1.0, max(0.0, (self.cam_pos(u) - fn(u)[0]).length - 0.4) / 0.8)
                return True, sz * (0.35 + 1.0 * w ** 0.45), alpha * min(1, w * 14) * (1 - w) ** 1.2 * near
            self.mover(self.q[kind], fn, st, shadow=False)

    def weather(self, count, vel, size, box=(5, 5, 4), sway=0.25):
        """Kar / kor: kameranın çevresindeki kutuda sarılan tanecikler."""
        B = Vector(box)
        for k in range(count):
            r = random.Random(4000 + k)
            b = Vector([r.uniform(0, 2 * h) for h in B])
            w, sp, sz = r.uniform(0, 6.28), r.uniform(0.7, 1.3), size * r.uniform(0.5, 1.4)

            def fn(u, b=b, w=w, sp=sp):
                def at(uu):
                    s = uu / beats.UPS
                    return b + Vector(vel) * sp * s + Vector((math.sin(s * 1.7 + w), math.cos(s * 1.3 + w), 0)) * sway
                c, p0 = self.cam_pos(self.cur), at(self.cur)
                cell = Vector([math.floor((p0[i] - c[i] + B[i]) / (2 * B[i])) * 2 * B[i] for i in range(3)])       # hücre ortadaki kareden: bulanıklıkta sıçrama yok
                return at(u) - cell, Quaternion()
            self.mover(self.fl_me, fn, lambda u, fn=fn, sz=sz: ((self.cam_pos(u) - fn(u)[0]).length > 0.35, sz, 1.0), shadow=False)

    def light(self, pos, color, energy, size=0.3, flicker=0.2):
        """energy: sayı ya da u → watt"""
        L = bpy.data.lights.new('fire', 'POINT')
        L.color, L.shadow_soft_size = color, size
        o = bpy.data.objects.new('fire', L)
        o.location = pos
        self.fxc.objects.link(o)
        ph = self.rng.uniform(0, 6)
        e = energy if callable(energy) else (lambda u: energy)
        self.lights.append((L, lambda u: max(0.0, e(u)) * (1 + flicker * math.sin(u * 1.9 + ph) + 0.6 * flicker * math.sin(u * 4.3 + ph))))

    def flame(self, pos, size=0.35, win=(-1e9, 1e9), n=3):
        """Sürekli alev: titreşen birkaç parlak yüzey. pos: nokta ya da fn(u)"""
        at = pos if callable(pos) else (lambda u, p=Vector(pos): p)
        for k in range(n):
            ph = self.rng.uniform(0, 6)

            def fn(u, k=k, ph=ph):
                p = at(u) + Vector((0.12 * size * math.sin(u * 0.9 + ph), 0.12 * size * math.cos(u * 0.8 + ph), size * (0.2 + 0.45 * k + 0.12 * math.sin(u * 1.3 + ph))))
                return p, self.bill(p, u)
            self.mover(self.q['fire'], fn, lambda u, k=k, ph=ph: (win[0] <= u < win[1] and (self.cam_pos(u) - at(u)).length > 1.7, size * (0.85 - 0.22 * k) * (1 + 0.15 * math.sin(u * 1.7 + ph)), 1.0), shadow=False)

    # -------------------------------------------- dövüş
    def attacker(self, name, hero, hit, ang, die=True, r0=3.6, v=2.6, strike=False, scale=1.0, power=1.0, after=None, late=False):
        """Kahramana koşar; hit anında ya ölür (die) ya vurur (strike). ang: kahramandan bakılan yön (dünya, radyan)"""
        hx, hy = hero(hit)[:2]
        rng, d = self.rng, Vector((math.cos(ang), math.sin(ang)))
        ex, ey = hx + d.x * 0.92, hy + d.y * 0.92
        yaw, out = facing(ex, ey, hx, hy), math.atan2(-d.x, d.y)
        t_in = (r0 - 0.92) / v * beats.UPS
        # yavaşlayan / uzatılan koşu payı başlangıca eklenir: vuruş anında tam menzilde olur
        extra = v * (10 if strike else 0) / beats.UPS
        sx, sy = ex + d.x * (r0 - 0.92 - extra), ey + d.y * (r0 - 0.92 - extra)
        segs, hops = [LOOP(hit - t_in - 400, 'block', 44, rng.random(), v=0.0), RUNS(hit - t_in, v, rng.random())], []
        if strike:
            segs += [ONCE(hit - 10, 'attack', 20.0), WALK_(hit + 12, 0.8, back=True, dir=out), LOOP(hit + 40, 'block', 44)]
            segs += after or []
        elif die:
            segs += [LOOP(hit - 8, 'attack', 30, 0.05, v=v)] + DIE(hit, 2.6 * power, out, 18)
            hops = [(hit, hit + 18, 0.38 * power)]
        u = self.unit(name, Script(sx, sy, yaw, segs, hops=hops), scale, win=(hit - t_in - 15, 1e9) if late else None)
        z = z_at(hx, hy)
        self.spark((hx + d.x * .5, hy + d.y * .5, z + 0.72), [hit], 14, 3.6)
        if die and not strike:
            for part, dt, up, k in (('itemL', 0.01, 4.4, 1.0), ('itemR', 1, 3.4, 1.8)):
                if any(n.startswith(part) for n in u.tpl.part_names):
                    u.fling(part, hit + dt, (d.x * k + rng.uniform(-.8, .8), d.y * k, up), rng.uniform(9, 14), (1, .3, .5))
            self.burst('dust', (hx + d.x * 2, hy + d.y * 2, z + 0.15), hit + 14, 3, 30, 0.6, 0.45, 1.0)
        return u

    # -------------------------------------------- kamera
    def shots(self, lst):
        """lst: [(u0, u1, fn)] fn(w, u) → (konum, bakılan, lens). Kesmeler vuruşta."""
        self._shots = lst

    def camera(self, u):
        c = self.cur
        sh = next((s for s in self._shots if s[0] <= c < s[1]), self._shots[-1])
        p, l, lens = sh[2]((u - sh[0]) / (sh[1] - sh[0]), u)
        p, l = Vector(p), Vector(l)
        p.z = max(p.z, z_at(p.x, p.y) + 0.16)
        s = u / beats.UPS           # çok hafif el kamerası nefesi
        p += Vector((math.sin(s * 1.9), math.cos(s * 1.4 + 1), 0.7 * math.sin(s * 2.3 + 2))) * 0.012
        q = (l - p).to_track_quat('-Z', 'Y')
        lens *= 1 + (0.05 if int(u // 10) % 4 == 0 else 0.03) * beats.kick(u) * (0 if 250 <= u < 280 else 0.4 if 80 <= u < 250 else 1)
        q = q @ Quaternion((1, 0, 0), -FRAME_UP * 2 * math.atan(18.0 / lens)) @ Quaternion((0, 0, 1), 0.012 * math.sin(s * 1.1))
        for u0, amp in self.shakes:
            if 0 <= u - u0 < 9:
                a = amp * (1 - (u - u0) / 9) ** 1.6
                q = q @ Quaternion((1, 0, 0), a * math.sin((u - u0) * 4.1)) @ Quaternion((0, 1, 0), a * 0.8 * math.sin((u - u0) * 3.3 + 1))
        return p, q, lens, max((l - p).length, 0.3)


# ---------------------------------------------------------------- render döngüsü
def run_episode(build):
    t0 = time.time()
    setup_scene()
    MIRROR.matrix_world = Matrix.Identity(4)
    E = build()
    cam = build_camera(None)
    key = Keyer()
    for u in E.full:
        for o in u.objs:
            key.add(o)
    for u in E.crowd.units:
        key.add(u.ob)
    for m in E.movers:
        key.add(m.ob)
    key.add(cam)
    cam.data.dof.aperture_fstop = THEME.get('fstop', 2.8)
    build_compositor()
    WHITE.default_value = 0.0
    configure(OPT.get('engine', 'cycles'), int(OPT.get('samples', 96)), int(OPT.get('scale', 100)))
    sc.view_settings.exposure = THEME.get('exposure', 0.35)
    print('EPISODE', round(time.time() - t0, 1), 'sn', len(E.full), 'detay +', len(E.crowd.units), 'kalabalik,', len(E.movers), 'efekt')

    def pose(fr):
        u = fr * beats.DT
        E.cur = u
        Ls, Qs = [], []
        for uu in (u - beats.DT, u, u + beats.DT):
            t = E.T(uu)
            L, Q = [], []
            for x in E.full:
                l, q, _, _ = x.pose(t)
                L.append(l)
                Q.append(q)
            ml = [x.xf(t) for x in E.crowd.units] + [m.fn(uu) for m in E.movers]
            ml.append(E.camera(uu)[:2])
            L.append(np.array([tuple(a) for a, _ in ml]))
            Q.append(np.array([tuple(b) for _, b in ml]))
            Ls.append(np.concatenate(L))
            Qs.append(np.concatenate(Q))
        t = E.T(u)
        for x in E.full:
            x.set_static(t)
            on = x.win[0] <= t < x.win[1]
            for o in x.curves:
                o.hide_render = not on
            if not on:
                for o in x.objs:
                    o.hide_render = True
        for x in E.crowd.units:
            x.set_static(t)
        cp = E.camera(u)[0]                     # merceğe yapışan figüranlar kadrajı kapatmasın
        for x in E.full + E.crowd.units:
            if x in E.keep:
                continue
            r = x.root(t)
            if (cp - Vector((r[0], r[1], r[2] + (0.9 if 'knight' in x.tpl.name else 0.6)))).length < (1.5 if 'knight' in x.tpl.name else 0.95):
                for o in getattr(x, 'objs', None) or [x.ob]:
                    o.hide_render = True
        for m in E.movers:
            if m.state:
                v, s, a = m.state(u)
                m.ob.hide_render = not v or a < 0.004
                m.ob.scale = (s,) * 3
                m.ob.color = (1, 1, 1, a)
        for lamp, e in E.lights:
            lamp.energy = e(u)
        _, _, cam.data.lens, cam.data.dof.focus_distance = E.camera(u)
        key.write(fr, np.array(Ls), np.array(Qs))
        sc.frame_set(fr)
    if 'list' in OPT:
        frames = [int(x) for x in OPT['list'].split(',')]
    else:
        a, b = (int(x) for x in OPT.get('frames', f'0-{beats.FRAMES - 1}').split('-'))
        frames = list(range(a, b + 1, int(OPT.get('step', 1))))
    out = os.path.join(TMP_OUT, OPT.get('tag', 'ep'))
    os.makedirs(out, exist_ok=True)
    if 'resume' in OPT:
        frames = [f for f in frames if not os.path.exists(os.path.join(out, f'{f:04d}.png'))]
    for f in frames:
        t1 = time.time()
        pose(f)
        t2 = time.time()
        sc.render.filepath = os.path.join(out, f'{f:04d}.png')
        bpy.ops.render.render(write_still=True)
        print(f'FRAME {f} poz {t2 - t1:.2f} render {time.time() - t2:.2f}', flush=True)
    print('TRAILER DONE', len(frames), 'kare', round(time.time() - t0, 1), 'sn', out)
