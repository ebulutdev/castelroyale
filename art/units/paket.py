# Kuşbakışı birlikleri, komutan gözündeki ağın aynısından: oyunun .kfp paketi (art/gorsel/paketten.py) poz poz bu bakıştan çizilir.
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; render_view, pack_unit … build_assets.py ve render.py içinden gelir)
# Vuruş karesi, paketteki klibin vuruş anına (hit) tam oturur. Pakette olmayan klip atlanır (çizim durmaz, istemci yedeğini oynar). Eski modeller: --look=eski
# EK klipler ikinci sayfaya gider (unit_<ad>_ek.webp, manifestte 'ek'): telefon onu indirmez. İki sayfa da 4096'yı aşmaz.
# --klip=slam,throw: yalnız bu klipler çizilir, ötekiler önceki çizimin karelerinden (TMP) olduğu gibi paketlenir:
#   blender -b -P art/build_assets.py -- units --only=commander --klip=slam,throw,raise

PAKET_KL = os.path.join(ROOT, 'client', 'assets', 'fp')
# tür: (render k, çıktı k, ölçek, atın donu, {kuşbakışı klibi: (paket klibi, kare, döngü, fps, vuruş karesi, ilk u, son u)})
def _pk(klip, n, dongu, fps=None, hit=None, a=0.0, b=1.0): return (klip, n, dongu, fps, hit, a, b)          # fps None: paketteki süreyle
def _ara(klip, n): return _pk(klip, n, False, None, None, .5 / n, 1 - .5 / n)                                 # iki duruş arasında geçiş: uçları komşu kliplerin karesi
EK = ('trot', 'start', 'stop', 'attackrun', 'block', 'hurt2')
# İtilirken vuruş (ileri, geri, askerin solu, sağı): üçüncü sayfa (unit_<ad>_adim.webp, manifestte 'adim'); istemci maç başladıktan sonra indirir
ADIM_KL = ('attack_f', 'attack_b', 'attack_l', 'attack_r')
def _adimli(n, hit): return {ad: (ad, n, True, None, hit, 0.0, 1.0) for ad in ADIM_KL}
_YAYA = {
    'idle': _pk('idle', 12, True), 'idle2': _pk('idle2', 18, True, 5), 'walk': _pk('walk', 16, True), 'run': _pk('run', 16, True),
    'attack': _pk('attack', 16, True, None, 8), 'hurt': _pk('hurt', 6, False, None, None, .08, .92), 'death': _pk('death', 16, False), 'stun': _pk('stun', 8, True),
    'skill': _pk('attack2', 14, False, None, 7),
    'trot': _pk('trot', 16, True), 'start': _ara('start', 9), 'stop': _ara('stop', 10), 'attackrun': _pk('attackrun', 14, True, None, 7), 'block': _ara('block', 8), 'hurt2': _pk('hurt2', 6, False, None, None, .08, .92)}
_BINEK = {
    'idle': _pk('idle', 12, True), 'graze': _pk('idle2', 14, True, 4.5), 'walk': _pk('walk', 16, True), 'run': _pk('run', 14, True),
    'attack': _pk('attack', 14, True, None, 7), 'hurt': _pk('hurt', 6, False, None, None, .08, .92), 'death': _pk('death', 16, False), 'stun': _pk('stun', 8, True), 'skill': _pk('skill', 10, False, None, 6),
    'trot': _pk('trot', 14, True), 'start': _ara('start', 9), 'stop': _ara('stop', 10), 'attackrun': _pk('attackrun', 14, True, None, 7)}
_KURT = {
    'idle': _pk('idle', 12, True), 'idle2': _pk('howl', 12, True, 4.8), 'idle3': _pk('sniff', 14, True, 5.8), 'trapped': _pk('trapped', 10, True),
    'walk': _pk('walk', 14, True), 'run': _pk('run', 12, True), 'attack': _pk('attack', 14, True, None, 7), 'hurt': _pk('hurt', 6, False, None, None, .08, .92), 'death': _pk('death', 14, False),
    'trot': _pk('trot', 12, True)}
_KOMUTAN = {**{k: v for k, v in _BINEK.items() if k not in ('graze', 'stun')}, 'idle': _pk('idle', 8, True), 'walk': _pk('walk', 14, True), 'run': _pk('run', 12, True), 'attack': _pk('attack', 12, True, None, 6), 'death': _pk('death', 12, False),      # tuvali en büyük birim: ilk sayfa 4096'ya sınırda sığar
            'trot': _pk('trot', 12, True), 'start': _ara('start', 8), 'stop': _ara('stop', 9), 'attackrun': _pk('attackrun', 12, True, None, 6)}
# Okçuda skill, attack'ın kendisidir: istemci yedeğe düşer
_OKCU = {**{k: v for k, v in _YAYA.items() if k not in ('skill', 'attackrun', 'block')}, 'attack': _pk('attack', 14, True, None, 10)}
PAKET = {
    'soldier': (2.2, 1.80, 1.15, None, {**_YAYA, **_adimli(16, 8)}),
    'archer': (2.2, 1.80, 1.17, None, _OKCU),
    'paladin': (2.1, 1.72, 1.13, None, {**_YAYA, **_adimli(16, 8)}),
    'knight': (2.0, 1.60, 1.08, 'doru', {**_BINEK, **_adimli(14, 7)}),
    'commander': (2.0, 1.30, 1.26, 'kir', {**_KOMUTAN, **kom_anims()}),          # slam, throw, raise: heroes.py → KOM_KLIP
    'wolf': (2.2, 1.80, 1.14, None, _KURT), 'wolf_alpha': (2.1, 1.72, 1.12, None, _KURT)}
PAKET_TAKIM = {'blue': (.036, .125, .400), 'red': (.430, .032, .022)}
PAKET_KLIP = next((tuple(a.split('=', 1)[1].split(',')) for a in ARGS if a.startswith('--klip=')), ())
PAKET_YOL = next((a.split('=', 1)[1] for a in ARGS if a.startswith('--paket=')), PAKET_KL)


def paket_mi(name):
    """soldier_blue → ('soldier', 'blue'); eski modelle çizilenler (işçiler) → None"""
    if '--look=eski' in ARGS: return None
    tur, _, takim = name.rpartition('_')
    if takim not in PAKET_TAKIM: tur, takim = name, 'blue'
    return (tur, takim) if tur in PAKET else None


_paket_bas, PAKET_YOLU = {}, {}          # PAKET_YOLU: birim → {start, stop: alınan yol}, manifestin 'yol'u
def paket_baslik(tur):
    """unit_<tur>.kfp'nin başlığı: klipler, hızlar"""
    if tur not in _paket_bas:
        import struct
        with open(os.path.join(PAKET_YOL, f'unit_{tur}.kfp'), 'rb') as f: n = f.read(8); _paket_bas[tur] = json.loads(f.read(struct.unpack('<I', n[4:])[0]))['units'][tur]
    return _paket_bas[tur]


_paket_tablo = {}
def paket_tablo(tur):
    """Türün klip satırları; pakette olmayanlar bir kez söylenip atlanır, fps'i boş olan paketteki sürede oynar"""
    if tur not in _paket_tablo:
        K = paket_baslik(tur)['clips']; T = {ad: k for ad, k in PAKET[tur][4].items() if k[0] in K or k[0] in KOM_KLIP}
        yok = [f'{ad} ({k[0]})' for ad, k in PAKET[tur][4].items() if ad not in T]
        if yok: print(f'[atlandı] unit_{tur}.kfp içinde olmayan klipler çizilmeyecek: ' + ', '.join(yok), flush=True)
        _paket_tablo[tur] = {ad: k if k[3] else (*k[:3], round(k[1] / K[k[0]]['dur'], 2), *k[4:]) for ad, k in T.items()}
    return _paket_tablo[tur]


def paket_anims(tur):          # render.py'nin beklediği biçim: (işlev, kare, döngü, fps, vuruş)
    return {ad: (None, n, dongu, fps, hit) for ad, (_, n, dongu, fps, hit, _, _) in paket_tablo(tur).items()}


def paket_yonler(name):        # çapraz olmayan yönlerde de çizilen klipler (render.py → unit_plan)
    p = paket_mi(name)
    if not p: return ()
    return ADIM_KL + ('trot', 'start', 'stop', 'attackrun') + (('hurt', 'skill') if p[0] in ('soldier', 'paladin') else ())


def paket_kur(tur, takim, coll):
    yol = os.path.join(ROOT, 'art', 'gorsel')
    if yol not in sys.path: sys.path.insert(0, yol)
    import paketten
    return paketten.Birlik(tur, PAKET_YOL, coll, takim=PAKET_TAKIM[takim], don=PAKET[tur][3] or 'doru', ad=f'{tur}_{takim}')


def paket_kare(b, tur, anim, f, rz):
    """Bir karenin köşeleri (Blender dünyası). rz: render.py'nin yönü; model +Y'ye bakar, oyunun (x, y) ekseni Blender'da (y, x)'tir"""
    klip, n, dongu, _, hit, a, z = paket_tablo(tur)[anim]; son = n if dongu else n - 1; H = None if klip in KOM_KLIP else paket_baslik(tur)['clips'][klip].get('hit')
    t = f / son if hit is None or H is None else H * f / hit if f <= hit else H + (1 - H) * (f - hit) / (son - hit)
    M = kom_matris(klip, KOM_KLIP[klip]['kare'][f]) if klip in KOM_KLIP else b.kare(klip, a + (z - a) * t)
    # oyunda yön (-sin rz, cos rz) → Blender'da (cos rz, -sin rz): +Y'den oraya dönme açısı -(90° + rz)
    return b.deri(M, -(math.pi / 2 + rz)) * PAKET[tur][2]


def paket_hiz(tur):
    """Klip olağan hızında oynarken bir saniyede alınan yol (m; kuşbakışı klibinin süresiyle)"""
    u, T = paket_baslik(tur), paket_tablo(tur)
    return {ad: round(u['speed'][T[ad][0]] * u['clips'][T[ad][0]]['dur'] * PAKET[tur][2] * T[ad][3] / T[ad][1], 3) for ad in ('walk', 'trot', 'run') if ad in T and T[ad][0] in u['speed']}


def paket_yol(b, tur, ad):
    """Klipte alınan yol (m, kuşbakışı ölçeği), kare sınırlarında; paketin başlığında 'yol' varsa. Yere basan köşeler geriye ne kadar giderse gövde o kadar ilerler; havadayken son hız sürer"""
    klip, n, dongu, _, _, a, z = paket_tablo(tur)[ad]; top = paket_baslik(tur)['clips'].get(klip, {}).get('yol')
    if not top: return None
    K = [b.deri(b.kare(klip, i / (n * 4))) for i in range(n * 4 + 1)]; yer = min(float(k[:, 2].min()) for k in K); hiz, yol = 0.0, [0.0]
    for p, q in zip(K, K[1:]):
        bas = (p[:, 2] < yer + .02) & (q[:, 2] < yer + .02)
        if bas.sum() > 8: hiz = max(0.0, float(np.median(p[bas, 1] - q[bas, 1])))
        yol.append(yol[-1] + hiz)
    k = top * PAKET[tur][2] / max(yol[-1], 1e-6); return [round(y * k, 3) for y in yol[::4]]


def paket_pc2(yol, kareler):
    """Köşe konumları → PC2 (Blender'ın kare kare okuduğu ağ önbelleği)"""
    import struct
    with open(yol, 'wb') as f:
        f.write(b'POINTCACHE2\0' + struct.pack('<iiffi', 1, len(kareler[0]), 1.0, 1.0, len(kareler)))
        for k in kareler: f.write(np.ascontiguousarray(k, '<f4').tobytes())


def paket_sahne(name, tur, takim, order):
    """Bütün kareleri tek nesnede oynatır → (koleksiyon, sınır kutusu)"""
    coll = new_coll('u2_' + name); b = paket_kur(tur, takim, coll); K = [paket_kare(b, tur, anim, f, rz) for rz, anim, f in order]
    PAKET_YOLU[name] = {ad: y for ad in ('start', 'stop') if ad in paket_tablo(tur) for y in [paket_yol(b, tur, ad)] if y}
    yol = os.path.join(TMP, f'b_{name}.pc2'); paket_pc2(yol, K); m = b.o.modifiers.new('kareler', 'MESH_CACHE'); m.cache_format = 'PC2'; m.filepath = yol; m.interpolation = 'NONE'; m.play_mode = 'SCENE'; m.frame_start = 1.0; m.forward_axis = 'POS_Y'; m.up_axis = 'POS_Z'
    # Her karenin bütün noktaları: seyrek örnekte mızrağın ucu tuvalin dışında kalıyordu
    R, Y, S = np.array(RB), -np.array(U), []
    for k in K: q = k + (np.clip(k[:, 2], 0, None) / (-LDIR.z))[:, None] * np.array(LDIR); x, y = np.concatenate([k @ R, q @ R]), np.concatenate([k @ Y, q @ Y]); S.append((x.min(), -x.max(), y.min(), -y.max()))
    x0, x1, y0, y1 = np.min(S, 0) * (1, -1, 1, -1)
    return coll, [float(x0) - .03, float(x1) + .03, float(y0) - .03, float(y1) + .03]


def tuval_uydur(bbox, eski, k, pad=6):
    """Sınırı, önceki çizimin tuvali tam piksel kayacak biçimde büyütür (20'şer px: çıktı ölçeğinde de tam sayı). render_view pay ekler"""
    p = PPU1 * k; adim = 20; ust = lambda v: max(0, math.ceil(v / adim - 1e-6)) * adim
    sol, sag, yuk, alt = ust(-bbox[0] * p + pad - eski['ax']), ust(bbox[1] * p + pad - (eski['fw'] - eski['ax'])), ust(-bbox[2] * p + pad - eski['ay']), ust(bbox[3] * p + pad - (eski['fh'] - eski['ay']))
    ax, ay, w, h = eski['ax'] + sol, eski['ay'] + yuk, eski['fw'] + sol + sag, eski['fh'] + yuk + alt; e = .02
    return [(pad + e - ax) / p, (w - ax - pad - e) / p, (pad + e - ay) / p, (h - ay - pad - e) / p]


def tuval_kaydi(name, eski, info):
    """TMP'deki karelerin hangi boyda, ayağı nerede çizildiği: --klip ile ayrı ayrı çizilen klipler tek tuvalde buluşsun"""
    yol = os.path.join(TMP, f'u2_{name}_tuval.json'); T = json.load(open(yol)) if eski and os.path.exists(yol) else {}
    for q in (eski, info):
        if q: T[f"{q.get('fw') or q['w']}x{q.get('fh') or q['h']}"] = [q['ax'], q['ay']]
    json.dump(T, open(yol, 'w')); return tuval_son(name, T)


def tuval_son(name, T=None):
    """(src, kayıt): TMP'deki en geniş tuval; --klip kullanılmamış birimde None (repack_units de bunu okur)"""
    yol = os.path.join(TMP, f'u2_{name}_tuval.json')
    if T is None and not os.path.exists(yol): return None
    T = T or json.load(open(yol)); w, h = max((tuple(map(int, q.split('x'))) for q in T), key=lambda q: q[0] * q[1]); ax, ay = T[f'{w}x{h}']
    return {'fw': w, 'fh': h, 'ax': ax, 'ay': ay}, T


def render_paket(man, name, k, ko):
    tur, takim = paket_mi(name); anims = paket_anims(tur); plan = unit_plan(name, anims); order = [(rz, anim, f) for _, rz, frames in plan for anim, f, _ in frames]; ad = [(fc, anim, f) for fc, _, frames in plan for anim, f, _ in frames]
    eski = {**man['units'][name]['src'], **(tuval_son(name) or ({},))[0]} if PAKET_KLIP else None
    if eski: order = [q for q in order if q[1] in PAKET_KLIP]; ad = [q for q in ad if q[1] in PAKET_KLIP]
    coll, bbox = paket_sahne(name, tur, takim, order); bbox = tuval_uydur(bbox, eski, k) if eski else bbox; render_profile('units'); samples = sc.cycles.samples
    info = render_view(os.path.join(TMP, f'b_{name}_'), [coll], (0, 0, 0), k=k, bbox=bbox, pad=6, render=False); restore = shadow_compositor(os.path.join(TMP, f'b_{name}_'))
    import hashlib
    iz = hashlib.md5(open(os.path.join(PAKET_YOL, f'unit_{tur}.kfp'), 'rb').read()).hexdigest()[:10]
    # Ultra zaten 2x büyük çizip küçültüyor: 128 örnek 1024'ten gözle ayrılmıyor (ort. fark 0,65/255), kare 5,7 sn yerine 0,9 sn (31.12.2026 ölçümü)
    if QUALITY == 'ultra': samples = sc.cycles.samples = 128; sc.cycles.adaptive_threshold = .012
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
    tuval = tuval_kaydi(name, eski, info); pack_unit(man, name, anims, {**tuval[0], 'k': k}, ko, tuval); print('unit', name, info['w'], info['h'], len(order), 'frames', len(plan), 'facings (paket)', flush=True)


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


_eski_hand_track = hand_track

def hand_track(man):
    """Atlının dizgin eli (torch.py'nin biçimi: atlas karesi → [x, y, önde mi]), bu kez oyunun ağından: sol bileğe bağlı köşelerin ortası. Knight atlası yeniden çizilince çalıştırılır"""
    p = paket_mi('knight_blue')
    if not p: return _eski_hand_track(man)
    coll = new_coll('ht_knight'); b = paket_kur(*p, coll); ppu = PPU1 * PAKET[p[0]][1]; kem = b.kemik; out = {}
    pay = lambda ad: (b.w * (b.b == kem.index(ad))).sum(1)
    el, gov = np.where(pay('wrL') > .6)[0], np.where(pay('spine2') > .6)[0]
    for facing, rz, frames in unit_plan('knight_blue', paket_anims(p[0])):
        yon = out[facing] = {}
        for anim, f, i in frames:
            K = paket_kare(b, p[0], anim, f, rz); h, g = K[el].mean(0), K[gov].mean(0)
            yon[i] = [round(float(h @ np.array(RB)) * ppu, 1), round(float(-(h @ np.array(U))) * ppu, 1), int((h - g) @ np.array(D) > -.02)]
    drop_coll(coll); yol = os.path.join(OUT, 'sprites', 'knight_hand.json')
    with open(yol, 'w', encoding='utf-8') as fh: json.dump({'knight': out}, fh)
    man.setdefault('fx', {})['knight_hand'] = rel(yol); print('HAND TRACK ->', yol, {k: len(v) for k, v in out.items()}, flush=True)
