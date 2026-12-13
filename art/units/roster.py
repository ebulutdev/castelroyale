# Birlik tablosu: hangi iskelet + teçhizat + animasyon seti + ölçek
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
    return {'pre': 'r_', 'cloth': (0.3, 0.3, 0.33), 'armor': 'plate', 'tabard': tc['cloth'], 'emb': emblem_color(team), 'trim': GOLD,
            'helm': 'great', 'paint': tc['paint'], 'pauldrons': True, 'glove': (0.45, 0.46, 0.5), 'greaves': True,
            'itemR': 'sword', 'itemL': 'shield_kite', 'blade': 0.5, 'pants': (0.5, 0.51, 0.55), 'boot': (0.4, 0.41, 0.45),
            'cape': tc['cloth'], 'cape_trim': GOLD, 'pouch': False}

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
    return {'cloth': (0.36, 0.3, 0.22), 'armor': 'mail', 'tabard': tc['cloth'], 'emb': emblem_color(team), 'trim': emblem_color(team),
            'helm': 'nasal', 'paint': tc['paint'], 'shoulder': (0.36, 0.37, 0.4), 'forearm': (0.3, 0.18, 0.09), 'glove': (0.26, 0.15, 0.07),
            'itemR': 'sword', 'itemL': 'shield_round', 'pants': (0.25, 0.2, 0.15), 'boot': (0.24, 0.14, 0.07), 'scabbard': True}

def archer_cfg(team):
    tc = TEAM[team]
    dark = tuple(c * 0.42 + d for c, d in zip(tc['cloth'], (0.05, 0.035, 0.03)))   # koyu, mat takım rengi
    olive = (0.2, 0.22, 0.13)
    return {'cloth': olive, 'armor': 'gambeson', 'jerkin': (0.16, 0.09, 0.045), 'hood': dark, 'mantle': dark,
            'trim': (0.12, 0.07, 0.04), 'sleeve': olive, 'paint': tc['paint'], 'helm': 'hood', 'quiver': True, 'bracer': True,
            'knife': True, 'pouch': False, 'itemL': 'bow', 'glove': (0.16, 0.09, 0.045), 'pants': (0.18, 0.16, 0.12), 'shoulder': olive,
            'spaulders': (0.2, 0.11, 0.05), 'boot': (0.17, 0.1, 0.05), 'beard': (0.11, 0.07, 0.045), 'stern': True,
            'skin': (0.7, 0.48, 0.36)}

def miner_cfg(team):
    tc = TEAM[team]
    return {'cloth': tc['cloth'], 'sleeve': (0.55, 0.45, 0.32), 'paint': tc['paint'], 'helm': 'miner', 'beard': (0.4, 0.24, 0.12),
            'itemR': 'pick', 'pants': (0.32, 0.24, 0.16), 'bag': True, 'belt': (0.3, 0.2, 0.1), 'glove': (0.32, 0.2, 0.1)}

def cook_cfg(team):
    tc = TEAM[team]
    return {'cloth': (0.9, 0.88, 0.84), 'sleeve': (0.92, 0.9, 0.86), 'paint': tc['paint'], 'helm': 'chef', 'apron': True,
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

def unit_table():
    U = {}
    for team in ('red', 'blue'):
        U['soldier_' + team] = (mk_human(soldier_cfg(team)), human_anims('sword', (H(h_whirl, 'sword'), 10, False, 16, 5)), 2.0, 1.5)
        U['archer_' + team] = (mk_human(archer_cfg(team)), human_anims('bow', (H(h_volley, 'bow'), 10, False, 13, 6)), 2.0, 1.5)
        U['knight_' + team] = (mk_knight(team), KNIGHT_ANIMS, 1.8, 1.4)
        U['miner_' + team] = (mk_human(miner_cfg(team)), worker_anims('pick'), 2.0, 1.4)
        U['cook_' + team] = (mk_human(cook_cfg(team)), worker_anims('ladle'), 2.0, 1.4)
    return U


# animasyon normal hızda oynarken birimin yerdeki hızı (m/sn): istemci adım hızını buna göre ölçekler, ayak kaymaz
def anim_speeds(name):
    if name.startswith('knight'):
        return {'walk': KNIGHT_SPEED['walk'], 'run': KNIGHT_SPEED['run']}
    return {'walk': round(gait_speed(WALK), 3), 'run': round(gait_speed(RUN), 3)}
