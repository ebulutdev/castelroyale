// Headless 3-Senaryo Asker Mekaniği & Voronoi Bölge Egemenliği Doğrulama Testi
const assert = require('assert');
const { BlitzManager, BLITZ_CONFIG } = require('../server/blitz');
const { COMBAT_MATH, getUnitAggroRadius, updateAntiKite } = require('../server/unit_mechanics');

function makeFreshContinent() {
  const fakeIo = { to: () => ({ emit: () => {} }), emit: () => {} };
  const fakeDb = {
    getOrCreateProfile: () => ({ token: 'tok_test', nickname: 'TestLord', trophies: 0, league: 'Bronze' }),
    saveMatchResult: () => {},
  };
  const mgr = new BlitzManager(fakeIo, fakeDb);
  const cont = mgr.createContinent({ league: 'Bronze' });
  clearInterval(cont._timer);
  const fakeSock = { id: 's1', data: {}, join: () => {}, emit: () => {} };
  const res = cont.claimSlot({
    socket: fakeSock,
    profile: { token: 'tok_test', nickname: 'TestLord', trophies: 0, league: 'Bronze' },
    quick: true,
  });
  return { cont, myId: res.playerId };
}

function run() {
  // 0) Parametre Hiyerarşisi & Matematik Kontrolleri
  assert.strictEqual(BLITZ_CONFIG.unitStats.archer.range, 76, 'Archer range must be 76');
  assert.strictEqual(BLITZ_CONFIG.unitStats.archer.aggro, 92, 'Archer aggro must be 92');
  assert.strictEqual(BLITZ_CONFIG.unitStats.paladin.aggro, 78, 'Paladin aggro must be 78');
  assert.strictEqual(BLITZ_CONFIG.unitStats.soldier.aggro, 82, 'Soldier aggro must be 82');
  assert.strictEqual(BLITZ_CONFIG.unitStats.knight.aggro, 96, 'Knight aggro must be 96');
  assert.strictEqual(
    getUnitAggroRadius({ kind: 'archer', stance: 'aggressive' }, BLITZ_CONFIG.unitStats.archer),
    92,
    'Archer must NOT receive aggressive x1.15 aggro boost'
  );
  assert(COMBAT_MATH.UNIT_RANGES.archer.range < COMBAT_MATH.TOWER_RANGES.archer);
  assert(COMBAT_MATH.TOWER_RANGES.double < COMBAT_MATH.TOWER_RANGES.castle);
  assert(COMBAT_MATH.TOWER_RANGES.castle < COMBAT_MATH.TOWER_RANGES.catapult);

  // Anti-kite unit test (2.8s chasing faster target)
  const slowPaladin = { kind: 'paladin', chaseNoHitTime: 0, _chaseTargetId: null };
  const fastWolf = { id: 999, kind: 'wolf' };
  let timedOut = false;
  for (let i = 0; i < 30; i++) {
    timedOut = updateAntiKite(slowPaladin, fastWolf, BLITZ_CONFIG.unitStats.paladin, BLITZ_CONFIG.unitStats.wolf, 0.1, false);
  }
  assert.strictEqual(timedOut, true, 'Anti-kite must trigger after 2.8s chasing faster enemy');
  console.log('[PASS] 0) Menzil hiyerarşisi, okçu aggro ve anti-kite (2.8s) doğrulandı.');

  // 1) SENARYO 1: Kale önünde doğan askerler komşu bölgedeki kurda/düşmana sınırı aşıp gitmez
  {
    const { cont, myId } = makeFreshContinent();
    const me = cont.players.get(myId);
    const homeZid = me.homeZoneId;
    const homeZone = cont.continent.zones[homeZid];
    const myUnits = [...cont.units.values()].filter((u) => u.ownerId === myId);
    assert(myUnits.length > 0, 'Starter units must exist');
    for (const u of myUnits) {
      assert.strictEqual(u.stance, 'defensive', 'Starter units must spawn in defensive stance');
      assert.strictEqual(u.assignedZoneId, homeZid, 'Starter units must be assigned to homeZoneId');
    }

    // Komşu bölgenin merkezine düşman birlik yerleştir
    const nbZid = homeZone.neighbors.find((nid) => cont.zoneOwners[nid] !== myId);
    assert(nbZid !== undefined, 'Neighbor zone must exist');
    const nbZone = cont.continent.zones[nbZid];
    cont._createUnit({ ownerId: 'wild', teamId: 'wild', kind: 'wolf', wx: nbZone.cx, wy: nbZone.cy, denZoneId: nbZid, denWx: nbZone.cx, denWy: nbZone.cy });

    // 10 saniye simüle et
    for (let i = 0; i < 100; i++) cont._tick(0.1);

    const crossed = [...cont.units.values()].filter((u) => u.ownerId === myId && u.zoneId !== homeZid);
    assert.strictEqual(crossed.length, 0, `Home garrison must not cross into neighbor zone (crossed=${crossed.length})`);
    console.log(`[PASS] 1) Ev garnizonu sınırı aşmadı (homeZone=${homeZid}, komşu=${nbZid}, aşan=0).`);
  }

  // 2) SENARYO 2: A -> C (B üzerinden) gönderilen ordu B'deki kurt inine sapmadan C'ye ulaşır
  {
    const { cont, myId } = makeFreshContinent();
    const me = cont.players.get(myId);
    const zoneA = me.homeZoneId;
    const zA = cont.continent.zones[zoneA];

    // A'ya komşu bir B (kurt inli) ve B'ye komşu tarafsız bir C (A'ya komşu olmayan) bul
    let zoneB = -1, zoneC = -1;
    for (const nb of zA.neighbors) {
      if (cont.zoneOwners[nb] === null && cont.wolfDens.some((d) => d.zoneId === nb && !d.destroyed)) {
        const zB = cont.continent.zones[nb];
        const candC = zB.neighbors.find((nc) => nc !== zoneA && !zA.neighbors.includes(nc) && cont.zoneOwners[nc] === null && cont.continent.zones[nc]?.biome !== 'lake_fish');
        if (candC !== undefined) { zoneB = nb; zoneC = candC; break; }
      }
    }
    assert(zoneB >= 0 && zoneC >= 0, 'Must find A -> B(wolfDen) -> C(wild) chain');
    const denB = cont.wolfDens.find((d) => d.zoneId === zoneB);
    const denBStartHp = denB.hp;
    // Yalnız kendi ordumuzun vuruşları sayılır (aynı bölgedeki botlar ini kendileri yıkabilir)
    let myDenHits = 0;
    const applyDen = cont._applyDenDamage.bind(cont);
    cont._applyDenDamage = (attacker, den, ...rest) => {
      if (den === denB && myUnitIds.includes(attacker?.id)) myDenHits++;
      return applyDen(attacker, den, ...rest);
    };
    const zC = cont.continent.zones[zoneC];

    const myUnitIds = [...cont.units.values()].filter((u) => u.ownerId === myId).map((u) => u.id);
    cont.handleCommandUnits(myId, { unitIds: myUnitIds, wx: zC.cx, wy: zC.cy });

    for (const id of myUnitIds) {
      const u = cont.units.get(id);
      assert.strictEqual(u.assignedZoneId, zoneC, 'Ordered units must lock assignedZoneId to Zone C');
    }

    // 30 saniye yürü
    let everReachedC = 0;
    for (let i = 0; i < 300; i++) {
      cont._tick(0.1);
      const curInC = myUnitIds.filter((id) => cont.units.get(id)?.zoneId === zoneC).length;
      if (curInC > everReachedC) everReachedC = curInC;
    }

    assert.strictEqual(myDenHits, 0, `Army in transit must NOT attack Zone B wolf den (own hits ${myDenHits})`);
    assert(everReachedC > 0, `Army must reach Zone C (everReachedC=${everReachedC}/${myUnitIds.length})`);
    console.log(`[PASS] 2) A(${zoneA})->B(${zoneB})->C(${zoneC}) intikalinde B kurt inine sapılmadı (denB HP=${denB.hp}/${denBStartHp}), C'ye ulaşan=${everReachedC}/${myUnitIds.length}.`);
  }

  // 3) SENARYO 3: C bölgesine varan ordu C'yi temizler ve D bölgesine taşmadan C sınırında durur
  {
    const { cont, myId } = makeFreshContinent();
    const me = cont.players.get(myId);
    const zA = cont.continent.zones[me.homeZoneId];
    const zoneC = zA.neighbors.find((nid) => cont.zoneOwners[nid] === null && cont.continent.zones[nid]?.biome !== 'lake_fish');
    assert(zoneC !== undefined, 'Must find neighbor wild Zone C');
    const zC = cont.continent.zones[zoneC];
    const zoneD = zC.neighbors.find((nid) => nid !== me.homeZoneId && cont.zoneOwners[nid] !== myId && cont.continent.zones[nid]?.biome !== 'lake_fish');
    assert(zoneD !== undefined, 'Must find neighbor Zone D');
    const zD = cont.continent.zones[zoneD];

    // C'nin içine zayıf düşman yerleştir; C'ye saldır ve D'ye taşma olmadığını doğrula
    const cEnemy1 = cont._createUnit({ ownerId: 'wild', teamId: 'wild', kind: 'wolf', wx: zC.cx + 15, wy: zC.cy + 10, denZoneId: zoneC, denWx: zC.cx, denWy: zC.cy });
    cEnemy1.hp = 40;

    // Kendi birliklerimizi C'ye gönder
    const myUnitIds = [...cont.units.values()].filter((u) => u.ownerId === myId).map((u) => u.id);
    cont.handleCommandUnits(myId, { unitIds: myUnitIds, wx: zC.cx, wy: zC.cy });

    // 25 saniye simüle et ve hiçbir birliğimizin D bölgesine taşmadığını her tick'te izle
    let maxSpilledToD = 0;
    for (let i = 0; i < 250; i++) {
      cont._tick(0.1);
      const curD = myUnitIds.filter((id) => cont.units.get(id)?.zoneId === zoneD).length;
      if (curD > maxSpilledToD) maxSpilledToD = curD;
    }

    const cEnemyDead = !cont.units.has(cEnemy1.id);
    assert(cEnemyDead, 'Zone C enemy must be cleared by aggressive sweep');
    assert.strictEqual(maxSpilledToD, 0, `Army must NOT spill into Zone D after clearing Zone C (spilled=${maxSpilledToD})`);
    console.log(`[PASS] 3) C(${zoneC}) temizlendi, 25sn boyunca D(${zoneD}) bölgesine taşan=0.`);
  }

  console.log('\nTÜM 3 SENARYO VE MATEMATİK KONTROLLERİ BAŞARIYLA GEÇTİ!');
  process.exit(0);
}

run();
