# Wyvern Kurtarıcı: yapım dosyası

40 saniye, 9:16 (1080x1920), 60 FPS. Bütün kesmeler ve vuruşlar şarkının ilk 40 saniyesindeki vuruş zamanlarına oturur (`../wyvern_beats.json`, `zamanlama.py`).

- Lens değerleri 36 mm **dikey** sensör yüksekliğine göredir. Yatay full-frame hissine çevirmek için yaklaşık olarak aynı mm kullanılabilir, ama dikey kadraj daha geniş görünür.
- İttifak mavi zemin üzerinde altın haç, düşman kızıl zemin üzerinde altın ok ucu taşır.

---

## 1. Saniye saniye storyboard

| Zaman | Sahne ve aksiyon | Lens / diyafram | Kamera hareketi | Işık ve atmosfer | Ses |
|---|---|---|---|---|---|
| 0.00–1.69 | **Makro ok.** Gerilmiş alevli ok, arkada bulanık okçu hattı. Netlik uçtan orduya kayar. | 30 mm, f/4.5 | Çok yavaş ileri itme, 0.92–1.50 sn arası netlik çekme | Alçak güneş (25°), alevin sıcak dolgusu | Şarkı girişi, yay gerilmesi |
| 1.69–4.13 | **Arrow-cam.** Ok bırakılır, savaş alanı altından akar, düşman hattına dalar. Hız rampası. | 21 mm, f/5.6 | Oku 0.8–1.25 m arkadan izler, sağa sola yatar | Volumetrik bulut, dağ pusu, kamp dumanları | Vuruşta "tung", ıslık |
| 4.13–7.87 | **Hücum.** Kızıl ordu kameraya koşar. | 23 mm, f/4 | Yerden 36 cm, yukarı bakan ve geri çekilen drone | Karşı ışıkta uzun gölgeler, koşu tozu | Ayak gümbürtüsü |
| 7.87–10.50 | **Kalkan duvarı.** Mavi hat baskı altında geri çekilir, arkada patlama. | 25 mm, f/3.2 | Omuz arkası yanal kayma, 4.2 m geri çekilme | Patlamanın turuncu dolgusu | Kalkan darbeleri |
| 10.50–14.62 | **Okçu kulesi.** Okçuların arasından başlar, korkuluğu aşar, kalkan duvarının üstüne alçalır. | 19 mm, f/5.6 | Tek plan drone: iç mekândan savaş alanına | İçeride mangal ışığı, dışarıda gün ışığı | Yay salvosu |
| 14.62–17.62 | **FPV dalış.** Surdan aşağı, sancakların arasından, düşman saflarının üstünden. | 18 mm, f/8 | Agresif FPV, dönüşlerde 30 dereceye kadar yatış | Kıvılcım, ateş, duman | Rüzgâr uğultusu |
| 17.62–19.80 | **Kuşatma.** Şövalye tek başına, halka daralıyor. | 22 mm, f/3.2 | 3.1 m yarıçaplı yakın yörünge | Parlak miğfer yansımaları, koyu duman | Müzik incelir |
| 19.80–21.25 | **Dev gölge.** Kale kapısından başlayan kanatlı gölge çayırı geçip çemberin üstünü örter. | 23 mm, f/8 | 47 m'den 38 m'ye alçalan, tepeye yakın drone | Güneş arkada, zemin aydınlık, gölge keskin | Yükselen uğultu (riser) |
| 21.25–23.10 | **Bakış.** Şövalye başını göğe kaldırır; miğferde çizik ve ezikler. | 27 mm, f/4 | Alçak açı, 16 cm'lik sokulma | Çelikte gök yansıması | Uzaktan çığlık (22.2) |
| 23.10–26.63 | **Omuz üstü uçuş.** Wyvern şövalyenin tepesinden geçip sağa kıvrılır. | 19.5 mm, f/7 | Sallantılı OTS, yaratığı gecikmeyle takip | Kanat zarında arkadan ışık, görünür damarlar | Kanat çırpma, kükreme |
| 26.63–27.34 | **Alçalma.** Yaratık güneşi arkasına alıp frenler. | 19 mm, f/5.6 | Çimen hizası, yukarı bakış | Ters ışık, kalkan toz, yatan çimen | Üç ağır kanat vuruşu |
| 27.34–30.43 | **Çarpma.** Toz dalgası düşmanları savurur, kamera geri itilir. | 23 mm, f/6.3 | OTS, şok dalgasında 55 cm geri tepme | Kahverengi hacimsel toz | Alt-bas "boom" |
| 30.43–32.99 | **Kükreme.** Toz çekilir, yaratık bütünüyle görünür. | 25–28 mm, f/6.3 | OTS yavaş itme, netlik omuzdan yaratığa | Toz içinden süzülen güneş | Kükreme |
| 32.99–34.23 | **Karşı hücum.** Mavi ittifak kaleden akar. | 22 mm, f/4 | Yerden 46 cm, önlerinde geri giden drone | Önden güneş, zırh parlaması | Nakarat |
| 34.23–37.22 | **Yörünge.** Wyvern düşmanı dağıtır, ittifak iki yandan akar. | 20 mm, f/5.6 | 128° drone yörüngesi, 2.2 m'den 7.6 m'ye yükselir | Güneş kadraja girip çıkar | Nakarat |
| 37.22–40.00 | **Final.** Kanatlarını açıp kükrer; kale, ordu ve vadi birlikte görünür. | 20–22 mm, f/8 | Vinç: 5.5 m'den 19 m'ye | Geniş vadi, hava perspektifi | Son kükreme, 38.6'dan sonra ses kapanır |

---

## 2. Teknik rehber

### 2.1 Bu filmin üretim zinciri (Blender 5.3, Cycles/OptiX)

| Parça | Dosya | Yöntem |
|---|---|---|
| Wyvern gövdesi | `heykel.py` | GPU'da SDF heykel, marching cubes, kemik ağırlıkları |
| Kanat dokusu | `damar.py` | Damar, leke ve yırtık maskesi (R, G, B kanalları) |
| Yaratık animasyonu | `ejder.py` | Python iskelet; her karede iki shape key ile gerçek hareket bulanıklığı |
| Şövalye | `sovalye.py` | Perçinli miğfer, gerçek halkalı örme zırh, kapitone gambeson |
| Yakın plan askerler | `yakin.py` | Alt bölümleme, kumaş kırışığı, kapitone kol, omuz pelerinli kukuleta |
| Arazi | `arazi.py` | GPU su erozyonu, üç ayrıntı seviyesi |
| Gökyüzü | `gok.py` | Işın yürütmeli hacimsel bulut panoraması |
| Toz | `toz.py` | GPU akışkan çözücü, kare başına VDB |
| Film | `film5.py` | Kalabalık, oklar, kamera, çimen, render |

Render ayarları: 32 örnek, adaptif eşik 0.02, OptiX denoiser (albedo + normal, Accurate ön süzme), 180° obtüratör, AgX "Medium High Contrast", pozlama +0.22, bloom eşiği 1.6.

### 2.2 Çizik çelik (PBR)

| Katman | Renk (lineer) | Pürüzlülük | Metalik |
|---|---|---|---|
| Temiz çelik | 0.34–0.56 gri | 0.17–0.36, büyük ölçekli gürültüyle | 0.97 |
| Fırça izi | değişmez | +0.13'e kadar, tek eksende gerilmiş gürültü | – |
| Mikro çizik | 0.80'e doğru açılır | +0.12 | – |
| Ezik | 0.16'ya doğru koyulaşır | – | bump ile |
| Pas / çamur | (0.075, 0.032, 0.014)–(0.20, 0.085, 0.035) | +0.45 | 0.2'ye düşer |

Zırhı gerçekçi yapan şey rengi değil, **pürüzlülüğün değişken olmasıdır**: yansıma her noktada farklı keskinlikte kırılır. Bump'ı düşük tutun (0.2–0.55); yükseldikçe çelik buruşuk folyoya benzer.

**Unity HDRP:** Lit shader, Metallic 0.95+, Mask Map (R metalik, G AO, B detay maskesi, A pürüzsüzlük). Fırçalı parçalarda Material Type *Anisotropy* (0.4–0.6). Çizikler için 4–6 kat döşenen Detail Map. Yansımalar için Reflection Probe ile SSR, donanım uygunsa Ray Traced Reflections.

### 2.3 Kanat zarı: SSS ve ışık geçirgenliği

Kanat çok ince olduğu için filmde Random Walk SSS yerine **Principled + Translucent karışımı** kullanıldı; daha hızlı ve arkadan ışıkta daha doğru.

- Karışım oranı: zarın ortasında 0.46, kemik yakınında 0.14.
- Geçen ışık rengi: (0.36, 0.15, 0.06)–(0.52, 0.27, 0.125). Damarlar (0.13, 0.012, 0.008), yani ışığı keser.
- Yırtıklar opaklık maskesiyle açılır.
- Kalın gövde bölgelerinde (dil, ağız içi) Principled Subsurface 0.25 yeterli.

**Unity HDRP:** Material Type *Translucent*, bir Diffusion Profile (Scattering Distance yaklaşık (1.0, 0.35, 0.15), Transmission Mode *Thin Object*) ve damar maskesinden üretilmiş Thickness Map. Double-Sided açık, Normal Mode *Mirror*.

### 2.4 İniş tozu

Filmde kullanılan değerler: 272 × 272 × 72 voksel, 27 cm çözünürlük (73 × 73 × 19 m), MacCormack taşınım, girdap tutma.

1. **Kanat freni:** Her çırpmada yere basınç, yerde dışa doğru üfleme.
2. **Çarpma:** 3.2 m yarıçaptan başlayıp 17 m/sn ile genişleyen, 0.30 sn süren yoğunluk halkası. Halka loblara bölünür; tam simetrik halka yapay görünür.
3. **Sürüklenen toz:** Dalga cephesiyle birlikte 3 saniye boyunca yerden kalkan ince tabaka.
4. **Shader:** Principled Volume, renk (0.60, 0.43, 0.275), anizotropi 0.38, yoğunluk 5 oktav gürültüyle kırılır.

**Mantaflow ile aynı etki:** Gas domain, Resolution 256+, Noise açık (Upres 2), Vorticity 0.15–0.3, Dissolve 90 kare. Zemine yakın bir torus Flow (Inflow, Initial Velocity: Normal 8–12) 18 kare açık kalsın. Ayrıca Force alanı (Strength 400–700, 12 karelik darbe), Vortex (Strength 3–6), Turbulence (Strength 4, Size 3 m) ve hafif Wind ekleyin.

**EmberGen → Unity:** VDB dizisini Unity'ye doğrudan taşımak yerine 8×8 flipbook (motion vector + six-way lighting) dışa aktarın, VFX Graph'ta *Smoke Lighting (Six-way)* ile kullanın.

### 2.5 Blender: arrow-cam kurulumu

Bağımsız çalışır; Scripting sekmesine yapıştırın.

```python
import bpy, math
from mathutils import Vector, Quaternion

FPS, T0, T1 = 60, 1.689, 4.133            # okun havada kaldığı aralık (sn)
A, B, H = Vector((-3, -12, 2)), Vector((2, 60, 1)), 9.0   # çıkış, hedef, tepe yüksekliği

def ease(u):                              # hız rampası: hızlı çıkış, ortada ağır çekim, hızlı dalış
    return u - 0.13 * math.sin(2 * math.pi * u)

def yol(u):
    w = ease(max(0.0, min(1.0, u)))
    p = A.lerp(B, w)
    p.z += 4 * H * w * (1 - w)
    return p

sc = bpy.context.scene
sc.render.fps = FPS
ok = bpy.data.objects.new('ok', None)
kam = bpy.data.objects.new('arrow_cam', bpy.data.cameras.new('arrow_cam'))
for o in (ok, kam):
    sc.collection.objects.link(o)
    o.rotation_mode = 'QUATERNION'
kam.data.lens, kam.data.clip_start = 21, 0.02
kam.data.dof.use_dof, kam.data.dof.focus_object, kam.data.dof.aperture_fstop = True, ok, 5.6

for f in range(round(T0 * FPS), round(T1 * FPS) + 1):
    u = (f / FPS - T0) / (T1 - T0)
    p, d = yol(u), (yol(u + .01) - yol(u - .01)).normalized()
    yan = d.cross(Vector((0, 0, 1))).normalized()
    ok.location, ok.rotation_quaternion = p, d.to_track_quat('Y', 'Z')
    kam.location = p - d * (0.8 + 0.45 * min(1, u * 4)) + yan * 0.16 * math.sin(u * 4) + Vector((0, 0, 0.16))
    q = (p + d * 5 - kam.location).to_track_quat('-Z', 'Y')
    kam.rotation_quaternion = q @ Quaternion((0, 0, 1), 0.22 * math.sin(u * 4.6))      # yana yatış
    for o in (ok, kam):
        o.keyframe_insert('location', frame=f)
        o.keyframe_insert('rotation_quaternion', frame=f)
sc.camera = kam
```

### 2.6 Blender: sallantılı omuz üstü kamera

```python
import bpy, math
from mathutils import Vector, Quaternion

FPS, T0, T1 = 60, 23.104, 30.43
VURUS = [(23.104, .5), (24.514, .5), (27.341, 2.6), (28.264, .6)]   # (sn, şiddet)
omuz = bpy.data.objects['sovalye']        # karakterin adı
hedef = bpy.data.objects['wyvern']        # bakılan nesne
OFS = Vector((0.40, -1.12, 1.44))         # sağ omuz arkası

def gur(t, f, s):                         # yumuşak el titremesi
    return .5*math.sin(6.283*t*f + 1.7*s) + .3*math.sin(12.1*t*f + 4.1*s) + .2*math.sin(23.3*t*f + 2.3*s)

sc = bpy.context.scene
kam = bpy.data.objects.new('ots_cam', bpy.data.cameras.new('ots_cam'))
sc.collection.objects.link(kam)
kam.rotation_mode = 'QUATERNION'
kam.data.lens, kam.data.dof.use_dof, kam.data.dof.aperture_fstop = 19.5, True, 7.0
bak = None
for f in range(round(T0 * FPS), round(T1 * FPS) + 1):
    t = f / FPS
    sc.frame_set(f)
    darbe = sum(k * math.exp(-5 * (t - q)) for q, k in VURUS if q <= t < q + 1.4)
    p = omuz.matrix_world.translation + OFS
    p += Vector([gur(t, .8, i) * .018 + gur(t, 9 + i, i + 4) * .035 * darbe for i in range(3)])
    h = hedef.matrix_world.translation.copy()
    bak = h if bak is None else bak.lerp(h, 0.12)      # gecikmeli takip: operatör hissi
    kam.location = p
    q = (bak - p).to_track_quat('-Z', 'Y')
    kam.rotation_quaternion = q @ Quaternion((0, 0, 1), .02 * gur(t, .4, 9) + .03 * darbe * gur(t, 7, 3))
    kam.data.dof.focus_distance = 1.15 + ((bak - p).length - 1.15) * min(1, max(0, (t - 23.25) / .35))
    kam.keyframe_insert('location', frame=f)
    kam.keyframe_insert('rotation_quaternion', frame=f)
    kam.data.dof.keyframe_insert('focus_distance', frame=f)
sc.camera = kam
```

**Unity karşılığı:** Cinemachine Camera, Third Person Follow, Impulse Listener ve iniş anında Impulse Source. Çimen ve pelerin için kanat vuruşu zamanlarında ortak bir rüzgâr vektörü (Shader Global) gönderin.

---

## 3. AI görüntü → video promptları (İngilizce)

Her prompta aynı son ek eklenir; karakter ve yaratık tutarlılığı için ilk kareyi referans görüntü olarak verin.

**Common suffix:** `photorealistic live-action medieval war film, natural late-afternoon sunlight, volumetric haze, physically accurate motion blur, 180-degree shutter, fine film grain, vertical 9:16, 60 fps`

**Negative:** `cartoon, plastic skin, text, watermark, extra limbs, extra wings, four-legged dragon, warped faces, morphing armor, flicker, floating soldiers, modern objects`

1. **Arrow hook (0–4 s):** `Extreme macro of a flaming arrowhead drawn on a longbow, rows of blue-clad archers softly out of focus behind it. The arrow releases and the camera locks right behind the fletching, flying at high speed over a muddy battlefield, brief slow motion at the top of the arc, then a violent dive toward a charging red army. Speed ramp, embers streaming past the lens, distant snow-capped mountains.`
2. **Charge (4–8 s):** `Low drone skimming thirty centimeters above muddy ground, moving backwards in front of hundreds of charging medieval soldiers in worn steel kettle helms and dark red tabards with golden chevrons. Dust kicked up by boots, long shadows, banners whipping, towering clouds.`
3. **Shield wall (8–10.5 s):** `Over-the-shoulder handheld shot behind a wall of blue heraldic shields being pushed back step by step, dented steel helmets reflecting the sky, spears bracing, a fireball bursting behind the enemy line, sparks and dirt raining down.`
4. **Archer tower (10.5–14.6 s):** `Single continuous drone shot starting inside a dark timber watchtower lit by a brazier, three archers loosing flaming arrows through the crenellations; the camera glides over the parapet and out above a vast battlefield, following the arrows.`
5. **FPV dive (14.6–17.6 s):** `Aggressive FPV drone dive down a grey stone castle wall, banking hard between red war banners, racing just above the helmets of a dense army, flaming arrows streaking alongside, smoke columns, strong peripheral motion blur.`
6. **Encircled (17.6–19.8 s):** `Tight orbit around a lone exhausted knight in a scratched great helm, riveted chainmail and quilted blue gambeson, sword and shield raised, enemy soldiers closing the circle on all sides, black smoke, sparks, desperate mood.`
7. **Giant shadow (19.8–21.3 s):** `High near-top-down drone view of a grey castle gate, a sunlit meadow and a small ring of defenders swallowed by a sea of soldiers; the enormous shadow of a winged creature sweeps across the grass and over the army, soldiers looking up.`
8. **The look (21.3–23.1 s):** `Low-angle close-up of a battle-worn great helm with brass cross and breathing holes, fine scratches and dents catching the sunlight, slowly tilting up toward the blue sky, faint breath vapor from the visor, chainmail links shifting.`
9. **Flyover (23.1–26.6 s):** `Shaky over-the-shoulder low-angle shot past the knight's helm as a colossal grey-brown wyvern with two legs and two leathery wings roars overhead. Sunlight glows through the torn wing membranes revealing dark veins, black hind claws, spiked tail; it banks right over the army.`
10. **Landing (26.6–30.4 s):** `Seen from the grass, the wyvern brakes against the sun with huge wingbeats that flatten the grass, then slams into the ground. A dense brown dust shockwave erupts outward, throwing armored soldiers and rocks through the air, the camera jolting back behind the knight's shoulder.`
11. **Roar (30.4–33 s):** `Over the knight's shoulder, golden dust clears to reveal the full wyvern standing with wing spurs planted in the soil, spiny neck rising, jaws opening in a deafening roar, dust rippling away from its mouth, shafts of sunlight.`
12. **Counterattack (33–34.2 s):** `Ground-level drone retreating in front of blue alliance knights sprinting out of a grey stone castle, polished worn armor flashing in the sun, blue banners with golden crosses, spears lowered, mud flying.`
13. **Orbit (34.2–37.2 s):** `Fast cinematic drone orbit around the roaring wyvern with raised wings, blue knights streaming past both sides, red soldiers fleeing, sun flaring behind the translucent wings, lingering dust.`
14. **Finale (37.2–40 s):** `Crane shot rising from the wyvern to an epic bird's-eye view, the creature spreads its wings wide and roars at the sky, the victorious blue army surrounding it, castle, watchtowers, pine forest and hazy mountains filling the valley.`
