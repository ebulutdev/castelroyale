const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');
const { Room, CONFIG } = require('./game');

const app = express();
app.use(express.static(path.join(__dirname, '..', 'client')));

const server = http.createServer(app);
// Mobil uygulama (Capacitor) farklı origin'den bağlanacağı için CORS açık.
const io = new Server(server, { cors: { origin: '*' } });

const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPRSTUVYZ';

function makeCode() {
  let code;
  do {
    code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function joinRoom(socket, room, ack) {
  const team = room.addPlayer(socket.id);
  if (!team) return ack?.({ error: 'Oda dolu' });
  socket.join(room.code);
  socket.data.room = room.code;
  socket.data.team = team;
  ack?.({ ok: true, code: room.code, team, config: CONFIG });
}

function leaveRoom(socket) {
  const room = rooms.get(socket.data.room);
  if (!room) return;
  room.removePlayer(socket.data.team);
  socket.leave(room.code);
  socket.data.room = null;
  if (room.isEmpty()) {
    room.stop();
    rooms.delete(room.code);
  }
}

io.on('connection', (socket) => {
  // Hızlı eşleşme: bekleyen bir oda varsa ona, yoksa yeni odaya
  socket.on('quick', (_payload, ack) => {
    if (socket.data.room && rooms.has(socket.data.room)) {
      return ack?.({ ok: true, code: socket.data.room, team: socket.data.team, config: CONFIG });
    }
    let room = [...rooms.values()].find((r) => r.isOpen());
    if (!room) {
      room = new Room(makeCode(), io);
      rooms.set(room.code, room);
    }
    joinRoom(socket, room, ack);
  });

  socket.on('room:create', (_payload, ack) => {
    leaveRoom(socket);
    const room = new Room(makeCode(), io);
    rooms.set(room.code, room);
    joinRoom(socket, room, ack);
  });

  socket.on('room:join', (payload, ack) => {
    const code = String(payload?.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return ack?.({ error: 'Oda bulunamadı' });
    if (socket.data.room === code) return ack?.({ ok: true, code, team: socket.data.team, config: CONFIG });
    leaveRoom(socket);
    joinRoom(socket, room, ack);
  });

  socket.on('action', (a) => {
    const room = rooms.get(socket.data.room);
    room?.handleAction(socket.data.team, a);
  });

  socket.on('disconnect', () => leaveRoom(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Kule İttifakı sunucusu: http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) console.log(`  Telefondan (aynı Wi-Fi): http://${ni.address}:${PORT}`);
    }
  }
});
