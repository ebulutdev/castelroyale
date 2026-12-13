# Kule İttifakı — KART PORTRELERİ (build_assets.py tarafından aynı ad alanında exec edilir)
# Arayüzdeki yapı kartları için her yapının ayrı, yüksek çözünürlüklü "stüdyo" render'ı:
#  - sahne güneşi yerine ikon stüdyo ışıkları (sıcak ana, serin dolgu, arkadan kontur) + AgX kontrast,
#  - zemin gölgesi yok (kart zemini CSS ile gelir), kenara sıfır boşlukla sıkı kırpılmış,
#  - en uzun kenar CARD_FIT px (kart ~110 css px; 3x ekranlarda keskin), WebP (küçük dosya, alfa korunur).
# Oyundaki sprite'lardan ayrıdır: oyun görünümü değişmez, kartlar kendi görsellerini kullanır.
CARD_FIT = 360
CARD_PAD = 4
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
    """Kart ışığı: oyundaki güneş ve ton eşlemesi (Khronos PBR Neutral: renkler oyunla birebir) + arkadan sıcak
    kontur ışığı (siluet kartın koyu zemininden ayrılır) + hafif pozlama artışı (küçük boyutta canlı okunur)."""
    vs = sc.view_settings
    bg = sc.world.node_tree.nodes['Background'].inputs[1]
    saved = (vs.exposure, bg.default_value)
    vs.exposure = 0.25
    bg.default_value = saved[1] * 0.5   # ortam kısılır: biçimi güneş belirler, gölgeli yüzler koyulaşır
    rim = add_sun('Card_rim', U * 0.9 + D * -0.8, 2.4, 8, (1.0, 0.86, 0.66), False)

    def restore():
        vs.exposure, bg.default_value = saved
        L = rim.data
        bpy.data.objects.remove(rim, do_unlink=True)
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
