// Birlik ritmi (client/js/ritim.js) ve sunucuda bekleyen birliğin tek yöne bakması: node --test server/test/ritim.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { BlitzManager } = require('../blitz');

const yukle = async () => (await import(pathToFileURL(path.join(__dirname, '../../client/js/ritim.js')).href)).ritimKur;
const DT = 1 / 60, TUR = Math.PI * 2;
const aci = (a, b) => Math.abs(a - b - TUR * Math.round((a - b) / TUR));
const evreFark = (a, b) => Math.abs(a - b - Math.round(a - b));
/** n asker, 1,2 m aralıkla 6'lı sıralar */
function birlik(n, { ilk = 1, sahip = 'pA', sq = 1, x = 0, y = 0, tur = 'soldier' } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: ilk + i, sahip, sq, tur, x: x + (i % 6) * 1.2, y: y + Math.floor(i / 6) * 1.3, vx: 0, vy: 0, yon: 0, adim: '', evre: (i * 0.618) % 1, tempo: 0,
  }));
}
function kos(R, S, us, sn, her) {
  for (let k = 0; k < Math.round(sn * 60); k++) {
    S.t += DT * 1000;
    R.basla(S.t);
    for (const u of us) { u.x += u.vx * DT; u.y += u.vy * DT; R.ekle(u.id, u.sahip, u.sq, u.tur, u.x, u.y, u.vx, u.vy, u.yon, u.adim, u.evre); }
    R.bitir();
    for (const u of us) {
      if (u.adim) { const once = u.evre + u.tempo * DT; u.evre = R.evre(u.id, once, DT); u.duzeltme = u.evre - once; }
      u.gor = R.yon(u.id, u.yon);
    }
    her?.(us);
  }
}
const yuru = (us, vx = 2.4, vy = 0, tempo = 1.6) => { for (const u of us) { u.vx = vx; u.vy = vy; u.adim = 'run'; u.tempo = tempo; } };
/** Evrelerin toplanma ölçüsü: 1 = hepsi aynı adımda, 0 = dağınık */
const uyum = (us) => Math.hypot(us.reduce((a, u) => a + Math.cos(u.evre * TUR), 0), us.reduce((a, u) => a + Math.sin(u.evre * TUR), 0)) / us.length;

test('yürüyen birlik uygun adıma girer; tempo en çok %6 sapar, evre sıçramaz', async () => {
  const R = (await yukle())(), S = { t: 1000 }, us = birlik(36);
  yuru(us);
  assert.ok(uyum(us) < 0.3, `başta dağınık: ${uyum(us)}`);
  kos(R, S, us, 14, () => { for (const u of us) assert.ok(Math.abs(u.duzeltme) <= 0.0601 * u.tempo * DT, `düzeltme ${u.duzeltme}`); });
  assert.ok(uyum(us) > 0.95, `uyum ${uyum(us)}`);
  // Robotik kopya değil: küçük kişisel pay kalır
  assert.ok(new Set(us.map((u) => (u.evre % 1).toFixed(3))).size > 12);
});

test('kuşbakışı ayarı: dağınık birlik 3 saniyede uygun adıma girer', async () => {
  const R = (await yukle())({ yonPay: 0, sapma: 0.2, tempoPay: 0.24 }), S = { t: 1000 }, us = birlik(36);
  yuru(us);
  kos(R, S, us, 3, () => { for (const u of us) assert.ok(Math.abs(u.duzeltme) <= 0.2001 * u.tempo * DT, `düzeltme ${u.duzeltme}`); });
  assert.ok(uyum(us) > 0.9, `uyum ${uyum(us)}`);
});

test('ters yöne giden ve başka tempodaki asker birliğin adımına çekilmez', async () => {
  const R = (await yukle())(), S = { t: 1000 }, us = birlik(20), ters = birlik(1, { ilk: 90, x: 3, y: 2 }), yavas = birlik(1, { ilk: 91, x: 4, y: 1 });
  yuru(us, 0.6); yuru(ters, -0.6); yuru(yavas, 0.6, 0, 1.0);
  kos(R, S, [...us, ...ters, ...yavas], 4, () => { assert.strictEqual(ters[0].duzeltme, 0); assert.strictEqual(yavas[0].duzeltme, 0); });
});

test('duran birlik ortak yöne yavaşça ve sıçramadan döner; başka işe bakan karışmaz', async () => {
  const R = (await yukle())(), S = { t: 1000 }, us = birlik(24), dovusen = birlik(1, { ilk: 80, x: 2, y: 2 }), donuk = birlik(1, { ilk: 81, x: 3, y: 3 });
  us.forEach((u, i) => { u.yon = 3 + ((i * 0.37) % 1 - 0.5) * 1.2; });     // ±34°, π sınırının iki yanı
  dovusen[0].yon = 2.2; dovusen[0].adim = 'mesgul'; donuk[0].yon = 0;
  const once = new Map();
  kos(R, S, [...us, ...dovusen, ...donuk], 4, (L) => {
    for (const u of L) { if (once.has(u.id)) assert.ok(aci(u.gor, once.get(u.id)) <= 1.8 * DT + 1e-9, `sıçrama ${u.id}`); once.set(u.id, u.gor); }
    assert.strictEqual(dovusen[0].gor, 2.2);
    assert.ok(aci(donuk[0].gor, 0) < 1e-6);
  });
  for (const a of us) for (const b of us) assert.ok(aci(a.gor, b.gor) < 0.13, `yön farkı ${aci(a.gor, b.gor)}`);
  // Sunucu yönü bir anda çevirirse görünen yön yavaş döner; yürümeye başlayınca ham yöne biner
  for (const u of us) u.yon = 1;
  let en = 0;
  kos(R, S, us, 3, (L) => { for (const u of L) { en = Math.max(en, aci(u.gor, once.get(u.id))); once.set(u.id, u.gor); } });
  assert.ok(en <= 1.8 * DT + 1e-9 && aci(us[0].gor, 1) < 0.1);
  yuru(us);
  kos(R, S, us, 1.5);
  for (const u of us) assert.strictEqual(u.gor, u.yon);
  // Kuşbakışı: kişisel yön payı kapatılınca hepsi tam aynı yöne bakar
  const K = (await yukle())({ yonPay: 0 }), ks = birlik(12);
  ks.forEach((u, i) => { u.yon = (i % 3) * 0.3; });
  kos(K, { t: 1000 }, ks, 4);
  for (const u of ks) assert.ok(aci(u.gor, ks[0].gor) < 0.01);
});

test('dağılan birlik iki topluluk olur, değerler atlamaz; yalnız asker kendi hâline döner', async () => {
  const R = (await yukle())(), S = { t: 1000 }, a = birlik(12), b = birlik(12, { ilk: 50, y: 2.6 }), us = [...a, ...b];
  for (const u of a) u.yon = 0; for (const u of b) u.yon = 0.8;
  kos(R, S, us, 4);
  assert.ok(aci(a[0].gor, b[0].gor) < 0.13, 'yan yanayken tek yön');
  const bek = us.map((u) => R.bekle(u.id));
  assert.ok(Math.max(...bek) - Math.min(...bek) < 0.25, 'bekleyiş evresi yakın');
  assert.ok(Math.max(...us.map((u) => R.dalga(u.id))) - Math.min(...us.map((u) => R.dalga(u.id))) > 0.5, 'dalga sırayla yayılır');
  for (const u of b) { u.x += 40; if (u.id === 61) u.x += 40; }
  let on = null;
  kos(R, S, us, 4, (L) => {
    const v = L.map((u) => [u.gor, R.bekle(u.id), R.dalga(u.id)]);
    if (on) v.forEach((q, i) => { assert.ok(aci(q[0], on[i][0]) < 0.04 && Math.abs(q[1] - on[i][1]) < 0.01 && Math.abs(q[2] - on[i][2]) < 0.02); });
    on = v;
  });
  assert.ok(aci(a[0].gor, 0) < 0.07 && aci(b[0].gor, 0.8) < 0.07, 'ayrılınca herkes kendi yönüne');
  assert.ok(aci(us.find((u) => u.id === 61).gor, 0.8) < 1e-3, 'yalnız asker ham yönünde');
});

test('ölen ve kaybolan kimlik silinir, yeri yeniden kullanılır; tanınmayan kimlik ham değerini alır', async () => {
  const R = (await yukle())(), S = { t: 1000 };
  kos(R, S, birlik(200), 0.2);
  assert.strictEqual(R.sayi, 200);
  const az = birlik(20);
  kos(R, S, az, 3);
  assert.strictEqual(R.sayi, 20);
  kos(R, S, [...az, ...birlik(400, { ilk: 1000, sahip: 'pB', y: 30 })], 0.2);
  assert.strictEqual(R.sayi, 420);
  assert.strictEqual(R.evre(7777, 0.4, DT), 0.4); assert.strictEqual(R.yon(7777, 2), 2);
  assert.ok(R.bekle(7777) >= 0 && R.bekle(7777) <= 1 && R.dalga(7777) >= 0 && R.dalga(7777) <= 1);
});

test('kayit(r) ekle() ile aynı sonucu verir ve çıktıyı kayda yazar', async () => {
  const kur2 = await yukle(), A = kur2(), B = kur2();
  const us = [...birlik(18), ...birlik(9, { ilk: 60, sq: 2, x: 20 }), ...birlik(5, { ilk: 90, sahip: 'wild', tur: 'wolf', x: 40 })];
  us.forEach((u, i) => { u.yon = ((i * 0.37) % 1 - 0.5) * 0.9; });
  yuru(us.slice(18, 27));
  us[4].adim = 'mesgul';
  const R = us.map((u) => ({ id: u.id, owner: u.sahip, sq: u.sq, kind: u.tur, x: 0, z: 0, vx: 0, vz: 0, sYaw: 0, phase: 0, ritimAd: '', yonF: 0, evreD: 0, bekle: 0, dalga: 0 }));
  const uyarli = new Set();
  for (let k = 0; k < 240; k++) {
    const t = 1000 + k * 20;
    if (k === 120) yuru(us.slice(0, 9), 1.2, 0.5);                       // yarısı yürümeye başlar
    A.basla(t); B.basla(t);
    us.forEach((u, i) => {
      const r = R[i];
      u.x += u.vx * 0.02; u.y += u.vy * 0.02; if (u.adim === 'run') u.evre += u.tempo * 0.02;
      r.x = u.x; r.z = u.y; r.vx = u.vx; r.vz = u.vy; r.sYaw = u.yon; r.ritimAd = u.adim; r.phase = u.evre + 3;      // evre birikerek gelir
      A.ekle(u.id, u.sahip, u.sq, u.tur, u.x, u.y, u.vx, u.vy, u.yon, u.adim, r.phase - Math.floor(r.phase));
      B.kayit(r);
    });
    A.bitir(); B.bitir();
    us.forEach((u, i) => {
      const r = R[i];
      assert.ok(Math.abs(r.yonF - (A.yon(u.id, 2) - 2)) < 1e-9 && Math.abs(r.evreD - A.evre(u.id, 0, 1)) < 1e-9);
      assert.strictEqual(r.bekle, A.bekle(u.id)); assert.strictEqual(r.dalga, A.dalga(u.id));
      if (r.yonF) uyarli.add('yön'); if (r.evreD) uyarli.add('adım');
    });
  }
  assert.strictEqual(uyarli.size, 2, 'iki düzeltme de denendi');
});

test('400 askerde kare süresi (gevşek sınır)', async (t) => {
  const R = (await yukle())(), S = { t: 1000 }, us = [];
  for (let g = 0; g < 10; g++) us.push(...birlik(40, { ilk: 1 + g * 40, sahip: `p${g % 4}`, sq: g % 3, x: (g % 5) * 14, y: Math.floor(g / 5) * 16, tur: g % 2 ? 'archer' : 'soldier' }));
  yuru(us.filter((u) => u.id % 80 < 40));
  kos(R, S, us, 5);
  const N = 600, t0 = performance.now();
  for (let k = 0; k < N; k++) {
    R.basla(S.t += 16);
    for (const u of us) R.ekle(u.id, u.sahip, u.sq, u.tur, u.x, u.y, u.vx, u.vy, u.yon, u.adim, u.evre);
    R.bitir();
    for (const u of us) { R.evre(u.id, u.evre, DT); R.yon(u.id, u.yon); R.bekle(u.id); R.dalga(u.id); }
  }
  const ms = (performance.now() - t0) / N;
  t.diagnostic(`kare başına ${ms.toFixed(3)} ms`);
  assert.ok(ms < 2, `${ms} ms`);
});

// ---------------------------------------------------------------- sunucu
function kur() {
  const io = { sockets: { sockets: new Map() }, to() { return { emit() {} }; }, emit() {} };
  const blitz = new BlitzManager(io, { claimMatchReward: () => ({ profile: null }) });
  const c = blitz.createContinent({ seed: 254052, opts: { botFill: false } });
  clearInterval(c._timer); c.status = 'running';
  const mk = (id, slot) => c._createPlayerEntity({ id, token: `tok_${id}`, nickname: id, color: '#ff0000', isBot: false, slotIndex: slot });
  const A = mk('pA', 0), B = mk('pB', 1);
  for (const d of c.wolfDens) d.destroyed = true;
  for (const u of [...c.units.values()]) if (u.ownerId === 'wild' || u.kind === 'commander') c.units.delete(u.id);
  return {
    c, A, B, done: () => { for (const cc of blitz.continents.values()) cc.destroy(); },
    kos(sec, her) { const end = c.elapsed + sec; while (c.elapsed < end) { for (const p of c.players.values()) p.food = p.wood = p.gold = 0; c._tick(); her?.(); } },
    /** Meydanın önündeki açıklıkta n asker */
    bas(p, n, wx, wy, fx = 0, fy = 1, kind = 'soldier') {
      const at = c.nav.findNearestWalkable(wx, wy, false, p.teamId, 12, p.homeZoneId), out = [];
      for (let i = 0; i < n; i++) out.push(c._createUnit({ ownerId: p.id, teamId: p.teamId, kind, wx: at.wx + (i % 4) * 15.5, wy: at.wy + Math.floor(i / 4) * 13, squad: 1, fx, fy }));
      return out;
    },
  };
}
const yon = (u) => Math.atan2(u.fy, u.fx);
const ayni = (us, ad, pay = 0.05) => { for (const u of us) assert.ok(aci(yon(u), yon(us[0])) < pay, `${ad}: birim ${u.id} ${yon(u).toFixed(2)} ↔ ${yon(us[0]).toFixed(2)}`); };

test('sunucu: emri biten birlik varınca, çizilen cephede ve durdurulunca tek yöne bakar', () => {
  const w = kur(), { c, A } = w, us = [...c.units.values()].filter((u) => u.ownerId === 'pA'), ids = us.map((u) => u.id);
  assert.ok(us.length >= 4);
  w.kos(2);
  ayni(us, 'meydan');
  assert.ok(aci(yon(us[0]), Math.atan2(A.rallyFy, A.rallyFx)) < 0.05, 'meydanın yönü');
  c.handleCommandUnits('pA', { unitIds: ids, wx: A.rallyWx + 50, wy: A.rallyWy + 30, fx: 0.6, fy: -0.8 });
  w.kos(14);
  for (const u of us) { assert.strictEqual(u.state, 'idle'); assert.ok(aci(yon(u), Math.atan2(-0.8, 0.6)) < 1e-6, 'çizilen cephe değişmez'); }
  c.handleCommandUnits('pA', { unitIds: ids, wx: A.rallyWx - 40, wy: A.rallyWy });
  w.kos(1);
  c.handleStopUnits('pA', { unitIds: ids });
  w.kos(2);
  ayni(us, 'durdurulan');
  w.done();
});

test('sunucu: ayrı emirle gelip yan yana duranlar çoğunluğun yönüne döner, uzaktaki ve çizilmiş cephe dönmez', () => {
  const w = kur(), { c, A } = w;
  c.units.clear();
  const cok = w.bas(A, 8, A.rallyWx, A.rallyWy, 1, 0), son = cok[7];
  const az = [0, 1, 2].map((i) => c._createUnit({ ownerId: 'pA', teamId: A.teamId, kind: 'soldier', wx: cok[4 + i].wx, wy: son.wy + 13, squad: 2, fx: 0, fy: 1 }));
  const uzak = c._createUnit({ ownerId: 'pA', teamId: A.teamId, kind: 'soldier', wx: cok[0].wx + 150, wy: cok[0].wy, squad: 1, fx: 0, fy: 1 });
  const yer = [...cok, ...az].map((u) => [u.wx, u.wy]);
  w.kos(2);
  ayni([...cok, ...az], 'karışık birlik');
  assert.ok(aci(yon(az[0]), 0) < 0.05, 'çoğunluğun yönü');
  assert.ok(aci(yon(uzak), Math.PI / 2) < 1e-6, 'uzaktaki kendi yönünde');
  [...cok, ...az].forEach((u, i) => assert.ok(Math.hypot(u.wx - yer[i][0], u.wy - yer[i][1]) < 6, 'yerinden oynamadı'));
  for (const u of az) { u.cmdSeq = u._cepheSeq = 999; u.cmdFx = 0; u.cmdFy = -1; }
  w.kos(2);
  for (const u of az) assert.ok(aci(yon(u), -Math.PI / 2) < 1e-6, 'çizilen cephe durur');
  ayni([...cok, ...az], 'komşusu çizilen cepheye uyar');
  w.done();
});

test('sunucu: dövüşü biten birlik önce karşısına, sonra ortak yöne bakar; dövüşen hedefine bakar', () => {
  const w = kur(), { c, A, B } = w;
  c.units.clear();
  const us = w.bas(A, 6, A.rallyWx, A.rallyWy, 1, 0, 'archer');      // okçu yerinden vurur: dövüşten sonra yürümez
  const e = c._createUnit({ ownerId: 'pB', teamId: B.teamId, kind: 'soldier', wx: us[5].wx + 6, wy: us[5].wy + 40, squad: 1 });
  let vurdu = 0, bitti = 0, baktigi = null, bakan = null, yurudu = false, bekledi = 0;
  w.kos(12, () => {
    if (c.units.has(e.id)) {
      for (const u of us) if (u.state === 'attack' && u._tgtId === e.id) {
        vurdu++; bakan = u; baktigi = yon(u);
        const x = e.wx - u.wx, y = e.wy - u.wy;
        assert.ok((x * u.fx + y * u.fy) / Math.hypot(x, y) > 0.8, 'dövüşen hedefine bakar');
      }
    } else if (!bitti) bitti = c.elapsed;
    else if (c.elapsed - bitti < 0.4 && !yurudu) {      // yerine yürüyen yürüdüğü yöne bakar, denetim yalnız durana
      if (bakan.state !== 'idle' || bakan.moveOrder) yurudu = true;
      else { bekledi++; assert.ok(aci(yon(bakan), baktigi) < 0.05, 'hemen arkasını dönmez'); }
    }
  });
  assert.ok(vurdu > 0 && bitti && bekledi, `dövüş oldu ve bitti (${vurdu} vuruş tiki, ${bekledi} bekleyiş)`);
  const kalan = us.filter((u) => c.units.has(u.id));
  assert.ok(kalan.length >= 4 && kalan.every((u) => u.state === 'idle'));
  ayni(kalan, 'dövüş sonrası');
  w.done();
});
