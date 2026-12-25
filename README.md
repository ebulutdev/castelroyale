# Kule İttifakı

2 kişilik **co-op** izometrik kule savunma / strateji oyunu. Bir oyuncu **Kırmızı**, diğeri **Mavi** kuleyi yönetir.
Her iki kuleye aynı anda goblin dalgaları gelir; oyuncular birbirine altın gönderebilir ve
**👁 İzle** düğmesiyle müttefikin kulesini canlı izleyebilir. Kulelerden biri yıkılırsa oyun biter.

Hedef platform: iOS ve Android (web teknolojisi + ileride Capacitor ile paketleme).

## Çalıştırma

```powershell
npm install
npm start
```

- Tarayıcıda: http://localhost:3000 → **Oda Oluştur**
- İkinci oyuncu sayfayı açınca otomatik eşleşir (ya da `http://localhost:3000/?room=KOD` linkiyle aynı odaya girer).
- Telefondan test: aynı Wi-Fi'de, sunucunun konsola yazdığı `http://192.168.x.x:3000` adresini aç.

## Yapı

```
server/
  index.js     Express + Socket.io, oda oluşturma/katılma
  game.js      Otoriter oyun döngüsü (10 Hz): altın, dalgalar, kule atışı, yardım
client/
  index.html   Menü + HUD (HTML arayüz)
  style.css
  js/main.js   Bağlantı, arayüz, aksiyonlar
  js/scene.js  Phaser sahnesi: görünen takımın üssü, düşmanlar, oklar, izleme modu
  js/tower.js  Prosedürel kule (seviyeye göre büyür, çatı takım renginde)
  js/decor.js  Zemin, yollar, çitler, taş duvarlar, eşyalar
  js/iso.js    İzometrik izdüşüm ve çizim yardımcıları
  js/config.js Sunucu adresi (mobil derlemede buraya gerçek adres yazılır)
  vendor/      phaser.min.js, socket.io.min.js (npm install ile kopyalanır)
docs/concept.webp  Görsel referans
```

## Oyun kuralları (server/game.js → CONFIG)

- Açılışta otomatik eşleşme: ilk oyuncu kırmızı, ikinci mavi (`?room=KOD` ile belirli oda).
- **Açılış:** maç başlarken kısa sinematik: iki kule tek ekranda görünür, kamera kendi kulene süzülür ve üssüne geçer (dokununca atlanır).
- **Hazırlık (süresiz):** her kule 3 sn'de bir asker üretir (en fazla 16); kendi kulene dokunmak üretimi hızlandırır.
- **Ekran bölünür:** üstte rakibin üssü, altta seninki; her kule kendi yarısının ortasında. Arena bu iki üs haritasının birebir kopyasıdır (yolsuz, geniş çimenlik); çizgi kalkınca aralarındaki nehir ve sağ/sol köprüler görünür.
- **Tek harita:** üssün ve rakibin üssü aynı haritadadır (arada nehir). Haritayı parmakla sürükleyerek rakip tarafa kadar gezebilirsin; parmağını hızlı bırakınca harita süzülüp yavaşlar.
- **Saldırı:** askerlerini seç, nehrin ötesine (rakip tarafa) dokun. Bir oyuncu bunu yaptığı an iki ordu da savaşa girer; görüntü hiç değişmeden savaş başlar ve ekranda kimin saldırdığı yazar.
- **Savaş (süresiz):** askerler çimenden yürüyüp iki köprüden geçerek rakip askerlerle ve kuleyle savaşır, kuleler ok atar.
  Kulesi yıkılan ya da ordusu tamamen yok olan turu kaybeder. İstenirse PREP_TIME / BATTLE_TIME (sn) ortam değişkenleriyle süre konabilir; süre biterse kulesinde daha çok can kalan kazanır.
- **Yakınlaştırma:** iki parmakla sıkıştır (parmakların ortasına doğru, birlikte kaydırınca harita da kayar), fare tekerleği (imlecin altına), boş zemine çift dokunuş (oraya yakınlaş / yakınken tüm harita), sağdaki **+ / − / ⤢** düğmeleri. En uzakta ekran tamamen çimle dolu kalır, harita kenarının dışı hiç görünmez.
- 3 tur oynanır, 2 turu alan maçı kazanır; 10 sn sonra yeni maç başlar.
- Ekranda az yazı: yalnız süreli modda ince süre çubuğu, saldırı duyurusu, bölünme çizgisi ve kazananın renginde kenar parlaması.
- Kaydırma: sürükle; yakınlaştırma: iki parmak veya fare tekerleği.
- Hızlı test: `PREP_TIME=10` ortam değişkeni hazırlığı kısaltır (`.claude/launch.json` → game-test).

## Bariyerler
- **Yapı kartları** (alt kısım, ayrıntı: docs/KART_ARAYUZU.md): üç kategori madalyonu: **Kışla** (atlı kışlası, okçu kampı), **Hizmet** (maden, aşçı kampı), **Savunma** (ahşap/taş duvar, okçu, ateş, çifte kule, mancınık). Madalyona dokun → kartlar haritanın üzerinde kutusuz bir yelpaze olarak açılır (Savunma'nın 6 kartı kaydırmasız tek sıra). Kartta Blender stüdyo portresi (çerçeveden taşar; art/world/cards.py), bedel rozeti, ad ve nadirlik çerçevesi; kamplarda 0/2 sayacı, dolunca MAX. Altın yetmezse kart soluklaşır, rozet kırmızı olur, dokununca sallanır.
- Karta dokun → seçilir, deste kapanır; madalyon yukarı kalkıp takım renginde parlar ve seçili yapıyı gösterir. Aynı madalyona tekrar dokun = bırak. Haritaya dokunmak desteyi kapatır.
- Savunma kartını seç → haritada basılı tutup sürükle: düz sürükleme sıra halinde uzatır, çapraz sürükleme dikdörtgen alanı çevreler (önizleme yeşil/kırmızı).
- Kart seçili değilken: bariyere dokun = bir kademe yükselt; bariyere basılı tutup bırak = kaldır (puan geri gelir).
- Yalnızca hazırlıkta, üs haritasının her yerinde. Altın: başlangıç 300, her tur +100, en fazla 999 (sol üstteki ahşap tabelada). Test için START_GOLD / START_FOOD ortam değişkenleri. Yerleştirme bedeli 1/3/6/10/15/21.
- Arenada askerler bariyerlerin etrafından dolaşır ya da daha kısaysa kırar; kuleler ok, ateşli ok (yanma) ve mancınık taşı (alan hasarı) atar. Düzen maç boyunca kalır, savaş hasarı her tur sıfırlanır.
- Kulenin "önü" haritada üst taraftır (rakip oradan gelir).

## Kamplar ve ekonomi
- Kışla ve Hizmet kartları: at ahırı (şövalye), okçu kampı, maden ocağı, aşçı kampı. Kartı seç → haritaya dokun (2x2 alan, sürükleyerek yerini ayarla). Her türden en fazla 2.
- Bedel (altın): şövalye 14, okçu 10, maden 6, aşçı 6. Basılı tutup bırakınca kaldırılır, altın geri gelir.
- **Altın**: madenciler her 2.5 sn'de +1 getirir; madenci cevheri kazar, altını kuleye taşır.
- **Yemek**: her tur 40 ile başlar, aşçılar her 2 sn'de +1 pişirir (en fazla 99). Yemek yoksa asker üretilmez.
- Üretim: kule kılıçlı asker (1 yemek / 3 sn), ahır atlı şövalye (3 yemek / 7 sn), okçu kampı okçu (2 yemek / 5 sn). Ordu en fazla 20.
- Arenada şövalye hızlı ve dayanıklı, okçu 3.2 menzilden (nehrin üstünden de) ok atar. Kamplar arenada da durur, kırılabilir.

## Arayüz
- Sol üstte ahşap kaynak tabelası: altın, yemek, ordu (x/20). Değer artınca sayı zıplar, yemek bitince kırmızı yanıp söner. İkonlar Blender'da render edildi (art: -- icons).
- Kartların köşesindeki altın rozet bedeli gösterir; yetmiyorsa kart soluk, rozet kırmızı olur.

## Birlik kontrolü
- Doğan birlik kendi kampının önünde sıraya girer (kule askerleri kulenin önünde).
- Seçim (`client/js/scene/select.js`):
  - **Dokun**: birliği seç / bırak (seçime ekler). Seçili birliğin ayağında takım renginde halka, başının üstünde işaret.
  - **Çift dokun**: ekranda görünen aynı türden tüm birlikler.
  - **Uzun bas + sürükle** (boş zeminde): kutu seçimi; sürüklerken kutuya girenler önizlenir, köşede kaç birlik seçileceği yazar.
  - **Alt panel**: seçili sayı ve türlere göre dağılım (Kılıçlı/Okçu/Atlı); türe dokun = yalnız o tür, **Tümü** = bütün ordu, **✕** = bırak.
- Seçiliyken haritada bir yere dokun: birlikler oraya gidip düzenli saflar halinde bekler. Her birliğin varacağı yuva ve yolu kısa süre çizilir (sunucudaki dizilişle birebir). Rakip kulenin yanına dokunmak saldırı emridir (kırmızı işaret). Seçim emirden sonra kalır, yeni hedef verilebilir. Hazırlıkta üste, savaşta arenada çalışır.
- Savaş başında birlikler üste bıraktığın yerlerden arenaya geçer. Savaşta beklettiğin birlikler yanlarına gelen düşmanla savaşır; rakip kulenin yanına gönderirsen saldırıya geçer.
- Yapı alanı üs haritasının tamamıdır (nehre ~2 hücre pay kalır).

## Özel güçler
Her birlik türünün kendine has, bekleme süreli gücü vardır (server/game.js → SKILLS):
- **Asker – Kılıç Fırtınası** (9 sn): çevresinde 2+ düşman varsa (ya da canı yarının altındaysa) kılıcını açıp döner; 1,35 hücredeki herkese 1,8 kat hasar verir ve iter.
- **Şövalye – Hücum** (10 sn): 1,5–5,5 hücre ötedeki düşmana yol açıksa at şaha kalkar, sonra 2,6 kat hızla dörtnala dalar. Çarpışmada 2,5 kat hasar, 1,6 sn sersemletme, savurma; yanındakiler de sersemler. Hedef yolda düşerse en yakın düşmana döner.
- **Okçu – Ok Yağmuru** (11 sn): menzilindeki en kalabalık kümeye (2+ düşman) gökten ok yağdırır; 1,4 hücrede 2,4 kat hasar.
- Mancınık taşı da isabet ettiği birlikleri 0,9 sn sersemletir. Sersemleyen birlik yürüyemez, saldıramaz; başının üstünde yıldızlar döner.

## Animasyonlar
Birlikler Blender'da eklemli iskeletle (bel, boyun, omuz, dirsek, bilek, kalça, diz; atta boyun, baş, kuyruk, diz/topuk) kurulur ve her animasyon kare kare pozlanır. Kod `art/units/` altında parçalıdır (`art/units_anim.py` bunları sırayla yükler):
  - `core.py` yardımcılar ve Pose · `gear.py` teçhizat (miğfer, örgü zırh, cüppe, kılıç, kalkan, sadak, eyer, dizgin, at yüz zırhı) · `rig.py` iskeletler
  - `motion_human.py` / `motion_horse.py` hareketler · `roster.py` birlik tablosu (hangi teçhizat + animasyon) · `render.py` ışık, render, paketleme
  - Yeni teçhizat: `gear.py`'ye fonksiyon ekle, `rig.py`'de bir cfg anahtarına bağla, `roster.py`'de birliğe ver.
- **İnsan**: bekleme, etrafa bakınma, yürüyüş ve koşu ters kinematikle: ayak basış boyunca yerde sabit kalır (topuk vuruşu → düz taban → parmak itişi), kalça yüksekliği basan bacaktan hesaplanır, leğen döner/eğilir, omuzlar karşı yönde salınır; saldırı (kaldır–tepe–vuruş–takip), acı, bayılma/sersemleme, ölüm (darbe → dizler çöker → sırt üstü düşer), özel güç.
- **At + binici**: bekleme (bir arka ayağını dinlendirir), otlama, 4 vuruşlu yürüyüş ve dörtnal 4 bacak IK ile (`motion_horse.py → horse_gait`): toynak basışta yere çivili (kayma 0 mm), ön diz geriye, arka topuk öne katlanır, basan bacaklar gerilirse gövde alçalır; kuyruk ve binici pelerini gecikmeli savrulur (`secondary`). 10 karelik saldırı (hazırlık–vuruş 5–takip, at ön toynağıyla eşzamanlı), acı, sersemleme, şaha kalkıp hücum, ölüm (at diz çöküp yan yatar, binici yanına savrulur).
- Yönler (`render.py → COMBAT_FACINGS`): savaşçılar 5 yönden (çapraz-ön, çapraz-arka, yan, aşağı, yukarı), aynalamayla 8 yön; işçiler 2 yön. Ek yönlerde yalnız bekleme/yürüyüş/koşu/saldırı (`EXTRA_FACING_ANIMS`), diğerleri istemcide çapraz yöne düşer. Kırpılmış karelerle tek atlasa paketlenir (`unit_*.webp` + `.json`; PNG kayıpsız kaynak).
- Tek oturum render: tüm pozlar zaman çizelgesine anahtar kare olarak yazılır, `render(animation=True)` ile sahne GPU’da kalarak çizilir (`use_persistent_data`); gölge yakalayıcı geçişi aynı geçişte compositor ile EXR’a yazılır (ikinci maske render’ı yok). Asker ~33 sn.
- Oyunda (`client/js/unitfx.js`): durum önceliği ölüm > sersem > güç > saldırı > acı > koşu/yürüyüş > bekleme çeşitleri. Adım hızı manifestteki `speed` değerine göre birimin gerçek hızına eşitlenir (ayak kaymaz); yön değişimi gecikmeli, aynalamada orijin de aynalanır (yana sıçrama yok), hareket sunucu güncellemeleri arasında sabit hızla. Vuruş karesinde kılıç izi, darbede kan damlaları, ölümde yerde kan birikintisi; ceset bir süre kalıp solar.
- Malzemeler (`gear.py → UNIT_MATS`): birliklere özel `u_*` malzemeler; girintilerde AO kirlenmesi, keskin kenarlarda aşınma parlaması, tende alt yüzey saçılması, kumaşta kadifemsi parlaklık, metalde ince vernik. Bina/kule malzemeleri etkilenmez (`MAT_REMAP`).
- Kancalar (`core.py → RIG_HOOKS`, `P.vars`): eklem dışı parçalar poza göre güncellenir: yay kirişi çekişte ele gider, yay bükülür, ok görünür (`draw`); ölümde kılıç ve kalkan elden fırlayıp yere yatar (`drop`).
- Saldırı: gerilme → hızlı vuruş → takip/aşma → geri sekme; kalça vuruşu başlatır, ön ayak adım atar. Bekleme: ayaklar yerde, ağırlık bacaktan bacağa geçer.
- Gölgeler: gölge düşüren yumuşak güneş + gölgesiz dolgu ve kontur ışığı (`render.py → UNIT_LIGHT`): birim parlak kalır, yer gölgesi açık ve yumuşak.
- Yakın plan kontrol: `-- closeup --only=soldier_red --anims=walk,run` (`art/_tmp/closeup_*.png`); `poses` ayrıca ayak kayması ölçümünü (mm) yazdırır.
- Pozları hızlıca görmek için: `-- poses --fast --only=soldier_red,knight_red` (`art/_tmp/poses_*.png`).

## Grafikler (Blender)

Tüm görseller `art/build_assets.py` ile Blender'da kodla modellenir ve Cycles (GPU/OptiX) ile
oyunun izometrik açısından render edilir → `client/assets/` (+ `manifest.json`: sprite boyutları,
çapa noktaları, dekor yerleşimi, baca/fener konumları).

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b -P art/build_assets.py -- all
# yalnızca birlik animasyonları: -- units   (tek birlik: --only=knight_red, hızlı deneme: --fast)
```

Parça parça: `ground`, `arena` (nehir şeridi), `props` (+ çimen öbekleri; ayrıca `tufts`), `towers`, `camps`, `barriers`, `units`, `icons`.
Kalite: `--quality=draft|final` (`--fast` = draft); örnek sayıları/eşikler `build_assets.py → RENDER_PROFILES`. GPU ayarları `configure_gpu_render` (ışık ağacı, firefly kırpma, persistent data).

Kod düzeni: `build_assets.py` çekirdek (projeksiyon, sahne, malzemeler, MB, render), dünya bölümleri `art/world/` (`ground`, `decor`, `barriers`, `towers`, `camps`, `icons`), birlikler `art/units/`.
- Malzemeler (`WORLD_MATS` + `layer_wear`): girinti AO kirlenmesi, kenar aşınması, bina diplerinde nem/yosun, kiremit/metalde vernik.
- Kuleler 3 hasar durumunda (`towers.py → DAMAGE_STATES`): sağlam > %66, hasarlı (kiremit delikleri, çatlak, is, moloz) > %33, yıkık (çökmüş çatı, kömürleşmiş kirişler, moloz yığını). İstemci can oranına göre sprite değiştirir, yıkıkta ateş ve duman çıkar.
- İkonlar 3 noktalı stüdyo ışığıyla (`icons.py → ICON_LIGHT`, AgX kontrast).
- İstemci (`client/js/worldfx.js`): nehirde akan su shader’ı (suyu renginden tanır; kırılma, kıyı köpüğü, parıltı), rüzgârda sallanan ve birim geçince açılan çimen öbekleri, vuruş karesinde yerel hit-stop (yalnız vuran/vurulan donar, ağ senkronu bozulmaz).
`art/preview.py` render'ları gri zemine dizip önizleme oluşturur.

## Mobil (sonraki adım)

`client/` klasörü bağımsız bir web uygulamasıdır; Capacitor ile iOS/Android'e sarılabilir
(`webDir: "client"`). Mobil derlemede `client/js/config.js` içindeki `MOBILE_SERVER`
gerçek sunucu adresine ayarlanmalı.

## Savaş sisi (bulutlar) ve Gözcü

- Rakip yarı saha 12 parça hacimsel bulutla örtülüdür. Bulutlar Blender'da render edilir (`-- clouds`).
- Açılış sinematiğinde iki kule görünür. Kamera kendi yarına inince köprüden yukarısı bulutlarla kaplanır.
- **Gözcü** (Hizmet destesi, 8 altın, en çok 2 tane): izci köprüden geçer, sis sınırında 6.5 sn gözetler (dolan altın kadran ve görüş konisi), parça açılınca kampa dönmeden açık çimenden bir sonraki sınıra geçer. İzci ekran dışındayken üst kenardaki dürbün rozetine dokunup ona bakabilirsin.
  Rakip kulesi en son görünür. Bulut altındaki rakip yapıları gizlidir; parça açılınca parlayarak belirir, savunma kulesi yakalanırsa pusula kırmızı ⚔️ ile uyarır.
- Savaşta askerlerin girdiği parçalar da açılır. Açılan yerler maç boyunca açık kalır.
- Ayrıntılı kod dökümanı: [docs/BULUT_GOZCU.md](docs/BULUT_GOZCU.md)
