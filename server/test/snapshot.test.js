// Yayın katmanı: fark paketi istemcide (client/js/netState.js) tam duruma açılıyor mu? node --test server/test/snapshot.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { BlitzManager } = require('../blitz');
const NET = require('../net_config');

const wire = (v) => JSON.parse(JSON.stringify(v));
let fork = 0;
/** Kendi store'u olan ayrı bir istemci: aynı modülün ayrı örneği (netState.js tek maçlıktır) */
async function client(c) {
  const at = (f) => pathToFileURL(path.join(__dirname, '../../client/js', f)).href;
  const { store } = await import(at('store.js'));
  const { receiveState } = await import(`${at('netState.js')}?${++fork}`);
  const k = { asked: 0, got: [], st: null, sock: { emit: (ev) => { if (ev === 'continent:resync') { k.asked++; k.s.data.netSeq = 0; } } } };
  k.s = { id: `S${fork}`, data: {}, conn: { writeBuffer: [] }, emit: (ev, p) => k.take(ev, p) };
  k.take = (ev, p) => {
    if (ev !== 'continent:state' || k.deaf) return;
    const q = wire(p);
    k.got.push(q);
    store.continentId = c.id;
    const st = receiveState(q, k.sock);
    if (st) { k.st = st; k.store = { ...store }; }
  };
  return k;
}

/** Soket odası olan sahte io: oda yayını, dışlama ve tek sokete gönderme gerçeğiyle aynı davranır */
function makeWorld(players = 8, opts = { botFill: false }) {
  const all = new Map(), rooms = new Map();
  const op = (name, not = []) => ({
    except: (ids) => op(name, [...not, ...ids]),
    emit: (ev, p) => { for (const id of [...(rooms.get(name) || [])]) if (!not.includes(id)) all.get(id).emit(ev, p); },
  });
  const io = { to: (name) => op(name), emit() {}, sockets: { sockets: all, adapter: { rooms } } };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, players, opts });
  clearTimeout(c._timer);
  return {
    c, io,
    join(k) { all.set(k.s.id, k.s); if (!rooms.has(c.roomName)) rooms.set(c.roomName, new Set()); rooms.get(c.roomName).add(k.s.id); },
    leave(k) { rooms.get(c.roomName).delete(k.s.id); if (!rooms.get(c.roomName).size) rooms.delete(c.roomName); },
    player: (id, slotIndex) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex }),
    done: () => { for (const cc of blitz.continents.values()) cc.destroy(); },
  };
}

/** İstemcinin durumu ile sunucunun baştan kurduğu tam durum birebir aynı mı? */
function equal(k, c, note) {
  const mine = wire(k.st), want = wire(c._fullState());
  for (const s of k.st.structures) if (s.ug) assert.ok(Number.isFinite(s.ugEnd), 'ugEnd');
  for (const s of mine.structures) delete s.ugEnd;
  for (const f of ['seq', 'srvTs', 'dtMs', 'events']) delete mine[f];
  assert.deepStrictEqual(mine, want, note);
}

test('500 rastgele tik: açılan durum = tam durum (derin eşitlik); geç katılan, ayrılan ve tıkanan istemci de tutar', async () => {
  const w = makeWorld(8, {}), { c } = w;
  try {
    c.status = 'running';
    while (c.elapsed < 70) c._tick();                  // botlar doldu, barış bitti
    const live = [...c.players.values()].filter((p) => !p.eliminatedAt);
    assert.strictEqual(live.length, 8);
    const a = await client(c), late = await client(c), jam = await client(c);
    w.join(a); w.join(jam);
    const pick = (l) => l[Math.floor(Math.random() * l.length)];
    const kinds = ['soldier', 'archer', 'paladin', 'knight'];
    let deltas = 0, fulls = 0, bytes = 0;
    for (let i = 0; i < 500; i++) {
      const p = pick(live), units = [...c.units.values()], u = pick(units), v = pick(units);
      // Gerçek yollar: doğum, ölüm, yapı kurma/yıkma, yükseltme, el değiştirme, komutan gözü, ittifak
      if (Math.random() < 0.3) c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: pick(kinds), wx: u.wx, wy: u.wy });
      if (Math.random() < 0.2 && u.hp > 0) c._applyUnitDamage(null, u, 1e6);
      if (Math.random() < 0.1) { v.staggerUntil = c.elapsed + 0.5; v.cryUntil = c.elapsed + 0.7; v.stance = pick(['defensive', 'retreat', 'aggressive']); v.squad = i % 4; }
      const st = pick(p.structures.filter((s) => s.code !== 99));
      if (st && Math.random() < 0.15) st.upg = { toLv: 2, dur: 7, until: c.elapsed + 0.35 + Math.random() * 5 };
      if (st && Math.random() < 0.05) st.selfHeal = !st.selfHeal;
      if (st && Math.random() < 0.05) p.structures.splice(p.structures.indexOf(st), 1);
      else if (st && Math.random() < 0.05) { p.structures.splice(p.structures.indexOf(st), 1); st.upg = null; pick(live).structures.push(st); }
      if (Math.random() < 0.05) p.structures.push({ id: c.nextStructId++, zoneId: p.homeZoneId, gx: i, gy: -i, code: 1, kind: 'wall', level: 1, hp: 50, maxHp: 90 });
      for (const q of p.structures) if (q.upg && q.upg.until <= c.elapsed + 0.2) q.upg = null;
      if (Math.random() < 0.1) c.handlePossess(p.id, { on: Math.random() < 0.7 });
      if (Math.random() < 0.1) c.handleHeroInput(p.id, { n: i + 1, x: u.wx, y: u.wy, fx: 1, fy: 0, r: 1, b: i & 1 });
      if (Math.random() < 0.02) c.handleProposeAlliance?.(p.id, { targetPlayerId: pick(live).id });
      if (Math.random() < 0.05) c.zoneOwners[p.homeZoneId] = pick([p.id, null, p.id]);

      if (i === 100 || i === 300) { late.got.length = 0; w.join(late); }
      if (i === 200) w.leave(late);
      jam.s.conn.writeBuffer.length = i >= 250 && i < 270 ? NET.maxQueued + 5 : 0;
      const n = a.got.length, seq = jam.got.length;
      c._tick();
      if (a.got.length === n) continue;
      const g = a.got[a.got.length - 1];
      if (g.base === undefined) fulls++; else { deltas++; bytes += JSON.stringify(g).length; }
      equal(a, c, `tik ${i}`);
      if (jam.s.conn.writeBuffer.length) assert.strictEqual(jam.got.length, seq, 'tıkalı hatta paket yığılmaz');
      else if (i % 5 === 0 || i === 270) equal(jam, c, `tıkanan, tik ${i}`);
      if (i >= 100 && i < 200 || i >= 300) { if (i % 5 === 0) equal(late, c, `geç katılan, tik ${i}`); }
      if (i === 100 || i === 300) assert.strictEqual(late.got[0].full, 1, 'katılan ilk pakette tam durum alır');
      if (i === 270) assert.strictEqual(jam.got.at(-1).full, 1, 'hat açılınca tam paket');
    }
    assert.strictEqual(fulls, 1, 'yalnız ilk paket tam');
    assert.ok(deltas > 300);
    assert.strictEqual(a.asked + late.asked + jam.asked, 0, 'hiç yeniden isteme olmadı');
    const whole = JSON.stringify(c._fullState()).length;
    assert.ok(bytes / deltas < whole * 0.2, `fark ${(bytes / deltas / 1024).toFixed(1)} KB, tam ${(whole / 1024).toFixed(1)} KB`);
  } finally { w.done(); }
});

test('yetenek: hazırlık ve vuruş olayı sakin yayında da kendi tikinde gider; dikili sancağı geç bağlanan görür; ulti ve sancak boşuna yollanmaz', async () => {
  const w = makeWorld(2), { c } = w;
  try {
    const A = w.player('pA', 0); w.player('pB', 1);
    c.status = 'running';
    c.wolfDens.length = 0;
    const a = await client(c), late = await client(c);
    w.join(a);
    for (let i = 0; i < 40; i++) c._tick();
    const rec = A.heroes.commander, seen = (k) => k.st.players.pA.heroes.commander;
    /** Olay hangi tikte oluştu ve o tikin paketinde mi? */
    const run = (type, ticks) => {
      for (let i = 0; i < ticks; i++) {
        const n = a.got.length;
        c._tick();
        const ev = a.got.slice(n).flatMap((g) => g.events || []).find((e) => e.type === type);
        assert.strictEqual(c.pendingEvents.some((e) => e.type === type), false, `${type} bekletilmedi`);
        if (ev) return ev;
      }
      return assert.fail(`${type} gelmedi`);
    };

    // Sakin yayın (3 tikte bir) sıradayken basılır
    while (c.tickCount % NET.calmBroadcastTicks !== 0) c._tick();
    // Olay tavanı doluyken de önemli olay geçer
    for (let i = 0; i < 100; i++) c._pushEvent({ type: 'melee' });
    const r = c.handleHeroAbility('pA', { ability: 'banner' });
    assert.ok(r.ok, r.error);
    assert.strictEqual(run('cast', 1).ab, 'banner');
    const ev = run('banner', 5), std = seen(a).std;
    assert.ok(std && std.x === ev.x && std.y === ev.y && std.r === ev.rm);
    assert.ok(Math.abs(std.until - (c.elapsed + ev.dur)) < 0.2, 'until oyun saatidir');

    w.join(late);
    c._tick(); c.hasBurst = true; c._tick();
    assert.deepStrictEqual(seen(late).std, std, 'geç bağlanan sancağı görür');
    assert.deepStrictEqual(c.getInitPayload('pB').players.pA.heroes.commander.std, std, 'ilk yükte de vardır');

    // Bütün beklemeler boşken: sancak dikili ve ulti kesirli artarken oyuncu özeti yollanmaz
    for (const id in rec.abilityAt) rec.abilityAt[id] = 0;
    c._broadcastState(100);
    let sent = 0;
    for (let i = 0; i < 9; i++) {
      rec.ult = 10 + i * 0.1;
      const n = a.got.length;
      c._broadcastState(100);
      if (i) sent += a.got.slice(n).filter((g) => g.p?.pA?.heroes).length;
    }
    assert.strictEqual(sent, 0, 'kesirli puan ve dikili sancak fark üretmez');
    rec.ult = 11.2; c._broadcastState(100);
    assert.strictEqual(seen(a).ult, 11);

    // Ulti: hazırlık ve ilk dalga; puan vuruşta sıfırlanır
    rec.ult = 100;
    while (c.tickCount % NET.calmBroadcastTicks !== 0) c._tick();
    assert.ok(c.handleHeroAbility('pA', { ability: 'doom' }).ok);
    assert.strictEqual(run('cast', 1).rm, 10);
    assert.strictEqual(seen(a).ult, 100);
    assert.deepStrictEqual(run('doom', 14).rm, [3.5, 7, 10]);
    assert.strictEqual(seen(a).ult, 0);
    while (c.elapsed < std.until + 0.3) c._tick();
    assert.strictEqual(seen(a).std, null, 'süresi dolan sancak kalkar');
    equal(a, c, 'sonda');

    // Hazırlıkta ölen komutan: castEnd de gider
    rec.ult = 100;
    assert.ok(c.handleHeroAbility('pA', { ability: 'doom' }).ok);
    c._tick();
    c._applyUnitDamage(null, c.units.get(rec.unitId), 1e6);
    assert.deepStrictEqual((({ ab, why }) => ({ ab, why }))(run('castEnd', 2)), { ab: 'doom', why: 'dead' });
  } finally { w.done(); }
});
