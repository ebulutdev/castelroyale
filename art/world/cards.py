# Kule İttifakı — KART PORTRELERİ (build_assets.py tarafından aynı ad alanında exec edilir)
# Arayüzdeki yapı kartları için her yapının ayrı, yüksek çözünürlüklü "stüdyo" render'ı:
#  - sahne güneşi yerine ikon stüdyo ışıkları (sıcak ana, serin dolgu, arkadan kontur) + AgX kontrast,
#  - zemin gölgesi yok (kart zemini CSS ile gelir), kenara sıfır boşlukla sıkı kırpılmış,
#  - en uzun kenar CARD_FIT px (kart ~110 css px; 3x ekranlarda keskin), WebP (küçük dosya, alfa korunur).
# Oyundaki sprite'lardan ayrıdır: oyun görünümü değişmez, kartlar kendi görsellerini kullanır.
CARD_FIT = 460
CARD_PAD = 6
CARD_DIR = os.path.join(OUT, 'cards')

def card_wall(builder_post, builder_arm, bevel):
    """3 hücrelik düz duvar parçası (tek dikme kartta zayıf görünür): her hücrede dikme + komşuya kollar."""
    def build(coll, tag):
        for i in range(3):
            parts = [('post', lambda mb, i=i: builder_post(mb, random.Random(5 + i)))]
            if i < 2:
                parts.append(('px', lambda mb, i=i: builder_arm(mb, ARMS['px'], random.Random(30 + i))))
            if i > 0:
                parts.append(('nx', lambda mb, i=i: builder_arm(mb, ARMS['nx'], random.Random(40 + i))))
            for key, fn in parts:
                mb = MB()
                fn(mb)
                ob = mb.build(f'{tag}_{i}_{key}', coll, bevel=bevel)
                ob.location = (float(i), 0.0, 0.0)
    return build

def card_mb(fn, bevel):
    def build(coll, tag):
        mb = MB()
        fn(mb)
        mb.build(tag, coll, bevel=bevel)
    return build

def card_list():
    """(anahtar, kurucu) listesi: kamplar ve kuleler takım başına, duvarlar takımsız."""
    out = []
    for kind, builder in CAMPS:
        for team in ('red', 'blue'):
            out.append((f'camp_{kind}_{team}', card_mb(lambda mb, b=builder, t=team: b(mb, t, random.Random(17)), 0.006)))
    out.append(('wall_wood', card_wall(wood_post, wood_arm, 0.0)))
    out.append(('wall_stone', card_wall(stone_post, stone_arm, 0.01)))
    for kind, builder in BARRIER_TOWERS:
        for team in ('red', 'blue'):
            out.append((f'tower_{kind}_{team}', card_mb(lambda mb, b=builder, t=team: b(mb, t, random.Random(9)), 0.006)))
    return out

def card_lights():
    """
    Üst düzey 3D stüdyo kahraman kart ışığı (AgX Medium High Contrast):
      - Zengin, doygun çatı/ahşap/metal renkleri (soluk/pastel değil!)
      - Sol-üstten sıcak altın-güneş ana ışığı (3D gölge derinliği)
      - Sağ-alttan serin kuzey fiyort dolgu ışığı
      - Arkadan keskin sıcak altın-krem kontur ışığı (koyu fiyort kart zemininden jilet gibi ayrılır!).
    """
    sun = bpy.data.objects['Sun']
    srim = bpy.data.objects.get('SceneRim')
    hidden = sun.hide_render
    hidden_rim = srim.hide_render if srim else None
    sun.hide_render = True
    if srim:
        srim.hide_render = True
    vs = sc.view_settings
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved = (vs.exposure, vs.view_transform, vs.look, bg.default_value)
    vs.exposure = 0.08
    bg.default_value = 0.26
    try:
        vs.view_transform = 'AgX'
        vs.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    lights = [
        add_sun('Card_key',  RB * -0.58 + U * 0.82 + D * 0.95, 4.4, 9,  (1.00, 0.93, 0.82), True),
        add_sun('Card_fill', RB *  0.90 + U * -0.25 + D * 0.75, 1.05, 32, (0.72, 0.86, 1.00), False),
        add_sun('Card_rim',  RB *  0.22 + U * 0.92 + D * -0.82, 3.0, 8,  (1.00, 0.88, 0.64), False),
    ]

    def restore():
        sun.hide_render = hidden
        if srim:
            srim.hide_render = hidden_rim
        vs.exposure, vs.view_transform, vs.look, bg.default_value = saved
        for o in lights:
            L = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.lights.remove(L)
    return restore

def render_cards(man):
    global ground_pad
    os.makedirs(CARD_DIR, exist_ok=True)
    man['cards'] = {}
    restore = card_lights()
    # kamp zemin diski kartta gri bir leke olur ve yapıyı küçültür: kart render'ında çizilmez (oyun sprite'ı aynen kalır)
    pad_fn, ground_pad = ground_pad, (lambda *a, **k: None)
    only = [a.split('=', 1)[1].split(',') for a in ARGS if a.startswith('--only=')]
    only = only[0] if only else None
    for key, build in card_list():
        if only and not any(o in key for o in only):
            continue
        coll = new_coll('card_' + key)
        build(coll, 'k_' + key)
        png = os.path.join(CARD_DIR, key + '.png')
        info = render_view(png, [coll], (0, 0, 0), shadow=False, pad=CARD_PAD, fit=CARD_FIT)
        webp = to_webp(png)
        if "--keep-png" not in ARGS:
            os.remove(png)
        man['cards'][key] = {'file': rel(webp), 'w': info['w'], 'h': info['h']}
        drop_coll(coll)
        print('CARD', key, info['w'], 'x', info['h'])
    ground_pad = pad_fn
    restore()
