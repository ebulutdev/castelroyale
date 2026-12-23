// Kamera, yakınlaştırma ve ayrıntı kademeleri. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { WORLD_SCALE, pointInPolygon } from './base.js';

export default {
  panToLogical(lx, ly) {
    if (!Number.isFinite(lx) || !Number.isFinite(ly)) return;
    const cam = this.cameras.main;
    this.zoomingTween = true;
    this.vel.x = 0; this.vel.y = 0;
    const tx = lx * WORLD_SCALE, ty = ly * WORLD_SCALE;
    const goalZoom = Math.max(cam.zoom, this.tacticalZoom * 0.85);
    const startX = cam.scrollX + cam.width / 2, startY = cam.scrollY + cam.height / 2;
    const startZ = cam.zoom;
    const proxy = { t: 0 };
    this._camTween = this.tweens.add({
      targets: proxy, t: 1, duration: 700, ease: 'Cubic.easeOut',
      onUpdate: () => {
        const fx = Phaser.Math.Linear(startX, tx, proxy.t);
        const fy = Phaser.Math.Linear(startY, ty, proxy.t);
        const fz = Phaser.Math.Linear(startZ, goalZoom, proxy.t);
        this._applyCamera(fx, fy, fz);
      },
      onComplete: () => { this.zoomingTween = false; this._updateLodVisibility(); },
    });
  },

  /** Kameranın şu an ortaladığı bölge kendi toprağımızsa onu, değilse seçili/ana bölgeyi döndürür */
  getFocusedZoneId() {
    const me = store.players?.[store.myPlayerId];
    const zid = this.hitTestZone(this.focusWx, this.focusWy);
    if (zid >= 0 && store.zoneOwners?.[zid] === store.myPlayerId) return zid;
    if (store.selectedZoneId !== null && store.selectedZoneId !== undefined && store.zoneOwners?.[store.selectedZoneId] === store.myPlayerId) {
      return store.selectedZoneId;
    }
    return me?.homeZoneId ?? null;
  },

  /** Ana Kaleye geri dönmeden, kameranın olduğu yerde yumuşak yakınlaşır */
  zoomAtFocus(targetZoom = 0.24, duration = 320) {
    return this.zoomToPoint(this.focusWx, this.focusWy, targetZoom, duration);
  },

  /** Haritada belirtilen dünya noktasına yumuşak yakınlaşır (Ana Kaleye atlamaz!) */
  zoomToPoint(wx, wy, targetZoom = 0.24, duration = 360) {
    const cam = this.cameras.main;
    if (!cam) return;
    this.zoomingTween = true;
    this.vel.x = 0; this.vel.y = 0;
    const goalZoom = Phaser.Math.Clamp(targetZoom, this.minZoom, this.maxZoom);
    const startX = cam.scrollX + cam.width / 2, startY = cam.scrollY + cam.height / 2;
    const proxy = { x: startX, y: startY, z: cam.zoom };
    this.tweens.killTweensOf(proxy);
    this._camTween = this.tweens.add({
      targets: proxy, x: wx, y: wy, z: goalZoom, duration, ease: 'Cubic.easeOut',
      onUpdate: () => { this._applyCamera(proxy.x, proxy.y, proxy.z); this._updateLodVisibility(); },
      onComplete: () => {
        this.zoomingTween = false; this.focusWx = wx; this.focusWy = wy;
        this._updateLodVisibility();
        if (this.gridVisible) this._redrawGrid();
      },
    });
  },

  zoomToZone(zoneId, targetZoom = null, duration = 1050) {
    const z = store.continent?.zones?.[zoneId];
    if (!z) return;
    const cam = this.cameras.main;
    this.zoomingTween = true;
    this.vel.x = 0; this.vel.y = 0;
    const tx = z.cx * WORLD_SCALE, ty = z.cy * WORLD_SCALE;
    const goalZoom = Phaser.Math.Clamp(targetZoom ?? this.tacticalZoom, this.minZoom, this.maxZoom);
    const startX = cam.scrollX + cam.width / 2, startY = cam.scrollY + cam.height / 2;
    const proxy = { x: startX, y: startY, z: cam.zoom };

    this.tweens.killTweensOf(proxy);
    this._camTween = this.tweens.add({
      targets: proxy, x: tx, y: ty, z: goalZoom, duration, ease: 'Cubic.easeInOut',
      onUpdate: () => { this._applyCamera(proxy.x, proxy.y, proxy.z); this._updateLodVisibility(); },
      onComplete: () => {
        this.zoomingTween = false; this.focusWx = tx; this.focusWy = ty;
        this._updateLodVisibility();
        if (this.gridVisible) this._redrawGrid();
      },
    });
  },

  toggleWorldZoom() {
    const c = store.continent;
    if (!c) return;
    const cam = this.cameras.main;
    const isFar = cam.zoom < 0.16;
    if (isFar && store.myPlayerId && store.players[store.myPlayerId]) {
      this.zoomToZone(store.players[store.myPlayerId].homeZoneId, this.tacticalZoom, 650);
    } else {
      const startX = cam.scrollX + cam.width / 2, startY = cam.scrollY + cam.height / 2;
      const proxy = { x: startX, y: startY, z: cam.zoom };
      this.zoomingTween = true;
      this._camTween = this.tweens.add({
        targets: proxy, x: this.tacticalW / 2, y: this.tacticalH / 2, z: this.fitZoom, duration: 650, ease: 'Cubic.easeInOut',
        onUpdate: () => { this._applyCamera(proxy.x, proxy.y, proxy.z); this._updateLodVisibility(); },
        onComplete: () => {
          this.zoomingTween = false; this.focusWx = this.tacticalW / 2; this.focusWy = this.tacticalH / 2;
          this._updateLodVisibility();
        },
      });
    }
  },

  _updateLodVisibility() {
    const cam = this.cameras.main;
    const z = cam.zoom;
    const view = cam.worldView;

    // Kıta karoları: görünen bölge + zoom seviyesine göre (overview / mid / hi) akış
    if (this.tileStreamer && this.activeMapSeason) {
      this.tileStreamer.update(this.activeMapSeason, this.blendMapSeason, Phaser.Math.Clamp(this._blendLayerA || 0, 0, 1),
        this._nightKey || null, this._nightA || 0);
    }

    if (this.tacticalBorderGfx) this.tacticalBorderGfx.setAlpha(1).setVisible(true);
    if (this.strategicBorderGfx) this.strategicBorderGfx.setVisible(store.mode === 'playing' && z < 0.19);
    this.redrawBorders(false);
    if (this.overlayGfx) this.overlayGfx.setVisible(store.mode === 'landing');

    const lblScale = Phaser.Math.Clamp(0.66 / Math.max(0.020, z), 0.82, 22);
    for (let i = 0; i < this.slotLabels.length; i++) {
      const lbl = this.slotLabels[i];
      if (!lbl?.cont) continue;
      lbl.cont.setScale(lblScale);
      const pid = store.slots[i];
      const hasOwner = !!(pid && store.players?.[pid] && !store.players[pid].eliminated);
      if (!hasOwner) {
        lbl.cont.setVisible(false);
      } else if (store.mode === 'landing') {
        lbl.cont.setAlpha(1).setVisible(true);
      } else if (z < 0.20) {
        lbl.cont.setAlpha(Phaser.Math.Clamp((0.20 - z) / 0.07, 0, 1)).setVisible(true);
      } else {
        lbl.cont.setVisible(false);
      }
    }
    this._syncSlotLabels();

    const showUnits = z >= 0.11;
    const showDens = z >= 0.08 && store.mode === 'playing';
    for (const d of this.wolfDenSprites.values()) {
      const inView = showDens && d.wx >= view.x - 360 && d.wx <= view.right + 360 && d.wy >= view.y - 360 && d.wy <= view.bottom + 360;
      if (d.img.visible !== inView) d.img.setVisible(inView);
      for (const t of d.totems || []) {
        const tv = inView && !d.dead && z >= 0.11;
        if (t.visible !== tv) t.setVisible(tv);
      }
    }
    for (const t of this.trapSprites.values()) {
      const tv = z >= 0.11 && t.wx >= view.x - 200 && t.wx <= view.right + 200 && t.wy >= view.y - 200 && t.wy <= view.bottom + 200;
      if (t.img.visible !== tv) t.img.setVisible(tv);
    }
    for (const o of this.structObjs) {
      const inView = o.x >= view.x - 360 && o.x <= view.right + 360 && o.y >= view.y - 360 && o.y <= view.bottom + 360;
      if (o.visible !== inView) o.setVisible(inView);
    }
    const showBadges = z >= 0.17;
    for (const b of this.structBadges) {
      const inView = showBadges && b.x >= view.x - 240 && b.x <= view.right + 240 && b.y >= view.y - 240 && b.y <= view.bottom + 240;
      if (b.visible !== inView) b.setVisible(inView);
    }
    for (const w of this.structWorkers) {
      const inView = showUnits && w.x >= view.x - 240 && w.x <= view.right + 240 && w.y >= view.y - 240 && w.y <= view.bottom + 240;
      if (w.visible !== inView) w.setVisible(inView);
    }
    for (const u of this.unitSprites.values()) {
      const inView = showUnits && u.curX >= view.x - 220 && u.curX <= view.right + 220 && u.curY >= view.y - 220 && u.curY <= view.bottom + 220;
      if (u.spr.visible !== inView) {
        u.spr.setVisible(inView);
        u.shadow.setVisible(inView);
        u.selRing.setVisible(inView && u.ownerId === store.myPlayerId && store.selectedUnitIds.has(u.id));
        if (!inView) u.prevRing.setVisible(false);
      }
    }

    // Kamerayı başka fethettiğin bir bölgeye kaydırınca inşa kartı limit rozetlerini (0/2, 1/2) canlı güncelle
    if (store.mode === 'playing' && store.myPlayerId) {
      const fz = this.hitTestZone(this.focusWx, this.focusWy);
      if (fz >= 0 && store.zoneOwners?.[fz] === store.myPlayerId && fz !== this._lastFocusedZoneId) {
        this._lastFocusedZoneId = fz;
        store.selectedZoneId = fz;
        store.refreshCardStates?.();
      }
    }
  },

  hitTestZone(wx, wy) {
    const zones = store.continent?.zones;
    if (!zones) return -1;
    const lx = wx / WORLD_SCALE, ly = wy / WORLD_SCALE;
    let b0 = -1, d0 = Infinity, b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const d2cur = (lx - z.cx) ** 2 + (ly - z.cy) ** 2;
      if (d2cur < d0) { b2 = b1; d2 = d1; b1 = b0; d1 = d0; b0 = i; d0 = d2cur; }
      else if (d2cur < d1) { b2 = b1; d2 = d1; b1 = i; d1 = d2cur; }
      else if (d2cur < d2) { b2 = i; d2 = d2cur; }
    }
    for (const id of [b0, b1, b2]) if (id >= 0 && pointInPolygon(lx, ly, zones[id].poly)) return id;
    return -1;
  },

  _recalcZoomBounds() {
    const vw = Math.max(280, this.scale.width), vh = Math.max(400, this.scale.height);
    this.fitZoom = Math.min(vw / (this.tacticalW * 0.88), vh / (this.tacticalH * 0.96));
    this.minZoom = this.fitZoom * 0.86;
    this.tacticalZoom = Phaser.Math.Clamp(Math.min(vw, vh) / 760, 0.48, 0.82);
    this.maxZoom = Math.max(1.22, this.tacticalZoom * 1.9);
  },

  _applyCamera(wx, wy, zoom) {
    const cam = this.cameras.main;
    const z = Phaser.Math.Clamp(zoom, this.minZoom, this.maxZoom);
    cam.setZoom(z);
    if (z <= this.fitZoom * 1.05) {
      wx = this.tacticalW / 2;
      wy = this.tacticalH / 2;
    } else {
      const padX = Math.max(180, Math.min(this.tacticalW * 0.45, (cam.width / z) * 0.16));
      const padY = Math.max(180, Math.min(this.tacticalH * 0.45, (cam.height / z) * 0.16));
      wx = Phaser.Math.Clamp(wx, padX, this.tacticalW - padX);
      wy = Phaser.Math.Clamp(wy, padY, this.tacticalH - padY);
    }
    cam.centerOn(wx, wy);
    this.focusWx = wx; this.focusWy = wy;
  },

  _bindResize() {
    this.scale.on('resize', () => {
      if (this._resizeTimer) clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        if (!store.continent) return;
        const prevFit = this.fitZoom;
        this._recalcZoomBounds();
        const cam = this.cameras.main;
        const nextZoom = store.mode === 'landing'
          ? this.fitZoom
          : Phaser.Math.Clamp(cam.zoom * (this.fitZoom / Math.max(0.001, prevFit)), this.minZoom, this.maxZoom);
        this._applyCamera(this.focusWx, this.focusWy, nextZoom);
        this._updateLodVisibility();
      }, 120);
    });
  },
};
