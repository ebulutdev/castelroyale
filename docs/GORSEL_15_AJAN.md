# Görsel yenileme: 15 ajanlık prompt seti

Hedef: 7 referans görseldeki kaliteyi iki bakışta da yakalamak: kuşbakışı harita (Phaser) ve Komutan Gözü (three.js).
Her ajan önce **önizleme** çizer ve durur. Sen `ONAY` yazmadan hiçbir şey oyuna girmez.

- Tek mesajla başlatmak için: [§6 Başlatma prompt'u](#6-başlatma-promptu)
- Ajanları tek tek çalıştırmak için: [§5 Prompt'lar](#5-promptlar), her biri ayrı bir oturuma yapıştırılır

---

## 1. Bugün neredeyiz, nereye gidiyoruz

Referanslar `art/_tmp/gorsel/ref/` klasöründe (git dışı):

| No | Ne gösteriyor |
|---|---|
| R1 | Bulutlu gökte zırhlı grup: kumaş, zincir, plaka, deri ayrıntısı |
| R2 | Sur üstünde kafa kesme: kopan baş, miğfer ve kan şeritleri |
| R3 | Yağmurlu gecede göz bakışı: eldivenli eller, kanlı kılıç, çadırlar |
| R4 | Yağmurlu alacakaranlık: kuru ağaçta asılı adam, soluk otlar, saf tutan askerler |
| R5 | Kumsal: yelkenliler, önde kafatası ve kaburgalar |
| R6 | Yıldızlı gecede kale kuşatması: ana kule, külahlı yuvarlak burçlar, yanan demetler, mancınık |
| R7 | Yanan avlu: kanlı şövalye, saplı oklar, yerde ölüler |

Kodda ve oyun görüntülerinde ölçülen farklar:

| Konu | Bugün | Hedef |
|---|---|---|
| Asker oranı | Oyuncak: baş, boyun yaklaşık üçte biri | Gerçek insan: boy = 7,5 baş (oyundaki boy yine 1,0 m) |
| Asker yüzeyi | `unit_soldier` 11.996 üçgen, 17 kemik, **doku yok**, yalnız köşe rengi | Pişmiş PBR doku (renk, normal, metal/pürüz), 20–25 bin üçgen, iki kemikli deri |
| Kale | `tower_5` 6,7 m; ahşap katlı, renkli çatılı bir eve benziyor | Taş ana kule, dört külahlı burç, mazgal, ışıklı pencereler |
| Zemin | Parlak, doygun yeşil çimen | Soluk ot, çamur, taş, ezilmiş patika |
| Ağaç, kaya | Düşük poligon, köşeli | Gerçek dal ve yaprak yapısı, katmanlı kaya |
| Savaş izi | Ceset 4,2 sn sonra kayboluyor, kan yok | Kalan cesetler, kan, iskeletler, saplı oklar, asılı adam |
| Hava | Yağmur yalnız gündüz, gece açık | Yağmurlu alacakaranlık, yıldızlı gece, yangın ışığı |

## 2. Baştan verilen kararlar

1. **Unity yok.** Oyun tarayıcıda çalışıyor (Phaser + three.js + Node). Unity'ye geçmek istemciyi baştan yazmak demek. Araçlar: Blender 5.3 (Cycles, OptiX), three.js r188, var olan `.kfp` hattı.
2. **Özgün tasarım.** Referanslar ticari bir oyunun görüntüleri. Işık, malzeme ve atmosfer kalitesi ölçü alınır; aslanlı armalar, logolar, karakterler ve modeller kopyalanmaz. Bizim armamız kule motifidir.
3. **Oynanış değişmez.** Boy, hız, menzil, can, yapı ayak izi (kale 3×3 hücre) ve engel haritası aynı kalır. Tek sunucu eki: ölüm olayına kesilme bilgisi (Ajan 7).
4. **Kan ayarı.** `Kan ve vahşet: Tam / Az / Kapalı` seçeneği olur (`localStorage kule_kan`). Oyun mobilde de hedeflendiği için `Kapalı` seçeneğinde kopma, asılı adam ve kan görünmez.
5. **Gerçekçi sınır.** Tarayıcıda 250+ asker çizilirken yakın plan referansa yaklaşır; uzak kalabalık daha sade kalır.

## 3. Sıra ve onay kapısı

| Dalga | Ajanlar | Ne görürsün |
|---|---|---|
| **1. Önizleme ağırlıklı** | 1 (önce tek başına), sonra 2, 3, 4, 5, 6, 7 | Işık, kuleler, asılı adam ve iskeletler, arazi, karanlık ve yağmur, yeni asker gövdesi, kafa kesme taslağı |
| **2. Ordu ve kuşatma** | 8, 9, 10, 11, 12, 13 | Zırhlar, eller ve silahlar, atlı ve komutan, hareketler, kamplar, son ışık katmanı |
| **3. Bütünleşme** | 14, sonra 15 | Kuşbakışının yeni çizimi, gerçek maçta birleşmiş hâli |

Her ajan iki aşamada çalışır:

- **Aşama A, önizleme.** Yalnız Blender render'ı ya da ayrı deneme sayfası. Oyun dosyasına dokunulmaz. Görselleri gösterir ve durur.
- **Aşama B, üretim.** Yalnız onaydan sonra. Oyuna bağlar, gerçek maçtan ekran görüntüsü verir, yeniden onay ister. Push ikinci onaydan sonra yapılır.

Cevap biçimi: `ONAY 3` · `DÜZELT 3: ağaç daha kuru olsun` · `ATLA 3`

### Onay durumu

| Ajan | Aşama A (önizleme) | Aşama B (oyuna bağlama) |
|---|---|---|
| 1 · Işık ve malzeme | **ONAY**, 25 Aralık 2026 | malzemeler 3, 6 ve 7'nin parçalarında oyunda; oyunun genel ışığı değişmedi |
| 2 · Kale, kule ve sur | gösterildi, 25 Aralık 2026 | oyunda, iki bakışta aynı model (`kale.py`, `structures.js`, `scene/structures.js`) |
| 3 · Savaş alanı | gösterildi, 25 Aralık 2026 | oyunda (`props.js`); eşyalar harita resminde de var, asılı adam ve ölüler kan ayarına uyar |
| 4 · Arazi ve bitki | 26 Aralık 2026 | oyunda: dört harita, beş mevsim, gündüz ve gece yeniden çizildi (`doga.py`, `kayalar.js`) |
| 5 · Hava | oyunda, iki bakışta denendi | gök, yağmur, şimşek aynı saatten (`weather.js`); su iki bakışta aynı dalga dokusu ve derinlikten (`su.js`, `fp/water.js`); maçın %69'u aydınlık |
| 6 · Asker gövdesi | **ONAY**, 25 Aralık 2026 | oyunda: kılıçlı, okçu, şövalye (`units.js`) |
| 7 · Kafa kesme ve kan | **ONAY**, 25 Aralık 2026; en yüksek kan ayarı = bugünkü **Tam** dozu | oyunda (`gore.js`, `server/heroes/behead.js`) |
| 8 · Zırh ve kumaş | önizlemesiz, 26 Aralık 2026 | oyunda: üç sınıf, altışar çeşit, üç kademe ayrıntı (`units.js`) |
| 9 · Silah ve göz elleri | önizlemesiz, 26 Aralık 2026 | oyunda: yeni eldiven, kalkan, mızrak; 23 klip (`export_viewmodel.py`, `viewmodel.js`) |
| 10 · At, komutan, kurt | önizlemesiz, 26 Aralık 2026 | oyunda, iki bakışta aynı model (`at.py`, `units.js`) |
| 11 · Hareket | önizlemesiz, 26 Aralık 2026 | oyunda: üç vuruş, sersemleme, hücum, üç düşüş, uluma, kapan |
| 12 · Kamplar | gösterildi, 25 Aralık 2026 | oyunda (`kamp.py`) |
| 13 · Son görüntü | önizlemesiz, 26 Aralık 2026 | oyunda, yalnız yüksek kademede: temas gölgesi, 60 m gölge, güneş ve ay huzmesi, sekiz ateş ışığı, havaya göre renk (`son.js`) |
| 14 · Kuşbakışı görünüm | bölge sınırları gösterildi; askerler önizlemesiz, 26 Aralık 2026 | oyunda: kılıçlı, okçu, şövalye, atlı, komutan ve kurtlar göz modelinden çizilir (`art/units/paket.py`) |
| 15 · Birleştirme | 26 Aralık 2026 | `map` (arayüz, mini harita, haberler, 8 yetenek) ile görsel dal birleşti; iki tarafın dosyaları tek tek karşılaştırıldı |

B aşaması kullanıcının 25 Aralık 2026 tarihli "hepsini koda ekle … her şeyi maine gönder" sözüyle, 8-15 ise 26 Aralık tarihli "ben demeden onay verip bitince … maine pushla" sözüyle yapıldı.

Onaylanan taslağın kaynağı: asker `art/gorsel/asker.py` ve `asker_bas.py`, hareket `hareket.py` (`SAVUR`, `COK`), kan `kan.py` (`DOZ['tam']`; bu değerler değişmez). Görseller `art/_tmp/gorsel/onay/a06` ve `a07`.

Onaydan sonraya kalanlar:
- Ajan 6: miğfersiz yüzlerin dudağı ve gömlek yakası düzeltilecek, kol kalkınca koltuk altındaki zincirin uzaması giderilecek.
- Ajan 7: kol kopması ve yağmurda akan kan çizilmedi. Oyuna girmeden önce ayrıca gösterilip onay alınacak.
- Ajan 14: kuşbakışındaki aşçı ve madenci eski modeldir (sunucuda birlik değildirler, yalnız kampın yanında dururlar).

## 4. Ortak kurallar

Bütün ajanlar için geçerlidir; prompt'lar buraya gönderme yapar.

**Okuma.** Önce bu dosya, sonra `AGENTS_CONTRACT.md` (§1–§4, §7, §8) ve `client/js/fp/SOZLESME.md`. Bu planda dosya sahipliği aşağıdaki tablodan okunur, sözleşme §5'ten değil.

**Onay görselleri.** `art/_tmp/gorsel/onay/a<no>/` içine, JPG, en çok 1920 px. Zorunlu set:

1. `01_yan_yana.jpg`: solda referans, sağda bizimki; aynı açı, benzer ışık
2. `02_dort_yon.jpg`: ön, yan, arka ve kuşbakışı açısı (45°)
3. `03_yakin.jpg`: 0,5–1 m'den, malzeme seçilecek kadar yakın
4. `04_isiklar.jpg`: gündüz bulutlu, yağmurlu alacakaranlık, gece ateş ışığı
5. Aşama B'de ek olarak `10_oyun_*.jpg`: gerçek maçtan göz ve kuşbakışı görüntüleri

Göndermeden önce her görseli kendin aç ve bak. Siyah kare, ters yüzey, havada duran parça ya da iç içe geçme varsa düzelt. Yanına kısa tablo koy: üçgen sayısı, doku boyu, dosya boyutu, çizim çağrısı, GPU süresi, referanstan hâlâ eksik kalanlar.

**Ekran kartı.** Tek kart ortaktır (16 GB). Cycles render'ı aynı anda tek ajanda çalışır: başlamadan `art/_tmp/gorsel/gpu.lock` dosyasına ajan numaranı yaz, bitince sil. Kilit başkasınınsa o sırada modelleme ya da kod işi yap.

**Hız.** Önce küçük deneme çiz (en çok 960 px, 32–64 örnek). Uzun işi bağımsız parçalara böl; ekran kartı istemeyen parçaları aynı anda çalıştır. Ölçüm betiği yaklaşık bir dakikada bitsin, güvenilir sonuç için daha uzunu gerekiyorsa uzat. Hiçbir testi ve denetimi atlama.

**Bütçe.** 1080p, `high` profil, RTX 5070 Ti, 8'li harita, 250+ birim: toplam GPU süresi en çok 12 ms.

| Kalem | GPU | Yeni dosya |
|---|---|---|
| Birlikler (6, 8, 10, 11) | 2,8 ms | 30 MB |
| Zemin ve bitki (4) | 2,8 ms | 25 MB |
| Gölge ve son işlem (13) | 2,3 ms | 2 MB |
| Yapılar (2, 12) | 1,4 ms | 25 MB |
| Gök, su, hava (5) | 1,2 ms | 5 MB |
| Dekor (3) | 0,6 ms | 12 MB |
| Kan ve efekt (7) | 0,5 ms | 4 MB |
| Göz elleri (9) | 0,4 ms | 6 MB |

`balanced` ve `eco` profilleri bugünkünden yavaş olamaz. Karede bellek ayırma yok (sözleşme §3).

**Güvenlik.** git'e dokunma. Başkasının dosyasında gerekeni `hooks` olarak yaz (`dosya, tam kod, neden`); Ajan 15 uygular. `art/trailer/**`, `data/**`, `marketing/**` kullanıcınındır. Kendi açmadığın süreci kapatma, kendi oluşturmadığın dosyayı sormadan silme. İnternetten model ya da doku indirme; her şey Blender'da üretilir.

**Bitirme.** `npm run check` ve `npm test` geçer (ikisi aynı anda, ayrı komutlarla). Gerçek maç `art/_tmp/fpdev/match.mjs` ile denenir, port `43<ajan no>`. Çalıştırmadığın şeyi çalıştı diye yazma.

### Eklem ve hareket kuralı (kullanıcı isteği)

Ajan 6, 7, 8, 9, 10, 11 ve 12 uyar. El, kol ve eklem kaymış, kayık ya da çarpılmış duran iş onaya sunulmaz.

- **Tek yöne duruş:** kalça, gövde ve baş ayakların arasına bakar. Gövde ayaklara ters dönmez; öndeki ayağın omzu öndedir.
- **Eklem sınırı:** bilek en çok 48°, ön kol dönmesi en çok ±85°, dirsek ve diz yalnız kendi yönünde bükülür. Kol omuz hizasını geçince köprücük de kalkar.
- **Burulma yayılır:** ön kol dönmesi dirsekten bileğe, üst kol dönmesi omuzdan dirseğe dağılır. Tek noktada burkulma, incelme ve şişme olmaz.
- **Kavrama:** parmaklar kabzanın çevresinde kapanır; el ile kabza arasında boşluk ya da iç içe geçme olmaz. İki elli silahta iki el de sapta kalır. Kalkan ön kola kilitlidir, el kalkanın önüne çıkmaz.
- **Kayma yok:** yere basan ayak, kalkana kadar aynı dünya noktasında kalır (en çok 5 mm). Silah el içinde kaymaz (en çok 1 mm).
- **Ağırlık:** vuruş kalçadan başlar; sıra kalça, göğüs, omuz, dirsek, bilek, silahtır. Hazırlık yavaş, vuruş hızlı, toparlanma yumuşaktır.
- **Kanıt:** onay setine eklem yakın planı (omuz, dirsek, bilek, kavrama; en az dört açı) ve yakından çekilmiş kol hareketi videosu eklenir; en az 1080p, 128 örnek, hareket bulanıklığı açık. Kayma ve sınır ölçümü sayıyla yazılır.

### Dosya sahipliği

`fp/` = `client/js/fp/`, `sc/` = `client/js/scene/`, `A/` = `client/assets/`. Yıldız: o ön ekle başlayanlar. `+` işaretli dosya yenidir. Listede olmayan dosya donuktur; orada değişiklik gerekiyorsa hook yazılır.

```sahiplik
1  +art/gorsel/* art/fp/common.py
2  art/world/towers.py art/world/arch_kit.py art/world/barriers.py art/fp/export_structs.py fp/structures.js fp/structures_data.js A/fp/struct_tower_* A/fp/struct_wall_* A/fp/struct_def_* A/fp/detail_*
3  +art/world/battlefield.py +art/fp/export_props.py +fp/props.js +fp/props_data.js +A/fp/prop_* +A/fp/set_*
4  art/world/ground.py art/world/continent.py art/world/biomes.py art/world/props.py art/world/decor.py art/fp/export_map.py art/fp/make_ground.py fp/ground.js fp/ground_data.js fp/flora.js fp/flora_data.js A/fp/map_* A/fp/ground_*
5  fp/sky.js fp/weather.js fp/water.js client/js/weather.js client/js/weather_gpu.js client/js/daynight.js client/js/seasons.js sc/world.js art/world/clouds.py art/world/snow_fx.py A/clouds/*
6  art/units/core.py art/units/rig.py art/fp/export_units.py fp/units.js fp/units_mat.js fp/cull.js A/fp/unit_*
7  +fp/gore.js fp/juice.js server/blitz.js server/heroes/fp_combat.js server/test/fp_combat.test.js +server/test/death_cut.test.js client/js/unitfx.js client/js/worldfx.js client/js/battlefeel.js sc/combat.js
8  art/units/gear.py art/units/roster.py +art/units/heraldry.py
9  +art/units/weapons.py art/fp/export_viewmodel.py fp/viewmodel.js A/fp/fp_rider*
10 +art/units/horse.py art/units/heroes.py art/units/wolf.py art/commander/commander_model.py
11 art/units/motion_human.py art/units/motion_horse.py +art/units/motion_death.py
12 art/world/camps.py art/world/blitz_structures.py art/world/torch.py art/world/flames.py A/fp/struct_camp_* A/fp/struct_scout_* A/fp/struct_lumber_* A/fp/struct_outpost_* A/fp/struct_den* A/fp/struct_totem* A/fp/struct_trap*
13 fp/renderer.js fp/camera.js fp/jobs.js fp/pack.js client/js/perf.js
14 art/build_assets.py art/units/render.py art/units_anim.py art/check_renders.py art/world/studio_rig.py art/world/icons.py art/world/cards.py A/sprites/* A/continent* A/props/* A/cards/* A/icons/* A/manifest.json sc/units.js sc/structures.js sc/base.js sc/gpu.js client/js/mapTiles.js
15 fp/index.js fp/state.js fp/hud.js client/js/main.js client/index.html client/style.css client/css/fp.css client/js/fp/SOZLESME.md AGENTS_CONTRACT.md
```

---

## 5. Prompt'lar

### Dalga 1

#### Ajan 1 · Işık ve malzeme stüdyosu

```text
SEN AJAN 1: IŞIK VE MALZEME STÜDYOSU. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü oku ve harfiyen uy. Referans: art/_tmp/gorsel/ref/1..7.jpg, hepsini aç ve bak.

Öteki 14 ajan senin kütüphanenle çalışacak. Kurduğun her şey tek satırla çağrılabilir olsun.

AŞAMA A
1. art/gorsel/malzeme.py: prosedürel PBR malzemeler. Parlak çelik, dövülmüş ve paslı çelik, zincir örgü, işlenmiş deri, kapitone kumaş, yün pelerin, ten, kemik, ıslak ve kuru ahşap, kesme taş, moloz taş, arduvaz kiremit, çamur, taze ve kurumuş kan. Hepsinde ortak kir, aşınma, ıslaklık ve kan değiştirgesi (0..1).
2. art/gorsel/isik.py: dört hazır ışık. bulutlu_gun (R1), yagmurlu_aksam (R4), yildizli_gece (R6: soğuk ay + sıcak ateş), yangin (R7).
3. art/gorsel/onizle.py: bir Blender koleksiyonundan §4'teki dört onay görselini tek komutla üretir. Referansla yan yana koyar, siyah kareyi ve ters yüzeyi kendisi yakalar.
4. art/gorsel/pisir.py: yüksek ayrıntılı modelden oyun modeline UV açar; base, normal, orm dokularını pişirir. .kfp + webp çıktısı fp_rider'ın biçimiyle aynıdır (örnek: art/fp/export_viewmodel.py).

ÖNİZLEME: 14 malzemenin küre ve düz levha tablosu; aynı basit sahnenin (taş duvar, kalkan, kılıç, miğfer, çamurlu zemin) dört ışıkta çizimi; R1, R4, R6, R7 ile yan yana.
Sonra DUR ve onay iste.

AŞAMA B (onaydan sonra): kütüphaneyi art/fp/common.py'den erişilir yap; var olan dışa aktarma betikleri aynı çıktıyı vermeyi sürdürsün (bir kule ve bir asker dosyasını önce/sonra karşılaştır). art/gorsel/OKU.md: her işlev için bir örnek satır.

ÖLÇÜT: çelik, deri, zincir ve kumaş 1 m'den bakınca birbirine karışmaz; tek deneme çizimi bir dakikanın altında; yan yana görselde ışık yönü, kontrast ve renk ısısı referansa yakın.
```

#### Ajan 2 · Kale, kuleler ve surlar

```text
SEN AJAN 2: KALE, KULELER VE SURLAR. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/gorsel/OKU.md'yi oku. Referans: R6 (ana), R2 (sur üstü), R7 (iç avlu).

SORUN: tower_1..5 ahşap çatılı köy evine benziyor. Savunma kuleleri ince ahşap iskele.

AŞAMA A: Blender'da yüksek ayrıntılı modeller.
1. Ana kale, beş seviye. Sv.1 taş temelli ahşap gözetleme evi; Sv.3 mazgallı taş kule; Sv.5 yüksek ana kule, köşelerde dört yuvarlak burç, arduvaz külahlar, bayraklar, tüten baca, içeriden aydınlanan dar pencereler. Seviyeler aynı kalenin büyüyen hâli gibi okunur.
2. Savunma kuleleri (def_archer, def_fire, def_double, def_catapult): taş kaideli, sağlam, işlevi silüetten anlaşılan kuleler.
3. Surlar (wall_stone_*, wall_wood_*): mazgallı yürüyüş yolu, payanda, ek yerleri belli olmayan modüller. Taş sur köşesi R6'daki yuvarlak burcu andırır.
4. Hasar: çatlak, kopan mazgal, delinmiş çatı, yanık izi. Yıkılınca taşlar tek tek dökülür.
SINIR: ayak izi ve model merkezi değişmez (kale 3×3 hücre). Sv.5 en çok 9 m; kuşbakışında arkasındaki askeri gizlemesin. Takım rengi bayrakta, kalkanda ve kapı bezinde; çatı doğal arduvaz.

ÖNİZLEME: Sv.1, 3, 5 yan yana; Sv.5'in R6 açısından gece çizimi; sur + burç + kapı birleşimi; hasarlı hâl; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B: export_structs.py ile dışa aktar (kfp biçimi, part/prt parça bilgisi ve kopma sırası korunur). structures.js'te normal dokusu, pencere ışığı, baca dumanı, bayrak dalgası, zeminle birleşim. FIRES ve CHIMNEYS yerlerini yeni modele taşı. Kuşbakışı çizimi Ajan 14 yapar: ona hazır koleksiyon işlevi bırak.

ÖLÇÜT: kale yakın ağı en çok 40 bin üçgen, uzak ağ 4 bin; göz hizasında 1 m'den taş derzi keskin; çarpışma yarıçapları değişmedi; yıkım ve onarım gerçek maçta denendi.
```

#### Ajan 3 · Savaş alanı dekoru

```text
SEN AJAN 3: SAVAŞ ALANI DEKORU. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/gorsel/OKU.md'yi oku. Referans: R4 (asılı adam), R5 (kemikler, tekneler), R7 (saplı oklar, ölüler), R3 (çadırlar).

GÖREV: harita "burada savaş oldu" desin. Yeni modül: fp/props.js + props_data.js.

AŞAMA A: Blender'da (art/world/battlefield.py)
1. Asılı adam ağacı: yapraksız, budaklı kuru ağaç; dalından ipin ucunda, silueti uzaktan okunan bir figür. İp ve gövde rüzgârda yavaşça sallanır. Yanında ip ve kargalar. Yakın planda yüz ayrıntısı yok, başı torbalı.
2. İskelet takımı: kafatası (3 çeşit), kaburga kafesi, omurga, uzun kemik, yarı gömülü zırhlı iskelet. Tek tek ve küme hâlinde.
3. Ölüler: ordularla aynı kıyafette yatan 4 poz, yanında silahı.
4. Savaş artığı: saplı ok kümeleri, kırık mızrak ve kalkan, yırtık sancak, devrik araba, kazıklı barikat, yanan saman demeti, kırık çark.
5. Kıyı takımı: karaya çekilmiş yelkenli, kırık tekne, halat, varil, balya (R5).

YERLEŞİM: dört harita için A/fp/set_<m2|m3|m6|m8>.json. Kural:
- Küçük parçalar içinden geçilir, engel oluşturmaz.
- Büyük parçalar yalnız sunucuda zaten engelli hücrelere konur (server/terrain_obstacles_*.json); sunucu dosyası değişmez.
- Asılı adam ağacı, map_<id>.kfp içindeki meta.trees listesinden var olan bir ağacın yerine geçer; gövde yarıçapı aynı kalır.
- Başlangıç bölgelerinin, köprülerin ve yapı kurulan bölge ortalarının önü açık kalır.
- Yoğunluk azdır: her bölgede bir öykü köşesi, arada tek tük iz.

ÖNİZLEME: asılı adam ağacının R4 ışığında çizimi; iskelet kümesinin R5 açısı; bütün parçaların tek tabloda dökümü; m2 haritasının üstten yerleşim planı; §4'teki standart set. Ayrıca 3 saniyelik sallanma döngüsü (mp4). Sonra DUR ve onay iste.

AŞAMA B: örnekli çizim, cull.js ile görünürlük, uzakta sade ağ. Mevsime göre kar ve ıslaklık. kule_kan = Kapalı ise ölüler ve asılı adam yerine boş ağaç, ip ve silah yığını. index.js kaydı için Ajan 15'e, kuşbakışı çizimi için Ajan 14'e hook.

ÖLÇÜT: en çok 6 çizim çağrısı, 0,6 ms GPU, 12 MB; hiçbir asker görünmez engele takılmaz (4 haritada komutanla yürü ve doğrula).
```

#### Ajan 4 · Arazi, ağaç ve harita

```text
SEN AJAN 4: ARAZİ, AĞAÇ VE HARİTA. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/gorsel/OKU.md'yi oku. Referans: R4 ve R3 (ot, çamur, orman çizgisi), R6 (kayalık yamaç), R5 (kumsal).

SORUN: çimen doygun parlak yeşil; ağaçlar ve kayalar düşük poligon ve köşeli; harita temiz bir oyun alanı gibi.

AŞAMA A
1. Zemin: soluk ot, çamur, çakıl, ezilmiş patika, su birikintisi, kıyıda kum. Yapı ve kamp çevresi ayak altında çamurlaşmış.
2. Ot: farklı boyda öbekler, kuru başaklar, yaban otları, çalı. Tek boy halı görünümü kalkar.
3. Ağaç: gerçek gövde, dal ve yaprak yapısıyla çam, meşe, huş; ayrıca yapraksız kuru ağaç. Uzakta sade kart.
4. Kaya ve dağ: katmanlı, yosunlu, yağmur izli; köşeli yüzeyler kalkar.
5. Ufuk: sisin içinde kademeli orman çizgisi ve sırtlar.
Beş mevsim görünümü korunur (ilkbahar, yaz, sonbahar, kırağı, kış); hepsinde renkler bugünkünden daha az doygun.

DEĞİŞMEZ: yükseklik haritası, ağaçların yeri ve ölçeği (meta.trees), engel ızgarası, nehir ve köprüler. Sunucu dosyaları aynı kalır (_export_nav_obstacles çıktısı bayt bayt aynı olmalı, karşılaştır).

ÖNİZLEME: aynı köşenin göz hizasından beş mevsimi; R4 ile yan yana ot ve çamur; ağaç ve kaya tablosu; m2'nin bir karosunun kuşbakışı çizimi, eski ve yeni yan yana; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B: önce yalnız m2 ve yaz. Göz modunda ground.js, flora.js, ground_detail.webp ve map_m2_*; onaylanınca öteki haritalar. Göz modundaki zemin rengi harita dokusundan gelir: iki bakışın rengi eşleşmeli. Kuşbakışı karolarını Ajan 14 çizer.

ÖLÇÜT: zemin + bitki 2,8 ms; 30 m'de döşeme tekrarı görünmez; ağaca yaklaşınca ağ değişimi göze çarpmaz; kuşbakışında birlikler zeminden rahat ayrılır.
```

#### Ajan 5 · Gök, hava, karanlık ve su

```text
SEN AJAN 5: GÖK, HAVA, KARANLIK VE SU. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü oku. Referans: R4 (yağmurlu alacakaranlık), R3 (yağmurlu gece), R6 (yıldızlı gece), R7 (duman ve yangın ışığı).

SORUN: gökyüzü neşeli ve açık; yağmur yalnız gündüz yağıyor; karanlık atmosfer yok.

AŞAMA A
1. Dört hava: kapalı gün, yağmurlu alacakaranlık, fırtınalı gece (uzak şimşek), yıldızlı ay gecesi.
2. Bulut: katmanlı, ağır, alttan aydınlanan. Kuşbakışındaki bulut gölgesiyle aynı desen (weather.js → cloudField).
3. Yağmur: rüzgârla eğik çizgiler, yerde sıçrama ve halka, ıslanan zemin, sis perdesi.
4. Gece: ay ışığı soğuk mavi, ateş sıcak turuncu. Karanlık bölgede silüet hep okunur; oyuncu düşmanı 25 m'den seçebilir.
5. Su: koyu, dalgalı, gökyüzünü yansıtan; kıyıda köpük ve ıslak kum.

SAAT: hava oyun saatinden hesaplanır ve bütün oyuncularda aynıdır (rainAt, stormAt, nightFromSeason). Bellek ayırmaz. Yeni pencereler bu işlevlere eklenir; iki bakış aynı kaynaktan okur. Maçta aydınlık süre toplamın yarısından az olmasın.

ÖNİZLEME: aynı m2 köşesinin dört havada göz görüntüsü (deneme sayfası olabilir); R3, R4 ve R6 ile yan yana; kuşbakışında gündüz, yağmurlu akşam, gece; maç boyunca havanın zaman çizelgesi; 5 saniyelik yağmur videosu (mp4). Sonra DUR ve onay iste.

AŞAMA B: sky.js, weather.js, water.js, daynight.js, weather_gpu.js. fp.env alanlarının anlamı değişmez; yeni alan (wet, lightning) sonuna eklenir ve bildirilir. ATMO parçasının arayüzü korunur. Şimşek sesi için Ajan 15'e hook. Ekran parlaması azaltma ayarına (prefers-reduced-motion) uyar.

ÖLÇÜT: 1,2 ms GPU; hava geçişinde 50 ms üstü kare yok; mod değiştirince hava, gölge ve ışık yerinde kalır; okunabilirlik gece ekran görüntüsünde gösterilir.
```

#### Ajan 6 · Asker gövdesi, iskelet ve malzeme

```text
SEN AJAN 6: ASKER GÖVDESİ, İSKELET VE MALZEME. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/gorsel/OKU.md'yi oku. Referans: R1, R2.

SORUN: askerler koca başlı oyuncak. unit_soldier 11.996 üçgen, 17 kemik, dokusuz; her köşe tek kemiğe bağlı. Zırh, kıyafet, at ve hareket ajanları (8, 9, 10, 11) senin gövdenin üstüne kuracak: önce arayüzü sabitle.

AŞAMA A
1. İnsan gövdesi: 7,5 baş oranı, gerçek omuz, kalça ve el. Üç yapı (ince, orta, iri), dört yüz (yaş, sakal, yara izi). Yüzler hayalîdir, gerçek kişiye benzemez.
2. İskelet: var olan eklem adları korunur (rig.py'nin başı), üstüne köprücük, ikinci omurga ve ayak ucu eklenir. Boyun ve omuz ayrılabilir: Ajan 7 buradan keser, kesit yüzeyi gövdede hazır durur.
3. Giyim yuvaları: miğfer, boyunluk, gövde zırhı, omuzluk, kolluk, eldiven, etek, bacak zırhı, çizme, pelerin, silah, kalkan. Parça takılıp çıkar.
4. Uzaklık kademeleri: yakın 20–25 bin, orta 5 bin, uzak 1 bin üçgen.
5. Eller, kollar ve eklemler §4'teki "Eklem ve hareket kuralı"na uyar.

ÖNİZLEME: çıplak olmayan (iç gömlek ve pantolonlu) gövdenin eski askerle yan yana duruşu; üç yapı ve dört yüz; bugünkü kılıçlının yeni oranlarla giydirilmiş hızlı taslağı; eklem yakın planı ve kol hareketi videosu; 20 kişilik kalabalık; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B
- export_units.py: UV'li ve dokulu çıktı (base, normal, orm; takım rengi maskesi), köşe başına iki kemik.
- units.js ve units_mat.js: doku dizisi, iki kemikli deri, örnek başına parça maskesi (miğfer, pelerin, kan, çamur çeşitliliği), 'başsız' ve 'kolsuz' bayrağı.
- units.near, units.get, units.screenHead ve kayıt alanları aynı kalır. HEIGHT ve gövde yarıçapları değişmez; vuruş tespiti aynı sonucu verir.
- Ceset süresi: yakında en çok 40 ceset 60 sn kalır, sonra gömülür. Durağan cesede iskelet hesabı harcanmaz.

ÖLÇÜT: 250 birimde 2,8 ms GPU; aynı ekranda yan yana duran 8 asker birbirinin kopyası gibi görünmez; 30 m'de sınıf ve takım 1 saniyede seçilir; eski .kfp de yüklenebilir (geçiş tek tek yapılır).
```

#### Ajan 7 · Kafa kesme, kan ve ateş

```text
SEN AJAN 7: KAFA KESME, KAN VE ATEŞ. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü oku. Referans: R2 (kopan baş, miğfer, kan şeridi), R7 (kanlı zırh, yangın), R3 (kanlı kılıç).

AŞAMA A: bugünkü asker modeliyle taslak. Kanın ve sertliğin dozunu kullanıcı bu aşamada seçecek.
1. Kafa kesme: savuruşla baş kopar, miğfer ayrı fırlar, gövde bir an ayakta kalır ve diz üstü düşer. Baş yerde yuvarlanıp durur.
2. İkinci çeşit: kol kopması. Üçüncü çeşit: ağır vuruşla geriye savrulma (kopma yok).
3. Kan: havada şerit ve damla, yerde kuruyup koyulaşan leke, silahta ve zırhta biriken iz. Yağmurda yavaşça akar.
4. Ateş ve duman: yanan demet, yanan yapı, uçuşan köz, yerde sıcak ışık.
5. Vuran ve vurulan, §4'teki "Eklem ve hareket kuralı"na uyar: savuruş kalçadan başlar, ayak kaymaz, el kabzadan ayrılmaz.

ÖNİZLEME: kafa kesmenin 6 karelik şeridi ve 3 saniyelik videosu (normal hız + yavaş çekim), üç dozda: Az, Orta, Tam. R2 ile yan yana. Ateş ve duman karesi. Sonra DUR; hangi dozun Tam ayarı olacağını sor ve onay iste.

AŞAMA B
- Karar sunucudadır ki herkes aynı şeyi görsün. server/blitz.js ölüm olayına (type: 'death') ve fp_combat.js'in hits[] kaydına cut: 'head' | 'arm' eklenir. Yalnız öldürücü ağır vuruş, savuruş ya da karşı saldırıda; saplamada ve okta olmaz. Oran yaklaşık %20. Hasarı ve dengeyi değiştirmez.
- Dikkat: kendi vuruşumuzda ölüm paketten önce işlenir (units.js → onHit, die); cut bilgisi iki yoldan da aynı gelmeli, baş iki kez kopmamalı.
- fp/gore.js: sabit havuz (12 baş, 12 kol, 24 miğfer, 160 yer lekesi). Gövdedeki kesik için Ajan 6'nın bayrağını kullan; units.js'e hook yaz.
- juice.js'teki kıvılcım, toz, alev ve yazı korunur; kan ona eklenir. Kuşbakışında küçük yer lekesi yeter.
- kule_kan: Tam / Az (kopma yok, az kan) / Kapalı (kan yok). Ayar düğmesi için Ajan 15'e hook.

ÖLÇÜT: 0,5 ms GPU, en çok 4 çizim çağrısı; 15 kişilik dövüşte kare atlaması yok; death_cut.test.js: ok ve saplamada kopma yok, iki istemcide aynı sonuç, oran beklenen aralıkta.
```

### Dalga 2

#### Ajan 8 · Zırh, kıyafet ve arma

```text
SEN AJAN 8: ZIRH, KIYAFET VE ARMA. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü, art/gorsel/OKU.md'yi ve Ajan 6'nın giyim yuvalarını (art/units/rig.py) oku. Referans: R1 (ana), R2, R5.

AŞAMA A: Ajan 6'nın gövdesine giydirilen takımlar.
1. Kılıçlı (soldier): kapitone zırh, zincir gömlek, demir başlık ya da burunluklu miğfer, takım renginde üstlük, deri kemer ve kese.
2. Okçu (archer): deri yelek, kukuleta ya da hafif başlık, kolluk, sadak, bel bıçağı.
3. Şövalye (paladin): tam plaka, siperli miğfer, zincir etek, perçinli omuzluk, armalı üstlük.
4. Her sınıfta en az üç miğfer ve iki gövde çeşidi; kir, ezik, pas ve yırtık derecesi farklı.
5. art/units/heraldry.py: özgün arma takımı. Ana motif kule; sekiz takım rengi için sekiz bölünme (dörtlü, çapraz, şerit…). Renk körü oyuncu takımı desenden de ayırır. Referanstaki aslan ve haçlı armalar kullanılmaz.
6. Aşçı ve madenci işçiler aynı dilde yenilenir.

ÖNİZLEME: üç sınıf R1 kompozisyonunda yan yana; aynı sınıftan altı farklı asker; sekiz takımın arma tablosu; miğfer ve göğüs yakın planı; sınıfların kuşbakışı boyundaki görünümü; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B: Ajan 1'in pisir.py aracıyla dokuları pişir, Ajan 6'nın dışa aktarıcısıyla unit_*.kfp üret. Takım rengi yalnız kumaş ve boyada; metal doğal kalır.

ÖLÇÜT: zincir örgü dokudan değil derinlikten okunur (normal ve pürüz); kumaş gövdeye yapışmaz, katlanır; hareket ederken zırh parçaları iç içe geçmez; 30 m'de üç sınıf silüetten ayrılır.
```

#### Ajan 9 · Silahlar ve göz modundaki eller

```text
SEN AJAN 9: SİLAHLAR VE GÖZ MODUNDAKİ ELLER. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/gorsel/OKU.md'yi oku. Referans: R3 (ana: eldivenli eller, kanlı kılıç), R1 ve R2 (mızrak, kalkan).

AŞAMA A
1. Askerlerin silahları: kılıç, mızrak, savaş baltası, topuz, uzun yay, ok, hançer. Kalkanlar: damla, yuvarlak, düz üst kenarlı. Balçak, perçin, sap sargısı, kenar çentiği gerçek geometri ve normal dokuyla. Yalnız görünüş çeşididir: aynı sınıfın hasarı ve menzili değişmez.
2. Göz modu: deri eldiven üstünde plaka parmaklar, bilekte zincir, kolda kir ve çizik. Komutanın mızrağı ve kalkanı bugün ekranın alt yarısını kaplıyor: kadrajı daralt, nişangâhın çevresini aç.
3. Kalkanın iç yüzü: tahta damarı, deri kayış, demir bağlantı.
4. Atın boynu ve yelesi, dizgin, eyer başı.

SINIR: komutan atlıdır; silahı mızrak ve kalkandır. Saldırı menzili, klip adları (thrust, sweepR, sweepWide, heavy) ve vuruş anları aynı kalır. viewmodel.tip mızrak ucunu göstermeyi sürdürür.

ÖNİZLEME: silah ve kalkan tablosu; göz görünümü R3 ile yan yana, dört durumda (bekleme, savuruş, kalkan, koşu); kanlı ve yağmurlu hâl; eski ve yeni ekran kaplama oranı; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B: export_viewmodel.py, viewmodel.js. uWear'a kan ve ıslaklık katmanı ekle; kanı Ajan 7'nin olayından al. Asker silahlarını Ajan 6'nın silah yuvasına bağla.

ÖLÇÜT: 0,4 ms GPU, 6 MB; bekleme pozunda eller ve silah ekranın en çok %28'ini kaplar, ortadaki üçte bir açık kalır; 390 px genişlikte de okunur; dalış ve çıkış geçişleri bozulmaz.
```

#### Ajan 10 · At, atlı ve Baş Komutan

```text
SEN AJAN 10: AT, ATLI VE BAŞ KOMUTAN. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/gorsel/OKU.md'yi, sonra Ajan 6 ve 8'in çıktısını oku. Referans: R1 ve R2'nin malzeme kalitesi (referanslarda at yok; anatomi gerçek savaş atına göre).

AŞAMA A
1. Savaş atı: gerçek kas ve eklem yapısı, dört don rengi (doru, yağız, kır, al), yele ve kuyruk tutamları, ıslak ve çamurlu bacak.
2. Atlı (knight): zincir ve plaka karışık binici, at örtüsü takım renginde, ucu yıpranmış; eyer, üzengi, dizgin.
3. Baş Komutan: ordunun en görkemlisi ama abartısız. Siperli miğfer ve tuğ, işlemeli plaka, pelerin, atta alın zırhı ve armalı örtü. 60 m'den ve kuşbakışından hemen tanınır.
4. Kurt ve alfa kurt: gerçekçi oran, kürk kartları, yara izi, ıslak tüy.

SINIR: HEIGHT (atlı 1,45 m, komutan 2,05 m), gövde yarıçapları, komutan kemik adları ve göz yüksekliği aynı kalır. Göz modunda görünen gövde Ajan 9'undur; renk ve malzeme onunla eşleşir.

ÖNİZLEME: at anatomisi (yandan, önden, dörtnal karesi); dört don; atlı ve komutan yan yana; komutanın eski ve yeni hâli; kurt sürüsü; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B: Ajan 6'nın dışa aktarıcısıyla unit_knight, unit_commander, unit_wolf, unit_wolf_alpha. units.js'teki HORSE adım uzunluklarıyla uyumu doğrula, gerekirse yeni değerleri hook olarak ver.

ÖLÇÜT: komutan yakın ağı en çok 45 bin üçgen; toynak yerde kaymaz (en çok 2 cm); örtü dörtnalda bacağa girmez; komutan 20 kişilik kalabalıkta 1 saniyede bulunur.
```

#### Ajan 11 · Hareket ve animasyon

```text
SEN AJAN 11: HAREKET VE ANİMASYON. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve Ajan 6'nın iskelet tanımını (art/units/rig.py) oku. Referans: R2 (savuruş), R3 (hücum), R1 (tehdit duruşu), R4 (saf bekleyişi).

SORUN: hareketler kısa ve birbirinin aynı; her klip 20 kare. Vuruşlarda ağırlık az.

AŞAMA A: Blender'da, Ajan 6'nın gövdesinde.
1. Kılıçlı ve şövalye: üç saldırı (yandan, tepeden, saplama), kalkanla karşılama, sendeleme, tehdit ve nara.
2. Okçu: gerçek çekiş, nişan, bırakış; yaylım duruşu.
3. Bekleyiş: ağırlık değiştirme, omza yaslanan silah, etrafa bakış. Yan yana duranlar aynı anda aynı hareketi yapmaz.
4. Yürüyüş ve koşu: ağırlıklı adım, zırhlıda daha ağır; hücum koşusu ayrı.
5. Ölüm: öne, arkaya, yana, diz üstü; başsız çöküş ve kolsuz sendeleme (art/units/motion_death.py, Ajan 7'nin onaylanan kurgusuna göre).
6. At: dörtnal, ani duruş, şahlanma, düşüş.

SINIR: vuruş karesi (hit) ve klip süresi sunucudaki saldırı süresine oturur. Var olan klip adları kalır; yenileri eklenir (attack2, attack3, death2…). Dosya büyümesin diye kare sayısı klibe göre değişebilir: biçim değişikliğini Ajan 6 ile hook üzerinden netleştir.

ÖNİZLEME: her hareket için 8 karelik şerit ve 2–4 saniyelik video; saldırıların eskiyle yan yana karşılaştırması; 12 kişilik çarpışma sahnesi (6 saniye). Sonra DUR ve onay iste.

AŞAMA B: pişir, dışa aktar. units.js'te klip seçimi ve geçiş için hook: ölüm klibi kx/ky yönüne ve cut alanına göre seçilir; saldırı çeşidi birim kimliğinden türer. Kuşbakışı kareleri Ajan 14'e.

ÖLÇÜT: basan ayak en çok 1 cm kayar; darbe anı sunucunun hasar anından en çok 50 ms sapar; yan yana 8 asker 3 saniye izlenince eşzamanlı hareket görülmez; atlı 6,8 m/sn üstünde kaymaz.
```

#### Ajan 12 · Kamplar ve kuşatma araçları

```text
SEN AJAN 12: KAMPLAR VE KUŞATMA ARAÇLARI. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü, art/gorsel/OKU.md'yi ve Ajan 2'nin onaylanan yapı dilini oku. Referans: R3 (çizgili çadırlar, sancaklar), R6 ve R7 (mancınık, araba), R5 (iskele).

AŞAMA A: hepsi beş seviye; seviye arttıkça büyür, zenginleşir, sağlamlaşır.
1. Atlı Kışlası (camp_knight): çizgili çadır, talim direği, silahlık, ahır bölmesi.
2. Okçu kampı (camp_archer): hedef tahtaları, ok fıçıları, atış siperi.
3. Maden Ocağı (camp_mine): kaya ağzı, destek kirişleri, ray, cevher arabası.
4. Aşçı kampı (camp_cook): kazan, ocak, erzak, tüten et.
5. İzci kulesi (scout), Oduncu (lumber), Sınır Karakolu (outpost).
6. Kuşatma: mancınık (def_catapult'ün üstündeki silah, Ajan 2 ile uyumlu), siper kalkanı, merdiven, yük arabası. Bunlar süs parçasıdır, yeni birim eklenmez.
7. Kurt ini, totem, kapan: karanlık ve ürkütücü; kemikler Ajan 3'ün takımından.

SINIR: 2×2 hücre ayak izi, merkez, dosya adları ve ateş yerleri korunur. Takım rengi çadır çizgisinde ve sancakta.

ÖNİZLEME: her yapının Sv.1, 3, 5 hâli; R3 ışığında kamp alanı; R6 ışığında kuşatma köşesi; bütün yapıların kuşbakışı tablosu; §4'teki standart set. Sonra DUR ve onay iste.

AŞAMA B: export_structs.py --only=... ile dışa aktar (betik Ajan 2'nin; değişiklik gerekiyorsa hook). Ateş, duman, bayrak ve fener yerlerini structures_data.js için hook olarak ver.

ÖLÇÜT: yapı başına yakın 18 bin, uzak 2 bin üçgen; oyuncu etikete bakmadan hangi kamp olduğunu bilir; yapılar Ajan 2'nin kalesiyle aynı dünyadan görünür.
```

#### Ajan 13 · Render motoru ve son görüntü

```text
SEN AJAN 13: RENDER MOTORU VE SON GÖRÜNTÜ. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve client/js/fp/renderer.js'in başındaki kuralları oku. Referans: yedisi de.

SORUN: görüntü düz. Temas gölgesi yok, uzak gölge yok, ışık havada görünmüyor, renk ayarı tek.

AŞAMA A: bugünkü oyun sahnesinde, her biri açılıp kapanabilen katmanlar.
1. Ortam gölgesi (GTAO, yarım çözünürlük): zırh kıvrımı, ot dibi, taş derzi.
2. Kademeli gölge: yakın keskin, uzak yumuşak, 60 m'ye kadar.
3. Hava ışığı: sisin içinde güneş ve ateş huzmesi, ucuz yöntemle.
4. Ateş ışıkları: yakındaki 8 meşale ve yangın, askerleri ve zemini gerçekten aydınlatır.
5. Renk ayarı: Ajan 5'in dört havası için ayrı renk eğrisi; doygunluk bugünkünden düşük, siyahlar ezilmez.
6. Kenar yumuşatma ve uzak ayrıntı titremesi.
7. Göz modunda hafif alan derinliği yalnız dalışta; savaşta görüş net kalır.

ÖNİZLEME: her katman için kapalı/açık yan yana ve maliyeti (ms); hepsi açıkken R3, R6 ve R7 açılarına yakın üç oyun karesi; high, balanced ve eco karşılaştırması. Sonra DUR ve onay iste.

AŞAMA B: onaylanan katmanlar kalite profiline bağlanır. Yeni dokular için ekran kartı belleğini ölç (hedef en çok 900 MB). Sıkıştırılmış doku (KTX2) kazandırıyorsa ölçümle öner; yeni kütüphane eklemeden önce sor. Uyarlamalı çözünürlük ve takılmasız geçiş korunur.

ÖLÇÜT: gölge + son işlem 2,3 ms; 8'li haritada p99 en çok 17,5 ms (art/_tmp/fpdev/g1/olc.mjs, 3 tekrar, aynı koşuda önce/sonra); balanced ve eco bugünkünden yavaş değil; 50 ms üstü kare yok.
```

### Dalga 3

#### Ajan 14 · Kuşbakışı görünüm

```text
SEN AJAN 14: KUŞBAKIŞI GÖRÜNÜM. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md §1–§4'ü ve art/build_assets.py'nin başını oku. Referans: R6 (yüksekten kuşatma), R4 (soluk renk). Onaylanan bütün modeller girdindir.

GÖREV: kuşbakışı ile göz modu aynı oyun gibi görünsün. Yeni modellerden sprite, yapı, dekor ve harita karolarını yeniden çiz.

AŞAMA A: --trial klasörüne, oyuna dokunmadan.
1. Bir kılıçlı, okçu, şövalye, atlı ve komutan: bütün yönler, dört klip.
2. Kale Sv.1/3/5, bir kamp, sur, kule; hasarlı hâlleri.
3. m2'nin bir karosu: yaz gündüz, yaz gece, sonbahar yağmurlu.
4. Dekor: asılı adam ağacı, iskelet kümesi, tekne; küçük boyda okunacak kadar sade.
5. Okunabilirlik: gerçek oranlı asker kuşbakışında incelir. Üç çözüm göster: olduğu gibi, %15 büyük, silahı ve miğferi belirgin.

ÖNİZLEME: aynı oyun karesinin eski ve yeni hâli (yakın, orta, uzak yakınlaştırma; gündüz ve gece); üç ölçek seçeneği yan yana; sekiz takım rengi; tahmini toplam render süresi (küçük bir parçayı ölçerek) ve toplam dosya boyutu. Sonra DUR; hangi ölçeğin kullanılacağını sor ve onay iste.

AŞAMA B
- Sıra: birlikler, yapılar, dekor, m2 karoları. Öteki haritalar (m3, m6, m8) ayrı onayla.
- Uzun işler run_army_structures_ultra.ps1 düzeniyle, kaldığı yerden sürebilecek biçimde. Her toplu çizimden sonra check_renders.py.
- manifest alanları, çapa noktaları, meşale ve el konumları yeni karelerden yeniden ölçülür. gpu.js'in shader metin kuralı (sözleşme §7) korunur.
- Kıta karoları bugün yaklaşık 980 MB. Hepsi değişirse git deposu o kadar büyür: push'tan önce kullanıcıya boyutu söyle ve sor. Diskte 40 GB'den az boş yer varsa toplu çizime başlama, bildir.

BÖLGE SINIRLARI (kullanıcı isteği, 26 Aralık 2026; yapıldı: client/js/scene/sinir.js + borders.js + gpu.js CizgiAgi)
- Yumuşak kontur: keskin köşe yok; kıyıda, kayada ve köprüde kırık düz çizgi görünmez (süzgeç + Chaikin köşe kesme).
- Tok çizgi: dışta yarı saydam koyu gölge, ortada oyuncu renginde kalın ana çizgi, içe doğru sönen hafif renk ışıması.
- Komşu sınırı: her krallığın çizgisi kendi toprağına çekilir, arada koyu oluk kalır; müttefik arası kesikli dostluk hattı.
- Doku: düz vektör değil, elle çekilmiş gibi oynayan kalınlık; sahipsiz bölge arası parşömen renginde kesik çizgi.
- Gece, gündüz ve her mevsimde gözü yormaz. Yalnız istemci çizimi değişir: bölge mantığı, koordinat ve seçim aynı kalır.
- Yeni renk, sprite ya da karo çizilince bu sınırlar yeniden denenir (yakın, orta, uzak; kar; ittifak).

ÖLÇÜT: sınıf ve takım 1 saniyede seçilir (küçültülmüş ekran görüntüsünde göster); toplam sprite boyutu bugünkünü %10'dan fazla aşmaz; çizim çağrısı artmaz; göz moduna geçişte renk ve ışık sıçramaz.
```

#### Ajan 15 · Birleştirme, onay panosu ve son denetim

```text
SEN AJAN 15: BİRLEŞTİRME, ONAY PANOSU VE SON DENETİM. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame).
Önce docs/GORSEL_15_AJAN.md'nin tamamını, AGENTS_CONTRACT.md'yi ve client/js/fp/SOZLESME.md'yi oku. Referans: yedisi de.

Tek başına çalışırsın: öteki ajanlar bitmiş olmalı. Hook uygulamak için her dosyayı yazabilirsin.

AŞAMA A
1. Bütün ajanların hooks listesini topla; çakışanları ve eksikleri tabloya dök.
2. Onay panosu: art/_tmp/gorsel/onay/index.html. Ajan başına referans, önizleme, oyun içi görüntü ve durum (onaylı, düzeltilecek, bekliyor).
3. Bugünkü hâlin ölçümü: kare süresi, GPU süresi, bellek, indirme boyutu, ilk giriş süresi.
Panoyu göster, birleştirme sırasını söyle, onay iste.

AŞAMA B
1. props ve gore modüllerini index.js sırasına ekle (structures'tan sonra props, units'ten sonra gore). Hook'ları tek tek uygula; her birinden sonra npm run check.
2. Ayarlar: Kan ve vahşet (Tam / Az / Kapalı) ve görüntü kalitesi. İlk açılışta mobilde Az, masaüstünde Tam.
3. Göz arayüzünü sadeleştir: ipuçları ve emir listesi görüntüyü kapatmasın. Yalnız konum ve saydamlık; işlev aynı.
4. Gerçek maçta 7 referans karesi: her referansa en yakın sahneyi oyunda kur, yan yana koy.
5. Denetim: npm run check, npm test, 4 harita, 5 mevsim, gündüz ve gece, 30 kez göze girip çıkma, 15 kişilik dövüş, kale yıkımı, yeniden bağlanma. Bağımsız olanları aynı anda çalıştır, hiçbirini atlama; ölçümler sırasında başka ağır iş çalışmasın.
6. AGENTS_CONTRACT.md ve SOZLESME.md'ye yeni modülleri, alanları (cut, wet, lightning) ve varlık biçimini yaz.

ÖLÇÜT: p99 en çok 17,5 ms, toplam GPU en çok 12 ms, ilk göz girişi bugünkünden en çok 1 sn uzun, konsolda hata yok, bütün testler geçiyor. Referansa göre hâlâ zayıf kalan üç noktayı açıkça yaz.
BİTİŞ: yan yana 7 kareyi göster ve push için onay iste.
```

---

## 6. Başlatma prompt'u

Ajanları tek oturumdan yönetmek için yeni bir oturuma bunu yapıştır:

```text
docs/GORSEL_15_AJAN.md'yi oku. Sen baş orkestratörsün; alt ajan kullanmana izin veriyorum.

1. Disk boş alanını ve kalan kullanım hakkını kontrol et, bana söyle.
2. Ajan 1'in Aşama A'sını çalıştır. Onay görsellerini bana göster ve dur.
3. Onayımdan sonra Ajan 1'in Aşama B'sini bitir. Ardından Ajan 2, 3, 4, 5, 6 ve 7'nin yalnız Aşama A'sını çalıştır; aynı anda en çok 3 ajan, Cycles render'ı aynı anda tek ajanda.
4. Her ajan bittikçe onay görsellerini aç, kendin de bak, referansla yan yana göster ve kalan eksikleri yaz. Beğenmediğini bana göstermeden önce bir kez düzelttir.
5. "ONAY <no>", "DÜZELT <no>: …" ya da "ATLA <no>" yazmamı bekle. Onaylanmayan hiçbir şeyi oyuna bağlama, push etme.
6. Onaylananların Aşama B'sini çalıştır, gerçek maçtan görüntü göster, ikinci onayımdan sonra render dalına gönder.
7. Dalga 1 bitince Dalga 2'ye, sonra Dalga 3'e aynı düzenle geç. Her dalganın başında bana sor.
```

## 7. Başlamadan önce bilmen gerekenler

- **Disk dolu.** C: sürücüsünde 15 GB boş yer var (%99 dolu, 25 Aralık 2026). Önizlemeler sığar; harita karoları için en az 40 GB gerekir. En büyük iki klasör: `art/trailer/out` (12 GB) ve `art/_tmp` (9,7 GB). İçlerinde bitmiş filmin kaynakları ve test araçları var; neyin silineceğine sen karar ver.
- **Eski planla çakışma.** 30 ajanlık planın kalan Dalga 2 ajanları aynı dosyalara yazıyor. İki planı aynı anda çalıştırma. Öneri: önce Dalga 2'nin kalan oynanış ajanları (1, 2, 4, 6, 19, 21, 22, 24) koşsun; 18 (efektler) ve 20 (kamera, gökyüzü) atlansın, çünkü bu planda Ajan 5, 7, 9 ve 13 o dosyaları yeniden yapıyor.
- **Kullanım hakkı.** Önceki 12 ajanlık dalga haftalık hakkın yaklaşık %22'sini harcamıştı. Bu plan iki aşamalı olduğu için daha çok ister; dalgaları ayrı günlere böl.
- **Depo boyutu.** Kıta karolarının tamamı değişirse git deposuna yaklaşık 1 GB eklenir. Ajan 14 bunun için ayrıca onay ister.
