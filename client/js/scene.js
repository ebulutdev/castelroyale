// Kule İttifakı — Dikey (9:16) Gerçek 8K 3D Blender Cycles OptiX Northgard Kıta Sahnesi
//   • Uzaktan (Landing / Kıta Bakışı) ve Yakından (Kale & Sur İnşası) AYNI 8K 3D Cycles OptiX ada!
//   • 4 mevsim geçişi: İlkbahar/Yaz (zümrüt çayır + turkuaz buzul gölleri), Sonbahar (altın-kızıl ada),
//     Kış (çatlaklı donmuş göller + kar örtülü dağ ve çam ormanları)
//   • Orijinal 1v1 İzometrik Izgara İnşa: sürükle-çiz (sıra/kare), modüler duvar kolları, 2×2 kamplar,
//     dokun-yükselt ve 280ms uzun-bas-kaldır (%100 iade).

import { store } from './store.js';
import { PowerManager } from './perf.js';
import { UnitArt } from './unitfx.js';
import { iso, setProj, TW2, TH2 } from './iso.js';
import { setSoundscape } from './sfx.js';
import { ContinentTileStreamer } from './mapTiles.js';
import { DayNight } from './daynight.js';
import { Deniz } from './deniz.js';
import { tickUnitFeel } from './battlefeel.js';
import { QuadGfx } from './worldfx.js';
import { hizlandir, pisir } from './scene/gpu.js';
import { hizliGoruntu, dokulariGeriYukle, kare, ilerle } from './acilis.js';
import {
  WORLD_SCALE, ISO_ELLIPSE, UNIT_PPU, createTeamColorPipeline, queueSpriteMips, HERO_KINDS, dirToFace, isCamp, CAMP_KIND,
} from './scene/base.js';
import world from './scene/world.js';
import borders from './scene/borders.js';
import structures from './scene/structures.js';
import build from './scene/build.js';
import units from './scene/units.js';
import combat from './scene/combat.js';
import { emirMixin } from './scene/emir.js';
import fpbridge from './scene/fpbridge.js';
import camera from './scene/camera.js';
import select from './scene/select.js';
import cevre from './scene/yerlesim.js';
import { KarOrtu } from './scene/kar.js';
import { Canli, imar } from './scene/canli.js';

export { WORLD_SCALE };

// Birlik ve yapı görüntüleri ilk ekrandan sonra iner: o ana kadar onları çizen işlevler susturulur (_sanatHazir geri verir)
const EKRAN_PAYI = 320;       // dünya px: en iri birim, çubuğu ve en geniş hale bu payın içinde kalır
const HALE_PX = 6;            // ekranda bundan küçük meşale halesi çizilmez
const SANAT_ISTER = ['_syncUnits', '_syncStructures', '_syncWolfDens', '_syncTraps', 'handleCombatEvents'];
const bos = () => {};
const TORCH_FRAMES = Array.from({ length: 20 }, (_, i) => `t_${i}`);   // elde tutulan meşale atlası

const ALEV = Array.from({ length: 6 }, (_, i) => `alev_${i}`);                  // yapı ateşi (daynight.js dn_torch)

export class BlitzScene extends Phaser.Scene {
  constructor() {
    super('blitz');
    this.tacticalW = 3100 * WORLD_SCALE;
    this.tacticalH = 2000 * WORLD_SCALE;

    // Sonsuz Canlı 4D Okyanus, Şeffaf 8K 3D Kıta & Yaşayan Atmosfer Katmanları
    this.deniz = null;
    this.sunWashImg = null;
    this.overviewImg = null;
    this.dayNight = null;
    this.tileStreamer = null;   // kıta karo akışı (mapTiles.js): yalnız görünen karolar GPU'da
    this.blendMapSeason = null;
    this._lastFromSeason = null;
    this.activeMapSeason = 'spring';
    this.blendMapSeason = null;
    this._seasonBlendTarget = 0;
    this._seasonBlendVisual = 0;
    this._winterFactorVisual = 0;
    this._guzVisual = 0;        // sonbahar payı: yapıların dibindeki ot sararır

    this.atmoGfx = null;
    this.seabirds = [];
    this._coastEdgePaths = [];

    this.zoneEdgesGfx = null;
    this.tacticalBorderGfx = null;
    this.strategicBorderGfx = null;
    this.overlayGfx = null;
    this.pulseGfx = null;
    this.gridGfx = null;
    this.tetherG = null;

    this.slotLabels = [];       // Hanedan Sancak Plakaları [{ container, bg, shield, txt, ... }]

    // Modüler 1v1 yapı katmanı
    this.structObjs = [];
    this.structBadges = [];
    this.structWorkers = [];
    this.torchGlows = [];
    this.ghostObjs = [];
    this.ghostCostText = null;
    this.allOcc = new Map();
    this.ownOcc = new Map();
    this.ownHits = [];
    this.allHits = [];
    this._lastStructSig = '';
    this.gridVisible = false;

    this.unitSprites = new Map();
    this.wolfDenSprites = new Map();
    this.trapSprites = new Map();
    this.raidAlerts = [];
    this.unitUiGfx = null;
    this._bekleyen = [];          // paketin sıradaki karelere kalan işleri (syncPaket)
    this._yapiEsle = () => { this._syncSoftSeasonLayers(0.05, true); this._syncStructures(); this._syncWolfDens(); this._syncTraps(); this._updateLodVisibility(); };
    this.selBoxHudEl = null;
    this.selBox = null;
    this.demolishGfx = null;
    this.demolishPreviewIds = new Set();
    this.lastUnitTap = { id: null, t: 0 };
    this.panBtn = 0; // 0=none, 1=left, 2=right/mid
    this.camKeys = { w: false, a: false, s: false, d: false, up: false, down: false, left: false, right: false };

    this.formAim = null;
    this._lastSfxTs = {};
    this.lastGroundTap = { wx: 0, wy: 0, t: 0 };

    // 1v1 Düzenleme & Jest durumu
    this.edit = null;
    this.pressId = 0;
    this.holdState = null;
    this.hoverZoneId = -1;
    this.hoverCell = null;
    this.pulsePhase = 0;

    this.fitZoom = 0.03;
    this.minZoom = 0.026;
    this.maxZoom = 1.18;
    this.tacticalZoom = 0.52;
    this.focusWx = this.tacticalW / 2;
    this.focusWy = this.tacticalH / 2;
    this.dragging = false;
    this.dragMoved = false;
    this.dragStart = { x: 0, y: 0 };
    this.dragPrev = { x: 0, y: 0 };
    this.vel = { x: 0, y: 0 };
    this.pinchDist = 0;
    this.pinchMid = null;
    this.pinchLockUntil = 0;
    this.zoomingTween = false;
    this._resizeTimer = null;
    this.power = null;

    this._fpAsleep = false;     // Komutan gözü: Phaser çizimi ve girdisi kapalı (fpSleep/fpWake)
  }

  /** İlk ekranın görüntüleri: yalnız o anki mevsimin kıtası ve deniz. Gerisi _sanatYukle'de */
  preload() {
    this._ovMapId = store.mapId;
    hizliGoruntu(Phaser);
    const c3d = store.continent3d, ms = this._resolveMapSeason(store.season);
    if (c3d?.seasons?.[ms]) this._queueSmallOverviews({ seasons: { [ms]: c3d.seasons[ms] } }, store.mapId);
    this._initTeamShader();
    this.load.on('progress', (p) => ilerle('harita', p));
  }

  /** Birlikler, yapılar, efekt atlasları; perde açılınca main.js çağırır. Kendi yükleyicisiyle: harita değişirse yeni kıta bunları beklemez */
  _sanatYukle() {
    const M = store.manifest;
    if (!M) return;
    const L = new Phaser.Loader.LoaderPlugin(this);
    const { torch_held, knight_hand } = M.fx || {};
    // Blender: elde tutulan meşale (20 kare, kendi alev ışığıyla) + atlının kare kare el izi
    if (torch_held?.atlas && torch_held?.json) L.atlas('torch_held', torch_held.atlas, torch_held.json);
    if (knight_hand) L.json('knight_hand', knight_hand);

    const wantSprites = [
      'tower_blue_1', 'tower_blue_2', 'tower_blue_3', 'tower_blue_4', 'tower_blue_5',
      'tower_red_1', 'tower_red_2', 'tower_red_3', 'tower_red_4', 'tower_red_5',
      ...Object.values(CAMP_KIND).flatMap((t) => ['blue', 'red'].flatMap((r) => [1, 2, 3, 4, 5].map((n) => `kamp_${t}_${r}_${n}`))), ...[1, 2, 3, 4, 5].map((n) => `kamp_yer_${n}`),
      'b_wood_post', 'b_wood_px', 'b_wood_nx', 'b_wood_py', 'b_wood_ny',
      'b_stone_post', 'b_stone_px', 'b_stone_nx', 'b_stone_py', 'b_stone_ny',
      'b_archer_blue', 'b_archer_red', 'b_fire_blue', 'b_fire_red',
      'b_double_blue', 'b_double_red', 'b_catapult_blue', 'b_catapult_red', 'b_stone_ara', 'b_stone_burc',
      ...['tower_blue_1', 'tower_blue_2', 'tower_blue_3', 'tower_blue_4', 'tower_blue_5', 'b_archer_blue', 'b_fire_blue', 'b_double_blue', 'b_catapult_blue', 'kurt_in', 'kurt_in_yikik'].map((k) => k + '_yer'),
      'kurt_in', 'kurt_in_yikik', 'kurt_kapan', 'kurt_kapan_kapali',
      'sus', 'pine_grove_10', 'weapon_rack_7', 'crate_0', 'barrel_3',
    ];
    for (const k of wantSprites) {
      if (this.hasTeamShader && /_red(_|$)/.test(k)) continue;
      if (M.sprites?.[k]?.file) L.image(k, M.sprites[k].file);
    }
    if (M.cevre?.file) L.image('cevre', M.cevre.file);
    if (M.ui?.banner_blue?.file) L.image('ui_banner_blue', M.ui.banner_blue.file);
    if (M.ui?.banner_red?.file) L.image('ui_banner_red', M.ui.banner_red.file);
    if (M.units) UnitArt.preload({ hasTeamShader: this.hasTeamShader, load: L });
    L.on('progress', (p) => store.onArtProgress?.(p));
    L.once('complete', () => this._sanatHazir());
    L.start();
  }

  /** Görüntüler ekran kartında: canlandırmalar kurulur, susturulan işlevler geri gelir, sonra öteki mevsimlerin kıtası iner */
  async _sanatHazir() {
    const M = store.manifest;
    if (M.units) UnitArt.create(this);
    await kare();
    // Mip zinciri yalnız kurulduğu anda var olan dokulara bakar (base.js): atlaslar sonradan geldiği için bir kez daha
    if (this.hasTeamShader) { queueSpriteMips(this.game); this.karOrtu ??= new KarOrtu(this); }
    for (const k of SANAT_ISTER) delete this[k];
    this._lastStructSig = '';
    if (store.continent) this._populateLivingLandmarks(store.continent);
    this.syncState();
    this.sanatHazir = true;
    store.onArtReady?.();
    await kare();
    const id = store.mapId;
    if (this._ovMapId === id && this._queueSmallOverviews(store.continent3d, id) > 0) {
      // Bunlar inerken harita değiştiyse eski kıtanın geç gelen görüntüleri bellekte kalmasın
      this.load.once('complete', () => { if (this._ovMapId !== id) for (const k of this.textures.getTextureKeys()) if (k.startsWith(`${id}_`)) this.textures.remove(k); });
      this.load.start();
    }
  }

  /** Takım rengi hattı. İndirmeden önce kurulur: çalışıyorsa düşman renkli (_red) kopyalar hiç indirilmez (21 dosya, 14 MB) */
  _initTeamShader() {
    this.hasTeamShader = false;
    // Birleşik çizim hattı 'TeamColor' adını da kurar; kurulamazsa eski takım hattı
    if (hizlandir(this)) this.hasTeamShader = true;
    else if (this.game?.renderer?.pipelines?.add) {
      try {
        if (!this.game.renderer.pipelines.has('TeamColor')) {
          const pipe = createTeamColorPipeline(this.game);
          if (pipe) this.game.renderer.pipelines.add('TeamColor', pipe);
        }
        this.hasTeamShader = this.game.renderer.pipelines.has('TeamColor');
      } catch (err) {
        console.warn('TeamColor shader devre dışı (fallback):', err);
      }
    }
  }

  /** Kurulum üç kareye bölünür: hepsi bir arada tek uzun görev oluyordu. Bitene kadar update çalışmaz, store.scene boştur */
  async create() {
    this.cameras.main.setBackgroundColor('#0b1826');
    if (store.manifest?.proj) setProj(store.manifest.proj);
    this.power = new PowerManager(this.game);
    store.power = this.power;
    this._buildTorchGlowTexture();
    this._buildAtmosphereTextures();
    for (const k of SANAT_ISTER) this[k] = bos;     // görüntüleri _sanatYukle getirene kadar
    await kare();

    // 1) Açık deniz: karoların bittiği yer (deniz.js + su.js)
    this.deniz = new Deniz(this);

    // 2) Şeffaf Okyanuslu 8K 3D Blender Cycles kıta ana görseli + Çift Katmanlı Yumuşak Mevsim Çapraz Geçişi
    const initOv = this._resolveOverviewKey('spring');
    if (initOv) {
      this.overviewImg = this.add.image(0, 0, initOv).setOrigin(0, 0).setDisplaySize(this.tacticalW, this.tacticalH).setDepth(2);
    }
    this.tileStreamer = new ContinentTileStreamer(this);
    this.dayNight = new DayNight(this);
    this.canli = new Canli(this);
    this.events.once('shutdown', () => {
      this.tileStreamer?.destroy(); this.tileStreamer = null;
      this.dayNight?.destroy(); this.dayNight = null;
    });

    await kare();
    ilerle('kurulum', 0.5);

    // Sınır çizgilerinin ağı ekran kartında durur; kalınlığı gölgelendirici bulur (scene/gpu.js pisir)
    this.zoneEdgesGfx = pisir(this.add.graphics().setDepth(10));
    this.tacticalBorderGfx = pisir(this.add.graphics().setDepth(14));
    this.gridGfx = this.add.graphics().setDepth(50).setVisible(false);

    // 3) YAŞAYAN HAVA: Kayan bulut gölgeleri + sıcak güneş ışığı + mevsim partikülleri + 3 martı
    this._initLivingAtmosphere();

    // Her karede yeniden çizilen katmanlar QuadGfx'tir: üçgenler hazır diziye yazılır, bellek ayrılmaz (worldfx.js)
    this.unitUiGfx = new QuadGfx(this, 8550);
    this.demolishGfx = this.add.graphics().setDepth(4995);
    this.tetherG = this.add.graphics().setDepth(8600).setVisible(false);
    this.selBoxHudEl = document.getElementById('selBoxHud');

    this.ghostCostText = this.add.text(0, 0, '', {
      fontFamily: 'Manrope, -apple-system, sans-serif', fontSize: '20px', fontStyle: '800',
      color: '#ffecb2', backgroundColor: 'rgba(9, 20, 32, 0.88)', padding: { x: 10, y: 5 },
    }).setOrigin(0.5, 1).setDepth(8650).setVisible(false);

    this.overlayGfx = this.add.graphics().setDepth(9100);
    this.strategicBorderGfx = pisir(this.add.graphics().setDepth(9200));
    this.pulseGfx = new QuadGfx(this, 9300);

    // 4) HANEDAN KRALLIK SANCAK PLAKALARI (yalnızca dolu krallıklar için — BOŞ KIYI metni YOK!)
    for (let i = 0; i < 8; i++) {
      const cont = this.add.container(0, 0).setDepth(9400).setVisible(false);
      const bg = this.add.graphics();
      const txt = this.add.text(10, 0, '', {
        fontFamily: 'Alegreya SC, Alegreya, Georgia, serif', fontSize: '23px', fontStyle: '700',
        color: '#f8efd8', padding: { x: 2, y: 4 },
      }).setOrigin(0, 0.5);
      cont.add([bg, txt]);
      this.slotLabels.push({ cont, bg, txt, lastKey: '' });
    }

    // 4.5) STRATEJİK KITA İTTİFAK PAKTI ARMALARI (uzak haritada ittifak bloklarının ortasında yüzen şık pakt mührü!)
    this.allianceLabels = [];
    for (let i = 0; i < 4; i++) {
      const cont = this.add.container(0, 0).setDepth(9425).setVisible(false);
      const bg = this.add.graphics();
      const txt = this.add.text(0, 0, '', {
        fontFamily: 'Alegreya SC, Alegreya, Georgia, serif', fontSize: '21px', fontStyle: '800',
        color: '#fff8e1', padding: { x: 2, y: 3 },
      }).setOrigin(0, 0.5);
      cont.add([bg, txt]);
      this.allianceLabels.push({ cont, bg, txt, lastKey: '' });
    }

    // 5) Uzak Kıta Haritası Stratejik Ordu Önizleme Sancakları (harita büyütülünce / uzaklaşınca askerler ASLA kaybolmaz!)
    this.armyMarkers = [];
    this._armyMarkerHits = [];      // sancaklar gerektikçe kurulur (scene/units.js)
    this._lastFocusedZoneId = null;

    this._bindInputs();
    this._bindResize();


    if (store.continent) this.loadContinent(store.continent);
    this.syncState();
    this.renderer.on?.('restorewebgl', dokulariGeriYukle);
    this._kuruldu = true;
    store.scene = this;
    store.onSceneReady?.();
  }

  /** Giriş görseli haritayı tam örterken harita çizilmez (güncelleme ve yükleme sürer); boş kareler kalite ölçümüne girmez */
  ortulu(on) {
    const p = this.power;
    p.askida = on;
    if (on !== this.sys.settings.visible) return;
    this.scene.setVisible(!on);
    if (!on) p._restart(1200);
  }

  toGridF(wx, wy) {
    const a = wx / TW2;
    const b = wy / TH2;
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }

  toGrid(wx, wy) {
    const f = this.toGridF(wx, wy);
    return { x: Math.round(f.x), y: Math.round(f.y) };
  }

  campAnchor(wx, wy) {
    const f = this.toGridF(wx, wy);
    return { x: Math.floor(f.x), y: Math.floor(f.y) };
  }

  zoneAtGrid(gx, gy) {
    const p = iso(gx, gy);
    return this.hitTestZone(p.x, p.y);
  }

  loadContinent(continent, { preserveCamera = false } = {}) {
    if (!continent) return;
    this.tacticalW = continent.worldW * WORLD_SCALE;
    this.tacticalH = continent.worldH * WORLD_SCALE;

    if (this.overviewImg) this.overviewImg.setDisplaySize(this.tacticalW, this.tacticalH);
    this._populateLivingLandmarks(continent);

    if (!preserveCamera) {
      this._clearDynamicSprites();
      this._lastStructSig = '';
      this._recalcZoomBounds();
      this.focusWx = this.tacticalW / 2;
      this.focusWy = this.tacticalH / 2;
      this._applyCamera(this.focusWx, this.focusWy, this.fitZoom);
      this._updateLodVisibility();
    }

    this.redrawBorders(true);
  }

  syncState() {
    if (!store.continent) return;
    if (this._fpAsleep) { this._fpSyncLight(); return; }
    this._syncSoftSeasonLayers(0.05, true);
    this._syncStructures();
    this._syncWolfDens();
    this._syncTraps();
    this._syncUnits();
    this._updateLodVisibility();
  }

  /**
   * Maç sürerken gelen paket: birimler hemen yerini alır; yapılar ve arayüz (isler) sıradaki karelere birer birer düşer.
   * Kare işlemiyorsa (komutan gözü, gizli sekme) ya da harita yeni açıldıysa hepsi hemen yapılır.
   */
  syncPaket(isler) {
    const B = this._bekleyen;
    if (!store.continent || this._fpAsleep || document.hidden || !this._lastStructSig || performance.now() - this.time.now > 1500) {
      B.length = 0;
      for (let i = 0; i < isler.length; i++) isler[i]();
      this.syncState();
      return;
    }
    this._syncUnits();
    if (this._yeniBirim) { this._yeniBirim = false; this._updateLodVisibility(); }
    if (!B.includes(this._yapiEsle)) B.push(this._yapiEsle);
    for (let i = 0; i < isler.length; i++) if (!B.includes(isler[i])) B.push(isler[i]);
  }

  /** Bekleyen paket işinden bir karelik pay; kareler seyrekse ikişer */
  _paketAdim(delta) {
    const B = this._bekleyen;
    if (store.mode !== 'playing') { B.length = 0; return; }
    for (let k = delta > 45 ? 2 : 1; k > 0 && B.length; k--) B.shift()();
  }

  /** Birimin yönü, klibi ve adım hızı. Uzak bakışta birkaç karede bir çağrılır: dtSec aradan geçen süredir */
  _birimAyrinti(u, dx, dy, dist, dtSec, time, frozen) {
    u.islenen = u.state;
    // 8 yön seçimi (hareket varsa hareket yönü, yoksa sunucu bakış yönü)
    // Saldırırken (itişmede kayarken bile) yüz hedefe döner; hareket yönü yalnız gerçek yürüyüşte kullanılır
    const useMoveDir = u.state !== 'attack' && dist > 2;
    const dirX = useMoveDir ? dx : u.fx;
    const dirY = useMoveDir ? dy : u.fy;
    if (dirX !== u.dirX || dirY !== u.dirY || !u.face) {
      const f = dirToFace(dirX, dirY);
      u.dirX = dirX; u.dirY = dirY; u.face = f.face; u.flip = f.flip;
    }
    const { face, flip } = u;
    UnitArt.flip(u.spr, flip);

    let wantAnim = u.state;
    // Yürüme/koşma seçimi gerçek hızdan: iki animasyon hızının geometrik ortası eşik, gecikmeli (histerezis)
    // ki yavaşlayıp hızlanırken iki adım arasında gidip gelmesin. Neredeyse duran 'yürüyen' birim yerinde sayar → bekleme.
    const isLoco = wantAnim === 'walk' || wantAnim === 'run' || (wantAnim === 'idle' && dist > 3);
    if (isLoco) {
      const vw = UnitArt.speed(u.uKey, 'walk'), vr = UnitArt.speed(u.uKey, 'run');
      const runAt = Math.sqrt(vw * vr) * (u.gait === 'run' ? 0.88 : 1.12);
      if (u.vMs < 0.12 && dist <= 3) {
        wantAnim = 'idle';
        u.gait = '';
      } else {
        u.gait = u.vMs > runAt ? 'run' : 'walk';
        wantAnim = u.gait;
      }
    } else {
      u.gait = '';
    }
    if (wantAnim === 'idle') {
      u.idleAltT -= dtSec;
      if (u.idleAltT <= 0) {
        u.idleAltT = 4.5 + Math.random() * 6.5;
        const isWolfK = u.kind === 'wolf' || u.kind === 'wolf_alpha';
        // Kurtlar çoğunlukla yeri koklar (idle3), ara sıra uluyarak çevreyi tarar (idle2)
        const alt = u.kind === 'knight' ? 'graze' : (isWolfK && Math.random() < 0.65 ? 'idle3' : 'idle2');
        const altKey = UnitArt.key(u.uKey, alt, face);
        if (altKey && altKey.includes(`_${alt}_`)) {
          u.animKey = altKey;
          u.animName = alt;
          u.altKey = altKey;                 // bitince scene/units.js → altDone olağan klibe döndürür
          u.spr.play({ key: altKey, repeat: 0 });
        }
      }
    }
    if (wantAnim !== 'idle' || !u.animKey || (!u.animKey.includes('_idle2_') && !u.animKey.includes('_idle3_') && !u.animKey.includes('_graze_'))) {
      const key = UnitArt.key(u.uKey, wantAnim, face);
      if (key && key !== u.animKey) {
        // Yön değişimi ya da yürü↔koş geçişinde döngü evresini koru: animasyon 0. kareden başlamaz (takılma yok)
        const prevAnim = u.animName || '';
        const keepPhase = u.spr.anims.isPlaying && prevAnim === wantAnim
          || ((prevAnim === 'walk' || prevAnim === 'run') && (wantAnim === 'walk' || wantAnim === 'run'));
        const prog = keepPhase ? u.spr.anims.getProgress() : 0;
        u.animKey = key;
        u.animName = wantAnim;
        u.spr.play(key);
        if (keepPhase && prog > 0 && prog < 1) u.spr.anims.setProgress(prog);
      }
    }
    // Adım hızı yer hızına eşlenir (ayak kayması yok); diğer animasyonlar normal hızda
    if (wantAnim === 'walk' || wantAnim === 'run') {
      const va = UnitArt.speed(u.uKey, wantAnim);
      const ts = Phaser.Math.Clamp(u.vMs / Math.max(0.05, va), 0.55, 1.9);
      u.spr.anims.timeScale += (ts - u.spr.anims.timeScale) * Math.min(1, dtSec * 6);
    } else if (u.spr.anims.timeScale !== 1) {
      u.spr.anims.timeScale = 1;
    }
    if (frozen) u.spr.anims.timeScale = 0.02;
  }

  update(time, delta) {
    if (!this._kuruldu) return;
    const dtSec = Math.min(0.05, delta / 1000);
    if (this._bekleyen.length) this._paketAdim(delta);
    this.tileStreamer?.drain();
    if (store.mode === 'playing' || store.mode === 'landing') {
      setSoundscape({
        season: store.season || 'spring',
        progress: Number(store.seasonProgress) || 0,
        night: this.dayNight?.night || 0,
        zoom: this.cameras.main.zoom,
        inMatch: store.mode === 'playing',
        finale: store.mode === 'playing' && !!store.finale,
        coast: this._coastNearness(time),
      });
    }
    this._kaydir(delta);      // tuşlar ve bırakılan sürükleme (scene/camera.js); deniz ve hava kameranın bu karedeki son yerini okur
    this._syncOceanAndAtmosphere(time, dtSec);
    this._cevreAdim();
    imar.guncelle(store.structures, store.continent);
    this.canli.adim(time, dtSec);

    // Uzak bakışta ayrıntılar n karede bir yenilenir; ekranın dışında kalan (v ± EKRAN_PAYI) ise yalnız yerini alır
    const camZoom = this.cameras.main.zoom, v = this.cameras.main.worldView, kareNo = this.game.loop.frame;
    const n = camZoom < 0.4 ? this.power?.q?.uzakAdim ?? 1 : 1;
    const x0 = v.x - EKRAN_PAYI, x1 = v.right + EKRAN_PAYI, y0 = v.y - EKRAN_PAYI, y1 = v.bottom + EKRAN_PAYI;

    const t = time * 0.008;
    for (let i = kareNo % n; i < this.torchGlows.length; i += n) {
      const tg = this.torchGlows[i], h = tg.spr;
      if (!h?.visible || h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
      const flick = 0.88 + 0.14 * Math.sin(t + tg.phase) + 0.06 * Math.sin(t * 2.7 + tg.phase);
      const nb = this._torchNightBoost || 0;   // gece meşale alevleri daha parlak ve geniş
      if (tg.heal) {
        // Şifa sancağı: yavaş "nefes" (≈3.5 sn), kendini onarırken daha hızlı ve parlak
        const healing = this._outpostSelfHeal?.has(tg.structId);
        const br = 0.5 + 0.5 * Math.sin(time * (healing ? 0.0042 : 0.0018) + tg.phase);
        const boost = healing ? 1.0 : 0.0;
        if (tg.heal === 'pool') {
          const k = 1 + 0.06 * br + 0.18 * boost;
          tg.spr.setScale(tg.baseScaleX * k, tg.baseScaleY * k).setAlpha(Math.min(0.55, (0.18 + 0.08 * br) * (1 + 0.25 * nb) + 0.14 * boost * br));
        } else {
          tg.spr.setScale(tg.baseScale * (0.9 + 0.15 * br + 0.3 * boost)).setAlpha(Math.min(0.85, 0.26 + 0.16 * br + 0.3 * boost));
        }
        continue;
      }
      if (tg.small) {
        // Kule meşalesi: alev kareleri döner, hale gündüz çok hafif, gece belirgin (ama küçük)
        if (tg.torch?.visible) {
          // Kareler eş boydadır: boyut ve orijin yeniden hesaplanmaz, aynı kare yeniden yazılmaz
          const held = tg.torch.texture.key === 'torch_held';
          const fr = held ? Math.floor(time * 0.02 + tg.frame0 * 3 + tg.phase * 2) % 20 : Math.floor(time * 0.011 + tg.frame0 + tg.phase) % 6;
          if (tg.frameNow !== fr) { tg.frameNow = fr; tg.torch.setFrame(held ? TORCH_FRAMES[fr] : ALEV[fr], false, false); }
        }
        if (tg.baseScale * h.frame.realWidth * camZoom < HALE_PX) { h.setAlpha(0); continue; }        // uzaktan seçilmez
        tg.spr.setScale(tg.baseScale * flick * (1 + 0.35 * nb)).setAlpha(Math.min(0.85, (0.22 + 0.42 * nb) * flick));
        continue;
      }
      // Gece hale büyümez/parlamaz: alttaki ışık havuzu aydınlatır; ADD hale yalnız alevin çevresinde küçük sıcak nokta
      tg.spr.setScale(tg.baseScale * flick * (1 - 0.35 * nb)).setAlpha(Math.min(0.7, 0.62 * flick * (1 - 0.3 * nb)));
    }

    // ---- Bireysel birliklerin 120 Hz uyumlu üstel interpolasyonu, 8-yön animasyonu ve can çubukları ----
    // Çubuklar dünyaya çakılıdır: yenilenmediği karede yerinde durur. Yakınlık değişirken boyları değiştiği için hep yenilenir
    const uig = n === 1 || kareNo % n === 0 || camZoom !== this._cubukZ ? this.unitUiGfx : null;
    this._cubukZ = camZoom;
    uig?.clear();
    const pulseA = 0.78 + 0.22 * Math.sin(time * 0.006);

    const dtLoco = Math.max(1e-3, dtSec);
    for (const u of this.unitSprites.values()) {
      const dx = u.targetX - u.curX, dy = u.targetY - u.curY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const px0 = u.curX, py0 = u.curY;
      const frozen = tickUnitFeel(this, u, time);   // ağır vuruşta kısa donma
      if (frozen) {
        // yerinde kalır; sonraki karelerde yumuşakça yetişir
      } else if (dist > 1.5) {
        const k = UnitArt.glide(u, delta);   // sıradaki pakete kadar sabit hız: adım yere oturur
        u.curX += dx * k;
        u.curY += dy * k;
      } else {
        u.curX = u.targetX; u.curY = u.targetY;
      }
      // Ekrandaki gerçek yer hızı (m/sn): yatayda PPU px = 1 m, derinlikte izometrik sıkışma (sin 45°).
      // Üstel yumuşatma: sunucu paketleri arası titreşim adım hızına yansımaz.
      const vx = u.curX - px0, vy = (u.curY - py0) / 0.7071;
      const mv = Math.sqrt(vx * vx + vy * vy) / UNIT_PPU / dtLoco;
      u.vMs = (u.vMs || 0) + (Math.min(mv, 9) - (u.vMs || 0)) * Math.min(1, dtLoco * 7);

      if (!u.spr.visible) continue;

      u.spr.setPosition(u.curX, u.curY).setDepth(1000 + (u.curY / TH2) * 10 + 3);
      u.shadow.setPosition(u.curX, u.curY + 4);
      const girdi = u.disi;
      u.disi = u.curX < x0 || u.curX > x1 || u.curY < y0 || u.curY > y1;
      if (u.disi) { u.hpShown = u.hp; continue; }
      u.selRing.setPosition(u.curX, u.curY + 2);
      u.prevRing.setPosition(u.curX, u.curY + 2);
      if (u.selRing.visible) u.selRing.setAlpha(pulseA);

      if (n === 1 || frozen || girdi || u.state !== u.islenen || (kareNo + u.id) % n === 0) this._birimAyrinti(u, dx, dy, dist, dtSec * n, time, frozen);
      if (time < (u.dustUntil || 0) && Math.random() < 0.5) this.spawnBurst(u.curX, u.curY, 0xcdb98f, 2);

      // Sıfır gürültülü 24×3.5 px mikro can çubuğu:
      // - Sancak şifası / can yükselirken YEŞİL (animasyonlu artış)
      // - Donma / kış açlığında can azalırken KIRMIZI (animasyonlu azalış)
      if (!uig) continue;
      if (!Number.isFinite(u.hpShown)) u.hpShown = u.hp;
      u.hpShown += (u.hp - u.hpShown) * Math.min(1, dtSec * n * 8);
      if (Math.abs(u.hp - u.hpShown) < 0.2) u.hpShown = u.hp;

      const damaged = u.hp < u.mhp;
      const inCombat = u.state === 'attack' || u.state === 'hurt' || time < (u.combatUntil || 0);
      const isSick = !!u.winterSick;
      if (u.hs === 2 || isSick) u.healFlashUntil = 0;
      const isFreezing = (u.hs === 2 || isSick) && u.hp > 0;
      const isHealing = !isFreezing && (u.hs === 1 || time < (u.healFlashUntil || 0)) && u.hp > 0;
      const isAlpha = u.kind === 'wolf_alpha';
      const isCrowned = isAlpha || HERO_KINDS.has(u.kind);   // taç nişanı + geniş bar
      if (isHealing && uig && camZoom >= 0.16) {
        // Sancak şifası (kara): halka yok — askerin üstünden süzülen 2 sıcak altın ışık zerresi (sancağın ışığı)
        for (let k = 0; k < 2; k++) {
          const ph = u.id * 19 + k * 13;
          const rise = ((time * 0.03 + ph) % 28);
          const px = u.curX + Math.sin(time * 0.006 + ph) * 7;
          const py = u.curY - 8 - rise;
          const pa = Math.sin((rise / 28) * Math.PI) * 0.85;
          uig.fillStyle(0xffd27a, pa * 0.35).fillCircle(px, py, 3.2);
          uig.fillStyle(0xfff3c4, pa).fillCircle(px, py, 1.4);
        }
      } else if (isFreezing && uig && camZoom >= 0.16) {
        // Donma / kış açlığı: kırmızı nabız halkası ve soğuk düşüş parçacıkları
        const sp = 0.5 + 0.5 * Math.sin(time * 0.009 + u.id);
        uig.lineStyle(2.0, 0xef4444, 0.44 + sp * 0.36).strokeEllipse(u.curX, u.curY + 2, 34, 34 * ISO_ELLIPSE);
        const fall = ((time * 0.030 + u.id * 17) % 22);
        uig.fillStyle(0xf87171, (1 - fall / 22) * 0.84).fillCircle(u.curX + Math.sin(time * 0.008 + u.id) * 6, u.curY - 30 + fall, 2.7);
      }
      if (uig && camZoom >= 0.20) {
        const invZ = Phaser.Math.Clamp(1 / camZoom, 0.85, 2.15);
        if (damaged || inCombat || isHealing || isFreezing) {
          const bw = (isCrowned ? 28 : 24) * invZ;
          const bh = 3.5 * invZ;
          const pad = 1.15 * invZ;
          const bx = u.curX - bw * 0.5;
          const by = u.curY - u.h - (isCrowned ? 15 : 11);
          const fracTarget = Phaser.Math.Clamp(u.hp / Math.max(1, u.mhp), 0, 1);
          const fracShown = Phaser.Math.Clamp(u.hpShown / Math.max(1, u.mhp), 0, 1);
          const flashing = time < (u.hitFlashUntil || 0);
          const col = flashing
            ? 0xffffff
            : isHealing ? 0x22c55e
            : isFreezing ? 0xef4444
            : isAlpha ? 0xf97316
            : u.ownerId === 'wild' ? 0xf59e0b
            : (u.ownerColor || this._ownerColorInt(u.ownerId));
          const borderCol = isHealing ? 0x4ade80 : isFreezing ? 0xfca5a5 : isAlpha ? 0xfcd34d : 0x243447;
          uig.fillStyle(0x070d14, 0.92).fillRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2);
          uig.lineStyle(0.9 * invZ, borderCol, 0.92).strokeRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2);
          if (isHealing && fracTarget > fracShown) {
            // Yükselen yeşil şifa önizleme şeridi
            uig.fillStyle(0x86efac, 0.55).fillRect(bx, by, bw * fracTarget, bh);
            uig.fillStyle(col, 0.98).fillRect(bx, by, bw * fracShown, bh);
          } else if (isFreezing && fracShown > fracTarget) {
            // Azalan kırmızı donma izi
            uig.fillStyle(0x7f1d1d, 0.80).fillRect(bx, by, bw * fracShown, bh);
            uig.fillStyle(col, 0.98).fillRect(bx, by, bw * fracTarget, bh);
          } else {
            uig.fillStyle(col, 0.98).fillRect(bx, by, bw * fracShown, bh);
          }
        }
        if (isCrowned) {
          // Alfa Kurt / kahraman küçük altın taç nişanı (tam candayken bar olmadan yalnız zarif nişan görünür)
          const cx = u.curX;
          const cy = u.curY - u.h - ((damaged || inCombat || isHealing || isFreezing) ? 19 : 10);
          uig.fillStyle(0x070d14, 0.75);
          uig.fillTriangle(cx, cy - 8.5, cx - 6.5, cy + 1.5, cx + 6.5, cy + 1.5);
          uig.fillStyle(0xfcd34d, 0.96);
          uig.fillTriangle(cx, cy - 7.5, cx - 5.2, cy + 0.8, cx + 5.2, cy + 0.8);
          uig.fillStyle(0xef4444, 0.95);
          uig.fillCircle(cx, cy - 2.2, 1.8);
        }
      }
    }

    this._updateStrategicArmyMarkers(camZoom, time);
    this._kapiAdim(time, dtSec);
    this._updateUpgradeBadges(camZoom, time);

    // Hasarlı yapı & Kurt İni can çubukları
    if (uig && camZoom >= 0.22) {
      for (const st of store.structures || []) {
        if (st.hp >= st.maxHp || st.hp <= 0) continue;
        const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
        const bw = st.code === 99 ? 90 : isCamp(st.code) ? 62 : 44;
        const bh = 7;
        const bx = p.x - bw * 0.5;
        const by = p.y - (this._yapiOlcu(st.code, st.level, st.gt & 1).tepe + (isCamp(st.code) ? 2 : 8));
        const frac = Phaser.Math.Clamp(st.hp / Math.max(1, st.maxHp), 0, 1);
        // Kendini onaran bina: can çubuğu sıcak altın nabızla parlar
        const col = st.sh ? (Math.sin(time * 0.01) > 0 ? 0xffd27a : 0xf5b84a) : this._ownerColorInt(st.ownerId);
        uig.fillStyle(0x070d14, 0.85).fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        uig.fillStyle(col, 0.95).fillRect(bx, by, bw * frac, bh);
      }
      for (const den of store.wolfDens || []) {
        if (den.dead || !den.mhp || den.hp >= den.mhp) continue;
        const wx = den.wx * WORLD_SCALE, wy = den.wy * WORLD_SCALE;
        const bw = 68, bh = 7;
        const bx = wx - bw * 0.5, by = wy - 146;
        const frac = Phaser.Math.Clamp(den.hp / Math.max(1, den.mhp), 0, 1);
        uig.fillStyle(0x070d14, 0.86).fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        uig.fillStyle(0xf97316, 0.96).fillRect(bx, by, bw * frac, bh);
      }
    }

    // Emir ve hamle gösterimi: scene/emir.js · yetenek nişanı: scene/nisan.js · yetenek etkisindeki askerler: scene/koruma.js (kare sonunda, combat.js → kit)

    this.pulsePhase += dtSec * 2.4;
    this.pulseGfx.clear();
    const c = store.continent;
    if (c && store.mode === 'landing') {
      // Metinsiz 28–32 px Bronz/Altın Liman-Kalkan Madalyonu (mobilde hover gerektirmez, sıfır BOŞ KIYI yazısı!)
      const zCam = Math.max(0.018, this.cameras.main.zoom);
      const px = 1 / zCam;
      const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
      const g = this.pulseGfx;
      for (let s = 0; s < c.spawnZoneIds.length; s++) {
        if (store.slots[s] !== null) continue;
        const z = c.zones[c.spawnZoneIds[s]];
        if (!z) continue;
        const cx = z.cx * WORLD_SCALE;
        const cy = z.cy * WORLD_SCALE;
        const isHover = this.hoverZoneId === z.id;
        // Lobi yer seçimi: ayrılmış kıyı, ayıran lordun krallık renginde sancak-mühür olarak görünür
        const pick = store.deployPicks?.[s];
        if (pick) {
          const col = Phaser.Display.Color.HexStringToColor(pick.color || '#b39a73').color;
          const rr = (pick.mine ? 19 : 16) * px;
          if (pick.mine) {
            g.fillStyle(0xffe08a, 0.18 + pulse * 0.14);
            g.fillCircle(cx, cy, rr + (4 + pulse * 5) * px);
          }
          g.fillStyle(0x040910, 0.5);
          g.fillCircle(cx + 1.6 * px, cy + 2.6 * px, rr);
          g.fillStyle(col, 0.95);
          g.fillCircle(cx, cy, rr);
          g.lineStyle((pick.mine ? 3 : 2) * px, pick.mine ? 0xfff0be : 0x2b1d10, 0.95);
          g.strokeCircle(cx, cy, rr);
          if (pick.locked) {
            g.lineStyle(2.6 * px, 0xffffff, 0.95);
            g.beginPath();
            g.moveTo(cx - 6 * px, cy + 0.5 * px); g.lineTo(cx - 1.5 * px, cy + 5 * px); g.lineTo(cx + 7 * px, cy - 5 * px);
            g.strokePath();
          } else {
            g.fillStyle(0xffffff, 0.85);
            g.fillCircle(cx, cy, 3.2 * px);
          }
          continue;
        }
        const r = (isHover ? 16.5 : 15) * px; // ~30–33 px çap

        // 1) Yavaş nefes alan sıcak kehribar-altın halka (0xd9a441)
        const auraR = r + (3.2 + pulse * 4.2) * px;
        g.fillStyle(0xd9a441, (isHover ? 0.16 : 0.08) + pulse * 0.08);
        g.fillCircle(cx, cy, auraR);
        g.lineStyle((isHover ? 1.9 : 1.4) * px, 0xd9a441, (isHover ? 0.62 : 0.30) + pulse * 0.28);
        g.strokeCircle(cx, cy, auraR);

        // 2) Kalkan-Madalyon dış gölgesi + koyu dövme arduvaz gövde
        const shieldPoly = (ox, oy, sc) => [
          { x: cx + ox - 11.5 * sc, y: cy + oy - 13.0 * sc },
          { x: cx + ox + 11.5 * sc, y: cy + oy - 13.0 * sc },
          { x: cx + ox + 13.0 * sc, y: cy + oy - 9.5 * sc },
          { x: cx + ox + 12.2 * sc, y: cy + oy + 2.5 * sc },
          { x: cx + ox,             y: cy + oy + 14.5 * sc },
          { x: cx + ox - 12.2 * sc, y: cy + oy + 2.5 * sc },
          { x: cx + ox - 13.0 * sc, y: cy + oy - 9.5 * sc },
        ];
        const sc = (isHover ? 1.12 : 1.0) * px;
        g.fillStyle(0x040910, 0.56);
        g.fillPoints(shieldPoly(1.8 * px, 3.0 * px, sc), true);
        g.fillStyle(isHover ? 0x24384c : 0x162332, 0.94);
        g.fillPoints(shieldPoly(0, 0, sc), true);

        // 3) Dövme Bronz/Altın dış çerçeve + ince iç pirinç çizgisi
        g.lineStyle(2.1 * px, isHover ? 0xf6da8a : 0xd9a441, 0.96);
        g.strokePoints(shieldPoly(0, 0, sc), true);
        g.lineStyle(0.9 * px, 0xffefbe, isHover ? 0.55 : 0.32);
        g.strokePoints(shieldPoly(0, 0, sc * 0.80), true);

        // 4) Ortada zarif altın liman çapası sembolü (0xf5d482)
        const icoCol = isHover ? 0xfff0be : 0xf0c96e;
        g.lineStyle(1.85 * px, icoCol, 0.96);
        // Çapa halkası (üst)
        g.strokeCircle(cx, cy - 6.0 * sc, 2.2 * sc);
        // Dikey gövde + yatay kol
        g.lineBetween(cx, cy - 3.6 * sc, cx, cy + 7.2 * sc);
        g.lineBetween(cx - 4.4 * sc, cy - 1.2 * sc, cx + 4.4 * sc, cy - 1.2 * sc);
        // Alt çapa yayı (iki kol)
        g.beginPath();
        g.arc(cx, cy + 1.8 * sc, 5.6 * sc, Math.PI * 0.16, Math.PI * 0.84, false);
        g.strokePath();
        // Çapa uç çengelleri
        g.fillStyle(icoCol, 0.98);
        g.fillCircle(cx - 5.1 * sc, cy + 4.2 * sc, 1.35 * sc);
        g.fillCircle(cx + 5.1 * sc, cy + 4.2 * sc, 1.35 * sc);
      }
    } else if (c && store.mode === 'playing') {
      const zCam = Math.max(0.025, this.cameras.main.zoom);
      const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase * 1.15);
      // 1) Kurt inleri: uzaktan sade kehribar/kızıl işaret; yakından mağara karanlığında canlı parlayan gözler + baskın halkası!
      for (const den of store.wolfDens || []) {
        if (den.dead || store.zoneOwners[den.z] !== null) continue;
        const wx = den.wx * WORLD_SCALE, wy = den.wy * WORLD_SCALE;
        const isRaiding = den.rs === 'howling_gather' || den.rs === 'raiding_pack';
        const isHungry = (den.hun || 0) >= 55;
        if (zCam < 0.25) {
          const col = isRaiding ? 0xef4444 : 0xd99b38;
          const dFar = ((isRaiding ? 22 : 15) + pulse * 6) / zCam;
          this.pulseGfx.lineStyle((isRaiding ? 2.6 : 1.7) / zCam, col, (isRaiding ? 0.56 : 0.34) + pulse * 0.30);
          this.pulseGfx.strokeEllipse(wx, wy, dFar, dFar * ISO_ELLIPSE);
        } else {
          // Mağara ağzının karanlığında açlığa göre parlayan çift kurt gözü (dinamik!)
          if (den.alive > 0 && uig) {
            const eyeAlpha = Phaser.Math.Clamp(0.28 + ((den.hun || 0) / 100) * 0.52 + pulse * 0.20, 0.25, 1.0);
            const eyeCol = isRaiding ? 0xff3b1f : isHungry ? 0xff9f1a : 0xf5b942;
            const ex = wx - 9, ey = wy + 20;      // mağara ağzının karanlığı (art/gorsel/kurt.py kurtgoz)
            // Gözler arada bir kırpışır
            const blink = ((this.pulsePhase * 0.37 + den.z * 0.61) % 4.0) < 0.12 ? 0.25 : 1.0;
            uig.fillStyle(eyeCol, eyeAlpha * 0.30).fillEllipse(ex - 5.5, ey, 9.5, 7.0);
            uig.fillStyle(eyeCol, eyeAlpha * 0.30).fillEllipse(ex + 5.5, ey, 9.5, 7.0);
            uig.fillStyle(eyeCol, eyeAlpha).fillEllipse(ex - 5.5, ey, 4.2, 2.6 * blink);
            uig.fillStyle(eyeCol, eyeAlpha).fillEllipse(ex + 5.5, ey, 4.2, 2.6 * blink);
          }
          // Yalnız baskın başlarken / sürerken zarif kızıl-kehribar izometrik alarm halkası
          if (isRaiding) {
            const rw = 230 + pulse * 26;
            this.pulseGfx.lineStyle(3.2, 0xef4444, 0.38 + pulse * 0.34);
            this.pulseGfx.strokeEllipse(wx, wy + 12, rw, rw * ISO_ELLIPSE);
          }
        }
      }
      // 2) Baskın hedefi genişleyen kırmızı-kehribar izometrik harita uyarı dalgaları
      for (let i = this.raidAlerts.length - 1; i >= 0; i--) {
        const al = this.raidAlerts[i];
        al.t += dtSec;
        if (al.t >= al.dur) { this.raidAlerts.splice(i, 1); continue; }
        const phase = (al.t * 1.15) % 1.0;
        const fade = Math.min(1, (al.dur - al.t) / 1.0) * (1 - phase);
        const dAlert = ((28 + phase * 180) * 2) / Math.max(0.25, Math.min(1, zCam * 2.2));
        this.pulseGfx.lineStyle(3.0 / Math.max(0.14, zCam), 0xef4444, fade * 0.78);
        this.pulseGfx.strokeEllipse(al.x, al.y, dAlert, dAlert * ISO_ELLIPSE);
      }
    }

    // Gece/gündüz sahne tonu, meşale ışık havuzları ve atlı meşaleleri (birlik konumları güncellendikten sonra)
    this.dayNight?.update(time, dtSec, this.nightMapSeason || this.activeMapSeason);
  }
}

// Sahnenin konu dosyaları: yöntemler sınıfın kendi yöntemi gibi davranır
for (const part of [world, borders, structures, build, units, combat, emirMixin, fpbridge, camera, select, cevre]) {
  for (const k of Object.keys(part)) Object.defineProperty(BlitzScene.prototype, k, { value: part[k], writable: true, configurable: true });
}
