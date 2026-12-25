// Dokunma ve seçim: neye dokunuldu, seçim kutusu, emir verme, fare ve parmak girdisi. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, IS_MOBILE } from '../store.js';
import { iso } from '../iso.js';
import { sfx } from '../sfx.js';
import { WORLD_SCALE, ISO_ELLIPSE, MIN_BUILD_ZOOM, BOX_SVG, isCamp, ckey } from './base.js';

export default {
  pickOwn(wx, wy) {
    const c = this.toGrid(wx, wy);
    const direct = this.ownOcc.get(ckey(c.x, c.y));
    if (direct) return { x: direct.gx, y: direct.gy, rec: direct };
    for (let i = this.ownHits.length - 1; i >= 0; i--) {
      const h = this.ownHits[i];
      if (h.img?.scene && h.img.visible && h.img.getBounds?.().contains(wx, wy)) {
        const rec = this.ownOcc.get(ckey(h.gx, h.gy));
        if (rec) return { x: rec.gx, y: rec.gy, rec };
      }
    }
    return null;
  },

  _pickWolfDenAt(wx, wy) {
    let best = null, bestD2 = 138 * 138;
    for (const den of store.wolfDens || []) {
      if (den.dead) continue;
      const dx = den.wx * WORLD_SCALE - wx;
      const dy = (den.wy * WORLD_SCALE - 22) - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = den; }
    }
    return best;
  },

  // ---- RTS Birlik Seçimi, SS Tarzı Kutu Seçim ve 3B Gövde Duyarlı Hedef/Saldırı Yardımcıları ----
  _scoreHostileUnitAt(wx, wy) {
    const cam = this.cameras.main;
    const hitR = Math.max(32, 26 / Math.max(0.25, cam.zoom));
    let best = null, bestScore = 1.0;
    for (const u of this.unitSprites.values()) {
      if (!u.spr.visible || !this._isHostileOwner(u.ownerId)) continue;
      const d = Math.hypot(wx - u.curX, wy - (u.curY - u.h * 0.42));
      const sc = d / hitR;
      if (sc <= bestScore) { bestScore = sc; best = u; }
    }
    return best ? { u: best, score: bestScore } : null;
  },

  _scoreHostileStructAt(wx, wy) {
    let best = null, bestScore = 1.0;
    for (const st of store.structures || []) {
      if (!st || st.hp <= 0 || !this._isHostileOwner(st.ownerId)) continue;
      const sp = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const baseR = st.code === 99 ? 116 : isCamp(st.code) ? 74 : 46;
      const visualH = this._yapiOlcu(st.code, st.level).tepe * (st.code === 99 ? 0.95 : isCamp(st.code) ? 0.88 : 1.02);
      const halfW = st.code === 99 ? 88 : isCamp(st.code) ? 58 : 38;
      const halfH = visualH * 0.55;
      const colCenterY = sp.y - visualH * 0.45;

      const baseScore = Math.hypot((wx - sp.x) / baseR, (wy - sp.y) / (baseR * ISO_ELLIPSE));
      // 3B dikey kule/kale gövde sütunu içinde doğrudan tıklamaya ×0.85 öncelik ver (öndeki asker çalmasın!)
      const inCol = Math.abs(wx - sp.x) <= halfW && Math.abs(wy - colCenterY) <= halfH;
      const colRaw = Math.hypot((wx - sp.x) / halfW, (wy - colCenterY) / halfH);
      const colScore = inCol ? colRaw * 0.85 : colRaw;
      const sc = Math.min(baseScore, colScore);
      if (sc <= bestScore) {
        bestScore = sc;
        best = {
          rec: { gx: st.gx, gy: st.gy, code: st.code, structId: st.id, ownerId: st.ownerId, zoneId: st.zoneId },
          sp, visualH, baseR, score: sc,
        };
      }
    }
    return best;
  },

  _pickUnitAt(wx, wy, filter = 'any') {
    if (filter === 'hostile') return this._scoreHostileUnitAt(wx, wy)?.u || null;
    const cam = this.cameras.main;
    const hitR = Math.max(32, 26 / Math.max(0.25, cam.zoom));
    let best = null, bestD = hitR, hero = null, heroD = hitR, nearD = hitR;
    for (const u of this.unitSprites.values()) {
      if (!u.spr.visible) continue;
      const d = Math.hypot(wx - u.curX, wy - (u.curY - u.h * 0.42)), mine = u.ownerId === store.myPlayerId;
      // Atlı komutan 2-3 asker boyundadır: gövdesinin kenarına dokunmak da onu seçer, yeter ki dokunulan yer başka birliğe daha yakın olmasın
      if (u.heroic && mine) { hero = u; heroD = d * 75 / u.h; } else if (d < nearD) nearD = d;
      if (filter === 'own' && !mine) continue;
      if (d < bestD) { bestD = d; best = u; }
    }
    return heroD < nearD ? hero : best;
  },

  _pickHostileStructAt(wx, wy) {
    const scored = this._scoreHostileStructAt(wx, wy);
    if (scored) return scored.rec;
    const c = this.toGrid(wx, wy);
    const direct = this.allOcc.get(ckey(c.x, c.y));
    if (direct && this._isHostileOwner(direct.ownerId)) return direct;
    for (let i = this.allHits.length - 1; i >= 0; i--) {
      const h = this.allHits[i];
      if (!h.img?.scene || !h.img.visible) continue;
      if (h.img.getBounds?.().contains(wx, wy)) {
        const rec = this.allOcc.get(ckey(h.gx, h.gy));
        if (rec && this._isHostileOwner(rec.ownerId)) return rec;
      }
    }
    return null;
  },

  _showSelBoxHud(sx, sy, ex, ey, html, isDemolish = false) {
    const el = this.selBoxHudEl || (this.selBoxHudEl = document.getElementById('selBoxHud'));
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle('demolish', !!isDemolish);
    el.classList.remove('hidden');

    const vw = Math.max(320, this.scale.width);
    const vh = Math.max(400, this.scale.height);
    const railSafe = 54;
    const minX = Math.min(sx, ex);
    const minY = Math.min(sy, ey);
    const maxY = Math.max(sy, ey);
    const ew = Math.min(el.offsetWidth || 160, vw - railSafe - 14);
    const eh = el.offsetHeight || 24;

    const left = Phaser.Math.Clamp(minX, 8, Math.max(8, vw - railSafe - ew));
    let top = minY - eh - 8;
    if (top < 44) top = Math.min(vh - 108, maxY + 8);
    top = Phaser.Math.Clamp(top, 44, vh - 104);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  },

  _hideSelBoxHud() {
    const el = this.selBoxHudEl || (this.selBoxHudEl = document.getElementById('selBoxHud'));
    el?.classList.add('hidden');
  },

  _cancelSelBox() {
    this.selBox = null;
    this.selBoxGfx?.clear().setVisible(false);
    this._hideSelBoxHud();
    for (const u of this.unitSprites.values()) { u.kutuda = false; u.prevRing.setVisible(false); }
    if (this.demolishPreviewIds.size > 0) {
      this.demolishPreviewIds.clear();
      this.syncDemolishVisuals();
    }
  },

  _updateSelBox(sx, sy, ex, ey) {
    const cam = this.cameras.main;
    const w0 = cam.getWorldPoint(sx, sy);
    const w1 = cam.getWorldPoint(ex, ey);
    const x0 = Math.min(w0.x, w1.x), x1 = Math.max(w0.x, w1.x);
    const y0 = Math.min(w0.y, w1.y), y1 = Math.max(w0.y, w1.y);
    const bw = x1 - x0, bh = y1 - y0;

    // 1) Kutu içindeki kendi askerleri
    let uCount = 0;
    const byKind = { soldier: 0, paladin: 0, archer: 0, knight: 0 };
    for (const u of this.unitSprites.values()) {
      const inside = u.ownerId === store.myPlayerId && cam.zoom >= 0.11 &&      // düşük kademede asker yerine sancak görünür: yine de seçilir
        u.curX >= x0 && u.curX <= x1 && (u.curY - u.h * 0.35) >= y0 && (u.curY - u.h * 0.35) <= y1;
      u.kutuda = inside;
      u.prevRing.setVisible(inside && u.spr.visible);
      if (inside) { uCount++; byKind[u.kind] = (byKind[u.kind] || 0) + 1; }
    }

    // 2) Kutu içindeki kendi inşa edilen yapıları (duvar, kule, kamp)
    this.demolishPreviewIds.clear();
    let sCount = 0, rfG = 0, rfW = 0;
    const myId = store.myPlayerId;
    for (const st of store.structures || []) {
      if (st.ownerId !== myId || st.code === 99 || st.code === 17) continue;
      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) {
        this.demolishPreviewIds.add(st.id);
        const rf = store.structRefund(st);
        rfG += rf.gold; rfW += rf.wood;
        sCount++;
      }
    }
    this.syncDemolishVisuals();

    const anyHit = uCount > 0 || sCount > 0;
    const g = this.selBoxGfx;
    if (!g) return;
    const invZ = 1 / Math.max(0.14, cam.zoom);
    g.clear().setVisible(true);
    g.fillStyle(anyHit ? 0xf2cf78 : 0x94b8d8, anyHit ? 0.11 : 0.07);
    g.fillRect(x0, y0, bw, bh);
    g.lineStyle(2.2 * invZ, 0x070d14, 0.42);
    g.strokeRect(x0, y0, bw, bh);
    g.lineStyle(1.5 * invZ, anyHit ? 0xf5d682 : 0xc2d8ee, 0.92);
    g.strokeRect(x0, y0, bw, bh);

    const br = Math.min(14 * invZ, bw * 0.35, bh * 0.35);
    g.lineStyle(2.6 * invZ, 0xfff4d0, 0.98);
    const drawCorner = (cx, cy, dx, dy) => {
      g.beginPath(); g.moveTo(cx, cy + dy * br); g.lineTo(cx, cy); g.lineTo(cx + dx * br, cy); g.strokePath();
    };
    drawCorner(x0, y0, 1, 1);
    drawCorner(x1, y0, -1, 1);
    drawCorner(x0, y1, 1, -1);
    drawCorner(x1, y1, -1, -1);

    const chips = [];
    if (byKind.paladin) chips.push(`<span class="sb-chip">${BOX_SVG.crown}${byKind.paladin}</span>`);
    if (byKind.soldier) chips.push(`<span class="sb-chip">${BOX_SVG.shield}${byKind.soldier}</span>`);
    if (byKind.archer)  chips.push(`<span class="sb-chip">${BOX_SVG.bow}${byKind.archer}</span>`);
    if (byKind.knight)  chips.push(`<span class="sb-chip">${BOX_SVG.horse}${byKind.knight}</span>`);
    const uPart = uCount > 0 ? `${BOX_SVG.sword} ${uCount}${chips.length ? ' <span class="sb-sep">·</span> ' + chips.join(' ') : ''}` : '';
    const sPart = sCount > 0 ? `${BOX_SVG.recycle} ${sCount} Yapı <span class="sb-refund">+${rfG}A +${rfW}O</span>` : '';
    const html = uPart && sPart
      ? `${uPart} <span class="sb-sep">|</span> ${sPart}`
      : (uPart || sPart || `${BOX_SVG.box} Asker veya yapı seç`);
    this._showSelBoxHud(sx, sy, ex, ey, html, false);
  },

  _finishSelBox(additive = false) {
    if (!this.selBox) return;
    const pickedUnits = [];
    for (const u of this.unitSprites.values()) {
      if (u.kutuda && u.ownerId === store.myPlayerId) pickedUnits.push(u.id);
    }
    const pickedStructs = [...this.demolishPreviewIds];
    this._cancelSelBox();

    // Tek seferlik kutu seçim: kutuyu bırakır bırakmaz harita tekrar serbestçe kaydırılabilir!
    if (store.selectMode === 'box') store.setSelectMode('pan');

    if (pickedUnits.length > 0 || pickedStructs.length > 0) {
      if (!additive) {
        store.selectedUnitIds.clear();
        store.selectedStructIds.clear();
      }
      for (const id of pickedUnits) store.selectedUnitIds.add(id);
      for (const id of pickedStructs) store.selectedStructIds.add(id);
      store.activeSelTab = pickedUnits.length > 0 ? 'units' : 'structs';
      if (store.tool) store.setTool(0);
      sfx.select?.();
      store.haptic?.('medium');
      store.onSelectionChanged();
      store.onDemolishChanged();
    } else if (!additive && (store.selectedUnitIds.size > 0 || store.selectedStructIds.size > 0)) {
      store.selectedUnitIds.clear();
      store.selectedStructIds.clear();
      store.onSelectionChanged();
      store.onDemolishChanged();
    }
  },

  _getSelectedUnitSprites() {
    const selList = [];
    for (const id of store.selectedUnitIds) {
      const u = this.unitSprites.get(id);
      if (u && u.ownerId === store.myPlayerId) selList.push(u);
    }
    return selList;
  },

  _defaultFormationFacing(wx, wy, selList) {
    if (!selList.length) return { fx: 0, fy: 1 };
    let mx = 0, my = 0;
    for (const u of selList) { mx += u.curX; my += u.curY; }
    mx /= selList.length; my /= selList.length;
    const d = Math.hypot(wx - mx, wy - my);
    const ang = d > 10 ? Math.atan2(wy - my, wx - mx) : Math.PI * 0.5;
    return { fx: Math.cos(ang), fy: Math.sin(ang) };
  },

  _issueCommandAt(wx, wy, { forceMove = false, fx = null, fy = null } = {}) {
    if (store.selectedUnitIds.size === 0) return false;
    const unitIds = [...store.selectedUnitIds];
    const hasCustomFacing = fx !== null && fy !== null && Math.hypot(fx, fy) > 0.1;

    if (!hasCustomFacing) {
      const camZoom = this.cameras.main?.zoom || 0.5;
      const fireUnitLock = (hostileU) => {
        this.ghostSlots = [];
        this.ghostArcs = [];
        this.focusTargetFx = {
          kind: 'unit', id: hostileU.id, wx: hostileU.curX, wy: hostileU.curY,
          r: 26, topOff: (hostileU.h || 54) + 18, t: 0, dur: 1.45,
        };
        this.spawnRipple(hostileU.curX, hostileU.curY, 0xff4d42);
        this.spawnBurst(hostileU.curX, hostileU.curY - 18, 0xff6b58, 7);
        store.commandUnits({ unitIds, targetUnitId: hostileU.id });
        store.haptic?.('medium');
        return true;
      };
      const fireStructLock = (stHit) => {
        const rec = stHit.rec || stHit;
        const sp = stHit.sp || (isCamp(rec.code) ? iso(rec.gx + 0.5, rec.gy + 0.5) : iso(rec.gx, rec.gy));
        const baseR = stHit.baseR || (rec.code === 99 ? 98 : isCamp(rec.code) ? 66 : 44);
        const topOff = (stHit.visualH || (rec.code === 99 ? 175 : isCamp(rec.code) ? 105 : 122)) + 14;
        this.ghostSlots = [];
        this.ghostArcs = [];
        this.focusTargetFx = {
          kind: 'struct', id: rec.structId, wx: sp.x, wy: sp.y,
          r: Math.min(92, baseR * 0.86), topOff, t: 0, dur: 1.55,
        };
        this.spawnRipple(sp.x, sp.y, 0xff4d42);
        this.spawnBurst(sp.x, sp.y - topOff * 0.45, 0xff6b58, 8);
        store.commandUnits({ unitIds, targetStructId: rec.structId });
        store.haptic?.('medium');
        return true;
      };

      // İNCE DETAY #4: Taktik zoomda (camZoom >= 0.22) 3B kule/yapı vs birim skorlaması bölük rozetinden (_pickArmyMarkerAt) ÖNCE çalışır!
      if (camZoom < 0.22) {
        const hostileMarker = this._pickArmyMarkerAt(wx, wy, 'hostile');
        if (hostileMarker && hostileMarker.unitIds.length > 0) {
          this.ghostSlots = [];
          this.ghostArcs = [];
          this.focusTargetFx = { kind: 'point', id: 0, wx: hostileMarker.cx, wy: hostileMarker.cy, r: 44, topOff: 58, t: 0, dur: 1.4 };
          this.spawnRipple(hostileMarker.cx, hostileMarker.cy, 0xff4d42);
          store.commandUnits({ unitIds, targetUnitId: hostileMarker.unitIds[0] });
          store.haptic?.('medium');
          return true;
        }
      }

      const unitCand = this._scoreHostileUnitAt(wx, wy);
      const structCand = this._scoreHostileStructAt(wx, wy);
      if (structCand && (!unitCand || structCand.score <= unitCand.score)) {
        return fireStructLock(structCand);
      }
      if (unitCand) {
        return fireUnitLock(unitCand.u);
      }
      const fallbackSt = this._pickHostileStructAt(wx, wy);
      if (fallbackSt) {
        return fireStructLock({ rec: fallbackSt });
      }

      if (camZoom >= 0.22) {
        const hostileMarker = this._pickArmyMarkerAt(wx, wy, 'hostile');
        if (hostileMarker && hostileMarker.unitIds.length > 0) {
          this.ghostSlots = [];
          this.ghostArcs = [];
          this.spawnRipple(hostileMarker.cx, hostileMarker.cy, 0xff4d42);
          store.commandUnits({ unitIds, targetUnitId: hostileMarker.unitIds[0] });
          store.haptic?.('medium');
          return true;
        }
      }

      // 2.5) Aktif Kurt İnine tıklama -> İni Kuşat & Yık!
      const activeDen = this._pickWolfDenAt(wx, wy);
      if (activeDen) {
        this.ghostSlots = [];
        this.ghostArcs = [];
        const dx = activeDen.wx * WORLD_SCALE, dy = activeDen.wy * WORLD_SCALE;
        this.focusTargetFx = { kind: 'den', id: activeDen.z, wx: dx, wy: dy, r: 58, topOff: 96, t: 0, dur: 1.55 };
        this.spawnRipple(dx, dy, 0xf97316);
        this.spawnBurst(dx, dy - 22, 0xfdba74, 8);
        store.commandUnits({ unitIds, targetDenZoneId: activeDen.z });
        store.haptic?.('medium');
        return true;
      }
    }

    this.focusTargetFx = null;

    // 3) Haritada bir noktaya tıklama / cephe sürükleme -> Yönlü V-Okları & Cephe Yayı (900 ms) + Yürüyüş!
    const zid = this.hitTestZone(wx, wy);
    if (zid < 0) return false;
    const now = this.time.now;
    const isDoubleGround = !hasCustomFacing && (now - this.lastGroundTap.t < 380) && (Math.hypot(wx - this.lastGroundTap.wx, wy - this.lastGroundTap.wy) < 95);
    this.lastGroundTap = { wx, wy, t: isDoubleGround ? 0 : now };
    const wantForce = !!forceMove || isDoubleGround;

    const zOwner = store.zoneOwners[zid];
    const isAllyZone = this._isAllyOwner(zOwner);
    const isEnemyOrWild = zOwner !== store.myPlayerId && !isAllyZone;
    const col = wantForce ? 0x67ccf2 : isAllyZone ? 0x34d399 : (isEnemyOrWild ? 0xe89b48 : 0xe5c168);
    this.spawnRipple(wx, wy, col);
    if (wantForce) this._spawnFloatText(wx, wy - 44, 'Acil Yürüyüş', '#93c5fd');

    const selList = this._getSelectedUnitSprites();
    let useFx = fx, useFy = fy;
    if (!hasCustomFacing) {
      const def = this._defaultFormationFacing(wx, wy, selList);
      useFx = def.fx; useFy = def.fy;
    }
    this.spawnFormationPreview(wx, wy, useFx, useFy, { tight: false, dur: 0.90 });

    const payload = { unitIds, wx: wx / WORLD_SCALE, wy: wy / WORLD_SCALE, forceMove: wantForce };
    if (hasCustomFacing) { payload.fx = useFx; payload.fy = useFy; }
    store.commandUnits(payload);
    store.haptic?.('light');
    return true;
  },

  _bindInputs() {
    this.input.addPointer(1);
    this.input.mouse?.disableContextMenu();

    // Masaüstü WASD / Ok tuşlarıyla akıcı kamera kaydırma
    const setKey = (ev, down) => {
      // Komutan gözünden W basılıyken dönülürse tuş tekrarı kuşbakışı kamerayı kaydırmasın
      if (down && (this._fpAsleep || ev.repeat)) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      const k = ev.key.toLowerCase().replace('arrow', '');
      if (!(k in this.camKeys)) return;
      this.camKeys[k] = down;
      if (down && this.zoomingTween && store.mode === 'playing') this._kameraBirak();   // oyuncu kaydırıyor: süren animasyon bırakılır
    };
    window.addEventListener('keydown', (e) => setKey(e, true));
    window.addEventListener('keyup', (e) => setKey(e, false));
    window.addEventListener('blur', () => { for (const k of Object.keys(this.camKeys)) this.camKeys[k] = false; });

    this.input.on('pointerdown', (p) => {
      this.power?.markActive(2500);
      store.closeTray?.();

      if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
        this._clearHold(); this.cancelEdit(); this._cancelSelBox(); this.dragging = false; this.panBtn = 0;
        if (this.zoomingTween) this._kameraBirak();
        const p1 = this.input.pointer1, p2 = this.input.pointer2;
        this.pinchDist = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        this.pinchMid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
        return;
      }

      // Sağ veya orta fare tuşu: sürüklerse kamera kaydırır, kısa sağ tık seçili birliklere emir verir!
      if (!this._isTouchPtr(p) && (p.rightButtonDown() || p.middleButtonDown())) {
        this._clearHold(); this.cancelEdit(); this._cancelSelBox();
        this.dragging = true; this.dragMoved = false; this.panBtn = 2;
        this._surukleBasla(p);
        return;
      }

      if (store.mode === 'playing' && store.tool > 0 && !this.input.pointer2.isDown) {
        if (this.startEdit(p, store.tool)) { if (this.zoomingTween) this._kameraBirak(); store.haptic?.('light'); return; }
      }

      this.dragging = true; this.dragMoved = false; this.panBtn = 1;
      this._surukleBasla(p);

      const cam = this.cameras.main;
      if (store.mode === 'playing' && !store.tool && !store.abilityAim && !store.demolishMode && store.selectMode === 'pan' && cam.zoom >= 0.14) {
        const wp = cam.getWorldPoint(p.x, p.y);
        const hit = this.pickOwn(wp.x, wp.y);
        const id = ++this.pressId;
        const touch = this._isTouchPtr(p);
        const jitterTol = touch ? 16 : 10;

        if (hit && hit.rec.code !== 99 && hit.rec.code !== 17 && store.selectedUnitIds.size === 0) {
          const holdMs = touch ? 280 : 300;
          this.holdState = { id, ptr: p, t0: this.time.now, dur: holdMs, x: p.x, y: p.y };
          this.time.delayedCall(holdMs, () => {
            if (this.pressId !== id || !p.isDown || this.dragMoved || this.input.pointer2.isDown) { this._clearHold(); return; }
            if (Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y) >= jitterTol) { this._clearHold(); return; }
            this._clearHold();
            this.dragging = false;
            if (this.startEdit(p, 0)) store.haptic?.('medium');
          });
        } else if (!hit) {
          const unitsActiveNow = store.selectedUnitIds.size > 0 && !store.rallyPlacementMode
            && !(store.selectedStructIds.size > 0 && store.activeSelTab === 'structs');
          const onUnitOrStruct = this._pickUnitAt(wp.x, wp.y, 'any') || this._pickHostileStructAt(wp.x, wp.y) || this._pickWolfDenAt(wp.x, wp.y);
          if (unitsActiveNow && !onUnitOrStruct && this.hitTestZone(wp.x, wp.y) >= 0) {
            // Birlik seçiliyken hedef zemine >185ms basılı tut + sürükle -> Canlı Cephe Açısı Döndürme!
            const holdMs = 185;
            this.holdState = { id, ptr: p, t0: this.time.now, dur: holdMs, x: p.x, y: p.y };
            this.time.delayedCall(holdMs, () => {
              if (this.pressId !== id || !p.isDown || this.dragMoved || this.input.pointer2.isDown) { this._clearHold(); return; }
              if (Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y) >= jitterTol) { this._clearHold(); return; }
              this._clearHold();
              this.dragging = false;
              const selList = this._getSelectedUnitSprites();
              const def = this._defaultFormationFacing(wp.x, wp.y, selList);
              this.formAim = { wx: wp.x, wy: wp.y, sx: p.x, sy: p.y, fx: def.fx, fy: def.fy, aimed: false };
              store.haptic?.('light');
            });
          } else {
            // Harita kaydırma modunda: hızlı kaydır = harita kayar · ~230ms basılı tut + çek = asker+yapı seçim kutusu!
            const holdMs = touch ? 230 : 250;
            this.holdState = { id, ptr: p, t0: this.time.now, dur: holdMs, x: p.x, y: p.y };
            this.time.delayedCall(holdMs, () => {
              if (this.pressId !== id || !p.isDown || this.dragMoved || this.input.pointer2.isDown) { this._clearHold(); return; }
              if (Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y) >= jitterTol) { this._clearHold(); return; }
              this._clearHold();
              this.dragging = false;
              this.selBox = { sx: p.x, sy: p.y, ex: p.x, ey: p.y, active: true, kind: 'unit' };
              this._updateSelBox(p.x, p.y, p.x, p.y);
              store.haptic?.('medium');
            });
          }
        }
      }
    });

    this.input.on('pointermove', (p) => {
      const cam = this.cameras.main;

      // 2 parmakla aynı anda hem harita kaydırma hem yakınlaştırma (pinch + pan)!
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
        this._clearHold(); this.cancelEdit(); this._cancelSelBox();
        this.pinchLockUntil = this.time.now + 150;
        const p1 = this.input.pointer1, p2 = this.input.pointer2;
        const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        const mx = (p1.x + p2.x) * 0.5, my = (p1.y + p2.y) * 0.5;
        const z0 = cam.zoom, z1 = this.pinchDist > 10 && d > 10 ? Phaser.Math.Clamp(z0 * (d / this.pinchDist), this.minZoom, this.maxZoom) : z0;
        // Parmakların arasındaki dünya noktası parmaklarla birlikte gider
        const m = this.pinchMid || (this.pinchMid = { x: mx, y: my }), ox = cam.width / 2, oy = cam.height / 2;
        this._applyCamera(this.focusWx + (m.x - ox) / z0 - (mx - ox) / z1, this.focusWy + (m.y - oy) / z0 - (my - oy) / z1, z1);
        this._kameraOynadi();
        this.pinchDist = d;
        m.x = mx; m.y = my;
        this.dragMoved = true;
        return;
      }

      if (this.edit) { this.moveEdit(p); return; }

      if (this.formAim && p.isDown) {
        const dScr = Math.hypot(p.x - this.formAim.sx, p.y - this.formAim.sy);
        if (dScr > 12) {
          const wpNow = cam.getWorldPoint(p.x, p.y);
          const dx = wpNow.x - this.formAim.wx, dy = wpNow.y - this.formAim.wy;
          const dW = Math.hypot(dx, dy);
          if (dW > 8) {
            this.formAim.fx = dx / dW;
            this.formAim.fy = dy / dW;
            this.formAim.aimed = true;
          }
        }
        return;
      }

      if (this.selBox && p.isDown) {
        this.selBox.ex = p.x; this.selBox.ey = p.y;
        if (this.selBox.kind === 'demolish') this._updateDemolishBox(this.selBox.sx, this.selBox.sy, p.x, p.y);
        else this._updateSelBox(this.selBox.sx, this.selBox.sy, p.x, p.y);
        return;
      }

      if (this.dragging && p.isDown) {
        const distFromStart = Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y);
        const thresh = this._isTouchPtr(p) ? 10 : 6;
        if (distFromStart > thresh) {
          if (!this.dragMoved && this.zoomingTween) this._kameraBirak();
          this.dragMoved = true;
          this._clearHold();

          // Masaüstünde birlik seçiliyken Sağ Tık + Sürükle -> Canlı Cephe Açısı Döndürme!
          if (this.panBtn === 2 && p.rightButtonDown?.() && store.mode === 'playing' && !store.demolishMode && store.selectedUnitIds.size > 0) {
            const wpStart = cam.getWorldPoint(this.dragStart.x, this.dragStart.y);
            if (this.hitTestZone(wpStart.x, wpStart.y) >= 0) {
              const wpNow = cam.getWorldPoint(p.x, p.y);
              const dx = wpNow.x - wpStart.x, dy = wpNow.y - wpStart.y;
              const dW = Math.hypot(dx, dy);
              const selList = this._getSelectedUnitSprites();
              const def = this._defaultFormationFacing(wpStart.x, wpStart.y, selList);
              this.dragging = false;
              this.formAim = {
                wx: wpStart.x, wy: wpStart.y,
                sx: this.dragStart.x, sy: this.dragStart.y,
                fx: dW > 8 ? dx / dW : def.fx,
                fy: dW > 8 ? dy / dW : def.fy,
                aimed: dW > 8,
              };
              return;
            }
          }

          // Yıkım / Geri Dönüşüm modunda sürükle -> Çoklu yapı seçim kutusu!
          if (this.panBtn === 1 && store.mode === 'playing' && store.demolishMode && cam.zoom >= 0.14) {
            this.dragging = false;
            this.selBox = { sx: this.dragStart.x, sy: this.dragStart.y, ex: p.x, ey: p.y, active: true, kind: 'demolish' };
            this._updateDemolishBox(this.selBox.sx, this.selBox.sy, p.x, p.y);
            return;
          }

          // Tek seferlik kutu SEÇ modu (veya PC'de Shift + sürükle) => Birleşik Asker+Yapı Kutu Seçimi!
          const wantBox = this.panBtn === 1 && store.mode === 'playing' && !store.tool &&
            (store.selectMode === 'box' || !!p.event?.shiftKey) && cam.zoom >= 0.14;
          if (wantBox) {
            this.dragging = false;
            this.selBox = { sx: this.dragStart.x, sy: this.dragStart.y, ex: p.x, ey: p.y, active: true, kind: 'unit' };
            this._updateSelBox(this.selBox.sx, this.selBox.sy, p.x, p.y);
            return;
          }
        }
        // Varsayılan: 1 parmak / sol tık sürükle HER ZAMAN haritayı serbestçe sağa-sola kaydırır!
        if (this.dragMoved) {
          const dx = p.x - this.dragPrev.x, dy = p.y - this.dragPrev.y;
          this._applyCamera(this.focusWx - dx / cam.zoom, this.focusWy - dy / cam.zoom, cam.zoom);
          // Bırakınca süren kayma: 1/60 sn'deki dünya pikseli, son birkaç olayın ortalaması
          const simdi = performance.now(), k = 16.7 / Math.max(4, simdi - this._surT) / cam.zoom;
          this._surT = simdi;
          this.vel.x += (-dx * k - this.vel.x) * 0.5; this.vel.y += (-dy * k - this.vel.y) * 0.5;
          this.power?.setState({ hasInertia: true });
          this._kameraOynadi();
        }
        this.dragPrev.x = p.x; this.dragPrev.y = p.y;
        return;
      }

      if (!IS_MOBILE) {
        const wp = cam.getWorldPoint(p.x, p.y);
        const zid = this.hitTestZone(wp.x, wp.y);
        if (zid !== this.hoverZoneId) { this.hoverZoneId = zid; this.redrawBorders(false); }
        if (store.mode === 'playing' && store.tool > 0 && cam.zoom >= MIN_BUILD_ZOOM) {
          if (store.tool === 18) {
            this.hoverCell = { x: Math.round(wp.x), y: Math.round(wp.y), t: 18 };
            this._drawBannerGhost(wp.x, wp.y);
          } else if (store.tool === 19) {
            this.hoverCell = { x: Math.round(wp.x), y: Math.round(wp.y), t: 19 };
            this._drawTrapGhost(wp.x, wp.y);
          } else if (isCamp(store.tool)) {
            const a = this.campAnchor(wp.x, wp.y);
            if (!this.hoverCell || this.hoverCell.x !== a.x || this.hoverCell.y !== a.y || this.hoverCell.t !== store.tool) {
              this.hoverCell = { x: a.x, y: a.y, t: store.tool };
              this._drawCampGhost(a.x, a.y, store.tool);
              if (cam.zoom < 0.22 && this.gridVisible) this._redrawGrid();
            }
          } else {
            const c = this.toGrid(wp.x, wp.y);
            if (!this.hoverCell || this.hoverCell.x !== c.x || this.hoverCell.y !== c.y || this.hoverCell.t !== store.tool) {
              this.hoverCell = { x: c.x, y: c.y, t: store.tool };
              this._drawWallGhost([[c.x, c.y]], store.tool);
              if (cam.zoom < 0.22 && this.gridVisible) this._redrawGrid();
            }
          }
        } else if (this.hoverCell) {
          this.hoverCell = null;
          this._clearGhost();
        }
      }
    });

    this.input.on('pointerup', (p) => {
      this.pressId++;
      this._clearHold();
      if (!this.input.pointer1.isDown || !this.input.pointer2.isDown) {
        this.pinchDist = 0;
        this.pinchMid = null;
      }

      if (this.edit) { this.endEdit(); return; }

      if (this.formAim) {
        const aim = this.formAim;
        this.formAim = null;
        this.dragging = false;
        this.panBtn = 0;
        this._issueCommandAt(aim.wx, aim.wy, aim.aimed ? { fx: aim.fx, fy: aim.fy } : {});
        return;
      }

      if (this.selBox) {
        if (this.selBox.kind === 'demolish') this._finishDemolishBox(!!p.event?.shiftKey);
        else this._finishSelBox(!!p.event?.shiftKey);
        this.dragging = false; this.panBtn = 0;
        return;
      }

      // El durduktan sonra bırakıldıysa harita kendi kendine kaymaz
      if (this.dragging && this.dragMoved && performance.now() - this._surT > 60) {
        this.vel.x = 0; this.vel.y = 0; this.power?.setState({ hasInertia: false });
      }
      const wasClick = this.dragging && !this.dragMoved;
      const btn = this.panBtn;
      this.dragging = false; this.panBtn = 0;
      if (!wasClick || this.time.now < this.pinchLockUntil) return;

      // Tek seferlik kutu SEÇ aktifken sürüklemek yerine tıklandıysa serbest harita moduna dön
      if (store.selectMode === 'box') store.setSelectMode('pan');

      const wp = this.cameras.main.getWorldPoint(p.x, p.y);

      // Komutan yeteneği nişanı: dokunulan yöne dalar, sağ tık vazgeçer
      if (store.mode === 'playing' && store.abilityAim) {
        if (btn === 2) store.cancelAbilityAim();
        else store.castAbility(store.abilityAim, wp.x / WORLD_SCALE, wp.y / WORLD_SCALE);
        return;
      }

      // Kısa sağ tık: yıkım/sancak modundaysa kapat; birlik seçiliyse emir ver; Ana Kale seçiliyse Toplanma Sancağını taşı!
      if (btn === 2) {
        if (store.mode === 'playing') {
          if (store.demolishMode) store.setDemolishMode(false);
          else if (store.rallyPlacementMode) store.setRallyMode(false);
          else if (store.selectedUnitIds.size > 0) this._issueCommandAt(wp.x, wp.y);
          else if (store.selectedStructIds.size === 1) {
            const selId = [...store.selectedStructIds][0];
            const st = (store.structures || []).find((s) => s.id === selId && s.ownerId === store.myPlayerId);
            if (st && st.code === 99) {
              this.spawnRipple(wp.x, wp.y, 0xe5c168);
              store.setRallyPoint(wp.x / WORLD_SCALE, wp.y / WORLD_SCALE);
            }
          }
        }
        return;
      }

      const zid = this.hitTestZone(wp.x, wp.y);
      // Kıyıda duran birliğin gövdesi ekranda bölgenin dışına, denize taşar: oraya dokunmak onu yine de seçer
      if (zid < 0 && (store.mode !== 'playing' || !this._pickUnitAt(wp.x, wp.y, 'own'))) return;
      const z = store.continent.zones[zid];

      if (store.mode === 'landing') {
        if (z.isSpawn) {
          if (store.slots[z.spawnSlot] === null) { store.haptic('medium'); store.claimSlot(z.spawnSlot); }
          else store.onToast('Bu kıyı dolu.');
        }
        return;
      }

      if (store.mode !== 'playing') return;
      if (store.tool > 0) {
        // Kıta geneli çok uzaktayken inşa aracıyla tıklanırsa Ana Kaleye DEĞİL, tam tıklanan noktaya yakınlaş!
        if (this.cameras.main.zoom < MIN_BUILD_ZOOM) {
          this.zoomToPoint(wp.x, wp.y, 0.24, 360);
        }
        return;
      }

      // Ana Kale Toplanma Sancağı (Rally Pennant) yerleştirme modu aktifse zemine sancağı dik!
      if (store.rallyPlacementMode) {
        this.spawnRipple(wp.x, wp.y, 0xe5c168);
        store.setRallyPoint(wp.x / WORLD_SCALE, wp.y / WORLD_SCALE);
        store.setRallyMode(false);
        return;
      }

      // Yıkım / Geri Dönüşüm modunda tekli tıklama -> Yapıyı seç / bırak!
      if (store.demolishMode) {
        const hit = this.pickOwn(wp.x, wp.y);
        if (!hit) return;
        const rec = hit.rec;
        if (rec.code === 99 || rec.code === 17) {
          sfx.deny?.();
          store.onToast('Ana Kale ve Sınır Karakolu kaldırılamaz.');
          return;
        }
        const q = isCamp(rec.code) ? iso(rec.gx + 0.5, rec.gy + 0.5) : iso(rec.gx, rec.gy);
        if (store.selectedStructIds.has(rec.structId)) {
          store.selectedStructIds.delete(rec.structId);
          sfx.click?.();
        } else {
          store.selectedStructIds.add(rec.structId);
          sfx.select?.();
          this.spawnRipple(q.x, q.y, 0xff7a66);
        }
        store.haptic?.('light');
        store.onDemolishChanged();
        return;
      }

      // Uzak kıta görünümünde dost Stratejik Ordu Önizleme Sancağına tıklama -> Bölüğü anında seç!
      if (this._armyMarkerHits?.length) {
        const ownMarker = this._pickArmyMarkerAt(wp.x, wp.y, 'own');
        if (ownMarker && ownMarker.unitIds.length > 0) {
          store.selectedStructIds.clear();
          if (!p.event?.shiftKey) store.selectedUnitIds.clear();
          for (const uid of ownMarker.unitIds) store.selectedUnitIds.add(uid);
          store.activeSelTab = 'units';
          this.spawnRipple(ownMarker.cx, ownMarker.cy, 0xf2cf78);
          sfx.select?.();
          store.haptic?.('light');
          store.onSelectionChanged();
          store.onDemolishChanged();
          return;
        }
      }

      if (this.cameras.main.zoom < 0.22 && store.selectedUnitIds.size === 0 && store.selectedStructIds.size === 0) {
        if (this.zoomingTween) return;       // maç başı süzülmesi: kaçan bir tıklama kamerayı başka yere götürmesin
        store.selectedZoneId = zid;
        this.zoomToZone(zid, this.tacticalZoom, 620);
        return;
      }

      const unitsActive = store.selectedUnitIds.size > 0 && !(store.selectedStructIds.size > 0 && store.activeSelTab === 'structs');

      // 1) Birlik sekmesi aktifken düşmana/kurda/haritaya tıklama -> Doğrudan Hareket & Saldırı emri!
      if (unitsActive) {
        const ownU = this._pickUnitAt(wp.x, wp.y, 'own');
        if (ownU) {
          const now = this.time.now;
          if (this.lastUnitTap.id === ownU.id && now - this.lastUnitTap.t < 350) {
            const view = this.cameras.main.worldView;
            store.selectedUnitIds.clear();
            for (const u of this.unitSprites.values()) {
              if (u.ownerId === store.myPlayerId && u.kind === ownU.kind && view.contains(u.curX, u.curY)) {
                store.selectedUnitIds.add(u.id);
              }
            }
            this.lastUnitTap.id = null;
            sfx.select?.();
            store.onSelectionChanged();
            return;
          }
          this.lastUnitTap = { id: ownU.id, t: now };
          if (p.event?.shiftKey) {
            if (store.selectedUnitIds.has(ownU.id)) store.selectedUnitIds.delete(ownU.id);
            else store.selectedUnitIds.add(ownU.id);
          } else {
            store.selectedUnitIds.clear();
            store.selectedUnitIds.add(ownU.id);
          }
          sfx.select?.();
          store.onSelectionChanged();
          return;
        }
        // Kendi yapına tıklama koruması: düşman hedeflenmiyorsa orduyu kalenin/kampın üstüne yürütme, o yapıyı seç!
        if (!this._pickUnitAt(wp.x, wp.y, 'hostile') && !this._pickHostileStructAt(wp.x, wp.y) && !this._pickArmyMarkerAt(wp.x, wp.y, 'hostile')) {
          const ownHit = this.pickOwn(wp.x, wp.y);
          if (ownHit) {
            const rec = ownHit.rec;
            const q = isCamp(rec.code) ? iso(rec.gx + 0.5, rec.gy + 0.5) : iso(rec.gx, rec.gy);
            store.selectedUnitIds.clear();
            store.selectedStructIds.clear();
            store.selectedStructIds.add(rec.structId);
            store.activeSelTab = 'structs';
            this.spawnRipple(q.x, q.y, 0xf2cf78);
            sfx.select?.();
            store.haptic?.('light');
            store.onSelectionChanged();
            store.onDemolishChanged();
            return;
          }
        }
        // Masaüstü: sol tık emir vermez, konumlandırmayı kapatıp seçimi bırakır (emir = sağ tık).
        // Böylece asker seçiliyken sol tıkla çıkıp hemen inşa edilebilir. Dokunmatikte tek dokunuş emir verir.
        if (!this._isTouchPtr(p)) {
          store.selectedUnitIds.clear();
          store.selectedStructIds.clear();
          sfx.click?.();
          store.haptic?.('light');
          store.onSelectionChanged();
          store.onDemolishChanged();
          return;
        }
        this._issueCommandAt(wp.x, wp.y);
        return;
      }

      // 2) Kendi askerine tıkla -> Askeri seç!
      const ownU = this._pickUnitAt(wp.x, wp.y, 'own');
      if (ownU) {
        this.lastUnitTap = { id: ownU.id, t: this.time.now };
        store.selectedStructIds.clear();
        store.selectedUnitIds.clear();
        store.selectedUnitIds.add(ownU.id);
        store.activeSelTab = 'units';
        sfx.select?.();
        store.haptic?.('light');
        store.onSelectionChanged();
        store.onDemolishChanged();
        return;
      }

      // 3) Kendi yapına tıkla -> Yapıyı seç (Alt çubukta Yükselt, Toplanma Sancağı ve %50 Kaldır seçenekleri açılır!)
      const hit = this.pickOwn(wp.x, wp.y);
      if (hit) {
        const rec = hit.rec;
        const q = isCamp(rec.code) ? iso(rec.gx + 0.5, rec.gy + 0.5) : iso(rec.gx, rec.gy);
        const multiMode = store.selectedStructIds.size > 1 || !!p.event?.shiftKey;
        if (multiMode) {
          if (rec.code === 99 || rec.code === 17) {
            sfx.deny?.();
            store.onToast('Ana Kale ve Sınır Karakolu çoklu yıkıma eklenemez.');
            return;
          }
          if (store.selectedStructIds.has(rec.structId)) {
            store.selectedStructIds.delete(rec.structId);
            sfx.click?.();
          } else {
            store.selectedStructIds.add(rec.structId);
            sfx.select?.();
            this.spawnRipple(q.x, q.y, 0xf2cf78);
          }
        } else if (store.selectedStructIds.size === 1 && store.selectedStructIds.has(rec.structId)) {
          store.selectedStructIds.clear();
          sfx.click?.();
        } else {
          store.selectedStructIds.clear();
          store.selectedStructIds.add(rec.structId);
          store.activeSelTab = 'structs';
          sfx.select?.();
          this.spawnRipple(q.x, q.y, 0xf2cf78);
        }
        store.haptic?.('light');
        store.onDemolishChanged();
        return;
      }

      // Boş zemine tıklandıysa seçili yapıları temizle
      if (store.selectedStructIds.size > 0) {
        store.selectedStructIds.clear();
        if (store.selectedUnitIds.size > 0) store.activeSelTab = 'units';
        sfx.click?.();
        store.onDemolishChanged();
        store.onSelectionChanged();
      }
      store.selectedZoneId = zid;
    });

    this.input.on('wheel', (p, _objs, _dx, dy) => {
      this.power?.markActive(1500);
      // Olay satır ya da sayfa cinsinden gelebilir (Firefox); dokunmatik yüzeyde iki parmakla açma ctrlKey ve küçük paylarla gelir
      const ev = p.event;
      let pay = Math.sign(dy) * 100;                                // olaysız çağrı: bir kademe
      if (ev?.type === 'wheel') pay = dy * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 300 : 1) * (ev.ctrlKey && Math.abs(dy) < 50 ? 7 : 1);
      this._tekerle(pay, p.x, p.y);
    });
  },

  _surukleBasla(p) {
    this.dragStart.x = this.dragPrev.x = p.x; this.dragStart.y = this.dragPrev.y = p.y;
    this.vel.x = 0; this.vel.y = 0;
    this._surT = performance.now();
  },

  /** Tekerlek yakınlaşması bitti: imleçteki inşa hayaleti yeni yakınlığa göre çizilsin ya da çok uzaktaysa kalksın */
  _hayaletYenile() {
    if (IS_MOBILE || !(store.tool > 0) || !this.hoverCell || this.edit) return;
    const { x, y } = this.hoverCell;
    if (this.cameras.main.zoom < MIN_BUILD_ZOOM) this._clearGhost();
    else if (store.tool === 18) this._drawBannerGhost(x, y);
    else if (store.tool === 19) this._drawTrapGhost(x, y);
    else if (isCamp(store.tool)) this._drawCampGhost(x, y, store.tool);
    else this._drawWallGhost([[x, y]], store.tool);
  },
};
