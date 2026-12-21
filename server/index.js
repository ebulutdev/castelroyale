// Kule İttifakı — Yatay 12 Dk Çok Oyunculu Kıta Sunucusu (Express + Socket.io + node:sqlite WAL)
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');
const { createDb } = require('./db');
const { BlitzManager, BLITZ_CONFIG } = require('./blitz');

const app = express();
app.use(express.static(path.join(__dirname, '..', 'client')));

const dbStore = createDb();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const manager = new BlitzManager(io, dbStore);

app.get('/api/continents', (_req, res) => {
  res.json({ continents: manager.listOpenSummary(), timeScale: BLITZ_CONFIG.timeScale });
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
      const init = continent.getInitPayload(player.id);
      socket.emit('continent:reconnect', { profile, ...init });
      return ack?.({ ok: true, reconnected: true, profile, ...init });
    }

    const continent = manager.findOrCreateOpenContinent({
      inviteCode: payload?.inviteCode,
      league: profile.league,
    });
    socket.join(continent.roomName);
    socket.data.continentId = continent.id;
    socket.data.inviteCode = payload?.inviteCode || null;

    const init = continent.getInitPayload(null);
    socket.emit('continent:init', { profile, ...init });
    ack?.({ ok: true, reconnected: false, profile, ...init });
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
    ack?.(continent.claimEarlyReward(pid));
  });

  socket.on('continent:newContinent', (_payload, ack) => {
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
    const continent = manager.continents.get(socket.data.continentId);
    const pid = socket.data.playerId;
    if (continent && pid) continent.handleDisconnect(pid);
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
