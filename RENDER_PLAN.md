# Kule İttifakı: Tam Render ve Animasyon Planı

> **Durum (2026-12-13):** Faz A (tek geçiş gölge + toplu render, profiller, GPU ayarları, WORLD_MATS yıpranma, ölü kod temizliği, art/world/ bölünmesi), Faz C (kule 3 hasar durumu + istemci, ikon stüdyo ışığı), Faz B (5 yön/8 yön, at 4 bacak IK 0 mm, pelerin/kuyruk ikincil hareket, 10 karelik atlı saldırı), Faz D/F (nehir shader, etkileşimli çimen öbekleri, hit-stop, WebP atlas) uygulandı. Kalan: sınıf silüet oranları, kamp hasar durumları, Faz E VFX flipbook, mızrakçı/büyücü birlikleri.


Bu belge oyundaki tüm görselleri (birlikler, binalar, kuleler, zemin, çimen, su, geçiş efektleri) Blender'da RTX 5070 Ti ile yeniden, daha gerçekçi üretmenin planı ve **değiştirip geliştirebileceğin kod noktalarının** rehberidir. Kod blokları dosyalardan otomatik alınmıştır; satır bağlantısına tıklayınca ilgili yer açılır.

---

## 0. Bugünkü durum (ölçülmüş)

| Kalem | Durum |
|---|---|
| Birlikler | 10 birlik × 2 yön (ön/arka, yan yönler aynalama) · ters kinematik yürüyüş, ayak kayması 0–0.5 mm · AO kirlenme + kenar aşınması malzemeleri · yay kirişi ve ok · ölümde silah düşmesi · tam render ≈ 20–25 dk |
| Gölge | Her kare + gölgesiz maske → gölge ayrıştırılıp yumuşatılıyor, soğuk tonlu, en fazla %42 opak |
| Binalar / kuleler / kamplar | Tek kare sabit sprite; eski malzemeler (aşınma yok); hasar durumu yok; bayrak/duman animasyonu istemcide basit |
| Zemin + nehir | Tek büyük JPEG (Blender'da çimen geometrisiyle render); oyunda hareketsiz |
| İkonlar | Düz izometrik açı, ana sahne ışığı |
| Kod | Birlik kodu `art/units/` altında modüler; `build_assets.py` 2.776 satır, içinde artık kullanılmayan eski birlik kodu var |

---

## 1. Yol haritası (fazlar)

Her faz kendi başına bitip oyunda görülebilir; sıralama etkiye göre.

### Faz A · Ortak altyapı (önce bu: sonraki her şeyi hızlandırır)
1. **Render profilleri:** her varlık türü için tek yerden ayar (`RENDER_PROFILES`: örnek sayısı, adaptif eşik, gürültü giderici, ışık seken sayısı, süper örnekleme `k`). `--quality=draft|final` bayrağı.
2. **GPU ayarları:** `persistent_data` (kareler arası sahne verisini GPU'da tutar → birlik render'ı ~%20–30 hızlanır), adaptif örnekleme her yerde, ışık yolu sınırları (diffuse 3, glossy 3, transparan 4), OptiX gürültü giderici + albedo/normal rehberi.
3. **Malzeme kütüphanesi:** `UNIT_MATS` yaklaşımını tüm varlıklara yay (`WORLD_MATS`: taş, kiremit, ahşap, sıva, çimen); `MAT_REMAP` bağlamı her render türünde açılır. Taş derzlerinde AO kiri, kiremit kenarında aşınma, ahşapta damar.
4. **Ölü kod temizliği:** `build_assets.py` içindeki eski `build_soldier`, `build_goblin`, `pose`, `render_unit`, `build_person`, `build_knight`, `pose_knight`, `pose_atk`, `render_troops` (≈ 450 satır) silinir.
5. **Dosya bölme:** `build_assets.py` → `art/world/` (`scene.py`, `materials.py`, `meshkit.py` (MB), `ground.py`, `props.py`, `towers.py`, `camps.py`, `icons.py`), birliklerdeki gibi yükleyiciyle.

### Faz B · Birlikler (devam)
1. **Atlı saldırısı:** piyadedeki gibi gerilme → vuruş → takip/aşma; atın ön ayak vuruşu vuruş karesine senkron.
2. **At yürüyüşü ters kinematikle:** toynaklar basışta yerde sabit (şu an açı tabanlı; hafif kayıyor).
3. **İkincil hareket:** pelerin, cüppe eteği, sorguç ve at yelesi için gecikmeli salınım kancası (`P.vars['sway']`).
4. **Sınıf silüetleri:** `body` cfg anahtarı (omuz genişliği, uzuv kalınlığı, duruş eğimi): piyade geniş/kare, okçu ince/öne eğik, şövalye iri.
5. **(Karar) 4 yön render:** ön, arka + iki yan çapraz → aynalamayla 8 yön. Gerçekçilik belirgin artar; atlas belleği ×2 (mobilde ~32 MB PNG). Bkz. bölüm 3.

### Faz C · Kuleler, bariyerler, kamplar
1. Yeni malzemelerle yeniden render (taş aşınması, yosun/kir maskesi, kiremit varyasyonu).
2. **Hasar durumları:** `intact / damaged / ruined` → manifest `towers[...].states`; istemci canın %66/%33 eşiğinde değiştirir. Hasarlıda çatlak taş, kırık kiremit, kararmış duvar; yıkıkta enkaz.
3. **Animasyonlu parçalar** ayrı küçük atlaslar halinde: bayrak dalgalanması (12 kare döngü), baca dumanı, kamp ateşi, mancınık atışı (8 kare), okçu kulesi nöbetçisi.

### Faz D · Zemin, çimen, su, geçişler
1. **Zemin:** yükseklik ve renk varyasyonu, patika kenarlarında toprak geçişi (maske tabanlı karışım), çakıl ve çiçek serpme; AO ile çimen dibinde koyulaşma.
2. **Çimen hareketi:** zemin resmi sabit kalır; üstüne Blender'da render edilmiş **rüzgârda salınan çimen öbeği atlasları** (8–12 kare döngü, 3–4 çeşit) serpilir, istemcide farklı fazlarda oynar. Alternatif: Phaser WebGL shader ile yer değiştirme (daha ucuz, daha az gerçekçi).
3. **Nehir:** su ayrı katman: Blender'da 16 karelik döngüsel su atlası (normal haritası + kıyı köpüğü) ya da Phaser shader ile akış. Köprü altında köpük.
4. **Geçişler:** hazırlık → savaş geçişinde kamera kayması + bulut/sis perdesi (Blender'da render edilmiş yarı saydam sis atlası), raunt sonunda toz bulutu.

### Faz E · Efekt atlasları (Blender flipbook)
Toz, duman, ateş, patlama, kılıç izi yayı, kan sıçraması, ok yağmuru izi: Cycles hacim (volume) ve parçacıkla 12–24 karelik flipbook'lar. İstemcideki elle çizilen efektlerin yerini alır.

### Faz F · İstemci entegrasyonu
Vuruş anında 40 ms hit-stop + mikro sarsıntı, takım renginde seçim halkası, yeni atlasların bellek bütçesi (WebP / KTX2 sıkıştırma), hasar durumu ve animasyonlu parçaların oynatılması.

### Tahmini süre (RTX 5070 Ti, final kalite)

| İş | Render süresi |
|---|---|
| Birlikler, 2 yön (bugünkü) | ≈ 20–25 dk |
| Birlikler, 4 yön | ≈ 45 dk (persistent data ile ≈ 35 dk) |
| Kuleler 10 + bariyer + kamp, 3 hasar durumu | ≈ 10 dk |
| Animasyonlu parçalar (bayrak, duman, ateş, mancınık) | ≈ 10 dk |
| Zemin + arena + su döngüsü | ≈ 10 dk |
| Çimen öbekleri + efekt flipbook'ları | ≈ 15 dk |

---

## 2. Değiştirilebilir kod noktaları

### 2.1 Sahne ışığı ve gökyüzü (tüm varlıklar)
Güneş yönü, rengi, şiddeti ve gökyüzü ışığı. Gölge yönünü `SUN` vektörü belirler (dosyanın başında).
[art/build_assets.py:111](art/build_assets.py:111)
```python
    world = bpy.data.worlds.new('W') if not bpy.data.worlds else bpy.data.worlds[0]
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.55, 0.70, 0.95, 1)
    bg.inputs[1].default_value = 0.85

    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy = 4.2
    sun.angle = math.radians(5)
    sun.color = (1.0, 0.95, 0.86)
    so = bpy.data.objects.new('Sun', sun)
    so.rotation_euler = SUNB.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(so)
```

### 2.2 Render kalitesi ve GPU
Örnek sayısı ve gürültü giderici. Faz A'da bunlar `RENDER_PROFILES` sözlüğüne taşınacak.
[art/build_assets.py:94](art/build_assets.py:94)
```python
    sc.cycles.samples = 24 if FAST else 160
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPTIX' if dev == 'OPTIX' else 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.cycles.max_bounces = 6
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    for vt in ('Khronos PBR Neutral', 'AgX', 'Filmic'):
        try:
            sc.view_settings.view_transform = vt
            break
        except Exception:
            pass
```

### 2.3 Birlik ışığı
`key` gölge düşüren güneş, `fill` gölgesiz dolgu (gölgeyi açar), `rim` arkadan kontur, `samples` birlik başına örnek.
[art/units/render.py:7](art/units/render.py:7)
```python
UNIT_LIGHT = {
    'key': 2.9, 'key_angle': 14,      # gölge düşüren güneş (açı büyüdükçe gölge kenarı yumuşar)
    'fill': 1.6, 'fill_cam': 0.8,     # gölgesiz dolgu: güneş yönü ile kamera yönü arası
    'rim': 2.4,                       # gölgesiz serin kontur (arkadan): zeminden ayrışır
    'samples': 80,
}
```

### 2.4 Gölge görünümü
`cap` en koyu gölge opaklığı, `gain` yoğunluk, `tint` gölge rengi (gökyüzü yansıması), `floor` atılan soluk halo eşiği.
[art/units/render.py:55](art/units/render.py:55)
```python
SHADOW = {'floor': 0.07, 'gain': 1.25, 'cap': 0.42, 'tint': (0.05, 0.07, 0.13), 'mask_samples': 4}
```

### 2.5 Birlik malzemeleri
Her satır: `mat_base` argümanları, girinti kirlenmesi (0–1), kenar aşınması (0–1), ek Principled ayarları. Yeni malzeme = yeni satır.
[art/units/gear.py:15](art/units/gear.py:15)
```python
UNIT_MATS = {
    #  ad:      mat_base argümanları                                                     cavity edge  ekstra
    'plain':   (dict(rough=0.6, namt=0.05, bump=0),                                      0.35, 0.10, {}),
    'cloth':   (dict(rough=0.85, nscale=90, namt=0.08, bump=0.18),                       0.45, 0.06, {'Sheen Weight': 0.65, 'Sheen Roughness': 0.4}),
    'skin':    (dict(rough=0.48, nscale=24, namt=0.05, bump=0.04),                       0.3, 0.0, {'Subsurface Weight': 0.18, 'Subsurface Scale': 0.02}),
    'gold':    (dict(rough=0.24, metal=1.0, nscale=140, namt=0.04, bump=0.12),           0.5, 0.35, {'Coat Weight': 0.2, 'Coat Roughness': 0.08}),
    'metal':   (dict(rough=0.3, metal=1.0, nscale=140, namt=0.06, bump=0.15),            0.5, 0.35, {'Coat Weight': 0.15}),
    'steel':   (dict(rough=0.22, metal=1.0, nscale=160, namt=0.05, bump=0.18),           0.5, 0.45, {'Coat Weight': 0.25, 'Coat Roughness': 0.06}),
    'mail':    (dict(rough=0.5, metal=1.0, nscale=320, namt=0.45, bump=1.2),             0.65, 0.2, {}),
    'leather': (dict(rough=0.55, nscale=28, namt=0.18, bump=0.35),                       0.5, 0.3, {'Coat Weight': 0.08}),
    'wood':    (dict(rough=0.75, nscale=1.2, namt=0.32, bump=0.35, stretch=(14, 14, 1.2)), 0.45, 0.25, {}),
    'woodh':   (dict(rough=0.75, nscale=1.2, namt=0.32, bump=0.35, stretch=(1.2, 14, 14)), 0.45, 0.25, {}),
    'tile':    (dict(rough=0.6, nscale=12, namt=0.16, bump=0.3),                         0.4, 0.2, {}),
    'coat':    (dict(rough=0.48, nscale=60, namt=0.07, bump=0.06, sheen=0.3),             0.35, 0.0, {'Sheen Roughness': 0.35}),
    'hair':    (dict(rough=0.5, nscale=2.2, namt=0.35, bump=0.5, stretch=(16, 16, 1.0), sheen=0.4), 0.5, 0.0, {}),
    'hoof':    (dict(rough=0.35, nscale=40, namt=0.1, bump=0.15),                        0.3, 0.2, {}),
}
```

### 2.6 Yürüyüş ve koşu mekaniği
`S` adım uzunluğu (m), `duty` ayağın yerde kalma oranı, `lift` salınımda ayak yüksekliği, `strike`/`push` topuk vuruşu ve parmak itişi açısı, `n`/`fps` kare sayısı ve hızı. Oyundaki adım hızı buradan otomatik hesaplanır (`gait_speed`).
[art/units/motion_human.py:77](art/units/motion_human.py:77)
```python
HEEL, TOE = 0.055, 0.11
WALK = {'S': 0.44, 'duty': 0.6, 'lift': 0.06, 'strike': 0.25, 'push': -0.65, 'load': 0.1, 'roll': 0.15, 'n': 16, 'fps': 34}
RUN = {'S': 0.34, 'duty': 0.36, 'lift': 0.16, 'strike': 0.08, 'push': -0.9, 'load': 0.06, 'roll': 0.12, 'n': 12, 'fps': 30}
```

### 2.7 Kılıç saldırısı kareleri
Her liste 10 kare boyunca bir eklemin açısı; 5. kare vuruş. Daha sert vuruş için `spz`/`pez` (gövde ve kalça burulması) genliğini artır.
[art/units/motion_human.py:186](art/units/motion_human.py:186)
```python
    # 10 kare: hazır → gerilme (gövde geri burulur, ağırlık arkada) → tepe → hızlı iniş → VURUŞ(5) → takip (aşma)
    #          → geri sekme → toparlanma. Kalça vuruşu önden başlatır, ön ayak adım atar.
    shR = [0.5, 1.2, 2.3, 2.8, 2.2, 0.75, 0.25, 0.42, 0.5, 0.5]
    elR = [0.5, 0.8, 1.2, 1.35, 0.7, 0.05, 0.1, 0.3, 0.45, 0.5]
    wrR = [-0.9, -0.6, -0.2, 0.05, -0.5, -1.4, -1.65, -1.3, -1.0, -0.9]
    spx = [0.0, 0.04, 0.12, 0.16, -0.05, -0.28, -0.34, -0.22, -0.08, 0.0]
    spz = [0.0, -0.2, -0.42, -0.48, -0.1, 0.32, 0.4, 0.26, 0.08, 0.0]
    pez = [0.0, -0.08, -0.16, -0.18, 0.0, 0.16, 0.2, 0.12, 0.04, 0.0]
    py = [0.0, -0.01, -0.03, -0.035, 0.0, 0.05, 0.06, 0.045, 0.02, 0.0]
    dip = [0.015, 0.02, 0.03, 0.035, 0.03, 0.055, 0.06, 0.045, 0.025, 0.015]
    fly = [0.06, 0.06, 0.04, 0.04, 0.12, 0.2, 0.2, 0.2, 0.14, 0.06]
    flz = [0.0, 0.0, 0.0, 0.02, 0.05, 0.0, 0.0, 0.0, 0.02, 0.0]
    shL = [0.55, 0.65, 0.75, 0.75, 0.6, 0.42, 0.4, 0.45, 0.52, 0.55]
```

### 2.8 Animasyon tablosu
`(fonksiyon, kare sayısı, döngü, fps, vuruş karesi)`. Yeni animasyon eklemek için buraya satır ekle; istemci manifestten okur.
[art/units/roster.py:58](art/units/roster.py:58)
```python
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
```
[art/units/roster.py:81](art/units/roster.py:81)
```python
KNIGHT_ANIMS = {
    'idle': (k_idle, 8, True, 6, None),
    'graze': (k_graze, 12, True, 7, None),
    'walk': (k_walk, 12, True, 12, None),
    'run': (k_run, 10, True, 16, None),
    'attack': (k_attack, 8, True, 10, 4),
    'hurt': (k_hurt, 4, False, 16, None),
    'death': (k_death, 14, False, 12, None),
    'stun': (k_stun, 8, True, 8, None),
    'skill': (k_charge, 10, False, 13, 7),
}
```

### 2.9 Birlik listesi ve ölçek
`(kurucu, animasyonlar, render ölçeği k, atlas ölçeği k_out)`. `k` büyüdükçe daha net ama daha yavaş; `k_out` atlas boyutunu belirler.
[art/units/roster.py:93](art/units/roster.py:93)
```python
def unit_table():
    U = {}
    for team in ('red', 'blue'):
        U['soldier_' + team] = (mk_human(soldier_cfg(team)), human_anims('sword', (H(h_whirl, 'sword'), 10, False, 16, 5)), 2.0, 1.5)
        U['archer_' + team] = (mk_human(archer_cfg(team)), human_anims('bow', (H(h_volley, 'bow'), 10, False, 13, 6)), 2.0, 1.5)
        U['knight_' + team] = (mk_knight(team), KNIGHT_ANIMS, 1.8, 1.4)
        U['miner_' + team] = (mk_human(miner_cfg(team)), worker_anims('pick'), 2.0, 1.4)
        U['cook_' + team] = (mk_human(cook_cfg(team)), worker_anims('ladle'), 2.0, 1.4)
    return U
```

### 2.10 Birlik görünümü (teçhizat seçimi)
Örnek: piyade. Diğerleri (`archer_cfg`, `knight_cfg`, `miner_cfg`, `cook_cfg`) aynı dosyada. Anahtarlar `rig.py` içinde teçhizata bağlanır (`armor`, `helm`, `tabard`, `itemR/L`, `mantle`, `spaulders`, `stern`, ...).
[art/units/roster.py:29](art/units/roster.py:29)
```python
def soldier_cfg(team):
    tc = TEAM[team]
    return {'cloth': (0.36, 0.3, 0.22), 'armor': 'mail', 'tabard': tc['cloth'], 'emb': emblem_color(team), 'trim': emblem_color(team),
            'helm': 'nasal', 'paint': tc['paint'], 'shoulder': (0.36, 0.37, 0.4), 'forearm': (0.3, 0.18, 0.09), 'glove': (0.26, 0.15, 0.07),
            'itemR': 'sword', 'itemL': 'shield_round', 'pants': (0.25, 0.2, 0.15), 'boot': (0.24, 0.14, 0.07), 'scabbard': True}
```

### 2.11 Takım ve at renkleri
[art/build_assets.py:49](art/build_assets.py:49)
```python
TEAM = {
    'red':  {'roof': (0.42, 0.10, 0.055), 'cloth': (0.50, 0.035, 0.03), 'paint': (0.42, 0.06, 0.04)},
    'blue': {'roof': (0.075, 0.14, 0.36), 'cloth': (0.035, 0.11, 0.48), 'paint': (0.05, 0.13, 0.40)},
}
```
[art/units/rig.py:220](art/units/rig.py:220)
```python
HORSE_COATS = {
    # takım: (beden, koyu uçlar/yele, bacak alt rengi)
    'red': ((0.2, 0.1, 0.045), (0.06, 0.04, 0.03), (0.08, 0.05, 0.035)),   # doru: kahverengi beden, siyah yele ve bacak uçları
    'blue': ((0.8, 0.79, 0.77), (0.32, 0.31, 0.32), (0.78, 0.77, 0.75)),    # kır: açık gri beden, koyu gri yele
}
```

### 2.12 Kule ve zemin render'ı
Faz C ve D'de değişecek giriş noktaları.
[art/build_assets.py:1794](art/build_assets.py:1794)
```python
def render_towers(man):
    man.setdefault('sprites', {})
    man['towers'] = {}
    for team in ('red', 'blue'):
        for level in range(1, 6):
            coll = new_coll(f'tower_{team}_{level}')
            meta = build_tower(coll, team, level)
            name = f'tower_{team}_{level}'
            path = os.path.join(OUT, 'sprites', name + '.png')
            info = render_view(path, [coll], (7.0, 7.0, 0), k=2.0)
            info['file'] = rel(path)
            man['sprites'][name] = info
            man['towers'][f'{team}_{level}'] = dict(sprite=name, **meta)
            drop_coll(coll)
```
[art/build_assets.py:985](art/build_assets.py:985)
```python
def render_field(man, key, F, extras, rect, kg):
    coll = new_coll(key)
    build_ground(coll, F, extras)
    hw_px, hh_px = rect
    bbox = [-hw_px / PPU1, hw_px / PPU1, -hh_px / PPU1, hh_px / PPU1]
    path = os.path.join(OUT, key + '.jpg')
    samples = sc.cycles.samples
    sc.cycles.samples = 24 if FAST else 128
    render_view(path, [coll], (F.gc[0], F.gc[1], 0), k=kg, shadow=False, pad=0, bbox=bbox, transparent=False, fmt='JPEG')
    sc.cycles.samples = samples
    cy = (F.gc[0] + F.gc[1]) * TH2
    man[key] = {'file': rel(path), 'k': kg, 'x': -hw_px, 'y': cy - hh_px, 'w': 2 * hw_px, 'h': 2 * hh_px}
    drop_coll(coll)
```

### 2.13 Oyunda diziliş (sunucu)
`SPACING` birlik türüne göre aralık; `formation` safları ekrana hizalar.
[server/game.js:120](server/game.js:120)
```js
const SPACING = { 0: 0.5, 1: 0.8, 2: 0.5 };
const unitSpacing = (units) => Math.max(0.5, ...units.map((u) => SPACING[u.kind] || 0.5));
function formation(n, i, sp = 0.5) {
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt(n * 2))));
  const rows = Math.ceil(n / cols);
  const r = Math.floor(i / cols);
  const inRow = r === rows - 1 ? n - r * cols : cols;      // son saf ortalanır
  const c = (i % cols) - (inRow - 1) / 2;
  const d = r - (rows - 1) / 2;
  const h = sp / Math.SQRT2;          // ekranda yan yana aralık = sp
  const v = sp * 0.8 / Math.SQRT2;    // saflar arası biraz daha sık
  return { x: c * h + d * v, y: -c * h + d * v };
}
```

### 2.14 Oyunda yürüme/koşma seçimi ve adım hızı (istemci)
[client/js/unitfx.js:131](client/js/unitfx.js:131)
```js
      const vw = UnitArt.speed(u.kind, 'walk');
      const vr = UnitArt.speed(u.kind, 'run');
      // yürüyüş/koşu eşiği iki hızın geometrik ortası; ufak dalgalanmada geçiş yapmasın diye gecikmeli
      const runAt = Math.sqrt(vw * vr) * (u.gait === 'run' ? 0.9 : 1.1);
      name = u.gait = u.v > runAt ? 'run' : 'walk';
      scale = Phaser.Math.Clamp(u.v / (name === 'run' ? vr : vw), 0.6, 1.6);
```

### 2.15 Oyunda yön seçimi (istemci)
`0.25` eşiği yön değişimi gecikmesidir; büyütürsen birim daha geç döner, daha az titrer.
[client/js/scene.js:862](client/js/scene.js:862)
```js
  faceUnit(u, dgx, dgy) {
    const m = Math.abs(dgx) + Math.abs(dgy);
    if (m < 0.0005) return;
    const fb = (dgx + dgy) / m;
    const lr = (dgx - dgy) / m;
    if (u.face === undefined || Math.abs(fb) > 0.25) u.face = fb >= 0 ? 'front' : 'back';
    if (u.flip === undefined || Math.abs(lr) > 0.25) u.flip = lr > 0;
  }
```

---

## 3. Senin karar vermen gerekenler

1. **Yön sayısı:** 2 yön (bugünkü, hafif) mi, 4 yön (8 yönlü görünüm, atlas belleği ×2) mi?
2. **Çimen ve su hareketi:** Blender'da render edilmiş animasyon atlasları (gerçekçi, biraz bellek) mi, istemcide shader (hafif, daha stilize) mi?
3. **Sıra:** önerim A → C → D → B(kalan) → E → F.

## 4. Kontrol komutları

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P art/build_assets.py -- closeup --only=soldier_red --anims=walk,attack,death
```
```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P art/build_assets.py -- poses --only=soldier_red,archer_red
```
```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P art/build_assets.py -- units --only=archer
```
