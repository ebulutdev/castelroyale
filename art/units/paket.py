# Kuşbakışı birlikleri, komutan gözündeki ağın aynısından: oyunun .kfp paketi (art/gorsel/paketten.py) poz poz bu bakıştan çizilir.
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; render_view, pack_unit … build_assets.py ve render.py içinden gelir)
# Kare düzeni, vuruş karesi ve klip adları eskisiyle aynıdır; istemci değişmez. Eski modeller: --look=eski

PAKET_KL = os.path.join(ROOT, 'client', 'assets', 'fp')
# tür: (render k, çıktı k, ölçek, atın donu, {kuşbakışı klibi: (paket klibi, kare, döngü, fps, vuruş karesi, ilk u, son u)})
def _pk(klip, n, dongu, fps, hit=None, a=0.0, b=1.0): return (klip, n, dongu, fps, hit, a, b)
_YAYA = {
    'idle': _pk('idle', 8, True, 4), 'idle2': _pk('idle2', 16, True, 5), 'walk': _pk('walk', 16, True, 17), 'run': _pk('run', 14, True, 23),
    'attack': _pk('attack', 10, True, 14, 5), 'hurt': _pk('hurt', 4, False, 16, None, .12, .88), 'death': _pk('death', 12, False, 12), 'stun': _pk('stun', 8, True, 6),
    'skill': _pk('attack2', 10, False, 16, 5)}
_BINEK = {
    'idle': _pk('idle', 8, True, 3), 'graze': _pk('idle2', 12, True, 4), 'walk': _pk('walk', 16, True, 15), 'run': _pk('run', 12, True, 22),
    'attack': _pk('attack', 10, True, 12, 5), 'hurt': _pk('hurt', 4, False, 16, None, .12, .88), 'death': _pk('death', 14, False, 10), 'stun': _pk('stun', 8, True, 6), 'skill': _pk('skill', 10, False, 12, 6)}
_KURT = {
    'idle': _pk('idle', 8, True, 4), 'idle2': _pk('howl', 10, True, 4), 'idle3': _pk('sniff', 12, True, 5), 'trapped': _pk('trapped', 10, True, 12),
    'walk': _pk('walk', 12, True, 15), 'run': _pk('run', 10, True, 24), 'attack': _pk('attack', 10, True, 14, 5), 'hurt': _pk('hurt', 4, False, 16, None, .12, .88), 'death': _pk('death', 10, False, 10)}
PAKET = {
    'soldier': (2.2, 1.80, 1.15, None, _YAYA),
    'archer': (2.2, 1.80, 1.17, None, {**_YAYA, 'attack': _pk('attack', 10, True, 10, 7), 'skill': _pk('attack', 10, False, 13, 7)}),
    'paladin': (2.1, 1.72, 1.13, None, _YAYA),
    'knight': (2.0, 1.60, 1.08, 'doru', _BINEK),
    'commander': (2.0, 1.30, 1.26, 'kir', {k: v for k, v in _BINEK.items() if k not in ('graze', 'stun')}),
    'wolf': (2.2, 1.80, 1.14, None, _KURT), 'wolf_alpha': (2.1, 1.72, 1.12, None, _KURT)}
PAKET_TAKIM = {'blue': (.036, .125, .400), 'red': (.430, .032, .022)}
PAKET_YOL = next((a.split('=', 1)[1] for a in ARGS if a.startswith('--paket=')), PAKET_KL)


def paket_mi(name):
    """soldier_blue → ('soldier', 'blue'); eski modelle çizilenler (işçiler) → None"""
    if '--look=eski' in ARGS: return None
    tur, _, takim = name.rpartition('_')
    if takim not in PAKET_TAKIM: tur, takim = name, 'blue'
    return (tur, takim) if tur in PAKET else None


def paket_anims(tur):          # render.py'nin beklediği biçim: (işlev, kare, döngü, fps, vuruş)
    return {ad: (None, n, dongu, fps, hit) for ad, (_, n, dongu, fps, hit, _, _) in PAKET[tur][4].items()}


def paket_kur(tur, takim, coll):
    yol = os.path.join(ROOT, 'art', 'gorsel')
    if yol not in sys.path: sys.path.insert(0, yol)
    import paketten
    return paketten.Birlik(tur, PAKET_YOL, coll, takim=PAKET_TAKIM[takim], don=PAKET[tur][3] or 'doru', ad=f'{tur}_{takim}')


def paket_kare(b, tur, anim, f, rz):
    """Bir karenin köşeleri (Blender dünyası). rz: render.py'nin yönü; model +Y'ye bakar, oyunun (x, y) ekseni Blender'da (y, x)'tir"""
    klip, n, dongu, _, _, a, z = PAKET[tur][4][anim]; u = a + (z - a) * (f / n if dongu else f / (n - 1))
    # oyunda yön (-sin rz, cos rz) → Blender'da (cos rz, -sin rz): +Y'den oraya dönme açısı -(90° + rz)
    return b.deri(b.kare(klip, u), -(math.pi / 2 + rz)) * PAKET[tur][2]


def paket_hiz(tur):
    """Klip olağan hızında oynarken bir saniyede alınan yol (m; kuşbakışı klibinin süresiyle)"""
    import struct
    b = open(os.path.join(PAKET_YOL, f'unit_{tur}.kfp'), 'rb').read(); u = json.loads(b[8:8 + struct.unpack('<I', b[4:8])[0]])['units'][tur]
    return {ad: round(u['speed'][PAKET[tur][4][ad][0]] * u['clips'][PAKET[tur][4][ad][0]]['dur'] * PAKET[tur][2] * PAKET[tur][4][ad][3] / PAKET[tur][4][ad][1], 3) for ad in ('walk', 'run')}


def paket_pc2(yol, kareler):
    """Köşe konumları → PC2 (Blender'ın kare kare okuduğu ağ önbelleği)"""
    import struct
    with open(yol, 'wb') as f:
        f.write(b'POINTCACHE2\0' + struct.pack('<iiffi', 1, len(kareler[0]), 1.0, 1.0, len(kareler)))
        for k in kareler: f.write(np.ascontiguousarray(k, '<f4').tobytes())


def paket_sahne(name, tur, takim, order):
    """Bütün kareleri tek nesnede oynatır → (koleksiyon, sınır kutusu)"""
    coll = new_coll('u2_' + name); b = paket_kur(tur, takim, coll); K = [paket_kare(b, tur, anim, f, rz) for rz, anim, f in order]
    yol = os.path.join(TMP, f'b_{name}.pc2'); paket_pc2(yol, K); m = b.o.modifiers.new('kareler', 'MESH_CACHE'); m.cache_format = 'PC2'; m.filepath = yol; m.interpolation = 'NONE'; m.play_mode = 'SCENE'; m.frame_start = 1.0; m.forward_axis = 'POS_Y'; m.up_axis = 'POS_Z'
    P = np.concatenate([k[::7] for k in K]); t = np.clip(P[:, 2], 0, None) / (-LDIR.z); P = np.concatenate([P, P + t[:, None] * np.array(LDIR)]); sx, sy = P @ np.array(RB), -(P @ np.array(U))
    return coll, [float(sx.min()) - .03, float(sx.max()) + .03, float(sy.min()) - .03, float(sy.max()) + .03]


def render_paket(man, name, k, ko):
    tur, takim = paket_mi(name); anims = paket_anims(tur); plan = unit_plan(name, anims); order = [(rz, anim, f) for _, rz, frames in plan for anim, f, _ in frames]; ad = [(fc, anim, f) for fc, _, frames in plan for anim, f, _ in frames]
    coll, bbox = paket_sahne(name, tur, takim, order); render_profile('units'); samples = sc.cycles.samples
    info = render_view(os.path.join(TMP, f'b_{name}_'), [coll], (0, 0, 0), k=k, bbox=bbox, pad=6, render=False); restore = shadow_compositor(os.path.join(TMP, f'b_{name}_'))
    import hashlib
    iz = hashlib.md5(open(os.path.join(PAKET_YOL, f'unit_{tur}.kfp'), 'rb').read()).hexdigest()[:10]
    try: render_unit_frames(name, len(order), f"paket:{QUALITY}:{LOOK_REV}:{samples}:{info['w']}x{info['h']}:{len(order)}:{iz}:{_units_src_hash()}")
    finally: restore()
    sc.frame_start = sc.frame_end = 1; sc.frame_set(1)
    for fr, (fc, anim, f) in enumerate(ad, start=1):
        dst = os.path.join(TMP, f'u2_{name}_{fc}_{anim}_{f}')
        for s, e in (('', '.png'), ('s', '_s.exr'), ('n', '_n.exr')):
            q = os.path.join(TMP, f"b_{name}_{s}{fr:04d}{'.png' if e == '.png' else '.exr'}")
            if os.path.exists(q): os.replace(q, dst + e)
        if os.path.exists(dst + '_m.png'): os.remove(dst + '_m.png')
    drop_coll(coll); os.remove(os.path.join(TMP, f'b_{name}.pc2'))
    pack_unit(man, name, anims, {'fw': info['w'], 'fh': info['h'], 'ax': info['ax'], 'ay': info['ay'], 'k': k}, ko); print('unit', name, info['w'], info['h'], len(order), 'frames', len(plan), 'facings (paket)', flush=True)


_eski_table, _eski_speeds = unit_table, anim_speeds

def unit_table():
    """Paketten çizilen birliklerin klip tablosu ve ölçekleri paketinkidir (repack_units da bunu okur)"""
    U = _eski_table(); ss = 2.0 if QUALITY == 'ultra' else 1.0
    for name in U:
        p = paket_mi(name)
        if p: U[name] = (None, paket_anims(p[0]), PAKET[p[0]][1] * ss if ss > 1 else PAKET[p[0]][0], PAKET[p[0]][1])
    return U

def anim_speeds(name):
    p = paket_mi(name); return paket_hiz(p[0]) if p else _eski_speeds(name)
