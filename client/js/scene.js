// Kule İttifakı — Dikey (9:16) Gerçek 8K 3D Blender Cycles OptiX Northgard Kıta Sahnesi
//   • Uzaktan (Landing / Kıta Bakışı) ve Yakından (Kale & Sur İnşası) AYNI 8K 3D Cycles OptiX ada!
//   • 4 mevsim geçişi: İlkbahar/Yaz (zümrüt çayır + turkuaz buzul gölleri), Sonbahar (altın-kızıl ada),
//     Kış (çatlaklı donmuş göller + kar örtülü dağ ve çam ormanları)
//   • Orijinal 1v1 İzometrik Izgara İnşa: sürükle-çiz (sıra/kare), modüler duvar kolları, 2×2 kamplar,
//     dokun-yükselt ve 280ms uzun-bas-kaldır (%100 iade).

import { store, IS_MOBILE } from './store.js';
import { PowerManager } from './perf.js';
import { UnitArt } from './unitfx.js';
import { iso, setProj, TW2, TH2 } from './iso.js';
import { setSoundscape } from './sfx.js';
import { ContinentTileStreamer } from './mapTiles.js';
import { DayNight } from './daynight.js';
import { computeTacticalSlots } from './tactics.js';
import { tickUnitFeel, tickCorpse } from './battlefeel.js';
import {
  WORLD_SCALE, ISO_ELLIPSE, UNIT_PPU, DEN_SCALE, FORM_ISO_Y, createTeamColorPipeline, HERO_KINDS, dirToFace, isCamp,
} from './scene/base.js';
import world from './scene/world.js';
import borders from './scene/borders.js';
import structures from './scene/structures.js';
import build from './scene/build.js';
import units from './scene/units.js';
import combat from './scene/combat.js';
import fpbridge from './scene/fpbridge.js';
import camera from './scene/camera.js';
import select from './scene/select.js';

export { WORLD_SCALE };

export class BlitzScene extends Phaser.Scene {
  constructor() {
    super('blitz');
    this.tacticalW = 3100 * WORLD_SCALE;
    this.tacticalH = 2000 * WORLD_SCALE;

    // Sonsuz Canlı 4D Okyanus, Şeffaf 8K 3D Kıta & Yaşayan Atmosfer Katmanları
    this.oceanDeepTile = null;
    this.oceanCausticsTile = null;
    this.sunWashImg = null;
    this.overviewImg = null;
    this.overviewBlendImg = null;
    this.overviewNightImg = null;
    this.dayNight = null;
    this.tileStreamer = null;   // kıta karo akışı (mapTiles.js): yalnız görünen karolar GPU'da
    this.blendMapSeason = null;
    this._lastFromSeason = null;
    this.activeMapSeason = 'spring';
    this.blendMapSeason = null;
    this._seasonBlendTarget = 0;
    this._seasonBlendVisual = 0;
    this._winterFactorVisual = 0;

    this.waterFxGfx = null;
    this.cloudShadows = [];
    this.atmoGfx = null;
    this.atmoParticles = [];
    this.seabirds = [];
    this.landmarkSprites = [];
    this._coastEdgePaths = [];
    this._lakeCenters = [];

    this.zoneEdgesGfx = null;
    this.tacticalBorderGfx = null;
    this.strategicBorderGfx = null;
    this.overlayGfx = null;
    this.pulseGfx = null;
    this.gridGfx = null;
    this.fxGfx = null;
    this.tetherG = null;
    this.holdRing = null;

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
    this.shockwaves = [];
    this.unitUiGfx = null;
    this.selBoxGfx = null;
    this.selBoxHudEl = null;
    this.selBox = null;
    this.demolishGfx = null;
    this.demolishPreviewIds = new Set();
    this.lastUnitTap = { id: null, t: 0 };
    this.panBtn = 0; // 0=none, 1=left, 2=right/mid
    this.camKeys = { w: false, a: false, s: false, d: false, up: false, down: false, left: false, right: false };

    this.ripples = [];
    this.ghostSlots = [];
    this.ghostArcs = [];
    this.focusTargetFx = null;
    this.formAim = null;
    this.squadBadges = [];
    this.bursts = [];
    this.projectiles = [];
    this.slashes = [];
    this.corpses = [];
    this.floatTexts = [];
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
    this._lastBorderSig = '';
    this._lastBorderZoom = 0;
    this.power = null;

    this._fpAsleep = false;     // Komutan gözü: Phaser çizimi ve girdisi kapalı (fpSleep/fpWake)
  }

  preload() {
    // 1) 8K 3D Blender Cycles kıtasının hızlı genel bakış katmanlarını hemen yükle (<100ms!)
    this._ovMapId = store.mapId;
    this._queueSmallOverviews(store.continent3d, store.mapId);

    const M = store.manifest;
    if (!M) return;

    // 2) 4D Torus Dikişsiz Sonsuz Okyanus & Buz Dokuları
    const B4 = M.biomes || {};
    this.load.image('ocean_deep', B4.ocean_deep?.file || 'assets/biomes/ocean_deep.webp');
    this.load.image('ocean_caustics', B4.ocean_caustics?.file || 'assets/biomes/ocean_caustics.webp');
    this.load.image('ice_frozen', B4.ice_frozen?.file || 'assets/biomes/ice_frozen.webp');
    // Blender: elde tutulan meşale (20 kare, kendi alev ışığıyla) + atlının kare kare el izi
    const FX = store.manifest?.fx || {};
    if (FX.torch_held?.atlas && FX.torch_held?.json) this.load.atlas('torch_held', FX.torch_held.atlas, FX.torch_held.json);
    if (FX.knight_hand) this.load.json('knight_hand', FX.knight_hand);

    // 3) Yeni Blender 5.3 Blitz Yapıları & 16 Kare Animasyonlu Odak Objeleri
    const BS = M.blitz_structures || {};
    for (const k of [
      'c_lumber', 'c_lumber_lv2', 'c_lumber_lv3', 'c_lumber_lv4', 'c_lumber_lv5',
      'outpost_frontier', 'outpost_frontier_lv2', 'outpost_frontier_lv3', 'outpost_frontier_lv4', 'outpost_frontier_lv5',
      'wolf_den', 'wolf_den_ruined', 'wolf_trap', 'wolf_trap_sprung', 'wolf_totem', 'scout_tower_1', 'scout_tower_2', 'scout_tower_3', 'scout_tower_4', 'scout_tower_5',
    ]) {
      if (BS[k]?.file) this.load.image(`bs_${k}`, BS[k].file);
    }
    const P3 = M.props3d || {};
    if (P3.node_fertile_mill_anim?.file) {
      this.load.spritesheet('anim_fertile_mill', P3.node_fertile_mill_anim.file, { frameWidth: P3.node_fertile_mill_anim.fw || 256, frameHeight: P3.node_fertile_mill_anim.fh || 256 });
    }
    if (P3.node_rune_monolith_anim?.file) {
      this.load.spritesheet('anim_rune_monolith', P3.node_rune_monolith_anim.file, { frameWidth: P3.node_rune_monolith_anim.fw || 256, frameHeight: P3.node_rune_monolith_anim.fh || 256 });
    }

    const wantSprites = [
      'tower_blue_1', 'tower_blue_2', 'tower_blue_3', 'tower_blue_4', 'tower_blue_5',
      'tower_red_1', 'tower_red_2', 'tower_red_3', 'tower_red_4', 'tower_red_5',
      'c_mine_blue', 'c_mine_red', 'c_cook_blue', 'c_cook_red',
      'c_knight_blue', 'c_knight_red', 'c_archer_blue', 'c_archer_red',
      'c_knight_blue_lv2', 'c_knight_blue_lv3', 'c_knight_blue_lv4', 'c_knight_blue_lv5',
      'c_archer_blue_lv2', 'c_archer_blue_lv3', 'c_archer_blue_lv4', 'c_archer_blue_lv5',
      'c_mine_blue_lv2', 'c_mine_blue_lv3', 'c_mine_blue_lv4', 'c_mine_blue_lv5',
      'c_cook_blue_lv2', 'c_cook_blue_lv3', 'c_cook_blue_lv4', 'c_cook_blue_lv5',
      'c_scout_blue', 'c_scout_red',
      'b_wood_post', 'b_wood_px', 'b_wood_nx', 'b_wood_py', 'b_wood_ny',
      'b_stone_post', 'b_stone_px', 'b_stone_nx', 'b_stone_py', 'b_stone_ny',
      'b_archer_blue', 'b_archer_red', 'b_fire_blue', 'b_fire_red',
      'b_double_blue', 'b_double_red', 'b_catapult_blue', 'b_catapult_red',
      'pine_grove_10', 'weapon_rack_7', 'crate_0', 'barrel_3',
    ];
    for (const k of wantSprites) {
      if (M.sprites?.[k]?.file) this.load.image(k, M.sprites[k].file);
    }
    if (M.ui?.banner_blue?.file) this.load.image('ui_banner_blue', M.ui.banner_blue.file);
    if (M.ui?.banner_red?.file) this.load.image('ui_banner_red', M.ui.banner_red.file);
    if (M.units) UnitArt.preload(this);
  }

  create() {
    this.cameras.main.setBackgroundColor('#0b1826');
    if (store.manifest?.proj) setProj(store.manifest.proj);
    this.power = new PowerManager(this.game);
    store.power = this.power;
    this.hasTeamShader = false;
    if (this.game?.renderer?.pipelines?.add) {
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
    if (store.manifest?.units) UnitArt.create(this);

    this._buildTorchGlowTexture();
    this._buildAtmosphereTextures();

    // 1) SONSUZ CANLI 2 KATMANLI 4D OKYANUS (Sıfır dikdörtgen kesik / sıfır boşluk!)
    const vw = Math.max(320, this.scale.width);
    const vh = Math.max(400, this.scale.height);
    if (this.textures.exists('ocean_deep')) {
      this.oceanDeepTile = this.add.tileSprite(vw / 2, vh / 2, vw + 12, vh + 12, 'ocean_deep')
        .setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(-100);
    }
    if (this.textures.exists('ocean_caustics')) {
      this.oceanCausticsTile = this.add.tileSprite(vw / 2, vh / 2, vw + 12, vh + 12, 'ocean_caustics')
        .setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(-99)
        .setBlendMode(Phaser.BlendModes.SCREEN).setAlpha(0.16);
    }

    // 2) Şeffaf Okyanuslu 8K 3D Blender Cycles kıta ana görseli + Çift Katmanlı Yumuşak Mevsim Çapraz Geçişi
    const initOv = this._resolveOverviewKey('spring');
    if (initOv) {
      this.overviewImg = this.add.image(0, 0, initOv).setOrigin(0, 0).setDisplaySize(this.tacticalW, this.tacticalH).setDepth(2);
      this.overviewBlendImg = this.add.image(0, 0, initOv).setOrigin(0, 0).setDisplaySize(this.tacticalW, this.tacticalH).setDepth(2.5).setAlpha(0).setVisible(false);
      // Gece genel bakışı gündüz karolarının (3..3.6) ÜSTÜNDE, gece karolarının (3.7) altında: gece karosu henüz
      // yüklenmemiş bölgede gündüz karosu parlak sızmasın diye yedek gece zemini olarak örter (bkz. _ovNightCover)
      this.overviewNightImg = this.add.image(0, 0, initOv).setOrigin(0, 0).setDisplaySize(this.tacticalW, this.tacticalH).setDepth(3.65).setAlpha(0).setVisible(false);
    }
    this.tileStreamer = new ContinentTileStreamer(this);
    this.dayNight = new DayNight(this);
    this.events.once('shutdown', () => {
      this.tileStreamer?.destroy(); this.tileStreamer = null;
      this.dayNight?.destroy(); this.dayNight = null;
    });

    // Canlı kıyı köpüğü & iç göl parıltısı katmanı
    this.waterFxGfx = this.add.graphics().setDepth(8);

    // 16 kare animasyon tanımları (değirmen & rün taşı)
    if (this.textures.exists('anim_fertile_mill') && !this.anims.exists('spin_mill')) {
      this.anims.create({ key: 'spin_mill', frames: this.anims.generateFrameNumbers('anim_fertile_mill', { start: 0, end: 15 }), frameRate: 10, repeat: -1 });
    }
    if (this.textures.exists('anim_rune_monolith') && !this.anims.exists('pulse_rune')) {
      this.anims.create({ key: 'pulse_rune', frames: this.anims.generateFrameNumbers('anim_rune_monolith', { start: 0, end: 15 }), frameRate: 10, repeat: -1 });
    }

    this.zoneEdgesGfx = this.add.graphics().setDepth(10);
    this.tacticalBorderGfx = this.add.graphics().setDepth(14);
    this.gridGfx = this.add.graphics().setDepth(50).setVisible(false);

    // 3) YAŞAYAN HAVA: Kayan bulut gölgeleri + sıcak güneş ışığı + mevsim partikülleri + 3 martı
    this._initLivingAtmosphere();

    this.fxGfx = this.add.graphics().setDepth(8500);
    this.unitUiGfx = this.add.graphics().setDepth(8550);
    this.demolishGfx = this.add.graphics().setDepth(4995);
    this.tetherG = this.add.graphics().setDepth(8600).setVisible(false);
    this.holdRing = this.add.graphics().setDepth(8700).setVisible(false);
    this.selBoxGfx = this.add.graphics().setDepth(9050).setVisible(false);
    this.selBoxHudEl = document.getElementById('selBoxHud');

    this.ghostCostText = this.add.text(0, 0, '', {
      fontFamily: 'Manrope, -apple-system, sans-serif', fontSize: '20px', fontStyle: '800',
      color: '#ffecb2', backgroundColor: 'rgba(9, 20, 32, 0.88)', padding: { x: 10, y: 5 },
    }).setOrigin(0.5, 1).setDepth(8650).setVisible(false);

    this.overlayGfx = this.add.graphics().setDepth(9100);
    this.strategicBorderGfx = this.add.graphics().setDepth(9200);
    this.pulseGfx = this.add.graphics().setDepth(9300);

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

    // 5) Bölük Sancak Rozetleri (I · 8, II · 4, III · 2 ve Seçili Tabur) — saha içi yüzen flama rozetleri
    this.squadBadges = [];
    for (let i = 0; i < 4; i++) {
      const cont = this.add.container(0, 0).setDepth(8880).setVisible(false);
      const bg = this.add.graphics();
      const txt = this.add.text(4, 0, '', {
        fontFamily: 'Manrope, -apple-system, sans-serif', fontSize: '12px', fontStyle: '800',
        color: '#f5e8c8', padding: { x: 1, y: 2 },
      }).setOrigin(0.5, 0.5);
      cont.add([bg, txt]);
      this.squadBadges.push({ cont, bg, txt, lastSig: '' });
    }

    // 6) Uzak Kıta Haritası Stratejik Ordu Önizleme Sancakları (harita büyütülünce / uzaklaşınca askerler ASLA kaybolmaz!)
    this.armyMarkers = [];
    this._armyMarkerHits = [];
    this._lastFocusedZoneId = null;
    for (let i = 0; i < 32; i++) {
      const cont = this.add.container(0, 0).setDepth(9450).setVisible(false);
      const bg = this.add.graphics();
      const txt = this.add.text(0, 1, '', {
        fontFamily: 'Manrope, -apple-system, sans-serif', fontSize: '12px', fontStyle: '800',
        color: '#fff8e6', stroke: '#070d14', strokeThickness: 3, padding: { x: 1, y: 1 },
      }).setOrigin(0.5, 0.5);
      cont.add([bg, txt]);
      this.armyMarkers.push({ cont, bg, txt, lastSig: '' });
    }

    this._bindInputs();
    this._bindResize();


    if (store.continent) this.loadContinent(store.continent);
    this.syncState();
    store.scene = this;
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
      this._lastBorderSig = '';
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
    this.redrawBorders(false);
    this._syncSlotLabels();
    this._syncStructures();
    this._syncWolfDens();
    this._syncTraps();
    this._syncUnits();
    this._updateLodVisibility();
  }

  update(time, delta) {
    const dtSec = Math.min(0.05, delta / 1000);
    this._uploadTile();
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
    this._syncOceanAndAtmosphere(time, dtSec);

    // WASD / Ok tuşlarıyla akıcı kamera hareketi
    if (store.mode === 'playing' && !this.zoomingTween) {
      const kx = (this.camKeys.d || this.camKeys.right ? 1 : 0) - (this.camKeys.a || this.camKeys.left ? 1 : 0);
      const ky = (this.camKeys.s || this.camKeys.down ? 1 : 0) - (this.camKeys.w || this.camKeys.up ? 1 : 0);
      if (kx !== 0 || ky !== 0) {
        const cam = this.cameras.main;
        const sp = (680 / Math.max(0.05, cam.zoom)) * dtSec;
        const len = Math.hypot(kx, ky);
        this._applyCamera(this.focusWx + (kx / len) * sp, this.focusWy + (ky / len) * sp, cam.zoom);
        this._updateLodVisibility();
        if (this.gridVisible) this._redrawGrid();
      }
    }

    if (this.holdState && this.holdRing) {
      const hs = this.holdState;
      const elapsed = this.time.now - hs.t0;
      if (!hs.ptr.isDown || elapsed > hs.dur + 40) {
        this._clearHold();
      } else if (elapsed > 75) {
        const cam = this.cameras.main;
        const frac = Phaser.Math.Clamp((elapsed - 75) / Math.max(40, hs.dur - 75), 0, 1);
        const wp = cam.getWorldPoint(hs.x, hs.y);
        const r = 28 / cam.zoom;
        const ry = r * ISO_ELLIPSE;
        this.holdRing.clear().setVisible(true);
        this.holdRing.lineStyle(3.8 / cam.zoom, 0x070d14, 0.58).strokeEllipse(wp.x, wp.y, r * 2, ry * 2);
        this.holdRing.lineStyle(2.8 / cam.zoom, 0xe5c168, 0.96);
        this.holdRing.beginPath();
        const segs = Math.max(2, Math.ceil(frac * 24));
        for (let s = 0; s <= segs; s++) {
          const a = -Math.PI / 2 + (s / 24) * Math.min(1, frac) * (24 / segs) * Math.PI * 2;
          const px = wp.x + Math.cos(a) * r;
          const py = wp.y + Math.sin(a) * ry;
          if (s === 0) this.holdRing.moveTo(px, py);
          else this.holdRing.lineTo(px, py);
        }
        this.holdRing.strokePath();
      }
    }

    if (!this.dragging && !this.zoomingTween && (Math.abs(this.vel.x) > 0.5 || Math.abs(this.vel.y) > 0.5)) {
      this._applyCamera(this.focusWx + this.vel.x, this.focusWy + this.vel.y, this.cameras.main.zoom);
      const damp = Math.pow(0.86, delta / 16.6);
      this.vel.x *= damp; this.vel.y *= damp;
      if (Math.abs(this.vel.x) < 0.6 && Math.abs(this.vel.y) < 0.6) {
        this.vel.x = 0; this.vel.y = 0; this.power?.setState({ hasInertia: false });
      }
      this._updateLodVisibility();
      if (this.gridVisible) this._redrawGrid();
    }

    const t = time * 0.008;
    for (let i = 0; i < this.torchGlows.length; i++) {
      const tg = this.torchGlows[i];
      if (!tg.spr?.visible) continue;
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
          if (tg.torch.texture.key === 'torch_held') tg.torch.setFrame(`t_${Math.floor(time * 0.02 + tg.frame0 * 3 + tg.phase * 2) % 20}`);
          else tg.torch.setFrame(Math.floor(time * 0.011 + tg.frame0 + tg.phase) % 6);
        }
        tg.spr.setScale(tg.baseScale * flick * (1 + 0.35 * nb)).setAlpha(Math.min(0.85, (0.22 + 0.42 * nb) * flick));
        continue;
      }
      // Gece hale büyümez/parlamaz: alttaki ışık havuzu aydınlatır; ADD hale yalnız alevin çevresinde küçük sıcak nokta
      tg.spr.setScale(tg.baseScale * flick * (1 - 0.35 * nb)).setAlpha(Math.min(0.7, 0.62 * flick * (1 - 0.3 * nb)));
    }

    // ---- Bireysel birliklerin 120 Hz uyumlu üstel interpolasyonu, 8-yön animasyonu ve can çubukları ----
    const lerpAlpha = 1 - Math.exp(-delta / 65);
    const uig = this.unitUiGfx;
    uig?.clear();
    const camZoom = this.cameras.main.zoom;
    const pulseA = 0.78 + 0.22 * Math.sin(time * 0.006);

    const dtLoco = Math.max(1e-3, dtSec);
    for (const u of this.unitSprites.values()) {
      const dx = u.targetX - u.curX, dy = u.targetY - u.curY;
      const dist = Math.hypot(dx, dy);
      const px0 = u.curX, py0 = u.curY;
      const frozen = tickUnitFeel(this, u, time);   // ağır vuruşta kısa donma
      if (frozen) {
        // yerinde kalır; sonraki karelerde yumuşakça yetişir
      } else if (dist > 1.5) {
        u.curX += dx * lerpAlpha;
        u.curY += dy * lerpAlpha;
      } else {
        u.curX = u.targetX; u.curY = u.targetY;
      }
      // Ekrandaki gerçek yer hızı (m/sn): yatayda PPU px = 1 m, derinlikte izometrik sıkışma (sin 45°).
      // Üstel yumuşatma: sunucu paketleri arası titreşim adım hızına yansımaz.
      const mv = Math.hypot(u.curX - px0, (u.curY - py0) / 0.7071) / UNIT_PPU / dtLoco;
      u.vMs = (u.vMs || 0) + (Math.min(mv, 9) - (u.vMs || 0)) * Math.min(1, dtLoco * 7);

      if (!u.spr.visible) continue;

      u.spr.setPosition(u.curX, u.curY).setDepth(1000 + (u.curY / TH2) * 10 + 3);
      u.shadow.setPosition(u.curX, u.curY + 4);
      u.selRing.setPosition(u.curX, u.curY + 2);
      u.prevRing.setPosition(u.curX, u.curY + 2);
      if (u.selRing.visible) u.selRing.setAlpha(pulseA);

      // 8 yön seçimi (hareket varsa hareket yönü, yoksa sunucu bakış yönü)
      // Saldırırken (itişmede kayarken bile) yüz hedefe döner; hareket yönü yalnız gerçek yürüyüşte kullanılır
      const useMoveDir = u.state !== 'attack' && dist > 2;
      const dirX = useMoveDir ? dx : u.fx;
      const dirY = useMoveDir ? dy : u.fy;
      const { face, flip } = dirToFace(dirX, dirY);
      u.face = face;
      u.flip = flip;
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
            u.spr.play({ key: altKey, repeat: 0 });
            u.spr.once('animationcomplete-' + altKey, () => { u.animKey = ''; });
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
        u.spr.anims.timeScale += (ts - u.spr.anims.timeScale) * Math.min(1, dtLoco * 6);
      } else if (u.spr.anims.timeScale !== 1) {
        u.spr.anims.timeScale = 1;
      }
      if (frozen) u.spr.anims.timeScale = 0.02;
      if (time < (u.dustUntil || 0) && Math.random() < 0.5) this.spawnBurst(u.curX, u.curY, 0xcdb98f, 2);
      if (u.cry && uig && camZoom >= 0.16) {
        uig.lineStyle(2, 0xfbbf24, 0.4 + 0.3 * Math.sin(time * 0.012 + u.id)).strokeEllipse(u.curX, u.curY + 2, 36, 36 * ISO_ELLIPSE);
      }

      // Sıfır gürültülü 24×3.5 px mikro can çubuğu:
      // - Sancak şifası / can yükselirken YEŞİL (animasyonlu artış)
      // - Donma / kış açlığında can azalırken KIRMIZI (animasyonlu azalış)
      if (!Number.isFinite(u.hpShown)) u.hpShown = u.hp;
      u.hpShown += (u.hp - u.hpShown) * Math.min(1, dtSec * 8);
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

    this._updateSquadBadges(camZoom);
    this._updateStrategicArmyMarkers(camZoom, time);
    this._updateUpgradeBadges(camZoom, time);
    if (uig && store.mode === 'playing' && camZoom >= 0.16) {
      this._drawRallyPennant(uig, time, camZoom);
    }

    // Hasarlı yapı & Kurt İni can çubukları
    if (uig && camZoom >= 0.22) {
      for (const st of store.structures || []) {
        if (st.hp >= st.maxHp || st.hp <= 0) continue;
        const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
        const bw = st.code === 99 ? 90 : isCamp(st.code) ? 62 : 44;
        const bh = 7;
        const bx = p.x - bw * 0.5;
        const by = p.y - (st.code === 99 ? 142 : st.code === 17 ? this._outpostTopY(st.level) + (st.level >= 2 ? 26 : 8) : 96);
        const frac = Phaser.Math.Clamp(st.hp / Math.max(1, st.maxHp), 0, 1);
        // Kendini onaran karakol: can çubuğu sıcak altın nabızla parlar
        const col = st.sh ? (Math.sin(time * 0.01) > 0 ? 0xffd27a : 0xf5b84a) : this._ownerColorInt(st.ownerId);
        uig.fillStyle(0x070d14, 0.85).fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        uig.fillStyle(col, 0.95).fillRect(bx, by, bw * frac, bh);
      }
      for (const den of store.wolfDens || []) {
        if (den.dead || !den.mhp || den.hp >= den.mhp) continue;
        const wx = den.wx * WORLD_SCALE, wy = den.wy * WORLD_SCALE;
        const bw = 68, bh = 7;
        const bx = wx - bw * 0.5, by = wy - 104;
        const frac = Phaser.Math.Clamp(den.hp / Math.max(1, den.mhp), 0, 1);
        uig.fillStyle(0x070d14, 0.86).fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        uig.fillStyle(0xf97316, 0.96).fillRect(bx, by, bw * frac, bh);
      }
    }

    // ---- Efektler: oklar, ateş okları, mancınık taşları, kılıç/pençe izleri, dalgalar, odak nişangâhı, cesetler ----
    this.fxGfx.clear();
    // Performans: tüm haritadaki savaş efektleri güncellenir ama YALNIZ ekranda görünenler çizilir
    // (eskiden 8 krallığın harita genelindeki tüm ok/kıvılcım/iz çizimleri her karede ~11 bin komut, ~10 ms).
    const fxView = this.cameras.main.worldView;
    const fxPad = 160;
    const fxSmall = this.cameras.main.zoom >= (IS_MOBILE ? 0.24 : 0.18);  // çok uzakta piksel altı kalan küçük efektleri çizme
    const fxIn = (x, y) => x > fxView.x - fxPad && x < fxView.right + fxPad && y > fxView.y - fxPad && y < fxView.bottom + fxPad;

    if (this.focusTargetFx) {
      const f = this.focusTargetFx;
      f.t += dtSec;
      if (f.t >= f.dur) {
        this.focusTargetFx = null;
      } else {
        if (f.kind === 'unit') {
          const liveU = this.unitSprites.get(f.id);
          if (liveU && liveU.spr.visible) { f.wx = liveU.curX; f.wy = liveU.curY; }
        }
        const fade = Math.min(1, (1 - f.t / f.dur) * 1.6);
        const pulse = 0.5 + 0.5 * Math.sin(f.t * 14);
        const invZ = Phaser.Math.Clamp(1 / camZoom, 0.9, 2.3);
        const rw = (f.r + pulse * 6) * 2;
        const rh = rw * ISO_ELLIPSE;
        this.fxGfx.fillStyle(0xff4d42, 0.10 * fade).fillEllipse(f.wx, f.wy + 2, rw, rh);
        this.fxGfx.lineStyle(2.4 * invZ, 0xff4d42, 0.92 * fade).strokeEllipse(f.wx, f.wy + 2, rw, rh);
        this.fxGfx.lineStyle(1.5 * invZ, 0xfcd34d, 0.85 * fade).strokeEllipse(f.wx, f.wy + 2, rw * 0.64, rh * 0.64);
        // Tepeden inen keskin odak V-oku (sıfır ◆ elmas, sıfır emoji!)
        const bob = Math.sin(f.t * 12) * 5;
        const tipY = f.wy - f.topOff + bob;
        const aw = 9 * invZ, ah = 10 * invZ;
        this.fxGfx.lineStyle(3.2 * invZ, 0x070d14, 0.65 * fade);
        this.fxGfx.beginPath();
        this.fxGfx.moveTo(f.wx - aw, tipY - ah);
        this.fxGfx.lineTo(f.wx, tipY);
        this.fxGfx.lineTo(f.wx + aw, tipY - ah);
        this.fxGfx.strokePath();
        this.fxGfx.lineStyle(2.2 * invZ, 0xff6b58, 0.96 * fade);
        this.fxGfx.beginPath();
        this.fxGfx.moveTo(f.wx - aw, tipY - ah);
        this.fxGfx.lineTo(f.wx, tipY);
        this.fxGfx.lineTo(f.wx + aw, tipY - ah);
        this.fxGfx.strokePath();
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.t += dtSec;
      if (sw.t >= sw.dur) { this.shockwaves.splice(i, 1); continue; }
      const p = sw.t / sw.dur, w = sw.r * 2 * (1 - (1 - p) * (1 - p));
      this.fxGfx.lineStyle(9 * (1 - p) + 2, 0xfcd34d, 0.75 * (1 - p)).strokeEllipse(sw.x, sw.y, w, w * ISO_ELLIPSE);
    }
    if (store.abilityAim) this._drawAbilityAim();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dtSec;
      const p = Math.min(1, pr.t / pr.dur);
      const x = pr.x0 + (pr.x1 - pr.x0) * p;
      const y = pr.y0 + (pr.y1 - pr.y0) * p - Math.sin(p * Math.PI) * pr.arc;
      const pPrev = Math.max(0, p - 0.08);
      const px = pr.x0 + (pr.x1 - pr.x0) * pPrev;
      const py = pr.y0 + (pr.y1 - pr.y0) * pPrev - Math.sin(pPrev * Math.PI) * pr.arc;
      const ang = Math.atan2(y - py, x - px);

      if (!fxSmall || !fxIn(x, y)) {
        // görünmüyor: yalnız ilerlet
      } else if (pr.kind === 'rock') {
        this.fxGfx.fillStyle(0x3a3d42, 0.95).fillCircle(x, y, 10);
        this.fxGfx.lineStyle(2.5, 0x8f969e, 0.8).strokeCircle(x, y, 10);
      } else {
        const len = pr.kind === 'fire' ? 28 : 24;
        const tx = x - Math.cos(ang) * len, ty = y - Math.sin(ang) * len;
        // Rüzgâr izi
        this.fxGfx.lineStyle(2.5, pr.kind === 'fire' ? 0xff7b24 : 0xfff4d4, 0.40);
        this.fxGfx.lineBetween(px, py, tx, ty);
        // Ok gövdesi + ucu
        this.fxGfx.lineStyle(3.2, 0x6b4423, 0.96).lineBetween(tx, ty, x, y);
        const tr = pr.kind === 'fire' ? 5.0 : 3.0;
        this.fxGfx.fillStyle(pr.kind === 'fire' ? 0xffaa28 : 0xe5eef8, 1).fillRect(x - tr, y - tr, tr * 2, tr * 2);
      }

      if (pr.t >= pr.dur) {
        this.spawnBurst(pr.x1, pr.y1, pr.kind === 'fire' ? 0xff8c28 : pr.kind === 'rock' ? 0xb8a484 : 0xffe4a0, pr.kind === 'rock' ? 12 : 4);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const sl = this.slashes[i];
      sl.t += dtSec;
      if (sl.t >= sl.dur) { this.slashes.splice(i, 1); continue; }
      if (!fxSmall || !fxIn(sl.x, sl.y)) continue;
      const p = sl.t / sl.dur;
      const a = 1 - p;
      const r = 18 + p * 20;
      if (sl.isWolf) {
        // 3 kırmızı kurt pençe/ısırık çizgisi
        for (const off of [-10, 0, 10]) {
          const ox = -Math.sin(sl.ang) * off, oy = Math.cos(sl.ang) * off;
          this.fxGfx.lineStyle(3.5 * a, 0xff453a, a * 0.92);
          this.fxGfx.lineBetween(sl.x + ox - Math.cos(sl.ang) * r, sl.y + oy - Math.sin(sl.ang) * r,
            sl.x + ox + Math.cos(sl.ang) * r, sl.y + oy + Math.sin(sl.ang) * r);
        }
      } else {
        this.fxGfx.lineStyle(4.2 * a, 0xfff4d6, a * 0.92);
        this.fxGfx.beginPath();
        this.fxGfx.arc(sl.x, sl.y, r, sl.ang - 1.0, sl.ang + 1.0, false);
        this.fxGfx.strokePath();
      }
    }

    // 0 ms anlık yönlü izometrik V-okları (chevrons) ve ön cephe yayı (900 ms yumuşak sönümlü)
    for (let i = this.ghostArcs.length - 1; i >= 0; i--) {
      const ga = this.ghostArcs[i];
      ga.t += dtSec;
      if (ga.t >= ga.dur) { this.ghostArcs.splice(i, 1); continue; }
      const p = ga.t / ga.dur;
      const a = (1 - p) * (1 - p * 0.35);
      this._drawFrontArc(this.fxGfx, ga, a);
    }
    for (let i = this.ghostSlots.length - 1; i >= 0; i--) {
      const gs = this.ghostSlots[i];
      gs.t += dtSec;
      if (gs.t >= gs.dur) { this.ghostSlots.splice(i, 1); continue; }
      const p = gs.t / gs.dur;
      const a = (1 - p) * (1 - p * 0.38);
      const sc = 0.88 + Math.sin(Math.min(1, p * 4.2) * Math.PI * 0.5) * 0.12;
      this._drawDirectionalSlot(this.fxGfx, gs, a, sc);
    }

    // Canlı Cephe Açısı Döndürme (>185 ms basılı tut + sürükle veya sağ tık + sürükle)
    if (this.formAim && store.selectedUnitIds.size > 0) {
      const selList = this._getSelectedUnitSprites();
      if (selList.length > 0) {
        const liveSlots = computeTacticalSlots(selList, this.formAim.wx, this.formAim.wy, this.formAim.fx, this.formAim.fy, { scale: WORLD_SCALE });
        if (liveSlots.arcInfo) this._drawFrontArc(this.fxGfx, liveSlots.arcInfo, 0.96);
        for (const ls of liveSlots) this._drawDirectionalSlot(this.fxGfx, ls, 0.95, 1.0);
        if (this.formAim.aimed) {
          const ax1 = this.formAim.wx + this.formAim.fx * 95;
          const ay1 = this.formAim.wy + this.formAim.fy * 95 * FORM_ISO_Y;
          this.fxGfx.lineStyle(2.2, 0xe5c168, 0.65).lineBetween(this.formAim.wx, this.formAim.wy, ax1, ay1);
        }
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.t += dtSec;
      if (rp.t >= rp.dur) { this.ripples.splice(i, 1); continue; }
      const p = rp.t / rp.dur;
      const w = 28 + p * 96;
      if (!fxIn(rp.wx, rp.wy)) continue;
      this.fxGfx.lineStyle(3.6 * (1 - p), rp.color, (1 - p) * 0.88);
      this.fxGfx.strokeEllipse(rp.wx, rp.wy, w, w * ISO_ELLIPSE);
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.t += dtSec;
      if (b.t >= b.dur) { this.bursts.splice(i, 1); continue; }
      b.x += b.vx * dtSec; b.y += b.vy * dtSec; b.vy += 240 * dtSec;
      const a = 1 - b.t / b.dur;
      if (!fxSmall || !fxIn(b.x, b.y)) continue;
      // Kıvılcım: daire yerine kare (daire her karede çok üçgene bölünür; bu boyutta fark görünmez)
      const br = b.r * a;
      this.fxGfx.fillStyle(b.col, a);
      this.fxGfx.fillRect(b.x - br, b.y - br, br * 2, br * 2);
    }

    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const cp = this.corpses[i];
      cp.t += dtSec;
      tickCorpse(cp);
      if (cp.t > cp.dur - 1.2) cp.spr.setAlpha(Math.max(0, (cp.dur - cp.t) / 1.2));
      if (cp.t >= cp.dur) { cp.spr.destroy(); this.corpses.splice(i, 1); }
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.t += dtSec;
      ft.tx.y -= 34 * dtSec;
      if (ft.t > ft.dur * 0.55) ft.tx.setAlpha(Math.max(0, 1 - (ft.t - ft.dur * 0.55) / (ft.dur * 0.45)));
      if (ft.t >= ft.dur) { ft.tx.destroy(); this.floatTexts.splice(i, 1); }
    }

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
            // Mağara ağzının karanlık boşluğunun ortası: sprite çapasına göre (-16, +2) px · DEN_SCALE
            const ex = wx - 16 * DEN_SCALE, ey = wy + 2 * DEN_SCALE;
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
for (const part of [world, borders, structures, build, units, combat, fpbridge, camera, select]) {
  for (const k of Object.keys(part)) Object.defineProperty(BlitzScene.prototype, k, { value: part[k], writable: true, configurable: true });
}
