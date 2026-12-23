// Kuşbakışı sahnesinin ortak sabitleri ve küçük yardımcıları (scene.js ve scene/*.js kullanır)
import { store } from '../store.js';


export const WORLD_SCALE = 5;
export const ISO_ELLIPSE = 0.62;
// Birlik sprite'ları 1/k ölçekte: dünya pikselinde metre başına PPU1 = 48·√2 (art/build_assets.py)
export const UNIT_PPU = 48 * Math.SQRT2;
// Kurt İni sprite ölçeği (v2 modeli ağaç ve kalelerin yanında okunsun diye eski 0.46'dan büyük)
export const DEN_SCALE = 0.56;
export const FORM_ISO_Y = 0.82;
export const MIN_BUILD_ZOOM = 0.10;

// GPU Seçici Hanedan Renk Gölgelendiricisi (Phaser 3.90 WebGL MultiPipeline):
// Blender `_blue` takım kumaşını, kalkanını, kale çatısını ve sancağını sıfır ek VRAM ile
// her oyuncunun sunucu-otoriteli kanonik `p.color` rengine çevirir (çelik zırh, deri, ahşap ve ten %100 korunur!).
export const TEAM_COLOR_FS = [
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

export function createTeamColorPipeline(game) {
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

export const UNIT_LABELS = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı', paladin: 'Şövalye', wolf: 'Kurt', wolf_alpha: 'Alfa Kurt', commander: 'Baş Komutan' };
// Kahraman birlikleri (server/heroes/): haritada daha iri gölge/halka ve altın taç nişanı
export const HERO_KINDS = new Set(['commander']);
export const isHeroKind = (k) => HERO_KINDS.has(k);
export const ROMAN_SQUAD = ['', 'I', 'II', 'III'];

// Seçim kutusu HUD için fırçalanmış altın/fildişi (#ebd5a7) 1.75px inline SVG mikro ikonlar (sıfır sistem emojisi!)
export const BOX_SVG = {
  box: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 6.5V3h3.5M11.5 3H15v3.5M15 11.5V15h-3.5M6.5 15H3v-3.5"/></svg>',
  sword: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 3.5L7 11M11.8 3.5h2.7v2.7M5.2 9.2l3.6 3.6M3.5 14.5l3-3"/></svg>',
  shield: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M9 2.5l5.2 2v4.3c0 3.4-2.2 5.7-5.2 6.9-3-1.2-5.2-3.5-5.2-6.9V4.5L9 2.5z"/></svg>',
  crown: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M3 13.5h12L16 6l-3.6 2.8L9 4.2 5.6 8.8 2 6l1 7.5z"/></svg>',
  bow: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M5.5 3.2c4.8 1.6 6.7 5.2 5.2 11.6M5.5 3.2L11 14.8M3.2 9h11.3M12.2 6.8L14.6 9l-2.4 2.2"/></svg>',
  horse: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 14.5v-4.2l3.2-4.8 3.3-2 3 2.5-1.8 2.6-2.7-.4-1.5 2.4h4.5v3.9"/></svg>',
  recycle: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 4.2L9 2.5l2.8 1.7M14.2 8.2l1.3 3-2.3 2.3M3.8 8.2l-1.3 3 2.3 2.3M5.8 14.2h6.4"/></svg>',
};

export function dirToFace(dx, dy) {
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

export const ARMS = { px: [1, 0, 0.3], nx: [-1, 0, -0.3], py: [0, 1, 0.3], ny: [0, -1, -0.3] };
export const TIER_KIND = [null, 'wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
// Savunma kulesi meşale yuvaları (yapı hücresi noktasına göre dünya px): korkuluk / mazgal köşeleri.
// b_<kule>_* sprite'ları üzerinde ölçüldü (kaynak px / k=2).
export const TOWER_TORCH_MOUNTS = {
  archer: [[-40, -92], [41, -92]],
  fire: [[-40, -67], [40, -70]],
  double: [[-44, -114], [41, -114]],
  catapult: [[-46, -91], [44, -88]],
};
export const CAMP_KIND = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
export const isCamp = (c) => c >= 11 && c <= 17;
export const campCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
export const ckey = (x, y) => `${x},${y}`;
// Karakolu yıkılmış (tarafsız) bölgede kalan yapıları boyamak için sahte sahip kimliği
export const NEUTRAL_OWNER = '__neutral__';

/** 4-bağlantılı Bresenham ızgara çizgisi (çapraz boşluk bırakmaz) */
export function gridLine4(a, b) {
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
export function pruneWallLumps(cells) {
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
export function selectTowerBastions(cells, cornerKeys = null, spacing = 3) {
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

export function lineOrRect(a, b) {
  return pruneWallLumps(gridLine4(a, b));
}

/** Bölge kenarının dünya pikseli cinsinden kutusu */
export function edgeBox(path) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of path || []) {
    b.x0 = Math.min(b.x0, x * WORLD_SCALE); b.x1 = Math.max(b.x1, x * WORLD_SCALE);
    b.y0 = Math.min(b.y0, y * WORLD_SCALE); b.y1 = Math.max(b.y1, y * WORLD_SCALE);
  }
  return b;
}

export function hexToInt(hex) {
  return parseInt(String(hex || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function cellCost(code) {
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
