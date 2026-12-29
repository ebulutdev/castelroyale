ultrathink

# GÖREV: 8 uzman ajan + 2 test-ve-düzeltme ajanı ile Kule İttifakı'nı akıcı ve hatasız yap

Sen orkestratörsün. Depo: `C:\Users\pc\OneDrive\Desktop\firstgame`, dal `render`. Aşağıdaki 8 uzman ajanı (O1–O8) paralel çalıştır. Hepsi bitince 2 ajan (T1, T2) bütün işi oyunda yeniden test edip kalan hataları kendisi düzeltsin. Çok ajanlı çalışmayı (Workflow) açıkça istiyorum. Bana soru sormadan bitir; yalnız geri alınamaz bir karar gerekirse sor.

İstediğim sonuç:
1. Oyun, ekran kartı ne olursa olsun her bilgisayarda akıcı çalışsın. Gece modu ve hiçbir mevsim kastırmasın. Güçlü bilgisayarda görüntü kalitesi düşmesin.
2. Oyunun ilk açılışı, maç başı, komutanın gözüne giriş ve çıkış, öteki bütün animasyonlar hızlı başlasın, takılmadan bitsin.
3. Komutanın gözünden oynarken sıkışma, hareket kısıtlaması ve hata kalmasın.
4. Haritada yakınlaşıp uzaklaşırken mevsim gidip gelmesin, "katlanmış kağıt" çizgileri görünmesin.
5. Dokunulan kod sadeleşsin, ölü kod gitsin.

---

## 1. Önce oku

Her ajan işe başlamadan `AGENTS_CONTRACT.md` dosyasını (özellikle §3 performans anayasası, §4 çalışma kuralları, §8 notlar) ve göz moduna dokunuyorsa `client/js/fp/SOZLESME.md` dosyasını okur. İkisi de geçerlidir. Bu görevde dosya sahipliği için sözleşmedeki §5 değil, aşağıdaki §5 geçerlidir.

Proje: derleyicisiz ES modülleri. Kuşbakışı Phaser 3.90 (WebGL1), komutan gözü three.js 0.188, sunucu Node + express + socket.io. Dünya ölçeği 5. 8 kişilik harita 15500×10000 piksel.

## 2. Değişmez kurallar

- Her ajan **yalnız kendi dosyalarını** yazar. Başka dosyada değişiklik gerekiyorsa yapmaz; sonucundaki `hooks` listesine `{ file, change, why }` olarak tam kod parçasıyla yazar. Hook'ları T1 ve T2 uygular.
- Ajanlar **git komutu çalıştırmaz** (commit, add, checkout, stash, reset yok). Commit'i yalnız orkestratör yapar.
- Cerrahi değişiklik yap; çalışan davranışı bozma, dosyayı baştan yazma.
- Şunlara dokunma: `art/trailer/**`, `data/**`, `marketing/**`, `client/vendor/**`. `.env` içeriğini gösterme, commit etme. Test hiçbir zaman `data/kule.db` ile yapılmaz.
- Gizli Chrome'da gerçek `requestPointerLock` kullanıcının faresini ele geçirir: yalnız sahte kilit (`browser.mjs` bunu kuruyor).
- 4100 portu açıksa kapatma. Yalnız kendi başlattığın süreci kapat. Windows'ta kapalı duran tümleşik ekran kartını açma, sistem ayarı değiştirme.
- Kare ve paket yolunda bellek ayırma yok: `new`, `{}`, `[]`, `map/filter/spread`, kapanış, metin birleştirme, `JSON.stringify` yok.
- Komutan gözünden çıkış tek karede biter ve animasyonsuzdur. Bu bilinçli bir karardır, bozma.
- Oyun saati, sunucu tiki ve denge değerleri değişmez.
- Görsel dil gerçekçi ve sade: neon, dev parlama, çizgi film etkisi yok. Yorumlar ve ekrandaki yazılar Türkçe.
- **Ölçmeden "düzeldi" deme.** Önce/sonra aynı betikle, en az 3 tekrarla ölçülür. Ölçemediğini "ölçülmedi" diye yaz.

## 3. Ölçüm araçları (git dışı, hazır ve çalışıyor)

Klasör: `art/_tmp/fpdev/olcum8/`. Depo kökünden `node art/_tmp/fpdev/olcum8/<betik>` ile çalışır. Betikler gerçek botlu maç açar, geçici veritabanı kullanır, kendini kapatır.

| Betik | Ne ölçer |
|---|---|
| `acilis.mjs <port>` | İlk açılıştaki uzun görevler, maç başındaki kamera çağrıları ve çakışan animasyonlar |
| `cizgi.mjs` | Karo birleşimlerindeki çizgi şiddeti (karışım yok / mevsim 0,5 / gece 0,5 / taşma kırpılı) |
| `gidip.mjs` | Yakınlaşırken rengin son hâlinden sapması ve süresi; tam gecede yüklenen gündüz karosu |
| `goruntu.mjs` | Yalnız zeminin görüntüsü. Örnek kanıt: `cizgi_kanit.jpg` |
| `zoom.mjs <port> <yavaşlatma> [chrome seçeneği]`, `zoom_kisa.mjs` | Tekerlekle zoom ve duran kamera: kare, ana iş, GPU, parça parça süre |
| `gir.mjs <port> <yavaşlatma>`, `gir_warp.mjs <port> 1 --use-angle=d3d11-warp` | Göze giriş ve çıkış kareleri, tuval saydamlığı, göz içi başarım |
| `duvar.mjs` | Komutan gözünde kendi duvarından geçiş |
| `takil2.mjs <port> <harita> <skip>` | Rastgele koşu; takılınca 12 yönden kaçının açık olduğu, engelin ne olduğu |

`cizgi.mjs`, `gidip.mjs`, `duvar.mjs` ve `goruntu.mjs` portu dosyanın içinde yazar. Kendi klasörüne (`art/_tmp/fpdev/g8_<no>/`) kopyalayıp portu değiştir ve içe aktarma yollarını düzelt; ortak betiği değiştirme.
Portlar: O1–O8 → 4251–4258, T1 → 4261, T2 → 4262. İkinci maç gerekiyorsa aynı numaranın 4351–4358, 4361, 4362 karşılığı.
Eski yardımcılar: `art/_tmp/fpdev/ajan14/kanit.mjs` (çıkışın tek kare olduğunun kanıtı), `g1/olc.mjs` (savaşta kare ve tik), `g1/dovus.mjs`, `g9/*.mjs` (göz modu denemeleri), `bas/oyna.mjs`.

**Zayıf bilgisayar taklidi** (bu makinede RTX 5070 Ti var, tümleşik AMD kart Windows'ta kapalı):
- Zayıf işlemci: `zoom.mjs` ve `gir.mjs`'nin yavaşlatma değeri 4 ya da 6.
- Zayıf ekran kartı: `--use-angle=d3d11-warp` (yazılımsal çizim). Gerçek bir ekran kartının birebir karşılığı değildir; "çok zayıf kart" alt sınırı olarak kullan.

**Ölçüm kilidi:** Ajanlar aynı ekran kartını paylaşır. Süre ölçmeden önce `mkdir art/_tmp/fpdev/olcum8/kilit` ile kilidi al, bitince `rmdir` ile bırak. Kilit doluysa bekle; 5 dakikadan eskiyse sahipsiz say. Davranış testleri (çizgi, duvar, takılma) kilit istemez. Betikler yaklaşık 1 dakikada bitsin.

**Hatayı ucuza düzelt:** Deneme komutu hata verirse yalnız son 5 satırına bak, nedeni düzelt, bir kez yeniden çalıştır. Aynı hata iki kez gelirse yöntemi değiştir; aynı komutu üçüncü kez deneme.
- Süre sınırına kilit bekleme süresini katma: önce kilidi al, sonra `timeout` ile ölç. Uzun ölçümü parçala, her sonucu çıkar çıkmaz yazdır.
- Python'a `PYTHONIOENCODING=utf-8` ver. Yeni betiği önce tek turla dene, sonra tekrarları çalıştır.
- Uzun çıktıyı dosyaya yaz, yalnız özetini oku. Çalışan hata için açıklama yazma, sonuca yalnız çözülemeyeni koy.

## 4. Kod incelemesinin sonuçları

İki tür bulgu var. **KANITLI**: gerçek maçta ölçüldü. **KODDAN**: yalnız kod okundu; ajan önce doğrular, doğrulanmayanı düzeltmez, raporuna yazar. Satır numaraları 3df5685 sürümüne göredir.

### Başlangıç değerleri (8'li harita, 1080p; her biri tek ölçüm)

| Durum | Güçlü bilgisayar | İşlemci 6× yavaş | Çok zayıf kart (WARP) |
|---|---|---|---|
| Gündüz zoom, kare ort / p95 / en uzun | 17 / 16,8 / 66,8 ms | 74 / 167 / 200 ms | 45 / 100 / 383 ms |
| Gece zoom | 16,7 / 16,8 / 16,9 ms | 43 / 117 / 165 ms | 43 / 100 / 133 ms |
| Duran kamera, GPU gündüz → gece | 1,3 → 2,7 ms | 1,6 → 2,1 ms | 23 → 29 ms |
| Göze giriş, en uzun kare | 32 ms | 91 ms (4× yavaş) | 528 ms |
| Göz içi | 60 kare/sn, GPU 3,4 ms | 60 kare/sn, p99 36 ms (4× yavaş) | **4 kare/sn, GPU 338 ms** |
| Seçilen kalite kademesi | high | high | **high (hiç düşmüyor)** |

`npm run check`: 122 dosya, 0 hata. `npm test`: 149 test geçiyor.

### A. Harita, zoom, mevsim

- **A1 KANITLI: "katlanmış kağıt" çizgileri.** `mapTiles.js` karoları iç kenarlarda 2 piksel taşma payıyla çizer (`_rect` → `dx, dy, dw, dh`), komşular yaklaşık 4 piksel üst üste biner. Mevsim (`x`) ve gece (`n`) katmanı yarı saydamken bu şerit iki kez karışır, haritada artı biçiminde çizgiler çıkar. Dikişteki parlaklık farkı karışım yokken 0,8–1,6, karışım 0,5'te **5,5–6,4**, gece 0,5'te 1,8–3,7; dikiş olmayan yerlerde ortanca 1,3–1,8. Taşma payı kırpılınca 0,6–1,1'e iniyor. Çözüm yönü kanıtlı: yarı saydam katmanda yalnız çekirdek dikdörtgeni çiz (komşu kenarlar aynı değerden hesaplansın) ya da iki mevsimi ve geceyi tek gölgelendiricide karıştır.
- **A2 KANITLI: mevsim gidip geliyor.** Karışım sürerken genel bakıştan yakınlaşınca (zoom ≈ 0,30 eşiği) `b` karoları (derinlik 3, tam opak) `overviewBlendImg`'in (2,5) üstünü örter; `x` karoları en düşük öncelikle (3) geldiği için eski mevsim yalın görünür. Renk sapması sonbahar→kırağı 0,5'te **33–36/255**, kırağı→kış 0,8'de **100–103/255**, süresi **0,34–0,49 sn**. Sabit mevsimde 0,3. Gece için var olan örtü (`_ovNightCover`) mevsim karışımı için yok.
- **A3 KANITLI, küçük: alacakaranlıkta nabız.** `_ovNightCover` anında 1 olur, gece karolarıyla üst üste binince zemin yaklaşık 0,26 sn, 5/255 kararır.
- **A4 KANITLI: tam gecede boşa yükleme.** 4 kamera hareketinde dokuya geçen 44 görüntünün **26'sı görünmeyen gündüz** görüntüsü. Neden: `dayOn = !(nightOn && nightA >= 0.995 && this._nightReady)`; her hareket `_nightReady`'yi düşürüyor.
- **A5 GÖRÜLDÜ:** kırağı→kış karışımında ağaçlar çift görünüyor (iki mevsim görüntüsünde ağaçlar aynı yerde değil). `cizgi_kanit.jpg`'ye bak. Karışımı kısaltmak ya da ağaç bölgelerinde daha keskin geçiş dene; yeni harita görüntüsü üretme.
- **A6 KODDAN:** `SWITCH = 1.15` eşiğinde gecikme payı (hysteresis) yok, eşikte gidip gelen zoom seviyeyi sürekli değiştirir. Uzaklaşırken geçiş yumuşatılmıyor (`zoomingOut`).
- **A7 KANITLI (zayıf işlemcide):** zoom sırasında tek seferlik en uzun süreler, 6× yavaş işlemcide: `redrawBorders` 25 ms, karo yerleşimi 18 ms, bir karoyu dokuya yükleme ortalama 15 ms, çizim 37–40 ms, paket işleme 33–40 ms. Nedenler (koddan): `mapTiles.update` karo başına `JSON.stringify/parse`, her çağrıda yeni `Set/Map/dizi`; `redrawBorders` her tekerlek kademesinde bütün kenarları yeniden kuruyor (`|log(z/son)| > 0.08`, kademe %13–15).
- **A8 KODDAN:** `overviewKey()` en uzak bakışta bile 4096'lık görüntüyü seçiyor (yaklaşık 2,35 kat küçültme, mipmap yok): titreşme olası.
- **A9 KODDAN:** `scene/select.js:908` tekerlek: `if (this.zoomingTween) return;` kamera animasyonu sırasında tekerleği yutuyor; zoom kademeli sıçrıyor, imlecin olduğu noktaya yakınlaşmıyor.
- **A10 KODDAN:** `_updateLodVisibility`, `_applyCamera`'dan hemen sonra `cam.worldView` okuyor; Phaser onu ancak `preRender`'da yeniliyor. Kenarlarda birim ve karo bir kare geç belirebilir.
- `world.js` içindeki `_seasonCarry` ve `_nightSeasonLatch` mevsim sınırı sıçramasını zaten çözüyor: koru.

### B. Açılış ve kamera animasyonu

- **B1 KANITLI: ilk açılış takılıyor.** Güçlü bilgisayarda uzun görevler 478, 377, 546 ve 393 ms; en uzun kareler 550, 483, 383, 367 ms. Lobi akışının sonuna kadar 37,6 MB iniyor. Adaylar (koddan): `create()` içinde eşzamanlı `_buildAtmosphereTextures` (`world.js:241`), manifest ve meta'nın art arda beklenmesi, bütün küçük genel bakışların ve sprite'ların baştan yüklenmesi. `index.html`'de yükleme ekranı bulamadım.
- **B2 KANITLI: maç başında iki kamera animasyonu çakışıyor.** `enterPlayingMode` (`main.js:1635`) ve `applyContinentInit` (`main.js:1615`) ikisi de `zoomToZone(…, 1050)` çağırıyor, arada `loadContinent` kamerayı sıfırlıyor. 51 karenin 50'sinde kamera iki kez yazıldı, ardışık iki yazım arasında zoom **%50'ye kadar** sıçradı; 134 ve 83 ms'lik kareler görüldü. Kök neden: `zoomToZone`, `zoomToPoint`, `panToLogical`, `toggleWorldZoom` önceki `_camTween`'i durdurmuyor (`killTweensOf(proxy)` yeni nesneye bakıyor).

### C. Kalite ve zayıf bilgisayar

- **C1 KANITLI: masaüstünde kalite hiç düşmüyor.** `perf.js → _recordRender` kademeyi yalnız `IS_MOBILE` iken düşürüyor. WARP'ta oyun ortalama 34–45 ms/kare iken `high` kaldı.
- **C2 KANITLI: göz modunun ayarlayıcısı en zayıf bilgisayarda çalışmıyor.** `fp/renderer.js → createTuner.sample` içinde `if (dt > 250) { this.reset(); return; }`. Kare 250 ms'yi aşınca her seferinde sıfırlanıyor: 4 kare/sn'de ölçek 1, gölge 2048, kademe high kaldı.
- **C3 KODDAN:** ayarlayıcı yalnız çözünürlüğü (en az 0,6) ve 3 hafifletme adımını değiştiriyor; MSAA, parlama, gölge boyu, çim ve görüş uzaklığı kademeye bağlı ve kademe değişmiyor.
- **C4 KODDAN:** oyuncunun kaliteyi seçebileceği arayüz yok (`setProfile` ve `kule_gfx_profile` yalnız `perf.js`'te). `world.js` `power.tier` değil `power.profile` okuyor, yani kademe düşse bile kuşbakışı hafiflemez. `normalMaps`, `snowScale`, `maxGroundTorches`, `foliageStep`, `wispEnabled` büyük ölçüde kullanılmıyor görünüyor.
- **C5 KODDAN:** `eco` 30 kare sınırı `idleDivisor` en çok 4 olduğundan 200 Hz ekranda 50 kare veriyor; `_detectNativeHz` 35 ms'den uzun kareyi saymıyor.

### D. Gece

- **D1 KANITLI:** gecenin GPU yükü güçlü kartta gündüzün 2 katı. 6× yavaş işlemcide `daynight.update` en çok 38 ms.
- **D2 KODDAN:** `MAX_LIGHTS 96`, `LM_DIV 2`, `MAX_SHADOWS 140` yalnız mobile bakıyor, kademeye değil. Gölge hesabı birim × ışık; `_cluster` 400'e kadar O(n²); `_applySpriteNight` her kare bütün listeyi geziyor. Tam ekran çok kez boyanıyor: 2 okyanus, genel bakış, gündüz karoları, gece genel bakışı, gece karoları, 23 büyük sis, vinyet, ışık haritası. `overlay` dikdörtgeni ile `boost`/`_blendIdx` ölü görünüyor.

### E. Komutanın gözü

- **E1 KANITLI: kendi duvarın seni hapsediyor.** Sunucu yönetilen komutana kendi ve müttefik duvarını serbest bırakıyor (`control.js:186`, `blitz.js → _stepUnit`: "sur içi hapis = 0"). İstemci ise bütün duvarları engel sayıyor (`fp/structures.js:502` ve `writeColliders`). Ölçüm: 2,5 m öndeki kendi duvarına 2,5 sn koşan komutan 1,54 m'de duruyor; duvar kaldırılınca 4,45 m ilerliyor. `SOZLESME.md` §10 bunu bilinçli seçim olarak yazıyor. **Bu kararı değiştiriyorum: komutan kendi ve müttefik duvarından geçebilsin** ve görüntü inandırıcı olsun (yaklaşınca o parça kapı gibi açılsın ya da alçalsın; gövdenin içinden geçiyormuş gibi görünmesin). Düşman duvarı katı kalır. Kuleler, kamplar ve kale katı kalır.
- **E2 KANITLI, sınırı belli:** üç rastgele koşuda (108 koşu parçası) 8 duraklama oldu; hepsinde 12 yönün en az 4'ü açıktı, yani kalıcı hapis görülmedi. En darları kule/kamp araları (4/12 ve 6/12 yön) ve kıyı-kaya kenarları (7–10/12). Ayrı bir koşuda komutan kendi savunma hattına 11 sn dayandı.
- **E3 Doğrulanmadı:** istemci-sunucu çekişmesi. Yerel ağda düzeltme sayısı 0–1, en büyük sapma 2,0–2,3 m. Gecikmeli ağ denenmedi. Koddan görünen risk: istemci elips ve kaya kenarında kayıyor, sunucu yalnız x ya da y ekseninde kayıyor.
- **E4 KODDAN:** `motion.js → advance`: `out.stuck && !collideFree` iken hız sıfırlanıyor, sonraki adım serbest: dar yerde dur-kalk olası. Bilinen açık konu: Yarma'dan sonra at kaymayı sürdürüyor (15,6 m yerine 21,5 m).
- **E5 KANITLI:** 4× yavaş işlemcide girişin ilk karesi 40–91 ms. WARP'ta dalış bitmeden `DIVE_MAX_MS = 2500` devreye giriyor, tuval saydamlığı 0 → 0,57 diye sıçrıyor, çıkıştan sonra 1180 ms'lik bir kare var. Nedenler (koddan): 160 ms'lik solma ilk çizimden bağımsız başlıyor (`dive.js:179`), dalış saati kare başına 1/30 sn ile sınırlı, `choosePath` (`dive.js:104`) ve bütün modüllerin `enter`'ı aynı karede.
- **E6 KANITLI:** çıkışta kamera girişten önceki zoom'a dönmüyor (0,62 → 0,82).

### F. Arayüz animasyonları ve ölü kod

- **F1 KODDAN:** boyama tetikleyen sonsuz animasyonlar: `style.css:413 hearthPulse` (filter), `style.css:2671 dmArmed` (box-shadow + filter), `lobby.css:262 warnPulse` (background). `filter` geçişleri: `style.css` 5, 456, 556, 1577, 1922, 3069; `lobby.css` 117. `backdrop-filter`: `style.css` 1936, 2459, 2854, 3166 (oyun tuvalinin üstündeyse zayıf kartta pahalı).
- **F2 KANITLI (arama ile):** `client/js/seasons.js`, `client/js/barriers.js`, `client/js/fog.js` ve `server/fog.js` dosyalarını hiçbir istemci, sunucu ya da betik dosyası içe aktarmıyor.

**C6 · Deniz (orkestratör çözdü, 25 Aralık 02:47):** Desen ekranın kenarına bağlıydı, ölçeği de z=0,65'te kilitleniyordu; zoom'da kayıyordu (127–167 px). Yeni `client/js/deniz.js` onu dünyaya çakar; `scene/world.js` yalnız `this.deniz.guncelle(...)` çağırır. **Eski deniz bloğunu geri koyma.** T1 denetimi: `deniz.mjs <port> sonra 0.3,0.345,0.6,0.69 iz` → `enBuyukKaymaPx` < 1; ardından `deniz.py sonra`, bu iki aralıkta kayma ≤ 1 px. 0,14 altında kamera kenara dayanır, ölçüm orada geçersizdir. Zayıf kademede ikinci deniz katmanının (geçişte çizilir) maliyetini de ölç.

## 5. Ajanlar ve dosya sahipliği

Kısaltma: `js/` = `client/js/`, `fp/` = `client/js/fp/`, `sc/` = `client/js/scene/`, `h/` = `server/heroes/`, `t/` = `server/test/`. Listede olmayan dosya donuktur.

### O1 · Kalite kademeleri ve her bilgisayarda akıcılık
Dosyalar: `js/perf.js`, `fp/renderer.js`, yeni `js/ui/kalite.js`.
- C1–C5'i çöz. Masaüstünde de çalışan, **ölçüme dayalı** otomatik kademe kur. İlk tahmin açılışta (ekran kartı adı + kısa ölçüm), sonra sürekli izleme. Düşüş hızlı (yaklaşık 2–3 sn), yükseliş yavaş ve isteksiz; gidip gelme olmasın.
- Ekran kartı mı işlemci mi darboğaz, ayır: ilkinde çözünürlük, MSAA, parlama, gölge; ikincisinde nesne sayısı, gölge sıklığı, çim, ışık sayısı düşsün.
- Göz modunun ayarlayıcısı 250 ms'den uzun karede çalışsın; tek seferlik takılma ile sürekli yavaşlığı ayırt etsin. En alta "çok düşük" bir kademe ekle.
- Oyuncu ayarı: Otomatik / Düşük / Orta / Yüksek. Kaydedilsin, oyunda anında uygulansın. Ayar düğmesinin yerini O5'e hook olarak ver.
- Öteki ajanların okuyacağı tek arayüz `power.tier` ve `power.onTierChange` olsun. Kademe başına sayıları (ışık, gölge, sis, parçacık, çözünürlük) tek tabloda topla ve **ilk iş olarak** bu tablonun adlarını raporla. Kullanılmayan alanları sil.
- 200, 144 ve 60 Hz ekranda 30 kare sınırı gerçekten 30 versin.

### O2 · Gece ve hava, iki bakışta
Dosyalar: `js/daynight.js`, `js/weather.js`, `js/weather_gpu.js`, `fp/sky.js`, `fp/weather.js`, `fp/water.js`, `fp/flora.js`, `fp/flora_data.js`, `fp/ground.js`, `fp/ground_data.js`.
- D1, D2. Işık, gölge ve ışık haritası çözünürlüğü kademeye bağlansın. Işık kümelerini ızgarayla bul, sonucu birkaç kare sakla; gölgeleri yakın birime sınırla ve kareler arasında dağıt; değişmeyen sprite rengini yeniden yazma.
- Tam ekran boyamayı azalt. `world.js`'teki sis ve vinyet için gereken değişikliği O3'e hook ver.
- Hedef: gece, gündüze göre GPU'da en çok 1,3 kat; hiçbir kademede gece karanlığı okunmaz olmasın.
- Göz modunda gece, tipi, yağmur ve kar ayrı ayrı ölçülsün, kademeye göre hafiflesin.

### O3 · Harita karoları, mevsim ve gece katmanı
Dosyalar: `js/mapTiles.js`, `sc/world.js`.
- A1, A2, A3, A4, A5, A6, A8 ve A7'nin karo kısmı.
- A2 için: karışım sürerken `x` karosu hazır olmayan hücrede eski mevsim tek kare bile yalın görünmesin (karışım örtüsü ya da `b` ve `x`'i birlikte gösterme). `x` karosunun önceliğini karışım oranına bağla.
- `update()` bellek ayırmasın, kamera hareketinde kare başına bir kez çalışsın. Dokuya yükleme bir karede bütçeyi aşmasın; zayıf bilgisayarda büyük karoyu parçalı yükle (`texSubImage2D`) ya da orta seviyede kal.
- `_buildAtmosphereTextures`'ı ayrı iş parçacığına taşı ya da dilimle (O5 ile aynı hedef: açılış).
- 5 mevsim × gündüz/alacakaranlık/gece × 3 zoom seviyesi × 4 harita için çizgi ve sapma tablosu çıkar.

### O4 · Zoom, kamera ve sınır çizgileri
Dosyalar: `sc/camera.js`, `sc/borders.js`, `sc/select.js`, `sc/gpu.js`, `sc/base.js`, `js/unclaimed_data.js`.
- B2'nin kökü: tek bir kamera animasyonu sahibi. Yeni animasyon öncekini durdurur ve onun o anki yerinden başlar; oyuncu tekerlek ya da sürükleme yaparsa animasyon hemen bırakılır.
- A9: tekerlek yumuşak, imlecin altındaki noktaya doğru ve kare hızından bağımsız; animasyon sırasında yutulmaz. Dokunmatik yüzey ve hızlı çevirme denensin.
- A7: sınır çizgileri zoom sırasında yeniden kurulmasın; kalınlık gölgelendiricide ya da ölçekle değişsin, yeniden kurma zoom durunca olsun. Ekran dışı kenarlar atılsın.
- A10: görünüm hesabı güncel kamerayla, karede bir kez.
- 20 hızlı zoom ve sürükleme karışımında titreme, sıçrama, siyah kare olmasın.

### O5 · İlk açılış, menü ve arayüz animasyonları
Dosyalar: `js/main.js`, `js/scene.js`, `js/store.js`, `js/config.js`, `js/lobbyUi.js`, `js/guide.js`, `js/treasury.js`, `js/endSummary.js`, `js/heroBar.js`, `js/ui/layout.js`, `js/ui/router.js`, `js/ui/intents.js`, `client/index.html`, `client/style.css`, `client/lobby.css`.
- B1: açılışı parçalara böl. İlk ekran hemen gelsin, ağır iş ayrı iş parçacığında ya da kare başına en çok 8 ms'lik dilimlerde yapılsın, gerekmeyen görüntü sonra insin. Yükleme görünümü gerçek ilerlemeyi göstersin ve lobiye sıçramadan geçsin.
- B2: maç başında kamerayı bir kez çağır (yeniden bağlanma ve ilk giriş ayrı ayrı denensin).
- F1: sonsuz animasyonlar yalnız `transform` ve `opacity` kullansın; görünmeyen öğenin animasyonu dursun. `backdrop-filter` düşük kademede kapansın.
- Bütün pencere, panel, bildirim, düğme ve maç sonu animasyonlarının listesini çıkar: başlangıç, süre, bitiş, yarıda kesilme, art arda açıp kapama. Tıklamaya tepki 100 ms altında, arayüz geçişleri 120–250 ms, girdi hiçbir animasyonu beklemesin.
- O1'in kalite ayarını yerleştir.

### O6 · Komutanın gözüne geçiş ve göz içi animasyonlar
Dosyalar: `fp/index.js`, `fp/state.js`, `fp/dive.js`, `fp/exit.js`, `fp/eye.js`, `fp/guard.js`, `fp/jobs.js`, `fp/pack.js`, `fp/camera.js`, `fp/viewmodel.js`, `fp/juice.js`, `fp/vfx.js` (varsa), `fp/hud.js`, `fp/hud_data.js`, `sc/fpbridge.js`, `client/css/fp.css`.
- E5: solma, tuvalde ilk gerçek kare çizildikten sonra başlasın. Yol seçimi ve modül hazırlığı önceki karelere yayılsın (düğme görünür olunca hazırla). Dalış gerçek süreyle ilerlesin; zayıf bilgisayarda kısalsın ama sıçramasın.
- E6: çıkışta kamera, girişten önceki zoom'a dönsün ve komutanı ortalasın. Çıkış tek kare kalsın (`ajan14/kanit.mjs` geçmeli). Çıkıştan sonra uzun kare olmasın.
- Göz içindeki animasyonları tek tek yokla: silah salınımı, blok, savuşturma, yetenekler, at yürüyüşü ve koşusu, durma, hasar alma, ölüm, yeniden doğma, HUD. Her biri için başlangıç tepkisi, bitiş, yarıda kesilme ve sonraki animasyona geçiş.
- Giriş hazır değilken basılırsa oyuncu ne olduğunu görsün; ikinci basış işi bozmasın; dalışın ortasında ESC anında dönsün.

### O7 · Komutan hareketi ve sıkışma
Dosyalar: `fp/motion.js`, `fp/motion_data.js`, `fp/net.js`, `fp/input.js`, `fp/combat.js`, `fp/skills.js`, `fp/structures.js`, `fp/structures_data.js`, `h/control.js`, `t/fp_control.test.js`, `t/fp_net.test.js`.
- E1: kendi ve müttefik duvarından geçiş, görüntüsüyle birlikte. Sunucunun duvar itme dairesi (`heroControl.push.wall`) komutanı geri atıyor mu, bak; istemci ve sunucu aynı kuralı uygulasın. Sahip değişince kural da değişsin. Yeni sunucu davranışına test yaz.
- E2, E4: kule arası, kamp köşesi, kaya, kıyı, ağaç kümesi, atlı kalabalığı ve düşman safı için ayrı deneme. Komutan 1,5 sn tuşa basılıyken ilerleyemiyor ve açık yön varsa oyun onu yumuşakça kaydırarak kurtarsın. Işınlama, engelin içinden geçirme yok.
- E3: 80, 150 ve 250 ms gecikme ile %2 paket kaybını betikte taklit et (yalnız deneme sunucusunda). Geri çekilme ve titremeyi ölç, gerekiyorsa iki tarafın kaymasını eşitle. `_stepUnit` değişikliği gerekiyorsa O8'e hook ver.
- Yarma'dan sonraki kaymayı menzile uydur. Doğunca, yeniden doğunca, yapı üstüne dikilince ve mevsim göl buzunu çözünce komutan engelin içinde kalmasın.
- Odak kaybı, Tab imleci ve ESC sonrası basılı kalan tuş olmasın.

### O8 · Savaş ve birlik animasyonları, sunucu tiki, ölü kod
Dosyalar: `sc/units.js`, `sc/structures.js`, `sc/combat.js`, `sc/build.js`, `js/unitfx.js`, `js/worldfx.js`, `js/battlefeel.js`, `js/selection.js`, `js/netState.js`, `fp/units.js`, `fp/units_mat.js`, `fp/cull.js`, `fp/mathpool.js`, `server/blitz.js`, `server/navgrid.js`, `server/snapshot.js`, `t/unit_orders.test.js`, `t/rts_bugs.test.js`, `t/snapshot.test.js`, `js/seasons.js`, `js/barriers.js`, `js/fog.js`, `server/fog.js`.
- Birliklerin yürüme, durma, saldırı, hasar, ölüm ve doğma; yapıların kurulma, yükselme, hasar ve yıkılma; ok, mancınık ve yetenek efektleri: başlangıç, bitiş ve geçişleri iki bakışta incele. Ayak kayması, donan kare, havada kalan efekt, yarıda kalan animasyon düzelsin. Uzaktaki ve ekran dışındaki birlik daha seyrek canlansın.
- Paket işleme (`syncState` ve `netState`) 6× yavaş işlemcide tek karede en çok 40 ms tutuyor: değişmeyeni atla, işi karelere böl.
- Sunucu tikini 250+ birimle ölç; ortalama 8 ms, en uzun 40 ms bütçesini aşan yeri düzelt. Kalabalık savaşta 12–15 ms ölçülmüştü.
- F2: dört ölü dosyayı bir kez daha ara (dinamik `import`, HTML, testler, `scripts/check.js`), kullanılmıyorsa sil. O7'nin `_stepUnit` isteklerini uygula ve test yaz.

**Her uzman ajan için temizlik kuralı:** yalnız kendi dosyalarında kullanılmayan değişkeni, hiç çalışmayan dalı ve yinelenen hesabı sil. Yalnız biçim için satır değiştirme.

## 6. T1 ve T2: yeniden test et ve düzelt

İkisi de O1–O8 bittikten sonra başlar. Uzmanların raporuna güvenmez, her iddiayı kendisi oyunda sınar ve bulduğunu **kendisi düzeltir**. Hook'ları sahibi oldukları tarafta uygular.

- **T1 · Kuşbakışı** (test ve düzeltme). Yazabildiği: `client/` altındaki `fp/` ve `css/fp.css` dışındaki kod dosyaları.
  İlk açılış, lobi, maç başı, yeniden bağlanma; 2, 3, 6, 8 kişilik haritalar; 5 mevsim ve bütün mevsim sınırları; gündüz, alacakaranlık, gece; bütün zoom aralığı, hızlı zoom, sürükleme; 250+ birimlik savaş; bütün arayüz animasyonları; kalite ayarı ve otomatik kademe; 3 zayıf bilgisayar profili (4× işlemci, 6× işlemci, WARP).
- **T2 · Komutan gözü ve sunucu** (test ve düzeltme). Yazabildiği: `client/js/fp/**`, `client/css/fp.css`, `server/**`.
  Göze 20 kez giriş çıkış, dalış ortasında ESC, ölüm, yeniden doğma, sekme değiştirme; kendi, müttefik ve düşman duvarı; 10 dakikalık rastgele koşu; gecikmeli ağ; 5 mevsimde ve gecede savaş; bütün yetenek ve ordu emirleri; göz içi animasyonlar; sunucu tiki; aynı zayıf bilgisayar profilleri.

Akış: her ikisi (1) hook'ları uygular, (2) §7 listesini baştan ölçer, (3) bozuk olanı düzeltir, (4) yeniden ölçer. Sonra **yer değiştirirler**: T1, T2'nin; T2, T1'in listesini yalnız ölçer ve bulduğunu sahibine yollar. İkisi de temiz diyene kadar, en çok 3 tur. Üçüncü turda kalan sorun gizlenmez, yazılır.

## 7. Kabul ölçütleri

| Konu | Başlangıç | Geçer |
|---|---|---|
| Karo dikişi, her karışım ve gece oranında | 5,5–6,4 | dikişsiz yerlerin ortancasının 1,3 katını geçmez |
| Karışımda zoom, renk sapması | 33–103/255, 0,34–0,49 sn | en çok 5/255 |
| Tam gecede yüklenen gündüz karosu | 26/44 | 0 (genel bakış yedeği hariç) |
| Aynı karede çakışan kamera yazımı | 51 karede 50 | 0 |
| İlk açılış, güçlü bilgisayar | 546 ms'lik görev | 100 ms üstü görev yok |
| Zoom, güçlü bilgisayar | en uzun 67 ms | p99 ≤ 17,5 ms, 34 ms üstü kare yok |
| Zoom, işlemci 6× yavaş | gündüz p95 167, gece 117 ms | p95 ≤ 50 ms, en uzun ≤ 100 ms |
| Kuşbakışı, WARP | 34–45 ms | 5 sn içinde kademe düşer, ortalama ≤ 33 ms |
| Göz içi, WARP | 4 kare/sn | hedef 20, en az 15 kare/sn |
| Göze giriş, işlemci 4× yavaş | 91 ms | 50 ms üstü kare yok, saydamlık sıçraması yok |
| Çıkış | tek kare, zoom 0,62 → 0,82 | tek kare, zoom korunur |
| Kendi duvarından geçiş | 1,54 m'de duruyor | geçer; düşman duvarı katı |
| 10 dk rastgele koşu | ölçülmedi | açık yön varken 1,5 sn'den uzun takılma yok |
| Gece GPU yükü | gündüzün 2 katı | en çok 1,3 katı |
| Sunucu tiki, 250+ birim | ort. 7,5; kalabalıkta 12–15 ms | ort. ≤ 8, en uzun ≤ 40 ms |
| Denetim | 0 hata, 149 test | 0 hata, bütün testler geçer, konsolda yeni hata yok |

Güçlü bilgisayarda önce/sonra ekran görüntüsü aynı kaliteyi göstermeli. Bir ölçüt fiziksel olarak tutturulamıyorsa eşiği değiştirme: ölçülen değeri ve nedeni yaz.

## 8. Orkestratörün akışı

1. `git status` ve `git pull --ff-only`. Kaydedilmemiş `art/trailer` değişiklikleri benim, onlara dokunma. `npm run check` ve `npm test` temiz başlamalı.
2. Bekleyen iki plan aynı dosyaların bir bölümünü yazar: Dalga 2b (ajan 1, 2, 4, 6, 18–22, 24) ve görsel yenileme (`docs/GORSEL_15_AJAN.md`). **Bu işi onlarla aynı anda çalıştırma.** Biri sürüyorsa başlatma, bana söyle.
3. O1–O8'i paralel başlat. Her birine bu dosyanın yolunu, kendi bölümünü ve kendi bulgularını ver. Etiket biçimi: `O1 · kalite`.
4. Hepsi bitince T1 ve T2'yi başlat (`T1 · test ve düzeltme`, `T2 · test ve düzeltme`). Çökerse ya da yarım kalırsa o ajanı kaldığı yerden sürdür; işini kendin tamamlandı sayma.
5. Sonunda kendin çalıştır: `npm run check`, `npm test`, `cizgi.mjs`, `gidip.mjs`, `zoom.mjs`, `gir.mjs`, `duvar.mjs`.
6. Hepsi geçerse ajanların `files` listelerindeki dosyaları konu konu commit et ve `render` dalına push et. `git add -A` kullanma. Commit'i önce temiz bir klasörde denetle (`art/_tmp/fpdev/itici.py → temiz()` bunu yapıyor). Geçmeyen ya da yarım iş push edilmez.
7. `AGENTS_CONTRACT.md` sonuna kısa bir bölüm ekle: çözülenler, yeni kurallar, kalanlar. `SOZLESME.md` §10'daki duvar kuralını güncelle.

## 9. Her ajanın sonuç biçimi

```json
{
  "agent": "O3",
  "files": ["değişen ve açılan bütün dosyalar"],
  "bulgular": [{ "no": "A1", "durum": "çözüldü | doğrulanmadı | kaldı", "neden": "", "cozum": "", "once": "", "sonra": "", "tekrar": 3, "betik": "" }],
  "yeniHatalar": [{ "aciklama": "", "nasilTekrarlanir": "", "sahip": "" }],
  "hooks": [{ "file": "", "change": "tam kod", "why": "" }],
  "silinenKod": [{ "file": "", "satir": 0, "kanit": "" }],
  "olculmedi": [],
  "riskler": []
}
```

Bana son mesajın kısa ve sade Türkçe olsun: ne düzeldi (önce/sonra sayılarıyla tek tablo), ne kaldı, ne denenmedi, commit'ler. Zayıf bilgisayar sonuçlarının taklitle ölçüldüğünü açıkça yaz.
