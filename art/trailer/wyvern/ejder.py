# Wyvern: heykel.py ağını iskelete bağlar, kanat zarlarını kareye özel kurar, malzemeleri verir. (Blender içinde çalışır)
import bpy, math, os, sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(D, '..', 'krallik'))
import malzeme as ML
TAU = 2 * math.pi
V = lambda *a: np.array(a, float)
nz = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def ss(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def rot(ax, a):
    """eksen-açı → 3x3"""
    x, y, z = nz(np.asarray(ax, float))
    c, s = math.cos(a), math.sin(a)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


Rx, Ry, Rz = (lambda a: rot((1, 0, 0), a)), (lambda a: rot((0, 1, 0), a)), (lambda a: rot((0, 0, 1), a))
PAR = {'gogus': 'govde', 'legen': 'govde', 'boyun0': 'gogus', 'boyun1': 'boyun0', 'boyun2': 'boyun1', 'boyun3': 'boyun2', 'boyun4': 'boyun3', 'kafa': 'boyun4', 'cene': 'kafa', 'kuyruk0': 'legen'}
PAR.update({f'kuyruk{i}': f'kuyruk{i - 1}' for i in range(1, 10)})
for s_ in 'RL':
    PAR.update({'uyluk' + s_: 'legen', 'baldir' + s_: 'uyluk' + s_, 'tarak' + s_: 'baldir' + s_, 'parmak' + s_: 'tarak' + s_, 'kol' + s_: 'gogus', 'onkol' + s_: 'kol' + s_})
FL = (5.1, 5.35, 4.75, 4.1)          # parmak boyları: 1 = ön kenar
FA = (0., .30, .63, 1.)              # yelpaze içindeki açı payı
FR = (.105, .088, .080, .076)


class Wing:
    """Kanat duruşu, göğüs yerelinde sağ taraf vektörleri: ua üst kol, fa ön kol, e1 ön parmak, e2 yelpazenin açıldığı yön"""
    __slots__ = ('ua', 'fa', 'e1', 'e2', 'spread', 'curl', 'bil', 'n')

    def __init__(s, ua, fa, e1, e2, spread=1.5, curl=0., bil=.35):
        s.ua, s.fa, s.e1 = (nz(np.asarray(x, float)) for x in (ua, fa, e1))
        e2 = np.asarray(e2, float)
        s.e2 = nz(e2 - s.e1 * (e2 @ s.e1))
        s.spread, s.curl, s.bil = spread, curl, bil

    def mix(s, o, w):
        L = lambda a, b: a * (1 - w) + b * w
        return Wing(L(s.ua, o.ua), L(s.fa, o.fa), L(s.e1, o.e1), L(s.e2, o.e2), L(s.spread, o.spread), L(s.curl, o.curl), L(s.bil, o.bil))


def dirv(el, sw):
    """yükselme el, öne süpürme sw (sağ kanat)"""
    return V(math.cos(el) * math.cos(sw), math.cos(el) * math.sin(sw), math.sin(el))


def flap(ph, amp=1., glide=0.):
    """ph 0..1: 0 = en üst, .5 = en alt. Kol → ön kol → el gecikmeli; yukarı çıkarken dirsek ve bilek toplanır"""
    a = lambda d: math.cos(TAU * (ph - d))
    up = max(0., -math.sin(TAU * (ph - .08))) ** 1.3 * amp      # yukarı vuruş payı
    dn = max(0., math.sin(TAU * (ph - .06))) * amp
    e_a = .16 + .62 * amp * a(0)
    e_f = .06 + .78 * amp * a(.055) - .30 * up
    e_h = -.02 + .95 * amp * a(.125) - .55 * up
    sw_u, sw_f, sw_h = -.16 + .10 * dn, .30 - .10 * up, -.10 - .62 * up + .10 * dn
    e1 = dirv(e_h, sw_h)
    tw = .20 * dn - .25 * up                                      # hücum açısı: aşağı vuruşta arka kenar yukarı
    e2 = V(0, -1, .12 + tw)
    return Wing(dirv(e_a, sw_u), dirv(e_f, sw_f), e1, e2, 1.62 - .45 * up, .10 * dn - .22 * up, .42 * dn - .30 * up + .16)


GLIDE = Wing(dirv(.24, -.10), dirv(.10, .26), dirv(.02, -.12), (0, -1, .14), 1.62, .06, .30)
FREN = Wing(dirv(.62, -.18), dirv(.72, .30), dirv(.70, .10), (.35, -.55, -.75), 1.70, .12, .75)              # iniş freni: yukarı ve öne kepçe
DIKILI = Wing((.80, .36, .10), (.42, .40, -.81), (.50, -.05, .86), (.78, -.55, -.10), 1.50, -.10, .42)        # bilek mahmuzu yerde, yelpaze yukarı-dışa
KUBBE = Wing(dirv(.55, -.05), dirv(.72, .20), dirv(.58, .05), (.25, -.62, -.62), 1.78, .05, .55)               # kükreme: iki kanat gökte açık


class Pose:
    """gövde: konum + dönüş (3x3). boyun/kuyruk: eklem başına (yukarı-aşağı, sağ-sol, burulma) radyan"""

    def __init__(s):
        s.p, s.R, s.sc = V(0, 0, 0), np.eye(3), 1.0
        s.gogus, s.legen = (0, 0, 0), (0, 0, 0)
        s.boyun = np.zeros((5, 3))
        s.kafa, s.cene = (0, 0, 0), .04
        s.kuyruk = np.zeros((10, 3))
        s.wR = s.wL = GLIDE
        s.leg = {'R': (0, 0, 0, 0, 0), 'L': (0, 0, 0, 0, 0)}      # uyluk, baldır, tarak, parmak (x ekseni), uyluk dışa (y ekseni)


eul = lambda e: Rz(e[1]) @ Rx(e[0]) @ Ry(e[2])


class Wyvern:
    def __init__(self, npz, damar, coll):
        z = np.load(npz)
        self.z = {k: z[k] for k in z.files}
        z = self.z
        self.B = [str(b) for b in z['bones']]
        self.BI = {b: i for i, b in enumerate(self.B)}
        self.J = z['J'].astype(float)
        self.mats()
        nb = len(self.B)
        one = lambda b, n: np.eye(nb, dtype=np.float32)[np.full(n, self.BI[b])]
        # tek ağ: gövde + kafa + çene + boynuz + göz + dil → malzeme sırası
        parts = [(z['v'], z['f'], z['w'], 0), (z['kv'], z['kf'], one('kafa', len(z['kv'])), 1), (z['cv'], z['cf'], one('cene', len(z['cv'])), 1),
                 (z['hv'], z['hf'], z['hw'], None), (z['ev'], z['ef'], one('kafa', len(z['ev'])), 5), (z['tv'], z['tf'], one('cene', len(z['tv'])), 6)]
        # kafa tabanı boynun son kemiğiyle yumuşak karışsın
        k0 = self.J[self.BI['kafa']]
        wk = parts[1][2]
        f_ = ss(.25, -.30, z['kv'][:, 1] - k0[1])[:, None].astype(np.float32) * .85
        wk[:] = wk * (1 - f_) + one('boyun4', 1) * f_
        Vs, Fs, Ws, Ms, Us, o = [], [], [], [], [], 0
        for v, f, w, m in parts:
            if f.shape[1] == 3:
                f = np.c_[f, f[:, 0]]
            Vs.append(v)
            Fs.append(f + o)
            Ws.append(w)
            Ms.append(np.full(len(f), m) if m is not None else z['hm'] + 2)
            Us.append(z['hu'] if m is None else z['en'][:, :2] * .5 + .5 if m == 5 else np.zeros((len(v), 2), np.float32))
            o += len(v)
        self.rest, F, W = np.concatenate(Vs).astype(np.float32), np.concatenate(Fs), np.concatenate(Ws)
        me = ML.to_mesh('wyvern', self.rest, F, np.concatenate(Ms), self.M, self.rest, np.concatenate(Us), smooth=True, sharp=0)
        self.idx = [(b, *(lambda i: (i, W[i, b][:, None], self.rest[i]))(np.flatnonzero(W[:, b] > 0))) for b in range(nb) if (W[:, b] > 0).any()]
        self.o = bpy.data.objects.new('wyvern', me)
        coll.objects.link(self.o)
        self._keys(self.o, len(self.rest))
        self.wing_topology(coll)

    @staticmethod
    def _keys(o, n):
        """iki şekil anahtarı: kare başı ve sonu → gerçek deformasyon bulanıklığı"""
        o.shape_key_add(name='a')
        o.shape_key_add(name='b')
        o.cycles.use_deform_motion = True

    # ---------------------------------------------------------------- iskelet
    def solve(self, P):
        J, BI = self.J, self.BI
        L = {'govde': P.R * P.sc, 'gogus': eul(P.gogus), 'legen': eul(P.legen), 'kafa': eul(P.kafa), 'cene': Rx(-P.cene)}
        for i in range(5):
            L[f'boyun{i}'] = eul(P.boyun[i])
        for i in range(10):
            L[f'kuyruk{i}'] = eul(P.kuyruk[i])
        for s, q in (('R', 1), ('L', -1)):
            a = P.leg[s]
            L['uyluk' + s] = Ry(-q * a[4]) @ Rx(a[0])
            L['baldir' + s], L['tarak' + s], L['parmak' + s] = Rx(a[1]), Rx(a[2]), Rx(a[3])
        T = {}
        for b in self.B:
            if b.startswith(('kol', 'onkol')):
                continue
            if b == 'govde':
                T[b] = (L[b], np.asarray(P.p, float))
                continue
            Rp, tp = T[PAR[b]]
            j, jp = J[BI[b]], J[BI[PAR[b]]]
            T[b] = (Rp @ L[b], tp + Rp @ (j - jp))
        # kollar: hedef yönlere döndürülür
        self.wf = {}
        Rg, tg = T['gogus']
        for s, q, w in (('R', 1, P.wR), ('L', -1, P.wL)):
            m = np.array((q, 1, 1.))
            S = tg + Rg @ (J[BI['kol' + s]] - J[BI['gogus']])
            up0 = np.cross(w.e1, w.e2)          # sağ kanatta: e1 (dışa) x e2 (geriye) = -z → ters çevir
            up0 = -nz(up0)
            la = (6.02 - 3.02, 3.02 - .82)
            fr = {}
            for nm, d in (('kol', w.ua), ('onkol', w.fa)):
                y = nz(np.cross(up0 * .6 + V(0, 0, .4) + (0, .0, 0), d))
                zz = np.cross(d, y)
                A = np.stack([d, y, zz], 1)                       # sütunlar: x→d, y→öne, z→yukarı
                A = np.diag(m) @ A @ np.diag(m)                   # sol taraf aynası
                fr[nm] = Rg @ A
            T['kol' + s] = (fr['kol'], S)
            E = S + Rg @ (m * w.ua) * la[1]
            T['onkol' + s] = (fr['onkol'], E)
            Wr = E + Rg @ (m * w.fa) * la[0]
            self.wf[s] = (S, E, Wr, Rg @ np.diag(m), w)
        return T

    def verts(self, T):
        out = np.zeros_like(self.rest)
        for b, i, w, r in self.idx:
            R, t = T[self.B[b]]
            out[i] += w * ((r - self.J[b].astype(np.float32)) @ R.T.astype(np.float32) + t.astype(np.float32))
        return out

    # ---------------------------------------------------------------- kanat
    NU, NV, NT = 40, 56, 44

    def wing_topology(self, coll):
        nu, nv = self.NU, self.NV
        F, uv, mi, o = [], [], [], 0
        for p in range(4):
            u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing='ij')
            ix = np.arange(nu * nv).reshape(nu, nv)
            F.append(np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4) + o)
            uv.append(np.stack([(p + .004 + .992 * u) / 4, 1 - v], -1).reshape(-1, 2))
            mi.append(np.zeros(len(F[-1])))
            o += nu * nv
        # ön kol önündeki zar (propatagyum)
        u, v = np.meshgrid(np.linspace(0, 1, 24), np.linspace(0, 1, 10), indexing='ij')
        ix = np.arange(240).reshape(24, 10)
        F.append(np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4) + o)
        uv.append(np.stack([.02 + .2 * u, .97 - .3 * v], -1).reshape(-1, 2))
        mi.append(np.zeros(len(F[-1])))
        o += 240
        # parmak kemikleri (4) + başparmak mahmuzu: lofted tüp
        seg = 12
        for k in range(5):
            n = self.NT if k < 4 else 14
            ix = np.arange(n * seg).reshape(n, seg)
            j = np.roll(ix, -1, 1)
            F.append(np.stack([ix[:-1], j[:-1], j[1:], ix[1:]], -1).reshape(-1, 4) + o)
            t = np.linspace(0, 1, n)
            uv.append(np.stack(np.broadcast_arrays(t[:, None], np.arange(seg)[None] / seg), -1).reshape(-1, 2))
            f_ = np.full(len(F[-1]), 1)
            if k == 4:
                f_[:] = 2
            mi.append(f_)
            o += n * seg
        # parmak uçlarında kemik mahmuz (4)
        for k in range(4):
            ix = np.arange(8 * seg).reshape(8, seg)
            j = np.roll(ix, -1, 1)
            F.append(np.stack([ix[:-1], j[:-1], j[1:], ix[1:]], -1).reshape(-1, 4) + o)
            uv.append(np.stack(np.broadcast_arrays(np.linspace(0, 1, 8)[:, None], np.arange(seg)[None] / seg), -1).reshape(-1, 2))
            mi.append(np.full(len(F[-1]), 2))
            o += 8 * seg
        F = np.concatenate(F).astype(np.int32)
        self.wo = {}
        for s in 'RL':
            v0 = self.wing_verts(self.solve(Pose()), s)
            r0 = np.concatenate([np.asarray(v0, np.float32)])
            me = ML.to_mesh('kanat' + s, v0, F if s == 'R' else F[:, ::-1], np.concatenate(mi), [self.M_ZAR, self.M[0], self.M[2]], r0 * (1 if s == 'R' else -1, 1, 1), np.concatenate(uv), smooth=True, sharp=0)
            ob = bpy.data.objects.new('kanat' + s, me)
            coll.objects.link(ob)
            self._keys(ob, len(v0))
            self.wo[s] = ob

    def wing_verts(self, T, s, t=0.):
        S, E, Wr, B, w = self.wf[s]                # B: göğüs yerel (sağ) → dünya
        sc = np.linalg.norm(B[:, 1])
        S, E, Wr = (np.asarray(x) for x in (S, E, Wr))
        E = S + (E - S) * sc
        # not: kemik boyları ölçekli; solve ölçeksiz kabul eder (sc = 1)
        nu, nv = self.NU, self.NV
        nrm_h = np.cross(w.e1, w.e2) * -1           # el düzlemi üst normali (yerel)
        tips, ribs = [], []
        tv = np.linspace(0, 1, 64)
        for k in range(4):
            a = w.spread * FA[k]
            d = w.e1 * math.cos(a) + w.e2 * math.sin(a)
            side = -w.e1 * math.sin(a) + w.e2 * math.cos(a)
            c = w.curl * (1 + .35 * k)
            # üç boğumlu parmak: eklemlerde küçük kırılma + yay
            bend = -nrm_h[None] * (c * 1.0 * tv ** 2 + .035 * np.sin(tv * math.pi * 1.0))[:, None] + side[None] * (.10 * tv ** 2 * (1 if k < 3 else .4))[:, None]
            q = d[None] * tv[:, None] + bend
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
            q = q / L[-1] * FL[k]
            ribs.append(Wr + q @ B.T)
        out = []
        at = lambda r, v: np.stack([np.interp(v, tv, r[:, j]) for j in range(3)], -1)
        v = np.linspace(0, 1, nv)
        u = np.linspace(0, 1, nu)
        # gövde hattı
        J, BI = self.J, self.BI
        q_ = 1 if s == 'R' else -1
        bl = []
        for b, p in (('gogus', (.60, .95, .50)), ('govde', (.60, .35, .42)), ('govde', (.55, -.45, .32)), ('legen', (.50, -1.15, .22)), ('legen', (.42, -1.75, .12))):
            R, t0 = T[b]
            bl.append(t0 + R @ (np.array(p) * (q_, 1, 1) - J[BI[b]]))
        bl = np.array(bl)
        # panel 0: kol zarı (gövde ↔ parmak 4)
        arm = np.array([S, S + (E - S) * .5, E, E + (Wr - E) * .5, Wr])
        la = np.r_[0, np.cumsum(np.linalg.norm(np.diff(arm, axis=0), axis=1))]
        la /= la[-1]
        top = np.stack([np.interp(u, la, arm[:, j]) for j in range(3)], -1)
        hip, tip4 = bl[-1], ribs[3][-1]
        scal = .20 * np.sin(math.pi * u) ** .75
        mid_end = hip * (1 - u)[:, None] + tip4 * u[:, None]
        end = mid_end + (top - mid_end) * scal[:, None]
        side_b = np.stack([np.interp(v, np.linspace(0, 1, 5), bl[:, j]) for j in range(3)], -1)
        side_f = at(ribs[3], v)
        # Coons yaması
        P0 = top[:, None] * (1 - v)[None, :, None] + end[:, None] * v[None, :, None]
        P0 = P0 + (side_b - (top[0] * (1 - v)[:, None] + end[0] * v[:, None]))[None] * ((1 - u) ** 1.5)[:, None, None] \
             + (side_f - (top[-1] * (1 - v)[:, None] + end[-1] * v[:, None]))[None] * (u ** 1.5)[:, None, None]
        n0 = B @ nrm_h
        n0 = n0 / np.linalg.norm(n0)

        def bulge(P, k, amp):
            U, V_ = u[:, None], v[None]
            b = np.sin(math.pi * U) ** .8 * np.sin(math.pi * np.clip(V_ * .86 + .02, 0, 1)) ** .7
            # gerilme kırışıkları: arka kenara doğru ışınsal pili + titreşim
            fold = .040 * np.sin(U * TAU * (3.5 + k) + 1.7 * V_ + k) * V_ ** 1.3 * np.sin(math.pi * U) + .022 * np.sin(U * TAU * 9 + 3 * V_ * 4) * V_ ** 2 * np.sin(math.pi * U)
            flut = .05 * V_ ** 3 * np.sin(TAU * (t * 3.1 + U * 1.5 + k * .37)) * np.sin(math.pi * U)
            slack = 1 + 1.6 * (1 - min(1., w.spread / 1.55))
            h = w.bil * amp * b * 1.15 + (fold + flut) * slack
            du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1)
            n = nz(np.cross(du, dv))
            sg = np.sign((n * n0).sum(-1).mean()) or 1
            return P + n * sg * h[..., None]
        out.append(bulge(P0, 0, 1.25))
        for p in range(1, 4):
            a, b = ribs[4 - p], ribs[3 - p]                       # 4→3, 3→2, 2→1
            sc_ = (.26, .24, .17)[p - 1] * np.sin(math.pi * u) ** .8
            vv = v[None] * (1 - sc_[:, None])
            A = np.stack([np.interp(vv, tv, a[:, j]) for j in range(3)], -1)
            C = np.stack([np.interp(vv, tv, b[:, j]) for j in range(3)], -1)
            P1 = A * (1 - u)[:, None, None] + C * u[:, None, None]
            wd = np.linalg.norm(A - C, axis=-1).max() / 3.4
            out.append(bulge(P1, p, (1., .85, .6)[p - 1] * wd))
        # propatagyum: omuz önü ↔ dirsek ↔ bilek
        uu, vv = np.linspace(0, 1, 24), np.linspace(0, 1, 10)
        top2 = np.stack([np.interp(uu, la, arm[:, j]) for j in range(3)], -1)
        S2 = T['gogus'][1] + T['gogus'][0] @ (V(.55 * q_, 1.72, .45) - J[BI['gogus']])
        ch = S2 * (1 - uu)[:, None] + Wr * uu[:, None]
        ch = ch + (top2 - ch) * (.30 * np.sin(math.pi * uu))[:, None]
        P2 = top2[:, None] * (1 - vv)[None, :, None] + ch[:, None] * vv[None, :, None]
        P2 = P2 + n0 * (.10 * np.sin(math.pi * uu)[:, None] * np.sin(math.pi * vv)[None])[..., None]
        out.append(P2)
        # kemik tüpleri
        seg = 12
        ang = np.arange(seg) / seg * TAU

        def tube(C, r):
            d = nz(np.gradient(C, axis=0))
            s1 = nz(np.cross(d, np.broadcast_to(n0, d.shape)))
            s2 = np.cross(s1, d)
            return C[:, None] + (s1[:, None] * np.cos(ang)[None, :, None] + s2[:, None] * np.sin(ang)[None, :, None]) * r[:, None, None]
        tt = np.linspace(0, 1, self.NT)
        for k in range(4):
            r = FR[k] * (1 - .72 * tt) + .010
            for jn, am in ((.0, .55), (.36, .55), (.70, .45)):
                r = r * (1 + am * np.exp(-((tt - jn) / .022) ** 2))
            out.append(tube(at(ribs[k], tt), r))
        # başparmak mahmuzu: bilekten öne-aşağı kavisli, iri
        t3 = np.linspace(0, 1, 14)[:, None]
        # mahmuz yönü: ön koldan ileri taşar (yere saplanan uç)
        d0 = nz(w.fa * .75 - w.e2 * .55 + nrm_h * .15)
        d1 = nz(w.fa * .9 + nrm_h * -.45 + w.e2 * .1)
        C = np.cumsum(nz(d0 * (1 - t3) + d1 * t3), 0) * (.92 / 14)
        out.append(tube(Wr + (C - w.fa * .05) @ B.T, .105 * (1 - t3[:, 0]) ** .8 + .003))
        for k in range(4):
            e = ribs[k][-1]
            d = nz(ribs[k][-1] - ribs[k][-6])
            t4 = np.linspace(0, 1, 8)[:, None]
            C = e + d * (t4 * .34 - .05) - n0 * (.10 * t4 ** 2)
            out.append(tube(C, .036 * (1 - t4[:, 0]) ** .8 + .002))
        return np.concatenate([x.reshape(-1, 3) for x in out]).astype(np.float32)

    # ---------------------------------------------------------------- kareye yazma
    def write(self, Pa, Pb=None, t=0., dt=0.):
        """Pa: kare anı, Pb: deklanşör sonu"""
        for nm, P, tt in (('a', Pa, t), ('b', Pb or Pa, t + dt)):
            T = self.solve(P)
            v = self.verts(T).ravel()
            self.o.data.shape_keys.key_blocks[nm].points.foreach_set('co', v)
            if nm == 'a':
                self.o.data.vertices.foreach_set('co', v)
            for s in 'RL':
                w = self.wing_verts(T, s, tt).ravel()
                self.wo[s].data.shape_keys.key_blocks[nm].points.foreach_set('co', w)
                if nm == 'a':
                    self.wo[s].data.vertices.foreach_set('co', w)
            if nm == 'a':
                self.T = T
        for o in (self.o, *self.wo.values()):
            o.data.update()
            o.data.shape_keys.update_tag()

    def sub(self, u):
        """deklanşör içi konum 0..1"""
        for o in (self.o, *self.wo.values()):
            o.data.shape_keys.key_blocks['b'].value = u

    def at(self, b, p):
        """dinlenme uzayındaki noktanın dünya konumu"""
        R, t = self.T[b]
        return t + R @ (np.asarray(p, float) - self.J[self.BI[b]])

    # ---------------------------------------------------------------- malzemeler
    def mats(self):
        self.M = [self.m_deri('w_deri', False), self.m_deri('w_kafa', True), self.m_boynuz(), self.m_pence(), self.m_dis(), self.m_goz(), self.m_dil()]

    def m_deri(self, nm, head):
        n = ML.N(nm)
        p = n.attr('rest')
        s = n.sep(p)
        warp = n.vm('MULTIPLY_ADD', n.vm('SUBTRACT', n.noise(p, 2.2, 3, out=1), (.5, .5, .5)), (.10, .10, .10), p)
        up = n.sep(n.attr('rest_n'))[2] if False else None
        big = n.noise(p, .75, 5, .6)
        mid = n.noise(p, 4.5, 6, .65)
        fine = n.noise(p, 48, 4, .6)
        S1, S2 = ((17, 46) if head else (9.5, 30))

        def cell(scale, st=(1, .72, 1), rnd=.85):
            a = n.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
            b = n.n('ShaderNodeTexVoronoi', feature='F1')
            q = n.vm('MULTIPLY', warp, st)
            for x in (a, b):
                n.set(x.inputs['Vector'], q)
                x.inputs['Scale'].default_value = scale
                x.inputs['Randomness'].default_value = rnd
            return a.outputs[0], n.sep(b.outputs['Color'])[0]
        d1, c1 = cell(S1)
        d2, c2 = cell(S2)
        d3, c3 = cell(S2 * 2.6, rnd=1.)
        # sırt: iri pullar, karın: enine plakalar, araları ince pul
        z = n.math('ADD', s[2], n.math('MULTIPLY', n.math('SUBTRACT', big, .5), .7))
        # boyun yukarı kıvrıldığı için karın ölçüsü y'ye göre kaydırılır
        zc = n.math('SUBTRACT', z, n.math('MULTIPLY', n.math('MAXIMUM', n.math('SUBTRACT', s[1], 1.5), 0.), .50))
        belly = n.math('MULTIPLY', n.rng(zc, -.05, -.62), n.rng(n.math('ABSOLUTE', s[0]), .62, .34))
        back = n.rng(zc, -.10, .55)
        dome1 = n.rng(d1, 0., .16)
        dome2 = n.rng(d2, 0., .17)
        dome3 = n.rng(d3, 0., .20)
        h = n.math('ADD', n.math('MULTIPLY', n.mixf(back, dome2, dome1), 1.), n.math('MULTIPLY', dome2, .30))
        h = n.math('ADD', h, n.math('MULTIPLY', dome3, .16))
        ph = n.math('MULTIPLY_ADD', s[1], 5.2, n.math('MULTIPLY', n.math('SUBTRACT', mid, .5), .55))
        saw = n.math('FRACT', ph)
        plate = n.math('MULTIPLY', n.rng(saw, 0., .16), n.rng(saw, 1., .55, .55, 1.))
        if not head:
            h = n.mixf(belly, h, n.math('MULTIPLY_ADD', plate, 1.5, n.math('MULTIPLY', dome3, .18)))
        h = n.math('ADD', h, n.math('ADD', n.math('MULTIPLY', fine, .35), n.math('MULTIPLY', mid, .5)))
        # renk: gri-kahve sırt, koyu benekler, açık kum karın, oluklarda kir
        c = n.mix(n.rng(mid, .30, .72), (.060, .047, .037), (.150, .118, .090))
        c = n.mix(n.math('MULTIPLY', n.rng(big, .42, .66), .75), c, (.052, .054, .053))
        c = n.mix(1., c, n.mix(n.mixf(back, c2, c1), (.62, .62, .62), (1.38, 1.34, 1.28)), 'MULTIPLY')
        c = n.mix(n.math('MULTIPLY', n.rng(back, .62, 1.), .55), c, (.030, .027, .025))
        c = n.mix(n.math('MULTIPLY', belly, .72), c, n.mix(mid, (.21, .165, .118), (.34, .275, .20)))
        groove = n.math('SUBTRACT', 1., n.mixf(belly, n.mixf(back, dome2, dome1), n.rng(saw, 0., .13)))
        c = n.mix(n.math('MULTIPLY', groove, .55), c, (.018, .014, .012))
        edge = n.math('MULTIPLY', n.rng(dome1, .75, 1.), n.rng(n.noise(p, 20, 4), .48, .70))
        c = n.mix(n.math('MULTIPLY', edge, .32), c, (.27, .23, .185))        # aşınmış pul tepesi
        if head:                        # ağız içi ve dudak: koyu kırmızı
            ax = n.math('ABSOLUTE', s[0])
            j0 = self.J[self.BI['kafa']]
            yy, zz = n.math('SUBTRACT', s[1], j0[1]), n.math('SUBTRACT', s[2], j0[2])
            ic = n.math('MULTIPLY', n.rng(ax, .20, .16), n.math('MULTIPLY', n.rng(yy, .34, .46), n.math('MULTIPLY', n.rng(zz, -.105, -.125), n.rng(zz, -.31, -.29))))
            c = n.mix(n.math('MULTIPLY', ic, .9), c, (.20, .035, .028))
            goz = n.vm('LENGTH', n.vm('SUBTRACT', n.comb(ax, yy, zz), (.30, .668, .118)), out=1)
            c = n.mix(n.math('MULTIPLY', n.rng(goz, .17, .09), .85), c, (.012, .010, .009))
        ro = n.math('ADD', n.mixf(belly, n.rng(n.mixf(back, c2, c1), 0, 1, .34, .52, False), .50), n.math('MULTIPLY', n.math('SUBTRACT', fine, .5), .25))
        ro = n.math('ADD', ro, n.math('MULTIPLY', groove, .30), clamp=True)
        n.surf(c, ro, 0., n.bump(h, .85, .022 if head else .034), snow=0., spec=.55, sss=.06 if head else 0.)
        return n.m

    def m_boynuz(self):
        n = ML.N('w_boynuz')
        p, uv = n.attr('rest'), n.sep(n.attr('uv'))
        st = n.noise(n.comb(n.math('MULTIPLY', uv[0], 3.), n.math('MULTIPLY', uv[1], 5.), 0.), 7, 6, .7)
        c = n.mix(n.rng(uv[0], .02, .55), (.075, .058, .043), (.24, .195, .145))
        c = n.mix(n.rng(uv[0], .72, 1.), c, (.045, .036, .030))
        c = n.mix(n.math('MULTIPLY', n.rng(st, .45, .7), .6), c, (.035, .027, .021))
        n.surf(c, n.rng(st, .3, .7, .30, .55), 0., n.bump(st, .5, .006), snow=0., spec=.5)
        return n.m

    def m_pence(self):
        n = ML.N('w_pence')
        uv = n.sep(n.attr('uv'))
        st = n.noise(n.comb(n.math('MULTIPLY', uv[0], 2.), n.math('MULTIPLY', uv[1], 6.), 0.), 9, 5, .7)
        c = n.mix(n.rng(st, .4, .7), (.010, .009, .009), (.040, .034, .030))
        c = n.mix(n.math('MULTIPLY', n.rng(uv[0], .82, 1.), .5), c, (.16, .13, .10))
        n.surf(c, n.rng(st, .3, .7, .16, .38), 0., n.bump(st, .35, .004), snow=0., spec=.65, coat=.35)
        return n.m

    def m_dis(self):
        n = ML.N('w_dis')
        uv = n.sep(n.attr('uv'))
        st = n.noise(n.attr('rest'), 60, 4)
        c = n.mix(n.rng(uv[0], .0, .5), (.28, .17, .075), (.62, .53, .38))
        n.surf(n.mix(n.math('MULTIPLY', n.rng(st, .45, .7), .5), c, (.20, .12, .06)), .24, 0., snow=0., spec=.6, sss=.15)
        return n.m

    def m_goz(self):
        """sarı-kehribar iris, dikey yarık bebek"""
        n = ML.N('w_goz')
        uv = n.sep(n.attr('uv'))
        x = n.math('MULTIPLY_ADD', uv[0], 2., -1.)
        p = n.attr('rest')
        s = n.sep(p)
        j0 = self.J[self.BI['kafa']]
        y, z = n.math('DIVIDE', n.math('SUBTRACT', s[1], j0[1] + .690), .078), n.math('DIVIDE', n.math('SUBTRACT', s[2], j0[2] + .118), .078)
        r = n.vm('LENGTH', n.comb(y, z, 0.), out=1)
        ir = n.rng(r, .74, .66)
        slit = n.math('MULTIPLY', n.rng(n.math('ADD', n.math('ABSOLUTE', y), n.math('MULTIPLY', n.math('MULTIPLY', z, z), .22)), .15, .10), ir)
        fib = n.noise(n.comb(n.math('MULTIPLY', n.math('ARCTAN2', z, y), 4.), n.math('MULTIPLY', r, .8), 0.), 6, 4)
        c = n.mix(n.rng(r, .1, .7), (.95, .62, .06), (.70, .20, .015))
        c = n.mix(n.math('MULTIPLY', n.rng(fib, .45, .65), .5), c, (.22, .06, .01))
        c = n.mix(ir, (.10, .045, .03), c)
        c = n.mix(slit, c, (.001, .001, .001))
        n.surf(c, .06, 0., snow=0., spec=.6, coat=1., emit=c, estr=n.math('MULTIPLY', ir, .35))
        return n.m

    def m_dil(self):
        n = ML.N('w_dil')
        p = n.attr('rest')
        n.surf(n.mix(n.noise(p, 14, 4), (.22, .035, .035), (.36, .075, .065)), .30, 0., n.bump(n.noise(p, 120, 3), .4, .004), snow=0., sss=.25, coat=.5)
        return n.m

    @property
    def M_ZAR(self):
        if hasattr(self, '_zar'):
            return self._zar
        n = ML.N('w_zar')
        uvv = n.attr('uv')
        uv = n.sep(uvv)
        img = n.n('ShaderNodeTexImage', interpolation='Cubic', extension='EXTEND')
        img.image = bpy.data.images.load(self.damar)
        img.image.colorspace_settings.name = 'Non-Color'
        n.set(img.inputs[0], uvv)
        t = n.sep(img.outputs[0])
        vein, spot, al = t[0], t[1], t[2]
        p = n.attr('rest')
        fine = n.noise(p, 26, 5, .65)
        big = n.noise(p, .8, 5, .6)
        rib = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('MULTIPLY', uv[0], 4.)), .5))      # 0 orta, .5 kemik yanı
        near = n.math('MAXIMUM', n.rng(rib, .36, .50), n.rng(uv[1], .72, 1.))
        base = n.mix(n.rng(spot, .25, .75), (.070, .050, .038), (.145, .105, .078))
        base = n.mix(n.math('MULTIPLY', n.rng(big, .4, .65), .6), base, (.060, .055, .052))
        base = n.mix(n.math('MULTIPLY', near, .7), base, (.045, .036, .030))
        base = n.mix(n.math('MULTIPLY', vein, .65), base, (.040, .020, .016))
        thin = n.math('MULTIPLY', n.math('SUBTRACT', 1., n.math('MULTIPLY', near, .80)), n.rng(spot, .2, .8, .72, 1.))
        # arkadan ışık: kan kırmızısı-turuncu, damarlar koyu
        tcol = n.mix(n.rng(big, .35, .68), (.36, .150, .062), (.52, .270, .125))
        tcol = n.mix(n.math('MULTIPLY', vein, .85), tcol, (.13, .012, .008))
        tcol = n.mix(1., tcol, n.mix(thin, (.22, .16, .13), (1., 1., 1.)), 'MULTIPLY')
        h = n.math('ADD', n.math('MULTIPLY', vein, 1.1), n.math('ADD', n.math('MULTIPLY', fine, .5), n.math('MULTIPLY', n.noise(p, 90, 3), .2)))
        nb = n.bump(h, .6, .014)
        bs = n.n('ShaderNodeBsdfPrincipled')
        for a, v in (('Base Color', base), ('Roughness', n.rng(fine, .3, .7, .36, .60)), ('Normal', nb), ('Specular IOR Level', .45), ('Sheen Weight', .15)):
            n.set(bs.inputs[a], v)
        tl, mx, tr, ma, o = n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeBsdfTransparent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial')
        n.set(tl.inputs[0], tcol)
        n.set(tl.inputs[1], nb)
        n.set(mx.inputs[0], n.mixf(near, .46, .14))
        lk = n.t.links.new
        lk(bs.outputs[0], mx.inputs[1])
        lk(tl.outputs[0], mx.inputs[2])
        n.set(ma.inputs[0], n.rng(al, .35, .65))
        lk(tr.outputs[0], ma.inputs[1])
        lk(mx.outputs[0], ma.inputs[2])
        lk(ma.outputs[0], o.inputs[0])
        self._zar = n.m
        return n.m


def yukle(tmp, coll):
    Wyvern.damar = os.path.join(tmp, 'damar.png')
    return Wyvern(os.path.join(tmp, 'wyvern.npz'), Wyvern.damar, coll)
