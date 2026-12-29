# Her sunucuda farklı harita

Tarih: 29 Aralık 2026 · Durum: Aşama 0 ve 1 uygulandı (m8b taslak kalitede oynanıyor, tam kalite çizim bekliyor).

## 1. Sonuç

**Blender ile önceden çizilmiş bir harita havuzu var; her maç havuzdaki tekrarsız torbadan bir harita çeker.**

Üretici (`server/worldgen.js`) seed ile çalışır: farklı sayı verince kıyı, bölge, göl, nehir ve dağ yerleri değişir. Yalnız seed'i rastgele yapmak yetmez: sunucu yeni dağlara göre oynatır, oyuncu ekranda eski resmi görür. Resim, engel ızgarası ve komutan gözü arazisi aynı seed'den birlikte üretilmeli.

![Altı kişilik haritanın stilleri](harita_plani/stiller_6_kisilik.webp)

Sol üstteki bugünkü harita. Öteki beşi bu plan için çizilen taslaklar (yarı çözünürlük, 24 örnek); renklerinin açık durması taslak kalitesinden, son kalitede renk bugünküyle aynı çıkıyor.

## 2. Hangi yöntem

| Yöntem | Görüntü | Harita sayısı | Oyuncu bekler mi | Karar |
|---|---|---|---|---|
| **Blender havuzu** | Bugünküyle aynı hat | Çizdiğimiz kadar | Hayır | **Seçildi** |
| Sunucu kurulurken Blender | Aynı | Sınırsız | 8 kişilikte yaklaşık 1 saat | Olmaz |
| Tarayıcıda canlı çizim (three.js) | Çim, ışık ve gölge baştan yazılır, bugünkünden zayıf başlar | Sınırsız | Birkaç saniye | Havuz yetmezse sonra |
| Unity / Unreal / Godot | Oyunun tamamı baştan yazılır | – | – | Gerek yok |

Oyun tarayıcıda çalıştığı ve bütün modeller Blender hattından çıktığı için program değiştirmenin kazancı yok.

## 3. Verilen kararlar

| Karar | Uygulama |
|---|---|
| Harita her maçta değişir | Tekrarsız torba (`server/map_pool.js` → `Torba`): havuzdaki her harita birer kez çıkmadan hiçbiri yinelenmez, yeni torba son oynananla başlamaz. Torba odayı kuranındır; sahiplik el değiştirse de sürer |
| Lobi haritayı bilir | `summary()` içinde `mapId` ve `stil`; salondaki resim o haritanınki |
| Harita sabitlenebilir | `MAP_ID=m8b` bütün sunucuyu, adresteki `?map=m8b` yalnız o kişinin kurduğu odayı sabitler. Havuzda olmayan ya da boyu tutmayan kimlik yok sayılır |
| Ağır dosyalar git dışında | `MAP_ASSETS_DIR` klasörü; boşsa `<proje>/map_assets` (`.gitignore` içinde) |
| Hafif veri git'te | `server/map_pool.json` ve `server/terrain_obstacles_<id>_<seed>.json` (harita başına yaklaşık 20 KB). `npm test` görseller olmadan da koşar |
| Eksik harita oyunu bozmaz | Sunucu açılışta her çeşidin bütün dosyalarına bakar; biri eksik, boş ya da başka seed'e aitse o çeşit havuza girmez, günlüğe nedeni yazılır |

`MAP_ASSETS_DIR` düzeni, Blender'ın `--trial` klasörüyle aynıdır; bu yüzden çizim hattı değişmedi ve taslak çizim sunucunun tam çözünürlüklü engel ızgarasını ezemez:

```
MAP_ASSETS_DIR/
  assets/continent_<id>/     kuşbakışı karoları + meta.json
  assets/fp/                 map_<id>*.kfp/.webp, set_<id>.json, bitki_<id>.json
  uretim/                    adım günlükleri ve --devam kaydı
```

Proje klasörü OneDrive içinde olduğu için `map_assets` da eşitlenir. İstenmezse `MAP_ASSETS_DIR` OneDrive dışında bir klasöre verilir; sunucuya ve üretim betiğine aynı değer verilmelidir.

## 4. Harita stilleri

Yalnız seed değişince haritalar uzaktan birbirine benziyor: en iyi 12 adayın kara alanları birbiriyle ortalama %81–86 örtüşüyor, çünkü hepsi aynı elips iskeletten çıkıyor. Bu yüzden üreticiye stil ekliyoruz.

| Stil | Ne değişir | 8 kişilikte adil aday (1200'de) | Not |
|---|---|---|---|
| klasik | Bugünkü ayarlar | 93 | Eski haritaları bayt bayt korur |
| sirtlar | Dağ olasılığı ×1,45, daha çok maden | 207 | Klasiğe en yakın duran stil |
| golluk | Çok göl ve nehir, az dağ | 42 | 2 kişilikte hiç aday geçmedi |
| korfez | Derin koylar, uzun burunlar | 1 | 8 kişilikte daha geniş seed taraması ister; 6 kişilikte 31 |

"Adil": kalelerin merkeze uzaklık oranı 1,25, alan oranı 1,6, en yakın rakip oranı 1,35 altında.

Resimde en çok ayrışanlar körfez ve göllük. Daha güçlü fark istenirse sonraki adım halka iskeletini de değiştirmek olur (hilal ya da boğazlı kıta); bölge komşulukları değişeceği için denge ayrıca denenmeli.

## 5. Yeni harita üretmek

```powershell
node scripts/pick_map_seed.js --players 8 --stil golluk --top 10
```

1. Çıkan seed'i `server/map_pool.json` dosyasına yaz. Kimlik kuralı: asıl kimlik + küçük harf (`m8e`). `m8_2` yazılmaz, istemci doku temizliğini `m8_` ön ekiyle yapar.
2. `node scripts/harita_uret.js m8e --resimsiz` ile engel ızgarasını çıkar ve denetle. Denetimden düşerse sıradaki seed'i dene.
3. `node scripts/harita_uret.js m8e --devam` ile tam kalitede çiz, sunucuyu yeniden başlat.

| Bayrak | Ne yapar |
|---|---|
| `--resimsiz` | Kuşbakışı resmi çizilmez: geometri, engel ızgarası, denetim, komutan gözü dosyaları |
| `--taslak` | Yarı çözünürlük (`-Quality draft`) |
| `--gecesiz` | Gece resimleri çizilmez; oyun gündüz resmini kendisi karartır |
| `--devam` | Aynı seed'le bitmiş ve dosyaları yerinde olan adımlar atlanır, yarım çizim kaldığı mevsimden sürer |

Her adımda çıkış kodu, günlükteki `Traceback` ve üretilmesi gereken dosyaların varlığı ile boyu ayrı ayrı denetlenir.

### Denetim: `scripts/harita_denetle.js`

Ölçülen arazi oyunun kendi yol ızgarasıdır (`server/navgrid.js`). Eşikler bugünkü dört haritanın en kötü değerinden gelir (`--eski` ile görülür); geçit genişliği eşiği ayrıca konuldu.

| Ölçü | Eşik | Neden |
|---|---|---|
| Rakibe yürüyüş oranı | en çok 1,40 | Rakibine ulaşamayan kale varsa oran hesaplanmaz, açık hata yazılır |
| Su hücreleri | hepsi yazın kapalı | Göl ve nehir de dağ gibi engeldir, köprü hariç |
| En dar zorunlu geçit | en az 3 hücre (30 birim) | Tek hücrelik geçitte ordu dizilimi ve karakol kilidi tıkanır |
| Kale çıkışı | en az 2 komşuya geniş geçit | Tek düşman karakolu oyuncuyu üssüne kilitlemesin |
| Kale bölgesine sığan 2×2 yapı | en az 10 | 2 kışla, 2 aşçı, 2 maden, 2 oduncu, 2 izci |
| Karakol bölgesine sığan 2×2 yapı | en az 3 | Karakol, aşçı ve bir bina |
| Düz alan maxAlan/minAlan (kale, karakol) | en çok 1,65 | Her oyuncunun üs yeri benzer olsun |
| Dağın içinden açılan geçit | 0 | Resimde dağ, oyunda yol görünmesin |

Bugünkü havuz (`node scripts/harita_denetle.js`):

| Harita | Stil | Seed | Dağ % | Su % | Yürüyüş oranı | En dar geçit | Kale çıkışı | Kale / karakol yapı yeri | Alan oranı kale / karakol | Sonuç |
|---|---|---|---|---|---|---|---|---|---|---|
| m8b | sirtlar | 1348 | 15,3 | 1,7 | 1,14 | 3 hücre | 3 | 128 / 20 | 1,32 / 1,23 | tamam |
| m8c | golluk | 2774 | 6,5 | 4,6 | 1,18 | 5 hücre | 3 | 134 / 29 | 1,26 / 1,48 | tamam |
| m8d | klasik | 1509 | 14,2 | 2,5 | 1,13 | 3 hücre | 3 | 132 / 40 | 1,23 / 1,43 | tamam |
| m6b | korfez | 985 | 6,9 | 4,0 | 1,13 | 3 hücre | 3 | 122 / 19 | 1,46 / 1,19 | tamam |

İlk seçilen üç seed (m8b 744, m8c 581, m8d 1348) güçlenen denetimden düştü; m8b ve m8c'de bir bölgeye yalnız tek hücrelik geçitten giriliyordu. Yerlerine denetimden geçen seed'ler seçildi.

**Bugünkü haritalarda bulunan:** 2 kişilik haritada (m2) 1 numaralı bölgeye yalnız tek hücrelik geçitten giriliyor. m2 yeniden çizilirken seed'i değiştirilmeli; şimdi dokunulmadı.

## 6. Harita değişiminde bellek

Oyunda denendi (`m8b` taslak, m8b → m8 → m8b, her maçta komutan gözü açılarak):

| | m8b, 1. giriş | m8 | m8b, 2. giriş |
|---|---|---|---|
| Komutan gözü açıkken geometri / doku | 243 / 140 | 229 / 130 | 239 / 138 |
| Çıkınca kalan ekran kartı nesnesi | ölçülmedi | 4 (açıkken 1651) | 4 (açıkken 1764) |
| Çıkınca eski haritanın kuşbakışı dokusu | 0 | 0 | 0 |

Kalan 4 nesne three.js'in kendi boş dokularıdır; bağlam kapatılınca onlar da gider. Yapılanlar:

- `fp/index.js`: her modül bırakılır (çok hata vermiş modül de atlanmaz), sonra sahnede kalan geometri, malzeme, doku ve örnek tamponları süpürülür, en son WebGL bağlamı kapatılır. `__fpCtx.kalan` süpürme anındaki sayıyı gösterir; içindeki dokular sahnenin kendi çizim hedefleridir.
- `fp/ground.js`: eski haritadan geç inen mevsim dokusu yeni haritanın zeminine takılamaz.
- `scene/world.js`, `su.js`, `scene/kiyi.js`, `bitki.js`, `main.js`: geç inen görüntüler silinir, eski kıyı ve derinlik yeni haritada kullanılmaz, eski paketler ve karo listeleri bırakılır.
- `main.js`: aynı boydaki haritaları ayırmak için karo listesinin seed'i de denetlenir.

## 7. Süre ve yer

RTX 5070 Ti'de kayıtlı süreler, 5 mevsim gündüz ve gece (10 resim):

| Harita | Bir çeşidin çizimi | Diskte yer |
|---|---|---|
| 8 kişilik | 64 dk | 370 MB |
| 6 kişilik | 45 dk | 275 MB |
| 3 kişilik | 28 dk | 183 MB |
| 2 kişilik | 20 dk | 128 MB |

Oyuncu bütün haritayı indirmez; yalnız baktığı karolar iner. Havuzun büyümesi açılışı yavaşlatmaz. Oyuncu artınca klasör bir CDN'e taşınabilir.

## 8. Onarılan: kıta çizimi

`add3ef8` commit'i, `art/gorsel/kurt.py` içindeki kaya ve kurt ini kitaplığının üstüne kurt hayvanını yazmıştı; onu çağıran beş betik (`doga`, `kamp`, `kus`, `fp_yapi`, `fp_yama`) kırıktı ve yeni kıta çizilemiyordu. Eski kod git geçmişinden (`c6b5b41`) olduğu gibi alınıp `art/gorsel/kaya_kitapligi.py` dosyasına ayrıldı. `kurt.py` artık yalnız hayvandır.

## 9. Aşamalar

| Aşama | İş | Durum |
|---|---|---|
| 0. Hattı onar | Kaya kitaplığı | Bitti |
| 1. Tek harita, uçtan uca | Havuz, torba, denetim, üretim betiği, `m8b` | Bitti; `m8b` taslak kalitede, son kalite çizim bekliyor |
| 2. 8 kişilik havuz | `m8c`, `m8d` son kalite | Seed'ler ve engel ızgaraları hazır, çizim bekliyor |
| 3. Öteki boylar | 6, 3 ve 2 kişilik için çeşitler | `m6b` hazır, çizim bekliyor |
| 4. Taze harita | Gece çalışan görev havuza yeni harita ekler | Başlanmadı |
