# AGENTS_CONTRACT — 24 geliştirme + 6 tester ajanı

Kule İttifakı: izometrik gerçek zamanlı strateji (Phaser 3, kuşbakışı = **RTS**) + Baş Komutan Gözü (three.js, birinci şahıs = **FPS**).
Bu dosya bütün ajanların ortak anlaşmasıdır. Göz modunun ayrıntı sözleşmesi [client/js/fp/SOZLESME.md](client/js/fp/SOZLESME.md) dosyasındadır
ve geçerlidir; yalnız dosya sahipliği (§9) ve tuşlar (§8) artık **buradan** okunur.

## 1. Kod haritası

| Yer | İçerik |
|---|---|
| `client/js/scene.js` + `client/js/scene/*.js` | RTS sahnesi. `scene.js` kurulum ve kare döngüsü; konu dosyaları `BlitzScene.prototype`'a eklenir, içlerinde `this` sahnedir |
| `client/js/main.js`, `heroBar.js`, `lobbyUi.js`, `ui/`, `index.html`, `style.css`, `lobby.css` | Menü, lobi, oyun arayüzü |
| `client/js/netState.js` | `continent:state` paketi → `store` |
| `client/js/fp/*.js`, `client/css/fp.css` | FPS modu (her modül `{ name, init, enter, warm, onState, update, exit, dispose }`) |
| `server/blitz.js` | Maç simülasyonu (yetkili). `server/snapshot.js` yayın, `server/net_config.js` tik ve ağ ayarları |
| `server/heroes/` | Komutan: `commander.js` tanım, `abilities.js` yetenek, `control.js` FPS hareketi, `fp_combat.js` hasar, `hitscan.js` vuruş tespiti, `fp_crowd.js` kalabalık |
| `server/unit_mechanics.js`, `economy_config.js`, `navgrid.js`, `lobby.js` | Birim kuralları, ekonomi, yol bulma, lobi |
| `art/` | Blender betikleri (bpy). `art/fp/` 3B dışa aktarma, `art/world/` harita/yapı, `art/units/` askerler |

Düz ES modülü; paketleme yok. Gölgelendiriciler (GLSL) ilgili `.js` dosyasının içindedir.

## 2. Ortak arayüzler

Alan adları kesindir; ekleme gerekiyorsa sonucunda bildir, var olanın anlamını değiştirme.

```ts
// client/js/fp/state.js → fp.mode; tek kapı: enterFp() / exitFp(sebep)
type GameMode = 'RTS_MODE' | 'ENTERING_FPS' | 'COMMANDER_FPS_MODE';
interface GameModeState {
  mode: GameMode;
  heroId: number | null;      // yönetilen komutan
  // Çıkış AYNI karede biter; oyun saati, soket ve store.elapsed hiçbir geçişte durmaz.
  // Olay: on('mode', (yeni, eski) => …)
}
// fp.in.skill: SkillId | ''    bu karede basılan yetenek (Q E R F G); yalnız bir kare dolu. Tek okuyanı fp/skills.js: nişan alır, yollar, beklemeyi tutar
// fp.c.cd[SkillId]             kalan bekleme (sn), her kare; yazan skills.js
// on('ability', ({ id }))      basıldığı karede, sunucuyu beklemeden. Efekt, ses, el hareketi buna bağlanır
// on('denied', (neden, id))    id yalnız sunucu reddettiyse doludur: o yeteneğin öngörülen hareketi geri alınır. 'order': ordu emri verilemedi
// fp.in.orderEdge: ArmyOrder | ''    bu karede basılan ordu emri (C, 1–7) · fp.in.filterCycleEdge: T · fp.in.mapEdge: M (bütün harita) · fp.in.tactical: Tab imleci açık (input.js yazar, hud.js okur)
// fp.env (yazan sky.js): { season, night, snow, rain, wind, storm, cover }    storm: tipi, cover: birikmiş kar (0..1)

// Komutan yetenekleri: RTS ve FPS aynı olayı yollar, sunucu doğrular
type SkillId = 'warcry' | 'shieldwall' | 'quake' | 'rally' | 'breach';
interface SkillPayload { ability: SkillId; wx?: number; wy?: number }           // → socket 'continent:heroAbility' (konum/yön: mantıksal birim)
interface SkillAck { ok?: true; ability?: SkillId; cd?: number; count?: number; error?: string }
interface SkillEvent { type: SkillId; ownerId; unitId; x; y; r?: number; dur?: number; fx?: number; fy?: number }   // continent:state.events
// rally ayrıca: tx, ty (gidilen yer) · tk: 'u' birim, 's' yapı, 'd' in, '' boş yer · ti: hedef kimliği
// r mantıksal birimdir; yalnız quake'te yerde dairedir (metre = r / 13,58, iki eksende de). Ad ve açıklama: config…[id].label, .desc
// Ayar (store.config.heroAbilities.commander[id]): { type, label, desc, cd, dur?, radius?, … }. Bekleme: players[id].heroes.commander

// Komutanın kendi ordusuna FPS'ten verdiği emir (server/heroes/fp_orders.js). Son emir geçerlidir: emir borunun koşusunu, boru takibi bitirir
type ArmyOrder = 'follow' | 'behind' | 'flank' | 'surround' | 'charge' | 'hold' | 'retreat' | 'reform';
interface OrderPayload { order: ArmyOrder; filter: 'all'|'infantry'|'archer'|'cavalry'; x; y; fx; fy; on?: boolean }   // → socket 'continent:heroOrder' (en çok 8/sn); on: takibi aç/kapat, yoksa değiştirir
interface OrderAck { ok?: true; order; filter; count; label; following?: boolean; mode?; x; y; error?: string }            // istemci olayı: on('armyOrder', { order, filter, count, following, x, y })

// Sunucunun yayınladığı birim (snapshot.js → _serializeUnits). Kısa adlar ağ içindir
interface UnitRenderState {
  id; o: ownerId; t: 'soldier'|'archer'|'paladin'|'knight'|'commander'|'wolf'|'wolf_alpha';
  x; y; fx; fy; hp; mhp; s: state; sq; st: 'd'|'r'|'a'; z: zoneId; vl: vetLvl;
  hr?: 1; cr?: 1;             // kahraman · nara etkisinde
  sw?: 1; br?: 1; ral?: 1;    // YENİ: kalkan duvarında · hücum karşılama (brace) duruşunda · boruyla kilitli
  fl?: 1;                     // komutanını takip ediyor (fp_orders.js → u.followHero)
  fp?: 1; stm?; bl?: 1; pn?; sg?: 1;  // komutan gözü (yönetilen komutan); sg: sersem, yürüyemez
  fm: 0|1; wk: 0|1; hs;       // zorunlu yürüyüş · kış hastası · iyileşme durumu
}
// br'yi yakan u.braceUntil'i daha kimse yazmıyor (Ajan 4). Yeni alan tek yere yazılır: snapshot.js → UNIT_FIELDS (yönetilen komutanınki control.js → FIELDS);
// istemci adları tam paketten öğrenir, netState.js değişmez. undefined dönen alan pakete girmez.

// server/net_config.js
interface NetworkTickConfig {
  tickMs: number; calmBroadcastTicks: number; combatBroadcastTicks: number;
  delta: boolean;             // false = hep tam paket
  maxQueued: number;          // soketin kuyruğunda bundan çok paket varsa yayın atlanır, hat açılınca tam paket gider
  maxRewindMs: number;        // vuruş tespitinde en çok bu kadar geriye bakılır
  // Fark paketi: { continentId, seq, base, u, ur, s, sr, sa, p, pr, wd, … } (biçimi snapshot.js'in başında).
  // İstemci netState.receiveState(paket, soket) ile TAM duruma açar; store.* ve fp modüllerinin gördüğü biçim değişmez.
  // Taban kaçırılırsa istemci 'continent:resync' yollar, tam paket gelir.
}

// server/heroes/control.js — konum geçmişi (vuruş tespiti için). out yeniden kullanılır, ayırma yok
posAt(c, unit, msAgo, out);   // birimin msAgo önceki yeri → out.x, out.y; geçmiş yoksa şimdiki yeri
seenAt(c, hero, other, out);  // other'ın, komutanı süren oyuncunun EKRANINDA durduğu yer (heroInput'taki s, a alanlarından; en çok maxRewindMs)
```

Yeni savaş olayları (sunucu → istemci, `events[]`): `shieldwall`, `quake`, `rally` (yukarıdaki SkillEvent) · `brace {unitId, targetId, x, y}` ·
`arrowBlock {unitId, x, y}` · `volley {ownerId, x0, y0, x1, y1, n}` · `riposte {unitId, x, y}` · `fpOrder {ownerId, order, following?, filter, count, x, y}` (istemcide henüz okuyanı yok) ·
`windup {unitId, targetId, ms}` (yönetilen komutana saldıran; ms: darbeye kalan gerçek süre, 0 = saldırı bozuldu). Bilinmeyen olay türü istemcide sessizce atlanır.

### Yetenekler ve tuşlar
| Yetenek | Kimlik | FPS | RTS |
|---|---|---|---|
| Savaş Narası (moral: hız + saldırı hızı) | `warcry` | Q | F |
| Kalkan Duvarı (yakındaki dostlar korunur) | `shieldwall` | E | H |
| Yer Sarsan Darbe (çevreye hasar, savurma) | `quake` | R | T |
| Hücum Borusu (yakındaki dostlar nişan alınan hedefe) | `rally` | F | Y |
| Yarma Hücumu | `breach` | G | G |

Ordu emirleri (yalnız FPS; `continent:heroOrder`): C beni takip et (aç/kapat) · 1 arkama diz · 2 yanıma diz · 3 yanıma çağır · 4 hücum · 5 mevzi tut · 6 üsse çekil · 7 saf hizala
(sayı takımı da olur) · T emri alacak sınıf (tümü, piyade, okçu, atlı) · Tab imleç: komutan gözünden çıkmadan emir, sınıf ve yetenek düğmelerine tıklanır.

FPS diğer: fare bakış · WASD/oklar yürü · Shift koş (koşarken sol tık = omuz darbesi) · sol tık kombo · sağ tık kalkan/savuşturma · sağ basılı + sol = ağır vuruş ·
`[` `]` fare hızı · ESC kuşbakışı. **E artık çıkış değildir.** RTS'te dolu tuşlar: Esc Tab R B Space Q A X F G Z C V W S D 1–3; yenisini bunlardan seçme.

### Birim sınıfları (oyunda mızrakçı birimi yoktur, yeni birim EKLENMEZ)
| İstenen rol | Oyundaki birim |
|---|---|
| Piyade / mızrakçı (hücum karşılama, brace) | `soldier` Kılıçlı |
| Ağır zırhlı / kalkanlı (ok bloklama) | `paladin` Şövalye |
| Okçu (yaylım ateşi) | `archer` Okçu |
| Süvari (hücum darbesi) | `knight` Atlı |

## 3. Performans anayasası
1. `update` / `render` / paket yolunda **ayırma yok**: `new`, `{}`/`[]` sabiti, `map/filter/forEach/spread`, kapanış, metin birleştirme, `Math.hypot`. Geçici değer modül düzeyinde bir kez kurulur.
2. Mermi, ok, parçacık, kılıç izi, hasar yazısı, ses: **yalnız sabit boyutlu havuzdan** (`fp/mathpool.js → Pool`; RTS'te `worldfx.js → SlotPool`). Havuz doluysa en eskisi yeniden kullanılır.
3. DOM: karede `innerHTML` yok, ölçü okuma (`getBoundingClientRect`, `offset*`) yok; yalnız değişen değer yazılır; hareket `transform`/`opacity` ile.
4. Bütçe (1080p, RTX 5070 Ti, 8'li harita, 250+ birim): kare p99 ≤ 17,5 ms (60 Hz), ana iş parçacığı ≤ 5 ms/kare, geçişte 50 ms üstü kare yok, çöp toplama duraklaması ≤ 2 ms.
5. Sunucu tiki: ortalama ≤ 8 ms, en uzun ≤ 40 ms (300 birim).
6. Ağır hazırlık `jobs.js → compute()` ile ayrı iş parçacığında ya da `slicer()` ile dilimli. GPU nesnesi `dispose`'ta bırakılır; dinleyici eklendiği yerde kalkar.
7. Hit-stop, sarsıntı, yavaşlatma **yalnız yerel görüntüdedir**; saat ve sunucu asla durmaz.
8. Görsel dil: abartısız, ortaçağ/strateji, gerçekçi. Neon, dev parlama, çizgi film patlaması yok.

## 4. Çalışma kuralları
- **Yalnız kendi dosyanı yaz** (§5). Başka dosyada değişiklik gerekiyorsa yapma; sonucundaki `hooks` listesine `{ file, change, why }` olarak tam kod parçasıyla yaz. Dalga sonunda birleştirici uygular. Yeni dosyayı yalnız §5'te adın yazıyorsa ya da kendi modülünün parçasıysa aç.
- Dosyayı baştan yazma, cerrahi değişiklik yap (`Edit`). Çalışan davranışı bozma; var olanı yeniden kurma, üstüne ekle.
- **git'e dokunma** (commit, checkout, stash, reset, add yok). Push'u orkestratör yapar: sonucundaki `files` listesi neyse o gider. Listeye değiştirdiğin ve açtığın BÜTÜN dosyaları yaz.
- Bitirmeden: `npm run check` (kendi dosyalarında 0 hata), sunucuya dokunduysan ilgili testler. Yeni sunucu davranışı = yeni test.
- Kullanıcının dosyaları: `art/trailer/**`, `data/**`, `marketing/**` — dokunma. Testte `data/kule.db` kullanılmaz (`match.mjs` geçici veritabanı açar).
- Kod yorumu ve ekrandaki yazı Türkçe; kısa, net. Yorum "neden"i söyler.
- Denge değerini gerekçesiz değiştirme; değiştirdiysen eski/yeni değeri raporla.
- İkili varlık (webp, png, kfp): ajan başına toplam yeni/değişen ≤ 40 MB; kullanılmayan ara çıktı bırakma.
- Blender: `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P betik.py`. Ekran kartı ortaktır: önce küçük deneme (düşük örnek, tek kare), sonra tam çıktı. Siyah/boş kare denetimi zorunlu.

### Araçlar (git dışı, `art/_tmp/fpdev/`)
- `match.mjs`: gerçek botlu maç (sunucu + ekran kartlı Chrome). `startMatch({ port, mapSize, skip, size })`; baştaki açıklamayı oku. Örnekler: `bas/oyna.mjs` (FPS baştan sona), `bas/rts.mjs` ve `bas/sur.mjs` (RTS), `ajan14/kanit.mjs` (geçiş kanıtı).
- Portun: `42<ajan no>` (Ajan 7 → 4207, tester T1 → 4231…). Denemelerini `art/_tmp/fpdev/g<no>/` klasörüne koy. 4100 açık durur, kapatma. Kendi açtığın süreci kapat, başkasınınkine dokunma.
- Aynı anda 10+ ajan ekran kartını paylaşır: süre ölçümü gürültülüdür. İddia edeceğin kazancı aynı koşuda A/B ölç, en az 3 tekrar. Ölçüm betikleri ~1 dakikayı aşmasın.
- Gizli Chrome'da gerçek `requestPointerLock` kullanıcının faresini ele geçirir: sahte kilit kullan (örnek `ajan10/real.mjs`).
- `skip` sırasında krallık yıkılabilir: daha kısa `skip` dene. Komutanı yaşatmak için `m.srv('void (hero.maxHp = hero.hp = 6000)')`.

## 5. Dosya sahipliği
Kısaltma: `fp/` = `client/js/fp/`, `sc/` = `client/js/scene/`, `h/` = `server/heroes/`, `t/` = `server/test/`. `*` = o ön ekle başlayanlar.
Listede olmayan dosya o dalgada **donuktur**. Tabloyu push denetimi okur; değiştirme.

```sahiplik
DALGA 1
7  server/net_config.js server/snapshot.js server/index.js h/control.js client/js/netState.js fp/net.js t/fp_net.test.js t/fp_control.test.js t/snapshot.test.js
8  server/blitz.js server/navgrid.js server/lobby.js server/fog.js server/worldgen.js client/js/main.js client/js/store.js client/js/lobbyUi.js client/js/selection.js client/js/buildLimits.js client/js/tactics.js client/js/barriers.js client/js/config.js client/js/iso.js sc/select.js sc/build.js t/unit_orders.test.js t/borders.test.js t/zones.test.js t/traps.test.js t/match_flow.test.js t/lobby.test.js t/map_layouts.test.js t/formation_parity.test.js t/rts_bugs.test.js
9  fp/input.js fp/guard.js fp/camera.js fp/dive.js fp/motion.js fp/motion_data.js fp/exit.js fp/eye.js sc/fpbridge.js
10 fp/units.js fp/cull.js fp/renderer.js
11 fp/mathpool.js fp/juice.js fp/audio.js fp/audio_synth.js fp/combat.js fp/hud.js fp/hud_data.js client/js/unitfx.js client/js/worldfx.js client/js/battlefeel.js client/js/sfx.js sc/combat.js
12 fp/index.js fp/jobs.js fp/pack.js fp/state.js fp/coords.js client/js/perf.js client/js/scene.js sc/camera.js sc/borders.js sc/gpu.js client/js/unclaimed_data.js client/js/mapTiles.js client/js/daynight.js client/js/fog.js
13 art/build_assets.py art/units_anim.py art/preview.py art/check_renders.py art/run_* art/units/* art/world/* art/commander/* art/ui/* art/fp/common.py art/fp/export_map.py
14 fp/structures.js fp/structures_data.js art/fp/export_structs.py client/assets/fp/struct_* client/assets/fp/detail_*
15 fp/units_mat.js fp/viewmodel.js art/fp/export_units.py art/fp/export_viewmodel.py client/assets/fp/unit_* client/assets/fp/fp_rider*
16 sc/structures.js sc/units.js sc/base.js client/assets/sprites/* client/assets/manifest.json
17 fp/ground.js fp/ground_data.js fp/flora.js fp/flora_data.js fp/sky.js fp/water.js fp/weather.js sc/world.js client/js/weather.js client/js/weather_gpu.js client/js/seasons.js art/fp/make_ground.py client/assets/fp/map_* client/assets/fp/ground_* client/assets/fx/*
DALGA 2
1  fp/index.js fp/state.js fp/exit.js fp/dive.js fp/guard.js fp/jobs.js fp/pack.js sc/fpbridge.js sc/camera.js client/js/scene.js sc/gpu.js client/js/unclaimed_data.js
2  fp/combat.js fp/input.js fp/motion.js fp/motion_data.js fp/net.js h/fp_combat.js h/fp_orders.js h/control.js t/fp_combat.test.js t/fp_orders.test.js t/fp_control.test.js t/fp_net.test.js
3  h/abilities.js h/commander.js h/index.js fp/skills.js client/js/heroBar.js server/index.js server/snapshot.js server/net_config.js t/heroes.test.js t/skills.test.js
4  server/unit_mechanics.js server/unit_abilities.js server/economy_config.js server/blitz.js scripts/test-unit-mechanics.js t/unit_abilities.test.js t/borders.test.js t/unit_orders.test.js
5  h/fp_crowd.js fp/units.js t/fp_crowd.test.js
6  h/hitscan.js sc/select.js sc/build.js client/js/selection.js t/hitscan.test.js
18 fp/vfx.js client/js/unitfx.js client/js/worldfx.js sc/combat.js client/assets/fp/vfx_*
19 fp/juice.js client/js/battlefeel.js
20 fp/camera.js fp/viewmodel.js fp/sky.js fp/renderer.js
21 client/js/lobbyUi.js client/js/guide.js client/js/treasury.js client/js/endSummary.js client/js/buildLimits.js client/js/ui/* server/lobby.js server/rewards.js server/match_stats.js client/js/store.js client/js/config.js
22 fp/text.js client/css/type.css sc/borders.js sc/units.js sc/structures.js
23 fp/hud.js fp/hud_data.js fp/eye.js client/css/fp.css client/js/main.js client/index.html client/style.css client/lobby.css client/assets/icons/* client/assets/ui/*
24 fp/audio.js fp/audio_synth.js client/js/sfx.js client/assets/audio/*
ORTAK
AGENTS_CONTRACT.md client/js/fp/SOZLESME.md → yalnız dalga birleştiricisi (Dalga 1: Ajan 12, Dalga 2: Ajan 1)
```

Dalga birleştiricisi, dalganın bütün ajanları bittikten sonra tek başına çalışır ve `hooks` isteklerini uygulamak için her dosyayı yazabilir.
Dalga 3'te testerlar kod yazmaz; bulguyu `owner` alanıyla ilgili ajana yollar, düzeltmeyi o ajan yapar.

## 6. Bilinen hatalar ve darboğazlar (tarama: 23 Aralık 2026)
| # | Bulgu | Ajan | Dalga 1 sonu |
|---|---|---|---|
| 1 | `continent:state` paketi 8'li maçta ~80 KB; 36 KB'si değişmeyen yapı verisi, savaşta saniyede 10 kez | 7 | çözüldü: fark paketi |
| 2 | Aynı komutanı iki sekme sürebilir: `possess` socket.id'ye bağlı değil | 7 | çözüldü |
| 3 | 44 kişilik orduya emir = tek tikte 128–138 ms (`_assignGroupPaths` her birliğe ayrı yol arar) | 8 | çözüldü |
| 4 | Komutanın FPS'te vurduğu sınır ötesi düşman karşılık veremiyor (bedava vuruş) | 5 | çözüldü (Dalga 2, Ajan 5): 4 sn karşılık |
| 5 | Kalabalığa dalan komutan 5–20 sn'de ölüyor; düşman hep birlikte vuruyor | 5 | çözüldü (Dalga 2, Ajan 5): en çok 3 kişi saldırır |
| 6 | Bazı dağ etekleri FPS'te düz çimen görünür ama sunucuda engeldir (harita 4: x 128,5–129,5 z 43,8–44,3; m8'de kenarın %3,1'i) | 17 | büyük bölümü çözüldü |
| 7 | `zoneEdgesGfx` (77.400 komut) ve `tacticalBorderGfx` (47.127) her karede yeniden üçgenleniyor: yakın bakışta karenin yarısı | 12 | çözüldü: `gpu.js → pisir` |
| 8 | Uzak RTS bakışı 693 çizim çağrısı, 9,8 ms; `sortByDepth` her karede | 12 | çözüldü: 40–50 çağrı, ~3 ms |
| 9 | `daynight.js` 45–74 ms/sn ve 34 ms'lik tepe (`_redrawUnclaimed` bulanıklığı) | 12 | çözüldü |
| 10 | `mapTiles.js` karoyu `<img>`'den yüklüyor: 40–80 ms takılma; `fetch → createImageBitmap` ~3 ms | 12 | çözüldü |
| 11 | FPS ön yüklemesi maçın 3,5. saniyesinde ~50 ms'lik tek kare; arayüzün ilk boyanması | 12 | çözüldü |
| 12 | FPS karesinde 86,6 KB ayırma (units, structures, flora) | 10, 14, 17 | çözüldü; kalan three.js'in kendi ayırması |
| 13 | Atlı, 6,8 m/sn üstünde ayak kaydırıyor | 5 (Dalga 2) | çözüldü (Dalga 2, Ajan 5) |
| 14 | FPS'te ağacın içinden geçerken görüş tamamen kapanıyor | 17 | çözüldü |
| 15 | Kale ile bitişik yapının köşesinde istemci/sunucu itmesi 0,5 m ayrışıyor | 9 | çözüldü (kalenin itme merkezi) |
| 16 | Saplı ok, yapı yıkılınca havada kalabilir (9 sn) | 11 | çözüldü |
| 17 | `barriers.js`, `fog.js` hiçbir yerden çağrılmıyor; `barriers.js` olmayan `other`'ı içe aktarıyor (`npm run check`'in tek hatası) | 8 | hata çözüldü; dosyalar duruyor, hâlâ çağıran yok |
| 18 | `updateGameHud` 4,7 ms/sn, paket başına DOM işi | 8 → 23 | çözüldü (Dalga 2, Ajan 23) |
| 19 | İlk yetenekte bir kez ~100 ms'lik kare: `opacity`'li `conic-gradient`'in ilk boyaması | 23 → 1 | çözüldü (Dalga 2): `fp.css → --koyu` |

## 7. Dalga 1'den notlar
**Havuzlar.** Göz modu: `fp/mathpool.js → Pool`. Kuşbakışı: `worldfx.js → SlotPool` (efekt, mermi, yazı) ve `QuadGfx` (`Graphics` yerine; dönüşüm yığını ve degrade yok).
`mathpool.js` kuşbakışından alınmaz, three.js'i de indirtir. Asker sprite'ları `sc/units.js`'te havuzludur: `destroy()` çağırma, `_freeUnitSprites` kullan; sprite'a alan eklersen geri verilirken sıfırla.

**Görünürlük.** `fp/cull.js`: init'te `set = cull.set(n)`, yer değişince `set.put(…)`, her kare `cull.test(ctx, set, n, uzak)`, sonra `set.vis[i]` / `set.dist[i]`. Ayrıntı dosyanın başında.

**Paket.** Birim, yapı ve oyuncu nesneleri paketler arasında aynı nesnedir, yerinde güncellenir. Eski değerle karşılaştıracaksan değeri kopyala, nesneyi saklama.

**Kuşbakışı çizimi.** `sc/gpu.js`, `base.js → TEAM_COLOR_FS` metnini alıp kendi gölgelendiricisine katar: `void main() {`, `outTintEffect` ve `gl_FragColor` adları kalmalı.
Takım rengi `tintFill`'deki FX kodudur; `setTint` onu siler, renk verirken `_applyFx` / `_applyStructFx` kullan. `_red` görselleri yalnız gölgelendirici kurulamazsa indirilir.
Az değişen çizgi `pisir(gfx)` ile ekran kartında durur; her karede değişen çizim pişirilmez.

**Denemeler.** `browser.mjs` fare kilidini her zaman taklit eder; gerçek kilidi açma. Soğuk Chrome profilinde ilk çıkış bir kez ~90 ms sürebilir (tarayıcının gölgelendirici derlemesi).
Komut paneli girişten önce çizilmişse, yani oyundaki gibi komutan seçilerek girilmişse, görülmedi.

**Dalga 2'ye kalan istekler**
| Ajan | İş |
|---|---|
| 6 | `hitscan.js` hedefin yerini `Control.seenAt` ile alsın (yardımcı hazır ve testli, vuruşa bağlı değil); testiyle birlikte |

## 8. Dalga 2'den notlar
Dalga 2 parça parça koşuyor. **Bitenler:** 3 (yetenekler), 5 (kalabalık), 23 (arayüz) + birleştirme. **Koşacaklar:** 1, 2, 4, 6, 18, 19, 20, 21, 22, 24.

### Çalışan akış
Tuş → `fp/skills.js` (göz) ya da `heroBar.js` (kuşbakışı) → `continent:heroAbility` → `h/abilities.js` → `events[]` + birimde `cr` `sw` `ral` → efekt, ses, yazı → sayaç.
Hız ve hasar çarpanları tek yerdedir: `h/index.js → moveMult, wallDamage`; `blitz.js` yalnız çağırır. Gözle sürülen komutana hız çarpanı uygulanmaz (istemci de öngörür).
Ordu emri: tuş ya da Tab imleciyle tıklama → `fp/hud.js → sendOrder` → `continent:heroOrder` → `h/fp_orders.js`. Tek yazan odur; takip eden askerde `followHero` (yayında `fl`) durur, `tickFollow` onu üç tikte bir komutanın arkasına çeker.
Son emir geçerlidir: kuşbakışından verilen emir ve boru takibi, ordu emri de borunun koşusunu bitirir. Takip açıkken doğan asker kendiliğinden katılmaz; C'ye yeniden basmak onu da katar, herkes takipteyse bırakır.
Kalabalık: `fp_crowd.js`. Okçular komutana sırayla atar; beşten fazlası başka hedefi varsa ona döner (`CONFIG.bow.most`, `crowded`).

### Testerlar için
- Denemeler `art/_tmp/fpdev/g1/`: `goz.mjs` ve `rts.mjs` (beş yetenek, gerçek tuş), `dovus.mjs` (15 düşman, gerçek can), `olc.mjs` (8'li harita, 1080p: kare ve tik), `anlar.mjs` (basıştan sonraki karelerin görüntüsü), `boya.mjs` (hangi HUD parçasının ilk boyaması takılıyor), `olay.mjs` (başka komutanın yetenek olayları iki bakışta). Hepsi `node <betik> [port]`.
- Ölçülen (24 Aralık 2026): `olc.mjs` göz savaşı p99 17,5–18,7 ms, 40 ms üstü kare yok. 15 düşmanla dövüş 44 sn, 15 devirme, 540 candan 140 kaldı. Çıkış tek kare (`ajan14/kanit.mjs` hepsi tamam).
- Sunucu tiki yalnız başına (`g7/olc.cjs yeni 300 20`, 259 birim) ort. 7,5, en uzun 21,6 ms. Aynı bilgisayarda oyun açıkken ve 100+ kişi tek noktadayken ort. 12–15 ms: bütçeyi aşıyor, Ajan 4'e bakınız.
- Kasıtlı davranış: bekleme bitmeden 0,4 sn içinde basılan tuş yutulmaz, hazır olunca işler. Yakında asker yoksa Boru reddedilir. Kalkan Duvarı askeri yavaşlatır.
- Denenmedi: ikinci gerçek oyuncu, gecikmeli ağ, dokunmatik ekran, seslerin kulakla dinlenmesi.

### Koşacak ajanlara
**2.** `combat.js`'te yetenek kalmadı; yarma sürerken salınım ve kalkan kilidi `onAbility` / `onDenied`'dadır. Yarma bittiğinde at hızını koruyup kayıyor: 15,6 m'lik menzille bir ölçümde 21,5 m gitti (`motion.js → advance`, dalış bitişi). İstenen bu mu, karar ver.

**4.** Hücum karşılama: duruşa geçerken `u.braceUntil = this.elapsed + sn;` yaz, `br` kendiliğinden yayınlanır. Şövalyenin ok kesmesinde `wallDamage`'daki `arrowBlock` olayını yolla; kıvılcımı ve sesi iki bakışta da hazır:
```js
this._pushEvent({ type: 'arrowBlock', unitId: target.id, x: Number(target.wx.toFixed(1)), y: Number(target.wy.toFixed(1)) });
```
Tikin en pahalısı `_tickUnits`'in kendi gövdesi (sürenin %30'u); ardından `grid.query`, `canAcquireEnemyUnit`, `beginMotionTick`.

**6.** §7'deki istek duruyor: `Control.seenAt(c, hero, other, out)` vuruşa bağlanacak.

**18, 19.** Şu an en azı var. Göz: `juice.js → onEvent`'te `shieldwall` / `rally` (halka), `quake` (toz perdesi, toprak, sarsıntı), `arrowBlock` (kıvılcım). Kuşbakışı: `sc/combat.js`'te aynı adlar. Kendi efektini yapan, oradaki dalı siler; ikisi birden kalmasın.
Kuşbakışında art arda basılan yeteneklerin yazıları (`Hücum!`, `Kalkan Duvarı!`) üst üste biniyor.

**20.** `viewmodel.js`'te boru, duvar ve nara aynı el hareketini (`cry`), darbe ağır vuruşu (`SWINGS[4]`) kullanıyor: `on('ability', …)`.

**21.** Yetenek adı ve açıklaması `store.config.heroAbilities.commander[id].label / .desc`'ten okunur, metni yeniden yazma. `guide.js`'te yetenekler ve göz modu daha anlatılmıyor.

**22, 23.** Saydam (`opacity`) öğeye `conic-gradient` koyma, rengin kendi saydamlığını değiştir. Yeni bir HUD görünümü eklersen `boya.mjs` ile ilk boyamasını ölç.

**24.** Yetenek sesleri var olan kayıtlarla kuruldu: kendi komutanımız `audio.js → ability`, ötekiler aynı dosyada `rally`, `shieldwall`, `quake`, `arrowBlock`. `windup`'ın sesi yok; olayda konum olmadığı için birimden alınır (denenmedi):
```js
windup(e) { const r = e.ms > 0 && mineIs(e.targetId) && C.units?.get(e.unitId); if (r) desk.play('armor', r.x, r.y + 1, r.z, 0.8, 1.2, Math.max(0, e.ms / 1000 - 0.35)); },
```

**13'ün dosyası (donuk).** Yetenek ikonlarının (`ab_*.webp`) Blender kaynağı git dışında: `art/_tmp/fpdev/g23/ikon.py`. Beş işlevi `art/world/ui.py → UI_ITEMS`'a taşınmalı.

### Denge (Dalga 3'te bakılacak)
Eşit iki orduda (komutan + 14 asker, 40 düello) yeteneği yalnız bir taraf kullanınca kazanma: nara, duvar, darbe, yarma %100; boru %55; yeteneksiz %55. İki tarafın da kullandığı durum ölçülmedi (`g3/denge.cjs`).

## Performans turu (25 Aralık 2026)

- **Kalite:** kademe sayıları yalnız `perf.js → TABLE`'dadır; kod `store.scene?.power?.q?.<ad> ?? <varsayılan>` okur. Oyuncunun seçimi `power.setChoice(...)`, 30 kare sınırı `power.setCap(true|false)`. Konsol: `__perf.snapshot()`.
- **Göz modu:** `quality.tier` üç değerlidir; en alt kademede `eco` kalır ve `quality.min = true` olur (`fp/SOZLESME.md`).
- **Zemin:** mevsim geçişi bütün haritada aynı oranda karışır; benek eşiği yalnız yeri değişen nesnelerde kullanılır (`zemin.js`). Karo dokusu yalnız `mapTiles.js → _birak` ile bırakılır.
- **Deniz:** desen dünyaya bağlıdır (`deniz.js`), ekran kenarına ya da yakınlığa bağlanmaz.
- **Ordu sancakları:** gerektikçe kurulur, sayı sınırı yoktur. Uzakta gizlenen her askerin sancağı görünmelidir (`scene/units.js`).
- **Silinenler:** `client/js/seasons.js`, `barriers.js`, `fog.js`, `selection.js`, `server/fog.js`. Seçim `scene/select.js`'tedir.

Kalanlar: ekran kartı olmayan bilgisayarda 8 kişilik kış gecesinde zoom; 6 kat yavaş işlemcide maçın ilk uzaklaştırması ve göze ilk giriş; oyunu tarayıcıda ilk kez açanın ilk maç başındaki 0,2-0,35 sn'lik duraklama (arayüz gölgelendiricilerinin derlenmesi); büyük kayaya dik yürürken sağa sola salınma (`fp/motion.js`). Gerçek zayıf bilgisayarda denenmedi.

## Görsel tur (26 Aralık 2026)

- **Tek model:** yapı, asker, at, kurt ve süs iki bakışta aynı Blender modelindendir (`art/gorsel/`, `art/units/paket.py`). Birini değiştiren ötekini de yeniden üretir.
- **Işık ve son görüntü:** `client/js/fp/son.js`; kuralları `client/js/fp/SOZLESME.md` §14.
- **Eklem kuralı:** bilek en çok 48°, ön kol dönmesi en çok 85°; basan ayak 5 mm'den, silah elde 1 mm'den çok kaymaz (`docs/GORSEL_15_AJAN.md` §4).
- **Canlı bölge:** bölge kademesi (1–5) istemcide hesaplanır (`client/js/imar.js`, sunucu alanı yok); yol ağı `client/js/cevre.js`. Yeni bina eski yolu silmez (`server/test/cevre_yol.test.js`). Gelişen bölgenin fazladan bitkisi (`k > 1`) eco ve min kademede iki bakışta da çizilmez.
- **Kan:** en yüksek doz bugünkü `Tam`'dır, artırılmaz.
