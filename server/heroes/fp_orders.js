// Komutan gözü (birinci şahıs) — komutanın kendi ordusuna savaş alanından verdiği taktik emirler.
//
// Desteklenen emirler (`order`):
//   • 'follow'   : BENİ TAKİP ET (sürekli dinamik refakat; komutan nereye at sürerse ordu arkasından saf halinde takip eder,
//                  komutan savaşa girince yanındaki düşmanlarla çarpışır, komutan uzaklaşınca savaşı bırakıp yetişir; tekrar basınca kapanır)
//   • 'behind'   : Tüm/seçili askerleri komutanın o anki ARKASINA taktik 3-hat saf düzeninde çağır (piyade ön, okçu arka, atlı kanat)
//   • 'flank'    : Askerleri komutanın İKİ YANINA (sol-sağ koruma kanatları) diz, komutan önü açık merkezde kalsın
//   • 'surround' : Askerleri komutanın ÇEVRESİNE yakın koruma çemberi (kalkan halkası) olarak topla
//   • 'charge'   : Bakılan yöndeki nişan alınan düşman birliği / yapısı / kurt inine odak hücum; hedef yoksa ileri cepheye taarruz yürüyüşü
//   • 'hold'     : Askerleri bulundukları yerde durdurup Mevzi Tut (defensive) duruşuna geçir
//   • 'reform'   : Dağınık orduyu bulunduğu merkezde tehdit yönüne sıkı 3-hat safa hizala
//   • 'retreat'  : Orduyu en yakın kendi Ana Kale / Sınır Karakoluna acil geri çek (+%12 hız)
//
// Sınıf süzgeci (`filter`):
//   • 'all' (varsayılan: komutan dışındaki tüm kendi askerlerin)
//   • 'infantry' (Kılıçlı + Şövalye) · 'archer' (Okçu) · 'cavalry' (Atlı)
const Control = require('./control');

const { LX, LY, num } = Control;
const ISO_Y = 0.82; // blitz.js FORM_ISO_Y

const VALID_ORDERS = new Set(['follow', 'behind', 'flank', 'surround', 'charge', 'hold', 'reform', 'retreat']);
const VALID_FILTERS = new Set(['all', 'infantry', 'archer', 'cavalry']);

const ORDER_LABELS = {
  follow: 'Beni Takip Edin!',
  behind: 'Arkamda Saf Tut!',
  flank: 'Yanımda Dizil!',
  surround: 'Yanıma Toplan!',
  charge: 'İleri Hücum!',
  hold: 'Mevzi Tut!',
  reform: 'Saf Düzeni Al!',
  retreat: 'Üsse Çekil!',
};

const FILTER_KINDS = {
  infantry: new Set(['soldier', 'paladin']),
  archer: new Set(['archer']),
  cavalry: new Set(['knight']),
};

/** Oyuncunun komutan dışındaki (ve yönetilmeyen) canlı askerlerini sınıf süzgecine göre toplar */
function selectArmy(c, playerId, filter) {
  const f = VALID_FILTERS.has(filter) ? filter : 'all';
  const kinds = FILTER_KINDS[f] || null;
  const out = [];
  for (const u of c.units.values()) {
    if (u.ownerId !== playerId || u.hp <= 0 || u.ctl || u.hero) continue;
    if (kinds && !kinds.has(u.kind)) continue;
    out.push(u);
  }
  return out;
}

/** Komutanın bakış yönünü (istemciden gelen taze yaw yönü ya da sunucudaki mevcut fx/fy) birim vektöre çevirir */
function resolveHeroFacing(hero, payload) {
  const inFx = num(payload?.fx), inFy = num(payload?.fy);
  if (Number.isFinite(inFx + inFy)) {
    const d = Math.hypot(inFx, inFy);
    if (d > 0.01 && d < 1e6) return { fx: inFx / d, fy: inFy / d };
  }
  const hd = Math.hypot(hero.fx || 0, hero.fy || 0);
  if (hd > 0.01) return { fx: hero.fx / hd, fy: hero.fy / hd };
  return { fx: 0, fy: 1 };
}

/**
 * Komutanın İKİ YANINA (sol-sağ kanat) taktik diziliş yuvaları:
 *  • Komutanın kendi ön koridoru (±22 birim) boş bırakılır ki atla rahat ileri atılabilsin ve görüşü kapanmasın.
 *  • Ön sırada Şövalye/Kılıçlılar sol ve sağ omuz hizasında, arka sırada Okçular, dış uçlarda Atlılar yer alır.
 */
function computeFlankSlots(list, hx, hy, fx, fy) {
  const rightX = -fy, rightY = fx;
  const front = [], back = [], cav = [];
  for (const u of list) {
    if (u.kind === 'archer') back.push(u);
    else if (u.kind === 'knight') cav.push(u);
    else front.push(u);
  }
  front.sort((a, b) => (a.kind === 'paladin' ? 0 : 1) - (b.kind === 'paladin' ? 0 : 1) || a.id - b.id);
  back.sort((a, b) => a.id - b.id);
  cav.sort((a, b) => a.id - b.id);

  const slots = new Map();
  const innerGap = 23;   // komutanın sağ-sol boş koridoru
  const sp = 15.8;
  const rowSp = 15.5;
  const wingCols = 4;    // her kanatta satır başına en fazla 4 asker, fazlası arka satıra geçer

  const placeSplitRows = (arr, baseDepth) => {
    for (let i = 0; i < arr.length; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const wingIdx = Math.floor(i / 2);
      const col = wingIdx % wingCols;
      const row = Math.floor(wingIdx / wingCols);
      const lat = side * (innerGap + col * sp);
      const dep = baseDepth - row * rowSp;
      slots.set(arr[i].id, {
        wx: hx + rightX * lat + fx * dep,
        wy: hy + (rightY * lat + fy * dep) * ISO_Y,
        fx,
        fy,
      });
    }
    return arr.length ? Math.ceil(Math.ceil(arr.length / 2) / wingCols) : 0;
  };

  const frontRows = placeSplitRows(front, 2);
  placeSplitRows(back, 2 - Math.max(1, frontRows) * rowSp - 4);

  // Atlılar iki dış uç kanatta
  const outerBase = innerGap + Math.min(wingCols, Math.max(1, Math.ceil(Math.max(front.length, back.length) / 2))) * sp + 4;
  for (let i = 0; i < cav.length; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2);
    const lat = side * (outerBase + (rank % 2) * 19.5);
    const dep = 4 - Math.floor(rank / 2) * 19.5;
    slots.set(cav[i].id, {
      wx: hx + rightX * lat + fx * dep,
      wy: hy + (rightY * lat + fy * dep) * ISO_Y,
      fx,
      fy,
    });
  }
  return slots;
}

/**
 * Komutanın ÇEVRESİNE yakın koruma halkası ("Yanıma Çağır"):
 *  • Okçular iç halkada (r ≈ 23), Kılıçlı/Şövalyeler koruyucu dış halkada (r ≈ 39), Atlılar hazır kanatlarda.
 *  • Herkes komutanın baktığı cepheye hazır bekler.
 */
function computeSurroundSlots(list, hx, hy, fx, fy) {
  const slots = new Map();
  const baseAng = Math.atan2(fy, fx);
  const inner = [], outer = [];
  for (const u of list) {
    if (u.kind === 'archer') inner.push(u);
    else outer.push(u);
  }
  outer.sort((a, b) => (a.kind === 'paladin' ? 0 : 1) - (b.kind === 'paladin' ? 0 : 1) || a.id - b.id);
  inner.sort((a, b) => a.id - b.id);

  const placeRing = (arr, radiusBase, capFirst) => {
    let idx = 0, ring = 0;
    while (idx < arr.length) {
      const r = radiusBase + ring * 16.5;
      const cap = Math.max(6, Math.floor((Math.PI * 2 * r) / (capFirst + ring * 2)));
      const take = Math.min(arr.length - idx, cap);
      for (let k = 0; k < take; k++) {
        const u = arr[idx++];
        const step = k === 0 ? 0 : (k % 2 === 1 ? Math.ceil(k / 2) : -Math.ceil(k / 2));
        const ang = baseAng + (step / take) * Math.PI * 2;
        slots.set(u.id, {
          wx: hx + Math.cos(ang) * r,
          wy: hy + Math.sin(ang) * r * ISO_Y,
          fx,
          fy,
        });
      }
      ring++;
    }
  };

  if (inner.length) {
    placeRing(inner, 23, 15.5);
    placeRing(outer, 39, 17);
  } else {
    placeRing(outer, 26, 16.5);
  }
  return slots;
}

/**
 * Komutanın nişan hattı (ray/cone) üzerindeki en uygun düşman hedefi (birim, yapı ya da kurt ini) bulur.
 * Menzil: ~26 metre (350 mantıksal birim), koni yarı açısı ~24°.
 */
function findAimedTarget(c, p, hx, hy, fx, fy, distMeters = 26) {
  const mfx = fx / LX, mfy = fy / LY;
  const mfl = Math.hypot(mfx, mfy) || 1;
  const dirX = mfx / mfl, dirZ = mfy / mfl;
  const px = hx / LX, pz = hy / LY;
  const cosLim = Math.cos((24 * Math.PI) / 180);

  let bestUnit = null, bestUScore = Infinity;
  for (const o of c.units.values()) {
    if (o.hp <= 0 || !c._isHostile(p.id, p.teamId, o.ownerId, o.teamId)) continue;
    const dx = o.wx / LX - px, dz = o.wy / LY - pz;
    const d = Math.hypot(dx, dz);
    if (d < 0.4 || d > distMeters) continue;
    const cos = (dx * dirX + dz * dirZ) / d;
    if (cos < cosLim) continue;
    const perp = d * Math.sqrt(Math.max(0, 1 - cos * cos));
    const score = d + perp * 3.2 - (o.hero ? 3 : 0);
    if (score < bestUScore) { bestUScore = score; bestUnit = o; }
  }
  if (bestUnit) return { mode: 'unit', id: bestUnit.id, wx: bestUnit.wx, wy: bestUnit.wy };

  let bestStruct = null, bestSScore = Infinity;
  for (const op of c.players.values()) {
    if (op.eliminatedAt || !c._isHostile(p.id, p.teamId, op.id, op.teamId)) continue;
    for (const s of op.structures) {
      if (s.hp <= 0) continue;
      const sh = s.code >= 11 && s.code !== 99 ? 0.5 : 0;
      const sx = (s.gx + sh - (s.gy + sh)) * Math.SQRT1_2;
      const sz = (s.gx + sh + (s.gy + sh)) * Math.SQRT1_2;
      const dx = sx - px, dz = sz - pz;
      const d = Math.hypot(dx, dz);
      if (d < 0.4 || d > distMeters + 4) continue;
      const cos = (dx * dirX + dz * dirZ) / d;
      if (cos < cosLim * 0.96) continue;
      const perp = d * Math.sqrt(Math.max(0, 1 - cos * cos));
      const score = d + perp * 2.8 - (s.code === 99 ? 4 : s.code >= 3 && s.code <= 6 ? 2 : 0);
      if (score < bestSScore) { bestSScore = score; bestStruct = { id: s.id, wx: sx * LX, wy: sz * LY }; }
    }
  }
  if (bestStruct) return { mode: 'struct', id: bestStruct.id, wx: bestStruct.wx, wy: bestStruct.wy };

  for (const den of c.wolfDens) {
    if (den.destroyed) continue;
    const dx = den.denWx / LX - px, dz = den.denWy / LY - pz;
    const d = Math.hypot(dx, dz);
    if (d > distMeters + 3) continue;
    const cos = d > 0.2 ? (dx * dirX + dz * dirZ) / d : 1;
    if (cos >= cosLim * 0.96) return { mode: 'den', zoneId: den.zoneId, wx: den.denWx, wy: den.denWy };
  }
  return null;
}

/** Yuva haritasındaki (`slots`) hedeflere birimleri A* rotasıyla, çarpışmalarını temizleyerek sevk eder */
function dispatchCustomFormation(c, p, list, slots, cx, cy, fx, fy, { forceRally = true, stance = 'defensive', heroZoneId = -1 } = {}) {
  let centerX = Math.max(80, Math.min(c.continent.worldW - 80, cx));
  let centerY = Math.max(80, Math.min(c.continent.worldH - 80, cy));
  if (c.nav.isTerrainBlocked(centerX, centerY, c.lakesFrozen)) {
    const near = c.nav.findNearestWalkable(centerX, centerY, c.lakesFrozen, p.teamId, 12);
    centerX = near.wx; centerY = near.wy;
  }
  const destZid = heroZoneId >= 0 ? heroZoneId : c._zoneAt(centerX, centerY, p.homeZoneId);
  const places = c._resolveSlots(list, slots, centerX, centerY, p.id, p.teamId, 2);
  const cmdSeq = c.nextCmdSeq++;
  const { cmdGroupId, groupSpeed } = c._computeCohesiveMarch(list);

  let hostileNearHero = false;
  for (const o of c.units.values()) {
    if (o.hp > 0 && c._isHostile(p.id, p.teamId, o.ownerId, o.teamId)) {
      if ((o.wx - centerX) ** 2 + (o.wy - centerY) ** 2 <= 135 * 135) { hostileNearHero = true; break; }
    }
  }

  for (const u of list) {
    const pos = places.get(u.id);
    const distToHero = Math.hypot(u.wx - centerX, u.wy - centerY);
    const pullOut = forceRally && (!hostileNearHero || distToHero > 145);
    u.assignedZoneId = destZid >= 0 ? destZid : u.zoneId;
    u.stance = stance;
    u.chaseNoHitTime = 0;
    u.isGarrisoned = false;
    u.homeCampId = null;
    u.manualTarget = null;
    u.breachStructId = null;
    u.bodyBlockUnitId = null;
    u.targetUnitId = null;
    u.targetStructId = null;
    u.targetDenZoneId = null;
    u.engagedTargetId = null;
    u.targetWx = pos.wx;
    u.targetWy = pos.wy;
    u.anchorWx = pos.wx;
    u.anchorWy = pos.wy;
    u.cmdDestWx = centerX;
    u.cmdDestWy = centerY;
    u.cmdFx = fx;
    u.cmdFy = fy;
    u.cmdGroupId = cmdGroupId;
    u.cmdSeq = cmdSeq;
    u.groupSpeed = pullOut ? 0 : groupSpeed;
    u.cmdMixed = pullOut ? 0 : groupSpeed;
    u.moveOrder = true;
    u.attackMove = !pullOut;
    u.forceMove = pullOut;
  }

  c._assignGroupPaths(list, centerX, centerY, p.teamId, { allowBreach: !forceRally || hostileNearHero });
  c.hasBurst = true;
  return { centerX, centerY };
}

/**
 * "Beni Takip Et" (`u.followHero === true`) durumundaki askerlerin komutan arkasındaki dinamik refakat yuvalarını günceller.
 * `initial === true` iken haritanın öbür ucundaki orduya ilk ortak A* koridoru (`_assignGroupPaths`) çizilir;
 * sonraki adımlarda `_stepAlongPath` açık arazide O(1) doğrudan yürütür, dağ/nehir engellerinde otomatik A* yeniler.
 */
function updateFollowEscort(c, p, hero, followers, { hx = hero.wx, hy = hero.wy, fx = hero.fx, fy = hero.fy, initial = false } = {}) {
  const fl = Math.hypot(fx, fy) || 1;
  const nfx = fx / fl, nfy = fy / fl;
  const backDist = 42 + Math.min(26, Math.floor(followers.length / 6) * 9);
  let centerX = Math.max(80, Math.min(c.continent.worldW - 80, hx - nfx * backDist));
  let centerY = Math.max(80, Math.min(c.continent.worldH - 80, hy - nfy * backDist * ISO_Y));
  if (c.nav.isTerrainBlocked(centerX, centerY, c.lakesFrozen)) {
    const near = c.nav.nearestWalkablePoint
      ? c.nav.nearestWalkablePoint(centerX, centerY, c.lakesFrozen, p.teamId, hx, hy)
      : c.nav.findNearestWalkable(centerX, centerY, c.lakesFrozen, p.teamId, 12);
    centerX = near.wx; centerY = near.wy;
  }

  const heroZid = c._zoneAt(hx, hy, hero.zoneId);
  const assignZid = heroZid >= 0 ? heroZid : c._zoneAt(centerX, centerY, p.homeZoneId);
  const slots = c.computeTacticalSlots(followers, centerX, centerY, nfx, nfy, { tight: true });
  const places = c._resolveSlots(followers, slots, centerX, centerY, p.id, p.teamId, 2);
  const cmdSeq = initial ? c.nextCmdSeq++ : 0;

  let hostileNearHero = false;
  for (const o of c.units.values()) {
    if (o.hp > 0 && c._isHostile(p.id, p.teamId, o.ownerId, o.teamId)) {
      if ((o.wx - hx) ** 2 + (o.wy - hy) ** 2 <= 155 * 155) { hostileNearHero = true; break; }
    }
  }

  let sig = followers.length;
  for (let i = 0; i < followers.length; i++) sig = (Math.imul(sig, 31) + followers[i].id) | 0;

  for (const u of followers) {
    const pos = places.get(u.id);
    const dSlot = Math.hypot(pos.wx - u.wx, pos.wy - u.wy);
    const dHero = Math.hypot(hx - u.wx, hy - u.wy);
    u.followHero = true;
    if (assignZid >= 0) u.assignedZoneId = assignZid;
    u.stance = 'aggressive';
    u.isGarrisoned = false;
    u.homeCampId = null;
    u.manualTarget = null;
    u.targetStructId = null;
    u.targetDenZoneId = null;
    u.cmdGroupId = 0;
    u.groupSpeed = 0;
    u.cmdMixed = 0;
    if (cmdSeq) u.cmdSeq = cmdSeq;

    u.anchorWx = pos.wx;
    u.anchorWy = pos.wy;
    u.targetWx = pos.wx;
    u.targetWy = pos.wy;
    u.cmdDestWx = centerX;
    u.cmdDestWy = centerY;
    u.cmdFx = nfx;
    u.cmdFy = nfy;

    // Komutanın hemen yanında aktif vuruşan askeri kılıç savururken 2 adım geri yürütüp dövüşten koparma;
    // ama komutan at sürüp uzaklaştıysa (> 165 birim) eski çatışmayı bırakıp komutanın peşinden koşsun!
    const fightingAlongside = !initial && hostileNearHero && dHero <= 155 && u.engagedTargetId !== null;
    if (dHero > 165 || initial) {
      const pullOut = !hostileNearHero || dHero > 165;
      if (pullOut) {
        u.engagedTargetId = null;
        u.targetUnitId = null;
        u.breachStructId = null;
        u.bodyBlockUnitId = null;
        u.chaseNoHitTime = 0;
      }
      u.forceMove = pullOut;
      u.attackMove = !pullOut;
      u.moveOrder = dSlot > 5;
    } else if (!fightingAlongside) {
      u.forceMove = false;
      u.attackMove = true;
      if (dSlot > 9) u.moveOrder = true;
    }
  }

  if (initial) {
    c._assignGroupPaths(followers, centerX, centerY, p.teamId, { allowBreach: false });
  }

  hero._followState = { wx: hx, wy: hy, fx: nfx, fy: nfy, sig, at: c.elapsed };
  c.hasBurst = true;
  return { centerX, centerY };
}

/**
 * Her 3 tikte bir (300 ms / 3.3 Hz) çalışır: "Beni Takip Et" modundaki birlikleri komutan hareket ettikçe
 * veya bakış yönünü kalıcı olarak çevirdikçe dinamik olarak arkasında yürütür. Takipçi yoksa maliyeti ~0'dır.
 */
function tickFollow(c) {
  if (c.status !== 'running' || (c.tickCount % 3) !== 0) return;

  let byOwner = null;
  for (const u of c.units.values()) {
    if (!u.followHero) continue;
    if (u.hp <= 0 || u.ctl || u.hero) { u.followHero = false; continue; }
    if (!byOwner) byOwner = new Map();
    let arr = byOwner.get(u.ownerId);
    if (!arr) { arr = []; byOwner.set(u.ownerId, arr); }
    arr.push(u);
  }
  if (!byOwner) return;

  for (const [ownerId, followers] of byOwner) {
    const p = c.players.get(ownerId);
    const hero = p && !p.eliminatedAt
      ? [...c.units.values()].find((u) => u.ownerId === ownerId && u.kind === 'commander' && u.hp > 0)
      : null;

    if (!hero) {
      // Komutan öldüyse takip düşer; askerler bulundukları bölgede savaşıp savunmaya geçer
      for (const u of followers) {
        u.followHero = false;
        u.forceMove = false;
        u.attackMove = true;
      }
      c.hasBurst = true;
      continue;
    }

    const hd = Math.hypot(hero.fx || 0, hero.fy || 0) || 1;
    const fx = (hero.fx || 0) / hd, fy = (hero.fy || 1) / hd;
    const st = hero._followState;
    let sig = followers.length;
    for (let i = 0; i < followers.length; i++) sig = (Math.imul(sig, 31) + followers[i].id) | 0;

    const moved = st ? Math.hypot(hero.wx - st.wx, hero.wy - st.wy) : Infinity;
    const dot = st ? (fx * st.fx + fy * st.fy) : -1;
    const turnedWide = dot < 0.45 && (c.elapsed - (st?.at || 0)) >= 0.85;

    if (!st || moved >= 16 || st.sig !== sig || turnedWide) {
      updateFollowEscort(c, p, hero, followers, { hx: hero.wx, hy: hero.wy, fx, fy, initial: false });
      continue;
    }

    // Komutan dururken bile geride kalmış / çatışması yeni bitmiş takipçileri yuvasına çek
    const heroZid = c._zoneAt(hero.wx, hero.wy, hero.zoneId);
    for (const u of followers) {
      if (heroZid >= 0) u.assignedZoneId = heroZid;
      const dHero = Math.hypot(hero.wx - u.wx, hero.wy - u.wy);
      const dSlot = Math.hypot((u.anchorWx ?? hero.wx) - u.wx, (u.anchorWy ?? hero.wy) - u.wy);
      if (dHero > 170) {
        u.engagedTargetId = null;
        u.targetUnitId = null;
        u.forceMove = true;
        u.attackMove = false;
        u.moveOrder = true;
        u.targetWx = u.anchorWx;
        u.targetWy = u.anchorWy;
      } else {
        if (u.forceMove && dHero <= 125) { u.forceMove = false; u.attackMove = true; }
        if (!u.moveOrder && !u.engagedTargetId && dSlot > 22) {
          u.targetWx = u.anchorWx;
          u.targetWy = u.anchorWy;
          u.moveOrder = true;
        }
      }
    }
  }
}

/**
 * Komutan gözünden gelen ordu emrini işler.
 * Dönen: `{ ok: true, order, filter, count, label, following?, mode?, x, y }` ya da `{ error }`.
 */
function executeHeroOrder(c, p, hero, payload = {}) {
  if (!p || p.eliminatedAt || c.status !== 'running') return { error: 'Aktif savaş yok.' };
  if (!hero || hero.hp <= 0) return { error: 'Baş Komutan savaş alanında değil.' };

  const order = typeof payload.order === 'string' ? payload.order : '';
  if (!VALID_ORDERS.has(order)) return { error: 'Geçersiz ordu emri.' };
  const filter = VALID_FILTERS.has(payload.filter) ? payload.filter : 'all';

  const list = selectArmy(c, p.id, filter);
  if (!list.length) {
    const msg = filter === 'infantry' ? 'Emir alacak piyade yok.'
      : filter === 'archer' ? 'Emir alacak okçu yok.'
      : filter === 'cavalry' ? 'Emir alacak atlı yok.'
      : 'Savaş alanında emir alacak askerin yok.';
    return { error: msg };
  }

  const unitIds = list.map((u) => u.id);
  const { fx, fy } = resolveHeroFacing(hero, payload);
  let hx = hero.wx, hy = hero.wy;
  const px = num(payload.x), py = num(payload.y);
  if (Number.isFinite(px + py) && Control.ground(px - hx, py - hy) <= 3.5 && !c.nav.isTerrainBlocked(px, py, c.lakesFrozen)) {
    hx = px; hy = py;
  }
  const heroZid = c._zoneAt(hx, hy, hero.zoneId);

  if (order === 'follow') {
    const allFollowing = list.every((u) => !!u.followHero);
    const wantOn = typeof payload.on === 'boolean' ? payload.on : !allFollowing;
    if (!wantOn) {
      for (const u of list) u.followHero = false;
      c.handleStopUnits(p.id, { unitIds });
      c.handleSetStance(p.id, { unitIds, stance: 'defensive' });
      c._pushEvent({ type: 'fpOrder', ownerId: p.id, order: 'follow', following: 0, filter, count: list.length, x: Number(hx.toFixed(1)), y: Number(hy.toFixed(1)) });
      return { ok: true, order: 'follow', following: false, filter, count: list.length, label: 'Takip Bırakıldı', x: Number(hx.toFixed(1)), y: Number(hy.toFixed(1)) };
    }
    const pt = updateFollowEscort(c, p, hero, list, { hx, hy, fx, fy, initial: true });
    c._pushEvent({ type: 'fpOrder', ownerId: p.id, order: 'follow', following: 1, filter, count: list.length, x: Number(hx.toFixed(1)), y: Number(hy.toFixed(1)) });
    return { ok: true, order: 'follow', following: true, filter, count: list.length, label: ORDER_LABELS.follow, x: Number(pt.centerX.toFixed(1)), y: Number(pt.centerY.toFixed(1)) };
  }

  // Son emir geçerlidir: o birliklerin takibi de Hücum Borusu'nun koşusu da biter (boru sonradan çalınırsa takibi o bitirir)
  for (const u of list) { u.followHero = false; u.ralUntil = 0; }

  let res;
  if (order === 'hold') {
    c.handleStopUnits(p.id, { unitIds });
    c.handleSetStance(p.id, { unitIds, stance: 'defensive' });
    res = { ok: true, order, filter, count: list.length, label: ORDER_LABELS.hold, x: Number(hx.toFixed(1)), y: Number(hy.toFixed(1)) };
  } else if (order === 'retreat') {
    const r = c.handleSetStance(p.id, { unitIds, stance: 'retreat' });
    if (r?.error) return r;
    res = { ok: true, order, filter, count: list.length, label: ORDER_LABELS.retreat, x: Number(hx.toFixed(1)), y: Number(hy.toFixed(1)) };
  } else if (order === 'reform') {
    const r = c.handleReformUnits(p.id, { unitIds });
    if (r?.error) return r;
    res = { ok: true, order, filter, count: list.length, label: ORDER_LABELS.reform, x: r.cx, y: r.cy };
  } else if (order === 'behind') {
    const backDist = 44 + Math.min(28, Math.floor(list.length / 6) * 10);
    const cx = hx - fx * backDist;
    const cy = hy - fy * backDist * ISO_Y;
    const slots = c.computeTacticalSlots(list, cx, cy, fx, fy, { tight: true });
    const pt = dispatchCustomFormation(c, p, list, slots, cx, cy, fx, fy, { forceRally: true, stance: 'defensive', heroZoneId: heroZid });
    res = { ok: true, order, filter, count: list.length, label: ORDER_LABELS.behind, x: Number(pt.centerX.toFixed(1)), y: Number(pt.centerY.toFixed(1)) };
  } else if (order === 'flank') {
    const slots = computeFlankSlots(list, hx, hy, fx, fy);
    const pt = dispatchCustomFormation(c, p, list, slots, hx, hy, fx, fy, { forceRally: true, stance: 'defensive', heroZoneId: heroZid });
    res = { ok: true, order, filter, count: list.length, label: ORDER_LABELS.flank, x: Number(pt.centerX.toFixed(1)), y: Number(pt.centerY.toFixed(1)) };
  } else if (order === 'surround') {
    const slots = computeSurroundSlots(list, hx, hy, fx, fy);
    const pt = dispatchCustomFormation(c, p, list, slots, hx, hy, fx, fy, { forceRally: true, stance: 'aggressive', heroZoneId: heroZid });
    res = { ok: true, order, filter, count: list.length, label: ORDER_LABELS.surround, x: Number(pt.centerX.toFixed(1)), y: Number(pt.centerY.toFixed(1)) };
  } else if (order === 'charge') {
    // Yol ayaktaki bir karakolla kapalıysa ordu önce ona yürür (blitz.js → _orderGate)
    const post = (r) => r.blockedBy && { ok: true, order, filter, count: list.length, mode: 'attackStruct', targetId: r.blockedBy.structId, label: 'Önce Karakol Düşmeli!', x: r.blockedBy.wx, y: r.blockedBy.wy };
    const aimed = findAimedTarget(c, p, hx, hy, fx, fy, 26);
    if (aimed?.mode === 'unit') {
      const r = c.handleCommandUnits(p.id, { unitIds, targetUnitId: aimed.id });
      if (r?.error) return r;
      res = post(r) || { ok: true, order, filter, count: list.length, mode: 'attackUnit', targetId: aimed.id, label: 'Hedefe Hücum!', x: Number(aimed.wx.toFixed(1)), y: Number(aimed.wy.toFixed(1)) };
    } else if (aimed?.mode === 'struct') {
      const r = c.handleCommandUnits(p.id, { unitIds, targetStructId: aimed.id });
      if (r?.error) return r;
      res = post(r) || { ok: true, order, filter, count: list.length, mode: 'attackStruct', targetId: aimed.id, label: 'Yapıyı Kuşat!', x: Number(aimed.wx.toFixed(1)), y: Number(aimed.wy.toFixed(1)) };
    } else if (aimed?.mode === 'den') {
      const r = c.handleCommandUnits(p.id, { unitIds, targetDenZoneId: aimed.zoneId });
      if (r?.error) return r;
      res = post(r) || { ok: true, order, filter, count: list.length, mode: 'attackDen', targetDenZoneId: aimed.zoneId, label: 'Kurt İnini Yık!', x: Number(aimed.wx.toFixed(1)), y: Number(aimed.wy.toFixed(1)) };
    } else {
      const marchDist = 185;
      let tx = Math.max(80, Math.min(c.continent.worldW - 80, hx + fx * marchDist));
      let ty = Math.max(80, Math.min(c.continent.worldH - 80, hy + fy * marchDist * ISO_Y));
      if (c.nav.isTerrainBlocked(tx, ty, c.lakesFrozen)) {
        const near = c.nav.nearestWalkablePoint(tx, ty, c.lakesFrozen, p.teamId, hx, hy);
        tx = near.wx; ty = near.wy;
      }
      const r = c.handleCommandUnits(p.id, { unitIds, wx: tx, wy: ty, fx, fy, forceMove: false });
      if (r?.error) return r;
      c.handleSetStance(p.id, { unitIds, stance: 'aggressive' });
      res = post(r) || { ok: true, order, filter, count: list.length, mode: 'attackMove', label: ORDER_LABELS.charge, x: Number(r.targetWx.toFixed(1)), y: Number(r.targetWy.toFixed(1)) };
    }
  }

  c._pushEvent({
    type: 'fpOrder',
    ownerId: p.id,
    order,
    filter,
    count: list.length,
    x: Number(hx.toFixed(1)),
    y: Number(hy.toFixed(1)),
  });
  return res;
}

module.exports = {
  VALID_ORDERS,
  VALID_FILTERS,
  ORDER_LABELS,
  selectArmy,
  computeFlankSlots,
  computeSurroundSlots,
  findAimedTarget,
  updateFollowEscort,
  tickFollow,
  executeHeroOrder,
};
