# Kahraman birlikleri (sprite hattı): her kahraman kendi model kütüphanesinden kurulur ve unit_table()'a eklenir.
# Yeni kahraman eklemek: HEROES sözlüğüne bir satır (model modülü yolu, varyantlar, ölçek, animasyon seti) ekle.
# (art/units_anim.py bu dosyayı roster.py'den sonra, render.py'den önce aynı ad alanına yükler)
#
#   blender -b -P art/build_assets.py -- units --only=commander
#
# Konvansiyonlar (diğer birliklerle aynı): model +y'ye bakar; Pose.rot ile eklem x>0 → öne/yukarı (at gövdesinde burun
# yukarı), bel x<0 → öne eğil, x>0 → geriye. Kahraman modelleri metre ölçeğinde kurulur, kökte HERO_SCALE ile küçültülür.

import importlib.util as _ilu

_HERO_MODS = {}

def _hero_module(rel_path):
    """Kahraman model kütüphanesini (bpy kullanan saf Python modülü) ayrı ad alanında yükler."""
    if rel_path not in _HERO_MODS:
        full = os.path.join(ROOT, rel_path)
        spec = _ilu.spec_from_file_location('hero_' + os.path.splitext(os.path.basename(full))[0], full)
        mod = _ilu.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _HERO_MODS[rel_path] = mod
    return _HERO_MODS[rel_path]

def mk_hero(rel_path, variant, scale):
    def build(coll):
        mod = _hero_module(rel_path)
        root, J = mod.build(coll, variant)
        root.parent = MIRROR
        root.scale = (scale, scale, scale)
        return root, J
    return build

# ================================================================ Baş Komutan animasyonları (at + mızraklı binici)
CMD_LEGS = (('f', 'l'), ('f', 'r'), ('b', 'l'), ('b', 'r'))

def _cmd_leg(P, key, side, swing, lift):
    P.rot('h_' + key + side, x=swing)
    # Ön diz: toynak geriye katlanır · arka topuk: incik öne gelir
    P.rot('hk_' + key + side, x=-lift if key == 'f' else lift * 0.7)

def _cmd_gait(P, t, phases, amp, lift):
    for (key, side) in CMD_LEGS:
        a = 2 * math.pi * (t + phases[key + side])
        _cmd_leg(P, key, side, amp * math.sin(a), lift * max(0.0, math.cos(a)))

def _cmd_rider(P, lean=0.0, lance=0.0, arm=0.0, head=0.0):
    P.rot('r_spine', x=lean)
    P.rot('r_shR', x=arm)
    P.rot('r_wrR', x=lance)
    P.rot('r_head', z=head)

def cmd_idle(P, f, n):
    t = f / n
    ph = 2 * math.pi * t
    P.loc('hbody', z=0.006 * math.sin(ph), rel=True)
    P.rot('hneck', x=0.04 * math.sin(ph))
    P.rot('hhead', x=-0.05 + 0.05 * math.sin(ph + 1.0), z=0.08 * math.sin(ph))
    P.rot('htail', z=0.22 * math.sin(ph), x=0.05)
    P.rot('h_br', x=-0.06)
    P.rot('hk_br', x=0.30)          # bir arka ayağını dinlendirir
    P.rot('r_cape', x=0.03 * math.sin(ph + 0.5))
    _cmd_rider(P, lean=0.01 * math.sin(ph), lance=0.03 * math.sin(ph + 0.4), head=0.12 * math.sin(ph))

CMD_WALK_PH = {'bl': 0.0, 'fl': 0.25, 'br': 0.5, 'fr': 0.75}       # 4 vuruşlu adım
CMD_RUN_PH = {'bl': 0.0, 'br': 0.09, 'fl': 0.46, 'fr': 0.56}       # dörtnal

def cmd_walk(P, f, n):
    t = f / n
    _cmd_gait(P, t, CMD_WALK_PH, 0.30, 0.65)
    P.loc('hbody', z=0.018 * math.sin(4 * math.pi * t), rel=True)
    P.rot('hbody', x=0.015 * math.sin(4 * math.pi * t + 0.6))
    P.rot('hneck', x=0.06 * math.sin(4 * math.pi * t))
    P.rot('htail', z=0.15 * math.sin(2 * math.pi * t))
    P.rot('r_cape', x=0.05 + 0.03 * math.sin(4 * math.pi * t))
    _cmd_rider(P, lean=-0.02 + 0.02 * math.sin(4 * math.pi * t + 1.2), lance=0.05 * math.sin(4 * math.pi * t))

def cmd_run(P, f, n):
    t = f / n
    ph = 2 * math.pi * t
    _cmd_gait(P, t, CMD_RUN_PH, 0.60, 1.05)
    P.loc('hbody', z=0.06 * abs(math.sin(ph)) - 0.02, rel=True)
    P.rot('hbody', x=0.09 * math.sin(ph + 0.8))
    P.rot('hneck', x=-0.10 * math.sin(ph + 0.8) - 0.12)
    P.rot('hhead', x=0.10)
    P.rot('htail', x=0.35, z=0.10 * math.sin(ph))
    P.rot('r_cape', x=0.35 + 0.08 * math.sin(2 * ph))
    # Hücum: mızrak öne yatırılmış (couched), binici öne eğik
    _cmd_rider(P, lean=-0.14 - 0.04 * math.sin(ph + 2.0), lance=-0.95, arm=0.25)

def cmd_attack(P, f, n):
    t = f / n
    # 0-0.35 hazırlık (mızrak indirilir, at hafif şahlanır) · 0.35-0.55 saplama · 0.55-1 toparlanma
    if t < 0.35:
        u = smooth(t / 0.35)
        lance, arm, rear, lean = -1.25 * u, -0.25 * u, 0.10 * u, 0.06 * u
    elif t < 0.55:
        u = smooth((t - 0.35) / 0.20)
        lance, arm, rear, lean = -1.25 - 0.10 * u, -0.25 + 0.95 * u, 0.10 - 0.16 * u, 0.06 - 0.22 * u
    else:
        u = smooth((t - 0.55) / 0.45)
        lance, arm, rear, lean = -1.35 * (1 - u), 0.70 * (1 - u), -0.06 * (1 - u), -0.16 * (1 - u)
    P.rot('hbody', x=rear)
    P.rot('hneck', x=0.6 * rear)
    P.rot('h_fl', x=2.2 * max(0.0, rear))
    P.rot('h_fr', x=1.6 * max(0.0, rear))
    P.rot('hk_fl', x=-3.0 * max(0.0, rear))
    P.rot('hk_fr', x=-2.4 * max(0.0, rear))
    P.rot('htail', x=0.2, z=0.1 * math.sin(2 * math.pi * t))
    P.rot('r_cape', x=0.1 + 0.15 * max(0.0, -lean))
    _cmd_rider(P, lean=lean, lance=lance, arm=arm)

def cmd_hurt(P, f, n):
    u = math.sin(math.pi * (f + 1) / (n + 1))
    P.rot('hbody', x=0.08 * u)
    P.rot('hneck', x=0.25 * u)
    P.rot('hhead', x=0.2 * u, z=0.15 * u)
    P.rot('r_cape', x=0.08 * u)
    _cmd_rider(P, lean=0.20 * u, lance=0.15 * u, head=-0.25 * u)

def cmd_death(P, f, n):
    t = f / (n - 1)
    u = smooth(min(1.0, t * 1.15))
    # At yan yatar (yuvarlanma) ve yere çöker; bacaklar katlanır, binici eyerden sarkar, mızrak düşer
    P.rot('hbody', y=1.38 * u, x=-0.06 * u)
    P.loc('hbody', z=-0.80 * u, rel=True)
    P.rot('hneck', x=-0.35 * u, z=0.25 * u)
    P.rot('hhead', x=-0.4 * u)
    P.rot('htail', x=-0.3 * u)
    for key, side in CMD_LEGS:
        P.rot('h_' + key + side, x=(0.55 if key == 'f' else -0.45) * u)
        P.rot('hk_' + key + side, x=(-1.2 if key == 'f' else 1.0) * u)
    P.rot('r_cape', x=0.4 * u)
    _cmd_rider(P, lean=0.55 * u, lance=-1.45 * u, arm=0.5 * u, head=0.3 * u)

def cmd_skill(P, f, n):
    """Komutan nidası: at şahlanır, mızrak göğe kalkar (istemcide 'skill' → yoksa 'attack')."""
    u = math.sin(math.pi * f / (n - 1))
    P.rot('hbody', x=0.32 * u)
    P.loc('hbody', z=0.10 * u, rel=True)
    P.rot('hneck', x=0.35 * u)
    P.rot('hhead', x=0.25 * u)
    for side in 'lr':
        P.rot('h_f' + side, x=1.4 * u + (0.2 * u if side == 'l' else 0))
        P.rot('hk_f' + side, x=-1.8 * u)
        P.rot('h_b' + side, x=-0.30 * u)
    P.rot('htail', x=-0.2 * u)
    P.rot('r_cape', x=0.3 * u)
    _cmd_rider(P, lean=-0.18 * u, lance=0.25 * u, arm=-0.3 * u)

# anim: (fonksiyon, kare sayısı, döngü mü, fps, vuruş karesi) — knight ile aynı kadans (istemci hız eşlemesi)
COMMANDER_ANIMS = {
    'idle': (cmd_idle, 8, True, 6, None),
    'walk': (cmd_walk, 16, True, 16, None),
    'run': (cmd_run, 12, True, 22, None),
    'attack': (cmd_attack, 10, True, 12, 5),
    'hurt': (cmd_hurt, 4, False, 16, None),
    'death': (cmd_death, 14, False, 12, None),
    'skill': (cmd_skill, 10, False, 12, 6),
}

# ================================================================ kahraman tablosu
# ad: (model modülü, {takım: varyant}, kök ölçeği, render k, çıktı k, animasyonlar, hız)
#   Ekrandaki boy = model boyu × render k (istemci 1/çıktı k ile çizer, atlas da çıktı k/render k oranında küçültülür);
#   çıktı k yalnız atlas doku yoğunluğudur (ekran pikseli başına doku pikseli).
#   Komutan: kök ölçeği 0.72 → atı Atlı'nınkinin ~1.4 katı (haritada belirgin); çıktı k 1.3 (zoomda detay, atlas ≤ 4096).
HEROES = {
    'commander': ('art/commander/commander_model.py', {'blue': 'A_blue', 'red': 'A_red'}, 0.72, 2.0, 1.3,
                  COMMANDER_ANIMS, {'walk': round(KNIGHT_SPEED['walk'] * 1.7, 3), 'run': round(KNIGHT_SPEED['run'] * 1.7, 3)}),
}

def hero_units():
    U = {}
    ss = 2.0 if QUALITY == 'ultra' else 1.0
    for name, (path_, variants, scale, k, ko, anims, _spd) in HEROES.items():
        for team, var in variants.items():
            U[f'{name}_{team}'] = (mk_hero(path_, var, scale), anims, k * ss if ss > 1 else k, ko)
    return U

_base_unit_table = unit_table
_base_anim_speeds = anim_speeds

def unit_table():
    U = _base_unit_table()
    U.update(hero_units())
    return U

def anim_speeds(name):
    for hname, spec in HEROES.items():
        if name.startswith(hname + '_'):
            return dict(spec[6])
    return _base_anim_speeds(name)
