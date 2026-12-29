# Kule İttifakı — ŞEFFAF OKYANUSLU & %60 FERAH ÇAYIRLI NORTHGARD 3D BLENDER CYCLES OPTIX KITA MOTORU
# • Ada dışı okyanus %100 şeffaftır (RGBA feathering -> dikdörtgen kesik İMKÂNSIZ! Altta sonsuz canlı 4D okyanus akar!)
# • Northgard "%60 Temiz Çayır" Kuralı: her bölgenin ortası ferah yeşil çayır; dağlar -%75, ağaçlar -%60 (yalnız koruluk kümeleri!)
# • 3 mevsim (İlkbahar/Yaz, Altın Sonbahar, Donmuş Göllü Kış) -> 4×3 WebP RGBA karolar + 2048px genel görünüm

CONT_WORLD_SCALE = 5.0
CONT_SEED_DEFAULT = 254052

# Final render boyutu: 15360 × 9912 (9912 = 6 × 1652 → 8×6 karo tam piksel; 4×3 orta seviye 1920×1652).
CONT_FULL_W, CONT_FULL_H = 15360, 9912
CONT_TILE_PAD = 2  # karo kenarı taşma payı (px): WebGL bilinear örneklemede dikiş çizgisi oluşmaz

# Oyuncu sayısına göre harita yerleşimleri (server/worldgen.js MAP_LAYOUTS ile aynı karo ızgaraları).
# m8 = mevcut harita (varsayılan; çıktısı ve dosya adları değişmez). Diğerleri `--layout=m6` ile:
#   geo  : art/_tmp/continent_geo_<id>.json  (node scripts/dump_continent_geo.js --players n)
#   çıktı: client/assets/continent_<id>/      engel: server/terrain_obstacles_<id>_<seed>.json
# hi karo hep 1920×1652 (final) → piksel yoğunluğu 8 kişilikle aynı (~4.955 px/birim); mid tam bölünür.
CONT_LAYOUTS = {
    'm8': dict(hi=(8, 6), mid=(4, 3)),
    'm6': dict(hi=(7, 5), mid=(5, 5)),
    'm3': dict(hi=(5, 4), mid=(3, 2)),
    'm2': dict(hi=(4, 3), mid=(2, 3)),
}
CONT_TILE_W, CONT_TILE_H = 1920, 1652


def _cont_layout_id():
    for a in ARGS:
        if a.startswith('--layout='):
            lid = a.split('=', 1)[1].strip()
            if lid[:2] in CONT_LAYOUTS and lid[2:].isalpha():      # havuz çeşidi (m6b, m6c…): karo düzeni asıl haritanınki
                CONT_LAYOUTS.setdefault(lid, CONT_LAYOUTS[lid[:2]])
            if lid not in CONT_LAYOUTS:
                raise ValueError(f'bilinmeyen harita yerleşimi: {lid} (seçenekler: {", ".join(CONT_LAYOUTS)})')
            return lid
    return 'm8'


def _cont_area_k(geo):
    """Mutlak saçılım sayıları (çim, yaprak) için alan oranı; m8'de tam 1.0 (çıktı değişmez)."""
    if geo.get('mapId', 'm8') == 'm8':
        return 1.0
    return (float(geo['worldW']) * float(geo['worldH'])) / (3100.0 * 2000.0)

# Mevsim görünüm tablosu: ışık, kar/kırağı, çim boyu ve renkleri, çiçek, yaprak döküntüsü.
#   sun_elev       : güneş yükselimi (derece; düşük = uzun kabartma gölgesi)
#   world_col/str  : gökyüzü dolgu rengi ve gücü (gölgelerin rengi buradan gelir)
#   snow_line      : bu yükseklikten (m) yukarısı karla örtülür (düz yüzeylerde önce)
#   frost          : kuzey (güneşe ters) yamaçlarda ve çukurlarda kırağı miktarı 0..1
#   grass_n/h      : çim öbeği sayısı (final) ve boy çarpanı
#   tip_add        : çim ucuna eklenen ton (sarımsı/kırağı); tip_white: uçların beyazlaşması
#   dry            : yüksek/kuru tepelerde saman sarısı yamalar 0..1
#   flowers        : (oran, [renkler]) çiçek öbekleri
#   litter         : (ağaç başına yaprak öbeği, [renkler]) ağaç altı yaprak döküntüsü
SEASON_LOOK = {
    'spring': dict(sun_elev=38.0, world_col=(0.56, 0.71, 0.96), world_str=0.92, snow_line=3.3, frost=0.0,
                   grass_n=700000, grass_h=1.0, tip_add=(0.05, 0.10, 0.0), tip_white=0.0, dry=0.0,
                   flowers=(0.006, [(0.80, 0.78, 0.70), (0.86, 0.66, 0.12), (0.58, 0.44, 0.74)]),
                   litter=(0, [])),
    'summer': dict(sun_elev=46.0, world_col=(0.62, 0.73, 0.93), world_str=0.84, snow_line=8.0, frost=0.0,
                   grass_n=720000, grass_h=1.25, tip_add=(0.14, 0.11, 0.0), tip_white=0.0, dry=0.55,
                   flowers=(0.003, [(0.86, 0.68, 0.14), (0.52, 0.36, 0.66)]),
                   litter=(0, [])),
    'autumn': dict(sun_elev=30.0, world_col=(0.76, 0.70, 0.72), world_str=1.05, snow_line=3.1, frost=0.0,
                   grass_n=620000, grass_h=1.05, tip_add=(0.16, 0.08, 0.0), tip_white=0.0, dry=0.35,
                   flowers=(0.0, []),
                   litter=(42, [(0.78, 0.36, 0.06), (0.86, 0.56, 0.10), (0.90, 0.70, 0.16), (0.62, 0.18, 0.05), (0.52, 0.30, 0.08)]),
                   litter_field=110000, lake_leaves=16000),
    'frost': dict(sun_elev=32.0, world_col=(0.62, 0.70, 0.86), world_str=0.92, snow_line=2.2, frost=0.6,
                  grass_n=560000, grass_h=0.9, tip_add=(0.0, 0.0, 0.0), tip_white=0.35, dry=0.2,
                  flowers=(0.0, []),
                  litter=(26, [(0.40, 0.24, 0.10), (0.48, 0.32, 0.14), (0.34, 0.20, 0.09)]),
                  litter_field=36000, lake_leaves=0),
    'winter': dict(sun_elev=27.0, world_col=(0.58, 0.68, 0.92), world_str=1.0, snow_line=0.35, frost=1.0,
                   grass_n=300000, grass_h=0.6, tip_add=(0.0, 0.0, 0.0), tip_white=0.85, dry=0.0,
                   flowers=(0.0, []),
                   litter=(0, [])),
}


def _l_to_g(lx, ly):
    wx = lx * CONT_WORLD_SCALE
    wy = ly * CONT_WORLD_SCALE
    return (wx / 48.0 + wy / TH2) * 0.5, (wy / TH2 - wx / 48.0) * 0.5


def _g_to_l(gx, gy):
    return (gx - gy) * 48.0 / CONT_WORLD_SCALE, (gx + gy) * TH2 / CONT_WORLD_SCALE


def _pts_in_poly_np(px, py, poly):
    n = len(poly)
    inside = np.zeros(px.shape, dtype=bool)
    x1, y1 = poly[-1][0], poly[-1][1]
    for i in range(n):
        x2, y2 = poly[i][0], poly[i][1]
        cond = (y1 > py) != (y2 > py)
        if np.any(cond):
            xint = (x2 - x1) * (py - y1) / ((y2 - y1) if abs(y2 - y1) > 1e-9 else 1e-9) + x1
            inside ^= cond & (px < xint)
        x1, y1 = x2, y2
    return inside


def _min_seg_dist_np(px, py, segs, max_pad=260.0):
    best2 = np.full(px.shape, 1e12, dtype=np.float32)
    for ax, ay, bx, by in segs:
        xlo, xhi = min(ax, bx) - max_pad, max(ax, bx) + max_pad
        ylo, yhi = min(ay, by) - max_pad, max(ay, by) + max_pad
        m = (px >= xlo) & (px <= xhi) & (py >= ylo) & (py <= yhi)
        if not np.any(m):
            continue
        mx, my = px[m], py[m]
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy
        if l2 < 1e-6:
            d2 = (mx - ax) ** 2 + (my - ay) ** 2
        else:
            t = np.clip(((mx - ax) * dx + (my - ay) * dy) / l2, 0.0, 1.0)
            d2 = (mx - (ax + t * dx)) ** 2 + (my - (ay + t * dy)) ** 2
        best2[m] = np.minimum(best2[m], d2)
    return np.sqrt(best2)


def _hash2(ix, iy, seed):
    """Tamsayı ızgara köşeleri için deterministik [0,1) hash (numpy, taşma güvenli 32 bit)."""
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + int(seed) * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFF).astype(np.float32) / 65535.0


def _vnoise(x, y, seed=0):
    """Pürüzsüz (quintic) 2B değer gürültüsü, çıktı [-1, 1]."""
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = (x - x0).astype(np.float32)
    fy = (y - y0).astype(np.float32)
    ix = x0.astype(np.int64)
    iy = y0.astype(np.int64)
    u = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)
    v = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2.0 - 1.0


def _fbm(x, y, octaves=4, seed=0, lac=2.03, gain=0.5):
    """Çok oktavlı fraktal gürültü, yaklaşık [-1, 1]."""
    tot = np.zeros(np.shape(x), np.float32)
    amp, norm, f = 1.0, 0.0, 1.0
    for o in range(octaves):
        tot += amp * _vnoise(x * f, y * f, seed + o * 131)
        norm += amp
        amp *= gain
        f *= lac
    return tot / norm


def _ridged(x, y, octaves=5, seed=0, lac=2.1, gain=0.5):
    """Ridged multifractal: keskin sırt hatları üretir, çıktı [0, 1]."""
    tot = np.zeros(np.shape(x), np.float32)
    w = np.ones(np.shape(x), np.float32)
    amp, norm, f = 1.0, 0.0, 1.0
    for o in range(octaves):
        n = 1.0 - np.abs(_vnoise(x * f, y * f, seed + o * 977))
        n = n * n
        n *= w
        w = np.clip(n * 1.6, 0.0, 1.0)
        tot += amp * n
        norm += amp
        amp *= gain
        f *= lac
    return tot / norm


def _thermal_erode(M, cell, iters=14, talus_ratio=1.15, rate=0.22):
    """Basit termal erozyon: komşusundan 'talus' eğiminden dik olan malzemeyi aşağı akıtır.
    Sırtlar korunur, iğne gibi sivri tepeler ve basamaklar doğal yamaçlara yumuşar."""
    talus = cell * talus_ratio
    M = M.astype(np.float32).copy()
    for _ in range(iters):
        out = np.zeros_like(M)
        inc = np.zeros_like(M)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            nb = np.roll(M, sh, axis=ax)
            diff = M - nb
            flow = np.clip(diff - talus, 0.0, None) * rate * 0.25
            out += flow
            inc += np.roll(flow, -sh, axis=ax)
        M = M - out + inc
    return np.clip(M, 0.0, None)


def _box_down2(arr):
    """Premultiplied alfa uzayında tam 2× kutu küçültme (H ve W çift olmalı): karolar ve overview aynı tonda kalır."""
    h, w, ch = arr.shape
    a = arr[..., 3:4]
    pm = np.concatenate([arr[..., :3] * a, a], axis=2)
    out = pm.reshape(h // 2, 2, w // 2, 2, ch).mean(axis=(1, 3), dtype=np.float32)
    oa = out[..., 3:4]
    out[..., :3] = np.where(oa > 1e-4, np.clip(out[..., :3] / np.maximum(oa, 1e-4), 0.0, 1.0), 0.0)
    return out.astype(np.float32)


def _lanczos_chunked(arr, tw, th):
    """Bellek dostu Lanczos-3 küçültme: satır/sütun bloklarıyla (15K görüntüde onlarca GB einsum ara dizisi yok).
    Keskinleştirme YOK: overview, karoların birebir tonda küçültülmüş hali kalır."""
    h, w, ch = arr.shape
    a = arr[..., 3:4]
    pm = np.concatenate([arr[..., :3] * a, a], axis=2).astype(np.float32)
    xi, xw = _lanczos_weights(w, tw, a=3)
    yi, yw = _lanczos_weights(h, th, a=3)
    tmp = np.empty((h, tw, ch), np.float32)
    for r0 in range(0, h, 256):
        r1 = min(h, r0 + 256)
        tmp[r0:r1] = np.einsum('hwkc,wk->hwc', pm[r0:r1][:, xi, :], xw)
    out = np.empty((th, tw, ch), np.float32)
    for c0 in range(0, tw, 256):
        c1 = min(tw, c0 + 256)
        out[:, c0:c1] = np.einsum('ykxc,yk->yxc', tmp[:, c0:c1][yi, :, :], yw)
    oa = np.clip(out[..., 3:4], 0.0, 1.0)
    out[..., :3] = np.where(oa > 1e-4, np.clip(out[..., :3] / np.maximum(oa, 1e-4), 0.0, 1.0), 0.0)
    out[..., 3:4] = oa
    return out


def _load_continent_geo(layout_id='m8'):
    name = 'continent_geo.json' if layout_id == 'm8' else f'continent_geo_{layout_id}.json'
    for cand in (os.path.join(TMP, name), os.path.join(ROOT, 'art', '_tmp', name)):
        if os.path.exists(cand):
            with open(cand, 'r', encoding='utf-8') as fh:
                geo = json.load(fh)
            if layout_id != 'm8' and geo.get('mapId') != layout_id:
                raise ValueError(f'{cand} başka bir haritaya ait: {geo.get("mapId")} != {layout_id}')
            return geo
    raise FileNotFoundError(f'Kıta geometrisi bulunamadı ({name}); önce: node scripts/dump_continent_geo.js')


def _mulc(nt, a, rgb):
    """Renk soketini sabit bir renkle çarpar (mul_color yalnız iki soket kabul eder)."""
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    m.blend_type = 'MULTIPLY'
    m.inputs['Factor'].default_value = 1.0
    nt.links.new(a, m.inputs['A'])
    m.inputs['B'].default_value = (*rgb, 1.0)
    return m.outputs['Result']


def _rng(nt, val, fmin, fmax, tmin=0.0, tmax=1.0, smooth=True):
    """Kırpılmış MapRange (From→To), isteğe bağlı smoothstep."""
    m = nt.nodes.new('ShaderNodeMapRange')
    m.clamp = True
    if smooth:
        m.interpolation_type = 'SMOOTHSTEP'
    m.inputs['From Min'].default_value = fmin
    m.inputs['From Max'].default_value = fmax
    m.inputs['To Min'].default_value = tmin
    m.inputs['To Max'].default_value = tmax
    nt.links.new(val, m.inputs['Value'])
    return m.outputs['Result']


def _mathop(nt, op, a, b=None):
    m = nt.nodes.new('ShaderNodeMath')
    m.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[0]


def _make_continent_ground_mat(season='spring'):
    """3D kabartmalı Northgard ada zemin shader'ı:
       • Eğim kayası (Normal.Z < 0.92 -> dik falez/vadi duvarlarında kuzey arduvaz kayası açığa çıkar!)
       • Gerçek Cycles Ambient Occlusion (dağ etekleri, kıyı yar'ları ve nehir vadilerinde derin gölge!)
       • Yükseklik tonlaması (Position.Z) + kıyı dışı şeffaf erime (MaskA.Alpha)."""
    m = bpy.data.materials.new(f'cont_ground_{season}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()

    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']
    geom = N.new('ShaderNodeNewGeometry')

    vc_bio = N.new('ShaderNodeVertexColor')
    vc_bio.layer_name = 'BiomeCol'
    vc_msk = N.new('ShaderNodeVertexColor')
    vc_msk.layer_name = 'MaskA'
    sep = N.new('ShaderNodeSeparateColor')
    Lk.new(vc_msk.outputs['Color'], sep.inputs['Color'])

    n_macro = noise(nt, vec, 0.14, detail=5, rough=0.56)
    n_med = noise(nt, vec, 0.55, detail=6, rough=0.58)
    n_turf = noise(nt, vec, 2.6, detail=6, rough=0.60)
    n_blade = noise(nt, vec, 14.0, detail=5, rough=0.62)
    n_rock = noise(nt, vec, 3.8, detail=8, rough=0.68)

    # Gözü dinlendiren kadifemsi çayır geçişleri
    col = mul_color(nt, vc_bio.outputs['Color'], maprange(nt, n_macro, 0.76, 1.26))
    col = mul_color(nt, col, maprange(nt, n_turf, 0.87, 1.15))
    col = mul_color(nt, col, maprange(nt, n_blade, 0.90, 1.10))

    if season == 'autumn':
        # Zeytin yeşili zemin üstünde altın/turuncu yamalar (düz turuncu "çöl" görünümü yok)
        sun_patch = _rng(nt, n_med, 0.42, 0.66, 0.0, 0.8)
        warm_grass = mix_color(nt, n_turf, (0.250, 0.165, 0.050), (0.370, 0.250, 0.078))
        col = mix_color(nt, sun_patch, col, warm_grass)
    elif season == 'summer':
        sun_patch = maprange(nt, n_med, -0.16, 0.74)
        sun_patch.node.clamp = True
        warm_grass = mix_color(nt, n_turf, (0.150, 0.190, 0.050), (0.235, 0.250, 0.078))
        col = mix_color(nt, sun_patch, col, warm_grass)
    elif season == 'frost':
        # Erken kırağı: yalnızca soğuk/rüzgarlı yamalara ince gümüşi kırağı serpilir, çayır alttan nefes alır!
        # (eski maprange 0..1 → 0.38..0.76 her yeri en az %38 kırağıya boyuyordu: artık yalnız yamalarda)
        frost_patch = _rng(nt, n_macro, 0.52, 0.72, 0.0, 0.55)
        frost_c = mix_color(nt, n_turf, (0.40, 0.45, 0.50), (0.56, 0.62, 0.68))
        col = mix_color(nt, frost_patch, col, frost_c)
    elif season == 'winter':
        # Yumuşatılmış kuzey kışı: kör edici bembeyaz yerine yama yama soft kar + alttan doğal tundra dokusu
        snow_patch = maprange(nt, n_macro, 0.22, 0.72)
        snow_patch.node.clamp = True
        soft_snow = mix_color(nt, n_turf, (0.56, 0.63, 0.72), (0.72, 0.78, 0.85))
        col = mix_color(nt, snow_patch, col, soft_snow)
    else:
        sun_patch = maprange(nt, n_med, -0.22, 0.68)
        sun_patch.node.clamp = True
        warm_grass = mix_color(nt, n_turf, (0.110, 0.185, 0.045), (0.180, 0.240, 0.066))
        col = mix_color(nt, sun_patch, col, warm_grass)

    # KURU OT ve ÇIPLAK TOPRAK (MaskB): kenarı otun gürültüsüyle dağılır, içinde çakıl ve çatlak
    vc_b = N.new('ShaderNodeVertexColor')
    vc_b.layer_name = 'MaskB'
    sep_b = N.new('ShaderNodeSeparateColor')
    Lk.new(vc_b.outputs['Color'], sep_b.inputs['Color'])
    n_peb = N.new('ShaderNodeTexVoronoi')
    n_peb.inputs['Scale'].default_value = 7.5
    Lk.new(vec, n_peb.inputs['Vector'])
    peb_sep = N.new('ShaderNodeSeparateColor')
    Lk.new(n_peb.outputs['Color'], peb_sep.inputs['Color'])
    if season != 'winter':
        dry_c = mix_color(nt, n_turf, (0.215, 0.180, 0.070), (0.330, 0.270, 0.110)) if season != 'frost' else mix_color(nt, n_turf, (0.200, 0.185, 0.110), (0.300, 0.270, 0.170))
        col = mix_color(nt, _mathop(nt, 'MULTIPLY', sep_b.outputs['Green'], _rng(nt, n_med, 0.34, 0.62, 0.10, 0.62)), col, dry_c)
        col = mul_color(nt, col, (0.84, 0.84, 0.82))
    soil_f = _rng(nt, _mathop(nt, 'ADD', sep_b.outputs['Red'], _mathop(nt, 'ADD', _rng(nt, n_turf, 0.25, 0.75, -0.34, 0.34, smooth=False), _rng(nt, n_blade, 0.25, 0.75, -0.16, 0.16, smooth=False))), 0.40, 0.72)
    if season == 'winter':
        soil_c = mix_color(nt, n_turf, (0.30, 0.32, 0.35), (0.50, 0.54, 0.60))
        soil_f = _mathop(nt, 'MULTIPLY', soil_f, 0.55)
    else:
        soil_c = mix_color(nt, n_turf, (0.105, 0.074, 0.043), (0.215, 0.158, 0.095))
        soil_c = mix_color(nt, _rng(nt, n_med, 0.48, 0.66, 0.0, 0.7), soil_c, (0.072, 0.052, 0.034))
        peb_f = _mathop(nt, 'MULTIPLY', _rng(nt, n_peb.outputs['Distance'], 0.34, 0.24), _rng(nt, peb_sep.outputs['Red'], 0.62, 0.70))
        soil_c = mix_color(nt, peb_f, soil_c, mix_color(nt, n_blade, (0.150, 0.135, 0.115), (0.270, 0.250, 0.215)))
        if season == 'frost':
            soil_c = mix_color(nt, _rng(nt, n_med, 0.40, 0.60, 0.0, 0.5), soil_c, (0.42, 0.45, 0.48))
    col = mix_color(nt, soil_f, col, soil_c)

    # Yumuşak patikalar (MaskA.G)
    dirt_add = N.new('ShaderNodeMath')
    dirt_add.operation = 'MULTIPLY_ADD'
    Lk.new(n_turf, dirt_add.inputs[0])
    dirt_add.inputs[1].default_value = 0.42
    Lk.new(sep.outputs['Green'], dirt_add.inputs[2])
    dirt_ramp = N.new('ShaderNodeMapRange')
    dirt_ramp.clamp = True
    dirt_ramp.interpolation_type = 'SMOOTHSTEP'
    dirt_ramp.inputs['From Min'].default_value = 0.50
    dirt_ramp.inputs['From Max'].default_value = 0.90
    Lk.new(dirt_add.outputs[0], dirt_ramp.inputs['Value'])
    dirt_c = mix_color(nt, n_blade,
                       (0.14, 0.11, 0.064) if season != 'winter' else (0.42, 0.48, 0.56),
                       (0.24, 0.19, 0.112) if season != 'winter' else (0.62, 0.70, 0.80))
    col = mix_color(nt, dirt_ramp.outputs['Result'], col, dirt_c)

    # Kıyı kumu / çakılı (MaskA.R)
    sand_add = N.new('ShaderNodeMath')
    sand_add.operation = 'MULTIPLY_ADD'
    Lk.new(n_turf, sand_add.inputs[0])
    sand_add.inputs[1].default_value = 0.34
    Lk.new(sep.outputs['Red'], sand_add.inputs[2])
    sand_ramp = N.new('ShaderNodeMapRange')
    sand_ramp.clamp = True
    sand_ramp.interpolation_type = 'SMOOTHSTEP'
    sand_ramp.inputs['From Min'].default_value = 0.46
    sand_ramp.inputs['From Max'].default_value = 0.86
    Lk.new(sand_add.outputs[0], sand_ramp.inputs['Value'])
    sand_c = mix_color(nt, n_blade,
                       (0.22, 0.18, 0.12) if season != 'winter' else (0.34, 0.40, 0.48),
                       (0.36, 0.31, 0.21) if season != 'winter' else (0.58, 0.66, 0.76))
    col = mix_color(nt, sand_ramp.outputs['Result'], col, sand_c)

    # EĞİM KAYASI (Slope-based Cliff Rock): Normal.Z < 0.92 olan dik kıyı yar'ı, vadi ve sırt yamaçları arduvaz kayaya döner!
    sep_n = N.new('ShaderNodeSeparateXYZ')
    Lk.new(geom.outputs['Normal'], sep_n.inputs['Vector'])
    slope_ramp = N.new('ShaderNodeMapRange')
    slope_ramp.clamp = True
    slope_ramp.interpolation_type = 'SMOOTHSTEP'
    # Yalnız dik yamaç (~37°+) kayaya döner; orta eğimli tepe etekleri çimen kalır (soluk gri hale yok)
    slope_ramp.inputs['From Min'].default_value = 0.58
    slope_ramp.inputs['From Max'].default_value = 0.80
    slope_ramp.inputs['To Min'].default_value = 1.0
    slope_ramp.inputs['To Max'].default_value = 0.0
    Lk.new(sep_n.outputs['Z'], slope_ramp.inputs['Value'])
    cliff_col = mix_color(nt, n_rock,
                          (0.150, 0.142, 0.130) if season != 'winter' else (0.20, 0.23, 0.28),
                          (0.330, 0.315, 0.288) if season != 'winter' else (0.38, 0.42, 0.48))
    col = mix_color(nt, slope_ramp.outputs['Result'], col, cliff_col)

    look = SEASON_LOOK.get(season, SEASON_LOOK['spring'])
    sep_p = N.new('ShaderNodeSeparateXYZ')
    Lk.new(vec, sep_p.inputs['Vector'])
    pz = sep_p.outputs['Z']

    # KATMANLI KAYA (strata): yamaçlarda yataya yakın bantlar + çatlak gürültüsü → sıradağ heykel gibi okunur
    wave = N.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'Z'
    wave.inputs['Scale'].default_value = 0.42
    wave.inputs['Distortion'].default_value = 9.0
    wave.inputs['Detail'].default_value = 3.0
    Lk.new(vec, wave.inputs['Vector'])
    strata = _rng(nt, wave.outputs[1], 0.15, 0.95)
    rock_lo = (0.155, 0.146, 0.132) if season != 'winter' else (0.20, 0.23, 0.28)
    rock_hi = (0.360, 0.345, 0.318) if season != 'winter' else (0.42, 0.46, 0.52)
    strata_col = mix_color(nt, strata, rock_lo, rock_hi)
    strata_col = mul_color(nt, strata_col, maprange(nt, n_rock, 0.55, 1.35))
    n_crk = N.new('ShaderNodeTexVoronoi')
    n_crk.feature = 'DISTANCE_TO_EDGE'
    n_crk.inputs['Scale'].default_value = 4.6
    w_crk = N.new('ShaderNodeVectorMath')
    w_crk.operation = 'ADD'
    Lk.new(vec, w_crk.inputs[0])
    Lk.new(mix_color(nt, n_turf, (0.0, 0.0, 0.0), (0.55, 0.40, 0.65)), w_crk.inputs[1])
    Lk.new(w_crk.outputs[0], n_crk.inputs['Vector'])
    crk = _mathop(nt, 'MULTIPLY', _rng(nt, n_crk.outputs['Distance'], 0.045, 0.0), _rng(nt, n_med, 0.44, 0.60))
    strata_col = mix_color(nt, _mathop(nt, 'MULTIPLY', crk, 0.7), strata_col, (0.030, 0.027, 0.024))
    # Dağ (z > 0.7 m) yamaçlarında kaya baskın; alçak tepe yamaçlarında eski arduvaz tonu kalır
    mtn_w = _rng(nt, pz, 0.7, 1.8)
    rock_mix = _mathop(nt, 'MULTIPLY', slope_ramp.outputs['Result'], mtn_w)
    # Zirveye doğru (1.2 m+) eğimden bağımsız, gürültülü kaya açığa çıkar: uzaktan "dağ" olarak okunur
    hi_rock = _mathop(nt, 'MULTIPLY', _rng(nt, pz, 1.2, 2.4), _rng(nt, n_rock, 0.38, 0.62, 0.25, 1.0))
    rock_mix = _mathop(nt, 'MAXIMUM', rock_mix, hi_rock)
    col = mix_color(nt, rock_mix, col, strata_col)

    # Yüksek çayır: alpin tonda koyulaşır (dağ eteğinden zirveye doğru)
    alp = _rng(nt, pz, 0.6, 2.6)
    col = mix_color(nt, alp, col, mul_color(nt, col, mix_color(nt, n_turf, (0.70, 0.74, 0.62), (0.82, 0.84, 0.70))))

    # SIRT VURGUSU (Cycles pointiness): kaya kenarları aydınlanır, oluklar koyulaşır
    pnt = _rng(nt, geom.outputs['Pointiness'], 0.47, 0.56, 0.82, 1.22)
    edge_col = N.new('ShaderNodeCombineColor')
    Lk.new(pnt, edge_col.inputs['Red'])
    Lk.new(pnt, edge_col.inputs['Green'])
    Lk.new(pnt, edge_col.inputs['Blue'])
    col = mix_color(nt, _mathop(nt, 'MULTIPLY', rock_mix, 0.9), col, mul_color(nt, col, edge_col.outputs['Color']))

    # KIRAĞI: güneşe ters (kuzey) yamaçlar ve gölgeli yüzeyler gümüşi beyaz
    if look['frost'] > 0:
        sun_h = Vector((SUNB.x, SUNB.y, 0.0)).normalized()
        dotn = N.new('ShaderNodeVectorMath')
        dotn.operation = 'DOT_PRODUCT'
        Lk.new(geom.outputs['Normal'], dotn.inputs[0])
        dotn.inputs[1].default_value = (sun_h.x, sun_h.y, 0.0)
        away = _rng(nt, dotn.outputs['Value'], 0.05, -0.35, 0.0, 1.0)
        n_fr = noise(nt, vec, 1.7, detail=5, rough=0.6)
        fr_mask = _mathop(nt, 'MULTIPLY', away, _rng(nt, n_fr, 0.30, 0.62, 0.35, 1.0))
        fr_mask = _mathop(nt, 'MULTIPLY', fr_mask, float(look['frost']) * 0.85)
        frost_col = mix_color(nt, n_blade, (0.62, 0.68, 0.76), (0.80, 0.85, 0.91))
        col = mix_color(nt, fr_mask, col, frost_col)

    # KAR: snow_line üstünde, önce düz yüzeylerde (dik kaya yüzleri açıkta kalır) + kenarı gürültülü
    n_sn = noise(nt, vec, 1.1, detail=6, rough=0.62)
    sn_jit = _mathop(nt, 'ADD', pz, _rng(nt, n_sn, 0.25, 0.75, -0.45, 0.45, smooth=False))
    snow_h = _rng(nt, sn_jit, look['snow_line'] - 0.25, look['snow_line'] + 0.30)
    flat = _rng(nt, sep_n.outputs['Z'], 0.50, 0.82)
    snow_amt = _mathop(nt, 'MULTIPLY', snow_h, flat)
    snow_col = mix_color(nt, n_blade, (0.74, 0.79, 0.88), (0.88, 0.91, 0.96))
    col = mix_color(nt, snow_amt, col, snow_col)

    # Islak kıyı koyulaşması (MaskA.B)
    wet_dark = mix_color(nt, sep.outputs['Blue'], (1.0, 1.0, 1.0), (0.44, 0.48, 0.52))
    col = mul_color(nt, col, wet_dark)

    # GERÇEK CYCLES AMBIENT OCCLUSION: falez dipleri, nehir yatakları ve dağ eteklerinde heykelimsi 3D derinlik!
    ao = N.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.only_local = False
    ao.inputs['Distance'].default_value = 3.2
    ao_ramp = N.new('ShaderNodeMapRange')
    ao_ramp.clamp = True
    ao_ramp.inputs['From Min'].default_value = 0.22
    ao_ramp.inputs['From Max'].default_value = 1.0
    ao_ramp.inputs['To Min'].default_value = 0.54
    ao_ramp.inputs['To Max'].default_value = 1.0
    Lk.new(ao.outputs['AO'], ao_ramp.inputs['Value'])
    ao_col = mix_color(nt, ao_ramp.outputs['Result'], (0.50, 0.56, 0.66), (1.0, 1.0, 1.0))
    col = mul_color(nt, col, ao_col)

    if season == 'winter':
        bsdf_set(bs, **{'Coat Weight': 0.14, 'Coat Roughness': 0.36})

    Lk.new(col, bs.inputs['Base Color'])
    bsdf_set(bs, **{'Roughness': 0.78 if season == 'winter' else 0.88, 'Specular IOR Level': 0.18})

    # KRİTİK: MaskA.Alpha = ada şeffaflık maskesi (deniz tabanı kıyıdan uzaklaşınca 0.0'a pürüzsüzce erir!)
    Lk.new(vc_msk.outputs['Alpha'], bs.inputs['Alpha'])

    # Çayır + kayalık eğimlerde daha güçlü mikro kabartma bump'ı
    bump_h = mix_color(nt, slope_ramp.outputs['Result'], n_blade, n_rock)
    sep_bh = N.new('ShaderNodeSeparateColor')
    Lk.new(bump_h, sep_bh.inputs['Color'])
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.58
    bp.inputs['Distance'].default_value = 0.06
    Lk.new(sep_bh.outputs['Red'], bp.inputs['Height'])
    # Kaya: çatlak ve iri pürüz ayrı, daha derin bir kabartmayla (düz, plastik yamaç kalmaz)
    bp2 = N.new('ShaderNodeBump')
    bp2.inputs['Distance'].default_value = 0.22
    Lk.new(_mathop(nt, 'MULTIPLY', _mathop(nt, 'MAXIMUM', rock_mix, slope_ramp.outputs['Result']), 0.95), bp2.inputs['Strength'])
    Lk.new(_mathop(nt, 'SUBTRACT', n_rock, _mathop(nt, 'MULTIPLY', crk, 0.45)), bp2.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bp2.inputs['Normal'])
    Lk.new(bp2.outputs['Normal'], bs.inputs['Normal'])

    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m


def _make_continent_water_mat(season='spring'):
    """Şeffaf Kıyı Sahanlığı + Canlı İç Buzul Gölleri Shader'ı!
       WInfo: R = derinlik, G = iç göl/nehir (1=iç, 0=kıyı sahanlığı), B = köpük, A = dış kıyı alfa sönümü (0=sonsuz okyanusa erir!)."""
    m = bpy.data.materials.new(f'cont_water_{season}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()

    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    tc = N.new('ShaderNodeTexCoord')
    vec = tc.outputs['Object']

    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = 'WInfo'
    sep = N.new('ShaderNodeSeparateColor')
    Lk.new(vc.outputs['Color'], sep.inputs['Color'])

    n_chop = noise(nt, vec, 1.2, detail=6, rough=0.58)
    n_foam = noise(nt, vec, 3.0, detail=7, rough=0.64)

    # Kıyı sahanlığı: sığ turkuaz -> orta fiyort camgöbeği (dış kenarda alfa=0 ile sonsuz okyanusa kaynaşır!)
    shelf_col = mix_color(nt, sep.outputs['Red'],
                          (0.068, 0.225, 0.255) if season != 'winter' else (0.095, 0.205, 0.265),
                          (0.018, 0.068, 0.115) if season != 'winter' else (0.015, 0.052, 0.092))

    # İç buzul gölleri: kıyıda turkuaz, merkezde derin safir!
    lake_ramp = N.new('ShaderNodeValToRGB')
    lake_ramp.color_ramp.interpolation = 'EASE'
    lel = lake_ramp.color_ramp.elements
    lel[0].position = 0.0
    lel[0].color = (0.068, 0.215, 0.235, 1.0)
    lel[1].position = 0.44
    lel[1].color = (0.014, 0.062, 0.132, 1.0)
    Lk.new(sep.outputs['Red'], lake_ramp.inputs['Fac'])
    lake_col = mul_color(nt, lake_ramp.outputs['Color'], maprange(nt, n_chop, 0.82, 1.22))

    water_col = mix_color(nt, sep.outputs['Green'], shelf_col, lake_col)

    # Organik beyaz kıyı dalga köpüğü
    foam_mul = N.new('ShaderNodeMath')
    foam_mul.operation = 'MULTIPLY'
    Lk.new(sep.outputs['Blue'], foam_mul.inputs[0])
    Lk.new(maprange(nt, n_foam, 0.28, 1.55), foam_mul.inputs[1])
    foam_ramp = N.new('ShaderNodeMapRange')
    foam_ramp.clamp = True
    foam_ramp.interpolation_type = 'SMOOTHSTEP'
    foam_ramp.inputs['From Min'].default_value = 0.36
    foam_ramp.inputs['From Max'].default_value = 0.86
    Lk.new(foam_mul.outputs[0], foam_ramp.inputs['Value'])
    col = mix_color(nt, foam_ramp.outputs['Result'], water_col, (0.72, 0.84, 0.89))

    if season in ('winter', 'frost'):
        vor_ice = N.new('ShaderNodeTexVoronoi')
        vor_ice.feature = 'DISTANCE_TO_EDGE'
        vor_ice.inputs['Scale'].default_value = 1.9
        Lk.new(vec, vor_ice.inputs['Vector'])
        crack = N.new('ShaderNodeMapRange')
        crack.clamp = True
        crack.inputs['From Min'].default_value = 0.0
        crack.inputs['From Max'].default_value = 0.075
        crack.inputs['To Min'].default_value = 1.0
        crack.inputs['To Max'].default_value = 0.0
        Lk.new(vor_ice.outputs['Distance'], crack.inputs['Value'])
        ice_base = mix_color(nt, n_chop, (0.34, 0.56, 0.72), (0.66, 0.82, 0.93))
        ice_col = mix_color(nt, crack.outputs['Result'], ice_base, (0.92, 0.97, 1.0))
        # Buz üstünde rüzgârın savurduğu kar tozu lekeleri
        n_dust = noise(nt, vec, 0.85, detail=5, rough=0.62)
        dust = _rng(nt, n_dust, 0.50, 0.68, 0.0, 0.75 if season == 'winter' else 0.45)
        ice_col = mix_color(nt, dust, ice_col, (0.84, 0.88, 0.93))
        if season == 'winter':
            ice_f = sep.outputs['Green']
        else:
            # Kırağı: göller kıyıdan ortaya doğru buz tutar (sığ kısımlar tamamen donmuş, ortada açık su gölü)
            n_edge = noise(nt, vec, 0.7, detail=4, rough=0.55)
            depth_j = _mathop(nt, 'ADD', sep.outputs['Red'], _rng(nt, n_edge, 0.3, 0.7, -0.12, 0.12, smooth=False))
            edge_ice = _rng(nt, depth_j, 0.62, 0.40)
            ice_f = _mathop(nt, 'MULTIPLY', edge_ice, sep.outputs['Green'])
        col = mix_color(nt, ice_f, col, ice_col)

    Lk.new(col, bs.inputs['Base Color'])
    bsdf_set(bs, **{'Roughness': 0.24, 'IOR': 1.18, 'Specular IOR Level': 0.14})

    # Şeffaf dış kıyı sönümü: WInfo.Alpha (iç göllerde 0.96, dış kıyı sahanlığında 0.85 -> 0.0 yumuşak geçiş!)
    Lk.new(vc.outputs['Alpha'], bs.inputs['Alpha'])

    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.42
    bp.inputs['Distance'].default_value = 0.14
    Lk.new(n_chop, bp.inputs['Height'])
    Lk.new(bp.outputs['Normal'], bs.inputs['Normal'])
    Lk.new(bs.outputs[0], out.inputs['Surface'])
    return m


def _oriented_bridge(mb, bx, by, ax, ay, prng, length=3.2):
    a = Vector((ax, ay, 0.0)).normalized()
    p = Vector((-a.y, a.x, 0.0))
    c = Vector((bx, by, 0.0))
    L = length
    W_DECK = 0.66
    n = 16
    arch = lambda t: 0.08 + 0.26 * math.cos(math.pi * t / L)
    slate_hi = (0.34, 0.41, 0.49)
    slate_lo = (0.22, 0.28, 0.35)
    oak_dk = (0.22, 0.14, 0.08)
    oak_md = (0.33, 0.22, 0.13)

    for sp_s in (-1, 1):
        sp = sp_s * (W_DECK + 0.06)
        for i in range(8):
            t = -L / 2 + (i + 0.5) * L / 8.0
            zt = arch(t) - 0.02
            h_wall = 0.16 if abs(t) < L * 0.24 else 0.46
            qc = c + a * t + p * sp + Vector((0, 0, zt - h_wall / 2))
            mb.obox(qc, a * (L / 16.0 + 0.02), p * 0.11, Vector((0, 0, h_wall / 2)),
                    jit(slate_hi if h_wall < 0.25 else slate_lo, prng, 0.09), 'cliff')
    for i in range(n):
        t = -L / 2 + (i + 0.5) * L / n
        cc = c + a * t + Vector((0, 0, arch(t)))
        mb.obox(cc, a * (L / n / 2 - 0.01), p * W_DECK, Vector((0, 0, 0.034)), jit(oak_md, prng, 0.14), 'woodh')
    for sp_s in (-1, 1):
        sp = sp_s * (W_DECK + 0.03)
        prev_b = None
        for i in range(5):
            t = -L / 2 + 0.12 + i * (L - 0.24) / 4.0
            base = c + a * t + p * sp + Vector((0, 0, arch(t) + 0.02))
            top = base + Vector((0, 0, 0.50))
            mb.box(base.x - 0.048, base.y - 0.048, base.z, base.x + 0.048, base.y + 0.048, top.z, oak_dk, 'wood')
            if prev_b is not None:
                mb.cyl(prev_b + Vector((0, 0, 0.44)), base + Vector((0, 0, 0.44)), 0.034, None, 6, oak_md, 'woodh')
                mb.cyl(prev_b + Vector((0, 0, 0.14)), base + Vector((0, 0, 0.14)), 0.024, None, 6, oak_dk, 'woodh')
                mb.cyl(prev_b + Vector((0, 0, 0.14)), base + Vector((0, 0, 0.44)), 0.018, None, 5, oak_md, 'woodh')
            prev_b = base
    for end_s in (-1, 1):
        ep = c + a * (end_s * (L / 2 + 0.15))
        for sp_s in (-1, 1):
            ap = ep + p * (sp_s * (W_DECK + 0.13))
            mb.obox(ap + Vector((0, 0, 0.18)), a * 0.22, p * 0.22, Vector((0, 0, 0.28)), slate_lo, 'cliff')
            mb.obox(ap + Vector((0, 0, 0.48)), a * 0.24, p * 0.24, Vector((0, 0, 0.05)), slate_hi, 'cliff')
            _bridge_brazier(mb, ap + Vector((0, 0, 0.53)), prng)


def _rune_circle(mb, cx, cy, z0, prng):
    slate = _slate_color(prng, 0.21, 0.29)
    _faceted_prism(mb, cx, cy, z0 - 0.06, 0.36, 0.85, 0.64, 7, prng, slate, 'cliff')
    mb.sphere((cx, cy, z0 + 0.42), 0.18, (1.0, 1.0, 1.4), (0.35, 0.88, 1.0), 'lamp', 8, 5)
    for k in range(5):
        a = k * (math.pi * 2 / 5.0) + prng.uniform(-0.15, 0.15)
        r = prng.uniform(2.0, 2.5)
        px, py = cx + math.cos(a) * r, cy + math.sin(a) * r
        h = prng.uniform(1.35, 2.05)
        _faceted_prism(mb, px, py, z0 - 0.10, h, 0.34, 0.15, 5, prng, jit(slate, prng, 0.10), 'cliff')
        mb.box(px - 0.035, py - 0.035, z0 + h * 0.35, px + 0.035, py + 0.035, z0 + h * 0.72, (0.42, 0.90, 1.0), 'lamp')


def _goblin_camp_landmark(mb, cx, cy, z0, prng):
    for k in range(8):
        a = k * (math.pi * 2 / 8.0)
        mb.rock((cx + math.cos(a) * 0.46, cy + math.sin(a) * 0.46, z0 + 0.05), (0.15, 0.13, 0.09), (0.20, 0.21, 0.22), 'cliff', 1, prng)
    mb.sphere((cx, cy, z0 + 0.10), 0.28, (1.1, 1.0, 0.45), (1.0, 0.42, 0.08), 'lamp', 8, 5)
    for k in range(3):
        a = k * 2.09 + 0.5
        px, py = cx + math.cos(a) * 1.9, cy + math.sin(a) * 1.9
        for j in range(-2, 3):
            ox, oy = -math.sin(a) * j * 0.22, math.cos(a) * j * 0.22
            mb.cyl((px + ox, py + oy, z0 - 0.08), (px + ox, py + oy, z0 + prng.uniform(0.82, 1.18)),
                   0.08, 0.02, 6, jit((0.26, 0.16, 0.09), prng, 0.14), 'wood')


def _mine_vein_landmark(mb, cx, cy, z0, prng):
    """Maden bölgesinin arka sırtında okunaklı 2-3'lü kayalık küme + parlayan altın damarları."""
    # Eski yapıştırılmış prizma dağ kaldırıldı: alçak yontulmuş kayalık kalır (inşa alanını örtmez)
    nordic_cliff(mb, cx - 1.1, cy - 1.2, z0, 1.05, 0.95, 0.95, prng)
    nordic_cliff(mb, cx + 1.1, cy - 1.1, z0, 1.25, 1.05, 1.05, prng)
    for k in range(5):
        a = prng.uniform(0, 6.283)
        r = prng.uniform(0.9, 2.2)
        ox, oy = cx + math.cos(a) * r, cy + math.sin(a) * r
        s = prng.uniform(0.22, 0.36)
        mb.rock((ox, oy, z0 + s * 0.22), (s * 1.15, s * 0.9, s * 0.75), (0.30, 0.35, 0.42), 'cliff', 1, prng, rough=0.32)
        if k % 2 == 0:
            mb.rock((ox + 0.06, oy + 0.06, z0 + s * 0.44), (s * 0.46, s * 0.36, s * 0.38), (0.90, 0.70, 0.22), 'gold', 1, prng, rough=0.28)


def _clump_mesh(name, rng, n_blades, radius, kind='grass', petal_col=None):
    """Tek çim/çiçek/yaprak öbeği mesh'i (1 birim boy). Nokta öznitelikleri:
       tip (0 dip → 1 uç), pet (1 = çiçek taç yaprağı / döküntü yaprağı: rengi 'vc' den gelir), vc (renk)."""
    V, F, TIP, PET, VC = [], [], [], [], []

    def add_v(p, tip, pet, vc):
        V.append(p)
        TIP.append(tip)
        PET.append(pet)
        VC.append((vc[0], vc[1], vc[2], 1.0))
        return len(V) - 1

    if kind == 'litter':
        # Yere yatık, hafif kıvrık yaprak pulları (sonbahar/kırağı döküntüsü)
        for _ in range(n_blades):
            a = rng.uniform(0, 6.283)
            r = rng.uniform(0.0, radius)
            cx, cy = math.cos(a) * r, math.sin(a) * r
            th = rng.uniform(0, 6.283)
            s = rng.uniform(0.022, 0.040)
            col = petal_col[rng.randrange(len(petal_col))]
            col = tuple(min(1.0, max(0.0, c * rng.uniform(0.75, 1.2))) for c in col)
            ca, sa = math.cos(th), math.sin(th)
            z = rng.uniform(0.02, 0.10)   # öbek z ölçeği ~0.12 m: yerden 2-12 mm
            pts = [(-1.0, 0.0), (0.0, 0.45), (1.0, 0.0), (0.0, -0.45)]
            ids = [add_v((cx + (px * ca - py * sa) * s, cy + (px * sa + py * ca) * s, z + (0.05 if px == 0 else 0.0)), 0.5, 1.0, col)
                   for px, py in pts]
            F.append((ids[0], ids[1], ids[2]))
            F.append((ids[0], ids[2], ids[3]))
    else:
        for b in range(n_blades):
            a = rng.uniform(0, 6.283)
            r = radius * math.sqrt(rng.uniform(0.0, 1.0))
            bx, by = math.cos(a) * r, math.sin(a) * r
            h = rng.uniform(0.55, 1.0)
            w = rng.uniform(0.010, 0.016)          # metre: 15360 px'te ~1 px
            face = rng.uniform(0, 6.283)
            lean_dir = a + rng.gauss(0.0, 0.5)
            lean = rng.uniform(0.012, 0.05) * h
            fx, fy = math.cos(face) * w * 0.5, math.sin(face) * w * 0.5
            lx_, ly_ = math.cos(lean_dir) * lean, math.sin(lean_dir) * lean
            g = (0.0, 0.0, 0.0)
            v0 = add_v((bx - fx, by - fy, 0.0), 0.0, 0.0, g)
            v1 = add_v((bx + fx, by + fy, 0.0), 0.0, 0.0, g)
            v2 = add_v((bx - fx * 0.6 + lx_ * 0.35, by - fy * 0.6 + ly_ * 0.35, h * 0.55), 0.55, 0.0, g)
            v3 = add_v((bx + fx * 0.6 + lx_ * 0.35, by + fy * 0.6 + ly_ * 0.35, h * 0.55), 0.55, 0.0, g)
            v4 = add_v((bx + lx_, by + ly_, h), 1.0, 0.0, g)
            F.extend([(v0, v1, v3), (v0, v3, v2), (v2, v3, v4)])
        if kind == 'flower':
            for _ in range(rng.randint(3, 5)):
                a = rng.uniform(0, 6.283)
                r = radius * rng.uniform(0.1, 0.8)
                fx0, fy0 = math.cos(a) * r, math.sin(a) * r
                fz = rng.uniform(0.85, 1.15)
                v_s0 = add_v((fx0 - 0.004, fy0, 0.0), 0.0, 0.0, (0, 0, 0))
                v_s1 = add_v((fx0 + 0.004, fy0, 0.0), 0.0, 0.0, (0, 0, 0))
                v_s2 = add_v((fx0, fy0, fz), 0.8, 0.0, (0, 0, 0))
                F.append((v_s0, v_s1, v_s2))
                col = petal_col
                hub = add_v((fx0, fy0, fz + 0.01), 1.0, 1.0, tuple(c * 0.7 for c in col))
                ring = []
                for k in range(6):
                    pa = k * 1.047 + rng.uniform(-0.1, 0.1)
                    ring.append(add_v((fx0 + math.cos(pa) * 0.02, fy0 + math.sin(pa) * 0.02, fz - 0.03), 1.0, 1.0, col))
                for k in range(6):
                    F.append((hub, ring[k], ring[(k + 1) % 6]))

    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    me.update()
    a_tip = me.attributes.new('tip', 'FLOAT', 'POINT')
    a_tip.data.foreach_set('value', np.array(TIP, np.float32))
    a_pet = me.attributes.new('pet', 'FLOAT', 'POINT')
    a_pet.data.foreach_set('value', np.array(PET, np.float32))
    a_vc = me.color_attributes.new('vc', 'FLOAT_COLOR', 'POINT')
    a_vc.data.foreach_set('color', np.array(VC, np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    return me


def _make_cont_grass_mat(season):
    """Çim öbeği shader'ı: öbek başı renk (instancer 'gcol'), dipten uca gradyan, mevsim ucu, çiçek/yaprak rengi,
    arkadan aydınlatmada hafif yaprak ışık geçirgenliği."""
    look = SEASON_LOOK[season]
    m = bpy.data.materials.new(f'cont_grass_{season}')
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')

    a_g = N.new('ShaderNodeAttribute')
    a_g.attribute_type = 'INSTANCER'
    a_g.attribute_name = 'gcol'
    a_tip = N.new('ShaderNodeAttribute')
    a_tip.attribute_name = 'tip'
    a_pet = N.new('ShaderNodeAttribute')
    a_pet.attribute_name = 'pet'
    a_vc = N.new('ShaderNodeAttribute')
    a_vc.attribute_name = 'vc'

    dark = _mulc(nt, a_g.outputs['Color'], (0.42, 0.46, 0.40))
    bright = N.new('ShaderNodeMix')
    bright.data_type = 'RGBA'
    bright.blend_type = 'ADD'
    bright.clamp_result = True
    bright.inputs['Factor'].default_value = 1.0
    Lk.new(_mulc(nt, a_g.outputs['Color'], (1.55, 1.50, 1.45)), bright.inputs['A'])
    bright.inputs['B'].default_value = (*look['tip_add'], 1.0)
    col = N.new('ShaderNodeMix')
    col.data_type = 'RGBA'
    Lk.new(a_tip.outputs['Factor'], col.inputs['Factor'])
    Lk.new(dark, col.inputs['A'])
    Lk.new(bright.outputs['Result'], col.inputs['B'])
    col_out = col.outputs['Result']
    if look['tip_white'] > 0:
        # Kırağı / kar: uçlar beyazlaşır (tip^2 ile yalnız uç kısım)
        sq = N.new('ShaderNodeMath')
        sq.operation = 'POWER'
        Lk.new(a_tip.outputs['Factor'], sq.inputs[0])
        sq.inputs[1].default_value = 2.0
        wm = N.new('ShaderNodeMath')
        wm.operation = 'MULTIPLY'
        Lk.new(sq.outputs[0], wm.inputs[0])
        wm.inputs[1].default_value = look['tip_white']
        col_out = mix_color(nt, wm.outputs[0], col_out, (0.80, 0.86, 0.93))
    fin = N.new('ShaderNodeMix')
    fin.data_type = 'RGBA'
    Lk.new(a_pet.outputs['Factor'], fin.inputs['Factor'])
    Lk.new(col_out, fin.inputs['A'])
    Lk.new(a_vc.outputs['Color'], fin.inputs['B'])
    Lk.new(fin.outputs['Result'], bs.inputs['Base Color'])
    bsdf_set(bs, **{'Roughness': 0.62 if look['tip_white'] < 0.5 else 0.5, 'Specular IOR Level': 0.22,
                    'Transmission Weight': 0.0})
    # Arkadan gelen güneşte yaprak dokusu parlasın: Principled + Translucent karışımı
    tr = N.new('ShaderNodeBsdfTranslucent')
    Lk.new(fin.outputs['Result'], tr.inputs['Color'])
    mx = N.new('ShaderNodeMixShader')
    mx.inputs['Fac'].default_value = 0.22
    Lk.new(bs.outputs[0], mx.inputs[1])
    Lk.new(tr.outputs[0], mx.inputs[2])
    Lk.new(mx.outputs[0], out.inputs['Surface'])
    return m


def _make_scatter_gn(name, src_coll):
    """Geometry Nodes: noktalardaki 'vid' (öbek türü), 'rz' (dönüş), 'sc' (ölçek) özniteliklerine göre
    öbek koleksiyonundan instance yerleştirir. Instance'lar GPU'da paylaşılır: 700 bin öbek düşük VRAM."""
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, Lk = ng.nodes, ng.links
    gi = N.new('NodeGroupInput')
    go = N.new('NodeGroupOutput')
    ci = N.new('GeometryNodeCollectionInfo')
    ci.transform_space = 'ORIGINAL'
    ci.inputs['Collection'].default_value = src_coll
    ci.inputs['Separate Children'].default_value = True
    ci.inputs['Reset Children'].default_value = True
    iop = N.new('GeometryNodeInstanceOnPoints')
    iop.inputs['Pick Instance'].default_value = True

    def named(attr, dtype):
        n = N.new('GeometryNodeInputNamedAttribute')
        n.data_type = dtype
        n.inputs['Name'].default_value = attr
        return n.outputs['Attribute']

    comb = N.new('ShaderNodeCombineXYZ')
    Lk.new(named('rz', 'FLOAT'), comb.inputs['Z'])
    e2r = N.new('FunctionNodeEulerToRotation')
    Lk.new(comb.outputs['Vector'], e2r.inputs['Euler'])
    Lk.new(gi.outputs[0], iop.inputs['Points'])
    Lk.new(ci.outputs[0], iop.inputs['Instance'])
    Lk.new(named('vid', 'INT'), iop.inputs['Instance Index'])
    Lk.new(e2r.outputs[0], iop.inputs['Rotation'])
    Lk.new(named('sc', 'FLOAT_VECTOR'), iop.inputs['Scale'])
    Lk.new(iop.outputs['Instances'], go.inputs[0])
    return ng


def _scatter_points(name, coll, P, vid, rz, scale_xyz, gcol, gn):
    """Nokta bulutu (yüzsüz mesh) + öznitelikler + GN instancer nesnesi."""
    n = len(P)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n)
    me.vertices.foreach_set('co', P.astype(np.float32).ravel())
    me.update()
    me.attributes.new('vid', 'INT', 'POINT').data.foreach_set('value', vid.astype(np.int32))
    me.attributes.new('rz', 'FLOAT', 'POINT').data.foreach_set('value', rz.astype(np.float32))
    me.attributes.new('sc', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', scale_xyz.astype(np.float32).ravel())
    gc = np.concatenate([gcol.astype(np.float32), np.ones((n, 1), np.float32)], axis=1)
    me.attributes.new('gcol', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', gc.ravel())
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.parent = MIRROR
    mod = ob.modifiers.new('scatter', 'NODES')
    mod.node_group = gn
    return ob


def _build_clump_library(season, seed):
    """Mevsime göre öbek kütüphanesi: 0-5 çim, sonra çiçek, sonra döküntü yaprak türleri.
    Dönen: (koleksiyon, grass_ids, flower_ids, litter_ids). Koleksiyon sahneye bağlanmaz (görünmez kaynak)."""
    look = SEASON_LOOK[season]
    rng = random.Random(seed + 404)
    src = bpy.data.collections.new(f'_clumps_{season}')
    mat = _make_cont_grass_mat(season)
    idx = 0
    grass_ids, flower_ids, litter_ids = [], [], []

    def add(me):
        nonlocal idx
        me.materials.append(mat)
        # Collection Info çocukları ADA göre sıralar: sıra numarası öneki → instance indeksi = kütüphane sırası
        ob = bpy.data.objects.new(f'{idx:03d}_{me.name}', me)
        src.objects.link(ob)
        idx += 1
        return idx - 1

    for k in range(6):
        grass_ids.append(add(_clump_mesh(f'_cl_g{k}_{season}', rng, rng.randint(9, 16), rng.uniform(0.06, 0.10), 'grass')))
    for k, pc in enumerate(look['flowers'][1]):
        flower_ids.append(add(_clump_mesh(f'_cl_f{k}_{season}', rng, rng.randint(5, 8), 0.07, 'flower', petal_col=pc)))
    if look['litter'][0] > 0:
        for k in range(3):
            litter_ids.append(add(_clump_mesh(f'_cl_l{k}_{season}', rng, rng.randint(14, 22), 0.30, 'litter', petal_col=look['litter'][1])))
    return src, grass_ids, flower_ids, litter_ids


class _NavOnlyDone(Exception):
    pass


def _export_nav_obstacles(geo, gx, gy, z_arr, mtn_final, lake_depth, water_z):
    """Sunucu A* ızgarası için dağ ve göl engel maskesi (server/terrain_obstacles_<seed>.json → 'grid').
    Ekranda (izometrik izdüşümde) dağ GÖRÜNEN her mantıksal hücre engeldir: yüksekliği z olan nokta ekranda
    z·cos(ELEV)·PPU1/ölçek mantıksal birim yukarı çıkar. Böylece birlik, resimde dağ olan hiçbir pikselin
    üstünden yürümez; dağın etrafından dolaşır. Göller de su yüzeyinin (Z = water_z) ekran izdüşümüyle."""
    import base64
    CELLN = 10.0
    cols = int(math.ceil(float(geo['worldW']) / CELLN))
    rows = int(math.ceil(float(geo['worldH']) / CELLN))
    lx, ly = _g_to_l(gx, gy)
    k_h = PPU1 * math.cos(ELEV) / CONT_WORLD_SCALE   # 1 m yükseklik = 9.6 mantıksal birim ekran-yukarı

    def raster(sel, zz):
        grid = np.zeros((rows, cols), np.uint8)
        if not np.any(sel):
            return grid
        cx = np.floor(lx[sel] / CELLN).astype(np.int64)
        cy = np.floor((ly[sel] - k_h * zz) / CELLN).astype(np.int64)
        ok = (cx >= 0) & (cx < cols) & (cy >= 0) & (cy < rows)
        grid[cy[ok], cx[ok]] = 1
        return grid

    m_sel = mtn_final > 0.45
    mtn = raster(m_sel, z_arr[m_sel])
    w_sel = lake_depth > 0.30
    lake = raster(w_sel, np.full(int(w_sel.sum()), water_z, np.float32))

    def close3(g):
        # 3×3 kapanış: izdüşümdeki tek hücrelik delikleri kapat (yolu sızdırmasın)
        pad = np.pad(g, 1)
        dil = np.zeros_like(g)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                dil |= pad[1 + dy:1 + dy + g.shape[0], 1 + dx:1 + dx + g.shape[1]]
        pad2 = np.pad(dil, 1, constant_values=1)
        ero = np.ones_like(g)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ero &= pad2[1 + dy:1 + dy + g.shape[0], 1 + dx:1 + dx + g.shape[1]]
        return ero

    mtn = close3(mtn)
    lake = close3(lake)
    enc = lambda g: base64.b64encode(np.packbits(g.ravel()).tobytes()).decode('ascii')
    map_id = geo.get('mapId', 'm8')
    fname = f"terrain_obstacles_{int(geo['seed'])}.json" if map_id == 'm8' else f"terrain_obstacles_{map_id}_{int(geo['seed'])}.json"
    out_p = os.path.join(TRIAL_DIR or os.path.join(ROOT, 'server'), fname)      # deneme, sunucunun engel ızgarasını ezmesin
    data = json.load(open(out_p, encoding='utf-8')) if os.path.exists(out_p) else {'seed': int(geo['seed']), 'mapId': map_id}
    data['grid'] = {'cell': CELLN, 'cols': cols, 'rows': rows, 'encoding': 'base64-packbits-rowmajor',
                    'mountain': enc(mtn), 'lake': enc(lake)}
    with open(out_p + '.tmp', 'w', encoding='utf-8') as fh:
        json.dump(data, fh)
    safe_replace(out_p + '.tmp', out_p)
    print(f'[continent nav] engel ızgarası yazıldı: {cols}x{rows}, dağ hücresi={int(mtn.sum())}, göl hücresi={int(lake.sum())} -> {out_p}')


def _build_continent_scene(coll, geo, season='spring'):
    # Tüm mevsimler AYNI yerleşimi kullanır (ağaç, kaya, köprü birebir aynı yerde) → istemcideki
    # mevsim çapraz geçişinde nesneler kaymaz, yalnız renk/örtü değişir.
    prng = random.Random(geo['seed'] + 7)
    np_rng = np.random.default_rng(geo['seed'] + 7)
    look = SEASON_LOOK[season]

    world_w = float(geo['worldW'])
    world_h = float(geo['worldH'])
    zones = geo['zones']
    edges = geo['edges']
    roads = geo.get('roads', [])

    gc_x, gc_y = _l_to_g(world_w * 0.5, world_h * 0.5)
    half_u = (world_w * CONT_WORLD_SCALE * 0.5) / PPU1
    half_v = (world_h * CONT_WORLD_SCALE * 0.5) / PPU1
    half_w = half_v / math.sin(ELEV)
    pad_u, pad_w = 8.0, 10.0

    # Sık arazi ızgarası (~0.17 m hücre): sıradağ sırtları ve yamaçlar keskin, 15360 px'te ~11 px/hücre
    nu = 700 if FAST else 1400
    nw = 625 if FAST else 1250
    if geo.get('mapId', 'm8') != 'm8':
        # Küçük haritalarda hücre boyu (~0.17 m) aynı kalsın: ızgara dünya boyutuyla orantılı
        nu = max(64, int(round(nu * world_w / 3100.0)))
        nw = max(64, int(round(nw * world_h / 2000.0)))
    us = np.linspace(-(half_u + pad_u), half_u + pad_u, nu + 1, dtype=np.float32)
    ws = np.linspace(-(half_w + pad_w), half_w + pad_w, nw + 1, dtype=np.float32)
    uu, ww = np.meshgrid(us, ws, indexing='ij')
    gx = (gc_x + (uu + ww) / SQ2).ravel()
    gy = (gc_y + (ww - uu) / SQ2).ravel()
    lx, ly = _g_to_l(gx, gy)
    n_pts = len(gx)

    zone_id = np.full(n_pts, -1, dtype=np.int32)
    for z in zones:
        poly = z['poly']
        xs = [pt[0] for pt in poly]
        ys = [pt[1] for pt in poly]
        m = (lx >= min(xs) - 1.0) & (lx <= max(xs) + 1.0) & (ly >= min(ys) - 1.0) & (ly <= max(ys) + 1.0)
        if not np.any(m):
            continue
        hit = _pts_in_poly_np(lx[m], ly[m], poly)
        zone_id[np.flatnonzero(m)[hit]] = z['id']

    in_land = zone_id >= 0
    coast_segs, river_segs = [], []
    for e in edges:
        pts = e['path']
        for i in range(len(pts) - 1):
            seg = (pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
            if e['zoneB'] == -1:
                coast_segs.append(seg)
            elif e['kind'] in ('river', 'bridge'):
                river_segs.append(seg)

    road_segs = []
    for a_id, b_id in roads:
        za, zb = zones[a_id], zones[b_id]
        mx = (za['cx'] + zb['cx']) * 0.5 + (14.0 if a_id % 2 == 0 else -14.0)
        my = (za['cy'] + zb['cy']) * 0.5 + (-12.0 if b_id % 2 == 0 else 12.0)
        road_segs.append((za['cx'], za['cy'], mx, my))
        road_segs.append((mx, my, zb['cx'], zb['cy']))

    d_coast_l = _min_seg_dist_np(lx, ly, coast_segs, max_pad=640.0)
    L_TO_M = CONT_WORLD_SCALE / PPU1
    sd_land = np.where(in_land, d_coast_l * L_TO_M, -d_coast_l * L_TO_M)
    coast_wob = (0.46 * np.sin(0.28 * gx + 0.21 * gy + 0.7) * np.cos(0.24 * gy - 0.19 * gx)
                 + 0.20 * np.sin(0.75 * gx - 0.62 * gy + 1.8))
    sd_eff = sd_land + coast_wob * np.clip(1.0 - np.abs(sd_land) / 4.5, 0.0, 1.0)

    lake_depth = np.zeros(n_pts, dtype=np.float32)
    lake_bank = np.zeros(n_pts, dtype=np.float32)
    lake_zones = [z for z in zones if z['biome'] == 'lake_fish']
    for lz in lake_zones:
        # Organik göl kıyısı: göle özel rastgele harmonikler + alan bükmesi (eski sin(3a) formülü kalp şekli veriyordu)
        lrng = np.random.default_rng(int(geo['seed']) * 31 + int(lz['id']) * 7919)
        dx_m = (lx - lz['cx']) * L_TO_M
        dy_m = (ly - lz['cy']) * L_TO_M
        sel = (np.abs(dx_m) < 9.0) & (np.abs(dy_m) < 9.0)
        dist = np.full(n_pts, 99.0, np.float32)
        rad = np.full(n_pts, 4.35, np.float32)
        if np.any(sel):
            wx_ = dx_m[sel] + 0.85 * _fbm(gx[sel] * 0.32, gy[sel] * 0.32, 3, seed=int(lz['id']) * 17 + 3)
            wy_ = dy_m[sel] + 0.85 * _fbm(gx[sel] * 0.32 + 41.7, gy[sel] * 0.32 - 13.1, 3, seed=int(lz['id']) * 17 + 9)
            ang = np.arctan2(wy_, wx_)
            r_ = np.full(wx_.shape, 4.35, np.float32)
            for k in (2, 3, 4, 5, 7):
                r_ += (lrng.uniform(0.16, 0.42) / (k ** 0.55)) * np.sin(ang * k + lrng.uniform(0, 6.283))
            rad[sel] = r_
            stretch = lrng.uniform(0.86, 1.14)
            dist[sel] = np.hypot(wx_ * stretch, wy_ / stretch)
        t_in = np.clip((rad - dist) / 1.15, 0.0, 1.0)
        t_in = t_in * t_in * (3.0 - 2.0 * t_in)
        lake_depth = np.maximum(lake_depth, t_in)
        lake_bank = np.maximum(lake_bank, np.clip(1.0 - np.abs(dist - rad) / 0.62, 0.0, 1.0))

    d_riv_m = _min_seg_dist_np(lx, ly, river_segs, max_pad=180.0) * L_TO_M if river_segs else np.full(n_pts, 99.0, np.float32)
    riv_wob = 0.26 * np.sin(0.45 * gx + 0.38 * gy) + 0.12 * np.cos(1.1 * gx - 0.9 * gy)
    riv_in = np.clip((1.12 - (d_riv_m + riv_wob)) / 0.68, 0.0, 1.0)
    riv_in = riv_in * riv_in * (3.0 - 2.0 * riv_in)
    riv_bank = np.clip(1.0 - np.abs(d_riv_m - 1.15) / 0.62, 0.0, 1.0)

    d_road_m = _min_seg_dist_np(lx, ly, road_segs, max_pad=140.0) * L_TO_M if road_segs else np.full(n_pts, 99.0, np.float32)
    road_wob = 0.34 * np.sin(0.35 * gx - 0.42 * gy) + 0.16 * np.cos(0.9 * gx + 0.7 * gy)
    road_m = np.clip((0.58 - (d_road_m + road_wob)) / 0.88, 0.0, 1.0) * 0.46 * (sd_eff > 1.4)

    # =====================================================================
    # SIFIR PARALAKS 3D KABARTMA YÜKSELTİ HARİTASI (Z = 0.0m Kara Referansı!)
    # • İnşa edilebilir tüm bölge merkezleri, başlangıç ovaları ve sınır tabanı Z = 0.0m (±0.08m)
    #   düzlemindedir → Phaser iso(gx,gy) ve redrawBorders 0 piksel kaymayla birebir oturur!
    # • Okyanus yüzeyi Z = -0.85m, deniz tabanı -2.20m'ye iner → kıyı boyunca dik 0.85m kayalık
    #   yar (escarpment) ve okyanus gölgesi oluşur!
    # • İnşa dışı sınır sırtları ve dağ etekleri +0.55..+1.35m kabararak dağ silsilelerini taşır!
    # =====================================================================
    water_z = -0.85
    sea_t = np.clip(-(sd_eff + 0.35) / 9.0, 0.0, 1.0)
    z_sea = -0.94 - 1.26 * (sea_t ** 0.78)

    # Kıyı yar'ı: sd_eff = -0.55m (deniz tabanı) → sd_eff = +0.75m (Z = 0.0m kara düzlemi!)
    escarp_t = np.clip((sd_eff + 0.55) / 1.30, 0.0, 1.0)
    escarp_s = escarp_t * escarp_t * (3.0 - 2.0 * escarp_t)

    # Doğal mikro çayır dalgalanması (±0.075m — sıfır paralaks hatası)
    micro_roll = (0.050 * np.sin(0.11 * gx + 0.09 * gy + 0.5) * np.cos(0.09 * gy - 0.08 * gx)
                  + 0.025 * np.sin(0.28 * gx - 0.24 * gy + 1.4))

    # İnşa edilemeyen sınır sırtları & maden/goblin eteklerinde 3D tepe kabartması (yol & merkez açıklıklar hariç!)
    min_d_center = np.full(n_pts, 99.0, dtype=np.float32)
    highland_boost = np.zeros(n_pts, dtype=np.float32)
    spawn_flat = np.zeros(n_pts, dtype=np.float32)
    for z in zones:
        dm = np.hypot((lx - z['cx']) * L_TO_M, (ly - z['cy']) * L_TO_M)
        r_clr = 7.6 if z['isSpawn'] else (5.8 if z['biome'] == 'forest' else 6.6)
        min_d_center = np.minimum(min_d_center, dm - r_clr)
        if z['isSpawn']:
            spawn_flat = np.maximum(spawn_flat, np.clip((7.8 - dm) / 2.2, 0.0, 1.0))
        elif z['biome'] in ('mine', 'goblin', 'rune'):
            # Bölge dış çeperindeki sırtlara ekstra heykelimsi kabartma
            ring_m = np.clip((dm - 5.8) / 2.8, 0.0, 1.0) * np.clip((11.5 - dm) / 3.0, 0.0, 1.0)
            highland_boost = np.maximum(highland_boost, ring_m * 0.72)

    ridge_mask = (np.clip(min_d_center / 3.0, 0.0, 1.0)
                  * np.clip((d_road_m - 1.5) / 1.8, 0.0, 1.0)
                  * np.clip((sd_eff - 1.4) / 1.8, 0.0, 1.0)
                  * (1.0 - spawn_flat))
    # =====================================================================
    # ARAZİDEN YÜKSELEN SIRADAĞLAR (yapıştırılmış prizma yok: dağ, zeminin kendi yükseltisi)
    # • Yolsuz iç sınırlar boyunca uzanan sırt hattı + ridged multifractal omuzlar + termal erozyon
    # • Açıklık / yol / göl / nehir / kıyıda 0'a iner; Z = 0 inşa düzlemine dokunmaz
    # • İzometrik örtme sınırı: kameradan bakınca arkasındaki (ekranda üstündeki) inşa açıklığını örtemez
    # =====================================================================
    road_pairs = set((min(a, b), max(a, b)) for a, b in roads)
    mrng = random.Random(int(geo['seed']) + 515)
    mtn_raw = np.zeros(n_pts, np.float32)
    ridge_lines = []
    for e in edges:
        if e['zoneB'] == -1 or e['kind'] in ('river', 'bridge'):
            continue
        pair = (min(e['zoneA'], e['zoneB']), max(e['zoneA'], e['zoneB']))
        if pair in road_pairs:
            continue
        za, zb = zones[e['zoneA']], zones[e['zoneB']]
        is_mog = (za['biome'] in ('mine', 'goblin') or zb['biome'] in ('mine', 'goblin'))
        is_core = (za['ring'] == 'core' or zb['ring'] == 'core')
        prob = min(0.95, (0.85 if is_mog else (0.62 if is_core else 0.38)) * float(geo.get('dag', 1.0)))
        if mrng.random() > prob:
            continue
        pts = e['path']
        n_p = len(pts)
        i0 = int(n_p * 0.10)
        i1 = max(i0 + 2, int(math.ceil(n_p * 0.90)))
        gpts = [_l_to_g(p[0], p[1]) for p in pts[i0:i1]]
        if len(gpts) < 2:
            continue
        segs = [(gpts[i][0], gpts[i][1], gpts[i + 1][0], gpts[i + 1][1]) for i in range(len(gpts) - 1)]
        big = is_mog or is_core
        h_max = mrng.uniform(3.6, 5.0) if big else mrng.uniform(2.6, 3.6)
        width = mrng.uniform(2.7, 3.7) if big else mrng.uniform(2.1, 2.9)
        d = _min_seg_dist_np(gx, gy, segs, max_pad=width + 1.0)
        t = np.clip(1.0 - d / width, 0.0, 1.0)
        if not np.any(t > 0):
            continue
        prof = t * t * (3.0 - 2.0 * t)
        e_end = np.minimum(np.hypot(gx - gpts[0][0], gy - gpts[0][1]), np.hypot(gx - gpts[-1][0], gy - gpts[-1][1]))
        tip = np.clip(e_end / (width * 1.3), 0.0, 1.0)
        env = 0.30 + 0.70 * tip * tip * (3.0 - 2.0 * tip)
        mtn_raw = np.maximum(mtn_raw, h_max * prof * env)
        ridge_lines.append((gpts, h_max, width))

    has_m = mtn_raw > 0.005
    mtn = np.zeros(n_pts, np.float32)
    if np.any(has_m):
        hx, hy = gx[has_m], gy[has_m]
        rn = _ridged(hx * 0.36, hy * 0.36, 5, seed=int(geo['seed']) + 11)
        spur = _ridged(hx * 1.05 + 17.3, hy * 1.05 - 5.1, 4, seed=int(geo['seed']) + 29)
        base = mtn_raw[has_m]
        shaped = base * (0.48 + 0.64 * rn) + np.power(base, 0.7) * 0.42 * (spur - 0.42)
        mtn[has_m] = np.maximum(shaped, 0.0)
        mtn = np.maximum(mtn, 0.0)
    water_keep = np.clip(1.0 - np.maximum(lake_depth, riv_in) * 4.0, 0.0, 1.0) * np.clip(1.0 - lake_bank * 1.4, 0.0, 1.0)
    road_keep = np.clip((d_road_m - 0.9) / 1.4, 0.0, 1.0)
    coast_keep = np.clip((sd_eff - 1.1) / 1.6, 0.0, 1.0)
    m_allow = np.clip(min_d_center / 1.6, 0.0, 1.0) * road_keep * coast_keep * (1.0 - spawn_flat) * water_keep
    mtn = mtn * m_allow
    cell = float(min(us[1] - us[0], ws[1] - ws[0]))
    mtn = _thermal_erode(mtn.reshape(nu + 1, nw + 1), cell, iters=6 if FAST else 14).ravel()

    # Geniş, alçak çayır tepecikleri (yalnız açıklık dışı sınır şeritlerinde): uzaktan okunur kabartma
    hills = ridge_mask * (0.20 + 0.34 * (0.5 + 0.5 * _fbm(gx * 0.09, gy * 0.09, 4, seed=int(geo['seed']) + 3)))
    z_land = micro_roll * (1.0 - spawn_flat * 0.75) + hills + highland_boost * ridge_mask * 0.45 + mtn

    # İZOMETRİK ÖRTME SINIRI: yüksekliği z olan nokta ekranda z·cos(ELEV) kadar yukarı çıkar; arkasında
    # (kameradan uzak, ekranda üstte) d metre ötedeki inşa açıklığını örtmemesi için z < d·tan(ELEV).
    clear_g = ((min_d_center < 0.0) | (spawn_flat > 0.0)).reshape(nu + 1, nw + 1)
    dw_m = float(ws[1] - ws[0])
    up_w = (U.x + U.y)  # oyunun +w (gx+, gy+) yönü Blender'da (+X, +Y): ekran-yukarı bileşeni
    d_behind = np.full((nu + 1, nw + 1), 999.0, np.float32)
    rng_j = range(nw + 1) if up_w < 0 else range(nw, -1, -1)
    step = -1 if up_w < 0 else 1
    prev = np.full(nu + 1, 999.0, np.float32)
    for j in rng_j:
        cur = np.where(clear_g[:, j], 0.0, prev + dw_m)
        d_behind[:, j] = cur
        prev = cur
    z_cap = (0.9 * d_behind * math.tan(ELEV) + 0.12).ravel()
    z_land = np.where(z_land > 0.0, np.minimum(z_land, z_cap), z_land)
    mtn_final = np.minimum(mtn, z_cap)

    # Kara + kıyı yar'ı + deniz tabanını pürüzsüz birleştir
    z_arr = z_sea * (1.0 - escarp_s) + z_land * escarp_s
    # İç göller & nehir kanyonları (su yüzeyi Z = -0.85m, tabanı -1.55m -> belirgin 0.85m oyulmuş vadi kıyıları!)
    inland_water = np.maximum(lake_depth, riv_in)
    z_arr = z_arr * (1.0 - inland_water) + (-1.58 * lake_depth - 1.32 * riv_in * (1.0 - lake_depth)) * inland_water
    z_arr = z_arr.astype(np.float32)
    try:
        _export_nav_obstacles(geo, gx, gy, z_arr, mtn_final, lake_depth, water_z)
    except Exception as ex:
        print('[continent nav] engel ızgarası yazılamadı:', ex)
    if '--nav-only' in ARGS:
        raise _NavOnlyDone()

    # DAĞ YÜZEYİ (yalnız görüntü; engel ızgarası yukarıda, bundan önce yazıldı): kat kat basamak, oluk ve sivri sırt
    m_w = np.clip((mtn_final - 0.30) / 0.80, 0.0, 1.0) * np.clip(min_d_center / 0.9, 0.0, 1.0)
    tk = (mtn_final + 0.16 * _fbm(gx * 0.55, gy * 0.55, 3, seed=int(geo['seed']) + 41)) / 0.46
    fr = tk - np.floor(tk)
    ledge = 0.46 * (np.clip((fr - 0.45) / 0.5, 0.0, 1.0) - fr) * 0.75
    crag = (_ridged(gx * 1.15 + 3.7, gy * 1.15 - 9.2, 4, seed=int(geo['seed']) + 43) - 0.55) * 0.62
    z_arr = (z_arr + m_w * (ledge + crag)).astype(np.float32)

    if season == 'winter':
        BIO_COL = {
            'plains': (0.46, 0.53, 0.61), 'forest': (0.34, 0.42, 0.50), 'fertile': (0.52, 0.59, 0.67),
            'lake_fish': (0.42, 0.50, 0.58), 'mine': (0.32, 0.38, 0.45), 'rune': (0.38, 0.46, 0.55), 'goblin': (0.28, 0.33, 0.39),
        }
    elif season == 'frost':
        BIO_COL = {
            'plains': (0.150, 0.170, 0.085), 'forest': (0.105, 0.135, 0.068), 'fertile': (0.190, 0.190, 0.095),
            'lake_fish': (0.135, 0.155, 0.085), 'mine': (0.135, 0.145, 0.095), 'rune': (0.135, 0.155, 0.105), 'goblin': (0.115, 0.115, 0.075),
        }
    elif season == 'summer':
        BIO_COL = {
            'plains': (0.118, 0.248, 0.036), 'forest': (0.068, 0.182, 0.030), 'fertile': (0.215, 0.292, 0.044),
            'lake_fish': (0.092, 0.218, 0.038), 'mine': (0.115, 0.198, 0.046), 'rune': (0.105, 0.195, 0.054), 'goblin': (0.112, 0.156, 0.038),
        }
    elif season == 'autumn':
        BIO_COL = {
            'plains': (0.170, 0.165, 0.040), 'forest': (0.115, 0.105, 0.030), 'fertile': (0.240, 0.195, 0.045),
            'lake_fish': (0.140, 0.150, 0.040), 'mine': (0.140, 0.125, 0.050), 'rune': (0.140, 0.130, 0.055), 'goblin': (0.110, 0.090, 0.030),
        }
    else:
        BIO_COL = {
            'plains': (0.076, 0.222, 0.032), 'forest': (0.046, 0.158, 0.028), 'fertile': (0.150, 0.272, 0.038),
            'lake_fish': (0.064, 0.192, 0.036), 'mine': (0.084, 0.172, 0.042), 'rune': (0.080, 0.172, 0.050), 'goblin': (0.086, 0.132, 0.036),
        }

    if season != 'winter':
        # Soluk, topraklı çayır: parlak zümrüt yerine zeytin ve saman tonu (birlikler ve çatılar zeminden rahat ayrılır)
        def _sol(c):
            y = 0.30 * c[0] + 0.59 * c[1] + 0.11 * c[2]
            return tuple(c[i] * 0.56 + y * (1.10, 1.0, 0.56)[i] * 0.44 for i in range(3))
        BIO_COL = {k: _sol(v) for k, v in BIO_COL.items()}

    # ÇIPLAK TOPRAK: çayırda yama yama ezilmiş, taşlı toprak; bölge süslerinin ve köprü başlarının çevresi aşınmış
    s_n = 0.5 + 0.5 * _fbm(gx * 0.17 + 3.1, gy * 0.17 - 8.4, 5, seed=int(geo['seed']) + 61)
    soil = np.clip((s_n - 0.60) / 0.13, 0.0, 1.0) * 0.85
    for z in zones:
        r_s = {'rune': 3.1, 'goblin': 3.3, 'mine': 0.0, 'fertile': 0.0}.get(z['biome'], 0.0)
        cxg, cyg = _l_to_g(z['cx'], z['cy'])
        if z['biome'] == 'mine':
            cxg, cyg, r_s = cxg + 3.0, cyg - 3.0, 2.7
        elif z['biome'] == 'fertile':
            if not z['isSpawn']:          # yel değirmeninin avlusu (yeri istemcide: scene/world.js)
                soil = np.maximum(soil, np.clip((1.9 - np.hypot(gx - cxg + 0.08, gy - cyg + 4.04)) / 1.1, 0.0, 1.0) * 0.95)
            cxg, cyg, r_s = cxg + 3.6, cyg - 2.4, 1.15
        if r_s > 0:
            soil = np.maximum(soil, np.clip((r_s - np.hypot(gx - cxg, gy - cyg)) / (r_s * 0.55), 0.0, 1.0) * 0.95)
    for e in edges:
        if e['kind'] == 'bridge':
            m_ = e['path'][len(e['path']) // 2]
            bxg, byg = _l_to_g(m_[0], m_[1])
            soil = np.maximum(soil, np.clip((3.0 - np.hypot(gx - bxg, gy - byg)) / 1.6, 0.0, 1.0) * 0.8)
    soil = np.maximum(soil, np.clip(road_m / 0.46, 0.0, 1.0) * 0.92)
    soil = (soil * (sd_eff > 0.6)).astype(np.float32)
    # KURU OT: geniş, yumuşak saman lekeleri
    dry_n = np.clip((0.5 + 0.5 * _fbm(gx * 0.075 - 11.0, gy * 0.075 + 5.0, 4, seed=int(geo['seed']) + 87) - 0.46) / 0.22, 0.0, 1.0).astype(np.float32)

    bio_rgb = np.zeros((n_pts, 3), dtype=np.float32)
    bio_w = np.full(n_pts, 1e-4, dtype=np.float32)
    for z in zones:
        dx_m = (lx - z['cx']) * L_TO_M
        dy_m = (ly - z['cy']) * L_TO_M
        d2 = dx_m * dx_m + dy_m * dy_m
        w = 1.0 / (d2 * d2 + 120.0)
        c = BIO_COL.get(z['biome'], BIO_COL['plains'])
        bio_rgb[:, 0] += w * c[0]
        bio_rgb[:, 1] += w * c[1]
        bio_rgb[:, 2] += w * c[2]
        bio_w += w
    bio_rgb /= bio_w[:, None]

    shore_sand = np.maximum(np.clip(1.0 - np.abs(sd_eff - 0.25) / 0.80, 0.0, 1.0), np.maximum(lake_bank * 0.48, riv_bank * 0.48))
    seabed_m = np.clip(-(sd_eff + 0.15) / 1.4, 0.0, 1.0)
    sb_col = np.array([0.15, 0.14, 0.10], np.float32) * (1.0 - sea_t[:, None]) + np.array([0.014, 0.038, 0.062], np.float32) * sea_t[:, None]
    bio_rgb = bio_rgb * (1.0 - seabed_m[:, None]) + sb_col * seabed_m[:, None]

    wetness = np.clip((water_z + 0.42 - z_arr) / 0.46, 0.0, 1.0)

    # ŞEFFAF ADA FETHRİNG: kara + sığ kıyı tabanı opak, -4.2m..-8.0m arası %0 alfaya yumuşakça erir!
    t_land_a = np.clip((sd_eff + 7.2) / 5.2, 0.0, 1.0)
    land_alpha = (t_land_a * t_land_a * (3.0 - 2.0 * t_land_a)).astype(np.float32)

    ii, jj = np.meshgrid(np.arange(nu), np.arange(nw), indexing='ij')
    a = (ii * (nw + 1) + jj).ravel()
    all_quads = np.stack([a, a + (nw + 1), a + (nw + 1) + 1, a + 1], axis=1)
    # Yalnız adaya & kıyı sahanlığına değen dörtgenleri tut (dış okyanus tamamen boş ve şeffaf!)
    q_sd = sd_eff[all_quads].max(axis=1)
    keep_t = q_sd > -8.2
    t_quads = all_quads[keep_t]

    verts = np.stack([gx, gy, z_arr], axis=1)
    me = bpy.data.meshes.new('cont_terrain')
    me.vertices.add(n_pts)
    me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    nf = len(t_quads)
    me.loops.add(nf * 4)
    me.loops.foreach_set('vertex_index', t_quads.astype(np.int32).ravel())
    me.polygons.add(nf)
    me.polygons.foreach_set('loop_start', np.arange(nf, dtype=np.int32) * 4)
    try:
        me.polygons.foreach_set('loop_total', np.full(nf, 4, np.int32))
    except Exception:
        pass
    me.update(calc_edges=True)

    c_bio = np.concatenate([bio_rgb, np.ones((n_pts, 1), np.float32)], axis=1)
    me.color_attributes.new('BiomeCol', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_bio.ravel())
    c_msk = np.stack([shore_sand, road_m, wetness, land_alpha], axis=1).astype(np.float32)
    me.color_attributes.new('MaskA', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_msk.ravel())
    c_msb = np.stack([soil, dry_n, np.zeros(n_pts, np.float32), np.ones(n_pts, np.float32)], axis=1).astype(np.float32)
    me.color_attributes.new('MaskB', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_msb.ravel())
    me.materials.append(_make_continent_ground_mat(season))
    me.polygons.foreach_set('use_smooth', np.ones(nf, bool))
    ob_t = bpy.data.objects.new('cont_terrain', me)
    coll.objects.link(ob_t)
    ob_t.parent = MIRROR

    # Şeffaf Kıyı Sahanlığı + İç Buzul Gölleri Su Mesh'i (Z = -0.85m, dışı %100 şeffaf!)
    w_depth = np.clip((water_z - z_arr) / 1.35, 0.0, 1.0)
    w_is_inland = np.clip((sd_eff - 0.5) / 1.2, 0.0, 1.0)
    w_foam = np.clip(1.0 - np.abs(water_z - z_arr - 0.06) / 0.28, 0.0, 1.0) * (1.0 - w_is_inland * 0.55)
    # Dış kıyı sahanlığı alfası: kıyıda ~0.86 zengin fiyort turkuazı, -2m..-9.5m arası 0.0'a yumuşakça erir!
    t_wa = np.clip((sd_eff + 9.4) / 7.8, 0.0, 1.0)
    shelf_alpha = (t_wa * t_wa * (3.0 - 2.0 * t_wa)) * 0.86
    w_alpha = np.where(w_is_inland > 0.5, 0.96, np.maximum(shelf_alpha, w_foam * 0.90)).astype(np.float32)

    keep_w = (q_sd > -10.0) & (z_arr[all_quads].min(axis=1) < water_z + 0.16)
    w_quads = all_quads[keep_w]
    w_verts = np.stack([gx, gy, np.full(n_pts, water_z, np.float32)], axis=1)
    w_me = bpy.data.meshes.new('cont_water')
    w_me.vertices.add(n_pts)
    w_me.vertices.foreach_set('co', w_verts.astype(np.float32).ravel())
    nfw = len(w_quads)
    w_me.loops.add(nfw * 4)
    w_me.loops.foreach_set('vertex_index', w_quads.astype(np.int32).ravel())
    w_me.polygons.add(nfw)
    w_me.polygons.foreach_set('loop_start', np.arange(nfw, dtype=np.int32) * 4)
    try:
        w_me.polygons.foreach_set('loop_total', np.full(nfw, 4, np.int32))
    except Exception:
        pass
    w_me.update(calc_edges=True)
    c_w = np.stack([w_depth, w_is_inland, w_foam, w_alpha], axis=1).astype(np.float32)
    w_me.color_attributes.new('WInfo', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c_w.ravel())
    w_me.materials.append(_make_continent_water_mat(season))
    w_me.polygons.foreach_set('use_smooth', np.ones(nfw, bool))
    ob_w = bpy.data.objects.new('cont_water', w_me)
    coll.objects.link(ob_w)
    ob_w.parent = MIRROR

    z_grid = z_arr.reshape(nu + 1, nw + 1)
    sd_grid = sd_eff.reshape(nu + 1, nw + 1)
    u0, u1 = float(us[0]), float(us[-1])
    w0, w1 = float(ws[0]), float(ws[-1])

    def sample_z_sd(px, py):
        u = (px - gc_x - (py - gc_y)) / SQ2
        w = (px - gc_x + (py - gc_y)) / SQ2
        iu = int(np.clip((u - u0) / (u1 - u0) * nu, 0, nu))
        iw = int(np.clip((w - w0) / (w1 - w0) * nw, 0, nw))
        return float(z_grid[iu, iw]), float(sd_grid[iu, iw])

    def sample_z(px, py):
        return sample_z_sd(px, py)[0]

    mtn_grid = mtn_final.reshape(nu + 1, nw + 1)

    def _uw_index_np(px, py):
        u = (px - gc_x - (py - gc_y)) / SQ2
        w = (px - gc_x + (py - gc_y)) / SQ2
        fu = np.clip((u - u0) / (u1 - u0) * nu, 0.0, nu - 1e-3)
        fw = np.clip((w - w0) / (w1 - w0) * nw, 0.0, nw - 1e-3)
        iu = np.floor(fu).astype(np.int64)
        iw = np.floor(fw).astype(np.int64)
        return iu, iw, (fu - iu).astype(np.float32), (fw - iw).astype(np.float32)

    def sample_z_np(px, py):
        """Çift doğrusal yükseklik örneklemesi: dağ yamacındaki çim öbekleri havada/gömülü kalmaz."""
        iu, iw, tu, tw = _uw_index_np(px, py)
        z00, z10 = z_grid[iu, iw], z_grid[iu + 1, iw]
        z01, z11 = z_grid[iu, iw + 1], z_grid[iu + 1, iw + 1]
        return (z00 * (1 - tu) * (1 - tw) + z10 * tu * (1 - tw) + z01 * (1 - tu) * tw + z11 * tu * tw).astype(np.float32)

    def sample_mtn(px, py):
        u = (px - gc_x - (py - gc_y)) / SQ2
        w = (px - gc_x + (py - gc_y)) / SQ2
        iu = int(np.clip((u - u0) / (u1 - u0) * nu, 0, nu))
        iw = int(np.clip((w - w0) / (w1 - w0) * nw, 0, nw))
        return float(mtn_grid[iu, iw])

    # =====================================================================
    # GERÇEKÇİ ÇİM ÖBEKLERİ (GPU instancing, Geometry Nodes)
    # Tek üçgen yaprak yerine 9-16 yapraklı öbekler: dipte koyu, uçta açık; büyük ölçekli
    # çayır yamalarıyla yoğunluk/renk değişir (uzaktan açık-koyu çayır lekeleri, yakından tek tek yaprak).
    # =====================================================================
    seed_i = int(geo['seed'])
    clump_src, grass_ids, flower_ids, litter_ids = _build_clump_library(season, seed_i)
    scatter_gn = _make_scatter_gn(f'cont_scatter_{season}', clump_src)
    g_u, g_w = np.gradient(z_grid, float(us[1] - us[0]), float(ws[1] - ws[0]))
    slope = np.hypot(g_u, g_w).ravel().astype(np.float32)
    patch = (0.5 + 0.5 * _fbm(gx * 0.11, gy * 0.11, 4, seed=seed_i + 21)).astype(np.float32)
    land_ok = (sd_eff > 0.85) & (z_arr > -0.18) & (inland_water < 0.05) & (road_m < 0.42)
    dens = land_ok.astype(np.float32) * (0.42 + 0.58 * patch) * np.clip(1.06 - soil * 1.05, 0.03, 1.0)
    dens *= np.clip(1.0 - mtn_final / 1.5, 0.06, 1.0) * np.clip(1.3 - slope * 0.9, 0.08, 1.0)
    dens *= np.clip(1.0 - (z_arr - look['snow_line']) / 0.5, 0.0, 1.0) if season != 'winter' else np.clip(1.0 - z_arr / 0.6, 0.15, 1.0)
    n_cl = int(look['grass_n'] * (0.25 if FAST else 2.3 if season != 'winter' else 1.4) * _cont_area_k(geo))
    n_blades = 0
    if dens.sum() > 0 and n_cl > 0:
        p_d = dens.astype(np.float64)
        p_d /= p_d.sum()
        pick_i = np_rng.choice(n_pts, size=n_cl, p=p_d)
        px_ = (gx[pick_i] + np_rng.uniform(-0.12, 0.12, n_cl)).astype(np.float32)
        py_ = (gy[pick_i] + np_rng.uniform(-0.12, 0.12, n_cl)).astype(np.float32)
        pz_ = sample_z_np(px_, py_) - 0.012
        P = np.stack([px_, py_, pz_], axis=1)
        pt = patch[pick_i]
        p2 = (0.5 + 0.5 * _fbm(px_ * 0.55 + 7.7, py_ * 0.55 - 3.3, 3, seed=seed_i + 33)).astype(np.float32)
        mt = mtn_final[pick_i]
        vid = np.array(grass_ids, np.int32)[np_rng.integers(0, len(grass_ids), n_cl)]
        if flower_ids and look['flowers'][0] > 0:
            # Çiçekler tek tük değil, çayır yamalarında küme küme
            fl_p = look['flowers'][0] * np.clip((p2 - 0.45) * 3.0, 0.0, 1.6) * (mt < 0.3)
            is_fl = np_rng.random(n_cl) < fl_p
            vid[is_fl] = np.array(flower_ids, np.int32)[np_rng.integers(0, len(flower_ids), int(is_fl.sum()))]
        rz = np_rng.uniform(0, 2 * np.pi, n_cl).astype(np.float32)
        s_xy = np_rng.uniform(0.8, 1.3, n_cl).astype(np.float32)
        uzun = np.clip((p2 - 0.50) / 0.16, 0.0, 1.0)          # çayırda diz boyu öbekler, aralarında kısa çim
        h_m = (np_rng.uniform(0.06, 0.13, n_cl) * (1.0 + 1.35 * uzun) * look['grass_h'] * (0.72 + 0.55 * pt) * (1.0 - 0.5 * np.clip(mt / 2.0, 0, 1))).astype(np.float32)
        scl = np.stack([s_xy, s_xy, h_m], axis=1)
        if season == 'winter':
            gcol = np.tile(np.array([0.20, 0.19, 0.12], np.float32), (n_cl, 1))
        else:
            gcol = bio_rgb[pick_i].astype(np.float32).copy()
        gcol *= (0.80 + 0.40 * p2)[:, None] * np_rng.uniform(0.9, 1.1, n_cl).astype(np.float32)[:, None]
        if season != 'winter':
            # Kuru saman yamaları: tepecik/yüksek ve güneşli yerlerde
            dry_m = np.clip((z_arr[pick_i] - 0.18) / 0.55, 0.0, 1.0) * np.clip((pt - 0.35) * 2.2, 0.0, 1.0) * look['dry']
            dry_m = np.maximum(dry_m, dry_n[pick_i] * 0.62 * (0.35 + 0.65 * uzun) * min(1.0, look['dry'] + 0.35))
            straw = np.array([0.40, 0.33, 0.12] if season != 'autumn' else [0.46, 0.28, 0.08], np.float32)
            gcol = gcol * (1 - dry_m[:, None]) + straw * dry_m[:, None]
        alp = np.clip((mt - 0.6) / 1.6, 0.0, 1.0)[:, None]
        gcol = gcol * (1 - alp) + np.array([0.16, 0.19, 0.10], np.float32) * alp * (0.85 + 0.3 * p2[:, None])
        _scatter_points('cont_grass', coll, P, vid, rz, scl, np.clip(gcol, 0.0, 1.0), scatter_gn)
        n_blades = n_cl

    # ================================================================
    # NORTHGARD "%60 TEMİZ ÇAYIR KURALI" — DAĞLAR -%75, AĞAÇLAR -%60 (SIFIR GÜRÜLTÜ!)
    # ================================================================
    rb, tb, pb = MB(), MB(), MB()
    # Eski düşük poligonlu modeller yalnız rastgele sırayı korumak için 'bos'a kurulur (ağaç, kaya ve köprü yerleri bir gram kaymaz);
    # görünen modeller art/gorsel/doga.py'den, aynı yerlere kopyalanır. DOGA_FP: komutan gözü ağaç iskeletini hâlâ buradan okur.
    bos = MB()
    if not DOGA_FP:
        tb = bos
    YER = {k: [] for k in ('cam', 'yaprakli', 'cali', 'kaya', 'falez', 'ozel')}
    is_win = (season == 'winter')
    all_zone_centers = [(_l_to_g(z['cx'], z['cy']), z) for z in zones]
    lake_centers = [_l_to_g(z['cx'], z['cy']) for z in lake_zones]
    road_pairs = set((min(a, b), max(a, b)) for a, b in roads)

    def in_any_clearing(px, py, radius_mul=1.0):
        """Her Voronoi bölgesinin merkezinden dışarıya %60 yarıçapı (6.4m) tamamen AÇIK FERAH ÇAYIR tutar!"""
        for (zcx, zcy), z in all_zone_centers:
            r_clear = (7.4 if z['isSpawn'] else (5.6 if z['biome'] == 'forest' else 6.6)) * radius_mul
            if math.hypot(px - zcx, py - zcy) < r_clear:
                return True
        return False

    def safe_prop_spot(px, py, allow_clearing=False, min_lake=4.6):
        z0, sd0 = sample_z_sd(px, py)
        if z0 < -0.18 or sd0 < 0.85:
            return False
        for lx0, ly0 in lake_centers:
            if math.hypot(px - lx0, py - ly0) < min_lake:
                return False
        if not allow_clearing and in_any_clearing(px, py):
            return False
        return True

    # A) Kıyı Falezleri: dik kayalık burunlarda 0.0m'den -0.85m suya inen güçlü falez kümeleri!
    for i_e, e in enumerate(edges):
        if e['zoneB'] != -1:
            continue
        za = zones[e['zoneA']]
        # Başlangıç koylarının ön orta kumsalını ferah bırak, yan burunları ve tampon kıyıları falezle taçlandır
        if za['isSpawn'] and i_e % 2 == 0:
            continue
        pts = e['path']
        for frac in (0.35, 0.70):
            pt = pts[min(len(pts) - 1, int(len(pts) * frac))]
            gx0, gy0 = _l_to_g(pt[0], pt[1])
            if in_any_clearing(gx0, gy0, radius_mul=0.92):
                continue
            sc_k = prng.uniform(1.35, 2.05)
            nordic_cliff(bos, gx0, gy0, -0.88, 1.15 * sc_k, 0.95 * sc_k, 1.25 * sc_k, prng)
            YER['falez'].append((gx0, gy0, -0.88, 1.15 * sc_k, 0.95 * sc_k, 1.25 * sc_k))

    # B) Sıradağ yamaçlarına gömülü kaya çıkıntıları (dağın kendisi arazi yükseltisi, prizma yığını yok)
    placed_mtn = []
    for gpts, h_max, width in ridge_lines:
        for i in range(len(gpts) - 1):
            ax_, ay_ = gpts[i]
            bx_, by_ = gpts[i + 1]
            seg_l = math.hypot(bx_ - ax_, by_ - ay_)
            for k in range(max(1, int(seg_l / 2.2))):
                t = (k + 0.5) / max(1, int(seg_l / 2.2))
                px, py = ax_ + (bx_ - ax_) * t, ay_ + (by_ - ay_) * t
                placed_mtn.append((px, py))
                if prng.random() < 0.5:
                    ox, oy = px + prng.gauss(0, width * 0.35), py + prng.gauss(0, width * 0.35)
                    if sample_mtn(ox, oy) > 0.6:
                        s_k = prng.uniform(0.7, 1.4)
                        nordic_boulder(bos, ox, oy, sample_z(ox, oy) - 0.08, s_k, prng)
                        YER['kaya'].append((ox, oy, sample_z(ox, oy) - 0.08, s_k * 1.35))

    # C) Köprüler & Nehir Kıyıları
    bridge_pts = []
    for e in edges:
        if e['kind'] not in ('river', 'bridge'):
            continue
        pts = e['path']
        mid = pts[len(pts) // 2]
        bx, by = _l_to_g(mid[0], mid[1])
        if e['kind'] == 'bridge':
            za, zb = zones[e['zoneA']], zones[e['zoneB']]
            gax, gay = _l_to_g(za['cx'], za['cy'])
            gbx, gby = _l_to_g(zb['cx'], zb['cy'])
            _oriented_bridge(bos, bx, by, gbx - gax, gby - gay, prng, length=3.4)
            YER['ozel'].append(('kopru', bx, by, 0.0, gbx - gax, gby - gay, 3.4))
            bridge_pts.append((bx, by))

    # D) Göl Kıyıları (az sayıda yosunlu kıyı taşı & sazlık demeti — göl suyu temiz ve ferah okunsun!)
    for lz in lake_zones:
        lcx, lcy = _l_to_g(lz['cx'], lz['cy'])
        for k in range(8):
            a = k * (math.pi * 2 / 8.0) + prng.uniform(-0.2, 0.2)
            r = prng.uniform(4.3, 4.9)
            px, py = lcx + math.cos(a) * r, lcy + math.sin(a) * r
            z0 = sample_z(px, py)
            if z0 < -0.82:
                continue
            s_k = prng.uniform(0.55, 0.90)
            nordic_boulder(bos, px, py, z0, s_k, prng)
            YER['kaya'].append((px, py, z0, s_k))
            for _ in range(7):
                sx, sy = px + prng.gauss(0, 0.35), py + prng.gauss(0, 0.35)
                sz = sample_z(sx, sy)
                if sz > -0.82:
                    pb.cyl((sx, sy, sz - 0.04), (sx + prng.uniform(-0.06, 0.06), sy + prng.uniform(-0.06, 0.06), sz + prng.uniform(0.38, 0.62)),
                           0.014, 0.004, 4, jit((0.24, 0.36, 0.10), prng, 0.16), 'leaf', caps=False)

    # E) KÜMELENMİŞ FERAH ORMANLAR (-%60 AĞAÇ AZALTIMI, TEKİL TUZ-BİBER GÜRÜLTÜSÜ YOK!)
    placed_trees = []

    def plant_cluster(cx, cy, n_trees=4, radius=1.9, autumn_prob=0.28, allow_clearing=False):
        """Ağaçları tek tek değil, tok ve okunaklı 3–5 ağaçlık doğal koruluk kümeleri halinde diker!"""
        for _ in range(n_trees):
            a = prng.uniform(0, 6.283)
            r = prng.uniform(0.25, radius)
            tx, ty = cx + math.cos(a) * r, cy + math.sin(a) * r
            if not safe_prop_spot(tx, ty, allow_clearing=allow_clearing, min_lake=4.6):
                continue
            if sample_mtn(tx, ty) > 0.45:
                continue
            if any(math.hypot(tx - bx, ty - by) < 2.8 for bx, by in bridge_pts):
                continue
            if any(math.hypot(tx - px, ty - py) < 1.12 for px, py in placed_trees):
                continue
            z0 = sample_z(tx, ty)
            s = prng.uniform(1.35, 2.20)
            if prng.random() < (1.0 - autumn_prob):
                nordic_pine(tb, tx, ty, z0, s, prng, season=season)
                YER['cam'].append((tx, ty, z0, s))
            else:
                tr_s = 'autumn' if (season != 'winter' and prng.random() < 0.65) else season
                nordic_autumn_tree(tb, tx, ty, z0, s * 0.92, prng, season=tr_s)
                YER['yaprakli'].append((tx, ty, z0, s * 0.92))
            placed_trees.append((tx, ty))

    for (zcx, zcy), z in all_zone_centers:
        b = z['biome']
        z_c = sample_z(zcx, zcy)
        if b == 'forest':
            # Orman bölgeleri: merkezde ferah oduncu açıklığı (r=5.6m), dış çeperde 6 sık, tok koruluk kümesi!
            for k in range(6):
                a = k * (math.pi * 2 / 6.0) + prng.uniform(-0.22, 0.22)
                r = prng.uniform(6.4, 8.6)
                plant_cluster(zcx + math.cos(a) * r, zcy + math.sin(a) * r, n_trees=5 if not FAST else 3, radius=2.1, autumn_prob=0.30)
        elif b == 'mine':
            # Maden arka sırtında 1 okunaklı kayalık + altın damarı odak kümesi (merkez %60 açık!)
            _mine_vein_landmark(bos, zcx + 3.2, zcy - 3.2, sample_z(zcx + 3.2, zcy - 3.2), prng)
            YER['ozel'].append(('damar', zcx + 3.2, zcy - 3.2, sample_z(zcx + 3.2, zcy - 3.2)))
            for k in range(2):
                a = k * 3.1 + 0.8
                plant_cluster(zcx + math.cos(a) * 7.8, zcy + math.sin(a) * 7.8, n_trees=3, radius=1.6, autumn_prob=0.22)
        elif b == 'rune':
            _rune_circle(bos, zcx, zcy, z_c, prng)
            YER['ozel'].append(('rune', zcx, zcy, z_c))
            for k in range(2):
                a = k * 3.1 + 0.4
                plant_cluster(zcx + math.cos(a) * 7.8, zcy + math.sin(a) * 7.8, n_trees=3, radius=1.7, autumn_prob=0.40)
        elif b == 'goblin':
            _goblin_camp_landmark(bos, zcx, zcy, z_c, prng)
            YER['ozel'].append(('goblin', zcx, zcy, z_c))
            plant_cluster(zcx - 6.8, zcy - 5.2, n_trees=3, radius=1.7, autumn_prob=0.45)
        elif b == 'fertile':
            if z_c > -0.18:
                well(bos, zcx + 3.6, zcy - 2.4, prng)
                YER['ozel'].append(('kuyu', zcx + 3.6, zcy - 2.4, sample_z(zcx + 3.6, zcy - 2.4)))
            if not z['isSpawn']: YER['ozel'].append(('degirmen', zcx - .08, zcy - 4.04, sample_z(zcx - .08, zcy - 4.04)))          # aynı yerler: client/js/cevre.js SUS
            plant_cluster(zcx + 7.2, zcy + 5.0, n_trees=3, radius=1.6, autumn_prob=0.38)
        elif b == 'lake_fish':
            # Göl kıyısında 3 zarif koruluk kümesi (su yüzeyi & etrafı nefes alır!)
            for k in range(3):
                a = k * 2.09 + 0.5
                plant_cluster(zcx + math.cos(a) * 6.4, zcy + math.sin(a) * 6.4, n_trees=3, radius=1.7, autumn_prob=0.30, allow_clearing=True)
        elif z['isSpawn']:
            # Başlangıç koyu: geniş, tertemiz yeşil çayır; yalnızca uzak arka köşelerde 3 küçük koruluk!
            for k in range(3):
                a = k * 2.09 + 0.3
                plant_cluster(zcx + math.cos(a) * 8.4, zcy + math.sin(a) * 8.4, n_trees=3, radius=1.7, autumn_prob=0.32)

    # Sonbahar / kırağı: ağaç altlarında dökülmüş yaprak halısı (aynı GN instancer, döküntü öbekleri)
    if litter_ids and placed_trees:
        per = look['litter'][0] // (2 if FAST else 1)
        L_P, L_V = [], []
        for tx, ty in placed_trees:
            for _ in range(per):
                r = abs(np_rng.normal(0.0, 0.75))
                a = np_rng.uniform(0, 2 * np.pi)
                L_P.append((tx + math.cos(a) * r, ty + math.sin(a) * r))
        L_P = np.array(L_P, np.float32)
        lz_ = sample_z_np(L_P[:, 0], L_P[:, 1])
        ok = lz_ > -0.5
        L_P, lz_ = L_P[ok], lz_[ok]
        n_l = len(L_P)
        if n_l:
            P = np.stack([L_P[:, 0], L_P[:, 1], lz_ - 0.004], axis=1)
            vid = np.array(litter_ids, np.int32)[np_rng.integers(0, len(litter_ids), n_l)]
            s_l = np_rng.uniform(0.7, 1.3, n_l).astype(np.float32)
            scl = np.stack([s_l, s_l, np.full(n_l, 0.12, np.float32)], axis=1)
            _scatter_points('cont_litter', coll, P, vid, np_rng.uniform(0, 2 * np.pi, n_l).astype(np.float32), scl,
                            np.full((n_l, 3), 0.3, np.float32), scatter_gn)

    # Sonbahar: sararmış yaprak halısı çayıra da yayılır (rüzgârla toplanmış küme küme lekeler)
    n_field = int(look.get('litter_field', 0) * (0.25 if FAST else 1.0) * _cont_area_k(geo))
    if litter_ids and n_field > 0:
        heap = np.clip(((0.5 + 0.5 * _fbm(gx * 0.23 + 5.1, gy * 0.23 - 2.7, 3, seed=seed_i + 77)) - 0.38) * 2.6, 0.0, 1.0)
        lf = land_ok.astype(np.float64) * heap * np.clip(1.0 - mtn_final / 1.0, 0.0, 1.0)
        if lf.sum() > 0:
            lf /= lf.sum()
            pick = np_rng.choice(n_pts, size=n_field, p=lf)
            fx = (gx[pick] + np_rng.uniform(-0.12, 0.12, n_field)).astype(np.float32)
            fy = (gy[pick] + np_rng.uniform(-0.12, 0.12, n_field)).astype(np.float32)
            P = np.stack([fx, fy, sample_z_np(fx, fy) - 0.004], axis=1)
            vid = np.array(litter_ids, np.int32)[np_rng.integers(0, len(litter_ids), n_field)]
            s_l = np_rng.uniform(0.6, 1.2, n_field).astype(np.float32)
            scl = np.stack([s_l, s_l, np.full(n_field, 0.12, np.float32)], axis=1)
            _scatter_points('cont_litter_field', coll, P, vid, np_rng.uniform(0, 2 * np.pi, n_field).astype(np.float32), scl,
                            np.full((n_field, 3), 0.3, np.float32), scatter_gn)

    # Sonbahar: göl yüzeyinde yüzen sarı yapraklar (kıyıya ve rüzgâr altı koylara doğru yoğunlaşır)
    n_ll = int(look.get('lake_leaves', 0) * (0.25 if FAST else 1.0) * _cont_area_k(geo))
    if litter_ids and n_ll > 0:
        drift = 0.5 + 0.5 * _fbm(gx * 0.5 - 9.3, gy * 0.5 + 4.4, 3, seed=seed_i + 91)
        on_lake = (lake_depth > 0.12).astype(np.float64)
        ll = on_lake * (0.25 + 0.75 * np.clip(1.0 - lake_depth + lake_bank, 0.0, 1.0)) * np.clip((drift - 0.3) * 2.2, 0.05, 1.0)
        if ll.sum() > 0:
            ll /= ll.sum()
            pick = np_rng.choice(n_pts, size=n_ll, p=ll)
            lx_ = (gx[pick] + np_rng.uniform(-0.12, 0.12, n_ll)).astype(np.float32)
            ly_ = (gy[pick] + np_rng.uniform(-0.12, 0.12, n_ll)).astype(np.float32)
            P = np.stack([lx_, ly_, np.full(n_ll, water_z + 0.002, np.float32)], axis=1)
            vid = np.array(litter_ids, np.int32)[np_rng.integers(0, len(litter_ids), n_ll)]
            s_l = np_rng.uniform(0.45, 0.9, n_ll).astype(np.float32)
            scl = np.stack([s_l, s_l, np.full(n_ll, 0.10, np.float32)], axis=1)
            _scatter_points('cont_lake_leaves', coll, P, vid, np_rng.uniform(0, 2 * np.pi, n_ll).astype(np.float32), scl,
                            np.full((n_ll, 3), 0.3, np.float32), scatter_gn)

    # Az sayıda, yalnızca koruluk kenarlarında doğal çalı dokunuşu
    bush_spots = []
    for tx, ty in placed_trees[::9]:
        bx, by = tx + prng.uniform(-1.2, 1.2), ty + prng.uniform(-1.2, 1.2)
        if safe_prop_spot(bx, by):
            bush_spots.append((bx, by, prng.uniform(0.95, 1.35)))
    add_bushes(tb, bush_spots, prng, sample_z, season=season)
    YER['cali'] = [(x_, y_, sample_z(x_, y_) - 0.02, s_) for x_, y_, s_ in bush_spots]
    _dik_doga(coll, YER, season, seed_i, dict(harita=geo.get('mapId', 'm8'), yuk=sample_z, gx=gx, gy=gy, sd=sd_eff, road=road_m, shore=shore_sand, slope=slope, mtn=mtn_final, gol=np.maximum(lake_bank, riv_bank), su=inland_water, z=z_arr, ok=land_ok, zf=sample_z_np, acik=in_any_clearing))

    if rb.v:
        rb.build('cont_rocks', coll)
    if tb.v and DOGA_FP:
        tb.build('cont_forest', coll)
    if pb.v:
        pb.build('cont_props', coll)

    print(f'[continent 3D FERAH] season={season}: terrain={nf}q, grass={n_blades}, mountains={len(placed_mtn)}, trees={len(placed_trees)}, bushes={len(bush_spots)}, bridges={len(bridge_pts)}')
    return (gc_x, gc_y, 0.0), half_u, half_v


DOGA_FP = False      # art/fp/export_map.py açar
DOGA_YER = None      # art/fp/export_map.py sözlük verir: kopyaların yerleri buraya yazılır


def _dik_doga(coll, YER, season, seed, A):
    """Yeni ağaç, kaya, çalı ve bölge süslerini aynı yerlere kopyalar (art/gorsel/doga.py). Kendi rastgele sırası var: oyunu etkileyen yerleşime dokunmaz."""
    sys.path[:0] = [p for p in (os.path.join(_ART, 'gorsel'),) if p not in sys.path]
    import doga
    kol, no = doga.kitaplik(season) if DOGA_YER is None else (None, doga.sirala())
    g = np.random.default_rng(seed * 7 + 12345)
    P, V, RZ, S, C = [], [], [], [], []

    def koy(tur, x, y, z, s, renk=None, don=None):
        P.append((x, y, z)); V.append(no[tur][int(g.integers(len(no[tur])))]); RZ.append(g.random() * 6.283 if don is None else don)
        S.append(tuple(s) if hasattr(s, '__len__') else (s * (.94 + .12 * g.random()), s * (.94 + .12 * g.random()), s * (.95 + .13 * g.random())))
        C.append(renk if renk is not None else np.ones(3) * (.84 + .32 * g.random()))

    for x, y, z, s in YER['cam']:
        koy('cam', x, y, z - .02, s)
    R = doga.renk_sec(g, season, max(1, len(YER['yaprakli'])))
    if DOGA_YER is not None:         # komutan gözündeki ağaç kuşbakışındakiyle aynı renkte
        DOGA_YER['yaprak'] = [(x, y, z, s, tuple(map(float, c))) for (x, y, z, s), c in zip(YER['yaprakli'], R)]
    for (x, y, z, s), c in zip(YER['yaprakli'], R):
        koy('hus' if g.random() < .36 else 'mese', x, y, z - .02, s, c)
    R = doga.renk_sec(g, season, max(1, len(YER['cali'])))
    for (x, y, z, s), c in zip(YER['cali'], R):
        koy('cali', x, y, z, s, c)
    for x, y, z, s in YER['kaya']:
        koy('kaya', x, y, z, s)
    for x, y, z, sx, sy, h in YER['falez']:
        # Kıyı yarı: tek iri yumru yerine omuz omuza sivri kayalar, önlerinde denize dökülmüş küçükler
        for k in range(5):
            a_ = k * 1.257 + g.random() * .8; q = (0.0 if k == 0 else .62 + .2 * g.random()); b_ = (.74 if k == 0 else .40 + .22 * g.random())
            koy('dag', x + math.cos(a_) * sx * q, y + math.sin(a_) * sy * q, z + h * .10, (sx * b_, sy * b_, h * (.92 if k == 0 else .42 + .34 * g.random())), np.array([.80, .775, .73]) * (.86 + .2 * g.random()))
        for k in range(6):
            a_ = g.random() * 6.283; q = 1.05 + .45 * g.random(); koy('kaya', x + math.cos(a_) * sx * q, y + math.sin(a_) * sy * q, z - .10, .7 + 1.1 * g.random())
    doga.susle(koy, YER, A, g, season)
    if DOGA_YER is not None:         # komutan gözü yalnız iri olanları alır: (tür, çeşit, x, y, z, dönüş, sx, sy, sz, ton)
        ters = {v: (t, i) for t, L in no.items() for i, v in enumerate(L)}
        DOGA_YER['kaya'] = [(*ters[int(v)], *map(float, p), float(rz), *map(float, s), float(np.mean(c))) for p, v, rz, s, c in zip(P, V, RZ, S, C) if ters[int(v)][0] in ('dag', 'kaya', 'kutuk')]
        DOGA_YER['ozel'] = doga.ozel_yerler(YER['ozel'])
        return
    _scatter_points('doga_dikili', coll, np.array(P, np.float32), np.array(V), np.array(RZ), np.array(S), np.array(C), _make_scatter_gn(f'doga_{season}', kol))
    # Üstüne yapı kurulabilen süsler (dikilitaş, damar, ocak, kuyu) haritaya çizilmez: istemci ayrı görsel olarak koyar, yapı gelince kaldırır
    doga.ozel_kur(coll, [q for q in YER['ozel'] if q[0] == 'kopru'], season, seed, A)
    if os.environ.get('KI_SAVASSIZ') != '1': import alan_harita; alan_harita.kur(coll, A['harita'], season, seed, A['yuk'])
    print(f'[doga] {season}: {len(P)} kopya')


def _export_cont_tiles(top_down, cols, rows, prefix, out_dir, quality=87, url_dir='assets/continent'):
    """Üst→alt düzenli tam görüntüyü cols×rows karoya keser. Her karo CONT_TILE_PAD px komşu taşma payı içerir
    (istemci çekirdek dikdörtgeni birebir yerleştirir, taşma komşunun altında kalır → bilinear dikiş yok).
    Tamamen şeffaf (açık okyanus) karolar kaydedilmez: 'empty' işaretlenir, istemci hiç yüklemez."""
    H, W = top_down.shape[:2]
    assert W % cols == 0 and H % rows == 0, f'karo bölünmüyor: {W}x{H} / {cols}x{rows}'
    tw, th = W // cols, H // rows
    tiles = []
    for r in range(rows):
        for c_i in range(cols):
            x0, y0 = c_i * tw, r * th
            px0, py0 = max(0, x0 - CONT_TILE_PAD), max(0, y0 - CONT_TILE_PAD)
            px1, py1 = min(W, x0 + tw + CONT_TILE_PAD), min(H, y0 + th + CONT_TILE_PAD)
            sub = top_down[py0:py1, px0:px1]
            ent = {'r': r, 'c': c_i, 'x': x0, 'y': y0, 'w': tw, 'h': th,
                   'pl': x0 - px0, 'pt': y0 - py0, 'pr': px1 - (x0 + tw), 'pb': py1 - (y0 + th)}
            if float(sub[..., 3].max()) < (1.5 / 255.0):
                ent['empty'] = True
            else:
                fname = f'{prefix}_r{r}_c{c_i}.webp'
                save_rgba_webp(np.ascontiguousarray(sub[::-1]), os.path.join(out_dir, fname), quality=quality, mode='RGBA')
                ent['file'] = f'{url_dir}/{fname}'
            tiles.append(ent)
    return tiles


# Gece (ay ışığı) görünümü: güneşle AYNI yatay yön (gündüz↔gece çapraz geçişinde gölgeler çiftlenmez),
# daha yüksek açı, soğuk mavi-gümüş ay ışığı, lacivert gök dolgusu. Pozlama, istemcideki gece çarpanı
# (multiply) ve meşale ışık güçlendirmesi (dst·(1+ışık)) için doku çok karanlık olmayacak şekilde ayarlı.
NIGHT_LOOK = dict(moon_elev=58.0, moon_col=(0.60, 0.70, 1.0), moon_energy_mul=0.30,
                  world_col=(0.030, 0.050, 0.110), world_str=0.55, exposure=0.35)


def _render_continent_season(geo, season='spring', out_dir=None, full_w=CONT_FULL_W, full_h=CONT_FULL_H, samples=128,
                             night=False, layout_id='m8', url_dir='assets/continent'):
    """Şeffaf okyanuslu (RGBA) tek kare render → 3 seviye çıktı (aynı pikselden, ton farkı yok):
       hi 8×6 karo (tam çözünürlük), mid 4×3 karo (2× kutu küçültme), overview 4096 + mobil 2048.
       night=True: aynı sahne ay ışığında ('{season}_n_*' dosyaları)."""
    look = SEASON_LOOK[season]
    pre = f'{season}_n' if night else season
    coll = new_coll(f'continent_{season}')
    restore_light = _apply_season_lighting(season)

    sun_ob = bpy.data.objects['Sun']
    sun = sun_ob.data
    bg_node = sc.world.node_tree.nodes['Background']
    bg = bg_node.inputs[1]
    saved_relief = (tuple(sun_ob.rotation_euler), sun.angle, sun.energy, bg.default_value, tuple(bg_node.inputs[0].default_value))
    saved_sun_col = tuple(sun.color)
    saved_exposure = sc.view_settings.exposure
    # Mevsime göre güneş yükselimi (sonbahar/kış alçak → uzun kabartma gölgesi; yaz yüksek → parlak, kısa gölge)
    sun_horiz = math.hypot(SUNB.x, SUNB.y)
    sun_z = sun_horiz * math.tan(math.radians(look['sun_elev']))
    sun_ob.rotation_euler = Vector((SUNB.x, SUNB.y, sun_z)).normalized().to_track_quat('Z', 'Y').to_euler()
    sun.angle = math.radians(2.5)
    sun.energy = sun.energy * 1.12
    bg_node.inputs[0].default_value = (*look['world_col'], 1.0)
    bg.default_value = look['world_str']
    if night:
        nl = NIGHT_LOOK
        moon_z = sun_horiz * math.tan(math.radians(nl['moon_elev']))
        sun_ob.rotation_euler = Vector((SUNB.x, SUNB.y, moon_z)).normalized().to_track_quat('Z', 'Y').to_euler()
        sun.angle = math.radians(0.6)            # ay: keskin, net gölge
        sun.energy = sun.energy * nl['moon_energy_mul']
        sun.color = nl['moon_col']
        bg_node.inputs[0].default_value = (*nl['world_col'], 1.0)
        bg.default_value = nl['world_str']
        sc.view_settings.exposure = saved_exposure + nl['exposure']

    anchor, half_u, half_v = _build_continent_scene(coll, geo, season=season)

    show_only([coll], shadow=False)
    bpy.context.view_layer.update()

    cam = sc.camera
    c = sc.cycles
    old_clip = (cam.data.clip_start, cam.data.clip_end)
    old_samples = c.samples
    old_thresh = c.adaptive_threshold
    old_trans = sc.render.film_transparent
    old_persist = sc.render.use_persistent_data
    bounce_keys = ('max_bounces', 'diffuse_bounces', 'glossy_bounces', 'transmission_bounces', 'transparent_max_bounces', 'tile_size',
                   'denoiser', 'denoising_use_gpu', 'denoising_prefilter')
    old_bounces = {k: getattr(c, k) for k in bounce_keys if hasattr(c, k)}

    try:
        cam.data.type = 'ORTHO'
        cam.data.clip_start = 1.0
        cam.data.clip_end = 1500.0
        cam.data.ortho_scale = max(2.0 * half_u, 2.0 * half_v)
        old_pa = (sc.render.pixel_aspect_x, sc.render.pixel_aspect_y)
        if layout_id != 'm8':
            # Karo ızgarasının piksel oranı (ör. 13440/8260) dünya oranından (2710/1670) ~%0.3 sapar. Kare pikselde
            # kadraj dikeyde birkaç birim taşar/eksik kalır ve istemci (tacticalW/fullW, tacticalH/fullH ayrı ölçek)
            # kıyıyı ~10–25 px kaydırır. Piksel oranı ile kadraj tam olarak dünya W×H'yi kaplar.
            want = half_u / half_v
            have = float(full_w) / float(full_h)
            if want >= have:
                sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = want / have, 1.0
            else:
                sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = 1.0, have / want
        cam.rotation_euler = Matrix((RB, U, D)).transposed().to_euler()
        cam.location = Vector(B(anchor)) + D * 360.0

        sc.render.resolution_x = full_w
        sc.render.resolution_y = full_h
        sc.render.resolution_percentage = 100
        sc.render.film_transparent = True  # Dış okyanus %100 şeffaf
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGBA'
        sc.render.image_settings.color_depth = '8'
        sc.render.image_settings.compression = 15
        # Tek karelik dev render: persistent data kazanç sağlamaz, mevsimler arası VRAM şişmesini önlemek için kapalı
        sc.render.use_persistent_data = False
        # Üstten ortografik arazi: derin sekme gereksiz; 2048 karo 16 GB VRAM'de rahat
        for k, v in (('max_bounces', 8), ('diffuse_bounces', 3), ('glossy_bounces', 2), ('transmission_bounces', 2),
                     ('transparent_max_bounces', 8), ('tile_size', 2048)):
            if hasattr(c, k):
                setattr(c, k, v)
        c.use_auto_tile = True
        # 15360 px tek karede OptiX denoiser 16 GB VRAM'i aşıp CUDA 700 hatası verebiliyor:
        # final kalitede gürültü giderme CPU'da OpenImageDenoise ile (31 GB RAM'e rahat sığar)
        if not FAST:
            for k, v in (('denoiser', 'OPENIMAGEDENOISE'), ('denoising_use_gpu', False), ('denoising_prefilter', 'ACCURATE')):
                if hasattr(c, k):
                    try:
                        setattr(c, k, v)
                    except Exception as ex:
                        print('denoise ayarı atlandı', k, ex)
        c.samples = samples
        c.use_adaptive_sampling = True
        c.adaptive_threshold = 0.03 if FAST else 0.015

        tmp_png = os.path.join(TMP, f'_continent_{pre}_master.png')
        sc.render.filepath = tmp_png
        print(f'[continent 3D RGBA] RTX OptiX render başlıyor: {pre} {full_w}x{full_h} @ {c.samples} samples...')
        bpy.ops.render.render(write_still=True)
    finally:
        cam.data.clip_start, cam.data.clip_end = old_clip
        if layout_id != 'm8':
            sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = old_pa
        c.samples = old_samples
        c.adaptive_threshold = old_thresh
        sc.render.film_transparent = old_trans
        sc.render.use_persistent_data = old_persist
        for k, v in old_bounces.items():
            setattr(c, k, v)
        sun_ob.rotation_euler, sun.angle, sun.energy, bg.default_value, bgc = saved_relief
        bg_node.inputs[0].default_value = bgc
        sun.color = saved_sun_col
        sc.view_settings.exposure = saved_exposure
        restore_light()
        drop_coll(coll)
        for mn in (f'cont_ground_{season}', f'cont_water_{season}', f'cont_grass_{season}'):
            mm = bpy.data.materials.get(mn)
            if mm and mm.users == 0:
                bpy.data.materials.remove(mm)

    arr = _read_img_arr(tmp_png)  # RGBA float32 alt->üst
    top_down = arr[::-1]
    H, W = top_down.shape[:2]
    # Koruma: denoiser/GPU hatası siyah (ya da boş) kare üretirse karoları ASLA yazma (oyunu karartır)
    a_m = top_down[..., 3] > 0.5
    lum = float(top_down[..., :3][a_m].mean()) if a_m.any() else 0.0
    if a_m.mean() < 0.2 or lum < (0.004 if night else 0.02):
        raise RuntimeError(f'[continent] {pre} render bozuk görünüyor (kara oranı={a_m.mean():.2f}, ort. parlaklık={lum:.4f}); karolar yazılmadı')

    lay = CONT_LAYOUTS[layout_id]
    (hc, hr), (mc, mr) = lay['hi'], lay['mid']
    hi_tiles = _export_cont_tiles(top_down, hc, hr, f'{pre}', out_dir, url_dir=url_dir)
    mid = _box_down2(top_down)
    del arr, top_down
    mid_tiles = _export_cont_tiles(mid, mc, mr, f'{pre}_m', out_dir, url_dir=url_dir)
    Hm, Wm = mid.shape[:2]

    ov_w = 4096
    ov_h = int(round(ov_w * Hm / Wm / 2.0)) * 2
    ov = _lanczos_chunked(mid, ov_w, ov_h)
    ov_name = f'{pre}_overview.webp'
    save_rgba_webp(np.ascontiguousarray(ov[::-1]), os.path.join(out_dir, ov_name), quality=90, mode='RGBA')
    ov_s = _box_down2(ov)
    ovs_name = f'{pre}_overview_s.webp'
    save_rgba_webp(np.ascontiguousarray(ov_s[::-1]), os.path.join(out_dir, ovs_name), quality=90, mode='RGBA')
    del mid, ov, ov_s

    if os.path.exists(tmp_png):
        os.remove(tmp_png)
    n_hi = sum(1 for t in hi_tiles if not t.get('empty'))
    print(f'[continent 3D RGBA] {pre} tamamlandı -> {n_hi}/{hc * hr} hi karo, {mc * mr} mid karo, {ov_name} + {ovs_name}')
    return {
        'overview': f'{url_dir}/{ov_name}', 'overviewSmall': f'{url_dir}/{ovs_name}',
        'fullW': W, 'fullH': H, 'cols': hc, 'rows': hr, 'pad': CONT_TILE_PAD, 'transparent': True, 'tiles': hi_tiles,
        'mid': {'fullW': Wm, 'fullH': Hm, 'cols': mc, 'rows': mr, 'tiles': mid_tiles},
    }


def render_continent(man):
    layout_id = _cont_layout_id()
    geo = _load_continent_geo(layout_id)
    dir_name = 'continent' if layout_id == 'm8' else f'continent_{layout_id}'
    url_dir = f'assets/{dir_name}'
    out_dir = os.path.join(OUT, dir_name)
    os.makedirs(out_dir, exist_ok=True)

    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    pick = only[0] if only else ['spring', 'summer', 'autumn', 'frost', 'winter']
    # Draft: yarı çözünürlük (piksel sayısının 1/4'ü), aynı karo düzeni → oyunda hızlı kontrol
    hc, hr = CONT_LAYOUTS[layout_id]['hi']
    full_w0, full_h0 = (CONT_FULL_W, CONT_FULL_H) if layout_id == 'm8' else (hc * CONT_TILE_W, hr * CONT_TILE_H)
    full_w = full_w0 // 2 if FAST else full_w0
    full_h = full_h0 // 2 if FAST else full_h0
    samples = 24 if FAST else 48        # OIDN ile 128 örnekten ayırt edilmiyor; dört harita × beş mevsim × gece bir gecede biter

    meta_path = os.path.join(out_dir, 'meta.json')
    meta = json.load(open(meta_path, encoding='utf-8')) if os.path.exists(meta_path) else {}
    meta.update({
        'seed': geo['seed'],
        'worldW': geo['worldW'],
        'worldH': geo['worldH'],
        'worldScale': CONT_WORLD_SCALE,
        'transparent': True,
        'seasons': dict(meta.get('seasons', {})),
    })
    if layout_id != 'm8':
        meta['mapId'] = layout_id
        meta['players'] = geo.get('players')

    if '--nav-only' in ARGS:
        # Yalnız sunucu engel ızgarasını üret (render yok, ~1 dk)
        coll = new_coll('continent_nav')
        try:
            _build_continent_scene(coll, geo, season='spring')
        except _NavOnlyDone:
            pass
        finally:
            drop_coll(coll)
        return

    night = '--night' in ARGS
    if night:
        samples = 24 if FAST else 40
    for s_name in pick:
        if s_name not in SEASON_LOOK:
            continue
        # Mevsim başına devam kaydı: harita verisi ya da bu dosya değişince imza değişir, eski kayıt sayılmaz
        pre = s_name + ('_n' if night else '')
        sect = 'nights' if night else 'seasons'
        ov = os.path.join(out_dir, f'{pre}_overview.webp')
        sig = f"kita:{QUALITY}:{full_w}x{full_h}:{samples}:{src_hash('continent.py', extra=json.dumps(geo, sort_keys=True, default=str))}"
        if s_name in meta.get(sect, {}) and checkpoint_skip(f'continent_{layout_id}_{pre}', sig, ov):
            continue
        t0 = _st_time.time()
        res = _render_continent_season(
            geo, season=s_name, out_dir=out_dir, full_w=full_w, full_h=full_h, samples=samples, night=night,
            layout_id=layout_id, url_dir=url_dir,
        )
        # Her mevsimden sonra diskteki güncel meta'yı yeniden oku ve yalnız bu kaydı yaz:
        # ayrı işlemlerle (gündüz / gece) sırayla render edilse de meta.json hep tutarlı kalır
        cur = json.load(open(meta_path, encoding='utf-8')) if os.path.exists(meta_path) else {}
        for k in ('seed', 'worldW', 'worldH', 'worldScale', 'transparent', 'mapId', 'players'):
            if k in meta:
                cur[k] = meta[k]
        cur.setdefault(sect, {})[s_name] = res
        meta = cur
        save_manifest(meta, meta_path)
        checkpoint_record(f'continent_{layout_id}_{pre}', sig, full_w, full_h, samples, _st_time.time() - t0, ov)

    save_manifest(meta, meta_path)
    if layout_id == 'm8':
        man['continent3d'] = 'assets/continent/meta.json'
    else:
        man.setdefault('continentMaps', {})[layout_id] = f'{url_dir}/meta.json'
    print('[continent 3D RGBA] meta.json yazıldı:', meta_path)
