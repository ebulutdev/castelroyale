# Bulutlar (savaş sisi) ve Gözcü — kod dökümanı

Bu belge rakip yarı sahayı örten bulut sistemini ve bulutları parça parça açan **Gözcü** yapısını anlatır.
Bulut görselinden ve animasyonlarından izci yürüyüşüne kadar ilgili kodun tamamı burada. Bulut animasyonunu
geliştirmek isteyen biri her şeyi bu belgede bulur.

## 1. Genel akış

1. **Açılış sinematiği:** iki kule aynı ekranda görünür, sonra kamera oyuncunun kendi yarısına süzülür.
   Sinematik boyunca bulutlar gizlidir.
2. **Bulutların gelişi (`rollIn`):** kamera kendi kuleye inince köprüden yukarısı bulutlarla kaplanır. Bulutlar
   nehirden yukarı doğru, aşağıdan yükselerek ve büyüyerek gelir.
3. **Gözcü kampı (kod 15, 8 altın, Hizmet destesi), sınır boyu zincirleme keşif:** inşa edilince bir izci çıkar.
   - İzci en yakın köprüden karşı kıyıya geçer ve bulutun içine girmeden, çimenin bittiği sis sınırında durur.
   - Yüzünü bulut duvarına dönüp 6.5 sn gözetler. Bu sırada ayağının altında altın kadran dolar, görüş konisi
     sağa-sola tarar ve önündeki bulutlar yavaşça geri çekilip incelir.
   - Süre dolunca parça açılır. İzci kampa dönmez: yeni açılan çimenin içinden yürüyerek bir sonraki kapalı
     parçanın sınırına geçer. Rota yalnız açık parçalar ve köprülerden geçer (Dijkstra); izci kapalı buluta asla
     basmaz.
   - İki kamp kurulursa izciler sol ve sağ kanadı çakışmadan temizler. Katman kilidi (`GATE`) yüzünden rakip
     kulesi (7) her zaman en son açılır. 12 parçanın tamamı açılınca izciler köprüden kampa döner.
4. **Açılma (`reveal`):** parçanın bulutları merkezden dışarı doğru dağılır, büyür ve saydamlaşarak kaybolur.
   - Zeminde altın renkli bir keşif halkası genişler; ekrana yazı çıkmaz.
   - Komşu kapalı parçaların o kenara bakan tabanı incelir (`refreshBorders`), böylece keskin dikdörtgen
     yerine yuvarlak bir bulut adası kalır.
   - Yalnız rakip kulesi açılınca büyük yazı çıkar: "RAKİP KULESİ GÖRÜNDÜ!".
   - **Üst kenar pusulası:** izci ekran dışında çalışırken ekranın üst kenarında, izcinin yatay hizasında altın bir
     dürbün rozeti belirir ve çevresinde ilerleme dolar. Dokununca kamera izciye kayar, tekrar dokununca geri döner.
5. **Savaşta:** kendi askerin bulutlu bir parçaya girerse o parça da açılır.
6. **Kalıcılık:** açılan parçalar maç boyunca açık kalır. Yeni maçta hepsi yeniden örtülür.

Her iki oyuncu da aynı döngüyü kendi bakış açısından oynar. Bulutlar oyuncuya özeldir: herkes yalnız kendi açtığı
parçaları görür.

### Parça düzeni (12 parça)

İzometrik görünümde `u = x − y` yatay eksen, `v = x + y` dikey eksendir. Nehir `v = 36` çizgisinde yatay durur.
Parçalar ekran hizalı 3 sütun × 4 satırlık bir ızgaradır. Koordinatlar oyuncunun bakış çerçevesindedir: rakip
dünyasının yerel koordinatı, rakip kulesi (7,7)'de.

```
            sütun 0      sütun 1      sütun 2        (u: -24..-8 | -8..8 | 8..24)
satır 0  [  0  ]      [  1  ]      [  2  ]    v -32 .. -8.5   (haritanın arka kenarı)
satır 1  [  3  ]      [  4  ]      [  5  ]    v -8.5 .. 6
satır 2  [  6  ]      [  7 ★]      [  8  ]    v 6 .. 20.5     ★ rakip kulesi
satır 3  [  9  ]      [ 10  ]      [ 11  ]    v 20.5 .. 34.75 (nehrin kuzey kıyısı)
                 ~~~~~~~~~~~ nehir (v = 36), köprüler ~~~~~~~~~~~
```

Sıra sabit değildir. İzci bulunduğu yerden en kısa yürüyüşle gözetlenebilen sınırı seçer: önce köprülü yanlar (9, 11)
açılır, sonra komşular. Kilit katmanları şöyledir: `GATE` 0 = kanatlar ve kıyı, 1 = kule arkası (4), 2 = rakip kulesi
(7, her zaman en son).

İki kamplı örnek simülasyon: 9, 11, 10, 8, 6, 5, 3, 2, 0, 1, 4, 7. Tüm harita 81 sn'de açıldı, izciler 96 sn'de
kamptaydı ve kapalı buluta hiç basmadılar.

### Dosyalar

| Dosya | Görevi |
|---|---|
| [art/world/clouds.py](../art/world/clouds.py) | Blender'da hacimsel bulut render'ı (6 çeşit, `assets/clouds/cloud_0..5.webp`) |
| [art/world/camps.py](../art/world/camps.py) | Gözcü kampının 3B modeli (`camp_scout`) |
| [server/fog.js](../server/fog.js) | Parça geometrisi, açılış sırası, izci yolu (sunucu) |
| [server/game.js](../server/game.js) | Gözcü seferleri, parça açma, savaşta açma, yayın |
| [client/js/fog.js](../client/js/fog.js) | Bulut katmanı: kurulum, `rollIn`, `reveal`, salınım |
| [client/js/scene.js](../client/js/scene.js) | Bulut katmanının sahneye bağlanması, izci yürüyüş animasyonu |
| [client/js/main.js](../client/js/main.js), [client/js/barriers.js](../client/js/barriers.js) | Gözcü kartı ve kamp tablosu |

Render komutu (PowerShell):

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P art/build_assets.py -- clouds camps cards
```

`clouds`: bulut görselleri (~15 sn). `camps`: gözcü kampı sprite'ı. `cards`: gözcü kart portresi.

---

## 2. Bulut görselleri: Blender (art/world/clouds.py)

**Nasıl yapıldı:** her bulut 8–12 yassı küreden oluşan bir kümedir. Kürelerin yüzeyi yoktur, yalnızca hacim
(Principled Volume) taşırlar. Her kürede yoğunluk şöyle hesaplanır: küresel geçiş (merkezde yoğun, kenarda sıfır)
artı 9 katmanlı gürültü. Gürültü kenarı pamuk gibi kabarık yapar.

**Işık:**
- Oyundaki güneş kullanılır; Cycles 4 kez hacim sekmesi yapar, böylece bulutun içi ışıkla dolar.
- Ortam ışığı nötr gri ve kısık tutulur. Mavi gökyüzü ışığı ince kenarlarda mavi bir hale bırakıyordu; bu
  düzeltildi.
- Pozlama +0.75'tir: üstler güneşte beyaz, altlar yumuşak gri çıkar.

**Geliştirme ipuçları:**
- `dens.inputs[1]` (26): yoğunluk. Düşürürsen daha saydam, tül gibi bulutlar çıkar.
- `noise Scale/Detail/Roughness`: kabarıklığın boyutu ve ayrıntısı.
- `sub2` (0.32): kenarın keskinliği.
- `CLOUD_VARIANTS`: kaç farklı bulut render edileceği. Çeşit arttıkça tekrar daha az göze batar.
- Küreler rüzgâr yönünde uzatılır (`ob.scale` x 1.35–1.75): top top değil, stratokümülüs sırtları çıkar.
- Animasyonlu bulut için her çeşidin W (4D gürültü zamanı) değeri birkaç karede değiştirilip sprite sheet
  render edilebilir (bkz. bölüm 7).

```python
# Kule İttifakı — SAVAŞ SİSİ BULUTLARI (build_assets.py tarafından aynı ad alanında exec edilir)
# Rakip yarı sahayı örten bulut kümeleri. Gerçek hacimsel (volumetric) bulut: üst üste binen küreler,
# her birinde küresel yoğunluk düşüşü × çok katmanlı gürültü (pamuksu, kabarık kenar) + Principled Volume
# (hafif ileri saçılma). Oyundaki güneşle aydınlanır: üstleri parlak beyaz, altları kendi gölgesinde serin gri.
# Saydam zeminli, oyunun izometrik kamerasından; istemci (client/js/fog.js) bunları parça parça dizer.
CLOUD_VARIANTS = 6   # kabarık kümülüs kütleleri (puff)
WISP_VARIANTS = 3    # ince, yarı saydam stratus tülleri (wisp): kenar geçişleri ve rüzgâr buğusu
CLOUD_FIT = 512
CLOUD_DIR = os.path.join(OUT, 'clouds')

def cloud_material(name, seed, wisp=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    N = nt.nodes.new
    out = N('ShaderNodeOutputMaterial')
    vol = N('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (1.0, 0.985, 0.955, 1)  # oyunun sıcak güneşiyle uyumlu
    vol.inputs['Anisotropy'].default_value = 0.45
    tc = N('ShaderNodeTexCoord')
    grad = N('ShaderNodeTexGradient')
    grad.gradient_type = 'SPHERICAL'
    noise = N('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 2.4
    noise.inputs['Detail'].default_value = 3.5  # boyalı oyun görünümü: ince foto gürültüsü yok
    noise.inputs['Roughness'].default_value = 0.45
    try:
        noise.inputs['W'].default_value = seed * 1.7
        noise.noise_dimensions = '4D'
    except Exception:
        pass
    # yoğunluk = clamp(grad*1.7 + (noise-0.5)*1.1 - 0.32) * 26  → kabarık, yumuşak kenarlı
    noise.inputs['Scale'].default_value = 1.7 if wisp else 2.4
    billow = N('ShaderNodeTexNoise')
    billow.inputs['Scale'].default_value = 2.6 if wisp else 3.4  # iri, yuvarlak kabarcıklar
    billow.inputs['Detail'].default_value = 2.0
    billow.inputs['Roughness'].default_value = 0.5
    bsub = N('ShaderNodeMath'); bsub.operation = 'SUBTRACT'; bsub.inputs[1].default_value = 0.5
    bmul = N('ShaderNodeMath'); bmul.operation = 'MULTIPLY'; bmul.inputs[1].default_value = 0.38
    badd = N('ShaderNodeMath'); badd.operation = 'ADD'
    mul = N('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 1.7
    sub = N('ShaderNodeMath'); sub.operation = 'SUBTRACT'; sub.inputs[1].default_value = 0.5
    mul2 = N('ShaderNodeMath'); mul2.operation = 'MULTIPLY'; mul2.inputs[1].default_value = 1.1
    add = N('ShaderNodeMath'); add.operation = 'ADD'
    sub2 = N('ShaderNodeMath'); sub2.operation = 'SUBTRACT'; sub2.inputs[1].default_value = 0.28 if wisp else 0.36; sub2.use_clamp = True
    dens = N('ShaderNodeMath'); dens.operation = 'MULTIPLY'; dens.inputs[1].default_value = 7.0 if wisp else 34.0
    L = nt.links.new
    L(tc.outputs['Object'], grad.inputs['Vector'])
    L(tc.outputs['Object'], noise.inputs['Vector'])
    L(grad.outputs['Fac'], mul.inputs[0])
    L(noise.outputs['Fac'], sub.inputs[0])
    L(sub.outputs[0], mul2.inputs[0])
    L(mul.outputs[0], add.inputs[0])
    L(mul2.outputs[0], add.inputs[1])
    L(tc.outputs['Object'], billow.inputs['Vector'])
    L(billow.outputs['Fac'], bsub.inputs[0])
    L(bsub.outputs[0], bmul.inputs[0])
    L(add.outputs[0], badd.inputs[0])
    L(bmul.outputs[0], badd.inputs[1])
    L(badd.outputs[0], sub2.inputs[0])
    L(sub2.outputs[0], dens.inputs[0])
    L(dens.outputs[0], vol.inputs['Density'])
    L(vol.outputs['Volume'], out.inputs['Volume'])
    return m

def cloud_cluster(coll, idx, rng, wisp=False):
    """Kümülüs: geniş taban, ortada yükselen gövde, tepede kabarcıklar (alttan bakınca gölgeli, üstte parlak).
    Tül: yassı, rüzgâr yönünde uzun, yarı saydam stratus şeritleri."""
    n = rng.randint(5, 7) if wisp else rng.randint(10, 14)
    for j in range(n):
        if wisp:
            a = rng.uniform(-0.5, 0.5)
            d = rng.uniform(-1.6, 1.6)
            p = Vector((d * math.cos(-math.pi / 4), d * math.sin(-math.pi / 4), rng.uniform(0.0, 0.2)))
            r = rng.uniform(0.6, 0.95)
        elif j == 0:
            p, r = Vector((0, 0, 0.55)), rng.uniform(1.05, 1.2)
        elif j < 4:
            # tepe kabarcıkları: gövdenin üstünde, güneşe bakan parlak karnabahar
            a = rng.uniform(0, 6.283)
            d = rng.uniform(0.15, 0.6)
            p = Vector((math.cos(a) * d, math.sin(a) * d, rng.uniform(1.0, 1.35)))
            r = rng.uniform(0.55, 0.75)
        else:
            a = rng.uniform(0, 6.283)
            d = rng.uniform(0.6, 1.6)
            p = Vector((math.cos(a) * d, math.sin(a) * d, rng.uniform(0.15, 0.7)))
            r = rng.uniform(0.45, 0.85)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=(0, 0, 0))
        ob = bpy.context.active_object
        ob.name = f'cloud_{idx}_{j}'
        for c in ob.users_collection:
            c.objects.unlink(ob)
        coll.objects.link(ob)
        ob.parent = MIRROR
        ob.location = p
        # rüzgâr yönünde uzayan stratokümülüs sırtları (top top yuvarlak değil). Ekranın yatay ekseni
        # (u = x − y) Blender'da −45°: döndürülmezse sırtlar ekranda çapraz uzar ve flipX ile balıksırtı kesişir.
        ob.rotation_euler = (0, 0, -math.pi / 4 + rng.uniform(-0.18, 0.18))
        if wisp:
            ob.scale = (r * rng.uniform(2.2, 3.0), r * rng.uniform(0.7, 0.95), r * rng.uniform(0.22, 0.32))
        else:
            ob.scale = (r * rng.uniform(1.3, 1.6), r * rng.uniform(0.9, 1.1), r * rng.uniform(0.7, 0.9))
        ob.data.materials.append(cloud_material(f'cloudmat_{idx}_{j}', idx * 13 + j, wisp))

def render_clouds(man):
    os.makedirs(CLOUD_DIR, exist_ok=True)
    cy = sc.cycles
    saved = (cy.volume_bounces, getattr(cy, 'volume_step_rate', 1.0), getattr(cy, 'volume_max_steps', 1024), sc.view_settings.exposure)
    cy.volume_bounces = 4            # çoklu saçılma: bulutun içi ışıkla dolar (düz gri değil)
    try:
        cy.volume_step_rate = 0.5    # ince adım: kenar ayrıntısı
        cy.volume_max_steps = 2048
    except Exception:
        pass
    sc.view_settings.exposure = 1.0
    # Ortam ışığı nötr ve kısık: gökyüzünün mavisi bulutun ince kenarlarında mavi bir hale bırakmasın.
    # Biçimi güneş verir (üstler sıcak beyaz), gölgeli altlar ise yumuşak serin gri kalır.
    bgn = sc.world.node_tree.nodes['Background']
    saved_bg = (tuple(bgn.inputs[0].default_value), bgn.inputs[1].default_value)
    bgn.inputs[0].default_value = (0.84, 0.86, 0.9, 1)
    # ortam ışığı daha kısık: güneşe bakan tepeler beyaz, alt ve iç kıvrımlar serin gri-mavi (derinlik)
    bgn.inputs[1].default_value = saved_bg[1] * 0.62  # yumuşak, boyalı gölgeler (fırtına grisi değil)
    man['clouds'] = []
    for i in range(CLOUD_VARIANTS + WISP_VARIANTS):
        wisp = i >= CLOUD_VARIANTS
        rng = random.Random(400 + i * 31)
        coll = new_coll(f'clouds_{i}')
        cloud_cluster(coll, i, rng, wisp)
        png = os.path.join(CLOUD_DIR, f'cloud_{i}.png')
        info = render_view(png, [coll], (0, 0, 0), shadow=False, pad=6, fit=CLOUD_FIT)
        webp = to_webp(png)
        os.remove(png)
        man['clouds'].append({'file': rel(webp), 'w': info['w'], 'h': info['h'], 'kind': 'wisp' if wisp else 'puff'})
        drop_coll(coll)
        for m in list(bpy.data.materials):
            if m.name.startswith('cloudmat_') and m.users == 0:
                bpy.data.materials.remove(m)
        print('CLOUD', i, info['w'], 'x', info['h'])
    cy.volume_bounces = saved[0]
    try:
        cy.volume_step_rate, cy.volume_max_steps = saved[1], saved[2]
    except Exception:
        pass
    sc.view_settings.exposure = saved[3]
    bgn.inputs[0].default_value, bgn.inputs[1].default_value = saved_bg

```

`build_assets.py` içindeki bağlantı:

```python
    if want('clouds'):
        render_profile('world')
        render_clouds(man)
```

---

## 3. Bulut katmanı ve animasyonları: istemci (client/js/fog.js)

Her parça üç katmandan oluşur. Hepsi tek bir container'da durur, derinliği `FOG_DEPTH = 4300`: birimlerin, okların
ve can çubuklarının üstünde, seçim arayüzünün altında.

| Katman | Ne yapar |
|---|---|
| `shadowL` (gölge) | Bulutun yassı kopyası, `MULTIPLY` karışımla (ton 0x9cb3a4, alfa 0.42). Çimenin rengini ezmeden gerçek gölge gibi koyulaştırır. |
| `floorL` (taban) | Kodla üretilen sıcak-atmosferik sis lekeleri (`fogblob`). Parçayı tam örter. Nehir kıyısında sinüs dalgasıyla geri çekilir, düz beyaz şerit kalmaz. |
| `puffL` (bulut) | 3 ölçek: büyük ana kütleler (macro, ölçek 1.48–1.96), üstte parlak orta sırtlar (mid, 0.92–1.28). Rastgele çeşit, ayna ve sıcak beyaz ton alır. Uzaktan yakına sıralanır. |
| `wispL` (tül) | Yarı saydam, 2 kat hızlı akan alçak sis. Nehir kıyısında koy ve burun girintili, kıvrımlı vadi buğusu oluşturur. |

**Animasyonlar:**

- **`rollIn()`, maç açılışı:**
  - Her bulut 90px aşağıdan, %80 boyutta ve saydam başlar.
  - Gecikmesi nehre uzaklığıyla artar (0–1.3 sn), böylece bulutlar köprüden yukarı doğru dalga halinde dolar.
  - `Cubic.easeOut`, ~1 sn.
- **`reveal(p, animate)`, parça açılması:**
  - Bulutlar parça merkezinden dışarı itilir (150–240px) ve 50px yükselir.
  - Boyut ×1.3'e çıkar, saydamlaşır. Süre 1.5–2 sn, rastgele gecikme 0–0.45 sn.
  - Taban lekeleri biraz sonra (0.25–0.75 sn) solar. İlk yüklemede animasyon yoktur.
- **`update(time)`, salınım:** bulutlar rüzgârda yavaşça kayar (±11px); tüller 2 kat hızlı ve ±22px.
  İzci bir parçayı gözetlerken ona 340px'den yakın bulutlar ilerlemeyle orantılı geri itilir ve %48'e kadar
  incelir (`setScoutPeek`).
- **`refreshBorders(animate)`:** açık komşuya bakan kenardaki taban lekeleri incelir ve küçülür (135px pay).
- **`sync(list)`:** sunucunun açık parça listesiyle eşitler. Yeni açılan parçaları animasyonla açar. Sunucu
  sıfırlamışsa (yeni maç) her şeyi geri örter ve `rollIn` oynatır.

```js
// Kule İttifakı — SAVAŞ SİSİ: rakip yarı sahayı örten hacimsel bulutlar
//
// Bulut görselleri Blender'da hacimsel render edilir (art/world/clouds.py → assets/clouds).
// Rakip yarı, sunucudaki server/fog.js ile AYNI 12 parçaya bölünür (u = x − y yatay, v = x + y dikey).
// Katmanlar (alttan üste):
//   sürüklenen gölgeler – tüm sahada (kendi yarın dahil) rüzgârla yavaşça kayan yumuşak bulut gölgeleri
//   gölge  – MULTIPLY karışımlı bulut gölgesi: çimenin rengini ezmeden koyulaştırır; nehrin üstüne de düşer
//   taban  – opak, yumuşak sis lekeleri; nehir kıyısında dalgalı geri çekilir (düz beyaz şerit yok)
//   bulut  – büyük ana kütleler (macro) + parlak orta sırtlar (mid). Her biri üstü güneşli beyaz, altı serin
//            gri-mavi iki tonlu boyanır; arkasındaki buluta temas gölgesi (ao) düşürür → kıvrımlarda derinlik
//   tül    – yarı saydam stratus şeritleri (wisp): rüzgârla sürekli akar, uçlarda belirip söner;
//            nehir kıyısında kopuk bulutçuklarla birlikte sert kesim yerine dağınık bir geçiş verir
// Komşu parça açılınca kapalı parçanın o kenarındaki taban lekeleri incelir (refreshBorders): keskin
// dikdörtgen duvar yerine yuvarlak bir bulut adası kalır. İzci sınırda gözetlerken önündeki bulutlar
// ilerlemeyle birlikte geri itilir ve incelir (setScoutPeek).
import { TW2, TH2 } from './iso.js';

const COLS = [[-24, -8], [-8, 8], [8, 24]];
const ROWS = [[-32, -8.5], [-8.5, 6], [6, 20.5], [20.5, 34.75]];
export const TOWER_PATCH = 7;
export const FOG_DEPTH = 4300; // birimlerin, okların, can çubuklarının üstünde; seçim arayüzünün altında
const RIVER_V = 34.75;

/** Bakış çerçevesindeki (x, y) noktasının parçası (yoksa -1); sunucudaki patchAt ile aynı. */
export function patchAt(x, y) {
  const u = x - y;
  const v = x + y;
  for (let r = 0; r < ROWS.length; r++) {
    if (v < ROWS[r][0] || v >= ROWS[r][1]) continue;
    for (let c = 0; c < COLS.length; c++) if (u >= COLS[c][0] && u < COLS[c][1]) return r * 3 + c;
  }
  return -1;
}

export function patchRects() {
  const out = [];
  for (const [v0, v1] of ROWS) for (const [u0, u1] of COLS) out.push({ u0, u1, v0, v1 });
  return out;
}

export class FogLayer {
  static preload(scene, manifest) {
    (manifest.clouds || []).forEach((c, i) => scene.load.image('cloud_' + i, c.file));
  }

  constructor(scene, manifest) {
    this.scene = scene;
    const list = manifest.clouds || [];
    this.nVar = list.length;
    this.puffKeys = list.map((c, i) => (c.kind === 'wisp' ? -1 : i)).filter((i) => i >= 0);
    this.wispKeys = list.map((c, i) => (c.kind === 'wisp' ? i : -1)).filter((i) => i >= 0);
    if (!this.wispKeys.length) this.wispKeys = this.puffKeys; // eski manifest: tül yoksa kümülüsten
    this.makeBlob();
    this.root = scene.add.container(0, 0).setDepth(FOG_DEPTH);
    this.driftL = scene.add.container(0, 0); // tüm sahada kayan bulut gölgeleri
    this.shadowL = scene.add.container(0, 0);
    this.floorL = scene.add.container(0, 0);
    this.puffL = scene.add.container(0, 0);
    this.wispL = scene.add.container(0, 0); // üstte hızlı akan ince sis tülleri
    this.root.add([this.driftL, this.shadowL, this.floorL, this.puffL, this.wispL]);
    this.buildDrift();

    this.peeks = new Map(); // scoutId -> { patch, prog, lx, ly }
    this.patches = patchRects().map((r, i) => this.buildPatch(r, i));
    this.puffL.list.sort((a, b) => a.by - b.by);
    this.open = new Set();
    this.known = false; // ilk durum geldi mi (ilk açık parçalar animasyonsuz)
    this.shown = false; // sinematik bitti, bulutlar yerinde
    this.root.setVisible(false);
  }

  /** Yumuşak kenarlı sis lekesi dokusu (radyal geçiş). */
  makeBlob() {
    if (this.scene.textures.exists('fogblob')) return;
    const n = 256;
    const tex = this.scene.textures.createCanvas('fogblob', n, n);
    const g = tex.getContext();
    const grd = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    // Güneş alan bulutlarla uyumlu sıcak-atmosferik sis tabanı (ölü gri değil)
    grd.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grd.addColorStop(0.45, 'rgba(255, 255, 255, 0.95)');
    grd.addColorStop(0.75, 'rgba(255, 255, 255, 0.42)');
    grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, n, n);
    tex.refresh();
  }

  buildPatch(r, i) {
    const S = this.scene;
    const x0 = r.u0 * TW2;
    const x1 = r.u1 * TW2;
    const y0 = r.v0 * TH2;
    const y1 = r.v1 * TH2;
    const row = Math.floor(i / 3);
    const col = i % 3;
    const p = { i, r, row, col, x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, items: [] };
    const rnd = mulberry(1400 + i * 97);
    const edge = r.v1 === RIVER_V;
    const MUL = Phaser.BlendModes.MULTIPLY;
    const pick = (keys) => keys[Math.floor(rnd() * keys.length)];

    // 1) Taban (bulut denizinin vadileri): serin gri-mavi, benekli → üstteki güneşli tepeler öne çıkar
    const fs = 165;
    for (let y = y0 + 55; y <= y1 - (edge ? 135 : 45); y += fs * 0.78) {
      for (let x = x0 + 55; x <= x1 - 45; x += fs * 0.78) {
        const wave = edge ? Math.sin(x * 0.012 + i) * 38 : 0;
        const bx = x + (rnd() - 0.5) * 55;
        const by = y + wave + (rnd() - 0.5) * 45;
        const g = 228 + Math.floor(rnd() * 16);
        const b = S.add.image(bx, by, 'fogblob')
          .setScale(1.45 + rnd() * 0.35)
          .setTint(Phaser.Display.Color.GetColor(g - 2, Math.min(255, g + 5), Math.min(255, g + 6))); // çimen yansıması: dünyayla aynı renk ailesi
        this.floorL.add(b);
        p.items.push(this.item(b, 'floor', 0));
      }
    }

    // 1b) Nehir kıyısı: bulut kütlesinin gölgesi nehrin ve köprü başlarının üstüne yumuşakça düşer
    if (edge) {
      for (let x = x0 + 40; x <= x1 - 20; x += 120) {
        const sh = S.add.image(x + (rnd() - 0.5) * 40, y1 + 6 + Math.sin(x * 0.014 + i) * 14, 'fogblob')
          .setScale(1.25 + rnd() * 0.3, 0.42 + rnd() * 0.12)
          .setTint(0x86978e)
          .setAlpha(0.5)
          .setBlendMode(MUL);
        this.shadowL.add(sh);
        p.items.push(this.item(sh, 'shadow', 0));
      }
    }

    if (this.nVar) {
      // Kümülüs: iki tonlu ışık (üst güneşli sıcak beyaz, alt serin gölge) + arkasına temas gölgesi
      const addPuff = (px, py, sc, big, alpha = 1, groundShadow = true) => {
        const k = pick(this.puffKeys);
        const flip = rnd() < 0.5;
        const ph = rnd() * 6.283;
        if (groundShadow) {
          const sh = S.add.image(px + 52 * sc, py + 76 * sc, 'cloud_' + k)
            .setScale(sc * 1.08, sc * 0.68).setFlipX(flip).setTint(0x8fa597).setAlpha(0.45).setBlendMode(MUL);
          this.shadowL.add(sh);
          p.items.push(this.item(sh, 'shadow', 0));
        }
        const sy = sc * (0.88 + rnd() * 0.18);
        // temas gölgesi: bulutun hemen arkasında, biraz büyük ve aşağıda → arkadaki bulutta koyu bir kıvrım
        const ao = S.add.image(px + 8 * sc, py + 16 * sc, 'cloud_' + k)
          .setOrigin(0.5, 0.6).setScale(sc * 1.07, sy * 1.07).setFlipX(flip)
          .setTint(big ? 0xb3bfb8 : 0xc6d0ca).setAlpha(0.2 * alpha).setBlendMode(MUL);
        ao.by = py - 0.5;
        this.puffL.add(ao);
        p.items.push(this.item(ao, 'ao', ph));
        const w = 247 + Math.floor(rnd() * 8);
        const top = Phaser.Display.Color.GetColor(Math.min(255, w + 1), Math.min(255, w + 4), 255); // oyunun sıcak güneşi
        const bot = big ? 0xd8e0da : 0xe8eee8; // altlar çimenden yansıyan sıcak yeşilimsi gölge
        const c = S.add.image(px, py, 'cloud_' + k)
          .setOrigin(0.5, 0.6).setScale(sc, sy).setFlipX(flip)
          .setTint(top, top, bot, bot).setAlpha(alpha);
        c.by = py;
        this.puffL.add(c);
        p.items.push(this.item(c, 'puff', ph));
      };
      // Tül: yarı saydam, rüzgârla akan stratus şeridi
      const addWisp = (px, py, sc, alpha) => {
        const k = pick(this.wispKeys);
        const c = S.add.image(px, py, 'cloud_' + k)
          .setOrigin(0.5, 0.6).setScale(sc, sc * (0.7 + rnd() * 0.2)).setFlipX(rnd() < 0.5)
          .setAlpha(alpha);
        this.wispL.add(c);
        p.items.push(this.item(c, 'wisp', rnd() * 6.283));
      };

      // 2) MACRO kütleler: ızgara hissini yok eden büyük, komşu sınırlarına organik taşan ana bulutlar
      for (let y = y0 + 95; y <= y1 - (edge ? 95 : 55); y += 230) {
        for (let x = x0 + 110; x <= x1 - 90; x += 340) {
          addPuff(x + (rnd() - 0.5) * 130, y + (rnd() - 0.5) * 95, 1.45 + rnd() * 0.5, true, 1);
        }
      }
      // 3) MID tepeler: güneşe uzanan parlak kabarcıklar; boyları ve yoğunlukları düzensiz
      let rIdx = 0;
      for (let y = y0 + 115; y <= y1 - (edge ? 110 : 65); y += 175, rIdx++) {
        for (let x = x0 + 95 + (rIdx % 2) * 115; x <= x1 - 85; x += 255) {
          if (rnd() < 0.3) continue; // ara ara boşluk: vadiler görünür, düzgün halı hissi kırılır
          addPuff(x + (rnd() - 0.5) * 95, y + (rnd() - 0.5) * 70, 0.82 + rnd() * 0.46, false, 0.97);
        }
      }

      // 4) Kenar geçişi: nehir kıyısında kütle küçülen, dağılan, kopuk bulutçuklara ve tüllere dönüşür
      if (edge) {
        for (let x = x0 + 60; x <= x1 - 40; x += 175) {
          const cove = Math.sin(x * 0.015 + i * 2.1) * 30;
          addPuff(x + (rnd() - 0.5) * 70, y1 - 70 + cove, 0.6 + rnd() * 0.25, false, 0.92);
          if (rnd() < 0.55) addPuff(x + (rnd() - 0.5) * 90, y1 - 22 + cove, 0.32 + rnd() * 0.16, false, 0.62 + rnd() * 0.2, false);
        }
        for (let x = x0 + 35; x <= x1 - 25; x += 150) {
          // tek sıra şerit yerine dağınık: kimi kıyıya taşar, kimi kütlenin içinde kalır
          if (rnd() < 0.35) continue;
          addWisp(x + (rnd() - 0.5) * 90, y1 - 10 - rnd() * 70, 0.6 + rnd() * 0.45, 0.22 + rnd() * 0.16);
        }
      }
      // 5) Rüzgâr tülleri kütlenin üstünde akar (alçak katman hissi)
      for (let w = 0; w < 4; w++) {
        addWisp(x0 + 80 + rnd() * (x1 - x0 - 160), y0 + 70 + rnd() * (y1 - y0 - 140), 1.0 + rnd() * 0.45, 0.28 + rnd() * 0.16);
      }
    }
    return p;
  }

  /** Sahanın tamamında rüzgârla kayan yumuşak bulut gölgeleri (gökyüzünde görünmeyen yüksek bulutlar). */
  buildDrift() {
    const rnd = mulberry(77);
    this.drift = [];
    for (let k = 0; k < 6; k++) {
      const o = this.scene.add.image(0, 0, 'fogblob')
        .setScale(4.2 + rnd() * 2.2, 2.4 + rnd() * 1.2)
        .setTint(0x6f8176)
        .setAlpha(0.13 + rnd() * 0.06)
        .setBlendMode(Phaser.BlendModes.MULTIPLY);
      this.driftL.add(o);
      this.drift.push({ o, u: rnd(), y: (-30 + rnd() * 100) * TH2, sp: 0.55 + rnd() * 0.5 });
    }
  }

  item(o, kind, ph = 0) {
    return { o, kind, bx: o.x, by: o.y, sx: o.scaleX, sy: o.scaleY, a: o.alpha, ph };
  }

  /** Bulut katmanının konumu: üs/bölünmüş ekranda rakip dünyası, savaşta arenanın üst yarısı. */
  place(off) {
    if (this.root.x !== off.x || this.root.y !== off.y) this.root.setPosition(off.x, off.y);
  }

  /** İzci sınırda gözetleme yaparken hedef parçanın yakın bulutlarını canlı aralar */
  setScoutPeek(id, patchIdx, prog, worldX, worldY) {
    if (patchIdx < 0 || prog <= 0) {
      this.peeks.delete(id);
      return;
    }
    // Dünya koordinatını bulut katmanının yerel koordinatına çevir
    this.peeks.set(id, { patch: patchIdx, prog, lx: worldX - this.root.x, ly: worldY - this.root.y });
  }

  /** Sunucunun açık parça listesiyle eşitle; yeni açılan parçaların listesini döndürür. */
  sync(list) {
    const want = new Set(list || []);
    // yeni maç: sunucu sıfırladı → hepsini geri ört
    if ([...this.open].some((i) => !want.has(i))) {
      this.open.clear();
      this.peeks.clear();
      for (const p of this.patches) this.cover(p, false);
      if (this.shown) this.rollIn();
    }
    const fresh = [];
    for (const i of want) {
      if (this.open.has(i)) continue;
      this.open.add(i);
      fresh.push(i);
      this.reveal(this.patches[i], this.known && this.shown);
    }
    if (fresh.length) this.refreshBorders(this.known && this.shown);
    this.known = true;
    return fresh;
  }

  /**
   * Açılan parçaya komşu olan kapalı parçaların sert dikdörtgen tabanlarını (floor)
   * kenarlardan yumuşatır; böylece Lego küpü gibi keskin duvar oluşmaz.
   */
  refreshBorders(animate) {
    const T = this.scene.tweens;
    for (const p of this.patches) {
      if (p.gone) continue;
      const openL = p.col > 0 && this.open.has(p.i - 1);
      const openR = p.col < 2 && this.open.has(p.i + 1);
      const openU = p.row > 0 && this.open.has(p.i - 3);
      const openD = p.row < 3 && this.open.has(p.i + 3);
      if (!openL && !openR && !openU && !openD) continue;

      const margin = 135;
      for (const it of p.items) {
        if (it.kind !== 'floor') continue;
        let minEdge = Infinity;
        if (openL) minEdge = Math.min(minEdge, it.bx - p.x0);
        if (openR) minEdge = Math.min(minEdge, p.x1 - it.bx);
        if (openU) minEdge = Math.min(minEdge, it.by - p.y0);
        if (openD) minEdge = Math.min(minEdge, p.y1 - it.by);
        if (minEdge < margin) {
          const keep = Math.max(0.12, (minEdge / margin) * 0.75);
          const targetA = it.a * keep;
          // iki komşu art arda açılınca üst üste binen tween'ler çakışmasın; konum da kesin yerine otursun
          T.killTweensOf(it.o);
          if (animate) T.add({ targets: it.o, x: it.bx, y: it.by, alpha: targetA, scaleX: it.sx * 0.88, scaleY: it.sy * 0.88, duration: 700 });
          else it.o.setPosition(it.bx, it.by).setAlpha(targetA).setScale(it.sx * 0.88, it.sy * 0.88);
        }
      }
    }
  }

  cover(p, visible = true) {
    p.gone = false;
    for (const it of p.items) {
      this.scene.tweens.killTweensOf(it.o);
      it.o.setVisible(visible).setAlpha(it.a).setScale(it.sx, it.sy).setPosition(it.bx, it.by);
    }
  }

  /**
   * Parçayı aç: ortada bir delik açılır ve dışa yayılır (gecikme merkeze uzaklıkla). Önce gölgeler çekilir,
   * bulutlar rüzgâr yönünde sürüklenip yükselerek incelir ve buharlaşır, en son vadi tabanı erir.
   */
  reveal(p, animate) {
    p.gone = true;
    const T = this.scene.tweens;
    const half = Math.hypot(p.x1 - p.x0, p.y1 - p.y0) / 2;
    for (const it of p.items) {
      T.killTweensOf(it.o);
      if (!animate) {
        it.o.setVisible(false);
        continue;
      }
      const ax = it.bx - p.cx;
      const ay = it.by - p.cy;
      const d = Math.hypot(ax, ay) || 1;
      const wave = Math.min(1, d / half) * 650; // içten dışa açılma dalgası
      if (it.kind === 'shadow' || it.kind === 'ao') {
        T.add({ targets: it.o, alpha: 0, delay: wave * 0.6, duration: 520, onComplete: () => it.o.setVisible(false) });
        continue;
      }
      if (it.kind === 'floor') {
        T.add({ targets: it.o, alpha: 0, scaleX: it.sx * 1.15, scaleY: it.sy * 1.15, delay: 350 + wave + Math.random() * 200,
          duration: 1100, ease: 'Sine.easeInOut', onComplete: () => it.o.setVisible(false) });
        continue;
      }
      const wind = 120 + Math.random() * 110; // hâkim rüzgâr: sağa
      const out = 45 + Math.random() * 45;
      T.add({
        targets: it.o,
        x: it.o.x + wind + (ax / d) * out,
        y: it.o.y + (ay / d) * out * 0.6 - 45 - Math.random() * 30,
        scaleX: it.sx * 1.28,
        scaleY: it.sy * 1.12,
        alpha: 0,
        delay: wave + Math.random() * 180,
        duration: 1700 + Math.random() * 600,
        ease: 'Sine.easeInOut',
        onComplete: () => it.o.setVisible(false),
      });
    }
  }

  /** Maç açılışı: kapalı parçaların bulutları nehirden yukarı doğru yuvarlanarak gelir. */
  rollIn() {
    this.shown = true;
    this.root.setVisible(true);
    const T = this.scene.tweens;
    for (const p of this.patches) {
      if (p.gone) continue;
      for (const it of p.items) {
        T.killTweensOf(it.o);
        const v = it.by / TH2;
        const delay = Math.max(0, (RIVER_V - v) / (RIVER_V + 32)) * 1250 + Math.random() * 240;
        it.o.setVisible(true).setAlpha(0).setPosition(it.bx, it.by + 95).setScale(it.sx * 0.82, it.sy * 0.82);
        T.add({
          targets: it.o, alpha: it.a, y: it.by, scaleX: it.sx, scaleY: it.sy,
          delay, duration: 920 + Math.random() * 280, ease: 'Cubic.easeOut',
        });
      }
    }
    // rollIn tabanları tam opaklığa döndürdü: açık komşulara bakan kenarlar yeniden yumuşasın.
    // En geç biten rollIn tween'i ~2.7 sn (gecikme 1.49 + süre 1.2): ondan önce kesilirse lekeler havada kalır.
    this.scene.time.delayedCall(2800, () => this.refreshBorders(true));
  }

  /** Bulutlar sinematik bitmeden (veya yeniden bağlanınca) hemen yerinde. */
  showNow() {
    if (this.shown) return;
    this.shown = true;
    this.root.setVisible(true);
  }

  hide() {
    this.root.setVisible(false);
  }

  /**
   * Rüzgâr: kümülüsler yavaşça salınır ve nefes alır (temas gölgeleri birlikte), tüller sağa doğru sürekli
   * akar ve uçlarda belirip söner, sahadaki bulut gölgeleri kayar. İzci gözetlerken önündeki bulutlar aralanır.
   */
  update(time) {
    if (!this.root.visible) return;
    const t = time * 0.00022;
    // kayan gölgeler: u ekseninde sola-sağa sarar (−32..32 hücre)
    const span = 64 * TW2;
    for (const d of this.drift) {
      const f = (d.u + time * 0.0000042 * d.sp) % 1;
      d.o.setPosition(-span / 2 + f * span, d.y + Math.sin(time * 0.00007 + d.u * 9) * 40);
    }
    for (const p of this.patches) {
      if (p.gone) continue;
      let activePeek = null;
      for (const pk of this.peeks.values()) if (pk.patch === p.i) activePeek = pk;

      for (const it of p.items) {
        if (it.kind === 'floor' || it.kind === 'shadow' || this.scene.tweens.isTweening(it.o)) continue;
        let ox;
        let oy;
        let alphaMul = 1;
        let breathe = 1;
        if (it.kind === 'wisp') {
          // sürekli akış: 320 px yol, uçlarda yumuşak belirip sönme
          const R = 320;
          const fr = ((t * 0.9 + it.ph / 6.283) % 1 + 1) % 1;
          ox = (fr - 0.5) * R;
          oy = Math.sin(t * 1.4 + it.ph) * 6;
          alphaMul = Math.sin(fr * Math.PI);
        } else {
          ox = Math.sin(t + it.ph) * 11;
          oy = Math.cos(t * 0.7 + it.ph) * 4;
          breathe = 1 + Math.sin(t * 1.6 + it.ph) * 0.02;
        }

        if (activePeek) {
          const dx = it.bx - activePeek.lx;
          const dy = it.by - activePeek.ly;
          const dist = Math.hypot(dx, dy) || 1;
          const reach = 340;
          if (dist < reach) {
            const influence = (1 - dist / reach) * activePeek.prog;
            ox += (dx / dist) * influence * 48;
            oy += (dy / dist) * influence * 34;
            alphaMul *= 1 - influence * 0.48;
          }
        }
        it.o.x = it.bx + ox;
        it.o.y = it.by + oy;
        it.o.alpha = it.a * alphaMul;
        if (breathe !== 1) it.o.setScale(it.sx * breathe, it.sy * breathe);
      }
    }
  }
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

```

---

## 4. Sahneye bağlantı ve izci animasyonu (client/js/scene.js)

**İzci:** okçu sprite'ı (`archer_<takım>`) %94 boyutta kullanılır. Başının üstündeki altın hale onu normal
okçulardan ayırır. Sunucu 100 ms'de bir konum yollar; istemci yumuşak takip yapar (`k = dt·10`).
- **Yürürken:** ince takım halkası ve `walk` animasyonu.
- **Gözetlerken (`look`):**
  - izci bulut duvarına bakar ve hafifçe sağa-sola dürbün taraması yapar;
  - buluta doğru tarama yapan sarı görüş konisi ve ayak altında izometrik (2:1) 360° dolan altın kadran çizilir;
  - kadran 60 FPS akar ve sunucunun ilerleme yüzdesiyle senkron kalır.
- **Derinlik:** izci açık çimende durur. Komşu bulutların saçağı onu örtmesin diye nehrin karşısında `FOG_DEPTH + 10`
  derinlikte çizilir.
- **Üst kenar pusulası (`#scoutPip`, stil `style.css`):** izci ekran dışındayken belirir.
  - Kaynak tabelasının altında durur ve izcinin yatay hizasını izler.
  - Hangi izciyi izlediği sabittir, rozet izciler arasında zıplamaz.
  - Dokununca kamera izciye kayar (simge 🏰 olur); tekrar dokununca önceki görüşe döner.

### Eklenen metotlar

```js
  // ---------------------------------------------------------------- savaş sisi, gözcüler ve üst kenar pusulası
  // Üst kenar pusulası: izci ekran dışında (yukarıda) çalışırken ekranın üst kenarında, izcinin yatay
  // hizasında beliren yuvarlak altın rozet. Çevresinde gözetleme ilerlemesi dolar; dokununca kamera
  // izciye kayar, tekrar dokununca önceki görüşe döner. Stil: style.css (#scoutPip).
  ensureScoutPip() {
    if (this.scoutPip) return this.scoutPip;
    const el = document.createElement('button');
    el.id = 'scoutPip';
    el.type = 'button';
    el.setAttribute('aria-label', 'Gözcüye bak');
    el.innerHTML = '<svg viewBox="0 0 48 48"><circle class="bg" cx="24" cy="24" r="20"/>' +
      '<circle class="prog" cx="24" cy="24" r="20" stroke-dasharray="125.6" stroke-dashoffset="125.6"/></svg>' +
      '<span class="ico">🔭</span>';
    document.getElementById('app').appendChild(el);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', () => {
      const cam = this.cameras.main;
      if (this.peekReturn) {
        cam.pan(this.peekReturn.x, this.peekReturn.y, 420, 'Cubic.easeOut', true);
        this.peekReturn = null;
      } else if (this.pipTarget) {
        // midPoint bayat kalabilir: merkez kaydırmadan hesaplanır
        this.peekReturn = { x: cam.scrollX + cam.width / 2, y: cam.scrollY + cam.height / 2 };
        cam.pan(this.pipTarget.x, this.pipTarget.y, 480, 'Cubic.easeOut', true);
      }
    });
    this.scoutPip = el;
    return el;
  }

  /** Parça açıldı: zeminde genişleyen altın keşif halkası (yazı yok). */
  pulseRevealWave(patchIdx) {
    const p = this.fog.patches[patchIdx];
    if (!p) return;
    const wx = this.fog.root.x + p.cx;
    const wy = this.fog.root.y + p.cy;
    const g = this.add.graphics({ x: wx, y: wy }).setDepth(FOG_DEPTH + 15);
    g.lineStyle(4, patchIdx === TOWER_PATCH ? 0xffd34a : 0xfff0b8, 0.9);
    g.strokeEllipse(0, 0, 90, 45);
    this.tweens.add({
      targets: g, scaleX: 4.2, scaleY: 4.2, alpha: 0, duration: 850, ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
    // Kamera aşağıdaysa üst pusulayı kısa süre parlat ve hedefi yeni açılan bölge yap
    this.pipTarget = { x: wx, y: wy };
    this.pipFlashUntil = this.time.now + 3200;
  }

  syncFog(s) {
    const me = store.myTeam;
    const fresh = this.fog.sync(s.fog?.[me]);
    const live = fresh.length && this.fog.shown && this.mode !== 'cine';
    // bulut altındaki rakip yapıları/askerleri gizli; yeni açılanlar parlayarak belirir
    const threats = this.barriers.fogMask(this.fog.open, me, patchAt, !!live);
    for (const [key, u] of this.units) {
      if (key[0] !== 'n') continue;
      const pi = patchAt(u.tx ?? u.cx, u.ty ?? u.cy);
      u.c.setVisible(pi < 0 || this.fog.open.has(pi));
    }
    // açılan parçada rakip savunması varsa pusula 2 sn kırmızı-kehribar kılıçla uyarır
    if (live && threats > 0) this.pipDangerUntil = this.time.now + 2000;
    if (live) {
      for (const idx of fresh) this.pulseRevealWave(idx);
      // Tekrarlayan "bölge açtı" yazısı yok; yalnız Rakip Kulesi açıldığında vurgu yapılır
      if (fresh.includes(TOWER_PATCH)) store.banner?.('RAKİP KULESİ GÖRÜNDÜ!', '#ffd34a');
    }

    const seen = new Set();
    for (const [id, x, y, look, patch = -1, prog = 0, lx = x, ly = y] of s.scouts?.[me] || []) {
      seen.add(id);
      let sc = this.scouts.get(id);
      if (!sc) sc = this.makeScout(id, me, x, y);
      sc.tx = x;
      sc.ty = y;
      const wasLook = sc.look;
      sc.look = !!look;
      sc.patch = patch;
      sc.lx = lx;
      sc.ly = ly;
      if (!sc.look) sc.prog = 0;
      else if (!wasLook) sc.prog = prog / 100;
      else sc.serverProg = prog / 100;
    }
    for (const [id, sc] of this.scouts) {
      if (seen.has(id)) continue;
      this.scouts.delete(id);
      this.fog.setScoutPeek(id, -1, 0, 0, 0);
      this.tweens.add({ targets: sc.c, alpha: 0, duration: 300, onComplete: () => sc.c.destroy() });
    }
  }

  makeScout(id, team, x, y) {
    const kind = 'archer_' + team;
    const u = store.manifest.units[kind];
    // Dinamik çizim katmanı: taban halkası, 360° dolan keşif kadranı ve tarama yapan görüş konisi
    const hud = this.add.graphics();
    const spr = this.add.sprite(0, 0, 'u_' + kind, UnitArt.firstFrame(kind))
      .setOrigin(u.ax / u.fw, u.ay / u.fh)
      .setScale((1 / u.k) * 0.94);
    // Normal okçudan ayıran sıcak altın meşale/pusula halesi
    const badge = this.add.circle(0, -54, 4.5, 0xffd34a, 0.95).setStrokeStyle(1.5, 0x1a1005);
    const c = this.add.container(0, 0, [hud, spr, badge]).setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 300 });
    const sc = {
      id, team, kind, c, spr, hud, badge,
      x, y, tx: x, ty: y, lx: x, ly: y,
      look: false, patch: -1, prog: 0, serverProg: 0,
      anim: '', face: { x: -1, y: -1 },
    };
    this.scouts.set(id, sc);
    return sc;
  }

  tickScouts(dt) {
    const pip = this.ensureScoutPip();
    let leadScout = null;

    for (const sc of this.scouts.values()) {
      const dx = sc.tx - sc.x;
      const dy = sc.ty - sc.y;
      const d = Math.hypot(dx, dy);
      const k = Math.min(1, dt * 10);
      sc.x += dx * k;
      sc.y += dy * k;

      const moving = d > 0.025 && !sc.look;
      if (moving) {
        sc.face = { x: dx, y: dy };
      } else if (sc.look) {
        // Sınırda dururken bulut duvarının içine bak + hafif sağ-sol dürbün taraması
        const baseAngle = Math.atan2(sc.ly - sc.y, sc.lx - sc.x);
        const sweep = Math.sin(this.time.now * 0.0032 + sc.id) * 0.35;
        sc.face = { x: Math.cos(baseAngle + sweep), y: Math.sin(baseAngle + sweep) };
        // 60 FPS pürüzsüz keşif dolumu (6.5 sn sunucu süresiyle senkron)
        sc.prog = Math.min(1, Math.max(sc.prog + dt / 6.5, (sc.serverProg || 0) * 0.85 + sc.prog * 0.15));
      }

      const front = sc.face.x + sc.face.y >= 0 ? 'front' : 'back';
      const anim = UnitArt.key(sc.kind, moving ? 'walk' : 'idle', front);
      if (anim && anim !== sc.anim) {
        sc.anim = anim;
        sc.spr.play(anim);
      }
      UnitArt.flip(sc.spr, sc.face.x - sc.face.y > 0);

      const p = wpt(OFF.own, sc.x, sc.y);
      const lookPt = wpt(OFF.own, sc.lx, sc.ly);

      // Görüş konisi + izometrik 360° keşif kadranı
      sc.hud.clear();
      if (sc.look) {
        // 1) Buluta doğru uzanan tarayıcı görüş huzmesi (izometrik açıda)
        const screenAng = Math.atan2(lookPt.y - p.y, lookPt.x - p.x) + Math.sin(this.time.now * 0.0032 + sc.id) * 0.26;
        const coneLen = 88;
        const spread = 0.34;
        sc.hud.fillStyle(0xffe27a, 0.16);
        sc.hud.beginPath();
        sc.hud.moveTo(0, 0);
        sc.hud.lineTo(Math.cos(screenAng - spread) * coneLen, Math.sin(screenAng - spread) * coneLen * 0.65);
        sc.hud.lineTo(Math.cos(screenAng + spread) * coneLen, Math.sin(screenAng + spread) * coneLen * 0.65);
        sc.hud.closePath();
        sc.hud.fillPath();

        // 2) Ayak altında izometrik (2:1 basık) 360° dolan altın keşif kadranı
        sc.hud.save();
        sc.hud.scaleCanvas(1, 0.5);
        sc.hud.lineStyle(4, 0x000000, 0.45).strokeCircle(0, 0, 26);
        sc.hud.lineStyle(3.5, 0xffd34a, 0.98);
        sc.hud.beginPath();
        sc.hud.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + sc.prog * Math.PI * 2, false);
        sc.hud.strokePath();
        sc.hud.restore();

        sc.badge.setVisible(true).setScale(1 + Math.sin(this.time.now * 0.01) * 0.18);
        this.fog.setScoutPeek(sc.id, sc.patch, sc.prog, p.x, p.y);
        sc.wp = p;
      } else {
        // Yürürken ince takım halkası
        sc.hud.lineStyle(2.5, TEAM_HEX[sc.team], 0.85).strokeEllipse(0, 0, 42, 21);
        sc.badge.setVisible(true).setScale(0.85);
        this.fog.setScoutPeek(sc.id, -1, 0, 0, 0);
        sc.wp = p;
      }

      // İzci açık çimende durur; komşu kapalı parçanın kenar saçağı üstünü örtmesin diye FOG_DEPTH + 10
      const across = sc.x + sc.y < 36 - 2 * SHIFT + 1.5;
      sc.c.setPosition(p.x, p.y).setDepth(across ? FOG_DEPTH + 10 : sc.x + sc.y + 0.3);
      sc.c.setVisible(this.mode === 'base');
    }

    // Pusulanın izlediği izci yapışkandır (rozet izciler arasında zıplamaz): o izci kalktıysa
    // gözetleyen izcilerden en ilerlemişi, yoksa ilk izci seçilir.
    if (!this.scouts.has(this.pipLeadId)) {
      let best = null;
      for (const sc of this.scouts.values()) if (!best || (sc.look && (!best.look || sc.prog > best.prog))) best = sc;
      this.pipLeadId = best ? best.id : null;
    }
    const lead = this.scouts.get(this.pipLeadId);
    if (lead && lead.wp) leadScout = { sc: lead, p: lead.wp };

    // Üst Ekran Kenarı Keşif Pusulası: gözcü ekranın üstünde (kamera dışında) çalışırken görünür
    const cam = this.cameras.main;
    if (this.peekReturn) {
      // Oyuncu 🏰'ye basmadan parmağıyla üssüne döndüyse 'geri dön' kilidi kendiliğinden kalkar.
      // Önce uzaklaşmış olmak şart: yoksa 🔭'a basıldığı karede (kamera henüz kalkmamışken) hemen silinirdi.
      const d = Math.hypot(cam.scrollX + cam.width / 2 - this.peekReturn.x, cam.scrollY + cam.height / 2 - this.peekReturn.y);
      if (d > 420) this.peekReturn.away = true;
      else if (this.peekReturn.away && d < 160) this.peekReturn = null;
    }
    const flashing = this.pipFlashUntil && this.time.now < this.pipFlashUntil;
    const danger = this.pipDangerUntil && this.time.now < this.pipDangerUntil;
    const activeWorld = leadScout ? leadScout.p : (flashing ? this.pipTarget : null);
    const offscreen = activeWorld && !cam.worldView.contains(activeWorld.x, activeWorld.y);

    // yalnız hedef ekran dışındayken ya da 'geri dön' modunda (izci kampa dönüp silinse bile 🏰 kalır)
    if (this.mode === 'base' && ((activeWorld && offscreen) || this.peekReturn)) {
      if (leadScout) this.pipTarget = { x: leadScout.p.x, y: leadScout.p.y };
      const refPt = activeWorld || this.peekReturn;
      const relX = Phaser.Math.Clamp((refPt.x - cam.worldView.x) / cam.worldView.width, 0.14, 0.86);
      pip.style.left = (relX * 100).toFixed(1) + '%';
      const pct = leadScout && leadScout.sc.look ? leadScout.sc.prog : (flashing ? 1 : 0);
      pip.querySelector('.prog').style.strokeDashoffset = (125.6 * (1 - pct)).toFixed(1);
      pip.querySelector('.ico').textContent = this.peekReturn ? '🏰' : danger ? '⚔️' : '🔭';
      pip.classList.toggle('flash', !!flashing && !danger);
      pip.classList.toggle('danger', !!danger && !this.peekReturn);
      pip.classList.add('on');
    } else {
      pip.classList.remove('on');
      if (this.mode !== 'base') this.peekReturn = null;
    }
  }
```

Pusula stili (`client/style.css`):

```css
/* ---- Gözcü üst kenar pusulası (kutusuz yüzen madalyon; scene.js ensureScoutPip) ---- */
#scoutPip {
  position: absolute; top: calc(max(10px, env(safe-area-inset-top)) + 62px); left: 50%; /* kaynak tabelasının altında */
  width: 44px; height: 44px; padding: 0; border: 0; background: none; cursor: pointer; z-index: 25;
  transform: translate(-50%, -70px); opacity: 0; pointer-events: none;
  transition: transform .28s cubic-bezier(.3,1.4,.5,1), opacity .22s, left .25s ease-out;
}
#scoutPip.on { transform: translate(-50%, 0); opacity: 1; pointer-events: auto; }
#scoutPip.on:active { transform: translate(-50%, 2px) scale(.92); }
#scoutPip svg { width: 44px; height: 44px; transform: rotate(-90deg); filter: drop-shadow(0 4px 8px rgba(0,0,0,.6)); }
#scoutPip .bg { fill: rgba(24,20,14,.88); stroke: rgba(255,215,110,.45); stroke-width: 2.5; }
#scoutPip .prog { fill: none; stroke: #ffd34a; stroke-width: 3.5; stroke-linecap: round; transition: stroke-dashoffset .12s linear; }
#scoutPip.flash .bg { stroke: #fff; fill: rgba(65,48,14,.95); }
#scoutPip .ico { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 18px; }
#scoutPip.danger .bg { fill: rgba(70,16,8,.95); stroke: #ff7a3c; }
#scoutPip.danger .prog { stroke: #ff7a3c; }
#scoutPip.danger { animation: pipDanger .5s ease-in-out 4 alternate; }
@keyframes pipDanger { to { filter: drop-shadow(0 0 10px rgba(255,110,50,.9)); } }
#app.cine #scoutPip { opacity: 0; pointer-events: none; }
```

### Bağlantı noktaları

Import ve preload:

```js
import { FogLayer, FOG_DEPTH, TOWER_PATCH, patchAt } from './fog.js';

// preload()
FogLayer.preload(this, M);
```

create():

```js
this.fog = new FogLayer(this, store.manifest); // rakip yarıyı örten bulutlar
    this.scouts = new Map(); // kendi gözcülerin (izci seferleri)
```

intro(): sinematikte bulutlar gizli, bitince `rollIn`:

```js
    this.setMode('cine');
    this.fog.hide();
    this.fog.shown = false;
    document.getElementById('app').classList.add('cine');
    // ...
      this.jumpBase();
      // kendi yarına inince köprüden yukarısı bulutlarla kaplanır
      this.time.delayedCall(150, () => this.fog.rollIn());
    };
```

update(): her karede konum (üste rakip dünyası, savaşta arena), görünürlük, salınım ve izciler:

```js
    this.fog.place(this.mode === 'arena' ? OFF.arena : OFF.enemy);
    if (this.mode === 'cine') this.fog.hide();
    else if (!this.fog.shown) this.fog.showNow();
    this.fog.update(time);
    this.tickScouts(Math.min(0.1, delta / 1000));
```

Durum her geldiğinde: `this.syncFog(s);` (`barriers.update(s)`'den hemen sonra).

---

## 5. Sunucu: parçalar, gözcü seferleri, açılma

### server/fog.js (tam)

```js
// Kule İttifakı — SAVAŞ SİSİ ve SINIR BOYU ZİNCİRLEME GÖZCÜ ROTALARI
//
// Rakip yarı saha 12 bulut parçasıyla örtülüdür: ekran hizalı 3 sütun × 4 satır (u = x − y yatay,
// v = x + y dikey; nehir v = 36). Koordinatlar oyuncunun bakış çerçevesindedir (rakip kulesi 7,7).
// İzci bulutun içine/üstüne girmez: köprüden geçer, çimenin bittiği sis sınırında durup gözetler,
// parça açılınca kampa dönmeden açık çimenin içinden bir sonraki kapalı parçanın sınırına geçer.
// Yürüyüş rotası yalnız açık parçalar ve köprülerden geçer (Dijkstra). İki komşu açık parça her zaman
// dışbükey bir dikdörtgen oluşturur; bu yüzden düz çizgiler kapalı bulutun üstüne basmaz.
const COLS = [[-24, -8], [-8, 8], [8, 24]];
const ROWS = [[-32, -8.5], [-8.5, 6], [6, 20.5], [20.5, 34.75]];

const PATCHES = [];
for (let r = 0; r < ROWS.length; r++) {
  for (let c = 0; c < COLS.length; c++) {
    const [u0, u1] = COLS[c];
    const [v0, v1] = ROWS[r];
    const uc = (u0 + u1) / 2;
    const vc = (v0 + v1) / 2;
    PATCHES.push({
      i: PATCHES.length, r, c, u0, u1, v0, v1, uc, vc,
      x: (uc + vc) / 2, y: (vc - uc) / 2,
    });
  }
}

const ORDER = [9, 11, 10, 6, 8, 3, 5, 0, 2, 1, 4, 7];
const TOWER_PATCH = 7;
const SHIFT = 22;

// Katman kilidi: 0 = nehir kıyısı ve kanatlar, 1 = kule arkası (4), 2 = rakip kulesi (7 - her zaman en son)
const GATE = { 9: 0, 11: 0, 10: 0, 6: 0, 8: 0, 3: 0, 5: 0, 0: 0, 2: 0, 1: 0, 4: 1, 7: 2 };

function uvToOwn(u, v) {
  return { x: (u + v) / 2 - SHIFT, y: (v - u) / 2 - SHIFT };
}
function ownToUv(pt) {
  return { u: pt.x - pt.y, v: pt.x + pt.y + 2 * SHIFT };
}
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Köprü düğümleri: Güney (kendi kıyımız) ve Kuzey (rakip kıyıda bulutun hemen önündeki çimen şeridi)
const BRIDGE_NODES = [
  { patch: 9, s: uvToOwn(-10, 38.8), n: uvToOwn(-10, 34.55) }, // Sol köprü -> Parça 9 sınırı
  { patch: 11, s: uvToOwn(10, 38.8), n: uvToOwn(10, 34.55) }, // Sağ köprü -> Parça 11 sınırı
];

function patchAtUv(u, v) {
  for (const p of PATCHES) if (u >= p.u0 && u < p.u1 && v >= p.v0 && v < p.v1) return p.i;
  return -1;
}

/** Bakış çerçevesindeki (x, y) noktasının parçası (yoksa -1). */
function patchAt(x, y) {
  return patchAtUv(x - y, x + y);
}

function orthoNeighbors(i) {
  const p = PATCHES[i];
  const out = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = p.r + dr;
    const nc = p.c + dc;
    if (nr >= 0 && nr < 4 && nc >= 0 && nc < 3) out.push(nr * 3 + nc);
  }
  return out;
}

/** Açık `src` parçasının içinden kapalı `target` parçasının sınırına bakan güvenli gözetleme noktası */
function borderVantage(srcIdx, targetIdx) {
  const s = PATCHES[srcIdx];
  const t = PATCHES[targetIdx];
  let u = t.uc;
  let v = t.vc;
  if (s.r === t.r + 1) v = t.v1 + 1.45; // Güneyden kuzeydeki buluta bakış
  else if (s.r === t.r - 1) v = t.v0 - 1.45; // Kuzeyden güneydeki buluta bakış
  else if (s.c === t.c - 1) u = t.u0 - 1.75; // Soldan sağdaki buluta bakış
  else if (s.c === t.c + 1) u = t.u1 + 1.75; // Sağdan soldaki buluta bakış
  return { stand: uvToOwn(u, v), lookAt: uvToOwn(t.uc, t.vc) };
}

/**
 * Sadece AÇIK parçalar ve köprüler üzerinden güvenli yürüyüş rotası (Dijkstra).
 * İzci asla kapalı bulutların üstünden geçmez.
 */
function safeRoute(fromPos, goalPos, goalHostPatch, openSet) {
  // Düğümler: 0..11 = açık parça merkezleri, 12=SolKuzey, 13=SolGüney, 14=SağKuzey, 15=SağGüney, 16=START, 17=GOAL
  const pts = new Array(18).fill(null);
  for (let i = 0; i < 12; i++) if (openSet.has(i)) pts[i] = uvToOwn(PATCHES[i].uc, PATCHES[i].vc);
  pts[12] = BRIDGE_NODES[0].n;
  pts[13] = BRIDGE_NODES[0].s;
  pts[14] = BRIDGE_NODES[1].n;
  pts[15] = BRIDGE_NODES[1].s;
  pts[16] = { x: fromPos.x, y: fromPos.y };
  pts[17] = { x: goalPos.x, y: goalPos.y };

  const adj = Array.from({ length: 18 }, () => []);
  const link = (a, b) => {
    if (!pts[a] || !pts[b]) return;
    const w = dist(pts[a], pts[b]);
    adj[a].push([b, w]);
    adj[b].push([a, w]);
  };

  // Açık komşu parçalar arası bağlantılar (+ 2x2 açık köşelerde çapraz geçiş)
  for (let i = 0; i < 12; i++) {
    if (!openSet.has(i)) continue;
    for (const nb of orthoNeighbors(i)) if (nb > i && openSet.has(nb)) link(i, nb);
    const p = PATCHES[i];
    for (const [dr, dc] of [[1, 1], [1, -1]]) {
      const nr = p.r + dr;
      const nc = p.c + dc;
      if (nr < 4 && nc >= 0 && nc < 3) {
        const diag = nr * 3 + nc;
        if (openSet.has(diag) && openSet.has(p.r * 3 + nc) && openSet.has(nr * 3 + p.c)) link(i, diag);
      }
    }
  }

  // Köprü bağlantıları
  link(12, 13);
  link(14, 15);
  link(13, 15);
  if (openSet.has(9)) link(9, 12);
  if (openSet.has(11)) link(11, 14);

  // START (16) bağlantısı
  const fUv = ownToUv(fromPos);
  let curP = -1;
  if (fUv.v > 35.4) {
    link(16, 13);
    link(16, 15); // Kendi yakamızdayız
  } else {
    curP = patchAtUv(fUv.u, fUv.v);
    if (curP >= 0 && openSet.has(curP)) {
      link(16, curP);
      // Komşu açık dikdörtgenlerin birleşimi dışbükeydir: merkeze geri dönmeden doğrudan geçebilir
      for (const nb of orthoNeighbors(curP)) if (openSet.has(nb)) link(16, nb);
    } else {
      link(16, dist(fromPos, pts[12]) < dist(fromPos, pts[14]) ? 12 : 14);
    }
  }

  // GOAL (17) bağlantısı
  if (goalHostPatch === 'bridge9') link(17, 12);
  else if (goalHostPatch === 'bridge11') link(17, 14);
  else if (goalHostPatch === 'own') {
    link(17, 13);
    link(17, 15);
    if (fUv.v > 35.4) link(16, 17); // zaten kendi kıyımızdaysak doğrudan kampa
  } else if (typeof goalHostPatch === 'number' && openSet.has(goalHostPatch)) {
    link(17, goalHostPatch);
    // Aynı veya bitişik açık parçadaysak ara merkeze uğramadan dümdüz sınıra yürü
    if (curP === goalHostPatch || (curP >= 0 && orthoNeighbors(curP).includes(goalHostPatch))) {
      link(16, 17);
    }
  }

  // Dijkstra en kısa rota
  const d = new Array(18).fill(Infinity);
  const prev = new Array(18).fill(-1);
  const vis = new Array(18).fill(false);
  d[16] = 0;
  for (let step = 0; step < 18; step++) {
    let u = -1;
    for (let i = 0; i < 18; i++) if (!vis[i] && d[i] < (u < 0 ? Infinity : d[u])) u = i;
    if (u < 0 || u === 17) break;
    vis[u] = true;
    for (const [v, w] of adj[u]) {
      if (d[u] + w < d[v]) {
        d[v] = d[u] + w;
        prev[v] = u;
      }
    }
  }
  if (!isFinite(d[17])) return null;

  const path = [];
  for (let cur = 17; cur !== -1; cur = prev[cur]) {
    const pt = pts[cur];
    if (!path.length || dist(path[path.length - 1], pt) > 0.15) path.push({ x: pt.x, y: pt.y });
  }
  path.reverse();
  return { path, totalDist: d[17] };
}

/**
 * İzci için sıradaki en yakın sınır hedefini ve güvenli yürüyüş rotasını seçer.
 * Kuleye dönmez; bulunduğu noktadan doğrudan komşu bulut sınırına zincirleme geçer.
 * Açık katman (GATE) meşgul parçalara bakılmaksızın TÜM kapalı parçalardan hesaplanır: başka izci kilidi
 * delip rakip kulesini erken açamaz. O katmanda boş hedef kalmadıysa izci aynı parçanın başka bir sınırına
 * gidip ortak gözetleme yapar (avoidPts: diğer izcilerin durduğu noktalar; üst üste binmesinler).
 */
function nextScoutPlan(fromPos, openSet, busySet, avoidPts = []) {
  let unlockedGate = Infinity;
  for (let i = 0; i < 12; i++) {
    if (!openSet.has(i) && GATE[i] < unlockedGate) unlockedGate = GATE[i];
  }
  if (!isFinite(unlockedGate)) return null;

  const crowd = (stand) => (avoidPts.some((ap) => dist(ap, stand) < 1.5) ? 25 : 0);
  const collect = (ignoreBusy) => {
    const list = [];
    for (let target = 0; target < 12; target++) {
      if (openSet.has(target) || GATE[target] !== unlockedGate) continue;
      if (!ignoreBusy && busySet.has(target)) continue;

      // 1) Köprü başından doğrudan gözetlenebilen kıyı parçaları (9 ve 11)
      for (const bn of BRIDGE_NODES) {
        if (bn.patch === target) {
          const p = PATCHES[target];
          const route = safeRoute(fromPos, bn.n, target === 9 ? 'bridge9' : 'bridge11', openSet);
          if (route) list.push({ target, lookAt: uvToOwn(p.uc, p.vc), path: route.path, totalDist: route.totalDist + crowd(bn.n) });
        }
      }
      // 2) Açık bir komşunun sınırından gözetlenebilen parçalar
      for (const src of orthoNeighbors(target)) {
        if (!openSet.has(src)) continue;
        const { stand, lookAt } = borderVantage(src, target);
        const route = safeRoute(fromPos, stand, src, openSet);
        if (route) list.push({ target, lookAt, path: route.path, totalDist: route.totalDist + crowd(stand) });
      }
    }
    return list;
  };

  // Önce boş hedef ara; kalmadıysa aynı katmandaki parçaya ortak gözetlemeye git
  let pool = collect(false);
  if (!pool.length) pool = collect(true);
  if (!pool.length) return null;

  pool.sort((x, y) => x.totalDist - y.totalDist);
  const best = pool[0];
  return { patch: best.target, path: best.path, lookAt: best.lookAt };
}

/** Tüm bulutlar açıldığında izciyi bulunduğu yerden köprü üzerinden kampa döndürür */
function homePath(fromPos, campPos, openSet) {
  const route = safeRoute(fromPos, campPos, 'own', openSet);
  return route ? route.path : [{ ...fromPos }, { ...campPos }];
}

module.exports = { PATCHES, ORDER, TOWER_PATCH, SHIFT, patchAt, nextScoutPlan, homePath };

```

### server/game.js: ayarlar ve kamp

```js
const FOG = require('./fog');

// CONFIG
  scoutSpeed: 2.35, // dikkatli keşif koşusu (hücre/sn)
  scoutLook: 6.5, // bulut sınırında gözetleme süresi (sn) — sonunda parça açılır
  scoutPause: 0.65, // parça açıldıktan sonra yeni sınıra koşmadan önce kısa soluklanma
  scoutRest: 2.0, // tüm harita bittiğinde kampa dönüş molası

// CAMPS
  15: { kind: 'scout', cost: 8, hp: 450 },
```

### server/game.js: sis ve sefer metotları

**Sefer durumları:**
- `go`: güvenli rota boyunca sınıra yürür.
- `look`: `scoutLook` = 6.5 sn gözetler; sonunda parça açılır.
- `pause`: 0.65 sn soluklanır, sonra `chainScout` bir sonraki sınırı seçer.
- `home`: hiç parça kalmayınca kampa dönülür.

Hedef parça başka yoldan (örneğin savaşta) açılırsa izci hemen yeni sınıra yönelir. Aynı anda iki izci aynı parçaya
gitmez. Savaş başlayınca ve yeni turda yoldaki izciler kampa çekilir.

```js
  // Savaş sisi: her takımın rakip yarıda açtığı bulut parçaları (maç boyu kalır)
  resetFog() {
    this.fog = { red: new Set(), blue: new Set() };
    this.scouts = { red: [], blue: [] };
  }

  revealPatch(team, i) {
    if (i < 0 || this.fog[team].has(i)) return;
    this.fog[team].add(i);
  }

  /** İzciye bulunduğu yerden bir sonraki bulut sınırını ata; kalmadıysa kampa döndür. */
  chainScout(team, sc) {
    const others = this.scouts[team].filter((o) => o !== sc && o.patch >= 0);
    const busy = new Set(others.map((o) => o.patch));
    const avoidPts = others.map((o) => o.path[o.path.length - 1]).filter(Boolean);
    const plan = FOG.nextScoutPlan({ x: sc.x, y: sc.y }, this.fog[team], busy, avoidPts);
    if (plan) {
      sc.patch = plan.patch;
      sc.path = plan.path;
      sc.lookAt = plan.lookAt;
      sc.seg = 0;
      sc.state = sc.path.length <= 1 ? 'look' : 'go';
      sc.t = sc.state === 'look' ? CONFIG.scoutLook : 0;
      return;
    }
    // Açılacak yeni parça kalmadı -> güvenli yoldan kendi kampına dön
    const [cx, cy] = sc.camp.split(',').map(Number);
    sc.patch = -1;
    sc.path = FOG.homePath({ x: sc.x, y: sc.y }, { x: cx + 1.5, y: cy + 1.5 }, this.fog[team]);
    sc.seg = 0;
    sc.state = 'home';
  }

  /** Gözcü seferleri: sınıra yürü (go) → sisi gözetle ve aç (look) → diğer sınıra geç (pause -> go) */
  updateScouts(team, dt) {
    const list = this.scouts[team];
    for (let i = list.length - 1; i >= 0; i--) {
      const sc = list[i];

      // Hedef parça bu sırada başka şekilde açıldıysa vakit kaybetmeden sıradaki sınıra yönel
      if (sc.patch >= 0 && this.fog[team].has(sc.patch) && sc.state !== 'pause') {
        this.chainScout(team, sc);
      }

      if (sc.state === 'look') {
        // Ortak gözetleme: aynı parçaya bakan izcilerin kadranları eşit dolar, ikisi birlikte %55 daha hızlı açar
        const partners = list.filter((o) => o !== sc && o.state === 'look' && o.patch === sc.patch);
        for (const p of partners) sc.t = Math.min(sc.t, p.t);
        sc.t -= dt * (1 + partners.length * 0.55);
        if (sc.t <= 0) {
          this.revealPatch(team, sc.patch);
          for (const p of partners) {
            p.state = 'pause';
            p.t = CONFIG.scoutPause;
          }
          sc.state = 'pause';
          sc.t = CONFIG.scoutPause;
        }
        continue;
      }

      if (sc.state === 'pause') {
        sc.t -= dt;
        if (sc.t <= 0) this.chainScout(team, sc);
        continue;
      }

      // 'go' (yeni sınıra gidiş) veya 'home' (tüm harita bitince kampa dönüş) — her ikisi de ileri yönlü
      let step = CONFIG.scoutSpeed * dt;
      while (step > 0) {
        const goal = sc.path[sc.seg + 1];
        if (!goal) {
          if (sc.state === 'go') {
            sc.state = 'look';
            sc.t = CONFIG.scoutLook;
          } else {
            list.splice(i, 1);
            this.teams[team].campT.set(sc.camp, CONFIG.scoutRest);
          }
          break;
        }
        const dx = goal.x - sc.x;
        const dy = goal.y - sc.y;
        const d = Math.hypot(dx, dy);
        if (d <= step) {
          sc.x = goal.x;
          sc.y = goal.y;
          step -= d;
          sc.seg++;
        } else {
          sc.x += (dx / d) * step;
          sc.y += (dy / d) * step;
          step = 0;
        }
      }
    }
  }

  /** Bu kamptan yeni izci: en yakın sınır planıyla çıkar (kampı başına tek izci). */
  sendScout(team, k) {
    if (this.scouts[team].some((sc) => sc.camp === k)) return true;
    const others = this.scouts[team].filter((sc) => sc.patch >= 0);
    const busy = new Set(others.map((sc) => sc.patch));
    const avoidPts = others.map((sc) => sc.path[sc.path.length - 1]).filter(Boolean);
    const [x, y] = k.split(',').map(Number);
    const from = { x: x + 1.5, y: y + 1.5 };
    const plan = FOG.nextScoutPlan(from, this.fog[team], busy, avoidPts);
    if (!plan) return false;
    const immediate = plan.path.length <= 1;
    this.scouts[team].push({
      id: this.nextId++, camp: k, patch: plan.patch, path: plan.path,
      lookAt: plan.lookAt, seg: 0, x: from.x, y: from.y,
      state: immediate ? 'look' : 'go', t: immediate ? CONFIG.scoutLook : 0,
    });
    return true;
  }
```

Hazırlık döngüsünde (`updatePrep`, kamp sayaçları):

```js
        if (C.kind === 'scout') {
          // sefer sürerken sayaç durur; dönüşte scoutRest kadar bekler
          if (this.scouts[team].some((sc) => sc.camp === k)) T.campT.set(k, 0.5);
          else T.campT.set(k, this.sendScout(team, k) ? 0.5 : 2);
        }
      // ... kamp döngüsünden sonra:
      this.updateScouts(team, dt);
```

Savaşta askerin girdiği parça (`updateBattle` başı; mavi takımın bakış çerçevesi `36 − x`):

```js
      if (u.hp > 0) {
        const v = u.team === 'red' ? u : { x: 36 - u.x, y: 36 - u.y }; // takımın bakış çerçevesi
        // Bastığı nokta + nehrin karşısına doğru doğal görüş (~2.5 hücre): köprüdeki okçu buluta kör atmaz
        for (const [ox, oy] of SIGHT) {
          const px = v.x + ox;
          const py = v.y + oy;
          if (px + py < 34.75) this.revealPatch(u.team, FOG.patchAt(px, py));
        }
      }
    }
```

Yayın (`broadcast`): `fog[takım]` açık parça listesi, `scouts[takım]` = `[id, x, y, gözetliyor(1/0), parça, ilerleme 0..100, bakılan nokta x, y]`:

```js
fog[t] = [...this.fog[t]];
      // [id, x, y, gözetliyor(1/0), parça, ilerleme 0..100, bakılan nokta x, y]
      scouts[t] = this.scouts[t].map((sc) => {
        const looking = sc.state === 'look' ? 1 : 0;
        const prog = looking ? Math.max(0, Math.min(100, Math.round((1 - sc.t / CONFIG.scoutLook) * 100))) : 0;
        const lx = sc.lookAt ? sc.lookAt.x : sc.x;
        const ly = sc.lookAt ? sc.lookAt.y : sc.y;
        return [sc.id, r2(sc.x), r2(sc.y), looking, sc.patch, prog, r2(lx), r2(ly)];
      });
```

---

## 6. Gözcü kampı modeli ve kartı

Model, [art/world/camps.py](../art/world/camps.py) içinde:
- yüksek ahşap gözetleme kulesi: eğik direkler, çapraz destekler, korkuluklu platform, takım renginde sivri çatı ve bayrak;
- dürbünlü nöbetçi ve ön yüzde merdiven;
- harita masası (üstünde harita ve taşlar), işaret ateşi mangalı, sandık ve fıçı.

```python
# ---------------------------------------------------------------- gözcü kampı (izci: bulutları açar)
def camp_scout(mb, team, rng):
    tc = TEAM[team]
    ground_pad(mb, 0.95, (0.45, 0.4, 0.3))
    # Yüksek gözetleme kulesi (arka): 4 eğik direk, çapraz destekler, platform, sivri çatı
    c = Vector((-0.3, -0.3, 0.0))
    H = 2.05
    legs = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b0 = c + Vector((sx * 0.36, sy * 0.36, -0.03))
        b1 = c + Vector((sx * 0.25, sy * 0.25, H))
        legs.append((b0, b1))
        mb.cyl(b0, b1, 0.045, 0.038, 9, jit((0.36, 0.22, 0.12), rng, 0.1), 'wood')
    for i in range(4):
        (a0, a1), (b0, b1) = legs[i], legs[(i + 1) % 4]
        for t0, t1 in ((0.08, 0.5), (0.5, 0.92)):
            p0 = a0.lerp(a1, t0)
            p1 = b0.lerp(b1, t1)
            mb.cyl(p0, p1, 0.018, None, 6, (0.32, 0.2, 0.1), 'woodh')
        mb.cyl(a0.lerp(a1, 0.5), b0.lerp(b1, 0.5), 0.02, None, 6, (0.34, 0.21, 0.1), 'woodh')
    pr = 0.42
    mb.box(c.x - pr, c.y - pr, H, c.x + pr, c.y + pr, H + 0.07, (0.45, 0.3, 0.16), 'woodh')
    for i in range(6):
        t = -pr + (i + 0.5) * 2 * pr / 6
        mb.box(c.x + t - pr / 6 + 0.008, c.y - pr - 0.01, H + 0.07, c.x + t + pr / 6 - 0.008, c.y + pr + 0.01, H + 0.09, jit((0.5, 0.34, 0.18), rng, 0.12), 'woodh')
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = c + Vector((sx * (pr - 0.03), sy * (pr - 0.03), H + 0.09))
        mb.cyl(p, p + Vector((0, 0, 0.62)), 0.022, None, 6, (0.36, 0.23, 0.12), 'wood')
    rc = [c + Vector((sx * (pr - 0.03), sy * (pr - 0.03), H + 0.36)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        mb.cyl(rc[i], rc[(i + 1) % 4], 0.02, None, 6, (0.4, 0.26, 0.13), 'woodh')
    # çatı: platformun üstünde, direklere oturan sivri çatı (takım rengi)
    z0 = H + 0.71
    roof = [c + Vector((sx * 0.52, sy * 0.52, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    ap = c + Vector((0, 0, z0 + 0.48))
    for i in range(4):
        mb.add([roof[i], roof[(i + 1) % 4], ap], [(0, 1, 2), (2, 1, 0)], tc['roof'], 'tile')
    flag(mb, ap, 0.45, tc)
    # nöbetçi: platformda, nehre (öne) bakar, elinde dürbün
    archer(mb, c + Vector((0.08, 0.08, H + 0.09)), tc, rng)
    eye = c + Vector((0.16, 0.16, H + 0.62))
    d = Vector((1, 1, 0.12)).normalized()
    mb.cyl(eye, eye + d * 0.16, 0.022, 0.026, 10, (0.75, 0.56, 0.2), 'gold')
    mb.cyl(eye + d * 0.16, eye + d * 0.3, 0.03, 0.032, 10, (0.6, 0.4, 0.15), 'gold')
    # merdiven (ön yüz)
    s = Vector((1, -1, 0)).normalized()
    f0 = c + Vector((0.42, 0.42, 0.0))
    f1 = c + Vector((0.28, 0.28, H))
    for sx in (-1, 1):
        mb.cyl(f0 + s * sx * 0.13, f1 + s * sx * 0.13, 0.016, None, 6, (0.42, 0.28, 0.14), 'wood')
    for i in range(1, 11):
        p = f0.lerp(f1, i / 11)
        mb.cyl(p - s * 0.13, p + s * 0.13, 0.012, None, 5, (0.46, 0.31, 0.16), 'woodh')
    # harita masası: üstünde açık harita ve taşlar
    mb.box(0.25, -0.62, 0.36, 0.75, -0.22, 0.41, (0.48, 0.31, 0.16), 'woodh')
    for (px, py) in ((0.28, -0.6), (0.72, -0.6), (0.72, -0.24), (0.28, -0.24)):
        mb.box(px - 0.02, py - 0.02, 0.0, px + 0.02, py + 0.02, 0.36, (0.36, 0.22, 0.1), 'wood')
    mb.add([Vector((0.3, -0.58, 0.412)), Vector((0.7, -0.58, 0.412)), Vector((0.7, -0.27, 0.412)), Vector((0.3, -0.27, 0.412))], [(0, 1, 2, 3)], (0.86, 0.78, 0.58), 'cloth')
    for i in range(4):
        mb.sphere((0.36 + rng.uniform(0, 0.3), -0.52 + rng.uniform(0, 0.2), 0.425), 0.018, (1, 1, 0.7), tc['cloth'] if i % 2 else (0.2, 0.2, 0.22), 'plain', 6, 4)
    # işaret ateşi (mangal)
    bc = Vector((-0.55, 0.5, 0.0))
    for a in (0.0, 2.09, 4.19):
        mb.cyl(bc + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0.0)), bc + Vector((0, 0, 0.32)), 0.014, None, 5, (0.2, 0.2, 0.21), 'metal')
    mb.lathe([(0.0, 0.0), (0.1, 0.01), (0.16, 0.08), (0.17, 0.1)], bc + Vector((0, 0, 0.3)), 16, (0.18, 0.17, 0.17), 'metal')
    fire(mb, bc + Vector((0, 0, 0.36)), rng, 0.7)
    crate(mb, 0.55, 0.45, 0.1, 0, rng)
    barrel(mb, 0.25, 0.68, rng)
    return {'door': (0.5, 0.5, 0.0), 'eye': (eye.x, eye.y, eye.z), 'smoke': (bc.x, bc.y, 0.6), 'top': (0, 0, 3.4)}
```

Kart ve kamp tabloları (istemci):

```js
// main.js
const CAMPS = [[11, 'knight', 14], [12, 'archer', 10], [13, 'mine', 6], [14, 'cook', 6], [15, 'scout', 8]];
15: { name: 'Gözcü', info: 'Bulutları açar', r: 'r' },
{ id: 'eco', name: 'Hizmet', tiers: [13, 14, 15] },

// barriers.js
export const CAMP_KIND = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout' };
export const CAMP_COST = { 11: 14, 12: 10, 13: 6, 14: 6, 15: 8 };
```

---

## 7. Bulut maskesi, istihbarat tepkisi ve denetim düzeltmeleri

**Rakip dizilişi bakış çerçevesinde (aynalı):** üs görünümündeki rakip yapıları ve askerleri artık arenadaki
gerçek dizilişle birebir aynı yerde çizilir: `14 − x, 14 − y`. Önceden üs görünümü aynasız çiziyordu; gözcünün
bulut altında gördüğü yapı savaşta başka yerde çıkıyordu. Dekor hücreleri (11,4) ve (3,10) birbirinin aynasıdır;
aynalı diziliş zaten tasarımın kendisiydi.

**Bulut maskesi (`BarrierLayer.fogMask`):**
- Kapalı parçadaki rakip yapıları, işçileri ve üs askerleri gizlenir. İnceltilmiş kenar sisinin altından silüet seçilmez.
- Parça açılınca gizli yapılar yukarıdan oturarak ve beyaz-altın parlayarak belirir ("istihbarat" animasyonu).
- Açılan parçada rakip savunma kulesi (kademe 3–6) varsa üst pusula 2 sn kırmızı-kehribar ⚔️ olarak uyarır.
- Not: sunucu durumu oda çapında tek pakettir, rakip dizilişi ağ paketinde hâlâ açık gider. Tam güvenlik için
  `broadcast` oyuncu başına paket yollayıp rakip `build` listesini `fog` ile süzmelidir.

**Denetimde düzeltilen açıklar:**

| Açık | Düzeltme |
|---|---|
| İki izci varken `GATE` kilidi delinip rakip kulesi erken açılabiliyordu | Açık katman, meşgul parçalara bakılmaksızın tüm kapalı parçalardan hesaplanır. Katmanda boş hedef kalmadıysa ikinci izci aynı parçanın başka sınırından **ortak gözetleme** yapar: kadranlar eşit dolar, iki izci %55 daha hızlı açar. |
| 🏰 geri dönüş durumu takılı kalıyordu | Oyuncu parmağıyla üssüne dönerse kilit kendiliğinden kalkar. Önce 420px uzaklaşmış olmak şarttır, yoksa 🔭'a basıldığı karede silinirdi. İzci kampa dönüp silinse de 🏰 kalır. |
| Köprüdeki okçu buluta kör ateş ediyordu | Asker, bastığı noktaya ek olarak nehrin karşısına doğru ~2.5 hücre görür (`SIGHT` noktaları). |
| Bulut sırtları ekranda çapraz uzuyordu | Küreler Blender'da −45° döndürülür; sırtlar ekranın yatay ekseni (u = x − y) boyunca, nehre paralel uzar. |
| `refreshBorders` tween'leri çakışıyordu | Önce `killTweensOf`, konum da yerine oturtulur. `rollIn` sonrası kenar yumuşatma 2.8 sn'ye alındı; en geç rollIn tween'i ~2.7 sn sürer, daha önce kesilirse lekeler havada kalırdı. |

```js
  /**
   * Bulut maskesi: kapalı parçadaki rakip yapıları ve işçileri gizlenir (ince kenar sisinin altından silüet
   * seçilmez). Parça açılınca gizli yapılar "istihbarat" animasyonuyla belirir: yukarıdan oturur, beyaz-altın
   * parlar. Dönüş: bu çağrıda ortaya çıkan rakip savunma yapısı sayısı (kule kademeleri 3–6).
   */
  fogMask(open, me, patchAt, animate) {
    let found = 0;
    const S = this.scene;
    for (const name of ['enemy', 'arena']) {
      for (const o of this.worlds[name].objs) {
        if (!o._fog || o._fog.team === me) continue;
        const pi = patchAt(o._fog.x, o._fog.y);
        const show = pi < 0 || open.has(pi);
        if (show === o.visible) continue;
        o.setVisible(show);
        if (show && animate && name === 'enemy') {
          if (o._fog.tier >= 3 && o._fog.tier <= 6) found++;
          const y = o.y;
          S.tweens.killTweensOf(o);
          o.setY(y - 26).setAlpha(0).setTintFill(0xfff2c0);
          S.tweens.add({ targets: o, y, alpha: 1, duration: 420, delay: 380 + Math.random() * 260, ease: 'Back.easeOut',
            onComplete: () => S.time.delayedCall(140, () => o.clearTint()) });
        }
      }
    }
    for (const w of this.workers.values()) {
      if (w.world !== 'enemy') continue;
      const pi = patchAt(w.x, w.y);
      w.spr.setVisible(pi < 0 || open.has(pi));
    }
    return found;
  }
```

## 8. Bulut animasyonunu geliştirme fikirleri

1. **Gerçek akan bulut (sprite sheet):** `clouds.py`'de her çeşit için gürültünün W değeri (4D zaman) 8–12 karede
   değiştirilerek render edilir. Fazla bellek tutmaması için 256px yeterlidir. `fog.js`'de `add.sprite` ile döngülü
   ve yavaş (4–6 fps) oynatılır, karelerin arası çapraz geçişle yumuşatılır.
2. **Dağılırken buharlaşma:** `reveal`'de alfa yerine bir maske veya `Phaser.FX` (`preFX.addDisplacement`) ile
   kenardan içe doğru eriyen sis. WebGL'de `preFX.addBlur` ile dağılırken bulanıklaşma da eklenebilir.
3. **Gözetleme tepkisini zenginleştirme:** `setScoutPeek` bugün bulutları iter ve inceltir. Bunun yerine konideki
   bulutlara hafif parlama (`setTint` ile sıcak beyaz) eklenebilir, ya da kadran %100'e yaklaşırken bulutlarda kısa
   bir titreme yapılabilir.
4. **Gölgenin yerde kayması:** `shadowL` bulutlardan biraz farklı fazla salınırsa yerde canlı bir gölge oyunu olur.
5. **Işık geçişi:** bulut tonlarına `setTint` ile günün saatine göre sıcak veya soğuk renk uygulanır.
6. **Ses:** açılmada rüzgâr "vuşş" sesi, izci varınca kısa bir boru sesi.

Ayar tablosu:

| Ayar | Yer | Etki |
|---|---|---|
| `macroDx/Dy` (340, 230), `midDx/Dy` (255, 175) | fog.js `buildPatch` | ana kütle ve sırt sıklığı |
| `1.48 + rnd()*0.48`, `0.92 + rnd()*0.36` | fog.js | ana kütle ve sırt boyutu |
| `margin` (135), `keep` | fog.js `refreshBorders` | açık komşuya bakan kenarın yumuşama genişliği |
| `reach` (340), `48/34`, `0.48` | fog.js `update` | izci gözetlerken aralanma alanı, itme, incelme |
| `coneLen`, `spread` | scene.js `tickScouts` | görüş konisi boyu ve açısı |
| `GATE`, `borderVantage` payları | server/fog.js | kilit katmanları, sınırdan uzaklık |
| `push`, `duration` | fog.js `reveal` | dağılma uzaklığı ve süresi |
| `delay` formülü, `+90` | fog.js `rollIn` | geliş dalgası ve yükselme |
| `sin(t + ph) * 12` | fog.js `update` | rüzgâr salınımı |
| `scoutSpeed / scoutLook / scoutPause / scoutRest` | game.js CONFIG | izci hızı, gözetleme süresi, soluklanma, dönüş molası |
