const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Torba, eksikler, havuz, haritaBul, kayitKur, LISTE, MEVSIMLER, engelYolu } = require('../map_pool');
const { generateContinent, MAP_STYLES } = require('../worldgen');
const { BlitzManager } = require('../blitz');
const { LobbyManager } = require('../lobby');
const { evaluate } = require('../../scripts/pick_map_seed');
const { denetle } = require('../../scripts/harita_denetle');

const uclu = ['m6', 'm6b', 'm6c'].map((id) => ({ id, players: 6 }));

test('torba: 3 haritada her üç maçta üçü de çıkar, üst üste aynı harita hiç gelmez', () => {
  for (let tekrar = 0; tekrar < 40; tekrar++) {
    const t = new Torba(() => uclu), cikan = Array.from({ length: 30 }, () => t.cek(6, 'ali').id);
    for (let i = 0; i < 30; i += 3) assert.strictEqual(new Set(cikan.slice(i, i + 3)).size, 3);
    for (let i = 1; i < 30; i++) assert.notStrictEqual(cikan[i], cikan[i - 1]);
  }
});

test('torba: tek harita, ayrı oyuncu, sabitleme ve MAP_ID', () => {
  assert.strictEqual(new Torba(() => [{ id: 'm6' }]).cek(6, 'ali').id, 'm6');
  const t = new Torba(() => uclu), ilk = t.cek(6, 'ali').id;
  for (let i = 0; i < 5; i++) assert.strictEqual(t.cek(6, 'ali', 'm6b').id, 'm6b');
  assert.strictEqual(new Set([ilk, t.cek(6, 'ali').id, t.cek(6, 'ali').id]).size, 3, 'sabitlenen maçlar torbadan harita eksiltmez');
  process.env.MAP_ID = 'm6c';
  try {
    for (let i = 0; i < 5; i++) assert.strictEqual(t.cek(6, 'veli').id, 'm6c');
    assert.strictEqual(new Torba(() => [{ id: 'm8' }]).cek(8, 'veli').id, 'm8', 'boyu tutmayan MAP_ID yok sayılır');
  } finally { delete process.env.MAP_ID; }
});

test('eksik, boş ya da başka seed\'e ait dosyası olan harita havuza giremez', () => {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'harita_')), m = { id: 'm6z', players: 6, seed: 7, stil: 'klasik' }, engel = path.join(kok, 'engel.json');
  const yaz = (yol, s = 'x') => { const p = path.join(kok, yol); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
  const mevsim = (s) => ({ overview: `assets/continent_m6z/${s}_o.webp`, overviewSmall: `assets/continent_m6z/${s}_os.webp`, tiles: [{ file: `assets/continent_m6z/${s}_0.webp` }, { empty: true }], mid: { tiles: [{ file: `assets/continent_m6z/${s}_m0.webp` }] } });
  const meta = (seed) => yaz('continent_m6z/meta.json', JSON.stringify({ seed, seasons: Object.fromEntries(MEVSIMLER.map((s) => [s, mevsim(s)])) }));
  const bak = () => eksikler(m, kok, engel);
  try {
    assert.ok(bak().length > 5, 'hiç dosya yokken');
    yaz('engel.json'); meta(7);
    for (const f of ['map_m6z.kfp', 'set_m6z.json', 'bitki_m6z.json', ...MEVSIMLER.flatMap((s) => [`map_m6z_${s}.kfp`, `map_m6z_${s}.webp`])]) yaz(`fp/${f}`);
    for (const s of MEVSIMLER) for (const e of ['o', 'os', '0', 'm0']) yaz(`continent_m6z/${s}_${e}.webp`);
    assert.deepStrictEqual(bak(), []);
    yaz('continent_m6z/frost_0.webp', '');
    assert.deepStrictEqual(bak(), ['continent_m6z/frost_0.webp'], 'boş karo');
    yaz('continent_m6z/frost_0.webp'); fs.unlinkSync(path.join(kok, 'fp', 'map_m6z.kfp'));
    assert.deepStrictEqual(bak(), ['fp/map_m6z.kfp'], 'eksik 3B paket');
    yaz('fp/map_m6z.kfp'); meta(8);
    assert.strictEqual(bak().length, 1, 'başka seed');
  } finally { fs.rmSync(kok, { recursive: true, force: true }); }
});

/** Geçici klasörde eksiksiz bir çeşit çizer; haric'te adı geçen dosyalar yazılmaz. Dosyalar bir dakika önce yazılmış görünür */
function cizim(kok, m, haric = []) {
  const eski = new Date(Date.now() - 60_000);
  const yaz = (yol, s = 'x') => { const p = path.join(kok, yol); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); fs.utimesSync(p, eski, eski); };
  const k = `continent_${m.id}`, resim = (s) => ({ overview: `assets/${k}/${s}_o.webp`, overviewSmall: `assets/${k}/${s}_os.webp`, tiles: [{ file: `assets/${k}/${s}_0.webp` }], mid: { tiles: [{ file: `assets/${k}/${s}_m0.webp` }] } });
  const hepsi = ['engel.json', ...[`map_${m.id}.kfp`, `set_${m.id}.json`, `bitki_${m.id}.json`, ...MEVSIMLER.flatMap((s) => [`map_${m.id}_${s}.kfp`, `map_${m.id}_${s}.webp`])].map((f) => `fp/${f}`),
    ...MEVSIMLER.flatMap((s) => ['o', 'os', '0', 'm0'].map((e) => `${k}/${s}_${e}.webp`))];
  for (const f of hepsi) if (!haric.includes(f)) yaz(f);
  if (!haric.includes('meta')) yaz(`${k}/meta.json`, JSON.stringify({ seed: m.seed, seasons: Object.fromEntries(MEVSIMLER.map((s) => [s, resim(s)])) }));
  return yaz;
}

test('tazele: sonradan tamamlanan harita havuza girer ve ilk çıkar; yarım ya da hâlâ yazılan harita girmez; en sık 30 sn', async () => {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'harita_')), m = { id: 'm6y', players: 6, seed: 7, stil: 'klasik' }, son = 'continent_m6y/winter_m0.webp', log = console.log;
  const asil = { id: 'm6', players: 6 }, tara = () => { t0 += 31_000; return k.tazele(t0); };
  let t0 = Date.now(), k;
  console.log = () => {};
  try {
    const yaz = cizim(kok, m, [son]);
    k = kayitKur([m], kok, () => path.join(kok, 'engel.json'));
    const torba = new Torba((n) => [asil, ...k.hazir.filter((x) => x.players === n)], k.katilan);
    assert.deepStrictEqual(k.hazir, []);
    assert.strictEqual(torba.cek(6, 'ali').id, 'm6');
    assert.strictEqual(k.tazele(t0 + 5_000), null, '30 sn dolmadan diske bakılmaz');
    await tara();
    assert.deepStrictEqual(k.hazir, [], 'tek karosu eksik harita girmez');
    // Son karo yazılıyor: dosya dolu ama tazedir
    fs.writeFileSync(path.join(kok, son), 'x'); fs.utimesSync(path.join(kok, son), new Date(t0 + 30_000), new Date(t0 + 30_000));
    await tara();
    assert.deepStrictEqual(k.hazir, [], 'hâlâ çizilen harita girmez');
    yaz(son);
    const oda = torba.cek(6, 'ali').id;
    assert.strictEqual(oda, 'm6', 'harita bitse de yeniden bakılana dek havuz aynıdır');
    await tara();
    assert.deepStrictEqual(k.hazir.map((x) => x.id), ['m6y']); assert.deepStrictEqual(k.eksik.get('m6y'), []);
    assert.strictEqual(torba.cek(6, 'ali').id, 'm6y', 'eski torbada ilk sıraya geçer');
    for (let i = 0; i < 20; i++) assert.strictEqual(torba.cek(6, `yeni${i}`).id, 'm6y', 'yeni torbada da ilk çıkar');
    const cikan = Array.from({ length: 20 }, () => torba.cek(6, 'ali').id);
    for (let i = 1; i < 20; i++) assert.notStrictEqual(cikan[i], cikan[i - 1]);
    assert.strictEqual(torba.cek(6, 'ali', 'm6').id, 'm6', 'sabitlenen harita öne geçmez, yerini korur');
    fs.rmSync(path.join(kok, son));
    assert.strictEqual(tara(), null, 'hazır haritaya yeniden bakılmaz');
    assert.strictEqual(k.hazir.length, 1);
  } finally { console.log = log; fs.rmSync(kok, { recursive: true, force: true }); }
});

test('tazele: başka tohum, bozuk meta ve boş dosya da girmez', async () => {
  const log = console.log; console.log = () => {};
  try {
    for (const boz of [(y) => y('continent_m6y/meta.json', '{"seed":7,"seas'), (y) => y('continent_m6y/meta.json', '{"seed":8,"seasons":{}}'), (y) => y('fp/map_m6y.kfp', ''), (y) => y('engel.json', '')]) {
      const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'harita_')), m = { id: 'm6y', players: 6, seed: 7, stil: 'klasik' };
      try {
        boz(cizim(kok, m));
        const k = kayitKur([m], kok, () => path.join(kok, 'engel.json'));
        await k.tazele(Date.now() + 31_000);
        assert.deepStrictEqual(k.hazir, [], String(boz));
      } finally { fs.rmSync(kok, { recursive: true, force: true }); }
    }
  } finally { console.log = log; }
});

test('havuz asıl haritayla başlar, yalnız eksiksiz çeşitleri sunar', () => {
  for (const n of [2, 3, 6, 8]) {
    const h = havuz(n);
    assert.strictEqual(h[0].id, `m${n}`);
    for (const m of h.slice(1)) { assert.strictEqual(m.players, n); assert.deepStrictEqual(eksikler(m), []); }
  }
  assert.strictEqual(haritaBul('m6', 8), null);
  assert.strictEqual(haritaBul('../m8'), null);
});

test('lobi: harita kimliği ve stili listede görünür, sabitlenen harita maça gider, boyu tutmayan yok sayılır', () => {
  const io = { to: () => ({ emit() {} }), emit() {}, sockets: { sockets: new Map() } }, lm = new LobbyManager(io, new BlitzManager(io, null));
  const soket = { id: 's1', join() {}, leave() {}, data: {}, emit() {} }, ali = { token: 'ali', nickname: 'Ali' };
  try {
    const r = lm.create(ali, soket, { mapSize: 6, map: 'm6' });
    assert.ok(!r.error, r.error);
    assert.strictEqual(r.lobby.mapId, 'm6'); assert.strictEqual(r.lobby.stil, 'klasik');
    const l = lm.current('ali');
    assert.strictEqual(l.settings.map, 'm6');
    assert.ok(!l.updateSettings('ali', { mapSize: 8 }).error);
    assert.strictEqual(l.settings.map, null, 'boyu değişince sabitleme düşer');
    assert.match(l.summary().mapId, /^m8/);
    l.state = 'countdown'; l._enterDeploy();
    assert.strictEqual(l.continent.continent.mapId, l.map.id);
    assert.strictEqual(l.continent.seed, l.map.seed);
    // Salona dönünce sıradaki maç başka haritada
    lm.torba = new Torba(() => [{ id: 'm8', players: 8, seed: 254052, stil: 'klasik' }, { id: 'm8x', players: 8, seed: 1, stil: 'klasik' }]);
    l._haritaCek();
    for (let i = 0; i < 4; i++) { const once = l.map.id; l.state = 'ended'; assert.ok(!l.returnToLobby('ali').error); assert.notStrictEqual(l.map.id, once); }
  } finally { lm.shutdown(); }
});

test('havuzdaki her çeşit: kimlik kuralı, tanınan stil, tohum puanı', () => {
  assert.strictEqual(new Set(LISTE.map((m) => m.id)).size, LISTE.length);
  for (const m of LISTE) {
    assert.match(m.id, new RegExp(`^m${m.players}[a-z]+$`));
    assert.ok(MAP_STYLES[m.stil], m.stil);
    assert.strictEqual(generateContinent(m.seed, m.players, { mapId: m.id, stil: m.stil }).mapId, m.id);
    assert.deepStrictEqual(evaluate(m.seed, m.players, m.stil).errors, [], m.id);
  }
});

// Engel ızgaraları git'tedir: denetim ağır görseller olmadan da koşar
for (const m of LISTE) test(`${m.id}: dağlar dikilince de adil, geçitler geniş, üs kurulacak düz yer var`, () => {
  assert.ok(fs.existsSync(engelYolu(m)), `engel ızgarası yok: ${path.basename(engelYolu(m))}`);
  assert.deepStrictEqual(denetle(m).hatalar, []);
});

test('denetim: rakibine ulaşamayan kale Infinity/NaN değil, açık hatadır', () => {
  const { NavGrid, FLAG_MOUNTAIN } = require('../navgrid'), asil = NavGrid.prototype._bakeStaticDist, m = LISTE[0];
  // 0. kalenin çevresi dağla kapatılır (oyunun kendi geçit açma güvencesi bu noktada bitmiştir)
  NavGrid.prototype._bakeStaticDist = function () {
    const z = this.continent.spawnZoneIds[0];
    for (let i = 0; i < this.size; i++) if (this.cellZone[i] === z && [1, -1, this.cols, -this.cols].some((d) => this.cellZone[i + d] !== z)) this.terrain[i] |= FLAG_MOUNTAIN;
    asil.call(this);
  };
  try {
    const d = denetle(m);
    assert.ok(d.hatalar.some((h) => h.startsWith('hiçbir rakibe ulaşamayan kale bölgesi')), d.hatalar.join('; '));
    assert.strictEqual(d.yuruyus, null);
    assert.ok(!/Infinity|NaN/.test(d.hatalar.join(' ')));
  } finally { NavGrid.prototype._bakeStaticDist = asil; }
});
