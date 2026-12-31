# Render ve paketleme: kareleri render eder, gölgeyi ayırır, kırpar, atlasa paketler
# (art/units_anim.py bu dosyaları sırayla aynı ad alanına yükler; MB, empty, TEAM, render_view ... build_assets.py içinden gelir)

# ================================================================ 5) RENDER
# Birlik ışığı. Gölge yakalayıcının gölgesi = gölgeli ışık / toplam ışık; gölgesiz dolgu ışığı birimi aydınlatırken
# gölgeyi de açar. Böylece birimler aynı parlaklıkta kalır, yerdeki gölge siyah leke değil yumuşak, yarı saydam olur.
UNIT_LIGHT = {
    'key': 3.6, 'key_angle': 11,      # gölge düşüren sıcak altın saat güneşi (keskin ama doğal temas gölgesi)
    'fill': 1.65, 'fill_cam': 0.85,   # gölgesiz dolgu: yüz ve tabard detayları karanlıkta kaybolmasın
    'rim': 3.1,                       # güçlü serin kuzey kontur ışığı: çelik zırh, miğfer ve kılıç kenarlarını parlatır
    'samples': 288,
    # Yeni görünüm: kontur çeliği beyaza patlatmayacak kadar kısılır, farkı geniş açılı tepe ışığı alır
    # (miğfer, omuz ve at sırtı üstten bakışta zeminden ayrılır, takım rengi solmaz)
    'rim_new': 2.0, 'top': 0.45,
}

def no_shadow(light):
    if hasattr(light, 'use_shadow'):
        light.use_shadow = False
    if hasattr(light, 'cycles') and hasattr(light.cycles, 'cast_shadow'):
        light.cycles.cast_shadow = False

def add_sun(name, toward, energy, angle=8, color=(1, 1, 1), shadow=True):
    L = bpy.data.lights.new(name, 'SUN')
    L.energy = energy
    L.angle = math.radians(angle)
    L.color = color
    if not shadow:
        no_shadow(L)
    o = bpy.data.objects.new(name, L)
    o.rotation_euler = Vector(toward).normalized().to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(o)
    return o

def add_rim():
    """Birliklere arkadan serin bir kontur ışığı (gölgesiz: önde ikinci bir gölge bırakmaz)."""
    toward = Vector((-D.x, -D.y, 0.75)).normalized()
    return add_sun('Rim', (toward.y, toward.x, toward.z), UNIT_LIGHT['rim_new' if NEW_LOOK else 'rim'], 8, (0.82, 0.9, 1.0), shadow=False)

def unit_lights():
    """Birlik render ışığını kurar; eski sahne ışığına dönmek için geri alma fonksiyonu döndürür."""
    sun = bpy.data.objects['Sun'].data
    srim = bpy.data.objects.get('SceneRim')
    saved_rim = srim.hide_render if srim else None
    if srim:
        srim.hide_render = True
    saved = (sun.energy, sun.angle)
    sun.energy = UNIT_LIGHT['key']
    sun.angle = math.radians(UNIT_LIGHT['key_angle'])
    fill = add_sun('Fill', SUNB.normalized() + D.normalized() * UNIT_LIGHT['fill_cam'], UNIT_LIGHT['fill'], 30, (1.0, 0.97, 0.92), shadow=False)
    rim = add_rim()
    extra = [add_sun('Top', (0, 0, 1), UNIT_LIGHT['top'], 40, (0.93, 0.96, 1.0), shadow=False)] if NEW_LOOK else []

    def restore():
        release_materials()
        sun.energy, sun.angle = saved
        if srim:
            srim.hide_render = saved_rim
        for o in (fill, rim, *extra):
            bpy.data.objects.remove(o, do_unlink=True)
    return restore

# Gölge düzeltme: her karenin yanında gölgesiz bir maske render edilir (birimin kendi alfası). Fark gölgedir;
# gölge yoğunluğu yumuşakça sınırlanır (temas noktası bile siyah leke olmaz) ve gökyüzü ışığı rengine boyanır.
# Yön gölgesini istemci çizer (scene/units.js); burada yalnız ayak dibindeki temas kalır. Soluk geniş iz atlas karesini
# ~%40 büyüttüğü için floor'un altında kalan atılır.
SHADOW = {'floor': 0.115 if NEW_LOOK else 0.07, 'gain': 1.25, 'cap': 0.42, 'contact': 0.14, 'tint': (0.05, 0.07, 0.13), 'mask_samples': 4}

def read_px(p):
    img = bpy.data.images.load(p)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4), w, h

def shadow_fix(a, mask):
    A = a[..., 3]
    Au = mask[..., 3]
    As = np.clip((A - Au) / np.maximum(1.0 - Au, 1e-3), 0.0, 1.0)
    As = np.where(Au > 0.995, 0.0, As)
    As = np.clip((As - SHADOW['floor']) / (1.0 - SHADOW['floor']), 0.0, 1.0)   # gökyüzü örtmesinden gelen çok soluk geniş halo: kare kenarında kesik görünmesin
    As2 = SHADOW['cap'] * (1.0 - np.exp(-As * SHADOW['gain'] / SHADOW['cap']))
    if NEW_LOOK:                                  # ayak dibi: yalnız en koyu temas yeri, birim yere bassın
        t = np.clip((As - 0.01) / 0.09, 0.0, 1.0)
        As2 = As2 + SHADOW['contact'] * t * t * (3.0 - 2.0 * t)
    A2 = Au + (1.0 - Au) * As2
    unit = a[..., :3] * A[..., None]   # gölge siyahtır: önçarpımlı renk yalnızca birimden gelir
    pre = unit + ((1.0 - Au) * As2)[..., None] * np.array(SHADOW['tint'], np.float32)
    out = a.copy()
    out[..., 3] = A2
    out[..., :3] = np.where(A2[..., None] > 1e-4, pre / np.maximum(A2[..., None], 1e-4), 0.0)
    return np.clip(out, 0.0, 1.0)

def shadow_from_catcher(a, s_px):
    """Tek geçiş: gölge yakalayıcı geçişi açıkken Combined (PNG) yalnızca birimi içerir (alfa = birim), gölge
    yakalayıcı geçişi (EXR, 1 = gölgesiz) gölge miktarını S verir. İkisi shadow_fix'in beklediği biçime getirilir:
    birleşik alfa Au + (1-Au)·S, maske alfası Au."""
    L = 0.2126 * s_px[..., 0] + 0.7152 * s_px[..., 1] + 0.0722 * s_px[..., 2]
    S = np.clip(1.0 - L, 0.0, 1.0)
    Au = a[..., 3].copy()
    A = Au + (1.0 - Au) * S
    comb = a.copy()
    comb[..., 3] = A
    comb[..., :3] = np.where(A[..., None] > 1e-4, a[..., :3] * (Au / np.maximum(A, 1e-4))[..., None], 0.0)
    m = np.zeros_like(a)
    m[..., 3] = Au
    return comb, m

def _scale_rgba(arr, nw, nh, premul=True, unsharp=False):
    if 'lanczos_downscale' in globals() and (arr.shape[0] > nh or arr.shape[1] > nw):
        return lanczos_downscale(arr, nw, nh, unsharp=unsharp)
    h, w = arr.shape[:2]
    b = arr.copy()
    if premul:
        b[..., :3] *= b[..., 3:4]
    t = bpy.data.images.new('_rs_u', w, h, alpha=True, float_buffer=True)
    t.pixels.foreach_set(b.ravel())
    t.scale(nw, nh)
    out = np.empty(nw * nh * 4, np.float32)
    t.pixels.foreach_get(out)
    bpy.data.images.remove(t)
    out = out.reshape(nh, nw, 4)
    if premul:
        al = out[..., 3:4]
        out[..., :3] = np.where(al > 1e-4, out[..., :3] / np.maximum(al, 1e-4), 0.0)
    return np.clip(out, 0.0, 1.0)


def on_canvas(a, tuval):
    """Kareyi (alttan üste satırlar) yeni tuvale ayak noktasını kaydırmadan yerleştirir: tuval = (src, {'enxboy': [ax, ay]})"""
    src, ayak = tuval
    h, w = a.shape[:2]
    fw, fh = src['fw'], src['fh']
    if (w, h) == (fw, fh):
        return a
    ax, ay = ayak[f'{w}x{h}']
    dx, dy = round(src['ax'] - ax), round(src['ay'] - ay)
    out = np.zeros((fh, fw, a.shape[2]), a.dtype)
    out[fh - dy - h:fh - dy, dx:dx + w] = a
    return out

def load_trim(p, scale=1.0, thr=0.03, tuval=None):
    """PNG + Shadow Catcher EXR + Normal EXR yükler; gölgeyi yumuşatır, saf nesne normalini (gölge hariç!) kodlar,
    ikisinden ortak kırpma dikdörtgeniyle (diffuse_crop, normal_crop, x0, y0, w, h) döndürür."""
    a, w, h = read_px(p)
    obj_alpha = a[..., 3].copy()
    sp = p[:-4] + '_s.exr'
    np_p = p[:-4] + '_n.exr'
    mp = p[:-4] + '_m.png'
    if os.path.exists(sp):
        s_px, sw, shh = read_px(sp)
        if (sw, shh) == (w, h):
            for kenar in (s_px[:3], s_px[-3:], s_px[:, :3], s_px[:, -3:]):   # gürültü temizleyicinin kenar çizgisi kırpmayı bütün tuvale açmasın (tuvalin 6 px payı boş)
                kenar[...] = 1.0
            a = shadow_fix(*shadow_from_catcher(a, s_px))
    elif os.path.exists(mp):
        m, mw, mh = read_px(mp)
        if (mw, mh) == (w, h):
            obj_alpha = m[..., 3].copy()
            a = shadow_fix(a, m)
    n_enc = None
    if os.path.exists(np_p):
        n_px, nw0, nh0 = read_px(np_p)
        if (nw0, nh0) == (w, h):
            n_enc = encode_world_normal(n_px, obj_alpha)
    if tuval is not None:                          # önceki çizimden kalan kare: tuval büyüdüyse çevresi boşlukla dolar
        a = on_canvas(a, tuval)
        n_enc = on_canvas(n_enc, tuval) if n_enc is not None else None
        h, w = a.shape[:2]
    if abs(scale - 1.0) > 1e-3:
        nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
        a = _scale_rgba(a, nw, nh, premul=True, unsharp=(QUALITY == 'ultra'))
        if n_enc is not None:
            n_enc = _scale_rgba(n_enc, nw, nh, premul=True, unsharp=False)
        w, h = nw, nh
    a = np.ascontiguousarray(a[::-1])
    if n_enc is not None:
        n_enc = np.ascontiguousarray(n_enc[::-1])
    a[a[..., 3] < thr] = 0.0
    on = a[..., 3] > 0
    ys = np.where(on.any(1))[0]
    xs = np.where(on.any(0))[0]
    if not len(ys):
        raise RenderBroken(f'{os.path.basename(p)}: boş kare atlasa konmaz')
    y0, y1, x0, x1 = int(ys[0]), int(ys[-1]) + 1, int(xs[0]), int(xs[-1]) + 1
    nc = n_enc[y0:y1, x0:x1] if n_enc is not None else None
    return a[y0:y1, x0:x1], nc, x0, y0, w, h

WEBP_QUALITY = 92   # atlaslar WebP olarak da yazılır (PNG'nin ~%30'u); istemci WebP'yi yükler, PNG kayıpsız kaynak olarak kalır

def to_webp(png):
    """PNG'yi renk dönüşümü uygulamadan (Standard) WebP'ye çevirir; WebP yolunu döndürür."""
    s = sc.render.image_settings
    saved = (s.file_format, s.color_mode, s.quality)
    s.file_format, s.color_mode, s.quality = 'WEBP', 'RGBA', WEBP_QUALITY
    im = bpy.data.images.load(png)
    out = png[:-4] + '.webp'
    tmp_out = os.path.join(TMP, f'_webp_{os.path.basename(out)}')
    with standard_view():
        im.save_render(tmp_out, scene=sc)
    bpy.data.images.remove(im)
    safe_replace(tmp_out, out)
    s.file_format, s.color_mode, s.quality = saved
    return out

def _blit_extrude(sheet, a, px, py):
    """Kareyi atlasa yerleştirir ve 4 yönde 1px kenar uzatma (extrude) uygular → mobil GPU'da SIFIR kenar sızması."""
    h, w = a.shape[:2]
    sheet[py:py + h, px:px + w] = a
    if py > 0:
        sheet[py - 1, px:px + w] = a[0]
    if py + h < sheet.shape[0]:
        sheet[py + h, px:px + w] = a[-1]
    if px > 0:
        sheet[py:py + h, px - 1] = a[:, 0]
    if px + w < sheet.shape[1]:
        sheet[py:py + h, px + w] = a[:, -1]


def atlas_bellek(n):
    """İstemcinin dokuyu ekran kartında getirdiği boy (scene/base.js → pot): 2'nin kuvveti. Düzen buna göre seçilir: aynı bellekte daha çok kare"""
    ust = 2 ** math.ceil(math.log2(n))
    return ust // 2 if n / (ust / 2) <= 1.2 else ust


def pack_atlas(items, out_png, out_json, fw, fh, out_normal_webp=None):
    """Raf yöntemiyle paketler (PAD=4 + 1px edge extrude → sıfır bleeding).
    items: [(isim, diffuse_arr, normal_arr_or_None, x0, y0)]. Eşleşen Normal atlasını da birebir UV düzeniyle yazar."""
    PAD = 4
    EXT = 1
    order = sorted(range(len(items)), key=lambda i: -items[i][1].shape[0])
    best = None
    for W in (1024, 1536, 2048, 3072, 3584, 3840, 4032, 4096):
        x = EXT
        y = EXT
        rowh = 0
        place = {}
        for i in order:
            h, w = items[i][1].shape[:2]
            if x + w + PAD + EXT > W:
                x = EXT
                y += rowh + PAD
                rowh = 0
            place[i] = (x, y)
            x += w + PAD
            rowh = max(rowh, h)
        H = (y + rowh + PAD + 3) // 4 * 4
        bedel = (atlas_bellek(W) * atlas_bellek(H) * (1.15 if atlas_bellek(W) < W or atlas_bellek(H) < H else 1), W * H)
        if H <= 4096 and (best is None or bedel < best[3]):
            best = (W, H, place, bedel)
    if best is None:
        raise RuntimeError(f"atlas 4096'ya sığmıyor: {len(items)} kare, net {sum(it[1].shape[0] * it[1].shape[1] for it in items) / 1e6:.1f} Mpx")
    W, H, place, _ = best
    sheet = np.zeros((H, W, 4), np.float32)
    has_norm = out_normal_webp is not None and any(it[2] is not None for it in items)
    nsheet = np.zeros((H, W, 4), np.float32) if has_norm else None
    frames = {}
    for i, (nm, a, na, x0, y0) in enumerate(items):
        px, py = place[i]
        h, w = a.shape[:2]
        _blit_extrude(sheet, a, px, py)
        if has_norm and na is not None:
            _blit_extrude(nsheet, na, px, py)
        frames[nm] = {'frame': {'x': px, 'y': py, 'w': w, 'h': h}, 'rotated': False, 'trimmed': True,
                      'spriteSourceSize': {'x': x0, 'y': y0, 'w': w, 'h': h}, 'sourceSize': {'w': fw, 'h': fh}}
    out = bpy.data.images.new('atlas', W, H, alpha=True)
    out.pixels.foreach_set(sheet[::-1].ravel())
    tmp_png = os.path.join(TMP, '_atlas_' + os.path.basename(out_png))
    out.filepath_raw = tmp_png
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    safe_replace(tmp_png, out_png)
    webp = to_webp(out_png)
    if has_norm:
        save_rgba_webp(nsheet[::-1], out_normal_webp, quality=90, mode='RGBA')
    with open(out_json, 'w') as fh_:
        json.dump({'frames': frames, 'meta': {'image': os.path.basename(webp), 'size': {'w': W, 'h': H}, 'scale': '1'}}, fh_)
    return W, H, (out_normal_webp if has_norm else None)

# Yönler (model +y'ye bakar, rz kök dönüşü). İstemci yansıtmayla (flipX) sol/sağ eşini üretir:
#   front ↙/↘ çapraz-ön, back ↖/↗ çapraz-arka, side ←/→ yan, down ↓ kameraya, up ↑ kameradan uzağa  → 8 yön
FACINGS = (('front', 0.0), ('back', math.pi / 2))
COMBAT_FACINGS = FACINGS + (('side', math.pi / 4), ('down', -math.pi / 4), ('up', 3 * math.pi / 4))
# Ek yönlerde yalnız sürekli oynayan çekirdek animasyonlar (atlas/VRAM tasarrufu); diğerleri istemcide çapraz yöne düşer
EXTRA_FACING_ANIMS = ('idle', 'walk', 'run', 'attack')

def unit_seq(anims):
    return [(anim, f) for anim, (fn, n, loop, fps, hit) in anims.items() for f in range(n)]

def pack_unit(man, name, anims, src, ko, tuval=None):
    """_tmp'deki kareleri k_out ölçeğine indirip diffuse + eşleşen Normal atlaslarına paketler, manifesti yazar.
    tuval: on_canvas'ınki; bazı klipler önceki, daha küçük tuvalde çizilmiş olabilir (paket.py → --klip)"""
    s = ko / src['k']
    items, nerede = [], []
    fw = fh = None
    plan = unit_plan(name, anims)
    for facing, _, frames in plan:
        for anim, f, i in frames:
            a, na, x0, y0, fw, fh = load_trim(os.path.join(TMP, f'u2_{name}_{facing}_{anim}_{f}.png'), s, tuval=tuval)
            items.append((facing[0] + '_' + str(i), a, na, x0, y0))
            nerede.append(anim)
    ek = [a for a in EK if a in anims] if paket_mi(name) else []          # ikinci sayfa: paket.py → EK
    adimli = [a for a in ADIM_KL if a in anims] if paket_mi(name) else []          # üçüncü sayfa
    png = os.path.join(OUT, 'sprites', f'unit_{name}.png')
    nwebp = os.path.join(OUT, 'sprites', f'unit_{name}_n.webp')
    js = os.path.join(OUT, 'sprites', f'unit_{name}.json')
    sayfa = lambda ekte: [q for q, a in zip(items, nerede) if a not in adimli and (a in ek) == ekte]
    for tasinir in (None, 'graze', 'idle2', 'skill', 'stun'):             # ilk sayfa 4096'ya sığmazsa az görülen klipler ikinciye geçer
        if tasinir in anims and ek: ek.append(tasinir)
        elif tasinir: continue
        try:
            W, Hh, saved_n = pack_atlas(sayfa(False), png, js, fw, fh, out_normal_webp=nwebp)
            break
        except RuntimeError as e:
            hata = e; print(f'[atlas] {name}: {e}', flush=True)
    else:
        raise hata
    sayfa2 = None
    if ek:
        png2, js2 = png[:-4] + '_ek.png', js[:-5] + '_ek.json'
        W2, H2, _ = pack_atlas(sayfa(True), png2, js2, fw, fh)            # normal atlası yalnız ilk sayfada: istemci okumaz
        sayfa2 = {'atlas': rel(png2[:-4] + '.webp'), 'json': rel(js2)}
        print('pack', name, 'ek sayfa', W2, H2, ek)
    sayfa3 = None
    if adimli:
        png3, js3 = png[:-4] + '_adim.png', js[:-5] + '_adim.json'
        W3, H3, _ = pack_atlas([q for q, a in zip(items, nerede) if a in adimli], png3, js3, fw, fh)
        sayfa3 = {'atlas': rel(png3[:-4] + '.webp'), 'json': rel(js3)}
        print('pack', name, 'adim sayfa', W3, H3)
    meta = {}
    i = 0
    for anim, (fn, n, loop, fps, hit) in anims.items():
        meta[anim] = {'start': i, 'n': n, 'loop': loop, 'fps': fps}
        if hit is not None:
            meta[anim]['hit'] = hit
        if anim in ek:
            meta[anim]['ek'] = True
        if anim in adimli:
            meta[anim]['adim'] = True
        yol = PAKET_YOLU.get(name, {}).get(anim) or (man.get('units', {}).get(name, {}).get('anims', {}).get(anim) or {}).get('yol')
        if yol and len(yol) == n + 1:
            meta[anim]['yol'] = yol
        if anim in KOM_KLIP:
            meta[anim].update(kom_sure(anim))
        i += n
    entry = {
        'atlas': rel(png[:-4] + '.webp'), 'json': rel(js), 'fw': fw, 'fh': fh,
        'ax': round(src['ax'] * fw / src['fw'], 2), 'ay': round(src['ay'] * fh / src['fh'], 2), 'k': ko,
        'anims': meta, 'speed': anim_speeds(name), 'v': 3, 'src': src,
        'facings': {fc: sorted({a for a, _, _ in frames}) for fc, _, frames in plan},
    }
    if name.startswith('commander'):              # boy (px): can çubuğunun yeri; şaha kalkan at tuvali büyütür, komutanın boyunu değil
        entry['boy'] = 221
    if sayfa2:
        entry['ek'] = sayfa2
    if sayfa3:
        entry['adim'] = sayfa3
    if saved_n:
        entry['normal'] = rel(saved_n)
    man.setdefault('units', {})[name] = entry
    print('pack', name, fw, fh, 'atlas', W, Hh, 'normal:', bool(saved_n))

def repack_units(man):
    """Yeniden render etmeden paketle (ör. k_out değişince)."""
    only = [a for a in ARGS if a.startswith('--only=')]
    pick = only[0][7:].split(',') if only else None
    for name, (builder, anims, kr, ko) in unit_table().items():
        m = man.get('units', {}).get(name)
        if not m or m.get('v') != 3 or (pick and not any(name.startswith(p) for p in pick)):
            continue
        src = m.get('src') or {'fw': m['fw'], 'fh': m['fh'], 'ax': m['ax'], 'ay': m['ay'], 'k': m['k']}
        tuval = tuval_son(name) if paket_mi(name) else None
        pack_unit(man, name, anims, {**src, **tuval[0]} if tuval else src, ko, tuval)

def unit_facings(name):
    """İşçiler 2 yön, savaşçılar 5 yön (yansıtmayla 8)."""
    return FACINGS if name.startswith(('miner', 'cook')) else COMBAT_FACINGS

def unit_plan(name, anims):
    """[(yön, rz, [(anim, kare, atlas_indeksi)])] — atlas indeksi tüm yönlerde aynıdır (istemci start+i ile bulur)."""
    seq = unit_seq(anims)
    plan = []
    for facing, rz in unit_facings(name):
        keep = None if facing in ('front', 'back') else EXTRA_FACING_ANIMS + paket_yonler(name) + (tuple(KOM_KLIP) if facing == 'side' else ())
        plan.append((facing, rz, [(a, f, i) for i, (a, f) in enumerate(seq) if keep is None or a in keep]))
    return plan

def snapshot(objs):
    """Bir pozdaki tüm nesne dönüşümleri, görünürlükleri ve eğri noktaları (kancaların ürettikleri dahil)."""
    snap = []
    for o in objs:
        pts = None
        if o.type == 'CURVE':
            pts = [tuple(p.co) for sp in o.data.splines for p in sp.points]
        snap.append((o, o.matrix_basis.copy(), o.hide_render, pts))
    return snap

def bake_keys(snaps):
    """Pozları zaman çizelgesine sabit (CONSTANT) anahtar kare olarak yazar; Cycles tüm kareleri tek oturumda çizer."""
    prefs = bpy.context.preferences.edit
    old = prefs.keyframe_new_interpolation_type
    prefs.keyframe_new_interpolation_type = 'CONSTANT'
    for fr, snap in enumerate(snaps, start=1):
        for o, M, hide, pts in snap:
            o.matrix_basis = M
            o.hide_render = hide
            o.keyframe_insert('location', frame=fr)
            o.keyframe_insert('rotation_euler', frame=fr)
            o.keyframe_insert('scale', frame=fr)
            o.keyframe_insert('hide_render', frame=fr)
            if pts is not None:
                i = 0
                for sp in o.data.splines:
                    for p in sp.points:
                        p.co = pts[i]
                        p.keyframe_insert('co', frame=fr)
                        i += 1
    prefs.keyframe_new_interpolation_type = old

def shadow_compositor(prefix):
    """Tek render geçişinde Shadow Catcher + Dünya Normal geçişlerini 16-bit EXR olarak yazar (Blender 5 compositor API)."""
    vl = bpy.context.view_layer
    vl.cycles.use_pass_shadow_catcher = True
    vl.use_pass_normal = True
    tree = bpy.data.node_groups.new('ShadowComp', 'CompositorNodeTree')
    sc.compositing_node_group = tree
    sc.render.use_compositing = True
    rl = tree.nodes.new('CompositorNodeRLayers')
    out = tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    tree.links.new(rl.outputs['Image'], out.inputs[0])
    fo = tree.nodes.new('CompositorNodeOutputFile')
    fo.directory = os.path.dirname(prefix) + os.sep
    fo.file_name = os.path.basename(prefix)
    fo.format.media_type = 'IMAGE'
    fo.format.file_format = 'OPEN_EXR'
    fo.format.color_depth = '16'
    fo.file_output_items.clear()
    fo.file_output_items.new('RGBA', 's')
    fo.file_output_items.new('RGBA', 'n')
    tree.links.new(rl.outputs['Shadow Catcher'], fo.inputs['s'])
    tree.links.new(rl.outputs['Normal'], fo.inputs['n'])

    def restore():
        vl.cycles.use_pass_shadow_catcher = False
        vl.use_pass_normal = False
        sc.compositing_node_group = None
        bpy.data.node_groups.remove(tree)
    return restore

def _units_src_hash():
    """Model ya da hareket kodu değiştiyse yarım kalmış kareler kullanılmaz (aynı atlasta iki sürüm karışmasın)."""
    import hashlib
    h = hashlib.md5()
    for part in UNIT_PARTS:
        h.update(open(os.path.join(_UNIT_DIR, part + '.py'), 'rb').read())
    return h.hexdigest()[:10]

def _frame_paths(name, fr):
    return [os.path.join(TMP, f'b_{name}_{fr:04d}.png'), os.path.join(TMP, f'b_{name}_s{fr:04d}.exr'), os.path.join(TMP, f'b_{name}_n{fr:04d}.exr')]

def _frame_bad(name, fr):
    """Diskteki karenin kusuru ya da None. Yarım kalmış PNG/EXR de burada yakalanır."""
    try:
        for i, p in enumerate(_frame_paths(name, fr)):
            if not os.path.exists(p) or os.path.getsize(p) < 100:
                return 'eksik'
            a, _, _ = read_px(p)
            why = frame_fault(a) if i == 0 else (None if np.isfinite(a).all() else 'NaN')
            if why:
                return why
    except RuntimeError:
        return 'okunamadı'
    return None

def render_unit_frames(name, n, sig):
    """Kareleri çizer. --resume: aynı imzayla yarıda kalmış birlik, son sağlam kareden sürer (birlik başına 3–13 dk).
    Bitince bütün kareler denetlenir; bozuk olanlar bir kez daha tek tek çizilir."""
    mark = os.path.join(TMP, f'b_{name}.imza')
    have = open(mark, encoding='utf-8').read() if os.path.exists(mark) else ''
    start = 1
    if RESUME_MODE and not FORCE_RENDER and have == sig and os.path.getmtime(mark) >= RENDER_SINCE:
        while start <= n and not _frame_bad(name, start):
            start += 1
        if start > 1:
            print(f'[resume] {name}: {start - 1}/{n} kare hazır')
    if start == 1:
        for f in os.listdir(TMP):
            if f.startswith(f'b_{name}_'):
                os.remove(os.path.join(TMP, f))
    with open(mark, 'w', encoding='utf-8') as fh:
        fh.write(sig)
    if start <= n:
        sc.frame_start, sc.frame_end = start, n
        bpy.ops.render.render(animation=True)
    bad = [fr for fr in range(start, n + 1) if _frame_bad(name, fr)]
    for fr in bad:
        print(f'[denetim] {name} kare {fr}: {_frame_bad(name, fr)}, yeniden çiziliyor')
        sc.frame_start = sc.frame_end = fr
        bpy.ops.render.render(animation=True)
    still = {fr: w for fr in bad for w in [_frame_bad(name, fr)] if w}
    if still:
        raise RenderBroken(f'{name}: {len(still)} kare bozuk: {list(still.items())[:5]}')
    os.remove(mark)

def render_unit2(man, name, builder, anims, k, ko, facings=None):
    """Birliğin tüm yön ve animasyon karelerini tek Cycles oturumunda render eder (persistent data: sahne GPU'da kalır),
    gölge yakalayıcı geçişi aynı geçişte EXR'a yazılır; ardından kareler eski adlarına taşınıp paketlenir."""
    if paket_mi(name):
        return render_paket(man, name, k, ko)
    plan = unit_plan(name, anims)
    coll = new_coll('u2_' + name)
    root, J = builder(coll)
    P = Pose(J)
    objs = [o for o in coll.all_objects]
    order, snaps, bbox = [], [], None
    for facing, rz, frames in plan:
        for anim, f, _ in frames:
            P.reset()
            root.rotation_euler.z = rz
            fn, n = anims[anim][0], anims[anim][1]
            fn(P, f, n)
            bpy.context.view_layer.update()
            P.finish()
            b = proj_bbox(objs, (0, 0, 0), True)
            bbox = b if bbox is None else union(bbox, b)
            snaps.append(snapshot(objs))
            order.append((facing, anim, f))
    bake_keys(snaps)
    prof = render_profile('units')
    samples = sc.cycles.samples
    info = render_view(os.path.join(TMP, f'b_{name}_'), [coll], (0, 0, 0), k=k, bbox=bbox, pad=6, render=False)
    restore = shadow_compositor(os.path.join(TMP, f'b_{name}_'))
    try:
        render_unit_frames(name, len(order), f"{QUALITY}:{LOOK_REV}:{samples}:{info['w']}x{info['h']}:{len(order)}:{_units_src_hash()}")
    finally:
        restore()
    sc.frame_start, sc.frame_end = 1, 1
    sc.frame_set(1)
    for fr, (facing, anim, f) in enumerate(order, start=1):
        dst = os.path.join(TMP, f'u2_{name}_{facing}_{anim}_{f}')
        os.replace(os.path.join(TMP, f'b_{name}_{fr:04d}.png'), dst + '.png')
        os.replace(os.path.join(TMP, f'b_{name}_s{fr:04d}.exr'), dst + '_s.exr')
        n_src = os.path.join(TMP, f'b_{name}_n{fr:04d}.exr')
        if os.path.exists(n_src):
            os.replace(n_src, dst + '_n.exr')
        if os.path.exists(dst + '_m.png'):
            os.remove(dst + '_m.png')
    sc.cycles.samples = samples
    drop_coll(coll)
    pack_unit(man, name, anims, {'fw': info['w'], 'fh': info['h'], 'ax': info['ax'], 'ay': info['ay'], 'k': k}, ko)
    print('unit', name, info['w'], info['h'], len(order), 'frames', len(plan), 'facings')

def render_units(man):
    restore = unit_lights()
    only = [a for a in ARGS if a.startswith('--only=')]
    pick = only[0][7:].split(',') if only else None
    import time as _utime
    for name, (builder, anims, k, ko) in unit_table().items():
        if pick and not any(name.startswith(p) for p in pick):
            continue
        out_webp = os.path.join(OUT, 'sprites', f'unit_{name}.webp')
        sig = f'unit_v4:{QUALITY}:{k:.2f}:{ko:.2f}'
        # Manifest kaydı yoksa atlama: atlas diskte olsa da oyun onu bulamaz
        if name in man.get('units', {}) and checkpoint_skip(f'unit_{name}', sig, out_webp, out_webp[:-5] + '_n.webp'):
            print(f'[RESUME SKIP] unit_{name}.webp ({QUALITY})')
            continue
        t0 = _utime.time()
        render_unit2(man, name, builder, anims, k, ko)
        save_manifest(man)
        u_ent = man.get('units', {}).get(name, {})
        checkpoint_record(f'unit_{name}', sig, u_ent.get('fw', 0), u_ent.get('fh', 0),
                          sc.cycles.samples, _utime.time() - t0, out_webp)
    man.get('units', {}).pop('goblin', None)
    restore()

def render_troops(man):
    render_units(man)

def gait_report(name, builder, anims):
    """Ayak kayması ölçümü: basış evresinde yerdeki temas noktası (topuk ya da parmak) gövdenin ilerleyişiyle birlikte
    sabit kalmalı. Model çerçevesinde gövde durur, ayak S/duty hızla geri kayar; bunu ekleyip sapmayı mm cinsinden yazar."""
    coll = new_coll('gr_' + name)
    root, J = builder(coll)
    P = Pose(J)
    inv = None
    for anim, G in (('walk', WALK), ('run', RUN)):
        if anim not in anims or 'anL' not in J:
            continue
        fn = anims[anim][0]
        steps = 96
        dev, zs = [], []
        seg = []
        for i in range(steps):
            t = i / steps
            P.reset()
            fn(P, t * G['n'], G['n'])
            bpy.context.view_layer.update()
            P.finish()
            inv = root.matrix_world.inverted()
            an = J['anL']
            heel = inv @ (an.matrix_world @ Vector((0, -HEEL, -ANK_H)))
            toe = inv @ (an.matrix_world @ Vector((0, TOE, -ANK_H)))
            c = heel if heel.z < toe.z else toe
            if (t % 1.0) < G['duty'] - 1e-6:
                seg.append((t, c.y + G['S'] / G['duty'] * t, c.z, 'h' if c is heel else 't'))
        # temas noktası değiştiğinde (topuk → parmak) ayrı ölç
        for kind in ('h', 't'):
            pts = [x for x in seg if x[3] == kind]
            if len(pts) > 2:
                ys = [x[1] for x in pts]
                dev.append((kind, round((max(ys) - min(ys)) * 1000, 1), round(max(x[2] for x in pts) * 1000, 1)))
        print('GAIT', name, anim, 'speed', round(gait_speed(G), 3), 'm/s', 'slide/lift mm', dev)
    if 'hk_fl' in J:
        for anim, G in (('walk', H_WALK), ('run', H_RUN)):
            fn = anims[anim][0]
            steps = 80
            for leg in ('fl', 'bl'):
                pts = []
                for i in range(steps):
                    t = i / steps
                    P.reset()
                    fn(P, t * G['n'], G['n'])
                    bpy.context.view_layer.update()
                    inv = root.matrix_world.inverted()
                    sole = inv @ (J['hk_' + leg].matrix_world @ H_V2)
                    if ((t + G['offs'][leg]) % 1.0) < G['duty'] - 1e-6:
                        pts.append((sole.y + G['S'] / G['duty'] * ((t + G['offs'][leg]) % 1.0), sole.z))
                ys = [p[0] for p in pts]
                print('GAIT', name, anim, leg, 'speed', KNIGHT_SPEED[anim], 'slide mm', round((max(ys) - min(ys)) * 1000, 1),
                      'lift mm', round(max(p[1] for p in pts) * 1000, 1))
    drop_coll(coll)

def render_poses(man):
    """Hızlı kontrol: her animasyondan birkaç kare tek bir kontrol sayfasında (yalnızca _tmp)."""
    restore = unit_lights()
    only = [a for a in ARGS if a.startswith('--only=')]
    pick = only[0][7:].split(',') if only else ['soldier_red', 'knight_red', 'archer_red']
    U = unit_table()
    samples = sc.cycles.samples
    sc.cycles.samples = 12
    for name in pick:
        builder, anims, k, ko = U[name]
        gait_report(name, builder, anims)
        coll = new_coll('pp_' + name)
        root, J = builder(coll)
        P = Pose(J)
        objs = [o for o in coll.all_objects]
        rows = []
        for anim, (fn, n, loop, fps, hit) in anims.items():
            row = []
            for f in range(0, n, max(1, n // 6)):
                P.reset()
                root.rotation_euler.z = 0.0
                fn(P, f, n)
                bpy.context.view_layer.update()
                P.finish()
                p = os.path.join(TMP, f'pp_{name}_{anim}_{f}.png')
                row.append(p)
            rows.append(row)
        # ortak çerçeve
        bbox = None
        for anim, (fn, n, loop, fps, hit) in anims.items():
            for f in range(0, n, max(1, n // 6)):
                P.reset()
                fn(P, f, n)
                bpy.context.view_layer.update()
                P.finish()
                b = proj_bbox(objs, (0, 0, 0), True)
                bbox = b if bbox is None else union(bbox, b)
        info = None
        for anim, (fn, n, loop, fps, hit) in anims.items():
            for f in range(0, n, max(1, n // 6)):
                P.reset()
                fn(P, f, n)
                bpy.context.view_layer.update()
                P.finish()
                info = render_view(os.path.join(TMP, f'pp_{name}_{anim}_{f}.png'), [coll], (0, 0, 0), k=1.4, bbox=bbox, pad=4, transparent=False)
        cols = max(len(r) for r in rows)
        rows = [r + [r[-1]] * (cols - len(r)) for r in rows]
        assemble(rows, os.path.join(TMP, f'poses_{name}.png'), info['w'], info['h'], cols)
        drop_coll(coll)
    sc.cycles.samples = samples
    restore()


def render_trial(man):
    """Deneme sayfası için birkaç kare: --only=soldier_red,archer_red --poses=idle:front:0,walk:side:4,attack:front:6
    Çıktı <--trial>/trial/<birim>_<anim>_<yön>_<kare>.png; oyundaki gölge ve renk hattının aynısı, paketleme yok."""
    restore = unit_lights()
    U = unit_table()
    pick = next((a[7:].split(',') for a in ARGS if a.startswith('--only=')), ['soldier_red'])
    poses = next((a[8:] for a in ARGS if a.startswith('--poses=')), 'idle:front:0,walk:side:4,attack:front:6')
    out_dir = os.path.join(TRIAL_DIR or TMP, 'trial')
    os.makedirs(out_dir, exist_ok=True)
    rz = dict(COMBAT_FACINGS)
    for name in [n for n in pick if n in U]:
        builder, anims, k, ko = U[name]
        coll = new_coll('tr_' + name)
        pk = paket_mi(name)
        if pk:
            birlik = paket_kur(*pk, coll)
        else:
            root, J = builder(coll)
            P = Pose(J)
        objs = list(coll.all_objects)
        for spec in poses.split(','):
            anim, fc, f = spec.split(':')
            if anim not in anims:
                continue
            if pk:
                birlik.o.data.vertices.foreach_set('co', paket_kare(birlik, pk[0], anim, int(f), rz[fc]).astype(np.float32).ravel())
                birlik.o.data.update()
            else:
                P.reset()
                root.rotation_euler.z = rz[fc]
                anims[anim][0](P, int(f), anims[anim][1])
                bpy.context.view_layer.update()
                P.finish()
            render_profile('units')
            prefix = os.path.join(TMP, f'tr_{name}_')
            render_view(prefix, [coll], (0, 0, 0), k=k, bbox=proj_bbox(objs, (0, 0, 0), True), pad=10, render=False)
            undo = shadow_compositor(prefix)
            try:
                sc.frame_start = sc.frame_end = 1
                bpy.ops.render.render(animation=True)
            finally:
                undo()
            stem = os.path.join(TMP, f'tr_{name}_{anim}_{fc}_{f}')
            for a, b in (('0001.png', '.png'), ('s0001.exr', '_s.exr'), ('n0001.exr', '_n.exr')):
                safe_replace(prefix + a, stem + b)
            c, _, _, _, _, _ = load_trim(stem + '.png', ko / k)
            im = bpy.data.images.new('_tr', c.shape[1], c.shape[0], alpha=True)
            im.pixels.foreach_set(np.ascontiguousarray(c[::-1]).ravel())
            im.filepath_raw = os.path.join(out_dir, f'{name}_{anim}_{fc}_{f}.png')
            im.file_format = 'PNG'
            im.save()
            bpy.data.images.remove(im)
        drop_coll(coll)
    restore()


def render_closeup(man):
    """Yakın plan kontrol sayfası: --only=birim --anims=walk,run · satırlar: her animasyon için yan ve ön görünüş."""
    restore = unit_lights()
    only = [a for a in ARGS if a.startswith('--only=')]
    name = only[0][7:].split(',')[0] if only else 'soldier_red'
    an = [a for a in ARGS if a.startswith('--anims=')]
    pick = an[0][8:].split(',') if an else ['walk', 'run']
    builder, anims, k, ko = unit_table()[name]
    coll = new_coll('cu_' + name)
    root, J = builder(coll)
    P = Pose(J)
    objs = [o for o in coll.all_objects]
    views = (('side', math.pi / 4), ('front', 0.0))
    frames = []
    for anim in pick:
        fn, n = anims[anim][0], anims[anim][1]
        for view, rz in views:
            frames.append([(anim, view, rz, fn, n, f) for f in range(0, n, max(1, n // 8))][:8])
    bbox = None
    for row in frames:
        for anim, view, rz, fn, n, f in row:
            P.reset()
            root.rotation_euler.z = rz
            fn(P, f, n)
            bpy.context.view_layer.update()
            P.finish()
            b = proj_bbox(objs, (0, 0, 0), True)
            bbox = b if bbox is None else union(bbox, b)
    samples = sc.cycles.samples
    sc.cycles.samples = 32
    grid, info = [], None
    for row in frames:
        paths = []
        for anim, view, rz, fn, n, f in row:
            P.reset()
            root.rotation_euler.z = rz
            fn(P, f, n)
            bpy.context.view_layer.update()
            P.finish()
            p = os.path.join(TMP, f'cu_{name}_{anim}_{view}_{f}.png')
            info = render_view(p, [coll], (0, 0, 0), k=4.0, bbox=bbox, pad=4, transparent=False)
            paths.append(p)
        grid.append(paths)
    cols = max(len(r) for r in grid)
    grid = [r + [r[-1]] * (cols - len(r)) for r in grid]
    assemble(grid, os.path.join(TMP, f'closeup_{name}.png'), info['w'], info['h'], cols)
    sc.cycles.samples = samples
    drop_coll(coll)
    restore()
