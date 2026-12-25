// Maç istatistikleri, önemli anlar ve maç sonu özeti.
//   • Oyuncu başına sayaçlar (öldürme, kayıp, yıkım, fetih…) → maç sonu ekranı ve günlük görevler
//   • Puan geçmişi (grafik) ve liderliğin son kez el değiştirdiği an ("dönüm noktası")
//   • En büyük savaş: aynı bölgede aralıksız süren çatışmada düşen asker sayısı
// BlitzContinent örneği (c) yalnız okunur; olay göndermek için c._pushEvent kullanılır.

const SAMPLE_SEC = 20;      // puan geçmişi örnekleme aralığı
const FIGHT_GAP_SEC = 12;   // bu kadar süre kimse ölmezse o bölgedeki savaş bitmiş sayılır
const ALERT_CD_SEC = 20;    // aynı bölge için saldırı uyarısı en sık bu aralıkla

const newPlayerStats = () => ({
  kills: 0, losses: 0, wolves: 0, dens: 0, structs: 0, castles: 0, zones: 0,
  chargeKills: 0, abilities: 0, byKind: {},
});

class MatchStats {
  constructor() {
    this.players = new Map();
    this.fights = new Map();
    this.biggest = null;
    this.history = [];
    this.nextSampleAt = 0;
    this.lead = { id: null, at: 0 };
    this.alertAt = new Map();
    this.owners = null;
  }

  of(pid) {
    let s = this.players.get(pid);
    if (!s) { s = newPlayerStats(); this.players.set(pid, s); }
    return s;
  }

  add(pid, key, n = 1) {
    if (pid && pid !== 'wild') this.of(pid)[key] += n;
  }

  onUnitDeath(c, attacker, target, { charged = false } = {}) {
    const killer = attacker?.ownerId;
    const byPlayer = killer && killer !== 'wild' && killer !== target.ownerId;
    if (target.ownerId === 'wild') {
      if (byPlayer) this.add(killer, 'wolves');
      return;
    }
    this.add(target.ownerId, 'losses');
    if (byPlayer) {
      const s = this.of(killer);
      s.kills++;
      if (charged) s.chargeKills++;
      const k = attacker.kind || 'tower';
      s.byKind[k] = (s.byKind[k] || 0) + 1;
    }
    if (target.zoneId < 0) return;
    let f = this.fights.get(target.zoneId);
    if (!f || c.elapsed - f.last > FIGHT_GAP_SEC) {
      f = { zoneId: target.zoneId, at: c.elapsed, last: c.elapsed, deaths: 0 };
      this.fights.set(target.zoneId, f);
    }
    f.last = c.elapsed;
    f.deaths++;
    if (!this.biggest || f.deaths > this.biggest.deaths) this.biggest = f;
  }

  /** Bir krallığın toprağına başka bir krallık vurdu: bölge başına seyrek uyarı. Botunki yalnız insan müttefiki varsa yollanır */
  onHomeHit(c, attacker, ownerId, zoneId, x, y, isCastle = false) {
    if (!attacker?.ownerId || attacker.ownerId === 'wild' || attacker.ownerId === ownerId) return;
    const owner = c.players.get(ownerId);
    if (!owner || owner.eliminatedAt || c.zoneOwners[zoneId] !== ownerId) return;
    const key = `${ownerId}:${isCastle ? 'castle' : zoneId}`;
    if ((this.alertAt.get(key) ?? -Infinity) > c.elapsed - ALERT_CD_SEC) return;
    this.alertAt.set(key, c.elapsed);
    if (owner.isBot && ![...c.players.values()].some((p) => !p.isBot && !p.eliminatedAt && p.teamId === owner.teamId)) return;
    c._pushEvent({
      type: 'underAttack', ownerId, by: attacker.ownerId, zoneId, castle: isCastle ? 1 : 0,
      x: Number(x.toFixed(1)), y: Number(y.toFixed(1)),
    }, true);
  }

  /** Her tik: el değiştiren bölgeleri bul (fetih kutlaması, final çarpanı, istatistik) */
  trackZones(c) {
    if (!this.owners) { this.owners = c.zoneOwners.slice(); return; }
    for (let zid = 0; zid < c.zoneOwners.length; zid++) {
      const now = c.zoneOwners[zid], prev = this.owners[zid];
      if (now === prev) continue;
      this.owners[zid] = now;
      const z = c.continent.zones[zid];
      const p = now ? c.players.get(now) : null;
      if (p && z.isSpawn && p.homeZoneId === zid) continue; // maça girişteki kendi kale bölgesi fetih sayılmaz
      if (now) {
        this.add(now, 'zones');
        if (c.finaleActive) c.finaleZones.set(zid, now);
      }
      if (c.finaleZones.get(zid) !== now) c.finaleZones.delete(zid);
      c._pushEvent({
        type: 'zoneChanged', zoneId: zid, ownerId: now || null, prevId: prev || null,
        x: Number(z.cx.toFixed(1)), y: Number(z.cy.toFixed(1)), dbl: now && c.finaleActive ? 1 : 0,
      }, true);
    }
  }

  sample(c) {
    if (c.leaderId && c.leaderId !== this.lead.id) this.lead = { id: c.leaderId, at: c.elapsed };
    if (c.elapsed < this.nextSampleAt) return;
    this.nextSampleAt = c.elapsed + SAMPLE_SEC;
    const row = {};
    for (const p of c.players.values()) row[p.id] = p.eliminatedAt ? 0 : p.score;
    this.history.push({ t: Math.round(c.elapsed), s: row });
  }

  summary(c, standings) {
    const winner = standings[0]?.id || null;
    let mvp = null;
    for (const s of standings) {
      const k = this.players.get(s.id)?.kills || 0;
      if (k > 0 && (!mvp || k > mvp.kills)) mvp = { id: s.id, kills: k };
    }
    const stats = {};
    for (const s of standings) stats[s.id] = this.players.get(s.id) || newPlayerStats();
    return {
      dur: Math.round(c.elapsed),
      // Son nokta kesin sonuçtur; seasons: mevsim süreleri (sn), grafiğin alt şeridi
      history: [...this.history, { t: Math.round(c.elapsed), s: Object.fromEntries(standings.map((s) => [s.id, c.players.get(s.id)?.eliminatedAt ? 0 : s.score])) }],
      seasons: c.cfg.seasonDurs,
      stats,
      mvp,
      biggest: this.biggest && this.biggest.deaths >= 5
        ? { zoneId: this.biggest.zoneId, deaths: this.biggest.deaths, at: Math.round(this.biggest.at) } : null,
      // Liderlik son kez maçın ilk çeyreğinden sonra kazanana geçtiyse dönüm noktasıdır
      turning: winner && this.lead.id === winner && this.lead.at > c.cfg.matchDur * 0.15
        ? { id: winner, at: Math.round(this.lead.at) } : null,
    };
  }
}

module.exports = { MatchStats, newPlayerStats };
