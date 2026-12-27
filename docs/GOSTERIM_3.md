# Gösterim 3: yetenek, nişan ve hamle gösterimi

Kullanıcının isteği (kendi sözleri): *"daha şık ve cool, kasma olmadan, daha canlı ve akıcı; basit arayüz gibi, html basit sayfa gibi göstermesin; kullanımında yapılacak hamle gösterimini de daha iyi göster; daha canlı efektler, daha shadow dokulu"* · *"kalkan mesela daha iyi görevini anlatsın, arayüzde daha iyi göster, hem komutanın hem kuş bakışı"* · *"zayıf gösterim istemiyorum"* · *"oynanış zevkini hissettirsin"*.

## 1. Kesin kurallar (biri bile bozuksa iş geri döner)

1. **Zayıf gösterim yok.** İnce çizgi, soluk renk, saydam cam gibi nesne, düz elips/çember, neon, düz vektör şekil yok. Her işaret gerçek bir **nesne ya da yerde bir iz**: ışık alır, gölge düşürür, dokusu vardır.
2. **Tek malzeme dili:** dövme çelik, tunç/altın kakma, koyu deri, ahşap, krallık rengi kumaş, yarılmış toprak, kor. Dost = çelik + tunç + krallık rengi. Düşman/tehlike = kızgın demir, kızıl kor. Vurulacak yer = kızgın kor. Korunan/iyileşen = sıcak tunç ışık. Kuşbakışı, komutan gözü ve arayüz aynı dili konuşur.
3. **Görevini kendisi anlatır.** Yazı okumadan anlaşılır: kimi etkiliyor, nereye gidecek, ne kadar sürecek, ne zaman bitti. Etki sürdüğü sürece görünür, bitince belirgin biçimde kapanır.
4. **Uzaktan da okunur.** Yakınlık 0,62 / 0,42 / 0,24'te bakılır. Uzakta işaret ekranda en az okunur boyda kalır (büyür), ayrıntı azalır; karışmaz.
5. **Oynanış zevki.** Basınca aynı karede tepki; hazırlık → vuruş → çöküş ritmi (beklenti, sert darbe, yavaş sönme); darbede ağırlık (kısa donma, küçük kamera itmesi, ses aynı karede); hiçbir şey birden belirmez ya da birden yok olmaz (80-250 ms giriş/çıkış, yumuşak eğri). Hareket kareden bağımsızdır (dt).
6. **Örtmez.** Komutanın ve askerlerin yüzü, can çubuğu, bağırış yazısı, düğmeler okunur kalır. Toz perdesi yok.
7. **Kasma yok.** Karede ve olayda bellek ayırma yok (diziler, nesneler, closure'lar baştan; `SlotPool`). Yeni kütüphane, `Graphics` nesnesi, karede DOM ölçümü, gölgelendiriciyi oyun ortasında derleme yok (kurulum `_warmAbilityFx` anında). Bütçe §5.
8. **Eskisinden sönük olamaz.** `art/_tmp/gosteri/once_*.jpg` ile yan yana bak (`R.yan`). Yakınlaştırılmış kareye de, bütün ekrana da bak. "Fena değil" yetmez: profesyonel bir strateji oyununun tanıtım karesi gibi durmalı.
9. `prefers-reduced-motion`: sarsıntı, donma, hızlı titreme kapanır; bilgi kalır. Telefonda (`IS_MOBILE`) parça sayısı azalır, bilgi kalır.

## 2. Ortak zemin: `client/js/scene/kabartma.js` + `art/fx/kabartma.py`

Işık alan doku katmanı. Blender'da modellediğin parça renk + normal + metal/ışıma olarak pişer; güneş, gece, kar, yön oyunda hesaplanır. İki dosyanın başındaki açıklamayı oku; çalışan örnek `art/_tmp/kab/ornek.py` ve `art/_tmp/gosteri/d_kab.js`.
- Her ajanın kendi sayfası: `koruma`, `nisan`, `emir`. En çok 1024×2048, iki dosya toplam ≤ 450 KB.
- Katman derinliği: yerdekiler ~80,5-83 (askerlerin altında), havadakiler 4890+ (`kabIsik(scene, g, true)`: gece perdesinin üstü). Modül başına en çok 2 `KabGfx`.
- Kendi gölgelendirici dalın gerekiyorsa `new KabGfx(scene, d, sayfa, { ad, glsl })`: biçim 8, 9, 10…
- Blender: `"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P art/fx/kab_<sayfa>.py`. Parça başına gerçek ayrıntı ver (pah, perçin, dövme izi, kıvrım, dikiş); düz levha olmaz. 45° kamerada ve 40-90 piksellik ekran boyunda okunan iri biçimler seç.
- `kabartma.js`'te hata bulursan düzelt ama davranışını değiştirme (üç modül kullanıyor); yaptığını raporda yaz.

## 3. İş bölümü (yalnız kendi dosyalarına yaz)

| Ajan | Dosyalar |
|---|---|
| 1 kalkan | `client/js/scene/koruma.js`, `art/fx/kab_koruma.py`, `client/assets/fx/kab_koruma*` |
| 2 nisan | `client/js/scene/nisan.js`, `art/fx/kab_nisan.py`, `client/assets/fx/kab_nisan*` |
| 3 emir | `client/js/scene/emir.js`, `client/js/scene/select.js` (yalnız emir/önizleme çağrıları), `client/js/scene/units.js` (yalnız ordu rozetleri, seçim halkası), `art/fx/kab_emir.py`, `client/assets/fx/kab_emir*` |
| 4 vurus | `client/js/scene/yetenekfx.js`, `client/js/worldfx.js`, `client/js/battlefeel.js`, `client/js/sfx.js`, `art/fx/kus_*.py`, `client/assets/fx/kus_*` |
| 5 goz | `client/js/fp/{vfx,vfx_data,vfx_mat,juice,juice_data,skills,audio,audio_synth,units_mat}.js`, `art/fp/*`, `client/assets/fp/vfx_*` |
| 6 arayuz | `client/js/heroBar.js`, `client/js/fp/{hud,hud_data,eye}.js`, `client/index.html`, `client/style.css`, `client/css/*`, `client/js/main.js` (yalnız gereken çağrı), arayüz görselleri `client/assets/ui/gosterim/*` |

Dokunulmaz: `server/**`, `scene.js`, `scene/combat.js`, `ability_contract.js`, `art/trailer/**`, `data/**`, `marketing/**`, `AJAN_PROMPTU.md`, `CLAUDE.md`, ayarlar. Başkasının dosyasında bir şey gerekiyorsa raporda "İSTEK" diye yaz: dosya, yer, tam değişiklik.

Çalışma ağacı ortaktır: yarım dosya bırakma (kaydetmeden önce `node --check`), sayfa başkasının dosyası yüzünden açılmıyorsa bir dakika bekle. **Commit, push, stash, dal değiştirme yok.** Yeni süreç başlattıysan kendin kapat; başkasınınkine dokunma. Port 3000, 3001, 3007 yasak.

## 4. Bakma: `art/_tmp/gosteri/rig.mjs` (başındaki açıklamayı oku)

Gerçek maç. `node art/_tmp/gosteri/rig.mjs <port>` (arka planda; "HAZIR" bekle), sonra betiği `curl --data-binary @betik.js http://127.0.0.1:<port+500>/`. Portlar: kalkan 3141, nisan 3142, emir 3143, vurus 3144, goz 3145, arayuz 3146; denetçileri +10. Aynı anda 4 düzenek çalışır, sıra beklenir: işlerini tek betikte topla, bakman bitince `kapat` gönder. Hava: `R.hava('gun'|'gece'|'kar'|'yagmur')`. Kod değişince `R.yenile()`. Akıcılık için `R.film`. Betikler ve resimler `art/_tmp/gosteri/` içinde, adların başına kendi adını koy.
Hataları ucuza, sormadan düzelt; uzun açıklama ve tablo yazma.

## 5. Bütçe (R.tek() + R.sure(ms, fn))

Kuşbakışı: modül başına ek çizim çağrısı ≤ 2, işlemci ≤ 0,3 ms/kare (sakin), 40 asker etki altındayken ≤ 0,8 ms. 8 kişilik haritada 8 ulti birden en uzun kare bugünkünden (24-27 ms) kötü olmasın. Komutan gözü: toplam ≤ 9 efekt çizim çağrısı, işlemci +0,5 ms, ekran kartı ulti anında +1,5 ms. Arayüz: karede DOM yazımı yalnız değişen değerde, yalnız `transform/opacity` canlandırılır.

## 6. Görünüş hedefi

**Kalkan Duvarı (kuşbakışı, ajan 1).** Etki 5 sn sürer (`u.wall`), bütün süre görünür. Basınca askerler dalga hâlinde (içten dışa ~200 ms) kalkanı yere vurur: her korunan askerin tehdit yönünde, askerin boyuna yakın, **opak** çelik+ahşap, krallık renkli, tunç göbekli büyük kalkan; yanaşıklar kenar kenara gelip duvar olur; kalın temas gölgesi, yerde ezilmiş toprak. Komutanınki daha büyük ve armalı. Ok gelince (`arrowBlock`) o kalkan sarsılır, kıvılcım saçar, ok seker ya da saplanıp kalır; yakın vuruşta (`melee`, `v` korunuyorsa) çelik kıvılcımı ve kısa geri itme. Kalan süre kalkanın tunç kenarındaki sıcak ışıktan okunur (dolu → sönük). Bitişte kalkanlar sırayla iner. Uzakta (0,24) duvar tek bakışta "korunuyor" der. `koruma.duvar = true` yapınca eski çizim susar. Aynı modülde: nara (`u.cry`: omuzda sıcak kor soluğu, ayakta savrulan toprak), boru (`u.ral`: sırtta küçük krallık flaması, hedefe dönük), sancak şifası (alandaki dosta yükselen sıcak ışık) — düz elips halka kalkar.

**Nişan (kuşbakışı, ajan 2).** Mızrak: komutanın elinde ışıldayan mızrak hazır, yerde menzil boyunca akan dövme çelik mızrak uçlarından bir yol, duracağı yerde patlama alanı (kızgın yarıklı toprak, gerçek yarıçap), yol üstündeki yapıda durur. Yarma: komutanın geçeceği genişlikte ezilmiş toprak şeridi, içinde akan nal/hücum okları, ucunda komutanın varacağı yeri gösteren at başlı tunç damga ya da silüet. Boru: sesi duyacak askerlerin üstünde kalkan flamalar, onlardan hedefe akan yol, hedefte saplanan sancak ya da çapraz kılıçlı kızgın mühür. Hepsinde: **vurulacak düşmanlar** kızgın mühürle işaretlenir ve ucun yanında kaç düşmana değeceği tunç rakamlı rozetle yazar; menzil sınırı düz çember değil, yerde tunç kazıklar/çentikler. Nişan açılışı ve imleci izleme yumuşak (geciktirmeden: uç her zaman imlecin tam yerinde). Anlık yeteneklerin (nara, kalkan, darbe, sancak, kıyamet) düğmesinin üstüne gelince (`store.abilityHint = id`, arayüz ajanı yazar) aynı dille etki alanı ve etkilenecekler gösterilir. Fırlatınca nişan, efekte dönüşerek kapanır (120 ms). Telefonda imleç yoktur: menzil + olası hedefler gösterilir.

**Hamle (kuşbakışı, ajan 3).** Emir verince: hedefe ~120 ms'de saplanan krallık sancağı (yürüyüş) ya da çapraz kılıçlı kızgın mühür (saldırı; yapı ve kurt ininde de), ordudan hedefe yerde akan yol okları (ordu hızında söner), mevzilerde askerin türünü söyleyen (kılıç, yay, at, taç) dövme tunç/deri yer damgaları ve ön cephede kalkan dizisi biçimli hat; asker mevzisine varınca damgası söner. Basılı tutup çevirirken aynı düzen canlı döner, yönü iri bir ok/flama gösterir. Toplanma sancağı ve ek sancaklar düz vektör değil, rüzgârda dalgalanan pişmiş kumaş. Seçim halkası: düz elips yerine tunç/deri kabartma taban, seçilince küçük bir oturma hareketi. Ordu rozeti nişan sürerken geri çekilir, uzakta nişanla karışmaz.

**Vuruş (kuşbakışı, ajan 4).** Yedi yeteneğin ve kalkanın darbe anı daha canlı: derin gölge, iri parça, net siluet, hazırlık → vuruş ritmi. Mızrak saplanınca titrer; yarma toprağı iki yana savurur, çarpılanlar sendeler; darbe yeri kabartır; boru görünür ses basıncıyla yürüyüşü başlatır; sancak iner, kumaşı açılır, süre boyu dalgalanır, kalan süresi okunur; kıyamet üç dalganın her biri ayrı hissedilir. Vuruş hissi: donma, itme, kamera, ses aynı karede; kimin vurduğu bellidir. Eski `NisanKalemi` nişan ajanı bitirince kaldırılır (dokunma, raporda yaz).

**Komutan gözü (ajan 5).** Kalkan Duvarı cam gibi olmaz: korunan her askerin ve komutanın önünde opak, armalı, ışık alan gerçek kalkanlar yükselir, 5 sn durur, gelen ok saplanır ya da seker, vuruşta sarsılır, süre bitince iner; görüşü kapatmaz (alt üçte bir, yanlar). Mızrak nişanı: yerde akan çelik uçlu yol, saplanacağı yerde kızgın yarık, yoldaki düşmanlar kızgın mühürlü. Yarma: hücum hattı ve hız hissi. Boru, sancak, nara: kimin etkilendiği dostların üstünden okunur. Kuşbakışındakiyle aynı biçim ve renk.

**Arayüz (ajan 6).** Yetenek düğmeleri, Komutanın Gözü düğmesi, nişan yazısı (toast yerine), göz modu göstergeleri: tek takım tunç/deri/parşömen, gerçek gölge ve kabartma, web sayfası düğmesi gibi durmaz. Üstüne gelince/uzun basınca **görev kartı**: resim, bir cümle, sayılar (config'ten: `Yakın vuruş −%35 · Ok −%60 · 5 sn`), yarıçap; `store.abilityHint = id` yazılır, çıkınca `null`. Etki sürerken **etkin etki şeridi**: madalyon, azalan süre, kaç askerin etkilendiği (kalkan: karşılanan vuruş sayısı). Nişan alırken: ne yapılacağı + vazgeçme tuşu, düğme basılı ve parlak. Göz modu HUD'unda aynısı. Göz düğmesi bağırış yazısını ve savaşı örtmez (savaşta/yetenekte küçülür ya da yana kayar). `#heroBar`'ın yeri ve ölçüsü değişmez. 1280×720, 1600×900, 390×844, 844×390'da bak.
