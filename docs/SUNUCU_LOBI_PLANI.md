# Kule İttifakı — Sunucu (Lobi) Sistemi ve Çok Platformlu Arayüz Mimarisi

> Durum: **ONAYLANDI (revize 3)**: Aşama 1'den sırayla uygulanıyor. Aşama 7 (Steam/mobil paket) en sona bırakıldı. Kod yazılmadı. Bu belgedeki kod blokları uygulanacak kodun taslağıdır;
> mevcut dosya/fonksiyon adlarıyla birebir eşlenmiştir (`server/blitz.js`, `server/index.js`, `client/js/main.js` …).

## 0. Revizyon özeti (6 madde + platform)

| # | Konu | Karar |
|---|------|-------|
| R1 | Hızlı Sefer | Uygun açık oda varsa katıl + otomatik `ready:true`. Yoksa **sistem odası** kur: bot açık, 30 sn sonra otomatik başlar. |
| R2 | Yer seçiminde erken bitiş | Herkes kıyısını **kilitlerse** sayaç 3 sn'ye iner. Herkes seçip kilitlemezse son 10 sn'ye iner. Kıyı ayırma sunucuda tek noktadan, çakışmasız. |
| R3 | Süre–ekonomi dengesi | Kısa (8 dk) modda üretim, inşa/yükseltme ve asker eğitim hızına **×1.35** "tempo" çarpanı. Uzun (18 dk) modda ×0.85. |
| R4 | AFK sahip | Sahip dışındaki herkes hazırken sahip 60 sn hareketsizse uyarı, 90 sn'de sahiplik en eski hazır oyuncuya geçer. |
| R5 | Liste yayını | `lobby:list` 1.5 sn throttle, değişmediyse hiç gönderilmez. `running`/`ended` odalar varsayılan listede gizli. |
| R6 | Salona dön | `ended → lobby` dönüşünde eski `BlitzContinent` `destroy()` + Map'lerden silinir. Sonuç ekranında kalanlar `ready:false` tutulur. |
| P | Platformlar | Tek web kod tabanı. Platform adaptörü: Web / Steam (Electron) / Mobil (Capacitor). Giriş soyutlaması: fare, dokunma, gamepad (Steam Deck). |

Revizyon notlarına küçük düzeltmeler:
- **R2 "atomik kilit":** Node.js tek iş parçacıklıdır; socket olayları sırayla işlenir. Aynı milisaniyede gelen iki `lobby:pickSlot` olayı da birbiri ardına çalışır. Bu yüzden ayrı bir kilit gerekmez. Kontrol ve atama aynı senkron fonksiyonda yapılır, arada `await` olmaz. Bu kural koda yorum olarak yazılacak.
- **R3:** Kış cezaları saniye başına oran olarak (`ICE_COLD_PCT_PER_SEC * dt`) uygulanıyor. Kış kısalınca toplam ceza da oranlı olarak azalır, ek çarpan gerekmez. Tempo çarpanı yalnız **oyuncu ilerlemesine** uygulanır: üretim, inşa ve eğitim. Savaş ve hareket hızı değişmez, yoksa oyun hissi bozulur.
- **Ek bulgu:** `BlitzManager` biten kıtaları hiç silmiyor (`continents` ve `byInvite` Map'leri sürekli büyüyor). R6 ile birlikte bu sızıntı da kapatılır.

---

## 1. Mimari genel görünüm

```
┌──────────────────────────── İSTEMCİ (tek kod tabanı) ────────────────────────────┐
│  platform/ (adaptör)        ui/ (parşömen bileşenleri)      game/ (Phaser sahnesi)│
│  web.js · steam.js ·        Screen yığını: Home → Browser   scene.js, mapTiles.js │
│  mobile.js                  → Create/Detail → Lobby →       daynight.js …         │
│  input/ (pointer·touch·     Deploy → (Game HUD) → Results                         │
│  gamepad·haptics)           lobbyUi.js · layout.js                                 │
│                    net/ socket.io istemcisi (main.js içindeki connectServer)       │
└──────────────────────────────────┬────────────────────────────────────────────────┘
                                   │ socket.io (lobby:* ve continent:* olayları)
┌──────────────────────────────────▼────────────────── SUNUCU ──────────────────────┐
│ index.js  ── yönlendirme, kimlik (auth)                                            │
│ lobby.js  ── LobbyManager → Lobby (durum makinesi, zamanlayıcılar, yetki)          │
│ blitz.js  ── BlitzContinent (maç simülasyonu; artık oda ayarlarını opts ile alır) │
│ db.js     ── profiller, kupa/lig (değişmez)                                        │
└────────────────────────────────────────────────────────────────────────────────────┘
```

**Sorumluluk ayrımı:**
- **Lobby:** Kim, hangi odada, hazır mı, ayarlar, geri sayımlar. Oyun kuralı bilmez.
- **BlitzContinent:** Yalnız maç simülasyonu. Kimin girebileceğine Lobby karar verir. Continent ancak `startFromLobby()` ile başlar.
- **İstemci:** Sunucu durumunu gösterir. Hiçbir zamanlayıcıyı kendisi başlatmaz; geri sayımlar sunucunun `endsAt` zaman damgasından türetilir.

---

## 2. Durum makinesi

```
           create/join                 all ready (+R4 AFK devri)
 (yok) ─────────────► LOBBY ──────────────────────────► COUNTDOWN (3 sn)
                       ▲  ▲  ready=false / üye ayrıldı ◄────┘   │
                       │  │                                     ▼
       "Salona Dön"    │  │                               DEPLOY (30/45/60 sn, R2 erken bitiş)
   (R6: eski continent │  │                                     │ süre doldu / herkes kilitledi
     destroy)          │  │                                     ▼
                     ENDED ◄────────────── maç bitti ◄──────── RUNNING
                       │
                       └─ herkes ayrıldı → 60 sn sonra oda silinir
```

| Durum | Giriş | Çıkış koşulu | Zamanlayıcı |
|---|---|---|---|
| `lobby` | oluşturma, salona dönüş | tüm üyeler hazır ve üye sayısı ≥ min | AFK sahip izleyicisi (R4); sistem odasında 30 sn otomatik başlama (R1) |
| `countdown` | herkes hazır | 3 sn doldu → `deploy`; biri hazırı geri aldı ya da ayrıldı → `lobby` | `endsAt = now+3000` |
| `deploy` | sayaç bitti | süre doldu ya da herkes kilitledi (R2) | `endsAt`, R2 ile kısalabilir |
| `running` | `startFromLobby()` | `BlitzContinent._finishMatch()` | maçın kendi zamanlayıcısı |
| `ended` | maç bitti | ilk "Salona Dön" isteği → `lobby` (R6) | 5 dk içinde kimse dönmezse oda silinir |

---

## 3. Sunucu kodu

### 3.1 `server/lobby.js` (yeni)

```js
// Kule İttifakı — Sunucu (Lobi) yönetimi: oda durum makinesi, hazır onayı, yer seçimi, AFK sahip devri
const crypto = require('crypto');

const LOBBY_CFG = {
  maxLobbies: 200,
  minPlayers: 2,                 // bot kapalıyken başlamak için gereken en az oyuncu
  countdownMs: 3000,
  memberGraceMs: 60_000,         // salonda kopan üye bu süre sonunda çıkarılır
  hostGraceMs: 30_000,           // kopan sahip bu süre sonunda devredilir
  hostAfkWarnMs: 60_000,         // R4
  hostAfkTransferMs: 90_000,     // R4
  emptyLobbyTtlMs: 60_000,
  endedTtlMs: 5 * 60_000,
  listThrottleMs: 1500,          // R5
  systemAutoStartMs: 30_000,     // R1
  deployEarlyLockMs: 3000,       // R2: herkes kilitlediyse
  deployEarlyPickMs: 10_000,     // R2: herkes seçti ama kilitlemediyse
  durations: {                   // R3: süre → maç/barış/mevsim ölçeği + tempo (ilerleme hızı) çarpanı
    short:    { matchDur: 480,  tempo: 1.35, label: 'Kısa · 8 dk' },
    standard: { matchDur: 720,  tempo: 1.00, label: 'Standart · 12 dk' },
    long:     { matchDur: 1080, tempo: 0.85, label: 'Uzun · 18 dk' },
  },
  deploySecs: [30, 45, 60],
};

const cleanName = (s, fallback) => {
  const t = String(s || '').replace(/[\u0000-\u001f<>"'`\\]/g, '').trim().slice(0, 24);
  return t || fallback;
};

class Lobby {
  constructor({ manager, host, settings, system = false }) {
    this.manager = manager;
    this.id = `l_${crypto.randomBytes(4).toString('hex')}`;
    this.inviteCode = manager.makeUniqueInviteCode();
    this.system = system;                     // R1: Hızlı Sefer odası
    this.state = 'lobby';
    this.endsAt = 0;                          // countdown / deploy bitişi (sunucu saati, ms)
    this.createdAt = Date.now();
    this.members = new Map();                 // token -> Member
    this.banned = new Set();                  // atılanlar (token)
    this.hostToken = system ? null : host.token;
    this.settings = this._sanitizeSettings(settings, host?.nickname);
    this.continent = null;                    // BlitzContinent (deploy/running/ended)
    this.slotPicks = new Array(8).fill(null); // deploy: slotIndex -> token
    this._timers = new Set();
    this._hostIdleSince = Date.now();
    this._afkWarned = false;
    if (system) this._arm(LOBBY_CFG.systemAutoStartMs, () => this._trySystemStart());
  }

  _sanitizeSettings(s = {}, hostNick = 'Lord') {
    const dur = LOBBY_CFG.durations[s.duration] ? s.duration : 'standard';
    const maxPlayers = Math.max(2, Math.min(8, Math.floor(Number(s.maxPlayers) || 8)));
    const deploySec = LOBBY_CFG.deploySecs.includes(Number(s.deploySec))
      ? Number(s.deploySec) : (maxPlayers > 4 ? 45 : 30);
    return {
      name: cleanName(s.name, `${hostNick}'un Sunucusu`),
      maxPlayers,
      duration: dur,
      deploySec,
      visibility: s.visibility === 'private' ? 'private' : 'public',
      botFill: this.system ? true : s.botFill !== false,
    };
  }

  // ---- zamanlayıcılar: hepsi tek yerde tutulur → destroy/state değişiminde sızıntı olmaz
  _arm(ms, fn) {
    const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
    this._timers.add(t);
    return t;
  }
  _clearTimers() { for (const t of this._timers) clearTimeout(t); this._timers.clear(); }

  // ---- üyelik
  join(profile, socket) {
    if (this.banned.has(profile.token)) return { error: 'Bu sunucudan atıldın.' };
    const existing = this.members.get(profile.token);
    if (existing) { existing.socketId = socket.id; existing.connected = true; return { ok: true, rejoined: true }; }
    if (this.state !== 'lobby') return { error: 'Sefer başladı; bu sunucuya artık katılınamaz.' };
    if (this.members.size >= this.settings.maxPlayers) return { error: 'Sunucu dolu.' };
    this.members.set(profile.token, {
      token: profile.token, nickname: profile.nickname, color: profile.color_hex,
      ready: false, locked: false, slotIndex: null,
      socketId: socket.id, connected: true, joinedAt: Date.now(), inResults: false,
    });
    if (!this.hostToken && !this.system) this.hostToken = profile.token;
    this.changed();
    return { ok: true };
  }

  leave(token, reason = 'left') {
    const m = this.members.get(token);
    if (!m) return;
    this.members.delete(token);
    if (this.state === 'deploy') {                               // seçtiği kıyıyı boşalt
      const i = this.slotPicks.indexOf(token);
      if (i >= 0) this.slotPicks[i] = null;
    }
    if (this.state === 'countdown') this._abortCountdown();
    if (token === this.hostToken) this._transferHost(reason);
    if (!this.members.size) this._arm(LOBBY_CFG.emptyLobbyTtlMs, () => { if (!this.members.size) this.manager.remove(this); });
    this.changed();
  }

  kick(byToken, targetToken) {
    if (this.system || byToken !== this.hostToken) return { error: 'Yalnız sunucu sahibi atabilir.' };
    if (this.state !== 'lobby') return { error: 'Sefer başladıktan sonra oyuncu atılamaz.' };
    if (targetToken === byToken || !this.members.has(targetToken)) return { error: 'Geçersiz oyuncu.' };
    this.banned.add(targetToken);
    const m = this.members.get(targetToken);
    this.leave(targetToken, 'kicked');
    this.manager.notifyKicked(m, this);
    return { ok: true };
  }

  _transferHost(reason) {
    if (this.system) return;
    const next = [...this.members.values()]
      .filter((m) => m.connected)
      .sort((a, b) => (b.ready - a.ready) || (a.joinedAt - b.joinedAt))[0]; // önce hazır olan, sonra en eski
    this.hostToken = next ? next.token : null;
    this._hostIdleSince = Date.now();
    this._afkWarned = false;
    if (next) this.manager.toast(this, `${next.nickname} artık sunucu sahibi (${reason === 'afk' ? 'eski sahip hareketsizdi' : 'eski sahip ayrıldı'}).`);
  }

  // ---- hazır / ayar
  setReady(token, ready) {
    const m = this.members.get(token);
    if (!m || (this.state !== 'lobby' && this.state !== 'countdown')) return { error: 'Şu an hazır verilemez.' };
    m.ready = !!ready;
    m.inResults = false;
    if (token === this.hostToken) this.touchHost();
    if (!m.ready && this.state === 'countdown') this._abortCountdown();
    this._evaluateStart();
    this.changed();
    return { ok: true };
  }

  updateSettings(token, patch) {
    if (this.system || token !== this.hostToken) return { error: 'Yalnız sunucu sahibi ayarları değiştirebilir.' };
    if (this.state !== 'lobby') return { error: 'Sefer başladıktan sonra ayar değişmez.' };
    const next = this._sanitizeSettings({ ...this.settings, ...patch }, this.members.get(token)?.nickname);
    if (next.maxPlayers < this.members.size) return { error: 'İçerideki oyuncu sayısından az olamaz.' };
    const changedRules = ['duration', 'deploySec', 'botFill', 'maxPlayers'].some((k) => next[k] !== this.settings[k]);
    this.settings = next;
    if (changedRules) for (const m of this.members.values()) m.ready = false;   // kural değişti → onaylar sıfır
    this.touchHost();
    this.changed();
    return { ok: true };
  }

  touchHost() { this._hostIdleSince = Date.now(); this._afkWarned = false; }

  // R4: LobbyManager her saniye çağırır
  tickAfk(now) {
    if (this.system || this.state !== 'lobby' || !this.hostToken) return;
    const others = [...this.members.values()].filter((m) => m.token !== this.hostToken);
    const host = this.members.get(this.hostToken);
    const othersReady = others.length > 0 && others.every((m) => m.ready);
    if (!othersReady || host?.ready) { this._hostIdleSince = Math.max(this._hostIdleSince, now - 1); return; }
    const idle = now - this._hostIdleSince;
    if (idle >= LOBBY_CFG.hostAfkTransferMs) this._transferHost('afk'), this.changed();
    else if (idle >= LOBBY_CFG.hostAfkWarnMs && !this._afkWarned) {
      this._afkWarned = true;
      this.manager.toast(this, 'Herkes hazır! Sunucu sahibi 30 sn içinde hazır vermezse sahiplik devredilecek.');
    }
  }

  // ---- başlatma
  _minPlayers() { return this.settings.botFill ? 1 : LOBBY_CFG.minPlayers; }

  _evaluateStart() {
    if (this.state !== 'lobby') return;
    const ms = [...this.members.values()];
    if (ms.length < this._minPlayers() || !ms.every((m) => m.ready && m.connected)) return;
    this.state = 'countdown';
    this.endsAt = Date.now() + LOBBY_CFG.countdownMs;
    this._arm(LOBBY_CFG.countdownMs, () => this._enterDeploy());
  }

  _abortCountdown() {
    if (this.state !== 'countdown') return;
    this._clearTimers();
    this.state = 'lobby';
    this.endsAt = 0;
  }

  _trySystemStart() {   // R1: sistem odası 30 sn sonra kim varsa (en az 1) botlarla başlar
    if (this.state !== 'lobby' || !this.members.size) return;
    for (const m of this.members.values()) m.ready = true;
    this._evaluateStart();
    this.changed();
  }

  _enterDeploy() {
    const dur = LOBBY_CFG.durations[this.settings.duration];
    this.continent = this.manager.blitz.createContinent({
      lobbyId: this.id,
      opts: { matchDur: dur.matchDur, tempo: dur.tempo, botFill: this.settings.botFill },
    });
    this.continent.status = 'deploy';             // zaman ilerlemez (blitz.js _tick)
    this.slotPicks.fill(null);
    for (const m of this.members.values()) { m.slotIndex = null; m.locked = false; }
    this.state = 'deploy';
    this.endsAt = Date.now() + this.settings.deploySec * 1000;
    this._deployTimer = this._arm(this.settings.deploySec * 1000, () => this._finishDeploy());
    this.manager.enterContinentRoom(this);        // üyelerin socket'leri continent odasına katılır + continent:init
    this.changed();
  }

  /** R2: kontrol ve atama aynı senkron fonksiyonda → çakışma imkânsız (Node tek iş parçacıklı) */
  pickSlot(token, slotIndex, lock = false) {
    if (this.state !== 'deploy') return { error: 'Yer seçimi aktif değil.' };
    const m = this.members.get(token);
    const i = Number(slotIndex);
    if (!m || !Number.isInteger(i) || i < 0 || i > 7) return { error: 'Geçersiz kıyı.' };
    if (m.locked) return { error: 'Kıyın kilitli.' };
    const holder = this.slotPicks[i];
    if (holder && holder !== token) return { error: 'Bu kıyı başka bir lord tarafından alındı.' };
    if (m.slotIndex !== null && m.slotIndex !== i) this.slotPicks[m.slotIndex] = null;
    this.slotPicks[i] = token;
    m.slotIndex = i;
    if (lock) m.locked = true;
    this._maybeShortenDeploy();
    this.changed();
    return { ok: true, slotIndex: i, locked: m.locked };
  }

  _maybeShortenDeploy() {
    const ms = [...this.members.values()];
    const allLocked = ms.every((m) => m.locked);
    const allPicked = ms.every((m) => m.slotIndex !== null);
    const target = allLocked ? LOBBY_CFG.deployEarlyLockMs : allPicked ? LOBBY_CFG.deployEarlyPickMs : null;
    if (target === null) return;
    const newEnd = Date.now() + target;
    if (newEnd >= this.endsAt) return;            // yalnız kısaltır, asla uzatmaz
    clearTimeout(this._deployTimer); this._timers.delete(this._deployTimer);
    this.endsAt = newEnd;
    this._deployTimer = this._arm(target, () => this._finishDeploy());
  }

  _finishDeploy() {
    if (this.state !== 'deploy') return;
    // Seçmeyenlere otomatik kıyı: mevcut _pickAutoSlot mantığı (rakiplere en uzak)
    const assignments = [];
    for (const m of this.members.values()) {
      if (m.slotIndex === null) {
        const auto = this.continent.pickFarthestFreeSlot(this.slotPicks);
        this.slotPicks[auto] = m.token;
        m.slotIndex = auto;
      }
      assignments.push({ token: m.token, slotIndex: m.slotIndex });
    }
    this.continent.startFromLobby(assignments, this.manager.profilesFor(this)); // status → running, elapsed=0
    this.state = 'running';
    this.endsAt = 0;
    this.changed();
  }

  // R6: maç bitti → oda 'ended'
  onMatchEnded() {
    this.state = 'ended';
    for (const m of this.members.values()) { m.ready = false; m.inResults = true; }
    this._arm(LOBBY_CFG.endedTtlMs, () => { if (this.state === 'ended') this.manager.remove(this); });
    this.changed();
  }

  // R6: ilk "Salona Dön" isteği odayı lobby'ye çeker; diğerleri sonuç ekranında 'inResults' kalır
  returnToLobby(token) {
    const m = this.members.get(token);
    if (!m) return { error: 'Bu sunucuda değilsin.' };
    if (this.state === 'ended') {
      this._clearTimers();
      this.manager.disposeContinent(this);        // destroy + Map'lerden silme
      this.state = 'lobby';
      this.slotPicks.fill(null);
      this.touchHost();
    }
    m.inResults = false;
    m.ready = false;
    this.changed();
    return { ok: true };
  }

  changed() { this.manager.onLobbyChanged(this); }

  // ---- serileştirme
  summary() {   // liste kartı (R5: küçük)
    return {
      id: this.id, name: this.settings.name, system: this.system,
      host: this.members.get(this.hostToken)?.nickname || (this.system ? 'Hızlı Sefer' : '—'),
      players: this.members.size, maxPlayers: this.settings.maxPlayers,
      duration: this.settings.duration, state: this.state,
      locked: this.settings.visibility === 'private', botFill: this.settings.botFill,
    };
  }
  snapshot(viewerToken) {   // oda içi tam durum
    return {
      ...this.summary(),
      inviteCode: this.inviteCode,
      settings: this.settings,
      endsAt: this.endsAt,
      serverNow: Date.now(),            // istemci saat farkı hesabı
      youAreHost: viewerToken === this.hostToken,
      hostToken: this.hostToken ? this.hostToken.slice(0, 6) : null,
      members: [...this.members.values()].map((m) => ({
        id: m.token.slice(0, 10), nickname: m.nickname, color: m.color,
        ready: m.ready, locked: m.locked, slotIndex: m.slotIndex,
        connected: m.connected, inResults: m.inResults, isHost: m.token === this.hostToken,
        isYou: m.token === viewerToken,
      })),
      slotPicks: this.slotPicks.map((t) => (t ? t.slice(0, 10) : null)),
    };
  }

  destroy() {
    this._clearTimers();
    this.manager.disposeContinent(this);
  }
}

class LobbyManager {
  constructor(io, blitz, dbStore) {
    this.io = io;
    this.blitz = blitz;                 // BlitzManager
    this.dbStore = dbStore;
    this.lobbies = new Map();
    this.byInvite = new Map();
    this.byToken = new Map();           // token -> lobbyId (oyuncu aynı anda tek odada)
    this._listDirty = false;
    this._lastListSig = '';
    setInterval(() => this._flushList(), LOBBY_CFG.listThrottleMs);   // R5
    setInterval(() => { const n = Date.now(); for (const l of this.lobbies.values()) l.tickAfk(n); }, 1000);
  }

  makeUniqueInviteCode() { /* blitz.js makeInviteCode ile aynı; byInvite çakışma kontrolü */ }

  create(profile, socket, settings) {
    if (this.lobbies.size >= LOBBY_CFG.maxLobbies) return { error: 'Şu an çok fazla sunucu var, biraz sonra dene.' };
    this.leaveCurrent(profile.token);                       // kişi başı tek oda
    const l = new Lobby({ manager: this, host: profile, settings });
    this._register(l);
    return this.join(profile, socket, { lobbyId: l.id });
  }

  join(profile, socket, { lobbyId = null, inviteCode = null }) {
    const id = lobbyId || this.byInvite.get(String(inviteCode || '').trim().toUpperCase());
    const l = id && this.lobbies.get(id);
    if (!l) return { error: 'Sunucu bulunamadı.' };
    if (this.byToken.get(profile.token) !== l.id) this.leaveCurrent(profile.token);
    const r = l.join(profile, socket);
    if (r.error) return r;
    this.byToken.set(profile.token, l.id);
    socket.join(`lobby:${l.id}`);
    socket.data.lobbyId = l.id;
    return { ok: true, lobby: l.snapshot(profile.token) };
  }

  /** R1 Hızlı Sefer */
  quickPlay(profile, socket) {
    const open = [...this.lobbies.values()]
      .filter((l) => l.state === 'lobby' && l.settings.visibility === 'public' && !l.banned.has(profile.token)
        && l.members.size < l.settings.maxPlayers)
      .sort((a, b) => (b.system - a.system) || (b.members.size - a.members.size));  // önce sistem odaları, sonra en kalabalık
    let l = open[0];
    if (!l) { l = new Lobby({ manager: this, host: null, settings: { name: 'Hızlı Sefer', maxPlayers: 8 }, system: true }); this._register(l); }
    const r = this.join(profile, socket, { lobbyId: l.id });
    if (r.ok) l.setReady(profile.token, true);              // otomatik hazır
    return r;
  }

  leaveCurrent(token) {
    const id = this.byToken.get(token);
    const l = id && this.lobbies.get(id);
    this.byToken.delete(token);
    if (!l) return;
    if (l.state === 'running') l.continent?.handleLeave(l.continent.tokenToPlayerId.get(token)); // bot devralır
    l.leave(token);
  }

  onLobbyChanged(l) {
    this._listDirty = true;                                  // R5: liste toplu gönderilir
    for (const m of l.members.values()) {                    // oda içi anlık (oda içi trafik küçük)
      if (m.socketId) this.io.to(m.socketId).emit('lobby:state', l.snapshot(m.token));
    }
  }

  _flushList() {   // R5: 1.5 sn'de bir, yalnız değiştiyse
    if (!this._listDirty) return;
    this._listDirty = false;
    const list = [...this.lobbies.values()]
      .filter((l) => l.settings.visibility === 'public' && (l.state === 'lobby' || l.state === 'countdown'))
      .map((l) => l.summary());
    const sig = JSON.stringify(list);
    if (sig === this._lastListSig) return;
    this._lastListSig = sig;
    this.io.to('lobby:browser').emit('lobby:list', list);
  }

  disposeContinent(l) {   // R6
    const c = l.continent;
    if (!c) return;
    c.destroy();                                   // clearInterval(_timer)
    this.blitz.continents.delete(c.id);
    this.blitz.byInvite.delete(c.inviteCode);
    l.continent = null;
  }

  remove(l) {
    l.destroy();
    this.lobbies.delete(l.id);
    this.byInvite.delete(l.inviteCode);
    for (const t of l.members.keys()) if (this.byToken.get(t) === l.id) this.byToken.delete(t);
    this._listDirty = true;
  }

  _register(l) { this.lobbies.set(l.id, l); this.byInvite.set(l.inviteCode, l.id); this._listDirty = true; }
  toast(l, text) { this.io.to(`lobby:${l.id}`).emit('lobby:toast', { text }); }
  notifyKicked(m, l) { if (m?.socketId) this.io.to(m.socketId).emit('lobby:kicked', { lobbyName: l.settings.name }); }
  enterContinentRoom(l) { /* üye socket'lerini continent.roomName'e kat, continent:init gönder */ }
  profilesFor(l) { return [...l.members.values()].map((m) => this.dbStore.getProfile(m.token)); }
}

module.exports = { LobbyManager, Lobby, LOBBY_CFG };
```

### 3.2 `server/index.js` değişiklikleri

```js
const { LobbyManager } = require('./lobby');
const manager = new BlitzManager(io, dbStore);
const lobbies = new LobbyManager(io, manager, dbStore);
manager.onMatchEnded = (continent) => {            // _finishMatch içinden çağrılır
  const l = continent.lobbyId && lobbies.lobbies.get(continent.lobbyId);
  l?.onMatchEnded();
};

io.on('connection', (socket) => {
  socket.on('auth', (payload, ack) => {
    const profile = dbStore.getOrCreateProfile(payload?.token, payload?.nickname);
    socket.data.token = profile.token;
    socket.data.profile = profile;
    // 1) Devam eden maç → doğrudan geri bağla (mevcut davranış)
    const active = manager.findActiveMatchForToken(profile.token);
    if (active) { /* mevcut continent:reconnect akışı aynen */ }
    // 2) Salondaydı → odaya geri al
    const lid = lobbies.byToken.get(profile.token);
    if (lid) { const r = lobbies.join(profile, socket, { lobbyId: lid }); return ack?.({ ok: true, profile, lobby: r.lobby }); }
    // 3) Yeni: otomatik kıtaya KOYMA → ana ekran (davet linki varsa istemci lobby:join çağırır)
    ack?.({ ok: true, profile });
  });

  const P = () => socket.data.profile;
  const guard = (fn) => (payload, ack) => {
    if (!P()) return ack?.({ error: 'Önce giriş yap.' });
    try { ack?.(fn(payload || {}) || { ok: true }); } catch (e) { console.error(e); ack?.({ error: 'Sunucu hatası.' }); }
  };

  socket.on('lobby:subscribeList', guard(() => { socket.join('lobby:browser'); return { ok: true, list: lobbies.publicList() }; }));
  socket.on('lobby:unsubscribeList', guard(() => { socket.leave('lobby:browser'); }));
  socket.on('lobby:create', guard((p) => lobbies.create(P(), socket, p)));
  socket.on('lobby:join', guard((p) => lobbies.join(P(), socket, p)));
  socket.on('lobby:quickPlay', guard(() => lobbies.quickPlay(P(), socket)));
  socket.on('lobby:leave', guard(() => { lobbies.leaveCurrent(P().token); socket.leave(`lobby:${socket.data.lobbyId}`); }));
  socket.on('lobby:ready', guard((p) => lobbies.current(P().token)?.setReady(P().token, p.ready)));
  socket.on('lobby:kick', guard((p) => lobbies.current(P().token)?.kick(P().token, lobbies.resolveMember(P().token, p.memberId))));
  socket.on('lobby:updateSettings', guard((p) => lobbies.current(P().token)?.updateSettings(P().token, p)));
  socket.on('lobby:pickSlot', guard((p) => lobbies.current(P().token)?.pickSlot(P().token, p.slotIndex, !!p.lock)));
  socket.on('lobby:returnToLobby', guard(() => lobbies.current(P().token)?.returnToLobby(P().token)));
  socket.on('lobby:activity', () => { const l = lobbies.current(P()?.token); if (l?.hostToken === P()?.token) l.touchHost(); }); // R4 (istemci girişte 10 sn'de bir)

  // continent:newContinent ve continent:claimSlot → kaldırılır (yerini lobby:* alır)
  socket.on('disconnect', () => { /* mevcut continent.handleDisconnect + lobby üyesini connected=false */ });
});
```

### 3.3 `server/blitz.js` değişiklikleri

**a) Oda başına ayarlar (sabitler yerine `this.cfg`).** Şu an 16 yerde `BLITZ_CONFIG.matchDur`, `peaceDur` ya da `SEASON_DURS` okunuyor; hepsi `this.cfg` üzerinden okunacak:

```js
constructor({ id, seed, inviteCode, league = 1, timeScale, io, dbStore, onArchive, lobbyId = null, opts = {} }) {
  // ...
  const matchDur = opts.matchDur || BLITZ_CONFIG.matchDur;
  const k = matchDur / BLITZ_CONFIG.matchDur;                       // 8 dk → 0.667
  this.cfg = {
    matchDur,
    peaceDur: Math.round(BLITZ_CONFIG.peaceDur * k),
    seasonDurs: SEASON_DURS.map((d) => d * k),                       // toplamı = matchDur
    botFillDelay: BLITZ_CONFIG.botFillDelay,
    tempo: opts.tempo || 1,                                          // R3
    botFill: opts.botFill !== false,
  };
  this.lobbyId = lobbyId;
}
```

**b) R3 tempo çarpanı, yalnız üç noktada:**

```js
// üretim (_tick, ~satır 2720)
const tg = this.cfg.tempo;
p.gold = Math.min(cap, Math.max(0, p.gold + rates.gold * tg * dt));
p.food = Math.min(cap, Math.max(0, p.food + rates.food * tg * dt));
p.wood = Math.min(cap, Math.max(0, p.wood + rates.wood * tg * dt));

// inşa / yükseltme süresi (_beginUpgrade)
const effDur = dur / this.cfg.tempo;
st.upg = { toLv, toCode, dur: effDur, until: this.elapsed + effDur, cost: cost || { gold: 0, wood: 0, food: 0 } };

// asker eğitimi (~satır 2738)
st._trainAcc = (st._trainAcc || 0) + (dt * trainSpeedMult * this.cfg.tempo) / soldierSec;
```

Not: Yemek tüketimi (upkeep) tempo ile **çarpılmaz**. Kısa modda ordu daha hızlı büyür ama kendini besleyebilmesi için gelir de aynı oranda arttığından denge korunur.

**c) Yeni durum ve başlatma:**

```js
_tick() {
  if (this.status === 'ended' || this.status === 'deploy') return;   // deploy'da zaman durur
  // ... mevcut kod; botFill: if (this.cfg.botFill && !this.botsSpawned && ...) this._fillRemainingWithBots();
}

/** Lobby yer seçimi bitince TÜM krallıkları aynı anda kurar; saat sıfırdan başlar */
startFromLobby(assignments, profiles) {
  for (const { token, slotIndex } of assignments) {
    const prof = profiles.find((p) => p.token === token);
    this._createPlayerEntity({ id: `p_${token.slice(0, 10)}`, token, nickname: prof.nickname,
      color: prof.color_hex, isBot: false, slotIndex });
  }
  this.status = 'running';
  this.elapsed = 0;
  if (this.cfg.botFill) this._fillRemainingWithBots();   // gecikmesiz: herkes eşit başlar
  this.hasBurst = true;
}

/** _pickAutoSlot'un saf hali (yan etkisiz): lobi rezervasyonlarına göre rakiplere en uzak boş kıyı */
pickFarthestFreeSlot(picks) { /* _pickAutoSlot'taki mesafe maksimizasyonu, this.slots yerine picks */ }

/** Maçtan bilinçli ayrılma: krallık bot olarak (graceAi) devam eder */
handleLeave(playerId) { const p = this.players.get(playerId); if (p) { p.connected = false; p.graceAiActive = true; p.leftByChoice = true; } }

_finishMatch() { /* ...mevcut... */ this.manager?.onMatchEnded?.(this); }
```

**d) Yer seçimi sırasında istemciye görünenler:** `getInitPayload` çıktısına `deploy: { endsAt, slotPicks }` eklenir. Kıyı işaretleri (`scene.js`, landing modu) diğer oyuncuların seçimini kendi renkleriyle gösterir.

---

## 4. Socket API (son hali)

| Olay (istemci → sunucu) | Gövde | Yanıt |
|---|---|---|
| `lobby:subscribeList` | — | `{ list }`, sonra her 1.5 sn'de değişiklik varsa `lobby:list` |
| `lobby:create` | `{ name, maxPlayers, duration:'short'\|'standard'\|'long', deploySec, visibility, botFill }` | `{ lobby }` |
| `lobby:join` | `{ lobbyId }` veya `{ inviteCode }` | `{ lobby }` / `{ error }` |
| `lobby:quickPlay` | — | `{ lobby }` (R1) |
| `lobby:ready` | `{ ready }` | `{ ok }` |
| `lobby:kick` | `{ memberId }` | `{ ok }` / `{ error }` |
| `lobby:updateSettings` | ayar alanları | `{ ok }` |
| `lobby:pickSlot` | `{ slotIndex, lock }` | `{ ok, slotIndex, locked }` / `{ error }` (R2) |
| `lobby:leave` · `lobby:returnToLobby` · `lobby:activity` | — | — |
| `lobby:say` | `{ text }` (en çok 160 harf) | `{ ok }` ya da `{ error }`; odaya `lobby:chat` `{ lobbyId, n, id, nick, color, text, at }` yayılır |
| `lobby:chatLog` | — | `{ ok, lobbyId, you, log }` (son 50 mesaj) |

| Olay (sunucu → istemci) | Anlamı |
|---|---|
| `lobby:list` | Herkese açık bekleyen odalar (R5) |
| `lobby:state` | Oda içi tam görüntü. `endsAt` ve `serverNow` ile geri sayım eşitlenir |
| `lobby:toast` | Sahiplik devri, AFK uyarısı gibi bilgi mesajları |
| `lobby:kicked` | Atıldın, sunucu listesine dönülür |
| `continent:init` / `continent:reconnect` / `continent:state` | Mevcut olaylar (deploy aşamasında da gelir) |

**Saat eşitleme:** İstemci `offset = serverNow - Date.now()` hesaplar. Kalan süre `endsAt - (Date.now() + offset)` olur.

---

## 5. Çok platformlu arayüz mimarisi (Steam · Mobil · Web)

### 5.1 Hedef
- **Tek kod tabanı:** Bugünkü `client/` klasörü (Phaser 3 + DOM HUD). Üç platformda aynı oyun ve aynı lobi çalışır.
- **Platforma özel olanlar:** Yalnız **adaptör** katmanı (kimlik, mağaza, bildirim, titreşim, tam ekran, davet linki) ve **giriş/düzen** profili (fare, dokunma, gamepad) platforma göre değişir.

```
client/
  js/
    platform/
      index.js        // platform tespiti + adaptörün yüklenmesi
      web.js          // tarayıcı: localStorage token, navigator.share, ?invite=
      steam.js        // Electron + steamworks.js: Steam kimliği, Rich Presence, "Arkadaşına katıl"
      mobile.js       // Capacitor: Haptics, StatusBar, App (deep link), Share, güvenli alan
    input/
      intents.js      // ortak niyetler: confirm, back, nextTab, ready, select, pan, zoom
      pointer.js      // fare + klavye (Esc=back, Enter=confirm, F=ready)
      touch.js        // dokunma (mevcut sürükle/yakınlaştır kodu buraya taşınır)
      gamepad.js      // Gamepad API: A=confirm, B=back, LB/RB=sekme, sol çubuk=odak, sağ çubuk=kamera
      focus.js        // gamepad için arayüz odak gezinmesi (data-focus-group)
    ui/
      theme.css       // parşömen teması, renk/yazı/ölçek tokenları
      layout.js       // düzen seçimi: desktop | handheld | phone → <html data-layout=…>
      components.js   // ParchmentPanel, WaxSealButton, InkButton, PlayerRow, MapPreview, Countdown, Sheet
      screens/        // home, browser, create, lobby, deploy, results (her biri mount/unmount)
      router.js       // ekran yığını + geri davranışı (Esc / B / Android geri / tarayıcı geri)
    lobbyUi.js        // ekranları net olaylarına bağlayan denetleyici
shells/
  steam/  (Electron ana süreci, steam_appid.txt, paketleme betikleri)
  mobile/ (Capacitor projesi: android/ ios/, capacitor.config.json)
```

### 5.2 Platform adaptörü (sözleşme)

```js
// client/js/platform/index.js
export const Platform = {
  kind: 'web',                 // 'web' | 'steam' | 'mobile'
  async init() {},
  async identity() { return { token, nickname } },          // web: localStorage · steam: SteamID'e bağlı token · mobil: Preferences
  inviteLink(code) {},          // web: https://…/?invite=CODE · steam: Rich Presence "connect" · mobil: kule://invite/CODE
  onInvite(cb) {},              // gelen davetle açılış → lobby:join({ inviteCode })
  share({ title, text, url }) {},
  haptic(kind) {},              // mevcut haptic() bunun üstüne taşınır
  setPresence(state) {},        // Steam: "Salonda (3/8)" · "Savaşta — Kış"
  fullscreen(on) {},
  safeArea() { return { top, right, bottom, left } },
  quit() {},                    // Steam/mobil: uygulamadan çık · web: gizli
};

export async function loadPlatform() {
  const kind = window.__STEAM__ ? 'steam' : window.Capacitor?.isNativePlatform?.() ? 'mobile' : 'web';
  const mod = await import(`./${kind}.js`);
  Object.assign(Platform, mod.default, { kind });
  await Platform.init();
  return Platform;
}
```

- **Steam (`shells/steam`):**
  - Electron penceresi aynı `client/index.html` dosyasını yükler. `preload.js`, `steamworks.js` ile sınırlı bir köprü (`window.__STEAM__`) açar.
  - **Kimlik:** İlk sürümde SteamID'e bağlı yerel bir token kullanılır. Sonraki aşamada sunucu, `AuthTicket` ile oyuncunun kimliğini doğrular.
  - **Davet:** Rich Presence `connect=+invite CODE`. Steam'de "Oyuna katıl" diyen arkadaş doğrudan `lobby:join` ile odaya girer.
  - **Steam Deck:** 1280×800 çözünürlük, gamepad zorunlu ve klavye yok. Ad girişi için Steam'in ekran klavyesi açılır.
- **Mobil (`shells/mobile`):**
  - Capacitor, `client/` klasörünü uygulama içine paketler. Sunucu adresi ayardan gelir; uygulama, oyun için kendi web sunucusunu çalıştırmaz.
  - **Eklentiler:** Haptics, StatusBar (gizli), ScreenOrientation (yatay kilit, isteğe bağlı), App (`appUrlOpen` ile davet linki), Share.
  - **Güvenli alan:** Çentikli ekranlarda arayüz `env(safe-area-inset-*)` boşluklarına göre yerleşir.
- **Web:** Bugünkü davranış. Davet `?invite=CODE` adresiyle; `navigator.share` destekleniyorsa paylaşım menüsüyle.

### 5.3 Düzen profilleri

```js
// client/js/ui/layout.js — ekran boyutu + giriş türü (yalnız tarayıcı türüne bakılmaz)
export function pickLayout() {
  const w = innerWidth, h = innerHeight;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const pad = navigator.getGamepads?.().some(Boolean);
  if (Platform.kind === 'steam' && (pad || (w <= 1280 && h <= 800))) return 'handheld'; // Steam Deck
  if (coarse && Math.min(w, h) < 600) return 'phone';
  return coarse ? 'handheld' : 'desktop';
}
// <html data-layout="desktop|handheld|phone" data-input="pointer|touch|gamepad">
```

| Profil | Sunucu listesi | Bekleme salonu | Butonlar / giriş |
|---|---|---|---|
| `desktop` (web, Steam masaüstü) | Steam tarzı iki sütun: solda liste, sağda ayrıntı ve harita | Solda harita, sağda oyuncu parşömeni | Fare üstüne gelince ipucu; Esc / Enter / F kısayolları |
| `handheld` (Steam Deck, tablet) | İki sütun, büyük yazı (taban ölçek ×1.2) | Aynı, odak halkası görünür | Gamepad odak gezinmesi; ekranda A/B ipuçları |
| `phone` | Tam ekran liste; ayrıntı alttan açılan panelde | Harita üstte (16:9), oyuncular altta kaydırılabilir | En az 48 px dokunma alanı, haptik, Android geri tuşu |

Giriş ipuçları `data-input` değişince otomatik değişir. Örneğin "Hazır" butonu farede `F`, gamepad'de `Ⓐ` gösterir. Son kullanılan giriş aygıtı her zaman kazanır.

### 5.4 Ortak niyet katmanı (gamepad + klavye + dokunma)

```js
// client/js/input/intents.js — ekranlar yalnız niyet dinler, hangi aygıttan geldiğini bilmez
const bus = new EventTarget();
export const Intents = {
  emit(name, detail) { bus.dispatchEvent(new CustomEvent(name, { detail })); },
  on(name, fn) { bus.addEventListener(name, fn); return () => bus.removeEventListener(name, fn); },
};
// pointer.js: keydown Escape → Intents.emit('back'); Enter → 'confirm'; KeyF → 'ready'
// gamepad.js (rAF ile yoklama): A(0) → 'confirm' · B(1) → 'back' · X(2) → 'ready' · LB/RB(4/5) → 'tabPrev/tabNext'
//                               sol çubuk/d-pad → focus.move(dir) · sağ çubuk → kamera (oyunda)
// touch.js: Android geri (Capacitor App.backButton) → 'back'
```

`focus.js` yalnız gamepad etkinken devreye girer. `[data-focus]` öğeleri arasında yön tuşlarıyla en yakın öğeye geçer ve seçili öğeye mühür kenarlı bir odak halkası çizer.

### 5.5 Parşömen teması (ortak bileşenler)

**Görsel varlıklar:** Blender'da (Cycles, RTX 5070 Ti) render edilip `client/assets/ui/parchment/` klasörüne konacak:
- `parchment_9s.webp`: 512 px, 9-slice, kenarları yanık ve lekeli; ortası düz desen olduğu için büyük panellerde bozulmadan esner.
- `scroll_rod_top.webp` / `scroll_rod_bottom.webp`: parşömen rulo uçları.
- `wax_seal_red.webp`, `wax_seal_green.webp` (✓), `wax_seal_gold.webp` (sahip tacı).
- `ink_divider.webp`, `ribbon_tab.webp`: mürekkep çizgisi ve sekme kurdelesi.

```css
/* client/js/ui/theme.css */
:root {
  --ink: #2b1d10; --ink-soft: #5a4128; --ink-faded: #7d6447;
  --seal-red: #8e1f17; --seal-green: #2f6b2a; --gold: #c99a3d;
  --font-title: 'Alegreya SC', serif; --font-body: 'Alegreya', serif;
  --ui-scale: 1;               /* handheld: 1.2 · phone: 1.0 + clamp() */
  --tap: 44px;                 /* phone: 48px */
}
[data-layout="handheld"] { --ui-scale: 1.2; }
[data-layout="phone"]    { --tap: 48px; }

.parchment {
  border: 28px solid transparent;
  border-image: url(../../assets/ui/parchment/parchment_9s.webp) 64 fill round;
  color: var(--ink); font-family: var(--font-body);
  filter: drop-shadow(0 10px 22px rgba(0,0,0,.45));
  font-size: calc(16px * var(--ui-scale));
}
.parchment h2 { font-family: var(--font-title); letter-spacing: .04em; color: var(--ink);
  text-shadow: 0 1px 0 rgba(255,240,210,.55); }           /* kabartma mürekkep */
.ink-btn { min-height: var(--tap); padding: 0 18px; border-radius: 6px;
  background: linear-gradient(#f2e2bf, #d9c293); color: var(--ink); border: 1.5px solid var(--ink-soft); }
.ink-btn:focus-visible, [data-input="gamepad"] .is-focused { outline: 3px solid var(--gold); outline-offset: 3px; }
.wax-seal { width: calc(36px * var(--ui-scale)); aspect-ratio: 1; background: center/contain no-repeat; }
.wax-seal.ready { background-image: url(../../assets/ui/parchment/wax_seal_green.webp); }
.wax-seal.wait  { background-image: url(../../assets/ui/parchment/wax_seal_red.webp); filter: grayscale(.6) opacity(.7); }
.sheet { position: fixed; inset: auto 0 0 0; max-height: 86dvh; transform: translateY(100%);
  transition: transform .28s cubic-bezier(.2,.8,.2,1); padding-bottom: env(safe-area-inset-bottom); }
.sheet.open { transform: none; }
@media (prefers-reduced-motion: reduce) { .sheet { transition: none; } }
```

**Bileşenler** (`components.js`, DOM tabanlı, framework yok):
- `ParchmentPanel({ title, ribbon })`: başlıklı parşömen panel.
- `InkButton({ label, hint: { pointer:'F', gamepad:'Ⓐ' } })`: giriş türüne göre ipucu gösteren buton.
- `WaxSeal({ state })`: hazır / bekliyor / sahip mührü.
- `PlayerRow({ m, canKick })`: oyuncu satırı.
- `MapPreview({ season, slots, picks })`: Overview görseli + 8 kıyı işareti. Seçilmiş kıyılar oyuncunun renginde gösterilir.
- `Countdown({ endsAt, offset, urgentAt: 5 })`: son 5 sn kırmızı ve sesli (`sfx.js`).
- `Sheet`: mobilde alttan açılan panel.
- `Toast`: kısa bilgi mesajı.

Hepsi `mount(parent)` / `update(props)` / `destroy()` sözleşmesine uyar. Ekranlar router üzerinden açılıp kapanır; Phaser sahnesi bu sırada arkada çalışmaya devam eder.

### 5.6 Ekran yığını

```js
// client/js/ui/router.js
const stack = [];
export const Router = {
  push(screen, props) { stack.at(-1)?.hide(); const s = screen.create(props); stack.push(s); s.show(); },
  pop() { if (stack.length <= 1) return false; stack.pop().destroy(); stack.at(-1).show(); return true; },
  replace(screen, props) { stack.pop()?.destroy(); this.push(screen, props); },
  reset(screen, props) { this.clear(); this.push(screen, props); },
  clear() { while (stack.length) stack.pop().destroy(); },   // maç başlarken: yığın tamamen boş
  top() { return stack.at(-1) || null; },
  get size() { return stack.length; },
};
Intents.on('back', () => {
  // Maç içinde (yığın boş, mode 'playing'): ASLA uygulamayı kapatma → oyun içi duraklat/ayrıl menüsü
  if (store.mode === 'playing' || store.mode === 'ended') return GameMenu.toggle();
  const top = stack.at(-1);
  if (top?.confirmBack) return top.confirmBack();      // Salon: "Sunucudan ayrılmak istiyor musun?"
  if (stack.length > 1) return Router.pop();
  if (stack.length === 1 && Platform.kind !== 'web') return ConfirmQuit.open(); // yalnız ana ekranda, onaylı
});
```

| Sunucu olayı | Ekran geçişi |
|---|---|
| `lobby:join` / `lobby:create` / `lobby:quickPlay` başarılı | `Router.push(LobbyScreen)` |
| `lobby:state` ile durum `deploy` | **Yalnız `prev !== 'deploy' && next === 'deploy'` geçişinde bir kez** `Router.replace(DeployScreen)`. Sonraki `lobby:state` paketleri ekranı yeniden kurmaz, yalnız `screen.update(snapshot)` çağrılır |
| durum `running` | `Router.clear()` (yığın boş), oyun arayüzü (`#gameHud`) açılır; geri tuşu artık oyun içi menüyü açar |
| `continent:ended` | `Router.reset(ResultsScreen)`: "Salona Dön" → `lobby:returnToLobby` → `LobbyScreen` |
| `lobby:kicked` | `Router.reset(BrowserScreen)` + "Sunucudan atıldın" bildirimi |

### 5.7 Paketleme ve dağıtım

| Hedef | Araç | Not |
|---|---|---|
| Web | Mevcut Express statik sunucusu | Değişiklik yok |
| Steam (Windows/Linux/Deck) | Electron + `steamworks.js` + electron-builder | Steam Input: "Gamepad with Mouse Trackpad" şablonu; Deck doğrulaması için 1280×800 ve ekran klavyesi şart |
| Android / iOS | Capacitor | Sunucu adresi ayardan; uygulama mağazası için gizlilik metni ve kimlik açıklaması |

Sunucu tarafı platformdan bağımsızdır. Bütün istemciler aynı socket API'sini kullanır, çapraz oyun kendiliğinden çalışır.

---

### 5.8 Ekran geçiş denetleyicisi (tekrar giriş koruması)

```js
// client/js/lobbyUi.js — durum DEĞİŞİMİNDE ekran değişir; aynı durumda gelen paket yalnız günceller
let prevState = null;
function onLobbyState(snap) {
  store.lobby = snap;
  const next = snap.state;
  if (next !== prevState) {
    if (next === 'lobby' && prevState !== 'countdown') Router.reset(LobbyScreen, snap);
    else if (next === 'deploy') Router.replace(DeployScreen, snap);
    else if (next === 'running') Router.clear();
    else if (next === 'ended') { /* continent:ended zaten ResultsScreen açar */ }
  }
  Router.top()?.update?.(snap);   // lobby↔countdown aynı ekranda kalır (sayaç bandı açılır/kapanır)
  prevState = next;
}
```

## 6. Uç durumlar (test listesi)

| Senaryo | Beklenen |
|---|---|
| İki oyuncu aynı kıyıya aynı anda tıklar | İlk işlenen alır, ikinciye "Bu kıyı başka bir lord tarafından alındı." |
| Herkes kıyısını 5. sn'de kilitler | Sayaç 3 sn'ye iner, savaş başlar (R2) |
| Sahip hazır vermeden ekrandan kalkar | 60 sn'de uyarı, 90 sn'de sahiplik en eski hazır oyuncuya geçer (R4) |
| Sahip ayarı değiştirir | Herkesin hazır onayı sıfırlanır, bildirim gösterilir |
| Geri sayım sırasında biri hazırı geri alır ya da ayrılır | Sayaç iptal olur, oda `lobby` durumuna döner |
| Yer seçiminde bir oyuncu kopar | Kıyı ayırması korunur. Süre biterken bağlı değilse krallığı bot yönetir (graceAi) |
| Açık oda yokken Hızlı Sefer | Sistem odası kurulur, oyuncu otomatik hazır, 30 sn sonra botlarla başlar (R1) |
| Maç biter, A sonuçlara bakar, B salona döner | Oda `lobby` durumuna geçer, eski kıta yok edilir. A "Sonuçlarda" ve hazır değil görünür (R6) |
| Atılan oyuncu davet koduyla tekrar dener | "Bu sunucudan atıldın." |
| 200 oda sınırı doldu | Sunucu kurmaya "biraz sonra dene" cevabı; Hızlı Sefer yalnız mevcut odalara katılır |
| Liste izleyicileri | Her olayda değil, 1.5 sn'de en fazla bir mesaj; başlamış maçlar listede görünmez (R5) |
| Maç sırasında sayfa yenilenir | `auth` → `findActiveMatchForToken` → mevcut yeniden bağlanma akışı |

Otomatik test: `server/test/lobby.test.js` (yeni). İki sahte socket istemcisi (`socket.io-client`) bütün akışı dener: kur → katıl → hazır → kıyı seç ve kilitle → başla → bitir → salona dön. Yukarıdaki uç durumlar ayrı test olarak eklenir. Zamanlayıcılar Node'un sahte saatiyle (`node:test` mock timers) hızlandırılır.

---

## 7. Uygulama sırası ve tahmini iş

| Aşama | İçerik | Bağımlılık |
|---|---|---|
| 1 | `blitz.js`: `this.cfg`, tempo, `deploy` durumu, `startFromLobby`, `pickFarthestFreeSlot`, `handleLeave`, sızıntı temizliği | — |
| 2 | `lobby.js` + `index.js` API + otomatik testler | 1 |
| 3 | `platform/`, `input/`, `ui/router.js`, `layout.js` (önce web adaptörü) | — (1–2 ile paralel) |
| 4 | Parşömen varlıkları (Blender) + `theme.css` + `components.js` | — |
| 5 | Ekranlar: Ana, Liste, Kurma, Salon, Yer seçimi, Sonuç (`lobbyUi.js`); `main.js` entegrasyonu | 2, 3, 4 |
| 6 | Tarayıcıda uçtan uca: masaüstü + `phone` + `handheld` görünüm, 2 sekme, gamepad testi | 5 |
| 7 | **Ayrı faz, en sonda:** `shells/steam` (Electron + steamworks.js, Steam Deck gamepad) ve `shells/mobile` (Capacitor). Lobi web'de uçtan uca çalışmadan başlanmaz, 1–6'yı bloklamaz | 6 |

Kaldırılacak/değişecek: `continent:newContinent` ve `continent:claimSlot` olayları, `btnQuickDrop` ("SEFERE ÇIK" → **SUNUCU SEÇ** + **Hızlı Sefer**), `findOrCreateOpenContinent` (yalnız sistem odası için iç kullanımda kalır).
