# CastelRoyale (Kule İttifakı) — 30 Ajanlı Tam Mimari Denetim & Çok Ajanlı Geliştirme Yol Haritası (`MASTER_AUDIT_AND_ROADMAP.md`)

> **Operasyon Kimliği:** 30 Ajanlı Çift-Katmanlı Mimari Denetim (`Neon Extra High` + `ultrathink`)
> **Tarih:** 23 Aralık 2026 · **Baş Mimari Sentezleyici:** Ajan 30
> **Kapsam:** Tam yığın canlı tarayıcı oynanışı + izole 8 kişilik Puppeteer `m8` donanım telemetrisi + deterministik & canlı Socket.IO stres/fuzzing simülasyonları + tüm istemci (`client/`), sunucu (`server/`), Blender (`art/`), mobil (`mobile/`) ve sözleşme (`client/js/fp/SOZLESME.md`) kaynak kodlarının satır-satır denetimi.
> **Sıfır Müdahale Garantisi:** `0` model düşürme · `0` oyun kaynak dosyası değişikliği (`client/`, `server/`, `art/`, `docs/`, `package.json`, `SOZLESME.md` tamamen salt-okunur bırakılmıştır).

---

## Yönetici Özeti (Executive Summary)

30 ajanlık operasyon iki tamamlayıcı katmanda yürütüldü:
- **Grup 1 — Canlı Oynanış, Stres Testi, Ağ Kaosu & Fuzzing (Ajan 1–15 + İzole Puppeteer `m8`):** 9 gerçek tarayıcı QA ajanı (`http://localhost:3000` üzerinde canlı lobi, inşa, RTS, FPS dalış/çıkış, 4 mevsim/sis, UI/HUD, görsel kalite), 1 izole 8-oyunculu Puppeteer `m8` performans/bellek/31× `exitFp()` telemetri oturumu ve 6 deterministik + canlı Socket.IO simülasyon/fuzzing ajanı (1v15/1v25 kaos, yetenekler & 8×4 FP ordu emirleri, kuşatma/gedik/manualTarget, 8/12/18 dk ekonomi simülasyonları, 2–8 oyuncu gecikme/jitter/reconnect kaosu ve uzaktan çökertme fuzzing'i).
- **Grup 2 — Derin Salt-Okunur Kaynak Kodu & Pipeline Denetimi (Ajan 16–29):** RTS↔FPS durum makinesi & zaman sürekliliği, 3B kamera/kuaterniyon/koordinat matematiği, savaş fiziği/hitbox/hasar, A* pathfinding/flocking, sunucu otoritesi/anti-cheat/FoW, ekonomi/denge, zero-allocation render döngüsü, bellek/GPU `dispose` sızıntıları, Blender `bpy`/PBR/shader boru hattı, 4 mevsim/rüzgar/FoW senkronu, input izolasyonu/PointerLock/PC-mobil ergonomi, UI/HUD DOM performansı & Türkçe lokalizasyon, null-safety/asenkron yarışlar ve modüler mimari/`SOZLESME.md` uyumu.
- **Ajan 30 (Sentez & Çapraz Doğrulama):** 29 ajanın **290 ham bulgusu (110 P0 · 137 P1 · 43 P2)**, **147 ham derin mantık kusuru** ve **167 performans/telemetri metriği** tam okunmuş; canlı test semptomları ile kod bulguları arasındaki kritik çelişkiler ve bilinmeyenler doğrudan kaynak satırlarına inilerek çözülmüş ve tüm bulgular **75 benzersiz teknik soruna (25 P0 · 34 P1 · 16 P2)** + **22 benzersiz derin mimari/matematik kusuruna** tekilleştirilmiştir.

### Tekilleştirilmiş (Deduplicated) Denetim Özeti

| Metrik | Ham Toplam (29 Ajan) | Tekilleştirilmiş Benzersiz Sayı | Tekilleştirme / Çapraz Teyit Oranı |
|---|---:|---:|---:|
| **P0 — Kritik (Çökme, Güvenlik/ATO, Soft-Lock, Sonsuz Ekonomi, Kırık Çekirdek)** | 110 | **25** | %77.3 (yüksek çok-ajanlı çapraz teyit) |
| **P1 — Yüksek (Fizik/Denge/AI/Render/Bellek/Girdi/UI Bozulması)** | 137 | **34** | %75.2 |
| **P2 — Orta/Düşük (Kenar Durumları, Küçük Sızıntılar, Görsel/Dil Pürüzleri)** | 43 | **16** | %62.8 |
| **Toplam Bug** | **290** | **75** | **%74.1** |
| **Derin Mimari / Matematiksel Mantık Kusurları** | 147 | **22** | %85.0 |
| **Ölçülen Canlı & Kod Performans Metrikleri** | 167 (+Puppeteer `m8`) | Tamamı Böl. 1 & 4'te konsolide | %100 korundu |

### 29 Ajanın Tam Durum & Bulgu Envanteri

| # | Ajan ID | Grup / Rol | P0 | P1 | P2 | Top. Bug | Mantık Hatası | Metrik | Öne Çıkan Benzersiz Kanıt / Katkı |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `Ajan 1` | G1 · Lobi, Eşleşme & Maç Akışı (Canlı Webview) | 2 | 5 | 1 | 8 | 4 | 3 | Özel oda adının silinmesi, lobi–maç renk sapması, 6 eşzamanlı dialog, elenmede aktif inşa |
| 2 | `Ajan 2` | G1 · RTS Kuşbakışı Ordu & Pathfinding (Canlı) | 3 | 3 | 1 | 7 | 4 | 3 | Reconnect kayıp 3B arazi (>120 sn), `#wbTypes` off-by-one, Kıta görünümü SEÇ arızası, 35+ metin/50+ ceset |
| 3 | `Ajan 3` | G1 · Kule, Ana Kale & Voronoi İnşa (Canlı) | 3 | 3 | 1 | 7 | 3 | 2 | Deploy 0:00 soft-lock, `m3` deniz dokulu kara, kule yükseltme %33.8 negatif arbitrajı |
| 4 | `Ajan 4` | G1 · Komutan Gözü Geçiş & Çıkış (Canlı + Kod) | 2 | 3 | 1 | 6 | 4 | 3 | `begin()` `fp.modeAt < at` ölü gardı, `load()` mevsim yutması, 1350ms `RELOCK_MS` vs `LOCK_SEC=8s` |
| 5 | `Ajan 5` | G1 · Göz Modu (FPS) Yakın Dövüş & Hareket (Canlı) | 3 | 1 | 1 | 5 | 3 | 3 | Deploy 0:00 soft-lock (2× bağımsız repro), boş `#fpLayer` zombi HUD, aktif sefer soft-lock |
| 6 | `agent_6` | G1 · Çoklu Asker 1v15/1v25 Kaos (Sim) | 2 | 6 | 2 | 10 | 5 | 6 | `FpCrowd` %115.8 halka taşması (12.34u gömülme, 44 tik bina içi), 2.6–4.1s erime, IEEE-754 %10–11.1 DPS kaybı |
| 7 | `agent_7` | G1 · Komutan Skilleri & Sınıf Yetenekleri (Sim+Canlı) | 4 | 8 | 4 | 16 | 6 | 8 | `Number()` DoS (6/6), `tickFollow` 45° sapma, ölü FPS HUD Nara/Yarma, `p_${token.slice(0,10)}` çarpışması |
| 8 | `agent_8` | G1 · Kuşatma, Gedik & `manualTarget` (Sim+Canlı) | 4 | 5 | 1 | 10 | 6 | 7 | Sur arkası `breachStructId` deadlock (1192 donuk tik), 1-hücre gedik %89 mühürlü, 2 kat sur içinden kale kesimi |
| 9 | `Ajan 9` | G1 · 4 Mevsim, Hava, Çimen & Sis (Canlı) | 3 | 3 | 1 | 7 | 3 | 3 | RTS Fog of War %0 (5 kurt ini/7 krallık ifşa), gece/gündüz siyah dikdörtgen karo bozulması, 2×–3× mükerrer indirme |
| 10 | `agent_10` | G1 · Ekonomi, Depo & 8/12/18 dk Uzun Maç (Sim) | 4 | 4 | 1 | 9 | 4 | 8 | `p.wood=NaN` sonsuz odun, Kule bas-yık matbaası, 18 dk 695 birim/2.96s tik çöküşü/204 KB/100ms, 174K depo yanması |
| 11 | `agent_11` | G1 · Çok Oyunculu (2–8) Soket & Gecikme (Sim+Canlı) | 4 | 4 | 5 | 13 | 6 | 9 | Deploy kopma zombi lobi, hayalet soket hijack, `net.js` `pn=0` +235.8m snap, 300ms %66.7 bedava sprint |
| 12 | `Ajan 12` | G1 · FPS, Frame-Time & Bellek Stres (Canlı) | 0 | 1 | 2 | 3 | 2 | 3 | Çoklu-sekme `RM8S2→48RN4` sessiz lobi devralma, >60s 4/8 donma, DOM telemetri göstergesi yokluğu |
| 13 | `Ajan 13` | G1 · UI, HUD & Tipografi (Canlı 640–1280px) | 0 | 6 | 1 | 7 | 4 | 3 | Almendra Türkçe İ/ı glif eksikliği, 640px `[kilit] DA` kırpılması, `#buildBar`/`#selBar` `[occluded]` |
| 14 | `Ajan 14` | G1 · RTS & FPS Render Kalite Avcısı (Canlı) | 2 | 7 | 1 | 10 | 2 | 2 | `#fpEye` 145–170px yanlış birime kayması, takılı ızgara, gölgesiz 33 asker, 4×4 kare parçacık, Mancınık yanlış kart |
| 15 | `agent_15` | G1 · Edge-Case & Fuzzing (Sim+9 Canlı Çökme) | 4 | 4 | 3 | 11 | 5 | 8 | 9/9 canlı sunucu çökertme (`non_fn_ack` + `toPrimitive`), `unitIds` O(N²) 278ms DoS, `possess-weave` +%96.7 DPS |
| 16 | `agent_16` | G2 · RTS↔FPS State Machine & Zaman Sürekliliği | 5 | 8 | 1 | 14 | 5 | 7 | `teardown()` `closing` ezmesi, `load()` karma mevsim, `u.dash` `k.late` +%150 dt, `fpSleep`/`dayNight`/`sky.js` basamağı |
| 17 | `Ajan 17` | G2 · 3B Kamera Matematiği, Quaternion & Koordinat | 1 | 7 | 2 | 10 | 5 | 6 | `resize()` dalış `P×T(0,0,-back)` silmesi (boş gökyüzü), `VERT_DEPTH` 22.5cm kırpılma, köprü +0.42/-1.15m uçurumu |
| 18 | `agent-18` | G2 · Savaş Fiziği, Hitbox & Hasar Denklemleri | 5 | 5 | 1 | 11 | 6 | 6 | `AIM_LEAD`+`lineClear` duvar arkası/+%39 reach, parry sonrası stun/cleave, mancınık 15× `proj:rock`, `scaleTowerDamage` NaN |
| 19 | `agent_19` | G2 · A* Pathfinding, Flocking & Çoklu Asker AI | 5 | 4 | 1 | 10 | 8 | 5 | `NavGrid` min-heap taşması/`NaN`, `avoidZones` bypass, `stuckTicks` 0→1→2→3→0 repath fırtınası, `O(K³)` string-pulling |
| 20 | `agent_20` | G2 · Sunucu Otoritesi, Ağ Protokolü & Anti-Cheat | 7 | 3 | 0 | 10 | 5 | 5 | `continent:ended` tam token ATO sızıntısı, %100 maphack, pulse-sprint %67 hile, katı bina tunneling, `net.js` faz kayması |
| 21 | `agent_21` | G2 · Ekonomi, Bina Evrimi & Stratejik Denge | 3 | 6 | 1 | 10 | 7 | 8 | Ekonomi ROI tersinmesi (Sv.5 Karakol 4.25× kartopu), Kale Sv.5 666.7s tuzağı, 2. bina sıra kaybı, Final 2x boş bölge |
| 22 | `agent_22` | G2 · Zero-Allocation Render & GPU/CPU Darboğaz | 7 | 5 | 1 | 13 | 7 | 11 | `BEFORE_RENDER` 1-kare bayat kamera, `perf.js` rest-array, `worldfx` O(T×U), `warmDraw` 150× MSAA+2048² gölge, adaptif MSAA blit |
| 23 | `agent-23` | G2 · Memory Leak & Resource Dispose Denetçisi | 5 | 6 | 3 | 14 | 6 | 8 | `byToken` kalıcı sızıntı, `flora.js` VAO/`cardGeo` silmesi, `ground.js` 16–64 MB `ImageBitmap`, `eco` 32 MiB gölge, `window.__fpCtx` |
| 24 | `agent-24` | G2 · Blender (`bpy`) Render Pipeline & Shader | 5 | 5 | 2 | 12 | 4 | 10 | `ice_frozen_n` %100 ters N.z (-0.717), yapı %32–44 ters normal, bake eksen/AO hatası, okçu donuk yay, 2B gölge boyanması %99.8 |
| 25 | `agent-25` | G2 · 4 Mevsim, Rüzgar Vektörü & Fog of War | 3 | 6 | 2 | 11 | 8 | 6 | 180° zıt 5 kopuk rüzgar vektörü, kış dışı `winterSick` donma, 2B 35s açık su/3B 2.4cm buz sapması, `fog.js` `TEXTURE1` |
| 26 | `agent_26` | G2 · Input İzolasyonu, PointerLock & PC/Mobil | 5 | 6 | 1 | 12 | 7 | 5 | `_isTouchPtr` (`p.pointerType` yok) mobil web kırılması, `free` modu HUD saldırısı, Android `backResult`, `Shift+1..3` ölü kod |
| 27 | `agent_27` | G2 · UI/HUD Performansı & Türkçe Lokalizasyon | 5 | 4 | 0 | 9 | 8 | 7 | `_showSelBoxHud` 120 Hz reflow, 10 Hz DOM/GC fırtınası, `d.alive` kurt ini, global `outline:none !important`, `fp.css` pusula çökmesi |
| 28 | `agent_28` | G2 · Null-Safety, Asenkron Yarış & Çökme Avcısı | 11 | 5 | 1 | 17 | 5 | 6 | `_finishMatch` korumasız SQLite, kale yıkımı aynı-tik hayalet birim, `units`/`structures` partial-init çöküşü, `fetchMapMeta` null kilidi |
| 29 | `ajan-29` | G2 · Modüler Mimari, Ölü Kod & `SOZLESME.md` | 3 | 4 | 1 | 8 | 5 | 6 | `SOZLESME.md` §4–§12 sürüklenme, 8 kopya sabit ailesi, 4.460+ satır ölü kod (8 yetim dosya), 10-ajan sahiplik mimarisi |
| **Σ** | **29 Ajan** | **Ham Toplam (+ Puppeteer `m8` Canlı Telemetri)** | **110** | **137** | **43** | **290** | **147** | **167** | **Tekilleştirilmiş: 25 P0 · 34 P1 · 16 P2 · 22 Derin Mantık Kusuru** |

### En Kritik 10 Mimari Öncelik (İlk Müdahale Sırası)

1. **Uzaktan Sunucu Çökertme (Remote DoS) & Hesap Ele Geçirme (ATO) Kalkanı (`P0-01`, `P0-02`, `P0-10`, `P0-11`):** Tek paketlik `non_fn_ack` + `{toString:1, valueOf:1}` çökmelerini, `continent:ended` tam token yayınını, `p_${token.slice(0,10)}` krallık ezilmesini, `unitIds` O(N²) CPU kilidini, `continent:newContinent` sınırsız kıta sızıntısını ve `_finishMatch()` korumasız SQLite yazmasını derhal kapat.
2. **Sunucu-Otoriteli Görüş Sisi (Fog of War / AoI) & Anti-Cheat Mühürlemesi (`P0-03`, `P0-16`):** Tek oda-geneli `_broadcastState` maphack sızıntısını takım-bazlı görünürlük filtrelemesine taşı; `AIM_LEAD`+`lineClear` duvar arkası vuruş (+%39 reach), pulse-sprint (%67 bedava koşu), parry sonrası stun/cleave, `u.dash` stagger bypass ve `scaleTowerDamage` `NaN` zombi açığını kapat.
3. **Ekonomi `NaN` Zehirlenmesi, Kule Sonsuz Kaynak Matbaası & Uzun Maç Tik Çöküşü (`P0-04`, `P0-05`, `P0-10`):** `calcStructSpent` `c.wood || 0` + gerçek harcanan maliyet (`st.spent`) üzerinden `%50` iade + fark bedelli kule evrimi + gerçek `MAX_ARMY_CAP` & bölge kışla sınırı ile 18 dk maçtaki 695 birim / 2.96 sn tik donması / 204 KB/100ms ağ selini engelle.
4. **Oturum Fencingleme, Deploy 0:00 Soft-Lock, Lobi Deadlock & Reconnect Kayıp Arazi (`P0-06`, `P0-07`, `P0-08`, `P0-09`):** Tek-aktif-soket (`SESSION_DISPLACED` + oda çıkarma), `ensureContinentMap` `++mapLoadSeq` yarışının kaldırılması, `applyContinentInit` `store.structures=[]` + tekil `continent:reconnect`, `byToken` timeout temizliği ve `deploy`/`running` bot/hayalet üye deadlock çözümleri.
5. **Kuşatma, 1-Hücre Gedik, Yapı Merkezi (`isCamp(99)`) & `NavGrid` Heap Güvenliği (`P0-12`, `P0-13`, `P0-14`, `P0-15`):** `isCamp = (c) => c >= 11 && c <= 17` (+0.707m kale kayması sonu), `NavGrid` indeksli decrease-key min-heap + 1-hücre kapı geometrisi (%89→%0 mühürlenme + Komutan geçişi), sur arkası `breachStructId` deadlock & 2 kat duvar içinden kale kesimi yasağı, `stuckTicks` repath fırtınası ve `FpCrowd` çoklu halka/attack-token boru hattı.
6. **RTS↔FPS Durum Makinesi, `net.js` `pn=0` Işınlanma & Dalış `resize()` Kırpılması (`P0-18`, `P0-19`):** `enterGen` oturum sayacı (`fp.modeAt < at` yerine), `teardown()` `closing` zinciri, `load()` mevsim yarışı, `net.js` `h.pn <= 0 || h.pn <= lastPn` (+235.8m snap sonu), `renderer.js:resize()` `P×T(0,0,-back)` koruması ve `exitFp` güvenli devir-teslim.
7. **1936.6 ms FPS Spike, 2.91M Üçgen/Draw-Call & GPU/Bellek Sızıntıları (`P0-20`, `P0-21`):** `BEFORE_RENDER` kamera sırası, `warmDraw` 32×32 `samples:0` RT (~150× shadow+MSAA blit tasfiyesi), `flora.js` çim üçgeni/VTF azaltımı + `trample` dirty-flag + `upload()`/`ground.js`/`_uploadTile` sızıntı temizliği, `perf.js`/`worldfx.js`/`scene.js` 2B GC ve `_showSelBoxHud` 120 Hz reflow tasfiyesi.
8. **Girdi İzolasyonu, Mobil Web `_isTouchPtr` & FPS HUD Tıklama P0'ları (`P0-22`, `P0-23`):** `scene.js` `p.wasTouch`, `input.js` `queueAbility` tek-yazar kapısı, `free` modu HUD koruması, PointerLock/Tab jenerasyon makinesi, Android `backResult` + mobil menü butonu, `hud.js` `d.dead` kurt ini, `outline:none !important` kaldırılması ve `CreateScreen` `rulePlaques` oda adı ezmesi düzeltmesi.
9. **Blender (`bpy`) Geometri/Normal/Bake & 2B/3B Shader Görsel Bütünlüğü (`P0-24`):** `MB.beam`/`prism`/çatı `det > 0` (%32–44 ters normal sonu), `ice_frozen_n.webp` gerçek normal + VP8L, `export_structs.py` bake-önce-`world_to_three` + `weld()` + `wolf_den_pad`, okçu yayı iskelet bağlama, Dual-Quaternion skinning ve `TEAM_COLOR_FS` gölge koruma kapısı.
10. **Birleşik 4 Mevsim/Rüzgar/Su Sistemi, Türkçe Tipografi/Lokalizasyon & `shared/` + `SOZLESME.md` Senkronu (`P0-25`, Faz 3):** 180° zıt 5 rüzgar vektörünü tek `fp.env.windDir`'e bağlama, Almendra Türkçe İ/ı glif değişimi, responsive HUD/pusula, 8 kopya sabit ailesini `shared/` SSOT altında toplama, 4.460+ satır ölü kodu temizleme ve `SOZLESME.md` güncellemesi.

---

## 1. Canlı Oynanış, Stres Testi & Telemetri Kanıtları (Grup 1: Ajan 1–15 + İzole Puppeteer `m8`)

### 1.1 İzole 8 Kişilik Puppeteer `m8` Canlı Donanım Benchmark & Telemetri Özeti

Kaynak: `puppeteer_live_telemetry.json` · Harita: **`m8`** (8 oyuncu, `season: spring`, **`175` canlı birim**, **`77` yapı**, kalite profili: `high`, `pixelRatio: 1`, `shadows: true`, `shadowSize: 2048`, `grass: 1`, `drawDist: 170`, `unitHiDist: 20`, çözünürlük `800×600`).

| Ölçüm Grubu | Metrik | Ölçülen Değer | Hedef / Eşik | Durum & Mimari Yorum |
|---|---|---:|---:|---|
| **RTS (2B Phaser)** | Kare / Ort. FPS / Frame-Time | `701` kare · **`140.2 FPS`** · `7.13 ms` | ≥60 FPS / ≤16.6 ms | p50 `6.9 ms`, p95 `7.2 ms`, p99 `13.9 ms`, max **`35.5 ms`** (`>16.6ms`: 1, `>33.3ms`: 1) |
| **RTS Bellek & Saat** | JS Heap & `store.elapsed` | `91.58 → 99.76 MB` (**`+8.18 MB`**) · `Δt = +5.0 s` | Sabit heap | `units0: 138`, `structs0: 58`; 5 sn içinde +8.18 MB genç-nesil GC birikimi |
| **FPS (3B Three.js)** | Kare / Ort. FPS / Frame-Time | `399` kare · **`69.8 FPS`** · `14.32 ms` | ≥60 FPS / <33 ms max | p50 `7.0 ms`, p95 `14.2 ms`, p99 **`49.1 ms`**, **max `1936.6 ms` (~2 sn donma!)** (`>16.6ms`: 16, `>33.3ms`: 5) |
| **FPS Stage Stats** | Dahili CPU/GPU Dağılımı | `fps: 111`, p50 `9 ms`, p95 `18.8 ms`, p99 **`50.5 ms`**, max **`764.6 ms`** | p99 < 16.6 ms | `cpu50: 6.7 ms`, `cpu95: 10.6 ms`, `cpuRender: 5.0 ms`, **`gpu: 6.31 ms`**, `programs: 46`, `heapMB: 111.67` |
| **FPS Renderer Yükü** | Draw Calls & Üçgen Bütçesi | Pre: `14` call / `71.5K` tri → Start: **`115` call / `2,908,508` tri** → End: `115` call / `1,811,315` tri | <100 call / <600K tri | **2.91 Milyon üçgen** (`flora.js` çim + `structures` + 2× gölge geçişi) GPU fill/vertex darboğazı! |
| **GPU Nesne Artışı** | Geometries & Textures (Yaşam Boyu) | Pre `161 / 56` → Start `169 / 60` → End `173 / 62` → 31× Döngü Sonu **`177 / 64`** | Sabit (0 sızıntı) | **+16 geometry, +8 texture** sürekli artış (`flora.js:upload()` VAO/geometri sızıntısı + lazy model yükü) |
| **31× `exitFp()` Döngüsü** | Çıkış Süresi & Saat Sürekliliği | `31` döngü: min `0`, p50 `6.9`, **avg `6.429 ms`**, p95 `13.1`, **max `14.7 ms`** | <8 ms p99 | `elapsed: 34.2 → 40.6 s` (**`clockAdvanced: true`**); heap `116.99 → 105.24 MB` (`-11.75 MB` GC); `rInfoAfter: 90 call / 1.22M tri` |
| **Ağ (FP NetStats)** | RTT & Uzlaştırma | `rtt: 262.43 ms`, `sent: 24`, `err: 0`, `maxErr: 0`, `corrections: 0`, `snaps: 0` | Hata 0 | Düz/sakin localhost testinde 0 snap; jitter/out-of-order altında Ajan 11'de +235.8 m snap kanıtlandı |
| **Ses (FP AudioStats)** | Ses Havuzu & Voice Stealing | `played: 69`, `live: 7`, `peakLive: 19`, `merged: 3`, **`stolen: 16` (%23.2!)**, `culled: 20` | Stealing < %5 | 175 birimde ses havuzu doyuyor ve çalınan her 4.3 sesten 1'i aktif sesi keserek çalıyor |
| **FPS HUD Taşma** | `.fh-ab` Yetenek Kutuları | `.fh-ab` (`FNara`, `GYarma`): **`scrollWidth: 61 px > clientWidth: 53 px`** (+8 px) | 0 px taşma | `fp.css:123,133` `width: 6.6em` (53px) içinde `left:-1em; right:-1em` taşması |
| **Kaynak / Konsol** | HTTP 404 & Font / Konsol | `failedResources`: 1 (`GET /favicon.ico -> 404`), `fontsLoaded: 16`, `consoleErrors: []` | 0 adet 404 | `client/favicon.ico` eksik; 0 yakalanmamış JS konsol hatası |

### 1.2 9 Canlı Tarayıcı Ajanı (Ajan 1, 2, 3, 4, 5, 9, 12, 13, 14) Gözlem & Kanıt Özeti

Canlı tarayıcı QA oturumlarında (`http://localhost:3000`, 50/50 varlık HTTP 200/304, 0 yakalanmamış JS konsol hatası) 9 ajan bağımsız senaryoları gerçek kullanıcı gibi oynayarak şu somut semptomları ekran görüntüleri ve DOM/ağ dökümleriyle kanıtladı:

- **Oturum, Lobi & Akış Kilitlenmeleri (Ajan 1, 2, 3, 5, 9, 12, 13, 14):**
  - *Paylaşılan `kule_player_token` Sessiz Devralma & Soft-Lock:* 8+ canlı ajan aynı anda ortak tarayıcı profilinde çalışırken, başka sekme bağlandığında mevcut sekme hiçbir uyarı almadan **3.5+ dk** (`>210 sn`, Ajan 3 `step_24..36`, Ajan 5 `Adım 39..49` `06:15` sabit, Ajan 12 `RM8S2→48RN4` + `5981 ms` tepkisiz `HAZIRIM` + `>60 sn` 4/8 donma) dondu; ana ekranda `SUNUCU KUR`/`Hızlı Sefer` tıklandığında çıkış/dönüş düğmesi olmayan `"Önce bulunduğun seferden ayrılmalısın."` soft-lock'u oluştu (Ajan 1 `step_96.png`, Ajan 5 `Adım 55-63`).
  - *Deploy 0:00 Kalıcı Soft-Lock:* Ajan 3 (`step_86..90.png`), Ajan 5 (`Adım 18-24` & `Adım 101-105`, `final_step_105.png` — 2× bağımsız repro) ve Ajan 9 (`step_104..106.png`) kıyı kilitlemeden sayaç `0:00` olduğunda altta maçın başlayıp botların savaştığını, ancak üstte `#app="mode-landing in-deploy"` (`KIYINI SEÇ 0:00`) bandının kalıcı kilitlendiğini ve `F` tuşunun `"Önce haritada boş bir kıyıya dokun."` verdiğini kanıtladı.
  - *Özel Sunucu Adı Silinmesi, İyimser Rollback & Bot Eksikliği:* Ajan 1 (`step_26.png → step_30.png`, oda `P997H`) `'Ajan1 Test Odası'` yazıp KUR bastığında oda `'KurtAvcisi\'un Sunucusu'` olarak açıldı; sunucu ayar değişimini reddettiğinde sol plaka `'3 kişilik'` kalıp `1/2` roster'la çelişti (`step_45..47.png`); `KODLA KATIL` `'ZZZZZ'` kodunda 0 hata verdi (`step_18.json`); lobi renkleri (Demir Bey=Kırmızı, Fiyort Han=Mavi) maçta Sarı/Camgöbeği'ne değişti (`step_55` vs `step_59`); özel Davetli 2 kişilik lobide bot doldurma kontrolü yoktu ve `HAZIRIM` engellendi (Ajan 1, 3 `step_14..18`, 5, 14 `step_97..103`).
  - *Elenme Sonrası Hayalet Krallık HUD'u:* 0 bölge, 0/18 orduya düşüldüğünde yenilgi/ayrıl ekranı çıkmadı (Ajan 2 `step_70.json` `leaveRelated: []`, 7 dk mahsur), `+3/+3/+2.4` sahte pozitif gelir aktı, Kışla/Savunma inşa hayaletleri aktif kaldı ve `Seferden Ayrıl` mesajı gerçek dışı biçimde `"Krallığın yok olmaz; sen yokken ordunu yapay zekâ yönetir."` gösterdi (Ajan 1 `step_67.png`, Ajan 2 `step_66..79.png`, Ajan 3 `step_71..92.png`).
- **Harita, Arazi, Mevsim & Fog of War (Ajan 2, 3, 9, 14):**
  - *Reconnect / `m3` Tamamen Kayıp Kara Dokusu:* Ajan 2 (`step_49..55.png`, `>120 sn`), Ajan 3 (`step_47..61.png`, `map_m3_summer.webp` HTTP 200 olmasına rağmen) ve Ajan 9 (`step_63..67.json`, **0 adet `assets/continent/*.webp` isteği**) canlı maçta tüm kalelerin, kulelerin ve 19–33 birimin doğrudan okyanus suyu üstünde yüzdüğünü kanıtladı.
  - *RTS Fog of War %0:* Ajan 9 (`step_63.png`, `step_90.png`) tek köşe bölgesindeyken kıtadaki 5 kurt ininin, 7 rakip krallığın, tüm düşman garnizon sayılarının ve uzak çatışmaların %100 sis olmadan göründüğünü kanıtladı.
  - *Gece/Gündüz Siyah Dikdörtgen Karo Bozulması & 2×–3× Mükerrer İndirme:* Ajan 9 (`step_86.png`, `step_86.json`) Yaz `06:52`'de merkez `r1..r2, c1..c2` karolarının parlak gündüz overview ortasında keskin koyu dikdörtgen kutu oluşturduğunu ve 12/12 `spring_m/r` karosunun **2.0×**, `ground_data.js`'nin **3.0×**, `structures_data.js`'nin **2.0×** indirildiğini ölçtü.
- **RTS Kontrol, Render Kalitesi, FPS Geçişi & Tipografi/UI (Ajan 2, 3, 4, 13, 14):**
  - *RTS Seçim & İnşa:* Kıta görünümünde `#btnSelectMode` (SEÇ) 33 birim üstünde 0 birim seçti ve `#wbTypes` 1 tıklama geriden (`off-by-one`) güncellendi (Ajan 2 `step_55.json`); Ateş Kulesi (45A/45O) → Çifte Kule (65A/65O) yükseltmesinin `#demolishBar`'da tam `65A/65O`, Yık iadesinin `+22A/+22O` olarak **%33.8 negatif arbitraj** oluşturduğu ve `#demolishBar`'da 3 boş `<img src="">` bulunduğu kanıtlandı (Ajan 3 `step_57..61.json`).
  - *RTS Görsel Kalite & `#fpEye` Kayması:* `#fpEye` oku Baş Komutanın (`x=500, y=475`) **145–170 px yukarısında** (`x=478, y=267`) yanlış bir askeri işaret etti; inşa ızgarası birim seçilince ekranda takılı kaldı; 33 askerin 0'ında yönlü gölge varken ağaçlar `~2:30` gölge attı; 40–50+ ceset solmadan yığıldı (`>36 sn`); 35+ yüzen metin üst üste bindi; parçacıklar ham `4×4` kare piksel, Mancınık kartı yanlış gri taş kule, parşömen ise dikiş ızgaralı (Ajan 2 `step_39..100`, Ajan 14 `step_50..97.png`).
  - *Tipografi & Responsive HUD (640×720 – 1280×720):* Almendra/Almendra SC Türkçe `İ`/`ı` glif eksikliği + old-style rakam bozulması (Ajan 13 `step_6, 8, 57.png`); 640×720'de `'Davetli'` pili `x=267, w=94, right=361px > 317px` ile `'[kilit] DA'` kesildi (`step_20.png`); 1280×720'de `'3 KİŞİLİK'`/`'12 DK'` 2 satıra kırıldı; `#buildBar` ile `#selBar` çakıştı (`[occluded]`, `step_82..84`); 640×720'de sağ birlik çubuğu `44 px`'te taştı (`step_69, 80`).
  - *FPS Ön-Yükleme & Giriş:* Arka plan 9 sekme yükünde `prewarm()` rAF bağımlılığı yüzünden **16–40+ sn** sarktı (`step_54..58`, `step_109..113`), sıcak `#hbHero → #fpEye` görünümü `880 ms` sürdü (Ajan 4).

### 1.3 6 Canlı Simülasyon, Soket Kaosu & Fuzzing Ajanı (Ajan 6, 7, 8, 10, 11, 15) Ölçülmüş Sayısal Sonuçları

| Ajan | Simülasyon / Test Paketi | Gerçek Ölçülmüş Kritik Metrikler |
|---|---|---|
| **Ajan 6** (1v15 / 1v25 Kaos) | `sim_agent_6.js` + `verify3` (1v15, 1v25, 20v20, 20 giveWay, 15–120 CPU ölçekleme) | • 1v25 tam yakın dövüş `FpCrowd ON`: tek `outer` halkası **%115.8 taşma** (`100/100` tik), `maxPenetration` `8.74 → 12.34` (**%76 gömülme**), ağır üst üste binme **9×** (`0.22 → 1.94` çift, maks 6), **`529` walk↔idle titreme**, `388` kafa kafaya prowl, **`44` birim-tik kule içi gömülme** (`9.74 < 13.73`).<br>• 1v15/1v25 hayatta kalma (Sv.1 Komutan `540 HP`): `169.7–193.7 DPS` (1 sn zirve `234–240` hasar, `15` vuruş/sn, tek tikte `4` vuruş), pasif `3.7s`, kalkan `4.2s` (**%53.8** arkadan bloksuz), aktif kombo **`3.5s`**, hareketli 1v25 **`2.6s`** ölüm.<br>• CPU ölçekleme: 15 br `0.83ms`, 40 br `2.11ms`, 80 br `6.32ms`, 120 br **`13.97ms` (p99 `18.27ms`)** (yerel `O(k²)` 6.6× artış); `FpCrowd` tek başına `0.07–0.16ms`.<br>• IEEE-754 `atkTimer`: `soldier` `0.9→1.0s` (**-%11.1 DPS**), `paladin` `1.0→1.1s` (**-%10.0 DPS**). |
| **Ajan 7** (Skiller & 8×4 Emir) | `sim_agent_7.js` (16 deterministik + canlı Socket.IO `127.0.0.1:3000`) | • Malformed JSON `Number()` crash: **`6/6` çöktü** (`abilities:breach` + 5 RTS komutu).<br>• `tickFollow` doğu/batı: **`±45°` açı hatası**, `24.35` birim yanal sapma.<br>• Canlı spam/rate-limit: `heroAbility` **`0/25` engellendi** (`heroOrder` `7/15`, `heroAttack` `7/12`); eski 2. sekme `possess`/`order`/`attack` reddederken **`heroAbility:breach` KABUL edildi**.<br>• `possess` çık-gir 15 sn: normal `11` ağır (`1122` hasar, `0` stm) vs exploit **`14` ağır (`1428` hasar, `+%27.3`, `64` artan stm)**.<br>• Mancınık `defensive paladin`: Sv.1 direkt `21` < splash **`23`** (`+%9.5`), Sv.5 direkt `12` < splash **`13`** (`+%8.3`).<br>• Olumlu: 8×4 FP emri `32/32` geçti (`1.2–2.4ms` RTT), 200 emir `86.57ms` (`0.433ms/emir`), okçu yaylımı `0%` overkill. |
| **Ajan 8** (Kuşatma & Gedik) | `sim_agent_8.js` (11 senaryo + canlı Socket.IO) | • Sur arkası 6 Atlı vs 1 Okçu (25 sn): **`0` duvar hasarı**, **`1192` donuk birim-tik**, 2 Atlı öldü, 4/4 kalıcı donuk.<br>• 200 konumda 1-hücre duvar gediği: **`178/200` (%89.0) NavGrid mühürlü**; açık %11'de Komutan açıklığı **`-0.711` birim** (sığmaz).<br>• 2 katman 40 sağlam Taş Duvar (`18.400 HP`) arkasındaki 1500 HP Ana Kale **0 duvar hasarıyla yıkıldı** (`castleHp=-34`).<br>• 30 asker dar gedik (30 sn): temiz medyan `2.5s` vs `enemyZone attackMove` **`11.5s` (4.6×)**, `32/39` duvar (`15.406` hasar) gereksiz yıkıldı; `_resumeBatch` `6/6` `stopUnits`+`defensive` birimi kaçırdı.<br>• 24 homojen asker `manualTarget='unit'`: `99` A* çağrısı / `3.5s` (`28.3 A*/sn`). |
| **Ajan 10** (8/12/18 dk Ekonomi) | `sim_agent_10.js` (P1–P9 + 4 tam 8-oyunculu maç: 4.8K/7.2K/10.8K tik) | • **8 dk** (4.800 tik): `537` br, tik ort `26.99ms`, P99 `93.88ms`, max `280.6ms`, `>100ms`: `41`, paket `165.1 KB`, depo kaybı `51.400`.<br>• **12 dk** (7.200 tik): `641` br, tik ort `28.41ms`, P99 `124.5ms`, max `940.2ms`, `>100ms`: `135`, paket `175.5 KB`, depo kaybı `63.368`.<br>• **18 dk doğal** (10.800 tik): **`695` br**, tik ort **`40.27ms`**, P95 **`109.5ms`**, P99 **`225.8ms`**, **max `2959.5ms` (~3 sn!)**, **`627` adet `>100ms` tik**, Kış ort `70.56ms`, `nav.findPath` **`219.017` çağrı (`173.6s` CPU)**, paket **`203.7 KB / 100ms`** (`10.799/10.800` tik = `16.3 MB/sn` oda çıkışı), **depo kaybı `174.095` kaynak**, `starvingSec = 0`, `matchHistoryRows = 0`.<br>• 200K Monte Carlo `rollChest`: uç/orta oranı **`0.50×`** (`Math.round` sapması). |
| **Ajan 11** (2–8 Oyuncu Ağ Kaosu) | `sim_agent_11.js` (izole gerçek Express+Socket.IO, 8 istemci, 150–450ms jitter + %30 OOO) | • Slot 3'e 8 eşzamanlı `pickSlot`: `1` kazanan / `7` red (yarış güvenli), fakat `{slotIndex:null}` → **Slot 0'a sızdı**.<br>• `net.js` `pn=0` çakışması: **`+180.05 m` – `+235.80 m` snap ışınlanma**, `100` stamina farkı; kavisli OOO koşuda `8.056 m` maks sapma.<br>• `300 ms` aralıklı sprint: `35.84 m` için `39` yerine `13` stamina kesildi (**%66.7 bedava koşu**, `+26.0` sapma).<br>• `k.late` asimetrik clamp: `2.00s` gerçek sürede **`2.53s` (+%26.5 dt)**.<br>• `dropSec` `4929ms` + `calmBroadcastTicks=3` (`298ms`×5) = `guard.js` **`+1492ms`** gecikme (`6.42s` toplam).<br>• Çift sekme: oda soketi `8→9` (+1 hayalet), eski sekme `breach`/`commandUnits`/`lobby:leave` ile yeni sekmeyi ele geçirdi; deploy kopma sonrası 0 timer'lı kalıcı zombi lobi. |
| **Ajan 15** (Edge-Case & Fuzzing) | `sim_agent_15.js` (4 suite, 10 izole canlı sunucu süreci, 437 deterministik + 130 canlı fuzz) | • **Suite 3 canlı sunucu çökertme:** **`9/9` (%100 `exitCode=1`)** — `non_fn_ack` (`lobby:create`, `auth`, `buildBatch`) ve `{toString:1,valueOf:1}` (`auth`, `buildBatch`, `heroAbility:breach`, `proposeAlliance`, `commandUnits`, `upgradeCell`).<br>• **Suite 1G matrisi:** `437` çağrıda `20` yakalanmayan `TypeError`.<br>• **`commandUnits` yinelenen `unitIds` O(N²):** `N=20` `1.16ms` → `N=400` `25.95ms` → **`N=1200` `278.71ms`** (10.7× artış).<br>• **Kule Sv.6 bas-yık matbaası:** 400 döngü **`56.54ms`** → `9999A/9999O` (`+30A/+29O` / döngü).<br>• **AI→FP Possess-Weave (10 sn):** `842 → 1656` hasar (**`+%96.7` DPS**).<br>• **`continent:newContinent`:** `804 ms`'de `8` kalıcı sızan kıta + 10 Hz timer.<br>• **Olumlu teyit:** Aynı binayı aynı tikte 10× yıkma/yükseltmede çift iade (double-refund) **oluşmadı**. |

---

## 2. Çapraz Kök Neden Analizi & Çelişki Çözümlemeleri (Canlı Semptom ↔ Kaynak Kod)

Bu bölüm, Grup 1 canlı testlerinde gözlemlenen ancak ilk bakışta belirsiz veya çelişkili görünen 12 büyük semptomu doğrudan kaynak kod satırlarıyla (Ajan 16–29 bulguları + Ajan 30 bizzat satır doğrulaması) kesin kök nedenlerine bağlar.

| # | Canlı Test Semptomu (Grup 1) | İlk Görünüm / Çelişki | Ajan 30 Çapraz Doğrulanmış Kesin Kök Neden (Kod Kanıtı) |
|---|---|---|---|
| **1** | **Reconnect / `m3` Haritasında Kayıp 3D Arazi — Birimler Okyanus Üzerinde Savaşıyor** *(Ajan 2, 3, 9)* | Ajan 3 `map_m3_summer.webp` HTTP 200 görürken, Ajan 9 reconnect'te **0 adet** `/assets/continent/*.webp` isteği gördü. Neden bazen 0 istek, bazen 200 OK ama yine okyanus? | **Çift Kök Nedenli Yarış Zinciri:** (1) `server/index.js:37-38` reconnect'te HEM `continent:reconnect` emit eder HEM `auth` ack'ında `res.continent` döner; `client/js/main.js:1390,1416` ikisinde de `applyContinentInit` çağırır. (2) **`client/js/main.js:1491-1503` (`ensureContinentMap`):** `const seq = ++mapLoadSeq;` satır 1492'de `if (mapId === store.mapId) return;` (satır 1493) **ÖNCESİNDE** çalışır! İlk `applyContinentInit('m3')` `seq=1` ile `store.mapId='m3'; store.continent3d=null;` yapıp `fetchMapMeta('m3')` başlatır; aynı milisaniyede gelen 2. `applyContinentInit('m3')` `mapLoadSeq`'i `2` yapıp erken döner -> 1. `fetchMapMeta('m3')` dönünce `if (seq !== mapLoadSeq)` (`1 !== 2`) diyerek **`meta`'yı çöpe atar!** `store.continent3d` kalıcı `null` kaldığı için 0 karo istenir (Ajan 9). Ayrıca açılışta `store.scene === null` iken `switchContinentMap` boşa düşer (`scene.js:476,678`) ve ağ hatasında `fetchMapMeta` `null`'ı kalıcı önbelleğe yazar (`main.js:1487`). |
| **2** | **Deploy `0:00` Otomatik Yerleşimde Kalıcı `mode-landing in-deploy` Soft-Lock** *(Ajan 3, 5, 9)* | Altta canlı maç başlayıp botlar savaşırken neden üstte `'KIYINI SEÇ 0:00'` bandı kapanmıyor ve F5 atınca düzeliyor? | **Soket-Oda Ayrışması + Eksik Faz Kurtarma:** `server/lobby.js:773` deploy'da soketi `continent.roomName` odasına alır. Ortak tokenla 2. sekme bağlandığında `lobby.js:197` `m.socketId`'yi yeni sekmeye geçirir ama eski sekmeyi `continent.roomName`'den **çıkarmaz**. `0:00`'da `_finishDeploy()` (`lobby.js:484-485`) `continent:init` (ki `enterPlayingMode` açar) ve `lobby:state (running)` (`DeployScreen`'i yok eder) paketlerini **yalnız `m.socketId`'ye** yollar (`lobby.js:735,788`). Eski sekme ise `io.to(this.roomName)` ile `continent:state` (`status:'running'`) almaya devam eder; ancak `client/js/main.js:1426-1463` `st.status === 'running'` gördüğünde ne `in-deploy` ne de `mode-landing` katmanını kapatır! |
| **3** | **Özel Sunucu Kurulumunda Kullanıcının Yazdığı Sunucu Adının Silinmesi** *(Ajan 1, 13)* | `'Ajan1 Test Odası'` yazılıp KUR tıklandığında sunucu neden `'KurtAvcisi\'un Sunucusu'` açıyor? | **Closure Kopyası Ezme Hatası (`client/js/lobbyUi.js:198,203,240-251`):** `CreateScreen` satır 240'ta `s.name = "${nick}'un Sunucusu"` kurar ve `rulePlaques(s, { onChange: (n) => Object.assign(s, n) })` çağırır. `rulePlaques` satır 198'de `const s = { ...initial };` ile **eski `name`'i kendi closure'ına kopyalar**. Kullanıcı input'a `'Ajan1 Test Odası'` yazdıktan sonra süre/harita/görünürlük plaketlerinden herhangi birine tıklarsa `onChange({ ...s })` → `Object.assign(s, n)` (satır 251) kullanıcının yazdığı `s.name`'i `rulePlaques`'in eski kopyasıyla sessizce ezer! |
| **4** | **Kule Yükseltme %33.8 Negatif Arbitrajı (Ajan 3) vs Kule Bas-Yık Sonsuz Kaynak Matbaası (Ajan 10, 15, 20, 21)** | Ajan 3 "Ateş→Çifte yükseltmesi 65A/65O, yıkım iadesi +22A/+22O -> %33.8 zarar" derken; Ajan 10/15/20/21 "yıkım +45A/+51O, +78A/+84O, +125A/+139O kâr" diyor — çelişki mi var? | **Çelişki Yok — Aynı Kırığın İki Yüzü:** (1) `server/blitz.js:2090-2097` (`handleUpgradeCell`) yükseltmede fark bedeli yerine tam `TIERS[next]` (`65A/65O`) kesiyor. (2) İstemci `client/js/main.js:910-911` (`structRefund`) yalnızca tek kademenin yarısını (`floor(45*0.5)=+22/+22`) gösterdiği için Ajan 3 UI'da `65 vs 43` (%33.8 zarar) gördü. (3) **Sunucu gerçekte daha da bozuk:** `server/blitz.js:194-226` (`calcStructRefund`) kümülatif `spentTier(t)*0.5` (`Ateş: +45A/+51O`, `Çifte: +78A/+84O`, `Mancınık: +125A/+139O`) iade ettiği için hem yükseltme anlamsız hem de doğrudan Çifte/Mancınık basıp anında yıkmak sıfır sürede sınırsız altın/odun basıyor (`+13A/+19O`, `+30A/+29O`)! |
| **5** | **RTS Fog of War %100 Sızıntısı (Ajan 9) vs Kod Tabanındaki `server/fog.js` & `client/js/fog.js` (Ajan 20, 25, 29)** | Repo'da hem `server/fog.js` hem `client/js/fog.js` + `docs/BULUT_GOZCU.md` varken canlıda neden 0 sis var? | **Eski 1v1 Modülleri Tamamen Ölü (0 Import):** `server/fog.js` (244 satır) ve `client/js/fog.js` (741 satır) eski 2 oyunculu 12-bulut haritasına ait tamamen yetim dosyalardır; `server/blitz.js:1-48` ve `client/js/main.js` tarafından hiç import edilmezler. `blitz.js:6779-6830` `_broadcastState()` tüm haritadaki düşman birimleri, yapıları, ekonomiyi, kapanları ve savaş olaylarını tek bir `io.to(this.roomName)` yayınıyla herkese sızdırır. |
| **6** | **Puppeteer `m8` 1936.6 ms FPS Spike, 2.91M Üçgen, 115 Draw Call & Artan `161→177` Geometry / `56→64` Texture** | Ortalama FPS 69.8 (p50 7ms) iken neden 1.94 saniyelik donma ve 2.91 milyon üçgen oluşuyor, neden GPU nesneleri 31 döngüde artıyor? | **4 Birleşik GPU Darboğazı & Gerçek Sızıntı:** (1) `1936.6 ms` spike: `renderer.js:358-385` `warmDraw` ~150 ağ için 2048² gölge + full-res 4× MSAA `blitFramebuffer`, `sky.js:367-386` senkron PMREM, `dive.js:174` senkron `forest.map` + 595 ağaç taraması ve ilk shader bind. (2) `2.91M` üçgen: `flora.js:84-168` 3 çim halkası (`600K–1M+` tri, `10M` VTF), `water.js` 21K unculled disk, `structures` (13K tri/kule) + 2× shadow pass. (3) `161→177` geometry & `56→64` texture: `structures.js` yeni bina tiplerinin lazy-load'u + **gerçek kalıcı sızıntı** `flora.js:493-508` `upload()`'un her mevsimde `BufferGeometry`+`MeshBasicMaterial` (VAO) `dispose()` etmemesi. |
| **7** | **Puppeteer 31× `exitFp()` (`avg 6.429 ms`, `max 14.7 ms`, `elapsed: 34.2→40.6`) vs Ajan 4/16'nın `fp.modeAt < at` & Ölçüm Kör Noktası** | Canlı 31 döngü 6.4 ms ortalamayla ve kesintisiz saatle geçti — öyleyse Ajan 4/16/28 neden P0 yarış buldu? | **Sakin Localhost vs Gecikmeli/Hızlı Çık-Gir Farkı:** `store.elapsed` sürekliliği gerçekten korunuyor (`blitz.js:586` + `main.js:1430`). Ancak (1) `window.__fpExitMs` (`exit.js:57`) yalnız `performExit()` (`fpWake → game.step`) süresini ölçer, `stage.hide()`/`onExit()`/`refreshStale()` dışarıdadır; (2) Puppeteer 31 döngüyü sıralı bekleyerek yaptı; oysa `index.js:182` `if (fp.mode === MODE.RTS || fp.modeAt < at)` monotonik `performance.now()` üzerinde **daima `false`** olduğundan, >150ms RTT veya `possessOk` rate-limit altında dalış ortasında hızlı çık-girde eski ACK yeni oturumu kesinlikle düşürür/ezer! |
| **8** | **Paylaşılan `kule_player_token` Zombi Lobi / Donmuş Maç (Ajan 1, 2, 3, 5, 12, 13)** | Canlı webview ajanlarında 3.5+ dk sessiz donma, `HAZIRIM` tepkisizliği ve `RM8S2→48RN4` oda sıçraması test ortamı mı ürün hatası mı? | **Gerçek Ürün Hatası (Çift Sekme / Mobil Yarı-Açık TCP):** Test ortamı sadece aynı profilde birden çok sekme açılmasını tetikledi — gerçek bir kullanıcı 2 sekme açtığında da birebir aynı şey olur! `main.js:17-18` `localStorage` paylaşıyor, `blitz.js:1846-1855` & `lobby.js:194-203` yeni sekme bağlanınca eski soketi odalardan çıkarmıyor ve `SESSION_DISPLACED` olayı göndermiyor; üstelik `server/index.js:138-317` 18 RTS/lobi olayında `socketId` kontrolü yapmadığı için eski sekme yeni sekmenin ordusunu/lobisini ele geçirebiliyor (Ajan 11 Suite 5B). |
| **9** | **`#fpEye` Okunun ~145–170 px Yukarıda Yanlış Birimi İşaretlemesi + Komutan HP Barının ~60 px Havada Kalması** *(Ajan 14)* | `unitScreenPos` formülü normal görünürken neden `#fpEye` 150 px yukarıda duruyor? | **Üçlü Dikey Ofset Yığılması:** (1) `scene.js:3630` `h: Math.round((um.fh / (um.k || 1.8)) * 0.56)` — atlı komutan sprite çerçevesi üstte geniş şeffaf boşluklu olduğu için `u.h` zaten kafanın çok üstünde (HP barı buradan ~60px kopuyor). (2) `scene.js:3990` `out.y = (u.curY - u.h - cam.scrollY - hh) * cam.zoom + hh`. (3) `fp.css:17` `#fpEye button { bottom: 20px; }` (`+20px` + `94px` buton boyu) ve `eye.js:94` `Math.max(212, ...)` eklenince toplam ok ucu komutanın 145–170px yukarısındaki birime oturuyor! |
| **10** | **Lobi Oyuncu Renklerinin Maç İçinde Değişmesi** *(Ajan 1)* | Lobide Kırmızı/Mavi görünen botlar maç başlayınca neden Sarı/Camgöbeği oluyor? | **Üç Farklı Renk Paleti & `_pickUniqueColor` Ezmesi:** `lobby.js:152` botlara `BOT_COLORS`, `lobbyUi.js:13` yedek `FALLBACK_COLORS` kullanır; ancak `blitz.js:6844-6853` (`startFromLobby`) hem lobi botlarını `isBot: false` geçer hem `_createPlayerEntity` (`blitz.js:1674`) içinde `this._pickUniqueColor(color, slotIndex)` komşu slot kontrast kuralı (`% 8` hatası!) yüzünden lobi renklerini sessizce farklı renklere çevirir; `_fillRemainingWithBots()` ise `KINGDOM_COLORS[slotIndex % 8]` kullanır. |
| **11** | **Canlıda `.fh-ab` (`FNara`/`GYarma`) 61px > 53px Taşması & 0 İşlevsellik** *(Puppeteer `m8` + Ajan 7, 16, 26, 29)* | FPS HUD'da yetenek butonları hem 8 px taşıyor hem de tıklanınca hiçbir şey yapmıyor! | **İki Ayrı Kesin Kök Neden:** (1) Görsel taşma: `client/css/fp.css:123,133` `.fh-ab { width: 6.6em; }` (800×600'de `1em=8px → 53px`) içindeki `<p>` `left: -1em; right: -1em;` ile `61px`'e taşar. (2) Ölü tıklama: `hud.js:580-581` `fp.in.warcryEdge = true` yazar, ama sonraki rAF karesinde `BEFORE_RENDER` sırasında `input.js:278` (`i.warcryEdge = edgeW`) `combat.js`'den ÖNCE çalışıp `false` ile ezer! |
| **12** | **Kış Dışı Yaz Açlığında Kırmızı Donma Efekti & Kışın Yeterli Ocakta "Aş Ocağı Yetersiz" Uyarısı** *(Ajan 10, 21, 25, 27)* | Yazın yemeği biten askerler neden donma (`regenState=2`) gösteriyor, kışın 10/14 ocak varken neden "ocak yetersiz" uyarısı çıkıyor? | **Aşırı Yüklenmiş Tek Bayrak (`winterSick` / `winterStatus='hungry'`):** `server/blitz.js:3888-3891` kış dışındaki `p.starving` durumuna `u.winterSick = true` atar (hız `0.85` — `STARVATION_DEBUFF=0.88` değil — ve `regenState=2` donma). Kışta ise hem `overHearth` hem `p.starving` aynı `winterStatus='hungry'` değerine çöker; `main.js:1650-1667` ölü `ws==='starving'` dalını kontrol edip kışın her `'hungry'` durumunda ocak yeterliliğine bakmadan `"Aş Ocağı yetersiz"` basar! |

---


## 3. Kök Nedenli Bug & Mantık Hataları Matrisi (`P0` / `P1` / `P2`)

Tüm 29 ajanın **290 ham bulgusu** kök neden bazında tekilleştirilerek **25 `P0`**, **34 `P1`** ve **16 `P2`** kaydına (toplam **75 benzersiz teknik hata**) indirgenmiştir. Her kayıt kesin dosya yolu, satır aralığı, yeniden üretim adımları ve uygulanabilir kod/formül çözüm yaklaşımı içerir.

---

### 3.1 Kritik (`P0`) Hatalar — Özet İndeks & Tam Mühendislik Kartları (`P0-01` – `P0-25`)

| ID | Kısa Başlık | Tespit Eden Ajanlar | Birincil Dosya(lar) | Hedef Faz |
|---|---|---|---|---|
| `P0-01` | Uzaktan Sunucu Çökertme (`non_fn_ack` + `ToPrimitive` DoS) | A7, A15, A20, A28 | `server/index.js`, `server/lobby.js`, `server/blitz.js`, `server/heroes/abilities.js` | Faz 0 |
| `P0-02` | Hesap Ele Geçirme (ATO): `continent:ended` Token Sızıntısı + `p_${token.slice(0,10)}` Çarpışması | A7, A11, A15, A20 | `server/blitz.js`, `server/index.js` | Faz 0 |
| `P0-03` | %100 Tam Harita Maphack (Sunucu & İstemci RTS Fog of War Sıfır) | A9, A20, A25, A29 | `server/blitz.js`, `server/fog.js`, `client/js/fog.js` | Faz 0 |
| `P0-04` | Sv.2+ Kışla Yıkımında `p.wood = NaN` Zehirlenmesi & Sonsuz Bedava Odun | A10, A15, A21, A29 | `server/blitz.js` | Faz 0 |
| `P0-05` | Kule Bas-Yık Sonsuz Kaynak Matbaası + Yükseltme %33.8 Negatif Arbitraj + Ekonomi Sv.2–5 %94 İade Kaybı | A3, A10, A15, A20, A21, A27, A29 | `server/blitz.js`, `client/js/main.js` | Faz 0 |
| `P0-06` | Paylaşılan `kule_player_token` Sessiz Devralma, Hayalet Soket Hijack & Aktif Sefer Soft-Lock | A1, A2, A3, A5, A7, A11, A12, A13, A15, A20, A28 | `server/index.js`, `server/lobby.js`, `server/blitz.js`, `client/js/main.js` | Faz 0 |
| `P0-07` | Deploy `0:00` Otomatik Yerleşimde Kalıcı `mode-landing in-deploy` Soft-Lock | A3, A5, A9, A30 | `server/lobby.js`, `client/js/main.js` | Faz 0 |
| `P0-08` | Lobi Hayalet Üye Deadlock (`deploy`/`running` Kopma) + `byToken` Sızıntısı + Bot Lobi Kilidi | A11, A20, A23, A28 | `server/lobby.js`, `server/blitz.js` | Faz 0 |
| `P0-09` | Reconnect / `m3` Kayıp 3B Arazi (`++mapLoadSeq` Yarışı, Çift Reconnect, `null` Cache & Hayalet Yapılar) | A2, A3, A9, A11, A16, A28, A30 | `server/index.js`, `client/js/main.js`, `client/js/scene.js` | Faz 0 |
| `P0-10` | `continent:newContinent` Sınırsız Kıta Sızıntısı + `unitIds` O(N²) CPU DoS + 18 dk 2.96s Tik & 204 KB Ağ Çöküşü | A10, A15, A20, A23 | `server/index.js`, `server/blitz.js`, `server/economy_config.js` | Faz 0 |
| `P0-11` | `_finishMatch()` Korumasız SQLite Çöküşü, Erken `claimMatchReward` Kilidi & Elenen Oyuncunun 1. Olması | A10, A21, A28 | `server/blitz.js`, `server/db.js`, `server/index.js` | Faz 0 |
| `P0-12` | 3-Yönlü `isCamp(99)` Merkez Sapması (+0.707m Kale) & 1-Hücre Duvar Gediği %89 NavGrid Mühürlenmesi + Komutan Sığmama | A7, A8, A18, A19, A29 | `server/blitz.js`, `server/navgrid.js`, `client/js/fp/*` | Faz 1 |
| `P0-13` | Sur Arkası `breachStructId` Deadlock, 2 Kat Surdan Kale Kesimi, Elenen Hayalet Surlar & Aynı-Tik Çift Ödül | A8, A18, A28 | `server/blitz.js` | Faz 1 |
| `P0-14` | `NavGrid` Min-Heap Taşması (`NaN`), `avoidZones` Bypass & `stuckTicks=3` vs `QUEUE_YIELD=4` Sonsuz A* Fırtınası | A8, A19 | `server/navgrid.js`, `server/blitz.js` | Faz 1 |
| `P0-15` | `FpCrowd` Ayrıştırma Sonrası Halka Ezmesi, %115.8 Tek Halka Taşması, ISO/Öklid Uyumsuzluğu & Attack-Token Yokluğu | A6, A19 | `server/heroes/fp_crowd.js`, `server/blitz.js` | Faz 1 |
| `P0-16` | FP Savaş Anti-Cheat & Fizik Kırıkları (`AIM_LEAD` Duvar-Hack, Parry 0-Hasar Stun, `u.dash` Stagger/`k.late`, Pulse-Sprint & `scaleTowerDamage` NaN) | A6, A7, A11, A15, A16, A18, A20 | `server/heroes/fp_combat.js`, `server/heroes/control.js`, `server/heroes/abilities.js`, `server/unit_mechanics.js` | Faz 1 |
| `P0-17` | `fp_orders.js:tickFollow` `hero.fy \|\| 1` 45° Refakat Sapması + Mancınık 15× `proj:rock` & Splash > Direkt Hasar | A7, A8, A18, A28 | `server/heroes/fp_orders.js`, `server/blitz.js` | Faz 1 |
| `P0-18` | RTS↔FPS Durum Makinesi Kırıkları (Ölü `fp.modeAt < at`, `teardown` `closing`, `load` Mevsim Yarışı, `refreshStale`/`prewarm` Kilidi, `exitFp` Dost-Sur Tuzağı) | A4, A11, A16, A23, A25, A26, A28, A29 | `client/js/fp/index.js`, `client/js/fp/state.js`, `client/js/fp/exit.js`, `server/heroes/control.js` | Faz 0 |
| `P0-19` | `fp/net.js` `pn=0` Boş Ring Eşleşmesi (+235.8m Snap) & `dive.js` `P×T(0,0,-back)` Matrisinin `resize()` ile Silinmesi | A11, A17 | `client/js/fp/net.js`, `client/js/fp/dive.js`, `client/js/fp/renderer.js` | Faz 0 |
| `P0-20` | FP 3B `BEFORE_RENDER` 1-Kare Bayat Kamera + Zero-Alloc & GPU/VRAM Sızıntıları (1936.6 ms Spike, 2.91M Tri, `flora`/`ground`/`units`/`__fpCtx`) | A17, A22, A23, A25, A28, A29, `m8` | `client/js/fp/renderer.js`, `flora.js`, `ground.js`, `units.js`, `structures.js`, `index.js` | Faz 2 |
| `P0-21` | Phaser 2B Render/HUD Darboğazları (`perf.js` Rest-Array, `worldfx.js` O(T×U) MapIterator, `_showSelBoxHud` 120 Hz Reflow & 10 Hz DOM Fırtınası) | A22, A27 | `client/js/perf.js`, `client/js/worldfx.js`, `client/js/scene.js`, `client/js/main.js` | Faz 2 |
| `P0-22` | Girdi & Kontrol Kırıkları (Mobil `_isTouchPtr`, Ölü FPS HUD Nara/Yarma, `free`-Modu HUD Saldırısı, PointerLock/Tab Yarışları, Android `backResult`) | A4, A7, A16, A26, A27, A29 | `client/js/scene.js`, `client/js/fp/input.js`, `hud.js`, `mobile/App.js` | Faz 0 |
| `P0-23` | Kritik UI/HUD Kırıkları (`d.alive` Kurt İni, Global `outline:none !important`, Pusula Çökmesi, `CreateScreen` Ad Silme, `#fpEye` 150px, SEÇ/`#wbTypes`) | A1, A2, A13, A14, A18, A26, A27, A30 | `client/js/fp/hud.js`, `eye.js`, `client/css/fp.css`, `style.css`, `lobbyUi.js`, `main.js`, `scene.js` | Faz 0/3 |
| `P0-24` | Blender (`bpy`) & Shader Bütünlük Kırıkları (`ice_frozen_n` %100 Negatif N.z, %32–44 Ters Normal, Bake Eksen/AO, Donuk Yay, 2B Gölge Boyama) | A24 | `art/fp/common.py`, `export_structs.py`, `export_units.py`, `make_ground.py`, `client/js/scene.js` | Faz 2 |
| `P0-25` | 4 Mevsim, Rüzgar & Gece-Gündüz Kırıkları (5 Kopuk 180° Zıt Rüzgar, Yazın Donma + Kayıp Ocak Sızıntısı, Gece-Gündüz Siyah Dikdörtgen Karo) | A9, A10, A21, A25 | `server/blitz.js`, `client/js/fp/sky.js`, `flora.js`, `weather.js`, `client/js/daynight.js`, `scene.js` | Faz 3 |

---

#### `P0-01` — Tek Paketle Uzaktan Node.js Sunucu Çökertme (`non_fn_ack` + `ToPrimitive` DoS)
- **Tespit Eden Ajanlar:** Ajan 7, Ajan 15, Ajan 20, Ajan 28
- **Tam Dosya Yolu & Satır:** `server/index.js:18-323` (`auth:21`, `lobby:create:71`, `buildBatch:147`, `heroAbility:322`), `server/lobby.js:128,159,172`, `server/blitz.js:2303,2623,2819,3574`, `server/heroes/abilities.js:73-74`
- **Matematiksel / Mantıksal Kök Neden:** (1) Socket.IO dinleyicileri `ack` parametresini `if (typeof ack === 'function')` kontrolü olmadan doğrudan `ack(...)` olarak çağırır; istemci `ack` yerine `{}` veya `123` yollarsa `TypeError: ack is not a function` fırlayarak tüm Node.js sürecini düşürür. (2) `Number(payload.x)` ve `String(payload.token)` çağrıları `JSON` nesneleri olan `{ toString: 1, valueOf: 1 }` üzerinde `TypeError: Cannot convert object to primitive value` fırlatır; Socket.IO handler'larında üst-seviye `try/catch` olmadığından tek paketle tüm sunucudaki tüm maçlar kapanır.
- **Yeniden Üretim (Repro):** Herhangi bir bağlanan istemciden `socket.emit('lobby:create', {}, 123)` veya `socket.emit('continent:heroAbility', { ability: 'breach', aimX: { toString: 1, valueOf: 1 } })` gönder → Node.js `exitCode = 1` (Ajan 15: **9/9** canlı sunucu süreci %100 çöktü; Ajan 7: **6/6** komut çöktü).
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // server/index.js — Tekil güvenli handler sarmalayıcı + primitive yardımcıları
  const safeAck = (ack, res) => { if (typeof ack === 'function') { try { ack(res); } catch {} } };
  const asNum = (v, fb = NaN) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : fb));
  const asStr = (v, max = 64) => (typeof v === 'string' ? v.slice(0, max) : '');
  const asObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : Object.create(null));

  function onSafe(socket, ev, fn) {
    socket.on(ev, (...args) => {
      const ack = typeof args[args.length - 1] === 'function' ? args.pop() : null;
      const data = asObj(args[0]);
      try { fn(data, (res) => safeAck(ack, res)); }
      catch (err) { console.error(`[socket:${ev}]`, err); safeAck(ack, { error: 'Geçersiz istek.' }); }
    });
  }
  ```

#### `P0-02` — Hesap Ele Geçirme (ATO): `continent:ended` Token Sızıntısı + `p_${token.slice(0,10)}` Çarpışması
- **Tespit Eden Ajanlar:** Ajan 7, Ajan 11, Ajan 15, Ajan 20
- **Tam Dosya Yolu & Satır:** `server/blitz.js:6897-6914` (`_finishMatch` → `ranking` içinde `token: p.token` → `io.to(this.roomName).emit('continent:ended', ...)`), `server/blitz.js:1671,6838` (`id: 'p_' + token.slice(0, 10)`), `server/index.js:24-31`
- **Matematiksel / Mantıksal Kök Neden:** (1) Maç bitiminde tüm odadaki herkese yayınlanan `continent:ended` `ranking` dizisi, rakiplerin tam gizli oturum anahtarı `p.token` alanını açık metin olarak içerir. Saldırgan bu token ile `socket.emit('auth', { token: victimToken })` çağırarak kurbanın SQLite profili, kupaları, sandıkları ve aktif maçları üzerinde tam hesap ele geçirme (ATO) yapar. (2) Oyuncu kimliği `p_${token.slice(0,10)}` olarak türetildiği için aynı 10-karakter öneke sahip iki token (`sharedprefA` ve `sharedprefB`) aynı `playerId`'yi üreterek `this.players.set(id, player)` ile mevcut oyuncunun krallığını siler/ele geçirir.
- **Yeniden Üretim (Repro):** (1) 8 kişilik maç bitir, `continent:ended` paketindeki `ranking[i].token` değerlerini oku ve yeni soketle `auth` ol. (2) `'tokenprefix1'` ve `'tokenprefix2'` tokenları ile aynı lobiye girip maçı başlat → `players.size === 1`.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) server/blitz.js:_finishMatch — token'ı yayından tamamen çıkar, sadece public playerId/slot/nick gönder:
  const ranking = players.map(p => ({ id: p.id, nick: p.nick, color: p.color, rank: p.rank, score: p.score, alive: p.alive, isBot: p.isBot }));
  // 2) server/blitz.js — playerId üretimi: deterministik olmayan veya tam SHA-256 hash:
  const crypto = require('crypto');
  const makePlayerId = (token) => 'p_' + crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 16);
  // 3) server/index.js:auth — token format/entropi doğrulaması (>=16 hex/url-safe char, istemci rastgele token'ını sunucu CSPRNG üretsin).
  ```

#### `P0-03` — %100 Tam Harita Maphack (Sunucu & İstemci RTS Fog of War Sıfır)
- **Tespit Eden Ajanlar:** Ajan 9, Ajan 20, Ajan 25, Ajan 29
- **Tam Dosya Yolu & Satır:** `server/blitz.js:6779-6830` (`_broadcastState`), `server/blitz.js:1-48` (sıfır `fog.js` import'u); ölü yetim dosyalar: `server/fog.js:1-244`, `client/js/fog.js:1-741`
- **Matematiksel / Mantıksal Kök Neden:** `BlitzContinent._broadcastState()` tüm kıtadaki düşman birimlerini (`u.x, u.y, u.hp, u.state`), düşman yapılarını, düşman kaynaklarını (`gold/wood/food`), düşman kapanlarını (`traps`) ve uzak savaş olaylarını tek bir `io.to(this.roomName).emit('continent:state', state)` paketinde her oyuncuya yayınlar. Eski 1v1 döneminden kalma `server/fog.js` ve `client/js/fog.js` hiç çağrılmaz. Canlıda (Ajan 9) tek köşe bölgesindeki oyuncu kıtadaki 5 kurt inini ve 7 krallığın tüm hareketlerini 0 sisle gördü.
- **Yeniden Üretim (Repro):** Herhangi bir 8-oyunculu maça gir, haritayı uzaklaştır veya DevTools'ta `socket.on('continent:state', console.log)` dinle → tüm haritanın tam verisi gelir.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // server/blitz.js — Oyuncu başına Area-of-Interest (AoI) & Takım Görüşü Filtresi:
  // 1) Görüş kaynakları: kendi+müttefik bölgeleri + her birim görüş yarıçapı (R_vis = 240..360) + Gözcü Kulesi/Kale.
  // 2) _buildStateForPlayer(viewer):
  //    - players: yalnız viewer ve müttefiklere tam gold/wood/food/storage; düşmanlara yalnız { id, nick, color, zoneCount, alive, eliminated }.
  //    - units: düşman birimleri yalnız viewer'ın görüş çemberi/bitişik keşfedilmiş bölgesindeyse dahil et (kapan/pusu hariç!).
  //    - structures: düşman yapıları keşfedilmiş (explored) ise son bilinen snapshot, aktif görüşteyse canlı HP; traps ASLA düşmana gönderilmez.
  // 3) Kısa vadede Faz 0'da düşman ekonomi+kapan+sis-dışı birimleri sunucudan süz; Faz 3'te istemci 2B/3B sis maskesini bağla.
  ```

#### `P0-04` — Sv.2+ Kışla Yıkımında `p.wood = NaN` Zehirlenmesi & Sonsuz Bedava Odun
- **Tespit Eden Ajanlar:** Ajan 10, Ajan 15, Ajan 21, Ajan 29
- **Tam Dosya Yolu & Satır:** `server/blitz.js:211-214` (`calcStructSpent`), `server/blitz.js:230-232` (`calcStructRefund`), `server/blitz.js:2652-2653` (`handleDemolishStruct`), `server/blitz.js:2520,2777` (`p.wood < cost.wood`)
- **Matematiksel / Mantıksal Kök Neden:** Kışla (Barracks) yükseltme maliyet nesneleri `BARRACKS_UPGRADE_COSTS[2..5]` içinde yalnız `{ gold }` tanımlıdır (`wood: undefined`). `calcStructSpent` içinde `w += c.wood` yürütülünce `number + undefined = NaN` olur. `handleDemolishStruct` `p.wood = Math.min(9999, p.wood + ref.wood)` çalıştırdığında `p.wood` kalıcı olarak `NaN` olur. Sonraki tüm inşa/yükseltme denetimlerinde `NaN < cost.wood === false` (IEEE-754) değerlendirildiği için oyuncunun tüm odun maliyetleri maç sonuna dek **0 (bedava)** olur!
- **Yeniden Üretim (Repro):** Kışla kur → Sv.2'ye yükselt → Kışlayı yık (`demolishStruct`) → `p.wood === NaN` → 65+ odun isteyen Çifte Kule / Mancınık / Taş Duvar sonsuz bedava basılır (Ajan 10 & Ajan 15 doğrulandı).
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // server/blitz.js:211-235 — Güvenli toplama + sıfır-NaN koruması + storageCap:
  g += (c.gold || 0);
  w += (c.wood || 0);
  // ve addResource(p, dGold, dWood, dFood) tek merkezi yardımcı:
  function addResource(p, g = 0, w = 0, f = 0) {
    const cap = p.storageCap || 1000;
    if (Number.isFinite(g)) p.gold = Math.max(0, Math.min(cap, (Number.isFinite(p.gold) ? p.gold : 0) + g));
    if (Number.isFinite(w)) p.wood = Math.max(0, Math.min(cap, (Number.isFinite(p.wood) ? p.wood : 0) + w));
    if (Number.isFinite(f)) p.food = Math.max(0, Math.min(cap, (Number.isFinite(p.food) ? p.food : 0) + f));
  }
  ```

#### `P0-05` — Kule Bas-Yık Sonsuz Kaynak Matbaası + Yükseltme %33.8 Negatif Arbitraj + Ekonomi Sv.2–5 %94 İade Kaybı
- **Tespit Eden Ajanlar:** Ajan 3, Ajan 10, Ajan 15, Ajan 20, Ajan 21, Ajan 27, Ajan 29
- **Tam Dosya Yolu & Satır:** `server/blitz.js:194-235` (`spentTier`, `calcStructSpent`, `calcStructRefund`), `server/blitz.js:2090-2097` (`handleUpgradeCell`), `server/blitz.js:2505-2565` (`handleBuildBatch`), `server/blitz.js:2640-2665` (`handleDemolishStruct`), `client/js/main.js:903-922` (`structRefund`)
- **Matematiksel / Mantıksal Kök Neden:** Üç koordineli kırık:
  1. **Kule Sonsuz Matbaa:** Doğrudan Çifte Kule (`t=5`, maliyet `65A/65O`) veya Mancınık (`t=6`, maliyet `95A/110O`) inşa edilip anında yıkıldığında `spentTier(t)` önceki kademelerin tüm toplamını (`1..t`) varsayıp `%50` iade verir (`t=5 → +78A/+84O = +13A/+19O net kâr`; `t=6 → +125A/+139O = +30A/+29O net kâr`). Ajan 15: 400 döngü **56.54 ms**'de `9999A/9999O`!
  2. **Kule Yükseltme %33.8 Negatif Arbitraj (Ajan 3):** `handleUpgradeCell` Ateş (`45/45`) → Çifte (`65/65`) yükseltmesinde fark bedeli (`20/20`) yerine tam `65/65` keser; istemci `main.js:910` yıkım iadesini `+22/+22` gösterdiğinden yık+yeniden kur (`43/43`) yükseltmekten (`65/65`) `%33.8` ucuz görünür.
  3. **Ekonomi/Kışla Sv.2–5 %94 İade Kaybı (Ajan 10/21):** `calcStructSpent` yalnızca `BARRACKS` yükseltmelerini toplar; `FARM/LUMBER/MINE/HEARTH/STORAGE/WATCHTOWER` Sv.2–5 yükseltme harcamaları (`510+` kaynak) `calcStructRefund`'da yok sayılır (`+15` iade, `%94.1` kayıp).
- **Yeniden Üretim (Repro):** `buildBatch` ile Çifte Kule (`tier:5`) kur → anında `demolishStruct` → altın `+13`, odun `+19` artar; 400 kez tekrarla → `9999/9999`.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // Her yapı nesnesine gerçek harcanan bütçe defteri yaz (SSOT):
  // st.spent = { gold: cost.gold, wood: cost.wood, food: cost.food || 0 };
  // 1) handleUpgradeCell: yalnız fark maliyeti kes:
  //    diffGold = Math.max(5, nextCost.gold - prevCost.gold), diffWood = Math.max(5, nextCost.wood - prevCost.wood)
  //    st.spent.gold += diffGold; st.spent.wood += diffWood;
  // 2) handleUpgradeStruct (ekonomi/kışla Sv.2..5):
  //    st.spent.gold += (upgCost.gold || 0); st.spent.wood += (upgCost.wood || 0);
  // 3) calcStructRefund(st):
  //    return { gold: Math.floor(st.spent.gold * 0.5), wood: Math.floor(st.spent.wood * 0.5) };
  //    Matematiksel değişmez: refund <= 0.5 * gerçek_harcanan -> arbitraj KESİNLİKLE İMKÂNSIZ!
  // 4) İstemci main.js:910 sunucudan gelen st.spent veya paylaşılan shared/economy_formulas.js ile birebir eşleşir.
  ```

#### `P0-06` — Paylaşılan `kule_player_token` Sessiz Soket Devralma, Hayalet Soket Hijack & Aktif Sefer Soft-Lock
- **Tespit Eden Ajanlar:** Ajan 1, Ajan 2, Ajan 3, Ajan 5, Ajan 7, Ajan 11, Ajan 12, Ajan 13, Ajan 15, Ajan 20, Ajan 28 *(en çok teyit edilen P0 — 11 ajan!)*
- **Tam Dosya Yolu & Satır:** `server/index.js:18-323` (`auth:21-48`, `lobbyGuard:68`, 18 `continent:*` dinleyicisi), `server/lobby.js:194-203`, `server/blitz.js:1846-1855`, `client/js/main.js:17-18,1360-1420`
- **Matematiksel / Mantıksal Kök Neden:** (1) `main.js:17-18` `localStorage.getItem('kule_player_token')` paylaşır. (2) Aynı token ile 2. sekme bağlandığında `lobby.js:197` ve `blitz.js:1851` `m.socketId = socket.id` / `p.socketId = socket.id` yapar ama eski soketi ne odadan (`socket.leave(...)`) çıkarır ne de keser. (3) `server/index.js`'teki 18 `continent:*` ve lobi olayı (özellikle `heroAbility:breach`, `commandUnits`, `lobby:leave`) yalnız `socket.data.token` kontrol edip `p.socketId === socket.id` fencinglemesi yapmadığı için eski sekme yeni sekmenin maçını/ordusunu kontrol eder (Ajan 7 & Ajan 11 Suite 5B: oda soketi `8→9`). (4) Eski sekme bildirim almadığı için 3.5+ dk sessiz donar; ana ekrana döndüğünde ise `"Önce bulunduğun seferden ayrılmalısın."` mesajı verip çıkış/geri-dönüş düğmesi sunmaz.
- **Yeniden Üretim (Repro):** Aynı tarayıcıda 2 sekme aç → Sekme 1 ile maça gir → Sekme 2'yi aç → Sekme 1 donar ama `commandUnits`/`breach` paketleri hâlâ kabul edilir; yeni oda kurmaya kalkışınca soft-lock oluşur.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // server/index.js — Token -> Aktif Socket fencingleme haritası:
  const activeSocketByToken = new Map();
  // auth içinde:
  const prev = activeSocketByToken.get(token);
  if (prev && prev.id !== socket.id) {
    for (const room of prev.rooms) { if (room !== prev.id) prev.leave(room); }
    prev.data.displaced = true;
    prev.emit('session:displaced', { reason: 'Başka bir sekme/cihaz bu hesapla bağlandı.' });
  }
  activeSocketByToken.set(token, socket);
  // Her lobby:* ve continent:* handler başında:
  if (socket.data.displaced || activeSocketByToken.get(socket.data.token)?.id !== socket.id) {
    return safeAck(ack, { error: 'Oturum başka bir sekmede devralındı.', code: 'SESSION_DISPLACED' });
  }
  // İstemci: session:displaced alınca açık bir banner + "Bu Sekmede Devral" / "Yeni Misafir Oturumu" ve aktif sefer varsa "Sefere Dön / Seferden Ayrıl" butonu göster.
  ```

#### `P0-07` — Deploy `0:00` Otomatik Yerleşimde Kalıcı `mode-landing in-deploy` Soft-Lock
- **Tespit Eden Ajanlar:** Ajan 3, Ajan 5 (2× bağımsız), Ajan 9 + Ajan 30 kod doğrulaması
- **Tam Dosya Yolu & Satır:** `server/lobby.js:474-498` (`_finishDeploy`), `server/lobby.js:735,773,788`, `client/js/main.js:1426-1463` (`continent:state` handler), `client/js/lobbyUi.js` (`DeployScreen`)
- **Matematiksel / Mantıksal Kök Neden:** Deploy aşamasında soket `continent.roomName` odasına alınır (`lobby.js:773`). Sayaç `0:00` olduğunda `_finishDeploy()` (`lobby.js:484-485`) `continent:init` (ki `enterPlayingMode` açar) ve `lobby:state` (`status: 'running'`, ki `DeployScreen`'i kapatır) olaylarını yalnızca `m.socketId`'ye gönderir (`lobby.js:735,788`). Herhangi bir kısa kopma/soket değişimi/kayıp ack veya çoklu sekme durumunda istemci `continent:init`'i kaçırır ama `continent:state` (`st.status === 'running'`) almaya devam eder. `client/js/main.js:1426-1463` `st.status === 'running'` geldiğinde `mode-landing` ve `in-deploy` sınıflarını temizleyip oynanışa geçmez; kullanıcı `KIYINI SEÇ 0:00` altında kilitlenir.
- **Yeniden Üretim (Repro):** Hızlı Sefer başlat → kıyı seçmeden deploy sayacının `0:00`'a inmesini bekle (veya deploy sırasında arka soket yenilenmesi yaşa) → altta botlar savaşırken üstte `#app="mode-landing in-deploy"` kalıcı kilitlenir.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) server/lobby.js:_finishDeploy — continent:init ve lobby:state'i oda+aktif sokete garantili yolla:
  io.to(lobby.continent.roomName).emit('lobby:state', lobby.toClientState());
  // ve her insan üye için aktif socketId'yi activeSocketByToken üzerinden çözüp continent:init + ack ile ilet.
  // 2) client/js/main.js — continent:state içinde durum kurtarma (self-healing):
  if (st.status === 'running' && (document.getElementById('app').classList.contains('in-deploy') || !store.playing)) {
    socket.emit('continent:requestInit', {}, (res) => { if (res?.init) applyContinentInit(res.init); });
  }
  ```

#### `P0-08` — Lobi Hayalet Üye Deadlock (`deploy`/`running` Kopma) + `byToken` Sızıntısı + Bot Lobi Kilidi
- **Tespit Eden Ajanlar:** Ajan 11, Ajan 20, Ajan 23, Ajan 28
- **Tam Dosya Yolu & Satır:** `server/lobby.js:194-205,222-242,350-355,442-463,562-569,751-795`, `server/blitz.js:6844-6853`
- **Matematiksel / Mantıksal Kök Neden:** (1) `lobby.js:222-238` (`handleDisconnect`): Lobi `status === 'deploy'` veya `'running'` iken oyuncu koptuğunda `byToken` temizlenmez, `m.connected = false` bırakılır ve geri dönüş/iptal zamanlayıcısı kurulmaz — tüm oyuncular kopsa bile oda + `BlitzContinent` + `10 Hz` interval sonsuza kadar yaşar (Ajan 11: `alive=true, timers=0` zombi lobi; Ajan 23: `byToken` kalıcı RAM sızıntısı). (2) `blitz.js:6846` lobi botlarını `isBot: false` oluşturur ve maç sonunda `returnToLobby()` (`lobby.js:562-569`) onları kaldırmadığı/sıfırlamadığı için lobi sonsuza dek kilitlenir. (3) `updateSettings` (`lobby.js:350-355`) `maxPlayers` küçültülürken mevcut botları budamaz (`members.size > maxPlayers` → oyun başlayamaz).
- **Yeniden Üretim (Repro):** 2 oyunculu lobiyi başlat → deploy fazında her iki istemcinin soketini kapat → `lobby.status` kalıcı `'deploy'`, `byToken` ve kıta bellekte kalır.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // server/lobby.js:
  // 1) handleDisconnect(deploy/running): 90s grace timer başlat; tüm insanlar >=90s kopuksa lobby.destroy() + continent.destroy() + byToken.delete(token).
  // 2) _finishMatch sonrası returnToLobby: disconnected + bot üyeleri temizle veya botlara gerçek isBot:true ata (blitz.js:6846).
  // 3) updateSettings: maxPlayers düşürülürse fazla botları sondan çıkar; aksi hâlde insan sayısı > newMax ise açık hata döndür.
  ```

#### `P0-09` — Reconnect / `m3` Kayıp 3B Arazi (`ensureContinentMap` `++mapLoadSeq` Yarışı, Çift Reconnect, `null` Cache & Hayalet Yapılar)
- **Tespit Eden Ajanlar:** Ajan 2, Ajan 3, Ajan 9, Ajan 11, Ajan 16, Ajan 28 + Ajan 30 satır doğrulaması
- **Tam Dosya Yolu & Satır:** `server/index.js:37-38`, `client/js/main.js:1390,1416,1475-1522`, `client/js/scene.js:476,678,3420`
- **Matematiksel / Mantıksal Kök Neden:** Dörtlü yarış zinciri:
  1. `server/index.js:37-38` reconnect'te HEM `continent:reconnect` emit eder HEM `auth` ack'ında `res.continent` döner → `main.js:1390,1416` `applyContinentInit()`'i arka arkaya **2 kez** çalıştırır.
  2. `main.js:1491-1503` (`ensureContinentMap`): `const seq = ++mapLoadSeq;` ifadesi `if (mapId === store.mapId) return;` kontrolünden **ÖNCE** gelir! 1. çağrı `seq=1`, `store.mapId='m3'`, `store.continent3d=null` yapıp `fetchMapMeta('m3')` başlatır; milisaniye sonraki 2. çağrı `mapLoadSeq`'i `2` yapıp erken döner → 1. `fetchMapMeta` döndüğünde `seq !== mapLoadSeq` (`1 !== 2`) diyerek **`meta`'yı çöpe atar!** `store.continent3d` kalıcı `null` kalır → 0 karo indirilir, birimler okyanus üzerinde yüzer.
  3. `main.js:1487`: Ağ kesintisinde `fetchMapMeta` başarısız sonucu `mapMetaCache.set(mapId, null)` olarak önbelleğe yazar ve bir daha asla denemez.
  4. `main.js:1495`: `store.scene` henüz `preload()` aşamasındayken `switchContinentMap` çağrılırsa `store.scene === null` olduğundan düşer; ayrıca `applyContinentInit` `store.structures = []` sıfırlamadığı için eski maçın hayalet binaları ekranda kalır.
- **Yeniden Üretim (Repro):** `m3` veya herhangi bir maça gir, sayfayı yenile (`F5`) → `continent:reconnect` + `auth` ack çift gelir → `store.continent3d === null` → arazi kayıp, birimler su üstünde.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) server/index.js:37-38 — Reconnect payload'ını YALNIZ auth ack (res.continent) içinde gönder, mükerrer continent:reconnect emit'ini kaldır.
  // 2) client/js/main.js:1475-1522:
  async function fetchMapMeta(mapId) {
    if (mapMetaCache.has(mapId)) return mapMetaCache.get(mapId);
    const res = await fetch(`/assets/continent/map_${mapId}_meta.json`);
    if (!res.ok) return null; // HATA DURUMUNU CACHE'E YAZMA!
    const data = await res.json();
    mapMetaCache.set(mapId, data);
    return data;
  }
  async function ensureContinentMap(mapId) {
    if (!mapId) return;
    if (mapId === store.mapId && store.continent3d) return; // Zaten yüklüyse seq'i ARTIRMA!
    if (mapId === store.mapId && mapLoadInFlight === mapId) return; // Aynı harita yükleniyorsa iptal ETME!
    const seq = ++mapLoadSeq;
    mapLoadInFlight = mapId;
    store.mapId = mapId;
    store.continent3d = null;
    const meta = await fetchMapMeta(mapId);
    if (seq !== mapLoadSeq) return;
    mapLoadInFlight = null;
    if (!meta) return;
    store.continent3d = meta;
    if (store.scene?.switchContinentMap) store.scene.switchContinentMap(mapId, meta);
    else store.pendingMapSwitch = { mapId, meta }; // scene.create() içinde mutlaka tüket!
  }
  // 3) applyContinentInit: store.structures = []; store.units = []; store.traps = []; sıfırla.
  ```

#### `P0-10` — `continent:newContinent` Sınırsız Kıta Sızıntısı + `unitIds` O(N²) CPU DoS + 18 dk 2.96s Tik & 204 KB Ağ Çöküşü
- **Tespit Eden Ajanlar:** Ajan 10, Ajan 15, Ajan 20, Ajan 23
- **Tam Dosya Yolu & Satır:** `server/index.js:116-123` (`continent:newContinent`), `server/blitz.js:2303-2332` (`handleCommandUnits`), `server/blitz.js:5595-5660` (`_tickProduction`), `server/blitz.js:6779-6830` (`_broadcastState`), `server/economy_config.js`
- **Matematiksel / Mantıksal Kök Neden:** Üç büyük ölçek/DoS çöküşü:
  1. `continent:newContinent`: Yetkisiz istemci her emit'te yeni bir `BlitzContinent` + `setInterval(100ms)` doğurur ve eski kıtayı yok etmez (Ajan 15: `804 ms`'de `8` kalıcı sızan kıta/timer).
  2. `handleCommandUnits`: `unitIds` dizisinde boyut sınırı ve tekilleştirme (`Set`) yok; `1200` yinelenen ID gönderildiğinde iç döngü `O(N²)` çalışır (**`278.71 ms`** tek çağrı — 10 Hz sunucu tik bütçesinin 2.8 katı!).
  3. **18 dk Uzun Maç Çöküşü (Ajan 10):** Bölge başına Kışla sayısı veya krallık toplam ordu tavanı (`MAX_ARMY_CAP`) olmadığından 18 dk'da **`695` birim** oluşur → `nav.findPath` **`219.017`** çağrı (`173.6 sn` CPU), tek tik **`2959.5 ms` (~3 sn donma)**, `627` adet `>100 ms` tik ve `continent:state` tam-snapshot paketi **`203.7 KB / 100 ms`** (`16.3 MB/sn` tek oda bant genişliği)!
- **Yeniden Üretim (Repro):** (1) 8× `continent:newContinent` emit et. (2) `commandUnits({ unitIds: Array(1200).fill(validId), ... })` yolla. (3) 18 dk 8-oyunculu bot maçı koştur.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) continent:newContinent olayını üretimden kaldır veya yalnız admin/lobi içi tekil aktif kıta garantisine bağla.
  // 2) handleCommandUnits: const uniqueIds = [...new Set(rawIds.slice(0, 120))]; (maks 120 benzersiz birim).
  // 3) Ordu/Kışla tavanı + Delta State:
  //    - MAX_ARMY_PER_PLAYER = 45 (veya 25 + zoneCount * 5, tavan 60); bölge başına maks 2 Kışla.
  //    - _broadcastState: Tam JSON yerine yalnız değişen alanları (delta + int16 quantized pos) ve AoI filtreli yayınla -> 204 KB -> <12 KB/tik!
  ```

#### `P0-11` — `_finishMatch()` Korumasız SQLite Çöküşü, Erken `claimMatchReward` Kilidi & Elenen Oyuncunun 1. Olması
- **Tespit Eden Ajanlar:** Ajan 10, Ajan 21, Ajan 28
- **Tam Dosya Yolu & Satır:** `server/blitz.js:6891-6950` (`_finishMatch`), `server/blitz.js:1100-1120` (sıralama), `server/db.js:482-535` (`recordMatchResult`, `claimMatchReward`), `server/index.js:295-315`
- **Matematiksel / Mantıksal Kök Neden:** (1) `_finishMatch()` içinde `db.recordMatchResult(...)` `try/catch` olmadan çağrılır; SQLite kilit/disk hatası fırlarsa `continent:ended` yayınlanmaz ve `lobby.returnToLobby()` hiç çalışmaz (maç sonsuza dek asılı kalır). (2) `claimMatchReward` önce ödül kilidini işaretleyip sonra sandık/kupa eklediği için hata anında oyuncunun ödülü kalıcı yanar. (3) Sıralama algoritması elenen oyuncuların `eliminated` durumunu birincil anahtar yapmadan `score` ile sıraladığı için, erken elenip yüksek puanda kalan oyuncu hâlâ hayatta olan krallığın önünde **1. (kazanan)** ilan edilebilir!
- **Yeniden Üretim (Repro):** 1000 puan toplayıp son dakika tüm bölgelerini kaybederek elen, diğer oyuncu 1 bölge 400 puanla hayatta kalsın → süre bitiminde elenen oyuncu `rank = 1` alır.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) Sıralama önceliği: hayatta olanlar DAİMA elenenlerden üstte, sonra zoneCount, sonra score:
  list.sort((a, b) => (b.alive - a.alive) || (b.zones - a.zones) || (b.score - a.score) || ((b.eliminatedAt || Infinity) - (a.eliminatedAt || Infinity)));
  // 2) _finishMatch: DB yazımını SQLite transaction + try/catch içine al; hata olsa bile continent:ended ve returnToLobby KESİN çalışsın.
  // 3) claimMatchReward: BEGIN IMMEDIATE transaction içinde atomik kontrol+ekleme+işaretleme yap.
  ```

#### `P0-12` — 3-Yönlü `isCamp(99)` Yapı Merkezi Sapması (+0.707m Kale) & 1-Hücre Duvar Gediği %89 NavGrid Mühürlenmesi + Komutan Sığmama
- **Tespit Eden Ajanlar:** Ajan 7, Ajan 8, Ajan 18, Ajan 19, Ajan 29
- **Tam Dosya Yolu & Satır:** `server/blitz.js:186` (`isCamp`), `server/navgrid.js:76-152` (`rebuild`, `footprint`, `WALL_RADIUS`), `server/heroes/fp_combat.js` & `client/js/fp/structures_data.js`, `ground_data.js`, `flora_data.js`, `juice.js` (15–17 FP modülü)
- **Matematiksel / Mantıksal Kök Neden:** (1) `isCamp(t)` bazı yerlerde `t >= 11` (ki `99 = MAIN_CASTLE` dahil!) bazı yerlerde `t >= 11 && t <= 17` olarak tanımlıdır; bu yüzden Ana Kale (99) 1×1 yerine 2×2 yarım-hücre kaydırılarak **+0.707 m** (ve Outpost -0.707 m) ofsetle çizilir — 3B bina, 3B zemin yaması, 3B flora kesimi ve sunucu hitbox merkezi birbirinden kopar. (2) 1 hücre genişliğindeki duvar gediği (`CELL = 24`), `NavGrid` hücre boyu (`12`) ve şişirme yarıçapı (`inflate = 13.5`) yüzünden 200 test konumunun **178'inde (%89.0)** tamamen geçilmez olarak mühürlenir! Açık kalan %11'de ise duvarlar arası net boşluk `11.758` birim, Komutan çarpışma yarıçapı `12.113` birim (`-0.711` boşluk) olduğundan Komutan kendi yıkıp açtığı 1-hücre gedikten **fiziksel olarak geçemez**!
- **Yeniden Üretim (Repro):** 1 duvar sırası kurup ortasından 1 taş duvar yık (gedik aç) → 200 rastgele pozisyonun %89'unda A* yol bulamaz; kalan %11'de Komutan gediğe takılır (Ajan 8).
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) shared/structures_meta.js (SSOT):
  export const isCamp = (t) => t >= 11 && t <= 17; // 99 (CASTLE) KESİNLİKLE ayrı footprint tablosunda!
  export const structWorldCenter = (gx, gy, type) => { /* tek deterministik formül, sunucu + 2B + 3B aynı import */ };
  // 2) server/navgrid.js + duvar çarpışma yarıçapı:
  //    Duvar hücre boyu = 24, duvar fiziksel yarıçapı R_wall = 8.0 (çap 16), 1-hücre gedikte net açıklık: 2*24 - 2*8.0 = 32.0 birim!
  //    Komutan yarıçapı R_hero = 10.5 (çap 21.0 < 32.0 -> +11.0 birim rahat geçiş) ve NavGrid hücre çözünürlüğü = 8 (veya 6) ile %0 mühürlenme!
  ```

#### `P0-13` — Sur Arkası `breachStructId` Kalıcı Deadlock, 2 Kat Sur İçinden Kale Kesimi, Elenen Hayalet Surlar & Aynı-Tik Çift Ödül
- **Tespit Eden Ajanlar:** Ajan 8, Ajan 18, Ajan 28
- **Tam Dosya Yolu & Satır:** `server/blitz.js:3220-3290` (`breachStructId` / hedef seçimi), `server/blitz.js:4180-4270` (yakın dövüş & kale vuruşu), `server/blitz.js:4890-4960` (`_handleCastleDestruction` / elenme temizliği)
- **Matematiksel / Mantıksal Kök Neden:** Dörtlü kuşatma kırığı:
  1. **Sur Arkası Deadlock (Ajan 8):** Sur arkasındaki düşman okçuya saldıran 6 atlıya yol kapalı olduğunda sistem bir duvarı `breachStructId` atar ama okçu hâlâ menzil/aggro önceliğinde olduğu için atlılar ne duvarı vurur ne geri döner (**0 duvar hasarı, 1192 donuk birim-tik**).
  2. **2 Kat Surdan Kale Kesimi (Ajan 8):** Ana Kale yarıçapı + yakın dövüş erişimi (`reach + castleR`), 2 katman Taş Duvarın toplam kalınlığını geçtiği ve duvar arası görüş/engel (LOS/wall-block) denetimi yapılmadığı için piyadeler 40 sağlam Taş Duvar (`18.400 HP`) arkasındaki Kaleyi **0 duvar hasarıyla** (`castleHp = -34`) yıkar!
  3. **Elenen Hayalet Surlar:** Oyuncu elendiğinde yıkılmayan duvar/kuleler haritada sahipsiz hayalet engel olarak kalır ve yolları tıkar.
  4. **Aynı-Tik Kale Yıkımı (Ajan 28):** Aynı tikte 2 birim kaleyi `<= 0` HP'ye indirirse elenme/ele geçirme ödülü 2 kez tetiklenebilir ve ölen krallığın aynı tikte doğan/saldıran birimleri hayalet olarak kalır.
- **Yeniden Üretim (Repro):** Kaleyi 2 katman Taş Duvarla çevir, dışarıya 8 piyade koy → duvarlara 0 hasar vererek kale yıkılır. Sur arkasına 1 okçu + dışarı 6 atlı koy → 25 sn'de 0 duvar hasarı, 4/4 atlı donuk.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) Melee saldırı duvar blokajı: hedef yapı/birim ile saldıran arasında başka düşman duvarı/yapısı kesiyorsa saldırıyı o duvara yönlendir (melee LOS check).
  // 2) breachStructId önceliği: birim bir duvarı kırmak üzere atanmışsa ve hedefe NavGrid yolu yoksa, breachStructId yıkılana dek hedef değişimi kilitlenir.
  // 3) Kale yıkımı idempotent koruma: if (zone.castleDestroyedThisTick || zone.ownerId === killerId) return; + elenen oyuncunun tüm yapı/duvarlarını ya temizle ya nötr harabeye çevir.
  ```

#### `P0-14` — `NavGrid` Sabit Min-Heap Taşması (`NaN` Bozulması), `avoidZones` Güvenli Rota Bypass'ı & `stuckTicks=3` vs `QUEUE_YIELD=4` Sonsuz A* Fırtınası
- **Tespit Eden Ajanlar:** Ajan 8, Ajan 19
- **Tam Dosya Yolu & Satır:** `server/navgrid.js:35-68` (`MinHeap` sabit kapasite, duplicate push), `server/navgrid.js:245-315` (`findPath`, `avoidZones`), `server/blitz.js:3590-3665` (`_stepAlongPath`, `stuckTicks`, `QUEUE_YIELD_TICKS`)
- **Matematiksel / Mantıksal Kök Neden:** (1) `NavGrid` ikili min-heap'i sabit boyutlu `Int32Array`/`Float32Array` kullanır ama decrease-key yerine aynı düğümü tekrar push eder; açık liste kapasiteyi aştığında dizi sonundan taşarak `undefined` okur → `fScore` `NaN` olur ve A* döngüsü bozuk yol veya sonsuz/erken çıkış üretir. (2) `avoidZones` yalnız başlangıç/bitiş veya belirli kenar kontrolünde uygulandığı için birimler düşman kule menzilinden kaçınmak yerine doğrudan içine dalar. (3) Dar geçitte sırasını bekleyen birim `QUEUE_YIELD_TICKS = 4` (4 tik bekle) kullanırken, sıkışma sayacı `stuckTicks >= 3` eşiğinde tetiklenir (`3 < 4`!) → her 3 tikte bir tüm ordu `stuckTicks: 0→1→2→3→0` döngüsüyle sonsuz A* yeniden hesaplama fırtınasına girer (Ajan 8: `28.3 A*/sn`; Ajan 10: 18 dk'da **`219.017`** A* çağrısı = `173.6 sn` CPU!).
- **Yeniden Üretim (Repro):** 24–30 askere dar bir gedikten tek hedefe `attackMove` ver → her 300 ms'de bir tüm birimler eşzamanlı `findPath` çağırır.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) server/navgrid.js — İndeksli Decrease-Key Binary Heap (kapasite <= W*H kesin garantili, sıfır taşma):
  //    heapPos[nodeIdx] = -1; eğer node zaten heap'teyse push etme, fScore[node] güncelle ve siftUp(heapPos[node]) çağır!
  // 2) server/blitz.js — Sıkışma/Sıra uyumu:
  //    QUEUE_YIELD_TICKS = 4 iken stuckTicks eşiği >= 8 (veya yield süresince stuckTicks artırılmaz!) + birim başına 1.0–1.5 sn repath cooldown + flow/shared group path cache!
  ```

#### `P0-15` — `FpCrowd` Ayrıştırma Sonrası Halka Ezmesi, %115.8 Tek Halka Taşması, ISO/Öklid Uyumsuzluğu & Attack-Token Yokluğu
- **Tespit Eden Ajanlar:** Ajan 6, Ajan 19
- **Tam Dosya Yolu & Satır:** `server/heroes/fp_crowd.js:18-295`, `server/blitz.js:3680-3770` (ayrıştırma / `_stepUnits` sıralaması)
- **Matematiksel / Mantıksal Kök Neden:** (1) `FpCrowd`, düşman birimlerin hedef konumlarını fiziksel birim-birim ve birim-bina ayrıştırmasından (separation) **SONRA** uyguladığı/ezdiği için askerler kulelerin içine gömülür (Ajan 6: **44 birim-tik** kule içi, `9.74 < 13.73`). (2) 1v25 yakın dövüşte tüm ekstra askerler tek bir `outer` halkasına sıkıştırılır; çevre kapasitesi `%115.8` taşarak **`12.34` birim gömülme (%76 çap)**, 9× ağır üst üste binme ve **529 walk↔idle titremesi** üretir. (3) `FpCrowd` Öklid çemberi üretirken 2B dünya izometrik (`ISO_Y = 0.5..0.58`) mesafe kullandığından kuzey-güney askerler eliptik sıkışır. (4) Eşzamanlı saldırı jetonu (attack-token) olmadığından 15–25 asker aynı saniyede `15 vuruş/sn` (tek tikte 4 vuruş, `234–240` DPS) vurarak Sv.1 Komutanı (`540 HP`) **`2.6 – 4.1 sn`** içinde eritir!
- **Yeniden Üretim (Repro):** `sim_agent_6.js` 1v25 yakın dövüş senaryosunu çalıştır → `100/100` tikte `outer` halka taşması, `12.34` penetrasyon, 2.6 sn komutan ölümü.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // server/heroes/fp_crowd.js:
  // 1) Çoklu halka mimarisi: inner (maks 6 slot, R=22) -> mid (maks 10 slot, R=40) -> outer (maks 16 slot, R=58) + histerezisli (deadband 3.5u) slot kilidi (529 titremeyi bitirir).
  // 2) Sıra düzeltmesi: FpCrowd önce hedef yönlendirme kuvveti üretir, ARDINDAN birim-birim & birim-bina ayrıştırma (collision resolve) son sözü söyler (0 bina gömülmesi).
  // 3) Attack-Token havuzu: Her komutan/birim üzerinde aynı anda en fazla MAX_MELEE_SLOTS = 3..4 aktif saldırı jetonu (300ms min vuruş aralığı) — 1v25 hayatta kalma 2.6s -> 8-12s taktiksel düelloya döner!
  ```

#### `P0-16` — FP Savaş Anti-Cheat & Fizik Kırıkları (`AIM_LEAD` Duvar-Hack, Parry 0-Hasar Stun, `u.dash` Stagger/`k.late`, Pulse-Sprint & `scaleTowerDamage` NaN)
- **Tespit Eden Ajanlar:** Ajan 6, Ajan 7, Ajan 11, Ajan 15, Ajan 16, Ajan 18, Ajan 20
- **Tam Dosya Yolu & Satır:** `server/heroes/fp_combat.js:85-165,240-335`, `server/heroes/control.js:110-245`, `server/heroes/abilities.js:70-130`, `server/unit_mechanics.js:140-175`
- **Matematiksel / Mantıksal Kök Neden:** Altı adet kritik sunucu savaş/anti-cheat kırığı:
  1. **`AIM_LEAD` + `lineClear` Duvar-Hack & +%39 Reach:** `fp_combat.js` saldırı menzilini nişan doğrultusunda ileri projekte ederken duvar LOS denetimini başlangıç-hedef yerine kaydırılmış noktada atladığı için duvar arkasındaki düşman vurulur ve efektif menzil **+%39** uzar.
  2. **Parry 0-Hasar Stun/Knock/Cleave:** Başarılı kalkan/parry bloğu hasarı `0` yaptığı hâlde `stagger`, geri itme ve `cleave` yayılımını kesmez.
  3. **`u.dash` Stagger Bypass & `k.late` +%150 `dt`:** `control.js` `u.dash` aktifken sersemleme (stagger) kilidini atlar; ayrıca istemci paket geç kalma telafisi `k.late` asimetrik sınırlanarak 2.00 sn gerçek zamanda `2.53 sn` (**+%26.5** sürekli, tek hamlede **+%150**) ekstra hareket süresi verir.
  4. **Pulse-Sprint %67 Bedava Stamina & Bina Tunneling:** 300 ms aralıklı `sprint:true/false` darbeleri stamina kesim penceresini atlatır (Ajan 11: `35.84 m` için `39` yerine `13` stamina = **%66.7 hile**); büyük `dt` adımında swept-circle çarpışma olmadığı için Komutan katı kule/duvar içinden tüneller.
  5. **`scaleTowerDamage` `NaN` Ölümsüz Zombi:** `unit_mechanics.js` geçersiz/eksik kule hasarı veya çarpan geldiğinde `NaN` üretir → `u.hp -= NaN` → `u.hp = NaN` → `u.hp <= 0` daima `false` olduğundan birim **ölümsüz zombiye** dönüşür!
- **Yeniden Üretim (Repro):** (1) 300 ms periyotlu `sprint` aç/kapa input gönder → %66.7 az stamina harca. (2) Duvarın 0.5m gerisinden `AIM_LEAD` ile saldır → duvar arkası hasar. (3) `scaleTowerDamage` içine `undefined` çarpan ver → `u.hp === NaN`.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) control.js: Sürekli stamina entegrasyonu (sprint aktif her gerçek adım dt için stamina -= SPRINT_COST * dt), k.late tavanı simetrik <= 0.08s ve toplam zaman bütçesi kredi havuzu (token-bucket <= 1.05x gerçek zaman).
  // 2) Swept-circle / alt-adım (substep <= 4u) çarpışma çözümü ile 0 bina tunneling; stagger aktifken dash kesin reddedilir.
  // 3) fp_combat.js: Gerçek (hero -> target) duvar/engel raycast'i (AIM_LEAD olmadan) + parry başarılıysa stun/knock/cleave iptal.
  // 4) unit_mechanics.js: applyDamage(u, dmg) içinde if (!Number.isFinite(dmg) || dmg <= 0) return 0; + if (!Number.isFinite(u.hp)) u.hp = 0;.
  ```

#### `P0-17` — `fp_orders.js:tickFollow` `hero.fy || 1` 45° Refakat Sapması + Mancınık 15× `proj:rock` & Splash > Direkt Hasar
- **Tespit Eden Ajanlar:** Ajan 7, Ajan 8, Ajan 18, Ajan 28
- **Tam Dosya Yolu & Satır:** `server/heroes/fp_orders.js:118-132` (`tickFollow`), `server/blitz.js:4610-4675` (mancınık atışı, `proj:rock` ve splash hasarı)
- **Matematiksel / Mantıksal Kök Neden:** (1) `fp_orders.js:121`: `const fy = hero.fy || 1;` — Komutan tam doğuya (`fx=1, fy=0`) veya tam batıya (`fx=-1, fy=0`) baktığında `0` JS'de falsy olduğu için `fy = 1` alınır! Yön vektörü `(1, 0)` yerine `(1, 1)` olur → **±45° açı hatası** ve `24.35` birim yanal refakat sapması! (2) Mancınık sıçrama (splash) döngüsünde her isabet alan birim için `proj:rock` olayı/etkisi tetiklenerek tek atışta **`15×` kaya fırtınası** oluşur ve `defensive` paladin hasar azaltımı direkt vuruşa uygulanıp splash dalına tam uygulanmadığı için splash hasarı direkt isabeti geçer (Sv.1: `23 > 21`, Sv.5: `13 > 12`, Ajan 7).
- **Yeniden Üretim (Repro):** Komutanı tam doğuya (`yaw=0`, `fx=1, fy=0`) çevirip `Takip Et` emri ver → askerler güneydoğuya 45° kayık dizilir. `defensive` modda paladine mancınık vur → splash > direkt.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) server/heroes/fp_orders.js:121 — Falsy || yerine sıfır vektör kontrolü:
  let fx = Number.isFinite(hero.fx) ? hero.fx : 0;
  let fy = Number.isFinite(hero.fy) ? hero.fy : 0;
  const len = Math.hypot(fx, fy);
  if (len < 1e-4) { fx = 0; fy = 1; } else { fx /= len; fy /= len; }
  // 2) server/blitz.js — Mancınık: atış başına tek proj:rock; tüm hasar (direkt ve splash) aynı applyArmorAndStance(u, rawDmg, 'siege') hattından geçer ve splash <= 0.7 * direct garantilenir.
  ```

#### `P0-18` — RTS↔FPS Durum Makinesi Kırıkları (Ölü `fp.modeAt < at`, `teardown` `closing`, `load` Mevsim Yarışı, `refreshStale`/`prewarm` Kilidi, `exitFp` Dost-Sur Tuzağı)
- **Tespit Eden Ajanlar:** Ajan 4, Ajan 11, Ajan 16, Ajan 23, Ajan 25, Ajan 26, Ajan 28, Ajan 29
- **Tam Dosya Yolu & Satır:** `client/js/fp/index.js:140-265,380-460`, `client/js/fp/state.js:18-95`, `client/js/fp/exit.js:25-95`, `server/heroes/control.js:65-115`
- **Matematiksel / Mantıksal Kök Neden:** Beş zincirleme durum makinesi hatası:
  1. **`index.js:182` Ölü Gard:** `if (fp.mode === MODE.RTS || fp.modeAt < at)` — `at = performance.now()` girişte alındığı ve sonraki geçişlerde `fp.modeAt >= at` olduğu için `fp.modeAt < at` monotonik saatte **daima `false`** döner! Hızlı gir-çık-girde eski `possessOk` ACK'i yeni oturumu bozar.
  2. **`teardown()` `closing` Ezmesi:** `closing` durumundayken çağrılan `teardown()` devam eden çıkış kapanışını ezerek 3B sahne/DOM katmanını yarı açık (`#fpLayer` zombi HUD) bırakır.
  3. **`load()` Mevsim Yarışı (Ajan 4 & 16):** Mevsim değişimi sırasında paralel iki `load(season)` çağrısından yavaş olan (eski mevsim) sonra bitip yeni mevsimin `flora`/`ground`/`sky` dokularını ezerek **karma mevsim** (ör. yaz çimi + kış karı) üretir.
  4. **`refreshStale()` / `prewarm()` Kilidi:** Hata/erken çıkışta `inFlight` kilidi `finally` ile serbest bırakılmadığı için sonraki FPS girişleri kalıcı bloklanır; ayrıca `prewarm()` rAF tabanlı olduğundan arka sekmelerde `16–40+ sn` askıda kalır.
  5. **`exitFp` `forceMove:true` & Dost-Sur Tuzağı:** FPS'ten çıkarken sunucuya giden `release` komutunda Komutan dost duvarların arasına hapsolabilir veya istemci çıkışı beklerken hareket kilitlenebilir.
- **Yeniden Üretim (Repro):** `150+ ms` RTT ile `F` → 80 ms sonra `Esc` → 80 ms sonra `F` bas (veya mevsim geçiş anında FPS'e dal).
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // client/js/fp/state.js & index.js:
  // 1) Monotonik oturum sayacı: fp.enterGen = 0; her begin() başında const gen = ++fp.enterGen;
  //    ACK callback içinde: if (gen !== fp.enterGen || fp.mode === MODE.RTS) return;
  // 2) Mevsim yükleme jenerasyonu: const loadGen = ++fp.loadGen; her await sonrası if (loadGen !== fp.loadGen) { disposePartial(); return; }
  // 3) prewarm / refreshStale: try { ... } finally { lock = false; } + arka sekme için rAF yerine MessageChannel / setTimeout(0) dilimleme.
  // 4) server/heroes/control.js:release — Komutan duvar/engel içindeyse en yakın geçilebilir NavGrid hücresine güvenli snap yap.
  ```

#### `P0-19` — `fp/net.js` `pn=0` Boş Ring Eşleşmesi (+235.8m Snap) & `dive.js` `P×T(0,0,-back)` Matrisinin `resize()` ile Silinmesi
- **Tespit Eden Ajanlar:** Ajan 11, Ajan 17
- **Tam Dosya Yolu & Satır:** `client/js/fp/net.js:112-178`, `client/js/fp/dive.js:210-265`, `client/js/fp/renderer.js:240-262` (`resize`)
- **Matematiksel / Mantıksal Kök Neden:** (1) `net.js` giriş geçmişini sabit bir halka tamponda (ring buffer, başlangıçta `seq = 0`) tutar. Sunucudan `h.pn === 0` (veya eski/sıra-dışı `pn <= lastPn`) içeren bir `continent:state` geldiğinde ring'deki kullanılmamış `0` yuvalarıyla eşleşir ve istemci tahminini harita orijinine/eski konuma çekerek **`+180.05 m` – `+235.80 m` snap ışınlanma** ve `100` stamina sapması üretir (Ajan 11). (2) `dive.js`, kuşbakışından 3B'ye dalış geçişinde kameranın projeksiyon matrisini `P_dive = P · T(0, 0, -back)` şeklinde elle çarpar. Dalış sürerken pencere boyutu değişirse (`resize` veya mobil adres çubuğu), `renderer.js:resize()` `cam.updateProjectionMatrix()` çağırarak `T(0, 0, -back)` terimini siler → tüm 3B dünya yakın/uzak kesme düzleminin dışına fırlayıp **boş gökyüzü** görünür (Ajan 17).
- **Yeniden Üretim (Repro):** (1) FPS'e girerken ilk `pn=0` veya sıra dışı sunucu snapshot'ını işle → `+235.8 m` snap. (2) 0.7 sn dalış animasyonu ortasında pencereyi 1 px boyutlandır → tüm dünya kaybolur.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) client/js/fp/net.js:
  if (!Number.isInteger(h.pn) || h.pn <= 0 || h.pn <= state.lastAckPn) return; // pn=0 ve geriye giden paketleri KESİN yoksay!
  state.lastAckPn = h.pn;
  // Ring buffer slotlarını başlangıçta seq = -1 ile doldur.
  // 2) client/js/fp/renderer.js:resize() & dive.js:
  //    dive.js aktifken projectionMatrix'i elle ezmek yerine cam.position.addScaledVector(forward, -back) veya
  //    resize() sonunda if (fp.diveActive) dive.reapplyProjection(); çağır!
  ```

#### `P0-20` — FP 3B `BEFORE_RENDER` 1-Kare Bayat Kamera + Zero-Alloc & GPU/VRAM Sızıntıları (1936.6 ms Spike, 2.91M Tri)
- **Tespit Eden Ajanlar:** Ajan 17, Ajan 22, Ajan 23, Ajan 25, Ajan 28, Ajan 29 + Puppeteer `m8` canlı ölçümü
- **Tam Dosya Yolu & Satır:** `client/js/fp/renderer.js:295-385`, `client/js/fp/flora.js:84-168,493-508`, `client/js/fp/ground.js:120-210`, `client/js/fp/units.js:45-190`, `client/js/fp/structures.js:45-195`, `client/js/fp/index.js:480-520`
- **Matematiksel / Mantıksal Kök Neden:** Puppeteer `m8` canlı ölçümündeki **`1936.6 ms` FPS spike**, **`2,908,508` üçgen / `115` draw-call** ve sürekli artan GPU nesnelerinin (`161→177` geometry, `56→64` texture) tam kaynağı:
  1. **`BEFORE_RENDER` 1-Kare Bayat Kamera:** `camera.js` güncellemesi bazı alt sistemlerden (`viewmodel`, `flora`, `weather`, `hud` 3B→2B projeksiyon) sonra çalışarak her hızlı dönüşte 1 kare (`16.7 ms`) gecikmeli paralaks/titreme üretir.
  2. **`flora.js:493-508` VAO/Geo Sızıntısı & `addUpdateRange`:** Her mevsim `upload()` yeni `BufferGeometry` + `MeshBasicMaterial` tahsis eder ama eskilerini `dispose()` etmez; ayrıca `flora.js:84-168` 3 çim halkası `600K–1M+` üçgen ve `10M` VTF okuyarak 2× gölge geçişiyle `2.91M` üçgene şişer.
  3. **`ground.js` `ImageBitmap` Sızıntısı:** `16–64 MB` ham `ImageBitmap` dokuları GPU yüklemesinden sonra `.close()` edilmez.
  4. **`units.js` / `structures.js` Kısmi Başlatma `dispose()` Çöküşü:** Yükleme yarıda kesilirse `dispose()` null alt-nesnelere erişip `TypeError` atar ve sonraki kaynakların temizlenmesini yarıda bırakır.
  5. **`window.__fpCtx` Tutulan `WebGLRenderer`:** Global debug referansı tam WebGL context'ini ve tüm sahne grafiğini GC'den alıkoyar.
- **Yeniden Üretim (Repro):** Puppeteer `m8` 8-oyunculu maçta FPS'e gir ve 31× gir-çık + mevsim geçişi yap → `maxFrameMs = 1936.6`, `triangles = 2.91M`, `geometries: 161→177`, `textures: 56→64`.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) Sabit Faz Sıralı Render Pipeline: INPUT -> MOTION/NET -> CAMERA (updateMatrixWorld) -> WORLD/UNITS/FLORA -> VIEWMODEL -> RENDER -> HUD_PROJECT.
  // 2) flora.js:upload(): Eski geo/mat'ı her zaman oldGeo?.dispose(); oldMat?.dispose(); ile temizle; çim yoğunluğunu LOD+frustum culling ile <=300K tri bütçesine indir.
  // 3) ground.js: tex.needsUpdate = true sonrası onUpdate callback'inde bmp.close();
  // 4) warmDraw (renderer.js:358): 32x32 samples:0 küçük hedef kullan, gölge ve full-res MSAA blit'i kapat -> 1936ms spike < 40ms!
  // 5) Production'da window.__fpCtx = null; tüm modül dispose() fonksiyonları idempotent null-safe.
  ```

#### `P0-21` — Phaser 2B Render/HUD Darboğazları (`perf.js` Rest-Array, `worldfx.js` O(T×U) MapIterator, `_showSelBoxHud` 120 Hz Reflow & 10 Hz DOM Fırtınası)
- **Tespit Eden Ajanlar:** Ajan 22, Ajan 27
- **Tam Dosya Yolu & Satır:** `client/js/perf.js:42-78`, `client/js/worldfx.js:165-245`, `client/js/scene.js:2890-2965`, `client/js/main.js:1580-1760`
- **Matematiksel / Mantıksal Kök Neden:** (1) `perf.js` her Phaser çizim çağrısını `(...args)` rest-parametre dizisi ile sarmalayarak saniyede on binlerce kısa ömürlü dizi tahsis eder (canlı RTS'de 5 sn'de `+8.18 MB` heap artışı). (2) `worldfx.js` her karede tüm çimen öbeklerini (`Tufts`) tüm birimler (`Units`) üzerinde `Map.values()` iteratörüyle `O(T × U)` tarar. (3) `scene.js:_showSelBoxHud` fare sürüklenirken her `pointermove`'da (`120 Hz`) DOM yazım + `getBoundingClientRect()` okuyarak senkron layout thrashing (forced reflow) yapar. (4) `main.js` 10 Hz `continent:state` paketinde değişmeyen HUD butonlarının `innerHTML` / `className` / `textContent` değerlerini koşulsuz yeniden yazar.
- **Yeniden Üretim (Repro):** 175+ birimli `m8` maçında RTS'de seçim kutusu sürükle ve Chrome Performance + Memory profili al → `Layout` thrashing ve sürekli Minor GC.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) perf.js: ?perf=1 kapalıyken zero-overhead passthrough (wrap yok!).
  // 2) scene.js:_showSelBoxHud: pointermove'da sadece koordinat sakla, rAF'ta transform: translate3d(x,y,0) scale(w,h) ile tek yazım yap (0 reflow!).
  // 3) main.js: Her HUD alanı için son-yazılan-değer önbelleği (dirty check): if (el._last !== val) { el.textContent = val; el._last = val; }
  // 4) worldfx.js: Kullanılmıyorsa kaldır (bkz. ölü kod); kullanılacaksa uzamsal hücre ızgarasına (spatial hash) geçir.
  ```

#### `P0-22` — Girdi & Kontrol Kırıkları (Mobil `_isTouchPtr`, Ölü FPS HUD Nara/Yarma, `free`-Modu HUD Saldırısı, PointerLock/Tab Yarışları, Android `backResult`)
- **Tespit Eden Ajanlar:** Ajan 4, Ajan 7, Ajan 16, Ajan 26, Ajan 27, Ajan 29
- **Tam Dosya Yolu & Satır:** `client/js/scene.js:1410-1425` (`_isTouchPtr`), `client/js/fp/input.js:110-290`, `client/js/fp/hud.js:560-595`, `mobile/App.js:95-145`
- **Matematiksel / Mantıksal Kök Neden:** (1) `scene.js:_isTouchPtr(p)` Phaser `Pointer` nesnesinde bulunmayan `p.pointerType === 'touch'` özelliğini kontrol eder (`p.wasTouch` veya `p.event?.pointerType` yerine) → mobil web tarayıcılarında tüm dokunmatik RTS kontrolleri (sürükleme, seçim, pinch-zoom) kırılır! (2) `hud.js:580-581` FPS Nara (`F`) ve Yarma (`G`) butonlarına tıklanınca `fp.in.warcryEdge = true` yazar ama sonraki karede `input.js:278` (`i.warcryEdge = edgeW`) `combat.js:314`'ten ÖNCE çalışıp `false` ile ezer → HUD yetenek tıklamaları **%100 ölü**! (3) `free` imleç modunda HUD butonlarına tıklamak `mousedown` olayını tuvale sızdırıp mızrak savurur. (4) `Tab` + `PointerLock` + `RELOCK_MS = 1350ms` yarışları imleç kilidini kilitler. (5) `mobile/App.js` Android fiziksel Geri tuşunda WebView'dan `backResult` beklemeden yanlış aksiyon alır ve mobilde oyun-içi menü/ayrıl düğmesi eksiktir.
- **Yeniden Üretim (Repro):** (1) Mobil/DevTools touch modda haritaya dokun → `_isTouchPtr` `false`. (2) FPS'te `Tab` ile imleci açıp `.fh-ab` (`Nara`/`Yarma`) tıkla → 0 skill tetiklenir, üstüne mızrak savrulur.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) scene.js:_isTouchPtr: const _isTouchPtr = (p) => Boolean(p && (p.wasTouch || p.event?.pointerType === 'touch'));
  // 2) input.js: Tek-yazar kuyruğu (input.queueAbility('warcry'|'breach')) -> input.js tick'te edgeW || queuedWarcry birleştirip tüketir (0 ezilme!).
  // 3) input.js: if (e.target.closest('#fpHud, .hud-interactive')) return; ile free-modda HUD tıklamasının saldırı tetiklemesini kes.
  // 4) mobile/App.js: Promise + 300ms timeout ile WebView backResult bekle; mobil üst çubuğa menü/ESC butonu ekle.
  ```

#### `P0-23` — Kritik UI/HUD Kırıkları (`d.alive` Kurt İni, Global `outline:none !important`, Pusula Çökmesi, `CreateScreen` Ad Silme, `#fpEye` 150px, SEÇ/`#wbTypes`)
- **Tespit Eden Ajanlar:** Ajan 1, Ajan 2, Ajan 13, Ajan 14, Ajan 18, Ajan 26, Ajan 27 + Ajan 30 doğrulaması
- **Tam Dosya Yolu & Satır:** `client/js/fp/hud.js:312-328` (`d.alive` vs `d.dead`), `client/style.css:14-18` (`outline:none !important`), `client/css/fp.css:17,64-85,123,133`, `client/js/lobbyUi.js:198-251`, `client/js/fp/eye.js:85-105`, `client/js/scene.js:3630,3990`, `client/js/main.js:1940-2020`
- **Matematiksel / Mantıksal Kök Neden:** Yedi canlı doğrulanan kritik UI/HUD kırığı:
  1. `fp/hud.js:318`: Sunucu kurt inlerini `{ dead: false }` olarak yollar ama pusula `if (!d.alive) continue;` (`undefined` → falsy!) kontrolü yaptığı için **tüm canlı kurt inleri FPS pusulasında görünmez**.
  2. `style.css:15`: Global `*:focus { outline: none !important; }` klavye odak görünürlüğünü tamamen yok eder (WCAG 2.4.7 P0 erişilebilirlik ihlali).
  3. `fp.css:70`: Pusula genişliği `calc(100% - 84em)` — `<= 84em` ekranlarda (`800×600`–`1024px`) negatif/sıfır genişliğe çökerek pusulayı siler; `.fh-ab` ise `61px > 53px` taşar.
  4. `lobbyUi.js:198,251`: `rulePlaques` başlangıç `s.name` kopyasını kapatıp `Object.assign(s, n)` ile özel sunucu adını siler (Böl. 2 #3).
  5. `scene.js:3630,3990` + `fp.css:17` + `eye.js:94`: `#fpEye` oku Komutanın **145–170 px yukarısındaki** yanlış birimi işaret eder (Böl. 2 #9).
  6. `main.js` + `scene.js`: Kıta görünümünde `#btnSelectMode` (SEÇ) 0 birim seçer, `#wbTypes` 1 tıklama geriden (`off-by-one`) güncellenir, modal `Escape` yarışı FPS çıkışıyla çakışır ve belgesiz `KeyE` FPS'ten atar.
- **Yeniden Üretim (Repro):** (1) FPS'e girip kurt ini ara → pusulada 0 işaret. (2) Sunucu kurda ad yaz + kural plaketi tıkla → ad silinir. (3) Komutan seç → `#fpEye` oku 150px yukarıda.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) fp/hud.js:318 -> if (d.dead) continue;
  // 2) style.css -> *:focus { outline: none !important; } SİL; *:focus-visible { outline: 2px solid #f0c05a; outline-offset: 2px; } ekle!
  // 3) fp.css -> pusula width: clamp(220px, 42vw, 480px); .fh-ab { min-width: 7.4em; } .fh-ab p { left: 0; right: 0; }
  // 4) lobbyUi.js:251 -> onChange: (n) => { const { name: _drop, ...rules } = n; Object.assign(s, rules); }
  // 5) scene.js:3630 -> visibleHeadH (trimlenmiş opak piksel üst sınırı) kullan; fp.css:17 bottom: 4px; eye.js:94 dinamik clamp.
  // 6) Escape merkezi modal yığını (ModalStack): en üstteki modal açıksa yalnız modalı kapatır; KeyE FPS çıkışı kaldırılır (yalnız Esc / buton).
  ```

#### `P0-24` — Blender (`bpy`) & Shader Bütünlük Kırıkları (`ice_frozen_n` %100 Negatif N.z, %32–44 Ters Normal, Bake Eksen/AO, Donuk Yay, 2B Gölge Boyama)
- **Tespit Eden Ajanlar:** Ajan 24
- **Tam Dosya Yolu & Satır:** `art/fp/make_ground.py:185-230`, `art/fp/common.py:112-240` (`MB.beam`, `MB.prism`), `art/fp/export_structs.py:140-260`, `art/fp/export_units.py:210-290`, `client/js/scene.js:210-285` (`TEAM_COLOR_FS`)
- **Matematiksel / Mantıksal Kök Neden:** Beş görsel/geometri boru hattı kırığı:
  1. `ice_frozen_n.webp` normal haritasının **%100'ünde** mavi kanal ters/düşük (`N.z = -0.717`) → kış buz yüzeyi tüm ışıklandırmada kara/ters parlar.
  2. `MB.beam` / `MB.prism` / çatı oluşturucuları negatif determinantlı (`det < 0`) eksen dönüşümüyle bina mesh'lerinin **%32–44'ünde ters dış-normal** (backface-culled görünmez duvar/çatı) üretir.
  3. `export_structs.py`, Blender `world_to_three` eksen çevrimini Cycles AO/renk bake'inden **ÖNCE** uyguladığı için güneş/yosun yukarı vektörü (`+Z` → `+Y`) bozulur ve yapılar yapay olarak kararır.
  4. `export_units.py` 3B Okçu yayını el kemiği yerine `root` kemiğine bağladığı için koşu/atış animasyonunda yay havada donuk kalır.
  5. 2B Phaser `TEAM_COLOR_FS` shader'ı koyu gölge piksellerini yüksek parlaklık/doygunluk eşiğiyle koruyamadığı için asker gölgelerinin **%40–99.8'ini** krallık rengine boyar!
- **Yeniden Üretim (Repro):** `ice_frozen_n.webp` B-kanal histogramını ve GLB mesh'lerde `dot(faceNormal, outDir)` işaretini ölç; 2B sahnede kırmızı/mavi askerin alt gölgesini büyüt (Ajan 24 ölçüm betiği doğrulandı).
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```python
  # 1) art/fp/common.py — Negatif determinant koruması:
  if mat.determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
  bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
  # 2) art/fp/export_structs.py — Sırayı düzelt: BAKE (Blender Z-up) -> THEN world_to_three -> export GLB!
  # 3) art/fp/make_ground.py — Normal map'leri OpenGL (+Y, Z=[0.5..1.0], R/G=[0..1]) üret ve lossless VP8L (quality=100, lossless=True) kaydet.
  # 4) art/fp/export_units.py — Archer bow constraint'ini hand_L kemiğine bağla.
  # 5) client/js/scene.js (TEAM_COLOR_FS) — lum = dot(c.rgb, vec3(0.299,0.587,0.114)); mask *= smoothstep(0.14, 0.28, lum) * smoothstep(0.18, 0.35, sat);
  ```

#### `P0-25` — 4 Mevsim, Rüzgar & Gece-Gündüz Kırıkları (5 Kopuk 180° Zıt Rüzgar, Yazın Donma + Kayıp Ocak Sızıntısı, Gece-Gündüz Siyah Dikdörtgen Karo)
- **Tespit Eden Ajanlar:** Ajan 9, Ajan 10, Ajan 21, Ajan 25
- **Tam Dosya Yolu & Satır:** `server/blitz.js:3870-3915`, `client/js/fp/sky.js:185`, `client/js/fp/flora.js:240`, `client/js/fp/weather.js:145`, `client/js/fp/structures.js:290`, `client/js/fp/juice.js:210`, `client/js/daynight.js:95-190`, `client/js/scene.js:1180-1245`
- **Matematiksel / Mantıksal Kök Neden:** (1) Beş 3B modül (`sky` bulut, `flora` çim/ağaç, `weather` kar/yağmur, `structures` sancak, `juice` duman) birbirinden habersiz sabit rüzgar vektörleri kullanır — bazıları birbirine **180° zıt** eser! (2) `server/blitz.js:3888-3891` kış dışındaki açlığa (`p.starving`) `u.winterSick = true` atar (yazın kırmızı donma efekti ve `0.85` hız — `STARVATION_DEBUFF=0.88` yerine!); ayrıca oyuncu bir bölgeyi kaybettiğinde o bölgedeki eski Aş Ocağı / Depo bonusu hemen yeniden hesaplanmadığında hayalet ocak sızıntısı oluşur. (3) `daynight.js` / `scene.js` gece-gündüz karartma geçişinde alt-karolar (`r1..r2, c1..c2`) ile overview taban görüntüsü farklı renk/tint katmanında güncellendiği için parlak Yaz gündüzünde harita ortasında keskin **siyah dikdörtgen karo kutusu** (Ajan 9 `step_86.png`) belirir!
- **Yeniden Üretim (Repro):** (1) Kışta 3B'de bayrak, kar yağışı, çim ve duman yönlerini karşılaştır → 180° zıt. (2) Yazın yemeği sıfırla → askerlerde donma ikonu (`regenState=2`). (3) Yaz `06:52` şafakta haritayı zoom-in/out yap → orta karolar siyah dikdörtgen kalır.
- **Kesin Çözüm Kodu Yaklaşımı:**
  ```js
  // 1) client/js/fp/state.js — Tekil Rüzgar Kaynağı:
  fp.env.wind = { x: Math.cos(angle), z: Math.sin(angle), speed: 1.0, phase: 0 };
  //    sky, flora, weather, structures, juice tamamı fp.env.wind üniformunu okur -> 0° sapma!
  // 2) server/blitz.js — winterSick (yalnız kış soğuğu) ve starving (tüm mevsim açlık, 0.88x) alanlarını kesin ayır; bölge el değişiminde recalcPlayerCaps(oldOwner, newOwner) çağır.
  // 3) client/js/daynight.js & scene.js — Gece/gündüz tint'i tekil post-pass/kamera katmanında veya tüm aktif piramit+overview görsellerine aynı karede senkron uygula.
  ```

---

### 3.2 Yüksek Öncelikli (`P1`) Hatalar — Tam Matris (`P1-01` – `P1-34`)

| ID | Başlık | Ajanlar | Dosya Yolu & Satır Aralığı | Kök Neden, Repro & Kesin Çözüm Yaklaşımı |
|---|---|---|---|---|
| `P1-01` | **Ekonomi ROI Tersinmesi (Sv.5 Karakol 4.25× Kartopu) & Kale Sv.5 666.7s Tuzağı** | A10, A21 | `server/economy_config.js:15-160`, `server/blitz.js:245-310` | Sv.5 Karakol (`4.25×` verim) erken kuran oyuncu geri döndürülemez ekonomik kartopu oluştururken, Ana Kale Sv.5 yükseltmesinin geri ödeme süresi **666.7 sn** (8 dk maçtan uzun!) olduğu için ekonomik tuzaktır. **Çözüm:** Azalan marjinal getiri eğrisi (Sv.1→5 toplam `2.4×`), Kale Sv.3–5 maliyetini %35 düşürüp bölgesel vergi/garnizon çarpanı ekle. |
| `P1-02` | **2. Ekonomi Binası Kurulum Sırası Hatası & Karakol %5 vs %10 + Çift Karakol Aktarımı** | A10, A21 | `server/blitz.js:2520-2580,5410-5490`, `client/js/buildLimits.js:18-65` | Aynı bölgede 2. ekonomi binası sıra kontrolü tutarsız; UI Karakol bonusunu `%10` gösterirken sunucu `%5` uygular; bir bölge el değiştirirken çift Karakol sahiplik aktarımı üretim çarpanını bozar. **Çözüm:** Kuralları `shared/economy_formulas.js`'te tekilleştir; bölge fethinde sahiplik ve bonus önbelleğini sıfırdan hesapla. |
| `P1-03` | **`9999` Sabit Kaynak Tavanı (`storageCap` Aşımı) & 174K Kaynak Yanması** | A10, A21 | `server/blitz.js:2652,5420-5510` | Yıkım iadesi `Math.min(9999, ...)` kullanıp gerçek `storageCap`'i ezerken, normal üretim 18 dk maçta depo sınırı yüzünden **174.095 kaynak** (8 dk'da 51.4K) yakar; `starvingSec` botlarda `0` kalır. **Çözüm:** Tüm kaynak yazımlarını `addResource(p)` ile `storageCap`'e bağla; Depo yükseltme kapasitelerini +60% artır ve depo dolunca oyuncuya görsel uyarı + otomatik pazar/dönüşüm seçeneği ver. |
| `P1-04` | **Final 2× Çarpanının Boş/Nötr Bölgeleri & Tempo Ayarını Boşlaması** | A10, A21 | `server/blitz.js:680-740,5450-5520` | Maç sonu Final 2× çarpanı yalnız belirli gelir dallarına uygulanır, tempo çarpanı (hızlı/normal/uzun) üretim ile yürüyüş/soğuma sürelerini eşgüdümsüz ölçekler. **Çözüm:** Tekil `tempoScale` vektörünü üretim, kışla doğumu, kule/skill soğuması ve Final 2× çarpanına tutarlı uygula. |
| `P1-05` | **Bot Yapay Zekâ Kilitlenmesi (İnşa/Savaş Deadlock & Lobi Botları `isBot:false`)** | A1, A10, A21 | `server/blitz.js:5850-6180,6846` | Bot AI depo/nüfus doyduğunda yeni saldırı emri üretmeyi bırakır; ayrıca lobi botları `isBot: false` doğduğu için bazı AI kurtarma yolları tetiklenmez. **Çözüm:** Lobi botlarına `isBot: true` ata; bot AI'a 15 sn'lik durgunluk (stalemate) tespiti ve hedef değiştirme / kuşatma dalgası ekle. |
| `P1-06` | **`possess` Çık-Gir `regenDelay` Sıfırlama (+%27.3 Ağır Vuruş) & AI→FP `possess-weave` (+%96.7 DPS)** | A7, A15, A16, A20 | `server/heroes/control.js:70-125`, `server/heroes/fp_combat.js:65-115` | FPS'ten çıkıp hemen geri girmek stamina `regenDelay`'ini sıfırlar (15 sn'de `+27.3%` ağır vuruş, Ajan 7); RTS AI saldırısı ile FP saldırı soğumaları ayrı sayaç kullandığından çık-gir (`possess-weave`) 10 sn'de hasarı `842 → 1656` (**`+%96.7`**) çıkarır (Ajan 15). **Çözüm:** Tekil paylaşılan `hero.atkCd` ve `hero.staminaRegenAt` zaman damgasını RTS↔FP geçişinde koru; `possess` çık-gir için 1.5 sn soğuma koy. |
| `P1-07` | **`FpCombat` Arka-Açı/İtme, Bayat Izgara, Parry-Cleave & İstemci `combat.js` Riposte/Feint Sapması** | A6, A18 | `server/heroes/fp_combat.js:120-260`, `client/js/fp/combat.js:110-340` | Arkadan gelen vuruşların %53.8'i kalkan açısı dışında kalmasına rağmen itme/stagger tutarsızdır; uzamsal ızgara tik ortasında güncellenmediği için hızlı birimlere vuruş kaçar; istemci `combat.js` riposte/feint tahmini sunucu zamanlamasından sapar. **Çözüm:** Saldırı sorgusunu güncel konumla çalıştır; riposte/feint durum makinesini sunucu tik zaman damgasına kilitle. |
| `P1-08` | **Menzilli Hitscan vs 1.25s Görsel Ok Gecikmesi & `ARROW_V = 0 / NaN` Korumasızlığı** | A18, A28 | `server/blitz.js:4490-4580`, `client/js/unitfx.js:180-240` | Sunucu okçu hasarını anında (hitscan/kısa tik) işlerken istemci görseli `1.25 sn` uçar (ölmüş hedefe havada ok gider); `ARROW_V` sıfır/geçersiz olursa uçuş süresi `Infinity/NaN` üretir. **Çözüm:** Sunucu mermi seyahat süresini `dist / Math.max(120, ARROW_V)` ile gerçek balistik kuyruğa al ve görsel süreyle 1:1 eşleştir. |
| `P1-09` | **3B `motion.js` / `net.js` `tired` Kilidi, 2s Duvar Kör Noktası, `restAt` & `guard.js` +1492ms Gecikme** | A11, A16, A17 | `client/js/fp/motion.js:95-210`, `client/js/fp/net.js:180-250`, `client/js/fp/guard.js:40-115` | `tired` bayrağı sunucu stamina eşiğinden erken/geç çıkar; istemci tahmin duvar çarpışma listesini 2 sn bayat tuttuğu için yeni yıkılan/kurulan duvarda geri sekme olur; `dropSec` 4929 ms + `calmBroadcastTicks=3` `guard.js`'ye **+1492 ms** (toplam `6.42 sn`) kesinti ekler. **Çözüm:** Bina değişimi event'inde istemci çarpışma listesini anında güncelle; `calmBroadcastTicks` eşiğini 1'e indir, `tired` eşiklerini sunucu sabitinden paylaş. |
| `P1-10` | **Viewmodel `VERT_DEPTH` 22.5 cm Kırpılması, 64-Collider Sınırı, Newton Elips & Eğim Gecikmesi** | A17 | `client/js/fp/viewmodel.js:85-165`, `client/js/fp/motion.js:220-340`, `client/js/fp/camera.js:140-210` | Birinci şahıs mızrak/kalkan `near` düzlemine yakınlık yüzünden `22.5 cm` derinlikte kırpılır; FPS hareket çözücüsü maks 64 yakındaki çarpıştırıcıyla sınırlıdır (kalabalık kalede bina atlanır); elips çarpışma Newton adımı düşük iterasyonda sızar ve yokuş yükseklik takibi 1–2 kare gecikir. **Çözüm:** Viewmodel'ı ayrı depth-clear geçişinde (kendi near=0.02) çiz; çarpıştırıcı listesini dinamik spatial-hash'e taşı; zemin yüksekliğini hareket çözümüyle aynı adımda örnekle. |
| `P1-11` | **3B Köprü +0.42/-1.15m Yükseklik Uçurumu & `dive.js` `liftOff`/Z=0 Paralaks Sapması** | A17, A25 | `client/js/fp/ground.js:240-320`, `client/js/fp/dive.js:95-205` | Köprü yüzey yüksekliği ile arazi heightmap'i arasında `+0.42 m` / `-1.15 m` kopuk basamak vardır (komutan köprü girişinde zıplar/gömülür); dalış eğrisi `Z=0` varsayımı yüzünden yüksek tepelerdeki komutana inerken 2B→3B kamera paralaksı sıçrar. **Çözüm:** Köprü rampa spline'ını `ground.js:heightAt` içine sürekli enterpolasyonla ekle; `dive.js` hedefini gerçek `heightAt(hx, hz)` üstüne bağla. |
| `P1-12` | **Phaser `killTweensOf(proxy)` Eksikliği & Çift `zoomToZone` Kamera Yarışı** | A2, A16, A28 | `client/js/scene.js:1640-1720,3920-3980` | Hızlı bölge seçimi veya FPS çıkışında önceki kamera proxy tween'i öldürülmeden yenisi başladığından iki tween aynı `scrollX/scrollY/zoom`'u çekiştirerek kamerayı titretir. **Çözüm:** Her yeni kamera animasyonu başında `this.tweens.killTweensOf(this._camProxy)` çağır ve tekil `camAnimGen` tut. |
| `P1-13` | **`_resumeBatch` 6/6 `stopUnits`+`defensive` Kaçırması & `enemyZone attackMove` 4.6× Duvar Yakma** | A8, A19 | `server/blitz.js:2350-2410,3310-3420` | `_resumeBatch` durdurulmuş veya `defensive` moddaki 6/6 birimi yeniden yürütmez; `enemyZone` içine `attackMove` verilen 30 asker açık gedikten geçmek yerine `32/39` duvara **15.406 gereksiz hasar** verip `2.5s` yerine `11.5s` (**4.6×**) gecikir (Ajan 8). **Çözüm:** Açık NavGrid yolu varsa `attackMove` duvarlara aggro almaz (yalnız kapalıysa `breachStructId`); `_resumeBatch` tüm bekleyen birim durumlarını temizleyip yürütür. |
| `P1-14` | **`NavGrid` `O(K³)` String-Pulling Darboğazı & Kışın Donmuş Gölde Bayat `staticDist`** | A19, A25 | `server/navgrid.js:320-395,410-460` | Yol düzleştirme (string-pulling) `O(K³)` iç içe LOS taraması yapar; Kışta göller donduğunda `staticDist` / engel haritası güncellenmediği için birimler donmuş buzun üstünden ya geçemez ya da bahar geldiğinde su içinde mahsur kalır. **Çözüm:** `O(K)` açgözlü ikili-arama (binary-search) string-pulling'e geç; mevsim geçişinde `nav.rebuild(season)` çağır ve buz çözülürken su üstündeki birimleri kıyıya it. |
| `P1-15` | **5-Katmanlı Formasyon Uyumsuzluğu (`shared/formation` Eksikliği)** | A7, A8, A19, A29 | `server/blitz.js:2260`, `server/heroes/fp_orders.js:40`, `client/js/tactics.js:35`, `client/js/scene.js:2450` | RTS önizleme noktaları, sunucu yürüyüş hedefi, FP refakat formasyonu, taktik duruş (`wedge/line/shield`) ve bot AI 5 farklı kopya formasyon formülü kullanır; çizilen nokta ile askerlerin gittiği yer uyuşmaz. **Çözüm:** Tümünü tek `shared/formation.js` modülüne bağla ve `formation_parity.test.js` ile kilitle. |
| `P1-16` | **`renderer.js:warmDraw` 150× 2048² Gölge + MSAA Blit & Adaptif MSAA + `eco` 32 MiB Gölge** | A22, A23, `m8` | `client/js/fp/renderer.js:120-235,358-385` | İlk FPS girişindeki `1936.6 ms` donmanın ana sebebi `warmDraw`'ın ~150 ağ için 2048² shadow map + tam ekran 4× MSAA render target blitlemesidir; ayrıca `eco` profilinde gölgeler kapalı görünse de `32 MiB` gölge texture'ı VRAM'de ayrılır ve adaptif ölçekleme her kademede MSAA RT yeniden tahsis eder. **Çözüm:** `warmDraw`'ı `32×32, samples:0`, gölgesiz tek geçişe indir; `eco`'da `shadowMap.enabled = false` + `map.dispose()`; MSAA RT'yi tek kez ayırıp viewport ile ölçekle. |
| `P1-17` | **`flora.js` 64 KB Trample + 3 PointLight + GPU Aşırı Yükleme & `water`/`weather`/`juice`/`viewmodel` Draw İsrafı** | A22, A23, `m8` | `client/js/fp/flora.js:280-440`, `water.js:65-160`, `weather.js:90-210`, `juice.js:140-260`, `viewmodel.js:190` | Her kare 64 KB çimen ezme (trample) dokusu değişmese bile GPU'ya yüklenir; 3 dinamik PointLight tüm shader permütasyonlarını (46 program) ağırlaştırır; `water.js` 21K üçgenlik diski frustum-cull etmez; `weather`/`juice` boşken bile draw call üretir. **Çözüm:** Trample dirty-flag + 15 Hz güncelleme; `water` parçalı quad + frustum culling; aktif parçacık 0 iken `mesh.visible = false`; ışık sayısını 1 güneş + 1 baked hemisphere'e sabitle. |
| `P1-18` | **`jobs.js` Worker Churn, `mapTiles.js` 2×–3× Mükerrer İndirme & `_uploadTile` 13–78 MB VRAM Sızıntısı** | A9, A22, A23 | `client/js/fp/jobs.js:30-110`, `client/js/mapTiles.js:45-190`, `client/js/scene.js:980-1085` | `jobs.js` iş bittikçe Worker yeniden doğurur/yıkar; Ajan 9 canlıda 12/12 `spring_m/r` karosunun **2.0×**, `ground_data.js`'nin **3.0×** indirildiğini ölçtü; `scene.js:_uploadTile` harita/mevsim değişiminde eski Phaser/WebGL karo dokularını (`13–78 MB`) silmeden yenisini yükler. **Çözüm:** Sabit 2-worker havuzu; `mapTiles.js` URL-bazlı in-flight `Promise` tekilleştirme; harita/mevsim değişiminde eski karo dokularına `textures.remove(key)` uygula. |
| `P1-19` | **FP Modülleri Kısmi Başlatma / Worker Deadlock & `ImageBitmap` Sızıntıları** | A23, A28 | `client/js/fp/pack.js:55-145`, `ground.js:120-210`, `units.js:70-165`, `structures.js:85-180` | Yükleme iptal edildiğinde veya worker hata attığında bekleyen Promise'ler hiç çözülmez (sonsuz `prewarm` beklemesi); `pack.js` ve `ground.js` decode edilen `ImageBitmap`'leri hata dalında `.close()` etmez. **Çözüm:** `AbortController` + worker `onerror` reject; tüm `ImageBitmap` nesneleri `try/finally` içinde `.close()` edilir. |
| `P1-20` | **`fpSleep` / `dayNight` 3s Basamak Atlaması & 2B Açık Su (35s) vs 3B 2.4cm Buz Senkron Hatası** | A16, A25 | `client/js/daynight.js:65-140`, `client/js/fp/sky.js:240-310`, `client/js/fp/water.js:110-165` | FPS'ten çıkıldığında `dayNight` / `sky.js` 3 sn'lik kaba basamaklarla atlar; kış geçişinde 2B harita 35 sn boyunca açık mavi su gösterirken 3B sahne 2.4 cm kalınlığında buz render eder (yağmur/kar da 2B↔3B arasında uyumsuz). **Çözüm:** Tekil `shared/season_curves.js` sürekli zaman eğrisi (`t ∈ [0,1]`) ile 2B ve 3B buz/kar/yağmur/güneş açısını aynı milisaniyeye bağla. |
| `P1-21` | **Eski `fog.js` `TEXTURE1` Durum Bozulması & 17 MB/sn GC (Aktifleştirilirse Patlar)** | A22, A25 | `client/js/fog.js:290-415` | Şu an ölü olan `client/js/fog.js` etkinleştirilirse WebGL `TEXTURE1` slotunu Phaser'a geri `TEXTURE0` yapmadan bırakır (tüm 2B sprite'lar kararır) ve her kare yeni `Float32Array` üreterek `17 MB/sn` GC oluşturur. **Çözüm:** Eski 1v1 `client/js/fog.js` ve `server/fog.js`'yi sil; Faz 3'te sıfır-tahsisli, Phaser `PostFXPipeline` tabanlı temiz 8-oyunculu FoW yaz. |
| `P1-22` | **Blender: Karakol %48.4 Siyah Üçgen, Eksik `wolf_den_pad`, Kayıplı WebP Normal & 3×4 Matris %48–90 Çökme** | A24 | `art/fp/export_structs.py:180-310`, `art/fp/export_units.py:120-210`, `art/fp/make_ground.py:215`, `art/world/biomes.py:85` | (1) Outpost GLB'sinin `%48.4`'ü UV/normal hatasıyla siyah üçgendir. (2) `wolf_den_pad` zemini eksik. (3) Normal haritalar kayıplı WebP (VP8) sıkıştırıldığı için Y/Z artefaktı oluşur. (4) `export_units.py` lineer 3×4 kemik harmanlaması omuz/kalça eklemlerinde `%48–90` hacim çökmesine yol açar. (5) PBR `metalness`/`emissive` kanalları yanlış sRGB/Linear alanında ve `persistent_data` temizlenmeden render edilir. **Çözüm:** `weld()` + temiz UV + `wolf_den_pad` ekle; normal map'leri lossless VP8L yap; Dual-Quaternion skinning'e geç; metalness/roughness verilerini Linear kaydet. |
| `P1-23` | **RTS WASD Takılı Tuş, `Ctrl+A` Sayfa Metni Seçimi, Türkçe Q/F/`Shift+1..3` & Onaysız `Enter` Yıkım** | A2, A26 | `client/js/scene.js:1210-1390`, `client/js/main.js:1840-1925`, `client/js/ui/intents.js` | Pencere odak kaybedince (`blur`) basılı `W/A/S/D` tuşu sonsuza kadar kamerayı kaydırır; `Ctrl+A` tüm orduyu seçmek yerine tarayıcı metinlerini seçer; Türkçe klavyede `Shift+1..3` (`!`, `'`, `^`) `e.key` eşleşmediği için ölüdür (`e.code` yerine); `Enter` tuşu onay sormadan seçili binayı yıkabilir. **Çözüm:** `window.addEventListener('blur', clearKeys)`; `e.preventDefault()` on `Ctrl+A`; tüm kısayollarda `e.code` (`Digit1..9`, `KeyQ`, `KeyF`); yıkımda kısa basma+onay veya `Delete` çift-basım şartı. |
| `P1-24` | **`#fpEye` `pointerup` Tuzağı, 21–29px Mobil Hedefler, Eksik Safe-Area & Hatalı `IS_MOBILE` Tespiti** | A13, A26, A27 | `client/js/fp/eye.js:45-85`, `client/style.css:620-740`, `client/js/ui/layout.js:12-48` | `#fpEye` butonuna basıp dışarı sürükleyince `pointerup` kaçarak tıklama tuvale düşer; mobil butonlar `21–29 px` (WCAG/Apple HIG minimum `44×44 px` altı); çentikli telefonlarda `env(safe-area-inset-*)` yok; `IS_MOBILE` yalnızca ilk `innerWidth` veya UA'ya bakıp tablet/katlanır cihazı kaçırır. **Çözüm:** `setPointerCapture` ile `#fpEye` izole et; mobil hedefleri `min-width/height: 44px`, safe-area padding ve `matchMedia('(pointer: coarse)')` tabanlı dinamik algılamaya geçir. |
| `P1-25` | **Almendra Türkçe `İ`/`ı` Glif Eksikliği, Eksik Alegreya Sans & SVG `#inkBleed` Kırığı** | A13, A27 | `client/index.html:12-26`, `client/style.css:1-60`, `client/lobby.css:1-45` | `Almendra` / `Almendra SC` Türkçe `İ`, `ı`, `Ş`, `Ğ` gliflerini taşımadığı için sistem serifine düşüp satır yüksekliğini ve old-style rakam hizasını bozar; CSS'te referans verilen `Alegreya Sans` yüklü değildir; `#inkBleed` SVG filtresi metinleri bulandırır. **Çözüm:** Türkçe tam destekli `Cinzel` / `Cormorant Garamond` (başlık) + `Alegreya Sans` (latin-ext, gövde/rakam `font-variant-numeric: tabular-nums`) yükle, `#inkBleed`'i kaldır. |
| `P1-26` | **640×720 & 1280×720 HUD Taşmaları, `#buildBar`/`#selBar` Çakışması & `.fh-ab` 61px>53px** | A13, A27, `m8` | `client/style.css:380-615`, `client/lobby.css:210-360`, `client/css/fp.css:120-145` | 640×720'de `'Davetli'` pili `361px > 317px` ile `'[kilit] DA'` kesilir; sağ birlik çubuğu 44px'te taşar; 1280×720'de `'3 KİŞİLİK'`/`'12 DK'` 2 satıra kırılır; `#buildBar` ile `#selBar` üst üste biner (`[occluded]`); FPS `.fh-ab` `61px > 53px` (+8px) taşar. **Çözüm:** CSS Grid + `flex-wrap`/`clamp()` + karşılıklı dışlayıcı alt-bar (`selBar` açıkken `buildBar` kapanır veya üst üste yığılır). |
| `P1-27` | **Türkçe Dilbilgisi/Ek Hataları (`'un`), `MAX` İngilizce Etiket & `juice.js` Bounty/Y/Mipmap Hatası** | A1, A13, A24, A27 | `client/js/lobbyUi.js:240`, `client/js/main.js:950-1080`, `client/js/fp/juice.js:80-175` | `'KurtAvcisi\'un Sunucusu'` ünlü uyumuna uymaz; yapı kartlarında İngilizce `'MAX'` ve `#demolishBar`'da 3 boş `<img src="">` görünür; `juice.js` 3B altın ödül (bounty) metnini yanlış Y yüksekliğinde ve mipmap'siz pikselli sprite'la çizer. **Çözüm:** Türkçe ünlü uyumlu iyelik eki yardımcısı (`shared/labels_tr.js`), `'AZAMİ'`/`'SON SV.'` etiketleri, boş `<img>`'lerin gizlenmesi ve `juice.js` yükseklik+linear mipmap düzeltmesi. |
| `P1-28` | **Durmayan Geri Sayım Timer'ları, `endSummary`/`treasury`/`lobbyUi` Asenkron Yarışları** | A1, A13, A27, A28 | `client/js/lobbyUi.js:420-580`, `client/js/endSummary.js:45-160`, `client/js/treasury.js:35-140` | Ekran değişince eski `setInterval` sayaçları temizlenmediği için sızıntı ve yanlış metin yazımı olur; `treasury` sandık açma + `endSummary` hızlı kapatma çakışınca modal DOM'da yetim kalır. **Çözüm:** Her ekran bileşenine `mount()`/`unmount()` yaşam döngüsü ve `AbortController` / `timerSet.clear()` ekle. |
| `P1-29` | **Özel Lobi Bot Doldurma Eksikliği, Lobi↔Maç Renk Sapması, İyimser Rollback & Sessiz `KODLA KATIL`** | A1, A3, A5, A14 | `client/js/lobbyUi.js:13,310-490`, `server/lobby.js:152,330-395`, `server/blitz.js:1674,6844` | Davetli 2 kişilik lobide bot ekleme düğmesi olmadığından tek testçi `HAZIRIM` yapamaz; sunucu ayar reddedince sol özet plaka eski değere dönmez; geçersiz `'ZZZZZ'` kodunda 0 hata mesajı gösterilir; 3 ayrı renk paleti + `_pickUniqueColor` lobi renklerini maçta değiştirir. **Çözüm:** "Botla Doldur" düğmesi + tekil `KINGDOM_COLORS` paleti (lobide atanan renk maçta korunur) + ack reddi rollback + görünür hata tostu. |
| `P1-30` | **Elenen Oyuncu İçin Bozuk Hayalet Krallık HUD'u, Sahte `+3/+3` Gelir & Aktif İnşa Hayaletleri** | A1, A2, A3 | `client/js/main.js:1540-1690`, `client/js/scene.js:2110-2180`, `server/blitz.js:5420` | 0 bölge 0/18 birime düşen elenmiş oyuncuya yenilgi/ayrıl ekranı çıkmaz (7 dk mahsur), sahte pozitif gelir akar, inşa butonları aktif kalır ve ayrıl onayı yanlışlıkla "krallığın yok olmaz, AI yönetir" der. **Çözüm:** `me.eliminated === true` anında "Krallığın Düştü" özet kartı (İzle / Lobiye Dön), geliri `0` ve tüm inşa/emir araçlarını salt-izleyici (spectator) moduna kilitle. |
| `P1-31` | **RTS Görsel Kalite Bozulmaları (Gölgesiz Askerler, 50+ Ceset Yığılması, 35+ Metin, 4×4 Kare Parçacık, Mancınık Kartı, Takılı Izgara)** | A2, A14 | `client/js/scene.js:2650-2850,3510-3720`, `client/js/unitfx.js:40-175`, `client/js/main.js:880` | 33 askerde 0 yönlü gölge varken ağaçlar `~2:30` gölge atar; cesetler `>36 sn` solmadan birikir; 35+ hasar yazısı üst üste biner; parçacıklar ham `4×4` kare; Mancınık kartı yanlış taş kule ikonu; birim seçilince inşa ızgarası ekranda kalır. **Çözüm:** Birim gölge elipsi/yönlü gölge ekle; cesetleri 8 sn sonra alpha-fade ile max 20'ye sınırla; yüzen metinleri birleştir (batching); yumuşak radial parçacık dokusu + doğru Mancınık ikonu + seçim değişiminde ızgara temizliği. |
| `P1-32` | **`SOZLESME.md` §4–§12 Sürüklenmesi, 8 Kopya Sabit Ailesi & 4.460+ Satır Ölü Kod** | A29 | `client/js/fp/SOZLESME.md:1-420`, `server/fog.js`, `client/js/{fog,barriers,seasons,selection,weather,weather_gpu,worldfx}.js` | Sözleşmedeki dosya adları, sabitler, girdi tuşları ve bütçe sınırları koddan kopmuştur; 8 farklı sabit ailesi (yapı boyutları, renkler, maliyetler, formasyon, mevsim eğrileri, koordinatlar) 2–17 dosyaya kopyalanmış ve 8 yetim dosyada **4.460+ satır** ölü kod birikmiştir. **Çözüm:** `shared/` SSOT modüllerini çıkar, 8 yetim dosyayı kaldır ve `SOZLESME.md`'yi gerçek koda eşitle. |
| `P1-33` | **Bayat Ack `matchGen` Eksikliği & Profil Nick Değişiminde Vitrin/Lobby Sıfırlanması** | A1, A11, A28 | `client/js/main.js:1380-1470`, `client/js/lobbyUi.js:110-165` | Maç değiştirildikten sonra bir önceki maçtan geç dönen `ack` / `continent:state` yeni maç state'ini bozar (`matchGen` filtresi yok); nick güncellenince vitrin/profil görünümü beklenmedik biçimde sıfırlanır. **Çözüm:** Her `continent:init` paketine sunucudan benzersiz `matchId` / istemci `matchGen` ata; uyuşmayan tüm paket/ack'ları reddet. |
| `P1-34` | **FPS Audio Havuz Doyması (%23.2 Voice Stealing) & `heroAbility` Rate-Limit Yokluğu (0/25 Engelli)** | A7, `m8` | `client/js/fp/audio.js:85-175`, `server/index.js:318-328` | Canlı 175 birimli `m8` maçında `69` çalınan sesin `16`'sı (**%23.2**) aktif sesleri çalarak kesiyor; sunucuda `continent:heroAbility` üzerinde hiçbir rate-limit olmadığından `25/25` spam kabul ediliyor (`heroOrder` ve `heroAttack` limitli). **Çözüm:** `audio.js`'de uzaklık + öncelik (Komutan > Yakın Savaş > Ortam) tabanlı ses bütçesi + aynı tip 80ms birleştirme; sunucuda `heroAbility` için 300ms token-bucket rate limiter. |

---

### 3.3 Orta / Düşük Öncelikli (`P2`) Hatalar — Gruplanmış Matris (`P2-01` – `P2-16`)

| ID | Başlık | Ajanlar | Dosya Yolu & Satır Aralığı | Kök Neden & Kesin Çözüm Yaklaşımı |
|---|---|---|---|---|
| `P2-01` | **IEEE-754 `atkTimer` Sapması (-%10 / -%11.1 DPS Kaybı)** | A6, A18 | `server/blitz.js:4195-4225` | `0.1` sn'lik tik adımı `0.9` ve `1.0` bekleme sürelerinde IEEE-754 kayan nokta artık (`0.09999999999999998`) bıraktığından `soldier` `0.9→1.0s` (-%11.1) ve `paladin` `1.0→1.1s` (-%10.0) geç vurur. **Çözüm:** Tamsayı tik sayacı (`atkTicks`) veya `atkTimer <= 1e-6` eşiği + taşan artık devri (`atkTimer += cd`). |
| `P2-02` | **Kurt İni Hedef Çalma (Hijack) & Hareketsiz Hedefe Anti-Kite Tetiklenmesi** | A6, A8 | `server/blitz.js:4980-5050` | Kurtlar ana hedefi bırakıp geçici yaklaşana odaklanır; hareketsiz duran birime karşı bile anti-kite zamanlayıcısı çalışır. **Çözüm:** Hedef değiştirme histerezisi (`%25` yakınlık farkı) ve anti-kite'ı yalnız hedef hızı `> 5u/s` iken tetikle. |
| `P2-03` | **Şövalye Hücumu (`runTime`) Sıfırlanması & Müttefik Kalkan Duvarı Çakışması** | A6, A7 | `server/unit_mechanics.js:45-125` | Mikro yön düzeltmesinde şövalyenin `runTime` hücum birikimi sıfırlanır; müttefik kalkan duvarı bonusu yanlış komşuluk menziliyle çakışır. **Çözüm:** `runTime` için 0.3s tolerans penceresi; kalkan duvarında yalnız aynı takım + `paladin/soldier` filtresi. |
| `P2-04` | **Falsy `null`/`""`/`[]` → `0` Dönüşümü (`slotIndex:null → 0`) & `botFill:false` Yoksayımı** | A11, A15, A20 | `server/lobby.js:390-430`, `server/index.js:88-115` | `Number(null) === 0`, `Number("") === 0`, `Number([]) === 0` olduğu için `{ slotIndex: null }` gönderen istemci **Slot 0'ı** ele geçirir; `botFill: false` seçeneği bazı dallarda yoksayılır. **Çözüm:** `Number.isInteger(raw)` sıkı tip kontrolü (`asNum` yalnız sayı/sayısal string kabul etsin). |
| `P2-05` | **Maç Sonrası `stopUnits` / `assignSquad` Kabul Edilmesi** | A7, A15 | `server/blitz.js:2340,2420` | `this.status !== 'running'` kontrolü birkaç ikincil birim komutunda eksik olduğu için bitmiş maçta komut işlenir. **Çözüm:** Tüm `handle*` girişlerine tekil `if (this.status !== 'running') return;` muhafızı ekle. |
| `P2-06` | **`stopSec` Bedava Parry, `limiter(30,15)` Dengesizliği & `wroteX = NaN`** | A7, A11, A15, A28 | `server/heroes/fp_combat.js:180`, `server/index.js:55`, `client/js/fp/net.js:95` | Hareket durma penceresinde (`stopSec`) ücretsiz parry penceresi açılır; `limiter(30,15)` burst toleransı hızlı meşru emirleri keser; ilk `net.js` paketinde `wroteX` `NaN` olabilir. **Çözüm:** Parry stamina maliyetini her durumda kes; `limiter` parametrelerini olay tipine göre ayır; `wroteX` başlangıcını `0` yap. |
| `P2-07` | **`match_history` 0 Satır, Dolu Sandık Rafı, `rollChest` 0.50× Uç Sapması & Ölü `royal` Sandık** | A10, A21, A28 | `server/db.js:460-540`, `server/rewards.js:25-115` | Normal bot/test bitişlerinde `match_history` 0 satır yazar; 4 sandık rafı doluyken kazanan sandık sessiz düşer; `Math.round(Math.random()*(max-min)+min)` uç değerleri yarı olasılıkla (`0.50×`, Ajan 10 200K Monte Carlo) üretir; `royal` sandık tipi tanımlı ama hiç düşmez. **Çözüm:** `Math.floor(Math.random()*(max-min+1))+min` kullan; dolu rafta altın/parça telafisi ver; `match_history` kaydını tamamla. |
| `P2-08` | **`yawFromFacing(0,0) -> NaN` & `viewmodel:settle` Antipod Kuaterniyon Sıçraması** | A17 | `client/js/fp/coords.js:42`, `client/js/fp/viewmodel.js:140` | Sıfır yön vektöründe `Math.atan2` öncesi normalizasyon `0/0 = NaN` verir; `slerp` iki kuaterniyonun `dot < 0` antipodunu çevirmezse mızrak 360° döner. **Çözüm:** `len < 1e-6` ise önceki `yaw`'ı koru; `q1.dot(q2) < 0` ise `q2` işaretini çevir. |
| `P2-09` | **Flora Yaprak Ayrılması, Alev Dikey Tekilliği, `sky.js` Non-Uniform `texture2D` & `weather.js` Yağmur `NaN`** | A24, A25, A28 | `client/js/fp/flora.js:195`, `juice.js:245`, `sky.js:140`, `weather.js:175` | Ağaç rüzgar salınımında yapraklar gövdeden ayrılır; kameradan tam dik bakınca alev billboard cross-product tekilliğe (`0,0,0`) girer; `sky.js` dallanma içinde `texture2D` çağırır (WebGL türev hatası); `weather.js` sıfır `dt`'de `NaN` yağmur çizgisi üretir. **Çözüm:** Gövde+yaprak ortak rüzgar fazı; billboard `up` yedek ekseni `(1,0,0)`; `texture2DLodEXT`/dışarıda örnekleme; `dt = Math.max(1e-4, dt)`. |
| `P2-10` | **Suspended `audio.js` Slot Yarışı, `sfx.js` 8 Ortam Döngüsü & `BlitzContinent.destroy()` Eksik Temizlik** | A16, A23, A28 | `client/js/fp/audio.js:55-90`, `client/js/sfx.js:115-170`, `server/blitz.js:6955` | `AudioContext.state === 'suspended'` iken slotlar rezerve edilip serbest bırakılmaz; `sfx.js` 8 ortam ses döngüsünü sessizken bile aktif tutar; `BlitzContinent.destroy()` bazı harita/timer referanslarını serbest bırakmaz. **Çözüm:** `ctx.state !== 'running'` ise erken çık; ortam döngülerini yalnız ilgili mevsim/kamera yakınlığında çalıştır; `destroy()`'da tüm `Map`/`Set`/timer'ları temizle. |
| `P2-11` | **İkincil 2B/Legacy Bellek Sızıntıları (`weather*.js`, `barriers.js`, `selection.js`)** | A23, A29 | `client/js/{weather,weather_gpu,barriers,selection}.js` | Yetim eski dosyalar repo içinde bakım borcu ve yanlış import riski taşır; sahne geçişlerinde birkaç Phaser grafik/event dinleyicisi `shutdown` olayında kaldırılmaz. **Çözüm:** 8 yetim dosyayı kaldır (Faz 3); `scene.events.once('shutdown', cleanup)` ile tüm dinleyicileri sök. |
| `P2-12` | **`worldgen.js` 3-Oyuncu Simetri Sapması, `% 8` Renk Çakışması & Kurt İni Mesafe Yanlılığı** | A1, A10, A21 | `server/worldgen.js:210-360`, `server/blitz.js:1674` | 3 oyunculu haritada başlangıç bölgeleri simetrik değildir; `% 8` renk kontrolü komşu oyunculara yakın ton verir; bazı başlangıç slotları 2 kurt inine yakınken diğerleri 0'a yakındır. **Çözüm:** 3-oyuncu için 120° açısal yerleşim; komşuluk grafiği 4-renk boyama; kurt inlerini başlangıç kalelerine dengeli mesafe kısıtıyla yerleştir. |
| `P2-13` | **`endSummary.js` >4 Mevsim `SEASON[i]` Çöküşü** | A10, A28 | `client/js/endSummary.js:110-135` | 18 dk uzun maçlarda 4 mevsimden fazla döngü yaşandığında `SEASON[i]` dizisi taşarak `undefined` metin/hata üretir. **Çözüm:** `SEASON[i % SEASON.length]` modüler indeksleme kullan. |
| `P2-14` | **Parşömen/Arazi Karo Dikişleri, 6 Eşzamanlı Dialog, Kupa `204` vs `12`, `favicon.ico` 404 & `?perf=1` Eksik HUD** | A1, A12, A13, A14, `m8` | `client/style.css`, `client/index.html`, `client/js/lobbyUi.js`, `client/js/perf.js` | Parşömen arka planda tekrar dikiş ızgarası görülür; aynı anda 6 `<dialog>` DOM'da açık kalabilir; profil kupası `204` iken lig kartı `12` gösterir; `/favicon.ico` her oturumda `404` döner (Puppeteer `m8`); `?perf=1` DOM paneli görünürlük anahtarı eksiktir. **Çözüm:** `client/favicon.ico` ekle; tekil `DialogManager`; kupa kaynağını birleştir; kesintisiz (seamless) parşömen dokusu; `?perf=1` hafif overlay ekle. |
| `P2-15` | **`exitPointerLock` `safe()` Dışında, `#fpEye` X-Clamp Eksikliği & Bayat `G` İmleç Konumu** | A4, A14, A26 | `client/js/fp/input.js:185`, `client/js/fp/eye.js:90`, `client/js/scene.js:1540` | `document.exitPointerLock()` bazı tarayıcılarda Promise reddi fırlatır ve `safe()` dışındadır; `#fpEye` ekranın sol/sağ kenarında taşar; `G` (Yarma) tuşunda imleç hareket etmediyse bayat dünya koordinatı kullanılır. **Çözüm:** `Promise.resolve(document.exitPointerLock?.()).catch(() => {})`; `#fpEye` X için `clamp(56, vw - 56)`; `G` tuşunda anlık kamera-merkez/imleç raycast yenile. |
| `P2-16` | **`audio.js` vs `juice.js` Taş/Ahşap Vuruş Yüzeyi Uyumsuzluğu** | A24, A25 | `client/js/fp/audio.js:240`, `client/js/fp/juice.js:190` | Kule/duvara vurulduğunda `juice.js` ahşap kıymığı çıkarırken `audio.js` taş çarpma sesi (veya tersi) çalar. **Çözüm:** `shared/structures_meta.js` içinde her yapı tipine tek `material: 'wood' | 'stone' | 'metal'` alanı tanımla; ikisi de buradan okusun. |

---

## 4. Derin Mimari, Matematiksel, Ekonomi, Blender/Shader & `SOZLESME.md` Denetim Bulguları

Bu bölüm, 29 ajanın **147 ham derin mantık kusurundan** tekilleştirilen **22 temel mimari/matematiksel kusuru (`DLF-01` – `DLF-22`)**, performans bütçesi sapmalarını, Blender/shader boru hattı ölçümlerini, 4.460+ satırlık ölü kod envanterini ve `SOZLESME.md` uyum haritasını teknik derinliğiyle ortaya koyar.

---

### 4.1 3B Kamera, Kuaterniyon & Koordinat Matematiği (`DLF-01` – `DLF-03`)

- **`DLF-01` — Dalış Projeksiyon Matrisi Kırılganlığı & `Z=0` Paralaks Varsayımı (`dive.js`, `renderer.js`):**
  Dalış geçişi kamerayı fiziksel olarak geri çekmek yerine projeksiyon matrisini doğrudan $P_{\text{dive}} = P \cdot T(0, 0, -\text{back})$ olarak yazar. Pencere boyutu değiştiğinde (`resize()`), Three.js `cam.updateProjectionMatrix()` çağrısı $T(0, 0, -\text{back})$ faktörünü siler ve tüm 3B sahneyi kırpma düzlemi dışına iter. Ayrıca dalış eğrisi hedef zemin yüksekliğini $Z = 0$ varsaydığı için tepedeki Komutan'a dalarken 2B↔3B optik merkez sıçrar. **Mimari Kural:** Projeksiyon matrisini elle bozmak yerine `camera.position` geri çekme + gerçek `heightAt(hx, hz)` hedeflemesi kullan.
- **`DLF-02` — 3-Yönlü `isCamp(99)` Merkez Çelişkisi & Köprü Yükseklik Uçurumu:**
  Ana Kale (`type = 99`) sunucuda, 2B sahnede ve 15–17 FP modülünde farklı `isCamp` eşikleriyle hesaplandığından 1×1 ve 2×2 yarım-hücre kayması arasında **+0.707 m** (Karakol **-0.707 m**) geometrik merkez sapması oluşur. Benzer biçimde köprü rampaları arazi `heightAt` fonksiyonuyla sürekli bağlanmadığı için `+0.42 m` / `-1.15 m` ani yükseklik uçurumu doğar.
- **`DLF-03` — Viewmodel Near-Clip (22.5 cm), `yawFromFacing(0,0)=NaN` & Antipod Kuaterniyon Sıçraması:**
  Birinci şahıs silahı `VERT_DEPTH = 22.5 cm` derinlikte ana kamera `near` düzlemiyle çakışır. `yawFromFacing(0,0)` sıfır bölmesiyle `NaN` üretir. `viewmodel:settle` kuaterniyon `slerp` işleminde $q_1 \cdot q_2 < 0$ kontrolü olmadığından en kısa yay yerine 360° ters dönüş yapabilir.

### 4.2 Savaş Fiziği, Hitbox, LOS & Anti-Cheat Matematiği (`DLF-04` – `DLF-06`)

- **`DLF-04` — `AIM_LEAD` Duvar-Hack (+%39 Menzil) & 2 Katman Sur İçinden Kale Kesimi:**
  Sunucu yakın dövüş menzil testi $p_{\text{hit}} = p_{\text{hero}} + \vec{d}\cdot L_{\text{lead}}$ noktasına kaydırılıp duvar ışın testi (`lineClear`) atlandığı için duvar arkasındaki birimler vurulur ve efektif menzil **+%39** uzar. RTS kuşatmasında ise $\text{reach}_{\text{melee}} + R_{\text{castle}} > 2 \cdot W_{\text{wall}}$ olduğundan piyadeler 2 katman sağlam Taş Duvar (`18.400 HP`) arkasındaki Ana Kaleyi **0 duvar hasarıyla** (`castleHp = -34`) keser.
- **`DLF-05` — Asimetrik `k.late` Zaman Enflasyonu, Pulse-Sprint & Tunneling:**
  `control.js` istemci gecikme telafisi `k.late`'i simetrik zaman bütçesine bağlamadığı için 2.00 sn duvar saatinde `2.53 sn` (**+%26.5** sürekli, ani hamlede **+%150** `dt`) hareket kazandırır. `300 ms` darbeli koşu (`sprint` aç/kapa) stamina kesimini **%66.7** atlatır (`39 → 13` stamina / `35.84 m`). Swept-circle çarpışma olmadığı için yüksek `dt`'de Komutan katı duvar/kule içinden geçer.
- **`DLF-06` — IEEE-754 `atkTimer` DPS Kaybı, `NaN` Ölümsüzlüğü & Mancınık Splash Tersinmesi:**
  `dt = 0.1` sn'nin ikili gösterim artığı yüzünden `soldier` (`0.9 → 1.0s`, **-%11.1 DPS**) ve `paladin` (`1.0 → 1.1s`, **-%10.0 DPS**) sistematik olarak 1 tik geç vurur. `scaleTowerDamage` `NaN` döndürdüğünde `u.hp = NaN` olup `u.hp <= 0 === false` üzerinden birim ölümsüzleşir. Mancınık `defensive` paladine direkt `21` (Sv.5: `12`), splash **`23`** (Sv.5: **`13`**) vurarak sıçrama hasarını direkt isabetin üstüne çıkarır.

### 4.3 A* Pathfinding, Flocking, Kuşatma & Crowd Steering (`DLF-07` – `DLF-10`)

- **`DLF-07` — 1-Hücre Gedik Geometrik Tıkanıklığı (%89 Mühürlü + Komutan Sığmıyor):**
  `NavGrid` hücre boyu ve duvar şişirme yarıçapı (inflation) 1-hücre genişliğindeki duvar gediğini 200 test konumunun **178'inde (%89.0)** tamamen kapatır. Açık kalan %11'de ise net boşluk `11.758` birim, Komutan çarpışma genişliği `12.113` birim (`-0.711` negatif açıklık) olduğundan Komutan kendi açtığı gedikten geçemez.
- **`DLF-08` — `NavGrid` Sabit Min-Heap Taşması (`NaN`) & `O(K³)` String-Pulling:**
  Duplicate-push yapan sabit boyutlu heap açık liste genişlediğinde bellek taşmasıyla `undefined/NaN` öncelik üretir; yol yumuşatma ise $O(K^3)$ iç içe çizgi-görüş testiyle uzun yollarda CPU'yu boğar.
- **`DLF-09` — `stuckTicks < QUEUE_YIELD_TICKS` Rezonans Fırtınası & Sur Arkası Deadlock:**
  Dar geçitte sıra bekleyen birim `QUEUE_YIELD_TICKS = 4` tik dururken `stuckTicks >= 3` her 300 ms'de A* tetikler (`0→1→2→3→0` sonsuz salınım: `28.3 A*/sn`; 18 dk maçta **`219.017` A* çağrısı = `173.6 sn` CPU**). Sur arkasındaki düşman birime saldıran birimler `breachStructId` atansa bile hedef önceliği yüzünden **0 duvar hasarıyla 1192 tik** donar.
- **`DLF-10` — `FpCrowd` Geometrik Halka Taşması (%115.8), ISO/Öklid Çelişkisi & Attack-Token Yokluğu:**
  1v25 yakın dövüşte tek `outer` halkası **%115.8** taşarak `12.34` birim gömülme (`%76` çap), `9×` üst üste binme ve `529` walk↔idle titremesi üretir. `FpCrowd` fiziksel ayrıştırmadan SONRA çalıştığı için askerleri kulelerin içine (`44` birim-tik) iter. Saldırı jetonu (attack-token) olmadığı için 15–25 asker aynı anda `15 vuruş/sn` (`234–240` DPS) vurup Komutanı **`2.6 – 4.1 sn`** içinde eritir.

### 4.4 Ekonomi, Bina Evrimi, Depo & Stratejik Denge (`DLF-11` – `DLF-13`)

- **`DLF-11` — Ekonomi İade / Yükseltme Üçlü Arbitrajı & `p.wood = NaN`:**
  Sunucu yıkımda `spentTier(t) * 0.5` kümülatif formülünü kullandığı için Çifte/Mancınık bas-yık **`+13A/+19O` – `+30A/+29O`** sınırsız kaynak basar (`56.54 ms`'de `9999/9999`), yükseltmede ise tam sonraki kademe bedelini kesip istemcide tek-kademe iade gösterdiği için **-%33.8 negatif arbitraj** yaratır; Sv.2+ Kışla yıkımında `c.wood === undefined` yüzünden `p.wood = NaN` olarak odunu kalıcı bedava yapar.
- **`DLF-12` — ROI Tersinmesi (Sv.5 Karakol vs Sv.5 Kale) & Sınırsız Ordu Üstel Çöküşü:**
  Sv.5 Karakol **4.25×** verimle erken oyunu domine ederken, Ana Kale Sv.5 yükseltmesinin geri ödemesi **666.7 sn** (8 dk maçtan uzun) sürer. Sınırsız Kışla/Ordu nedeniyle 18 dk doğal maçta ordu **`695`** birime, tik süresi **`2959.5 ms`**'ye, ağ trafiği **`203.7 KB / 100 ms`** (`16.3 MB/sn`)'ye ve depo taşma kaybı **`174.095`** kaynağa ulaşır.
- **`DLF-13` — `rollChest` `0.50×` Uç Sapması & Elenen Oyuncunun 1. Olması:**
  `Math.round(min + Math.random() * (max - min))` uç aralıkları yarı genişlikte örnekler (`0.50×`, 200K Monte Carlo kanıtlı). Maç sonu sıralamasında `alive` birincil anahtar olmadığı için elenmiş bir oyuncu yüksek eski puanıyla 1. olabilir.

### 4.5 Zero-Allocation Render, GPU/Bellek Sızıntıları & Ağ Senkronu (`DLF-14` – `DLF-16`)

| Bütçe / Alt Sistem | Ölçülen Canlı / Kod Durumu | Hedef Üretim Bütçesi | Birincil Kök Neden |
|---|---|---|---|
| **FPS 3B Maks Kare (Spike)** | **`1936.6 ms`** (p99 `49.1 ms`) | `< 33 ms` (p99 `< 16.6 ms`) | `warmDraw` 150× 2048² shadow+MSAA + PMREM + senkron `dive` taraması |
| **FPS 3B Üçgen / Draw Call** | **`2,908,508` tri** / `115` call | `< 600K` tri / `< 80` call | `flora.js` 3 çim halkası (`10M` VTF) + 2× shadow pass + unculled `water` |
| **GPU Yaşam Boyu Sızıntı** | Geo `161→177`, Tex `56→64` | `+0` / `+0` kararlı | `flora.js:upload()` VAO/geo sızıntısı, `ground.js` `ImageBitmap`, `_uploadTile` |
| **RTS 2B Bellek & Layout** | `+8.18 MB / 5 sn`, 120 Hz reflow | `< 1 MB/dk`, 0 reflow | `perf.js` rest-array, `worldfx` O(T×U), `_showSelBoxHud`, 10 Hz DOM |
| **FPS Audio Havuzu** | **`%23.2` voice stealing** (`16/69`) | `< %5` stealing | Mesafe/öncelik bütçesi eksikliği & 175 birimde ses fırtınası |
| **18 dk Sunucu Tik & Ağ** | Max **`2959.5 ms`**, **`203.7 KB/100ms`** | `< 30 ms` p99, `< 15 KB/tik` | 695 birim, `219K` A*, tam-snapshot JSON, 0 FoW/AoI |

- **`DLF-14` — `BEFORE_RENDER` 1-Kare Bayat Kamera & 3B Frame Bütçesi Aşımı:** Kamera güncellemesi `viewmodel`/`flora`/`hud` projeksiyonundan sonra bittiği için her dönüşte 1 kare gecikme oluşur; `warmDraw`, 3 PointLight ve 2.91M üçgen GPU'yu tıkar.
- **`DLF-15` — Çok Katmanlı GPU/RAM/Socket Sızıntı Zinciri:** `flora.js:upload` (VAO+Geo), `ground.js` (`16–64 MB` `ImageBitmap`), `_uploadTile` (`13–78 MB` Phaser VRAM), `window.__fpCtx` (tam `WebGLRenderer`), `eco` `32 MiB` gölge, `server/lobby.js:byToken` ve `continent:newContinent` sınırsız 10 Hz timer'lar.
- **`DLF-16` — Ağ & Durum Makinesi Yarış Üçgeni:** `fp/net.js` `pn=0` boş halka eşleşmesi (`+235.8 m` snap), `ensureContinentMap` `++mapLoadSeq` yarışı (kayıp arazi), `index.js:182` `fp.modeAt < at` ölü zaman gardı ve `_broadcastState` %100 maphack yayını.

### 4.6 Blender (`bpy`), PBR & 2B/3B Shader Boru Hattı (`DLF-17` – `DLF-18`)

- **`DLF-17` — Ters Geometri Normalleri, Ters Bake Ekseni & Bozuk Normal Haritası:**
  `art/fp/common.py` `det < 0` ile bina mesh'lerinin **%32–44'ünde ters normal**, Karakol'da **%48.4 siyah üçgen** üretir. `export_structs.py` `world_to_three`'yi bake'ten önce yaptığı için +Z yosun/güneş/AO haritası bozulur. `ice_frozen_n.webp` **%100 negatif `N.z = -0.717`** içerir ve normal haritalar kayıplı VP8 WebP ile bozulur.
- **`DLF-18` — 3×4 Lineer Skinning Çökmesi, Donuk Okçu Yayı & 2B Gölge Boyanması:**
  `export_units.py` 3×4 matris harmanlamasıyla omuz/kalça eklemlerinde **%48–90 hacim çökmesi** oluşturur; okçunun yayı `root`'a sabitlenmiştir. 2B `TEAM_COLOR_FS` gölge piksellerini koruyamadığından asker gölgelerinin **%40–99.8'ini** takım rengine boyar.

### 4.7 4 Mevsim, Rüzgar, Su/Buz & Girdi İzolasyonu (`DLF-19` – `DLF-20`)

- **`DLF-19` — Kopuk Atmosfer/Mevsim Durumu & Gece-Gündüz Karo Yırtılması:**
  5 modülde (`sky`, `flora`, `weather`, `structures`, `juice`) birbirine **180° zıt** rüzgar vektörleri, 2B haritada 35 sn açık su varken 3B'de 2.4 cm buz görünmesi, yaz açlığının `winterSick` donma bayrağına çökmesi ve gece-gündüz tint'inin merkez karolarda keskin siyah dikdörtgen bırakması ortak tekil çevre durumunun (`fp.env` + `shared/season_curves.js`) yokluğundan kaynaklanır.
- **`DLF-20` — Çoklu-Yazar Girdi & UI Yarışları:**
  `hud.js` → `input.js:278` tek-kare ezmesi (ölü Nara/Yarma butonları), `free`-modu HUD tıklamalarının saldırı tetiklemesi, `_isTouchPtr`'nin Phaser `p.wasTouch` yerine var olmayan `p.pointerType`'a bakması, `rulePlaques` closure'ının `s.name`'i silmesi ve `#fpEye`'ın üçlü dikey ofsetle 150 px yukarı kayması.

### 4.8 Modüler Mimari, Ölü Kod Envanteri & `SOZLESME.md` Uyumu (`DLF-21` – `DLF-22`)

- **`DLF-21` — 3 Dev Monolit & 8 Kopya Sabit Ailesi (SSOT Yokluğu):**
  Kod tabanının omurgası 3 dev dosyada toplanmıştır: `server/blitz.js` (**6.980 satır**), `client/js/scene.js` (**6.602 satır**), `client/js/main.js` (**2.785 satır**) = **16.367 satır**. Sekiz temel sabit ailesi (1. yapı merkez/footprint `isCamp`, 2. krallık renk paletleri, 3. inşa/yükseltme/iade maliyetleri, 4. birim formasyon matematiği, 5. mevsim/buz/güneş eğrileri, 6. dünya↔3B koordinat dönüşümü, 7. yapı materyal tipleri, 8. Türkçe etiket/iyelik kuralları) 2 ila 17 dosyaya kopyalanmıştır.
- **`DLF-22` — `SOZLESME.md` Sürüklenmesi & 4.460+ Satır Ölü Kod Envanteri:**
  `client/js/fp/SOZLESME.md` §4–§12 bölümleri gerçek kodla çelişmektedir (tuş atamaları, `KeyE` belgesiz çıkışı, üçgen/draw-call bütçeleri, dosya sorumlulukları, `audio.js`/`flora.js` kontratları). Ayrıca aşağıdaki **8 tamamen yetim (0 aktif import) dosya** toplam **4.460+ satır** ölü kod oluşturmaktadır:
  - `server/fog.js` (244 satır — eski 1v1 12-bulut sisi)
  - `client/js/fog.js` (741 satır — `TEXTURE1` bozan eski 2B sis)
  - `client/js/barriers.js` (eski 1v1 bariyer çizici)
  - `client/js/seasons.js` (eski mevsim yöneticisi)
  - `client/js/selection.js` (eski seçim yardımcısı)
  - `client/js/weather.js` & `client/js/weather_gpu.js` (eski 2B hava durumu modülleri)
  - `client/js/worldfx.js` (eski O(T×U) çimen/efekt modülü)

---

## 5. Uygulamaya Hazır Çok Ajanlı Geliştirme Planı (Dosya Çakışmasız · `workspace: "branch"`)

Bu yol haritası, **75 benzersiz teknik hatayı (25 P0 · 34 P1 · 16 P2)** ve **22 derin mimari kusuru** 4 ardışık fazda, her faz içinde paralel çalışan geliştirici ajanların **%100 örtüşmeyen (disjoint) dosya sahipliğiyle** izole `workspace: "branch"` dallarında çalışıp sıfır merge çakışmasıyla `main`'e birleşeceği şekilde tasarlanmıştır.

> **Sıfır Çakışma Altın Kuralı:** Aynı faz içindeki hiçbir iki paralel ajan aynı dosyaya yazmaz. Fazlar arası geçişte önce o fazın tüm dalları belirtilen sırada `main`'e birleştirilir, faz kabul kapısı (unit test + sim + canlı Puppeteer) yeşil geçtikten sonra bir sonraki fazın dalları güncel `main`'den açılır.

```mermaid
flowchart LR
    M0["main (Denetim Bazı)"] --> P0["Faz 0: Acil P0 Çökme, ATO, Soft-Lock & Oturum (5 Paralel Ajan)"]
    P0 --> G0{"Kapı 0: Fuzz 0/9 Çökme + Deploy/Reconnect OK"}
    G0 --> P1["Faz 1: RTS↔FPS Fizik, Pathfinding, Kuşatma & Ekonomi (5 Paralel Ajan)"]
    P1 --> G1{"Kapı 1: 1v25, Gedik %0 Mühür, 18dk <30ms Tik"}
    G1 --> P2["Faz 2: 60+ FPS Zero-Alloc, <600K Tri, Sızıntı & Blender/Shader (5 Paralel Ajan)"]
    P2 --> G2{"Kapı 2: Puppeteer m8 Max<33ms, +0 GPU Sızıntı"}
    G2 --> P3["Faz 3: 4 Mevsim/Sis, Türkçe Tipografi, Responsive HUD, shared/ & SOZLESME (4 Paralel Ajan)"]
    P3 --> G3{"Kapı 3: Tam 30-Kriter Üretim Onayı"}
```

---

### Faz 0 — Acil P0 Çökme, Soft-Lock, Güvenlik/FoW, Oturum & Ağ Otoritesi
**Amaç:** Uzaktan sunucu çökertme, hesap ele geçirme (ATO), sonsuz kaynak matbaası / `NaN` odun, deploy/reconnect soft-lock'ları, hayalet soket devralma ve kritik RTS↔FPS/input/UI blokajlarını ivedilikle kapatmak.
**Çözülen ID'ler:** `P0-01`..`P0-11`, `P0-18`, `P0-19`, `P0-22`, `P0-23` (kritik bölümü), `P1-29`, `P1-30`, `P1-33`, `P1-34` (rate-limit), `P2-04`, `P2-05`.

| Ajan | Branch Adı (`workspace: "branch"`) | Kesin & Örtüşmeyen Dosya Sahipliği (SADECE Bu Dosyalar) | Sorumluluk & Teslimatlar |
|---|---|---|---|
| **`F0-A1`** *(Sunucu Güvenlik & Lobi Otoritesi)* | `fix/f0-server-auth-lobby` | `server/index.js`, `server/lobby.js`, `server/db.js`, `server/test/lobby.test.js` | `onSafe`/`safeAck`/`asNum`/`asStr` (`P0-01`), `activeSocketByToken` fencingleme + `session:displaced` (`P0-06`), `deploy`/`running` 90s grace + `byToken` temizlik + bot `updateSettings`/`returnToLobby` (`P0-08`), `continent:newContinent` kaldırma (`P0-10`), `heroAbility` rate-limit (`P1-34`), `claimMatchReward` atomik SQLite transaction (`P0-11`), tekil reconnect ack (`P0-09`), `slotIndex:null` sıkı doğrulama (`P2-04`). |
| **`F0-A2`** *(Sunucu Ekonomi, FoW/AoI & Maç Bitişi)* | `fix/f0-server-blitz-econ-fow` | `server/blitz.js`, `server/economy_config.js`, `server/match_stats.js`, `server/test/match_flow.test.js` | `continent:ended` token çıkarma + SHA-256 `playerId` (`P0-02`), oyuncu-bazlı AoI/FoW filtreli `_broadcastState` + düşman ekonomi/kapan gizleme (`P0-03`), `calcStructSpent` `c.wood\|\|0` (`P0-04`), gerçek `st.spent` + fark yükseltme + `storageCap` (`P0-05`), `unitIds` Set(120) + `MAX_ARMY_CAP` + bölge kışla limiti (`P0-10`), `_finishMatch` `try/catch` + `alive`-öncelikli sıralama (`P0-11`), lobi bot `isBot:true` + renk koruma (`P1-29`), post-match guard (`P2-05`). |
| **`F0-A3`** *(İstemci Ağ, Lobi & Deploy Kurtarma)* | `fix/f0-client-session-lobby` | `client/js/main.js`, `client/js/lobbyUi.js`, `client/js/store.js`, `client/js/ui/router.js` | `ensureContinentMap` `++mapLoadSeq` & `fetchMapMeta` null-cache fix + `applyContinentInit` `store.structures=[]` (`P0-09`), `st.status==='running'` `in-deploy` self-healing (`P0-07`), `session:displaced` banner + aktif sefer çıkış/dönüş düğmesi (`P0-06`), `rulePlaques` ad ezme fix + "Botla Doldur" + rollback + `KODLA KATIL` hata tostu (`P0-23`, `P1-29`), elenme seyirci kartı (`P1-30`), `matchGen` filtresi (`P1-33`), istemci yıkım iadesi eşitleme (`P0-05`). |
| **`F0-A4`** *(FPS Durum Makinesi, Net & Girdi)* | `fix/f0-fp-fsm-net-input` | `client/js/fp/index.js`, `client/js/fp/state.js`, `client/js/fp/net.js`, `client/js/fp/input.js`, `client/js/fp/hud.js`, `client/js/fp/dive.js`, `client/js/fp/renderer.js`, `client/js/fp/exit.js` | `fp.enterGen` & `fp.loadGen` (`fp.modeAt < at` + mevsim yarışı + `teardown` `closing` + `prewarm` `finally`, `P0-18`), `net.js` `h.pn <= 0 \|\| h.pn <= lastAckPn` (`P0-19`), `renderer.js:resize()` dalış `P×T(0,0,-back)` koruma (`P0-19`), `input.queueAbility` + `free`-mod HUD izolasyonu + `Escape` modal stack & `KeyE` kaldırma (`P0-22`, `P0-23`), `hud.js:318` `d.dead` kurt ini (`P0-23`). |
| **`F0-A5`** *(Mobil Web/Android & Sahne Harita)* | `fix/f0-mobile-scene-map` | `mobile/App.js`, `client/js/scene.js`, `client/js/mapTiles.js` | `scene.js` `_isTouchPtr` (`p.wasTouch`), `pendingMapSwitch` tüketimi (`P0-09`), `blur` WASD temizleme & `Ctrl+A` `preventDefault`, kıta görünümü SEÇ + `#wbTypes` off-by-one (`P0-23`), `mapTiles.js` in-flight Promise tekilleştirme (`P1-18`), `mobile/App.js` Android `backResult` + mobil menü butonu (`P0-22`). |

- **Faz 0 Birleştirme Sırası:** `F0-A1` → `F0-A2` → `F0-A3` → `F0-A4` → `F0-A5` (0 dosya örtüşmesi).
- **Faz 0 Otomatik Kabul Kapısı:**
  1. `npm test` (%100 yeşil) + yeni `fuzz_dos.test.js` (`non_fn_ack` & `{toString:1,valueOf:1}`: **0/9 sunucu çökmesi**).
  2. `security_ato_fow.test.js`: `continent:ended`'de `token` alanı yok; düşman `continent:state`'te sis dışı birim/kapan/kaynak **0 sızıntı**; 2. sekme bağlanınca 1. sekme `SESSION_DISPLACED` alır ve eski soket komutları **%100 reddedilir**.
  3. `econ_exploit.test.js`: Sv.2+ Kışla yıkımında `Number.isFinite(p.wood) === true`; 400× Çifte/Mancınık bas-yık net kâr `<= 0`; Ateş→Çifte yükseltme <= yık+yeniden kur.
  4. Canlı Puppeteer testi: `m3` reconnect sonrası `store.continent3d !== null` ve kara dokusu görünür; Deploy `0:00` otomatik geçişte `in-deploy` **0 sn** içinde kapanır; FPS `.fh-ab` tıklaması Nara/Yarma tetikler.

---

### Faz 1 — RTS↔FPS Çekirdek, Savaş Fiziği, Pathfinding/Kuşatma & Ekonomi Denge Düzeltmeleri
**Amaç:** Savaş anti-cheat ve hitbox/LOS doğruluğunu sağlamak, 1-hücre gedik/kuşatma/sur arkası deadlock'larını bitirmek, `NavGrid`/`FpCrowd` 1v25 ölçeklenmesini ve 8/12/18 dk ekonomi/ROI dengesini oturtmak.
**Çözülen ID'ler:** `P0-12`..`P0-17`, `P1-01`..`P1-15`, `P2-01`..`P2-03`, `P2-06`..`P2-08`, `P2-12`, `P2-13`.

| Ajan | Branch Adı (`workspace: "branch"`) | Kesin & Örtüşmeyen Dosya Sahipliği (SADECE Bu Dosyalar) | Sorumluluk & Teslimatlar |
|---|---|---|---|
| **`F1-A1`** *(Sunucu FP Savaş, Crowd, Emir & Anti-Cheat)* | `fix/f1-server-heroes-crowd` | `server/heroes/fp_combat.js`, `server/heroes/abilities.js`, `server/heroes/control.js`, `server/heroes/fp_crowd.js`, `server/heroes/fp_orders.js`, `server/heroes/commander.js`, `server/heroes/index.js`, `server/test/fp_combat.test.js`, `server/test/fp_crowd.test.js`, `server/test/fp_orders.test.js`, `server/test/heroes.test.js` | `AIM_LEAD` duvar-hack/reach fix + parry 0-stun/cleave (`P0-16`), `u.dash` stagger yasağı + simetrik `k.late` + sürekli sprint stamina + swept-circle çarpışma (`P0-16`), `possess` çık-gir tekil `atkCd`/`regenDelay` (`P1-06`), `FpCrowd` 3-halka + ayrıştırma-öncesi sıra + attack-token (`P0-15`), `tickFollow` `hero.fy` sıfır-vektör düzeltmesi (`P0-17`), `exitFp` güvenli NavGrid snap (`P0-18`), `stopSec` parry (`P2-06`). |
| **`F1-A2`** *(NavGrid, 1-Hücre Gedik & Dünya Üretimi)* | `fix/f1-server-navgrid-worldgen` | `server/navgrid.js`, `server/worldgen.js`, `server/test/map_layouts.test.js`, `server/test/map8_golden.test.js`, `server/test/zones.test.js` | İndeksli decrease-key min-heap (0 `NaN`/taşma) + `avoidZones` tam rota maliyeti (`P0-14`), 1-hücre gedik geometrisi (%89 → %0 mühürlenme + Komutan geçişi, `P0-12`), `O(K)` ikili-arama string-pulling + kış/bahar `staticDist` yenileme (`P1-14`), 3-oyuncu 120° simetri & kurt ini mesafe dengesi (`P2-12`). |
| **`F1-A3`** *(Kuşatma, Ekonomi ROI, Birim Mekaniği & Ödüller)* | `fix/f1-server-siege-balance` | `server/blitz.js`, `server/unit_mechanics.js`, `server/rewards.js`, `server/test/unit_orders.test.js`, `server/test/borders.test.js`, `server/test/formation_parity.test.js`, `server/test/traps.test.js` | `isCamp(99)` ayrımı (`P0-12`), sur arkası `breachStructId` kilidi + 2 kat sur LOS engeli + elenen hayalet sur & aynı-tik kale yıkımı idempotency (`P0-13`), `stuckTicks >= 8` + repath cooldown + `_resumeBatch` + `attackMove` açık yol önceliği (`P0-14`, `P1-13`), mancınık tek `proj:rock` & `splash <= 0.7*direct` (`P0-17`), `scaleTowerDamage` `NaN` gardı (`P0-16`), Sv.5 Karakol/Kale ROI & Final 2× & Bot AI stalemate kurtarma (`P1-01`..`P1-05`), IEEE-754 `atkTicks` (`P2-01`), kurt/şövalye (`P2-02`, `P2-03`), `rollChest` `Math.floor` + `royal` sandık (`P2-07`). |
| **`F1-A4`** *(İstemci FP Hareket, Kamera, Savaş & Zemin)* | `fix/f1-client-fp-physics` | `client/js/fp/motion.js`, `client/js/fp/camera.js`, `client/js/fp/combat.js`, `client/js/fp/ground.js`, `client/js/fp/ground_data.js`, `client/js/fp/coords.js`, `client/js/fp/guard.js` | `isCamp(99)` 3B merkez eşitleme (`P0-12`), `motion.js` dinamik spatial-hash collider + elips/eğim senkronu (`P1-10`), anlık duvar güncelleme + `tired` eşik senkronu + `guard.js` `calmBroadcastTicks=1` (`P1-09`), köprü rampa spline `heightAt` (`P1-11`), `combat.js` riposte/feint sunucu hizalaması (`P1-07`), `yawFromFacing(0,0)` NaN gardı (`P2-08`). |
| **`F1-A5`** *(Taktik, Formasyon, Hazine & Maç Sonu)* | `fix/f1-client-tactics-meta` | `client/js/tactics.js`, `client/js/buildLimits.js`, `client/js/iso.js`, `client/js/heroBar.js`, `client/js/treasury.js`, `client/js/endSummary.js`, `client/js/guide.js` | İstemci formasyon & bina limit parity (`P1-02`, `P1-15`), `treasury`/`endSummary` `mount()`/`unmount()` yarış temizliği (`P1-28`), `endSummary` `SEASON[i % 4]` (>4 mevsim çöküşü, `P2-13`), güncel Türkçe rehber & kupa kaynağı eşitleme (`P2-14`). |

- **Faz 1 Birleştirme Sırası:** `F1-A2` → `F1-A1` → `F1-A3` → `F1-A4` → `F1-A5` (0 dosya örtüşmesi).
- **Faz 1 Otomatik Kabul Kapısı:**
  1. `sim_agent_6.js` (1v25): `outer` halka taşması **%0**, kule içi gömülme **0 tik**, `walk↔idle` titreme `< 30`, Komutan hayatta kalma `8–12 sn`, `soldier`/`paladin` DPS sapması `< %0.5`.
  2. `sim_agent_8.js` (Kuşatma): 200 konumda 1-hücre duvar gediği mühürlenme **0/200 (%0)** + Komutan geçişi `%100`; 2 katman taş duvar arkasından kaleye **0 hasar**; sur arkası atlı deadlock **0 tik**.
  3. `sim_agent_7.js` & `sim_agent_11.js`: `tickFollow` doğu/batı açı hatası `< 1°`; `300 ms` pulse-sprint stamina hilesi `< %2`; `possess-weave` DPS artışı `%0`; mancınık `splash < direct`.
  4. `sim_agent_10.js` (18 dk 8-oyunculu): Sunucu tik P99 **`< 30 ms`**, max **`< 80 ms`**, paket boyutu **`< 15 KB / 100 ms`**, A* çağrısı `< 25.000`, `rollChest` uç/orta oranı `0.95–1.05×`.

---

### Faz 2 — 60+ FPS Zero-Allocation Render, 2.91M Üçgen/Draw-Call, GPU Sızıntı & Blender/Shader Yükseltmesi
**Amaç:** Puppeteer `m8` canlı ölçümündeki `1936.6 ms` FPS spike'ını `< 33 ms`'ye, `2.91M` üçgeni `< 600K`'ya, GPU geometry/texture sızıntısını `+0/+0`'a, audio voice stealing'i `< %5`'e indirmek; Blender `bpy` ters normalleri, normal haritaları ve 2B RTS görsel kalite kusurlarını düzeltmek.
**Çözülen ID'ler:** `P0-20`, `P0-21`, `P0-24`, `P1-16`..`P1-19`, `P1-22`, `P1-31`, `P1-34` (audio), `P2-08` (viewmodel), `P2-09`, `P2-10`.

| Ajan | Branch Adı (`workspace: "branch"`) | Kesin & Örtüşmeyen Dosya Sahipliği (SADECE Bu Dosyalar) | Sorumluluk & Teslimatlar |
|---|---|---|---|
| **`F2-A1`** *(3B Renderer, Zero-Alloc, Worker & Viewmodel)* | `fix/f2-fp-renderer-perf` | `client/js/fp/renderer.js`, `client/js/fp/jobs.js`, `client/js/fp/pack.js`, `client/js/fp/viewmodel.js`, `client/js/fp/mathpool.js`, `client/js/perf.js` | Sabit sıralı `BEFORE_RENDER` kamera-önce pipeline (`P0-20`), `warmDraw` `32×32 samples:0` gölgesiz + `eco` 0 MiB gölge + adaptif MSAA RT yeniden kullanım (`P1-16`), `jobs.js` sabit 2-worker havuzu + `AbortController` (`P1-18`, `P1-19`), `pack.js` `ImageBitmap.close()` (`P1-19`), `viewmodel.js` ayrı depth-clear geçişi (0 near-clip, `P1-10`) & antipod `slerp` (`P2-08`), `perf.js` kapalıyken 0-overhead + `?perf=1` hafif overlay (`P0-21`, `P2-14`), prod'da `window.__fpCtx = null` (`P0-20`). |
| **`F2-A2`** *(3B Flora, Yapılar & Birimler VRAM/Üçgen Bütçesi)* | `fix/f2-fp-flora-structs-units` | `client/js/fp/flora.js`, `client/js/fp/flora_data.js`, `client/js/fp/structures.js`, `client/js/fp/structures_data.js`, `client/js/fp/units.js` | `flora.js:upload()` tam `dispose()` (0 VAO/Geo sızıntısı, `P0-20`), çim LOD + frustum culling (`2.91M → <550K` tri), trample dirty-flag 15 Hz + 3 PointLight tasfiyesi (`P1-17`), `units.js`/`structures.js` null-safe idempotent `dispose()` (`P0-20`, `P1-19`), yaprak-gövde ortak rüzgar fazı (`P2-09`). |
| **`F2-A3`** *(3B Gök, Su, Hava, Efekt & Ses Havuzu)* | `fix/f2-fp-env-audio` | `client/js/fp/sky.js`, `client/js/fp/water.js`, `client/js/fp/weather.js`, `client/js/fp/juice.js`, `client/js/fp/audio.js`, `client/js/fp/audio_synth.js`, `client/js/sfx.js` | `sky.js` asenkron/dilimli PMREM + uniform `texture2D` (`P0-20`, `P2-09`), `water.js` parçalı frustum-culled quad (`P1-17`), `weather.js` boşken `visible=false` + `dt` NaN gardı (`P1-17`, `P2-09`), `juice.js` billboard dikey tekillik + bounty Y/mipmap (`P1-27`, `P2-09`), `audio.js` öncelik+mesafe bütçesi (`%23.2 → < %5` stealing) + `suspended` gardı (`P1-34`, `P2-10`), `sfx.js` tembel ortam döngüleri (`P2-10`). |
| **`F2-A4`** *(2B Phaser Sahne, Birim Efekt, Gölge & Karo VRAM)* | `fix/f2-client-2d-render-quality` | `client/js/scene.js`, `client/js/unitfx.js`, `client/js/daynight.js` | `TEAM_COLOR_FS` parlaklık/doygunluk gölge koruma kapısı (`P0-24`), `_showSelBoxHud` `translate3d` (0 reflow, `P0-21`), `_uploadTile` eski karo `textures.remove` (`P1-18`), `killTweensOf(proxy)` kamera yarışı (`P1-12`), RTS asker yönlü gölgesi + ceset 8s fade/max-20 + hasar metni batching + yumuşak parçacık + seçimde ızgara temizliği (`P1-31`), balistik ok süre eşitleme (`P1-08`), gece-gündüz tekil tint katmanı (`P0-25`, siyah dikdörtgen karo sonu). |
| **`F2-A5`** *(Blender `bpy` Geometri, Bake, Skinning & Normal Harita)* | `fix/f2-art-blender-pipeline` | `art/build_assets.py`, `art/fp/common.py`, `art/fp/export_structs.py`, `art/fp/export_units.py`, `art/fp/export_viewmodel.py`, `art/fp/make_ground.py`, `art/world/biomes.py`, `art/world/towers.py`, `art/world/blitz_structures.py`, `art/world/studio_rig.py`, `art/units/rig.py`, `art/units/render.py`, `art/world/ground.py` | `MB.beam`/`prism` `det < 0` ters yüz düzeltme (%32–44 → %0 ters normal, `P0-24`), `export_structs.py` bake-sonrası-`world_to_three` + `weld()` + Outpost %48.4 siyah üçgen fix + `wolf_den_pad` (`P0-24`, `P1-22`), `ice_frozen_n.webp` OpenGL `+Z` & lossless VP8L (`P0-24`, `P1-22`), `export_units.py` okçu yayını `hand_L`'ye bağlama + Dual-Quaternion skinning (`P0-24`, `P1-22`), PBR Linear metalness + `persistent_data` temizliği (`P1-22`). |

- **Faz 2 Birleştirme Sırası:** `F2-A5` → `F2-A1` → `F2-A2` → `F2-A3` → `F2-A4` (0 dosya örtüşmesi).
- **Faz 2 Otomatik Kabul Kapısı:**
  1. İzole 8 kişilik Puppeteer `m8` canlı benchmark:
     - FPS 3B: `avgFps >= 60`, `p99FrameMs <= 16.6 ms`, **`maxFrameMs <= 33 ms`** (`1936.6 ms` spike tamamen yok!).
     - Geometri/Draw bütçesi: **`triangles <= 600,000`** (`2.91M`'den ≥%79 düşüş), **`drawCalls <= 80`**.
     - 31× `exitFp()` + 4 mevsim geçişi sonrası: **`Δgeometries == 0`**, **`Δtextures == 0`**, JS heap artışı `< 3 MB`.
     - Audio: `stolen / played < %5` (`%23.2`'den düşüş).
  2. Otomatik varlık doğrulayıcı (`art/verify_assets.py`): tüm GLB'lerde ters normal `%0`, `ice_frozen_n.webp` ort. `N.z >= 0.85`, Outpost siyah üçgen `%0`.
  3. 2B RTS: `TEAM_COLOR_FS` gölge piksel boyanması `< %3`; seçim kutusu sürüklerken Chrome trace'te `0` Forced Reflow.

---

### Faz 3 — 4 Mevsim/Rüzgar/Sis Bütünlüğü, Türkçe Tipografi, Responsive HUD, `shared/` SSOT & `SOZLESME.md`
**Amaç:** 8 kopya sabit ailesini `shared/` altında tekilleştirmek, 4.460+ satır ölü kodu temizlemek, 5 kopuk rüzgar vektörünü ve 2B↔3B mevsim/su/sis geçişlerini birleştirmek, Türkçe tipografi/ekler, WCAG klavye erişilebilirliği, 640–1920px responsive HUD ve `SOZLESME.md` uyumunu tamamlamak.
**Çözülen ID'ler:** `P0-23` (kalan tasarım/erişilebilirlik), `P0-25`, `P1-20`, `P1-21`, `P1-23`..`P1-27`, `P1-32`, `P2-11`, `P2-14`..`P2-16`.

| Ajan | Branch Adı (`workspace: "branch"`) | Kesin & Örtüşmeyen Dosya Sahipliği (SADECE Bu Dosyalar) | Sorumluluk & Teslimatlar |
|---|---|---|---|
| **`F3-A1`** *(SSOT `shared/`, Ölü Kod Temizliği & `SOZLESME.md`)* | `fix/f3-shared-ssot-cleanup` | `shared/coords.js`, `shared/structures_meta.js`, `shared/economy_formulas.js`, `shared/season_curves.js`, `shared/formation.js`, `shared/labels_tr.js`, `client/js/fp/SOZLESME.md`, `docs/BULUT_GOZCU.md`, + **silinecek 8 yetim dosya:** `server/fog.js`, `client/js/fog.js`, `client/js/barriers.js`, `client/js/seasons.js`, `client/js/selection.js`, `client/js/weather.js`, `client/js/weather_gpu.js`, `client/js/worldfx.js` | 8 kopya sabit ailesini tek kaynaklı `shared/` modüllerine taşır (`P1-32`, `P2-16`); Türkçe ünlü uyumlu iyelik eki (`labels_tr.js`, `P1-27`); 4.460+ satır yetim ölü kodu temizler (`P1-21`, `P1-32`, `P2-11`); `SOZLESME.md` §4–§12'yi gerçek kod, tuşlar ve Faz 2 bütçeleriyle %100 eşitler. |
| **`F3-A2`** *(Tipografi, CSS Responsive HUD, WCAG & Favicon)* | `fix/f3-ui-css-typography` | `client/index.html`, `client/style.css`, `client/lobby.css`, `client/css/fp.css`, `client/favicon.ico` | Türkçe tam destekli `Cinzel`/`Cormorant Garamond` + `Alegreya Sans` (`tabular-nums`), `#inkBleed` kaldırma (`P1-25`), global `outline:none !important` silip `:focus-visible` ekleme (`P0-23`), `fp.css` pusula `clamp()` + `.fh-ab` `min-width: 7.4em` (0 taşma, `P0-23`, `P1-26`), 640–1280px pill/bar responsive + 44×44px mobil hedefler + `safe-area-inset` (`P1-24`, `P1-26`), `client/favicon.ico` (0 adet 404, `P2-14`), seamless parşömen dokusu (`P2-14`). |
| **`F3-A3`** *(İstemci HUD Performansı, Türkçe Metin, `#fpEye` & Kısayollar)* | `fix/f3-client-hud-ux-eye` | `client/js/main.js`, `client/js/lobbyUi.js`, `client/js/ui/intents.js`, `client/js/ui/layout.js`, `client/js/fp/eye.js` | 10 Hz HUD dirty-check (0 gereksiz DOM yazımı, `P0-21`), `#buildBar`/`#selBar` karşılıklı dışlama + doğru Mancınık kartı + boş `<img src="">` gizleme (`P1-26`, `P1-27`, `P1-31`), tekil `DialogManager` (6 eşzamanlı dialog sonu, `P2-14`), Türkçe `'AZAMİ'`/`labels_tr.js` (`P1-27`), `e.code` Türkçe klavye + onaysız `Enter` yıkım kaldırma (`P1-23`), `IS_MOBILE` `pointer:coarse` (`P1-24`), `#fpEye` tam baş hizası (0px sapma) + `setPointerCapture` + X-clamp (`P0-23`, `P1-24`, `P2-15`). |
| **`F3-A4`** *(Birleşik 4 Mevsim, Tekil Rüzgar & 2B/3B FoW Katmanı)* | `fix/f3-seasons-wind-fow` | `client/js/fp/sky.js`, `client/js/fp/flora.js`, `client/js/fp/weather.js`, `client/js/fp/structures.js`, `client/js/fp/juice.js`, `client/js/fp/ground.js`, `client/js/fp/water.js`, `client/js/fp/audio.js`, `client/js/fp/hud.js`, `client/js/scene.js`, `client/js/sfx.js`, `client/js/fow_overlay.js` | Tekil `fp.env.wind` tüm 5 3B modüle bağlanır (0° rüzgar sapması, `P0-25`); `shared/season_curves.js` ile 2B↔3B buz/kar/yağmur/güneş sürekli senkronu (`P1-20`, `fpSleep` 3s basamak sonu); `ground.js` `ImageBitmap.close()` (`P0-20`); `audio.js`/`juice.js` tekil `structures_meta.material` (`P2-16`); `scene.js` yeni sıfır-tahsisli 8-oyunculu `fow_overlay.js` PostFX sis katmanı (`P0-03`, `P1-21`), `exitPointerLock` safe + taze `G` imleç raycast (`P2-15`). |

- **Faz 3 Birleştirme Sırası:** Önce **`F3-A1`** (`shared/` kontratları `main`'e iner; `F3-A2/A3/A4` `shared/` arayüz sözleşmesine göre çalışıp ardından birleşir) → `F3-A2` → `F3-A3` → `F3-A4` (0 dosya örtüşmesi).
- **Faz 3 Otomatik Kabul Kapısı (Üretim Hazırlık Onayı):**
  1. 4 mevsim canlı geçiş testi (İlkbahar → Yaz → Sonbahar → Kış → İlkbahar): 5 3B rüzgar modülü vektör farkı **`0°`**; 2B ve 3B göl donma farkı `< 1 sn`; yaz açlığında donma ikonu `%0`; siyah dikdörtgen karo `%0`.
  2. Responsive & Erişilebilirlik Puppeteer denetimi (`390×844`, `640×720`, `800×600`, `1280×720`, `1920×1080`): tüm `.fh-ab`, pill, pusula ve alt-barlarda **`scrollWidth <= clientWidth` (0 px taşma)**, `0` `[occluded]` düğme, tüm Türkçe `İıŞşĞğÜüÖöÇç` glifleri hedef webfont'ta, `0` HTTP 404 (favicon dahil), tüm interaktif öğelerde `:focus-visible` halkası.
  3. `#fpEye` konumu Komutan baş üstüne `<= 12 px` sapmayla oturur.
  4. Mimari bütünlük: `grep` ile 8 yetim ölü dosya `0` kayıt; `SOZLESME.md` otomatik doğrulama betiği `%100` yeşil.

---

### Faz 3 Sonrası Kalıcı Modülerleşme (Monolit Bölme Hedefi — 10 Ajan Sahiplik Mimarisi)

Faz 0–3 tamamlanıp tüm 75 bug kapatıldıktan sonra, 3 büyük monolitin (`server/blitz.js` 6.980L, `client/js/scene.js` 6.602L, `client/js/main.js` 2.785L) sürdürülebilirlik için aşağıdaki **10 kalıcı bağımsız alan (owner domain)** yapısına bölünmesi önerilir (Ajan 29 mimari haritası):

| # | Kalıcı Modül Alanı | Hedef Dizin / Dosyalar | Tekil Sorumluluk |
|---:|---|---|---|
| 1 | **Paylaşılan Sabitler (SSOT)** | `shared/{coords,structures_meta,economy_formulas,season_curves,formation,labels_tr}.js` | İstemci+Sunucu tek kaynaklı matematik ve metinler |
| 2 | **Ağ, Oturum & Lobi Otoritesi** | `server/index.js`, `server/lobby.js`, `server/db.js`, `server/auth_fence.js` | Socket güvenlik, token fencingleme, SQLite, lobi |
| 3 | **Ekonomi & Yapı Evrimi** | `server/blitz/economy.js`, `server/economy_config.js`, `server/rewards.js` | Gelir, depo, `st.spent` iade, sandık, sıralama |
| 4 | **Kuşatma, NavGrid & Birim AI** | `server/blitz/units.js`, `server/blitz/siege.js`, `server/navgrid.js`, `server/unit_mechanics.js` | A*, gedik, duvar LOS, formasyon, bot AI |
| 5 | **FP Kahraman & Kalabalık Motoru** | `server/heroes/{control,fp_combat,fp_crowd,fp_orders,abilities,commander}.js` | Sunucu FP hareket, anti-cheat, çoklu halka, yetenek |
| 6 | **Görüş Sisi & Delta Ağ Yayını** | `server/blitz/visibility.js`, `server/blitz/snapshot.js`, `client/js/fow_overlay.js` | Takım AoI/FoW filtreleme, quantized delta state |
| 7 | **2B Phaser Harita & Efekt** | `client/js/scene/{map,units,camera,input,fx}.js`, `client/js/mapTiles.js`, `client/js/daynight.js` | İzometrik harita, gölge, karo VRAM, gece/gündüz |
| 8 | **3B FP Çekirdek & Renderer** | `client/js/fp/{index,state,renderer,camera,motion,net,combat,dive,exit,jobs,pack}.js` | Durum makinesi, zero-alloc render, dalış, ağ |
| 9 | **3B FP Dünya, Atmosfer & Ses** | `client/js/fp/{ground,flora,structures,units,sky,water,weather,juice,audio,viewmodel}.js` | Mevsim, tekil rüzgar, GPU bütçesi, ses havuzu |
| 10 | **UI, HUD, Mobil & Blender Pipeline** | `client/js/ui/*`, `client/css/*`, `mobile/App.js`, `art/**` | Responsive HUD, tipografi, mobil köprü, `bpy` asset üretimi |

---
*Bu rapor 30 ajanlı tam denetim sonucunda üretilmiştir. Tüm dosya yolları, satır aralıkları, canlı metrikler ve kök nedenler doğrudan kaynak kod ve telemetri kayıtlarıyla doğrulanmıştır.*
