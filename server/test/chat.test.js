// Oda içi sohbet: kime gider, ne temizlenir, hız sınırı, geçmiş: node --test server/test/chat.test.js
const test = require('node:test');
const assert = require('node:assert');
const { BlitzManager } = require('../blitz');
const { LobbyManager, LOBBY_CFG } = require('../lobby');

Object.assign(LOBBY_CFG, { countdownMs: 20, deployEarlyLockMs: 15, deployEarlyPickMs: 40 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makeWorld() {
  const sockets = new Map();
  const io = { sockets: { sockets }, to(room) { return { emit(ev, d) { sockets.get(room)?._got.push({ ev, d }); } }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const lobbies = new LobbyManager(io, blitz);
  let n = 0;
  const player = (nick) => {
    const s = { id: `s${++n}`, data: {}, _got: [], join() {}, leave() {}, emit(ev, d) { this._got.push({ ev, d }); } };
    sockets.set(s.id, s);
    const profile = { token: `tok_${nick}_${'x'.repeat(20)}`, nickname: nick, color_hex: '#123456', trophies: 0 };
    s.data.profile = profile;
    return { s, profile, t: profile.token, chat: () => s._got.filter((g) => g.ev === 'lobby:chat').map((g) => g.d) };
  };
  const room = (host, ...rest) => {
    lobbies.create(host.profile, host.s, { mapSize: 8, botFill: true });
    const l = lobbies.current(host.t);
    for (const p of rest) assert.ok(lobbies.join(p.profile, p.s, { lobbyId: l.id }).ok);
    return l;
  };
  return { lobbies, player, room, done: () => { lobbies.shutdown(); for (const c of blitz.continents.values()) c.destroy(); } };
}

test('Mesaj yalnız odadakilere gider, kimliği sunucu yazar, token sızmaz', () => {
  const w = makeWorld();
  const A = w.player('Ayla'), B = w.player('Baran'), C = w.player('Cem');
  const l = w.room(A, B); w.room(C);
  assert.ok(l.say(A.t, 'selam').ok);
  assert.strictEqual(B.chat().length, 1); assert.strictEqual(A.chat().length, 1); assert.strictEqual(C.chat().length, 0, 'başka oda duymaz');
  const m = B.chat()[0];
  assert.deepStrictEqual([m.nick, m.text, m.color, m.lobbyId, m.id], ['Ayla', 'selam', '#123456', l.id, l.members.get(A.t).memberId]);
  assert.ok(!JSON.stringify([m, l.chatLog(B.t)]).includes('tok_'));
  assert.ok(l.say(C.t, 'ben de').error, 'üye olmayan yazamaz');
  assert.ok(l.chatLog(C.t).error, 'üye olmayan okuyamaz');
  assert.strictEqual(l.chatLog(B.t).log.length, 1);
  w.done();
});

test('Yazı temizlenir ve kısalır; <3, tırnak, Türkçe harf ve simge korunur', () => {
  const w = makeWorld(); const A = w.player('Ayla'); const l = w.room(A);
  const yaz = (t) => { l.members.get(A.t).chatLeft = LOBBY_CFG.chatBurst; const r = l.say(A.t, t); return r.error ? null : l.chat.at(-1).text; };
  assert.strictEqual(yaz('  "şöyle"\n\n<3   İĞÜŞÖÇ ığ  '), '"şöyle" <3 İĞÜŞÖÇ ığ');
  assert.strictEqual(yaz('a\u202Eb\u200Bc\u2066d\u0007e'), 'abcd e');
  assert.strictEqual(yaz('👨‍👩‍👧 kale'), '👨‍👩‍👧 kale');
  assert.strictEqual(yaz('z' + '\u0301'.repeat(40)), 'z\u0301\u0301');
  assert.strictEqual([...yaz('🏰'.repeat(400))].length, LOBBY_CFG.chatMax);
  assert.ok(yaz('🏰'.repeat(400)).isWellFormed(), 'simge ortadan bölünmez');
  for (const bos of ['', '   \n', '\u200b\u3164', null, undefined, 5, {}, ['x']]) assert.strictEqual(yaz(bos), null, `boş sayılmalı: ${JSON.stringify(bos)}`);
  w.done();
});

test('Hız sınırı: üst üste 4 mesaj, sonrası bekler; bir oyuncunun sınırı ötekini etkilemez', () => {
  const w = makeWorld(); const A = w.player('Ayla'), B = w.player('Baran'); const l = w.room(A, B);
  for (let i = 0; i < LOBBY_CFG.chatBurst; i++) assert.ok(l.say(A.t, `m${i}`).ok);
  assert.match(l.say(A.t, 'fazla').error, /hızlı/);
  assert.ok(l.say(B.t, 'ben yazarım').ok);
  l.members.get(A.t).chatAt -= LOBBY_CFG.chatRefillMs + 5;
  assert.ok(l.say(A.t, 'şimdi olur').ok);
  assert.ok(l.say(A.t, 'yine fazla').error);
  assert.strictEqual(B.chat().length, LOBBY_CFG.chatBurst + 2, 'reddedilen mesaj kimseye gitmez');
  w.done();
});

test('Geçmiş son 50 mesajdır; atılan ve ayrılan artık duymaz', () => {
  const w = makeWorld(); const A = w.player('Ayla'), B = w.player('Baran'), C = w.player('Cem'); const l = w.room(A, B, C);
  for (let i = 0; i < 70; i++) { l.members.get(A.t).chatLeft = LOBBY_CFG.chatBurst; l.say(A.t, `m${i}`); }
  const log = l.chatLog(B.t).log;
  assert.deepStrictEqual([log.length, log[0].text, log.at(-1).text], [LOBBY_CFG.chatKeep, 'm20', 'm69']);
  const once = B.chat().length;
  assert.ok(l.kick(A.t, l.members.get(B.t).memberId).ok);
  w.lobbies.leaveCurrent(C.t, C.s);
  l.members.get(A.t).chatLeft = LOBBY_CFG.chatBurst; l.say(A.t, 'kimse var mı');
  assert.strictEqual(B.chat().length, once); assert.strictEqual(C.chat().length, once);
  assert.ok(l.say(B.t, 'ben').error);
  w.done();
});

test('Sohbet yer seçiminde, maçta ve maç sonunda sürer; maçta renk krallığın rengidir', async () => {
  const w = makeWorld(); const A = w.player('Ayla'), B = w.player('Baran'); const l = w.room(A, B);
  l.say(A.t, 'salonda');
  l.setReady(A.t, true); l.setReady(B.t, true);
  await wait(35);
  assert.strictEqual(l.state, 'deploy'); assert.ok(l.say(B.t, 'kıyıda').ok);
  l.pickSlot(A.t, 0, true); l.pickSlot(B.t, 4, true);
  await wait(35);
  assert.strictEqual(l.state, 'running'); assert.ok(l.say(B.t, 'savaşta').ok);
  const c = l.continent, p = c.players.get(c.tokenToPlayerId.get(B.t));
  assert.strictEqual(A.chat().at(-1).color, p.color);
  c.elapsed = c.cfg.matchDur; c._tick();
  assert.strictEqual(l.state, 'ended'); assert.ok(l.say(A.t, 'iyi oyundu').ok);
  assert.ok(l.returnToLobby(A.t).ok);
  assert.deepStrictEqual(l.chatLog(B.t).log.map((m) => m.text), ['salonda', 'kıyıda', 'savaşta', 'iyi oyundu']);
  w.done();
});
