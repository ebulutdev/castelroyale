# Kule İttifakı — NORTHGARD KOYU FİYORT DEMİRİ + ESKİTİLMİŞ ALTIN 3D UI VARLIKLARI
# RTX 5070 Ti Cycles (AgX stüdyo ışığı) ile gerçek 3D dövme demir, koyu arduvaz taş ve
# eskitilmiş kuzey altını arayüz çerçeveleri, pusula, savaş kalkanı ve tabur sancakları üretir.
UI_DIR = os.path.join(OUT, 'ui')


def _ui_axes():
    M3 = CAMF.to_3x3()
    return M3 @ Vector((1, 0, 0)), M3 @ Vector((0, 1, 0)), M3 @ Vector((0, 0, 1))


def _oct_pts(rx, ry, chamfer=0.22):
    """Kuzey tarzı pahlı sekizgen / kalkan plaka köşeleri."""
    cx = rx * chamfer
    cy = ry * chamfer
    return [
        (-rx + cx,  ry), ( rx - cx,  ry),
        ( rx,  ry - cy), ( rx, -ry + cy),
        ( rx - cx, -ry), (-rx + cx, -ry),
        (-rx, -ry + cy), (-rx,  ry - cy),
    ]


def _ring_quads(mb, outer_pts, inner_pts, z0, z1, col, mat, ex, ey, ez):
    """İki kapalı çokgen arasında 3D pahlı çerçeve halkası (dövme demir / altın kasnak) oluşturur."""
    n = len(outer_pts)
    def pt(xy, z):
        return ex * xy[0] + ey * xy[1] + ez * z

    for i in range(n):
        j = (i + 1) % n
        o0, o1 = outer_pts[i], outer_pts[j]
        i0, i1 = inner_pts[i], inner_pts[j]
        # Ön yüz hafifçe dışarı bombeli (bevel hissi)
        zm = (z0 + z1) * 0.5
        V = [
            pt(o0, z0), pt(o1, z0), pt(i1, z0), pt(i0, z0),
            pt(o0, z1), pt(o1, z1), pt(i1, z1), pt(i0, z1),
        ]
        Fc = [
            (4, 5, 6, 7),  # ön yüz
            (3, 2, 1, 0),  # arka yüz
            (0, 1, 5, 4),  # dış duvar
            (2, 3, 7, 6),  # iç duvar
        ]
        mb.add(V, Fc, col, mat, False)


def _shield_pts(w=0.46, h_top=0.48, h_bot=0.56):
    """Kuzey savaş kalkanı silueti (üstte hafif kavisli, altta sivri uçlu)."""
    pts = [(-w * 0.84, h_top), (0.0, h_top + 0.045), (w * 0.84, h_top), (w, h_top * 0.72), (w, -0.02)]
    for k in range(1, 9):
        t = k / 9.0
        x = w * ((1.0 - t) ** 1.25)
        y = -0.02 - (h_bot - 0.02) * math.sin(t * math.pi * 0.5)
        pts.append((x, y))
    pts.append((0.0, -h_bot))
    for k in range(8, 0, -1):
        t = k / 9.0
        x = -w * ((1.0 - t) ** 1.25)
        y = -0.02 - (h_bot - 0.02) * math.sin(t * math.pi * 0.5)
        pts.append((x, y))
    pts.extend([(-w, -0.02), (-w, h_top * 0.72)])
    return pts


def _circle_pts(r, segs=36):
    return [(r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs)) for i in range(segs)]


def ui_frame_medal(active=False):
    """Dövme koyu fiyort demiri + eskitilmiş altın perçinli kuzey madalyon çerçevesi."""
    def fn(mb):
        ex, ey, ez = _ui_axes()
        # Koyu fiyort arduvaz taş arka gövde (içine 3D bina/birlik görseli oturur)
        slate_col = (0.032, 0.058, 0.095) if not active else (0.055, 0.095, 0.148)
        iron_dark = (0.085, 0.125, 0.175)
        iron_mid  = (0.165, 0.225, 0.295)
        gold_aged = (0.78, 0.54, 0.16) if not active else (0.98, 0.75, 0.26)
        gold_deep = (0.56, 0.37, 0.10)

        outer = _oct_pts(0.50, 0.50, 0.26)
        mid   = _oct_pts(0.43, 0.43, 0.25)
        inner = _oct_pts(0.39, 0.39, 0.24)

        # Arka plaka (pürüzsüz derin fiyort obsidyen-arduvaz zemin)
        mb.prism(_oct_pts(0.45, 0.45, 0.25), (0, 0, 0), ex, ey, ez, -0.06, 0.0, slate_col, 'plain')
        # Dış dövme demir kasnak (kalın 3D gövde)
        _ring_quads(mb, outer, mid, -0.06, 0.045, iron_dark if not active else iron_mid, 'metal', ex, ey, ez)
        # İç eskitilmiş altın ince halka
        _ring_quads(mb, mid, inner, 0.0, 0.058, gold_aged, 'gold', ex, ey, ez)
        # Dış kenar ince parlak demir/altın pahı
        _ring_quads(mb, _oct_pts(0.515, 0.515, 0.26), outer, -0.055, 0.02, gold_deep if active else iron_mid, 'gold' if active else 'metal', ex, ey, ez)

        # 4 köşe altın perçin + üst-alt kuzey çentik tokaları
        for sx in (-1, 1):
            for sy in (-1, 1):
                p = ex * (sx * 0.405) + ey * (sy * 0.405) + ez * 0.064
                mb.sphere(p, 0.036, (1, 1, 0.72), gold_aged, 'gold', 12, 8)
        for sx, sy, wx, wy in [(0, 0.47, 0.11, 0.036), (0, -0.47, 0.11, 0.036), (-0.47, 0, 0.036, 0.11), (0.47, 0, 0.036, 0.11)]:
            c = ex * sx + ey * sy + ez * 0.055
            mb.obox(c, ex * wx, ey * wy, ez * 0.022, gold_aged if active else iron_mid, 'gold' if active else 'metal')
    return fn


def ui_btn_attack(mb):
    """Kızıl-altın dövme kuzey savaş kalkanı üstünde parlayan çapraz çelik kılıçlar (SALDIR)."""
    ex, ey, ez = _ui_axes()
    pts = _shield_pts(0.46, 0.45, 0.54)
    in_pts = [(x * 0.84, y * 0.84 + 0.006) for x, y in pts]

    # Dış koyu demir taban + eskitilmiş altın kalkan kenarı
    mb.prism([(x * 1.04, y * 1.04) for x, y in pts], (0, 0, 0), ex, ey, ez, -0.075, -0.02, (0.09, 0.13, 0.18), 'metal')
    mb.prism(pts, (0, 0, 0), ex, ey, ez, -0.02, 0.028, (0.82, 0.58, 0.17), 'gold')
    # İç derin savaş kızılı zemin (doygun koyu kan kızılı)
    mb.prism(in_pts, (0, 0, 0), ex, ey, ez, 0.012, 0.034, (0.34, 0.022, 0.018), 'cloth')
    # Altın kalkan göbeği (boss)
    mb.sphere(ez * 0.046, 0.10, (1.0, 1.0, 0.55), (0.92, 0.70, 0.24), 'gold', 18, 10)

    # Kenar altın perçinleri
    for rx, ry in [(-0.34, 0.36), (0.34, 0.36), (-0.41, 0.05), (0.41, 0.05), (-0.25, -0.28), (0.25, -0.28), (0.0, -0.45)]:
        mb.sphere(ex * rx + ey * ry + ez * 0.04, 0.028, (1, 1, 0.75), (0.94, 0.74, 0.28), 'gold', 10, 6)

    # Çapraz iki geniş kuzey kılıcı (kalkan üstünde güçlü 3D kabartma!)
    for sgn in (-1, 1):
        dirv = (ex * sgn * 0.84 + ey * 1.0).normalized()
        side = ez.cross(dirv).normalized()
        z_off = ez * (0.068 + (0.014 if sgn > 0 else 0.0))
        base = -dirv * 0.27 + z_off
        # Kabza + altın topuz
        mb.cyl(base - dirv * 0.09, base + dirv * 0.05, 0.026, 0.024, 10, (0.26, 0.14, 0.07), 'wood')
        mb.sphere(base - dirv * 0.11, 0.038, (1, 1, 1), (0.94, 0.72, 0.24), 'gold', 10, 6)
        # Balçak (guard)
        mb.obox(base + dirv * 0.07, dirv * 0.020, side * 0.125, ez * 0.024, (0.92, 0.70, 0.24), 'gold')
        # Parlak çelik namlu
        b0 = base + dirv * 0.09
        V = [
            b0 - side * 0.042, b0 + side * 0.042,
            b0 + dirv * 0.44 + side * 0.032, b0 + dirv * 0.56, b0 + dirv * 0.44 - side * 0.032,
        ]
        V2 = [p + ez * 0.012 for p in V] + [p - ez * 0.010 for p in V]
        Fc = [
            (0, 1, 2, 3, 4), (9, 8, 7, 6, 5),
            (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0),
        ]
        mb.add(V2, Fc, (0.86, 0.90, 0.95), 'metal', False)


def ui_btn_compass(mb):
    """Eskitilmiş pirinç ve koyu fiyort demiri Viking pusulası (web zoom butonlarının yerine)."""
    ex, ey, ez = _ui_axes()
    c_out = _circle_pts(0.50, 36)
    c_mid = _circle_pts(0.42, 36)
    c_in  = _circle_pts(0.37, 36)

    # Koyu fiyort obsidyen kadran tabanı
    mb.prism(_circle_pts(0.44, 36), (0, 0, 0), ex, ey, ez, -0.06, 0.005, (0.028, 0.056, 0.098), 'plain')
    # Dış koyu demir çember + eskitilmiş pirinç-altın bezel
    _ring_quads(mb, c_out, c_mid, -0.06, 0.048, (0.095, 0.14, 0.195), 'metal', ex, ey, ez)
    _ring_quads(mb, c_mid, c_in, 0.0, 0.060, (0.82, 0.58, 0.17), 'gold', ex, ey, ez)

    # 8 ana yön çentiği
    for k in range(8):
        ang = k * math.pi / 4.0
        dv = ex * math.cos(ang) + ey * math.sin(ang)
        sv = ez.cross(dv).normalized()
        major = (k % 2 == 0)
        mb.obox(dv * (0.31 if major else 0.33) + ez * 0.025,
                dv * (0.055 if major else 0.032), sv * (0.016 if major else 0.010), ez * 0.012,
                (0.92, 0.72, 0.28) if major else (0.58, 0.68, 0.78), 'gold' if major else 'metal')

    # İkincil çapraz gümüş yıldız kolları (NE/NW/SE/SW)
    for k in range(4):
        ang = k * math.pi / 2.0 + math.pi / 4.0
        dv = ex * math.cos(ang) + ey * math.sin(ang)
        sv = ez.cross(dv).normalized()
        V = [
            ez * 0.055, dv * 0.22 + ez * 0.028, sv * 0.048 + ez * 0.028, -sv * 0.048 + ez * 0.028
        ]
        mb.add(V, [(0, 2, 1), (0, 1, 3)], (0.64, 0.74, 0.84), 'metal', False)

    # Ana 4 yönlü 3D pusula gülü (Kuzey ucu parlak altın/kızıl vurgu, diğerleri parlatılmış çelik/altın)
    for k in range(4):
        ang = k * math.pi / 2.0
        dv = ex * math.cos(ang) + ey * math.sin(ang)
        sv = ez.cross(dv).normalized()
        is_north = (k == 1)  # +Y = kuzey (yukarı)
        L = 0.34 if is_north else 0.29
        w = 0.068 if is_north else 0.055
        c_hi = (0.98, 0.76, 0.26) if is_north else (0.86, 0.90, 0.96)
        c_lo = (0.48, 0.05, 0.03) if is_north else (0.44, 0.52, 0.62)
        mat_hi = 'gold' if is_north else 'metal'
        mat_lo = 'cloth' if is_north else 'metal'
        tip = dv * L + ez * 0.038
        mid_top = ez * 0.088
        left_p = sv * w + ez * 0.032
        right_p = -sv * w + ez * 0.032
        mb.add([mid_top, tip, left_p], [(0, 2, 1)], c_hi, mat_hi, False)
        mb.add([mid_top, tip, right_p], [(0, 1, 2)], c_lo, mat_lo, False)

    # Merkez altın perçin pimi
    mb.sphere(ez * 0.092, 0.052, (1, 1, 0.7), (0.96, 0.76, 0.30), 'gold', 14, 8)
    # Üstte küçük Viking asma halkası
    for k in range(4):
        ang = k * math.pi / 2.0
        mb.sphere(ex * (math.cos(ang) * 0.46) + ey * (math.sin(ang) * 0.46) + ez * 0.056, 0.028, (1, 1, 0.7), (0.92, 0.70, 0.24), 'gold', 10, 6)


def ui_btn_horn(mb):
    """Kuzey savaş borusu (Tümü / Tüm Orduyu Topla mührü)."""
    ex, ey, ez = _ui_axes()
    c_out = _circle_pts(0.48, 32)
    c_mid = _circle_pts(0.41, 32)
    c_in  = _circle_pts(0.36, 32)
    mb.prism(_circle_pts(0.43, 32), (0, 0, 0), ex, ey, ez, -0.055, 0.005, (0.032, 0.058, 0.098), 'plain')
    _ring_quads(mb, c_out, c_mid, -0.055, 0.044, (0.095, 0.14, 0.195), 'metal', ex, ey, ez)
    _ring_quads(mb, c_mid, c_in, 0.0, 0.056, (0.82, 0.58, 0.17), 'gold', ex, ey, ez)

    # Kıvrımlı Viking savaş borusu (fildişi-kemik gövde + 3 altın kelepçe bilezik)
    segs = 14
    pts = []
    rads = []
    for i in range(segs + 1):
        t = i / segs
        ang = -0.35 + t * 2.15
        rad_arc = 0.21
        x = -0.06 + math.cos(ang) * rad_arc * 1.15
        y = -0.02 + math.sin(ang) * rad_arc * 0.95 - 0.04 * (1 - t)
        pts.append(ex * x + ey * y + ez * (0.058 + 0.02 * math.sin(t * math.pi)))
        rads.append(0.024 + 0.088 * (t ** 1.45))
    for i in range(segs):
        is_band = i in (1, 6, 12, 13)
        col = (0.94, 0.74, 0.28) if is_band else (0.86, 0.80, 0.66)
        mat = 'gold' if is_band else 'plain'
        r0 = rads[i] * (1.14 if is_band else 1.0)
        r1 = rads[i + 1] * (1.14 if is_band else 1.0)
        mb.cyl(pts[i], pts[i + 1], r0, r1, 14, col, mat)
    # Ağızlık + çan içi koyu boşluk
    mb.sphere(pts[-1] + ez * 0.01, rads[-1] * 0.72, (1, 1, 0.4), (0.12, 0.08, 0.05), 'plain', 12, 6)


def ui_btn_close(mb):
    """Dövme koyu fiyort demiri çarpı mührü (seçimi bırak)."""
    ex, ey, ez = _ui_axes()
    c_out = _circle_pts(0.46, 28)
    c_mid = _circle_pts(0.38, 28)
    c_in  = _circle_pts(0.34, 28)
    mb.prism(_circle_pts(0.40, 28), (0, 0, 0), ex, ey, ez, -0.055, 0.005, (0.030, 0.052, 0.088), 'plain')
    _ring_quads(mb, c_out, c_mid, -0.055, 0.044, (0.095, 0.14, 0.195), 'metal', ex, ey, ez)
    _ring_quads(mb, c_mid, c_in, 0.0, 0.054, (0.50, 0.58, 0.68), 'metal', ex, ey, ez)
    # Dövme çelik + altın kenarlı çarpı işareti
    for sgn in (-1, 1):
        dv = (ex * sgn + ey).normalized()
        sv = ez.cross(dv).normalized()
        mb.obox(ez * 0.052, dv * 0.20, sv * 0.044, ez * 0.022, (0.88, 0.90, 0.94), 'metal')
    mb.sphere(ez * 0.068, 0.042, (1, 1, 0.7), (0.90, 0.68, 0.24), 'gold', 12, 6)


def ui_hud_bar(mb):
    """
    Tek parça, mobil Northgard tarzı 3 bölmeli 3D dövme fiyort demiri + eskitilmiş altın üst kaynak çubuğu!
    3 ayrı küçük CSS kutusu yerine tek yekpare oyma şerit:
      - Ortada geniş ana kasa, iki uçta kuzey ok ucu pahı, bölmeler arası altın dikey ayırıcılar + perçinler.
    """
    ex, ey, ez = _ui_axes()
    # Geniş yekpare 3 bölmeli gövde (oran ~ 6.4 : 1)
    rx, ry = 2.55, 0.37
    outer = _oct_pts(rx, ry, 0.11)
    mid   = _oct_pts(rx - 0.075, ry - 0.062, 0.10)
    inner = _oct_pts(rx - 0.115, ry - 0.095, 0.09)

    # Derin fiyort obsidyen-lacivert iç zemin
    mb.prism(_oct_pts(rx - 0.05, ry - 0.04, 0.10), (0, 0, 0), ex, ey, ez, -0.06, 0.005, (0.020, 0.038, 0.068), 'plain')
    # Dış kalın dövme koyu fiyort demiri kasa
    _ring_quads(mb, outer, mid, -0.06, 0.048, (0.088, 0.132, 0.188), 'metal', ex, ey, ez)
    # İç eskitilmiş altın ince çerçeve
    _ring_quads(mb, mid, inner, 0.0, 0.058, (0.84, 0.60, 0.18), 'gold', ex, ey, ez)

    # 3 kaynak bölmesini ayıran 2 adet dövme demir + altın dikey sütun
    for dx in (-0.82, 0.82):
        mb.obox(ex * dx + ez * 0.036, ex * 0.026, ey * (ry - 0.08), ez * 0.022, (0.14, 0.20, 0.27), 'metal')
        mb.obox(ex * dx + ez * 0.052, ex * 0.012, ey * (ry - 0.09), ez * 0.014, (0.88, 0.65, 0.20), 'gold')
        for sy in (-1, 1):
            mb.sphere(ex * dx + ey * (sy * (ry - 0.055)) + ez * 0.064, 0.028, (1, 1, 0.72), (0.94, 0.72, 0.26), 'gold', 10, 6)

    # Sağ-sol kuzey kalkan uç tokaları + üst-alt merkez süslemeleri
    for sx in (-1, 1):
        mb.obox(ex * (sx * (rx - 0.03)) + ez * 0.048, ex * 0.055, ey * 0.14, ez * 0.024, (0.86, 0.62, 0.18), 'gold')
        mb.sphere(ex * (sx * (rx - 0.11)) + ez * 0.064, 0.032, (1, 1, 0.72), (0.95, 0.74, 0.28), 'gold', 12, 8)
    for sy in (-1, 1):
        mb.obox(ey * (sy * (ry - 0.035)) + ez * 0.052, ex * 0.28, ey * 0.026, ez * 0.018, (0.86, 0.62, 0.18), 'gold')


def ui_frame_card(mb):
    """
    Üst düzey 3D Northgard koleksiyon oyun kartı plakası:
      - Üstte kuzey kemer tacı + altın köşebentler
      - Koyu fiyort kadifemsi derin iç panel (üstündeki 3D bina render'ını güçlü kontrastla öne çıkarır)
      - Altta kazınmış dövme demir + altın isim şeridi plakası (yazı doğrudan 3D metal levhaya oturur!)
    """
    ex, ey, ez = _ui_axes()
    rx, ry = 0.48, 0.62
    # Üstte hafif kalkan/taç kemerli sekizgen dış hat
    outer = [
        (-rx + 0.09, ry), (0.0, ry + 0.055), (rx - 0.09, ry),
        (rx, ry - 0.09), (rx, -ry + 0.09),
        (rx - 0.09, -ry), (-rx + 0.09, -ry),
        (-rx, -ry + 0.09), (-rx, ry - 0.09),
    ]
    mid   = [(x * 0.875, y * 0.895) for x, y in outer]
    inner = [(x * 0.805, y * 0.835) for x, y in outer]

    # Derin koyu fiyort obsidyen iç panel (yüksek kontrast!)
    mb.prism([(x * 0.90, y * 0.91) for x, y in outer], (0, 0, 0), ex, ey, ez, -0.065, 0.002, (0.018, 0.034, 0.062), 'plain')
    # Dış kalın dövme koyu demir çerçeve
    _ring_quads(mb, outer, mid, -0.065, 0.048, (0.088, 0.132, 0.188), 'metal', ex, ey, ez)
    # Eskitilmiş altın iç çerçeve
    _ring_quads(mb, mid, inner, 0.0, 0.060, (0.86, 0.62, 0.18), 'gold', ex, ey, ez)

    # Üst taç süslemesi (altın kuzey mührü)
    mb.obox(ey * (ry + 0.012) + ez * 0.056, ex * 0.15, ey * 0.036, ez * 0.022, (0.88, 0.65, 0.20), 'gold')
    mb.sphere(ey * (ry + 0.020) + ez * 0.072, 0.036, (1, 1, 0.72), (0.98, 0.78, 0.30), 'gold', 12, 8)

    # Alt kısımda 3D oyma metal isim plakası (yazı buraya oturur — HTML hissi SIFIR!)
    np_y = -ry + 0.155
    np_out = _oct_pts(rx - 0.045, 0.115, 0.22)
    np_in  = _oct_pts(rx - 0.085, 0.082, 0.20)
    mb.prism([(x, y + np_y) for x, y in np_out], (0, 0, 0), ex, ey, ez, 0.005, 0.046, (0.065, 0.102, 0.150), 'metal')
    mb.prism([(x, y + np_y) for x, y in np_in],  (0, 0, 0), ex, ey, ez, 0.038, 0.056, (0.016, 0.030, 0.054), 'plain')
    # İsim plakası üst-alt altın şeritleri + iki uç perçini
    for sy in (-1, 1):
        mb.obox(ey * (np_y + sy * 0.102) + ez * 0.058, ex * (rx - 0.095), ey * 0.014, ez * 0.014, (0.88, 0.64, 0.20), 'gold')
    for sx in (-1, 1):
        mb.sphere(ex * (sx * (rx - 0.082)) + ey * np_y + ez * 0.065, 0.026, (1, 1, 0.72), (0.95, 0.74, 0.26), 'gold', 10, 6)

    # 4 köşe altın köşebent perçini
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.sphere(ex * (sx * (rx - 0.095)) + ey * (sy * (ry - 0.095)) + ez * 0.065, 0.032, (1, 1, 0.72), (0.94, 0.72, 0.26), 'gold', 10, 6)


def ui_cost_seal(mb):
    """Kartların sol üst köşesi için gerçek 3D oyma eskitilmiş altın kasnaklı obsidyen bedel mührü."""
    ex, ey, ez = _ui_axes()
    c_out = _circle_pts(0.48, 32)
    c_mid = _circle_pts(0.36, 32)
    mb.prism(_circle_pts(0.50, 32), (0, 0, 0), ex, ey, ez, -0.06, -0.005, (0.08, 0.12, 0.18), 'metal')
    _ring_quads(mb, c_out, c_mid, -0.01, 0.062, (0.94, 0.72, 0.24), 'gold', ex, ey, ez)
    mb.prism(_circle_pts(0.38, 32), (0, 0, 0), ex, ey, ez, -0.04, 0.025, (0.024, 0.046, 0.082), 'plain')
    for k in range(4):
        ang = k * math.pi / 2.0 + math.pi / 4.0
        mb.sphere(ex * (math.cos(ang) * 0.42) + ey * (math.sin(ang) * 0.42) + ez * 0.066, 0.030, (1, 1, 0.72), (1.0, 0.84, 0.38), 'gold', 10, 6)


def ui_war_banner(team):
    """Haritada taburların üstünde dalgalanan 3D kuzey savaş sancağı (mızrak sırığı + takım flaması)."""
    def fn(mb):
        ex, ey, ez = _ui_axes()
        # Koyu demir sırık + altın mızrak ucu + yatay çapraz çubuk
        mb.cyl(ey * (-0.54) + ez * 0.02, ey * 0.46 + ez * 0.02, 0.024, 0.020, 12, (0.20, 0.25, 0.32), 'metal')
        mb.cyl(ey * 0.45 + ez * 0.02, ey * 0.59 + ez * 0.02, 0.034, 0.004, 12, (0.94, 0.74, 0.28), 'gold')
        mb.sphere(ey * 0.44 + ez * 0.02, 0.042, (1, 1, 1), (0.92, 0.70, 0.24), 'gold', 12, 8)
        # Yatay sancak çubuğu + uç topuzları
        mb.cyl(ex * (-0.34) + ey * 0.36 + ez * 0.03, ex * 0.34 + ey * 0.36 + ez * 0.03, 0.022, 0.022, 10, (0.88, 0.66, 0.24), 'gold')
        for sx in (-1, 1):
            mb.sphere(ex * (sx * 0.36) + ey * 0.36 + ez * 0.03, 0.036, (1, 1, 1), (0.94, 0.74, 0.28), 'gold', 10, 6)

        # Kırlangıç kuyruklu (swallowtail) takım flaması + altın kenar şeridi
        pts = [(-0.29, 0.35), (0.29, 0.35), (0.29, -0.34), (0.0, -0.18), (-0.29, -0.34)]
        in_pts = [(-0.23, 0.31), (0.23, 0.31), (0.23, -0.25), (0.0, -0.11), (-0.23, -0.25)]
        mb.prism(pts, (0, 0, 0), ex, ey, ez, -0.015, 0.022, (0.88, 0.66, 0.24), 'gold')
        mb.prism(in_pts, (0, 0, 0), ex, ey, ez, 0.014, 0.034, TEAM[team]['cloth'], 'cloth')
        # Merkezde koyu obsidyen + altın küçük rozet yuvası (sayı bunun üstünde netçe okunur)
        mb.prism(_circle_pts(0.18, 24), (0, 0, 0), ex, ey, ez, 0.025, 0.044, (0.84, 0.60, 0.18), 'gold')
        mb.prism(_circle_pts(0.145, 24), (0, 0, 0), ex, ey, ez, 0.035, 0.052, (0.026, 0.048, 0.084), 'plain')
    return fn


UI_ITEMS = {
    'frame_medal':        (ui_frame_medal(False), 240),
    'frame_medal_active': (ui_frame_medal(True),  240),
    'btn_attack':         (ui_btn_attack,         256),
    'btn_horn':           (ui_btn_horn,           200),
    'btn_close':          (ui_btn_close,          192),
    'hud_bar':            (ui_hud_bar,            720),
    'frame_card':         (ui_frame_card,         320),
    'cost_seal':          (ui_cost_seal,          128),
    'banner_red':         (ui_war_banner('red'),  180),
    'banner_blue':        (ui_war_banner('blue'), 180),
}


def render_ui(man):
    os.makedirs(UI_DIR, exist_ok=True)
    man['ui'] = {}
    restore = icon_lights()
    for name, (fn, fit_px) in UI_ITEMS.items():
        coll = new_coll('ui_' + name)
        mb = MB()
        fn(mb)
        mb.build('u_' + name, coll, bevel=0.008)
        png = os.path.join(UI_DIR, name + '.png')
        meta = render_view(png, [coll], (0, 0, 0), shadow=False, pad=6, fit=fit_px)
        webp = to_webp(png)
        os.remove(png)
        man['ui'][name] = {'file': rel(webp), 'w': meta['w'], 'h': meta['h']}
        print('UI', name, meta['w'], 'x', meta['h'], rel(webp))
        drop_coll(coll)
    restore()
