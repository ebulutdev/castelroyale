// Savaş olayları, geçici efektler ve yetenek nişanları. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, IS_MOBILE } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { TH2 } from '../iso.js';
import { sfx, battleSound } from '../sfx.js';
import { computeTacticalSlots } from '../tactics.js';
import { heavyHit, knockCorpse } from '../battlefeel.js';
import { WORLD_SCALE, ISO_ELLIPSE, FORM_ISO_Y, UNIT_LABELS, HERO_KINDS } from './base.js';

export default {
  handleCombatEvents(events) {
    if (this._fpAsleep) { this._fpNotify(events); return; }
    const cam = this.cameras.main;
    const view = cam.worldView;
    const inView = (wx, wy) => wx >= view.x - 240 && wx <= view.right + 240 && wy >= view.y - 240 && wy <= view.bottom + 240;
    // Ses yakınlığı: ekran merkezine yakın 1, ekran kenarında ~0.35, ekran dışında 0 (duyulmaz)
    const near = (wx, wy) => {
      const dx = Math.abs(wx - view.centerX) / (view.width * 0.5 + 1);
      const dy = Math.abs(wy - view.centerY) / (view.height * 0.5 + 1);
      const d = Math.max(dx, dy);
      return d > 1.15 ? 0 : Math.max(0.3, 1 - 0.6 * d);
    };

    for (const ev of events) {
      if (ev.type === 'proj') {
        const x0 = ev.x0 * WORLD_SCALE, y0 = ev.y0 * WORLD_SCALE - 34;
        const x1 = ev.x1 * WORLD_SCALE, y1 = ev.y1 * WORLD_SCALE - 22;
        const dist = Math.hypot(x1 - x0, y1 - y0);
        const dur = Phaser.Math.Clamp(dist / (ev.kind === 'rock' ? 950 : 1850), 0.18, 0.52);
        const arc = Math.min(ev.kind === 'rock' ? 220 : 135, dist * (ev.kind === 'rock' ? 0.34 : 0.20));
        this.projectiles.push({ kind: ev.kind || 'arrow', x0, y0, x1, y1, arc, t: 0, dur });
        if (ev.kind !== 'rock') battleSound('arrow', Math.max(near(x0, y0), near(x1, y1) * 0.8));
      } else if (ev.type === 'melee') {
        const x0 = ev.x0 * WORLD_SCALE, y0 = ev.y0 * WORLD_SCALE - 24;
        const x1 = ev.x1 * WORLD_SCALE, y1 = ev.y1 * WORLD_SCALE - 24;
        const ang = Math.atan2(y1 - y0, x1 - x0);
        const isWolf = ev.kind === 'wolf' || ev.kind === 'wolf_alpha';
        this.slashes.push({ x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5, ang, isWolf, t: 0, dur: 0.22 });
        if (inView(x1, y1)) {
          this.spawnBurst(x1, y1, isWolf ? 0xd93838 : 0xffe4a0, isWolf ? 5 : 4);
          if (isWolf) this._playSfxThrottled('wolfBite', 180);
          else battleSound('melee', near(x1, y1));
          if (ev.hv) { this.spawnBurst(x1, y1, 0xffffff, 5); heavyHit(this, ev); }
        }
      } else if (ev.type === 'death') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 18, ev.cause === 'winter' ? 0x84cc16 : 0x9c1212, 10);
          const uKey = this._resolveUnitKey(ev.kind, ev.o);
          const um = store.manifest?.units?.[uKey];
          const deathAnim = UnitArt.key(uKey, 'death', 'front');
          if (um && this.textures.exists('u_' + uKey)) {
            const sp = this.add.sprite(wx, wy, 'u_' + uKey, UnitArt.firstFrame(uKey))
              .setOrigin(um.ax / um.fw, um.ay / um.fh).setScale(1 / (um.k || 1.8))
              .setDepth(990 + (wy / TH2) * 10);
            if (ev.o !== 'wild') this._applyTeamShader(sp, ev.o);
            if (deathAnim) sp.play({ key: deathAnim, repeat: 0 });
            const cp = { spr: sp, t: 0, dur: 4.0 };
            knockCorpse(cp, ev);
            this.corpses.push(cp);
          }
        }
      } else if (ev.type === 'winterPoison') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 20, ev.severe ? 0x84cc16 : 0x38bdf8, 5);
          if (ev.ownerId === store.myPlayerId) {
            this._spawnFloatText(wx, wy - 56, ev.severe ? 'Açlık & Zehir!' : 'Donma!', ev.severe ? '#bef264' : '#7dd3fc');
          }
        }
      } else if (ev.type === 'spawn') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          if (inView(wx, wy)) {
            this.spawnBurst(wx, wy - 10, 0xf2cf78, 7);
            this._spawnFloatText(wx, wy - 54, `+1 ${UNIT_LABELS[ev.kind] || 'Asker'}`, '#a7f3d0');
            this._playSfxThrottled('spawn', 400);
          }
        }
      } else if (ev.type === 'heroSpawn' || ev.type === 'heroDown') {
        if (ev.ownerId === store.myPlayerId) {
          const name = UNIT_LABELS[ev.kind] || 'Kahraman';
          if (ev.type === 'heroDown') store.onToast?.(`${name} düştü! ${ev.respawnIn || 0} sn sonra Ana Kalede yeniden doğacak`, { dur: 3600 });
          else {
            const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
            if (inView(wx, wy)) {
              this.spawnBurst(wx, wy - 14, 0xfcd34d, 14);
              this._spawnFloatText(wx, wy - 70, name, '#fde68a');
            }
            this._playSfxThrottled('spawn', 400);
          }
        }
      } else if (ev.type === 'bounty') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          const lbl = ev.alpha ? `Alfa Avı! +${ev.gold}A · +${ev.food}Y` : `+${ev.gold}A · +${ev.food}Y`;
          this._spawnFloatText(wx, wy - 64, lbl, ev.alpha ? '#fcd34d' : '#fde68a');
          this.spawnBurst(wx, wy - 20, ev.alpha ? 0xf97316 : 0xf5d068, ev.alpha ? 16 : 10);
          sfx.coin?.();
        }
      } else if (ev.type === 'howl') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnRipple(wx, wy, ev.alpha ? 0xef4444 : 0xf97316);
          this._spawnFloatText(wx, wy - 62, ev.alpha ? 'Alfa Uluması!' : 'Kurt Saldırısı!', '#fdba74');
          this._playSfxThrottled(ev.alpha ? 'wolfPackHowl' : 'wolfHowl', 2400);
        }
      } else if (ev.type === 'trapSnap') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        const mine = ev.ownerId === store.myPlayerId;
        if (mine) {
          const rec = this.trapSprites.get(ev.trapId);
          if (rec && this.textures.exists('bs_wolf_trap_sprung')) { rec.key = 'bs_wolf_trap_sprung'; rec.img.setTexture(rec.key).setAlpha(1); }
        }
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 10, 0xcbd5e1, 9);
          this.spawnBurst(wx, wy - 14, 0xb91c1c, 7);
          this.spawnRipple(wx, wy, 0xd8b47c);
          this._spawnFloatText(wx, wy - 52, ev.alpha ? 'Alfa Kapanda!' : 'Kapan!', '#fca5a5');
          this._playSfxThrottled('wolfBite', 120);
          if (mine) this.cameras.main.shake(90, 0.0016);
        }
      } else if (ev.type === 'wolfRaid') {
        const tx = ev.x * WORLD_SCALE, ty = ev.y * WORLD_SCALE;
        const dx = ev.denWx * WORLD_SCALE, dy = ev.denWy * WORLD_SCALE;
        this.raidAlerts.push({ x: tx, y: ty, t: 0, dur: 5.5 });
        this.raidAlerts.push({ x: dx, y: dy, t: 0, dur: 4.0 });
        if (ev.targetPlayerId === store.myPlayerId) {
          this._playSfxThrottled('wolfPackHowl', 3000);
          store.onWolfRaid?.(ev);
        } else if (inView(dx, dy) || inView(tx, ty)) {
          this._playSfxThrottled('wolfPackHowl', 3500);
        }
      } else if (ev.type === 'denDestroyed') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        this.spawnBurst(wx, wy - 28, 0x9ca3af, 20);
        this.spawnBurst(wx, wy - 22, 0xf5d068, 12);
        this.spawnRipple(wx, wy, 0xf2cf78);
        if (inView(wx, wy)) {
          this.cameras.main.shake(160, 0.0032);
          sfx.denCollapse?.();
        }
        if (ev.ownerId === store.myPlayerId) {
          this._spawnFloatText(wx, wy - 76, `Kurt İni Yıkıldı! +${ev.gold}A · +${ev.food}Y`, '#fde68a');
          if (!inView(wx, wy)) sfx.denCollapse?.();
        }
      } else if (ev.type === 'charge') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnRipple(wx, wy, 0xfde047);
          this.spawnBurst(wx, wy - 18, 0xfef08a, 10);
          this._playSfxThrottled('warcry', 5000);
        }
      } else if (ev.type === 'structDestroyed') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 26, 0xd8b47c, 16);
          this.cameras.main.shake(120, 0.0025);
          this._playSfxThrottled('crumble', 350);
        }
      } else if (ev.type === 'warcry') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.shockwaves.push({ x: wx, y: wy, r: ev.r * WORLD_SCALE, t: 0, dur: 0.7 });
          this._spawnFloatText(wx, wy - 84, 'Savaş Narası!', '#fde68a');
          this._playSfxThrottled('warcry', 600);
        }
      } else if (ev.type === 'breach') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 8, 0xd8c39a, 14);
          this.spawnRipple(wx, wy, 0xfde047);
          this._playSfxThrottled('attack', 350);
          const rec = this.unitSprites.get(ev.unitId);
          if (rec) rec.dustUntil = this.time.now + 550;
        }
      } else if (ev.type === 'underAttack') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          this.raidAlerts.push({ x: wx, y: wy, t: 0, dur: 4.5 });
          // Oyuncu zaten oraya bakıyorsa yalnız haritadaki halka yeter
          const seen = cam.zoom >= 0.14 && wx > view.x && wx < view.right && wy > view.y && wy < view.bottom;
          if (!seen) store.onUnderAttack?.(ev);
        }
      } else if (ev.type === 'zoneChanged') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (ev.ownerId === store.myPlayerId && inView(wx, wy)) {
          this.shockwaves.push({ x: wx, y: wy, r: 420, t: 0, dur: 0.9 });
          this.spawnBurst(wx, wy - 20, 0xf5d068, 22);
          this._spawnFloatText(wx, wy - 90, ev.dbl ? 'Bölge fethedildi! Çift puan' : 'Bölge fethedildi!', '#fde68a');
        }
        store.onZoneChanged?.(ev);
      } else if (ev.type === 'finale') {
        store.onFinale?.(ev);
      } else if (ev.type === 'upgradeDone') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 26, 0xf2cf78, 14);
          this.spawnRipple(wx, wy, 0xf5d482);
        }
        if (ev.ownerId === store.myPlayerId) {
          const lbl = ev.toLv ? `Sv.${ev.toLv} Hazır!` : 'Yükseltildi!';
          this._spawnFloatText(wx, wy - 76, lbl, '#fde68a');
          (sfx.upgrade || sfx.build)?.();
        }
      } else if (
        ev.type === 'allianceProposed' ||
        ev.type === 'allianceFormed' ||
        ev.type === 'allianceBroken' ||
        ev.type === 'allianceRejected'
      ) {
        this.redrawBorders(true);
        this._syncSlotLabels();
        store.onDiplomacyEvent?.(ev);
      }
    }
  },

  _spawnFloatText(wx, wy, text, color = '#ffefc2') {
    const tx = this.add.text(wx, wy, text, {
      fontFamily: 'Manrope, -apple-system, sans-serif', fontSize: '20px', fontStyle: '800',
      color, stroke: '#09121d', strokeThickness: 4, padding: { x: 2, y: 3 },
    }).setOrigin(0.5).setDepth(8950);
    this.floatTexts.push({ tx, t: 0, dur: 1.35 });
  },

  /** Uçuşan geçici efektleri at: dönüşte eski savaşın kalıntısı oynamasın */
  _clearTransientFx() {
    for (const c of this.corpses) c.spr.destroy();
    for (const f of this.floatTexts) f.tx.destroy();
    this.corpses.length = this.floatTexts.length = 0;
    this.projectiles.length = this.slashes.length = this.bursts.length = this.ripples.length = 0;
    this.shockwaves.length = this.raidAlerts.length = this.ghostSlots.length = this.ghostArcs.length = 0;
    this.focusTargetFx = null;
  },

  _clearDynamicSprites() {
    for (const o of this.structObjs) o.destroy();
    this.structObjs = [];
    this._cellObjs = new Map();
    this._structRec = new Map();
    for (const b of this.structBadges) b.destroy();
    this.structBadges = [];
    for (const w of this.structWorkers) w.destroy();
    this.structWorkers = [];
    this._clearGhost();
    for (const u of this.unitSprites.values()) {
      u.spr.destroy(); u.shadow.destroy(); u.selRing.destroy(); u.prevRing.destroy();
    }
    this.unitSprites.clear();
    for (const d of this.wolfDenSprites.values()) { d.img.destroy(); for (const t of d.totems || []) t.destroy(); }
    this.wolfDenSprites.clear();
    for (const t of this.trapSprites.values()) t.img.destroy();
    this.trapSprites.clear();
    this.raidAlerts = [];
    this.shockwaves = [];
    for (const c of this.corpses) c.spr.destroy();
    this.corpses = [];
    for (const f of this.floatTexts) f.tx.destroy();
    this.floatTexts = [];
    this.projectiles = [];
    this.slashes = [];
    this.ghostSlots = [];
    this.ghostArcs = [];
    this.focusTargetFx = null;
    this.formAim = null;
    for (const sb of this.squadBadges || []) sb.cont.setVisible(false);
    for (const am of this.armyMarkers || []) am.cont.setVisible(false);
    for (const ub of this.upgradeBadges || []) ub.cont.setVisible(false);
    this._armyMarkerHits = [];
    this.torchGlows = [];
    this.allOcc.clear();
    this.ownOcc.clear();
    this.ownHits = [];
    this.allHits = [];
    this._lastStructSig = '';
    this._cancelSelBox();
  },

  spawnRipple(wx, wy, color = 0xf0c563) {
    this.ripples.push({ wx, wy, color, t: 0, dur: 0.48 });
  },

  spawnBurst(wx, wy, color = 0xd8b47c, count = 8) {
    // Ekran dışındaki kıvılcımlar hiç üretilmez; mobilde ve kalabalık savaşta parçacık sayısı sınırlı
    const v = this.cameras.main.worldView;
    if (wx < v.x - 200 || wx > v.right + 200 || wy < v.y - 200 || wy > v.bottom + 200) return;
    if (this.bursts.length > (IS_MOBILE ? 90 : 260)) return;
    if (IS_MOBILE) count = Math.ceil(count / 2);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 35 + Math.random() * 85;
      this.bursts.push({ x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, col: color, t: 0, dur: 0.35 + Math.random() * 0.2, r: 3 + Math.random() * 3 });
    }
  },

  spawnFormationPreview(wx, wy, fx, fy, { tight = false, dur = 0.90 } = {}) {
    const selList = this._getSelectedUnitSprites();
    if (!selList.length) return;
    const slots = computeTacticalSlots(selList, wx, wy, fx, fy, { tight, scale: WORLD_SCALE });
    this.ghostSlots = slots.map((s) => ({
      wx: s.wx, wy: s.wy, kind: s.kind, role: s.role, fx: s.fx, fy: s.fy, t: 0, dur,
    }));
    if (slots.arcInfo) {
      this.ghostArcs.push({ ...slots.arcInfo, t: 0, dur });
    }
  },

  /** Yarma Hücumu nişanı: menzil halkası ve (farede) imlece doğru dalış şeridi */
  _drawAbilityAim() {
    const ab = store.config?.heroAbilities?.commander?.[store.abilityAim];
    const h = [...this.unitSprites.values()].find((u) => u.ownerId === store.myPlayerId && u.heroic);
    if (!ab || !h) return;
    const r = ab.range * WORLD_SCALE, w = ab.width * WORLD_SCALE;
    const g = this.fxGfx, inv = Phaser.Math.Clamp(1 / this.cameras.main.zoom, 1, 4);
    g.lineStyle(1.6 * inv, 0xfcd34d, 0.55).strokeCircle(h.curX, h.curY, r);
    if (IS_MOBILE) return;
    const p = this.input.activePointer, wp = this.cameras.main.getWorldPoint(p.x, p.y);
    const d = Math.hypot(wp.x - h.curX, wp.y - h.curY) || 1;
    const dx = (wp.x - h.curX) / d, dy = (wp.y - h.curY) / d;
    g.fillStyle(0xfcd34d, 0.18).fillPoints([
      { x: h.curX - dy * w, y: h.curY + dx * w }, { x: h.curX + dx * r - dy * w, y: h.curY + dy * r + dx * w },
      { x: h.curX + dx * r + dy * w, y: h.curY + dy * r - dx * w }, { x: h.curX + dy * w, y: h.curY - dx * w },
    ], true);
    g.lineStyle(2.4 * inv, 0xfcd34d, 0.9).lineBetween(h.curX, h.curY, h.curX + dx * r, h.curY + dy * r);
  },

  /** Yönlü izometrik mevzi elipsi + bakış açısını gösteren V-oku (chevron) */
  _drawDirectionalSlot(g, gs, a, sc = 1.0) {
    const roleCol = gs.role === 'command' ? 0xfff0b0 : gs.role === 'back' ? 0x9ec5e8 : gs.role === 'flank' ? 0xe89b48 : 0xe5c168;
    const isBig = gs.kind === 'knight' || gs.kind === 'paladin' || HERO_KINDS.has(gs.kind);
    const rw = (HERO_KINDS.has(gs.kind) ? 46 : isBig ? 36 : 28) * sc;
    const rh = rw * ISO_ELLIPSE;
    g.fillStyle(roleCol, a * 0.13).fillEllipse(gs.wx, gs.wy, rw, rh);
    g.lineStyle(2.4, 0x070d14, a * 0.45).strokeEllipse(gs.wx, gs.wy + 1, rw + 1, rh + 1);
    g.lineStyle(1.6, roleCol, a * 0.78).strokeEllipse(gs.wx, gs.wy, rw, rh);

    const fx = gs.fx || 0, fy = gs.fy || 1;
    const rx = -fy, ry = fx;
    const chL = (isBig ? 10.5 : 8.6) * sc;
    const chW = (isBig ? 9.0 : 7.4) * sc;
    const tipX = gs.wx + fx * chL;
    const tipY = gs.wy + fy * chL * ISO_ELLIPSE;
    const lX = gs.wx + (-fx * chL * 0.46 - rx * chW);
    const lY = gs.wy + (-fy * chL * 0.46 - ry * chW) * ISO_ELLIPSE;
    const rX = gs.wx + (-fx * chL * 0.46 + rx * chW);
    const rY = gs.wy + (-fy * chL * 0.46 + ry * chW) * ISO_ELLIPSE;

    g.lineStyle(3.2, 0x070d14, a * 0.56);
    g.beginPath(); g.moveTo(lX, lY + 1); g.lineTo(tipX, tipY + 1); g.lineTo(rX, rY + 1); g.strokePath();
    g.lineStyle(2.0, roleCol, a * 0.96);
    g.beginPath(); g.moveTo(lX, lY); g.lineTo(tipX, tipY); g.lineTo(rX, rY); g.strokePath();
  },

  /** Ön hattın önünde fırçalanmış altın cephe yayı ve merkez hücum oku */
  _drawFrontArc(g, arc, a) {
    const { cx, cy, fx, fy, frontDep, halfW } = arc;
    const rightX = -fy, rightY = fx;
    const pts = [];
    const steps = 12;
    for (let s = 0; s <= steps; s++) {
      const t = -1 + (2 * s) / steps;
      const lat = t * halfW;
      const dep = frontDep + (1 - t * t) * 18;
      pts.push({
        x: cx + rightX * lat + fx * dep,
        y: cy + (rightY * lat + fy * dep) * FORM_ISO_Y,
      });
    }
    g.lineStyle(3.8, 0x070d14, a * 0.48);
    g.beginPath();
    pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(pt.x, pt.y + 1.5) : g.lineTo(pt.x, pt.y + 1.5)));
    g.strokePath();

    g.lineStyle(2.1, 0xe5c168, a * 0.92);
    g.beginPath();
    pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(pt.x, pt.y) : g.lineTo(pt.x, pt.y)));
    g.strokePath();

    const mid = pts[Math.floor(steps / 2)];
    const tipX = mid.x + fx * 12, tipY = mid.y + fy * 12 * ISO_ELLIPSE;
    const w1X = mid.x + (-fx * 4 - rightX * 8.5), w1Y = mid.y + (-fy * 4 - rightY * 8.5) * ISO_ELLIPSE;
    const w2X = mid.x + (-fx * 4 + rightX * 8.5), w2Y = mid.y + (-fy * 4 + rightY * 8.5) * ISO_ELLIPSE;
    g.lineStyle(2.2, 0xfff0c2, a * 0.96);
    g.beginPath(); g.moveTo(w1X, w1Y); g.lineTo(tipX, tipY); g.lineTo(w2X, w2Y); g.strokePath();
  },

  /** Kraliyet Toplanma Meydanı Sancağı (Rally Pennant) — izometrik taban + dalgalanan hanedan flaması */
  _drawRallyPennant(g, time, camZoom) {
    const me = store.players?.[store.myPlayerId];
    if (!me || !Number.isFinite(me.rallyWx) || !Number.isFinite(me.rallyWy) || (me.rallyWx === 0 && me.rallyWy === 0)) return;
    const rx = me.rallyWx * WORLD_SCALE;
    const ry = me.rallyWy * WORLD_SCALE;
    const fx = Number.isFinite(me.rallyFx) ? me.rallyFx : 0;
    const fy = Number.isFinite(me.rallyFy) ? me.rallyFy : 1;
    const kCol = parseInt(String(me.color || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;

    const castleSelected = store.selectedStructIds.size === 1
      && (store.structures || []).some((s) => s.id === [...store.selectedStructIds][0] && s.code === 99 && s.ownerId === store.myPlayerId);
    const activePulse = store.rallyPlacementMode || castleSelected;
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.005);

    // Şifa artık halka ile değil, sancağın bölgesinin tamamında geçerli ve sancak/karakolun sıcak ışığıyla hissettirilir.
    // Yalnız buz üstünde kırmızı soğuk uyarısı kalır (tehlike bilgisi).
    const healRadWorld = (store.config?.mechanics?.RALLY_HEAL_RADIUS || 85) * WORLD_SCALE;
    const isIce = me.rallyTerrain === 'ice';
    if (isIce) {
      const auraAlpha = activePulse ? (0.09 + pulse * 0.05) : (0.045 + pulse * 0.025);
      const strokeAlpha = activePulse ? (0.48 + pulse * 0.22) : (0.24 + pulse * 0.12);
      g.fillStyle(0xef4444, auraAlpha).fillEllipse(rx, ry, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
      g.lineStyle(1.8, 0xef4444, strokeAlpha).strokeEllipse(rx, ry, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
    } else {
      // Sıcak altın ışık havuzu (katmanlı, kenarsız; halka çizgisi yok)
      for (let li = 0; li < 3; li++) {
        const rr = (30 + li * 14) * (1 + 0.05 * pulse);
        g.fillStyle(0xffc46b, (0.07 - li * 0.02) * (0.8 + 0.4 * pulse)).fillEllipse(rx, ry, rr * 2, rr * 2 * ISO_ELLIPSE);
      }
    }

    if (activePulse) {
      const aw = 68 + pulse * 14;
      g.fillStyle(0xe5c168, 0.10 + pulse * 0.08).fillEllipse(rx, ry, aw, aw * ISO_ELLIPSE);
      g.lineStyle(2.0, 0xf5d482, 0.55 + pulse * 0.35).strokeEllipse(rx, ry, aw, aw * ISO_ELLIPSE);
    }

    // İzometrik bronz/altın zemin kaidesi + cephe V-oku
    const bw = 34, bh = bw * ISO_ELLIPSE;
    g.fillStyle(0x09111a, 0.46).fillEllipse(rx, ry + 1.5, bw + 4, bh + 3);
    g.fillStyle(0xe5c168, 0.18).fillEllipse(rx, ry, bw, bh);
    g.lineStyle(2.0, 0xe5c168, 0.88).strokeEllipse(rx, ry, bw, bh);
    const rgtX = -fy, rgtY = fx;
    const tipX = rx + fx * 15, tipY = ry + fy * 15 * ISO_ELLIPSE;
    const lX = rx + fx * 6 - rgtX * 8, lY = ry + (fy * 6 - rgtY * 8) * ISO_ELLIPSE;
    const rX = rx + fx * 6 + rgtX * 8, rY = ry + (fy * 6 + rgtY * 8) * ISO_ELLIPSE;
    g.lineStyle(1.9, 0xfff0c2, 0.90);
    g.beginPath(); g.moveTo(lX, lY); g.lineTo(tipX, tipY); g.lineTo(rX, rY); g.strokePath();

    // Sancak direği + altın mızrak tepesi + dalgalanan krallık kırlangıç flaması
    const poleH = 44;
    const wave = Math.sin(time * 0.0048) * 3.2;
    g.lineStyle(4.0, 0x070d14, 0.65).lineBetween(rx + 1, ry + 1, rx + 1, ry - poleH + 1);
    g.lineStyle(2.4, 0xd8b46c, 0.96).lineBetween(rx, ry, rx, ry - poleH);

    const fyTop = ry - poleH + 2;
    const flagPts = [
      { x: rx + 1, y: fyTop },
      { x: rx + 25, y: fyTop + 3.5 + wave * 0.7 },
      { x: rx + 19, y: fyTop + 8.5 + wave * 0.5 },
      { x: rx + 25, y: fyTop + 13.5 + wave },
      { x: rx + 1, y: fyTop + 15.5 },
    ];
    g.fillStyle(0x070d14, 0.45);
    g.fillPoints(flagPts.map((p) => ({ x: p.x + 1.5, y: p.y + 1.8 })), true);
    g.fillStyle(kCol, 0.94);
    g.fillPoints(flagPts, true);
    g.lineStyle(1.3, 0xf2d68a, 0.92);
    g.strokePoints(flagPts, true);

    // Altın mızrak başlığı
    g.fillStyle(0xfff0be, 0.98);
    g.fillTriangle(rx, ry - poleH - 7, rx - 3.4, ry - poleH + 1, rx + 3.4, ry - poleH + 1);

    // Satın alınmış ek Şifa Sancakları (birden fazla bölgede şifa alanı!)
    const banners = Array.isArray(me.banners) ? me.banners : [];
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      if (!Number.isFinite(b.wx) || !Number.isFinite(b.wy)) continue;
      const bx = b.wx * WORLD_SCALE;
      const by = b.wy * WORLD_SCALE;
      const bIce = b.terrain === 'ice';
      if (bIce) {
        g.fillStyle(0xef4444, 0.045 + pulse * 0.025).fillEllipse(bx, by, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
        g.lineStyle(1.7, 0xef4444, 0.26 + pulse * 0.14).strokeEllipse(bx, by, healRadWorld * 2, healRadWorld * 2 * ISO_ELLIPSE);
      } else {
        const bp = 0.5 + 0.5 * Math.sin(time * 0.0018 + i * 1.3);
        for (let li = 0; li < 3; li++) {
          const rr = (24 + li * 12) * (1 + 0.05 * bp);
          g.fillStyle(0xffc46b, (0.07 - li * 0.02) * (0.8 + 0.4 * bp)).fillEllipse(bx, by, rr * 2, rr * 2 * ISO_ELLIPSE);
        }
      }
      const bbw = 26, bbh = bbw * ISO_ELLIPSE;
      g.fillStyle(0x09111a, 0.44).fillEllipse(bx, by + 1.5, bbw + 3, bbh + 2);
      g.fillStyle(0xe5c168, 0.20).fillEllipse(bx, by, bbw, bbh);
      g.lineStyle(1.8, 0xe5c168, 0.90).strokeEllipse(bx, by, bbw, bbh);
      const bPole = 38;
      const bWave = Math.sin(time * 0.005 + i * 1.7) * 2.8;
      g.lineStyle(3.4, 0x070d14, 0.65).lineBetween(bx + 1, by + 1, bx + 1, by - bPole + 1);
      g.lineStyle(2.1, 0xd8b46c, 0.96).lineBetween(bx, by, bx, by - bPole);
      const bTop = by - bPole + 2;
      const bPts = [
        { x: bx + 1, y: bTop },
        { x: bx + 22, y: bTop + 3 + bWave * 0.7 },
        { x: bx + 17, y: bTop + 7.5 + bWave * 0.5 },
        { x: bx + 22, y: bTop + 12 + bWave },
        { x: bx + 1, y: bTop + 13.5 },
      ];
      g.fillStyle(0x070d14, 0.42).fillPoints(bPts.map((pt) => ({ x: pt.x + 1.2, y: pt.y + 1.5 })), true);
      g.fillStyle(kCol, 0.94).fillPoints(bPts, true);
      g.lineStyle(1.2, 0xf2d68a, 0.94).strokePoints(bPts, true);
      g.fillStyle(0xfff0be, 0.98).fillTriangle(bx, by - bPole - 6, bx - 3, by - bPole + 1, bx + 3, by - bPole + 1);
    }
  },
};
