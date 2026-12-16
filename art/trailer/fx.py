# Efektler: kahraman ok + yaylım, kılıç kıvılcımı, toz. Hepsi karenin saf fonksiyonu (rastgelelik sabit tohumlu).

HERO_SCALE = 1.5        # kameranın takip ettiği ok 16 mm lenste okunsun
GRAV = Vector((0, 0, -9.0))


def look_quat(d, track='Y'):
    d = Vector(d)
    return d.normalized().to_track_quat(track, 'Z') if d.length > 1e-6 else Quaternion()


class Mover:
    """Anahtarlanan tekil nesne. fn(f) → (konum, kuaternion); state(f) → (görünür, ölçek, opaklık).
    f sahne karesidir (bulut geçişinden sonra negatif); real=True ise filmin gerçek karesi."""

    def __init__(self, ob, fn, state=None, real=False):
        self.ob, self.fn, self.state, self.real = ob, fn, state, real


def mat_dust(name='dust', color=(0.46, 0.34, 0.24), glow=(0.75, 0.44, 0.26), strength=0.16):
    """Yumuşak kenarlı, gürültülü pufu yüzey gölgelendirmesiyle çizer (hacimsel değil: titremez)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    out, mix, tr, df = N('ShaderNodeOutputMaterial'), N('ShaderNodeMixShader'), N('ShaderNodeBsdfTransparent'), N('ShaderNodeBsdfDiffuse')
    em, ad = N('ShaderNodeEmission'), N('ShaderNodeAddShader')
    tc, oi = N('ShaderNodeTexCoord'), N('ShaderNodeObjectInfo')
    ln = N('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    L(tc.outputs['Object'], ln.inputs[0])
    off = N('ShaderNodeVectorMath')
    off.operation = 'MULTIPLY_ADD'
    cmb = N('ShaderNodeCombineXYZ')
    L(oi.outputs['Random'], cmb.inputs[2])
    L(cmb.outputs[0], off.inputs[0])
    off.inputs[1].default_value = (0, 0, 40)
    L(tc.outputs['Object'], off.inputs[2])
    nz = noise(nt, off.outputs[0], 2.1, 5, 0.55)
    rad = maprange(nt, ln.outputs['Value'], 1.0, 0.0)
    mul = N('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    L(rad, mul.inputs[0])
    L(nz, mul.inputs[1])
    mr = N('ShaderNodeMapRange')
    mr.interpolation_type = 'SMOOTHSTEP'
    L(mul.outputs[0], mr.inputs['Value'])
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.10, 0.48
    al = N('ShaderNodeMath')
    al.operation = 'MULTIPLY'
    L(mr.outputs['Result'], al.inputs[0])
    L(oi.outputs['Alpha'], al.inputs[1])
    df.inputs['Color'].default_value = (*color, 1)
    em.inputs['Color'].default_value, em.inputs['Strength'].default_value = (*glow, 1), strength
    L(df.outputs[0], ad.inputs[0])
    L(em.outputs[0], ad.inputs[1])
    L(al.outputs[0], mix.inputs[0])
    L(tr.outputs[0], mix.inputs[1])
    L(ad.outputs[0], mix.inputs[2])
    L(mix.outputs[0], out.inputs['Surface'])
    try:
        m.surface_render_method = 'BLENDED'
    except Exception:
        pass
    return m


def mat_spark():
    m = bpy.data.materials.new('spark')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value, em.inputs['Strength'].default_value = (1.0, 0.24, 0.03, 1), 8.0
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m


def split_tower(objs, coll, seed=9):
    """Kule mesh'ini gerçek parçalarına (kiremit, kiriş, taş) ayırıp yıkılacak öbekler üretir.
    Döner: (sabit kalan taban nesneleri, [(öbek nesnesi, merkez, yarıçap)])"""
    rng = random.Random(seed)
    groups, base = {}, {}
    for o in objs:
        me, M = o.data, o.matrix_world
        n = len(me.vertices)
        par = list(range(n))

        def find(i):
            while par[i] != i:
                par[i] = par[par[i]]
                i = par[i]
            return i
        for p in me.polygons:
            a = find(p.vertices[0])
            for v in p.vertices[1:]:
                b = find(v)
                if a != b:
                    par[b] = a
        cols = me.color_attributes['Col'].data
        parts = {}
        for p in me.polygons:
            parts.setdefault(find(p.vertices[0]), []).append(p)
        co = [M @ v.co for v in me.vertices]
        for polys in parts.values():
            vs = {v for p in polys for v in p.vertices}
            c = sum((co[v] for v in vs), Vector()) / len(vs)
            size = max((co[v] - c).length for v in vs)
            if c.z < 1.05 or size > 1.15 and c.z < 1.7:
                key, d = 'base', base
            elif size > 0.6:
                key, d = ('big', len(groups)), groups
            else:
                key, d = (round(c.x / 0.5), round(c.y / 0.5), round(c.z / 0.5), rng.randrange(3)), groups
            d.setdefault(key, []).append((polys, co, me, cols))

    def build(items, name, centre):
        V, F_, C, Mx, mats, ids = [], [], [], [], [], {}
        for polys, co, me, cols in items:
            for p in polys:
                f = []
                for v in p.vertices:
                    k = (id(me), v)
                    if k not in ids:
                        ids[k] = len(V)
                        V.append(tuple(co[v] - centre))
                    f.append(ids[k])
                F_.append(f)
                mt = me.materials[p.material_index]
                if mt not in mats:
                    mats.append(mt)
                Mx.append(mats.index(mt))
                C += [tuple(cols[l].color) for l in p.loop_indices]
        m = bpy.data.meshes.new(name)
        m.from_pydata(V, [], F_)
        for mt in mats:
            m.materials.append(mt)
        m.polygons.foreach_set('material_index', Mx)
        m.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.array(C, np.float32).ravel())
        ob = bpy.data.objects.new(name, m)
        ob.location = centre
        coll.objects.link(ob)
        return ob
    still = [build(v, 'rubble_base', Vector()) for v in base.values()]
    for o in still:                 # ayakta kalan duvarın üst kenarı kırık ve eğri
        for v in o.data.vertices:
            if v.co.z > 0.8:
                v.co.z = 0.8 + (v.co.z - 0.8) * (0.30 + 0.55 * (0.5 + 0.5 * math.sin(v.co.x * 5.1 + v.co.y * 3.7)))
    out = []
    for v in groups.values():
        pts = [co[i] for polys, co, _, _ in v for p in polys for i in p.vertices]
        c = sum(pts, Vector()) / len(pts)
        out.append((build(v, 'chunk', c), c, max((q - c).length for q in pts)))
    print('YIKIM', len(out), 'parça')
    return still, out


def build_fx(coll, army):
    T = beats.unit_time
    ensure_materials()
    movers = []
    cam = lambda f: army['cam_pos'](f + army.get('off', 0))

    def link(name, me, shadow=True):
        ob = bpy.data.objects.new(name, me)
        ob.visible_shadow = shadow
        coll.objects.link(ob)
        return ob

    def temp_mesh(mb, name, mat=None):
        tmp = mb.build(name, coll)
        me = tmp.data
        bpy.data.objects.remove(tmp)
        if mat:
            me.materials.clear()
            me.materials.append(mat)
        return me

    # ------------------------------------------------ oklar
    mb = MB()
    arrow(mb, TEAM['red']['paint'])
    a_me = temp_mesh(mb, 'arrow_src')

    def parabola(p0, p1, rise):
        def at(s):
            return p0.lerp(p1, s) + Vector((0, 0, 4 * rise * s * (1 - s))), (p1 - p0) + Vector((0, 0, 4 * rise * (1 - 2 * s)))
        return at
    rel, hit = beats.RELEASE, beats.DROP
    p0 = army['archers'][3].part_world('nocked', T(rel) - 1.0).translation
    tgt = army['target']
    sh_i = next(i for i, n in enumerate(tgt.tpl.part_names) if n.startswith('itemL'))
    cen = np.zeros(len(tgt.tpl.meshes[sh_i].vertices) * 3)
    tgt.tpl.meshes[sh_i].vertices.foreach_get('co', cen)
    cen = cen.reshape(-1, 3)
    cen = Vector((cen.max(0) + cen.min(0)) / 2)         # kalkan göbeği
    shield = lambda f: tgt.part_world('itemL', T(f)) @ cen
    p1c = shield(hit)
    rise = 0.55
    d_end = (p1c - p0 + Vector((0, 0, -4 * rise))).normalized()
    path = parabola(p0, p1c - d_end * 0.60 * HERO_SCALE, rise)
    b0 = beats.BREATH[0]

    def hero_s(f):
        if f <= rel:
            return 0.0
        if f < b0:
            n = (b0 - rel) / beats.BEAT
            return 0.955 * beats.pulse(f - rel, 0.55) / n           # ok da vuruşlarla hızlanır
        return 0.955 + 0.033 * (f - b0) / (hit - b0) if f < hit else 1.0
    p_hit, d_hit = path(1.0)
    stuck = tgt.part_world('itemL', T(hit)).inverted() @ Matrix.LocRotScale(p_hit, look_quat(d_hit), None)

    def hero(f):
        if f >= hit:
            l, q, _ = (tgt.part_world('itemL', T(f)) @ stuck).decompose()
            return l, q
        p, d = path(hero_s(f))
        return p, look_quat(d) @ Quaternion((0, 1, 0), f * 0.22)
    movers.append(Mover(link('hero_arrow', a_me), hero, lambda f: (f >= rel, HERO_SCALE, 1.0)))
    army['hero_arrow'], army['shield_at'] = hero, shield

    rng = random.Random(5)

    def volley(frame, count, idx, yr):
        for k in range(count):
            if k < len(idx):
                o, t0 = army['archers'][idx[k]].part_world('nocked', T(frame) - 1.0).translation, T(frame)
            else:
                o, t0 = Vector((rng.uniform(-6, 6), rng.uniform(-6, -2), rng.uniform(1.0, 1.6))), T(frame) + rng.uniform(-2, 7)
            e = Vector((rng.uniform(-8, 8), rng.uniform(*yr), 0.0))
            if abs(e.x) < 1.0:
                e.x += 1.9 * (1 if e.x >= 0 else -1)
            par, dur = parabola(o, e, rng.uniform(2.4, 4.4) if k >= len(idx) else 1.8), rng.uniform(27, 34)

            def fn(f, par=par, t0=t0, dur=dur):
                s = min(max((T(f) - t0) / dur, 0.0), 1.0)
                p, d = par(s)
                return p - d.normalized() * 0.5 * s, look_quat(d)
            movers.append(Mover(link('arrow', a_me), fn, lambda f, t0=t0: (T(f) >= t0, 1.15, 1.0)))
    volley(rel, 60, (0, 1, 2), (13.0, 19.5))
    volley(beats.VOLLEY2, 50, (0, 1, 2, 3), (13.5, 20.0))

    # ------------------------------------------------ kıvılcım
    mb = MB()
    mb.sphere((0, 0, 0), 1.0, (0.0028, 0.045, 0.0028), (1, 0.6, 0.2), 'plain', 6, 5)
    s_me = temp_mesh(mb, 'spark_src', mat_spark())

    def spark_pool(count, origin, times, power, seed, life=8.0, size=1.0):
        for k in range(count):
            r = random.Random(seed * 1000 + k)
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), abs(r.gauss(0.5, 0.8)))).normalized() * power * r.uniform(0.45, 1.25)
            lf = life * r.uniform(0.5, 1.0)

            def ev(f, times=times):
                t = T(f)
                e = max((x for x in times if x <= t + 1e-6), default=None)
                return None if e is None else t - e

            def fn(f, v=v, lf=lf):
                a = ev(f)
                s = 0.0 if a is None else min(a, lf) / beats.UPS
                return origin + v * s + GRAV * (0.5 * s * s), look_quat(v + GRAV * s)

            def st(f, lf=lf):
                a = ev(f)
                if a is None or a >= lf:
                    return False, 1.0, 1.0
                return True, size * (1.0 - 0.7 * a / lf), 1.0
            movers.append(Mover(link('spark', s_me, False), fn, st))
    for i, d in enumerate(army['duels']):
        times = [10 - d['sh'] % 20 + 20 * j for j in range(-6, 40)]
        times = [t for t in times if t <= d['end'] + 0.5]
        spark_pool(16 if d['hero'] else 7, Vector((d['x'], d['y'], 0.74)), times, 3.6 if d['hero'] else 3.2, i + 1, size=0.8)
    spark_pool(60, p1c.copy(), [T(hit)], 4.6, 99, life=14.0, size=0.5)
    t_cl = T(beats.CLASH)
    for j, side in enumerate((-1, 1)):
        o = Vector((CLASH_AT[0] + side * 1.0, CLASH_AT[1], 1.45))
        spark_pool(46, o, [t_cl], 5.4, 101 + j, life=16.0, size=0.8)
        if side == 1:
            spark_pool(10, o, [t_cl + 20 * k for k in range(1, 9)], 3.8, 111, size=0.8)

    # ------------------------------------------------ toz / duman / ateş
    plane = [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)]

    def quad(name, mat):
        me = bpy.data.meshes.new(name)
        me.from_pydata(plane, [], [(0, 1, 2, 3)])
        me.materials.append(mat)
        return me
    q_dust = quad('dust', mat_dust())
    q_smoke = quad('dust', mat_dust('smoke', (0.10, 0.085, 0.08), (0.5, 0.2, 0.1), 0.05))
    q_fire = quad('dust', mat_dust('fire', (0.2, 0.05, 0.01), (1.0, 0.20, 0.025), 5.0))
    q_cloud = quad('dust', mat_dust('cloud', (0.75, 0.62, 0.56), (1.0, 0.72, 0.58), 0.55))

    def puffs(me, emit, interval, life, size, alpha, seed, active=(-1e9, 1e9), rise=0.012, spread=0.15):
        """Sürekli kaynak: emit(t) → konum. Nesneler döngüsel olarak yeniden kullanılır."""
        K = int(math.ceil(life / interval))
        for k in range(K):
            def info(f, k=k):
                t = T(f)
                j = math.floor((t / interval - k) / K)
                born = (j * K + k) * interval
                return t - born, born, random.Random(seed * 7919 + j * K + k)

            def fn(f):
                a, born, r = info(f)
                p = Vector(emit(born)) + Vector((r.uniform(-1, 1), r.uniform(-1, 1), 0)) * spread + Vector((0, 0, 0.10 + rise * a))
                p += Vector((r.uniform(-.006, .006), r.uniform(-.006, .006), 0)) * a
                return p, (cam(f) - p).to_track_quat('Z', 'Y')

            def st(f):
                a, born, r = info(f)
                if not active[0] <= born <= active[1]:
                    return False, 1.0, 0.0
                u = min(a / life, 1.0)
                near = min(1.0, max(0.0, (cam(f) - fn(f)[0]).length - 0.5) / 0.9)     # merceğe yapışan puf sönsün
                return True, size * (0.35 + 0.9 * u ** 0.6) * r.uniform(0.8, 1.2), alpha * min(1, u * 6) * (1 - u) ** 1.3 * near
            movers.append(Mover(link('dust', me, False), fn, st))

    def burst(me, origin, t0, count, life, size, alpha, speed, seed, up=0.6):
        for k in range(count):
            r = random.Random(seed * 131 + k)
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.3, 0.6) * up)).normalized() * speed * r.uniform(0.3, 1.1)
            lf = life * r.uniform(0.6, 1.0)

            def fn(f, v=v, lf=lf):
                a = min(max(T(f) - t0, 0.0), lf) / beats.UPS
                p = origin + v * (1 - math.exp(-a * 3.2)) / 3.2 + Vector((0, 0, 0.35 * a))
                p.z = max(p.z, 0.15)
                return p, (cam(f) - p).to_track_quat('Z', 'Y')

            def st(f, lf=lf, sz=size * r.uniform(0.6, 1.2)):
                u = (T(f) - t0) / lf
                if not 0 <= u < 1:
                    return False, 1.0, 0.0
                return True, sz * (0.35 + 1.0 * u ** 0.45), alpha * min(1, u * 14) * (1 - u) ** 1.2
            movers.append(Mover(link('dust', me, False), fn, st))
    for i, (h, t0, t1) in enumerate(army['horses']):
        act = (t0, t1) if t1 < 1e9 else (t0, 1e9)
        puffs(q_dust, lambda t, h=h: h.root(t)[:3], 6, 28, 0.75, 0.5, 300 + i, act)
    for i, d in enumerate(army['duels']):
        puffs(q_dust, lambda t, d=d: (d['x'], d['y'], 0.0), 20, 40, 0.62, 0.42, 500 + i, (-1e9, d['end']))
    for k, (x, y, t) in enumerate(army['deaths']):
        burst(q_dust, Vector((x, y, 0.15)), t + 14, 4, 34, 0.7, 0.55, 1.2, 700 + k)
    burst(q_dust, Vector((*CLASH_AT, 0.2)), t_cl, 12, 40, 1.0, 0.5, 2.6, 750)

    # ------------------------------------------------ kule yıkımı (BLAST)
    tb = T(beats.BLAST)
    tx, ty = TOWER2
    tw = place_tower('red', 4, 'intact', tx, ty, math.radians(-62))
    bpy.context.view_layer.update()
    whole = [o for o in tw.all_objects if o.type in ('MESH', 'LIGHT')]
    still, chunks = split_tower([o for o in whole if o.type == 'MESH'], coll)
    army['swap'] = (whole, still)
    imp = Vector((tx + 0.25, ty + 0.7, 3.1))
    drift = Vector((-0.35, -1.0, 0)).normalized()
    for ob, c, rad in chunks:
        r = random.Random(int(c.x * 977 + c.y * 331 + c.z * 71) & 0xffff)
        away = (c - imp)
        near = math.exp(-away.length / 1.1)
        v = away.normalized() * (1.0 + 6.5 * near) * r.uniform(0.6, 1.2) + drift * (1.2 + 2.0 * near) + Vector((0, 0, r.uniform(0.4, 1.6) + 4.2 * near))
        v += Vector((r.gauss(0, .5), r.gauss(0, .5), 0))
        delay = (1 - near) * r.uniform(0, 7) / beats.UPS
        g = 8.0
        rest = min(rad * 0.45, 0.35) + 0.03
        tl = (v.z + math.sqrt(max(v.z ** 2 + 2 * g * (c.z - rest), 0.0))) / g
        axis, spin = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized(), r.uniform(2, 11) / (0.6 + rad)

        def fn(f, c=c, v=v, tl=tl, axis=axis, spin=spin, delay=delay, rest=rest):
            s = max((T(f) - tb) / beats.UPS - delay, 0.0)
            a = min(s, tl)
            p = c + v * a - Vector((0, 0, 0.5 * g * a * a))
            ang = spin * a
            if s > tl:                  # yere değdi: kısa sekme ve sürtünme
                e = min((s - tl) / 0.45, 1.0)
                p += Vector((v.x, v.y, 0)) * 0.12 * (1 - (1 - e) ** 2) + Vector((0, 0, 0.16 * math.sin(math.pi * e)))
                p.z = max(p.z, rest)
                ang += spin * 0.18 * (1 - (1 - e) ** 2)
            return p, Quaternion(axis, ang)
        movers.append(Mover(ob, fn, lambda f: (f >= beats.BLAST, 1.0, 1.0)))
    burst(q_fire, imp, tb, 16, 15, 1.15, 1.0, 5.5, 801, 1.0)
    burst(q_smoke, imp, tb + 1, 18, 60, 1.5, 0.75, 4.2, 802, 1.0)
    burst(q_dust, Vector((tx, ty, 0.5)), tb + 8, 26, 75, 1.7, 0.7, 4.5, 803)
    spark_pool(90, imp, [tb], 8.5, 804, life=26.0, size=1.1)
    puffs(q_smoke, lambda t: (tx, ty, 1.0), 6, 90, 1.3, 0.5, 805, (tb + 12, 1e9), rise=0.055, spread=0.5)
    puffs(q_fire, lambda t: (tx, ty, 0.9), 4, 14, 0.5, 0.9, 806, (tb + 4, 1e9), rise=0.035, spread=0.6)
    fl = bpy.data.lights.new('blast', 'POINT')
    fl.color, fl.shadow_soft_size = (1.0, 0.42, 0.12), 0.6
    flo = bpy.data.objects.new('blast', fl)
    flo.location = imp + Vector((0.6, 0.8, 0.2))
    coll.objects.link(flo)

    def flash(f):
        a = T(f) - tb
        fl.energy = 0.0 if a < 0 else 1300 * math.exp(-a / 2.5) + 170 * (1 + 0.25 * math.sin(f * 2.1) + 0.2 * math.sin(f * 3.7))
    army['flash'] = flash
    # yanan gülle
    mb = MB()
    mb.rock((0, 0, 0), (0.24, 0.22, 0.23), (0.10, 0.085, 0.08), 'rock', 2, random.Random(4))
    b_me = temp_mesh(mb, 'boulder_src')
    b_at = parabola(Vector((-3.5, 37.0, 4.0)), imp, 5.0)
    b_s = lambda f: min(max((f - (beats.BLAST - 46)) / 46.0, 0.0), 1.0)
    movers.append(Mover(link('boulder', b_me), lambda f: (b_at(b_s(f))[0], Quaternion(Vector((1, 0.3, 0)).normalized(), f * 0.3)),
                        lambda f: (beats.BLAST - 46 <= f < beats.BLAST, 1.0, 1.0)))
    for k in range(16):
        def trail(f, k=k):
            p = b_at(b_s(f - 0.55 * k))[0]
            return p, (cam(f) - p).to_track_quat('Z', 'Y')
        movers.append(Mover(link('dust', q_fire if k < 9 else q_smoke, False), trail,
                            lambda f, k=k: (beats.BLAST - 44 <= f < beats.BLAST, 0.42 - 0.012 * k + (0.2 if k >= 9 else 0), (1 - k / 17.0) * (1.0 if k < 9 else 0.5))))

    # ------------------------------------------------ bulut geçişi (SWAP): kamerayla birlikte, merceğe dik
    sw = beats.SWAP
    for k in range(9):
        r = random.Random(900 + k)
        ox, oy, dz = r.uniform(-1.6, 1.6), r.uniform(-2.8, 2.8), 2.2 + 0.28 * k

        def cfn(f, ox=ox, oy=oy, dz=dz):
            p, q, lens, _ = army['drone'].at(f)
            w = (f - sw) / 9.0
            return p + q @ Vector((ox - w * 1.5 * (1 if ox > 0 else -1) * 0.6, oy - w * 2.2, -dz)), q
        movers.append(Mover(link('dust', q_cloud, False), cfn,
                            lambda f: (abs(f - sw) < 10, 2.9, min(1.0, 2.4 * max(0.0, 1 - abs(f - sw) / 10.0) ** 1.4)), real=True))
    army['cloud'] = lambda f: max(0.0, 1 - abs(f - sw + 0.35) / 4.0)
    print('FX', len(movers), 'nesne')
    return movers
