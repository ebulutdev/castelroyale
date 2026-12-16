# Birlik tablosu: sınıf silüetleri (body), geliştirilmiş teçhizat, animasyon seti ve ölçek
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, empty, TEAM, render_view ... build_assets.py içinden gelir)

# ================================================================ 4) BİRLİK TANIMLARI
def mk_human(cfg):
    def build(coll):
        J = {}
        root = empty('root', coll)
        person_rig(coll, cfg, root, J=J)
        return root, J
    return build

def knight_cfg(team):
    tc = TEAM[team]
    return {'pre': 'r_', 'body': {'sx': 1.10, 'wx': 0.98, 'hx': 1.02, 'limb': 1.06},
            'cloth': (0.30, 0.30, 0.34), 'armor': 'plate', 'tabard': tc['cloth'], 'emb': emblem_color(team), 'trim': GOLD,
            'helm': 'great', 'paint': tc['paint'], 'pauldrons': True, 'glove': (0.46, 0.48, 0.52), 'greaves': True,
            'itemR': 'sword', 'itemL': 'shield_kite', 'blade': 0.52, 'pants': (0.50, 0.51, 0.55), 'boot': (0.40, 0.41, 0.45),
            'cape': tc['cloth'], 'cape_trim': GOLD, 'cape_long': True, 'pouch': False}

def mk_knight(team):
    def build(coll):
        J = {}
        root = empty('root', coll)
        horse_rig(coll, team, root, J)
        person_rig(coll, knight_cfg(team), J['saddle'], base=(0, 0, 0), J=J)
        return root, J
    return build

def soldier_cfg(team):
    tc = TEAM[team]
    return {'body': {'sx': 1.12, 'wx': 0.96, 'hx': 1.01, 'limb': 1.06},
            'cloth': (0.34, 0.28, 0.20), 'armor': 'mail', 'tabard': tc['cloth'], 'emb': emblem_color(team), 'trim': GOLD,
            'helm': 'nasal', 'paint': tc['paint'], 'pauldrons': True, 'shoulder': STEEL, 'forearm': DSTEEL, 'glove': (0.44, 0.46, 0.50),
            'cape': tc['cloth'], 'cape_trim': GOLD, 'cape_long': False, 'beard': (0.24, 0.14, 0.07), 'stern': True,
            'knee_pad': True, 'greaves': True, 'itemR': 'sword', 'itemL': 'shield_round', 'pants': (0.24, 0.19, 0.14), 'boot': (0.24, 0.14, 0.07), 'scabbard': True}

def archer_cfg(team):
    tc = TEAM[team]
    hood_col = tuple(c * 0.56 + d for c, d in zip(tc['cloth'], (0.04, 0.03, 0.025)))   # zengin orta çağ takım tonu
    cloak_col = tuple(c * 0.48 + d for c, d in zip(tc['cloth'], (0.03, 0.025, 0.02)))
    olive = (0.21, 0.24, 0.14)
    return {'body': {'sx': 0.94, 'wx': 0.86, 'hx': 0.92, 'limb': 0.90},
            'cloth': olive, 'armor': 'gambeson', 'jerkin': (0.18, 0.10, 0.048), 'hood': hood_col, 'mantle': hood_col,
            'cape': cloak_col, 'cape_trim': (0.20, 0.12, 0.055), 'cape_split': True,
            'trim': (0.16, 0.09, 0.045), 'sleeve': olive, 'paint': tc['paint'], 'helm': 'hood', 'quiver': True, 'bracer': True,
            'knife': True, 'pouch': False, 'itemL': 'bow', 'glove': (0.17, 0.095, 0.048), 'pants': (0.18, 0.16, 0.12), 'shoulder': olive,
            'spaulders': (0.22, 0.12, 0.055), 'boot': (0.18, 0.10, 0.05), 'beard': (0.12, 0.075, 0.045), 'stern': True,
            'skin': (0.74, 0.52, 0.39)}

def miner_cfg(team):
    tc = TEAM[team]
    return {'body': {'sx': 1.08, 'wx': 1.06, 'hx': 1.04, 'limb': 1.05},
            'cloth': tc['cloth'], 'sleeve': (0.55, 0.45, 0.32), 'paint': tc['paint'], 'helm': 'miner', 'beard': (0.36, 0.21, 0.10),
            'apron': True, 'apron_col': (0.28, 0.17, 0.09), 'apron_mat': 'leather', 'ore_pack': True,
            'itemR': 'pick', 'pants': (0.28, 0.22, 0.15), 'belt': (0.24, 0.14, 0.07), 'glove': (0.28, 0.17, 0.09)}

def cook_cfg(team):
    tc = TEAM[team]
    return {'body': {'sx': 1.04, 'wx': 1.18, 'hx': 1.10, 'limb': 1.00},
            'cloth': (0.91, 0.89, 0.84), 'sleeve': (0.93, 0.91, 0.86), 'paint': tc['paint'], 'helm': 'chef', 'apron': True,
            'apron_col': (0.97, 0.96, 0.92), 'mustache': (0.26, 0.15, 0.08),
            'itemR': 'ladle', 'pants': tc['cloth'], 'belt': tc['cloth'], 'pouch': False}

def H(fn, st):
    return lambda P, f, n: fn(P, f, n, st)

# anim: (fonksiyon, kare sayısı, döngü mü, fps, vuruş karesi)
def human_anims(st, skill=None):
    A = {
        'idle': (H(h_idle, st), 8, True, 6, None),
        'idle2': (H(h_idle2, st), 16, True, 8, None),
        'walk': (H(h_walk, st), WALK['n'], True, WALK['fps'], None),
        'run': (H(h_run, st), RUN['n'], True, RUN['fps'], None),
        'attack': (H(h_attack, st), 10, True, 10 if st == 'bow' else 14, 7 if st == 'bow' else 5),
        'hurt': (H(h_hurt, st), 4, False, 16, None),
        'death': (H(h_death, st), 12, False, 12, None),
        'stun': (H(h_stun, st), 8, True, 8, None),
    }
    if skill:
        A['skill'] = skill
    return A

def worker_anims(st):
    return {
        'idle': (H(h_idle, st), 8, True, 6, None),
        'walk': (H(h_walk, st), WALK['n'], True, WALK['fps'], None),
        'work': (H(h_work, st), 8, True, 9, 4),
    }

KNIGHT_ANIMS = {
    'idle': (k_idle, 8, True, 6, None),
    'graze': (k_graze, 12, True, 7, None),
    'walk': (k_walk, H_WALK['n'], True, H_WALK['fps'], None),
    'run': (k_run, H_RUN['n'], True, H_RUN['fps'], None),
    'attack': (k_attack, 10, True, 12, 5),
    'hurt': (k_hurt, 4, False, 16, None),
    'death': (k_death, 14, False, 12, None),
    'stun': (k_stun, 8, True, 8, None),
    'skill': (k_charge, 10, False, 13, 7),
}

def paladin_cfg(team):
    """Ağır Zırhlı Şövalye (yaya): tam çelik levha zırh, büyük şövalye miğferi, uçurtma kalkan, uzun kılıç ve pelerin."""
    tc = TEAM[team]
    return {'body': {'sx': 1.18, 'wx': 1.02, 'hx': 1.06, 'limb': 1.12},
            'cloth': (0.26, 0.27, 0.31), 'armor': 'plate', 'tabard': tc['cloth'], 'emb': emblem_color(team), 'trim': GOLD,
            'helm': 'great', 'paint': tc['paint'], 'pauldrons': True, 'glove': (0.48, 0.50, 0.54), 'greaves': True,
            'itemR': 'sword', 'itemL': 'shield_kite', 'blade': 0.54, 'pants': (0.48, 0.50, 0.54), 'boot': (0.38, 0.40, 0.44),
            'cape': tc['cloth'], 'cape_trim': GOLD, 'cape_long': True, 'pouch': False, 'scabbard': True}

def unit_table():
    U = {}
    ss = 2.0 if QUALITY == 'ultra' else 1.0
    for team in ('red', 'blue'):
        U['soldier_' + team] = (mk_human(soldier_cfg(team)), human_anims('sword', (H(h_whirl, 'sword'), 10, False, 16, 5)), 1.80 * ss if ss > 1 else 2.2, 1.80)
        U['archer_' + team] = (mk_human(archer_cfg(team)), human_anims('bow', (H(h_volley, 'bow'), 10, False, 13, 6)), 1.80 * ss if ss > 1 else 2.2, 1.80)
        U['knight_' + team] = (mk_knight(team), KNIGHT_ANIMS, 1.60 * ss if ss > 1 else 2.0, 1.60)
        U['paladin_' + team] = (mk_human(paladin_cfg(team)), human_anims('sword', (H(h_whirl, 'sword'), 10, False, 16, 5)), 1.72 * ss if ss > 1 else 2.1, 1.72)
        U['miner_' + team] = (mk_human(miner_cfg(team)), worker_anims('pick'), 1.65 * ss if ss > 1 else 2.0, 1.65)
        U['cook_' + team] = (mk_human(cook_cfg(team)), worker_anims('ladle'), 1.65 * ss if ss > 1 else 2.0, 1.65)
    U['wolf'] = (mk_wolf(False), WOLF_ANIMS, 1.80 * ss if ss > 1 else 2.2, 1.80)
    U['wolf_alpha'] = (mk_wolf(True), WOLF_ANIMS, 1.72 * ss if ss > 1 else 2.1, 1.72)
    return U

def anim_speeds(name):
    if name.startswith('knight'):
        return {'walk': KNIGHT_SPEED['walk'], 'run': KNIGHT_SPEED['run']}
    if name.startswith('wolf'):
        return {'walk': WOLF_SPEED['walk'], 'run': WOLF_SPEED['run']}
    return {'walk': round(gait_speed(WALK), 3), 'run': round(gait_speed(RUN), 3)}
