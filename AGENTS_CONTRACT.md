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

// Komutan yetenekleri: RTS ve FPS aynı olayı yollar, sunucu doğrular
type SkillId = 'warcry' | 'shieldwall' | 'quake' | 'rally' | 'breach';
interface SkillPayload { ability: SkillId; wx?: number; wy?: number }           // → socket 'continent:heroAbility' (konum/yön: mantıksal birim)
interface SkillAck { ok?: true; ability?: SkillId; cd?: number; count?: number; error?: string }
interface SkillEvent { type: SkillId; ownerId; unitId; x; y; r?: number; dur?: number; fx?: number; fy?: number }   // continent:state.events
// Ayar (store.config.heroAbilities.commander[id]): { type, label, desc, cd, dur?, radius?, … }. Bekleme: players[id].heroes.commander

// Sunucunun yayınladığı birim (snapshot.js → _serializeUnits). Kısa adlar ağ içindir
interface UnitRenderState {
  id; o: ownerId; t: 'soldier'|'archer'|'paladin'|'knight'|'commander'|'wolf'|'wolf_alpha';
  x; y; fx; fy; hp; mhp; s: state; sq; st: 'd'|'r'|'a'; z: zoneId; vl: vetLvl;
  hr?: 1; cr?: 1;             // kahraman · nara etkisinde
  sw?: 1; br?: 1; ral?: 1;    // YENİ: kalkan duvarında · hücum karşılama (brace) duruşunda · boruyla kilitli
  fp?: 1; stm?; bl?: 1; pn?;  // komutan gözü (yönetilen komutan)
}

// server/net_config.js
interface NetworkTickConfig {
  tickMs: number; calmBroadcastTicks: number; combatBroadcastTicks: number;
  // Fark paketi: { continentId, seq, base, … } — istemci netState.receiveState ile TAM duruma açar;
  // store.* ve fp modüllerinin gördüğü biçim değişmez. Taban kaçırılırsa istemci tam paket ister.
}
```

Yeni savaş olayları (sunucu → istemci, `events[]`): `shieldwall`, `quake`, `rally` (yukarıdaki SkillEvent) · `brace {unitId, targetId, x, y}` ·
`arrowBlock {unitId, x, y}` · `volley {ownerId, x0, y0, x1, y1, n}` · `riposte {unitId, x, y}`. Bilinmeyen olay türü istemcide sessizce atlanır.

### Yetenekler ve tuşlar
| Yetenek | Kimlik | FPS | RTS |
|---|---|---|---|
| Savaş Narası (moral: hız + saldırı hızı) | `warcry` | Q | F |
| Kalkan Duvarı (yakındaki dostlar korunur) | `shieldwall` | E | H |
| Yer Sarsan Darbe (çevreye hasar, savurma) | `quake` | R | T |
| Hücum Borusu (yakındaki dostlar nişan alınan hedefe) | `rally` | F | Y |
| Yarma Hücumu | `breach` | G | G |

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
2. Mermi, ok, parçacık, kılıç izi, hasar yazısı, ses: **yalnız sabit boyutlu havuzdan** (`fp/mathpool.js → Pool`; RTS'te Phaser grubu). Havuz doluysa en eskisi yeniden kullanılır.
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
9  fp/input.js fp/guard.js fp/camera.js fp/dive.js fp/motion.js fp/exit.js fp/eye.js sc/fpbridge.js
10 fp/units.js fp/cull.js fp/renderer.js
11 fp/mathpool.js fp/juice.js fp/audio.js fp/audio_synth.js fp/combat.js fp/hud.js fp/hud_data.js client/js/unitfx.js client/js/worldfx.js client/js/battlefeel.js client/js/sfx.js sc/combat.js
12 fp/index.js fp/jobs.js fp/pack.js fp/state.js fp/coords.js client/js/perf.js client/js/scene.js sc/camera.js sc/borders.js client/js/mapTiles.js client/js/daynight.js client/js/fog.js
13 art/build_assets.py art/units_anim.py art/preview.py art/check_renders.py art/run_* art/units/* art/world/* art/commander/* art/ui/* art/fp/common.py art/fp/export_map.py
14 fp/structures.js fp/structures_data.js art/fp/export_structs.py client/assets/fp/struct_* client/assets/fp/detail_*
15 fp/units_mat.js fp/viewmodel.js art/fp/export_units.py art/fp/export_viewmodel.py client/assets/fp/unit_* client/assets/fp/fp_rider*
16 sc/structures.js sc/units.js sc/base.js client/assets/sprites/* client/assets/manifest.json
17 fp/ground.js fp/ground_data.js fp/flora.js fp/flora_data.js fp/sky.js fp/water.js fp/weather.js sc/world.js client/js/weather.js client/js/weather_gpu.js client/js/seasons.js art/fp/make_ground.py client/assets/fp/map_* client/assets/fp/ground_* client/assets/fx/*
DALGA 2
1  fp/index.js fp/state.js fp/exit.js fp/dive.js fp/guard.js fp/jobs.js fp/pack.js sc/fpbridge.js sc/camera.js client/js/scene.js
2  fp/combat.js fp/input.js fp/motion.js fp/net.js h/fp_combat.js h/control.js t/fp_combat.test.js t/fp_control.test.js t/fp_net.test.js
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
| # | Bulgu | Ajan |
|---|---|---|
| 1 | `continent:state` paketi 8'li maçta ~80 KB; 36 KB'si değişmeyen yapı verisi, savaşta saniyede 10 kez | 7 |
| 2 | Aynı komutanı iki sekme sürebilir: `possess` socket.id'ye bağlı değil | 7 |
| 3 | 44 kişilik orduya emir = tek tikte 128–138 ms (`_assignGroupPaths` her birliğe ayrı yol arar) | 8 |
| 4 | Komutanın FPS'te vurduğu sınır ötesi düşman karşılık veremiyor (bedava vuruş) | 5 |
| 5 | Kalabalığa dalan komutan 5–20 sn'de ölüyor; düşman hep birlikte vuruyor | 5 |
| 6 | Bazı dağ etekleri FPS'te düz çimen görünür ama sunucuda engeldir (harita 4: x 128,5–129,5 z 43,8–44,3; m8'de kenarın %3,1'i) | 17 |
| 7 | `zoneEdgesGfx` (77.400 komut) ve `tacticalBorderGfx` (47.127) her karede yeniden üçgenleniyor: yakın bakışta karenin yarısı | 12 |
| 8 | Uzak RTS bakışı 693 çizim çağrısı, 9,8 ms; `sortByDepth` her karede | 12 |
| 9 | `daynight.js` 45–74 ms/sn ve 34 ms'lik tepe (`_redrawUnclaimed` bulanıklığı) | 12 |
| 10 | `mapTiles.js` karoyu `<img>`'den yüklüyor: 40–80 ms takılma; `fetch → createImageBitmap` ~3 ms | 12 |
| 11 | FPS ön yüklemesi maçın 3,5. saniyesinde ~50 ms'lik tek kare; arayüzün ilk boyanması | 12 |
| 12 | FPS karesinde 86,6 KB ayırma (units, structures, flora) | 10, 14, 17 |
| 13 | Atlı, 6,8 m/sn üstünde ayak kaydırıyor | 5 (Dalga 2) |
| 14 | FPS'te ağacın içinden geçerken görüş tamamen kapanıyor | 17 |
| 15 | Kale ile bitişik yapının köşesinde istemci/sunucu itmesi 0,5 m ayrışıyor | 9 |
| 16 | Saplı ok, yapı yıkılınca havada kalabilir (9 sn) | 11 |
| 17 | `barriers.js`, `fog.js` hiçbir yerden çağrılmıyor; `barriers.js` olmayan `other`'ı içe aktarıyor (`npm run check`'in tek hatası) | 8 |
| 18 | `updateGameHud` 4,7 ms/sn, paket başına DOM işi | 8 → 23 |
