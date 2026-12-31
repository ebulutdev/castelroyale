# Asker animasyonları — 8 ajanlık tur (31 Aralık 2026)

Kullanıcının isteği: askerler birbirinden kopuk, bağımsız duruyor; **yürüyüş, hızlanış, saldırı animasyonları ve efektleri** kuşbakışında da komutan gözünde de belirgin biçimde daha iyi olacak. Hedef ekran kartı 5070 Ti: en yüksek kademe cömert olabilir, alt kademeler (denge, eko, telefon) yavaşlamaz.

## 1. Kurallar
- `CLAUDE.md`, `client/js/fp/SOZLESME.md` §1, 3, 12-15 ve `AGENTS_CONTRACT.md` "Görsel tur" geçerlidir. Motor değişmez: three.js + Phaser + Blender (`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`).
- Yalnız kendi dosyana yaz (§2). Başka dosyada değişiklik gerekiyorsa yapma, son raporunda satırıyla yaz. Çalışma ağacında kullanıcının commit edilmemiş işi var: `git checkout/stash/reset/commit/push` yok, alan dışı biçimlendirme yok.
- Oyun dengesi değişmez: hız, hasar, menzil, vuruş zamanı aynı kalır. Darbe karesi sunucunun vurduğu ana oturmaya devam eder.
- Kare döngüsünde bellek ayrılmaz. Kan dozu artmaz. Neon, düz çember, büyü gibi parlama istenmiyor: toz, çim, çelik, kumaş, ağırlık.
- Geçici işin yeri `art/_tmp/anim8/<no>/`. `client/assets/` altına yalnız orkestratör yazar.
- **Ağır iş sırayla:** maç/Chrome `node art/_tmp/anim8/kos.mjs mac node betik.mjs`, Blender `node art/_tmp/anim8/kos.mjs blender "<blender.exe>" -b …`. Kilitsiz Chrome ya da Blender başlatma (31 GB belleğin 12'si boş, ekran kartının yarısı dolu). Cycles ile büyük çizim yapma.
- **Yavaş komut kısaltılır, denetim azaltılmaz:** birbirine bağlı olmayan parçalar aynı çağrıda yan yana koşar; yazdığın ölçüm betiği ~1 dakikada biter. Yeni betik önce tek örnekte denenir. Test: `node --test server/test/<dosya>.test.js`.
- Kendi açtığın süreci kapat; 3000 numaralı kapı kullanıcının sunucusudur, dokunma. Senin kapın `418<no>`.
- Maç kurmak: `art/_tmp/fpdev/match.mjs` (kullanımı başında). Görüntü şartsa yalnız ilgili bölge, küçük boyda.
- Hata çıkarsa sormadan, uzatmadan düzelt. "Daha iyisini yapmadan geçme": eskiyle yan yana bakıp belirgin iyileşme görmeden bitti deme. Eski hâl: `C:/Users/pc/AppData/Local/Temp/claude/s/303241040397/scratchpad/once/`.

## 2. Dosya sahipliği
| No | İş | Dosyalar |
|---|---|---|
| 1 | Piyade yürüyüş, tempo, koşu, kalkış, duruş, bekleyiş klipleri | `art/gorsel/klipler.py`, `hareket.py`, `art/fp/klip_yenile.py`, `export_infantry.py` |
| 2 | Piyade savaş klipleri | `art/gorsel/klip_savas.py` |
| 3 | At, binici ve kurt klipleri | `art/gorsel/klip_at.py`, `kurt.py` (yalnız klipler) |
| 4 | Göz modunun hareket motoru | `client/js/fp/units.js` |
| 5 | Göz modunun iskelet gölgelendiricisi, üniforma | `client/js/fp/units_mat.js`, `renderer.js` (yalnız birlik mesafeleri) |
| 6 | Birlik ritmi ve dizilişte ortak yön | `client/js/ritim.js`, `server/blitz.js` (yalnız bakış yönü), `server/test/ritim.test.js` |
| 7 | Kuşbakışı hareketi ve atlas düzeni | `client/js/scene.js`, `scene/units.js`, `scene/combat.js`, `unitfx.js`, `art/units/paket.py`, `art/units/render.py` |
| 8 | Adım, koşu, savuruş ve darbe efektleri (iki bakış) | `client/js/fp/vfx.js`, `vfx_mat.js`, `vfx_data.js`, `juice.js`, `worldfx.js`, `battlefeel.js` |

## 3. Arayüzler
**Klipler.** Var olan klip adı, `hit` oranı ve vuruş süresi değişmez. Yeni klipler; paketinde yoksa istemci eski yolu kullanır:
| Klip | Tür | Anlam |
|---|---|---|
| `trot` | piyade, döngü | 1,5-2,1 m/sn tempolu yürüyüş; `speed.trot` pakete yazılır (oyun ölçeğinde m/sn, öteki `speed` gibi) |
| `start` | piyade, at; tek, 0,40-0,50 sn | `idle` u=0'dan `run` u=0'a: ağırlık öne düşer, ilk güçlü itiş |
| `stop` | piyade, at; tek, 0,45-0,60 sn | `run` u=0'dan `idle` u=0'a: topukla fren, gövde geri, yerleşme |
| `attackrun` | kılıçlı, paladin, atlı; tek, `hit` .5 | koşarken savuruş: bacaklar koşuyu sürdürür (bir çevrim `run`, u=0'da başlar ve biter) |
| `attack_f` `_b` `_l` `_r` (kılıçlı ve paladinde `attack2`, `attack3` için de) | kılıçlı, paladin, atlı; `attack` ile aynı kare, süre, `hit` | itilirken vuruş: üst gövde birebir aynı, ayaklar ileri, geri, askerin soluna, sağına adımlar. Başlıktaki `itis`: ayağın yerde kaldığı itilme hızı (oyun m/sn). Gözde yerinde vuruşla itilme hızı oranında karışır (`fp/units.js` → `itil`), kuşbakışında 0,5 m/sn üstünde onun yerine oynar (`scene/units.js` → `itilen`, üçüncü sayfa `_adim`) |
| `block` | kılıçlı, paladin; tek, 0,45 sn | darbeyi kalkanla karşılar, dizler çöker, gardına döner |
| `hurt2` | piyade; tek, `hurt` süresi | öteki yandan yara |
Tek seferlik klipler `idle`'dan başlar ve ona döner (yukarıda başka denmiyorsa); döngülerde ilk ve son kare arasında sıçrama olmaz, basan ayak kaymaz (`BOY`). Kare sayısı artabilir (döngü ≤ 32, tek ≤ 36).
Deneme paketi: `klip_yenile.py -- tur=soldier cikti=art/_tmp/anim8/<no>/paket`.

**Gövde ekleri** (`units.js` yazar, `units_mat.js` okur; öznitelik `i4`, bugün hep 0, yuvası hazır): `x` öne yatma (rad, + ileri), `y` yana yatma (rad, + kendi sağına), `z` baş ve omuz bakışı (rad, + kendi soluna, ±0,9), `w` darbe sarsıntısı (0..1). Sıfırken görüntü bugünküyle aynıdır. Ayaklar yerde kalır, ek bel üstünde büyür; ölü bedende ve kopan başta 0'dır.

**Ritim** (`client/js/ritim.js`, `ritimKur()`; yer tutucu hazır, imzalar değişmez, iki bakış kendi kopyasını kurar). Her kare (ya da pakette bir):
`basla(now)` → her canlı asker için `ekle(id, sahip, sq, tur, x, y, vx, vy, yon, adim, evre)` (`adim`: `''|'walk'|'trot'|'run'`) → `bitir()`. Sonra
`evre(id, evre, dt)` düzeltilmiş adım evresi (aynı birlik uygun adım; yumuşak çekilir, sıçramaz) · `yon(id, yon)` duran askerin görünen yönü (birliğin ortak yönü; dövüşen ve yürüyende değişmez) · `bekle(id)` bekleyiş evresi 0..1 (birlik içinde yakın) · `dalga(id)` 0..1, nara ve bekleyiş çeşidinin sırada yayılması. Ayırma yok, 400 askerde kare başına ≤ 0,15 ms.
Aynı ritim robotik kopya demek değildir: aralarında küçük (±%4 evre, birkaç derece) pay kalır.

**Efekt kancaları.** Göz: `units.js` ayak bastığında `ctx.vfx?.adim?.(kayit, ayak /*0 sol,1 sağ*/, guc /*0..1*/)` (25 m içi; `stop` freninde güç 1), savuruşta her kare `ctx.vfx?.savur?.(kayit, uc6 /*namlu dibi xyz, ucu xyz, dünya*/, hiz01)` (18 m içi). Hazır dizi verilir, saklanmaz.
Kuşbakışı: `scene.js` ayak bastığında `this._adimFx?.(u, ayak, guc)`; `worldfx.js`/`battlefeel.js` sahneye bu işlevi kurar.

**Üniforma.** Aynı sahibin aynı türü tek tip giyinir: gövde, silah ve kalkan birlikte aynıdır; yalnız miğferde ve yıpranmada küçük fark kalır (en çok ~%15'i ikinci miğfer).

## 4. Rapor
En çok 15 satır: ne değişti (dosya), neyle denetlendi (sayı), başka ajanın dosyasında gereken satır, bitmeyen iş. Kayıt dökümü yok.
