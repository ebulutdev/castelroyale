# Hikâye motoru (1/2): yeni duruşlar, birlik çeşitleri, yüz kişilik kalabalık, davranış kısaltmaları.

# ---------------------------------------------------------------- yeni duruşlar
def _stance(P, k, px=0.0):
    """k: 1 = tek diz yerde, 0 = ayakta"""
    zp = lerp(HZ - 0.03, 0.262, k)
    P.loc('pelvis', x=px, z=zp)
    plant_legs(P, {'L': (-0.095, lerp(0.07, 0.15, k), ANK_H, 0.0), 'R': (0.095, lerp(-0.07, -0.20, k), lerp(ANK_H, 0.075, k), -1.15 * k)}, (px, 0.0, zp), (0, 0, 0))


def p_kneel(P, f, n, st):
    b = math.sin(2 * math.pi * f / n)
    _stance(P, 1.0)
    P.rot('spine', x=-0.42 + 0.05 * b)
    P.rot('head', x=-0.42 + 0.04 * b, z=0.05 * b)
    P.rot('shR', x=0.62 + 0.03 * b, y=-0.28)
    P.rot('elR', x=0.35)
    P.rot('wrR', x=-1.75)
    P.rot('shL', x=0.55 - 0.04 * b, y=0.12)
    P.rot('elL', x=0.75)
    cape_sway(P, back=0.05)


def p_rise(P, f, n, st):
    """Dizden kalkış: önce baş kalkar, sonra gövde, en sonda kılıç savunmaya gelir."""
    t = f / (n - 1)
    hd, bd, ar = smooth(t / 0.45), smooth((t - 0.15) / 0.7), smooth((t - 0.45) / 0.55)
    _stance(P, 1 - bd)
    P.rot('spine', x=lerp(-0.42, -0.06, bd), z=-0.25 * ar)
    P.rot('head', x=lerp(-0.42, 0.12, hd), z=0.22 * ar)
    P.rot('shR', x=lerp(0.62, 0.95, ar), y=-0.28)
    P.rot('elR', x=lerp(0.35, 1.15, ar))
    P.rot('wrR', x=lerp(-1.75, -0.75, ar))
    P.rot('shL', x=0.55, y=0.12)
    P.rot('elL', x=0.8)
    cape_sway(P, back=0.05 + 0.3 * math.sin(math.pi * t))


def p_cheer(P, f, n, st):
    b = 0.5 + 0.5 * math.sin(2 * math.pi * f / n)
    _stance(P, 0.0)
    P.rot('spine', x=0.06 + 0.05 * b)
    P.rot('head', x=0.16 + 0.08 * b)
    P.rot('shR', x=2.45 + 0.35 * b, y=0.34)
    P.rot('elR', x=0.50 - 0.40 * b)
    P.rot('wrR', x=-1.55 + 0.10 * b)
    P.rot('shL', x=0.55 + 0.1 * b, y=0.15)
    P.rot('elL', x=1.0)
    cape_sway(P, back=0.1 + 0.08 * b)


def p_raise(P, f, n, st):
    """İki elle kılıcı başının üstüne kaldırır (infaz / işaret)."""
    k = smooth(f / (n - 1))
    _stance(P, 0.0)
    P.rot('spine', x=lerp(-0.04, 0.14, k))
    P.rot('head', x=lerp(0.0, -0.12, k))
    P.rot('shR', x=lerp(0.5, 2.80, k), y=lerp(-0.2, -0.05, k))
    P.rot('elR', x=lerp(0.6, 0.42, k))
    P.rot('wrR', x=lerp(-1.0, -0.10, k))
    P.rot('shL', x=lerp(0.5, 2.62, k), y=lerp(0.15, -0.10, k))
    P.rot('elL', x=lerp(0.9, 0.62, k))
    cape_sway(P, back=0.05 + 0.1 * k)


def p_offer(P, f, n, st):
    """Yenilene el uzatır."""
    b = math.sin(2 * math.pi * f / n)
    _stance(P, 0.12)
    P.rot('spine', x=-0.26 + 0.02 * b, z=0.22)
    P.rot('head', x=-0.10)
    P.rot('shL', x=1.28 + 0.02 * b, y=-0.10)
    P.rot('elL', x=0.05)
    P.rot('shR', x=0.1, y=-0.15)
    P.rot('elR', x=0.25)
    cape_sway(P, back=0.06)


def p_take(P, f, n, st):
    """Diz üstünde, uzatılan ele uzanır."""
    b = math.sin(2 * math.pi * f / n)
    _stance(P, 1.0)
    P.rot('spine', x=-0.12, z=0.15)
    P.rot('head', x=0.22)
    P.rot('shL', x=1.75 + 0.02 * b, y=-0.30)
    P.rot('elL', x=0.05)
    P.rot('shR', x=0.35, y=-0.15)
    P.rot('elR', x=0.5)


def p_kcheer(P, f, n):
    k_idle(P, f, n)
    b = 0.5 + 0.5 * math.sin(2 * math.pi * f / n)
    P.rot('r_shR', x=2.5 + 0.4 * b, y=-0.2)
    P.rot('r_elR', x=0.5 - 0.35 * b)
    P.rot('r_wrR', x=-1.5)
    P.rot('r_wrR', x=-0.35)


_unit_table0 = unit_table


def unit_table():
    U = _unit_table0()
    new = {'kneel': (H(p_kneel, 'sword'), 8, True, 6, None), 'rise': (H(p_rise, 'sword'), 12, False, 12, None), 'cheer': (H(p_cheer, 'sword'), 8, True, 10, None),
           'offer': (H(p_offer, 'sword'), 8, True, 6, None), 'raise': (H(p_raise, 'sword'), 10, False, 10, None), 'take': (H(p_take, 'sword'), 8, True, 6, None), 'block': (H(t_block, 'sword'), 10, True, 14, 5)}
    base = dict(human_anims('sword', (H(h_whirl, 'sword'), 10, False, 16, 5)), **new)
    for team in ('red', 'blue'):
        hero = soldier_cfg(team)
        hero.update(itemL=None, cape=TEAM[team]['cloth'], cape_trim=GOLD, trim=GOLD, blade=0.52)
        champ = knight_cfg(team)
        champ.update(pre='', itemL=None, blade=0.60)
        shield = knight_cfg(team)
        shield.update(pre='')
        for nm, cfg in (('hero_', hero), ('champ_', champ), ('champs_', shield)):
            U[nm + team] = (mk_human(cfg), base, 2.2, 1.8)
        U['soldier_' + team] = (U['soldier_' + team][0], dict(U['soldier_' + team][1], **new), 2.2, 1.8)
        U['knight_' + team] = (U['knight_' + team][0], dict(U['knight_' + team][1], cheer=(p_kcheer, 8, True, 10, None)), 2.0, 1.6)
        for w in ('miner_', 'cook_'):
            wk = U[w + team][1]['work']
            U[w + team] = (U[w + team][0], dict(U[w + team][1], run=(H(h_run, 'ladle'), RUN['n'], True, RUN['fps'], None),
                                                attack=(wk[0], wk[1], True, 14, 4), cheer=new['cheer'], death=(H(h_death, 'ladle'), 12, False, 12, None)), 2.0, 1.65)
    return U


def z_at(x, y):
    return float(relief(np.array([x]), np.array([y]))[0])


def facing(x, y, tx, ty):
    """(x, y)'den (tx, ty)'ye bakan gövde açısı"""
    return math.atan2(-(tx - x), ty - y)


def orb(c, r, a, z):
    """c çevresinde a derecede nokta"""
    a = math.radians(a)
    return Vector((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, z))


def V3(*a):
    return Vector(a)


# ---------------------------------------------------------------- kalabalık
LOD_N = 12


class Crowd:
    """Uzak askerler: her (tip, klip, faz) için birleştirilmiş, seyreltilmiş tek mesh. Kişi başına 1 nesne."""

    def __init__(self, coll, ratio=0.30):
        self.coll, self.ratio, self.parts, self.cache, self.units = coll, ratio, {}, {}, []

    def _parts(self, tpl):
        ps = []
        for me in tpl.meshes:
            o = bpy.data.objects.new('lod', me)
            self.coll.objects.link(o)
            if len(me.polygons) > 60:
                o.modifiers.new('d', 'DECIMATE').ratio = self.ratio
            bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get()
            m = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
            bpy.data.objects.remove(o)
            nv, nl, nf = len(m.vertices), len(m.loops), len(m.polygons)
            co, vi, lt, mi, sm, col = np.zeros(nv * 3), np.zeros(nl, int), np.zeros(nf, int), np.zeros(nf, int), np.zeros(nf, bool), np.ones(nl * 4)
            m.vertices.foreach_get('co', co)
            m.loops.foreach_get('vertex_index', vi)
            m.polygons.foreach_get('loop_total', lt)
            m.polygons.foreach_get('material_index', mi)
            m.polygons.foreach_get('use_smooth', sm)
            ca = m.color_attributes.get('Col')
            if ca and ca.domain == 'CORNER':
                ca.data.foreach_get('color', col)
            elif ca:
                c = np.ones(nv * 4)
                ca.data.foreach_get('color', c)
                col = c.reshape(-1, 4)[vi].ravel()
            ps.append((co.reshape(-1, 3), vi, lt, mi, sm, col, list(m.materials)))
        return ps

    def lod(self, tpl, cn, k):
        key = (tpl.name, cn, k)
        if key in self.cache:
            return self.cache[key]
        if tpl.name not in self.parts:
            self.parts[tpl.name] = self._parts(tpl)
        c = tpl.clips[cn]
        s = int(round(k / LOD_N * CLIP_SAMPLES)) if c['loop'] else int(round(k / (LOD_N - 1) * (CLIP_SAMPLES - 1)))
        s = min(s, CLIP_SAMPLES - 1)
        V, VI, LT, MI, SM, C, mats, off = [], [], [], [], [], [], [], 0
        for i, (co, vi, lt, mi, sm, col, pm) in enumerate(self.parts[tpl.name]):
            if not c['vis'][s, i]:
                continue
            R = np.array(Quaternion(c['quat'][s, i]).to_matrix())
            V.append(co @ R.T + c['loc'][s, i])
            VI.append(vi + off)
            off += len(co)
            LT.append(lt)
            mp = []
            for m in pm:
                if m not in mats:
                    mats.append(m)
                mp.append(mats.index(m))
            MI.append(np.array(mp or [0])[np.minimum(mi, max(len(mp) - 1, 0))])
            SM.append(sm)
            C.append(col)
        V, VI, LT = np.concatenate(V), np.concatenate(VI), np.concatenate(LT)
        me = bpy.data.meshes.new(f'crowd_{tpl.name}_{cn}_{k}')
        me.vertices.add(len(V))
        me.vertices.foreach_set('co', V.ravel())
        me.loops.add(len(VI))
        me.loops.foreach_set('vertex_index', VI)
        me.polygons.add(len(LT))
        me.polygons.foreach_set('loop_start', np.r_[0, np.cumsum(LT)[:-1]])
        for m in mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', np.concatenate(MI))
        me.polygons.foreach_set('use_smooth', np.concatenate(SM))
        me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.concatenate(C))
        me.update(calc_edges=True)
        me.use_fake_user = True
        self.cache[key] = me
        return me

    def add(self, tpl, brain, scale=1.0):
        o = bpy.data.objects.new('crowd', self.lod(tpl, list(tpl.clips)[0], 0))
        o.scale = (scale,) * 3
        self.coll.objects.link(o)
        u = CrowdUnit(self, tpl, brain, o)
        self.units.append(u)
        return u


class CrowdUnit:
    def __init__(self, crowd, tpl, brain, ob):
        self.crowd, self.tpl, self.brain, self.ob, self.win = crowd, tpl, brain, ob, (-1e9, 1e9)

    def root(self, t):
        return self.brain(t)[:4]

    def xf(self, t):
        x, y, z, yaw, _ = self.brain(t)
        return (x, y, z), (math.cos(yaw / 2), 0, 0, math.sin(yaw / 2))

    def set_static(self, t):
        cn, ph, _ = max(self.brain(t)[4], key=lambda m: m[2])
        lp = self.tpl.clips[cn]['loop']
        k = int(round((ph % 1.0) * LOD_N)) % LOD_N if lp else int(round(min(max(ph, 0), 1) * (LOD_N - 1)))
        me = self.crowd.lod(self.tpl, cn, k)
        if self.ob.data is not me:
            self.ob.data = me
        self.ob.hide_render = not self.win[0] <= t < self.win[1]


# ---------------------------------------------------------------- davranış kısaltmaları
class Chain:
    """Beyinleri zaman sırasıyla bağlar: [(t0, beyin)]; duruşlar 7 birimde karışır."""

    def __init__(self, parts):
        self.parts = parts

    def __call__(self, t):
        i = 0
        while i + 1 < len(self.parts) and t >= self.parts[i + 1][0]:
            i += 1
        x, y, z, yaw, mix = self.parts[i][1](t)
        w = smooth((t - self.parts[i][0]) / 7.0) if i else 1.0
        if w < 1:
            _, _, _, pyaw, pm = self.parts[i - 1][1](t)
            yaw = pyaw + ((yaw - pyaw + math.pi) % (2 * math.pi) - math.pi) * w
            mix = [(c, p, k * (1 - w)) for c, p, k in pm] + [(c, p, k * w) for c, p, k in mix]
        return x, y, z, yaw, mix


def LOOP(t, clip, cyc=44, ph0=0.0, **k):
    return (t, 'loop', dict(clip=clip, cyc=cyc, ph0=ph0, **k))


def ONCE(t, clip, dur, ph0=0.0, **k):
    return (t, 'once', dict(clip=clip, dur=dur, ph0=ph0, **k))


def HOLD(t, clip, ph, **k):
    return (t, 'once', dict(clip=clip, dur=1e9, ph0=ph, **k))


def RUNS(t, v, ph0=0.0, **k):
    return (t, 'loop', run_seg(v=v, ph0=ph0, **k))


def GAL(t, v, ph0=0.0, **k):
    return (t, 'loop', gallop(v=v, ph0=ph0, **k))


def WALK_(t, v, ph0=0.0, back=False, **k):
    c = 0.95 / max(v, 0.1) * 21.0
    return (t, 'loop', dict(clip='walk', v=v, cyc=-c if back else c, ph0=ph0, **k))


def DIE(t, v, d, fly=20.0, dur=26.0):
    """Savrularak ölüm: havada uçar, yere düşünce durur. d: savrulma yönü (gövde açısı)"""
    return [ONCE(t, 'death', dur, v=v, dir=d), ONCE(t + fly, 'death', dur, fly / dur, dir=d)]
