// Birliklerin çizimi ve ordu işaretleri. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { TH2 } from '../iso.js';
import { WORLD_SCALE, ISO_ELLIPSE, HERO_KINDS, isHeroKind, ROMAN_SQUAD, hexToInt, FX_UNIT, FX_HEAVY, FX_WILD, KIND_SCALE } from './base.js';

// Temas gölgesi dokusu: ayağın altında koyu çekirdek + pişmiş yapı gölgeleriyle aynı yöne (sağa, hafif yukarı) uzanan yumuşak iz
const SH_W = 176, SH_H = 88, SH_X = 58, SH_Y = 52;

const FREE_MAX = 160;           // bekleyen birim görseli tavanı (her biri 4 Phaser nesnesi)

/** Ara sıra oynayan bekleme klibi (otlama, esneme) bitti: birim olağan klibine döner */
function altDone(anim) { const u = this._rec; if (u && anim.key === u.altKey) u.animKey = ''; }

export default {
  _shadowTexture(ring = null) {
    const key = ring ? `unit_shadow_${ring}` : 'unit_shadow';
    if (this.textures.exists(key)) return key;
    const c = document.createElement('canvas'); c.width = SH_W; c.height = SH_H;
    const g = c.getContext('2d');
    const blob = (x, y, rx, ry, rot, a) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, `rgba(5,12,10,${a})`); gr.addColorStop(0.5, `rgba(5,12,10,${a * 0.8})`); gr.addColorStop(0.8, `rgba(5,12,10,${a * 0.28})`); gr.addColorStop(1, 'rgba(5,12,10,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
    };
    blob(SH_X + 40, SH_Y - 10, 70, 21, -0.2, 0.66);
    blob(SH_X, SH_Y, 42, 24, 0, 0.80);
    // Hazineden takılan komutan halkası (yalnız görünüm)
    if (ring) { g.strokeStyle = ring; g.lineWidth = 5; g.beginPath(); g.ellipse(SH_X, SH_Y, 50, 30, 0, 0, Math.PI * 2); g.stroke(); }
    this.textures.addCanvas(key, c);
    return key;
  },

  /** Seçim ve önizleme halkası bir kez dokuya çizilir: birim başına iki Graphics her karede yeniden üçgenlenmesin */
  _ringTexture(rw, preview) {
    const key = `unit_ring_${preview ? 'p' : 's'}${rw}`;
    if (this.textures.exists(key)) return key;
    const S = 2, w = (rw + 14) * S, h = Math.ceil(rw * ISO_ELLIPSE + 14) * S, x = w / 2, y = h / 2, rh = rw * ISO_ELLIPSE;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    if (preview) {
      const e = rw + 3;
      g.fillStyle(0xe5c168, 0.10).fillEllipse(x, y, e * S, e * ISO_ELLIPSE * S);
      g.lineStyle(2.2 * S, 0xf2d68a, 0.94).strokeEllipse(x, y, e * S, e * ISO_ELLIPSE * S, 48);
    } else {
      g.fillStyle(0xe5c168, 0.14).fillEllipse(x, y, rw * S, rh * S);
      g.lineStyle(3.2 * S, 0x070d14, 0.56).strokeEllipse(x, y + 1.2 * S, (rw + 1.5) * S, (rh + 1) * S, 48);
      g.lineStyle(2.0 * S, 0xe5c168, 0.96).strokeEllipse(x, y, rw * S, rh * S, 48);
      g.lineStyle(1.0 * S, 0xfff3cf, 0.58).strokeEllipse(x, y, (rw - 7) * S, (rw - 7) * ISO_ELLIPSE * S, 48);
    }
    g.generateTexture(key, w, h);
    g.destroy();
    return key;
  },

  /** Uzak bakışta birim biraz irileşir: siluet ve takım rengi okunur kalsın (yakında gerçek ölçek) */
  _unitLod(camZoom) {
    const k = Math.round(Phaser.Math.Clamp(1 + (0.44 - camZoom) * 1.25, 1, 1.3) * 20) / 20;
    if (k === this._unitLodK) return;
    this._unitLodK = k;
    for (const u of this.unitSprites.values()) this._applyUnitScale(u);
  },

  _applyUnitScale(u) {
    const k = this._unitLodK || 1;
    u.spr.setScale(u.baseSc * k);
    u.shadow.setScale(u.shSc * k);
    u.h = Math.round(u.baseH * k);
  },

  _resolveUnitKey(kind, ownerId) {
    if (kind === 'wolf_alpha') {
      if (store.manifest?.units?.wolf_alpha && this.textures.exists('u_wolf_alpha')) return 'wolf_alpha';
      return 'wolf';
    }
    if (kind === 'wolf') return 'wolf';
    // WebGL TeamColor shader aktifken TÜM oyuncular (dost + tüm düşmanlar) _blue temel dokusunu kullanıp
    // sunucu-otoriteli kanonik `owner.color` rengine boyanır — böylece her kullanıcı aynı oyuncuyu AYNI renkte görür!
    const team = this.hasTeamShader ? 'blue' : (ownerId === store.myPlayerId ? 'blue' : 'red');
    const exact = `${kind}_${team}`;
    if (store.manifest?.units?.[exact] && this.textures.exists('u_' + exact)) return exact;
    if (kind === 'paladin') return `soldier_${team}`;
    return `soldier_${team}`;
  },

  /** Ölen birimin görselleri bekleyen listeye döner: savaşta saniyede onlarca Phaser nesnesi kurup yıkılmaz */
  _takeUnitSprites() {
    const free = this._unitFree || (this._unitFree = []);
    if (free.length) {
      const f = free.pop();
      f.spr.setVisible(true).setActive(true); f.shadow.setVisible(true).setActive(true);
      return f;
    }
    const key = this._shadowTexture();
    const shadow = this.add.image(0, 0, key).setDepth(82);
    if (this.hasTeamShader) { shadow.setPipeline('TeamColor'); shadow.tintFill = FX_WILD; }
    const selRing = this.add.image(0, 0, key).setScale(0.5).setDepth(84).setVisible(false);
    const prevRing = this.add.image(0, 0, key).setScale(0.5).setDepth(85).setVisible(false);
    selRing.type = prevRing.type = 'UnitRing';   // arayüz işareti: gece tonu (daynight → Image/Sprite) uygulanmaz
    const spr = this.add.sprite(0, 0, key);
    spr.on('animationcomplete', altDone, spr);
    return { spr, shadow, selRing, prevRing };
  },

  _freeUnitSprites(rec) {
    const { spr, shadow, selRing, prevRing } = rec;
    spr._rec = null;
    if (this._unitFree.length >= FREE_MAX) { spr.destroy(); shadow.destroy(); selRing.destroy(); prevRing.destroy(); return; }
    spr.anims.stop();
    spr.anims.timeScale = 1;
    spr.setVisible(false).setActive(false); shadow.setVisible(false).setActive(false);
    selRing.setVisible(false); prevRing.setVisible(false);
    this._unitFree.push({ spr, shadow, selRing, prevRing });
  },

  _syncUnits() {
    const tick = this._unitTick = (this._unitTick || 0) + 1;
    const units = store.units || [];

    for (const u of units) {
      const tx = u.x * WORLD_SCALE, ty = u.y * WORLD_SCALE;
      let rec = this.unitSprites.get(u.id);
      if (!rec) {
        const uKey = this._resolveUnitKey(u.t, u.o), um = store.manifest?.units?.[uKey];
        if (!um || !this.textures.exists('u_' + uKey)) continue;
        const isHero = HERO_KINDS.has(u.t);
        const isBig = isHero || u.t === 'knight' || u.t === 'wolf' || u.t === 'wolf_alpha';
        const shadowW = isHero ? 66 : u.t === 'wolf_alpha' ? 54 : isBig ? 44 : u.t === 'paladin' ? 38 : 34;
        const cosRing = isHero && store.players?.[u.o]?.ring;
        const rw = isHero ? 72 : isBig ? 52 : 38;
        const { spr, shadow, selRing, prevRing } = this._takeUnitSprites();
        shadow.setTexture(this._shadowTexture(cosRing || null)).setOrigin(SH_X / SH_W, SH_Y / SH_H).setPosition(tx, ty + 4);
        selRing.setTexture(this._ringTexture(rw, false)).setPosition(tx, ty + 2);
        prevRing.setTexture(this._ringTexture(rw, true)).setPosition(tx, ty + 2);
        spr.setTexture('u_' + uKey, UnitArt.firstFrame(uKey)).setFlipX(false).setOrigin(um.ax / um.fw, um.ay / um.fh)
          .setPosition(tx, ty).setDepth(1000 + (ty / TH2) * 10 + 3);
        spr._ox = undefined;                          // UnitArt.flip ilk çağrıda bu görselin orijinini öğrenir
        const ownerCol = this._ownerColorInt(u.o);
        // Kimlikten sabit ton ve boy farkı: aynı sınıf yan yana kopya gibi durmaz; komutan hep aynı görünür
        const vary = isHero ? 8 : (Math.imul(u.id | 0, 2654435761) >>> 0) >> 24;
        const fxCode = (u.o === 'wild' ? FX_WILD : u.t === 'paladin' ? FX_HEAVY : FX_UNIT) + (vary & 15) / 16;
        const baseSc = ((KIND_SCALE[u.t] || 1) * (isHero ? 1 : 0.965 + (vary >> 4) * 0.0047)) / (um.k || 1.8);
        this._applyFx(spr, u.o, fxCode);
        const idleKey = UnitArt.key(uKey, 'idle', 'front');
        if (idleKey) spr.play({ key: idleKey, startFrame: Math.floor(Math.random() * 6) });

        rec = {
          id: u.id, seen: tick, ownerId: u.o, ownerColor: ownerCol, kind: u.t, uKey,
          curX: tx, curY: ty, targetX: tx, targetY: ty,
          hp: u.hp, mhp: u.mhp, state: u.s || 'idle', squad: u.sq || 0,
          stance: u.st || 'a',
          winterSick: !!u.wk,
          heroic: isHeroKind(u.t), cry: !!u.cr,
          vetLvl: u.vl || 1,
          hs: u.hs || 0,
          hpShown: u.hp,
          healFlashUntil: 0,
          hitFlashUntil: 0,
          combatUntil: (u.s === 'attack' || u.s === 'hurt') ? this.time.now + 1600 : 0,
          fx: u.fx || 0, fy: u.fy || 1,
          spr, shadow, selRing, prevRing,
          animKey: idleKey || '', face: 'front', flip: false,
          idleAltT: 2.5 + Math.random() * 5.5,
          h: 0, baseH: um.fh * 0.56 * baseSc,
          baseSc, shSc: shadowW / 80, fxCode,
        };
        spr._rec = rec;
        this._applyUnitScale(rec);
        this.unitSprites.set(u.id, rec);
      } else {
        const now = this.time.now;
        rec.seen = tick;
        if (u.hp < rec.hp) {
          rec.hitFlashUntil = now + 135;
          rec.combatUntil = now + 2400;
        } else if (u.hp > rec.hp) {
          // Can YÜKSELDİ -> bar yeşile döner (şifa animasyonu 1.2 sn sürer)
          rec.healFlashUntil = now + 1200;
        } else if (u.s === 'attack' || u.s === 'hurt') {
          rec.combatUntil = now + 1500;
        }
        const nextCol = this._ownerColorInt(u.o);
        if (u.o !== 'wild' && rec.ownerColor !== nextCol) {
          rec.ownerColor = nextCol;
          this._applyFx(rec.spr, u.o, rec.fxCode);
        } else if (!rec.flashUntil && rec.spr.tintFill !== rec.fxCode) {
          this._applyFx(rec.spr, u.o, rec.fxCode);   // vuruş parlaması bitince (kurtta) görsel sınıf geri gelir
        }
        rec.targetX = tx; rec.targetY = ty;
        if (rec.fpHold) this._fpKeepHold(rec);
        rec.hp = u.hp; rec.mhp = u.mhp;
        rec.state = u.s || 'idle';
        rec.squad = u.sq || 0;
        rec.stance = u.st || 'a';
        rec.winterSick = !!u.wk;
        rec.cry = !!u.cr;
        rec.vetLvl = u.vl || 1;
        rec.hs = u.hs || 0;
        const fx = u.fx || 0, fy = u.fy || 0;
        if (fx * fx + fy * fy > 0.0025) { rec.fx = fx; rec.fy = fy; }
      }
    }

    for (const rec of this.unitSprites.values()) {
      if (rec.seen === tick) continue;
      this._freeUnitSprites(rec);
      this.unitSprites.delete(rec.id);
    }
    this.syncSelectionVisuals();
  },

  syncSelectionVisuals() {
    for (const rec of this.unitSprites.values()) {
      const sel = rec.ownerId === store.myPlayerId && store.selectedUnitIds.has(rec.id);
      rec.selRing.setVisible(sel && rec.spr.visible);
    }
  },

  /** Bölük (I, II, III) ve toplu seçili tabur ağırlık merkezi üzerinde yüzen Hanedan Sancak Rozetleri */
  _updateSquadBadges(camZoom) {
    if (!this.squadBadges?.length) return;
    // Bölük düğmeleri kaldırıldı: haritadaki I/II/III rozetleri de gösterilmez
    for (const sb of this.squadBadges) sb.cont.setVisible(false);
    if (this.squadBadges) return;

    const me = store.players?.[store.myPlayerId];
    const kCol = parseInt(String(me?.color || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
    const groups = [[], [], [], []]; // [1..3] = sq 1..3, [0] = özel seçili grup
    for (const u of this.unitSprites.values()) {
      if (u.ownerId !== store.myPlayerId || !u.spr.visible) continue;
      if (u.squad >= 1 && u.squad <= 3) groups[u.squad].push(u);
      if (store.selectedUnitIds.has(u.id)) groups[0].push(u);
    }

    const badgeScale = Phaser.Math.Clamp(0.88 / Math.max(0.24, camZoom), 1.0, 2.25);
    const placedCenters = [];

    const renderBadge = (slotIdx, list, labelText, isHighlighted) => {
      const sb = this.squadBadges[slotIdx];
      if (!sb) return;
      if (!list || list.length < 2) {
        sb.cont.setVisible(false);
        return;
      }
      let sx = 0, sy = 0, minTop = Infinity;
      for (const u of list) {
        sx += u.curX;
        sy += u.curY;
        const topY = u.curY - u.h;
        if (topY < minTop) minTop = topY;
      }
      const cx = sx / list.length;
      const cy = Math.min(sy / list.length - 54, minTop - 16 * badgeScale);
      for (const pc of placedCenters) {
        if (Math.hypot(cx - pc.x, cy - pc.y) < 38 * badgeScale) {
          sb.cont.setVisible(false);
          return;
        }
      }
      placedCenters.push({ x: cx, y: cy });

      const sig = `${labelText}|${isHighlighted ? 1 : 0}|${kCol}`;
      if (sb.lastSig !== sig) {
        sb.lastSig = sig;
        sb.txt.setText(labelText);
        sb.txt.setColor(isHighlighted ? '#fff4d2' : '#ebd5a7');
        const tw = Math.max(30, sb.txt.width);
        const w = tw + 18, h = 19;
        sb.txt.setPosition(3, 0);
        sb.bg.clear();
        sb.bg.fillStyle(0x050a10, 0.52).fillRoundedRect(-w / 2 + 1, -h / 2 + 1.8, w, h, 4);
        sb.bg.fillStyle(0x0e1722, 0.92).fillRoundedRect(-w / 2, -h / 2, w, h, 4);
        // Sol hanedan renk şeridi
        sb.bg.fillStyle(kCol, 0.96).fillRoundedRect(-w / 2 + 2, -h / 2 + 2.5, 4.5, h - 5, 2);
        sb.bg.lineStyle(isHighlighted ? 1.6 : 1.15, isHighlighted ? 0xf2cf78 : 0xc49f59, isHighlighted ? 0.98 : 0.72)
          .strokeRoundedRect(-w / 2, -h / 2, w, h, 4);
      }
      sb.cont.setPosition(cx, cy).setScale(badgeScale).setVisible(true);
    };

    let matchedSquadSel = false;
    for (let sq = 1; sq <= 3; sq++) {
      const list = groups[sq];
      const allSel = list.length >= 2 && list.length === groups[0].length && list.every((u) => store.selectedUnitIds.has(u.id));
      if (allSel) matchedSquadSel = true;
      renderBadge(sq - 1, list, `${ROMAN_SQUAD[sq]} · ${list.length}`, allSel);
    }

    if (!matchedSquadSel && groups[0].length >= 2) {
      renderBadge(3, groups[0], `TABUR · ${groups[0].length}`, true);
    } else {
      this.squadBadges[3]?.cont.setVisible(false);
    }
  },

  /** Uzak kıta görünümünde stratejik ordu önizleme sancağına dokunmayı algılar */
  _pickArmyMarkerAt(wx, wy, filter = 'any') {
    if (!this._armyMarkerHits?.length) return null;
    let best = null, bestD = Infinity;
    for (const h of this._armyMarkerHits) {
      if (filter === 'own' && h.ownerId !== store.myPlayerId) continue;
      if (filter === 'hostile' && !this._isHostileOwner(h.ownerId)) continue;
      const d = Math.hypot(wx - h.cx, wy - h.cy);
      if (d <= h.hitR && d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  },

  /** Harita uzaklaştırıldığında (kıta görünümü) askerlerin kaybolmasını önleyen Stratejik Ordu Önizleme Sancakları */
  _updateStrategicArmyMarkers(camZoom, time) {
    this._armyMarkerHits.length = 0;
    this._unitLod(camZoom);
    if (!this.armyMarkers?.length) return;
    if (store.mode !== 'playing' || camZoom >= 0.175) {
      for (const m of this.armyMarkers) m.cont.setVisible(false);
      return;
    }

    const alpha = Phaser.Math.Clamp((0.175 - camZoom) / 0.045, 0, 1);
    const clusterDist = Phaser.Math.Clamp(42 / Math.max(0.032, camZoom), 320, 940);
    const clusterDist2 = clusterDist * clusterDist;
    const clusters = [];

    for (const u of this.unitSprites.values()) {
      const isWild = u.ownerId === 'wild';
      const isSel = u.ownerId === store.myPlayerId && store.selectedUnitIds.has(u.id);
      const inCombat = u.state === 'attack' || u.state === 'hurt' || time < (u.combatUntil || 0);
      const moving = u.state === 'walk' || u.state === 'run' || Math.hypot(u.targetX - u.curX, u.targetY - u.curY) > 6;

      let matched = null;
      for (let i = 0; i < clusters.length; i++) {
        const cl = clusters[i];
        if (cl.ownerId !== u.ownerId) continue;
        const dx = u.curX - cl.cx, dy = u.curY - cl.cy;
        if (dx * dx + dy * dy <= clusterDist2) {
          matched = cl;
          break;
        }
      }
      if (!matched) {
        clusters.push({
          ownerId: u.ownerId,
          isWild,
          sumX: u.curX, sumY: u.curY, cx: u.curX, cy: u.curY,
          count: 1,
          unitIds: [u.id],
          anySelected: isSel,
          inCombat,
          moving,
          sumFx: moving ? (u.fx || 0) : 0,
          sumFy: moving ? (u.fy || 0) : 0,
          hasAlpha: u.kind === 'wolf_alpha',
        });
      } else {
        matched.sumX += u.curX;
        matched.sumY += u.curY;
        matched.count += 1;
        matched.cx = matched.sumX / matched.count;
        matched.cy = matched.sumY / matched.count;
        matched.unitIds.push(u.id);
        if (isSel) matched.anySelected = true;
        if (inCombat) matched.inCombat = true;
        if (moving) {
          matched.moving = true;
          matched.sumFx += (u.fx || 0);
          matched.sumFy += (u.fy || 0);
        }
        if (u.kind === 'wolf_alpha') matched.hasAlpha = true;
      }
    }

    // Kendi ordularımız ve büyük düşman orduları her zaman öncelikli gösterilsin
    clusters.sort((a, b) => {
      const pa = a.ownerId === store.myPlayerId ? 2 : a.isWild ? 0 : 1;
      const pb = b.ownerId === store.myPlayerId ? 2 : b.isWild ? 0 : 1;
      if (pa !== pb) return pb - pa;
      return b.count - a.count;
    });

    const mScale = Phaser.Math.Clamp(0.95 / Math.max(0.024, camZoom), 4.8, 30);
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.0065);
    const maxSlots = this.armyMarkers.length;

    let used = 0;
    for (let i = 0; i < clusters.length && used < maxSlots; i++) {
      const cl = clusters[i];
      const slot = this.armyMarkers[used++];
      const isMe = cl.ownerId === store.myPlayerId;
      const ownerP = !cl.isWild ? store.players?.[cl.ownerId] : null;
      const col = cl.isWild
        ? (cl.hasAlpha ? 0xf97316 : 0xd97706)
        : (hexToInt(ownerP?.color) || (isMe ? 0x3b82f6 : 0xef4444));
      const pactHex = (!cl.isWild && ownerP?.allianceId && ownerP?.allianceColor) ? ownerP.allianceColor : '';
      const pactInt = pactHex ? hexToInt(pactHex) : 0;
      const dirLen = Math.hypot(cl.sumFx, cl.sumFy);
      const dirKey = cl.moving && dirLen > 0.15 ? `${Math.round(Math.atan2(cl.sumFy, cl.sumFx) * 4)}` : '0';
      const pulseStep = (cl.anySelected || cl.inCombat) ? Math.round(pulse * 5) : 0;
      const sig = `${cl.ownerId}|${cl.count}|${cl.isWild ? 1 : 0}|${cl.anySelected ? 1 : 0}|${cl.inCombat ? 1 : 0}|${dirKey}|${pulseStep}|${col}|${pactHex}`;

      if (slot.lastSig !== sig) {
        slot.lastSig = sig;
        const g = slot.bg;
        g.clear();

        if (cl.isWild) {
          // Yabani kurt sürüsü: keskin kehribar/obsidyen elmas nişan
          const r = cl.hasAlpha ? 12.5 : 10.5;
          if (cl.inCombat) {
            g.fillStyle(0xef4444, 0.24 + pulse * 0.22).fillCircle(0, 0, r + 5.5 + pulse * 2.5);
          }
          const dPts = [{ x: 0, y: -r }, { x: r, y: 0 }, { x: 0, y: r }, { x: -r, y: 0 }];
          g.fillStyle(0x050a10, 0.58).fillPoints(dPts.map((pt) => ({ x: pt.x + 1.2, y: pt.y + 1.8 })), true);
          g.fillStyle(0x1b1510, 0.94).fillPoints(dPts, true);
          g.lineStyle(cl.hasAlpha ? 2.1 : 1.6, col, 0.96).strokePoints(dPts, true);
          slot.txt.setText(String(cl.count)).setFontSize('10px').setColor(cl.hasAlpha ? '#fed7aa' : '#fde68a').setPosition(0, 0.5);
        } else {
          // Krallık Taburu: Hanedan Kalkan Sancağı + adet + hareket/çatışma göstergesi
          const w = cl.count >= 10 ? 15.5 : 13.5;
          const hTop = -13.5, hBot = 14.5;
          const shPts = [
            { x: -w, y: hTop },
            { x: w, y: hTop },
            { x: w, y: 2.5 },
            { x: 0, y: hBot },
            { x: -w, y: 2.5 },
          ];
          if (cl.anySelected) {
            const ar = 20 + pulse * 3.5;
            g.fillStyle(0xf2cf78, 0.16 + pulse * 0.10).fillCircle(0, 0, ar);
            g.lineStyle(2.1, 0xfde047, 0.72 + pulse * 0.26).strokeCircle(0, 0, ar);
          } else if (cl.inCombat) {
            const ar = 18.5 + pulse * 3.8;
            g.fillStyle(0xef4444, 0.18 + pulse * 0.14).fillCircle(0, 0, ar);
            g.lineStyle(2.0, 0xf87171, 0.70 + pulse * 0.28).strokeCircle(0, 0, ar);
          }

          // Yürüyüş yönü dış V-oku (chevron)
          if (cl.moving && dirLen > 0.15) {
            const ux = cl.sumFx / dirLen, uy = cl.sumFy / dirLen;
            const rx = -uy, ry = ux;
            const dist = 21;
            const tx = ux * (dist + 5.5), ty = uy * (dist + 5.5);
            const lx = ux * dist - rx * 5.2, ly = uy * dist - ry * 5.2;
            const rxp = ux * dist + rx * 5.2, ryp = uy * dist + ry * 5.2;
            g.lineStyle(3.2, 0x050a10, 0.65);
            g.beginPath(); g.moveTo(lx, ly); g.lineTo(tx, ty); g.lineTo(rxp, ryp); g.strokePath();
            g.lineStyle(2.0, isMe ? 0xf5d482 : col, 0.96);
            g.beginPath(); g.moveTo(lx, ly); g.lineTo(tx, ty); g.lineTo(rxp, ryp); g.strokePath();
          }

          // Kalkan gölgesi + koyu kuzey arduvaz gövde
          g.fillStyle(0x040910, 0.60).fillPoints(shPts.map((pt) => ({ x: pt.x + 1.5, y: pt.y + 2.2 })), true);
          g.fillStyle(0x0d1622, 0.95).fillPoints(shPts, true);
          // Üst hanedan renk bandı (kalkanın üst 6.5 px'i)
          g.fillStyle(col, 0.96).fillRect(-w + 1.5, hTop + 1.5, (w - 1.5) * 2, 6.2);
          // Dövme bronz / altın, ittifaktaysa parlak Pakt dış çerçevesi!
          if (pactInt) {
            g.lineStyle(3.4, pactInt, 0.34).strokePoints(shPts, true);
          }
          const rimCol = cl.anySelected ? 0xfde047 : pactInt ? pactInt : (isMe ? 0xe5c168 : col);
          g.lineStyle(cl.anySelected ? 2.5 : (pactInt ? 2.2 : 1.9), rimCol, 0.98).strokePoints(shPts, true);
          // Üst kılıç/mızrak tepesi süsü
          g.fillStyle(pactInt ? pactInt : (isMe ? 0xfff0c2 : col), 0.96);
          g.fillTriangle(0, hTop - 5.5, -3.2, hTop, 3.2, hTop);

          slot.txt.setText(String(cl.count)).setFontSize('12px').setColor(isMe ? '#fff4d2' : '#f8fafc').setPosition(0, 2.5);
        }
      }

      slot.cont.setPosition(cl.cx, cl.cy).setScale(mScale).setAlpha(alpha).setVisible(true);
      this._armyMarkerHits.push({
        ownerId: cl.ownerId,
        cx: cl.cx,
        cy: cl.cy,
        hitR: (cl.isWild ? 18 : 24) * mScale,
        unitIds: cl.unitIds,
      });
    }

    for (let i = used; i < maxSlots; i++) {
      this.armyMarkers[i].cont.setVisible(false);
    }
    if (camZoom < 0.175 && (!this._lastStratLabelSync || time - this._lastStratLabelSync > 200)) {
      this._lastStratLabelSync = time;
      this._syncSlotLabels();
    }
  },
};
