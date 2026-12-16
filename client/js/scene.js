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
import { sfx } from './sfx.js';

export const WORLD_SCALE = 5;

const UNIT_LABELS = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı', paladin: 'Şövalye', wolf: 'Kurt' };

function dirToFace(dx, dy) {
  if (Math.hypot(dx, dy) < 0.01) return { face: 'front', flip: false };
  const ang = Math.atan2(dy, dx);
  const pi = Math.PI;
  if (Math.abs(ang - pi / 2) < pi / 8) return { face: 'down', flip: false };
  if (Math.abs(ang + pi / 2) < pi / 8) return { face: 'up', flip: false };
  if (Math.abs(ang) < pi / 8) return { face: 'side', flip: true };
  if (Math.abs(ang) > (7 * pi) / 8) return { face: 'side', flip: false };
  if (ang > 0) return { face: 'front', flip: dx >= 0 };
  return { face: 'back', flip: dx >= 0 };
}

const ARMS = { px: [1, 0, 0.3], nx: [-1, 0, -0.3], py: [0, 1, 0.3], ny: [0, -1, -0.3] };
const TIER_KIND = [null, 'wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
const CAMP_KIND = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
const isCamp = (c) => c >= 11 && c < 90;
const campCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const ckey = (x, y) => `${x},${y}`;

function lineOrRect(a, b) {
  const out = [];
  const add = (x, y) => { if (!out.some(([u, v]) => u === x && v === y)) out.push([x, y]); };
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

function hexToInt(hex) {
  return parseInt(String(hex || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function cellCost(code) {
  if (code >= 11) {
    const c = store.config?.camps?.[code];
    return c ? { gold: c.gold, wood: c.wood } : { gold: 20, wood: 20 };
  }
  const tiers = store.config?.tiers;
  if (!tiers) return { gold: 4, wood: 4 };
  let gold = 0, wood = 0;
  for (let i = 1; i <= code; i++) if (tiers[i]) { gold += tiers[i].gold; wood += tiers[i].wood; }
  return { gold, wood };
}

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
    this.hiResTiles = [];       // [{ img, minX, minY, maxX, maxY, season }]
    this.loadedSeasons = new Set();
    this.loadingSeasons = new Set();
    this.activeMapSeason = 'spring';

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
    this.bursts = [];
    this.projectiles = [];
    this.slashes = [];
    this.corpses = [];
    this.floatTexts = [];
    this._lastSfxTs = {};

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
  }

  preload() {
    // 1) 8K 3D Blender Cycles kıtasının hızlı genel bakış katmanlarını hemen yükle (<100ms!)
    const c3d = store.continent3d;
    if (c3d?.seasons) {
      for (const [sName, sMeta] of Object.entries(c3d.seasons)) {
        if (sMeta?.overview) this.load.image(`cont3d_ov_${sName}`, sMeta.overview);
      }
    }

    const M = store.manifest;
    if (!M) return;

    // 2) 4D Torus Dikişsiz Sonsuz Okyanus & Buz Dokuları
    const B4 = M.biomes || {};
    this.load.image('ocean_deep', B4.ocean_deep?.file || 'assets/biomes/ocean_deep.webp');
    this.load.image('ocean_caustics', B4.ocean_caustics?.file || 'assets/biomes/ocean_caustics.webp');
    this.load.image('ice_frozen', B4.ice_frozen?.file || 'assets/biomes/ice_frozen.webp');

    // 3) Yeni Blender 5.3 Blitz Yapıları & 16 Kare Animasyonlu Odak Objeleri
    const BS = M.blitz_structures || {};
    for (const k of ['c_lumber', 'outpost_frontier', 'scout_tower_1', 'scout_tower_2', 'scout_tower_3', 'scout_tower_4', 'scout_tower_5']) {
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

    // 2) Şeffaf Okyanuslu 8K 3D Blender Cycles kıta ana görseli
    const initOv = this._resolveOverviewKey('spring');
    if (initOv) {
      this.overviewImg = this.add.image(0, 0, initOv).setOrigin(0, 0).setDisplaySize(this.tacticalW, this.tacticalH).setDepth(2);
    }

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
      fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: '20px', fontStyle: '800',
      color: '#ffecb2', backgroundColor: 'rgba(9, 20, 32, 0.88)', padding: { x: 10, y: 4 },
    }).setOrigin(0.5, 1).setDepth(8650).setVisible(false);

    this.overlayGfx = this.add.graphics().setDepth(9100);
    this.strategicBorderGfx = this.add.graphics().setDepth(9200);
    this.pulseGfx = this.add.graphics().setDepth(9300);

    // 4) HANEDAN KRALLIK SANCAK PLAKALARI (Solunda krallık kalkan arması + koyu arduvaz taş plaka + altın çerçeve)
    for (let i = 0; i < 8; i++) {
      const cont = this.add.container(0, 0).setDepth(9400).setVisible(false);
      const bg = this.add.graphics();
      const txt = this.add.text(10, 0, '', {
        fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: '22px', fontStyle: '800',
        color: '#f8efd8',
      }).setOrigin(0, 0.5);
      cont.add([bg, txt]);
      this.slotLabels.push({ cont, bg, txt, lastKey: '' });
    }

    this._bindInputs();
    this._bindResize();

    // 8K yüksek çözünürlüklü 4×3 karoları hemen arka planda yükle
    this._ensureSeasonTiles('spring');

    if (store.continent) this.loadContinent(store.continent);
    this.syncState();
    store.scene = this;
  }

  _resolveMapSeason(season) {
    const c3d = store.continent3d?.seasons;
    if (!c3d) return 'spring';
    if (c3d[season]) return season;
    if (season === 'summer' && c3d.spring) return 'spring';
    if (c3d.spring) return 'spring';
    return Object.keys(c3d)[0] || 'spring';
  }

  _resolveOverviewKey(season) {
    const ms = this._resolveMapSeason(season);
    const k = `cont3d_ov_${ms}`;
    return this.textures.exists(k) ? k : null;
  }

  _ensureSeasonTiles(season) {
    const ms = this._resolveMapSeason(season);
    const sMeta = store.continent3d?.seasons?.[ms];
    if (!sMeta?.tiles?.length) return;
    if (this.loadedSeasons.has(ms)) {
      this._activateSeasonTiles(ms);
      return;
    }
    if (this.loadingSeasons.has(ms)) return;
    this.loadingSeasons.add(ms);

    let queued = 0;
    for (const t of sMeta.tiles) {
      const key = `cont3d_${ms}_r${t.r}_c${t.c}`;
      if (!this.textures.exists(key)) {
        this.load.image(key, t.file);
        queued++;
      }
    }
    if (queued === 0) {
      this.loadingSeasons.delete(ms);
      this.loadedSeasons.add(ms);
      this._activateSeasonTiles(ms);
      return;
    }
    this.load.once('complete', () => {
      this.loadingSeasons.delete(ms);
      this.loadedSeasons.add(ms);
      if (this._resolveMapSeason(store.season || 'spring') === ms) {
        this._activateSeasonTiles(ms);
      }
    });
    this.load.start();
  }

  _activateSeasonTiles(ms) {
    const sMeta = store.continent3d?.seasons?.[ms];
    if (!sMeta?.tiles?.length) return;
    this.activeMapSeason = ms;

    const ovKey = `cont3d_ov_${ms}`;
    if (this.overviewImg && this.textures.exists(ovKey)) {
      this.overviewImg.setTexture(ovKey).setDisplaySize(this.tacticalW, this.tacticalH);
    }

    for (const t of this.hiResTiles) t.img.destroy();
    this.hiResTiles = [];

    for (const t of sMeta.tiles) {
      const key = `cont3d_${ms}_r${t.r}_c${t.c}`;
      if (!this.textures.exists(key)) continue;
      const wx = (t.x / sMeta.fullW) * this.tacticalW;
      const wy = (t.y / sMeta.fullH) * this.tacticalH;
      const ww = (t.w / sMeta.fullW) * this.tacticalW;
      const wh = (t.h / sMeta.fullH) * this.tacticalH;
      // 1.5px mikro örtüşme: zoom geçişlerinde alt-piksel beyaz dikiş riskini sıfırlar!
      const img = this.add.image(wx, wy, key).setOrigin(0, 0).setDisplaySize(ww + 1.5, wh + 1.5).setDepth(3);
      this.hiResTiles.push({ img, minX: wx, minY: wy, maxX: wx + ww, maxY: wy + wh, season: ms });
    }
    this._updateLodVisibility();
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

  _buildTorchGlowTexture() {
    if (this.textures.exists('torch_glow')) return;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 224, 140, 0.95)');
    g.addColorStop(0.32, 'rgba(255, 146, 48, 0.45)');
    g.addColorStop(0.7, 'rgba(220, 88, 22, 0.14)');
    g.addColorStop(1, 'rgba(220, 88, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.textures.addCanvas('torch_glow', c);
  }

  _buildAtmosphereTextures() {
    // 1) Çok yumuşak organik bulut gölgesi (NORMAL blend ile sıfır siyah-kutu artefaktı!)
    if (!this.textures.exists('cloud_shadow_soft')) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 512;
      const ctx = c.getContext('2d');
      const lobes = [
        [235, 255, 165, 0.55], [315, 235, 138, 0.48], [185, 215, 124, 0.42],
        [275, 295, 142, 0.46], [150, 275, 108, 0.34], [355, 275, 112, 0.32],
      ];
      for (const [lx, ly, lr, la] of lobes) {
        const g = ctx.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr);
        g.addColorStop(0, `rgba(7, 16, 28, ${la})`);
        g.addColorStop(0.55, `rgba(7, 16, 28, ${la * 0.42})`);
        g.addColorStop(1, 'rgba(7, 16, 28, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.fill();
      }
      this.textures.addCanvas('cloud_shadow_soft', c);
    }

    // 2) Sağ-üstten sol-alta sıcak kuzey altın saat güneş yıkaması
    if (!this.textures.exists('warm_sun_wash')) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(256, 0, 0, 256);
      g.addColorStop(0, 'rgba(255, 224, 158, 0.22)');
      g.addColorStop(0.42, 'rgba(255, 210, 130, 0.05)');
      g.addColorStop(1, 'rgba(28, 56, 92, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      this.textures.addCanvas('warm_sun_wash', c);
    }
  }

  _initLivingAtmosphere() {
    // 4 adet yavaş süzülen yarı saydam bulut gölgesi (haritaya 3D derinlik katar!)
    this.cloudShadows = [];
    for (let i = 0; i < 4; i++) {
      const spr = this.add.image(
        (i / 4) * this.tacticalW + 800,
        ((i * 0.37) % 1) * this.tacticalH * 0.8 + this.tacticalH * 0.1,
        'cloud_shadow_soft'
      )
        .setDepth(4820)
        .setAlpha(0.15 + (i % 2) * 0.03)
        .setScale(7.5 + (i % 3) * 2.4, 5.2 + (i % 2) * 1.8);
      this.cloudShadows.push({ spr, vx: 36 + i * 11, vy: 12 + (i % 2) * 6 });
    }

    // Sıcak güneş aydınlatması (ekran kilitli, kamera zoom'una göre ters ölçekli)
    const vw = Math.max(320, this.scale.width);
    const vh = Math.max(400, this.scale.height);
    if (this.textures.exists('warm_sun_wash')) {
      this.sunWashImg = this.add.image(vw / 2, vh / 2, 'warm_sun_wash')
        .setDisplaySize(vw + 8, vh + 8).setOrigin(0.5, 0.5).setScrollFactor(0)
        .setBlendMode(Phaser.BlendModes.SCREEN).setAlpha(0.55).setDepth(4830);
    }

    // Mevsim partikülleri & 3 süzülen martı silüeti için hafif object-pooled grafik katmanı
    this.atmoGfx = this.add.graphics().setDepth(4860);
    this.atmoParticles = [];
    for (let i = 0; i < 28; i++) {
      this.atmoParticles.push({
        rx: Math.random(), ry: Math.random(),
        vx: 0.008 + Math.random() * 0.014,
        vy: 0.004 + Math.random() * 0.012,
        phase: Math.random() * Math.PI * 2,
        size: 1.8 + Math.random() * 2.2,
      });
    }
    this.seabirds = [
      { cx: 0.16, cy: 0.16, rx: 0.12, ry: 0.08, speed: 0.16, phase: 0.4, wingPh: 0.0 },
      { cx: 0.84, cy: 0.22, rx: 0.11, ry: 0.09, speed: -0.14, phase: 2.3, wingPh: 2.1 },
      { cx: 0.78, cy: 0.84, rx: 0.13, ry: 0.07, speed: 0.13, phase: 4.1, wingPh: 4.4 },
    ];
  }

  _populateLivingLandmarks(continent) {
    for (const l of this.landmarkSprites) l.destroy();
    this.landmarkSprites = [];
    this._coastEdgePaths = [];
    this._lakeCenters = [];
    if (!continent) return;

    for (const e of continent.edges || []) {
      if (e.zoneB === -1 && e.path?.length > 1) {
        this._coastEdgePaths.push(e.path.map(([x, y]) => [x * WORLD_SCALE, y * WORLD_SCALE]));
      }
    }
    const profile = this.power?.profile || 'balanced';
    for (const z of continent.zones || []) {
      const wx = z.cx * WORLD_SCALE;
      const wy = z.cy * WORLD_SCALE;
      if (z.biome === 'lake_fish') {
        this._lakeCenters.push({ wx, wy, phase: (z.id * 1.73) % 6.28 });
      }
      // Bereketli tarlalarda dönen 3D Cycles yel değirmeni (merkezdeki %60 çayırı açık bırakarak kenar odakta!)
      if (z.biome === 'fertile' && !z.isSpawn && this.textures.exists('anim_fertile_mill')) {
        const sp = this.add.sprite(wx + 190, wy - 140, 'anim_fertile_mill', 0)
          .setOrigin(0.5, 0.72).setScale(0.72).setDepth(45);
        if (profile !== 'eco' && this.anims.exists('spin_mill')) sp.play('spin_mill');
        this.landmarkSprites.push(sp);
      }
    }
  }

  _syncOceanAndAtmosphere(time, dtSec) {
    const cam = this.cameras.main;
    const z = Math.max(0.015, cam.zoom);
    const vw = Math.max(320, this.scale.width);
    const vh = Math.max(400, this.scale.height);
    const invZ = 1 / z;
    const tSec = time * 0.001;
    const isWinter = (store.season === 'winter');

    // 1) Sonsuz 2 katmanlı 4D okyanus — kamera zoom'undan bağımsız %100 viewport kaplar!
    const ts = Phaser.Math.Clamp(z * 2.85, 0.28, 1.85);
    const worldCx = cam.scrollX + cam.width * 0.5;
    const worldCy = cam.scrollY + cam.height * 0.5;
    if (this.oceanDeepTile) {
      this.oceanDeepTile
        .setPosition(vw / 2, vh / 2)
        .setSize(vw + 16, vh + 16)
        .setScale(invZ)
        .setTileScale(ts, ts);
      this.oceanDeepTile.tilePositionX = (worldCx * z) / ts + tSec * 14;
      this.oceanDeepTile.tilePositionY = (worldCy * z) / ts + tSec * 7;
      this.oceanDeepTile.setTint(isWinter ? 0xaec8dc : 0xffffff);
    }
    if (this.oceanCausticsTile) {
      this.oceanCausticsTile
        .setPosition(vw / 2, vh / 2)
        .setSize(vw + 16, vh + 16)
        .setScale(invZ)
        .setTileScale(ts * 0.92, ts * 0.92)
        .setAlpha(isWinter ? 0.06 : 0.14 + 0.03 * Math.sin(tSec * 0.9));
      this.oceanCausticsTile.tilePositionX = (worldCx * z) / (ts * 0.92) - tSec * 19;
      this.oceanCausticsTile.tilePositionY = (worldCy * z) / (ts * 0.92) + tSec * 12;
    }
    if (this.sunWashImg) {
      this.sunWashImg
        .setPosition(vw / 2, vh / 2)
        .setDisplaySize(vw + 12, vh + 12)
        .setScale(invZ * ((vw + 12) / 256), invZ * ((vh + 12) / 256))
        .setAlpha(isWinter ? 0.20 : 0.48);
    }

    // 2) Nefes alan kıyı köpüğü & canlı iç göl parıltısı / halkaları
    const wg = this.waterFxGfx;
    if (wg) {
      wg.clear();
      const surfWave = 0.5 + 0.5 * Math.sin(tSec * 1.55);
      const surfAlpha = isWinter ? 0.07 : (0.10 + surfWave * 0.14);
      const surfWidth = (isWinter ? 18 : (22 + surfWave * 16));
      wg.lineStyle(surfWidth, isWinter ? 0xdbeeff : 0xb8f0fa, surfAlpha);
      for (let i = 0; i < this._coastEdgePaths.length; i++) {
        const path = this._coastEdgePaths[i];
        wg.beginPath();
        for (let k = 0; k < path.length; k++) {
          if (k === 0) wg.moveTo(path[k][0], path[k][1]);
          else wg.lineTo(path[k][0], path[k][1]);
        }
        wg.strokePath();
      }
      // İç göller: İlkbahar/Yaz/Sonbahar canlı parıltı + genişleyen su halkaları; Kış donmuş buz parıltısı
      for (let i = 0; i < this._lakeCenters.length; i++) {
        const lk = this._lakeCenters[i];
        if (!isWinter) {
          const rp1 = (tSec * 0.34 + lk.phase) % 1.0;
          const rp2 = (tSec * 0.34 + lk.phase + 0.5) % 1.0;
          wg.lineStyle(8, 0xd8f8ff, (1 - rp1) * 0.36);
          wg.strokeEllipse(lk.wx, lk.wy, 50 + rp1 * 210, 30 + rp1 * 125);
          wg.lineStyle(6, 0xb8ecff, (1 - rp2) * 0.28);
          wg.strokeEllipse(lk.wx + 38, lk.wy - 22, 36 + rp2 * 165, 22 + rp2 * 96);
          // Güneş su parıltısı
          const gl = 0.5 + 0.5 * Math.sin(tSec * 2.4 + lk.phase * 2);
          wg.fillStyle(0xe8fbff, 0.18 + gl * 0.22);
          wg.fillEllipse(lk.wx - 24, lk.wy - 14, 48 + gl * 22, 16);
        } else {
          wg.fillStyle(0xdcf0ff, 0.16);
          wg.fillEllipse(lk.wx, lk.wy, 210, 130);
        }
      }
    }

    // 3) Kayan yumuşak bulut gölgeleri (her profilde çok hafif -> ~0.1ms GPU)
    const profile = this.power?.profile || 'balanced';
    const showClouds = profile !== 'eco';
    for (let i = 0; i < this.cloudShadows.length; i++) {
      const cs = this.cloudShadows[i];
      cs.spr.setVisible(showClouds);
      if (!showClouds) continue;
      cs.spr.x += cs.vx * dtSec;
      cs.spr.y += cs.vy * dtSec;
      if (cs.spr.x > this.tacticalW + 2200) cs.spr.x = -2200;
      if (cs.spr.y > this.tacticalH + 1600) cs.spr.y = -1600;
    }

    // 4) Mevsim partikülleri & 3 süzülen martı (ekran uzayında hafif, object-pooled)
    const ag = this.atmoGfx;
    if (ag) {
      ag.clear();
      const view = cam.worldView;
      const pCount = profile === 'eco' ? 0 : profile === 'balanced' ? 14 : this.atmoParticles.length;
      const season = store.season || 'spring';
      const pCol = season === 'winter' ? 0xf0f8ff : season === 'autumn' ? 0xe07834 : 0xfff2c2;
      const pAlpha = season === 'winter' ? 0.55 : season === 'autumn' ? 0.48 : 0.34;

      for (let i = 0; i < pCount; i++) {
        const pt = this.atmoParticles[i];
        pt.rx = (pt.rx + pt.vx * dtSec) % 1.0;
        pt.ry = (pt.ry + pt.vy * dtSec) % 1.0;
        const px = view.x + pt.rx * view.width;
        const py = view.y + pt.ry * view.height + Math.sin(tSec * 1.8 + pt.phase) * (8 * invZ);
        const r = pt.size * invZ;
        ag.fillStyle(pCol, pAlpha);
        if (season === 'autumn') ag.fillEllipse(px, py, r * 2.2, r * 1.2);
        else ag.fillCircle(px, py, r);
      }

      // Deniz üzerinde yavaşça süzülen 3 zarif martı silüeti
      if (profile !== 'eco') {
        const wingS = Phaser.Math.Clamp(9 * invZ, 5, 110);
        ag.lineStyle(Math.max(1.5 * invZ, 1.5), 0xf6f9fc, 0.72);
        for (let i = 0; i < this.seabirds.length; i++) {
          const sb = this.seabirds[i];
          const ang = tSec * sb.speed + sb.phase;
          const bx = (sb.cx + Math.cos(ang) * sb.rx) * this.tacticalW;
          const by = (sb.cy + Math.sin(ang) * sb.ry) * this.tacticalH;
          if (bx < view.x - 100 || bx > view.right + 100 || by < view.y - 100 || by > view.bottom + 100) continue;
          const flap = Math.sin(tSec * 5.2 + sb.wingPh) * wingS * 0.42;
          ag.beginPath();
          ag.moveTo(bx - wingS, by - flap);
          ag.lineTo(bx, by + wingS * 0.22);
          ag.lineTo(bx + wingS, by - flap);
          ag.strokePath();
        }
      }
    }
  }

  loadContinent(continent, { preserveCamera = false } = {}) {
    if (!continent) return;
    this.tacticalW = continent.worldW * WORLD_SCALE;
    this.tacticalH = continent.worldH * WORLD_SCALE;

    if (this.overviewImg) this.overviewImg.setDisplaySize(this.tacticalW, this.tacticalH);
    this._drawSubtleZoneEdges(continent);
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

  /** Northgard tarzı çok zarif, zoom-uyumlu kesikli haritacı bölge çizgileri (3D araziyi boğmaz!) */
  _drawSubtleZoneEdges(continent, px = 5) {
    const g = this.zoneEdgesGfx;
    if (!g || !continent) return;
    g.clear();
    const dashLen = 8 * px;
    const gapLen = 7 * px;
    g.lineStyle(1.1 * px, 0x0b1620, 0.18);
    for (const e of continent.edges) {
      if (e.zoneB === -1 || !e.path || e.path.length < 2) continue;
      let carry = 0;
      let drawing = true;
      for (let i = 0; i < e.path.length - 1; i++) {
        let x0 = e.path[i][0] * WORLD_SCALE, y0 = e.path[i][1] * WORLD_SCALE;
        const x1 = e.path[i + 1][0] * WORLD_SCALE, y1 = e.path[i + 1][1] * WORLD_SCALE;
        let segLen = Math.hypot(x1 - x0, y1 - y0);
        if (segLen < 1e-3) continue;
        const ux = (x1 - x0) / segLen, uy = (y1 - y0) / segLen;
        while (segLen > 0) {
          const target = (drawing ? dashLen : gapLen) - carry;
          const step = Math.min(segLen, target);
          const nx = x0 + ux * step, ny = y0 + uy * step;
          if (drawing) {
            g.beginPath(); g.moveTo(x0, y0); g.lineTo(nx, ny); g.strokePath();
          }
          x0 = nx; y0 = ny; segLen -= step; carry += step;
          if (carry >= (drawing ? dashLen : gapLen) - 1e-3) {
            carry = 0; drawing = !drawing;
          }
        }
      }
    }
  }

  syncState() {
    if (!store.continent) return;
    const wantMs = this._resolveMapSeason(store.season || 'spring');
    if (wantMs !== this.activeMapSeason) {
      const ovKey = `cont3d_ov_${wantMs}`;
      if (this.overviewImg && this.textures.exists(ovKey)) {
        this.overviewImg.setTexture(ovKey).setDisplaySize(this.tacticalW, this.tacticalH);
      }
      this._ensureSeasonTiles(wantMs);
    }
    this.redrawBorders(false);
    this._syncSlotLabels();
    this._syncStructures();
    this._syncUnits();
    this._updateLodVisibility();
  }

  onToolChanged(tool) {
    this.cancelEdit();
    if (tool > 0 && store.mode === 'playing') this.showGrid(true);
    else { this.showGrid(false); this._clearGhost(); }
  }

  showGrid(on) {
    this.gridVisible = !!on;
    if (!this.gridGfx) return;
    if (!on) { this.gridGfx.clear().setVisible(false); return; }
    this._redrawGrid();
  }

  _redrawGrid() {
    const g = this.gridGfx;
    if (!g || !this.gridVisible || store.mode !== 'playing' || !store.continent) return;
    const cam = this.cameras.main;
    if (cam.zoom < 0.28) { g.clear().setVisible(false); return; }
    g.clear().setVisible(true);

    const view = cam.worldView;
    const corners = [
      this.toGridF(view.x - 100, view.y - 100),
      this.toGridF(view.right + 100, view.y - 100),
      this.toGridF(view.x - 100, view.bottom + 100),
      this.toGridF(view.right + 100, view.bottom + 100),
    ];
    const minGx = Math.floor(Math.min(...corners.map((c) => c.x)));
    const maxGx = Math.ceil(Math.max(...corners.map((c) => c.x)));
    const minGy = Math.floor(Math.min(...corners.map((c) => c.y)));
    const maxGy = Math.ceil(Math.max(...corners.map((c) => c.y)));

    const isOutpost = store.tool === 17;
    const myId = store.myPlayerId;
    const zones = store.continent.zones;

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gy = minGy; gy <= maxGy; gy++) {
        const p = iso(gx, gy);
        if (p.x < view.x - 60 || p.x > view.right + 60 || p.y < view.y - 60 || p.y > view.bottom + 60) continue;
        const zid = this.hitTestZone(p.x, p.y);
        if (zid < 0) continue;
        const owner = store.zoneOwners[zid];
        let show = owner === myId;
        let col = 0xffffff, alpha = 0.24;
        if (isOutpost) {
          const z = zones[zid];
          show = owner === null && z.neighbors.some((n) => store.zoneOwners[n] === myId);
          col = 0x5eead4; alpha = 0.34;
        }
        if (!show) continue;
        const occ = this.allOcc.has(ckey(gx, gy));
        g.lineStyle(1.5, occ ? 0xff7058 : col, occ ? 0.16 : alpha);
        const pts = [[gx - 0.5, gy - 0.5], [gx + 0.5, gy - 0.5], [gx + 0.5, gy + 0.5], [gx - 0.5, gy + 0.5]].map(([u, v]) => iso(u, v));
        g.strokePoints(pts, true);
      }
    }
  }

  _placeIsoSprite(name, gx, gy, depth, alpha = 1, tint = null) {
    const M = store.manifest?.sprites;
    const s = M?.[name];
    if (!s || !this.textures.exists(name)) return null;
    const p = iso(gx, gy);
    const img = this.add.image(p.x, p.y, name)
      .setOrigin(s.ax / s.w, s.ay / s.h)
      .setScale(1 / (s.k || 2))
      .setDepth(depth)
      .setAlpha(alpha);
    if (tint !== null) img.setTint(tint);
    return img;
  }

  _composeStructures(cellsMap, { onlyKeys = null, depthBase = 1000, alpha = 1, tint = null, collectHits = false } = {}) {
    const B = store.manifest?.barriers;
    const C = store.manifest?.camps;
    const objs = [];
    const hits = [];

    for (const [k, c] of cellsMap.entries()) {
      if (onlyKeys && !onlyKeys.has(k)) continue;
      const [gx, gy] = k.split(',').map(Number);
      const d = depthBase + (gx + gy) * 10;

      if (c.code === 99) {
        const tk = `tower_${c.team}_${Math.min(5, Math.max(1, c.level || 1))}`;
        const img = this._placeIsoSprite(tk, gx, gy, d + 2, alpha, tint);
        if (img) { objs.push(img); if (collectHits) hits.push({ img, gx, gy, structId: c.structId }); }
        continue;
      }

      if (isCamp(c.code)) {
        const kind = CAMP_KIND[c.code];
        if (c.code === 16 && this.textures.exists('bs_c_lumber')) {
          const p = iso(gx, gy);
          const img = this.add.image(p.x, p.y + 8, 'bs_c_lumber').setOrigin(0.5, 0.68).setScale(0.32).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 17 && this.textures.exists('bs_outpost_frontier')) {
          const p = iso(gx, gy);
          const img = this.add.image(p.x, p.y + 8, 'bs_outpost_frontier').setOrigin(0.5, 0.68).setScale(0.32).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 15 && this.textures.exists(`bs_scout_tower_${Math.min(5, Math.max(1, c.level || 1))}`)) {
          const p = iso(gx, gy);
          const sk = `bs_scout_tower_${Math.min(5, Math.max(1, c.level || 1))}`;
          const img = this.add.image(p.x, p.y + 8, sk).setOrigin(0.5, 0.72).setScale(0.33).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 16) {
          const p = iso(gx, gy);
          const cont = this.add.container(p.x, p.y).setDepth(d + 2).setAlpha(alpha);
          const addPart = (sk, ox, oy, sc) => {
            if (!this.textures.exists(sk)) return;
            const im = this.add.image(ox, oy, sk).setScale(sc);
            if (tint !== null) im.setTint(tint);
            cont.add(im);
          };
          addPart('pine_grove_10', -28, -24, 0.36);
          addPart('weapon_rack_7', 8, -4, 0.52);
          addPart('crate_0', 26, 14, 0.54);
          addPart('barrel_3', -20, 16, 0.54);
          objs.push(cont);
          if (collectHits) hits.push({ img: cont, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 17) {
          const p = iso(gx, gy);
          const cont = this.add.container(p.x, p.y).setDepth(d + 2).setAlpha(alpha);
          const bKey = c.team === 'blue' ? 'ui_banner_blue' : 'ui_banner_red';
          if (this.textures.exists('b_wood_post')) {
            const post = this.add.image(0, 8, 'b_wood_post').setOrigin(0.5, 0.85).setScale(0.55);
            if (tint !== null) post.setTint(tint);
            cont.add(post);
          }
          if (this.textures.exists(bKey)) {
            const ban = this.add.image(0, -34, bKey).setOrigin(0.5, 0.72).setScale(0.54);
            if (tint !== null) ban.setTint(tint);
            cont.add(ban);
          }
          objs.push(cont);
          if (collectHits) hits.push({ img: cont, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (C?.[kind]?.[c.team]) {
          const img = this._placeIsoSprite(C[kind][c.team], gx, gy, d + 2, alpha, tint);
          if (img) { objs.push(img); if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId }); }
        }
        continue;
      }

      const mat = c.code === 1 ? 'wood' : 'stone';
      const wallDef = B?.walls?.[mat];
      if (wallDef) {
        for (const [arm, [dx, dy, dd]] of Object.entries(ARMS)) {
          const nb = cellsMap.get(ckey(gx + dx, gy + dy));
          if (nb && nb.ownerId === c.ownerId && nb.code >= 1 && nb.code <= 6) {
            const armImg = this._placeIsoSprite(wallDef.arms[arm], gx, gy, d + dd * 10, alpha, tint);
            if (armImg) objs.push(armImg);
          }
        }
      }
      if (c.code <= 2 && wallDef) {
        const post = this._placeIsoSprite(wallDef.post, gx, gy, d, alpha, tint);
        if (post) { objs.push(post); if (collectHits) hits.push({ img: post, gx, gy, structId: c.structId }); }
      } else {
        const tDef = B?.towers?.[TIER_KIND[c.code]];
        const tk = tDef?.[c.team];
        if (tk) {
          const img = this._placeIsoSprite(tk, gx, gy, d + 1, alpha, tint);
          if (img) { objs.push(img); if (collectHits) hits.push({ img, gx, gy, structId: c.structId }); }
        }
      }
    }
    return { objs, hits };
  }

  _syncStructures() {
    const structs = store.structures || [];
    const sig = structs.map((s) => `${s.id}:${s.code}:${s.level}:${s.gx},${s.gy}:${s.ownerId}`).join('|');
    if (sig === this._lastStructSig) return;
    this._lastStructSig = sig;

    for (const o of this.structObjs) o.destroy();
    this.structObjs = [];
    for (const b of this.structBadges) b.destroy();
    this.structBadges = [];
    for (const w of this.structWorkers) w.destroy();
    this.structWorkers = [];
    this.torchGlows = [];
    this.allOcc.clear();
    this.ownOcc.clear();
    this.ownHits = [];

    const cellsMap = new Map();
    const myId = store.myPlayerId;

    for (const st of structs) {
      const isMe = st.ownerId === myId;
      const team = isMe ? 'blue' : 'red';
      const owner = store.players[st.ownerId];
      const rec = { gx: st.gx, gy: st.gy, code: st.code, level: st.level, structId: st.id, ownerId: st.ownerId, zoneId: st.zoneId };

      if (st.code === 99) {
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const k = ckey(st.gx + dx, st.gy + dy);
          this.allOcc.set(k, rec);
          if (isMe) this.ownOcc.set(k, rec);
        }
        cellsMap.set(ckey(st.gx, st.gy), { code: 99, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color });
      } else if (isCamp(st.code)) {
        for (const [cx, cy] of campCells(st.gx, st.gy)) {
          const k = ckey(cx, cy);
          this.allOcc.set(k, rec);
          if (isMe) this.ownOcc.set(k, rec);
        }
        cellsMap.set(ckey(st.gx + 0.5, st.gy + 0.5), { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color });
      } else {
        const k = ckey(st.gx, st.gy);
        this.allOcc.set(k, rec);
        if (isMe) this.ownOcc.set(k, rec);
        cellsMap.set(k, { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color });
      }

      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const baseD = 1000 + ((isCamp(st.code) ? st.gx + st.gy + 1 : st.gx + st.gy) * 10);

      if ((st.code === 99 || st.code === 4) && this.textures.exists('torch_glow')) {
        const pts = st.code === 99 ? [[-48, -28], [46, -24], [0, -108]] : [[0, -68]];
        for (const [tx, ty] of pts) {
          const tg = this.add.image(p.x + tx, p.y + ty, 'torch_glow')
            .setBlendMode(Phaser.BlendModes.ADD).setScale(st.code === 99 ? 1.12 : 0.82).setAlpha(0.72).setDepth(baseD + 4);
          this.structObjs.push(tg);
          this.torchGlows.push({ spr: tg, baseScale: tg.scale, phase: Math.random() * 10 });
        }
      }

      if ((st.code === 13 || st.code === 14 || st.code === 16) && store.manifest?.units) {
        const uKey = `${st.code === 14 ? 'cook' : 'miner'}_${team}`;
        const um = store.manifest.units[uKey];
        if (um && this.textures.exists('u_' + uKey)) {
          const wp = iso(st.gx + 1.05, st.gy + 0.95);
          const worker = this.add.sprite(wp.x, wp.y, 'u_' + uKey, UnitArt.firstFrame(uKey))
            .setOrigin(um.ax / um.fw, um.ay / um.fh).setScale(1 / (um.k || 1.8)).setDepth(baseD + 5);
          if (st.code === 16) worker.setTint(0xe8d0a8);
          const animKey = UnitArt.key(uKey, 'work', 'front') || UnitArt.key(uKey, 'idle', 'front');
          if (animKey) worker.play(animKey);
          this.structWorkers.push(worker);
        }
      }
    }

    const res = this._composeStructures(cellsMap, { depthBase: 1000, alpha: 1, collectHits: true });
    this.structObjs.push(...res.objs);
    this.allHits = res.hits;
    this.ownHits = res.hits.filter((h) => !!this.ownOcc.get(ckey(h.gx, h.gy)));
    this._cellsCache = cellsMap;
    if (this.gridVisible) this._redrawGrid();
    this.syncDemolishVisuals();
  }

  _clearGhost() {
    for (const o of this.ghostObjs) o.destroy();
    this.ghostObjs = [];
    this.ghostCostText?.setVisible(false);
  }

  _drawWallGhost(cells, tier) {
    this._clearGhost();
    const me = store.players[store.myPlayerId];
    if (!me) return [];
    const cost = cellCost(tier);
    let remG = me.gold, remW = me.wood;

    const all = new Map(this._cellsCache || []);
    const okSet = new Set();
    const badSet = new Set();
    const validList = [];

    for (const [gx, gy] of cells) {
      const k = ckey(gx, gy);
      if (this.allOcc.has(k)) continue;
      const zid = this.zoneAtGrid(gx, gy);
      const inMine = zid >= 0 && store.zoneOwners[zid] === store.myPlayerId;
      const good = inMine && remG >= cost.gold && remW >= cost.wood;
      if (good) { remG -= cost.gold; remW -= cost.wood; validList.push([gx, gy]); }
      all.set(k, { code: tier, team: 'blue', ownerId: store.myPlayerId });
      (good ? okSet : badSet).add(k);
    }

    const dg = this.add.graphics().setDepth(4990);
    for (const k of okSet) {
      const [x, y] = k.split(',').map(Number);
      dg.fillStyle(0x5eead4, 0.28);
      dg.fillPoints([[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x + 0.5, y + 0.5], [x - 0.5, y + 0.5]].map(([u, v]) => iso(u, v)), true);
    }
    for (const k of badSet) {
      const [x, y] = k.split(',').map(Number);
      dg.fillStyle(0xef4444, 0.30);
      dg.fillPoints([[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x + 0.5, y + 0.5], [x - 0.5, y + 0.5]].map(([u, v]) => iso(u, v)), true);
    }
    this.ghostObjs.push(dg);

    this.ghostObjs.push(...this._composeStructures(all, { onlyKeys: okSet, depthBase: 5000, alpha: 0.78, tint: 0xb8ffb0 }).objs);
    this.ghostObjs.push(...this._composeStructures(all, { onlyKeys: badSet, depthBase: 5000, alpha: 0.60, tint: 0xff6a5a }).objs);

    if (cells.length > 0 && this.ghostCostText) {
      const last = cells[cells.length - 1];
      const lp = iso(last[0], last[1]);
      const n = validList.length;
      this.ghostCostText.setText(n > 0 ? `${n}× · ${n * cost.gold}A ${n * cost.wood}O` : 'Geçersiz')
        .setColor(n > 0 ? '#a7f3d0' : '#fca5a5').setPosition(lp.x, lp.y - 84).setVisible(true);
    }
    return validList;
  }

  _canPlaceCamp(ax, ay, code) {
    const me = store.players[store.myPlayerId];
    if (!me) return false;
    const cost = cellCost(code);
    if (me.gold < cost.gold || me.wood < cost.wood) return false;
    const cells = campCells(ax, ay);
    if (cells.some(([cx, cy]) => this.allOcc.has(ckey(cx, cy)))) return false;

    const cz = this.zoneAtGrid(ax + 0.5, ay + 0.5);
    if (cz < 0) return false;
    if (code === 17) {
      if (store.zoneOwners[cz] !== null) return false;
      const z = store.continent.zones[cz];
      if (z.isSpawn && store.peaceLeft > 0) return false;
      return z.neighbors.some((n) => store.zoneOwners[n] === me.id);
    }
    const maxP = store.config?.camps?.[code]?.maxPerZone || 2;
    const have = store.structures.filter((s) => s.ownerId === me.id && s.zoneId === cz && s.code === code).length;
    if (have >= maxP) return false;
    return cells.every(([cx, cy]) => {
      const zid = this.zoneAtGrid(cx, cy);
      return zid >= 0 && store.zoneOwners[zid] === me.id;
    });
  }

  _drawCampGhost(ax, ay, code) {
    this._clearGhost();
    const good = this._canPlaceCamp(ax, ay, code);
    const m = new Map([[ckey(ax + 0.5, ay + 0.5), { code, team: 'blue', ownerId: store.myPlayerId }]]);
    this.ghostObjs.push(...this._composeStructures(m, { depthBase: 5000, alpha: good ? 0.82 : 0.56, tint: good ? 0xc8ffc0 : 0xff6a5a }).objs);

    const g = this.add.graphics().setDepth(4990);
    g.fillStyle(good ? 0x5eead4 : 0xef4444, 0.28);
    g.lineStyle(3, good ? 0x5eead4 : 0xef4444, 0.9);
    const pts = [[ax - 0.5, ay - 0.5], [ax + 1.5, ay - 0.5], [ax + 1.5, ay + 1.5], [ax - 0.5, ay + 1.5]].map(([u, v]) => iso(u, v));
    g.fillPoints(pts, true);
    g.strokePoints(pts, true);
    this.ghostObjs.push(g);

    if (this.ghostCostText) {
      const cp = iso(ax + 0.5, ay + 0.5);
      const c = cellCost(code);
      this.ghostCostText.setText(good ? `${c.gold}A · ${c.wood}O` : 'Uygun değil')
        .setColor(good ? '#a7f3d0' : '#fca5a5').setPosition(cp.x, cp.y - 118).setVisible(true);
    }
    return good;
  }

  _markRemove(gx, gy) {
    this._clearGhost();
    const o = this.ownOcc.get(ckey(gx, gy));
    if (!o || o.code === 99 || o.code === 17) return false;
    const k = isCamp(o.code) ? ckey(o.gx + 0.5, o.gy + 0.5) : ckey(o.gx, o.gy);
    const m = new Map([[k, { code: o.code, team: 'blue', ownerId: store.myPlayerId }]]);
    this.ghostObjs.push(...this._composeStructures(m, { depthBase: 5000, alpha: 0.92, tint: 0xff4538 }).objs);
    const p = isCamp(o.code) ? iso(o.gx + 0.5, o.gy + 0.5) : iso(o.gx, o.gy);
    const rf = store.structRefund(o);
    this.ghostCostText?.setText(`♻ Kaldır (+${rf.gold}A · +${rf.wood}O)`).setColor('#fecaca').setPosition(p.x, p.y - 110).setVisible(true);
    return true;
  }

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
  }

  _isTouchPtr(p) {
    return p?.pointerType === 'touch' || (!!window.__IS_MOBILE_APP__ && p?.pointerType !== 'mouse');
  }

  _editWorldPt(p) {
    const cam = this.cameras.main;
    const touch = this._isTouchPtr(p);
    const liftY = touch ? 64 : 0;
    const w = cam.getWorldPoint(p.x, Math.max(24, p.y - liftY));
    if (touch) {
      const f = cam.getWorldPoint(p.x, p.y);
      this.tetherG.clear().setVisible(true);
      this.tetherG.lineStyle(2 / cam.zoom, 0xf2cf78, 0.45).lineBetween(f.x, f.y, w.x, w.y);
      this.tetherG.fillStyle(0xf2cf78, 0.55).fillCircle(f.x, f.y, 6 / cam.zoom);
      this.tetherG.lineStyle(1.8 / cam.zoom, 0xfff4d0, 0.75).strokeCircle(f.x, f.y, 12 / cam.zoom);
    } else {
      this.tetherG.clear().setVisible(false);
    }
    return w;
  }

  _clearHold() {
    this.holdState = null;
    this.holdRing?.clear().setVisible(false);
  }

  startEdit(p, tool = 0) {
    if (store.mode !== 'playing' || this.cameras.main.zoom < 0.28) return false;
    const w = tool ? this._editWorldPt(p) : this.cameras.main.getWorldPoint(p.x, p.y);

    if (isCamp(tool)) {
      const a = this.campAnchor(w.x, w.y);
      this.edit = { mode: 'camp', code: tool, at: a, ok: false };
      this.showGrid(true);
      this.edit.ok = this._drawCampGhost(a.x, a.y, tool);
      return true;
    }

    if (!tool) {
      const hit = this.pickOwn(w.x, w.y);
      if (hit && hit.rec.code !== 99 && hit.rec.code !== 17) {
        this.edit = { mode: 'remove', cell: { x: hit.x, y: hit.y } };
        this._markRemove(hit.x, hit.y);
        return true;
      }
      return false;
    }

    const c = this.toGrid(w.x, w.y);
    if (this.ownOcc.has(ckey(c.x, c.y))) {
      this.tetherG.clear().setVisible(false);
      return false;
    }
    const zid = this.zoneAtGrid(c.x, c.y);
    if (zid < 0 || store.zoneOwners[zid] !== store.myPlayerId) {
      this.tetherG.clear().setVisible(false);
      return false;
    }
    this.edit = { mode: 'draw', tier: tool, start: c, end: c, cells: [] };
    this.showGrid(true);
    this.edit.cells = this._drawWallGhost(lineOrRect(c, c), tool);
    return true;
  }

  moveEdit(p) {
    const e = this.edit;
    if (!e) return;
    const w = e.mode === 'remove' ? this.cameras.main.getWorldPoint(p.x, p.y) : this._editWorldPt(p);

    if (e.mode === 'remove') {
      const back = this.pickOwn(w.x, w.y);
      if (!back || back.x !== e.cell.x || back.y !== e.cell.y) this.cancelEdit();
      return;
    }
    if (e.mode === 'camp') {
      const a = this.campAnchor(w.x, w.y);
      if (a.x === e.at.x && a.y === e.at.y) return;
      e.at = a;
      e.ok = this._drawCampGhost(a.x, a.y, e.code);
      store.haptic?.('light');
      return;
    }
    const c = this.toGrid(w.x, w.y);
    if (c.x === e.end.x && c.y === e.end.y) return;
    e.end = c;
    e.cells = this._drawWallGhost(lineOrRect(e.start, c), e.tier);
    store.haptic?.('light');
  }

  endEdit() {
    const e = this.edit;
    if (!e) return;
    if (e.mode === 'draw' && e.cells.length > 0) {
      store.buildBatch(e.tier, e.cells);
      this.cameras.main.shake(65, 0.0014);
      for (const [gx, gy] of e.cells) {
        const q = iso(gx, gy);
        this.spawnBurst(q.x, q.y - 10, 0xd8b47c, 4);
      }
    } else if (e.mode === 'camp' && e.ok) {
      store.buildCamp(e.code, e.at.x, e.at.y);
      this.cameras.main.shake(90, 0.0020);
      const q = iso(e.at.x + 0.5, e.at.y + 0.5);
      this.spawnBurst(q.x, q.y - 24, 0xffe49c, 12);
    } else if (e.mode === 'remove') {
      store.removeCell(e.cell.x, e.cell.y);
      const q = iso(e.cell.x, e.cell.y);
      this.spawnBurst(q.x, q.y - 20, 0xff8068, 12);
    }
    this.cancelEdit();
  }

  cancelEdit() {
    this.tetherG?.clear().setVisible(false);
    this.edit = null;
    this._clearGhost();
    if (!store.tool) this.showGrid(false);
  }

  /** Profesyonel Northgard kartografik sınır çizimi:
   *  • Her zoom seviyesinde sabit ekran inceliği (~1.7–2.0 px) — orta zoomda asla kalın boru gibi şişmez!
   *  • Okyanus kıyısında kalın siyah çizgi YOK; doğal kayalık sahili bozmayan ince kıyı fısıltısı.
   *  • Kara sınırlarında yumuşak zemin halesi + ince oyuk gölge + zarif hanedan çizgisi + kavşaklarda pirinç/hanedan sınır taşı (◆). */
  redrawBorders(force = false) {
    const c = store.continent;
    if (!c || !this.tacticalBorderGfx) return;
    const z = Math.max(0.022, this.cameras.main?.zoom || 0.04);
    const zoomShifted = !this._lastBorderZoom || Math.abs(Math.log(z / this._lastBorderZoom)) > 0.14;
    const sig = `${store.zoneOwners.join(',')}|${store.contestedZones.join(',')}|${store.leaderId}|${this.hoverZoneId}|${store.mode}`;
    if (!force && !zoomShifted && sig === this._lastBorderSig) return;
    this._lastBorderSig = sig;
    this._lastBorderZoom = z;

    const px = Phaser.Math.Clamp(1 / z, 1.35, 32);
    this._drawSubtleZoneEdges(c, px);

    const g = this.tacticalBorderGfx;
    const sg = this.strategicBorderGfx;
    const ov = this.overlayGfx;
    g.clear(); sg?.clear(); ov?.clear();

    const highlightZone = (gfx, zid, colorInt, alpha) => {
      const zn = c.zones[zid];
      if (!zn) return;
      gfx.fillStyle(colorInt, alpha);
      gfx.beginPath();
      for (let i = 0; i < zn.poly.length; i++) {
        const x = zn.poly[i][0] * WORLD_SCALE, y = zn.poly[i][1] * WORLD_SCALE;
        if (i === 0) gfx.moveTo(x, y); else gfx.lineTo(x, y);
      }
      gfx.closePath(); gfx.fillPath();
    };

    for (const cz of store.contestedZones || []) highlightZone(ov, cz, 0xd97726, 0.28);
    if (this.hoverZoneId >= 0 && store.mode === 'landing') {
      const hz = c.zones[this.hoverZoneId];
      if (hz?.isSpawn && store.slots[hz.spawnSlot] === null) highlightZone(ov, this.hoverZoneId, 0x5eead4, 0.20);
    }

    const ownerOf = (zid) => (zid >= 0 ? store.zoneOwners[zid] || null : null);
    const strokeScaled = (gfx, path) => {
      gfx.beginPath();
      for (let i = 0; i < path.length; i++) {
        const x = path[i][0] * WORLD_SCALE, y = path[i][1] * WORLD_SCALE;
        if (i === 0) gfx.moveTo(x, y); else gfx.lineTo(x, y);
      }
      gfx.strokePath();
    };

    const farWashA = Phaser.Math.Clamp((0.22 - z) / 0.16, 0, 1) * 0.055;

    for (const pid of Object.keys(store.players || {})) {
      const player = store.players[pid];
      if (!player) continue;
      const col = hexToInt(player.color);
      const isMe = pid === store.myPlayerId;
      const isLeader = pid === store.leaderId;
      const borderEdges = c.edges.filter((e) => (ownerOf(e.zoneA) === pid) !== (ownerOf(e.zoneB) === pid));
      if (!borderEdges.length) continue;

      const landEdges = [];
      const coastEdges = [];
      for (const e of borderEdges) {
        if (e.zoneB === -1) coastEdges.push(e);
        else landEdges.push(e);
      }

      // 1) Uzaktan bakışta çok hafif zemin krallık rengi (yakında %0 — saf 8K çayır!)
      if (farWashA > 0.005) {
        for (let zid = 0; zid < c.zones.length; zid++) {
          if (store.zoneOwners[zid] === pid) highlightZone(g, zid, col, farWashA);
        }
      }

      // 2) Okyanus kıyısı: kalın siyah boru YOK — doğal falezleri bozmayan zarif yarı saydam kıyı fısıltısı!
      if (coastEdges.length) {
        g.lineStyle(2.6 * px, col, 0.18);
        for (const e of coastEdges) strokeScaled(g, e.path);
        g.lineStyle(1.15 * px, col, isMe ? 0.56 : 0.40);
        for (const e of coastEdges) strokeScaled(g, e.path);
      }

      // 3) Kara sınırları: ince, profesyonel Northgard boyalı sınır hattı
      if (landEdges.length) {
        // Yumuşak zemin halesi
        g.lineStyle((isMe ? 6.2 : 5.0) * px, col, isMe ? 0.16 : 0.12);
        for (const e of landEdges) strokeScaled(g, e.path);
        // İnce koyu zemin oyuğu (kalın siyah boru değil, ince gölge!)
        g.lineStyle((isMe ? 3.2 : 2.7) * px, 0x08111a, 0.44);
        for (const e of landEdges) strokeScaled(g, e.path);
        // Keskin hanedan sınır hattı
        g.lineStyle((isMe ? 1.95 : 1.55) * px, col, isMe ? 0.92 : 0.82);
        for (const e of landEdges) strokeScaled(g, e.path);
        // Kendi krallığın veya lider için ince pirinç/fildişi iç parıltı teli (üst HUD diliyle uyumlu!)
        if (isMe || isLeader) {
          g.lineStyle(0.75 * px, isLeader ? 0xf2d07b : 0xf4ecd8, 0.42);
          for (const e of landEdges) strokeScaled(g, e.path);
        }

        // 4) Kara sınır köşe taşları (Northgard HUD perçinleriyle uyumlu zarif elmas ◆ işaretleri)
        const seenVerts = new Set();
        const rD = (isMe ? 2.7 : 2.2) * px;
        for (const e of landEdges) {
          if (!e.path?.length) continue;
          for (const pt of [e.path[0], e.path[e.path.length - 1]]) {
            const vk = `${Math.round(pt[0])},${Math.round(pt[1])}`;
            if (seenVerts.has(vk)) continue;
            seenVerts.add(vk);
            const vx = pt[0] * WORLD_SCALE, vy = pt[1] * WORLD_SCALE;
            const dPts = [
              { x: vx, y: vy - rD }, { x: vx + rD, y: vy },
              { x: vx, y: vy + rD }, { x: vx - rD, y: vy },
            ];
            g.fillStyle(0x162330, 0.92);
            g.fillPoints(dPts, true);
            g.lineStyle(0.95 * px, isMe || isLeader ? 0xd8b366 : col, 0.92);
            g.strokePoints(dPts, true);
          }
        }
      }
    }
  }

  _drawNameplate(slotObj, labelText, shieldColorInt, isLeader, isMe, isOpen) {
    const key = `${labelText}|${shieldColorInt}|${isLeader}|${isMe}|${isOpen}`;
    if (slotObj.lastKey === key) return;
    slotObj.lastKey = key;

    slotObj.txt.setText(labelText);
    slotObj.txt.setStyle({ color: isOpen ? '#8bf2d2' : isMe ? '#fce39c' : '#f4ecd8' });
    const tw = Math.max(66, slotObj.txt.width);
    const padL = 36, padR = 14, h = 36;
    const w = padL + tw + padR;
    const ox = -w * 0.5;
    slotObj.txt.setPosition(ox + padL, 0);

    const g = slotObj.bg;
    g.clear();
    // Northgard tarzı keskin köşeli, çift çerçeveli dövme arduvaz taş plaka (yuvarlak web hapı YOK!)
    const c = 5; // 45° keskin pah (chamfer)
    const poly = (dx, dy, inset = 0) => [
      { x: ox + c + inset + dx, y: -h * 0.5 + inset + dy },
      { x: ox + w - c - inset + dx, y: -h * 0.5 + inset + dy },
      { x: ox + w - inset + dx, y: -h * 0.5 + c + inset + dy },
      { x: ox + w - inset + dx, y: h * 0.5 - c - inset + dy },
      { x: ox + w - c - inset + dx, y: h * 0.5 - inset + dy },
      { x: ox + c + inset + dx, y: h * 0.5 - inset + dy },
      { x: ox + inset + dx, y: h * 0.5 - c - inset + dy },
      { x: ox + inset + dx, y: -h * 0.5 + c + inset + dy },
    ];
    // Dış koyu gölge
    g.fillStyle(0x050a11, 0.58);
    g.fillPoints(poly(2, 3, 0), true);
    // Northgard mat arduvaz gövde
    g.fillStyle(isOpen ? 0x162b30 : 0x1b2735, 0.93);
    g.fillPoints(poly(0, 0, 0), true);
    // Dış çelik-arduvaz / pirinç çerçeve
    g.lineStyle(2, isOpen ? 0x67b8b0 : isLeader || isMe ? 0xc9a458 : 0x62788d, 0.92);
    g.strokePoints(poly(0, 0, 0), true);
    // İnce iç gravür çizgisi
    g.lineStyle(1, 0x9ab4cc, 0.28);
    g.strokePoints(poly(0, 0, 3), true);

    // Sol hanedan kalkan arması
    const sx = ox + 19, sy = 0;
    const shieldPts = [
      { x: sx - 8.5, y: sy - 9.5 },
      { x: sx + 8.5, y: sy - 9.5 },
      { x: sx + 8.5, y: sy + 1 },
      { x: sx, y: sy + 10.5 },
      { x: sx - 8.5, y: sy + 1 },
    ];
    g.fillStyle(shieldColorInt, 1);
    g.fillPoints(shieldPts, true);
    g.lineStyle(1.6, isLeader ? 0xe8c775 : 0xd6dee6, 0.90);
    g.strokePoints(shieldPts, true);
    g.fillStyle(0xffffff, 0.22);
    g.fillRect(sx - 5.5, sy - 7.5, 4.5, 7.5);
  }

  _syncSlotLabels() {
    const c = store.continent;
    if (!c) return;
    for (let s = 0; s < 8; s++) {
      const zid = c.spawnZoneIds[s];
      const z = c.zones[zid];
      const pid = store.slots[s];
      const lbl = this.slotLabels[s];
      if (!z || !lbl) continue;

      lbl.cont.setPosition(z.cx * WORLD_SCALE, z.cy * WORLD_SCALE + 260);
      if (pid && store.players[pid]) {
        const p = store.players[pid];
        const isMe = pid === store.myPlayerId;
        const isLeader = pid === store.leaderId;
        this._drawNameplate(lbl, p.nickname, hexToInt(p.color), isLeader, isMe, false);
      } else if (store.mode === 'landing') {
        this._drawNameplate(lbl, 'BOŞ KIYI', 0x2699a6, false, false, true);
      }
    }
  }

  _resolveUnitKey(kind, ownerId) {
    if (kind === 'wolf') return 'wolf';
    const team = ownerId === store.myPlayerId ? 'blue' : 'red';
    const exact = `${kind}_${team}`;
    if (store.manifest?.units?.[exact] && this.textures.exists('u_' + exact)) return exact;
    if (kind === 'paladin') return `soldier_${team}`;
    return `soldier_${team}`;
  }

  _playSfxThrottled(name, minMs = 140) {
    const now = this.time.now;
    if (now - (this._lastSfxTs[name] || 0) < minMs) return;
    this._lastSfxTs[name] = now;
    sfx[name]?.();
  }

  _syncUnits() {
    const seen = new Set();
    const U = store.manifest?.units || {};
    const units = store.units || [];

    for (const u of units) {
      seen.add(u.id);
      const tx = u.x * WORLD_SCALE, ty = u.y * WORLD_SCALE;
      const uKey = this._resolveUnitKey(u.t, u.o);
      const um = U[uKey];
      if (!um || !this.textures.exists('u_' + uKey)) continue;

      let rec = this.unitSprites.get(u.id);
      if (!rec) {
        const isBig = u.t === 'knight' || u.t === 'wolf';
        const shadow = this.add.ellipse(tx, ty + 4, isBig ? 46 : 34, isBig ? 22 : 16, 0x06100a, 0.36).setDepth(82);
        const selRing = this.add.graphics().setPosition(tx, ty + 2).setDepth(84).setVisible(false);
        const rw = isBig ? 58 : 42, rh = rw * 0.52;
        selRing.fillStyle(0xf2cf78, 0.22).fillEllipse(0, 0, rw + 4, rh + 2);
        selRing.fillStyle(0x3d82e6, 0.24).fillEllipse(0, 0, rw - 4, rh - 2);
        selRing.lineStyle(4, 0x081018, 0.55).strokeEllipse(0, 1.5, rw + 2, rh + 1);
        selRing.lineStyle(2.6, 0xf2cf78, 0.98).strokeEllipse(0, 0, rw, rh);
        selRing.lineStyle(1.4, 0xfff7dc, 0.85).strokeEllipse(0, 0, rw - 8, rh - 4);

        const prevRing = this.add.graphics().setPosition(tx, ty + 2).setDepth(85).setVisible(false);
        prevRing.lineStyle(2.8, 0x7ef7d4, 0.95).strokeEllipse(0, 0, rw + 4, rh + 2);

        const spr = this.add.sprite(tx, ty, 'u_' + uKey, UnitArt.firstFrame(uKey))
          .setOrigin(um.ax / um.fw, um.ay / um.fh)
          .setScale(1 / (um.k || 1.8))
          .setDepth(1000 + (ty / TH2) * 10 + 3);
        const idleKey = UnitArt.key(uKey, 'idle', 'front');
        if (idleKey) spr.play({ key: idleKey, startFrame: Math.floor(Math.random() * 6) });

        rec = {
          id: u.id, ownerId: u.o, kind: u.t, uKey,
          curX: tx, curY: ty, targetX: tx, targetY: ty,
          hp: u.hp, mhp: u.mhp, state: u.s || 'idle', squad: u.sq || 0,
          fx: u.fx || 0, fy: u.fy || 1,
          spr, shadow, selRing, prevRing,
          animKey: idleKey || '', face: 'front', flip: false,
          idleAltT: 2.5 + Math.random() * 5.5,
          h: Math.round((um.fh / (um.k || 1.8)) * 0.56),
        };
        this.unitSprites.set(u.id, rec);
      } else {
        rec.targetX = tx; rec.targetY = ty;
        rec.hp = u.hp; rec.mhp = u.mhp;
        rec.state = u.s || 'idle';
        rec.squad = u.sq || 0;
        if (Math.hypot(u.fx || 0, u.fy || 0) > 0.05) { rec.fx = u.fx; rec.fy = u.fy; }
      }
    }

    for (const [id, rec] of this.unitSprites.entries()) {
      if (!seen.has(id)) {
        rec.spr.destroy();
        rec.shadow.destroy();
        rec.selRing.destroy();
        rec.prevRing.destroy();
        this.unitSprites.delete(id);
      }
    }
    this.syncSelectionVisuals();
  }

  syncSelectionVisuals() {
    for (const [id, rec] of this.unitSprites.entries()) {
      const sel = rec.ownerId === store.myPlayerId && store.selectedUnitIds.has(id);
      rec.selRing.setVisible(sel && rec.spr.visible);
    }
  }

  handleCombatEvents(events) {
    const cam = this.cameras.main;
    const view = cam.worldView;
    const inView = (wx, wy) => wx >= view.x - 240 && wx <= view.right + 240 && wy >= view.y - 240 && wy <= view.bottom + 240;

    for (const ev of events) {
      if (ev.type === 'proj') {
        const x0 = ev.x0 * WORLD_SCALE, y0 = ev.y0 * WORLD_SCALE - 34;
        const x1 = ev.x1 * WORLD_SCALE, y1 = ev.y1 * WORLD_SCALE - 22;
        const dist = Math.hypot(x1 - x0, y1 - y0);
        const dur = Phaser.Math.Clamp(dist / (ev.kind === 'rock' ? 950 : 1850), 0.18, 0.52);
        const arc = Math.min(ev.kind === 'rock' ? 220 : 135, dist * (ev.kind === 'rock' ? 0.34 : 0.20));
        this.projectiles.push({ kind: ev.kind || 'arrow', x0, y0, x1, y1, arc, t: 0, dur });
        if (inView(x0, y0) || inView(x1, y1)) this._playSfxThrottled('bow', 170);
      } else if (ev.type === 'melee') {
        const x0 = ev.x0 * WORLD_SCALE, y0 = ev.y0 * WORLD_SCALE - 24;
        const x1 = ev.x1 * WORLD_SCALE, y1 = ev.y1 * WORLD_SCALE - 24;
        const ang = Math.atan2(y1 - y0, x1 - x0);
        const isWolf = ev.kind === 'wolf';
        this.slashes.push({ x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5, ang, isWolf, t: 0, dur: 0.22 });
        if (inView(x1, y1)) {
          this.spawnBurst(x1, y1, isWolf ? 0xd93838 : 0xffe4a0, isWolf ? 5 : 4);
          this._playSfxThrottled(isWolf ? 'wolfBite' : 'sword', 180);
        }
      } else if (ev.type === 'death') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 18, 0x9c1212, 10);
          const uKey = this._resolveUnitKey(ev.kind, ev.o);
          const um = store.manifest?.units?.[uKey];
          const deathAnim = UnitArt.key(uKey, 'death', 'front');
          if (um && this.textures.exists('u_' + uKey)) {
            const sp = this.add.sprite(wx, wy, 'u_' + uKey, UnitArt.firstFrame(uKey))
              .setOrigin(um.ax / um.fw, um.ay / um.fh).setScale(1 / (um.k || 1.8))
              .setDepth(990 + (wy / TH2) * 10);
            if (deathAnim) sp.play({ key: deathAnim, repeat: 0 });
            this.corpses.push({ spr: sp, t: 0, dur: 4.0 });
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
      } else if (ev.type === 'bounty') {
        if (ev.ownerId === store.myPlayerId) {
          const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
          this._spawnFloatText(wx, wy - 64, `+${ev.gold}A · +${ev.food}Y`, '#fde68a');
          this.spawnBurst(wx, wy - 20, 0xf5d068, 10);
          sfx.coin?.();
        }
      } else if (ev.type === 'howl') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnRipple(wx, wy, 0xf97316);
          this._spawnFloatText(wx, wy - 62, '🐺 Kurt Saldırısı!', '#fdba74');
          this._playSfxThrottled('wolfHowl', 2400);
        }
      } else if (ev.type === 'structDestroyed') {
        const wx = ev.x * WORLD_SCALE, wy = ev.y * WORLD_SCALE;
        if (inView(wx, wy)) {
          this.spawnBurst(wx, wy - 26, 0xd8b47c, 16);
          this.cameras.main.shake(120, 0.0025);
        }
      }
    }
  }

  _spawnFloatText(wx, wy, text, color = '#ffefc2') {
    const tx = this.add.text(wx, wy, text, {
      fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: '20px', fontStyle: '800',
      color, stroke: '#09121d', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(8950);
    this.floatTexts.push({ tx, t: 0, dur: 1.35 });
  }

  _clearDynamicSprites() {
    for (const o of this.structObjs) o.destroy();
    this.structObjs = [];
    for (const b of this.structBadges) b.destroy();
    this.structBadges = [];
    for (const w of this.structWorkers) w.destroy();
    this.structWorkers = [];
    this._clearGhost();
    for (const u of this.unitSprites.values()) {
      u.spr.destroy(); u.shadow.destroy(); u.selRing.destroy(); u.prevRing.destroy();
    }
    this.unitSprites.clear();
    for (const c of this.corpses) c.spr.destroy();
    this.corpses = [];
    for (const f of this.floatTexts) f.tx.destroy();
    this.floatTexts = [];
    this.projectiles = [];
    this.slashes = [];
    this.torchGlows = [];
    this.allOcc.clear();
    this.ownOcc.clear();
    this.ownHits = [];
    this.allHits = [];
    this._lastStructSig = '';
    this._cancelSelBox();
  }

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
    this.tweens.add({
      targets: proxy, x: tx, y: ty, z: goalZoom, duration, ease: 'Cubic.easeInOut',
      onUpdate: () => { this._applyCamera(proxy.x, proxy.y, proxy.z); this._updateLodVisibility(); },
      onComplete: () => {
        this.zoomingTween = false; this.focusWx = tx; this.focusWy = ty;
        this._updateLodVisibility();
        if (this.gridVisible) this._redrawGrid();
      },
    });
  }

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
      this.tweens.add({
        targets: proxy, x: this.tacticalW / 2, y: this.tacticalH / 2, z: this.fitZoom, duration: 650, ease: 'Cubic.easeInOut',
        onUpdate: () => { this._applyCamera(proxy.x, proxy.y, proxy.z); this._updateLodVisibility(); },
        onComplete: () => {
          this.zoomingTween = false; this.focusWx = this.tacticalW / 2; this.focusWy = this.tacticalH / 2;
          this._updateLodVisibility();
        },
      });
    }
  }

  _updateLodVisibility() {
    const cam = this.cameras.main;
    const z = cam.zoom;
    const view = cam.worldView;

    const useHiRes = z >= 0.12;
    for (const t of this.hiResTiles) {
      const vis = useHiRes && t.maxX >= view.x && t.minX <= view.right && t.maxY >= view.y && t.minY <= view.bottom;
      if (t.img.visible !== vis) t.img.setVisible(vis);
    }

    if (this.tacticalBorderGfx) this.tacticalBorderGfx.setAlpha(1).setVisible(true);
    if (this.strategicBorderGfx) this.strategicBorderGfx.setVisible(false);
    this.redrawBorders(false);
    if (this.overlayGfx) this.overlayGfx.setVisible(store.mode === 'landing' || (store.contestedZones?.length > 0));

    const lblScale = Phaser.Math.Clamp(0.46 / Math.max(0.020, z), 0.72, 17);
    for (let i = 0; i < this.slotLabels.length; i++) {
      const lbl = this.slotLabels[i];
      if (!lbl?.cont) continue;
      lbl.cont.setScale(lblScale);
      if (store.mode === 'landing') {
        lbl.cont.setAlpha(1).setVisible(true);
      } else if (z < 0.20 && store.slots[i]) {
        lbl.cont.setAlpha(Phaser.Math.Clamp((0.20 - z) / 0.08, 0, 1)).setVisible(true);
      } else {
        lbl.cont.setVisible(false);
      }
    }

    const showUnits = z >= 0.14;
    for (const o of this.structObjs) {
      const inView = o.x >= view.x - 360 && o.x <= view.right + 360 && o.y >= view.y - 360 && o.y <= view.bottom + 360;
      if (o.visible !== inView) o.setVisible(inView);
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
  }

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
  }

  _recalcZoomBounds() {
    const vw = Math.max(280, this.scale.width), vh = Math.max(400, this.scale.height);
    this.fitZoom = Math.min(vw / (this.tacticalW * 0.88), vh / (this.tacticalH * 0.88));
    this.minZoom = this.fitZoom * 0.88;
    this.tacticalZoom = Phaser.Math.Clamp(vw / 780, 0.48, 0.78);
    this.maxZoom = Math.max(1.18, this.tacticalZoom * 1.9);
  }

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
  }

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
  }

  spawnRipple(wx, wy, color = 0xf0c563) {
    this.ripples.push({ wx, wy, color, t: 0, dur: 0.48 });
  }
  spawnBurst(wx, wy, color = 0xd8b47c, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 35 + Math.random() * 85;
      this.bursts.push({ x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, col: color, t: 0, dur: 0.35 + Math.random() * 0.2, r: 3 + Math.random() * 3 });
    }
  }

  // ---- RTS Birlik Seçimi, SS Tarzı Kutu Seçim ve Hedef/Saldırı Yardımcıları ----
  _pickUnitAt(wx, wy, filter = 'any') {
    const cam = this.cameras.main;
    const hitR = Math.max(32, 26 / Math.max(0.25, cam.zoom));
    let best = null, bestD = hitR;
    for (const u of this.unitSprites.values()) {
      if (!u.spr.visible) continue;
      if (filter === 'own' && u.ownerId !== store.myPlayerId) continue;
      if (filter === 'hostile' && u.ownerId === store.myPlayerId) continue;
      const d = Math.hypot(wx - u.curX, wy - (u.curY - u.h * 0.42));
      if (d < bestD) { bestD = d; best = u; }
    }
    return best;
  }

  _pickHostileStructAt(wx, wy) {
    const c = this.toGrid(wx, wy);
    const direct = this.allOcc.get(ckey(c.x, c.y));
    if (direct && direct.ownerId !== store.myPlayerId) return direct;
    for (let i = this.allHits.length - 1; i >= 0; i--) {
      const h = this.allHits[i];
      if (!h.img?.scene || !h.img.visible) continue;
      if (h.img.getBounds?.().contains(wx, wy)) {
        const rec = this.allOcc.get(ckey(h.gx, h.gy));
        if (rec && rec.ownerId !== store.myPlayerId) return rec;
      }
    }
    return null;
  }

  syncDemolishVisuals() {
    const g = this.demolishGfx;
    if (!g) return;
    g.clear();
    if (!store.demolishMode && store.selectedStructIds.size === 0 && this.demolishPreviewIds.size === 0) return;

    const myId = store.myPlayerId;
    const isDemolish = !!store.demolishMode;
    const drawFootprint = (st, fillCol, fillA, strokeCol, strokeW, drawX = false) => {
      let pts;
      if (st.code === 99) {
        pts = [[st.gx - 1.5, st.gy - 1.5], [st.gx + 1.5, st.gy - 1.5], [st.gx + 1.5, st.gy + 1.5], [st.gx - 1.5, st.gy + 1.5]].map(([u, v]) => iso(u, v));
      } else if (isCamp(st.code)) {
        pts = [[st.gx - 0.5, st.gy - 0.5], [st.gx + 1.5, st.gy - 0.5], [st.gx + 1.5, st.gy + 1.5], [st.gx - 0.5, st.gy + 1.5]].map(([u, v]) => iso(u, v));
      } else {
        pts = [[st.gx - 0.5, st.gy - 0.5], [st.gx + 0.5, st.gy - 0.5], [st.gx + 0.5, st.gy + 0.5], [st.gx - 0.5, st.gy + 0.5]].map(([u, v]) => iso(u, v));
      }
      g.fillStyle(fillCol, fillA);
      g.fillPoints(pts, true);
      g.lineStyle(strokeW, strokeCol, 0.96);
      g.strokePoints(pts, true);

      if (drawX) {
        const c = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
        const r = isCamp(st.code) ? 18 : 11;
        g.lineStyle(3.0, 0x091018, 0.68);
        g.lineBetween(c.x - r, c.y - r * 0.6, c.x + r, c.y + r * 0.6);
        g.lineBetween(c.x + r, c.y - r * 0.6, c.x - r, c.y + r * 0.6);
        g.lineStyle(2.0, 0xffe4dc, 0.95);
        g.lineBetween(c.x - r, c.y - r * 0.6, c.x + r, c.y + r * 0.6);
        g.lineBetween(c.x + r, c.y - r * 0.6, c.x - r, c.y + r * 0.6);
      }
    };

    for (const st of store.structures || []) {
      if (st.ownerId !== myId) continue;
      const isProtected = st.code === 99 || st.code === 17;
      const isSel = store.selectedStructIds.has(st.id);
      const isPrev = this.demolishPreviewIds.has(st.id);
      if (isSel) {
        if (isProtected) drawFootprint(st, 0xf2cf78, 0.18, 0xffe9a6, 2.8, false);
        else if (isDemolish) drawFootprint(st, 0xef4444, 0.36, 0xff9a85, 3.2, true);
        else drawFootprint(st, 0xf59e0b, 0.24, 0xfde68a, 2.8, false);
      } else if (isPrev && !isProtected) {
        if (isDemolish) drawFootprint(st, 0xf97316, 0.28, 0xfdba74, 2.6, false);
        else drawFootprint(st, 0xf2cf78, 0.22, 0x7ef7d4, 2.4, false);
      } else if (isDemolish && !isProtected) {
        drawFootprint(st, 0xfca5a5, 0.08, 0xf87171, 1.3, false);
      }
    }
  }

  onBatchRemoved(items, refundG, refundW) {
    if (!items?.length) return;
    let sumX = 0, sumY = 0;
    for (const it of items) {
      const p = isCamp(it.code) ? iso(it.gx + 0.5, it.gy + 0.5) : iso(it.gx, it.gy);
      sumX += p.x; sumY += p.y;
      this.spawnBurst(p.x, p.y - 20, 0xff8068, 9);
      this.spawnRipple(p.x, p.y, 0xff7a66);
    }
    this.cameras.main.shake(75, 0.0018);
    if (refundG > 0 || refundW > 0) {
      this._spawnFloatText(sumX / items.length, sumY / items.length - 54, `♻ +${refundG}A · +${refundW}O`, '#fde68a');
    }
  }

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
  }

  _hideSelBoxHud() {
    const el = this.selBoxHudEl || (this.selBoxHudEl = document.getElementById('selBoxHud'));
    el?.classList.add('hidden');
  }

  _cancelSelBox() {
    this.selBox = null;
    this.selBoxGfx?.clear().setVisible(false);
    this._hideSelBoxHud();
    for (const u of this.unitSprites.values()) u.prevRing.setVisible(false);
    if (this.demolishPreviewIds.size > 0) {
      this.demolishPreviewIds.clear();
      this.syncDemolishVisuals();
    }
  }

  _updateDemolishBox(sx, sy, ex, ey) {
    const cam = this.cameras.main;
    const w0 = cam.getWorldPoint(sx, sy);
    const w1 = cam.getWorldPoint(ex, ey);
    const x0 = Math.min(w0.x, w1.x), x1 = Math.max(w0.x, w1.x);
    const y0 = Math.min(w0.y, w1.y), y1 = Math.max(w0.y, w1.y);
    const bw = x1 - x0, bh = y1 - y0;

    this.demolishPreviewIds.clear();
    let count = 0, rfG = 0, rfW = 0;
    const myId = store.myPlayerId;
    for (const st of store.structures || []) {
      if (st.ownerId !== myId || st.code === 99 || st.code === 17) continue;
      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) {
        this.demolishPreviewIds.add(st.id);
        const rf = store.structRefund(st);
        rfG += rf.gold; rfW += rf.wood;
        count++;
      }
    }
    this.syncDemolishVisuals();

    const g = this.selBoxGfx;
    if (!g) return;
    const invZ = 1 / Math.max(0.14, cam.zoom);
    g.clear().setVisible(true);
    g.fillStyle(count > 0 ? 0xef4444 : 0xf97316, count > 0 ? 0.14 : 0.08);
    g.fillRect(x0, y0, bw, bh);
    g.lineStyle(2.4 * invZ, 0x070d14, 0.48);
    g.strokeRect(x0, y0, bw, bh);
    g.lineStyle(1.6 * invZ, count > 0 ? 0xff7a66 : 0xfdba74, 0.94);
    g.strokeRect(x0, y0, bw, bh);

    const br = Math.min(14 * invZ, bw * 0.35, bh * 0.35);
    g.lineStyle(2.8 * invZ, 0xffe4dc, 1);
    const drawCorner = (cx, cy, dx, dy) => {
      g.beginPath(); g.moveTo(cx, cy + dy * br); g.lineTo(cx, cy); g.lineTo(cx + dx * br, cy); g.strokePath();
    };
    drawCorner(x0, y0, 1, 1);
    drawCorner(x1, y0, -1, 1);
    drawCorner(x0, y1, 1, -1);
    drawCorner(x1, y1, -1, -1);

    const html = count > 0
      ? `♻ ${count} Yapı <span class="sb-sep">·</span> <span class="sb-refund">+${rfG}A +${rfW}O</span>`
      : '♻ Yapıları kutu içine al';
    this._showSelBoxHud(sx, sy, ex, ey, html, true);
  }

  _finishDemolishBox(additive = false) {
    const picked = [...this.demolishPreviewIds];
    this._cancelSelBox();
    if (picked.length > 0) {
      if (!additive) store.selectedStructIds.clear();
      for (const id of picked) store.selectedStructIds.add(id);
      store.activeSelTab = 'structs';
      sfx.select?.();
      store.haptic?.('medium');
      store.onDemolishChanged();
    } else if (!additive && store.selectedStructIds.size > 0) {
      store.selectedStructIds.clear();
      store.onDemolishChanged();
    }
  }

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
      const inside = u.ownerId === store.myPlayerId && u.spr.visible &&
        u.curX >= x0 && u.curX <= x1 && (u.curY - u.h * 0.35) >= y0 && (u.curY - u.h * 0.35) <= y1;
      u.prevRing.setVisible(inside);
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
    if (byKind.soldier) chips.push(`${byKind.soldier}🛡`);
    if (byKind.paladin) chips.push(`${byKind.paladin}👑`);
    if (byKind.archer)  chips.push(`${byKind.archer}🏹`);
    if (byKind.knight)  chips.push(`${byKind.knight}🐎`);
    const uPart = uCount > 0 ? `⚔ ${uCount}${chips.length ? ' · ' + chips.join(' ') : ''}` : '';
    const sPart = sCount > 0 ? `♻ ${sCount} Yapı <span class="sb-refund">+${rfG}A +${rfW}O</span>` : '';
    const html = uPart && sPart
      ? `${uPart} <span class="sb-sep">|</span> ${sPart}`
      : (uPart || sPart || '⛶ Asker veya yapı seç');
    this._showSelBoxHud(sx, sy, ex, ey, html, false);
  }

  _finishSelBox(additive = false) {
    if (!this.selBox) return;
    const pickedUnits = [];
    for (const u of this.unitSprites.values()) {
      if (u.prevRing.visible && u.ownerId === store.myPlayerId) pickedUnits.push(u.id);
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
  }

  _issueCommandAt(wx, wy) {
    if (store.selectedUnitIds.size === 0) return false;
    const unitIds = [...store.selectedUnitIds];

    // 1) Düşman birliğe veya yabani kurda doğrudan tıklama -> Saldır!
    const hostileU = this._pickUnitAt(wx, wy, 'hostile');
    if (hostileU) {
      this.spawnRipple(hostileU.curX, hostileU.curY, 0xff4d42);
      this.spawnBurst(hostileU.curX, hostileU.curY - 18, 0xff6b58, 7);
      store.commandUnits({ unitIds, targetUnitId: hostileU.id });
      store.haptic?.('medium');
      return true;
    }

    // 2) Düşman yapıya tıklama -> Kuşat / Yık!
    const hostileSt = this._pickHostileStructAt(wx, wy);
    if (hostileSt) {
      const sp = isCamp(hostileSt.code) ? iso(hostileSt.gx + 0.5, hostileSt.gy + 0.5) : iso(hostileSt.gx, hostileSt.gy);
      this.spawnRipple(sp.x, sp.y, 0xff4d42);
      store.commandUnits({ unitIds, targetStructId: hostileSt.structId });
      store.haptic?.('medium');
      return true;
    }

    // 3) Haritada bir noktaya tıklama -> Saf düzeninde yürü & yoldaki kurt/düşmana saldır!
    const zid = this.hitTestZone(wx, wy);
    if (zid < 0) return false;
    const isEnemyOrWild = store.zoneOwners[zid] !== store.myPlayerId;
    this.spawnRipple(wx, wy, isEnemyOrWild ? 0xff7a45 : 0xf2cf78);
    store.commandUnits({ unitIds, wx: wx / WORLD_SCALE, wy: wy / WORLD_SCALE });
    store.haptic?.('light');
    return true;
  }

  _bindInputs() {
    this.input.addPointer(1);
    this.input.mouse?.disableContextMenu();

    // Masaüstü WASD / Ok tuşlarıyla akıcı kamera kaydırma
    const setKey = (ev, down) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      const k = ev.key.toLowerCase();
      if (k === 'w') this.camKeys.w = down;
      else if (k === 'a') this.camKeys.a = down;
      else if (k === 's') this.camKeys.s = down;
      else if (k === 'd') this.camKeys.d = down;
      else if (k === 'arrowup') this.camKeys.up = down;
      else if (k === 'arrowdown') this.camKeys.down = down;
      else if (k === 'arrowleft') this.camKeys.left = down;
      else if (k === 'arrowright') this.camKeys.right = down;
    };
    window.addEventListener('keydown', (e) => setKey(e, true));
    window.addEventListener('keyup', (e) => setKey(e, false));
    window.addEventListener('blur', () => { for (const k of Object.keys(this.camKeys)) this.camKeys[k] = false; });

    this.input.on('pointerdown', (p) => {
      if (this.zoomingTween) return;
      this.power?.markActive(2500);
      store.closeTray?.();

      if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
        this._clearHold(); this.cancelEdit(); this._cancelSelBox(); this.dragging = false; this.panBtn = 0;
        const p1 = this.input.pointer1, p2 = this.input.pointer2;
        this.pinchDist = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        this.pinchMid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
        return;
      }

      // Sağ veya orta fare tuşu: sürüklerse kamera kaydırır, kısa sağ tık seçili birliklere emir verir!
      if (!this._isTouchPtr(p) && (p.rightButtonDown() || p.middleButtonDown())) {
        this._clearHold(); this.cancelEdit(); this._cancelSelBox();
        this.dragging = true; this.dragMoved = false; this.panBtn = 2;
        this.dragStart = { x: p.x, y: p.y }; this.dragPrev = { x: p.x, y: p.y };
        this.vel = { x: 0, y: 0 };
        return;
      }

      if (store.mode === 'playing' && store.tool > 0 && !this.input.pointer2.isDown) {
        if (this.startEdit(p, store.tool)) { store.haptic?.('light'); return; }
      }

      this.dragging = true; this.dragMoved = false; this.panBtn = 1;
      this.dragStart = { x: p.x, y: p.y }; this.dragPrev = { x: p.x, y: p.y };
      this.vel = { x: 0, y: 0 };

      const cam = this.cameras.main;
      if (store.mode === 'playing' && !store.tool && !store.demolishMode && store.selectMode === 'pan' && cam.zoom >= 0.14) {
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
    });

    this.input.on('pointermove', (p) => {
      if (this.zoomingTween) return;
      const cam = this.cameras.main;

      // 2 parmakla aynı anda hem harita kaydırma hem yakınlaştırma (pinch + pan)!
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
        this._clearHold(); this.cancelEdit(); this._cancelSelBox();
        this.pinchLockUntil = this.time.now + 150;
        const p1 = this.input.pointer1, p2 = this.input.pointer2;
        const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        const mx = (p1.x + p2.x) * 0.5, my = (p1.y + p2.y) * 0.5;
        let nextZoom = cam.zoom;
        if (this.pinchDist > 10 && d > 10) nextZoom = cam.zoom * (d / this.pinchDist);
        let nextWx = this.focusWx, nextWy = this.focusWy;
        if (this.pinchMid) {
          nextWx -= (mx - this.pinchMid.x) / cam.zoom;
          nextWy -= (my - this.pinchMid.y) / cam.zoom;
        }
        this._applyCamera(nextWx, nextWy, nextZoom);
        this._updateLodVisibility();
        if (this.gridVisible) this._redrawGrid();
        this.pinchDist = d;
        this.pinchMid = { x: mx, y: my };
        this.dragMoved = true;
        return;
      }

      if (this.edit) { this.moveEdit(p); return; }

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
          this.dragMoved = true;
          this._clearHold();

          // Yıkım / Geri Dönüşüm modunda sürükle -> Çoklu yapı seçim kutusu!
          if (this.panBtn === 1 && store.mode === 'playing' && store.demolishMode && cam.zoom >= 0.14) {
            this.dragging = false;
            this.selBox = { sx: this.dragStart.x, sy: this.dragStart.y, ex: p.x, ey: p.y, active: true, kind: 'demolish' };
            this._updateDemolishBox(this.selBox.sx, this.selBox.sy, p.x, p.y);
            return;
          }

          // Tek seferlik ⛶ SEÇ modu (veya PC'de Shift + sürükle) => Birleşik Asker+Yapı Kutu Seçimi!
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
          this.vel = { x: -dx / cam.zoom, y: -dy / cam.zoom };
          this.power?.setState({ hasInertia: true });
          this._updateLodVisibility();
          if (this.gridVisible) this._redrawGrid();
        }
        this.dragPrev = { x: p.x, y: p.y };
        return;
      }

      if (!IS_MOBILE) {
        const wp = cam.getWorldPoint(p.x, p.y);
        const zid = this.hitTestZone(wp.x, wp.y);
        if (zid !== this.hoverZoneId) { this.hoverZoneId = zid; this.redrawBorders(false); }
        if (store.mode === 'playing' && store.tool > 0 && cam.zoom >= 0.28) {
          if (isCamp(store.tool)) {
            const a = this.campAnchor(wp.x, wp.y);
            if (!this.hoverCell || this.hoverCell.x !== a.x || this.hoverCell.y !== a.y || this.hoverCell.t !== store.tool) {
              this.hoverCell = { x: a.x, y: a.y, t: store.tool };
              this._drawCampGhost(a.x, a.y, store.tool);
            }
          } else {
            const c = this.toGrid(wp.x, wp.y);
            if (!this.hoverCell || this.hoverCell.x !== c.x || this.hoverCell.y !== c.y || this.hoverCell.t !== store.tool) {
              this.hoverCell = { x: c.x, y: c.y, t: store.tool };
              this._drawWallGhost([[c.x, c.y]], store.tool);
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

      if (this.selBox) {
        if (this.selBox.kind === 'demolish') this._finishDemolishBox(!!p.event?.shiftKey);
        else this._finishSelBox(!!p.event?.shiftKey);
        this.dragging = false; this.panBtn = 0;
        return;
      }

      const wasClick = this.dragging && !this.dragMoved;
      const btn = this.panBtn;
      this.dragging = false; this.panBtn = 0;
      if (!wasClick || this.zoomingTween || this.time.now < this.pinchLockUntil) return;

      // Tek seferlik ⛶ SEÇ aktifken sürüklemek yerine tıklandıysa serbest harita moduna dön
      if (store.selectMode === 'box') store.setSelectMode('pan');

      const wp = this.cameras.main.getWorldPoint(p.x, p.y);

      // Kısa sağ tık: yıkım modundaysa kapat; değilse ve seçili birlik varsa doğrudan emir ver!
      if (btn === 2) {
        if (store.mode === 'playing') {
          if (store.demolishMode) store.setDemolishMode(false);
          else if (store.selectedUnitIds.size > 0) this._issueCommandAt(wp.x, wp.y);
        }
        return;
      }

      const zid = this.hitTestZone(wp.x, wp.y);
      if (zid < 0) return;
      const z = store.continent.zones[zid];

      if (store.mode === 'landing') {
        if (z.isSpawn) {
          if (store.slots[z.spawnSlot] === null) { store.haptic('medium'); store.claimSlot(z.spawnSlot); }
          else store.onToast('Bu kıyı dolu.');
        }
        return;
      }

      if (store.mode !== 'playing' || store.tool > 0) return;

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

      if (this.cameras.main.zoom < 0.22 && store.selectedUnitIds.size === 0 && store.selectedStructIds.size === 0) {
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

      // 3) Kendi yapına tıkla -> Yapıyı seç (Alt çubukta ⬆ Yükselt ve ♻ %50 Kaldır seçenekleri açılır!)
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

    this.input.on('wheel', (_p, _objs, _dx, dy) => {
      if (this.zoomingTween) return;
      this.power?.markActive(1500);
      this._applyCamera(this.focusWx, this.focusWy, this.cameras.main.zoom * (dy > 0 ? 0.87 : 1.15));
      this._updateLodVisibility();
      if (this.gridVisible) this._redrawGrid();
    });
  }

  update(time, delta) {
    const dtSec = Math.min(0.05, delta / 1000);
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
      } else if (elapsed > 85) {
        const cam = this.cameras.main;
        const frac = Phaser.Math.Clamp((elapsed - 85) / (hs.dur - 85), 0, 1);
        const wp = cam.getWorldPoint(hs.x, hs.y);
        const r = 28 / cam.zoom;
        this.holdRing.clear().setVisible(true);
        this.holdRing.lineStyle(4 / cam.zoom, 0x070d14, 0.58).strokeCircle(wp.x, wp.y, r);
        this.holdRing.lineStyle(3.2 / cam.zoom, 0xf2cf78, 0.96);
        this.holdRing.beginPath();
        this.holdRing.arc(wp.x, wp.y, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2, false);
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
      tg.spr.setScale(tg.baseScale * flick).setAlpha(0.68 * flick);
    }

    // ---- Bireysel birliklerin interpolasyonu, 8-yön animasyonu ve can çubukları ----
    const lerpAlpha = Math.min(1, delta / Math.max(85, store.lastDtMs || 280));
    const uig = this.unitUiGfx;
    uig?.clear();
    const camZoom = this.cameras.main.zoom;
    const pulseA = 0.78 + 0.22 * Math.sin(time * 0.006);

    for (const u of this.unitSprites.values()) {
      const dx = u.targetX - u.curX, dy = u.targetY - u.curY;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5) {
        u.curX += dx * lerpAlpha;
        u.curY += dy * lerpAlpha;
      } else {
        u.curX = u.targetX; u.curY = u.targetY;
      }

      if (!u.spr.visible) continue;

      u.spr.setPosition(u.curX, u.curY).setDepth(1000 + (u.curY / TH2) * 10 + 3);
      u.shadow.setPosition(u.curX, u.curY + 4);
      u.selRing.setPosition(u.curX, u.curY + 2);
      u.prevRing.setPosition(u.curX, u.curY + 2);
      if (u.selRing.visible) u.selRing.setAlpha(pulseA);

      // 8 yön seçimi (hareket varsa hareket yönü, yoksa sunucu bakış yönü)
      const dirX = dist > 2 ? dx : u.fx;
      const dirY = dist > 2 ? dy : u.fy;
      const { face, flip } = dirToFace(dirX, dirY);
      u.face = face;
      u.flip = flip;
      UnitArt.flip(u.spr, flip);

      let wantAnim = u.state;
      if (wantAnim === 'idle' && dist > 3) wantAnim = (u.kind === 'knight' || u.kind === 'wolf') ? 'run' : 'walk';
      if (wantAnim === 'idle') {
        u.idleAltT -= dtSec;
        if (u.idleAltT <= 0) {
          u.idleAltT = 4.5 + Math.random() * 6.5;
          const alt = u.kind === 'knight' ? 'graze' : 'idle2';
          const altKey = UnitArt.key(u.uKey, alt, face);
          if (altKey && altKey.includes(`_${alt}_`)) {
            u.animKey = altKey;
            u.spr.play({ key: altKey, repeat: 0 });
            u.spr.once('animationcomplete-' + altKey, () => { u.animKey = ''; });
          }
        }
      }
      if (wantAnim !== 'idle' || !u.animKey || (!u.animKey.includes('_idle2_') && !u.animKey.includes('_graze_'))) {
        const key = UnitArt.key(u.uKey, wantAnim, face);
        if (key && key !== u.animKey) {
          u.animKey = key;
          u.spr.play(key);
        }
      }

      // Can çubuğu ve bölük numarası (hasarlıysa, seçiliyse veya vahşi kurtsa!)
      const isSel = u.ownerId === store.myPlayerId && store.selectedUnitIds.has(u.id);
      const damaged = u.hp < u.mhp;
      if (uig && camZoom >= 0.20 && (damaged || isSel || u.ownerId === 'wild')) {
        const bw = u.kind === 'knight' || u.kind === 'paladin' ? 40 : 32;
        const bh = 5.5;
        const bx = u.curX - bw * 0.5;
        const by = u.curY - u.h - 14;
        const frac = Phaser.Math.Clamp(u.hp / Math.max(1, u.mhp), 0, 1);
        const col = u.ownerId === store.myPlayerId ? 0x38bdf8 : u.ownerId === 'wild' ? 0xf59e0b : 0xef4444;
        uig.fillStyle(0x070d14, 0.82).fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
        uig.fillStyle(col, 0.96).fillRect(bx, by, bw * frac, bh);
      }
    }

    // Hasarlı yapı can çubukları
    if (uig && camZoom >= 0.22) {
      for (const st of store.structures || []) {
        if (st.hp >= st.maxHp || st.hp <= 0) continue;
        const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
        const bw = st.code === 99 ? 90 : isCamp(st.code) ? 62 : 44;
        const bh = 7;
        const bx = p.x - bw * 0.5;
        const by = p.y - (st.code === 99 ? 142 : 96);
        const frac = Phaser.Math.Clamp(st.hp / Math.max(1, st.maxHp), 0, 1);
        const col = st.ownerId === store.myPlayerId ? 0x38bdf8 : 0xef4444;
        uig.fillStyle(0x070d14, 0.85).fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        uig.fillStyle(col, 0.95).fillRect(bx, by, bw * frac, bh);
      }
    }

    // ---- Efektler: oklar, ateş okları, mancınık taşları, kılıç/pençe izleri, dalgalar, cesetler ----
    this.fxGfx.clear();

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

      if (pr.kind === 'rock') {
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
        this.fxGfx.fillStyle(pr.kind === 'fire' ? 0xffaa28 : 0xe5eef8, 1).fillCircle(x, y, pr.kind === 'fire' ? 5.5 : 3.5);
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

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.t += dtSec;
      if (rp.t >= rp.dur) { this.ripples.splice(i, 1); continue; }
      const p = rp.t / rp.dur;
      this.fxGfx.lineStyle(4 * (1 - p), rp.color, (1 - p) * 0.9);
      this.fxGfx.strokeEllipse(rp.wx, rp.wy, 28 + p * 95, 16 + p * 54);
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.t += dtSec;
      if (b.t >= b.dur) { this.bursts.splice(i, 1); continue; }
      b.x += b.vx * dtSec; b.y += b.vy * dtSec; b.vy += 240 * dtSec;
      const a = 1 - b.t / b.dur;
      this.fxGfx.fillStyle(b.col, a);
      this.fxGfx.fillCircle(b.x, b.y, b.r * a);
    }

    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const cp = this.corpses[i];
      cp.t += dtSec;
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

    this.pulsePhase += dtSec * 3.2;
    this.pulseGfx.clear();
    const c = store.continent;
    if (c && store.mode === 'landing') {
      const zCam = Math.max(0.018, this.cameras.main.zoom);
      const pulse = 0.45 + 0.45 * Math.sin(this.pulsePhase);
      for (let s = 0; s < 8; s++) {
        if (store.slots[s] !== null) continue;
        const z = c.zones[c.spawnZoneIds[s]];
        if (!z) continue;
        this.pulseGfx.lineStyle(2.6 / zCam, 0x5eead4, 0.35 + pulse * 0.48);
        this.pulseGfx.beginPath();
        for (let i = 0; i < z.poly.length; i++) {
          const px = z.poly[i][0] * WORLD_SCALE, py = z.poly[i][1] * WORLD_SCALE;
          if (i === 0) this.pulseGfx.moveTo(px, py); else this.pulseGfx.lineTo(px, py);
        }
        this.pulseGfx.closePath(); this.pulseGfx.strokePath();
        this.pulseGfx.lineStyle(2.2 / zCam, 0xf0c563, 0.55 + pulse * 0.42);
        this.pulseGfx.strokeCircle(z.cx * WORLD_SCALE, z.cy * WORLD_SCALE, (10 + pulse * 3.5) / zCam);
      }
    } else if (c && store.mode === 'playing' && store.wolfDens?.length) {
      // Vahşi kurt bölgelerinin zarif kehribar tehlike halkaları
      const zCam = Math.max(0.025, this.cameras.main.zoom);
      const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase * 0.9);
      for (const den of store.wolfDens) {
        if (!den.alive || store.zoneOwners[den.z] !== null) continue;
        const wx = den.wx * WORLD_SCALE, wy = den.wy * WORLD_SCALE;
        if (zCam < 0.25) {
          this.pulseGfx.lineStyle(2.0 / zCam, 0xf59e0b, 0.42 + pulse * 0.32);
          this.pulseGfx.strokeCircle(wx, wy, (9 + pulse * 3) / zCam);
        } else {
          this.pulseGfx.lineStyle(2.4, 0xd97706, 0.24 + pulse * 0.14);
          this.pulseGfx.strokeEllipse(wx, wy, 260, 150);
        }
      }
    }
  }
}
