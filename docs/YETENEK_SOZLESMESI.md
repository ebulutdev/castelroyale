# Komutan yetenekleri: ortak sözleşme

8 yetenek: 5 yenilenen, 2 yeni, 1 ulti. Üslup "fiziksel epik": her ışık bir darbeden doğar, büyücü sembolü yok; vuruş ilk 0,35 sn parlak, sonra yanık toprak, duman, ezik ot.
Kod kuralları: `client/js/fp/SOZLESME.md` §1, §2, §5, §12 geçerlidir (karede bellek ayırma yok, oyun saati durmaz, yorumlar ve yazılar Türkçe).
Bu dosya ile görev metni çelişirse bu dosya geçerlidir.

## 1. Çalışma kuralları (hepsi için)
- Klasör: `C:/Users/pc/OneDrive/Desktop/firstgame`, dal `map`. Yalnız kartındaki dosyalara yaz. Başka dosyada değişiklik gerekiyorsa `docs/CAKISMA_RAPORU.md`'ye `[TALEP]` satırı ekle.
- Yasak: `git commit/stash/checkout/restore/reset/push`, dal değiştirme, `art/_tmp/gorsel/` içine yazma ya da `cd`, `AJAN_PROMPTU.md` ve `art/trailer/` dosyaları, başkasının sürecini kapatma, port 3000. Yalnız kendi açtığın süreci, kimliğiyle kapat.
- Aynı klasörde başka ajanlar da yazıyor: dosyanı düzenlemeden önce yeniden oku, bütün dosyayı baştan yazma (yeni dosyan hariç). `npm run check` başkasının yarım işinden düşebilir; yalnız kendi dosyalarının hatasından sorumlusun.
- Uzun çıktı `logs/ajan_<no>.log`'a. Geçici betik ve görüntü `art/_tmp/yetenek/a<no>/` (git dışı). Sunucun gerekiyorsa `PORT=31<no iki hane>`.
- Tarayıcılı deneme ağırdır: aynı anda bir kişi. Önce `mkdir logs/tarayici.kilit` (olmazsa 20 sn bekle, yeniden dene; 10 dakikadan eskiyse sahibi ölmüştür, al), iş bitince `rmdir`. Bir deneme yaklaşık 1 dakikayı geçmesin. Hazır örnekler: `art/_tmp/fpdev/g1/{goz,rts,dovus}.mjs`, `art/_tmp/fpdev/g3/*.mjs`. Kare süresi ölçme: onu Tester 2 yapar.
- Bütün kod tabanını okuma: kendi dosyaların, bu sözleşme, `client/js/fp/ability_contract.js`; ötekine `grep` ve satır aralığı.
- Bitince en çok 10 satır rapor: ne yapıldı, ne denendi (gerçek sonuç), ne eksik. Denemediğini denedim diye yazma.

## 2. Kimlikler
`warcry` Aslan Narası (Q) · `shieldwall` Kalkan Duvarı (E) · `quake` Yer Sarsan Darbe (R) · `rally` Hücum Borusu (F) · `breach` Yarma Hücumu (G) · `spear` Gök Mızrağı (V, 1. yan fare; kuşbakışı J) · `banner` Sancak (Z, 2. yan fare; kuşbakışı K) · `doom` Kıyamet Darbesi (X; kuşbakışı U).
Eski beş kimlik DEĞİŞMEZ. Adlar, tuşlar, klipler: `ability_contract.js` (dondurulmuş, değiştirme).

## 3. Ölçü
1 m = yatayda 13,5765, dikeyde 9,6 mantıksal birim (`LX`, `LY`). Yeni alanlar yerde tam dairedir: `hypot(dx/LX, dy/LY) <= m`. `quake.radius = 62` (yatay birim, 4,57 m) bu kuralı zaten uygular ve öyle kalır; `warcry`, `shieldwall`, `rally` yarıçapları bugünkü gibi kalır.
`breach` ve `spear` menzili metredir ve her yönde eşittir: `rangeM`. `breach` artık `range`/`speed` değil `rangeM: 13`, `speedM: 26` taşır (süre her yönde 0,5 sn). Yön metre uzayında birim vektördür.

## 4. Kurallar (server/heroes/commander.js → istemciye `store.config.heroAbilities.commander` olarak gider)
Ortak alanlar: `type, label, desc, cd, wind (sn), castLock (sn), unstoppable?, instant?, telegraph? ('ring'|'lane'), aim? ('dir'|'target')`.

| id | cd | wind | castLock | öteki |
|---|---|---|---|---|
| warcry | 40 | 0.2 | 0.35 | instant; dur 4.5, killSec 0.5, durMax 7.5; öteki değerler bugünkü |
| shieldwall | 45 | 0.15 | 0.3 | instant; değerler bugünkü |
| quake | 34 | 0.35 | 0.55 | unstoppable; telegraph ring; radius 62; radiusIn 31.2 (2,3 m): dmgMult 1.0, dışında dmgOut 0.7; struct 0.35; stagger 1.0; knock bugünkü |
| rally | 22 | 0.25 | 0.4 | instant; firstHit 1.35: boruyu duyan askerin bu emirdeki ilk vuruşu; öteki değerler bugünkü |
| breach | 28 | 0.1 | 0.6 | instant; aim dir; rangeM 13, speedM 26; width, dmgMult 1.4, knock, stagger bugünkü |
| spear | 30 | 0.3 | 0.45 | aim dir; telegraph lane; rangeM 20; widthM 0.9; dmg 85 (SABİT, kale seviyesiyle büyümez), pierce 0.8, dmgMin 45; blastM 2.6, blastDmg 48; stagger 0.6; struct 0.15; holdMax 4; aimSpeed 0.5 |
| banner | 60 | 0.3 | 0.5 | radiusM 5, dur 10, heal 0.02 (en yüksek canın/sn), dmgTaken 0.85; yıkılmaz; çarpan etkisi kalkan duvarıyla çarpılmaz, güçlüsü sayılır |
| doom | 0 | 1.1 | 1.5 | ult: 100; unstoppable; telegraph ring; radiiM [3.5, 7, 10]; dmgMults [2.2, 1.4, 0.8]; staggers [1.6, 1.2, 0.8]; struct 0.8; step 0.17; brake 0.15 |

- Hasar indirimi yok. `quake` ve `doom` hazırlığında komutan sersemletilemez ve itilemez; yalnız ölüm keser. `spear` (nişan dahil) ve `banner` ölüm ya da sersemletmeyle kesilir, sonra `cd = 5`.
- Tek isabet: bir hedef mızrağın hattından ve patlamasından yalnız yüksek olanı; ultide yalnız içinde durduğu halkadan; bir yapı/in her yetenekten bir kez.
- Rakip komutan en çok 0,8 sn sersemler, 2 sn içinde yeniden sersemletilemez (`fpStunAt`).
- Başka yetenek `castLock` bitmeden başlamaz; son 0,4 sn'de gelen istek saklanır, kilit açılınca işler (tek yuva).
- `instant` yetenekler istek gelir gelmez işler; `wind` onlarda yalnız görüntüdür.
- Ötekilerde sunucu beklemesi `max(0, wind - min(0.1, gecikme + 0.05))`; gecikme = `u.ctl.lag / 1000` (yalnız gözle sürülen komutanda, kuşbakışı ve botta 0). `timeScale`'e uy.
- Ulti puanı 100'de harcanır ve VURUŞTA sıfırlanır; hazırlıkta ölünce yalnız ölüm cezası işler. Puan (Tester 1 ölçümünden sonra düşürüldü): rakip komutan 12, komutanın kendi devirdiği asker 2, savuşturma 2, komutanın 15 m yakınında dost askerin devirdiği 0.5, komutanın kalkanında ya da duvarında kesilen darbe/ok 0.5 (bir duvardan en çok 10), savaşta geçen saniye 0.25 (savaş: son 4 sn'de vurdu ya da vuruldu). Ölünce puan ×0.85. Kurtlar puan vermez.

## 5. Sunucu iç arayüzü (Ajan 1 yazar, Ajan 2 çağırır) — `server/heroes/index.js` dışa açar
- `tickSkills(c, dt)`: her tik bir kez, birim döngüsünden ÖNCE. Kuyruk (vuruş, dalga), sancak iyileştirmesi, savaş saniyesi, saklı istek.
- `tickCast(c, u, st, dt)` → true: komutan hazırlıkta yerinde durur, bu tikin yapay zekâsı/yürüyüşü atlanır (`doom`'da ilk `brake` sn yavaşlayarak durur). Yalnız kuşbakışı komutanı için; gözle sürülende kilidi `control.js → tickControl` uygular.
- `guardDamage(c, u, dmg, isRanged)`: duvar + sancak (bugünkü `wallDamage` yerine; `wallDamage` adı da kalır).
- `strikeMult(c, attacker)`: borunun ilk vuruşu; çağrıldığında harcar (yalnız gerçek vuruşta, `_applyUnitDamage` / yapı hasarı başında, `attacker` komutan değilse).
- `onKill(c, attacker, target)`: `_applyUnitDamage` ölüm dalında, `stats.onUnitDeath`'ten sonra.
- `heroSummary` ekleri: `ult` (tam sayı 0..100), `std: { x, y, r, until } | null` (dikili sancak; x, y mantıksal; r metre; until oyun saati). Fark paketinde boşuna değişmesin diye kalan süre değil bitiş yollanır.
- Birim alanları: `u.cast` (hazırlık), `u.ralHit`, `u.wallBy`, `u.stdBy`; `_createUnit` sıfırlar (Ajan 2, blitz.js:864 çevresi).
- Botlar: karar `abilities.js → botAbilities` (Ajan 1). Mızrak: hatta en az 2 okçu/asker; sancak: 6+ dost, 3+ darbe yiyen; ulti: 7 m içinde 5+ düşman.

## 6. Ağ
İstek `continent:heroAbility` `{ ability, wx?, wy?, phase? }`, yanıt `{ ok, ability, cd, ms }` (ms: vuruşa kalan gerçek süre) ya da `{ error }`.
Mızrak: basınca `phase: 'aim'` → `{ ok, hold: 1 }`; bırakınca `phase: 'throw'` + `wx, wy`; vazgeçince `phase: 'cancel'` (bekleme başlamaz). Atış `max(aim + wind - indirim, bırakış + 0.2)` anında. `phase` yoksa aim+throw birliktedir (kuşbakışı, bot).

Olaylar (`_pushEvent(ev, true)`, konumlar mantıksal, bir ondalık; istemcide `on('event', ev)`):
| type | alanlar | ne zaman |
|---|---|---|
| `cast` | unitId, ownerId, ab, x, y, fx, fy, ms, rm (m; doom'da 10), lm (m, yalnız spear) | hazırlık başladı (quake, spear atışı, banner, doom): rakibin tehlike sınırı |
| `castEnd` | unitId, ab, why: 'dead' ya da 'stun' | hazırlık kesildi |
| `warcry`, `shieldwall`, `rally`, `breach`, `quake` | bugünkü alanlar | etki / vuruş anı |
| `spear` | unitId, ownerId, x, y, fx, fy, tx, ty, rm | mızrak saplandı (tx, ty) |
| `banner` | unitId, ownerId, x, y, rm, dur | dikildi |
| `doom` | unitId, ownerId, x, y, rm: [3.5, 7, 10] | birinci dalga; ötekileri istemci 0,17 sn arayla çizer, sunucu en yakın tikte vurur |
`fx, fy` mantıksal uzayda birim vektör (bugünkü `breach` gibi).

## 7. İstemci iç olayları (`state.js → emit/on`)
- `ability({ id })`: basıldığı kare (yayan skills.js) → his başlar (el, at, nefes, toz). Mızrakta nişan başlar.
- `abilityThrow({ id: 'spear' })`: mızrak bırakıldı (skills.js).
- Düşman mızrağı bize değdiğinde (sunucudaki yerimiz hatta ya da patlamada) yıldırım önümüze de düşer: mızrak deldiğinin ötesine, çoğu kez arkamıza saplanır (vfx.js → `jolt`). Patlama zaten görüşteyse yalnız eldeki mızrakta kıvılcım gezer.
- `denied(neden, id)`: ret ya da vazgeçme; id doluysa o yeteneğin hissi geri alınır (bugünkü).
- `strike({ id, x, z, fx, fz, r })`: KENDİ vuruşumuz oynadı (yayan yalnız vfx.js). An = `max(basış + wind, sunucu olayı)`. Nesne yeniden kullanılır. Dinleyen: viewmodel, juice, audio, hud, motion.
- `castCancel({ id })`: kendi hazırlığımız kesildi (vfx.js, `castEnd` gelince).
- `kalkan({ tur, x, y, z, k, own })`: Kalkan Duvarı'nın görünen anları (yayan vfx_kalkan.js; dinleyen audio.js). `tur`: `vur` kalkan yere indi · `ok` ok karşılandı · `darbe` yakın vuruş karşılandı · `sok` duvar söküldü (yer = duvarın ortası). `k` güç (1 olağan), `own` komutanın kendi kalkanı. Nesne yeniden kullanılır.
- `isaret({ tur, x, y, z, k })`: nişan sesleri (yayan vfx_isaret.js; dinleyen audio.js). `tur`: `nisan` hat açıldı · `muhur` yeni bir düşman mühürlendi · `vazgec` nişan bırakıldı. Nesne yeniden kullanılır.
- Başkasının yeteneğini herkes ham `event`'ten dinler; `ev.unitId === fp.heroId` olanı `strike`'a bırakır (yarma dalışı hariç).
- `fp.c.cast` (yazan skills.js; `struck` vfx.js), `fp.c.ult`, `fp.in.aimHeld` → `state.js`'te kurulu.
- El tepede en çok `APEX_HOLD` bekler; onay yoksa hafif tozla iner, çatlak onay gelince açılır. `castCancel` geldiyse çatlak çizilmez.

## 8. Görüntü arayüzleri
**vfx_mat.js** (Ajan 4 yazar, Ajan 3 kullanır):
```js
export async function createFx(ctx, load)   // load: vfx.js'in verdiği { atlas, crack, props } (yoksa null: kodla çizilen yedek)
→ { group, ground(kind, o) → slot, air(kind, o) → slot, smoke(kind, o), prop(kind, o) → slot, move(slot, o), kill(slot), killAll(),
    update(ctx), show(on) /* ısıtma: her türden birini gizli çizdirir */, dispose(), calls /* sayı */ }
ground: 'crack' 'ring' 'teleFriend' 'teleFoe' 'laneFriend' 'laneFoe' 'standard' 'trail'      // yere oturur
air:    'sound' 'shield' 'pillar' 'cone' 'bolt' 'streak'
smoke:  'smoke' 'fire' 'dust'
prop:   'rock' 'spear' 'banner'
o = { x, y, z, r, len, fx, fz, vx, vy, vz, size, life, delay, color, heat, glow, k, seed }     // çağıranın TEK, yeniden kullanılan nesnesi; alanlar kopyalanır
```
Yeni çizim çağrısı toplamı en çok 4: zemin (örneklenmiş ızgara, yükseklik köşe gölgelendiricisinde `ctx.ground.heightTex`'ten; flora.js örnektir), hava, duman (1200 yuva), nesne. Duman kameraya 1,5 m kala saydamlaşır, 0,5 m'de köşe gölgelendiricisinde atılır; yakında en çok 12 büyük duman.
Tehlike sınırı: dost düz altın, düşman kırmızı ve içe dönük dişli.
**juice.js** adlandırılmış dışa açılanlar (Ajan 5): `fxShake(k)` kısa sert, `fxRumble(k, sn)` derin yavaş, `fxKick(pitch, fov)`, `fxSparks(kind, x, y, z, dx, dy, dz, n, power)`, `fxPuffs(kind, x, y, z, n, r, up, size)`, `fxChips(x, y, z, dx, dz, n, size, power)`; kind: 'spark' 'steel' 'dust' 'frost'. Hareketi azalt: sarsıntı 1/3.
**renderer.js → ctx.post** (Ajan 5 ekler, vfx.js yazar): `flash` 0..1, `fade` 0..1 (renk solması ve kararma), `shock` 0..1 (0 = kapalı), `shockR` 0..1 (ekrandaki yarıçap), `shockX`, `shockY` (ekran merkezi 0..1). Yeni geçiş ve tampon yok; hepsi 0'ken maliyet yok; LITE'ta shock yok.
`post.fade` sürerken vfx_mat.js ve vfx_esya.js korun doygunluğunu artırır (dünya solar, kor kızıl kalır); `fade` en çok 0,36.
**Varlıklar** (Ajan 7): `client/assets/fp/vfx_atlas.webp` 1024², 8×8 kare, R duman, G ateş, B toz · `vfx_crack.webp` 512², R çatlak derinliği, G merkezden açılma sırası (0 merkez, 1 uç), B yanık lekesi · `vfx_esya.kfp` + `vfx_esya_base.webp` (2048², takım rengi nötr gri), `_nrm` (2048²), `_orm` (1024², R kapanma, G pürüz, B metal), `_maske` (1024², R takım rengi, G kızaran yer): ağlar `kalkan`, `buyuk` (komutanınki; arkası da boyalı), `ok`, `uc`, `nal`, `muhur`, `levha0..2`, `obek`, `flama`, `sancak`, `mizrak`, `tas0..2`; tek BatchedMesh, kullanım `vfx_esya.js` başında, kaynak `art/fp/export_vfx_esya.py` (`pack.js → loadPack`). Eski `vfx_props.kfp` artık yüklenmez · `client/assets/ui/ab_spear.webp`, `ab_banner.webp`, `ab_doom.webp` (var olan `ab_*.webp` ile aynı üslup ve boy). Dosya yoksa oyun yedekle çalışır, hata vermez.
**El klipleri** (Ajan 6): adlar `ability_contract.js → CLIPS`; `hit` anı = `wind`.

## 9. Bütçe
Çizim çağrısı +4 (toplam 9) · işlemci +0,5 ms/kare · ekran kartı ulti anında +1,5 ms (hava bükülmesi 0,3 ms) · efekt dokusu +8 MB · karede sıfır bellek · yetenek basınca 40 ms üstü kare yok · sunucu tiki ort ≤ 8 ms.
Kademe: high %100 · balanced %75 · eco %45, bükülme yok, duman 32 kare · `quality.min` %25, bugünkü lekeler. Tehlike sınırı, halka ve vuruş her kademede görünür. Aynı anda çok ultide tam gösterim kameraya en yakın 2'sine.
