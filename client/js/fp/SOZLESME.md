# Komutan Gözü — Ortak Veri Sözleşmesi

Oyuncu kendi Baş Komutanına dokunur → üstünde göz düğmesi çıkar → düğmeye basınca kamera komutanın gözüne dalar
(0,7–1,0 sn) → oyuncu haritanın içinde savaşır → ESC / göz / ölüm: **aynı karede** kuşbakışına dönülür.

## 1. Değişmez kurallar
1. **Oyun saati durmaz.** Simülasyon sunucudadır (`server/blitz.js`, 100 ms tik). İstemci `store.elapsed`, `timeScale`,
   socket dinleyicileri ve `continent:state` işleyişini hiçbir modda durdurmaz, yavaşlatmaz, atlamaz. Hit-stop yalnız `fp.hitStop`.
2. **Çıkış animasyonsuzdur** ve tek karede biter; çağıran kim olursa olsun tek kapı `exitFp(sebep)` (exit.js).
3. **Karede bellek ayırma yok.** `update` yollarında `new`, `{}`/`[]` sabitleri, `map/filter/spread`, metin birleştirme, kapanış yok.
   Geçici değerler modül düzeyinde bir kez kurulur (`mathpool.js`). Efektler sabit boyutlu havuzdan (`mathpool.js → Pool`).
4. Her modül yalnız kendi dosyasını yazar. Ortak dosyada değişiklik gerekiyorsa sahibine raporla, dokunma.
5. Kod yorumları ve ekrandaki yazılar Türkçe. Mevcut kaydedilmemiş değişiklikler kullanıcınındır: silme, geri alma, commit etme.

## 2. Koordinatlar (`coords.js`)
Sahne metredir: X = ekranda sağ, Y = yukarı, Z = ekranda aşağı. 1 ızgara hücresi = 1 m. Sunucu birimi `(wx, wy)`:
`x = wx / 13.5765`, `z = wy / 9.6`. Hücre: `x = (gx-gy)/√2`, `z = (gx+gy)/√2`. Phaser pikseli = mantıksal × 5 (`WORLD_SCALE`).
2B görüntü tam olarak 45° yükseklikten, +Z tarafından -Z'ye bakan paralel izdüşümdür (sahne yaw'ı 0).
Dünya oyuncak ölçeğindedir: insan ≈ 1,0 m, atlı komutanın gözü ≈ 1,5 m. Su yüzeyi `y = -0.85`.

## 3. Varlıklar (`client/assets/fp/`, `pack.js → loadPack(url)` → `{ meta, get(ad) }`)
Bağlantı önce three.js için hazırdır (eksen çevirme gerekmez).
- **Birlik** `unit_<soldier|archer|paladin|knight|commander|wolf|wolf_alpha>.kfp`. `meta.units[ad] = { hi, lo: {ext,verts,tris},
  bones:[ad…], frames, clips:{ idle|walk|run|attack|skill|hurt|death|idle2: { at, n, loop, dur, hit } }, speed:{walk,run} }`.
  Diziler `<ad>.<hi|lo>.pos` (i2×3, değer/32767×ext), `.nrm` (i1×3/127), `.col` (u1×3 sRGB), `.ext` (u1×4: kemik no, metal, pürüz, takım maskesi), `.idx`;
  `<ad>.anim` = f4, `frames × kemik × 12` (satır düzeninde 3×4 matris). Klip karesi = `at + i` (i < n = 20). Model önü -Z.
  Komutan kemikleri: root, hbody, hneck, hhead, htail, h_fl/fr/bl/br, hk_*, r_spine, r_head, r_cape, r_shR, r_elR, r_wrR (mızrak), r_shL, r_elL (kalkan).
- **Piyade** (soldier, archer, paladin; `meta.units[ad].skin = 1`) dokuludur ve yumuşak bağlanır. Yakın ağda (`hi`) `.col`/`.ext` yerine `.uv` (u2×2),
  `.bnd` (u1×4 kemik), `.wgt` (u1×4, toplam 255); yanında `unit_<ad>_base|team|nrm|orm.webp` (`team`: takım payının karekökü × `team` çarpanı). Ek alanlar: `runFrom`,
  `head` (baş kemikleri), `neck` ve `headAt` (kopma yeri, m), klip `death2` (yüzüstü). Kareler klip başına değişken sayıdadır. Üretim: `art/fp/export_infantry.py tur=<ad>`.
- **Savaş alanı** `prop_set.kfp` + `prop_base|nrm|orm.webp` (35 parça, tek atlas; `meta.parts[ad] = { r, top, low, hi, lo }`) ve `set_<harita>.json` (`items: [ad, x, z, dönüş°, ölçek?, dy?]`, `trees`).
  Üretim: `art/fp/export_props.py`, yerler `scripts/place_props.js`.
- **Yapı** `struct_<ad>.kfp` + `.webp`: `pos` (i2×3/32767×`meta.ext`), `nrm`, `ext` (u1×4: metal, pürüz, takım maskesi, ışıma), `uv` (u2×2/65535, v yukarı), `idx`; `meta.top`, `meta.rad`.
  Parça bilgisi: `part` (u2, üçgen başına parça no), `prt` (u1×8, parça başına malzeme sınıfı, damar ekseni, kopma sırası…; `export_structs.py`'nin başında).
  Yakın ayrıntı katmanları `detail_struct.webp`. Üretim: `--only=ad` modeli yeniden pişirir, `--parca` yalnız parça bilgisini ekler, `--ayrinti` yalnız ayrıntı dokusunu çizer.
  Merkez = hücre merkezi (2×2 kamplarda gx+0.5, gy+0.5). Adlar: `tower_1..5` (kale, kod 99), `camp_{knight,archer,mine,cook}_{1..5}` (11–14), `scout_1..5` (15), `lumber_1..5` (16),
  `outpost_1..5` (17), `wall_{wood,stone}_{post,px,nx,py,ny}` (kod 1, 2), `def_{archer,fire,double,catapult}` (kod 3–6), `den`, `den_ruined`, `totem`, `trap`, `trap_sprung`.
  Hepsi ölçek 1'dir ve `art/gorsel/fp_yapi.py` ile kuşbakışındaki modelin kendisinden pişer (kamplar `art/gorsel/kamp.py`). Nesne uzayı normali `<doku>_n.webp`'dedir;
  meşale ve baca yerleri `meta.ates`, `meta.baca`; `meta.doku` varsa doku paylaşılır (`esya`, `sur`).
- Yapı çevresi (fıçı, araba, patika…): liste kuşbakışıyla ortaktır (`../cevre.js`), `yerlesim.js` → `cevre(ctx, st)`. Eşyayı `structures.js` çizer (kod 0, çarpışmasız),
  toprak ve taş döşemeyi `yamalar.js` (tek çizim çağrısı; `yama.webp`, `art/gorsel/fp_yama.py`).
  Yollar `../cevre.js` içinde `id` sırasıyla kurulur: her yapı bölgesindeki en yakın eski yapıya bağlanır, engelin çevresinden dolanır. Yolun yeri yalnız araziye ve iki uca bağlıdır. Kademe `../imar.js`'ten gelir.
  Sarmaşık yaprak kartı (`ext` kodu 5) uzak ağa girmez; yeşili duvar dokusundaki baskı taşır.
  Takım rengi: maske > 0 VE doku maviyse `lum(doku)/lum(ref) × sahip rengi` (doğrusal ref: kumaş .035,.11,.48 · çatı .075,.14,.36 · boya .05,.13,.40).
- **Harita** `map_<m2|m3|m6|m8>.kfp`: `meta {waterY,hScale=4000,cols,rows,x0,x1,z0,z1,trees:[[x,z,ölçek]]}`, `height` (i2, satır = Z, sütun = X, m = değer/4000).
  `meta.kaya`: `[ad, x, z, y, dönüş, ölçek x, y, z, ton]`, `meta.ozel`: `[ad, x, z, y, dönüş]` (köprü, kuyu, değirmen, dikilitaş, damar, goblin ocağı). Kayaları zemine `art/fp/kaya_otur.py` oturtur;
  görüntü (`kayalar.js`) ve çarpışma (`motion_data.js`) aynı satırları okur. Yapraklı ağacın rengi kuşbakışındaki kopyasından gelir (`export_map.py → yaprak_boya`; yalnız ağaçlar için `--agac`).
- **Doğa** `doga_set.kfp` + `doga_base|nrm.webp` (`fp_yapi.py adlar=doga` → `fp_doga.py`): `meta.parts[ad] = { hi, lo, r, top, low }`. `kayalar.js` hepsini tek toplu ağda çizer. `ctx.dogaAtes`: ocak ve mangal alevleri
  `[x, y, z, boy, evre, kaya]`, `structures.js` çizer. Üstüne yapı kurulan bölge süsü kalkar: `yerlesim.js → kalkti(x, z)`; kural `client/js/cevre.js`'te, iki bakış da oradan okur.
- **Bitki** `bitki_<harita>.json` (`scripts/bitki.mjs`): eşyanın konmayacağı ağaç ve kaya kareleri (`store.bitki(gx, gy)`) ve `olu` listesi (asılı adam, ölüler; kan ayarı kapalıysa çizilmez).
  `map_<id>_<spring|summer|autumn|frost|winter>.webp` = tepeden zemin rengi (x0..x1 × z0..z1). Aynı adlı `.kfp` = ağaç/kaya/köprü ağı (`pos` f4×3 dünya, `nrm`, `col` sRGB, `idx` u4).
- Zemin ayrıntı dokuları: `client/assets/biomes/*.webp` + `_n.webp`.

## 4. Durum makinesi
`RTS_MODE → ENTERING_FPS → COMMANDER_FPS_MODE → (aynı kare) RTS_MODE`. ENTERING sırasında ESC de anında RTS'e döner.
`enterFp()` girişi `index.js → prepare()` adımlarına böler (karede en çok 6 ms): modüllerin `enter`'ı, ilk `onState`'i, ilk `update`'i, ilk çizim.
O sırada ekranda kuşbakışının son karesi durur. Dalış, ilk kare ekran kartında bitince başlar (`ctx.firstDrawMs`). Çıkışta kamera komutana ortalanır,
yakınlık girişten önceki değerdir (`scene._fpZoom`).
`index.js` dışarıya verir: `setupFp({ socket, toast, … })`, `canEnterFp()`, `enterFp()`, `exitFp(sebep)`, `isFpActive()`, `preloadFp()`.
Sahne yalnız istenince yüklenir (komutan tek başına seçilince, göz düğmesine gelince ya da basınca: `eye.js` `istendi`); uzun süre
istenmezse `index.js` `bosaBirak` ekran kartından bırakır. Büyük dokular `pack.js` `loadTexture(url, gTier)` ile kademeye göre küçülür, `seritle` ile şerit şerit yüklenir.
Durum `state.js → fp` nesnesindedir; her alanın tek yazarı oradaki açıklamadadır.

## 5. Modül arayüzü
Her modül `export default` ile şu nesneyi verir (kullanmadığı işlevi yazmaz):
```js
{ name,
  async init(ctx),     // bir kez: varlık yükle, GPU nesnesi kur, ctx.root'a ekle. Tekrar girişte ÇAĞRILMAZ.
  enter(ctx),          // moda girerken: dinleyici ekle, görünür yap, durumu sıfırla
  async warm(ctx),     // isteğe bağlı: yükleme sonunda, gölgelendirici derlemesinden sonra bir kez (ilk görünüşteki takılmayı önden öder)
  onState(st, ctx),    // her continent:state paketinde (yalnız ENTERING/FPS'de; ısıtma için yükleme sonunda da bir kez)
  update(ctx),         // her kare; zaman fp.dt / fp.now
  exit(ctx),           // eşzamanlı ve ucuz: dinleyici/zamanlayıcı bırak. GPU nesnesi bellekte sıcak kalır
  dispose(ctx) }       // maç bitince / harita değişince: GPU belleğini bırak
```
- Bir modülün `enter`, ilk `onState` ve ilk `update` çağrıları ayrı karelere düşebilir. Hazırlık bitene kadar yeni paket ve olay iletilmez; `exit` yalnız
  `enter`'ı çağrılmış modüllere gider (`ctx.entered`).
- Yükleme sonunda `ground, sky, water, weather, flora, structures, units` modüllerinin `update`'i kuşbakışındayken birkaç kez çağrılır (prova).
  Bu modüllerin `update`'i oyuna, sese ve sunucuya dokunmaz.

`ctx = { THREE, renderer, scene, root, camera, canvas, hudRoot, store, socket, toast, quality, ground, collide, pools }`
- `ctx.ground.height(x, z)` → yürünebilir zemin yüksekliği (köprü ve buz dahil); `ctx.ground.blocked(x, z)` → arazi engeli.
- `ctx.collide(x, z, r, out)` → itilmiş konum `out.x/out.z` (yapı, ağaç, arazi).
- `ctx.quality = { tier:'high'|'balanced'|'eco', pixelRatio, shadows, shadowSize, grass (0..1), drawDist, unitHiDist, unitFarDist, shadowDist, version }`: `unitFarDist`'ten sonra sade ağ, `shadowDist`'e kadar gerçek gölge; ayar değişince `version` artar
  `quality.tier` üç değerlidir ('high' | 'balanced' | 'eco'); en alt kademede 'eco' kalır ve `quality.min = true` olur. Kademeyle `#define`'ı değişen
  malzeme bunu bildirir: `material.userData.tierDefines = (tier) => ({ ADIM: 4 })`; renderer.js yeni çeşidi geçişten önce arka planda derler.

Kare sırası: input → motion → combat → skills → net → ground → sky → flora → yamalar → structures → units → viewmodel → juice → dive/camera → render → hud → audio.
Bir modül yoksa ya da hata verirse index.js onu atlar ve konsola bir kez yazar; diğerleri çalışmayı sürdürür.

## 6. Olaylar (`emit/on`)
`mode(yeni, eski)` · `swing(adım)` · `hit({kind:'u'|'s'|'d', id, dmg, kill, x, y, z, heavy})` · `miss()` · `hurt({dmg, dirX, dirZ})` (saldırganın yönü) ·
`block({x,y,z})` · `parry({attackerId,x,y,z})` · `kill({id, kind})` · `step({foot, run})` · `ability({id})` · `exhausted()` · `event(ev)` (sunucunun ham savaş olayı) · `denied(neden, id)` (id: yalnız sunucunun reddettiği yetenek; `'order'`: ordu emri) ·
`armyOrder({order, filter, count, following, x, y})` (ordu emri sunucuda kabul edildi; yayan hud.js).
Yük nesneleri yeniden kullanılır: dinleyici saklamak istediğini kopyalar.

## 7. Ağ
| Olay | Yön | İçerik |
|---|---|---|
| `continent:possess` | → ack | `{ on }` → `{ ok, unitId, x, y, fx, fy, stamina }` ya da `{ error }` |
| `continent:heroInput` | → ack yok, ≤ 20 Hz | `{ n, x, y, fx, fy, r, b, s, a }`: sıra no, tahmin edilen konum (mantıksal), bakış yönü, koşu, blok, eldeki son paketin sırası ve yaşı (ms) |
| `continent:resync` | → ack yok | istemci fark paketinin tabanını kaçırdı: sonraki yayın tam paket olur |
| `continent:heroAttack` | → ack | `{ n, step, heavy, x, y, fx, fy }` → `{ ok, step, hits:[{k,id,dmg,kill,x,y}], cd, stamina }` ya da `{ error }` |
| `continent:heroAbility` | → ack | `{ ability, wx?, wy? }`, yollayan skills.js. `breach`: yön = bakış; `rally`: nişangâhtaki hedef ya da yer; ötekiler nişansız |
| `continent:heroOrder` | → ack | `{ order, filter, x, y, fx, fy }` → `{ ok, order, count, label, following?, x, y }` ya da `{ error }`; yollayan hud.js (server/heroes/fp_orders.js) |

`continent:state.units[]` içinde yönetilen komutan ek alan taşır: `fp:1`, `stm`, `bl:1` (blokta), `pn` (işlenen son sıra no).
Yeni savaş olayları: `fpSwing {unitId, step, heavy, fx, fy, x, y}`, `block {unitId, x, y}`, `parry {unitId, attackerId, x, y}`, `windup {unitId, targetId, ms}` (yalnız yönetilen komutana saldıranlar; ms: darbeye kalan gerçek süre, 0 = saldırı bozuldu).
`units.get(id)` kaydında `wind` (süren hazırlığın boyu, ms; 0 = yok), `hitAt` (darbenin ineceği an, fp.now ölçüsünde) ve `target` bulunur.
Sunucu yetkilidir: hız sınırı (yer ölçüsü `hypot(dx/13.5765, dy/9.6)`), `timeScale`, arazi/duvar engeli, saldırı konisi, bekleme ve dayanıklılık sunucuda denetlenir;
istemci aynı `config.heroControl` değerleriyle öngörür ve yumuşakça düzeltir.

## 8. Kontroller
Fare: bakış · WASD/oklar: hareket · Shift: koşu (dayanıklılık) · Sol tık: 3 vuruşluk kombo · Sağ tık basılı: kalkan; darbeden hemen önce basılırsa savuşturma ·
Kalkan açıkken sol tık: ağır saldırı · Q E R F G: yetenek (`fp.in.skill`, tek kare dolu; tablo `AGENTS_CONTRACT.md` §2) ·
G basılı: hücum hattı, bırakınca hücum, sağ tık vazgeçer, kısa dokunuş hemen atar (`skills.js → nisan.yarma`, en çok 4 sn) · V basılı: mızrak nişanı, bırakınca fırlatır, sağ tık vazgeçer ·
C ve 1–7: ordu emri (`fp.in.orderEdge`) · T: emri alacak sınıf · Tab: imleç (`fp.in.tactical`; bakış ve silah durur, yürüyüş sürer, düğmeler tıklanır) · `[` `]`: fare hızı · ESC: kuşbakışına dön (E artık çıkış değil). Komutanın silahı mızrak ve kalkandır (2B modeliyle aynı), atlıdır.

## 9. Dosya sahipliği (eski; geçerlisi `AGENTS_CONTRACT.md` §5)
| Ajan | Dosyalar |
|---|---|
| 1 Mimari | `fp/index.js`, `main.js`, `store.js`, `heroBar.js`, `server/heroes/control.js`, `server/heroes/index.js`, `server/index.js`, `server/blitz.js`, `server/test/fp_control.test.js` |
| 2 Arayüz | `fp/hud.js`, `fp/hud_data.js`, `fp/eye.js`, `client/css/fp.css`, `client/index.html` |
| 3 Dalış + yapılar | `fp/dive.js`, `fp/camera.js`, `fp/structures.js`, `fp/structures_data.js` |
| 4 Girdi + bitki örtüsü | `fp/input.js`, `fp/flora.js`, `fp/flora_data.js` |
| 5 Hareket + zemin | `fp/motion.js`, `fp/ground.js`, `fp/ground_data.js` |
| 6 Savaş | `fp/combat.js`, `server/heroes/fp_combat.js`, `server/heroes/commander.js`, `server/test/fp_combat.test.js` |
| 7 Silah/gövde | `fp/viewmodel.js`, `art/fp/export_viewmodel.py`, `assets/fp/fp_rider*` |
| 8 Atmosfer | `fp/sky.js`, `fp/water.js`, `fp/weather.js` |
| 9 Vuruş hissi | `fp/juice.js` (kamera etkileri, parçacık, mermi, iz) |
| 10 Birlikler | `fp/units.js`, `server/heroes/fp_crowd.js`, `server/test/fp_crowd.test.js` |
| 11 Ses | `fp/audio.js`, `fp/audio_synth.js`, `sfx.js` |
| 12 Ağ + koruma | `fp/net.js`, `fp/guard.js`, `server/test/fp_net.test.js` |
| 13 Başarım | `fp/mathpool.js`, `fp/jobs.js`, `fp/renderer.js`, `perf.js`; son aşamada bütün `fp/` |
| 14 Anlık çıkış | `fp/exit.js`, `scene.js` |

## 10. Aşama 1'de netleşenler
- `ctx.arrive()`: dive.js dalış bitince çağırır (çağırmazsa ilk çizimden sonra hem 2,5 sn hem 30 kare geçince kendiliğinden FPS moduna geçilir).
  `ctx.waiting`: düğmeye basıldı, hazırlanıyor. `ctx.forgetFp()`: bekleyen isteği siler.
- `ctx.season`: zemin görünümü (spring, summer, autumn, frost, winter). Mevsime bağlı modül (ground, flora, water, sky, weather) `onSeason(ctx)` yazar ve görünümü oyuncu içerideyken değiştirir.
- `ctx.state`: son `continent:state` paketi. `eye.updateRts(ctx)`: kuşbakışında her Phaser karesinde.
- `units[].sg = 1`: komutan sersem, yürüyemez.
- `ctx.ground`'u ground.js, `ctx.collide`'ı motion.js kurar; yapı verisini `structures.colliders`, ağaçları harita paketinin `trees` listesinden alır.
  Yapı itme yarıçapları `config.heroControl.push` (mantıksal birimde daire = metrede elips).
  Komutan kendi ve müttefik duvarından geçer (sunucu ve istemci aynı kural): `structures.colliders` yalnız düşman duvarını içerir, yoldaki dost duvar
  parçası kapı gibi yere iner ve geçince kalkar; sahip değişince liste yeniden yazılır. Düşman duvarı, kule, kamp ve kale katıdır.
  `motion.guide`: 0 yol oyuncunun, 1 at engeli dolanıyor, 2 engel boyunca yana süzülüyor.
- net.js oyuncu dururken de girdi yollar: 1,5 sn sessizlikte sunucu durdurur, 5 sn sonra bırakır; paketteki `fp` alanının kaybolduğunu guard.js izler.
- Sunucuda komutanı kalabalık itmez; düşman safının direnci fp_crowd.js'in işidir.
- Mevsim ağlarındaki (`map_<id>_<mevsim>.kfp`) siyah `col` hatası GİDERİLDİ; 20 dosya yeniden aktarıldı, renkler dolu. Yeniden araştırmaya gerek yok.
- Işık/son işlem kuralları (`ctx.sun`, `ctx.sunDir`, `ctx.post`, `ctx.uRes`, malzeme kısıtları) `renderer.js` dosyasının başındadır; ona uy.

## 11. Birleştirmede netleşenler
- `ctx` ekleri: `sun`, `sunDir`, `post`, `uRes`, `stats`, `begin()` (renderer.js) · `progress` (yükleme 0..1) · `motion` (motion.js; alanları dosyanın başında) ·
  `ground.distance(x, z)` (araziye uzaklık, m; eksi = içeride) ve `ground.normal` · `collide` ayrıca `out.hit` (itildi) ve `out.stuck` (hâlâ engelin içinde) yazar.
- `ctx.post` yazarları: `saturation` sky.js · `hurt` juice.js · `blur` dalışta dive.js, savaşta juice.js. `fp.hitStop`'u juice.js kurar ve azaltır, viewmodel.js okur.
- sky.js'in `ATMO` gölgelendirici parçasını kullanan malzemede `fog: false` kalır (aynı işlevler iki kez tanımlanmasın).
- Dalışta görüş `camera.fov` ile değil izdüşüm matrisiyle değişir: ekran konumu hesaplayan `camera.projectionMatrix` kullanır.
- `map.meta.trees` o anki mevsimin listesidir: flora.js aynı diziyi yerinde yeniler, sayılarını saklayan modül `enter`'da tazeler.
- `loadPack` adresi mutlak adrese çevirir; aynı dosyayı isteyen herkes aynı paketi (ve aynı `meta`yı) alır.
- `on()`'un döndürdüğü bırakma işlevi olay sürerken de çağrılabilir; sıradaki abone atlanmaz.
- Sunucuda komutan girdisinin sayıları `control.js → num` ile süzülür (sayı olmayan yok sayılır). `holdUntil` kaldırıldı.
- Birim, yapı ve oyuncu nesneleri paketler arasında aynı nesnedir, yerinde güncellenir (`netState.js`). Eski değerle karşılaştıran değeri kopyalar.
  Yapının `ug` alanı 4 değerdir: hedef seviye, kalan sn, toplam sn, bitiş (oyun saati).
- Sunucuda `control.js → posAt(c, u, msAgo, out)` birimin geçmişteki yerini, `seenAt(c, komutan, u, out)` oyuncunun ekranındaki yerini verir. Vuruş tespiti henüz kullanmıyor.
- `fp.env.storm` tipi, `fp.env.cover` birikmiş kar (0..1); yazan sky.js.
- `fp.env.wet` ıslaklık, `over` kapalı gök, `flash` ve `bolt` şimşek (0..1); yazan sky.js. Saatleri `weather.js`: `rainAt`, `overcastAt`, `duskAt`, `flashAt`. `ground.heightMap`, `ground.waterY`: birikinti ve damla halkası için.
- `ground.tracks`, `ground.foot`, `ground.mapColor` uniform nesneleridir: iz dokusu, penceresi (flora.js bağlar) ve harita rengi (water.js okur).
- Sis ve bulut gölgesi sky.js'te ortaktır (`fpFog[4]`, `fpShade`): `fog: true` olan ışıklı malzeme ikisini de kendiliğinden alır.
- Rüzgâr, yağmur, tipi ve bulut deseni iki bakışta aynıdır, tek kaynak `client/js/weather.js`: `WIND_X`, `WIND_Z`, `rainAt`, `stormAt`, `cloudField`, `cloudOffset`, `seasonMix` (mevsim payları).
- Su iki bakışta aynıdır: dalga dokusu `assets/fx/dalga.webp` (`art/gorsel/deniz.py`), derinlik ve açık deniz payı `client/js/derinlik.js` (`map_*.kfp`'den). Kuşbakışı yüzeyi `client/js/su.js`: karodaki su pikselini `zemin.js` canlı yüzeyle değiştirir, açık denizi `deniz.js` boyar.
- `atmo.uYagis` yağmur (0..1); `DAMLA` (sky.js) yağmur halkasının eğimidir: su, zemin birikintisi ve yapı çevresi ortak kullanır. Uzun yağmur perdesi `fpYagmurPerdesi` ağıdır (weather.js), düşük kademede seyrelir, en düşükte çizilmez.
- `motion.rockTop(x, z, pay)`: kayanın tepe yüksekliği (dive.js). Kaya ve engel hazırlığı `motion_data.js`'te, ayrı iş parçacığında.
- Sınır kuralı komutan gözünde de geçerlidir: emirsiz düşman bölge çizgisinin ötesindeki komutanı kovalamaz.
  Tek ayrıcalık: yönetilen komutanın çizginin ötesinden vurduğu asker 4 sn sınırı geçip karşılık verir, sonra yerine döner (`fp_crowd.js → CONFIG.revenge`).

## 12. Başarım kuralları (ön hazırlık oyunun karesini tutmaz)
- Ağır hazırlık `<modül>_data.js` içindeki `build(iş)`'tedir ve `jobs.js → compute()` ile ayrı iş parçacığında çalışır; sonuç düz dizi ya da ImageBitmap'tir, kopyalanmadan devredilir. Bu dosyalar `document`'e dokunmaz.
- Ana iş parçacığında kalan hazırlık adımı `await turn()` ya da `slicer()` ile sıraya girer. Sıra, oyuncu kuşbakışını kaydırıp yakınlaştırırken (en çok 8 sn) bekler; göz düğmesine basılmışsa beklemez (`kamerayiBekle`).
- Ana iş parçacığında kalan uzun iş `slicer()` ile dilimlenir, tek parça ağır adımdan önce `await turn()` yazılır (modüller aynı karede üst üste binmez).
- Doku `pack.js → loadTexture / loadBitmap` ile çözülür (`TextureLoader` çözmeyi ana iş parçacığında yapar). Dizi dokusu katman katman yüklenirken `generateMipmaps` değiştirilmez: three dokuyu boş baştan kurar.
- Ana iş parçacığında 2B tuvale geçişli dolgu çizilmez (ekran kartında ilk derlemesi kuşbakışını 70-100 ms durdurur): `*_data.js`'te ya da `{ willReadFrequently: true }` ile çizilir.
- `stage.readyToDraw(ms)`: kademe değişti ve ısıtma bitmeden göze girildiyse giriş hazırlığı eksik gölgelendiricileri ilk çizimden önce arka planda derletir.
- sky.js yansıma haritasını kareye bir parça düşecek biçimde süzer (`filterStep`); three'nin tek seferlik `fromCubemap`'i oyun sırasında çağrılmaz.
- `stage.compiled()`: derlenen gölgelendiriciler ekran kartında hazır olana kadar bekler. `ground.heightTex`: zeminin yükseklik dokusu (R metre, G engel örtüsü), flora.js de bunu okur.
- Kare ve paket yolunda `Math.hypot` yerine `mathpool.js → hypot`; `Map`/`Set` üstünde `for…of` yerine düz liste (ikisi de her çağrıda bellek ayırır).
- Kalabalık çizen modül neyin görüneceğini `cull.js`'e sorar: `cull.set(n)` init'te bir kez, `set.put(…)` yer değişince, `cull.test(ctx, set, n, uzak)` her kare, sonra `set.vis[i]` / `set.dist[i]`.
  Her kare değişen yeri `set.data`'ya doğrudan yaz (kesirli değiştirge bellek ayırır). Gölgesi kadraja düşebilen nesnede `{ frustum: false }`.

## 13. Savaş alanı, kan ve kopan baş
- `props.js`: bütün parçalar tek `BatchedMesh`'tir. Hiçbiri engel değildir (sunucu bilmez); tek istisna `ctx.propTrees = [[x, z, yarıçap]…]`, asılı adam ağacının gövdesi (`motion.js` okur, yalnız komutana katıdır).
- `gore.js`: `ctx.gore.wound(x, y, z, yönX, yönZ, güç 0..1)` yara kanı, `ctx.gore.open(kayıt, yönX, yönZ)` boyun akışı. İki çizim çağrısı: damlalar ve yerdeki lekeler.
- Kan düzeyi `gore_level.js → level()`: 0 kapalı, 1 az, 2 tam (kayıt `kule_kan`; ayar menüsünde değişir; ilk açılışta dokunmatik cihazda 1, bilgisayarda 2). 0'da kan, baş kopması ve yerdeki ölü eşyaları yoktur; 1'de baş kopmaz. En yüksek doz `Tam`'dır, artırılmaz.
- Başın kopup kopmadığına sunucu karar verir: `server/heroes/behead.js → beheads(hedef, vuruş)`. `death` olayında `cut: 'head'`, vuruş yanıtının `hits[]` kaydında `cut`. Yalnız piyade; saplamada olmaz.
- `units.js` ölen piyadeyi yerde bırakır (`LIE_MAX`, `LIE_SEC`; güç kademesine göre azalır). `ctx.units.neckAt(kayıt, çıktı6)` kopan boynun dünya yeri ve yönüdür.
- Birlik örnek özniteliği `i2.w` bitleri: +512 başsız gövde, +1024 yalnız baş. Baş ayrı örnek olarak çizilir, gölgelendirici öteki kemikleri eler.

## 14. Son görüntü (`son.js`)
- `renderer.js` kurar ve sırayla çağırır (`stage.son`, `ctx.son`); yalnız en yüksek ekran kartı kademesinde çalışır. Katmanlar `ctx.son.ayar = { ao, uzak, hava }` ile kapanır.
- Uzak gölge (60 m) sahneye ikinci ışık EKLEMEZ: `sis[10]` gücüdür, bütün sisli malzemeler ortak uniform'dan okur. Bu haritaya çizilmeyecek hareketli ağ `ctx.son?.gezen.push(ağ)` ile bildirilir.
- `post` alanları: `huzme`, `alev` (sky.js), `ates` 8×4 (x, y, z, güç; structures.js), `alan`, `odak` (dalışın alan derinliği; dive.js), `golge`, `isik`, `kont`, `siyah` (havaya göre renk eğrisi; sky.js), `flash`, `fade`, `shock` (juice.js, vfx.js).
- Yüksek kademede en yakın 8, dengelide 3, en altta 0 ateş ışığı vardır; sayı kademe içinde değişmez (değişirse malzemeler yeniden derlenir). Menzil dışındaki piksel hesaplanmaz.
- Göz elleri dünyanın önüne sıkıştırılmış derinlikte çizilir; derinlik okuyan geçiş `DERIN → derin(z)` kullanır.

## 15. Birlik paketleri ve kuşbakışı
- `unit_*.kfp` ağları tek kaynaktır: kuşbakışı atlasları da bu paketten çizilir (`art/units/paket.py`). Asker değişirse atlas yeniden üretilir: `python art/build_assets.py units --only=soldier_blue,soldier_red,…` (Blender ile).
- Atlas mavi kumaşla çizilir, `TEAM_COLOR_FS` (`scene/base.js`) sahibinin rengine boyar. Boyutlar ve çapalar `manifest.json`'dadır, koda yazılmaz.
- Ek klipler (paketinde yoksa atlanır): `attack2`, `attack3`, `guard`, `charge`, `roar`, `stun`, `idle2`, `death2`, `death3`, `death4`, atlıda `skill`, kurtta `howl`, `sniff`, `trapped`.
- Göz elleri `art/fp/export_viewmodel.py` ile üretilir; içinde 10 yetenek klibi vardır (`ability_contract.js → CLIPS`). Betik değişirse klip adları, süreleri ve vuruş kareleri aynı kalmalıdır.
