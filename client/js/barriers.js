// Bariyer ve kamp katmanı: oyuncunun dizdiği çit, duvar, kuleler ve kampları üç dünyada
// (kendi üssün, rakip üssü, arena) çizer. Duvarlar modülerdir: her hücre bir dikme + komşularına doğru
// yarım kollardan oluşur. Kamplar 2x2 hücre kaplar; madenci ve aşçılar kampların başında çalışır.
import { UnitArt } from './unitfx.js';
import { iso, TW2, TH2 } from './iso.js';
import { store } from './store.js';

// 1v1 döneminden kalma modül; şu an hiçbir yer çağırmıyor. Karşı takım yardımcısı store.js'ten kalktığı için burada durur
const other = (team) => (team === 'blue' ? 'red' : 'blue');

export const TIER_KIND = [null, 'wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
export const TIER_COST = [0, 1, 2, 3, 4, 5, 6];
// Boş hücreye doğrudan bu kademeden koymanın bedeli (alt kademelerin toplamı)
export const PLACE_COST = TIER_COST.map((_, i) => TIER_COST.slice(1, i + 1).reduce((a, b) => a + b, 0));
export const MAX_TIER = 6;
// Kamplar (sunucudaki CAMPS ile aynı)
export const CAMP_KIND = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout' };
export const CAMP_COST = { 11: 14, 12: 10, 13: 6, 14: 6, 15: 8 };
export const CAMP_MAX = 2;
export const isCamp = (t) => t >= 11;
const ARMS = { px: [1, 0, 0.3], nx: [-1, 0, -0.3], py: [0, 1, 0.3], ny: [0, -1, -0.3] };
// Ağaç, koru, kayalık, dağ, kuyu, korkuluk, rün taşı ve köprü giriş basamakları (sunucuyla birebir aynı)
const BLOCKED_CELLS = new Set(
  '-11,6 -11,7 -10,5 -10,6 -9,4 -9,10 -9,12 -9,13 -8,3 -8,9 -8,10 -8,11 -8,12 -8,13 -8,14 -7,2 -7,8 -7,9 -7,10 -7,11 -7,12 -7,13 -7,14 -7,15 -6,9 -6,10 -6,11 -6,12 -6,13 -6,14 -6,15 -6,16 -5,8 -5,9 -5,10 -5,11 -5,12 -5,13 -5,14 -5,15 -4,9 -3,14 -2,14 -2,20 -1,19 -1,20 -1,21 0,19 0,20 0,21 0,22 1,19 1,20 1,21 1,22 1,23 2,-7 2,-6 2,19 2,20 2,21 2,22 2,23 3,-8 3,10 3,19 3,20 3,21 3,22 3,23 4,19 4,20 4,21 4,22 4,23 4,24 5,-10 5,19 5,20 5,21 6,-11 6,19 6,20 6,21 6,24 7,-12 7,-11 7,19 7,20 7,21 8,-13 8,-12 8,-11 8,-5 8,21 9,-13 9,-12 9,-11 9,-7 9,-6 9,-5 9,-4 9,20 9,28 10,-12 10,-8 10,-7 10,-6 10,-5 11,-8 11,-7 11,-6 11,-5 11,4 11,29 12,-9 12,-8 12,27 13,-9 13,-8 13,-7 13,-6 13,-5 13,27 13,28 14,-8 14,-7 14,-6 14,-5 14,-3 14,-2 14,26 14,27 15,-7 15,-6 15,-5 15,24 15,25 15,26 16,-6 16,22 16,23 16,24 16,25 17,22 17,23 17,24 18,21 18,22 18,23 19,-3 19,-2 19,-1 19,4 19,5 19,6 19,7 19,19 19,20 19,21 19,22 20,-2 20,-1 20,3 20,4 20,5 20,6 20,7 20,8 20,19 20,20 20,21 21,-1 21,1 21,2 21,3 21,4 21,5 21,6 21,7 21,18 21,19 21,20 22,0 22,1 22,2 22,3 22,4 22,5 22,6 22,7 22,16 22,17 22,18 22,19 23,1 23,2 23,3 23,6 23,7 23,16 23,17 23,18 24,7 24,8 24,15 24,16 24,17 25,16 26,15'.split(' ')
);
const TOWER_DOOR = { x: 8.1, y: 8.1 };
const key = (x, y) => `${x},${y}`;
// bulut maskesi için yapı parçasına hücre ve takım bilgisi iliştirilir
const tag = (img, x, y, c) => {
  img._fog = { x, y, team: c.team, tier: c.tier };
  return img;
};
const campCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];

// Sunucudaki kuralın aynısı: nehir kıyısından güney dağlarına, ağaç ve kayalıkların etrafına kadar genişletilmiş alan
const FIELD_U0 = -22;
const FIELD_U1 = 22;
const FIELD_V0 = -5;
const FIELD_V1 = 41;
export const inField = (x, y) => {
  const u = x - y;
  const v = x + y;
  return u >= FIELD_U0 && u <= FIELD_U1 && v >= FIELD_V0 && v <= FIELD_V1;
};
export function canBuildAt(x, y) {
  if (!inField(x, y)) return false;
  if (Math.hypot(x - 7, y - 7) < 2.6) return false;
  return !BLOCKED_CELLS.has(key(x, y));
}

// Başlangıç hücresinden parmağın olduğu hücreye: tek eksende çizgi, iki eksende dikdörtgen çerçeve
export function lineOrRect(a, b) {
  const out = [];
  const add = (x, y) => {
    if (!out.some(([u, v]) => u === x && v === y)) out.push([x, y]);
  };
  const sx = Math.sign(b.x - a.x);
  const sy = Math.sign(b.y - a.y);
  if (!sx || !sy) {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let i = 0; i <= n; i++) add(a.x + sx * i, a.y + sy * i);
    return out;
  }
  for (let x = a.x; x !== b.x + sx; x += sx) add(x, a.y);
  for (let y = a.y; y !== b.y + sy; y += sy) add(b.x, y);
  for (let x = b.x; x !== a.x - sx; x -= sx) add(x, b.y);
  for (let y = b.y; y !== a.y - sy; y -= sy) add(a.x, y);
  return out;
}

export class BarrierLayer {
  constructor(scene, OFF, SHIFT) {
    this.scene = scene;
    this.OFF = OFF;
    this.SHIFT = SHIFT;
    this.worlds = {};
    for (const w of ['own', 'enemy', 'arena']) this.worlds[w] = { sig: '', objs: [], hits: [] };
    this.byId = new Map();
    this.ghost = [];
    this.occ = new Map(); // kendi üssün: hücre -> {x, y (yapının anahtar hücresi), tier}
    this.counts = {};
    this.bars = scene.add.graphics().setDepth(3500);
    this.grid = this.makeGrid();
    this.workers = new Map();
    this.activeMode = 'base';
  }

  _isWorldVisible(name) {
    if (this.activeMode === 'split') return true;
    const isArena = this.activeMode === 'arena' || this.activeMode === 'cine';
    return isArena ? name === 'arena' : name !== 'arena';
  }

  setActiveWorld(mode) {
    this.activeMode = mode || 'base';
    for (const name of ['own', 'enemy', 'arena']) {
      const worldOn = this._isWorldVisible(name);
      const list = this.worlds[name].objs;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (!o || !o.scene) continue;
        const vis = worldOn && !o._fogHidden;
        if (o.visible !== vis) o.setVisible(vis);
      }
    }
    for (const w of this.workers.values()) {
      const vis = this._isWorldVisible(w.world) && !w.fogHidden;
      if (w.spr.visible !== vis) w.spr.setVisible(vis);
    }
  }

  wpt(off, x, y, z = 0) {
    const p = iso(x, y, z);
    return { x: p.x + off.x, y: p.y + off.y };
  }

  sprite(name, off, x, y, depth, alpha = 1, tint = null, alwaysShader = false) {
    const s = store.manifest.sprites[name];
    const p = this.wpt(off, x, y);
    const img = this.scene.add.image(p.x, p.y, name).setOrigin(s.ax / s.w, s.ay / s.h).setScale(1 / s.k).setDepth(depth).setAlpha(alpha);
    if (tint !== null) img.setTint(tint);
    if (alpha >= 0.99 && tint === null) this.scene.climate?.attachSprite(img, name + '_n', { alwaysShader });
    return img;
  }

  // cells: Map 'x,y' -> {tier, team}; kamplarda anahtar merkezdir (x+0.5, y+0.5)
  compose(off, cells, only = null, alpha = 1, tint = null) {
    const B = store.manifest.barriers;
    const objs = [];
    const hits = [];
    for (const [k, c] of cells) {
      if (only && !only.has(k)) continue;
      const [x, y] = k.split(',').map(Number);
      const d = x + y;
      if (isCamp(c.tier)) {
        const cDef = store.manifest.camps[CAMP_KIND[c.tier]];
        const hasTorch = !!(cDef?.torches && cDef.torches.length);
        const img = this.sprite(cDef[c.team], off, x, y, d + 0.2, alpha, tint, hasTorch);
        tag(img, x, y, c);
        objs.push(img);
        hits.push({ img, x: x - 0.5, y: y - 0.5 });
        continue;
      }
      const mat = c.tier === 1 ? 'wood' : 'stone';
      for (const [arm, [dx, dy, dd]] of Object.entries(ARMS)) {
        const nb = cells.get(key(x + dx, y + dy));
        if (nb && nb.team === c.team && !isCamp(nb.tier)) objs.push(tag(this.sprite(B.walls[mat].arms[arm], off, x, y, d + dd, alpha, tint), x, y, c));
      }
      if (c.tier <= 2) {
        objs.push(tag(this.sprite(B.walls[mat].post, off, x, y, d, alpha, tint), x, y, c));
      } else {
        const tDef = B.towers[TIER_KIND[c.tier]];
        const hasTorch = !!(tDef?.torches && tDef.torches.length);
        const img = this.sprite(tDef[c.team], off, x, y, d + 0.1, alpha, tint, hasTorch);
        tag(img, x, y, c);
        objs.push(img);
        hits.push({ img, x, y });
      }
    }
    return { objs, hits };
  }

  /**
   * Bulut maskesi: kapalı parçadaki rakip yapıları ve işçileri gizlenir (ince kenar sisinin altından silüet
   * seçilmez). Parça açılınca gizli yapılar "istihbarat" animasyonuyla belirir: yukarıdan oturur, beyaz-altın
   * parlar. Dönüş: bu çağrıda ortaya çıkan rakip savunma yapısı sayısı (kule kademeleri 3–6).
   */
  fogMask(open, me, patchAt, animate) {
    let found = 0;
    const S = this.scene;
    for (const name of ['enemy', 'arena']) {
      const worldOn = this._isWorldVisible(name);
      for (const o of this.worlds[name].objs) {
        if (!o._fog || o._fog.team === me) continue;
        const pi = patchAt(o._fog.x, o._fog.y);
        const show = pi < 0 || open.has(pi);
        const wasHidden = !!o._fogHidden;
        o._fogHidden = !show;
        const wantVis = show && worldOn;
        if (o.visible !== wantVis) o.setVisible(wantVis);
        if (show && wasHidden && animate && name === 'enemy') {
          if (o._fog.tier >= 3 && o._fog.tier <= 6) found++;
          const y = o.y;
          S.tweens.killTweensOf(o);
          o.setY(y - 26).setAlpha(0).setTintFill(0xfff2c0);
          S.tweens.add({ targets: o, y, alpha: 1, duration: 420, delay: 380 + Math.random() * 260, ease: 'Back.easeOut',
            onComplete: () => S.time.delayedCall(140, () => o.clearTint()) });
        }
      }
    }
    for (const w of this.workers.values()) {
      if (w.world !== 'enemy') continue;
      const pi = patchAt(w.x, w.y);
      w.fogHidden = !(pi < 0 || open.has(pi));
      w.spr.setVisible(!w.fogHidden && this._isWorldVisible(w.world));
    }
    return found;
  }

  syncWorld(name, off, cells) {
    const w = this.worlds[name];
    const sig = [...cells].map(([k, c]) => `${k}:${c.tier}:${c.team}`).sort().join('|');
    if (sig === w.sig) return false;
    w.sig = sig;
    for (const o of w.objs) o.destroy();
    const r = this.compose(off, cells);
    w.objs = r.objs;
    w.hits = r.hits;
    w.cells = cells;
    // Bu dünyadaki kule/kamp meşale alevlerini ve ısı kaynaklarını güncelle
    const cl = this.scene.climate;
    if (cl) {
      const grp = 'b_' + name;
      cl.clearTorchGroup(grp);
      const B = store.manifest.barriers;
      const C = store.manifest.camps;
      for (const [k, c] of cells) {
        const [x, y] = k.split(',').map(Number);
        let tList = null;
        if (isCamp(c.tier)) tList = C?.[CAMP_KIND[c.tier]]?.torches;
        else if (c.tier >= 3) tList = B?.towers?.[TIER_KIND[c.tier]]?.torches;
        if (!tList || !tList.length) continue;
        const p = this.wpt(off, x, y);
        for (const o of tList) {
          const rec = cl.addTorch(grp, p.x + o[0], p.y + o[1], x + y + 0.35, {
            scale: 0.28,
            radius: 165,
            intensity: 0.92,
            world: name === 'arena' ? 'arena' : 'base',
          });
          // Bulut maskesi altındaki rakip meşaleleri de yapılarla birlikte gizlensin
          for (const ob of rec.objs) {
            tag(ob, x, y, c);
            w.objs.push(ob);
          }
        }
      }
    }
    if (!this._isWorldVisible(name)) {
      for (let i = 0; i < w.objs.length; i++) w.objs[i].setVisible(false);
    }
    return true;
  }

  // Sunucunun [x, y, kod] listesi → çizim haritası (kamplar merkezden)
  // mirror: rakibin üs koordinatı → oyuncunun bakış çerçevesi (14 − x). Arenadaki dizilişle birebir aynıdır;
  // gözcünün bulut altında gördüğü yapı savaşta da tam orada durur.
  fromBuild(list, team, mirror = false) {
    const m = new Map();
    const M = (v) => (mirror ? 14 - v : v);
    for (const [x, y, tier] of list) {
      if (isCamp(tier)) m.set(key(M(x + 0.5), M(y + 0.5)), { tier, team });
      else m.set(key(M(x), M(y)), { tier, team });
    }
    return m;
  }

  update(s) {
    const me = store.myTeam;
    const en = other(me);
    const own = this.fromBuild(s.build[me], me);
    const enemy = this.fromBuild(s.build[en], en, true);
    // Kendi üssün doluluk haritası (seçme ve önizleme için)
    this.occ = new Map();
    this.counts = {};
    for (const [x, y, tier] of s.build[me]) {
      const cells = isCamp(tier) ? campCells(x, y) : [[x, y]];
      for (const [cx, cy] of cells) this.occ.set(key(cx, cy), { x, y, tier });
      this.counts[tier] = (this.counts[tier] || 0) + 1;
    }
    if (this.syncWorld('own', this.OFF.own, own)) this.syncWorkers('own', this.OFF.own, own);
    if (this.syncWorld('enemy', this.OFF.enemy, enemy)) this.syncWorkers('enemy', this.OFF.enemy, enemy);

    // Arena: savaşta sunucunun bariyerleri (can, yıkılma), öncesinde üs düzenlerinden türetilir
    const arena = new Map();
    const inBattle = s.phase === 'battle' || s.phase === 'result' || s.phase === 'over';
    const ids = new Map();
    if (inBattle && s.barriers.length) {
      const D = (v) => (me === 'blue' ? 36 - v : v);
      for (const [id, ti, x, y, tier, hp, max] of s.barriers) {
        const team = ti === 0 ? 'red' : 'blue';
        const b = { id, x: D(x), y: D(y), tier, team, hp, max };
        ids.set(id, b);
        arena.set(key(b.x, b.y), { tier, team });
      }
    } else {
      for (const [k, c] of own) {
        const [x, y] = k.split(',').map(Number);
        arena.set(key(x + this.SHIFT, y + this.SHIFT), c);
      }
      for (const [k, c] of enemy) arena.set(k, c); // zaten bakış çerçevesinde
    }
    if (s.phase === 'battle') {
      for (const [id, b] of this.byId) {
        if (!ids.has(id)) this.debris(b);
      }
    }
    this.byId = ids;
    this.syncWorld('arena', this.OFF.arena, arena);
    this.drawBars();
  }

  drawBars() {
    const g = this.bars;
    g.clear();
    for (const b of this.byId.values()) {
      if (b.hp >= b.max) continue;
      const p = this.wpt(this.OFF.arena, b.x, b.y);
      const top = isCamp(b.tier) ? 170 : b.tier >= 3 ? 150 + (b.tier === 5 ? 60 : 0) : 70;
      const w = isCamp(b.tier) ? 60 : 34;
      g.fillStyle(0x000000, 0.6);
      g.fillRoundedRect(p.x - w / 2 - 1, p.y - top - 1, w + 2, 6, 2);
      g.fillStyle(b.team === 'red' ? 0xe04a3a : 0x3d82e6, 1);
      g.fillRoundedRect(p.x - w / 2, p.y - top, w * Math.max(0, b.hp / b.max), 4, 2);
    }
  }

  debris(b) {
    const p = this.wpt(this.OFF.arena, b.x, b.y);
    const tint = b.tier === 1 ? 0x8a5a2e : 0xa8a49a;
    const n = isCamp(b.tier) ? 2 : 1;
    this.scene.burst(p.x, p.y - 30, tint, 22 * n);
    this.scene.burst(p.x, p.y - 10, 0x6b5a45, 12 * n);
  }

  barrierPos(id) {
    const b = this.byId.get(id);
    return b ? this.wpt(this.OFF.arena, b.x, b.y, isCamp(b.tier) ? 40 : 20) : null;
  }

  shootPoint(id, second = false) {
    const b = this.byId.get(id);
    if (!b || isCamp(b.tier)) return null;
    const t = store.manifest.barriers.towers[TIER_KIND[b.tier]];
    if (!t) return null;
    const o = (second && t.shoot2) || t.shoot;
    const p = this.wpt(this.OFF.arena, b.x, b.y);
    return { x: p.x + o[0], y: p.y + o[1] };
  }

  // ---------------------------------------------------------------- işçiler (yalnızca görsel)
  // Madenci: cevheri kazar, altını kuleye taşır, geri döner. Aşçı: kazanın başında karıştırır.
  syncWorkers(world, off, cells) {
    const want = new Map();
    for (const [k, c] of cells) {
      if (c.tier === 13 || c.tier === 14) want.set(`${world}|${k}|${c.tier}`, { k, c });
    }
    for (const [id, w] of this.workers) {
      if (w.world === world && !want.has(id)) {
        w.spr.destroy();
        this.workers.delete(id);
      }
    }
    for (const [id, { k, c }] of want) {
      if (this.workers.has(id)) continue;
      const [cx, cy] = k.split(',').map(Number);
      const camp = store.manifest.camps[CAMP_KIND[c.tier]];
      const kind = (c.tier === 13 ? 'miner_' : 'cook_') + c.team;
      const u = store.manifest.units[kind];
      if (!u || !camp) continue;
      const wg = camp.work_g || [0, 0];
      const work = c.tier === 13 ? { x: cx + wg[0] + 0.28, y: cy + wg[1] + 0.2 } : { x: cx + 0.7, y: cy + 0.3 };
      const look = c.tier === 13 ? { x: cx + wg[0], y: cy + wg[1] } : { x: cx + 0.35, y: cy + 0.35 };
      const spr = this.scene.add.sprite(0, 0, 'u_' + kind, UnitArt.firstFrame(kind)).setOrigin(u.ax / u.fw, u.ay / u.fh).setScale(1 / u.k);
      this.scene.climate?.attachSprite(spr, 'u_' + kind + '_n', { unit: true, snowMul: 0.92 });
      this.workers.set(id, { world, off, kind, spr, x: work.x, y: work.y, work, look, state: 'work', t: 1 + Math.random() * 2, anim: '', cook: c.tier === 14, steam: Math.random() });
    }
  }

  tickWorkers(dt) {
    for (const w of this.workers.values()) {
      if (!this._isWorldVisible(w.world) || w.fogHidden) continue;
      let face = { x: w.look.x - w.x, y: w.look.y - w.y };
      let act = 'attack';
      if (w.cook) {
        w.steam -= dt;
        if (w.steam <= 0) {
          w.steam = 0.45;
          const p = this.wpt(w.off, w.look.x, w.look.y, 40);
          this.scene.steam(p.x, p.y);
        }
      } else {
        w.t -= dt;
        const goal = w.state === 'carry' ? TOWER_DOOR : w.state === 'back' ? w.work : null;
        if (goal) {
          act = 'walk';
          const dx = goal.x - w.x;
          const dy = goal.y - w.y;
          const d = Math.hypot(dx, dy);
          face = { x: dx, y: dy };
          const step = Math.min(d, 1.1 * dt);
          w.x += (dx / (d || 1)) * step;
          w.y += (dy / (d || 1)) * step;
          if (d < 0.05) {
            if (w.state === 'carry') {
              w.state = 'back';
              if (w.world === 'own') {
                const p = this.wpt(w.off, w.x, w.y, 30);
                this.scene.burst(p.x, p.y, 0xffd34a, 10);
              }
            } else {
              w.state = 'work';
              w.t = 2.5;
            }
          }
        } else if (w.t <= 0) w.state = 'carry';
      }
      const front = face.x + face.y >= 0 ? 'front' : 'back';
      const anim = UnitArt.key(w.kind, act === 'attack' ? 'work' : 'walk', front);
      if (anim && anim !== w.anim) {
        w.anim = anim;
        w.spr.play(anim);
      }
      UnitArt.flip(w.spr, face.x - face.y > 0);
      if (act !== 'attack') w.spr.anims.timeScale = Phaser.Math.Clamp(1.1 / UnitArt.speed(w.kind, 'walk'), 0.6, 1.6);
      else w.spr.anims.timeScale = 1;
      const p = this.wpt(w.off, w.x, w.y);
      w.spr.setPosition(p.x, p.y).setDepth(w.x + w.y + 0.3);
    }
  }

  // ---------------------------------------------------------------- düzenleme (kendi üssün)
  toGridF(wx, wy) {
    const a = (wx - this.OFF.own.x) / TW2;
    const b = (wy - this.OFF.own.y) / TH2;
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }

  toGrid(wx, wy) {
    const f = this.toGridF(wx, wy);
    return { x: Math.round(f.x), y: Math.round(f.y) };
  }

  // Kampın sol-üst hücresi: parmak 2x2 alanın ortasında olacak şekilde
  campAnchor(wx, wy) {
    const f = this.toGridF(wx, wy);
    return { x: Math.floor(f.x), y: Math.floor(f.y) };
  }

  ownAt(x, y) {
    return this.occ.get(key(x, y));
  }

  // Parmağın altındaki kendi yapın: önce hücre, sonra kule/kamp görselinin sınırları
  pickOwn(wx, wy) {
    const c = this.toGrid(wx, wy);
    if (this.ownAt(c.x, c.y)) return c;
    for (const h of [...this.worlds.own.hits].reverse()) {
      if (h.img.getBounds().contains(wx, wy)) return { x: Math.round(h.x), y: Math.round(h.y) };
    }
    return null;
  }

  makeGrid() {
    const g = this.scene.add.graphics().setDepth(-8000).setVisible(false);
    const off = this.OFF.own;
    g.lineStyle(1.8, 0xffffff, 0.22);
    for (let x = -14; x <= 32; x++) {
      for (let y = -12; y <= 32; y++) {
        if (!canBuildAt(x, y)) continue;
        const pts = [[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x + 0.5, y + 0.5], [x - 0.5, y + 0.5]].map(([u, v]) => this.wpt(off, u, v));
        g.strokePoints(pts, true);
      }
    }
    return g;
  }

  showGrid(on) {
    this.grid.setVisible(on);
  }

  // Çizim önizlemesi: yerleşebilecekler yeşil, yerleşemeyenler kırmızı
  drawGhost(cells, points, tier = 1) {
    this.clearGhost();
    const me = store.myTeam;
    const all = new Map(this.worlds.own.cells || []);
    const ok = new Set();
    const bad = new Set();
    let budget = points;
    for (const [x, y] of cells) {
      const k = key(x, y);
      if (this.occ.has(k) || all.has(k)) continue;
      const good = canBuildAt(x, y) && budget >= PLACE_COST[tier];
      if (good) budget -= PLACE_COST[tier];
      all.set(k, { tier, team: me });
      (good ? ok : bad).add(k);
    }
    this.ghost.push(...this.compose(this.OFF.own, all, ok, 0.75, 0xb8ffb0).objs);
    this.ghost.push(...this.compose(this.OFF.own, all, bad, 0.6, 0xff6a5a).objs);
    for (const o of this.ghost) o.setDepth(o.depth + 0.01);
    return [...ok].map((k) => k.split(',').map(Number));
  }

  canPlaceCamp(x, y, code, points) {
    if (points < CAMP_COST[code] || (this.counts[code] || 0) >= CAMP_MAX) return false;
    return campCells(x, y).every(([cx, cy]) => canBuildAt(cx, cy) && !this.occ.has(key(cx, cy)));
  }

  drawCampGhost(x, y, code, points) {
    this.clearGhost();
    const good = this.canPlaceCamp(x, y, code, points);
    const m = new Map([[key(x + 0.5, y + 0.5), { tier: code, team: store.myTeam }]]);
    this.ghost.push(...this.compose(this.OFF.own, m, null, good ? 0.8 : 0.55, good ? 0xc8ffc0 : 0xff6a5a).objs);
    const g = this.scene.add.graphics();
    g.fillStyle(good ? 0x80ff80 : 0xff4040, 0.25);
    g.fillPoints([[x - 0.5, y - 0.5], [x + 1.5, y - 0.5], [x + 1.5, y + 1.5], [x - 0.5, y + 1.5]].map(([u, v]) => this.wpt(this.OFF.own, u, v)), true);
    g.setDepth(-7999);
    for (const o of this.ghost) o.setDepth(o.depth + 0.01);
    this.ghost.push(g);
    return good;
  }

  markRemove(x, y) {
    this.clearGhost();
    const o = this.ownAt(x, y);
    if (!o) return;
    const k = isCamp(o.tier) ? key(o.x + 0.5, o.y + 0.5) : key(o.x, o.y);
    const m = new Map([[k, { tier: o.tier, team: store.myTeam }]]);
    this.ghost.push(...this.compose(this.OFF.own, m, null, 0.9, 0xff5040).objs);
    for (const g of this.ghost) g.setDepth(g.depth + 0.02);
  }

  clearGhost() {
    for (const o of this.ghost) o.destroy();
    this.ghost = [];
  }
}
