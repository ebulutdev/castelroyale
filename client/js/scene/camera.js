// Kamera, yakınlaştırma ve ayrıntı kademeleri. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
//   • Kameranın tek sahibi var (this._kam): süren animasyon ya da tekerlek yakınlaşması kare başına bir kez, kare başında yazar.
//     Yeni animasyon öncekinin yerine geçer ve kameranın o an durduğu yerden başlar; oyuncunun hareketi onu bırakır (_kameraBirak).
//   • _applyCamera görünümü hemen tazeler (worldView, dizey): aynı karedeki her hesap güncel kamerayı görür.
//   • _updateLodVisibility iş ister, iş karede bir kez kare sonunda yapılır (_lodHesapla).
import { store } from '../store.js';
import { TH2 } from '../iso.js';
import { WORLD_SCALE, pointInPolygon } from './base.js';

const EN_UZUN_ADIM = 100;      // ms: sekme uyanınca ya da çok uzun karede hareket atlamasın
const TEKER_TAU = 70;          // ms: tekerlek hedefine yaklaşma süresi (kare hızından bağımsız)
const TEKER_HIZ = 0.006;       // ms başına en çok yakınlık değişimi (60 Hz karede ~%10)
const TEKER_ADIM = 0.00139;    // 100 birimlik bir tekerlek kademesi: ×1,15 (eski adım)
const cikis = (t) => 1 - (1 - t) ** 3;
const girisCikis = (t) => (t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) ** 3);

/** Listedeki nesnelerden yalnız kutunun içindekiler görünür; ince: ufak ayrıntılar (_ince) da çizilsin mi */
function gorunur(liste, acik, x0, y0, x1, y1, ince = true) {
  for (let i = 0; i < liste.length; i++) {
    const o = liste[i], v = acik && (ince || !o._ince) && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1;
    if ((o.renderFlags & 1) !== +v) o.setVisible(v);      // 1. bit visible'dır: 1000 nesnede erişim işlevi çağrılmaz
  }
}

const ALT = 520;       // ekranın altında kalan yapının payı: en yüksek kale 370 px + bayrak

/** Nesne türlerinin göründüğü yakınlık basamağı; q: kalite kademesinin sayıları (perf.js) */
const kademe = (z, q) => (z >= 0.08) + 2 * (z >= (q?.birimZoom ?? 0.11)) + 4 * (z >= 0.17) + 8 * (z >= (q?.detayZoom ?? 0));

export default {
  _taranan: { k: -1, x0: 0, y0: 0, x1: 0, y1: 0 },     // nesne görünürlüğünün en son hesaplandığı alan

  _kameraKur() {
    if (this._kam) return;
    this._kam = {
      surer: false, t: 0, sure: 0, yumusat: cikis, son: 0, kare: 16, yazan: false,
      x0: 0, y0: 0, z0: 1, x1: 0, y1: 0, z1: 1,
      hedef: 0, sx: 0, sy: 0,                 // tekerlek: hedef yakınlık (0 = yok) ve imlecin ekran yeri
      stop: () => this._kameraBirak(),        // this._camTween bunu gösterir (fpbridge.js durdurur)
    };
    this.events.on('preupdate', this._kameraAdim, this);
    this.events.on('postupdate', this._kareSonu, this);
  },

  /** Süren kamera hareketini (animasyon, tekerlek) olduğu yerde bırak */
  _kameraBirak() {
    const k = this._kam;
    if (!k) return;
    k.surer = false; k.hedef = 0;
    this.zoomingTween = false; this._camTween = null;
  },

  _kameraGit(wx, wy, zoom, duration, yumusat) {
    const k = this._kam;
    if (!k || !Number.isFinite(wx) || !Number.isFinite(wy)) return;
    k.yumusat = k.surer ? cikis : yumusat;    // hareket sürerken yön değişirse durup yeniden hızlanmaz
    k.z1 = Phaser.Math.Clamp(zoom, this.minZoom, this.maxZoom);
    k.x1 = this._sinirla(wx, this.tacticalW, this.cameras.main.width, k.z1);
    k.y1 = this._sinirla(wy, this.tacticalH, this.cameras.main.height, k.z1);
    this._kameraBasla(duration);
    this.vel.x = 0; this.vel.y = 0;
    this.power?.markActive(duration + 300);
  },

  /** Animasyonu kameranın şu anki yerinden başlat (hedef k.x1, k.y1, k.z1) */
  _kameraBasla(duration) {
    const k = this._kam;
    k.x0 = this.focusWx; k.y0 = this.focusWy; k.z0 = this.cameras.main.zoom;
    k.t = 0; k.sure = Math.max(1, duration); k.son = 0; k.hedef = 0;
    k.surer = this.zoomingTween = true;
    this._camTween = k;
  },

  /** Kare başı: animasyonun ya da tekerleğin bu karedeki tek yazımı */
  _kameraAdim() {
    const k = this._kam, simdi = performance.now();
    if (!k.surer && !k.hedef) return;
    // Gerçek süre; ama tek bir uzun kare hareketi atlatmaz, yalnız geciktirir (sürekli yavaşlıkta süre tutar)
    const gecen = k.son ? Math.min(EN_UZUN_ADIM, simdi - k.son) : 16, dt = Math.min(gecen, 2 * k.kare);
    k.kare += (gecen - k.kare) * 0.3; k.son = simdi;
    const cam = this.cameras.main;
    if (k.surer) {
      if (!this.zoomingTween) { this._kameraBirak(); return; }        // başkası bıraktı
      k.t = Math.min(1, k.t + dt / k.sure);
      const e = k.yumusat(k.t), z = k.z0 * (k.z1 / k.z0) ** e;
      // Hedef (uzaklaşırken çıkış noktası) ekranda düz çizgide kayar: önce uzaklaşıp sonra yaklaşmaz
      const f = k.z1 >= k.z0 ? 1 - (1 - e) * k.z0 / z : e * k.z1 / z;
      this._kameraYaz(k.x0 + (k.x1 - k.x0) * f, k.y0 + (k.y1 - k.y0) * f, z);
      if (k.t >= 1) this._kameraBirak();
      return;
    }
    const z0 = cam.zoom, kalan = Math.log(k.hedef / z0);
    const enCok = TEKER_HIZ * dt;                          // hızlı çevirmede bile kare atlamış gibi görünmez
    let z = z0 * Math.exp(Phaser.Math.Clamp(kalan * (1 - Math.exp(-dt / TEKER_TAU)), -enCok, enCok));
    if (Math.abs(kalan) < 0.003) { z = k.hedef; k.hedef = 0; }
    // İmlecin altındaki nokta yerinde kalır; araya giren kaydırma bozmaz, çünkü kayma kareden kareye hesaplanır
    const d = 1 / z0 - 1 / z;
    this._kameraYaz(this.focusWx + (k.sx - cam.width / 2) * d, this.focusWy + (k.sy - cam.height / 2) * d, z);
    if (!k.hedef) this._hayaletYenile();
  },

  _kameraYaz(wx, wy, z) {
    const k = this._kam;
    k.yazan = true;
    this._applyCamera(wx, wy, z);
    k.yazan = false;
    this._kameraOynadi();
  },

  /** Tuşlarla ve bırakılan sürüklemenin hızıyla kaydırma; scene.js update her karede çağırır */
  _kaydir(delta) {
    if (this.zoomingTween) return;
    const t = this.camKeys, v = this.vel, z = this.cameras.main.zoom, oyunda = store.mode === 'playing';
    const kx = oyunda ? (t.d || t.right ? 1 : 0) - (t.a || t.left ? 1 : 0) : 0, ky = oyunda ? (t.s || t.down ? 1 : 0) - (t.w || t.up ? 1 : 0) : 0;
    let dx = 0, dy = 0;
    if (kx || ky) {
      const yol = 680 / z * Math.min(0.05, delta / 1000) * (kx && ky ? Math.SQRT1_2 : 1);
      dx = kx * yol; dy = ky * yol; v.x = v.y = 0;
    } else if (!this.dragging && (v.x || v.y)) {
      const damp = 0.86 ** (delta / 16.7), pay = (1 - damp) / 0.14;    // hız: 1/60 sn'deki yol; toplam yol kare hızından bağımsız
      dx = v.x * pay; dy = v.y * pay;
      v.x *= damp; v.y *= damp;
      if (Math.abs(v.x) * z < 0.3 && Math.abs(v.y) * z < 0.3) { v.x = v.y = 0; this.power?.setState({ hasInertia: false }); }
    } else return;
    this._applyCamera(this.focusWx + dx, this.focusWy + dy, z);
    this._kameraOynadi();
  },

  /** Tekerlek ya da dokunmatik yüzey: dy tarayıcının kaydırma payı (bir tekerlek kademesi ≈ 100), x, y imlecin tuvaldeki yeri */
  _tekerle(dy, x, y) {
    const k = this._kam;
    if (!k || !dy) return;
    if (k.surer) this._kameraBirak();
    const z = this.cameras.main.zoom, adim = -Phaser.Math.Clamp(dy, -400, 400) * TEKER_ADIM;
    if (!k.hedef) k.son = 0;
    // Yön değiştiyse bekleyen yol atılır: tekerlek ters çevrilince hemen döner. Bekleyen yol en çok 3 kat: tekerlek durunca zoom da durur.
    const bekleyen = k.hedef ? Math.log(k.hedef / z) : 0;
    const yol = Phaser.Math.Clamp((bekleyen * adim > 0 ? bekleyen : 0) + adim, -1.1, 1.1);
    k.hedef = Phaser.Math.Clamp(z * Math.exp(yol), this.minZoom, this.maxZoom);
    k.sx = x; k.sy = y;
  },

  panToLogical(lx, ly) {
    this._kameraGit(lx * WORLD_SCALE, ly * WORLD_SCALE, Math.max(this.cameras.main.zoom, this.tacticalZoom * 0.85), 700, cikis);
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
    this._kameraGit(wx, wy, targetZoom, duration, cikis);
  },

  zoomToZone(zoneId, targetZoom = null, duration = 1050) {
    const z = store.continent?.zones?.[zoneId];
    if (z) this._kameraGit(z.cx * WORLD_SCALE, z.cy * WORLD_SCALE, targetZoom ?? this.tacticalZoom, duration, girisCikis);
  },

  toggleWorldZoom() {
    if (!store.continent) return;
    const me = store.players?.[store.myPlayerId];
    const z = this.zoomingTween ? this._kam.z1 : this.cameras.main.zoom;   // süzülürken basılırsa geri döner
    if (z < 0.16 && me) this.zoomToZone(me.homeZoneId, this.tacticalZoom, 650);
    else this._kameraGit(this.tacticalW / 2, this.tacticalH / 2, this.fitZoom, 650, girisCikis);
  },

  /** Görünürlük ve ayrıntı kademesi yenilensin. Karede kaç kez istenirse istensin iş bir kez, son kamerayla yapılır. */
  _updateLodVisibility() {
    this._lodKirli = true;
    if (this._fpAsleep || !this._kam) this._lodHesapla();   // Phaser kare işlemiyor: beklenecek kare yok
  },

  /** Yalnız kamera değişti: nesneler taranmış alanın içinde kaldıkça yeniden taranmaz */
  _kameraOynadi() { this._kameraKirli = this._izgaraKirli = true; },

  _kareSonu() {
    if (this._lodKirli || this._kameraKirli) this._lodHesapla();
    // Izgarayı baştan kurmak pahalı (binlerce hücre): hareket sürerken en çok 120 ms'de bir, durunca son kez
    if (this._izgaraKirli && performance.now() - (this._izgaraT || 0) > 120) {
      this._izgaraKirli = false;
      if (this.gridVisible) { this._redrawGrid(); this._izgaraT = performance.now(); }
    }
  },

  _lodHesapla() {
    const tam = this._lodKirli;
    this._lodKirli = this._kameraKirli = false;
    const z = this.cameras.main.zoom, v = this.cameras.main.worldView, playing = store.mode === 'playing';

    // Kıta karoları: görünen bölge + zoom seviyesine göre (overview / mid / hi) akış
    if (this.tileStreamer && this.activeMapSeason) {
      this.tileStreamer.update(this.activeMapSeason, this.blendMapSeason, Phaser.Math.Clamp(this._blendLayerA || 0, 0, 1),
        this._nightKey || null, this._nightA || 0);
    }

    if (this.strategicBorderGfx) this.strategicBorderGfx.setVisible(playing && z < 0.19);
    if (this.overlayGfx) this.overlayGfx.setVisible(store.mode === 'landing');
    this.redrawBorders(false);
    this._syncSlotLabels();

    if (tam || !this._taramaYeter(v, z)) this._nesneTara(v, z, playing);

    // Kamera başka bir kendi bölgemizde durunca inşa kartı limit rozetleri (0/2, 1/2) güncellensin
    if (playing && store.myPlayerId && !this.zoomingTween) {
      const fz = this.hitTestZone(this.focusWx, this.focusWy);
      if (fz >= 0 && store.zoneOwners?.[fz] === store.myPlayerId && fz !== this._lastFocusedZoneId) {
        this._lastFocusedZoneId = fz;
        store.selectedZoneId = fz;
        store.refreshCardStates?.();
      }
    }
  },

  /** Son taranan alan bu görünümü (nesne payı 360 ile) örtüyor ve gereğinden çok büyük değil mi */
  _taramaYeter(v, z) {
    const a = this._taranan;
    return a.k === kademe(z, this.power?.q) && v.x - 360 >= a.x0 && v.right + 360 <= a.x1 && v.y - 360 >= a.y0 && v.bottom + ALT <= a.y1 &&
      a.x1 - a.x0 < v.width * 1.5 + 720;
  },

  _nesneTara(v, z, playing) {
    const px = 360 + v.width * 0.08, py = 360 + v.height * 0.08, a = this._taranan;
    const x0 = a.x0 = v.x - px, x1 = a.x1 = v.right + px, y0 = a.y0 = v.y - py, y1 = a.y1 = v.bottom + py + ALT - 360;
    a.k = kademe(z, this.power?.q);
    const showUnits = z >= (this.power?.q?.birimZoom ?? 0.11), ince = z >= (this.power?.q?.detayZoom ?? 0), showDens = z >= 0.08 && playing;
    for (const d of this.wolfDenSprites.values()) {
      const inView = showDens && d.wx >= x0 && d.wx <= x1 && d.wy >= y0 && d.wy <= y1;
      if (d.img && d.img.visible !== inView) { d.img.setVisible(inView); d.yer?.setVisible(inView); }
      const tv = inView && !d.dead && showUnits;
      for (let i = 0; d.totems && i < d.totems.length; i++) if (d.totems[i].visible !== tv) d.totems[i].setVisible(tv);
    }
    for (const t of this.trapSprites.values()) {
      const tv = showUnits && t.wx >= x0 && t.wx <= x1 && t.wy >= y0 && t.wy <= y1;
      if (t.img.visible !== tv) t.img.setVisible(tv);
    }
    gorunur(this.structObjs, true, x0, y0, x1, y1, ince);
    gorunur(this.structBadges, z >= 0.17, x0, y0, x1, y1);
    gorunur(this.structWorkers, showUnits, x0, y0, x1, y1);
    for (const u of this.unitSprites.values()) {
      const inView = showUnits && u.curX >= x0 && u.curX <= x1 && u.curY >= y0 && u.curY <= y1;
      if (u.shadow.visible !== (inView && ince)) u.shadow.setVisible(inView && ince);
      if (u.spr.visible === inView) continue;
      // Gizliyken yeri yazılmıyordu: belirdiği karede doğru yerde dursun
      if (inView) {
        u.spr.setPosition(u.curX, u.curY).setDepth(1000 + (u.curY / TH2) * 10 + 3);
        u.shadow.setPosition(u.curX, u.curY + 4);
        u.selRing.setPosition(u.curX, u.curY + 2);
        u.prevRing.setPosition(u.curX, u.curY + 2);
      } else u.prevRing.setVisible(false);
      u.spr.setVisible(inView);
      u.selRing.setVisible(inView && u.ownerId === store.myPlayerId && store.selectedUnitIds.has(u.id));
    }
  },

  hitTestZone(wx, wy) {
    const zones = store.continent?.zones;
    if (!zones) return -1;
    const lx = wx / WORLD_SCALE, ly = wy / WORLD_SCALE;
    let b0 = -1, d0 = Infinity, b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const dx = lx - z.cx, dy = ly - z.cy, d2cur = dx * dx + dy * dy;
      if (d2cur < d0) { b2 = b1; d2 = d1; b1 = b0; d1 = d0; b0 = i; d0 = d2cur; }
      else if (d2cur < d1) { b2 = b1; d2 = d1; b1 = i; d1 = d2cur; }
      else if (d2cur < d2) { b2 = i; d2 = d2cur; }
    }
    if (b0 >= 0 && pointInPolygon(lx, ly, zones[b0].poly)) return b0;
    if (b1 >= 0 && pointInPolygon(lx, ly, zones[b1].poly)) return b1;
    if (b2 >= 0 && pointInPolygon(lx, ly, zones[b2].poly)) return b2;
    return -1;
  },

  _recalcZoomBounds() {
    const vw = Math.max(280, this.scale.width), vh = Math.max(400, this.scale.height);
    this.fitZoom = Math.min(vw / (this.tacticalW * 0.88), vh / (this.tacticalH * 0.96));
    this.minZoom = this.fitZoom * 0.86;
    this.tacticalZoom = Phaser.Math.Clamp(Math.min(vw, vh) / 760, 0.48, 0.82);
    this.maxZoom = Math.max(1.22, this.tacticalZoom * 1.9);
  },

  /**
   * Odağın bir eksende gidebileceği yer. Kıta tam sığarken orta; yakınlaştıkça sınır kesintisiz açılır (eskiden tam sığmanın
   * %5 üstünde birden ortaya sıçrıyordu). Yakında görünümün üçte biri kıtanın dışına taşabilir.
   */
  _sinirla(w, boy, ekran, z) {
    const oran = z / this.fitZoom - 1, gor = ekran / z, u = Math.min(1, Math.max(0, oran));
    const tasma = 0.34 * gor * u * u * (3 - 2 * u);
    const pay = Math.min(1, Math.max(0, oran / 0.15)) * Math.max(0, Math.min(boy / 2 - 180, (boy - gor) / 2 + tasma));
    return Phaser.Math.Clamp(w, boy / 2 - pay, boy / 2 + pay);
  },

  /** Kamerayı yaz ve görünümü hemen tazele. Animasyon sürerken dışarıdan yazılırsa animasyon yeni yerden hedefine sürer. */
  _applyCamera(wx, wy, zoom) {
    const cam = this.cameras.main, k = this._kam, z = Phaser.Math.Clamp(zoom, this.minZoom, this.maxZoom);
    if (k?.hedef && !k.yazan && Math.abs(z / cam.zoom - 1) > 1e-6) k.hedef = 0;
    wx = this._sinirla(wx, this.tacticalW, cam.width, z);
    wy = this._sinirla(wy, this.tacticalH, cam.height, z);
    cam.setZoom(z).centerOn(wx, wy);
    cam.preRender();          // worldView ve dizey çizimi beklemeden güncellensin
    this.focusWx = wx; this.focusWy = wy;
    if (k?.surer && !k.yazan) {
      if (this.zoomingTween) this._kameraBasla(Math.max(200, k.sure * (1 - k.t)));
      else this._kameraBirak();
    }
  },

  _bindResize() {
    this._kameraKur();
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
