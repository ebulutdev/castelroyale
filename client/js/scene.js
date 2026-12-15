// Oyun sahnesi: üç ayrı "dünya" aynı sahnede durur:
//   own   – kendi üssün (hazırlık), enemy – rakibin üssü (bölünmüş ekranın üst yarısı),
//   arena – nehir ve köprülü savaş alanı. Kendi kulen her zaman altta görünür.
// Ekran bölünmesi iki kamerayla yapılır; ZS yakınlaştırmasında iki yarı arenada kusursuz birleşir.
import { iso, setProj, TH2, TW2 } from './iso.js';
import { store, other } from './store.js';
import { BarrierLayer, canBuildAt, lineOrRect, TIER_COST, MAX_TIER, isCamp } from './barriers.js';
import { UnitArt, Brain, Fx, isSword, isKnight } from './unitfx.js';
import { attachRiver, Foliage, hitStop } from './worldfx.js';
import { SelectionUI } from './selection.js';
import { FogLayer, FOG_DEPTH, TOWER_PATCH, patchAt } from './fog.js';
import { ClimateController } from './seasons.js';
import { GpuWeatherLayer } from './weather_gpu.js';
import { PowerManager } from './perf.js';
const UNIT_SPRITE = ['soldier_', 'knight_', 'archer_']; // sunucudaki birlik türü sırası

const OFF = { own: { x: 0, y: 0 }, enemy: { x: 0, y: 6000 }, arena: { x: 6000, y: 0 } };
let W = 720;
let H = 1280;
let ZS = 0.6; // bölünmüş ekran ve arena yakınlaştırması: kuleler yarı sahaların ortasında
let BZ = 0.58; // üs görünümü: uzun telefonlarda iki köprü birden ekrana oturacak şekilde hesaplanır
let LIFT = 60; // kule gövdesinin yerden yüksekliği (kamera odağı)
const SHIFT = 22; // arenada kendi üssünün kaydırması
const OWN_A = [29, 29]; // arenada kendi kulen (ekranda altta)
const EN_A = [7, 7];
const MID_A = [18, 18]; // nehir: gx+gy = 36
const TEAM_HEX = { red: 0xe04a3a, blue: 0x3d82e6 };
// Ekranda baş yüksekliği (px): can çubuğu, seçim ve sersemleme yıldızları buna göre durur
const HEAD = { soldier: 50, archer: 50, knight: 78, miner: 50, cook: 56 };

const wpt = (off, gx, gy, z = 0) => {
  const p = iso(gx, gy, z);
  return { x: p.x + off.x, y: p.y + off.y };
};

export class GameScene extends Phaser.Scene {
  constructor() {
    super('game');
  }

  preload() {
    const M = store.manifest;
    this.load.image('ground', M.ground.file);
    this.load.image('river', M.river.file);
    for (const [key, s] of Object.entries(M.sprites)) this.load.image(key, s.file);
    if (M.ui?.banner_red?.file) this.load.image('ui_banner_red', M.ui.banner_red.file);
    if (M.ui?.banner_blue?.file) this.load.image('ui_banner_blue', M.ui.banner_blue.file);
    UnitArt.preload(this);
    FogLayer.preload(this, M);
    ClimateController.preload(this, M);
  }

  create() {
    const M = store.manifest;
    setProj(M.proj);
    W = this.scale.width;
    H = this.scale.height;
    ZS = H / 4 / (SHIFT * TH2);
    LIFT = 2 * TH2;
    this.makeTextures();
    UnitArt.create(this);
    this.fx = new Fx(this, wpt);
    this.climate = new ClimateController(this);
    this.corpses = new Set();
    this.deadIds = new Set();

    this.worldObjs = { base: [], arena: [] };
    this.worldEmitters = { base: [], arena: [] };

    // Dünyalar
    // Üs dünyası tek parça savaş alanıdır: rakip üssü kendi üssünün SHIFT kadar gerisinde (arenadaki dizilişin aynısı),
    // aradaki dikişi nehir örter. Böylece oyuncu hazırlıkta haritayı parmağıyla rakip tarafa kadar gezebilir ve
    // savaşa geçiş sabit bir kaydırmadır (BASE_TO_ARENA): görüntü hiç değişmez.
    const sh = iso(SHIFT, SHIFT);
    OFF.enemy = { x: OFF.own.x - sh.x, y: OFF.own.y - sh.y };
    this.worldObjs.base.push(this.placeGround('ground', OFF.enemy).setDepth(-10001));
    {
      const own = this.placeGround('ground', OFF.own);
      const g0 = store.manifest.ground;
      const midB = OFF.enemy.y + iso(...MID_A).y;
      const cutB = Math.max(0, (midB - (OFF.own.y + g0.y)) * g0.k);
      own.setCrop(0, cutB, own.width, own.height - cutB);
      this.worldObjs.base.push(own);
      const rv0 = store.manifest.river;
      const rImg0 = this.add.image(OFF.enemy.x + rv0.x, OFF.enemy.y + rv0.y, 'river').setOrigin(0, 0).setScale(1 / rv0.k).setDepth(-9000);
      attachRiver(this, rImg0);
      this.worldObjs.base.push(rImg0);
    }
    this.placeDecor(OFF.own, 0, 0, 'base');
    this.placeDecor(OFF.enemy, 0, 0, 'base');
    // Arena: üstte rakip üssün, altta kendi üssünün birebir kopyası; aradaki dikişi nehir örter
    this.worldObjs.arena.push(this.placeGround('ground', OFF.arena).setDepth(-10001));
    const shifted = { x: OFF.arena.x + iso(SHIFT, SHIFT).x, y: OFF.arena.y + iso(SHIFT, SHIFT).y };
    const lower = this.placeGround('ground', shifted);
    const g = store.manifest.ground;
    const midY = OFF.arena.y + iso(...MID_A).y;
    const cut = Math.max(0, (midY - (shifted.y + g.y)) * g.k);
    lower.setCrop(0, cut, lower.width, lower.height - cut);
    this.worldObjs.arena.push(lower);
    this.placeDecor(OFF.arena, 0, 0, 'arena');
    this.placeDecor(OFF.arena, SHIFT, SHIFT, 'arena');
    const rv = store.manifest.river;
    const rImg1 = this.add.image(OFF.arena.x + rv.x, OFF.arena.y + rv.y, 'river').setOrigin(0, 0).setScale(1 / rv.k).setDepth(-9000);
    attachRiver(this, rImg1);
    this.worldObjs.arena.push(rImg1);
    this.makeBridgeFx();
    this.scatterFoliage();
    // WebGL'de zeminler 'ground_spring'e bağlı: tekrarlı 2300×2160 'ground' dokusunu (+46 MB) bellekten boşalt!
    if (this.climate.isWebGL && this.textures.exists('ground_spring') && this.textures.exists('ground')) {
      this.textures.remove('ground');
    }
    this.barriers = new BarrierLayer(this, OFF, SHIFT);
    this.fog = new FogLayer(this, store.manifest); // rakip yarıyı örten bulutlar
    this.fogTopY = this.targetFogTopY(); // izci kuzeyi açtıkça yukarı genişleyen dinamik sınır
    this.scouts = new Map(); // kendi gözcülerin (izci seferleri)
    this.towers = {}; // own, enemy, arenaOwn, arenaEnemy
    this.towerKey = '';
    this.units = new Map();
    this.sel = new Set();
    this.selui = new SelectionUI(this);
    this.lastPos = new Map();
    this.lastGold = null;
    this.lastFood = null;
    this.seq = -1;
    this.phase = null;
    this.mode = null; // base | split | arena

    const cam = this.cameras.main;
    this.topCam = this.cameras.add(0, 0, W, H / 2).setVisible(false);
    this.topCam.setBackgroundColor('#070d14');

    // Tek-döngü WebGL GPU hava katmanı (1 draw-call, 0 ikincil rAF; topCam tarafından otomatik ignore edilir!)
    this.weatherGpu = this.climate.isWebGL && this.textures.exists('snow_atlas')
      ? new GpuWeatherLayer(this)
      : null;
    if (this.weatherGpu) {
      this.weatherGpu.ignoreOn(this.topCam);
      store.gpuWeather = this.weatherGpu;
      store.onGpuWeatherReady?.(this.weatherGpu);
    }

    // Sıfır-Judder VSync bölenli enerji & termal koruyucu (60/90/120Hz aktif ↔ sabit 30 FPS sakin bekleme)
    this.power = store.power || new PowerManager(this.game);
    store.power = this.power;
    this.power.onTierChange((cfg) => {
      this.climate.setMaxGroundTorches(cfg.maxGroundTorches);
      if (this.foliage) this.foliage.stepModulo = cfg.foliageStep;
    });

    const g0 = store.manifest.ground;
    const baseVisH = (OFF.own.y + g0.y + g0.h) - this.fogTopY;
    // Uzun telefonlarda (19.5:9 / 20:9) iki köprü de kenardan kesilmesin diye başlangıç zoom'u uyarlanır
    BZ = Math.max(0.58, (H / Math.max(600, baseVisH)) * 1.015);
    cam.setZoom(BZ);
    this.focusBase(cam, OFF.own);
    this.makeAmbience();
    this.setupInput();
  }

  /** Vadi üstünde hafifçe süzülen kuzey güneş tozları (statik yeşil zemin hissini kırar, sıfır CPU yükü). */
  makeAmbience() {
    const c = wpt(OFF.own, 7, 7);
    const em = this.add.particles(c.x, c.y, 'glow', {
      x: { min: -580, max: 580 },
      y: { min: -760, max: 520 },
      lifespan: { min: 4200, max: 7200 },
      speedX: { min: 8, max: 22 },
      speedY: { min: -12, max: -3 },
      scale: { start: 0.06, end: 0.14 },
      alpha: { start: 0, end: 0.32, ease: 'Sine.easeInOut' },
      tint: [0xfff2c2, 0xd8ecff, 0xffe094],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 420,
      maxParticles: 18,
    }).setDepth(3900);
    this.worldEmitters.base.push(em);
  }

  /** Kamp veya ana kuleden yükselen şık oyun-içi kaynak / hızlanma yazısı. */
  floatGain(wx, wy, text, color = '#ffe58f') {
    const tx = this.add.text(wx, wy, text, {
      fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
      fontSize: '17px',
      fontStyle: 'bold',
      color,
      stroke: '#102034',
      strokeThickness: 2.5,
    }).setOrigin(0.5).setDepth(4700).setScale(0.75);
    this.tweens.add({
      targets: tx,
      y: wy - 44,
      scaleX: 1.08,
      scaleY: 1.08,
      duration: 240,
      ease: 'Back.easeOut',
    });
    this.tweens.add({
      targets: tx,
      y: wy - 68,
      alpha: 0,
      delay: 420,
      duration: 460,
      ease: 'Cubic.easeOut',
      onComplete: () => tx.destroy(),
    });
  }

  placeGround(key, off) {
    const g = store.manifest[key];
    const img = this.add.image(off.x + g.x, off.y + g.y, key).setOrigin(0, 0).setScale(1 / g.k).setDepth(-10000);
    return key === 'ground' ? this.climate.attachGround(img) : img;
  }

  // Çimen öbekleri: zemin dokusunun rengi yeşilse (yol/toprak değil) ve kule çevresi değilse
  scatterFoliage() {
    this.foliage = new Foliage(this, wpt);
    const g = store.manifest.ground;
    const decor = (store.manifest.decor || []).map((d) => [d.gx, d.gy]);
    const grassy = (gx, gy) => {
      const p = iso(gx, gy);
      const px = Math.round((p.x - g.x) * g.k);
      const py = Math.round((p.y - g.y) * g.k);
      if (px < 0 || py < 0 || px >= g.w * g.k || py >= g.h * g.k) return false;
      const c = this.textures.getPixel(px, py, 'ground');
      return !!c && c.green > c.red * 1.12 && c.green > c.blue * 1.3 && c.alpha > 200;
    };
    const near = (gx, gy) => Math.hypot(gx - 7, gy - 7) < 2.4 || decor.some(([x, y]) => Math.abs(gx - x) < 0.6 && Math.abs(gy - y) < 0.6);
    const area = { x0: -4, x1: 18, y0: -4, y1: 18, skip: near };
    this.foliage.scatter('own', OFF.own, { ...area, skip: (x, y) => near(x, y) || x + y < 40 - 2 * SHIFT }, grassy, 1);
    this.foliage.scatter('enemy', OFF.enemy, { ...area, skip: (x, y) => near(x, y) || x + y > 32 }, grassy, 2);
    // arena: üst yarı rakip üssünün kopyası, alt yarı kendi üssün (SHIFT kaydırmalı); nehir şeridi atlanır
    this.foliage.scatter('arena', OFF.arena, { ...area, skip: (x, y) => near(x, y) || x + y > 32 }, grassy, 3);
    this.foliage.scatter('arena', OFF.arena, { x0: SHIFT - 4, x1: SHIFT + 18, y0: SHIFT - 4, y1: SHIFT + 18,
      skip: (x, y) => near(x - SHIFT, y - SHIFT) || x + y < 40 }, (x, y) => grassy(x - SHIFT, y - SHIFT), 4);
  }

  placeDecor(off, dx, dy, worldTag = 'base') {
    const M = store.manifest;
    const bucket = this.worldObjs?.[worldTag];
    for (const d of M.decor) {
      const s = M.sprites[d.sprite];
      const p = wpt(off, d.gx + dx, d.gy + dy);
      const img = this.add.image(p.x, p.y, d.sprite).setOrigin(s.ax / s.w, s.ay / s.h).setScale(1 / s.k).setDepth(d.depth + dx + dy);
      this.climate.attachSprite(img, d.sprite + '_n', { foliage: !!(d.foliage || s.foliage) });
      if (bucket) bucket.push(img);
    }
  }

  /** Köprü başı mangallarına canlı 20 kare Cycles alevleri, sıcak ışık havuzları ve geçiş okları ekler. */
  makeBridgeFx() {
    const bridges = store.manifest.river?.bridges || [[23, 13], [13, 23]];
    const L2 = 0.96 + 0.14;
    const W2 = 0.56;
    // Her iki dünyada (üs ve arena) dört köşe köprü başı mangalı: canlı Cycles alevi + kar eriten ısı kaynağı
    for (const [off, wTag] of [[OFF.enemy, 'base'], [OFF.arena, 'arena']]) {
      for (const [bx, by] of bridges) {
        for (const es of [-1, 1]) {
          for (const sp of [-1, 1]) {
            const gx = bx + es * L2 + sp * W2;
            const gy = by + es * L2 - sp * W2;
            const p = wpt(off, gx, gy, 38);
            this.climate.addTorch('bridges', p.x, p.y, gx + gy + 2, { scale: 0.29, radius: 175, intensity: 1.05, world: wTag });
          }
        }
      }
    }
    // Hazırlıkta birlik seçildiğinde köprülerden rakip yarıya geçiş yönünü gösteren zarif Northgard okları
    this.bridgeGuides = bridges.map(([bx, by]) => {
      const p = wpt(OFF.enemy, bx, by, 14);
      const g = this.add.graphics({ x: p.x, y: p.y }).setDepth(FOG_DEPTH + 12).setVisible(false);
      return { g, x: p.x, y: p.y };
    });
  }

  updateBridgeGuides(time, s) {
    if (!this.bridgeGuides) return;
    const show = this.mode === 'base' && s.phase === 'prep' && this.sel.size > 0;
    for (const bg of this.bridgeGuides) {
      bg.g.setVisible(show);
      if (!show) continue;
      bg.g.clear();
      const t = (time * 0.0014) % 1;
      for (let k = 0; k < 2; k++) {
        const f = (t + k * 0.5) % 1;
        const y = 44 - f * 108;
        const a = Math.sin(f * Math.PI) * 0.92;
        bg.g.lineStyle(8, 0x09131e, a * 0.72);
        bg.g.beginPath();
        bg.g.moveTo(-26, y + 18);
        bg.g.lineTo(0, y);
        bg.g.lineTo(26, y + 18);
        bg.g.strokePath();
        bg.g.lineStyle(4.5, 0xffd269, a);
        bg.g.beginPath();
        bg.g.moveTo(-25, y + 17);
        bg.g.lineTo(0, y - 1);
        bg.g.lineTo(25, y + 17);
        bg.g.strokePath();
      }
    }
  }

  makeTextures() {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    for (let r = 32; r > 0; r -= 2) {
      g.fillStyle(0xffffff, 0.06);
      g.fillCircle(32, 32, r);
    }
    g.generateTexture('puff', 64, 64);
    g.clear();
    for (let r = 32; r > 0; r -= 2) {
      g.fillStyle(0xffb050, 0.045);
      g.fillCircle(32, 32, r);
    }
    g.generateTexture('glow', 64, 64);
    g.clear();
    g.lineStyle(2, 0x4a2c16, 1);
    g.beginPath();
    g.moveTo(2, 4);
    g.lineTo(22, 4);
    g.strokePath();
    g.fillStyle(0xcfd2d6, 1);
    g.fillTriangle(20, 0.5, 28, 4, 20, 7.5);
    g.fillStyle(0xf2efe6, 1);
    g.fillTriangle(0, 1, 7, 4, 0, 7);
    g.generateTexture('arrow', 28, 8);
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 6, 10);
    g.generateTexture('confetti', 6, 10);
    g.clear();
    g.fillStyle(0x4a463e, 1);
    g.fillCircle(9, 9, 9);
    g.fillStyle(0x8a8578, 1);
    g.fillCircle(7, 7, 6.5);
    g.fillStyle(0xb2ad9f, 1);
    g.fillCircle(5.5, 5.5, 2.5);
    g.generateTexture('stone', 18, 18);
    g.destroy();
  }

  // ---------------------------------------------------------------- giriş (mobil parmak dostu)
  // Sürükle: kamera · iki parmak/tekerlek: yakınlaştır · dokun: birlik seç / kuleye dokun / yükselt
  // Yapı seçiliyken dokun+sürükle: parmak üstü ofsetli önizleme (parmak binayı kapatmaz!)
  // Basılı tut (270ms): altın dolan halka + titreşim → kare seçimi veya yapı kaldırma
  setupInput() {
    this.input.addPointer(1);
    const cam = this.cameras.main;
    let pinch = 0;
    this.edit = null;
    this.pressId = 0;
    this.pinchLockUntil = 0;
    this.holdRing = this.add.graphics().setDepth(5100).setVisible(false);
    this.tetherG = this.add.graphics().setDepth(4950).setVisible(false);
    this.holdState = null;

    const isTouch = (p) => p?.pointerType === 'touch' || window.__IS_MOBILE_APP__ || ('ontouchstart' in window && p?.pointerType !== 'mouse');
    this.isTouchPtr = isTouch;

    const clearHold = () => {
      this.holdState = null;
      this.holdRing.clear().setVisible(false);
    };
    this.clearHold = clearHold;

    this.input.on('pointerdown', (p) => {
      p.moved = 0;
      p.startX = p.x;
      p.startY = p.y;
      p._panActive = false;
      p._lastX = p.x;
      p._lastY = p.y;
      this.panVel = null; // parmak değince kayma anında durur
      this.panSamples = [];
      store.closeTray?.(); // haritaya dokununca kart tepsisi kapanır
      if (this.mode === 'cine') return this.cineSkip?.();
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
        clearHold();
        this.cancelEdit();
        return;
      }
      // Yapı aracı seçiliyse: basılan noktadan (mobilde parmak ucunun üstünde!) hemen önizlemeye başla
      if (store.tool) this.clearSel();
      if (store.tool && this.canEdit() && !this.input.pointer2.isDown) {
        if (this.startEdit(p, store.tool)) {
          store.haptic?.('light');
          return;
        }
      }
      const id = ++this.pressId;
      const touch = isTouch(p);
      const jitterTol = touch ? 18 : 10;
      const holdMs = touch ? 270 : 300;
      this.holdState = { id, ptr: p, t0: this.time.now, dur: holdMs, x: p.x, y: p.y };
      this.time.delayedCall(holdMs, () => {
        if (this.pressId !== id || !p.isDown || p.moved >= jitterTol || this.input.pointer2.isDown) {
          clearHold();
          return;
        }
        clearHold();
        if (this.canEdit()) {
          if (this.startEdit(p)) store.haptic?.('medium');
        } else if (this.mode === 'arena') {
          if (this.startBox(p)) store.haptic?.('medium');
        }
      });
    });

    this.input.on('pointermove', (p) => {
      if (this.mode === 'split' || this.mode === 'cine') return;
      const a = this.input.pointer1;
      const b = this.input.pointer2;
      if (a.isDown && b.isDown) {
        clearHold();
        this.cancelEdit();
        this.pinchLockUntil = this.time.now + 140;
        const d = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        if (pinch && d > 10) {
          this.zoomAt(d / pinch, mx, my);
          if (this.pinchMid) {
            cam.scrollX -= (mx - this.pinchMid.x) / cam.zoom;
            cam.scrollY -= (my - this.pinchMid.y) / cam.zoom;
            this.clampCam();
          }
        }
        pinch = d;
        this.pinchMid = { x: mx, y: my };
        a.moved = b.moved = 99;
        return;
      }
      pinch = 0;
      this.pinchMid = null;
      if (!p.isDown) return;
      // İki parmak bırakılırken tek parmağın ani sıçramasını ve yanlış dokunuşunu engelle
      if (this.time.now < this.pinchLockUntil) {
        p.moved = 99;
        return;
      }
      p.moved = Math.hypot(p.x - (p.startX ?? p.x), p.y - (p.startY ?? p.y));
      if (this.holdState && p.moved >= (isTouch(p) ? 16 : 9)) clearHold();
      if (this.edit) return this.moveEdit(p);
      // Parmak hafif titrerken kamerayı hemen oynatma; ölü bölge aşılınca sıfır sıçrama ile pürüzsüz başla!
      const deadzone = isTouch(p) ? 6 : 3;
      if (!p._panActive) {
        if (p.moved < deadzone) return;
        p._panActive = true;
        p._lastX = p.x;
        p._lastY = p.y;
        return;
      }
      const dx = (p.x - p._lastX) / cam.zoom;
      const dy = (p.y - p._lastY) / cam.zoom;
      p._lastX = p.x;
      p._lastY = p.y;
      if (dx === 0 && dy === 0) return;
      cam.scrollX -= dx;
      cam.scrollY -= dy;
      this.clampCam();
      const now = performance.now();
      if (!this.panSamples) this.panSamples = [];
      this.panSamples.push({ t: now, dx, dy });
      const cutoff = now - 75;
      while (this.panSamples.length > 1 && this.panSamples[0].t < cutoff) this.panSamples.shift();
    });

    this.input.on('pointerup', (p) => {
      pinch = 0;
      p._panActive = false;
      this.pressId++;
      clearHold();
      if (this.edit) return this.endEdit(p);
      const tapTol = isTouch(p) ? 18 : 12;
      if (this.time.now < this.pinchLockUntil) {
        this.panSamples = [];
        p.moved = 0;
        return;
      }
      const samples = this.panSamples;
      const now = performance.now();
      if ((p.moved || 0) >= tapTol && samples && samples.length) {
        const last = samples[samples.length - 1];
        if (now - last.t < 90) {
          let sumDx = 0;
          let sumDy = 0;
          for (let i = 0; i < samples.length; i++) {
            sumDx += samples[i].dx;
            sumDy += samples[i].dy;
          }
          const span = Math.max(16, now - samples[0].t);
          this.panVel = {
            x: Phaser.Math.Clamp(sumDx / span, -2.4, 2.4),
            y: Phaser.Math.Clamp(sumDy / span, -2.4, 2.4),
          };
        }
      }
      this.panSamples = [];
      if ((p.moved || 0) < tapTol) this.onTap(p);
      p.moved = 0;
    });

    this.input.on('gameout', () => { clearHold(); });
    this.input.on('wheel', (p, _o, _dx, dy) => {
      if (this.mode === 'base' || this.mode === 'arena') this.zoomAt(Math.exp(-dy * 0.0015), p.x, p.y);
    });
  }

  /** Dokunmatik ekranda parmağın binayı kapatmaması için nişan noktasını parmağın hafifçe üstüne taşır. */
  editWorldPt(p) {
    const cam = this.cameras.main;
    const touch = this.isTouchPtr?.(p);
    const liftY = touch ? 64 : 0;
    const w = cam.getWorldPoint(p.x, Math.max(24, p.y - liftY));
    if (touch) {
      const f = cam.getWorldPoint(p.x, p.y);
      this.tetherG.clear().setVisible(true);
      this.tetherG.lineStyle(2 / cam.zoom, 0xf2cf78, 0.42).lineBetween(f.x, f.y, w.x, w.y);
      this.tetherG.fillStyle(0xf2cf78, 0.55).fillCircle(f.x, f.y, 6 / cam.zoom);
      this.tetherG.lineStyle(1.8 / cam.zoom, 0xfff4d0, 0.7).strokeCircle(f.x, f.y, 12 / cam.zoom);
    } else {
      this.tetherG.clear().setVisible(false);
    }
    return w;
  }

  /** Dokunulan noktada kısa, zarif altın dokunma dalgası (mobil dokunma geri bildirimi). */
  tapRipple(wx, wy, col = 0xf2cf78) {
    const g = this.add.graphics({ x: wx, y: wy }).setDepth(4550);
    g.lineStyle(2.6, col, 0.85).strokeEllipse(0, 0, 26, 13);
    this.tweens.add({
      targets: g, scaleX: 2.3, scaleY: 2.3, alpha: 0, duration: 320, ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  canEdit() {
    const s = store.state;
    return !!s && (s.phase === 'prep' || s.phase === 'waiting') && this.mode === 'base';
  }

  myPoints() {
    return store.state?.points?.[store.myTeam] ?? 0;
  }

  startEdit(p, tool = 0) {
    if (!this.canEdit()) return false;
    const w = tool ? this.editWorldPt(p) : this.cameras.main.getWorldPoint(p.x, p.y);
    const c = this.barriers.toGrid(w.x, w.y);
    if (isCamp(tool)) {
      // Kamp: mobilde parmak ucunun üstünde net 2x2 önizleme, bırakınca kurulur
      const a = this.barriers.campAnchor(w.x, w.y);
      this.edit = { mode: 'camp', code: tool, at: a, ok: false };
      this.barriers.showGrid(true);
      this.edit.ok = this.barriers.drawCampGhost(a.x, a.y, tool, this.myPoints());
      return true;
    }
    if (!tool) {
      const hit = this.barriers.pickOwn(w.x, w.y);
      if (hit) {
        this.edit = { mode: 'remove', cell: hit };
        this.barriers.markRemove(hit.x, hit.y);
        return true;
      }
      // boş zeminde uzun basış: kare çizerek birlik seç
      return this.startBox(p);
    } else if (this.barriers.ownAt(c.x, c.y)) {
      this.tetherG?.clear().setVisible(false);
      return false; // seçiliyken bariyere dokunmak yine yükseltir
    }
    if (!canBuildAt(c.x, c.y)) {
      this.tetherG?.clear().setVisible(false);
      return false;
    }
    const tier = tool || 1;
    this.edit = { mode: 'draw', tier, start: c, end: c, cells: [] };
    this.barriers.showGrid(true);
    this.edit.cells = this.barriers.drawGhost(lineOrRect(c, c), this.myPoints(), tier);
    return true;
  }

  // ---------------------------------------------------------------- birlik seçimi ve hareket emri
  selectable(key, u) {
    if (this.mode === 'base') return key[0] === 'o';
    if (this.mode === 'arena') return key[0] === 'a' && u.kind.endsWith(store.myTeam);
    return false;
  }

  /** Yakınlaştırmaya duyarlı başparmak dostu birlik seçme alanı (~28 ekran px garanti!). */
  unitAt(wx, wy) {
    const z = Math.max(0.45, this.cameras.main.zoom || 1);
    const rx = Math.max(24, 28 / z);
    let best = null;
    let bd = 1e9;
    for (const [key, u] of this.units) {
      if (!this.selectable(key, u)) continue;
      const dx = wx - u.c.x;
      const dy = wy - (u.c.y - u.h * 0.45);
      const ry = Math.max(u.h * 0.62 + 8, 28 / z);
      if (Math.abs(dx) > rx || Math.abs(dy) > ry) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = key;
      }
    }
    return best;
  }

  setSel(key, on) {
    const u = this.units.get(key);
    if (!u) return;
    if (on) {
      this.sel.add(key);
      if (!u.ring) {
        u.ring = this.selui.makeRing(u);
        u.c.addAt(u.ring, 0);
        u.mark = this.selui.makeMark(u);
        u.c.add(u.mark);
      }
      u.ring.setVisible(true);
      u.mark.setVisible(true);
    } else {
      this.sel.delete(key);
      if (u.ring) u.ring.setVisible(false);
      if (u.mark) u.mark.setVisible(false);
    }
  }

  clearSel() {
    for (const k of [...this.sel]) this.setSel(k, false);
    this.sel.clear();
  }

  startBox(p) {
    const g = this.add.graphics().setDepth(5000);
    this.edit = { mode: 'box', sx: p.x, sy: p.y, ex: p.x, ey: p.y, g };
    this.drawBox();
    return true;
  }

  drawBox() {
    const e = this.edit;
    const cam = this.cameras.main;
    const a = cam.getWorldPoint(Math.min(e.sx, e.ex), Math.min(e.sy, e.ey));
    const b = cam.getWorldPoint(Math.max(e.sx, e.ex), Math.max(e.sy, e.ey));
    e.rect = { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
    e.g.clear();
    e.g.fillStyle(0xf2cf78, 0.12).fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    e.g.lineStyle(2.5 / cam.zoom, 0xf2cf78, 0.85).strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    // köşe çentikleri: kutunun sınırı küçükken de okunur
    const k = 14 / cam.zoom;
    e.g.lineStyle(4.5 / cam.zoom, 0xffe49c, 1);
    for (const [x, y, sx, sy] of [[a.x, a.y, 1, 1], [b.x, a.y, -1, 1], [a.x, b.y, 1, -1], [b.x, b.y, -1, -1]]) {
      e.g.lineBetween(x, y, x + sx * k, y);
      e.g.lineBetween(x, y, x, y + sy * k);
    }
    this.selui.previewBox(e.rect);
    if (!e.t) e.t = this.add.text(0, 0, '', { fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", fontStyle: 'bold', fontSize: '14px', color: '#faf3e3', stroke: '#102034', strokeThickness: 2.5 }).setOrigin(0, 1).setDepth(5001);
    e.t.setText(e.count ? `${e.count} birlik` : '').setScale(1 / cam.zoom).setPosition(a.x + 4 / cam.zoom, a.y - 4 / cam.zoom);
  }

  endBox() {
    const r = this.edit.rect;
    this.selui.previewBox(null);
    this.clearSel();
    for (const [key, u] of this.units) {
      if (!this.selectable(key, u)) continue;
      const y = u.c.y - u.h * 0.3;
      if (u.c.x >= r.x0 && u.c.x <= r.x1 && y >= r.y0 && y <= r.y1) this.setSel(key, true);
    }
  }

  // Seçili birlikleri dokunulan noktaya gönder
  /** Üs dünyasında nehrin rakip tarafı mı? (kendi üs koordinatında x+y < 36 - 2·SHIFT) */
  enemySide(w) {
    const a = (w.x - OFF.own.x) / TW2;
    const b = (w.y - OFF.own.y) / TH2;
    return b < 36 - 2 * SHIFT; // b = x + y
  }

  /** Saldırı emri: seçili birlikler rakip tarafa gönderilir → savaş başlar (iki ordu da arenaya). */
  orderAttack(w) {
    const units = [...this.sel].map((k) => this.units.get(k)).filter((u) => u && !u.dying);
    const a = (w.x - OFF.own.x) / TW2;
    const b = (w.y - OFF.own.y) / TH2;
    this.selui.showOrder(units, { x: (a + b) / 2, y: (b - a) / 2 }, (gx, gy) => wpt(OFF.own, gx, gy), 1, true);
    store.send({ type: 'attack' });
    store.tap?.();
  }

  command(w) {
    const arena = this.mode === 'arena';
    const off = arena ? OFF.arena : OFF.own;
    const a = (w.x - off.x) / TW2;
    const b = (w.y - off.y) / TH2;
    let x = (a + b) / 2;
    let y = (b - a) / 2;
    if (arena && store.myTeam === 'blue') {
      x = 36 - x;
      y = 36 - y;
    }
    const ids = [...this.sel].map((k) => Number(k.slice(1)));
    store.send({ type: 'move', ids, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
    // önizleme: her birliğin yuvası ve yolu (sunucudaki dizilişle aynı); rakip kuleye yakınsa saldırı işareti
    const flip = arena && store.myTeam === 'blue';
    const enemy = store.myTeam === 'red' ? { x: 7, y: 7 } : { x: 29, y: 29 };
    const attack = arena && Math.hypot(x - enemy.x, y - enemy.y) < 3;
    const units = [...this.sel].map((k) => this.units.get(k)).filter((u) => u && !u.dying);
    const shown = flip ? { x: 36 - x, y: 36 - y } : { x, y };
    this.selui.showOrder(units, shown, (gx, gy) => wpt(off, gx, gy), flip ? -1 : 1, attack);
    store.sfx?.order();
    store.tap?.();
  }

  moveEdit(p) {
    const e = this.edit;
    if (e.mode === 'box') {
      e.ex = p.x;
      e.ey = p.y;
      return this.drawBox();
    }
    const w = e.mode === 'remove' ? this.cameras.main.getWorldPoint(p.x, p.y) : this.editWorldPt(p);
    const c = this.barriers.toGrid(w.x, w.y);
    if (e.mode === 'remove') {
      const back = this.barriers.pickOwn(w.x, w.y);
      const a = back && this.barriers.ownAt(back.x, back.y);
      const b = this.barriers.ownAt(e.cell.x, e.cell.y);
      if (!a || !b || a.x !== b.x || a.y !== b.y) this.cancelEdit();
      return;
    }
    if (e.mode === 'camp') {
      const a = this.barriers.campAnchor(w.x, w.y);
      if (a.x === e.at.x && a.y === e.at.y) return;
      e.at = a;
      e.ok = this.barriers.drawCampGhost(a.x, a.y, e.code, this.myPoints());
      store.haptic?.('light');
      return;
    }
    if (c.x === e.end.x && c.y === e.end.y) return;
    e.end = c;
    e.cells = this.barriers.drawGhost(lineOrRect(e.start, c), this.myPoints(), e.tier);
    store.haptic?.('light');
  }

  endEdit() {
    const e = this.edit;
    if (e.mode === 'box') {
      this.endBox();
      if (this.sel.size) store.haptic?.('medium');
      return this.cancelEdit();
    }
    if (e.mode === 'draw' && e.cells.length) {
      store.send({ type: 'build', cells: e.cells, tier: e.tier });
      this.cameras.main.shake(75, 0.0018);
      for (const [x, y] of e.cells) {
        const q = wpt(OFF.own, x, y);
        this.burst(q.x, q.y - 10, 0xc8a070, 4);
      }
    } else if (e.mode === 'camp' && e.ok) {
      store.send({ type: 'camp', x: e.at.x, y: e.at.y, code: e.code });
      this.cameras.main.shake(105, 0.0026);
      const q = wpt(OFF.own, e.at.x + 0.5, e.at.y + 0.5);
      this.tapRipple(q.x, q.y, 0xffd878);
      this.burst(q.x, q.y - 20, 0xc8a070, 24);
      this.confetti(q.x, q.y - 80, 0xffd34a);
    } else if (e.mode === 'remove') {
      store.send({ type: 'remove', x: e.cell.x, y: e.cell.y });
      store.haptic?.('medium');
      const q = wpt(OFF.own, e.cell.x, e.cell.y);
      this.burst(q.x, q.y - 30, 0x9a8a70, 16);
    }
    this.cancelEdit();
  }

  cancelEdit() {
    this.tetherG?.clear().setVisible(false);
    if (!this.edit) return;
    if (this.edit.g) this.edit.g.destroy();
    if (this.edit.t) this.edit.t.destroy();
    if (this.edit.mode === 'box') this.selui.previewBox(null);
    this.edit = null;
    this.barriers.clearGhost();
    this.barriers.showGrid(false);
  }

  // ---------------------------------------------------------------- yakınlaştırma
  // Sınırlar: en uzakta ekran haritayla tam dolar (kenar dışı görünmez), en yakında birlikler ayrıntılı görünür.
  fullMapRect() {
    const b = store.manifest.ground;
    const top = this.mode === 'arena' ? OFF.arena : OFF.enemy; // her iki modda da üst yarı = rakip tarafı
    return { x: top.x + b.x, y: top.y + b.y, w: b.w, h: b.h + iso(SHIFT, SHIFT).y };
  }

  /**
   * İzcinin açtığı en kuzey satıra göre üs modunda izin verilen kuzey kamera sınırı:
   *   - Hiç parça açılmadıysa (0/12): kendi üssün + nehir/köprüler + hemen üstünde 1 kapalı bulut kuşağı
   *   - Satır 3 açıldıysa (9,10,11): Satır 3 + üstündeki kapalı Satır 2 bulut duvarına kadar genişler
   *   - Satır 2 açıldıysa (6,7,8): Satır 2 + üstündeki kapalı Satır 1 bulut duvarına kadar genişler
   *   - Satır 1 veya 0 açıldıysa: tüm kuzey sahası açılır.
   */
  targetFogTopY() {
    const fullTop = OFF.enemy.y + store.manifest.ground.y;
    const baseVTop = H > 1360 ? 17.5 : 21.5; // uzun telefonlarda iki köprü birden ekrana ferahça sığar!
    if (!this.fog) return Math.max(fullTop, OFF.enemy.y + baseVTop * TH2);
    let minRow = 4;
    for (const i of this.fog.open) {
      const row = Math.floor(i / 3);
      if (row < minRow) minRow = row;
    }
    if (minRow <= 1) return fullTop;
    const vTop = minRow === 4 ? baseVTop : minRow === 3 ? 6.5 : -6.0;
    return Math.max(fullTop, OFF.enemy.y + vTop * TH2);
  }

  updateFogBounds(animate) {
    const want = this.targetFogTopY();
    if (this.fogTopY == null) {
      this.fogTopY = want;
      return;
    }
    if (Math.abs(want - this.fogTopY) < 2) return;
    if (this.fogBoundProxy) this.tweens.killTweensOf(this.fogBoundProxy);
    if (animate && this.mode === 'base' && want < this.fogTopY) {
      const proxy = { y: this.fogTopY };
      this.fogBoundProxy = proxy;
      this.tweens.add({
        targets: proxy,
        y: want,
        duration: 950,
        ease: 'Cubic.easeOut',
        onUpdate: () => {
          this.fogTopY = proxy.y;
          this.clampCam();
        },
        onComplete: () => {
          this.fogTopY = want;
          this.clampCam();
        },
      });
    } else {
      this.fogTopY = want;
      if (this.mode === 'base') this.clampCam();
    }
  }

  mapRect() {
    const r = this.fullMapRect();
    if (this.mode === 'base' && this.fogTopY != null) {
      const y0 = Math.max(r.y, this.fogTopY);
      const bottom = r.y + r.h;
      return { x: r.x, y: y0, w: r.w, h: Math.max(600, bottom - y0) };
    }
    return r;
  }

  minZoom() {
    const r = this.mapRect();
    // 'cover': en uzakta bile ekran tamamen çimle dolu kalır, harita kenarının dışı (siyah) asla görünmez
    return Math.max(W / r.w, H / r.h) * 1.001;
  }

  /** Ekrandaki (sx, sy) noktasının altındaki dünya noktası yerinde kalacak şekilde yakınlaştırır. */
  zoomAt(f, sx, sy) {
    const cam = this.cameras.main;
    const z0 = cam.zoom;
    const z1 = Phaser.Math.Clamp(z0 * f, this.minZoom(), 2.4);
    if (Math.abs(z1 - z0) < 1e-4) return;
    // merkez kaydırmadan hesaplanır (midPoint yalnız çizimde güncellenir, sürüklemeden sonra eski kalır)
    const cx = cam.scrollX + cam.width / 2;
    const cy = cam.scrollY + cam.height / 2;
    const wx = cx + (sx - cam.x - cam.width / 2) / z0;
    const wy = cy + (sy - cam.y - cam.height / 2) / z0;
    cam.setZoom(z1);
    cam.centerOn(wx - (sx - cam.x - cam.width / 2) / z1, wy - (sy - cam.y - cam.height / 2) / z1);
    this.clampCam();
  }

  zoomBy(f) {
    this.zoomAt(f, W / 2, H / 2);
  }

  /** Yumuşak yakınlaştırma (logaritmik ara değer: hız algısı sabit). */
  zoomTo(z, sx, sy, dur = 260) {
    const cam = this.cameras.main;
    this.tweens.killTweensOf(this.zoomTw || {});
    const from = Math.log(cam.zoom);
    const to = Math.log(Phaser.Math.Clamp(z, this.minZoom(), 2.4));
    let last = from;
    this.zoomTw = this.tweens.addCounter({
      from: 0, to: 1, duration: dur, ease: 'Cubic.easeOut',
      onUpdate: (tw) => {
        const v = from + (to - from) * tw.getValue();
        this.zoomAt(Math.exp(v - last), sx, sy);
        last = v;
      },
    });
  }

  /** Tüm harita: en uzak görünüm, haritanın ortasına. */
  zoomFit() {
    const cam = this.cameras.main;
    const r = this.mapRect();
    const z0 = cam.zoom;
    const z1 = this.minZoom();
    const c0 = { x: cam.scrollX + cam.width / 2, y: cam.scrollY + cam.height / 2 };
    const c1 = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    this.tweens.addCounter({
      from: 0, to: 1, duration: 420, ease: 'Cubic.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue();
        cam.setZoom(Math.exp(Math.log(z0) + (Math.log(z1) - Math.log(z0)) * t));
        cam.centerOn(c0.x + (c1.x - c0.x) * t, c0.y + (c1.y - c0.y) * t);
        this.clampCam();
      },
    });
  }

  clampCam() {
    const cam = this.cameras.main;
    if (this.mode === 'split' || this.mode === 'cine') return;
    const mz = this.minZoom();
    if (cam.zoom < mz) cam.setZoom(mz);
    const r = this.mapRect();
    const vw = cam.width / cam.zoom;
    const vh = cam.height / cam.zoom;
    const c = { x: cam.scrollX + cam.width / 2, y: cam.scrollY + cam.height / 2 };
    const clamp = (v, lo, size, view) => (view >= size ? lo + size / 2 : Phaser.Math.Clamp(v, lo + view / 2, lo + size - view / 2));
    cam.centerOn(clamp(c.x, r.x, r.w, vw), clamp(c.y, r.y, r.h, vh));
  }


  onTap(p) {
    const s = store.state;
    if (!s || (this.mode !== 'base' && this.mode !== 'arena')) return;
    const w = this.cameras.main.getWorldPoint(p.x, p.y);
    if (!store.tool) {
      const uk = this.unitAt(w.x, w.y);
      if (uk) {
        store.haptic?.('light');
        return this.selui.tapUnit(uk);
      }
      if (this.mode === 'base' && s.phase === 'prep' && this.enemySide(w)) {
        if (this.sel.size) return this.orderAttack(w);
        this.tapRipple(w.x, w.y, 0xffd269);
        store.haptic?.('light');
        store.banner?.('Askerlerini seç, sonra buraya dokun', '#f3d48a', true);
        return;
      }
      if (this.sel.size) return this.command(w);
      // boş zemine çift dokunuş: oraya yakınlaş; zaten yakınsa tüm haritayı göster
      const now = this.time.now;
      const lt = this.lastGroundTap;
      if (lt && now - lt.t < 340 && Math.hypot(p.x - lt.x, p.y - lt.y) < 48) {
        this.lastGroundTap = null;
        store.haptic?.('light');
        const cam = this.cameras.main;
        if (cam.zoom >= 1.25) this.zoomFit();
        else this.zoomTo(cam.zoom * 1.85, p.x, p.y, 320);
        return;
      }
      this.lastGroundTap = { t: now, x: p.x, y: p.y };
    }
    if (this.mode !== 'base') return;
    // Bariyere dokun: bir kademe yükselt (çit → taş → okçu → ateşli okçu → iki katlı → mancınık)
    if (this.canEdit()) {
      const hit = this.barriers.pickOwn(w.x, w.y);
      if (hit) {
        const c = this.barriers.ownAt(hit.x, hit.y);
        const q = wpt(OFF.own, hit.x, hit.y);
        if (isCamp(c.tier)) {
          store.haptic?.('light');
          this.tapRipple(q.x, q.y, 0xf2cf78);
          this.burst(q.x, q.y - 40, 0xfff1c0, 8);
          return;
        }
        if (c.tier < MAX_TIER && this.myPoints() >= TIER_COST[c.tier + 1]) {
          store.send({ type: 'upgrade', x: hit.x, y: hit.y });
          this.tapRipple(q.x, q.y, 0xffd34a);
          this.confetti(q.x, q.y - 60, 0xffd34a);
        } else {
          store.haptic?.('light');
          this.tapRipple(q.x, q.y, 0xff5a42);
          this.burst(q.x, q.y - 30, 0xff5040, 8);
        }
        return;
      }
    }
    const t = this.towers.own;
    if (s.phase !== 'prep' || !t) return;
    if (!t.img.getBounds().contains(w.x, w.y)) {
      this.tapRipple(w.x, w.y, 0xf2cf78);
      return;
    }
    store.tap();
    store.sfx?.towerTap();
    const s0 = t.scale;
    this.tweens.killTweensOf(t.img);
    t.img.setScale(s0);
    this.tweens.add({ targets: t.img, scaleX: s0 * 1.055, scaleY: s0 * 0.945, duration: 75, yoyo: true, ease: 'Sine.easeOut' });
    this.tapRipple(t.door.x, t.door.y + 8, 0xffd878);
    this.burst(t.door.x, t.door.y, 0xfff1c0, 7);
    this.floatGain(t.door.x, t.top.y + 18, '+HIZ', '#ffe89c');
  }

  // ---------------------------------------------------------------- kuleler
  makeTower(off, gx, gy, team, level, slotKey = '') {
    const M = store.manifest;
    const t = M.towers[`${team}_${level}`];
    const s = M.sprites[t.sprite];
    const p = wpt(off, gx, gy);
    const scale = 1 / s.k;
    const img = this.add.image(p.x, p.y, t.sprite).setOrigin(s.ax / s.w, s.ay / s.h).setScale(scale).setDepth(gx + gy);
    this.climate.attachSprite(img, t.sprite + '_n', { alwaysShader: true });
    const at = (o) => ({ x: p.x + o[0], y: p.y + o[1] });
    const ch = at(t.chimney);
    const smoke = this.add
      .particles(ch.x, ch.y, 'puff', {
        lifespan: 3200,
        speedX: { min: 6, max: 18 },
        speedY: { min: -30, max: -18 },
        scale: { start: 0.18, end: 0.8 },
        alpha: { start: 0.45, end: 0 },
        rotate: { min: 0, max: 360 },
        frequency: 240,
        tint: 0xe6e2da,
      })
      .setDepth(2000);
    // Ana kule meşaleleri + avlu ateş çanağı: canlı 20 kare Cycles alevi + kar eriten dinamik ışık havuzu
    const worldTag = slotKey.startsWith('arena') ? 'arena' : 'base';
    const torchGroup = 'tower_' + (slotKey || `${team}_${gx}_${gy}`);
    this.climate.clearTorchGroup(torchGroup);
    const tPts = (t.torches && t.torches.length) ? t.torches : (t.lanterns || []);
    const glows = tPts.map((l, idx) => {
      const q = at(l);
      const isBrazier = idx >= 2;
      this.climate.addTorch(torchGroup, q.x, q.y, gx + gy + 0.45, {
        scale: isBrazier ? 0.34 : 0.22,
        radius: isBrazier ? 235 : 185,
        intensity: isBrazier ? 1.15 : 0.88,
        world: worldTag,
      });
      return null;
    }).filter(Boolean);
    const bar = this.add.graphics().setDepth(3000);
    return { img, smoke, glows, torchGroup, bar, scale, team, worldTag, x0: p.x, shootPt: at(t.shoot), top: at(t.top), door: { x: p.x, y: p.y - 20 }, base: p, hp: -1, def: t, state: 'intact', fires: [], depth: gx + gy };
  }

  // Can oranına göre hasar durumu (intact > %66, damaged > %33, ruined): sprite değişir, yıkıkta ateş ve duman çıkar
  setTowerState(t, ratio) {
    const states = t.def.states;
    if (!states) return;
    let state = 'intact';
    for (const [name, st] of Object.entries(states)) if (ratio <= st.below && st.below <= states[state].below) state = name;
    if (state === t.state) return;
    t.state = state;
    const st = states[state];
    const s = store.manifest.sprites[st.sprite];
    if (!s || !this.textures.exists(st.sprite)) return;
    t.img.setTexture(st.sprite).setOrigin(s.ax / s.w, s.ay / s.h);
    this.climate.setSpriteNormal(t.img, st.sprite + '_n');
    for (const fx of t.fires) fx.destroy();
    t.fires = (st.fires || []).map((o) => {
      const x = t.base.x + o[0];
      const y = t.base.y + o[1];
      const flame = this.add
        .particles(x, y, 'puff', {
          lifespan: 520,
          speedY: { min: -60, max: -30 },
          speedX: { min: -8, max: 8 },
          scale: { start: 0.16, end: 0.02 },
          alpha: { start: 0.9, end: 0 },
          tint: [0xffd27a, 0xff8a30, 0xff5a1a],
          blendMode: Phaser.BlendModes.ADD,
          frequency: 45,
        })
        .setDepth(t.depth + 0.6);
      const smoke = this.add
        .particles(x, y - 14, 'puff', {
          lifespan: 2600,
          speedY: { min: -36, max: -20 },
          speedX: { min: 4, max: 16 },
          scale: { start: 0.2, end: 0.9 },
          alpha: { start: 0.5, end: 0 },
          tint: 0x2d2a28,
          frequency: 170,
        })
        .setDepth(2000);
      return {
        destroy: () => (flame.destroy(), smoke.destroy()),
        setOn: (on) => {
          flame.setActive(on).setVisible(on);
          smoke.setActive(on).setVisible(on);
        },
      };
    });
    if (state !== 'intact') this.burst(t.base.x, t.base.y - 30, 0x8a7a66, 14);
  }

  destroyTower(t) {
    if (!t) return;
    if (t.torchGroup) this.climate.clearTorchGroup(t.torchGroup);
    t.img.destroy();
    t.smoke.destroy();
    t.bar.destroy();
    for (const g of t.glows) g.destroy();
    for (const fx of t.fires) fx.destroy();
  }

  syncTowers(s) {
    const me = store.myTeam;
    const level = Math.min(5, 2 + Math.max(1, s.round));
    const key = `${me}_${level}`;
    if (key === this.towerKey) return;
    this.towerKey = key;
    for (const t of Object.values(this.towers)) this.destroyTower(t);
    const en = other(me);
    this.towers = {
      own: this.makeTower(OFF.own, 7, 7, me, level, 'own'),
      enemy: this.makeTower(OFF.enemy, 7, 7, en, level, 'enemy'),
      arenaOwn: this.makeTower(OFF.arena, ...OWN_A, me, level, 'arenaOwn'),
      arenaEnemy: this.makeTower(OFF.arena, ...EN_A, en, level, 'arenaEnemy'),
    };
    this.syncWorldVisibility(this.mode || 'base');
  }

  arenaTower(team) {
    return team === store.myTeam ? this.towers.arenaOwn : this.towers.arenaEnemy;
  }

  drawTowerBar(t, hp, max, show) {
    const b = t.bar;
    b.clear();
    if (!show) return;
    const w = 110;
    const x = t.base.x - w / 2;
    const y = t.top.y - 26;
    b.fillStyle(0x000000, 0.6);
    b.fillRoundedRect(x - 2, y - 2, w + 4, 11, 4);
    b.fillStyle(TEAM_HEX[t.team], 1);
    b.fillRoundedRect(x, y, w * Math.max(0, hp / max), 7, 3);
  }

  shakeTower(t) {
    this.tweens.killTweensOf(t.img);
    this.tweens.add({ targets: t.img, x: { from: t.x0 - 2.5, to: t.x0 + 2.5 }, duration: 45, yoyo: true, repeat: 2, onComplete: () => (t.img.x = t.x0) });
    this.burst(t.base.x + (Math.random() - 0.5) * 70, t.base.y - 20, 0xb89a72, 6);
  }

  // ---------------------------------------------------------------- birimler
  createUnit(key, kind, off, x, y) {
    const u = store.manifest.units[kind];
    const p = wpt(off, x, y);
    const spr = this.add.sprite(0, 0, 'u_' + kind, UnitArt.firstFrame(kind)).setOrigin(u.ax / u.fw, u.ay / u.fh).setScale(1 / u.k);
    this.climate.attachSprite(spr, 'u_' + kind + '_n', { unit: true, snowMul: 0.95 });
    const bar = this.add.graphics();
    const head = HEAD[kind.split('_')[0]] || u.ay / u.k;
    const c = this.add.container(p.x, p.y, [spr, bar]).setDepth(x + y);
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 300 });
    const unit = {
      key, kind, off, c, spr, bar, cx: x, cy: y, tx: x, ty: y, fx: x, fy: y + 1, hp: 1, max: 1, atk: false,
      face: 'front', flip: false, anim: '', barY: -head - 8, h: head, ring: null, col: kind.endsWith('red') ? TEAM_HEX.red : TEAM_HEX.blue,
    };
    Brain.init(unit);
    // Vuruş karesinde kılıç izi
    const hit = UnitArt.meta(kind, 'attack')?.hit;
    if (hit !== undefined && isSword(kind)) {
      spr.on('animationupdate', (anim, frame) => {
        if (frame.index - 1 === hit && anim.key.includes('_attack_') && !unit.dying) {
          this.fx.slash(unit);
          hitStop(this, unit, this.meleeVictim(unit), isKnight(kind));
        }
      });
    }
    this.units.set(key, unit);
    return unit;
  }

  // Vuruş karesinde kılıcın değdiği düşman: baktığı noktaya en yakın, aynı dünyadaki rakip
  meleeVictim(u) {
    const team = u.kind.endsWith('red') ? 'red' : 'blue';
    let best = null;
    let bd = 1.1;
    for (const v of this.units.values()) {
      if (v === u || v.off !== u.off || v.dying || v.kind.endsWith(team)) continue;
      const d = Math.hypot(v.cx - u.fx, v.cy - u.fy);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  drawBar(u) {
    const b = u.bar;
    b.clear();
    if (u.hp >= u.max) return;
    const w = 26;
    b.fillStyle(0x000000, 0.65);
    b.fillRoundedRect(-w / 2 - 1, u.barY - 1, w + 2, 6, 2);
    b.fillStyle(u.col, 1);
    b.fillRoundedRect(-w / 2, u.barY, w * Math.max(0, u.hp / u.max), 4, 2);
  }

  syncUnits(s) {
    const me = store.myTeam;
    const en = other(me);
    const seen = new Set();
    const put = (key, kind, off, x, y, extra) => {
      seen.add(key);
      const u = this.units.get(key) || this.createUnit(key, kind, off, x, y);
      if (u.tx !== undefined) {
        // sunucu 10 Hz: bir sonraki güncellemeye kadar sabit hızla git (üstel yumuşatmadaki hızlanma/yavaşlama yok)
        const d = Math.hypot(x - u.cx, y - u.cy);
        u.spd = d > 2.5 ? Infinity : d / 0.1;
      }
      u.tx = x;
      u.ty = y;
      if (extra) {
        u.atk = extra.atk;
        u.fx = extra.fx;
        u.fy = extra.fy;
        u.burn = extra.burn;
        if (extra.st !== u.st) {
          u.st = extra.st;
          this.fx.stars(u, u.st === 1);
        }
        if (u.hp !== extra.hp || u.max !== extra.max) {
          const drop = u.hp - extra.hp;
          if (u.synced && drop >= 3 && extra.hp > 0) this.onHurt(u, drop / extra.max);
          u.synced = true;
          u.hp = extra.hp;
          u.max = extra.max;
          this.drawBar(u);
        }
      }
    };
    for (const [id, x, y, k] of s.base[me]) put('o' + id, UNIT_SPRITE[k || 0] + me, OFF.own, x, y);
    for (const [id, x, y, k] of s.base[en]) put('n' + id, UNIT_SPRITE[k || 0] + en, OFF.enemy, 14 - x, 14 - y); // bakış çerçevesi (aynalı)
    const flip = me === 'blue';
    const D = (v) => (flip ? 36 - v : v);
    for (const [id, ti, x, y, hp, max, atk, fx, fy, burn, k, hold, st] of s.units) {
      const team = ti === 0 ? 'red' : 'blue';
      put('a' + id, UNIT_SPRITE[k || 0] + team, OFF.arena, D(x), D(y), { atk: !!atk, fx: D(fx), fy: D(fy), hp, max, burn: !!burn, st: st || 0 });
    }
    for (const [key, u] of this.units) {
      if (seen.has(key)) continue;
      if (key[0] === 'a') {
        this.lastPos.set(key, { x: u.cx, y: u.cy });
        this.time.delayedCall(1500, () => this.lastPos.delete(key));
        if (this.deadIds.has(Number(key.slice(1)))) {
          this.sel.delete(key);
          this.units.delete(key);
          this.killUnit(u);
          continue;
        }
        if (s.phase === 'battle') this.burst(u.c.x, u.c.y - 14, 0xb0a090, 14);
      }
      this.sel.delete(key);
      u.c.destroy();
      this.units.delete(key);
    }
  }

  // Darbe aldı: kan, kısa kırmızı parlama, boştaysa acı animasyonu
  onHurt(u, amount) {
    this.fx.blood(u, amount);
    if (!u.burn) {
      u.spr.setTint(0xff8080);
      this.time.delayedCall(90, () => u.spr.active && !u.burn && u.spr.clearTint());
    }
    if (!u.atk && u.v < 0.25 && u.st !== 1) Brain.once(u, 'hurt', 1);
  }

  // Ölüm: kan, birikinti, ölüm animasyonu (son karede yerde kalır), sonra solar
  killUnit(u) {
    u.dying = true;
    u.bar.clear();
    if (u.ring) u.ring.setVisible(false);
    if (u.mark) u.mark.setVisible(false);
    this.fx.stars(u, false);
    u.spr.clearTint();
    UnitArt.flip(u.spr, !!u.flip);
    this.fx.blood(u, 1.1);
    this.fx.splat(u.off, u.cx, u.cy, isKnight(u.kind) ? 1.6 : 1.0);
    this.corpses.add(u);
    const done = () => {
      u.c.destroy();
      this.corpses.delete(u);
    };
    const key = UnitArt.key(u.kind, 'death', u.face);
    if (key && key.includes('_death_')) {
      u.one = { name: 'death', prio: 9 };
      u.spr.anims.timeScale = 1;
      u.spr.play({ key, repeat: 0 });
      u.c.setDepth(u.cx + u.cy - 0.4);
      this.tweens.add({ targets: u.c, alpha: 0, delay: 4200, duration: 1000, onComplete: done });
    } else {
      this.burst(u.c.x, u.c.y - 14, 0xb0a090, 14);
      done();
    }
  }

  // Özel güç olayları: kılıç fırtınası (w), hücum (c), ok yağmuru (v)
  onSkill(sh) {
    const u = this.units.get('a' + sh[1]);
    if (!u) return;
    const D = (v) => (store.myTeam === 'blue' ? 36 - v : v);
    if (sh[2] === 'w') {
      Brain.once(u, 'skill', 3);
      this.time.delayedCall(200, () => u.c.active && !u.dying && this.fx.whirl(u));
    } else if (sh[2] === 'c') {
      const t = this.units.get('a' + sh[3]);
      if (t) this.faceUnit(u, t.cx - u.cx, t.cy - u.cy);
      Brain.once(u, 'skill', 3);
      this.fx.dust(u.off, u.cx, u.cy, 8, 1.1);
    } else if (sh[2] === 'v') {
      const x = D(sh[3]);
      const y = D(sh[4]);
      this.faceUnit(u, x - u.cx, y - u.cy);
      Brain.once(u, 'skill', 3);
      this.fx.volley(u, OFF.arena, x, y);
    }
  }

  burst(x, y, tint, n) {
    const fx = this.add
      .particles(x, y, 'puff', {
        speed: { min: 30, max: 100 },
        lifespan: 550,
        scale: { start: 0.3, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint,
        emitting: false,
      })
      .setDepth(2500);
    fx.explode(n);
    this.time.delayedCall(700, () => fx.destroy());
  }

  confetti(x, y, color) {
    const fx = this.add
      .particles(x, y, 'confetti', {
        speed: { min: 120, max: 320 },
        angle: { min: 200, max: 340 },
        gravityY: 380,
        lifespan: 1800,
        rotate: { start: 0, end: 720 },
        scale: { min: 0.6, max: 1.2 },
        alpha: { start: 1, end: 0 },
        tint: [color, 0xffffff, 0xffd34a],
        emitting: false,
      })
      .setDepth(4000);
    fx.explode(70);
    this.time.delayedCall(2000, () => fx.destroy());
  }

  // Ok: ana kuleden ('t'), okçu kulelerinden ('a') ya da ateşli okçudan ('f')
  shootArrow(from, id, fire = false) {
    const key = 'a' + id;
    const u = this.units.get(key);
    const pos = u ? { x: u.cx, y: u.cy } : this.lastPos.get(key);
    if (!pos || !from) return;
    const to = wpt(OFF.arena, pos.x, pos.y, 14);
    const a = this.add.image(from.x, from.y, 'arrow').setDepth(1500).setScale(0.8);
    let glow = null;
    if (fire) {
      a.setTint(0xffb060);
      glow = this.add.image(from.x, from.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(1501).setScale(0.6);
    }
    const midY = Math.min(from.y, to.y) - 40;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 300,
      onUpdate: (tw) => {
        const k = tw.getValue();
        const x = from.x + (to.x - from.x) * k;
        const y = (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * midY + k * k * to.y;
        a.rotation = Math.atan2(y - a.y, x - a.x);
        a.setPosition(x, y);
        if (glow) glow.setPosition(x, y);
      },
      onComplete: () => {
        a.destroy();
        if (glow) glow.destroy();
        if (fire) this.burst(to.x, to.y, 0xff8a30, 8);
        if (u && u.c.active) {
          u.spr.setTintFill(0xffffff);
          this.time.delayedCall(70, () => u.spr.active && u.spr.clearTint());
        }
      },
    });
  }

  fireArrow(teamIdx, id) {
    const t = this.arenaTower(teamIdx === 0 ? 'red' : 'blue');
    if (t) this.shootArrow(t.shootPt, id);
  }

  // Mancınık taşı: yüksek kavis, düştüğü yerde toz ve sarsıntı
  catapultStone(bid, x, y) {
    const from = this.barriers.shootPoint(bid);
    if (!from) return;
    const D = (v) => (store.myTeam === 'blue' ? 36 - v : v);
    const to = wpt(OFF.arena, D(x), D(y));
    const r = this.add.image(from.x, from.y, 'stone').setDepth(1600);
    const midY = Math.min(from.y, to.y) - 260;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 900,
      onUpdate: (tw) => {
        const k = tw.getValue();
        r.setPosition(from.x + (to.x - from.x) * k, (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * midY + k * k * to.y);
        r.rotation += 0.15;
      },
      onComplete: () => {
        r.destroy();
        this.burst(to.x, to.y, 0x8c7a60, 20);
        this.burst(to.x, to.y - 10, 0xb0a890, 10);
        if (this.mode === 'arena') this.cameras.main.shake(140, 0.004);
      },
    });
  }

  // Okçu birliğinin oku: hedef asker ('u'), kule ('t') ya da bariyer/kamp ('w')
  unitArrow(sid, kind, tid) {
    const su = this.units.get('a' + sid);
    if (!su) return;
    const from = wpt(OFF.arena, su.cx, su.cy, 40);
    let to = null;
    if (kind === 'u') {
      const tu = this.units.get('a' + tid);
      if (!tu) return;
      to = wpt(OFF.arena, tu.cx, tu.cy, 14);
    } else if (kind === 't') {
      const t = this.arenaTower(tid === 0 ? 'red' : 'blue');
      to = t ? { x: t.door.x, y: t.door.y - 30 } : null;
    } else to = this.barriers.barrierPos(tid);
    if (!to) return;
    const a = this.add.image(from.x, from.y, 'arrow').setDepth(1500).setScale(0.6);
    const midY = Math.min(from.y, to.y) - 30;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 260,
      onUpdate: (tw) => {
        const k = tw.getValue();
        const x = from.x + (to.x - from.x) * k;
        const y = (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * midY + k * k * to.y;
        a.rotation = Math.atan2(y - a.y, x - a.x);
        a.setPosition(x, y);
      },
      onComplete: () => a.destroy(),
    });
  }

  // Aşçı kazanından yükselen buhar
  steam(x, y) {
    const p = this.add.image(x + Phaser.Math.Between(-6, 6), y, 'puff').setDepth(1400).setScale(0.18).setAlpha(0.55);
    this.tweens.add({ targets: p, y: y - 50, scale: 0.45, alpha: 0, duration: 1400, onComplete: () => p.destroy() });
  }

  handleShot(sh) {
    switch (sh[0]) {
      case 'u':
        return this.unitArrow(sh[1], sh[2], sh[3]);
      case 't':
        return this.fireArrow(sh[1], sh[2]);
      case 'a':
      case 'f':
        return this.shootArrow(this.barriers.shootPoint(sh[1], sh[3] === 1), sh[2], sh[0] === 'f');
      case 'c':
        return this.catapultStone(sh[1], sh[2], sh[3]);
      case 's':
        return this.onSkill(sh);
      case 'k': {
        const a = this.units.get('a' + sh[1]);
        const t = this.units.get('a' + sh[2]);
        if (a) {
          this.fx.slash(a, true);
          a.one = null;
          Brain.once(a, 'attack', 2);
          this.fx.impact(a, t, this.mode === 'arena');
        }
        return;
      }
    }
  }

  // 8 yön: ekrandaki hareket açısı 5 sektöre (aşağı, çapraz-ön, yan, çapraz-arka, yukarı) bölünür, sol/sağ yansıtmayla.
  // Histerezis: birim sektör sınırında titremesin diye mevcut sektör ±0.14 rad daha geniş tutulur.
  faceUnit(u, dgx, dgy) {
    const sx = dgx - dgy;
    const sy = (dgx + dgy) * (TH2 / TW2);
    const m = Math.hypot(sx, sy);
    if (m < 0.0005) return;
    const ang = Math.abs(Math.atan2(sx, sy)); // 0 = aşağı, π = yukarı
    const SECT = ['down', 'front', 'side', 'back', 'up'];
    const cur = SECT.indexOf(u.face);
    if (cur < 0 || Math.abs(ang - cur * (Math.PI / 4)) > Math.PI / 8 + 0.14) u.face = SECT[Math.round(ang / (Math.PI / 4))];
    if (u.flip === undefined || Math.abs(sx) / m > 0.2) u.flip = sx > 0;
  }

  // ---------------------------------------------------------------- kameralar ve ekran bölünmesi
  focusPt(off, gx, gy) {
    const p = wpt(off, gx, gy);
    return { x: p.x, y: p.y - LIFT };
  }

  focusBase(cam, off) {
    // Alt yapı menüsü (~110px) payını dengeleyerek ana kuleyi görünür alanın tam ortasına oturtur
    const p = this.focusPt(off, 7, 7);
    cam.centerOn(p.x, p.y + 42);
    this.clampCam();
  }

  // Bölünmüş ekranın yarı merkezleri. Arena, iki üs haritasının birebir kopyası olduğundan
  // üs dünyalarındaki karşılık gelen noktalar aynı görüntüyü verir: geçiş dikişsizdir.
  halves() {
    const dy = H / 4 / ZS;
    const mid = this.focusPt(OFF.arena, ...MID_A);
    const e = this.focusPt(OFF.enemy, ...MID_A);
    const o = this.focusPt(OFF.own, MID_A[0] - SHIFT, MID_A[1] - SHIFT);
    return {
      arenaTop: { x: mid.x, y: mid.y - dy },
      arenaBot: { x: mid.x, y: mid.y + dy },
      baseTop: { x: e.x, y: e.y - dy },
      baseBot: { x: o.x, y: o.y + dy },
      mid,
    };
  }

  setMode(mode) {
    this.mode = mode;
    this.syncWorldVisibility(mode);
  }

  /** Ekran dışı kalan dünyanın (arena vs üs) çizimini, partikül yayıcılarını ve meşale animasyonlarını uyutur. */
  syncWorldVisibility(mode) {
    const m = mode || 'base';
    const showBase = m !== 'arena' && m !== 'cine';
    const showArena = m === 'arena' || m === 'cine' || m === 'split';
    if (this.worldObjs) {
      for (let i = 0; i < this.worldObjs.base.length; i++) this.worldObjs.base[i].setVisible(showBase);
      for (let i = 0; i < this.worldObjs.arena.length; i++) this.worldObjs.arena[i].setVisible(showArena);
    }
    if (this.worldEmitters) {
      for (let i = 0; i < this.worldEmitters.base.length; i++) this.worldEmitters.base[i].setActive(showBase).setVisible(showBase);
      for (let i = 0; i < this.worldEmitters.arena.length; i++) this.worldEmitters.arena[i].setActive(showArena).setVisible(showArena);
    }
    if (this.towers) {
      for (const t of Object.values(this.towers)) {
        if (!t) continue;
        const on = t.worldTag === 'arena' ? showArena : showBase;
        t.img.setVisible(on);
        t.bar.setVisible(on);
        t.smoke.setActive(on).setVisible(on);
        for (const fx of t.fires) fx.setOn?.(on);
      }
    }
    this.foliage?.setActiveWorld(m);
    this.barriers?.setActiveWorld(m);
    this.climate?.setActiveWorld(m);
  }

  // Üs → ekran ortadan bölünür (iki üs) → iki yarı birleşir, aradaki nehir görünür: arena
  splitToArena() {
    if (this.mode !== 'base') return this.jumpArena();
    this.setMode('split');
    const main = this.cameras.main;
    const top = this.topCam;
    const hv = this.halves();
    const z0 = main.zoom;
    const c0 = { x: main.midPoint.x, y: main.midPoint.y };
    top.setVisible(true).setZoom(ZS);
    store.setDivider(true);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 1100,
      ease: 'Cubic.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue();
        main.setViewport(0, (H / 2) * t, W, H - (H / 2) * t);
        main.setZoom(z0 + (ZS - z0) * t);
        main.centerOn(c0.x + (hv.baseBot.x - c0.x) * t, c0.y + (hv.baseBot.y - c0.y) * t);
        top.setViewport(0, (-H / 2) * (1 - t), W, H / 2);
        top.centerOn(hv.baseTop.x, hv.baseTop.y);
      },
    });
    this.time.delayedCall(2000, () => {
      // Aynı görüntü, artık arenadan: çizgi kalkınca iki harita nehirle birleşir
      top.setVisible(false);
      main.setViewport(0, 0, W, H).setZoom(ZS);
      main.centerOn(hv.mid.x, hv.mid.y);
      store.setDivider(false);
      this.setMode('arena');
    });
  }

  jumpArena() {
    const main = this.cameras.main;
    const hv = this.halves();
    this.topCam.setVisible(false);
    store.setDivider(false);
    main.setViewport(0, 0, W, H).setZoom(ZS);
    main.centerOn(hv.mid.x, hv.mid.y);
    this.setMode('arena');
  }

  // Arena → ekran bölünür → iki üs → kendi üssün tam ekran
  mergeToBase() {
    if (this.mode !== 'arena') return this.jumpBase();
    this.setMode('split');
    const main = this.cameras.main;
    const top = this.topCam;
    const hv = this.halves();
    const z0 = main.zoom;
    const c0 = { x: main.midPoint.x, y: main.midPoint.y };
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 700,
      ease: 'Cubic.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue();
        main.setZoom(z0 + (ZS - z0) * t);
        main.centerOn(c0.x + (hv.mid.x - c0.x) * t, c0.y + (hv.mid.y - c0.y) * t);
      },
      onComplete: () => {
        store.setDivider(true);
        main.setViewport(0, H / 2, W, H / 2);
        main.centerOn(hv.baseBot.x, hv.baseBot.y);
        top.setVisible(true).setZoom(ZS).setViewport(0, 0, W, H / 2);
        top.centerOn(hv.baseTop.x, hv.baseTop.y);
      },
    });
    this.time.delayedCall(1500, () => {
      const f = this.focusPt(OFF.own, 7, 7);
      this.tweens.addCounter({
        from: 1,
        to: 0,
        duration: 1100,
        ease: 'Cubic.easeInOut',
        onUpdate: (tw) => {
          const t = tw.getValue();
          main.setViewport(0, (H / 2) * t, W, H - (H / 2) * t);
          main.setZoom(BZ + (ZS - BZ) * t);
          main.centerOn(f.x + (hv.baseBot.x - f.x) * t, f.y + (hv.baseBot.y - f.y) * t);
          top.setViewport(0, (-H / 2) * (1 - t), W, H / 2);
          top.centerOn(hv.baseTop.x, hv.baseTop.y);
        },
        onComplete: () => {
          top.setVisible(false);
          store.setDivider(false);
          this.setMode('base');
        },
      });
    });
  }

  // Açılış sahnesi: arenadan iki kule tek ekranda (yavaş yaklaşma) → kameranın kendi kulene süzülmesi →
  // aynı görüntüyle kendi üssüne dikişsiz geçiş (arenada kendi tarafın, üssün SHIFT kadar kaydırılmış kopyası).
  // ---------------------------------------------------------------- savaş sisi, gözcüler ve üst kenar pusulası
  // Gözcü madalyonu: izci ekran dışında (yukarıda) çalışırken üst kenarda, izcinin yatay hizasında belirir.
  // Alt dock madalyonlarıyla aynı dil: koyu zeytin squircle çerçeve, altın halka, içinde emoji değil oyunun
  // kendi Gözcü Kulesi render'ı (geri dönüş modunda kendi Ana Kule render'ı). Çerçevede gözetleme ilerlemesi
  // dolar, altında açılan bölge sayısı (4/12), üstünde yön oku. Dokununca kamera izciye kayar, tekrar
  // dokununca önceki görüşe döner. Stil: style.css (#scoutPip).
  ensureScoutPip() {
    if (this.scoutPip) return this.scoutPip;
    const el = document.createElement('button');
    el.id = 'scoutPip';
    el.type = 'button';
    el.setAttribute('aria-label', 'Gözcüye bak');
    el.innerHTML = '<span class="frame"></span><span class="art"></span>' +
      '<svg class="ring" viewBox="0 0 52 52"><rect class="prog" x="3" y="3" width="46" height="46" rx="15" ' +
      'pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>' +
      '<span class="dir">▲</span><span class="cnt">0/12</span>';
    const M = store.manifest;
    const team = store.myTeam || 'red';
    const file = (key) => (key && M.sprites[key] ? M.sprites[key].file : '');
    this.pipArt = { scout: file(M.camps.scout && M.camps.scout[team]), home: file('tower_' + team + '_1') };
    document.getElementById('app').appendChild(el);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', () => {
      const cam = this.cameras.main;
      if (this.peekReturn) {
        cam.pan(this.peekReturn.x, this.peekReturn.y, 420, 'Cubic.easeOut', true);
        this.peekReturn = null;
      } else if (this.pipTarget) {
        // midPoint bayat kalabilir: merkez kaydırmadan hesaplanır
        this.peekReturn = { x: cam.scrollX + cam.width / 2, y: cam.scrollY + cam.height / 2 };
        cam.pan(this.pipTarget.x, this.pipTarget.y, 480, 'Cubic.easeOut', true);
      }
    });
    this.scoutPip = el;
    this.pipRefs = {
      prog: el.querySelector('.prog'),
      art: el.querySelector('.art'),
      dir: el.querySelector('.dir'),
      cnt: el.querySelector('.cnt'),
      left: '',
      off: '',
      dirTxt: '',
      cntTxt: '',
      on: false,
      flash: false,
      threat: false,
    };
    return el;
  }

  /** Parça açıldı: zeminde genişleyen altın keşif halkası (yazı yok). */
  pulseRevealWave(patchIdx) {
    const p = this.fog.patches[patchIdx];
    if (!p) return;
    const wx = this.fog.root.x + p.cx;
    const wy = this.fog.root.y + p.cy;
    const g = this.add.graphics({ x: wx, y: wy }).setDepth(FOG_DEPTH + 15);
    g.lineStyle(4, patchIdx === TOWER_PATCH ? 0xffd34a : 0xfff0b8, 0.9);
    g.strokeEllipse(0, 0, 90, 45);
    this.tweens.add({
      targets: g, scaleX: 4.2, scaleY: 4.2, alpha: 0, duration: 850, ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
    // Kamera aşağıdaysa üst pusulayı kısa süre parlat ve hedefi yeni açılan bölge yap
    this.pipTarget = { x: wx, y: wy };
    this.pipFlashUntil = this.time.now + 3200;
  }

  syncFog(s) {
    const me = store.myTeam;
    const fresh = this.fog.sync(s.fog?.[me]);
    const live = fresh.length && this.fog.shown && this.mode !== 'cine';
    this.updateFogBounds(!!live);
    // bulut altındaki rakip yapıları/askerleri gizli; yeni açılanlar parlayarak belirir
    const threats = this.barriers.fogMask(this.fog.open, me, patchAt, !!live);
    for (const [key, u] of this.units) {
      if (key[0] !== 'n') continue;
      const pi = patchAt(u.tx ?? u.cx, u.ty ?? u.cy);
      u.c.setVisible(pi < 0 || this.fog.open.has(pi));
    }
    // açılan parçada rakip savunması varsa pusula 2 sn kırmızı-kehribar kılıçla uyarır
    if (live && threats > 0) this.pipDangerUntil = this.time.now + 2000;
    if (live) {
      store.sfx?.reveal();
      store.haptic?.('medium');
      for (const idx of fresh) this.pulseRevealWave(idx);
      // Tekrarlayan "bölge açtı" yazısı yok; yalnız Rakip Kulesi açıldığında vurgu yapılır
      if (fresh.includes(TOWER_PATCH)) store.banner?.('RAKİP KULESİ GÖRÜNDÜ!', '#ffd34a');
    }

    const seen = new Set();
    for (const [id, x, y, look, patch = -1, prog = 0, lx = x, ly = y] of s.scouts?.[me] || []) {
      seen.add(id);
      let sc = this.scouts.get(id);
      if (!sc) sc = this.makeScout(id, me, x, y);
      sc.tx = x;
      sc.ty = y;
      const wasLook = sc.look;
      sc.look = !!look;
      sc.patch = patch;
      sc.lx = lx;
      sc.ly = ly;
      if (!sc.look) sc.prog = 0;
      else if (!wasLook) sc.prog = prog / 100;
      else sc.serverProg = prog / 100;
    }
    for (const [id, sc] of this.scouts) {
      if (seen.has(id)) continue;
      this.scouts.delete(id);
      this.fog.setScoutPeek(id, -1, 0, 0, 0);
      this.tweens.add({ targets: sc.c, alpha: 0, duration: 300, onComplete: () => sc.c.destroy() });
    }
  }

  makeScout(id, team, x, y) {
    const kind = 'archer_' + team;
    const u = store.manifest.units[kind];
    // Dinamik çizim katmanı: taban halkası, 360° dolan keşif kadranı ve tarama yapan görüş konisi
    const hud = this.add.graphics();
    const spr = this.add.sprite(0, 0, 'u_' + kind, UnitArt.firstFrame(kind))
      .setOrigin(u.ax / u.fw, u.ay / u.fh)
      .setScale((1 / u.k) * 0.94);
    this.climate.attachSprite(spr, 'u_' + kind + '_n', { unit: true, snowMul: 0.95 });
    // Normal okçudan ayıran Northgard tarzı baş üstü keşif madalyonu (grafik katmanında dinamik çizilir)
    const badge = this.add.graphics().setPosition(0, -60);
    const c = this.add.container(0, 0, [hud, spr, badge]).setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 300 });
    const sc = {
      id, team, kind, c, spr, hud, badge,
      x, y, tx: x, ty: y, lx: x, ly: y,
      look: false, patch: -1, prog: 0, serverProg: 0,
      anim: '', face: { x: -1, y: -1 },
    };
    this.scouts.set(id, sc);
    return sc;
  }

  tickScouts(dt) {
    const pip = this.ensureScoutPip();
    let leadScout = null;

    for (const sc of this.scouts.values()) {
      const dx = sc.tx - sc.x;
      const dy = sc.ty - sc.y;
      const d = Math.hypot(dx, dy);
      const k = Math.min(1, dt * 10);
      sc.x += dx * k;
      sc.y += dy * k;

      const moving = d > 0.025 && !sc.look;
      if (moving) {
        sc.face = { x: dx, y: dy };
      } else if (sc.look) {
        // Sınırda dururken bulut duvarının içine bak + hafif sağ-sol dürbün taraması
        const baseAngle = Math.atan2(sc.ly - sc.y, sc.lx - sc.x);
        const sweep = Math.sin(this.time.now * 0.0032 + sc.id) * 0.35;
        sc.face = { x: Math.cos(baseAngle + sweep), y: Math.sin(baseAngle + sweep) };
        // 60 FPS pürüzsüz keşif dolumu (6.5 sn sunucu süresiyle senkron)
        sc.prog = Math.min(1, Math.max(sc.prog + dt / 6.5, (sc.serverProg || 0) * 0.85 + sc.prog * 0.15));
      }

      const front = sc.face.x + sc.face.y >= 0 ? 'front' : 'back';
      const anim = UnitArt.key(sc.kind, moving ? 'walk' : 'idle', front);
      if (anim && anim !== sc.anim) {
        sc.anim = anim;
        sc.spr.play(anim);
      }
      UnitArt.flip(sc.spr, sc.face.x - sc.face.y > 0);

      const p = wpt(OFF.own, sc.x, sc.y);
      const lookPt = wpt(OFF.own, sc.lx, sc.ly);

      // Görüş konisi + izometrik keşif kadranı + Northgard baş üstü keşif ilerleme rozeti
      sc.hud.clear();
      sc.badge.clear();
      if (sc.look) {
        // 1) Baktığı karanlık sınıra doğru yayılan serin-altın pusula tarama yayları (izometrik)
        const ang = Math.atan2(lookPt.y - p.y, lookPt.x - p.x);
        const sa = Math.atan2(Math.sin(ang) / 0.55, Math.cos(ang));
        sc.hud.save();
        sc.hud.scaleCanvas(1, 0.55);
        for (let k = 0; k < 2; k++) {
          const f = (this.time.now / 1100 + k * 0.5) % 1;
          const rr = 34 + f * 66;
          sc.hud.lineStyle(2.5, 0xffc65c, 0.85 * (1 - f));
          sc.hud.beginPath();
          sc.hud.arc(0, 0, rr, sa - 0.55, sa + 0.55, false);
          sc.hud.strokePath();
        }
        sc.hud.restore();

        // 2) Ayak altında ince 360° keşif halkası
        sc.hud.save();
        sc.hud.scaleCanvas(1, 0.5);
        sc.hud.lineStyle(3.5, 0x05090f, 0.55).strokeCircle(0, 0, 26);
        sc.hud.lineStyle(3, 0xffb830, 0.92);
        sc.hud.beginPath();
        sc.hud.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + sc.prog * Math.PI * 2, false);
        sc.hud.strokePath();
        sc.hud.restore();

        // 3) Northgard baş üstü dairesel keşif madalyonu: koyu arduvaz disk + dolan kehribar yay + göz/pusula
        const b = sc.badge;
        b.fillStyle(0x0c1622, 0.92).fillCircle(0, 0, 12.5);
        b.lineStyle(2.2, 0x2a3e52, 0.9).strokeCircle(0, 0, 12.5);
        b.lineStyle(3.2, 0xff9f2e, 1);
        b.beginPath();
        b.arc(0, 0, 12.5, -Math.PI / 2, -Math.PI / 2 + Math.max(0.04, sc.prog) * Math.PI * 2, false);
        b.strokePath();
        // Ortada küçük parlayan keşif elması
        b.fillStyle(0xfff1cc, 0.95);
        b.fillTriangle(0, -5, 4.5, 0, 0, 5);
        b.fillTriangle(0, -5, -4.5, 0, 0, 5);
        b.fillStyle(0x132232, 0.95).fillCircle(0, 0, 1.8);
        b.setVisible(true).setScale(1 + Math.sin(this.time.now * 0.008) * 0.06);

        this.fog.setScoutPeek(sc.id, sc.patch, sc.prog, p.x, p.y);
        sc.wp = p;
      } else {
        // Yürürken ince takım halkası + sade keşif simgesi
        sc.hud.lineStyle(2.5, TEAM_HEX[sc.team], 0.85).strokeEllipse(0, 0, 42, 21);
        const b = sc.badge;
        b.fillStyle(0x0c1622, 0.82).fillCircle(0, 0, 7.5);
        b.lineStyle(1.8, 0xffc65c, 0.95).strokeCircle(0, 0, 7.5);
        b.fillStyle(0xfff1cc, 0.95).fillCircle(0, 0, 2.4);
        b.setVisible(true).setScale(1);
        this.fog.setScoutPeek(sc.id, -1, 0, 0, 0);
        sc.wp = p;
      }

      // İzci açık çimende durur; komşu kapalı parçanın kenar saçağı üstünü örtmesin diye FOG_DEPTH + 10
      const across = sc.x + sc.y < 36 - 2 * SHIFT + 1.5;
      sc.c.setPosition(p.x, p.y).setDepth(across ? FOG_DEPTH + 10 : sc.x + sc.y + 0.3);
      sc.c.setVisible(this.mode === 'base');
    }

    // Pusulanın izlediği izci yapışkandır (rozet izciler arasında zıplamaz): o izci kalktıysa
    // gözetleyen izcilerden en ilerlemişi, yoksa ilk izci seçilir.
    if (!this.scouts.has(this.pipLeadId)) {
      let best = null;
      for (const sc of this.scouts.values()) if (!best || (sc.look && (!best.look || sc.prog > best.prog))) best = sc;
      this.pipLeadId = best ? best.id : null;
    }
    const lead = this.scouts.get(this.pipLeadId);
    if (lead && lead.wp) leadScout = { sc: lead, p: lead.wp };

    // Üst Ekran Kenarı Keşif Pusulası: gözcü ekranın üstünde (kamera dışında) çalışırken görünür
    const cam = this.cameras.main;
    if (this.peekReturn) {
      // Oyuncu 🏰'ye basmadan parmağıyla üssüne döndüyse 'geri dön' kilidi kendiliğinden kalkar.
      // Önce uzaklaşmış olmak şart: yoksa 🔭'a basıldığı karede (kamera henüz kalkmamışken) hemen silinirdi.
      const d = Math.hypot(cam.scrollX + cam.width / 2 - this.peekReturn.x, cam.scrollY + cam.height / 2 - this.peekReturn.y);
      if (d > 420) this.peekReturn.away = true;
      else if (this.peekReturn.away && d < 160) this.peekReturn = null;
    }
    const flashing = this.pipFlashUntil && this.time.now < this.pipFlashUntil;
    const danger = this.pipDangerUntil && this.time.now < this.pipDangerUntil;
    const activeWorld = leadScout ? leadScout.p : (flashing ? this.pipTarget : null);
    const offscreen = activeWorld && !cam.worldView.contains(activeWorld.x, activeWorld.y);

    // yalnız hedef ekran dışındayken ya da 'geri dön' modunda (izci kampa dönüp silinse bile 🏰 kalır)
    const pr = this.pipRefs;
    if (this.mode === 'base' && ((activeWorld && offscreen) || this.peekReturn)) {
      if (leadScout) this.pipTarget = { x: leadScout.p.x, y: leadScout.p.y };
      const refPt = activeWorld || this.peekReturn;
      const relX = Phaser.Math.Clamp((refPt.x - cam.worldView.x) / cam.worldView.width, 0.14, 0.86);
      const leftStr = (relX * 100).toFixed(1) + '%';
      if (pr.left !== leftStr) {
        pr.left = leftStr;
        pip.style.left = leftStr;
      }
      const pct = leadScout && leadScout.sc.look ? leadScout.sc.prog : (flashing ? 1 : 0);
      const offStr = (100 * (1 - pct)).toFixed(1);
      if (pr.off !== offStr) {
        pr.off = offStr;
        pr.prog.style.strokeDashoffset = offStr;
      }
      // emoji yok: oyunun kendi render'ları (gözcü kulesi / geri dönüşte kendi ana kulen)
      const art = this.peekReturn ? this.pipArt.home : this.pipArt.scout;
      if (pip.dataset.art !== art) {
        pip.dataset.art = art;
        pr.art.style.backgroundImage = art ? `url("${art}")` : 'none';
      }
      const dirTxt = this.peekReturn ? '▼' : '▲';
      if (pr.dirTxt !== dirTxt) {
        pr.dirTxt = dirTxt;
        pr.dir.textContent = dirTxt;
      }
      const cntTxt = this.fog.open.size + '/12';
      if (pr.cntTxt !== cntTxt) {
        pr.cntTxt = cntTxt;
        pr.cnt.textContent = cntTxt;
      }
      const flOn = !!flashing && !danger;
      const thOn = !!danger && !this.peekReturn;
      if (pr.flash !== flOn) { pr.flash = flOn; pip.classList.toggle('flash', flOn); }
      if (pr.threat !== thOn) { pr.threat = thOn; pip.classList.toggle('threat', thOn); }
      if (!pr.on) { pr.on = true; pip.classList.add('on'); }
    } else {
      if (pr.on) { pr.on = false; pip.classList.remove('on'); }
      if (this.mode !== 'base') this.peekReturn = null;
    }
  }

  intro() {
    const main = this.cameras.main;
    this.tweens.killTweensOf(main);
    if (this.cineTw) this.cineTw.forEach((t) => t.remove());
    this.cineTw = [];
    this.topCam.setVisible(false);
    store.setDivider(false);
    main.setViewport(0, 0, W, H);
    this.setMode('cine');
    this.fog.hide();
    this.fog.shown = false;
    document.getElementById('app').classList.add('cine');
    // Üç çekim, şeritsiz tam ekran:
    //  1) rakip kulesi yakından, yavaş itme ve hafif yana kayma
    //  2) geri çekilip aşağı süzülme: iki kule birden, çatılarıyla birlikte tam kadrajda
    //  3) kendi kulene iniş (üs görünümü); ardından bulutlar köprüden yukarı yuvarlanır
    const en = this.focusPt(OFF.arena, ...EN_A);
    const ow = this.focusPt(OFF.arena, ...OWN_A);
    const end = this.focusPt(OFF.arena, OWN_A[0], OWN_A[1]); // = üsteki focusBase(7,7)
    end.y += 42;
    const ROOF = 300; // kule çatısının odağın üstündeki payı (bayrak dahil)
    const top = en.y - ROOF;
    const bottom = ow.y + 170;
    const g = store.manifest.ground;
    const map = { x: OFF.arena.x + g.x, y: OFF.arena.y + g.y, w: g.w, h: g.h + iso(SHIFT, SHIFT).y };
    const zMin = Math.max(W / map.w, H / map.h) * 1.001; // harita kenarı (siyah) hiç görünmez
    const zBoth = Math.max(zMin, Math.min(W / (Math.abs(ow.x - en.x) + 640), H / (bottom - top)));
    const both = { x: (en.x + ow.x) / 2, y: (top + bottom) / 2 };
    const zClose = Math.max(zMin, BZ * 1.25);
    const lerpZ = (a, b, t) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t);
    const lerp = (a, b, t) => a + (b - a) * t;
    // kamerayı haritanın içinde tutarak konumla
    const shot = (z, x, y) => {
      main.setZoom(z);
      const hw = W / 2 / z;
      const hh = H / 2 / z;
      x = Math.min(Math.max(x, map.x + hw), map.x + map.w - hw);
      y = Math.min(Math.max(y, map.y + hh), map.y + map.h - hh);
      main.centerOn(x, y);
    };
    shot(zClose, en.x - 60, en.y - 40);
    main.fadeIn(500, 0, 0, 0);
    const done = () => {
      if (this.mode !== 'cine') return;
      this.cineTw.forEach((t) => t.remove());
      this.cineTw = [];
      this.cineSkip = null;
      document.getElementById('app').classList.remove('cine');
      this.jumpBase();
      // kendi yarına inince köprüden yukarısı bulutlarla kaplanır
      this.time.delayedCall(150, () => this.fog.rollIn());
    };
    this.cineSkip = done;
    // 1) rakip kulesi: yavaş itme ve yana kayma
    this.cineTw.push(this.tweens.addCounter({
      from: 0, to: 1, duration: 1800, ease: 'Sine.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue();
        shot(lerpZ(zClose, zClose * 1.1, t), en.x - 60 + 120 * t, en.y - 40);
      },
    }));
    // 2) geri çekil ve aşağı süzül: iki kule birden
    this.cineTw.push(this.tweens.addCounter({
      from: 0, to: 1, delay: 1800, duration: 1700, ease: 'Cubic.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue();
        shot(lerpZ(zClose * 1.1, zBoth, t), lerp(en.x + 60, both.x, t), lerp(en.y - 40, both.y, t));
      },
    }));
    // 3) kendi kulene iniş
    this.cineTw.push(this.tweens.addCounter({
      from: 0, to: 1, delay: 4700, duration: 1600, ease: 'Cubic.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue();
        shot(lerpZ(zBoth, BZ, t), lerp(both.x, end.x, t), lerp(both.y, end.y, t));
      },
      onComplete: done,
    }));
  }

  /** Üs dünyasından arenaya (ve geri) aynı görüntüyle geçiş: kamera sabit bir farkla kaydırılır. */
  shiftWorld(toArena) {
    const cam = this.cameras.main;
    const d = { x: OFF.arena.x - OFF.enemy.x, y: OFF.arena.y - OFF.enemy.y };
    const k = toArena ? 1 : -1;
    const c = { x: cam.scrollX + cam.width / 2, y: cam.scrollY + cam.height / 2 };
    this.topCam.setVisible(false);
    store.setDivider(false);
    cam.setViewport(0, 0, W, H);
    this.setMode(toArena ? 'arena' : 'base');
    if (!toArena) this.updateFogBounds(false);
    cam.centerOn(c.x + d.x * k, c.y + d.y * k);
    this.clampCam();
  }

  jumpBase() {
    const main = this.cameras.main;
    this.topCam.setVisible(false);
    store.setDivider(false);
    this.setMode('base');
    this.updateFogBounds(false);
    main.setViewport(0, 0, W, H).setZoom(BZ);
    this.focusBase(main, OFF.own);
  }

  onPhase(prev, cur, s) {
    this.clearSel();
    const inBase = cur === 'waiting' || cur === 'prep';
    if (inBase) {
      for (const c of this.corpses) {
        this.tweens.killTweensOf(c.c);
        c.c.destroy();
      }
      this.corpses.clear();
      this.deadIds.clear();
    }
    if (prev === null) {
      if (inBase) this.intro();
      else if (cur === 'split') this.splitToArena();
      else this.jumpArena();
      return;
    }
    if (prev === 'waiting' && cur === 'prep') this.intro(); // rakip geldi: maç açılışı
    else if (cur === 'battle' && this.mode === 'base') this.shiftWorld(true); // aynı görüntü, artık arenadan
    else if (cur === 'battle' && this.mode === 'cine') { this.cineSkip?.(); this.shiftWorld(true); }
    else if (inBase && this.mode === 'arena') this.shiftWorld(false);

    if (cur === 'result' && s.roundWinner && s.roundWinner !== 'draw') this.celebrate(s.roundWinner, false);
    if (cur === 'over' && s.matchWinner && s.matchWinner !== 'draw') this.celebrate(s.matchWinner, true);
  }

  celebrate(winner, final) {
    const wt = this.arenaTower(winner);
    const lt = this.arenaTower(other(winner));
    if (!wt || !lt) return;
    this.confetti(wt.top.x, wt.top.y, TEAM_HEX[winner]);
    if (final) this.time.delayedCall(700, () => this.confetti(wt.top.x, wt.top.y, TEAM_HEX[winner]));
    lt.img.setTint(0x8a8a8a);
    this.shakeTower(lt);
    this.burst(lt.top.x, lt.top.y + 30, 0x666055, 22);
    if (final && this.mode === 'arena') {
      const p = { x: wt.base.x, y: wt.base.y - LIFT };
      this.cameras.main.pan(p.x, p.y, 1200, 'Sine.easeInOut');
      this.cameras.main.zoomTo(1.1, 1200, 'Sine.easeInOut');
    }
  }

  // ---------------------------------------------------------------- döngü
  update(time, delta) {
    const s = store.state;
    if (!s || !store.myTeam) return;
    this.syncTowers(s);

    if (s.phase !== this.phase) {
      const prev = this.phase;
      this.phase = s.phase;
      if (s.phase === 'prep' || s.phase === 'waiting') {
        for (const t of Object.values(this.towers)) t.img.clearTint();
      }
      this.onPhase(prev, s.phase, s);
    }

    if (this.seq !== store.seq) {
      this.seq = store.seq;
      if (s.climate) {
        this.climate.syncFromServer(s.climate);
        this.weatherGpu?.setClimate(s.climate);
      }
      for (const sh of store.shots) if (sh[0] === 'x') this.deadIds.add(sh[1]);
      this.syncUnits(s);
      this.barriers.update(s);
      this.syncFog(s);
      // Maden ve Aşçı kamplarından yükselen canlı "+1" kaynak göstergesi (oyun canlılığı!)
      if (this.mode === 'base' && s.phase === 'prep') {
        const me = store.myTeam;
        const gVal = s.points?.[me] ?? 0;
        const fVal = s.food?.[me] ?? 0;
        const myB = s.build?.[me] || [];
        if (this.lastGold !== null && gVal > this.lastGold) {
          const m = myB.find((e) => e[2] === 13);
          if (m) {
            const p = wpt(OFF.own, m[0] + 0.5, m[1] + 0.5);
            this.floatGain(p.x, p.y - 46, `+${gVal - this.lastGold}`, '#ffe078');
            store.sfx?.coin();
          }
        }
        if (this.lastFood !== null && fVal > this.lastFood) {
          const ck = myB.find((e) => e[2] === 14);
          if (ck) {
            const p = wpt(OFF.own, ck[0] + 0.5, ck[1] + 0.5);
            this.floatGain(p.x, p.y - 46, `+${fVal - this.lastFood}`, '#92f2aa');
          }
        }
        this.lastGold = gVal;
        this.lastFood = fVal;
      }
      if (this.edit && (this.edit.mode === 'box' ? this.mode === 'split' : !this.canEdit())) this.cancelEdit();
      const show = s.phase === 'battle' || s.phase === 'result' || s.phase === 'over';
      for (const team of ['red', 'blue']) {
        const T = s.towers[team];
        const t = this.arenaTower(team);
        if (T.hp !== t.hp || show !== t.shown) {
          t.hp = T.hp;
          t.shown = show;
          this.drawTowerBar(t, T.hp, T.max, show);
          this.setTowerState(t, show ? Math.max(0, T.hp) / T.max : 1);
        }
        if (T.hits > 0 && s.phase === 'battle') this.shakeTower(t);
      }
    }
    while (store.shots.length) this.handleShot(store.shots.shift());
    this.selui.update(Math.min(0.1, delta / 1000));
    // Uzun basış altın dolum halkası (80ms sonra belirir, kutu seçimi/kaldırma hissini netleştirir)
    if (this.holdState && this.holdRing) {
      const hs = this.holdState;
      const elapsed = this.time.now - hs.t0;
      if (!hs.ptr.isDown || elapsed > hs.dur + 40) {
        this.clearHold();
      } else if (elapsed > 85) {
        const cam = this.cameras.main;
        const frac = Phaser.Math.Clamp((elapsed - 85) / (hs.dur - 85), 0, 1);
        const wp = cam.getWorldPoint(hs.x, hs.y);
        const r = 26 / cam.zoom;
        this.holdRing.clear().setVisible(true);
        this.holdRing.lineStyle(3.5 / cam.zoom, 0x070d14, 0.55).strokeCircle(wp.x, wp.y, r);
        this.holdRing.lineStyle(3 / cam.zoom, 0xf2cf78, 0.95);
        this.holdRing.beginPath();
        this.holdRing.arc(wp.x, wp.y, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2, false);
        this.holdRing.strokePath();
      }
    }
    // süzülme (atalet): mobilde ipeksi üstel yavaşlama
    if (this.panVel && (this.mode === 'base' || this.mode === 'arena')) {
      const cam = this.cameras.main;
      const ms = Math.min(delta, 50);
      cam.scrollX -= this.panVel.x * ms;
      cam.scrollY -= this.panVel.y * ms;
      this.clampCam();
      const k = Math.pow(0.9928, ms);
      this.panVel = { x: this.panVel.x * k, y: this.panVel.y * k };
      if (Math.hypot(this.panVel.x, this.panVel.y) < 0.012) this.panVel = null;
    }
    const dt = Math.min(0.1, delta / 1000);
    if (this.foliage) {
      this.foliage.syncBuildings(this.barriers.worlds);
      this.foliage.applyClimateTint(this.climate.snow, this.climate.autumn, this.climate.summer);
      this.foliage.update(time, dt, this.units, this.cameras.cameras);
    }
    this.barriers.tickWorkers(dt);
    this.fog.place(this.mode === 'arena' ? OFF.arena : OFF.enemy);
    if (this.mode === 'cine') this.fog.hide();
    else if (!this.fog.shown) this.fog.showNow();
    this.fog.update(time);
    this.updateBridgeGuides(time, s);
    this.tickScouts(dt);

    this.climate.update(time, dt);
    if (this.power) {
      this.power.setState({
        inBattle: s.phase === 'battle' || s.phase === 'split' || this.mode === 'cine' || !!this.edit,
        hasInertia: !!this.panVel,
      });
    }
    this.weatherGpu?.update(time, dt, this.power);
    const inArena = this.mode === 'arena' || this.mode === 'cine';
    for (const u of this.units.values()) {
      const dx = u.tx - u.cx;
      const dy = u.ty - u.cy;
      const d = Math.hypot(dx, dy);
      const step = Math.min(d, Math.max(u.spd || 0, 0.4) * dt);
      if (d > 1e-6) {
        u.cx += (dx / d) * step;
        u.cy += (dy / d) * step;
      }
      // Sis altında gizli veya ekran dışı dünyadaki birimlerde animasyon/çevirme yükünü atla
      const isArenaUnit = u.key[0] === 'a';
      if ((inArena && !isArenaUnit) || (!inArena && this.mode === 'base' && isArenaUnit) || !u.c.visible) {
        continue;
      }
      const moving = d > 0.012;
      // Güç/acı animasyonu sürerken yön kilitli
      if (!u.one || u.one.prio === 0) {
        if (u.atk || u.st === 3) this.faceUnit(u, u.fx - u.cx, u.fy - u.cy);
        else if (moving) this.faceUnit(u, dx, dy);
        else if (s.phase !== 'battle') {
          // üste beklerken saf düzeni: hepsi aynı yöne (öne) bakar
          u.restT = (u.restT || 0) + dt;
          if (u.restT > 0.35) { u.face = 'front'; u.flip = false; }
        }
        if (moving) u.restT = 0;
      }
      Brain.tick(u, step, dt);
      this.fx.tickStars(u, dt);
      if (u.st === 3) {
        u.dustT = (u.dustT || 0) - dt;
        if (u.dustT <= 0) {
          u.dustT = 0.07;
          this.fx.dust(u.off, u.cx, u.cy, 2, 0.8);
        }
      }
      UnitArt.flip(u.spr, !!u.flip);
      if (u.burn) u.spr.setTint(Math.random() < 0.5 ? 0xffa060 : 0xffd090);
      else if (u.wasBurning) u.spr.clearTint();
      u.wasBurning = u.burn;
      const p = wpt(u.off, u.cx, u.cy);
      u.c.setPosition(p.x, p.y);
      u.c.setDepth(u.cx + u.cy);
    }
  }
}
