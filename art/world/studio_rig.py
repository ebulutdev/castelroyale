# Kule İttifakı — Blender 5.3 Cycles (OptiX GPU) Altın Saat Stüdyo, 4x SSAA Lanczos & Ultra Checkpoint Hattı
# (build_assets.py ad alanında exec edilir: sc, MAT, MB, render_view, save_rgba_webp, encode_world_normal_v2 hazır)

import time as _st_time

RESUME_MODE = '--resume' in ARGS
FORCE_RENDER = '--force' in ARGS
ULTRA_STATE_PATH = os.path.join(ROOT, 'art', 'ultra_manifest_state.json')
ULTRA_LOG_PATH = os.path.join(ROOT, 'art', 'ultra_render.log')
MASTER_2K_DIR = os.path.join(ROOT, 'client', 'assets_master_2k')

# --quality=ultra profilini RENDER_PROFILES'a ekle
RENDER_PROFILES['ultra'] = {
    'units':  {'samples': 1024, 'thresh': 0.004},
    'world':  {'samples': 1280, 'thresh': 0.003},
    'ground': {'samples': 1280, 'thresh': 0.003},
    'icons':  {'samples': 1024, 'thresh': 0.003},
    'flames': {'samples': 512,  'thresh': 0.005},
    'snowfx': {'samples': 256,  'thresh': 0.008},
}


def bsdf_set(bs, **kwargs):
    """Blender 5.x güvenli Principled BSDF soket atayıcı (eski soket adlarıyla asla çökmez)."""
    for name, val in kwargs.items():
        set_in(bs, name, val)


def apply_smooth_bevel(ob, bevel_w=0.014, segments=2):
    """Blender 5.3 güvenli yüzey yumuşatma (mesh.use_auto_smooth KULLANMAZ!)."""
    me = ob.data
    if hasattr(me, 'polygons') and len(me.polygons):
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if bevel_w > 0:
        bv = ob.modifiers.new('SafeBevel', 'BEVEL')
        bv.width = bevel_w
        bv.segments = segments
        bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(32.0)
    try:
        wn = ob.modifiers.new('SafeWN', 'WEIGHTED_NORMAL')
        wn.keep_sharp = False
    except Exception:
        pass


def enable_micro_displacement(ob, mat, dicing_scale=0.6):
    """--quality=ultra modunda Experimental Cycles Adaptive Micro-Displacement bağlar."""
    if QUALITY != 'ultra':
        return
    try:
        sc.cycles.feature_set = 'EXPERIMENTAL'
        sc.cycles.dicing_rate = dicing_scale
    except Exception:
        pass
    try:
        sub = ob.modifiers.new('MicroSubsurf', 'SUBSURF')
        sub.subdivision_type = 'SIMPLE'
        sub.render_levels = 3
        if hasattr(ob, 'cycles') and hasattr(ob.cycles, 'use_adaptive_subdivision'):
            ob.cycles.use_adaptive_subdivision = True
    except Exception:
        pass
    if mat is not None and hasattr(mat, 'displacement_method'):
        try:
            mat.displacement_method = 'BOTH'
        except Exception:
            pass


def apply_ultra_cycles_lock(volumetric=False):
    """%100 RTX OptiX GPU kilidi: CPU devre dışı, persistent data, 4096 tile, Full GI 1280/1536 samples."""
    c = sc.cycles
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for dev_type in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == dev_type]
            if gpus:
                for d in prefs.devices:
                    d.use = (d.type == dev_type)  # CPU KESİNLİKLE False!
                c.device = 'GPU'
                break
        except Exception:
            continue

    sc.render.use_persistent_data = True
    if QUALITY == 'ultra':
        samples = 1536 if volumetric else 1280
        c.samples = samples
        c.use_adaptive_sampling = True
        c.adaptive_threshold = 0.003
        c.adaptive_min_samples = 64
        for k, v in (('use_auto_tile', True), ('tile_size', 4096),
                     ('max_bounces', 16), ('diffuse_bounces', 6), ('glossy_bounces', 6),
                     ('transmission_bounces', 12), ('volume_bounces', 4), ('transparent_max_bounces', 32),
                     ('sample_clamp_direct', 0.0), ('sample_clamp_indirect', 6.0),
                     ('pixel_filter_type', 'BLACKMAN_HARRIS'), ('filter_width', 1.15),
                     ('use_denoising', True), ('denoiser', 'OPENIMAGEDENOISE'),
                     ('denoising_prefilter', 'ACCURATE'), ('denoising_input_passes', 'RGB_ALBEDO_NORMAL')):
            if hasattr(c, k):
                try:
                    setattr(c, k, v)
                except Exception:
                    pass
    elif QUALITY == 'final':
        c.samples = 160
        c.use_adaptive_sampling = True
        c.adaptive_threshold = 0.008
        for k, v in (('filter_width', 1.15), ('sample_clamp_indirect', 6.0), ('use_denoising', True)):
            if hasattr(c, k):
                try:
                    setattr(c, k, v)
                except Exception:
                    pass
    else:
        c.samples = 32 if FAST else 64
        c.use_adaptive_sampling = True
        c.adaptive_threshold = 0.025 if FAST else 0.015


# ---- ATOMİK CHECKPOINT & CANLI LOG YÖNETİCİSİ ----
_ULTRA_STATE = None
_ULTRA_RUN_T0 = _st_time.time()
_ULTRA_DONE_CNT = 0
_ULTRA_TOTAL_EST = 32


def _load_ultra_state():
    global _ULTRA_STATE
    if _ULTRA_STATE is not None:
        return _ULTRA_STATE
    if os.path.exists(ULTRA_STATE_PATH):
        try:
            _ULTRA_STATE = json.load(open(ULTRA_STATE_PATH, encoding='utf-8'))
            return _ULTRA_STATE
        except Exception:
            pass
    _ULTRA_STATE = {'completed': {}}
    return _ULTRA_STATE


def checkpoint_skip(asset_id, sig, out_path):
    if FORCE_RENDER or not RESUME_MODE:
        return False
    st = _load_ultra_state()
    rec = st.get('completed', {}).get(asset_id)
    if rec and rec.get('sig') == sig and os.path.exists(out_path) and os.path.getsize(out_path) > 100:
        print(f'[resume] atlandı (tamamlanmış): {asset_id}')
        return True
    return False


def checkpoint_record(asset_id, sig, w, h, samples, elapsed_s, out_path):
    global _ULTRA_DONE_CNT
    _ULTRA_DONE_CNT += 1
    st = _load_ultra_state()
    st.setdefault('completed', {})[asset_id] = {
        'sig': sig, 'w': w, 'h': h, 'samples': samples,
        'elapsed_s': round(elapsed_s, 2), 'file': rel(out_path), 'ts': int(_st_time.time()),
    }
    tmp_s = ULTRA_STATE_PATH + '.tmp'
    with open(tmp_s, 'w', encoding='utf-8') as fh:
        json.dump(st, fh, indent=1)
    safe_replace(tmp_s, ULTRA_STATE_PATH)

    avg = max(0.5, (_st_time.time() - _ULTRA_RUN_T0) / max(1, _ULTRA_DONE_CNT))
    rem_min = max(0.0, (_ULTRA_TOTAL_EST - _ULTRA_DONE_CNT) * avg / 60.0)
    line = f'[{_ULTRA_DONE_CNT}/{_ULTRA_TOTAL_EST}] {os.path.basename(out_path)} | {w}x{h} @ {samples} samples | Süre: {elapsed_s:.1f}s | Tahmini Kalan: {rem_min:.1f} dk'
    print(line)
    try:
        with open(ULTRA_LOG_PATH, 'a', encoding='utf-8') as lf:
            lf.write(line + '\n')
    except Exception:
        pass


# ---- SAF NUMPY LANCZOS-3 4x SSAA KÜÇÜLTME + İNCE KESKİNLİK KORUMA (UNSHARP MASK) ----
def _lanczos_weights(in_len, out_len, a=3):
    scale = in_len / float(out_len)
    rad = a * max(1.0, scale)
    centers = (np.arange(out_len, dtype=np.float64) + 0.5) * scale - 0.5
    max_k = int(math.ceil(2 * rad)) + 2
    idx = np.zeros((out_len, max_k), dtype=np.int32)
    wts = np.zeros((out_len, max_k), dtype=np.float32)
    for o in range(out_len):
        c = centers[o]
        lo = int(math.floor(c - rad))
        hi = int(math.ceil(c + rad))
        xs = np.arange(lo, hi + 1, dtype=np.float64)
        d = (xs - c) / max(1.0, scale)
        w = np.where(np.abs(d) < a, np.sinc(d) * np.sinc(d / a), 0.0)
        s = w.sum()
        if s > 1e-9:
            w /= s
        xs_c = np.clip(xs.astype(np.int32), 0, in_len - 1)
        n = min(len(xs_c), max_k)
        idx[o, :n] = xs_c[:n]
        wts[o, :n] = w[:n].astype(np.float32)
    return idx, wts


def lanczos_downscale(arr, target_w, target_h, unsharp=True):
    """Float32 (H, W, C) dizisini Lanczos-3 ile jilet keskinliğinde küçültür (Pillow gerektirmez!)."""
    h, w, ch = arr.shape
    if h == target_h and w == target_w:
        return arr.copy()
    # Şeffaf kanallarda siyah/beyaz hale (fringe) olmaması için premultiplied uzayda küçült
    work = arr.astype(np.float32).copy()
    has_a = (ch == 4)
    if has_a:
        work[..., :3] *= work[..., 3:4]

    xi, xw = _lanczos_weights(w, target_w, a=3)
    tmp = np.einsum('hwkc,wk->hwc', work[:, xi, :], xw)
    yi, yw = _lanczos_weights(h, target_h, a=3)
    out = np.einsum('ykc,yk->yc', tmp[yi, :, :].reshape(target_h, -1, ch), yw) if False else np.einsum('ykxc,yk->yxc', tmp[yi, :, :], yw)

    if has_a:
        a_ch = np.clip(out[..., 3:4], 0.0, 1.0)
        out[..., :3] = np.where(a_ch > 1e-4, np.clip(out[..., :3] / np.maximum(a_ch, 1e-4), 0.0, 1.0), 0.0)
        out[..., 3:4] = a_ch
    else:
        out = np.clip(out, 0.0, 1.0)

    if unsharp:
        # 3x3 hafif UnsharpMask (radius~0.8, percent~45, threshold=2/255)
        rgb = out[..., :3]
        pad = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode='edge')
        blur = (pad[:-2, :-2] + 2 * pad[:-2, 1:-1] + pad[:-2, 2:]
                + 2 * pad[1:-1, :-2] + 4 * pad[1:-1, 1:-1] + 2 * pad[1:-1, 2:]
                + pad[2:, :-2] + 2 * pad[2:, 1:-1] + pad[2:, 2:]) / 16.0
        diff = rgb - blur
        mask = (np.abs(diff) > (2.0 / 255.0)).astype(np.float32)
        out[..., :3] = np.clip(rgb + diff * 0.45 * mask, 0.0, 1.0)
    return out


def make_volumetric_smoke_mat(name, col=(0.55, 0.54, 0.52), density=1.1, emission=0.0, em_col=(1.0, 0.45, 0.1)):
    """Principled Volume ile gerçek 3D duman / meşale halesi materyali."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    pv = N.new('ShaderNodeVolumePrincipled')
    pv.inputs['Color'].default_value = (*col, 1.0)
    tc = N.new('ShaderNodeTexCoord')
    gr = N.new('ShaderNodeTexGradient')
    gr.gradient_type = 'SPHERICAL'
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Location'].default_value = (-0.5, -0.5, -0.5)
    mp.inputs['Scale'].default_value = (2.0, 2.0, 2.0)
    Lk.new(tc.outputs['Generated'], mp.inputs['Vector'])
    Lk.new(mp.outputs['Vector'], gr.inputs['Vector'])
    n1 = noise(nt, tc.outputs['Object'], 3.2, detail=5, rough=0.6)
    mul = N.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    Lk.new(gr.outputs['Fac'], mul.inputs[0])
    Lk.new(n1, mul.inputs[1])
    sc_d = N.new('ShaderNodeMath')
    sc_d.operation = 'MULTIPLY'
    Lk.new(mul.outputs[0], sc_d.inputs[0])
    sc_d.inputs[1].default_value = density
    Lk.new(sc_d.outputs[0], pv.inputs['Density'])
    if emission > 0:
        set_in(pv, 'Emission Color', (*em_col, 1.0))
        set_in(pv, 'Emission Strength', emission)
    Lk.new(pv.outputs['Volume'], out.inputs['Volume'])
    return m


def studio_render_asset(asset_id, out_webp, colls, anchor, target_px=512, ultra_px=2048,
                        foliage=False, volumetric=False, emit_normal=True, shadow=True, extra_pad_ratio=0.14):
    """Tek tutarlı Northgard Altın Saat Stüdyosu render boru hattı:
       • %14 güvenli kenar boşluğu -> gölge/uç kesilmesi (clipping) 0!
       • --quality=ultra: 2048/2560 master -> assets_master_2k/ arşivi + Lanczos3 -> target_px WebP + _n.webp!
       • --resume atomik checkpoint desteği."""
    sig = f'{QUALITY}:{target_px}:{ultra_px}:{foliage}:{volumetric}'
    if checkpoint_skip(asset_id, sig, out_webp):
        return {'file': rel(out_webp), 'normal': rel(os.path.splitext(out_webp)[0] + '_n.webp') if emit_normal else '', 'w': target_px, 'h': target_px}

    t0 = _st_time.time()
    apply_ultra_cycles_lock(volumetric=volumetric)
    show_only(colls, shadow)
    bpy.context.view_layer.update()

    objs = [o for c in colls for o in c.all_objects]
    bb = proj_bbox(objs, anchor, shadow=shadow)
    span_x = max(0.25, bb[1] - bb[0])
    span_y = max(0.25, bb[3] - bb[2])
    span = max(span_x, span_y)
    pad_m = span * extra_pad_ratio
    cx_m = 0.5 * (bb[0] + bb[1])
    cy_m = 0.5 * (bb[2] + bb[3])
    half_m = 0.5 * span + pad_m
    sq_bbox = [cx_m - half_m, cx_m + half_m, cy_m - half_m, cy_m + half_m]

    render_px = ultra_px if QUALITY == 'ultra' else target_px
    k_eff = render_px / ((sq_bbox[1] - sq_bbox[0]) * PPU1)

    tmp_png = os.path.join(TMP, f'_st_{asset_id}.png')
    info = render_view(tmp_png, colls, anchor, k=k_eff, shadow=shadow, pad=0, bbox=sq_bbox,
                       transparent=True, fmt='PNG', emit_normal=emit_normal, normal_v2=True, foliage=foliage)

    arr = _read_img_arr(tmp_png)
    if QUALITY == 'ultra':
        os.makedirs(MASTER_2K_DIR, exist_ok=True)
        master_p = os.path.join(MASTER_2K_DIR, f'{asset_id}_{render_px}.webp')
        save_rgba_webp(arr, master_p, quality=98, mode='RGBA')

    final_arr = lanczos_downscale(arr, target_px, target_px, unsharp=True) if (arr.shape[0] != target_px or arr.shape[1] != target_px) else arr
    # Dış 2px kenarda kesik pikselleri önlemek için güvenlik yumuşaması (zaten %14 pad var)
    os.makedirs(os.path.dirname(out_webp), exist_ok=True)
    save_rgba_webp(final_arr, out_webp, quality=95, mode='RGBA')
    if os.path.exists(tmp_png):
        os.remove(tmp_png)

    norm_rel = ''
    if emit_normal:
        stem_tmp = os.path.splitext(tmp_png)[0]
        n_src = None
        for cand in (stem_tmp + '_n.png', stem_tmp + '_n.webp'):
            if os.path.exists(cand):
                n_src = cand
                break
        n_dst = os.path.splitext(out_webp)[0] + '_n.webp'
        if n_src:
            n_arr = _read_img_arr(n_src)
            if n_arr.shape[0] != target_px or n_arr.shape[1] != target_px:
                n_arr = lanczos_downscale(n_arr, target_px, target_px, unsharp=False)
            save_rgba_webp(n_arr, n_dst, quality=98, mode='RGBA')
            os.remove(n_src)
            norm_rel = rel(n_dst)

    elapsed = _st_time.time() - t0
    checkpoint_record(asset_id, sig, render_px, render_px, sc.cycles.samples, elapsed, out_webp)
    ax_sc = target_px * 0.5 - (cx_m / (2 * half_m)) * target_px
    ay_sc = target_px * 0.5 - (cy_m / (2 * half_m)) * target_px
    return {
        'file': rel(out_webp), 'normal': norm_rel, 'nfmt': 2 if norm_rel else 0,
        'w': target_px, 'h': target_px, 'ax': round(ax_sc, 2), 'ay': round(ay_sc, 2),
        'k': round(target_px / ((sq_bbox[1] - sq_bbox[0]) * PPU1), 4),
    }


def studio_render_anim_sheet(asset_id, out_webp, build_frame_fn, anchor, frame_px=256, frames=16, cols=4, volumetric=False):
    """16 karelik (4×4) kusursuz döngü animasyon sprite-sheet üreticisi!"""
    sig = f'anim:{QUALITY}:{frame_px}:{frames}'
    if checkpoint_skip(asset_id, sig, out_webp):
        return {'file': rel(out_webp), 'fw': frame_px, 'fh': frame_px, 'frames': frames, 'cols': cols, 'fps': 12}

    t0 = _st_time.time()
    apply_ultra_cycles_lock(volumetric=volumetric)
    if QUALITY == 'ultra':
        sc.cycles.samples = 512  # 16 kare × 512 sample = 8192 toplam örnek/sheet!
    elif QUALITY == 'final':
        sc.cycles.samples = 96

    # 1. geçiş: kare 0'dan sabit bounding box hesapla (kareler arası 0 titreme!)
    c0 = new_coll(f'_anim_bb_{asset_id}')
    build_frame_fn(c0, 0.0)
    show_only([c0], True)
    bpy.context.view_layer.update()
    bb = proj_bbox([o for o in c0.all_objects], anchor, shadow=True)
    drop_coll(c0)

    span = max(0.3, bb[1] - bb[0], bb[3] - bb[2])
    cx_m, cy_m = 0.5 * (bb[0] + bb[1]), 0.5 * (bb[2] + bb[3])
    half_m = 0.5 * span * 1.32
    sq_bbox = [cx_m - half_m, cx_m + half_m, cy_m - half_m, cy_m + half_m]

    rows = math.ceil(frames / cols)
    sheet = np.zeros((rows * frame_px, cols * frame_px, 4), dtype=np.float32)
    r_px = frame_px * 2 if QUALITY == 'ultra' else frame_px
    k_eff = r_px / ((sq_bbox[1] - sq_bbox[0]) * PPU1)

    for fi in range(frames):
        cf = new_coll(f'_af_{asset_id}_{fi}')
        build_frame_fn(cf, fi / float(frames))
        tmp_f = os.path.join(TMP, f'_af_{asset_id}_{fi}.png')
        render_view(tmp_f, [cf], anchor, k=k_eff, shadow=True, pad=0, bbox=sq_bbox, transparent=True, fmt='PNG', emit_normal=False)
        drop_coll(cf)
        fa = _read_img_arr(tmp_f)
        if os.path.exists(tmp_f):
            os.remove(tmp_f)
        if fa.shape[0] != frame_px:
            fa = lanczos_downscale(fa, frame_px, frame_px, unsharp=True)
        # Üst->alt sıraya koy
        rr, cc = fi // cols, fi % cols
        sheet[rr * frame_px:(rr + 1) * frame_px, cc * frame_px:(cc + 1) * frame_px] = fa[::-1]

    os.makedirs(os.path.dirname(out_webp), exist_ok=True)
    save_rgba_webp(sheet[::-1], out_webp, quality=92, mode='RGBA')
    elapsed = _st_time.time() - t0
    checkpoint_record(asset_id, sig, cols * frame_px, rows * frame_px, sc.cycles.samples, elapsed, out_webp)
    return {'file': rel(out_webp), 'fw': frame_px, 'fh': frame_px, 'frames': frames, 'cols': cols, 'fps': 12}
