# Ortak yardımcılar: yumuşatma, anahtar kareler, Pose (eklem sıfırlama/döndürme)
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, empty, TEAM, render_view ... build_assets.py içinden gelir)

from mathutils import Quaternion

HZ = 0.46  # ayakta kalça yüksekliği

def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)

def lerp(a, b, u):
    return a + (b - a) * u

def keys(seq, f):
    """Kare dizisinden değer; dizi kısa ise son değer."""
    return seq[min(f, len(seq) - 1)]

def ease_seq(points, t):
    """[(t0, v0), (t1, v1), ...] arasında yumuşak geçiş."""
    if t <= points[0][0]:
        return points[0][1]
    for (t0, v0), (t1, v1) in zip(points, points[1:]):
        if t <= t1:
            return lerp(v0, v1, smooth((t - t0) / max(1e-6, t1 - t0)))
    return points[-1][1]


# İskelet kurulurken eklenen kancalar: eklem pozundan sonra çalışıp eklem dışı parçaları günceller
# (yay kirişi ve ok, elden düşen silahlar). Hareket fonksiyonları P.vars ile kancalara bilgi verir (ör. 'draw', 'drop').
RIG_HOOKS = []

def spring(t, freq=2.2, damp=4.0):
    """0→1 yaylı geçiş: hedefi biraz aşar (overshoot) ve sönümlenerek oturur."""
    if t <= 0:
        return 0.0
    if t >= 1:
        return 1.0
    return 1.0 - math.exp(-damp * t) * math.cos(2 * math.pi * freq * t) * (1 - t) - 0.0 * t

class Pose:
    def __init__(self, J):
        self.J = J
        self.rest = {k: tuple(o.location) for k, o in J.items()}
        self.vars = {}
        self.hooks = list(RIG_HOOKS)
        RIG_HOOKS.clear()

    def finish(self):
        """Eklemler pozlanıp sahne güncellendikten sonra çağrılır."""
        if self.hooks:
            for h in self.hooks:
                h(self)
                bpy.context.view_layer.update()

    def reset(self):
        self.vars = {}
        for k, o in self.J.items():
            o.rotation_euler = (0, 0, 0)
            o.location = self.rest[k]

    def rot(self, name, x=None, y=None, z=None):
        o = self.J.get(name)
        if o is None:
            return
        r = o.rotation_euler
        if x is not None:
            r.x = x
        if y is not None:
            r.y = y
        if z is not None:
            r.z = z

    def add(self, name, x=0.0, y=0.0, z=0.0):
        o = self.J.get(name)
        if o is None:
            return
        o.rotation_euler.x += x
        o.rotation_euler.y += y
        o.rotation_euler.z += z

    def loc(self, name, x=None, y=None, z=None, rel=False):
        o = self.J.get(name)
        if o is None:
            return
        base = self.rest[name]
        if x is not None:
            o.location.x = base[0] + x if rel else x
        if y is not None:
            o.location.y = base[1] + y if rel else y
        if z is not None:
            o.location.z = base[2] + z if rel else z

