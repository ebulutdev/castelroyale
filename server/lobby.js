// Kule İttifakı — Sunucu (Lobi) sistemi
// Oda durum makinesi: lobby → countdown → deploy → running → ended → (Salona Dön) lobby
// • Yetki kararlarının hepsi sunucuda verilir (sahip, atma, ayar).
// • Zamanlayıcılar adlandırılmış olarak tutulur; durum değişiminde ve oda silinirken hepsi temizlenir (sızıntı yok).
// • Node tek iş parçacıklıdır: socket olayları sırayla işlenir. Kıyı ayırma (pickSlot) kontrolü ve ataması
//   aynı senkron fonksiyonda ve arada await olmadan yapılır, bu yüzden iki oyuncu aynı kıyıyı alamaz.
const crypto = require('crypto');
const { MAP_SIZES, generateContinent } = require('./worldgen');
const { Torba, haritaBul, tazele } = require('./map_pool');

const LOBBY_CFG = {
  maxLobbies: 200,
  maxSlots: 8,                 // en büyük harita (8 kişilik); odanın kendi yuva sayısı settings.mapSize
  minPlayersNoBots: 2,
  countdownMs: 7000,           // herkes hazır → 7 sn içinde sefer başlar; biri hazırdan çıkarsa sayaç durur
  botStaggerMs: 700, botStaggerJitterMs: 1500, botReadyMs: 500, botReadyJitterMs: 1400, // bot katılım/hazır ritmi (gerçek oyuncu hissi)
  botJoinWaitMs: 20_000,        // 20 sn kimse gelmezse boş kıyılara 'oyuncu' gibi botlar katılır
  memberGraceMs: 60_000,
  hostGraceMs: 30_000,
  hostAfkWarnMs: 60_000,
  hostAfkTransferMs: 90_000,
  emptyLobbyTtlMs: 60_000,
  endedTtlMs: 5 * 60_000,
  listThrottleMs: 1500,
  systemAutoStartMs: 30_000,   // (artık kullanılmıyor; geriye dönük uyum)
  deployEarlyLockMs: 3000,
  deployEarlyPickMs: 4000,
  durations: {
    short: { matchDur: 480, tempo: 1.35, label: 'Kısa · 8 dk' },
    standard: { matchDur: 720, tempo: 1.0, label: 'Standart · 12 dk' },
    long: { matchDur: 1080, tempo: 0.85, label: 'Uzun · 18 dk' },
  },
  deploySec: 10,               // yer seçme süresi her maçta sabit (arayüzde ayar yok)
  rateWindowMs: 5000,
  rateMax: 30,
  chatKeep: 50, chatMax: 160,   // odanın sakladığı son mesaj · bir mesajın en çok harfi
  chatBurst: 4, chatRefillMs: 1500, // üst üste en çok 4 mesaj, sonra 1,5 sn'de bir
};

const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
// Botlar lobide gerçek oyuncu gibi görünür: isim havuzu (Türk/Nordik karışık, tekrar etmez)
const BOT_NAME_POOL = [
  'Demir Bey', 'Kuzeyli Kurt', 'Fiyort Han', 'Buzul Alper', 'Gölge Tekin', 'Kızıl Kaya', 'Fırtına Oğuz', 'Taşyürek',
  'Bozkurt Arda', 'Yıldırım Kağan', 'Çelik Batur', 'Kaan Aslan', 'Börte Hatun', 'Tonyukuk', 'Alp Er Tunga', 'Ejder Savaş',
  'Kürşat', 'Sungur Bey', 'Gökhan Han', 'Umay', 'Tarkan', 'Boran', 'Aydın Kılıç', 'Korkut Ata',
];
const BOT_COLORS = ['#e11422', '#2f6cf0', '#f2d21b', '#19c8d8', '#8b3cf0', '#f58a1f', '#f063b8', '#ffffff'];
const randCode = () => Array.from({ length: 5 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
/** Sohbet yazısı: denetim, görünmez ve yön çeviren karakterler ile üst üste yığılan işaretler atılır. HTML'e basılmaz (istemci textContent kullanır), o yüzden <3 ve tırnak kalır */
const cleanChat = (s, max) => [...(typeof s === 'string' ? s.slice(0, 2000) : '')
  .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
  .replace(/[\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0]/g, '')
  .replace(/(\p{Mn}{2})\p{Mn}+/gu, '$1')
  .replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
const cleanText = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>"`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

class Lobby {
  constructor({ manager, hostProfile = null, settings = {}, system = false, kuran = null }) {
    this.manager = manager;
    this.id = `l_${crypto.randomBytes(5).toString('hex')}`;
    this.inviteCode = manager._uniqueInviteCode();
    this.system = !!system;
    this.state = 'lobby';
    this.endsAt = 0;
    this.autoStartAt = 0;
    this.botsAt = 0;           // botların katılacağı an (0 = zamanlayıcı yok)
    this.botsFilling = false;  // botlar sırayla katılıp hazır veriyor
    this.createdAt = Date.now();
    this.members = new Map(); // token -> member
    this.banned = new Set();
    this.hostToken = this.system ? null : hostProfile?.token || null;
    this.settings = this._sanitizeSettings(settings, hostProfile?.nickname);
    this._torbaKim = hostProfile?.token || kuran || this.id;   // torba odayı kuranındır: sahiplik el değiştirse de harita yinelenmez
    this._haritaCek();
    this.continent = null;
    this.slotPicks = new Array(this.settings.mapSize).fill(null); // slotIndex -> token
    this.matchNo = 0;
    this._timers = new Map();
    this._hostIdleSince = Date.now();
    this._afkSince = null;
    this._afkWarned = false;
    this.chat = [];            // son mesajlar; maçlar arasında da sürer, oda kapanınca gider
    this._chatNo = 0;
  }

  // ---------- sohbet
  /** Odadaki herkese yazar. Kimlik ve renk sunucudan gelir; bot yazmaz, üye olmayan yazamaz */
  say(token, raw) {
    const m = this.members.get(token);
    if (!m || m.isBot) return { error: 'Bu sunucuda değilsin.' };
    const text = cleanChat(raw, LOBBY_CFG.chatMax);
    if (!text) return { error: 'Mesaj boş.' };
    const now = Date.now();
    m.chatLeft = Math.min(LOBBY_CFG.chatBurst, (m.chatLeft ?? LOBBY_CFG.chatBurst) + (now - (m.chatAt || now)) / LOBBY_CFG.chatRefillMs);
    m.chatAt = now;
    if (m.chatLeft < 1) return { error: 'Çok hızlı yazıyorsun, biraz bekle.' };
    m.chatLeft -= 1;
    if (token === this.hostToken) this.touchHost();
    const c = this.continent, p = c?.players.get(c.tokenToPlayerId.get(token));
    const msg = { n: ++this._chatNo, id: m.memberId, nick: m.nickname, color: p?.color || m.color || null, text, at: now };
    this.chat.push(msg);
    if (this.chat.length > LOBBY_CFG.chatKeep) this.chat.shift();
    for (const o of this.members.values()) if (o.socketId) this.manager.io.to(o.socketId).emit('lobby:chat', { lobbyId: this.id, ...msg });
    return { ok: true, n: msg.n };
  }

  chatLog(token) {
    const m = this.members.get(token);
    return m ? { ok: true, lobbyId: this.id, you: m.memberId, log: this.chat } : { error: 'Bu sunucuda değilsin.' };
  }

  /** Sıradaki maçın haritası: sabitlenmişse o, değilse torbadan (server/map_pool.js) */
  _haritaCek() { this.map = this.manager.torba.cek(this.settings.mapSize, this._torbaKim, this.settings.map); }

  /** Odanın kıtası (sınırlar, kıyılar): istemci parşömenin arkasında oynanacak haritayı gösterir. Yalnız harita değişince ya da üye gelince gider. */
  _kitaGonder(token = null) {
    if (this.state !== 'lobby' && this.state !== 'countdown') return;
    const paket = { lobbyId: this.id, mapId: this.map.id, continent: kitaBicimi(this.map) };
    for (const m of token ? [this.members.get(token)] : this.members.values()) if (m?.socketId && m.connected) this.manager.io.to(m.socketId).emit('lobby:kita', paket);
  }

  // ---------- ayarlar
  _sanitizeSettings(s = {}, hostNick = 'Lord') {
    const duration = LOBBY_CFG.durations[s.duration] ? s.duration : 'standard';
    // Oda tipi = harita: 2 / 3 / 6 / 8 kişilik. Eski istemciler yalnız maxPlayers gönderir → onu karşılayan en küçük harita.
    let mapSize = Number(s.mapSize);
    if (!MAP_SIZES.includes(mapSize)) {
      const want = Math.max(2, Math.min(LOBBY_CFG.maxSlots, Math.floor(Number(s.maxPlayers) || LOBBY_CFG.maxSlots)));
      mapSize = MAP_SIZES.find((n) => n >= want) || LOBBY_CFG.maxSlots;
    }
    return {
      name: cleanText(s.name, 24) || (this.system ? 'Hızlı Sefer' : `${cleanText(hostNick, 16) || 'Lord'}'un Sunucusu`),
      mapSize,
      maxPlayers: mapSize,
      map: haritaBul(s.map, mapSize)?.id || null,      // ?map= ile sabitlenen harita; havuzda yoksa ya da boyu tutmuyorsa yok sayılır
      duration,
      deploySec: LOBBY_CFG.deploySec,
      visibility: s.visibility === 'private' && !this.system ? 'private' : 'public',
      botFill: this.system ? true : s.botFill !== false,
    };
  }

  // ---------- zamanlayıcılar (adlandırılmış)
  _setTimer(name, ms, fn) {
    this._clearTimer(name);
    const t = setTimeout(() => { this._timers.delete(name); fn(); }, ms);
    t.unref?.();
    this._timers.set(name, t);
  }
  _clearTimer(name) {
    const t = this._timers.get(name);
    if (t) clearTimeout(t);
    this._timers.delete(name);
  }
  _clearAllTimers() {
    for (const t of this._timers.values()) clearTimeout(t);
    this._timers.clear();
    for (const m of this.members.values()) { clearTimeout(m._graceT); m._graceT = null; }
  }

  // ---------- botlar (lobide gerçek oyuncu gibi görünür; maç başında kıtada aynı isimlerle oynar)
  _humans() { return [...this.members.values()].filter((m) => !m.isBot); }
  _bots() { return [...this.members.values()].filter((m) => m.isBot); }

  _clearBotTimers() {
    for (const k of [...this._timers.keys()]) if (k === 'bots' || k.startsWith('bot:')) this._clearTimer(k);
    this.botsAt = 0;
    this.botsFilling = false;
  }

  _purgeBots() {
    this._clearBotTimers();
    for (const b of this._bots()) this.members.delete(b.token);
  }

  /** Lobide tek insan varsa 20 sn sonra boş kıyıları botlarla doldurma zamanlayıcısını kurar */
  _armBotTimer() {
    if (this.state !== 'lobby' || !this.settings.botFill) return;
    if (this._timers.has('bots') || this.botsFilling || this._bots().length) return;
    if (!this._humans().length || this.members.size >= this.settings.maxPlayers) return;
    this.botsAt = Date.now() + LOBBY_CFG.botJoinWaitMs;
    this._setTimer('bots', LOBBY_CFG.botJoinWaitMs, () => {
      this.botsAt = 0;
      // 20 sn içinde başka biri geldiyse (2+ insan) bot katılmaz; kalan kıyılar geri sayım başında dolar
      if (this.state === 'lobby' && this._humans().length === 1) this._spawnBots(true);
      this.changed();
    });
    this.changed();
  }

  _pickBotName() {
    const used = new Set([...this.members.values()].map((m) => m.nickname));
    const free = BOT_NAME_POOL.filter((n) => !used.has(n));
    const pool = free.length ? free : BOT_NAME_POOL;
    return pool[crypto.randomInt(pool.length)];
  }

  _addBotMember() {
    if (this.members.size >= this.settings.maxPlayers) return null;
    const token = `bot_${crypto.randomBytes(5).toString('hex')}`;
    const used = new Set([...this.members.values()].map((m) => m.color));
    const color = BOT_COLORS.find((c) => !used.has(c)) || BOT_COLORS[crypto.randomInt(BOT_COLORS.length)];
    const m = {
      token, memberId: crypto.randomBytes(4).toString('hex'), nickname: this._pickBotName(), color,
      trophies: crypto.randomInt(0, 420), ready: false, locked: false, slotIndex: null,
      socketId: null, connected: true, inResults: false, joinedAt: Date.now(), _graceT: null, isBot: true,
    };
    this.members.set(token, m);
    return m;
  }

  /** Boş kıyılara botlar katılır. staggered=true: gerçek oyuncu gibi tek tek gelir, kısa süre sonra hazır verir */
  _spawnBots(staggered) {
    const need = this.settings.maxPlayers - this.members.size;
    if (need <= 0) return;
    if (!staggered) {
      for (let i = 0; i < need; i++) { const b = this._addBotMember(); if (b) b.ready = true; }
      return;
    }
    this.botsFilling = true;
    let at = 0;
    for (let i = 0; i < need; i++) {
      at += LOBBY_CFG.botStaggerMs + crypto.randomInt(0, LOBBY_CFG.botStaggerJitterMs + 1);
      const readyAfter = LOBBY_CFG.botReadyMs + crypto.randomInt(0, LOBBY_CFG.botReadyJitterMs + 1);
      this._setTimer(`bot:j${i}`, at, () => {
        if (this.state !== 'lobby' || !this._humans().length) return;
        const b = this._addBotMember();
        if (!b) return;
        this.changed();
        this._setTimer(`bot:r${i}`, readyAfter, () => {
          if (this.state !== 'lobby') return;
          b.ready = true;
          if (i === need - 1 || this.members.size >= this.settings.maxPlayers && this._bots().every((x) => x.ready)) this.botsFilling = false;
          this._evaluateStart();
          this.changed();
        });
      });
    }
    // Son botun hazırı sonrası emniyet: gerekirse kilidi aç
    this._setTimer('bot:done', at + LOBBY_CFG.botReadyMs + LOBBY_CFG.botReadyJitterMs + 1500, () => { this.botsFilling = false; this._evaluateStart(); this.changed(); });
  }

  /** Kural değişince botlar insanı bekletmez: yeni haritaya sığmayan çıkar, kalan az sonra yeniden hazır verir, boş kıyılar yine dolar */
  _botlariUydur() {
    if (!this.settings.botFill) return this._purgeBots();
    const bots = this._bots();
    if (!bots.length && !this.botsFilling) return;
    this._clearBotTimers();
    for (const b of bots.splice(Math.max(0, this.settings.maxPlayers - this._humans().length))) this.members.delete(b.token);
    bots.forEach((b, i) => this._setTimer(`bot:y${i}`, LOBBY_CFG.botReadyMs + crypto.randomInt(0, LOBBY_CFG.botReadyJitterMs + 1), () => {
      if (this.state !== 'lobby') return;
      b.ready = true;
      this._evaluateStart();
      this.changed();
    }));
    this._spawnBots(true);
  }

  // ---------- üyelik
  join(profile, socket) {
    const existing = this.members.get(profile.token);
    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      clearTimeout(existing._graceT); existing._graceT = null;
      if (profile.token === this.hostToken) this.touchHost();
      this.changed();
      return { ok: true, rejoined: true };
    }
    if (this.banned.has(profile.token)) return { error: 'Bu sunucudan atıldın.' };
    if (this.state !== 'lobby') return { error: 'Sefer başladı, bu sunucuya artık katılınamaz.' };
    if (this.members.size >= this.settings.maxPlayers) {
      // Dolu görünen oda botlarla doluysa gerçek oyuncu bir botun yerini alır
      const bots = this._bots().sort((a, b) => b.joinedAt - a.joinedAt);
      if (!bots.length) return { error: 'Sunucu dolu.' };
      this.members.delete(bots[0].token);
    }
    this.members.set(profile.token, {
      token: profile.token,
      memberId: crypto.randomBytes(4).toString('hex'),
      nickname: cleanText(profile.nickname, 18) || 'Lord',
      color: profile.color_hex || null,
      trophies: profile.trophies || 0,
      ready: false, locked: false, slotIndex: null,
      socketId: socket.id, connected: true, inResults: false,
      joinedAt: Date.now(), _graceT: null,
    });
    this._clearTimer('empty');
    if (!this.system && !this.hostToken) { this.hostToken = profile.token; this.touchHost(); }
    this._armBotTimer();
    this.changed();
    return { ok: true };
  }

  leave(token, reason = 'left') {
    const m = this.members.get(token);
    if (!m) return;
    clearTimeout(m._graceT);
    this.members.delete(token);
    if (this.state === 'deploy') {
      if (m.slotIndex !== null && this.slotPicks[m.slotIndex] === token) this.slotPicks[m.slotIndex] = null;
      this._maybeShortenDeploy();
    }
    if (this.state === 'running' && this.continent) {
      const pid = this.continent.tokenToPlayerId.get(token);
      if (pid) this.continent.handleLeave(pid);
    }
    if (this.state === 'countdown') this._abortCountdown();
    if (token === this.hostToken) this._transferHost(reason);
    if (!this._humans().length) this._purgeBots(); // insan kalmadıysa botlar da çıkar (oda boşalıp kapanabilsin)
    if (!this.members.size) {
      this._setTimer('empty', LOBBY_CFG.emptyLobbyTtlMs, () => { if (!this.members.size) this.manager.remove(this); });
    }
    this._evaluateStart();
    this.changed();
  }

  /** Bağlantısı kopan üye süre içinde dönmezse odadan düşer */
  _kopukSay(m) {
    const { token } = m;
    clearTimeout(m._graceT);
    m._graceT = setTimeout(() => {
      m._graceT = null;
      if (this.members.get(token) !== m || m.connected) return;
      if (token === this.hostToken && this.members.size > 1) this._transferHost('disconnect');
      // Maç sonu ekranında bağlantısı kopan oyuncu da düşer: hayalet üye yüzünden oda 'dolu/açık' görünmesin
      if (this.state === 'lobby' || this.state === 'ended') this.leave(token, 'timeout');
      else this.changed();
    }, token === this.hostToken ? LOBBY_CFG.hostGraceMs : LOBBY_CFG.memberGraceMs);
    m._graceT.unref?.();
  }

  onDisconnect(token, socketId = null) {
    const m = this.members.get(token);
    if (!m) return;
    if (socketId && m.socketId && m.socketId !== socketId) return; // eski sekme kapandı, yenisi bağlı
    m.connected = false;
    m.socketId = null;
    if (this.state === 'lobby' || this.state === 'countdown' || this.state === 'ended') {
      m.ready = false;
      if (this.state === 'countdown') this._abortCountdown();
      this._kopukSay(m);
    }
    if (this.state === 'running' && this.continent) {
      const pid = this.continent.tokenToPlayerId.get(token);
      if (pid) this.continent.handleDisconnect(pid);
    }
    this.changed();
  }

  kick(byToken, memberId) {
    if (this.system) return { error: 'Hızlı Sefer odalarında oyuncu atılamaz.' };
    if (byToken !== this.hostToken) return { error: 'Yalnız sunucu sahibi oyuncu atabilir.' };
    if (this.state !== 'lobby') return { error: 'Sefer başladıktan sonra oyuncu atılamaz.' };
    const target = [...this.members.values()].find((m) => m.memberId === memberId);
    if (!target || target.token === byToken) return { error: 'Geçersiz oyuncu.' };
    this.banned.add(target.token);
    const sid = target.socketId;
    this.leave(target.token, 'kicked');
    this.manager._afterKick(target.token, sid, this);
    return { ok: true };
  }

  _transferHost(reason) {
    if (this.system) return;
    const old = this.hostToken;
    const next = [...this.members.values()]
      .filter((m) => m.token !== old && m.connected && !m.isBot)
      .sort((a, b) => (Number(b.ready) - Number(a.ready)) || (a.joinedAt - b.joinedAt))[0];
    this.hostToken = next ? next.token : (this.members.has(old) ? old : null);
    if (!next) return;
    this.touchHost();
    const why = reason === 'afk' ? 'eski sahip hareketsiz kaldı' : reason === 'disconnect' ? 'eski sahibin bağlantısı koptu' : 'eski sahip ayrıldı';
    this.manager.toast(this, `${next.nickname} artık sunucu sahibi (${why}).`);
  }

  // ---------- hazır / ayar
  setReady(token, ready) {
    const m = this.members.get(token);
    if (!m) return { error: 'Bu sunucuda değilsin.' };
    if (this.state !== 'lobby' && this.state !== 'countdown') return { error: 'Şu an hazır verilemez.' };
    m.ready = !!ready;
    m.inResults = false;
    if (token === this.hostToken) this.touchHost();
    if (!m.ready && this.state === 'countdown') this._abortCountdown();
    this._evaluateStart();
    this.changed();
    return { ok: true, ready: m.ready };
  }

  updateSettings(token, patch = {}) {
    if (this.system) return { error: 'Hızlı Sefer ayarları değiştirilemez.' };
    if (token !== this.hostToken) return { error: 'Yalnız sunucu sahibi ayarları değiştirebilir.' };
    if (this.state !== 'lobby') return { error: 'Sefer başladıktan sonra ayarlar değişmez.' };
    const next = this._sanitizeSettings({ ...this.settings, ...patch }, this.members.get(token)?.nickname);
    if (next.maxPlayers < this._humans().length) return { error: 'Oyuncu sınırı içerideki oyuncu sayısından az olamaz.' };
    const rulesChanged = ['duration', 'botFill', 'mapSize'].some((k) => next[k] !== this.settings[k]);
    const mapChanged = next.mapSize !== this.settings.mapSize || next.map !== this.settings.map;
    this.settings = next;
    if (mapChanged) {
      this._haritaCek();
      // Yuva dizisi yeni haritanın kale sayısına göre; harita küçüldüyse sınır dışı kalan seçimler sıfırlanır
      // (ayar yalnız 'lobby' durumunda değişir; yer seçimi deploy'da baştan yapılır).
      this.slotPicks = new Array(next.mapSize).fill(null);
      for (const m of this.members.values()) if (m.slotIndex !== null && m.slotIndex >= next.mapSize) m.slotIndex = null;
    }
    if (rulesChanged) {
      for (const m of this.members.values()) m.ready = false;
      this._botlariUydur();
      this.manager.toast(this, 'Sunucu kuralları değişti, hazır onayları sıfırlandı.');
    }
    this.touchHost();
    this.changed();
    if (mapChanged) this._kitaGonder();
    return { ok: true };
  }

  touchHost() {
    this._hostIdleSince = Date.now();
    if (this._afkWarned) { this._afkWarned = false; this.changed(); }
  }

  /** Herkes hazırken sahip uzun süre hareketsiz kalırsa uyarır, sonra sahipliği devreder. LobbyManager saniyede bir çağırır. */
  tickAfk(now) {
    if (this.system || this.state !== 'lobby' || !this.hostToken) { this._afkSince = null; return; }
    const host = this.members.get(this.hostToken);
    const others = this._humans().filter((m) => m.token !== this.hostToken);
    const waitingOnHost = !!host && !host.ready && others.length > 0 && others.every((m) => m.ready && m.connected);
    if (!waitingOnHost) { this._afkSince = null; this._afkWarned = false; return; }
    if (this._afkSince === null) this._afkSince = now;
    const idle = now - Math.max(this._afkSince, this._hostIdleSince);
    if (idle >= LOBBY_CFG.hostAfkTransferMs) {
      this._afkSince = null;
      this._afkWarned = false;
      this._transferHost('afk');
      this.changed();
    } else if (idle >= LOBBY_CFG.hostAfkWarnMs && !this._afkWarned) {
      this._afkWarned = true;
      this.manager.toast(this, 'Herkes hazır! Sunucu sahibi 30 sn içinde hazır vermezse sahiplik devredilecek.');
      this.changed();
    }
  }

  // ---------- başlatma
  _minPlayers() { return this.settings.botFill ? 1 : LOBBY_CFG.minPlayersNoBots; }

  _evaluateStart() {
    if (this.state !== 'lobby' || this.botsFilling) return;
    const ms = [...this.members.values()];
    const humans = ms.filter((m) => !m.isBot);
    if (!humans.length || !ms.every((m) => m.ready && m.connected)) return;
    if (this.settings.botFill) {
      // Tek insan hazırsa diğer oyuncular beklenir: 20 sn sonra botlar katılıp hazır verince başlar
      if (humans.length < 2 && !this._bots().length) return;
    } else if (humans.length < LOBBY_CFG.minPlayersNoBots) return;
    // Başlarken kalan boş kıyılar da botlarla dolsun (isimleri odada görünür)
    if (this.settings.botFill && ms.length < this.settings.maxPlayers) this._spawnBots(false);
    this._clearBotTimers();
    this.state = 'countdown';
    this.endsAt = Date.now() + LOBBY_CFG.countdownMs;
    this._setTimer('countdown', LOBBY_CFG.countdownMs, () => this._enterDeploy());
    this.changed();
  }

  _abortCountdown() {
    if (this.state !== 'countdown') return;
    this._clearTimer('countdown');
    this.state = 'lobby';
    this.endsAt = 0;
    this._armBotTimer();
  }

  _enterDeploy() {
    if (this.state !== 'countdown') return;
    const dur = LOBBY_CFG.durations[this.settings.duration];
    // Lobideki botlar kıtada aynı isimlerle oynar (yer seçimine yalnız insanlar katılır)
    const botNames = this._bots().map((b) => b.nickname);
    for (const b of this._bots()) this.members.delete(b.token);
    this.continent = this.manager.blitz.createContinent({
      league: 1,
      lobbyId: this.id,
      players: this.settings.mapSize,
      map: this.map,
      opts: { matchDur: dur.matchDur, tempo: dur.tempo, botFill: this.settings.botFill, botNames },
      onEnded: () => this.onMatchEnded(),
    });
    this.continent.status = 'deploy';
    this.matchNo += 1;
    this.slotPicks = new Array(this.continent.maxSlots).fill(null);
    for (const m of this.members.values()) { m.slotIndex = null; m.locked = false; m.inResults = false; }
    this.state = 'deploy';
    const ms = this.settings.deploySec * 1000;
    this.endsAt = Date.now() + ms;
    this._setTimer('deploy', ms, () => this._finishDeploy());
    this.manager._enterContinentRoom(this);
    this.changed();
  }

  pickSlot(token, slotIndex, lock = false) {
    if (this.state !== 'deploy') return { error: 'Yer seçimi aktif değil.' };
    const m = this.members.get(token);
    const i = Number(slotIndex);
    if (!m) return { error: 'Bu sunucuda değilsin.' };
    if (!Number.isInteger(i) || i < 0 || i >= this.slotPicks.length) return { error: 'Geçersiz kıyı.' };
    if (m.locked) return { error: 'Kıyın kilitli.' };
    const holder = this.slotPicks[i];
    if (holder && holder !== token) return { error: 'Bu kıyı başka bir lord tarafından alındı.' };
    if (m.slotIndex !== null && m.slotIndex !== i && this.slotPicks[m.slotIndex] === token) this.slotPicks[m.slotIndex] = null;
    this.slotPicks[i] = token;
    m.slotIndex = i;
    if (lock) m.locked = true;
    this._maybeShortenDeploy();
    this.changed();
    return { ok: true, slotIndex: i, locked: m.locked };
  }

  lockSlot(token) {
    const m = this.members.get(token);
    if (!m || this.state !== 'deploy') return { error: 'Yer seçimi aktif değil.' };
    if (m.slotIndex === null) return { error: 'Önce bir kıyı seç.' };
    m.locked = true;
    this._maybeShortenDeploy();
    this.changed();
    return { ok: true, slotIndex: m.slotIndex, locked: true };
  }

  _maybeShortenDeploy() {
    if (this.state !== 'deploy') return;
    const active = [...this.members.values()].filter((m) => m.connected);
    if (!active.length) return;
    const allLocked = active.every((m) => m.locked);
    const allPicked = active.every((m) => m.slotIndex !== null);
    const target = allLocked ? LOBBY_CFG.deployEarlyLockMs : allPicked ? LOBBY_CFG.deployEarlyPickMs : null;
    if (target === null) return;
    const newEnd = Date.now() + target;
    if (newEnd >= this.endsAt) return; // yalnız kısaltır
    this.endsAt = newEnd;
    this._setTimer('deploy', target, () => this._finishDeploy());
  }

  _finishDeploy() {
    if (this.state !== 'deploy' || !this.continent) return;
    this._clearTimer('deploy');
    const assignments = [];
    for (const m of this.members.values()) {
      if (m.slotIndex === null) {
        const auto = this.continent.pickFarthestFreeSlot(this.slotPicks);
        if (auto < 0) continue;
        this.slotPicks[auto] = m.token;
        m.slotIndex = auto;
        m.autoAssigned = true;
      }
      m.locked = true;
      assignments.push({ token: m.token, nickname: m.nickname, color: m.color, slotIndex: m.slotIndex });
    }
    const res = this.continent.startFromLobby(assignments);
    if (res?.error) { console.error('[lobby] startFromLobby', res.error); return; }
    this.state = 'running';
    this.endsAt = 0;
    this.manager._attachPlayers(this);
    this.changed();
  }

  // ---------- maç sonu / salona dönüş
  onMatchEnded() {
    if (this.state !== 'running') return;
    this.state = 'ended';
    this.endsAt = 0;
    for (const m of this.members.values()) { m.ready = false; m.inResults = true; m.locked = false; }
    // Maç içinde kopup dönmeyenin süresi şimdi başlar: hayalet kalırsa oda bir daha başlayamaz
    for (const m of this.members.values()) if (!m.connected) this._kopukSay(m);
    this._setTimer('ended', LOBBY_CFG.endedTtlMs, () => { if (this.state === 'ended') this.manager.remove(this); });
    this.changed();
  }

  returnToLobby(token) {
    const m = this.members.get(token);
    if (!m) return { error: 'Bu sunucuda değilsin.' };
    const yeniHarita = this.state === 'ended';
    if (yeniHarita) {
      this._clearTimer('ended');
      this.manager._disposeContinent(this);
      this._haritaCek();                 // her maç başka haritada
      this.state = 'lobby';
      this.slotPicks.fill(null);
      for (const o of this.members.values()) { o.slotIndex = null; o.locked = false; o.ready = false; }
      if (!this.system && !this.members.get(this.hostToken)?.connected) this._transferHost('disconnect');
      this.touchHost();
    } else if (this.state !== 'lobby') {
      return { error: 'Sunucu henüz salona dönmeye hazır değil.' };
    }
    m.inResults = false;
    m.ready = false;
    this._armBotTimer();
    this.changed();
    if (yeniHarita) this._kitaGonder();
    return { ok: true };
  }

  /** Bağlı (canlı) üye sayısı: yalnız hayalet üyelerden oluşan oda listede/hızlı seferde açık gösterilmez */
  connectedCount() {
    let n = 0;
    for (const m of this.members.values()) if (m.connected) n++;
    return n;
  }

  changed() { this.manager._onLobbyChanged(this); }

  // ---------- serileştirme
  summary() {
    const host = this.members.get(this.hostToken);
    return {
      id: this.id,
      name: this.settings.name,
      system: this.system,
      host: host ? host.nickname : (this.system ? 'Hızlı Sefer' : '-'),
      players: this.members.size,
      maxPlayers: this.settings.maxPlayers,
      mapSize: this.settings.mapSize,
      mapId: this.map.id,
      stil: this.map.stil,
      duration: this.settings.duration,
      durationLabel: LOBBY_CFG.durations[this.settings.duration].label,
      botFill: this.settings.botFill,
      locked: this.settings.visibility === 'private',
      state: this.state,
      season: this.continent?.season || 'spring',
    };
  }

  snapshot(viewerToken) {
    const now = Date.now();
    return {
      ...this.summary(),
      inviteCode: this.inviteCode,
      settings: { ...this.settings },
      endsAt: this.endsAt,
      botsAt: this.state === 'lobby' ? this.botsAt : 0, // "oyuncular bekleniyor" geri sayımı (botlar gerçek oyuncu gibi görünür)
      serverNow: now,
      matchNo: this.matchNo,
      continentId: this.continent?.id || null,
      afkWarning: this._afkWarned,
      youAreHost: !!viewerToken && viewerToken === this.hostToken,
      you: this.members.get(viewerToken)?.memberId || null,
      members: [...this.members.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((m) => ({
          id: m.memberId,
          nickname: m.nickname,
          color: m.color,
          trophies: m.trophies,
          ready: m.ready,
          locked: m.locked,
          slotIndex: m.slotIndex,
          connected: m.connected,
          inResults: m.inResults,
          isHost: m.token === this.hostToken,
          isYou: m.token === viewerToken,
        })),
      slotPicks: this.slotPicks.map((t) => (t ? this.members.get(t)?.memberId || null : null)),
    };
  }

  destroy() {
    this._clearAllTimers();
    this.manager._disposeContinent(this);
  }
}

// Kıta tohumdan üretilir, hep aynıdır: harita başına bir kez (~4 ms). Yalnız gönderilir, maç kendi kopyasını kurar
const kitalar = new Map();
const kitaBicimi = (m) => {
  if (!kitalar.has(m.id)) kitalar.set(m.id, generateContinent(m.seed, m.players, { mapId: m.id, stil: m.stil }));
  return kitalar.get(m.id);
};

class LobbyManager {
  /** @param io socket.io Server · @param blitz BlitzManager */
  constructor(io, blitz) {
    this.io = io;
    this.blitz = blitz;
    this.lobbies = new Map();
    this.byInvite = new Map();
    this.byToken = new Map();
    this.torba = new Torba();
    this._listDirty = false;
    this._lastListSig = '';
    this._rate = new Map();
    this._listTimer = setInterval(() => this._flushList(), LOBBY_CFG.listThrottleMs);
    this._afkTimer = setInterval(() => {
      const n = Date.now();
      for (const l of this.lobbies.values()) l.tickAfk(n);
      tazele(n);                          // yeni çizilen harita: en sık 30 sn'de bir, arka planda
    }, 1000);
    this._listTimer.unref?.();
    this._afkTimer.unref?.();
  }

  shutdown() {
    clearInterval(this._listTimer);
    clearInterval(this._afkTimer);
    for (const l of [...this.lobbies.values()]) this.remove(l);
  }

  _uniqueInviteCode() {
    let c = randCode();
    while (this.byInvite.has(c)) c = randCode();
    return c;
  }

  /** Basit hız sınırı: 5 sn'de en fazla 30 lobi olayı (sahte/bot istemcinin sunucuyu boğmasını önler) */
  allow(token) {
    const now = Date.now();
    const r = this._rate.get(token) || { t: now, n: 0 };
    if (now - r.t > LOBBY_CFG.rateWindowMs) { r.t = now; r.n = 0; }
    r.n += 1;
    this._rate.set(token, r);
    if (this._rate.size > 5000) this._rate.clear();
    return r.n <= LOBBY_CFG.rateMax;
  }

  current(token) {
    const id = this.byToken.get(token);
    return (id && this.lobbies.get(id)) || null;
  }

  _register(l) {
    this.lobbies.set(l.id, l);
    this.byInvite.set(l.inviteCode, l.id);
    this._listDirty = true;
  }

  create(profile, socket, settings = {}) {
    if (this.lobbies.size >= LOBBY_CFG.maxLobbies) return { error: 'Şu an çok fazla sunucu var, biraz sonra yeniden dene.' };
    const cur = this.current(profile.token);
    if (cur && cur.state !== 'lobby' && cur.state !== 'ended') return { error: 'Önce bulunduğun seferden ayrılmalısın.' };
    const l = new Lobby({ manager: this, hostProfile: profile, settings });
    this._register(l);
    return this.join(profile, socket, { lobbyId: l.id });
  }

  join(profile, socket, { lobbyId = null, inviteCode = null } = {}) {
    let id = lobbyId;
    if (!id && inviteCode) id = this.byInvite.get(String(inviteCode).trim().toUpperCase());
    const l = id ? this.lobbies.get(id) : null;
    if (!l) return { error: 'Sunucu bulunamadı. Kod yanlış ya da sunucu kapanmış olabilir.' };
    const prevId = this.byToken.get(profile.token);
    if (prevId && prevId !== l.id) {
      const prev = this.lobbies.get(prevId);
      if (prev && (prev.state === 'countdown' || prev.state === 'deploy')) return { error: 'Başlamak üzere olan bir seferdesin.' };
      this.leaveCurrent(profile.token, socket);
    }
    const r = l.join(profile, socket);
    if (r.error) {
      if (!l.members.size && !l.system) this.remove(l);
      return r;
    }
    this.byToken.set(profile.token, l.id);
    socket.join(`lobby:${l.id}`);
    socket.data.lobbyId = l.id;
    l._kitaGonder(profile.token);
    // Sefer zaten sürüyorsa (yeniden bağlanma) kıta odasına da kat
    if ((l.state === 'deploy' || l.state === 'running' || l.state === 'ended') && l.continent) {
      socket.join(l.continent.roomName);
      socket.data.continentId = l.continent.id;
    }
    return { ok: true, lobby: l.snapshot(profile.token) };
  }

  /** Hızlı Sefer: uygun açık odaya katıl + otomatik hazır. Yoksa botlu sistem odası (30 sn sonra kendiliğinden başlar). */
  quickPlay(profile, socket, { map = null } = {}) {
    const sabit = haritaBul(map);          // ?map= verilmişse yalnız o haritadaki oda uyar
    const cur = this.current(profile.token);
    if (cur && (cur.state === 'countdown' || cur.state === 'deploy' || cur.state === 'running')) {
      return { error: 'Zaten bir seferdesin.' };
    }
    const open = [...this.lobbies.values()]
      .filter((l) => l.state === 'lobby'
        && l.connectedCount() > 0
        && l.settings.visibility === 'public'
        && !l.banned.has(profile.token)
        && (!sabit || l.map.id === sabit.id)
        && (l.members.size < l.settings.maxPlayers || l._bots().length))
      .sort((a, b) => (Number(b.system) - Number(a.system)) || (b.members.size - a.members.size) || (a.createdAt - b.createdAt));
    let l = open[0];
    if (!l) {
      if (this.lobbies.size >= LOBBY_CFG.maxLobbies) return { error: 'Şu an çok fazla sunucu var, biraz sonra yeniden dene.' };
      l = new Lobby({ manager: this, system: true, settings: { mapSize: sabit?.players || 8, map: sabit?.id }, kuran: profile.token });
      this._register(l);
    }
    const r = this.join(profile, socket, { lobbyId: l.id });
    if (r.error) return r;
    l.setReady(profile.token, true);
    return { ok: true, quick: true, lobby: l.snapshot(profile.token) };
  }

  leaveCurrent(token, socket = null) {
    const l = this.current(token);
    this.byToken.delete(token);
    if (!l) return { ok: true };
    if (socket) {
      socket.leave(`lobby:${l.id}`);
      if (l.continent) socket.leave(l.continent.roomName);
      socket.data.lobbyId = null;
      socket.data.continentId = null;
      socket.data.playerId = null;
    }
    l.leave(token, 'left');
    return { ok: true };
  }

  onDisconnect(token, socketId) {
    const l = this.current(token);
    if (!l) return false;
    l.onDisconnect(token, socketId);
    return true;
  }

  publicList() {
    return [...this.lobbies.values()]
      .filter((l) => l.settings.visibility === 'public' && (l.state === 'lobby' || l.state === 'countdown') && l.connectedCount() > 0)
      .sort((a, b) => (Number(b.system) - Number(a.system)) || (b.members.size - a.members.size) || (b.createdAt - a.createdAt))
      .slice(0, 100)
      .map((l) => l.summary());
  }

  _onLobbyChanged(l) {
    this._listDirty = true;
    for (const m of l.members.values()) {
      if (m.socketId) this.io.to(m.socketId).emit('lobby:state', l.snapshot(m.token));
    }
  }

  _flushList() {
    if (!this._listDirty) return;
    this._listDirty = false;
    const list = this.publicList();
    const sig = JSON.stringify(list);
    if (sig === this._lastListSig) return;
    this._lastListSig = sig;
    this.io.to('lobby:browser').emit('lobby:list', list);
  }

  toast(l, text) {
    this.io.to(`lobby:${l.id}`).emit('lobby:toast', { text });
  }

  _afterKick(token, socketId, l) {
    this.byToken.delete(token);
    const s = socketId ? this.io.sockets?.sockets?.get(socketId) : null;
    if (s) { s.leave(`lobby:${l.id}`); s.data.lobbyId = null; }
    if (socketId) this.io.to(socketId).emit('lobby:kicked', { lobbyName: l.settings.name });
  }

  _sockets(l) {
    const out = [];
    for (const m of l.members.values()) {
      const s = m.socketId ? this.io.sockets?.sockets?.get(m.socketId) : null;
      out.push([m, s || null]);
    }
    return out;
  }

  _enterContinentRoom(l) {
    const c = l.continent;
    for (const [m, s] of this._sockets(l)) {
      if (!s) continue;
      s.join(c.roomName);
      s.data.continentId = c.id;
      s.data.playerId = null;
      s.emit('continent:init', { profile: s.data.profile, lobbyId: l.id, deploy: true, ...c.getInitPayload(null) });
    }
  }

  _attachPlayers(l) {
    const c = l.continent;
    for (const [m, s] of this._sockets(l)) {
      const pid = c.tokenToPlayerId.get(m.token);
      const p = pid && c.players.get(pid);
      if (!p) continue;
      if (s && m.connected) {
        c.attachSocket(p, s);
        s.emit('continent:init', { profile: s.data.profile, lobbyId: l.id, ...c.getInitPayload(p.id) });
      } else {
        p.connected = false;
        p.disconnectedAt = Date.now();
        p.graceAiActive = true;
      }
    }
  }

  _disposeContinent(l) {
    const c = l.continent;
    if (!c) return;
    for (const [, s] of this._sockets(l)) {
      if (!s) continue;
      s.leave(c.roomName);
      if (s.data.continentId === c.id) { s.data.continentId = null; s.data.playerId = null; }
    }
    this.blitz.disposeContinent(c);
    l.continent = null;
  }

  remove(l) {
    if (!this.lobbies.has(l.id)) return;
    l.destroy();
    this.lobbies.delete(l.id);
    if (this.byInvite.get(l.inviteCode) === l.id) this.byInvite.delete(l.inviteCode);
    for (const t of l.members.keys()) if (this.byToken.get(t) === l.id) this.byToken.delete(t);
    this._listDirty = true;
  }
}

module.exports = { LobbyManager, Lobby, LOBBY_CFG };
