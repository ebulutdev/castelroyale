// Komutan gözü, ağ güvenliği: gerçek sunucu (server/index.js) + gerçek socket.io istemcileri.
// node --test server/test/fp_net.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { pathToFileURL } = require('node:url');
const connect = require('../../client/vendor/socket.io.min.js');   // oyunun kullandığı istemci
const { BlitzManager, UNIT_STATS } = require('../blitz');

const LX = 13.5765, LY = 9.6, BASE = UNIT_STATS.commander.speed / Math.sqrt(LX * LY);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const metres = (a, b) => Math.hypot((a.wx - b.wx) / LX, (a.wy - b.wy) / LY);

let url, blitz, tmp;
const clients = [];

/** Sunucuyu geçici veritabanı ve boş portla bu süreçte aç; oyun yöneticisini yakala */
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kule-fpnet-'));
  process.env.DB_PATH = path.join(tmp, 'kule.db');
  process.env.PORT = await new Promise((ok) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(String(port))); }); });
  const make = BlitzManager.prototype.createContinent;
  BlitzManager.prototype.createContinent = function (o) { blitz = this; return make.call(this, o); };
  require('../index.js');
  url = `http://127.0.0.1:${process.env.PORT}`;
  for (let i = 0; i < 50 && !(await fetch(`${url}/api/lobbies`).then((r) => r.ok, () => false)); i++) await wait(50);
});

test.after(async () => {
  for (const s of clients) s.disconnect();
  for (const c of [...blitz.continents.values()]) blitz.disposeContinent(c);
  await new Promise((r) => blitz.io.close(r));
  blitz.dbStore.close?.();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  setTimeout(() => process.exit(), 200).unref();     // lobi yöneticisinin zamanlayıcıları süreci açık tutmasın
});

const ask = (s, ev, m) => new Promise((ok, no) => { s.timeout(2000).emit(ev, m, (e, r) => (e ? no(new Error(`${ev}: yanıt yok`)) : ok(r))); });

/** Oyunun paket açıcısı (client/js/netState.js); her istemciye ayrı örnek */
let copies = 0;
async function opener() {
  const at = (f) => pathToFileURL(path.join(__dirname, '../../client/js', f)).href;
  const { store } = await import(at('store.js')), { receiveState } = await import(`${at('netState.js')}?net${++copies}`);
  return (st, s) => { store.continentId = st.continentId; return receiveState(st, s); };
}

async function login(token) {
  const open = await opener();
  const s = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(s);
  s.states = 0;
  s.fulls = 0;
  s.on('continent:state', (st) => { if (s.drop > 0) { s.drop--; return; } s.fulls += st.full || 0; s.st = open(st, s) || s.st; s.states++; });
  await new Promise((ok, no) => { s.once('connect', ok); s.once('connect_error', no); });
  s.auth_ = await ask(s, 'auth', { token, nickname: token.slice(0, 12) });
  return s;
}

/** Yeni kıtada iki insan oyuncu; komutanları sahada, kurtsuz */
let round = 0;
async function match() {
  const tag = `${++round}${process.pid}`;
  const tokA = `fpnetA_${tag}_${'a'.repeat(16)}`, tokB = `fpnetB_${tag}_${'b'.repeat(16)}`;
  const a = await login(`A${tag}${tokA}`), b = await login(`B${tag}${tokB}`);
  const { continentId } = await ask(a, 'continent:newContinent', {});
  const c = blitz.continents.get(continentId);
  c.cfg.botFill = false; c.botsSpawned = true;
  const pa = (await ask(a, 'continent:claimSlot', { slotIndex: 0 })).playerId;
  // İkinci oyuncu aynı kıtaya doğrudan alınır (davet akışı bu testin konusu değil)
  const sb = blitz.io.sockets.sockets.get(b.id);
  const pb = c.claimSlot({ socket: sb, profile: sb.data.profile, slotIndex: 1 }).playerId;
  assert.ok(pa && pb && pa !== pb);
  for (const u of [...c.units.values()]) if (u.ownerId === 'wild') c.units.delete(u.id);
  for (const d of c.wolfDens) d.destroyed = true;
  const hero = (pid) => [...c.units.values()].find((u) => u.ownerId === pid && u.kind === 'commander');
  return { c, a, b, pa, pb, tokA: `A${tag}${tokA}`, heroA: hero(pa), heroB: hero(pb), hero };
}
const possess = (s, on = true) => ask(s, 'continent:possess', { on });
const input = (s, m) => s.emit('continent:heroInput', m);
const settled = (s) => ask(s, 'continent:possess', { on: false });   // aynı soketin önceki paketleri işlendi

test('kötü girdi: NaN, dev sayı, yanlış tür ve boş yük komutanı bozmaz', async () => {
  const { a, heroA, c } = await match();
  const r = await possess(a);
  assert.ok(r.ok, r.error);
  const at = { wx: heroA.wx, wy: heroA.wy }, t0 = performance.now();
  const bad = [
    undefined, null, 5, 'x', [], {}, { n: 1 }, { n: NaN, x: 1, y: 1, fx: 1, fy: 0 }, { n: 2, x: 'abc', y: {}, fx: [], fy: 0 },
    { n: 3, x: 1e308, y: -1e308, fx: 1e308, fy: 1e308, r: 'evet', b: {} }, { n: 4, x: 1e300, y: 1e300, fx: 0, fy: 0 },
    { n: 5, x: -1e15, y: 1e15, fx: -1e-9, fy: 1e-9 },
  ];
  for (const m of bad) { input(a, m); await wait(60); }
  const m = (performance.now() - t0) / 1000;
  for (const k of ['wx', 'wy', 'fx', 'fy']) assert.ok(Number.isFinite(heroA[k]), `${k} = ${heroA[k]}`);
  assert.ok(metres(at, heroA) < BASE * 1.55 * 1.06 * (m + 0.4), 'hız sınırı aşılmadı');
  assert.ok(!c.nav.isTerrainBlocked(heroA.wx, heroA.wy, c.lakesFrozen), 'engelli hücrede değil');
  for (const m of [undefined, null, 7, 'a', { step: 'x', fx: {}, fy: 1e308 }, { step: 1e9, heavy: [], fx: 1e308, fy: 1e308 }]) {
    const q = await ask(a, 'continent:heroAttack', m);
    assert.ok(q.ok || q.error, JSON.stringify(q));
    await wait(130);
  }
  for (const k of ['fx', 'fy']) assert.ok(Number.isFinite(heroA[k]), `saldırıdan sonra ${k}`);
  assert.ok(a.connected && heroA.ctl);
});

test('ilkel değere çevrilemeyen nesne ({toString:1}) sunucuyu düşüremez', async () => {
  const { c, a, pa } = await match();
  await possess(a);
  const evil = () => JSON.parse('{"toString":1,"valueOf":1}');
  assert.doesNotThrow(() => c.handleHeroInput(pa, { n: evil(), x: 0, y: 0, fx: 1, fy: 0 }), 'heroInput');
  assert.doesNotThrow(() => c.handleHeroAttack(pa, { step: evil(), fx: evil(), fy: 0 }), 'heroAttack');
});

test('sonsuz uzunlukta bakış yönü saldırı konisini açamaz', async () => {
  const { a, heroA } = await match();
  await possess(a);
  input(a, { n: 1, x: heroA.wx, y: heroA.wy, fx: 1.5e308, fy: -1.5e308 });
  await wait(250);
  assert.ok(Math.abs(Math.hypot(heroA.fx, heroA.fy) - 1) < 0.01, `yön uzunluğu ${Math.hypot(heroA.fx, heroA.fy)}`);
});

test('sel: saniyede binlerce girdi süzülür, hız sınırı aşılmaz, sunucu tik atmayı sürdürür', async () => {
  const { a, heroA, c } = await match();
  await possess(a);
  let handled = 0;
  const real = c.handleHeroInput.bind(c);
  c.handleHeroInput = (...x) => { handled++; return real(...x); };
  const at = { wx: heroA.wx, wy: heroA.wy }, tick0 = c.tickCount, t0 = performance.now();
  let n = 0;
  while (performance.now() - t0 < 1000) {
    for (let i = 0; i < 100; i++) input(a, { n: ++n, x: at.wx + 5000, y: at.wy, fx: 1, fy: 0, r: 1, b: 0 });
    await wait(10);
  }
  await wait(150);
  const sec = (performance.now() - t0) / 1000;
  assert.ok(n > 1000, `${n} paket yollandı`);
  assert.ok(handled <= 15 + 30 * sec + 1, `${handled} paket işlendi`);
  assert.ok(metres(at, heroA) < BASE * 1.55 * 1.06 * (sec + 0.4), 'ışınlanma yok');
  assert.ok(c.tickCount - tick0 > sec * 7, `tik ${c.tickCount - tick0}`);
  // Aşırı saldırı ve yönetme istekleri de sınırlı; bırakma hiçbir zaman reddedilmez
  const many = await Promise.all(Array.from({ length: 40 }, () => possess(a)));
  assert.ok(many.filter((r) => r.ok).length <= 7);
  const atk = await Promise.all(Array.from({ length: 40 }, () => ask(a, 'continent:heroAttack', { step: 1, fx: 1, fy: 0 })));
  assert.ok(atk.filter((r) => r.ok).length <= 1, 'bekleme süresi');
  assert.ok((await possess(a, false)).ok && !heroA.ctl);
});

test('başkasının komutanı yönetilemez; yönetmeyen girdi ve saldırı yollayamaz', async () => {
  const { a, b, heroA, heroB } = await match();
  const bx = heroB.wx, by = heroB.wy;
  // Kimlik alanları yok sayılır: herkes yalnız kendi komutanını alır
  const r = await ask(a, 'continent:possess', { on: true, unitId: heroB.id, playerId: heroB.ownerId, ownerId: heroB.ownerId });
  assert.strictEqual(r.unitId, heroA.id);
  assert.ok(!heroB.ctl);
  input(a, { n: 1, unitId: heroB.id, x: bx + 300, y: by, fx: 1, fy: 0 });
  // B yönetmeden yolluyor
  input(b, { n: 1, x: bx + 300, y: by, fx: 1, fy: 0 });
  assert.ok((await ask(b, 'continent:heroAttack', { step: 1, fx: 1, fy: 0, unitId: heroA.id })).error);
  await wait(250);
  assert.ok(metres({ wx: bx, wy: by }, heroB) < 0.5, 'B komutanı yerinde');
  // Kıtası olmayan bağlantı
  const s = await login(`Z${process.pid}yalniz${'z'.repeat(20)}`);
  assert.ok((await possess(s)).error);
  input(s, { n: 1, x: 0, y: 0, fx: 1, fy: 0 });
  assert.ok((await ask(s, 'continent:heroAttack', { step: 1 })).error);
});

test('kopma komutanı hemen bırakır; yeniden bağlanan kuşbakışında başlar ve yine girebilir', async () => {
  const { a, c, pa, tokA, heroA } = await match();
  await possess(a);
  for (let i = 1; i <= 4; i++) { input(a, { n: i, x: heroA.wx + 40, y: heroA.wy, fx: 1, fy: 0, r: 1, b: 1 }); await wait(50); }
  assert.ok(heroA.ctl);
  a.disconnect();
  await wait(100);
  assert.ok(!heroA.ctl && c.fpHeroes.size === 0, 'bırakıldı');
  const at = { wx: heroA.wx, wy: heroA.wy };
  const a2 = await login(tokA);
  assert.strictEqual(a2.auth_.reconnected, true);
  assert.strictEqual(a2.auth_.myPlayerId, pa);
  await wait(250);
  assert.ok(!heroA.ctl && metres(at, heroA) < 1, 'eski girdiyle yürümeyi sürdürmez');
  input(a2, { n: 99, x: heroA.wx + 200, y: heroA.wy, fx: 1, fy: 0 });
  await wait(150);
  assert.ok(!heroA.ctl, 'yönetme isteği olmadan girdi etkisiz');
  assert.ok((await possess(a2)).ok);
  input(a2, { n: 1, x: heroA.wx, y: heroA.wy, fx: 0, fy: 1 });
  await wait(250);
  const u = a2.st.units.find((v) => v.id === heroA.id);
  assert.deepStrictEqual([u.fp, u.pn, u.fy], [1, 1, 1], 'sıra sayacı baştan');
});

test('aynı hesapla iki sekme: ikinci bağlantı yönetimi düşürür, birinci sekme bunu paketten görür', async () => {
  const { a, c, tokA, heroA } = await match();
  await possess(a);
  input(a, { n: 1, x: heroA.wx, y: heroA.wy, fx: 1, fy: 0 });
  await wait(200);
  assert.strictEqual(a.st.units.find((u) => u.id === heroA.id).fp, 1);
  const a2 = await login(tokA);
  assert.ok(!heroA.ctl, 'yeni sekme bağlanınca bırakılır');
  await wait(450);
  assert.strictEqual(a.st.units.find((u) => u.id === heroA.id).fp, undefined, 'guard.js bunu görüp çıkar');
  // İkinci sekme yönetirken birincinin kapanması onu düşürmez
  assert.ok((await possess(a2)).ok);
  a.disconnect();
  await wait(150);
  assert.ok(heroA.ctl || c.lobbyId === null, 'lobili maçta eski sekmenin kapanışı etkisiz');
});

test('süren sekme kapanınca açık kalan sekme krallığı devralır; o sürerken öteki sekme yetenek kullanamaz', async () => {
  const { a, c, pa, tokA, heroA } = await match();
  const a2 = await login(tokA);
  assert.ok((await possess(a2)).ok);
  assert.match((await ask(a, 'continent:heroAbility', { ability: 'warcry' })).error, /başka bir sekmede/);
  assert.ok((await possess(a)).error, 'eski sekme yönetimi alamaz');
  a2.disconnect();
  await wait(150);
  const p = c.players.get(pa);
  assert.strictEqual(p.socketId, a.id);
  assert.ok(p.connected && !p.graceAiActive, 'krallık bota kalmaz');
  assert.ok(!heroA.ctl, 'yönetim bırakılır, kuşbakışında sürer');
  assert.ok((await possess(a)).ok);
  a.disconnect();
  await wait(150);
  assert.ok(!p.connected && !heroA.ctl);
});

test('bozuk yük, işlev olmayan ack ve komut seli sunucuyu düşürmez', async () => {
  const { a, b, c } = await match();
  const evil = () => JSON.parse('{"toString":1,"valueOf":1}');
  const quiet = console.error;
  console.error = () => {};
  try {
    for (const ev of ['auth', 'lobby:create', 'lobby:join', 'lobby:pickSlot', 'treasury:buy', 'continent:claimSlot', 'continent:buildBatch', 'continent:commandUnits',
      'continent:setStance', 'continent:upgradeCell', 'continent:placeTrap', 'continent:proposeAlliance', 'continent:heroAbility', 'continent:possess', 'continent:resync']) {
      a.emit(ev, evil(), 5);
      a.emit(ev, { token: evil(), nickname: evil(), inviteCode: evil(), name: evil(), tier: evil(), cells: [[evil(), evil()]], unitIds: evil(), wx: evil(), wy: evil(), gx: evil(), gy: evil(), slotIndex: evil(), ability: evil(), id: evil() });
      a.emit(ev, null, null); a.emit(ev);
    }
    await wait(200);
  } finally { console.error = quiet; }
  const tick0 = c.tickCount;
  await wait(300);
  assert.ok(c.tickCount > tick0, 'maç sürüyor');
  const r = await Promise.all(Array.from({ length: 200 }, () => ask(b, 'continent:setStance', { stance: 'defensive' })));
  const refused = r.filter((x) => /hızlı/.test(x.error || '')).length;
  assert.ok(refused >= 130 && refused < 200, `${refused} komut geri çevrildi`);
  await wait(300);
  assert.ok(!/hızlı/.test((await ask(b, 'continent:setStance', { stance: 'defensive' })).error || ''), 'sel bitince yine çalışır');
});

test('taban paketini kaçıran istemci tam paket ister ve durumu yine sunucununkiyle aynıdır', async () => {
  const { a, c, heroA } = await match();
  await possess(a);
  for (let i = 1; i < 4; i++) { input(a, { n: i, x: heroA.wx + 40, y: heroA.wy, fx: 1, fy: 0 }); await wait(60); }
  await wait(200);
  const before = a.fulls;
  assert.ok(before >= 1);
  a.drop = 1;                                          // bir paket kayboldu
  await wait(500);
  assert.strictEqual(a.fulls, before + 1, 'tek tam paket yetti');
  await possess(a, false);
  c.timeScale = 0.0001;                                // saat dursun: iki yan aynı anı görsün
  await wait(700);
  const want = JSON.parse(JSON.stringify(c._fullState()));
  assert.deepStrictEqual(a.st.units, want.units);
  assert.deepStrictEqual(a.st.players, want.players);
});

test('iki sekme aynı komutanı aynı anda süremez', async () => {
  const { a, tokA, heroA } = await match();
  const a2 = await login(tokA);
  await possess(a2);
  input(a2, { n: 1, x: heroA.wx, y: heroA.wy, fx: 0, fy: 1 });
  await wait(150);
  input(a, { n: 1e6, x: heroA.wx - 500, y: heroA.wy, fx: -1, fy: 0 });      // eski sekme, yüksek sıra no
  await wait(150);
  assert.strictEqual(heroA.fy, 1, 'eski sekmenin girdisi işlenmez');
  a.disconnect();
  await wait(150);
  assert.ok(heroA.ctl, 'eski sekmenin kapanışı yeni sekmenin yönetimini düşürmez');
});

test('ölürken ve yeniden doğarken possess', async () => {
  const { a, c, pa, heroA, hero } = await match();
  await possess(a);
  input(a, { n: 1, x: heroA.wx, y: heroA.wy, fx: 1, fy: 0 });
  await wait(120);
  c._applyUnitDamage({ id: 0, kind: 'wolf', ownerId: 'wild', teamId: 'wild', wx: heroA.wx + 5, wy: heroA.wy }, heroA, 1e6);
  assert.ok(heroA.hp <= 0);
  // Ölüm anında: girdi, saldırı ve yeniden girme isteği aynı anda gelir
  input(a, { n: 2, x: heroA.wx + 50, y: heroA.wy, fx: 1, fy: 0 });
  const [atk, again] = await Promise.all([ask(a, 'continent:heroAttack', { step: 1, fx: 1, fy: 0 }), possess(a)]);
  assert.ok(atk.error && again.error, 'ölü komutan ne vurur ne yönetilir');
  await wait(300);
  assert.strictEqual(c.fpHeroes.size, 0);
  assert.ok(!hero(pa), 'komutan sahada değil');
  assert.ok(!a.st.units.some((u) => u.id === heroA.id), 'paketten düştü');
  // Yeniden doğuş: yeni birim yönetilmiyor başlar, istenince verilir
  c.players.get(pa).heroes.commander.respawnAt = 0;
  await wait(250);
  const h2 = hero(pa);
  assert.ok(h2 && h2.id !== heroA.id && !h2.ctl);
  input(a, { n: 50, x: h2.wx + 100, y: h2.wy, fx: 1, fy: 0 });
  await wait(120);
  assert.ok(!h2.ctl, 'eski yönetim yeni komutana geçmez');
  const r = await possess(a);
  assert.strictEqual(r.unitId, h2.id);
  input(a, { n: 1, x: h2.wx, y: h2.wy, fx: 1, fy: 0 });
  await wait(150);
  assert.strictEqual(h2.ctl?.pn, 1);
  await settled(a);
});

test('gecikmeli hatta yarma dalışı bitince komutan eski hedefe geri yürümez', async () => {
  const { a, c, heroA } = await match();
  await possess(a);
  const x0 = heroA.wx, y0 = heroA.wy;
  // Kaleden uzağa, engelsiz bir yön
  let dir = null;
  for (let i = 0; i < 32 && !dir; i++) {
    const q = { x: Math.cos(i * Math.PI / 16), y: Math.sin(i * Math.PI / 16) };
    let free = true;
    for (let d = 4; d < 300 && free; d += 6) free = !c.nav.isTerrainBlocked(x0 + q.x * d, y0 + q.y * d, false) && !c._findBlockingWall(heroA, x0 + q.x * d, y0 + q.y * d);
    for (const o of c.players.values()) for (const st of o.structures) {
      const sx = (st.gx - st.gy) * LY - x0, sy = (st.gx + st.gy) * LY / Math.SQRT2 - y0, along = sx * q.x + sy * q.y;
      if (along > 0 && along < 300 && Math.abs(sx * q.y - sy * q.x) < 40) free = false;
    }
    if (free) dir = q;
  }
  assert.ok(dir, 'engelsiz yön bulundu');
  let n = 0;
  const say = (d) => input(a, { n: ++n, x: x0 + dir.x * d, y: y0 + dir.y * d, fx: dir.x, fy: dir.y, r: 1, b: 0 });
  say(0); await wait(150);
  assert.ok((await ask(a, 'continent:heroAbility', { ability: 'breach', wx: x0 + dir.x * 150, wy: y0 + dir.y * 150 })).ok);
  // Takılan hat: oyuncu dalışı bitirip 40 birim (3 m) koşmuşken paketler gelmeye başlar
  let best = 0, back = 0;
  for (let i = 0; i < 24; i++) {
    say(190 + i * 5); await wait(50);
    const d = (heroA.wx - x0) * dir.x + (heroA.wy - y0) * dir.y;
    best = Math.max(best, d); back = Math.max(back, best - d);
  }
  assert.ok(best > 140, `dalış yolu ${best.toFixed(0)}`);
  assert.ok(back < 3, `${back.toFixed(0)} birim geri yürüdü`);
});

test('çık-gir saldırı beklemesini sıfırlamaz', async () => {
  const { a } = await match();
  await possess(a);
  assert.ok((await ask(a, 'continent:heroAttack', { step: 3, heavy: 1, fx: 1, fy: 0 })).ok);
  await possess(a, false);
  assert.ok((await possess(a)).ok);
  assert.match((await ask(a, 'continent:heroAttack', { step: 1, fx: 1, fy: 0 })).error || 'vurdu', /hazır/, 'ağır saldırının beklemesi sürüyor');
});

test('maç sonu ve elenme: yönetim biter, yeniden girilemez', async () => {
  const { a, b, c, pa, heroA, heroB } = await match();
  await possess(a); await possess(b);
  await wait(150);                                   // saat 0'dayken elenme olmaz
  const castle = c.players.get(pa).structures.find((s) => s.code === 99);
  castle.hp = 1;
  c._applyStructureDamage(heroB, c.players.get(pa), castle, 1e6);
  assert.ok(c.players.get(pa).eliminatedAt && !c.units.has(heroA.id));
  await wait(200);
  assert.ok((await possess(a)).error, 'elenen giremez');
  assert.ok((await ask(a, 'continent:heroAttack', { step: 1, fx: 1, fy: 0 })).error);
  input(a, { n: 5, x: 0, y: 0, fx: 1, fy: 0 });
  await wait(150);
  assert.deepStrictEqual([...c.fpHeroes].map((u) => u.id), [heroB.id]);
  c._finishMatch();
  assert.ok(!heroB.ctl && c.fpHeroes.size === 0);
  assert.ok((await possess(b)).error, 'biten maçta girilemez');
});

test('sahipsiz kıta birikmez: yenisi açılınca ve bağlantı kopunca eskisi silinir', async () => {
  const s = await login(`kita_${process.pid}_${'k'.repeat(16)}`);
  const ilk = (await ask(s, 'continent:newContinent', {})).continentId, n = blitz.continents.size;
  const son = (await ask(s, 'continent:newContinent', {})).continentId;
  assert.ok(ilk && son && ilk !== son);
  assert.strictEqual(blitz.continents.size, n);
  assert.ok(!blitz.continents.has(ilk) && blitz.continents.has(son));
  s.disconnect();
  for (let i = 0; i < 40 && blitz.continents.has(son); i++) await wait(25);
  assert.ok(!blitz.continents.has(son));
});

test('aynı bağlantıda başka hesaba geçilince ilk hesap odada bağlı görünmez', async () => {
  const s = await login(`ilk_${process.pid}_${'i'.repeat(16)}`);
  const r = await ask(s, 'lobby:create', { name: 'Oda', duration: 'short' });
  assert.ok(r.ok, r.error);
  const say = async () => (await fetch(`${url}/api/lobbies`).then((x) => x.json())).lobbies.some((l) => l.id === r.lobby.id);
  assert.ok(await say(), 'bağlıyken listede');
  assert.ok((await ask(s, 'auth', { token: `iki_${process.pid}_${'j'.repeat(16)}`, nickname: 'iki' })).ok);
  assert.ok(!(await say()), 'bağlı kimsesi kalmayan oda listelenmez');
  assert.strictEqual(blitz.io.sockets.sockets.get(s.id).rooms.has(`lobby:${r.lobby.id}`), false);
});
