// 5. videonun senaryosu: sabah toplanan ordu, gece baskını, yetişen müttefikler. Birlikler oyunun kendi emirleriyle yürür ve dövüşür.
const path = require('path'), S = path.join(__dirname, '../../../server'), Heroes = require(path.join(S, 'heroes')), { UNIT_STATS, isoToLogical } = require(path.join(S, 'blitz'));
const X = 13.5765, Z = 9.6;
module.exports = (c) => {
  const T0 = +(process.env.T0 || 260), P = {}, el = (n) => [...c.players.values()].find((p) => p.nickname === n); let kurulu = false, biten = new Set(), z = {};
  const dolu = (l) => l.filter(Boolean); const kale = (p) => p.structures.find((q) => q.code === 99), birlik = (p, k) => [...c.units.values()].filter((u) => u.ownerId === p.id && u.hp > 0 && (!k || k.includes(u.kind)));
  const kmt = (p) => birlik(p, ['commander'])[0], idler = (l) => l.map((u) => u.id);
  const git = (p, l, x, y, fx, fy, zorla) => (l = dolu(l)).length && c.handleCommandUnits(p.id, { unitIds: idler(l), wx: x * X, wy: y * Z, fx, fy, forceMove: !!zorla });
  const yap = (p, l, s) => (l = dolu(l)).length && s && c.handleCommandUnits(p.id, { unitIds: idler(l), targetStructId: s.id });
  const yetenek = (p, ability, x, y) => { const h = p.heroes.commander; h.ult = 100; h.abilityAt = {}; h.lockUntil = 0; return c.handleHeroAbility(p.id, { ability, wx: x === undefined ? undefined : x * X, wy: y === undefined ? undefined : y * Z }); };
  // Asker dizisi: merkez (m), sıra genişliği, yön; türler önden arkaya
  const diz = (p, mx, mz, en, fx, fy, tur, guc) => { const L = []; for (const [k, n] of tur) for (let i = 0; i < n; i++) L.push(k); const ux = -fy, uy = fx;
    L.forEach((k, i) => { const s = Math.floor(i / en), q = i % en - (en - 1) / 2, ar = 1.25; const u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: k, wx: (mx + ux * q * ar - fx * s * 1.35) * X, wy: (mz + uy * q * ar - fy * s * 1.35) * Z, squad: 1, fx, fy, vetLvl: 3, statMult: guc }); u.stance = 'defensive'; }); };
  const kur = () => {
    kurulu = true; c._runBotStep = () => {}; Heroes.botUseAbilities = () => {}; c._tickWolfDens = () => {}; c._completeUpgrade = () => {}; c._tickAlliances = () => {}; const kacin = c._buildAvoidZones.bind(c); c._buildAvoidZones = (o, ...a) => (o === P.M.id ? null : kacin(o, ...a));
    P.D = el('Fiyort Han'); P.A = el('Kuzeyli Kurt'); P.M = el('Demir Bey'); P.R = el('Buzul Alper');
    [['D', 'Aldric', '#155dff', 5], ['A', 'Varek', '#e11422', 5], ['M', 'Maren', '#ffee00', 4], ['R', 'Rowan', '#f1f5f9', 4]].forEach(([k, ad, r, lv]) => { const p = P[k], q = kale(p); p.nickname = ad; p.color = r; p.castleLvl = lv; q.level = lv; q.hp = q.maxHp = k === 'D' ? +(process.env.KHP || 14800) : q.maxHp; });
    for (const p of c.players.values()) if (!Object.values(P).includes(p)) p.color = '#7c1cff';
    for (const u of [...c.units.values()]) c.units.delete(u.id);
    for (const q of P.D.structures) q.upg = null;
    c.alliances.clear(); c.allianceProposals.clear(); for (const p of c.players.values()) { p.teamId = 'tek_' + p.id; p.allianceId = p.allianceName = p.allianceColor = null; }
    for (const q of ['M', 'R']) c._finalizeAllianceProposal({ id: 0, senderId: P.D.id, targetId: P[q].id });
    // Sur: kuzeye bakan iki kol, ortasında kapı; köşelerde kule
    const k = kale(P.D); P.D.gold = P.D.wood = 1e6; const d = 9, sur = [], kap = [-4, -3, -2]; for (let i = -d; i <= 7; i++) { if (!kap.includes(i)) sur.push([k.gx + i, k.gy - d]); if (i > -d && !kap.includes(i)) sur.push([k.gx - d, k.gy + i]); }
    z.sur = c.handleBuildBatch(P.D.id, { tier: 2, cells: sur }); z.kule = c.handleBuildBatch(P.D.id, { tier: 5, cells: [[k.gx - d, k.gy - d], [k.gx - 5, k.gy - d], [k.gx - 1, k.gy - d], [k.gx - d, k.gy - 5], [k.gx - d, k.gy - 1], [k.gx + 7, k.gy - d], [k.gx - d, k.gy + 7]] });
    const [kx, kz] = [(k.gx - k.gy) * Math.SQRT1_2, (k.gx + k.gy) * Math.SQRT1_2]; z.k = [kx, kz];
    diz(P.A, 152, 57, 16, 1, 0, [['soldier', 64], ['paladin', 26], ['archer', 32], ['knight', 22]], 1.35);
    diz(P.D, kx, kz - 7, 8, 0, -1, [['paladin', 8], ['soldier', 14], ['archer', 10]], 1.7);
    for (const [q, x, y, fx, fy, g] of [['A', 156, 57, 1, 0, 1.9], ['D', kx, kz - 9, 0, -1, 2.6]]) hero(q, x, y, fx, fy, g);
  };
  const hero = (q, x, y, fx, fy, g) => { const p = P[q], u = c._createUnit({ ownerId: p.id, teamId: p.teamId, kind: 'commander', wx: x * X, wy: y * Z, squad: 0, fx, fy, vetLvl: 5, statMult: g }); u.hero = true; Object.assign(p.heroes.commander, { unitId: u.id, respawnAt: 0 }); return u; };
  const an = (ad, t, f) => { if (!biten.has(ad) && c.elapsed >= T0 + t) { biten.add(ad); const r = f(); z.log(`${c.elapsed.toFixed(1)} >> ${ad} ${r ? JSON.stringify(r).slice(0, 120) : ''}`); } };
  z.log = () => {};
  const adim = () => {
    if (c.elapsed < T0 - 0.05) return; if (!kurulu) { kur(); z.log('kurulum ' + JSON.stringify([z.sur, z.kule, z.k])); }
    for (const p of c.players.values()) { p.food = 5000; for (const s of p.structures) { s._trainAcc = 0; s._eliteAcc = 0; } }
    // Komutanlar öykü bitmeden düşmez; düşen de geri doğmaz
    const t = c.elapsed - T0; for (const [k, e] of [['D', 0.2], ['M', 0.35], ['R', 0.35], ['A', t < 63 ? 0.25 : 0]]) { const u = kmt(P[k]); if (u && u.hp < u.maxHp * e) u.hp = Math.ceil(u.maxHp * e); if (P[k].heroes.commander.respawnAt) P[k].heroes.commander.respawnAt = 1e9; }
    module.exports.olaylar(an, { c, P, git, yap, yetenek, birlik, kmt, kale, diz, hero, z, T0 });
  };
  return { adim, z, P };
};
module.exports.olaylar = (an, { c, P, git, yap, yetenek, birlik, kmt, kale, diz, hero, z }) => {
  const [kx, kz] = z.k, er = ['soldier', 'paladin'], ok = ['archer'], at = ['knight'], hep = [...er, ...ok, ...at];
  an('komutan safları gezer', 1, () => git(P.A, [kmt(P.A)], 156, 66, 0, 1, true));
  an('yürüyüş', 8, () => { git(P.A, birlik(P.A, hep), 187, 48, 0, 1, true); git(P.A, [kmt(P.A)], 187, 53, 0, 1, true); });
  an('nara', 34, () => yetenek(P.A, 'warcry'));
  an('hücum', 36, () => { yap(P.A, birlik(P.A, er), kale(P.D)); git(P.A, birlik(P.A, ok), kx, kz - 19, 0, 1); yap(P.A, birlik(P.A, at), kale(P.D)); yap(P.A, [kmt(P.A)], kale(P.D)); });
  an('kalkan', 42, () => yetenek(P.D, 'shieldwall'));
  an('düşman darbesi', 49, () => yetenek(P.A, 'quake'));
  an('müttefikler', 53, () => { diz(P.M, 138, 82, 9, 1, 0, [['knight', 40]], +(process.env.G || 1.2)); hero('M', 142, 82, 1, 0, 2.6); diz(P.R, 186, 124, 9, 0, -1, [['paladin', 18], ['soldier', 20], ['knight', 8]], +(process.env.G || 1.2)); hero('R', 186, 120, 0, -1, 2.6);
    git(P.M, [...birlik(P.M, at), kmt(P.M)], 166, 63, 1, 0.2, true); git(P.R, [...birlik(P.R, hep), kmt(P.R)], kx + 5, kz - 8, 0, -1); });
  an('batıdan hücum', 58.6, () => git(P.M, [...birlik(P.M, at), kmt(P.M)], kx - 5, kz - 11, 0.8, 0.6));
  an('kıyamet', 60.6, () => yetenek(P.M, 'doom'));
  an('kaçış', 62, () => { for (const u of birlik(P.A, hep)) u.hp = u.maxHp = Math.max(u.hp, 420); git(P.A, birlik(P.A, [...hep, 'commander']), 150, 50, -1, 0, true); });
  an('kovala', 64.5, () => { git(P.M, [...birlik(P.M, at)], 176, 60, -1, -0.3); });
  an('buluşma', 77, () => { git(P.M, [kmt(P.M)], kx - 2.5, kz - 10, 0, -1, true); git(P.R, [kmt(P.R)], kx + 2.5, kz - 10, 0, -1, true); git(P.D, [kmt(P.D)], kx, kz - 10, 0, -1, true); });
};
