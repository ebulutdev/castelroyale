// Kule İttifakı — Yatay 12 Dk Çok Oyunculu Kıta Sunucusu (Express + Socket.io + node:sqlite WAL)
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');
const { createDb } = require('./db');
const { BlitzManager, BLITZ_CONFIG } = require('./blitz');
const { LobbyManager, LOBBY_CFG } = require('./lobby');
const mapPool = require('./map_pool');
const { sikistir } = require('./sikistir');

const app = express();
const ISTEMCI = path.join(__dirname, '..', 'client');
app.use(sikistir(ISTEMCI));
app.use(express.static(ISTEMCI));
app.use('/assets', express.static(mapPool.VARLIK));      // havuzdaki haritaların karoları ve 3B paketleri (git dışında)

const dbStore = createDb();
const server = http.createServer(app);
// İstemciden gelen en büyük yük birkaç KB'dir (toplu inşa, birlik listesi)
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 2e5 });
const manager = new BlitzManager(io, dbStore);
const lobbies = new LobbyManager(io, manager);

app.get('/api/lobbies', (_req, res) => {
  res.json({ lobbies: lobbies.publicList(), timeScale: BLITZ_CONFIG.timeScale });
});

const TOO_FAST = { error: 'Çok hızlı işlem yapıyorsun, biraz bekle.' };
const NO_KINGDOM = { error: 'Aktif krallık bulunamadı.' };
const text = (v) => (typeof v === 'string' ? v : undefined);

/** Jeton kovası: saniyede perSec, üst üste en çok burst. false = düşür */
const limiter = (perSec, burst) => {
  let left = burst, at = Date.now();
  return () => {
    const now = Date.now();
    left = Math.min(burst, left + ((now - at) / 1000) * perSec); at = now;
    return left >= 1 ? (left -= 1, true) : false;
  };
};

io.on('connection', (socket) => {
  // İstemciye güvenilmez: yük her zaman nesne, ack her zaman işlevdir; işleyicinin hatası sunucuyu düşürmez
  const on = (ev, fn) => socket.on(ev, (payload, ack) => {
    if (typeof payload === 'function') { ack = payload; payload = null; }
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      fn(payload && typeof payload === 'object' ? payload : {}, reply);
    } catch (e) {
      console.error(`[${ev}]`, e);
      reply({ error: 'Sunucu hatası.' });
    }
  });
  const authOk = limiter(2, 8), commandOk = limiter(25, 50), resyncOk = limiter(0.5, 3);
  const current = () => manager.continents.get(socket.data.continentId);
  /** İstemci maç verisini baştan kuruyor: sıradaki yayın ona tam paket gitsin (snapshot.js) */
  const needFull = () => { socket.data.netSeq = 0; };

  on('auth', (payload, ack) => {
    if (!authOk()) return ack(TOO_FAST);
    needFull();
    const profile = dbStore.getOrCreateProfile(text(payload.token), text(payload.nickname));
    // Aynı bağlantıda başka hesaba geçildi: önceki hesap kopmuş sayılır, odada hep bağlı görünmesin
    if (socket.data.profile && socket.data.profile.token !== profile.token) {
      kopar();
      for (const r of [...socket.rooms]) if (r !== socket.id) socket.leave(r);
      socket.data.continentId = socket.data.playerId = socket.data.lobbyId = null;
    }
    socket.data.token = profile.token;
    socket.data.profile = profile;

    const active = manager.findActiveMatchForToken(profile.token);
    if (active) {
      const { continent, player } = active;
      continent.attachSocket(player, socket);
      const lobR = lobbies.current(profile.token);
      if (lobR) lobbies.join(profile, socket, { lobbyId: lobR.id }); // salon üyeliğini yeni socket'e taşı
      const init = continent.getInitPayload(player.id);
      socket.emit('continent:reconnect', { profile, ...init });
      return ack({ ok: true, reconnected: true, profile, ...init });
    }

    // Salonda ya da yer seçimindeydi → odaya geri al
    let lob = lobbies.current(profile.token);
    // Salon savaşta ama bu oyuncunun maçta yeri kalmamış (krallığı yıkıldı / seferden ayrıldı):
    // üyeliği bırak ki boş, haritasız bir ekranda kalmasın; ana ekrana düşer.
    if (lob && lob.state === 'running') {
      try { lobbies.leaveCurrent(profile.token); } catch (e) { console.error('[lobby] stale leave', e); }
      lob = null;
    }
    if (lob) {
      const r = lobbies.join(profile, socket, { lobbyId: lob.id });
      if (r.ok && lob.state === 'deploy' && lob.continent) {
        socket.emit('continent:init', { profile, lobbyId: lob.id, deploy: true, ...lob.continent.getInitPayload(null) });
      }
      if (r.ok) return ack({ ok: true, profile, lobby: r.lobby });
    }

    // Ana ekran: kimse otomatik kıtaya konmaz; arka plan için vitrin kıtası gösterilir
    const show = manager.getShowcase();
    socket.data.continentId = null;
    socket.data.pendingInvite = text(payload.inviteCode)?.slice(0, 8) || null;
    const init = show.getInitPayload(null);
    socket.emit('continent:init', { profile, showcase: true, ...init });
    ack({ ok: true, reconnected: false, profile, showcase: true });
  });

  // ---------------- Sunucu (lobi) olayları ----------------
  const lobbyGuard = (fn) => (payload, ack) => {
    const profile = socket.data.profile;
    if (!profile) return ack({ error: 'Önce giriş yapmalısın.' });
    if (!lobbies.allow(profile.token)) return ack(TOO_FAST);
    ack(fn(profile, payload) || { ok: true });
  };
  const inLobby = (profile) => lobbies.current(profile.token);

  on('lobby:subscribeList', lobbyGuard(() => {
    socket.join('lobby:browser');
    return { ok: true, list: lobbies.publicList(), durations: LOBBY_CFG.durations, deploySec: LOBBY_CFG.deploySec };
  }));
  on('lobby:unsubscribeList', lobbyGuard(() => { socket.leave('lobby:browser'); return { ok: true }; }));
  on('lobby:create', lobbyGuard((profile, p) => lobbies.create(profile, socket, p)));
  on('lobby:join', lobbyGuard((profile, p) => lobbies.join(profile, socket, {
    lobbyId: typeof p.lobbyId === 'string' ? p.lobbyId.slice(0, 24) : null,
    inviteCode: typeof p.inviteCode === 'string' ? p.inviteCode.slice(0, 8) : null,
  })));
  // Aylık global sıralama (sayfalı). Ay değişince tablo kendiliğinden yeni aya geçer; eski aylar geri gezilebilir.
  on('leaderboard:monthly', lobbyGuard((profile, p) => ({
    ok: true,
    ...dbStore.getMonthlyLeaderboard({
      month: typeof p.month === 'string' ? p.month.slice(0, 7) : null,
      page: p.page, pageSize: p.pageSize, token: profile.token,
    }),
  })));
  // Hazine: sandıklar, günlük görevler ve görünümler (maç içi güç vermez)
  const treasury = (fn) => lobbyGuard((profile, p) => {
    const r = fn ? fn(profile.token, p) : { ok: true };
    return r.error ? r : { ...r, treasury: dbStore.getTreasury(profile.token) };
  });
  on('treasury:get', treasury(null));
  on('treasury:openChest', treasury((token, p) => dbStore.openChest(token, String(p.id || ''))));
  on('treasury:claimQuest', treasury((token, p) => dbStore.claimQuest(token, String(p.id || ''))));
  on('treasury:buy', treasury((token, p) => dbStore.buyCosmetic(token, String(p.id || ''))));
  on('treasury:equip', treasury((token, p) => dbStore.equipCosmetic(token, String(p.id || ''))));
  on('lobby:quickPlay', lobbyGuard((profile, p) => lobbies.quickPlay(profile, socket, { map: p?.map })));
  on('lobby:leave', lobbyGuard((profile) => lobbies.leaveCurrent(profile.token, socket)));
  on('lobby:ready', lobbyGuard((profile, p) => inLobby(profile)?.setReady(profile.token, !!p.ready) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:kick', lobbyGuard((profile, p) => inLobby(profile)?.kick(profile.token, String(p.memberId || '')) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:updateSettings', lobbyGuard((profile, p) => inLobby(profile)?.updateSettings(profile.token, p) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:pickSlot', lobbyGuard((profile, p) => inLobby(profile)?.pickSlot(profile.token, p.slotIndex, !!p.lock) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:lockSlot', lobbyGuard((profile) => inLobby(profile)?.lockSlot(profile.token) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:returnToLobby', lobbyGuard((profile) => inLobby(profile)?.returnToLobby(profile.token) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:say', lobbyGuard((profile, p) => inLobby(profile)?.say(profile.token, p.text) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:chatLog', lobbyGuard((profile) => inLobby(profile)?.chatLog(profile.token) || { error: 'Bir sunucuda değilsin.' }));
  on('lobby:activity', () => {
    const profile = socket.data.profile;
    const l = profile && lobbies.current(profile.token);
    if (l && l.hostToken === profile.token) l.touchHost();
  });

  on('continent:claimSlot', (payload, ack) => {
    const profile = socket.data.profile;
    const continent = current();
    if (!profile || !continent) return ack({ error: 'Önce kıtaya bağlanmalısın.' });
    if (!commandOk()) return ack(TOO_FAST);
    const res = continent.claimSlot({
      socket,
      profile,
      slotIndex: payload.slotIndex,
      quick: !!payload.quick,
      friendToken: text(payload.friendToken) || null,
    });
    if (res.error) return ack(res);
    needFull();
    ack({ ...res, init: continent.getInitPayload(res.playerId) });
  });

  // Krallık komutları: olay → BlitzContinent yöntemi (oyuncu, yük) => yanıt
  const COMMANDS = {
    buildBatch: 'handleBuildBatch', buildCamp: 'handleBuildCamp', upgradeCell: 'handleUpgradeCell',
    removeCell: 'handleRemoveCell', removeBatch: 'handleRemoveBatch', upgradeCastle: 'handleUpgradeCastle',
    setStance: 'handleSetStance', setRallyPoint: 'handleSetRallyPoint', buyBanner: 'handleBuyBanner', placeTrap: 'handlePlaceTrap',
    reformUnits: 'handleReformUnits', moveRegiment: 'handleMoveRegiment', commandUnits: 'handleCommandUnits',
    stopUnits: 'handleStopUnits', assignSquad: 'handleAssignSquad', heroAbility: 'handleHeroAbility',
    proposeAlliance: 'handleProposeAlliance', respondAlliance: 'handleRespondAlliance', breakAlliance: 'handleBreakAlliance',
  };
  for (const [ev, method] of Object.entries(COMMANDS)) {
    on(`continent:${ev}`, (payload, ack) => {
      const c = current(), pid = socket.data.playerId;
      if (!c || !pid) return ack(NO_KINGDOM);
      if (!commandOk()) return ack(TOO_FAST);
      // Komutanı başka sekme sürüyorsa onun yeteneğini bu sekme kullanamaz
      if (ev === 'heroAbility' && !drives(c, pid)) return ack({ error: 'Komutanını başka bir sekmede yönetiyorsun.' });
      ack(c[method](pid, payload));
    });
  }

  // Komutan gözü (birinci şahıs). Girdi akışı saniyede ~20 pakettir: fazlası sessizce düşer
  const inputOk = limiter(30, 15), attackOk = limiter(8, 6), possessOk = limiter(4, 6), orderOk = limiter(8, 8);
  // Aynı hesap iki sekmede açıksa komutanı yalnız son bağlanan sürer
  const isOwner = (c) => c?.players.get(socket.data.playerId)?.socketId === socket.id;
  const heroCtx = () => { const c = current(); return isOwner(c) ? c : null; };
  const drives = (c, pid) => {
    if (isOwner(c)) return true;
    for (const u of c.fpHeroes) if (u.ownerId === pid && u.ctl) return false;
    return true;
  };
  on('continent:possess', (payload, ack) => {
    const c = heroCtx(), want = !!payload.on;
    if (!c) return ack(NO_KINGDOM);
    if (want && !possessOk()) return ack(TOO_FAST);   // bırakma hiç sınırlanmaz
    ack(c.handlePossess(socket.data.playerId, { on: want }));
  });
  on('continent:heroInput', (payload) => {
    const c = inputOk() && heroCtx();
    if (c) c.handleHeroInput(socket.data.playerId, payload);
  });
  on('continent:heroAttack', (payload, ack) => {
    const c = heroCtx();
    if (!c) return ack(NO_KINGDOM);
    if (!attackOk()) return ack({ error: 'Çok hızlı.' });
    ack(c.handleHeroAttack(socket.data.playerId, payload));
  });
  on('continent:heroOrder', (payload, ack) => {
    const c = heroCtx();
    if (!c) return ack(NO_KINGDOM);
    if (!orderOk()) return ack(TOO_FAST);
    ack(c.handleHeroOrder(socket.data.playerId, payload));
  });

  // Fark paketinin tabanını kaçıran istemci tam paket ister (client/js/netState.js)
  on('continent:resync', () => {
    if (!resyncOk()) return;
    needFull();
    const c = current();
    if (c) c.hasBurst = true;                         // sıradaki tikte gitsin
  });

  on('continent:claimReward', (_payload, ack) => {
    const c = current(), pid = socket.data.playerId;
    if (!c || !pid) return ack(NO_KINGDOM);
    ack(c.claimEarlyReward?.(pid) || { error: 'Ödüller maç bitince verilir.' });
  });

  // Bu bağlantının açtığı kıta: kimse yerleşmeden bırakılırsa silinir (saati işlemez, kendiliğinden hiç bitmez)
  let acilanKita = null;
  const bosKitayiSil = () => {
    if (acilanKita && ![...acilanKita.players.values()].some((p) => !p.isBot)) manager.disposeContinent(acilanKita);
    acilanKita = null;
  };

  // Eski akış (lobi öncesi): yalnız lobiye bağlı olmayan oyuncular için korunur
  on('continent:newContinent', (_payload, ack) => {
    if (socket.data.profile && lobbies.current(socket.data.profile.token)) return ack({ error: 'Önce sunucudan ayrılmalısın.' });
    const profile = socket.data.profile;
    if (!profile) return ack({ error: 'Profil bulunamadı.' });
    if (!authOk()) return ack(TOO_FAST);
    if (manager.findActiveMatchForToken(profile.token)) return ack({ error: 'Önce bulunduğun seferden ayrılmalısın.' });
    needFull();
    bosKitayiSil();
    if (socket.data.continentId) {
      const old = manager.continents.get(socket.data.continentId);
      if (old) socket.leave(old.roomName);
    }
    const next = manager.createContinent({ league: profile.league });
    socket.join(next.roomName);
    acilanKita = next;
    socket.data.continentId = next.id;
    socket.data.playerId = null;
    const init = next.getInitPayload(null);
    socket.emit('continent:init', { profile, ...init });
    ack({ ok: true, ...init });
  });

  /** Komutanı süren sekme kapandı ama aynı oyuncunun başka sekmesi açık: krallık bota kalmasın, o sekme devralsın */
  const handOver = (c, pid, token) => {
    for (const s of io.sockets.sockets.values()) {
      if (s.id === socket.id || s.data.playerId !== pid || s.data.continentId !== c.id || s.data.profile?.token !== token) continue;
      const p = c.players.get(pid), lob = lobbies.current(token);
      if (!p || p.eliminatedAt || p.leftByChoice) return;
      if (lob) lobbies.join(s.data.profile, s, { lobbyId: lob.id });
      c.attachSocket(p, s);
      return;
    }
  };

  const kopar = () => {
    const token = socket.data.profile?.token, pid = socket.data.playerId, c = current();
    const owned = !!c && c.status !== 'ended' && isOwner(c);
    // Lobi, kıtadaki kopmayı da yönetir
    if (!(token && lobbies.onDisconnect(token, socket.id)) && owned) c.handleDisconnect(pid);
    if (owned && token) handOver(c, pid, token);
    bosKitayiSil();
  };
  socket.on('disconnect', kopar);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Kule İttifakı Blitz Kıta sunucusu (TIME_SCALE=${BLITZ_CONFIG.timeScale}x): http://localhost:${PORT}`);
  for (const r of mapPool.rapor()) console.log(r);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) {
        console.log(`  Telefondan (aynı Wi-Fi): http://${ni.address}:${PORT}`);
      }
    }
  }
});
