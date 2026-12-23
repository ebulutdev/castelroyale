// Kule İttifakı — Yatay 12 Dk Çok Oyunculu Kıta Sunucusu (Express + Socket.io + node:sqlite WAL)
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');
const { createDb } = require('./db');
const { BlitzManager, BLITZ_CONFIG } = require('./blitz');
const { LobbyManager, LOBBY_CFG } = require('./lobby');

const app = express();
app.use(express.static(path.join(__dirname, '..', 'client')));

const dbStore = createDb();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const manager = new BlitzManager(io, dbStore);
const lobbies = new LobbyManager(io, manager);

app.get('/api/lobbies', (_req, res) => {
  res.json({ lobbies: lobbies.publicList(), timeScale: BLITZ_CONFIG.timeScale });
});

io.on('connection', (socket) => {
  socket.on('auth', (payload, ack) => {
    const profile = dbStore.getOrCreateProfile(payload?.token, payload?.nickname);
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
      return ack?.({ ok: true, reconnected: true, profile, ...init });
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
      if (r.ok) return ack?.({ ok: true, profile, lobby: r.lobby });
    }

    // Ana ekran: kimse otomatik kıtaya konmaz; arka plan için vitrin kıtası gösterilir
    const show = manager.getShowcase();
    socket.data.continentId = null;
    socket.data.pendingInvite = payload?.inviteCode ? String(payload.inviteCode).slice(0, 8) : null;
    const init = show.getInitPayload(null);
    socket.emit('continent:init', { profile, showcase: true, ...init });
    ack?.({ ok: true, reconnected: false, profile, showcase: true });
  });

  // ---------------- Sunucu (lobi) olayları ----------------
  const lobbyGuard = (fn) => (payload, ack) => {
    const profile = socket.data.profile;
    if (!profile) return ack?.({ error: 'Önce giriş yapmalısın.' });
    if (!lobbies.allow(profile.token)) return ack?.({ error: 'Çok hızlı işlem yapıyorsun, biraz bekle.' });
    try {
      const r = fn(profile, (payload && typeof payload === 'object') ? payload : {});
      ack?.(r || { ok: true });
    } catch (e) {
      console.error('[lobby]', e);
      ack?.({ error: 'Sunucu hatası.' });
    }
  };
  const inLobby = (profile) => lobbies.current(profile.token);

  socket.on('lobby:subscribeList', lobbyGuard(() => {
    socket.join('lobby:browser');
    return { ok: true, list: lobbies.publicList(), durations: LOBBY_CFG.durations, deploySec: LOBBY_CFG.deploySec };
  }));
  socket.on('lobby:unsubscribeList', lobbyGuard(() => { socket.leave('lobby:browser'); return { ok: true }; }));
  socket.on('lobby:create', lobbyGuard((profile, p) => lobbies.create(profile, socket, p)));
  socket.on('lobby:join', lobbyGuard((profile, p) => lobbies.join(profile, socket, {
    lobbyId: typeof p.lobbyId === 'string' ? p.lobbyId.slice(0, 24) : null,
    inviteCode: typeof p.inviteCode === 'string' ? p.inviteCode.slice(0, 8) : null,
  })));
  // Aylık global sıralama (sayfalı). Ay değişince tablo kendiliğinden yeni aya geçer; eski aylar geri gezilebilir.
  socket.on('leaderboard:monthly', lobbyGuard((profile, p) => ({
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
  socket.on('treasury:get', treasury(null));
  socket.on('treasury:openChest', treasury((token, p) => dbStore.openChest(token, String(p.id || ''))));
  socket.on('treasury:claimQuest', treasury((token, p) => dbStore.claimQuest(token, String(p.id || ''))));
  socket.on('treasury:buy', treasury((token, p) => dbStore.buyCosmetic(token, String(p.id || ''))));
  socket.on('treasury:equip', treasury((token, p) => dbStore.equipCosmetic(token, String(p.id || ''))));
  socket.on('lobby:quickPlay', lobbyGuard((profile) => lobbies.quickPlay(profile, socket)));
  socket.on('lobby:leave', lobbyGuard((profile) => lobbies.leaveCurrent(profile.token, socket)));
  socket.on('lobby:ready', lobbyGuard((profile, p) => inLobby(profile)?.setReady(profile.token, !!p.ready) || { error: 'Bir sunucuda değilsin.' }));
  socket.on('lobby:kick', lobbyGuard((profile, p) => inLobby(profile)?.kick(profile.token, String(p.memberId || '')) || { error: 'Bir sunucuda değilsin.' }));
  socket.on('lobby:updateSettings', lobbyGuard((profile, p) => inLobby(profile)?.updateSettings(profile.token, p) || { error: 'Bir sunucuda değilsin.' }));
  socket.on('lobby:pickSlot', lobbyGuard((profile, p) => inLobby(profile)?.pickSlot(profile.token, p.slotIndex, !!p.lock) || { error: 'Bir sunucuda değilsin.' }));
  socket.on('lobby:lockSlot', lobbyGuard((profile) => inLobby(profile)?.lockSlot(profile.token) || { error: 'Bir sunucuda değilsin.' }));
  socket.on('lobby:returnToLobby', lobbyGuard((profile) => inLobby(profile)?.returnToLobby(profile.token) || { error: 'Bir sunucuda değilsin.' }));
  socket.on('lobby:activity', () => {
    const profile = socket.data.profile;
    const l = profile && lobbies.current(profile.token);
    if (l && l.hostToken === profile.token) l.touchHost();
  });

  socket.on('continent:claimSlot', (payload, ack) => {
    const profile = socket.data.profile;
    const continent = manager.continents.get(socket.data.continentId);
    if (!profile || !continent) return ack?.({ error: 'Önce kıtaya bağlanmalısın.' });
    const res = continent.claimSlot({
      socket,
      profile,
      slotIndex: payload?.slotIndex,
      quick: !!payload?.quick,
      friendToken: payload?.friendToken || null,
    });
    if (res.error) return ack?.(res);
    ack?.({ ...res, init: continent.getInitPayload(res.playerId) });
  });

  socket.on('continent:buildBatch', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleBuildBatch(pid, payload || {}));
  });

  socket.on('continent:buildCamp', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleBuildCamp(pid, payload || {}));
  });

  socket.on('continent:upgradeCell', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleUpgradeCell(pid, payload || {}));
  });

  socket.on('continent:removeCell', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleRemoveCell(pid, payload || {}));
  });

  socket.on('continent:removeBatch', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleRemoveBatch(pid, payload || {}));
  });

  socket.on('continent:upgradeCastle', (_payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleUpgradeCastle(pid));
  });

  socket.on('continent:setStance', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleSetStance(pid, payload || {}));
  });

  socket.on('continent:heroAbility', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleHeroAbility(pid, payload || {}));
  });

  // Komutan gözü (birinci şahıs). Girdi akışı saniyede ~20 pakettir: fazlası sessizce düşer (jeton kovası).
  const limiter = (perSec, burst) => {
    let left = burst, at = Date.now();
    return () => {
      const now = Date.now();
      left = Math.min(burst, left + ((now - at) / 1000) * perSec); at = now;
      return left >= 1 ? (left -= 1, true) : false;
    };
  };
  const inputOk = limiter(30, 15), attackOk = limiter(8, 6), possessOk = limiter(4, 6), orderOk = limiter(8, 8);
  const heroCtx = () => {
    const continent = manager.continents.get(socket.data.continentId);
    // Aynı hesap iki sekmede açıksa komutanı yalnız son bağlanan sürer
    return continent?.players.get(socket.data.playerId)?.socketId === socket.id ? continent : null;
  };
  socket.on('continent:possess', (payload, ack) => {
    const c = heroCtx(), on = !!payload?.on;
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!c) return reply({ error: 'Aktif krallık bulunamadı.' });
    if (on && !possessOk()) return reply({ error: 'Çok hızlı işlem yapıyorsun, biraz bekle.' }); // bırakma hiç sınırlanmaz
    reply(c.handlePossess(socket.data.playerId, { on }));
  });
  socket.on('continent:heroInput', (payload) => {
    const c = inputOk() && heroCtx();
    if (c) c.handleHeroInput(socket.data.playerId, payload && typeof payload === 'object' ? payload : {});
  });
  socket.on('continent:heroAttack', (payload, ack) => {
    const c = heroCtx();
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!c) return reply({ error: 'Aktif krallık bulunamadı.' });
    if (!attackOk()) return reply({ error: 'Çok hızlı.' });
    reply(c.handleHeroAttack(socket.data.playerId, payload && typeof payload === 'object' ? payload : {}));
  });
  socket.on('continent:heroOrder', (payload, ack) => {
    const c = heroCtx();
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!c) return reply({ error: 'Aktif krallık bulunamadı.' });
    if (!orderOk()) return reply({ error: 'Çok hızlı emir veriyorsun.' });
    reply(c.handleHeroOrder(socket.data.playerId, payload && typeof payload === 'object' ? payload : {}));
  });

  socket.on('continent:setRallyPoint', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleSetRallyPoint(pid, payload || {}));
  });

  socket.on('continent:buyBanner', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleBuyBanner(pid, payload || {}));
  });

  socket.on('continent:placeTrap', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handlePlaceTrap(pid, payload || {}));
  });

  socket.on('continent:reformUnits', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleReformUnits(pid, payload || {}));
  });

  socket.on('continent:moveRegiment', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleMoveRegiment(pid, payload || {}));
  });

  socket.on('continent:commandUnits', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleCommandUnits(pid, payload || {}));
  });

  socket.on('continent:stopUnits', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleStopUnits(pid, payload || {}));
  });

  socket.on('continent:assignSquad', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleAssignSquad(pid, payload || {}));
  });

  socket.on('continent:proposeAlliance', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleProposeAlliance(pid, payload || {}));
  });

  socket.on('continent:respondAlliance', (payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleRespondAlliance(pid, payload || {}));
  });

  socket.on('continent:breakAlliance', (_payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.handleBreakAlliance(pid));
  });

  socket.on('continent:claimReward', (_payload, ack) => {
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (!continent || !pid) return ack?.({ error: 'Aktif krallık bulunamadı.' });
    ack?.(continent.claimEarlyReward?.(pid) || { error: 'Ödüller maç bitince verilir.' });
  });

  // Eski akış (lobi öncesi): yalnız lobiye bağlı olmayan oyuncular için korunur
  socket.on('continent:newContinent', (_payload, ack) => {
    if (socket.data.profile && lobbies.current(socket.data.profile.token)) return ack?.({ error: 'Önce sunucudan ayrılmalısın.' });
    const profile = socket.data.profile;
    if (!profile) return ack?.({ error: 'Profil bulunamadı.' });
    if (socket.data.continentId) {
      const old = manager.continents.get(socket.data.continentId);
      if (old) socket.leave(old.roomName);
    }
    const next = manager.createContinent({ league: profile.league });
    socket.join(next.roomName);
    socket.data.continentId = next.id;
    socket.data.playerId = null;
    const init = next.getInitPayload(null);
    socket.emit('continent:init', { profile, ...init });
    ack?.({ ok: true, ...init });
  });

  socket.on('disconnect', () => {
    const token = socket.data.profile?.token;
    if (token && lobbies.onDisconnect(token, socket.id)) return; // lobi, kıtadaki kopmayı da yönetir
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (continent?.players.get(pid)?.socketId === socket.id) continent.handleDisconnect(pid);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Kule İttifakı Blitz Kıta sunucusu (TIME_SCALE=${BLITZ_CONFIG.timeScale}x): http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) {
        console.log(`  Telefondan (aynı Wi-Fi): http://${ni.address}:${PORT}`);
      }
    }
  }
});
