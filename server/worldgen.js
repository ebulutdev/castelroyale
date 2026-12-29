// Kule İttifakı — Organik Voronoi Kıta Üretici (Sıfır Dış Geometri Paketi)
//
// 3 eşmerkezli eliptik kara halkası (16 kıyı + 18 orta + 10 merkez = 44 bölge)
// + 24 Okyanus Hayalet Noktası + Bowyer-Watson Delaunay üçgenlemesi -> kapalı, çatlakız
// Voronoi poligonları ve paylaşımlı half-edge (edges[]) tablosu.
//
// Garantiler:
//   1. Her zaman tam 44 kapalı kara bölgesi üretilir (worldW = 3100, worldH = 2000, 1.55:1).
//   2. Dış halkanın çift indeksleri (0,2,4,6,8,10,12,14) 8 başlangıç kıyısıdır;
//      tek indeksler kıyı tamponudur — hiçbir iki başlangıç kalesi doğrudan komşu kenar paylaşmaz.
//   3. Her başlangıç kıyısının doğrudan komşuları arasında en az 1 forest, 1 fertile/lake_fish ve 1 mine bulunur.

const WORLD_W = 3100;
const WORLD_H = 2000;
const PX_PER_KM = 200;

/**
 * rx/ry/ghost küçük haritalar için ayarlıdır: daha az kıyı noktasıyla Voronoi hücreleri farklı şekillendiği için
 * düz √(n/8) küçültme kıyı bölgelerini yarıya indiriyordu; bu değerler bölge alanlarını 8 kişiliğe yaklaştırır
 * (scripts/pick_map_seed.js raporlar).
 * Oyuncu sayısına göre harita yerleşimleri. 8 = mevcut (dokunulmaz) harita; diğerleri aynı halka mantığının
 * alan-orantılı (alan ∝ oyuncu) küçültülmüş hâlleri. Dünya boyutları 10'un katı (navgrid CELL=10) ve Blender
 * karo ızgarasına (hi 1920×1652 karo, ≈4.955 px/birim) oturur; mid ızgara yarı çözünürlükte tam bölünür.
 */
const MAP_LAYOUTS = {
  8: {
    players: 8, mapId: 'm8', seed: 254052, worldW: 3100, worldH: 2000, rx: 1130, ry: 720,
    coast: 16, mid: 18, coreInner: 8, coreCenter: 2, ocean: 24, wolfDenCap: 11,
    tiles: { cols: 8, rows: 6 }, midTiles: { cols: 4, rows: 3 },
  },
  6: {
    players: 6, mapId: 'm6', seed: 2666, worldW: 2710, worldH: 1670, rx: 914, ry: 526, radials: { ghost: 1.42 },
    coast: 12, mid: 14, coreInner: 6, coreCenter: 2, ocean: 24, wolfDenCap: 8,
    tiles: { cols: 7, rows: 5 }, midTiles: { cols: 5, rows: 5 },
  },
  3: {
    players: 3, mapId: 'm3', seed: 961, worldW: 1940, worldH: 1330, rx: 654, ry: 419, radials: { ghost: 1.48 },
    coast: 6, mid: 7, coreInner: 3, coreCenter: 1, ocean: 24, wolfDenCap: 4,
    tiles: { cols: 5, rows: 4 }, midTiles: { cols: 3, rows: 2 },
  },
  2: {
    players: 2, mapId: 'm2', seed: 3053, worldW: 1550, worldH: 1000, rx: 523, ry: 315, radials: { ghost: 1.48 },
    coast: 4, mid: 5, coreInner: 2, coreCenter: 1, ocean: 24, wolfDenCap: 3,
    tiles: { cols: 4, rows: 3 }, midTiles: { cols: 2, rows: 3 },
  },
};
const MAP_SIZES = [2, 3, 6, 8];

/**
 * Harita stilleri: aynı üretici, farklı karakter. Boş alan = bugünkü değer; 'klasik' eski haritaları bayt bayt korur.
 *   kiyi  : kıyı girinti genlikleri (3, 5 ve 7 dalga)   dag  : Blender'daki dağ olasılığı çarpanı (continent.py okur)
 *   orta / cekirdek : bölge desteleri                    nehir: nehir ve köprü kotası çarpanı
 */
const MAP_STYLES = {
  klasik: {},
  korfez: { kiyi: [0.17, 0.075, 0.03], dag: 0.85 },
  sirtlar: { kiyi: [0.05, 0.03, 0.05], dag: 1.45, orta: ['goblin', 'mine', 'forest', 'mine', 'plains', 'goblin', 'mine', 'fertile'] },
  golluk: { kiyi: [0.06, 0.12, 0.03], dag: 0.55, nehir: 2, orta: ['lake_fish', 'forest', 'lake_fish', 'goblin', 'fertile', 'lake_fish', 'mine'], cekirdek: ['lake_fish', 'rune', 'lake_fish', 'goblin', 'lake_fish', 'mine', 'rune', 'forest'] },
};
let STIL = MAP_STYLES.klasik;

function getLayout(players) {
  return MAP_LAYOUTS[Number(players)] || MAP_LAYOUTS[8];
}

// Aktif yerleşimin değerleri (generateContinent senkron çalışır; başında _useLayout ile ayarlanır).
let W = WORLD_W;
let H = WORLD_H;
let CX = WORLD_W / 2;
let CY = WORLD_H / 2;
let RX = 1130;
let RY = 720;
let LAND_COUNT = 44;
let SPAWN_ZONE_IDS = [0, 2, 4, 6, 8, 10, 12, 14];
let LAYOUT = MAP_LAYOUTS[8];

function _useLayout(L) {
  LAYOUT = L;
  W = L.worldW;
  H = L.worldH;
  CX = W / 2;
  CY = H / 2;
  RX = L.rx;
  RY = L.ry;
  LAND_COUNT = L.coast + L.mid + L.coreInner + L.coreCenter;
  SPAWN_ZONE_IDS = Array.from({ length: L.players }, (_, i) => i * 2);
}

const BIOME_ICON = {
  plains: 'castle',
  forest: 'wood',
  fertile: 'wheat',
  lake_fish: 'fish',
  mine: 'gold',
  rune: 'rune',
  goblin: 'goblin',
};

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashFloat(seed, a, b, c = 0) {
  let h = (seed ^ Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519) ^ Math.imul(c + 3266489917, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Üçgenin çevrel çember merkezi ve yarıçap karesi */
function circumcircle(p1, p2, p3) {
  const ax = p1.x, ay = p1.y;
  const bx = p2.x, by = p2.y;
  const cx = p3.x, cy = p3.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-8) {
    return { x: (ax + bx + cx) / 3, y: (ay + by + cy) / 3, r2: Infinity };
  }
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const dx = ux - ax;
  const dy = uy - ay;
  return { x: ux, y: uy, r2: dx * dx + dy * dy };
}

/** Bowyer-Watson Delaunay üçgenlemesi (sıfır dış bağımlılık) */
function triangulate(points) {
  const n = points.length;
  const pts = points.slice();
  // Tüm noktaları genişçe kapsayan süper üçgen
  const s0 = n, s1 = n + 1, s2 = n + 2;
  pts.push({ x: CX - 12000, y: CY - 8000 });
  pts.push({ x: CX + 12000, y: CY - 8000 });
  pts.push({ x: CX, y: CY + 14000 });

  const makeTri = (a, b, c) => {
    const cc = circumcircle(pts[a], pts[b], pts[c]);
    return { a, b, c, ux: cc.x, uy: cc.y, r2: cc.r2 };
  };

  let tris = [makeTri(s0, s1, s2)];

  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const bad = [];
    const good = [];
    for (let t = 0; t < tris.length; t++) {
      const tri = tris[t];
      const dx = p.x - tri.ux;
      const dy = p.y - tri.uy;
      if (dx * dx + dy * dy <= tri.r2 + 1e-6) bad.push(tri);
      else good.push(tri);
    }

    // Kötü üçgenlerin dış sınır kenarlarını bul (tam 1 kez geçen kenarlar)
    const edgeCount = new Map();
    const edgePair = new Map();
    const addEdge = (u, v) => {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      const k = lo * 100000 + hi;
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      edgePair.set(k, [u, v]);
    };
    for (let t = 0; t < bad.length; t++) {
      const tri = bad[t];
      addEdge(tri.a, tri.b);
      addEdge(tri.b, tri.c);
      addEdge(tri.c, tri.a);
    }

    tris = good;
    for (const [k, cnt] of edgeCount.entries()) {
      if (cnt === 1) {
        const [u, v] = edgePair.get(k);
        tris.push(makeTri(u, v, i));
      }
    }
  }

  // Süper üçgen köşelerine değen üçgenleri temizle
  return tris.filter((t) => t.a < n && t.b < n && t.c < n);
}

/** Delaunay üçgenlerinden kara siteleri için ham Voronoi hücre köşelerini çıkarır */
function extractVoronoiCells(sites, tris) {
  const cellVerts = Array.from({ length: LAND_COUNT }, () => []);
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    if (t.a < LAND_COUNT) cellVerts[t.a].push([t.ux, t.uy]);
    if (t.b < LAND_COUNT) cellVerts[t.b].push([t.ux, t.uy]);
    if (t.c < LAND_COUNT) cellVerts[t.c].push([t.ux, t.uy]);
  }
  for (let i = 0; i < LAND_COUNT; i++) {
    const s = sites[i];
    cellVerts[i].sort((p, q) => Math.atan2(p[1] - s.y, p[0] - s.x) - Math.atan2(q[1] - s.y, q[0] - s.x));
  }
  return cellVerts;
}

function polygonCentroid(pts) {
  let area = 0, cx = 0, cy = 0;
  const n = pts.length;
  if (n < 3) return null;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    const cr = x0 * y1 - x1 * y0;
    area += cr;
    cx += (x0 + x1) * cr;
    cy += (y0 + y1) * cr;
  }
  if (Math.abs(area) < 1e-4) return null;
  const f = 1 / (3 * area);
  return { x: cx * f, y: cy * f };
}

/** Organik kıyı fiyort/yarımada yarıçap modülatörü */
function coastMod(theta, ph1, ph2, ph3) {
  const [a, b, c] = STIL.kiyi || [0.085, 0.055, 0.03];
  return 1.0 + a * Math.sin(3 * theta + ph1) + b * Math.cos(5 * theta + ph2) + c * Math.sin(7 * theta + ph3);
}

/** 44 kara tohumu (3 elips halkası) + 24 okyanus hayalet noktası + 4 dış köşe üretir */
function buildInitialSites(rng) {
  const ph0 = rng() * Math.PI * 2;
  const ph1 = rng() * Math.PI * 2;
  const ph2 = rng() * Math.PI * 2;
  const ph3 = rng() * Math.PI * 2;
  const sites = [];

  const L = LAYOUT;
  const R = { coastSpawn: 0.90, coastBuf: 0.87, mid: 0.56, core: 0.275, ghost: 1.24, ...(L.radials || {}) };
  const nCoast = L.coast, nMid = L.mid, nCore = L.coreInner, nCenter = L.coreCenter, nOcean = L.ocean;

  // 1) Dış Kıyı Halkası (8 kişilik: 16 nokta; çiftler = başlangıç kıyıları, tekler = tamponlar)
  for (let i = 0; i < nCoast; i++) {
    const baseTheta = ph0 + (i / nCoast) * Math.PI * 2;
    const theta = baseTheta + (rng() - 0.5) * 0.055;
    const cm = coastMod(theta, ph1, ph2, ph3);
    const radial = (i % 2 === 0 ? R.coastSpawn : R.coastBuf) + (rng() - 0.5) * 0.04;
    const rx = RX * radial * cm;
    const ry = RY * radial * cm;
    sites.push({
      id: i,
      ring: 'coast',
      baseX: CX + Math.cos(theta) * rx,
      baseY: CY + Math.sin(theta) * ry,
      x: CX + Math.cos(theta) * rx,
      y: CY + Math.sin(theta) * ry,
    });
  }

  // 2) Orta Halka (8 kişilik: 18 nokta)
  const midOff = ph0 + Math.PI / nMid;
  for (let i = 0; i < nMid; i++) {
    const theta = midOff + (i / nMid) * Math.PI * 2 + (rng() - 0.5) * 0.07;
    const cm = 1.0 + (coastMod(theta, ph1, ph2, ph3) - 1.0) * 0.55;
    const radial = R.mid + (rng() - 0.5) * 0.055;
    const x = CX + Math.cos(theta) * RX * radial * cm;
    const y = CY + Math.sin(theta) * RY * radial * cm;
    sites.push({ id: nCoast + i, ring: 'mid', baseX: x, baseY: y, x, y });
  }

  // 3) Merkez Halkası (8 kişilik: 8 iç halka + 2 merkez çekirdek = 10 nokta)
  const coreBase = nCoast + nMid;
  const coreOff = ph0 + Math.PI / nCore;
  for (let i = 0; i < nCore; i++) {
    const theta = coreOff + (i / nCore) * Math.PI * 2 + (rng() - 0.5) * 0.09;
    const radial = R.core + (rng() - 0.5) * 0.035;
    const x = CX + Math.cos(theta) * RX * radial;
    const y = CY + Math.sin(theta) * RY * radial;
    sites.push({ id: coreBase + i, ring: 'core', baseX: x, baseY: y, x, y });
  }
  const coreAngle = ph0 * 0.5;
  // Çift merkez çekirdek merkezden 110×65 ofsetli (elips oranında küçülür); tek çekirdek tam merkezde.
  const cOffX = nCenter > 1 ? 110 * (RX / 1130) : 0;
  const cOffY = nCenter > 1 ? 65 * (RY / 720) : 0;
  for (let k = 0; k < nCenter; k++) {
    const a = coreAngle + k * ((Math.PI * 2) / nCenter);
    const x = CX + Math.cos(a) * cOffX + (rng() - 0.5) * 24;
    const y = CY + Math.sin(a) * cOffY + (rng() - 0.5) * 18;
    sites.push({ id: coreBase + nCore + k, ring: 'core', baseX: x, baseY: y, x, y });
  }

  // 4) Okyanus Hayalet Halkası (24 dış nöbetçi — kıyı poligonlarını temiz kapatır)
  for (let i = 0; i < nOcean; i++) {
    const theta = ph0 + (i / nOcean) * Math.PI * 2;
    const cm = coastMod(theta, ph1, ph2, ph3);
    const radial = R.ghost * cm;
    sites.push({
      id: LAND_COUNT + i,
      ring: 'ocean',
      x: CX + Math.cos(theta) * RX * radial,
      y: CY + Math.sin(theta) * RY * radial,
    });
  }

  // 5) Uzak Okyanus Köşe Çapaları (tüm kıyı üçgenlerinin kapalı kalmasını garantiler)
  const far = [
    { x: -420, y: -320 },
    { x: W + 420, y: -320 },
    { x: W + 420, y: H + 320 },
    { x: -420, y: H + 320 },
  ];
  for (let i = 0; i < far.length; i++) {
    sites.push({ id: LAND_COUNT + nOcean + i, ring: 'ocean', x: far[i].x, y: far[i].y });
  }

  return sites;
}

/** Paylaşımlı kenara deterministik 1D orta-nokta kıvrımı uygular (uç noktalar sabit → 0 çatlak) */
function displaceEdge(p1, p2, seed, edgeId, isCoast) {
  let pts = [
    [Number(p1[0].toFixed(2)), Number(p1[1].toFixed(2))],
    [Number(p2[0].toFixed(2)), Number(p2[1].toFixed(2))],
  ];
  const baseAmp = isCoast ? 0.14 : 0.105;
  const levels = 3; // 2^3 + 1 = 9 nokta
  for (let lv = 0; lv < levels; lv++) {
    const next = [pts[0]];
    const amp = baseAmp * Math.pow(0.56, lv);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        const nx = -dy / len;
        const ny = dx / len;
        const r = (hashFloat(seed, edgeId, lv * 31 + i) - 0.5) * 2;
        const off = r * Math.min(len * amp, isCoast ? 22 : 14);
        next.push([
          Number(((a[0] + b[0]) * 0.5 + nx * off).toFixed(2)),
          Number(((a[1] + b[1]) * 0.5 + ny * off).toFixed(2)),
        ]);
      }
      next.push(b);
    }
    pts = next;
  }
  return pts;
}

function samePt(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
}

/** Bölge kenarlarını uç uca birleştirerek saat yönünün tersine (CCW) kapalı poligon kurar */
function stitchZonePolygon(zoneId, cx, cy, edgeIds, edges) {
  if (!edgeIds.length) return [];
  // Kenarları merkez açısına göre sırala ve uç uca bağla
  const remaining = edgeIds.map((eid) => {
    const e = edges[eid];
    return { eid, pts: e.path };
  });

  // İlk kenarı al, uç uca zincirle
  const ordered = [remaining.shift().pts.slice()];
  let guard = 0;
  while (remaining.length && guard++ < 64) {
    const tail = ordered[ordered.length - 1];
    const endPt = tail[tail.length - 1];
    let bestIdx = -1;
    let bestRev = false;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const p = remaining[i].pts;
      const dStart = Math.hypot(endPt[0] - p[0][0], endPt[1] - p[0][1]);
      const dEnd = Math.hypot(endPt[0] - p[p.length - 1][0], endPt[1] - p[p.length - 1][1]);
      if (dStart < bestDist) {
        bestDist = dStart;
        bestIdx = i;
        bestRev = false;
      }
      if (dEnd < bestDist) {
        bestDist = dEnd;
        bestIdx = i;
        bestRev = true;
      }
    }
    const pick = remaining.splice(bestIdx, 1)[0].pts;
    ordered.push(bestRev ? pick.slice().reverse() : pick.slice());
  }

  const poly = [];
  for (let i = 0; i < ordered.length; i++) {
    const seg = ordered[i];
    for (let j = 0; j < seg.length - 1; j++) {
      const pt = seg[j];
      if (!poly.length || !samePt(poly[poly.length - 1], pt)) poly.push(pt);
    }
  }

  // Signed area kontrolü (ekran koordinatında pozitif = saat yönü; tutarlı olsun)
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  if (area2 < 0) poly.reverse();
  return poly;
}

/** 8 başlangıç kıyısının her birine en az 1 forest, 1 fertile/lake_fish, 1 mine komşusunu garanti eder */
function assignBiomes(zones, rng) {
  const spawnSet = new Set(SPAWN_ZONE_IDS);
  const assigned = new Array(LAND_COUNT).fill(null);

  // 1) Başlangıç kıyıları her zaman 'plains' (Ana Kale)
  for (const sid of SPAWN_ZONE_IDS) assigned[sid] = 'plains';

  // 2) 8 kıyı tamponu (tek indeksler 1,3,5,7,9,11,13,15): her tampon iki başlangıç kıyısına birden komşudur!
  //    Dönüşümlü forest / fertile-lake_fish vererek her başlangıca ilk iki zorunlu kaynağı otomatik sağla.
  const foodChoices = ['fertile', 'lake_fish'];
  for (let k = 0; k < SPAWN_ZONE_IDS.length; k++) {
    const bufId = k * 2 + 1;
    assigned[bufId] = k % 2 === 0 ? 'forest' : foodChoices[Math.floor(rng() * foodChoices.length)];
  }

  // 3) Her başlangıç kıyısının eksik zorunlu kaynaklarını (özellikle mine, ve gerekirse forest/food) komşu orta halkadan doldur
  const hasFood = (b) => b === 'fertile' || b === 'lake_fish';
  for (const sid of SPAWN_ZONE_IDS) {
    const nbs = zones[sid].neighbors.filter((nid) => !spawnSet.has(nid));
    const need = [];
    if (!nbs.some((id) => assigned[id] === 'forest')) need.push('forest');
    if (!nbs.some((id) => hasFood(assigned[id]))) need.push(rng() < 0.45 ? 'lake_fish' : 'fertile');
    if (!nbs.some((id) => assigned[id] === 'mine')) need.push('mine');

    const freeNbs = nbs.filter((id) => !assigned[id]);
    // Rastgele karıştır
    for (let i = freeNbs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [freeNbs[i], freeNbs[j]] = [freeNbs[j], freeNbs[i]];
    }
    for (const biome of need) {
      let pick = freeNbs.pop();
      if (pick === undefined) {
        // Çok nadir durumda mevcut bir komşudan fazlalık olanı değiştir (diğer spawn'ı bozmadan)
        pick = nbs.find((id) => {
          const cur = assigned[id];
          if (cur === biome) return false;
          const dupCount = nbs.filter((x) => assigned[x] === cur).length;
          return dupCount > 1;
        });
      }
      if (pick !== undefined) assigned[pick] = biome;
    }
  }

  // 4) Merkez (core) halka özel noktaları: 2-3 rün taşı, 2-3 iç balık gölü, 2-3 goblin ini, zengin madenler
  const coreFree = zones.filter((z) => z.ring === 'core' && !assigned[z.id]).map((z) => z.id);
  for (let i = coreFree.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [coreFree[i], coreFree[j]] = [coreFree[j], coreFree[i]];
  }
  const coreDeck = STIL.cekirdek || ['rune', 'rune', 'lake_fish', 'lake_fish', 'mine', 'goblin', 'goblin', 'rune', 'mine', 'forest'];
  for (let i = 0; i < coreFree.length; i++) {
    assigned[coreFree[i]] = coreDeck[i % coreDeck.length];
  }

  // 5) Kalan boş orta halka bölgeleri: dengeli goblin inleri + orman/tarla/maden/göl
  const restFree = [];
  for (let i = 0; i < LAND_COUNT; i++) if (!assigned[i]) restFree.push(i);
  for (let i = restFree.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [restFree[i], restFree[j]] = [restFree[j], restFree[i]];
  }
  const midDeck = STIL.orta || ['goblin', 'forest', 'fertile', 'mine', 'lake_fish', 'goblin', 'forest', 'plains', 'fertile', 'mine'];
  for (let i = 0; i < restFree.length; i++) {
    assigned[restFree[i]] = midDeck[i % midDeck.length];
  }

  // 6) Son garanti doğrulaması (her spawn için)
  for (const sid of SPAWN_ZONE_IDS) {
    const nbs = zones[sid].neighbors;
    const ensure = (pred, fallbackBiome) => {
      if (nbs.some((id) => pred(assigned[id]))) return;
      const target = nbs.find((id) => !spawnSet.has(id) && zones[id].ring !== 'coast') ?? nbs.find((id) => !spawnSet.has(id));
      if (target !== undefined) assigned[target] = fallbackBiome;
    };
    ensure((b) => b === 'forest', 'forest');
    ensure((b) => b === 'fertile' || b === 'lake_fish', 'fertile');
    ensure((b) => b === 'mine', 'mine');
  }

  for (let i = 0; i < LAND_COUNT; i++) {
    zones[i].biome = assigned[i] || 'plains';
    zones[i].resourceIcon = zones[i].isSpawn ? 'castle' : (BIOME_ICON[zones[i].biome] || 'wood');
  }
}

/** Göl kıyısı, nehir, köprü ve ana bağlantı yollarını işaretler */
function assignRiversAndRoads(zones, edges, rng) {
  // 1) Göl kıyısı kenarları
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.zoneB === -1) {
      e.kind = 'coast';
      continue;
    }
    if (zones[e.zoneA].biome === 'lake_fish' || zones[e.zoneB].biome === 'lake_fish') {
      e.kind = 'lake_shore';
    } else {
      e.kind = 'land';
    }
  }

  // 2) Kıta içinden kıyıya uzanan 2 estetik nehir kolu (bazı sınır kenarları nehir/köprü olur)
  const landEdges = edges.filter((e) => e.kind === 'land');
  const riverQuota = Math.min(8, Math.floor(landEdges.length * 0.08)) * (STIL.nehir || 1);
  let placed = 0;
  // Merkezden başlayıp komşu köşeleri izleyen nehir kenarları seç
  const coreEdges = landEdges.filter((e) => zones[e.zoneA].ring === 'core' || zones[e.zoneB].ring === 'core');
  for (let i = 0; i < coreEdges.length && placed < riverQuota; i++) {
    if (rng() < 0.35) {
      coreEdges[i].kind = placed % 2 === 0 ? 'bridge' : 'river';
      placed++;
    }
  }

  // 3) Kıta içi taş yollar: her başlangıç kıyısını en yakın 2 iç/komşu bölgeye ve çekirdeğe bağla
  const roadPairs = new Set();
  const roads = [];
  const addRoad = (a, b) => {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const k = `${lo}-${hi}`;
    if (roadPairs.has(k)) return;
    roadPairs.add(k);
    roads.push([lo, hi]);
  };

  // Başlangıç kıyıları -> iç komşuları
  for (const sid of SPAWN_ZONE_IDS) {
    const z = zones[sid];
    const midNbs = z.neighbors.filter((id) => zones[id].ring === 'mid');
    for (const mid of midNbs.slice(0, 2)) addRoad(sid, mid);
    // Kıyı çevre yolu (birer tampona bağlantı)
    const coastNbs = z.neighbors.filter((id) => zones[id].ring === 'coast');
    for (const cn of coastNbs) addRoad(sid, cn);
  }
  // Orta halka -> çekirdek bağlantıları
  for (const z of zones) {
    if (z.ring !== 'mid') continue;
    const coreNbs = z.neighbors.filter((id) => zones[id].ring === 'core');
    if (coreNbs.length) addRoad(z.id, coreNbs[0]);
  }
  // Çekirdek içi ring yolu
  for (const z of zones) {
    if (z.ring !== 'core') continue;
    const coreNbs = z.neighbors.filter((id) => zones[id].ring === 'core' && id > z.id);
    if (coreNbs.length) addRoad(z.id, coreNbs[0]);
  }

  return roads;
}

/**
 * Deterministik 44 bölgeli organik Voronoi kıta üretir.
 * @param {number} seed
 */
function generateContinent(seed = 184920, players = 8, { mapId = null, stil = 'klasik' } = {}) {
  const L = getLayout(players);
  _useLayout(L);
  STIL = MAP_STYLES[stil] || MAP_STYLES.klasik;
  const cleanSeed = (Number(seed) >>> 0) || 184920;
  const rng = mulberry32(cleanSeed);
  const sites = buildInitialSites(rng);

  // 2 iterasyon kontrollü Lloyd gevşetmesi (halka sırasını ve tamponlu kıyı geometrisini korur)
  let tris = triangulate(sites);
  for (let iter = 0; iter < 2; iter++) {
    const cells = extractVoronoiCells(sites, tris);
    for (let i = 0; i < LAND_COUNT; i++) {
      const c = polygonCentroid(cells[i]);
      if (!c) continue;
      const s = sites[i];
      // Dış kıyıda daha nazik gevşetme ki başlangıç yuvaları ve tamponlar asla birbirine dokunmasın
      const blend = s.ring === 'coast' ? 0.22 : 0.36;
      const nx = s.x + (c.x - s.x) * blend;
      const ny = s.y + (c.y - s.y) * blend;
      // Başlangıç pozisyonundan aşırı sapmayı engelle
      const maxDrift = s.ring === 'coast' ? 42 : 68;
      const dx = nx - s.baseX;
      const dy = ny - s.baseY;
      const d = Math.hypot(dx, dy);
      if (d > maxDrift) {
        s.x = s.baseX + (dx / d) * maxDrift;
        s.y = s.baseY + (dy / d) * maxDrift;
      } else {
        s.x = nx;
        s.y = ny;
      }
    }
    tris = triangulate(sites);
  }

  // Delaunay kenarından Voronoi dual kenarlarına geç (her paylaşımlı kenar 1 kez üretilir!)
  const delaunayToTris = new Map();
  const addDT = (u, v, triIdx) => {
    const lo = u < v ? u : v;
    const hi = u < v ? v : u;
    if (lo >= LAND_COUNT) return; // İki okyanus noktası arası önemsiz
    const k = lo * 1000 + hi;
    let list = delaunayToTris.get(k);
    if (!list) {
      list = [];
      delaunayToTris.set(k, list);
    }
    list.push(triIdx);
  };
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    addDT(t.a, t.b, i);
    addDT(t.b, t.c, i);
    addDT(t.c, t.a, i);
  }

  const edges = [];
  const zoneEdgeIds = Array.from({ length: LAND_COUNT }, () => []);
  const zoneNeighborSets = Array.from({ length: LAND_COUNT }, () => new Set());

  // Deterministik sıra için anahtarları sırala
  const sortedKeys = [...delaunayToTris.keys()].sort((a, b) => a - b);
  for (const k of sortedKeys) {
    const tList = delaunayToTris.get(k);
    if (tList.length !== 2) continue;
    const lo = Math.floor(k / 1000);
    const hi = k % 1000;
    const zoneA = lo;
    const zoneB = hi < LAND_COUNT ? hi : -1;
    const t0 = tris[tList[0]];
    const t1 = tris[tList[1]];
    const p1 = [t0.ux, t0.uy];
    const p2 = [t1.ux, t1.uy];
    if (Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) < 0.5) continue;

    const eid = edges.length;
    const path = displaceEdge(p1, p2, cleanSeed, eid, zoneB === -1);
    edges.push({ id: eid, zoneA, zoneB, kind: zoneB === -1 ? 'coast' : 'land', path });
    zoneEdgeIds[zoneA].push(eid);
    if (zoneB >= 0) {
      zoneEdgeIds[zoneB].push(eid);
      zoneNeighborSets[zoneA].add(zoneB);
      zoneNeighborSets[zoneB].add(zoneA);
    }
  }

  const spawnMap = new Map(SPAWN_ZONE_IDS.map((zid, slot) => [zid, slot]));
  const zones = [];
  for (let i = 0; i < LAND_COUNT; i++) {
    const s = sites[i];
    const poly = stitchZonePolygon(i, s.x, s.y, zoneEdgeIds[i], edges);
    const cent = polygonCentroid(poly) || { x: s.x, y: s.y };
    const isSpawn = spawnMap.has(i);
    zones.push({
      id: i,
      ring: s.ring,
      isSpawn,
      spawnSlot: isSpawn ? spawnMap.get(i) : -1,
      biome: 'plains',
      resourceIcon: isSpawn ? 'castle' : 'wood',
      cx: Number(cent.x.toFixed(1)),
      cy: Number(cent.y.toFixed(1)),
      poly,
      neighbors: [...zoneNeighborSets[i]].sort((a, b) => a - b),
      edgeIds: zoneEdgeIds[i],
    });
  }

  assignBiomes(zones, rng);
  const roads = assignRiversAndRoads(zones, edges, rng);

  return {
    seed: cleanSeed,
    worldW: W,
    worldH: H,
    pxPerKm: PX_PER_KM,
    spawnZoneIds: SPAWN_ZONE_IDS.slice(),
    zones,
    edges,
    roads,
    players: L.players,
    mapId: mapId || L.mapId,
    ...(stil !== 'klasik' ? { stil, dag: STIL.dag ?? 1 } : {}),
  };
}

/** İki bölge merkezi arasındaki mesafe (km cinsinden) */
function distanceKm(continent, zoneIdA, zoneIdB) {
  const a = continent.zones[zoneIdA];
  const b = continent.zones[zoneIdB];
  if (!a || !b) return Infinity;
  return Math.hypot(a.cx - b.cx, a.cy - b.cy) / continent.pxPerKm;
}

module.exports = {
  WORLD_W,
  WORLD_H,
  PX_PER_KM,
  LAND_COUNT: 44,
  SPAWN_ZONE_IDS: [0, 2, 4, 6, 8, 10, 12, 14],
  MAP_LAYOUTS,
  MAP_SIZES,
  MAP_STYLES,
  getLayout,
  mulberry32,
  generateContinent,
  distanceKm,
};
