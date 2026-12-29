# Canlı bölge: 7 ajanlık görev dökümanı

Hedef: karakol ve binalar geliştikçe o bölge de gelişsin. Çim yeşersin, yollar taşlansın, duvarları sarmaşık sarsın. İki bakışta da aynı görünsün: kuşbakışı ve komutan gözü.

5 geliştirme ajanı ve 2 test ajanı var. Dal: `render`. Tarih: 29 Aralık 2026.

- Ne yapılacağını görmek için: [§1](#1-oyunda-ne-değişecek) ve [§2](#2-bugünkü-durum-ölçülen-sorunlar)
- Kim ne yapıyor: [§3](#3-ajanlar-ve-sıra)
- Ajanlara verilecek görev metinleri: [§6](#6-görev-metinleri)
- Tek mesajla başlatmak için: [§7](#7-başlatma-metni)

---

## 1. Oyunda ne değişecek

Her bölgenin bir **imar kademesi** olur (1–5). Bölgedeki karakolun ya da kalenin seviyesi ile öteki binaların seviyelerinden hesaplanır.

| Kademe | Çim ve bitki | Yollar | Binalar |
|---|---|---|---|
| 1 | Bugünkü çim, ezilmiş toprak | Toprak patika | Çıplak duvar |
| 2 | Toprak daralır, ot öbekleri | Çakıllı patika | Duvar dibinde ot, ilk filizler |
| 3 | Daha gür çim, çalı, tek tük çiçek | Seyrek yassı taş | Köşelerde sarmaşık |
| 4 | Canlı yeşil, çiçek öbekleri, küçük ağaç | Sık kesme taş, arası otlu | Kalın gövdeli sarmaşık, temelde kökler |
| 5 | En gür hâl, kelebek ve güvercin | Tam kaldırım, kenarı yosun ve çiçek | Cepheyi saran köklü sarmaşık |

Bunların yanında:

- **Yollar kalıcı olur.** Yeni bina eklenince eski yol silinmez; bölgedeki her bina yola bağlı kalır.
- **Deniz kıtanın önüne geçmez.** Dalgalar küçülür, açık deniz koyulaşır, göller denizle aynı suya benzer.
- **Oda ekranı oynanacak haritayı gösterir.** Yeni çizilen harita, sunucu kapatılmadan havuza girer ve ilk sırada çıkar.

**Değişmeyenler:** can, hasar, maliyet, menzil, yapı ayak izi, çarpışma. Sarmaşık, yol ve süsler yalnız görüntüdür. Kıta karoları yeniden çizilmez; bu yüzden saatler süren harita çizimi gerekmez.

## 2. Bugünkü durum: ölçülen sorunlar

Ölçüm betikleri `art/_tmp/canli/olcum/` içinde (git dışı). Aynı betikler iş bitince yeniden koşturulur.

### 2.1 Yollar neden siliniyor

Yollar hiçbir yerde saklanmıyor. `client/js/cevre.js:116-134` her değişiklikte bütün ağı baştan kuruyor ve her binayı **o anki en yakın** komşusuna bağlıyor. Araya yeni bina girince eski bağ seçilmiyor, `client/js/scene/yerlesim.js` de o yolu söndürüp siliyor.

| Ölçüm (`yol_olc.mjs`, engelsiz arazi, 300 yapay yerleşim) | Bugün | Örnek kural |
|---|---|---|
| Yeni bina, başka yerdeki eski yolu bozdu | %35,2 | %0 |
| Bölge el değiştirince iç yollar bozuldu | %30,7 | %0 |

Örnek kural: her bina, **aynı bölgede kendinden önce kurulmuş** en yakın binaya bağlanır (`id` sırası). Yeni bina hiçbir eski bağı değiştiremez. Denenen kopya: `art/_tmp/canli/olcum/cevre_ornek.mjs`. Oyuna bağlanmadı, gerçek haritada denenmedi.

Yolun hiç çizilmediği iki durum daha var: bina 11 hücreden uzaksa (`YOL_EN_UZUN`) ve yolun dörtte birinden çoğu engele denk gelirse (`cevre.js:192`).

### 2.2 Çevre neden gelişmiyor

- `cevre.js` seviyeyi hiç okumuyor. `scene/yerlesim.js:97-100` yalnız seviye değiştiyse hesabı atlıyor.
- 7 kamp türünün 5'er seviyesi var ama zemini 2 resim: `kamp_yer_1`, `kamp_yer_2`. Oduncu hep birincide.
- Komutan gözünde yapı çevresi seviyeye bakmadan çiğnenmiş toprağa dönüyor (`fp/ground.js` → `syncWear`).
- Sarmaşık üreten işlev yok. Yosun var (`art/gorsel/malzeme.py` → `_yosun`), ot, çalı ve çiçek var (`orgu.py`, `cevre.py`).
- Hata: `fp/ground.js:553` ve `fp/flora.js:341` 2×2 bina kaymasını yalnız 11–14 kodlarına uyguluyor. İzci, oduncu ve karakolun (15–17) altındaki toprak yarım hücre kayık.

### 2.3 Deniz neden kıtadan ayrı duruyor

Lobi görüntüsünden ölçüldü (`su_olc.py`, önceki hâl `art/_tmp/canli/once_lobi.webp`):

| | Parlaklık | Kontrast | Doygunluk |
|---|---|---|---|
| Deniz | 0,275 | 0,073 | 0,60 |
| Kara | 0,283 | 0,091 | 0,45 |
| Göl | 0,209 | 0,035 | 0,57 |

| Gelen tespit | Kodda karşılığı |
|---|---|
| İki ayrı renk hattı | **Doğru.** Kıta Blender'da AgX ile sıkıştırılıyor (`build_assets.py:180`), deniz sıkıştırılmadan ekrana yazılıyor (`su.js`) |
| Kıta iki kez sönükleşiyor olabilir | **Yok.** Kuşbakışı harita Three.js değil Phaser; `toneMapping`, `toneMapped`, `SRGBColorSpace` ayarları burada bulunmaz |
| Dalga kıtaya göre çok iri | **Doğru.** Baskın dalga 56 px, göllerin eni 55–60 px. Nedeni uzaktan bakışta güçlenen 61 m'lik katman (`su.js` → `EN[2]`, `uzak`) |
| Göller denizden kopuk | **Doğru.** Göl rengi bilerek koyu, dalgası en çok %42, pırıltısı %35 (`suYuzu`) |
| Dalga kıyıda sönmüyor | **Doğru.** Kıyıda dalga %42'ye iniyor, sıfırlanmıyor (`n *= 0.42 + 0.58 * open`) |
| Açık deniz koyulaşmıyor | **Doğru.** Renk 1,45 m derinlikte sabitleniyor; kıyıya uzaklık bilgisi yok |
| Deniz karadan parlak | **Kısmen.** Ortalama parlaklık neredeyse eşit; denizi öne çıkaran doygunluğu ve iri dalgası |

### 2.4 Oda ekranı neden eski haritayı gösteriyor

- Harita oda kurulurken seçiliyor (`server/lobby.js` → `_haritaCek`) ve önizleme o haritayı istiyor (`lobbyUi.js:332`). Seçim doğru çalışıyor.
- Sunucu, hazır haritaları **yalnız açılışta** sayıyor (`server/map_pool.js` → `EKSIK`, `HAZIR`). Sonradan biten harita sunucu yeniden başlayana dek görünmüyor.
- Parşömenin arkasındaki kıta oda haritasına geçmiyor, lobide `m8` kalıyor (`main.js:1345`).
- Bugün hazır olanlar: `m2`, `m3`, `m6`, `m8`, `m8b`. `m8c`, `m8d` ve `m6b` haritalarının resimleri çizilmedi.

## 3. Ajanlar ve sıra

| No | Ajan | Ana aracı | Teslim ettiği |
|---|---|---|---|
| 1 | Yol ağı ve imar | JavaScript, Node testi | Kalıcı yollar, bölge kademesi, ötekilerin okuyacağı arayüz |
| 2 | Sarmaşık ve köklü bina | Blender 5.3 (Cycles, OptiX), Python | Kale, karakol ve kampların seviyeye göre sarmaşıklı, köklü hâli |
| 3 | Yol, döşeme ve zemin dokusu | Blender 5.3, Python, Pillow | 5 kademe yol, 5 kademe bina zemini, yeni bitkiler |
| 4 | Canlı bölge | Phaser WebGL ve three.js gölgelendirici | Yeşeren çim, ışık, gölge, kuş, kelebek, geçiş animasyonu |
| 5 | Deniz, göl ve oda ekranı | WebGL gölgelendirici, Node | Dengeli deniz, canlı havuz, doğru önizleme |
| 6 | Tester: görüntü ve oyun akışı | Gerçek maç, ekran görüntüsü | Görsel hata listesi ve düzeltmeler (Ajan 1, 2, 3'ün dosyaları) |
| 7 | Tester: hız ve dayanıklılık | Ölçüm betikleri, `npm test` | Hız raporu ve düzeltmeler (Ajan 4, 5'in dosyaları) |

```text
Adım 0   Ajan 1 tek başına: imar.js ve cevre.js arayüzü biter, testleri geçer
Adım 1   Ajan 2, 3, 4, 5 aynı anda (Blender çizimi sırayla, tek kilitle)
Adım 2   Orkestratör hook'ları uygular, iki bakışı gerçek maçta açar
Adım 3   Ajan 6 ve 7: test, düzeltme, yeniden test (en çok iki tur)
Adım 4   Son görseller ve ölçümler kullanıcıya gösterilir, sonra commit
```

Ajan 4, Ajan 3'ün resimlerini beklemez: olmayan parça için bugünkü resme düşer (§4.3).

## 4. Ortak arayüz

Ajan 1 kurar, öteki ajanlar yalnız okur. İmza değişikliği hook ile istenir.

### 4.1 `client/js/imar.js` (yeni)

```js
seviye(s)            // kale ve kamp: level (1..5) · kule 3,4,5,6 → 2,3,4,4 · sur → 0
imarHesapla(structs) // Map(zoneId → { puan: 0..1, kademe: 1..5, ownerId })
yolKademe(a, b)      // Math.round((seviye(a) + seviye(b)) / 2), 1..5
```

```text
merkez = bölgedeki kalenin ya da karakolun seviyesi (yoksa 0)
diger  = öteki kampların seviye toplamı + kulelerin seviye toplamı × 0,25
puan   = 0,45 × merkez / 5 + 0,55 × min(1, diger / 15)
kademe = 1 + floor(puan × 4,99)          yapısı olmayan bölge listede yoktur
```

| Örnek | Puan | Kademe |
|---|---|---|
| Kale Sv.1 + izci Sv.1 | 0,13 | 1 |
| Karakol Sv.3 + kamplar Sv.2 ve Sv.3 | 0,45 | 3 |
| Karakol Sv.4 + kamp toplamı 8 | 0,65 | 4 |
| Kale Sv.5 + kamp toplamı 15 | 1,00 | 5 |

Hesap istemcide yapılır. Sunucu bütün yapıların `zoneId`, `level`, `code`, `ownerId` değerini zaten gönderiyor; sunucuya yeni alan eklenmez. Aynı yapılar her oyuncuda aynı sonucu verir.

### 4.2 `yerlesim()` çıktısı

Bugünkü `{ ad, gx, gy, f, ownerId, sus }` kalır, sonuna `k` (kademe 1..5) eklenir. Girdi yapısı `id`, `level` ve `zoneId` de taşır.

### 4.3 Parça adları

Bütün zemin parçaları `y_` ile başlar; `kus_paket.py` ve `flora.js` bu ön eke bakıyor.

| Ad | Ne |
|---|---|
| `y_y1a` … `y_y5c` | Yol: 5 kademe × 3 çeşit |
| `kamp_yer_1` … `kamp_yer_5` | Kamp ve karakol zemini (kuşbakışı); komutan gözünde `yer_kamp_1..5` |
| `tower_blue_1_yer` … `5_yer` | Kale zemini (adlar aynı, resimler yenilenir) |
| `p_sarmasik`, `p_asma`, `p_fidan`, `p_gul` | Kademe 3 ve üstünün çevre süsleri |

Resmi bulunmayan yol parçası `y_a/y_b/y_c`'ye, `kamp_yer_3..5` ise `kamp_yer_2`'ye düşer. Böylece ajanlar birbirini beklemez.

## 5. Ortak kurallar

**Okuma.** Önce bu dosya, sonra `AGENTS_CONTRACT.md` ve `client/js/fp/SOZLESME.md`. Dosya sahipliği yalnız §5.1'den okunur; eski belgelerdeki tablolar geçersizdir.

**İki bakış, tek model.** Kuşbakışı ve komutan gözü aynı Blender modelinden çıkar. Birini değiştiren ötekini de üretir.

**Blender.** `C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`, her çağrı `-b --factory-startup`. Ekran kartı ortaktır (RTX 5070 Ti, 16 GB):

- Çizimden önce `art/_tmp/gorsel/gpu.lock` dosyasını ajan numaranla oluştur, bitince sil. Kilit başkasınınsa modelleme ya da kod işi yap.
- `kus_paket.py … oyun` adımı da aynı kilitle koşar: iki ajan `manifest.json`'a aynı anda yazmasın.
- Önce tek parça, `--quality=draft` (32 örnek). Doğruysa hepsi `--quality=high`. Son çizim yalnız beğenilen parçada `--quality=final`.
- Işık yönü ve gölge değişmez: `SUN = (-0.35, 0.78, 1.0)` (`art/build_assets.py:58`). Başka yönden ışık alan parça haritaya yapıştırılmış durur.

**Doku.** İnternetten model ya da doku indirilmez; hepsi Blender'da prosedürel üretilir.

**Renk.** Zeminin genel hedefi hâlâ sakin tondur. Kullanıcının "daha yeşil" isteği yalnız gelişen bölgede uygulanır. Neon, parlama ve düz halka yok. Askerler zeminden rahat seçilir. Yaprak rengi 70°–130° arasında kalır: maviye kayan yaprağı takım boyası kırmızıya çevirir.

**Hız.** Bağımsız işleri aynı anda çalıştır (`npm run check` ile `npm test` gibi), uzun işi parçalara böl. Ölçüm betiği yaklaşık bir dakikada bitsin; güvenilir sonuç daha uzununu istiyorsa uzat. Hiçbir testi atlama. Hız ölçülürken başka ağır iş çalışmaz.

**Testler.** Yalnız `npm test` ya da `node --test server/test/*.test.js`. Yol vermeden `node --test` yok, `art/_tmp/` içindeki testler çalıştırılmaz.

**Gerçek maç.** `node art/_tmp/fpdev/match.mjs <port> <çıktı.png> --map=8 --skip=200`. Port `45<ajan no>` (4501 … 4507). Kullanıcının 3000 portundaki sunucusuna dokunma. Ekran görüntüsü yalnız ilgili bölgeden, küçük alınır.

**Güvenlik.** git'e yalnız orkestratör dokunur. Kendi açmadığın süreci kapatma, kendi oluşturmadığın dosyayı sormadan silme. `art/trailer/**`, `data/**`, `marketing/**` kullanıcınındır. Başkasının dosyasında gereken değişikliği `hooks` olarak yaz: dosya, tam kod, neden.

**Dürüst rapor.** Çalıştırmadığın şeyi çalıştı diye yazma. Küçük hatayı sormadan düzelt, tek cümleyle bildir.

**Bütçe** (1080p, en yüksek kademe, 8'li harita):

| Kalem | Sınır |
|---|---|
| Kare süresi p99 | en çok 17,5 ms |
| Toplam ekran kartı süresi | en çok 12 ms; bu işin payı en çok +1,2 ms |
| Ana iş parçacığı | en çok 5 ms; çevre listesi karede en çok 1 ms (bugünkü dilim) |
| Üçgen | kale 40 bin (bugün `tower_5` 25.983), öteki yapılar 18 bin (bugün `outpost_5` 12.130); uzak ağ 4 bin ve 2 bin |
| Yeni dosya | toplam en çok 45 MB |
| Doku belleği | en çok +70 MB |
| Kuşbakışı çizim çağrısı | artmaz: yeni parçalar `cevre` atlasında |
| Zayıf kademe (`eco`, `min`) | bugünkünden yavaş olamaz |

### 5.1 Dosya sahipliği

`+` yeni dosyadır. Listede olmayan dosya donuktur. Testçiler, geliştirme bitince kendilerine verilen ajanların dosyalarını düzeltebilir.

```sahiplik
1  +client/js/imar.js client/js/cevre.js client/js/scene/yerlesim.js client/js/fp/yerlesim.js +server/test/cevre_yol.test.js +server/test/imar.test.js
2  +art/gorsel/sarmasik.py art/gorsel/kale.py art/gorsel/kamp.py art/gorsel/orgu.py art/gorsel/malzeme.py art/gorsel/fp_yapi.py client/assets/sprites/tower_blue_[1-5].webp client/assets/sprites/kamp_*_blue_* client/assets/fp/struct_tower_* client/assets/fp/struct_camp_* client/assets/fp/struct_outpost_* client/assets/fp/struct_scout_* client/assets/fp/struct_lumber_*
3  +art/gorsel/yer.py art/gorsel/cevre.py art/gorsel/kus.py art/gorsel/kus_paket.py art/gorsel/fp_yama.py client/js/fp/yamalar.js client/assets/sprites/cevre* client/assets/sprites/kamp_yer_* client/assets/sprites/tower_blue_*_yer* client/assets/fp/yama* client/assets/fp/struct_p_* client/assets/fp/struct_esya*
4  +client/js/scene/canli.js +client/js/fp/canli.js client/js/zemin.js client/js/scene.js client/js/scene/structures.js client/js/scene/base.js client/js/fp/ground.js client/js/fp/ground_data.js client/js/fp/flora.js client/js/fp/flora_data.js client/js/fp/structures.js client/js/fp/structures_data.js
5  client/js/su.js client/js/deniz.js client/js/derinlik.js client/js/fp/water.js client/js/scene/borders.js client/js/lobbyUi.js client/lobby.css client/js/main.js server/map_pool.js server/lobby.js server/test/harita_havuzu.test.js server/test/lobby.test.js
6  düzeltme: 1, 2 ve 3'ün dosyaları
7  düzeltme: 4 ve 5'in dosyaları
```

`client/assets/manifest.json` dosyasını yalnız `kus_paket.py` yazar (Ajan 2 ve 3, kilitle). Kalan ortak dosyalar (`fp/index.js`, `AGENTS_CONTRACT.md`, `SOZLESME.md`) orkestratöründür.

---

## 6. Görev metinleri

### 6.0 Ek teknik kurallar (29 Aralık, görev metinlerinden önce gelir)

**Hepsi.** Uzun çıktı `art/_tmp/canli/log/` içine yazılır; yalnız çıkış kodu ve son satırlar okunur. Hook'lar `art/_tmp/canli/hooks/ajan<no>.md` dosyasına. Durum: `art/_tmp/canli/DURUM.json`. Rapor en çok 25 satır.

**Ajan 1 (bitti).** Dökümandan iki sapma var, ikisi de yolları daha kalıcı yapıyor:
- Rota yalnız araziye ve iki uca bakar, eski yapılara bakmaz. Yoksa eski bir yapı yıkılınca başkalarının yolu kayardı.
- Bölge içinde sahip şartı yok; sahip yalnız bölgeler arası yolda aranır. Yarım kalan devir yol silmez.

**Ajan 2 ve 3.**
- `gpu.lock` içine PID yazılır. PID yaşamıyorsa kilit ölüdür, alınır. Beklemek tek bloklayan komuttur.
- Çıktısı tam ve boş olmayan parça yeniden çizilmez. Ajan 2, Sv.1 binaları çizmez.
- Ajan 2 önce `sarmasik.py`'yi yazar. Ajan 3 önce yol ve zemini, en son dört süsü çizer.
- Son paketlemeyi orkestratör yapar: kale zemini Ajan 3'ün çıktısından gelir.
- Bellek: `yama_n` gerekirse 1024 × 2048 olur.

**Ajan 4.** Çim rengi `smoothstep`, doygunluk alt sınırı ve mevsim çarpanıyla değişir (kış 0, sonbahar kısık). Yıkılan bölgenin lekesi yumuşakça söner. `_kar` dokuları kış dışında ekran kartında tutulmaz.

**Ajan 5.** Kıyıya uzaklık iki geçişli dönüşümle (Chamfer ya da EDT) hesaplanır. `tazele()` yarım haritayı havuza almaz.

**Ajan 7.** Hız ölçerken Ajan 6, Blender ve başka tarayıcı çalışmaz.

### Ajan 1 · Yol ağı ve imar

```text
SEN AJAN 1: YOL AĞI VE İMAR. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md §1–§5'i oku ve harfiyen uy. Tek başına başlarsın; öteki ajanlar senin arayüzünü bekliyor.

SORUN: yollar her değişiklikte baştan kuruluyor, yeni bina eski yolu siliyor. Çevre, bina seviyesini bilmiyor.

YAP
1. client/js/imar.js: §4.1'deki üç işlev. Saf işlev, Phaser ve three.js bilmez, Node'da çağrılır.
2. client/js/cevre.js, yol ağı:
   - Her yapı, aynı bölgede (zoneId) ve aynı sahipte, kendinden küçük id'li en yakın yapıya bağlanır. Bölge içinde uzaklık sınırı yok.
   - Bölgenin en eski yapısı, aynı sahibin başka bölgedeki en yakın eski yapısına bağlanır; burada 11 hücre sınırı kalır.
   - Örnek: art/_tmp/canli/olcum/cevre_ornek.mjs (bölge içinde de 11 sınırı var, onu kaldır).
   - Engel varsa yol çevresinden dolanır (hücre ızgarasında A*; dağ ve su engel). Rota yalnız araziye ve iki uçtan eski yapılara bakar; sonradan gelen bina rotayı değiştirmez. Rotayı "bellek" haritasında sakla.
   - Yeni bina yolun üstüne kurulursa yalnız altında kalan parçalar kalkar; yol binanın iki yanında sürer.
   - Bina yıkılınca ona bağlı olanlar kalan en yakın eski yapıya bağlanır. Başka hiçbir yol kıpırdamaz.
   - Kavis tohumu yalnız iki ucun id'sinden gelir.
3. Yol parçası y_y<kademe><a|b|c> adını alır; kademe yolKademe(a, b). Seviye artınca parçanın yeri değişmez, yalnız adı değişir. Kale kapısındaki iki taş (y_tas, y_tas2) da kalenin kademesine uyar.
4. Bölge kademesi 3 ve üstünde halkaya ek bitki: 3'te 2, 4'te 4, 5'te 6 parça (p_cali, p_cicek, y_ot ile §4.3'teki yeni süsler). Kapının önü ve yolun üstü açık kalır. p_fidan yapı başına en çok bir tane, yapının arkasında (−gy).
5. scene/yerlesim.js: yapı kopyasına id, level, zoneId ekle; erken çıkış level değişimini de görsün. fp/yerlesim.js: yer_kamp_1..5 seviyeden seçilsin. İki dosyada da §4.3'teki geri düşme kuralı olsun.
6. Hesap parça parça kalır (yield); 300 yapıda karede 1 ms'yi geçmez.

TEST (server/test/, await import ile)
- cevre_yol.test.js: 300 rastgele yerleşimde yeni bina eski yolu bozmaz; bölge devri iç yolları bozmaz; yıkım yalnız kendi bağlarını etkiler; seviye artışı parça yerini değiştirmez; gölün iki yanındaki binalar dolanan yolla bağlanır; aynı girdi iki kez aynı çıktıyı verir.
- imar.test.js: §4.1 tablosundaki dört örnek ve sınır değerleri.
- node --no-warnings art/_tmp/canli/olcum/yol_olc.mjs → iki oran da %0.

ÖLÇÜT: m8 ve m8b haritalarında gerçek maçta bir bölgeye art arda 6 bina kurulur; her adımda hiçbir eski yol kaybolmaz.
BİTİŞ RAPORU: arayüzün son hâli, ölçüm sonuçları, hooks, files.
```

### Ajan 2 · Sarmaşık ve köklü bina

```text
SEN AJAN 2: SARMAŞIK VE KÖKLÜ BİNA. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md §1–§5'i oku ve harfiyen uy. Uzmanlığın Blender 5.3 Python (bpy, Cycles, OptiX).

SORUN: binalar seviye atlayınca büyüyor ama yaşamış, köklü bir yer gibi durmuyor. Sarmaşık üreten işlev yok.

YAP
1. art/gorsel/sarmasik.py:
   - sarmasik(Y, tohumlar, kaplama, yas): duvar dibinden başlar, gövde modelin yüzeyine yapışarak tırmanır (mathutils.bvhtree ile en yakın yüzey), dallanır, pencere ve kapıdan kaçar. Yaşlı gövde aşağıda kalın, uçta ince. Yaprak gerçek geometri: üç tonda, hafif dönük, uçta küçük ve açık.
   - kok(Y, x, y, yon): temel taşını kavrayan, toprağa giren kalın kök.
   - asma(Y, …): çardak ya da kapı üstünde salkım; gul(Y, …): duvar dibi gülü.
   - Hazır parçalar: orgu.py ot, ot_ser, kaya, moloz; cevre.py yaprakli, cicek; malzeme.py _yosun.
2. Seviyeye göre kaplama (cephe payı):
   Sv.1 yok · Sv.2 %3, dip otu ve filiz · Sv.3 %10, köşede ince dallar · Sv.4 %20, kalın gövde ve kök · Sv.5 %32, saran köklü sarmaşık, çiçekli uçlar.
   Kale (kale.py tower_1..5) ve 7 kamp (kamp.py: knight, archer, mine, cook, scout, lumber, outpost).
3. Taş dokusu yaşla güzelleşir: Sv.4–5'te derz arası yosun, basamakta aşınma, alt sıralarda koyu nem izi. Bina bakımlı görünür, terk edilmiş değil: çatı, pencere, kapı, mazgal ve bayrak açık kalır.
4. Üretim, iki bakış aynı modelden:
   blender -b --factory-startup -P art/gorsel/kus.py -- adlar=tower_5,kamp_outpost_5 cikti=<klasör> --quality=draft
   python art/gorsel/kus_paket.py <klasör> oyun          (kilitle)
   blender -b --factory-startup -P art/gorsel/fp_yapi.py -- adlar=tower_5
   blender -b --factory-startup -P art/gorsel/fp_yapi.py -- say=tower_5       (yalnız üçgen sayar)
   Komutan gözünde yaprak kümeleri sade ağ olur, ayrıntı normal dokuya pişer; uzak ağda sarmaşık yalnız renktir.
5. Kuleler (def_*) ve surlar bu turda değişmez; savaşta görevleri siluetten okunmalı.
6. kus.py kaleyi çizerken zeminini (tower_blue_N_yer) de yazar. Zeminin son hâli Ajan 3'ündür: kaleleri paketleyince ona haber ver.

SIRA: önce yalnız outpost_5 ve tower_5'i draft çiz, bak, düzelt. Kabul ettiğin görünümü öteki seviyelere yay. Sprites klasörüne eski build_assets.py towers/camps hedefleriyle yazma: aynı adların üstüne biner.

DENETİM: python art/check_renders.py (siyah, boş, ters yüzey yok). Havada duran yaprak, duvara giren dal, pencere kapatan küme yok. Kırmızı takımda yaprak yeşil kalır. Sonbaharda sararma base.js'te hazır, yalnız doğru çalıştığını gör.

ÖLÇÜT: beş seviye yan yana konunca hangisinin daha gelişmiş olduğu bir bakışta anlaşılır; üçgen bütçesi §5; yakınlaştırılmamış kuşbakışında da sarmaşık yeşil leke olarak seçilir.
BİTİŞ RAPORU: outpost ve tower için 5 seviyelik yan yana iki görsel (kuşbakışı, komutan gözü), üçgen ve dosya boyu tablosu, hooks, files.
```

### Ajan 3 · Yol, döşeme ve zemin dokusu

```text
SEN AJAN 3: YOL, DÖŞEME VE ZEMİN DOKUSU. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md §1–§5'i oku ve harfiyen uy. Uzmanlığın Blender zemin sahneleri ve doku atlası.

SORUN: yol tek kademe toprak, kampların 5 seviyesine karşılık 2 zemin resmi var. Kale zemini seviyeyle neredeyse aynı kalıyor.

YAP
1. Yol, cevre.py içinde 5 kademe × 3 çeşit (y_y1a … y_y5c), var olan _yama, toprak, doseme, kaya, ot işlevleriyle:
   1 ezilmiş toprak, tekerlek izi · 2 çakıl ve küçük taş · 3 seyrek yassı taş, arası toprak · 4 sık kesme taş, arası otlu · 5 tam kaldırım, aşınmış taş, kenarında yosun ve küçük çiçek.
   Parçalar 0,72 m arayla üst üste biner ve kuşbakışında döndürülemez. Bu yüzden düz bordür çizme: kenar her yönde ot ve çakılla dağılsın, ek yeri belli olmasın.
2. Bina zemini, yeni art/gorsel/yer.py: kamp_yer_1..5 ve tower 1..5. Kademe arttıkça toprak küçülür, taş döşeme büyür ve düzelir, kenarı çiçek ve ot sarar. Oduncu da seviyeyle gelişir (talaş ve kütük dilimi döşeme). Kapı yönünde yol ağzı bırak.
3. Yeni süsler: p_sarmasik (yıkık taş üstünde), p_asma (küçük çardak), p_fidan (en çok 1,6 m meyve ağacı), p_gul. Bunları Ajan 2'nin sarmasik.py'siyle kur; o bitene dek yaprakli() ile taslak yap.
4. Atlaslar:
   - Kuşbakışı cevre.webp ve cevre_kar.webp 1024² → 2048². DİKKAT: kus_paket.py atlası yalnız klasördeki parçalardan baştan kurar; bütün p_, y_ ve k_ parçalarını aynı klasörde çiz, yoksa eskiler kaybolur.
   - Komutan gözü yama.webp 2048² dolu, fp_yama.py yeni parçada "yama atlası doldu" der. 2048 × 4096'ya büyüt: yama.json'da boyX ve boyY; yamalar.js'te u ve v ayrı bölünür. EN_COK 1024 → 2048, sıralama yakından uzağa olsun ki dolunca uzaktaki eksilsin.
5. Derinlik ve gölge: taşın kalınlığı normal dokuda görünür, taş aralarında ortam gölgesi olur. Yağmurda koyulaşma ve birikinti yamalar.js'te var; taş yolda birikinti derzde toplanır.
6. Her yeni resmin kar eşi olur (_kar, kus_paket.py üretir).
7. Kale zeminini en son sen paketle: Ajan 2 kaleleri paketlerken eski zemini üstüne yazar.

KOMUTLAR
   blender -b --factory-startup -P art/gorsel/kus.py -- adlar=y_y1a,y_y3a,y_y5a cikti=<klasör> --quality=draft
   python art/gorsel/kus_paket.py <klasör> oyun          (kilitle)
   blender -b --factory-startup -P art/gorsel/fp_yama.py -- cikti=<klasör>
   blender -b --factory-startup -P art/gorsel/fp_yapi.py -- adlar=esya

ÖLÇÜT: aynı yol 5 kademede yan yana konunca sıra karışmaz; 10 parçalık düz ve kavisli yolda ek yeri görünmez; iki bakışta aynı yol aynı renkte; atlastan hiçbir eski parça eksilmez (önce 38 kare, sonra 38 + yeniler).
BİTİŞ RAPORU: 5 kademe yol ve 5 kademe kamp zemini tablosu, atlas doluluğu, dosya boyları, hooks, files.
```

### Ajan 4 · Canlı bölge: çim, ışık, gölge, hareket

```text
SEN AJAN 4: CANLI BÖLGE. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md §1–§5'i oku ve harfiyen uy. Uzmanlığın gerçek zamanlı gölgelendirici: Phaser WebGL ve three.js r188.

SORUN: gelişen bölge ile boş bölgenin çimi aynı. Yapı çevresi seviye arttıkça güzelleşeceğine hep çiğnenmiş toprak.

YAP
1. Kuşbakışı çim, zemin.js: küçük bir imar dokusu (en çok 256², tek kanal) kur. Her yapı 5 + seviye metre yarıçapında yumuşak leke basar, değeri bölgenin puanıdır; bölge sınırında yumuşakça söner. Gölgelendirici yalnız ot pikselini (yeşili kırmızı ve maviden büyük) değiştirir: ton 95°–110°'ye yaklaşır, doygunluk en çok +%18, parlaklık en çok +%6. Taş, su ve kar etkilenmez.
   Doku birimleri 0–9 dolu; 10'u kullan. MAX_TEXTURE_IMAGE_UNITS 11'den azsa bu etki kapanır, su kapanmaz.
2. Komutan gözü çimi, flora.js ve ground.js: aynı puanla çim boyu en çok +%25, renk aynı tona, kademe 3'ten sonra çiçek. syncWear'daki çiğnenmiş toprak kademeyle daralır (kademe 5'te yarıçapın %45'i). İmzaya level ekle.
   Hata düzelt: ground.js:553 ve flora.js:341'de 2×2 kayması 11–17 kodlarının hepsine uygulansın.
3. Seçim: scene/structures.js kamp zeminini kamp_yer_<seviye> yapar; scene.js yeni resimleri yükler; resim yoksa §4.3'teki geri düşme.
4. Seviye atlama anı: yeni zemin ve yollar 1,5 sn'de merkezden dışarı açılır, çim 4 sn'de yeşerir. Parıltı ve halka yok; hafif toz ve birkaç yaprak yeter.
5. Canlılık, scene/canli.js ve fp/canli.js. Üçü de havuzdan, tek çizim çağrısıyla:
   kademe 3+ baca dumanı (yeri manifest.bina → baca ve kfp meta → baca'da hazır) · kademe 4+ ilkbahar ve yazın kelebek · kademe 5 güvercin sürüsü, birlik yaklaşınca havalanır.
   Savaş, yağmur, kış ve gecede kuş ile kelebek yok. eco ve min kademesinde üçü de kapalı.
6. Işık ve gölge: komutan gözünde yol ve döşeme gölge alır; yeni süslerin gölgesi yakın gölge haritasına girer. Kuşbakışında gölge resmin içindedir, ikinci gölge çizme. Gece kademe 4+ yolların yanında yalnız var olan meşale ışığı kullanılır.

ÖLÇÜT: aynı kareden kademe 1 ve 5 yan yana konunca fark bir bakışta görülür, sınırı çizgi gibi durmaz; asker yeşilden rahat seçilir; §5 bütçesi. Ölçüm: node art/_tmp/fpdev/g1/olc.mjs, önce ve sonra.
BİTİŞ RAPORU: kademe 1–3–5 görseli (iki bakış), önce/sonra hız tablosu, hooks (fp/index.js'e canli modülü), files.
```

### Ajan 5 · Deniz, göl ve oda ekranı

```text
SEN AJAN 5: DENİZ, GÖL VE ODA EKRANI. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md §1–§5'i, özellikle §2.3 ve §2.4'ü oku. Kuşbakışı harita Phaser'dır; Three.js ton ayarı arama.

BÖLÜM A: DENİZ (su.js, derinlik.js)
1. Dalga ölçeği: uzak bakışta 61 m'lik katmanı 2,5–4 kat sıklaştır (başlangıç 22 m). Tekrar deseni belli olmasın: çapraz ikinci örnek ve 90–140 m'lik yavaş bir gürültüyle genliği değiştir. Yakın bakış (piksel 0,05 m'den küçük) bugünkü gibi kalır.
2. Pırıltı ve köpük: uzak bakışta güneş pırıltısını ve dalga başı köpüğünü (par, bas) en az yarıya indir.
3. Derin su: derinlik.js zaten açık deniz maskesi veriyor. su.js'te ondan kıyıya uzaklık (m) çıkar, dokunun b kanalına yaz; bu kanal kuşbakışında boş. Komutan gözü b ve a kanalını akış için kullanır: ortak derinlik() çıktısını bozma. Kıyıdan 4 m'den 30 m'ye uDerin koyu lacivert arduvaza iner, dalga kontrastı azalır.
4. Kıyı sönümlemesi: dalga eğimi kıyıda sıfıra, 6 m açıkta tam değerine gelir. Sabit camgöbeği şerit yerine yumuşak sığ su geçişi; kıyıya yürüyen ince köpük çizgisi kalır.
5. Göller: renk denizin tonuna yaklaşır, gök yansıması ve hafif pırıltı eklenir, dalga küçük kalır. Donmuş göl ve nehir akışı bozulmaz.
6. Kenar karartması yalnız suda ve yalnız uzak bakışta; haritanın üstüne perde çekme.
7. Lobide bölgeler arası kesik çizgi (borders.js) biraz incelir ve açılır; maç içindeki sahiplik sınırı aynı kalır.
HEDEF, su_olc.py ile (aynı 1899×940 lobi görüntüsü): deniz parlaklığı karanın en çok %80'i · deniz doygunluğu en çok 0,48 · deniz kontrastı en çok 0,045 · göl kontrastı 0,03 ile denizinki arasında · baskın dalga en çok 20 px.

BÖLÜM B: ODA EKRANI
1. server/map_pool.js: tazele(). Eksik sayılan haritalara, oda kurulurken ve en çok 30 saniyede bir yeniden bakar; tamamlanan harita sunucu kapanmadan havuza girer. Hazır haritaya yeniden bakılmaz.
2. Yeni giren harita, o boydaki torbalarda ilk sıraya geçer: yeni çizilen harita ilk kurulan odada görünür.
3. Oda haritası = maç haritası. Oda açıkken harita kendiliğinden değişmez; yalnız boy değişince ya da maç bitince yeniden seçilir.
4. lobbyUi.js: önizlemenin altında harita adı ve biçimi görünür (STIL_ADI hazır). Resim gelene dek yumuşak geçiş; inmezse eski haritayı gösterme, "Harita yükleniyor" yaz. Zemin rengi oyundaki denizle aynı olsun; bugünkü koyu yeşil çerçeve kalkar.
5. main.js: odaya girince parşömenin arkasındaki kıta da odanın haritası olur (ensureContinentMap), çıkınca m8'e döner. Boy hızlı değiştirilirse 400 ms bekle; eski istek yenisini ezmesin.

TEST: harita_havuzu.test.js: sonradan tamamlanan harita havuza girer ve ilk çıkar, yarım harita girmez. lobby.test.js: odanın gösterdiği harita ile başlayan maçın haritası 50 odada aynıdır.
ÖLÇÜT: 2, 3, 6 ve 8 kişilik odada önizleme, arka plan ve maç aynı harita. Deniz beş mevsimde, gecede, yağmurda ve fırtınada denendi; komutan gözündeki su değişmedi.
BİTİŞ RAPORU: lobi görüntüsü önce/sonra, su_olc.py iki sonucu, hooks, files.
```

### Ajan 6 · Tester: görüntü ve oyun akışı

```text
SEN AJAN 6: TESTER, GÖRÜNTÜ VE OYUN AKIŞI. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md'nin tamamını oku. Ajan 1–5 bitti; onların raporuna güvenme, her ölçütü kendin dene. Ajan 1, 2 ve 3'ün dosyalarını düzeltebilirsin; 4 ve 5'inkini Ajan 7'ye bildir.

GERÇEK MAÇ (match.mjs, port 4506; sunucu tarafı m.srv ile kurulur)
1. Yol: bir bölgeye tek tek 8 yapı kur. Her adımda yol parçalarını listeden karşılaştır, eskisi kaybolmuş mu bak. Sonra birini yık, birini yükselt, bölgeyi düşmana ver.
2. Kademe: karakolu Sv.1'den 5'e, kampları 1'den 5'e çıkar. Her kademede kuşbakışı ve komutan gözünden aynı yeri çek.
3. Koşullar: beş mevsim, gece, yağmur; mavi ve kırmızı takım; m2, m3, m6, m8 ve m8b.
4. Aranacak hatalar: havada yaprak, yarım yol, binayı delen süs, kapı önünü kapatan bitki, yol üstünde ağaç, iki bakışta farklı yol, kar altında yeşil kalan çim, takım rengine boyanan yaprak, askeri gizleyen fidan.
5. Oda: 4 boyda oda kur; önizleme, arka plan ve başlayan maç aynı harita mı.
Konsol hatasını ve DOM'u metinle denetle; görüntüyü yalnız gözle bakılacak yerde, küçük al.

YÖNTEM: her hata için en küçük tekrar yolu, neden, düzeltme, yeniden deneme. Aynı hata iki kez dönerse nedenini yeniden ara, belirtiyi kapatma.
BİTİŞ RAPORU: madde madde GEÇTİ ya da KALDI, düzeltilenler, kalanlar, denenemeyenler. Görsel pano: art/_tmp/canli/pano.html (önce, sonra, kademe 1–5).
```

### Ajan 7 · Tester: hız ve dayanıklılık

```text
SEN AJAN 7: TESTER, HIZ VE DAYANIKLILIK. Kule İttifakı (C:/Users/pc/OneDrive/Desktop/firstgame), dal render.
Önce docs/CANLI_BOLGE_7_AJAN.md'nin tamamını oku. Ajan 1–5 bitti. Ajan 4 ve 5'in dosyalarını düzeltebilirsin; 1, 2 ve 3'ünkini Ajan 6'ya bildir.

1. Aynı anda iki ayrı komut: npm run check · npm test. Kalan varsa düzelt, yeniden çalıştır.
2. Ajan 1'in ölçümü: yol_olc.mjs iki oranı da %0.
3. Hız, önce (1dece1f) ve sonra, aynı makinede ve başka ağır iş yokken: node art/_tmp/fpdev/g1/olc.mjs. 8'li harita, 300 yapı, her bölge kademe 5 (betik bunu kurmaz; kopyasına m.srv ile ekle). Önceki istemci art/_tmp/canli/once/ klasöründe. p95, p99, ekran kartı süresi, çizim çağrısı, doku belleği.
4. Zayıf bilgisayar: node art/_tmp/fpdev/olcum8/zoom.mjs 4507 <yavaşlatma> ve gir.mjs; ölçümden önce olcum8/kilit. eco ve min bugünkünden yavaş olamaz.
5. Takılma: 20 yapı arka arkaya kurulur, 10'u aynı anda yükselir, bir oyuncu elenir. 50 ms'yi geçen kare olmaz.
6. Dayanıklılık: 30 kez göze girip çık (bellek artışı durur), ekran kartı bağlamı kaybı (WEBGL_lose_context), yeniden bağlanma, sekmeyi arkaya alma, maç bitip yeni harita gelmesi.
7. Dosya: yeni dosyaların toplamı, git'e girmemesi gereken var mı, python art/check_renders.py.
Ajan 6 ile aynı anda hız ölçme: ölçüm sırasında ondan beklemesini iste ya da sıranı bekle.

BİTİŞ RAPORU: §5 bütçesinin her satırı için ölçülen değer ve GEÇTİ/KALDI; düzeltilenler; kalan riskler.
```

---

## 7. Başlatma metni

```text
docs/CANLI_BOLGE_7_AJAN.md'yi oku. Sen orkestratörsün; alt ajan kullanmana izin veriyorum. Dal render.

1. Çalışma kopyası temiz mi, disk ve kalan kullanım hakkı yeterli mi bak; tek satırla söyle.
2. Hız karşılaştırması için bugünkü istemciyi art/_tmp/canli/once/ klasörüne kopyala. Ajan 1'i tek başına çalıştır. Testleri geçmeden Adım 1'e geçme.
3. Ajan 2, 3, 4 ve 5'i aynı anda çalıştır. Blender çizimi aynı anda tek ajanda. Kale zeminini en son Ajan 3 paketler.
4. Hook'ları tek tek uygula, her birinden sonra npm run check.
5. Ajan 6 ve 7'yi çalıştır; kalan hata varsa en çok iki tur düzelt.
6. Önce/sonra görsellerini ve hız tablosunu göster. Konu konu commit at (git add -A yok). Her fazdan sonra render dalına zorlamadan push et.
```

## 8. Başlamadan önce

- **Kullanım hakkı.** 29 Aralık'ta haftalık hakkın %15'i, 5 saatlik hakkın %62'si doluydu. Önceki 12 ajanlık dalga haftalık hakkın yaklaşık %22'sini kullanmıştı; aynı oranla 7 ajan yaklaşık %13 eder. Bu kaba bir tahmindir, Blender ağırlıklı iş daha çok tutabilir.
- **Disk.** C: sürücüsünde 109 GB boş yer var, yeterli.
- **Push.** Her faz testlerden geçince commit'lenir ve `render` dalına zorlamadan gönderilir (kullanıcı kararı, 29 Aralık).
- **Bu turda olmayanlar.** Savunma kuleleri ve surlara sarmaşık, `m8c`, `m8d`, `m6b` haritalarının çizimi. Haritaların son kalite çizimini kullanıcı kendi başlatır (`docs/RASTGELE_HARITA_PLANI.md`).
