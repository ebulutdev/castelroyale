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

test('Tek oyuncu hazır: 20 sn (test: kısa) sonra botlar oyuncu gibi katılır, hazır verir, 7 sn geri sayım; hazırdan çıkınca durur', async () => {
  const w = makeWorld();
  const saved = { ...LOBBY_CFG };
  Object.assign(LOBBY_CFG, { botJoinWaitMs: 60, botStaggerMs: 5, botStaggerJitterMs: 5, botReadyMs: 5, botReadyJitterMs: 5, countdownMs: 120 });
  try {
    const A = w.player('Hakan');
    w.lobbies.create(A.profile, A.s, { botFill: true, mapSize: 3, maxPlayers: 3, name: 'Bot testi' });
    const l = w.lobbies.current(A.profile.token);
    l.setReady(A.profile.token, true);
    assert.strictEqual(l.state, 'lobby', 'tek insan hazır ama diğer oyuncular beklenir');
    assert.ok(l.snapshot(A.profile.token).botsAt > 0, 'bekleme geri sayımı var');
    await wait(25);
    assert.strictEqual(l.members.size, 1, 'süre dolmadan bot yok');
    for (let i = 0; i < 200 && !(l.members.size === 3 && [...l.members.values()].every((m) => m.ready)); i++) await wait(10);          // yavaş makinede sayaçlar gecikir
    assert.strictEqual(l.members.size, 3, 'boş kıyılar dolduruldu');
    const names = [...l.members.values()].filter((m) => m.isBot).map((m) => m.nickname);
    assert.ok(names.length === 2 && new Set(names).size === 2 && names.every(Boolean));
    assert.ok([...l.members.values()].every((m) => m.ready), 'botlar hazır görünür');
    // istemciye giden anlık görüntüde bot ayrımı yok
    assert.ok(!JSON.stringify(l.snapshot(A.profile.token)).includes('isBot'));
    assert.ok(['countdown', 'deploy'].includes(l.state));
    if (l.state === 'countdown') {
      l.setReady(A.profile.token, false);
      assert.strictEqual(l.state, 'lobby', 'hazırdan çıkınca sayaç durdu');
    }
  } finally {
    Object.assign(LOBBY_CFG, saved);
  }
  w.done();
});

test('Botlar geldikten sonra boy değişir: sığmayan bot çıkar, kalan yeniden hazır verir, sefer başlayabilir', async () => {
  const w = makeWorld(), saved = { ...LOBBY_CFG };
  Object.assign(LOBBY_CFG, { botJoinWaitMs: 20, botStaggerMs: 2, botStaggerJitterMs: 2, botReadyMs: 5, botReadyJitterMs: 5, countdownMs: 5000 });
  try {
    const A = w.player('Boy'), t = A.profile.token;
    w.lobbies.create(A.profile, A.s, { botFill: true, mapSize: 6 });
    const l = w.lobbies.current(t), hazir = () => l._bots().length === l.settings.mapSize - 1 && l._bots().every((b) => b.ready), bekle = async () => { for (let i = 0; i < 60 && !hazir(); i++) await wait(10); };
    await bekle(); assert.ok(hazir(), '6 kişilik oda doldu');
    for (const n of [2, 8, 3]) {
      assert.ok(l.updateSettings(t, { mapSize: n }).ok, `${n} kişilik`);
      assert.ok(l.members.size <= n);
      await bekle(); assert.ok(hazir(), `${n} kişilikte botlar yeniden hazır`);
      assert.strictEqual(l.state, 'lobby', 'insan hazır değilken başlamaz');
    }
    l.setReady(t, true); await wait(1);
    for (let i = 0; i < 200 && l.state === 'lobby'; i++) await wait(10);
    assert.strictEqual(l.state, 'countdown');
  } finally { Object.assign(LOBBY_CFG, saved); w.done(); }
});

test('50 oda: odanın gösterdiği harita, arkasına giden kıta ve başlayan maçın haritası aynıdır; oda açıkken harita değişmez', () => {
  const w = makeWorld(), boylar = [2, 3, 6, 8], cikan = new Set();
  try {
    for (let i = 0; i < 50; i++) {
      const A = w.player(`Oda${i}`), n = boylar[i % 4], r = w.lobbies.create(A.profile, A.s, { mapSize: boylar[(i + 1) % 4], botFill: true });
      assert.ok(r.ok, r.error);
      const l = w.lobbies.current(A.profile.token), kita = () => A.last('lobby:kita');
      assert.strictEqual(kita().mapId, r.lobby.mapId, 'odaya girince kıta gelir');
      assert.ok(l.updateSettings(A.profile.token, { mapSize: n }).ok);
      const goster = l.summary(), gelen = A.s._got.filter((g) => g.ev === 'lobby:kita').length;
      assert.match(goster.mapId, new RegExp(`^m${n}[a-z]*$`));
      // Harita dışındaki ayarlar ve hazır onayı haritayı değiştirmez, kıta yeniden gönderilmez
      l.updateSettings(A.profile.token, { duration: 'short' }); l.updateSettings(A.profile.token, { name: 'Yeni ad' }); l.setReady(A.profile.token, true);
      assert.strictEqual(l.summary().mapId, goster.mapId);
      assert.strictEqual(A.s._got.filter((g) => g.ev === 'lobby:kita').length, gelen);
      l.state = 'countdown'; l._enterDeploy();
      const c = l.continent.continent, init = A.last('continent:init').continent;
      for (const [ad, x] of [['arka plan', kita().continent], ['maç', c], ['istemciye giden', init]]) {
        assert.strictEqual(x.mapId, goster.mapId, ad);
        assert.strictEqual(x.seed, l.map.seed, ad);
        assert.deepStrictEqual(x.spawnZoneIds, c.spawnZoneIds, ad);
      }
      assert.strictEqual(kita().continent.zones.length, c.zones.length);
      cikan.add(goster.mapId);
      w.lobbies.remove(l);
    }
    assert.ok(boylar.every((n) => cikan.has(`m${n}`) || [...cikan].some((id) => id.startsWith(`m${n}`))));
  } finally { w.done(); }
});

test('Aylık sıralama: maç ödülü aylık puana yazılır, çift sayılmaz, sayfalanır, token sızmaz', () => {
  const { createDb } = require('../db');
  const d = createDb(':memory:');
  for (let i = 0; i < 12; i++) d.getOrCreateProfile(`tk${i}`, `Oyuncu${i}`);
  for (let i = 0; i < 12; i++) d.claimMatchReward({ matchId: `m${i}`, token: `tk${i}`, rank: i === 5 ? 1 : 4, trophyDelta: i === 5 ? 30 : 12, goldDelta: 10 });
  d.claimMatchReward({ matchId: 'm5', token: 'tk5', rank: 1, trophyDelta: 30, goldDelta: 10 }); // aynı maç tekrar → sayılmaz
  const p1 = d.getMonthlyLeaderboard({ page: 1, pageSize: 10, token: 'tk3' });
  assert.strictEqual(p1.total, 12);
  assert.strictEqual(p1.pages, 2);
  assert.strictEqual(p1.rows[0].nickname, 'Oyuncu5');
  assert.strictEqual(p1.rows[0].points, 30);
  assert.strictEqual(p1.rows[0].wins, 1);
  assert.ok(p1.me && p1.me.points === 12);
  assert.ok(!JSON.stringify(p1).includes('tk5'), 'başkalarının token\'ı sızmamalı');
  assert.ok(d.getMonthlyLeaderboard({ page: 2, pageSize: 10 }).rows.length === 2);
  assert.strictEqual(d.getMonthlyLeaderboard({ month: '2001-01' }).total, 0, 'eski ay boş');
  d.close?.();
});

test('maçta kopup dönmeyen oyuncu, maç bitince odadan düşer ve oda yeniden başlayabilir', async () => {
  const w = makeWorld();
  const A = w.player('Kalan'), B = w.player('Kopan');
  w.lobbies.create(A.profile, A.s, { duration: 'short', botFill: true });
  const l = w.lobbies.current(A.profile.token), a = A.profile.token, b = B.profile.token;
  assert.ok(w.lobbies.join(B.profile, B.s, { lobbyId: l.id }).ok);
  l.setReady(a, true); l.setReady(b, true);
  for (let i = 0; i < 100 && l.state !== 'running'; i++) { if (l.state === 'deploy') { l.pickSlot(a, 0, true); l.pickSlot(b, 1, true); } await wait(10); }
  assert.strictEqual(l.state, 'running');
  w.lobbies.onDisconnect(b, B.s.id);
  await wait(LOBBY_CFG.memberGraceMs + 40);
  assert.ok(l.members.has(b), 'maç sürerken yeri durur, geri dönebilir');
  const c = l.continent; c.elapsed = c.cfg.matchDur; c._tick();
  assert.ok(l.returnToLobby(a).ok);
  await wait(LOBBY_CFG.memberGraceMs + 40);
  assert.ok(!l.members.has(b), 'hayalet kalmadı');
  l._spawnBots(false); l.setReady(a, true);
  assert.strictEqual(l.state, 'countdown');
  w.done();
});
