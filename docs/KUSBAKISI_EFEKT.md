# Yetenek gösterimi, 2. dalga: kuşbakışı efektleri ve kahraman animasyonları

Kullanıcının isteği: "kahramanın özelliklerini geliştirecek daha iyi animasyon; kuşbakışında uzaktan daha iyi gösterim; bu kadar belli olan yuvarlak mavi gibi animasyon yerine daha iyi animasyon; daha gerçekçi, havalı, Unreal gibi."
Bugün kuşbakışında (`client/js/scene/combat.js`) her yetenek düz vektör: tek renk elips çizgisi, düz üçgen kalkanlar, kırık çizgi şimşek, yuvarlak lekeler. Gidecek olan bu.

Kurallar, kimlikler ve alanlar: `docs/YETENEK_SOZLESMESI.md` (geçerli). Kod kuralları: `client/js/fp/SOZLESME.md` §1, §2, §5, §12 (karede bellek ayırma yok, oyun saati durmaz, yorum ve yazılar Türkçe). Yetenek sayıları, süreleri, sunucu ve olay biçimi DEĞİŞMEZ.

## 1. Çalışma
- Klasör `C:/Users/pc/OneDrive/Desktop/firstgame`, dal `map`. Yalnız kendi dosyalarına yaz (§2). Başka dosya gerekiyorsa `docs/CAKISMA_RAPORU.md` sonuna `[TALEP]` satırı ekle.
- Yasak: `git commit/stash/checkout/restore/reset/push`, dal değiştirme (commit ve push'u orkestratör yapar), `art/_tmp/gorsel/` içine yazma, `AJAN_PROMPTU.md`, `art/trailer/`, başkasının sürecini kapatma, port 3000. Yalnız kendi açtığın süreci kimliğiyle kapat. İnternetten dosya indirme yok.
- Klasörde başkaları da yazıyor: düzenlemeden önce dosyayı yeniden oku, var olan dosyayı baştan yazma.
- Tarayıcılı deneme aynı anda bir kişi: `mkdir logs/tarayici.kilit` (olmazsa 20 sn bekle, yeniden dene; 10 dakikadan eskiyse al), bitince `rmdir`. Bir deneme ~1 dakika. Betiklerin çoğu kilidi kendisi alır (`ortak.mjs → kilit`), o zaman elle alma. Blender aynı anda bir kişi: `logs/blender.kilit`, aynı kural (30 dakika).
- Hazır betikler (`art/_tmp/yetenek/t2/`, değiştirme; kopyala): `kus3.mjs` (kuşbakışı tek tek yetenek, `tel` ile telefon), `kus.mjs` (8 kişilik savaş, kare süresi), `gor.mjs gun|gece|kar duz 1920x1080 [yetenekler]` (göz modu). Geçici her şey `art/_tmp/yetenek/v2_<ad>/`, uzun çıktı `logs/v2_<ad>.log`.
- Blender 5.3: `"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P betik.py`.
- İşini kendi gözünle doğrula: ekran görüntüsünü aç, eleştir, düzelt, yeniden bak. "Oyundan daha iyi görünüyor mu" değil, "gerçek bir oyunun fragmanında durur mu" diye sor.
- Bitince en çok 12 satır rapor: ne değişti, ne denendi (gerçek sonuç), ne eksik, görüntülerin yolu. Denemediğini denedim diye yazma.

## 2. Dosya sahipleri
| Ajan | Dosyalar |
|---|---|
| Doku | `art/fx/kus_fx.py` (yeni, gerekirse yanına modül), `client/assets/fx/kus_*` (yeni) |
| Çizim | `client/js/scene/yetenekfx.js` (yeni), `client/js/scene/combat.js`, `client/js/worldfx.js` |
| Komutan | `art/units/{motion_horse,motion_human,heroes,roster,render,paket}.py`, `art/units_anim.py`, `client/assets/sprites/unit_commander_*`, `client/assets/manifest.json`, `art/ultra_manifest_state.json`, `client/js/scene/units.js`, `client/js/unitfx.js` |
| Klip | `art/fp/export_viewmodel.py`, `client/assets/fp/fp_rider.kfp`, `client/js/fp/{viewmodel,motion}.js` |
| Göz | `client/js/fp/{vfx,vfx_data,vfx_mat,juice}.js`, `art/fp/bake_vfx_atlas.py`, `art/fp/export_ability_props.py`, `client/assets/fp/vfx_*` |

## 3. Kuşbakışı dokuları (Doku yazar, Çizim kullanır)
Kamera oyununki gibi: yer 1 m yatayda 67,9, dikeyde 48 dünya pikseli (basıklık 0,707 = 45° ortografik bakış). Işık sprite'larla aynı yönden (`art/units/render.py`, `core.py`).

İki sayfa:
- `client/assets/fx/kus_madde.webp`: saydam kanallı, normal karışım (toz, duman, taş, kumaş, yanık).
- `client/assets/fx/kus_isik.webp`: siyah zeminli, toplamalı karışım (alev, şimşek, kor, ışık).
- `client/assets/fx/kus_fx.json`: `{ "madde": { "w", "h", "clips": { ad: { "x","y","fw","fh","n","cols","fps","ax","ay","ppm" } } }, "isik": { ... } }`. Kareler soldan sağa, sonra aşağı. `ax, ay` yerdeki merkez (kare içi piksel), `ppm` karede 1 metrenin yatay pikseli.
- Her sayfa en çok 2048×2048, webp toplamı 2,5 MB. Kareler arasında en az 2 px boşluk.

| Klip | Sayfa | Kare | Ne |
|---|---|---|---|
| `toz_halka` | madde | 16 | yerden halka hâlinde kalkıp dışa yayılan, içi boşalan kalın toz; hacimli, ışık alan |
| `toz_puf` | madde | 12 | tek toz bulutu (nal, taş düşmesi) |
| `duman` | madde | 16 | koyu, yükselip dağılan duman sütunu |
| `tas` | madde | 12 | fırlayıp düşen toprak ve taş parçaları |
| `yanik` | madde | 2 | kenarı düzensiz yanık toprak lekesi (2 çeşit, sabit) |
| `ezik` | madde | 2 | rüzgârla dışa yatmış ot halkası (2 çeşit, sabit) |
| `kumas` | madde | 16 | rüzgârda dalgalanan sancak kumaşı, gri tonlu (takım rengi çarpılır), döngü; direk ayrı |
| `direk` | madde | 1 | sancak direği ve altın ucu |
| `mizrak` | madde | 1 | yere saplı, yana yatık mızrak |
| `kalkan` | madde | 8 | yerden kalkan çelik kalkan (yan yana dizilince duvar), son kare duruş |
| `sinir` | madde | 1 | uçtan uca eklenen yatay şerit: kırık, düzensiz kenarlı çizilmiş toprak izi; gri tonlu, boyanır |
| `alev` | isik | 16 | yerden fışkıran alev dili, sönüşüyle |
| `alev_halka` | isik | 16 | dışa koşan alev ve kor cephesi |
| `simsek` | isik | 8 | gökten yere inen dallı şimşek (yüksek kare) |
| `simsek_yer` | isik | 8 | yere yayılan ince şimşek kolları |
| `sok` | isik | 12 | ince, düzensiz parlak hava dalgası; geometrik elips değil |
| `kor` | isik | 12 | yükselen kıvılcım ve kor taneleri |
| `sinir_isik` | isik | 1 | `sinir` ile aynı boyda, içindeki kor |

Doku ilk 15 dakikada bütün kliplerin kaba hâlini ve json'u koyar (Çizim beklemesin), sonra aynı adlarla iyileştirir.

## 4. Kuşbakışı görünümü
- Üslup "fiziksel epik": ışık darbeden doğar, büyü çemberi ve sembol yok. Gösterge çizgisi değil, yerde ve havada olan bir şey.
- Tek renk, kalınlığı sabit elips kalmayacak. Alan yine okunur: sınır, yere kazınmış düzensiz iz + kor (`sinir`, `sinir_isik`), kendi yeteneğinde sönük, düşmanınkinde kırmızı ve belirgin. Rakibin tehlike sınırı oyun bilgisidir: gece, kar ve en uzak yakınlaştırmada seçilmeli; gerçek vuruş alanını göstermeli.
- Vuruş: ilk 0,35 sn parlak ve güçlü, sonra toz ve duman, en son yerde iz. Işık çevredeki yeri boyar (yumuşak leke).
- Kalkan Duvarı bugünkü mavi halka ve düz mavi kalkanlar yerine: askerlerin önünde kalkan çelik kalkanlar, toz ve kısa bir çelik parıltısı. Mavi çember yok.
- Uzak yakınlaştırmada efekt küçülüp kaybolmaz: en az okunur boy korunur, ama birlikleri örtmez.
- Efekt birimlerin önünde/arkasında doğru dursun: yer izleri birimlerin altında (derinlik 80), alev ve toz üstünde.

## 5. Bütçe
- Kuşbakışı 8 ulti birden: en uzun kare bugünkünden (24-27 ms) kötü olmasın; ek çizim çağrısı en çok 4. Karede nesne üretilmez, havuz kullanılır.
- Dokular maç başladıktan sonra arka planda yüklenir; gelene kadar eski çizim ya da hiçbir şey, hata yok. Telefonda yarım boy.
- `prefers-reduced-motion`: sarsıntı ve parlama azalır.
- Göz modunda kare süresi ve bellek bugünkü düzeyde kalır.

## 6. Komutanın kuşbakışı klipleri (Komutan yazar, Çizim'in haberi olsun)
Bugün her yetenekte aynı `skill` klibi oynuyor. Yeni klipler: `slam` (quake, doom: şaha kalkıp yere vurur), `throw` (spear), `raise` (warcry, shieldwall, rally, banner: silahı/boruyu/sancağı kaldırır). `skill` yedek olarak kalır. Her klipte `hit` karesi, sunucudaki `wind` anına oturtulur. Doku en çok 4096 kenar ve bugünkü webp'nin 1,5 katı.
