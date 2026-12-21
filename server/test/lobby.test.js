// Lobi uçtan uca mantık testi (sahte socket.io): node --test server/test/
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager } = require('../blitz');
const { LobbyManager, LOBBY_CFG } = require('../lobby');

Object.assign(LOBBY_CFG, {
  countdownMs: 40, systemAutoStartMs: 120, deployEarlyLockMs: 30, deployEarlyPickMs: 80,
  hostAfkWarnMs: 60, hostAfkTransferMs: 120, memberGraceMs: 80, hostGraceMs: 50, listThrottleMs: 30,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makeWorld() {
  const sockets = new Map();
  const sent = [];
  const io = {
    sockets: { sockets },
    to(room) { return { emit(ev, d) { sent.push({ room, ev, d }); const s = sockets.get(room); s?._got.push({ ev, d }); } }; },
    emit() {},
  };
  const db = { claimMatchReward: () => ({ profile: null }) };
  const blitz = new BlitzManager(io, db);
  const lobbies = new LobbyManager(io, blitz);
  let n = 0;
  const player = (nick) => {
    const id = `s${++n}`;
    const s = { id, data: {}, rooms: new Set(), _got: [], join(r) { this.rooms.add(r); }, leave(r) { this.rooms.delete(r); }, emit(ev, d) { this._got.push({ ev, d }); } };
    sockets.set(id, s);
    const profile = { token: `tok_${nick}_${'x'.repeat(20)}`, nickname: nick, color_hex: null, trophies: 0 };
    s.data.profile = profile;
    return { s, profile, last: (ev) => [...s._got].reverse().find((g) => g.ev === ev)?.d };
  };
  return { io, blitz, lobbies, player, sent, done: () => { lobbies.shutdown(); for (const c of blitz.continents.values()) c.destroy(); } };
}

test('kur → katıl → hazır → yer seç/kilitle → erken başla → bitir → salona dön', async () => {
  const w = makeWorld();
  const A = w.player('Ayla'); const B = w.player('Baran');
  const r = w.lobbies.create(A.profile, A.s, { name: '<b>Kale</b>', duration: 'short', botFill: true, maxPlayers: 4 });
  assert.ok(r.ok); assert.strictEqual(r.lobby.name, 'bKale/b'); assert.ok(r.lobby.youAreHost);
  const l = w.lobbies.current(A.profile.token);
  assert.ok(w.lobbies.join(B.profile, B.s, { inviteCode: l.inviteCode.toLowerCase() }).ok);
  l.setReady(B.profile.token, true);
  assert.strictEqual(l.state, 'lobby');
  // ayar değişince onaylar sıfırlanır
  l.updateSettings(A.profile.token, { duration: 'long' });
  assert.strictEqual(l.members.get(B.profile.token).ready, false);
  assert.ok(l.updateSettings(B.profile.token, { duration: 'short' }).error);
  l.updateSettings(A.profile.token, { duration: 'short' });
  l.setReady(A.profile.token, true); l.setReady(B.profile.token, true);
  assert.strictEqual(l.state, 'countdown');
  await wait(60);
  assert.strictEqual(l.state, 'deploy');
  assert.strictEqual(l.continent.cfg.matchDur, 480);
  assert.strictEqual(l.continent.cfg.tempo, 1.35);
  assert.ok(A.last('continent:init')?.deploy);
  // aynı kıyı çakışması
  assert.ok(l.pickSlot(A.profile.token, 3).ok);
  assert.match(l.pickSlot(B.profile.token, 3).error, /alındı/);
  assert.ok(l.pickSlot(B.profile.token, 5, true).ok);
  assert.ok(l.lockSlot(A.profile.token).ok);
  assert.ok(l.endsAt - Date.now() <= LOBBY_CFG.deployEarlyLockMs + 5, 'herkes kilitledi → sayaç kısaldı');
  await wait(60);
  assert.strictEqual(l.state, 'running');
  const c = l.continent;
  assert.strictEqual(c.status, 'running');
  assert.strictEqual(c.players.size, 6, 'eski maxPlayers:4 → 6 kişilik harita: 2 oyuncu + 4 bot');
  assert.strictEqual(c.continent.mapId, 'm6');
  assert.strictEqual(c.slots[3], c.tokenToPlayerId.get(A.profile.token));
  assert.ok(A.last('continent:init')?.myPlayerId);
  // maç sonu
  c.elapsed = c.cfg.matchDur; c._tick();
  assert.strictEqual(l.state, 'ended');
  assert.ok([...l.members.values()].every((m) => m.inResults && !m.ready));
  const cid = c.id;
  assert.ok(l.returnToLobby(B.profile.token).ok);
  assert.strictEqual(l.state, 'lobby');
  assert.strictEqual(l.continent, null);
  assert.ok(!w.blitz.continents.has(cid), 'eski kıta bellekten silindi');
  assert.strictEqual(c._timer, null);
  const snap = l.snapshot(B.profile.token);
  assert.ok(snap.members.find((m) => !m.isYou).inResults, 'A hâlâ sonuç ekranında');
  w.done();
});

test('Hızlı Sefer: oda yoksa sistem odası kurar, otomatik hazır, 30 sn sonra botlarla başlar', async () => {
  const w = makeWorld();
  const A = w.player('Can'); const B = w.player('Deniz');
  const r = w.lobbies.quickPlay(A.profile, A.s);
  assert.ok(r.ok); assert.ok(r.lobby.system);
  const l = w.lobbies.current(A.profile.token);
  assert.strictEqual(l.state, 'lobby', 'sistem odası hemen başlamaz');
  const r2 = w.lobbies.quickPlay(B.profile, B.s);
  assert.strictEqual(w.lobbies.current(B.profile.token), l, 'aynı odaya katıldı');
  assert.ok(l.members.get(B.profile.token).ready);
  assert.ok(l.kick(A.profile.token, l.members.get(B.profile.token).memberId).error);
  await wait(200);
  assert.strictEqual(l.state, 'deploy');
  await wait(10);
  l._finishDeploy(); // süre dolmuş gibi: seçmeyenlere otomatik kıyı
  assert.strictEqual(l.state, 'running');
  const sa = l.members.get(A.profile.token).slotIndex; const sb = l.members.get(B.profile.token).slotIndex;
  assert.ok(sa !== null && sb !== null && sa !== sb);
  w.done();
});

test('Atma, yasak, AFK sahip devri, liste filtresi', async () => {
  const w = makeWorld();
  const A = w.player('Ece'); const B = w.player('Fırat'); const C = w.player('Gül');
  w.lobbies.create(A.profile, A.s, { botFill: false });
  const l = w.lobbies.current(A.profile.token);
  w.lobbies.join(B.profile, B.s, { lobbyId: l.id });
  w.lobbies.join(C.profile, C.s, { lobbyId: l.id });
  assert.ok(l.kick(B.profile.token, l.members.get(C.profile.token).memberId).error, 'sahip olmayan atamaz');
  assert.ok(l.kick(A.profile.token, l.members.get(C.profile.token).memberId).ok);
  assert.ok(C.last('lobby:kicked'));
  assert.match(w.lobbies.join(C.profile, C.s, { lobbyId: l.id }).error, /atıldın/);
  // listede görünür
  assert.strictEqual(w.lobbies.publicList().length, 1);
  // AFK: B hazır, sahip A hareketsiz
  l.setReady(B.profile.token, true);
  l._hostIdleSince = Date.now() - 1000;
  l.tickAfk(Date.now()); // _afkSince başlar
  l.tickAfk(Date.now() + 70); assert.ok(l._afkWarned);
  l.tickAfk(Date.now() + 130);
  assert.strictEqual(l.hostToken, B.profile.token, 'sahiplik hazır olan B\'ye geçti');
  // sahip ayrılınca devir + boş oda silinir
  w.lobbies.leaveCurrent(B.profile.token);
  assert.strictEqual(l.hostToken, A.profile.token);
  w.lobbies.leaveCurrent(A.profile.token);
  await wait(10);
  assert.strictEqual(w.lobbies.publicList().length, 0);
  w.done();
});

test('Salon kopması: hazır düşer, süre dolunca üye çıkarılır; aynı token geri dönebilir', async () => {
  const w = makeWorld();
  const A = w.player('Hale'); const B = w.player('Işık');
  w.lobbies.create(A.profile, A.s, {});
  const l = w.lobbies.current(A.profile.token);
  w.lobbies.join(B.profile, B.s, { lobbyId: l.id });
  l.setReady(B.profile.token, true);
  w.lobbies.onDisconnect(B.profile.token, B.s.id);
  assert.strictEqual(l.members.get(B.profile.token).ready, false);
  // eski sekmenin kopması yeni sekmeyi etkilemez
  w.lobbies.join(B.profile, { ...B.s, id: 'yeni', join() {}, leave() {} }, { lobbyId: l.id });
  w.lobbies.onDisconnect(B.profile.token, B.s.id);
  assert.strictEqual(l.members.get(B.profile.token).connected, true);
  w.lobbies.onDisconnect(B.profile.token, 'yeni');
  await wait(120);
  assert.ok(!l.members.has(B.profile.token), 'süre dolunca çıkarıldı');
  w.done();
});
