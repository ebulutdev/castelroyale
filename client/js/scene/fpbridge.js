// Komutan gözü köprüsü: kuşbakışını uyut, uyandır, izle. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { LX } from '../fp/coords.js';
import { WORLD_SCALE, isHeroKind } from './base.js';

export default {
  // ==================== KOMUTAN GÖZÜ KÖPRÜSÜ (client/js/fp) ====================
  // Birinci şahıstayken Phaser ne çizer ne girdi okur; store ve sahne kayıtları sunucu paketleriyle güncel kalır.
  // Oyun saatine (store.elapsed) dokunulmaz.

  /** Phaser çizimini ve girdisini durdur. Tuval son kareyi göstermeyi sürdürür (dalış geçişi bunun üstünde başlar). */
  fpSleep() {
    if (this._fpAsleep) return;
    this._fpAsleep = true;
    this._fpHalt();
    this.input.manager.enabled = false;
    // rAF döner ama kare işlenmez. loop.sleep() kullanılmaz: sekme görünür olunca perf.js/Phaser onu kendiliğinden
    // uyandırır; ayrıca karo yükleme kuyruğu (mapTiles.js) loop.frame'in ilerlemesine bakar.
    const loop = this.game.loop;
    this._fpLoopCb = loop.callback;
    loop.callback = () => {};
    this._fpPack = 0;
    this._fpLast = [];         // komutanın ölüm olayları: fpWake oynatır
    this._fpSeasonAt = performance.now();
    for (const u of this.unitSprites.values()) u.fpHold = null;   // önceki dönüşün tutması yenisine karışmasın
    // Gece ışık haritasının ilk kurulumu ve ilk çizimi ~25 ms: gece birinci şahıstayken çökerse dönüş karesine kalmasın
    const dn = this.dayNight;
    if (dn?._lmOk && !dn.lm) dn._ensureLightmap(this.cameras.main).stamp('dn_lm', undefined, 0, 0, { alpha: 0 });
  },

  /**
   * Aynı çağrı içinde kuşbakışına dön: birikmiş durum uygulanır, birlikler güncel konuma oturur, kamera komutana
   * ortalanır ve bir kare hemen çizilir. x, y mantıksal; verilmezse kendi komutanımız, zoom verilmezse standart zoom.
   * x, y verilirse id numaralı birim de tam orada ve fx, fy yönünde durur: sunucu birkaç yüz ms geriden yetişir,
   * komutan bu sürede geri kaymaz.
   */
  fpWake({ x, y, zoom, id, fx, fy } = {}) {
    if (!this._fpAsleep) return;
    this._fpAsleep = false;
    // Önce döngü ve girdi: aşağıda bir şey hata verse bile kuşbakışı donuk kalmaz
    const loop = this.game.loop;
    loop.callback = this._fpLoopCb;
    this._fpLoopCb = null;
    loop.resetDelta();
    for (const p of this.input.manager.pointers) { p.buttons = 0; p.isDown = false; p.primaryDown = false; }
    this.input.manager.enabled = true;
    this.power?.markActive(3000);
    this._fpHalt();
    this._clearTransientFx();
    if (this.tileStreamer) this.tileStreamer._uploadFrame = loop.frame;   // bu kare karo yüklemesin
    if (store.continent) {
      this._syncUnits();
      for (const u of this.unitSprites.values()) {
        u.curX = u.targetX; u.curY = u.targetY; u.vMs = 0;
        u.hpShown = u.hp;
        u.combatUntil = u.hitFlashUntil = u.healFlashUntil = u.dustUntil = 0;
      }
      const hero = this.unitSprites.get(id);
      if (hero) {
        hero.fx = fx; hero.fy = fy;
        hero.fpHold = { x: x * WORLD_SCALE, y: y * WORLD_SCALE, d: Infinity, until: performance.now() + 1000 };
        this._fpKeepHold(hero);
        hero.curX = hero.targetX; hero.curY = hero.targetY;
        x = hero.curX / WORLD_SCALE; y = hero.curY / WORLD_SCALE;   // kamera tam komutanın üstünde
      }
      this._syncStructures();
      this._syncWolfDens();
      this._syncTraps();
      this._recalcZoomBounds();
      this._fpFollow(x, y, zoom);
      // Komutan düştüyse ölümü dönüş karesinde görünür
      if (this._fpLast.length) this.handleCombatEvents(this._fpLast);
    }
    // perf.js'in kare atlayan sarmalayıcısını beklemeden doğrudan çiz: dönüş bu karede görünür
    this.game.step(performance.now(), 16);
  },

  /** Dalışın kuşbakışıyla hizalanması için kamera (fpSleep'ten sonra oku: süren kamera kayması orada durur) */
  fpView() {
    const cam = this.cameras.main;
    return {
      centerX: (cam.scrollX + cam.width / 2) / WORLD_SCALE,
      centerY: (cam.scrollY + cam.height / 2) / WORLD_SCALE,
      zoom: cam.zoom,
      pxPerMeter: cam.zoom * WORLD_SCALE * LX,   // ekranda yatay 1 m; dikey 1 m bunun sin 45° katı
      width: cam.width,
      height: cam.height,
    };
  },

  /** Birimin baş hizasının tuvale göre ekran konumu (CSS px). Hep aynı nesneyi döner; yer ayırmaz. */
  unitScreenPos(id) {
    const out = this._fpScr || (this._fpScr = { x: 0, y: 0, visible: false });
    const u = this.unitSprites.get(id);
    if (!u) { out.visible = false; return out; }
    const cam = this.cameras.main;
    const hw = cam.width / 2, hh = cam.height / 2;
    out.x = (u.curX - cam.scrollX - hw) * cam.zoom + hw;
    out.y = (u.curY - u.h - cam.scrollY - hh) * cam.zoom + hh;
    out.visible = !this._fpAsleep && cam.zoom >= 0.11 && out.x >= 0 && out.x <= cam.width && out.y >= 0 && out.y <= cam.height;
    return out;
  },

  /** Dönüşten sonra komutanı bırakıldığı yerde tut; sunucu oraya varınca, uzaklaşınca (yeni emir) ya da süre dolunca bırak */
  _fpKeepHold(rec) {
    const h = rec.fpHold, d = Math.hypot(rec.targetX - h.x, rec.targetY - h.y);
    if (d < 12 || d > h.d + 20 || performance.now() > h.until) { rec.fpHold = null; return; }
    h.d = Math.min(h.d, d);
    rec.targetX = h.x; rec.targetY = h.y;
  },

  /** Süren jestleri, kamera hareketini ve basılı tuşları bırak */
  _fpHalt() {
    this._camTween?.stop();
    this._camTween = null;
    this.zoomingTween = false;
    this.vel.x = 0; this.vel.y = 0;
    this.power?.setState({ hasInertia: false });
    for (const k in this.camKeys) this.camKeys[k] = false;
    this.pressId++;            // bekleyen uzun basış zamanlayıcıları geçersiz
    this.dragging = false; this.dragMoved = false; this.panBtn = 0;
    this.pinchDist = 0; this.pinchMid = null;
    this.formAim = null;
    this._clearHold();
    if (this.edit) this.cancelEdit();
    if (this.selBox) this._cancelSelBox();
  },

  /** Kamerayı komutana ortala ve o görünümün karolarını/görünürlüğünü hazırla */
  _fpFollow(x, y, zoom = this.tacticalZoom) {
    let wx = x * WORLD_SCALE, wy = y * WORLD_SCALE;
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) {
      wx = this.focusWx; wy = this.focusWy;
      for (const u of this.unitSprites.values()) {
        if (u.heroic && u.ownerId === store.myPlayerId) { wx = u.targetX; wy = u.targetY; break; }
      }
    }
    this._applyCamera(wx, wy, zoom);
    this.cameras.main.preRender();   // worldView çizim beklemeden güncellensin (görünürlük ve karolar buna bakar)
    const now = performance.now();
    this._syncSoftSeasonLayers((now - this._fpSeasonAt) / 1000);
    this._fpSeasonAt = now;
    this._updateLodVisibility();
  },

  /**
   * Birinci şahıstaki hafif eşitleme: iş 10 pakete (~1 sn) bölünür, her pakete tek parça düşer.
   * Böylece kare bütçesi yenmez, fpWake'e de yalnız son saniyenin farkı kalır.
   */
  _fpSyncLight() {
    this._uploadTile();
    const n = this._fpPack = (this._fpPack + 1) % 10;
    if (n === 1 || n === 6) {
      this._syncUnits();
      for (const u of this.unitSprites.values()) { u.curX = u.targetX; u.curY = u.targetY; }
    } else if (n === 3) this._syncStructures();
    else if (n === 5) { this._syncWolfDens(); this._syncTraps(); }
    else if (n === 8) this._fpFollow();
  },

  /**
   * Çözülmüş harita karolarından en çok birini ekran kartına yükle (kuşbakışında karede, birinci şahısta pakette bir).
   * <img>'den doku yüklemek ana iş parçacığını 30-60 ms kilitliyordu; aynı dosyadan (önbellek) ImageBitmap ayrı iş
   * parçacığında çözülür ve ~3 ms'de yüklenir. Karo akışı (mapTiles.js) bu yüzden kendisi yükleme yapmaz.
   */
  _uploadTile() {
    const ts = this.tileStreamer;
    if (!ts) return;
    for (const q of ts._uploadQ) {
      if (q.file) continue;
      q.file = q.img;
      fetch(q.e.url).then((r) => r.blob()).then(createImageBitmap).then((b) => { q.img = b; q.ready = true; }, () => { q.ready = true; });
    }
    const q = ts._uploadQ[0];
    if (q?.ready) {
      ts.uploadsPerFrame = 1;
      ts._drainUploads();
      if (ts._uploadQ[0] !== q && q.img !== q.file) {
        // Çözülmüş kopya (~13 MB) ekran kartında: bellekte dosyanın kendisi kalsın (bağlam yenilenirse ondan yüklenir)
        const src = this.textures.exists(q.key) ? this.textures.get(q.key).source[0] : null;
        if (src?.glTexture?.pixels === q.img) src.glTexture.pixels = src.image = src.source = q.file;
        q.img.close();
      }
    }
    ts.uploadsPerFrame = 0;
  },

  /** Birinci şahısta ses/efekt üretilmez; yalnız oyuncunun bilmesi gereken bildirimler iletilir */
  _fpNotify(events) {
    const me = store.myPlayerId;
    for (const ev of events) {
      switch (ev.type) {
        case 'wolfRaid': if (ev.targetPlayerId === me) store.onWolfRaid?.(ev); break;
        case 'underAttack': if (ev.ownerId === me) store.onUnderAttack?.(ev); break;
        case 'zoneChanged': store.onZoneChanged?.(ev); break;
        case 'finale': store.onFinale?.(ev); break;
        case 'heroDown': if (ev.ownerId === me) this._fpLast.push(ev); break;   // aynı pakette index.js çıkışı başlatır
        case 'death': if (ev.o === me && isHeroKind(ev.kind)) this._fpLast.push(ev); break;
        case 'allianceProposed': case 'allianceFormed': case 'allianceBroken': case 'allianceRejected':
          store.onDiplomacyEvent?.(ev); break;
      }
    }
  },
};
