// Kule İttifakı — Dikey (9:16) Gerçek 8K 3D Blender Cycles OptiX Northgard Kıta Sahnesi
//   • Uzaktan (Landing / Kıta Bakışı) ve Yakından (Kale & Sur İnşası) AYNI 8K 3D Cycles OptiX ada!
//   • 4 mevsim geçişi: İlkbahar/Yaz (zümrüt çayır + turkuaz buzul gölleri), Sonbahar (altın-kızıl ada),
//     Kış (çatlaklı donmuş göller + kar örtülü dağ ve çam ormanları)
//   • Orijinal 1v1 İzometrik Izgara İnşa: sürükle-çiz (sıra/kare), modüler duvar kolları, 2×2 kamplar,
//     dokun-yükselt ve 280ms uzun-bas-kaldır (%100 iade).

import { store, IS_MOBILE, mapKey } from './store.js';
import { PowerManager } from './perf.js';
import { UnitArt } from './unitfx.js';
import { iso, setProj, TW2, TH2 } from './iso.js';
import { sfx, battleSound, setSoundscape } from './sfx.js';
import { ContinentTileStreamer } from './mapTiles.js';
import { DayNight } from './daynight.js';
import { zoneLimitMessage, zoneLimitShort } from './buildLimits.js';
import { computeTacticalSlots } from './tactics.js';
import { heavyHit, tickUnitFeel, knockCorpse, tickCorpse } from './battlefeel.js';
import { LX } from './fp/coords.js';

export const WORLD_SCALE = 5;
const ISO_ELLIPSE = 0.62;
// Birlik sprite'ları 1/k ölçekte: dünya pikselinde metre başına PPU1 = 48·√2 (art/build_assets.py)
const UNIT_PPU = 48 * Math.SQRT2;
// Kurt İni sprite ölçeği (v2 modeli ağaç ve kalelerin yanında okunsun diye eski 0.46'dan büyük)
const DEN_SCALE = 0.56;
const FORM_ISO_Y = 0.82;
const MIN_BUILD_ZOOM = 0.10;

// GPU Seçici Hanedan Renk Gölgelendiricisi (Phaser 3.90 WebGL MultiPipeline):
// Blender `_blue` takım kumaşını, kalkanını, kale çatısını ve sancağını sıfır ek VRAM ile
// her oyuncunun sunucu-otoriteli kanonik `p.color` rengine çevirir (çelik zırh, deri, ahşap ve ten %100 korunur!).
const TEAM_COLOR_FS = [
  '#define SHADER_NAME TEAM_COLOR_FS',
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'uniform sampler2D uMainSampler[%count%];',
  'varying vec2 outTexCoord;',
  'varying float outTexId;',
  'varying float outTintEffect;',
  'varying vec4 outTint;',
  'uniform vec3 uNightMul;',
  'vec3 rgb2hsv(vec3 c) {',
  '  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);',
  '  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));',
  '  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));',
  '  float d = q.x - min(q.w, q.y);',
  '  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-5)), d / (q.x + 1.0e-5), q.x);',
  '}',
  'vec3 hsv2rgb(vec3 c) {',
  '  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);',
  '  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);',
  '}',
  'void main() {',
  '  vec4 texture;',
  '  %forloop%',
  '  if (outTintEffect == 2.0) {',
  '    gl_FragColor = vec4(outTint.bgr * outTint.a, outTint.a);',
  '    return;',
  '  }',
  '  float a = texture.a;',
  '  if (a < 0.004) {',
  '    gl_FragColor = vec4(0.0);',
  '    return;',
  '  }',
  '  vec3 src = texture.rgb / a;',
  '  vec3 teamRgb = outTint.bgr;',
  '  if (outTintEffect == 1.0) {',
  '    vec3 filled = mix(src, teamRgb, a) * uNightMul;',
  '    gl_FragColor = vec4(filled * (a * outTint.a), a * outTint.a);',
  '    return;',
  '  }',
  '  vec3 hsv = rgb2hsv(src);',
  '  float hDist = abs(hsv.x - 0.605);',
  '  hDist = min(hDist, 1.0 - hDist);',
  '  float hueMask = 1.0 - smoothstep(0.085, 0.148, hDist);',
  '  float satMask = smoothstep(0.18, 0.36, hsv.y);',
  '  float blueDom = smoothstep(0.025, 0.11, src.b - max(src.r, src.g * 0.94));',
  '  float mask = hueMask * satMask * blueDom;',
  '  vec3 tHsv = rgb2hsv(teamRgb);',
  '  float newSat = clamp(hsv.y * clamp(tHsv.y / 0.66, 0.04, 1.35), 0.0, 1.0);',
  '  float newVal = clamp(hsv.z * mix(0.84, 1.24, tHsv.z), 0.0, 1.0);',
  '  vec3 recolored = hsv2rgb(vec3(tHsv.x, newSat, newVal));',
  '  vec3 finalRgb = mix(src, recolored, mask) * uNightMul;',
  '  float outA = a * outTint.a;',
  '  gl_FragColor = vec4(finalRgb * outA, outA);',
  '}',
].join('\n');

function createTeamColorPipeline(game) {
  const Multi = window.Phaser?.Renderer?.WebGL?.Pipelines?.MultiPipeline;
  if (!Multi) return null;
  class TeamColorPipeline extends Multi {
    constructor(g) {
      super({ game: g, name: 'TeamColor', fragShader: TEAM_COLOR_FS });
      // Gece: birlik/bina sprite'ları gündüz ışığında render edildi; zemin ise ay ışıklı gece render'ı.
      // Bu çarpan onları zeminle aynı ay ışığı seviyesine indirir (karanlıkta "parlayan asker" olmaz).
      this.nightMul = [1, 1, 1];
    }
    onPreRender() {
      super.onPreRender?.();
      this.set3f('uNightMul', this.nightMul[0], this.nightMul[1], this.nightMul[2]);
    }
  }
  return new TeamColorPipeline(game);
}

const UNIT_LABELS = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı', paladin: 'Şövalye', wolf: 'Kurt', wolf_alpha: 'Alfa Kurt', commander: 'Baş Komutan' };
// Kahraman birlikleri (server/heroes/): haritada daha iri gölge/halka ve altın taç nişanı
const HERO_KINDS = new Set(['commander']);
const isHeroKind = (k) => HERO_KINDS.has(k);
const ROMAN_SQUAD = ['', 'I', 'II', 'III'];

// Seçim kutusu HUD için fırçalanmış altın/fildişi (#ebd5a7) 1.75px inline SVG mikro ikonlar (sıfır sistem emojisi!)
const BOX_SVG = {
  box: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 6.5V3h3.5M11.5 3H15v3.5M15 11.5V15h-3.5M6.5 15H3v-3.5"/></svg>',
  sword: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 3.5L7 11M11.8 3.5h2.7v2.7M5.2 9.2l3.6 3.6M3.5 14.5l3-3"/></svg>',
  shield: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M9 2.5l5.2 2v4.3c0 3.4-2.2 5.7-5.2 6.9-3-1.2-5.2-3.5-5.2-6.9V4.5L9 2.5z"/></svg>',
  crown: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M3 13.5h12L16 6l-3.6 2.8L9 4.2 5.6 8.8 2 6l1 7.5z"/></svg>',
  bow: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M5.5 3.2c4.8 1.6 6.7 5.2 5.2 11.6M5.5 3.2L11 14.8M3.2 9h11.3M12.2 6.8L14.6 9l-2.4 2.2"/></svg>',
  horse: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 14.5v-4.2l3.2-4.8 3.3-2 3 2.5-1.8 2.6-2.7-.4-1.5 2.4h4.5v3.9"/></svg>',
  recycle: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 4.2L9 2.5l2.8 1.7M14.2 8.2l1.3 3-2.3 2.3M3.8 8.2l-1.3 3 2.3 2.3M5.8 14.2h6.4"/></svg>',
};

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
// Savunma kulesi meşale yuvaları (yapı hücresi noktasına göre dünya px): korkuluk / mazgal köşeleri.
// b_<kule>_* sprite'ları üzerinde ölçüldü (kaynak px / k=2).
const TOWER_TORCH_MOUNTS = {
  archer: [[-40, -92], [41, -92]],
  fire: [[-40, -67], [40, -70]],
  double: [[-44, -114], [41, -114]],
  catapult: [[-46, -91], [44, -88]],
};
const CAMP_KIND = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
const isCamp = (c) => c >= 11 && c <= 17;
const campCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const ckey = (x, y) => `${x},${y}`;
// Karakolu yıkılmış (tarafsız) bölgede kalan yapıları boyamak için sahte sahip kimliği
const NEUTRAL_OWNER = '__neutral__';

/** 4-bağlantılı Bresenham ızgara çizgisi (çapraz boşluk bırakmaz) */
function gridLine4(a, b) {
  const out = [];
  let x0 = a.x, y0 = a.y;
  const x1 = b.x, y1 = b.y;
  out.push([x0, y0]);
  if (x0 === x1 && y0 === y1) return out;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  while ((x0 !== x1 || y0 !== y1) && guard++ < 200) {
    const e2 = err * 2;
    const stepX = e2 > -dy;
    const stepY = e2 < dx;
    if (stepX && stepY) {
      // Çapraz adımda 4-bağlantılı köprü hücresi ekle (önce büyük eksen)
      if (dx >= dy) { x0 += sx; err -= dy; out.push([x0, y0]); y0 += sy; err += dx; out.push([x0, y0]); }
      else { y0 += sy; err += dx; out.push([x0, y0]); x0 += sx; err -= dy; out.push([x0, y0]); }
    } else if (stepX) {
      x0 += sx; err -= dy; out.push([x0, y0]);
    } else if (stepY) {
      y0 += sy; err += dx; out.push([x0, y0]);
    }
  }
  return out;
}

/** Tek geçişli L-köşe budaması: 4-bağlantılı duvarda oluşan gereksiz 2×2 merdiven topaklarını temizler */
function pruneWallLumps(cells) {
  if (!cells || cells.length <= 2) return cells ? cells.slice() : [];
  // Önce ardışık tekrarları kaldır
  const dedup = [];
  const seen = new Set();
  for (const [x, y] of cells) {
    const k = `${x},${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    dedup.push([x, y]);
  }
  if (dedup.length <= 2) return dedup;
  const out = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const prev = out[out.length - 1];
    const next = dedup[i + 1];
    // prev ile next zaten 4-komşuysa (|dx|+|dy| === 1), aradaki dedup[i] gereksiz 2×2 şişkinliğidir -> buda!
    if (Math.abs(prev[0] - next[0]) + Math.abs(prev[1] - next[1]) === 1) continue;
    out.push(dedup[i]);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

/** Kule sürüklemesinde (tier 3..6) Voronoi köşelerine öncelikli + 3 hücre aralıklı burç seçimi */
function selectTowerBastions(cells, cornerKeys = null, spacing = 3) {
  if (!cells || cells.length <= 1) return cells ? cells.slice() : [];
  const pickedIdx = new Set([0]);
  // 1) Öncelik: Voronoi sınır köşelerine en yakın burç hücreleri (en az 2 adım aralıklı)
  if (cornerKeys && cornerKeys.size > 0) {
    let lastCorner = 0;
    for (let i = 1; i < cells.length; i++) {
      if (cornerKeys.has(`${cells[i][0]},${cells[i][1]}`) && i - lastCorner >= 2) {
        pickedIdx.add(i);
        lastCorner = i;
      }
    }
  }
  // 2) Kalan boşlukları 3 hücre aralıkla simetrik doldur
  const anchors = [...pickedIdx].sort((a, b) => a - b);
  if (anchors[anchors.length - 1] !== cells.length - 1 && (cells.length - 1 - anchors[anchors.length - 1]) >= 2) {
    anchors.push(cells.length - 1);
    pickedIdx.add(cells.length - 1);
  }
  for (let a = 0; a < anchors.length - 1; a++) {
    const s = anchors[a], e = anchors[a + 1];
    const span = e - s;
    if (span >= spacing + 2) {
      const count = Math.max(1, Math.round(span / spacing) - 1);
      for (let k = 1; k <= count; k++) {
        pickedIdx.add(Math.round(s + (span * k) / (count + 1)));
      }
    }
  }
  return [...pickedIdx].sort((a, b) => a - b).map((i) => cells[i]);
}

function lineOrRect(a, b) {
  return pruneWallLumps(gridLine4(a, b));
}

/** Bölge kenarının dünya pikseli cinsinden kutusu */
function edgeBox(path) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of path || []) {
    b.x0 = Math.min(b.x0, x * WORLD_SCALE); b.x1 = Math.max(b.x1, x * WORLD_SCALE);
    b.y0 = Math.min(b.y0, y * WORLD_SCALE); b.y1 = Math.max(b.y1, y * WORLD_SCALE);
  }
  return b;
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
  if (code === 19) {
    const tc = store.config?.trapCost || { gold: 15, food: 0, wood: 20 };
    return { gold: tc.gold || 0, food: tc.food || 0, wood: tc.wood || 0 };
  }
  if (code === 18) {
    const bc = store.config?.bannerCost || { gold: 40, food: 0, wood: 30 };
    return { gold: bc.gold || 40, food: bc.food || 0, wood: bc.wood || 30 };
  }
  if (code === 17) {
    const me = store.players?.[store.myPlayerId];
    const k = typeof me?.outpostCount === 'number'
      ? me.outpostCount
      : (store.structures || []).filter((s) => s.ownerId === store.myPlayerId && s.code === 17 && s.hp > 0).length;
    return { gold: 0, food: Math.min(165, 45 + 20 * k), wood: Math.min(130, 40 + 15 * k) };
  }
  if (code >= 11) {
    const c = store.config?.camps?.[code];
    return c ? { gold: c.gold || 0, food: c.food || 0, wood: c.wood || 0 } : { gold: 35, food: 0, wood: 35 };
  }
  const t = store.config?.tiers?.[code];
  return t ? { gold: t.gold || 0, food: 0, wood: t.wood || 0, reqCastle: t.reqCastle || 1 } : { gold: 6, food: 0, wood: 10, reqCastle: 1 };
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

  /** Etkin haritanın küçük (2048) overview'larını yükleme kuyruğuna ekler; eklenen sayıyı döner */
  _queueSmallOverviews(c3d, mapId) {
    let n = 0;
    if (!c3d?.seasons) return n;
    for (const [sName, sMeta] of Object.entries(c3d.seasons)) {
      // Küçük (2048) overview her mevsim için hemen yüklenir; masaüstünde 4096 olan akışla sonradan gelir
      const ovUrl = sMeta?.overviewSmall || sMeta?.overview;
      const key = mapKey(`cont3d_ov_${sName}`, mapId);
      if (ovUrl && !this.textures.exists(key)) { this.load.image(key, ovUrl); n++; }
    }
    // Ay ışıklı gece render'ları ('<mevsim>_n'): küçük overview'ları da hazır olsun
    for (const [sName, sMeta] of Object.entries(c3d.nights || {})) {
      const ovUrl = sMeta?.overviewSmall || sMeta?.overview;
      const key = mapKey(`cont3d_ov_${sName}_n`, mapId);
      if (ovUrl && !this.textures.exists(key)) { this.load.image(key, ovUrl); n++; }
    }
    return n;
  }

  /**
   * Harita (2/3/6/8 kişilik) değişimi: eski haritanın karo akışı ve tüm dokuları GPU'dan silinir, yeni haritanın
   * küçük overview'ları yüklenip yeni akış kurulur. store.continent3d / store.mapId main.js'te önceden ayarlanır.
   */
  switchContinentMap(mapId, onReady = null) {
    const prevId = this.tileStreamer?.mapId ?? this._ovMapId ?? 'm8';
    this.tileStreamer?.destroy();
    this.tileStreamer = null;
    // Eski dokuları gösteren katmanları önce gizle (silinen dokuya bağlı görüntü kalmasın)
    for (const img of [this.overviewImg, this.overviewBlendImg, this.overviewNightImg]) {
      if (img) img.setTexture('__DEFAULT').setVisible(false).setAlpha(img === this.overviewImg ? 1 : 0);
    }
    if (prevId !== mapId) {
      const pre = mapKey('', prevId);
      for (const k of this.textures.getTextureKeys()) if (k.startsWith(pre)) this.textures.remove(k);
    }
    this._ovMapId = mapId;
    const finish = () => {
      if (this._ovMapId !== mapId) return;   // bu arada başka haritaya geçildi
      this.tileStreamer = new ContinentTileStreamer(this);
      const k = this._resolveOverviewKey(this.activeMapSeason || 'spring');
      if (k) {
        if (!this.overviewImg) {
          this.overviewImg = this.add.image(0, 0, k).setOrigin(0, 0).setDepth(2);
          this.overviewBlendImg = this.add.image(0, 0, k).setOrigin(0, 0).setDepth(2.5).setAlpha(0).setVisible(false);
          this.overviewNightImg = this.add.image(0, 0, k).setOrigin(0, 0).setDepth(3.65).setAlpha(0).setVisible(false);
        }
        this.overviewImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH).setVisible(true);
        this.overviewBlendImg.setDisplaySize(this.tacticalW, this.tacticalH);
        this.overviewNightImg.setDisplaySize(this.tacticalW, this.tacticalH);
      }
      this._syncSoftSeasonLayers?.(0.016, true);
      onReady?.();
    };
    if (this._queueSmallOverviews(store.continent3d, mapId) > 0) {
      this.load.once('complete', finish);
      this.load.start();
    } else {
      finish();
    }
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

  _resolveMapSeason(season) {
    const c3d = store.continent3d?.seasons;
    if (!c3d) return 'spring';
    if (c3d[season]) return season;
    if (season === 'frost' && c3d.autumn) return 'autumn';
    if (season === 'summer' && c3d.spring) return 'spring';
    if (c3d.spring) return 'spring';
    return Object.keys(c3d)[0] || 'spring';
  }

  /** Sunucu (season, seasonProgress) bilgisinden 5 duraklı (spring -> summer -> autumn -> frost -> winter) ultra-yumuşak çapraz geçiş hesaplar */
  _computeSoftSeasonState() {
    const s = store.season || 'spring';
    const p = Phaser.Math.Clamp(Number(store.seasonProgress) || 0, 0, 1);
    const smooth = (t) => {
      const x = Phaser.Math.Clamp(t, 0, 1);
      return x * x * (3 - 2 * x);
    };
    let from = 'spring', to = 'summer', blend = 0, winterFactor = 0, preload = 'summer';
    if (s === 'spring') {
      from = 'spring'; to = 'summer'; preload = 'summer';
      blend = p > 0.45 ? smooth((p - 0.45) / 0.55) : 0;
      winterFactor = 0;
    } else if (s === 'summer') {
      from = 'summer'; to = 'autumn'; preload = 'autumn';
      blend = p > 0.45 ? smooth((p - 0.45) / 0.55) : 0;
      winterFactor = 0;
    } else if (s === 'autumn') {
      from = 'autumn'; to = 'frost'; preload = 'frost';
      blend = p > 0.42 ? smooth((p - 0.42) / 0.58) : 0;
      winterFactor = blend * 0.38;
    } else {
      // Kış: önce 'frost' (yumuşak erken kırağı) ile başlar, ilk %65 boyunca (~117 sn!) yumuşakça 'winter' karına erir!
      from = 'frost'; to = 'winter'; preload = 'winter';
      blend = p < 0.65 ? smooth(p / 0.65) : 1;
      winterFactor = 0.38 + blend * 0.62;
    }
    return {
      from: this._resolveMapSeason(from),
      to: this._resolveMapSeason(to),
      preload: this._resolveMapSeason(preload),
      blend,
      winterFactor,
    };
  }

  _resolveOverviewKey(season) {
    const ms = this._resolveMapSeason(season);
    const k = mapKey(`cont3d_ov_${ms}`, this._ovMapId ?? store.mapId);
    return this.textures.exists(k) ? k : null;
  }

  _syncSoftSeasonLayers(dtSec = 0.016, fromState = false) {
    const st = this._computeSoftSeasonState();
    // Mevsim sınırı geçildiğinde (ör. yaz → sonbahar) süzülen geçiş alfası hedefin biraz gerisinde kalmış olabilir
    // (ör. 0.99): eski mevsim ekranda hâlâ %1 görünüyordu ve tek karede kayboluyordu. Bunun yerine eski mevsim
    // kalan payıyla (1 − alfa) geçiş katmanına taşınır ve aynı süzülme hızıyla söner → sınırda sıçrama yok.
    if (st.from !== this._lastFromSeason) {
      const prevFrom = this._lastFromSeason;
      const prevTo = this._lastToSeason;
      const prevA = Phaser.Math.Clamp(this._seasonBlendVisual || 0, 0, 1);
      this._lastFromSeason = st.from;
      if (prevFrom && prevFrom !== st.from && prevTo === st.from && prevA < 0.998) {
        this._seasonCarry = { season: prevFrom, a: 1 - prevA };
        this._seasonBlendVisual = 0;   // yeni geçiş, taşınan katman sönünce 0'dan yumuşakça başlar
      } else {
        this._seasonCarry = null;
        this._seasonBlendVisual = st.blend;
      }
    }
    this._lastToSeason = st.to;
    this.activeMapSeason = st.from;
    const wantBlend = st.to !== st.from && st.blend > 0.002;
    this._seasonBlendTarget = wantBlend ? st.blend : 0;
    // Ultra yumuşak süzülme (ani sıçrama imkânsız)
    // Yalnız kare döngüsü süzülmeyi ilerletir; sunucu mesajları (≈10 Hz) ek adım atmaz → geçişte sarsıntı yok
    const rate = fromState ? 0 : Math.min(1, dtSec * 0.45);
    const carry = this._seasonCarry;
    if (carry) {
      // Taşınan eski mevsim sönerken yeni geçiş 0'da bekler (geçiş katmanı tek; iki mevsim aynı anda gösterilemez)
      carry.a -= carry.a * rate;
      if (carry.a < 0.002) this._seasonCarry = null;
    } else {
      this._seasonBlendVisual += (this._seasonBlendTarget - this._seasonBlendVisual) * rate;
      if (Math.abs(this._seasonBlendTarget - this._seasonBlendVisual) < 0.001) this._seasonBlendVisual = this._seasonBlendTarget;
    }
    if (!fromState) this._winterFactorVisual += (st.winterFactor - this._winterFactorVisual) * Math.min(1, dtSec * 0.35);

    const live = this._seasonCarry;
    const a = live ? live.a : Phaser.Math.Clamp(this._seasonBlendVisual, 0, 1);
    const blendSeason = live ? live.season : st.to;
    const blendOn = live ? true : (wantBlend && a > 0.002);
    this.blendMapSeason = blendOn ? blendSeason : null;
    this._blendLayerA = blendOn ? a : 0;
    const ts = this.tileStreamer;
    const ovKeyOf = (season) => (ts ? ts.overviewKey(season) : this._resolveOverviewKey(season));

    if (this.overviewImg) {
      const k = ovKeyOf(st.from);
      if (k && this.overviewImg.texture.key !== k) this.overviewImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH);
      // Haritanın render'ı yoksa (ör. henüz üretilmemiş) eski haritanın görüntüsü asla kalmaz: yalnız okyanus + sınırlar
      this.overviewImg.setVisible(!!k);
    }
    if (this.overviewBlendImg) {
      const k = blendOn ? ovKeyOf(blendSeason) : null;
      if (k) {
        if (this.overviewBlendImg.texture.key !== k) this.overviewBlendImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH);
        this.overviewBlendImg.setVisible(true).setAlpha(a);
      } else {
        this.overviewBlendImg.setVisible(false).setAlpha(0);
      }
    }
    // Gece / gündüz: gece katmanı, mevsim geçişinde baskın olan mevsimin ay ışıklı render'ı
    const dn = this.dayNight;
    // Sunucu mesajından gelen çağrı gece süzülmesini ilerletmez (yalnız kare döngüsü ilerletir → sabit hız)
    const nA = dn ? (fromState ? dn.night : dn.step(dtSec)) : 0;
    // Gece sürerken gece karosu mevsimi kilitli kalır: gece ortasında '<mevsim>_n' anahtarı aniden
    // değişirse (geçiş alfası 0.5'i aşınca / mevsim sınırı) tüm zemin tek karede başka renge sıçrıyordu.
    // Yalnız gece neredeyse bittiğinde (ya da hiç başlamamışken) baskın mevsime geçilir.
    const nWant = blendOn && !live && a > 0.5 ? st.to : st.from;
    const nSeason = (this._nightSeasonLatch && nA > 0.02) ? this._nightSeasonLatch : nWant;
    this._nightSeasonLatch = nSeason;
    this.nightMapSeason = nSeason;
    const nKey = dn && nA > 0.002 && dn.hasNightTiles(nSeason) ? `${nSeason}_n` : null;
    this._nightKey = nKey;
    this._nightA = nA;
    // Gece karoları görünümü tamamen kaplamıyorsa (zoom/pan ile yeni karo yükleniyor ya da overview seviyesi)
    // gece genel bakışı gündüz karolarını örter; hepsi hazır olunca ~0.3 sn'de çekilir. Eskiden genel bakış
    // gündüz karolarının ALTINDAYDI: gece zoom yapınca yeni bölgede gündüz karosu parlayıp sonra kararıyordu.
    const coverT = ts?._nightReady ? 0 : 1;
    // Örtü ANINDA gelir (eksik bölgede tek kare bile gündüz sızmasın), yalnız çekilirken yumuşar
    if (this._ovNightCover === undefined || coverT > this._ovNightCover) this._ovNightCover = coverT;
    else if (!fromState) {
      this._ovNightCover += (coverT - this._ovNightCover) * (1 - Math.exp(-dtSec / 0.3));
      if (Math.abs(coverT - this._ovNightCover) < 0.002) this._ovNightCover = coverT;
    }
    if (this.overviewNightImg) {
      const k = nKey ? ovKeyOf(nKey) : null;
      if (k) {
        if (this.overviewNightImg.texture.key !== k) this.overviewNightImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH);
        this.overviewNightImg.setVisible(true).setAlpha(nA * this._ovNightCover);
      } else if (this.overviewNightImg.visible) {
        this.overviewNightImg.setVisible(false).setAlpha(0);
      }
    }
    ts?.update(st.from, blendOn ? blendSeason : null, a, nKey, nA);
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

    // 1b) Gece sis bulutları: alan-bükülmeli fBm gürültüsünden yumuşak, tüylü kenarlı sis kütleleri (3 çeşit).
    //     Yoğun gövde koyu arduvaz-lacivert, üst kenarlar ay ışığıyla hafif aydınlanır → hacimli ama beyaza yanmaz.
    //     Ayrıca gece kenar karartması (vinyet): ekran kenarlarını derin laciverte indirir, ortayı açık bırakır.
    for (let v = 0; v < 3; v++) {
      const key = 'night_fog_' + v;
      if (this.textures.exists(key)) continue;
      const W = 512, H = 288;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(W, H);
      // Tohumlu değer gürültüsü
      const G = 64, grid = new Float32Array(G * G);
      let seed = 9001 + v * 7919;
      for (let k = 0; k < grid.length; k++) { seed = (seed * 16807) % 2147483647; grid[k] = seed / 2147483647; }
      const vn = (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
        const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
        const g = (a, b) => grid[((b & (G - 1)) * G) + (a & (G - 1))];
        const a0 = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * u;
        const a1 = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * u;
        return a0 + (a1 - a0) * w;
      };
      const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += a * vn(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };
      const dens = new Float32Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const nx = x / W, ny = y / H;
          // Alan bükme: tüylü, akışkan sis kıvrımları
          const wx = fbm(nx * 3 + 11 + v, ny * 3) * 1.6, wy = fbm(nx * 3 + 4, ny * 3 + 7 + v) * 1.6;
          const n = fbm(nx * 4.2 + wx, ny * 4.2 + wy);
          // Yumuşak elips maske (alt kenar biraz daha düz → bulut tabanı)
          const dx = (nx - 0.5) / 0.48, dy = (ny - 0.54) / (ny > 0.54 ? 0.40 : 0.46);
          const m = Math.max(0, 1 - (dx * dx + dy * dy));
          dens[y * W + x] = Math.max(0, (n - 0.30) * 2.1) * Math.pow(m, 0.85);
        }
      }
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const k = y * W + x, d = dens[k];
          const t = Math.min(1, d);
          const a = t * t * (3 - 2 * t);
          // Üst kenar ay ışığı: yukarıdaki yoğunluk düşükse kenar aydınlanır
          const up = y > 10 ? dens[k - 10 * W] : 0;
          const rim = Math.max(0, Math.min(1, (d - up) * 2.4)) * (1 - t * 0.5);
          const off = k * 4;
          // Ay ışığında sis: koyu denizin üstünde okunması için denizden açık, soğuk gri-mavi (gövde koyu, kenar aydınlık)
          img.data[off] = 62 + rim * 96 + (1 - t) * 22;
          img.data[off + 1] = 74 + rim * 100 + (1 - t) * 24;
          img.data[off + 2] = 102 + rim * 104 + (1 - t) * 26;
          img.data[off + 3] = Math.round(a * 235);
        }
      }
      ctx.putImageData(img, 0, 0);
      this.textures.addCanvas(key, c);
    }
    if (!this.textures.exists('night_vignette')) {
      const S = 256;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.72);
      g.addColorStop(0, 'rgba(4, 7, 18, 0)');
      g.addColorStop(0.45, 'rgba(4, 7, 18, 0.10)');
      g.addColorStop(0.75, 'rgba(4, 7, 18, 0.42)');
      g.addColorStop(1, 'rgba(3, 5, 14, 0.80)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      this.textures.addCanvas('night_vignette', c);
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

    // Gece sis halkası: adanın çevresindeki denizde, kıyıyı saran bir halka hâlinde süzülen sis bulutları
    // (+ karanın üstünde birkaç ince tül). Işık haritasının (4880) üstünde, meşale alevlerinin (4890) altında.
    // Gece çökerken dışarıdan kıyıya doğru toplanır; şafakta genişleyip dağılarak yumuşakça açılır.
    this.nightClouds = [];
    if (this.textures.exists('night_fog_0')) {
      const baseSc = (this.tacticalW * 0.34) / 512;
      let seed = 4242;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const RING = 18, INNER = 5;
      for (let i = 0; i < RING + INNER; i++) {
        const inner = i >= RING;
        const spr = this.add.image(0, 0, 'night_fog_' + (i % 3))
          .setDepth(inner ? 4881 : 4882 + rnd() * 0.5).setAlpha(0).setVisible(false)
          .setFlipX(rnd() < 0.5);
        this.nightClouds.push({
          spr, inner,
          th: inner ? rnd() * Math.PI * 2 : (i / RING) * Math.PI * 2 + (rnd() - 0.5) * 0.25,
          rr: inner ? 0.08 + rnd() * 0.24 : 0.41 + rnd() * 0.11,        // elips yarıçap oranı (halka kıyıyı sarar)
          w: inner ? 0.26 + rnd() * 0.12 : 0.72 + rnd() * 0.28,        // görünürlük ağırlığı
          sc: baseSc * (inner ? 1.25 + rnd() * 0.5 : 0.85 + rnd() * 0.55),
          om: (0.0035 + rnd() * 0.003) * (inner ? 0.6 : 1),            // yörünge hızı (rad/sn)
          ph: rnd() * Math.PI * 2,
        });
      }
    }
    this.nightVignette = this.textures.exists('night_vignette')
      ? this.add.image(0, 0, 'night_vignette').setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(4884).setAlpha(0).setVisible(false)
      : null;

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
    // Yumuşak çift katmanlı mevsim çapraz geçişini her karede pürüzsüzce güncelle!
    this._syncSoftSeasonLayers(dtSec);
    const wf = Phaser.Math.Clamp(this._winterFactorVisual || 0, 0, 1);
    const nightN = Phaser.Math.Clamp(this.dayNight?.night || 0, 0, 1);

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
      // Gece: kara gece karosuna geçip karardığı oranda deniz de kararır (aynı sprite gece çarpanı)
      const nm = this.dayNight?.spriteMul || [1, 1, 1];
      const rO = Math.round((255 - wf * (255 - 174)) * nm[0]);
      const gO = Math.round((255 - wf * (255 - 200)) * nm[1]);
      const bO = Math.round((255 - wf * (255 - 220)) * nm[2]);
      this.oceanDeepTile.setTint((rO << 16) | (gO << 8) | bO);
    }
    if (this.oceanCausticsTile) {
      this.oceanCausticsTile
        .setPosition(vw / 2, vh / 2)
        .setSize(vw + 16, vh + 16)
        .setScale(invZ)
        .setTileScale(ts * 0.92, ts * 0.92)
        .setAlpha(Phaser.Math.Linear(0.14 + 0.03 * Math.sin(tSec * 0.9), 0.06, wf) * (1 - 0.75 * nightN));
      this.oceanCausticsTile.tilePositionX = (worldCx * z) / (ts * 0.92) - tSec * 19;
      this.oceanCausticsTile.tilePositionY = (worldCy * z) / (ts * 0.92) + tSec * 12;
    }
    if (this.sunWashImg) {
      this.sunWashImg
        .setPosition(vw / 2, vh / 2)
        .setDisplaySize(vw + 12, vh + 12)
        .setScale(invZ * ((vw + 12) / 256), invZ * ((vh + 12) / 256))
        .setAlpha(Phaser.Math.Linear(0.48, 0.22, wf) * (1 - nightN));   // gece güneş yıkaması yok
    }

    // 2) Derin okyanus kabartma kıyı gölgesi + zarif kıyı dalgası & canlı iç göl parıltısı
    const wg = this.waterFxGfx;
    if (wg) {
      wg.clear();
      // Kıyı altına hafif güneydoğu derinlik gölgesi (adayı denizden kabartmalı şekilde ayırır!)
      const shW = Phaser.Math.Clamp(22 * (1 / Math.max(0.035, z)), 18, 95);
      wg.lineStyle(shW, 0x030a12, Phaser.Math.Linear(0.22, 0.14, wf));
      for (let i = 0; i < this._coastEdgePaths.length; i++) {
        const path = this._coastEdgePaths[i];
        wg.beginPath();
        for (let k = 0; k < path.length; k++) {
          const sx = path[k][0] + 24, sy = path[k][1] + 32;
          if (k === 0) wg.moveTo(sx, sy); else wg.lineTo(sx, sy);
        }
        wg.strokePath();
      }
      // Sert sticker parıltısı yerine ince, nefes alan yarı-saydam kıyı köpüğü fısıltısı (%42 yumuşatılmış)
      const surfWave = 0.5 + 0.5 * Math.sin(tSec * 1.45);
      const surfAlpha = Phaser.Math.Linear(0.030 + surfWave * 0.042, 0.028, wf) * (1 - 0.6 * nightN);
      const surfWidth = Phaser.Math.Linear(8 + surfWave * 6, 8, wf);
      wg.lineStyle(surfWidth, wf > 0.55 ? 0xcce2f2 : 0xaedce8, surfAlpha);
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
        if (wf < 0.72) {
          const rp1 = (tSec * 0.34 + lk.phase) % 1.0;
          const rp2 = (tSec * 0.34 + lk.phase + 0.5) % 1.0;
          const openA = (1 - wf / 0.72) * (1 - 0.65 * nightN);   // gece göl parıltısı söner
          wg.lineStyle(8, 0xd8f8ff, (1 - rp1) * 0.36 * openA);
          wg.strokeEllipse(lk.wx, lk.wy, 50 + rp1 * 210, 30 + rp1 * 125);
          wg.lineStyle(6, 0xb8ecff, (1 - rp2) * 0.28 * openA);
          wg.strokeEllipse(lk.wx + 38, lk.wy - 22, 36 + rp2 * 165, 22 + rp2 * 96);
          const gl = 0.5 + 0.5 * Math.sin(tSec * 2.4 + lk.phase * 2);
          wg.fillStyle(0xe8fbff, (0.18 + gl * 0.22) * openA);
          wg.fillEllipse(lk.wx - 24, lk.wy - 14, 48 + gl * 22, 16);
        }
        if (wf > 0.35) {
          wg.fillStyle(0xdcf0ff, ((wf - 0.35) / 0.65) * 0.16);
          wg.fillEllipse(lk.wx, lk.wy, 210, 130);
        }
      }
    }

    // 3) Kayan yumuşak bulut gölgeleri (her profilde çok hafif -> ~0.1ms GPU)
    const profile = this.power?.profile || 'balanced';
    const showClouds = profile !== 'eco';
    for (let i = 0; i < this.cloudShadows.length; i++) {
      const cs = this.cloudShadows[i];
      // Güneş yokken gölge de yok: gece bulut gölgeleri yerini kara bulutlara bırakır
      if (cs.a0 === undefined) cs.a0 = cs.spr.alpha;
      cs.spr.setAlpha(cs.a0 * (1 - nightN));
      cs.spr.setVisible(showClouds && nightN < 0.98);
      if (!showClouds) continue;
      cs.spr.x += cs.vx * dtSec;
      cs.spr.y += cs.vy * dtSec;
      if (cs.spr.x > this.tacticalW + 2200) cs.spr.x = -2200;
      if (cs.spr.y > this.tacticalH + 1600) cs.spr.y = -1600;
    }

    // 3b) Gece sis halkası. nA: gecenin yumuşatılmış oranı; open = 1 - nA ile bulutlar dışarı doğru genişleyip
    //     büyüyerek incelir (şafakta "açılma"), gece çökerken aynı yoldan kıyıya toplanır. Zoom yaklaştıkça
    //     sürekli incelir (oyunu kapatmaz). Her bulut kendi fazında hafifçe nefes alır ve döner.
    if (this.nightClouds?.length) {
      const nA = nightN * nightN * (3 - 2 * nightN);
      const open = 1 - nA;
      const zf = 1 - 0.65 * Phaser.Math.Clamp((z - 0.10) / 0.45, 0, 1);
      const cxW = this.tacticalW / 2, cyW = this.tacticalH / 2;
      for (let i = 0; i < this.nightClouds.length; i++) {
        const nc = this.nightClouds[i];
        nc.th += nc.om * dtSec;
        const breath = 0.88 + 0.12 * Math.sin(tSec * 0.21 + nc.ph);
        const a = 0.62 * nc.w * nA * zf * breath;
        const vis = showClouds && a > 0.004;
        if (nc.spr.visible !== vis) nc.spr.setVisible(vis);
        if (!vis) continue;
        const r = nc.rr * (1 + (nc.inner ? 0.6 : 0.32) * open) + 0.012 * Math.sin(tSec * 0.13 + nc.ph);
        nc.spr.setPosition(cxW + Math.cos(nc.th) * this.tacticalW * r, cyW + Math.sin(nc.th) * this.tacticalH * r);
        const sc = nc.sc * (1 + 0.45 * open) * (0.97 + 0.03 * Math.sin(tSec * 0.17 + nc.ph * 1.7));
        nc.spr.setScale(sc, sc * 0.82).setRotation(0.06 * Math.sin(tSec * 0.05 + nc.ph)).setAlpha(a);
      }
    }
    if (this.nightVignette) {
      const vA = 0.85 * nightN * nightN * (3 - 2 * nightN);
      const on = vA > 0.004;
      if (this.nightVignette.visible !== on) this.nightVignette.setVisible(on);
      if (on) {
        this.nightVignette.setPosition(vw / 2, vh / 2)
          .setScale(invZ * ((vw + 24) / 256), invZ * ((vh + 24) / 256)).setAlpha(vA);
      }
    }

    // 4) Mevsim partikülleri (YALNIZCA yakın taktik görünümde — uzak okyanusta beyaz benek YOK!) & 3 süzülen martı
    const ag = this.atmoGfx;
    if (ag) {
      ag.clear();
      const view = cam.worldView;
      const showAtmoDust = z >= 0.14;
      const pCount = (!showAtmoDust || profile === 'eco') ? 0 : profile === 'balanced' ? 14 : this.atmoParticles.length;
      const season = store.season || 'spring';
      const isSnowing = wf > 0.28;
      const pCol = isSnowing ? 0xf0f8ff : season === 'autumn' ? 0xe07834 : 0xfff2c2;
      const pAlpha = isSnowing
        ? Phaser.Math.Linear(0.16, 0.46, (wf - 0.28) / 0.72)
        : (season === 'autumn' ? 0.42 : 0.30);
      const effCount = isSnowing ? Math.max(3, Math.round(pCount * (0.25 + 0.75 * wf))) : pCount;

      for (let i = 0; i < effCount; i++) {
        const pt = this.atmoParticles[i];
        pt.rx = (pt.rx + pt.vx * dtSec) % 1.0;
        pt.ry = (pt.ry + pt.vy * dtSec) % 1.0;
        const px = view.x + pt.rx * view.width;
        const py = view.y + pt.ry * view.height + Math.sin(tSec * 1.8 + pt.phase) * (8 * invZ);
        const r = pt.size * invZ;
        ag.fillStyle(pCol, pAlpha);
        if (!isSnowing && season === 'autumn') ag.fillEllipse(px, py, r * 2.2, r * 1.2);
        else ag.fillCircle(px, py, r);
      }

      // Deniz üzerinde yavaşça süzülen 3 zarif martı silüeti (gece martı yok)
      if (profile !== 'eco' && nightN < 0.5) {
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

  /** Çift katmanlı gravür haritacı bölge sınırları (oyuk koyu gölge + ince sıcak parşömen ışıltısı) */
  _drawSubtleZoneEdges(edges, px = 5) {
    const g = this.zoneEdgesGfx;
    if (!g) return;
    g.clear();
    const dashLen = 9.5 * px;
    const gapLen = 7.5 * px;
    const drawDashedPass = (lineW, col, alpha, ox, oy) => {
      g.lineStyle(lineW, col, alpha);
      for (const e of edges) {
        if (e.zoneB === -1 || !e.path || e.path.length < 2) continue;
        let carry = 0;
        let drawing = true;
        for (let i = 0; i < e.path.length - 1; i++) {
          let x0 = e.path[i][0] * WORLD_SCALE + ox, y0 = e.path[i][1] * WORLD_SCALE + oy;
          const x1 = e.path[i + 1][0] * WORLD_SCALE + ox, y1 = e.path[i + 1][1] * WORLD_SCALE + oy;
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
    };
    // Alt oyuk gölge + 0.7px kaydırılmış sıcak parşömen kenar parıltısı (kabartmalı harita çizgisi)
    drawDashedPass(1.35 * px, 0x061018, 0.24, 0, 0);
    drawDashedPass(0.72 * px, 0xf4e8c8, 0.14, 0.7 * px, 0.7 * px);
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

  /** Sunucu NavGrid ile birebir dağ/göl arazi engeli kontrolü (inşa hayaleti anlık uyarısı için) */
  _isTerrainBlocked(wx, wy) {
    const c = store.continent;
    if (!c) return false;
    const lx = wx / WORLD_SCALE;
    const ly = wy / WORLD_SCALE;
    // Sunucunun Blender ızgarası (dağ + göl) varsa birebir onu kullan
    const tg = store.terrainGrid;
    if (tg?.mountain) {
      if (!store._terrainGridDec) {
        const unpack = (b64) => {
          const bin = atob(b64);
          const out = new Uint8Array(tg.cols * tg.rows);
          for (let i = 0; i < out.length; i++) out[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
          return out;
        };
        store._terrainGridDec = { m: unpack(tg.mountain), l: unpack(tg.lake) };
      }
      const cx = Math.max(0, Math.min(tg.cols - 1, Math.floor(lx / tg.cell)));
      const cy = Math.max(0, Math.min(tg.rows - 1, Math.floor(ly / tg.cell)));
      const i = cy * tg.cols + cx;
      if (store._terrainGridDec.m[i]) return true;
      return !!store._terrainGridDec.l[i];   // inşa: göl her mevsim engel (sunucu ile aynı)
    }
    for (const m of store.mountains || []) {
      const dx = lx - m.lx, dy = ly - m.ly;
      const r = (m.r || 26) * 0.94;
      if (dx * dx + dy * dy <= r * r) return true;
    }
    const L_TO_M = 5.0 / (48 * Math.SQRT2);
    const zones = c.zones || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.biome !== 'lake_fish') continue;
      const dxM = (lx - z.cx) * L_TO_M, dyM = (ly - z.cy) * L_TO_M;
      if (dxM * dxM + dyM * dyM > 78) continue;
      const inLake = (xM, yM) => {
        const ang = Math.atan2(yM, xM);
        const rad = 4.35 + 0.80 * Math.sin(ang * 3.0 + z.id) + 0.45 * Math.cos(ang * 2.0 - z.id * 0.7) + 0.55;
        return Math.hypot(xM * 0.88, yM * 1.12) < rad;
      };
      if (inLake(dxM, dyM) || inLake(dxM, dyM - 0.85)) return true;
    }
    return false;
  }

  _redrawGrid() {
    const g = this.gridGfx;
    if (!g || !this.gridVisible || store.mode !== 'playing' || !store.continent) return;
    const cam = this.cameras.main;
    if (cam.zoom < MIN_BUILD_ZOOM) { g.clear().setVisible(false); return; }
    g.clear().setVisible(true);

    const isOutpost = store.tool === 17;
    const myId = store.myPlayerId;
    const zones = store.continent.zones;

    // Uzak/Orta zoomda (0.10..0.22): inşa edilebilir tüm bölgeleri zarif ışıkla vurgula + imleç çevresinde 7×7 kare kılavuz çiz!
    if (cam.zoom < 0.22) {
      const strokeW = Math.max(2.2, 1.9 / cam.zoom);
      for (let zi = 0; zi < zones.length; zi++) {
        const z = zones[zi];
        const owner = store.zoneOwners[zi];
        let valid = owner === myId;
        let col = 0xe5c168;
        if (isOutpost) {
          const activeDen = (store.wolfDens || []).some((d) => d.z === zi && !d.dead);
          const myTeam = store.players?.[myId]?.teamId;
          const hostileHere = (store.units || []).some((u) => u.z === zi && u.o !== myId && (u.o === 'wild' || store.players?.[u.o]?.teamId !== myTeam));
          valid = owner === null && !activeDen && !hostileHere && z.neighbors.some((n) => store.zoneOwners[n] === myId)
            && !(z.isSpawn && store.peaceLeft > 0);
          col = 0x5eead4;
        }
        if (!valid) continue;
        g.fillStyle(col, 0.11);
        g.lineStyle(strokeW, col, 0.45);
        g.beginPath();
        for (let i = 0; i < z.poly.length; i++) {
          const x = z.poly[i][0] * WORLD_SCALE, y = z.poly[i][1] * WORLD_SCALE;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.closePath();
        g.fillPath();
        g.strokePath();
      }

      // İmleç / aktif düzenleme noktası çevresinde 7×7 yerel izometrik kılavuz halesi
      const anchor = this.edit?.at || this.edit?.end || this.hoverCell;
      if (anchor) {
        const cx0 = anchor.x, cy0 = anchor.y;
        const rad = 3;
        const lineW = Math.max(1.8, 1.35 / cam.zoom);
        for (let dx = -rad; dx <= rad; dx++) {
          for (let dy = -rad; dy <= rad; dy++) {
            const gx = cx0 + dx, gy = cy0 + dy;
            const p = iso(gx, gy);
            const zid = this.hitTestZone(p.x, p.y);
            if (zid < 0) continue;
            const owner = store.zoneOwners[zid];
            const okZone = isOutpost
              ? (owner === null && zones[zid].neighbors.some((n) => store.zoneOwners[n] === myId))
              : (owner === myId);
            if (!okZone) continue;
            const occ = this.allOcc.has(ckey(gx, gy)) || this._isTerrainBlocked(p.x, p.y);
            const falloff = 1 - Math.hypot(dx, dy) / (rad + 1.4);
            g.lineStyle(lineW, occ ? 0xff7058 : (isOutpost ? 0x5eead4 : 0xf5e2b0), Math.max(0.10, falloff * (occ ? 0.34 : 0.48)));
            const pts = [[gx - 0.5, gy - 0.5], [gx + 0.5, gy - 0.5], [gx + 0.5, gy + 0.5], [gx - 0.5, gy + 0.5]].map(([u, v]) => iso(u, v));
            g.strokePoints(pts, true);
          }
        }
      }
      return;
    }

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
        const occ = this.allOcc.has(ckey(gx, gy)) || this._isTerrainBlocked(p.x, p.y);
        g.lineStyle(1.5, occ ? 0xff7058 : col, occ ? 0.16 : alpha);
        const pts = [[gx - 0.5, gy - 0.5], [gx + 0.5, gy - 0.5], [gx + 0.5, gy + 0.5], [gx - 0.5, gy + 0.5]].map(([u, v]) => iso(u, v));
        g.strokePoints(pts, true);
      }
    }
  }

  /** Uzun sancaklı karakolun mızrak ucunun zeminden ekran yüksekliği (rozet / can çubuğu sancağın üstüne oturur) */
  _outpostTopY(lv) {
    const L = Math.min(5, Math.max(1, lv || 1));
    const poleH = [3.90, 4.20, 4.55, 4.85, 5.20][L - 1];
    return (poleH + 0.62) * 21.3 * 1.3 * (1 + (L - 1) * 0.025);
  }

  /** Tüm oyuncuların gördüğü ortak kanonik krallık rengi (0xRRGGBB) */
  _ownerColorInt(ownerId) {
    if (!ownerId || ownerId === 'wild') return 0xd97706;
    if (ownerId === NEUTRAL_OWNER) return 0x8c8a82; // tarafsız bölgede sahipsiz kalan yapı: soluk gri
    const p = store.players?.[ownerId];
    if (p?.color) return hexToInt(p.color);
    return ownerId === store.myPlayerId ? 0x2e86de : 0xe03c3c;
  }

  /** Bir sprite veya yapıya o oyuncunun kanonik krallık rengini seçici GPU shader ile uygular */
  _applyTeamShader(obj, ownerId) {
    if (!this.hasTeamShader || !obj || !ownerId || ownerId === 'wild') return obj;
    obj.setPipeline('TeamColor').setTint(this._ownerColorInt(ownerId));
    return obj;
  }

  _checkUpgradePop(structId, lv, img, gx, gy) {
    if (!structId || !img) return;
    if (!this._structLvMap) this._structLvMap = new Map();
    const prev = this._structLvMap.get(structId);
    this._structLvMap.set(structId, lv);
    if (prev === undefined || lv <= prev || this._fpAsleep) return;
    // Yükseltme dönüşüm efekti: yumuşak scale pop + altın ışık halesi + kıvılcım partikülleri!
    const tx = img.scaleX, ty = img.scaleY;
    img.setScale(tx * 0.84, ty * 0.84);
    this.tweens.add({
      targets: img,
      scaleX: tx * 1.07,
      scaleY: ty * 1.07,
      duration: 160,
      ease: 'Back.easeOut',
      yoyo: false,
      onComplete: () => {
        if (img.scene) this.tweens.add({ targets: img, scaleX: tx, scaleY: ty, duration: 150, ease: 'Sine.easeInOut' });
      },
    });
    const p = iso(gx, gy);
    const ring = this.add.circle(p.x, p.y - 6, 18, 0xf6c95e, 0.22).setStrokeStyle(3, 0xffe48f, 0.95).setDepth(img.depth + 5);
    this.tweens.add({
      targets: ring,
      scaleX: 3.1,
      scaleY: 2.0,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.35;
      const dist = 26 + Math.random() * 30;
      const sp = this.add.circle(p.x, p.y - 14, 3.2, i % 2 ? 0xffe89c : 0xf5b83d, 0.95).setDepth(img.depth + 6);
      this.tweens.add({
        targets: sp,
        x: p.x + Math.cos(ang) * dist,
        y: p.y - 26 - Math.random() * 28 + Math.sin(ang) * dist * 0.5,
        alpha: 0,
        scale: 0.2,
        duration: 480 + Math.random() * 180,
        ease: 'Quad.easeOut',
        onComplete: () => sp.destroy(),
      });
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

      const useTeamColor = tint === null && alpha >= 0.99 && !!c.ownerId && c.ownerId !== 'wild';
      const shadeOwner = c.neutral ? NEUTRAL_OWNER : c.ownerId;

      if (c.code === 99) {
        const cLv = Math.min(5, Math.max(1, c.level || 1));
        const tk = `tower_${c.team}_${cLv}`;
        const img = this._placeIsoSprite(tk, gx, gy, d + 2, alpha, tint);
        if (img) {
          if (useTeamColor) this._applyTeamShader(img, shadeOwner);
          this._checkUpgradePop(c.structId, cLv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx, gy, structId: c.structId });
        }
        continue;
      }

      if (isCamp(c.code)) {
        const kind = CAMP_KIND[c.code];
        const lv = Math.min(5, Math.max(1, c.level || 1));
        const lumberKey = lv >= 2 && this.textures.exists(`bs_c_lumber_lv${lv}`) ? `bs_c_lumber_lv${lv}` : 'bs_c_lumber';
        const outpostKey = lv >= 2 && this.textures.exists(`bs_outpost_frontier_lv${lv}`) ? `bs_outpost_frontier_lv${lv}` : 'bs_outpost_frontier';

        if (c.code === 16 && this.textures.exists(lumberKey)) {
          const p = iso(gx, gy);
          const baseSc = lv >= 5 ? 0.30 : lv >= 4 ? 0.31 : 0.32;
          const img = this.add.image(p.x, p.y + 8, lumberKey).setOrigin(0.5, 0.68).setScale(baseSc * (1 + (lv - 1) * 0.025)).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          else if (useTeamColor) this._applyTeamShader(img, shadeOwner);
          this._checkUpgradePop(c.structId, lv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 17 && this.textures.exists(outpostKey)) {
          const p = iso(gx, gy);
          // Uzun sancaklı render: görsel kare ve sancak boyu kademeye göre değişir; manifestteki zemin çapası (ax/ay)
          // ve ölçek (k) kullanılır → kaide her kademede 2×2 kampın tam ortasına, aynı dünya ölçeğinde oturur.
          const om = store.manifest?.blitz_structures?.[outpostKey.slice(3)];
          let img;
          if (om?.k && Number.isFinite(om.ax) && Number.isFinite(om.ay)) {
            const sc = (0.32 * 1.3845 * 1.3) * (1 + (lv - 1) * 0.025) / om.k; // eski karakoldan %30 iri: sancak uzaktan okunur
            img = this.add.image(p.x, p.y, outpostKey).setOrigin(om.ax / om.w, om.ay / om.h).setScale(sc).setDepth(d + 2).setAlpha(alpha);
          } else {
            const baseSc = lv >= 5 ? 0.31 : lv >= 4 ? 0.315 : 0.32;
            img = this.add.image(p.x, p.y + 8, outpostKey).setOrigin(0.5, 0.68).setScale(baseSc * (1 + (lv - 1) * 0.025)).setDepth(d + 2).setAlpha(alpha);
          }
          if (tint !== null) img.setTint(tint);
          else if (useTeamColor) this._applyTeamShader(img, shadeOwner);
          this._checkUpgradePop(c.structId, lv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 15 && this.textures.exists(`bs_scout_tower_${lv}`)) {
          const p = iso(gx, gy);
          const sk = `bs_scout_tower_${lv}`;
          const img = this.add.image(p.x, p.y + 8, sk).setOrigin(0.5, 0.72).setScale(0.33 * (1 + (lv - 1) * 0.025)).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          else if (useTeamColor) this._applyTeamShader(img, shadeOwner);
          this._checkUpgradePop(c.structId, lv, img, gx, gy);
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
            else if (useTeamColor) this._applyTeamShader(ban, shadeOwner);
            cont.add(ban);
          }
          objs.push(cont);
          if (collectHits) hits.push({ img: cont, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (C?.[kind]?.[c.team]) {
          const tieredKey = lv >= 2 && this.textures.exists(`c_${kind}_blue_lv${lv}`)
            ? `c_${kind}_blue_lv${lv}`
            : C[kind][c.team];
          const img = this._placeIsoSprite(tieredKey, gx, gy, d + 2, alpha, tint);
          if (img) {
            if (useTeamColor) this._applyTeamShader(img, shadeOwner);
            this._checkUpgradePop(c.structId, lv, img, gx, gy);
            objs.push(img);
            if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
          }
        }
        continue;
      }

      const mat = c.code === 1 ? 'wood' : 'stone';
      const wallDef = B?.walls?.[mat];
      let armCount = 0;
      if (wallDef) {
        for (const [arm, [dx, dy, dd]] of Object.entries(ARMS)) {
          const nb = cellsMap.get(ckey(gx + dx, gy + dy));
          if (nb && nb.ownerId === c.ownerId && nb.code >= 1 && nb.code <= 6) {
            armCount++;
            const armImg = this._placeIsoSprite(wallDef.arms[arm], gx, gy, d + dd * 10, alpha, tint);
            if (armImg) objs.push(armImg);
          }
        }
      }
      if (c.code <= 2 && wallDef) {
        const post = this._placeIsoSprite(wallDef.post, gx, gy, d, alpha, tint);
        if (post) { objs.push(post); if (collectHits) hits.push({ img: post, gx, gy, structId: c.structId }); }
      } else {
        // Duvar kollarını içine alan izometrik sekizgen taş burç soketi (duvar-kule boşluksuz birleşim!)
        if (armCount > 0) {
          const p = iso(gx, gy);
          const sg = this.add.graphics().setDepth(d + 0.5).setAlpha(alpha * 0.92);
          const rx = 28, ry = 28 * ISO_ELLIPSE;
          const oct = [];
          for (let oi = 0; oi < 8; oi++) {
            const ang = (oi / 8) * Math.PI * 2 + Math.PI / 8;
            oct.push({ x: p.x + Math.cos(ang) * rx, y: p.y + 4 + Math.sin(ang) * ry });
          }
          sg.fillStyle(0x27313d, 0.78).fillPoints(oct, true);
          sg.lineStyle(1.8, 0x9aa8b8, 0.72).strokePoints(oct, true);
          objs.push(sg);
        }
        const tDef = B?.towers?.[TIER_KIND[c.code]];
        const tk = tDef?.[c.team];
        if (tk) {
          const img = this._placeIsoSprite(tk, gx, gy, d + 1, alpha, tint);
          if (img) {
            if (useTeamColor) this._applyTeamShader(img, shadeOwner);
            objs.push(img);
            if (collectHits) hits.push({ img, gx, gy, structId: c.structId });
          }
        }
      }
    }
    return { objs, hits };
  }

  /**
   * Artımlı yapı eşitlemesi: yalnız DEĞİŞEN yapıların (ve duvar bağlantısı için ±1 komşu hücrelerin) görselleri
   * yeniden kurulur. Eskiden herhangi bir bina değişince tüm haritadaki yapılar, rozet yazıları ve işçiler
   * baştan oluşturuluyordu (8 krallık sürekli inşa ederken 5–10 ms'lik kare takılmaları).
   */
  _syncStructures() {
    const structs = store.structures || [];
    // Kendini onaran karakollar (sunucu sh=1): şifa parıltısı her karede bu kümeye bakar
    const sh = new Set();
    for (const s of structs) if (s.sh) sh.add(s.id);
    this._outpostSelfHeal = sh;
    const zo = store.zoneOwners || [];
    // Bölge sahipliği de imzada: karakol yıkılınca o bölgedeki yapılar anında tarafsız görünüme geçer
    const isNeutral = (s) => s.code !== 99 && s.zoneId >= 0 && zo.length > 0 && zo[s.zoneId] !== s.ownerId;
    const sig = structs.map((s) => `${s.id}:${s.code}:${s.level}:${s.gx},${s.gy}:${s.ownerId}:${store.players?.[s.ownerId]?.color || ''}:${isNeutral(s) ? 'n' : ''}`).join('|');
    if (sig === this._lastStructSig) return;
    this._lastStructSig = sig;
    if (!this._cellObjs) this._cellObjs = new Map();   // hücre anahtarı -> { sig, objs, hits }
    if (!this._structRec) this._structRec = new Map(); // yapı id -> { sig, objs, torch, workers, badges }

    this.allOcc.clear();
    this.ownOcc.clear();

    const cellsMap = new Map();
    const myId = store.myPlayerId;
    const liveIds = new Set();

    for (const st of structs) {
      const isMe = st.ownerId === myId;
      const team = this.hasTeamShader ? 'blue' : (isMe ? 'blue' : 'red');
      const owner = store.players[st.ownerId];
      const neutral = isNeutral(st);
      const rec = { gx: st.gx, gy: st.gy, code: st.code, level: st.level, structId: st.id, ownerId: st.ownerId, zoneId: st.zoneId };

      if (st.code === 99) {
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const k = ckey(st.gx + dx, st.gy + dy);
          this.allOcc.set(k, rec);
          if (isMe) this.ownOcc.set(k, rec);
        }
        cellsMap.set(ckey(st.gx, st.gy), { code: 99, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral });
      } else if (isCamp(st.code)) {
        for (const [cx, cy] of campCells(st.gx, st.gy)) {
          const k = ckey(cx, cy);
          this.allOcc.set(k, rec);
          if (isMe) this.ownOcc.set(k, rec);
        }
        cellsMap.set(ckey(st.gx + 0.5, st.gy + 0.5), { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral });
      } else {
        const k = ckey(st.gx, st.gy);
        this.allOcc.set(k, rec);
        if (isMe) this.ownOcc.set(k, rec);
        cellsMap.set(k, { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral });
      }

      // Yapıya bağlı ek görseller (meşale, işçi, seviye rozeti): yalnız bu yapının imzası değişirse yeniden kur
      liveIds.add(st.id);
      const ssig = `${st.code}:${st.level}:${st.gx},${st.gy}:${st.ownerId}:${owner?.color || ''}:${team}:${neutral ? 'n' : ''}`;
      const prevEx = this._structRec.get(st.id);
      if (prevEx && prevEx.sig === ssig) continue;
      if (prevEx) this._destroyStructExtras(prevEx);
      const ex = { sig: ssig, objs: [], torch: [], workers: [], badges: [] };
      this._structRec.set(st.id, ex);

      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const baseD = 1000 + ((isCamp(st.code) ? st.gx + st.gy + 1 : st.gx + st.gy) * 10);

      // Savunma kuleleri: korkuluk köşelerine oturan gerçek meşale (sap + demir kafes + canlı alev) + küçük sıcak hale.
      // Işık havuzu kule başına TEK kaynak olarak kulenin dibine düşer (daynight.js, kümelenir; beyaza yanmaz).
      const towerKind = st.code >= 3 && st.code <= 6 ? TIER_KIND[st.code] : null;
      const thM = store.manifest?.fx?.torch_held;
      const useHeld = !!thM && this.textures.exists('torch_held');
      if (towerKind && TOWER_TORCH_MOUNTS[towerKind] && (useHeld || this.textures.exists('dn_torch'))) {
        TOWER_TORCH_MOUNTS[towerKind].forEach(([tx, ty], ti) => {
          // Blender meşalesi: korkuluk köşesine tutamağından oturur (ölçek: 1/k → yapılarla aynı metre/piksel)
          const torch = useHeld
            ? this.add.image(p.x + tx, p.y + ty + 8, 'torch_held', `t_${(ti * 7) % 20}`)
              .setOrigin(thM.ax / thM.fw, thM.ay / thM.fh).setScale(1 / thM.k).setDepth(baseD + 4.2)
            : this.add.image(p.x + tx, p.y + ty, 'dn_torch', ti % 6).setOrigin(0.5, 0.96).setScale(0.48).setDepth(baseD + 4.2);
          const flameDy = useHeld ? (thM.ay - thM.flameY) / thM.k - 8 : 96 * 0.48 * 0.50;
          const glow = this.textures.exists('torch_glow')
            ? this.add.image(p.x + tx, p.y + ty - flameDy, 'torch_glow')
              .setBlendMode(Phaser.BlendModes.ADD).setScale(0.30).setAlpha(0.35).setDepth(baseD + 4.3)
            : null;
          ex.objs.push(torch);
          if (glow) ex.objs.push(glow);
          ex.torch.push({
            spr: glow || torch, torch, baseScale: 0.30, phase: Math.random() * 10, small: true,
            frame0: ti * 3,
            pool: ti === 0 ? { x: p.x, y: p.y + 6, r: 560 } : null,
            top: { x: p.x + tx, y: p.y + ty - 8 },
          });
        });
      }

      if ((st.code === 99 || (isCamp(st.code) && st.code !== 17 && (st.level || 1) >= 3)) && this.textures.exists('torch_glow')) {
        const sLv = st.level || 1;
        const pts = st.code === 99
          ? (sLv >= 4 ? [[-52, -30], [50, -26], [-32, -88], [32, -88], [0, -124]] : [[-48, -28], [46, -24], [0, -108]])
          : (sLv >= 5 ? [[-26, -34], [26, -34]] : [[0, -48]]);
        for (const [tx, ty] of pts) {
          const tg = this.add.image(p.x + tx, p.y + ty, 'torch_glow')
            .setBlendMode(Phaser.BlendModes.ADD).setScale(st.code === 99 ? 1.15 : 0.78).setAlpha(0.72).setDepth(baseD + 4);
          ex.objs.push(tg);
          ex.torch.push({ spr: tg, baseScale: tg.scale, phase: Math.random() * 10 });
        }
      }

      // Sınır Karakolu = şifa sancağı: halka yerine sıcak altın ışık. Zeminde yumuşak ışık havuzu + güneş armasında
      // nefes alır gibi parıltı; karakol kendini onarırken (sh) ikisi de belirgin biçimde güçlenir.
      if (st.code === 17 && !neutral && this.textures.exists('torch_glow')) {
        const lvS = 1 + ((st.level || 1) - 1) * 0.025;
        const embZ = [3.14, 3.40, 3.70, 3.98, 4.25][Math.min(5, Math.max(1, st.level || 1)) - 1];
        const pool = this.add.image(p.x, p.y + 2, 'torch_glow')
          .setBlendMode(Phaser.BlendModes.ADD).setScale(2.8 * lvS, 1.4 * lvS).setAlpha(0.3).setDepth(baseD - 1);
        const emb = this.add.image(p.x, p.y - embZ * 21.3 * 1.3 * lvS, 'torch_glow')
          .setBlendMode(Phaser.BlendModes.ADD).setScale(0.95 * lvS).setAlpha(0.35).setDepth(baseD + 4);
        ex.objs.push(pool, emb);
        const ph = Math.random() * 10;
        ex.torch.push({ spr: pool, baseScaleX: pool.scaleX, baseScaleY: pool.scaleY, phase: ph, heal: 'pool', structId: st.id });
        ex.torch.push({ spr: emb, baseScale: emb.scale, phase: ph, heal: 'emb', structId: st.id });
      }

      if (!neutral && (st.code === 13 || st.code === 14 || st.code === 16) && store.manifest?.units) { // tarafsız bölgede işçi çalışmaz
        const uKey = `${st.code === 14 ? 'cook' : 'miner'}_${team}`;
        const um = store.manifest.units[uKey];
        if (um && this.textures.exists('u_' + uKey)) {
          const wp = iso(st.gx + 1.05, st.gy + 0.95);
          const worker = this.add.sprite(wp.x, wp.y, 'u_' + uKey, UnitArt.firstFrame(uKey))
            .setOrigin(um.ax / um.fw, um.ay / um.fh).setScale(1 / (um.k || 1.8)).setDepth(baseD + 5);
          if (this.hasTeamShader) this._applyTeamShader(worker, st.ownerId);
          else if (st.code === 16) worker.setTint(0xe8d0a8);
          const animKey = UnitArt.key(uKey, 'work', 'front') || UnitArt.key(uKey, 'idle', 'front');
          if (animKey) worker.play(animKey);
          ex.workers.push(worker);
        }
      }

      // Yükseltilmiş tüm yapılar (Kale, Kışlalar, Maden/Aşçı/Oduncu, İzci, Karakol · Sv.2..Sv.5) üzerinde zarif seviye rozeti
      if ((st.code === 99 || isCamp(st.code)) && (st.level || 1) >= 2) {
        const yOff = st.code === 99 ? -128 - (st.level - 1) * 10 : st.code === 17 ? -this._outpostTopY(st.level) - 6 : -84;
        const bCont = this.add.container(p.x, p.y + yOff).setDepth(baseD + 12);
        const kCol = this._ownerColorInt(neutral ? NEUTRAL_OWNER : st.ownerId);
        // Rozet zemini bir kez dokuya pişirilir (Graphics her karede yeniden üçgenlenmez → kare başı ~0.2 ms/rozet kazanç)
        const bKey = `sbadge_${kCol.toString(16)}_${st.level >= 5 ? 'g' : 'n'}`;
        if (!this.textures.exists(bKey)) {
          const bgG = this.make.graphics({ x: 0, y: 0 }, false);
          bgG.fillStyle(0x09111a, 0.90).fillRoundedRect(2, 2, 44, 20, 4);
          bgG.fillStyle(kCol, 0.96).fillRoundedRect(4, 4, 4, 16, 2);
          bgG.lineStyle(1.5, st.level >= 5 ? 0xffe082 : 0xe5c168, 0.95).strokeRoundedRect(2, 2, 44, 20, 4);
          bgG.generateTexture(bKey, 48, 24);
          bgG.destroy();
        }
        const bg = this.add.image(0, 0, bKey);
        const txt = this.add.text(3, 0, `Sv.${st.level}`, {
          fontFamily: "'Alegreya Sans', system-ui, sans-serif", fontSize: '12.5px', fontStyle: '800',
          color: st.level >= 5 ? '#ffe896' : '#fef0c7',
        }).setOrigin(0.5, 0.5);
        bCont.add([bg, txt]);
        ex.badges.push(bCont);
      }
    }
    for (const [id, ex] of this._structRec) {
      if (!liveIds.has(id)) { this._destroyStructExtras(ex); this._structRec.delete(id); }
    }

    // Hücre görselleri: değişen hücreler + ±1 komşuları (duvar bağlantı parçaları komşuya bakar)
    const cellSig = (c) => `${c.code}:${c.team}:${c.ownerId}:${c.level}:${c.structId}:${c.color || ''}:${c.neutral ? 'n' : ''}`;
    const dirty = new Set();
    const markAround = (k) => {
      const [gx, gy] = k.split(',').map(Number);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nk = ckey(gx + dx, gy + dy);
        if (cellsMap.has(nk) || this._cellObjs.has(nk)) dirty.add(nk);
      }
      dirty.add(k);
    };
    for (const [k, c] of cellsMap) {
      const prev = this._cellObjs.get(k);
      if (!prev || prev.sig !== cellSig(c)) markAround(k);
    }
    for (const k of this._cellObjs.keys()) if (!cellsMap.has(k)) markAround(k);

    for (const k of dirty) {
      const prev = this._cellObjs.get(k);
      if (prev) { for (const o of prev.objs) o.destroy(); this._cellObjs.delete(k); }
      const c = cellsMap.get(k);
      if (!c) continue;
      const res = this._composeStructures(cellsMap, { onlyKeys: new Set([k]), depthBase: 1000, alpha: 1, collectHits: true });
      this._cellObjs.set(k, { sig: cellSig(c), objs: res.objs, hits: res.hits });
    }

    // Düz listeler (görünürlük ayıklaması, isabet testi, meşale titreşimi) kayıtlardan yeniden toplanır
    const objs = [], badges = [], workers = [], torch = [], hits = [];
    for (const ex of this._structRec.values()) {
      for (const o of ex.objs) objs.push(o);
      for (const b of ex.badges) badges.push(b);
      for (const w of ex.workers) workers.push(w);
      for (const t of ex.torch) torch.push(t);
    }
    for (const ce of this._cellObjs.values()) {
      for (const o of ce.objs) objs.push(o);
      for (const h of ce.hits) hits.push(h);
    }
    this.structObjs = objs;
    this.structBadges = badges;
    this.structWorkers = workers;
    this.torchGlows = torch;
    this.allHits = hits;
    this.ownHits = hits.filter((h) => !!this.ownOcc.get(ckey(h.gx, h.gy)));
    this._cellsCache = cellsMap;
    if (this.gridVisible) this._redrawGrid();
    this.syncDemolishVisuals();
  }

  _destroyStructExtras(ex) {
    for (const o of ex.objs) o.destroy();
    for (const w of ex.workers) w.destroy();
    for (const b of ex.badges) b.destroy();
  }

  _clearGhost() {
    for (const o of this.ghostObjs) o.destroy();
    this.ghostObjs = [];
    this.ghostCostText?.setVisible(false);
  }

  /** Oyuncunun YALNIZ dış imparatorluk kara sınırlarını (ownerA === myId && ownerB !== myId) iç ofsetli zincirlere ayırır */
  _getOuterBorderChains(myId) {
    const c = store.continent;
    if (!c || !myId) return [];
    const sig = `${myId}|${(store.zoneOwners || []).join(',')}`;
    if (this._outerBorderCache?.sig === sig) return this._outerBorderCache.chains;

    const rawSegs = [];
    const INSET_WORLD = 52; // ~1.05 ızgara hücresi bölge içine çek (taşma = 0!)
    const PROBE_WORLD = 38;

    for (let zi = 0; zi < c.zones.length; zi++) {
      if (store.zoneOwners[zi] !== myId) continue;
      const hasAnchor = (store.structures || []).some((s) => s.ownerId === myId && s.zoneId === zi && (s.code === 99 || s.code === 17) && s.hp > 0);
      if (!hasAnchor) continue;
      const z = c.zones[zi];
      const poly = z.poly || [];
      if (poly.length < 3) continue;
      const zcx = z.cx * WORLD_SCALE, zcy = z.cy * WORLD_SCALE;

      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const ax = a[0] * WORLD_SCALE, ay = a[1] * WORLD_SCALE;
        const bx = b[0] * WORLD_SCALE, by = b[1] * WORLD_SCALE;
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy);
        if (len < 12) continue;
        // Kenarın dış normalini bul (bölge merkezinden uzağa bakan yön)
        let nx = -dy / len, ny = dx / len;
        const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
        if ((mx - zcx) * nx + (my - zcy) * ny < 0) { nx = -nx; ny = -ny; }
        // Dış taraftaki komşu bölgeyi yokla: yalnız KARA ve BANA AİT OLMAYAN dış sınırlar!
        const nbZid = this.hitTestZone(mx + nx * PROBE_WORLD, my + ny * PROBE_WORLD);
        if (nbZid < 0 || store.zoneOwners[nbZid] === myId) continue;

        // Köşeleri bölge içine doğru ofsetle
        rawSegs.push({
          ax: ax - nx * INSET_WORLD, ay: ay - ny * INSET_WORLD,
          bx: bx - nx * INSET_WORLD, by: by - ny * INSET_WORLD,
          rawA: `${Math.round(a[0])},${Math.round(a[1])}`,
          rawB: `${Math.round(b[0])},${Math.round(b[1])}`,
          len,
        });
      }
    }

    // Paylaşılan Voronoi köşelerinden sürekli dış sınır zincirleri ör
    const used = new Uint8Array(rawSegs.length);
    const chains = [];
    const CLOSE_R2 = 130 * 130;

    for (let i = 0; i < rawSegs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const s0 = rawSegs[i];
      const pts = [
        { x: s0.ax, y: s0.ay, isCorner: true, key: s0.rawA },
        { x: s0.bx, y: s0.by, isCorner: true, key: s0.rawB },
      ];
      // İleri ekle
      let grew = true;
      while (grew) {
        grew = false;
        const tail = pts[pts.length - 1];
        for (let j = 0; j < rawSegs.length; j++) {
          if (used[j]) continue;
          const sg = rawSegs[j];
          const matchA = sg.rawA === tail.key || ((sg.ax - tail.x) ** 2 + (sg.ay - tail.y) ** 2 < CLOSE_R2);
          const matchB = sg.rawB === tail.key || ((sg.bx - tail.x) ** 2 + (sg.by - tail.y) ** 2 < CLOSE_R2);
          if (matchA) {
            used[j] = 1;
            tail.x = (tail.x + sg.ax) * 0.5; tail.y = (tail.y + sg.ay) * 0.5;
            pts.push({ x: sg.bx, y: sg.by, isCorner: true, key: sg.rawB });
            grew = true; break;
          } else if (matchB) {
            used[j] = 1;
            tail.x = (tail.x + sg.bx) * 0.5; tail.y = (tail.y + sg.by) * 0.5;
            pts.push({ x: sg.ax, y: sg.ay, isCorner: true, key: sg.rawA });
            grew = true; break;
          }
        }
      }
      // Geri ekle
      grew = true;
      while (grew) {
        grew = false;
        const head = pts[0];
        for (let j = 0; j < rawSegs.length; j++) {
          if (used[j]) continue;
          const sg = rawSegs[j];
          const matchB = sg.rawB === head.key || ((sg.bx - head.x) ** 2 + (sg.by - head.y) ** 2 < CLOSE_R2);
          const matchA = sg.rawA === head.key || ((sg.ax - head.x) ** 2 + (sg.ay - head.y) ** 2 < CLOSE_R2);
          if (matchB) {
            used[j] = 1;
            head.x = (head.x + sg.bx) * 0.5; head.y = (head.y + sg.by) * 0.5;
            pts.unshift({ x: sg.ax, y: sg.ay, isCorner: true, key: sg.rawA });
            grew = true; break;
          } else if (matchA) {
            used[j] = 1;
            head.x = (head.x + sg.ax) * 0.5; head.y = (head.y + sg.ay) * 0.5;
            pts.unshift({ x: sg.bx, y: sg.by, isCorner: true, key: sg.rawB });
            grew = true; break;
          }
        }
      }

      const cumLen = [0];
      for (let k = 1; k < pts.length; k++) {
        cumLen.push(cumLen[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
      }
      const totalLen = cumLen[cumLen.length - 1];
      const closed = pts.length >= 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 130;
      if (totalLen > 10) chains.push({ pts, cumLen, totalLen, closed });
    }

    this._outerBorderCache = { sig, chains };
    return chains;
  }

  /** Verilen dünya noktasını dış sınır zincirlerine en yakın noktaya izdüşürür */
  _projectToBorderChains(wx, wy, chains, preferChainIdx = -1) {
    let best = null;
    for (let ci = 0; ci < chains.length; ci++) {
      if (preferChainIdx >= 0 && ci !== preferChainIdx) continue;
      const ch = chains[ci];
      for (let k = 0; k < ch.pts.length - 1; k++) {
        const a = ch.pts[k], b = ch.pts[k + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const l2 = dx * dx + dy * dy;
        if (l2 < 1) continue;
        const t = Phaser.Math.Clamp(((wx - a.x) * dx + (wy - a.y) * dy) / l2, 0, 1);
        const px = a.x + dx * t, py = a.y + dy * t;
        const dist = Math.hypot(wx - px, wy - py);
        if (!best || dist < best.dist) {
          best = { chainIdx: ci, s: ch.cumLen[k] + Math.sqrt(l2) * t, dist, x: px, y: py };
        }
      }
    }
    return best;
  }

  /** Zincir üstünde belirli bir yay uzunluğundaki (s) dünya noktasını örnekler */
  _sampleChainAt(ch, s) {
    const cs = Phaser.Math.Clamp(s, 0, ch.totalLen);
    for (let k = 0; k < ch.cumLen.length - 1; k++) {
      const s0 = ch.cumLen[k], s1 = ch.cumLen[k + 1];
      if (cs <= s1 || k === ch.cumLen.length - 2) {
        const t = s1 > s0 ? (cs - s0) / (s1 - s0) : 0;
        const a = ch.pts[k], b = ch.pts[k + 1];
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return ch.pts[ch.pts.length - 1];
  }

  /** Sınır mıknatısı (<=1.8 hücre yapış, >2.8 hücre serbest bırak) + L-budama + kule 3-hücre burç seçimi */
  _buildSmartWallCells(edit, endWorld) {
    const SNAP_IN = 1.8 * TW2;   // ~86 px
    const SNAP_OUT = 2.8 * TW2;  // ~134 px
    const chains = edit.chains || [];
    const endCell = this.toGrid(endWorld.x, endWorld.y);

    // Histerezisli sınır yapışma kontrolü
    if (edit.snapped && edit.chainIdx >= 0 && chains[edit.chainIdx]) {
      const pr = this._projectToBorderChains(endWorld.x, endWorld.y, chains, edit.chainIdx);
      if (!pr || pr.dist > SNAP_OUT) {
        edit.snapped = false;
      } else {
        edit.s1 = pr.s;
      }
    } else if (!edit.snapped && chains.length > 0 && edit.startProj && edit.startProj.dist <= SNAP_IN) {
      const pr = this._projectToBorderChains(endWorld.x, endWorld.y, chains, edit.startProj.chainIdx);
      if (pr && pr.dist <= SNAP_IN) {
        edit.snapped = true;
        edit.chainIdx = pr.chainIdx;
        edit.s0 = edit.startProj.s;
        edit.s1 = pr.s;
      }
    }

    let rawCells = [];
    const cornerKeys = new Set();
    const cornerPts = [];
    const guidePts = [];

    if (edit.snapped && edit.chainIdx >= 0 && chains[edit.chainIdx]) {
      const ch = chains[edit.chainIdx];
      const s0 = edit.s0, s1 = edit.s1;
      const dir = s1 >= s0 ? 1 : -1;
      const dist = Math.abs(s1 - s0);
      const steps = Math.max(1, Math.ceil(dist / 26));
      let prevCell = null;
      for (let i = 0; i <= steps; i++) {
        const s = s0 + (s1 - s0) * (i / steps);
        const pt = this._sampleChainAt(ch, s);
        guidePts.push(pt);
        const c = this.toGrid(pt.x, pt.y);
        if (!prevCell) {
          rawCells.push([c.x, c.y]);
        } else if (c.x !== prevCell.x || c.y !== prevCell.y) {
          const bridge = gridLine4(prevCell, c);
          for (let b = 1; b < bridge.length; b++) rawCells.push(bridge[b]);
        }
        prevCell = c;
      }
      rawCells = pruneWallLumps(rawCells);

      // Yay üzerindeki Voronoi sınır köşelerini işaretle (0.62 pirinç burç halkası + kule burç önceliği)
      const sMin = Math.min(s0, s1), sMax = Math.max(s0, s1);
      for (let k = 0; k < ch.pts.length; k++) {
        const cs = ch.cumLen[k];
        if (cs >= sMin - 18 && cs <= sMax + 18) {
          const p = ch.pts[k];
          cornerPts.push({ x: p.x, y: p.y });
          const cc = this.toGrid(p.x, p.y);
          cornerKeys.add(`${cc.x},${cc.y}`);
        }
      }
    } else {
      rawCells = pruneWallLumps(gridLine4(edit.start, endCell));
    }

    // Kule sürükleme (tier 3..6): tek tık -> tek hücre; sürükleme -> köşe burçları + 3 hücre aralık!
    const isTower = edit.tier >= 3 && edit.tier <= 6;
    const finalCells = (isTower && rawCells.length > 1)
      ? selectTowerBastions(rawCells, cornerKeys, 3)
      : rawCells;

    return {
      cells: finalCells,
      snapped: !!edit.snapped,
      guidePts,
      cornerPts,
      ptrWorld: endWorld,
    };
  }

  _drawWallGhost(cells, tier, meta = null) {
    this._clearGhost();
    const me = store.players[store.myPlayerId];
    if (!me) return [];
    const cost = cellCost(tier);
    let remG = me.gold, remW = me.wood;

    const all = new Map(this._cellsCache || []);
    const okSet = new Set();
    const badSet = new Set();
    const validList = [];
    let lastReason = 'Uygun değil';

    for (const [gx, gy] of cells) {
      const k = ckey(gx, gy);
      const exOcc = this.allOcc.get(k);
      const canUpgradeOwnWall = !!(exOcc && tier >= 3 && exOcc.ownerId === store.myPlayerId && exOcc.code >= 1 && exOcc.code <= 2);
      if (exOcc && !canUpgradeOwnWall) { lastReason = 'Alan dolu'; continue; }
      const p = iso(gx, gy);
      const zid = this.hitTestZone(p.x, p.y);
      const hasAnchor = zid >= 0 && (store.structures || []).some((s) => s.ownerId === store.myPlayerId && s.zoneId === zid && (s.code === 99 || s.code === 17) && s.hp > 0);
      const inMine = zid >= 0 && store.zoneOwners[zid] === store.myPlayerId && hasAnchor;
      const blockedTerrain = inMine && this._isTerrainBlocked(p.x, p.y);
      const reqCastle = cost.reqCastle || 1;
      const castleOk = (me.castleLvl || 1) >= reqCastle;
      const afford = remG >= cost.gold && remW >= cost.wood;
      const good = inMine && !blockedTerrain && castleOk && afford;
      if (good) {
        remG -= cost.gold; remW -= cost.wood; validList.push([gx, gy]);
      } else {
        if (!inMine) lastReason = 'Kendi toprağına kur';
        else if (blockedTerrain) lastReason = 'Dağ/Göl üstü';
        else if (!castleOk) lastReason = `Kale Sv.${reqCastle} gerekli`;
        else if (!afford) lastReason = 'Kaynak yetersiz';
      }
      all.set(k, { code: tier, team: 'blue', ownerId: store.myPlayerId });
      (good ? okSet : badSet).add(k);
    }

    const camZoom = Math.max(0.10, this.cameras.main?.zoom || 0.5);
    const strokeW = Math.max(2.2, 1.5 / camZoom);
    const dg = this.add.graphics().setDepth(4990);

    // 1) Dış sınır mıknatısı kılavuz hattı + 0.62 izometrik pirinç burç halkaları (sıfır ◆ elmas!)
    if (meta?.snapped && meta.guidePts?.length >= 2) {
      dg.lineStyle(Math.max(2.4, 2.0 / camZoom), 0xe5c168, 0.72);
      dg.beginPath();
      for (let i = 0; i < meta.guidePts.length; i++) {
        const pt = meta.guidePts[i];
        if (i === 0) dg.moveTo(pt.x, pt.y);
        else dg.lineTo(pt.x, pt.y);
      }
      dg.strokePath();
      for (const cp of meta.cornerPts || []) {
        dg.fillStyle(0xe5c168, 0.16).fillEllipse(cp.x, cp.y, 26, 26 * ISO_ELLIPSE);
        dg.lineStyle(Math.max(1.8, 1.4 / camZoom), 0xf6d580, 0.92).strokeEllipse(cp.x, cp.y, 26, 26 * ISO_ELLIPSE);
        dg.lineStyle(Math.max(1.2, 1.0 / camZoom), 0xfff0c2, 0.85).strokeEllipse(cp.x, cp.y, 10, 10 * ISO_ELLIPSE);
      }
    }

    // 2) Kule menzili (tier 3..6): kule türüne göre renkli, kenarı içten parlayan zarif halka.
    //    Birden çok kule seçilince menziller tek bir dış hatta birleşir (başka menzilin içindeki yaylar çizilmez).
    if (tier >= 3 && tier <= 6 && validList.length > 0) {
      const rKey = TIER_KIND[tier];
      const baseR = (store.config?.mechanics?.TOWER_RANGES?.[rKey] || (tier === 6 ? 174 : 135)) * WORLD_SCALE;
      const centers = validList.map(([gx, gy]) => iso(gx, gy));
      const RANGE_COL = { 3: [0xf2cf78, 0xfff3cf], 4: [0xf59e5b, 0xffe2c2], 5: [0xe9c46a, 0xfff6d8], 6: [0xe87d6a, 0xffd9cf] };
      const [col, colHi] = RANGE_COL[tier] || RANGE_COL[3];
      const px = 1 / camZoom;
      const insideOther = (ci, x, y, k = 0.985) => {
        for (let oj = 0; oj < centers.length; oj++) {
          if (oj === ci) continue;
          const dx = (x - centers[oj].x) / baseR;
          const dy = (y - centers[oj].y) / (baseR * ISO_ELLIPSE);
          if (dx * dx + dy * dy < k) return true;
        }
        return false;
      };
      // Halkayı tek kesintisiz yol olarak çizer; başka menzilin içine düşen kısımları atlar
      const SEG = centers.length > 6 ? 72 : 120;  // çok kuleli sürüklemede çizim maliyetini sınırla
      const ring = (rf, w, c, alpha, ox = 0, oy = 0) => {
        if (alpha <= 0) return;
        dg.lineStyle(w, c, alpha);
        for (let ci = 0; ci < centers.length; ci++) {
          const ct = centers[ci];
          let open = false;
          dg.beginPath();
          for (let sI = 0; sI <= SEG; sI++) {
            const a = (sI / SEG) * Math.PI * 2;
            const ex = ct.x + Math.cos(a) * baseR, ey = ct.y + Math.sin(a) * baseR * ISO_ELLIPSE;
            const x = ct.x + Math.cos(a) * baseR * rf + ox, y = ct.y + Math.sin(a) * baseR * rf * ISO_ELLIPSE + oy;
            if (insideOther(ci, ex, ey)) { open = false; continue; }
            if (!open) { dg.moveTo(x, y); open = true; } else dg.lineTo(x, y);
          }
          dg.strokePath();
        }
      };
      // a) Çok hafif iç dolgu: merkez temiz, kenara doğru yumuşakça koyulaşan ışık (kademeli elipsler)
      for (const ct of centers) {
        dg.fillStyle(col, 0.05).fillEllipse(ct.x, ct.y, baseR * 2, baseR * 2 * ISO_ELLIPSE);
      }
      // b) Kenarın içe doğru parlaması (geniş, saydam bantlar)
      ring(0.945, 18 * px, col, 0.07);
      ring(0.972, 10 * px, col, 0.11);
      ring(0.99, 4.5 * px, col, 0.18);
      // c) Zemine düşen ince koyu gölge + net ana çizgi + parlak iç ışık hattı
      ring(1.0, 3.6 * px, 0x061018, 0.30, 0, 1.4 * px);
      ring(1.0, 2.2 * px, col, 0.92);
      ring(0.986, 0.9 * px, colHi, 0.55);
      // d) Pusula kadranı gibi bölüm çentikleri: 4 ana (uzun) + 12 ara (kısa)
      for (let ci = 0; ci < centers.length; ci++) {
        const ct = centers[ci];
        for (let t = 0; t < 16; t++) {
          const a = (t / 16) * Math.PI * 2 + Math.PI / 4;
          const major = t % 4 === 0;
          const ex = ct.x + Math.cos(a) * baseR, ey = ct.y + Math.sin(a) * baseR * ISO_ELLIPSE;
          if (insideOther(ci, ex, ey)) continue;
          const r0 = baseR * (major ? 0.915 : 0.955);
          const x0 = ct.x + Math.cos(a) * r0, y0 = ct.y + Math.sin(a) * r0 * ISO_ELLIPSE;
          dg.lineStyle((major ? 2.4 : 1.4) * px, major ? colHi : col, major ? 0.95 : 0.6).lineBetween(x0, y0, ex, ey);
          if (major) dg.fillStyle(colHi, 0.95).fillCircle(ex, ey, 2.6 * px);
        }
        // e) Kule tabanında küçük merkez nişanı
        dg.lineStyle(1.4 * px, colHi, 0.7).strokeEllipse(ct.x, ct.y, 18 * px, 18 * px * ISO_ELLIPSE);
      }
    }

    for (const k of okSet) {
      const [x, y] = k.split(',').map(Number);
      const pts = [[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x + 0.5, y + 0.5], [x - 0.5, y + 0.5]].map(([u, v]) => iso(u, v));
      dg.fillStyle(0x5eead4, 0.28).fillPoints(pts, true);
      dg.lineStyle(strokeW, 0x5eead4, 0.85).strokePoints(pts, true);
    }
    for (const k of badSet) {
      const [x, y] = k.split(',').map(Number);
      const pts = [[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x + 0.5, y + 0.5], [x - 0.5, y + 0.5]].map(([u, v]) => iso(u, v));
      dg.fillStyle(0xef4444, 0.34).fillPoints(pts, true);
      dg.lineStyle(strokeW, 0xef4444, 0.85).strokePoints(pts, true);
    }
    this.ghostObjs.push(dg);

    this.ghostObjs.push(...this._composeStructures(all, { onlyKeys: okSet, depthBase: 5000, alpha: 0.78, tint: 0xb8ffb0 }).objs);
    this.ghostObjs.push(...this._composeStructures(all, { onlyKeys: badSet, depthBase: 5000, alpha: 0.60, tint: 0xff6a5a }).objs);

    if (cells.length > 0 && this.ghostCostText) {
      const last = cells[cells.length - 1];
      const lp = iso(last[0], last[1]);
      const n = validList.length;
      const lblSc = Phaser.Math.Clamp(0.55 / camZoom, 0.9, 3.0);
      // Mobilde başparmağın altında kalmaması için pointer'ın 60px üstünde yüzer!
      const anchorX = (IS_MOBILE && meta?.ptrWorld) ? meta.ptrWorld.x : lp.x;
      const anchorY = (IS_MOBILE && meta?.ptrWorld) ? (meta.ptrWorld.y - 60 / camZoom) : (lp.y - 78 * Math.min(2.0, lblSc));
      this.ghostCostText.setScale(lblSc)
        .setText(n > 0 ? `${n}× · ${n * cost.gold}A ${n * cost.wood}O` : lastReason)
        .setColor(n > 0 ? '#a7f3d0' : '#fca5a5')
        .setPosition(anchorX, anchorY)
        .setVisible(true);
    }
    return validList;
  }

  _checkCampPlace(ax, ay, code) {
    const me = store.players[store.myPlayerId];
    if (!me) return { ok: false, reason: 'Bağlantı yok' };
    const cost = cellCost(code);
    if (me.gold < (cost.gold || 0) || me.wood < (cost.wood || 0) || me.food < (cost.food || 0)) {
      return { ok: false, reason: 'Kaynak yetersiz' };
    }
    const cells = campCells(ax, ay);
    if (cells.some(([cx, cy]) => this.allOcc.has(ckey(cx, cy)))) return { ok: false, reason: 'Alan dolu' };

    const cp = iso(ax + 0.5, ay + 0.5);
    const cz = this.hitTestZone(cp.x, cp.y);
    if (cz < 0) return { ok: false, reason: 'Kara üstüne kur' };
    if (this._isTerrainBlocked(cp.x, cp.y) || cells.some(([cx, cy]) => { const q = iso(cx, cy); return this._isTerrainBlocked(q.x, q.y); })) {
      return { ok: false, reason: 'Dağ/Göl üstü' };
    }

    if (code === 17) {
      if (store.zoneOwners[cz] !== null) return { ok: false, reason: 'Tarafsız bölge seç' };
      if (!cells.every(([cx, cy]) => this.zoneAtGrid(cx, cy) === cz)) {
        return { ok: false, reason: 'Tamamı hedef bölgede olmalı' };
      }
      const z = store.continent.zones[cz];
      if (z.isSpawn && store.peaceLeft > 0) return { ok: false, reason: 'Barış süresinde kapalı' };
      if (!z.neighbors.some((n) => store.zoneOwners[n] === me.id)) return { ok: false, reason: 'Sınır komşusu olmalı' };
      if ((store.wolfDens || []).some((d) => d.z === cz && !d.dead)) return { ok: false, reason: 'Önce Kurt İnini yık' };
      const myTeam = me.teamId;
      if ((store.units || []).some((u) => u.z === cz && u.o !== me.id && (u.o === 'wild' || store.players?.[u.o]?.teamId !== myTeam))) {
        return { ok: false, reason: 'Önce düşmanları temizle' };
      }
      return { ok: true, reason: '' };
    }

    const allMine = cells.every(([cx, cy]) => {
      const zid = this.zoneAtGrid(cx, cy);
      if (zid < 0 || store.zoneOwners[zid] !== me.id) return false;
      return (store.structures || []).some((s) => s.ownerId === me.id && s.zoneId === zid && (s.code === 99 || s.code === 17) && s.hp > 0);
    });
    if (!allMine) return { ok: false, reason: 'Kendi Kale/Karakol bölgene kur' };

    // Kale bölgesi: eski sınırlar · Karakol bölgesi: her türden Karakol Sv. kadar (tıklayınca açıklayıcı uyarı)
    const limMsg = zoneLimitMessage(me.id, cz, code);
    if (limMsg) return { ok: false, reason: zoneLimitShort(me.id, cz, code) || 'Sınır dolu', detail: limMsg };
    return { ok: true, reason: '' };
  }

  _canPlaceCamp(ax, ay, code) {
    return this._checkCampPlace(ax, ay, code).ok;
  }

  _drawCampGhost(ax, ay, code) {
    this._clearGhost();
    const res = this._checkCampPlace(ax, ay, code);
    const good = res.ok;
    const m = new Map([[ckey(ax + 0.5, ay + 0.5), { code, team: 'blue', ownerId: store.myPlayerId }]]);
    this.ghostObjs.push(...this._composeStructures(m, { depthBase: 5000, alpha: good ? 0.85 : 0.58, tint: good ? 0xc8ffc0 : 0xff6a5a }).objs);

    const camZoom = Math.max(0.10, this.cameras.main?.zoom || 0.5);
    const lineW = Math.max(3, 2.2 / camZoom);
    const g = this.add.graphics().setDepth(4990);
    g.fillStyle(good ? 0x5eead4 : 0xef4444, 0.30);
    g.lineStyle(lineW, good ? 0x5eead4 : 0xef4444, 0.94);
    const pts = [[ax - 0.5, ay - 0.5], [ax + 1.5, ay - 0.5], [ax + 1.5, ay + 1.5], [ax - 0.5, ay + 1.5]].map(([u, v]) => iso(u, v));
    g.fillPoints(pts, true);
    g.strokePoints(pts, true);
    this.ghostObjs.push(g);

    if (this.ghostCostText) {
      const cp = iso(ax + 0.5, ay + 0.5);
      const c = cellCost(code);
      const lblSc = Phaser.Math.Clamp(0.55 / camZoom, 0.9, 3.0);
      const costStr = code === 17 ? `${c.food}Y · ${c.wood}O` : `${c.gold}A · ${c.wood}O`;
      this.ghostCostText.setScale(lblSc)
        .setText(good ? costStr : (res.reason || 'Uygun değil'))
        .setColor(good ? '#a7f3d0' : '#fca5a5')
        .setPosition(cp.x, cp.y - 108 * Math.min(1.9, lblSc))
        .setVisible(true);
    }
    this._lastCampReason = res.detail || res.reason || '';
    return good;
  }

  _drawBannerGhost(wx, wy) {
    this._clearGhost();
    const me = store.players?.[store.myPlayerId];
    if (!me) return false;
    const c = cellCost(18);
    const zid = this.hitTestZone(wx, wy);
    const hasAnchor = zid >= 0 && (store.structures || []).some((s) => s.ownerId === me.id && s.zoneId === zid && (s.code === 99 || s.code === 17) && s.hp > 0);
    const inMine = zid >= 0 && store.zoneOwners[zid] === me.id && hasAnchor;
    const blocked = this._isTerrainBlocked(wx, wy);
    const afford = me.gold >= (c.gold || 0) && me.wood >= (c.wood || 0);
    const lx = wx / WORLD_SCALE, ly = wy / WORLD_SCALE;
    let tooClose = Number.isFinite(me.rallyWx) && Math.hypot(lx - me.rallyWx, ly - me.rallyWy) < 28;
    if (!tooClose && Array.isArray(me.banners)) {
      tooClose = me.banners.some((b) => Math.hypot(lx - b.wx, ly - b.wy) < 28);
    }
    const good = inMine && !blocked && afford && !tooClose;
    const reason = !inMine ? 'Kendi toprağına dik'
      : blocked ? 'Kara üstüne dik'
      : tooClose ? 'Burada zaten sancak var'
      : !afford ? 'Kaynak yetersiz' : '';

    // Şifa bölgenin tamamında geçerli: önizlemede yarıçap halkası yok, yalnız sıcak ışık havuzu (geçersizse kırmızı)
    const col = good ? 0xe5c168 : 0xef4444;
    const g = this.add.graphics().setDepth(4990);
    for (let li = 0; li < 3; li++) {
      const rr = 26 + li * 12;
      g.fillStyle(good ? 0xffc46b : 0xef4444, 0.09 - li * 0.025).fillEllipse(wx, wy, rr * 2, rr * 2 * ISO_ELLIPSE);
    }
    g.lineStyle(3.0, 0xf2d68a, 0.95).lineBetween(wx, wy, wx, wy - 44);
    g.fillStyle(col, 0.92).fillTriangle(wx + 1, wy - 42, wx + 24, wy - 34, wx + 1, wy - 26);
    this.ghostObjs.push(g);

    if (this.ghostCostText) {
      const camZoom = Math.max(0.10, this.cameras.main?.zoom || 0.5);
      const lblSc = Phaser.Math.Clamp(0.55 / camZoom, 0.9, 3.0);
      this.ghostCostText.setScale(lblSc)
        .setText(good ? `${c.gold}A · ${c.wood}O` : reason)
        .setColor(good ? '#a7f3d0' : '#fca5a5')
        .setPosition(wx, wy - 76 * Math.min(1.9, lblSc))
        .setVisible(true);
    }
    this._lastCampReason = reason;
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
    this.ghostCostText?.setText(`Kaldır (+${rf.gold}A · +${rf.wood}O)`).setColor('#fecaca').setPosition(p.x, p.y - 110).setVisible(true);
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
    if (store.mode !== 'playing' || this.cameras.main.zoom < MIN_BUILD_ZOOM) return false;
    const w = tool ? this._editWorldPt(p) : this.cameras.main.getWorldPoint(p.x, p.y);

    if (tool === 18) {
      const ok = this._drawBannerGhost(w.x, w.y);
      this.edit = { mode: 'banner', wx: w.x, wy: w.y, ok };
      return true;
    }
    if (tool === 19) {
      const ok = this._drawTrapGhost(w.x, w.y);
      this.edit = { mode: 'trap', wx: w.x, wy: w.y, ok };
      return true;
    }

    if (isCamp(tool)) {
      const a = this.campAnchor(w.x, w.y);
      this.edit = { mode: 'camp', code: tool, at: a, ok: false };
      this.showGrid(true);
      this.edit.ok = this._drawCampGhost(a.x, a.y, tool);
      if (this.cameras.main.zoom < 0.22) this._redrawGrid();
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
    const exOwn = this.ownOcc.get(ckey(c.x, c.y));
    const canStartOnOwnWall = !!(exOwn && tool >= 3 && tool <= 6 && exOwn.code >= 1 && exOwn.code <= 2);
    if (exOwn && !canStartOnOwnWall) {
      this.tetherG.clear().setVisible(false);
      return false;
    }
    const zid = this.zoneAtGrid(c.x, c.y);
    if (zid < 0 || store.zoneOwners[zid] !== store.myPlayerId) {
      this.tetherG.clear().setVisible(false);
      return false;
    }
    // Karakol bölgesinde bu kule türünün sınırı doluysa çizime başlamadan nedenini söyle
    if (tool >= 3 && tool <= 6) {
      const limMsg = zoneLimitMessage(store.myPlayerId, zid, tool);
      if (limMsg) {
        this.tetherG.clear().setVisible(false);
        sfx.deny?.();
        store.onToast(limMsg, { dur: 3600 });
        return false;
      }
    }
    const chains = this._getOuterBorderChains(store.myPlayerId);
    const startProj = this._projectToBorderChains(w.x, w.y, chains);
    const snapped = !!(startProj && startProj.dist <= 1.8 * TW2);
    this.edit = {
      mode: 'draw', tier: tool, start: c, end: c, cells: [],
      chains, startProj, snapped,
      chainIdx: snapped ? startProj.chainIdx : -1,
      s0: snapped ? startProj.s : 0,
      s1: snapped ? startProj.s : 0,
      lastEndKey: `${c.x},${c.y}|${snapped ? 1 : 0}`,
    };
    this.showGrid(true);
    const built = this._buildSmartWallCells(this.edit, w);
    this.edit.cells = this._drawWallGhost(built.cells, tool, built);
    if (this.cameras.main.zoom < 0.22) this._redrawGrid();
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
    if (e.mode === 'banner') {
      e.wx = w.x; e.wy = w.y;
      e.ok = this._drawBannerGhost(w.x, w.y);
      return;
    }
    if (e.mode === 'trap') {
      e.wx = w.x; e.wy = w.y;
      e.ok = this._drawTrapGhost(w.x, w.y);
      return;
    }
    if (e.mode === 'camp') {
      const a = this.campAnchor(w.x, w.y);
      if (a.x === e.at.x && a.y === e.at.y) return;
      e.at = a;
      e.ok = this._drawCampGhost(a.x, a.y, e.code);
      if (this.cameras.main.zoom < 0.22) this._redrawGrid();
      store.haptic?.('light');
      return;
    }
    const c = this.toGrid(w.x, w.y);
    const built = this._buildSmartWallCells(e, w);
    const endKey = `${c.x},${c.y}|${built.snapped ? 1 : 0}|${built.cells.length}`;
    if (endKey === e.lastEndKey) return;
    e.lastEndKey = endKey;
    e.end = c;
    e.cells = this._drawWallGhost(built.cells, e.tier, built);
    if (this.cameras.main.zoom < 0.22) this._redrawGrid();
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
    } else if (e.mode === 'banner' && e.ok) {
      store.buyBanner(e.wx / WORLD_SCALE, e.wy / WORLD_SCALE);
      this.spawnBurst(e.wx, e.wy - 22, 0x4ade80, 12);
    } else if (e.mode === 'trap' && e.ok) {
      store.placeTrap?.(e.wx / WORLD_SCALE, e.wy / WORLD_SCALE);
      this.spawnBurst(e.wx, e.wy - 8, 0xb8a27a, 8);
    } else if (e.mode === 'trap' && !e.ok && this._lastCampReason) {
      sfx.deny?.();
      store.onToast(this._lastCampReason);
    } else if (e.mode === 'banner' && !e.ok && this._lastCampReason) {
      sfx.deny?.();
      store.onToast(this._lastCampReason);
    } else if (e.mode === 'camp' && e.ok) {
      store.buildCamp(e.code, e.at.x, e.at.y);
      this.cameras.main.shake(90, 0.0020);
      const q = iso(e.at.x + 0.5, e.at.y + 0.5);
      this.spawnBurst(q.x, q.y - 24, 0xffe49c, 12);
    } else if (e.mode === 'camp' && !e.ok && this._lastCampReason) {
      sfx.deny?.();
      store.onToast(this._lastCampReason, { dur: this._lastCampReason.length > 60 ? 3600 : 1800 });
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
  /** Genişleyen bir krallığın sahip olduğu tüm bölgelerin ağırlık merkezine en yakın kendi bölgesini döndürür */
  _computeEmpireCenter(pid) {
    const c = store.continent;
    const p = store.players?.[pid];
    if (!c?.zones || !p) return { wx: 0, wy: 0, count: 0, zoneId: 0 };
    const owned = [];
    for (let zi = 0; zi < c.zones.length; zi++) {
      if (store.zoneOwners?.[zi] === pid) owned.push(c.zones[zi]);
    }
    const homeZ = c.zones[p.homeZoneId] || owned[0] || c.zones[0];
    if (owned.length <= 1) {
      return {
        wx: homeZ.cx * WORLD_SCALE,
        wy: homeZ.cy * WORLD_SCALE,
        count: owned.length || 1,
        zoneId: homeZ.id,
      };
    }
    let sx = 0, sy = 0;
    for (const zn of owned) { sx += zn.cx; sy += zn.cy; }
    const ax = sx / owned.length, ay = sy / owned.length;
    // Etiketin düşman cebine düşmemesi için ağırlık merkezine en yakın KENDİ bölgesini seç
    let bestZ = homeZ, bestD2 = Infinity;
    for (const zn of owned) {
      const d2 = (zn.cx - ax) ** 2 + (zn.cy - ay) ** 2;
      if (d2 < bestD2) { bestD2 = d2; bestZ = zn; }
    }
    return {
      wx: bestZ.cx * WORLD_SCALE,
      wy: bestZ.cy * WORLD_SCALE,
      count: owned.length,
      zoneId: bestZ.id,
    };
  }

  redrawBorders(force = false) {
    const c = store.continent;
    if (!c || !this.tacticalBorderGfx) return;
    const z = Math.max(0.022, this.cameras.main?.zoom || 0.04);
    const zoomShifted = !this._lastBorderZoom || Math.abs(Math.log(z / this._lastBorderZoom)) > 0.08;
    const allySig = Object.values(store.players || {})
      .map((p) => `${p.id}:${p.teamId || ''}:${p.allianceId || ''}:${p.allianceColor || ''}`)
      .join(';');
    const sig = `${store.zoneOwners.join(',')}|${store.leaderId}|${this.hoverZoneId}|${store.mode}|${allySig}`;
    // Phaser çizgileri her karede yeniden üçgenler: yakınken yalnız görünümün çevresindeki kenarlar çizilir,
    // görünüm çizilen alandan çıkınca yenilenir. Uzak haritada hepsi görünür, ayıklama yapılmaz.
    const v = this.cameras.main.worldView, cov = this._borderCover;
    const near = z >= 0.22 && store.mode === 'playing';
    const covered = near ? cov && v.x >= cov.x0 && v.y >= cov.y0 && v.right <= cov.x1 && v.bottom <= cov.y1 : !cov;
    if (!force && !zoomShifted && covered && sig === this._lastBorderSig) return;
    this._lastBorderSig = sig;
    this._lastBorderZoom = z;
    const area = this._borderCover = near
      ? { x0: v.x - v.width * 0.6, y0: v.y - v.height * 0.6, x1: v.right + v.width * 0.6, y1: v.bottom + v.height * 0.6 } : null;
    const edges = area ? c.edges.filter((e) => {
      const b = e.box || (e.box = edgeBox(e.path));
      return b.x1 >= area.x0 && b.x0 <= area.x1 && b.y1 >= area.y0 && b.y0 <= area.y1;
    }) : c.edges;

    const px = Phaser.Math.Clamp(1 / z, 1.2, 44);
    this._drawSubtleZoneEdges(edges, px);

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

    // Not: Eskiden çatışma olan bölgelerin (contestedZones) tüm zemini 0xd97726 açık sarı-turuncuya boyanıyordu
    // ve asker/kurt her vurduğunda bölge yanıp sönerek karanın gerçek sahibinin rengini bozuyordu.
    // Artık bölge zemini ASLA turuncu/sarıya boyanmaz; çatışma yalnızca savaşan birlik/ordu kalkanı üzerinde gösterilir!
    if (this.hoverZoneId >= 0 && store.mode === 'landing') {
      const hz = c.zones[this.hoverZoneId];
      if (hz?.isSpawn && store.slots[hz.spawnSlot] === null) {
        highlightZone(ov, this.hoverZoneId, 0xe8c36e, 0.14);
        ov.lineStyle(2.0 * px, 0xf2cf78, 0.64);
        ov.beginPath();
        for (let i = 0; i < hz.poly.length; i++) {
          const x = hz.poly[i][0] * WORLD_SCALE, y = hz.poly[i][1] * WORLD_SCALE;
          if (i === 0) ov.moveTo(x, y); else ov.lineTo(x, y);
        }
        ov.closePath(); ov.strokePath();
      }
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
    const strokeDashedScaled = (gfx, path, dashWorld, gapWorld) => {
      if (!path || path.length < 2) return;
      let carry = 0, drawing = true;
      for (let i = 0; i < path.length - 1; i++) {
        let x0 = path[i][0] * WORLD_SCALE, y0 = path[i][1] * WORLD_SCALE;
        const x1 = path[i + 1][0] * WORLD_SCALE, y1 = path[i + 1][1] * WORLD_SCALE;
        let segLen = Math.hypot(x1 - x0, y1 - y0);
        if (segLen < 1e-2) continue;
        const ux = (x1 - x0) / segLen, uy = (y1 - y0) / segLen;
        while (segLen > 0) {
          const lim = (drawing ? dashWorld : gapWorld) - carry;
          const step = Math.min(segLen, lim);
          const nx = x0 + ux * step, ny = y0 + uy * step;
          if (drawing) {
            gfx.beginPath(); gfx.moveTo(x0, y0); gfx.lineTo(nx, ny); gfx.strokePath();
          }
          x0 = nx; y0 = ny; segLen -= step; carry += step;
          if (carry >= (drawing ? dashWorld : gapWorld) - 1e-2) {
            carry = 0; drawing = !drawing;
          }
        }
      }
    };
    const strokeInsetTowardZone = (gfx, path, zid, insetWorld) => {
      const zn = c.zones[zid];
      if (!zn || !path?.length) return;
      const zcx = zn.cx * WORLD_SCALE, zcy = zn.cy * WORLD_SCALE;
      gfx.beginPath();
      for (let i = 0; i < path.length; i++) {
        const wx = path[i][0] * WORLD_SCALE, wy = path[i][1] * WORLD_SCALE;
        const dx = zcx - wx, dy = zcy - wy;
        const d = Math.hypot(dx, dy);
        const step = d > 1 ? Math.min(insetWorld, d * 0.28) : 0;
        const ix = d > 1 ? wx + (dx / d) * step : wx;
        const iy = d > 1 ? wy + (dy / d) * step : wy;
        if (i === 0) gfx.moveTo(ix, iy); else gfx.lineTo(ix, iy);
      }
      gfx.strokePath();
    };

    // Stratejik harita politik renk geçişi:
    // • Yakın savaşta (z >= 0.22): %0 zemin boyası -> saf 8K çayır/kaya dokusu korunur.
    // • Uzaklaştıkça (z -> 0.04): önce yeşil çim kırılımını sıfırlayan koyu arduvaz nötrleştirici katman,
    //   üstüne krallığın saf canlı rengi uygulanır -> kırmızı/mor/turuncu/pembe asla kahverengiye bulanmaz!
    const stratT = store.mode === 'landing' ? 0.24 : Phaser.Math.Clamp((0.22 - z) / 0.125, 0, 1);
    const baseNeutralA = stratT * 0.60;
    const farWashA = stratT * 0.58;
    const cushionA = 0.08 + stratT * 0.34;
    const sharedSeamSeals = [];

    for (const pid of Object.keys(store.players || {})) {
      const player = store.players[pid];
      if (!player) continue;
      const col = hexToInt(player.color);
      const hasAlliance = !!(player.allianceId && player.allianceColor);
      const pactCol = hasAlliance ? hexToInt(player.allianceColor) : 0;
      const isMe = pid === store.myPlayerId;
      const isMyAlly = this._isAllyOwner(pid);
      const isLeader = pid === store.leaderId;
      const borderEdges = edges.filter((e) => (ownerOf(e.zoneA) === pid) !== (ownerOf(e.zoneB) === pid));
      if (!borderEdges.length) continue;

      const landEdges = [];
      const coastEdges = [];
      for (const e of borderEdges) {
        if (e.zoneB === -1) coastEdges.push(e);
        else landEdges.push(e);
      }

      // 1) UZAK HARİTA 2-KATMANLI POLİTİK TOPRAK BOYAMASI:
      //    Katman A: Yeşil çayır baskınlığını kıran koyu haritacı arduvazı (3B dağ/orman kabartması net kalır).
      //    Katman B: Krallığın saf yüksek kontrastlı rengi (kahverengileşme sıfır, her krallık anında ayırt edilir!).
      if (farWashA > 0.004) {
        const fillA = isMe ? Math.min(0.64, farWashA * 1.07) : farWashA;
        for (let zid = 0; zid < c.zones.length; zid++) {
          if (store.zoneOwners[zid] === pid) {
            highlightZone(g, zid, 0x0d121a, baseNeutralA);
            highlightZone(g, zid, col, fillA);
          }
        }
        // Aynı oyuncunun kendi iç bölge dikişlerine zarif haritacı eyalet çizgisi
        const internalOwnEdges = edges.filter((e) => e.zoneB >= 0 && ownerOf(e.zoneA) === pid && ownerOf(e.zoneB) === pid);
        if (internalOwnEdges.length) {
          g.lineStyle(1.1 * px, 0x050a11, stratT * 0.28);
          for (const ie of internalOwnEdges) strokeScaled(g, ie.path);
          g.lineStyle(0.70 * px, 0xffffff, stratT * 0.20);
          for (const ie of internalOwnEdges) strokeScaled(g, ie.path);
        }
      }

      // İmparatorluğun en dış çevresi boyunca zengin iç kenar renk yastığı
      if (cushionA > 0.02) {
        const cushInset = Math.min(150, 5.2 * px);
        g.lineStyle(10.5 * px, col, cushionA);
        for (const e of borderEdges) {
          const myZ = ownerOf(e.zoneA) === pid ? e.zoneA : e.zoneB;
          strokeInsetTowardZone(g, e.path, myZ, cushInset);
        }
      }

      // 2) Okyanus kıyısı: ittifaktaysa dışta parlak Pakt rengi + içte kendi krallık rengi
      if (coastEdges.length) {
        if (hasAlliance) {
          const insetC = Math.min(145, 5.4 * px);
          g.lineStyle(4.8 * px, 0x04080f, 0.72);
          for (const e of coastEdges) strokeScaled(g, e.path);
          g.lineStyle(2.4 * px, pactCol, 0.96);
          for (const e of coastEdges) strokeScaled(g, e.path);
          g.lineStyle(2.0 * px, col, 0.94);
          for (const e of coastEdges) {
            const myZ = ownerOf(e.zoneA) === pid ? e.zoneA : e.zoneB;
            strokeInsetTowardZone(g, e.path, myZ, insetC);
          }
        } else {
          g.lineStyle(3.8 * px, 0x04080f, 0.65);
          for (const e of coastEdges) strokeScaled(g, e.path);
          g.lineStyle((1.65 + stratT * 0.75) * px, col, 0.96);
          for (const e of coastEdges) strokeScaled(g, e.path);
        }
      }

      // 3) Kara sınırları:
      //    • İttifak Dış Cephesi -> Tüm ittifak bloğunu saran parlak PAKT SÜPER-SINIRI + içeride krallığın KENDİ RENGİ!
      //    • İki Müttefik Arası Ortak Sınır -> Düşman duvarı yerine kesikli şık Pakt Antlaşma Hattı + Mühür!
      if (landEdges.length) {
        if (hasAlliance) {
          const insetL = Math.min(180, 6.4 * px);
          const extAllyEdges = [];
          const sharedAllyEdges = [];
          for (const e of landEdges) {
            const myZ = ownerOf(e.zoneA) === pid ? e.zoneA : e.zoneB;
            const otherZ = myZ === e.zoneA ? e.zoneB : e.zoneA;
            const otherPid = ownerOf(otherZ);
            const otherP = otherPid ? store.players?.[otherPid] : null;
            if (otherP && otherP.id !== pid && otherP.teamId === player.teamId) {
              sharedAllyEdges.push({ e, myZ, otherPid });
            } else {
              extAllyEdges.push({ e, myZ });
            }
          }

          // A) İttifak Dış Bloğu Süper-Sınırı (koyu obsidyen hendek + parlak Pakt hattı)
          if (extAllyEdges.length) {
            g.lineStyle((isMe || isMyAlly ? 9.5 : 8.2) * px, pactCol, 0.24 + stratT * 0.12);
            for (const { e } of extAllyEdges) strokeScaled(g, e.path);
            g.lineStyle((isMe || isMyAlly ? 5.6 : 4.8) * px, 0x04080f, 0.84);
            for (const { e } of extAllyEdges) strokeScaled(g, e.path);
            g.lineStyle((isMe || isMyAlly ? 3.1 : 2.65) * px, pactCol, 1.0);
            for (const { e } of extAllyEdges) strokeScaled(g, e.path);

            // İç paralel şerit: bu bölgenin asıl sahibi olan krallığın kendi rengi!
            for (const { e, myZ } of extAllyEdges) {
              g.lineStyle((isMe ? 4.2 : 3.6) * px, 0x04080f, 0.76);
              strokeInsetTowardZone(g, e.path, myZ, insetL);
              g.lineStyle((isMe ? 2.45 : 2.15) * px, col, 0.98);
              strokeInsetTowardZone(g, e.path, myZ, insetL);
            }
          }

          // B) İki müttefikin birbirine değen iç dostluk sınırı (kesikli pakt dikişi + ortak mühür)
          if (sharedAllyEdges.length) {
            const innerSeamInset = insetL * 0.72;
            for (const { e, myZ, otherPid } of sharedAllyEdges) {
              g.lineStyle(2.0 * px, col, 0.92);
              strokeInsetTowardZone(g, e.path, myZ, innerSeamInset);
              if (pid < otherPid) {
                g.lineStyle(3.8 * px, 0x04080f, 0.70);
                strokeDashedScaled(g, e.path, 11 * px, 7 * px);
                g.lineStyle(2.2 * px, pactCol, 0.98);
                strokeDashedScaled(g, e.path, 11 * px, 7 * px);
                const mid = e.path[Math.floor(e.path.length / 2)];
                if (mid) {
                  sharedSeamSeals.push({
                    wx: mid[0] * WORLD_SCALE,
                    wy: mid[1] * WORLD_SCALE,
                    pactCol,
                    colA: col,
                    colB: hexToInt(store.players?.[otherPid]?.color),
                  });
                }
              }
            }
          }
        } else {
          // Tekil (ittifaksız) krallık sınırı — koyu obsidyen dış çerçeve sayesinde iki komşu renk jilet gibi ayrılır!
          const wMain = (isMe ? 2.55 : 2.15) + stratT * 0.75;
          g.lineStyle((wMain + 2.4) * px, 0x04080f, 0.80);
          for (const e of landEdges) strokeScaled(g, e.path);
          g.lineStyle(wMain * px, col, 1.0);
          for (const e of landEdges) strokeScaled(g, e.path);
        }

        // 4) İzometrik (0.62) Sınır Köşe Mühürleri
        const seenVerts = new Set();
        const rW = (isMe || isMyAlly ? 3.6 : 2.9) * px;
        const rH = rW * ISO_ELLIPSE;
        for (const e of landEdges) {
          if (!e.path?.length) continue;
          for (const pt of [e.path[0], e.path[e.path.length - 1]]) {
            const vk = `${Math.round(pt[0])},${Math.round(pt[1])}`;
            if (seenVerts.has(vk)) continue;
            seenVerts.add(vk);
            const vx = pt[0] * WORLD_SCALE, vy = pt[1] * WORLD_SCALE;
            g.fillStyle(hasAlliance ? col : 0x162330, 0.95);
            g.fillEllipse(vx, vy, rW * 2, rH * 2);
            g.lineStyle(1.25 * px, hasAlliance ? pactCol : (isMe || isLeader ? 0xd8b366 : col), 0.98);
            g.strokeEllipse(vx, vy, rW * 2, rH * 2);
          }
        }
      }
    }

    // 5) STRATEJİK İTTİFAK KATMANI (sg @ depth 9200):
    //    • Komşu müttefik sınırlarının ortasında çift renkli Pakt Mührü
    //    • Uzak haritada (stratT > 0.2) aynı ittifaktaki krallık merkezlerini birbirine bağlayan zarif Pakt Antlaşma Yayları!
    if (sg && stratT > 0.12) {
      for (const seal of sharedSeamSeals) {
        const sr = 5.4 * px;
        sg.fillStyle(0x09131e, 0.92 * stratT).fillCircle(seal.wx, seal.wy, sr + 1.4 * px);
        sg.fillStyle(seal.colA, 0.95 * stratT).slice(seal.wx, seal.wy, sr, Phaser.Math.DegToRad(90), Phaser.Math.DegToRad(270), false).fillPath();
        sg.fillStyle(seal.colB, 0.95 * stratT).slice(seal.wx, seal.wy, sr, Phaser.Math.DegToRad(-90), Phaser.Math.DegToRad(90), false).fillPath();
        sg.lineStyle(1.8 * px, seal.pactCol, 0.98 * stratT).strokeCircle(seal.wx, seal.wy, sr + 0.6 * px);
      }

      const alliances = (store.alliances || []).filter((a) => Array.isArray(a.members) && a.members.length >= 2);
      for (const aly of alliances) {
        const pactInt = hexToInt(aly.color || '#5effd8');
        const centers = aly.members
          .filter((id) => store.players?.[id] && !store.players[id].eliminated)
          .map((id) => this._computeEmpireCenter(id));
        if (centers.length < 2) continue;

        for (let i = 0; i < centers.length; i++) {
          const a = centers[i];
          const b = centers[(i + 1) % centers.length];
          if (centers.length === 2 && i === 1) break;
          const mx = (a.wx + b.wx) * 0.5;
          const my = (a.wy + b.wy) * 0.5 - Math.min(420, Math.hypot(b.wx - a.wx, b.wy - a.wy) * 0.14);
          const steps = 18;
          for (let s = 0; s < steps; s++) {
            if (s % 2 === 1) continue; // Kesikli zarif diplomasi yayı
            const t0 = s / steps, t1 = (s + 1) / steps;
            const qx0 = (1 - t0) ** 2 * a.wx + 2 * (1 - t0) * t0 * mx + t0 ** 2 * b.wx;
            const qy0 = (1 - t0) ** 2 * a.wy + 2 * (1 - t0) * t0 * my + t0 ** 2 * b.wy;
            const qx1 = (1 - t1) ** 2 * a.wx + 2 * (1 - t1) * t1 * mx + t1 ** 2 * b.wx;
            const qy1 = (1 - t1) ** 2 * a.wy + 2 * (1 - t1) * t1 * my + t1 ** 2 * b.wy;
            sg.lineStyle(3.6 * px, 0x050c14, 0.42 * stratT);
            sg.beginPath(); sg.moveTo(qx0, qy0); sg.lineTo(qx1, qy1); sg.strokePath();
            sg.lineStyle(2.1 * px, pactInt, 0.78 * stratT);
            sg.beginPath(); sg.moveTo(qx0, qy0); sg.lineTo(qx1, qy1); sg.strokePath();
          }
        }
      }
    }
  }

  _drawNameplate(slotObj, labelText, shieldColorInt, isLeader, isMe, isOpen, pactColorInt = null, isMyAlly = false) {
    const key = `${labelText}|${shieldColorInt}|${isLeader}|${isMe}|${isOpen}|${pactColorInt || 0}|${isMyAlly}`;
    if (slotObj.lastKey === key) return;
    slotObj.lastKey = key;

    slotObj.txt.setText(labelText);
    slotObj.txt.setStyle({ color: isOpen ? '#8bf2d2' : isMe ? '#fce39c' : isMyAlly ? '#a7f3d0' : '#f4ecd8' });
    const tw = Math.max(66, slotObj.txt.width);
    const padL = pactColorInt ? 44 : 36, padR = 14, h = 36;
    const w = padL + tw + padR;
    const ox = -w * 0.5;
    slotObj.txt.setPosition(ox + padL, 0);

    const g = slotObj.bg;
    g.clear();
    const c = 5;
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
    g.fillStyle(0x050a11, 0.58);
    g.fillPoints(poly(2, 3, 0), true);
    g.fillStyle(isOpen ? 0x162b30 : 0x1b2735, 0.93);
    g.fillPoints(poly(0, 0, 0), true);
    // Dış çerçeve: ittifaktaysa ortak pakt rengi parlar!
    g.lineStyle(2.1, pactColorInt ? pactColorInt : (isOpen ? 0x67b8b0 : isLeader || isMe ? 0xc9a458 : 0x62788d), 0.94);
    g.strokePoints(poly(0, 0, 0), true);
    g.lineStyle(1, shieldColorInt, pactColorInt ? 0.55 : 0.28);
    g.strokePoints(poly(0, 0, 3), true);

    // Sol hanedan kalkan arması (+ ittifaktaysa yanına ikinci pakt kalkan mührü!)
    const sx = ox + 18, sy = 0;
    const shieldPts = [
      { x: sx - 8, y: sy - 9 },
      { x: sx + 8, y: sy - 9 },
      { x: sx + 8, y: sy + 1 },
      { x: sx, y: sy + 10 },
      { x: sx - 8, y: sy + 1 },
    ];
    g.fillStyle(shieldColorInt, 1);
    g.fillPoints(shieldPts, true);
    g.lineStyle(1.6, isLeader ? 0xe8c775 : 0xd6dee6, 0.90);
    g.strokePoints(shieldPts, true);
    g.fillStyle(0xffffff, 0.22);
    g.fillRect(sx - 5, sy - 7, 4, 7);

    if (pactColorInt) {
      const px2 = sx + 13, py2 = 2;
      const pactPts = [
        { x: px2 - 5.5, y: py2 - 6.5 },
        { x: px2 + 5.5, y: py2 - 6.5 },
        { x: px2 + 5.5, y: py2 + 0.5 },
        { x: px2, y: py2 + 7 },
        { x: px2 - 5.5, y: py2 + 0.5 },
      ];
      g.fillStyle(pactColorInt, 1);
      g.fillPoints(pactPts, true);
      g.lineStyle(1.3, 0x09131d, 0.92);
      g.strokePoints(pactPts, true);
    }
  }

  refreshTypography() {
    for (const lbl of this.slotLabels) {
      if (!lbl) continue;
      lbl.lastKey = '';
      lbl.txt?.setFontFamily('Alegreya SC, Alegreya, Georgia, serif');
    }
    for (const al of this.allianceLabels || []) {
      al.lastKey = '';
      al.txt?.setFontFamily('Alegreya SC, Alegreya, Georgia, serif');
    }
    this.ghostCostText?.setFontFamily('Manrope, -apple-system, sans-serif');
    this._syncSlotLabels();
  }

  _isAllyOwner(ownerId) {
    if (!ownerId || ownerId === 'wild' || ownerId === store.myPlayerId) return false;
    const me = store.players?.[store.myPlayerId];
    const other = store.players?.[ownerId];
    return !!(me && other && me.teamId && me.teamId === other.teamId);
  }

  _isHostileOwner(ownerId) {
    if (!ownerId || ownerId === store.myPlayerId) return false;
    if (ownerId === 'wild') return true;
    return !this._isAllyOwner(ownerId);
  }

  _drawAllianceCrestPlate(slotObj, pactName, pactColorInt, memberColorsInt, memberCount) {
    const key = `${pactName}|${pactColorInt}|${memberColorsInt.join(',')}|${memberCount}`;
    if (slotObj.lastKey === key) return;
    slotObj.lastKey = key;

    slotObj.txt.setText(`${pactName} · ${memberCount}/3`);
    slotObj.txt.setStyle({ color: '#fff8dc' });
    const tw = Math.max(78, slotObj.txt.width);
    const dotsW = memberColorsInt.length * 13;
    const padL = 24 + dotsW, padR = 14, h = 34;
    const w = padL + tw + padR;
    const ox = -w * 0.5;
    slotObj.txt.setPosition(ox + padL, 0);

    const g = slotObj.bg;
    g.clear();
    const ch = 6;
    const poly = (dx, dy, inset = 0) => [
      { x: ox + ch + inset + dx, y: -h * 0.5 + inset + dy },
      { x: ox + w - ch - inset + dx, y: -h * 0.5 + inset + dy },
      { x: ox + w - inset + dx, y: -h * 0.5 + ch + inset + dy },
      { x: ox + w - inset + dx, y: h * 0.5 - ch - inset + dy },
      { x: ox + w - ch - inset + dx, y: h * 0.5 - inset + dy },
      { x: ox + ch + inset + dx, y: h * 0.5 - inset + dy },
      { x: ox + inset + dx, y: h * 0.5 - ch - inset + dy },
      { x: ox + inset + dx, y: -h * 0.5 + ch + inset + dy },
    ];
    g.fillStyle(0x040910, 0.72).fillPoints(poly(2, 3, 0), true);
    g.fillStyle(0x101c2a, 0.95).fillPoints(poly(0, 0, 0), true);
    g.lineStyle(2.4, pactColorInt, 0.98).strokePoints(poly(0, 0, 0), true);
    g.lineStyle(1.0, pactColorInt, 0.36).strokePoints(poly(0, 0, 3), true);

    // Sol pakt üye kalkan dizisi
    for (let i = 0; i < memberColorsInt.length; i++) {
      const sx = ox + 15 + i * 13, sy = 0;
      const pts = [
        { x: sx - 5.5, y: sy - 6.8 },
        { x: sx + 5.5, y: sy - 6.8 },
        { x: sx + 5.5, y: sy + 0.8 },
        { x: sx, y: sy + 7.4 },
        { x: sx - 5.5, y: sy + 0.8 },
      ];
      g.fillStyle(memberColorsInt[i], 1).fillPoints(pts, true);
      g.lineStyle(1.3, pactColorInt, 0.95).strokePoints(pts, true);
    }
  }

  _syncAllianceBanners() {
    if (!this.allianceLabels?.length) return;
    const z = this.cameras.main?.zoom || 0.25;
    const show = store.mode === 'playing' && z < 0.175;
    const alliances = show
      ? (store.alliances || []).filter((a) => Array.isArray(a.members) && a.members.length >= 2)
      : [];
    const scale = Phaser.Math.Clamp(0.62 / Math.max(0.020, z), 0.82, 20);
    const alpha = Phaser.Math.Clamp((0.175 - z) / 0.055, 0, 1);

    for (let i = 0; i < this.allianceLabels.length; i++) {
      const slot = this.allianceLabels[i];
      if (!slot?.cont) continue;
      if (i >= alliances.length) {
        slot.cont.setVisible(false);
        continue;
      }
      const aly = alliances[i];
      const activeMembers = aly.members
        .map((id) => store.players?.[id])
        .filter((p) => p && !p.eliminated);
      if (activeMembers.length < 2) {
        slot.cont.setVisible(false);
        continue;
      }
      let cx = 0, cy = 0;
      for (const m of activeMembers) {
        const ec = this._computeEmpireCenter(m.id);
        cx += ec.wx; cy += ec.wy;
      }
      cx /= activeMembers.length;
      cy = cy / activeMembers.length - 185;

      // Krallık etiketleri, ordu kalkanları ve diğer pakt sancaklarıyla çakışmayı önle
      const sepX = 168 * scale, sepY = 35 * scale;
      for (let pass = 0; pass < 3; pass++) {
        for (let s = 0; s < 8; s++) {
          const sl = this.slotLabels?.[s]?.cont;
          if (!sl || !sl.visible) continue;
          if (Math.abs(cx - sl.x) < sepX && Math.abs(cy - sl.y) < sepY) {
            cy = sl.y + (cy <= sl.y ? -sepY : sepY);
          }
        }
        for (let j = 0; j < i; j++) {
          const prev = this.allianceLabels[j]?.cont;
          if (!prev || !prev.visible) continue;
          if (Math.abs(cx - prev.x) < sepX && Math.abs(cy - prev.y) < sepY) {
            cy = prev.y + (cy <= prev.y ? -sepY : sepY);
          }
        }
        if (this._armyMarkerHits?.length) {
          for (const hm of this._armyMarkerHits) {
            if (Math.abs(cx - hm.cx) < 105 * scale && Math.abs(cy - hm.cy) < 32 * scale) {
              cy = hm.cy + (cy < hm.cy ? -33 * scale : 33 * scale);
            }
          }
        }
      }

      const pactInt = hexToInt(aly.color || '#38f9d7');
      const mCols = activeMembers.map((m) => hexToInt(m.color));
      this._drawAllianceCrestPlate(slot, aly.name || 'İttifak', pactInt, mCols, activeMembers.length);
      slot.cont.setPosition(cx, cy).setScale(scale).setAlpha(alpha).setVisible(alpha > 0.02);
    }
  }

  _syncSlotLabels() {
    const c = store.continent;
    if (!c) return;
    const z = this.cameras.main?.zoom || 0.25;
    const isStrategic = store.mode === 'playing' && z < 0.175;
    const lblScale = Phaser.Math.Clamp((store.mode === 'playing' ? 0.66 : 0.72) / Math.max(0.020, z), 0.78, 22);

    for (let s = 0; s < this.slotLabels.length; s++) {
      const zid = c.spawnZoneIds[s];
      const homeZ = c.zones[zid];
      const pid = store.slots[s];
      const lbl = this.slotLabels[s];
      if (!lbl) continue;
      if (!homeZ) { lbl.cont.setVisible(false); continue; }   // bu haritada olmayan yuva (2/3/6 kişilik)

      if (pid && store.players[pid] && !store.players[pid].eliminated) {
        const p = store.players[pid];
        const emp = this._computeEmpireCenter(pid);
        let posX = isStrategic ? emp.wx : homeZ.cx * WORLD_SCALE;
        let posY = isStrategic ? (emp.wy + 260) : (homeZ.cy * WORLD_SCALE + 260);
        if (isStrategic && this._armyMarkerHits?.length) {
          for (let pass = 0; pass < 2; pass++) {
            for (const hm of this._armyMarkerHits) {
              if (Math.abs(posX - hm.cx) < 105 * lblScale && Math.abs(posY - hm.cy) < 31 * lblScale) {
                posY = hm.cy + 33 * lblScale;
              }
            }
          }
        }
        lbl.cont.setPosition(posX, posY);

        const isMe = pid === store.myPlayerId;
        const isMyAlly = this._isAllyOwner(pid);
        const isLeader = pid === store.leaderId;
        const pactInt = (p.allianceId && p.allianceColor) ? hexToInt(p.allianceColor) : null;
        let plateTitle = p.nickname;
        if (store.mode === 'playing') {
          if (isMyAlly) plateTitle = `${p.nickname} · ${emp.count}B · ${p.army ?? 0}`;
          else if (emp.count >= 2) plateTitle = `${p.nickname} · ${emp.count} Bölge`;
        }
        lbl.cont.setVisible(true);
        this._drawNameplate(lbl, plateTitle, hexToInt(p.color), isLeader, isMe, false, pactInt, isMyAlly);
      } else {
        // BOŞ KIYI yazı plakası kaldırıldı — boş kıyılarda yalnızca metinsiz Bronz/Altın Liman-Kalkan Madalyonu çizilir!
        lbl.lastKey = '';
        lbl.cont.setVisible(false);
      }
    }
    this._syncAllianceBanners();
  }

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
  }

  /** Dinamik 3B Boolean-oyma Kurt İni (wolf_den / wolf_den_ruined) sprite katmanını senkronize eder */
  _syncWolfDens() {
    const dens = store.wolfDens || [];
    const BS = store.manifest?.blitz_structures || {};
    const seen = new Set();

    for (const den of dens) {
      seen.add(den.z);
      const wx = den.wx * WORLD_SCALE;
      const wy = den.wy * WORLD_SCALE;
      const wantKey = den.dead ? 'wolf_den_ruined' : 'wolf_den';
      const texKey = `bs_${wantKey}`;
      if (!this.textures.exists(texKey)) continue;
      const meta = BS[wantKey];
      const ox = meta && meta.w ? meta.ax / meta.w : 0.5;
      const oy = meta && meta.h ? meta.ay / meta.h : 0.62;
      const sc = den.dead ? DEN_SCALE * 0.96 : DEN_SCALE;
      const denTint = store.season === 'winter' ? 0xdbeafe : 0xffffff;

      let rec = this.wolfDenSprites.get(den.z);
      if (!rec) {
        const img = this.add.image(wx, wy, texKey)
          .setOrigin(ox, oy)
          .setScale(sc)
          .setTint(denTint)
          .setDepth(1000 + (wy / TH2) * 10 + 1);
        rec = { zoneId: den.z, wx, wy, key: texKey, img, dead: !!den.dead, totems: this._makeDenTotems(den.z, wx, wy) };
        this.wolfDenSprites.set(den.z, rec);
      } else {
        rec.wx = wx; rec.wy = wy;
        rec.img.setPosition(wx, wy).setTint(denTint).setDepth(1000 + (wy / TH2) * 10 + 1);
        if (rec.key !== texKey) {
          rec.key = texKey;
          rec.dead = !!den.dead;
          rec.img.setTexture(texKey).setOrigin(ox, oy).setScale(sc);
          // Yıkılan inin sınır totemleri devrilir (gizlenir)
          for (const t of rec.totems || []) t.setVisible(!rec.dead);
        }
      }
    }

    for (const [zid, rec] of this.wolfDenSprites.entries()) {
      if (!seen.has(zid)) {
        rec.img.destroy();
        for (const t of rec.totems || []) t.destroy();
        this.wolfDenSprites.delete(zid);
      }
    }
  }

  /** Küçük kurt bölgesi sprite'ları için manifest çapası + inle aynı metre/piksel ölçeği (k tabanlı) */
  _bsMeta(name, fallbackScale) {
    const m = store.manifest?.blitz_structures?.[name];
    const ox = m && m.w ? m.ax / m.w : 0.5;
    const oy = m && m.h ? m.ay / m.h : 0.55;
    const den = store.manifest?.blitz_structures?.wolf_den;
    const sc = m?.k && den?.k ? (0.46 * den.k) / m.k : fallbackScale;  // birim ölçeği eski in ölçeğiyle (0.46) aynı kalır
    return { ox, oy, sc };
  }

  /** Kurt bölgesi sınır totemleri: inin çevresinde, aynı bölgede kalan 3 sabit noktaya kafatası totemi diker */
  _makeDenTotems(zoneId, wx, wy) {
    if (!this.textures.exists('bs_wolf_totem')) return [];
    const out = [];
    const seedA = (zoneId * 2.399) % (Math.PI * 2);
    for (let i = 0; i < 3; i++) {
      const a = seedA + i * (Math.PI * 2 / 3);
      for (const rr of [240, 190, 150]) {
        const tx = wx + Math.cos(a) * rr;
        const ty = wy + Math.sin(a) * rr * ISO_ELLIPSE;
        if (this.hitTestZone(tx, ty) !== zoneId || this._isTerrainBlocked(tx, ty)) continue;
        const tm = this._bsMeta('wolf_totem', 0.34);
        const img = this.add.image(tx, ty, 'bs_wolf_totem')
          .setOrigin(i % 2 === 1 ? 1 - tm.ox : tm.ox, tm.oy)
          .setScale(tm.sc)
          .setFlipX(i % 2 === 1)
          .setDepth(1000 + (ty / TH2) * 10 + 1);
        out.push(img);
        break;
      }
    }
    return out;
  }

  /** Oyuncunun kendi Kurt Kapanları (yalnız sahibi görür): kurulu / kapanmış sprite */
  _syncTraps() {
    const me = store.players?.[store.myPlayerId];
    const traps = (store.mode === 'playing' && Array.isArray(me?.traps)) ? me.traps : [];
    if (!this.textures.exists('bs_wolf_trap')) return;
    const seen = new Set();
    for (const t of traps) {
      seen.add(t.id);
      const wx = t.wx * WORLD_SCALE, wy = t.wy * WORLD_SCALE;
      const key = t.armed || !this.textures.exists('bs_wolf_trap_sprung') ? 'bs_wolf_trap' : 'bs_wolf_trap_sprung';
      let rec = this.trapSprites.get(t.id);
      if (!rec) {
        const tm = this._bsMeta('wolf_trap', 0.26);
        const img = this.add.image(wx, wy, key).setOrigin(tm.ox, tm.oy).setScale(tm.sc).setDepth(1000 + (wy / TH2) * 10);
        rec = { img, key, wx, wy };
        this.trapSprites.set(t.id, rec);
      } else if (rec.key !== key) {
        rec.key = key;
        rec.img.setTexture(key);
      }
      // Kurulu kapan yaprak altında yarı gizli; kapanmış kapan tam görünür
      rec.img.setAlpha(t.armed ? 0.82 : 1.0);
    }
    for (const [id, rec] of this.trapSprites.entries()) {
      if (!seen.has(id)) { rec.img.destroy(); this.trapSprites.delete(id); }
    }
  }

  _drawTrapGhost(wx, wy) {
    this._clearGhost();
    const me = store.players?.[store.myPlayerId];
    if (!me) return false;
    const c = cellCost(19);
    const zid = this.hitTestZone(wx, wy);
    const inMine = zid >= 0 && store.zoneOwners[zid] === me.id;
    const blocked = this._isTerrainBlocked(wx, wy);
    const afford = me.gold >= (c.gold || 0) && me.wood >= (c.wood || 0);
    const lx = wx / WORLD_SCALE, ly = wy / WORLD_SCALE;
    const traps = Array.isArray(me.traps) ? me.traps : [];
    const maxZ = store.config?.trapMaxPerZone || 4;
    const full = inMine && traps.filter((t) => t.zoneId === zid).length >= maxZ;
    const tooClose = traps.some((t) => Math.hypot(lx - t.wx, ly - t.wy) < 14);
    const good = inMine && !blocked && afford && !full && !tooClose;
    const reason = !inMine ? 'Kendi toprağına kur'
      : blocked ? 'Kara üstüne kur'
      : full ? `Bölgede en fazla ${maxZ} kapan`
      : tooClose ? 'Burada zaten kapan var'
      : !afford ? 'Kaynak yetersiz' : '';
    const g = this.add.graphics().setDepth(4990);
    const col = good ? 0xd8b47c : 0xef4444;
    const rr = 9 * WORLD_SCALE;
    g.fillStyle(col, 0.12).fillEllipse(wx, wy, rr * 2, rr * 2 * ISO_ELLIPSE);
    g.lineStyle(2, col, 0.85).strokeEllipse(wx, wy, rr * 2, rr * 2 * ISO_ELLIPSE);
    this.ghostObjs.push(g);
    if (this.textures.exists('bs_wolf_trap')) {
      const tm = this._bsMeta('wolf_trap', 0.26);
      const img = this.add.image(wx, wy, 'bs_wolf_trap').setOrigin(tm.ox, tm.oy).setScale(tm.sc).setAlpha(0.75).setDepth(4991);
      if (!good) img.setTint(0xff8080);
      this.ghostObjs.push(img);
    }
    if (this.ghostCostText) {
      const camZoom = Math.max(0.10, this.cameras.main?.zoom || 0.5);
      const lblSc = Phaser.Math.Clamp(0.55 / camZoom, 0.9, 3.0);
      this.ghostCostText.setScale(lblSc)
        .setText(good ? `${c.gold}A · ${c.wood}O` : reason)
        .setColor(good ? '#a7f3d0' : '#fca5a5')
        .setPosition(wx, wy - 50 * Math.min(1.9, lblSc))
        .setVisible(true);
    }
    this._lastCampReason = reason;
    return good;
  }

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
  }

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
  }

  /** Deniz sesi için: kamera kıyıya ne kadar yakın (0 = iç kara, 1 = kıyı ekranın ortasında). ~2 Hz'de hesaplanır. */
  _coastNearness(time) {
    if (this._coastNearT && time - this._coastNearT < 500) return this._coastNearV || 0;
    this._coastNearT = time;
    const v = this.cameras.main.worldView;
    const cx = v.centerX, cy = v.centerY;
    let best = Infinity;
    for (const path of this._coastEdgePaths || []) {
      for (let i = 0; i < path.length; i += 3) {
        const d = (path[i][0] - cx) ** 2 + (path[i][1] - cy) ** 2;
        if (d < best) best = d;
      }
    }
    if (!Number.isFinite(best)) return (this._coastNearV = 0);
    const r = Math.max(v.width, v.height) * 0.5;
    // kıyı görüş alanındaysa güçlü, bir ekran ötesine kadar yumuşakça azalır
    const near = Math.max(0, Math.min(1, 1.25 - Math.sqrt(best) / (r * 1.6)));
    this._coastNearV = near * near * (3 - 2 * near);
    return this._coastNearV;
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
        const isHero = HERO_KINDS.has(u.t);
        const isBig = isHero || u.t === 'knight' || u.t === 'wolf' || u.t === 'wolf_alpha';
        const shadowW = isHero ? 66 : u.t === 'wolf_alpha' ? 54 : isBig ? 44 : 34;
        const shadow = this.add.ellipse(tx, ty + 4, shadowW, shadowW * 0.54, 0x06100a, 0.34).setDepth(82);
        // Hazineden takılan komutan halkası (yalnız görünüm)
        const cosRing = isHero && store.players?.[u.o]?.ring;
        if (cosRing) shadow.setStrokeStyle(5, hexToInt(cosRing), 0.95);
        const selRing = this.add.graphics().setPosition(tx, ty + 2).setDepth(84).setVisible(false);
        const rw = isHero ? 72 : isBig ? 52 : 38, rh = rw * ISO_ELLIPSE;
        selRing.fillStyle(0xe5c168, 0.14).fillEllipse(0, 0, rw, rh);
        selRing.lineStyle(3.2, 0x070d14, 0.56).strokeEllipse(0, 1.2, rw + 1.5, rh + 1);
        selRing.lineStyle(2.0, 0xe5c168, 0.96).strokeEllipse(0, 0, rw, rh);
        selRing.lineStyle(1.0, 0xfff3cf, 0.58).strokeEllipse(0, 0, rw - 7, (rw - 7) * ISO_ELLIPSE);

        const prevRing = this.add.graphics().setPosition(tx, ty + 2).setDepth(85).setVisible(false);
        prevRing.fillStyle(0xe5c168, 0.10).fillEllipse(0, 0, rw + 3, (rw + 3) * ISO_ELLIPSE);
        prevRing.lineStyle(2.2, 0xf2d68a, 0.94).strokeEllipse(0, 0, rw + 3, (rw + 3) * ISO_ELLIPSE);

        const spr = this.add.sprite(tx, ty, 'u_' + uKey, UnitArt.firstFrame(uKey))
          .setOrigin(um.ax / um.fw, um.ay / um.fh)
          .setScale(1 / (um.k || 1.8))
          .setDepth(1000 + (ty / TH2) * 10 + 3);
        const ownerCol = this._ownerColorInt(u.o);
        if (u.o !== 'wild') this._applyTeamShader(spr, u.o);
        const idleKey = UnitArt.key(uKey, 'idle', 'front');
        if (idleKey) spr.play({ key: idleKey, startFrame: Math.floor(Math.random() * 6) });

        rec = {
          id: u.id, ownerId: u.o, ownerColor: ownerCol, kind: u.t, uKey,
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
          h: Math.round((um.fh / (um.k || 1.8)) * 0.56),
        };
        this.unitSprites.set(u.id, rec);
      } else {
        const now = this.time.now;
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
          this._applyTeamShader(rec.spr, u.o);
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
  }

  _spawnFloatText(wx, wy, text, color = '#ffefc2') {
    const tx = this.add.text(wx, wy, text, {
      fontFamily: 'Manrope, -apple-system, sans-serif', fontSize: '20px', fontStyle: '800',
      color, stroke: '#09121d', strokeThickness: 4, padding: { x: 2, y: 3 },
    }).setOrigin(0.5).setDepth(8950);
    this.floatTexts.push({ tx, t: 0, dur: 1.35 });
  }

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
  }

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
  }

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
  }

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
  }

  /** Dönüşten sonra komutanı bırakıldığı yerde tut; sunucu oraya varınca, uzaklaşınca (yeni emir) ya da süre dolunca bırak */
  _fpKeepHold(rec) {
    const h = rec.fpHold, d = Math.hypot(rec.targetX - h.x, rec.targetY - h.y);
    if (d < 12 || d > h.d + 20 || performance.now() > h.until) { rec.fpHold = null; return; }
    h.d = Math.min(h.d, d);
    rec.targetX = h.x; rec.targetY = h.y;
  }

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
  }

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
  }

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
  }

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
  }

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
  }

  /** Uçuşan geçici efektleri at: dönüşte eski savaşın kalıntısı oynamasın */
  _clearTransientFx() {
    for (const c of this.corpses) c.spr.destroy();
    for (const f of this.floatTexts) f.tx.destroy();
    this.corpses.length = this.floatTexts.length = 0;
    this.projectiles.length = this.slashes.length = this.bursts.length = this.ripples.length = 0;
    this.shockwaves.length = this.raidAlerts.length = this.ghostSlots.length = this.ghostArcs.length = 0;
    this.focusTargetFx = null;
  }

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
  }

  /** Kameranın şu an ortaladığı bölge kendi toprağımızsa onu, değilse seçili/ana bölgeyi döndürür */
  getFocusedZoneId() {
    const me = store.players?.[store.myPlayerId];
    const zid = this.hitTestZone(this.focusWx, this.focusWy);
    if (zid >= 0 && store.zoneOwners?.[zid] === store.myPlayerId) return zid;
    if (store.selectedZoneId !== null && store.selectedZoneId !== undefined && store.zoneOwners?.[store.selectedZoneId] === store.myPlayerId) {
      return store.selectedZoneId;
    }
    return me?.homeZoneId ?? null;
  }

  /** Ana Kaleye geri dönmeden, kameranın olduğu yerde yumuşak yakınlaşır */
  zoomAtFocus(targetZoom = 0.24, duration = 320) {
    return this.zoomToPoint(this.focusWx, this.focusWy, targetZoom, duration);
  }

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
    this._camTween = this.tweens.add({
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
      this._camTween = this.tweens.add({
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
    this.fitZoom = Math.min(vw / (this.tacticalW * 0.88), vh / (this.tacticalH * 0.96));
    this.minZoom = this.fitZoom * 0.86;
    this.tacticalZoom = Phaser.Math.Clamp(Math.min(vw, vh) / 760, 0.48, 0.82);
    this.maxZoom = Math.max(1.22, this.tacticalZoom * 1.9);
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
  }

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
  }

  _scoreHostileStructAt(wx, wy) {
    let best = null, bestScore = 1.0;
    for (const st of store.structures || []) {
      if (!st || st.hp <= 0 || !this._isHostileOwner(st.ownerId)) continue;
      const sp = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const baseR = st.code === 99 ? 116 : isCamp(st.code) ? 74 : 46;
      const visualH = st.code === 99 ? 185 : isCamp(st.code) ? 114 : st.code >= 3 ? 132 : 74;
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
  }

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
  }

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
      this._spawnFloatText(sumX / items.length, sumY / items.length - 54, `İade +${refundG}A · +${refundW}O`, '#fde68a');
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
      ? `${BOX_SVG.recycle} ${count} Yapı <span class="sb-sep">·</span> <span class="sb-refund">+${rfG}A +${rfW}O</span>`
      : `${BOX_SVG.recycle} Yapıları kutu içine al`;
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

  _getSelectedUnitSprites() {
    const selList = [];
    for (const id of store.selectedUnitIds) {
      const u = this.unitSprites.get(id);
      if (u && u.ownerId === store.myPlayerId) selList.push(u);
    }
    return selList;
  }

  _defaultFormationFacing(wx, wy, selList) {
    if (!selList.length) return { fx: 0, fy: 1 };
    let mx = 0, my = 0;
    for (const u of selList) { mx += u.curX; my += u.curY; }
    mx /= selList.length; my /= selList.length;
    const d = Math.hypot(wx - mx, wy - my);
    const ang = d > 10 ? Math.atan2(wy - my, wx - mx) : Math.PI * 0.5;
    return { fx: Math.cos(ang), fy: Math.sin(ang) };
  }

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
  }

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
  }

  _bindInputs() {
    this.input.addPointer(1);
    this.input.mouse?.disableContextMenu();

    // Masaüstü WASD / Ok tuşlarıyla akıcı kamera kaydırma
    const setKey = (ev, down) => {
      // Komutan gözünden W basılıyken dönülürse tuş tekrarı kuşbakışı kamerayı kaydırmasın
      if (down && (this._fpAsleep || ev.repeat)) return;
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

      const wasClick = this.dragging && !this.dragMoved;
      const btn = this.panBtn;
      this.dragging = false; this.panBtn = 0;
      if (!wasClick || this.zoomingTween || this.time.now < this.pinchLockUntil) return;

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
      if (this.cameras.main.zoom < 0.175) {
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

    this.input.on('wheel', (_p, _objs, _dx, dy) => {
      if (this.zoomingTween) return;
      this.power?.markActive(1500);
      this._applyCamera(this.focusWx, this.focusWy, this.cameras.main.zoom * (dy > 0 ? 0.87 : 1.15));
      this._updateLodVisibility();
      if (this.gridVisible) this._redrawGrid();
      if (!IS_MOBILE && store.tool > 0 && this.hoverCell && !this.edit) {
        if (this.cameras.main.zoom >= MIN_BUILD_ZOOM) {
          if (store.tool === 18) this._drawBannerGhost(this.hoverCell.x, this.hoverCell.y);
          else if (store.tool === 19) this._drawTrapGhost(this.hoverCell.x, this.hoverCell.y);
          else if (isCamp(store.tool)) this._drawCampGhost(this.hoverCell.x, this.hoverCell.y, store.tool);
          else this._drawWallGhost([[this.hoverCell.x, this.hoverCell.y]], store.tool);
        } else {
          this._clearGhost();
        }
      }
    });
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
  }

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
  }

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
  }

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
  }

  /** Yükseltilmekte olan dost yapıların üzerinde kalan süre (N sn) ve ilerleme çubuğu rozeti */
  _updateUpgradeBadges(camZoom, time) {
    if (!this.upgradeBadges) this.upgradeBadges = [];
    if (store.mode !== 'playing' || camZoom < 0.16) {
      for (const ub of this.upgradeBadges) ub.cont.setVisible(false);
      return;
    }
    const list = [];
    for (const st of store.structures || []) {
      if (st.ownerId === store.myPlayerId && st.ug && st.hp > 0) list.push(st);
    }
    if (!list.length) {
      for (const ub of this.upgradeBadges) ub.cont.setVisible(false);
      return;
    }

    const nowPerf = performance.now();
    const ts = Math.max(0.1, store.timeScale || 1);
    const badgeScale = Phaser.Math.Clamp(0.92 / Math.max(0.24, camZoom), 0.95, 2.2);
    const maxSlots = Math.min(12, list.length);

    while (this.upgradeBadges.length < maxSlots) {
      const bg = this.add.graphics();
      const txt = this.add.text(0, -3.5, '', {
        fontFamily: 'Manrope, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: '800',
        color: '#fde68a',
      }).setOrigin(0.5);
      const cont = this.add.container(0, 0, [bg, txt]).setDepth(8895).setVisible(false);
      this.upgradeBadges.push({ cont, bg, txt });
    }

    for (let i = 0; i < this.upgradeBadges.length; i++) {
      const ub = this.upgradeBadges[i];
      if (i >= maxSlots) {
        ub.cont.setVisible(false);
        continue;
      }
      const st = list[i];
      const left = typeof st.ugEnd === 'number'
        ? Math.max(0, (st.ugEnd - nowPerf) / 1000)
        : Math.max(0, Number(st.ug[1]) || 0);
      const total = Math.max(1, Number(st.ug[2]) || 1) / ts;
      const frac = Phaser.Math.Clamp(1 - left / total, 0, 1);
      const secText = `${Math.ceil(left)} sn`;
      if (ub.txt.text !== secText) ub.txt.setText(secText);

      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const yOff = st.code === 99 ? 164 : st.code === 17 ? this._outpostTopY(st.level) + 40 : isCamp(st.code) ? 114 : 98;
      const w = 56, h = 22;

      ub.bg.clear();
      ub.bg.fillStyle(0x050a10, 0.58).fillRoundedRect(-w / 2 + 1, -h / 2 + 1.8, w, h, 5);
      ub.bg.fillStyle(0x0c1622, 0.94).fillRoundedRect(-w / 2, -h / 2, w, h, 5);
      ub.bg.lineStyle(1.3, 0xe5c168, 0.90).strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
      // Alt ilerleme çubuğu
      const barW = w - 10, barH = 3.5;
      const bx = -barW / 2, by = h / 2 - 5.5;
      ub.bg.fillStyle(0x1e293b, 0.95).fillRoundedRect(bx, by, barW, barH, 1.5);
      ub.bg.fillStyle(0xf5c85c, 0.98).fillRoundedRect(bx, by, Math.max(2, barW * frac), barH, 1.5);

      ub.cont.setPosition(p.x, p.y - yOff).setScale(badgeScale).setVisible(true);
    }
  }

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
  }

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
  }

  /** Harita uzaklaştırıldığında (kıta görünümü) askerlerin kaybolmasını önleyen Stratejik Ordu Önizleme Sancakları */
  _updateStrategicArmyMarkers(camZoom, time) {
    this._armyMarkerHits.length = 0;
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
  }
}
