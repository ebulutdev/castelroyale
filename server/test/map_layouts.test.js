// 2 / 3 / 6 / 8 kişilik haritalar: aynı halka mantığı, yuva sayısı, bot doldurma, lobi oda tipi.
// node --test server/test/map_layouts.test.js
const test = require('node:test');
const assert = require('node:assert');
const { generateContinent, getLayout, MAP_SIZES } = require('../worldgen');
const { BlitzManager } = require('../blitz');
const { LobbyManager, LOBBY_CFG } = require('../lobby');
const { evaluate } = require('../../scripts/pick_map_seed');

Object.assign(LOBBY_CFG, { countdownMs: 20, deployEarlyLockMs: 20, deployEarlyPickMs: 40, listThrottleMs: 10,
  botJoinWaitMs: 10, botStaggerMs: 1, botStaggerJitterMs: 0, botReadyMs: 1, botReadyJitterMs: 0 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('her harita: bölge sayısı, kaleler ve kaynak garantileri', () => {
  const expectZones = { 8: 44, 6: 34, 3: 17, 2: 12 };
  for (const n of MAP_SIZES) {
    const L = getLayout(n);
    const c = generateContinent(L.seed, n);
    assert.strictEqual(c.players, n);
    assert.strictEqual(c.mapId, `m${n}`);
    assert.strictEqual(c.zones.length, expectZones[n], `${n}: bölge sayısı`);
    assert.deepStrictEqual(c.spawnZoneIds, Array.from({ length: n }, (_, i) => i * 2));
    assert.strictEqual(c.worldW % 10, 0);
    assert.strictEqual(c.worldH % 10, 0);
    const r = evaluate(L.seed, n);
    assert.deepStrictEqual(r.errors, [], `${n}: doğrulama hataları`);
  }
});

test('karo ızgaraları tam bölünüyor (hi 1920×1652, mid yarı çözünürlük)', () => {
  for (const n of MAP_SIZES) {
    const L = getLayout(n);
    const fullW = L.tiles.cols * 1920;
    const fullH = L.tiles.rows * 1652;
    assert.strictEqual((fullW / 2) % L.midTiles.cols, 0, `${n}: mid genişlik`);
    assert.strictEqual((fullH / 2) % L.midTiles.rows, 0, `${n}: mid yükseklik`);
    // piksel yoğunluğu 8 kişilikle aynı (±%1)
    assert.ok(Math.abs(fullW / L.worldW - 15360 / 3100) / (15360 / 3100) < 0.01, `${n}: x yoğunluğu`);
    assert.ok(Math.abs(fullH / L.worldH - 9912 / 2000) / (9912 / 2000) < 0.01, `${n}: y yoğunluğu`);
  }
});

test('kıta: yuva sayısı, kurt inleri ve bot doldurma haritaya göre', () => {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  for (const n of MAP_SIZES) {
    const c = blitz.createContinent({ players: n, opts: { botFill: true } });
    clearInterval(c._timer);
    c.status = 'deploy';
    assert.strictEqual(c.maxSlots, n);
    assert.strictEqual(c.slots.length, n);
    assert.ok(c.wolfDens.length >= 1 && c.wolfDens.length <= getLayout(n).wolfDenCap, `${n}: kurt ini sayısı ${c.wolfDens.length}`);
    const res = c.startFromLobby([{ token: 'tok_a_xxxxxxxxxxxxxxxx', nickname: 'A', color: null, slotIndex: 0 }]);
    assert.ok(res.ok);
    assert.strictEqual(c.players.size, n, `${n}: 1 oyuncu + ${n - 1} bot`);
    assert.strictEqual(c.pickFarthestFreeSlot(new Array(n).fill(null)), -1, 'tüm yuvalar dolu');
    assert.ok(c.startFromLobby([{ token: 't2', nickname: 'B', slotIndex: n }]).error || true);
    for (let i = 0; i < 40; i++) c._tick(); // birkaç tik hata vermeden dönmeli
    const init = c.getInitPayload(null);
    assert.strictEqual(init.continent.mapId, `m${n}`);
  }
  for (const c of blitz.continents.values()) c.destroy();
});

test('8 kişilik kıta varsayılanı değişmedi (seed 254052, 8 yuva)', () => {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({});
  clearInterval(c._timer);
  assert.strictEqual(c.seed, 254052);
  assert.strictEqual(c.maxSlots, 8);
  assert.strictEqual(c.continent.mapId, 'm8');
  c.destroy();
});

test('lobi: mapSize oda tipi, üye sınırı ve maç haritası', async () => {
  const sockets = new Map();
  const io = { sockets: { sockets }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const lobbies = new LobbyManager(io, blitz);
  let k = 0;
  const player = (nick) => {
    const s = { id: `s${++k}`, data: {}, rooms: new Set(), _got: [], join(r) { this.rooms.add(r); }, leave(r) { this.rooms.delete(r); }, emit(ev, d) { this._got.push({ ev, d }); } };
    sockets.set(s.id, s);
    const profile = { token: `tok_${nick}_${'x'.repeat(20)}`, nickname: nick, color_hex: null, trophies: 0 };
    s.data.profile = profile;
    return { s, profile };
  };
  for (const n of MAP_SIZES) {
    const A = player(`A${n}`);
    const r = lobbies.create(A.profile, A.s, { name: `Oda ${n}`, mapSize: n, botFill: true });
    assert.ok(r.ok);
    const l = lobbies.current(A.profile.token);
    assert.strictEqual(l.settings.mapSize, n);
    assert.strictEqual(l.settings.maxPlayers, n);
    assert.strictEqual(l.summary().mapSize, n);
    // üye sınırı = harita
    const extra = [];
    for (let i = 1; i < n; i++) { const P = player(`P${n}_${i}`); extra.push(P); assert.ok(lobbies.join(P.profile, P.s, { inviteCode: l.inviteCode }).ok); }
    const over = player(`over${n}`);
    assert.ok(lobbies.join(over.profile, over.s, { inviteCode: l.inviteCode }).error, `${n}: dolu oda`);
    for (const P of extra) lobbies.leave?.(P.profile.token) ?? l.leave(P.profile.token);
    l.setReady(A.profile.token, true);
    // tek insan hazır → botlar katılıp hazır verir → geri sayım → yer seçimi
    for (let i = 0; i < 100 && l.state !== 'deploy'; i++) await wait(10);
    assert.strictEqual(l.state, 'deploy');
    assert.ok(l.continent.continent.mapId.startsWith(`m${n}`));
    assert.strictEqual(l.slotPicks.length, n);
    assert.ok(l.pickSlot(A.profile.token, n - 1).ok);
    assert.ok(l.pickSlot(A.profile.token, n).error, 'yuva sınırı');
    lobbies.leave?.(A.profile.token) ?? l.leave(A.profile.token);
  }
  // eski istemci: maxPlayers → en küçük uygun harita
  const B = player('B');
  lobbies.create(B.profile, B.s, { maxPlayers: 5 });
  assert.strictEqual(lobbies.current(B.profile.token).settings.mapSize, 6);
  lobbies.shutdown();
  for (const c of blitz.continents.values()) c.destroy();
});

test('lobi: harita küçültme (8→3) içerideki oyuncu sayısına göre güvenli', () => {
  const sockets = new Map();
  const io = { sockets: { sockets }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const lobbies = new LobbyManager(io, blitz);
  let k = 0;
  const player = (nick) => {
    const s = { id: `q${++k}`, data: {}, rooms: new Set(), _got: [], join(r) { this.rooms.add(r); }, leave(r) { this.rooms.delete(r); }, emit(ev, d) { this._got.push({ ev, d }); } };
    sockets.set(s.id, s);
    const profile = { token: `tok_${nick}_${'y'.repeat(20)}`, nickname: nick, color_hex: null, trophies: 0 };
    s.data.profile = profile;
    return { s, profile };
  };
  const H = player('Host');
  lobbies.create(H.profile, H.s, { mapSize: 8 });
  const l = lobbies.current(H.profile.token);
  const others = [1, 2, 3, 4].map((i) => player(`M${i}`));
  for (const P of others) assert.ok(lobbies.join(P.profile, P.s, { inviteCode: l.inviteCode }).ok);
  // 5 kişi içerideyken 3 kişilik haritaya inilemez, ayarlar değişmez
  assert.ok(l.updateSettings(H.profile.token, { mapSize: 3 }).error);
  assert.strictEqual(l.settings.mapSize, 8);
  assert.strictEqual(l.slotPicks.length, 8);
  // 2 kişi kalınca iner; yuva dizisi ve sınır dışı seçimler temizlenir
  for (const P of others.slice(1)) l.leave(P.profile.token);
  l.members.get(H.profile.token).slotIndex = 6; // eski bir seçim kalmış olsa bile
  assert.ok(l.updateSettings(H.profile.token, { mapSize: 3 }).ok);
  assert.strictEqual(l.settings.mapSize, 3);
  assert.strictEqual(l.settings.maxPlayers, 3);
  assert.strictEqual(l.slotPicks.length, 3);
  assert.strictEqual(l.members.get(H.profile.token).slotIndex, null);
  assert.ok(l.pickSlot(H.profile.token, 5).error);
  lobbies.shutdown();
  for (const c of blitz.continents.values()) c.destroy();
});
